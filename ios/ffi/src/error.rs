//! Errors exposed to Swift. They carry no secrets and no details about data.

/// Everything that can go wrong, as Swift sees it.
#[derive(Debug, thiserror::Error, uniffi::Error)]
pub enum UndertoneError {
    /// Wrong passphrase, or this isn't the iPhone the account was created on.
    #[error("could not unlock")]
    Unlock,
    /// The app is locked; unlock first.
    #[error("locked")]
    Locked,
    /// An account already exists on this device.
    #[error("an account already exists")]
    AlreadyExists,
    /// The invite code is damaged or not an Undertone invite.
    #[error("invalid invite code")]
    InvalidInvite,
    /// The relay's directory has no account with that number.
    #[error("account not found")]
    NotFound,
    /// No such contact.
    #[error("unknown contact")]
    UnknownContact,
    /// Tor isn't connected yet; nothing was sent.
    #[error("not connected to Tor")]
    NotConnected,
    /// The message doesn't fit in one envelope.
    #[error("message too long")]
    TooLong,
    /// The Secure Enclave refused or failed (also: no Secure Enclave, e.g. Simulator).
    #[error("secure enclave error")]
    Keystore,
    /// Storage or crypto failure (no details, on purpose).
    #[error("internal error")]
    Internal,
}

impl From<undertone_core::Error> for UndertoneError {
    fn from(e: undertone_core::Error) -> Self {
        use undertone_core::Error as E;
        match e {
            E::Unlock => Self::Unlock,
            E::AlreadyExists => Self::AlreadyExists,
            E::Keystore => Self::Keystore,
            E::ContentTooLarge { .. } => Self::TooLong,
            _ => Self::Internal,
        }
    }
}

impl From<uniffi::UnexpectedUniFFICallbackError> for UndertoneError {
    fn from(_: uniffi::UnexpectedUniFFICallbackError) -> Self {
        Self::Keystore
    }
}
