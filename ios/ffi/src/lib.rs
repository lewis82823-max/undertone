//! # undertone_ffi
//!
//! The Swift bridge (UniFFI) for the Undertone engine: account creation,
//! encrypted storage, post-quantum sessions and the Tor transport.
//!
//! ## What crosses the boundary
//! * **Keys never do.** Identity keys, ratchet keys, the database key and the
//!   device secret all stay in Rust's zeroizing buffers.
//! * **The Secure Enclave is used only for ECDH** ([`SecureEnclaveKeys`]). Rust
//!   wraps the device secret to the Enclave key's *public* half (ECIES:
//!   P-256 + HKDF-SHA-256 + AES-256-GCM). To unwrap, Swift asks the Enclave for
//!   the ECDH shared secret, and Rust does the rest. So the device secret never
//!   exists in Swift memory.
//! * **Secrets from Swift** (passphrase, ECDH result, message text to send)
//!   arrive as Rust-owned `Vec<u8>` buffers. Rust wipes them right after use
//!   (`Zeroizing`). Swift wipes its own copy (`SecureBytes` in the app).
//! * **Plaintext for display** (received messages) has to become a Swift
//!   `String`, which can't be wiped. That is unavoidable for anything shown on
//!   screen. Disappearing-message timers and `lock()` limit how long it lives.

uniffi::setup_scaffolding!();

mod card;
pub mod content;
mod enclave;
mod engine;
mod error;

pub use enclave::SecureEnclaveKeys;
pub use engine::{ContactInfo, Engine, EventListener, MessageItem};
pub use error::UndertoneError;
