//! # undertone_transport
//!
//! Tor-only networking for Undertone.
//!
//! * [`tor`]: Arti, configured onion-only and for mobile limits.
//! * [`network`]: the single network boundary, plus strict onion-address checks.
//! * [`cell`]: every packet is exactly 3,486 bytes (seven Tor relay payloads).
//! * [`shaper`]: one Poisson send schedule; real messages replace cover traffic;
//!   cover is made of genuine envelopes to real contacts.
//! * [`driver`]: the send and fetch loops.
//! * [`directory`]: publishing our prekeys to the relay and looking up others'.
//!
//! **No clearnet, ever.** The crate has no socket, DNS or HTTP code (a test scans
//! the source to keep it that way). The only network implementation is Arti
//! pointed at a validated v3 onion address, with manual bootstrap. When Tor isn't
//! ready, nothing is sent.
#![forbid(unsafe_code)]

pub mod cell;
pub mod directory;
pub mod driver;
pub mod network;
pub mod shaper;
pub mod supervisor;
#[cfg(feature = "tor")]
pub mod tor;

use thiserror::Error;

/// Transport errors. No variant carries addresses or payload details.
#[derive(Debug, Error)]
#[non_exhaustive]
pub enum TransportError {
    /// Tor is not connected (or the stream failed). Nothing was sent.
    #[error("not connected to Tor; nothing was sent")]
    NotConnected,
    /// The destination is not a valid v3 onion address.
    #[error("destination is not a valid v3 .onion address")]
    NotOnion,
    /// Too many real messages are waiting for Tor.
    #[error("send queue full")]
    QueueFull,
    /// A cell or envelope was malformed.
    #[error("malformed cell")]
    Malformed,
    /// The Tor configuration was rejected.
    #[error("invalid Tor configuration")]
    TorConfig,
    /// A cryptographic operation from the core failed.
    #[error("crypto: {0}")]
    Crypto(undertone_core::Error),
}

#[cfg(test)]
mod tests {
    /// Library source, up to each file's test module.
    const SOURCES: &[(&str, &str)] = &[
        ("lib.rs", include_str!("lib.rs")),
        ("cell.rs", include_str!("cell.rs")),
        ("directory.rs", include_str!("directory.rs")),
        ("supervisor.rs", include_str!("supervisor.rs")),
        ("driver.rs", include_str!("driver.rs")),
        ("network.rs", include_str!("network.rs")),
        ("shaper.rs", include_str!("shaper.rs")),
        ("tor.rs", include_str!("tor.rs")),
    ];

    /// Fails if anyone adds a way to reach the network that isn't Arti.
    #[test]
    fn no_clearnet_apis_in_library_source() {
        let forbidden = [
            "TcpStream", "TcpListener", "UdpSocket", "ToSocketAddrs", "to_socket_addrs", "lookup_host",
            "std::net", "tokio::net", "http://", "https://", "reqwest", "hyper", "ureq", "curl",
            "DangerouslyIntoTorAddr", "dangerously_", "outbound_proxy", "IpAddr", "SocketAddr",
        ];
        let mut found = Vec::new();
        for (name, src) in SOURCES {
            let lib_part = src.split("#[cfg(test)]").next().unwrap_or(src);
            for word in forbidden {
                if lib_part.contains(word) {
                    found.push(format!("{name}: {word}"));
                }
            }
        }
        assert!(found.is_empty(), "clearnet-capable APIs in library code: {found:?}");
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
        assert_eq!(on_disk, scanned, "a new source file must be added to the clearnet scan");
    }
}
