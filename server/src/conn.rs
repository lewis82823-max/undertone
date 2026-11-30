//! One client connection: read fixed-size cells, act, answer FETCH.
//!
//! The handler is given only a byte stream. It never receives a peer address
//! or a time (the FETCH window check reads a clock *function*, and the result is
//! not stored). Envelope bytes travel only through heap buffers that are wiped:
//! * the read buffer is zeroized after every cell;
//! * a PUT's envelope is copied heap→heap into its own `SecretBox` (the generic
//!   cell decoder isn't used for PUT, because it would leave stack copies);
//! * on FETCH each envelope is copied into a heap DELIVER cell, written, and then
//!   both buffers are zeroized at once. If the write fails, the envelope goes
//!   back to the front of the mailbox instead.
//!
//! The prekey directory (UPLOAD, GET_BUNDLE, STATUS) carries only public keys.
//! UPLOAD and STATUS must be signed by the mailbox owner; GET_BUNDLE is open to
//! anyone and always gets exactly one BUNDLE cell back, found or not.
//!
//! OWNER requests come only from the account pinned with `--owner`. They return
//! totals (never anything about a particular account) and can erase every
//! waiting message. Anyone else gets the same-size reply with nothing in it.

use std::time::Duration;

use ed25519_dalek::Signature;
use rand_core::{OsRng, RngCore};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use undertone_core::account::{AccountNumber, PublicIdentity};
use undertone_core::sealed_sender::ENVELOPE_LEN;
use undertone_core::secret::SecretBox;
use undertone_transport::cell::{
    CELL_LEN, ClientCell, ENVELOPE_OFFSET, FETCH_BATCH, FETCH_CONTEXT, OWNER_CONTEXT, OwnerCommand, REGISTER_CONTEXT, STATUS_CONTEXT,
    ServerCell, UPLOAD_CONTEXT, fetch_message, kind, owner_message, upload_body,
};
use zeroize::Zeroize;

use crate::store::{Envelope, Store};

/// Per-connection settings.
#[derive(Clone)]
pub struct ConnConfig {
    /// Close a connection that sends nothing for this long.
    pub idle: Duration,
    /// Current FETCH window (hours since the Unix epoch). Read, never stored.
    pub window: fn() -> u32,
    /// The relay owner's identity (`--owner`), if one is configured.
    pub owner: Option<PublicIdentity>,
    /// Memory is locked against swap (reported to the owner).
    pub memory_locked: bool,
}

type Cell = SecretBox<CELL_LEN>;

fn filler() -> Cell {
    let mut c = Cell::zeroed();
    c[0] = kind::FILLER;
    c
}

/// Serves one connection until it closes, idles out or misbehaves.
pub async fn serve<S: AsyncRead + AsyncWrite + Unpin>(mut stream: S, store: &Store, cfg: &ConnConfig) {
    let mut buf = Cell::zeroed();
    loop {
        let read = tokio::time::timeout(cfg.idle, stream.read_exact(buf.as_mut_slice())).await;
        let keep = match read {
            Ok(Ok(_)) => handle(&mut stream, &buf, store, cfg).await,
            _ => false,
        };
        buf.zeroize();
        if !keep {
            return;
        }
    }
}

fn mailbox_at(cell: &[u8]) -> Option<AccountNumber> {
    let bytes: [u8; 8] = cell.get(1..9)?.try_into().ok()?;
    AccountNumber::from_bytes(bytes).ok()
}

async fn handle<S: AsyncWrite + Unpin>(stream: &mut S, cell: &Cell, store: &Store, cfg: &ConnConfig) -> bool {
    match cell[0] {
        kind::PUT => {
            let Some(mailbox) = mailbox_at(cell.as_slice()) else { return false };
            let end = ENVELOPE_OFFSET + ENVELOPE_LEN;
            let (Some(env_bytes), Some(padding)) = (cell.get(ENVELOPE_OFFSET..end), cell.get(end..)) else { return false };
            if padding.iter().any(|b| *b != 0) {
                return false;
            }
            // Heap → heap; refused envelopes are wiped by drop inside `put`.
            let Ok(envelope) = Envelope::from_slice(env_bytes) else { return false };
            store.put(mailbox, envelope);
            true
        }
        kind::REGISTER => {
            let Ok(ClientCell::Register { identity, signature }) = ClientCell::decode(cell.as_slice()) else { return false };
            let Ok(id) = PublicIdentity::from_bytes(&identity) else { return false };
            if id.verify(REGISTER_CONTEXT, &identity, &Signature::from_bytes(&signature)).is_ok() {
                store.register(id);
            }
            true
        }
        kind::FETCH => {
            let Ok(ClientCell::Fetch { mailbox, window, nonce, signature }) = ClientCell::decode(cell.as_slice()) else { return false };
            let now = (cfg.window)();
            let fresh = window.abs_diff(now) <= 1;
            let authorized = fresh
                && store.identity(mailbox).is_some_and(|id| {
                    id.verify(FETCH_CONTEXT, &fetch_message(mailbox, window, &nonce), &Signature::from_bytes(&signature)).is_ok()
                });
            // Unauthorized: the same reply shape (all fillers), so nothing is learned.
            let envelopes = if authorized { store.take(mailbox, FETCH_BATCH) } else { Vec::new() };
            deliver(stream, store, mailbox, envelopes).await
        }
        kind::UPLOAD => {
            let Ok(ClientCell::Upload { mailbox, window, nonce, upload, signature }) = ClientCell::decode(cell.as_slice()) else { return false };
            let fresh = window.abs_diff((cfg.window)()) <= 1;
            let signed = fresh
                && store.identity(mailbox).is_some_and(|id| {
                    upload_body(mailbox, window, &nonce, &upload)
                        .is_ok_and(|body| id.verify(UPLOAD_CONTEXT, &body, &Signature::from_bytes(&signature)).is_ok())
                });
            // Forged or stale uploads are dropped silently (no reply either way).
            if signed {
                store.publish(mailbox, upload);
            }
            true
        }
        kind::GET_BUNDLE => {
            let Ok(ClientCell::GetBundle { mailbox }) = ClientCell::decode(cell.as_slice()) else { return false };
            let reply = ServerCell::Bundle(store.bundle(mailbox).map(Box::new));
            reply_with(stream, &reply).await
        }
        kind::STATUS => {
            let Ok(ClientCell::Status { mailbox, window, nonce, signature }) = ClientCell::decode(cell.as_slice()) else { return false };
            let fresh = window.abs_diff((cfg.window)()) <= 1;
            let authorized = fresh
                && store.identity(mailbox).is_some_and(|id| {
                    id.verify(STATUS_CONTEXT, &fetch_message(mailbox, window, &nonce), &Signature::from_bytes(&signature)).is_ok()
                });
            let st = if authorized { Some(store.directory_status(mailbox)) } else { None };
            let reply = ServerCell::StatusReply {
                has_entry: st.is_some_and(|s| s.has_entry),
                one_time_prekeys: st.map_or(0, |s| s.one_time_prekeys),
                one_time_kem_prekeys: st.map_or(0, |s| s.one_time_kem_prekeys),
            };
            reply_with(stream, &reply).await
        }
        kind::OWNER => {
            let Ok(ClientCell::Owner { mailbox, window, nonce, command, signature }) = ClientCell::decode(cell.as_slice()) else {
                return false;
            };
            let fresh = window.abs_diff((cfg.window)()) <= 1;
            let signed = fresh
                && cfg.owner.as_ref().is_some_and(|o| {
                    o.account == mailbox
                        && o.verify(OWNER_CONTEXT, &owner_message(command, mailbox, window, &nonce), &Signature::from_bytes(&signature)).is_ok()
                });
            // The nonce is remembered only for genuine requests, so junk can't flush it.
            let reply = if signed && store.fresh_owner_nonce(nonce) {
                let erased = if command == OwnerCommand::EraseWaiting { store.erase_waiting() } else { 0 };
                Some(undertone_transport::cell::RelayStats { memory_locked: cfg.memory_locked, erased, ..store.relay_stats() })
            } else {
                None
            };
            reply_with(stream, &ServerCell::OwnerReply(reply)).await
        }
        kind::ACK => {
            // Envelopes were already wiped when delivered; ACK is accepted for the
            // fixed traffic shape only.
            ClientCell::decode(cell.as_slice()).is_ok()
        }
        _ => false,
    }
}

async fn reply_with<S: AsyncWrite + Unpin>(stream: &mut S, reply: &ServerCell) -> bool {
    let Ok(out) = reply.encode() else { return false };
    stream.write_all(out.as_slice()).await.is_ok() && stream.flush().await.is_ok()
}

/// Writes exactly FETCH_BATCH cells. Each envelope is wiped right after its cell
/// is written; on a write error the rest go back into the mailbox.
async fn deliver<S: AsyncWrite + Unpin>(stream: &mut S, store: &Store, mailbox: AccountNumber, envelopes: Vec<Envelope>) -> bool {
    let mut pending: std::collections::VecDeque<Envelope> = envelopes.into();
    for _ in 0..FETCH_BATCH {
        match pending.pop_front() {
            Some(mut env) => {
                let mut out = Cell::zeroed();
                out[0] = kind::DELIVER;
                let mut id = [0u8; 8];
                OsRng.fill_bytes(&mut id);
                if let Some(slot) = out.get_mut(1..9) {
                    slot.copy_from_slice(&id);
                }
                if let Some(slot) = out.get_mut(ENVELOPE_OFFSET..ENVELOPE_OFFSET + ENVELOPE_LEN) {
                    slot.copy_from_slice(env.as_slice());
                }
                let ok = stream.write_all(out.as_slice()).await.is_ok();
                out.zeroize();
                if !ok {
                    pending.push_front(env);
                    store.put_back(mailbox, pending.into());
                    return false;
                }
                // Picked up: erase now, not whenever the allocator gets around to it.
                env.zeroize();
                drop(env);
            }
            None => {
                if stream.write_all(filler().as_slice()).await.is_err() {
                    return false;
                }
            }
        }
    }
    stream.flush().await.is_ok()
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic, clippy::indexing_slicing)]
mod tests {
    use super::*;
    use crate::store::Limits;
    use std::sync::Arc;
    use undertone_core::account::Account;
    use undertone_transport::cell::ServerCell;

    const NOW: u32 = 500_000;
    fn cfg() -> ConnConfig {
        ConnConfig { idle: Duration::from_secs(5), window: || NOW, owner: None, memory_locked: true }
    }

    fn register_cell(a: &Account) -> Box<[u8; CELL_LEN]> {
        let identity = a.public_identity().to_bytes();
        ClientCell::Register { identity, signature: a.sign(REGISTER_CONTEXT, &identity).to_bytes() }.encode().unwrap()
    }
    fn fetch_cell(a: &Account, window: u32) -> Box<[u8; CELL_LEN]> {
        let nonce = [9u8; 32];
        let signature = a.sign(FETCH_CONTEXT, &fetch_message(a.number(), window, &nonce)).to_bytes();
        ClientCell::Fetch { mailbox: a.number(), window, nonce, signature }.encode().unwrap()
    }
    fn put_cell(to: AccountNumber, fill: u8) -> Box<[u8; CELL_LEN]> {
        ClientCell::Put { mailbox: to, envelope: Box::new([fill; ENVELOPE_LEN]) }.encode().unwrap()
    }

    #[allow(clippy::vec_box)] // cells are fixed-size arrays; boxing keeps them off the stack
    async fn roundtrip(store: Arc<Store>, cells: Vec<Box<[u8; CELL_LEN]>>, expect_cells: usize) -> Vec<ServerCell> {
        let (mut client, server) = tokio::io::duplex(1 << 20);
        let s2 = store.clone();
        let task = tokio::spawn(async move { serve(server, &s2, &cfg()).await });
        for c in &cells {
            client.write_all(c.as_slice()).await.unwrap();
        }
        let mut out = Vec::new();
        let mut buf = vec![0u8; CELL_LEN];
        for _ in 0..expect_cells {
            client.read_exact(&mut buf).await.unwrap();
            out.push(ServerCell::decode(&buf).unwrap());
        }
        drop(client);
        task.await.unwrap();
        out
    }

    #[tokio::test]
    async fn put_then_authorized_fetch_delivers_once() {
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        let cells = vec![register_cell(&bob), put_cell(bob.number(), 7), put_cell(bob.number(), 8), fetch_cell(&bob, NOW)];
        let got = roundtrip(store.clone(), cells, FETCH_BATCH).await;
        let delivered: Vec<u8> = got.iter().filter_map(|c| match c { ServerCell::Deliver { envelope, .. } => Some(envelope[0]), _ => None }).collect();
        assert_eq!(delivered, vec![7, 8]);
        assert_eq!(got.len(), FETCH_BATCH, "always a full batch");
        assert_eq!(store.total(), 0, "delivered envelopes are gone from the store");
        // Fetching again: nothing left.
        let again = roundtrip(store, vec![fetch_cell(&bob, NOW)], FETCH_BATCH).await;
        assert!(again.iter().all(|c| matches!(c, ServerCell::Filler)));
    }

    #[tokio::test]
    async fn bad_signature_stale_window_or_someone_else_gets_only_fillers() {
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        let mallory = Account::generate_offline();
        roundtrip(store.clone(), vec![register_cell(&bob), put_cell(bob.number(), 1)], 0).await;
        // Mallory signs a fetch for Bob's mailbox with her key.
        let nonce = [1u8; 32];
        let forged = ClientCell::Fetch {
            mailbox: bob.number(),
            window: NOW,
            nonce,
            signature: mallory.sign(FETCH_CONTEXT, &fetch_message(bob.number(), NOW, &nonce)).to_bytes(),
        }
        .encode()
        .unwrap();
        for cell in [forged, fetch_cell(&bob, NOW - 5), fetch_cell(&bob, NOW + 2)] {
            let got = roundtrip(store.clone(), vec![cell], FETCH_BATCH).await;
            assert!(got.iter().all(|c| matches!(c, ServerCell::Filler)));
        }
        assert_eq!(store.queued(bob.number()), 1, "nothing was taken");
        // A window off by one hour is still accepted (clock skew).
        let got = roundtrip(store.clone(), vec![fetch_cell(&bob, NOW - 1)], FETCH_BATCH).await;
        assert!(matches!(got[0], ServerCell::Deliver { .. }));
    }

    #[tokio::test]
    async fn register_with_a_bad_signature_is_ignored() {
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        let mut cell = register_cell(&bob);
        cell[100] ^= 1; // inside the signature
        roundtrip(store.clone(), vec![cell], 0).await;
        assert!(store.identity(bob.number()).is_none());
    }

    #[tokio::test]
    async fn malformed_cells_close_the_connection() {
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        let mut bad = put_cell(bob.number(), 1);
        bad[CELL_LEN - 1] = 1; // non-zero padding
        let (mut client, server) = tokio::io::duplex(1 << 16);
        let s2 = store.clone();
        let task = tokio::spawn(async move { serve(server, &s2, &cfg()).await });
        client.write_all(bad.as_slice()).await.unwrap();
        tokio::time::timeout(Duration::from_secs(2), task).await.unwrap().unwrap(); // server hung up
        let mut junk = [0u8; CELL_LEN];
        junk[0] = 0x55;
        let (mut client, server) = tokio::io::duplex(1 << 16);
        let task = tokio::spawn(async move { serve(server, &store, &cfg()).await });
        client.write_all(&junk).await.unwrap();
        tokio::time::timeout(Duration::from_secs(2), task).await.unwrap().unwrap();
    }

    fn upload_cell(signer: &Account, mailbox: AccountNumber, window: u32, upload: undertone_transport::cell::Upload) -> Box<[u8; CELL_LEN]> {
        let nonce = [3u8; 16];
        let body = upload_body(mailbox, window, &nonce, &upload).unwrap();
        let signature = signer.sign(UPLOAD_CONTEXT, &body).to_bytes();
        ClientCell::Upload { mailbox, window, nonce, upload, signature }.encode().unwrap()
    }
    fn status_cell(a: &Account) -> Box<[u8; CELL_LEN]> {
        let nonce = [5u8; 32];
        let signature = a.sign(STATUS_CONTEXT, &fetch_message(a.number(), NOW, &nonce)).to_bytes();
        ClientCell::Status { mailbox: a.number(), window: NOW, nonce, signature }.encode().unwrap()
    }

    #[tokio::test]
    async fn directory_publish_status_and_lookup() {
        use rand_core::OsRng;
        use undertone_core::prekeys::{KemPreKey, OneTimePreKey, SignedPreKey};
        use undertone_transport::cell::Upload;
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        let mallory = Account::generate_offline();
        let n = bob.number();
        let opk = OneTimePreKey::generate(&mut OsRng, 7).public();
        let entry = vec![
            register_cell(&bob),
            upload_cell(&bob, n, NOW, Upload::SealedSenderKey(bob.signed_kem_public_key())),
            upload_cell(&bob, n, NOW, Upload::SignedPreKey(SignedPreKey::generate(&mut OsRng, &bob, 1).public())),
            upload_cell(&bob, n, NOW, Upload::LastResortKemPreKey(KemPreKey::generate(&mut OsRng, &bob, 1, true).public())),
            // Forged (Mallory's key) and stale uploads are ignored.
            upload_cell(&mallory, n, NOW, Upload::OneTimePreKeys(vec![OneTimePreKey::generate(&mut OsRng, 66).public()])),
            upload_cell(&bob, n, NOW - 3, Upload::OneTimePreKeys(vec![OneTimePreKey::generate(&mut OsRng, 67).public()])),
            upload_cell(&bob, n, NOW, Upload::OneTimePreKeys(vec![opk.clone()])),
            status_cell(&bob),
        ];
        let got = roundtrip(store.clone(), entry, 1).await;
        assert!(got[0] == ServerCell::StatusReply { has_entry: true, one_time_prekeys: 1, one_time_kem_prekeys: 0 });
        // Someone else asking for Bob's status learns nothing.
        let nonce = [5u8; 32];
        let sig = mallory.sign(STATUS_CONTEXT, &fetch_message(n, NOW, &nonce)).to_bytes();
        let forged = ClientCell::Status { mailbox: n, window: NOW, nonce, signature: sig }.encode().unwrap();
        let got = roundtrip(store.clone(), vec![forged], 1).await;
        assert!(got[0] == ServerCell::StatusReply { has_entry: false, one_time_prekeys: 0, one_time_kem_prekeys: 0 });
        // Lookups: the one-time key once, then none; unknown accounts get the same-size "not found".
        let get = |m| ClientCell::GetBundle { mailbox: m }.encode().unwrap();
        let got = roundtrip(store.clone(), vec![get(n), get(n), get(mallory.number())], 3).await;
        let ServerCell::Bundle(Some(b1)) = &got[0] else { panic!("bundle") };
        assert!(b1.bundle.one_time_prekey.as_ref() == Some(&opk) && b1.bundle.identity == bob.public_identity());
        let ServerCell::Bundle(Some(b2)) = &got[1] else { panic!("bundle") };
        assert!(b2.bundle.one_time_prekey.is_none() && b2.bundle.kem_prekey.last_resort);
        assert!(got[2] == ServerCell::Bundle(None));
        // The verifying side accepts what the relay served.
        assert!(undertone_core::session::Session::initiate(&mut OsRng, &mallory, &bob.public_identity(), &b2.bundle).is_ok());
    }

    fn owner_cell(signer: &Account, mailbox: AccountNumber, nonce: [u8; 32], command: OwnerCommand) -> Box<[u8; CELL_LEN]> {
        let signature = signer.sign(OWNER_CONTEXT, &owner_message(command, mailbox, NOW, &nonce)).to_bytes();
        ClientCell::Owner { mailbox, window: NOW, nonce, command, signature }.encode().unwrap()
    }

    #[allow(clippy::vec_box)] // cells are fixed-size arrays; boxing keeps them off the stack
    async fn owner_roundtrip(store: Arc<Store>, cfg: ConnConfig, cells: Vec<Box<[u8; CELL_LEN]>>) -> Vec<ServerCell> {
        let (mut client, server) = tokio::io::duplex(1 << 20);
        let n = cells.len();
        let task = tokio::spawn(async move { serve(server, &store, &cfg).await });
        for c in &cells {
            client.write_all(c.as_slice()).await.unwrap();
        }
        let mut out = Vec::new();
        let mut buf = vec![0u8; CELL_LEN];
        for _ in 0..n {
            client.read_exact(&mut buf).await.unwrap();
            out.push(ServerCell::decode(&buf).unwrap());
        }
        drop(client);
        task.await.unwrap();
        out
    }

    #[tokio::test]
    async fn only_the_owner_gets_totals_and_can_erase_waiting_messages() {
        let store = Arc::new(Store::new(Limits::default()));
        let owner = Account::generate_offline();
        let bob = Account::generate_offline();
        let mallory = Account::generate_offline();
        roundtrip(store.clone(), vec![register_cell(&bob), put_cell(bob.number(), 1), put_cell(bob.number(), 2)], 0).await;
        let with_owner = ConnConfig { owner: Some(owner.public_identity()), ..cfg() };
        // Not the owner (own key, or forging the owner's number): an empty reply.
        let got = owner_roundtrip(
            store.clone(),
            with_owner.clone(),
            vec![
                owner_cell(&mallory, mallory.number(), [1; 32], OwnerCommand::EraseWaiting),
                owner_cell(&mallory, owner.number(), [2; 32], OwnerCommand::EraseWaiting),
            ],
        )
        .await;
        assert!(got.iter().all(|c| *c == ServerCell::OwnerReply(None)));
        // No owner configured: nobody is the owner.
        let got = owner_roundtrip(store.clone(), cfg(), vec![owner_cell(&owner, owner.number(), [3; 32], OwnerCommand::Status)]).await;
        assert!(got[0] == ServerCell::OwnerReply(None));
        assert_eq!(store.total(), 2, "nothing was erased");
        // The owner: totals, then erase; a replayed request is refused.
        let erase = owner_cell(&owner, owner.number(), [5; 32], OwnerCommand::EraseWaiting);
        let got = owner_roundtrip(
            store.clone(),
            with_owner,
            vec![owner_cell(&owner, owner.number(), [4; 32], OwnerCommand::Status), erase.clone(), erase],
        )
        .await;
        let ServerCell::OwnerReply(Some(st)) = got[0] else { panic!("status") };
        assert_eq!((st.accounts, st.messages_waiting, st.memory_locked, st.erased), (1, 2, true, 0));
        let ServerCell::OwnerReply(Some(st)) = got[1] else { panic!("erase") };
        assert_eq!((st.messages_waiting, st.erased), (0, 2));
        assert!(got[2] == ServerCell::OwnerReply(None), "replayed request refused");
        assert_eq!(store.total(), 0);
        assert!(store.identity(bob.number()).is_some(), "registrations are kept");
    }

    #[tokio::test]
    async fn failed_delivery_puts_envelopes_back() {
        let store = Arc::new(Store::new(Limits::default()));
        let bob = Account::generate_offline();
        roundtrip(store.clone(), vec![register_cell(&bob), put_cell(bob.number(), 1), put_cell(bob.number(), 2)], 0).await;
        // A client that sends FETCH and vanishes before reading: tiny buffer, dropped.
        let (mut client, server) = tokio::io::duplex(64);
        let s2 = store.clone();
        let task = tokio::spawn(async move { serve(server, &s2, &cfg()).await });
        client.write_all(fetch_cell(&bob, NOW).as_slice()).await.unwrap();
        drop(client);
        task.await.unwrap();
        assert_eq!(store.queued(bob.number()), 2, "undelivered envelopes must not be lost");
    }
}
