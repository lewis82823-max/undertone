/* NEXUS CHESS — application core: shell, router, helpers, onboarding, search, boot.
   View modules register with NX.view(name, fn). window.NX */
(function (root) {
'use strict';
const S = root.Store, C = root.Chess, IC = root.IC;

/* ------------------------------------------------------------------ helpers */
const h = (html) => {
  const t = document.createElement('template'); t.innerHTML = html.trim();
  const els = t.content.children;
  if (els.length <= 1) return t.content.firstElementChild;
  const wrap = document.createElement('div'); wrap.style.display = 'contents';
  while (t.content.firstChild) wrap.appendChild(t.content.firstChild);
  return wrap;
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, r) => (r || document).querySelector(sel);
const $$ = (sel, r) => [...(r || document).querySelectorAll(sel)];
const on = (node, ev, sel, fn) => { if (typeof sel === 'function') { node.addEventListener(ev, sel); return; } node.addEventListener(ev, e => { const t = e.target.closest(sel); if (t && node.contains(t)) fn(e, t); }); };

let audioCtx;
function beep(freq, dur, vol) {
  if (!S.settings.sound) return;
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.value = freq || 440; g.gain.value = vol || 0.04;
    o.connect(g); g.connect(audioCtx.destination); o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.08));
    o.stop(audioCtx.currentTime + (dur || 0.08));
  } catch (e) {}
}
const sound = {
  move() { beep(320, 0.07, 0.05); }, capture() { beep(200, 0.09, 0.06); },
  check() { beep(520, 0.1, 0.05); }, win() { beep(660, 0.14, 0.05); }, lose() { beep(160, 0.18, 0.05); },
  click() { beep(440, 0.04, 0.025); }, good() { beep(600, 0.08, 0.04); }, bad() { beep(180, 0.12, 0.05); },
};

function toast(msg, kind) {
  const t = $('#toast'); t.textContent = msg; t.className = (kind || '') + ' show';
  clearTimeout(t._t); t._t = setTimeout(() => t.className = t.className.replace('show', '').trim(), 2600);
}

function avatarHTML(size, name, color) {
  const n = (name || S.state.profile.username || '?').trim();
  const init = n.slice(0, 1).toUpperCase();
  const col = color || S.state.profile.avatarColor || '#d9b25f';
  return `<div class="av" style="width:${size}px;height:${size}px;background:linear-gradient(145deg,${col},${shade(col, -30)});font-size:${Math.round(size * 0.42)}px">${esc(init)}</div>`;
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
  r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
function fmtClock(ms) {
  if (ms < 0) ms = 0; const s = Math.ceil(ms / 1000); const m = Math.floor(s / 60);
  const ss = s % 60; return ms < 20000 ? `${m}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}
const fmtDate = (ts) => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/* applies board/piece/theme data attributes */
function applyBoardTheme(wrap) { wrap.dataset.board = S.settings.board; wrap.dataset.pieces = S.settings.pieces === 'd3' ? 'd3' : ''; }

/* ------------------------------------------------------------------ sheet / modal */
function openSheet(title, bodyHTML, opts) {
  opts = opts || {};
  closeSheet();
  const scrim = h(`<div class="scrim"><div class="sheet" role="dialog" aria-modal="true"><div class="grip"></div>
    <div class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn x" aria-label="Close">${IC('x')}</button></div>
    <div class="sheet-body"></div></div></div>`);
  $('.sheet-body', scrim).innerHTML = bodyHTML;
  document.getElementById('modalRoot').appendChild(scrim);
  requestAnimationFrame(() => scrim.classList.add('show'));
  const close = () => { scrim.classList.remove('show'); setTimeout(() => scrim.remove(), 280); opts.onClose && opts.onClose(); };
  $('.x', scrim).addEventListener('click', close);
  scrim.addEventListener('click', e => { if (e.target === scrim && opts.dismissable !== false) close(); });
  scrim._close = close;
  if (opts.onMount) opts.onMount($('.sheet-body', scrim), close);
  return { el: scrim, close };
}
function closeSheet() { $$('.scrim').forEach(s => s.remove()); }
function confirmDialog(title, msg, okLabel, onOk, danger) {
  openSheet(title, `<p class="muted" style="margin-bottom:20px">${esc(msg)}</p>
    <div class="row"><button class="btn ghost block" data-x>Cancel</button>
    <button class="btn ${danger ? 'danger' : 'primary'} block" data-ok>${esc(okLabel || 'Confirm')}</button></div>`, {
    onMount(body, close) {
      $('[data-x]', body).onclick = close;
      $('[data-ok]', body).onclick = () => { close(); onOk && onOk(); };
    },
  });
}

/* ------------------------------------------------------------------ navigation */
const NAV = [
  { sec: 'Play' },
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'play', label: 'Play Chess', icon: 'play' },
  { id: 'analysis', label: 'Analysis Studio', icon: 'chart', tier: 'pro' },
  { sec: 'Learn' },
  { id: 'openings', label: 'Opening Explorer', icon: 'compass' },
  { id: 'masters', label: 'Grandmaster Academy', icon: 'academy' },
  { id: 'coach', label: 'AI Coach', icon: 'brain', tier: 'pro' },
  { id: 'tactics', label: 'Tactics', icon: 'puzzle' },
  { id: 'courses', label: 'Courses', icon: 'courses' },
  { sec: 'You' },
  { id: 'games', label: 'My Games', icon: 'history' },
  { id: 'leaderboards', label: 'Leaderboards', icon: 'trophy' },
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];
const OWNER_NAV = [
  { sec: 'Owner', owner: true },
  { id: 'owner', label: 'Owner Dashboard', icon: 'crown', owner: true },
  { id: 'owner-users', label: 'Users', icon: 'users', owner: true },
  { id: 'owner-subs', label: 'Subscriptions', icon: 'card', owner: true },
  { id: 'owner-content', label: 'Content', icon: 'layers', owner: true },
  { id: 'owner-ai', label: 'AI Configuration', icon: 'cpu', owner: true },
  { id: 'owner-analytics', label: 'Analytics', icon: 'activity', owner: true },
  { id: 'owner-health', label: 'System Health', icon: 'server', owner: true },
  { id: 'owner-audit', label: 'Audit Logs', icon: 'list', owner: true },
];
const TITLES = {};
[...NAV, ...OWNER_NAV].forEach(n => { if (n.id) TITLES[n.id] = n.label; });

/* ------------------------------------------------------------------ router */
const VIEWS = {};
let current = '';
function view(name, fn) { VIEWS[name] = fn; }
function go(route, opts) {
  opts = opts || {};
  closeSheet();
  const [name, param] = String(route).split(':');
  current = route;
  if (window.innerWidth <= 900) document.body.classList.remove('drawer');
  location.hash = '#' + route;
  renderShellActive(name);
  const host = $('#view');
  host.innerHTML = '';
  const fn = VIEWS[name];
  // tier gate
  const navItem = [...NAV, ...OWNER_NAV].find(n => n.id === name);
  if (navItem && navItem.owner && !S.isOwner()) { go('dashboard'); return; }
  if (navItem && navItem.tier && !S.can(navItem.tier)) { host.appendChild(upsell(name, navItem)); window.scrollTo(0, 0); return; }
  if (fn) { try { fn(host, param, opts); } catch (e) { console.error(e); host.innerHTML = `<div class="empty">${IC('info')}<p>Something went wrong loading this page.</p><p class="faint" style="font-size:12px">${esc(e.message)}</p></div>`; } }
  else host.innerHTML = `<div class="empty">${IC('compass')}<p>Coming soon.</p></div>`;
  window.scrollTo(0, 0);
}
function upsell(name, navItem) {
  const need = navItem.tier === 'elite' ? 'Elite' : 'Pro';
  return h(`<div class="fade"><div class="ph"><div class="eyebrow">${esc(navItem.label)}</div><h1>${need} feature</h1></div>
    <div class="card pad-lg" style="text-align:center;max-width:460px;margin:0 auto">
      <div style="width:60px;height:60px;border-radius:16px;display:grid;place-items:center;margin:0 auto 16px;background:var(--panel3);color:var(--gold2)">${IC('lock')}</div>
      <h3 style="margin-bottom:8px">Unlock ${esc(navItem.label)}</h3>
      <p class="muted" style="margin-bottom:18px">This feature is part of the <b>${need}</b> tier. In this on-device build you can switch tiers freely to preview everything — no real payment is taken.</p>
      <button class="btn primary" onclick="NX.go('settings');setTimeout(()=>NX.openUpgrade(),200)">${IC('sparkle')} View plans</button>
    </div></div>`);
}

/* ------------------------------------------------------------------ shell */
function renderShell() {
  const app = $('#app');
  app.innerHTML = '';
  const shell = h(`<div class="shell">
    <aside class="sidebar">${sidebarHTML()}</aside>
    <div class="main">
      <header class="topbar">
        <button class="icon-btn menu-btn" aria-label="Menu">${IC('menu')}</button>
        <div class="search" tabindex="0">${IC('search')}<input id="globalSearch" placeholder="Search openings, masters, courses…" aria-label="Search"><kbd>/</kbd></div>
        <div class="top-right">
          <button class="icon-btn" id="themeToggle" aria-label="Toggle theme">${IC(S.settings.theme === 'dark' ? 'sun' : 'moon')}</button>
          <div class="tier-pill ${S.effectiveTier() !== 'free' ? 'pro' : ''}" id="tierPill">${IC('crown')}${S.isOwner() ? 'Owner' : cap(S.effectiveTier())}</div>
        </div>
      </header>
      <main class="content"><div id="view"></div></main>
    </div>
  </div>`);
  app.appendChild(shell);
  app.appendChild(h(`<nav class="mobnav">${mobnavHTML()}</nav>`));

  on(shell, 'click', '.nav', (e, t) => { if (t.dataset.go) go(t.dataset.go); });
  on($('.mobnav', app.parentNode) || document, 'click', '.mobnav a', (e, t) => go(t.dataset.go));
  $('.menu-btn', shell).onclick = () => document.body.classList.toggle('drawer');
  $('#themeToggle', shell).onclick = toggleTheme;
  $('#tierPill', shell).onclick = () => S.isOwner() ? go('owner') : openUpgrade();
  const si = $('#globalSearch', shell);
  si.addEventListener('input', () => runSearch(si.value));
  si.addEventListener('focus', () => { if (si.value) runSearch(si.value); });
  $('.side-user', shell) && ($('.side-user', shell).onclick = () => go('profile'));
  document.addEventListener('click', e => { if (!e.target.closest('.search')) closeSearchResults(); });
}
function sidebarHTML() {
  const items = [...NAV, ...(S.isOwner() ? OWNER_NAV : [])];
  const nav = items.map(n => {
    if (n.sec) return `<div class="nav-sec">${esc(n.sec)}</div>`;
    const locked = n.tier && !S.can(n.tier);
    const badge = locked ? `<span class="badge">${n.tier === 'elite' ? 'Elite' : 'Pro'}</span>` : '';
    return `<div class="nav" data-go="${n.id}" data-name="${n.id}">${IC(n.icon)}<span>${esc(n.label)}</span>${badge}</div>`;
  }).join('');
  const p = S.state.profile;
  return `<div class="brand"><div class="mk">${IC('crown')}</div><div><b>NEXUS${S.state.admin.branding.name !== 'Nexus Chess' ? '' : ''}</b><small>Chess Platform</small></div></div>
    ${nav}
    <div class="side-foot"><div class="side-user">${avatarHTML(34, p.username, p.avatarColor)}
      <div><b>${esc(p.username)}</b><small>${S.isOwner() ? 'Owner' : cap(S.effectiveTier()) + ' · ' + S.primaryRating()}</small></div>
      ${S.isOwner() ? '<span class="owner-dot"></span>' : ''}</div></div>`;
}
function mobnavHTML() {
  const ids = ['dashboard', 'play', 'tactics', 'openings', 'profile'];
  return ids.map(id => { const n = NAV.find(x => x.id === id); return `<a data-go="${id}" data-name="${id}">${IC(n.icon)}<span>${n.label.split(' ')[0]}</span></a>`; }).join('');
}
function renderShellActive(name) {
  $$('.nav').forEach(n => n.classList.toggle('on', n.dataset.name === name));
  $$('.mobnav a').forEach(n => n.classList.toggle('on', n.dataset.name === name));
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function toggleTheme() { S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark'; S.save(); applyTheme(); renderShell(); go(current || 'dashboard'); }
function applyTheme() { document.documentElement.dataset.theme = S.settings.theme === 'light' ? 'light' : ''; }

/* ------------------------------------------------------------------ global search */
function runSearch(q) {
  q = q.trim().toLowerCase(); closeSearchResults();
  if (q.length < 2) return;
  const res = [];
  root.OPENINGS.forEach(o => { if (o.search.includes(q)) res.push({ t: o.name, s: 'Opening · ' + o.eco, go: 'opening:' + o.id, icon: 'compass' }); });
  root.MASTERS.PLAYERS.forEach(p => { if ((p.name + ' ' + p.tagline).toLowerCase().includes(q)) res.push({ t: p.name, s: 'Grandmaster', go: 'master:' + p.id, icon: 'academy' }); });
  root.MASTERS.CLASSICS.forEach(g => { if ((g.title + ' ' + g.white + ' ' + g.black).toLowerCase().includes(q)) res.push({ t: g.title, s: 'Classic game', go: 'classic:' + g.id, icon: 'history' }); });
  root.COURSES.forEach(c => { if ((c.title + ' ' + c.desc).toLowerCase().includes(q)) res.push({ t: c.title, s: 'Course · ' + c.level, go: 'course:' + c.id, icon: 'courses' }); });
  root.CONTENT.MOTIFS.forEach(m => { if ((m.name + ' ' + m.what).toLowerCase().includes(q)) res.push({ t: m.name, s: 'Tactic motif', go: 'tactics', icon: 'bolt' }); });
  const box = h(`<div id="searchRes" style="position:absolute;top:56px;left:0;right:0;max-width:460px;z-index:60;background:var(--panel);border:1px solid var(--line2);border-radius:14px;box-shadow:var(--shadow);overflow:hidden;max-height:60vh;overflow-y:auto"></div>`);
  if (!res.length) box.innerHTML = `<div style="padding:18px;color:var(--faint);font-size:13px">No results for “${esc(q)}”.</div>`;
  else box.innerHTML = res.slice(0, 10).map(r => `<div class="nav" data-go="${r.go}" style="border-radius:0;margin:0">${IC(r.icon)}<div><b style="font-size:13.5px">${esc(r.t)}</b><div class="faint" style="font-size:11.5px">${esc(r.s)}</div></div></div>`).join('');
  const search = $('.search'); search.style.position = 'relative'; search.appendChild(box);
  on(box, 'click', '.nav', (e, t) => { closeSearchResults(); $('#globalSearch').value = ''; go(t.dataset.go); });
}
function closeSearchResults() { const r = $('#searchRes'); if (r) r.remove(); }

/* ------------------------------------------------------------------ upgrade / tiers */
const TIERS = [
  { id: 'free', name: 'Free', price: '£0', color: 'var(--silver)', feats: ['Unlimited play vs AI', 'Opening explorer', 'Tactics & mate ladder', 'Grandmaster Academy', 'Basic profile & stats'] },
  { id: 'pro', name: 'Pro', price: '£0*', color: 'var(--gold2)', feats: ['Everything in Free', 'AI Coach & game review', 'Analysis Studio (engine)', 'Repertoire builder & flashcards', 'Full course library'] },
  { id: 'elite', name: 'Elite', price: '£0*', color: 'var(--brilliant)', feats: ['Everything in Pro', 'Deep multi-line analysis', 'Advanced coaching reports', 'Endgame & blindfold trainers', 'Priority new content'] },
];
function openUpgrade() {
  const cur = S.effectiveTier();
  const cards = TIERS.map(t => `<div class="card" style="border-color:${t.id === cur ? 'rgba(217,178,95,.4)' : 'var(--line)'}">
      <div class="row ac jb"><b style="font-size:16px;color:${t.color}">${t.name}</b><b class="serif" style="font-size:20px">${t.price}</b></div>
      <ul style="list-style:none;margin:14px 0;display:flex;flex-direction:column;gap:8px">${t.feats.map(f => `<li style="font-size:13px;color:var(--muted);display:flex;gap:8px">${IC('check', 'gold')}${esc(f)}</li>`).join('')}</ul>
      <button class="btn ${t.id === cur ? 'ghost' : 'primary'} block" data-tier="${t.id}" ${t.id === cur ? 'disabled' : ''}>${t.id === cur ? 'Current plan' : 'Switch to ' + t.name}</button>
    </div>`).join('');
  openSheet('Choose your plan', `<div class="grid g3" style="gap:14px">${cards}</div>
    <div class="note warn" style="margin-top:16px">${IC('info')}<div><b>Local preview — no payment.</b> This on-device build has no billing backend, so tiers switch instantly and nothing is charged. Real subscriptions (Stripe) and secure entitlements require a server, which isn’t part of this static build.</div></div>`, {
    onMount(body, close) {
      on(body, 'click', '[data-tier]', (e, t) => {
        S.set({ tier: t.dataset.tier }); S.logAudit('tier.switch', 'Switched to ' + t.dataset.tier);
        close(); renderShell(); go(current); toast('Switched to ' + cap(t.dataset.tier) + ' (local preview)', 'good');
      });
    },
  });
}

/* ------------------------------------------------------------------ onboarding */
function onboard() {
  const colors = ['#d9b25f', '#b5503a', '#5a7fb5', '#4a9a8a', '#8a6fb5', '#b54a7f', '#6a8fb5', '#c0884a'];
  openSheet('Welcome to Nexus Chess', `
    <p class="muted" style="margin-bottom:18px">Set up your on-device profile. Everything is stored only in this browser — no account, no server.</p>
    <div class="field"><label>Your name</label><input class="input" id="obName" placeholder="e.g. Magnus" maxlength="20" value="${esc(S.state.profile.username === 'Player' ? '' : S.state.profile.username)}"></div>
    <div class="field"><label>Avatar colour</label><div class="row wrap" id="obColors">${colors.map((c, i) => `<div class="swatch ${i === 0 ? 'on' : ''}" data-c="${c}" style="background:linear-gradient(145deg,${c},${shade(c, -30)})"></div>`).join('')}</div></div>
    <div class="field"><label>Your rough strength</label>
      <div class="seg gold" id="obSkill" style="display:flex">
        <button data-elo="800" class="on">Beginner</button><button data-elo="1200">Casual</button><button data-elo="1500">Intermediate</button><button data-elo="1900">Advanced</button></div></div>
    <button class="btn primary lg block" id="obStart" style="margin-top:8px">${IC('arrowRight')} Enter Nexus</button>
    <p class="faint" style="font-size:11.5px;text-align:center;margin-top:12px">Tip: hold the title bar’s crown — owner mode is in Settings.</p>`, {
    dismissable: false,
    onMount(body, close) {
      let color = colors[0], elo = 800;
      on(body, 'click', '.swatch', (e, t) => { $$('.swatch', body).forEach(s => s.classList.remove('on')); t.classList.add('on'); color = t.dataset.c; });
      on(body, 'click', '#obSkill button', (e, t) => { $$('#obSkill button', body).forEach(b => b.classList.remove('on')); t.classList.add('on'); elo = +t.dataset.elo; });
      $('#obStart', body).onclick = () => {
        const name = ($('#obName', body).value || '').trim() || 'Player';
        S.state.profile.username = name; S.state.profile.avatarColor = color; S.state.onboarded = true;
        S.seedRatings(elo); S.save();
        close(); renderShell(); go('dashboard'); toast('Welcome, ' + name + '!', 'good');
      };
    },
  });
}

/* ------------------------------------------------------------------ shared UI bits exported for views */
function pageHeader(eyebrow, title, sub) {
  return `<div class="ph fade"><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
}
function miniBoardHTML(fen, flip) {
  const st = typeof fen === 'string' ? C.fromFEN(fen) : fen;
  const FILLED = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  let cells = '';
  for (let rr = 0; rr < 8; rr++) for (let ff = 0; ff < 8; ff++) {
    const r = flip ? rr : 7 - rr, f = flip ? 7 - ff : ff, idx = r * 8 + f, dark = (r + f) % 2 === 0, p = st.board[idx];
    const g = p ? `<span class="pc ${C.isWhite(p) ? 'w' : 'b'}" style="color:${C.isWhite(p) ? '#f7f8fb' : '#14161c'}">${FILLED[p.toUpperCase()]}</span>` : '';
    cells += `<i class="${dark ? 'd' : 'l'}">${g}</i>`;
  }
  return `<div class="mini" data-board="${S.settings.board}">${cells}</div>`;
}

/* ------------------------------------------------------------------ boot */
function boot() {
  applyTheme();
  const loader = $('#loader'); if (loader) setTimeout(() => { loader.classList.add('gone'); setTimeout(() => loader.remove(), 500); }, 450);
  renderShell();
  S.ensureGoals();
  // keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === '/') { e.preventDefault(); $('#globalSearch').focus(); }
    else if (e.key === 'g') document.body.dataset.g = '1';
    else if (document.body.dataset.g) {
      const map = { d: 'dashboard', p: 'play', o: 'openings', t: 'tactics', a: 'analysis', c: 'coach', m: 'masters', u: 'profile' };
      if (map[e.key]) go(map[e.key]); document.body.dataset.g = '';
    }
    else if (e.key === 'Escape') closeSheet();
    NX._onKey && NX._onKey(e);
  });
  window.addEventListener('hashchange', () => { const r = location.hash.slice(1); if (r && r !== current) go(r); });
  const start = location.hash.slice(1) || 'dashboard';
  if (!S.state.onboarded) { go('dashboard'); onboard(); } else go(start);
}

const NX = {
  h, esc, $, $$, on, sound, toast, avatarHTML, shade, fmtClock, fmtDate, applyBoardTheme,
  openSheet, closeSheet, confirmDialog, view, go, renderShell, openUpgrade, pageHeader, miniBoardHTML,
  cap, TIERS, NAV, OWNER_NAV, get route() { return current; }, S, IC,
  _onKey: null,
};
root.NX = NX;
window.addEventListener('load', boot);
})(window);
