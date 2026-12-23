//! Test fixtures: a recording mailbox server, a loopback relay standing in for
//! Tor, and statistics for the indistinguishability tests.
//!
//! Addresses: the client binds 127.0.0.2, the relay 127.0.0.3, the server
//! 127.0.0.1. With real Tor the server is an onion service and sees no client
//! address at all. Here the relay plays Tor's part, so the server's only
//! network view is the relay.
#![allow(dead_code, clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing, clippy::type_complexity, clippy::while_let_loop, clippy::collapsible_if)]

use std::collections::{HashMap, VecDeque};
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use async_trait::async_trait;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpSocket};
use undertone_core::account::{AccountNumber, PublicIdentity};
use undertone_transport::TransportError;
use undertone_transport::cell::{CELL_LEN, ClientCell, FETCH_BATCH, FETCH_CONTEXT, ServerCell, fetch_message};
use undertone_transport::network::{AnonymousNetwork, Purpose, ServerStream};

pub const CLIENT_IP: Ipv4Addr = Ipv4Addr::new(127, 0, 0, 2);
pub const RELAY_IP: Ipv4Addr = Ipv4Addr::new(127, 0, 0, 3);

/* ------------------------------ the server ------------------------------- */

/// One cell as the server saw it.
#[derive(Clone)]
pub struct Seen {
    pub at: Instant,
    pub peer: SocketAddr,
    pub conn: usize,
    pub bytes: Vec<u8>,
}

#[derive(Default)]
pub struct ServerLog {
    pub cells: Vec<Seen>,
    pub peers: Vec<SocketAddr>,
    pub partial_reads: usize,
}

/// RAM-only mailbox server that records everything it observes.
pub struct RecordingServer {
    pub addr: SocketAddr,
    pub log: Arc<Mutex<ServerLog>>,
}

impl RecordingServer {
    pub async fn start(identities: Vec<PublicIdentity>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let log = Arc::new(Mutex::new(ServerLog::default()));
        let ids: Arc<HashMap<AccountNumber, PublicIdentity>> = Arc::new(identities.into_iter().map(|i| (i.account, i)).collect());
        let mailboxes: Arc<Mutex<HashMap<AccountNumber, VecDeque<(u64, Box<[u8; 3273]>)>>>> = Arc::default();
        let next_id = Arc::new(Mutex::new(1u64));
        let l2 = log.clone();
        tokio::spawn(async move {
            let mut conn = 0usize;
            loop {
                let (mut s, peer) = listener.accept().await.unwrap();
                conn += 1;
                let (log, ids, mailboxes, next_id) = (l2.clone(), ids.clone(), mailboxes.clone(), next_id.clone());
                log.lock().unwrap().peers.push(peer);
                tokio::spawn(async move {
                    let mut buf = vec![0u8; CELL_LEN];
                    loop {
                        match s.read_exact(&mut buf).await {
                            Ok(_) => {}
                            Err(_) => break,
                        }
                        log.lock().unwrap().cells.push(Seen { at: Instant::now(), peer, conn, bytes: buf.clone() });
                        match ClientCell::decode(&buf) {
                            Ok(ClientCell::Put { mailbox, envelope }) => {
                                let id = {
                                    let mut n = next_id.lock().unwrap();
                                    *n += 1;
                                    *n
                                };
                                mailboxes.lock().unwrap().entry(mailbox).or_default().push_back((id, envelope));
                            }
                            Ok(ClientCell::Fetch { mailbox, window, nonce, signature }) => {
                                let ok = ids.get(&mailbox).is_some_and(|id| {
                                    id.verify(FETCH_CONTEXT, &fetch_message(mailbox, window, &nonce), &ed25519_dalek::Signature::from_bytes(&signature)).is_ok()
                                });
                                let mut out = Vec::new();
                                if ok {
                                    let mb = mailboxes.lock().unwrap();
                                    if let Some(q) = mb.get(&mailbox) {
                                        for (id, env) in q.iter().take(FETCH_BATCH) {
                                            out.push(ServerCell::Deliver { id: *id, envelope: env.clone() });
                                        }
                                    }
                                }
                                while out.len() < FETCH_BATCH {
                                    out.push(ServerCell::Filler);
                                }
                                for c in out {
                                    if s.write_all(c.encode().unwrap().as_slice()).await.is_err() {
                                        return;
                                    }
                                }
                            }
                            Ok(ClientCell::Register { .. } | ClientCell::Upload { .. }) => {}
                            // This stand-in has no directory; it answers like an empty one.
                            Ok(ClientCell::GetBundle { .. }) => {
                                if s.write_all(ServerCell::Bundle(None).encode().unwrap().as_slice()).await.is_err() {
                                    return;
                                }
                            }
                            Ok(ClientCell::Owner { .. }) => {
                                if s.write_all(ServerCell::OwnerReply(None).encode().unwrap().as_slice()).await.is_err() {
                                    return;
                                }
                            }
                            Ok(ClientCell::Status { .. }) => {
                                let r = ServerCell::StatusReply { has_entry: false, one_time_prekeys: 0, one_time_kem_prekeys: 0 };
                                if s.write_all(r.encode().unwrap().as_slice()).await.is_err() {
                                    return;
                                }
                            }
                            Ok(ClientCell::Ack { mailbox, ids: acked }) => {
                                if let Some(q) = mailboxes.lock().unwrap().get_mut(&mailbox) {
                                    q.retain(|(id, _)| !acked.contains(id));
                                }
                            }
                            Err(_) => log.lock().unwrap().partial_reads += 1,
                        }
                    }
                });
            }
        });
        Self { addr, log }
    }
}

/* --------------------- the relay (stand-in for Tor) ---------------------- */

pub struct Relay {
    pub addr: SocketAddr,
    /// Addresses the relay accepted connections from (the client's real IP).
    pub saw_clients: Arc<Mutex<Vec<SocketAddr>>>,
}

impl Relay {
    pub async fn start(server: SocketAddr) -> Self {
        let listener = TcpListener::bind(SocketAddr::new(IpAddr::V4(RELAY_IP), 0)).await.unwrap();
        let addr = listener.local_addr().unwrap();
        let saw = Arc::new(Mutex::new(Vec::new()));
        let saw2 = saw.clone();
        tokio::spawn(async move {
            loop {
                let (mut inbound, from) = listener.accept().await.unwrap();
                saw2.lock().unwrap().push(from);
                tokio::spawn(async move {
                    let sock = TcpSocket::new_v4().unwrap();
                    sock.bind(SocketAddr::new(IpAddr::V4(RELAY_IP), 0)).unwrap();
                    let mut outbound = sock.connect(server).await.unwrap();
                    let _ = tokio::io::copy_bidirectional(&mut inbound, &mut outbound).await;
                });
            }
        });
        Self { addr, saw_clients: saw }
    }
}

/// An `AnonymousNetwork` that reaches the server only through the relay,
/// from the client's own address 127.0.0.2. Test-only.
pub struct RelayNetwork {
    pub relay: SocketAddr,
    pub ready: AtomicBool,
    pub opened: Mutex<Vec<Purpose>>,
}

impl RelayNetwork {
    pub fn new(relay: SocketAddr) -> Self {
        Self { relay, ready: AtomicBool::new(true), opened: Mutex::new(Vec::new()) }
    }
}

#[async_trait]
impl AnonymousNetwork for RelayNetwork {
    fn is_ready(&self) -> bool {
        self.ready.load(Ordering::SeqCst)
    }
    async fn open(&self, purpose: Purpose) -> Result<Box<dyn ServerStream>, TransportError> {
        if !self.is_ready() {
            return Err(TransportError::NotConnected);
        }
        self.opened.lock().unwrap().push(purpose);
        let sock = TcpSocket::new_v4().map_err(|_| TransportError::NotConnected)?;
        sock.bind(SocketAddr::new(IpAddr::V4(CLIENT_IP), 0)).map_err(|_| TransportError::NotConnected)?;
        let s = sock.connect(self.relay).await.map_err(|_| TransportError::NotConnected)?;
        Ok(Box::new(s))
    }
}

/* ------------------------------- statistics ------------------------------ */

/// Two-sample Kolmogorov–Smirnov test; returns (D, p-value).
pub fn ks_test(a: &[f64], b: &[f64]) -> (f64, f64) {
    let mut a = a.to_vec();
    let mut b = b.to_vec();
    a.sort_by(f64::total_cmp);
    b.sort_by(f64::total_cmp);
    let (n, m) = (a.len() as f64, b.len() as f64);
    let (mut i, mut j, mut d) = (0usize, 0usize, 0f64);
    while i < a.len() && j < b.len() {
        let x = a[i].min(b[j]);
        while i < a.len() && a[i] <= x {
            i += 1;
        }
        while j < b.len() && b[j] <= x {
            j += 1;
        }
        d = d.max((i as f64 / n - j as f64 / m).abs());
    }
    let ne = n * m / (n + m);
    let lambda = (ne.sqrt() + 0.12 + 0.11 / ne.sqrt()) * d;
    let mut p = 0.0;
    for k in 1..=100 {
        let k = k as f64;
        p += 2.0 * (-1f64).powf(k - 1.0) * (-2.0 * k * k * lambda * lambda).exp();
    }
    (d, p.clamp(0.0, 1.0))
}

/// Chi-square test of independence for a 2 × k table; returns p-value.
pub fn chi_square_2xk(a: &[f64], b: &[f64]) -> f64 {
    let (sa, sb): (f64, f64) = (a.iter().sum(), b.iter().sum());
    let total = sa + sb;
    let mut chi = 0.0;
    let mut df = 0usize;
    for (x, y) in a.iter().zip(b) {
        let col = x + y;
        if col == 0.0 {
            continue;
        }
        df += 1;
        for (obs, row) in [(x, sa), (y, sb)] {
            let exp = row * col / total;
            chi += (obs - exp).powi(2) / exp;
        }
    }
    1.0 - chi2_cdf(chi, df.saturating_sub(1).max(1) as f64)
}

/// Regularized lower incomplete gamma P(s, x), by series / continued fraction.
fn gamma_p(s: f64, x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    let ln_gamma = |z: f64| {
        // Lanczos approximation.
        let g = 7.0;
        let c = [0.999_999_999_999_809_9, 676.5203681218851, -1259.1392167224028, 771.323_428_777_653_1, -176.615_029_162_140_6, 12.507343278686905, -0.13857109526572012, 9.984_369_578_019_572e-6, 1.5056327351493116e-7];
        let z = z - 1.0;
        let mut a = c[0];
        for (i, ci) in c.iter().enumerate().skip(1) {
            a += ci / (z + i as f64);
        }
        let t = z + g + 0.5;
        0.5 * (2.0 * std::f64::consts::PI).ln() + (z + 0.5) * t.ln() - t + a.ln()
    };
    if x < s + 1.0 {
        let (mut sum, mut term, mut n) = (1.0 / s, 1.0 / s, s);
        for _ in 0..1000 {
            n += 1.0;
            term *= x / n;
            sum += term;
            if term.abs() < sum.abs() * 1e-15 {
                break;
            }
        }
        (sum.ln() - x + s * x.ln() - ln_gamma(s)).exp()
    } else {
        // Continued fraction for Q, then P = 1 − Q (Lentz).
        let (mut b, mut c, mut d) = (x + 1.0 - s, 1e300, 1.0 / (x + 1.0 - s));
        let mut h = d;
        for i in 1..1000 {
            let an = -(i as f64) * (i as f64 - s);
            b += 2.0;
            d = an * d + b;
            if d.abs() < 1e-300 {
                d = 1e-300;
            }
            c = b + an / c;
            if c.abs() < 1e-300 {
                c = 1e-300;
            }
            d = 1.0 / d;
            let del = d * c;
            h *= del;
            if (del - 1.0).abs() < 1e-15 {
                break;
            }
        }
        1.0 - (-x + s * x.ln() - ln_gamma(s)).exp() * h
    }
}

fn chi2_cdf(x: f64, df: f64) -> f64 {
    gamma_p(df / 2.0, x / 2.0)
}

/// Counts of each byte value 0..=255 over the given slices.
pub fn byte_histogram<'a>(chunks: impl Iterator<Item = &'a [u8]>) -> Vec<f64> {
    let mut h = vec![0f64; 256];
    for c in chunks {
        for b in c {
            h[usize::from(*b)] += 1.0;
        }
    }
    h
}

pub fn contains(hay: &[u8], needle: &[u8]) -> bool {
    !needle.is_empty() && hay.windows(needle.len()).any(|w| w == needle)
}

#[test]
fn statistics_helpers_are_sane() {
    // Same distribution → high p; very different → tiny p.
    let a: Vec<f64> = (0..500).map(|i| (i % 97) as f64).collect();
    let b: Vec<f64> = (0..400).map(|i| ((i * 7) % 97) as f64).collect();
    assert!(ks_test(&a, &b).1 > 0.05);
    let c: Vec<f64> = (0..400).map(|i| (i % 97) as f64 + 40.0).collect();
    assert!(ks_test(&a, &c).1 < 1e-6);
    assert!(chi_square_2xk(&[100.0, 100.0, 100.0], &[98.0, 103.0, 99.0]) > 0.5);
    assert!(chi_square_2xk(&[300.0, 10.0, 10.0], &[100.0, 100.0, 100.0]) < 1e-9);
    // Known value: P(χ²₂ ≤ 5.991) ≈ 0.95.
    assert!((chi2_cdf(5.991, 2.0) - 0.95).abs() < 1e-3);
    assert!((chi2_cdf(30.0, 20.0) - 0.930).abs() < 2e-3);
}
