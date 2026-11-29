// Run: node --test sealed/tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const SC = require('../crypto.js');

async function pair() {
  const ida = await SC.generateIdentity(), idb = await SC.generateIdentity();
  const ha = await SC.newHandshake(ida), hb = await SC.newHandshake(idb);
  const pa = SC.parseHello(JSON.parse(JSON.stringify(SC.helloMessage(ha))));
  const pb = SC.parseHello(JSON.parse(JSON.stringify(SC.helloMessage(hb))));
  const a = await SC.completeHandshake(ha, 'A', pb, 'fpA', 'fpB');
  const b = await SC.completeHandshake(hb, 'B', pa, 'fpA', 'fpB');
  await SC.verifyPeerAuth(a, b.mySig);
  await SC.verifyPeerAuth(b, a.mySig);
  return { a, b, ida, idb };
}

test('handshake + both directions round-trip', async () => {
  const { a, b } = await pair();
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(await SC.decrypt(b, await SC.encrypt(a, { t: 'msg', text: 'hi ' + i })), { t: 'msg', text: 'hi ' + i });
    assert.deepEqual(await SC.decrypt(a, await SC.encrypt(b, { t: 'msg', text: 'yo ' + i })), { t: 'msg', text: 'yo ' + i });
  }
});

test('replay, reorder, tamper and reflection are rejected', async () => {
  const { a, b } = await pair();
  const f1 = await SC.encrypt(a, { x: 1 }), f2 = await SC.encrypt(a, { x: 2 });
  await assert.rejects(SC.decrypt(b, f2), /out of order/);
  const bad = f1.slice(); bad[10] ^= 1;
  await assert.rejects(SC.decrypt(b, bad), /decryption failed/);
  assert.deepEqual(await SC.decrypt(b, f1), { x: 1 }); // failed attempts don't advance state
  await assert.rejects(SC.decrypt(b, f1), /out of order/);
  // A's own frame reflected back to A must fail (direction is bound into the AAD/keys).
  const g = await SC.encrypt(a, { x: 3 });
  a.recv.n = 2;
  await assert.rejects(SC.decrypt(a, g));
});

test('mismatched channel fingerprints break the handshake (MITM on DTLS)', async () => {
  const ida = await SC.generateIdentity(), idb = await SC.generateIdentity();
  const ha = await SC.newHandshake(ida), hb = await SC.newHandshake(idb);
  const a = await SC.completeHandshake(ha, 'A', SC.parseHello(SC.helloMessage(hb)), 'fpA', 'fpB');
  const b = await SC.completeHandshake(hb, 'B', SC.parseHello(SC.helloMessage(ha)), 'fpX', 'fpB');
  await assert.rejects(SC.verifyPeerAuth(a, b.mySig), /signature invalid/);
  await assert.rejects(SC.decrypt(b, await SC.encrypt(a, { x: 1 })), /decryption failed/);
});

test('signature from the wrong role is rejected', async () => {
  const { a } = await pair();
  await assert.rejects(SC.verifyPeerAuth(a, a.mySig), /signature invalid/);
});

test('padding hides length within 256-byte buckets', async () => {
  const { a } = await pair();
  const s1 = (await SC.encrypt(a, { text: 'a' })).length;
  const s2 = (await SC.encrypt(a, { text: 'a'.repeat(200) })).length;
  assert.equal(s1, s2);
});

test('safety numbers match on both sides and identities differ', async () => {
  const { ida, idb } = await pair();
  const x = await SC.safetyNumber(ida.pub, idb.pub), y = await SC.safetyNumber(idb.pub, ida.pub);
  assert.deepEqual(x, y);
  assert.equal(x.join('').length, 60);
  assert.match(await SC.shortId(ida.pub), /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
});

test('vault round-trips and rejects a wrong passphrase', async () => {
  const id = await SC.generateIdentity();
  const vk = await SC.newVaultKey('correct horse battery');
  const blob = await SC.sealVault(vk, { k: SC.b64u(await SC.exportIdentity(id)), p: SC.b64u(id.pub) });
  const { data: o, vk: vk2 } = await SC.openVault('correct horse battery', blob);
  // re-saving with the recovered key still opens with the passphrase
  assert.ok((await SC.openVault('correct horse battery', await SC.sealVault(vk2, { z: 1 }))).data.z === 1);
  const back = await SC.importIdentity(SC.unb64u(o.k), SC.unb64u(o.p));
  assert.ok(SC.equal(back.pub, id.pub));
  await assert.rejects(SC.openVault('wrong', blob), /wrong passphrase/);
});

test('malformed hello is rejected', () => {
  assert.throws(() => SC.parseHello({ v: 1, t: 'hello', eph: 'AA', id: 'AA', n: 'AA' }));
  assert.throws(() => SC.parseHello({ v: 2 }));
  assert.throws(() => SC.unb64u('not base64!'));
});
