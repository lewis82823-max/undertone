//! PQXDH: post-quantum extended triple Diffie-Hellman, following Signal's PQXDH
//! specification (Kret & Schmidt), instantiated as
//! `CURVE25519 / SHA-512 / ML-KEM-1024`.
//!
//! ```text
//! Alice (IK_A) fetches Bob's bundle: IK_B, SPK_B (signed), PQPK_B (signed), OPK_B?
//!   EK_A ← fresh X25519
//!   DH1 = DH(IK_A, SPK_B)   DH2 = DH(EK_A, IK_B)   DH3 = DH(EK_A, SPK_B)
//!   DH4 = DH(EK_A, OPK_B)   (only if Bob had a one-time prekey left)
//!   (CT, SS) = ML-KEM-1024.Encaps(PQPK_B)
//!   SK = HKDF-SHA-512(salt = T, ikm = 0xFF*32 ‖ DH1 ‖ DH2 ‖ DH3 [‖ DH4] ‖ SS, info)
//!   T  = SHA-512(label ‖ IK_A ‖ IK_B ‖ SPK id,key ‖ PQPK id,key ‖ OPK id,key|none ‖ EK_A ‖ CT)
//! ```
//!
//! **Difference from the spec (a hardening):** the salt is a hash of the *whole*
//! public transcript, not zeros. Every public key and the KEM ciphertext are bound
//! into SK. That rules out the key-substitution and KEM re-encapsulation issues
//! described in the formal analyses of earlier PQXDH revisions (Bhargavan et al.
//! 2024, Fiedler & Günther 2024), without relying on ML-KEM being binding.
//!
//! The 0xFF prefix (from X3DH) keeps the IKM disjoint from any XEdDSA input. The
//! associated data for the ratchet is `label ‖ IK_A ‖ IK_B ‖ T`.

use hkdf::Hkdf;
use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256, Sha512};
use x25519_dalek::{PublicKey as X25519Public, SharedSecret, StaticSecret};
use zeroize::Zeroizing;

use crate::account::{Account, PublicIdentity, x25519_is_contributory};
use crate::codec::Reader;
use crate::kem::mlkem1024;
use crate::prekeys::{KemPreKey, OneTimePreKey, SignedPreKey, VerifiedBundle};
use crate::Error;

const VERSION: u8 = 0x01;
const INFO: &[u8] = b"undertone/v1/PQXDH_CURVE25519_SHA-512_ML-KEM-1024";
const TRANSCRIPT_LABEL: &[u8] = b"undertone/v1/pqxdh/transcript";
const AD_LABEL: &[u8] = b"undertone/v1/ratchet/ad";

/// Encoded length of [`PreKeyHeader`].
pub const PREKEY_HEADER_LEN: usize = 1 + 4 + 4 + 1 + 4 + 32 + mlkem1024::CIPHERTEXT_LEN;

/// Sent by the initiator with every message until the responder replies, so the
/// responder can derive the same session key.
#[derive(Clone, PartialEq, Eq)]
pub struct PreKeyHeader {
    pub(crate) spk_id: u32,
    pub(crate) kem_id: u32,
    pub(crate) opk_id: Option<u32>,
    pub(crate) ephemeral: X25519Public,
    pub(crate) kem_ciphertext: Box<[u8; mlkem1024::CIPHERTEXT_LEN]>,
}

impl core::fmt::Debug for PreKeyHeader {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("PreKeyHeader(..)")
    }
}

impl PreKeyHeader {
    pub(crate) fn encode(&self, out: &mut Vec<u8>) {
        out.push(VERSION);
        out.extend_from_slice(&self.spk_id.to_be_bytes());
        out.extend_from_slice(&self.kem_id.to_be_bytes());
        out.push(u8::from(self.opk_id.is_some()));
        out.extend_from_slice(&self.opk_id.unwrap_or(0).to_be_bytes());
        out.extend_from_slice(self.ephemeral.as_bytes());
        out.extend_from_slice(self.kem_ciphertext.as_slice());
    }

    pub(crate) fn decode(r: &mut Reader<'_>) -> Result<Self, Error> {
        if r.u8()? != VERSION {
            return Err(Error::Malformed);
        }
        let spk_id = r.u32()?;
        let kem_id = r.u32()?;
        let has_opk = r.u8()?;
        let opk_raw = r.u32()?;
        let opk_id = match (has_opk, opk_raw) {
            (0, 0) => None,
            (1, id) => Some(id),
            _ => return Err(Error::Malformed), // one canonical encoding only
        };
        let ephemeral = X25519Public::from(r.array::<32>()?);
        let kem_ciphertext = Box::new(r.array::<{ mlkem1024::CIPHERTEXT_LEN }>()?);
        Ok(Self { spk_id, kem_id, opk_id, ephemeral, kem_ciphertext })
    }

    /// Identifies this first message for the replay cache.
    pub(crate) fn fingerprint(&self) -> [u8; 32] {
        let mut h = Sha256::new();
        h.update(b"undertone/v1/pqxdh/replay");
        h.update(self.ephemeral.as_bytes());
        h.update(self.kem_ciphertext.as_slice());
        h.finalize().into()
    }
}

/// Output of the handshake.
pub(crate) struct Established {
    pub(crate) sk: Zeroizing<[u8; 32]>,
    pub(crate) ad: Vec<u8>,
}

#[allow(clippy::too_many_arguments)]
fn transcript(
    initiator: &PublicIdentity,
    responder: &PublicIdentity,
    spk_id: u32,
    spk: &X25519Public,
    kem_id: u32,
    kem_pk: &[u8],
    opk: Option<(u32, &X25519Public)>,
    ephemeral: &X25519Public,
    kem_ct: &[u8],
) -> [u8; 64] {
    let mut h = Sha512::new();
    h.update(TRANSCRIPT_LABEL);
    h.update(initiator.to_bytes());
    h.update(responder.to_bytes());
    h.update(spk_id.to_be_bytes());
    h.update(spk.as_bytes());
    h.update(kem_id.to_be_bytes());
    h.update(kem_pk);
    match opk {
        Some((id, k)) => {
            h.update([1]);
            h.update(id.to_be_bytes());
            h.update(k.as_bytes());
        }
        None => h.update([0]),
    }
    h.update(ephemeral.as_bytes());
    h.update(kem_ct);
    h.finalize().into()
}

fn checked(dh: SharedSecret) -> Result<SharedSecret, Error> {
    if dh.was_contributory() { Ok(dh) } else { Err(Error::InvalidKey) }
}

fn derive(
    dhs: &[&SharedSecret],
    kem_ss: &[u8; 32],
    t: &[u8; 64],
    initiator: &PublicIdentity,
    responder: &PublicIdentity,
) -> Result<Established, Error> {
    let mut ikm = Zeroizing::new(Vec::with_capacity(32 * 6));
    ikm.extend_from_slice(&[0xFF; 32]);
    for dh in dhs {
        ikm.extend_from_slice(dh.as_bytes());
    }
    ikm.extend_from_slice(kem_ss);
    let mut sk = Zeroizing::new([0u8; 32]);
    Hkdf::<Sha512>::new(Some(t), &ikm)
        .expand(INFO, sk.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    let mut ad = Vec::with_capacity(AD_LABEL.len() + 2 * PublicIdentity::LEN + 64);
    ad.extend_from_slice(AD_LABEL);
    ad.extend_from_slice(&initiator.to_bytes());
    ad.extend_from_slice(&responder.to_bytes());
    ad.extend_from_slice(t);
    Ok(Established { sk, ad })
}

/// Initiator side. `bundle` has already been verified against the trusted contact.
pub(crate) fn initiate<R: CryptoRngCore + ?Sized>(
    rng: &mut R,
    me: &Account,
    bundle: &VerifiedBundle,
) -> Result<(Established, PreKeyHeader), Error> {
    let my_id = me.public_identity();
    if my_id.dh == bundle.identity.dh {
        return Err(Error::InvalidKey);
    }
    let ek = loop {
        let s = StaticSecret::random_from_rng(&mut *rng);
        if x25519_is_contributory(&X25519Public::from(&s)) {
            break s;
        }
    };
    let ek_pub = X25519Public::from(&ek);

    let dh1 = checked(me.dh_secret().diffie_hellman(&bundle.spk))?;
    let dh2 = checked(ek.diffie_hellman(&bundle.identity.dh))?;
    let dh3 = checked(ek.diffie_hellman(&bundle.spk))?;
    let dh4 = match &bundle.opk {
        Some((_, k)) => Some(checked(ek.diffie_hellman(k))?),
        None => None,
    };
    drop(ek);
    let (ct, ss) = bundle.kem.encapsulate(rng);

    let t = transcript(
        &my_id,
        &bundle.identity,
        bundle.spk_id,
        &bundle.spk,
        bundle.kem_id,
        bundle.kem.as_bytes(),
        bundle.opk.as_ref().map(|(i, k)| (*i, k)),
        &ek_pub,
        &ct,
    );
    let mut dhs = vec![&dh1, &dh2, &dh3];
    if let Some(d) = &dh4 {
        dhs.push(d);
    }
    let est = derive(&dhs, &ss, &t, &my_id, &bundle.identity)?;
    let header = PreKeyHeader {
        spk_id: bundle.spk_id,
        kem_id: bundle.kem_id,
        opk_id: bundle.opk.as_ref().map(|(i, _)| *i),
        ephemeral: ek_pub,
        kem_ciphertext: Box::new(ct),
    };
    Ok((est, header))
}

/// Responder side. `initiator` must be the sender authenticated by Sealed Sender.
pub(crate) fn respond(
    me: &Account,
    initiator: &PublicIdentity,
    header: &PreKeyHeader,
    spk: &SignedPreKey,
    kem: &KemPreKey,
    opk: Option<&OneTimePreKey>,
) -> Result<Established, Error> {
    let my_id = me.public_identity();
    if initiator.dh == my_id.dh || !x25519_is_contributory(&header.ephemeral) {
        return Err(Error::InvalidKey);
    }
    if spk.id() != header.spk_id || kem.id() != header.kem_id || opk.map(OneTimePreKey::id) != header.opk_id {
        return Err(Error::UnknownPreKey);
    }
    let dh1 = checked(spk.secret().diffie_hellman(&initiator.dh))?;
    let dh2 = checked(me.dh_secret().diffie_hellman(&header.ephemeral))?;
    let dh3 = checked(spk.secret().diffie_hellman(&header.ephemeral))?;
    let dh4 = match opk {
        Some(o) => Some(checked(o.secret().diffie_hellman(&header.ephemeral))?),
        None => None,
    };
    let ss = kem.pair().decapsulate(header.kem_ciphertext.as_slice())?;
    let spk_pub = X25519Public::from(spk.secret());
    let opk_pub = opk.map(|o| (o.id(), X25519Public::from(o.secret())));
    let t = transcript(
        initiator,
        &my_id,
        spk.id(),
        &spk_pub,
        kem.id(),
        kem.pair().public_bytes(),
        opk_pub.as_ref().map(|(i, k)| (*i, k)),
        &header.ephemeral,
        header.kem_ciphertext.as_slice(),
    );
    let mut dhs = vec![&dh1, &dh2, &dh3];
    if let Some(d) = &dh4 {
        dhs.push(d);
    }
    derive(&dhs, &ss, &t, initiator, &my_id)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use crate::prekeys::PreKeyBundle;
    use rand_core::OsRng;

    struct Bob {
        acct: Account,
        spk: SignedPreKey,
        kem: KemPreKey,
        opk: OneTimePreKey,
    }

    fn bob() -> Bob {
        let acct = Account::generate_offline();
        let spk = SignedPreKey::generate(&mut OsRng, &acct, 10);
        let kem = KemPreKey::generate(&mut OsRng, &acct, 20, false);
        let opk = OneTimePreKey::generate(&mut OsRng, 30);
        Bob { acct, spk, kem, opk }
    }

    fn bundle(b: &Bob, with_opk: bool) -> VerifiedBundle {
        PreKeyBundle {
            identity: b.acct.public_identity(),
            signed_prekey: b.spk.public(),
            kem_prekey: b.kem.public(),
            one_time_prekey: with_opk.then(|| b.opk.public()),
        }
        .verify(&b.acct.public_identity())
        .unwrap()
    }

    #[test]
    fn both_sides_agree_with_and_without_one_time_prekey() {
        let alice = Account::generate_offline();
        let b = bob();
        for with_opk in [true, false] {
            let (ea, h) = initiate(&mut OsRng, &alice, &bundle(&b, with_opk)).unwrap();
            let eb = respond(&b.acct, &alice.public_identity(), &h, &b.spk, &b.kem, with_opk.then_some(&b.opk)).unwrap();
            assert_eq!(*ea.sk, *eb.sk);
            assert_eq!(ea.ad, eb.ad);
        }
    }

    #[test]
    fn wrong_claimed_initiator_derives_a_different_key() {
        let alice = Account::generate_offline();
        let mallory = Account::generate_offline();
        let b = bob();
        let (ea, h) = initiate(&mut OsRng, &alice, &bundle(&b, true)).unwrap();
        let eb = respond(&b.acct, &mallory.public_identity(), &h, &b.spk, &b.kem, Some(&b.opk)).unwrap();
        assert_ne!(*ea.sk, *eb.sk);
    }

    #[test]
    fn tampered_kem_ciphertext_or_ephemeral_changes_the_key() {
        let alice = Account::generate_offline();
        let b = bob();
        let (ea, h) = initiate(&mut OsRng, &alice, &bundle(&b, true)).unwrap();
        let mut h2 = h.clone();
        h2.kem_ciphertext[0] ^= 1;
        let eb = respond(&b.acct, &alice.public_identity(), &h2, &b.spk, &b.kem, Some(&b.opk)).unwrap();
        assert_ne!(*ea.sk, *eb.sk);
        let mut h3 = h;
        h3.ephemeral = X25519Public::from([0u8; 32]);
        assert!(respond(&b.acct, &alice.public_identity(), &h3, &b.spk, &b.kem, Some(&b.opk)).is_err());
    }

    #[test]
    fn header_encoding_is_canonical() {
        let alice = Account::generate_offline();
        let b = bob();
        let (_, h) = initiate(&mut OsRng, &alice, &bundle(&b, false)).unwrap();
        let mut buf = Vec::new();
        h.encode(&mut buf);
        assert_eq!(buf.len(), PREKEY_HEADER_LEN);
        let mut r = Reader::new(&buf);
        assert_eq!(PreKeyHeader::decode(&mut r).unwrap(), h);
        r.finish().unwrap();
        // "no OPK" with a non-zero id is a second encoding of the same header: refuse.
        let mut bad = buf.clone();
        bad[13] = 7;
        assert!(PreKeyHeader::decode(&mut Reader::new(&bad)).is_err());
    }
}
