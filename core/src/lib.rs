//! # undertone_core
//!
//! Client-side cryptographic core for the Undertone messenger.
//!
//! This crate contains **no networking code**: account creation is offline by
//! construction, and nothing here can log or phone home.
//!
//! Modules in this release:
//! * [`account`]: offline account numbers, identity keys, safety numbers.
//! * [`sealed_sender`]: hybrid post-quantum (X25519 + ML-KEM-768) Sealed Sender
//!   envelopes of a fixed size, so the server learns neither the sender nor the
//!   message length.
//! * [`prekeys`]: signed X25519 and ML-KEM-1024 prekeys, bundles, key store.
//! * [`pqxdh`]: post-quantum session setup (PQXDH, transcript-bound).
//! * [`session`]: PQXDH + Double Ratchet sessions that fit in one envelope.
//! * [`storage`]: SQLCipher store keyed by Argon2id + a hardware key, with secure
//!   deletion and crypto-erasing compaction.
//!
//! This crate does no networking. The only file I/O is in [`storage`].
//!
//! Primitives: Ed25519 (ed25519-dalek), X25519 (x25519-dalek), ML-KEM-768/1024
//! (FIPS 203, formally verified libcrux), HKDF-SHA-256, ChaCha20-Poly1305 (RFC 8439).
#![forbid(unsafe_code)]

pub mod account;
mod codec;
mod error;
mod kem;
pub mod pqxdh;
pub mod prekeys;
mod ratchet;
pub mod sealed_sender;
pub mod secret;
pub mod session;
pub mod storage;

pub use error::Error;
