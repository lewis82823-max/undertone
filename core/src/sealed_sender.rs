//! Hybrid post-quantum Sealed Sender.
//!
//! The server only learns which mailbox an envelope goes to. The sender's identity,
//! the content and the content's length are hidden from it.
//!
//! ## Construction (`version = 0x01`)
//!
//! This follows Signal's Sealed Sender v1 (an ephemeral layer that hides who sent the
//! message, then a static layer that authenticates them), with two changes: the
//! ephemeral layer is a **hybrid X25519 + ML-KEM-768** KEM, so recording envelopes
//! today and breaking X25519 with a quantum computer later reveals nothing; and the
//! content is **padded to one fixed size**, so every envelope is exactly
//! [`ENVELOPE_LEN`] bytes.
//!
//! ```text
//! Sender S (identity dh key s, account a_S)  ──►  Recipient R (dh key r, KEM key ek_R)
//!
//! e  ← X25519 ephemeral          (ct_K, ss_K) ← ML-KEM-768.Encaps(ek_R)
//! header = 0x01 ‖ e_pub ‖ ct_K
//!
//! Layer 1, hides the sender:
//!   ikm  = X25519(e, r) ‖ ss_K
//!   info = 0x01 ‖ e_pub ‖ r_pub ‖ SHA-256(ek_R) ‖ SHA-256(ct_K)
//!   chain ‖ k1 ‖ n1 = HKDF-SHA-256(salt = "…/ephemeral", ikm, info)
//!   c_static = ChaCha20-Poly1305(k1, n1, aad = header, a_S ‖ S_sign_pub ‖ s_pub)
//!
//! Layer 2, authenticates the sender:
//!   ikm  = X25519(s, r)
//!   k2 ‖ n2 = HKDF-SHA-256(salt = chain, ikm, info = "…/static" ‖ header ‖ c_static)
//!   c_body = ChaCha20-Poly1305(k2, n2, aad = header ‖ c_static, pad(content))
//!
//! envelope = header ‖ c_static ‖ c_body          (always 3,273 bytes)
//! ```
//!
//! ### Security properties and limits (read before using)
//! * **Sender anonymity**: only the holder of `r` *and* the ML-KEM secret can
//!   learn who sent an envelope. An attacker needs to break both X25519 and
//!   ML-KEM-768 (hybrid security).
//! * **Sender authentication**: layer 2 can only be produced by someone holding
//!   `s` or `r`. It is deniable (no signature), like Signal's.
//! * **Not provided here, by design**: replay protection and forward secrecy for
//!   the *content* come from the Double Ratchet session carried inside, the next
//!   module. Sealed Sender itself uses long-term recipient keys, so the KEM key must
//!   be rotated regularly.
//! * **Key compromise impersonation**: whoever steals a recipient's `r` can forge
//!   envelopes *to that recipient* that appear to come from anyone. This is inherent
//!   in DH-based deniable authentication (Signal has it too), and the Double
//!   Ratchet layer limits the damage.
//! * Low-order X25519 points are rejected. Without that check, a sender who claims a
//!   low-order identity key makes `X25519(s, r)` all zeros and could forge layer 2
//!   using only values they already know.
//! * Every open failure returns the same [`Error::Decrypt`], so there is no oracle.

use chacha20poly1305::aead::{AeadInPlace, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce, Tag};
use hkdf::Hkdf;
use ml_kem::kem::{Decapsulate, Encapsulate, EncapsulationKey};
use ml_kem::{Ciphertext, EncodedSizeUser, MlKem768, MlKem768Params};
use rand_core::{CryptoRngCore, OsRng};
use sha2::{Digest, Sha256};
use subtle::{Choice, ConditionallySelectable, ConstantTimeEq};
use x25519_dalek::{EphemeralSecret, PublicKey as X25519Public};
use zeroize::{Zeroize, Zeroizing};

use crate::account::{
    Account, KEM_PUBLIC_KEY_LEN, PublicIdentity, SignedKemPublicKey, kem_signature_message,
    x25519_is_contributory,
};
use crate::Error;

/// Envelope format version.
pub const VERSION: u8 = 0x01;
/// Every envelope's content is padded to exactly this many bytes.
pub const PADDED_CONTENT_LEN: usize = 2048;
/// Largest content that fits in one envelope (one byte is used by the padding).
pub const MAX_CONTENT_LEN: usize = PADDED_CONTENT_LEN - 1;

const KEM_CT_LEN: usize = 1088;
const TAG_LEN: usize = 16;
const HEADER_LEN: usize = 1 + 32 + KEM_CT_LEN;
const STATIC_PLAIN_LEN: usize = PublicIdentity::LEN;
const STATIC_CT_LEN: usize = STATIC_PLAIN_LEN + TAG_LEN;
const BODY_CT_LEN: usize = PADDED_CONTENT_LEN + TAG_LEN;
/// Exact size in bytes of every sealed envelope.
pub const ENVELOPE_LEN: usize = HEADER_LEN + STATIC_CT_LEN + BODY_CT_LEN;

const SALT_EPHEMERAL: &[u8] = b"undertone/v1/sealed-sender/ephemeral";
const INFO_STATIC: &[u8] = b"undertone/v1/sealed-sender/static";

/// A recipient whose published KEM key has been checked against their identity.
///
/// The only way to get one is [`VerifiedRecipient::new`], so it is impossible to
/// seal to an unsigned or mismatched key.
#[derive(Clone)]
pub struct VerifiedRecipient {
    identity: PublicIdentity,
    kem_key: EncapsulationKey<MlKem768Params>,
    kem_key_hash: [u8; 32],
}

impl core::fmt::Debug for VerifiedRecipient {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("VerifiedRecipient(<redacted>)")
    }
}

impl VerifiedRecipient {
    /// Checks the KEM key signature (strict Ed25519 verification) and the ML-KEM
    /// encapsulation key encoding (the FIPS 203 §7.2 modulus check).
    ///
    /// `identity` must come from the user's contact list, ideally confirmed with a
    /// safety number. Never take it from the same server response as the KEM key
    /// without that check.
    pub fn new(identity: &PublicIdentity, signed: &SignedKemPublicKey) -> Result<Self, Error> {
        let msg = kem_signature_message(identity, signed.key.as_slice());
        identity
            .signing
            .verify_strict(&msg, &signed.signature)
            .map_err(|_| Error::BadSignature)?;
        let encoded = ml_kem::Encoded::<EncapsulationKey<MlKem768Params>>::try_from(signed.key.as_slice())
            .map_err(|_| Error::InvalidKey)?;
        let kem_key = EncapsulationKey::<MlKem768Params>::from_bytes(&encoded);
        // FIPS 203 modulus check: decoding then re-encoding must give the same bytes.
        if !bool::from(kem_key.as_bytes().as_slice().ct_eq(signed.key.as_slice())) {
            return Err(Error::InvalidKey);
        }
        if !x25519_is_contributory(&identity.dh) {
            return Err(Error::InvalidKey);
        }
        Ok(Self { identity: identity.clone(), kem_key, kem_key_hash: sha256(signed.key.as_slice()) })
    }

    /// The recipient's identity.
    pub fn identity(&self) -> &PublicIdentity {
        &self.identity
    }
}

/// The result of opening an envelope.
pub struct Opened {
    /// The sender's identity. It is cryptographically authenticated, but it may be a
    /// stranger: look it up in the contact list before trusting it.
    pub sender: PublicIdentity,
    /// The decrypted content, without padding. Wiped when dropped.
    pub content: Zeroizing<Vec<u8>>,
}

impl core::fmt::Debug for Opened {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("Opened(<redacted>)")
    }
}

/// Seals `content` from `sender` to `recipient` using the OS CSPRNG.
pub fn seal(sender: &Account, recipient: &VerifiedRecipient, content: &[u8]) -> Result<Vec<u8>, Error> {
    seal_with_rng(&mut OsRng, sender, recipient, content)
}

/// Seals with a caller-supplied CSPRNG. Output is always [`ENVELOPE_LEN`] bytes.
pub fn seal_with_rng<R: CryptoRngCore + ?Sized>(
    rng: &mut R,
    sender: &Account,
    recipient: &VerifiedRecipient,
    content: &[u8],
) -> Result<Vec<u8>, Error> {
    if content.len() > MAX_CONTENT_LEN {
        return Err(Error::ContentTooLarge { max: MAX_CONTENT_LEN });
    }
    let sender_id = sender.public_identity();
    if sender_id.dh == recipient.identity.dh {
        // Sealing to yourself would make layer 2 use X25519(s, s); refuse it.
        return Err(Error::InvalidKey);
    }

    // Ephemeral hybrid KEM.
    let eph = EphemeralSecret::random_from_rng(&mut *rng);
    let eph_pub = X25519Public::from(&eph);
    let dh_e = eph.diffie_hellman(&recipient.identity.dh);
    if !dh_e.was_contributory() {
        return Err(Error::InvalidKey);
    }
    let (kem_ct, mut kem_ss) = recipient
        .kem_key
        .encapsulate(&mut KemRng(rng))
        .map_err(|_| Error::InvalidKey)?;

    let mut env = Vec::with_capacity(ENVELOPE_LEN);
    env.push(VERSION);
    env.extend_from_slice(eph_pub.as_bytes());
    env.extend_from_slice(kem_ct.as_slice());

    let l1 = layer1_keys(
        dh_e.as_bytes(),
        kem_ss.as_slice(),
        eph_pub.as_bytes(),
        recipient.identity.dh.as_bytes(),
        &recipient.kem_key_hash,
        kem_ct.as_slice(),
    )?;
    kem_ss.as_mut_slice().zeroize();
    drop(dh_e);

    // Layer 1: the sender's identity.
    let mut static_buf = Zeroizing::new(Vec::with_capacity(STATIC_CT_LEN));
    static_buf.extend_from_slice(&sender_id.to_bytes());
    let header = env.clone();
    aead_seal(&l1.key, &l1.nonce, &header, &mut static_buf)?;
    env.extend_from_slice(&static_buf);

    // Layer 2: the padded content, authenticated by the static-static DH.
    let dh_s = sender.dh_secret().diffie_hellman(&recipient.identity.dh);
    if !dh_s.was_contributory() {
        return Err(Error::InvalidKey);
    }
    let l2 = layer2_keys(dh_s.as_bytes(), &l1.chain, &env)?;
    drop(dh_s);
    let mut body = Zeroizing::new(Vec::with_capacity(BODY_CT_LEN));
    body.extend_from_slice(content);
    body.push(0x80);
    body.resize(PADDED_CONTENT_LEN, 0);
    let aad = env.clone();
    aead_seal(&l2.key, &l2.nonce, &aad, &mut body)?;
    env.extend_from_slice(&body);

    if env.len() != ENVELOPE_LEN {
        return Err(Error::Malformed);
    }
    Ok(env)
}

/// Opens an envelope addressed to `recipient`.
///
/// Every failure (wrong size, wrong version, bad key, failed MAC, bad padding)
/// returns [`Error::Decrypt`].
pub fn open(recipient: &Account, envelope: &[u8]) -> Result<Opened, Error> {
    open_inner(recipient, envelope).map_err(|_| Error::Decrypt)
}

fn open_inner(recipient: &Account, envelope: &[u8]) -> Result<Opened, Error> {
    if envelope.len() != ENVELOPE_LEN {
        return Err(Error::Decrypt);
    }
    let (header, rest) = envelope.split_at_checked(HEADER_LEN).ok_or(Error::Decrypt)?;
    let (static_ct, body_ct) = rest.split_at_checked(STATIC_CT_LEN).ok_or(Error::Decrypt)?;
    let (version, rest_h) = header.split_first().ok_or(Error::Decrypt)?;
    if *version != VERSION {
        return Err(Error::Decrypt);
    }
    let (eph_bytes, kem_ct_bytes) = rest_h.split_at_checked(32).ok_or(Error::Decrypt)?;
    let eph_arr: [u8; 32] = eph_bytes.try_into().map_err(|_| Error::Decrypt)?;
    let eph_pub = X25519Public::from(eph_arr);

    let me = recipient.public_identity();
    let dh_e = recipient.dh_secret().diffie_hellman(&eph_pub);
    if !dh_e.was_contributory() {
        return Err(Error::Decrypt);
    }
    let kem_ct = Ciphertext::<MlKem768>::try_from(kem_ct_bytes).map_err(|_| Error::Decrypt)?;
    // ML-KEM uses implicit rejection: a bad ciphertext gives a pseudorandom secret
    // and the AEAD below then fails. No separate error path exists.
    let mut kem_ss = recipient
        .kem()
        .decapsulation
        .decapsulate(&kem_ct)
        .map_err(|_| Error::Decrypt)?;
    let kem_pub = recipient.kem().public_bytes();
    let l1 = layer1_keys(
        dh_e.as_bytes(),
        kem_ss.as_slice(),
        eph_pub.as_bytes(),
        me.dh.as_bytes(),
        &sha256(kem_pub.as_slice()),
        kem_ct_bytes,
    )?;
    kem_ss.as_mut_slice().zeroize();
    drop(dh_e);

    let mut static_plain = Zeroizing::new(static_ct.to_vec());
    aead_open(&l1.key, &l1.nonce, header, &mut static_plain)?;
    let sender = PublicIdentity::from_bytes(&static_plain)?; // also rejects low-order keys
    if sender.dh == me.dh {
        return Err(Error::Decrypt);
    }

    let dh_s = recipient.dh_secret().diffie_hellman(&sender.dh);
    if !dh_s.was_contributory() {
        return Err(Error::Decrypt);
    }
    let aad_len = HEADER_LEN + STATIC_CT_LEN;
    let aad = envelope.get(..aad_len).ok_or(Error::Decrypt)?;
    let l2 = layer2_keys(dh_s.as_bytes(), &l1.chain, aad)?;
    drop(dh_s);
    let mut body = Zeroizing::new(body_ct.to_vec());
    aead_open(&l2.key, &l2.nonce, aad, &mut body)?;
    let len = unpad(&body)?;
    let mut content = Zeroizing::new(Vec::with_capacity(len));
    content.extend_from_slice(body.get(..len).ok_or(Error::Decrypt)?);
    Ok(Opened { sender, content })
}

/* ------------------------------------------------------------------------- */
/* Key schedule                                                               */
/* ------------------------------------------------------------------------- */

struct Layer1 {
    chain: Zeroizing<[u8; 32]>,
    key: Zeroizing<[u8; 32]>,
    nonce: [u8; 12],
}

struct Layer2 {
    key: Zeroizing<[u8; 32]>,
    nonce: [u8; 12],
}

fn layer1_keys(
    dh_e: &[u8; 32],
    kem_ss: &[u8],
    eph_pub: &[u8; 32],
    recipient_dh: &[u8; 32],
    kem_key_hash: &[u8; 32],
    kem_ct: &[u8],
) -> Result<Layer1, Error> {
    let mut ikm = Zeroizing::new([0u8; 64]);
    let (a, b) = ikm.split_at_mut(32);
    a.copy_from_slice(dh_e);
    b.copy_from_slice(kem_ss.get(..32).ok_or(Error::Malformed)?);
    let mut info = Vec::with_capacity(1 + 32 + 32 + 32 + 32);
    info.push(VERSION);
    info.extend_from_slice(eph_pub);
    info.extend_from_slice(recipient_dh);
    info.extend_from_slice(kem_key_hash);
    info.extend_from_slice(&sha256(kem_ct));

    let mut okm = Zeroizing::new([0u8; 76]);
    Hkdf::<Sha256>::new(Some(SALT_EPHEMERAL), ikm.as_slice())
        .expand(&info, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let mut out = Layer1 { chain: Zeroizing::new([0; 32]), key: Zeroizing::new([0; 32]), nonce: [0; 12] };
    let (c, rest) = okm.split_at(32);
    let (k, n) = rest.split_at(32);
    out.chain.copy_from_slice(c);
    out.key.copy_from_slice(k);
    out.nonce.copy_from_slice(n);
    Ok(out)
}

fn layer2_keys(dh_s: &[u8; 32], chain: &[u8; 32], transcript: &[u8]) -> Result<Layer2, Error> {
    let mut info = Vec::with_capacity(INFO_STATIC.len() + transcript.len());
    info.extend_from_slice(INFO_STATIC);
    info.extend_from_slice(transcript);
    let mut okm = Zeroizing::new([0u8; 44]);
    Hkdf::<Sha256>::new(Some(chain), dh_s)
        .expand(&info, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let mut out = Layer2 { key: Zeroizing::new([0; 32]), nonce: [0; 12] };
    let (k, n) = okm.split_at(32);
    out.key.copy_from_slice(k);
    out.nonce.copy_from_slice(n);
    Ok(out)
}

/* ------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* ------------------------------------------------------------------------- */

// Each key is derived fresh from a new ephemeral secret and used for exactly one
// encryption, so a derived nonce can never repeat under the same key.
fn aead_seal(key: &[u8; 32], nonce: &[u8; 12], aad: &[u8], buf: &mut Vec<u8>) -> Result<(), Error> {
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let tag = cipher
        .encrypt_in_place_detached(Nonce::from_slice(nonce), aad, buf.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    buf.extend_from_slice(tag.as_slice());
    Ok(())
}

fn aead_open(key: &[u8; 32], nonce: &[u8; 12], aad: &[u8], buf: &mut Vec<u8>) -> Result<(), Error> {
    let ct_len = buf.len().checked_sub(TAG_LEN).ok_or(Error::Decrypt)?;
    let tag_bytes = buf.split_off(ct_len);
    let tag = Tag::from_slice(&tag_bytes);
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    cipher
        .decrypt_in_place_detached(Nonce::from_slice(nonce), aad, buf.as_mut_slice(), tag)
        .map_err(|_| {
            buf.zeroize();
            Error::Decrypt
        })
}

/// ISO/IEC 7816-4 unpadding (`content ‖ 0x80 ‖ 0x00*`), in constant time over the
/// whole fixed-size block. Returns the content length.
fn unpad(block: &[u8]) -> Result<usize, Error> {
    if block.len() != PADDED_CONTENT_LEN {
        return Err(Error::Decrypt);
    }
    let mut found = Choice::from(0u8); // have we passed the 0x80 marker (scanning back)?
    let mut bad = Choice::from(0u8);
    let mut pos: u32 = 0;
    for (i, &b) in block.iter().enumerate().rev() {
        let is_zero = b.ct_eq(&0x00);
        let is_marker = b.ct_eq(&0x80);
        let marker_here = !found & is_marker;
        // Before the marker, only zeros are allowed.
        bad |= !found & !is_zero & !is_marker;
        let idx = u32::try_from(i).map_err(|_| Error::Decrypt)?;
        pos = u32::conditional_select(&pos, &idx, marker_here);
        found |= marker_here;
    }
    if bool::from(!found | bad) {
        return Err(Error::Decrypt);
    }
    usize::try_from(pos).map_err(|_| Error::Decrypt)
}

fn sha256(data: &[u8]) -> [u8; 32] {
    Sha256::digest(data).into()
}

/// Adapter: ML-KEM takes `&mut impl CryptoRngCore` (Sized); this wraps `?Sized` RNGs.
struct KemRng<'a, R: CryptoRngCore + ?Sized>(&'a mut R);
impl<R: CryptoRngCore + ?Sized> rand_core::RngCore for KemRng<'_, R> {
    fn next_u32(&mut self) -> u32 {
        self.0.next_u32()
    }
    fn next_u64(&mut self) -> u64 {
        self.0.next_u64()
    }
    fn fill_bytes(&mut self, dest: &mut [u8]) {
        self.0.fill_bytes(dest)
    }
    fn try_fill_bytes(&mut self, dest: &mut [u8]) -> Result<(), rand_core::Error> {
        self.0.try_fill_bytes(dest)
    }
}
impl<R: CryptoRngCore + ?Sized> rand_core::CryptoRng for KemRng<'_, R> {}

const _: () = assert!(KEM_PUBLIC_KEY_LEN == 1184 && ENVELOPE_LEN == 3273);

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::panic)]
mod tests {
    use super::*;

    fn parties() -> (Account, Account, VerifiedRecipient) {
        let alice = Account::generate_offline();
        let bob = Account::generate_offline();
        let to_bob = VerifiedRecipient::new(&bob.public_identity(), &bob.signed_kem_public_key()).unwrap();
        (alice, bob, to_bob)
    }

    #[test]
    fn round_trip_and_sender_is_authenticated() {
        let (alice, bob, to_bob) = parties();
        for msg in [&b""[..], b"hi", &[0x80; 10], &[0u8; MAX_CONTENT_LEN]] {
            let env = seal(&alice, &to_bob, msg).unwrap();
            assert_eq!(env.len(), ENVELOPE_LEN);
            let opened = open(&bob, &env).unwrap();
            assert_eq!(opened.content.as_slice(), msg);
            assert!(opened.sender == alice.public_identity());
        }
    }

    #[test]
    fn every_envelope_has_the_same_size_and_hides_the_sender() {
        let (alice, _bob, to_bob) = parties();
        let a = seal(&alice, &to_bob, b"x").unwrap();
        let b = seal(&alice, &to_bob, &[7u8; 2000]).unwrap();
        assert_eq!(a.len(), b.len());
        let id = alice.public_identity().to_bytes();
        for needle in [&id[8..40], &id[40..72], &id[..8]] {
            assert!(!a.windows(needle.len()).any(|w| w == needle));
        }
        // Two envelopes of the same message share nothing (fresh ephemerals).
        let c = seal(&alice, &to_bob, b"x").unwrap();
        assert_ne!(a[..64], c[..64]);
    }

    #[test]
    fn oversize_content_is_refused() {
        let (alice, _bob, to_bob) = parties();
        assert_eq!(
            seal(&alice, &to_bob, &[0u8; MAX_CONTENT_LEN + 1]),
            Err(Error::ContentTooLarge { max: MAX_CONTENT_LEN })
        );
    }

    #[test]
    fn any_bit_flip_anywhere_is_rejected() {
        let (alice, bob, to_bob) = parties();
        let env = seal(&alice, &to_bob, b"tamper me").unwrap();
        // Every region: version, ephemeral key, KEM ciphertext, static layer, body.
        for i in [0, 1, 20, 33, 500, HEADER_LEN - 1, HEADER_LEN, HEADER_LEN + 40, HEADER_LEN + STATIC_CT_LEN, ENVELOPE_LEN - 1] {
            let mut bad = env.clone();
            bad[i] ^= 0x01;
            assert_eq!(open(&bob, &bad).unwrap_err(), Error::Decrypt, "byte {i}");
        }
        assert_eq!(open(&bob, &env[..ENVELOPE_LEN - 1]).unwrap_err(), Error::Decrypt);
        let mut longer = env.clone();
        longer.push(0);
        assert_eq!(open(&bob, &longer).unwrap_err(), Error::Decrypt);
    }

    #[test]
    fn wrong_recipient_cannot_open() {
        let (alice, _bob, to_bob) = parties();
        let eve = Account::generate_offline();
        let env = seal(&alice, &to_bob, b"for bob").unwrap();
        assert_eq!(open(&eve, &env).unwrap_err(), Error::Decrypt);
    }

    #[test]
    fn swapping_the_static_layer_between_envelopes_fails() {
        // Mallory, a real contact of Bob, takes Alice's envelope and swaps in a static
        // layer naming herself: layer 2 is bound to layer 1, so it must not open.
        let (alice, bob, to_bob) = parties();
        let mallory = Account::generate_offline();
        let ea = seal(&alice, &to_bob, b"from alice").unwrap();
        let em = seal(&mallory, &to_bob, b"from mallory").unwrap();
        let mut spliced = ea.clone();
        spliced[HEADER_LEN + STATIC_CT_LEN..].copy_from_slice(&em[HEADER_LEN + STATIC_CT_LEN..]);
        assert!(open(&bob, &spliced).is_err());
        let mut spliced2 = em.clone();
        spliced2[HEADER_LEN..HEADER_LEN + STATIC_CT_LEN].copy_from_slice(&ea[HEADER_LEN..HEADER_LEN + STATIC_CT_LEN]);
        assert!(open(&bob, &spliced2).is_err());
    }

    #[test]
    fn kem_key_must_be_signed_by_the_named_identity() {
        let bob = Account::generate_offline();
        let mallory = Account::generate_offline();
        // Mallory's KEM key presented as Bob's.
        assert_eq!(
            VerifiedRecipient::new(&bob.public_identity(), &mallory.signed_kem_public_key()).unwrap_err(),
            Error::BadSignature
        );
        // Bob's key with one byte changed.
        let mut k = bob.signed_kem_public_key();
        k.key[100] ^= 1;
        assert_eq!(VerifiedRecipient::new(&bob.public_identity(), &k).unwrap_err(), Error::BadSignature);
    }

    #[test]
    fn non_canonical_kem_key_is_rejected_even_if_signed() {
        // A coefficient >= q (3329) is not a valid FIPS 203 encoding. Build one and
        // have Bob sign it, which simulates a buggy or malicious client.
        let bob = Account::generate_offline();
        let mut signed = bob.signed_kem_public_key();
        signed.key[0] = 0xff;
        signed.key[1] |= 0x0f; // first 12-bit coefficient = 0xfff = 4095 > q
        let msg = kem_signature_message(&bob.public_identity(), signed.key.as_slice());
        signed.signature = bob_sign_raw(&bob, &msg);
        assert_eq!(VerifiedRecipient::new(&bob.public_identity(), &signed).unwrap_err(), Error::InvalidKey);
    }

    fn bob_sign_raw(acct: &Account, msg: &[u8]) -> ed25519_dalek::Signature {
        use ed25519_dalek::Signer;
        let restored = acct.to_secret_bytes();
        let seed: [u8; 32] = restored[12..44].try_into().unwrap();
        ed25519_dalek::SigningKey::from_bytes(&seed).sign(msg)
    }

    #[test]
    fn low_order_ephemeral_key_is_rejected() {
        let (alice, bob, to_bob) = parties();
        let mut env = seal(&alice, &to_bob, b"x").unwrap();
        env[1..33].copy_from_slice(&[0u8; 32]);
        assert_eq!(open(&bob, &env).unwrap_err(), Error::Decrypt);
    }

    #[test]
    fn sealing_to_yourself_is_refused() {
        let a = Account::generate_offline();
        let me = VerifiedRecipient::new(&a.public_identity(), &a.signed_kem_public_key()).unwrap();
        assert_eq!(seal(&a, &me, b"x").unwrap_err(), Error::InvalidKey);
    }

    #[test]
    fn restored_account_opens_old_envelopes() {
        let (alice, bob, to_bob) = parties();
        let env = seal(&alice, &to_bob, b"still here").unwrap();
        let bob2 = Account::from_secret_bytes(&bob.to_secret_bytes()).unwrap();
        assert_eq!(open(&bob2, &env).unwrap().content.as_slice(), b"still here");
    }

    #[test]
    fn unpad_accepts_only_canonical_padding() {
        let mut block = vec![0u8; PADDED_CONTENT_LEN];
        assert!(unpad(&block).is_err()); // no marker
        block[0] = 0x80;
        assert_eq!(unpad(&block).unwrap(), 0);
        block[PADDED_CONTENT_LEN - 1] = 0x80;
        assert_eq!(unpad(&block).unwrap(), PADDED_CONTENT_LEN - 1);
        block[PADDED_CONTENT_LEN - 1] = 0x01;
        assert!(unpad(&block).is_err()); // junk after the marker
        assert!(unpad(&block[1..]).is_err());
    }
}
