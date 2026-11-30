//! # undertone-bot
//!
//! A test contact. Add it in the app by its account number and send it anything:
//! it answers with a short receipt. A reply proves the whole path works: your
//! phone → Tor → your relay → the bot (post-quantum session, Sealed Sender, key
//! lookup in the directory) and back.
//!
//! * **It reads what you send it** (it's the other end of the chat), so send it
//!   test messages only. It never repeats your text back, it only counts it.
//! * Its long-term keys (account, signed prekey, last-resort ML-KEM key) are kept
//!   in one file readable only by its own user. Sessions live in memory: if the
//!   bot restarts, delete the chat with it and add it again.
//! * It publishes no one-time prekeys (their private halves would be lost on a
//!   restart); sessions use the last-resort key, which still works.
//! * It runs next to the relay and reaches it over loopback, not Tor.

use std::collections::HashMap;
use std::io::Write;
use std::net::SocketAddr;
use std::path::Path;
use std::sync::Arc;

use async_trait::async_trait;
use rand_core::OsRng;
use undertone_core::account::{Account, AccountNumber, SignedKemPublicKey};
use undertone_core::prekeys::{KemPreKey, KemPreKeyPublic, MemoryPreKeyStore, OneTimePreKeyPublic, SignedPreKey, SignedPreKeyPublic};
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_core::session::Session;
use undertone_transport::TransportError;
use undertone_transport::directory::PrekeyPublisher;
use undertone_transport::driver::Transport;
use undertone_transport::network::{AnonymousNetwork, Purpose, ServerStream};
use undertone_transport::shaper::{TrafficProfile, is_cover};
use zeroize::Zeroizing;

const MAGIC: &[u8; 8] = b"UTBOT\0v1";
const FILE: &str = "identity.bin";

/// The bot's long-term keys.
pub struct Identity {
    /// Its account.
    pub account: Account,
    /// Signed X25519 prekey.
    pub signed_prekey: SignedPreKey,
    /// Last-resort ML-KEM-1024 prekey.
    pub last_resort: KemPreKey,
}

impl Identity {
    /// New random identity.
    pub fn generate() -> Self {
        let account = Account::generate_offline();
        let signed_prekey = SignedPreKey::generate(&mut OsRng, &account, 1);
        let last_resort = KemPreKey::generate(&mut OsRng, &account, 1, true);
        Self { account, signed_prekey, last_resort }
    }

    /// `MAGIC ‖ (len u32 ‖ bytes) × 3`. Secret; wiped on drop.
    pub fn to_bytes(&self) -> Zeroizing<Vec<u8>> {
        let mut out = Zeroizing::new(MAGIC.to_vec());
        for part in [self.account.to_secret_bytes(), self.signed_prekey.to_secret_bytes(), self.last_resort.to_secret_bytes()] {
            out.extend_from_slice(&u32::try_from(part.len()).unwrap_or(u32::MAX).to_be_bytes());
            out.extend_from_slice(&part);
        }
        out
    }

    /// Inverse of [`Identity::to_bytes`].
    pub fn from_bytes(b: &[u8]) -> Option<Self> {
        let mut rest = b.strip_prefix(MAGIC.as_slice())?;
        let mut take = || -> Option<&[u8]> {
            let (len, tail) = rest.split_at_checked(4)?;
            let len = usize::try_from(u32::from_be_bytes(len.try_into().ok()?)).ok()?;
            let (part, tail) = tail.split_at_checked(len)?;
            rest = tail;
            Some(part)
        };
        let account = Account::from_secret_bytes(take()?).ok()?;
        let signed_prekey = SignedPreKey::from_secret_bytes(take()?).ok()?;
        let last_resort = KemPreKey::from_secret_bytes(take()?).ok()?;
        if !rest.is_empty() || !last_resort.is_last_resort() {
            return None;
        }
        Some(Self { account, signed_prekey, last_resort })
    }

    /// Loads `dir/identity.bin`, or creates it (mode 0600) on first run.
    pub fn load_or_create(dir: &Path) -> std::io::Result<Self> {
        let path = dir.join(FILE);
        if path.exists() {
            let bytes = Zeroizing::new(std::fs::read(&path)?);
            return Self::from_bytes(&bytes).ok_or_else(|| std::io::Error::other("identity file is damaged"));
        }
        std::fs::create_dir_all(dir)?;
        let id = Self::generate();
        let tmp = dir.join(format!("{FILE}.tmp"));
        {
            let mut f = open_private(&tmp)?;
            f.write_all(&id.to_bytes())?;
            f.sync_all()?;
        }
        std::fs::rename(&tmp, &path)?;
        Ok(id)
    }
}

#[cfg(unix)]
fn open_private(path: &Path) -> std::io::Result<std::fs::File> {
    use std::os::unix::fs::OpenOptionsExt;
    std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(path)
}

#[cfg(not(unix))]
fn open_private(path: &Path) -> std::io::Result<std::fs::File> {
    std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(path)
}

/// Reaches the relay on this machine. Refuses anything but loopback.
pub struct LoopbackNetwork(SocketAddr);

impl LoopbackNetwork {
    /// `None` unless `addr` is a loopback address.
    pub fn new(addr: SocketAddr) -> Option<Self> {
        addr.ip().is_loopback().then_some(Self(addr))
    }
}

#[async_trait]
impl AnonymousNetwork for LoopbackNetwork {
    fn is_ready(&self) -> bool {
        true
    }
    async fn open(&self, _: Purpose) -> Result<Box<dyn ServerStream>, TransportError> {
        let s = tokio::net::TcpStream::connect(self.0).await.map_err(|_| TransportError::NotConnected)?;
        let _ = s.set_nodelay(true);
        Ok(Box::new(s))
    }
}

struct Publisher {
    entry: (SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic),
}

impl PrekeyPublisher for Publisher {
    fn entry(&self) -> Option<(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic)> {
        Some(self.entry.clone())
    }
    fn one_time(&self, _: usize, _: usize) -> (Vec<OneTimePreKeyPublic>, Vec<KemPreKeyPublic>) {
        (Vec::new(), Vec::new())
    }
}

/// The bot's answer. It counts the message; it never quotes it.
pub fn reply_to(message: &[u8]) -> String {
    let text = String::from_utf8_lossy(message);
    if text.trim().eq_ignore_ascii_case("ping") {
        return "pong ✓".into();
    }
    format!(
        "✓ Test bot got your message ({} characters). End-to-end encryption, Tor, your relay and the key directory all worked. (I don't keep or repeat what you send.)",
        text.chars().count()
    )
}

/// Runs the bot until the transport's channel closes.
pub async fn run<N: AnonymousNetwork + 'static>(net: Arc<N>, id: Identity, profile: TrafficProfile) -> Result<(), TransportError> {
    let Identity { account, signed_prekey, last_resort } = id;
    let account = Arc::new(account);
    let (transport, mut incoming) = Transport::start(net, account.clone(), Vec::new(), profile, 256)?;
    transport.set_publisher(Arc::new(Publisher {
        entry: (account.signed_kem_public_key(), signed_prekey.public(), last_resort.public()),
    }));
    let mut keys = MemoryPreKeyStore::new();
    keys.add_signed_prekey(signed_prekey);
    keys.add_kem_prekey(last_resort);
    let mut sessions: HashMap<AccountNumber, Session> = HashMap::new();
    let mut recipients: HashMap<AccountNumber, VerifiedRecipient> = HashMap::new();

    while let Some(d) = incoming.recv().await {
        let Ok(opened) = sealed_sender::open(&account, d.envelope.as_slice()) else { continue };
        if is_cover(&opened.content) {
            continue;
        }
        let sender = opened.sender.clone();
        let from = sender.account;
        let wire = opened.content.as_slice();
        let plaintext = if Session::is_first_message(wire) {
            match Session::accept(&mut OsRng, &account, &mut keys, &sender, wire) {
                Ok((s, pt)) => {
                    sessions.insert(from, s);
                    pt
                }
                Err(_) => continue,
            }
        } else {
            match sessions.get_mut(&from).map(|s| s.decrypt(&mut OsRng, &sender, wire)) {
                Some(Ok(pt)) => pt,
                _ => continue,
            }
        };
        // Their Sealed Sender key, from the directory; it must belong to the
        // identity Sealed Sender just authenticated. (Not `entry()`: the lookup
        // awaits, and a failed lookup must leave no entry.)
        #[allow(clippy::map_entry)]
        if !recipients.contains_key(&from) {
            match transport.fetch_bundle(from).await {
                Ok(Some(b)) if b.bundle.identity == sender => {
                    if let Ok(r) = VerifiedRecipient::new(&sender, &b.sealed_sender_key) {
                        recipients.insert(from, r);
                    }
                }
                _ => {}
            }
        }
        let (Some(session), Some(recipient)) = (sessions.get_mut(&from), recipients.get(&from)) else { continue };
        let reply = reply_to(&plaintext);
        drop(plaintext);
        let Ok(w) = session.encrypt(reply.as_bytes()) else { continue };
        if let Ok(env) = sealed_sender::seal(&account, recipient, &w) {
            let _ = transport.send(from, env);
        }
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn identity_survives_a_restart_and_the_file_is_private() {
        let dir = tempfile::tempdir().unwrap();
        let a = Identity::load_or_create(dir.path()).unwrap();
        let b = Identity::load_or_create(dir.path()).unwrap();
        assert_eq!(a.account.number(), b.account.number());
        assert!(a.signed_prekey.public() == b.signed_prekey.public());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(dir.path().join(FILE)).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        let mut bytes = a.to_bytes().to_vec();
        bytes.truncate(bytes.len() - 1);
        assert!(Identity::from_bytes(&bytes).is_none(), "truncated file refused");
    }

    #[test]
    fn replies_count_but_never_quote() {
        let r = reply_to("my secret plan".as_bytes());
        assert!(r.contains("14 characters") && !r.contains("secret"));
        assert_eq!(reply_to(b" PING "), "pong ✓");
        assert!(LoopbackNetwork::new("8.8.8.8:443".parse().unwrap()).is_none());
    }
}
