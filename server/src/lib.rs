//! # undertone_server
//!
//! RAM-only mailbox relay for Undertone.
//!
//! * **No disk.** The crate contains no file-system calls (a test scans the
//!   source). Memory is locked against swap, and core dumps are off.
//! * **No logs.** No logging crate, no print macros, and a silent panic hook. The
//!   binary reports failures only through its exit code.
//! * **No IPs.** Listens on localhost behind a Tor onion service, so clients'
//!   addresses never reach it. The address `accept` returns is dropped at once,
//!   and the connection handler is given only a byte stream.
//! * **No timestamps.** Nothing stored has a time. The FETCH window check reads
//!   the clock and keeps nothing.
//! * **Erase on pickup.** Each envelope lives in one zeroizing heap buffer, and
//!   it is wiped the moment its DELIVER cell has been written.
#![forbid(unsafe_code)]

pub mod conn;
pub mod hardening;
pub mod store;

#[cfg(test)]
mod tests {
    const SOURCES: &[(&str, &str)] = &[
        ("lib.rs", include_str!("lib.rs")),
        ("conn.rs", include_str!("conn.rs")),
        ("store.rs", include_str!("store.rs")),
        ("hardening.rs", include_str!("hardening.rs")),
        ("main.rs", include_str!("main.rs")),
    ];

    fn code(src: &str) -> &str {
        src.split("#[cfg(test)]").next().unwrap_or(src)
    }

    /// No file I/O, no logging, no peer addresses, no stored times, anywhere in
    /// the server's code.
    #[test]
    fn no_disk_no_logs_no_addresses_no_timestamps_in_source() {
        let forbidden = [
            "std::fs", "File::", "OpenOptions", "create_dir", "remove_file", "tempfile",
            "println!", "eprintln!", "print!(", "eprint!(", "dbg!", "log::", "tracing", "syslog", "env_logger",
            "stdout", "stderr", "peer_addr", "local_addr", "Instant", "chrono", "Utc", "Local::",
        ];
        let mut found = Vec::new();
        for (name, src) in SOURCES {
            for w in forbidden {
                if code(src).contains(w) {
                    found.push(format!("{name}: {w}"));
                }
            }
        }
        assert!(found.is_empty(), "forbidden APIs in server code: {found:?}");
        // The clock is read in exactly one place (the FETCH window) and never stored.
        let clock_uses: usize = SOURCES.iter().map(|(_, s)| code(s).matches("SystemTime::now").count()).sum();
        assert_eq!(clock_uses, 1, "the clock may be read only by current_window()");
    }

    #[test]
    fn every_source_file_is_scanned() {
        let mut on_disk: Vec<String> = std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src"))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| n.ends_with(".rs"))
            .collect();
        on_disk.sort();
        let mut scanned: Vec<String> = SOURCES.iter().map(|(n, _)| (*n).to_string()).collect();
        scanned.sort();
        assert_eq!(on_disk, scanned);
    }
}
