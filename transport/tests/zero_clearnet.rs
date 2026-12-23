//! Zero clearnet, tested against real Arti code.
//!
//! Arti runs on a runtime whose TCP layer is a sentinel: it records every
//! connection attempt and refuses it. (This sandbox can't reach the Tor network
//! anyway, so "Tor is down" is the real situation here.)
//!
//! 1. Before bootstrap, nothing at all is attempted, while the transport runs
//!    its send and fetch loops with real messages queued.
//! 2. When bootstrap is attempted with Tor unreachable, every connection attempt
//!    goes to a Tor directory relay from Arti's built-in list, and the app never
//!    sends a byte: its messages stay queued in memory. There is no fallback.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::HashSet;
use std::io;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use arti_client::config::dir::NetworkConfig;
use async_trait::async_trait;
use tor_linkspec::HasAddrs;
use tor_rtcompat::{CompoundRuntime, NetStreamProvider, PreferredRuntime};
use undertone_core::account::Account;
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_transport::TransportError;
use undertone_transport::driver::Transport;
use undertone_transport::network::{AnonymousNetwork, OnionAddress, Purpose};
use undertone_transport::shaper::TrafficProfile;
use undertone_transport::tor::{MobileTorConfig, TorNetwork};

/// TCP provider that logs and refuses every connect and listen.
#[derive(Clone)]
struct Sentinel {
    inner: PreferredRuntime,
    attempts: Arc<Mutex<Vec<SocketAddr>>>,
}

type Inner = PreferredRuntime;

#[async_trait]
impl NetStreamProvider<SocketAddr> for Sentinel {
    type Stream = <Inner as NetStreamProvider<SocketAddr>>::Stream;
    type Listener = <Inner as NetStreamProvider<SocketAddr>>::Listener;
    type ConnectOptions = <Inner as NetStreamProvider<SocketAddr>>::ConnectOptions;
    type ListenOptions = <Inner as NetStreamProvider<SocketAddr>>::ListenOptions;

    async fn connect(&self, addr: &SocketAddr, _o: &Self::ConnectOptions) -> io::Result<Self::Stream> {
        self.attempts.lock().unwrap().push(*addr);
        let _ = &self.inner;
        Err(io::Error::new(io::ErrorKind::ConnectionRefused, "blocked by test sentinel"))
    }

    async fn listen(&self, addr: &SocketAddr, _o: &Self::ListenOptions) -> io::Result<Self::Listener> {
        self.attempts.lock().unwrap().push(*addr);
        Err(io::Error::new(io::ErrorKind::PermissionDenied, "blocked by test sentinel"))
    }
}

/// Arti's runtime with the sentinel in place of real TCP.
type SentinelRuntime = CompoundRuntime<Inner, Inner, Inner, Sentinel, Inner, Inner, Inner>;

struct Setup {
    net: Arc<TorNetwork<SentinelRuntime>>,
    attempts: Arc<Mutex<Vec<SocketAddr>>>,
    _dir: tempfile::TempDir,
}

fn setup() -> Setup {
    let rt = PreferredRuntime::current().unwrap();
    let attempts = Arc::new(Mutex::new(Vec::new()));
    let sentinel = Sentinel { inner: rt.clone(), attempts: attempts.clone() };
    let runtime = CompoundRuntime::new(rt.clone(), rt.clone(), rt.clone(), sentinel, rt.clone(), rt.clone(), rt);
    let dir = tempfile::tempdir().unwrap();
    let cfg = MobileTorConfig::new(dir.path().join("state"), dir.path().join("cache"));
    let onion = OnionAddress::from_service_key(&[7u8; 32]);
    let net = TorNetwork::with_runtime(runtime, &cfg, onion, 443).unwrap();
    Setup { net: Arc::new(net), attempts, _dir: dir }
}

fn profile() -> TrafficProfile {
    TrafficProfile { send_mean: Duration::from_millis(5), fetch_interval: Duration::from_millis(50), fetch_jitter: Duration::from_millis(10) }
}

fn start_with_queued_messages(net: Arc<impl AnonymousNetwork + 'static>) -> Transport<impl AnonymousNetwork + 'static> {
    let alice = Arc::new(Account::generate_offline());
    let bob = Account::generate_offline();
    let to_bob = VerifiedRecipient::new(&bob.public_identity(), &bob.signed_kem_public_key()).unwrap();
    let (t, _rx) = Transport::start(net, alice.clone(), vec![to_bob.clone()], profile(), 100).unwrap();
    for _ in 0..5 {
        t.send(bob.number(), sealed_sender::seal(&alice, &to_bob, b"\x02real message").unwrap()).unwrap();
    }
    t
}

/// Every address Arti may contact on its own: built-in fallback directories and
/// directory authorities. All are Tor relays.
fn tor_directory_addresses() -> HashSet<SocketAddr> {
    let net = NetworkConfig::builder().build().unwrap();
    let mut set: HashSet<SocketAddr> = net.fallback_caches().iter().flat_map(|f| f.addrs().collect::<Vec<_>>()).collect();
    let auth = net.authorities();
    for group in auth.downloads().iter().chain(auth.uploads()).chain(auth.votes()) {
        set.extend(group.iter().copied());
    }
    set
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn before_bootstrap_nothing_touches_the_network() {
    let s = setup();
    assert!(!s.net.is_ready());
    assert!(matches!(s.net.open(Purpose::Send).await, Err(TransportError::NotConnected)));
    let t = start_with_queued_messages(s.net.clone());
    tokio::time::sleep(Duration::from_millis(1500)).await; // ~300 send ticks, ~25 fetch slots
    assert!(s.attempts.lock().unwrap().is_empty(), "network activity before bootstrap: {:?}", s.attempts.lock().unwrap());
    assert_eq!(t.queued(), 5, "messages must stay queued in memory");
    t.shutdown();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn with_tor_unreachable_only_tor_relays_are_contacted_and_nothing_else_leaves() {
    let s = setup();
    let t = start_with_queued_messages(s.net.clone());
    let res = tokio::time::timeout(Duration::from_secs(20), s.net.bootstrap()).await;
    assert!(!matches!(res, Ok(Ok(()))), "bootstrap cannot succeed with every connection refused");
    tokio::time::sleep(Duration::from_millis(500)).await;

    let attempts = s.attempts.lock().unwrap().clone();
    assert!(!attempts.is_empty(), "Arti should have tried to reach Tor");
    let allowed = tor_directory_addresses();
    assert!(allowed.len() > 50, "built-in relay list looks wrong: {}", allowed.len());
    for a in &attempts {
        assert!(allowed.contains(a), "connection attempt to {a}, which is not a Tor directory relay");
        assert!(!a.ip().is_loopback() && !a.ip().is_unspecified(), "local connection attempt {a}");
    }
    assert!(!s.net.is_ready());
    assert_eq!(t.queued(), 5, "no message was sent any other way");
    let distinct: HashSet<_> = attempts.iter().collect();
    println!("{} attempts to {} distinct Tor relays; every one in Arti's built-in list", attempts.len(), distinct.len());
    t.shutdown();
}
