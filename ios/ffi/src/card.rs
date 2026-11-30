//! Invite codes: everything a contact needs to start an end-to-end session with
//! you, without a server directory.
//!
//! `UT1-<base64url(version ‖ signed sealed-sender key ‖ prekey bundle ‖ checksum)>`
//!
//! The bundle uses your signed prekey and your last-resort ML-KEM-1024 prekey (no
//! one-time keys, since a code may be used more than once). Everything inside is
//! signed by your identity key, and the safety number lets your contact check
//! that identity in person. The code holds public keys only, so it isn't a secret.
//! It still reveals your account number, which is why the app copies it with a
//! 60-second clipboard expiry.

use sha2::{Digest, Sha256};
use undertone_core::account::{KEM_PUBLIC_KEY_LEN, SignedKemPublicKey};
use undertone_core::prekeys::PreKeyBundle;

use crate::error::UndertoneError;

const PREFIX: &str = "UT1-";
const VERSION: u8 = 1;

/// A decoded invite.
pub(crate) struct Invite {
    pub(crate) sealed_key: SignedKemPublicKey,
    pub(crate) bundle: PreKeyBundle,
}

fn b64_encode(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(data.len() * 4 / 3 + 4);
    for chunk in data.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for i in 0..=chunk.len() {
            out.push(char::from(T[((n >> (18 - 6 * i)) & 63) as usize]));
        }
    }
    out
}

fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let val = |c: u8| -> Option<u32> {
        Some(match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'-' => 62,
            b'_' => 63,
            _ => return None,
        } as u32)
    };
    let bytes = s.as_bytes();
    if bytes.len() % 4 == 1 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut n = 0u32;
        for (i, c) in chunk.iter().enumerate() {
            n |= val(*c)? << (18 - 6 * i);
        }
        for i in 0..chunk.len() - 1 {
            out.push((n >> (16 - 8 * i)) as u8);
        }
    }
    Some(out)
}

pub(crate) fn encode(sealed_key: &SignedKemPublicKey, bundle: &PreKeyBundle) -> String {
    let mut body = vec![VERSION];
    body.extend_from_slice(sealed_key.key.as_slice());
    body.extend_from_slice(&sealed_key.signature.to_bytes());
    body.extend_from_slice(&bundle.to_bytes());
    let sum = Sha256::digest(&body);
    body.extend_from_slice(&sum[..4]);
    format!("{PREFIX}{}", b64_encode(&body))
}

pub(crate) fn decode(code: &str) -> Result<Invite, UndertoneError> {
    let cleaned: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    let rest = cleaned.strip_prefix(PREFIX).ok_or(UndertoneError::InvalidInvite)?;
    let body = b64_decode(rest).ok_or(UndertoneError::InvalidInvite)?;
    let (payload, sum) = body.split_at_checked(body.len().saturating_sub(4)).ok_or(UndertoneError::InvalidInvite)?;
    if Sha256::digest(payload)[..4] != *sum {
        return Err(UndertoneError::InvalidInvite);
    }
    let (version, rest) = payload.split_first().ok_or(UndertoneError::InvalidInvite)?;
    if *version != VERSION {
        return Err(UndertoneError::InvalidInvite);
    }
    let (key, rest) = rest.split_at_checked(KEM_PUBLIC_KEY_LEN).ok_or(UndertoneError::InvalidInvite)?;
    let (sig, bundle) = rest.split_at_checked(64).ok_or(UndertoneError::InvalidInvite)?;
    let sealed_key = SignedKemPublicKey {
        key: Box::new(key.try_into().map_err(|_| UndertoneError::InvalidInvite)?),
        signature: ed25519_dalek_sig(sig)?,
    };
    let bundle = PreKeyBundle::from_bytes(bundle).map_err(|_| UndertoneError::InvalidInvite)?;
    if bundle.one_time_prekey.is_some() {
        return Err(UndertoneError::InvalidInvite);
    }
    Ok(Invite { sealed_key, bundle })
}

fn ed25519_dalek_sig(b: &[u8]) -> Result<ed25519_dalek::Signature, UndertoneError> {
    let arr: [u8; 64] = b.try_into().map_err(|_| UndertoneError::InvalidInvite)?;
    Ok(ed25519_dalek::Signature::from_bytes(&arr))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn base64url_round_trips_every_length() {
        for n in 0..50 {
            let data: Vec<u8> = (0..n).map(|i| (i * 37 + 11) as u8).collect();
            assert_eq!(b64_decode(&b64_encode(&data)).unwrap(), data);
        }
        assert!(b64_decode("a").is_none());
        assert!(b64_decode("ab+/").is_none());
    }
}
