# Undertone messenger: threat model and architecture

Status: **draft v0.1**. Modules 1–2 (accounts, Sealed Sender) are implemented in
`src/`. Everything else is design only and is marked *planned*.

## 1. Threat model

### What we protect
| Asset | Goal |
|---|---|
| Message content | Confidentiality and integrity, including against a future quantum computer ("store now, decrypt later") |
| Who talks to whom | The server must not learn the sender of any message |
| User identity | No real-world identifier ever exists (no phone, email, username or payment link) |
| Network location | No server or contact learns a user's IP address |
| Traffic shape | Message sizes, and as far as possible timing, are hidden |
| Data at rest | A seized or stolen device without the passphrase gives up nothing |

### Adversaries
1. **Passive global network observer** (ISP, IXP, state). Sees all links.
2. **Malicious or compelled server operator.** Runs modified code, keeps logs, hands over RAM.
3. **Malicious contact or stranger.** Sends crafted envelopes and probes for oracles.
4. **Active network MITM.** Swaps keys during first contact.
5. **Device thief / border search.** Holds the locked device.
6. **Future quantum adversary** holding recorded traffic.

### Defences
| Threat | Defence | Where |
|---|---|---|
| Server reads messages | E2EE, keys only on devices | Sealed Sender (done) + Double Ratchet (planned) |
| Server learns the sender | Sealed Sender: sender identity encrypted to recipient | `sealed_sender.rs` |
| Server learns the message size | Fixed 3,273-byte envelope; transport cells of a fixed size | `sealed_sender.rs`, transport (planned) |
| Harvest now, decrypt later | Hybrid X25519 + ML-KEM-768 in Sealed Sender; PQXDH + SPQR-style PQ ratchet for sessions | done / planned |
| MITM at first contact | 60-digit safety numbers compared out of band; QR scanning | `account.rs` |
| Malformed-input / oracle attacks | One opaque `Decrypt` error; constant-time unpadding; low-order-point and FIPS 203 key checks | `sealed_sender.rs` |
| IP address leaks | All traffic over Tor (Arti) or a Nym mixnet; no direct client-to-server or P2P connections | transport (planned) |
| Server logs and disk forensics | RAM-only boot image, no swap, no persistent volumes, no logging | server (planned) |
| Device seizure | SQLCipher with an Argon2id-derived key; secrets zeroed in memory | storage (planned) |

### Residual risks we can't remove (stated honestly)
* **The recipient's mailbox is visible to the server.** Sealed Sender hides the
  sender, not the recipient. Mitigations (planned): rotating per-contact mailbox
  IDs, and fetching through the mixnet so the server can't link a fetch to a
  network location.
* **Timing correlation.** Tor doesn't hide timing from a global observer. Nym mixing
  plus cover traffic reduces this but costs latency and battery. That is a product
  decision.
* **"RAM-only, no logs" can't be proven to clients.** It is an operational promise,
  as it is at Mullvad. We make it checkable as far as possible: reproducible server
  images, published hashes, and (planned) remote attestation. The cryptography is
  designed so a fully malicious server *still* learns only recipient mailbox IDs,
  envelope counts and timing.
* **Key compromise impersonation** in Sealed Sender (as in Signal). Someone who
  steals a recipient's identity DH key can forge envelopes *to that recipient*.
* **A compromised device** (malware, a keyboard that phones home, OS backups)
  defeats any messenger. Screenshot blocking is a platform hint
  (`FLAG_SECURE` on Android; iOS can only detect screenshots, not block them).
  It does not stop a second camera.
* **Spam and abuse.** Anonymous senders need anonymous rate limits. Planned:
  Privacy Pass style blind tokens bound to the account.

## 2. System architecture

```
 ┌──────────────────────────── CLIENT (iOS / Android / desktop) ────────────────────────────┐
 │  UI (Swift / Kotlin / Tauri)  ── FLAG_SECURE, disappearing-message timers, no previews   │
 │        │  FFI (uniffi), no secrets cross it except the plaintext to show                 │
 │  ┌─────▼──────────────────────── undertone_core (Rust, #![forbid(unsafe_code)]) ───────┐ │
 │  │ account        offline 16-digit number, Ed25519 + X25519 + ML-KEM-768   [DONE]      │ │
 │  │ sealed_sender  hybrid PQ envelope, fixed 3,273 bytes                     [DONE]      │ │
 │  │ pqxdh          session setup: X25519 x4 + ML-KEM-1024 prekeys            [planned]   │ │
 │  │ ratchet        Double Ratchet, ChaCha20-Poly1305, + PQ ratchet           [planned]   │ │
 │  │ storage        SQLCipher, key = Argon2id(passphrase, salt) ⊕ keystore    [planned]   │ │
 │  │ transport      Arti (Tor) / Nym client, fixed-size cells, cover traffic  [planned]   │ │
 │  └──────────────────────────────────────────────────────────────────────────────────┘ │
 └───────────────────────────────┬───────────────────────────────────────────────────────┘
                                 │  only fixed-size cells; the server never sees an IP
              ┌──────────────────▼──────────────────┐
              │  Tor onion service  /  Nym mixnet   │   3+ hops; mixnet adds delays + cover
              └──────────────────┬──────────────────┘
 ┌───────────────────────────────▼──────────── SERVER (RAM-only) ──────────────────────────┐
 │  PXE / initramfs boot, read-only image, no disks attached, swap off, kernel lockdown,   │
 │  journald → /dev/null, core dumps off                                                    │
 │                                                                                          │
 │  Mailbox service (Rust):                                                                 │
 │    PUT  envelope → mailbox_id     (unauthenticated sender; blind rate-limit token)       │
 │    GET  mailbox_id + Ed25519 sig over a fresh challenge  → envelopes                     │
 │    ACK  → envelope buffer zeroized and freed; TTL expiry (e.g. 14 days) also zeroizes    │
 │  Prekey directory: signed ML-KEM / X25519 prekeys per account (public data only)         │
 │  Holds no names, contacts, IPs, timestamps beyond a coarse TTL, or delivery logs.        │
 └──────────────────────────────────────────────────────────────────────────────────────────┘
```

### Message path
1. Alice gets Bob's `PublicIdentity` out of band (QR code / link) and compares the safety number.
2. Alice fetches Bob's signed KEM key from the directory and checks it (`VerifiedRecipient::new`).
3. Alice encrypts her message with the Double Ratchet, then wraps it with `sealed_sender::seal`.
4. The envelope (3,273 bytes) is sent in fixed-size cells over Tor/Nym to `PUT mailbox(Bob)`.
5. Bob fetches over Tor/Nym, calls `sealed_sender::open`, learns it's from Alice, decrypts the ratchet layer, and ACKs.
6. The server zeroizes the envelope.

## 3. Implemented modules

### `account`
* Account number: rejection-sampled uniform value in `0..10^16` from the OS CSPRNG (no modulo bias).
* Keys: Ed25519 signing, X25519 DH, ML-KEM-768 (stored as its 64-byte FIPS 203 seed).
* Secret export: fixed 140-byte, versioned, zeroized buffer, to be stored in SQLCipher.
* Safety numbers: Signal-style. 5,200 iterated SHA-512 rounds per side over both
  identity keys and the account number; 60 digits, constant-time comparison.
* `Debug` never prints secrets or account numbers.

### `sealed_sender`
See the module docs for the full construction. Summary:
`header = v ‖ e_pub ‖ ML-KEM ct`. Layer 1 key = HKDF(X25519(e,r) ‖ ss_KEM). It encrypts
the sender's identity. Layer 2 key = HKDF(salt = layer-1 chain key,
X25519(s,r)). It encrypts the content, padded to 2,048 bytes (ISO 7816-4). Both
layers use ChaCha20-Poly1305 with keys that are only ever used once.

## 4. Dependencies (all from crates.io, pinned in Cargo.lock)
`ed25519-dalek 2`, `x25519-dalek 2`, `libcrux-ml-kem 0.0.12` (Cryspen, FIPS 203,
formally verified with hax/F\* for correctness, panic freedom and secret-independent
timing; also used by Signal), `chacha20poly1305 0.10`, `hkdf 0.12`, `sha2 0.10`,
`subtle`, `zeroize`, `rand_core` (OsRng).

libcrux is pinned exactly (`=0.0.12`) because it is pre-1.0. Upgrades must be reviewed.
It was cross-checked against RustCrypto `ml-kem` on 200 random seeds: identical keys
and shared secrets, so existing account exports stay valid.
