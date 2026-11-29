# Undertone for iPhone

SwiftUI app over the Rust engine (`../core`, `../transport`), bridged with UniFFI.
Keys live in Rust and the iPhone's Secure Enclave. Swift only draws the screens.

## Build (one command)

On a Mac with Xcode 15+, [rustup](https://rustup.rs) and `brew install xcodegen`:

```sh
cd ios
export DEVELOPMENT_TEAM=XXXXXXXXXX                 # Xcode → Settings → Accounts → your team id
export UNDERTONE_RELAY_ONION=<56 characters>.onion  # your relay (../server)
./build-ios.sh
open Undertone.xcodeproj                           # pick your iPhone, press Run
```

`build-ios.sh`:
1. compiles the Rust engine for `aarch64-apple-ios` (release, LTO);
2. generates the Swift bindings with UniFFI;
3. packages `Generated/UndertoneFFI.xcframework`;
4. generates `Undertone.xcodeproj` from `project.yml`.

**Sideloading:** `./export-ipa.sh` archives and exports `build/ipa/Undertone.ipa`
(method *development*). Install it with Xcode's Devices window, Apple Configurator or
`xcrun devicectl device install app --device <id> build/ipa/Undertone.ipa`. With a
free Apple ID, the app stops launching after 7 days until you install it again.

**No Mac? Build in GitHub Actions.** `.github/workflows/build-ios.yml` builds an
**unsigned** `Undertone.ipa` on a macOS runner (Rust for `aarch64-apple-ios`,
XcodeGen, the XCFramework, then `xcodebuild archive` with `CODE_SIGNING_ALLOWED=NO`)
and uploads it as the `Undertone-ipa` artifact. From your phone: Actions → *Build iOS
(unsigned .ipa)* → *Run workflow*, optionally with your relay's `.onion` address (or
set the `UNDERTONE_RELAY_ONION` repository variable). Download the artifact (GitHub
wraps it in a .zip), then sign and install it with Sideloadly or AltStore: iOS won't
install an unsigned app. The run summary shows the .ipa's SHA-256. The relay address
ends up in the app's Info.plist, so anyone who can download the artifact can read it.

**Run on a real iPhone.** The Simulator has no Secure Enclave, and the app refuses to
run without one instead of falling back to software keys.

## How it's put together

| Layer | Where | Job |
|---|---|---|
| Rust engine | `ffi/src/engine.rs` | account, encrypted store, sessions, Tor, invite codes |
| Secure Enclave | `App/SecureEnclaveKeystore.swift`, `ffi/src/enclave.rs` | hardware binding of the database key |
| UI | `App/*.swift` | the screens from `design/undertone-screens.html` |
| Privacy | `App/Privacy.swift`, `App/AppModel.swift` | shield, clipboard, keyboard, lifecycle |

### Secure Enclave binding
A P-256 key is created with `kSecAttrTokenIDSecureEnclave`, non-exportable,
`kSecAttrAccessibleWhenUnlockedThisDeviceOnly` (never backed up or synced), usable only
for `.privateKeyUsage`. The database's 32-byte device secret is wrapped **in Rust** to
that key's public half (ECIES: P-256 ECDH, HKDF-SHA-256, AES-256-GCM). Unwrapping is
the only step that needs the hardware: Swift asks the Enclave for one ECDH result.
**The device secret never exists in Swift memory.** Without this phone's Secure
Enclave, the database can't be opened even with the passphrase (tested against a
software stand-in in `ffi/src/enclave.rs` and `ffi/src/engine/tests.rs`).

### What crosses the Rust ↔ Swift boundary
* **Never:** identity keys, ratchet keys, the database key, the device secret.
* **Swift → Rust secrets** (passphrase, message text, ECDH result): passed as bytes
  that Rust owns and wipes after use. Swift keeps its copy in `SecureBytes`, which wipes
  itself with `memset_s`.
* **Can't be wiped (iOS limits):**
  * `SecureField`/`TextField` text lives in Swift `String`s, which are immutable. The
    app clears them right after use.
  * Decrypted messages must become `String`s to be displayed.
  * The Security framework's ECDH result is a `CFData` it allocates.

  Locking (`lock()`) and disappearing messages limit how long these live.

### Privacy protections
| | What the app does |
|---|---|
| App switcher | A solid shield covers the screen whenever the scene isn't `.active`, so iOS's snapshot never shows a chat. Also shown while the screen is recorded or mirrored (`UIScreen.isCaptured`). |
| Background | `engine.onBackground()`: the cached passphrase key is wiped and nothing is sent. |
| Lock | `engine.lock()` when the device locks (`protectedDataWillBecomeUnavailable`), after 5 minutes idle, or when returning after more than 60 s in the background. It stops Tor, closes the database (SQLCipher wipes the key) and drops every key. |
| Clipboard | Account numbers and invite codes are copied with `UIPasteboard` `.expirationDate` = 60 s and `.localOnly` (no Universal Clipboard). |
| Keyboard | Third-party keyboards are refused app-wide. Sensitive fields have no autocorrect (so nothing goes into the keyboard's learned words), autofill, inline predictions or spell-check. |
| Screenshots | iOS doesn't let apps block them. The app shows an alert after one is taken. |
| Files | Data lives in Application Support with `FileProtectionType.complete` (unreadable while the device is locked) and is excluded from backups. File sharing is off. |
| Speed | Chats → speedometer menu: **Fast** (messages in ~3–7 s, ~29 MB/hour while open), **Normal** (~10–30 s, ~7 MB/hour) or **Low data** (~30–90 s, ~2 MB/hour). Only the rate of the constant decoy traffic changes, so privacy is the same in all three. The setting changes only when you change it, never by itself. |
| Owner | If your relay runs with `--owner <your key>`, a crown button appears in Chats: a live security check of this iPhone (database encryption on disk, no journal files, Secure Enclave key, file protection, backups, passcode, notifications, Tor, cover traffic, verified contacts) plus the relay's totals and an *Erase all waiting messages* control. Totals only: nothing about any particular person. |
| Settings | ⚙︎ in Chats: your account number (copy, 60 s clipboard), message speed, **Let new people message me** (off: only people you added can reach you; others' first messages are dropped without a trace), a default disappearing timer for new chats, auto-lock after 1 / 5 / 15 / 60 min, **Shred deleted data** (re-encrypt under a new Secure Enclave key, destroy the old one), relay owner setup, and **Erase everything on this iPhone** (destroys the Secure Enclave keys, so nothing left on flash can be decrypted). |
| Chats | Rename (name stays on this phone) and delete a chat from the ⋯ menu in a conversation. |
| Notifications | None. Nothing about messages ever reaches Apple's push service. Messages are fetched only while the app is open. |

## Status: read before relying on it
* **Rust bridge: compiled and tested** on Linux. 9 tests in `ffi/` pass:
  * two phones exchanging invite codes and messages both ways, including a
    simultaneous start;
  * cover traffic, strangers and tampered envelopes dropped silently;
  * lock/unlock; wrong passphrase and wrong Secure Enclave refused;
  * invite validation, disappearing messages, size limits;
  * adding a contact from the relay's directory, a stranger's first message
    creating an unverified contact, their key looked up before replying, one-time
    keys deleted once used;
  * ECIES wrap/unwrap against a software Enclave stand-in.
* **Swift bindings: generated and checked.** `uniffi-bindgen` (the same command
  `build-ios.sh` runs) generated the Swift API from the compiled library. Every engine
  call in `App/` was checked against it: names, argument labels and types, error cases,
  record fields, the `Engine(dataDir:keys:)` constructor and the `undertone_ffiFFI`
  module name. The `Sendable` requirements of the generated protocols are met.
* **Swift app: compiles.** GitHub Actions (`macos-latest`, Xcode 16) cross-compiles the
  Rust engine for `aarch64-apple-ios` (OpenSSL, SQLCipher and ring included), generates
  the bindings, and archives the app with no Swift errors or warnings, producing an
  unsigned `Undertone.ipa`. **Not yet run on an iPhone:** the Secure Enclave, Tor
  bootstrap and the UI have only been tested through the Rust bridge, not on a device.
* Contacts are added **by account number** (keys from the relay's prekey
  directory, over Tor) or by exchanging invite codes. Either way they start
  unverified: compare safety numbers in person. Someone new who writes first shows up
  as "New contact ·1234", unverified; you can reply once their key has been looked up.
* iOS gives apps no background networking without push, so messages arrive only while
  Undertone is open.
