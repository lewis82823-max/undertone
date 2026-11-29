//! The Double Ratchet (Perrin & Marlinspike, Signal specification, revision 1),
//! with X25519, HKDF-SHA-256, HMAC-SHA-256 and ChaCha20-Poly1305.
//!
//! * `KDF_RK(rk, dh) = HKDF-SHA-256(salt = rk, ikm = dh, info = "…/root")` → rk' ‖ ck
//! * `KDF_CK(ck)`: `mk = HMAC(ck, 0x01)`, `ck' = HMAC(ck, 0x02)`
//! * Message: `key ‖ nonce = HKDF(ikm = mk, info = "…/message")`, AEAD with
//!   `aad = AD ‖ header`. Every message key is used exactly once.
//! * Header: `version ‖ ratchet_pub ‖ PN ‖ N` (41 bytes), authenticated as AAD.
//!
//! Guarantees:
//! * **Forward secrecy**: chain and message keys are deleted once used, so stealing
//!   today's state can't decrypt yesterday's messages.
//! * **Post-compromise security** (classical): each DH ratchet step mixes in fresh
//!   X25519 secrets. A post-quantum ratchet (SPQR-style) is a separate, planned module.
//! * **Replay protection**: a used message key is gone, so a replayed message fails.
//! * **Atomic decryption**: decryption runs on a copy of the state, and the copy
//!   replaces the real state only if the message authenticates. A forged, replayed
//!   or corrupt message leaves the session exactly as it was.
//! * **Bounded skipping**: at most [`MAX_SKIP`] keys per chain and
//!   [`MAX_STORED_SKIPPED`] in total, so an attacker can't make us burn CPU or memory.
//!
//! Not provided: header encryption. The header is inside the Sealed Sender envelope,
//! so the server never sees it anyway.

use std::collections::VecDeque;

use chacha20poly1305::aead::{AeadInPlace, KeyInit};
use chacha20poly1305::{ChaCha20Poly1305, Key, Nonce, Tag};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand_core::CryptoRngCore;
use sha2::Sha256;
use x25519_dalek::{PublicKey as X25519Public, StaticSecret};
use zeroize::{Zeroize, Zeroizing};

use crate::account::x25519_is_contributory;
use crate::codec::Reader;
use crate::Error;

const VERSION: u8 = 0x01;
/// Ratchet header length.
pub const HEADER_LEN: usize = 1 + 32 + 4 + 4;
const TAG_LEN: usize = 16;
/// Bytes a ratchet message adds to its plaintext.
pub const OVERHEAD: usize = HEADER_LEN + TAG_LEN;
/// Most message keys skipped in one go (messages lost or badly reordered).
pub const MAX_SKIP: u32 = 1000;
/// Most skipped message keys kept in total; the oldest are dropped first.
pub const MAX_STORED_SKIPPED: usize = 2000;

const INFO_ROOT: &[u8] = b"undertone/v1/ratchet/root";
const INFO_MESSAGE: &[u8] = b"undertone/v1/ratchet/message";
const STATE_MAGIC: &[u8; 4] = b"UTR\x01";

type Key32 = Zeroizing<[u8; 32]>;

#[derive(Clone)]
struct Skipped {
    ratchet_pub: [u8; 32],
    n: u32,
    mk: Key32,
}

/// Double Ratchet session state.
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
}

fn new_ratchet_key<R: CryptoRngCore + ?Sized>(rng: &mut R) -> StaticSecret {
    loop {
        let s = StaticSecret::random_from_rng(&mut *rng);
        if x25519_is_contributory(&X25519Public::from(&s)) {
            return s;
        }
    }
}

fn kdf_rk(rk: &[u8; 32], dh: &[u8; 32]) -> Result<(Key32, Key32), Error> {
    let mut okm = Zeroizing::new([0u8; 64]);
    Hkdf::<Sha256>::new(Some(rk), dh)
        .expand(INFO_ROOT, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let (a, b) = okm.split_at(32);
    let mut root = Zeroizing::new([0u8; 32]);
    let mut chain = Zeroizing::new([0u8; 32]);
    root.copy_from_slice(a);
    chain.copy_from_slice(b);
    Ok((root, chain))
}

fn hmac(key: &[u8; 32], byte: u8) -> Result<Key32, Error> {
    let mut m = <Hmac<Sha256> as Mac>::new_from_slice(key).map_err(|_| Error::Malformed)?;
    m.update(&[byte]);
    let mut out = Zeroizing::new([0u8; 32]);
    out.copy_from_slice(&m.finalize().into_bytes());
    Ok(out)
}

/// Advances a chain key in place and returns the message key.
fn kdf_ck(ck: &mut Key32) -> Result<Key32, Error> {
    let mk = hmac(ck, 0x01)?;
    let next = hmac(ck, 0x02)?;
    *ck = next; // the old chain key is zeroized as it is dropped
    Ok(mk)
}

fn message_keys(mk: &[u8; 32]) -> Result<(Key32, [u8; 12]), Error> {
    let mut okm = Zeroizing::new([0u8; 44]);
    Hkdf::<Sha256>::new(None, mk)
        .expand(INFO_MESSAGE, okm.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let (k, n) = okm.split_at(32);
    let mut key = Zeroizing::new([0u8; 32]);
    key.copy_from_slice(k);
    let mut nonce = [0u8; 12];
    nonce.copy_from_slice(n);
    Ok((key, nonce))
}

struct Header {
    ratchet_pub: X25519Public,
    pn: u32,
    n: u32,
}

impl Header {
    fn encode(&self) -> [u8; HEADER_LEN] {
        let mut out = [0u8; HEADER_LEN];
        let (v, rest) = out.split_at_mut(1);
        let (k, rest) = rest.split_at_mut(32);
        let (pn, n) = rest.split_at_mut(4);
        v.copy_from_slice(&[VERSION]);
        k.copy_from_slice(self.ratchet_pub.as_bytes());
        pn.copy_from_slice(&self.pn.to_be_bytes());
        n.copy_from_slice(&self.n.to_be_bytes());
        out
    }

    fn decode(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        if r.u8()? != VERSION {
            return Err(Error::Decrypt);
        }
        let ratchet_pub = X25519Public::from(r.array::<32>()?);
        let pn = r.u32()?;
        let n = r.u32()?;
        r.finish()?;
        if !x25519_is_contributory(&ratchet_pub) {
            return Err(Error::Decrypt);
        }
        Ok(Self { ratchet_pub, pn, n })
    }
}

impl Ratchet {
    /// Initiator: `bob_spk` (the signed prekey) is Bob's first ratchet key.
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
        let (rk, cks) = kdf_rk(sk, dh.as_bytes())?;
        Ok(Self { dhs, dhr: Some(bob_spk), rk, cks: Some(cks), ckr: None, ns: 0, nr: 0, pn: 0, skipped: VecDeque::new(), ad })
    }

    /// Responder: starts with the signed prekey as its ratchet key.
    pub(crate) fn init_responder(sk: &[u8; 32], spk: StaticSecret, ad: Vec<u8>) -> Self {
        Self {
            dhs: spk,
            dhr: None,
            rk: Zeroizing::new(*sk),
            cks: None,
            ckr: None,
            ns: 0,
            nr: 0,
            pn: 0,
            skipped: VecDeque::new(),
            ad,
        }
    }

    /// Encrypts one message: `header ‖ ciphertext ‖ tag`.
    pub(crate) fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, Error> {
        if self.ns == u32::MAX {
            return Err(Error::SessionExhausted);
        }
        let cks = self.cks.as_mut().ok_or(Error::SessionExhausted)?;
        let mk = kdf_ck(cks)?;
        let header = Header { ratchet_pub: X25519Public::from(&self.dhs), pn: self.pn, n: self.ns }.encode();
        self.ns += 1;
        let (key, nonce) = message_keys(&mk)?;
        let mut aad = Vec::with_capacity(self.ad.len() + HEADER_LEN);
        aad.extend_from_slice(&self.ad);
        aad.extend_from_slice(&header);
        let mut out = Vec::with_capacity(HEADER_LEN + plaintext.len() + TAG_LEN);
        out.extend_from_slice(&header);
        out.extend_from_slice(plaintext);
        let body = out.get_mut(HEADER_LEN..).ok_or(Error::Malformed)?;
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
        let (header_bytes, body) = message.split_at_checked(HEADER_LEN).ok_or(Error::Decrypt)?;
        if body.len() < TAG_LEN {
            return Err(Error::Decrypt);
        }
        let header = Header::decode(header_bytes)?;

        // 1. A key we skipped earlier?
        if let Some(pos) = self
            .skipped
            .iter()
            .position(|s| s.ratchet_pub == *header.ratchet_pub.as_bytes() && s.n == header.n)
        {
            let mk = self.skipped.remove(pos).ok_or(Error::Decrypt)?.mk;
            return self.open(&mk, header_bytes, body);
        }

        // 2. A new ratchet key from the peer: finish the old chain, then step.
        if self.dhr.as_ref() != Some(&header.ratchet_pub) {
            self.skip_until(header.pn)?;
            self.dh_ratchet(rng, header.ratchet_pub)?;
        }

        // 3. Catch up within the current chain, then decrypt.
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
        let mut aad = Vec::with_capacity(self.ad.len() + HEADER_LEN);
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

    fn dh_ratchet<R: CryptoRngCore + ?Sized>(&mut self, rng: &mut R, theirs: X25519Public) -> Result<(), Error> {
        self.pn = self.ns;
        self.ns = 0;
        self.nr = 0;
        self.dhr = Some(theirs);
        let dh = self.dhs.diffie_hellman(&theirs);
        if !dh.was_contributory() {
            return Err(Error::Decrypt);
        }
        let (rk, ckr) = kdf_rk(&self.rk, dh.as_bytes())?;
        self.rk = rk;
        self.ckr = Some(ckr);
        self.dhs = new_ratchet_key(rng);
        let dh = self.dhs.diffie_hellman(&theirs);
        if !dh.was_contributory() {
            return Err(Error::Decrypt);
        }
        let (rk, cks) = kdf_rk(&self.rk, dh.as_bytes())?;
        self.rk = rk;
        self.cks = Some(cks);
        Ok(())
    }

    /// Every secret in the state (ratchet private key, root and chain keys,
    /// skipped message keys), so storage tests can check none of it lingers.
    #[cfg(test)]
    pub(crate) fn secrets_for_tests(&self) -> Vec<[u8; 32]> {
        let mut v = vec![*self.dhs.as_bytes(), *self.rk];
        v.extend(self.cks.iter().map(|k| **k));
        v.extend(self.ckr.iter().map(|k| **k));
        v.extend(self.skipped.iter().map(|s| *s.mk));
        v
    }

    /* ------------------------- persistence ------------------------- */

    /// Serializes the full state for the encrypted database. Wiped on drop.
    pub(crate) fn to_bytes(&self) -> Result<Zeroizing<Vec<u8>>, Error> {
        let mut out = Zeroizing::new(Vec::with_capacity(256 + self.ad.len() + self.skipped.len() * 68));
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
        let rk = Zeroizing::new(r.array::<32>()?);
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
            skipped.push_back(Skipped { ratchet_pub, n, mk: Zeroizing::new(r.array::<32>()?) });
        }
        Ok(Self { dhs, dhr, rk, cks, ckr, ns, nr, pn, skipped, ad })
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
    let bytes = Zeroizing::new(r.array::<32>()?);
    match flag {
        0 if bytes.iter().all(|b| *b == 0) => Ok(None),
        1 => Ok(Some(bytes)),
        _ => Err(Error::Malformed),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    fn pair() -> (Ratchet, Ratchet) {
        let sk = [9u8; 32];
        let spk = new_ratchet_key(&mut OsRng);
        let a = Ratchet::init_initiator(&mut OsRng, &sk, X25519Public::from(&spk), b"ad".to_vec()).unwrap();
        let b = Ratchet::init_responder(&sk, spk, b"ad".to_vec());
        (a, b)
    }

    #[test]
    fn ping_pong_with_ratchet_steps() {
        let (mut a, mut b) = pair();
        for i in 0..20u8 {
            let m = a.encrypt(&[i; 5]).unwrap();
            assert_eq!(b.decrypt(&mut OsRng, &m).unwrap().as_slice(), &[i; 5]);
            let m = b.encrypt(&[i; 7]).unwrap();
            assert_eq!(a.decrypt(&mut OsRng, &m).unwrap().as_slice(), &[i; 7]);
        }
    }

    #[test]
    fn out_of_order_and_lost_messages() {
        let (mut a, mut b) = pair();
        let m: Vec<_> = (0..6u8).map(|i| a.encrypt(&[i]).unwrap()).collect();
        assert_eq!(b.decrypt(&mut OsRng, &m[3]).unwrap().as_slice(), &[3]);
        assert_eq!(b.decrypt(&mut OsRng, &m[0]).unwrap().as_slice(), &[0]);
        // b replies (new chain); late messages from a's old chain still open.
        let r = b.encrypt(b"r").unwrap();
        a.decrypt(&mut OsRng, &r).unwrap();
        let n = a.encrypt(b"new chain").unwrap();
        assert_eq!(b.decrypt(&mut OsRng, &n).unwrap().as_slice(), b"new chain");
        assert_eq!(b.decrypt(&mut OsRng, &m[5]).unwrap().as_slice(), &[5]);
        assert_eq!(b.decrypt(&mut OsRng, &m[1]).unwrap().as_slice(), &[1]);
        // m[2] and m[4] were never delivered: that's fine.
    }

    #[test]
    fn replays_fail_and_leave_state_untouched() {
        let (mut a, mut b) = pair();
        let m0 = a.encrypt(b"zero").unwrap();
        let m1 = a.encrypt(b"one").unwrap();
        b.decrypt(&mut OsRng, &m1).unwrap(); // stores skipped key for m0
        b.decrypt(&mut OsRng, &m0).unwrap(); // uses and deletes it
        assert_eq!(b.decrypt(&mut OsRng, &m0).unwrap_err(), Error::Decrypt);
        assert_eq!(b.decrypt(&mut OsRng, &m1).unwrap_err(), Error::Decrypt);
        let before = b.to_bytes().unwrap();
        let _ = b.decrypt(&mut OsRng, &m1);
        assert_eq!(*before, *b.to_bytes().unwrap(), "failed decrypt must not change state");
        let m2 = a.encrypt(b"two").unwrap();
        assert_eq!(b.decrypt(&mut OsRng, &m2).unwrap().as_slice(), b"two");
    }

    #[test]
    fn forged_header_with_new_ratchet_key_does_not_corrupt_session() {
        let (mut a, mut b) = pair();
        let m = a.encrypt(b"hi").unwrap();
        b.decrypt(&mut OsRng, &m).unwrap();
        // Attacker sends a message with a fresh ratchet key: would trigger a DH step.
        let mut forged = a.encrypt(b"x").unwrap();
        let fake = X25519Public::from(&new_ratchet_key(&mut OsRng));
        forged[1..33].copy_from_slice(fake.as_bytes());
        assert!(b.decrypt(&mut OsRng, &forged).is_err());
        let ok = a.encrypt(b"still works").unwrap();
        assert_eq!(b.decrypt(&mut OsRng, &ok).unwrap().as_slice(), b"still works");
    }

    #[test]
    fn any_bit_flip_is_rejected() {
        let (mut a, mut b) = pair();
        let m = a.encrypt(b"tamper").unwrap();
        for i in 0..m.len() {
            let mut bad = m.clone();
            bad[i] ^= 0x80;
            assert!(b.decrypt(&mut OsRng, &bad).is_err(), "byte {i}");
        }
        assert_eq!(b.decrypt(&mut OsRng, &m).unwrap().as_slice(), b"tamper");
    }

    #[test]
    fn skipping_is_bounded() {
        let (mut a, mut b) = pair();
        let m0 = a.encrypt(b"0").unwrap();
        b.decrypt(&mut OsRng, &m0).unwrap();
        for _ in 0..MAX_SKIP + 1 {
            a.encrypt(b"lost").unwrap();
        }
        let far = a.encrypt(b"far").unwrap();
        assert!(b.decrypt(&mut OsRng, &far).is_err());
        // Forged huge counter in the header is refused too.
        let mut huge = a.encrypt(b"x").unwrap();
        huge[37..41].copy_from_slice(&u32::MAX.to_be_bytes());
        assert!(b.decrypt(&mut OsRng, &huge).is_err());
    }

    #[test]
    fn different_associated_data_fails() {
        let sk = [9u8; 32];
        let spk = new_ratchet_key(&mut OsRng);
        let mut a = Ratchet::init_initiator(&mut OsRng, &sk, X25519Public::from(&spk), b"ad-1".to_vec()).unwrap();
        let mut b = Ratchet::init_responder(&sk, spk, b"ad-2".to_vec());
        let m = a.encrypt(b"x").unwrap();
        assert!(b.decrypt(&mut OsRng, &m).is_err());
    }

    #[test]
    fn state_round_trips_mid_conversation() {
        let (mut a, mut b) = pair();
        let m0 = a.encrypt(b"0").unwrap();
        let m1 = a.encrypt(b"1").unwrap();
        b.decrypt(&mut OsRng, &m1).unwrap(); // leaves one skipped key
        let bytes = b.to_bytes().unwrap();
        let mut b2 = Ratchet::from_reader(&mut Reader::new(&bytes)).unwrap();
        assert_eq!(b2.decrypt(&mut OsRng, &m0).unwrap().as_slice(), b"0");
        let r = b2.encrypt(b"reply").unwrap();
        assert_eq!(a.decrypt(&mut OsRng, &r).unwrap().as_slice(), b"reply");
        let mut trunc = Reader::new(&bytes[..bytes.len() - 1]);
        assert!(Ratchet::from_reader(&mut trunc).is_err());
    }

    #[test]
    fn old_chain_keys_are_gone_after_use() {
        // Forward secrecy at the state level: a snapshot taken after receiving
        // message N contains nothing that decrypts message N again.
        let (mut a, mut b) = pair();
        let m = a.encrypt(b"secret").unwrap();
        b.decrypt(&mut OsRng, &m).unwrap();
        let snapshot = b.to_bytes().unwrap();
        let mut stolen = Ratchet::from_reader(&mut Reader::new(&snapshot)).unwrap();
        assert!(stolen.decrypt(&mut OsRng, &m).is_err());
    }
}
