/* NEXUS — Play Chess: vs AI (styles/levels), time controls, local 2-player, Chess960, PGN. */
(function () {
'use strict';
const NX = window.NX, S = window.Store, C = window.Chess, SF = window.SF, IC = window.IC;

const BOTS = [
  { id: 'pip',    name: 'Pip',       elo: 450,  style: 'balanced',   country: '🐣', color: '#7fc08a', blurb: 'A friendly beginner still learning the ropes.' },
  { id: 'nova',   name: 'Nova',      elo: 800,  style: 'balanced',   country: '🌱', color: '#6aa84a', blurb: 'Plays sensibly but overlooks tactics.' },
  { id: 'ember',  name: 'Ember',     elo: 1100, style: 'aggressive', country: '🔥', color: '#e07a4a', blurb: 'Loves attacks and sacrifices — sometimes unsound.' },
  { id: 'sage',   name: 'Sage',      elo: 1350, style: 'positional', country: '🦉', color: '#5a7fb5', blurb: 'Quiet, strategic, squeezes small advantages.' },
  { id: 'vex',    name: 'Vex',       elo: 1600, style: 'tactical',   country: '⚡', color: '#c0a04a', blurb: 'Sharp calculator who punishes mistakes.' },
  { id: 'iris',   name: 'Iris',      elo: 1850, style: 'balanced',   country: '💠', color: '#4a9a8a', blurb: 'A well-rounded, strong club player.' },
  { id: 'onyx',   name: 'Onyx',      elo: 2100, style: 'defensive',  country: '🛡️', color: '#8a94a7', blurb: 'Rock-solid, hard to break down.' },
  { id: 'titan',  name: 'Titan',     elo: 2350, style: 'aggressive', country: '⚔️', color: '#b5503a', blurb: 'Relentless attacking master.' },
  { id: 'oracle', name: 'Oracle',    elo: 2600, style: 'positional', country: '🔮', color: '#8a6fb5', blurb: 'Near-grandmaster understanding.' },
  { id: 'nexus',  name: 'Nexus Max', elo: 2850, style: 'tactical',   country: '👑', color: '#d9b25f', blurb: 'Maximum strength. Few survive.' },
];

const TIME_CONTROLS = [
  { base: 1, inc: 0, label: '1+0', cat: 'Bullet' }, { base: 2, inc: 1, label: '2+1', cat: 'Bullet' },
  { base: 3, inc: 0, label: '3+0', cat: 'Blitz' }, { base: 3, inc: 2, label: '3+2', cat: 'Blitz' }, { base: 5, inc: 0, label: '5+0', cat: 'Blitz' },
  { base: 10, inc: 0, label: '10+0', cat: 'Rapid' }, { base: 15, inc: 10, label: '15+10', cat: 'Rapid' },
  { base: 30, inc: 0, label: '30+0', cat: 'Classical' }, { base: 0, inc: 0, label: 'Unlimited', cat: 'Casual' },
];

let setup = { botId: 'iris', customElo: null, color: 'w', tc: TIME_CONTROLS[3], mode: 'ai', chess960: false };
let G = null; // active game controller

/* ---------- Chess960 start position ---------- */
function frc960() {
  const back = new Array(8).fill('');
  const place = (p, n) => { let c = 0; for (let i = 0; i < 8; i++) if (!back[i]) { if (c === n) { back[i] = p; return; } c++; } };
  const r = x => Math.floor(Math.random() * x);
  back[r(4) * 2 + 1] = 'B'; back[r(4) * 2] = 'B';                 // bishops opposite colours
  place('Q', r(6));
  const nn = r(10); const pairs = [[0,1],[0,2],[0,3],[0,4],[1,2],[1,3],[1,4],[2,3],[2,4],[3,4]];
  let left = []; for (let i = 0; i < 8; i++) if (!back[i]) left.push(i);
  // place knights
  const [a, bb] = pairs[nn]; const empties = left.slice();
  back[empties[a]] = 'N'; back[empties[bb]] = 'N';
  // remaining: R K R (king between rooks)
  const rem = []; for (let i = 0; i < 8; i++) if (!back[i]) rem.push(i);
  back[rem[0]] = 'R'; back[rem[1]] = 'K'; back[rem[2]] = 'R';
  const w = back.join(''); const b = w.toLowerCase();
  return `${b}/pppppppp/8/8/8/8/PPPPPPPP/${w} w KQkq - 0 1`;
}

/* ============================================================ setup screen */
NX.view('play', (host, param, opts) => {
  if (G) { G.destroy(); G = null; }
  opts = opts || {};
  renderSetup(host, opts);
});

function renderSetup(host, opts) {
  const botCards = BOTS.map(b => `<div class="gcard bot ${b.id === setup.botId ? 'sel' : ''}" data-bot="${b.id}" style="${b.id === setup.botId ? 'border-color:var(--gold)' : ''}">
      <div class="row ac" style="gap:12px">
        <div class="por" style="width:46px;height:46px;border-radius:12px;display:grid;place-items:center;font-size:22px;background:linear-gradient(145deg,${b.color},${NX.shade(b.color, -40)})">${b.country}</div>
        <div style="flex:1"><div class="row ac jb"><b>${b.name}</b><span class="tag eco">${b.elo}</span></div>
        <div class="faint" style="font-size:11.5px">${NX.cap(b.style)}</div></div>
      </div><p style="margin-top:9px;font-size:12px">${b.blurb}</p></div>`).join('');

  const tcChips = TIME_CONTROLS.map(t => `<button class="chip tcc ${t.label === setup.tc.label ? 'on' : ''}" data-tc="${t.label}">${IC(t.cat === 'Bullet' ? 'bolt' : t.cat === 'Blitz' ? 'fire' : t.cat === 'Rapid' ? 'clock' : t.cat === 'Classical' ? 'book' : 'star')} ${t.label}</button>`).join('');

  host.appendChild(NX.h(`<div class="stagger">
    ${NX.pageHeader('Play Chess', opts.train ? 'AI Training' : 'New Game', 'Choose an opponent and time control, or set up a game with a friend.')}
    <div class="seg gold" id="modeSeg" style="margin-bottom:18px">
      <button data-mode="ai" class="${setup.mode === 'ai' ? 'on' : ''}">${IC('brain')} vs Computer</button>
      <button data-mode="local" class="${setup.mode === 'local' ? 'on' : ''}">${IC('users')} Two Players</button>
    </div>
    <div id="aiPanel" style="${setup.mode === 'local' ? 'display:none' : ''}">
      <div class="card" style="margin-bottom:16px"><div class="card-h">${IC('swords')}<h3>Opponent</h3></div>
        <div class="grid g3 botgrid">${botCards}</div>
        <div class="set-row" style="margin-top:10px"><div class="txt"><b>Custom strength</b><small>Override with an exact Elo (400–2850)</small></div><div class="sp"></div>
          <input type="range" class="range" id="eloRange" min="400" max="2850" step="50" value="${setup.customElo || BOTS.find(b => b.id === setup.botId).elo}" style="max-width:220px">
          <b class="serif" id="eloVal" style="min-width:52px;text-align:right">${setup.customElo || BOTS.find(b => b.id === setup.botId).elo}</b></div>
      </div>
    </div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="card-h">${IC('clock')}<h3>Time control</h3></div>
        <div class="row wrap" style="gap:8px">${tcChips}</div></div>
      <div class="card"><div class="card-h">${IC('flip')}<h3>Options</h3></div>
        <div class="set-row" style="${setup.mode === 'local' ? 'display:none' : ''}" id="colorRow"><div class="txt"><b>Your colour</b></div><div class="sp"></div>
          <div class="seg" id="colorSeg"><button data-col="w" class="${setup.color === 'w' ? 'on' : ''}">White</button><button data-col="b" class="${setup.color === 'b' ? 'on' : ''}">Black</button><button data-col="r" class="${setup.color === 'r' ? 'on' : ''}">Random</button></div></div>
        <div class="set-row"><div class="txt"><b>Chess960</b><small>Fischer Random starting position</small></div><div class="sp"></div>
          <div class="switch ${setup.chess960 ? 'on' : ''}" id="frcSwitch"></div></div>
      </div>
    </div>
    <button class="btn primary lg block" id="startGame">${IC('play')} Start Game</button>
    ${!SF.available ? `<div class="note warn" style="margin-top:14px">${IC('info')}<div>Stockfish couldn’t load in this browser, so the computer uses the built-in fallback engine. Everything still works.</div></div>` : ''}
  </div>`));

  NX.on(host, 'click', '.bot', (e, t) => { setup.botId = t.dataset.bot; setup.customElo = null; renderSetup(clear(host), opts); });
  NX.on(host, 'click', '#modeSeg button', (e, t) => { setup.mode = t.dataset.mode; renderSetup(clear(host), opts); });
  NX.on(host, 'click', '.tcc', (e, t) => { setup.tc = TIME_CONTROLS.find(x => x.label === t.dataset.tc); renderSetup(clear(host), opts); });
  NX.on(host, 'click', '#colorSeg button', (e, t) => { setup.color = t.dataset.col; renderSetup(clear(host), opts); });
  const frc = host.querySelector('#frcSwitch'); frc && (frc.onclick = () => { setup.chess960 = !setup.chess960; renderSetup(clear(host), opts); });
  const er = host.querySelector('#eloRange');
  if (er) er.oninput = () => { setup.customElo = +er.value; host.querySelector('#eloVal').textContent = er.value; };
  host.querySelector('#startGame').onclick = () => startGame(host);
}
function clear(host) { host.innerHTML = ''; return host; }

/* ============================================================ game */
function startGame(host) {
  const bot = BOTS.find(b => b.id === setup.botId);
  const elo = setup.mode === 'ai' ? (setup.customElo || bot.elo) : null;
  let youColor = setup.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color;
  if (setup.mode === 'local') youColor = 'w';
  const startFen = setup.chess960 ? frc960() : C.START_FEN;
  host.innerHTML = '';
  G = new Game({ host, mode: setup.mode, elo, bot, youColor, tc: setup.tc, startFen });
  G.render();
}

function Game(cfg) {
  const self = this;
  this.cfg = cfg;
  this.st = C.fromFEN(cfg.startFen);
  this.history = [];           // {san, m, fen(after)}
  this.cursor = 0;             // ply shown (for navigation during live = history.length)
  this.live = true;
  this.lastMove = null;
  this.flip = cfg.youColor === 'b';
  this.result = null;
  this.clocks = { w: cfg.tc.base * 60000, b: cfg.tc.base * 60000 };
  this.timed = cfg.tc.base > 0;
  this.ticking = null;
  this.openingName = '';
  this.evalCp = 0;

  this.render = function () {
    const host = cfg.host; host.innerHTML = '';
    const canEval = S.can('pro');
    host.appendChild(NX.h(`<div class="fade">
      <div class="row ac" style="margin-bottom:14px;gap:10px">
        <button class="btn sm ghost" id="gExit">${IC('back')} Leave</button>
        <div class="sp"></div>
        <span class="chip" id="gOpening" style="${this.openingName ? '' : 'display:none'}">${IC('compass')} <span>${NX.esc(this.openingName)}</span></span>
        ${cfg.chess960 || cfg.startFen !== C.START_FEN ? '<span class="chip">Chess960</span>' : ''}
      </div>
      <div class="game-lay">
        <div>
          <div class="player-strip" id="stripTop"></div>
          <div class="board-wrap"><div id="board"></div></div>
          <div class="player-strip me" id="stripBot"></div>
        </div>
        <div class="side-panel">
          ${canEval ? `<div class="card"><div class="card-h">${IC('gauge')}<h3>Evaluation</h3><span class="eval-num" id="evalNum" style="margin:0 0 0 auto">0.0</span></div>
            <div class="evalbar"><div class="w" id="evalFill" style="width:50%"></div></div></div>` : ''}
          <div class="card" style="flex:1"><div class="card-h">${IC('list')}<h3>Moves</h3></div>
            <div class="moves" id="moveList"></div></div>
          <div class="ctrl-row">
            ${S.can('pro') ? `<button class="btn sm" id="cHint">${IC('bulb')} Hint</button>` : ''}
            <button class="btn sm" id="cTake">${IC('undo')} Takeback</button>
            <button class="btn sm" id="cFlip">${IC('flip')} Flip</button>
          </div>
          <div class="ctrl-row">
            <button class="btn sm" id="cDraw">${IC('flag')} Draw</button>
            <button class="btn sm danger" id="cResign">${IC('flag')} Resign</button>
          </div>
        </div>
      </div>
    </div>`));
    const wrap = host.querySelector('.board-wrap'); NX.applyBoardTheme(wrap);
    this.boardEl = host.querySelector('#board');
    this.board = window.makeBoard(this.boardEl, () => this.st, {
      flip: this.flip, interactive: true, anim: S.settings.anim, lastMove: this.lastMove,
      onMove: (m) => this.onHumanMove(m),
      onPromote: (col, cb) => this.promoteDialog(col, cb),
    });
    host.querySelector('#gExit').onclick = () => this.confirmLeave();
    host.querySelector('#cFlip').onclick = () => { this.flip = !this.flip; this.board.setFlip(this.flip); this.renderStrips(); };
    host.querySelector('#cTake') && (host.querySelector('#cTake').onclick = () => this.takeback());
    host.querySelector('#cResign') && (host.querySelector('#cResign').onclick = () => this.resign());
    host.querySelector('#cDraw') && (host.querySelector('#cDraw').onclick = () => this.offerDraw());
    host.querySelector('#cHint') && (host.querySelector('#cHint').onclick = () => this.hint());
    NX.on(host.querySelector('#moveList'), 'click', '.mv', (e, t) => this.gotoPly(+t.dataset.ply));
    this.renderAll();
    this.maybeEngineMove();
    if (this.timed) this.startClock();
  };

  this.renderAll = function () { this.board.setLast(this.lastMove); this.board.render(); this.renderStrips(); this.renderMoves(); this.updateEval(); };

  this.renderStrips = function () {
    const top = cfg.host.querySelector('#stripTop'), bot = cfg.host.querySelector('#stripBot');
    const oppColor = cfg.youColor === 'w' ? 'b' : 'w';
    const topColor = this.flip ? cfg.youColor : oppColor;
    const botColor = this.flip ? oppColor : cfg.youColor;
    top.innerHTML = this.stripHTML(topColor); bot.innerHTML = this.stripHTML(botColor);
  };
  this.stripHTML = function (color) {
    let name, elo, av;
    if (cfg.mode === 'local') { name = color === 'w' ? 'White' : 'Black'; elo = ''; av = NX.avatarHTML(38, name, color === 'w' ? '#c9d1e0' : '#3a3f49'); }
    else if (color === cfg.youColor) { name = S.state.profile.username; elo = S.primaryRating(); av = NX.avatarHTML(38, name, S.state.profile.avatarColor); }
    else { name = cfg.bot.name; elo = cfg.elo; av = `<div class="av" style="width:38px;height:38px;background:linear-gradient(145deg,${cfg.bot.color},${NX.shade(cfg.bot.color, -40)});font-size:18px">${cfg.bot.country}</div>`; }
    const captured = this.capturedHTML(color);
    const clockHTML = this.timed ? `<div class="clock ${this.st.turn === color && this.live ? 'run' : ''} ${this.clocks[color] < 20000 ? 'low' : ''}" data-clk="${color}">${NX.fmtClock(this.clocks[color])}</div>`
      : `<div class="clock" style="opacity:.4">∞</div>`;
    return `${av}<div><b>${NX.esc(name)} ${elo ? `<span class="faint" style="font-weight:400">${elo}</span>` : ''}</b><div class="captured">${captured}</div></div>${clockHTML}`;
  };
  this.capturedHTML = function (color) {
    const FILLED = { Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
    const cnt = { P: 0, N: 0, B: 0, R: 0, Q: 0 };
    for (const p of this.st.board) if (p && C.colorOf(p) === color) cnt[p.toUpperCase()] = (cnt[p.toUpperCase()] || 0) + 1;
    let s = ''; for (const k of ['Q', 'R', 'B', 'N', 'P']) { const taken = start[k] - (cnt[k] || 0); for (let i = 0; i < taken; i++) s += FILLED[k]; }
    return s;
  };

  this.renderMoves = function () {
    const ml = cfg.host.querySelector('#moveList'); let html = '';
    for (let i = 0; i < this.history.length; i += 2) {
      html += `<div class="mv-row"><span class="no">${i / 2 + 1}.</span>
        <span class="mv ${this.cursor === i + 1 ? 'on' : ''}" data-ply="${i + 1}">${this.history[i].san}</span>
        ${this.history[i + 1] ? `<span class="mv ${this.cursor === i + 2 ? 'on' : ''}" data-ply="${i + 2}">${this.history[i + 1].san}</span>` : '<span></span>'}</div>`;
    }
    ml.innerHTML = html || '<div class="faint" style="font-size:12.5px;padding:4px">No moves yet.</div>';
    ml.scrollTop = ml.scrollHeight;
  };

  this.updateEval = function () {
    if (!S.can('pro')) return;
    const num = cfg.host.querySelector('#evalNum'), fill = cfg.host.querySelector('#evalFill');
    if (!num) return;
    SF.analyse(C.toFEN(this.st), r => {
      if (!this.live && this.cursor !== this.history.length) return;
      let cp = r.mate != null ? (r.mate > 0 ? 2000 : -2000) : (r.cp || 0);
      if (this.st.turn === 'b') cp = -cp; // white POV
      this.evalCp = cp;
      const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * cp)) - 1);
      fill.style.width = Math.max(2, Math.min(98, pct)) + '%';
      num.textContent = r.mate != null ? ('M' + Math.abs(r.mate)) : (cp >= 0 ? '+' : '') + (cp / 100).toFixed(1);
    }, { movetime: 200 });
  };

  /* ---- move handling ---- */
  this.onHumanMove = function (m) {
    if (!this.live) return;
    const turn = this.st.turn;
    if (cfg.mode === 'ai' && turn !== cfg.youColor) return;
    this.applyMove(m);
    this.maybeEngineMove();
  };
  this.applyMove = function (m) {
    const san = C.moveSAN(this.st, m);
    const isCap = m.capture || m.flag === 'ep';
    const mover = this.st.turn;
    C.makeMove(this.st, m);
    this.history.push({ san, m, fen: C.toFEN(this.st) }); this.cursor = this.history.length;
    this.lastMove = m; if (this.timed) this.clocks[mover] += cfg.tc.inc * 1000;
    this.detectOpening();
    const stat = C.status(this.st);
    if (stat.check && !stat.over) NX.sound.check(); else if (isCap) NX.sound.capture(); else NX.sound.move();
    this.renderAll();
    if (stat.over) this.end(stat);
  };
  this.maybeEngineMove = function () {
    if (!this.live || cfg.mode !== 'ai') return;
    if (this.st.turn === cfg.youColor) return;
    const fen = C.toFEN(this.st);
    this.thinking = true;
    const mt = Math.min(900, Math.max(150, cfg.tc.base ? cfg.tc.base * 40 : 500));
    SF.move(fen, cfg.elo, uci => {
      if (!this.live || C.toFEN(this.st) !== fen) return;
      let m = uci ? C.moveFromSAN(this.st, uci) : null;
      if (!m) { const lm = C.legalMoves(this.st); m = lm[Math.floor(Math.random() * lm.length)]; }
      m = this.applyStyle(m);
      this.thinking = false;
      if (m) this.applyMove(m);
    }, mt);
  };
  /* light "style" tendency: aggressive/tactical bots lean toward a sound capture or
     check when one is clearly available, without blundering material. */
  this.applyStyle = function (m) {
    const style = cfg.bot && cfg.bot.style;
    if (!m || (style !== 'aggressive' && style !== 'tactical')) return m;
    if (Math.random() > 0.45) return m;
    const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
    const lm = C.legalMoves(this.st);
    let best = null, bestScore = 0;
    for (const x of lm) {
      let score = 0;
      if (x.capture || x.flag === 'ep') { const cv = x.flag === 'ep' ? 1 : VAL[this.st.board[x.to].toUpperCase()]; const mv = VAL[x.piece.toUpperCase()]; if (cv >= mv) score += cv; } // only non-losing captures
      const c = C.clone(this.st); C.makeMove(c, x); if (C.inCheck(c, c.turn)) score += 1.5; // gives check
      if (score > bestScore) { bestScore = score; best = x; }
    }
    return bestScore > 0 ? best : m;
  };

  this.promoteDialog = function (col, cb) {
    const pieces = [['Q', 'queen'], ['R', 'rook'], ['B', 'bishop'], ['N', 'knight']];
    const G2 = { Q: '♛', R: '♜', B: '♝', N: '♞' };
    NX.openSheet('Promote to', `<div class="row" style="gap:12px;justify-content:center">${pieces.map(p => `<button class="btn" style="font-size:34px;padding:18px;flex:1" data-p="${p[0]}">${G2[p[0]]}</button>`).join('')}</div>`, {
      dismissable: false,
      onMount(body, close) { NX.on(body, 'click', '[data-p]', (e, t) => { close(); cb(t.dataset.p); }); },
    });
  };

  /* ---- navigation during/after game ---- */
  this.gotoPly = function (ply) {
    this.cursor = ply;
    const st = C.fromFEN(cfg.startFen);
    for (let i = 0; i < ply; i++) { const m = C.moveFromSAN(st, this.history[i].san); C.makeMove(st, m); }
    this.viewSt = st;
    this.lastMove = ply > 0 ? this.history[ply - 1].m : null;
    // temporarily show viewed position
    const realSt = this.st; this.st = st; this.board.setInteractive(this.live && ply === this.history.length && cfg.mode !== 'review');
    this.board.setLast(this.lastMove); this.board.render(); this.renderMoves();
    this.st = realSt;
  };

  /* ---- clock ---- */
  this.startClock = function () {
    clearInterval(this.ticking); let last = Date.now();
    this.ticking = setInterval(() => {
      if (!this.live) return;
      const now = Date.now(), d = now - last; last = now;
      const t = this.st.turn; this.clocks[t] -= d;
      if (this.clocks[t] <= 0) { this.clocks[t] = 0; this.flagFall(t); }
      const el = cfg.host.querySelector(`[data-clk="${t}"]`); if (el) { el.textContent = NX.fmtClock(this.clocks[t]); el.classList.toggle('low', this.clocks[t] < 20000); }
    }, 200);
  };
  this.flagFall = function (color) {
    const youLost = cfg.mode === 'ai' && color === cfg.youColor;
    this.end({ over: true, result: color === 'w' ? '0-1' : '1-0', reason: 'time' }, color);
  };

  /* ---- controls ---- */
  this.takeback = function () {
    if (!this.live || !this.history.length) return;
    const back = cfg.mode === 'ai' ? (this.st.turn === cfg.youColor ? 2 : 1) : 1;
    for (let i = 0; i < back && this.history.length; i++) this.history.pop();
    const st = C.fromFEN(cfg.startFen);
    for (const hdr of this.history) { const m = C.moveFromSAN(st, hdr.san); C.makeMove(st, m); }
    this.st = st; this.cursor = this.history.length;
    this.lastMove = this.history.length ? this.history[this.history.length - 1].m : null;
    this.renderAll();
  };
  this.hint = function () {
    if (!this.live) return; NX.toast('Thinking…');
    window.Coach.hint(C.toFEN(this.st), r => { if (r.bestSan) NX.toast('Consider: ' + r.bestSan, 'good'); });
  };
  this.offerDraw = function () {
    if (!this.live) return;
    if (cfg.mode === 'local') { this.end({ over: true, result: '1/2-1/2', reason: 'agreement' }); return; }
    // engine accepts a draw only if roughly equal
    if (Math.abs(this.evalCp) < 40 && this.history.length > 20) this.end({ over: true, result: '1/2-1/2', reason: 'agreement' });
    else NX.toast(cfg.bot.name + ' declines the draw.', 'bad');
  };
  this.resign = function () {
    if (!this.live) return;
    const doIt = () => { const r = (cfg.mode === 'ai' ? cfg.youColor : this.st.turn) === 'w' ? '0-1' : '1-0'; this.end({ over: true, result: r, reason: 'resignation' }, cfg.mode === 'ai' ? cfg.youColor : this.st.turn); };
    if (S.settings.confirmResign) NX.confirmDialog('Resign?', 'Are you sure you want to resign this game?', 'Resign', doIt, true);
    else doIt();
  };
  this.confirmLeave = function () {
    if (this.live && this.history.length > 1) NX.confirmDialog('Leave game?', 'Your current game will be abandoned (not saved).', 'Leave', () => { this.destroy(); NX.go('play'); }, true);
    else { this.destroy(); NX.go('play'); }
  };

  /* ---- end ---- */
  this.end = function (stat, resignColor) {
    if (!this.live) return;
    this.live = false; clearInterval(this.ticking);
    this.board.setInteractive(false);
    this.result = stat;
    let youResult = 'draw';
    if (stat.result === '1/2-1/2') youResult = 'draw';
    else if (cfg.mode === 'ai') { const youWin = (stat.result === '1-0') === (cfg.youColor === 'w'); youResult = youWin ? 'win' : 'loss'; }
    else youResult = 'done';
    if (youResult === 'win') NX.sound.win(); else if (youResult === 'loss') NX.sound.lose();
    // save (only rated-ish vs AI, or local games as unranked record)
    let saved = null;
    if (cfg.mode === 'ai') {
      saved = S.recordGame({
        you: cfg.youColor, oppName: cfg.bot.name, oppElo: cfg.elo, tc: S.tcOf(cfg.tc.base || 999),
        result: youResult, reason: stat.reason, moves: this.history.map(x => x.san),
        pgn: window.PGN.toPGN(this.history.map(x => x.san), { White: cfg.youColor === 'w' ? S.state.profile.username : cfg.bot.name, Black: cfg.youColor === 'b' ? S.state.profile.username : cfg.bot.name, Result: stat.result }),
      });
    }
    this.renderStrips(); this.renderMoves();
    this.showResult(youResult, stat, saved);
  };
  this.showResult = function (youResult, stat, saved) {
    const title = stat.result === '1/2-1/2' ? 'Draw' : (youResult === 'win' ? 'Victory' : youResult === 'loss' ? 'Defeat' : 'Game over');
    const reason = { checkmate: 'by checkmate', resignation: 'by resignation', time: 'on time', stalemate: 'stalemate', 'fifty-move rule': 'fifty-move rule', 'insufficient material': 'insufficient material', agreement: 'by agreement' }[stat.reason] || '';
    const col = youResult === 'win' ? 'var(--good)' : youResult === 'loss' ? 'var(--bad)' : 'var(--silver)';
    NX.openSheet(title, `<div style="text-align:center">
        <div style="font-family:var(--display);font-size:40px;color:${col};margin-bottom:4px">${stat.result}</div>
        <p class="muted" style="margin-bottom:6px">${title} ${reason}.</p>
        ${saved && saved.delta != null ? `<div class="chip" style="margin-bottom:16px">Rating ${saved.delta >= 0 ? '+' : ''}${saved.delta} → ${saved.ratingAfter}</div>` : ''}
        <div class="col" style="gap:10px;margin-top:14px">
          ${S.can('pro') ? `<button class="btn primary block" id="rReview">${IC('brain')} Review with AI Coach</button>` : ''}
          <button class="btn block" id="rExport">${IC('download')} Export PGN</button>
          <button class="btn block" id="rAgain">${IC('refresh')} New game</button>
        </div></div>`, {
      onMount: (body, close) => {
        const rv = body.querySelector('#rReview'); rv && (rv.onclick = () => { close(); NX.go('coach', { moves: this.history.map(x => x.san), youColor: cfg.youColor, oppName: cfg.mode === 'ai' ? cfg.bot.name : 'Opponent' }); });
        body.querySelector('#rExport').onclick = () => { exportPGN(this.history.map(x => x.san), { White: cfg.youColor === 'w' ? S.state.profile.username : cfg.bot.name, Black: cfg.youColor === 'b' ? S.state.profile.username : cfg.bot.name, Result: stat.result }); };
        body.querySelector('#rAgain').onclick = () => { close(); this.destroy(); NX.go('play'); };
      },
    });
  };

  this.detectOpening = function () {
    const sans = this.history.map(x => x.san); let best = null, bestN = 0;
    for (const o of window.OPENINGS) { let n = 0; while (n < sans.length && n < o.line.length && sans[n] === o.line[n]) n++; if (n >= 2 && n > bestN) { bestN = n; best = o; } }
    if (best) { this.openingName = best.name + ' (' + best.eco + ')'; const el = cfg.host.querySelector('#gOpening'); if (el) { el.style.display = ''; el.querySelector('span').textContent = this.openingName; } }
  };

  this.destroy = function () { this.live = false; clearInterval(this.ticking); };
}

function exportPGN(sans, headers) {
  const pgn = window.PGN.toPGN(sans, headers);
  NX.openSheet('Export PGN', `<textarea class="input" style="min-height:200px" readonly>${NX.esc(pgn)}</textarea>
    <div class="row" style="margin-top:12px"><button class="btn block" id="cpy">${IC('download')} Copy to clipboard</button></div>`, {
    onMount(body, close) { body.querySelector('#cpy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(pgn); NX.toast('PGN copied', 'good'); }; },
  });
}

NX._play = { BOTS, exportPGN };
})();
