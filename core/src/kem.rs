//! Thin, memory-safe wrappers around libcrux ML-KEM (FIPS 203).
//!
//! libcrux's ML-KEM is formally verified (hax + F\*) for functional correctness,
//! panic freedom and secret-independent timing. These wrappers add what this crate
//! needs on top:
//! * key pairs are stored as their 64-byte FIPS 203 seed `d ‖ z`, which is what gets
//!   exported to encrypted storage;
//! * seeds, expanded private keys and shared secrets live in heap buffers
//!   ([`SecretBox`]) that are wiped on drop (libcrux's own types don't do this);
//! * [`decapsulate_with_seed`] holds no expanded key at all: it expands the seed,
//!   decapsulates and wipes, for keys that wait a long time (the PQ ratchet);
//! * public keys from other people always go through libcrux's FIPS 203 §7.2 input
//!   validation before use.
//!
//! Known limit: libcrux takes seeds and randomness by value and returns keys by
//! value, so copies briefly sit in libcrux's own stack frames. Our copies are
//! wiped explicitly, and [`scrub_stack`] then overwrites the region those frames
//! used. That is the most safe Rust can do without the library writing into
//! caller memory.

use rand_core::CryptoRngCore;
use zeroize::Zeroize;

use crate::Error;
use crate::secret::{SecretBox, scrub_stack};

/// An ML-KEM shared secret (32 bytes) on the heap, wiped on drop.
pub(crate) type SharedSecret = SecretBox<32>;

/// A 64-byte ML-KEM seed (`d ‖ z`) on the heap, wiped on drop.
pub(crate) type Seed = SecretBox<64>;

fn take_shared_secret(mut ss: [u8; 32]) -> SharedSecret {
    let mut out = SharedSecret::zeroed();
    out.copy_from_slice(&ss);
    ss.zeroize();
    out
}

macro_rules! ml_kem_variant {
    ($module:ident, $lib:ident, $sk:ident, $pk:ident, $ct:ident, $sk_len:expr, $pk_len:expr, $ct_len:expr, $doc:literal) => {
        #[doc = $doc]
        pub(crate) mod $module {
            use super::*;
            use libcrux_ml_kem::$lib as imp;
            use libcrux_ml_kem::$lib::{$ct as Ciphertext, $pk as LibPublicKey, $sk as LibPrivateKey};

            /// Encoded public (encapsulation) key length in bytes.
            pub(crate) const PUBLIC_KEY_LEN: usize = $pk_len;
            /// Ciphertext length in bytes.
            pub(crate) const CIPHERTEXT_LEN: usize = $ct_len;
            /// Expanded private key length in bytes.
            const PRIVATE_KEY_LEN: usize = $sk_len;

            /// A private key that is zeroed on drop.
            struct PrivateKey(LibPrivateKey);
            impl Drop for PrivateKey {
                fn drop(&mut self) {
                    self.0[0..].zeroize();
                }
            }

            /// Expands a seed into a heap private key and the public key.
            fn expand(seed: &Seed) -> (Box<PrivateKey>, LibPublicKey) {
                let mut randomness = **seed;
                let pair = imp::generate_key_pair(randomness);
                randomness.zeroize();
                let mut private = Box::new(PrivateKey(LibPrivateKey::from([0u8; PRIVATE_KEY_LEN])));
                private.0[0..].copy_from_slice(pair.private_key().as_slice());
                let public = LibPublicKey::from(*pair.public_key().as_slice());
                let (mut stack_copy, _) = pair.into_parts();
                stack_copy[0..].zeroize();
                scrub_stack();
                (private, public)
            }

            /// A key pair derived from a 64-byte seed. Seed and private key are on
            /// the heap and wiped on drop.
            pub(crate) struct KeyPair {
                seed: Seed,
                private: Box<PrivateKey>,
                public: LibPublicKey,
            }

            impl KeyPair {
                pub(crate) fn from_seed(seed: Seed) -> Self {
                    let (private, public) = expand(&seed);
                    Self { seed, private, public }
                }

                pub(crate) fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R) -> Self {
                    Self::from_seed(Seed::random(rng))
                }

                pub(crate) fn seed(&self) -> &Seed {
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
                    let ss = take_shared_secret(imp::decapsulate(&self.private.0, &ct));
                    scrub_stack();
                    Ok(ss)
                }
            }

            /// The public key for a seed.
            #[allow(dead_code)] // only the 768 variant needs it today
            pub(crate) fn public_from_seed(seed: &Seed) -> Box<[u8; PUBLIC_KEY_LEN]> {
                let (_private, public) = expand(seed);
                Box::new(*public.as_slice())
            }

            /// Decapsulates with only a seed: the private key is expanded, used once
            /// and wiped, so nothing but the 64-byte heap seed is kept while waiting.
            #[allow(dead_code)] // only the 768 variant needs it today
            pub(crate) fn decapsulate_with_seed(seed: &Seed, ciphertext: &[u8]) -> Result<SharedSecret, Error> {
                let ct = Ciphertext::try_from(ciphertext).map_err(|_| Error::Malformed)?;
                let (private, _public) = expand(seed);
                let ss = take_shared_secret(imp::decapsulate(&private.0, &ct));
                drop(private);
                scrub_stack();
                Ok(ss)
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
                    let mut m = SecretBox::<32>::random(rng);
                    let mut randomness = *m;
                    let (ct, ss) = imp::encapsulate(&self.0, randomness);
                    randomness.zeroize();
                    m.zeroize();
                    let out = take_shared_secret(ss);
                    scrub_stack();
                    (*ct.as_slice(), out)
                }
            }
        }
    };
}

ml_kem_variant!(mlkem768, mlkem768, MlKem768PrivateKey, MlKem768PublicKey, MlKem768Ciphertext, 2400, 1184, 1088, "ML-KEM-768: used by Sealed Sender.");
ml_kem_variant!(mlkem1024, mlkem1024, MlKem1024PrivateKey, MlKem1024PublicKey, MlKem1024Ciphertext, 3168, 1568, 1568, "ML-KEM-1024: used by PQXDH prekeys, as in Signal.");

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
        let b = mlkem1024::KeyPair::from_seed(a.seed().clone());
        assert_eq!(a.public_bytes(), b.public_bytes());
        let c = mlkem768::KeyPair::generate(&mut OsRng);
        assert_eq!(*mlkem768::public_from_seed(c.seed()), *c.public_bytes());
        let pk = mlkem768::PublicKey::from_bytes(c.public_bytes()).unwrap();
        let (ct, ss) = pk.encapsulate(&mut OsRng);
        assert_eq!(*mlkem768::decapsulate_with_seed(c.seed(), &ct).unwrap(), *ss);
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
