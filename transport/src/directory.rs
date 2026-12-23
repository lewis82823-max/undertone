//! Client side of the relay's prekey directory.
//!
//! * **Publishing**: on each new fetch stream and then every
//!   [`DIRECTORY_CHECK_EVERY`], the client asks how many of its
//!   one-time keys the directory still holds (STATUS, signed), uploads its entry
//!   if the relay doesn't have one (e.g. after a restart, since the relay is RAM-only)
//!   and tops up one-time keys. Every UPLOAD is signed by the identity key.
//! * **Looking up**: [`fetch_bundle`] asks for someone's bundle on its own
//!   isolated circuit. The relay is trusted for nothing: the caller verifies every
//!   signature against the identity in the bundle (`Session::initiate`,
//!   `VerifiedRecipient::new`). That identity itself comes from the relay, so a
//!   contact added this way is *not verified* until the safety numbers are compared.

use rand_core::{OsRng, RngCore};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use undertone_core::account::{Account, AccountNumber, SignedKemPublicKey};
use undertone_core::prekeys::{KemPreKeyPublic, OneTimePreKeyPublic, SignedPreKeyPublic};

use crate::TransportError;
use crate::cell::{
    CELL_LEN, ClientCell, DirectoryBundle, OWNER_CONTEXT, OwnerCommand, RelayStats, owner_message, MAX_KEMS_PER_UPLOAD, MAX_OPKS_PER_UPLOAD, STATUS_CONTEXT, ServerCell, UPLOAD_CONTEXT, Upload,
    fetch_message, upload_body,
};
use crate::network::{AnonymousNetwork, Purpose, ServerStream};

/// How often the client checks its directory entry (STATUS) on an open fetch
/// stream; also on every new fetch stream. Not every fetch: in the Fast profile
/// that would add two cells every few seconds for nothing.
pub const DIRECTORY_CHECK_EVERY: std::time::Duration = std::time::Duration::from_secs(120);

/// Keep at least this many one-time X25519 prekeys published; top up to the target.
pub const REFILL_BELOW_OPKS: u16 = 20;
/// Top-up target for one-time X25519 prekeys.
pub const TARGET_OPKS: u16 = 50;
/// Keep at least this many one-time ML-KEM prekeys published.
pub const REFILL_BELOW_KEMS: u16 = 4;
/// Top-up target for one-time ML-KEM prekeys.
pub const TARGET_KEMS: u16 = 10;

/// What the client publishes. The app's engine implements this: it owns the
/// encrypted store, so it generates the private halves and saves them before
/// handing out the public ones.
pub trait PrekeyPublisher: Send + Sync {
    /// Our Sealed Sender key, signed prekey and last-resort ML-KEM prekey.
    fn entry(&self) -> Option<(SignedKemPublicKey, SignedPreKeyPublic, KemPreKeyPublic)>;
    /// Generates, stores and returns `x25519` new one-time X25519 prekeys and
    /// `ml_kem` new one-time ML-KEM prekeys.
    fn one_time(&self, x25519: usize, ml_kem: usize) -> (Vec<OneTimePreKeyPublic>, Vec<KemPreKeyPublic>);
}

pub(crate) fn window_now() -> u32 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| u32::try_from(d.as_secs() / 3600).unwrap_or(u32::MAX))
        .unwrap_or(0)
}

async fn upload(st: &mut Box<dyn ServerStream>, account: &Account, upload: Upload) -> Result<(), TransportError> {
    let mailbox = account.number();
    let window = window_now();
    let mut nonce = [0u8; 16];
    OsRng.fill_bytes(&mut nonce);
    let body = upload_body(mailbox, window, &nonce, &upload)?;
    let signature = account.sign(UPLOAD_CONTEXT, &body).to_bytes();
    let cell = ClientCell::Upload { mailbox, window, nonce, upload, signature }.encode()?;
    st.write_all(cell.as_slice()).await.map_err(|_| TransportError::NotConnected)
}

async fn read_cell(st: &mut Box<dyn ServerStream>) -> Result<ServerCell, TransportError> {
    let mut buf = vec![0u8; CELL_LEN];
    st.read_exact(&mut buf).await.map_err(|_| TransportError::NotConnected)?;
    ServerCell::decode(&buf)
}

/// Publishes our entry if the relay lacks it, and tops up one-time keys.
pub(crate) async fn maintain(st: &mut Box<dyn ServerStream>, account: &Account, publisher: &dyn PrekeyPublisher) -> Result<(), TransportError> {
    let mailbox = account.number();
    let window = window_now();
    let mut nonce = [0u8; 32];
    OsRng.fill_bytes(&mut nonce);
    let signature = account.sign(STATUS_CONTEXT, &fetch_message(mailbox, window, &nonce)).to_bytes();
    let cell = ClientCell::Status { mailbox, window, nonce, signature }.encode()?;
    st.write_all(cell.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
    let ServerCell::StatusReply { has_entry, one_time_prekeys, one_time_kem_prekeys } = read_cell(st).await? else {
        return Err(TransportError::Malformed);
    };
    if !has_entry {
        let Some((sealed, spk, last_resort)) = publisher.entry() else { return Ok(()) };
        upload(st, account, Upload::SealedSenderKey(sealed)).await?;
        upload(st, account, Upload::SignedPreKey(spk)).await?;
        upload(st, account, Upload::LastResortKemPreKey(last_resort)).await?;
    }
    let need_opks = if one_time_prekeys < REFILL_BELOW_OPKS { usize::from(TARGET_OPKS - one_time_prekeys) } else { 0 };
    let need_kems = if one_time_kem_prekeys < REFILL_BELOW_KEMS { usize::from(TARGET_KEMS - one_time_kem_prekeys) } else { 0 };
    if need_opks + need_kems > 0 {
        let (opks, kems) = publisher.one_time(need_opks, need_kems);
        for chunk in opks.chunks(MAX_OPKS_PER_UPLOAD) {
            upload(st, account, Upload::OneTimePreKeys(chunk.to_vec())).await?;
        }
        for chunk in kems.chunks(MAX_KEMS_PER_UPLOAD) {
            upload(st, account, Upload::OneTimeKemPreKeys(chunk.to_vec())).await?;
        }
    }
    st.flush().await.map_err(|_| TransportError::NotConnected)
}

/// Looks up `mailbox`'s bundle on an isolated circuit. `Ok(None)`: no entry.
/// The result is unverified: check it with `Session::initiate` and
/// `VerifiedRecipient::new` (both verify every signature).
pub async fn fetch_bundle(network: &dyn AnonymousNetwork, mailbox: AccountNumber) -> Result<Option<DirectoryBundle>, TransportError> {
    if !network.is_ready() {
        return Err(TransportError::NotConnected);
    }
    let mut st = network.open(Purpose::Directory).await?;
    let cell = ClientCell::GetBundle { mailbox }.encode()?;
    st.write_all(cell.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
    st.flush().await.map_err(|_| TransportError::NotConnected)?;
    match read_cell(&mut st).await? {
        ServerCell::Bundle(None) => Ok(None),
        // The relay must answer for the account we asked about.
        ServerCell::Bundle(Some(b)) if b.bundle.identity.account == mailbox => Ok(Some(*b)),
        _ => Err(TransportError::Malformed),
    }
}

/// Sends a relay-owner request on an isolated circuit. `Ok(None)`: the relay
/// doesn't recognise this account as its owner (or has no owner configured).
pub async fn owner_request(
    network: &dyn AnonymousNetwork,
    account: &Account,
    command: OwnerCommand,
) -> Result<Option<RelayStats>, TransportError> {
    if !network.is_ready() {
        return Err(TransportError::NotConnected);
    }
    let mut st = network.open(Purpose::Directory).await?;
    let mailbox = account.number();
    let window = window_now();
    let mut nonce = [0u8; 32];
    OsRng.fill_bytes(&mut nonce);
    let signature = account.sign(OWNER_CONTEXT, &owner_message(command, mailbox, window, &nonce)).to_bytes();
    let cell = ClientCell::Owner { mailbox, window, nonce, command, signature }.encode()?;
    st.write_all(cell.as_slice()).await.map_err(|_| TransportError::NotConnected)?;
    st.flush().await.map_err(|_| TransportError::NotConnected)?;
    match read_cell(&mut st).await? {
        ServerCell::OwnerReply(r) => Ok(r),
        _ => Err(TransportError::Malformed),
    }
}
