# Undertone features

✅ built and tested · 🔧 engine done, screens in progress · 📋 planned

Features that would weaken privacy are left out on purpose and listed at the end.

## Account & security
1. ✅ No phone number, email or username: a random 16-digit account number made on the phone
2. ✅ Post-quantum end-to-end encryption (PQXDH with ML-KEM-1024, Double Ratchet, PQ ratchet)
3. ✅ Sealed Sender: the relay can't see who sent a message
4. ✅ Tor only, never the open internet; Tor reconnects by itself
5. ✅ Constant decoy traffic and identical packet sizes (real messages look like decoys)
6. ✅ RAM-only relay: no disk, no logs, no IPs, messages wiped on delivery
7. ✅ Encrypted database bound to this iPhone's Secure Enclave and your passphrase
8. ✅ Safety numbers to verify contacts in person
9. ✅ Shred deleted data (re-encrypt under a new Secure Enclave key)
10. ✅ Erase everything on this iPhone
11. ✅ Auto-lock (1/5/15/60 min) and lock when the iPhone locks
12. ✅ App-switcher shield, screen-recording shield, screenshot warning
13. ✅ Copied numbers clear from the clipboard after 60 s, never sync to other devices
14. ✅ Third-party keyboards blocked
15. 🔧 Face ID unlock (passphrase only as a fallback)
16. 🔧 Passphrase typed once at setup, then a swipeable introduction (first launch only)
17. 📋 QR code to add contacts in person (shows safety-verified contacts)
18. 📋 Block a contact
19. 📋 Encrypted backup to a file you keep
20. 📋 Tor bridges for networks that block Tor

## Chats
21. ✅ Add people by account number or invite code
22. ✅ "Let new people message me" switch
23. ✅ Disappearing messages, per chat and a default for new chats
24. ✅ Rename and delete chats
25. ✅ Message speed: Fast / Normal / Low data
26. 🔧 Delivery receipts ✓✓ (on by default, can be turned off)
27. 🔧 Read receipts (off by default)
28. 🔧 Reply to a message, with a quote of it
29. 🔧 Edit your messages
30. 🔧 Delete for everyone (your own messages only)
31. 🔧 Reactions
32. 🔧 Display name you choose to share (or none)
33. 🔧 Pinned chats
34. 🔧 Unread counts that survive restarts
35. 🔧 Chat list with last-message preview, newest first
36. 🔧 Search all your messages (done on the phone, nothing stored)
37. 📋 Copy message (60 s clipboard)
38. 📋 Forward a message
39. 📋 Mute a chat
40. 📋 Archive chats
41. 📋 Saved Messages (notes to yourself, never leave the phone)
42. 📋 Drafts kept per chat (encrypted)
43. 📋 Message info (sent / delivered / read times)
44. 📋 Jump to the replied message, "new messages" divider
45. 📋 Character counter near the size limit

## Groups & media
46. 📋 Group chats (each member's copy encrypted separately; the relay can't tell it's a group)
47. 📋 Photos (split into the same fixed-size encrypted packets)
48. 📋 Voice messages
49. 📋 Files
50. 📋 Built-in emoji / sticker picker (stored on the phone)

## Look & feel
51. 🔧 Animations and haptics
52. 📋 Accent colours and chat wallpapers (local)
53. 📋 Text size following iOS Dynamic Type everywhere
54. 📋 Alternative app icons

## Server owner
55. ✅ Owner screen: relay totals, erase waiting messages, security self-check
56. ✅ Test bot and one-tap end-to-end check
57. ✅ Memory limit for small servers (`--max-waiting`)
58. ✅ Builds for x86_64 and ARM (Ampere) servers

## Left out on purpose
* **Typing indicators**: would reveal when you're active.
* **Link previews**: fetching a page would tell that site you were sent the link.
* **Cloud backup and sync**: your messages never leave your phone unencrypted.
* **Push notifications**: would route activity through Apple's servers.
* **Contact discovery from your address book**: would upload your contacts.
