//! Keeps the anonymous network connected.
//!
//! One bootstrap attempt isn't enough on a phone: a Wi-Fi hiccup halfway
//! through downloading the Tor directory makes the attempt fail, and nothing
//! would ever try again (the app then sat at "Tor 85%" forever). The supervisor:
//! * retries failed or stalled attempts with backoff (5 s, 10 s, … up to 60 s);
//! * gives each attempt a time limit, so a hung attempt is restarted;
//! * retries at once when kicked (app back in the foreground, "Retry" tapped);
//! * keeps watching after success and reconnects if the network is lost;
//! * reports status every second while connecting, every 5 s once connected;
//! * stops when told to (app locked).

use std::future::Future;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tokio::sync::Notify;

/// Something that can be bootstrapped (Arti, or a test double).
pub trait Bootstrap: Send + Sync {
    /// One bootstrap attempt.
    fn bootstrap(&self) -> impl Future<Output = Result<(), crate::TransportError>> + Send;
    /// Ready for traffic.
    fn is_ready(&self) -> bool;
    /// Progress 0–1 for the UI.
    fn progress(&self) -> f32;
}

/// Timing knobs (tests shorten them).
#[derive(Clone, Copy, Debug)]
pub struct SupervisorTiming {
    /// Longest a single attempt may run before it's restarted.
    pub attempt_limit: Duration,
    /// First wait after a failed attempt (doubles up to `max_backoff`).
    pub first_backoff: Duration,
    /// Longest wait between attempts.
    pub max_backoff: Duration,
    /// Status report interval while connecting.
    pub report_connecting: Duration,
    /// Status report / health check interval once connected.
    pub report_connected: Duration,
}

impl Default for SupervisorTiming {
    fn default() -> Self {
        Self {
            attempt_limit: Duration::from_secs(180),
            first_backoff: Duration::from_secs(5),
            max_backoff: Duration::from_secs(60),
            report_connecting: Duration::from_secs(1),
            report_connected: Duration::from_secs(5),
        }
    }
}

/// Stop flag + wake-up for a running supervisor.
#[derive(Default)]
pub struct SupervisorControl {
    stop: AtomicBool,
    kick: Notify,
}

impl SupervisorControl {
    /// New control.
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }
    /// Retry now (if not connected) instead of waiting for the backoff.
    pub fn kick(&self) {
        self.kick.notify_one();
    }
    /// Stop the supervisor.
    pub fn stop(&self) {
        self.stop.store(true, Ordering::SeqCst);
        self.kick.notify_one();
    }
    fn stopped(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }
}

/// Runs until stopped. `report(ready, progress)` is called with the status.
pub async fn supervise<B: Bootstrap>(net: Arc<B>, ctl: Arc<SupervisorControl>, timing: SupervisorTiming, report: impl Fn(bool, f32)) {
    let mut backoff = timing.first_backoff;
    while !ctl.stopped() {
        // One attempt, reporting progress while it runs.
        let attempt = tokio::time::timeout(timing.attempt_limit, net.bootstrap());
        tokio::pin!(attempt);
        let ok = loop {
            tokio::select! {
                r = &mut attempt => break matches!(r, Ok(Ok(()))),
                () = tokio::time::sleep(timing.report_connecting) => {
                    if ctl.stopped() {
                        return;
                    }
                    report(net.is_ready(), net.progress());
                }
            }
        };
        report(net.is_ready(), net.progress());
        if ok && net.is_ready() {
            backoff = timing.first_backoff;
            // Connected: keep an eye on it; go round again if it drops.
            while !ctl.stopped() {
                tokio::select! {
                    () = tokio::time::sleep(timing.report_connected) => {}
                    () = ctl.kick.notified() => {}
                }
                if ctl.stopped() {
                    return;
                }
                let ready = net.is_ready();
                report(ready, net.progress());
                if !ready {
                    break;
                }
            }
            continue;
        }
        // Failed or timed out: wait (or until kicked), then try again.
        tokio::select! {
            () = tokio::time::sleep(backoff) => {}
            () = ctl.kick.notified() => {}
        }
        backoff = (backoff * 2).min(timing.max_backoff);
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::sync::atomic::AtomicUsize;

    /// Fails the first `fail` attempts (hangs instead if `hang`), then succeeds.
    struct Fake {
        attempts: AtomicUsize,
        fail: usize,
        hang: bool,
        ready: AtomicBool,
    }

    impl Bootstrap for Fake {
        async fn bootstrap(&self) -> Result<(), crate::TransportError> {
            let n = self.attempts.fetch_add(1, Ordering::SeqCst);
            if n < self.fail {
                if self.hang {
                    std::future::pending::<()>().await;
                }
                return Err(crate::TransportError::NotConnected);
            }
            self.ready.store(true, Ordering::SeqCst);
            Ok(())
        }
        fn is_ready(&self) -> bool {
            self.ready.load(Ordering::SeqCst)
        }
        fn progress(&self) -> f32 {
            if self.is_ready() { 1.0 } else { 0.85 }
        }
    }

    fn fake(fail: usize, hang: bool) -> Arc<Fake> {
        Arc::new(Fake { attempts: AtomicUsize::new(0), fail, hang, ready: AtomicBool::new(false) })
    }

    async fn run_until_ready(net: Arc<Fake>) -> (Arc<SupervisorControl>, Arc<Mutex<Vec<bool>>>, tokio::task::JoinHandle<()>) {
        let ctl = SupervisorControl::new();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let (c, s, n) = (ctl.clone(), seen.clone(), net.clone());
        let task = tokio::spawn(async move { supervise(n, c, SupervisorTiming::default(), move |r, _| s.lock().unwrap().push(r)).await });
        for _ in 0..2000 {
            if net.is_ready() && seen.lock().unwrap().last() == Some(&true) {
                break;
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        (ctl, seen, task)
    }

    #[tokio::test(start_paused = true)]
    async fn failed_attempts_are_retried_until_connected() {
        let net = fake(4, false);
        let (ctl, seen, task) = run_until_ready(net.clone()).await;
        assert!(net.is_ready(), "the old code gave up after the first failure");
        assert_eq!(net.attempts.load(Ordering::SeqCst), 5);
        assert_eq!(seen.lock().unwrap().last(), Some(&true));
        ctl.stop();
        task.await.unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn hung_attempts_are_restarted() {
        let net = fake(2, true);
        let (ctl, _, task) = run_until_ready(net.clone()).await;
        assert!(net.is_ready());
        assert_eq!(net.attempts.load(Ordering::SeqCst), 3);
        ctl.stop();
        task.await.unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn a_dropped_connection_is_reconnected_and_stop_ends_it() {
        let net = fake(0, false);
        let (ctl, seen, task) = run_until_ready(net.clone()).await;
        // The network drops: the supervisor notices and bootstraps again.
        net.ready.store(false, Ordering::SeqCst);
        tokio::time::sleep(Duration::from_secs(30)).await;
        assert!(net.attempts.load(Ordering::SeqCst) >= 2);
        assert!(net.is_ready());
        assert!(seen.lock().unwrap().contains(&false));
        ctl.stop();
        tokio::time::timeout(Duration::from_secs(10), task).await.unwrap().unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn a_kick_retries_without_waiting_for_the_backoff() {
        let net = fake(3, false);
        let ctl = SupervisorControl::new();
        let (c, n) = (ctl.clone(), net.clone());
        let task = tokio::spawn(async move { supervise(n, c, SupervisorTiming { first_backoff: Duration::from_secs(3600), ..SupervisorTiming::default() }, |_, _| {}).await });
        tokio::time::sleep(Duration::from_secs(1)).await;
        assert_eq!(net.attempts.load(Ordering::SeqCst), 1);
        for _ in 0..3 {
            ctl.kick();
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        assert!(net.is_ready(), "kicks skipped the hour-long backoff");
        ctl.stop();
        task.await.unwrap();
    }
}
