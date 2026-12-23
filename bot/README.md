# undertone-bot

A test contact for checking that everything works. Add its number in the app
(**New chat → Account number**) and send it anything. It replies with a short
receipt; *ping* gets *pong*. The Owner screen's **Test bot** button does this for
you and times the reply.

A reply means the whole path works: your phone → Tor → your relay → the bot
(post-quantum session, Sealed Sender, key lookup in the directory) → back.

## Run it next to the relay

```
undertone-bot --relay 127.0.0.1:7443 --data /var/lib/undertone-bot
```

It prints its account number when it starts (`--print-number` prints it and
exits). Built for Oracle Linux 9 / RHEL 9 by `.github/workflows/build-relay.yml`
and published on the `relay-latest` release as `undertone-bot-x86_64-el9`.

## What to know

* **It reads what you send it**: it is the other end of the chat. Only send it
  test messages. It never repeats your text, it only counts characters.
* Its long-term keys live in `identity.bin` (mode 0600) in `--data`. Anyone who
  can read that file can impersonate the bot, so keep it to its own user.
* Sessions are in memory only. If the bot restarts, delete the chat with it in
  the app and add it again.
* It publishes no one-time prekeys (their private halves would be lost on a
  restart); sessions use its last-resort ML-KEM key.
* It talks to the relay over loopback, not Tor: it runs on the same machine.

Tests: `cargo test` (identity file, replies never quote, and an end-to-end run
against the real relay handler where a phone finds the bot by number and gets
two encrypted replies).
