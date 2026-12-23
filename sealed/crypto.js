/*
 * Sealed: cryptography core.
 *
 * Uses only the browser's built-in Web Crypto API (no third-party code):
 *   - Ed25519   long-term identity keys (signatures)
 *   - X25519    fresh ephemeral keys for every chat (forward secrecy)
 *   - HKDF/HMAC-SHA-256  key derivation and a per-message symmetric ratchet
 *   - AES-256-GCM        authenticated encryption of every message
 *   - PBKDF2-SHA-256     (600,000 rounds) for the optional on-device vault
 *
 * Works in browsers (window.SealedCrypto) and in Node 20+ (module.exports) for tests.
 */
(function (root) {
  'use strict';

  const C = root.crypto;
  const S = C.subtle;
  const te = new TextEncoder();
  const td = new TextDecoder('utf-8', { fatal: true });

  const PROTO = 'Sealed-v1';
  const PAD_BLOCK = 256;            // plaintexts are padded to a multiple of this
  const MAX_PLAINTEXT = 32 * 1024;  // hard limit on a decrypted frame
  const VAULT_ITERATIONS = 600000;

  /* ---------- byte helpers ---------- */

  function concat(...parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  function lp(bytes) { // length-prefixed field, so transcript fields can't run together
    const b = bytes instanceof Uint8Array ? bytes : te.encode(String(bytes));
    const h = new Uint8Array(4);
    new DataView(h.buffer).setUint32(0, b.length);
    return concat(h, b);
  }

  function rand(n) { return C.getRandomValues(new Uint8Array(n)); }

  function equal(a, b) { // constant-time compare
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
  }

  function wipe(b) { if (b && b.fill) b.fill(0); }

  function b64u(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64u(str) {
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) throw new Error('bad encoding');
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  async function sha256(b) { return new Uint8Array(await S.digest('SHA-256', b)); }
  async function sha512(b) { return new Uint8Array(await S.digest('SHA-512', b)); }

  async function hmac(keyBytes, data) {
    const k = await S.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await S.sign('HMAC', k, data));
  }

  async function hkdf(ikm, salt, info, len) {
    const k = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode(info) }, k, len * 8));
  }

  /* ---------- identity (Ed25519) ---------- */

  async function generateIdentity() {
    const kp = await S.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const pub = new Uint8Array(await S.exportKey('raw', kp.publicKey));
    return { privateKey: kp.privateKey, publicKey: kp.publicKey, pub };
  }

  async function exportIdentity(id) {
    return new Uint8Array(await S.exportKey('pkcs8', id.privateKey));
  }

  async function importIdentity(pkcs8, pubBytes) {
    const privateKey = await S.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
    const publicKey = await S.importKey('raw', pubBytes, { name: 'Ed25519' }, true, ['verify']);
    // Prove the pair matches before trusting it.
    const probe = rand(32);
    const sig = new Uint8Array(await S.sign('Ed25519', privateKey, probe));
    if (!(await S.verify('Ed25519', publicKey, sig, probe))) throw new Error('identity mismatch');
    return { privateKey, publicKey, pub: new Uint8Array(pubBytes) };
  }

  /* ---------- fingerprints & safety numbers ---------- */

  // Short ID shown in the UI, e.g. "K7QF-2M9D-XA4P". Crockford base32 of SHA-256(pub).
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  async function shortId(pub) {
    const h = await sha256(concat(te.encode(PROTO + ' id'), pub));
    let bits = 0, val = 0, out = '';
    for (let i = 0; i < 8 && out.length < 12; i++) {
      val = (val << 8) | h[i]; bits += 8;
      while (bits >= 5 && out.length < 12) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
    }
    return out.match(/.{4}/g).join('-');
  }

  function cmpBytes(a, b) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
  }

  // 60-digit safety number, identical on both sides. Compare it in person or on a call.
  async function safetyNumber(pubA, pubB) {
    const [x, y] = cmpBytes(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];
    const h = await sha512(concat(te.encode(PROTO + ' safety'), lp(x), lp(y)));
    const groups = [];
    for (let g = 0; g < 12; g++) {
      let n = 0;
      for (let i = 0; i < 5; i++) n = n * 256 + h[g * 5 + i];
      groups.push(String(n % 100000).padStart(5, '0'));
    }
    return groups;
  }

  /* ---------- handshake ---------- */

  // Each side creates this when the encrypted channel opens.
  async function newHandshake(identity) {
    const kp = await S.generateKey({ name: 'X25519' }, false, ['deriveBits']);
    const eph = new Uint8Array(await S.exportKey('raw', kp.publicKey));
    return { identity, ephPriv: kp.privateKey, eph, nonce: rand(32) };
  }

  function helloMessage(hs) {
    return { v: 1, t: 'hello', eph: b64u(hs.eph), id: b64u(hs.identity.pub), n: b64u(hs.nonce) };
  }

  function parseHello(obj) {
    if (!obj || obj.v !== 1 || obj.t !== 'hello') throw new Error('bad hello');
    const eph = unb64u(obj.eph), id = unb64u(obj.id), n = unb64u(obj.n);
    if (eph.length !== 32 || id.length !== 32 || n.length !== 32) throw new Error('bad hello');
    return { eph, id, nonce: n };
  }

  /*
   * role: 'A' (created the invite) or 'B' (joined).
   * fpA / fpB: DTLS certificate fingerprints from the WebRTC session descriptions,
   * which binds these keys to this exact connection.
   */
  async function completeHandshake(hs, role, peer, fpA, fpB) {
    if (role !== 'A' && role !== 'B') throw new Error('bad role');
    if (equal(peer.eph, hs.eph) || equal(peer.id, hs.identity.pub)) throw new Error('reflected hello');
    const mine = { eph: hs.eph, id: hs.identity.pub, nonce: hs.nonce };
    const a = role === 'A' ? mine : peer;
    const b = role === 'A' ? peer : mine;
    const th = await sha256(concat(
      lp(PROTO + ' transcript'),
      lp(a.eph), lp(a.id), lp(a.nonce),
      lp(b.eph), lp(b.id), lp(b.nonce),
      lp(String(fpA)), lp(String(fpB))
    ));

    const peerPub = await S.importKey('raw', peer.eph, { name: 'X25519' }, false, []);
    const shared = new Uint8Array(await S.deriveBits({ name: 'X25519', public: peerPub }, hs.ephPriv, 256));
    if (shared.every((x) => x === 0)) throw new Error('weak key');
    const okm = await hkdf(shared, th, PROTO + ' chains', 64);
    wipe(shared);
    const ckAB = okm.slice(0, 32), ckBA = okm.slice(32, 64);
    wipe(okm);
    hs.ephPriv = null; // ephemeral private key is discarded

    const sig = new Uint8Array(await S.sign('Ed25519', hs.identity.privateKey, concat(lp(PROTO + ' auth'), lp(role), th)));
    return {
      role, th, peerId: peer.id,
      send: { ck: role === 'A' ? ckAB : ckBA, n: 0, dir: role === 'A' ? 'AB' : 'BA' },
      recv: { ck: role === 'A' ? ckBA : ckAB, n: 0, dir: role === 'A' ? 'BA' : 'AB' },
      mySig: sig,
      verified: false,
    };
  }

  async function verifyPeerAuth(session, sigBytes) {
    const peerRole = session.role === 'A' ? 'B' : 'A';
    const key = await S.importKey('raw', session.peerId, { name: 'Ed25519' }, false, ['verify']);
    const ok = await S.verify('Ed25519', key, sigBytes, concat(lp(PROTO + ' auth'), lp(peerRole), session.th));
    if (!ok) throw new Error('peer signature invalid');
    session.verified = true;
  }

  /* ---------- per-message ratchet + AES-GCM ---------- */

  async function step(chain) {
    const mk = await hmac(chain.ck, new Uint8Array([1]));
    const next = await hmac(chain.ck, new Uint8Array([2]));
    wipe(chain.ck);
    chain.ck = next; // old chain key is gone: earlier messages can't be recomputed
    return mk;
  }

  function header(dir, n) {
    const h = new Uint8Array(4);
    new DataView(h.buffer).setUint32(0, n);
    return { counter: h, aad: concat(te.encode(PROTO + ' ' + dir), h) };
  }

  function nonceFor(n) {
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, n);
    return iv;
  }

  function pad(bytes) {
    const total = Math.ceil((bytes.length + 4) / PAD_BLOCK) * PAD_BLOCK;
    const out = new Uint8Array(total);
    new DataView(out.buffer).setUint32(0, bytes.length);
    out.set(bytes, 4);
    return out;
  }

  function unpad(buf) {
    if (buf.length < 4 || buf.length % PAD_BLOCK) throw new Error('bad padding');
    const len = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0);
    if (len > buf.length - 4) throw new Error('bad padding');
    for (let i = 4 + len; i < buf.length; i++) if (buf[i] !== 0) throw new Error('bad padding');
    return buf.slice(4, 4 + len);
  }

  // Returns a frame: [counter:4][ciphertext+tag]
  async function encrypt(session, obj) {
    const chain = session.send;
    if (chain.n >= 0xffffffff) throw new Error('session exhausted');
    const plain = te.encode(JSON.stringify(obj));
    if (plain.length + 4 > MAX_PLAINTEXT) throw new Error('message too long');
    const n = chain.n++;
    const mk = await step(chain);
    const key = await S.importKey('raw', mk, 'AES-GCM', false, ['encrypt']);
    wipe(mk);
    const { counter, aad } = header(chain.dir, n);
    const padded = pad(plain);
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: nonceFor(n), additionalData: aad, tagLength: 128 }, key, padded));
    wipe(padded); wipe(plain);
    return concat(counter, ct);
  }

  // Messages must arrive in exact order (the data channel is ordered + reliable).
  // Anything replayed, reordered, dropped or modified fails and ends the chat.
  async function decrypt(session, frame) {
    if (!(frame instanceof Uint8Array) || frame.length < 4 + 16 + PAD_BLOCK || frame.length > MAX_PLAINTEXT + 64) throw new Error('bad frame');
    const chain = session.recv;
    const n = new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0);
    if (n !== chain.n) throw new Error('out of order');
    const { aad } = header(chain.dir, n);
    const probe = { ck: chain.ck.slice() };
    const mk = await step(probe);
    const key = await S.importKey('raw', mk, 'AES-GCM', false, ['decrypt']);
    wipe(mk);
    let padded;
    try {
      padded = new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: nonceFor(n), additionalData: aad, tagLength: 128 }, key, frame.subarray(4)));
    } catch (e) {
      wipe(probe.ck);
      throw new Error('decryption failed');
    }
    // Only advance the chain after the message authenticated.
    wipe(chain.ck);
    chain.ck = probe.ck;
    chain.n++;
    const plain = unpad(padded);
    wipe(padded);
    return JSON.parse(td.decode(plain));
  }

  /* ---------- on-device vault (optional) ---------- */

  async function vaultKey(pass, salt, iterations) {
    const base = await S.importKey('raw', te.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  // Returns { key, salt } so the app can re-save without keeping the passphrase around.
  async function newVaultKey(pass) {
    const salt = rand(16);
    return { key: await vaultKey(pass, salt, VAULT_ITERATIONS), salt, i: VAULT_ITERATIONS };
  }

  async function sealVault(vk, obj) {
    const iv = rand(12);
    const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(PROTO + ' vault') }, vk.key, te.encode(JSON.stringify(obj))));
    return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', i: vk.i, s: b64u(vk.salt), iv: b64u(iv), ct: b64u(ct) });
  }

  async function openVault(pass, blob) {
    const o = JSON.parse(blob);
    if (o.v !== 1 || o.kdf !== 'PBKDF2-SHA256' || !(o.i >= 100000 && o.i <= 10000000)) throw new Error('unsupported vault');
    const salt = unb64u(o.s);
    const key = await vaultKey(pass, salt, o.i);
    let pt;
    try {
      pt = await S.decrypt({ name: 'AES-GCM', iv: unb64u(o.iv), additionalData: te.encode(PROTO + ' vault') }, key, unb64u(o.ct));
    } catch (e) { throw new Error('wrong passphrase'); }
    return { data: JSON.parse(td.decode(new Uint8Array(pt))), vk: { key, salt, i: o.i } };
  }

  async function supported() {
    try {
      await S.generateKey({ name: 'Ed25519' }, false, ['sign']);
      await S.generateKey({ name: 'X25519' }, false, ['deriveBits']);
      return true;
    } catch (e) { return false; }
  }

  const api = {
    PROTO, b64u, unb64u, equal, rand, sha256,
    generateIdentity, exportIdentity, importIdentity, shortId, safetyNumber,
    newHandshake, helloMessage, parseHello, completeHandshake, verifyPeerAuth,
    encrypt, decrypt, newVaultKey, sealVault, openVault, supported,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SealedCrypto = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis);
