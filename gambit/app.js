(() => {
'use strict';
const C = window.Chess, Bot = window.Bot, K = window.CONTENT, IC = window.IC;
const $ = s => document.querySelector(s);
const app = $('#app'), tabbar = $('#tabbar'), modalRoot = $('#modalRoot');
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- store ---------- */
const DKEY = 'gambit.v1';
const AV_COLORS = ['#e0503a', '#d8a441', '#5d9bd1', '#79b06f', '#9b6bd1', '#d16aa0'];
const DEFAULT = {
  account: { name: '', created: false }, avatarColor: '#e0503a',
  flags: { sawSlides: false, didTutorial: false },
  rating: 800, pro: false,
  stats: { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, puzzlesSolved: 0, puzzleStreak: 0, bestPuzzle: 0, lessonsDone: [] },
  settings: { board: 'walnut', sound: true, coords: true, stripeKey: '', stripeButtonId: '', stripeLink: '', priceLabel: '£6.99 / month', unlockCode: '' },
};
let S = load();
function load() { try { const j = JSON.parse(localStorage.getItem(DKEY)); if (j) return deepmerge(structuredClone(DEFAULT), j); } catch (e) {} return structuredClone(DEFAULT); }
function deepmerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepmerge(a[k], b[k]); else a[k] = b[k]; } return a; }
let saveT; function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(DKEY, JSON.stringify(S)); } catch (e) {} }, 120); }
const isPro = () => !!S.pro;
const OWNER_CODE = 'GAMBIT-OWNER';

let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1900); }

/* ---------- ripple (interactive feedback) ---------- */
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.btn,.qcard,.rowcard,.botcard,.chipbtn,.seg button,.tabbar button,.iconbtn,.promo button');
  if (!el) return;
  const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height);
  const sp = document.createElement('span'); sp.className = 'ripple';
  sp.style.width = sp.style.height = s + 'px';
  sp.style.left = (e.clientX - r.left - s / 2) + 'px'; sp.style.top = (e.clientY - r.top - s / 2) + 'px';
  el.appendChild(sp); setTimeout(() => sp.remove(), 500);
}, { passive: true });

/* ---------- sound ---------- */
let actx; function beep(kind) {
  if (!S.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    o.frequency.value = kind === 'cap' ? 170 : kind === 'check' ? 540 : kind === 'end' ? 300 : kind === 'win' ? 660 : 340;
    o.type = 'triangle'; g.gain.setValueAtTime(.07, actx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .14);
    o.start(); o.stop(actx.currentTime + .15);
  } catch (e) {}
}

/* ---------- avatars ---------- */
function botColor(elo) {
  const t = Math.max(0, Math.min(1, (elo - 300) / 2300));
  const h = 168 - t * 160; // teal -> red as strength rises
  return [`hsl(${h} 55% 42%)`, `hsl(${h - 12} 60% 32%)`];
}
function avatarHTML(letter, colors, cls = '') {
  const [a, b] = Array.isArray(colors) ? colors : [colors, colors];
  return `<span class="av ${cls}" style="background:linear-gradient(145deg,${a},${b})">${esc(letter.toUpperCase())}</span>`;
}
const initial = n => (n || '?').trim().replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase() || '?';

/* ---------- board renderer ---------- */
function Board(container, getState, opts = {}) {
  let sel = -1, legal = [];
  const st = () => getState();
  function render() {
    const s = st(), flip = opts.flip;
    const check = C.inCheck(s, s.turn) ? C.kingSquare(s, s.turn) : -1;
    let html = '';
    for (let rr = 0; rr < 8; rr++) for (let ff = 0; ff < 8; ff++) {
      const r = flip ? rr : 7 - rr, f = flip ? 7 - ff : ff, idx = r * 8 + f;
      const dark = (r + f) % 2 === 0, p = s.board[idx];
      const cls = ['sqr', dark ? 'd' : 'l'];
      if (idx === sel) cls.push('sel');
      if (opts.lastMove && (opts.lastMove.from === idx || opts.lastMove.to === idx)) cls.push('last');
      if (idx === check) cls.push('chk');
      const mv = legal.find(m => m.to === idx);
      html += `<div class="${cls.join(' ')}" data-sq="${idx}">`;
      if (S.settings.coords) { if (ff === 0) html += `<span class="co r">${r + 1}</span>`; if (rr === 7) html += `<span class="co f">${'abcdefgh'[f]}</span>`; }
      if (mv) html += `<span class="dot ${p ? 'cap' : ''}"></span>`;
      if (p) html += `<span class="pc ${C.isWhite(p) ? 'w' : 'b'}">${GLYPH[p.toUpperCase()]}</span>`;
      html += '</div>';
    }
    container.className = 'board'; container.innerHTML = html;
  }
  function clickSq(idx) {
    if (!opts.interactive) return;
    const s = st(), mv = legal.find(m => m.to === idx);
    if (mv) return doMove(mv);
    const p = s.board[idx];
    if (p && C.colorOf(p) === s.turn) { sel = idx; legal = C.legalMoves(s).filter(m => m.from === idx); render(); }
    else { sel = -1; legal = []; render(); }
  }
  function doMove(mv) {
    sel = -1; legal = [];
    if (mv.promo) return pickPromo(C.colorOf(mv.piece), pr => { opts.onMove && opts.onMove({ ...mv, promo: C.colorOf(mv.piece) === 'w' ? pr : pr.toLowerCase() }); });
    opts.onMove && opts.onMove(mv);
  }
  container.onclick = e => { const sq = e.target.closest('[data-sq]'); if (sq) clickSq(+sq.dataset.sq); };
  render();
  return { render, clear() { sel = -1; legal = []; render(); }, setLast(m) { opts.lastMove = m; } };
}
function pickPromo(color, cb) {
  openSheet(`<div class="grab"></div><h2 class="serif">Promote to</h2><div class="promo">
    ${['Q', 'R', 'B', 'N'].map(p => `<button data-p="${p}" class="pc ${color === 'w' ? 'w' : 'b'}">${GLYPH[p]}</button>`).join('')}</div>`,
    sh => sh.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { closeSheet(); cb(b.dataset.p); }));
}

/* ---------- sheet ---------- */
function openSheet(html, after) {
  modalRoot.innerHTML = `<div class="modal-bg"></div><div class="sheet">${html}</div>`;
  modalRoot.classList.add('show');
  modalRoot.querySelector('.modal-bg').onclick = closeSheet;
  if (after) after(modalRoot.querySelector('.sheet'));
}
function closeSheet() { modalRoot.classList.remove('show'); modalRoot.innerHTML = ''; }

/* ---------- segmented control ---------- */
function wireSeg(el, onChange) {
  const thumb = el.querySelector('.thumb'), btns = [...el.querySelectorAll('button')];
  function place(b) { thumb.style.left = b.offsetLeft + 'px'; thumb.style.width = b.offsetWidth + 'px'; btns.forEach(x => x.classList.toggle('on', x === b)); }
  btns.forEach(b => b.onclick = () => { place(b); onChange(b.dataset.s); });
  const on = el.querySelector('button.on') || btns[0]; requestAnimationFrame(() => place(on));
}

const needPro = what => { if (isPro()) return false; showPaywall(what); return true; };

/* ================= ROUTER ================= */
const TABS = [
  { id: 'home', icon: 'play', label: 'Play' },
  { id: 'learn', icon: 'book', label: 'Learn' },
  { id: 'puzzles', icon: 'puzzle', label: 'Puzzles' },
  { id: 'games', icon: 'trophy', label: 'Masters' },
  { id: 'profile', icon: 'user', label: 'Profile' },
];
let current = 'home';
function go(tab, arg) { current = tab; document.body.classList.remove('full'); tabbar.classList.remove('hidden'); renderTabs(); window.scrollTo(0, 0); VIEWS[tab](arg); }
function renderTabs() {
  tabbar.innerHTML = TABS.map(t => `<button data-tab="${t.id}" class="${current === t.id ? 'on' : ''}">${IC(t.icon)}${t.label}</button>`).join('');
  tabbar.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
}
function appbar(extra = '') {
  return `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div>
    <span class="pill">${IC('star')} ${S.rating}</span>
    ${isPro() ? `<span class="pill pro">${IC('crown')} PRO</span>` : `<button class="pill" id="goPro">Go Pro</button>`}
    <button class="iconbtn" id="settingsBtn">${IC('gear')}</button></div>${extra}`;
}
function wireAppbar() { const g = $('#goPro'); if (g) g.onclick = () => showPaywall(); $('#settingsBtn').onclick = showSettings; }

/* ================= ONBOARDING ================= */
function startOnboarding() {
  tabbar.classList.add('hidden'); document.body.classList.add('full');
  if (!S.account.created) return showSignup();
  if (!S.flags.sawSlides) return showSlides();
  if (!S.flags.didTutorial) return showTutorial();
  finishOnboarding();
}
function finishOnboarding() { go('home'); }

function showSignup() {
  let skill = 'casual', color = S.avatarColor;
  const SK = [['new', 'New', '~400'], ['casual', 'Casual', '~800'], ['club', 'Club', '~1200'], ['strong', 'Strong', '~1600']];
  app.innerHTML = `<div class="ob">
    <div class="brand"><span class="mark">G</span><span class="wm">Gambit</span></div>
    <div class="ob-hero" style="flex:0;padding:22px 0 6px"><h1 class="big serif">Create your<br>account</h1><p class="lede">Your profile is saved on this device — no email required.</p></div>
    <div class="field"><label>Display name</label><input type="text" id="nm" maxlength="20" placeholder="e.g. Alex" autocomplete="nickname"></div>
    <div class="field"><label>How well do you play?</label><div class="choices" id="sk">
      ${SK.map(s => `<button class="chipbtn ${s[0] === skill ? 'on' : ''}" data-s="${s[0]}">${s[1]}<span class="s2">${s[2]}</span></button>`).join('')}</div></div>
    <div class="field"><label>Pick your colour</label><div class="swatchrow" id="cols">
      ${AV_COLORS.map(c => `<button class="swatch ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>
    <div class="ob-foot" style="margin-top:auto">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px"><span class="av lg" id="avPrev" style="background:${color}">A</span>
        <div><div style="font-weight:700" id="prevName">Your profile</div><div style="color:var(--muted);font-size:13px">Rating set from your level</div></div></div>
      <button class="btn accent block lg" id="create">Create account ${IC('arrowRight')}</button>
    </div></div>`;
  const RM = { new: 400, casual: 800, club: 1200, strong: 1600 };
  const nm = $('#nm');
  const refresh = () => { const n = nm.value.trim() || 'A'; $('#avPrev').textContent = initial(n); $('#prevName').textContent = nm.value.trim() || 'Your profile'; $('#avPrev').style.background = color; };
  nm.oninput = refresh;
  $('#sk').querySelectorAll('button').forEach(b => b.onclick = () => { skill = b.dataset.s; $('#sk').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#cols').querySelectorAll('button').forEach(b => b.onclick = () => { color = b.dataset.c; $('#cols').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); refresh(); });
  $('#create').onclick = () => {
    const name = nm.value.trim();
    if (!name) { toast('Pick a display name first'); nm.focus(); return; }
    S.account = { name, created: true }; S.avatarColor = color; S.rating = RM[skill]; save();
    beep('win'); showSlides();
  };
}

function showSlides() {
  const SL = [
    { icon: 'swords', t: 'Play any opponent', p: 'Ten hand-crafted bots from total beginner to grandmaster — or dial in any rating from 100 to 2850.' },
    { icon: 'book', t: 'Learn the right way', p: 'Interactive openings, tactics motifs and endgame trainers that teach you move by move.' },
    { icon: 'puzzle', t: 'Sharpen with puzzles', p: 'A tactics trainer with hints and streaks to build the pattern recognition every strong player has.' },
    { icon: 'trophy', t: 'Study the legends', p: 'Replay the greatest games in history with coaching notes on every key moment.' },
    { icon: 'crown', t: 'Go Pro, unlock it all', p: 'Every bot, every course, unlimited puzzles, the full master archive and analysis tools.' },
  ];
  let i = 0;
  app.innerHTML = `<div class="ob">
    <div style="display:flex;justify-content:space-between;align-items:center"><div class="brand" style="margin:0"><span class="mark" style="width:34px;height:34px;font-size:20px">G</span></div><button class="btn ghost sm" id="skip">Skip</button></div>
    <div class="slides" id="slides">${SL.map(s => `<div class="slide"><div class="art">${IC(s.icon)}</div><h2 class="serif">${s.t}</h2><p>${s.p}</p></div>`).join('')}</div>
    <div class="dots" id="dots">${SL.map((_, k) => `<i class="${k === 0 ? 'on' : ''}"></i>`).join('')}</div>
    <div class="ob-foot"><button class="btn accent block lg" id="nextSlide">Next ${IC('arrowRight')}</button></div></div>`;
  const slides = $('#slides'), dots = [...$('#dots').children];
  const setDots = k => dots.forEach((d, j) => d.classList.toggle('on', j === k));
  slides.onscroll = () => { const k = Math.round(slides.scrollLeft / slides.clientWidth); if (k !== i) { i = k; setDots(i); upd(); } };
  const upd = () => { $('#nextSlide').innerHTML = i >= SL.length - 1 ? `Start tutorial ${IC('arrowRight')}` : `Next ${IC('arrowRight')}`; };
  $('#nextSlide').onclick = () => { if (i >= SL.length - 1) { S.flags.sawSlides = true; save(); return showTutorial(); } i++; slides.scrollTo({ left: i * slides.clientWidth, behavior: 'smooth' }); setDots(i); upd(); };
  $('#skip').onclick = () => { S.flags.sawSlides = true; save(); showTutorial(); };
}

/* ---------- interactive tutorial ---------- */
function showTutorial() {
  const STEPS = [
    { fen: null, prompt: ['Make your first move', 'Tap a piece to light up its moves, then tap a dot. Push one of your pawns forward.'], ok: (m) => m.piece.toUpperCase() === 'P', reply: true },
    { fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1', prompt: ['Win material', 'Black left a pawn hanging on e5. Take it for free with your knight.'], ok: (m) => m.capture !== '' && m.capture !== undefined && m.piece.toUpperCase() === 'N', reply: false },
    { fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', prompt: ['Deliver checkmate', 'The black king is boxed in by its own pawns. Find checkmate in one with your queen!'], ok: (m, after) => { const s = C.status(after); return s.over && s.reason === 'checkmate'; }, reply: false },
  ];
  let step = 0, state = null, board = null, lastMove = null, done = false;
  function loadStep() {
    const s = STEPS[step]; state = s.fen ? C.fromFEN(s.fen) : C.newGame(); lastMove = null; done = false; draw();
  }
  function draw() {
    const s = STEPS[step];
    app.innerHTML = `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div><button class="btn ghost sm" id="skipTut">Skip</button></div>
      <div class="coach"><span class="ci">${IC('target')}</span><div><b>${esc(s.prompt[0])}</b><span>${esc(s.prompt[1])}</span></div></div>
      <div class="boardwrap"><div class="board" id="board"></div></div>
      <div class="progressdots">${STEPS.map((_, k) => `<i class="${k <= step ? 'on' : ''}"></i>`).join('')}</div>
      <p style="text-align:center;color:var(--faint);font-size:13px;margin-top:14px">Step ${step + 1} of ${STEPS.length}</p>`;
    board = Board($('#board'), () => state, { interactive: true, onMove });
    $('#skipTut').onclick = () => { S.flags.didTutorial = true; save(); finishOnboarding(); };
  }
  function onMove(m) {
    if (done) return;
    const s = STEPS[step];
    const after = C.clone(state); C.makeMove(after, m);
    if (!s.ok(m, after)) { beep('cap'); toast(step === 0 ? 'Try a pawn — the dots show where it can go' : step === 1 ? 'Use your knight to capture the e5 pawn' : 'Not mate — try another move'); board.clear(); return; }
    // accept
    C.makeMove(state, m); lastMove = m; board.setLast(m); board.render(); beep(m.capture ? 'cap' : 'move'); done = true;
    if (s.reply) { // let a reply happen so it feels real, then advance
      setTimeout(() => { const mv = Bot.chooseMove(state, 600); if (mv) { C.makeMove(state, mv); lastMove = mv; board.setLast(mv); board.render(); } setTimeout(advance, 500); }, 350);
    } else setTimeout(advance, 650);
  }
  function advance() {
    if (step < STEPS.length - 1) { step++; beep('check'); loadStep(); }
    else { // finished
      S.flags.didTutorial = true; save(); beep('win');
      openSheet(`<div class="grab"></div><div style="text-align:center;padding:6px 0 4px">
        <div class="crown" style="width:56px;height:56px;margin:0 auto 10px;border-radius:16px;display:grid;place-items:center;background:linear-gradient(180deg,var(--gold-t),var(--gold));color:#2c2208">${IC('check')}</div>
        <h2 class="serif">You're ready, ${esc(S.account.name)}!</h2><p style="color:var(--muted)">You know the basics. Jump into a game, a lesson or a puzzle whenever you like.</p>
        <button class="btn accent block lg" id="enter" style="margin-top:16px">Enter Gambit ${IC('arrowRight')}</button></div>`,
        sh => sh.querySelector('#enter').onclick = () => { closeSheet(); finishOnboarding(); });
    }
  }
  loadStep();
}

/* ================= HOME / PLAY ================= */
const VIEWS = {};
VIEWS.home = () => {
  app.innerHTML = appbar(`
    <div class="hero"><div class="board-ghost"></div>
      <h1 class="serif">Welcome back,<br>${esc(S.account.name || 'player')}</h1>
      <p>Play a bot, train your tactics, or study a masterpiece. Where to today?</p>
      <div class="cta"><button class="btn accent" id="quickPlay">${IC('bolt')} Quick play</button><button class="btn ghost" id="pickBot">Choose opponent</button></div>
    </div>
    <div class="sect"><h2>Jump in</h2></div>
    <div class="quick">
      <button class="qcard" data-go="learn"><span class="ib">${IC('book')}</span><h3>Learn</h3><p>Openings, tactics & endgames</p></button>
      <button class="qcard" data-go="puzzles"><span class="ib">${IC('puzzle')}</span><h3>Puzzles</h3><p>Sharpen your tactics</p></button>
      <button class="qcard" data-go="games"><span class="ib">${IC('trophy')}</span><h3>Masterclass</h3><p>Replay the legends</p></button>
      <button class="qcard" id="customBot"><span class="ib">${IC('sliders')}</span><h3>Custom Elo</h3><p>Any strength 100–2850</p></button>
    </div>
    <div class="sect"><h2>Opponents</h2><button class="link" id="allBots">All bots ${IC('arrowRight')}</button></div>
    <div class="list" id="botList"></div>
    ${isPro() ? '' : `<div class="sect"><h2>Gambit Pro</h2></div>
      <button class="qcard feature" id="proCard"><span class="ib">${IC('crown')}</span><h3>Unlock everything</h3><p>All bots, all courses, unlimited puzzles, the full master archive and analysis tools.</p></button>`}
  `);
  $('#botList').innerHTML = K.BOTS.slice(0, 5).map(botCardHTML).join('');
  $('#botList').querySelectorAll('[data-bot]').forEach(b => b.onclick = () => startBotFlow(b.dataset.bot));
  $('#quickPlay').onclick = () => startGame({ elo: Math.max(300, Math.min(2000, S.rating)), name: 'Quick match', color: Math.random() < .5 ? 'w' : 'b' });
  $('#pickBot').onclick = $('#allBots').onclick = showBotPicker;
  $('#customBot').onclick = showCustomElo;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const pc = $('#proCard'); if (pc) pc.onclick = () => showPaywall();
  wireAppbar();
};
function botCardHTML(b) {
  const locked = b.tier === 'pro' && !isPro();
  return `<button class="botcard" data-bot="${b.id}">${avatarHTML(b.name[0], botColor(b.elo))}
    <span class="mid"><span class="nm">${esc(b.name)} ${b.tier === 'pro' ? `<span class="tag-pro">${IC('crown')}PRO</span>` : ''}</span><span class="bl">${esc(b.style)}</span></span>
    <span class="elo">${b.elo}<small>${locked ? 'LOCKED' : 'RATING'}</small></span></button>`;
}
function showBotPicker() {
  openSheet(`<div class="grab"></div><h2 class="serif">Choose your opponent</h2><p style="color:var(--muted);margin:0 0 14px">Each bot plays in its own style at its rating.</p>
    <div class="list">${K.BOTS.map(botCardHTML).join('')}</div>
    <button class="btn block" id="customElo2" style="margin-top:14px">${IC('sliders')} Custom Elo (100–2850)</button>`,
    sh => { sh.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => { closeSheet(); startBotFlow(b.dataset.bot); }); sh.querySelector('#customElo2').onclick = () => { closeSheet(); showCustomElo(); }; });
}
function colorPickHTML() {
  return `<div class="field"><label>You play</label><div class="choices" id="cp">
    <button class="chipbtn on" data-c="w">White</button><button class="chipbtn" data-c="b">Black</button><button class="chipbtn" data-c="r">Random</button></div></div>`;
}
function wireColorPick(sh) { let color = 'w'; sh.querySelectorAll('#cp button').forEach(b => b.onclick = () => { color = b.dataset.c; sh.querySelectorAll('#cp button').forEach(x => x.classList.toggle('on', x === b)); }); return () => color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color; }
function showCustomElo() {
  let elo = Math.max(100, Math.min(2850, S.rating));
  openSheet(`<div class="grab"></div><h2 class="serif">Custom strength</h2>
    <div style="text-align:center;margin:12px 0"><div class="slideval" id="ev">${elo}</div><div style="color:var(--muted);font-size:13px" id="evd"></div></div>
    <input type="range" min="100" max="2850" step="50" value="${elo}" id="eloRange">
    ${colorPickHTML()}<button class="btn accent block lg" id="startCustom" style="margin-top:6px">Start game</button>`,
    sh => {
      const getColor = wireColorPick(sh), r = sh.querySelector('#eloRange');
      const desc = e => e < 600 ? 'Beginner' : e < 1000 ? 'Casual' : e < 1400 ? 'Club player' : e < 1800 ? 'Strong club' : e < 2200 ? 'Expert' : e < 2500 ? 'Master' : 'Grandmaster';
      const upd = () => { elo = +r.value; sh.querySelector('#ev').textContent = elo; sh.querySelector('#evd').textContent = desc(elo); };
      r.oninput = upd; upd();
      sh.querySelector('#startCustom').onclick = () => { closeSheet(); startGame({ elo, name: 'Elo ' + elo, color: getColor() }); };
    });
}
function startBotFlow(id) {
  const b = K.BOTS.find(x => x.id === id);
  if (b.tier === 'pro' && needPro('Play ' + b.name + ' and every bot up to 2600')) return;
  openSheet(`<div class="grab"></div><div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">${avatarHTML(b.name[0], botColor(b.elo), 'lg')}<div><h2 class="serif" style="margin:0">${esc(b.name)}</h2><div style="color:var(--muted)">Rated ${b.elo}</div></div></div>
    <p style="color:var(--muted)">${esc(b.style)}</p>${colorPickHTML()}<button class="btn accent block lg" id="start">Start game</button>`,
    sh => { const getColor = wireColorPick(sh); sh.querySelector('#start').onclick = () => { closeSheet(); startGame({ elo: b.elo, name: b.name, color: getColor() }); }; });
}

/* ---------- live game ---------- */
let G = null;
function startGame(cfg) { G = { st: C.newGame(), cfg, you: cfg.color, history: [], lastMove: null, over: false, board: null, thinking: false, flip: cfg.color === 'b' }; renderGame(); if (G.st.turn !== G.you) setTimeout(botTurn, 350); }
function renderGame() {
  app.innerHTML = appbar(`
    <div class="gbar"><button class="iconbtn" id="backHome">${IC('back')}</button>
      <div class="who ${G.thinking ? 'thinking' : ''}">${avatarHTML(G.cfg.name[0], botColor(G.cfg.elo))}
        <div style="min-width:0"><div class="nm">${esc(G.cfg.name)} · ${G.cfg.elo}</div><div class="st" id="oppSt">${G.thinking ? 'Thinking' : 'Ready'}</div></div></div></div>
    <div style="display:flex;gap:10px">
      ${isPro() ? '<div class="evalbar"><div class="fill" id="evalFill" style="height:50%"></div></div>' : ''}
      <div class="boardwrap" style="flex:1"><div class="board" id="board"></div></div></div>
    <div class="gbar">${avatarHTML(initial(S.account.name), S.avatarColor)}<div><div class="nm">${esc(S.account.name || 'You')} · ${S.rating}</div><div class="st">${G.you === 'w' ? 'White' : 'Black'}</div></div></div>
    <div class="moves" id="moves"></div>
    <div class="controls">
      <button class="btn" id="cHint">${IC('bulb')}Hint</button>
      <button class="btn" id="cBack">${IC('undo')}Takeback</button>
      <button class="btn" id="cFlip">${IC('flip')}Flip</button>
      <button class="btn" id="cNew">${IC('refresh')}New</button>
      <button class="btn danger" id="cResign">${IC('flag')}Resign</button></div>`);
  mountBoard();
  renderMoves(); updateEval();
  $('#backHome').onclick = () => go('home');
  $('#cFlip').onclick = () => { G.flip = !G.flip; mountBoard(); };
  $('#cNew').onclick = () => startGame({ ...G.cfg, color: G.you });
  $('#cResign').onclick = () => { if (!G.over) endGame(G.you === 'w' ? '0-1' : '1-0', 'You resigned'); };
  $('#cBack').onclick = takeback; $('#cHint').onclick = hint;
  wireAppbar();
}
function mountBoard() { G.board = Board($('#board'), () => G.st, { interactive: true, flip: G.flip, lastMove: G.lastMove, onMove: onYouMove }); }
function applyMove(m) { const san = C.moveSAN(G.st, m); C.makeMove(G.st, m); G.history.push({ m, san }); G.lastMove = m; beep(m.capture ? 'cap' : C.inCheck(G.st, G.st.turn) ? 'check' : 'move'); }
function onYouMove(m) { if (G.over || G.st.turn !== G.you) return; applyMove(m); refreshGame(); if (checkOver()) return; setTimeout(botTurn, 300); }
function botTurn() {
  if (G.over || G.st.turn === G.you) return;
  G.thinking = true; const e = $('#oppSt'); if (e) { e.innerHTML = 'Thinking <span class="dots3"><i></i><i></i><i></i></span>'; e.closest('.who').classList.add('thinking'); }
  setTimeout(() => { const m = Bot.chooseMove(G.st, G.cfg.elo); G.thinking = false; if (!m) return checkOver(); applyMove(m); refreshGame(); checkOver(); }, 200);
}
function refreshGame() { if (G.board) { G.board.setLast(G.lastMove); G.board.render(); } renderMoves(); updateEval(); const e = $('#oppSt'); if (e) { e.textContent = G.thinking ? 'Thinking' : 'Your move'; e.closest('.who').classList.toggle('thinking', G.thinking); } }
function renderMoves() {
  const el = $('#moves'); if (!el) return;
  if (!G.history.length) return (el.innerHTML = '<span style="color:var(--faint)">No moves yet — you\'re up.</span>');
  let h = '';
  for (let i = 0; i < G.history.length; i += 2) { h += `<span class="no">${i / 2 + 1}.</span><span class="mv">${esc(G.history[i].san)}</span>`; if (G.history[i + 1]) h += `<span class="mv">${esc(G.history[i + 1].san)}</span>`; }
  el.innerHTML = h; el.scrollTop = el.scrollHeight;
}
function updateEval() { const f = $('#evalFill'); if (!f) return; let e = Bot.evaluate(G.st); if (G.st.turn === 'b') e = -e; f.style.height = Math.max(2, Math.min(98, 50 + (e / 1500) * 50)) + '%'; }
function checkOver() { const s = C.status(G.st); if (s.over) { endGame(s.result, s.reason[0].toUpperCase() + s.reason.slice(1)); return true; } return false; }
function endGame(result, reason) {
  G.over = true;
  const youWon = (result === '1-0' && G.you === 'w') || (result === '0-1' && G.you === 'b'), draw = result === '1/2-1/2';
  beep(youWon ? 'win' : 'end');
  S.stats.gamesPlayed++; if (draw) S.stats.draws++; else if (youWon) S.stats.wins++; else S.stats.losses++;
  const exp = 1 / (1 + Math.pow(10, (G.cfg.elo - S.rating) / 400)), score = draw ? .5 : youWon ? 1 : 0;
  S.rating = Math.max(100, Math.round(S.rating + 24 * (score - exp))); save();
  openSheet(`<div class="grab"></div><div style="text-align:center">
    <div class="crown" style="width:60px;height:60px;margin:4px auto 8px;border-radius:17px;display:grid;place-items:center;background:${draw ? 'var(--surface2)' : youWon ? 'linear-gradient(180deg,var(--gold-t),var(--gold))' : 'var(--surface2)'};color:${youWon ? '#2c2208' : 'var(--text)'}">${IC(draw ? 'flag' : youWon ? 'trophy' : 'flag')}</div>
    <h2 class="serif">${draw ? 'Draw' : youWon ? 'You won!' : 'You lost'}</h2><p style="color:var(--muted)">${esc(reason)} · ${result}</p>
    <div class="result-badge" style="margin:10px 0">${IC('star')} New rating: ${S.rating}</div>
    <div class="playerbar" style="margin-top:14px"><button class="btn accent" id="rematch">Rematch</button><button class="btn" id="homeAfter">Home</button></div></div>`,
    sh => { sh.querySelector('#rematch').onclick = () => { closeSheet(); startGame({ ...G.cfg, color: G.you }); }; sh.querySelector('#homeAfter').onclick = () => { closeSheet(); go('home'); }; });
}
function takeback() { if (G.over || !G.history.length) return; rebuildTo(Math.max(0, G.history.length - (G.st.turn === G.you ? 2 : 1))); }
function rebuildTo(n) { const hist = G.history.slice(0, n); G.st = C.newGame(); G.history = []; for (const h of hist) { C.makeMove(G.st, h.m); G.history.push(h); } G.lastMove = hist.length ? hist[hist.length - 1].m : null; G.over = false; renderGame(); }
function hint() { if (G.over || G.st.turn !== G.you) return; if (!isPro()) return showPaywall('In-game hints & the evaluation bar'); const m = Bot.chooseMove(G.st, 2600); if (m) toast('Try ' + C.moveSAN(G.st, m)); }

/* ================= LEARN ================= */
VIEWS.learn = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Learn</h1><p>Build your foundations step by step.</p></div>
    <div class="seg" id="seg"><span class="thumb"></span><button data-s="openings" class="on">Openings</button><button data-s="tactics">Tactics</button><button data-s="endgames">Endgames</button></div>
    <div id="learnBody"></div>`);
  wireAppbar();
  wireSeg($('#seg'), learnBody); learnBody('openings');
};
function learnBody(s) {
  const el = $('#learnBody');
  if (s === 'openings') el.innerHTML = `<div class="list">${K.OPENINGS.map(o => rowCard(o.name, `${o.eco} · ${o.line.length} moves`, o.idea, o.tier, 'op:' + o.id)).join('')}</div>`;
  else if (s === 'tactics') el.innerHTML = `<div class="list">${K.MOTIFS.map(m => rowCard(m.name, 'Tactical motif', m.text.slice(0, 88) + '…', m.tier, 'mo:' + m.id)).join('')}</div>`;
  else el.innerHTML = `<div class="list">${K.ENDGAMES.map(e => rowCard(e.name, e.goal, e.idea.slice(0, 88) + '…', e.tier, 'eg:' + e.id)).join('')}</div>`;
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openLearn(b.dataset.open));
}
function rowCard(title, sub, body, tier, open) {
  const locked = tier === 'pro' && !isPro();
  return `<button class="rowcard" data-open="${open}"><div class="top"><h3>${esc(title)}</h3>${tier === 'pro' ? `<span class="tag-pro">${IC('crown')}PRO</span>` : `<span class="chip">${esc(sub)}</span>`}</div>
    <p class="sub">${esc(body)}</p>${locked ? `<div class="chiprow"><span class="chip">${IC('lock')} Unlock with Pro</span></div>` : (tier === 'pro' ? `<div class="chiprow"><span class="chip">${esc(sub)}</span></div>` : '')}</button>`;
}
function openLearn(key) {
  const [t, id] = key.split(':');
  if (t === 'op') { const o = K.OPENINGS.find(x => x.id === id); if (o.tier === 'pro' && needPro('All opening courses')) return; linePlayer({ title: o.name, sub: o.eco, intro: o.idea, line: o.line, comments: o.comments, kind: 'lesson:' + o.id, from: 'learn' }); }
  if (t === 'mo') { const m = K.MOTIFS.find(x => x.id === id); if (m.tier === 'pro' && needPro('All tactics lessons')) return; openSheet(`<div class="grab"></div><h2 class="serif">${esc(m.name)}</h2><p style="line-height:1.7">${esc(m.text)}</p><button class="btn accent block" id="toP" style="margin-top:10px">Practise in Puzzles ${IC('arrowRight')}</button>`, sh => sh.querySelector('#toP').onclick = () => { closeSheet(); go('puzzles'); }); }
  if (t === 'eg') { const e = K.ENDGAMES.find(x => x.id === id); if (e.tier === 'pro' && needPro('All endgame trainers')) return; startEndgame(e); }
}
function linePlayer(cfg) {
  let ptr = 0; const states = [C.newGame()], lastMoves = [null];
  for (const san of cfg.line) { const prev = C.clone(states[states.length - 1]); const m = C.moveFromSAN(prev, san); C.makeMove(prev, m); states.push(prev); lastMoves.push(m); }
  function view() {
    app.innerHTML = appbar(`<div class="gbar"><button class="iconbtn" id="back">${IC('back')}</button><div class="who"><div><div class="nm">${esc(cfg.title)}</div><div class="st">${esc(cfg.sub || '')}</div></div></div></div>
      <div class="boardwrap"><div class="board" id="board"></div></div>
      <div class="annot" id="annot"></div>
      <div class="playerbar"><button class="btn" id="first">${IC('first')}</button><button class="btn" id="prev">${IC('prev')} Back</button><button class="btn accent" id="next">Next ${IC('next')}</button><button class="btn" id="last">${IC('last')}</button></div>`);
    wireAppbar(); draw();
    $('#back').onclick = () => go(cfg.from === 'games' ? 'games' : 'learn');
    $('#next').onclick = () => { if (ptr < cfg.line.length) { ptr++; draw(); } };
    $('#prev').onclick = () => { if (ptr > 0) { ptr--; draw(); } };
    $('#first').onclick = () => { ptr = 0; draw(); }; $('#last').onclick = () => { ptr = cfg.line.length; draw(); };
  }
  function draw() {
    Board($('#board'), () => states[ptr], { interactive: false, lastMove: lastMoves[ptr] });
    const an = $('#annot'); let txt = cfg.comments && cfg.comments[ptr - 1]; if (ptr === 0) txt = cfg.intro;
    const moveNo = ptr === 0 ? 'Start' : `${Math.ceil(ptr / 2)}${ptr % 2 ? '.' : '…'} ${cfg.line[ptr - 1]}`;
    const fb = ptr === cfg.line.length ? 'End of the line. Replay it until the ideas stick, then try it in a game.' : ptr === 0 ? '' : `${cfg.line[ptr - 1]} played. Tap Next to continue.`;
    an.innerHTML = `<div class="meta">${ptr === 0 ? 'OVERVIEW' : 'MOVE ' + moveNo} · ${ptr}/${cfg.line.length}</div><div class="body">${esc(txt || fb)}</div>`;
    if (ptr === cfg.line.length && cfg.kind && cfg.kind.startsWith('lesson:')) { const lid = cfg.kind.split(':')[1]; if (!S.stats.lessonsDone.includes(lid)) { S.stats.lessonsDone.push(lid); save(); } }
  }
  view();
}
function startEndgame(e) { const you = C.fromFEN(e.fen).turn; G = { st: C.fromFEN(e.fen), cfg: { elo: 1700, name: e.name, color: you }, you, history: [], lastMove: null, over: false, board: null, thinking: false, flip: you === 'b' }; renderGame(); toast(e.goal); }

/* ================= PUZZLES ================= */
let PZ = null;
VIEWS.puzzles = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Puzzles</h1><p>Find the best move. Streak ${S.stats.puzzleStreak} · Best ${S.stats.bestPuzzle} · Solved ${S.stats.puzzlesSolved}</p></div>
    <div id="pzBody"></div>
    ${isPro() ? '' : `<div class="note" style="margin-top:14px">Free includes ${K.PUZZLES.filter(p => p.tier === 'free').length} puzzles. <b>Pro</b> unlocks the full set and new daily puzzles. <button class="btn sm accent" id="pzPro" style="margin-top:10px">Go Pro ${IC('arrowRight')}</button></div>`}`);
  wireAppbar(); const pp = $('#pzPro'); if (pp) pp.onclick = () => showPaywall('Unlimited puzzles');
  const pool = K.PUZZLES.filter(p => p.tier === 'free' || isPro());
  loadPuzzle(pool[Math.floor(Math.random() * pool.length)]);
};
function loadPuzzle(p) { PZ = { p, st: C.fromFEN(p.fen), step: 0, solved: false, lastMove: null, board: null, youTurn: C.fromFEN(p.fen).turn }; drawPuzzle(); }
function drawPuzzle() {
  const p = PZ.p;
  $('#pzBody').innerHTML = `<div class="gbar"><span class="av" style="background:linear-gradient(145deg,var(--accent-t),var(--accent))">${IC('puzzle')}</span><div><div class="nm">${PZ.st.turn === 'w' ? 'White' : 'Black'} to move</div><div class="st">Rating ~${p.rating} · ${esc(p.theme)}</div></div></div>
    <div class="boardwrap"><div class="board" id="board"></div></div>
    <div class="annot" id="pstat"><div class="meta">PUZZLE</div><div class="body">Find the best move for ${PZ.st.turn === 'w' ? 'White' : 'Black'}.</div></div>
    <div class="playerbar"><button class="btn" id="pHint">${IC('bulb')} Hint</button><button class="btn" id="pSkip">Skip ${IC('next')}</button></div>`;
  PZ.board = Board($('#board'), () => PZ.st, { interactive: true, flip: PZ.youTurn === 'b', lastMove: PZ.lastMove, onMove: onPuzzleMove });
  $('#pHint').onclick = () => setStat('HINT', p.hint || 'Look for checks, captures and threats.');
  $('#pSkip').onclick = () => { const pool = K.PUZZLES.filter(x => x.tier === 'free' || isPro()); loadPuzzle(pool[Math.floor(Math.random() * pool.length)]); };
}
function setStat(meta, body, color) { const el = $('#pstat'); if (el) el.innerHTML = `<div class="meta">${esc(meta)}</div><div class="body" style="${color ? 'color:' + color : ''}">${esc(body)}</div>`; }
function onPuzzleMove(m) {
  if (PZ.solved) return;
  const want = C.moveFromSAN(PZ.st, PZ.p.solution[PZ.step]);
  if (!want || m.from !== want.from || m.to !== want.to || (want.promo && m.promo && want.promo.toUpperCase() !== m.promo.toUpperCase())) { beep('cap'); setStat('NOT QUITE', 'That\'s not the key move — try again.', 'var(--red)'); PZ.board.clear(); return; }
  C.makeMove(PZ.st, want); PZ.lastMove = want; PZ.step++; beep('move'); PZ.board.setLast(want); PZ.board.render();
  if (PZ.step >= PZ.p.solution.length) return puzzleSolved();
  setTimeout(() => { const opp = C.moveFromSAN(PZ.st, PZ.p.solution[PZ.step]); if (opp) { C.makeMove(PZ.st, opp); PZ.lastMove = opp; PZ.step++; beep('move'); PZ.board.setLast(opp); PZ.board.render(); } if (PZ.step >= PZ.p.solution.length) puzzleSolved(); else setStat('GOOD', 'Keep going — find the next move.', 'var(--green)'); }, 350);
}
function puzzleSolved() { PZ.solved = true; S.stats.puzzlesSolved++; S.stats.puzzleStreak++; S.stats.bestPuzzle = Math.max(S.stats.bestPuzzle, S.stats.puzzleStreak); save(); beep('win'); setStat('SOLVED ✓', 'Well done!', 'var(--green)'); const sk = $('#pSkip'); sk.innerHTML = `Next puzzle ${IC('next')}`; sk.classList.add('accent'); }

/* ================= MASTERS ================= */
VIEWS.games = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Masterclass</h1><p>Replay the greatest games ever played, with coaching notes.</p></div>
    <div class="list">${K.GAMES.map(g => `<button class="rowcard" data-g="${g.id}"><div class="top"><h3>${esc(g.white)} vs ${esc(g.black)}</h3>${g.tier === 'pro' && !isPro() ? `<span class="tag-pro">${IC('crown')}PRO</span>` : `<span class="chip">${g.year}</span>`}</div>
      <p class="sub">${esc(g.summary)}</p><div class="chiprow"><span class="chip">${esc(g.event)}</span><span class="chip">${g.result}</span><span class="chip">${g.line.length} moves</span></div></button>`).join('')}</div>`);
  wireAppbar();
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = K.GAMES.find(x => x.id === b.dataset.g); if (g.tier === 'pro' && needPro('The full master game archive')) return; linePlayer({ title: `${g.white} – ${g.black}`, sub: `${g.event} ${g.year}`, intro: g.summary, line: g.line, comments: g.comments, kind: 'game:' + g.id, from: 'games' }); });
};

/* ================= PROFILE ================= */
VIEWS.profile = () => {
  const st = S.stats, total = st.gamesPlayed || 1;
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Profile</h1></div>
    <div class="botcard" style="margin-bottom:16px">${avatarHTML(initial(S.account.name), S.avatarColor, 'lg')}<span class="mid"><span class="nm">${esc(S.account.name || 'You')} ${isPro() ? `<span class="tag-pro">${IC('crown')}PRO</span>` : ''}</span><span class="bl">Rating ${S.rating}</span></span></div>
    <div class="statgrid">
      <div class="stat"><div class="v">${st.gamesPlayed}</div><div class="l">Games</div></div>
      <div class="stat"><div class="v">${st.wins}</div><div class="l">Wins</div></div>
      <div class="stat"><div class="v">${Math.round(st.wins / total * 100)}%</div><div class="l">Win rate</div></div>
      <div class="stat"><div class="v">${st.puzzlesSolved}</div><div class="l">Puzzles</div></div>
      <div class="stat"><div class="v">${st.bestPuzzle}</div><div class="l">Best streak</div></div>
      <div class="stat"><div class="v">${st.lessonsDone.length}</div><div class="l">Lessons</div></div></div>
    <div class="sect"><h2>Record</h2></div>
    <div class="note">Wins ${st.wins} · Losses ${st.losses} · Draws ${st.draws}</div>
    ${isPro() ? `<div class="note" style="margin-top:12px">${IC('check')} Gambit Pro is active — every feature is unlocked.</div>` : `<button class="btn gold block lg" id="profPro" style="margin-top:14px">${IC('crown')} Upgrade to Pro</button>`}
    <button class="btn block" id="installBtn" style="margin-top:10px">${IC('install')} Install as an app</button>
    <button class="btn block ghost" id="openSettings" style="margin-top:10px">${IC('gear')} Settings</button>
    <button class="btn block ghost danger" id="resetBtn" style="margin-top:10px">Reset my progress</button>`);
  wireAppbar();
  const pp = $('#profPro'); if (pp) pp.onclick = () => showPaywall();
  $('#openSettings').onclick = showSettings; $('#installBtn').onclick = showInstall;
  $('#resetBtn').onclick = () => { if (confirm('Reset all progress and settings? This also signs you out on this device.')) { S = structuredClone(DEFAULT); try { localStorage.removeItem(DKEY); } catch (e) {} boot(); } };
};

/* ================= PAYWALL ================= */
function showPaywall(highlight) {
  const feats = [
    ['swords', 'Every bot, every rating', 'All ten named bots up to 2600, plus any custom strength from 100 to 2850.'],
    ['book', 'All courses', 'The complete opening repertoire, every tactics motif and the endgame trainers.'],
    ['puzzle', 'Unlimited puzzles', 'The full puzzle set with fresh daily tactics and streak tracking.'],
    ['trophy', 'Full master archive', 'Study every annotated grandmaster classic, move by move.'],
    ['chart', 'Analysis tools', 'The live evaluation bar and in-game hints from a 2600-rated engine.'],
  ];
  const canBuy = S.settings.stripeButtonId && S.settings.stripeKey;
  openSheet(`<div class="grab"></div>
    <div class="prohead"><div class="crown">${IC('crown')}</div><h2 class="serif">Gambit Pro</h2><p>${highlight ? esc(highlight) : 'Unlock the full experience'}</p></div>
    ${feats.map(f => `<div class="feat"><span class="fi">${IC(f[0])}</span><div><b>${f[1]}</b><span>${f[2]}</span></div></div>`).join('')}
    <div class="price"><span class="amt">${esc(S.settings.priceLabel.split('/')[0].trim())}</span> <span class="per">/ ${esc((S.settings.priceLabel.split('/')[1] || 'month').trim())}</span></div>
    <div id="buyArea"></div>
    <button class="btn block ghost" id="haveCode" style="margin-top:10px">I have an unlock code</button>
    <p style="color:var(--faint);font-size:12px;text-align:center;margin-top:10px">Payments processed securely by Stripe. Cancel anytime.</p>`,
    sh => {
      const area = sh.querySelector('#buyArea');
      if (canBuy) mountStripe(area);
      else { area.innerHTML = `<div class="note">Checkout isn't connected yet. The owner can add a Stripe Buy Button or Payment Link in <b>Settings → Pro & payments</b>.<button class="btn sm gold block" id="ownerUnlock" style="margin-top:10px">${IC('crown')} Owner: unlock now</button></div>`; sh.querySelector('#ownerUnlock').onclick = askCode; }
      sh.querySelector('#haveCode').onclick = askCode;
    });
}
function mountStripe(area) {
  if (S.settings.stripeLink) { area.innerHTML = `<a class="btn accent block lg" href="${esc(S.settings.stripeLink)}" target="_blank" rel="noopener">Subscribe with Stripe ${IC('arrowRight')}</a><button class="btn block ghost" id="afterPay" style="margin-top:8px">I've paid — enter my code</button>`; area.querySelector('#afterPay').onclick = askCode; return; }
  if (!document.getElementById('stripeBuyScript')) { const sc = document.createElement('script'); sc.id = 'stripeBuyScript'; sc.async = true; sc.src = 'https://js.stripe.com/v3/buy-button.js'; document.head.appendChild(sc); }
  area.innerHTML = `<stripe-buy-button buy-button-id="${esc(S.settings.stripeButtonId)}" publishable-key="${esc(S.settings.stripeKey)}"></stripe-buy-button>`;
}
function askCode() {
  openSheet(`<div class="grab"></div><h2 class="serif">Unlock Pro</h2><p style="color:var(--muted)">Enter the code from your Stripe receipt, or the owner master code.</p>
    <div class="field"><input type="text" id="codeInput" placeholder="Unlock code" autocapitalize="characters"></div>
    <button class="btn accent block lg" id="applyCode">Unlock</button>`,
    sh => sh.querySelector('#applyCode').onclick = () => {
      const v = sh.querySelector('#codeInput').value.trim().toUpperCase();
      if (v === OWNER_CODE || (S.settings.unlockCode && v === String(S.settings.unlockCode).toUpperCase())) { S.pro = true; save(); closeSheet(); toast('Gambit Pro unlocked 🎉'); go(current); }
      else toast('That code was not recognised');
    });
}

/* ================= SETTINGS ================= */
function showSettings() {
  const sw = (id, on) => `<span class="sw ${on ? 'on' : ''}" id="${id}"></span>`;
  openSheet(`<div class="grab"></div><h2 class="serif">Settings</h2>
    <div class="field"><label>Board theme</label><div class="choices" id="boardTheme">
      ${[['walnut', 'Walnut'], ['green', 'Green'], ['blue', 'Blue'], ['slate', 'Slate'], ['classic', 'Classic']].map(([v, l]) => `<button class="chipbtn ${S.settings.board === v ? 'on' : ''}" data-b="${v}">${l}</button>`).join('')}</div></div>
    <div class="switch"><span>Sound effects</span>${sw('soundTog', S.settings.sound)}</div>
    <div class="switch"><span>Show coordinates</span>${sw('coordTog', S.settings.coords)}</div>
    <div class="sect"><h2>Pro &amp; payments</h2></div>
    <p style="color:var(--muted);font-size:13px;margin-top:0">Owner only. Create a <b>Buy Button</b> or <b>Payment Link</b> in your Stripe dashboard and paste it here. Details stay on this device.</p>
    <div class="field"><label>Stripe publishable key</label><input type="text" id="skKey" placeholder="pk_live_…" value="${esc(S.settings.stripeKey)}"></div>
    <div class="field"><label>Stripe Buy Button ID</label><input type="text" id="skBtn" placeholder="buy_btn_…" value="${esc(S.settings.stripeButtonId)}"></div>
    <div class="field"><label>…or a Payment Link URL</label><input type="text" id="skLink" placeholder="https://buy.stripe.com/…" value="${esc(S.settings.stripeLink)}"></div>
    <div class="field"><label>Price label (display only)</label><input type="text" id="skPrice" value="${esc(S.settings.priceLabel)}"></div>
    <div class="field"><label>Customer unlock code</label><input type="text" id="skCode" placeholder="e.g. THANKYOU26" value="${esc(S.settings.unlockCode || '')}"></div>
    <button class="btn accent block lg" id="saveSettings">Save</button>
    <button class="btn block ghost" id="aboutBtn" style="margin-top:10px">About Gambit</button>`,
    sh => {
      sh.querySelectorAll('#boardTheme button').forEach(b => b.onclick = () => { S.settings.board = b.dataset.b; applyBoardTheme(); sh.querySelectorAll('#boardTheme button').forEach(x => x.classList.toggle('on', x === b)); save(); });
      const stog = sh.querySelector('#soundTog'); stog.onclick = () => { S.settings.sound = !S.settings.sound; stog.classList.toggle('on', S.settings.sound); save(); };
      const ctog = sh.querySelector('#coordTog'); ctog.onclick = () => { S.settings.coords = !S.settings.coords; ctog.classList.toggle('on', S.settings.coords); save(); if (G && G.board) G.board.render(); };
      sh.querySelector('#saveSettings').onclick = () => {
        S.settings.stripeKey = sh.querySelector('#skKey').value.trim(); S.settings.stripeButtonId = sh.querySelector('#skBtn').value.trim();
        S.settings.stripeLink = sh.querySelector('#skLink').value.trim(); S.settings.priceLabel = sh.querySelector('#skPrice').value.trim() || '£6.99 / month';
        S.settings.unlockCode = sh.querySelector('#skCode').value.trim(); save(); closeSheet(); toast('Settings saved');
      };
      sh.querySelector('#aboutBtn').onclick = showAbout;
    });
}
function showAbout() {
  openSheet(`<div class="grab"></div><h2 class="serif">About Gambit</h2>
    <p style="line-height:1.7">Gambit is a chess coaching app: play bots at any strength, solve puzzles, study openings and endgames, and replay the greatest games in history with notes.</p>
    <p style="line-height:1.7;color:var(--muted)">The board, rules and opponents run entirely on your device — no account server, works offline. Famous games are historical fact, annotated here for study. Gambit is independent and not affiliated with any player, coach or other chess product.</p>`);
}
function showInstall() {
  openSheet(`<div class="grab"></div><h2 class="serif">Install Gambit</h2>
    <p style="line-height:1.7"><b>iPhone / iPad:</b> open this page in <b>Safari</b> → tap <b>Share</b> → <b>Add to Home Screen</b>. It opens full-screen like a native app and works offline.</p>
    <p style="line-height:1.7"><b>Android / desktop Chrome:</b> browser menu → <b>Install app</b>.</p>
    <div class="note">Want a real App Store build (<code>.ipa</code>)? The same code wraps with Capacitor and builds in Xcode on a Mac — see <code>BUILD-IPA.md</code>. That step needs an Apple Developer account for signing.</div>`);
}
function applyBoardTheme() { document.documentElement.dataset.board = S.settings.board === 'walnut' ? '' : S.settings.board; }

/* ---------- boot ---------- */
function boot() {
  applyBoardTheme();
  if (!S.account.created || !S.flags.sawSlides || !S.flags.didTutorial) startOnboarding();
  else { renderTabs(); go('home'); }
}
boot();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
