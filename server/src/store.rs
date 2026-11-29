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

use undertone_core::account::{AccountNumber, PublicIdentity};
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
}

impl Default for Limits {
    fn default() -> Self {
        // ≈ 72 MB of registrations + ≈ 650 MB of envelopes at the caps.
        Self { max_accounts: 1_000_000, max_per_mailbox: 1024, max_total: 200_000 }
    }
}

#[derive(Default)]
struct Inner {
    registry: HashMap<AccountNumber, PublicIdentity>,
    boxes: HashMap<AccountNumber, VecDeque<Envelope>>,
    total: usize,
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
}

impl Store {
    /// Empty store.
    pub fn new(limits: Limits) -> Self {
        Self { inner: Mutex::new(Inner::default()), limits }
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
        let s = Store::new(Limits { max_accounts: 1, max_per_mailbox: 2, max_total: 3 });
        let a = Account::generate_offline().public_identity();
        let b = Account::generate_offline().public_identity();
        assert!(!s.put(a.account, env(1)), "unregistered mailbox");
        assert_eq!(s.register(a.clone()), Registered::Ok);
        assert_eq!(s.register(b), Registered::Full);
        assert!(s.put(a.account, env(1)) && s.put(a.account, env(2)));
        assert!(!s.put(a.account, env(3)), "per-mailbox cap");
    }
}
