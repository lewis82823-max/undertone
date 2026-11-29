//! Hardware keystore binding.
//!
//! The database key needs two secrets: one derived from the passphrase (Argon2id)
//! and a random 32-byte *device secret*. The device secret is only ever stored
//! **wrapped** (encrypted) by a non-exportable key inside the phone's secure
//! hardware. Copying the files to another machine therefore gives an attacker
//! nothing to brute-force: without this phone's hardware they can't unwrap the
//! device secret, so they can't even test passphrase guesses offline.
//!
//! The platform layer implements [`HardwareKeystore`] over FFI. Required behaviour:
//!
//! **Android** (Keystore, API 28+):
//! * `KeyGenParameterSpec(alias, PURPOSE_ENCRYPT | PURPOSE_DECRYPT)`, AES-256,
//!   `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`, `setRandomizedEncryptionRequired(true)`.
//! * `setIsStrongBoxBacked(true)`; if StrongBox is unavailable, fall back to the TEE
//!   and check `KeyInfo.getSecurityLevel()` is `TRUSTED_ENVIRONMENT` or `STRONGBOX`.
//!   **Refuse software-backed keys.**
//! * `setUnlockedDeviceRequired(true)`.
//! * `wrap` = `AES/GCM/NoPadding` encrypt → `iv ‖ ciphertext ‖ tag`; `unwrap` = decrypt.
//! * `delete_key` = `KeyStore.deleteEntry(alias)`.
//!
//! **iOS / macOS** (Secure Enclave):
//! * `SecKeyCreateRandomKey` with `kSecAttrTokenIDSecureEnclave`, P-256,
//!   `kSecAttrIsPermanent`, access control
//!   `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` + `.privateKeyUsage`
//!   (never synced to iCloud, never in backups).
//! * `wrap` = `SecKeyCreateEncryptedData(publicKey, .eciesEncryptionCofactorX963SHA256AESGCM)`;
//!   `unwrap` = `SecKeyCreateDecryptedData(privateKey, same algorithm)`.
//! * `delete_key` = `SecItemDelete` for the key's application tag.
//!
//! **Desktop**: TPM 2.0 (sealed object bound to the TPM's storage root key) or the
//! macOS Secure Enclave. With no secure hardware, refuse to create a store, or
//! tell the user plainly that it is passphrase-only.
//!
//! Errors must not say *why* an unwrap failed. The store turns every failure into
//! the same [`crate::Error::Unlock`].

use zeroize::Zeroizing;

use crate::Error;

/// A non-exportable key held by secure hardware, addressed by alias.
pub trait HardwareKeystore {
    /// Creates a new hardware key under `alias`. Fails if the alias exists.
    fn create_key(&self, alias: &str) -> Result<(), Error>;
    /// Encrypts a 32-byte secret with the hardware key.
    fn wrap(&self, alias: &str, secret: &[u8; 32]) -> Result<Vec<u8>, Error>;
    /// Decrypts a wrapped secret. Fails if the key is missing or the blob doesn't
    /// authenticate.
    fn unwrap(&self, alias: &str, wrapped: &[u8]) -> Result<Zeroizing<[u8; 32]>, Error>;
    /// Permanently destroys the hardware key. Everything it wrapped becomes
    /// unrecoverable (crypto-erasure). Deleting a missing key is not an error.
    fn delete_key(&self, alias: &str) -> Result<(), Error>;
}

/// **Not hardware-backed.** A keystore whose keys live in process memory, for
/// tests and for simulating "another device". Only compiled for tests or with
/// the `insecure-software-keystore` feature, so production builds can't use it
/// by mistake.
#[cfg(any(test, feature = "insecure-software-keystore"))]
pub mod software {
    use std::cell::RefCell;
    use std::collections::BTreeMap;

    use chacha20poly1305::aead::{Aead, KeyInit};
    use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce};
    use rand_core::{OsRng, RngCore};
    use zeroize::Zeroizing;

    use super::HardwareKeystore;
    use crate::Error;

    /// In-memory keystore. Each instance is a different "device".
    #[derive(Default)]
    pub struct SoftwareKeystore {
        keys: RefCell<BTreeMap<String, Zeroizing<[u8; 32]>>>,
    }

    impl SoftwareKeystore {
        /// New, empty "device".
        pub fn new() -> Self {
            Self::default()
        }
        /// Whether a key exists (tests use this to check crypto-erasure).
        pub fn has_key(&self, alias: &str) -> bool {
            self.keys.borrow().contains_key(alias)
        }
        /// Number of keys held.
        pub fn key_count(&self) -> usize {
            self.keys.borrow().len()
        }
    }

    impl HardwareKeystore for SoftwareKeystore {
        fn create_key(&self, alias: &str) -> Result<(), Error> {
            let mut keys = self.keys.borrow_mut();
            if keys.contains_key(alias) {
                return Err(Error::Keystore);
            }
            let mut k = Zeroizing::new([0u8; 32]);
            OsRng.fill_bytes(k.as_mut());
            keys.insert(alias.to_owned(), k);
            Ok(())
        }
        fn wrap(&self, alias: &str, secret: &[u8; 32]) -> Result<Vec<u8>, Error> {
            let keys = self.keys.borrow();
            let k = keys.get(alias).ok_or(Error::Keystore)?;
            let mut nonce = [0u8; 12];
            OsRng.fill_bytes(&mut nonce);
            let ct = ChaCha20Poly1305::new(Key::from_slice(k.as_slice()))
                .encrypt(Nonce::from_slice(&nonce), secret.as_slice())
                .map_err(|_| Error::Keystore)?;
            let mut out = nonce.to_vec();
            out.extend_from_slice(&ct);
            Ok(out)
        }
        fn unwrap(&self, alias: &str, wrapped: &[u8]) -> Result<Zeroizing<[u8; 32]>, Error> {
            let keys = self.keys.borrow();
            let k = keys.get(alias).ok_or(Error::Keystore)?;
            let (nonce, ct) = wrapped.split_at_checked(12).ok_or(Error::Keystore)?;
            let pt = Zeroizing::new(
                ChaCha20Poly1305::new(Key::from_slice(k.as_slice()))
                    .decrypt(Nonce::from_slice(nonce), ct)
                    .map_err(|_| Error::Keystore)?,
            );
            let mut out = Zeroizing::new([0u8; 32]);
            if pt.len() != 32 {
                return Err(Error::Keystore);
            }
            out.copy_from_slice(&pt);
            Ok(out)
        }
        fn delete_key(&self, alias: &str) -> Result<(), Error> {
            self.keys.borrow_mut().remove(alias);
            Ok(())
        }
    }
}
