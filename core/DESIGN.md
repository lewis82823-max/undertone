# Undertone messenger: threat model and architecture

Status: **draft v0.5**. Accounts, Sealed Sender, prekeys, PQXDH, the
post-quantum triple ratchet and encrypted storage are implemented in `src/`;
the Tor transport is in `../transport/`. Everything else is design only and is marked *planned*.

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
| Server reads messages | E2EE, keys only on devices | Sealed Sender + PQXDH + Double Ratchet (done) |
| Server learns the sender | Sealed Sender: sender identity encrypted to recipient | `sealed_sender.rs` |
| Server learns the message size | Fixed 3,273-byte envelope inside fixed 3,486-byte cells (7 Tor relay payloads) | `sealed_sender.rs`, `transport/src/cell.rs` |
| Server tells real messages from cover | One Poisson schedule, real replaces cover, one-tick hold, genuine-envelope cover to real contacts | `transport/src/shaper.rs` |
| Harvest now, decrypt later | Hybrid X25519 + ML-KEM-768 in Sealed Sender; PQXDH with ML-KEM-1024; ML-KEM-768 ratchet about every round trip | `sealed_sender.rs`, `pqxdh.rs`, `ratchet.rs` |
| Device compromise + quantum computer | PQ ratchet heals the session at the first KEM step made after the theft (tested with a simulated quantum attacker) | `ratchet.rs` |
| MITM at first contact | 60-digit safety numbers compared out of band; QR scanning | `account.rs` |
| Malformed-input / oracle attacks | One opaque `Decrypt` error; constant-time unpadding; low-order-point and FIPS 203 key checks | `sealed_sender.rs` |
| IP address leaks | Arti only, to one validated v3 onion; manual bootstrap; nothing is sent while Tor is down; no clearnet code (source scan) | `transport/src/tor.rs`, `network.rs` |
| Server logs and disk forensics | RAM-only boot image, no swap, no persistent volumes, no logging | server (planned) |
| Device seizure | SQLCipher keyed by Argon2id **and** a hardware-keystore secret; secure delete; crypto-erasing compaction; secrets zeroed in memory | `storage/` |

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
 │  │ prekeys        signed X25519 + ML-KEM-1024 prekeys, bundles, store       [DONE]      │ │
 │  │ pqxdh          session setup: X25519 x4 + ML-KEM-1024, transcript-bound  [DONE]      │ │
 │  │ ratchet        Double Ratchet + ML-KEM-768 PQ ratchet, atomic decrypt    [DONE]      │ │
 │  │ session        PQXDH + ratchet, fits one envelope, persistable           [DONE]      │ │
 │  │ storage        SQLCipher; key = HKDF(Argon2id(pass) ‖ hw-wrapped secret) [DONE]      │ │
 │  │ transport      Arti onion-only, 3,486-B cells, Poisson cover traffic     [DONE]      │ │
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
2. Alice fetches Bob's prekey bundle and Sealed Sender key from the directory.
   `Session::initiate` and `VerifiedRecipient::new` check every signature against the
   identity she verified in step 1. A bundle for anyone else is refused.
3. Alice encrypts with `Session::encrypt` (PQXDH header + Double Ratchet), then wraps
   the result with `sealed_sender::seal`.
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

### `prekeys`
* Signed prekey (X25519), one-time prekeys (X25519, unsigned as in Signal), one-time
  and last-resort ML-KEM-1024 prekeys. Each signature covers the account, the key id
  and (for KEM keys) the one-time/last-resort flag, so the server can't relabel them.
* `PreKeyStore` trait plus a complete in-memory implementation, with a bounded
  replay cache tied to the signed prekey's lifetime.

### `pqxdh`
Signal's PQXDH (`CURVE25519 / SHA-512 / ML-KEM-1024`), with one hardening: the HKDF
salt is a SHA-512 hash of the entire public transcript (both identities, every
prekey and id, the ephemeral key and the KEM ciphertext). That rules out the
key-substitution / re-encapsulation issues found in early PQXDH revisions, without
assuming ML-KEM is binding. All DH outputs must be contributory.

### `ratchet` (Double Ratchet + post-quantum KEM ratchet)
Signal's Double Ratchet: HKDF-SHA-256 root KDF, HMAC-SHA-256 chain KDF,
ChaCha20-Poly1305 per message, header bound as associated data with the PQXDH
transcript. Decryption is **transactional**: forged, replayed or corrupted messages
can't change the session. Skipping is capped (1,000 per chain, 2,000 stored).

**PQ ratchet (PQ3-style, ML-KEM-768).** A sending chain that doesn't carry a
ciphertext advertises a fresh ML-KEM-768 public key in every message header. At the
peer's next DH step it encapsulates to it, mixes the shared secret (plus a hash
binding the key id and ciphertext) into its new sending chain's root KDF, and sends
the ciphertext in every message of that chain. The first party mixes the same secret
into its receiving chain and wipes the KEM secret. The two directions alternate, so
there's a fresh PQ secret about every round trip. That is as often as the envelope
allows, since a key and a ciphertext don't fit together. SPQR's chunking/erasure codes were
not needed: envelopes are fixed-size, so a whole key costs plaintext room, not bandwidth.

**Tested with a simulated quantum attacker:** it steals Alice's full state, then is
handed every X25519 secret Alice makes afterwards, but not her new ML-KEM secrets.
Classical-only control: the attacker reads all 12 following round trips. With the PQ
ratchet: it reads only the first (whose KEM key it stole), then nothing, every run.

**Keys in memory:** all ratchet secrets are heap `SecretBox`es. While a KEM key waits
for the reply, only its 64-byte seed is kept; the 2,400-byte private key is
expanded for decapsulation only and wiped. A test checks the seed is zeroed after use, and
the storage test checks old KEM seeds don't linger in the database file.

Plaintext per envelope: 1,988 bytes normally, 896 with a KEM ciphertext, 800 with a
KEM public key, 374 while the PQXDH header is attached. `Session::max_plaintext()`
gives the exact value for the next message.

### `session`
* `0x01 ‖ PreKeyHeader ‖ ratchet msg` until the first reply, then `0x02 ‖ ratchet msg`.
* Always fits in one 2,047-byte Sealed Sender payload; a test sends at the exact
  maximum for every message kind (prekey, plain, KEM key, KEM ciphertext).
* `accept` deletes one-time keys and records the replay fingerprint **only after**
  the first message decrypts, so forged first messages can't use up Bob's keys.
* Repeated first messages (Alice sends several before Bob replies) route to the
  same session; a replayed one is refused even when only last-resort keys were used.
* `to_bytes` / `from_bytes` for the SQLCipher store (next module).

### `secret`
`SecretBox<N>`: heap buffer wiped on drop, so moves don't leave stale copies.
`scrub_stack()` overwrites the stack region libcrux used after it handled secrets
by value. This is best effort; safe Rust can't reach copies that a library makes
inside its own frames.

### `storage`
* **Key:** `db_key = HKDF-SHA-256(Argon2id(NFKC(pass), salt, 64 MiB/t=3/p=4) ‖ device_secret)`.
  The device secret is random and stored only wrapped by a non-exportable hardware key
  (Android StrongBox/TEE AES-GCM, or Secure Enclave ECIES). The platform requirements
  are in `storage/keystore.rs`. SQLCipher 4 is used with that raw key.
* **Both factors are required, proven by tests:** wrong passphrase on the right
  device, the right passphrase with the files copied to another device, an attacker
  re-creating the key alias elsewhere, and a destroyed hardware key all fail with
  the same `Error::Unlock`. The passphrase is checked before the hardware, so neither
  the error nor the timing reveals which factor was wrong.
* **Secure deletion, proven by tests:** a test-only decryptor reads every page of the
  file, free pages included. Deleted messages (in-page and overflow), deleted
  conversations, expired disappearing messages and old ratchet state are absent.
  Each test has a control run with `secure_delete` off that *does* find the
  leftovers, so the tests can't pass trivially. Settings: `secure_delete=ON`,
  `journal_mode=DELETE` (no WAL), `temp_store=MEMORY`, `cipher_memory_security=ON`,
  SQLCipher logging off. The store refuses to run if it finds plain SQLite.
* **Crypto-erasure:** `secure_compact()` copies the live data into a new file under
  a new hardware key and device secret, then destroys the old hardware key. A
  test keeps a full copy of the old files (standing in for flash remnants or
  backups) and shows it can't be opened afterwards, even with the right passphrase
  on the right device. `change_passphrase()` does the same with a new Argon2id salt.
* **Crash safety:** rotation is journaled in the key file (pending / retired).
  Tests crash at each of the three steps; the store reopens with all data and
  exactly one hardware key. Cleanup runs only after a successful unlock, so a
  tampered key file can't make the app destroy keys.
* **Keys in memory:** every key is a `SecretKey` (one heap buffer, wiped on drop;
  moves don't leave stale copies on the stack). The stretched passphrase is cached
  only in the foreground. `on_background()` wipes it at once (the database stays
  open for incoming messages), and compaction then needs the passphrase again.
  `lock()` wipes it and closes the database, so SQLCipher wipes the database key.
  `change_passphrase` always requires the current passphrase.
* **Atomic first messages:** `receive_first_message` consumes one-time prekeys and
  saves the new session in one SQL transaction.
* **Limits:**
  * Flash and copy-on-write filesystems can keep old *encrypted* blocks after any
    overwrite. Only compaction (destroying the key) truly removes them. The app
    should compact after user deletions and periodically.
  * Unlocked data is protected only by the OS while the app runs.
  * The hardware binding is only as strong as the platform implementation
    (the software keystore is test-only and behind a feature flag).

### `transport` (separate crate, `../transport`)
* **Tor only.** Arti 0.48: onion-service client, rustls with ring, vanguards,
  channel padding `reduced` (mobile), memory quota 48 MiB / 32 MiB low water,
  no preemptive exit circuits, manual bootstrap, soft dormant mode in the background.
  The only network implementation connects to one v3 `.onion` (checksum
  verified). A unit test scans the source for socket/DNS/HTTP APIs.
* **Cells.** Every packet in both directions is exactly 3,486 bytes. FETCH always
  returns 4 cells, and ACK is always sent.
* **Cover traffic.**
  * One absolute Poisson schedule; a real message takes a tick's place.
  * Cover is a genuine Sealed Sender envelope to a real contact, with a marker
    inside the encryption.
  * Cover destinations follow the real ones; cover is built off the send path.
  * Every tick uses exactly one pool cell.
  * A **one-tick hold** stops the inspection paradox: a message queued at a random
    time would otherwise go on a tick that follows a length-biased (about twice as
    long) gap.
* **Profiles.** `FOREGROUND` (tick every 4 s, about 7 MB/h with Tor framing)
  and `LOW_DATA` (15 s, about 2 MB/h). In the background (iOS) nothing is sent.
  `Transport::stats().starved` must stay 0: a device that can't build cover as
  fast as its profile needs must use a slower profile.
* **Tests.**
  * *zero_clearnet* (real Arti, every TCP connect recorded and refused): zero
    attempts before bootstrap. With Tor unreachable, every attempt goes to a relay
    in Arti's built-in directory list, and queued messages never leave.
  * *server_view* (client 127.0.0.2, a relay standing in for Tor at 127.0.0.3,
    and a recording server): the server never sees the client IP (peer or payload,
    several encodings, hostname, interface IPs) or the sender identity. Five
    distinguishers (timing before/after, destination, byte distribution, version
    byte) can't separate real from cover. Controls prove each distinguisher catches
    a deliberately broken client.
* **Limits.**
  * The loopback relay stands in for Tor; the live Tor network was unreachable
    from the build sandbox.
  * The timing tests run in an optimized test build (debug crypto was too slow
    for 4 ms ticks).
  * Repeated runs pass. In the last few, gap-before p-values sat lower than ideal
    (0.007–0.39). This is within the test's threshold but worth a longer
    measurement campaign before release.

## 4. Dependencies (all from crates.io, pinned in Cargo.lock)
`ed25519-dalek 2`, `x25519-dalek 2`, `libcrux-ml-kem 0.0.12` (Cryspen, FIPS 203,
formally verified with hax/F\* for correctness, panic freedom and secret-independent
timing; also used by Signal), `chacha20poly1305 0.10`, `hkdf 0.12`, `hmac 0.12`, `sha2 0.10`,
`subtle`, `zeroize`, `rand_core` (OsRng), `rusqlite 0.43` with bundled SQLCipher +
vendored OpenSSL, `argon2 0.6`, `unicode-normalization`.

Minimum Rust is 1.87 so the patched `ctutils` (RUSTSEC-2026-0385, a timing issue in
0.4.2, pulled in by `argon2`) is used.

libcrux is pinned exactly (`=0.0.12`) because it is pre-1.0. Upgrades must be reviewed.
It was cross-checked against RustCrypto `ml-kem` on 200 random seeds: identical keys
and shared secrets, so existing account exports stay valid.

`cargo audit`: no vulnerabilities. One informational notice, RUSTSEC-2026-0173
(`proc-macro-error2` unmaintained), comes from `hax-lib-macros`, the compile-time
macros libcrux uses for its verification annotations. It is a build-time
proc-macro and none of its code ends up in the binary. Re-check when libcrux updates.

## 5. Planned modules (in order)
Done since: **server** (`../server`, RAM-only relay, black-box tested) and **iOS**
(`../ios`: UniFFI bridge, Secure Enclave keystore via ECIES, SwiftUI app).

1. **Prekey directory** on the relay (contacts use invite codes until then) and
   anonymous rate-limit tokens.
2. **Android**: Kotlin app over the same bridge, with a StrongBox `HardwareKeystore`.

### Reviewed advisories
`cargo audit` passes in both crates. Each ignored advisory is listed with its reason in
`core/.cargo/audit.toml` and `transport/.cargo/audit.toml`. The main one is
RUSTSEC-2026-0459 (SQLite: a crafted `-wal` file can leak memory). Upgrading
doesn't fix it for SQLCipher builds, so the store mitigates it directly: it never
uses WAL and deletes any `-wal`/`-shm` before opening (tested).
