#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing, clippy::panic)]

use std::path::Path;

use aes::cipher::{BlockDecryptMut, KeyIvInit, block_padding::NoPadding};
use rand_core::OsRng;

use super::keystore::software::SoftwareKeystore;
use super::*;
use crate::prekeys::{MemoryPreKeyStore, PreKeyBundle};

const PASS: &str = "correct horse battery staple";
const FAST: KdfParams = KdfParams::FAST_TESTS_ONLY;

/* --------------------------- raw page decryptor --------------------------- */

const PAGE: usize = 4096;
const RESERVE: usize = 80; // SQLCipher 4: 16-byte IV + 64-byte HMAC-SHA-512 per page

/// Decrypts **every** page of an SQLCipher 4 file (live and free pages alike)
/// with the raw key, independently of SQLite. This is how the tests see what an
/// attacker who obtained the key would see in the file, including deleted data.
fn decrypt_every_page(path: &Path, key: &[u8; 32]) -> Vec<u8> {
    let raw = std::fs::read(path).unwrap();
    assert_eq!(raw.len() % PAGE, 0, "file is not whole pages");
    let mut out = Vec::with_capacity(raw.len());
    for (i, page) in raw.chunks(PAGE).enumerate() {
        let start = if i == 0 { 16 } else { 0 }; // page 1 starts with the 16-byte salt
        let iv = &page[PAGE - RESERVE..PAGE - RESERVE + 16];
        let mut buf = page[start..PAGE - RESERVE].to_vec();
        cbc::Decryptor::<aes::Aes256>::new(key.into(), iv.into())
            .decrypt_padded_mut::<NoPadding>(&mut buf)
            .unwrap();
        out.extend_from_slice(&buf);
    }
    out
}

fn contains(hay: &[u8], needle: &[u8]) -> bool {
    hay.windows(needle.len()).any(|w| w == needle)
}

fn create<'k>(dir: &Path, ks: &'k SoftwareKeystore) -> Store<'k, SoftwareKeystore> {
    Store::create(&mut OsRng, dir, PASS, ks, FAST).unwrap()
}

fn someone() -> AccountNumber {
    Account::generate_offline().number()
}

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        std::fs::copy(e.path(), to.join(e.file_name())).unwrap();
    }
}

/* ---------------------- both factors are required ------------------------- */

#[test]
fn opens_with_passphrase_and_hardware_key_and_keeps_data() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let me = Account::generate_offline();
    let c = someone();
    {
        let s = create(d.path(), &ks);
        s.save_account(&me).unwrap();
        s.insert_message(c, true, b"hello", 100, None).unwrap();
    }
    let s = Store::open(d.path(), PASS, &ks).unwrap();
    assert!(s.load_account().unwrap().unwrap().public_identity() == me.public_identity());
    assert_eq!(s.messages(c).unwrap()[0].body.as_slice(), b"hello");
}

#[test]
fn wrong_passphrase_with_the_right_hardware_is_refused() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    drop(create(d.path(), &ks));
    for wrong in ["", "Correct horse battery staple", "correct horse battery stapl", "correct horse battery staple "] {
        assert_eq!(Store::open(d.path(), wrong, &ks).unwrap_err(), Error::Unlock, "{wrong:?}");
    }
}

#[test]
fn right_passphrase_on_another_device_is_refused() {
    // The attacker copies every file to their own machine and knows the passphrase.
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    drop(create(d.path(), &ks));
    let stolen = tempfile::tempdir().unwrap();
    copy_dir(d.path(), stolen.path());
    let other_device = SoftwareKeystore::new();
    assert_eq!(Store::open(stolen.path(), PASS, &other_device).unwrap_err(), Error::Unlock);
}

#[test]
fn recreating_the_hardware_key_alias_elsewhere_does_not_help() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let alias = create(d.path(), &ks).current_alias_for_tests();
    let other_device = SoftwareKeystore::new();
    other_device.create_key(&alias).unwrap(); // same name, different secret key
    assert_eq!(Store::open(d.path(), PASS, &other_device).unwrap_err(), Error::Unlock);
}

#[test]
fn destroying_the_hardware_key_locks_the_store_forever() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let alias = create(d.path(), &ks).current_alias_for_tests();
    ks.delete_key(&alias).unwrap();
    assert_eq!(Store::open(d.path(), PASS, &ks).unwrap_err(), Error::Unlock);
}

#[test]
fn files_on_disk_reveal_nothing() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let c = someone();
    let s = create(d.path(), &ks);
    s.insert_message(c, false, b"PLAINTEXT-CANARY-0451", 1, None).unwrap();
    let db = std::fs::read(s.db_path_for_tests()).unwrap();
    assert!(!db.starts_with(b"SQLite format 3"), "database header must be encrypted");
    assert!(!contains(&db, b"PLAINTEXT-CANARY"));
    assert!(!contains(&db, b"CREATE TABLE"), "even the schema is encrypted");
    let keyfile = std::fs::read(d.path().join(KEYFILE)).unwrap();
    assert!(!contains(&keyfile, PASS.as_bytes()));
    assert!(!contains(&keyfile, &s.db_key_for_tests()));
    // Sanity check of the decryptor: with the real key the canary is visible.
    assert!(contains(&decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests()), b"PLAINTEXT-CANARY"));
}

#[test]
fn tampered_key_file_is_refused() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    drop(create(d.path(), &ks));
    let p = d.path().join(KEYFILE);
    let good = std::fs::read(&p).unwrap();
    for i in [5, 30, good.len() - 1] {
        let mut bad = good.clone();
        bad[i] ^= 1;
        std::fs::write(&p, &bad).unwrap();
        assert!(Store::open(d.path(), PASS, &ks).is_err(), "byte {i}");
    }
    std::fs::write(&p, &good).unwrap();
    Store::open(d.path(), PASS, &ks).unwrap();
}

#[test]
fn create_never_overwrites_an_existing_store() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    drop(create(d.path(), &ks));
    assert_eq!(Store::create(&mut OsRng, d.path(), "another", &ks, FAST).unwrap_err(), Error::AlreadyExists);
    Store::open(d.path(), PASS, &ks).unwrap();
}

#[test]
fn recommended_argon2id_parameters_work() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    drop(Store::create(&mut OsRng, d.path(), PASS, &ks, KdfParams::RECOMMENDED).unwrap());
    Store::open(d.path(), PASS, &ks).unwrap();
    assert_eq!(Store::open(d.path(), "nope", &ks).unwrap_err(), Error::Unlock);
}

/* ------------------------- nothing lingers on disk ------------------------ */

#[test]
fn deleted_messages_leave_no_trace_in_any_page() {
    for secure in [false, true] {
        let d = tempfile::tempdir().unwrap();
        let ks = SoftwareKeystore::new();
        let s = create(d.path(), &ks);
        s.set_secure_delete_for_tests(secure);
        let c = someone();
        for i in 0..40 {
            s.insert_message(c, true, format!("keep-{i:03}-{}", "k".repeat(200)).as_bytes(), i, None).unwrap();
        }
        let big = "BIG-SECRET-7f3a".repeat(400); // spills onto overflow pages
        let id_big = s.insert_message(c, false, big.as_bytes(), 50, None).unwrap();
        let id_small = s.insert_message(c, false, b"SMALL-SECRET-91c2", 51, None).unwrap();
        assert!(s.delete_message(id_big).unwrap() && s.delete_message(id_small).unwrap());

        let pages = decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests());
        assert!(contains(&pages, b"keep-007"), "decryptor must see live data");
        let lingers = contains(&pages, b"BIG-SECRET-7f3a") || contains(&pages, b"SMALL-SECRET-91c2");
        if secure {
            assert!(!lingers, "deleted message bytes found in a free page");
        } else {
            assert!(lingers, "control: without secure_delete the test must detect leftovers");
        }
    }
}

#[test]
fn deleting_a_conversation_and_purging_expired_messages_also_zeroes_them() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let s = create(d.path(), &ks);
    let (a, b) = (someone(), someone());
    s.insert_message(a, true, b"CONVO-A-SECRET", 1, None).unwrap();
    s.insert_message(b, true, b"EXPIRED-SECRET", 1, Some(10)).unwrap();
    s.insert_message(b, true, b"NOT-YET-DUE", 1, Some(1_000)).unwrap();
    s.insert_message(b, true, b"FOREVER", 1, None).unwrap();
    assert_eq!(s.delete_conversation(a).unwrap(), 1);
    assert_eq!(s.purge_expired(10).unwrap(), 1);
    let left: Vec<_> = s.messages(b).unwrap().into_iter().map(|m| m.body.to_vec()).collect();
    assert_eq!(left, vec![b"NOT-YET-DUE".to_vec(), b"FOREVER".to_vec()]);
    let pages = decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests());
    assert!(!contains(&pages, b"CONVO-A-SECRET") && !contains(&pages, b"EXPIRED-SECRET"));
    assert!(contains(&pages, b"NOT-YET-DUE"));
}

/// Sets up Alice ↔ Bob and returns Bob's session after the first message.
fn bob_session() -> (Account, Session, Session) {
    let alice = Account::generate_offline();
    let bob = Account::generate_offline();
    let mut keys = MemoryPreKeyStore::new();
    let spk = SignedPreKey::generate(&mut OsRng, &bob, 1);
    let kem = KemPreKey::generate(&mut OsRng, &bob, 2, true);
    let bundle = PreKeyBundle { identity: bob.public_identity(), signed_prekey: spk.public(), kem_prekey: kem.public(), one_time_prekey: None };
    keys.add_signed_prekey(spk);
    keys.add_kem_prekey(kem);
    let mut sa = Session::initiate(&mut OsRng, &alice, &bob.public_identity(), &bundle).unwrap();
    let w = sa.encrypt(b"hi").unwrap();
    let (sb, _) = Session::accept(&mut OsRng, &bob, &mut keys, &alice.public_identity(), &w).unwrap();
    (alice, sa, sb)
}

#[test]
fn old_ratchet_and_ml_kem_keys_are_overwritten_when_a_session_is_saved() {
    for secure in [false, true] {
        let d = tempfile::tempdir().unwrap();
        let ks = SoftwareKeystore::new();
        let s = create(d.path(), &ks);
        s.set_secure_delete_for_tests(secure);
        let (alice, mut sa, mut sb) = bob_session();
        s.save_session(&sb).unwrap();
        assert!(sb.has_waiting_kem_key_for_tests(), "the saved state includes a waiting ML-KEM seed");
        let old_secrets = sb.secrets_for_tests();
        // Other chats saved afterwards, as on a real device: the old row now sits
        // between other rows, so its freed space can't simply be reused.
        for _ in 0..3 {
            let (_, other, _) = bob_session();
            s.save_session(&other).unwrap();
        }
        let before = decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests());
        assert!(old_secrets.iter().all(|k| contains(&before, k)), "decryptor must find the saved keys");
        // Two round trips: new ratchet keys, root keys and chain keys on both sides.
        // One message from Alice is held back each time, so Bob stores skipped
        // keys and his state changes size, as in real use. SQLite then has to
        // move the row instead of overwriting it in place.
        let bob_id = sa.peer().clone();
        for _ in 0..2 {
            let r = sb.encrypt(b"reply").unwrap();
            sa.decrypt(&mut OsRng, &bob_id, &r).unwrap();
            let _held_back = sa.encrypt(b"late").unwrap();
            let m = sa.encrypt(b"msg").unwrap();
            sb.decrypt(&mut OsRng, &alice.public_identity(), &m).unwrap();
        }
        s.save_session(&sb).unwrap();
        let new_secrets = sb.secrets_for_tests();
        assert!(old_secrets.iter().all(|k| !new_secrets.contains(k)), "keys must have changed");

        let pages = decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests());
        assert!(new_secrets.iter().any(|k| contains(&pages, k)), "decryptor must see the live session");
        let lingering = old_secrets.iter().filter(|k| contains(&pages, k.as_slice())).count();
        if secure {
            assert_eq!(lingering, 0, "old ratchet key material found in the database file");
        } else {
            assert!(lingering > 0, "control: without secure_delete the old state is detectable");
        }
        // And the restored session still works.
        let mut back = s.load_session(alice.number()).unwrap().unwrap();
        let m = sa.encrypt(b"after restore").unwrap();
        assert_eq!(back.decrypt(&mut OsRng, &alice.public_identity(), &m).unwrap().as_slice(), b"after restore");
    }
}

#[test]
fn no_journal_or_temp_files_are_left_behind() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let s = create(d.path(), &ks);
    let c = someone();
    for i in 0..20 {
        let id = s.insert_message(c, true, b"x", i, None).unwrap();
        s.delete_message(id).unwrap();
    }
    let mut names: Vec<String> = std::fs::read_dir(d.path()).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    names.sort();
    assert_eq!(names, vec!["undertone.1.db".to_string(), KEYFILE.to_string()]);
}

/* ------------------------- crypto-erasing compaction ---------------------- */

#[test]
fn secure_compact_makes_every_old_copy_undecryptable() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    let c = someone();
    s.insert_message(c, true, b"kept", 1, None).unwrap();
    let doomed = s.insert_message(c, true, b"ERASE-ME", 2, None).unwrap();
    let old_alias = s.current_alias_for_tests();
    // Simulate what flash wear-levelling or a backup might keep: a full old copy.
    let remnant = tempfile::tempdir().unwrap();
    copy_dir(d.path(), remnant.path());

    s.delete_message(doomed).unwrap();
    s.secure_compact(&mut OsRng).unwrap();

    assert_eq!(s.messages(c).unwrap().len(), 1);
    assert!(!ks.has_key(&old_alias), "old hardware key must be destroyed");
    assert_eq!(ks.key_count(), 1);
    assert!(!d.path().join("undertone.1.db").exists());
    assert!(d.path().join("undertone.2.db").exists());
    // The old copy, with the right passphrase on the right device, is now useless.
    assert_eq!(Store::open(remnant.path(), PASS, &ks).unwrap_err(), Error::Unlock);
    // The new file holds no trace of the deleted message.
    let pages = decrypt_every_page(&s.db_path_for_tests(), &s.db_key_for_tests());
    assert!(!contains(&pages, b"ERASE-ME") && contains(&pages, b"kept"));
    drop(s);
    let s = Store::open(d.path(), PASS, &ks).unwrap();
    assert_eq!(s.messages(c).unwrap()[0].body.as_slice(), b"kept");
}

#[test]
fn change_passphrase_rotates_everything() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    let c = someone();
    s.insert_message(c, true, b"m", 1, None).unwrap();
    assert_eq!(s.change_passphrase(&mut OsRng, "wrong current", "x", FAST).unwrap_err(), Error::Unlock);
    s.change_passphrase(&mut OsRng, PASS, "a new passphrase", FAST).unwrap();
    drop(s);
    assert_eq!(Store::open(d.path(), PASS, &ks).unwrap_err(), Error::Unlock);
    let s = Store::open(d.path(), "a new passphrase", &ks).unwrap();
    assert_eq!(s.messages(c).unwrap().len(), 1);
    assert_eq!(ks.key_count(), 1);
}

#[test]
fn a_crash_at_any_point_of_rotation_never_loses_data_or_locks_out() {
    for point in [CrashAfter::PendingWritten, CrashAfter::Exported, CrashAfter::Switched] {
        let d = tempfile::tempdir().unwrap();
        let ks = SoftwareKeystore::new();
        let c = someone();
        let old_alias;
        {
            let mut s = create(d.path(), &ks);
            s.insert_message(c, true, b"survives", 1, None).unwrap();
            old_alias = s.current_alias_for_tests();
            s.fail_rotation_at(point);
            assert!(s.secure_compact(&mut OsRng).is_err(), "{point:?}");
        } // "crash": the process dies here
        let s = Store::open(d.path(), PASS, &ks).unwrap();
        assert_eq!(s.messages(c).unwrap()[0].body.as_slice(), b"survives", "{point:?}");
        assert_eq!(ks.key_count(), 1, "{point:?}: exactly one hardware key must remain");
        let committed = point == CrashAfter::Switched;
        assert_eq!(ks.has_key(&old_alias), !committed, "{point:?}");
        let dbs: Vec<_> = std::fs::read_dir(d.path())
            .unwrap()
            .filter_map(|e| e.unwrap().file_name().into_string().ok())
            .filter(|n| n.ends_with(".db"))
            .collect();
        assert_eq!(dbs, vec![if committed { "undertone.2.db".to_string() } else { "undertone.1.db".to_string() }], "{point:?}");
        drop(s);
        // And a later rotation works normally.
        let mut s = Store::open(d.path(), PASS, &ks).unwrap();
        s.secure_compact(&mut OsRng).unwrap();
        assert_eq!(s.messages(c).unwrap().len(), 1);
    }
}

/* ------------------------------ data model -------------------------------- */

#[test]
fn contacts_round_trip_and_delete_cascades() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    let (_alice, sa, _sb) = bob_session();
    let peer = sa.peer().clone();
    let c = Contact { identity: peer.clone(), name: "Bob".into(), verified: true, disappear_after_secs: Some(3600) };
    s.save_contact(&c).unwrap();
    s.save_session(&sa).unwrap();
    s.insert_message(peer.account, true, b"x", 1, None).unwrap();
    assert_eq!(s.contact(peer.account).unwrap().unwrap(), c);
    s.delete_contact(peer.account).unwrap();
    assert!(s.contact(peer.account).unwrap().is_none());
    assert!(s.load_session(peer.account).unwrap().is_none());
    assert!(s.messages(peer.account).unwrap().is_empty());
}

#[test]
fn first_message_is_accepted_atomically_from_the_database() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    let bob = Account::generate_offline();
    let alice = Account::generate_offline();
    let mallory = Account::generate_offline();
    s.save_account(&bob).unwrap();
    let spk = SignedPreKey::generate(&mut OsRng, &bob, 1);
    let kem = KemPreKey::generate(&mut OsRng, &bob, 2, false);
    let opk = OneTimePreKey::generate(&mut OsRng, 3);
    s.add_signed_prekey(&spk).unwrap();
    s.add_kem_prekey(&kem).unwrap();
    s.add_kem_prekey(&KemPreKey::generate(&mut OsRng, &bob, 99, true)).unwrap();
    s.add_one_time_prekey(&opk).unwrap();
    let bundle = PreKeyBundle {
        identity: bob.public_identity(),
        signed_prekey: spk.public(),
        kem_prekey: kem.public(),
        one_time_prekey: Some(opk.public()),
    };
    let mut sa = Session::initiate(&mut OsRng, &alice, &bob.public_identity(), &bundle).unwrap();
    let w = sa.encrypt(b"first").unwrap();

    // Wrong sender: nothing is consumed.
    assert!(s.receive_first_message(&mut OsRng, &bob, &mallory.public_identity(), &w).is_err());
    assert!(s.one_time_prekey(3).unwrap().is_some() && s.kem_prekey(2).unwrap().is_some());

    let (_session, pt) = s.receive_first_message(&mut OsRng, &bob, &alice.public_identity(), &w).unwrap();
    assert_eq!(pt.as_slice(), b"first");
    assert!(s.one_time_prekey(3).unwrap().is_none(), "one-time X25519 prekey consumed");
    assert!(s.kem_prekey(2).unwrap().is_none(), "one-time KEM prekey consumed");
    assert!(s.kem_prekey(99).unwrap().is_some(), "last-resort KEM prekey kept");
    assert!(s.load_session(alice.number()).unwrap().is_some(), "session saved in the same transaction");
    assert_eq!(s.receive_first_message(&mut OsRng, &bob, &alice.public_identity(), &w).unwrap_err(), Error::Replay);

    // Survives a restart.
    drop(s);
    let s = Store::open(d.path(), PASS, &ks).unwrap();
    let mut sb = s.load_session(alice.number()).unwrap().unwrap();
    let m = sa.encrypt(b"second").unwrap();
    assert_eq!(sb.decrypt(&mut OsRng, &alice.public_identity(), &m).unwrap().as_slice(), b"second");
}

/* ------------------------ lock and background ------------------------ */

#[test]
fn background_wipes_the_cached_passphrase_key_but_keeps_the_database_usable() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    let c = someone();
    assert!(s.has_cached_passphrase_key());
    s.on_background();
    assert!(!s.has_cached_passphrase_key());
    assert!(s.cached_key_was_wiped_to_zero(), "buffer must be zeroed, not just dropped");
    // Messages can still be stored and read while in the background.
    s.insert_message(c, false, b"arrived in background", 5, None).unwrap();
    assert_eq!(s.messages(c).unwrap().len(), 1);
    // Compaction now needs the passphrase; a wrong one is refused.
    assert_eq!(s.secure_compact(&mut OsRng).unwrap_err(), Error::PassphraseRequired);
    assert_eq!(s.secure_compact_with_passphrase(&mut OsRng, "wrong").unwrap_err(), Error::Unlock);
    s.secure_compact_with_passphrase(&mut OsRng, PASS).unwrap();
    assert!(!s.has_cached_passphrase_key(), "the key must not be cached again in the background");
    assert_eq!(s.messages(c).unwrap().len(), 1);
    assert_eq!(ks.key_count(), 1);
}

#[test]
fn lock_wipes_everything_and_needs_both_factors_again() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let c = someone();
    let s = create(d.path(), &ks);
    s.insert_message(c, true, b"before lock", 1, None).unwrap();
    let locked = s.lock();
    // The database is closed: no journal, nothing held open.
    assert!(!d.path().join("undertone.1.db-journal").exists());
    assert_eq!(locked.unlock("wrong", &ks).unwrap_err(), Error::Unlock);
    assert_eq!(locked.unlock(PASS, &SoftwareKeystore::new()).unwrap_err(), Error::Unlock);
    let s = locked.unlock(PASS, &ks).unwrap();
    assert!(s.has_cached_passphrase_key());
    assert_eq!(s.messages(c).unwrap()[0].body.as_slice(), b"before lock");
}

#[test]
fn compaction_in_the_foreground_keeps_the_cache() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(d.path(), &ks);
    s.secure_compact(&mut OsRng).unwrap();
    assert!(s.has_cached_passphrase_key());
    s.secure_compact(&mut OsRng).unwrap();
}

#[test]
fn a_planted_wal_file_is_removed_before_sqlite_reads_it() {
    // RUSTSEC-2026-0459: a crafted -wal next to the database can make SQLite
    // return stale memory. We never use WAL, so any -wal/-shm here was planted.
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let c = someone();
    {
        let s = create(d.path(), &ks);
        s.insert_message(c, true, b"kept", 1, None).unwrap();
    }
    let wal = d.path().join("undertone.1.db-wal");
    let shm = d.path().join("undertone.1.db-shm");
    std::fs::write(&wal, vec![0x37u8; 8192]).unwrap();
    std::fs::write(&shm, vec![0x18u8; 32768]).unwrap();
    let s = Store::open(d.path(), PASS, &ks).unwrap();
    assert!(!wal.exists() && !shm.exists(), "planted WAL files must be removed");
    assert_eq!(s.messages(c).unwrap()[0].body.as_slice(), b"kept");
}

#[test]
fn contact_list_and_contact_keys_round_trip() {
    let d = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    assert!(!Store::<SoftwareKeystore>::exists(d.path()));
    let mut s = create(d.path(), &ks);
    assert!(Store::<SoftwareKeystore>::exists(d.path()));
    let (b, c) = (Account::generate_offline(), Account::generate_offline());
    for (a, name) in [(&b, "Bob"), (&c, "Carol")] {
        s.save_contact(&Contact { identity: a.public_identity(), name: name.into(), verified: false, disappear_after_secs: None }).unwrap();
        s.save_contact_key(a.number(), &a.signed_kem_public_key()).unwrap();
    }
    let names: Vec<String> = s.contacts().unwrap().into_iter().map(|c| c.name).collect();
    assert_eq!(names, vec!["Bob".to_string(), "Carol".to_string()]);
    assert!(s.contact_key(b.number()).unwrap().unwrap() == b.signed_kem_public_key());
    s.delete_contact(b.number()).unwrap();
    assert!(s.contact_key(b.number()).unwrap().is_none());
    assert_eq!(s.contacts().unwrap().len(), 1);
}

/* ---------------------------- schema version 2 ---------------------------- */

#[test]
fn a_version_1_database_is_upgraded_in_place() {
    let dir = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let c = someone();
    {
        let s = create(dir.path(), &ks);
        s.insert_message(c, false, b"old message", 10, None).unwrap();
        // Turn it back into a version-1 database.
        s.conn
            .execute_batch(
                "DROP INDEX messages_by_uid;
                 ALTER TABLE messages DROP COLUMN uid; ALTER TABLE messages DROP COLUMN reply_to;
                 ALTER TABLE messages DROP COLUMN status; ALTER TABLE messages DROP COLUMN edited;
                 ALTER TABLE messages DROP COLUMN my_reaction; ALTER TABLE messages DROP COLUMN their_reaction;
                 ALTER TABLE messages DROP COLUMN read; DROP TABLE contact_extra; DROP TABLE notes;
                 UPDATE meta SET v = 1 WHERE k = 'schema_version';",
            )
            .unwrap();
    }
    let s = Store::open(dir.path(), PASS, &ks).unwrap();
    let m = s.messages(c).unwrap();
    assert_eq!(m.len(), 1);
    assert_eq!(&m[0].body[..], b"old message");
    assert!(m[0].uid.is_none() && m[0].read && m[0].status == 0);
    let v: i64 = s.conn.query_row("SELECT v FROM meta WHERE k = 'schema_version'", [], |r| r.get(0)).unwrap();
    assert_eq!(v, 3, "upgraded through every version");
    s.set_pinned(c, true).unwrap(); // the new table exists
    s.set_blocked(c, true).unwrap(); // and its version-3 columns
}

#[test]
fn ids_edits_deletes_receipts_reactions_unread_search_pins() {
    let dir = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let s = create(dir.path(), &ks);
    let (alice, bob) = (someone(), someone());
    let msg = |contact, outgoing, body: &'static [u8], uid: u8, reply: Option<u8>, read| NewMessage {
        contact,
        outgoing,
        body,
        at: 100,
        expires_at: None,
        uid: Some([uid; 16]),
        reply_to: reply.map(|r| [r; 16]),
        read,
    };
    s.insert_chat_message(&msg(alice, true, b"hello Alice", 1, None, true)).unwrap();
    s.insert_chat_message(&msg(alice, false, b"hi! Lunch tomorrow?", 2, Some(1), false)).unwrap();
    s.insert_chat_message(&msg(alice, false, b"or dinner", 3, None, false)).unwrap();
    s.insert_chat_message(&msg(bob, false, b"LUNCH plans?", 4, None, false)).unwrap();

    // Reply link and lookups by id, with the sender side checked.
    let m = s.message_by_uid(alice, &[2; 16], false).unwrap().unwrap();
    assert_eq!(m.reply_to, Some([1; 16]));
    assert!(s.message_by_uid(alice, &[2; 16], true).unwrap().is_none(), "wrong side");
    assert!(s.message_by_uid(bob, &[2; 16], false).unwrap().is_none(), "wrong chat");

    // Edits only touch the sender's own message.
    assert!(!s.edit_message(alice, &[2; 16], true, b"forged").unwrap());
    assert!(s.edit_message(alice, &[2; 16], false, b"hi! Lunch on Friday?").unwrap());
    let m = s.message_by_uid(alice, &[2; 16], false).unwrap().unwrap();
    assert!(m.edited && &m.body[..] == b"hi! Lunch on Friday?");

    // Receipts only raise the status.
    s.raise_status(alice, &[[1; 16]], 2).unwrap();
    s.raise_status(alice, &[[1; 16]], 1).unwrap();
    assert_eq!(s.message_by_uid(alice, &[1; 16], true).unwrap().unwrap().status, 2);

    // Reactions.
    s.set_reaction(alice, &[1; 16], false, Some("👍")).unwrap();
    s.set_reaction(alice, &[2; 16], true, Some("❤️")).unwrap();
    assert_eq!(s.message_by_uid(alice, &[1; 16], true).unwrap().unwrap().their_reaction.as_deref(), Some("👍"));
    s.set_reaction(alice, &[2; 16], true, None).unwrap();
    assert!(s.message_by_uid(alice, &[2; 16], false).unwrap().unwrap().my_reaction.is_none());

    // Unread counts and marking read.
    let mut counts = s.unread_counts().unwrap();
    counts.sort_by_key(|(a, _)| a.as_u64());
    assert_eq!(counts.iter().map(|(_, n)| *n).sum::<u32>(), 3);
    let mut read = s.mark_read(alice).unwrap();
    read.sort();
    assert_eq!(read, vec![[2; 16], [3; 16]]);
    assert!(s.mark_read(alice).unwrap().is_empty());
    assert_eq!(s.unread_counts().unwrap(), vec![(bob, 1)]);

    // Search across chats, case-insensitive; last message per chat.
    assert_eq!(s.search_messages("lunch", 10).unwrap().len(), 2);
    assert!(s.search_messages("   ", 10).unwrap().is_empty());
    let mut last: Vec<_> = s.last_messages().unwrap().into_iter().map(|m| m.uid.unwrap()[0]).collect();
    last.sort();
    assert_eq!(last, vec![3, 4]);

    // Delete for everyone: only the sender's own message, and it's gone.
    assert!(!s.delete_message_by_uid(alice, &[3; 16], true).unwrap());
    assert!(s.delete_message_by_uid(alice, &[3; 16], false).unwrap());
    assert!(s.message_by_uid(alice, &[3; 16], false).unwrap().is_none());

    // Pins, shared names, settings.
    s.set_pinned(alice, true).unwrap();
    s.set_profile_name(alice, Some("Alice W.")).unwrap();
    s.set_profile_name(bob, Some("Bob")).unwrap();
    let mut extras = s.contact_extras().unwrap();
    extras.sort_by_key(|(a, _, _)| a.as_u64());
    assert!(extras.contains(&(alice, true, Some("Alice W.".into()))) && extras.contains(&(bob, false, Some("Bob".into()))));
    s.set_setting("display_name", b"Me").unwrap();
    assert_eq!(s.setting("display_name").unwrap().as_deref(), Some(&b"Me"[..]));
    assert!(s.setting("missing").unwrap().is_none());
}

#[test]
fn archive_block_notes_and_drafts() {
    let dir = tempfile::tempdir().unwrap();
    let ks = SoftwareKeystore::new();
    let mut s = create(dir.path(), &ks);
    let a = someone();
    assert!(!s.is_blocked(a).unwrap());
    s.set_blocked(a, true).unwrap();
    s.set_archived(a, true).unwrap();
    s.set_pinned(a, true).unwrap();
    let f = s.contact_flags().unwrap();
    assert_eq!(f, vec![ContactFlags { account: a, pinned: true, profile_name: None, archived: true, blocked: true }]);
    assert!(s.is_blocked(a).unwrap());
    s.set_blocked(a, false).unwrap();
    assert!(!s.is_blocked(a).unwrap());

    let n1 = s.add_note(b"buy milk", 5).unwrap();
    s.add_note(b"door code 4711", 6).unwrap();
    assert_eq!(s.notes().unwrap().len(), 2);
    assert!(s.delete_note(n1).unwrap());
    let notes = s.notes().unwrap();
    assert_eq!((&notes[0].1[..], notes[0].2), (&b"door code 4711"[..], 6));

    s.set_draft(a, "half-written").unwrap();
    assert_eq!(s.draft(a).unwrap().as_deref(), Some("half-written"));
    s.set_draft(a, "").unwrap();
    assert!(s.draft(a).unwrap().is_none());
    s.set_draft(a, "again").unwrap();
    s.delete_contact(a).unwrap();
    assert!(s.draft(a).unwrap().is_none(), "deleting a contact deletes its draft");
    assert!(s.contact_flags().unwrap().is_empty());
}
