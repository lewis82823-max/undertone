use std::sync::Arc;

use undertone_core::account::Account;
use undertone_core::sealed_sender::{self, VerifiedRecipient};
use undertone_transport::shaper::COVER_MARKER;

use super::*;
use crate::enclave::soft::SoftEnclave;

const PASS: &[u8] = b"correct horse battery staple";

struct Phone {
    engine: Arc<Engine>,
    _dir: tempfile::TempDir,
    enclave: Arc<SoftEnclave>,
}

fn phone() -> Phone {
    let dir = tempfile::tempdir().unwrap();
    let enclave = Arc::new(SoftEnclave::default());
    let engine = Engine::new(dir.path().to_string_lossy().into_owned(), enclave.clone()).unwrap();
    assert!(!engine.has_account());
    engine.create_account(PASS.to_vec()).unwrap();
    Phone { engine, _dir: dir, enclave }
}

fn texts(p: &Phone, with: &str) -> Vec<(bool, String)> {
    p.engine.messages(with.to_string()).unwrap().into_iter().map(|m| (m.outgoing, m.text)).collect()
}

#[test]
fn two_phones_exchange_invites_and_messages_both_ways() {
    let (alice, bob) = (phone(), phone());
    let (a_num, b_num) = (alice.engine.account_number().unwrap(), bob.engine.account_number().unwrap());
    let a_invite = alice.engine.invite_code().unwrap();
    assert!(a_invite.starts_with("UT1-"));
    // Both add each other at once: a simultaneous start, settled by the tie-break.
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    bob.engine.add_contact(a_invite, "Alice".into()).unwrap();
    // Safety numbers match on both phones.
    assert_eq!(alice.engine.safety_number(b_num.clone()).unwrap(), bob.engine.safety_number(a_num.clone()).unwrap());

    let a_to_b = |t: &str| {
        let env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), t.as_bytes()).unwrap();
        assert_eq!(bob.engine.ingest_for_tests(&env).map(|a| a.to_string()), Some(a_num.clone()), "{t}");
    };
    let b_to_a = |t: &str| {
        let env = bob.engine.compose(AccountNumber::parse(&a_num).unwrap(), t.as_bytes()).unwrap();
        assert_eq!(alice.engine.ingest_for_tests(&env).map(|a| a.to_string()), Some(b_num.clone()), "{t}");
    };
    // Both send their first messages before hearing from the other.
    let b_first = bob.engine.compose(AccountNumber::parse(&a_num).unwrap(), b"bob first").unwrap();
    a_to_b("alice first");
    assert_eq!(alice.engine.ingest_for_tests(&b_first).map(|a| a.to_string()), Some(b_num.clone()));
    for i in 0..5 {
        b_to_a(&format!("b{i}"));
        a_to_b(&format!("a{i}"));
    }
    assert_eq!(texts(&bob, &a_num).len(), 12);
    assert_eq!(texts(&alice, &b_num).len(), 12);
    assert!(texts(&bob, &a_num).contains(&(false, "alice first".into())));
    assert!(texts(&alice, &b_num).contains(&(false, "bob first".into())));
}

#[test]
fn cover_strangers_and_tampering_are_dropped_silently() {
    let (alice, bob) = (phone(), phone());
    let b_num = bob.engine.account_number().unwrap();
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    bob.engine.add_contact(alice.engine.invite_code().unwrap(), "Alice".into()).unwrap();
    // Cover from a real contact: dropped.
    let (alice_acct, bob_recipient) = {
        let ga = guard(&alice.engine.state);
        let a = ga.as_ref().unwrap();
        let gb = guard(&bob.engine.state);
        let b = gb.as_ref().unwrap();
        (a.account.clone(), VerifiedRecipient::new(&b.account.public_identity(), &b.account.signed_kem_public_key()).unwrap())
    };
    let cover = sealed_sender::seal(&alice_acct, &bob_recipient, &[COVER_MARKER]).unwrap();
    assert_eq!(bob.engine.ingest_for_tests(&cover), None);
    // A stranger (not a contact): dropped.
    let stranger = Account::generate_offline();
    let env = sealed_sender::seal(&stranger, &bob_recipient, b"\x02hello").unwrap();
    assert_eq!(bob.engine.ingest_for_tests(&env), None);
    // Tampered: dropped, and the real message still works afterwards.
    let mut env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"hi").unwrap();
    env[2000] ^= 1;
    assert_eq!(bob.engine.ingest_for_tests(&env), None);
    let env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"hi again").unwrap();
    assert!(bob.engine.ingest_for_tests(&env).is_some());
    assert_eq!(texts(&bob, &alice.engine.account_number().unwrap()), vec![(false, "hi again".into())]);
}

#[test]
fn lock_unlock_wrong_passphrase_and_wrong_phone() {
    let p = phone();
    let num = p.engine.account_number().unwrap();
    p.engine.lock();
    assert!(!p.engine.is_unlocked());
    assert!(matches!(p.engine.account_number(), Err(UndertoneError::Locked)));
    assert!(matches!(p.engine.unlock(b"wrong".to_vec()), Err(UndertoneError::Unlock)));
    // Same files, another phone's Secure Enclave: refused.
    let other = Engine::new(p._dir.path().to_string_lossy().into_owned(), Arc::new(SoftEnclave::default())).unwrap();
    assert!(matches!(other.unlock(PASS.to_vec()), Err(UndertoneError::Unlock)));
    p.engine.unlock(PASS.to_vec()).unwrap();
    assert_eq!(p.engine.account_number().unwrap(), num);
    assert!(matches!(p.engine.create_account(PASS.to_vec()), Err(UndertoneError::AlreadyExists)));
    let _ = &p.enclave;
}

#[test]
fn invites_are_validated() {
    let (alice, bob) = (phone(), phone());
    let code = bob.engine.invite_code().unwrap();
    // Our own invite, garbage, a truncated or edited code: all refused.
    assert!(alice.engine.add_contact(alice.engine.invite_code().unwrap(), "me".into()).is_err());
    assert!(alice.engine.add_contact("hello".into(), "x".into()).is_err());
    assert!(alice.engine.add_contact(code[..code.len() - 10].to_string(), "x".into()).is_err());
    let mut edited = code.clone().into_bytes();
    let i = edited.len() / 2;
    edited[i] = if edited[i] == b'A' { b'B' } else { b'A' };
    assert!(alice.engine.add_contact(String::from_utf8(edited).unwrap(), "x".into()).is_err());
    // Whitespace from copy/paste is fine.
    let spaced = code.chars().enumerate().flat_map(|(i, c)| if i % 64 == 63 { vec![c, '\n'] } else { vec![c] }).collect::<String>();
    let c = alice.engine.add_contact(spaced, "Bob\u{0007}".into()).unwrap();
    assert_eq!(c.name, "Bob", "control characters stripped from names");
    assert!(!c.verified);
}

#[test]
fn disappearing_messages_expire_and_contacts_can_be_deleted() {
    let (alice, bob) = (phone(), phone());
    let b_num = bob.engine.account_number().unwrap();
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    alice.engine.set_disappearing(b_num.clone(), Some(0)).unwrap(); // expires immediately
    alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"gone").unwrap();
    assert!(texts(&alice, &b_num).is_empty(), "expired messages are purged before listing");
    alice.engine.set_disappearing(b_num.clone(), None).unwrap();
    alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"stays").unwrap();
    assert_eq!(texts(&alice, &b_num), vec![(true, "stays".into())]);
    alice.engine.set_verified(b_num.clone(), true).unwrap();
    assert!(alice.engine.contacts().unwrap()[0].verified);
    alice.engine.delete_contact(b_num.clone()).unwrap();
    assert!(alice.engine.contacts().unwrap().is_empty());
    assert!(alice.engine.messages(b_num).unwrap().is_empty());
}

#[test]
fn too_long_messages_are_refused_before_anything_changes() {
    let (alice, bob) = (phone(), phone());
    let b_num = bob.engine.account_number().unwrap();
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    let r = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), &vec![b'x'; 5000]);
    assert!(matches!(r, Err(UndertoneError::TooLong)));
    assert!(texts(&alice, &b_num).is_empty());
    // send_message without Tor running: refused, nothing recorded.
    assert!(matches!(alice.engine.send_message(b_num.clone(), b"hi".to_vec(), None), Err(UndertoneError::NotConnected)));
    assert!(texts(&alice, &b_num).is_empty());
}

#[test]
fn contacts_by_number_through_the_directory_and_first_contact_from_strangers() {
    let (alice, bob) = (phone(), phone());
    let (a_num, b_num) = (alice.engine.account_number().unwrap(), bob.engine.account_number().unwrap());
    // Bob's published bundle, with one-time keys, as the relay would serve it.
    let bob_dir = bob.engine.directory_bundle_for_tests(true);
    let opk_id = bob_dir.bundle.one_time_prekey.as_ref().unwrap().id;
    let kem_id = bob_dir.bundle.kem_prekey.id;
    assert!(opk_id > 1 && kem_id > 1 && !bob_dir.bundle.kem_prekey.last_resort);
    let c = alice.engine.add_contact_from_directory_for_tests(&bob_dir, "Bob").unwrap();
    assert!(!c.verified, "directory contacts start unverified");
    assert_eq!(c.account_number, b_num);

    // Alice writes first; Bob has never heard of her.
    let env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"hi bob, it's alice").unwrap();
    let got = bob.engine.ingest_full_for_tests(&env).unwrap();
    assert!(got.new_contact && got.from.to_string() == a_num);
    let added = bob.engine.contacts().unwrap();
    assert_eq!(added.len(), 1);
    assert!(!added[0].verified && added[0].name.starts_with("New contact ·"));
    assert_eq!(texts(&bob, &a_num), vec![(false, "hi bob, it's alice".into())]);
    {
        // The one-time keys Alice used are gone from Bob's phone.
        let g = guard(&bob.engine.state);
        let u = g.as_ref().unwrap();
        assert!(u.store.one_time_prekey(opk_id).unwrap().is_none());
        assert!(u.store.kem_prekey(kem_id).unwrap().is_none());
        assert!(u.store.kem_prekey(LAST_RESORT_KEM_ID).unwrap().is_some(), "last resort stays");
    }
    // The same envelope again (a replay) does nothing.
    assert!(bob.engine.ingest_full_for_tests(&env).is_none());

    // Bob can't answer until he has Alice's Sealed Sender key.
    assert!(matches!(bob.engine.compose(AccountNumber::parse(&a_num).unwrap(), b"x"), Err(UndertoneError::UnknownContact)));
    // A lookup that returns someone else's keys is refused; Alice's own is accepted.
    let mallory = phone();
    assert!(!bob.engine.learn_key_for_tests(&mallory.engine.directory_bundle_for_tests(false)));
    assert!(bob.engine.learn_key_for_tests(&alice.engine.directory_bundle_for_tests(false)));
    let reply = bob.engine.compose(AccountNumber::parse(&a_num).unwrap(), b"hello alice").unwrap();
    let got = alice.engine.ingest_full_for_tests(&reply).unwrap();
    assert!(!got.new_contact);
    assert_eq!(texts(&alice, &b_num), vec![(true, "hi bob, it's alice".into()), (false, "hello alice".into())]);
    // And on: the session keeps going both ways.
    let env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"again").unwrap();
    assert!(!bob.engine.ingest_full_for_tests(&env).unwrap().new_contact);

    // Last-resort only (no one-time keys left) still works for a new person.
    let carol = phone();
    carol.engine.add_contact_from_directory_for_tests(&bob.engine.directory_bundle_for_tests(false), "Bob").unwrap();
    let env = carol.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"from carol").unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).unwrap().new_contact);
    // A bundle with a broken signature is refused.
    let mut bad = alice.engine.directory_bundle_for_tests(false);
    bad.bundle.signed_prekey.id ^= 1;
    assert!(matches!(carol.engine.add_contact_from_directory_for_tests(&bad, "x"), Err(UndertoneError::NotFound)));
    // add_contact_by_number needs Tor.
    assert!(matches!(carol.engine.add_contact_by_number(a_num.clone(), "A".into()), Err(UndertoneError::NotConnected)));
    assert!(matches!(carol.engine.add_contact_by_number("12".into(), "A".into()), Err(UndertoneError::NotFound)));
}

#[test]
fn traffic_mode_can_be_set_locked_or_unlocked() {
    let p = phone();
    assert_eq!(p.engine.traffic_mode(), TrafficMode::Normal);
    p.engine.set_traffic_mode(TrafficMode::Fast);
    assert_eq!(p.engine.traffic_mode(), TrafficMode::Fast);
    p.engine.lock();
    p.engine.set_traffic_mode(TrafficMode::LowData);
    assert_eq!(p.engine.traffic_mode(), TrafficMode::LowData);
    assert_eq!(TrafficMode::Fast.profile(), TrafficProfile::FAST);
}

#[test]
fn security_report_finds_the_database_encrypted_and_owner_key_is_hex() {
    let p = phone();
    let report = p.engine.security_report();
    let db = report.iter().find(|c| c.title == "Database encrypted").unwrap();
    assert!(db.passed, "{}", db.detail);
    assert!(report.iter().find(|c| c.title == "No leftover journal files").unwrap().passed);
    assert!(!report.iter().find(|c| c.title == "Tor connected (onion only)").unwrap().passed, "no Tor in tests");
    let key = p.engine.owner_key().unwrap();
    assert_eq!(key.len(), 144);
    assert!(key.chars().all(|c| c.is_ascii_hexdigit()));
    // Owner requests need Tor.
    assert!(matches!(p.engine.relay_status(), Err(UndertoneError::NotConnected)));
    // A planted plain SQLite file is caught.
    std::fs::write(p._dir.path().join("undertone.99.db"), b"SQLite format 3\0rest").unwrap();
    assert!(!p.engine.security_report().iter().find(|c| c.title == "Database encrypted").unwrap().passed);
}

#[test]
fn privacy_settings_block_strangers_and_set_default_timers() {
    let (alice, bob) = (phone(), phone());
    let b_num = bob.engine.account_number().unwrap();
    // Bob refuses new people: Alice's first message leaves no trace.
    bob.engine.set_accept_new_contacts(false);
    alice.engine.add_contact_from_directory_for_tests(&bob.engine.directory_bundle_for_tests(false), "Bob").unwrap();
    let env = alice.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"hello?").unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).is_none());
    assert!(bob.engine.contacts().unwrap().is_empty(), "no contact created");
    // Bob opens up, with a default 1-hour timer for new chats.
    bob.engine.set_accept_new_contacts(true);
    bob.engine.set_default_disappearing(Some(3600));
    let carol = phone();
    carol.engine.add_contact_from_directory_for_tests(&bob.engine.directory_bundle_for_tests(false), "Bob").unwrap();
    let env = carol.engine.compose(AccountNumber::parse(&b_num).unwrap(), b"hi from carol").unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).unwrap().new_contact);
    assert_eq!(bob.engine.contacts().unwrap()[0].disappear_after_secs, Some(3600));
    // Contacts Bob adds himself get the default too.
    let dave = phone();
    let c = bob.engine.add_contact_from_directory_for_tests(&dave.engine.directory_bundle_for_tests(false), "Dave").unwrap();
    assert_eq!(c.disappear_after_secs, Some(3600));
}

#[test]
fn a_panic_in_the_background_is_recorded_not_fatal() {
    let p = phone();
    p.engine.clear_last_error();
    assert!(p.engine.last_error().is_none());
    // A background task panics: the task ends, the engine keeps working.
    let h = p.engine.runtime.spawn(async { panic!("test panic from a background task") });
    assert!(p.engine.runtime.block_on(h).is_err());
    let e = p.engine.last_error().unwrap();
    assert!(e.contains("test panic from a background task") && e.contains("tests.rs"), "{e}");
    assert!(p.engine.account_number().is_ok(), "still works");
    p.engine.clear_last_error();
    assert!(p.engine.last_error().is_none());
}

/// Regression: relay requests from the app's (non-Tokio) threads crashed the app
/// because the time limit was created outside the runtime.
#[test]
fn time_limited_calls_work_from_app_threads() {
    let p = phone();
    let e = p.engine.clone();
    // A plain thread, like Swift's: no Tokio context.
    let r = std::thread::spawn(move || {
        let done = e.block_on_limited(std::time::Duration::from_secs(5), async { 7 });
        let hung = e.block_on_limited(std::time::Duration::from_millis(50), std::future::pending::<()>());
        (done.ok(), hung.is_err())
    })
    .join()
    .unwrap();
    assert_eq!(r, (Some(7), true));
    // (Another test panics on purpose; only this call's kind of panic matters.)
    assert!(!p.engine.last_error().unwrap_or_default().contains("reactor"), "no runtime panic recorded");
}

#[test]
fn replies_receipts_edits_deletes_reactions_names_unread_search_pins() {
    use crate::content::{Content, uid_from_hex};
    use zeroize::Zeroizing;
    let (alice, bob) = (phone(), phone());
    let (a_num, b_num) = (alice.engine.account_number().unwrap(), bob.engine.account_number().unwrap());
    let (a, b) = (AccountNumber::parse(&a_num).unwrap(), AccountNumber::parse(&b_num).unwrap());
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    bob.engine.add_contact(alice.engine.invite_code().unwrap(), "Alice".into()).unwrap();

    // Alice → Bob; Bob's phone answers with a delivery receipt automatically.
    let (uid1, env) = alice.engine.compose_text(b, b"lunch tomorrow?", None).unwrap();
    let got = bob.engine.ingest_full_for_tests(&env).unwrap();
    assert!(got.is_message);
    let receipt = got.reply.unwrap(); // delivery receipt
    assert!(!alice.engine.ingest_full_for_tests(&receipt).unwrap().is_message, "a receipt is an update, not a message");
    let mine = alice.engine.messages(b_num.clone()).unwrap();
    assert_eq!(mine[0].status, 1, "✓✓ delivered");
    assert_eq!(uid_from_hex(mine[0].uid.as_deref().unwrap()), Some(uid1));

    // Bob replies to it: Alice sees what it answers.
    let (_, env) = bob.engine.compose_text(a, b"yes, 12:30", Some(uid1)).unwrap();
    alice.engine.ingest_full_for_tests(&env).unwrap();
    let m = alice.engine.messages(b_num.clone()).unwrap();
    let reply = m.iter().find(|x| x.text == "yes, 12:30").unwrap();
    assert_eq!(reply.reply_preview.as_deref(), Some("lunch tomorrow?"));

    // Unread on Alice's side until she opens the chat.
    assert_eq!(alice.engine.contacts().unwrap()[0].unread, 1);
    alice.engine.mark_read(b_num.clone()).unwrap();
    assert_eq!(alice.engine.contacts().unwrap()[0].unread, 0);

    // Alice edits her message and reacts to Bob's; Bob sees both.
    let edit = alice.engine.seal_for(b, &Content::Edit { target: uid1, text: Zeroizing::new(b"lunch on Friday?".to_vec()) }, Some((uid1, true))).unwrap();
    assert!(!bob.engine.ingest_full_for_tests(&edit).unwrap().is_message);
    let bobs = bob.engine.messages(a_num.clone()).unwrap();
    let edited = bobs.iter().find(|x| x.uid.as_deref().and_then(uid_from_hex) == Some(uid1)).unwrap();
    assert!(edited.edited && edited.text == "lunch on Friday?");
    let bob_reply_uid = uid_from_hex(bobs.iter().find(|x| x.outgoing).unwrap().uid.as_deref().unwrap()).unwrap();
    let react = alice.engine.seal_for(b, &Content::React { target: bob_reply_uid, emoji: Some("👍".into()) }, None).unwrap();
    bob.engine.ingest_full_for_tests(&react).unwrap();
    let r = bob.engine.messages(a_num.clone()).unwrap().into_iter().find(|x| x.outgoing).unwrap();
    assert_eq!(r.their_reaction.as_deref(), Some("👍"));

    // Alice can't delete Bob's message on his phone; she can delete her own.
    let forged = alice.engine.seal_for(b, &Content::Delete { target: bob_reply_uid }, None).unwrap();
    bob.engine.ingest_full_for_tests(&forged).unwrap();
    assert!(bob.engine.messages(a_num.clone()).unwrap().iter().any(|x| x.outgoing), "Bob's message survives");
    let del = alice.engine.seal_for(b, &Content::Delete { target: uid1 }, Some((uid1, true))).unwrap();
    bob.engine.ingest_full_for_tests(&del).unwrap();
    assert!(!bob.engine.messages(a_num.clone()).unwrap().iter().any(|x| !x.outgoing), "Alice's message is gone");

    // Shared names.
    let name = alice.engine.seal_for(b, &Content::Profile { name: Some("Alice W.".into()) }, None).unwrap();
    bob.engine.ingest_full_for_tests(&name).unwrap();
    assert_eq!(bob.engine.contacts().unwrap()[0].shared_name.as_deref(), Some("Alice W."));

    // Search and pins.
    let (_, env) = alice.engine.compose_text(b, b"see you at the cafe", None).unwrap();
    bob.engine.ingest_full_for_tests(&env).unwrap();
    let hits = bob.engine.search("CAFE".into()).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].contact_name, "Alice");
    let carol = phone();
    bob.engine.add_contact(carol.engine.invite_code().unwrap(), "Carol".into()).unwrap();
    assert_eq!(bob.engine.contacts().unwrap()[0].name, "Alice", "most recent chat first");
    bob.engine.pin_chat(carol.engine.account_number().unwrap(), true).unwrap();
    let list = bob.engine.contacts().unwrap();
    assert!(list[0].name == "Carol" && list[0].pinned, "pinned first");
    assert_eq!(list[1].last_text.as_deref(), Some("see you at the cafe"));

    // A resent message is stored once.
    let (_, env) = alice.engine.compose_text(b, b"once", None).unwrap();
    bob.engine.ingest_full_for_tests(&env).unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).is_none(), "replayed envelope rejected by the session");
    assert_eq!(bob.engine.messages(a_num).unwrap().iter().filter(|x| x.text == "once").count(), 1);
}

#[test]
fn block_archive_notes_drafts() {
    let (alice, bob) = (phone(), phone());
    let (a_num, b_num) = (alice.engine.account_number().unwrap(), bob.engine.account_number().unwrap());
    alice.engine.add_contact(bob.engine.invite_code().unwrap(), "Bob".into()).unwrap();
    bob.engine.add_contact(alice.engine.invite_code().unwrap(), "Alice".into()).unwrap();
    let b = AccountNumber::parse(&b_num).unwrap();

    // Blocked: Bob gets nothing from Alice, and the chat says so.
    bob.engine.block_contact(a_num.clone(), true).unwrap();
    let env = alice.engine.compose(b, b"are you there?").unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).is_none());
    assert!(bob.engine.messages(a_num.clone()).unwrap().is_empty());
    assert!(bob.engine.contacts().unwrap()[0].blocked);
    // Unblocked: new messages arrive again (the session continues).
    bob.engine.block_contact(a_num.clone(), false).unwrap();
    let env = alice.engine.compose(b, b"hello again").unwrap();
    assert!(bob.engine.ingest_full_for_tests(&env).is_some());

    // Archive.
    bob.engine.archive_chat(a_num.clone(), true).unwrap();
    assert!(bob.engine.contacts().unwrap()[0].archived);

    // Saved Messages.
    bob.engine.add_note(b"remember: passport".to_vec()).unwrap();
    assert_eq!(bob.engine.notes().unwrap()[0].text, "remember: passport");
    let id = bob.engine.notes().unwrap()[0].id;
    bob.engine.delete_note(id).unwrap();
    assert!(bob.engine.notes().unwrap().is_empty());
    assert!(bob.engine.add_note(Vec::new()).is_err());

    // Drafts.
    bob.engine.set_draft(a_num.clone(), "half a thought".into()).unwrap();
    assert_eq!(bob.engine.draft(a_num.clone()).unwrap().as_deref(), Some("half a thought"));
    bob.engine.set_draft(a_num.clone(), String::new()).unwrap();
    assert!(bob.engine.draft(a_num).unwrap().is_none());
}
