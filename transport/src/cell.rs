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
//! server → client
//!   DELIVER 0x81 ‖ id u64 ‖ envelope                        ‖ zero padding
//!   FILLER  0x83                                            ‖ zero padding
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
}
use kind::{ACK as T_ACK, DELIVER as T_DELIVER, FETCH as T_FETCH, FILLER as T_FILLER, PUT as T_PUT, REGISTER as T_REGISTER};
/// Signature context for REGISTER requests.
pub const REGISTER_CONTEXT: &[u8] = b"undertone/v1/register";
/// Offset of the envelope inside PUT and DELIVER cells.
pub const ENVELOPE_OFFSET: usize = 1 + 8;

/// A cell sent by the client.
#[derive(Clone, PartialEq, Eq)]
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
        })
    }
}

/// A cell sent by the server.
#[derive(Clone, PartialEq, Eq)]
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
}

impl core::fmt::Debug for ServerCell {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str(match self {
            Self::Deliver { .. } => "ServerCell::Deliver(..)",
            Self::Filler => "ServerCell::Filler",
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
        }
        finish(v)
    }

    /// Decodes one cell (client side).
    pub fn decode(cell: &[u8]) -> Result<Self, TransportError> {
        let (t, mut r) = header(cell)?;
        let out = match t {
            T_DELIVER => Self::Deliver { id: r.u64()?, envelope: Box::new(r.arr::<ENVELOPE_LEN>()?) },
            T_FILLER => Self::Filler,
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
