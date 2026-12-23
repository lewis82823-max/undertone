//! The prekey directory end to end: the real `undertone-server` binary, the real
//! transport driver on both phones (over loopback TCP standing in for Tor).
//!
//! Bob never shares an invite code. His phone publishes its prekeys on its own;
//! Alice knows only his account number, looks him up, starts a PQXDH session from
//! the relay's bundle and writes. Bob reads it with the private keys his phone kept.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::collections::HashSet;
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rand_core::OsRng;
use tokio::io::AsyncWriteExt;
use undertone_core::account::{Account, SignedKemPublicKey};
use undertone_core::prekeys::{
    KemPreKey, KemPreKeyPublic, MemoryPreKeyStore, OneTimePreKey, OneTimePreKeyPublic, SignedPreKey, SignedPreKeyPublic,
};
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_core::session::Session;
use undertone_transport::TransportError;
use undertone_transport::cell::{CELL_LEN, ClientCell};
use undertone_transport::directory::{PrekeyPublisher, TARGET_KEMS, TARGET_OPKS, fetch_bundle};
use undertone_transport::driver::Transport;
use undertone_transport::network::{AnonymousNetwork, Purpose, ServerStream};
use undertone_transport::shaper::{TrafficProfile, is_cover};

struct Server(Child, u16);
impl Server {
    fn start() -> Self {
        Self::start_with(&[])
    }
    fn start_with(extra: &[&str]) -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_undertone-server"))
            .args(["--listen", &format!("127.0.0.1:{port}")])
            .args(extra)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let mut s = Self(child, port); // Drop kills and waits.
        for _ in 0..100 {
            if TcpStream::connect(("127.0.0.1", port)).is_ok() {
                return s;
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        let _ = s.0.kill();
        panic!("server did not start");
    }
}
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// Loopback stand-in for Tor.
struct Net(u16);
#[async_trait::async_trait]
impl AnonymousNetwork for Net {
    fn is_ready(&self) -> bool {
        true
    }
    async fn open(&self, _: Purpose) -> Result<Box<dyn ServerStream>, TransportError> {
        Ok(Box::new(tokio::net::TcpStream::connect(("127.0.0.1", self.0)).await.map_err(|_| TransportError::NotConnected)?))
    }
}

/// Bob's phone: private halves stay here, public halves go to the relay.
struct Phone {
    account: Arc<Account>,
    keys: Mutex<MemoryPreKeyStore>,
    spk: SignedPreKeyPublic,
    last_resort: KemPreKeyPublic,
    next_id: AtomicU32,
}

impl Phone {
    fn new() -> Self {
        let account = Arc::new(Account::generate_offline());
        let spk = SignedPreKey::generate(&mut OsRng, &account, 1);
        let lr = KemPreKey::generate(&mut OsRng, &account, 1, true);
        let (spk_pub, lr_pub) = (spk.public(), lr.public());
        let mut keys = MemoryPreKeyStore::new();
        keys.add_signed_prekey(spk);
        keys.add_kem_prekey(lr);
        Self { account, keys: Mutex::new(keys), spk: spk_pub, last_resort: lr_pub, next_id: AtomicU32::new(100) }
    }
}

impl PrekeyPublisher for Phone {
    fn entry(&self) -> Option<(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic)> {
        Some((self.account.signed_kem_public_key(), self.spk.clone(), self.last_resort.clone()))
    }
    fn one_time(&self, x25519: usize, ml_kem: usize) -> (Vec<OneTimePreKeyPublic>, Vec<KemPreKeyPublic>) {
        let mut keys = self.keys.lock().unwrap();
        let opks = (0..x25519)
            .map(|_| {
                let k = OneTimePreKey::generate(&mut OsRng, self.next_id.fetch_add(1, Ordering::SeqCst));
                let p = k.public();
                keys.add_one_time_prekey(k);
                p
            })
            .collect();
        let kems = (0..ml_kem)
            .map(|_| {
                let k = KemPreKey::generate(&mut OsRng, &self.account, self.next_id.fetch_add(1, Ordering::SeqCst), false);
                let p = k.public();
                keys.add_kem_prekey(k);
                p
            })
            .collect();
        (opks, kems)
    }
}

fn profile() -> TrafficProfile {
    TrafficProfile { send_mean: Duration::from_millis(20), fetch_interval: Duration::from_millis(80), fetch_jitter: Duration::from_millis(20) }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn alice_finds_bob_by_number_and_messages_him() {
    let server = Server::start();
    let net = Arc::new(Net(server.1));

    // Bob's phone publishes on its own as soon as it fetches its mailbox.
    let bob = Arc::new(Phone::new());
    let (bob_t, mut bob_rx) = Transport::start(net.clone(), bob.account.clone(), vec![], profile(), 16).unwrap();
    bob_t.set_publisher(bob.clone());
    let b_num = bob.account.number();

    // Alice knows only Bob's number.
    let first = tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            if let Some(b) = fetch_bundle(net.as_ref(), b_num).await.unwrap() {
                break b;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("Bob's entry appears in the directory");
    assert!(first.bundle.identity == bob.account.public_identity());
    assert!(first.bundle.one_time_prekey.is_some() && !first.bundle.kem_prekey.last_resort);

    // Every lookup gets different one-time keys.
    let mut opk_ids = HashSet::from([first.bundle.one_time_prekey.as_ref().unwrap().id]);
    let mut kem_ids = HashSet::from([first.bundle.kem_prekey.id]);
    for _ in 0..(usize::from(TARGET_KEMS) - 1) {
        let b = fetch_bundle(net.as_ref(), b_num).await.unwrap().unwrap();
        assert!(opk_ids.insert(b.bundle.one_time_prekey.unwrap().id), "an X25519 one-time key was handed out twice");
        assert!(kem_ids.insert(b.bundle.kem_prekey.id), "an ML-KEM one-time key was handed out twice");
    }
    assert!(opk_ids.len() <= usize::from(TARGET_OPKS));

    // Nobody's there: the same kind of reply, just empty.
    assert!(fetch_bundle(net.as_ref(), Account::generate_offline().number()).await.unwrap().is_none());

    // A forged upload (Mallory signing for Bob's mailbox) is ignored: what Bob
    // published is still what's served.
    let mallory = Account::generate_offline();
    {
        use undertone_transport::cell::{UPLOAD_CONTEXT, Upload, upload_body};
        let upload = Upload::SealedSenderKey(mallory.signed_kem_public_key());
        let window = (std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() / 3600) as u32;
        let body = upload_body(b_num, window, &[1; 16], &upload).unwrap();
        let signature = mallory.sign(UPLOAD_CONTEXT, &body).to_bytes();
        let cell = ClientCell::Upload { mailbox: b_num, window, nonce: [1; 16], upload, signature }.encode().unwrap();
        let mut s = tokio::net::TcpStream::connect(("127.0.0.1", server.1)).await.unwrap();
        s.write_all(cell.as_slice()).await.unwrap();
        assert_eq!(cell.len(), CELL_LEN);
        s.flush().await.unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    // Alice starts a session from a fresh bundle; both checks verify every signature.
    let d = fetch_bundle(net.as_ref(), b_num).await.unwrap().unwrap();
    assert!(d.sealed_sender_key == bob.account.signed_kem_public_key(), "forged upload must not replace Bob's key");
    let alice = Arc::new(Account::generate_offline());
    let to_bob = VerifiedRecipient::new(&d.bundle.identity, &d.sealed_sender_key).unwrap();
    let mut session = Session::initiate(&mut OsRng, &alice, &d.bundle.identity, &d.bundle).unwrap();
    let wire = session.encrypt(b"hi Bob, found you by your number").unwrap();
    let envelope = sealed_sender::seal(&alice, &to_bob, &wire).unwrap();
    let (alice_t, _alice_rx) = Transport::start(net.clone(), alice.clone(), vec![to_bob], profile(), 16).unwrap();
    alice_t.send(b_num, envelope).unwrap();

    // Bob's phone receives it, opens it and accepts the session with the private
    // halves of the keys it published.
    let got = tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            let delivered = bob_rx.recv().await.unwrap();
            let opened = sealed_sender::open(&bob.account, delivered.envelope.as_slice()).unwrap();
            if is_cover(&opened.content) {
                continue;
            }
            assert!(opened.sender == alice.public_identity());
            let mut keys = bob.keys.lock().unwrap();
            let (_, pt) = Session::accept(&mut OsRng, &bob.account, &mut *keys, &opened.sender, &opened.content).unwrap();
            break pt.to_vec();
        }
    })
    .await
    .expect("Bob receives Alice's first message");
    assert_eq!(got, b"hi Bob, found you by your number");
    // The relay refilled Bob's one-time keys as they ran low; he never ran out.
    let (opks, kems) = bob.keys.lock().unwrap().one_time_prekeys_left();
    assert!(opks > 0 && kems > 0);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn the_owner_pinned_with_owner_flag_sees_totals_and_no_one_else_does() {
    use undertone_transport::cell::OwnerCommand;
    use undertone_transport::directory::owner_request;
    let owner = Account::generate_offline();
    let hex: String = owner.public_identity().to_bytes().iter().map(|b| format!("{b:02x}")).collect();
    let server = Server::start_with(&["--owner", &hex]);
    let net = Net(server.1);
    let st = owner_request(&net, &owner, OwnerCommand::Status).await.unwrap().expect("owner recognised");
    assert_eq!((st.accounts, st.messages_waiting, st.erased), (0, 0, 0));
    let stranger = Account::generate_offline();
    assert!(owner_request(&net, &stranger, OwnerCommand::EraseWaiting).await.unwrap().is_none());
    // --max-waiting: out-of-range values are refused (exit code 2).
    for bad in ["5", "abc", "99999999999"] {
        let st = Command::new(env!("CARGO_BIN_EXE_undertone-server"))
            .args(["--listen", "127.0.0.1:1", "--max-waiting", bad])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .unwrap();
        assert_eq!(st.code(), Some(2), "{bad}");
    }
    // A malformed --owner value is refused at start (exit code 2).
    let status = Command::new(env!("CARGO_BIN_EXE_undertone-server"))
        .args(["--listen", "127.0.0.1:1", "--owner", "abc"])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert_eq!(status.code(), Some(2));
}
