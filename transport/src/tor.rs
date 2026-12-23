//! Arti (Tor in Rust), configured for an onion-only, mobile-friendly client.
//!
//! **Onion only, no clearnet.** [`TorNetwork`] connects to exactly one validated v3
//! onion address. Arti is created with [`BootstrapBehavior::Manual`], so it makes no
//! network activity until [`TorNetwork::bootstrap`] is called, and every connection
//! attempt before that fails inside Arti too. [`TorNetwork::open`] refuses
//! before calling Arti when bootstrap isn't complete. No exit circuits are ever
//! requested (no preemptive exit ports), and Arti never does DNS locally.
//!
//! **Mobile settings** ([`MobileTorConfig`]):
//! * channel padding `reduced` (Tor's own setting for mobile clients);
//! * memory quota: Arti reclaims queued data above `memory_max` (default 48 MiB,
//!   low-water 32 MiB). This is well inside what iOS allows a foreground app.
//!   (The 50 MB limit applies to Network Extensions, which we don't use.)
//! * no preemptive exit circuits, so no idle circuit-building in the background;
//! * vanguards (lite) against guard discovery, as recommended for onion clients;
//! * [`TorNetwork::suspend`] puts Arti in soft dormant mode when the app goes to
//!   the background. iOS suspends sockets anyway. Resuming reuses the cached
//!   directory, so a background refresh task can fetch within its ~30 s budget.
//! * state and cache directories must be in the app container with file
//!   protection `completeUntilFirstUserAuthentication` (iOS) / app-private storage
//!   (Android), excluded from backups.

use std::path::PathBuf;
use std::sync::Arc;

use arti_client::config::TorClientConfigBuilder;
use arti_client::{BootstrapBehavior, DormantMode, TorClient, TorClientConfig};
use async_trait::async_trait;
use tor_config::PaddingLevel;
use tor_rtcompat::{PreferredRuntime, Runtime};

use crate::TransportError;
use crate::network::{AnonymousNetwork, OnionAddress, Purpose, ServerStream};

/// Arti settings for phones.
#[derive(Clone, Debug)]
pub struct MobileTorConfig {
    /// Where Arti keeps guard state (small, persistent).
    pub state_dir: PathBuf,
    /// Where Arti caches the directory (a few MB, can be rebuilt).
    pub cache_dir: PathBuf,
    /// Memory quota for queued Tor data; reclamation starts above this.
    pub memory_max: usize,
    /// Reclamation stops below this.
    pub memory_low_water: usize,
}

impl MobileTorConfig {
    /// Defaults for a phone: 48 MiB quota, 32 MiB low water.
    pub fn new(state_dir: PathBuf, cache_dir: PathBuf) -> Self {
        Self { state_dir, cache_dir, memory_max: 48 << 20, memory_low_water: 32 << 20 }
    }

    /// Builds the Arti configuration.
    pub fn build(&self) -> Result<TorClientConfig, TransportError> {
        let mut b = TorClientConfigBuilder::from_directories(&self.state_dir, &self.cache_dir);
        b.channel().padding(PaddingLevel::Reduced);
        b.system().memory().max(self.memory_max).low_water(self.memory_low_water);
        // Onion services only: never predict exit ports, so no exit circuits are
        // built in advance (or at all, since we never connect to a clearnet host).
        b.preemptive_circuits().initial_predicted_ports().clear();
        b.preemptive_circuits().disable_at_threshold(0);
        b.address_filter().allow_onion_addrs(true).allow_local_addrs(false);
        b.build().map_err(|_| TransportError::TorConfig)
    }
}

/// The Tor network, for one onion service.
pub struct TorNetwork<R: Runtime = PreferredRuntime> {
    client: Arc<TorClient<R>>,
    send: Arc<TorClient<R>>,
    fetch: Arc<TorClient<R>>,
    self_cover: Arc<TorClient<R>>,
    directory: Arc<TorClient<R>>,
    onion: OnionAddress,
    port: u16,
}

impl TorNetwork<PreferredRuntime> {
    /// Creates the client *without* touching the network.
    pub fn new(config: &MobileTorConfig, onion: OnionAddress, port: u16) -> Result<Self, TransportError> {
        let rt = PreferredRuntime::current().map_err(|_| TransportError::TorConfig)?;
        Self::with_runtime(rt, config, onion, port)
    }
}

impl<R: Runtime> TorNetwork<R> {
    /// Like [`TorNetwork::new`] with a specific runtime (tests use one that
    /// records and blocks every TCP connection attempt).
    pub fn with_runtime(rt: R, config: &MobileTorConfig, onion: OnionAddress, port: u16) -> Result<Self, TransportError> {
        // Arti's TLS (rustls) needs a process-wide crypto backend. Use ring
        // (audited, cross-compiles to iOS/Android). Already installed is fine.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = TorClient::with_runtime(rt)
            .config(config.build()?)
            .bootstrap_behavior(BootstrapBehavior::Manual)
            .create_unbootstrapped()
            .map_err(|_| TransportError::TorConfig)?;
        // One isolated client per purpose: streams for different purposes never
        // share a circuit.
        Ok(Self {
            send: client.isolated_client(),
            fetch: client.isolated_client(),
            self_cover: client.isolated_client(),
            directory: client.isolated_client(),
            client,
            onion,
            port,
        })
    }

    /// Connects to the Tor network (guards and directory). The only call that
    /// starts network activity.
    pub async fn bootstrap(&self) -> Result<(), TransportError> {
        self.client.bootstrap().await.map_err(|_| TransportError::NotConnected)
    }

    /// Arti's own description of where bootstrap is, and why it's stuck if it
    /// is (e.g. can't reach the network, clock wrong). For a diagnostics screen.
    pub fn status_text(&self) -> String {
        self.client.bootstrap_status().to_string()
    }

    /// Bootstrap progress, 0.0–1.0, for the UI.
    pub fn progress(&self) -> f32 {
        self.client.bootstrap_status().as_frac()
    }
}

#[async_trait]
impl<R: Runtime> AnonymousNetwork for TorNetwork<R> {
    fn is_ready(&self) -> bool {
        self.client.bootstrap_status().ready_for_traffic()
    }

    async fn open(&self, purpose: Purpose) -> Result<Box<dyn ServerStream>, TransportError> {
        // Refuse before Arti is even asked: nothing leaves the device unless Tor
        // is up. (Arti would refuse too, since bootstrap is manual.)
        if !self.is_ready() {
            return Err(TransportError::NotConnected);
        }
        let client = match purpose {
            Purpose::Send => &self.send,
            Purpose::Fetch => &self.fetch,
            Purpose::SelfCover => &self.self_cover,
            Purpose::Directory => &self.directory,
        };
        // The address was validated as a v3 onion at construction; Arti builds a
        // rendezvous circuit, so no exit relay and no clearnet host is involved.
        let stream = client
            .connect((self.onion.as_str(), self.port))
            .await
            .map_err(|_| TransportError::NotConnected)?;
        Ok(Box::new(stream))
    }

    fn suspend(&self) {
        self.client.set_dormant(DormantMode::Soft);
    }

    fn resume(&self) {
        self.client.set_dormant(DormantMode::Normal);
    }
}

impl<R: Runtime> crate::supervisor::Bootstrap for TorNetwork<R> {
    async fn bootstrap(&self) -> Result<(), TransportError> {
        TorNetwork::bootstrap(self).await
    }
    fn is_ready(&self) -> bool {
        AnonymousNetwork::is_ready(self)
    }
    fn progress(&self) -> f32 {
        TorNetwork::progress(self)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn mobile_config_builds() {
        let d = tempfile::tempdir().unwrap();
        let c = MobileTorConfig::new(d.path().join("state"), d.path().join("cache"));
        c.build().unwrap();
        let mut bad = c.clone();
        bad.memory_low_water = bad.memory_max + 1;
        assert!(bad.build().is_err(), "low water above max must be rejected");
    }
}
