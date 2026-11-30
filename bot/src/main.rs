//! `undertone-bot --relay 127.0.0.1:7443 --data /var/lib/undertone-bot [--print-number]`
//!
//! Prints its account number when it starts (and exits after printing with
//! `--print-number`). Add that number in the app and send it anything.

use std::net::SocketAddr;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use undertone_bot::{Identity, LoopbackNetwork, run};
use undertone_transport::shaper::TrafficProfile;

fn main() -> ExitCode {
    let mut relay: Option<SocketAddr> = None;
    let mut data: Option<PathBuf> = None;
    let mut print_only = false;
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--relay" => relay = args.next().and_then(|v| v.parse().ok()),
            "--data" => data = args.next().map(PathBuf::from),
            "--print-number" => print_only = true,
            _ => {
                eprintln!("usage: undertone-bot --relay 127.0.0.1:7443 --data DIR [--print-number]");
                return ExitCode::from(2);
            }
        }
    }
    let (Some(relay), Some(data)) = (relay, data) else {
        eprintln!("usage: undertone-bot --relay 127.0.0.1:7443 --data DIR [--print-number]");
        return ExitCode::from(2);
    };
    let Some(net) = LoopbackNetwork::new(relay) else {
        eprintln!("--relay must be a loopback address (the relay on this machine)");
        return ExitCode::from(2);
    };
    let id = match Identity::load_or_create(&data) {
        Ok(id) => id,
        Err(e) => {
            eprintln!("can't load or create the bot's keys in {}: {e}", data.display());
            return ExitCode::from(3);
        }
    };
    println!("Undertone test bot account number: {}", id.account.number());
    if print_only {
        return ExitCode::SUCCESS;
    }
    let Ok(rt) = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build() else { return ExitCode::from(6) };
    // Normal profile: on a small server, Fast (an ML-KEM encryption every
    // second for cover) costs too much CPU and memory. Replies still go out
    // within seconds: full mailboxes are drained in one fetch tick.
    match rt.block_on(run(Arc::new(net), id, TrafficProfile::FOREGROUND)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::from(6),
    }
}
