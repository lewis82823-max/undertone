//! Thin, memory-safe wrappers around libcrux ML-KEM (FIPS 203).
//!
//! libcrux's ML-KEM is formally verified (hax + F\*) for functional correctness,
//! panic freedom and secret-independent timing. These wrappers add what this crate
//! needs on top:
//! * key pairs are stored as their 64-byte FIPS 203 seed `d ‖ z`, which is what gets
//!   exported to encrypted storage;
//! * private keys, seeds and shared secrets are zeroed when dropped (libcrux's own
//!   types don't do this);
//! * public keys from other people always go through libcrux's FIPS 203 §7.2 input
//!   validation before use.
//!
//! Known limit: libcrux takes key-generation and encapsulation randomness by value,
//! so a copy of it briefly sits on the stack frame of the libcrux call, where safe
//! Rust can't wipe it.

use rand_core::CryptoRngCore;
use zeroize::{Zeroize, Zeroizing};

use crate::Error;

/// An ML-KEM shared secret (32 bytes), wiped on drop.
pub(crate) type SharedSecret = Zeroizing<[u8; 32]>;

macro_rules! ml_kem_variant {
    ($module:ident, $lib:ident, $sk:ident, $pk:ident, $ct:ident, $pk_len:expr, $ct_len:expr, $doc:literal) => {
        #[doc = $doc]
        pub(crate) mod $module {
            use super::*;
            use libcrux_ml_kem::$lib as imp;
            use libcrux_ml_kem::$lib::{$ct as Ciphertext, $pk as LibPublicKey, $sk as LibPrivateKey};

            /// Encoded public (encapsulation) key length in bytes.
            pub(crate) const PUBLIC_KEY_LEN: usize = $pk_len;
            /// Ciphertext length in bytes.
            pub(crate) const CIPHERTEXT_LEN: usize = $ct_len;

            /// A private key that is zeroed on drop.
            struct PrivateKey(LibPrivateKey);
            impl Drop for PrivateKey {
                fn drop(&mut self) {
                    self.0[0..].zeroize();
                }
            }

            /// A key pair derived from a 64-byte seed.
            pub(crate) struct KeyPair {
                seed: Zeroizing<[u8; 64]>,
                private: PrivateKey,
                public: LibPublicKey,
            }

            impl KeyPair {
                pub(crate) fn from_seed(seed: Zeroizing<[u8; 64]>) -> Self {
                    let pair = imp::generate_key_pair(*seed);
                    let (private, public) = pair.into_parts();
                    Self { seed, private: PrivateKey(private), public }
                }

                pub(crate) fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R) -> Self {
                    let mut seed = Zeroizing::new([0u8; 64]);
                    rng.fill_bytes(seed.as_mut());
                    Self::from_seed(seed)
                }

                pub(crate) fn seed(&self) -> &[u8; 64] {
                    &self.seed
                }

                pub(crate) fn public_bytes(&self) -> &[u8; PUBLIC_KEY_LEN] {
                    self.public.as_slice()
                }

                /// Decapsulates. ML-KEM uses implicit rejection: a malformed but
                /// correctly sized ciphertext yields a pseudorandom secret, never an
                /// error, so callers must authenticate what they derive from it.
                pub(crate) fn decapsulate(&self, ciphertext: &[u8]) -> Result<SharedSecret, Error> {
                    let ct = Ciphertext::try_from(ciphertext).map_err(|_| Error::Malformed)?;
                    let mut ss = imp::decapsulate(&self.private.0, &ct);
                    let out = Zeroizing::new(ss);
                    ss.zeroize();
                    Ok(out)
                }
            }

            /// Someone else's validated public key.
            #[derive(Clone)]
            pub(crate) struct PublicKey(LibPublicKey);

            impl PublicKey {
                /// Decodes and validates (FIPS 203 §7.2 modulus check).
                pub(crate) fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
                    let pk = LibPublicKey::try_from(bytes).map_err(|_| Error::InvalidKey)?;
                    if !imp::validate_public_key(&pk) {
                        return Err(Error::InvalidKey);
                    }
                    Ok(Self(pk))
                }

                #[allow(dead_code)] // only the 1024 variant needs it today
                pub(crate) fn as_bytes(&self) -> &[u8; PUBLIC_KEY_LEN] {
                    self.0.as_slice()
                }

                pub(crate) fn encapsulate<R: CryptoRngCore + ?Sized>(
                    &self,
                    rng: &mut R,
                ) -> ([u8; CIPHERTEXT_LEN], SharedSecret) {
                    let mut m = Zeroizing::new([0u8; 32]);
                    rng.fill_bytes(m.as_mut());
                    let (ct, mut ss) = imp::encapsulate(&self.0, *m);
                    let out = Zeroizing::new(ss);
                    ss.zeroize();
                    (*ct.as_slice(), out)
                }
            }
        }
    };
}

ml_kem_variant!(mlkem768, mlkem768, MlKem768PrivateKey, MlKem768PublicKey, MlKem768Ciphertext, 1184, 1088, "ML-KEM-768: used by Sealed Sender.");
ml_kem_variant!(mlkem1024, mlkem1024, MlKem1024PrivateKey, MlKem1024PublicKey, MlKem1024Ciphertext, 1568, 1568, "ML-KEM-1024: used by PQXDH prekeys, as in Signal.");

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    #[test]
    fn round_trip_both_variants() {
        let a = mlkem768::KeyPair::generate(&mut OsRng);
        let pk = mlkem768::PublicKey::from_bytes(a.public_bytes()).unwrap();
        let (ct, ss) = pk.encapsulate(&mut OsRng);
        assert_eq!(*a.decapsulate(&ct).unwrap(), *ss);

        let b = mlkem1024::KeyPair::generate(&mut OsRng);
        let pk = mlkem1024::PublicKey::from_bytes(b.public_bytes()).unwrap();
        let (ct, ss) = pk.encapsulate(&mut OsRng);
        assert_eq!(*b.decapsulate(&ct).unwrap(), *ss);
    }

    #[test]
    fn seed_reproduces_key_pair() {
        let a = mlkem1024::KeyPair::generate(&mut OsRng);
        let b = mlkem1024::KeyPair::from_seed(Zeroizing::new(*a.seed()));
        assert_eq!(a.public_bytes(), b.public_bytes());
    }

    #[test]
    fn invalid_public_keys_are_rejected() {
        let a = mlkem768::KeyPair::generate(&mut OsRng);
        let mut bad = *a.public_bytes();
        bad[0] = 0xff;
        bad[1] |= 0x0f; // first coefficient = 4095 >= q
        assert!(mlkem768::PublicKey::from_bytes(&bad).is_err());
        assert!(mlkem768::PublicKey::from_bytes(&bad[1..]).is_err());
    }

    #[test]
    fn tampered_ciphertext_gives_a_different_secret() {
        let a = mlkem1024::KeyPair::generate(&mut OsRng);
        let pk = mlkem1024::PublicKey::from_bytes(a.public_bytes()).unwrap();
        let (mut ct, ss) = pk.encapsulate(&mut OsRng);
        ct[10] ^= 1;
        assert_ne!(*a.decapsulate(&ct).unwrap(), *ss);
        assert!(a.decapsulate(&ct[1..]).is_err());
    }
}
