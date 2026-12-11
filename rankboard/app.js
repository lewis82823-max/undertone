(() => {
'use strict';

/* ---------- data ---------- */
const MODES = [
  { key: 'bullet', label: 'Bullet', icon: '🚀', tc: '1+0' },
  { key: 'blitz', label: 'Blitz', icon: '⚡', tc: '3+2' },
  { key: 'rapid', label: 'Rapid', icon: '⏱️', tc: '10+0' },
  { key: 'daily', label: 'Daily', icon: '☀️', tc: '1 day' },
  { key: 'puzzles', label: 'Puzzles', icon: '🧩', tc: '' },
  { key: 'rush', label: 'Puzzle Rush', icon: '🔥', tc: '' },
];
const PLAYABLE = ['bullet', 'blitz', 'rapid', 'daily'];
const TITLES = ['', 'GM', 'IM', 'FM', 'CM', 'NM', 'WGM', 'WIM', 'WFM', 'WCM'];
const COUNTRIES = [
  ['GB', 'United Kingdom'], ['US', 'United States'], ['CA', 'Canada'], ['IE', 'Ireland'], ['AU', 'Australia'], ['NZ', 'New Zealand'],
  ['IN', 'India'], ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['CN', 'China'], ['JP', 'Japan'], ['KR', 'South Korea'], ['PH', 'Philippines'],
  ['VN', 'Vietnam'], ['ID', 'Indonesia'], ['FR', 'France'], ['DE', 'Germany'], ['ES', 'Spain'], ['PT', 'Portugal'], ['IT', 'Italy'],
  ['NL', 'Netherlands'], ['BE', 'Belgium'], ['NO', 'Norway'], ['SE', 'Sweden'], ['DK', 'Denmark'], ['FI', 'Finland'], ['PL', 'Poland'],
  ['UA', 'Ukraine'], ['CZ', 'Czechia'], ['HU', 'Hungary'], ['RO', 'Romania'], ['GR', 'Greece'], ['TR', 'Türkiye'], ['AM', 'Armenia'],
  ['GE', 'Georgia'], ['AZ', 'Azerbaijan'], ['IL', 'Israel'], ['EG', 'Egypt'], ['NG', 'Nigeria'], ['ZA', 'South Africa'], ['KE', 'Kenya'],
  ['MA', 'Morocco'], ['BR', 'Brazil'], ['AR', 'Argentina'], ['MX', 'Mexico'], ['CO', 'Colombia'], ['PE', 'Peru'], ['CL', 'Chile'],
  ['UZ', 'Uzbekistan'], ['KZ', 'Kazakhstan'], ['IR', 'Iran'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'],
];
const flag = cc => cc ? cc.toUpperCase().replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt(0))) : '';
const STATUSES = { online: 'Online now', playing: 'Playing a game', away: 'Away', offline: 'Offline' };
const MEMBERSHIPS = ['None', 'Gold', 'Platinum', 'Diamond'];
const LEAGUES = ['', 'Wood', 'Stone', 'Bronze', 'Silver', 'Crystal', 'Elite', 'Champion', 'Legend'];
const LEAGUE_ICON = { Wood: '🪵', Stone: '🪨', Bronze: '🥉', Silver: '🥈', Crystal: '💎', Elite: '🛡️', Champion: '🏆', Legend: '👑' };
const BADGES = [
  ['🏆', 'Tournament Winner'], ['⚔️', 'Giant Slayer'], ['🔥', '50 Win Streak'], ['🧠', 'Puzzle Master'], ['♟️', '1,000 Games'],
  ['👑', 'Checkmate King'], ['🐎', 'Knight Rider'], ['⚡', 'Speed Demon'], ['🎯', '100% Accuracy'], ['🌙', 'Night Owl'],
  ['🤝', 'Good Sport'], ['📚', 'Opening Scholar'], ['🛡️', 'Fortress'], ['💎', 'Brilliant Move'], ['🎖️', 'Veteran'], ['🌍', 'World Traveller'],
];
const OPP_NAMES = ['MagnetoMate', 'PawnStormer', 'Rookie_Rook', 'SicilianDragon77', 'BishopPair', 'Zugzwanged', 'EnPassantPete', 'CaroKannon',
  'TheFianchetto', 'QueenGambitQ', 'Knightmare_X', 'BlunderBuss', 'EndgameEddie', 'TempoThief', 'GrünfeldGuru', 'Castle_Long', 'OppositionRook',
  'ForkLift9', 'SkewerSam', 'BackRankBen', 'Nimzo_Nina', 'LondonCaller', 'HypermodernHal', 'PinnedDown'];

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

const DEFAULT = {
  theme: { mode: 'dark', accent: '#f0a83a', brand: 'Rankboard' },
  profile: {
    username: 'KnightOwl_42', name: 'Alex Rivera', title: '', country: 'GB', status: 'online',
    bio: 'Sicilian enjoyer. Blitz addict. Will trade queens on move 6 if you let me.',
    location: 'Manchester', joined: '2019-03-14', followers: 1284, friends: 312, views: 48210,
    membership: 'Diamond', league: 'Champion', verified: false, streamer: false, avatar: '',
  },
  ratings: {
    bullet: { rating: 1843, peak: 1902, start: 1610, win: 2140, loss: 1876, draw: 162, show: true },
    blitz: { rating: 2015, peak: 2061, start: 1795, win: 3312, loss: 2904, draw: 401, show: true },
    rapid: { rating: 2104, peak: 2131, start: 1920, win: 612, loss: 455, draw: 98, show: true },
    daily: { rating: 1756, peak: 1790, start: 1700, win: 88, loss: 61, draw: 12, show: true },
    puzzles: { rating: 2387, peak: 2512, start: 2150, win: 4120, loss: 1330, draw: 0, show: true },
    rush: { rating: 34, peak: 41, start: 22, win: 0, loss: 0, draw: 0, show: true },
  },
  extra: { streak: 7, tournaments: 46, totalTime: '1,284 h', puzzleStreak: 23 },
  badges: [0, 1, 2, 3, 4, 7, 9, 13],
  games: [],
};
DEFAULT.games = randomGames(DEFAULT, 8, 12345);

/* ---------- state ---------- */
const KEY = 'rankboard.profile.v1';
let S = load();
let selMode = 'blitz';
let range = 90;

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function merge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
function load() {
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j) return merge(clone(DEFAULT), j); } catch (e) { /* ignore */ }
  return clone(DEFAULT);
}
let saveT;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: the picture may be too large'); }
  }, 150);
}
const get = p => p.split('.').reduce((o, k) => (o == null ? o : o[k]), S);
function set(p, v) { const ks = p.split('.'); let o = S; for (const k of ks.slice(0, -1)) o = o[k]; o[ks[ks.length - 1]] = v; }

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-GB');
const fmtDate = d => { const x = new Date(d + 'T00:00:00'); return isNaN(x) ? esc(d) : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; }; }
function hash(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

function randomGames(state, n, seed) {
  const r = rng(seed || Date.now());
  const out = [];
  for (let i = 0; i < n; i++) {
    const type = PLAYABLE[Math.floor(r() * 3)];
    const mode = MODES.find(m => m.key === type);
    const my = state.ratings[type].rating;
    const roll = r();
    out.push({
      type, tc: mode.tc,
      opp: OPP_NAMES[Math.floor(r() * OPP_NAMES.length)],
      oppRating: Math.round(my + gauss(r) * 70),
      oppTitle: r() < 0.08 ? TITLES[1 + Math.floor(r() * 5)] : '',
      oppCountry: COUNTRIES[Math.floor(r() * COUNTRIES.length)][0],
      color: r() < 0.5 ? 'white' : 'black',
      result: roll < 0.52 ? 'win' : roll < 0.9 ? 'loss' : 'draw',
      moves: 18 + Math.floor(r() * 55),
      accuracy: Math.round((62 + r() * 34) * 10) / 10,
      date: daysAgo(Math.floor(i * 0.7 + r())),
    });
  }
  return out;
}

/* rating history: a bridge from `start` (a year ago) to current, with a bump to the peak */
function history(key) {
  const R = S.ratings[key];
  const N = 366;
  const r = rng(hash(S.profile.username + key + R.start + R.rating + R.peak));
  const scale = key === 'rush' ? 1.6 : 9;
  const w = [0];
  for (let i = 1; i < N; i++) w.push(w[i - 1] + gauss(r) * scale);
  const pts = w.map((v, i) => R.start + (R.rating - R.start) * (i / (N - 1)) + (v - w[N - 1] * (i / (N - 1))));
  const hi = Math.max(R.peak, R.rating, R.start);
  let mx = -Infinity, mi = 0;
  pts.forEach((v, i) => { if (i > 20 && i < N - 5 && v > mx) { mx = v; mi = i; } });
  if (R.peak > mx && mi) {
    const bump = R.peak - mx, width = 14 + r() * 20;
    for (let i = 0; i < N; i++) pts[i] += bump * Math.exp(-((i - mi) ** 2) / (2 * width * width)) * (i === N - 1 ? 0 : 1);
  }
  return pts.map((v, i) => ({ d: daysAgo(N - 1 - i), v: Math.round(i === N - 1 ? R.rating : Math.min(v, hi)) }));
}

/* ---------- view ---------- */
function applyTheme() {
  document.documentElement.dataset.mode = S.theme.mode;
  document.documentElement.style.setProperty('--accent', S.theme.accent);
  $('#brandName').textContent = S.theme.brand || 'Rankboard';
  document.querySelector('meta[name=theme-color]').content = S.theme.mode === 'light' ? '#ffffff' : '#16171d';
}

function render() {
  applyTheme();
  const p = S.profile;
  const initials = (p.username || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  const country = COUNTRIES.find(c => c[0] === p.country);
  const visible = MODES.filter(m => S.ratings[m.key].show);
  if (!S.ratings[selMode].show && visible.length) selMode = visible[0].key;
  const badges = S.badges.map(i => BADGES[i]).filter(Boolean);

  $('#view').innerHTML = `
  <section class="card profile">
    <div class="avatar">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc(initials)}<span class="status-dot status-${esc(p.status)}" title="${esc(STATUSES[p.status])}"></span></div>
    <div class="p-main">
      <div class="p-name">
        ${p.title ? `<span class="title-badge">${esc(p.title)}</span>` : ''}
        <h1>${esc(p.username)}</h1>
        ${country ? `<span class="flag" title="${esc(country[1])}">${flag(country[0])}</span>` : ''}
        ${p.verified ? '<span class="chip chip-verified" title="Verified">✔ Verified</span>' : ''}
        ${p.membership && p.membership !== 'None' ? `<span class="chip chip-premium">★ ${esc(p.membership)}</span>` : ''}
        ${p.league ? `<span class="chip">${LEAGUE_ICON[p.league] || ''} ${esc(p.league)} League</span>` : ''}
        ${p.streamer ? '<span class="chip" style="color:#b48bff">● Streamer</span>' : ''}
      </div>
      <div class="p-real">${esc(p.name)}${p.name && p.location ? ' · ' : ''}${esc(p.location)}</div>
      ${p.bio ? `<p class="p-bio">${esc(p.bio)}</p>` : ''}
      <div class="p-meta">
        <span>${esc(STATUSES[p.status] || '')}</span>
        <span>Joined <b>${fmtDate(p.joined)}</b></span>
        <span><b>${fmt(p.followers)}</b> Followers</span>
        <span><b>${fmt(p.friends)}</b> Friends</span>
        <span><b>${fmt(p.views)}</b> Views</span>
      </div>
      <div class="p-actions">
        <button class="btn btn-accent" data-fake type="button">♟ Challenge</button>
        <button class="btn" data-fake type="button">+ Add Friend</button>
        <button class="btn" data-fake type="button">✉ Message</button>
      </div>
    </div>
  </section>

  <div class="grid">
    <div class="col">
      ${visible.length ? chartCard() : ''}
      <section class="card">
        <h3>Recent Games <small>${S.games.length} shown</small></h3>
        ${gamesTable()}
      </section>
    </div>
    <div class="col">
      <section class="card">
        <h3>Ratings</h3>
        <div class="ratings">${visible.map(ratingRow).join('') || '<div class="empty">No ratings shown</div>'}</div>
      </section>
      <section class="card">
        <h3>Overview</h3>
        <ul class="list">
          <li>Total games <b>${fmt(PLAYABLE.reduce((a, k) => a + gamesOf(k), 0))}</b></li>
          <li>Current win streak <b>${fmt(S.extra.streak)}</b></li>
          <li>Puzzle streak <b>${fmt(S.extra.puzzleStreak)} days</b></li>
          <li>Tournaments played <b>${fmt(S.extra.tournaments)}</b></li>
          <li>Time played <b>${esc(S.extra.totalTime)}</b></li>
        </ul>
      </section>
      ${badges.length ? `<section class="card"><h3>Achievements <small>${badges.length}</small></h3>
        <div class="badges">${badges.map(b => `<div class="badge"><i>${b[0]}</i>${esc(b[1])}</div>`).join('')}</div></section>` : ''}
    </div>
  </div>`;
  wireChart();
}

const gamesOf = k => { const r = S.ratings[k]; return (+r.win || 0) + (+r.loss || 0) + (+r.draw || 0); };

function trendOf(key) {
  const h = history(key);
  const d = h[h.length - 1].v - h[Math.max(0, h.length - 31)].v;
  return d;
}

function ratingRow(m) {
  const R = S.ratings[m.key];
  const t = trendOf(m.key);
  const sub = m.key === 'rush' ? `Best ${fmt(R.peak)}` : m.key === 'puzzles' ? `Highest ${fmt(R.peak)}` : `${fmt(gamesOf(m.key))} games · Peak ${fmt(R.peak)}`;
  return `<button class="rating ${m.key === selMode ? 'active' : ''}" data-mode="${m.key}" type="button">
    <span class="ico">${m.icon}</span>
    <span><span class="lbl">${m.label}</span><br><span class="sub">${sub}</span></span>
    <span><span class="val">${fmt(R.rating)}</span><span class="trend ${t > 0 ? 'up' : t < 0 ? 'down' : 'flat'}">${t > 0 ? '▲ +' + t : t < 0 ? '▼ ' + t : '—'}</span></span>
  </button>`;
}

function chartCard() {
  const m = MODES.find(x => x.key === selMode);
  const R = S.ratings[selMode];
  const total = gamesOf(selMode);
  const pct = k => total ? (R[k] / total) * 100 : 0;
  const isGame = PLAYABLE.includes(selMode);
  return `<section class="card">
    <h3><span>${m.icon} ${m.label} ${selMode === 'rush' ? 'Score' : 'Rating'}</span>
      <span class="tabs" role="tablist">${[[30, '1M'], [90, '3M'], [180, '6M'], [366, '1Y']].map(([d, l]) => `<button type="button" data-range="${d}" class="${range === d ? 'on' : ''}">${l}</button>`).join('')}</span></h3>
    <div class="chart-head">
      <div class="big">${fmt(R.rating)}</div>
      <div class="kv">Peak<b>${fmt(R.peak)}</b></div>
      ${isGame || selMode === 'puzzles' ? `<div class="kv">${selMode === 'puzzles' ? 'Attempts' : 'Games'}<b>${fmt(total)}</b></div>` : ''}
    </div>
    <div class="chart-wrap"><svg class="chart" id="chart" preserveAspectRatio="none"></svg><div class="chart-tip" id="tip"></div></div>
    ${isGame && total ? `
      <div class="wld"><span style="width:${pct('win')}%;background:var(--win)"></span><span style="width:${pct('draw')}%;background:var(--draw)"></span><span style="width:${pct('loss')}%;background:var(--loss)"></span></div>
      <div class="stat-row">
        <div class="kv">Won<b class="up">${fmt(R.win)} <small>(${pct('win').toFixed(0)}%)</small></b></div>
        <div class="kv">Lost<b class="down">${fmt(R.loss)} <small>(${pct('loss').toFixed(0)}%)</small></b></div>
        <div class="kv">Drawn<b>${fmt(R.draw)} <small>(${pct('draw').toFixed(0)}%)</small></b></div>
        <div class="kv">Win rate<b>${pct('win').toFixed(1)}%</b></div>
      </div>` : selMode === 'puzzles' && total ? `<div class="stat-row" style="margin-top:12px">
        <div class="kv">Solved<b class="up">${fmt(R.win)}</b></div><div class="kv">Failed<b class="down">${fmt(R.loss)}</b></div>
        <div class="kv">Success<b>${pct('win').toFixed(1)}%</b></div><div class="kv">Streak<b>${fmt(S.extra.puzzleStreak)}</b></div></div>` : ''}
  </section>`;
}

function wireChart() {
  const svg = $('#chart');
  if (!svg) return;
  const data = history(selMode).slice(-range);
  const W = svg.clientWidth || 600, H = 220, padL = 40, padR = 8, padT = 10, padB = 22;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const vals = data.map(d => d.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(hi - lo, selMode === 'rush' ? 4 : 20);
  lo -= span * 0.1; hi = lo + span * 1.2;
  const x = i => padL + (i / (data.length - 1)) * (W - padL - padR);
  const y = v => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.v).toFixed(1)}`).join('');
  let grid = '';
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3;
    grid += `<line class="grid-line" x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  const labels = [0, Math.floor((data.length - 1) / 2), data.length - 1].map((i, j) =>
    `<text x="${x(i)}" y="${H - 5}" text-anchor="${['start', 'middle', 'end'][j]}">${new Date(data[i].d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</text>`).join('');
  svg.innerHTML = `<defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${S.theme.accent}" stop-opacity=".35"/><stop offset="1" stop-color="${S.theme.accent}" stop-opacity="0"/></linearGradient></defs>
    ${grid}${labels}
    <path d="${line}L${x(data.length - 1)},${H - padB}L${padL},${H - padB}Z" fill="url(#ag)"/>
    <path d="${line}" fill="none" stroke="${S.theme.accent}" stroke-width="2.2" stroke-linejoin="round"/>
    <line id="hx" y1="${padT}" y2="${H - padB}" stroke="var(--faint)" stroke-dasharray="3 3" opacity="0"/>
    <circle id="hd" r="4.5" fill="${S.theme.accent}" stroke="var(--card)" stroke-width="2" opacity="0"/>`;
  const tip = $('#tip'), hx = svg.querySelector('#hx'), hd = svg.querySelector('#hd');
  const move = e => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.touches ? e.touches[0].clientX : e.clientX) - rect.left) * (W / rect.width);
    const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - padL) / (W - padL - padR)) * (data.length - 1))));
    const cx = x(i), cy = y(data[i].v);
    hx.setAttribute('x1', cx); hx.setAttribute('x2', cx); hd.setAttribute('cx', cx); hd.setAttribute('cy', cy);
    hx.setAttribute('opacity', 1); hd.setAttribute('opacity', 1);
    tip.innerHTML = `<b>${fmt(data[i].v)}</b> · ${fmtDate(data[i].d)}`;
    tip.style.left = (cx * rect.width / W) + 'px'; tip.style.top = (cy * rect.height / H) + 'px'; tip.style.opacity = 1;
  };
  const leave = () => { tip.style.opacity = 0; hx.setAttribute('opacity', 0); hd.setAttribute('opacity', 0); };
  svg.onmousemove = move; svg.ontouchmove = move; svg.onmouseleave = leave; svg.ontouchend = leave;
}

function gamesTable() {
  if (!S.games.length) return '<div class="empty">No games yet. Add some in Customise.</div>';
  const p = S.profile;
  const me = g => `<div class="pl"><span class="pc ${g.color === 'white' ? 'w' : 'b'}"></span>${p.title ? `<span class="title-badge">${esc(p.title)}</span>` : ''}${esc(p.username)} <span class="r">(${fmt(S.ratings[g.type] ? S.ratings[g.type].rating : '')})</span> ${flag(p.country)}</div>`;
  const op = g => `<div class="pl"><span class="pc ${g.color === 'white' ? 'b' : 'w'}"></span>${g.oppTitle ? `<span class="title-badge">${esc(g.oppTitle)}</span>` : ''}${esc(g.opp)} <span class="r">(${fmt(g.oppRating)})</span> ${flag(g.oppCountry)}</div>`;
  return `<div style="overflow-x:auto"><table class="games"><thead><tr><th></th><th>Players</th><th>Result</th><th class="hide-sm">Accuracy</th><th class="hide-sm">Moves</th><th>Date</th></tr></thead><tbody>
  ${S.games.map(g => {
    const m = MODES.find(x => x.key === g.type) || MODES[1];
    const top = g.color === 'white' ? me(g) : op(g), bot = g.color === 'white' ? op(g) : me(g);
    return `<tr><td class="g-type"><span>${m.icon}</span>${esc(g.tc)}</td><td>${top}${bot}</td>
      <td><span class="res ${esc(g.result)}">${g.result === 'win' ? '+' : g.result === 'loss' ? '−' : '='}</span></td>
      <td class="num hide-sm">${g.accuracy ? Number(g.accuracy).toFixed(1) : '—'}</td><td class="num hide-sm">${fmt(g.moves)}</td><td class="num">${fmtDate(g.date)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ---------- editor ---------- */
const F = {
  text: (l, p, cls = '') => `<label class="f ${cls}"><span>${l}</span><input type="text" data-p="${p}" value="${esc(get(p))}"></label>`,
  num: (l, p, cls = '') => `<label class="f ${cls}"><span>${l}</span><input type="number" data-p="${p}" data-t="num" value="${esc(get(p))}"></label>`,
  date: (l, p, cls = '') => `<label class="f ${cls}"><span>${l}</span><input type="date" data-p="${p}" value="${esc(get(p))}"></label>`,
  area: (l, p) => `<label class="f full"><span>${l}</span><textarea data-p="${p}" maxlength="400">${esc(get(p))}</textarea></label>`,
  check: (l, p, cls = '') => `<label class="f chk ${cls}"><input type="checkbox" data-p="${p}" data-t="bool" ${get(p) ? 'checked' : ''}>${l}</label>`,
  color: (l, p) => `<label class="f"><span>${l}</span><input type="color" data-p="${p}" value="${esc(get(p))}"></label>`,
  select: (l, p, opts, cls = '') => `<label class="f ${cls}"><span>${l}</span><select data-p="${p}">${opts.map(o => {
    const [v, t] = Array.isArray(o) ? o : [o, o || 'None'];
    return `<option value="${esc(v)}" ${String(get(p)) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  }).join('')}</select></label>`,
};
const openSecs = new Set(['Profile']);
const sec = (name, body) => `<details class="sec" data-sec="${name}" ${openSecs.has(name) ? 'open' : ''}><summary>${name}</summary><div class="fgrid">${body}</div></details>`;

function renderEditor() {
  const countryOpts = [['', 'No flag'], ...COUNTRIES.map(([c, n]) => [c, `${flag(c)} ${n}`])];
  $('#editor').innerHTML =
    sec('Profile',
      F.text('Username', 'profile.username') + F.select('Title', 'profile.title', TITLES) +
      F.text('Real name', 'profile.name') + F.text('Location', 'profile.location') +
      F.select('Country', 'profile.country', countryOpts, 'full') +
      F.area('Bio', 'profile.bio') +
      F.select('Status', 'profile.status', Object.entries(STATUSES)) + F.date('Joined', 'profile.joined') +
      F.num('Followers', 'profile.followers') + F.num('Friends', 'profile.friends') + F.num('Profile views', 'profile.views') +
      F.select('Membership', 'profile.membership', MEMBERSHIPS) + F.select('League', 'profile.league', LEAGUES) +
      F.check('Verified', 'profile.verified') + F.check('Streamer', 'profile.streamer') +
      `<div class="row-btns"><label class="btn">📷 Upload picture<input type="file" id="avatarFile" accept="image/*" hidden></label><button class="btn" type="button" id="avatarClear">Remove picture</button></div>`) +
    sec('Ratings',
      MODES.map(m => `<div class="subhead">${m.icon} ${m.label}</div>` +
        F.num(m.key === 'rush' ? 'Best score' : 'Rating', `ratings.${m.key}.rating`) +
        F.num(m.key === 'rush' ? 'All-time best' : 'Peak', `ratings.${m.key}.peak`) +
        F.num('A year ago', `ratings.${m.key}.start`) +
        F.check('Show', `ratings.${m.key}.show`) +
        (m.key === 'rush' ? '' :
          F.num(m.key === 'puzzles' ? 'Solved' : 'Wins', `ratings.${m.key}.win`) +
          F.num(m.key === 'puzzles' ? 'Failed' : 'Losses', `ratings.${m.key}.loss`) +
          (m.key === 'puzzles' ? '' : F.num('Draws', `ratings.${m.key}.draw`)))).join('')) +
    sec('Stats',
      F.num('Win streak', 'extra.streak') + F.num('Puzzle streak (days)', 'extra.puzzleStreak') +
      F.num('Tournaments', 'extra.tournaments') + F.text('Time played', 'extra.totalTime')) +
    sec('Recent games',
      S.games.map((g, i) => `<div class="subhead">Game ${i + 1}<span><button class="iconbtn" type="button" data-gmove="${i}" data-dir="-1" title="Move up">↑</button><button class="iconbtn" type="button" data-gdel="${i}" title="Delete">🗑</button></span></div>` +
        F.text('Opponent', `games.${i}.opp`) + F.num('Their rating', `games.${i}.oppRating`) +
        F.select('Their title', `games.${i}.oppTitle`, TITLES) + F.select('Their country', `games.${i}.oppCountry`, countryOpts) +
        F.select('Type', `games.${i}.type`, PLAYABLE.map(k => [k, MODES.find(m => m.key === k).label])) + F.text('Time control', `games.${i}.tc`) +
        F.select('Result', `games.${i}.result`, [['win', 'Win'], ['loss', 'Loss'], ['draw', 'Draw']]) + F.select('You played', `games.${i}.color`, [['white', 'White'], ['black', 'Black']]) +
        F.num('Accuracy %', `games.${i}.accuracy`) + F.num('Moves', `games.${i}.moves`) + F.date('Date', `games.${i}.date`, 'full')).join('') +
      `<div class="row-btns"><button class="btn" type="button" id="gAdd">+ Add game</button><button class="btn" type="button" id="gRand">🎲 New random games</button><button class="btn" type="button" id="gClear">Clear</button></div>`) +
    sec('Achievements',
      BADGES.map((b, i) => `<label class="f chk"><input type="checkbox" data-badge="${i}" ${S.badges.includes(i) ? 'checked' : ''}>${b[0]} ${esc(b[1])}</label>`).join('')) +
    sec('Look',
      F.select('Mode', 'theme.mode', [['dark', 'Dark'], ['light', 'Light']]) + F.color('Accent colour', 'theme.accent') +
      `<div class="swatches">${['#f0a83a', '#5cc58a', '#5aa9ff', '#b48bff', '#ef6461', '#ff7ab6', '#2dd4bf', '#e5e7eb'].map(c => `<button type="button" data-swatch="${c}" style="background:${c}" aria-label="Accent ${c}"></button>`).join('')}</div>` +
      F.text('Site name', 'theme.brand', 'full'));
}

function onField(e) {
  const el = e.target;
  if (el.dataset.badge != null) {
    const i = +el.dataset.badge;
    S.badges = el.checked ? [...new Set([...S.badges, i])].sort((a, b) => a - b) : S.badges.filter(x => x !== i);
  } else if (el.dataset.p) {
    let v = el.value;
    if (el.dataset.t === 'num') v = v === '' ? 0 : Number(v);
    if (el.dataset.t === 'bool') v = el.checked;
    set(el.dataset.p, v);
  } else return;
  save(); render();
}

function resizeImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
      const k = Math.max(s / img.width, s / img.height), w = img.width * k, h = img.height * k;
      c.getContext('2d').drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

function randomiseAll() {
  const r = rng(Date.now());
  const base = 800 + Math.floor(r() * 1800);
  for (const m of MODES) {
    const R = S.ratings[m.key];
    if (m.key === 'rush') { R.rating = 10 + Math.floor(r() * 40); R.peak = R.rating + Math.floor(r() * 8); R.start = Math.max(5, R.rating - Math.floor(r() * 15)); continue; }
    R.rating = Math.max(100, Math.round(base + gauss(r) * 150 + (m.key === 'puzzles' ? 300 : 0)));
    R.peak = R.rating + Math.floor(r() * 90);
    R.start = R.rating - Math.round(gauss(r) * 120 + 80);
    const n = Math.floor(50 + r() * 5000), wr = 0.45 + r() * 0.1;
    R.win = Math.round(n * wr); R.draw = m.key === 'puzzles' ? 0 : Math.round(n * 0.05 * r()); R.loss = n - R.win - R.draw;
  }
  S.profile.followers = Math.floor(r() * 20000); S.profile.friends = Math.floor(r() * 900); S.profile.views = Math.floor(r() * 200000);
  S.profile.league = LEAGUES[1 + Math.floor(r() * (LEAGUES.length - 1))];
  S.extra.streak = Math.floor(r() * 15); S.extra.puzzleStreak = Math.floor(r() * 120); S.extra.tournaments = Math.floor(r() * 300);
  S.badges = BADGES.map((_, i) => i).filter(() => r() < 0.45);
  S.games = randomGames(S, 8);
  save(); render(); renderEditor(); toast('Randomised');
}

/* ---------- events ---------- */
function openEditor(open) {
  $('#drawer').hidden = !open;
  document.body.classList.toggle('editing', open);
  if (open) renderEditor();
  setTimeout(wireChart, 0);
}

document.addEventListener('click', async e => {
  const t = e.target.closest('button, a, summary');
  if (!t) return;
  if (t.matches('[data-fake]')) { e.preventDefault(); toast('Just for show'); return; }
  if (t.dataset.mode) { selMode = t.dataset.mode; render(); return; }
  if (t.dataset.range) { range = +t.dataset.range; render(); return; }
  if (t.dataset.swatch) { S.theme.accent = t.dataset.swatch; save(); render(); renderEditor(); return; }
  if (t.dataset.gdel != null) { S.games.splice(+t.dataset.gdel, 1); save(); render(); renderEditor(); return; }
  if (t.dataset.gmove != null) { const i = +t.dataset.gmove; if (i > 0) { [S.games[i - 1], S.games[i]] = [S.games[i], S.games[i - 1]]; save(); render(); renderEditor(); } return; }
  switch (t.id) {
    case 'openEditor': openEditor($('#drawer').hidden); break;
    case 'closeEditor': openEditor(false); break;
    case 'gAdd': S.games.unshift({ ...randomGames(S, 1)[0], date: today() }); save(); render(); renderEditor(); break;
    case 'gRand': S.games = randomGames(S, 8); save(); render(); renderEditor(); break;
    case 'gClear': S.games = []; save(); render(); renderEditor(); break;
    case 'avatarClear': S.profile.avatar = ''; save(); render(); break;
    case 'randomAll': randomiseAll(); break;
    case 'resetBtn':
      if (confirm('Reset everything back to the example profile?')) { S = clone(DEFAULT); localStorage.removeItem(KEY); render(); renderEditor(); toast('Reset'); }
      break;
    case 'exportBtn': {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }));
      a.download = (S.profile.username || 'profile') + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      break;
    }
  }
});

const ed = $('#editor');
ed.addEventListener('input', e => { if (e.target.matches('input[type=text],input[type=number],textarea,input[type=color]')) onField(e); });
ed.addEventListener('change', e => {
  if (e.target.id === 'avatarFile') {
    const f = e.target.files[0]; if (!f) return;
    resizeImage(f).then(d => { S.profile.avatar = d; save(); render(); toast('Picture updated'); }).catch(() => toast('Could not read that image'));
    return;
  }
  if (!e.target.matches('input[type=text],input[type=number],textarea,input[type=color]')) onField(e);
});
ed.addEventListener('toggle', e => { const n = e.target.dataset && e.target.dataset.sec; if (n) e.target.open ? openSecs.add(n) : openSecs.delete(n); }, true);

$('#importFile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => { S = merge(clone(DEFAULT), JSON.parse(t)); save(); render(); renderEditor(); toast('Imported'); })
    .catch(() => toast('That file is not a profile export')).finally(() => { e.target.value = ''; });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#drawer').hidden) openEditor(false); });
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(wireChart, 100); });

render();
if (window.innerWidth >= 1300 && !localStorage.getItem(KEY + '.seen')) { openEditor(true); try { localStorage.setItem(KEY + '.seen', '1'); } catch (e) { /* ignore */ } }
})();
