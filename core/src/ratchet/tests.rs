#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::panic)]

use rand_core::OsRng;

use super::*;

fn pair() -> (Ratchet, Ratchet) {
    let sk = [9u8; 32];
    let spk = new_ratchet_key(&mut OsRng);
    let a = Ratchet::init_initiator(&mut OsRng, &sk, X25519Public::from(&spk), b"ad".to_vec()).unwrap();
    let b = Ratchet::init_responder(&sk, spk, b"ad".to_vec()).unwrap();
    (a, b)
}

fn pq_kind(msg: &[u8]) -> u8 {
    msg[HEADER_BASE_LEN - 1]
}

/* ------------------------- classical behaviour --------------------------- */

#[test]
fn ping_pong_with_ratchet_steps() {
    let (mut a, mut b) = pair();
    for i in 0..20u8 {
        let m = a.encrypt(&[i; 5]).unwrap();
        assert_eq!(b.decrypt(&mut OsRng, &m).unwrap().as_slice(), &[i; 5]);
        let m = b.encrypt(&[i; 7]).unwrap();
        assert_eq!(a.decrypt(&mut OsRng, &m).unwrap().as_slice(), &[i; 7]);
    }
}

#[test]
fn out_of_order_and_lost_messages() {
    let (mut a, mut b) = pair();
    let m: Vec<_> = (0..6u8).map(|i| a.encrypt(&[i]).unwrap()).collect();
    assert_eq!(b.decrypt(&mut OsRng, &m[3]).unwrap().as_slice(), &[3]);
    assert_eq!(b.decrypt(&mut OsRng, &m[0]).unwrap().as_slice(), &[0]);
    let r = b.encrypt(b"r").unwrap();
    a.decrypt(&mut OsRng, &r).unwrap();
    let n = a.encrypt(b"new chain").unwrap();
    assert_eq!(b.decrypt(&mut OsRng, &n).unwrap().as_slice(), b"new chain");
    assert_eq!(b.decrypt(&mut OsRng, &m[5]).unwrap().as_slice(), &[5]);
    assert_eq!(b.decrypt(&mut OsRng, &m[1]).unwrap().as_slice(), &[1]);
}

#[test]
fn replays_fail_and_leave_state_untouched() {
    let (mut a, mut b) = pair();
    let m0 = a.encrypt(b"zero").unwrap();
    let m1 = a.encrypt(b"one").unwrap();
    b.decrypt(&mut OsRng, &m1).unwrap();
    b.decrypt(&mut OsRng, &m0).unwrap();
    assert_eq!(b.decrypt(&mut OsRng, &m0).unwrap_err(), Error::Decrypt);
    assert_eq!(b.decrypt(&mut OsRng, &m1).unwrap_err(), Error::Decrypt);
    let before = b.to_bytes().unwrap();
    let _ = b.decrypt(&mut OsRng, &m1);
    assert_eq!(*before, *b.to_bytes().unwrap(), "failed decrypt must not change state");
    let m2 = a.encrypt(b"two").unwrap();
    assert_eq!(b.decrypt(&mut OsRng, &m2).unwrap().as_slice(), b"two");
}

#[test]
fn forged_header_with_new_ratchet_key_does_not_corrupt_session() {
    let (mut a, mut b) = pair();
    let m = a.encrypt(b"hi").unwrap();
    b.decrypt(&mut OsRng, &m).unwrap();
    let mut forged = a.encrypt(b"x").unwrap();
    let fake = X25519Public::from(&new_ratchet_key(&mut OsRng));
    forged[1..33].copy_from_slice(fake.as_bytes());
    assert!(b.decrypt(&mut OsRng, &forged).is_err());
    let ok = a.encrypt(b"still works").unwrap();
    assert_eq!(b.decrypt(&mut OsRng, &ok).unwrap().as_slice(), b"still works");
}

#[test]
fn skipping_is_bounded() {
    let (mut a, mut b) = pair();
    let m0 = a.encrypt(b"0").unwrap();
    b.decrypt(&mut OsRng, &m0).unwrap();
    for _ in 0..MAX_SKIP + 1 {
        a.encrypt(b"lost").unwrap();
    }
    let far = a.encrypt(b"far").unwrap();
    assert!(b.decrypt(&mut OsRng, &far).is_err());
    let mut huge = a.encrypt(b"x").unwrap();
    huge[37..41].copy_from_slice(&u32::MAX.to_be_bytes());
    assert!(b.decrypt(&mut OsRng, &huge).is_err());
}

#[test]
fn different_associated_data_fails() {
    let sk = [9u8; 32];
    let spk = new_ratchet_key(&mut OsRng);
    let mut a = Ratchet::init_initiator(&mut OsRng, &sk, X25519Public::from(&spk), b"ad-1".to_vec()).unwrap();
    let mut b = Ratchet::init_responder(&sk, spk, b"ad-2".to_vec()).unwrap();
    let m = a.encrypt(b"x").unwrap();
    assert!(b.decrypt(&mut OsRng, &m).is_err());
}

#[test]
fn old_chain_keys_are_gone_after_use() {
    let (mut a, mut b) = pair();
    let m = a.encrypt(b"secret").unwrap();
    b.decrypt(&mut OsRng, &m).unwrap();
    let snapshot = b.to_bytes().unwrap();
    let mut stolen = Ratchet::from_reader(&mut Reader::new(&snapshot)).unwrap();
    assert!(stolen.decrypt(&mut OsRng, &m).is_err());
}

/* --------------------------- post-quantum part ---------------------------- */

#[test]
fn kem_keys_and_ciphertexts_flow_and_secrets_get_mixed_in() {
    let (mut a, mut b) = pair();
    // Alice's first chain: no PQ data (PQXDH already post-quantum).
    let m = a.encrypt(b"1").unwrap();
    assert_eq!(pq_kind(&m), PQ_NONE);
    b.decrypt(&mut OsRng, &m).unwrap();
    // Bob's first chain advertises a KEM key, on every message of the chain.
    let r1 = b.encrypt(b"r1").unwrap();
    let r2 = b.encrypt(b"r2").unwrap();
    assert_eq!((pq_kind(&r1), pq_kind(&r2)), (PQ_KEY, PQ_KEY));
    assert_eq!(r1.len(), OVERHEAD + PQ_KEY_EXTRA + 2);
    a.decrypt(&mut OsRng, &r2).unwrap(); // out of order on purpose
    a.decrypt(&mut OsRng, &r1).unwrap();
    // Alice's next chain carries the ciphertext to Bob's key.
    let m2 = a.encrypt(b"2").unwrap();
    let m3 = a.encrypt(b"3").unwrap();
    assert_eq!((pq_kind(&m2), pq_kind(&m3)), (PQ_CIPHERTEXT, PQ_CIPHERTEXT));
    assert_eq!(a.test.pq_steps, 1);
    assert_eq!(b.decrypt(&mut OsRng, &m3).unwrap().as_slice(), b"3"); // first one to arrive
    assert_eq!(b.test.pq_steps, 1);
    assert!(b.test.last_kem_seed_wiped, "the KEM seed must be zeroed after use");
    assert_eq!(b.local_kem.as_ref().map(|k| k.id), Some(2), "used key gone, fresh key advertised");
    assert_eq!(b.decrypt(&mut OsRng, &m2).unwrap().as_slice(), b"2");
    // Bob's next chain doesn't carry a ciphertext, so it advertises a new key.
    let r3 = b.encrypt(b"r3").unwrap();
    assert_eq!(pq_kind(&r3), PQ_KEY);
    // ... and so on in both directions.
    for _ in 0..10 {
        let x = a.encrypt(b"a").unwrap();
        b.decrypt(&mut OsRng, &x).unwrap();
        let y = b.encrypt(b"b").unwrap();
        a.decrypt(&mut OsRng, &y).unwrap();
    }
    assert!(a.test.pq_steps >= 8 && b.test.pq_steps >= 8, "a PQ step about every round trip");
}

#[test]
fn every_bit_of_kem_keys_and_ciphertexts_is_authenticated() {
    let (mut a, mut b) = pair();
    let m = a.encrypt(b"1").unwrap();
    b.decrypt(&mut OsRng, &m).unwrap();
    let r = b.encrypt(b"carries a key").unwrap();
    for i in [HEADER_BASE_LEN - 1, HEADER_BASE_LEN, HEADER_BASE_LEN + 4, HEADER_BASE_LEN + 600, HEADER_BASE_LEN + PQ_KEY_EXTRA - 1] {
        let mut bad = r.clone();
        bad[i] ^= 1;
        assert!(a.decrypt(&mut OsRng, &bad).is_err(), "key byte {i}");
    }
    a.decrypt(&mut OsRng, &r).unwrap();
    let c = a.encrypt(b"carries a ciphertext").unwrap();
    for i in [HEADER_BASE_LEN, HEADER_BASE_LEN + 4, HEADER_BASE_LEN + 500, HEADER_BASE_LEN + PQ_CIPHERTEXT_EXTRA - 1] {
        let mut bad = c.clone();
        bad[i] ^= 1;
        assert!(b.decrypt(&mut OsRng, &bad).is_err(), "ciphertext byte {i}");
        assert!(b.local_kem.is_some(), "a failed attempt must not consume the KEM key");
    }
    assert_eq!(b.decrypt(&mut OsRng, &c).unwrap().as_slice(), b"carries a ciphertext");
}

#[test]
fn ciphertext_for_an_unknown_kem_key_is_rejected() {
    let (mut a, mut b) = pair();
    let m = a.encrypt(b"1").unwrap();
    b.decrypt(&mut OsRng, &m).unwrap();
    a.decrypt(&mut OsRng, &b.encrypt(b"k").unwrap()).unwrap();
    let mut c = a.encrypt(b"c").unwrap();
    c[HEADER_BASE_LEN..HEADER_BASE_LEN + 4].copy_from_slice(&99u32.to_be_bytes());
    assert!(b.decrypt(&mut OsRng, &c).is_err());
}

#[test]
fn pq_state_survives_save_and_restore_at_every_stage() {
    let (mut a, mut b) = pair();
    for _ in 0..6 {
        let m = a.encrypt(b"m").unwrap();
        b = Ratchet::from_reader(&mut Reader::new(&b.to_bytes().unwrap())).unwrap();
        b.decrypt(&mut OsRng, &m).unwrap();
        let r = b.encrypt(b"r").unwrap();
        a = Ratchet::from_reader(&mut Reader::new(&a.to_bytes().unwrap())).unwrap();
        a.decrypt(&mut OsRng, &r).unwrap();
    }
    let bytes = b.to_bytes().unwrap();
    let mut trunc = Reader::new(&bytes[..bytes.len() - 1]);
    assert!(Ratchet::from_reader(&mut trunc).is_err());
}

/// The attacker steals Alice's full state, then (simulating a quantum computer)
/// learns every later X25519 secret Alice generates, but not her new ML-KEM
/// secrets. Returns how many of the next `rounds` Bob→Alice messages she reads.
fn quantum_attacker_reads(pq: bool, rounds: usize) -> Vec<bool> {
    let (mut a, mut b) = pair();
    if !pq {
        a.disable_pq_for_tests();
        b.disable_pq_for_tests();
    }
    for _ in 0..3 {
        let m = a.encrypt(b"warm-up").unwrap();
        b.decrypt(&mut OsRng, &m).unwrap();
        a.decrypt(&mut OsRng, &b.encrypt(b"warm-up").unwrap()).unwrap();
    }
    let mut eve = a.clone(); // full compromise of Alice's device
    let mut reads = Vec::new();
    for _ in 0..rounds {
        let m = a.encrypt(b"alice").unwrap();
        b.decrypt(&mut OsRng, &m).unwrap();
        let r = b.encrypt(b"bob").unwrap();
        a.decrypt(&mut OsRng, &r).unwrap();
        // "Breaks" X25519: Eve gets the new ratchet secret Alice just made.
        eve.set_dh_override_for_tests(a.dh_secret_for_tests());
        reads.push(eve.decrypt(&mut OsRng, &r).is_ok_and(|p| p.as_slice() == b"bob"));
    }
    reads
}

#[test]
fn without_the_pq_ratchet_a_quantum_attacker_reads_forever() {
    let reads = quantum_attacker_reads(false, 12);
    assert!(reads.iter().all(|r| *r), "control: classical-only must stay broken: {reads:?}");
}

#[test]
fn with_the_pq_ratchet_a_quantum_attacker_is_locked_out_and_stays_out() {
    let reads = quantum_attacker_reads(true, 12);
    assert!(reads[0], "right after the theft the attacker can still read: {reads:?}");
    let first_miss = reads.iter().position(|r| !r).expect("attacker was never locked out");
    assert!(first_miss <= 3, "healing must happen within a few round trips: {reads:?}");
    assert!(reads[first_miss..].iter().all(|r| !r), "once out, out for good: {reads:?}");
}

