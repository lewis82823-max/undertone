//! The network boundary.
//!
//! [`AnonymousNetwork`] is the only way the transport sends anything. The library
//! ships exactly one implementation, [`crate::tor::TorNetwork`] (Arti), which only
//! connects to one validated v3 `.onion` address. There is no direct-connection
//! implementation, no proxy setting and no fallback, so if Tor isn't ready, nothing
//! is sent. A test (`no_clearnet_apis_in_library_source`) fails the build if
//! anyone adds socket, DNS or HTTP code to this crate.

use async_trait::async_trait;
use sha3::{Digest, Sha3_256};
use tokio::io::{AsyncRead, AsyncWrite};

use crate::TransportError;

/// A byte stream to the server (an Arti `DataStream` in production).
pub trait ServerStream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> ServerStream for T {}

/// Which isolated circuit a stream uses. Different purposes never share a Tor
/// circuit, so the server can't link fetching our mailbox with sending.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Purpose {
    /// Real messages and cover to contacts.
    Send,
    /// Fetching our own mailbox.
    Fetch,
    /// Cover looped to our own mailbox (only when we have no contacts).
    SelfCover,
    /// Prekey-directory lookups of other people.
    Directory,
}

/// A network that hides who we are from the server.
#[async_trait]
pub trait AnonymousNetwork: Send + Sync {
    /// True only when a stream can be opened anonymously right now. When false,
    /// the driver sends nothing at all.
    fn is_ready(&self) -> bool;
    /// Opens a stream to the server on the circuit for `purpose`. Must fail
    /// without any network activity when not ready.
    async fn open(&self, purpose: Purpose) -> Result<Box<dyn ServerStream>, TransportError>;
    /// The app went to the background: stop background activity.
    fn suspend(&self) {}
    /// The app is back in the foreground.
    fn resume(&self) {}
}

/// A validated Tor v3 onion address (`<56 base32 chars>.onion`): correct
/// length, alphabet, version byte 3 and checksum.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OnionAddress(String);

impl OnionAddress {
    /// Parses and validates. Anything that isn't a v3 onion address is refused,
    /// so a clearnet host name can never get through.
    pub fn parse(s: &str) -> Result<Self, TransportError> {
        let s = s.trim().to_ascii_lowercase();
        let label = s.strip_suffix(".onion").ok_or(TransportError::NotOnion)?;
        if label.len() != 56 || label.contains('.') {
            return Err(TransportError::NotOnion);
        }
        let raw = base32_decode(label).ok_or(TransportError::NotOnion)?;
        let (pubkey, rest) = raw.split_at_checked(32).ok_or(TransportError::NotOnion)?;
        let (checksum, version) = rest.split_at_checked(2).ok_or(TransportError::NotOnion)?;
        if version != [3] {
            return Err(TransportError::NotOnion);
        }
        let mut h = Sha3_256::new();
        h.update(b".onion checksum");
        h.update(pubkey);
        h.update([3u8]);
        let digest = h.finalize();
        if digest.get(..2) != Some(checksum) {
            return Err(TransportError::NotOnion);
        }
        Ok(Self(s))
    }

    /// Builds the address for an ed25519 service public key (tests and tooling).
    pub fn from_service_key(pubkey: &[u8; 32]) -> Self {
        let mut h = Sha3_256::new();
        h.update(b".onion checksum");
        h.update(pubkey);
        h.update([3u8]);
        let digest = h.finalize();
        let mut raw = pubkey.to_vec();
        raw.extend_from_slice(digest.get(..2).unwrap_or(&[0, 0]));
        raw.push(3);
        Self(format!("{}.onion", base32_encode(&raw)))
    }

    /// The address as text.
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

const B32: &[u8; 32] = b"abcdefghijklmnopqrstuvwxyz234567";

fn base32_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 5 / 8);
    let (mut buf, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = B32.iter().position(|b| *b == c)? as u32;
        buf = (buf << 5) | v;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    if bits > 0 && buf != 0 {
        return None; // non-canonical trailing bits
    }
    Some(out)
}

fn base32_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len() * 8 / 5 + 1);
    let (mut buf, mut bits) = (0u32, 0u32);
    for &b in data {
        buf = (buf << 8) | u32::from(b);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(char::from(B32[((buf >> bits) & 31) as usize]));
        }
        buf &= (1 << bits) - 1;
    }
    if bits > 0 {
        out.push(char::from(B32[((buf << (5 - bits)) & 31) as usize]));
    }
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn onion_addresses_are_validated_strictly() {
        // The Tor Project's own v3 address, as a known-good vector.
        let tpo = "2gzyxa5ihm7nsggfxnu52rck2vv4rvmdlkiu3zzui5du4xyclen53wid.onion";
        assert_eq!(OnionAddress::parse(tpo).unwrap().as_str(), tpo);
        assert!(OnionAddress::parse(&tpo.to_uppercase()).is_ok());
        let made = OnionAddress::from_service_key(&[9u8; 32]);
        assert_eq!(OnionAddress::parse(made.as_str()).unwrap(), made);
        for bad in [
            "example.com",
            "1.2.3.4",
            "localhost",
            "2gzyxa5ihm7nsggfxnu52rck2vv4rvmdlkiu3zzui5du4xyclen53wia.onion", // checksum
            "2gzyxa5ihm7nsggfxnu52rck2vv4rvmdlkiu3zzui5du4xyclen53wid.onion.example.com",
            "www.2gzyxa5ihm7nsggfxnu52rck2vv4rvmdlkiu3zzui5du4xyclen53wid.onion",
            "expyuzz4wqqyqhjn.onion", // v2, long dead
            ".onion",
        ] {
            assert!(OnionAddress::parse(bad).is_err(), "{bad}");
        }
    }
}
