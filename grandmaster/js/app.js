(() => {
'use strict';
const C = window.Chess, SF = window.SF, Coach = window.Coach, Store = window.Store, Glicko = window.Glicko;
const K = window.CONTENT, PACK = window.PUZZLE_PACK || [], IC = window.IC;
const S = Store.data;
const $ = s => document.querySelector(s);
const app = $('#app'), rail = $('#rail'), tabbar = $('#tabbar'), modalRoot = $('#modalRoot');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AV = ['#8b5cf6', '#ec4899', '#22d3ee', '#4ade80', '#fbbf24', '#fb923c', '#60a5fa', '#f87171'];
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2100); }

/* ripple + sound */
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.btn,.tile,.rowcard,.botcard,.seg button,.tabbar button,.iconbtn,.chipbtn,.navlink,.gm-card.tap');
  if (!el) return; const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height);
  const sp = document.createElement('span'); sp.className = 'ripple'; sp.style.width = sp.style.height = s + 'px';
  sp.style.left = (e.clientX - r.left - s / 2) + 'px'; sp.style.top = (e.clientY - r.top - s / 2) + 'px';
  el.appendChild(sp); setTimeout(() => sp.remove(), 560);
}, { passive: true });
let actx; function beep(kind) {
  if (!S.settings.sound) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    o.frequency.value = kind === 'cap' ? 180 : kind === 'check' ? 560 : kind === 'end' ? 300 : kind === 'win' ? 680 : kind === 'low' ? 880 : 360;
    o.type = 'triangle'; g.gain.setValueAtTime(.06, actx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .14);
    o.start(); o.stop(actx.currentTime + .15);
  } catch (e) {}
}
const initial = n => (n || '?').trim().replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase() || '?';
function avatarHTML(letter, color, cls = '') { return `<span class="avatar ${cls}" style="background:linear-gradient(145deg,${shade(color, 18)},${shade(color, -12)})">${esc(letter)}</span>`; }
function shade(hex, p) { const n = parseInt(hex.slice(1), 16); let r = (n >> 16) + p, g = ((n >> 8) & 255) + p, b = (n & 255) + p; const c = x => Math.max(0, Math.min(255, x)); return `#${((c(r) << 16) | (c(g) << 8) | c(b)).toString(16).padStart(6, '0')}`; }
function botColor(elo) { const t = Math.max(0, Math.min(1, (elo - 300) / 2400)); const h = 265 - t * 70; return `hsl(${h} 60% 55%)`; }

/* sheet */
function openSheet(html, after) { modalRoot.innerHTML = `<div class="modal-bg"></div><div class="sheet">${html}</div>`; modalRoot.classList.add('show'); modalRoot.querySelector('.modal-bg').onclick = closeSheet; if (after) after(modalRoot.querySelector('.sheet')); }
function closeSheet() { modalRoot.classList.remove('show'); modalRoot.innerHTML = ''; }
function wireSeg(el, onChange) { const thumb = el.querySelector('.thumb'), btns = [...el.querySelectorAll('button')]; function place(b) { thumb.style.left = b.offsetLeft + 'px'; thumb.style.width = b.offsetWidth + 'px'; btns.forEach(x => x.classList.toggle('on', x === b)); } btns.forEach(b => b.onclick = () => { place(b); onChange(b.dataset.s); }); requestAnimationFrame(() => place(el.querySelector('button.on') || btns[0])); }

/* ---------- router ---------- */
const TABS = [
  { id: 'home', icon: 'home', label: 'Home' },
  { id: 'play', icon: 'play', label: 'Play' },
  { id: 'learn', icon: 'book', label: 'Learn' },
  { id: 'puzzles', icon: 'puzzle', label: 'Puzzles' },
  { id: 'profile', icon: 'user', label: 'Profile' },
];
let current = 'home';
function go(view, arg) { stopClock(); current = view; document.body.classList.remove('full'); tabbar.classList.remove('hidden'); window.scrollTo(0, 0); renderNav(); (VIEWS[view] || VIEWS.home)(arg); }
function renderNav() {
  tabbar.innerHTML = TABS.map(t => `<button data-tab="${t.id}" class="${current === t.id ? 'on' : ''}">${IC(t.icon)}${t.label}</button>`).join('');
  tabbar.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
  rail.innerHTML = `<div class="wordmark"><span class="logo">${IC('trophy')}</span><span><b>Grandmaster</b></span></div>`
    + TABS.map(t => `<button class="navlink ${current === t.id ? 'on' : ''}" data-tab="${t.id}">${IC(t.icon)}${t.label}</button>`).join('')
    + `<div class="foot"><button class="navlink" id="railSettings">${IC('gear')}Settings</button></div>`;
  rail.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
  $('#railSettings').onclick = showSettings;
}
function topbar(extra = '') {
  return `<div class="topbar"><div class="wordmark"><span class="logo">${IC('trophy')}</span><span><b>Grandmaster</b></span></div><div class="sp"></div>
    <span class="pill">${IC('star')} ${Store.primaryRating()}</span>
    <button class="iconbtn" id="settingsBtn">${IC('gear')}</button></div>${extra}`;
}
function wireTop() { const s = $('#settingsBtn'); if (s) s.onclick = showSettings; }

/* ================= ONBOARDING ================= */
function showOnboard() {
  document.body.classList.add('full'); tabbar.classList.add('hidden');
  let color = AV[0];
  app.innerHTML = `<div class="view" style="max-width:460px;margin:0 auto;padding-top:6vh">
    <div style="text-align:center;margin-bottom:26px"><div class="logo" style="width:72px;height:72px;border-radius:20px;margin:0 auto 16px;background:linear-gradient(145deg,var(--accent-2),var(--accent-d));display:grid;place-items:center;box-shadow:0 12px 40px var(--glow)">${IC('trophy', 'x')}</div>
      <h1 style="font-size:34px;margin:0">GRANDMASTER</h1><p style="color:var(--muted);margin:6px 0 0">Your premium chess companion.</p></div>
    <div class="gm-card">
      <div class="field"><label>Choose a username</label><input id="nm" type="text" maxlength="18" placeholder="e.g. MagnusFan" value="${esc(S.profile.username === 'Player' ? '' : S.profile.username)}"></div>
      <div class="field"><label>Your colour</label><div class="swatchrow" id="cols">${AV.map(c => `<button class="swatch ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>
      <div class="field"><label>Roughly how well do you play?</label><div class="choices" id="sk">${[['new', 'New', '800'], ['casual', 'Casual', '1100'], ['club', 'Club', '1450'], ['strong', 'Strong', '1750']].map(s => `<button class="chipbtn ${s[0] === 'casual' ? 'on' : ''}" data-s="${s[0]}" data-r="${s[2]}">${s[1]}<span class="s2">~${s[2]}</span></button>`).join('')}</div></div>
      <button class="btn primary block lg" id="start">Enter Grandmaster ${IC('arrowRight')}</button>
    </div>
    <p style="text-align:center;color:var(--faint);font-size:12px;margin-top:14px">Everything is stored privately on this device.</p></div>`;
  styleIconBig();
  let skillR = 1100;
  $('#cols').querySelectorAll('button').forEach(b => b.onclick = () => { color = b.dataset.c; $('#cols').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#sk').querySelectorAll('button').forEach(b => b.onclick = () => { skillR = +b.dataset.r; $('#sk').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#start').onclick = () => {
    const nm = $('#nm').value.trim() || 'Player';
    S.profile.username = nm; S.profile.created = Date.now(); S.profile.avatarColor = color;
    Store.TCS.forEach(tc => { S.ratings[tc].rating = skillR; }); S.puzzle.rating = skillR;
    S.onboarded = true; Store.saveNow(); beep('win'); boot();
  };
}
function styleIconBig() { const x = document.querySelector('.logo .ic.x'); if (x) { x.style.width = '40px'; x.style.height = '40px'; x.style.color = '#fff'; } }

/* ================= DASHBOARD ================= */
const VIEWS = {};
VIEWS.home = () => {
  Store.ensureGoals();
  const gp = Store.goalProgress(), wr = Store.winRate();
  app.innerHTML = topbar(`<div class="view">
    <div class="hero stagger">
      <h1>Welcome back, ${esc(S.profile.username)}</h1>
      <p>Play Stockfish at any strength, then let your AI coach show you exactly where the game turned.</p>
      <div class="actions"><button class="btn primary lg" id="quick">${IC('bolt')} Quick Play</button><button class="btn lg" id="train">${IC('brain')} AI Training</button></div>
    </div>
    <div class="stats4 stagger" style="margin-top:16px">
      ${tile('star', 'Rapid rating', S.ratings.rapid.rating, deltaLast())}
      ${tile('swords', 'Games', S.stats.games, `${S.stats.w}W · ${S.stats.l}L · ${S.stats.d}D`)}
      ${tile('chart', 'Win rate', wr + '%', 'all formats')}
      ${tile('puzzle', 'Puzzles', S.puzzle.rating, `${S.puzzle.solved} solved`)}
    </div>
    <div class="dash" style="margin-top:16px">
      <div class="grid">
        <div class="gm-card"><div class="sect" style="margin:0 0 12px"><h2>Ratings</h2><span class="chip">Glicko-2</span></div><div class="ratings" id="ratings"></div></div>
        <div class="gm-card"><div class="sect" style="margin:0 0 6px"><h2>Recent games</h2><button class="link" id="allGames">History ${IC('arrowRight')}</button></div><div class="glist" id="recent"></div></div>
      </div>
      <div class="grid">
        <div class="gm-card"><div class="sect" style="margin:0 0 12px"><h2>Daily goals</h2><div class="ring" style="--p:${gp.done / gp.total * 100}" data-l="${gp.done}/${gp.total}"></div></div><div id="goals"></div></div>
        <div class="gm-card"><div class="sect" style="margin:0 0 12px"><h2>Daily puzzle</h2>${S.puzzle.daySolved && S.puzzle.dayDate === today() ? `<span class="chip">${IC('check')} Done</span>` : ''}</div><div id="daily"></div></div>
      </div>
      <div class="gm-card full-col"><div class="sect" style="margin:0 0 12px"><h2>Recommended openings</h2><button class="link" id="allOpen">All ${IC('arrowRight')}</button></div><div class="grid" id="recOpen" style="grid-template-columns:1fr"></div></div>
    </div></div>`);
  // ratings
  $('#ratings').innerHTML = Store.TCS.map(tc => { const r = S.ratings[tc].rating, pct = Math.max(4, Math.min(100, (r - 400) / 2200 * 100)); return `<div class="raterow">${IC(tc === 'bullet' ? 'bolt' : tc === 'blitz' ? 'fire' : tc === 'rapid' ? 'clock' : 'book')}<span class="nm">${tc}</span><span class="bar"><i style="width:${pct}%"></i></span><span class="val">${r}</span></div>`; }).join('');
  // recent
  $('#recent').innerHTML = S.games.length ? S.games.slice(0, 5).map(gRow).join('') : `<div class="empty" style="padding:20px">${IC('swords')}<h3>No games yet</h3><p>Hit Quick Play to begin.</p></div>`;
  $('#recent').querySelectorAll('[data-game]').forEach(b => b.onclick = () => reviewStored(b.dataset.game));
  // goals
  $('#goals').innerHTML = [
    goalRow('play', 'Play a game', gp.play, gp.play ? '1/1' : '0/1'),
    goalRow('puzzles', 'Solve 3 puzzles', gp.puzzles >= 3, Math.min(3, gp.puzzles) + '/3'),
    goalRow('study', 'Study an opening', gp.study, gp.study ? '1/1' : '0/1'),
  ].join('');
  // daily puzzle mini
  renderDailyMini();
  // recommended openings (2)
  const recs = recommendedOpenings();
  $('#recOpen').innerHTML = recs.map(o => openingRow(o)).join('');
  $('#recOpen').querySelectorAll('[data-open]').forEach(b => b.onclick = () => openOpening(b.dataset.open));
  $('#quick').onclick = quickPlay;
  $('#train').onclick = showTraining;
  $('#allGames').onclick = () => go('profile', 'games');
  $('#allOpen').onclick = () => go('learn', 'openings');
  wireTop();
};
function tile(icon, k, v, sub) { return `<div class="tile"><div class="k">${IC(icon)}${esc(k)}</div><div class="v">${esc(v)}</div><div class="sub">${esc(sub || '')}</div></div>`; }
function deltaLast() { const h = S.ratingHistory.rapid; if (!h || h.length < 1) return 'unrated'; const g = S.games.find(x => x.tc === 'rapid'); if (!g) return 'start 1500'; return (g.delta >= 0 ? '▲ +' : '▼ ') + g.delta + ' last'; }
function today() { return new Date().toISOString().slice(0, 10); }
function gRow(g) {
  const youWon = (g.result === '1-0' && g.youColor === 'w') || (g.result === '0-1' && g.youColor === 'b'), draw = g.result === '1/2-1/2';
  const rc = draw ? 'd' : youWon ? 'w' : 'l', rl = draw ? '½' : youWon ? 'W' : 'L';
  const dl = g.delta > 0 ? `<span class="dl up">+${g.delta}</span>` : g.delta < 0 ? `<span class="dl down">${g.delta}</span>` : `<span class="dl">0</span>`;
  return `<button class="grow" data-game="${g.id}"><span class="res ${rc}">${rl}</span><span class="gi"><b>${esc(g.opp)}</b><span>${g.tc} · ${esc(g.reason || '')}${g.accuracy != null ? ' · ' + g.accuracy + '% acc' : ''}</span></span>${dl}</button>`;
}
function goalRow(id, label, done, prog) { return `<div class="goal ${done ? 'done' : ''}"><span class="box">${IC('check')}</span><span class="gt"><b>${esc(label)}</b></span><span class="gp">${prog}</span></div>`; }
function openingRow(o) { const fav = S.openings.fav.includes(o.id); const acc = S.openings.acc[o.id]; return `<button class="rowcard" data-open="${o.id}"><div class="top"><h3>${esc(o.name)}</h3><span class="chip">${o.eco}</span></div><p class="sub">${esc(o.idea).slice(0, 96)}…</p><div class="chiprow"><span class="chip">${o.family}</span><span class="chip">${o.side === 'w' ? 'For White' : 'For Black'}</span>${acc ? `<span class="chip">${Math.round(acc.correct / acc.total * 100)}% quiz</span>` : ''}${fav ? `<span class="chip">${IC('star')} Saved</span>` : ''}</div></button>`; }
function recommendedOpenings() { const studied = S.openings.studied; const fresh = K.OPENINGS.filter(o => !studied.includes(o.id)); const pool = fresh.length ? fresh : K.OPENINGS; return [pool[0], pool[1 % pool.length]].filter(Boolean); }

function renderDailyMini() {
  const p = dailyPuzzle();
  const el = $('#daily'); if (!el) return;
  el.innerHTML = `<div class="mini-board" id="miniBoard"></div><button class="btn primary block" id="solveDaily" style="margin-top:12px">${S.puzzle.daySolved && S.puzzle.dayDate === today() ? 'Solve another' : 'Solve daily puzzle'} ${IC('arrowRight')}</button>`;
  const st = C.fromFEN(p.fen);
  window.makeBoard($('#miniBoard'), () => st, { interactive: false, flip: st.turn === 'b' });
  $('#solveDaily').onclick = () => go('puzzles', { puzzle: p, daily: true });
}
function dailyPuzzle() {
  const d = today();
  if (S.puzzle.dayDate !== d || !S.dailyPuzzleId) {
    const pool = allPuzzles(); const idx = hashStr(d) % pool.length; S.dailyPuzzleId = pool[idx].id; S.puzzle.dayDate = d; S.puzzle.daySolved = false; Store.save();
  }
  return allPuzzles().find(x => x.id === S.dailyPuzzleId) || allPuzzles()[0];
}
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
function allPuzzles() { return K.PUZZLES.concat(PACK); }

/* ================= PLAY ================= */
function quickPlay() { const elo = Math.max(400, Math.min(2200, Store.primaryRating())); startSetup({ elo, name: 'Quick Match', style: 'balanced' }); }
VIEWS.play = () => {
  app.innerHTML = topbar(`<div class="view"><div class="screen-head"><h1>Play</h1><p>Choose a Stockfish opponent. Every rating plays true to strength.</p></div>
    <div class="grid" style="grid-template-columns:1fr;gap:10px" id="botlist"></div>
    <button class="btn block lg" id="custom" style="margin-top:14px">${IC('sliders')} Custom strength (100–2850)</button>
    <button class="btn block lg ghost" id="pass" style="margin-top:10px">${IC('user')} Local 2-player (pass & play)</button></div>`);
  $('#botlist').innerHTML = K.BOTS.map(botCard).join('');
  $('#botlist').querySelectorAll('[data-bot]').forEach(b => b.onclick = () => { const bot = K.BOTS.find(x => x.id === b.dataset.bot); startSetup({ elo: bot.elo, name: bot.name, style: bot.style }); });
  $('#custom').onclick = showCustom;
  $('#pass').onclick = () => startSetup({ elo: 0, name: 'Friend', style: 'human', local: true });
  wireTop();
};
function botCard(b) { return `<button class="botcard" data-bot="${b.id}">${avatarHTML(b.name[0], botColor(b.elo))}<span class="mid"><span class="nm">${esc(b.name)} <span class="chip">${b.style}</span></span><span class="bl">${esc(b.blurb)}</span></span><span class="elo">${b.elo}<small>RATING</small></span></button>`; }
function showCustom() {
  let elo = Math.max(400, Math.min(2500, Store.primaryRating()));
  openSheet(`<div class="grab"></div><h2>Custom strength</h2><div style="text-align:center;margin:14px 0"><div style="font-family:'Space Grotesk';font-weight:700;font-size:42px;color:var(--accent-2)" id="ev">${elo}</div><div style="color:var(--muted)" id="evd"></div></div><input type="range" min="100" max="2850" step="25" value="${elo}" id="er"><button class="btn primary block lg" id="goC" style="margin-top:16px">Continue ${IC('arrowRight')}</button>`,
    sh => { const r = sh.querySelector('#er'); const desc = e => e < 600 ? 'Beginner' : e < 1000 ? 'Casual' : e < 1400 ? 'Club player' : e < 1800 ? 'Strong club' : e < 2200 ? 'Expert' : e < 2500 ? 'Master' : 'Grandmaster'; const u = () => { elo = +r.value; sh.querySelector('#ev').textContent = elo; sh.querySelector('#evd').textContent = desc(elo); }; r.oninput = u; u(); sh.querySelector('#goC').onclick = () => { closeSheet(); startSetup({ elo, name: 'Elo ' + elo, style: 'balanced' }); }; });
}
const TCS = [['none', 'Untimed', '∞'], ['60+0', 'Bullet', '1 min'], ['180+2', 'Blitz', '3|2'], ['300+0', 'Blitz', '5 min'], ['600+0', 'Rapid', '10 min'], ['900+10', 'Rapid', '15|10'], ['1800+0', 'Classical', '30 min']];
function parseTC(k) { if (k === 'none') return null; const [b, i] = k.split('+').map(Number); return { base: b, inc: i, key: k }; }
function startSetup(cfg) {
  let color = 'w', tc = '300+0';
  openSheet(`<div class="grab"></div><div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">${cfg.local ? avatarHTML('2', '#22d3ee') : avatarHTML(cfg.name[0], botColor(cfg.elo))}<div><h2 style="margin:0">${esc(cfg.name)}</h2><div style="color:var(--muted)">${cfg.local ? 'Two players, one device' : 'Rated ' + cfg.elo + ' · Stockfish'}</div></div></div>
    <div class="field"><label>Time control</label><div class="choices" id="tc">${TCS.map(t => `<button class="chipbtn ${t[0] === tc ? 'on' : ''}" data-t="${t[0]}">${t[1]}<span class="s2">${t[2]}</span></button>`).join('')}</div></div>
    <div class="field"><label>You play</label><div class="choices" id="cp"><button class="chipbtn on" data-c="w">White</button><button class="chipbtn" data-c="b">Black</button><button class="chipbtn" data-c="r">Random</button></div></div>
    <button class="btn primary block lg" id="go">Start game</button>`,
    sh => { sh.querySelectorAll('#tc button').forEach(x => x.onclick = () => { tc = x.dataset.t; sh.querySelectorAll('#tc button').forEach(y => y.classList.toggle('on', y === x)); });
      sh.querySelectorAll('#cp button').forEach(x => x.onclick = () => { color = x.dataset.c; sh.querySelectorAll('#cp button').forEach(y => y.classList.toggle('on', y === x)); });
      sh.querySelector('#go').onclick = () => { closeSheet(); startGame({ ...cfg, color: color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color, tc: parseTC(tc) }); }; });
}

let G = null, token = 0, clockTimer = null;
function stopClock() { if (clockTimer) { clearInterval(clockTimer); clockTimer = null; } }
function startGame(cfg) {
  stopClock(); token++;
  G = { st: cfg.fen ? C.fromFEN(cfg.fen) : C.newGame(), cfg, you: cfg.local ? null : cfg.color, history: [], last: null, over: false, flip: cfg.color === 'b', token, clock: cfg.tc ? { w: cfg.tc.base, b: cfg.tc.base } : null, thinking: false };
  renderGame();
  if (G.clock) startClockLoop();
  if (!cfg.local && G.st.turn !== G.you) setTimeout(botTurn, 400);
}
function startClockLoop() { stopClock(); let last = Date.now(); clockTimer = setInterval(() => { if (!G || G.over || !G.clock) return stopClock(); const now = Date.now(), dt = (now - last) / 1000; last = now; const side = G.st.turn; G.clock[side] -= dt; if (G.clock[side] <= 0) { G.clock[side] = 0; updateClocks(); stopClock(); endGame(side === 'w' ? '0-1' : '1-0', 'Time'); return; } updateClocks(); }, 200); }
const fmtClock = s => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
function clockLabel(forColor) { return G.clock ? `<span class="clock ${G.st.turn === forColor && !G.over ? 'run' : ''} ${G.clock[forColor] < 20 ? 'low' : ''}" id="clk-${forColor}">${fmtClock(G.clock[forColor])}</span>` : ''; }
function updateClocks() { if (!G.clock) return; ['w', 'b'].forEach(c => { const e = $('#clk-' + c); if (e) { e.textContent = fmtClock(G.clock[c]); e.classList.toggle('run', G.st.turn === c && !G.over); e.classList.toggle('low', G.clock[c] < 20); } }); }

function renderGame() {
  const topColor = G.flip ? 'w' : 'b', botColorSide = topColor;
  const youName = G.cfg.local ? (G.st.turn === 'w' ? 'White' : 'Black') : esc(S.profile.username);
  const oppName = G.cfg.local ? 'Opponent' : esc(G.cfg.name);
  app.innerHTML = topbar(`<div class="view gamewrap">
    <div>
      <div class="pbar"><button class="iconbtn" id="back">${IC('back')}</button>
        <div class="who ${G.thinking ? 'thinking' : ''}">${G.cfg.local ? avatarHTML('○', '#64637a') : avatarHTML(G.cfg.name[0], botColor(G.cfg.elo))}<div style="min-width:0"><div class="nm">${oppName}${G.cfg.local ? '' : ' · ' + G.cfg.elo}</div><div class="st" id="oppSt">${G.thinking ? 'Thinking' : 'Ready'}</div></div></div>${clockLabel(topColor)}</div>
      <div style="display:flex;gap:10px"><div class="evalbar" id="evalWrap"><div class="fill" id="evalFill" style="height:50%"></div></div><div class="boardwrap" style="flex:1"><div class="board" id="board"></div></div></div>
      <div class="pbar">${avatarHTML(initial(S.profile.username), S.profile.avatarColor)}<div style="flex:1;min-width:0"><div class="nm">${youName}</div><div class="st">${G.cfg.local ? 'Pass the device' : (G.you === 'w' ? 'White' : 'Black')}</div></div>${clockLabel(G.flip ? 'b' : 'w')}</div>
    </div>
    <div class="sidepanel">
      <div id="openingName" class="chip" style="display:none"></div>
      <div class="moves" id="moves"></div>
      <div class="controls">
        <button class="btn" id="cHint">${IC('bulb')}Hint</button><button class="btn" id="cBack">${IC('undo')}Undo</button>
        <button class="btn" id="cFlip">${IC('flip')}Flip</button><button class="btn" id="cDraw">${IC('flag')}Draw</button>
        <button class="btn danger" id="cResign">${IC('flag')}Resign</button></div>
    </div></div>`);
  G.board = window.makeBoard($('#board'), () => G.st, { interactive: true, flip: G.flip, lastMove: G.last, anim: S.settings.anim, onMove, onPromote: pickPromo });
  if (!$('#evalWrap')) {} // eval only shown when enabled; keep for all
  renderMoves(); updateEval(); updateClocks(); updateOpening();
  $('#back').onclick = () => confirmLeave();
  $('#cFlip').onclick = () => { G.flip = !G.flip; G.board.setFlip(G.flip); };
  $('#cResign').onclick = () => { if (!G.over && !G.cfg.local) { if (S.settings.confirmResign) { openSheet(`<div class="grab"></div><h2>Resign?</h2><p style="color:var(--muted)">This counts as a loss.</p><button class="btn danger block lg" id="yr">Resign</button><button class="btn block ghost" id="nr" style="margin-top:8px">Keep playing</button>`, sh => { sh.querySelector('#yr').onclick = () => { closeSheet(); endGame(G.you === 'w' ? '0-1' : '1-0', 'Resignation'); }; sh.querySelector('#nr').onclick = closeSheet; }); } else endGame(G.you === 'w' ? '0-1' : '1-0', 'Resignation'); } };
  $('#cDraw').onclick = () => { if (G.over) return; if (G.cfg.local) return endGame('1/2-1/2', 'Agreement'); offerDraw(); };
  $('#cBack').onclick = takeback;
  $('#cHint').onclick = hint;
  wireTop();
}
function confirmLeave() { if (G && !G.over && G.history.length) { openSheet(`<div class="grab"></div><h2>Leave game?</h2><p style="color:var(--muted)">Your game won't be saved.</p><button class="btn danger block lg" id="yl">Leave</button><button class="btn block ghost" id="nl" style="margin-top:8px">Stay</button>`, sh => { sh.querySelector('#yl').onclick = () => { closeSheet(); go('home'); }; sh.querySelector('#nl').onclick = closeSheet; }); } else go('home'); }
function pickPromo(color, cb) { openSheet(`<div class="grab"></div><h2>Promote to</h2><div class="promo">${['Q', 'R', 'B', 'N'].map(p => `<button data-p="${p}" class="pc ${color === 'w' ? 'w' : 'b'}">${{ Q: '♛', R: '♜', B: '♝', N: '♞' }[p]}</button>`).join('')}</div>`, sh => sh.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { closeSheet(); cb(b.dataset.p); })); }
function applyMove(m) { const san = C.moveSAN(G.st, m); if (G.clock) G.clock[G.st.turn] += G.cfg.tc.inc; C.makeMove(G.st, m); G.history.push({ m, san, fen: C.toFEN(G.st) }); G.last = m; beep(m.capture ? 'cap' : C.inCheck(G.st, G.st.turn) ? 'check' : 'move'); }
function onMove(m) { if (G.over) return; if (!G.cfg.local && G.st.turn !== G.you) return; applyMove(m); refreshGame(); if (checkOver()) return; if (G.cfg.local) { G.flip = G.st.turn === 'b'; G.board.setFlip(G.flip); } else setTimeout(botTurn, 220); }
function botTurn() {
  if (!G || G.over || G.cfg.local || G.st.turn === G.you) return;
  const tk = G.token; G.thinking = true; setOppStatus();
  let mt; if (G.clock) mt = Math.max(100, Math.min(900, G.clock[G.st.turn] * 1000 / 50));
  SF.move(C.toFEN(G.st), G.cfg.elo, uci => {
    if (!G || G.token !== tk || G.over) return;
    let m = uci ? C.moveFromSAN(G.st, uci) : null;
    if (!m) { const ms = C.legalMoves(G.st); if (!ms.length) { G.thinking = false; return checkOver(); } m = ms[Math.floor(Math.random() * ms.length)]; }
    m = applyStyle(m, tk); G.thinking = false; applyMove(m); refreshGame(); checkOver();
  }, mt);
}
// light "style" flavour: among near-instant legal alternatives, nudge aggressive bots toward checks/captures
function applyStyle(m, tk) {
  const s = G.cfg.style; if (s !== 'aggressive' && s !== 'tactical') return m;
  const ms = C.legalMoves(G.st); const forcing = ms.filter(x => x.capture || givesCheck(x));
  if (forcing.length && Math.random() < (s === 'aggressive' ? 0.33 : 0.2) && G.cfg.elo < 1600) return forcing[Math.floor(Math.random() * forcing.length)];
  return m;
}
function givesCheck(m) { const c = C.clone(G.st); C.makeMove(c, m); return C.inCheck(c, c.turn); }
function setOppStatus() { const e = $('#oppSt'); if (!e) return; const who = e.closest('.who'); if (G.thinking) { e.innerHTML = 'Thinking <span class="dots3"><i></i><i></i><i></i></span>'; who.classList.add('thinking'); } else { e.textContent = G.over ? 'Game over' : (G.cfg.local ? '' : 'Your move'); who.classList.remove('thinking'); } }
function refreshGame() { if (G.board) { G.board.setLast(G.last); G.board.render(); } renderMoves(); updateEval(); updateClocks(); updateOpening(); setOppStatus(); }
function renderMoves() { const el = $('#moves'); if (!el) return; if (!G.history.length) return (el.innerHTML = `<span style="color:var(--faint)">No moves yet.</span>`); let h = ''; for (let i = 0; i < G.history.length; i += 2) { h += `<span class="no">${i / 2 + 1}.</span><span class="mv">${esc(G.history[i].san)}</span>`; if (G.history[i + 1]) h += `<span class="mv">${esc(G.history[i + 1].san)}</span>`; } el.innerHTML = h; el.scrollTop = el.scrollHeight; }
function updateEval() { const f = $('#evalFill'); if (!f) return; SF.analyse(C.toFEN(G.st), r => { if (!f.isConnected) return; let cp = r.mate != null ? (r.mate > 0 ? 1600 : -1600) : (r.cp || 0); if (G.st.turn === 'b') cp = -cp; f.style.height = Math.max(2, Math.min(98, 50 + (cp / 1000) * 50)) + '%'; }, { movetime: 200 }); }
function updateOpening() { const el = $('#openingName'); if (!el) return; const nm = detectOpening(G.history.map(h => h.san)); if (nm) { el.style.display = ''; el.innerHTML = `${IC('book')} ${esc(nm.name)} <span style="color:var(--faint)">${nm.eco}</span>`; } else el.style.display = 'none'; }
function detectOpening(sans) { if (!sans.length) return null; let best = null; for (const o of K.OPENINGS) { let n = 0; while (n < sans.length && n < o.line.length && sans[n] === o.line[n]) n++; if (n === sans.length && n > 1) { if (!best || n > best.n) best = { name: o.name, eco: o.eco, n }; } } return best; }
function checkOver() { const s = C.status(G.st); if (s.over) { endGame(s.result, s.reason[0].toUpperCase() + s.reason.slice(1)); return true; } return false; }
function offerDraw() { openSheet(`<div class="grab"></div><h2>Offer a draw?</h2><p style="color:var(--muted)">The engine accepts a draw only when the position is genuinely equal or drawn.</p><button class="btn primary block lg" id="od">Offer draw</button>`, sh => sh.querySelector('#od').onclick = () => { closeSheet(); SF.analyse(C.toFEN(G.st), r => { let cp = r.mate != null ? 9999 : Math.abs(r.cp || 0); if (cp <= 35) endGame('1/2-1/2', 'Agreement'); else toast(G.cfg.name + ' declines — the game continues.'); }, { movetime: 300 }); }); }
function takeback() { if (!G || G.over || !G.history.length || G.cfg.local) return; stopClock(); const back = G.st.turn === G.you ? 2 : 1; const keep = Math.max(0, G.history.length - back); const hist = G.history.slice(0, keep); token++; G.token = token; G.st = G.cfg.fen ? C.fromFEN(G.cfg.fen) : C.newGame(); G.history = []; for (const h of hist) { C.makeMove(G.st, h.m); G.history.push(h); } G.last = hist.length ? hist[hist.length - 1].m : null; renderGame(); if (G.clock) startClockLoop(); }
function hint() { if (!G || G.over) return; if (!G.cfg.local && G.st.turn !== G.you) return; toast('Thinking…'); Coach.hint(C.toFEN(G.st), r => { if (r.bestSan) toast('Try ' + r.bestSan); }); }
function endGame(result, reason) {
  if (!G || G.over) return; G.over = true; stopClock(); setOppStatus(); updateClocks();
  const draw = result === '1/2-1/2';
  const finished = { white: G.you === 'w' || (G.cfg.local && true) ? S.profile.username : G.cfg.name, moves: G.history.map(h => h.san), youColor: G.you, result, reason, elo: G.cfg.elo, tc: G.cfg.tc, oppName: G.cfg.name, opening: (detectOpening(G.history.map(h => h.san)) || {}).name };
  let youWon = (result === '1-0' && G.you === 'w') || (result === '0-1' && G.you === 'b');
  let rec = null;
  if (!G.cfg.local) { rec = Store.recordGame(finished); beep(youWon ? 'win' : 'end'); } else beep('end');
  const title = G.cfg.local ? (draw ? 'Draw' : result === '1-0' ? 'White wins' : 'Black wins') : (draw ? 'Draw' : youWon ? 'Victory' : 'Defeat');
  const newAch = Store.checkAchievements();
  openSheet(`<div class="grab"></div><div style="text-align:center">
    <div style="width:64px;height:64px;margin:4px auto 10px;border-radius:18px;display:grid;place-items:center;background:${draw || (!youWon && !G.cfg.local) ? 'var(--surface2)' : 'linear-gradient(145deg,var(--accent-2),var(--accent-d))'};box-shadow:${youWon ? '0 10px 30px var(--glow)' : 'none'}">${IC(draw ? 'flag' : youWon || G.cfg.local ? 'trophy' : 'flag', 'big')}</div>
    <h2>${title}</h2><p style="color:var(--muted)">${esc(reason)} · ${result}</p>
    ${rec ? `<div class="chip" style="margin:8px 0">${IC('star')} ${G.cfg.tc ? Store.tcOf(G.cfg.tc.base) : 'rapid'} rating ${rec.delta >= 0 ? '+' + rec.delta : rec.delta} → ${S.ratings[rec.tc].rating}</div>` : ''}
    ${newAch.length ? `<div class="note" style="margin:10px 0;text-align:left">${IC('medal')} Achievement unlocked: <b>${newAch.map(a => esc(a.name)).join(', ')}</b></div>` : ''}
    <div class="playerbar" style="margin-top:14px">${G.cfg.local ? '' : `<button class="btn primary" id="rev">${IC('brain')} Review with coach</button>`}<button class="btn" id="rematch">Rematch</button><button class="btn" id="home">Home</button></div></div>`,
    sh => { sh.querySelectorAll('.ic.big').forEach(x => { x.style.width = '34px'; x.style.height = '34px'; x.style.color = youWon || G.cfg.local ? '#fff' : 'var(--muted)'; });
      sh.querySelector('#rematch').onclick = () => { closeSheet(); startGame({ ...G.cfg }); };
      sh.querySelector('#home').onclick = () => { closeSheet(); go('home'); };
      const rv = sh.querySelector('#rev'); if (rv) rv.onclick = () => { closeSheet(); reviewGame(finished); };
    });
}

/* ================= GAME REVIEW (coach) ================= */
function reviewStored(id) { const g = S.games.find(x => x.id === id); if (!g) return; reviewGame({ moves: g.moves, youColor: g.youColor, oppName: g.opp, result: g.result }); }
function reviewGame(finished) {
  document.body.classList.add('full'); tabbar.classList.add('hidden');
  const moves = finished.moves || [];
  if (!moves.length) { toast('No moves to review'); return go('home'); }
  app.innerHTML = `<div class="view"><div class="pbar"><button class="iconbtn" id="rvBack">${IC('back')}</button><div class="who"><div><div class="nm">Game Review</div><div class="st">Analysing with Stockfish…</div></div></div></div>
    <div class="gm-card"><div class="annot"><div class="meta">${IC('brain')} AI COACH</div><div class="body" id="rvProg">Preparing analysis…</div></div><div class="revbar" style="height:10px;background:var(--surface2);border-radius:999px;overflow:hidden;margin-top:14px"><div id="rvFill" style="height:100%;width:0;background:linear-gradient(90deg,var(--accent-d),var(--accent-2));transition:width .2s"></div></div></div></div>`;
  $('#rvBack').onclick = () => go('home');
  Coach.analyseGame(moves, { youColor: finished.youColor || 'w', onProgress: (i, n) => { const p = $('#rvProg'), f = $('#rvFill'); if (p) p.textContent = `Analysing move ${Math.min(i, n)} of ${n}…`; if (f) f.style.width = (100 * i / (n + 1)) + '%'; } })
    .then(res => showReview(finished, moves, res));
}
function showReview(finished, moves, res) {
  const states = [C.newGame()]; const ms = [];
  for (const san of moves) { const prev = C.clone(states[states.length - 1]); const m = C.moveFromSAN(prev, san); C.makeMove(prev, m); states.push(prev); ms.push(m); }
  const N = moves.length; let ptr = 0;
  const you = finished.youColor || 'w';
  const order = ['Brilliant', 'Best', 'Great', 'Good', 'Book', 'Inaccuracy', 'Mistake', 'Blunder'];
  const clsOf = l => ({ Brilliant: 'brilliant', Best: 'best', Great: 'best', Good: 'good', Book: 'book', Inaccuracy: 'inac', Mistake: 'mist', Blunder: 'blun' }[l]);
  function draw() {
    const t = ptr > 0 ? res.plies[ptr - 1] : null;
    app.innerHTML = `<div class="view gamewrap">
      <div><div class="pbar"><button class="iconbtn" id="rvBack">${IC('back')}</button><div class="who"><div><div class="nm">Game Review</div><div class="st">vs ${esc(finished.oppName || 'opponent')} · ${finished.result || ''}</div></div></div></div>
        <div class="boardwrap"><div class="board" id="board"></div></div>
        <div class="controls" style="margin-top:12px"><button class="btn" id="first">${IC('first')}</button><button class="btn" id="prev">${IC('prev')}</button><button class="btn primary" id="next">${IC('next')}</button><button class="btn" id="last">${IC('last')}</button><button class="btn" id="exit">${IC('home')}</button></div>
      </div>
      <div class="sidepanel">
        <div class="gm-card"><div class="sect" style="margin:0 0 12px"><h2>Accuracy</h2></div>
          <div style="display:flex;gap:16px;align-items:center"><div style="text-align:center"><div style="font-family:'Space Grotesk';font-weight:700;font-size:38px;color:var(--accent-2);line-height:1">${res.accuracy.you}%</div><div style="color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-top:4px">You (${you === 'w' ? 'White' : 'Black'})</div></div>
          <div style="flex:1;display:flex;flex-wrap:wrap;gap:6px">${order.filter(l => res.counts[l]).map(l => `<span class="tag ${clsOf(l)}">${res.counts[l]} ${l}</span>`).join('')}</div></div></div>
        <div class="annot">${t ? `<div class="meta"><span class="tag ${t.cls}">${t.label}</span></div><div class="body"><b>${moveNo(ptr)} ${esc(t.san)}</b> — ${esc(t.text)}</div>` : `<div class="meta">START</div><div class="body">Step through each move. Your moves are graded; tap a move in the list to jump.</div>`}</div>
        <div class="moves" id="rvMoves"></div>
        ${res.weaknesses.length ? `<div class="gm-card"><div class="sect" style="margin:0 0 10px"><h2>Takeaways</h2></div>${res.weaknesses.map(w => `<div style="display:flex;gap:11px;padding:8px 0"><span style="color:var(--accent-2)">${IC(w.icon)}</span><div><b>${esc(w.title)}</b><div style="color:var(--muted);font-size:13px">${esc(w.text)}</div></div></div>`).join('')}</div>` : ''}
        ${res.drills.length ? `<div class="gm-card"><div class="sect" style="margin:0 0 10px"><h2>Train this</h2></div><div class="list">${res.drills.map(d => `<button class="rowcard" data-drill="${d.go}"><div class="top"><h3>${esc(d.title)}</h3>${IC('arrowRight')}</div><p class="sub">${esc(d.text)}</p></button>`).join('')}</div></div>` : ''}
      </div></div>`;
    window.makeBoard($('#board'), () => states[ptr], { interactive: false, flip: you === 'b', lastMove: ptr > 0 ? ms[ptr - 1] : null, anim: S.settings.anim });
    // move list with tags
    let mv = ''; for (let i = 0; i < N; i += 2) { mv += `<span class="no">${i / 2 + 1}.</span>`; mv += mvSpan(i); if (i + 1 < N) mv += mvSpan(i + 1); }
    const ml = $('#rvMoves'); ml.innerHTML = mv; ml.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { ptr = +b.dataset.i + 1; draw(); });
    $('#rvBack').onclick = $('#exit').onclick = () => go('home');
    $('#next').onclick = () => { if (ptr < N) { ptr++; draw(); } };
    $('#prev').onclick = () => { if (ptr > 0) { ptr--; draw(); } };
    $('#first').onclick = () => { ptr = 0; draw(); };
    $('#last').onclick = () => { ptr = N; draw(); };
    app.querySelectorAll('[data-drill]').forEach(b => b.onclick = () => { const g = b.dataset.drill; if (g.startsWith('learn')) go('learn', g.split(':')[1] || 'openings'); else go(g); });
  }
  function mvSpan(i) { const t = res.plies[i]; return `<span class="mv ${i + 1 === ptr ? 'cur' : ''}" data-i="${i}" title="${t.label}">${esc(t.san)}<span style="color:var(--${t.cls === 'blun' ? 'red' : t.cls === 'mist' ? 'orange' : t.cls === 'inac' ? 'gold' : t.cls === 'brilliant' ? 'cyan' : 'faint'});font-size:9px"> ${dotFor(t.cls)}</span></span>`; }
  function dotFor(c) { return c === 'blun' ? '??' : c === 'mist' ? '?' : c === 'inac' ? '?!' : c === 'brilliant' ? '!!' : c === 'best' ? '' : ''; }
  function moveNo(p) { return `${Math.ceil(p / 2)}${p % 2 ? '.' : '…'}`; }
  draw();
}

/* ================= AI TRAINING ================= */
function showTraining() {
  const last = S.games[0];
  openSheet(`<div class="grab"></div><h2>AI Training</h2><p style="color:var(--muted);margin-top:0">Targeted practice powered by your coach.</p>
    <div class="list">
      ${last ? `<button class="rowcard" id="tReview"><div class="top"><h3>${IC('brain')} Review your last game</h3>${IC('arrowRight')}</div><p class="sub">vs ${esc(last.opp)} — see every mistake explained.</p></button>` : ''}
      <button class="rowcard" id="tPuzzle"><div class="top"><h3>${IC('puzzle')} Tactics trainer</h3>${IC('arrowRight')}</div><p class="sub">Rated puzzles tuned to your level.</p></button>
      <button class="rowcard" id="tPlay"><div class="top"><h3>${IC('target')} Challenge match</h3>${IC('arrowRight')}</div><p class="sub">Play a bot ~150 points above you.</p></button>
      <button class="rowcard" id="tEnd"><div class="top"><h3>${IC('dumbbell')} Endgame drills</h3>${IC('arrowRight')}</div><p class="sub">Master the essential checkmates.</p></button>
    </div>`,
    sh => { const r = sh.querySelector('#tReview'); if (r) r.onclick = () => { closeSheet(); reviewStored(last.id); };
      sh.querySelector('#tPuzzle').onclick = () => { closeSheet(); go('puzzles'); };
      sh.querySelector('#tPlay').onclick = () => { closeSheet(); startSetup({ elo: Math.min(2850, Store.primaryRating() + 150), name: 'Challenge', style: 'balanced' }); };
      sh.querySelector('#tEnd').onclick = () => { closeSheet(); go('learn', 'endgames'); };
    });
}

/* ================= LEARN ================= */
VIEWS.learn = (tabArg) => {
  app.innerHTML = topbar(`<div class="view"><div class="screen-head"><h1>Learn</h1><p>Openings, tactics and endgames — study, explore and practise.</p></div>
    <div class="seg" id="seg"><span class="thumb"></span><button data-s="openings" class="on">Openings</button><button data-s="explorer">Explorer</button><button data-s="tactics">Tactics</button><button data-s="endgames">Endgames</button></div>
    <div id="learnBody"></div></div>`);
  wireTop(); wireSeg($('#seg'), learnBody);
  learnBody(typeof tabArg === 'string' ? tabArg : 'openings');
  if (typeof tabArg === 'string') { const b = $(`#seg button[data-s="${tabArg}"]`); if (b) b.click(); }
};
function learnBody(s) {
  const el = $('#learnBody');
  if (s === 'openings') { el.innerHTML = `<div class="list">${K.OPENINGS.map(openingRow).join('')}</div>`; el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openOpening(b.dataset.open)); }
  else if (s === 'explorer') openingExplorer(el);
  else if (s === 'tactics') { el.innerHTML = `<div class="list">${K.MOTIFS.map(m => `<button class="rowcard" data-motif="${m.id}"><div class="top"><h3>${esc(m.name)}</h3><span class="chip">${(m.theme)}</span></div><p class="sub">${esc(m.text).slice(0, 96)}…</p></button>`).join('')}</div>`; el.querySelectorAll('[data-motif]').forEach(b => b.onclick = () => openMotif(b.dataset.motif)); }
  else { el.innerHTML = `<div class="list">${K.ENDGAMES.map(e => `<button class="rowcard" data-eg="${e.id}"><div class="top"><h3>${esc(e.name)}</h3><span class="chip">${e.level}</span></div><p class="sub">${esc(e.idea).slice(0, 110)}…</p></button>`).join('')}</div>`; el.querySelectorAll('[data-eg]').forEach(b => b.onclick = () => { const e = K.ENDGAMES.find(x => x.id === b.dataset.eg); startGame({ elo: 2200, name: e.name, style: 'balanced', color: C.fromFEN(e.fen).turn, tc: null, fen: e.fen }); setTimeout(() => toast(e.goal), 500); }); }
}
function openMotif(id) { const m = K.MOTIFS.find(x => x.id === id); openSheet(`<div class="grab"></div><h2>${esc(m.name)}</h2><p style="line-height:1.7">${esc(m.text)}</p><button class="btn primary block lg" id="pr" style="margin-top:12px">${IC('puzzle')} Practise ${esc(m.name)} puzzles</button>`, sh => sh.querySelector('#pr').onclick = () => { closeSheet(); go('puzzles', { theme: m.theme }); }); }
function openOpening(id) {
  const o = K.OPENINGS.find(x => x.id === id); if (!o) return;
  let ptr = 0; const states = [C.newGame()], lms = [null];
  for (const san of o.line) { const prev = C.clone(states[states.length - 1]); const m = C.moveFromSAN(prev, san); C.makeMove(prev, m); states.push(prev); lms.push(m); }
  document.body.classList.add('full'); tabbar.classList.add('hidden');
  function draw() {
    const fav = S.openings.fav.includes(o.id);
    app.innerHTML = `<div class="view gamewrap"><div>
      <div class="pbar"><button class="iconbtn" id="back">${IC('back')}</button><div class="who"><div><div class="nm">${esc(o.name)}</div><div class="st">${o.eco} · ${o.family}</div></div></div><button class="iconbtn" id="fav">${IC('star', fav ? 'on' : '')}</button></div>
      <div class="boardwrap"><div class="board" id="board"></div></div>
      <div class="controls" style="margin-top:12px"><button class="btn" id="first">${IC('first')}</button><button class="btn" id="prev">${IC('prev')}</button><button class="btn primary" id="next">${IC('next')}</button><button class="btn" id="last">${IC('last')}</button></div>
    </div><div class="sidepanel">
      <div class="annot" id="annot"></div>
      <div class="gm-card"><div class="sect" style="margin:0 0 10px"><h2>Practise</h2></div><p style="color:var(--muted);margin-top:0;font-size:13.5px">${esc(o.idea)}</p>
        <button class="btn primary block" id="quiz" style="margin-top:6px">${IC('target')} Opening quiz</button>
        <button class="btn block" id="practice" style="margin-top:8px">${IC('swords')} Play it vs the engine</button></div>
    </div></div>`;
    window.makeBoard($('#board'), () => states[ptr], { interactive: false, flip: o.side === 'b', lastMove: lms[ptr], anim: S.settings.anim });
    const an = $('#annot'); let txt = o.comments && o.comments[ptr - 1]; if (ptr === 0) txt = o.idea;
    const fb = ptr === o.line.length ? 'End of the main line. Replay it until the ideas stick, then try the quiz.' : ptr === 0 ? '' : `${o.line[ptr - 1]} played.`;
    an.innerHTML = `<div class="meta">${ptr === 0 ? 'OVERVIEW' : 'MOVE ' + Math.ceil(ptr / 2) + (ptr % 2 ? '.' : '…') + ' ' + esc(o.line[ptr - 1])} · ${ptr}/${o.line.length}</div><div class="body">${esc(txt || fb)}</div>`;
    if (ptr === o.line.length) Store.markStudied(o.id);
    $('#back').onclick = () => go('learn', 'openings');
    $('#fav').onclick = () => { const on = Store.toggleFav(o.id); toast(on ? 'Saved to favourites' : 'Removed'); draw(); };
    $('#next').onclick = () => { if (ptr < o.line.length) { ptr++; draw(); } };
    $('#prev').onclick = () => { if (ptr > 0) { ptr--; draw(); } };
    $('#first').onclick = () => { ptr = 0; draw(); }; $('#last').onclick = () => { ptr = o.line.length; draw(); };
    $('#quiz').onclick = () => openingQuiz(o);
    $('#practice').onclick = () => startSetup({ elo: 1600, name: o.name + ' trainer', style: 'balanced' });
    const star = app.querySelector('#fav .ic.on'); if (star) star.style.color = 'var(--gold)';
  }
  draw();
}
function openingQuiz(o) {
  // quiz: show position before each of the side-to-train's moves, ask to play the book move
  const trainWhite = o.side === 'w';
  const steps = []; let st = C.newGame();
  for (let i = 0; i < o.line.length; i++) { const mover = st.turn; if ((mover === 'w') === trainWhite) steps.push({ fen: C.toFEN(st), san: o.line[i] }); const m = C.moveFromSAN(st, o.line[i]); C.makeMove(st, m); }
  let qi = 0, correct = 0; document.body.classList.add('full'); tabbar.classList.add('hidden');
  function draw() {
    if (qi >= steps.length) return finish();
    const q = steps[qi], state = C.fromFEN(q.fen);
    app.innerHTML = `<div class="view"><div class="pbar"><button class="iconbtn" id="qx">${IC('x')}</button><div class="who"><div><div class="nm">${esc(o.name)} — Quiz</div><div class="st">Play the book move (${qi + 1}/${steps.length})</div></div></div></div>
      <div class="boardwrap"><div class="board" id="board"></div></div><div class="annot" id="qmsg"><div class="meta">YOUR MOVE</div><div class="body">What's the main-line move for ${trainWhite ? 'White' : 'Black'} here?</div></div></div>`;
    const b = window.makeBoard($('#board'), () => state, { interactive: true, flip: !trainWhite, anim: S.settings.anim, onMove: m => {
      const want = C.moveFromSAN(C.fromFEN(q.fen), q.san);
      if (m.from === want.from && m.to === want.to) { correct++; Store.recordOpeningQuiz(o.id, true); beep('win'); C.makeMove(state, m); b.render(); setStat('CORRECT ✓', q.san + ' — the main line.', 'var(--green)'); setTimeout(() => { qi++; draw(); }, 750); }
      else { Store.recordOpeningQuiz(o.id, false); beep('cap'); b.clear(); setStat('NOT THE BOOK MOVE', `The main line is ${q.san}. Try to remember it.`, 'var(--gold)'); setTimeout(() => { C.makeMove(state, want); b.render(); setTimeout(() => { qi++; draw(); }, 600); }, 900); }
    } });
    $('#qx').onclick = () => go('learn', 'openings');
  }
  function setStat(meta, body, color) { const el = $('#qmsg'); if (el) el.innerHTML = `<div class="meta">${esc(meta)}</div><div class="body" style="${color ? 'color:' + color : ''}">${esc(body)}</div>`; }
  function finish() { const pct = steps.length ? Math.round(correct / steps.length * 100) : 100; beep('win'); openSheet(`<div class="grab"></div><div style="text-align:center"><h2>Quiz complete</h2><div style="font-family:'Space Grotesk';font-weight:700;font-size:44px;color:var(--accent-2)">${pct}%</div><p style="color:var(--muted)">${correct}/${steps.length} book moves</p><button class="btn primary block lg" id="again" style="margin-top:12px">Done</button></div>`, sh => sh.querySelector('#again').onclick = () => { closeSheet(); openOpening(o.id); }); }
  draw();
}
function openingExplorer(el) {
  let path = [];
  function draw() {
    const nexts = {};
    for (const o of K.OPENINGS) { let match = true; for (let i = 0; i < path.length; i++) if (o.line[i] !== path[i]) { match = false; break; } if (match && o.line[path.length]) { const mv = o.line[path.length]; (nexts[mv] = nexts[mv] || []).push(o.name); } }
    const named = detectExplorer(path);
    const st = C.newGame(); let lm = null; for (const mv of path) { const m = C.moveFromSAN(st, mv); lm = m; C.makeMove(st, m); }
    const snap = C.clone(st);
    el.innerHTML = `<div class="gamewrap"><div><div class="boardwrap"><div class="board" id="exb"></div></div>
      <div class="controls" style="margin-top:12px;grid-template-columns:1fr 1fr"><button class="btn" id="exBack" ${path.length ? '' : 'disabled'}>${IC('prev')} Back</button><button class="btn" id="exReset">${IC('refresh')} Reset</button></div></div>
      <div class="sidepanel"><div class="annot"><div class="meta">OPENING EXPLORER</div><div class="body">${named ? `<b>${esc(named.name)}</b> <span style="color:var(--faint)">${named.eco}</span>` : 'Starting position — pick a move to explore the tree.'}</div></div>
      <div class="list">${Object.keys(nexts).length ? Object.entries(nexts).map(([mv, names]) => `<button class="rowcard" data-mv="${esc(mv)}"><div class="top"><h3>${esc(mv)}</h3><span class="chip">${[...new Set(names)].length} line${[...new Set(names)].length > 1 ? 's' : ''}</span></div><p class="sub">${esc([...new Set(names)].join(' · '))}</p></button>`).join('') : '<div class="empty">End of book here — go back to try another path.</div>'}</div>
      </div></div>`;
    window.makeBoard($('#exb'), () => snap, { interactive: false, lastMove: lm, anim: S.settings.anim });
    el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { path.push(b.dataset.mv); draw(); });
    $('#exBack').onclick = () => { path.pop(); draw(); };
    $('#exReset').onclick = () => { path = []; draw(); };
  }
  function detectExplorer(p) { if (!p.length) return null; let best = null; for (const o of K.OPENINGS) { let n = 0; while (n < p.length && n < o.line.length && o.line[n] === p[n]) n++; if (n === p.length) { if (!best || n > best.n) best = { name: o.name, eco: o.eco, n }; } } return best; }
  draw();
}

/* ================= PUZZLES ================= */
let PZ = null;
VIEWS.puzzles = (arg) => {
  const theme = arg && arg.theme;
  app.innerHTML = topbar(`<div class="view"><div class="screen-head"><h1>Puzzles</h1><p>Rated tactics ladder. Your puzzle rating moves with every attempt.</p></div>
    <div class="stats4" style="grid-template-columns:repeat(3,1fr);margin-bottom:14px">
      ${tile('star', 'Puzzle rating', S.puzzle.rating, '')}
      ${tile('fire', 'Streak', S.puzzle.streak, 'best ' + S.puzzle.best)}
      ${tile('check', 'Solved', S.puzzle.solved, S.puzzle.attempts + ' tries')}</div>
    <div class="seg" id="themeSeg" style="margin-bottom:14px"><span class="thumb"></span>${['all', 'fork', 'pin', 'skewer', 'discovered', 'backrank', 'mate', 'deflection'].map((t, i) => `<button data-s="${t}" class="${(theme || 'all') === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <div id="pzBody"></div></div>`);
  wireTop();
  let filter = theme || 'all';
  wireSeg($('#themeSeg'), t => { filter = t; loadPuzzle(pickPuzzle(filter)); });
  if (arg && arg.puzzle) loadPuzzle(arg.puzzle, arg.daily); else loadPuzzle(pickPuzzle(filter));
};
function pickPuzzle(theme) {
  let pool = allPuzzles(); if (theme && theme !== 'all') { const f = pool.filter(p => (p.theme || '').indexOf(theme) > -1); if (f.length) pool = f; }
  const r = S.puzzle.rating; const near = pool.filter(p => Math.abs((p.rating || 1000) - r) <= 250);
  const from = near.length ? near : pool; return from[Math.floor(Math.random() * from.length)];
}
function loadPuzzle(p, isDaily) { PZ = { p, st: C.fromFEN(p.fen), step: 0, solved: false, failed: false, last: null, you: C.fromFEN(p.fen).turn, scored: false, daily: !!isDaily }; drawPuzzle(); }
function drawPuzzle() {
  const p = PZ.p; const el = $('#pzBody'); if (!el) return;
  el.innerHTML = `<div class="gamewrap"><div>
    <div class="pbar">${avatarHTML(IC('puzzle') ? 'P' : 'P', '#8b5cf6')}<div><div class="nm">${PZ.st.turn === 'w' ? 'White' : 'Black'} to move${PZ.daily ? ' · Daily' : ''}</div><div class="st">Rated ~${p.rating || 1000} · ${esc(p.theme || 'tactics')}</div></div></div>
    <div class="boardwrap"><div class="board" id="board"></div></div></div>
    <div class="sidepanel"><div class="annot" id="pstat"><div class="meta">PUZZLE</div><div class="body">Find the best move for ${PZ.st.turn === 'w' ? 'White' : 'Black'}.</div></div>
      <div class="controls" style="grid-template-columns:1fr 1fr"><button class="btn" id="pHint">${IC('bulb')} Hint</button><button class="btn primary" id="pNext">Skip ${IC('next')}</button></div></div></div>`;
  PZ.board = window.makeBoard($('#board'), () => PZ.st, { interactive: true, flip: PZ.you === 'b', lastMove: PZ.last, anim: S.settings.anim, onMove: onPuzzleMove, onPromote: pickPromo });
  $('#pHint').onclick = () => setPz('HINT', p.hint || 'Look for checks, captures and threats — and your opponent\'s loose pieces.');
  $('#pNext').onclick = () => { if (!PZ.solved && !PZ.failed) Store.recordPuzzle(p.rating || 1000, false); refreshPzStats(); loadPuzzle(pickPuzzle($('#themeSeg button.on') ? $('#themeSeg button.on').dataset.s : 'all')); };
}
function setPz(meta, body, color) { const el = $('#pstat'); if (el) el.innerHTML = `<div class="meta">${esc(meta)}</div><div class="body" style="${color ? 'color:' + color : ''}">${esc(body)}</div>`; }
function refreshPzStats() { const tiles = app.querySelectorAll('.stats4 .tile .v'); if (tiles[0]) tiles[0].textContent = S.puzzle.rating; if (tiles[1]) tiles[1].textContent = S.puzzle.streak; if (tiles[2]) tiles[2].textContent = S.puzzle.solved; }
function onPuzzleMove(m) {
  if (PZ.solved || PZ.failed) return; const sols = PZ.p.solution;
  const match = san => { const w = C.moveFromSAN(PZ.st, san); return w && w.from === m.from && w.to === m.to && (!w.promo || !m.promo || w.promo.toUpperCase() === m.promo.toUpperCase()); };
  if (PZ.p.oneMove) {
    if (!sols.some(match)) return fail();
    C.makeMove(PZ.st, m); PZ.last = m; PZ.board.setLast(m); PZ.board.render(); beep('check'); return solved();
  }
  if (!match(sols[PZ.step])) return fail();
  const want = C.moveFromSAN(PZ.st, sols[PZ.step]); C.makeMove(PZ.st, want); PZ.last = want; PZ.step++; beep('move'); PZ.board.setLast(want); PZ.board.render();
  if (PZ.step >= sols.length) return solved();
  setTimeout(() => { const opp = C.moveFromSAN(PZ.st, sols[PZ.step]); if (opp) { C.makeMove(PZ.st, opp); PZ.last = opp; PZ.step++; beep('move'); PZ.board.setLast(opp); PZ.board.render(); } if (PZ.step >= sols.length) solved(); else setPz('KEEP GOING', 'Good — find the next move.', 'var(--green)'); }, 360);
}
function fail() { PZ.failed = true; Store.recordPuzzle(PZ.p.rating || 1000, false); if (PZ.daily) { S.puzzle.daySolved = false; } refreshPzStats(); beep('cap'); setPz('NOT QUITE', 'That\'s not it. New puzzle rating: ' + S.puzzle.rating, 'var(--red)'); const b = $('#pNext'); b.innerHTML = `Next puzzle ${IC('next')}`; PZ.board.clear(); }
function solved() { PZ.solved = true; Store.recordPuzzle(PZ.p.rating || 1000, true); if (PZ.daily) { S.puzzle.daySolved = true; S.puzzle.dayDate = today(); Store.save(); } refreshPzStats(); beep('win'); setPz('SOLVED ✓', 'Nicely done! Puzzle rating: ' + S.puzzle.rating, 'var(--green)'); const b = $('#pNext'); b.innerHTML = `Next puzzle ${IC('next')}`; }

/* ================= PROFILE ================= */
VIEWS.profile = (arg) => {
  const st = S.stats, wr = Store.winRate();
  app.innerHTML = topbar(`<div class="view">
    <div class="gm-card" style="display:flex;align-items:center;gap:16px;margin-bottom:16px">${avatarHTML(initial(S.profile.username), S.profile.avatarColor, 'lg')}<div><h1 style="font-size:24px;margin:0">${esc(S.profile.username)}</h1><div style="color:var(--muted)">Member since ${S.profile.created ? new Date(S.profile.created).toLocaleDateString() : 'today'}</div></div></div>
    <div class="stats4">${tile('star', 'Rapid', S.ratings.rapid.rating, '')}${tile('swords', 'Games', st.games, '')}${tile('chart', 'Win rate', wr + '%', '')}${tile('puzzle', 'Puzzle', S.puzzle.rating, '')}</div>
    <div class="sect"><h2>Ratings by format</h2></div><div class="gm-card"><div class="ratings" id="pr"></div></div>
    <div class="sect"><h2>Rating history</h2></div><div class="chartbox"><canvas class="spark" id="spark" width="600" height="120"></canvas><div style="color:var(--faint);font-size:12px;text-align:center;margin-top:8px" id="sparkL"></div></div>
    <div class="sect"><h2>Record</h2></div><div class="note">Wins ${st.w} · Losses ${st.l} · Draws ${st.d}</div>
    <div class="sect"><h2>Favourite openings</h2></div><div id="favs"></div>
    <div class="sect"><h2>Achievements</h2></div><div class="grid" id="achs" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))"></div>
    <div class="sect" id="histHead"><h2>Game history</h2></div><div class="glist" id="hist"></div>
    <div style="margin-top:20px;display:grid;gap:10px">
      <button class="btn block" id="pSettings">${IC('gear')} Settings</button>
      <button class="btn block ghost" id="pInstall">${IC('install')} Install app</button>
      <button class="btn block ghost danger" id="pReset">Reset all data</button></div></div>`);
  $('#pr').innerHTML = Store.TCS.map(tc => { const r = S.ratings[tc].rating, pct = Math.max(4, Math.min(100, (r - 400) / 2200 * 100)); return `<div class="raterow">${IC(tc === 'bullet' ? 'bolt' : tc === 'blitz' ? 'fire' : tc === 'rapid' ? 'clock' : 'book')}<span class="nm">${tc}</span><span class="bar"><i style="width:${pct}%"></i></span><span class="val">${r}</span></div>`; }).join('');
  drawSpark();
  const favs = S.openings.fav.map(id => K.OPENINGS.find(o => o.id === id)).filter(Boolean);
  $('#favs').innerHTML = favs.length ? `<div class="list">${favs.map(openingRow).join('')}</div>` : `<div class="note">No favourites yet — tap the star on any opening to save it.</div>`;
  $('#favs').querySelectorAll('[data-open]').forEach(b => b.onclick = () => openOpening(b.dataset.open));
  $('#achs').innerHTML = Store.achievementsList().map(a => `<div class="tile" style="opacity:${a.unlocked ? 1 : .45}"><div class="k">${IC(a.unlocked ? a.icon : 'lock')} ${a.unlocked ? '' : 'Locked'}</div><div style="font-weight:700;margin-top:6px">${esc(a.name)}</div><div class="sub">${esc(a.desc)}</div></div>`).join('');
  $('#hist').innerHTML = S.games.length ? S.games.map(gRow).join('') : `<div class="empty">${IC('swords')}<h3>No games yet</h3></div>`;
  $('#hist').querySelectorAll('[data-game]').forEach(b => b.onclick = () => reviewStored(b.dataset.game));
  $('#pSettings').onclick = showSettings; $('#pInstall').onclick = showInstall;
  $('#pReset').onclick = () => { openSheet(`<div class="grab"></div><h2>Reset everything?</h2><p style="color:var(--muted)">This permanently deletes your profile, ratings, games and progress on this device.</p><button class="btn danger block lg" id="yr">Delete all data</button><button class="btn block ghost" id="nr" style="margin-top:8px">Cancel</button>`, sh => { sh.querySelector('#yr').onclick = () => { Store.reset(); location.reload(); }; sh.querySelector('#nr').onclick = closeSheet; }); };
  if (arg === 'games') { const h = $('#histHead'); if (h) h.scrollIntoView({ behavior: 'smooth' }); }
  wireTop();
};
function drawSpark() {
  const cv = $('#spark'); if (!cv) return; const ctx = cv.getContext('2d'); const W = cv.width, H = cv.height;
  const hist = S.ratingHistory.rapid || []; const L = $('#sparkL');
  if (hist.length < 2) { ctx.fillStyle = getCss('--faint'); ctx.font = '14px Inter'; ctx.textAlign = 'center'; ctx.fillText('Play rated games to see your progress', W / 2, H / 2); if (L) L.textContent = ''; return; }
  const rs = hist.map(h => h.r), min = Math.min(...rs) - 20, max = Math.max(...rs) + 20, range = max - min || 1;
  const x = i => 10 + i / (hist.length - 1) * (W - 20), y = r => H - 12 - (r - min) / range * (H - 24);
  ctx.clearRect(0, 0, W, H);
  // area
  const grad = ctx.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, 'rgba(139,92,246,.35)'); grad.addColorStop(1, 'rgba(139,92,246,0)');
  ctx.beginPath(); ctx.moveTo(x(0), y(rs[0])); rs.forEach((r, i) => ctx.lineTo(x(i), y(r))); ctx.lineTo(x(rs.length - 1), H); ctx.lineTo(x(0), H); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x(0), y(rs[0])); rs.forEach((r, i) => ctx.lineTo(x(i), y(r))); ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = '#a78bfa'; ctx.beginPath(); ctx.arc(x(rs.length - 1), y(rs[rs.length - 1]), 3.5, 0, 7); ctx.fill();
  if (L) L.textContent = `${hist.length} rated rapid games · ${min + 20} – ${max - 20}`;
}
function getCss(v) { return getComputedStyle(document.documentElement).getPropertyValue(v) || '#888'; }

/* ================= SETTINGS ================= */
function showSettings() {
  const sw = (id, on) => `<span class="sw ${on ? 'on' : ''}" id="${id}"></span>`;
  openSheet(`<div class="grab"></div><h2>Settings</h2>
    <div class="field"><label>Theme</label><div class="choices" id="theme">${[['dark', 'Dark'], ['light', 'Light']].map(([v, l]) => `<button class="chipbtn ${S.settings.theme === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="field"><label>Board</label><div class="choices" id="board">${[['charcoal', 'Charcoal'], ['wood', 'Wood'], ['green', 'Green'], ['blue', 'Blue'], ['ice', 'Ice']].map(([v, l]) => `<button class="chipbtn ${S.settings.board === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="field"><label>Pieces</label><div class="choices" id="pieces">${[['classic', 'Classic'], ['outline', 'Outline']].map(([v, l]) => `<button class="chipbtn ${S.settings.pieces === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="switch"><span>Board coordinates</span>${sw('coordTog', S.settings.coords)}</div>
    <div class="switch"><span>Sound effects</span>${sw('soundTog', S.settings.sound)}</div>
    <div class="switch"><span>Move animations</span>${sw('animTog', S.settings.anim)}</div>
    <div class="switch"><span>Confirm before resigning</span>${sw('resTog', S.settings.confirmResign)}</div>
    <div class="field" style="margin-top:16px"><label>Language</label><select id="lang"><option value="en">English</option></select><span class="hint" style="color:var(--faint);font-size:12px">More languages coming soon.</span></div>
    <div class="note" style="margin-top:6px">${IC('user')} <b>Online play, friends & global leaderboards</b> need a cloud account. That's intentionally switched off for now — everything here runs privately on your device. <span class="badge-soon">Coming later</span></div>
    <button class="btn block ghost" id="about" style="margin-top:14px">About Grandmaster</button>`,
    sh => {
      sh.querySelectorAll('#theme button').forEach(b => b.onclick = () => { S.settings.theme = b.dataset.v; applyTheme(); sh.querySelectorAll('#theme button').forEach(x => x.classList.toggle('on', x === b)); Store.save(); });
      sh.querySelectorAll('#board button').forEach(b => b.onclick = () => { S.settings.board = b.dataset.v; applyTheme(); sh.querySelectorAll('#board button').forEach(x => x.classList.toggle('on', x === b)); Store.save(); if (G && G.board) G.board.render(); });
      sh.querySelectorAll('#pieces button').forEach(b => b.onclick = () => { S.settings.pieces = b.dataset.v; sh.querySelectorAll('#pieces button').forEach(x => x.classList.toggle('on', x === b)); Store.save(); if (G && G.board) G.board.render(); });
      const tog = (id, k, after) => { const e = sh.querySelector('#' + id); e.onclick = () => { S.settings[k] = !S.settings[k]; e.classList.toggle('on', S.settings[k]); Store.save(); if (after) after(); }; };
      tog('coordTog', 'coords', () => { if (G && G.board) G.board.render(); }); tog('soundTog', 'sound'); tog('animTog', 'anim'); tog('resTog', 'confirmResign');
      sh.querySelector('#about').onclick = showAbout;
    });
}
function showAbout() { openSheet(`<div class="grab"></div><h2>About Grandmaster</h2><p style="line-height:1.7">Grandmaster is a premium chess trainer: play <b>Stockfish</b> at any strength, review your games with an AI coach, study openings and solve rated puzzles.</p><p style="line-height:1.7;color:var(--muted)">The board, rules and engine run entirely on your device and work offline. Stockfish is free software under the GPLv3 (see <code>engine/LICENSE-stockfish.txt</code>). Famous games are historical fact. Online multiplayer and leaderboards are not enabled yet — they require a cloud backend, which is intentionally deferred.</p>`); }
function showInstall() { openSheet(`<div class="grab"></div><h2>Install Grandmaster</h2><p style="line-height:1.7"><b>iPhone / iPad:</b> open in <b>Safari</b> → Share → <b>Add to Home Screen</b>.</p><p style="line-height:1.7"><b>Android / Chrome:</b> menu → <b>Install app</b>.</p><p style="line-height:1.7"><b>Desktop:</b> use the install icon in your browser's address bar.</p>`); }
function applyTheme() { const d = document.documentElement; if (S.settings.theme === 'light') d.dataset.theme = 'light'; else d.removeAttribute('data-theme'); if (S.settings.board === 'charcoal') d.removeAttribute('data-board'); else d.dataset.board = S.settings.board; }

/* ---------- boot ---------- */
function boot() {
  applyTheme();
  document.body.classList.add('has-rail');
  const loader = $('#loader'); if (loader) setTimeout(() => loader.classList.add('hide'), 450);
  if (!S.onboarded) { renderNav(); return showOnboard(); }
  renderNav(); go('home');
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
