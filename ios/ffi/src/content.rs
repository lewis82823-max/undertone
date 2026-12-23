//! What travels inside an encrypted session message.
//!
//! Version 1 is a small, strictly checked binary format:
//! `0x00 ‖ version (1) ‖ kind ‖ fields…`. Plaintext that doesn't start with
//! `0x00` is a plain text message from an older app (text never starts with NUL).
//! Every length is bounded and every byte is accounted for: anything malformed
//! is rejected (and the message dropped), never half-read.
//!
//! The relay never sees any of this: it's inside the end-to-end encryption and
//! the Sealed Sender envelope, and every message is the same size on the wire
//! (receipts and reactions look exactly like text and like cover traffic).

use zeroize::Zeroizing;

/// A message id, shared by both phones.
pub type Uid = [u8; 16];

const MARKER: u8 = 0x00;
const VERSION: u8 = 1;
/// Longest emoji / reaction (bytes).
pub const MAX_EMOJI: usize = 32;
/// Longest shared display name (bytes).
pub const MAX_NAME: usize = 64;
/// Most message ids in one receipt.
pub const MAX_RECEIPT_IDS: usize = 64;

/// One message's content.
#[derive(Debug, PartialEq, Eq)]
pub enum Content {
    /// Text from an older app (no id).
    Legacy(Zeroizing<Vec<u8>>),
    /// A text message.
    Text {
        /// Its id.
        uid: Uid,
        /// The message it replies to.
        reply_to: Option<Uid>,
        /// UTF-8 text.
        text: Zeroizing<Vec<u8>>,
    },
    /// The sender changed one of their messages.
    Edit {
        /// Which message.
        target: Uid,
        /// New text.
        text: Zeroizing<Vec<u8>>,
    },
    /// The sender deleted one of their messages for everyone.
    Delete {
        /// Which message.
        target: Uid,
    },
    /// A reaction to a message (`None` removes it).
    React {
        /// Which message.
        target: Uid,
        /// The emoji.
        emoji: Option<String>,
    },
    /// Delivery or read receipt for messages we sent.
    Receipt {
        /// Read (true) or delivered (false).
        read: bool,
        /// Which messages.
        uids: Vec<Uid>,
    },
    /// The sender's display name (their choice; `None` = stop sharing).
    Profile {
        /// The name.
        name: Option<String>,
    },
}

const K_TEXT: u8 = 1;
const K_EDIT: u8 = 2;
const K_DELETE: u8 = 3;
const K_REACT: u8 = 4;
const K_RECEIPT: u8 = 5;
const K_PROFILE: u8 = 6;

/// Too long or malformed.
#[derive(Debug, PartialEq, Eq)]
pub struct Malformed;

fn put_bytes(v: &mut Vec<u8>, b: &[u8]) -> Result<(), Malformed> {
    v.extend_from_slice(&u16::try_from(b.len()).map_err(|_| Malformed)?.to_be_bytes());
    v.extend_from_slice(b);
    Ok(())
}

fn put_opt_str(v: &mut Vec<u8>, s: Option<&str>, max: usize) -> Result<(), Malformed> {
    match s {
        None => v.push(0),
        Some(s) if s.is_empty() || s.len() > max => return Err(Malformed),
        Some(s) => {
            v.push(1);
            put_bytes(v, s.as_bytes())?;
        }
    }
    Ok(())
}

impl Content {
    /// Encodes (secret-bearing kinds into a wiping buffer).
    pub fn encode(&self) -> Result<Zeroizing<Vec<u8>>, Malformed> {
        let mut v = Zeroizing::new(vec![MARKER, VERSION]);
        match self {
            Self::Legacy(t) => {
                if t.first() == Some(&MARKER) {
                    return Err(Malformed);
                }
                return Ok(Zeroizing::new(t.to_vec()));
            }
            Self::Text { uid, reply_to, text } => {
                v.push(K_TEXT);
                v.extend_from_slice(uid);
                match reply_to {
                    None => v.push(0),
                    Some(r) => {
                        v.push(1);
                        v.extend_from_slice(r);
                    }
                }
                put_bytes(&mut v, text)?;
            }
            Self::Edit { target, text } => {
                v.push(K_EDIT);
                v.extend_from_slice(target);
                put_bytes(&mut v, text)?;
            }
            Self::Delete { target } => {
                v.push(K_DELETE);
                v.extend_from_slice(target);
            }
            Self::React { target, emoji } => {
                v.push(K_REACT);
                v.extend_from_slice(target);
                put_opt_str(&mut v, emoji.as_deref(), MAX_EMOJI)?;
            }
            Self::Receipt { read, uids } => {
                if uids.is_empty() || uids.len() > MAX_RECEIPT_IDS {
                    return Err(Malformed);
                }
                v.push(K_RECEIPT);
                v.push(u8::from(*read));
                v.push(u8::try_from(uids.len()).map_err(|_| Malformed)?);
                for u in uids {
                    v.extend_from_slice(u);
                }
            }
            Self::Profile { name } => {
                v.push(K_PROFILE);
                put_opt_str(&mut v, name.as_deref(), MAX_NAME)?;
            }
        }
        Ok(v)
    }

    /// Decodes; any deviation from the format is an error.
    pub fn decode(b: &[u8]) -> Result<Self, Malformed> {
        if b.first() != Some(&MARKER) {
            if b.is_empty() {
                return Err(Malformed);
            }
            return Ok(Self::Legacy(Zeroizing::new(b.to_vec())));
        }
        let mut r = Reader(b.get(1..).ok_or(Malformed)?);
        if r.u8()? != VERSION {
            return Err(Malformed);
        }
        let out = match r.u8()? {
            K_TEXT => {
                let uid = r.uid()?;
                let reply_to = match r.u8()? {
                    0 => None,
                    1 => Some(r.uid()?),
                    _ => return Err(Malformed),
                };
                let text = Zeroizing::new(r.bytes()?.to_vec());
                if text.is_empty() || std::str::from_utf8(&text).is_err() {
                    return Err(Malformed);
                }
                Self::Text { uid, reply_to, text }
            }
            K_EDIT => {
                let target = r.uid()?;
                let text = Zeroizing::new(r.bytes()?.to_vec());
                if text.is_empty() || std::str::from_utf8(&text).is_err() {
                    return Err(Malformed);
                }
                Self::Edit { target, text }
            }
            K_DELETE => Self::Delete { target: r.uid()? },
            K_REACT => Self::React { target: r.uid()?, emoji: r.opt_str(MAX_EMOJI)? },
            K_RECEIPT => {
                let read = match r.u8()? {
                    0 => false,
                    1 => true,
                    _ => return Err(Malformed),
                };
                let n = usize::from(r.u8()?);
                if n == 0 || n > MAX_RECEIPT_IDS {
                    return Err(Malformed);
                }
                let mut uids = Vec::with_capacity(n);
                for _ in 0..n {
                    uids.push(r.uid()?);
                }
                Self::Receipt { read, uids }
            }
            K_PROFILE => Self::Profile { name: r.opt_str(MAX_NAME)? },
            _ => return Err(Malformed),
        };
        if !r.0.is_empty() {
            return Err(Malformed);
        }
        Ok(out)
    }
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], Malformed> {
        let (head, tail) = self.0.split_at_checked(n).ok_or(Malformed)?;
        self.0 = tail;
        Ok(head)
    }
    fn u8(&mut self) -> Result<u8, Malformed> {
        Ok(*self.take(1)?.first().ok_or(Malformed)?)
    }
    fn uid(&mut self) -> Result<Uid, Malformed> {
        self.take(16)?.try_into().map_err(|_| Malformed)
    }
    fn bytes(&mut self) -> Result<&'a [u8], Malformed> {
        let len = u16::from_be_bytes(self.take(2)?.try_into().map_err(|_| Malformed)?);
        self.take(usize::from(len))
    }
    fn opt_str(&mut self, max: usize) -> Result<Option<String>, Malformed> {
        match self.u8()? {
            0 => Ok(None),
            1 => {
                let b = self.bytes()?;
                if b.is_empty() || b.len() > max {
                    return Err(Malformed);
                }
                Ok(Some(String::from_utf8(b.to_vec()).map_err(|_| Malformed)?))
            }
            _ => Err(Malformed),
        }
    }
}

/// Hex form of an id, for Swift.
pub fn uid_hex(u: &Uid) -> String {
    u.iter().map(|b| format!("{b:02x}")).collect()
}

/// Parses [`uid_hex`].
pub fn uid_from_hex(s: &str) -> Option<Uid> {
    if s.len() != 32 || !s.is_ascii() {
        return None;
    }
    let mut out = [0u8; 16];
    for (i, o) in out.iter_mut().enumerate() {
        *o = u8::from_str_radix(s.get(i * 2..i * 2 + 2)?, 16).ok()?;
    }
    Some(out)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn z(b: &[u8]) -> Zeroizing<Vec<u8>> {
        Zeroizing::new(b.to_vec())
    }

    #[test]
    fn every_kind_round_trips() {
        for c in [
            Content::Text { uid: [1; 16], reply_to: None, text: z("hi 👋".as_bytes()) },
            Content::Text { uid: [1; 16], reply_to: Some([2; 16]), text: z(b"re") },
            Content::Edit { target: [3; 16], text: z(b"fixed") },
            Content::Delete { target: [4; 16] },
            Content::React { target: [5; 16], emoji: Some("❤️".into()) },
            Content::React { target: [5; 16], emoji: None },
            Content::Receipt { read: true, uids: vec![[6; 16], [7; 16]] },
            Content::Profile { name: Some("Alice".into()) },
            Content::Profile { name: None },
        ] {
            assert_eq!(Content::decode(&c.encode().unwrap()).unwrap(), c);
        }
        // Old apps' plain text still reads as text.
        assert_eq!(Content::decode(b"hello").unwrap(), Content::Legacy(z(b"hello")));
    }

    #[test]
    fn malformed_input_is_rejected_not_half_read() {
        let good = Content::Text { uid: [1; 16], reply_to: None, text: z(b"abc") }.encode().unwrap();
        // Every truncation and an extra byte are refused.
        for n in 1..good.len() {
            assert!(Content::decode(&good[..n]).is_err(), "truncated at {n}");
        }
        let mut longer = good.to_vec();
        longer.push(0);
        assert!(Content::decode(&longer).is_err());
        // Unknown version / kind, bad flags, invalid UTF-8, empty text, limits.
        assert!(Content::decode(&[0, 9, 1]).is_err());
        assert!(Content::decode(&[0, 1, 99]).is_err());
        assert!(Content::decode(&[]).is_err());
        let mut bad = good.to_vec();
        bad[19] = 7; // reply flag
        assert!(Content::decode(&bad).is_err());
        assert!(Content::Text { uid: [0; 16], reply_to: None, text: z(&[0xff, 0xfe]) }.encode().and_then(|b| Content::decode(&b)).is_err());
        assert!(Content::Text { uid: [0; 16], reply_to: None, text: z(b"") }.encode().and_then(|b| Content::decode(&b)).is_err());
        assert!(Content::Profile { name: Some("x".repeat(MAX_NAME + 1)) }.encode().is_err());
        assert!(Content::React { target: [0; 16], emoji: Some(String::new()) }.encode().is_err());
        assert!(Content::Receipt { read: false, uids: vec![] }.encode().is_err());
        assert!(Content::Receipt { read: false, uids: vec![[0; 16]; MAX_RECEIPT_IDS + 1] }.encode().is_err());
        assert!(Content::Legacy(z(&[0, 1])).encode().is_err(), "legacy text can't pose as structured");
    }

    #[test]
    fn hex_ids() {
        let u = [0xab; 16];
        assert_eq!(uid_from_hex(&uid_hex(&u)), Some(u));
        assert!(uid_from_hex("xyz").is_none() && uid_from_hex(&"g".repeat(32)).is_none());
    }
}
