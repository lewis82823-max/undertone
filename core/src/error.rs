use thiserror::Error as ThisError;

/// Errors returned by this crate.
///
/// Decryption failures are deliberately collapsed into a single variant,
/// [`Error::Decrypt`], so callers (and anyone observing them) cannot tell which
/// layer or check failed. That removes padding/format/MAC oracles.
#[derive(Debug, ThisError, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum Error {
    /// An envelope could not be opened. No further detail is given on purpose.
    #[error("message could not be decrypted")]
    Decrypt,
    /// The plaintext is larger than one fixed-size envelope can carry.
    #[error("content too large for one envelope (max {max} bytes)")]
    ContentTooLarge {
        /// Maximum content length in bytes.
        max: usize,
    },
    /// A public key was malformed, of low order, or otherwise unusable.
    #[error("invalid public key")]
    InvalidKey,
    /// A signature over published key material did not verify.
    #[error("signature verification failed")]
    BadSignature,
    /// An encoded value had the wrong length, version or format.
    #[error("malformed encoding")]
    Malformed,
    /// A textual account number was not exactly 16 decimal digits.
    #[error("account numbers are exactly 16 digits")]
    InvalidAccountNumber,
    /// A prekey bundle belongs to someone other than the contact it was fetched for.
    #[error("prekey bundle does not belong to this contact")]
    IdentityMismatch,
    /// A first message referred to a prekey this device doesn't have (already used,
    /// rotated out, or never existed).
    #[error("unknown or already-used prekey")]
    UnknownPreKey,
    /// This exact first message was already accepted once.
    #[error("first message was already accepted (replay)")]
    Replay,
    /// A session's message counter is exhausted; start a new session.
    #[error("session exhausted; start a new session")]
    SessionExhausted,
    /// The encrypted store could not be unlocked. Deliberately does not say whether
    /// the passphrase or the hardware key was wrong.
    #[error("could not unlock: wrong passphrase, or this is not the device it was created on")]
    Unlock,
    /// The hardware keystore refused or failed an operation.
    #[error("hardware keystore error")]
    Keystore,
    /// A database or file operation failed. No details are kept, so nothing about
    /// the data can leak through error messages or logs.
    #[error("storage error")]
    Storage,
    /// The cached passphrase key was wiped (app went to the background); ask the
    /// user for the passphrase.
    #[error("passphrase required")]
    PassphraseRequired,
    /// A store already exists at that location.
    #[error("a store already exists here")]
    AlreadyExists,
}
