//! The in-memory store: who owns which mailbox, and the envelopes waiting in it.
//!
//! Holds **no times and no addresses**: an envelope is a 3,273-byte heap buffer
//! and nothing else. No arrival time, no sender, no counter that orders mailboxes
//! against each other. Envelopes leave only by delivery, by the per-mailbox and
//! global caps, or by the process ending, and every exit path wipes the buffer
//! (`SecretBox` zeroizes on drop). A restart erases everything: there is no
//! other expiry.

use std::collections::{HashMap, VecDeque};
use std::sync::{Mutex, MutexGuard, PoisonError};

use undertone_core::account::{AccountNumber, PublicIdentity, SignedKemPublicKey};
use undertone_core::prekeys::{KemPreKeyPublic, OneTimePreKeyPublic, PreKeyBundle, SignedPreKeyPublic};
use undertone_transport::cell::{DirectoryBundle, RelayStats, Upload};
use undertone_core::sealed_sender::ENVELOPE_LEN;
use undertone_core::secret::SecretBox;

/// One stored envelope: a single heap buffer, zeroized on drop.
pub type Envelope = SecretBox<ENVELOPE_LEN>;

/// Memory bounds. When a bound is hit, the new item is refused and wiped.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    /// Registered mailboxes (72 bytes each).
    pub max_accounts: usize,
    /// Envelopes waiting in one mailbox.
    pub max_per_mailbox: usize,
    /// Envelopes waiting in total (3.3 KB each).
    pub max_total: usize,
    /// Accounts with a directory entry (up to ≈ 21 KB each when full).
    pub max_directory_entries: usize,
    /// One-time X25519 prekeys held per account (36 B each).
    pub max_one_time_prekeys: usize,
    /// One-time ML-KEM prekeys held per account (1.6 KB each).
    pub max_one_time_kem_prekeys: usize,
}

impl Default for Limits {
    fn default() -> Self {
        // ≈ 72 MB of registrations + ≈ 650 MB of envelopes + ≈ 2.1 GB of
        // directory entries, at the caps.
        Self {
            max_accounts: 1_000_000,
            max_per_mailbox: 1024,
            max_total: 200_000,
            max_directory_entries: 100_000,
            max_one_time_prekeys: 64,
            max_one_time_kem_prekeys: 10,
        }
    }
}

#[derive(Default)]
struct Inner {
    registry: HashMap<AccountNumber, PublicIdentity>,
    boxes: HashMap<AccountNumber, VecDeque<Envelope>>,
    total: usize,
    directory: HashMap<AccountNumber, DirEntry>,
}

/// Someone's published public keys. Public data, but RAM-only like the rest:
/// a restart empties the directory and clients publish again on reconnect.
#[derive(Default)]
struct DirEntry {
    sealed_sender_key: Option<SignedKemPublicKey>,
    signed_prekey: Option<SignedPreKeyPublic>,
    last_resort: Option<KemPreKeyPublic>,
    one_time: VecDeque<OneTimePreKeyPublic>,
    one_time_kem: VecDeque<KemPreKeyPublic>,
}

impl DirEntry {
    fn complete(&self) -> bool {
        self.sealed_sender_key.is_some() && self.signed_prekey.is_some() && self.last_resort.is_some()
    }
}

/// Directory counts for the owner (see [`Store::directory_status`]).
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub struct DirectoryStatus {
    /// Sealed Sender key, signed prekey and last-resort key are all present.
    pub has_entry: bool,
    /// One-time X25519 prekeys left.
    pub one_time_prekeys: u16,
    /// One-time ML-KEM prekeys left.
    pub one_time_kem_prekeys: u16,
}

/// Outcome of a registration attempt.
#[derive(Debug, PartialEq, Eq)]
pub enum Registered {
    /// New, or the same identity again (idempotent).
    Ok,
    /// The account number belongs to a different identity.
    Conflict,
    /// The server is full.
    Full,
}

/// The whole server state.
pub struct Store {
    inner: Mutex<Inner>,
    limits: Limits,
    /// Recent owner-request nonces, so a captured request can't be replayed.
    owner_nonces: Mutex<VecDeque<[u8; 32]>>,
}

const OWNER_NONCES_KEPT: usize = 1024;

impl Store {
    /// Empty store.
    pub fn new(limits: Limits) -> Self {
        Self { inner: Mutex::new(Inner::default()), limits, owner_nonces: Mutex::new(VecDeque::new()) }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Claims a mailbox for an identity. The caller has verified the signature.
    pub fn register(&self, identity: PublicIdentity) -> Registered {
        let mut g = self.lock();
        match g.registry.get(&identity.account) {
            Some(existing) if *existing == identity => Registered::Ok,
            Some(_) => Registered::Conflict,
            None if g.registry.len() >= self.limits.max_accounts => Registered::Full,
            None => {
                g.registry.insert(identity.account, identity);
                Registered::Ok
            }
        }
    }

    /// The identity that owns a mailbox.
    pub fn identity(&self, mailbox: AccountNumber) -> Option<PublicIdentity> {
        self.lock().registry.get(&mailbox).cloned()
    }

    /// Stores an envelope. Returns false if refused (unknown mailbox or a cap);
    /// the envelope is then dropped, which wipes it.
    pub fn put(&self, mailbox: AccountNumber, envelope: Envelope) -> bool {
        let mut g = self.lock();
        if !g.registry.contains_key(&mailbox) || g.total >= self.limits.max_total {
            return false;
        }
        let max = self.limits.max_per_mailbox;
        let q = g.boxes.entry(mailbox).or_default();
        if q.len() >= max {
            return false;
        }
        q.push_back(envelope);
        g.total += 1;
        true
    }

    /// Removes up to `n` envelopes for delivery (oldest first).
    pub fn take(&self, mailbox: AccountNumber, n: usize) -> Vec<Envelope> {
        let mut g = self.lock();
        let Some(q) = g.boxes.get_mut(&mailbox) else { return Vec::new() };
        let k = n.min(q.len());
        let out: Vec<Envelope> = q.drain(..k).collect();
        if q.is_empty() {
            g.boxes.remove(&mailbox);
        }
        g.total -= out.len();
        out
    }

    /// Puts envelopes back at the front after a failed delivery, so nothing is lost.
    pub fn put_back(&self, mailbox: AccountNumber, envelopes: Vec<Envelope>) {
        let mut g = self.lock();
        let n = envelopes.len();
        let q = g.boxes.entry(mailbox).or_default();
        for e in envelopes.into_iter().rev() {
            q.push_front(e);
        }
        g.total += n;
    }

    /// Applies an upload. The caller has verified the owner's signature.
    /// Returns false if refused (unregistered, a cap, or a key whose embedded
    /// identity doesn't belong to this mailbox).
    pub fn publish(&self, mailbox: AccountNumber, upload: Upload) -> bool {
        let mut g = self.lock();
        if !g.registry.contains_key(&mailbox) {
            return false;
        }
        if !g.directory.contains_key(&mailbox) && g.directory.len() >= self.limits.max_directory_entries {
            return false;
        }
        let e = g.directory.entry(mailbox).or_default();
        match upload {
            Upload::SealedSenderKey(k) => e.sealed_sender_key = Some(k),
            Upload::SignedPreKey(k) => e.signed_prekey = Some(k),
            Upload::LastResortKemPreKey(k) => e.last_resort = Some(k),
            Upload::OneTimePreKeys(ks) => {
                let room = self.limits.max_one_time_prekeys.saturating_sub(e.one_time.len());
                e.one_time.extend(ks.into_iter().take(room));
            }
            Upload::OneTimeKemPreKeys(ks) => {
                let room = self.limits.max_one_time_kem_prekeys.saturating_sub(e.one_time_kem.len());
                e.one_time_kem.extend(ks.into_iter().take(room));
            }
        }
        true
    }

    /// Hands out a bundle: each one-time key goes to exactly one requester and is
    /// then forgotten; when they run out, the last-resort ML-KEM key is used and
    /// the X25519 one-time key is left out. `None` unless the entry is complete.
    pub fn bundle(&self, mailbox: AccountNumber) -> Option<DirectoryBundle> {
        let mut g = self.lock();
        let identity = g.registry.get(&mailbox)?.clone();
        let e = g.directory.get_mut(&mailbox)?;
        if !e.complete() {
            return None;
        }
        let kem_prekey = match e.one_time_kem.pop_front() {
            Some(k) => k,
            None => e.last_resort.clone()?,
        };
        Some(DirectoryBundle {
            sealed_sender_key: e.sealed_sender_key.clone()?,
            bundle: PreKeyBundle { identity, signed_prekey: e.signed_prekey.clone()?, kem_prekey, one_time_prekey: e.one_time.pop_front() },
        })
    }

    /// What the owner has left in the directory.
    pub fn directory_status(&self, mailbox: AccountNumber) -> DirectoryStatus {
        let g = self.lock();
        let count = |n: usize| u16::try_from(n).unwrap_or(u16::MAX);
        g.directory.get(&mailbox).map_or(
            DirectoryStatus { has_entry: false, one_time_prekeys: 0, one_time_kem_prekeys: 0 },
            |e| DirectoryStatus {
                has_entry: e.complete(),
                one_time_prekeys: count(e.one_time.len()),
                one_time_kem_prekeys: count(e.one_time_kem.len()),
            },
        )
    }

    /// Totals for the relay owner. Counts only, never per account.
    pub fn relay_stats(&self) -> RelayStats {
        let g = self.lock();
        let n = |x: usize| u32::try_from(x).unwrap_or(u32::MAX);
        RelayStats {
            accounts: n(g.registry.len()),
            messages_waiting: n(g.total),
            directory_entries: n(g.directory.len()),
            ..RelayStats::default()
        }
    }

    /// Erases every waiting envelope (each buffer is zeroized as it's dropped).
    /// Registrations and published keys stay, so everyone keeps working.
    /// Returns how many were erased.
    pub fn erase_waiting(&self) -> u32 {
        let mut g = self.lock();
        let erased = g.total;
        g.boxes.clear();
        g.total = 0;
        u32::try_from(erased).unwrap_or(u32::MAX)
    }

    /// Records an owner-request nonce. False if it was seen before (a replay).
    pub fn fresh_owner_nonce(&self, nonce: [u8; 32]) -> bool {
        let mut seen = self.owner_nonces.lock().unwrap_or_else(PoisonError::into_inner);
        if seen.contains(&nonce) {
            return false;
        }
        if seen.len() >= OWNER_NONCES_KEPT {
            seen.pop_front();
        }
        seen.push_back(nonce);
        true
    }

    /// Envelopes waiting for one mailbox.
    pub fn queued(&self, mailbox: AccountNumber) -> usize {
        self.lock().boxes.get(&mailbox).map_or(0, VecDeque::len)
    }

    /// Envelopes waiting in total.
    pub fn total(&self) -> usize {
        self.lock().total
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic)]
mod tests {
    use super::*;
    use undertone_core::account::Account;

    fn env(b: u8) -> Envelope {
        Envelope::from_slice(&[b; ENVELOPE_LEN]).unwrap()
    }

    #[test]
    fn registration_is_idempotent_and_first_come() {
        let s = Store::new(Limits::default());
        let a = Account::generate_offline().public_identity();
        assert_eq!(s.register(a.clone()), Registered::Ok);
        assert_eq!(s.register(a.clone()), Registered::Ok);
        // Same account number, different keys: refused.
        let other = PublicIdentity { account: a.account, ..Account::generate_offline().public_identity() };
        assert_eq!(s.register(other), Registered::Conflict);
        assert!(s.identity(a.account).unwrap() == a);
    }

    #[test]
    fn put_take_and_put_back_keep_order() {
        let s = Store::new(Limits::default());
        let a = Account::generate_offline().public_identity();
        s.register(a.clone());
        for i in 0..5 {
            assert!(s.put(a.account, env(i)));
        }
        let first = s.take(a.account, 2);
        assert_eq!((first[0][0], first[1][0]), (0, 1));
        assert_eq!((s.queued(a.account), s.total()), (3, 3));
        s.put_back(a.account, first);
        let all = s.take(a.account, 10);
        assert_eq!(all.iter().map(|e| e[0]).collect::<Vec<_>>(), vec![0, 1, 2, 3, 4]);
        assert_eq!(s.total(), 0);
    }

    #[test]
    fn unknown_mailboxes_and_caps_refuse() {
        let s = Store::new(Limits { max_accounts: 1, max_per_mailbox: 2, max_total: 3, ..Limits::default() });
        let a = Account::generate_offline().public_identity();
        let b = Account::generate_offline().public_identity();
        assert!(!s.put(a.account, env(1)), "unregistered mailbox");
        assert_eq!(s.register(a.clone()), Registered::Ok);
        assert_eq!(s.register(b), Registered::Full);
        assert!(s.put(a.account, env(1)) && s.put(a.account, env(2)));
        assert!(!s.put(a.account, env(3)), "per-mailbox cap");
    }

    #[test]
    fn directory_hands_out_each_one_time_key_once_then_last_resort() {
        use rand_core::OsRng;
        use undertone_core::prekeys::{KemPreKey, OneTimePreKey, SignedPreKey};
        let s = Store::new(Limits { max_one_time_prekeys: 2, ..Limits::default() });
        let acct = Account::generate_offline();
        let n = acct.number();
        let lr = KemPreKey::generate(&mut OsRng, &acct, 1, true).public();
        assert!(!s.publish(n, Upload::LastResortKemPreKey(lr.clone())), "unregistered");
        s.register(acct.public_identity());
        assert!(s.publish(n, Upload::LastResortKemPreKey(lr.clone())));
        assert!(s.bundle(n).is_none(), "incomplete entry");
        assert!(!s.directory_status(n).has_entry);
        s.publish(n, Upload::SealedSenderKey(acct.signed_kem_public_key()));
        s.publish(n, Upload::SignedPreKey(SignedPreKey::generate(&mut OsRng, &acct, 1).public()));
        let opks: Vec<_> = (2..5).map(|i| OneTimePreKey::generate(&mut OsRng, i).public()).collect();
        s.publish(n, Upload::OneTimePreKeys(opks.clone()));
        let kem = KemPreKey::generate(&mut OsRng, &acct, 2, false).public();
        s.publish(n, Upload::OneTimeKemPreKeys(vec![kem.clone()]));
        assert_eq!(s.directory_status(n), DirectoryStatus { has_entry: true, one_time_prekeys: 2, one_time_kem_prekeys: 1 }, "cap of 2");
        let b1 = s.bundle(n).unwrap();
        assert!(b1.bundle.identity == acct.public_identity());
        assert!(b1.bundle.kem_prekey == kem && b1.bundle.one_time_prekey.as_ref() == Some(&opks[0]));
        let b2 = s.bundle(n).unwrap();
        assert!(b2.bundle.kem_prekey == lr && b2.bundle.one_time_prekey.as_ref() == Some(&opks[1]));
        let b3 = s.bundle(n).unwrap();
        assert!(b3.bundle.kem_prekey == lr && b3.bundle.one_time_prekey.is_none());
        assert_eq!(s.directory_status(n), DirectoryStatus { has_entry: true, one_time_prekeys: 0, one_time_kem_prekeys: 0 });
    }
}
