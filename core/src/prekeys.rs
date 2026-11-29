//! Prekeys for PQXDH: the keys a user publishes so others can start an encrypted
//! session with them while they are offline.
//!
//! | Key | Algorithm | Signed | Lifetime |
//! |---|---|---|---|
//! | Signed prekey (SPK) | X25519 | yes | rotate every 7–30 days |
//! | KEM prekey, one-time | ML-KEM-1024 | yes | deleted after first use |
//! | KEM prekey, last resort | ML-KEM-1024 | yes | used only when one-time ones run out; rotate with the SPK |
//! | One-time prekey (OPK) | X25519 | no (as in Signal) | deleted after first use |
//!
//! Each signature binds the key to the owner's account, its id, and (for KEM keys)
//! whether it is one-time or last-resort, so the server can't mix them up.
//! One-time X25519 prekeys are unsigned, as in Signal: a server that swaps one can
//! only make the session fail, because the other three DHs and the KEM secret still
//! protect it.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use ed25519_dalek::Signature;
use rand_core::CryptoRngCore;
use x25519_dalek::{PublicKey as X25519Public, StaticSecret};
use zeroize::Zeroizing;

use crate::account::{Account, PublicIdentity, verify_domain, x25519_is_contributory};
use crate::codec::Reader;
use crate::kem::mlkem1024;
use crate::Error;

/// ML-KEM-1024 public key length.
pub const KEM_PREKEY_LEN: usize = mlkem1024::PUBLIC_KEY_LEN;

const CTX_SPK: &[u8] = b"undertone/v1/pqxdh/signed-prekey";
const CTX_KEM: &[u8] = b"undertone/v1/pqxdh/kem-prekey";
const KIND_ONE_TIME: u8 = 0;
const KIND_LAST_RESORT: u8 = 1;

fn spk_payload(account: &PublicIdentity, id: u32, public: &X25519Public) -> Vec<u8> {
    let mut m = Vec::with_capacity(8 + 4 + 32);
    m.extend_from_slice(&account.account.to_bytes());
    m.extend_from_slice(&id.to_be_bytes());
    m.extend_from_slice(public.as_bytes());
    m
}

fn kem_payload(account: &PublicIdentity, id: u32, kind: u8, public: &[u8]) -> Vec<u8> {
    let mut m = Vec::with_capacity(8 + 4 + 1 + public.len());
    m.extend_from_slice(&account.account.to_bytes());
    m.extend_from_slice(&id.to_be_bytes());
    m.push(kind);
    m.extend_from_slice(public);
    m
}

fn fresh_x25519<R: CryptoRngCore + ?Sized>(rng: &mut R) -> StaticSecret {
    loop {
        let s = StaticSecret::random_from_rng(&mut *rng);
        if x25519_is_contributory(&X25519Public::from(&s)) {
            return s;
        }
    }
}

/* ---------------------------- private halves ---------------------------- */

/// A signed X25519 prekey with its secret.
#[derive(Clone)]
pub struct SignedPreKey {
    id: u32,
    secret: StaticSecret,
    signature: Signature,
}

impl SignedPreKey {
    /// Generates and signs a new signed prekey.
    pub fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R, owner: &Account, id: u32) -> Self {
        let secret = fresh_x25519(rng);
        let payload = spk_payload(&owner.public_identity(), id, &X25519Public::from(&secret));
        Self { id, signature: owner.sign(CTX_SPK, &payload), secret }
    }
    /// Key id.
    pub fn id(&self) -> u32 {
        self.id
    }
    /// Private form for saving (`id ‖ secret ‖ signature`), wiped on drop.
    /// Treat as secret.
    pub fn to_secret_bytes(&self) -> Zeroizing<Vec<u8>> {
        self.to_bytes()
    }
    /// Inverse of [`SignedPreKey::to_secret_bytes`].
    pub fn from_secret_bytes(bytes: &[u8]) -> Result<Self, Error> {
        Self::from_bytes(bytes)
    }
    /// The part to publish.
    pub fn public(&self) -> SignedPreKeyPublic {
        SignedPreKeyPublic { id: self.id, key: X25519Public::from(&self.secret), signature: self.signature }
    }
    pub(crate) fn secret(&self) -> &StaticSecret {
        &self.secret
    }
    /// `id ‖ secret ‖ signature` (100 bytes), wiped on drop.
    pub(crate) fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        let mut out = Zeroizing::new(Vec::with_capacity(100));
        out.extend_from_slice(&self.id.to_be_bytes());
        out.extend_from_slice(self.secret.as_bytes());
        out.extend_from_slice(&self.signature.to_bytes());
        out
    }
    pub(crate) fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let id = r.u32()?;
        let secret = StaticSecret::from(*Zeroizing::new(r.array::<32>()?));
        let signature = Signature::from_bytes(&r.array::<64>()?);
        r.finish()?;
        Ok(Self { id, secret, signature })
    }
}

/// An unsigned one-time X25519 prekey with its secret.
#[derive(Clone)]
pub struct OneTimePreKey {
    id: u32,
    secret: StaticSecret,
}

impl OneTimePreKey {
    /// Generates a new one-time prekey.
    pub fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R, id: u32) -> Self {
        Self { id, secret: fresh_x25519(rng) }
    }
    /// Key id.
    pub fn id(&self) -> u32 {
        self.id
    }
    /// The part to publish.
    pub fn public(&self) -> OneTimePreKeyPublic {
        OneTimePreKeyPublic { id: self.id, key: X25519Public::from(&self.secret) }
    }
    pub(crate) fn secret(&self) -> &StaticSecret {
        &self.secret
    }
    /// `id ‖ secret` (36 bytes), wiped on drop.
    pub(crate) fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        let mut out = Zeroizing::new(Vec::with_capacity(36));
        out.extend_from_slice(&self.id.to_be_bytes());
        out.extend_from_slice(self.secret.as_bytes());
        out
    }
    pub(crate) fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let id = r.u32()?;
        let secret = StaticSecret::from(*Zeroizing::new(r.array::<32>()?));
        r.finish()?;
        Ok(Self { id, secret })
    }
}

/// A signed ML-KEM-1024 prekey with its secret.
pub struct KemPreKey {
    id: u32,
    last_resort: bool,
    pair: mlkem1024::KeyPair,
    signature: Signature,
}

impl Clone for KemPreKey {
    fn clone(&self) -> Self {
        Self {
            id: self.id,
            last_resort: self.last_resort,
            pair: mlkem1024::KeyPair::from_seed(self.pair.seed().clone()),
            signature: self.signature,
        }
    }
}

impl KemPreKey {
    /// Generates and signs a new KEM prekey.
    pub fn generate<R: CryptoRngCore + ?Sized>(rng: &mut R, owner: &Account, id: u32, last_resort: bool) -> Self {
        let pair = mlkem1024::KeyPair::generate(rng);
        let kind = if last_resort { KIND_LAST_RESORT } else { KIND_ONE_TIME };
        let payload = kem_payload(&owner.public_identity(), id, kind, pair.public_bytes());
        Self { id, last_resort, signature: owner.sign(CTX_KEM, &payload), pair }
    }
    /// Key id.
    pub fn id(&self) -> u32 {
        self.id
    }
    /// Whether this is the reusable last-resort key.
    pub fn is_last_resort(&self) -> bool {
        self.last_resort
    }
    /// Private form for saving, wiped on drop. Treat as secret.
    pub fn to_secret_bytes(&self) -> Zeroizing<Vec<u8>> {
        self.to_bytes()
    }
    /// Inverse of [`KemPreKey::to_secret_bytes`].
    pub fn from_secret_bytes(bytes: &[u8]) -> Result<Self, Error> {
        Self::from_bytes(bytes)
    }
    /// The part to publish.
    pub fn public(&self) -> KemPreKeyPublic {
        KemPreKeyPublic {
            id: self.id,
            last_resort: self.last_resort,
            key: Box::new(*self.pair.public_bytes()),
            signature: self.signature,
        }
    }
    pub(crate) fn pair(&self) -> &mlkem1024::KeyPair {
        &self.pair
    }
    /// `id ‖ last_resort ‖ seed ‖ signature` (133 bytes), wiped on drop.
    pub(crate) fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        let mut out = Zeroizing::new(Vec::with_capacity(133));
        out.extend_from_slice(&self.id.to_be_bytes());
        out.push(u8::from(self.last_resort));
        out.extend_from_slice(self.pair.seed().as_slice());
        out.extend_from_slice(&self.signature.to_bytes());
        out
    }
    pub(crate) fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let id = r.u32()?;
        let last_resort = match r.u8()? {
            0 => false,
            1 => true,
            _ => return Err(Error::Malformed),
        };
        let pair = mlkem1024::KeyPair::from_seed(crate::secret::SecretBox::<64>::from_slice(r.take(64)?)?);
        let signature = Signature::from_bytes(&r.array::<64>()?);
        r.finish()?;
        Ok(Self { id, last_resort, pair, signature })
    }
}

/* ---------------------------- public halves ----------------------------- */

/// Published signed prekey.
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct SignedPreKeyPublic {
    /// Key id.
    pub id: u32,
    /// X25519 public key.
    pub key: X25519Public,
    /// Owner's Ed25519 signature.
    pub signature: Signature,
}

/// Published one-time prekey.
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct OneTimePreKeyPublic {
    /// Key id.
    pub id: u32,
    /// X25519 public key.
    pub key: X25519Public,
}

/// Published KEM prekey.
#[derive(Clone, PartialEq, Eq)]
pub struct KemPreKeyPublic {
    /// Key id.
    pub id: u32,
    /// True for the reusable last-resort key.
    pub last_resort: bool,
    /// Encoded ML-KEM-1024 public key.
    pub key: Box<[u8; KEM_PREKEY_LEN]>,
    /// Owner's Ed25519 signature.
    pub signature: Signature,
}

impl core::fmt::Debug for KemPreKeyPublic {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "KemPreKeyPublic {{ id: {}, last_resort: {} }}", self.id, self.last_resort)
    }
}

impl SignedPreKeyPublic {
    /// Encoded length: `id ‖ key ‖ signature`.
    pub const LEN: usize = 4 + 32 + 64;
    /// Canonical encoding (as inside a bundle).
    pub fn to_bytes(&self) -> [u8; Self::LEN] {
        let mut out = [0u8; Self::LEN];
        let (a, rest) = out.split_at_mut(4);
        let (b, c) = rest.split_at_mut(32);
        a.copy_from_slice(&self.id.to_be_bytes());
        b.copy_from_slice(self.key.as_bytes());
        c.copy_from_slice(&self.signature.to_bytes());
        out
    }
    /// Decodes; signatures are checked later, against a trusted identity.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let v = Self { id: r.u32()?, key: X25519Public::from(r.array::<32>()?), signature: Signature::from_bytes(&r.array::<64>()?) };
        r.finish()?;
        Ok(v)
    }
}

impl OneTimePreKeyPublic {
    /// Encoded length: `id ‖ key`.
    pub const LEN: usize = 4 + 32;
    /// Canonical encoding.
    pub fn to_bytes(&self) -> [u8; Self::LEN] {
        let mut out = [0u8; Self::LEN];
        let (a, b) = out.split_at_mut(4);
        a.copy_from_slice(&self.id.to_be_bytes());
        b.copy_from_slice(self.key.as_bytes());
        out
    }
    /// Decodes.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let v = Self { id: r.u32()?, key: X25519Public::from(r.array::<32>()?) };
        r.finish()?;
        Ok(v)
    }
}

impl KemPreKeyPublic {
    /// Encoded length: `id ‖ last_resort ‖ key ‖ signature`.
    pub const LEN: usize = 4 + 1 + KEM_PREKEY_LEN + 64;
    /// Canonical encoding (as inside a bundle).
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(Self::LEN);
        out.extend_from_slice(&self.id.to_be_bytes());
        out.push(u8::from(self.last_resort));
        out.extend_from_slice(self.key.as_slice());
        out.extend_from_slice(&self.signature.to_bytes());
        out
    }
    /// Decodes; the signature (which covers the last-resort flag) is checked later.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let id = r.u32()?;
        let last_resort = match r.u8()? {
            0 => false,
            1 => true,
            _ => return Err(Error::Malformed),
        };
        let v = Self { id, last_resort, key: Box::new(r.array::<KEM_PREKEY_LEN>()?), signature: Signature::from_bytes(&r.array::<64>()?) };
        r.finish()?;
        Ok(v)
    }
}

/// Everything an initiator needs to start a session with someone. A server hands
/// out one bundle per request and should give each one-time key out only once.
#[derive(Clone, PartialEq, Debug)]
pub struct PreKeyBundle {
    /// Owner's identity. Must match the contact the initiator verified.
    pub identity: PublicIdentity,
    /// Current signed prekey.
    pub signed_prekey: SignedPreKeyPublic,
    /// A one-time KEM prekey, or the last-resort key if none are left.
    pub kem_prekey: KemPreKeyPublic,
    /// A one-time X25519 prekey, if any are left.
    pub one_time_prekey: Option<OneTimePreKeyPublic>,
}

/// A bundle whose signatures and keys have all been checked.
pub(crate) struct VerifiedBundle {
    pub(crate) identity: PublicIdentity,
    pub(crate) spk_id: u32,
    pub(crate) spk: X25519Public,
    pub(crate) kem_id: u32,
    pub(crate) kem: mlkem1024::PublicKey,
    pub(crate) opk: Option<(u32, X25519Public)>,
}

impl PreKeyBundle {
    /// Encoded length without / with a one-time prekey.
    pub const LEN_WITHOUT_OPK: usize = PublicIdentity::LEN + SignedPreKeyPublic::LEN + KemPreKeyPublic::LEN + 1;
    /// See [`PreKeyBundle::LEN_WITHOUT_OPK`].
    pub const LEN_WITH_OPK: usize = Self::LEN_WITHOUT_OPK + OneTimePreKeyPublic::LEN;

    /// Checks the bundle against the contact the user trusts.
    pub(crate) fn verify(&self, expected_owner: &PublicIdentity) -> Result<VerifiedBundle, Error> {
        if &self.identity != expected_owner {
            return Err(Error::IdentityMismatch);
        }
        let id = &self.identity;
        let spk = &self.signed_prekey;
        verify_domain(id, CTX_SPK, &spk_payload(id, spk.id, &spk.key), &spk.signature)?;
        if !x25519_is_contributory(&spk.key) {
            return Err(Error::InvalidKey);
        }
        let kem = &self.kem_prekey;
        let kind = if kem.last_resort { KIND_LAST_RESORT } else { KIND_ONE_TIME };
        verify_domain(id, CTX_KEM, &kem_payload(id, kem.id, kind, kem.key.as_slice()), &kem.signature)?;
        let kem_key = mlkem1024::PublicKey::from_bytes(kem.key.as_slice())?;
        let opk = match &self.one_time_prekey {
            Some(o) if !x25519_is_contributory(&o.key) => return Err(Error::InvalidKey),
            Some(o) => Some((o.id, o.key)),
            None => None,
        };
        Ok(VerifiedBundle {
            identity: id.clone(),
            spk_id: spk.id,
            spk: spk.key,
            kem_id: kem.id,
            kem: kem_key,
            opk,
        })
    }

    /// Canonical encoding: `identity ‖ signed prekey ‖ KEM prekey ‖ 0|1 [‖ one-time prekey]`.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(Self::LEN_WITH_OPK);
        out.extend_from_slice(&self.identity.to_bytes());
        out.extend_from_slice(&self.signed_prekey.to_bytes());
        out.extend_from_slice(&self.kem_prekey.to_bytes());
        match &self.one_time_prekey {
            Some(o) => {
                out.push(1);
                out.extend_from_slice(&o.to_bytes());
            }
            None => out.push(0),
        }
        out
    }

    /// Decodes a bundle. Signatures are checked later, against a trusted contact.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        let identity = PublicIdentity::from_bytes(r.take(PublicIdentity::LEN)?)?;
        let signed_prekey = SignedPreKeyPublic::from_bytes(r.take(SignedPreKeyPublic::LEN)?)?;
        let kem_prekey = KemPreKeyPublic::from_bytes(r.take(KemPreKeyPublic::LEN)?)?;
        let one_time_prekey = match r.u8()? {
            0 => None,
            1 => Some(OneTimePreKeyPublic::from_bytes(r.take(OneTimePreKeyPublic::LEN)?)?),
            _ => return Err(Error::Malformed),
        };
        r.finish()?;
        Ok(Self { identity, signed_prekey, kem_prekey, one_time_prekey })
    }
}

/* ------------------------------ key store ------------------------------- */

/// Where a user's private prekeys live. Implemented by the encrypted
/// [`crate::storage::Store`] and by [`MemoryPreKeyStore`].
///
/// `Session::accept` only reads until the first message has decrypted, then calls
/// [`PreKeyStore::commit_first_message`] once. Implementations must make that
/// call atomic, so a forged first message can't burn keys and a crash can't
/// leave keys half-consumed.
pub trait PreKeyStore {
    /// Signed prekey by id.
    fn signed_prekey(&self, id: u32) -> Result<Option<SignedPreKey>, Error>;
    /// KEM prekey (one-time or last-resort) by id.
    fn kem_prekey(&self, id: u32) -> Result<Option<KemPreKey>, Error>;
    /// One-time X25519 prekey by id.
    fn one_time_prekey(&self, id: u32) -> Result<Option<OneTimePreKey>, Error>;
    /// True if this initial message (identified by a hash) was already accepted.
    fn has_seen_initial_message(&self, spk_id: u32, fingerprint: &[u8; 32]) -> Result<bool, Error>;
    /// Atomically: delete the used one-time X25519 prekey and one-time KEM prekey
    /// (if any; never a last-resort key) and remember the fingerprint for as long
    /// as `spk_id` exists.
    fn commit_first_message(
        &mut self,
        spk_id: u32,
        fingerprint: [u8; 32],
        one_time_prekey: Option<u32>,
        one_time_kem_prekey: Option<u32>,
    ) -> Result<(), Error>;
}

/// In-memory prekey store, with a bounded replay cache.
#[derive(Default)]
pub struct MemoryPreKeyStore {
    signed: BTreeMap<u32, SignedPreKey>,
    kem: BTreeMap<u32, KemPreKey>,
    one_time: BTreeMap<u32, OneTimePreKey>,
    seen: BTreeSet<(u32, [u8; 32])>,
    seen_order: VecDeque<(u32, [u8; 32])>,
}

/// Most initial-message fingerprints the replay cache keeps (oldest dropped first).
pub const REPLAY_CACHE_LIMIT: usize = 100_000;

impl MemoryPreKeyStore {
    /// Empty store.
    pub fn new() -> Self {
        Self::default()
    }
    /// Adds a signed prekey.
    pub fn add_signed_prekey(&mut self, k: SignedPreKey) {
        self.signed.insert(k.id, k);
    }
    /// Adds a KEM prekey.
    pub fn add_kem_prekey(&mut self, k: KemPreKey) {
        self.kem.insert(k.id, k);
    }
    /// Adds a one-time prekey.
    pub fn add_one_time_prekey(&mut self, k: OneTimePreKey) {
        self.one_time.insert(k.id, k);
    }
    /// Deletes an old signed prekey and the replay entries that depend on it.
    pub fn remove_signed_prekey(&mut self, id: u32) {
        self.signed.remove(&id);
        self.seen.retain(|(s, _)| *s != id);
        self.seen_order.retain(|(s, _)| *s != id);
    }
    /// Number of one-time prekeys left (so the app knows when to upload more).
    pub fn one_time_prekeys_left(&self) -> (usize, usize) {
        (self.one_time.len(), self.kem.values().filter(|k| !k.last_resort).count())
    }
}

impl PreKeyStore for MemoryPreKeyStore {
    fn signed_prekey(&self, id: u32) -> Result<Option<SignedPreKey>, Error> {
        Ok(self.signed.get(&id).cloned())
    }
    fn kem_prekey(&self, id: u32) -> Result<Option<KemPreKey>, Error> {
        Ok(self.kem.get(&id).cloned())
    }
    fn one_time_prekey(&self, id: u32) -> Result<Option<OneTimePreKey>, Error> {
        Ok(self.one_time.get(&id).cloned())
    }
    fn has_seen_initial_message(&self, spk_id: u32, fingerprint: &[u8; 32]) -> Result<bool, Error> {
        Ok(self.seen.contains(&(spk_id, *fingerprint)))
    }
    fn commit_first_message(
        &mut self,
        spk_id: u32,
        fingerprint: [u8; 32],
        one_time_prekey: Option<u32>,
        one_time_kem_prekey: Option<u32>,
    ) -> Result<(), Error> {
        if let Some(id) = one_time_prekey {
            self.one_time.remove(&id);
        }
        if let Some(id) = one_time_kem_prekey {
            if self.kem.get(&id).is_some_and(|k| !k.last_resort) {
                self.kem.remove(&id);
            }
        }
        if self.seen.insert((spk_id, fingerprint)) {
            self.seen_order.push_back((spk_id, fingerprint));
            while self.seen_order.len() > REPLAY_CACHE_LIMIT {
                if let Some(old) = self.seen_order.pop_front() {
                    self.seen.remove(&old);
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    fn bundle(owner: &Account, opk: bool, last_resort: bool) -> PreKeyBundle {
        PreKeyBundle {
            identity: owner.public_identity(),
            signed_prekey: SignedPreKey::generate(&mut OsRng, owner, 1).public(),
            kem_prekey: KemPreKey::generate(&mut OsRng, owner, 2, last_resort).public(),
            one_time_prekey: opk.then(|| OneTimePreKey::generate(&mut OsRng, 3).public()),
        }
    }

    #[test]
    fn bundle_round_trips_and_verifies() {
        let bob = Account::generate_offline();
        for (opk, lr) in [(true, false), (false, true)] {
            let b = bundle(&bob, opk, lr);
            let bytes = b.to_bytes();
            assert_eq!(bytes.len(), if opk { PreKeyBundle::LEN_WITH_OPK } else { PreKeyBundle::LEN_WITHOUT_OPK });
            let back = PreKeyBundle::from_bytes(&bytes).unwrap();
            assert_eq!(back, b);
            back.verify(&bob.public_identity()).unwrap();
            let mut extra = bytes.clone();
            extra.push(0);
            assert!(PreKeyBundle::from_bytes(&extra).is_err());
        }
    }

    #[test]
    fn bundle_for_someone_else_is_rejected() {
        let bob = Account::generate_offline();
        let mallory = Account::generate_offline();
        let b = bundle(&mallory, true, false);
        assert_eq!(b.verify(&bob.public_identity()).err(), Some(Error::IdentityMismatch));
        // Mallory's keys relabelled with Bob's identity: signatures fail.
        let mut forged = b;
        forged.identity = bob.public_identity();
        assert_eq!(forged.verify(&bob.public_identity()).err(), Some(Error::BadSignature));
    }

    #[test]
    fn server_cannot_flip_last_resort_flag_or_swap_ids() {
        let bob = Account::generate_offline();
        let mut b = bundle(&bob, true, false);
        b.kem_prekey.last_resort = true;
        assert_eq!(b.verify(&bob.public_identity()).err(), Some(Error::BadSignature));
        let mut b = bundle(&bob, true, false);
        b.signed_prekey.id += 1;
        assert_eq!(b.verify(&bob.public_identity()).err(), Some(Error::BadSignature));
        let mut b = bundle(&bob, true, false);
        b.kem_prekey.id += 1;
        assert_eq!(b.verify(&bob.public_identity()).err(), Some(Error::BadSignature));
    }

    #[test]
    fn low_order_one_time_prekey_is_rejected() {
        let bob = Account::generate_offline();
        let mut b = bundle(&bob, true, false);
        b.one_time_prekey = Some(OneTimePreKeyPublic { id: 9, key: X25519Public::from([0u8; 32]) });
        assert_eq!(b.verify(&bob.public_identity()).err(), Some(Error::InvalidKey));
    }

    #[test]
    fn store_never_deletes_last_resort_and_replay_cache_is_bounded() {
        let bob = Account::generate_offline();
        let mut s = MemoryPreKeyStore::new();
        s.add_kem_prekey(KemPreKey::generate(&mut OsRng, &bob, 1, true));
        s.add_kem_prekey(KemPreKey::generate(&mut OsRng, &bob, 2, false));
        s.commit_first_message(5, [1; 32], None, Some(1)).unwrap();
        s.commit_first_message(5, [2; 32], None, Some(2)).unwrap();
        assert!(s.kem_prekey(1).unwrap().is_some() && s.kem_prekey(2).unwrap().is_none());
        assert!(s.has_seen_initial_message(5, &[1; 32]).unwrap());
        s.remove_signed_prekey(5);
        assert!(!s.has_seen_initial_message(5, &[1; 32]).unwrap());
    }
}
