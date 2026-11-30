//! The Double Ratchet with a post-quantum KEM ratchet built in (a "triple ratchet").
//!
//! **Classical part** (Signal Double Ratchet, revision 1): X25519, HKDF-SHA-256,
//! HMAC-SHA-256, ChaCha20-Poly1305.
//! * `KDF_RK(rk, dh [, kem]) = HKDF-SHA-256(salt = rk, ikm = dh [‖ ss ‖ bind])` → rk' ‖ ck
//! * `KDF_CK(ck)`: `mk = HMAC(ck, 0x01)`, `ck' = HMAC(ck, 0x02)`
//! * Message: `key ‖ nonce = HKDF(ikm = mk, info = "…/message")`, AEAD with
//!   `aad = AD ‖ header`. Every message key is used exactly once.
//!
//! **Post-quantum part** (PQ3-style, ML-KEM-768). Envelopes are a fixed size
//! whatever they carry, so a whole KEM key or ciphertext costs plaintext room,
//! not bandwidth:
//! 1. When a party starts a sending chain that doesn't carry a ciphertext, it
//!    makes a fresh ML-KEM-768 key pair and puts the public key (id + 1,184 B) in
//!    the header of every message on that chain, until the peer uses it.
//! 2. At the peer's next DH ratchet step it encapsulates to that key, mixes the
//!    shared secret into the KDF for its **new sending chain**, and puts the
//!    ciphertext (id + 1,088 B) in the header of every message on that chain, so
//!    whichever message arrives first works.
//! 3. The first party, on receiving that chain, decapsulates and mixes the same
//!    secret into the KDF for its **receiving chain**, then wipes the KEM secret.
//!
//! A key and a ciphertext can't both fit in one envelope, so the two directions
//! alternate. The result is a fresh post-quantum secret roughly every round trip.
//!
//! Guarantees:
//! * **Forward secrecy**: chain, message and KEM keys are deleted once used.
//! * **Post-compromise security against quantum attackers**: after someone steals
//!   the full state, the session heals at the first KEM step whose key pair was made
//!   after the theft, even if the attacker can break every X25519 exchange. This is
//!   tested with a simulated quantum attacker. Like all ratchets, healing assumes the
//!   attacker doesn't actively impersonate a party in the meantime.
//! * **Replay protection**, **atomic decryption** (state changes only when a message
//!   authenticates), **bounded skipping** ([`MAX_SKIP`], [`MAX_STORED_SKIPPED`]).
//!
//! **Key storage**: every secret is a heap [`SecretBox`] wiped on drop. While a KEM
//! key waits for the peer's reply, only its 64-byte seed is kept; the private key is
//! expanded just for decapsulation and wiped immediately.

use std::collections::VecDeque;

use chacha20poly1305::aead::{AeadInPlace, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce, Tag};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};
use x25519_dalek::{PublicKey as X25519Public, StaticSecret};
use zeroize::{Zeroize, Zeroizing};

use crate::account::x25519_is_contributory;
use crate::codec::Reader;
use crate::kem::{Seed, mlkem768};
use crate::secret::SecretBox;
use crate::Error;

const VERSION: u8 = 0x02;
/// Fixed part of the header: version, ratchet key, PN, N, PQ kind.
pub const HEADER_BASE_LEN: usize = 1 + 32 + 4 + 4 + 1;
const TAG_LEN: usize = 16;
/// Bytes a ratchet message adds to its plaintext when it carries no PQ data.
pub const OVERHEAD: usize = HEADER_BASE_LEN + TAG_LEN;
/// Extra header bytes when a message carries a KEM public key.
pub const PQ_KEY_EXTRA: usize = 4 + mlkem768::PUBLIC_KEY_LEN;
/// Extra header bytes when a message carries a KEM ciphertext.
pub const PQ_CIPHERTEXT_EXTRA: usize = 4 + mlkem768::CIPHERTEXT_LEN;
/// Most message keys skipped in one go (messages lost or badly reordered).
pub const MAX_SKIP: u32 = 1000;
/// Most skipped message keys kept in total; the oldest are dropped first.
pub const MAX_STORED_SKIPPED: usize = 2000;

const PQ_NONE: u8 = 0;
const PQ_KEY: u8 = 1;
const PQ_CIPHERTEXT: u8 = 2;

const INFO_ROOT: &[u8] = b"undertone/v2/ratchet/root";
const INFO_ROOT_PQ: &[u8] = b"undertone/v2/ratchet/root+ml-kem-768";
const INFO_MESSAGE: &[u8] = b"undertone/v2/ratchet/message";
const KEM_BIND: &[u8] = b"undertone/v2/ratchet/kem-bind";
const STATE_MAGIC: &[u8; 4] = b"UTR\x02";

type Key32 = SecretBox<32>;

#[derive(Clone)]
struct Skipped {
    ratchet_pub: [u8; 32],
    n: u32,
    mk: Key32,
}

/// Our advertised KEM key, waiting for the peer's ciphertext. Only the seed is
/// kept (heap, wiped on drop).
#[derive(Clone)]
struct LocalKem {
    id: u32,
    seed: Seed,
    public: Box<[u8; mlkem768::PUBLIC_KEY_LEN]>,
}

impl LocalKem {
    fn new(id: u32, seed: Seed) -> Self {
        let public = mlkem768::public_from_seed(&seed);
        Self { id, seed, public }
    }
}

#[derive(Clone)]
struct RemoteKem {
    id: u32,
    key: mlkem768::PublicKey,
}

/// What a header carries for the PQ ratchet.
enum PqPart {
    None,
    Key { id: u32, key: Box<[u8; mlkem768::PUBLIC_KEY_LEN]> },
    Ciphertext { id: u32, ct: Box<[u8; mlkem768::CIPHERTEXT_LEN]> },
}

/// Ratchet session state.
#[derive(Clone)]
pub(crate) struct Ratchet {
    dhs: StaticSecret,
    dhr: Option<X25519Public>,
    rk: Key32,
    cks: Option<Key32>,
    ckr: Option<Key32>,
    ns: u32,
    nr: u32,
    pn: u32,
    skipped: VecDeque<Skipped>,
    ad: Vec<u8>,
    /// Our KEM key, advertised on chains without a ciphertext, until used.
    local_kem: Option<LocalKem>,
    next_local_kem_id: u32,
    /// The peer's newest KEM key, to encapsulate to at our next sending chain.
    remote_kem: Option<RemoteKem>,
    /// Highest peer KEM id already used, so a re-sent key isn't used twice.
    last_remote_kem_id: u32,
    /// Ciphertext carried by every message of our current sending chain.
    outgoing_ct: Option<(u32, Box<[u8; mlkem768::CIPHERTEXT_LEN]>)>,
    #[cfg(test)]
    test: TestHooks,
}

#[cfg(test)]
#[derive(Clone, Default)]
struct TestHooks {
    pq_disabled: bool,
    pq_steps: u32,
    dh_override: VecDeque<StaticSecret>,
    last_kem_seed_wiped: bool,
}

fn new_ratchet_key<R: CryptoRngCore + ?Sized>(rng: &mut R) -> StaticSecret {
    loop {
        let s = StaticSecret::random_from_rng(&mut *rng);
        if x25519_is_contributory(&X25519Public::from(&s)) {
            return s;
        }
    }
}

fn kem_binding(id: u32, ct: &[u8]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(KEM_BIND);
    h.update(id.to_be_bytes());
    h.update(ct);
    h.finalize().into()
}

/// Root KDF. With `kem`, the KEM shared secret and a hash binding its id and
/// ciphertext are mixed in, under a different label.
fn kdf_rk(rk: &[u8; 32], dh: &[u8; 32], kem: Option<(&[u8; 32], [u8; 32])>) -> Result<(Key32, Key32), Error> {
    let mut ikm = Zeroizing::new(Vec::with_capacity(96));
    ikm.extend_from_slice(dh);
    let info = match &kem {
        Some((ss, bind)) => {
            ikm.extend_from_slice(ss.as_slice());
            ikm.extend_from_slice(bind);
            INFO_ROOT_PQ
        }
        None => INFO_ROOT,
    };
    let mut okm = Zeroizing::new([0u8; 64]);
    Hkdf::<Sha256>::new(Some(rk), &ikm)
        .expand(info, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let (a, b) = okm.split_at(32);
    Ok((Key32::from_slice(a)?, Key32::from_slice(b)?))
}

fn hmac(key: &[u8; 32], byte: u8) -> Result<Key32, Error> {
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(key).map_err(|_| Error::Malformed)?;
    m.update(&[byte]);
    let mut tag = m.finalize().into_bytes();
    let out = Key32::from_slice(&tag)?;
    tag.as_mut_slice().zeroize();
    Ok(out)
}

/// Advances a chain key in place and returns the message key.
fn kdf_ck(ck: &mut Key32) -> Result<Key32, Error> {
    let mk = hmac(ck, 0x01)?;
    let next = hmac(ck, 0x02)?;
    *ck = next; // the old chain key is wiped as it is dropped
    Ok(mk)
}

fn message_keys(mk: &[u8; 32]) -> Result<(Key32, [u8; 12]), Error> {
    let mut okm = Zeroizing::new([0u8; 44]);
    Hkdf::<Sha256>::new(None, mk)
        .expand(INFO_MESSAGE, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let (k, n) = okm.split_at(32);
    let mut nonce = [0u8; 12];
    nonce.copy_from_slice(n);
    Ok((Key32::from_slice(k)?, nonce))
}

struct Header {
    ratchet_pub: X25519Public,
    pn: u32,
    n: u32,
    pq: PqPart,
}

impl Header {
    fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(HEADER_BASE_LEN + PQ_KEY_EXTRA);
        out.push(VERSION);
        out.extend_from_slice(self.ratchet_pub.as_bytes());
        out.extend_from_slice(&self.pn.to_be_bytes());
        out.extend_from_slice(&self.n.to_be_bytes());
        match &self.pq {
            PqPart::None => out.push(PQ_NONE),
            PqPart::Key { id, key } => {
                out.push(PQ_KEY);
                out.extend_from_slice(&id.to_be_bytes());
                out.extend_from_slice(key.as_slice());
            }
            PqPart::Ciphertext { id, ct } => {
                out.push(PQ_CIPHERTEXT);
                out.extend_from_slice(&id.to_be_bytes());
                out.extend_from_slice(ct.as_slice());
            }
        }
        out
    }

    /// Parses the header at the start of `message`; returns it and its length.
    fn decode(message: &[u8]) -> Result<(Self, usize), Error> {
        let mut r = Reader::new(message);
        if r.u8()? != VERSION {
            return Err(Error::Decrypt);
        }
        let ratchet_pub = X25519Public::from(r.array::<32>()?);
        let pn = r.u32()?;
        let n = r.u32()?;
        let (pq, extra) = match r.u8()? {
            PQ_NONE => (PqPart::None, 0),
            PQ_KEY => {
                let id = r.u32()?;
                (PqPart::Key { id, key: Box::new(r.array::<{ mlkem768::PUBLIC_KEY_LEN }>()?) }, PQ_KEY_EXTRA)
            }
            PQ_CIPHERTEXT => {
                let id = r.u32()?;
                (PqPart::Ciphertext { id, ct: Box::new(r.array::<{ mlkem768::CIPHERTEXT_LEN }>()?) }, PQ_CIPHERTEXT_EXTRA)
            }
            _ => return Err(Error::Decrypt),
        };
        if !x25519_is_contributory(&ratchet_pub) {
            return Err(Error::Decrypt);
        }
        if let PqPart::Key { id: 0, .. } | PqPart::Ciphertext { id: 0, .. } = pq {
            return Err(Error::Decrypt); // ids start at 1
        }
        Ok((Self { ratchet_pub, pn, n, pq }, HEADER_BASE_LEN + extra))
    }
}

impl Ratchet {
    fn blank(dhs: StaticSecret, rk: Key32, ad: Vec<u8>) -> Self {
        Self {
            dhs,
            dhr: None,
            rk,
            cks: None,
            ckr: None,
            ns: 0,
            nr: 0,
            pn: 0,
            skipped: VecDeque::new(),
            ad,
            local_kem: None,
            next_local_kem_id: 1,
            remote_kem: None,
            last_remote_kem_id: 0,
            outgoing_ct: None,
            #[cfg(test)]
            test: TestHooks::default(),
        }
    }

    /// Initiator: `bob_spk` (the signed prekey) is Bob's first ratchet key. The
    /// first chain carries no PQ data (the PQXDH header already fills the envelope,
    /// and PQXDH itself is post-quantum).
    pub(crate) fn init_initiator<R: CryptoRngCore + ?Sized>(
        rng: &mut R,
        sk: &[u8; 32],
        bob_spk: X25519Public,
        ad: Vec<u8>,
    ) -> Result<Self, Error> {
        let dhs = new_ratchet_key(rng);
        let dh = dhs.diffie_hellman(&bob_spk);
        if !dh.was_contributory() {
            return Err(Error::InvalidKey);
        }
        let (rk, cks) = kdf_rk(sk, dh.as_bytes(), None)?;
        let mut r = Self::blank(dhs, rk, ad);
        r.dhr = Some(bob_spk);
        r.cks = Some(cks);
        Ok(r)
    }

    /// Responder: starts with the signed prekey as its ratchet key.
    pub(crate) fn init_responder(sk: &[u8; 32], spk: StaticSecret, ad: Vec<u8>) -> Result<Self, Error> {
        Ok(Self::blank(spk, Key32::from_slice(sk)?, ad))
    }

    fn outgoing_pq(&self) -> PqPart {
        if let Some((id, ct)) = &self.outgoing_ct {
            PqPart::Ciphertext { id: *id, ct: ct.clone() }
        } else if let Some(k) = &self.local_kem {
            PqPart::Key { id: k.id, key: k.public.clone() }
        } else {
            PqPart::None
        }
    }

    /// Bytes the next [`Ratchet::encrypt`] adds on top of the plaintext.
    pub(crate) fn next_overhead(&self) -> usize {
        OVERHEAD
            + match self.outgoing_pq() {
                PqPart::None => 0,
                PqPart::Key { .. } => PQ_KEY_EXTRA,
                PqPart::Ciphertext { .. } => PQ_CIPHERTEXT_EXTRA,
            }
    }

    /// Encrypts one message: `header ‖ ciphertext ‖ tag`.
    pub(crate) fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, Error> {
        if self.ns == u32::MAX {
            return Err(Error::SessionExhausted);
        }
        let pq = self.outgoing_pq();
        let cks = self.cks.as_mut().ok_or(Error::SessionExhausted)?;
        let mk = kdf_ck(cks)?;
        let header = Header { ratchet_pub: X25519Public::from(&self.dhs), pn: self.pn, n: self.ns, pq }.encode();
        self.ns += 1;
        let (key, nonce) = message_keys(&mk)?;
        let mut aad = Vec::with_capacity(self.ad.len() + header.len());
        aad.extend_from_slice(&self.ad);
        aad.extend_from_slice(&header);
        let mut out = Vec::with_capacity(header.len() + plaintext.len() + TAG_LEN);
        out.extend_from_slice(&header);
        out.extend_from_slice(plaintext);
        let body = out.get_mut(header.len()..).ok_or(Error::Malformed)?;
        let tag = ChaCha20Poly1305::new(Key::from_slice(key.as_slice()))
            .encrypt_in_place_detached(Nonce::from_slice(&nonce), &aad, body)
            .map_err(|_| Error::Malformed)?;
        out.extend_from_slice(tag.as_slice());
        Ok(out)
    }

    /// Decrypts one message. On any error the state is unchanged.
    pub(crate) fn decrypt<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        message: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, Error> {
        let mut next = self.clone();
        let pt = next.decrypt_in_place(rng, message).map_err(|_| Error::Decrypt)?;
        *self = next;
        Ok(pt)
    }

    fn decrypt_in_place<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        message: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, Error> {
        let (header, header_len) = Header::decode(message)?;
        let (header_bytes, body) = message.split_at_checked(header_len).ok_or(Error::Decrypt)?;
        if body.len() < TAG_LEN {
            return Err(Error::Decrypt);
        }

        // 1. A key we skipped earlier? (Its chain's PQ data was handled back then.)
        if let Some(pos) = self
            .skipped
            .iter()
            .position(|s| s.ratchet_pub == *header.ratchet_pub.as_bytes() && s.n == header.n)
        {
            let mk = self.skipped.remove(pos).ok_or(Error::Decrypt)?.mk;
            return self.open(&mk, header_bytes, body);
        }

        // 2. Remember the peer's newest KEM key. We are working on a copy of the
        //    state, and the copy is kept only if this message authenticates.
        if let PqPart::Key { id, key } = &header.pq {
            if *id > self.last_remote_kem_id && self.remote_kem.as_ref().is_none_or(|k| k.id < *id) {
                self.remote_kem = Some(RemoteKem { id: *id, key: mlkem768::PublicKey::from_bytes(key.as_slice())? });
            }
        }

        // 3. A new ratchet key from the peer: finish the old chain, then step.
        if self.dhr.as_ref() != Some(&header.ratchet_pub) {
            self.skip_until(header.pn)?;
            self.dh_ratchet(rng, &header)?;
        }

        // 4. Catch up within the current chain, then decrypt.
        self.skip_until(header.n)?;
        let ckr = self.ckr.as_mut().ok_or(Error::Decrypt)?;
        let mk = kdf_ck(ckr)?;
        self.nr = self.nr.checked_add(1).ok_or(Error::SessionExhausted)?;
        self.open(&mk, header_bytes, body)
    }

    fn open(&self, mk: &[u8; 32], header: &[u8], body: &[u8]) -> Result<Zeroizing<Vec<u8>>, Error> {
        let (key, nonce) = message_keys(mk)?;
        let ct_len = body.len().checked_sub(TAG_LEN).ok_or(Error::Decrypt)?;
        let (ct, tag) = body.split_at_checked(ct_len).ok_or(Error::Decrypt)?;
        let mut aad = Vec::with_capacity(self.ad.len() + header.len());
        aad.extend_from_slice(&self.ad);
        aad.extend_from_slice(header);
        let mut buf = Zeroizing::new(ct.to_vec());
        ChaCha20Poly1305::new(Key::from_slice(key.as_slice()))
            .decrypt_in_place_detached(Nonce::from_slice(&nonce), &aad, buf.as_mut_slice(), Tag::from_slice(tag))
            .map_err(|_| Error::Decrypt)?;
        Ok(buf)
    }

    fn skip_until(&mut self, until: u32) -> Result<(), Error> {
        let Some(ckr) = self.ckr.as_mut() else { return Ok(()) };
        let Some(dhr) = self.dhr else { return Ok(()) };
        if until < self.nr {
            return Ok(()); // older message: only a stored skipped key could open it
        }
        if until - self.nr > MAX_SKIP {
            return Err(Error::Decrypt);
        }
        while self.nr < until {
            let mk = kdf_ck(ckr)?;
            self.skipped.push_back(Skipped { ratchet_pub: *dhr.as_bytes(), n: self.nr, mk });
            self.nr += 1;
            while self.skipped.len() > MAX_STORED_SKIPPED {
                self.skipped.pop_front();
            }
        }
        Ok(())
    }

    fn pq_enabled(&self) -> bool {
        #[cfg(test)]
        {
            !self.test.pq_disabled
        }
        #[cfg(not(test))]
        {
            true
        }
    }

    fn next_dh_key<R: CryptoRngCore + ?Sized>(&mut self, rng: &mut R) -> StaticSecret {
        #[cfg(test)]
        if let Some(k) = self.test.dh_override.pop_front() {
            return k;
        }
        new_ratchet_key(rng)
    }

    fn dh_ratchet<R: CryptoRngCore + ?Sized>(&mut self, rng: &mut R, header: &Header) -> Result<(), Error> {
        let theirs = header.ratchet_pub;
        self.pn = self.ns;
        self.ns = 0;
        self.nr = 0;
        self.dhr = Some(theirs);

        // Receiving chain: the peer's new sending chain. If the peer encapsulated
        // to our KEM key, its secret is part of this chain's key.
        let recv_kem = match &header.pq {
            PqPart::Ciphertext { id, ct } => {
                let mut local = self.local_kem.take().filter(|k| k.id == *id).ok_or(Error::Decrypt)?;
                let ss = mlkem768::decapsulate_with_seed(&local.seed, ct.as_slice())?;
                local.seed.zeroize();
                #[cfg(test)]
                {
                    self.test.last_kem_seed_wiped = local.seed.iter().all(|b| *b == 0);
                }
                Some((ss, kem_binding(*id, ct.as_slice())))
            }
            _ => None,
        };
        let dh = self.dhs.diffie_hellman(&theirs);
        if !dh.was_contributory() {
            return Err(Error::Decrypt);
        }
        let (rk, ckr) = kdf_rk(&self.rk, dh.as_bytes(), recv_kem.as_ref().map(|(s, b)| (&**s, *b)))?;
        self.rk = rk;
        self.ckr = Some(ckr);

        // Our new sending chain. Encapsulate to the peer's newest KEM key, if any.
        self.dhs = self.next_dh_key(rng);
        self.outgoing_ct = None;
        let send_kem = match self.remote_kem.take() {
            Some(remote) if self.pq_enabled() => {
                let (ct, ss) = remote.key.encapsulate(rng);
                self.last_remote_kem_id = remote.id;
                let bind = kem_binding(remote.id, &ct);
                self.outgoing_ct = Some((remote.id, Box::new(ct)));
                Some((ss, bind))
            }
            _ => None,
        };
        let dh = self.dhs.diffie_hellman(&theirs);
        if !dh.was_contributory() {
            return Err(Error::Decrypt);
        }
        let (rk, cks) = kdf_rk(&self.rk, dh.as_bytes(), send_kem.as_ref().map(|(s, b)| (&**s, *b)))?;
        self.rk = rk;
        self.cks = Some(cks);

        #[cfg(test)]
        {
            self.test.pq_steps += u32::from(recv_kem.is_some()) + u32::from(send_kem.is_some());
        }

        // A chain that doesn't carry a ciphertext advertises a fresh KEM key.
        if self.outgoing_ct.is_none() && self.local_kem.is_none() && self.pq_enabled() {
            let id = self.next_local_kem_id;
            self.next_local_kem_id = id.checked_add(1).ok_or(Error::SessionExhausted)?;
            self.local_kem = Some(LocalKem::new(id, Seed::random(rng)));
        }
        Ok(())
    }

    /* --------------------------- test hooks --------------------------- */

    /// Every secret in the state (32-byte keys, and a waiting KEM seed as two
    /// halves), so storage tests can check none of it lingers.
    #[cfg(test)]
    pub(crate) fn secrets_for_tests(&self) -> Vec<[u8; 32]> {
        let mut v = vec![*self.dhs.as_bytes(), *self.rk];
        v.extend(self.cks.iter().map(|k| **k));
        v.extend(self.ckr.iter().map(|k| **k));
        v.extend(self.skipped.iter().map(|s| *s.mk));
        if let Some(k) = &self.local_kem {
            let (a, b) = k.seed.split_at(32);
            v.push(a.try_into().unwrap_or_default());
            v.push(b.try_into().unwrap_or_default());
        }
        v
    }
    #[cfg(test)]
    pub(crate) fn has_waiting_kem_key_for_tests(&self) -> bool {
        self.local_kem.is_some()
    }
    #[cfg(test)]
    pub(crate) fn disable_pq_for_tests(&mut self) {
        self.test.pq_disabled = true;
    }
    #[cfg(test)]
    fn dh_secret_for_tests(&self) -> StaticSecret {
        self.dhs.clone()
    }
    #[cfg(test)]
    fn set_dh_override_for_tests(&mut self, k: StaticSecret) {
        self.test.dh_override.clear();
        self.test.dh_override.push_back(k);
    }

    /* ------------------------- persistence ------------------------- */

    /// Serializes the full state for the encrypted database. Wiped on drop.
    pub(crate) fn to_bytes(&self) -> Result<Zeroizing<Vec<u8>>, Error> {
        let mut out = Zeroizing::new(Vec::with_capacity(2600 + self.ad.len() + self.skipped.len() * 68));
        out.extend_from_slice(STATE_MAGIC);
        out.extend_from_slice(self.dhs.as_bytes());
        put_opt(&mut out, self.dhr.as_ref().map(X25519Public::as_bytes));
        out.extend_from_slice(self.rk.as_slice());
        put_opt(&mut out, self.cks.as_deref());
        put_opt(&mut out, self.ckr.as_deref());
        for v in [self.ns, self.nr, self.pn] {
            out.extend_from_slice(&v.to_be_bytes());
        }
        let ad_len = u32::try_from(self.ad.len()).map_err(|_| Error::Malformed)?;
        out.extend_from_slice(&ad_len.to_be_bytes());
        out.extend_from_slice(&self.ad);
        let count = u32::try_from(self.skipped.len()).map_err(|_| Error::Malformed)?;
        out.extend_from_slice(&count.to_be_bytes());
        for s in &self.skipped {
            out.extend_from_slice(&s.ratchet_pub);
            out.extend_from_slice(&s.n.to_be_bytes());
            out.extend_from_slice(s.mk.as_slice());
        }
        // PQ state.
        match &self.local_kem {
            Some(k) => {
                out.push(1);
                out.extend_from_slice(&k.id.to_be_bytes());
                out.extend_from_slice(k.seed.as_slice());
            }
            None => out.push(0),
        }
        out.extend_from_slice(&self.next_local_kem_id.to_be_bytes());
        match &self.remote_kem {
            Some(k) => {
                out.push(1);
                out.extend_from_slice(&k.id.to_be_bytes());
                out.extend_from_slice(k.key.as_bytes());
            }
            None => out.push(0),
        }
        out.extend_from_slice(&self.last_remote_kem_id.to_be_bytes());
        match &self.outgoing_ct {
            Some((id, ct)) => {
                out.push(1);
                out.extend_from_slice(&id.to_be_bytes());
                out.extend_from_slice(ct.as_slice());
            }
            None => out.push(0),
        }
        Ok(out)
    }

    pub(crate) fn from_reader(r: &mut Reader<'_>) -> Result<Self, Error> {
        if &r.array::<4>()? != STATE_MAGIC {
            return Err(Error::Malformed);
        }
        let mut dhs_bytes = Zeroizing::new(r.array::<32>()?);
        let dhs = StaticSecret::from(*dhs_bytes);
        dhs_bytes.zeroize();
        let dhr = get_opt(r)?.map(|b| X25519Public::from(*b));
        let rk = Key32::from_slice(r.take(32)?)?;
        let cks = get_opt(r)?;
        let ckr = get_opt(r)?;
        let ns = r.u32()?;
        let nr = r.u32()?;
        let pn = r.u32()?;
        let ad_len = usize::try_from(r.u32()?).map_err(|_| Error::Malformed)?;
        if ad_len > 4096 {
            return Err(Error::Malformed);
        }
        let ad = r.take(ad_len)?.to_vec();
        let count = usize::try_from(r.u32()?).map_err(|_| Error::Malformed)?;
        if count > MAX_STORED_SKIPPED {
            return Err(Error::Malformed);
        }
        let mut skipped = VecDeque::with_capacity(count);
        for _ in 0..count {
            let ratchet_pub = r.array::<32>()?;
            let n = r.u32()?;
            skipped.push_back(Skipped { ratchet_pub, n, mk: Key32::from_slice(r.take(32)?)? });
        }
        let local_kem = match r.u8()? {
            0 => None,
            1 => {
                let id = r.u32()?;
                Some(LocalKem::new(id, Seed::from_slice(r.take(64)?)?))
            }
            _ => return Err(Error::Malformed),
        };
        let next_local_kem_id = r.u32()?;
        let remote_kem = match r.u8()? {
            0 => None,
            1 => {
                let id = r.u32()?;
                Some(RemoteKem { id, key: mlkem768::PublicKey::from_bytes(r.take(mlkem768::PUBLIC_KEY_LEN)?)? })
            }
            _ => return Err(Error::Malformed),
        };
        let last_remote_kem_id = r.u32()?;
        let outgoing_ct = match r.u8()? {
            0 => None,
            1 => {
                let id = r.u32()?;
                Some((id, Box::new(r.array::<{ mlkem768::CIPHERTEXT_LEN }>()?)))
            }
            _ => return Err(Error::Malformed),
        };
        if local_kem.as_ref().is_some_and(|k| k.id == 0 || k.id >= next_local_kem_id) || next_local_kem_id == 0 {
            return Err(Error::Malformed);
        }
        let mut s = Self::blank(dhs, rk, ad);
        s.dhr = dhr;
        s.cks = cks;
        s.ckr = ckr;
        s.ns = ns;
        s.nr = nr;
        s.pn = pn;
        s.skipped = skipped;
        s.local_kem = local_kem;
        s.next_local_kem_id = next_local_kem_id;
        s.remote_kem = remote_kem;
        s.last_remote_kem_id = last_remote_kem_id;
        s.outgoing_ct = outgoing_ct;
        Ok(s)
    }
}

fn put_opt(out: &mut Vec<u8>, v: Option<&[u8; 32]>) {
    match v {
        Some(b) => {
            out.push(1);
            out.extend_from_slice(b);
        }
        None => {
            out.push(0);
            out.extend_from_slice(&[0u8; 32]);
        }
    }
}

fn get_opt(r: &mut Reader<'_>) -> Result<Option<Key32>, Error> {
    let flag = r.u8()?;
    let bytes = Key32::from_slice(r.take(32)?)?;
    match flag {
        0 if bytes.iter().all(|b| *b == 0) => Ok(None),
        1 => Ok(Some(bytes)),
        _ => Err(Error::Malformed),
    }
}

#[cfg(test)]
mod tests;
