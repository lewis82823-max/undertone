//! Fixed-size cells: the only thing that ever travels between client and server.
//!
//! Every cell, in both directions and of every kind, is exactly [`CELL_LEN`]
//! bytes: `7 × 498`, so it fills exactly seven Tor `RELAY_DATA` payloads, and each
//! application cell is also a fixed number of Tor cells.
//!
//! ```text
//! client → server
//!   PUT    0x01 ‖ mailbox u64 ‖ envelope (3,273 B)          ‖ zero padding
//!   FETCH  0x02 ‖ mailbox u64 ‖ window u32 ‖ nonce 32 ‖ sig 64 ‖ zero padding
//!   ACK    0x03 ‖ mailbox u64 ‖ count u8 ‖ ids u64 × count  ‖ zero padding
//!   REGISTER 0x04 ‖ public identity (72 B) ‖ sig 64         ‖ zero padding
//!   UPLOAD   0x05 ‖ mailbox ‖ window u32 ‖ nonce 16 ‖ kind ‖ count ‖ items ‖ sig 64
//!   GET_BUNDLE 0x06 ‖ mailbox                                ‖ zero padding
//!   STATUS   0x07 ‖ mailbox ‖ window u32 ‖ nonce 32 ‖ sig 64 ‖ zero padding
//! server → client
//!   DELIVER 0x81 ‖ id u64 ‖ envelope                        ‖ zero padding
//!   FILLER  0x83                                            ‖ zero padding
//!   BUNDLE  0x84 ‖ found u8 [‖ sealed-sender key 1,248 B ‖ prekey bundle] ‖ zero padding
//!   STATUS_REPLY 0x85 ‖ has_entry u8 ‖ one-time X25519 u16 ‖ one-time ML-KEM u16
//! ```
//! Real messages and cover traffic are both `PUT` cells holding genuine Sealed
//! Sender envelopes. Nothing in a cell identifies the sender: no IP address, no
//! account of the sender, no device id, no timestamp beyond the coarse fetch window.
//! Decoding is strict (zero padding enforced) so every cell has one encoding.

use undertone_core::account::AccountNumber;
use undertone_core::sealed_sender::ENVELOPE_LEN;

use crate::TransportError;

/// Payload bytes in one Tor `RELAY_DATA` cell.
pub const TOR_RELAY_PAYLOAD: usize = 498;
/// Size of every cell.
pub const CELL_LEN: usize = 7 * TOR_RELAY_PAYLOAD;
/// Most envelope ids in one ACK.
pub const MAX_ACK_IDS: usize = 16;
/// Number of cells the server sends back for every FETCH (DELIVER or FILLER).
pub const FETCH_BATCH: usize = 4;
/// Signature context for FETCH requests.
pub const FETCH_CONTEXT: &[u8] = b"undertone/v1/fetch";

/// Wire type byte of each cell kind (shared with the server).
pub mod kind {
    /// Client → server: store an envelope.
    pub const PUT: u8 = 0x01;
    /// Client → server: fetch our mailbox.
    pub const FETCH: u8 = 0x02;
    /// Client → server: acknowledge deliveries.
    pub const ACK: u8 = 0x03;
    /// Client → server: claim a mailbox for an identity.
    pub const REGISTER: u8 = 0x04;
    /// Server → client: one envelope.
    pub const DELIVER: u8 = 0x81;
    /// Server → client: nothing.
    pub const FILLER: u8 = 0x83;
    /// Client → server: publish prekeys (signed by the owner).
    pub const UPLOAD: u8 = 0x05;
    /// Client → server: look up someone's prekey bundle.
    pub const GET_BUNDLE: u8 = 0x06;
    /// Client → server: how many of my one-time prekeys are left (signed).
    pub const STATUS: u8 = 0x07;
    /// Server → client: a prekey bundle (or "not found"), always the same size.
    pub const BUNDLE: u8 = 0x84;
    /// Server → client: directory status for the owner.
    pub const STATUS_REPLY: u8 = 0x85;
    /// Client → server: a relay-owner request (signed by the owner's key).
    pub const OWNER: u8 = 0x08;
    /// Server → client: reply to OWNER (all zeros unless it came from the owner).
    pub const OWNER_REPLY: u8 = 0x86;
}
use kind::{BUNDLE as T_BUNDLE, GET_BUNDLE as T_GET_BUNDLE, STATUS as T_STATUS, STATUS_REPLY as T_STATUS_REPLY, UPLOAD as T_UPLOAD};
use kind::{OWNER as T_OWNER, OWNER_REPLY as T_OWNER_REPLY};

/// Signature context for OWNER requests.
pub const OWNER_CONTEXT: &[u8] = b"undertone/v1/owner";

/// What the relay owner asks for.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum OwnerCommand {
    /// Totals only (never anything about a particular account).
    Status = 1,
    /// Erase every message waiting on the relay (wiped from memory).
    EraseWaiting = 2,
}

impl OwnerCommand {
    fn from_u8(b: u8) -> Result<Self, TransportError> {
        match b {
            1 => Ok(Self::Status),
            2 => Ok(Self::EraseWaiting),
            _ => Err(TransportError::Malformed),
        }
    }
}

/// The bytes an OWNER signature covers.
pub fn owner_message(command: OwnerCommand, mailbox: AccountNumber, window: u32, nonce: &[u8; 32]) -> Vec<u8> {
    let mut m = vec![command as u8];
    m.extend_from_slice(&fetch_message(mailbox, window, nonce));
    m
}

/// Relay totals, as reported to its owner. Counts only: the relay has nothing
/// else to report (no addresses, no times, no sender information).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct RelayStats {
    /// Registered accounts (mailboxes).
    pub accounts: u32,
    /// Messages waiting to be picked up (all accounts together).
    pub messages_waiting: u32,
    /// Accounts with keys published in the directory.
    pub directory_entries: u32,
    /// The relay's memory is locked (never swapped to disk).
    pub memory_locked: bool,
    /// Messages erased by this request (EraseWaiting only).
    pub erased: u32,
}
use undertone_core::account::SignedKemPublicKey;
use undertone_core::prekeys::{KemPreKeyPublic, OneTimePreKeyPublic, PreKeyBundle, SignedPreKeyPublic};

/// Signature context for UPLOAD cells.
pub const UPLOAD_CONTEXT: &[u8] = b"undertone/v1/directory-upload";
/// Signature context for STATUS cells.
pub const STATUS_CONTEXT: &[u8] = b"undertone/v1/directory-status";
/// Most one-time X25519 prekeys in one UPLOAD cell.
pub const MAX_OPKS_PER_UPLOAD: usize = 64;
/// Most one-time ML-KEM prekeys in one UPLOAD cell.
pub const MAX_KEMS_PER_UPLOAD: usize = 2;

/// What an UPLOAD cell publishes. All public keys; the signed ones are checked
/// by whoever fetches them, against the owner's identity.
#[derive(Clone, PartialEq, Debug)]
pub enum Upload {
    /// The Sealed Sender key (replaces the previous one).
    SealedSenderKey(SignedKemPublicKey),
    /// The signed X25519 prekey (replaces the previous one).
    SignedPreKey(SignedPreKeyPublic),
    /// The last-resort ML-KEM-1024 prekey (replaces the previous one).
    LastResortKemPreKey(KemPreKeyPublic),
    /// One-time ML-KEM-1024 prekeys (added; at most 2 per cell).
    OneTimeKemPreKeys(Vec<KemPreKeyPublic>),
    /// One-time X25519 prekeys (added; at most 64 per cell).
    OneTimePreKeys(Vec<OneTimePreKeyPublic>),
}

impl Upload {
    fn kind(&self) -> u8 {
        match self {
            Self::SealedSenderKey(_) => 1,
            Self::SignedPreKey(_) => 2,
            Self::LastResortKemPreKey(_) => 3,
            Self::OneTimeKemPreKeys(_) => 4,
            Self::OneTimePreKeys(_) => 5,
        }
    }

    fn items(&self) -> Result<(u8, Vec<u8>), TransportError> {
        let count = |n: usize, max: usize| if n == 0 || n > max { Err(TransportError::Malformed) } else { Ok(n as u8) };
        Ok(match self {
            Self::SealedSenderKey(k) => (1, k.to_bytes()),
            Self::SignedPreKey(k) => (1, k.to_bytes().to_vec()),
            Self::LastResortKemPreKey(k) if k.last_resort => (1, k.to_bytes()),
            Self::LastResortKemPreKey(_) => return Err(TransportError::Malformed),
            Self::OneTimeKemPreKeys(ks) if ks.iter().all(|k| !k.last_resort) => {
                (count(ks.len(), MAX_KEMS_PER_UPLOAD)?, ks.iter().flat_map(KemPreKeyPublic::to_bytes).collect())
            }
            Self::OneTimeKemPreKeys(_) => return Err(TransportError::Malformed),
            Self::OneTimePreKeys(ks) => (count(ks.len(), MAX_OPKS_PER_UPLOAD)?, ks.iter().flat_map(|k| k.to_bytes()).collect()),
        })
    }

    fn parse(kind: u8, count: usize, r: &mut R<'_>) -> Result<Self, TransportError> {
        let bad = |_| TransportError::Malformed;
        Ok(match (kind, count) {
            (1, 1) => Self::SealedSenderKey(SignedKemPublicKey::from_bytes(r.take(SignedKemPublicKey::LEN)?).map_err(bad)?),
            (2, 1) => Self::SignedPreKey(SignedPreKeyPublic::from_bytes(r.take(SignedPreKeyPublic::LEN)?).map_err(bad)?),
            (3, 1) => {
                let k = KemPreKeyPublic::from_bytes(r.take(KemPreKeyPublic::LEN)?).map_err(bad)?;
                if !k.last_resort {
                    return Err(TransportError::Malformed);
                }
                Self::LastResortKemPreKey(k)
            }
            (4, n) if (1..=MAX_KEMS_PER_UPLOAD).contains(&n) => {
                let mut v = Vec::with_capacity(n);
                for _ in 0..n {
                    let k = KemPreKeyPublic::from_bytes(r.take(KemPreKeyPublic::LEN)?).map_err(bad)?;
                    if k.last_resort {
                        return Err(TransportError::Malformed);
                    }
                    v.push(k);
                }
                Self::OneTimeKemPreKeys(v)
            }
            (5, n) if (1..=MAX_OPKS_PER_UPLOAD).contains(&n) => {
                let mut v = Vec::with_capacity(n);
                for _ in 0..n {
                    v.push(OneTimePreKeyPublic::from_bytes(r.take(OneTimePreKeyPublic::LEN)?).map_err(bad)?);
                }
                Self::OneTimePreKeys(v)
            }
            _ => return Err(TransportError::Malformed),
        })
    }
}

/// The bytes an UPLOAD signature covers: the whole cell up to the signature.
pub fn upload_body(mailbox: AccountNumber, window: u32, nonce: &[u8; 16], upload: &Upload) -> Result<Vec<u8>, TransportError> {
    let (count, items) = upload.items()?;
    let mut v = Vec::with_capacity(32 + items.len());
    v.push(T_UPLOAD);
    v.extend_from_slice(&mailbox.to_bytes());
    v.extend_from_slice(&window.to_be_bytes());
    v.extend_from_slice(nonce);
    v.push(upload.kind());
    v.push(count);
    v.extend_from_slice(&items);
    Ok(v)
}

/// A directory entry as fetched: someone's Sealed Sender key and a prekey bundle.
#[derive(Clone, PartialEq, Debug)]
pub struct DirectoryBundle {
    /// Their signed Sealed Sender key.
    pub sealed_sender_key: SignedKemPublicKey,
    /// Their prekey bundle (one-time keys if any were left).
    pub bundle: PreKeyBundle,
}
use kind::{ACK as T_ACK, DELIVER as T_DELIVER, FETCH as T_FETCH, FILLER as T_FILLER, PUT as T_PUT, REGISTER as T_REGISTER};
/// Signature context for REGISTER requests.
pub const REGISTER_CONTEXT: &[u8] = b"undertone/v1/register";
/// Offset of the envelope inside PUT and DELIVER cells.
pub const ENVELOPE_OFFSET: usize = 1 + 8;

/// A cell sent by the client.
#[derive(Clone, PartialEq)]
pub enum ClientCell {
    /// Store an envelope in a mailbox.
    Put {
        /// Destination mailbox.
        mailbox: AccountNumber,
        /// A Sealed Sender envelope (real or cover; the server can't tell).
        envelope: Box<[u8; ENVELOPE_LEN]>,
    },
    /// Fetch up to [`FETCH_BATCH`] envelopes from our own mailbox.
    Fetch {
        /// Our mailbox.
        mailbox: AccountNumber,
        /// Coarse time window (hours since the Unix epoch); limits replay.
        window: u32,
        /// Random, so every request is unique.
        nonce: [u8; 32],
        /// Ed25519 signature by the mailbox owner over mailbox ‖ window ‖ nonce.
        signature: [u8; 64],
    },
    /// Claim our mailbox (account number) for our identity. Sent on the fetch
    /// stream; the server keeps registrations in RAM only, so clients re-send it.
    Register {
        /// Our public identity (account number + keys), 72 bytes.
        identity: [u8; undertone_core::account::PublicIdentity::LEN],
        /// Ed25519 signature over the identity, context [`REGISTER_CONTEXT`].
        signature: [u8; 64],
    },
    /// Publish prekeys to our directory entry.
    Upload {
        /// Our mailbox.
        mailbox: AccountNumber,
        /// Coarse time window (hours since the Unix epoch).
        window: u32,
        /// Random, so every upload is unique.
        nonce: [u8; 16],
        /// What we publish.
        upload: Upload,
        /// Ed25519 signature over [`upload_body`], context [`UPLOAD_CONTEXT`].
        signature: [u8; 64],
    },
    /// Look up someone's prekey bundle (anyone may; it consumes one-time keys).
    GetBundle {
        /// Whose bundle.
        mailbox: AccountNumber,
    },
    /// A relay-owner request.
    Owner {
        /// The owner's account number.
        mailbox: AccountNumber,
        /// Coarse time window.
        window: u32,
        /// Random; the relay refuses a nonce it has already seen.
        nonce: [u8; 32],
        /// What to do.
        command: OwnerCommand,
        /// Signature over [`owner_message`], context [`OWNER_CONTEXT`].
        signature: [u8; 64],
    },
    /// Ask how many of our one-time prekeys the directory still holds.
    Status {
        /// Our mailbox.
        mailbox: AccountNumber,
        /// Coarse time window.
        window: u32,
        /// Random.
        nonce: [u8; 32],
        /// Signature over [`fetch_message`], context [`STATUS_CONTEXT`].
        signature: [u8; 64],
    },
    /// Delete delivered envelopes (the server wipes them).
    Ack {
        /// Our mailbox.
        mailbox: AccountNumber,
        /// Ids from DELIVER cells.
        ids: Vec<u64>,
    },
}

impl core::fmt::Debug for ClientCell {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str(match self {
            Self::Put { .. } => "ClientCell::Put(..)",
            Self::Fetch { .. } => "ClientCell::Fetch(..)",
            Self::Ack { .. } => "ClientCell::Ack(..)",
            Self::Register { .. } => "ClientCell::Register(..)",
            Self::Upload { .. } => "ClientCell::Upload(..)",
            Self::GetBundle { .. } => "ClientCell::GetBundle(..)",
            Self::Status { .. } => "ClientCell::Status(..)",
            Self::Owner { .. } => "ClientCell::Owner(..)",
        })
    }
}

/// A cell sent by the server.
#[derive(Clone, PartialEq)]
pub enum ServerCell {
    /// One stored envelope.
    Deliver {
        /// Id to acknowledge.
        id: u64,
        /// The envelope.
        envelope: Box<[u8; ENVELOPE_LEN]>,
    },
    /// Nothing (keeps every FETCH response the same size).
    Filler,
    /// Reply to GET_BUNDLE: the entry, or `None` if the account has none.
    Bundle(Option<Box<DirectoryBundle>>),
    /// Reply to STATUS.
    StatusReply {
        /// The entry has a Sealed Sender key, signed prekey and last-resort key.
        has_entry: bool,
        /// One-time X25519 prekeys left.
        one_time_prekeys: u16,
        /// One-time ML-KEM prekeys left.
        one_time_kem_prekeys: u16,
    },
    /// Reply to OWNER: `None` unless the request came from the relay's owner
    /// (the same size either way).
    OwnerReply(Option<RelayStats>),
}

impl core::fmt::Debug for ServerCell {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str(match self {
            Self::Deliver { .. } => "ServerCell::Deliver(..)",
            Self::Filler => "ServerCell::Filler",
            Self::Bundle(_) => "ServerCell::Bundle(..)",
            Self::StatusReply { .. } => "ServerCell::StatusReply(..)",
            Self::OwnerReply(_) => "ServerCell::OwnerReply(..)",
        })
    }
}

/// The message a FETCH signature covers.
pub fn fetch_message(mailbox: AccountNumber, window: u32, nonce: &[u8; 32]) -> Vec<u8> {
    let mut m = Vec::with_capacity(8 + 4 + 32);
    m.extend_from_slice(&mailbox.to_bytes());
    m.extend_from_slice(&window.to_be_bytes());
    m.extend_from_slice(nonce);
    m
}

fn finish(mut v: Vec<u8>) -> Result<Box<[u8; CELL_LEN]>, TransportError> {
    if v.len() > CELL_LEN {
        return Err(TransportError::Malformed);
    }
    v.resize(CELL_LEN, 0);
    let arr: [u8; CELL_LEN] = v.try_into().map_err(|_| TransportError::Malformed)?;
    Ok(Box::new(arr))
}

/// Strict reader over one cell.
struct R<'a>(&'a [u8]);
impl<'a> R<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], TransportError> {
        let (a, b) = self.0.split_at_checked(n).ok_or(TransportError::Malformed)?;
        self.0 = b;
        Ok(a)
    }
    fn arr<const N: usize>(&mut self) -> Result<[u8; N], TransportError> {
        self.take(N)?.try_into().map_err(|_| TransportError::Malformed)
    }
    fn u8(&mut self) -> Result<u8, TransportError> {
        Ok(self.arr::<1>()?[0])
    }
    fn u64(&mut self) -> Result<u64, TransportError> {
        Ok(u64::from_be_bytes(self.arr::<8>()?))
    }
    /// The rest must be zero padding.
    fn end(self) -> Result<(), TransportError> {
        if self.0.iter().all(|b| *b == 0) { Ok(()) } else { Err(TransportError::Malformed) }
    }
}

fn mailbox(r: &mut R<'_>) -> Result<AccountNumber, TransportError> {
    AccountNumber::from_u64(r.u64()?).map_err(|_| TransportError::Malformed)
}

fn header(cell: &[u8]) -> Result<(u8, R<'_>), TransportError> {
    if cell.len() != CELL_LEN {
        return Err(TransportError::Malformed);
    }
    let mut r = R(cell);
    let t = r.u8()?;
    Ok((t, r))
}

impl ClientCell {
    /// Encodes to exactly [`CELL_LEN`] bytes.
    pub fn encode(&self) -> Result<Box<[u8; CELL_LEN]>, TransportError> {
        let mut v = Vec::with_capacity(CELL_LEN);
        match self {
            Self::Put { mailbox, envelope } => {
                v.push(T_PUT);
                v.extend_from_slice(&mailbox.to_bytes());
                v.extend_from_slice(envelope.as_slice());
            }
            Self::Fetch { mailbox, window, nonce, signature } => {
                v.push(T_FETCH);
                v.extend_from_slice(&mailbox.to_bytes());
                v.extend_from_slice(&window.to_be_bytes());
                v.extend_from_slice(nonce);
                v.extend_from_slice(signature);
            }
            Self::Register { identity, signature } => {
                v.push(T_REGISTER);
                v.extend_from_slice(identity);
                v.extend_from_slice(signature);
            }
            Self::Upload { mailbox, window, nonce, upload, signature } => {
                v = upload_body(*mailbox, *window, nonce, upload)?;
                v.extend_from_slice(signature);
            }
            Self::GetBundle { mailbox } => {
                v.push(T_GET_BUNDLE);
                v.extend_from_slice(&mailbox.to_bytes());
            }
            Self::Status { mailbox, window, nonce, signature } => {
                v.push(T_STATUS);
                v.extend_from_slice(&mailbox.to_bytes());
                v.extend_from_slice(&window.to_be_bytes());
                v.extend_from_slice(nonce);
                v.extend_from_slice(signature);
            }
            Self::Owner { mailbox, window, nonce, command, signature } => {
                v.push(T_OWNER);
                v.extend_from_slice(&mailbox.to_bytes());
                v.extend_from_slice(&window.to_be_bytes());
                v.extend_from_slice(nonce);
                v.push(*command as u8);
                v.extend_from_slice(signature);
            }
            Self::Ack { mailbox, ids } => {
                if ids.len() > MAX_ACK_IDS {
                    return Err(TransportError::Malformed);
                }
                v.push(T_ACK);
                v.extend_from_slice(&mailbox.to_bytes());
                v.push(u8::try_from(ids.len()).map_err(|_| TransportError::Malformed)?);
                for id in ids {
                    v.extend_from_slice(&id.to_be_bytes());
                }
            }
        }
        finish(v)
    }

    /// Decodes one cell (server side).
    pub fn decode(cell: &[u8]) -> Result<Self, TransportError> {
        let (t, mut r) = header(cell)?;
        let out = match t {
            T_PUT => Self::Put { mailbox: mailbox(&mut r)?, envelope: Box::new(r.arr::<ENVELOPE_LEN>()?) },
            T_FETCH => Self::Fetch {
                mailbox: mailbox(&mut r)?,
                window: u32::from_be_bytes(r.arr::<4>()?),
                nonce: r.arr::<32>()?,
                signature: r.arr::<64>()?,
            },
            T_REGISTER => Self::Register { identity: r.arr()?, signature: r.arr::<64>()? },
            T_UPLOAD => {
                let mailbox = mailbox(&mut r)?;
                let window = u32::from_be_bytes(r.arr::<4>()?);
                let nonce = r.arr::<16>()?;
                let kind = r.u8()?;
                let count = usize::from(r.u8()?);
                let upload = Upload::parse(kind, count, &mut r)?;
                Self::Upload { mailbox, window, nonce, upload, signature: r.arr::<64>()? }
            }
            T_GET_BUNDLE => Self::GetBundle { mailbox: mailbox(&mut r)? },
            T_STATUS => Self::Status {
                mailbox: mailbox(&mut r)?,
                window: u32::from_be_bytes(r.arr::<4>()?),
                nonce: r.arr::<32>()?,
                signature: r.arr::<64>()?,
            },
            T_OWNER => Self::Owner {
                mailbox: mailbox(&mut r)?,
                window: u32::from_be_bytes(r.arr::<4>()?),
                nonce: r.arr::<32>()?,
                command: OwnerCommand::from_u8(r.u8()?)?,
                signature: r.arr::<64>()?,
            },
            T_ACK => {
                let mailbox = mailbox(&mut r)?;
                let n = usize::from(r.u8()?);
                if n > MAX_ACK_IDS {
                    return Err(TransportError::Malformed);
                }
                let mut ids = Vec::with_capacity(n);
                for _ in 0..n {
                    ids.push(r.u64()?);
                }
                Self::Ack { mailbox, ids }
            }
            _ => return Err(TransportError::Malformed),
        };
        r.end()?;
        Ok(out)
    }
}

impl ServerCell {
    /// Encodes to exactly [`CELL_LEN`] bytes.
    pub fn encode(&self) -> Result<Box<[u8; CELL_LEN]>, TransportError> {
        let mut v = Vec::with_capacity(CELL_LEN);
        match self {
            Self::Deliver { id, envelope } => {
                v.push(T_DELIVER);
                v.extend_from_slice(&id.to_be_bytes());
                v.extend_from_slice(envelope.as_slice());
            }
            Self::Filler => v.push(T_FILLER),
            Self::Bundle(None) => v.extend_from_slice(&[T_BUNDLE, 0]),
            Self::Bundle(Some(b)) => {
                v.extend_from_slice(&[T_BUNDLE, 1]);
                v.extend_from_slice(&b.sealed_sender_key.to_bytes());
                v.extend_from_slice(&b.bundle.to_bytes());
            }
            Self::StatusReply { has_entry, one_time_prekeys, one_time_kem_prekeys } => {
                v.push(T_STATUS_REPLY);
                v.push(u8::from(*has_entry));
                v.extend_from_slice(&one_time_prekeys.to_be_bytes());
                v.extend_from_slice(&one_time_kem_prekeys.to_be_bytes());
            }
            Self::OwnerReply(stats) => {
                v.push(T_OWNER_REPLY);
                let st = stats.unwrap_or_default();
                v.push(u8::from(stats.is_some()));
                v.extend_from_slice(&st.accounts.to_be_bytes());
                v.extend_from_slice(&st.messages_waiting.to_be_bytes());
                v.extend_from_slice(&st.directory_entries.to_be_bytes());
                v.push(u8::from(st.memory_locked));
                v.extend_from_slice(&st.erased.to_be_bytes());
            }
        }
        finish(v)
    }

    /// Decodes one cell (client side).
    pub fn decode(cell: &[u8]) -> Result<Self, TransportError> {
        let (t, mut r) = header(cell)?;
        let out = match t {
            T_DELIVER => Self::Deliver { id: r.u64()?, envelope: Box::new(r.arr::<ENVELOPE_LEN>()?) },
            T_FILLER => Self::Filler,
            T_BUNDLE => match r.u8()? {
                0 => Self::Bundle(None),
                1 => {
                    let bad = |_| TransportError::Malformed;
                    let sealed_sender_key = SignedKemPublicKey::from_bytes(r.take(SignedKemPublicKey::LEN)?).map_err(bad)?;
                    // The bundle is everything up to the padding; its own format says
                    // whether a one-time prekey is present.
                    let with_opk = PreKeyBundle::LEN_WITH_OPK;
                    let rest = r.0;
                    let flag_at = PreKeyBundle::LEN_WITHOUT_OPK - 1;
                    let len = if rest.get(flag_at) == Some(&1) { with_opk } else { PreKeyBundle::LEN_WITHOUT_OPK };
                    let bundle = PreKeyBundle::from_bytes(r.take(len)?).map_err(bad)?;
                    Self::Bundle(Some(Box::new(DirectoryBundle { sealed_sender_key, bundle })))
                }
                _ => return Err(TransportError::Malformed),
            },
            T_STATUS_REPLY => {
                let has_entry = match r.u8()? {
                    0 => false,
                    1 => true,
                    _ => return Err(TransportError::Malformed),
                };
                Self::StatusReply {
                    has_entry,
                    one_time_prekeys: u16::from_be_bytes(r.arr::<2>()?),
                    one_time_kem_prekeys: u16::from_be_bytes(r.arr::<2>()?),
                }
            }
            T_OWNER_REPLY => {
                let flag = |b: u8| match b {
                    0 => Ok(false),
                    1 => Ok(true),
                    _ => Err(TransportError::Malformed),
                };
                let is_owner = flag(r.u8()?)?;
                let st = RelayStats {
                    accounts: u32::from_be_bytes(r.arr::<4>()?),
                    messages_waiting: u32::from_be_bytes(r.arr::<4>()?),
                    directory_entries: u32::from_be_bytes(r.arr::<4>()?),
                    memory_locked: flag(r.u8()?)?,
                    erased: u32::from_be_bytes(r.arr::<4>()?),
                };
                Self::OwnerReply(if is_owner { Some(st) } else { None })
            }
            _ => return Err(TransportError::Malformed),
        };
        r.end()?;
        Ok(out)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing, clippy::panic)]
mod tests {
    use super::*;

    fn acct(n: u64) -> AccountNumber {
        AccountNumber::from_u64(n).unwrap()
    }

    #[test]
    fn every_cell_is_exactly_cell_len_and_round_trips() {
        let cells = [
            ClientCell::Put { mailbox: acct(42), envelope: Box::new([7u8; ENVELOPE_LEN]) },
            ClientCell::Fetch { mailbox: acct(1), window: 9, nonce: [3; 32], signature: [4; 64] },
            ClientCell::Ack { mailbox: acct(1), ids: (0..16).collect() },
            ClientCell::Register { identity: [5; 72], signature: [6; 64] },
            ClientCell::GetBundle { mailbox: acct(77) },
            ClientCell::Status { mailbox: acct(3), window: 4, nonce: [1; 32], signature: [2; 64] },
            ClientCell::Owner { mailbox: acct(3), window: 4, nonce: [1; 32], command: OwnerCommand::EraseWaiting, signature: [2; 64] },
        ];
        for c in cells {
            let b = c.encode().unwrap();
            assert_eq!(b.len(), CELL_LEN);
            assert!(ClientCell::decode(b.as_slice()).unwrap() == c);
        }
        for c in [ServerCell::Deliver { id: 5, envelope: Box::new([1u8; ENVELOPE_LEN]) }, ServerCell::Filler] {
            let b = c.encode().unwrap();
            assert_eq!(b.len(), CELL_LEN);
            assert!(ServerCell::decode(b.as_slice()).unwrap() == c);
        }
        const _: () = assert!(CELL_LEN == 3486 && 1 + 8 + ENVELOPE_LEN <= CELL_LEN);
        // The largest directory cells fit too.
        const _: () = assert!(1 + 8 + 4 + 16 + 2 + MAX_KEMS_PER_UPLOAD * KemPreKeyPublic::LEN + 64 <= CELL_LEN);
        const _: () = assert!(1 + 8 + 4 + 16 + 2 + MAX_OPKS_PER_UPLOAD * OneTimePreKeyPublic::LEN + 64 <= CELL_LEN);
        const _: () = assert!(2 + SignedKemPublicKey::LEN + PreKeyBundle::LEN_WITH_OPK <= CELL_LEN);
    }

    #[test]
    fn directory_cells_round_trip_with_real_keys() {
        use undertone_core::account::Account;
        use undertone_core::prekeys::{KemPreKey, OneTimePreKey, SignedPreKey};
        use rand_core::OsRng;
        let a = Account::generate_offline();
        let spk = SignedPreKey::generate(&mut OsRng, &a, 1).public();
        let lr = KemPreKey::generate(&mut OsRng, &a, 1, true).public();
        let k1 = KemPreKey::generate(&mut OsRng, &a, 2, false).public();
        let k2 = KemPreKey::generate(&mut OsRng, &a, 3, false).public();
        let opks: Vec<_> = (0..64).map(|i| OneTimePreKey::generate(&mut OsRng, 10 + i).public()).collect();
        for up in [
            Upload::SealedSenderKey(a.signed_kem_public_key()),
            Upload::SignedPreKey(spk.clone()),
            Upload::LastResortKemPreKey(lr.clone()),
            Upload::OneTimeKemPreKeys(vec![k1.clone(), k2]),
            Upload::OneTimePreKeys(opks.clone()),
        ] {
            let c = ClientCell::Upload { mailbox: a.number(), window: 9, nonce: [4; 16], upload: up, signature: [8; 64] };
            assert!(ClientCell::decode(c.encode().unwrap().as_slice()).unwrap() == c);
        }
        // Kinds can't be mixed up: a one-time key can't pose as last-resort and back.
        assert!(ClientCell::Upload { mailbox: a.number(), window: 1, nonce: [0; 16], upload: Upload::LastResortKemPreKey(k1.clone()), signature: [0; 64] }.encode().is_err());
        assert!(ClientCell::Upload { mailbox: a.number(), window: 1, nonce: [0; 16], upload: Upload::OneTimeKemPreKeys(vec![lr.clone()]), signature: [0; 64] }.encode().is_err());
        assert!(ClientCell::Upload { mailbox: a.number(), window: 1, nonce: [0; 16], upload: Upload::OneTimePreKeys(vec![]), signature: [0; 64] }.encode().is_err());
        for opk in [Some(opks[0].clone()), None] {
            let b = DirectoryBundle {
                sealed_sender_key: a.signed_kem_public_key(),
                bundle: PreKeyBundle { identity: a.public_identity(), signed_prekey: spk.clone(), kem_prekey: k1.clone(), one_time_prekey: opk },
            };
            let c = ServerCell::Bundle(Some(Box::new(b)));
            assert!(ServerCell::decode(c.encode().unwrap().as_slice()).unwrap() == c);
        }
        let stats = RelayStats { accounts: 5, messages_waiting: 7, directory_entries: 3, memory_locked: true, erased: 2 };
        for c in [
            ServerCell::Bundle(None),
            ServerCell::StatusReply { has_entry: true, one_time_prekeys: 63, one_time_kem_prekeys: 2 },
            ServerCell::OwnerReply(None),
            ServerCell::OwnerReply(Some(stats)),
        ] {
            assert!(ServerCell::decode(c.encode().unwrap().as_slice()).unwrap() == c);
        }
    }

    #[test]
    fn decoding_is_strict() {
        let good = ClientCell::Put { mailbox: acct(42), envelope: Box::new([7u8; ENVELOPE_LEN]) }.encode().unwrap();
        let mut bad = good.clone();
        bad[CELL_LEN - 1] = 1; // non-zero padding
        assert!(ClientCell::decode(bad.as_slice()).is_err());
        assert!(ClientCell::decode(&good[..CELL_LEN - 1]).is_err());
        let mut bad = good.clone();
        bad[0] = 0x7f;
        assert!(ClientCell::decode(bad.as_slice()).is_err());
        let mut bad = good;
        bad[1..9].copy_from_slice(&u64::MAX.to_be_bytes()); // not a 16-digit account
        assert!(ClientCell::decode(bad.as_slice()).is_err());
        assert!(ClientCell::Ack { mailbox: acct(1), ids: (0..17).collect() }.encode().is_err());
    }
}
