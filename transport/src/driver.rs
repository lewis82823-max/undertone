//! The running transport: a send loop and a fetch loop over an
//! [`AnonymousNetwork`].
//!
//! Rules both loops follow:
//! * **Nothing is sent unless the network is ready** (Tor bootstrapped) and the app
//!   is in the foreground. Otherwise the tick passes silently and real messages
//!   stay queued in memory.
//! * **Ticks are on an absolute Poisson schedule** (`next = previous + random delay`),
//!   so nothing the loop does, such as writing or opening a stream, shifts later ticks.
//! * **Real messages wait at least one tick** (see `shaper`: the inspection
//!   paradox), so when the user pressed send never shows in the timing.
//! * **Every tick does the same work**: take one ready-made cell and write it. Cover
//!   is built by a separate background task, never on the send path. (An earlier
//!   version rebuilt cover right after each cover tick. That made the gap *after*
//!   a real message shorter, and the integration test now checks for exactly that.)
//! * **Every fetch has the same shape**: one FETCH cell out, exactly
//!   [`FETCH_BATCH`] cells back, one ACK cell out, whatever the mailbox held.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use rand_core::{OsRng, RngCore};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::mpsc;
use undertone_core::account::{Account, AccountNumber};
use undertone_core::sealed_sender::{ENVELOPE_LEN, VerifiedRecipient};

use crate::TransportError;
use crate::cell::{CELL_LEN, ClientCell, FETCH_BATCH, FETCH_CONTEXT, REGISTER_CONTEXT, ServerCell, fetch_message};
use crate::directory::PrekeyPublisher;
use crate::network::{AnonymousNetwork, Purpose, ServerStream};
use crate::shaper::{CoverFactory, Outgoing, Shaper, Tick, TrafficProfile};

/// An envelope fetched from our mailbox. Open it with `sealed_sender::open`,
/// then drop it silently if `shaper::is_cover` says so.
pub struct Delivered {
    /// Server id (already acknowledged).
    pub id: u64,
    /// The envelope.
    pub envelope: Box<[u8; ENVELOPE_LEN]>,
}

impl core::fmt::Debug for Delivered {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("Delivered(..)")
    }
}

struct Shared<N: AnonymousNetwork> {
    network: Arc<N>,
    account: Arc<Account>,
    shaper: Mutex<Shaper>,
    factory: Mutex<CoverFactory>,
    suspended: AtomicBool,
    stopped: AtomicBool,
    cover_needed: tokio::sync::Notify,
    publisher: Mutex<Option<Arc<dyn PrekeyPublisher>>>,
}

/// Handle to the running transport.
pub struct Transport<N: AnonymousNetwork + 'static> {
    shared: Arc<Shared<N>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

impl<N: AnonymousNetwork + 'static> Transport<N> {
    /// Starts the send and fetch loops on the current Tokio runtime.
    /// Returns the handle and the stream of fetched envelopes.
    pub fn start(
        network: Arc<N>,
        account: Arc<Account>,
        contacts: Vec<VerifiedRecipient>,
        profile: TrafficProfile,
        max_queue: usize,
    ) -> Result<(Self, mpsc::Receiver<Delivered>), TransportError> {
        let factory = CoverFactory::new(&mut OsRng, account.clone(), contacts)?;
        let mut shaper = Shaper::new(profile, max_queue);
        shaper.refill(&mut OsRng, &factory)?;
        let shared = Arc::new(Shared {
            network,
            account,
            shaper: Mutex::new(shaper),
            factory: Mutex::new(factory),
            suspended: AtomicBool::new(false),
            stopped: AtomicBool::new(false),
            cover_needed: tokio::sync::Notify::new(),
            publisher: Mutex::new(None),
        });
        let (tx, rx) = mpsc::channel(64);
        tokio::spawn(cover_loop(shared.clone()));
        tokio::spawn(send_loop(shared.clone()));
        tokio::spawn(fetch_loop(shared.clone(), tx));
        Ok((Self { shared }, rx))
    }

    /// Queues a sealed envelope for the next send tick. Never sends directly.
    pub fn send(&self, mailbox: AccountNumber, envelope: Vec<u8>) -> Result<(), TransportError> {
        let envelope: Box<[u8; ENVELOPE_LEN]> = Box::new(envelope.try_into().map_err(|_| TransportError::Malformed)?);
        lock(&self.shared.shaper).enqueue(Outgoing::new(mailbox, envelope))
    }

    /// Local traffic counters (never sent anywhere).
    pub fn stats(&self) -> crate::shaper::ShaperStats {
        lock(&self.shared.shaper).stats()
    }

    /// Publishes our prekeys to the relay's directory (checked and topped up
    /// with every mailbox fetch).
    pub fn set_publisher(&self, publisher: Arc<dyn PrekeyPublisher>) {
        *lock(&self.shared.publisher) = Some(publisher);
    }

    /// Looks up someone's prekey bundle (isolated circuit). Unverified: see
    /// [`crate::directory::fetch_bundle`].
    pub async fn fetch_bundle(&self, mailbox: AccountNumber) -> Result<Option<crate::cell::DirectoryBundle>, TransportError> {
        if self.shared.suspended.load(Ordering::SeqCst) {
            return Err(TransportError::NotConnected);
        }
        crate::directory::fetch_bundle(self.shared.network.as_ref(), mailbox).await
    }

    /// A relay-owner request (isolated circuit). See [`crate::directory::owner_request`].
    pub async fn owner_request(&self, command: crate::cell::OwnerCommand) -> Result<Option<crate::cell::RelayStats>, TransportError> {
        if self.shared.suspended.load(Ordering::SeqCst) {
            return Err(TransportError::NotConnected);
        }
        crate::directory::owner_request(self.shared.network.as_ref(), &self.shared.account, command).await
    }

    /// True when the anonymous network (Tor) is connected.
    pub fn network_ready(&self) -> bool {
        self.shared.network.is_ready()
    }

    /// Real messages still waiting to go out.
    pub fn queued(&self) -> usize {
        lock(&self.shared.shaper).queued()
    }

    /// Updates who cover traffic may go to.
    pub fn set_contacts(&self, contacts: Vec<VerifiedRecipient>) {
        lock(&self.shared.factory).set_contacts(contacts);
        lock(&self.shared.shaper).clear_pool();
        self.shared.cover_needed.notify_one();
    }

    /// App went to the background: stop all sending and fetching at once and put
    /// Tor to sleep. (On iOS the OS would freeze the sockets anyway.)
    pub fn on_background(&self) {
        self.shared.suspended.store(true, Ordering::SeqCst);
        self.shared.network.suspend();
    }

    /// App is back in the foreground.
    pub fn on_foreground(&self) {
        self.shared.network.resume();
        self.shared.suspended.store(false, Ordering::SeqCst);
    }

    /// Changes the traffic profile (on app-state changes only).
    pub fn set_profile(&self, p: TrafficProfile) {
        lock(&self.shared.shaper).set_profile(p);
    }

    /// Stops both loops.
    pub fn shutdown(&self) {
        self.shared.stopped.store(true, Ordering::SeqCst);
        self.shared.cover_needed.notify_one();
    }
}

impl<N: AnonymousNetwork + 'static> Drop for Transport<N> {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn may_send<N: AnonymousNetwork>(s: &Shared<N>) -> bool {
    !s.suspended.load(Ordering::SeqCst) && s.network.is_ready()
}

async fn write_cell(
    streams: &mut HashMap<Purpose, Box<dyn ServerStream>>,
    network: &dyn AnonymousNetwork,
    purpose: Purpose,
    cell: &[u8; CELL_LEN],
) -> Result<(), TransportError> {
    if let std::collections::hash_map::Entry::Vacant(slot) = streams.entry(purpose) {
        slot.insert(network.open(purpose).await?);
    }
    let s = streams.get_mut(&purpose).ok_or(TransportError::NotConnected)?;
    s.write_all(cell).await.map_err(|_| TransportError::NotConnected)?;
    s.flush().await.map_err(|_| TransportError::NotConnected)
}

/// Keeps the cover pool full, off the send path. Sealing runs on a blocking
/// thread so it never delays the async send loop.
async fn cover_loop<N: AnonymousNetwork + 'static>(s: Arc<Shared<N>>) {
    while !s.stopped.load(Ordering::SeqCst) {
        let needs = lock(&s.shaper).needs_cover();
        if !needs {
            s.cover_needed.notified().await;
            continue;
        }
        let weights = lock(&s.shaper).weights();
        let s2 = s.clone();
        let built = tokio::task::spawn_blocking(move || lock(&s2.factory).build(&mut OsRng, &weights)).await;
        if let Ok(Ok(cell)) = built {
            lock(&s.shaper).push_cover(cell);
        } else {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
    }
}

async fn send_loop<N: AnonymousNetwork>(s: Arc<Shared<N>>) {
    let mut streams: HashMap<Purpose, Box<dyn ServerStream>> = HashMap::new();
    let mut next = tokio::time::Instant::now();
    while !s.stopped.load(Ordering::SeqCst) {
        next += lock(&s.shaper).next_send_delay(&mut OsRng);
        tokio::time::sleep_until(next).await;
        if !may_send(&s) {
            streams.clear(); // nothing leaves; drop any stream we had
            // Don't build up a backlog of missed ticks while paused.
            next = tokio::time::Instant::now();
            continue;
        }
        let tick = match lock(&s.shaper).take_tick() {
            Ok(Some(t)) => t,
            _ => continue,
        };
        // Every tick used a pool cell (real ticks discard one), so wake the
        // builder after every tick, never only after cover.
        s.cover_needed.notify_one();
        let purpose = tick.purpose();
        if write_cell(&mut streams, s.network.as_ref(), purpose, tick.cell()).await.is_err() {
            streams.remove(&purpose);
            if let Tick::Real(out, _) = tick {
                lock(&s.shaper).requeue_front(out);
            }
        }
    }
}

fn hours_since_epoch() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u32::try_from(d.as_secs() / 3600).unwrap_or(u32::MAX))
        .unwrap_or(0)
}

async fn fetch_once<N: AnonymousNetwork>(
    s: &Shared<N>,
    stream: &mut Option<Box<dyn ServerStream>>,
    last_check: &mut Option<Instant>,
    tx: &mpsc::Sender<Delivered>,
) -> Result<(), TransportError> {
    if stream.is_none() {
        *last_check = None;
        let mut st = s.network.open(Purpose::Fetch).await?;
        // The server keeps registrations in RAM only (lost on restart), so claim
        // our mailbox on every new fetch stream. Same fixed-size cell as always.
        let identity = s.account.public_identity().to_bytes();
        let signature = s.account.sign(REGISTER_CONTEXT, &identity).to_bytes();
        let reg = ClientCell::Register { identity, signature }.encode()?;
        st.write_all(reg.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
        *stream = Some(st);
    }
    let st = stream.as_mut().ok_or(TransportError::NotConnected)?;
    // Directory upkeep on a new stream and then every DIRECTORY_CHECK_EVERY: one
    // STATUS cell and its reply (the same shape whether or not anything needs
    // uploading), then uploads only if the relay lost our entry or one-time
    // keys are running low.
    let due = last_check.is_none_or(|t| t.elapsed() >= crate::directory::DIRECTORY_CHECK_EVERY);
    let publisher = lock(&s.publisher).clone();
    if due && let Some(p) = publisher {
        crate::directory::maintain(st, &s.account, p.as_ref()).await?;
        *last_check = Some(Instant::now());
    }
    let mailbox = s.account.number();
    // Drain: a full batch means more may be waiting, so fetch again at once (up
    // to MAX_DRAIN_ROUNDS). Without this a mailbox emptied at most FETCH_BATCH
    // envelopes per fetch tick, less than contacts' cover traffic can fill it in
    // the Fast profile, and real messages queued behind ever more cover. The
    // relay learns nothing new (it knows how much it delivers); an observer of
    // the encrypted Tor stream sees longer fetches when a lot is waiting, which
    // is almost always cover.
    for _ in 0..MAX_DRAIN_ROUNDS {
        let window = hours_since_epoch();
        let mut nonce = [0u8; 32];
        OsRng.fill_bytes(&mut nonce);
        let signature = s.account.sign(FETCH_CONTEXT, &fetch_message(mailbox, window, &nonce)).to_bytes();
        let cell = ClientCell::Fetch { mailbox, window, nonce, signature }.encode()?;
        st.write_all(cell.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
        st.flush().await.map_err(|_| TransportError::NotConnected)?;
        let mut ids = Vec::new();
        let mut buf = vec![0u8; CELL_LEN];
        for _ in 0..FETCH_BATCH {
            st.read_exact(&mut buf).await.map_err(|_| TransportError::NotConnected)?;
            if let ServerCell::Deliver { id, envelope } = ServerCell::decode(&buf)? {
                tx.send(Delivered { id, envelope }).await.map_err(|_| TransportError::NotConnected)?;
                ids.push(id);
            }
        }
        let full = ids.len() == FETCH_BATCH;
        // Always one ACK cell, even when empty, so every fetch looks the same.
        let ack = ClientCell::Ack { mailbox, ids }.encode()?;
        st.write_all(ack.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
        st.flush().await.map_err(|_| TransportError::NotConnected)?;
        if !full {
            break;
        }
    }
    Ok(())
}

/// Most fetch rounds in one fetch tick (64 envelopes at 4 per round).
pub const MAX_DRAIN_ROUNDS: usize = 16;

async fn fetch_loop<N: AnonymousNetwork>(s: Arc<Shared<N>>, tx: mpsc::Sender<Delivered>) {
    let mut stream: Option<Box<dyn ServerStream>> = None;
    let mut last_check: Option<Instant> = None;
    while !s.stopped.load(Ordering::SeqCst) {
        let delay = lock(&s.shaper).next_fetch_delay(&mut OsRng);
        tokio::time::sleep(delay).await;
        if !may_send(&s) {
            stream = None;
            continue;
        }
        if fetch_once(&s, &mut stream, &mut last_check, &tx).await.is_err() {
            stream = None;
        }
    }
}
