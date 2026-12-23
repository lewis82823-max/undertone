//! Traffic shaping: one Poisson schedule for every send, with real messages
//! replacing cover traffic.
//!
//! * **Timing**: sends happen at the ticks of a Poisson process whose rate depends
//!   only on the [`TrafficProfile`], never on whether there is something real to
//!   send. A real message waits for the next tick and takes that tick's place. So
//!   the send times are the same random process whether the user is chatting or
//!   not (Loopix-style).
//! * **Content**: cover is a genuine Sealed Sender envelope to a real contact, with
//!   a cover marker *inside* the encryption ([`COVER_MARKER`]). The receiving client
//!   drops it. The server stores and delivers it like any other envelope.
//! * **Destinations**: cover recipients are drawn from the same distribution as the
//!   user's real recipients (recent counts, with smoothing). Otherwise extra
//!   traffic to the one person you talk to most would give real messages away.
//! * **One-tick hold**: a real message is never sent on the first tick after it
//!   was queued, only from the second one on. Without this, the inspection paradox
//!   leaks: a message queued at a random moment lands in a gap between ticks with
//!   probability proportional to the gap's length, so the cell that carries it
//!   follows a gap twice as long as usual on average. Holding it one tick means the gap
//!   before its cell starts at a tick, and Poisson gaps have no memory, so that gap
//!   is a fresh one that says nothing. Cost: about one extra tick of latency.
//!   (Found by the integration test's timing distinguisher; proved in
//!   `tests::one_tick_hold_removes_the_inspection_paradox`.)
//! * **Equal pool use per tick**: every tick, real or cover, uses up exactly one
//!   prepared cover cell (a real tick discards one). So even on a device too slow
//!   for its profile (counted in [`ShaperStats::starved`]), the ticks that get
//!   skipped don't depend on what was sent. Found when the integration test ran
//!   in an unoptimized build with about 28% of ticks starved.
//! * **Equal work per tick**: cover envelopes are built *ahead of time* into a small
//!   pool, so a tick sends a ready-made cell whether it's real or cover. Building
//!   cover at tick time would make cover go out measurably later than real messages.

use std::collections::{HashMap, VecDeque};
use std::sync::Arc;
use std::time::Duration;

use rand_core::CryptoRngCore;
use undertone_core::account::{Account, AccountNumber};
use undertone_core::sealed_sender::{self, ENVELOPE_LEN, VerifiedRecipient};

use crate::TransportError;
use crate::cell::{CELL_LEN, ClientCell};
use crate::network::Purpose;

/// First byte of Sealed Sender content that marks cover traffic. Session messages
/// start with 0x01 or 0x02. The marker is inside the envelope's encryption, so only
/// the recipient sees it.
pub const COVER_MARKER: u8 = 0xC0;

/// True if opened Sealed Sender content is cover traffic to be dropped silently.
pub fn is_cover(content: &[u8]) -> bool {
    content.first() == Some(&COVER_MARKER)
}

/// How much traffic to make. Choose by app state, never by whether a chat is
/// open: changing the rate while the user types would itself reveal activity.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TrafficProfile {
    /// Mean time between send ticks (exponentially distributed).
    pub send_mean: Duration,
    /// Time between mailbox fetches, plus up to `fetch_jitter` at random.
    pub fetch_interval: Duration,
    /// Random extra delay added to each fetch interval.
    pub fetch_jitter: Duration,
}

impl TrafficProfile {
    /// Fast: a send tick every second on average, a fetch every 4–6 s. Messages
    /// usually arrive in 3–7 s. About 28 MB/hour of cells (≈29 MB with Tor's
    /// framing) while the app is open. Same cover traffic, so the same privacy.
    pub const FAST: Self = Self {
        send_mean: Duration::from_secs(1),
        fetch_interval: Duration::from_secs(4),
        fetch_jitter: Duration::from_secs(2),
    };
    /// App in the foreground: a send tick every 4 s on average, a fetch every
    /// 20–25 s. About 6.5 MB/hour of cells; with Tor's framing (514-byte cells
    /// carrying 498 bytes, plus TLS) about 7 MB/hour.
    pub const FOREGROUND: Self = Self {
        send_mean: Duration::from_secs(4),
        fetch_interval: Duration::from_secs(20),
        fetch_jitter: Duration::from_secs(5),
    };
    /// Low-data / battery saver: a tick every 15 s, a fetch every 60–75 s.
    /// About 2.2 MB/hour of cells (≈2.3 MB with Tor framing). Real messages wait
    /// 15 s on average for their tick.
    pub const LOW_DATA: Self = Self {
        send_mean: Duration::from_secs(15),
        fetch_interval: Duration::from_secs(60),
        fetch_jitter: Duration::from_secs(15),
    };

    /// Approximate application bytes per hour (before Tor's own overhead).
    pub fn bytes_per_hour(&self) -> u64 {
        let hour = 3600.0;
        let sends = hour / self.send_mean.as_secs_f64().max(0.001);
        let fetch_period = (self.fetch_interval + self.fetch_jitter / 2).as_secs_f64().max(0.001);
        // FETCH + FETCH_BATCH responses + ACK per fetch.
        let fetch_cells = hour / fetch_period * (2.0 + crate::cell::FETCH_BATCH as f64);
        // Prekey-directory STATUS + reply, about once per DIRECTORY_CHECK_EVERY.
        let status_cells = hour / crate::directory::DIRECTORY_CHECK_EVERY.as_secs_f64() * 2.0;
        ((sends + fetch_cells + status_cells) * CELL_LEN as f64) as u64
    }
}

/// A real message waiting for its tick.
#[derive(Clone)]
pub struct Outgoing {
    /// Tick count when it was queued (set by the shaper).
    queued_at_tick: u64,
    /// Recipient mailbox.
    pub mailbox: AccountNumber,
    /// Sealed Sender envelope (already end-to-end encrypted and sealed).
    pub envelope: Box<[u8; ENVELOPE_LEN]>,
}

impl Outgoing {
    /// A real envelope for `mailbox`.
    pub fn new(mailbox: AccountNumber, envelope: Box<[u8; ENVELOPE_LEN]>) -> Self {
        Self { queued_at_tick: 0, mailbox, envelope }
    }
}

impl core::fmt::Debug for Outgoing {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("Outgoing(..)")
    }
}

/// What a tick sends.
pub enum Tick {
    /// A real message (put back at the front of the queue if sending fails).
    Real(Outgoing, Box<[u8; CELL_LEN]>),
    /// Cover traffic.
    Cover(Box<[u8; CELL_LEN]>, Purpose),
}

impl Tick {
    /// The cell to write.
    pub fn cell(&self) -> &[u8; CELL_LEN] {
        match self {
            Self::Real(_, c) | Self::Cover(c, _) => c,
        }
    }
    /// Which isolated stream it goes on.
    pub fn purpose(&self) -> Purpose {
        match self {
            Self::Real(..) => Purpose::Send,
            Self::Cover(_, p) => *p,
        }
    }
}

/// Builds genuine cover envelopes.
pub struct CoverFactory {
    me: Arc<Account>,
    contacts: Vec<VerifiedRecipient>,
    /// Used only when there are no contacts: an in-memory identity that seals
    /// cover to our own mailbox, on its own isolated circuit.
    loop_sender: Account,
    to_self: VerifiedRecipient,
}

impl CoverFactory {
    /// `contacts` are the verified recipients cover may be addressed to.
    pub fn new<R: CryptoRngCore + ?Sized>(rng: &mut R, me: Arc<Account>, contacts: Vec<VerifiedRecipient>) -> Result<Self, TransportError> {
        let to_self = VerifiedRecipient::new(&me.public_identity(), &me.signed_kem_public_key()).map_err(TransportError::Crypto)?;
        Ok(Self { me, contacts, loop_sender: Account::generate(rng), to_self })
    }

    /// Replaces the contact list (e.g. after adding someone).
    pub fn set_contacts(&mut self, contacts: Vec<VerifiedRecipient>) {
        self.contacts = contacts;
    }

    /// Builds one cover cell for the given destination weights (see
    /// [`Shaper::weights`]). Slow (it seals a real envelope): call it off the send path.
    pub fn build<R: CryptoRngCore + ?Sized>(
        &self,
        rng: &mut R,
        weights: &HashMap<AccountNumber, f64>,
    ) -> Result<(Box<[u8; CELL_LEN]>, Purpose), TransportError> {
        let content = [COVER_MARKER];
        let (envelope, mailbox, purpose) = if self.contacts.is_empty() {
            let env = sealed_sender::seal_with_rng(rng, &self.loop_sender, &self.to_self, &content).map_err(TransportError::Crypto)?;
            (env, self.me.number(), Purpose::SelfCover)
        } else {
            let to = pick(rng, &self.contacts, weights).ok_or(TransportError::Malformed)?;
            let env = sealed_sender::seal_with_rng(rng, &self.me, to, &content).map_err(TransportError::Crypto)?;
            (env, to.identity().account, Purpose::Send)
        };
        let envelope: Box<[u8; ENVELOPE_LEN]> = Box::new(envelope.try_into().map_err(|_| TransportError::Malformed)?);
        Ok((ClientCell::Put { mailbox, envelope }.encode()?, purpose))
    }
}

/// Weighted choice; weight = 1 + recent real sends to that contact.
fn pick<'a, R: CryptoRngCore + ?Sized>(
    rng: &mut R,
    contacts: &'a [VerifiedRecipient],
    weights: &HashMap<AccountNumber, f64>,
) -> Option<&'a VerifiedRecipient> {
    let w = |c: &VerifiedRecipient| 1.0 + weights.get(&c.identity().account).copied().unwrap_or(0.0);
    let total: f64 = contacts.iter().map(w).sum();
    let mut x = uniform01(rng) * total;
    for c in contacts {
        x -= w(c);
        if x <= 0.0 {
            return Some(c);
        }
    }
    contacts.last() // floating-point rounding
}

/// Uniform in (0, 1], from 53 random bits.
pub(crate) fn uniform01<R: CryptoRngCore + ?Sized>(rng: &mut R) -> f64 {
    ((rng.next_u64() >> 11) as f64 + 1.0) / (1u64 << 53) as f64
}

/// Exponential sample with the given mean, capped at 8× the mean so a single
/// unlucky draw can't stall the queue.
pub(crate) fn exponential<R: CryptoRngCore + ?Sized>(rng: &mut R, mean: Duration) -> Duration {
    let x = -uniform01(rng).ln();
    mean.mul_f64(x.min(8.0))
}

/// Local counters (never sent anywhere), for diagnostics and tests.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ShaperStats {
    /// Scheduled ticks.
    pub ticks: u64,
    /// Ticks that sent a real message.
    pub real: u64,
    /// Ticks that sent cover.
    pub cover: u64,
    /// Ticks that sent nothing because no cover was ready. Must stay 0: a device
    /// that can't build cover as fast as the profile needs makes timing depend on
    /// what was sent, so pick a slower profile.
    pub starved: u64,
}

/// Queue + schedule + cover pool. Pure logic: the async driver calls it.
pub struct Shaper {
    profile: TrafficProfile,
    queue: VecDeque<Outgoing>,
    max_queue: usize,
    pool: VecDeque<(Box<[u8; CELL_LEN]>, Purpose)>,
    pool_target: usize,
    weights: HashMap<AccountNumber, f64>,
    /// Scheduled ticks so far (every call to `take_tick`).
    ticks: u64,
    hold: bool,
    stats: ShaperStats,
}

/// Decay applied to destination weights on every real send (half-life ≈ 35 sends).
const WEIGHT_DECAY: f64 = 0.98;

impl Shaper {
    /// New shaper. `max_queue` bounds the real messages held in memory while Tor
    /// is down. Beyond that, `enqueue` fails; nothing is ever sent another way.
    pub fn new(profile: TrafficProfile, max_queue: usize) -> Self {
        Self { profile, queue: VecDeque::new(), max_queue, pool: VecDeque::new(), pool_target: 32, weights: HashMap::new(), ticks: 0, hold: true, stats: ShaperStats::default() }
    }

    /// Current profile.
    pub fn profile(&self) -> TrafficProfile {
        self.profile
    }

    /// Changes the profile (on app-state changes only).
    pub fn set_profile(&mut self, p: TrafficProfile) {
        self.profile = p;
    }

    /// Queues a real envelope for the next send tick.
    pub fn enqueue(&mut self, mut out: Outgoing) -> Result<(), TransportError> {
        out.queued_at_tick = self.ticks;
        if self.queue.len() >= self.max_queue {
            return Err(TransportError::QueueFull);
        }
        for w in self.weights.values_mut() {
            *w *= WEIGHT_DECAY;
        }
        *self.weights.entry(out.mailbox).or_insert(0.0) += 1.0;
        self.queue.push_back(out);
        Ok(())
    }

    /// Real messages still waiting.
    pub fn queued(&self) -> usize {
        self.queue.len()
    }

    /// Delay until the next send tick.
    pub fn next_send_delay<R: CryptoRngCore + ?Sized>(&self, rng: &mut R) -> Duration {
        exponential(rng, self.profile.send_mean)
    }

    /// Delay until the next fetch.
    pub fn next_fetch_delay<R: CryptoRngCore + ?Sized>(&self, rng: &mut R) -> Duration {
        self.profile.fetch_interval + self.profile.fetch_jitter.mul_f64(uniform01(rng))
    }

    /// What to send on this tick: the oldest real message, else a ready cover cell.
    /// Never builds anything here.
    ///
    /// If the cover pool is empty, the tick sends **nothing, even if a real message
    /// is waiting**. Otherwise "a cell went out although no cover was ready" would
    /// mark it as real. The pool is refilled in the background, so this only
    /// happens if the device can't keep up with the profile's rate.
    pub fn take_tick(&mut self) -> Result<Option<Tick>, TransportError> {
        self.ticks += 1;
        self.stats.ticks += 1;
        if self.pool.is_empty() {
            self.stats.starved += 1;
            return Ok(None);
        }
        // One-tick hold: the first tick after queueing never carries the message.
        let eligible = self.queue.front().is_some_and(|o| !self.hold || self.ticks >= o.queued_at_tick + 2);
        if eligible {
            let Some(out) = self.queue.pop_front() else { return Ok(None) };
            let cell = ClientCell::Put { mailbox: out.mailbox, envelope: out.envelope.clone() }.encode()?;
            // A real tick uses up a cover cell too (discarded), so the pool drains
            // by exactly one per tick whatever was sent. Otherwise, on a device
            // that can't keep up, which ticks get skipped would depend on whether
            // the previous ones were real or cover.
            self.pool.pop_front();
            self.stats.real += 1;
            return Ok(Some(Tick::Real(out, cell)));
        }
        self.stats.cover += 1;
        Ok(self.pool.pop_front().map(|(c, p)| Tick::Cover(c, p)))
    }

    /// Local counters.
    pub fn stats(&self) -> ShaperStats {
        self.stats
    }

    /// Puts a real message back at the front after a failed send.
    pub fn requeue_front(&mut self, out: Outgoing) {
        // It already waited out its hold; it may go on the next tick.
        self.queue.push_front(out);
    }

    /// Turns the one-tick hold off. **Leaks timing**: only for tests that show why
    /// the hold exists.
    #[doc(hidden)]
    pub fn disable_hold_for_tests(&mut self) {
        self.hold = false;
    }

    /// Tops up the cover pool. Call *between* ticks, so the work never lands on a tick.
    pub fn refill<R: CryptoRngCore + ?Sized>(&mut self, rng: &mut R, factory: &CoverFactory) -> Result<(), TransportError> {
        while self.pool.len() < self.pool_target {
            let c = factory.build(rng, &self.weights)?;
            self.pool.push_back(c);
        }
        Ok(())
    }

    /// True if the cover pool should be topped up.
    pub fn needs_cover(&self) -> bool {
        self.pool.len() < self.pool_target
    }

    /// Snapshot of the destination weights, for [`CoverFactory::build`].
    pub fn weights(&self) -> HashMap<AccountNumber, f64> {
        self.weights.clone()
    }

    /// Adds a cover cell built by [`CoverFactory::build`].
    pub fn push_cover(&mut self, cell: (Box<[u8; CELL_LEN]>, Purpose)) {
        if self.needs_cover() {
            self.pool.push_back(cell);
        }
    }

    /// Drops prepared cover (e.g. after contacts change).
    pub fn clear_pool(&mut self) {
        self.pool.clear();
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing, clippy::panic)]
mod tests {
    use super::*;
    use rand_core::{OsRng, RngCore};

    fn contact() -> (Account, VerifiedRecipient) {
        let a = Account::generate_offline();
        let v = VerifiedRecipient::new(&a.public_identity(), &a.signed_kem_public_key()).unwrap();
        (a, v)
    }

    #[test]
    fn exponential_has_the_right_mean_and_cap() {
        let mean = Duration::from_millis(100);
        let n = 20_000;
        let total: Duration = (0..n).map(|_| exponential(&mut OsRng, mean)).sum();
        let avg = total.as_secs_f64() / n as f64;
        // Mean of a capped exponential is mean·(1 − e⁻⁸) ≈ 0.99966·mean.
        assert!((avg - 0.09997).abs() < 0.004, "avg {avg}");
        assert!((0..n).all(|_| exponential(&mut OsRng, mean) <= mean * 8));
    }

    #[test]
    fn real_messages_replace_cover_and_cover_is_prebuilt() {
        let me = Arc::new(Account::generate_offline());
        let (bob, to_bob) = contact();
        let f = CoverFactory::new(&mut OsRng, me, vec![to_bob]).unwrap();
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 10);
        s.refill(&mut OsRng, &f).unwrap();
        assert!(matches!(s.take_tick().unwrap(), Some(Tick::Cover(_, Purpose::Send))));
        s.enqueue(Outgoing::new(bob.number(), Box::new([5u8; ENVELOPE_LEN]))).unwrap();
        assert!(matches!(s.take_tick().unwrap(), Some(Tick::Cover(..))), "held for one tick");
        assert!(matches!(s.take_tick().unwrap(), Some(Tick::Real(..))));
        // With the pool empty, nothing is sent, not even a waiting real message.
        while s.take_tick().unwrap().is_some() {}
        s.enqueue(Outgoing::new(bob.number(), Box::new([5u8; ENVELOPE_LEN]))).unwrap();
        s.take_tick().unwrap(); // the hold tick
        assert!(s.take_tick().unwrap().is_none(), "an empty pool must not reveal a real message");
        s.refill(&mut OsRng, &f).unwrap();
        assert!(matches!(s.take_tick().unwrap(), Some(Tick::Real(..))));
    }

    #[test]
    fn cover_is_a_genuine_envelope_the_contact_opens_and_drops() {
        let me = Arc::new(Account::generate_offline());
        let (bob, to_bob) = contact();
        let f = CoverFactory::new(&mut OsRng, me.clone(), vec![to_bob]).unwrap();
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 10);
        s.refill(&mut OsRng, &f).unwrap();
        let Some(Tick::Cover(cell, _)) = s.take_tick().unwrap() else { panic!() };
        let ClientCell::Put { mailbox, envelope } = ClientCell::decode(cell.as_slice()).unwrap() else { panic!() };
        assert_eq!(mailbox, bob.number());
        let opened = sealed_sender::open(&bob, envelope.as_slice()).unwrap();
        assert!(opened.sender == me.public_identity());
        assert!(is_cover(&opened.content));
    }

    #[test]
    fn with_no_contacts_cover_loops_to_self_on_its_own_circuit() {
        let me = Arc::new(Account::generate_offline());
        let f = CoverFactory::new(&mut OsRng, me.clone(), vec![]).unwrap();
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 10);
        s.refill(&mut OsRng, &f).unwrap();
        let Some(Tick::Cover(cell, Purpose::SelfCover)) = s.take_tick().unwrap() else { panic!() };
        let ClientCell::Put { mailbox, envelope } = ClientCell::decode(cell.as_slice()).unwrap() else { panic!() };
        assert_eq!(mailbox, me.number());
        assert!(is_cover(&sealed_sender::open(&me, envelope.as_slice()).unwrap().content));
    }

    #[test]
    fn cover_destinations_follow_real_destinations() {
        let me = Arc::new(Account::generate_offline());
        let contacts: Vec<_> = (0..4).map(|_| contact()).collect();
        let f = CoverFactory::new(&mut OsRng, me, contacts.iter().map(|c| c.1.clone()).collect()).unwrap();
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 1000);
        let favourite = contacts[2].0.number();
        for _ in 0..60 {
            s.enqueue(Outgoing::new(favourite, Box::new([0u8; ENVELOPE_LEN]))).unwrap();
        }
        let mut to_fav = 0;
        let n = 400;
        for _ in 0..n {
            let (cell, _) = f.build(&mut OsRng, &s.weights).unwrap();
            let ClientCell::Put { mailbox, .. } = ClientCell::decode(cell.as_slice()).unwrap() else { panic!() };
            to_fav += usize::from(mailbox == favourite);
        }
        // Weight ≈ 1 + 35 for the favourite vs 1 for each other: ~92% of cover.
        assert!(to_fav > n * 8 / 10, "{to_fav}/{n}");
    }

    /// Virtual-time simulation: Poisson ticks, users sending at random moments.
    /// Returns the KS p-value comparing the gap before real cells with the gap
    /// before cover cells, as a server would see them.
    fn inspection_paradox_p_value(hold: bool) -> f64 {
        let me = Arc::new(Account::generate_offline());
        let (bob, to_bob) = contact();
        let f = CoverFactory::new(&mut OsRng, me, vec![to_bob]).unwrap();
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 100_000);
        if !hold {
            s.disable_hold_for_tests();
        }
        s.refill(&mut OsRng, &f).unwrap();
        let cover_cell = s.pool.front().unwrap().clone();
        let mean = Duration::from_millis(1000);
        let (mut t_tick, mut t_user) = (0.0f64, 0.0f64);
        let mut last_tick = 0.0f64;
        let (mut real_gaps, mut cover_gaps) = (Vec::new(), Vec::new());
        while real_gaps.len() < 20_000 {
            t_tick += exponential(&mut OsRng, mean).as_secs_f64();
            while t_user < t_tick {
                // Bursts of 1-4 messages, as people really send them.
                for _ in 0..(1 + OsRng.next_u32() % 4) {
                    s.enqueue(Outgoing::new(bob.number(), Box::new([1u8; ENVELOPE_LEN]))).unwrap();
                }
                t_user += exponential(&mut OsRng, mean * 15).as_secs_f64();
            }
            while s.pool.len() < 2 {
                s.pool.push_back(cover_cell.clone()); // content is irrelevant here; keep it fast
            }
            let gap = t_tick - last_tick;
            last_tick = t_tick;
            match s.take_tick().unwrap() {
                Some(Tick::Real(..)) => real_gaps.push(gap),
                Some(Tick::Cover(..)) => cover_gaps.push(gap),
                None => {}
            }
        }
        ks_p(&real_gaps, &cover_gaps)
    }

    fn ks_p(a: &[f64], b: &[f64]) -> f64 {
        let (mut a, mut b) = (a.to_vec(), b.to_vec());
        a.sort_by(f64::total_cmp);
        b.sort_by(f64::total_cmp);
        let (n, m) = (a.len() as f64, b.len() as f64);
        let (mut i, mut j, mut d) = (0, 0, 0f64);
        while i < a.len() && j < b.len() {
            let x = a[i].min(b[j]);
            while i < a.len() && a[i] <= x { i += 1; }
            while j < b.len() && b[j] <= x { j += 1; }
            d = d.max((i as f64 / n - j as f64 / m).abs());
        }
        let ne = n * m / (n + m);
        let l = (ne.sqrt() + 0.12 + 0.11 / ne.sqrt()) * d;
        (1..=100).map(|k| { let k = k as f64; 2.0 * (-1f64).powf(k - 1.0) * (-2.0 * k * k * l * l).exp() }).sum::<f64>().clamp(0.0, 1.0)
    }

    #[test]
    fn one_tick_hold_removes_the_inspection_paradox() {
        let without = inspection_paradox_p_value(false);
        assert!(without < 1e-12, "control: without the hold the leak must be obvious (p = {without:e})");
        // With the hold: 20,000 real cells, and the server still can't tell. Run it a
        // few times; under "no leak" each p-value is uniform, so the median ≫ 1e-4.
        let mut ps: Vec<f64> = (0..5).map(|_| inspection_paradox_p_value(true)).collect();
        ps.sort_by(f64::total_cmp);
        println!("without hold: p = {without:e}; with hold (5 runs): {ps:?}");
        assert!(ps[0] > 1e-5 && ps[2] > 0.01, "hold must remove the timing leak: {ps:?}");
    }

    #[test]
    fn queue_is_bounded() {
        let mut s = Shaper::new(TrafficProfile::FOREGROUND, 2);
        let o = || Outgoing::new(AccountNumber::from_u64(1).unwrap(), Box::new([0u8; ENVELOPE_LEN]));
        s.enqueue(o()).unwrap();
        s.enqueue(o()).unwrap();
        assert!(matches!(s.enqueue(o()), Err(TransportError::QueueFull)));
    }

    #[test]
    fn profiles_fit_a_mobile_data_budget() {
        let fg = TrafficProfile::FOREGROUND.bytes_per_hour();
        let low = TrafficProfile::LOW_DATA.bytes_per_hour();
        let fast = TrafficProfile::FAST.bytes_per_hour();
        // The documented figures: ~6.5 MB/h, ~2.2 MB/h and ~28 MB/h of cells.
        assert!((6_000_000..7_000_000).contains(&fg), "fg {fg}");
        assert!((1_900_000..2_300_000).contains(&low), "low {low}");
        assert!((26_000_000..30_000_000).contains(&fast), "fast {fast}");
    }
}
