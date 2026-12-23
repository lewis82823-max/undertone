//! The key file: the small, non-secret record needed to unlock the database.
//!
//! It holds the Argon2id parameters and salt, the hardware key alias, the
//! hardware-wrapped device secret, and the database generation. None of this is
//! secret on its own. It is written atomically (temp file, fsync, rename, fsync of
//! the directory) and ends with a SHA-256 checksum so corruption is detected.
//!
//! During a key rotation it can also hold a `pending` entry (rotation started, not
//! finished) and `retired` aliases (hardware keys still to destroy), so a crash at
//! any point can be recovered without locking the user out.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::Path;

use sha2::{Digest, Sha256};

use crate::codec::Reader;
use crate::Error;

const MAGIC: &[u8; 4] = b"UTK\x01";
const MAX_ALIAS: usize = 64;
const MAX_WRAPPED: usize = 1024;
const MAX_RETIRED: usize = 8;

/// Argon2id cost parameters.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct KdfParams {
    /// Memory in KiB.
    pub m_kib: u32,
    /// Iterations.
    pub t: u32,
    /// Parallelism (lanes).
    pub p: u32,
}

impl KdfParams {
    /// RFC 9106 §4 second recommended option: 64 MiB, 3 passes, 4 lanes.
    /// Takes roughly 0.3–1 s on a current phone.
    pub const RECOMMENDED: Self = Self { m_kib: 64 * 1024, t: 3, p: 4 };
    /// Floor that production builds enforce on open (OWASP 2024 minimum for Argon2id).
    const MINIMUM: Self = Self { m_kib: 19 * 1024, t: 2, p: 1 };

    /// Tiny parameters so the test suite runs fast. Test builds only.
    #[cfg(test)]
    pub(crate) const FAST_TESTS_ONLY: Self = Self { m_kib: 256, t: 1, p: 1 };

    pub(crate) fn check(&self) -> Result<(), Error> {
        let too_weak = self.m_kib < Self::MINIMUM.m_kib || self.t < Self::MINIMUM.t || self.p < Self::MINIMUM.p;
        let absurd = self.m_kib > 4 * 1024 * 1024 || self.t > 64 || self.p > 16 || self.p == 0 || self.t == 0;
        if absurd || (too_weak && !cfg!(test)) {
            return Err(Error::Malformed);
        }
        Ok(())
    }
}

/// One generation of the database key.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct KeyEntry {
    pub(crate) generation: u64,
    pub(crate) kdf: KdfParams,
    pub(crate) salt: [u8; 16],
    pub(crate) alias: String,
    pub(crate) wrapped: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct KeyFile {
    pub(crate) current: KeyEntry,
    pub(crate) pending: Option<KeyEntry>,
    pub(crate) retired: Vec<String>,
}

fn valid_alias(a: &str) -> bool {
    !a.is_empty() && a.len() <= MAX_ALIAS && a.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

impl KeyEntry {
    fn encode(&self, out: &mut Vec<u8>) -> Result<(), Error> {
        if !valid_alias(&self.alias) || self.wrapped.len() > MAX_WRAPPED {
            return Err(Error::Malformed);
        }
        out.extend_from_slice(&self.generation.to_be_bytes());
        for v in [self.kdf.m_kib, self.kdf.t, self.kdf.p] {
            out.extend_from_slice(&v.to_be_bytes());
        }
        out.extend_from_slice(&self.salt);
        out.push(u8::try_from(self.alias.len()).map_err(|_| Error::Malformed)?);
        out.extend_from_slice(self.alias.as_bytes());
        out.extend_from_slice(&u16::try_from(self.wrapped.len()).map_err(|_| Error::Malformed)?.to_be_bytes());
        out.extend_from_slice(&self.wrapped);
        Ok(())
    }

    fn decode(r: &mut Reader<'_>) -> Result<Self, Error> {
        let generation = u64::from_be_bytes(r.array::<8>()?);
        let kdf = KdfParams { m_kib: r.u32()?, t: r.u32()?, p: r.u32()? };
        let salt = r.array::<16>()?;
        let alias_len = usize::from(r.u8()?);
        let alias = std::str::from_utf8(r.take(alias_len)?).map_err(|_| Error::Malformed)?.to_owned();
        if !valid_alias(&alias) {
            return Err(Error::Malformed);
        }
        let wrapped_len = usize::from(u16::from_be_bytes(r.array::<2>()?));
        if wrapped_len > MAX_WRAPPED {
            return Err(Error::Malformed);
        }
        let wrapped = r.take(wrapped_len)?.to_vec();
        Ok(Self { generation, kdf, salt, alias, wrapped })
    }
}

impl KeyFile {
    pub(crate) fn encode(&self) -> Result<Vec<u8>, Error> {
        let mut out = Vec::with_capacity(256);
        out.extend_from_slice(MAGIC);
        self.current.encode(&mut out)?;
        match &self.pending {
            Some(p) => {
                out.push(1);
                p.encode(&mut out)?;
            }
            None => out.push(0),
        }
        if self.retired.len() > MAX_RETIRED {
            return Err(Error::Malformed);
        }
        out.push(u8::try_from(self.retired.len()).map_err(|_| Error::Malformed)?);
        for a in &self.retired {
            if !valid_alias(a) {
                return Err(Error::Malformed);
            }
            out.push(u8::try_from(a.len()).map_err(|_| Error::Malformed)?);
            out.extend_from_slice(a.as_bytes());
        }
        let sum: [u8; 32] = Sha256::digest(&out).into();
        out.extend_from_slice(&sum);
        Ok(out)
    }

    pub(crate) fn decode(bytes: &[u8]) -> Result<Self, Error> {
        let body_len = bytes.len().checked_sub(32).ok_or(Error::Malformed)?;
        let (body, sum) = bytes.split_at_checked(body_len).ok_or(Error::Malformed)?;
        let expected: [u8; 32] = Sha256::digest(body).into();
        if expected.as_slice() != sum {
            return Err(Error::Malformed);
        }
        let mut r = Reader::new(body);
        if &r.array::<4>()? != MAGIC {
            return Err(Error::Malformed);
        }
        let current = KeyEntry::decode(&mut r)?;
        let pending = match r.u8()? {
            0 => None,
            1 => Some(KeyEntry::decode(&mut r)?),
            _ => return Err(Error::Malformed),
        };
        let n = usize::from(r.u8()?);
        if n > MAX_RETIRED {
            return Err(Error::Malformed);
        }
        let mut retired = Vec::with_capacity(n);
        for _ in 0..n {
            let len = usize::from(r.u8()?);
            let a = std::str::from_utf8(r.take(len)?).map_err(|_| Error::Malformed)?.to_owned();
            if !valid_alias(&a) {
                return Err(Error::Malformed);
            }
            retired.push(a);
        }
        r.finish()?;
        if let Some(p) = &pending {
            if p.generation != current.generation.wrapping_add(1) {
                return Err(Error::Malformed);
            }
        }
        Ok(Self { current, pending, retired })
    }
}

/// Writes `bytes` to `dir/name` so that the file is either the old version or the
/// new one, never a mix, even across a power cut.
pub(crate) fn write_atomic(dir: &Path, name: &str, bytes: &[u8]) -> Result<(), Error> {
    let tmp = dir.join(format!("{name}.tmp"));
    {
        let mut f = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&tmp)
            .map_err(|_| Error::Storage)?;
        f.write_all(bytes).map_err(|_| Error::Storage)?;
        f.sync_all().map_err(|_| Error::Storage)?;
    }
    fs::rename(&tmp, dir.join(name)).map_err(|_| Error::Storage)?;
    sync_dir(dir)
}

pub(crate) fn sync_dir(dir: &Path) -> Result<(), Error> {
    #[cfg(unix)]
    {
        File::open(dir).and_then(|d| d.sync_all()).map_err(|_| Error::Storage)?;
    }
    #[cfg(not(unix))]
    {
        let _ = dir;
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;

    fn entry(g: u64) -> KeyEntry {
        KeyEntry { generation: g, kdf: KdfParams::RECOMMENDED, salt: [7; 16], alias: format!("ut-{g}"), wrapped: vec![1, 2, 3] }
    }

    #[test]
    fn round_trip_and_corruption_detected() {
        let kf = KeyFile { current: entry(4), pending: Some(entry(5)), retired: vec!["ut-3".into()] };
        let bytes = kf.encode().unwrap();
        assert_eq!(KeyFile::decode(&bytes).unwrap(), kf);
        for i in [0, 10, bytes.len() / 2, bytes.len() - 1] {
            let mut bad = bytes.clone();
            bad[i] ^= 1;
            assert!(KeyFile::decode(&bad).is_err(), "byte {i}");
        }
        assert!(KeyFile::decode(&bytes[..bytes.len() - 1]).is_err());
    }

    #[test]
    fn bad_aliases_and_generations_are_refused() {
        let mut kf = KeyFile { current: entry(1), pending: None, retired: vec![] };
        kf.current.alias = "../../etc".into();
        assert!(kf.encode().is_err());
        let kf = KeyFile { current: entry(1), pending: Some(entry(9)), retired: vec![] };
        assert!(KeyFile::decode(&kf.encode().unwrap()).is_err());
    }

    #[test]
    fn absurd_kdf_params_are_refused() {
        assert!(KdfParams { m_kib: 1 << 30, t: 3, p: 4 }.check().is_err());
        assert!(KdfParams { m_kib: 65536, t: 0, p: 4 }.check().is_err());
        KdfParams::RECOMMENDED.check().unwrap();
    }
}
