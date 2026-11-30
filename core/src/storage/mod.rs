//! Encrypted local storage: SQLCipher, keyed by Argon2id *and* a hardware key.
//!
//! ```text
//! pass_key      = Argon2id(NFKC(passphrase), salt, 64 MiB / t=3 / p=4)
//! device_secret = 32 random bytes, stored only wrapped by the hardware keystore
//! db_key        = HKDF-SHA-256(pass_key ‖ device_secret, info = generation ‖ alias)
//! database      = SQLCipher 4 (AES-256-CBC + HMAC-SHA-512 per page), raw db_key
//! ```
//! Opening needs **both** factors. With only the files, an attacker can't test
//! passphrase guesses offline, because every guess also needs this device's
//! hardware. With the device but not the passphrase, they face Argon2id plus the
//! hardware's own rate limits. Every failure is the same [`Error::Unlock`].
//!
//! ## Nothing lingers after deletion
//! 1. `secure_delete = ON`: SQLite overwrites deleted rows, freed pages and old
//!    overflow chains with zeros before writing them. That covers deleted messages,
//!    and the old ratchet state each time a session is saved (an `UPDATE` frees
//!    the old value). Tests decrypt every page of the file to prove it.
//! 2. `journal_mode = DELETE` (not WAL, which keeps old pages in the main file until
//!    a checkpoint), `temp_store = MEMORY` (no temp files), `cipher_memory_security`
//!    (SQLCipher wipes memory it frees).
//! 3. **Crypto-erasure** with [`Store::secure_compact`]. Flash storage and
//!    copy-on-write filesystems (APFS, F2FS, Btrfs) can keep old copies of blocks
//!    that no software overwrite reaches. Those copies are encrypted, so compaction
//!    copies the live data into a fresh file under a brand-new key and then
//!    **destroys the old hardware key**. Every old copy, wherever the flash
//!    controller left it, becomes undecryptable. Run it after deletions and
//!    periodically.
//!
//! ## Keys in memory
//! Every key (stretched passphrase, device secret, database key) lives in a
//! [`SecretKey`]: a heap box inside `Zeroizing`. Moving it moves only the pointer,
//! so there is exactly one copy of the bytes, and it is wiped on drop. (A plain
//! `Zeroizing<[u8; 32]>` is copied on every move, and the stale copies are never
//! wiped.)
//!
//! The stretched passphrase is cached only so compaction can run without asking
//! again. The platform layer must call:
//! * [`Store::on_background`] when the app leaves the foreground (Android
//!   `ProcessLifecycleOwner` `ON_STOP`; iOS `sceneDidEnterBackground` /
//!   `applicationDidEnterBackground`). This wipes the cached key; the database
//!   stays open so messages can still be received.
//! * [`Store::lock`] when the user locks the app, the auto-lock timer fires, or the
//!   device locks (iOS `protectedDataWillBecomeUnavailable`; Android
//!   `ACTION_SCREEN_OFF` if "lock with screen" is on). This wipes the cached key
//!   *and* closes the database, which makes SQLCipher wipe the database key.
//!
//! No logging: SQLCipher's own logger is switched off, and errors carry no detail.

mod keyfile;
pub mod keystore;

use std::fmt::Write as _;
use std::fs::{self, OpenOptions};
use std::io::Write as _;
use std::path::{Path, PathBuf};

use argon2::{Algorithm, Argon2, Params, Version};
use hkdf::Hkdf;
use rand_core::CryptoRngCore;
use rusqlite::{Connection, OptionalExtension, params};
use sha2::Sha256;
use unicode_normalization::UnicodeNormalization;
use zeroize::{Zeroize, Zeroizing};

pub use keyfile::KdfParams;
use keyfile::{KeyEntry, KeyFile, sync_dir, write_atomic};
pub use keystore::HardwareKeystore;

use crate::account::{Account, AccountNumber, PublicIdentity};
use crate::prekeys::{KemPreKey, OneTimePreKey, PreKeyStore, SignedPreKey};
use crate::session::Session;
use crate::Error;

const KEYFILE: &str = "undertone.keys";
const SCHEMA_VERSION: i64 = 3;
const HKDF_SALT: &[u8] = b"undertone/v1/storage/db-key";

fn db_name(generation: u64) -> String {
    format!("undertone.{generation}.db")
}

/// A 32-byte key in a single heap allocation, wiped on drop (see [`crate::secret`]).
pub type SecretKey = crate::secret::SecretBox<32>;

pub(crate) fn new_secret_key() -> SecretKey {
    SecretKey::zeroed()
}


fn st<T>(r: rusqlite::Result<T>) -> Result<T, Error> {
    r.map_err(|_| Error::Storage)
}

fn i64_of(v: u64) -> Result<i64, Error> {
    i64::try_from(v).map_err(|_| Error::Malformed)
}

/// A contact in the address book.
#[derive(Clone, Debug, PartialEq)]
pub struct Contact {
    /// Their identity (account number + keys).
    pub identity: PublicIdentity,
    /// A name only this device knows.
    pub name: String,
    /// Whether the safety number was compared.
    pub verified: bool,
    /// Disappearing-message timer for this chat, in seconds (`None` = off).
    pub disappear_after_secs: Option<u32>,
}

/// A stored message.
pub struct StoredMessage {
    /// Row id.
    pub id: i64,
    /// The contact's account number.
    pub contact: AccountNumber,
    /// True if we sent it.
    pub outgoing: bool,
    /// Message body. Wiped from memory on drop.
    pub body: Zeroizing<Vec<u8>>,
    /// Unix time (seconds) it was sent or received.
    pub at: u64,
    /// Unix time (seconds) after which it must be deleted, if disappearing.
    pub expires_at: Option<u64>,
    /// Message id shared by both phones (replies, edits, deletes and reactions
    /// refer to it). `None` for messages from before ids existed.
    pub uid: Option<[u8; 16]>,
    /// The message this one replies to.
    pub reply_to: Option<[u8; 16]>,
    /// Outgoing: 0 sent, 1 delivered, 2 read.
    pub status: u8,
    /// The sender edited it.
    pub edited: bool,
    /// Our reaction.
    pub my_reaction: Option<String>,
    /// Their reaction.
    pub their_reaction: Option<String>,
    /// Incoming: we've seen it.
    pub read: bool,
}

/// A Saved Messages note: (id, body, unix seconds).
pub type Note = (i64, Zeroizing<Vec<u8>>, u64);

/// Per-chat flags and the contact's shared name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContactFlags {
    /// Whose.
    pub account: AccountNumber,
    /// Pinned to the top.
    pub pinned: bool,
    /// The name they share.
    pub profile_name: Option<String>,
    /// Hidden in Archived.
    pub archived: bool,
    /// Blocked: messages dropped.
    pub blocked: bool,
}

/// A message to store (see [`Store::insert_chat_message`]).
pub struct NewMessage<'a> {
    /// Contact.
    pub contact: AccountNumber,
    /// We sent it.
    pub outgoing: bool,
    /// Text.
    pub body: &'a [u8],
    /// Unix seconds.
    pub at: u64,
    /// When it disappears.
    pub expires_at: Option<u64>,
    /// Shared message id.
    pub uid: Option<[u8; 16]>,
    /// Replied-to message id.
    pub reply_to: Option<[u8; 16]>,
    /// Already seen (always true for outgoing).
    pub read: bool,
}

const MESSAGE_COLUMNS: &str = "id, contact, outgoing, body, at, expires_at, uid, reply_to, status, edited, my_reaction, their_reaction, read";

fn uid_of(v: Option<Vec<u8>>) -> Option<[u8; 16]> {
    v.and_then(|b| <[u8; 16]>::try_from(b.as_slice()).ok())
}

fn message_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<StoredMessage> {
    let contact: i64 = r.get(1)?;
    let at: i64 = r.get(4)?;
    let exp: Option<i64> = r.get(5)?;
    let bad = |i| rusqlite::Error::IntegralValueOutOfRange(i, 0);
    Ok(StoredMessage {
        id: r.get(0)?,
        contact: u64::try_from(contact).ok().and_then(|c| AccountNumber::from_u64(c).ok()).ok_or_else(|| bad(1))?,
        outgoing: r.get(2)?,
        body: Zeroizing::new(r.get::<_, Vec<u8>>(3)?),
        at: u64::try_from(at).map_err(|_| bad(4))?,
        expires_at: exp.map(u64::try_from).transpose().map_err(|_| bad(5))?,
        uid: uid_of(r.get(6)?),
        reply_to: uid_of(r.get(7)?),
        status: u8::try_from(r.get::<_, i64>(8)?).unwrap_or(0),
        edited: r.get(9)?,
        my_reaction: r.get(10)?,
        their_reaction: r.get(11)?,
        read: r.get(12)?,
    })
}

impl core::fmt::Debug for StoredMessage {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("StoredMessage(<redacted>)")
    }
}

#[cfg(test)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum CrashAfter {
    PendingWritten,
    Exported,
    Switched,
}

/// The unlocked encrypted store.
pub struct Store<'k, K: HardwareKeystore + ?Sized> {
    dir: PathBuf,
    conn: Connection,
    keyfile: KeyFile,
    /// Argon2id output, cached while in the foreground so compaction doesn't have
    /// to ask for the passphrase. `None` after [`Store::on_background`].
    pass_key: Option<SecretKey>,
    keystore: &'k K,
    #[cfg(test)]
    db_key: SecretKey,
    #[cfg(test)]
    wiped_to_zero: bool,
    #[cfg(test)]
    fail_at: Option<CrashAfter>,
}

impl<K: HardwareKeystore + ?Sized> core::fmt::Debug for Store<'_, K> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("Store(<unlocked>)")
    }
}

/* ------------------------------ key material ------------------------------ */

fn new_alias<R: CryptoRngCore + ?Sized>(rng: &mut R) -> String {
    let mut b = [0u8; 12];
    rng.fill_bytes(&mut b);
    let mut s = String::from("undertone-db-");
    for x in b {
        let _ = write!(s, "{x:02x}");
    }
    s
}

fn derive_pass_key(passphrase: &str, salt: &[u8; 16], kdf: KdfParams) -> Result<SecretKey, Error> {
    kdf.check()?;
    // NFKC so the same passphrase typed on different keyboards gives the same key.
    let normalized = Zeroizing::new(passphrase.nfkc().collect::<String>());
    let params = Params::new(kdf.m_kib, kdf.t, kdf.p, Some(32)).map_err(|_| Error::Malformed)?;
    let mut out = new_secret_key();
    // argon2 is built with its `zeroize` feature, so its 64 MiB of working
    // memory is wiped too.
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(normalized.as_bytes(), salt, out.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    Ok(out)
}

fn derive_db_key(pass_key: &[u8; 32], device_secret: &[u8; 32], entry: &KeyEntry) -> Result<SecretKey, Error> {
    let mut ikm = Zeroizing::new([0u8; 64]);
    let (a, b) = ikm.split_at_mut(32);
    a.copy_from_slice(pass_key);
    b.copy_from_slice(device_secret);
    let mut info = Vec::with_capacity(16 + entry.alias.len());
    info.extend_from_slice(b"sqlcipher-v4/");
    info.extend_from_slice(&entry.generation.to_be_bytes());
    info.extend_from_slice(entry.alias.as_bytes());
    let mut key = new_secret_key();
    Hkdf::<Sha256>::new(Some(HKDF_SALT), ikm.as_slice())
        .expand(&info, key.as_mut_slice())
        .map_err(|_| Error::Malformed)?;
    Ok(key)
}

/// SQLCipher raw-key literal `x'…'`, wiped on drop.
fn raw_key_literal(key: &[u8; 32]) -> Zeroizing<String> {
    let mut s = Zeroizing::new(String::with_capacity(67));
    s.push_str("x'");
    for b in key {
        let _ = write!(s, "{b:02X}");
    }
    s.push('\'');
    s
}

/* ------------------------------- connections ------------------------------ */

fn apply_pragmas(conn: &Connection, schema: &str) -> Result<(), Error> {
    st(conn.execute_batch(&format!(
        "PRAGMA {schema}.secure_delete = ON;
         PRAGMA {schema}.journal_mode = DELETE;"
    )))?;
    let on: i64 = st(conn.query_row(&format!("PRAGMA {schema}.secure_delete"), [], |r| r.get(0)))?;
    let mode: String = st(conn.query_row(&format!("PRAGMA {schema}.journal_mode"), [], |r| r.get(0)))?;
    if on != 1 || !mode.eq_ignore_ascii_case("delete") {
        return Err(Error::Storage);
    }
    Ok(())
}

/// Opens (or creates) an SQLCipher database with a raw key and hardens it.
/// Wrong key → [`Error::Unlock`].
fn open_connection(path: &Path, key: &[u8; 32]) -> Result<Connection, Error> {
    let conn = st(Connection::open(path))?;
    // Before anything else: SQLCipher must not log, and must wipe freed memory.
    st(conn.execute_batch("PRAGMA cipher_log_level = NONE; PRAGMA cipher_memory_security = ON;"))?;
    let lit = raw_key_literal(key);
    let mut sql = Zeroizing::new(String::with_capacity(80));
    sql.push_str("PRAGMA key = \"");
    sql.push_str(&lit);
    sql.push_str("\";");
    st(conn.execute_batch(&sql))?;
    // Refuse to run on plain SQLite, which would silently ignore the key and write
    // everything in the clear.
    let version: Option<String> = st(conn.query_row("PRAGMA cipher_version", [], |r| r.get(0)).optional())?;
    if version.is_none_or(|v| v.is_empty()) {
        return Err(Error::Storage);
    }
    // The first real read checks the key (SQLCipher verifies page 1's HMAC).
    conn.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get::<_, i64>(0))
        .map_err(|_| Error::Unlock)?;
    st(conn.execute_batch(
        "PRAGMA temp_store = MEMORY;
         PRAGMA foreign_keys = ON;
         PRAGMA trusted_schema = OFF;",
    ))?;
    apply_pragmas(&conn, "main")?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), Error> {
    st(conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS account (id INTEGER PRIMARY KEY CHECK (id = 1), secret BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS contacts (
             account INTEGER PRIMARY KEY,
             identity BLOB NOT NULL,
             name TEXT NOT NULL DEFAULT '',
             verified INTEGER NOT NULL DEFAULT 0,
             disappear_secs INTEGER);
         CREATE TABLE IF NOT EXISTS contact_keys (account INTEGER PRIMARY KEY, kem_key BLOB NOT NULL, kem_sig BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS sessions (account INTEGER PRIMARY KEY, state BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS signed_prekeys (id INTEGER PRIMARY KEY, data BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS kem_prekeys (id INTEGER PRIMARY KEY, last_resort INTEGER NOT NULL, data BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS one_time_prekeys (id INTEGER PRIMARY KEY, data BLOB NOT NULL);
         CREATE TABLE IF NOT EXISTS replay (spk_id INTEGER NOT NULL, fp BLOB NOT NULL, PRIMARY KEY (spk_id, fp)) WITHOUT ROWID;
         CREATE TABLE IF NOT EXISTS messages (
             id INTEGER PRIMARY KEY,
             contact INTEGER NOT NULL,
             outgoing INTEGER NOT NULL,
             body BLOB NOT NULL,
             at INTEGER NOT NULL,
             expires_at INTEGER);
         CREATE INDEX IF NOT EXISTS messages_by_contact ON messages (contact, id);
         CREATE INDEX IF NOT EXISTS messages_by_expiry ON messages (expires_at) WHERE expires_at IS NOT NULL;",
    ))?;
    let existing: Option<i64> = st(conn
        .query_row("SELECT v FROM meta WHERE k = 'schema_version'", [], |r| r.get(0))
        .optional())?;
    let mut version = match existing {
        None => {
            st(conn.execute("INSERT INTO meta (k, v) VALUES ('schema_version', 1)", []))?;
            1
        }
        Some(v) if v > SCHEMA_VERSION => return Err(Error::Storage), // made by a newer app version
        Some(v) => v,
    };
    // Step-by-step upgrades, each in one transaction.
    if version == 1 {
        st(conn.execute_batch(
            "BEGIN;
             ALTER TABLE messages ADD COLUMN uid BLOB;
             ALTER TABLE messages ADD COLUMN reply_to BLOB;
             ALTER TABLE messages ADD COLUMN status INTEGER NOT NULL DEFAULT 0;
             ALTER TABLE messages ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
             ALTER TABLE messages ADD COLUMN my_reaction TEXT;
             ALTER TABLE messages ADD COLUMN their_reaction TEXT;
             ALTER TABLE messages ADD COLUMN read INTEGER NOT NULL DEFAULT 1;
             CREATE INDEX IF NOT EXISTS messages_by_uid ON messages (contact, uid);
             CREATE TABLE IF NOT EXISTS contact_extra (
                 account INTEGER PRIMARY KEY,
                 pinned INTEGER NOT NULL DEFAULT 0,
                 profile_name TEXT);
             UPDATE meta SET v = 2 WHERE k = 'schema_version';
             COMMIT;",
        ))?;
        version = 2;
    }
    if version == 2 {
        st(conn.execute_batch(
            "BEGIN;
             ALTER TABLE contact_extra ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
             ALTER TABLE contact_extra ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;
             CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, body BLOB NOT NULL, at INTEGER NOT NULL);
             UPDATE meta SET v = 3 WHERE k = 'schema_version';
             COMMIT;",
        ))?;
        version = 3;
    }
    debug_assert_eq!(version, SCHEMA_VERSION);
    Ok(())
}

/// Overwrites a file with zeros, syncs and deletes it. Best effort: on flash the
/// old blocks may survive, which is why compaction also destroys the key.
fn wipe_file(path: &Path) {
    if let Ok(meta) = fs::metadata(path) {
        if let Ok(mut f) = OpenOptions::new().write(true).open(path) {
            let zeros = [0u8; 64 * 1024];
            let mut left = meta.len();
            while left > 0 {
                let n = usize::try_from(left.min(zeros.len() as u64)).unwrap_or(zeros.len());
                if f.write_all(zeros.get(..n).unwrap_or(&zeros)).is_err() {
                    break;
                }
                left -= n as u64;
            }
            let _ = f.sync_all();
        }
        let _ = fs::remove_file(path);
    }
}

fn remove_wal_files(dir: &Path, generation: u64) {
    let base = dir.join(db_name(generation));
    for suffix in ["-wal", "-shm"] {
        let mut p = base.clone().into_os_string();
        p.push(suffix);
        wipe_file(Path::new(&p));
    }
}

fn wipe_db_files(dir: &Path, generation: u64) {
    let base = dir.join(db_name(generation));
    for suffix in ["", "-journal", "-wal", "-shm"] {
        let mut p = base.clone().into_os_string();
        p.push(suffix);
        wipe_file(Path::new(&p));
    }
}

/* ---------------------------------- store --------------------------------- */

impl<'k, K: HardwareKeystore + ?Sized> Store<'k, K> {
    /// Creates a new store in `dir`. Fails with [`Error::AlreadyExists`] if one is there.
    pub fn create<R: CryptoRngCore + ?Sized>(
        rng: &mut R,
        dir: &Path,
        passphrase: &str,
        keystore: &'k K,
        kdf: KdfParams,
    ) -> Result<Self, Error> {
        if passphrase.is_empty() {
            return Err(Error::Unlock);
        }
        if dir.join(KEYFILE).exists() {
            return Err(Error::AlreadyExists);
        }
        kdf.check()?;
        fs::create_dir_all(dir).map_err(|_| Error::Storage)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(dir, fs::Permissions::from_mode(0o700)).map_err(|_| Error::Storage)?;
        }
        let mut salt = [0u8; 16];
        rng.fill_bytes(&mut salt);
        let alias = new_alias(rng);
        keystore.create_key(&alias)?;
        let mut device_secret = new_secret_key();
        rng.fill_bytes(device_secret.as_mut_slice());
        let wrapped = keystore.wrap(&alias, &device_secret)?;
        let entry = KeyEntry { generation: 1, kdf, salt, alias, wrapped };
        let pass_key = derive_pass_key(passphrase, &salt, kdf)?;
        let db_key = derive_db_key(&pass_key, &device_secret, &entry)?;
        wipe_db_files(dir, 1); // leftovers from a create that crashed before the key file
        let conn = open_connection(&dir.join(db_name(1)), &db_key)?;
        init_schema(&conn)?;
        let keyfile = KeyFile { current: entry, pending: None, retired: Vec::new() };
        write_atomic(dir, KEYFILE, &keyfile.encode()?)?;
        Ok(Self {
            dir: dir.to_path_buf(),
            conn,
            keyfile,
            pass_key: Some(pass_key),
            keystore,
            #[cfg(test)]
            db_key,
            #[cfg(test)]
            wiped_to_zero: false,
            #[cfg(test)]
            fail_at: None,
        })
    }

    /// Unlocks an existing store. Needs the passphrase **and** this device's
    /// hardware key; any failure is [`Error::Unlock`]. Also finishes or rolls
    /// back a key rotation that a crash interrupted.
    pub fn open(dir: &Path, passphrase: &str, keystore: &'k K) -> Result<Self, Error> {
        let bytes = fs::read(dir.join(KEYFILE)).map_err(|_| Error::Storage)?;
        let keyfile = KeyFile::decode(&bytes)?;
        let entry = keyfile.current.clone();
        // Passphrase first, hardware second, one error for both: timing and errors
        // don't reveal which factor was wrong.
        let pass_key = derive_pass_key(passphrase, &entry.salt, entry.kdf)?;
        let device_secret = keystore.unwrap(&entry.alias, &entry.wrapped).map_err(|_| Error::Unlock)?;
        let db_key = derive_db_key(&pass_key, &device_secret, &entry)?;
        drop(device_secret);
        // We never use WAL, so a -wal or -shm file next to the database can only
        // have been planted. Remove it before SQLite looks at it (defence against
        // RUSTSEC-2026-0459 / CVE-2026-119375, a crafted -wal leaking memory).
        remove_wal_files(dir, entry.generation);
        let conn = open_connection(&dir.join(db_name(entry.generation)), &db_key)?;
        init_schema(&conn)?;
        let mut store = Self {
            dir: dir.to_path_buf(),
            conn,
            keyfile,
            pass_key: Some(pass_key),
            keystore,
            #[cfg(test)]
            db_key,
            #[cfg(test)]
            wiped_to_zero: false,
            #[cfg(test)]
            fail_at: None,
        };
        // Only after a successful unlock: a tampered key file can't make us
        // destroy hardware keys or files.
        store.recover()?;
        Ok(store)
    }

    /// Cleans up after an interrupted rotation.
    fn recover(&mut self) -> Result<(), Error> {
        let current = self.keyfile.current.clone();
        let mut changed = false;
        if let Some(p) = self.keyfile.pending.take() {
            // Rotation never committed: the half-written copy is useless.
            wipe_db_files(&self.dir, p.generation);
            if p.alias != current.alias {
                self.keystore.delete_key(&p.alias)?;
            }
            changed = true;
        }
        if !self.keyfile.retired.is_empty() {
            // Rotation committed: destroy the old keys (crypto-erasure).
            for a in std::mem::take(&mut self.keyfile.retired) {
                if a != current.alias {
                    self.keystore.delete_key(&a)?;
                }
            }
            changed = true;
        }
        // Any database file from another generation is stale.
        if let Ok(entries) = fs::read_dir(&self.dir) {
            for e in entries.flatten() {
                let name = e.file_name();
                let Some(name) = name.to_str() else { continue };
                let Some(rest) = name.strip_prefix("undertone.") else { continue };
                let Some(num) = rest.split('.').next().and_then(|n| n.parse::<u64>().ok()) else { continue };
                if num != current.generation && rest.contains(".db") {
                    wipe_db_files(&self.dir, num);
                }
            }
        }
        if changed {
            write_atomic(&self.dir, KEYFILE, &self.keyfile.encode()?)?;
        }
        Ok(())
    }

    /* --------------------------- key rotation --------------------------- */

    /// Crypto-erasure. Copies the live data into a fresh database under a new key
    /// (new hardware key, new device secret), then destroys the old hardware key.
    /// Afterwards nothing that was deleted before can be recovered from any copy
    /// of the old file, journal or flash blocks, even with the passphrase.
    ///
    /// Uses the cached passphrase key. After [`Store::on_background`] it returns
    /// [`Error::PassphraseRequired`]; use [`Store::secure_compact_with_passphrase`].
    pub fn secure_compact<R: CryptoRngCore + ?Sized>(&mut self, rng: &mut R) -> Result<(), Error> {
        let pass_key = self.pass_key.as_ref().ok_or(Error::PassphraseRequired)?.clone();
        self.rotate(rng, pass_key, None)
    }

    /// [`Store::secure_compact`] when the cached key has been wiped. The passphrase
    /// is checked against the open database first. It is *not* cached again.
    pub fn secure_compact_with_passphrase<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        passphrase: &str,
    ) -> Result<(), Error> {
        let pass_key = self.verify_passphrase(passphrase)?;
        self.rotate(rng, pass_key, None)
    }

    /// Changes the passphrase (the current one is always required). Also rotates the
    /// hardware key and compacts.
    pub fn change_passphrase<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        current_passphrase: &str,
        new_passphrase: &str,
        kdf: KdfParams,
    ) -> Result<(), Error> {
        if new_passphrase.is_empty() {
            return Err(Error::Unlock);
        }
        let pass_key = self.verify_passphrase(current_passphrase)?;
        self.rotate(rng, pass_key, Some((new_passphrase, kdf)))
    }

    /// Derives the key for `passphrase` and proves it opens the current database.
    fn verify_passphrase(&self, passphrase: &str) -> Result<SecretKey, Error> {
        let entry = &self.keyfile.current;
        let pass_key = derive_pass_key(passphrase, &entry.salt, entry.kdf)?;
        let device_secret = self.keystore.unwrap(&entry.alias, &entry.wrapped).map_err(|_| Error::Unlock)?;
        let db_key = derive_db_key(&pass_key, &device_secret, entry)?;
        drop(device_secret);
        drop(open_connection(&self.dir.join(db_name(entry.generation)), &db_key)?);
        Ok(pass_key)
    }

    /* ------------------------ lock and background ------------------------ */

    /// Call when the app leaves the foreground. Wipes the cached passphrase key
    /// at once. The database stays open, so messages can still be received.
    pub fn on_background(&mut self) {
        if let Some(mut k) = self.pass_key.take() {
            k.zeroize();
            #[cfg(test)]
            {
                self.wiped_to_zero = k.iter().all(|b| *b == 0);
            }
        }
    }

    /// Whether the stretched passphrase key is currently held in memory.
    pub fn has_cached_passphrase_key(&self) -> bool {
        self.pass_key.is_some()
    }

    /// Locks the store: wipes the cached passphrase key and closes the database,
    /// which makes SQLCipher wipe the database key. Unlocking again needs the
    /// passphrase and the hardware key.
    pub fn lock(mut self) -> LockedStore {
        self.on_background();
        LockedStore { dir: self.dir.clone() }
        // `self` drops here: the connection closes and every remaining key is wiped.
    }

    fn rotate<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        current_pass_key: SecretKey,
        new_pass: Option<(&str, KdfParams)>,
    ) -> Result<(), Error> {
        let was_cached = self.pass_key.is_some();
        let old = self.keyfile.current.clone();
        let generation = old.generation.checked_add(1).ok_or(Error::Storage)?;
        let alias = new_alias(rng);
        self.keystore.create_key(&alias)?;
        let mut device_secret = new_secret_key();
        rng.fill_bytes(device_secret.as_mut_slice());
        let wrapped = self.keystore.wrap(&alias, &device_secret)?;
        let (salt, kdf, pass_key) = match new_pass {
            Some((p, kdf)) => {
                let mut salt = [0u8; 16];
                rng.fill_bytes(&mut salt);
                let k = derive_pass_key(p, &salt, kdf)?;
                (salt, kdf, k)
            }
            None => (old.salt, old.kdf, current_pass_key),
        };
        let entry = KeyEntry { generation, kdf, salt, alias, wrapped };
        let new_key = derive_db_key(&pass_key, &device_secret, &entry)?;
        drop(device_secret);

        // 1. Record the intent, so a crash from here on can be rolled back.
        let pending = KeyFile { current: old.clone(), pending: Some(entry.clone()), retired: self.keyfile.retired.clone() };
        write_atomic(&self.dir, KEYFILE, &pending.encode()?)?;
        self.keyfile = pending;
        self.failpoint_pending()?;

        // 2. Copy the live data into a brand-new file under the new key. The copy
        //    has no free pages, so no deleted data comes along. On an ordinary
        //    failure, roll back at once (the old database is untouched).
        let new_path = self.dir.join(db_name(generation));
        if let Err(e) = self.export_to(&new_path, generation, &new_key) {
            let _ = self.recover();
            return Err(e);
        }
        self.failpoint_export()?;

        // 3. Commit: the key file now points at the new generation.
        let mut retired = self.keyfile.retired.clone();
        retired.push(old.alias.clone());
        let committed = KeyFile { current: entry, pending: None, retired };
        write_atomic(&self.dir, KEYFILE, &committed.encode()?)?;
        self.keyfile = committed;
        self.failpoint_switch()?;

        // 4. Switch connections, then destroy the old file and the old hardware key.
        let conn = open_connection(&new_path, &new_key)?;
        self.conn = conn;
        // Keep a cached key only if one was cached before (never re-cache in the background).
        self.pass_key = was_cached.then_some(pass_key);
        #[cfg(test)]
        {
            self.db_key = new_key;
        }
        wipe_db_files(&self.dir, old.generation);
        self.recover()
    }

    fn export_to(&self, new_path: &Path, generation: u64, new_key: &[u8; 32]) -> Result<(), Error> {
        wipe_db_files(&self.dir, generation);
        let path_str = new_path.to_str().ok_or(Error::Storage)?;
        let lit = raw_key_literal(new_key);
        st(self.conn.execute("ATTACH DATABASE ?1 AS rotated KEY ?2", params![path_str, lit.as_str()]))?;
        let exported = apply_pragmas(&self.conn, "rotated")
            .and_then(|()| st(self.conn.query_row("SELECT sqlcipher_export('rotated')", [], |_| Ok(()))));
        st(self.conn.execute_batch("DETACH DATABASE rotated;"))?;
        exported?;
        OpenOptions::new()
            .write(true)
            .open(new_path)
            .and_then(|f| f.sync_all())
            .map_err(|_| Error::Storage)?;
        sync_dir(&self.dir)
    }

    #[cfg(test)]
    fn failpoint_pending(&self) -> Result<(), Error> {
        if self.fail_at == Some(CrashAfter::PendingWritten) { Err(Error::Storage) } else { Ok(()) }
    }
    #[cfg(test)]
    fn failpoint_export(&self) -> Result<(), Error> {
        if self.fail_at == Some(CrashAfter::Exported) { Err(Error::Storage) } else { Ok(()) }
    }
    #[cfg(test)]
    fn failpoint_switch(&self) -> Result<(), Error> {
        if self.fail_at == Some(CrashAfter::Switched) { Err(Error::Storage) } else { Ok(()) }
    }
    #[cfg(not(test))]
    fn failpoint_pending(&self) -> Result<(), Error> {
        Ok(())
    }
    #[cfg(not(test))]
    fn failpoint_export(&self) -> Result<(), Error> {
        Ok(())
    }
    #[cfg(not(test))]
    fn failpoint_switch(&self) -> Result<(), Error> {
        Ok(())
    }

    /* ------------------------------ account ------------------------------ */

    /// Saves this device's account (all secret keys).
    pub fn save_account(&self, account: &Account) -> Result<(), Error> {
        let secret = account.to_secret_bytes();
        st(self.conn.execute(
            "INSERT INTO account (id, secret) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET secret = excluded.secret",
            [secret.as_slice()],
        ))?;
        Ok(())
    }

    /// Loads the account, if one was saved.
    pub fn load_account(&self) -> Result<Option<Account>, Error> {
        let secret: Option<Zeroizing<Vec<u8>>> = st(self
            .conn
            .query_row("SELECT secret FROM account WHERE id = 1", [], |r| r.get::<_, Vec<u8>>(0).map(Zeroizing::new))
            .optional())?;
        secret.map(|s| Account::from_secret_bytes(&s)).transpose()
    }

    /* ------------------------------ contacts ----------------------------- */

    /// Adds or updates a contact.
    pub fn save_contact(&self, c: &Contact) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO contacts (account, identity, name, verified, disappear_secs) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT (account) DO UPDATE SET identity = excluded.identity, name = excluded.name,
                 verified = excluded.verified, disappear_secs = excluded.disappear_secs",
            params![
                i64_of(c.identity.account.as_u64())?,
                c.identity.to_bytes().as_slice(),
                c.name,
                c.verified,
                c.disappear_after_secs
            ],
        ))?;
        Ok(())
    }

    /// Whether a store exists in `dir` (its key file is present). Unlocks nothing.
    pub fn exists(dir: &Path) -> bool {
        dir.join(KEYFILE).is_file()
    }

    /// Every contact, ordered by name.
    pub fn contacts(&self) -> Result<Vec<Contact>, Error> {
        let mut stmt = st(self.conn.prepare("SELECT identity, name, verified, disappear_secs FROM contacts ORDER BY name, account"))?;
        let rows = st(stmt.query_map([], |r| {
            Ok((r.get::<_, Vec<u8>>(0)?, r.get::<_, String>(1)?, r.get::<_, bool>(2)?, r.get::<_, Option<u32>>(3)?))
        }))?;
        let mut out = Vec::new();
        for row in rows {
            let (id, name, verified, disappear_after_secs) = st(row)?;
            out.push(Contact { identity: PublicIdentity::from_bytes(&id)?, name, verified, disappear_after_secs });
        }
        Ok(out)
    }

    /// Saves a contact's signed Sealed Sender key (from their invite).
    pub fn save_contact_key(&self, account: AccountNumber, key: &crate::account::SignedKemPublicKey) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO contact_keys (account, kem_key, kem_sig) VALUES (?1, ?2, ?3)
             ON CONFLICT (account) DO UPDATE SET kem_key = excluded.kem_key, kem_sig = excluded.kem_sig",
            params![i64_of(account.as_u64())?, key.key.as_slice(), key.signature.to_bytes().as_slice()],
        ))?;
        Ok(())
    }

    /// A contact's signed Sealed Sender key.
    pub fn contact_key(&self, account: AccountNumber) -> Result<Option<crate::account::SignedKemPublicKey>, Error> {
        let row: Option<(Vec<u8>, Vec<u8>)> = st(self
            .conn
            .query_row("SELECT kem_key, kem_sig FROM contact_keys WHERE account = ?1", [i64_of(account.as_u64())?], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional())?;
        row.map(|(k, sig)| {
            let key: Box<[u8; crate::account::KEM_PUBLIC_KEY_LEN]> =
                Box::new(k.as_slice().try_into().map_err(|_| Error::Malformed)?);
            let sig: [u8; 64] = sig.as_slice().try_into().map_err(|_| Error::Malformed)?;
            Ok(crate::account::SignedKemPublicKey { key, signature: ed25519_dalek::Signature::from_bytes(&sig) })
        })
        .transpose()
    }

    /// Looks up a contact.
    pub fn contact(&self, account: AccountNumber) -> Result<Option<Contact>, Error> {
        let row: Option<(Vec<u8>, String, bool, Option<u32>)> = st(self
            .conn
            .query_row(
                "SELECT identity, name, verified, disappear_secs FROM contacts WHERE account = ?1",
                [i64_of(account.as_u64())?],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional())?;
        row.map(|(id, name, verified, disappear_after_secs)| {
            Ok(Contact { identity: PublicIdentity::from_bytes(&id)?, name, verified, disappear_after_secs })
        })
        .transpose()
    }

    /// Deletes a contact with its session and every message.
    pub fn delete_contact(&mut self, account: AccountNumber) -> Result<(), Error> {
        let a = i64_of(account.as_u64())?;
        let tx = st(self.conn.transaction())?;
        st(tx.execute("DELETE FROM messages WHERE contact = ?1", [a]))?;
        st(tx.execute("DELETE FROM sessions WHERE account = ?1", [a]))?;
        st(tx.execute("DELETE FROM contact_keys WHERE account = ?1", [a]))?;
        st(tx.execute("DELETE FROM contacts WHERE account = ?1", [a]))?;
        st(tx.execute("DELETE FROM contact_extra WHERE account = ?1", [a]))?;
        st(tx.execute("DELETE FROM meta WHERE k = ?1", [format!("setting.draft.{}", account.as_u64())]))?;
        st(tx.commit())
    }

    /* ------------------------------ sessions ----------------------------- */

    /// Saves a session. The previous state (old ratchet keys) is overwritten.
    pub fn save_session(&self, session: &Session) -> Result<(), Error> {
        save_session_on(&self.conn, session)
    }

    /// Loads the session with a contact.
    pub fn load_session(&self, account: AccountNumber) -> Result<Option<Session>, Error> {
        let state: Option<Zeroizing<Vec<u8>>> = st(self
            .conn
            .query_row("SELECT state FROM sessions WHERE account = ?1", [i64_of(account.as_u64())?], |r| {
                r.get::<_, Vec<u8>>(0).map(Zeroizing::new)
            })
            .optional())?;
        state.map(|s| Session::from_bytes(&s)).transpose()
    }

    /// Accepts a first message and stores the new session, in **one transaction**:
    /// either the one-time keys are consumed *and* the session is saved, or
    /// nothing changes.
    pub fn receive_first_message<R: CryptoRngCore + ?Sized>(
        &mut self,
        rng: &mut R,
        me: &Account,
        sender: &PublicIdentity,
        wire: &[u8],
    ) -> Result<(Session, Zeroizing<Vec<u8>>), Error> {
        let tx = st(self.conn.transaction())?;
        let (session, plaintext) = {
            let mut keys = SqlPreKeys { conn: &tx };
            Session::accept(rng, me, &mut keys, sender, wire)?
        };
        save_session_on(&tx, &session)?;
        st(tx.commit())?;
        Ok((session, plaintext))
    }

    /* ------------------------------ prekeys ------------------------------ */

    /// Stores a signed prekey.
    pub fn add_signed_prekey(&self, k: &SignedPreKey) -> Result<(), Error> {
        st(self.conn.execute("INSERT INTO signed_prekeys (id, data) VALUES (?1, ?2)", params![k.id(), k.to_bytes().as_slice()]))?;
        Ok(())
    }

    /// Stores a KEM prekey.
    pub fn add_kem_prekey(&self, k: &KemPreKey) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO kem_prekeys (id, last_resort, data) VALUES (?1, ?2, ?3)",
            params![k.id(), k.is_last_resort(), k.to_bytes().as_slice()],
        ))?;
        Ok(())
    }

    /// Stores a one-time prekey.
    pub fn add_one_time_prekey(&self, k: &OneTimePreKey) -> Result<(), Error> {
        st(self.conn.execute("INSERT INTO one_time_prekeys (id, data) VALUES (?1, ?2)", params![k.id(), k.to_bytes().as_slice()]))?;
        Ok(())
    }

    /// Deletes an old signed prekey and its replay-cache entries.
    pub fn remove_signed_prekey(&mut self, id: u32) -> Result<(), Error> {
        let tx = st(self.conn.transaction())?;
        st(tx.execute("DELETE FROM signed_prekeys WHERE id = ?1", [id]))?;
        st(tx.execute("DELETE FROM replay WHERE spk_id = ?1", [id]))?;
        st(tx.commit())
    }

    /* ------------------------------ messages ----------------------------- */

    /// Stores a message. `expires_at` (Unix seconds) makes it disappear.
    pub fn insert_message(
        &self,
        contact: AccountNumber,
        outgoing: bool,
        body: &[u8],
        at: u64,
        expires_at: Option<u64>,
    ) -> Result<i64, Error> {
        self.insert_chat_message(&NewMessage { contact, outgoing, body, at, expires_at, uid: None, reply_to: None, read: true })
    }

    /// Stores a message with its id, reply and read state.
    pub fn insert_chat_message(&self, m: &NewMessage<'_>) -> Result<i64, Error> {
        st(self.conn.execute(
            "INSERT INTO messages (contact, outgoing, body, at, expires_at, uid, reply_to, read) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                i64_of(m.contact.as_u64())?,
                m.outgoing,
                m.body,
                i64_of(m.at)?,
                m.expires_at.map(i64_of).transpose()?,
                m.uid.as_ref().map(|u| u.as_slice()),
                m.reply_to.as_ref().map(|u| u.as_slice()),
                m.read || m.outgoing,
            ],
        ))?;
        Ok(self.conn.last_insert_rowid())
    }

    /// All messages with a contact, oldest first.
    pub fn messages(&self, contact: AccountNumber) -> Result<Vec<StoredMessage>, Error> {
        let mut stmt = st(self.conn.prepare(&format!("SELECT {MESSAGE_COLUMNS} FROM messages WHERE contact = ?1 ORDER BY id")))?;
        let rows = st(stmt.query_map([i64_of(contact.as_u64())?], message_from_row))?;
        rows.map(st).collect()
    }

    /// The message with this id in a chat, sent by us (`outgoing`) or by them.
    pub fn message_by_uid(&self, contact: AccountNumber, uid: &[u8; 16], outgoing: bool) -> Result<Option<StoredMessage>, Error> {
        st(self
            .conn
            .query_row(
                &format!("SELECT {MESSAGE_COLUMNS} FROM messages WHERE contact = ?1 AND uid = ?2 AND outgoing = ?3"),
                params![i64_of(contact.as_u64())?, uid.as_slice(), outgoing],
                message_from_row,
            )
            .optional())
    }

    /// Replaces a message's text (an edit). Only the sender's own messages:
    /// `outgoing` says whose. Returns false if there's no such message.
    pub fn edit_message(&self, contact: AccountNumber, uid: &[u8; 16], outgoing: bool, body: &[u8]) -> Result<bool, Error> {
        Ok(st(self.conn.execute(
            "UPDATE messages SET body = ?4, edited = 1 WHERE contact = ?1 AND uid = ?2 AND outgoing = ?3",
            params![i64_of(contact.as_u64())?, uid.as_slice(), outgoing, body],
        ))? > 0)
    }

    /// Deletes a message by id (delete for everyone). Bytes are zeroed in the file.
    pub fn delete_message_by_uid(&self, contact: AccountNumber, uid: &[u8; 16], outgoing: bool) -> Result<bool, Error> {
        Ok(st(self.conn.execute(
            "DELETE FROM messages WHERE contact = ?1 AND uid = ?2 AND outgoing = ?3",
            params![i64_of(contact.as_u64())?, uid.as_slice(), outgoing],
        ))? > 0)
    }

    /// Raises the delivery status of our messages (never lowers it).
    pub fn raise_status(&self, contact: AccountNumber, uids: &[[u8; 16]], status: u8) -> Result<(), Error> {
        let c = i64_of(contact.as_u64())?;
        for u in uids {
            st(self.conn.execute(
                "UPDATE messages SET status = ?3 WHERE contact = ?1 AND uid = ?2 AND outgoing = 1 AND status < ?3",
                params![c, u.as_slice(), i64::from(status)],
            ))?;
        }
        Ok(())
    }

    /// Sets (or clears) a reaction on a message in a chat, ours or theirs.
    pub fn set_reaction(&self, contact: AccountNumber, uid: &[u8; 16], mine: bool, emoji: Option<&str>) -> Result<bool, Error> {
        let col = if mine { "my_reaction" } else { "their_reaction" };
        Ok(st(self.conn.execute(
            &format!("UPDATE messages SET {col} = ?3 WHERE contact = ?1 AND uid = ?2"),
            params![i64_of(contact.as_u64())?, uid.as_slice(), emoji],
        ))? > 0)
    }

    /// Marks a chat's incoming messages as read; returns the ids that were unread.
    pub fn mark_read(&self, contact: AccountNumber) -> Result<Vec<[u8; 16]>, Error> {
        let c = i64_of(contact.as_u64())?;
        let mut stmt = st(self.conn.prepare("SELECT uid FROM messages WHERE contact = ?1 AND outgoing = 0 AND read = 0"))?;
        let uids: Vec<[u8; 16]> = st(stmt.query_map([c], |r| r.get::<_, Option<Vec<u8>>>(0)))?
            .filter_map(|r| r.ok().and_then(uid_of))
            .collect();
        st(self.conn.execute("UPDATE messages SET read = 1 WHERE contact = ?1 AND outgoing = 0 AND read = 0", [c]))?;
        Ok(uids)
    }

    /// Unread incoming messages per chat.
    pub fn unread_counts(&self) -> Result<Vec<(AccountNumber, u32)>, Error> {
        let mut stmt = st(self.conn.prepare("SELECT contact, COUNT(*) FROM messages WHERE outgoing = 0 AND read = 0 GROUP BY contact"))?;
        let rows = st(stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))))?;
        let mut out = Vec::new();
        for row in rows {
            let (c, n) = st(row)?;
            if let Some(a) = u64::try_from(c).ok().and_then(|c| AccountNumber::from_u64(c).ok()) {
                out.push((a, u32::try_from(n).unwrap_or(u32::MAX)));
            }
        }
        Ok(out)
    }

    /// The newest message in each chat (for the chat list preview and order).
    pub fn last_messages(&self) -> Result<Vec<StoredMessage>, Error> {
        let mut stmt = st(self.conn.prepare(&format!(
            "SELECT {MESSAGE_COLUMNS} FROM messages WHERE id IN (SELECT MAX(id) FROM messages GROUP BY contact)"
        )))?;
        let rows = st(stmt.query_map([], message_from_row))?;
        rows.map(st).collect()
    }

    /// Messages in every chat whose text contains `query` (case-insensitive).
    /// Done here, on the decrypted rows, so nothing about the search is stored.
    pub fn search_messages(&self, query: &str, limit: usize) -> Result<Vec<StoredMessage>, Error> {
        let q = query.trim().to_lowercase();
        if q.is_empty() {
            return Ok(Vec::new());
        }
        let mut stmt = st(self.conn.prepare(&format!("SELECT {MESSAGE_COLUMNS} FROM messages ORDER BY id DESC")))?;
        let rows = st(stmt.query_map([], message_from_row))?;
        let mut out = Vec::new();
        for row in rows {
            let m = st(row)?;
            if String::from_utf8_lossy(&m.body).to_lowercase().contains(&q) {
                out.push(m);
                if out.len() >= limit {
                    break;
                }
            }
        }
        Ok(out)
    }

    /// Pins or unpins a chat.
    pub fn set_pinned(&self, account: AccountNumber, pinned: bool) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO contact_extra (account, pinned) VALUES (?1, ?2) ON CONFLICT (account) DO UPDATE SET pinned = excluded.pinned",
            params![i64_of(account.as_u64())?, pinned],
        ))?;
        Ok(())
    }

    /// The name a contact shares with us (their choice, may be absent).
    pub fn set_profile_name(&self, account: AccountNumber, name: Option<&str>) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO contact_extra (account, profile_name) VALUES (?1, ?2) ON CONFLICT (account) DO UPDATE SET profile_name = excluded.profile_name",
            params![i64_of(account.as_u64())?, name],
        ))?;
        Ok(())
    }

    /// Pinned flag and shared name for every contact that has either.
    pub fn contact_extras(&self) -> Result<Vec<(AccountNumber, bool, Option<String>)>, Error> {
        Ok(self.contact_flags()?.into_iter().map(|f| (f.account, f.pinned, f.profile_name)).collect())
    }

    /// Every per-chat flag (pinned, archived, blocked) and shared name.
    pub fn contact_flags(&self) -> Result<Vec<ContactFlags>, Error> {
        let mut stmt = st(self.conn.prepare("SELECT account, pinned, profile_name, archived, blocked FROM contact_extra"))?;
        let rows = st(stmt.query_map([], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, bool>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, bool>(3)?, r.get::<_, bool>(4)?))
        }))?;
        let mut out = Vec::new();
        for row in rows {
            let (a, pinned, profile_name, archived, blocked) = st(row)?;
            if let Some(account) = u64::try_from(a).ok().and_then(|a| AccountNumber::from_u64(a).ok()) {
                out.push(ContactFlags { account, pinned, profile_name, archived, blocked });
            }
        }
        Ok(out)
    }

    /// Archives (hides from the main list) or unarchives a chat.
    pub fn set_archived(&self, account: AccountNumber, archived: bool) -> Result<(), Error> {
        self.set_flag(account, "archived", archived)
    }

    /// Blocks or unblocks a contact: their messages are dropped unread.
    pub fn set_blocked(&self, account: AccountNumber, blocked: bool) -> Result<(), Error> {
        self.set_flag(account, "blocked", blocked)
    }

    /// True if the contact is blocked.
    pub fn is_blocked(&self, account: AccountNumber) -> Result<bool, Error> {
        Ok(st(self
            .conn
            .query_row("SELECT blocked FROM contact_extra WHERE account = ?1", [i64_of(account.as_u64())?], |r| r.get::<_, bool>(0))
            .optional())?
        .unwrap_or(false))
    }

    fn set_flag(&self, account: AccountNumber, column: &str, on: bool) -> Result<(), Error> {
        debug_assert!(matches!(column, "archived" | "blocked"));
        st(self.conn.execute(
            &format!("INSERT INTO contact_extra (account, {column}) VALUES (?1, ?2) ON CONFLICT (account) DO UPDATE SET {column} = excluded.{column}"),
            params![i64_of(account.as_u64())?, on],
        ))?;
        Ok(())
    }

    /// Saves a note to yourself (Saved Messages). Notes never leave the phone.
    pub fn add_note(&self, body: &[u8], at: u64) -> Result<i64, Error> {
        st(self.conn.execute("INSERT INTO notes (body, at) VALUES (?1, ?2)", params![body, i64_of(at)?]))?;
        Ok(self.conn.last_insert_rowid())
    }

    /// All notes, oldest first: (id, body, at).
    pub fn notes(&self) -> Result<Vec<Note>, Error> {
        let mut stmt = st(self.conn.prepare("SELECT id, body, at FROM notes ORDER BY id"))?;
        let rows = st(stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, Zeroizing::new(r.get::<_, Vec<u8>>(1)?), r.get::<_, i64>(2)?))))?;
        let mut out = Vec::new();
        for row in rows {
            let (id, body, at) = st(row)?;
            out.push((id, body, u64::try_from(at).map_err(|_| Error::Malformed)?));
        }
        Ok(out)
    }

    /// Deletes a note (zeroed in the file).
    pub fn delete_note(&self, id: i64) -> Result<bool, Error> {
        Ok(st(self.conn.execute("DELETE FROM notes WHERE id = ?1", [id]))? > 0)
    }

    /// Saves or clears an unsent draft for a chat (inside the encrypted database).
    pub fn set_draft(&self, account: AccountNumber, text: &str) -> Result<(), Error> {
        let key = format!("setting.draft.{}", account.as_u64());
        if text.is_empty() {
            st(self.conn.execute("DELETE FROM meta WHERE k = ?1", [key]))?;
        } else {
            st(self.conn.execute(
                "INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = excluded.v",
                params![key, text.as_bytes()],
            ))?;
        }
        Ok(())
    }

    /// The unsent draft for a chat.
    pub fn draft(&self, account: AccountNumber) -> Result<Option<String>, Error> {
        Ok(self.setting(&format!("draft.{}", account.as_u64()))?.map(|b| String::from_utf8_lossy(&b).into_owned()))
    }

    /// A small setting kept inside the encrypted database (e.g. our display name).
    pub fn set_setting(&self, key: &str, value: &[u8]) -> Result<(), Error> {
        st(self.conn.execute(
            "INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = excluded.v",
            params![format!("setting.{key}"), value],
        ))?;
        Ok(())
    }

    /// Reads a setting saved with [`Store::set_setting`].
    pub fn setting(&self, key: &str) -> Result<Option<Vec<u8>>, Error> {
        st(self.conn.query_row("SELECT v FROM meta WHERE k = ?1", [format!("setting.{key}")], |r| r.get(0)).optional())
    }

    /// Deletes one message. Its bytes are zeroed in the file immediately.
    pub fn delete_message(&self, id: i64) -> Result<bool, Error> {
        Ok(st(self.conn.execute("DELETE FROM messages WHERE id = ?1", [id]))? > 0)
    }

    /// Deletes every message with a contact.
    pub fn delete_conversation(&self, contact: AccountNumber) -> Result<usize, Error> {
        st(self.conn.execute("DELETE FROM messages WHERE contact = ?1", [i64_of(contact.as_u64())?]))
    }

    /// Deletes every disappearing message whose time is up. Call on start-up, on a
    /// timer, and before showing a chat.
    pub fn purge_expired(&self, now: u64) -> Result<usize, Error> {
        st(self.conn.execute(
            "DELETE FROM messages WHERE expires_at IS NOT NULL AND expires_at <= ?1",
            [i64_of(now)?],
        ))
    }

    /* ---------------------------- test hooks ----------------------------- */

    #[cfg(test)]
    pub(crate) fn db_path_for_tests(&self) -> PathBuf {
        self.dir.join(db_name(self.keyfile.current.generation))
    }
    #[cfg(test)]
    pub(crate) fn db_key_for_tests(&self) -> [u8; 32] {
        *self.db_key
    }
    #[cfg(test)]
    pub(crate) fn set_secure_delete_for_tests(&self, on: bool) {
        let _ = self.conn.execute_batch(if on { "PRAGMA secure_delete = ON;" } else { "PRAGMA secure_delete = OFF;" });
    }
    #[cfg(test)]
    pub(crate) fn fail_rotation_at(&mut self, p: CrashAfter) {
        self.fail_at = Some(p);
    }
    #[cfg(test)]
    pub(crate) fn cached_key_was_wiped_to_zero(&self) -> bool {
        self.wiped_to_zero
    }
    #[cfg(test)]
    pub(crate) fn current_alias_for_tests(&self) -> String {
        self.keyfile.current.alias.clone()
    }
}

/// A locked store: holds no keys at all, only where the files are.
#[derive(Debug, Clone)]
pub struct LockedStore {
    dir: PathBuf,
}

impl LockedStore {
    /// A handle for an existing store in `dir`.
    pub fn new(dir: &Path) -> Self {
        Self { dir: dir.to_path_buf() }
    }
    /// Unlocks with the passphrase and the hardware key (see [`Store::open`]).
    pub fn unlock<'k, K: HardwareKeystore + ?Sized>(&self, passphrase: &str, keystore: &'k K) -> Result<Store<'k, K>, Error> {
        Store::open(&self.dir, passphrase, keystore)
    }
}

fn save_session_on(conn: &Connection, session: &Session) -> Result<(), Error> {
    let state = session.to_bytes()?;
    st(conn.execute(
        "INSERT INTO sessions (account, state) VALUES (?1, ?2) ON CONFLICT (account) DO UPDATE SET state = excluded.state",
        params![i64_of(session.peer().account.as_u64())?, state.as_slice()],
    ))?;
    Ok(())
}

/// `PreKeyStore` over a connection or an open transaction.
struct SqlPreKeys<'c> {
    conn: &'c Connection,
}

fn load_blob(conn: &Connection, sql: &str, id: u32) -> Result<Option<Zeroizing<Vec<u8>>>, Error> {
    st(conn.query_row(sql, [id], |r| r.get::<_, Vec<u8>>(0).map(Zeroizing::new)).optional())
}

impl PreKeyStore for SqlPreKeys<'_> {
    fn signed_prekey(&self, id: u32) -> Result<Option<SignedPreKey>, Error> {
        load_blob(self.conn, "SELECT data FROM signed_prekeys WHERE id = ?1", id)?
            .map(|b| SignedPreKey::from_bytes(&b))
            .transpose()
    }
    fn kem_prekey(&self, id: u32) -> Result<Option<KemPreKey>, Error> {
        load_blob(self.conn, "SELECT data FROM kem_prekeys WHERE id = ?1", id)?
            .map(|b| KemPreKey::from_bytes(&b))
            .transpose()
    }
    fn one_time_prekey(&self, id: u32) -> Result<Option<OneTimePreKey>, Error> {
        load_blob(self.conn, "SELECT data FROM one_time_prekeys WHERE id = ?1", id)?
            .map(|b| OneTimePreKey::from_bytes(&b))
            .transpose()
    }
    fn has_seen_initial_message(&self, spk_id: u32, fingerprint: &[u8; 32]) -> Result<bool, Error> {
        st(self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM replay WHERE spk_id = ?1 AND fp = ?2)",
            params![spk_id, fingerprint.as_slice()],
            |r| r.get(0),
        ))
    }
    fn commit_first_message(
        &mut self,
        spk_id: u32,
        fingerprint: [u8; 32],
        one_time_prekey: Option<u32>,
        one_time_kem_prekey: Option<u32>,
    ) -> Result<(), Error> {
        if let Some(id) = one_time_prekey {
            st(self.conn.execute("DELETE FROM one_time_prekeys WHERE id = ?1", [id]))?;
        }
        if let Some(id) = one_time_kem_prekey {
            st(self.conn.execute("DELETE FROM kem_prekeys WHERE id = ?1 AND last_resort = 0", [id]))?;
        }
        st(self.conn.execute(
            "INSERT OR IGNORE INTO replay (spk_id, fp) VALUES (?1, ?2)",
            params![spk_id, fingerprint.as_slice()],
        ))?;
        Ok(())
    }
}

impl<K: HardwareKeystore + ?Sized> PreKeyStore for Store<'_, K> {
    fn signed_prekey(&self, id: u32) -> Result<Option<SignedPreKey>, Error> {
        SqlPreKeys { conn: &self.conn }.signed_prekey(id)
    }
    fn kem_prekey(&self, id: u32) -> Result<Option<KemPreKey>, Error> {
        SqlPreKeys { conn: &self.conn }.kem_prekey(id)
    }
    fn one_time_prekey(&self, id: u32) -> Result<Option<OneTimePreKey>, Error> {
        SqlPreKeys { conn: &self.conn }.one_time_prekey(id)
    }
    fn has_seen_initial_message(&self, spk_id: u32, fingerprint: &[u8; 32]) -> Result<bool, Error> {
        SqlPreKeys { conn: &self.conn }.has_seen_initial_message(spk_id, fingerprint)
    }
    fn commit_first_message(
        &mut self,
        spk_id: u32,
        fingerprint: [u8; 32],
        one_time_prekey: Option<u32>,
        one_time_kem_prekey: Option<u32>,
    ) -> Result<(), Error> {
        let tx = st(self.conn.transaction())?;
        SqlPreKeys { conn: &tx }.commit_first_message(spk_id, fingerprint, one_time_prekey, one_time_kem_prekey)?;
        st(tx.commit())
    }
}

#[cfg(test)]
mod tests;
