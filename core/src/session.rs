//! End-to-end sessions: PQXDH to start, the Double Ratchet for every message.
//!
//! Wire format (this is the *content* of a Sealed Sender envelope):
//! ```text
//! 0x01 ‖ PreKeyHeader (1,614 B) ‖ ratchet message   until the responder has replied
//! 0x02 ‖ ratchet message                            afterwards
//! ratchet message = header (41 B) ‖ ciphertext ‖ tag (16 B)
//! ```
//! Everything fits in one envelope: [`MAX_FIRST_PLAINTEXT`] bytes while the
//! prekey header is attached, [`MAX_PLAINTEXT`] after. Longer content is split by
//! the caller. Every envelope is the same size whatever is inside.
//!
//! ## How the app uses this
//! 1. Alice: `Session::initiate(contact, bundle)` then `encrypt` → seal → send.
//! 2. Bob opens the envelope (Sealed Sender gives him the authenticated `sender`).
//!    * If he has a session with that sender: `session.decrypt(..)`.
//!    * Otherwise, if it's a first message: `Session::accept(..)`.
//! 3. Alice drops the prekey header automatically once she decrypts Bob's reply.

use rand_core::CryptoRngCore;
use zeroize::Zeroizing;

use crate::account::{Account, PublicIdentity};
use crate::codec::Reader;
use crate::pqxdh::{self, PREKEY_HEADER_LEN, PreKeyHeader};
use crate::prekeys::{OneTimePreKey, PreKeyBundle, PreKeyStore};
use crate::ratchet::{self, Ratchet};
use crate::sealed_sender::MAX_CONTENT_LEN;
use crate::Error;

const TYPE_PREKEY: u8 = 0x01;
const TYPE_MESSAGE: u8 = 0x02;
const SESSION_MAGIC: &[u8; 4] = b"UTS\x01";

/// Largest plaintext in a message that carries the prekey header.
pub const MAX_FIRST_PLAINTEXT: usize = MAX_CONTENT_LEN - 1 - PREKEY_HEADER_LEN - ratchet::OVERHEAD;
/// Largest plaintext in a message without post-quantum ratchet data.
pub const MAX_PLAINTEXT: usize = MAX_CONTENT_LEN - 1 - ratchet::OVERHEAD;
/// Largest plaintext in a message that carries an ML-KEM ciphertext.
pub const MAX_PLAINTEXT_WITH_PQ_CIPHERTEXT: usize = MAX_PLAINTEXT - ratchet::PQ_CIPHERTEXT_EXTRA;
/// Largest plaintext in a message that carries an ML-KEM public key. Messages on
/// a chain like this are the smallest, so callers that split long text can plan
/// with this value.
pub const MAX_PLAINTEXT_WITH_PQ_KEY: usize = MAX_PLAINTEXT - ratchet::PQ_KEY_EXTRA;

/// An end-to-end encrypted session with one contact.
pub struct Session {
    peer: PublicIdentity,
    ratchet: Ratchet,
    /// Initiator only: attached to messages until the first reply.
    pending: Option<PreKeyHeader>,
    /// Responder only: the initiator's ephemeral key, so repeated first messages
    /// (Alice sending again before Bob replies) go to this session.
    initiator_ephemeral: Option<[u8; 32]>,
}

impl core::fmt::Debug for Session {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("Session(<secret>)")
    }
}

impl Session {
    /// Starts a session with `contact`, a trusted identity from the contact list
    /// (verified by safety number), using a prekey bundle fetched from the server.
    pub fn initiate<R: CryptoRngCore + ?Sized>(
        rng: &mut R,
        me: &Account,
        contact: &PublicIdentity,
        bundle: &PreKeyBundle,
    ) -> Result<Self, Error> {
        let verified = bundle.verify(contact)?;
        let (est, header) = pqxdh::initiate(rng, me, &verified)?;
        let ratchet = Ratchet::init_initiator(rng, &est.sk, verified.spk, est.ad)?;
        Ok(Self { peer: contact.clone(), ratchet, pending: Some(header), initiator_ephemeral: None })
    }

    /// Accepts a first message from `sender`, the identity Sealed Sender
    /// authenticated. Returns the new session and the decrypted first message.
    ///
    /// One-time prekeys are deleted, and the message recorded for replay
    /// protection, only after the message has decrypted.
    pub fn accept<R: CryptoRngCore + ?Sized, S: PreKeyStore + ?Sized>(
        rng: &mut R,
        me: &Account,
        store: &mut S,
        sender: &PublicIdentity,
        wire: &[u8],
    ) -> Result<(Self, Zeroizing<Vec<u8>>), Error> {
        let mut r = Reader::new(wire);
        if r.u8()? != TYPE_PREKEY {
            return Err(Error::Malformed);
        }
        let header = PreKeyHeader::decode(&mut r)?;
        let message = r.rest();
        let fingerprint = header.fingerprint();
        if store.has_seen_initial_message(header.spk_id, &fingerprint)? {
            return Err(Error::Replay);
        }
        let spk = store.signed_prekey(header.spk_id)?.ok_or(Error::UnknownPreKey)?;
        let kem = store.kem_prekey(header.kem_id)?.ok_or(Error::UnknownPreKey)?;
        let opk = match header.opk_id {
            Some(id) => Some(store.one_time_prekey(id)?.ok_or(Error::UnknownPreKey)?),
            None => None,
        };
        let est = pqxdh::respond(me, sender, &header, &spk, &kem, opk.as_ref())?;
        let mut ratchet = Ratchet::init_responder(&est.sk, spk.secret().clone(), est.ad)?;
        let plaintext = ratchet.decrypt(rng, message)?;

        // Authenticated: now commit, atomically.
        store.commit_first_message(
            header.spk_id,
            fingerprint,
            opk.as_ref().map(OneTimePreKey::id),
            (!kem.is_last_resort()).then(|| kem.id()),
        )?;
        let session = Self {
            peer: sender.clone(),
            ratchet,
            pending: None,
            initiator_ephemeral: Some(*header.ephemeral.as_bytes()),
        };
        Ok((session, plaintext))
    }

    /// The contact on the other end.
    pub fn peer(&self) -> &PublicIdentity {
        &self.peer
    }

    /// True for an initiator session the peer hasn't answered yet (still sending
    /// the PQXDH header). Used to settle two people starting sessions at once.
    pub fn is_awaiting_reply(&self) -> bool {
        self.pending.is_some()
    }

    /// Largest plaintext the next [`Session::encrypt`] accepts.
    pub fn max_plaintext(&self) -> usize {
        if self.pending.is_some() {
            MAX_FIRST_PLAINTEXT
        } else {
            MAX_CONTENT_LEN - 1 - self.ratchet.next_overhead()
        }
    }

    /// Encrypts a message for the peer. Pass the result to `sealed_sender::seal`.
    pub fn encrypt(&mut self, plaintext: &[u8]) -> Result<Vec<u8>, Error> {
        let max = self.max_plaintext();
        if plaintext.len() > max {
            return Err(Error::ContentTooLarge { max });
        }
        if self.pending.is_some() && self.ratchet.next_overhead() != ratchet::OVERHEAD {
            // Can't happen: PQ data only starts after the first reply, which also
            // clears `pending`. Checked anyway so a message can never overflow.
            return Err(Error::Malformed);
        }
        let msg = self.ratchet.encrypt(plaintext)?;
        let mut out = Vec::with_capacity(1 + PREKEY_HEADER_LEN + msg.len());
        match &self.pending {
            Some(h) => {
                out.push(TYPE_PREKEY);
                h.encode(&mut out);
            }
            None => out.push(TYPE_MESSAGE),
        }
        out.extend_from_slice(&msg);
        Ok(out)
    }

    /// Decrypts a message from the peer. `sender` is the identity Sealed Sender
    /// authenticated and must be this session's peer. On error nothing changes.
    pub fn decrypt<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        sender: &PublicIdentity,
        wire: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, Error> {
        if sender != &self.peer {
            return Err(Error::IdentityMismatch);
        }
        let mut r = Reader::new(wire);
        let message = match r.u8()? {
            TYPE_MESSAGE => r.rest(),
            TYPE_PREKEY => {
                let h = PreKeyHeader::decode(&mut r)?;
                if self.initiator_ephemeral != Some(*h.ephemeral.as_bytes()) {
                    return Err(Error::Decrypt); // a different session: use `accept`
                }
                r.rest()
            }
            _ => return Err(Error::Malformed),
        };
        let pt = self.ratchet.decrypt(rng, message)?;
        // Hearing back proves the responder has the session: stop sending the header.
        self.pending = None;
        Ok(pt)
    }

    /// Whether a wire message is a first (prekey) message, for routing.
    pub fn is_first_message(wire: &[u8]) -> bool {
        wire.first() == Some(&TYPE_PREKEY)
    }

    #[cfg(test)]
    pub(crate) fn secrets_for_tests(&self) -> Vec<[u8; 32]> {
        self.ratchet.secrets_for_tests()
    }
    #[cfg(test)]
    pub(crate) fn has_waiting_kem_key_for_tests(&self) -> bool {
        self.ratchet.has_waiting_kem_key_for_tests()
    }

    /* ------------------------- persistence ------------------------- */

    /// Serializes the session for the encrypted database. Wiped on drop.
    pub fn to_bytes(&self) -> Result<Zeroizing<Vec<u8>>, Error> {
        let mut out = Zeroizing::new(Vec::new());
        out.extend_from_slice(SESSION_MAGIC);
        out.extend_from_slice(&self.peer.to_bytes());
        match &self.pending {
            Some(h) => {
                out.push(1);
                h.encode(&mut out);
            }
            None => out.push(0),
        }
        match &self.initiator_ephemeral {
            Some(e) => {
                out.push(1);
                out.extend_from_slice(e);
            }
            None => out.push(0),
        }
        out.extend_from_slice(&self.ratchet.to_bytes()?);
        Ok(out)
    }

    /// Restores a session from [`Session::to_bytes`].
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, Error> {
        let mut r = Reader::new(bytes);
        if &r.array::<4>()? != SESSION_MAGIC {
            return Err(Error::Malformed);
        }
        let peer = PublicIdentity::from_bytes(r.take(PublicIdentity::LEN)?)?;
        let pending = match r.u8()? {
            0 => None,
            1 => Some(PreKeyHeader::decode(&mut r)?),
            _ => return Err(Error::Malformed),
        };
        let initiator_ephemeral = match r.u8()? {
            0 => None,
            1 => Some(r.array::<32>()?),
            _ => return Err(Error::Malformed),
        };
        if pending.is_some() && initiator_ephemeral.is_some() {
            return Err(Error::Malformed); // a session is initiator or responder, not both
        }
        let ratchet = Ratchet::from_reader(&mut r)?;
        r.finish()?;
        Ok(Self { peer, ratchet, pending, initiator_ephemeral })
    }
}

// Keep the size budget honest at compile time.
const _: () = assert!(
    MAX_FIRST_PLAINTEXT == 374
        && MAX_PLAINTEXT == 1988
        && MAX_PLAINTEXT_WITH_PQ_CIPHERTEXT == 896
        && MAX_PLAINTEXT_WITH_PQ_KEY == 800
);

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use crate::prekeys::{KemPreKey, MemoryPreKeyStore, SignedPreKey};
    use crate::sealed_sender::{VerifiedRecipient, open, seal};
    use rand_core::OsRng;

    struct Peer {
        acct: Account,
        store: MemoryPreKeyStore,
    }

    /// Bob publishes: SPK 1, one-time KEM 100, last-resort KEM 999, OPKs 1000..
    fn bob(n_opk: u32, n_kem: u32) -> Peer {
        let acct = Account::generate_offline();
        let mut store = MemoryPreKeyStore::new();
        store.add_signed_prekey(SignedPreKey::generate(&mut OsRng, &acct, 1));
        store.add_kem_prekey(KemPreKey::generate(&mut OsRng, &acct, 999, true));
        for i in 0..n_kem {
            store.add_kem_prekey(KemPreKey::generate(&mut OsRng, &acct, 100 + i, false));
        }
        for i in 0..n_opk {
            store.add_one_time_prekey(OneTimePreKey::generate(&mut OsRng, 1000 + i));
        }
        Peer { acct, store }
    }

    /// What the server would hand out: next unused one-time keys, else last resort.
    fn bundle_from(p: &Peer, opk: Option<u32>, kem: u32) -> PreKeyBundle {
        PreKeyBundle {
            identity: p.acct.public_identity(),
            signed_prekey: p.store.signed_prekey(1).unwrap().unwrap().public(),
            kem_prekey: p.store.kem_prekey(kem).unwrap().unwrap().public(),
            one_time_prekey: opk.map(|i| p.store.one_time_prekey(i).unwrap().unwrap().public()),
        }
    }

    #[test]
    fn full_flow_through_sealed_sender() {
        let alice = Account::generate_offline();
        let mut b = bob(1, 1);
        let bob_id = b.acct.public_identity();
        let mut sa = Session::initiate(&mut OsRng, &alice, &bob_id, &bundle_from(&b, Some(1000), 100)).unwrap();

        // Alice → Bob, sealed.
        let to_bob = VerifiedRecipient::new(&bob_id, &b.acct.signed_kem_public_key()).unwrap();
        let env = seal(&alice, &to_bob, &sa.encrypt(b"hello bob").unwrap()).unwrap();
        let opened = open(&b.acct, &env).unwrap();
        assert!(Session::is_first_message(&opened.content));
        let (mut sb, pt) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &opened.sender, &opened.content).unwrap();
        assert_eq!(pt.as_slice(), b"hello bob");
        assert_eq!(b.store.one_time_prekeys_left(), (0, 0), "one-time keys consumed");
        assert!(b.store.kem_prekey(999).unwrap().is_some(), "last resort kept");

        // Bob → Alice.
        let to_alice = VerifiedRecipient::new(&alice.public_identity(), &alice.signed_kem_public_key()).unwrap();
        let env = seal(&b.acct, &to_alice, &sb.encrypt(b"hi alice").unwrap()).unwrap();
        let opened = open(&alice, &env).unwrap();
        assert_eq!(sa.decrypt(&mut OsRng, &opened.sender, &opened.content).unwrap().as_slice(), b"hi alice");
        // Prekey header dropped after the reply; this chain now carries the
        // ML-KEM ciphertext to Bob's advertised key instead.
        assert_eq!(sa.max_plaintext(), MAX_PLAINTEXT_WITH_PQ_CIPHERTEXT);
        let w = sa.encrypt(b"x").unwrap();
        assert!(!Session::is_first_message(&w));
        assert_eq!(sb.decrypt(&mut OsRng, &alice.public_identity(), &w).unwrap().as_slice(), b"x");
    }

    #[test]
    fn several_messages_before_the_first_reply() {
        let alice = Account::generate_offline();
        let mut b = bob(1, 1);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, Some(1000), 100)).unwrap();
        let w1 = sa.encrypt(b"one").unwrap();
        let w2 = sa.encrypt(b"two").unwrap();
        let w3 = sa.encrypt(b"three").unwrap();
        assert!(Session::is_first_message(&w2));
        // Delivered out of order: w2 arrives first and creates the session.
        let (mut sb, p2) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w2).unwrap();
        assert_eq!(p2.as_slice(), b"two");
        // The others belong to that session; `accept` refuses them as replays.
        assert_eq!(Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w3).unwrap_err(), Error::Replay);
        assert_eq!(sb.decrypt(&mut OsRng, &alice.public_identity(), &w3).unwrap().as_slice(), b"three");
        assert_eq!(sb.decrypt(&mut OsRng, &alice.public_identity(), &w1).unwrap().as_slice(), b"one");
    }

    #[test]
    fn first_message_replay_is_rejected_even_with_last_resort_keys() {
        // No one-time keys left at all: the case where PQXDH itself can't stop replays.
        let alice = Account::generate_offline();
        let mut b = bob(0, 0);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, None, 999)).unwrap();
        let w = sa.encrypt(b"once").unwrap();
        Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w).unwrap();
        assert_eq!(Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w).unwrap_err(), Error::Replay);
    }

    #[test]
    fn forged_first_message_does_not_burn_one_time_keys() {
        let alice = Account::generate_offline();
        let mallory = Account::generate_offline();
        let mut b = bob(1, 1);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, Some(1000), 100)).unwrap();
        let w = sa.encrypt(b"real").unwrap();
        // Wrong sender claimed, or the ratchet part corrupted: both fail...
        assert!(Session::accept(&mut OsRng, &b.acct, &mut b.store, &mallory.public_identity(), &w).is_err());
        let mut bad = w.clone();
        let last = bad.len() - 1;
        bad[last] ^= 1;
        assert!(Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &bad).is_err());
        // ...and leave Bob's keys and replay cache untouched, so the real one works.
        assert_eq!(b.store.one_time_prekeys_left(), (1, 1));
        let (_, pt) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w).unwrap();
        assert_eq!(pt.as_slice(), b"real");
    }

    #[test]
    fn used_one_time_prekey_cannot_be_used_again() {
        let alice = Account::generate_offline();
        let carol = Account::generate_offline();
        let mut b = bob(1, 1);
        let bundle = bundle_from(&b, Some(1000), 100);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle).unwrap();
        let mut sc = Session::initiate(&mut OsRng, &carol, &b.acct.public_identity(), &bundle).unwrap();
        Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &sa.encrypt(b"a").unwrap()).unwrap();
        // A server that hands the same bundle out twice: the second use fails safely.
        assert_eq!(
            Session::accept(&mut OsRng, &b.acct, &mut b.store, &carol.public_identity(), &sc.encrypt(b"c").unwrap()).unwrap_err(),
            Error::UnknownPreKey
        );
    }

    #[test]
    fn bundle_for_the_wrong_contact_is_refused() {
        let alice = Account::generate_offline();
        let b = bob(1, 1);
        let mallory = bob(1, 1);
        assert_eq!(
            Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&mallory, Some(1000), 100)).unwrap_err(),
            Error::IdentityMismatch
        );
    }

    #[test]
    fn message_from_someone_else_is_refused() {
        let alice = Account::generate_offline();
        let mallory = Account::generate_offline();
        let mut b = bob(1, 1);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, Some(1000), 100)).unwrap();
        let (mut sb, _) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &sa.encrypt(b"1").unwrap()).unwrap();
        let w = sa.encrypt(b"2").unwrap();
        assert_eq!(sb.decrypt(&mut OsRng, &mallory.public_identity(), &w).unwrap_err(), Error::IdentityMismatch);
        assert!(sb.decrypt(&mut OsRng, &alice.public_identity(), &w).is_ok());
    }

    #[test]
    fn size_limits_match_one_envelope() {
        let alice = Account::generate_offline();
        let mut b = bob(1, 1);
        let mut sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, Some(1000), 100)).unwrap();
        let w = sa.encrypt(&vec![7u8; MAX_FIRST_PLAINTEXT]).unwrap();
        assert_eq!(w.len(), MAX_CONTENT_LEN);
        assert!(matches!(sa.encrypt(&vec![0u8; MAX_FIRST_PLAINTEXT + 1]), Err(Error::ContentTooLarge { .. })));
        let (mut sb, _) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w).unwrap();
        let mut seen = std::collections::BTreeSet::new();
        // Many round trips at the exact maximum: every kind of message must fill
        // the envelope exactly, and one byte more must be refused.
        fn send_max(from: &mut Session, to: &mut Session, sender: &PublicIdentity, seen: &mut std::collections::BTreeSet<usize>) {
            let max = from.max_plaintext();
            seen.insert(max);
            assert!(matches!(from.encrypt(&vec![0u8; max + 1]), Err(Error::ContentTooLarge { .. })));
            let wire = from.encrypt(&vec![1u8; max]).unwrap();
            assert_eq!(wire.len(), MAX_CONTENT_LEN, "max {max}");
            to.decrypt(&mut OsRng, sender, &wire).unwrap();
        }
        let (alice_id, bob_id) = (alice.public_identity(), b.acct.public_identity());
        for _ in 0..6 {
            send_max(&mut sb, &mut sa, &bob_id, &mut seen);
            send_max(&mut sa, &mut sb, &alice_id, &mut seen);
        }
        assert!(seen.contains(&MAX_PLAINTEXT_WITH_PQ_KEY) && seen.contains(&MAX_PLAINTEXT_WITH_PQ_CIPHERTEXT), "{seen:?}");
    }

    #[test]
    fn sessions_survive_save_and_restore() {
        let alice = Account::generate_offline();
        let mut b = bob(1, 1);
        let sa = Session::initiate(&mut OsRng, &alice, &b.acct.public_identity(), &bundle_from(&b, Some(1000), 100)).unwrap();
        let mut sa = Session::from_bytes(&sa.to_bytes().unwrap()).unwrap();
        let w = sa.encrypt(b"after restore").unwrap();
        let (sb, _) = Session::accept(&mut OsRng, &b.acct, &mut b.store, &alice.public_identity(), &w).unwrap();
        let mut sb = Session::from_bytes(&sb.to_bytes().unwrap()).unwrap();
        let r = sb.encrypt(b"reply").unwrap();
        assert_eq!(sa.decrypt(&mut OsRng, &b.acct.public_identity(), &r).unwrap().as_slice(), b"reply");
        let mut bytes = sb.to_bytes().unwrap().to_vec();
        bytes.push(0);
        assert!(Session::from_bytes(&bytes).is_err());
    }
}
