# Patched sysinfo 0.38.4

Unmodified crates.io sysinfo 0.38.4 except `src/unix/apple/process.rs`:
`ProcessInner::open_files` returns `None` on `target_os = "ios"`, because the
`libc` crate doesn't provide `proc_pidinfo` / `PROC_PIDLISTFDS` / `proc_fdinfo` for
iOS and the crate failed to compile for `aarch64-apple-ios`. sysinfo 0.39 removed
that code; Arti 0.48 (tor-memquota) still requires `^0.38.4` and only reads total
memory. Remove this copy once Arti moves to sysinfo ≥ 0.39.

Verify: `diff -r` against `~/.cargo/registry/src/*/sysinfo-0.38.4` shows only that
change (plus removed tests/benches/examples and this file).
