//! Black-box tests of the real `undertone-server` binary.
//!
//! The server runs as its own process. The tests check from the outside what an
//! auditor would check:
//! * it prints nothing to stdout or stderr, even under malformed and hostile
//!   input and while shutting down;
//! * the kernel's `/proc/<pid>/io` shows **zero bytes written to storage**;
//! * it holds no regular files open;
//! * memory is locked against swap (`VmLck` in `/proc/<pid>/status`);
//! * a stored envelope is present in the process's memory before pickup and
//!   **gone from all of it right after delivery** (we read `/proc/<pid>/mem`).
//!   The "present" check proves the memory scan works.
//!
//! Inspecting another process's memory needs it to be dumpable, so the tests
//! start the debug binary with `--insecure-allow-inspection`, a flag that
//! doesn't exist in release builds.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use undertone_core::account::{Account, AccountNumber};
use undertone_core::sealed_sender::ENVELOPE_LEN;
use undertone_transport::cell::{CELL_LEN, ClientCell, FETCH_BATCH, FETCH_CONTEXT, REGISTER_CONTEXT, ServerCell, fetch_message};

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(extra: &[&str]) -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let mut args = vec!["--listen".to_string(), format!("127.0.0.1:{port}"), "--insecure-allow-inspection".into()];
        args.extend(extra.iter().map(|s| s.to_string()));
        let child = Command::new(env!("CARGO_BIN_EXE_undertone-server"))
            .args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let s = Self { child, port };
        for _ in 0..100 {
            if TcpStream::connect(("127.0.0.1", port)).is_ok() {
                return s;
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        panic!("server did not start");
    }

    fn pid(&self) -> u32 {
        self.child.id()
    }

    fn connect(&self) -> TcpStream {
        let s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        s
    }

    /// SIGTERM, wait, and return (exit code, stdout, stderr).
    fn stop(mut self) -> (Option<i32>, Vec<u8>, Vec<u8>) {
        Command::new("kill").arg("-TERM").arg(self.pid().to_string()).status().unwrap();
        let status = self.child.wait().unwrap();
        let mut out = Vec::new();
        let mut err = Vec::new();
        self.child.stdout.take().unwrap().read_to_end(&mut out).unwrap();
        self.child.stderr.take().unwrap().read_to_end(&mut err).unwrap();
        (status.code(), out, err)
    }
}

fn window() -> u32 {
    (SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs() / 3600) as u32
}

fn register(s: &mut TcpStream, a: &Account) {
    let identity = a.public_identity().to_bytes();
    let c = ClientCell::Register { identity, signature: a.sign(REGISTER_CONTEXT, &identity).to_bytes() }.encode().unwrap();
    s.write_all(c.as_slice()).unwrap();
}

fn put(s: &mut TcpStream, to: AccountNumber, envelope: &[u8; ENVELOPE_LEN]) {
    let c = ClientCell::Put { mailbox: to, envelope: Box::new(*envelope) }.encode().unwrap();
    s.write_all(c.as_slice()).unwrap();
}

fn fetch(s: &mut TcpStream, a: &Account) -> Vec<Vec<u8>> {
    let mut nonce = [0u8; 32];
    rand_core::RngCore::fill_bytes(&mut rand_core::OsRng, &mut nonce);
    let w = window();
    let sig = a.sign(FETCH_CONTEXT, &fetch_message(a.number(), w, &nonce)).to_bytes();
    let c = ClientCell::Fetch { mailbox: a.number(), window: w, nonce, signature: sig }.encode().unwrap();
    s.write_all(c.as_slice()).unwrap();
    let mut got = Vec::new();
    let mut buf = vec![0u8; CELL_LEN];
    for _ in 0..FETCH_BATCH {
        s.read_exact(&mut buf).unwrap();
        if let ServerCell::Deliver { envelope, .. } = ServerCell::decode(&buf).unwrap() {
            got.push(envelope.to_vec());
        }
    }
    got
}

fn proc_field(pid: u32, file: &str, key: &str) -> Option<u64> {
    let text = std::fs::read_to_string(format!("/proc/{pid}/{file}")).ok()?;
    text.lines()
        .find(|l| l.starts_with(key))
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|v| v.parse().ok())
}

/// Counts occurrences of `needle` in every readable mapping of the process.
fn count_in_memory(pid: u32, needle: &[u8]) -> usize {
    let maps = std::fs::read_to_string(format!("/proc/{pid}/maps")).unwrap();
    let mut mem = std::fs::File::open(format!("/proc/{pid}/mem")).expect("needs the inspection flag (dumpable)");
    let mut hits = 0;
    for line in maps.lines() {
        let mut parts = line.split_whitespace();
        let (Some(range), Some(perms)) = (parts.next(), parts.next()) else { continue };
        if !perms.starts_with('r') || line.contains("[vvar") || line.contains("[vsyscall") {
            continue;
        }
        let (a, b) = range.split_once('-').unwrap();
        let (start, end) = (u64::from_str_radix(a, 16).unwrap(), u64::from_str_radix(b, 16).unwrap());
        let mut buf = vec![0u8; (end - start) as usize];
        if mem.seek(SeekFrom::Start(start)).is_err() || mem.read_exact(&mut buf).is_err() {
            continue;
        }
        hits += buf.windows(needle.len()).filter(|w| *w == needle).count();
    }
    hits
}

fn envelope_with_marker(marker: &[u8; 48]) -> [u8; ENVELOPE_LEN] {
    let mut e = [0u8; ENVELOPE_LEN];
    rand_core::RngCore::fill_bytes(&mut rand_core::OsRng, &mut e);
    e[1000..1048].copy_from_slice(marker);
    e
}

#[test]
fn prints_nothing_writes_nothing_to_disk_and_opens_no_files() {
    let srv = Server::start(&[]);
    let pid = srv.pid();
    assert!(proc_field(pid, "status", "VmLck:").unwrap_or(0) > 0, "memory must be locked against swap");

    // A busy, hostile workload.
    let accounts: Vec<Account> = (0..20).map(|_| Account::generate_offline()).collect();
    let mut c = srv.connect();
    for a in &accounts {
        register(&mut c, a);
    }
    for i in 0..300 {
        put(&mut c, accounts[i % 20].number(), &[i as u8; ENVELOPE_LEN]);
    }
    for a in &accounts {
        fetch(&mut c, a);
    }
    // Forged fetch, junk cells, truncated cells, abrupt disconnects.
    let mallory = Account::generate_offline();
    let mut forged = srv.connect();
    register(&mut forged, &mallory);
    let mut nonce = [0u8; 32];
    nonce[0] = 1;
    let bad = ClientCell::Fetch {
        mailbox: accounts[0].number(),
        window: window(),
        nonce,
        signature: mallory.sign(FETCH_CONTEXT, &fetch_message(accounts[0].number(), window(), &nonce)).to_bytes(),
    }
    .encode()
    .unwrap();
    forged.write_all(bad.as_slice()).unwrap();
    for junk_type in [0x00u8, 0x55, 0xff] {
        let mut j = srv.connect();
        let mut cell = vec![junk_type; CELL_LEN];
        cell[0] = junk_type;
        let _ = j.write_all(&cell);
    }
    let mut half = srv.connect();
    half.write_all(&[1u8; 100]).unwrap();
    drop(half);
    for _ in 0..50 {
        drop(srv.connect());
    }
    std::thread::sleep(Duration::from_millis(300));

    // Kernel accounting: bytes this process caused to be written to storage.
    let written = proc_field(pid, "io", "write_bytes:").expect("/proc/<pid>/io readable");
    assert_eq!(written, 0, "the server wrote {written} bytes to storage");
    // No regular files open: only pipes, sockets, /dev/null and kernel objects.
    for fd in std::fs::read_dir(format!("/proc/{pid}/fd")).unwrap().flatten() {
        let target = std::fs::read_link(fd.path()).unwrap_or_default();
        let t = target.to_string_lossy();
        assert!(!t.starts_with('/') || t == "/dev/null", "server holds a file open: {t}");
    }

    let (code, out, err) = srv.stop();
    assert_eq!(code, Some(0));
    assert!(out.is_empty(), "stdout: {:?}", String::from_utf8_lossy(&out));
    assert!(err.is_empty(), "stderr: {:?}", String::from_utf8_lossy(&err));
}

#[test]
fn envelopes_are_erased_from_process_memory_on_pickup() {
    let srv = Server::start(&[]);
    let pid = srv.pid();
    let (bob, carol) = (Account::generate_offline(), Account::generate_offline());
    let marker_bob = *b"BOB-MARKER-0f9e8d7c6b5a49382716-only-in-envelope";
    let marker_carol = *b"CAROL-MARKER-a1b2c3d4e5f60718293a-envelope-only!";
    let (env_bob, env_carol) = (envelope_with_marker(&marker_bob), envelope_with_marker(&marker_carol));

    let mut c = srv.connect();
    register(&mut c, &bob);
    register(&mut c, &carol);
    put(&mut c, bob.number(), &env_bob);
    put(&mut c, carol.number(), &env_carol);
    std::thread::sleep(Duration::from_millis(200));

    // Control: while stored, each envelope is in the server's memory (exactly
    // the one copy in its store), which proves the scan sees it.
    assert_eq!(count_in_memory(pid, &marker_bob), 1, "stored envelope should be in memory once");
    assert_eq!(count_in_memory(pid, &marker_carol), 1);

    // Bob picks his up.
    let got = fetch(&mut c, &bob);
    assert_eq!(got, vec![env_bob.to_vec()], "Bob receives exactly his envelope");
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(count_in_memory(pid, &marker_bob), 0, "Bob's envelope must be erased from all server memory");
    assert_eq!(count_in_memory(pid, &marker_carol), 1, "Carol's is still waiting");

    // And a second fetch delivers nothing: it is gone, not just hidden.
    assert!(fetch(&mut c, &bob).is_empty());

    let got = fetch(&mut c, &carol);
    assert_eq!(got, vec![env_carol.to_vec()]);
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(count_in_memory(pid, &marker_carol), 0, "Carol's envelope must be erased too");

    let (code, out, err) = srv.stop();
    assert_eq!((code, out.len(), err.len()), (Some(0), 0, 0));
}

#[test]
fn refuses_to_listen_on_a_public_interface_and_says_nothing() {
    let out = Command::new(env!("CARGO_BIN_EXE_undertone-server")).args(["--listen", "0.0.0.0:7443"]).output().unwrap();
    assert_eq!(out.status.code(), Some(2));
    assert!(out.stdout.is_empty() && out.stderr.is_empty());
    let out = Command::new(env!("CARGO_BIN_EXE_undertone-server")).args(["--bogus"]).output().unwrap();
    assert_eq!(out.status.code(), Some(2));
    assert!(out.stdout.is_empty() && out.stderr.is_empty());
}
