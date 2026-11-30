//! The engine Swift talks to: one object per app.
//!
//! Lifecycle, as the app must drive it:
//! * `has_account()` → `create_account(passphrase)` or `unlock(passphrase)`
//! * `start_tor(...)` once unlocked (Tor runs only while unlocked)
//! * `on_background()` when the app leaves the foreground: wipes the cached
//!   passphrase key and stops all sending (iOS freezes sockets anyway)
//! * `on_foreground()` when it comes back
//! * `lock()` when the device locks or the app idles: stops Tor, closes the
//!   database (wiping its key) and drops every key from memory

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use rand_core::{OsRng, RngCore};
use undertone_core::account::{Account, AccountNumber, PublicIdentity, SignedKemPublicKey};
use undertone_core::prekeys::{
    KemPreKey, KemPreKeyPublic, OneTimePreKey, OneTimePreKeyPublic, PreKeyBundle, PreKeyStore, SignedPreKey, SignedPreKeyPublic,
};
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_core::session::Session;
use undertone_core::storage::{Contact, KdfParams, Store};
use undertone_transport::cell::{DirectoryBundle, OwnerCommand, RelayStats};
use undertone_transport::directory::PrekeyPublisher;
use undertone_transport::driver::Transport;
use undertone_transport::network::OnionAddress;
use undertone_transport::shaper::{TrafficProfile, is_cover};
use undertone_transport::supervisor::{SupervisorControl, SupervisorTiming, supervise};
use undertone_transport::tor::{MobileTorConfig, TorNetwork};
use zeroize::Zeroizing;

use crate::card;
use crate::enclave::{EnclaveKeystore, SecureEnclaveKeys};
use crate::error::UndertoneError;

const SPK_ID: u32 = 1;
const LAST_RESORT_KEM_ID: u32 = 1;
const MAX_QUEUE: usize = 256;
/// Longest a one-off request to the relay (lookup, owner request) may take
/// before the app reports it unreachable instead of waiting forever.
const RELAY_REQUEST_LIMIT: std::time::Duration = std::time::Duration::from_secs(60);

/// A contact, as shown in the chat list.
#[derive(Debug, Clone, uniffi::Record)]
pub struct ContactInfo {
    /// Formatted 16-digit account number (their address).
    pub account_number: String,
    /// Name known only to this phone.
    pub name: String,
    /// Safety number compared.
    pub verified: bool,
    /// Disappearing-message timer, seconds.
    pub disappear_after_secs: Option<u32>,
}

/// A message, as shown in a conversation.
#[derive(Debug, Clone, uniffi::Record)]
pub struct MessageItem {
    /// Row id (for deleting).
    pub id: i64,
    /// Sent by us.
    pub outgoing: bool,
    /// Text.
    pub text: String,
    /// Unix seconds sent or received.
    pub at: u64,
    /// Unix seconds when it disappears.
    pub expires_at: Option<u64>,
}

/// Relay totals, shown only to the relay's owner. Counts, never per account.
#[derive(Debug, Clone, uniffi::Record)]
pub struct RelayStatus {
    /// Registered accounts.
    pub accounts: u32,
    /// Messages waiting on the relay for anyone.
    pub messages_waiting: u32,
    /// Accounts with published keys.
    pub directory_entries: u32,
    /// The relay's memory is locked against swap.
    pub memory_locked: bool,
    /// Messages erased by this request.
    pub erased: u32,
}

impl From<RelayStats> for RelayStatus {
    fn from(s: RelayStats) -> Self {
        Self {
            accounts: s.accounts,
            messages_waiting: s.messages_waiting,
            directory_entries: s.directory_entries,
            memory_locked: s.memory_locked,
            erased: s.erased,
        }
    }
}

/// One line of the on-device security check.
#[derive(Debug, Clone, uniffi::Record)]
pub struct SecurityCheck {
    /// What was checked.
    pub title: String,
    /// It passed.
    pub passed: bool,
    /// What was found.
    pub detail: String,
}

/// How fast messages move, traded against data and battery. Every mode sends
/// the same kind of cover traffic, so privacy is the same in all three.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum TrafficMode {
    /// Messages usually arrive in 3–7 s. About 29 MB/hour while open.
    Fast,
    /// Usually 10–30 s. About 7 MB/hour while open.
    Normal,
    /// Usually 30–90 s. About 2.3 MB/hour while open.
    LowData,
}

impl TrafficMode {
    fn profile(self) -> TrafficProfile {
        match self {
            Self::Fast => TrafficProfile::FAST,
            Self::Normal => TrafficProfile::FOREGROUND,
            Self::LowData => TrafficProfile::LOW_DATA,
        }
    }
}

/// Privacy settings the engine enforces (the app saves them and sets them at start).
#[derive(Clone, Copy, Debug)]
struct Prefs {
    /// Let someone new start a chat with a valid first message.
    accept_new_contacts: bool,
    /// Disappearing timer given to every new chat.
    default_disappear_secs: Option<u32>,
}

impl Default for Prefs {
    fn default() -> Self {
        Self { accept_new_contacts: true, default_disappear_secs: None }
    }
}

/// Callbacks into Swift (on a background thread; hop to the main actor there).
#[uniffi::export(with_foreign)]
pub trait EventListener: Send + Sync {
    /// A new message arrived from this contact.
    fn on_message(&self, account_number: String);
    /// Tor bootstrap progress (0–1) and readiness.
    fn on_tor_status(&self, ready: bool, progress: f32);
}

type Keys = EnclaveKeystore;

struct Unlocked {
    store: Store<'static, Keys>,
    account: Arc<Account>,
    /// Sessions that lost a simultaneous-start tie-break, kept in memory only
    /// so messages already sent through them can still be read.
    losing: HashMap<AccountNumber, Session>,
}

struct Net {
    transport: Transport<TorNetwork>,
    network: Arc<TorNetwork>,
    /// Keeps Tor connected (retries, reconnects); stopped on lock.
    tor: Arc<SupervisorControl>,
}

/// The Undertone engine.
#[derive(uniffi::Object)]
pub struct Engine {
    dir: PathBuf,
    keys: &'static Keys,
    state: Arc<Mutex<Option<Unlocked>>>,
    net: Mutex<Option<Arc<Net>>>,
    listener: Arc<Mutex<Option<Arc<dyn EventListener>>>>,
    mode: Mutex<TrafficMode>,
    prefs: Arc<Mutex<Prefs>>,
    runtime: tokio::runtime::Runtime,
}

fn guard<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn parse_account(s: &str) -> Result<AccountNumber, UndertoneError> {
    AccountNumber::parse(s).map_err(|_| UndertoneError::UnknownContact)
}

fn info(c: &Contact) -> ContactInfo {
    ContactInfo {
        account_number: c.identity.account.to_string(),
        name: c.name.clone(),
        verified: c.verified,
        disappear_after_secs: c.disappear_after_secs,
    }
}

#[uniffi::export]
impl Engine {
    /// Creates the engine. `keys` is the Swift Secure Enclave implementation.
    /// Touches neither the disk nor the network.
    #[uniffi::constructor]
    pub fn new(data_dir: String, keys: Arc<dyn SecureEnclaveKeys>) -> Result<Arc<Self>, UndertoneError> {
        install_error_recorder(PathBuf::from(&data_dir));
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .map_err(|_| UndertoneError::Internal)?;
        // One engine per app run; the keystore must outlive every Store.
        let keys: &'static Keys = Box::leak(Box::new(EnclaveKeystore(keys)));
        Ok(Arc::new(Self {
            dir: PathBuf::from(data_dir),
            keys,
            state: Arc::new(Mutex::new(None)),
            net: Mutex::new(None),
            listener: Arc::new(Mutex::new(None)),
            mode: Mutex::new(TrafficMode::Normal),
            prefs: Arc::new(Mutex::new(Prefs::default())),
            runtime,
        }))
    }

    /// Whether an account exists on this device.
    pub fn has_account(&self) -> bool {
        Store::<Keys>::exists(&self.dir)
    }

    /// Whether the engine is unlocked.
    pub fn is_unlocked(&self) -> bool {
        guard(&self.state).is_some()
    }

    /// Creates the account (offline) and the encrypted store. Returns the
    /// formatted account number. `passphrase` (UTF-8) is wiped after use.
    pub fn create_account(&self, passphrase: Vec<u8>) -> Result<String, UndertoneError> {
        let pass = Zeroizing::new(passphrase);
        let pass = std::str::from_utf8(&pass).map_err(|_| UndertoneError::Unlock)?;
        let store = Store::create(&mut OsRng, &self.dir, pass, self.keys, KdfParams::RECOMMENDED)?;
        let account = Account::generate_offline();
        store.save_account(&account)?;
        store.add_signed_prekey(&SignedPreKey::generate(&mut OsRng, &account, SPK_ID))?;
        store.add_kem_prekey(&KemPreKey::generate(&mut OsRng, &account, LAST_RESORT_KEM_ID, true))?;
        let number = account.number().to_string();
        *guard(&self.state) = Some(Unlocked { store, account: Arc::new(account), losing: HashMap::new() });
        Ok(number)
    }

    /// Unlocks with the passphrase and this phone's Secure Enclave.
    pub fn unlock(&self, passphrase: Vec<u8>) -> Result<(), UndertoneError> {
        let pass = Zeroizing::new(passphrase);
        let pass = std::str::from_utf8(&pass).map_err(|_| UndertoneError::Unlock)?;
        let store = Store::open(&self.dir, pass, self.keys)?;
        let account = store.load_account()?.ok_or(UndertoneError::Internal)?;
        *guard(&self.state) = Some(Unlocked { store, account: Arc::new(account), losing: HashMap::new() });
        Ok(())
    }

    /// Locks: stops Tor, closes the database (SQLCipher wipes its key) and drops
    /// every key. Unlocking needs the passphrase and the Secure Enclave again.
    pub fn lock(&self) {
        if let Some(net) = guard(&self.net).take() {
            net.tor.stop();
            net.transport.shutdown();
        }
        if let Some(u) = guard(&self.state).take() {
            drop(u.store.lock());
        }
    }

    /// The app left the foreground: wipe the cached passphrase key, send nothing.
    pub fn on_background(&self) {
        if let Some(u) = guard(&self.state).as_mut() {
            u.store.on_background();
        }
        if let Some(net) = guard(&self.net).as_ref() {
            net.transport.on_background();
        }
    }

    /// The app is in the foreground again.
    pub fn on_foreground(&self) {
        if let Some(net) = guard(&self.net).as_ref() {
            net.transport.on_foreground();
            // Back from the background: if Tor isn't connected, try now.
            net.tor.kick();
        }
    }

    /// Retries connecting to Tor now instead of waiting for the next attempt.
    pub fn retry_tor(&self) {
        if let Some(net) = guard(&self.net).as_ref() {
            net.tor.kick();
        }
    }

    /// The last internal error the engine recorded (where in the code, and
    /// Rust's message), if any. Contains no keys or message content. Shown in
    /// Settings so it can be reported.
    pub fn last_error(&self) -> Option<String> {
        std::fs::read_to_string(self.dir.join(ERROR_FILE)).ok().filter(|s| !s.is_empty())
    }

    /// Forgets the recorded error.
    pub fn clear_last_error(&self) {
        let _ = std::fs::remove_file(self.dir.join(ERROR_FILE));
    }

    /// Chooses Fast / Normal / Low data. Works locked or unlocked; applies at
    /// once if Tor is running, otherwise when it starts. The app should call it
    /// only when the user changes the setting (never on its own, e.g. when a
    /// chat opens: changing the rate in response to activity would reveal it).
    pub fn set_traffic_mode(&self, mode: TrafficMode) {
        *guard(&self.mode) = mode;
        if let Some(net) = guard(&self.net).as_ref() {
            net.transport.set_profile(mode.profile());
        }
    }

    /// Our owner key: the public identity in hex (144 characters). Put it on the
    /// relay with `--owner` to see its totals from this phone. Public; reveals
    /// the account number.
    pub fn owner_key(&self) -> Result<String, UndertoneError> {
        let g = guard(&self.state);
        let u = g.as_ref().ok_or(UndertoneError::Locked)?;
        Ok(u.account.public_identity().to_bytes().iter().map(|b| format!("{b:02x}")).collect())
    }

    /// Relay totals, if the relay was started with our owner key; `None` if this
    /// account isn't its owner. Blocks on Tor: call it off the main thread.
    pub fn relay_status(&self) -> Result<Option<RelayStatus>, UndertoneError> {
        self.owner_request(OwnerCommand::Status)
    }

    /// Owner only: erases every message waiting on the relay, for everyone
    /// (each one wiped from its memory). Registrations and keys are kept.
    pub fn relay_erase_waiting(&self) -> Result<Option<RelayStatus>, UndertoneError> {
        self.owner_request(OwnerCommand::EraseWaiting)
    }

    /// Checks this phone's protections directly (files on disk, Tor, cover
    /// traffic, contacts). The app adds the checks only iOS can answer.
    pub fn security_report(&self) -> Vec<SecurityCheck> {
        let mut out = Vec::new();
        let mut check = |title: &str, passed: bool, detail: String| out.push(SecurityCheck { title: title.into(), passed, detail });

        // 1. Every database file is encrypted: an SQLCipher file starts with
        //    random salt, a plain SQLite file with "SQLite format 3\0".
        let names: Vec<String> = std::fs::read_dir(&self.dir)
            .map(|rd| rd.flatten().filter_map(|e| e.file_name().into_string().ok()).collect())
            .unwrap_or_default();
        let dbs: Vec<&String> = names.iter().filter(|n| n.starts_with("undertone.") && n.ends_with(".db")).collect();
        let plain: Vec<&&String> = dbs
            .iter()
            .filter(|n| {
                use std::io::Read;
                let mut head = [0u8; 16];
                std::fs::File::open(self.dir.join(n.as_str())).and_then(|mut f| f.read_exact(&mut head)).map(|()| &head == b"SQLite format 3\0").unwrap_or(false)
            })
            .collect();
        check(
            "Database encrypted",
            !dbs.is_empty() && plain.is_empty(),
            if dbs.is_empty() { "No database found".into() } else if plain.is_empty() { format!("{} file(s), none readable without your passphrase and this iPhone's Secure Enclave", dbs.len()) } else { format!("{} file(s) NOT encrypted", plain.len()) },
        );
        // 2. No journal files that could hold plaintext pages.
        let side: Vec<&String> = names.iter().filter(|n| n.ends_with("-wal") || n.ends_with("-shm") || n.ends_with("-journal")).collect();
        check("No leftover journal files", side.is_empty(), if side.is_empty() { "None on disk".into() } else { format!("{} found", side.len()) });

        // 3. Tor and cover traffic.
        let net = guard(&self.net).clone();
        match &net {
            Some(n) => {
                let ready = n.transport.network_ready();
                check("Tor connected (onion only)", ready, if ready { "Connected; nothing is ever sent outside Tor".into() } else { "Not connected yet; nothing is sent until it is".into() });
                let s = n.transport.stats();
                check(
                    "Cover traffic running",
                    s.ticks > 0 && s.starved == 0,
                    format!("{} packets sent, all the same size; {} late (must be 0)", s.ticks, s.starved),
                );
            }
            None => check("Tor connected (onion only)", false, "Tor isn't running (locked, or no relay set)".into()),
        }
        let mode = self.traffic_mode();
        check("Message speed", true, format!("{mode:?}: same cover traffic and privacy in every mode"));

        // 4. Contacts.
        let contacts = guard(&self.state).as_ref().and_then(|u| u.store.contacts().ok()).unwrap_or_default();
        let unverified = contacts.iter().filter(|c| !c.verified).count();
        check(
            "Contacts verified",
            unverified == 0,
            if contacts.is_empty() { "No contacts yet".into() } else if unverified == 0 { format!("All {} safety numbers compared", contacts.len()) } else { format!("{unverified} of {} not compared yet", contacts.len()) },
        );
        out
    }

    /// Tor's own status line, e.g. "Stuck at 85%: …" with the reason. For the
    /// screen shown when the Tor pill is tapped.
    pub fn tor_status_text(&self) -> String {
        match guard(&self.net).as_ref() {
            Some(n) => n.network.status_text(),
            None => "Tor isn't running (the app is locked, or no relay address was built in).".into(),
        }
    }

    /// Whether someone new may start a chat with you (default on). Off: first
    /// messages from people who aren't contacts are dropped without a trace;
    /// only people you add yourself can reach you.
    pub fn set_accept_new_contacts(&self, accept: bool) {
        guard(&self.prefs).accept_new_contacts = accept;
    }

    /// Disappearing timer for every new chat (`None` = off). Existing chats keep theirs.
    pub fn set_default_disappearing(&self, seconds: Option<u32>) {
        guard(&self.prefs).default_disappear_secs = seconds;
    }

    /// The current traffic mode.
    pub fn traffic_mode(&self) -> TrafficMode {
        *guard(&self.mode)
    }

    /// Receives callbacks for new messages and Tor status.
    pub fn set_listener(&self, listener: Arc<dyn EventListener>) {
        *guard(&self.listener) = Some(listener);
    }

    /// Our formatted account number.
    pub fn account_number(&self) -> Result<String, UndertoneError> {
        let g = guard(&self.state);
        Ok(g.as_ref().ok_or(UndertoneError::Locked)?.account.number().to_string())
    }

    /// Our invite code (public keys only; reveals our account number).
    pub fn invite_code(&self) -> Result<String, UndertoneError> {
        let g = guard(&self.state);
        let u = g.as_ref().ok_or(UndertoneError::Locked)?;
        let bundle = PreKeyBundle {
            identity: u.account.public_identity(),
            signed_prekey: u.store.signed_prekey(SPK_ID)?.ok_or(UndertoneError::Internal)?.public(),
            kem_prekey: u.store.kem_prekey(LAST_RESORT_KEM_ID)?.ok_or(UndertoneError::Internal)?.public(),
            one_time_prekey: None,
        };
        Ok(card::encode(&u.account.signed_kem_public_key(), &bundle))
    }

    /// Adds a contact from their invite code and starts a session.
    pub fn add_contact(&self, invite: String, name: String) -> Result<ContactInfo, UndertoneError> {
        let inv = card::decode(&invite)?;
        self.add_contact_from(&inv.sealed_key, &inv.bundle, &name, UndertoneError::InvalidInvite)
    }

    /// Adds a contact by account number, looking up their keys in the relay's
    /// directory over Tor. Blocks until the lookup finishes (call it off the main
    /// thread). The relay could hand out someone else's keys, so the contact
    /// stays unverified until the safety numbers are compared in person.
    pub fn add_contact_by_number(&self, account_number: String, name: String) -> Result<ContactInfo, UndertoneError> {
        let a = AccountNumber::parse(&account_number).map_err(|_| UndertoneError::NotFound)?;
        if guard(&self.state).as_ref().ok_or(UndertoneError::Locked)?.account.number() == a {
            return Err(UndertoneError::NotFound);
        }
        let net = guard(&self.net).clone().ok_or(UndertoneError::NotConnected)?;
        let found = self.block_on_limited(RELAY_REQUEST_LIMIT, net.transport.fetch_bundle(a))?.map_err(|_| UndertoneError::NotConnected)?;
        let d = found.ok_or(UndertoneError::NotFound)?;
        self.add_contact_from(&d.sealed_sender_key, &d.bundle, &name, UndertoneError::NotFound)
    }

    /// Contacts, by name.
    pub fn contacts(&self) -> Result<Vec<ContactInfo>, UndertoneError> {
        let g = guard(&self.state);
        Ok(g.as_ref().ok_or(UndertoneError::Locked)?.store.contacts()?.iter().map(info).collect())
    }

    /// The 60-digit safety number with a contact (12 groups of 5).
    pub fn safety_number(&self, account_number: String) -> Result<String, UndertoneError> {
        let a = parse_account(&account_number)?;
        let g = guard(&self.state);
        let u = g.as_ref().ok_or(UndertoneError::Locked)?;
        let c = u.store.contact(a)?.ok_or(UndertoneError::UnknownContact)?;
        Ok(u.account.safety_number(&c.identity).to_string())
    }

    /// Marks the safety number as compared (or not).
    pub fn set_verified(&self, account_number: String, verified: bool) -> Result<(), UndertoneError> {
        self.update_contact(&account_number, |c| c.verified = verified)
    }

    /// Sets the disappearing-message timer (`None` = off).
    pub fn set_disappearing(&self, account_number: String, seconds: Option<u32>) -> Result<(), UndertoneError> {
        self.update_contact(&account_number, |c| c.disappear_after_secs = seconds)
    }

    /// Renames a contact (the name stays on this phone).
    pub fn rename_contact(&self, account_number: String, name: String) -> Result<(), UndertoneError> {
        let clean: String = name.chars().filter(|c| !c.is_control()).take(60).collect();
        self.update_contact(&account_number, |c| c.name = clean)
    }

    /// Encrypts and queues a message. `text` (UTF-8) is wiped after use. It goes
    /// out on the next cover-traffic tick (after the one-tick hold).
    pub fn send_message(&self, account_number: String, text: Vec<u8>) -> Result<(), UndertoneError> {
        let text = Zeroizing::new(text);
        let net = guard(&self.net).clone().ok_or(UndertoneError::NotConnected)?;
        let a = parse_account(&account_number)?;
        let envelope = self.compose(a, &text)?;
        net.transport.send(a, envelope).map_err(|_| UndertoneError::NotConnected)
    }

    /// Messages with a contact, oldest first. Expired ones are deleted first.
    pub fn messages(&self, account_number: String) -> Result<Vec<MessageItem>, UndertoneError> {
        let a = parse_account(&account_number)?;
        let g = guard(&self.state);
        let u = g.as_ref().ok_or(UndertoneError::Locked)?;
        u.store.purge_expired(now())?;
        Ok(u.store
            .messages(a)?
            .into_iter()
            .map(|m| MessageItem {
                id: m.id,
                outgoing: m.outgoing,
                text: String::from_utf8_lossy(&m.body).into_owned(),
                at: m.at,
                expires_at: m.expires_at,
            })
            .collect())
    }

    /// Deletes one message (zeroed in the database file at once).
    pub fn delete_message(&self, id: i64) -> Result<(), UndertoneError> {
        let g = guard(&self.state);
        g.as_ref().ok_or(UndertoneError::Locked)?.store.delete_message(id)?;
        Ok(())
    }

    /// Deletes a contact, its session and every message.
    pub fn delete_contact(&self, account_number: String) -> Result<(), UndertoneError> {
        let a = parse_account(&account_number)?;
        {
            let mut g = guard(&self.state);
            let u = g.as_mut().ok_or(UndertoneError::Locked)?;
            u.store.delete_contact(a)?;
            u.losing.remove(&a);
        }
        self.refresh_cover_contacts();
        Ok(())
    }

    /// Crypto-erasure: copies live data under a brand-new Secure Enclave key and
    /// destroys the old one. Call after deletions.
    pub fn secure_compact(&self, passphrase: Vec<u8>) -> Result<(), UndertoneError> {
        let pass = Zeroizing::new(passphrase);
        let pass = std::str::from_utf8(&pass).map_err(|_| UndertoneError::Unlock)?;
        let mut g = guard(&self.state);
        g.as_mut().ok_or(UndertoneError::Locked)?.store.secure_compact_with_passphrase(&mut OsRng, pass)?;
        Ok(())
    }

    /// Starts Tor (Arti) and the transport. `onion` is the relay's v3 address.
    /// Directories must be in the app container, excluded from backup.
    pub fn start_tor(&self, onion: String, port: u16, state_dir: String, cache_dir: String) -> Result<(), UndertoneError> {
        let onion = OnionAddress::parse(&onion).map_err(|_| UndertoneError::NotConnected)?;
        let (account, contacts) = {
            let g = guard(&self.state);
            let u = g.as_ref().ok_or(UndertoneError::Locked)?;
            (u.account.clone(), recipients(&u.store)?)
        };
        let _rt = self.runtime.enter();
        let cfg = MobileTorConfig::new(state_dir.into(), cache_dir.into());
        let network = Arc::new(TorNetwork::new(&cfg, onion, port).map_err(|_| UndertoneError::NotConnected)?);
        let (transport, mut incoming) =
            Transport::start(network.clone(), account, contacts, self.traffic_mode().profile(), MAX_QUEUE).map_err(|_| UndertoneError::Internal)?;
        transport.set_publisher(Arc::new(Publisher { state: self.state.clone() }));
        let tor = SupervisorControl::new();
        let net = Arc::new(Net { transport, network: network.clone(), tor: tor.clone() });
        if let Some(old) = guard(&self.net).replace(net.clone()) {
            old.tor.stop();
            old.transport.shutdown();
        }

        let listener = self.listener.clone();
        // Not a single attempt: retried with backoff until connected, and
        // reconnected if the network drops, until the app locks.
        self.runtime.spawn(supervise(network.clone(), tor, SupervisorTiming::default(), move |ready, progress| {
            notify_tor(&listener, ready, progress);
        }));
        let state = self.state.clone();
        let prefs = self.prefs.clone();
        let listener = self.listener.clone();
        self.runtime.spawn(async move {
            while let Some(d) = incoming.recv().await {
                let Some(got) = ingest(&state, &prefs, d.envelope.as_slice()) else { continue };
                if got.new_contact {
                    // We can read them but can't answer until we have their Sealed
                    // Sender key: look it up (own isolated circuit) in the background.
                    let (state, net) = (state.clone(), net.clone());
                    tokio::spawn(async move {
                        if let Ok(Some(d)) = net.transport.fetch_bundle(got.from).await
                            && learn_key(&state, &d)
                            && let Some(rs) = guard(&state).as_ref().and_then(|u| recipients(&u.store).ok())
                        {
                            net.transport.set_contacts(rs);
                        }
                    });
                }
                let l = guard(&listener).clone();
                if let Some(l) = l {
                    l.on_message(got.from.to_string());
                }
            }
        });
        Ok(())
    }
}

const ERROR_FILE: &str = "last-error.txt";

/// Records an internal error (a Rust panic: source location and message) in the
/// app's data folder, so the next launch can show it. Panics in background tasks
/// no longer close the app (the release build unwinds); this keeps them visible.
fn install_error_recorder(dir: PathBuf) {
    // The panic hook is process-wide; it writes to every engine's folder (the
    // app has one engine; tests create many).
    static DIRS: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
    static ONCE: std::sync::Once = std::sync::Once::new();
    {
        let mut dirs = guard(&DIRS);
        if !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    ONCE.call_once(|| {
        std::panic::set_hook(Box::new(|info| {
            let thread = std::thread::current();
            let text = format!("{} (thread {})", info, thread.name().unwrap_or("unnamed"));
            for d in guard(&DIRS).iter() {
                let _ = std::fs::write(d.join(ERROR_FILE), &text);
            }
        }));
    });
}

fn notify_tor(listener: &Mutex<Option<Arc<dyn EventListener>>>, ready: bool, progress: f32) {
    let l = guard(listener).clone();
    if let Some(l) = l {
        l.on_tor_status(ready, progress);
    }
}

/// Verified Sealed Sender recipients for every contact (cover traffic goes to them).
fn recipients(store: &Store<'static, Keys>) -> Result<Vec<VerifiedRecipient>, UndertoneError> {
    let mut out = Vec::new();
    for c in store.contacts()? {
        if let Some(k) = store.contact_key(c.identity.account)?
            && let Ok(r) = VerifiedRecipient::new(&c.identity, &k)
        {
            out.push(r);
        }
    }
    Ok(out)
}

/// A message that was stored.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Ingested {
    pub(crate) from: AccountNumber,
    /// The sender wasn't a contact: they were added, unverified, from this
    /// first message, and their Sealed Sender key still has to be looked up.
    pub(crate) new_contact: bool,
}

/// Opens an envelope from our mailbox and stores the message. Cover traffic,
/// anything that doesn't decrypt, and a known number with different keys are
/// dropped silently. Someone new is accepted only with a valid first message
/// (a PQXDH start against our published prekeys), and becomes an unverified contact.
fn ingest(state: &Mutex<Option<Unlocked>>, prefs: &Mutex<Prefs>, envelope: &[u8]) -> Option<Ingested> {
    let prefs = *guard(prefs);
    let mut g = guard(state);
    let u = g.as_mut()?;
    let opened = sealed_sender::open(&u.account, envelope).ok()?;
    if is_cover(&opened.content) {
        return None;
    }
    let sender = opened.sender.clone();
    let wire = opened.content.as_slice();
    let (contact, new_contact) = match u.store.contact(sender.account).ok()? {
        Some(c) if c.identity == sender => (c, false),
        Some(_) => return None,
        None if prefs.accept_new_contacts && Session::is_first_message(wire) && sender.account != u.account.number() => {
            let digits = sender.account.to_string();
            let tail: String = digits.chars().filter(char::is_ascii_digit).skip(12).collect();
            (Contact { identity: sender.clone(), name: format!("New contact ·{tail}"), verified: false, disappear_after_secs: prefs.default_disappear_secs }, true)
        }
        None => return None,
    };
    let plaintext = decrypt_from(u, &sender, wire)?;
    if new_contact {
        // Saved only once the first message has decrypted (and its one-time
        // keys were consumed), so junk can't create contacts.
        u.store.save_contact(&contact).ok()?;
    }
    let at = now();
    let expires = contact.disappear_after_secs.map(|s| at + u64::from(s));
    u.store.insert_message(sender.account, false, &plaintext, at, expires).ok()?;
    Some(Ingested { from: sender.account, new_contact })
}

/// Saves a contact's Sealed Sender key from a directory lookup, if it belongs to
/// the identity we already have for them. Returns true if saved.
fn learn_key(state: &Mutex<Option<Unlocked>>, d: &DirectoryBundle) -> bool {
    let g = guard(state);
    let Some(u) = g.as_ref() else { return false };
    let id = &d.bundle.identity;
    let Ok(Some(c)) = u.store.contact(id.account) else { return false };
    c.identity == *id
        && VerifiedRecipient::new(id, &d.sealed_sender_key).is_ok()
        && u.store.save_contact_key(id.account, &d.sealed_sender_key).is_ok()
}

/// Hands our public prekeys to the transport, which keeps the relay's directory
/// stocked. Private halves are generated and saved here first, in the encrypted
/// store; only public keys leave.
struct Publisher {
    state: Arc<Mutex<Option<Unlocked>>>,
}

/// One-time key ids are random (never 0 or the fixed ids of the long-lived keys),
/// so a relay can't tell how many keys an account has ever published.
fn fresh_id(taken: impl Fn(u32) -> bool) -> Option<u32> {
    (0..16).map(|_| OsRng.next_u32()).find(|&id| id > LAST_RESORT_KEM_ID.max(SPK_ID) && !taken(id))
}

impl PrekeyPublisher for Publisher {
    fn entry(&self) -> Option<(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic)> {
        let g = guard(&self.state);
        let u = g.as_ref()?;
        let spk = u.store.signed_prekey(SPK_ID).ok()??.public();
        let lr = u.store.kem_prekey(LAST_RESORT_KEM_ID).ok()??.public();
        Some((u.account.signed_kem_public_key(), spk, lr))
    }

    fn one_time(&self, x25519: usize, ml_kem: usize) -> (Vec<OneTimePreKeyPublic>, Vec<KemPreKeyPublic>) {
        let g = guard(&self.state);
        let Some(u) = g.as_ref() else { return (Vec::new(), Vec::new()) };
        let mut opks = Vec::with_capacity(x25519);
        for _ in 0..x25519 {
            let Some(id) = fresh_id(|id| u.store.one_time_prekey(id).ok().flatten().is_some()) else { break };
            let k = OneTimePreKey::generate(&mut OsRng, id);
            if u.store.add_one_time_prekey(&k).is_err() {
                break;
            }
            opks.push(k.public());
        }
        let mut kems = Vec::with_capacity(ml_kem);
        for _ in 0..ml_kem {
            let Some(id) = fresh_id(|id| u.store.kem_prekey(id).ok().flatten().is_some()) else { break };
            let k = KemPreKey::generate(&mut OsRng, &u.account, id, false);
            if u.store.add_kem_prekey(&k).is_err() {
                break;
            }
            kems.push(k.public());
        }
        (opks, kems)
    }
}

fn decrypt_from(u: &mut Unlocked, sender: &PublicIdentity, wire: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    let a = sender.account;
    // 1. The current session.
    if let Some(mut s) = u.store.load_session(a).ok()?
        && let Ok(pt) = s.decrypt(&mut OsRng, sender, wire)
    {
        u.store.save_session(&s).ok()?;
        return Some(pt);
    }
    // 2. A session that lost a simultaneous start (messages already in flight).
    if let Some(s) = u.losing.get_mut(&a)
        && let Ok(pt) = s.decrypt(&mut OsRng, sender, wire)
    {
        return Some(pt);
    }
    // 3. A new session started by them.
    if !Session::is_first_message(wire) {
        return None;
    }
    let account = u.account.clone();
    let (theirs, pt) = Session::accept(&mut OsRng, &account, &mut u.store, sender, wire).ok()?;
    let ours = u.store.load_session(a).ok()?;
    // Both sides started at once: the session started by the smaller identity
    // wins on both phones; the other is kept in memory just to read its messages.
    let we_win = ours.as_ref().is_some_and(Session::is_awaiting_reply)
        && account.public_identity().to_bytes() < sender.to_bytes();
    if we_win {
        u.losing.insert(a, theirs);
    } else {
        u.store.save_session(&theirs).ok()?;
        u.losing.remove(&a);
    }
    Some(pt)
}

impl Engine {
    /// Runs `fut` on the engine's runtime from a caller's (Swift) thread, giving
    /// up after `limit`. The timer must be created *inside* the runtime: building
    /// `tokio::time::timeout` outside it panics ("no reactor running"), which
    /// crashed the app as soon as Tor connected.
    fn block_on_limited<F: std::future::Future>(&self, limit: std::time::Duration, fut: F) -> Result<F::Output, UndertoneError> {
        self.runtime.block_on(async move { tokio::time::timeout(limit, fut).await }).map_err(|_| UndertoneError::NotConnected)
    }

    fn owner_request(&self, command: OwnerCommand) -> Result<Option<RelayStatus>, UndertoneError> {
        let net = guard(&self.net).clone().ok_or(UndertoneError::NotConnected)?;
        let r = self.block_on_limited(RELAY_REQUEST_LIMIT, net.transport.owner_request(command))?.map_err(|_| UndertoneError::NotConnected)?;
        Ok(r.map(RelayStatus::from))
    }

    /// Verifies and saves a contact and starts a session with them. `bad` is
    /// the error for keys that don't check out.
    fn add_contact_from(
        &self,
        sealed_key: &SignedKemPublicKey,
        bundle: &PreKeyBundle,
        name: &str,
        bad: UndertoneError,
    ) -> Result<ContactInfo, UndertoneError> {
        let contact = {
            let mut g = guard(&self.state);
            let u = g.as_mut().ok_or(UndertoneError::Locked)?;
            let id = bundle.identity.clone();
            if id.account == u.account.number() {
                return Err(bad);
            }
            // Both checks verify every signature against the identity in the bundle.
            if VerifiedRecipient::new(&id, sealed_key).is_err() {
                return Err(bad);
            }
            let Ok(session) = Session::initiate(&mut OsRng, &u.account, &id, bundle) else { return Err(bad) };
            let existing = u.store.contact(id.account)?;
            if existing.as_ref().is_some_and(|c| c.identity != id) {
                // Same account number, different keys: never silently replace.
                return Err(bad);
            }
            let clean: String = name.chars().filter(|c| !c.is_control()).take(60).collect();
            let c = Contact {
                identity: id.clone(),
                name: if clean.trim().is_empty() { "Contact".into() } else { clean },
                verified: existing.as_ref().is_some_and(|c| c.verified),
                disappear_after_secs: match existing {
                    Some(c) => c.disappear_after_secs,
                    None => guard(&self.prefs).default_disappear_secs,
                },
            };
            u.store.save_contact(&c)?;
            u.store.save_contact_key(id.account, sealed_key)?;
            if u.store.load_session(id.account)?.is_none() {
                u.store.save_session(&session)?;
            }
            c
        };
        self.refresh_cover_contacts();
        Ok(info(&contact))
    }

    fn update_contact(&self, account_number: &str, f: impl FnOnce(&mut Contact)) -> Result<(), UndertoneError> {
        let a = parse_account(account_number)?;
        let g = guard(&self.state);
        let u = g.as_ref().ok_or(UndertoneError::Locked)?;
        let mut c = u.store.contact(a)?.ok_or(UndertoneError::UnknownContact)?;
        f(&mut c);
        u.store.save_contact(&c)?;
        Ok(())
    }

    fn refresh_cover_contacts(&self) {
        let rs = {
            let g = guard(&self.state);
            g.as_ref().and_then(|u| recipients(&u.store).ok())
        };
        if let (Some(rs), Some(net)) = (rs, guard(&self.net).as_ref()) {
            net.transport.set_contacts(rs);
        }
    }

    /// Encrypts (session), seals (Sealed Sender) and records an outgoing message.
    pub(crate) fn compose(&self, to: AccountNumber, text: &[u8]) -> Result<Vec<u8>, UndertoneError> {
        let mut g = guard(&self.state);
        let u = g.as_mut().ok_or(UndertoneError::Locked)?;
        let contact = u.store.contact(to)?.ok_or(UndertoneError::UnknownContact)?;
        let key = u.store.contact_key(to)?.ok_or(UndertoneError::UnknownContact)?;
        let recipient = VerifiedRecipient::new(&contact.identity, &key)?;
        let mut session = u.store.load_session(to)?.ok_or(UndertoneError::UnknownContact)?;
        if text.len() > session.max_plaintext() {
            return Err(UndertoneError::TooLong);
        }
        let wire = session.encrypt(text)?;
        let envelope = sealed_sender::seal(&u.account, &recipient, &wire)?;
        u.store.save_session(&session)?;
        let at = now();
        let expires = contact.disappear_after_secs.map(|s| at + u64::from(s));
        u.store.insert_message(to, true, text, at, expires)?;
        Ok(envelope)
    }

    /// Test hook: deliver an envelope as if fetched from the mailbox.
    #[cfg(test)]
    pub(crate) fn ingest_for_tests(&self, envelope: &[u8]) -> Option<AccountNumber> {
        ingest(&self.state, &self.prefs, envelope).map(|i| i.from)
    }

    /// Test hook: what a relay holding our published keys would hand out
    /// (the server's own logic is tested in `server/`).
    #[cfg(test)]
    #[allow(clippy::unwrap_used)]
    pub(crate) fn directory_bundle_for_tests(&self, with_one_time: bool) -> DirectoryBundle {
        let p = Publisher { state: self.state.clone() };
        let (sealed_sender_key, signed_prekey, last_resort) = p.entry().unwrap();
        let (mut opks, mut kems) = if with_one_time { p.one_time(1, 1) } else { (Vec::new(), Vec::new()) };
        let identity = guard(&self.state).as_ref().unwrap().account.public_identity();
        DirectoryBundle {
            sealed_sender_key,
            bundle: PreKeyBundle { identity, signed_prekey, kem_prekey: kems.pop().unwrap_or(last_resort), one_time_prekey: opks.pop() },
        }
    }

    #[cfg(test)]
    pub(crate) fn add_contact_from_directory_for_tests(&self, d: &DirectoryBundle, name: &str) -> Result<ContactInfo, UndertoneError> {
        self.add_contact_from(&d.sealed_sender_key, &d.bundle, name, UndertoneError::NotFound)
    }

    #[cfg(test)]
    pub(crate) fn ingest_full_for_tests(&self, envelope: &[u8]) -> Option<Ingested> {
        ingest(&self.state, &self.prefs, envelope)
    }

    #[cfg(test)]
    pub(crate) fn learn_key_for_tests(&self, d: &DirectoryBundle) -> bool {
        learn_key(&self.state, d)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::indexing_slicing)]
mod tests;
