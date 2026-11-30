//! The bot end to end: an in-process relay (the real handler), the bot, and a
//! "phone" that finds the bot by number in the directory, starts a session,
//! writes twice and must get two encrypted replies.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rand_core::OsRng;
use undertone_bot::{Identity, LoopbackNetwork, run};
use undertone_core::account::Account;
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_core::session::Session;
use undertone_server::conn::{ConnConfig, serve};
use undertone_server::store::{Limits, Store};
use undertone_core::account::SignedKemPublicKey;
use undertone_core::prekeys::{KemPreKey, KemPreKeyPublic, OneTimePreKeyPublic, SignedPreKey, SignedPreKeyPublic};
use undertone_transport::directory::{PrekeyPublisher, fetch_bundle};
use undertone_transport::driver::Transport;
use undertone_transport::shaper::{TrafficProfile, is_cover};

fn window() -> u32 {
    (SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() / 3600) as u32
}

fn quick() -> TrafficProfile {
    TrafficProfile { send_mean: Duration::from_millis(20), fetch_interval: Duration::from_millis(80), fetch_jitter: Duration::from_millis(20) }
}

/// The phone publishes its keys like the app does (the bot looks them up to reply).
struct PhoneKeys(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic);
impl PrekeyPublisher for PhoneKeys {
    fn entry(&self) -> Option<(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic)> {
        Some((self.0.clone(), self.1.clone(), self.2.clone()))
    }
    fn one_time(&self, _: usize, _: usize) -> (Vec<OneTimePreKeyPublic>, Vec<KemPreKeyPublic>) {
        (Vec::new(), Vec::new())
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn the_bot_answers_through_the_relay() {
    // The relay.
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let store = Arc::new(Store::new(Limits::default()));
    let cfg = Arc::new(ConnConfig { idle: Duration::from_secs(30), window, owner: None, memory_locked: false });
    tokio::spawn(async move {
        loop {
            let (s, _) = listener.accept().await.unwrap();
            let (store, cfg) = (store.clone(), cfg.clone());
            tokio::spawn(async move { serve(s, &store, &cfg).await });
        }
    });

    // The bot.
    let bot = Identity::generate();
    let bot_number = bot.account.number();
    tokio::spawn(run(Arc::new(LoopbackNetwork::new(addr).unwrap()), bot, quick()));

    // The phone: knows only the bot's number.
    let net = Arc::new(LoopbackNetwork::new(addr).unwrap());
    let d = tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            if let Ok(Some(d)) = fetch_bundle(net.as_ref(), bot_number).await {
                break d;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("the bot publishes its keys");
    assert!(d.bundle.one_time_prekey.is_none() && d.bundle.kem_prekey.last_resort, "no one-time keys, by design");
    let me = Arc::new(Account::generate_offline());
    let to_bot = VerifiedRecipient::new(&d.bundle.identity, &d.sealed_sender_key).unwrap();
    let mut session = Session::initiate(&mut OsRng, &me, &d.bundle.identity, &d.bundle).unwrap();
    let (phone, mut inbox) = Transport::start(net.clone(), me.clone(), vec![to_bot.clone()], quick(), 16).unwrap();
    phone.set_publisher(Arc::new(PhoneKeys(
        me.signed_kem_public_key(),
        SignedPreKey::generate(&mut OsRng, &me, 1).public(),
        KemPreKey::generate(&mut OsRng, &me, 1, true).public(),
    )));

    for (text, expect) in [("hello bot, testing", "18 characters"), ("ping", "pong")] {
        let wire = session.encrypt(text.as_bytes()).unwrap();
        phone.send(bot_number, sealed_sender::seal(&me, &to_bot, &wire).unwrap()).unwrap();
        let reply = tokio::time::timeout(Duration::from_secs(20), async {
            loop {
                let got = inbox.recv().await.unwrap();
                let opened = sealed_sender::open(&me, got.envelope.as_slice()).unwrap();
                if is_cover(&opened.content) {
                    continue;
                }
                assert!(opened.sender == d.bundle.identity, "the reply is from the bot");
                break String::from_utf8(session.decrypt(&mut OsRng, &opened.sender, &opened.content).unwrap().to_vec()).unwrap();
            }
        })
        .await
        .expect("the bot replies");
        assert!(reply.contains(expect), "{reply}");
        assert!(!reply.contains("testing"), "the bot never quotes the message");
    }
}

/// The bug from the field: in the Fast profile, cover traffic filled the bot's
/// mailbox faster than 4-per-fetch could empty it, and "ping" queued behind
/// hundreds of envelopes. With draining, a big backlog clears in a few ticks.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn a_backlog_doesnt_bury_new_messages() {
    use tokio::io::AsyncWriteExt;
    use undertone_core::sealed_sender::ENVELOPE_LEN;
    use undertone_transport::cell::ClientCell;

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let store = Arc::new(Store::new(Limits::default()));
    let cfg = Arc::new(ConnConfig { idle: Duration::from_secs(30), window, owner: None, memory_locked: false });
    let (s2, c2) = (store.clone(), cfg.clone());
    tokio::spawn(async move {
        loop {
            let (s, _) = listener.accept().await.unwrap();
            let (store, cfg) = (s2.clone(), c2.clone());
            tokio::spawn(async move { serve(s, &store, &cfg).await });
        }
    });

    // The bot on the real Fast profile (fetch every 4-6 s).
    let bot = Identity::generate();
    let bot_number = bot.account.number();
    tokio::spawn(run(Arc::new(LoopbackNetwork::new(addr).unwrap()), bot, TrafficProfile::FAST));
    let net = Arc::new(LoopbackNetwork::new(addr).unwrap());
    let d = tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            if let Ok(Some(d)) = fetch_bundle(net.as_ref(), bot_number).await {
                break d;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("bot published");

    // 150 junk envelopes waiting in the bot's mailbox.
    let mut raw = tokio::net::TcpStream::connect(addr).await.unwrap();
    for i in 0..150u8 {
        let cell = ClientCell::Put { mailbox: bot_number, envelope: Box::new([i; ENVELOPE_LEN]) }.encode().unwrap();
        raw.write_all(cell.as_slice()).await.unwrap();
    }
    raw.flush().await.unwrap();
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(store.queued(bot_number) >= 100, "backlog in place");

    let me = Arc::new(Account::generate_offline());
    let to_bot = VerifiedRecipient::new(&d.bundle.identity, &d.sealed_sender_key).unwrap();
    let mut session = Session::initiate(&mut OsRng, &me, &d.bundle.identity, &d.bundle).unwrap();
    let (phone, mut inbox) = Transport::start(net.clone(), me.clone(), vec![to_bot.clone()], quick(), 16).unwrap();
    phone.set_publisher(Arc::new(PhoneKeys(
        me.signed_kem_public_key(),
        SignedPreKey::generate(&mut OsRng, &me, 1).public(),
        KemPreKey::generate(&mut OsRng, &me, 1, true).public(),
    )));
    let wire = session.encrypt(b"ping").unwrap();
    phone.send(bot_number, sealed_sender::seal(&me, &to_bot, &wire).unwrap()).unwrap();
    // Old behaviour: ~150 / (4 per 5 s) ≈ 3 minutes. Now: a few fetch ticks.
    let reply = tokio::time::timeout(Duration::from_secs(40), async {
        loop {
            let got = inbox.recv().await.unwrap();
            let opened = sealed_sender::open(&me, got.envelope.as_slice()).unwrap();
            if !is_cover(&opened.content) {
                break String::from_utf8(session.decrypt(&mut OsRng, &opened.sender, &opened.content).unwrap().to_vec()).unwrap();
            }
        }
    })
    .await
    .expect("the reply isn't stuck behind the backlog");
    assert!(reply.contains("pong"));
}
