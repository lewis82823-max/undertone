//! Secure Enclave binding.
//!
//! Swift implements [`SecureEnclaveKeys`] with a P-256 key created by
//! `SecKeyCreateRandomKey` with `kSecAttrTokenIDSecureEnclave`. The private key
//! never leaves the Enclave and can't be exported. [`EnclaveKeystore`] uses it to
//! satisfy the core's `HardwareKeystore`:
//!
//! ```text
//! wrap(secret)   (Rust only; needs just the Enclave's public key Q)
//!   e ← P-256 ephemeral          z = ECDH(e, Q)
//!   k = HKDF-SHA-256(z, salt = "…/se-wrap", info = E ‖ Q ‖ alias)
//!   blob = 0x01 ‖ E (65 B) ‖ AES-256-GCM(k, nonce = 0, aad = alias, secret)
//! unwrap(blob)
//!   z = Enclave.ECDH(d, E)       (inside the Secure Enclave)
//!   k = same HKDF; secret = AES-256-GCM-open(...)
//! ```
//! Each k is used for exactly one encryption (a fresh `e` every time), so the
//! fixed nonce is safe. Without this phone's Enclave, z can't be computed and
//! the blob can't be opened.

use std::sync::Arc;

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use hkdf::Hkdf;
use p256::PublicKey;
use p256::ecdh::EphemeralSecret;
use p256::elliptic_curve::sec1::ToEncodedPoint;
use rand_core::OsRng;
use sha2::Sha256;
use undertone_core::Error as CoreError;
use undertone_core::storage::{HardwareKeystore, SecretKey};
use zeroize::{Zeroize, Zeroizing};

use crate::error::UndertoneError;

const VERSION: u8 = 0x01;
const POINT_LEN: usize = 65;
const SALT: &[u8] = b"undertone/v1/se-wrap";

/// Implemented in Swift over the Secure Enclave. Only public keys and ECDH
/// results cross this interface, never the device secret.
#[uniffi::export(with_foreign)]
pub trait SecureEnclaveKeys: Send + Sync {
    /// Creates a new non-exportable P-256 key in the Secure Enclave under
    /// `alias`. Returns its public key (X9.63 uncompressed, 65 bytes).
    fn create_key(&self, alias: String) -> Result<Vec<u8>, UndertoneError>;
    /// The public key of an existing Enclave key.
    fn public_key(&self, alias: String) -> Result<Vec<u8>, UndertoneError>;
    /// ECDH inside the Secure Enclave with `peer_public` (65 bytes). Returns the
    /// 32-byte shared x-coordinate (`ecdhKeyExchangeStandard`).
    fn agree(&self, alias: String, peer_public: Vec<u8>) -> Result<Vec<u8>, UndertoneError>;
    /// Destroys the key. Missing keys are not an error.
    fn delete_key(&self, alias: String) -> Result<(), UndertoneError>;
}

/// The core's `HardwareKeystore`, backed by the Secure Enclave.
pub(crate) struct EnclaveKeystore(pub(crate) Arc<dyn SecureEnclaveKeys>);

fn derive(shared: &[u8], eph: &[u8], enclave_pub: &[u8], alias: &str) -> Result<Zeroizing<[u8; 32]>, CoreError> {
    let mut info = Vec::with_capacity(POINT_LEN * 2 + alias.len());
    info.extend_from_slice(eph);
    info.extend_from_slice(enclave_pub);
    info.extend_from_slice(alias.as_bytes());
    let mut k = Zeroizing::new([0u8; 32]);
    Hkdf::<Sha256>::new(Some(SALT), shared).expand(&info, k.as_mut_slice()).map_err(|_| CoreError::Keystore)?;
    Ok(k)
}

fn cipher(k: &[u8; 32]) -> Aes256Gcm {
    Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(k))
}

impl HardwareKeystore for EnclaveKeystore {
    fn create_key(&self, alias: &str) -> Result<(), CoreError> {
        self.0.create_key(alias.to_owned()).map(|_| ()).map_err(|_| CoreError::Keystore)
    }

    fn wrap(&self, alias: &str, secret: &[u8; 32]) -> Result<Vec<u8>, CoreError> {
        let q_bytes = self.0.public_key(alias.to_owned()).map_err(|_| CoreError::Keystore)?;
        let q = PublicKey::from_sec1_bytes(&q_bytes).map_err(|_| CoreError::Keystore)?;
        let e = EphemeralSecret::random(&mut OsRng);
        let e_pub = e.public_key().to_encoded_point(false);
        let z = e.diffie_hellman(&q); // zeroized on drop
        let k = derive(z.raw_secret_bytes(), e_pub.as_bytes(), &q_bytes, alias)?;
        let ct = cipher(&k)
            .encrypt(Nonce::from_slice(&[0u8; 12]), Payload { msg: secret, aad: alias.as_bytes() })
            .map_err(|_| CoreError::Keystore)?;
        let mut blob = Vec::with_capacity(1 + POINT_LEN + ct.len());
        blob.push(VERSION);
        blob.extend_from_slice(e_pub.as_bytes());
        blob.extend_from_slice(&ct);
        Ok(blob)
    }

    fn unwrap(&self, alias: &str, wrapped: &[u8]) -> Result<SecretKey, CoreError> {
        let (version, rest) = wrapped.split_first().ok_or(CoreError::Keystore)?;
        let (e_pub, ct) = rest.split_at_checked(POINT_LEN).ok_or(CoreError::Keystore)?;
        if *version != VERSION || PublicKey::from_sec1_bytes(e_pub).is_err() {
            return Err(CoreError::Keystore);
        }
        // The only step that needs the hardware: ECDH inside the Enclave.
        let z = Zeroizing::new(self.0.agree(alias.to_owned(), e_pub.to_vec()).map_err(|_| CoreError::Keystore)?);
        if z.len() != 32 {
            return Err(CoreError::Keystore);
        }
        let q_bytes = self.0.public_key(alias.to_owned()).map_err(|_| CoreError::Keystore)?;
        let k = derive(&z, e_pub, &q_bytes, alias)?;
        let mut pt = cipher(&k)
            .decrypt(Nonce::from_slice(&[0u8; 12]), Payload { msg: ct, aad: alias.as_bytes() })
            .map_err(|_| CoreError::Keystore)?;
        let out = SecretKey::from_slice(&pt);
        pt.zeroize();
        out
    }

    fn delete_key(&self, alias: &str) -> Result<(), CoreError> {
        self.0.delete_key(alias.to_owned()).map_err(|_| CoreError::Keystore)
    }
}

/// A software stand-in for the Enclave, for tests on machines without one.
#[cfg(test)]
pub(crate) mod soft {
    use std::collections::HashMap;
    use std::sync::Mutex;

    use p256::SecretKey as P256Secret;
    use p256::elliptic_curve::sec1::ToEncodedPoint;
    use rand_core::OsRng;

    use super::SecureEnclaveKeys;
    use crate::error::UndertoneError;

    #[derive(Default)]
    pub(crate) struct SoftEnclave(Mutex<HashMap<String, P256Secret>>);

    impl SecureEnclaveKeys for SoftEnclave {
        fn create_key(&self, alias: String) -> Result<Vec<u8>, UndertoneError> {
            let k = P256Secret::random(&mut OsRng);
            let p = k.public_key().to_encoded_point(false).as_bytes().to_vec();
            self.0.lock().map_err(|_| UndertoneError::Keystore)?.insert(alias, k);
            Ok(p)
        }
        fn public_key(&self, alias: String) -> Result<Vec<u8>, UndertoneError> {
            let g = self.0.lock().map_err(|_| UndertoneError::Keystore)?;
            Ok(g.get(&alias).ok_or(UndertoneError::Keystore)?.public_key().to_encoded_point(false).as_bytes().to_vec())
        }
        fn agree(&self, alias: String, peer: Vec<u8>) -> Result<Vec<u8>, UndertoneError> {
            let g = self.0.lock().map_err(|_| UndertoneError::Keystore)?;
            let k = g.get(&alias).ok_or(UndertoneError::Keystore)?;
            let peer = p256::PublicKey::from_sec1_bytes(&peer).map_err(|_| UndertoneError::Keystore)?;
            let z = p256::ecdh::diffie_hellman(k.to_nonzero_scalar(), peer.as_affine());
            Ok(z.raw_secret_bytes().to_vec())
        }
        fn delete_key(&self, alias: String) -> Result<(), UndertoneError> {
            self.0.lock().map_err(|_| UndertoneError::Keystore)?.remove(&alias);
            Ok(())
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::soft::SoftEnclave;
    use super::*;

    #[test]
    fn wrap_needs_only_the_public_key_and_unwrap_needs_this_enclave() {
        let enclave = Arc::new(SoftEnclave::default());
        let ks = EnclaveKeystore(enclave.clone());
        ks.create_key("a").unwrap();
        let secret = [7u8; 32];
        let blob = ks.wrap("a", &secret).unwrap();
        assert_eq!(blob.len(), 1 + 65 + 32 + 16);
        assert_eq!(*ks.unwrap("a", &blob).unwrap(), secret);
        // Another phone's enclave, even with a key under the same alias, can't open it.
        let other = EnclaveKeystore(Arc::new(SoftEnclave::default()));
        other.create_key("a").unwrap();
        assert!(other.unwrap("a", &blob).is_err());
        // Tampering and wrong alias fail.
        let mut bad = blob.clone();
        bad[80] ^= 1;
        assert!(ks.unwrap("a", &bad).is_err());
        ks.create_key("b").unwrap();
        assert!(ks.unwrap("b", &blob).is_err());
        // Deleting the key makes the blob unrecoverable (crypto-erasure).
        ks.delete_key("a").unwrap();
        assert!(ks.unwrap("a", &blob).is_err());
    }
}
