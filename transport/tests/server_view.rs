//! What the server can learn. The full transport runs over real local sockets:
//! client (127.0.0.2) → relay standing in for Tor (127.0.0.3) → recording server.
//!
//! Proven here:
//! 1. The server never sees the client's IP address, neither as a peer address
//!    nor anywhere in the bytes it receives (several encodings, plus the
//!    machine's hostname and interface addresses), and sees no sender identity.
//! 2. Every cell is exactly the same size, and the server can't tell real
//!    messages from cover: not by timing, destination, type or content bytes.
//! 3. Each distinguisher *does* catch a leak in a deliberately broken client
//!    (controls), so (2) isn't passing because the tests are blind.
//! 4. With Tor down or the app in the background, nothing at all is sent.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing, clippy::type_complexity, clippy::collapsible_if)]

mod common;

use std::collections::{HashMap, HashSet};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use common::*;
use rand_core::{OsRng, RngCore};
use tokio::io::AsyncWriteExt;
use undertone_core::account::{Account, AccountNumber};
use undertone_core::sealed_sender::{self, ENVELOPE_LEN, VerifiedRecipient};
use undertone_transport::cell::{CELL_LEN, ClientCell};
use undertone_transport::driver::Transport;
use undertone_transport::network::{AnonymousNetwork, Purpose};
use undertone_transport::shaper::{Shaper, Tick, TrafficProfile};

const ALPHA: f64 = 1e-4; // significance level for "the server can tell"
const REAL: usize = 300;

fn fast_profile() -> TrafficProfile {
    TrafficProfile { send_mean: Duration::from_millis(4), fetch_interval: Duration::from_millis(60), fetch_jitter: Duration::from_millis(20) }
}

struct People {
    alice: Arc<Account>,
    contacts: Vec<(Account, VerifiedRecipient)>,
}

fn people() -> People {
    let contacts = (0..3)
        .map(|_| {
            let a = Account::generate_offline();
            let v = VerifiedRecipient::new(&a.public_identity(), &a.signed_kem_public_key()).unwrap();
            (a, v)
        })
        .collect();
    People { alice: Arc::new(Account::generate_offline()), contacts }
}

/// Real user behaviour: bursts of 1–4 messages, mostly to one person.
fn pick_real_destination(_p: &People) -> usize {
    match OsRng.next_u32() % 10 {
        0..=6 => 0,
        7 | 8 => 1,
        _ => 2,
    }
}

fn exp_ms(mean: f64) -> Duration {
    let u = ((OsRng.next_u64() >> 11) as f64 + 1.0) / (1u64 << 53) as f64;
    Duration::from_secs_f64(-u.ln() * mean / 1000.0)
}

fn real_envelope(p: &People, to: usize) -> Vec<u8> {
    // Session messages start with 0x02 (see core::session). Genuine envelope.
    let mut content = vec![0x02u8];
    content.extend((0..200).map(|_| OsRng.next_u32() as u8));
    sealed_sender::seal(&p.alice, &p.contacts[to].1, &content).unwrap()
}

/// Local IPv4 addresses from the kernel's routing table (all interfaces).
fn local_ipv4s() -> Vec<[u8; 4]> {
    let trie = std::fs::read_to_string("/proc/net/fib_trie").unwrap_or_default();
    let mut out = Vec::new();
    let lines: Vec<&str> = trie.lines().collect();
    for w in lines.windows(2) {
        if w[1].contains("/32 host LOCAL") {
            if let Some(ip) = w[0].split_whitespace().last().and_then(|s| s.parse::<std::net::Ipv4Addr>().ok()) {
                if !out.contains(&ip.octets()) {
                    out.push(ip.octets());
                }
            }
        }
    }
    out
}

struct Observed {
    puts: Vec<(f64, AccountNumber, Vec<u8>, bool)>, // (gap seconds, destination, envelope, is_real)
    /// (gap to the *next* cell, is_real): catches work done after a send.
    after: Vec<(f64, bool)>,
}

/// Splits the server's log into PUT observations labelled with ground truth.
fn label(log: &ServerLog, real: &HashSet<Vec<u8>>) -> Observed {
    let mut by_conn: HashMap<usize, Vec<&Seen>> = HashMap::new();
    for c in &log.cells {
        if c.bytes[0] == 0x01 {
            by_conn.entry(c.conn).or_default().push(c);
        }
    }
    let mut puts = Vec::new();
    let mut after = Vec::new();
    for cells in by_conn.values() {
        for w in cells.windows(2) {
            let env = w[0].bytes[9..9 + 3273].to_vec();
            after.push((w[1].at.duration_since(w[0].at).as_secs_f64(), real.contains(&env)));
        }
        for w in cells.windows(2) {
            let ClientCell::Put { mailbox, envelope } = ClientCell::decode(&w[1].bytes).unwrap() else { panic!() };
            let gap = w[1].at.duration_since(w[0].at).as_secs_f64();
            let env = envelope.to_vec();
            let is_real = real.contains(&env);
            puts.push((gap, mailbox, env, is_real));
        }
    }
    Observed { puts, after }
}

/// Runs every distinguisher the server could use; returns the p-values.
fn distinguishers(o: &Observed, mailboxes: &[AccountNumber]) -> HashMap<&'static str, f64> {
    let (real, cover): (Vec<_>, Vec<_>) = o.puts.iter().partition(|p| p.3);
    let gaps = |v: &[&(f64, AccountNumber, Vec<u8>, bool)]| v.iter().map(|p| p.0).collect::<Vec<_>>();
    let dest = |v: &[&(f64, AccountNumber, Vec<u8>, bool)]| {
        mailboxes.iter().map(|m| v.iter().filter(|p| p.1 == *m).count() as f64).collect::<Vec<_>>()
    };
    let bytes = |v: &[&(f64, AccountNumber, Vec<u8>, bool)]| byte_histogram(v.iter().map(|p| p.2.as_slice()));
    let first = |v: &[&(f64, AccountNumber, Vec<u8>, bool)]| byte_histogram(v.iter().map(|p| &p.2[..1]));
    let mut out = HashMap::new();
    out.insert("timing (gap before cell)", ks_test(&gaps(&real), &gaps(&cover)).1);
    let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len().max(1) as f64 * 1000.0;
    println!("mean gap before: real {:.3} ms, cover {:.3} ms", mean(&gaps(&real)), mean(&gaps(&cover)));
    let after = |want: bool| o.after.iter().filter(|a| a.1 == want).map(|a| a.0).collect::<Vec<_>>();
    out.insert("timing (gap after cell)", ks_test(&after(true), &after(false)).1);
    out.insert("destination mailbox", chi_square_2xk(&dest(&real), &dest(&cover)));
    out.insert("envelope byte distribution", chi_square_2xk(&bytes(&real), &bytes(&cover)));
    out.insert("envelope version byte", chi_square_2xk(&first(&real), &first(&cover)));
    out
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn server_sees_no_client_ip_and_cannot_tell_real_from_cover() {
    let p = Arc::new(people());
    let server = RecordingServer::start(vec![p.alice.public_identity()]).await;
    let relay = Relay::start(server.addr).await;
    let net = Arc::new(RelayNetwork::new(relay.addr));
    let contacts: Vec<_> = p.contacts.iter().map(|c| c.1.clone()).collect();
    let (transport, _incoming) = Transport::start(net.clone(), p.alice.clone(), contacts, fast_profile(), 100_000).unwrap();

    // Encrypt every message *before* the run, so the "user" does no CPU work while
    // the server measures. Only the transport's own behaviour is measured.
    let prepared: Vec<(usize, Vec<u8>)> = (0..REAL + 4)
        .map(|_| {
            let to = pick_real_destination(&p);
            (to, real_envelope(&p, to))
        })
        .collect();
    let real = Arc::new(Mutex::new(HashSet::new()));
    let mut next = prepared.into_iter();
    let mut sent = 0;
    while sent < REAL {
        tokio::time::sleep(exp_ms(70.0)).await;
        for _ in 0..(1 + OsRng.next_u32() % 4) {
            let Some((to, env)) = next.next() else { break };
            real.lock().unwrap().insert(env.clone());
            transport.send(p.contacts[to].0.number(), env).unwrap();
            sent += 1;
        }
    }
    while transport.queued() > 0 {
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    tokio::time::sleep(Duration::from_millis(300)).await;
    transport.shutdown();
    let stats = transport.stats();
    println!("transport stats: {stats:?}");
    // Precondition: the device kept up with the profile. If cover wasn't ready on
    // some ticks, timing would depend on what was sent and the test below would be
    // meaningless, so fail loudly instead.
    assert_eq!(stats.starved, 0, "cover generation fell behind the tick rate: {stats:?}");

    let log = server.log.lock().unwrap();
    let real = real.lock().unwrap();

    // 1a. The server's only peer is the relay; never the client's address.
    assert!(!log.peers.is_empty());
    for peer in &log.peers {
        assert_eq!(peer.ip(), std::net::IpAddr::V4(RELAY_IP), "server saw a non-relay peer");
        assert_ne!(peer.ip(), std::net::IpAddr::V4(CLIENT_IP));
    }
    // ...while the relay really did see the client at 127.0.0.2 (so the test is meaningful).
    assert!(relay.saw_clients.lock().unwrap().iter().all(|a| a.ip() == std::net::IpAddr::V4(CLIENT_IP)));
    // Different purposes never shared a connection (circuit isolation).
    let opened = net.opened.lock().unwrap().clone();
    assert!(opened.contains(&Purpose::Send) && opened.contains(&Purpose::Fetch));

    // 1b. No IP address, hostname or sender identity anywhere in what it received.
    let mut needles: Vec<(String, Vec<u8>)> = vec![
        ("client IP (bytes)".into(), CLIENT_IP.octets().to_vec()),
        ("client IP (text)".into(), CLIENT_IP.to_string().into_bytes()),
        ("client IP (u32 LE)".into(), u32::from(CLIENT_IP).to_le_bytes().to_vec()),
        ("client IP (v4-mapped v6)".into(), CLIENT_IP.to_ipv6_mapped().octets().to_vec()),
    ];
    for ip in local_ipv4s() {
        if ip[0] != 127 {
            needles.push((format!("interface IP {ip:?}"), ip.to_vec()));
            needles.push(("interface IP (text)".into(), std::net::Ipv4Addr::from(ip).to_string().into_bytes()));
        }
    }
    if let Ok(h) = std::fs::read_to_string("/proc/sys/kernel/hostname") {
        if h.trim().len() >= 4 {
            needles.push(("hostname".into(), h.trim().as_bytes().to_vec()));
        }
    }
    let me = p.alice.public_identity();
    let identity_needles = [
        ("sender account number", me.account.to_bytes().to_vec()),
        ("sender signing key", me.signing.as_bytes().to_vec()),
        ("sender DH key", me.dh.as_bytes().to_vec()),
    ];
    assert_eq!(log.partial_reads, 0, "every cell must decode");
    for cell in &log.cells {
        assert_eq!(cell.bytes.len(), CELL_LEN);
        for (what, n) in &needles {
            assert!(!contains(&cell.bytes, n), "server received {what}");
        }
        if cell.bytes[0] == 0x01 {
            for (what, n) in &identity_needles {
                assert!(!contains(&cell.bytes, n), "PUT revealed the {what}");
            }
        }
    }

    // 2. Every real message arrived exactly once, inside cover traffic.
    let o = label(&log, &real);
    let n_real = o.puts.iter().filter(|p| p.3).count();
    let n_cover = o.puts.len() - n_real;
    assert!(n_real >= REAL - 3, "real messages delivered: {n_real}"); // (first cell per connection has no gap)
    assert!(n_cover > 3 * n_real, "cover cells: {n_cover}");
    let mailboxes: Vec<_> = p.contacts.iter().map(|c| c.0.number()).collect();
    let pv = distinguishers(&o, &mailboxes);
    println!("real {n_real}, cover {n_cover}, p-values (≥ {ALPHA} = server can't tell): {pv:#?}");
    for (what, pval) in &pv {
        assert!(*pval >= ALPHA, "server can distinguish real from cover by {what} (p = {pval:e})");
    }
}

/* -------------------------------- controls -------------------------------- */

/// A broken client that writes real messages the moment the user sends them,
/// with cover on its own Poisson schedule. Timing must give it away.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn control_sending_real_messages_immediately_leaks_timing() {
    let p = Arc::new(people());
    let server = RecordingServer::start(vec![]).await;
    let relay = Relay::start(server.addr).await;
    let net = RelayNetwork::new(relay.addr);
    let mut stream = net.open(Purpose::Send).await.unwrap();
    let factory = undertone_transport::shaper::CoverFactory::new(&mut OsRng, p.alice.clone(), p.contacts.iter().map(|c| c.1.clone()).collect()).unwrap();
    let mut cover = Shaper::new(fast_profile(), 10);
    let mut real = HashSet::new();
    let mut next_burst = tokio::time::Instant::now() + exp_ms(70.0);
    let mut next_cover = tokio::time::Instant::now() + exp_ms(4.0);
    while real.len() < REAL {
        if next_burst < next_cover {
            tokio::time::sleep_until(next_burst).await;
            for _ in 0..(1 + OsRng.next_u32() % 4) {
                let to = pick_real_destination(&p);
                let env = real_envelope(&p, to);
                real.insert(env.clone());
                let cell = ClientCell::Put { mailbox: p.contacts[to].0.number(), envelope: Box::new(env.try_into().unwrap()) }.encode().unwrap();
                stream.write_all(cell.as_slice()).await.unwrap(); // immediately: the bug
            }
            next_burst = tokio::time::Instant::now() + exp_ms(70.0);
        } else {
            tokio::time::sleep_until(next_cover).await;
            cover.refill(&mut OsRng, &factory).unwrap();
            if let Some(Tick::Cover(cell, _)) = cover.take_tick().unwrap() {
                stream.write_all(cell.as_slice()).await.unwrap();
            }
            next_cover = tokio::time::Instant::now() + exp_ms(4.0);
        }
    }
    stream.flush().await.unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    let log = server.log.lock().unwrap();
    let o = label(&log, &real);
    let mailboxes: Vec<_> = p.contacts.iter().map(|c| c.0.number()).collect();
    let pv = distinguishers(&o, &mailboxes)["timing (gap before cell)"];
    assert!(pv < ALPHA, "the timing distinguisher must catch this leak (p = {pv:e})");
}

/// The bug the driver used to have: building cover right after each cover tick
/// (and not after real ones) on a relative schedule. The gap *after* a real
/// message is then shorter, and the "gap after" test must catch it.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn control_work_after_cover_ticks_leaks_timing() {
    let p = Arc::new(people());
    let server = RecordingServer::start(vec![]).await;
    let relay = Relay::start(server.addr).await;
    let net = RelayNetwork::new(relay.addr);
    let mut stream = net.open(Purpose::Send).await.unwrap();
    let factory = undertone_transport::shaper::CoverFactory::new(&mut OsRng, p.alice.clone(), p.contacts.iter().map(|c| c.1.clone()).collect()).unwrap();
    let mut shaper = Shaper::new(fast_profile(), 10_000);
    shaper.refill(&mut OsRng, &factory).unwrap();
    let mut real = HashSet::new();
    let mut ticks = 0;
    // 5,000 ticks: with 2,500 the leak was found only by a small margin
    // (p ≈ 2e-4 on fast machines), which made this control flaky.
    while ticks < 5000 {
        tokio::time::sleep(exp_ms(4.0)).await; // relative schedule: the bug
        if OsRng.next_u32().is_multiple_of(8) {
            let to = pick_real_destination(&p);
            let env = real_envelope(&p, to);
            real.insert(env.clone());
            shaper.enqueue(undertone_transport::shaper::Outgoing::new(p.contacts[to].0.number(), Box::new(env.try_into().unwrap()))).unwrap();
        }
        let tick = shaper.take_tick().unwrap().unwrap();
        stream.write_all(tick.cell().as_slice()).await.unwrap();
        if matches!(tick, Tick::Cover(..)) {
            shaper.refill(&mut OsRng, &factory).unwrap(); // work only after cover: the bug
        }
        ticks += 1;
    }
    stream.flush().await.unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    let log = server.log.lock().unwrap();
    let o = label(&log, &real);
    let mailboxes: Vec<_> = p.contacts.iter().map(|c| c.0.number()).collect();
    let pv = distinguishers(&o, &mailboxes)["timing (gap after cell)"];
    assert!(pv < ALPHA, "the gap-after test must catch work done after cover ticks (p = {pv:e})");
}

/// Cover spread evenly over contacts while real traffic favours one person:
/// the destination test must catch it.
#[test]
fn control_uniform_cover_destinations_leak() {
    let p = people();
    let factory = undertone_transport::shaper::CoverFactory::new(&mut OsRng, p.alice.clone(), p.contacts.iter().map(|c| c.1.clone()).collect()).unwrap();
    let mut s = Shaper::new(fast_profile(), 10); // never sees real traffic → uniform cover
    let mailboxes: Vec<_> = p.contacts.iter().map(|c| c.0.number()).collect();
    let mut cover = vec![0f64; 3];
    for _ in 0..1500 {
        s.refill(&mut OsRng, &factory).unwrap();
        let Some(Tick::Cover(cell, _)) = s.take_tick().unwrap() else { panic!() };
        let ClientCell::Put { mailbox, .. } = ClientCell::decode(cell.as_slice()).unwrap() else { panic!() };
        cover[mailboxes.iter().position(|m| *m == mailbox).unwrap()] += 1.0;
    }
    let real = [210.0, 60.0, 30.0]; // 70 / 20 / 10
    let pv = chi_square_2xk(&real, &cover);
    assert!(pv < ALPHA, "destination test must catch uniform cover (p = {pv:e})");
}

/// Cover made of random bytes instead of genuine envelopes: content gives it away.
#[test]
fn control_random_bytes_cover_is_detectable() {
    let p = people();
    let genuine: Vec<Vec<u8>> = (0..200).map(|i| real_envelope(&p, i % 3)).collect();
    let random: Vec<Vec<u8>> = (0..200)
        .map(|_| {
            let mut v = vec![0u8; ENVELOPE_LEN];
            OsRng.fill_bytes(&mut v);
            v
        })
        .collect();
    let first = |v: &[Vec<u8>]| byte_histogram(v.iter().map(|e| &e[..1]));
    let pv = chi_square_2xk(&first(&genuine), &first(&random));
    assert!(pv < ALPHA, "version-byte test must catch random cover (p = {pv:e})");
    // And genuine cover passes the same test against genuine real envelopes.
    let more: Vec<Vec<u8>> = (0..200).map(|i| real_envelope(&p, i % 3)).collect();
    assert!(chi_square_2xk(&first(&genuine), &first(&more)) >= ALPHA);
}

/* -------------------- nothing leaves when it shouldn't -------------------- */

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn with_tor_down_nothing_is_sent_and_messages_wait() {
    let p = Arc::new(people());
    let server = RecordingServer::start(vec![p.alice.public_identity()]).await;
    let relay = Relay::start(server.addr).await;
    let net = Arc::new(RelayNetwork::new(relay.addr));
    net.ready.store(false, Ordering::SeqCst); // Tor not connected
    let (transport, _rx) = Transport::start(net.clone(), p.alice.clone(), p.contacts.iter().map(|c| c.1.clone()).collect(), fast_profile(), 100).unwrap();
    let mut envs = HashSet::new();
    for i in 0..5 {
        let env = real_envelope(&p, i % 3);
        envs.insert(env.clone());
        transport.send(p.contacts[i % 3].0.number(), env).unwrap();
    }
    tokio::time::sleep(Duration::from_millis(600)).await; // ~150 ticks, ~10 fetch slots
    assert!(net.opened.lock().unwrap().is_empty(), "a stream was opened while Tor was down");
    assert!(relay.saw_clients.lock().unwrap().is_empty(), "a packet left the device");
    assert!(server.log.lock().unwrap().cells.is_empty());
    assert_eq!(transport.queued(), 5, "real messages must wait in memory");

    net.ready.store(true, Ordering::SeqCst); // Tor comes up
    while transport.queued() > 0 {
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    tokio::time::sleep(Duration::from_millis(100)).await;
    let log = server.log.lock().unwrap();
    let delivered = log
        .cells
        .iter()
        .filter(|c| c.bytes[0] == 0x01 && envs.contains(&c.bytes[9..9 + ENVELOPE_LEN]))
        .count();
    assert_eq!(delivered, 5);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn in_the_background_nothing_is_sent() {
    let p = Arc::new(people());
    let server = RecordingServer::start(vec![p.alice.public_identity()]).await;
    let relay = Relay::start(server.addr).await;
    let net = Arc::new(RelayNetwork::new(relay.addr));
    let (transport, _rx) = Transport::start(net.clone(), p.alice.clone(), p.contacts.iter().map(|c| c.1.clone()).collect(), fast_profile(), 100).unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    transport.on_background();
    tokio::time::sleep(Duration::from_millis(50)).await; // a tick already in flight may finish
    let before = server.log.lock().unwrap().cells.len();
    assert!(before > 10, "foreground traffic expected");
    transport.send(p.contacts[0].0.number(), real_envelope(&p, 0)).unwrap();
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(server.log.lock().unwrap().cells.len(), before, "traffic while in the background");
    assert_eq!(transport.queued(), 1);
    transport.on_foreground();
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(server.log.lock().unwrap().cells.len() > before);
    assert_eq!(transport.queued(), 0);
}
