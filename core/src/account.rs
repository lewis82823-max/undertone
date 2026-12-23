//! Offline account creation: account number, identity keys, Sealed Sender KEM key
//! and safety numbers.
//!
//! Nothing here touches the network. An account is nothing more than random numbers
//! made on this device: there is no phone number, email or username to collect.
//!
//! ## What an account is
//! * **Account number**: 16 uniformly random decimal digits (about 53.2 bits).
//!   It is the user's mailbox address, which they share with contacts. It is *not* a
//!   credential: getting into a mailbox requires a signature from the identity key.
//! * **Identity signing key** (Ed25519): signs published key material.
//! * **Identity DH key** (X25519): authenticates the sender inside Sealed Sender.
//! * **Sealed Sender KEM key** (ML-KEM-768): post-quantum half of the hybrid
//!   envelope encryption, signed by the identity signing key.
//!
//! Secret keys are zeroed when they are dropped and are never printed by `Debug`.

use core::fmt;

use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rand_core::{CryptoRngCore, OsRng};
use sha2::{Digest, Sha512};
use subtle::ConstantTimeEq;
use x25519_dalek::{PublicKey as X25519Public, StaticSecret};
use zeroize::Zeroizing;

use crate::Error;
use crate::kem::mlkem768;

/// Number of possible account numbers: 10^16.
const ACCOUNT_SPACE: u64 = 10_000_000_000_000_000;
/// Largest multiple of `ACCOUNT_SPACE` that fits in a u64. Values at or above it are
/// rejected so the result is exactly uniform (no modulo bias).
const ACCOUNT_REJECT_AT: u64 = (u64::MAX / ACCOUNT_SPACE) * ACCOUNT_SPACE;

/// Size of an ML-KEM-768 encapsulation (public) key in bytes.
pub const KEM_PUBLIC_KEY_LEN: usize = mlkem768::PUBLIC_KEY_LEN;

/// Version-tagged magic prefix of the secret-key export format.
const SECRET_MAGIC: &[u8; 4] = b"UTA\x01";
/// Length of [`Account::to_secret_bytes`]: magic + account + Ed25519 seed + X25519
/// secret + ML-KEM seed (d, z).
pub const SECRET_EXPORT_LEN: usize = 4 + 8 + 32 + 32 + 64;

const KEM_SIG_CONTEXT: &[u8] = b"undertone/v1/sealed-sender-kem-key";
const SAFETY_VERSION: [u8; 2] = [0x00, 0x01];
/// Iterations of SHA-512 per fingerprint half, as in Signal's safety numbers. This
/// makes it expensive to search for a second key whose number looks similar.
const SAFETY_ITERATIONS: usize = 5200;

/* ------------------------------------------------------------------------- */
/* Account number                                                             */
/* ------------------------------------------------------------------------- */

/// A 16-digit account number, e.g. `4821 0937 1150 6624`.
///
/// Leading zeros are allowed, so every value in `0..10^16` is valid. `Debug` is
/// redacted so account numbers don't end up in logs by accident.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct AccountNumber(u64);

impl AccountNumber {
    /// Draws a uniformly random account number from a cryptographic RNG.
    ///
    /// Uses rejection sampling; the expected number of draws is 1.0004.
    pub fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R) -> Self {
        loop {
            let x = rng.next_u64();
            if x < ACCOUNT_REJECT_AT {
                return Self(x % ACCOUNT_SPACE);
            }
        }
    }

    /// Builds an account number from its integer value (`0..10^16`).
    pub fn from_u64(value: u64) -> Result<Self, Error> {
        if value < ACCOUNT_SPACE {
            Ok(Self(value))
        } else {
            Err(Error::InvalidAccountNumber)
        }
    }

    /// Integer value of the account number.
    pub fn as_u64(self) -> u64 {
        self.0
    }

    /// Big-endian bytes, used inside signed and hashed structures.
    pub fn to_bytes(self) -> [u8; 8] {
        self.0.to_be_bytes()
    }

    /// Inverse of [`AccountNumber::to_bytes`].
    pub fn from_bytes(bytes: [u8; 8]) -> Result<Self, Error> {
        Self::from_u64(u64::from_be_bytes(bytes))
    }

    /// Parses user input. Spaces and hyphens are ignored; anything else must be
    /// one of exactly 16 ASCII digits.
    pub fn parse(input: &str) -> Result<Self, Error> {
        let mut value: u64 = 0;
        let mut digits = 0usize;
        for c in input.chars() {
            match c {
                ' ' | '-' | '\u{00a0}' => continue,
                '0'..='9' => {
                    digits += 1;
                    if digits > 16 {
                        return Err(Error::InvalidAccountNumber);
                    }
                    // 16 digits < 10^16 < 2^64, so this can't overflow.
                    value = value * 10 + u64::from(c as u8 - b'0');
                }
                _ => return Err(Error::InvalidAccountNumber),
            }
        }
        if digits != 16 {
            return Err(Error::InvalidAccountNumber);
        }
        Self::from_u64(value)
    }
}

impl fmt::Display for AccountNumber {
    /// Formats as four groups of four digits: `0042 1337 0000 9001`.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = format!("{:016}", self.0);
        let (a, rest) = s.split_at(4);
        let (b, rest) = rest.split_at(4);
        let (c, d) = rest.split_at(4);
        write!(f, "{a} {b} {c} {d}")
    }
}

impl fmt::Debug for AccountNumber {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("AccountNumber(<redacted>)")
    }
}

/* ------------------------------------------------------------------------- */
/* Public identity                                                            */
/* ------------------------------------------------------------------------- */

/// The public half of an account: what contacts store and what safety numbers cover.
#[derive(Clone, PartialEq, Eq)]
pub struct PublicIdentity {
    /// Mailbox address.
    pub account: AccountNumber,
    /// Ed25519 identity verifying key.
    pub signing: VerifyingKey,
    /// X25519 identity public key.
    pub dh: X25519Public,
}

impl PublicIdentity {
    /// Serialized length: account (8) + Ed25519 (32) + X25519 (32).
    pub const LEN: usize = 72;

    /// Fixed-length encoding: `account || ed25519_pub || x25519_pub`.
    pub fn to_bytes(&self) -> [u8; Self::LEN] {
        let mut out = [0u8; Self::LEN];
        let (a, rest) = out.split_at_mut(8);
        let (s, d) = rest.split_at_mut(32);
        a.copy_from_slice(&self.account.to_bytes());
        s.copy_from_slice(self.signing.as_bytes());
        d.copy_from_slice(self.dh.as_bytes());
        out
    }

    /// Decodes and validates a public identity. Rejects small-order (weak) keys.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() != Self::LEN {
            return Err(Error::Malformed);
        }
        let (a, rest) = bytes.split_at(8);
        let (s, d) = rest.split_at(32);
        let account = AccountNumber::from_bytes(a.try_into().map_err(|_| Error::Malformed)?)?;
        let signing = VerifyingKey::from_bytes(s.try_into().map_err(|_| Error::Malformed)?)
            .map_err(|_| Error::InvalidKey)?;
        if signing.is_weak() {
            return Err(Error::InvalidKey);
        }
        let dh_bytes: [u8; 32] = d.try_into().map_err(|_| Error::Malformed)?;
        let dh = X25519Public::from(dh_bytes);
        if !x25519_is_contributory(&dh) {
            return Err(Error::InvalidKey);
        }
        Ok(Self { account, signing, dh })
    }

    /// Verifies a signature this identity made with [`Account::sign`] under the
    /// same `context` (strict Ed25519). Used by servers to check mailbox access.
    pub fn verify(&self, context: &[u8], message: &[u8], signature: &Signature) -> Result<(), Error> {
        verify_domain(self, context, message, signature)
    }

    /// This party's 30-digit half of a safety number.
    fn fingerprint_digits(&self) -> [u8; 30] {
        let mut h = Sha512::new();
        h.update(SAFETY_VERSION);
        h.update(self.signing.as_bytes());
        h.update(self.dh.as_bytes());
        h.update(self.account.to_bytes());
        let mut digest = h.finalize();
        for _ in 0..SAFETY_ITERATIONS {
            let mut h = Sha512::new();
            h.update(digest);
            h.update(self.signing.as_bytes());
            h.update(self.dh.as_bytes());
            digest = h.finalize();
        }
        let mut digits = [0u8; 30];
        for (group, chunk) in digest.chunks_exact(5).take(6).enumerate() {
            let mut n: u64 = 0;
            for &b in chunk {
                n = (n << 8) | u64::from(b);
            }
            let mut v = n % 100_000;
            for i in (0..5).rev() {
                if let Some(slot) = digits.get_mut(group * 5 + i) {
                    *slot = b'0' + (v % 10) as u8;
                }
                v /= 10;
            }
        }
        digits
    }
}

impl fmt::Debug for PublicIdentity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("PublicIdentity(<redacted>)")
    }
}

/// Returns true unless `pk` is one of the X25519 points of small order, for which
/// every shared secret is all zeros. Checked by doing a DH with a fixed scalar:
/// the result is all-zero exactly for small-order inputs (RFC 7748 section 6.1).
pub(crate) fn x25519_is_contributory(pk: &X25519Public) -> bool {
    let probe = StaticSecret::from([0x42u8; 32]);
    probe.diffie_hellman(pk).was_contributory()
}

/// A 60-digit safety number for a pair of identities, shown as 12 groups of 5.
///
/// Both sides compute the same number. If it matches when compared out of band
/// (in person, by QR code or on a voice call), no one is in the middle.
#[derive(Clone, PartialEq, Eq)]
pub struct SafetyNumber([u8; 60]);

impl SafetyNumber {
    /// Computes the safety number for two identities (order does not matter).
    pub fn new(a: &PublicIdentity, b: &PublicIdentity) -> Self {
        let fa = a.fingerprint_digits();
        let fb = b.fingerprint_digits();
        let (first, second) = if fa <= fb { (fa, fb) } else { (fb, fa) };
        let mut out = [0u8; 60];
        let (x, y) = out.split_at_mut(30);
        x.copy_from_slice(&first);
        y.copy_from_slice(&second);
        Self(out)
    }

    /// The 60 ASCII digits.
    pub fn digits(&self) -> &str {
        // Only ASCII digits are ever written into the array.
        core::str::from_utf8(&self.0).unwrap_or_default()
    }

    /// Constant-time comparison against a number scanned or typed by the user.
    /// Spaces are ignored.
    pub fn matches(&self, other: &str) -> bool {
        let cleaned: Vec<u8> = other.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
        cleaned.len() == 60 && bool::from(self.0.as_slice().ct_eq(cleaned.as_slice()))
    }
}

impl fmt::Display for SafetyNumber {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, group) in self.0.chunks_exact(5).enumerate() {
            if i > 0 {
                f.write_str(if i % 4 == 0 { "\n" } else { " " })?;
            }
            f.write_str(core::str::from_utf8(group).map_err(|_| fmt::Error)?)?;
        }
        Ok(())
    }
}

impl fmt::Debug for SafetyNumber {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "SafetyNumber({})", self.digits())
    }
}

/* ------------------------------------------------------------------------- */
/* Sealed Sender KEM key                                                      */
/* ------------------------------------------------------------------------- */

/// A recipient's published ML-KEM-768 key, signed by their identity key.
#[derive(Clone, PartialEq)]
pub struct SignedKemPublicKey {
    /// Encoded ML-KEM-768 encapsulation key (1184 bytes).
    pub key: Box<[u8; KEM_PUBLIC_KEY_LEN]>,
    /// Ed25519 signature over the key, bound to the owner's identity.
    pub signature: Signature,
}

impl SignedKemPublicKey {
    /// Encoded length: `key ‖ signature`.
    pub const LEN: usize = KEM_PUBLIC_KEY_LEN + 64;
    /// Canonical encoding.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(Self::LEN);
        out.extend_from_slice(self.key.as_slice());
        out.extend_from_slice(&self.signature.to_bytes());
        out
    }
    /// Decodes; the signature is checked by `VerifiedRecipient::new`.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() != Self::LEN {
            return Err(Error::Malformed);
        }
        let (k, sig) = bytes.split_at(KEM_PUBLIC_KEY_LEN);
        let key: Box<[u8; KEM_PUBLIC_KEY_LEN]> = Box::new(k.try_into().map_err(|_| Error::Malformed)?);
        let sig: [u8; 64] = sig.try_into().map_err(|_| Error::Malformed)?;
        Ok(Self { key, signature: Signature::from_bytes(&sig) })
    }
}

impl fmt::Debug for SignedKemPublicKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SignedKemPublicKey(..)")
    }
}

/// `context ‖ 0x00 ‖ message`: what [`Account::sign`] actually signs. Contexts are
/// fixed ASCII labels without NUL bytes, so the encoding is unambiguous.
pub(crate) fn domain_message(context: &[u8], message: &[u8]) -> Vec<u8> {
    let mut m = Vec::with_capacity(context.len() + 1 + message.len());
    m.extend_from_slice(context);
    m.push(0);
    m.extend_from_slice(message);
    m
}

/// Verifies a signature made with [`Account::sign`] (strict Ed25519: rejects
/// malleable signatures and small-order keys).
pub(crate) fn verify_domain(
    identity: &PublicIdentity,
    context: &[u8],
    message: &[u8],
    signature: &Signature,
) -> Result<(), Error> {
    identity
        .signing
        .verify_strict(&domain_message(context, message), signature)
        .map_err(|_| Error::BadSignature)
}

/// The message an identity signs to publish its KEM key. Binds the key to the
/// account number and to the X25519 identity key.
pub(crate) fn kem_signature_message(owner: &PublicIdentity, kem_key: &[u8]) -> Vec<u8> {
    let mut m = Vec::with_capacity(KEM_SIG_CONTEXT.len() + 8 + 32 + kem_key.len());
    m.extend_from_slice(KEM_SIG_CONTEXT);
    m.extend_from_slice(&owner.account.to_bytes());
    m.extend_from_slice(owner.dh.as_bytes());
    m.extend_from_slice(kem_key);
    m
}

/* ------------------------------------------------------------------------- */
/* Account                                                                    */
/* ------------------------------------------------------------------------- */

/// A complete account with all of its secret keys. Created offline.
///
/// All secret material is wiped from memory when the value is dropped.
pub struct Account {
    number: AccountNumber,
    signing: SigningKey,
    dh: StaticSecret,
    kem: mlkem768::KeyPair,
}

impl Account {
    /// Creates a new account using the operating system's CSPRNG. Fully offline.
    pub fn generate_offline() -> Self {
        Self::generate(&mut OsRng)
    }

    /// Creates a new account from the given CSPRNG.
    ///
    /// Note: the account number is not checked for uniqueness here (that needs a
    /// server). With 10^16 numbers the chance that two of 100 million accounts
    /// collide is about 0.05%; registration must reject a taken number and the
    /// client then calls this again.
    pub fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R) -> Self {
        let number = AccountNumber::generate(rng);
        let mut seed = Zeroizing::new([0u8; 32]);
        rng.fill_bytes(seed.as_mut());
        let signing = SigningKey::from_bytes(&seed);
        let dh = loop {
            let s = StaticSecret::random_from_rng(&mut *rng);
            // A clamped scalar can't produce a small-order public key, but check
            // anyway rather than rely on it.
            if x25519_is_contributory(&X25519Public::from(&s)) {
                break s;
            }
        };
        let kem = mlkem768::KeyPair::generate(rng);
        Self { number, signing, dh, kem }
    }

    /// The account number (mailbox address).
    pub fn number(&self) -> AccountNumber {
        self.number
    }

    /// The public identity to share with contacts.
    pub fn public_identity(&self) -> PublicIdentity {
        PublicIdentity {
            account: self.number,
            signing: self.signing.verifying_key(),
            dh: X25519Public::from(&self.dh),
        }
    }

    /// The signed ML-KEM key to publish so others can send Sealed Sender messages.
    pub fn signed_kem_public_key(&self) -> SignedKemPublicKey {
        let key = Box::new(*self.kem.public_bytes());
        let msg = kem_signature_message(&self.public_identity(), key.as_slice());
        SignedKemPublicKey { signature: self.signing.sign(&msg), key }
    }

    /// Safety number between this account and a contact.
    pub fn safety_number(&self, contact: &PublicIdentity) -> SafetyNumber {
        SafetyNumber::new(&self.public_identity(), contact)
    }

    pub(crate) fn dh_secret(&self) -> &StaticSecret {
        &self.dh
    }

    pub(crate) fn kem(&self) -> &mlkem768::KeyPair {
        &self.kem
    }

    /// Signs arbitrary bytes with the identity key, under a caller-supplied
    /// domain-separation context (e.g. mailbox login challenges).
    pub fn sign(&self, context: &'static [u8], message: &[u8]) -> Signature {
        self.signing.sign(&domain_message(context, message))
    }

    /// Exports every secret as a fixed 140-byte buffer, for storing in the
    /// encrypted local database. The buffer is wiped when dropped.
    pub fn to_secret_bytes(&self) -> Zeroizing<Vec<u8>> {
        let mut out = Zeroizing::new(Vec::with_capacity(SECRET_EXPORT_LEN));
        out.extend_from_slice(SECRET_MAGIC);
        out.extend_from_slice(&self.number.to_bytes());
        out.extend_from_slice(self.signing.as_bytes());
        out.extend_from_slice(self.dh.as_bytes());
        out.extend_from_slice(self.kem.seed().as_slice());
        out
    }

    /// Restores an account from [`Account::to_secret_bytes`].
    pub fn from_secret_bytes(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() != SECRET_EXPORT_LEN {
            return Err(Error::Malformed);
        }
        let (magic, rest) = bytes.split_at(4);
        let (num, rest) = rest.split_at(8);
        let (sig, rest) = rest.split_at(32);
        let (dh, kem) = rest.split_at(32);
        if !bool::from(magic.ct_eq(SECRET_MAGIC.as_slice())) {
            return Err(Error::Malformed);
        }
        let number = AccountNumber::from_bytes(num.try_into().map_err(|_| Error::Malformed)?)?;

        let mut sig_seed = Zeroizing::new([0u8; 32]);
        sig_seed.copy_from_slice(sig);
        let signing = SigningKey::from_bytes(&sig_seed);

        let mut dh_bytes = Zeroizing::new([0u8; 32]);
        dh_bytes.copy_from_slice(dh);
        let dh = StaticSecret::from(*dh_bytes);
        if !x25519_is_contributory(&X25519Public::from(&dh)) {
            return Err(Error::InvalidKey);
        }

        let kem_seed = crate::secret::SecretBox::<64>::from_slice(kem)?;
        Ok(Self { number, signing, dh, kem: mlkem768::KeyPair::from_seed(kem_seed) })
    }
}

impl fmt::Debug for Account {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Account(<secret>)")
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::panic)]
mod tests {
    use super::*;
    use rand_core::{RngCore, SeedableRng};

    /// Deterministic RNG for reproducible tests only (ChaCha20 via the KEM's deps
    /// isn't exposed, so use a simple counter-mode SHA-512 generator).
    struct TestRng([u8; 32], u64);
    impl RngCore for TestRng {
        fn next_u32(&mut self) -> u32 {
            self.next_u64() as u32
        }
        fn next_u64(&mut self) -> u64 {
            let mut b = [0u8; 8];
            self.fill_bytes(&mut b);
            u64::from_le_bytes(b)
        }
        fn fill_bytes(&mut self, dest: &mut [u8]) {
            for chunk in dest.chunks_mut(64) {
                let mut h = Sha512::new();
                h.update(self.0);
                h.update(self.1.to_le_bytes());
                self.1 += 1;
                let d = h.finalize();
                chunk.copy_from_slice(&d[..chunk.len()]);
            }
        }
        fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), rand_core::Error> {
            self.fill_bytes(dest);
            Ok(())
        }
    }
    impl rand_core::CryptoRng for TestRng {}
    impl SeedableRng for TestRng {
        type Seed = [u8; 32];
        fn from_seed(seed: [u8; 32]) -> Self {
            Self(seed, 0)
        }
    }

    #[test]
    fn account_numbers_are_16_digits_and_parse_back() {
        for _ in 0..1000 {
            let n = AccountNumber::generate(&mut OsRng);
            assert!(n.as_u64() < ACCOUNT_SPACE);
            let s = n.to_string();
            assert_eq!(s.len(), 19);
            assert_eq!(AccountNumber::parse(&s).unwrap(), n);
            assert_eq!(AccountNumber::parse(&s.replace(' ', "-")).unwrap(), n);
        }
        assert_eq!(AccountNumber::from_u64(42).unwrap().to_string(), "0000 0000 0000 0042");
    }

    #[test]
    fn account_number_parse_rejects_bad_input() {
        for bad in ["", "123", "1234 5678 9012 345", "1234 5678 9012 34567", "1234 5678 9012 345a", "١٢٣٤٥٦٧٨٩٠١٢٣٤٥٦"] {
            assert_eq!(AccountNumber::parse(bad), Err(Error::InvalidAccountNumber), "{bad}");
        }
        assert!(AccountNumber::from_u64(ACCOUNT_SPACE).is_err());
    }

    #[test]
    fn rejection_sampling_rejects_the_biased_tail() {
        struct Fixed(Vec<u64>);
        impl RngCore for Fixed {
            fn next_u32(&mut self) -> u32 { 0 }
            fn next_u64(&mut self) -> u64 { self.0.remove(0) }
            fn fill_bytes(&mut self, _: &mut [u8]) {}
            fn try_fill_bytes(&mut self, _: &mut [u8]) -> Result<(), rand_core::Error> { Ok(()) }
        }
        impl rand_core::CryptoRng for Fixed {}
        let mut r = Fixed(vec![u64::MAX, ACCOUNT_REJECT_AT, 7]);
        assert_eq!(AccountNumber::generate(&mut r).as_u64(), 7);
    }

    #[test]
    fn debug_output_never_contains_secrets() {
        let a = Account::generate_offline();
        let dbg = format!("{a:?} {:?} {:?}", a.number(), a.public_identity());
        assert!(!dbg.contains(&a.number().to_string().replace(' ', "")[..8]));
        assert!(dbg.contains("redacted") && dbg.contains("secret"));
    }

    #[test]
    fn secret_export_round_trips() {
        let a = Account::generate(&mut TestRng::from_seed([7; 32]));
        let bytes = a.to_secret_bytes();
        assert_eq!(bytes.len(), SECRET_EXPORT_LEN);
        let b = Account::from_secret_bytes(&bytes).unwrap();
        assert!(a.public_identity() == b.public_identity());
        assert_eq!(a.signed_kem_public_key().key, b.signed_kem_public_key().key);
        // Ed25519 signatures are deterministic, so they must match too.
        assert_eq!(a.signed_kem_public_key().signature, b.signed_kem_public_key().signature);

        let mut bad = bytes.to_vec();
        bad[0] ^= 1;
        assert!(Account::from_secret_bytes(&bad).is_err());
        assert!(Account::from_secret_bytes(&bytes[..SECRET_EXPORT_LEN - 1]).is_err());
    }

    #[test]
    fn generation_is_deterministic_given_rng_and_distinct_otherwise() {
        let a = Account::generate(&mut TestRng::from_seed([1; 32]));
        let b = Account::generate(&mut TestRng::from_seed([1; 32]));
        let c = Account::generate_offline();
        assert!(a.public_identity() == b.public_identity());
        assert!(a.public_identity() != c.public_identity());
    }

    #[test]
    fn public_identity_round_trips_and_rejects_weak_keys() {
        let id = Account::generate_offline().public_identity();
        assert!(PublicIdentity::from_bytes(&id.to_bytes()).unwrap() == id);
        let mut weak = id.to_bytes();
        weak[40..72].copy_from_slice(&[0u8; 32]); // X25519 all-zero point (order 4)
        assert_eq!(PublicIdentity::from_bytes(&weak), Err(Error::InvalidKey));
        let mut weak_ed = id.to_bytes();
        weak_ed[8..40].copy_from_slice(&{
            let mut p = [0u8; 32];
            p[0] = 1; // Ed25519 identity point, small order
            p
        });
        assert_eq!(PublicIdentity::from_bytes(&weak_ed), Err(Error::InvalidKey));
    }

    #[test]
    fn safety_numbers_are_symmetric_and_key_sensitive() {
        let a = Account::generate_offline();
        let b = Account::generate_offline();
        let c = Account::generate_offline();
        let ab = a.safety_number(&b.public_identity());
        let ba = b.safety_number(&a.public_identity());
        assert_eq!(ab, ba);
        assert_eq!(ab.digits().len(), 60);
        assert!(ab.digits().bytes().all(|d| d.is_ascii_digit()));
        assert!(ab.matches(&ab.to_string()));
        assert_ne!(ab, a.safety_number(&c.public_identity()));
        assert!(!ab.matches(&a.safety_number(&c.public_identity()).to_string()));
        assert!(!ab.matches("123"));
    }

    #[test]
    fn kem_key_signature_verifies_and_is_bound_to_owner() {
        let a = Account::generate_offline();
        let b = Account::generate_offline();
        let signed = a.signed_kem_public_key();
        let msg = kem_signature_message(&a.public_identity(), signed.key.as_slice());
        assert!(a.public_identity().signing.verify_strict(&msg, &signed.signature).is_ok());
        let other = kem_signature_message(&b.public_identity(), signed.key.as_slice());
        assert!(a.public_identity().signing.verify_strict(&other, &signed.signature).is_err());
    }
}
