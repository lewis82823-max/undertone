//! # undertone_core
//!
//! Client-side cryptographic core for the Undertone messenger.
//!
//! This crate contains **no networking and no storage code**: account creation is
//! offline by construction, and nothing here can log, phone home or touch the disk.
//!
//! Modules in this release:
//! * [`account`]: offline account numbers, identity keys, safety numbers.
//! * [`sealed_sender`]: hybrid post-quantum (X25519 + ML-KEM-768) Sealed Sender
//!   envelopes of a fixed size, so the server learns neither the sender nor the
//!   message length.
//!
//! Primitives: Ed25519 (ed25519-dalek), X25519 (x25519-dalek), ML-KEM-768/1024
//! (FIPS 203, formally verified libcrux), HKDF-SHA-256, ChaCha20-Poly1305 (RFC 8439).
#![forbid(unsafe_code)]

pub mod account;
mod error;
mod kem;
pub mod sealed_sender;

pub use error::Error;
