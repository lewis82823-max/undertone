/* The Dark Side: Owner Console.
   Security model: the site is static, so the real gate is GitHub. Signing in needs a GitHub token that
   belongs to the account that OWNS the repository, with write access to it. The token is stored only on
   this device, encrypted (AES-GCM) with a key derived from the admin password (PBKDF2, 310k rounds), and is
   held in memory only while unlocked. Every change is committed to the repo, which redeploys the live site. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 310000;
  const SITE_DIR = 'darkside/';
  const KEY = 'dsx.admin';

  /* ---------- storage & crypto ---------- */
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }, del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } } };
  const b64 = (buf) => { let s = ''; new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function derive(pw, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, 512));
    return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), verifier: hex(await crypto.subtle.digest('SHA-256', bits.slice(32))) };
  }
  async function seal(key, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text))) }; }
  async function unseal(key, v) { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.ct))); }
  const vault = () => { try { return JSON.parse(ls.get(KEY) || 'null'); } catch (e) { return null; } };

  function guessRepo() {
    const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
    if (/\.github\.io$/.test(h) && seg) return `${h.split('.')[0]}/${seg}`;
    return 'lewis82823-max/undertone';
  }

  /* ---------- toast ---------- */
  let tT = 0;
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), 3200); };

  /* ---------- GitHub API ---------- */
  let TOKEN = null, REPO = null, LOGIN = null;
  async function gh(path, opts = {}, token = TOKEN) {
    const r = await fetch('https://api.github.com' + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', Authorization: 'Bearer ' + token }, opts.body ? { 'Content-Type': 'application/json' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    });
    if (!r.ok) {
      let msg = `GitHub said ${r.status}`;
      try { const j = await r.json(); if (j.message) msg += `: ${j.message}`; } catch (e) { /* ignore */ }
      const err = new Error(msg); err.status = r.status; throw err;
    }
    return r.status === 204 ? null : r.json();
  }
  const b64utf8 = (s) => dec.decode(unb64(s.replace(/\n/g, '')));
  async function readFile(path, ref = 'main') {
    const j = await gh(`/repos/${REPO}/contents/${path}?ref=${encodeURIComponent(ref)}`);
    return b64utf8(j.content);
  }
  async function verifyToken(token, repo) {
    const user = await gh('/user', {}, token);
    const r = await gh(`/repos/${repo}`, {}, token);
    if (r.owner.login.toLowerCase() !== user.login.toLowerCase()) throw new Error(`This token belongs to @${user.login}, but the site is owned by @${r.owner.login}. Only the owner can sign in.`);
    if (r.permissions && r.permissions.push === false) throw new Error('This token can read the repository but can’t change it. Give it “Contents: Read and write”.');
    return user.login;
  }
  // One commit for any number of files, so the site redeploys once.
  async function commitFiles(files, message) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ref = await gh(`/repos/${REPO}/git/ref/heads/main`);
      const head = ref.object.sha;
      const base = await gh(`/repos/${REPO}/git/commits/${head}`);
      const tree = [];
      for (const [path, content] of Object.entries(files)) {
        const blob = await gh(`/repos/${REPO}/git/blobs`, { method: 'POST', body: { content, encoding: 'utf-8' } });
        tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const t = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
      const c = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: { message, tree: t.sha, parents: [head] } });
      try { await gh(`/repos/${REPO}/git/refs/heads/main`, { method: 'PATCH', body: { sha: c.sha } }); return c; }
      catch (e) { if (e.status !== 422 || attempt === 2) throw e; /* someone else pushed first (e.g. the schedule bot): rebuild on the new head */ }
    }
    return null;
  }

  /* ---------- data.js <-> tree ---------- */
  function parseData(js) {
    const i = js.indexOf('window.DARKSIDE_DATA');
    if (i < 0) throw new Error('data.js is not in the expected format');
    const body = js.slice(js.indexOf('=', i) + 1).trim().replace(/;\s*$/, '');
    return JSON.parse(body);
  }
  const DATA_HEADER = `/* The Dark Side — resource tree. Edited with the Owner Console (admin.html).
   Branch: [name, [children...]]
   Leaf:   [name, url, flags, description]
   flags: T = tool you install and run yourself, D = Google dork / search operator,
          R = registration required, M = edit the URL by hand to search. */
`;
  function genData(tree) {
    const leaf = (n) => '[' + [n[0], n[1], n[2] || '', n[3] || ''].map((x) => JSON.stringify(x)).join(', ') + ']';
    const fmt = (n, ind) => (Array.isArray(n[1])
      ? `${ind}[${JSON.stringify(n[0])}, [\n${n[1].map((c) => fmt(c, ind + '  ')).join(',\n')}\n${ind}]]`
      : ind + leaf(n));
    return DATA_HEADER + 'window.DARKSIDE_DATA = ' + fmt(tree, '').trimStart() + ';\n';
  }
  const countTree = (t) => { let tools = 0; (function w(n) { if (Array.isArray(n[1])) n[1].forEach(w); else tools++; })(t); return { tools, cats: Array.isArray(t[1]) ? t[1].filter((c) => Array.isArray(c[1])).length : 0 }; };

  /* ---------- state ---------- */
  const S = { cfg: null, cfgSaved: '', data: null, dataSaved: '', sec: 'dashboard', sel: [] };
  const cfgText = () => JSON.stringify(S.cfg, null, 2) + '\n';
  const dirty = () => S.cfg && (cfgText() !== S.cfgSaved || genData(S.data) !== S.dataSaved);
  function refreshBar() {
    const d = dirty();
    $('#pubbar').hidden = !d;
    if (d) {
      const parts = [];
      if (cfgText() !== S.cfgSaved) parts.push('site settings');
      if (genData(S.data) !== S.dataSaved) parts.push('directory');
      $('#pubMsg').textContent = `Unpublished changes: ${parts.join(' and ')}`;
    }
  }
  window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- lock screen ---------- */
  let fails = 0, waitUntil = 0;
  function showLock() {
    TOKEN = null;
    $('#app').hidden = true; $('#lock').hidden = false;
    const body = $('#lockBody');
    if (!window.crypto || !crypto.subtle) { body.innerHTML = '<p class="warn">The Owner Console needs a secure (https) connection.</p>'; return; }
    const v = vault();
    if (!v) {
      body.innerHTML = `<p class="muted">Set up owner access on this device. Your site has no server, so the key to your site is a GitHub token only you can create. It’s encrypted here with your admin password and never leaves this device.</p>
        <ol class="steps">
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">GitHub → New fine-grained token</a>, signed in as the site owner.</li>
          <li>Name it <code>Dark Side admin</code> and pick an expiry (90 days is a good balance).</li>
          <li><b>Repository access</b>: “Only select repositories” → <code>${esc(guessRepo().split('/')[1])}</code>.</li>
          <li><b>Permissions</b> → Repository: <b>Contents: Read and write</b>, <b>Issues: Read and write</b> (for visitors' tool suggestions) and <b>Actions: Read-only</b>.</li>
          <li>Generate, copy the token, and paste it below.</li>
        </ol>
        <form id="setupF" class="stack">
          <label><span>GitHub token</span><input name="token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…" required></label>
          <label><span>Admin password (12+ characters, used to unlock this console)</span><input name="pw" type="password" autocomplete="new-password" minlength="12" required></label>
          <label><span>Confirm admin password</span><input name="pw2" type="password" autocomplete="new-password" minlength="12" required></label>
          <details><summary class="muted small">Advanced</summary><label><span>Repository</span><input name="repo" value="${esc(guessRepo())}" spellcheck="false"></label></details>
          <p class="form-err" role="alert"></p>
          <button class="btn go big">Verify &amp; set up</button>
        </form>`;
      $('#setupF').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target, err = $('.form-err', f), btn = $('button.big', f);
        err.textContent = '';
        if (f.pw.value !== f.pw2.value) { err.textContent = 'The passwords don’t match.'; return; }
        btn.disabled = true; btn.textContent = 'Checking with GitHub…';
        try {
          const repo = f.repo.value.trim(), token = f.token.value.trim();
          const login = await verifyToken(token, repo);
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const { key, verifier } = await derive(f.pw.value, salt);
          ls.set(KEY, JSON.stringify({ v: 1, login, repo, salt: b64(salt), verifier, token: await seal(key, token), created: Date.now(), autoLock: 30 }));
          TOKEN = token; REPO = repo; LOGIN = login;
          await startConsole();
        } catch (ex) { err.textContent = ex.status === 401 ? 'GitHub rejected that token. Check you copied all of it.' : ex.message; btn.disabled = false; btn.textContent = 'Verify & set up'; }
      });
      return;
    }
    body.innerHTML = `<p class="muted">Signed in to GitHub as <b>@${esc(v.login)}</b> on this device. Enter your admin password to unlock.</p>
      <form id="unlockF" class="stack">
        <input type="text" name="u" value="${esc(v.login)}" autocomplete="username" hidden>
        <label><span>Admin password</span><input name="pw" type="password" autocomplete="current-password" required autofocus></label>
        <p class="form-err" role="alert"></p>
        <button class="btn go big">Unlock</button>
      </form>
      <button class="link-btn small" id="forget">Not you, or lost the password? Remove owner access from this device</button>`;
    $('#unlockF').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target, err = $('.form-err', f), btn = $('button.big', f);
      const wait = Math.ceil((waitUntil - Date.now()) / 1000);
      if (wait > 0) { err.textContent = `Too many tries. Wait ${wait}s.`; return; }
      btn.disabled = true; btn.textContent = 'Unlocking…'; err.textContent = '';
      try {
        const { key, verifier } = await derive(f.pw.value, unb64(v.salt));
        if (verifier !== v.verifier) throw new Error('Wrong password.');
        const token = await unseal(key, v.token);
        btn.textContent = 'Checking with GitHub…';
        LOGIN = await verifyToken(token, v.repo);
        TOKEN = token; REPO = v.repo; fails = 0;
        await startConsole();
      } catch (ex) {
        if (ex.message === 'Wrong password.') { fails++; if (fails >= 3) waitUntil = Date.now() + Math.min(60, 2 ** (fails - 2)) * 1000; }
        err.textContent = ex.status === 401 ? 'Your GitHub token has expired or was revoked. Remove owner access below and set up again with a new token.' : ex.message;
        btn.disabled = false; btn.textContent = 'Unlock';
      }
    });
    $('#forget').onclick = () => { if (confirm('Remove owner access from this device? The live site is not affected. You can set up again with a GitHub token.')) { ls.del(KEY); showLock(); } };
  }

  /* ---------- idle auto-lock ---------- */
  let lastActive = Date.now();
  ['pointerdown', 'keydown', 'scroll'].forEach((ev) => window.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => {
    const v = vault();
    if (!TOKEN || !v || !v.autoLock) return;
    if (Date.now() - lastActive > v.autoLock * 60000 && !dirty()) { showLock(); toast('Locked after inactivity'); }
  }, 20000);
  $('#lockNow').onclick = () => { if (dirty() && !confirm('You have unpublished changes. Lock anyway and lose them?')) return; S.cfg = null; showLock(); };

  /* ---------- start ---------- */
  async function startConsole() {
    $('#lock').hidden = true; $('#app').hidden = false;
    $('#whoami').textContent = '@' + LOGIN + ' · ' + REPO;
    $('#main').innerHTML = '<p class="muted pad">Loading your site from GitHub…</p>';
    const [cfgRaw, dataRaw] = await Promise.all([
      readFile(SITE_DIR + 'config.json').catch(() => '{}'),
      readFile(SITE_DIR + 'data.js')
    ]);
    S.cfg = JSON.parse(cfgRaw);
    ['site', 'announcement', 'maintenance', 'features', 'appearance'].forEach((k) => { S.cfg[k] = S.cfg[k] || {}; });
    S.cfg.version = 1;
    S.cfgSaved = cfgRaw.trim() === '{}' ? '' : cfgText();
    S.data = parseData(dataRaw);
    S.dataSaved = genData(S.data);
    applyAccent();
    route();
    loadSuggestions().then((l) => updateSugCount(l.length)).catch(() => {});
  }

  /* ---------- navigation ---------- */
  const SECS = ['dashboard', 'announcement', 'maintenance', 'site', 'features', 'appearance', 'directory', 'suggestions', 'history', 'security'];
  function route() {
    if (!TOKEN) return;
    const s = location.hash.slice(1);
    S.sec = SECS.includes(s) ? s : 'dashboard';
    document.querySelectorAll('#nav a').forEach((a) => a.setAttribute('aria-current', a.dataset.sec === S.sec ? 'page' : 'false'));
    RENDER[S.sec]();
    refreshBar();
    $('#main').scrollTop = 0;
  }
  window.addEventListener('hashchange', route);

  /* ---------- form binding helpers ---------- */
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), S.cfg);
  const set = (path, val) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => (o[k] = o[k] || {}), S.cfg)[last] = val; };
  function bind(root) {
    root.querySelectorAll('[data-bind]').forEach((el) => {
      const p = el.dataset.bind, v = get(p);
      if (el.type === 'checkbox') el.checked = v !== false && (v === true || el.dataset.default === 'on');
      else el.value = v == null ? (el.dataset.default || '') : v;
      el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
        set(p, el.type === 'checkbox' ? el.checked : el.value);
        refreshBar();
        if (root._onchange) root._onchange();
      });
    });
  }
  const head = (title, sub) => `<header class="sec-head"><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</header>`;
  const tog = (path, label, help, def = 'on') => `<label class="ck-row"><div><b>${label}</b><span>${help}</span></div><input type="checkbox" class="switch" data-bind="${path}" data-default="${def}"></label>`;

  /* ---------- sections ---------- */
  const RENDER = {};

  RENDER.dashboard = () => {
    const m = $('#main'), c = countTree(S.data), cfg = S.cfg;
    const siteURL = new URL('./', location.href).href;
    m.innerHTML = head('Dashboard', `Everything you change here is published to <a href="${esc(siteURL)}" target="_blank" rel="noopener">${esc(siteURL)}</a> for every visitor.`) + `
      <div class="stats">
        <div class="stat card"><span>Site status</span><b class="${cfg.maintenance.on ? 'st-warn' : 'st-ok'}">${cfg.maintenance.on ? 'Maintenance' : 'Live'}</b><button class="link-btn" data-quick="maint">${cfg.maintenance.on ? 'Turn maintenance off' : 'Turn maintenance on'}</button></div>
        <div class="stat card"><span>Announcement</span><b class="${cfg.announcement.on ? 'st-ok' : ''}">${cfg.announcement.on ? 'Showing' : 'Off'}</b><a class="link-btn" href="#announcement">Edit</a></div>
        <div class="stat card"><span>Directory</span><b>${c.tools} tools</b><small class="muted">${c.cats} categories</small></div>
        <div class="stat card" id="deployCard"><span>Latest deploy</span><b>…</b></div>
      </div>
      <div class="two-col">
        <section class="card"><h2>Recent changes to the site</h2><ul class="hist" id="recent"><li class="muted">Loading…</li></ul></section>
        <section class="card"><h2>Shortcuts</h2>
          <div class="short">
            <a class="btn" href="#announcement">📣 Post an announcement</a>
            <a class="btn" href="#directory">🗂 Add a tool</a>
            <a class="btn" href="#appearance">🎨 Change colours</a>
            <a class="btn" href="#history">↩ Undo a change</a>
            <a class="btn" href="https://github.com/${esc(REPO)}" target="_blank" rel="noopener">GitHub repository ↗</a>
            <a class="btn" href="https://github.com/${esc(REPO)}/actions" target="_blank" rel="noopener">Deploy logs ↗</a>
            <a class="btn" href="https://github.com/${esc(REPO)}/settings/pages" target="_blank" rel="noopener">Hosting settings ↗</a>
          </div>
          <p class="muted small">Visitor numbers: the site has no tracking by design, so there are no analytics. If you want them, a privacy-friendly service (like Plausible or GoatCounter) can be added.</p>
        </section>
      </div>`;
    m.querySelector('[data-quick]').onclick = async () => {
      const on = !cfg.maintenance.on;
      if (!confirm(on ? 'Turn maintenance mode ON? Visitors will see the maintenance page within a few minutes.' : 'Turn maintenance mode OFF and reopen the site?')) return;
      cfg.maintenance.on = on;
      await publish(on ? 'Turn maintenance mode on' : 'Turn maintenance mode off');
    };
    loadDeploys($('#deployCard'));
    gh(`/repos/${REPO}/commits?path=${SITE_DIR.slice(0, -1)}&per_page=6`).then((list) => {
      $('#recent').innerHTML = list.map(histRow).join('') || '<li class="muted">No changes yet.</li>';
    }).catch((e) => { $('#recent').innerHTML = `<li class="muted">${esc(e.message)}</li>`; });
  };
  const ago = (d) => { const s = (Date.now() - new Date(d)) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' days ago'; };
  const histRow = (c) => `<li><div><b>${esc(c.commit.message.split('\n')[0])}</b><span>${esc(c.commit.author.name)} · ${ago(c.commit.author.date)}</span></div><a class="link-btn" href="${esc(c.html_url)}" target="_blank" rel="noopener">View</a></li>`;
  async function loadDeploys(card) {
    try {
      const r = await gh(`/repos/${REPO}/actions/workflows/static.yml/runs?per_page=1`);
      const run = r.workflow_runs[0];
      if (!run) { card.innerHTML = '<span>Latest deploy</span><b>None yet</b>'; return run; }
      const st = run.status !== 'completed' ? ['Deploying…', 'st-warn'] : run.conclusion === 'success' ? ['Succeeded', 'st-ok'] : ['Failed', 'st-bad'];
      card.innerHTML = `<span>Latest deploy</span><b class="${st[1]}">${st[0]}</b><small class="muted">${ago(run.created_at)} · <a href="${esc(run.html_url)}" target="_blank" rel="noopener">log</a></small>`;
      return run;
    } catch (e) {
      card.innerHTML = '<span>Latest deploy</span><b>—</b><small class="muted">Give the token “Actions: Read” to see this</small>';
      return null;
    }
  }

  RENDER.announcement = () => {
    const m = $('#main');
    m.innerHTML = head('Announcement', 'A banner across the top of every page. Visitors can close it; a new announcement shows again even to people who closed the last one.') + `
      <section class="card stack">
        ${tog('announcement.on', 'Show the announcement', 'Turn the banner on or off for everyone.', 'off')}
        <label><span>Message</span><input data-bind="announcement.text" maxlength="200" placeholder="e.g. New: the Viral tab is live!"></label>
        <div class="grid2">
          <label><span>Link (optional)</span><input data-bind="announcement.link" placeholder="https://…" spellcheck="false"></label>
          <label><span>Link text</span><input data-bind="announcement.linkText" placeholder="Learn more" maxlength="40"></label>
        </div>
        <div class="grid2">
          <label><span>Style</span><select data-bind="announcement.style" data-default="info"><option value="info">Brand (green)</option><option value="success">Success</option><option value="warn">Warning (amber)</option><option value="alert">Alert (red)</option></select></label>
          <label class="check end"><input type="checkbox" data-bind="announcement.dismissible" data-default="on"> Visitors can close it</label>
        </div>
      </section>
      <h2 class="sub">Preview</h2><div class="preview" id="annPrev"></div>`;
    const prev = () => {
      const a = S.cfg.announcement;
      $('#annPrev').innerHTML = a.text ? `<div class="announce ${esc(a.style || 'info')}"><span>${esc(a.text)}</span>${a.link ? `<u>${esc(a.linkText || 'Learn more')}</u>` : ''}${a.dismissible !== false ? '<button class="ann-x" tabindex="-1">✕</button>' : ''}</div>` : '<p class="muted pad">Type a message to see it here.</p>';
    };
    m._onchange = prev; bind(m); prev();
  };

  RENDER.maintenance = () => {
    const m = $('#main');
    m.innerHTML = head('Maintenance mode', 'Close the site to visitors while you work on it. You can still use the site from this device.') + `
      <section class="card stack">
        ${tog('maintenance.on', 'Maintenance mode', 'Visitors see only the message below instead of the site.', 'off')}
        <label><span>Message for visitors</span><textarea data-bind="maintenance.message" maxlength="300" class="short-ta"></textarea></label>
      </section>
      <h2 class="sub">What visitors will see</h2><div class="preview"><div class="maint mini"><h1>${esc(S.cfg.site.name || 'The Dark Side')}</h1><p id="mPrev"></p></div></div>`;
    m._onchange = () => { $('#mPrev').textContent = S.cfg.maintenance.message || ''; };
    bind(m); m._onchange();
  };

  RENDER.site = () => {
    const m = $('#main');
    m.innerHTML = head('Site & SEO', 'Your site’s name and how it appears in search results and browser tabs.') + `
      <section class="card stack">
        <label><span>Site name (shown in the header)</span><input data-bind="site.name" maxlength="40" data-default="The Dark Side"></label>
        <label><span>Browser tab title</span><input data-bind="site.title" maxlength="70" data-default="The Dark Side"></label>
        <label><span>Search description <em id="dCount" class="muted"></em></span><textarea data-bind="site.description" maxlength="300" class="short-ta"></textarea></label>
        <label><span>Footer text</span><textarea data-bind="site.footer" maxlength="400" class="short-ta"></textarea></label>
        <label><span>GitHub repository for tool suggestions (owner/name)</span><input data-bind="site.repo" placeholder="${esc(REPO)}" spellcheck="false" pattern="[\w.-]+/[\w.-]+"></label>
      </section>
      <h2 class="sub">Search result preview</h2>
      <div class="serp card"><span class="serp-url">${esc(new URL('./', location.href).href)}</span><b id="sT"></b><p id="sD"></p></div>`;
    m._onchange = () => {
      const s = S.cfg.site;
      $('#sT').textContent = s.title || 'The Dark Side';
      $('#sD').textContent = s.description || '';
      $('#dCount').textContent = `(${(s.description || '').length}/160 recommended)`;
    };
    bind(m); m._onchange();
  };

  RENDER.features = () => {
    const m = $('#main');
    m.innerHTML = head('Features', 'Switch parts of the site on or off for everyone.') + `
      <section class="card stack">
        ${tog('features.investigate', 'Investigate tab', 'One-box lookups for usernames, emails, domains, IPs and more.')}
        ${tog('features.viral', 'Viral tab', 'Trending boards, trend tracker and viral-post checker.')}
        ${tog('features.toolkit', 'Toolkit tab', 'Dork builder, decoder, IOC extractor, EXIF reader, time decoder.')}
        ${tog('features.case', 'Case notes tab', 'Visitors’ private investigation notebook.')}
        ${tog('features.profiles', 'Visitor sign-in (profiles)', 'Encrypted on-device profiles for visitors. Existing profiles stay on their devices.')}
        ${tog('features.background', 'Animated background', 'The moving network behind the site.')}
        ${tog('features.points', 'Points, ranks & badges', 'Visitors earn XP for investigative work, rank up and unlock badges.')}
        ${tog('features.mytools', 'My Tools', 'Visitors can add their own tools to the directory and suggest them to you.')}
        ${tog('features.customise', 'Customise panel', 'Visitors can pick their own colours, text size, font, contrast and layout.')}
        <label><span>Default directory view for new visitors</span><select data-bind="appearance.defaultView" data-default="auto"><option value="auto">Automatic (tree on desktop, list on phones)</option><option value="tree">Always tree</option><option value="list">Always list</option></select></label>
      </section>`;
    bind(m);
  };

  const PRESETS = [['Matrix', '#00ff88', '#33e1ff'], ['Toxic', '#a3ff12', '#00ffd5'], ['Emerald', '#10b981', '#a3e635'], ['Ice', '#38bdf8', '#818cf8'], ['Neon', '#c084fc', '#f472b6'], ['Ember', '#ff5f45', '#ffb020']];
  function applyAccent() {
    const h = (x) => { const n = parseInt((x || '').slice(1), 16); return isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(','); };
    const a = h(S.cfg.appearance.accent), b = h(S.cfg.appearance.accent2);
    if (a) document.documentElement.style.setProperty('--acc-rgb', a);
    if (b) document.documentElement.style.setProperty('--acc2-rgb', b);
  }
  RENDER.appearance = () => {
    const m = $('#main');
    m.innerHTML = head('Appearance', 'Accent colours for the whole site. The background stays black. This console previews your choice live.') + `
      <section class="card stack">
        <div class="presets">${PRESETS.map(([n, a, b]) => `<button class="preset" data-a="${a}" data-b="${b}"><i style="background:linear-gradient(135deg,${a},${b})"></i>${n}</button>`).join('')}</div>
        <div class="grid2">
          <label><span>Main accent</span><input type="color" data-bind="appearance.accent" data-default="#00ff88"></label>
          <label><span>Second accent</span><input type="color" data-bind="appearance.accent2" data-default="#33e1ff"></label>
        </div>
      </section>
      <h2 class="sub">Preview</h2>
      <div class="preview pad"><div class="btn-row"><button class="btn go">Primary button</button><button class="btn">Button</button><span class="type-pill">Domain</span><span class="flag">T</span><span class="chip">#trending</span></div><h2 class="ttl" style="margin-top:14px">The Dark Side</h2></div>`;
    m._onchange = applyAccent;
    bind(m);
    m.querySelectorAll('.preset').forEach((b) => b.onclick = () => {
      S.cfg.appearance.accent = b.dataset.a; S.cfg.appearance.accent2 = b.dataset.b;
      m.querySelector('[data-bind="appearance.accent"]').value = b.dataset.a;
      m.querySelector('[data-bind="appearance.accent2"]').value = b.dataset.b;
      applyAccent(); refreshBar();
    });
  };

  /* --- directory editor --- */
  const nodeAt = (path) => path.reduce((n, i) => n[1][i], S.data);
  const isBranch = (n) => Array.isArray(n[1]);
  let dirFilter = '';
  const openDirs = new Set(['']);
  RENDER.directory = () => {
    const m = $('#main'), c = countTree(S.data);
    m.innerHTML = head('Directory editor', `${c.tools} tools in ${c.cats} categories. Select an item to edit it, or add new ones.`) + `
      <div class="dir-ed">
        <section class="card dir-tree"><input id="dirQ" placeholder="Filter…" value="${esc(dirFilter)}" aria-label="Filter directory"><ul id="dirList"></ul></section>
        <section class="card dir-form" id="dirForm"></section>
      </div>`;
    $('#dirQ').oninput = (e) => { dirFilter = e.target.value.toLowerCase(); drawList(); };
    drawList(); drawForm();
  };
  function drawList() {
    const out = [];
    const q = dirFilter;
    const match = (n) => (n[0] + ' ' + (isBranch(n) ? '' : n[1] + ' ' + (n[3] || ''))).toLowerCase().includes(q);
    const has = (n) => match(n) || (isBranch(n) && n[1].some(has));
    (function walk(n, path) {
      n[1].forEach((ch, i) => {
        const p = path.concat(i), key = p.join('.');
        if (q && !has(ch)) return;
        const br = isBranch(ch), open = q || openDirs.has(key);
        const sel = S.sel.join('.') === key;
        out.push(`<li style="--d:${p.length - 1}"><button class="dn${br ? ' br' : ''}${sel ? ' sel' : ''}" data-p="${key}">${br ? `<span class="car${open ? ' open' : ''}">›</span>` : '<span class="dot"></span>'}${esc(ch[0])}${br ? ` <em>${countTree(ch).tools}</em>` : ''}</button></li>`);
        if (br && open) walk(ch, p);
      });
    })(S.data, []);
    $('#dirList').innerHTML = out.join('') + `<li><button class="dn add" data-add-root>+ New top-level category</button></li>`;
  }
  function drawForm() {
    const f = $('#dirForm');
    if (!S.sel.length) { f.innerHTML = '<p class="muted pad">Select a category or tool on the left.</p>'; return; }
    let n; try { n = nodeAt(S.sel); } catch (e) { S.sel = []; drawForm(); return; }
    const br = isBranch(n), parent = S.sel.slice(0, -1).length ? nodeAt(S.sel.slice(0, -1))[0] : 'top level';
    f.innerHTML = `<div class="form-top"><span class="type-pill">${br ? 'Category' : 'Tool'}</span><span class="muted small">in ${esc(parent)}</span></div>
      <form id="nodeF" class="stack">
        <label><span>Name</span><input name="name" value="${esc(n[0])}" maxlength="80" required></label>
        ${br ? '' : `<label><span>Link</span><input name="url" value="${esc(n[1])}" spellcheck="false" required></label>
        <label><span>Description</span><input name="desc" value="${esc(n[3] || '')}" maxlength="120"></label>
        <div class="flags-ed">${[['T', 'Install & run locally'], ['D', 'Google dork'], ['R', 'Needs registration'], ['M', 'Edit URL by hand']].map(([k, l]) => `<label class="check"><input type="checkbox" name="f${k}" ${(n[2] || '').includes(k) ? 'checked' : ''}> <b class="flag">${k}</b> ${l}</label>`).join('')}</div>`}
        <p class="form-err" role="alert"></p>
        <div class="btn-row"><button class="btn go">Save item</button>${br ? '' : `<a class="btn" href="${esc(n[1])}" target="_blank" rel="noopener noreferrer">Test link ↗</a>`}</div>
      </form>
      <div class="btn-row sep">
        <button class="btn sm" data-op="up">↑ Move up</button><button class="btn sm" data-op="down">↓ Move down</button>
        ${br ? '<button class="btn sm" data-op="addTool">+ Tool inside</button><button class="btn sm" data-op="addCat">+ Category inside</button>' : ''}
        <button class="btn sm danger" data-op="del">Delete</button>
      </div>`;
    $('#nodeF').addEventListener('submit', (e) => {
      e.preventDefault();
      const F = e.target, err = $('.form-err', F);
      const name = F.name.value.trim();
      if (!name) { err.textContent = 'Name is required.'; return; }
      if (!br) {
        const url = F.url.value.trim();
        if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url)) { err.textContent = 'Enter a full link starting with https://'; return; }
        const flags = ['T', 'D', 'R', 'M'].filter((k) => F['f' + k].checked).join('');
        n[1] = url; n[2] = flags; n[3] = F.desc.value.trim();
      }
      n[0] = name;
      drawList(); refreshBar(); toast('Saved. Publish when you’re ready.');
    });
    f.querySelectorAll('[data-op]').forEach((b) => b.onclick = () => dirOp(b.dataset.op));
  }
  function dirOp(op) {
    const path = S.sel, idx = path[path.length - 1], parentPath = path.slice(0, -1);
    const siblings = (parentPath.length ? nodeAt(parentPath) : S.data)[1];
    const n = nodeAt(path);
    if (op === 'up' && idx > 0) { [siblings[idx - 1], siblings[idx]] = [siblings[idx], siblings[idx - 1]]; S.sel = parentPath.concat(idx - 1); }
    if (op === 'down' && idx < siblings.length - 1) { [siblings[idx + 1], siblings[idx]] = [siblings[idx], siblings[idx + 1]]; S.sel = parentPath.concat(idx + 1); }
    if (op === 'del') {
      const what = isBranch(n) ? `the category “${n[0]}” and all ${countTree(n).tools} tools inside it` : `“${n[0]}”`;
      if (!confirm(`Delete ${what}?`)) return;
      siblings.splice(idx, 1); S.sel = [];
    }
    if (op === 'addTool' || op === 'addCat') {
      const item = op === 'addTool' ? ['New tool', 'https://', '', ''] : ['New category', []];
      n[1].push(item); openDirs.add(path.join('.')); S.sel = path.concat(n[1].length - 1);
    }
    drawList(); drawForm(); refreshBar();
    const nf = $('#nodeF [name=name]'); if (nf && (op === 'addTool' || op === 'addCat')) { nf.select(); nf.focus(); }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#dirList .dn');
    if (!b) return;
    if (b.hasAttribute('data-add-root')) { S.data[1].push(['New category', []]); S.sel = [S.data[1].length - 1]; drawList(); drawForm(); refreshBar(); return; }
    const key = b.dataset.p;
    S.sel = key.split('.').map(Number);
    if (b.classList.contains('br')) { if (openDirs.has(key)) openDirs.delete(key); else openDirs.add(key); }
    drawList(); drawForm();
  });

  /* --- visitor tool suggestions (GitHub issues titled "[Tool suggestion] …") --- */
  const SUG = '[Tool suggestion]';
  function parseSuggestion(issue) {
    const f = (label) => { const m = (issue.body || '').match(new RegExp('\\*\\*' + label + ':\\*\\*\\s*(.+)')); return m ? m[1].trim() : ''; };
    const tags = f('Tags');
    return { num: issue.number, url: issue.html_url, by: issue.user ? issue.user.login : '', when: issue.created_at,
      name: f('Tool name') || issue.title.replace(SUG, '').trim(), link: f('Link'), cat: f('Category'), desc: f('What it does').replace(/^-$/, ''), flags: /^[TDRM]+$/.test(tags) ? tags : '' };
  }
  async function loadSuggestions() {
    const list = await gh(`/repos/${REPO}/issues?state=open&per_page=50`);
    return list.filter((i) => !i.pull_request && (i.title || '').startsWith(SUG)).map(parseSuggestion);
  }
  RENDER.suggestions = () => {
    const m = $('#main');
    m.innerHTML = head('Suggestions', 'Tools that visitors have suggested from the My Tools panel. Add the good ones to the directory in one click.') + '<div id="sugList"><p class="muted">Loading…</p></div>';
    const cats = S.data[1].filter((c) => Array.isArray(c[1])).map((c, i) => [i, c[0]]);
    const draw = (items) => {
      updateSugCount(items.length);
      $('#sugList').innerHTML = items.length ? items.map((t) => {
        const known = cats.find(([, n]) => n.toLowerCase() === (t.cat || '').toLowerCase());
        const safe = /^https?:\/\//i.test(t.link);
        return `<section class="card sug" data-num="${t.num}">
          <div class="sug-h"><b>${esc(t.name)}</b>${t.flags ? [...t.flags].map((x) => `<span class="flag">${esc(x)}</span>`).join('') : ''}<span class="muted small">#${t.num} · @${esc(t.by)} · ${ago(t.when)}</span></div>
          ${safe ? `<a class="sug-link" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer nofollow">${esc(t.link)} ↗</a>` : `<p class="warn small">No valid link given (“${esc(t.link)}”).</p>`}
          ${t.desc ? `<p class="muted">${esc(t.desc)}</p>` : ''}
          <div class="btn-row"><label class="inline"><span class="sr-only">Category</span><select data-cat>${cats.map(([i, n]) => `<option value="${i}" ${known && known[0] === i ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <button class="btn go sm" data-accept ${safe ? '' : 'disabled'}>Add to directory</button>
            <button class="btn sm" data-reject>Decline &amp; close</button>
            <a class="link-btn" href="${esc(t.url)}" target="_blank" rel="noopener">View on GitHub</a></div>
        </section>`;
      }).join('') : '<section class="card"><p class="muted">No open suggestions. Visitors can suggest tools from <b>+ My tools</b> on the site.</p></section>';
      $('#sugList')._items = items;
    };
    loadSuggestions().then(draw).catch((e) => {
      $('#sugList').innerHTML = `<section class="card"><p class="warn">${e.status === 403 ? 'Your token can’t read issues. Replace it in Security with one that has “Issues: Read and write”.' : esc(e.message)}</p></section>`;
    });
    m.onclick = async (e) => {
      const card = e.target.closest('.sug');
      if (!card) return;
      const t = ($('#sugList')._items || []).find((x) => String(x.num) === card.dataset.num);
      if (!t) return;
      const close = async (comment) => {
        try {
          await gh(`/repos/${REPO}/issues/${t.num}/comments`, { method: 'POST', body: { body: comment } });
          await gh(`/repos/${REPO}/issues/${t.num}`, { method: 'PATCH', body: { state: 'closed', state_reason: comment.startsWith('Added') ? 'completed' : 'not_planned' } });
          return true;
        } catch (ex) { toast(ex.status === 403 ? 'Couldn’t close the issue: the token needs “Issues: Read and write”.' : ex.message); return false; }
      };
      if (e.target.closest('[data-accept]')) {
        const ci = +card.querySelector('[data-cat]').value, cat = S.data[1][ci];
        cat[1].push([t.name, t.link, t.flags, t.desc]);
        refreshBar();
        card.remove();
        toast(`Added to ${cat[0]}. Press Publish to put it live.`);
        if (await close(`Added to **${cat[0]}** in the directory. Thanks for the suggestion!`)) updateSugCount(document.querySelectorAll('.sug').length);
      }
      if (e.target.closest('[data-reject]') && confirm(`Decline “${t.name}” and close the suggestion?`)) {
        if (await close('Thanks for the suggestion. It isn’t being added to the directory this time.')) { card.remove(); updateSugCount(document.querySelectorAll('.sug').length); }
      }
    };
  };
  function updateSugCount(n) { const b = $('#sugCount'); b.hidden = !n; b.textContent = n; }

  RENDER.history = () => {
    const m = $('#main');
    m.innerHTML = head('History & undo', 'Every change is a saved version. Load any earlier version, check it, then publish to restore it.') + `
      <div class="two-col">
        <section class="card"><h2>Site settings versions</h2><ul class="hist" id="hCfg"><li class="muted">Loading…</li></ul></section>
        <section class="card"><h2>Directory versions</h2><ul class="hist" id="hData"><li class="muted">Loading…</li></ul></section>
      </div>
      <section class="card"><h2>Deploys</h2><ul class="hist" id="hRuns"><li class="muted">Loading…</li></ul></section>`;
    const row = (c, file) => `<li><div><b>${esc(c.commit.message.split('\n')[0])}</b><span>${esc(c.commit.author.name)} · ${new Date(c.commit.author.date).toLocaleString()}</span></div><div class="row-btns"><a class="link-btn" href="${esc(c.html_url)}" target="_blank" rel="noopener">Diff</a><button class="btn sm" data-restore="${esc(c.sha)}" data-file="${file}">Load</button></div></li>`;
    gh(`/repos/${REPO}/commits?path=${SITE_DIR}config.json&per_page=10`).then((l) => { $('#hCfg').innerHTML = l.map((c) => row(c, 'config')).join('') || '<li class="muted">No versions yet.</li>'; }).catch((e) => { $('#hCfg').innerHTML = `<li class="muted">${esc(e.message)}</li>`; });
    gh(`/repos/${REPO}/commits?path=${SITE_DIR}data.js&per_page=10`).then((l) => { $('#hData').innerHTML = l.map((c) => row(c, 'data')).join(''); }).catch((e) => { $('#hData').innerHTML = `<li class="muted">${esc(e.message)}</li>`; });
    gh(`/repos/${REPO}/actions/workflows/static.yml/runs?per_page=6`).then((r) => {
      $('#hRuns').innerHTML = r.workflow_runs.map((run) => `<li><div><b>${esc(run.display_title)}</b><span>${run.status !== 'completed' ? 'In progress' : run.conclusion} · ${ago(run.created_at)}</span></div><a class="link-btn" href="${esc(run.html_url)}" target="_blank" rel="noopener">Log</a></li>`).join('');
    }).catch(() => { $('#hRuns').innerHTML = '<li class="muted">Give the token “Actions: Read” to see deploys.</li>'; });
    m.onclick = async (e) => {
      const b = e.target.closest('[data-restore]');
      if (!b) return;
      if (dirty() && !confirm('Loading an old version replaces your unpublished changes. Continue?')) return;
      b.disabled = true; b.textContent = 'Loading…';
      try {
        if (b.dataset.file === 'config') { S.cfg = JSON.parse(await readFile(SITE_DIR + 'config.json', b.dataset.restore)); ['site', 'announcement', 'maintenance', 'features', 'appearance'].forEach((k) => { S.cfg[k] = S.cfg[k] || {}; }); applyAccent(); }
        else S.data = parseData(await readFile(SITE_DIR + 'data.js', b.dataset.restore));
        refreshBar();
        toast('Old version loaded. Review it, then press Publish to restore it.');
        b.textContent = 'Loaded ✓';
      } catch (ex) { toast(ex.message); b.disabled = false; b.textContent = 'Load'; }
    };
  };

  RENDER.security = () => {
    const v = vault(), m = $('#main');
    m.innerHTML = head('Security', 'Only the GitHub account that owns the repository can unlock this console.') + `
      <div class="two-col">
        <section class="card stack">
          <h2>Owner access on this device</h2>
          <dl class="facts col"><div><dt>GitHub account</dt><dd>@${esc(v.login)}</dd></div><div><dt>Repository</dt><dd>${esc(v.repo)}</dd></div><div><dt>Set up</dt><dd>${new Date(v.created).toLocaleString()}</dd></div></dl>
          <label><span>Auto-lock after inactivity</span><select id="autoLock">${[[5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [0, 'Never']].map(([n, l]) => `<option value="${n}" ${v.autoLock === n ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <div class="btn-row"><a class="btn" href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener noreferrer">Manage / revoke tokens on GitHub ↗</a>
          <button class="btn danger" id="forgetDev">Remove owner access from this device</button></div>
          <p class="muted small">Lost this device? Revoke the token on GitHub straight away. Without it, the stored copy is useless.</p>
        </section>
        <section class="card">
          <h2>Change admin password</h2>
          <form id="pwF" class="stack">
            <label><span>Current password</span><input name="old" type="password" autocomplete="current-password" required></label>
            <label><span>New password (12+ characters)</span><input name="pw" type="password" autocomplete="new-password" minlength="12" required></label>
            <label><span>Confirm new password</span><input name="pw2" type="password" autocomplete="new-password" minlength="12" required></label>
            <p class="form-err" role="alert"></p><button class="btn go">Change password</button>
          </form>
          <h2 class="mt">Replace GitHub token</h2>
          <form id="tokF" class="stack">
            <label><span>New token</span><input name="token" type="password" autocomplete="off" required placeholder="github_pat_…"></label>
            <label><span>Admin password</span><input name="pw" type="password" autocomplete="current-password" required></label>
            <p class="form-err" role="alert"></p><button class="btn">Verify &amp; replace</button>
          </form>
        </section>
      </div>`;
    $('#autoLock').onchange = (e) => { const x = vault(); x.autoLock = +e.target.value; ls.set(KEY, JSON.stringify(x)); toast('Saved'); };
    $('#forgetDev').onclick = () => { if (confirm('Remove owner access from this device? The live site is not affected.')) { ls.del(KEY); TOKEN = null; S.cfg = null; showLock(); } };
    $('#pwF').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, err = $('.form-err', f); err.textContent = '';
      try {
        if (f.pw.value !== f.pw2.value) throw new Error('The new passwords don’t match.');
        const x = vault();
        if ((await derive(f.old.value, unb64(x.salt))).verifier !== x.verifier) throw new Error('Current password is wrong.');
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const { key, verifier } = await derive(f.pw.value, salt);
        Object.assign(x, { salt: b64(salt), verifier, token: await seal(key, TOKEN) });
        ls.set(KEY, JSON.stringify(x)); f.reset(); toast('Admin password changed');
      } catch (ex) { err.textContent = ex.message; }
    };
    $('#tokF').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, err = $('.form-err', f); err.textContent = '';
      try {
        const x = vault();
        const { key, verifier } = await derive(f.pw.value, unb64(x.salt));
        if (verifier !== x.verifier) throw new Error('Wrong admin password.');
        const t = f.token.value.trim();
        x.login = await verifyToken(t, x.repo);
        x.token = await seal(key, t);
        ls.set(KEY, JSON.stringify(x)); TOKEN = t; f.reset(); toast('Token replaced');
      } catch (ex) { err.textContent = ex.status === 401 ? 'GitHub rejected that token.' : ex.message; }
    };
  };

  /* ---------- publish ---------- */
  async function publish(note) {
    const files = {};
    let saved;
    try { saved = S.cfgSaved ? JSON.parse(S.cfgSaved) : {}; } catch (e) { saved = {}; }
    const a = S.cfg.announcement || {}, sa = saved.announcement || {};
    if (a.text !== sa.text || a.link !== sa.link || (a.on && !sa.on)) a.id = Date.now();   // new announcement → show again to everyone
    if (cfgText() !== S.cfgSaved) files[SITE_DIR + 'config.json'] = cfgText();
    const dataJs = genData(S.data);
    if (dataJs !== S.dataSaved) files[SITE_DIR + 'data.js'] = dataJs;
    if (!Object.keys(files).length) return;
    const btn = $('#publish'); btn.disabled = true; btn.textContent = 'Publishing…';
    try {
      const auto = Object.keys(files).map((f) => (f.endsWith('data.js') ? 'directory' : 'site settings')).join(' and ');
      await commitFiles(files, `Owner console: ${note || 'update ' + auto}`);
      S.cfgSaved = cfgText(); S.dataSaved = dataJs; $('#pubNote').value = '';
      refreshBar();
      toast('Published! The live site updates in about a minute.');
      if (S.sec === 'dashboard') RENDER.dashboard();
      watchDeploy();
    } catch (ex) {
      toast(ex.status === 403 || ex.status === 404 ? 'GitHub refused: the token needs “Contents: Read and write”.' : 'Publish failed: ' + ex.message);
    } finally { btn.disabled = false; btn.textContent = 'Publish to live site'; }
  }
  function watchDeploy() {
    let n = 0;
    const tick = async () => {
      const card = $('#deployCard');
      const holder = card || document.createElement('div');
      const run = await loadDeploys(holder);
      if (!run) return;
      if (run.status === 'completed') { if (n > 0) toast(run.conclusion === 'success' ? 'Live site updated ✓' : 'The deploy failed. Check the deploy log.'); return; }
      if (++n < 40) setTimeout(tick, 6000);
    };
    setTimeout(tick, 5000);
  }
  $('#publish').onclick = () => publish($('#pubNote').value.trim());
  $('#discard').onclick = () => {
    if (!confirm('Throw away all unpublished changes?')) return;
    S.cfg = S.cfgSaved ? JSON.parse(S.cfgSaved) : S.cfg;
    S.data = parseData(S.dataSaved);
    applyAccent(); route();
  };

  showLock();
})();
