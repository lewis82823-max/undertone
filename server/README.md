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
and account (1,000,000) caps. There is no time-based expiry, because that would need
stored times. A restart erases everything, so restart the server regularly (e.g.
weekly) as the effective expiry.

**Trade-off:** an envelope is wiped as soon as its cell is written to the
connection. If the connection dies after that write but before the phone reads it,
that message is lost. That is the price of erasing on pickup.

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

* Prekey directory (contacts currently exchange invite codes out of band).
* Anonymous rate limiting (Privacy-Pass-style tokens): today anyone who knows an
  account number can fill that mailbox up to its cap.
* Hosting the onion service inside the binary with Arti (needs Arti's onion-service
  key manager, so that the key isn't on disk).
