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

use rand_core::OsRng;
use undertone_core::account::{Account, AccountNumber, PublicIdentity};
use undertone_core::prekeys::{KemPreKey, PreKeyBundle, PreKeyStore, SignedPreKey};
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_core::session::Session;
use undertone_core::storage::{Contact, KdfParams, Store};
use undertone_transport::driver::Transport;
use undertone_transport::network::{AnonymousNetwork, OnionAddress};
use undertone_transport::shaper::{TrafficProfile, is_cover};
use undertone_transport::tor::{MobileTorConfig, TorNetwork};
use zeroize::Zeroizing;

use crate::card;
use crate::enclave::{EnclaveKeystore, SecureEnclaveKeys};
use crate::error::UndertoneError;

const SPK_ID: u32 = 1;
const LAST_RESORT_KEM_ID: u32 = 1;
const MAX_QUEUE: usize = 256;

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
}

/// The Undertone engine.
#[derive(uniffi::Object)]
pub struct Engine {
    dir: PathBuf,
    keys: &'static Keys,
    state: Arc<Mutex<Option<Unlocked>>>,
    net: Mutex<Option<Arc<Net>>>,
    listener: Arc<Mutex<Option<Arc<dyn EventListener>>>>,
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
        }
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
        let contact = {
            let mut g = guard(&self.state);
            let u = g.as_mut().ok_or(UndertoneError::Locked)?;
            let id = inv.bundle.identity.clone();
            if id.account == u.account.number() {
                return Err(UndertoneError::InvalidInvite);
            }
            // Both checks verify every signature against the identity in the invite.
            VerifiedRecipient::new(&id, &inv.sealed_key).map_err(|_| UndertoneError::InvalidInvite)?;
            let session = Session::initiate(&mut OsRng, &u.account, &id, &inv.bundle).map_err(|_| UndertoneError::InvalidInvite)?;
            let existing = u.store.contact(id.account)?;
            if existing.as_ref().is_some_and(|c| c.identity != id) {
                // Same account number, different keys: never silently replace.
                return Err(UndertoneError::InvalidInvite);
            }
            let clean: String = name.chars().filter(|c| !c.is_control()).take(60).collect();
            let c = Contact {
                identity: id.clone(),
                name: if clean.trim().is_empty() { "Contact".into() } else { clean },
                verified: existing.as_ref().is_some_and(|c| c.verified),
                disappear_after_secs: existing.and_then(|c| c.disappear_after_secs),
            };
            u.store.save_contact(&c)?;
            u.store.save_contact_key(id.account, &inv.sealed_key)?;
            if u.store.load_session(id.account)?.is_none() {
                u.store.save_session(&session)?;
            }
            c
        };
        self.refresh_cover_contacts();
        Ok(info(&contact))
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
            Transport::start(network.clone(), account, contacts, TrafficProfile::FOREGROUND, MAX_QUEUE).map_err(|_| UndertoneError::Internal)?;
        *guard(&self.net) = Some(Arc::new(Net { transport }));

        let listener = self.listener.clone();
        let net2 = network.clone();
        self.runtime.spawn(async move {
            let bootstrap = net2.bootstrap();
            tokio::pin!(bootstrap);
            loop {
                tokio::select! {
                    _ = &mut bootstrap => {
                        notify_tor(&listener, net2.is_ready(), net2.progress());
                        break;
                    }
                    _ = tokio::time::sleep(std::time::Duration::from_secs(1)) => {
                        notify_tor(&listener, net2.is_ready(), net2.progress());
                    }
                }
            }
        });
        let state = self.state.clone();
        let listener = self.listener.clone();
        self.runtime.spawn(async move {
            while let Some(d) = incoming.recv().await {
                if let Some(from) = ingest(&state, d.envelope.as_slice()) {
                    let l = guard(&listener).clone();
                    if let Some(l) = l {
                        l.on_message(from.to_string());
                    }
                }
            }
        });
        Ok(())
    }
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
        if let Some(k) = store.contact_key(c.identity.account)? {
            if let Ok(r) = VerifiedRecipient::new(&c.identity, &k) {
                out.push(r);
            }
        }
    }
    Ok(out)
}

/// Opens an envelope from our mailbox and stores the message. Returns the
/// sender if it was a real message from a known contact. Cover, strangers and
/// anything that doesn't decrypt are dropped silently.
fn ingest(state: &Mutex<Option<Unlocked>>, envelope: &[u8]) -> Option<AccountNumber> {
    let mut g = guard(state);
    let u = g.as_mut()?;
    let opened = sealed_sender::open(&u.account, envelope).ok()?;
    if is_cover(&opened.content) {
        return None;
    }
    let sender = opened.sender.clone();
    let contact = u.store.contact(sender.account).ok()??;
    if contact.identity != sender {
        return None;
    }
    let wire = opened.content.as_slice();
    let plaintext = decrypt_from(u, &sender, wire)?;
    let at = now();
    let expires = contact.disappear_after_secs.map(|s| at + u64::from(s));
    u.store.insert_message(sender.account, false, &plaintext, at, expires).ok()?;
    Some(sender.account)
}

fn decrypt_from(u: &mut Unlocked, sender: &PublicIdentity, wire: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    let a = sender.account;
    // 1. The current session.
    if let Some(mut s) = u.store.load_session(a).ok()? {
        if let Ok(pt) = s.decrypt(&mut OsRng, sender, wire) {
            u.store.save_session(&s).ok()?;
            return Some(pt);
        }
    }
    // 2. A session that lost a simultaneous start (messages already in flight).
    if let Some(s) = u.losing.get_mut(&a) {
        if let Ok(pt) = s.decrypt(&mut OsRng, sender, wire) {
            return Some(pt);
        }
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
        ingest(&self.state, envelope)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::indexing_slicing)]
mod tests;
