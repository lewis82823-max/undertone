/* The Dark Side: boot. Cookie consent, on-device encrypted profiles and the storage layer.
   Runs before the app scripts, restores any signed-in session (which needs async WebCrypto),
   then loads the rest of the app in order.

   Where things live:
   - Cookie  ds_consent  : your cookie choice {m: memory on?}  (essential, 1 year)
   - Cookie  ds_session  : which profile is signed in            (essential, session or 30 days)
   - localStorage dsx.profiles      : list of profiles on this device (name, salt, password check)
   - localStorage dsx.vault.<id>    : that profile's data, AES-GCM encrypted with a key from its password
   - localStorage dsx.key.<id>      : the key, only if "Keep me signed in" was ticked
   - sessionStorage dsx.key.<id>    : the key for this tab session otherwise
   - localStorage darkside.*        : guest memory, only if the Memory cookie category is allowed */
(function () {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 250000;
  const GUEST = 'darkside.';

  /* ---------- small helpers ---------- */
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  const ss = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  const b64 = (buf) => { let s = ''; new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

  const cookie = {
    get(name) {
      const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    },
    set(name, value, maxAgeSec) {
      let c = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax`;
      if (maxAgeSec) c += `; Max-Age=${maxAgeSec}`;
      if (location.protocol === 'https:') c += '; Secure';
      document.cookie = c;
    },
    del(name) { document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`; }
  };

  /* ---------- consent ---------- */
  function readConsent() {
    try { const c = JSON.parse(cookie.get('ds_consent') || 'null'); return c && typeof c.m === 'boolean' ? c : null; } catch (e) { return null; }
  }
  let consent = readConsent();
  const memoryAllowed = () => !!(consent && consent.m);
  function guestKeys() {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(GUEST)) out.push(k); } } catch (e) { /* ignore */ }
    return out;
  }
  function setConsent(memory) {
    const was = memoryAllowed();
    consent = { m: !!memory, t: Date.now() };
    cookie.set('ds_consent', JSON.stringify(consent), 365 * 864e2);
    if (!memory) guestKeys().forEach(ls.del);                       // withdrawing consent wipes guest memory
    if (memory && !was && !session) Object.keys(mem).forEach((k) => ls.set(GUEST + k, JSON.stringify(mem[k]))); // keep what this visit did
  }

  /* ---------- profiles & crypto ---------- */
  const profiles = () => { try { return JSON.parse(ls.get('dsx.profiles') || '[]'); } catch (e) { return []; } };
  const saveProfiles = (list) => ls.set('dsx.profiles', JSON.stringify(list));

  async function derive(password, saltBytes) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: ITER, hash: 'SHA-256' }, base, 512));
    const keyBytes = bits.slice(0, 32);
    const verifier = hex(await crypto.subtle.digest('SHA-256', bits.slice(32)));
    return { keyBytes, verifier };
  }
  const importKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
    return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(ct) });
  }
  async function open(key, sealed) {
    if (!sealed) return {};
    const { iv, ct } = JSON.parse(sealed);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
    return JSON.parse(dec.decode(pt));
  }

  /* ---------- session ---------- */
  let session = null;    // { profile, key, data }
  const mem = {};        // guest data when memory is not allowed (lost on reload)

  let saving = Promise.resolve(), saveT = 0;
  function persistSoon() {
    if (!session) return;
    clearTimeout(saveT);
    saveT = setTimeout(flush, 150);
  }
  function flush() {
    if (!session) return saving;
    const s = session;
    saving = saving.then(async () => { ls.set('dsx.vault.' + s.profile.id, await seal(s.key, s.data)); }).catch(() => { /* storage full */ });
    return saving;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(saveT); flush(); } });

  async function restore() {
    const id = cookie.get('ds_session');
    if (!id) return;
    const p = profiles().find((x) => x.id === id);
    const raw = ss.get('dsx.key.' + id) || ls.get('dsx.key.' + id);
    if (!p || !raw) { cookie.del('ds_session'); return; }
    try {
      const key = await importKey(unb64(raw));
      session = { profile: p, key, data: await open(key, ls.get('dsx.vault.' + id)) };
    } catch (e) { cookie.del('ds_session'); ss.del('dsx.key.' + id); ls.del('dsx.key.' + id); }
  }

  function startSession(p, keyBytes, remember) {
    const raw = b64(keyBytes);
    ss.set('dsx.key.' + p.id, raw);
    if (remember) ls.set('dsx.key.' + p.id, raw); else ls.del('dsx.key.' + p.id);
    cookie.set('ds_session', p.id, remember ? 30 * 864e2 : 0);
  }

  const auth = {
    profiles: () => profiles().map(({ id, name, created }) => ({ id, name, created })),
    current: () => (session ? { id: session.profile.id, name: session.profile.name } : null),

    async create(name, password, { remember, bringGuest } = {}) {
      name = name.trim();
      if (name.length < 2 || name.length > 32) throw new Error('Pick a name between 2 and 32 characters.');
      if (password.length < 8) throw new Error('Use a password of at least 8 characters.');
      const list = profiles();
      if (list.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new Error('A profile with that name already exists on this device.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const { keyBytes, verifier } = await derive(password, salt);
      const p = { id: hex(crypto.getRandomValues(new Uint8Array(8))), name, salt: b64(salt), verifier, created: Date.now() };
      const data = bringGuest ? store.snapshot() : {};
      list.push(p); saveProfiles(list);
      ls.set('dsx.vault.' + p.id, await seal(await importKey(keyBytes), data));
      // moved, not copied: don't leave an unencrypted guest copy behind
      if (bringGuest) { guestKeys().forEach(ls.del); Object.keys(mem).forEach((k) => delete mem[k]); }
      startSession(p, keyBytes, remember);
    },

    async signIn(name, password, { remember } = {}) {
      const p = profiles().find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
      if (!p) throw new Error('No profile with that name on this device.');
      const { keyBytes, verifier } = await derive(password, unb64(p.salt));
      if (verifier !== p.verifier) throw new Error('Wrong password.');
      // make sure the vault opens before we call it a success
      await open(await importKey(keyBytes), ls.get('dsx.vault.' + p.id));
      startSession(p, keyBytes, remember);
    },

    async signOut() {
      if (!session) return;
      clearTimeout(saveT); await flush();
      const id = session.profile.id;
      ss.del('dsx.key.' + id); ls.del('dsx.key.' + id); cookie.del('ds_session');
      session = null;
    },

    async changePassword(oldPw, newPw) {
      if (!session) throw new Error('Not signed in.');
      if (newPw.length < 8) throw new Error('Use a new password of at least 8 characters.');
      const p = session.profile;
      if ((await derive(oldPw, unb64(p.salt))).verifier !== p.verifier) throw new Error('Current password is wrong.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const { keyBytes, verifier } = await derive(newPw, salt);
      const key = await importKey(keyBytes);
      ls.set('dsx.vault.' + p.id, await seal(key, session.data));
      const list = profiles().map((x) => (x.id === p.id ? Object.assign(x, { salt: b64(salt), verifier }) : x));
      saveProfiles(list);
      session.profile = list.find((x) => x.id === p.id);
      session.key = key;
      startSession(session.profile, keyBytes, !!ls.get('dsx.key.' + p.id));
    },

    async deleteProfile(password) {
      if (!session) throw new Error('Not signed in.');
      const p = session.profile;
      if ((await derive(password, unb64(p.salt))).verifier !== p.verifier) throw new Error('Wrong password.');
      clearTimeout(saveT);
      session = null;
      ls.del('dsx.vault.' + p.id); ls.del('dsx.key.' + p.id); ss.del('dsx.key.' + p.id); cookie.del('ds_session');
      saveProfiles(profiles().filter((x) => x.id !== p.id));
    },

    flush
  };

  /* ---------- storage used by the app ---------- */
  const store = {
    get(k, d) {
      let v;
      if (session) v = session.data[k];
      else if (memoryAllowed()) { const raw = ls.get(GUEST + k); try { v = raw == null ? undefined : JSON.parse(raw); } catch (e) { v = undefined; } }
      else v = mem[k];
      return v === undefined ? d : v;
    },
    set(k, v) {
      if (session) { session.data[k] = v; persistSoon(); return; }
      mem[k] = v;
      if (memoryAllowed()) ls.set(GUEST + k, JSON.stringify(v));
    },
    snapshot() {
      if (session) return JSON.parse(JSON.stringify(session.data));
      const out = Object.assign({}, mem);
      if (memoryAllowed()) guestKeys().forEach((k) => { try { out[k.slice(GUEST.length)] = JSON.parse(ls.get(k)); } catch (e) { /* skip */ } });
      return out;
    },
    replaceAll(obj) { Object.keys(obj || {}).forEach((k) => store.set(k, obj[k])); }
  };

  function wipeDevice() {
    guestKeys().forEach(ls.del);
    const extra = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('dsx.')) extra.push(k); } } catch (e) { /* ignore */ }
    extra.forEach(ls.del);
    try { Object.keys(sessionStorage).filter((k) => k.startsWith('dsx.')).forEach(ss.del); } catch (e) { /* ignore */ }
    cookie.del('ds_session'); cookie.del('ds_consent');
    session = null; consent = null;
  }

  window.DS_STORE = store;
  window.DS_AUTH = auth;
  window.DS_CONSENT = { get: () => consent, set: setConsent, memoryAllowed, wipeDevice };

  /* ---------- site config (edited by the owner in admin.html) ---------- */
  const DEFAULT_CONFIG = {
    site: {}, announcement: { on: false }, maintenance: { on: false },
    features: { investigate: true, viral: true, toolkit: true, case: true, profiles: true, background: true, points: true, mytools: true, customise: true },
    appearance: { defaultView: 'auto' }
  };
  const isOwnerDevice = !!ls.get('dsx.admin');
  const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(','); };
  function loadConfig() {
    return fetch('config.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
      .then((c) => {
        const cfg = {};
        Object.keys(DEFAULT_CONFIG).forEach((k) => { cfg[k] = Object.assign({}, DEFAULT_CONFIG[k], c[k] || {}); });
        return cfg;
      });
  }
  function applyConfig(cfg) {
    window.DS_CONFIG = cfg;
    const root = document.documentElement.style;
    const a = hexRgb(cfg.appearance.accent), b = hexRgb(cfg.appearance.accent2);
    if (a) root.setProperty('--acc-rgb', a);
    if (b) root.setProperty('--acc2-rgb', b);
    const S = cfg.site;
    if (S.title) document.title = S.title;
    if (S.description) { const m = document.querySelector('meta[name=description]'); if (m) m.content = S.description; }
    if (S.name) { const n = document.querySelector('.brand-name'); if (n) n.textContent = S.name; }
    if (S.footer) { const f = document.querySelector('.ftr span'); if (f) f.textContent = S.footer; }
    // features: hide tabs and their panes
    const F = cfg.features;
    ['investigate', 'viral', 'toolkit', 'case'].forEach((k) => {
      if (F[k] !== false) return;
      document.querySelectorAll(`[data-mode="${k}"]`).forEach((el) => el.remove());
      const pane = document.querySelector(`[data-pane="${k}"]`); if (pane) pane.dataset.disabled = '1';
    });
    if (F.profiles === false) { const a2 = document.querySelector('.acct'); if (a2) a2.remove(); }
    if (F.background === false) { const r = document.getElementById('rainBtn'); if (r) r.remove(); document.body.classList.add('no-rain'); }
    // owner link in the footer, only on the owner's device
    if (isOwnerDevice) { const f = document.querySelector('.ftr span:last-child'); if (f) f.insertAdjacentHTML('afterbegin', '<a href="admin.html" class="owner-link">Admin</a> · '); }
    // announcement
    const A = cfg.announcement;
    let dismissed = null; try { dismissed = localStorage.getItem('dsx.ann') || sessionStorage.getItem('dsx.ann'); } catch (e) { /* ignore */ }
    if (A.on && A.text && String(A.id) !== dismissed) {
      const bar = document.createElement('div');
      bar.className = 'announce ' + (['info', 'success', 'warn', 'alert'].includes(A.style) ? A.style : 'info');
      bar.setAttribute('role', 'status');
      const t = document.createElement('span'); t.textContent = A.text; bar.appendChild(t);
      if (A.link && /^https?:\/\//i.test(A.link)) { const l = document.createElement('a'); l.href = A.link; l.target = '_blank'; l.rel = 'noopener noreferrer'; l.textContent = A.linkText || 'Learn more'; bar.appendChild(l); }
      if (A.dismissible !== false) {
        const x = document.createElement('button'); x.className = 'ann-x'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '✕';
        x.onclick = () => { bar.remove(); try { (memoryAllowed() ? localStorage : sessionStorage).setItem('dsx.ann', String(A.id)); } catch (e) { /* ignore */ } };
        bar.appendChild(x);
      }
      document.body.insertBefore(bar, document.querySelector('.hdr'));
    }
    // maintenance
    if (cfg.maintenance.on) {
      if (isOwnerDevice) {
        const n = document.createElement('div'); n.className = 'announce warn'; n.textContent = 'Maintenance mode is ON. Visitors see a maintenance page; you can see the site because this is your owner device.';
        document.body.insertBefore(n, document.body.firstChild);
      } else {
        document.body.innerHTML = '';
        const m = document.createElement('main'); m.className = 'maint';
        const h = document.createElement('h1'); h.textContent = S.name || 'The Dark Side';
        const p = document.createElement('p'); p.textContent = cfg.maintenance.message || 'Down for maintenance. Back soon.';
        m.append(h, p); document.body.appendChild(m);
        return false;
      }
    }
    return true;
  }

  /* ---------- visitor preferences (Customise panel) ---------- */
  const PREF_DEFAULTS = { theme: 'site', a: '#36f07f', b: '#f0b43c', size: 'm', font: 'modern', contrast: false, density: 'comfy', motion: 'full', start: '', hide: [] };
  const THEMES = { signal: ['#36f07f', '#f0b43c'], phosphor: ['#9dff3a', '#5fd3ff'], amber: ['#ffb000', '#ff6a3d'], ice: ['#5ec8ff', '#c8a2ff'], red: ['#ff4f5e', '#ffc04d'], paper: ['#e8e4d8', '#c9b26b'] };
  function getPrefs() { const p = store.get('prefs', {}); return Object.assign({}, PREF_DEFAULTS, p && typeof p === 'object' ? p : {}); }
  function applyPrefs(p) {
    const html = document.documentElement, cl = html.classList;
    ['fs-s', 'fs-l', 'fs-xl', 'font-mono', 'font-legible', 'hc', 'compact', 'calm'].forEach((c) => cl.remove(c));
    if (p.size !== 'm') cl.add('fs-' + p.size);
    if (p.font === 'mono') cl.add('font-mono');
    if (p.font === 'legible') cl.add('font-legible');
    if (p.contrast) cl.add('hc');
    if (p.density === 'compact') cl.add('compact');
    if (p.motion === 'reduced') cl.add('calm');
    const cfg = window.DS_CONFIG || { appearance: {} };
    const pair = p.theme === 'custom' ? [p.a, p.b] : THEMES[p.theme] || [cfg.appearance.accent, cfg.appearance.accent2];
    const a = hexRgb(pair[0]) || '54,240,127', b = hexRgb(pair[1]) || '240,180,60';
    html.style.setProperty('--acc-rgb', a); html.style.setProperty('--acc2-rgb', b);
    document.querySelectorAll('.tab-list [data-mode]').forEach((t) => { t.hidden = (p.hide || []).includes(t.dataset.mode); });
  }
  window.DS_PREFS = { get: getPrefs, set(p) { store.set('prefs', p); applyPrefs(p); }, apply: applyPrefs, THEMES, DEFAULTS: PREF_DEFAULTS };

  /* ---------- load the app ---------- */
  const SCRIPTS = ['app.js', 'live.js', 'investigate.js', 'viral.js', 'toolkit.js', 'tools2.js', 'tools3.js', 'shell.js', 'board.js', 'home.js', 'palette.js', 'mytools.js', 'points.js', 'customise.js', 'account.js'];
  const load = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Failed to load ' + src));
    document.body.appendChild(s);
  });
  let run = true;
  loadConfig()
    .then((cfg) => { run = applyConfig(cfg); })
    .then(() => (run && window.crypto && crypto.subtle ? restore() : null))
    .catch(() => {})
    .then(() => { if (run) { try { applyPrefs(getPrefs()); } catch (e) { /* ignore bad prefs */ } } })
    .then(() => (run ? SCRIPTS.reduce((p, s) => p.then(() => load(s)), Promise.resolve()) : null))
    .catch((e) => { document.body.insertAdjacentHTML('beforeend', `<p style="position:fixed;bottom:60px;left:16px;color:#ff6b81">${e.message}</p>`); });
  // offline support: only on https (or localhost); network-first, so updates are never held back
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
