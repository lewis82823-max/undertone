# undertone-server

RAM-only mailbox relay. It stores fixed-size Sealed Sender envelopes in memory
until they are picked up, then wipes them at once. No disk, no logs, no IP
addresses, no timestamps.

## What the code guarantees (tested)

| Property | How | Test |
|---|---|---|
| Prints nothing | no logging crates or print macros; silent panic hook; exit codes only | `ram_only::prints_nothing_...` (stdout/stderr empty after a hostile workload) |
| Writes nothing to disk | no file APIs in the source; memory locked (`mlockall`), core dumps off | source scan; `/proc/<pid>/io` `write_bytes` = 0; no open files; `VmLck` > 0 |
| Keeps no IPs | localhost-only listener (refuses others); `accept` address dropped; handler only gets a byte stream | source scan (`peer_addr`, …); `refuses_to_listen_on_a_public_interface` |
| Keeps no timestamps | nothing stored has a time; clock read once, for the FETCH window check | source scan (exactly one `SystemTime::now`) |
| Erases on pickup | one zeroizing heap buffer per envelope; wiped right after its DELIVER cell is written | `envelopes_are_erased_from_process_memory_on_pickup` (reads `/proc/<pid>/mem`: 1 copy before, 0 after) |

Envelopes are held until delivered, bounded by per-mailbox (1,024), total (200,000)
and account (1,000,000) caps. On a small server, lower the total with `--max-waiting`
(memory is locked, so it must fit in RAM): e.g. `--max-waiting 20000` (≈ 65 MB)
on a 1 GB machine. There is no time-based expiry, because that would need
stored times. A restart erases everything, so restart the server regularly (e.g.
weekly) as the effective expiry.

**Trade-off:** an envelope is wiped as soon as its cell is written to the
connection. If the connection dies after that write but before the phone reads it,
that message is lost. That is the price of erasing on pickup.

## Prekey directory

So people can be added by account number alone, the relay also keeps a directory
of **public** prekeys, in RAM like everything else:

| | |
|---|---|
| Publishing | The phone sends signed UPLOAD cells: its Sealed Sender key, signed prekey, last-resort ML-KEM key, and batches of one-time X25519 / ML-KEM keys. Every UPLOAD is signed by the account's identity key (registered first), with an hour window; forged or stale uploads are dropped silently. With every mailbox fetch the phone sends a signed STATUS and tops up when fewer than 20 X25519 / 4 ML-KEM one-time keys are left. |
| Looking up | GET_BUNDLE (anyone may ask) gets exactly one BUNDLE cell back, found or not, always 3,486 bytes. Each one-time key is handed to exactly one requester and then forgotten; when they run out, the last-resort ML-KEM key is used and the X25519 one-time key is left out. |
| Caps | 64 one-time X25519 and 10 one-time ML-KEM keys per account, 100,000 accounts with an entry (≈2.1 GB at the caps). |
| After a restart | The directory is empty; each phone sees `has_entry = false` on its next fetch and publishes again. |

**Trust:** the relay can't forge signatures, but it *can* answer a lookup with an
entirely different identity it made up (a man in the middle). Phones therefore add
directory contacts as **unverified** until the safety numbers are compared in
person. The same goes for someone new who writes first.

**Known limits:**
* Lookups aren't rate-limited, so anyone can drain an account's one-time keys
  (after that, sessions fall back to the last-resort key, which still works but
  gives up the extra forward secrecy of the one-time keys).
* Anyone can ask whether an account number exists. Numbers are 16 random digits,
  so guessing them is impractical, but a known number is a reachable number.

Tests: `store::directory_hands_out_each_one_time_key_once_then_last_resort`,
`conn::directory_publish_status_and_lookup` (forged/stale uploads, forged STATUS,
one-time keys handed out once, same-size not-found) and
`tests/directory.rs` (the real binary and the real transport on two "phones":
Bob publishes on his own, Alice finds him by number, starts a PQXDH session from
the relay's bundle, and Bob reads her first message).

## Relay owner

Start the relay with `--owner <owner key>` (the 144-character key the app shows
under the speedometer menu → *Relay owner…*). That account, and only that one,
gets an **Owner** screen in the app with:

* the relay's **totals**: accounts, messages waiting, accounts with published
  keys, and whether memory is locked;
* **Erase all waiting messages**: wipes every message not yet picked up, for
  everyone. Accounts and keys stay, so nothing else breaks.

Requests are signed by the owner's identity key, must be within an hour of the
relay's clock, and each one can be used only once (replays are refused).
Anyone else gets the same-size empty reply, so they can't tell an owner exists.
There is deliberately nothing per-account: the relay has no idea who sent what
or who talks to whom, so no owner control can reveal it.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | stopped by SIGTERM / SIGINT |
| 2 | bad arguments, or a non-loopback `--listen` address |
| 3 | couldn't bind |
| 4 | couldn't lock memory (give it `CAP_IPC_LOCK`, or pass `--allow-swap` **only** on a swapless host) |
| 5 | couldn't disable core dumps / ptrace access |
| 6 | runtime failure |

## Deployment (the parts the binary can't enforce)

1. **Diskless host.** Boot from a read-only image (PXE / initramfs) with no disks
   attached and swap off. Then the OS has nowhere to write either.
2. **Tor onion service** in front, with its state in tmpfs and its logs discarded:
   ```
   DataDirectory /run/tor
   HiddenServiceDir /run/tor/undertone
   HiddenServicePort 443 127.0.0.1:7443
   AvoidDiskWrites 1
   SafeLogging 1
   Log err file /dev/null
   ```
   The onion key lives in `/run/tor` (RAM) and is lost on reboot unless you load it
   from offline storage at boot. Clients need a stable onion address, so do that
   deliberately.
3. Run as an unprivileged user with only `CAP_IPC_LOCK`:
   ```
   undertone-server --listen 127.0.0.1:7443
   ```
4. Journald / syslog: the binary writes nothing to them. Keep the host's own logs in
   RAM (`Storage=volatile`) or off.

## Not done yet

* Anonymous rate limiting (Privacy-Pass-style tokens): today anyone who knows an
  account number can fill that mailbox up to its cap, or drain its one-time keys.
* Hosting the onion service inside the binary with Arti (needs Arti's onion-service
  key manager, so that the key isn't on disk).
