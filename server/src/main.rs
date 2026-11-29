//! `undertone-server --listen 127.0.0.1:7443 [--allow-swap]`
//!
//! Prints nothing, ever. Exit codes:
//! * 0: stopped by SIGTERM/SIGINT
//! * 2: bad arguments (or a non-loopback listen address)
//! * 3: couldn't bind the port
//! * 4: couldn't lock memory (run with CAP_IPC_LOCK, or pass `--allow-swap`)
//! * 5: couldn't disable core dumps or ptrace access
//! * 6: runtime failure
//!
//! Deploy it behind a Tor onion service on a diskless host (see README).

use std::net::SocketAddr;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tokio::net::TcpListener;
use tokio::sync::Semaphore;
use undertone_server::conn::{ConnConfig, serve};
use undertone_server::hardening;
use undertone_server::store::{Limits, Store};

const MAX_CONNECTIONS: usize = 10_000;

/// Hours since the Unix epoch, for checking FETCH freshness. Not stored.
fn current_window() -> u32 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| u32::try_from(d.as_secs() / 3600).unwrap_or(u32::MAX)).unwrap_or(0)
}

struct Args {
    listen: SocketAddr,
    allow_swap: bool,
    /// Debug builds only: keep the process dumpable so tests can inspect its
    /// memory and I/O counters from outside.
    allow_inspection: bool,
}

fn parse_args() -> Option<Args> {
    let mut listen = None;
    let mut allow_swap = false;
    let mut allow_inspection = false;
    let mut it = std::env::args().skip(1);
    while let Some(a) = it.next() {
        match a.as_str() {
            "--listen" => listen = it.next()?.parse::<SocketAddr>().ok(),
            "--allow-swap" => allow_swap = true,
            #[cfg(debug_assertions)]
            "--insecure-allow-inspection" => allow_inspection = true,
            _ => return None,
        }
    }
    let listen = listen?;
    // Only the local Tor daemon talks to us. Refuse to listen anywhere else.
    if !listen.ip().is_loopback() {
        return None;
    }
    Some(Args { listen, allow_swap, allow_inspection })
}

fn main() -> ExitCode {
    // Silence: a panic must not print anything.
    std::panic::set_hook(Box::new(|_| {}));
    let Some(args) = parse_args() else { return ExitCode::from(2) };
    if hardening::disable_core_dumps().is_err() {
        return ExitCode::from(5);
    }
    if !args.allow_inspection && hardening::make_non_dumpable().is_err() {
        return ExitCode::from(5);
    }
    if !args.allow_swap && hardening::lock_memory().is_err() {
        return ExitCode::from(4);
    }
    let Ok(rt) = tokio::runtime::Builder::new_multi_thread().enable_all().build() else { return ExitCode::from(6) };
    rt.block_on(run(args.listen))
}

async fn run(listen: SocketAddr) -> ExitCode {
    let Ok(listener) = TcpListener::bind(listen).await else { return ExitCode::from(3) };
    let store = Arc::new(Store::new(Limits::default()));
    let slots = Arc::new(Semaphore::new(MAX_CONNECTIONS));
    let cfg = ConnConfig { idle: Duration::from_secs(300), window: current_window };
    let Ok(mut term) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) else { return ExitCode::from(6) };
    loop {
        tokio::select! {
            accepted = listener.accept() => {
                // The address (the local Tor daemon's, in production) is dropped
                // here and never reaches the handler.
                let Ok((stream, _)) = accepted else { continue };
                let _ = stream.set_nodelay(true);
                let Ok(permit) = slots.clone().acquire_owned().await else { continue };
                let store = store.clone();
                tokio::spawn(async move {
                    serve(stream, &store, cfg).await;
                    drop(permit);
                });
            }
            _ = term.recv() => return ExitCode::SUCCESS,
            _ = tokio::signal::ctrl_c() => return ExitCode::SUCCESS,
        }
    }
    // Dropping `store` (on return) wipes every envelope still waiting.
}
