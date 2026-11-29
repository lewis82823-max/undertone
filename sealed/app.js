/*
 * Sealed: app logic.
 * Transport: a direct WebRTC data channel between the two browsers (no server relays messages).
 * The invite / reply codes are exchanged by you, over any channel you like.
 * On top of WebRTC's own DTLS encryption, every message is encrypted again end-to-end
 * with keys only the two devices have (see crypto.js).
 */
(function () {
  'use strict';

  // Refuse to run inside a frame (clickjacking / UI-redress protection).
  if (window.top !== window.self) {
    document.documentElement.replaceChildren();
    return;
  }

  const SC = window.SealedCrypto;
  const VAULT = 'sealed.vault.v1';
  const MAX_TEXT = 4000;
  const TTLS = [0, 30, 300, 3600, 86400];
  const TTL_LABEL = { 0: 'Off', 30: '30 seconds', 300: '5 minutes', 3600: '1 hour', 86400: '1 day' };
  const INVITE = 'SEALED-INVITE:', REPLY = 'SEALED-REPLY:';
  const INVITE_LIFETIME = 15 * 60 * 1000;
  const td = new TextDecoder('utf-8', { fatal: true });
  const te = new TextEncoder();
  const $ = (id) => document.getElementById(id);

  const DEFAULTS = { ice: 'cloudflare', turnUrl: '', turnUser: '', turnPass: '', relayOnly: false, ttl: 0 };

  const state = {
    identity: null, myKey: '', myShort: '',
    vk: null,                 // vault key (only if the user chose to keep their identity)
    contacts: {},             // peer public key (b64) -> { name, verified }
    settings: { ...DEFAULTS },
    chats: new Map(), current: null,
    view: null,
    wiped: false,             // once true, nothing may ever be written to storage again
  };

  /* ---------------- tiny DOM helper (never uses innerHTML) ---------------- */

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly' || k === 'hidden') el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of kids.flat(3)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function store(fn) { try { return fn(); } catch (e) { return null; } }

  /* ---------------- dialog ---------------- */

  function openDialog(title, body, actions) {
    const d = $('dlg');
    $('dlgTitle').textContent = title;
    $('dlgBody').replaceChildren(...body);
    $('dlgActions').replaceChildren(...actions.map((a) => h('button', {
      class: 'btn ' + (a.cls || ''), value: a.value, type: 'submit', formnovalidate: a.value === 'cancel' ? true : null,
    }, a.label)));
    d.returnValue = '';
    d.showModal();
    const first = $('dlgBody').querySelector('input, select, textarea');
    if (first) first.focus();
    return new Promise((res) => d.addEventListener('close', () => res(d.returnValue), { once: true }));
  }

  async function confirmDialog(title, text, okLabel, cls) {
    return (await openDialog(title, [h('p', { text })], [
      { label: 'Cancel', value: 'cancel', cls: 'ghost' },
      { label: okLabel, value: 'ok', cls: cls || 'primary' },
    ])) === 'ok';
  }

  /* ---------------- vault (optional persistence) ---------------- */

  // The only function that writes to storage. It re-checks `wiped` and the vault key
  // *after* every await, so a save that was already running when Wipe was pressed
  // can never write the vault back.
  async function persist() {
    const vk = state.vk, id = state.identity;
    if (state.wiped || !vk || !id) return;
    const pk = await SC.exportIdentity(id);
    const blob = await SC.sealVault(vk, {
      v: 1, id: { k: SC.b64u(pk), p: SC.b64u(id.pub) },
      contacts: state.contacts, settings: state.settings,
    });
    pk.fill(0);
    if (state.wiped || state.vk !== vk || state.identity !== id) return;
    store(() => localStorage.setItem(VAULT, blob));
  }

  async function setIdentity(id) {
    state.identity = id;
    state.myKey = SC.b64u(id.pub);
    state.myShort = await SC.shortId(id.pub);
    $('myId').textContent = 'ID ' + state.myShort;
    $('tempBanner').hidden = !!state.vk;
  }

  function cleanSettings(s) {
    const o = { ...DEFAULTS };
    if (s && typeof s === 'object') {
      if (['cloudflare', 'none', 'custom'].includes(s.ice)) o.ice = s.ice;
      for (const k of ['turnUrl', 'turnUser', 'turnPass']) if (typeof s[k] === 'string') o[k] = s[k].slice(0, 500);
      o.relayOnly = s.relayOnly === true;
      if (TTLS.includes(s.ttl)) o.ttl = s.ttl;
    }
    return o;
  }

  function cleanContacts(c) {
    const out = {};
    if (c && typeof c === 'object') {
      for (const k of Object.keys(c)) {
        if (!/^[A-Za-z0-9_-]{43}$/.test(k)) continue;
        out[k] = { name: typeof c[k].name === 'string' ? c[k].name.slice(0, 60) : '', verified: c[k].verified === true };
      }
    }
    return out;
  }

  /* ---------------- signalling codes ---------------- */

  async function packSignal(kind, sdp) {
    const raw = te.encode(JSON.stringify({ v: 1, k: kind, sdp }));
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    return (kind === 'offer' ? INVITE : REPLY) + SC.b64u(buf);
  }

  async function unpackSignal(text, kind) {
    const t = String(text || '').replace(/\s+/g, '');
    const want = kind === 'offer' ? INVITE : REPLY;
    const other = kind === 'offer' ? REPLY : INVITE;
    if (!t) throw new Error('Paste the code first.');
    if (t.startsWith(other)) throw new Error(kind === 'offer' ? 'That is a reply code. Paste it on the "waiting for reply" screen of the chat you started.' : 'That is an invite code, not a reply. Ask your contact for the reply code they got after pasting your invite.');
    if (!t.startsWith(want) || t.length > 40000) throw new Error(kind === 'offer' ? "That doesn't look like a Sealed invite code." : "That doesn't look like a Sealed reply code.");
    let obj;
    try {
      const bytes = SC.unb64u(t.slice(want.length));
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks = []; let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > 65536) { reader.cancel(); throw new Error('too big'); }
        chunks.push(value);
      }
      const all = new Uint8Array(total); let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      obj = JSON.parse(td.decode(all));
    } catch (e) {
      throw new Error('The code is damaged or incomplete. Copy the whole thing and try again.');
    }
    if (!obj || obj.v !== 1 || obj.k !== kind || typeof obj.sdp !== 'string' || obj.sdp.length > 60000 || !obj.sdp.startsWith('v=0')) {
      throw new Error('The code is not valid.');
    }
    return obj.sdp;
  }

  function fingerprint(sdp) {
    const fps = [];
    for (const m of sdp.matchAll(/^a=fingerprint:(\S+) ([0-9A-Fa-f:]+)\s*$/gm)) fps.push(m[1].toLowerCase() + ' ' + m[2].toUpperCase());
    if (!fps.length) throw new Error('The code has no security fingerprint.');
    return Array.from(new Set(fps)).sort().join(',');
  }

  function iceConfig() {
    const s = state.settings;
    let servers = [];
    if (s.ice === 'cloudflare') servers = [{ urls: 'stun:stun.cloudflare.com:3478' }];
    else if (s.ice === 'custom' && s.turnUrl) {
      const srv = { urls: s.turnUrl.trim() };
      if (s.turnUser) { srv.username = s.turnUser; srv.credential = s.turnPass; }
      servers = [srv];
    }
    return { iceServers: servers, iceTransportPolicy: s.relayOnly ? 'relay' : 'all', bundlePolicy: 'max-bundle', iceCandidatePoolSize: 0 };
  }

  function gathered(pc, ms) {
    return new Promise((res) => {
      if (pc.iceGatheringState === 'complete') return res();
      const t = setTimeout(res, ms);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); }
      });
    });
  }

  function hasCandidates(sdp) { return /^a=candidate:/m.test(sdp); }

  /* ---------------- chats ---------------- */

  function newChat(role) {
    const chat = {
      id: SC.b64u(SC.rand(9)), role, status: 'new', pc: null, dc: null,
      code: '', fpA: '', fpB: '', hs: null, session: null,
      peerKey: '', peerShort: '', name: '', msgs: [], unread: 0,
      ttl: state.settings.ttl, error: '', everReady: false,
      recvQ: Promise.resolve(), sendQ: Promise.resolve(), created: Date.now(), timer: null,
    };
    state.chats.set(chat.id, chat);
    chat.timer = setTimeout(() => {
      if (chat.status !== 'ready' && chat.status !== 'closed') fail(chat, new Error('The invite expired before the chat connected. Start a new one.'));
    }, INVITE_LIFETIME);
    return chat;
  }

  function setupPc(chat) {
    const pc = new RTCPeerConnection(iceConfig());
    const dc = pc.createDataChannel('sealed', { negotiated: true, id: 0, ordered: true });
    dc.binaryType = 'arraybuffer';
    chat.pc = pc; chat.dc = dc;
    dc.onopen = () => { chat.recvQ = chat.recvQ.then(() => startHandshake(chat)).catch((e) => fail(chat, e)); };
    dc.onmessage = (ev) => { chat.recvQ = chat.recvQ.then(() => onFrame(chat, ev.data)).catch((e) => fail(chat, e)); };
    dc.onclose = () => { if (chat.status !== 'closed') endChat(chat, chat.everReady ? 'The chat was closed.' : 'The connection closed before the chat started.'); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') fail(chat, new Error('The direct connection failed. If you are both on strict networks, add a TURN server in Settings.'));
    };
  }

  async function createInvite() {
    const chat = newChat('A');
    chat.status = 'preparing';
    select(chat);
    try {
      setupPc(chat);
      await chat.pc.setLocalDescription(await chat.pc.createOffer());
      await gathered(chat.pc, 10000);
      const sdp = chat.pc.localDescription.sdp;
      if (state.settings.relayOnly && !/ typ relay/.test(sdp)) throw new Error('Relay-only mode is on but your TURN server could not be reached. Check Settings.');
      chat.fpA = fingerprint(sdp);
      chat.code = await packSignal('offer', sdp);
      chat.status = 'inviting';
    } catch (e) { fail(chat, e); return; }
    refresh(chat);
  }

  async function acceptReply(chat, text) {
    const sdp = await unpackSignal(text, 'answer');
    if (chat.status !== 'inviting') throw new Error('This invite was already used.');
    const fpB = fingerprint(sdp);
    if (fpB === chat.fpA) throw new Error('That is your own invite. Paste the reply code your contact sent back.');
    chat.fpB = fpB;
    chat.status = 'connecting';
    refresh(chat);
    try { await chat.pc.setRemoteDescription({ type: 'answer', sdp }); } catch (e) { fail(chat, new Error('That reply code could not be used. Start a new invite.')); }
  }

  async function joinWith(text) {
    const sdp = await unpackSignal(text, 'offer');
    const chat = newChat('B');
    chat.status = 'preparing';
    select(chat);
    try {
      setupPc(chat);
      chat.fpA = fingerprint(sdp);
      await chat.pc.setRemoteDescription({ type: 'offer', sdp });
      await chat.pc.setLocalDescription(await chat.pc.createAnswer());
      await gathered(chat.pc, 10000);
      const local = chat.pc.localDescription.sdp;
      if (state.settings.relayOnly && !/ typ relay/.test(local)) throw new Error('Relay-only mode is on but your TURN server could not be reached. Check Settings.');
      chat.fpB = fingerprint(local);
      if (chat.fpB === chat.fpA) throw new Error('That is your own invite.');
      chat.code = await packSignal('answer', local);
      if (chat.status === 'preparing') chat.status = 'replying';
    } catch (e) { fail(chat, e); return; }
    refresh(chat);
  }

  /* ---------------- wire protocol ---------------- */

  function sendRaw(chat, type, bytes) {
    if (!chat.dc || chat.dc.readyState !== 'open') throw new Error('Not connected.');
    if (chat.dc.bufferedAmount > 1 << 20) throw new Error('Connection is congested.');
    const f = new Uint8Array(bytes.length + 1);
    f[0] = type; f.set(bytes, 1);
    chat.dc.send(f);
  }

  function sendObj(chat, obj) {
    const p = chat.sendQ.then(async () => {
      if (!chat.session) throw new Error('No session.');
      sendRaw(chat, 2, await SC.encrypt(chat.session, obj));
    });
    // A failed send would leave the two sides out of step, so the chat is ended.
    chat.sendQ = p.catch((e) => fail(chat, e));
    return p;
  }

  async function startHandshake(chat) {
    if (chat.hs || chat.session) return;
    chat.status = 'handshake';
    refresh(chat);
    chat.hs = await SC.newHandshake(state.identity);
    sendRaw(chat, 1, te.encode(JSON.stringify(SC.helloMessage(chat.hs))));
  }

  async function onFrame(chat, data) {
    if (chat.status === 'closed') return;
    if (!(data instanceof ArrayBuffer) || data.byteLength < 2 || data.byteLength > 40000) throw new Error('Received a malformed message.');
    const b = new Uint8Array(data);
    if (b[0] === 1) {
      if (chat.session || !chat.hs || b.length > 1024) throw new Error('Unexpected handshake message.');
      const peer = SC.parseHello(JSON.parse(td.decode(b.subarray(1))));
      chat.session = await SC.completeHandshake(chat.hs, chat.role, peer, chat.fpA, chat.fpB);
      chat.hs = null;
      await sendObj(chat, { t: 'auth', sig: SC.b64u(chat.session.mySig) });
      return;
    }
    if (b[0] !== 2 || !chat.session) throw new Error('Unexpected message.');
    const obj = await SC.decrypt(chat.session, b.subarray(1));
    if (!obj || typeof obj !== 'object') throw new Error('Malformed message.');
    if (!chat.session.verified) {
      if (obj.t !== 'auth' || typeof obj.sig !== 'string') throw new Error('Handshake failed.');
      await SC.verifyPeerAuth(chat.session, SC.unb64u(obj.sig));
      await onReady(chat);
      return;
    }
    if (obj.t === 'msg') {
      if (typeof obj.text !== 'string' || !obj.text.length || obj.text.length > MAX_TEXT) return;
      const ttl = TTLS.includes(obj.ttl) ? obj.ttl : 0;
      addMsg(chat, 'them', obj.text, ttl);
    } else if (obj.t === 'ttl') {
      if (!TTLS.includes(obj.ttl) || obj.ttl === chat.ttl) return;
      chat.ttl = obj.ttl;
      addMsg(chat, 'sys', obj.ttl ? `${chat.name} turned on disappearing messages: ${TTL_LABEL[obj.ttl]}.` : `${chat.name} turned off disappearing messages.`);
    } else if (obj.t === 'bye') {
      endChat(chat, `${chat.name} ended the chat.`);
    }
  }

  async function onReady(chat) {
    clearTimeout(chat.timer);
    chat.peerKey = SC.b64u(chat.session.peerId);
    chat.peerShort = await SC.shortId(chat.session.peerId);
    const c = state.contacts[chat.peerKey];
    chat.name = (c && c.name) || 'Contact ' + chat.peerShort.slice(0, 4);
    chat.status = 'ready';
    chat.everReady = true;
    chat.code = '';
    addMsg(chat, 'sys', 'End-to-end encrypted chat started. Nothing is stored and no server sees your messages.');
    if (c) addMsg(chat, 'sys', c.verified ? `This is ${chat.name}, whom you verified before.` : `You've chatted with ${chat.name} before (not verified).`);
    else addMsg(chat, 'sys', 'New contact. Compare safety numbers (Verify) to be sure no one is in the middle.');
    if (chat.ttl) await sendObj(chat, { t: 'ttl', ttl: chat.ttl });
    refresh(chat);
  }

  async function sendText(chat, text) {
    text = text.replace(/^\s+|\s+$/g, '');
    if (!text) return;
    if (text.length > MAX_TEXT) throw new Error(`Messages can be up to ${MAX_TEXT} characters.`);
    if (chat.status !== 'ready') throw new Error('Not connected.');
    await sendObj(chat, { t: 'msg', text, ttl: chat.ttl });
    addMsg(chat, 'me', text, chat.ttl);
  }

  function addMsg(chat, who, text, ttl) {
    const m = { who, text, at: new Date(), ttl: ttl || 0, t: null };
    chat.msgs.push(m);
    if (chat.msgs.length > 500) removeMsg(chat, chat.msgs[0]);
    if (m.ttl) m.t = setTimeout(() => { removeMsg(chat, m); refresh(chat); }, m.ttl * 1000);
    if (who === 'them' && (state.current !== chat || document.hidden)) chat.unread++;
    refresh(chat);
  }

  function removeMsg(chat, m) {
    clearTimeout(m.t);
    m.text = '';
    const i = chat.msgs.indexOf(m);
    if (i >= 0) chat.msgs.splice(i, 1);
  }

  function wipeSession(chat) {
    if (chat.session) {
      for (const c of [chat.session.send, chat.session.recv]) if (c.ck) c.ck.fill(0);
      chat.session = null;
    }
    chat.hs = null;
  }

  function teardown(chat) {
    clearTimeout(chat.timer);
    if (chat.dc) { chat.dc.onclose = null; try { chat.dc.close(); } catch (e) {} }
    if (chat.pc) { chat.pc.onconnectionstatechange = null; try { chat.pc.close(); } catch (e) {} }
    wipeSession(chat);
    chat.code = '';
  }

  function endChat(chat, why) {
    if (chat.status === 'closed') return;
    chat.status = 'closed';
    teardown(chat);
    if (why) addMsg(chat, 'sys', why);
    refresh(chat);
  }

  function fail(chat, e) {
    if (chat.status === 'closed') return;
    console.warn('[sealed]', e);
    chat.error = (e && e.message) || 'Something went wrong.';
    if (chat.everReady) {
      endChat(chat, 'Chat ended for safety: ' + chat.error);
    } else {
      chat.status = 'closed';
      teardown(chat);
      refresh(chat);
    }
  }

  async function hangUp(chat) {
    if (chat.status === 'ready') {
      try { await sendObj(chat, { t: 'bye' }); } catch (e) {}
      await new Promise((r) => setTimeout(r, 150));
    }
    endChat(chat, 'You ended the chat.');
  }

  function removeChat(chat) {
    teardown(chat);
    chat.status = 'closed';
    for (const m of chat.msgs.slice()) removeMsg(chat, m);
    state.chats.delete(chat.id);
    if (state.current === chat) state.current = null;
    render();
  }

  /* ---------------- rendering ---------------- */

  function select(chat) {
    state.current = chat;
    if (chat) chat.unread = 0;
    render();
  }

  function refresh(chat) {
    if (state.current === chat && !document.hidden) chat.unread = 0;
    if (state.current === chat && state.view && state.view.kind === 'chat' && viewKind(chat) === 'chat') updateChatView(chat);
    else if (state.current === chat) renderPanel();
    renderSide();
  }

  function statusText(c) {
    switch (c.status) {
      case 'preparing': return 'Preparing…';
      case 'inviting': return 'Waiting for reply code';
      case 'replying': return 'Send your reply code';
      case 'connecting': case 'handshake': return 'Connecting…';
      case 'ready': return 'Encrypted · connected';
      case 'closed': return c.everReady ? 'Ended' : 'Failed';
      default: return '';
    }
  }

  function renderSide() {
    let unread = 0;
    const items = [];
    for (const c of state.chats.values()) {
      unread += c.unread;
      const dot = c.status === 'ready' ? 'on' : c.status === 'closed' ? 'off' : 'wait';
      items.push(h('li', null, h('button', {
        type: 'button', 'aria-current': state.current === c ? 'true' : 'false', onclick: () => select(c),
      },
      h('span', { class: 'nm' }, h('span', { class: 'dot ' + dot, 'aria-hidden': 'true' }), c.name || (c.role === 'A' ? 'New invite' : 'Joining chat'),
        c.unread ? h('span', { class: 'unread', 'aria-label': c.unread + ' unread' }, String(c.unread)) : null),
      h('span', { class: 'st' }, statusText(c)))));
    }
    $('chatList').replaceChildren(...items);
    document.title = unread ? `(${unread}) Sealed` : 'Sealed';
  }

  function viewKind(c) {
    if (!c) return 'home';
    if (c.everReady) return 'chat';
    if (c.status === 'closed') return 'failed';
    return 'setup';
  }

  function render() { renderSide(); renderPanel(); }

  function renderPanel() {
    const c = state.current;
    const kind = viewKind(c);
    state.view = { kind, chat: c };
    const panel = $('panel');
    if (kind === 'home') panel.replaceChildren(homeView());
    else if (kind === 'setup') panel.replaceChildren(setupView(c));
    else if (kind === 'failed') panel.replaceChildren(failedView(c));
    else { panel.replaceChildren(chatView(c)); updateChatView(c); }
  }

  function copyButton(getText) {
    const b = h('button', { class: 'btn', type: 'button' }, 'Copy');
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(getText()); b.textContent = 'Copied'; }
      catch (e) { b.textContent = 'Select the text and copy it'; }
      setTimeout(() => { b.textContent = 'Copy'; }, 2000);
    });
    return b;
  }

  function shareButton(getText) {
    if (!navigator.share) return null;
    return h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ text: getText() }).catch(() => {}) }, 'Share…');
  }

  function codeBox(text) {
    return h('textarea', { class: 'code', readOnly: true, value: text, 'aria-label': 'Code', spellcheck: 'false', onfocus: (e) => e.target.select() });
  }

  function ipNote() {
    const s = state.settings;
    if (s.relayOnly) return h('p', { class: 'okbox' }, 'Relay-only mode: your contact sees your TURN server, not your IP address.');
    return h('p', { class: 'warnbox' }, 'This code contains your network address so your contact can connect to you directly. Your contact (and anyone who sees the code) can see your IP address. To hide it, use a VPN, or a TURN server with Relay-only mode in Settings.');
  }

  function homeView() {
    const err = h('p', { class: 'err', role: 'alert' });
    const box = h('textarea', { class: 'code', placeholder: 'Paste an invite code here', 'aria-label': 'Invite code', spellcheck: 'false' });
    const joinBtn = h('button', { class: 'btn primary', type: 'button' }, 'Join chat');
    joinBtn.addEventListener('click', async () => {
      err.textContent = ''; joinBtn.disabled = true;
      try { await joinWith(box.value); } catch (e) { err.textContent = e.message; joinBtn.disabled = false; }
    });
    return h('div', { class: 'page' },
      h('h1', null, 'Private messages, with nothing in between'),
      h('p', { class: 'mut' }, 'No phone number, no email, no account, no server storing anything. Your identity is a key made on this device. Chats go directly between the two devices, encrypted end-to-end.'),
      h('div', { class: 'cards' },
        h('div', { class: 'card' },
          h('h2', null, 'Start a chat'),
          h('p', { class: 'mut small-t' }, 'Create an invite code and send it to your contact any way you like. They send a reply code back.'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => createInvite() }, 'Create invite')),
        h('div', { class: 'card' },
          h('h2', null, 'Join a chat'),
          box, joinBtn, err)),
      h('h2', null, 'How your privacy is protected'),
      h('ul', { class: 'facts' },
        h('li', null, h('b', null, 'No accounts. '), 'Nothing links you to a name, number or email.'),
        h('li', null, h('b', null, 'No message storage. '), 'Messages exist only in this tab\'s memory and vanish when it closes. Optional disappearing timers remove them sooner.'),
        h('li', null, h('b', null, 'End-to-end encrypted twice. '), 'WebRTC\'s DTLS plus our own layer: X25519 key exchange, Ed25519 signatures, AES-256-GCM, and a new key for every message (forward secrecy).'),
        h('li', null, h('b', null, 'Verifiable. '), 'Compare a 60-digit safety number to make sure no one is in the middle.'),
        h('li', null, h('b', null, 'No tracking. '), 'No analytics, no cookies, no third-party code, no fonts or scripts from other sites. The page is blocked from contacting any server.'),
        h('li', null, h('b', null, 'Panic button. '), 'Wipe erases everything on this device instantly.')));
  }

  function setupView(c) {
    const page = h('div', { class: 'page' });
    const cancel = h('button', { class: 'btn ghost', type: 'button', onclick: () => removeChat(c) }, 'Cancel');
    if (c.status === 'preparing') {
      page.append(h('h1', null, c.role === 'A' ? 'Creating invite' : 'Joining'), h('p', { class: 'row' }, h('span', { class: 'spin' }), 'Preparing a secure connection…'));
    } else if (c.status === 'inviting') {
      const err = h('p', { class: 'err', role: 'alert' });
      const reply = h('textarea', { class: 'code', placeholder: 'Paste their reply code here', 'aria-label': 'Reply code', spellcheck: 'false' });
      const go = h('button', { class: 'btn primary', type: 'button' }, 'Connect');
      go.addEventListener('click', async () => {
        err.textContent = ''; go.disabled = true;
        try { await acceptReply(c, reply.value); } catch (e) { err.textContent = e.message; go.disabled = false; }
      });
      page.append(
        h('h1', null, 'Invite someone'),
        h('p', { class: 'step' }, h('span', { class: 'n' }, '1'), 'Send this invite code to your contact'),
        codeBox(c.code), h('div', { class: 'row' }, copyButton(() => c.code), shareButton(() => c.code)),
        ipNote(),
        h('p', { class: 'step' }, h('span', { class: 'n' }, '2'), 'Paste the reply code they send back'),
        reply, h('div', { class: 'row' }, go, cancel), err,
        h('p', { class: 'mut small-t' }, 'Keep this tab open. The invite works once and expires in 15 minutes.'));
    } else if (c.status === 'replying') {
      page.append(
        h('h1', null, 'Send your reply'),
        h('p', { class: 'step' }, h('span', { class: 'n' }, '1'), 'Send this reply code back to the person who invited you'),
        codeBox(c.code), h('div', { class: 'row' }, copyButton(() => c.code), shareButton(() => c.code)),
        ipNote(),
        h('p', { class: 'row mut' }, h('span', { class: 'spin' }), 'Waiting for them to paste it. The chat opens automatically.'),
        h('div', { class: 'row' }, cancel));
    } else {
      page.append(
        h('h1', null, 'Connecting'),
        h('p', { class: 'row' }, h('span', { class: 'spin' }), c.status === 'handshake' ? 'Exchanging keys and checking signatures…' : 'Connecting directly to your contact…'),
        h('p', { class: 'mut small-t' }, 'If this takes more than a minute, you may both be behind strict firewalls. A TURN server (Settings) solves that.'),
        h('div', { class: 'row' }, cancel));
    }
    return page;
  }

  function failedView(c) {
    return h('div', { class: 'page' },
      h('h1', null, "Couldn't start the chat"),
      h('p', { class: 'err' }, c.error || 'The connection closed.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => { removeChat(c); } }, 'Back'),
        c.role === 'A' ? h('button', { class: 'btn', type: 'button', onclick: () => { removeChat(c); createInvite(); } }, 'Create a new invite') : null));
  }

  function chatView(c) {
    const v = state.view;
    v.name = h('b');
    v.sub = h('span');
    v.badge = h('span', { class: 'badge' });
    v.ttl = h('select', { 'aria-label': 'Disappearing messages', title: 'Disappearing messages' },
      TTLS.map((t) => h('option', { value: String(t) }, t ? 'Disappear: ' + TTL_LABEL[t] : 'Disappearing: off')));
    v.ttl.addEventListener('change', async () => {
      const t = Number(v.ttl.value);
      if (!TTLS.includes(t) || c.status !== 'ready') return;
      c.ttl = t;
      try {
        await sendObj(c, { t: 'ttl', ttl: t });
        addMsg(c, 'sys', t ? `You turned on disappearing messages: ${TTL_LABEL[t]}.` : 'You turned off disappearing messages.');
      } catch (e) { fail(c, e); }
    });
    v.verifyBtn = h('button', { class: 'btn small', type: 'button', onclick: () => verifyDialog(c) }, 'Verify');
    v.renameBtn = h('button', { class: 'btn small ghost', type: 'button', onclick: () => renameDialog(c) }, 'Rename');
    v.endBtn = h('button', { class: 'btn small danger', type: 'button' }, 'End chat');
    v.endBtn.addEventListener('click', async () => {
      if (c.status === 'ready') { if (await confirmDialog('End this chat?', 'The connection closes. To talk again you will need a new invite.', 'End chat', 'danger fill')) hangUp(c); }
      else removeChat(c);
    });
    v.msgs = h('div', { class: 'msgs', role: 'log', 'aria-label': 'Messages' });
    v.input = h('textarea', { rows: '1', placeholder: 'Message', 'aria-label': 'Message', maxlength: String(MAX_TEXT) });
    v.send = h('button', { class: 'btn primary', type: 'button' }, 'Send');
    v.err = h('p', { class: 'err', role: 'alert' });
    const doSend = async () => {
      const text = v.input.value;
      v.err.textContent = '';
      try { await sendText(c, text); v.input.value = ''; autoGrow(); }
      catch (e) { v.err.textContent = e.message; }
      v.input.focus();
    };
    const autoGrow = () => { v.input.rows = Math.min(6, Math.max(1, v.input.value.split('\n').length)); };
    v.send.addEventListener('click', doSend);
    v.input.addEventListener('input', autoGrow);
    v.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); doSend(); }
    });
    setTimeout(() => v.input.focus(), 0);
    return h('div', { class: 'chat' },
      h('div', { class: 'chat-head' },
        h('div', { class: 'who' }, v.name, v.sub), v.badge,
        h('div', { class: 'tools' }, v.ttl, v.verifyBtn, v.renameBtn, v.endBtn)),
      v.msgs,
      v.err,
      h('div', { class: 'composer' }, v.input, v.send));
  }

  function fmtTime(d) { return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

  function updateChatView(c) {
    const v = state.view;
    const contact = state.contacts[c.peerKey];
    const verified = !!(contact && contact.verified);
    v.name.textContent = c.name;
    v.sub.textContent = 'ID ' + c.peerShort;
    v.badge.textContent = verified ? 'Verified' : 'Not verified';
    v.badge.className = 'badge ' + (verified ? 'ok' : 'warn');
    v.ttl.value = String(c.ttl);
    const live = c.status === 'ready';
    v.ttl.disabled = !live; v.input.disabled = !live; v.send.disabled = !live;
    v.input.placeholder = live ? 'Message' : 'This chat has ended';
    v.endBtn.textContent = live ? 'End chat' : 'Remove';
    const atBottom = v.msgs.scrollHeight - v.msgs.scrollTop - v.msgs.clientHeight < 60;
    v.msgs.replaceChildren(...c.msgs.map((m) => m.who === 'sys'
      ? h('p', { class: 'sys' }, m.text)
      : h('div', { class: 'msg ' + m.who }, m.text,
          h('span', { class: 'meta' }, (m.who === 'me' ? 'You' : c.name) + ' · ' + fmtTime(m.at) + (m.ttl ? ' · disappears in ' + TTL_LABEL[m.ttl] : '')))));
    if (atBottom) v.msgs.scrollTop = v.msgs.scrollHeight;
  }

  /* ---------------- dialogs ---------------- */

  async function verifyDialog(c) {
    if (!c.peerKey) return;
    const groups = await SC.safetyNumber(state.identity.pub, SC.unb64u(c.peerKey));
    const contact = state.contacts[c.peerKey];
    const verified = !!(contact && contact.verified);
    const r = await openDialog('Verify ' + c.name, [
      h('p', { class: 'mut' }, 'Compare these numbers with your contact in person or on a voice/video call. If they match on both screens, no one is intercepting this chat.'),
      h('div', { class: 'safety', 'aria-label': 'Safety number' }, groups.map((g) => h('span', null, g))),
      h('p', { class: 'mut small-t' }, 'Don\'t compare them over this chat: an attacker in the middle could fake that.'),
    ], [
      { label: 'Close', value: 'cancel', cls: 'ghost' },
      verified ? { label: 'Mark as not verified', value: 'unverify', cls: '' } : { label: 'They match: mark verified', value: 'verify', cls: 'primary' },
    ]);
    if (r === 'verify' || r === 'unverify') {
      state.contacts[c.peerKey] = { name: c.name, ...(state.contacts[c.peerKey] || {}), verified: r === 'verify' };
      addMsg(c, 'sys', r === 'verify' ? `You marked ${c.name} as verified.` : `You marked ${c.name} as not verified.`);
      await persist();
      refresh(c);
    }
  }

  async function renameDialog(c) {
    const input = h('input', { type: 'text', value: c.name, maxlength: '60', 'aria-label': 'Name', autocomplete: 'off' });
    const r = await openDialog('Rename contact', [h('label', { class: 'f' }, 'Name (only stored on your device)', input)], [
      { label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Save', value: 'ok', cls: 'primary' },
    ]);
    const name = input.value.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, 60);
    if (r !== 'ok' || !name) return;
    c.name = name;
    state.contacts[c.peerKey] = { verified: false, ...(state.contacts[c.peerKey] || {}), name };
    await persist();
    refresh(c);
  }

  async function settingsDialog() {
    const s = state.settings;
    const radio = (val, label, hint) => h('label', { class: 'chk' },
      h('input', { type: 'radio', name: 'ice', value: val, checked: s.ice === val }),
      h('span', null, label, hint ? h('span', { class: 'mut small-t' }, h('br'), hint) : null));
    const url = h('input', { type: 'text', value: s.turnUrl, placeholder: 'turn:turn.example.com:3478 or stun:…', spellcheck: 'false', autocomplete: 'off' });
    const user = h('input', { type: 'text', value: s.turnUser, autocomplete: 'off', spellcheck: 'false' });
    const pass = h('input', { type: 'password', value: s.turnPass, autocomplete: 'off' });
    const relay = h('input', { type: 'checkbox', checked: s.relayOnly });
    const ttl = h('select', null, TTLS.map((t) => h('option', { value: String(t), selected: t === s.ttl ? true : null }, TTL_LABEL[t])));
    ttl.value = String(s.ttl);
    const err = h('p', { class: 'err', role: 'alert' });
    for (;;) {
      const r = await openDialog('Settings', [
        h('p', { class: 'mut small-t' }, 'Changes apply to new chats.' + (state.vk ? '' : ' Settings are forgotten when you close the tab unless you keep your identity on this device.')),
        h('fieldset', { class: 'card' }, h('legend', null, 'How to find a direct route'),
          radio('cloudflare', 'Cloudflare STUN (works for most people)', 'Cloudflare\'s STUN server sees your IP address when a chat is set up, but never your messages.'),
          radio('none', 'No servers at all', 'Only works on the same network or with open connections. Nothing outside the two devices is contacted.'),
          radio('custom', 'My own STUN/TURN server'),
          h('label', { class: 'f' }, 'Server URL', url),
          h('label', { class: 'f' }, 'TURN username (optional)', user),
          h('label', { class: 'f' }, 'TURN password (optional)', pass),
          h('label', { class: 'chk' }, relay, h('span', null, 'Relay only: hide my IP address from my contact', h('span', { class: 'mut small-t' }, h('br'), 'Needs a TURN server. All traffic goes through it, still end-to-end encrypted.')))),
        h('label', { class: 'f' }, 'Default disappearing timer for new chats', ttl),
        err,
      ], [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Save', value: 'ok', cls: 'primary' }]);
      if (r !== 'ok') return;
      const picked = $('dlgBody').querySelector('input[name=ice]:checked');
      const next = cleanSettings({
        ice: picked ? picked.value : s.ice, turnUrl: url.value.trim(), turnUser: user.value, turnPass: pass.value,
        relayOnly: relay.checked, ttl: Number(ttl.value),
      });
      if (next.ice === 'custom' && !/^(stun|stuns|turn|turns):[^\s]+$/i.test(next.turnUrl)) { err.textContent = 'Enter a server URL starting with stun:, turn: or turns:'; continue; }
      if (next.relayOnly && !(next.ice === 'custom' && /^turns?:/i.test(next.turnUrl))) { err.textContent = 'Relay only needs your own TURN server (turn: or turns: URL).'; continue; }
      state.settings = next;
      await persist();
      return;
    }
  }

  async function saveIdentityDialog() {
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passphrase' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Repeat passphrase' });
    const err = h('p', { class: 'err', role: 'alert' });
    for (;;) {
      const r = await openDialog('Keep identity on this device', [
        h('p', { class: 'mut' }, 'Your identity key, contact names and settings are encrypted with your passphrase (AES-256, PBKDF2 with 600,000 rounds) and stored only in this browser. Messages are never saved.'),
        h('p', { class: 'warnbox' }, 'There is no recovery. If you forget the passphrase, the identity is gone. Use a long passphrase: 4 or more random words is good.'),
        h('label', { class: 'f' }, 'Passphrase (at least 12 characters)', p1),
        h('label', { class: 'f' }, 'Repeat passphrase', p2),
        err,
      ], [{ label: 'Cancel', value: 'cancel', cls: 'ghost' }, { label: 'Encrypt and keep', value: 'ok', cls: 'primary' }]);
      if (r !== 'ok') { p1.value = p2.value = ''; return; }
      if (p1.value.length < 12) { err.textContent = 'Use at least 12 characters.'; continue; }
      if (p1.value !== p2.value) { err.textContent = "The passphrases don't match."; continue; }
      const vk = await SC.newVaultKey(p1.value);
      p1.value = p2.value = '';
      if (state.wiped) return;
      state.vk = vk;
      await persist();
      $('tempBanner').hidden = true;
      return;
    }
  }

  async function identityDialog() {
    const r = await openDialog('Your identity', [
      h('p', null, 'Your ID: ', h('b', { class: 'mono' }, state.myShort)),
      h('p', { class: 'mut' }, 'Your identity is a cryptographic key made on this device. It is not linked to any name, number or email. Contacts see this ID when you chat.'),
      h('p', { class: 'mut small-t' }, state.vk ? 'Stored on this device, encrypted with your passphrase.' : 'Temporary: it disappears when you close this tab.'),
    ], [
      { label: 'Close', value: 'cancel', cls: 'ghost' },
      { label: 'New identity', value: 'new', cls: '' },
      state.vk ? { label: 'Forget saved identity', value: 'forget', cls: 'danger' } : { label: 'Keep on this device', value: 'keep', cls: 'primary' },
    ]);
    if (r === 'keep') return saveIdentityDialog();
    if (r === 'forget') {
      if (!(await confirmDialog('Forget saved identity?', 'This deletes the encrypted identity, contact names and settings from this device. Your current chats stay open until you close the tab.', 'Forget', 'danger fill'))) return;
      store(() => localStorage.removeItem(VAULT));
      state.vk = null;
      $('tempBanner').hidden = false;
    }
    if (r === 'new') {
      if (!(await confirmDialog('Create a new identity?', 'New chats will use a brand-new ID. Open chats keep the old one until they end. Contacts who verified you will need to verify again.', 'Create new identity'))) return;
      await setIdentity(await SC.generateIdentity());
      state.contacts = {};
      await persist();
    }
  }

  async function wipeAll() {
    if (!(await confirmDialog('Wipe everything?', 'This closes every chat, erases all messages and keys from memory, and deletes anything saved on this device. It cannot be undone.', 'Wipe now', 'danger fill'))) return;
    panicWipe();
  }

  function panicWipe() {
    state.wiped = true; // first, before anything else, so no in-flight save can write
    for (const c of state.chats.values()) { teardown(c); c.msgs.length = 0; }
    state.chats.clear();
    store(() => localStorage.removeItem(VAULT));
    store(() => sessionStorage.clear());
    state.identity = null; state.vk = null; state.contacts = {};
    document.body.replaceChildren();
    location.replace(location.pathname);
  }

  /* ---------------- start-up ---------------- */

  function lockedView(blob) {
    $('app').classList.add('locked');
    const pass = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passphrase' });
    const err = h('p', { class: 'err', role: 'alert' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Unlock');
    const form = h('form', { class: 'card' }, h('label', { class: 'f' }, 'Passphrase', pass), h('div', { class: 'row' }, btn), err);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = ''; btn.disabled = true; btn.textContent = 'Unlocking…';
      try {
        const { data, vk } = await SC.openVault(pass.value, blob);
        pass.value = '';
        const id = await SC.importIdentity(SC.unb64u(data.id.k), SC.unb64u(data.id.p));
        state.vk = vk;
        state.contacts = cleanContacts(data.contacts);
        state.settings = cleanSettings(data.settings);
        await setIdentity(id);
        unlocked();
      } catch (ex) {
        err.textContent = ex.message === 'wrong passphrase' ? 'Wrong passphrase.' : 'Could not open the saved identity.';
        btn.disabled = false; btn.textContent = 'Unlock';
      }
    });
    $('panel').replaceChildren(h('div', { class: 'page' },
      h('h1', null, 'Unlock Sealed'),
      h('p', { class: 'mut' }, 'An encrypted identity is saved on this device.'),
      form,
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onclick: async () => { await setIdentity(await SC.generateIdentity()); unlocked(); } }, 'Use a temporary identity instead'),
        h('button', { class: 'btn danger', type: 'button', onclick: async () => {
          if (await confirmDialog('Delete saved identity?', 'The saved identity, contact names and settings will be erased from this device.', 'Delete', 'danger fill')) {
            store(() => localStorage.removeItem(VAULT));
            await setIdentity(await SC.generateIdentity()); unlocked();
          }
        } }, 'Delete saved identity'))));
    setTimeout(() => pass.focus(), 0);
  }

  function unlocked() {
    $('app').classList.remove('locked');
    document.querySelectorAll('#settingsBtn, #myId, #newChatBtn').forEach((b) => { b.disabled = false; });
    render();
  }

  async function boot() {
    document.body.classList.remove('booting');
    $('settingsBtn').addEventListener('click', settingsDialog);
    $('wipeBtn').addEventListener('click', wipeAll);
    $('myId').addEventListener('click', identityDialog);
    $('saveIdBtn').addEventListener('click', saveIdentityDialog);
    $('newChatBtn').addEventListener('click', () => select(null));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.current) refresh(state.current); });
    // Close connections and drop keys when the tab goes away.
    window.addEventListener('pagehide', () => { for (const c of state.chats.values()) teardown(c); });

    const ok = !!(window.RTCPeerConnection && window.CompressionStream && window.DecompressionStream && SC && (await SC.supported()));
    if (!ok) {
      $('panel').replaceChildren(h('div', { class: 'page' }, h('h1', null, 'This browser is not supported'),
        h('p', null, 'Sealed needs a current browser with built-in X25519/Ed25519 cryptography and WebRTC: Firefox, Chrome, Edge, Brave or Safari, updated.')));
      return;
    }
    document.querySelectorAll('#settingsBtn, #myId, #newChatBtn').forEach((b) => { b.disabled = true; });
    const blob = store(() => localStorage.getItem(VAULT));
    if (blob) lockedView(blob);
    else { await setIdentity(await SC.generateIdentity()); unlocked(); }
  }

  boot();
})();
