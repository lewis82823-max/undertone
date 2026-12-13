(() => {
'use strict';
const C = window.Chess, Bot = window.Bot, K = window.CONTENT;
const $ = s => document.querySelector(s);
const app = $('#app'), tabbar = $('#tabbar'), modalRoot = $('#modalRoot');
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- store ---------- */
const DKEY = 'kingside.v1';
const DEFAULT = {
  rating: 800, pro: false,
  stats: { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, puzzlesSolved: 0, puzzleStreak: 0, bestPuzzle: 0, lessonsDone: [] },
  settings: { board: 'wood', sound: true, coords: true, stripeKey: '', stripeButtonId: '', stripeLink: '', priceLabel: '£6.99 / month' },
};
let S = load();
function load() { try { const j = JSON.parse(localStorage.getItem(DKEY)); if (j) return deepmerge(structuredClone(DEFAULT), j); } catch (e) {} return structuredClone(DEFAULT); }
function deepmerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepmerge(a[k], b[k]); else a[k] = b[k]; } return a; }
let saveT; function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(DKEY, JSON.stringify(S)); } catch (e) {} }, 120); }
const isPro = () => !!S.pro;
const OWNER_CODE = 'KINGSIDE-OWNER';

let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1900); }

/* ---------- tiny sound (WebAudio, no files) ---------- */
let actx; function beep(kind) {
  if (!S.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.connect(g); g.connect(actx.destination);
    const f = kind === 'cap' ? 180 : kind === 'check' ? 520 : kind === 'end' ? 300 : 320;
    o.frequency.value = f; o.type = 'triangle';
    g.gain.setValueAtTime(.08, actx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .14);
    o.start(); o.stop(actx.currentTime + .15);
  } catch (e) {}
}

/* ---------- board renderer ---------- */
/* opts: { interactive, flip, onMove(move), lastMove, highlightFrom } */
function Board(container, getState, opts = {}) {
  let sel = -1, legal = [];
  const st = () => getState();
  function render() {
    const s = st(), flip = opts.flip;
    const check = C.inCheck(s, s.turn) ? C.kingSquare(s, s.turn) : -1;
    let html = '';
    for (let rr = 0; rr < 8; rr++) {
      for (let ff = 0; ff < 8; ff++) {
        const r = flip ? rr : 7 - rr, f = flip ? 7 - ff : ff;
        const idx = r * 8 + f;
        const dark = (r + f) % 2 === 0;
        const p = s.board[idx];
        const cls = ['sqr', dark ? 'd' : 'l'];
        if (idx === sel) cls.push('sel');
        if (opts.lastMove && (opts.lastMove.from === idx || opts.lastMove.to === idx)) cls.push('last');
        if (idx === check) cls.push('chk');
        const mv = legal.find(m => m.to === idx);
        html += `<div class="${cls.join(' ')}" data-sq="${idx}">`;
        if (S.settings.coords) {
          if (ff === 0) html += `<span class="co r">${r + 1}</span>`;
          if (rr === 7) html += `<span class="co f">${'abcdefgh'[f]}</span>`;
        }
        if (mv) html += `<span class="dot ${p ? 'cap' : ''}"></span>`;
        if (p) html += `<span class="pc ${C.isWhite(p) ? 'w' : 'b'}">${GLYPH[p.toUpperCase()]}</span>`;
        html += '</div>';
      }
    }
    container.className = 'board';
    container.innerHTML = html;
  }
  function clickSq(idx) {
    if (!opts.interactive) return;
    const s = st();
    const mv = legal.find(m => m.to === idx);
    if (mv) { doMove(mv); return; }
    const p = s.board[idx];
    if (p && C.colorOf(p) === s.turn) { sel = idx; legal = C.legalMoves(s).filter(m => m.from === idx); render(); }
    else { sel = -1; legal = []; render(); }
  }
  function doMove(mv) {
    sel = -1; legal = [];
    if (mv.promo) { // ask which piece
      pickPromo(C.colorOf(mv.piece), promo => { mv = { ...mv, promo: C.colorOf(mv.piece) === 'w' ? promo : promo.toLowerCase() }; opts.onMove && opts.onMove(mv); });
      return;
    }
    opts.onMove && opts.onMove(mv);
  }
  container.onclick = e => { const sq = e.target.closest('[data-sq]'); if (sq) clickSq(+sq.dataset.sq); };
  render();
  return { render, clear() { sel = -1; legal = []; render(); }, setLast(m) { opts.lastMove = m; } };
}

function pickPromo(color, cb) {
  openSheet(`<div class="grab"></div><h2>Promote to</h2><div class="promo">
    ${['Q', 'R', 'B', 'N'].map(p => `<button data-p="${p}" class="pc ${color === 'w' ? 'w' : 'b'}">${GLYPH[p]}</button>`).join('')}</div>`,
    sheet => { sheet.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { closeSheet(); cb(b.dataset.p); }); });
}

/* ---------- modal helpers ---------- */
function openSheet(html, after) {
  modalRoot.innerHTML = `<div class="modal-bg"></div><div class="sheet">${html}</div>`;
  modalRoot.classList.add('show');
  modalRoot.querySelector('.modal-bg').onclick = closeSheet;
  if (after) after(modalRoot.querySelector('.sheet'));
}
function closeSheet() { modalRoot.classList.remove('show'); modalRoot.innerHTML = ''; }

/* ---------- gating ---------- */
function needPro(what) {
  if (isPro()) return false;
  showPaywall(what);
  return true;
}

/* ---------- router ---------- */
const TABS = [
  { id: 'home', em: '♟', label: 'Play' },
  { id: 'learn', em: '📘', label: 'Learn' },
  { id: 'puzzles', em: '🧩', label: 'Puzzles' },
  { id: 'games', em: '🏆', label: 'Masters' },
  { id: 'profile', em: '👤', label: 'Profile' },
];
let current = 'home';
function go(tab, arg) { current = tab; renderTabs(); window.scrollTo(0, 0); VIEWS[tab](arg); }
function renderTabs() {
  tabbar.innerHTML = TABS.map(t => `<button data-tab="${t.id}" class="${current === t.id ? 'on' : ''}"><span class="em">${t.em}</span>${t.label}</button>`).join('');
  tabbar.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
}
function appbar(extra = '') {
  return `<div class="appbar"><div class="logo"><span class="k">♚</span> Kingside</div><div class="sp"></div>
    <span class="pill rating">☆ ${S.rating}</span>
    ${isPro() ? '<span class="pill pro">★ PRO</span>' : '<button class="pill" id="goPro">Go Pro</button>'}
    <button class="iconbtn" id="settingsBtn">⚙</button></div>${extra}`;
}
function wireAppbar() {
  const g = $('#goPro'); if (g) g.onclick = () => showPaywall();
  $('#settingsBtn').onclick = showSettings;
}

/* ============ HOME / PLAY ============ */
const VIEWS = {};
VIEWS.home = () => {
  app.innerHTML = appbar(`
    <div class="hero">
      <h1>Your pocket chess coach</h1>
      <p>Play bots from total beginner to grandmaster, train tactics, and study the greatest games ever played.</p>
      <div class="cta"><button class="btn gold" id="quickPlay">⚡ Quick play</button><button class="btn ghost" id="pickBot">Choose opponent</button></div>
    </div>
    <div class="sect"><h2>Jump in</h2></div>
    <div class="quick">
      <button class="qcard" data-go="learn"><span class="em">📘</span><h3>Learn</h3><p>Openings, tactics & endgames</p></button>
      <button class="qcard" data-go="puzzles"><span class="em">🧩</span><h3>Puzzles</h3><p>Sharpen your tactics</p></button>
      <button class="qcard" data-go="games"><span class="em">🏆</span><h3>Masterclass</h3><p>Replay the legends</p></button>
      <button class="qcard" id="customBot"><span class="em">🎚️</span><h3>Custom Elo</h3><p>Set any strength 100–2850</p></button>
    </div>
    <div class="sect"><h2>Opponents</h2><a id="allBots">All bots</a></div>
    <div class="list" id="botList"></div>
    ${isPro() ? '' : `<div class="sect"><h2>Kingside Pro</h2></div>
      <button class="qcard" id="proCard" style="grid-column:1/-1;background:linear-gradient(110deg,#2a2208,#171c27);border-color:#3a3116">
        <span class="em">👑</span><h3>Unlock everything</h3><p>All bots, all lessons, unlimited puzzles, the full master archive, eval bar & analysis.</p></button>`}
  `);
  const bots = K.BOTS.slice(0, 5);
  $('#botList').innerHTML = bots.map(botCardHTML).join('');
  $('#botList').querySelectorAll('[data-bot]').forEach(b => b.onclick = () => startBotFlow(b.dataset.bot));
  $('#quickPlay').onclick = () => startGame({ elo: Math.max(300, Math.min(2000, S.rating)), name: 'Quick match', emoji: '⚡', color: Math.random() < .5 ? 'w' : 'b' });
  $('#pickBot').onclick = $('#allBots').onclick = showBotPicker;
  $('#customBot').onclick = showCustomElo;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const pc = $('#proCard'); if (pc) pc.onclick = () => showPaywall();
  wireAppbar();
};

function botCardHTML(b) {
  const locked = b.tier === 'pro' && !isPro();
  return `<button class="botcard" data-bot="${b.id}">
    <span class="av">${b.emoji}</span>
    <span class="mid"><span class="nm">${esc(b.name)} ${b.tier === 'pro' ? '<span class="tag-pro">PRO</span>' : ''}</span><span class="bl">${esc(b.style)}</span></span>
    <span class="elo">${b.elo}${locked ? '<br><span class="lock">🔒</span>' : ''}</span></button>`;
}
function showBotPicker() {
  openSheet(`<div class="grab"></div><h2>Choose your opponent</h2><p style="color:var(--muted);margin:0 0 14px">Every bot plays in its own style at its rating.</p>
    <div class="list">${K.BOTS.map(botCardHTML).join('')}</div>
    <div style="margin-top:14px"><button class="btn block" id="customElo2">🎚️ Custom Elo (100–2850)</button></div>`,
    sheet => {
      sheet.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => { closeSheet(); startBotFlow(b.dataset.bot); });
      sheet.querySelector('#customElo2').onclick = () => { closeSheet(); showCustomElo(); };
    });
}
function showCustomElo() {
  let elo = Math.max(100, Math.min(2850, S.rating));
  openSheet(`<div class="grab"></div><h2>Custom strength</h2>
    <div style="text-align:center;margin:10px 0"><div class="slideval" id="ev">${elo}</div><div style="color:var(--muted);font-size:13px" id="evd"></div></div>
    <input type="range" min="100" max="2850" step="50" value="${elo}" id="eloRange">
    <div class="field" style="margin-top:16px"><label>You play</label><div class="colorpick" id="cp">
      <button data-c="w" class="on">♔ White</button><button data-c="b">♚ Black</button><button data-c="r">🎲 Random</button></div></div>
    <button class="btn gold block" id="startCustom" style="margin-top:8px">Start game</button>`,
    sheet => {
      let color = 'w';
      const describe = e => e < 600 ? 'Beginner' : e < 1000 ? 'Casual' : e < 1400 ? 'Club player' : e < 1800 ? 'Strong club' : e < 2200 ? 'Expert' : e < 2500 ? 'Master' : 'Grandmaster';
      const r = sheet.querySelector('#eloRange');
      const upd = () => { elo = +r.value; sheet.querySelector('#ev').textContent = elo; sheet.querySelector('#evd').textContent = describe(elo); };
      r.oninput = upd; upd();
      sheet.querySelectorAll('#cp button').forEach(b => b.onclick = () => { color = b.dataset.c; sheet.querySelectorAll('#cp button').forEach(x => x.classList.toggle('on', x === b)); });
      sheet.querySelector('#startCustom').onclick = () => { closeSheet(); startGame({ elo, name: 'Elo ' + elo, emoji: '🎚️', color: color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color }); };
    });
}
function startBotFlow(id) {
  const b = K.BOTS.find(x => x.id === id);
  if (b.tier === 'pro' && needPro('Play ' + b.name + ' and every bot up to 2600')) return;
  openSheet(`<div class="grab"></div><h2>${b.emoji} ${esc(b.name)} <span style="color:var(--gold2)">· ${b.elo}</span></h2>
    <p style="color:var(--muted)">${esc(b.style)}</p>
    <div class="field"><label>You play</label><div class="colorpick" id="cp">
      <button data-c="w" class="on">♔ White</button><button data-c="b">♚ Black</button><button data-c="r">🎲 Random</button></div></div>
    <button class="btn gold block" id="start">Start game</button>`,
    sheet => {
      let color = 'w';
      sheet.querySelectorAll('#cp button').forEach(x => x.onclick = () => { color = x.dataset.c; sheet.querySelectorAll('#cp button').forEach(y => y.classList.toggle('on', y === x)); });
      sheet.querySelector('#start').onclick = () => { closeSheet(); startGame({ elo: b.elo, name: b.name, emoji: b.emoji, color: color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color }); };
    });
}

/* ---------- live game vs bot ---------- */
let G = null;
function startGame(cfg) {
  G = { st: C.newGame(), cfg, you: cfg.color, history: [], lastMove: null, over: false, board: null, thinking: false };
  renderGame();
  if (G.st.turn !== G.you) setTimeout(botTurn, 350);
}
function renderGame() {
  const topIsYou = false;
  const youName = 'You', oppName = G.cfg.name;
  app.innerHTML = appbar(`
    <div class="gamebar"><button class="iconbtn" id="backHome">←</button>
      <div class="who ${G.thinking ? 'thinking' : ''}"><span class="av">${G.cfg.emoji}</span>
        <div><div class="nm">${esc(oppName)} · ${G.cfg.elo}</div><div class="st" id="oppSt">${G.thinking ? 'Thinking…' : 'Ready'}</div></div></div>
    </div>
    <div style="display:flex;gap:10px">
      ${isPro() ? '<div class="evalbar"><div class="fill" id="evalFill" style="height:50%"></div></div>' : ''}
      <div class="boardwrap" style="flex:1"><div class="board" id="board"></div></div>
    </div>
    <div class="gamebar"><div class="who"><span class="av">🙂</span><div><div class="nm">${youName} · ${S.rating}</div><div class="st">${G.you === 'w' ? 'White' : 'Black'}</div></div></div></div>
    <div class="moves" id="moves"></div>
    <div class="controls">
      <button class="btn" id="cHint"><span class="em">💡</span>Hint</button>
      <button class="btn" id="cBack"><span class="em">↩︎</span>Takeback</button>
      <button class="btn" id="cFlip"><span class="em">⇅</span>Flip</button>
      <button class="btn" id="cNew"><span class="em">↻</span>New</button>
      <button class="btn danger" id="cResign"><span class="em">🏳️</span>Resign</button>
    </div>`);
  G.flip = (G.you === 'b');
  G.board = Board($('#board'), () => G.st, { interactive: true, flip: G.flip, lastMove: G.lastMove, onMove: onYouMove });
  renderMoves();
  updateEval();
  $('#backHome').onclick = () => go('home');
  $('#cFlip').onclick = () => { G.flip = !G.flip; G.board = Board($('#board'), () => G.st, { interactive: true, flip: G.flip, lastMove: G.lastMove, onMove: onYouMove }); };
  $('#cNew').onclick = () => startGame({ ...G.cfg, color: G.you });
  $('#cResign').onclick = () => { if (!G.over) endGame(G.you === 'w' ? '0-1' : '1-0', 'You resigned'); };
  $('#cBack').onclick = takeback;
  $('#cHint').onclick = hint;
  wireAppbar();
}
function applyMove(m) {
  const san = C.moveSAN(G.st, m);
  C.makeMove(G.st, m);
  G.history.push({ m, san });
  G.lastMove = m;
  beep(m.capture ? 'cap' : C.inCheck(G.st, G.st.turn) ? 'check' : 'move');
}
function onYouMove(m) {
  if (G.over || G.st.turn !== G.you) return;
  applyMove(m);
  refreshGame();
  if (checkOver()) return;
  setTimeout(botTurn, 300);
}
function botTurn() {
  if (G.over || G.st.turn === G.you) return;
  G.thinking = true; const stEl = $('#oppSt'); if (stEl) { stEl.textContent = 'Thinking…'; stEl.parentElement.parentElement.classList.add('thinking'); }
  setTimeout(() => {
    const m = Bot.chooseMove(G.st, G.cfg.elo);
    G.thinking = false;
    if (!m) { checkOver(); return; }
    applyMove(m);
    refreshGame();
    checkOver();
  }, 180);
}
function refreshGame() {
  if (G.board) { G.board.setLast(G.lastMove); G.board.render(); }
  renderMoves(); updateEval();
  const stEl = $('#oppSt'); if (stEl) { stEl.textContent = G.thinking ? 'Thinking…' : 'Your move'; stEl.parentElement.parentElement.classList.toggle('thinking', G.thinking); }
}
function renderMoves() {
  const el = $('#moves'); if (!el) return;
  if (!G.history.length) { el.innerHTML = '<span style="color:var(--faint)">No moves yet — make your move.</span>'; return; }
  let html = '';
  for (let i = 0; i < G.history.length; i += 2) {
    html += `<span class="no">${i / 2 + 1}.</span><span class="mv">${esc(G.history[i].san)}</span>`;
    if (G.history[i + 1]) html += `<span class="mv">${esc(G.history[i + 1].san)}</span>`;
  }
  el.innerHTML = html; el.scrollTop = el.scrollHeight;
}
function updateEval() {
  const f = $('#evalFill'); if (!f) return;
  let e = Bot.evaluate(G.st); // side-to-move relative
  if (G.st.turn === 'b') e = -e; // -> white relative
  const pct = Math.max(2, Math.min(98, 50 + (e / 1500) * 50));
  f.style.height = pct + '%';
}
function checkOver() {
  const s = C.status(G.st);
  if (s.over) {
    let res = s.result, reason = s.reason;
    endGame(res, reason[0].toUpperCase() + reason.slice(1));
    return true;
  }
  return false;
}
function endGame(result, reason) {
  G.over = true;
  beep('end');
  const youWon = (result === '1-0' && G.you === 'w') || (result === '0-1' && G.you === 'b');
  const draw = result === '1/2-1/2';
  S.stats.gamesPlayed++;
  if (draw) { S.stats.draws++; } else if (youWon) { S.stats.wins++; } else { S.stats.losses++; }
  // simple rating update
  const exp = 1 / (1 + Math.pow(10, (G.cfg.elo - S.rating) / 400));
  const score = draw ? .5 : youWon ? 1 : 0;
  S.rating = Math.max(100, Math.round(S.rating + 24 * (score - exp)));
  save();
  const title = draw ? 'Draw' : youWon ? 'You won! 🎉' : 'You lost';
  openSheet(`<div class="grab"></div><div style="text-align:center">
    <div style="font-size:44px">${draw ? '🤝' : youWon ? '🏆' : '😕'}</div>
    <h2>${title}</h2><p style="color:var(--muted)">${esc(reason)} · ${result}</p>
    <div class="result-badge" style="margin:10px 0">New rating: ☆ ${S.rating}</div>
    <div class="playerbar" style="margin-top:14px">
      <button class="btn gold" id="rematch">Rematch</button>
      <button class="btn" id="reviewGame">Review</button>
      <button class="btn" id="homeAfter">Home</button></div></div>`,
    sheet => {
      sheet.querySelector('#rematch').onclick = () => { closeSheet(); startGame({ ...G.cfg, color: G.you }); };
      sheet.querySelector('#homeAfter').onclick = () => { closeSheet(); go('home'); };
      sheet.querySelector('#reviewGame').onclick = () => { closeSheet(); };
    });
}
function takeback() {
  if (G.over || G.history.length < 1) return;
  // undo back to your previous turn (pop bot + you)
  const popOne = () => { G.history.pop(); };
  // rebuild state from history
  const n = Math.max(0, G.history.length - (G.st.turn === G.you ? 2 : 1));
  rebuildTo(n);
}
function rebuildTo(n) {
  const hist = G.history.slice(0, n);
  G.st = C.newGame(); G.history = [];
  for (const h of hist) { C.makeMove(G.st, h.m); G.history.push(h); }
  G.lastMove = hist.length ? hist[hist.length - 1].m : null; G.over = false;
  renderGame();
}
function hint() {
  if (G.over || G.st.turn !== G.you) return;
  if (!isPro()) return showPaywall('In-game hints & the evaluation bar');
  const m = Bot.chooseMove(G.st, 2600);
  if (m) toast('Try ' + C.moveSAN(G.st, m));
}

/* ============ LEARN ============ */
VIEWS.learn = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1>Learn</h1><p>Build your foundations step by step.</p></div>
    <div class="seg" id="seg"><button data-s="openings" class="on">Openings</button><button data-s="tactics">Tactics</button><button data-s="endgames">Endgames</button></div>
    <div id="learnBody"></div>`);
  wireAppbar();
  const seg = $('#seg');
  const show = s => { seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === s)); learnBody(s); };
  seg.querySelectorAll('button').forEach(b => b.onclick = () => show(b.dataset.s));
  show('openings');
};
function learnBody(s) {
  const el = $('#learnBody');
  if (s === 'openings') {
    el.innerHTML = `<div class="list">${K.OPENINGS.map(o => rowCard(o.name, `${o.eco} · ${o.line.length} moves`, o.idea, o.tier, 'op:' + o.id)).join('')}</div>`;
  } else if (s === 'tactics') {
    el.innerHTML = `<div class="list">${K.MOTIFS.map(m => rowCard(m.name, 'Tactical motif', m.text.slice(0, 90) + '…', m.tier, 'mo:' + m.id)).join('')}</div>`;
  } else {
    el.innerHTML = `<div class="list">${K.ENDGAMES.map(e => rowCard(e.name, e.goal, e.idea.slice(0, 90) + '…', e.tier, 'eg:' + e.id)).join('')}</div>`;
  }
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openLearn(b.dataset.open));
}
function rowCard(title, sub, body, tier, open) {
  const locked = tier === 'pro' && !isPro();
  return `<button class="rowcard" data-open="${open}">
    <div class="top"><h3>${esc(title)} ${tier === 'pro' ? '<span class="tag-pro">PRO</span>' : ''}</h3><span class="chip">${esc(sub)}</span></div>
    <p class="sub">${esc(body)}</p>${locked ? '<div class="chiprow"><span class="chip">🔒 Unlock with Pro</span></div>' : ''}</button>`;
}
function openLearn(key) {
  const [t, id] = key.split(':');
  if (t === 'op') { const o = K.OPENINGS.find(x => x.id === id); if (o.tier === 'pro' && needPro('All opening courses')) return; linePlayer({ title: o.name, sub: o.eco, intro: o.idea, line: o.line, comments: o.comments, kind: 'lesson:' + o.id }); }
  if (t === 'mo') { const m = K.MOTIFS.find(x => x.id === id); if (m.tier === 'pro' && needPro('All tactics lessons')) return; openSheet(`<div class="grab"></div><h2>${esc(m.name)}</h2><p style="line-height:1.7">${esc(m.text)}</p><button class="btn gold block" id="toP" style="margin-top:10px">Practise in Puzzles</button>`, sh => sh.querySelector('#toP').onclick = () => { closeSheet(); go('puzzles'); }); }
  if (t === 'eg') { const e = K.ENDGAMES.find(x => x.id === id); if (e.tier === 'pro' && needPro('All endgame trainers')) return; startEndgame(e); }
}

/* line player: steps through a sequence of SAN moves with annotations */
function linePlayer(cfg) {
  let ptr = 0; // number of moves played
  const states = [C.newGame()];
  const lastMoves = [null];
  for (const san of cfg.line) {
    const prev = C.clone(states[states.length - 1]);
    const m = C.moveFromSAN(prev, san);
    C.makeMove(prev, m); states.push(prev); lastMoves.push(m);
  }
  function view() {
    app.innerHTML = appbar(`<div class="gamebar"><button class="iconbtn" id="back">←</button><div class="who"><div><div class="nm">${esc(cfg.title)}</div><div class="st">${esc(cfg.sub || '')}</div></div></div></div>
      <div class="boardwrap"><div class="board" id="board"></div></div>
      <div class="annot" id="annot"></div>
      <div class="playerbar">
        <button class="btn" id="first">⏮</button><button class="btn" id="prev">◀ Back</button>
        <button class="btn gold" id="next">Next ▶</button><button class="btn" id="last">⏭</button></div>`);
    wireAppbar();
    draw();
    $('#back').onclick = () => go(current === 'games' ? 'games' : 'learn');
    $('#next').onclick = () => { if (ptr < cfg.line.length) { ptr++; draw(); } };
    $('#prev').onclick = () => { if (ptr > 0) { ptr--; draw(); } };
    $('#first').onclick = () => { ptr = 0; draw(); };
    $('#last').onclick = () => { ptr = cfg.line.length; draw(); };
  }
  function draw() {
    Board($('#board'), () => states[ptr], { interactive: false, lastMove: lastMoves[ptr] });
    const an = $('#annot');
    let txt = cfg.comments && cfg.comments[ptr - 1];
    if (ptr === 0) txt = cfg.intro;
    const moveNo = ptr === 0 ? 'Start' : `${Math.ceil(ptr / 2)}${ptr % 2 ? '.' : '…'} ${cfg.line[ptr - 1]}`;
    const fallback = ptr === cfg.line.length ? 'End of the line. Replay it until the ideas stick, then try it in a game.'
      : ptr === 0 ? '' : `${cfg.line[ptr - 1]} played. Tap Next to continue.`;
    an.innerHTML = `<div class="meta">${ptr === 0 ? 'Overview' : 'Move ' + moveNo} · ${ptr}/${cfg.line.length}</div><div>${esc(txt || fallback)}</div>`;
    if (ptr === cfg.line.length && cfg.kind && cfg.kind.startsWith('lesson:')) {
      const lid = cfg.kind.split(':')[1];
      if (!S.stats.lessonsDone.includes(lid)) { S.stats.lessonsDone.push(lid); save(); }
    }
  }
  view();
}
function startEndgame(e) {
  const you = C.fromFEN(e.fen).turn;
  G = { st: C.fromFEN(e.fen), cfg: { elo: 1700, name: e.name, emoji: '🎯' }, you, history: [], lastMove: null, over: false, board: null, thinking: false };
  renderGame();
  toast(e.goal);
}

/* ============ PUZZLES ============ */
let PZ = null;
VIEWS.puzzles = () => {
  const pool = K.PUZZLES.filter(p => p.tier === 'free' || isPro());
  app.innerHTML = appbar(`<div class="screen-head"><h1>Puzzles</h1><p>Find the best move. Streak: ${S.stats.puzzleStreak} · Best: ${S.stats.bestPuzzle} · Solved: ${S.stats.puzzlesSolved}</p></div>
    <div id="pzBody"></div>
    ${isPro() ? '' : `<div class="note" style="margin-top:14px">Free gives you ${K.PUZZLES.filter(p => p.tier === 'free').length} puzzles. <b>Pro</b> unlocks the full set and new daily puzzles. <button class="btn sm gold" id="pzPro" style="margin-top:8px">Go Pro</button></div>`}`);
  wireAppbar();
  const pp = $('#pzPro'); if (pp) pp.onclick = () => showPaywall('Unlimited puzzles');
  loadPuzzle(pool[Math.floor(Math.random() * pool.length)]);
};
function loadPuzzle(p) {
  PZ = { p, st: C.fromFEN(p.fen), step: 0, solved: false, lastMove: null, board: null, youTurn: C.fromFEN(p.fen).turn };
  drawPuzzle();
}
function drawPuzzle() {
  const p = PZ.p;
  $('#pzBody').innerHTML = `
    <div class="gamebar"><div class="who"><span class="av">🧩</span><div><div class="nm">${PZ.st.turn === 'w' ? 'White' : 'Black'} to move</div><div class="st">Rating ~${p.rating} · ${esc(p.theme)}</div></div></div></div>
    <div class="boardwrap"><div class="board" id="board"></div></div>
    <div class="annot" id="pstat"><div class="meta">Puzzle</div><div>Find the best move for ${PZ.st.turn === 'w' ? 'White' : 'Black'}.</div></div>
    <div class="playerbar"><button class="btn" id="pHint">💡 Hint</button><button class="btn" id="pSkip">Skip ▶</button></div>`;
  PZ.board = Board($('#board'), () => PZ.st, { interactive: true, flip: PZ.youTurn === 'b', lastMove: PZ.lastMove, onMove: onPuzzleMove });
  $('#pHint').onclick = () => { setStat('Hint', p.hint || 'Look for checks, captures and threats.'); };
  $('#pSkip').onclick = () => { const pool = K.PUZZLES.filter(x => x.tier === 'free' || isPro()); loadPuzzle(pool[Math.floor(Math.random() * pool.length)]); };
}
function setStat(meta, body, cls) { const el = $('#pstat'); if (el) el.innerHTML = `<div class="meta">${esc(meta)}</div><div style="${cls || ''}">${esc(body)}</div>`; }
function onPuzzleMove(m) {
  if (PZ.solved) return;
  const want = C.moveFromSAN(PZ.st, PZ.p.solution[PZ.step]);
  if (!want || m.from !== want.from || m.to !== want.to || (want.promo && m.promo && want.promo.toUpperCase() !== m.promo.toUpperCase())) {
    beep('cap'); setStat('Not quite', 'That\'s not the key move — try again.', 'color:var(--red)');
    PZ.board.clear();
    return;
  }
  // correct
  C.makeMove(PZ.st, want); PZ.lastMove = want; PZ.step++;
  beep('move'); PZ.board.setLast(want); PZ.board.render();
  if (PZ.step >= PZ.p.solution.length) return puzzleSolved();
  // play opponent reply (next solution move is opponent's)
  setTimeout(() => {
    const opp = C.moveFromSAN(PZ.st, PZ.p.solution[PZ.step]);
    if (opp) { C.makeMove(PZ.st, opp); PZ.lastMove = opp; PZ.step++; beep('move'); PZ.board.setLast(opp); PZ.board.render(); }
    if (PZ.step >= PZ.p.solution.length) puzzleSolved();
    else setStat('Good!', 'Keep going — find the next move.', 'color:var(--green)');
  }, 350);
}
function puzzleSolved() {
  PZ.solved = true;
  S.stats.puzzlesSolved++; S.stats.puzzleStreak++; S.stats.bestPuzzle = Math.max(S.stats.bestPuzzle, S.stats.puzzleStreak); save();
  beep('check'); setStat('Solved! ✓', 'Well done.', 'color:var(--green);font-weight:700');
  $('#pSkip').textContent = 'Next puzzle ▶'; $('#pSkip').classList.add('gold');
}

/* ============ MASTERS (GM games) ============ */
VIEWS.games = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1>Masterclass</h1><p>Replay the greatest games ever played, move by move, with coaching notes.</p></div>
    <div class="list">${K.GAMES.map(g => `<button class="rowcard" data-g="${g.id}">
      <div class="top"><h3>${esc(g.white)} vs ${esc(g.black)} ${g.tier === 'pro' ? '<span class="tag-pro">PRO</span>' : ''}</h3><span class="chip">${g.year}</span></div>
      <p class="sub">${esc(g.summary)}</p>
      <div class="chiprow"><span class="chip">${esc(g.event)}</span><span class="chip">${g.result}</span><span class="chip">${g.line.length} moves</span>${g.tier === 'pro' && !isPro() ? '<span class="chip">🔒 Pro</span>' : ''}</div></button>`).join('')}</div>`);
  wireAppbar();
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
    const g = K.GAMES.find(x => x.id === b.dataset.g);
    if (g.tier === 'pro' && needPro('The full master game archive')) return;
    linePlayer({ title: `${g.white} – ${g.black}`, sub: `${g.event} ${g.year}`, intro: g.summary, line: g.line, comments: g.comments, kind: 'game:' + g.id });
  });
};

/* ============ PROFILE ============ */
VIEWS.profile = () => {
  const st = S.stats;
  const total = st.gamesPlayed || 1;
  app.innerHTML = appbar(`<div class="screen-head"><h1>Profile</h1><p>Your progress on Kingside.</p></div>
    <div class="botcard" style="margin-bottom:14px"><span class="av">🙂</span><span class="mid"><span class="nm">You ${isPro() ? '<span class="tag-pro">PRO</span>' : ''}</span><span class="bl">Rating ☆ ${S.rating}</span></span></div>
    <div class="statgrid">
      <div class="stat"><div class="v">${st.gamesPlayed}</div><div class="l">Games</div></div>
      <div class="stat"><div class="v">${st.wins}</div><div class="l">Wins</div></div>
      <div class="stat"><div class="v">${Math.round(st.wins / total * 100)}%</div><div class="l">Win rate</div></div>
      <div class="stat"><div class="v">${st.puzzlesSolved}</div><div class="l">Puzzles</div></div>
      <div class="stat"><div class="v">${st.bestPuzzle}</div><div class="l">Best streak</div></div>
      <div class="stat"><div class="v">${st.lessonsDone.length}</div><div class="l">Lessons</div></div>
    </div>
    <div class="sect"><h2>Record</h2></div>
    <div class="note">Wins ${st.wins} · Losses ${st.losses} · Draws ${st.draws}</div>
    ${isPro() ? '<div class="note" style="margin-top:12px">✅ Kingside Pro is active — you have every feature unlocked.</div>'
      : '<button class="btn gold block" id="profPro" style="margin-top:14px">👑 Upgrade to Pro</button>'}
    <button class="btn block" id="installBtn" style="margin-top:10px">📲 Install as an app</button>
    <button class="btn block ghost" id="openSettings" style="margin-top:10px">⚙ Settings</button>
    <button class="btn block danger ghost" id="resetBtn" style="margin-top:10px">Reset my progress</button>`);
  wireAppbar();
  const pp = $('#profPro'); if (pp) pp.onclick = () => showPaywall();
  $('#openSettings').onclick = showSettings;
  $('#installBtn').onclick = showInstall;
  $('#resetBtn').onclick = () => { if (confirm('Reset all progress and settings?')) { S = structuredClone(DEFAULT); save(); toast('Reset'); go('home'); } };
};

/* ============ PAYWALL ============ */
function showPaywall(highlight) {
  const feats = [
    ['♟', 'Every bot, every Elo', 'Play all ten named bots up to 2600, plus any custom strength from 100 to 2850.'],
    ['📘', 'All courses', 'The complete opening repertoire, every tactics motif and the endgame trainers.'],
    ['🧩', 'Unlimited puzzles', 'The full puzzle set with fresh daily tactics and streak tracking.'],
    ['🏆', 'Full master archive', 'Study every annotated grandmaster classic, move by move.'],
    ['📊', 'Analysis tools', 'The live evaluation bar and in-game hints from a 2600-rated engine.'],
  ];
  const canBuy = S.settings.stripeButtonId && S.settings.stripeKey;
  openSheet(`<div class="grab"></div>
    <div class="prohead"><div class="crown">👑</div><h2>Kingside Pro</h2><p>${highlight ? esc(highlight) : 'Unlock the full experience'}</p></div>
    <div>${feats.map(f => `<div class="feat"><span class="ic">${f[0]}</span><div><b>${f[1]}</b><span>${f[2]}</span></div></div>`).join('')}</div>
    <div class="price"><span class="amt">${esc(S.settings.priceLabel.split('/')[0].trim())}</span> <span class="per">/ ${esc((S.settings.priceLabel.split('/')[1] || 'month').trim())}</span></div>
    <div id="buyArea"></div>
    <button class="btn block ghost" id="haveCode" style="margin-top:10px">I have an unlock code</button>
    <p style="color:var(--faint);font-size:12px;text-align:center;margin-top:10px">Payments are processed securely by Stripe. Cancel anytime.</p>`,
    sheet => {
      const area = sheet.querySelector('#buyArea');
      if (canBuy) mountStripe(area);
      else area.innerHTML = `<div class="note">Checkout isn't configured yet. The owner can add a Stripe Buy Button or Payment Link in <b>Settings → Pro & payments</b>. <button class="btn sm block gold" id="ownerUnlock" style="margin-top:10px">Owner: unlock now</button></div>`;
      const ou = sheet.querySelector('#ownerUnlock'); if (ou) ou.onclick = () => askCode();
      sheet.querySelector('#haveCode').onclick = askCode;
    });
}
function mountStripe(area) {
  area.innerHTML = '';
  if (S.settings.stripeLink) {
    area.innerHTML = `<a class="btn block gold" href="${esc(S.settings.stripeLink)}" target="_blank" rel="noopener">Subscribe with Stripe →</a>
      <button class="btn block ghost" id="afterPay" style="margin-top:8px">I've paid — enter my code</button>`;
    area.querySelector('#afterPay').onclick = askCode;
    return;
  }
  if (!document.getElementById('stripeBuyScript')) {
    const sc = document.createElement('script'); sc.id = 'stripeBuyScript'; sc.async = true; sc.src = 'https://js.stripe.com/v3/buy-button.js';
    document.head.appendChild(sc);
  }
  area.innerHTML = `<stripe-buy-button buy-button-id="${esc(S.settings.stripeButtonId)}" publishable-key="${esc(S.settings.stripeKey)}"></stripe-buy-button>`;
}
function askCode() {
  openSheet(`<div class="grab"></div><h2>Unlock Pro</h2><p style="color:var(--muted)">Enter the code from your Stripe receipt, or the owner master code.</p>
    <div class="field"><input type="text" id="codeInput" placeholder="Unlock code" autocapitalize="characters"></div>
    <button class="btn gold block" id="applyCode">Unlock</button>`,
    sheet => {
      sheet.querySelector('#applyCode').onclick = () => {
        const v = sheet.querySelector('#codeInput').value.trim().toUpperCase();
        if (v === OWNER_CODE || (S.settings.unlockCode && v === String(S.settings.unlockCode).toUpperCase())) {
          S.pro = true; save(); closeSheet(); toast('Kingside Pro unlocked 🎉'); go(current);
        } else toast('That code was not recognised');
      };
    });
}

/* ============ SETTINGS ============ */
function showSettings() {
  openSheet(`<div class="grab"></div><h2>Settings</h2>
    <div class="field"><label>Board theme</label>
      <div class="colorpick" id="boardTheme">
        ${[['wood', 'Wood'], ['green', 'Green'], ['blue', 'Blue'], ['slate', 'Slate']].map(([v, l]) => `<button data-b="${v}" class="${S.settings.board === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="field"><label><input type="checkbox" id="soundTog" ${S.settings.sound ? 'checked' : ''}> Sound effects</label></div>
    <div class="field"><label><input type="checkbox" id="coordTog" ${S.settings.coords ? 'checked' : ''}> Show coordinates</label></div>
    <div class="sect"><h2>Pro &amp; payments</h2></div>
    <p style="color:var(--muted);font-size:13px;margin-top:0">Owner only. Connect Stripe so players can subscribe to Pro. Create a <b>Buy Button</b> or <b>Payment Link</b> in your Stripe dashboard and paste the details here — nothing is stored on any server but your own device.</p>
    <div class="field"><label>Stripe publishable key</label><input type="text" id="skKey" placeholder="pk_live_…" value="${esc(S.settings.stripeKey)}"></div>
    <div class="field"><label>Stripe Buy Button ID</label><input type="text" id="skBtn" placeholder="buy_btn_…" value="${esc(S.settings.stripeButtonId)}"></div>
    <div class="field"><label>…or a Payment Link URL</label><input type="text" id="skLink" placeholder="https://buy.stripe.com/…" value="${esc(S.settings.stripeLink)}"></div>
    <div class="field"><label>Price label (display only)</label><input type="text" id="skPrice" value="${esc(S.settings.priceLabel)}"></div>
    <div class="field"><label>Customer unlock code (give to paying users)</label><input type="text" id="skCode" placeholder="e.g. THANKYOU2026" value="${esc(S.settings.unlockCode || '')}"></div>
    <button class="btn gold block" id="saveSettings">Save</button>
    <button class="btn block ghost" id="aboutBtn" style="margin-top:10px">About Kingside</button>`,
    sheet => {
      sheet.querySelectorAll('#boardTheme button').forEach(b => b.onclick = () => { S.settings.board = b.dataset.b; applyBoardTheme(); sheet.querySelectorAll('#boardTheme button').forEach(x => x.classList.toggle('on', x === b)); save(); });
      sheet.querySelector('#soundTog').onchange = e => { S.settings.sound = e.target.checked; save(); };
      sheet.querySelector('#coordTog').onchange = e => { S.settings.coords = e.target.checked; save(); if (G && G.board) G.board.render(); };
      sheet.querySelector('#saveSettings').onclick = () => {
        S.settings.stripeKey = sheet.querySelector('#skKey').value.trim();
        S.settings.stripeButtonId = sheet.querySelector('#skBtn').value.trim();
        S.settings.stripeLink = sheet.querySelector('#skLink').value.trim();
        S.settings.priceLabel = sheet.querySelector('#skPrice').value.trim() || '£6.99 / month';
        S.settings.unlockCode = sheet.querySelector('#skCode').value.trim();
        save(); closeSheet(); toast('Settings saved');
      };
      sheet.querySelector('#aboutBtn').onclick = showAbout;
    });
}
function showAbout() {
  openSheet(`<div class="grab"></div><h2>About Kingside</h2>
    <p style="line-height:1.7">Kingside is a chess coaching app: play bots at any strength, solve puzzles, study openings and endgames, and replay the greatest games in history with notes.</p>
    <p style="line-height:1.7;color:var(--muted)">The board, rules and opponents run entirely on your device — no account, no servers, works offline. Famous games are historical fact, annotated here for study; Kingside is independent and not affiliated with any player, coach or other chess product.</p>
    <p style="color:var(--faint);font-size:13px">Chess engine, bots and content built for Kingside.</p>`);
}
function showInstall() {
  openSheet(`<div class="grab"></div><h2>Install Kingside</h2>
    <p style="line-height:1.7"><b>On iPhone / iPad:</b> open this page in <b>Safari</b>, tap the <b>Share</b> button, then <b>Add to Home Screen</b>. Kingside opens full-screen like a native app and works offline.</p>
    <p style="line-height:1.7"><b>On Android / desktop Chrome:</b> use the browser menu → <b>Install app</b> / <b>Add to Home screen</b>.</p>
    <div class="note">Want a real App Store build (<code>.ipa</code>)? The same code can be wrapped with Capacitor and built in Xcode on a Mac — see <code>BUILD-IPA.md</code> in the project. That step needs an Apple Developer account for signing.</div>`);
}

function applyBoardTheme() { document.documentElement.dataset.board = S.settings.board === 'wood' ? '' : S.settings.board; }

/* ---------- boot ---------- */
applyBoardTheme();
renderTabs();
go('home');

/* service worker for offline/installable */
if ('serviceWorker' in navigator) { window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {})); }
})();
