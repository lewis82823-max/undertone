(() => {
'use strict';
const C = window.Chess, Bot = window.Bot, K = window.CONTENT, IC = window.IC, SF = window.SF;
const PACK = window.PUZZLE_PACK || [];
const $ = s => document.querySelector(s);
const app = $('#app'), tabbar = $('#tabbar'), modalRoot = $('#modalRoot');
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- store ---------- */
const DKEY = 'gambit.v2';
const AV_COLORS = ['#e0503a', '#d8a441', '#5d9bd1', '#79b06f', '#9b6bd1', '#d16aa0'];
const DEFAULT = {
  account: { email: '', name: '', created: false, hash: '', salt: '' }, avatarColor: '#e0503a',
  flags: { sawSlides: false, didTutorial: false },
  rating: 800, puzzleRating: 800, pro: false, timeControl: 'none',
  stats: { gamesPlayed: 0, wins: 0, losses: 0, draws: 0, puzzlesSolved: 0, puzzleStreak: 0, bestPuzzle: 0, lessonsDone: [] },
  settings: { board: 'green', sound: true, coords: true, remember: true, stripeKey: '', stripeButtonId: '', stripeLink: '', priceLabel: '£6.99 / month', unlockCode: '', supabaseUrl: '', supabaseKey: '' },
};
let S = load();
const session = { loggedIn: false };
function load() { try { const j = JSON.parse(localStorage.getItem(DKEY)); if (j) return deepmerge(structuredClone(DEFAULT), j); } catch (e) {} return structuredClone(DEFAULT); }
function deepmerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepmerge(a[k], b[k]); else a[k] = b[k]; } return a; }
let saveT; function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(DKEY, JSON.stringify(S)); } catch (e) {} }, 120); }
const isPro = () => !!S.pro;
const OWNER_CODE = 'GAMBIT-OWNER';
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2000); }

/* ---------- ripple ---------- */
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.btn,.qcard,.rowcard,.botcard,.chipbtn,.seg button,.tabbar button,.iconbtn,.promo button,.bookmv');
  if (!el) return;
  const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height);
  const sp = document.createElement('span'); sp.className = 'ripple'; sp.style.width = sp.style.height = s + 'px';
  sp.style.left = (e.clientX - r.left - s / 2) + 'px'; sp.style.top = (e.clientY - r.top - s / 2) + 'px';
  el.appendChild(sp); setTimeout(() => sp.remove(), 500);
}, { passive: true });

/* ---------- sound ---------- */
let actx; function beep(kind) {
  if (!S.settings.sound) return;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    o.frequency.value = kind === 'cap' ? 170 : kind === 'check' ? 540 : kind === 'end' ? 300 : kind === 'win' ? 660 : 340;
    o.type = 'triangle'; g.gain.setValueAtTime(.07, actx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + .14);
    o.start(); o.stop(actx.currentTime + .15);
  } catch (e) {}
}

/* ---------- crypto (on-device password) ---------- */
const te = new TextEncoder();
const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = h => new Uint8Array(h.match(/.{2}/g).map(x => parseInt(x, 16)));
async function hashPw(pw, saltHex) {
  if (!(window.crypto && crypto.subtle)) return { hash: 'plain:' + pw, salt: saltHex || 'x' }; // extreme fallback
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return { hash: toHex(bits), salt: toHex(salt) };
}

/* ---------- avatars ---------- */
function botColor(elo) { const t = Math.max(0, Math.min(1, (elo - 300) / 2300)); const h = 168 - t * 160; return [`hsl(${h} 55% 42%)`, `hsl(${h - 12} 60% 32%)`]; }
function avatarHTML(letter, colors, cls = '') { const [a, b] = Array.isArray(colors) ? colors : [colors, colors]; return `<span class="av ${cls}" style="background:linear-gradient(145deg,${a},${b})">${esc(letter.toUpperCase())}</span>`; }
const initial = n => (n || '?').trim().replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase() || '?';

/* ---------- uci helpers ---------- */
const uciToMove = (st, uci) => uci ? C.moveFromSAN(st, uci) : null;
const moveToUci = m => C.SQ_NAMES[m.from] + C.SQ_NAMES[m.to] + (m.promo ? m.promo.toLowerCase() : '');

/* ---------- board renderer ---------- */
function Board(container, getState, opts = {}) {
  let sel = -1, legal = [];
  const st = () => getState();
  container.className = 'board'; container.innerHTML = '';
  const cells = [];
  for (let i = 0; i < 64; i++) { const d = document.createElement('div'); cells.push(d); container.appendChild(d); }
  function render() {
    const s = st(), flip = opts.flip, coords = S.settings.coords, check = C.inCheck(s, s.turn) ? C.kingSquare(s, s.turn) : -1;
    const lm = opts.lastMove;
    let v = 0;
    for (let rr = 0; rr < 8; rr++) for (let ff = 0; ff < 8; ff++) {
      const r = flip ? rr : 7 - rr, f = flip ? 7 - ff : ff, idx = r * 8 + f, dark = (r + f) % 2 === 0, p = s.board[idx];
      const cell = cells[v++];
      let cls = dark ? 'sqr d' : 'sqr l';
      if (idx === sel) cls += ' sel';
      if (lm && (lm.from === idx || lm.to === idx)) cls += ' last';
      if (idx === check) cls += ' chk';
      if (legal.length) { const mv = legal.find(m => m.to === idx); if (mv) cls += p ? ' tgtcap' : ' tgt'; }
      if (cell._cls !== cls) { cell.className = cls; cell._cls = cls; }
      const co = coords ? (ff === 0 ? `<span class="co r">${r + 1}</span>` : '') + (rr === 7 ? `<span class="co f">${'abcdefgh'[f]}</span>` : '') : '';
      const pc = p ? `<span class="pc ${C.isWhite(p) ? 'w' : 'b'}">${GLYPH[p.toUpperCase()]}</span>` : '';
      const sig = idx + '|' + co + pc;
      if (cell._sig !== sig) { cell.innerHTML = co + pc; cell.dataset.sq = idx; cell._sig = sig; }
    }
  }
  function clickSq(idx) {
    if (!opts.interactive) return;
    const s = st(), mv = legal.find(m => m.to === idx);
    if (mv) return doMove(mv);
    const p = s.board[idx];
    if (p && C.colorOf(p) === s.turn) { sel = idx; legal = C.legalMoves(s).filter(m => m.from === idx); render(); }
    else { sel = -1; legal = []; render(); }
  }
  function doMove(mv) { sel = -1; legal = []; if (mv.promo) return pickPromo(C.colorOf(mv.piece), pr => opts.onMove && opts.onMove({ ...mv, promo: C.colorOf(mv.piece) === 'w' ? pr : pr.toLowerCase() })); opts.onMove && opts.onMove(mv); }
  container.onclick = e => { const sq = e.target.closest('[data-sq]'); if (sq) clickSq(+sq.dataset.sq); };
  render();
  return { render, clear() { sel = -1; legal = []; render(); }, setLast(m) { opts.lastMove = m; }, setFlip(f) { opts.flip = f; render(); } };
}
function pickPromo(color, cb) { openSheet(`<div class="grab"></div><h2 class="serif">Promote to</h2><div class="promo">${['Q', 'R', 'B', 'N'].map(p => `<button data-p="${p}" class="pc ${color === 'w' ? 'w' : 'b'}">${GLYPH[p]}</button>`).join('')}</div>`, sh => sh.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { closeSheet(); cb(b.dataset.p); })); }

/* ---------- sheet ---------- */
function openSheet(html, after) { modalRoot.innerHTML = `<div class="modal-bg"></div><div class="sheet">${html}</div>`; modalRoot.classList.add('show'); modalRoot.querySelector('.modal-bg').onclick = closeSheet; if (after) after(modalRoot.querySelector('.sheet')); }
function closeSheet() { modalRoot.classList.remove('show'); modalRoot.innerHTML = ''; }
function wireSeg(el, onChange) { const thumb = el.querySelector('.thumb'), btns = [...el.querySelectorAll('button')]; function place(b) { thumb.style.left = b.offsetLeft + 'px'; thumb.style.width = b.offsetWidth + 'px'; btns.forEach(x => x.classList.toggle('on', x === b)); } btns.forEach(b => b.onclick = () => { place(b); onChange(b.dataset.s); }); const on = el.querySelector('button.on') || btns[0]; requestAnimationFrame(() => place(on)); }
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
function go(tab, arg) { stopClock(); current = tab; document.body.classList.remove('full'); tabbar.classList.remove('hidden'); renderTabs(); window.scrollTo(0, 0); VIEWS[tab](arg); }
function renderTabs() { tabbar.innerHTML = TABS.map(t => `<button data-tab="${t.id}" class="${current === t.id ? 'on' : ''}">${IC(t.icon)}${t.label}</button>`).join(''); tabbar.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab)); }
function appbar(extra = '') {
  return `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div>
    <span class="pill">${IC('star')} ${S.rating}</span>
    ${isPro() ? `<span class="pill pro">${IC('crown')} PRO</span>` : `<button class="pill" id="goPro">Go Pro</button>`}
    <button class="iconbtn" id="settingsBtn">${IC('gear')}</button></div>${extra}`;
}
function wireAppbar() { const g = $('#goPro'); if (g) g.onclick = () => showPaywall(); $('#settingsBtn').onclick = showSettings; }

/* ================= AUTH ================= */
function showAuth(mode) {
  tabbar.classList.add('hidden'); document.body.classList.add('full');
  mode = mode || (S.account.created ? 'login' : 'signup');
  render();
  function render() {
    const signup = mode === 'signup';
    app.innerHTML = `<div class="ob">
      <div class="brand"><span class="mark">G</span><span class="wm">Gambit</span></div>
      <div class="ob-hero" style="flex:0;padding:20px 0 8px"><h1 class="big serif">${signup ? 'Create your account' : 'Welcome back'}</h1><p class="lede">${signup ? 'Join free. Play, learn and track your rating.' : 'Log in to continue your progress.'}</p></div>
      <div class="seg" id="authSeg"><span class="thumb"></span><button data-s="signup" class="${signup ? 'on' : ''}">Sign up</button><button data-s="login" class="${!signup ? 'on' : ''}">Log in</button></div>
      ${signup ? `<div class="field"><label>Display name</label><input type="text" id="nm" maxlength="20" placeholder="e.g. Alex" value="${esc(S.account.name)}"></div>` : ''}
      <div class="field"><label>Email</label><input type="email" id="em" placeholder="you@example.com" autocomplete="email" value="${esc(S.account.email)}"></div>
      <div class="field"><label>Password</label><input type="text" id="pw" placeholder="At least 6 characters" autocomplete="off" style="-webkit-text-security:disc"></div>
      ${signup ? `<div class="field"><label>Confirm password</label><input type="text" id="pw2" placeholder="Repeat password" style="-webkit-text-security:disc"></div>
        <div class="field"><label>How well do you play?</label><div class="choices" id="sk">${[['new', 'New', '~400'], ['casual', 'Casual', '~800'], ['club', 'Club', '~1200'], ['strong', 'Strong', '~1600']].map(s => `<button class="chipbtn ${s[0] === 'casual' ? 'on' : ''}" data-s="${s[0]}">${s[1]}<span class="s2">${s[2]}</span></button>`).join('')}</div></div>
        <div class="field"><label>Pick your colour</label><div class="swatchrow" id="cols">${AV_COLORS.map(c => `<button class="swatch ${c === S.avatarColor ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>` : ''}
      <div class="ob-foot" style="margin-top:14px"><button class="btn accent block lg" id="go">${signup ? 'Create account' : 'Log in'} ${IC('arrowRight')}</button>
      <p style="text-align:center;color:var(--faint);font-size:12px">${S.settings.supabaseUrl ? 'Secured by your Supabase project.' : 'Your account is stored on this device. Add Supabase in Settings for cloud sync.'}</p></div></div>`;
    wireSeg($('#authSeg'), m => { mode = m; render(); });
    let skill = 'casual', color = S.avatarColor;
    const sk = $('#sk'); if (sk) sk.querySelectorAll('button').forEach(b => b.onclick = () => { skill = b.dataset.s; sk.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
    const cols = $('#cols'); if (cols) cols.querySelectorAll('button').forEach(b => b.onclick = () => { color = b.dataset.c; cols.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
    $('#go').onclick = () => signup ? doSignup() : doLogin();
    async function doSignup() {
      const name = $('#nm').value.trim(), email = $('#em').value.trim(), pw = $('#pw').value, pw2 = $('#pw2').value;
      if (!name) return toast('Enter a display name');
      if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email');
      if (pw.length < 6) return toast('Password needs 6+ characters');
      if (pw !== pw2) return toast('Passwords don\'t match');
      const { hash, salt } = await hashPw(pw);
      S.account = { email, name, created: true, hash, salt }; S.avatarColor = color;
      S.rating = { new: 400, casual: 800, club: 1200, strong: 1600 }[skill]; S.puzzleRating = S.rating;
      session.loggedIn = true; save(); beep('win'); proceedOnboarding();
    }
    async function doLogin() {
      const email = $('#em').value.trim(), pw = $('#pw').value;
      if (!S.account.created || email.toLowerCase() !== S.account.email.toLowerCase()) return toast('No account for that email on this device');
      const { hash } = await hashPw(pw, S.account.salt);
      if (hash !== S.account.hash) return toast('Incorrect password');
      session.loggedIn = true; save(); beep('win'); proceedOnboarding();
    }
  }
}
function proceedOnboarding() { if (!S.flags.sawSlides) return showSlides(); if (!S.flags.didTutorial) return showTutorial(); renderTabs(); go('home'); }

/* ================= SLIDES ================= */
function showSlides() {
  tabbar.classList.add('hidden'); document.body.classList.add('full');
  const SL = [
    { icon: 'swords', t: 'Grandmaster engine', p: 'Powered by Stockfish — play opponents at any rating from beginner to 2850, and they play like it.' },
    { icon: 'chart', t: 'Game Review', p: 'After every game, see each move graded and your accuracy, with the best move you missed.' },
    { icon: 'book', t: 'Learn & explore', p: 'Interactive courses and an opening explorer so you always know your plan.' },
    { icon: 'puzzle', t: 'Rated puzzles', p: 'A tactics ladder with your own puzzle rating that climbs as you solve.' },
    { icon: 'crown', t: 'Go Pro', p: 'Unlock every bot, all courses, the full master archive and the analysis tools.' },
  ];
  let i = 0;
  app.innerHTML = `<div class="ob">
    <div style="display:flex;justify-content:space-between;align-items:center"><div class="brand" style="margin:0"><span class="mark" style="width:34px;height:34px;font-size:20px">G</span></div><button class="btn ghost sm" id="skip">Skip</button></div>
    <div class="slides" id="slides">${SL.map(s => `<div class="slide"><div class="art">${IC(s.icon)}</div><h2 class="serif">${s.t}</h2><p>${s.p}</p></div>`).join('')}</div>
    <div class="dots" id="dots">${SL.map((_, k) => `<i class="${k === 0 ? 'on' : ''}"></i>`).join('')}</div>
    <div class="ob-foot"><button class="btn accent block lg" id="nextSlide">Next ${IC('arrowRight')}</button></div></div>`;
  const slides = $('#slides'), dots = [...$('#dots').children];
  const setDots = k => dots.forEach((d, j) => d.classList.toggle('on', j === k));
  const upd = () => { $('#nextSlide').innerHTML = i >= SL.length - 1 ? `Start tutorial ${IC('arrowRight')}` : `Next ${IC('arrowRight')}`; };
  slides.onscroll = () => { const k = Math.round(slides.scrollLeft / slides.clientWidth); if (k !== i) { i = k; setDots(i); upd(); } };
  $('#nextSlide').onclick = () => { if (i >= SL.length - 1) { S.flags.sawSlides = true; save(); return showTutorial(); } i++; slides.scrollTo({ left: i * slides.clientWidth, behavior: 'smooth' }); setDots(i); upd(); };
  $('#skip').onclick = () => { S.flags.sawSlides = true; save(); showTutorial(); };
}

/* ================= TUTORIAL ================= */
function showTutorial() {
  tabbar.classList.add('hidden'); document.body.classList.add('full');
  const STEPS = [
    { fen: null, prompt: ['Make your first move', 'Tap a piece to light up its moves, then tap a dot. Push one of your pawns forward.'], ok: m => m.piece.toUpperCase() === 'P', reply: true },
    { fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1', prompt: ['Win material', 'Black left a pawn hanging on e5. Capture it for free with your knight.'], ok: m => m.capture && m.piece.toUpperCase() === 'N', reply: false },
    { fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', prompt: ['Deliver checkmate', 'The black king is boxed in by its pawns. Find mate in one with your queen!'], ok: (m, after) => { const s = C.status(after); return s.over && s.reason === 'checkmate'; }, reply: false },
  ];
  let step = 0, state, board, done;
  function loadStep() { const s = STEPS[step]; state = s.fen ? C.fromFEN(s.fen) : C.newGame(); done = false; draw(); }
  function draw() {
    const s = STEPS[step];
    app.innerHTML = `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div><button class="btn ghost sm" id="skipTut">Skip</button></div>
      <div class="coach"><span class="ci">${IC('target')}</span><div><b>${esc(s.prompt[0])}</b><span>${esc(s.prompt[1])}</span></div></div>
      <div class="boardwrap"><div class="board" id="board"></div></div>
      <div class="progressdots">${STEPS.map((_, k) => `<i class="${k <= step ? 'on' : ''}"></i>`).join('')}</div>
      <p style="text-align:center;color:var(--faint);font-size:13px;margin-top:14px">Step ${step + 1} of ${STEPS.length}</p>`;
    board = Board($('#board'), () => state, { interactive: true, onMove });
    $('#skipTut').onclick = () => { S.flags.didTutorial = true; save(); renderTabs(); go('home'); };
  }
  function onMove(m) {
    if (done) return; const s = STEPS[step]; const after = C.clone(state); C.makeMove(after, m);
    if (!s.ok(m, after)) { beep('cap'); toast(step === 0 ? 'Try a pawn — the dots show its moves' : step === 1 ? 'Use your knight to take the e5 pawn' : 'Not mate — look again'); board.clear(); return; }
    C.makeMove(state, m); board.setLast(m); board.render(); beep(m.capture ? 'cap' : 'move'); done = true;
    if (s.reply) setTimeout(() => { const ms = C.legalMoves(state); if (ms.length) { const mv = ms[Math.floor(Math.random() * ms.length)]; C.makeMove(state, mv); board.setLast(mv); board.render(); } setTimeout(advance, 500); }, 350);
    else setTimeout(advance, 650);
  }
  function advance() {
    if (step < STEPS.length - 1) { step++; beep('check'); loadStep(); }
    else { S.flags.didTutorial = true; save(); beep('win');
      openSheet(`<div class="grab"></div><div style="text-align:center;padding:6px 0 4px"><div class="crown" style="width:56px;height:56px;margin:0 auto 10px;border-radius:16px;display:grid;place-items:center;background:linear-gradient(180deg,var(--gold-t),var(--gold));color:#2c2208">${IC('check')}</div>
        <h2 class="serif">You're ready, ${esc(S.account.name)}!</h2><p style="color:var(--muted)">Jump into a game, a lesson or a puzzle whenever you like.</p>
        <button class="btn accent block lg" id="enter" style="margin-top:16px">Enter Gambit ${IC('arrowRight')}</button></div>`,
        sh => sh.querySelector('#enter').onclick = () => { closeSheet(); renderTabs(); go('home'); });
    }
  }
  loadStep();
}

/* ================= HOME ================= */
const VIEWS = {};
VIEWS.home = () => {
  app.innerHTML = appbar(`
    <div class="hero"><div class="board-ghost"></div>
      <h1 class="serif">Ready to<br>play?</h1>
      <p>Your move, ${esc(S.account.name || 'player')}. Take on a bot, train tactics, or study a classic.</p>
      <div class="cta"><button class="btn accent xl block" id="quickPlay">${IC('bolt')} Quick play</button></div>
      <div class="cta" style="margin-top:10px"><button class="btn ghost block" id="pickBot">${IC('swords')} Choose opponent</button></div>
    </div>
    <div class="sect"><h2>Jump in</h2></div>
    <div class="quick">
      <button class="qcard c-cyan" data-go="puzzles"><span class="ib">${IC('puzzle')}</span><h3>Puzzles</h3><p>Rated tactics ladder</p></button>
      <button class="qcard c-orange" data-go="learn"><span class="ib">${IC('book')}</span><h3>Learn</h3><p>Openings, tactics & endgames</p></button>
      <button class="qcard c-purple" data-go="games"><span class="ib">${IC('trophy')}</span><h3>Masters</h3><p>Replay the legends</p></button>
      <button class="qcard c-lime" id="customBot"><span class="ib">${IC('sliders')}</span><h3>Custom Elo</h3><p>Any strength 100–2850</p></button>
    </div>
    <div class="sect"><h2>Opponents</h2><button class="link" id="allBots">All bots ${IC('arrowRight')}</button></div>
    <div class="list" id="botList"></div>
    ${isPro() ? '' : `<div class="sect"><h2>Gambit Pro</h2></div><button class="qcard feature" id="proCard"><span class="ib">${IC('crown')}</span><h3>Unlock everything</h3><p>All bots, all courses, the full master archive and Game Review.</p></button>`}
    <p style="text-align:center;color:var(--faint);font-size:12px;margin-top:18px">${SF && SF.available ? 'Stockfish engine ready' : 'Engine loading…'}</p>`);
  $('#botList').innerHTML = K.BOTS.slice(0, 5).map(botCardHTML).join('');
  $('#botList').querySelectorAll('[data-bot]').forEach(b => b.onclick = () => startBotFlow(b.dataset.bot));
  $('#quickPlay').onclick = () => startBotFlow(null, { elo: Math.max(300, Math.min(2000, S.rating)), name: 'Quick match' });
  $('#pickBot').onclick = $('#allBots').onclick = showBotPicker;
  $('#customBot').onclick = showCustomElo;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const pc = $('#proCard'); if (pc) pc.onclick = () => showPaywall();
  wireAppbar();
};
function botCardHTML(b) { const locked = b.tier === 'pro' && !isPro(); return `<button class="botcard" data-bot="${b.id}">${avatarHTML(b.name[0], botColor(b.elo))}<span class="mid"><span class="nm">${esc(b.name)} ${b.tier === 'pro' ? `<span class="tag-pro">${IC('crown')}PRO</span>` : ''}</span><span class="bl">${esc(b.style)}</span></span><span class="elo">${b.elo}<small>${locked ? 'LOCKED' : 'RATING'}</small></span></button>`; }
function showBotPicker() { openSheet(`<div class="grab"></div><h2 class="serif">Choose your opponent</h2><p style="color:var(--muted);margin:0 0 14px">Powered by Stockfish at each rating.</p><div class="list">${K.BOTS.map(botCardHTML).join('')}</div><button class="btn block" id="customElo2" style="margin-top:14px">${IC('sliders')} Custom Elo (100–2850)</button>`, sh => { sh.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => { closeSheet(); startBotFlow(b.dataset.bot); }); sh.querySelector('#customElo2').onclick = () => { closeSheet(); showCustomElo(); }; }); }
function showCustomElo() {
  let elo = Math.max(100, Math.min(2850, S.rating));
  openSheet(`<div class="grab"></div><h2 class="serif">Custom strength</h2><div style="text-align:center;margin:12px 0"><div class="slideval" id="ev">${elo}</div><div style="color:var(--muted);font-size:13px" id="evd"></div></div><input type="range" min="100" max="2850" step="50" value="${elo}" id="eloRange"><button class="btn accent block lg" id="startCustom" style="margin-top:16px">Continue ${IC('arrowRight')}</button>`,
    sh => { const r = sh.querySelector('#eloRange'); const desc = e => e < 600 ? 'Beginner' : e < 1000 ? 'Casual' : e < 1400 ? 'Club player' : e < 1800 ? 'Strong club' : e < 2200 ? 'Expert' : e < 2500 ? 'Master' : 'Grandmaster'; const upd = () => { elo = +r.value; sh.querySelector('#ev').textContent = elo; sh.querySelector('#evd').textContent = desc(elo); }; r.oninput = upd; upd(); sh.querySelector('#startCustom').onclick = () => { closeSheet(); startBotFlow(null, { elo, name: 'Elo ' + elo }); }; });
}
const TCS = [['none', 'Untimed', ''], ['1+0', 'Bullet', '1 min'], ['3+2', 'Blitz', '3|2'], ['5+0', 'Blitz', '5 min'], ['10+0', 'Rapid', '10 min'], ['15+10', 'Rapid', '15|10']];
function parseTC(k) { if (k === 'none') return null; const [b, i] = k.split('+').map(Number); return { base: b * 60, inc: i, key: k }; }
function startBotFlow(id, custom) {
  const b = id ? K.BOTS.find(x => x.id === id) : { name: custom.name, elo: custom.elo, tier: 'free', style: 'Custom-strength opponent.' };
  if (b.tier === 'pro' && needPro('Play ' + b.name + ' and every bot up to 2600')) return;
  let color = 'w', tc = S.timeControl;
  openSheet(`<div class="grab"></div><div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">${avatarHTML(b.name[0], botColor(b.elo), 'lg')}<div><h2 class="serif" style="margin:0">${esc(b.name)}</h2><div style="color:var(--muted)">Rated ${b.elo} · Stockfish</div></div></div>
    <div class="field"><label>Time control</label><div class="choices" id="tc">${TCS.map(t => `<button class="chipbtn ${t[0] === tc ? 'on' : ''}" data-t="${t[0]}">${t[1]}<span class="s2">${t[2] || '∞'}</span></button>`).join('')}</div></div>
    <div class="field"><label>You play</label><div class="choices" id="cp"><button class="chipbtn on" data-c="w">White</button><button class="chipbtn" data-c="b">Black</button><button class="chipbtn" data-c="r">Random</button></div></div>
    <button class="btn accent block lg" id="start">Start game</button>`,
    sh => {
      sh.querySelectorAll('#tc button').forEach(x => x.onclick = () => { tc = x.dataset.t; sh.querySelectorAll('#tc button').forEach(y => y.classList.toggle('on', y === x)); });
      sh.querySelectorAll('#cp button').forEach(x => x.onclick = () => { color = x.dataset.c; sh.querySelectorAll('#cp button').forEach(y => y.classList.toggle('on', y === x)); });
      sh.querySelector('#start').onclick = () => { closeSheet(); S.timeControl = tc; save(); startGame({ elo: b.elo, name: b.name, color: color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : color, tc: parseTC(tc) }); };
    });
}

/* ================= LIVE GAME ================= */
let G = null, gameToken = 0, clockTimer = null;
function stopClock() { if (clockTimer) { clearInterval(clockTimer); clockTimer = null; } }
function startGame(cfg) {
  stopClock(); gameToken++;
  G = { st: C.newGame(), cfg, you: cfg.color, history: [], lastMove: null, over: false, board: null, thinking: false, flip: cfg.color === 'b', token: gameToken,
    clock: cfg.tc ? { w: cfg.tc.base, b: cfg.tc.base } : null };
  renderGame();
  if (G.clock) startClockLoop();
  if (G.st.turn !== G.you) setTimeout(botTurn, 350);
}
function startClockLoop() {
  stopClock(); let last = Date.now();
  clockTimer = setInterval(() => {
    if (!G || G.over || !G.clock) return stopClock();
    const now = Date.now(), dt = (now - last) / 1000; last = now;
    G.clock[G.st.turn] -= dt;
    if (G.clock[G.st.turn] <= 0) { G.clock[G.st.turn] = 0; updateClocks(); const loser = G.st.turn; stopClock(); endGame(loser === 'w' ? '0-1' : '1-0', 'Time'); return; }
    updateClocks();
  }, 200);
}
const fmtClock = s => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60); const ss = s % 60; return m + ':' + String(ss).padStart(2, '0'); };
function updateClocks() { if (!G || !G.clock) return; const o = $('#clkOpp'), y = $('#clkYou'); if (o) { o.textContent = fmtClock(G.clock[G.you === 'w' ? 'b' : 'w']); o.classList.toggle('run', G.st.turn !== G.you && !G.over); } if (y) { y.textContent = fmtClock(G.clock[G.you]); y.classList.toggle('run', G.st.turn === G.you && !G.over); } }
function renderGame() {
  const oppClock = G.clock ? `<span class="clock" id="clkOpp">${fmtClock(G.clock[G.you === 'w' ? 'b' : 'w'])}</span>` : '';
  const youClock = G.clock ? `<span class="clock" id="clkYou">${fmtClock(G.clock[G.you])}</span>` : '';
  app.innerHTML = appbar(`
    <div class="gbar"><button class="iconbtn" id="backHome">${IC('back')}</button>
      <div class="who ${G.thinking ? 'thinking' : ''}">${avatarHTML(G.cfg.name[0], botColor(G.cfg.elo))}<div style="min-width:0"><div class="nm">${esc(G.cfg.name)} · ${G.cfg.elo}</div><div class="st" id="oppSt">${G.thinking ? 'Thinking' : 'Ready'}</div></div></div>${oppClock}</div>
    <div style="display:flex;gap:10px">${isPro() ? '<div class="evalbar"><div class="fill" id="evalFill" style="height:50%"></div></div>' : ''}<div class="boardwrap" style="flex:1"><div class="board" id="board"></div></div></div>
    <div class="gbar">${avatarHTML(initial(S.account.name), S.avatarColor)}<div style="flex:1;min-width:0"><div class="nm">${esc(S.account.name || 'You')} · ${S.rating}</div><div class="st">${G.you === 'w' ? 'White' : 'Black'}</div></div>${youClock}</div>
    <div id="openingName" class="opening-tag" style="display:none"></div>
    <div class="moves" id="moves"></div>
    <div class="controls">
      <button class="btn" id="cHint">${IC('bulb')}Hint</button><button class="btn" id="cBack">${IC('undo')}Takeback</button>
      <button class="btn" id="cFlip">${IC('flip')}Flip</button><button class="btn" id="cNew">${IC('refresh')}New</button>
      <button class="btn danger" id="cResign">${IC('flag')}Resign</button></div>`);
  G.board = Board($('#board'), () => G.st, { interactive: true, flip: G.flip, lastMove: G.lastMove, onMove: onYouMove });
  renderMoves(); updateEval(); updateClocks(); updateOpening();
  $('#backHome').onclick = () => go('home');
  $('#cFlip').onclick = () => { G.flip = !G.flip; G.board.setFlip(G.flip); };
  $('#cNew').onclick = () => startGame({ ...G.cfg, tc: G.cfg.tc });
  $('#cResign').onclick = () => { if (!G.over) endGame(G.you === 'w' ? '0-1' : '1-0', 'Resignation'); };
  $('#cBack').onclick = takeback; $('#cHint').onclick = hint;
  wireAppbar();
}
function applyMove(m) { const san = C.moveSAN(G.st, m); if (G.clock) G.clock[G.st.turn] += G.cfg.tc.inc; C.makeMove(G.st, m); G.history.push({ m, san }); G.lastMove = m; beep(m.capture ? 'cap' : C.inCheck(G.st, G.st.turn) ? 'check' : 'move'); }
function onYouMove(m) { if (G.over || G.st.turn !== G.you) return; applyMove(m); refreshGame(); if (checkOver()) return; setTimeout(botTurn, 250); }
function botTurn() {
  if (!G || G.over || G.st.turn === G.you) return;
  const tok = G.token; G.thinking = true; setOppStatus();
  const fen = C.toFEN(G.st);
  let mt; if (G.clock) { const t = G.clock[G.st.turn]; mt = Math.max(120, Math.min(900, t * 1000 / 40)); }
  SF.move(fen, G.cfg.elo, uci => {
    if (!G || G.token !== tok || G.over) return;
    let m = uciToMove(G.st, uci);
    if (!m) { const ms = C.legalMoves(G.st); if (!ms.length) { G.thinking = false; return checkOver(); } m = Bot.chooseMove(G.st, G.cfg.elo) || ms[0]; }
    G.thinking = false; applyMove(m); refreshGame(); checkOver();
  }, mt);
}
function setOppStatus() { const e = $('#oppSt'); if (e) { if (G.thinking) { e.innerHTML = 'Thinking <span class="dots3"><i></i><i></i><i></i></span>'; e.closest('.who').classList.add('thinking'); } else { e.textContent = G.over ? 'Game over' : 'Your move'; e.closest('.who').classList.remove('thinking'); } } }
function refreshGame() { if (G.board) { G.board.setLast(G.lastMove); G.board.render(); } renderMoves(); updateEval(); updateClocks(); updateOpening(); setOppStatus(); }
function renderMoves() { const el = $('#moves'); if (!el) return; if (!G.history.length) return (el.innerHTML = '<span style="color:var(--faint)">No moves yet — you\'re up.</span>'); let h = ''; for (let i = 0; i < G.history.length; i += 2) { h += `<span class="no">${i / 2 + 1}.</span><span class="mv">${esc(G.history[i].san)}</span>`; if (G.history[i + 1]) h += `<span class="mv">${esc(G.history[i + 1].san)}</span>`; } el.innerHTML = h; el.scrollTop = el.scrollHeight; }
function updateEval() { const f = $('#evalFill'); if (!f || !isPro()) return; SF.analyse(C.toFEN(G.st), r => { if (!f.isConnected) return; let cp = r.mate != null ? (r.mate > 0 ? 1200 : -1200) : (r.cp || 0); if (G.st.turn === 'b') cp = -cp; f.style.height = Math.max(2, Math.min(98, 50 + (cp / 1000) * 50)) + '%'; }, { movetime: 250 }); }
function updateOpening() { const el = $('#openingName'); if (!el) return; const name = detectOpening(G.history.map(h => h.san)); if (name) { el.style.display = ''; el.innerHTML = `${IC('book')} <b>${esc(name.name)}</b> <span style="color:var(--faint)">${name.eco}</span>`; } else el.style.display = 'none'; }
function checkOver() { const s = C.status(G.st); if (s.over) { endGame(s.result, s.reason[0].toUpperCase() + s.reason.slice(1)); return true; } return false; }
function endGame(result, reason) {
  if (G.over) return; G.over = true; stopClock(); setOppStatus();
  const youWon = (result === '1-0' && G.you === 'w') || (result === '0-1' && G.you === 'b'), draw = result === '1/2-1/2';
  beep(youWon ? 'win' : 'end');
  S.stats.gamesPlayed++; if (draw) S.stats.draws++; else if (youWon) S.stats.wins++; else S.stats.losses++;
  const exp = 1 / (1 + Math.pow(10, (G.cfg.elo - S.rating) / 400)), score = draw ? .5 : youWon ? 1 : 0;
  S.rating = Math.max(100, Math.round(S.rating + 24 * (score - exp))); save();
  const finished = { history: G.history.slice(), you: G.you, cfg: G.cfg };
  openSheet(`<div class="grab"></div><div style="text-align:center">
    <div class="crown" style="width:60px;height:60px;margin:4px auto 8px;border-radius:17px;display:grid;place-items:center;background:${draw ? 'var(--surface2)' : youWon ? 'linear-gradient(180deg,var(--gold-t),var(--gold))' : 'var(--surface2)'};color:${youWon ? '#2c2208' : 'var(--text)'}">${IC(draw ? 'flag' : youWon ? 'trophy' : 'flag')}</div>
    <h2 class="serif">${draw ? 'Draw' : youWon ? 'You won!' : 'You lost'}</h2><p style="color:var(--muted)">${esc(reason)} · ${result}</p>
    <div class="result-badge" style="margin:10px 0">${IC('star')} New rating: ${S.rating}</div>
    <div class="playerbar" style="margin-top:14px;flex-wrap:wrap"><button class="btn accent" id="review">${IC('chart')} Game Review</button><button class="btn" id="rematch">Rematch</button><button class="btn" id="homeAfter">Home</button></div></div>`,
    sh => { sh.querySelector('#rematch').onclick = () => { closeSheet(); startGame({ ...G.cfg }); }; sh.querySelector('#homeAfter').onclick = () => { closeSheet(); go('home'); }; sh.querySelector('#review').onclick = () => { if (needPro('Game Review & move-by-move analysis')) return; closeSheet(); gameReview(finished); }; });
}
function takeback() { if (!G || G.over || !G.history.length) return; stopClock(); const n = Math.max(0, G.history.length - (G.st.turn === G.you ? 2 : 1)); const hist = G.history.slice(0, n); gameToken++; G.token = gameToken; G.st = C.newGame(); G.history = []; for (const h of hist) C.makeMove(G.st, h.m); G.lastMove = hist.length ? hist[hist.length - 1].m : null; G.over = false; if (G.clock) { /* keep remaining time */ } renderGame(); if (G.clock) startClockLoop(); }
function hint() { if (!G || G.over || G.st.turn !== G.you) return; if (!isPro()) return showPaywall('In-game hints & the evaluation bar'); SF.analyse(C.toFEN(G.st), r => { const m = uciToMove(G.st, r.bestmove); if (m) toast('Try ' + C.moveSAN(G.st, m)); }, { movetime: 500 }); }

/* ================= GAME REVIEW ================= */
function gameReview(fin) {
  // rebuild positions
  const states = [C.newGame()], moves = [];
  for (const h of fin.history) { const prev = C.clone(states[states.length - 1]); const m = C.moveFromSAN(prev, h.san); C.makeMove(prev, m); states.push(prev); moves.push({ san: h.san, m }); }
  const N = fin.history.length;
  const evalBefore = new Array(N + 1).fill(null); // cp white-POV at each position
  const tags = new Array(N).fill(null);
  let analysed = 0;
  document.body.classList.add('full'); tabbar.classList.add('hidden');
  app.innerHTML = `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div><button class="btn ghost sm" id="rvClose">Close</button></div>
    <div class="coach"><span class="ci">${IC('chart')}</span><div><b>Game Review</b><span id="rvProg">Analysing… 0/${N}</span></div></div>
    <div class="revbar" id="revbar"><div class="revbar-fill" id="revFill" style="width:0%"></div></div>`;
  $('#rvClose').onclick = () => go('home');
  // analyse each position sequentially
  function whitePov(r) { let cp = r.mate != null ? (r.mate > 0 ? 1500 : -1500) : (r.cp || 0); return cp; }
  function step(i) {
    if (i > N) return finish();
    SF.analyse(C.toFEN(states[i]), r => {
      // r.cp is from side-to-move POV at states[i]
      let cp = whitePov(r); if (states[i].turn === 'b') cp = -cp; evalBefore[i] = cp;
      analysed++; const pr = $('#rvProg'); if (pr) pr.textContent = `Analysing… ${Math.min(analysed, N)}/${N}`; const rf = $('#revFill'); if (rf) rf.style.width = (100 * analysed / (N + 1)) + '%';
      step(i + 1);
    }, { movetime: 220 });
  }
  function classify(loss, i) {
    // loss in cp from the mover's perspective (>=0)
    if (loss <= 10) return ['Best', 'best']; if (loss <= 30) return ['Great', 'good']; if (loss <= 70) return ['Good', 'good'];
    if (loss <= 130) return ['Inaccuracy', 'inac']; if (loss <= 300) return ['Mistake', 'mist']; return ['Blunder', 'blun'];
  }
  function finish() {
    let accSum = { w: 0, b: 0 }, accN = { w: 0, b: 0 }, counts = {};
    for (let i = 0; i < N; i++) {
      const mover = states[i].turn; // w or b
      const before = evalBefore[i], after = evalBefore[i + 1];
      if (before == null || after == null) continue;
      // loss from mover POV
      const beforeM = mover === 'w' ? before : -before, afterM = mover === 'w' ? after : -after;
      const loss = Math.max(0, beforeM - afterM);
      const [label, cls] = classify(loss, i); tags[i] = { label, cls, loss };
      counts[label] = (counts[label] || 0) + 1;
      const acc = Math.max(0, 100 - loss / 3); accSum[mover] += Math.min(100, acc); accN[mover]++;
    }
    const yourAcc = accN[fin.you] ? Math.round(accSum[fin.you] / accN[fin.you]) : 100;
    showReview(0, yourAcc, counts);
  }
  function showReview(ptr, yourAcc, counts) {
    function draw() {
      app.innerHTML = `<div class="appbar"><div class="wordmark"><span class="g">G</span>ambit</div><div class="sp"></div><button class="btn ghost sm" id="rvClose2">Close</button></div>
        <div class="revsum"><div class="revacc"><div class="v">${yourAcc}%</div><div class="l">Your accuracy</div></div>
          <div class="revcounts">${['Best', 'Great', 'Good', 'Inaccuracy', 'Mistake', 'Blunder'].filter(l => counts[l]).map(l => `<span class="rc rc-${l.toLowerCase().slice(0, 4)}">${counts[l]} ${l}</span>`).join('')}</div></div>
        <div class="boardwrap"><div class="board" id="board"></div></div>
        <div class="annot" id="rvAnnot"></div>
        <div class="playerbar"><button class="btn" id="first">${IC('first')}</button><button class="btn" id="prev">${IC('prev')}</button><button class="btn accent" id="next">${IC('next')}</button><button class="btn" id="last">${IC('last')}</button></div>`;
      Board($('#board'), () => states[ptr], { interactive: false, lastMove: ptr > 0 ? moves[ptr - 1].m : null });
      const an = $('#rvAnnot');
      if (ptr === 0) an.innerHTML = `<div class="meta">START</div><div class="body">Step through to see every move graded.</div>`;
      else { const t = tags[ptr - 1]; const mv = moves[ptr - 1]; const bestU = null; an.innerHTML = `<div class="meta">MOVE ${Math.ceil(ptr / 2)}${ptr % 2 ? '.' : '…'} ${esc(mv.san)}</div><div class="body"><span class="rc rc-${t ? t.cls : 'good'}" style="margin-right:8px">${t ? t.label : '—'}</span>${t && t.loss > 40 ? 'You lost about ' + (t.loss / 100).toFixed(1) + ' pawns of advantage here.' : 'Solid move.'}</div>`; }
      $('#rvClose2').onclick = () => go('home');
      $('#next').onclick = () => { if (ptr < N) { ptr++; draw(); } };
      $('#prev').onclick = () => { if (ptr > 0) { ptr--; draw(); } };
      $('#first').onclick = () => { ptr = 0; draw(); };
      $('#last').onclick = () => { ptr = N; draw(); };
    }
    draw();
  }
  step(0);
}

/* ================= LEARN ================= */
VIEWS.learn = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Learn</h1><p>Build your foundations step by step.</p></div>
    <div class="seg" id="seg"><span class="thumb"></span><button data-s="openings" class="on">Openings</button><button data-s="explorer">Explorer</button><button data-s="tactics">Tactics</button><button data-s="endgames">Endgames</button></div>
    <div id="learnBody"></div>`);
  wireAppbar(); wireSeg($('#seg'), learnBody); learnBody('openings');
};
function learnBody(s) {
  const el = $('#learnBody');
  if (s === 'openings') el.innerHTML = `<div class="list">${K.OPENINGS.map(o => rowCard(o.name, `${o.eco} · ${o.line.length} moves`, o.idea, o.tier, 'op:' + o.id)).join('')}</div>`;
  else if (s === 'explorer') { openingExplorer(el); return; }
  else if (s === 'tactics') el.innerHTML = `<div class="list">${K.MOTIFS.map(m => rowCard(m.name, 'Tactical motif', m.text.slice(0, 88) + '…', m.tier, 'mo:' + m.id)).join('')}</div>`;
  else el.innerHTML = `<div class="list">${K.ENDGAMES.map(e => rowCard(e.name, e.goal, e.idea.slice(0, 88) + '…', e.tier, 'eg:' + e.id)).join('')}</div>`;
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openLearn(b.dataset.open));
}
function rowCard(title, sub, body, tier, open) { const locked = tier === 'pro' && !isPro(); return `<button class="rowcard" data-open="${open}"><div class="top"><h3>${esc(title)}</h3>${tier === 'pro' ? `<span class="tag-pro">${IC('crown')}PRO</span>` : `<span class="chip">${esc(sub)}</span>`}</div><p class="sub">${esc(body)}</p>${locked ? `<div class="chiprow"><span class="chip">${IC('lock')} Unlock with Pro</span></div>` : (tier === 'pro' ? `<div class="chiprow"><span class="chip">${esc(sub)}</span></div>` : '')}</button>`; }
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
      <div class="boardwrap"><div class="board" id="board"></div></div><div class="annot" id="annot"></div>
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
    const fb = ptr === cfg.line.length ? 'End of the line. Replay it until the ideas stick.' : ptr === 0 ? '' : `${cfg.line[ptr - 1]} played. Tap Next to continue.`;
    an.innerHTML = `<div class="meta">${ptr === 0 ? 'OVERVIEW' : 'MOVE ' + moveNo} · ${ptr}/${cfg.line.length}</div><div class="body">${esc(txt || fb)}</div>`;
    if (ptr === cfg.line.length && cfg.kind && cfg.kind.startsWith('lesson:')) { const lid = cfg.kind.split(':')[1]; if (!S.stats.lessonsDone.includes(lid)) { S.stats.lessonsDone.push(lid); save(); } }
  }
  view();
}
function startEndgame(e) { const you = C.fromFEN(e.fen).turn; startGame({ elo: 1900, name: e.name, color: you, tc: null, fen: e.fen }); setTimeout(() => toast(e.goal), 400); }

/* opening book for detection + explorer */
function detectOpening(sans) {
  if (!sans.length) return null;
  let best = null;
  for (const o of K.OPENINGS) { let n = 0; for (; n < sans.length && n < o.line.length; n++) if (sans[n] !== o.line[n]) break; if (n === sans.length && n > 0) { if (!best || n > best.n) best = { name: o.name, eco: o.eco, n }; } }
  return best;
}
function openingExplorer(el) {
  let path = []; // san moves chosen
  function draw() {
    const st = C.newGame(); for (const s of path) C.makeMove(st, C.moveFromSAN(st, s));
    // available book moves at this path
    const nexts = {};
    for (const o of K.OPENINGS) { let match = true; for (let i = 0; i < path.length; i++) if (o.line[i] !== path[i]) { match = false; break; } if (match && o.line[path.length]) { const mv = o.line[path.length]; (nexts[mv] = nexts[mv] || []).push(o.name); } }
    const named = detectOpening(path);
    el.innerHTML = `<div class="boardwrap"><div class="board" id="exBoard"></div></div>
      <div class="annot"><div class="meta">OPENING EXPLORER</div><div class="body">${named ? `<b>${esc(named.name)}</b> <span style="color:var(--faint)">${named.eco}</span>` : 'Starting position — pick a move to explore.'}</div></div>
      <div class="list" style="margin-top:12px">${Object.keys(nexts).length ? Object.entries(nexts).map(([mv, names]) => `<button class="rowcard bookmv" data-mv="${esc(mv)}"><div class="top"><h3>${esc(mv)}</h3><span class="chip">${names.length} line${names.length > 1 ? 's' : ''}</span></div><p class="sub">${esc([...new Set(names)].join(' · '))}</p></button>`).join('') : '<div class="empty">End of book here. Go back to try another path.</div>'}</div>
      <div class="playerbar" style="margin-top:12px"><button class="btn" id="exBack" ${path.length ? '' : 'disabled'}>${IC('prev')} Back</button><button class="btn" id="exReset">${IC('refresh')} Reset</button></div>`;
    Board($('#exBoard'), () => { const s = C.newGame(); let lm = null; for (const mv of path) { const m = C.moveFromSAN(s, mv); lm = m; C.makeMove(s, m); } return s; }, { interactive: false, lastMove: (() => { const s = C.newGame(); let lm = null; for (const mv of path) { const m = C.moveFromSAN(s, mv); lm = m; C.makeMove(s, m); } return lm; })() });
    el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { path.push(b.dataset.mv); draw(); });
    $('#exBack').onclick = () => { path.pop(); draw(); };
    $('#exReset').onclick = () => { path = []; draw(); };
  }
  draw();
}

/* ================= PUZZLES (rated ladder) ================= */
let PZ = null;
function puzzlePool() { const curated = K.PUZZLES.filter(p => p.tier === 'free' || isPro()); return curated.concat(PACK); }
function pickPuzzle() { const pool = puzzlePool(); const r = S.puzzleRating; const near = pool.filter(p => Math.abs(p.rating - r) <= 250); const from = near.length ? near : pool; return from[Math.floor(Math.random() * from.length)]; }
VIEWS.puzzles = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Puzzle Ladder</h1><p>Solve to climb. Puzzle rating moves with every attempt.</p></div>
    <div class="statgrid" style="margin-bottom:14px"><div class="stat"><div class="v" id="prat">${S.puzzleRating}</div><div class="l">Puzzle rating</div></div><div class="stat"><div class="v">${S.stats.puzzleStreak}</div><div class="l">Streak</div></div><div class="stat"><div class="v">${S.stats.puzzlesSolved}</div><div class="l">Solved</div></div></div>
    <div id="pzBody"></div>`);
  wireAppbar(); loadPuzzle(pickPuzzle());
};
function loadPuzzle(p) { PZ = { p, st: C.fromFEN(p.fen), step: 0, solved: false, failed: false, lastMove: null, board: null, youTurn: C.fromFEN(p.fen).turn, scored: false }; drawPuzzle(); }
function drawPuzzle() {
  const p = PZ.p;
  $('#pzBody').innerHTML = `<div class="gbar"><span class="av" style="background:linear-gradient(145deg,var(--accent-t),var(--accent))">${IC('puzzle')}</span><div><div class="nm">${PZ.st.turn === 'w' ? 'White' : 'Black'} to move</div><div class="st">Rated ~${p.rating} · ${esc(p.theme)}</div></div></div>
    <div class="boardwrap"><div class="board" id="board"></div></div>
    <div class="annot" id="pstat"><div class="meta">PUZZLE</div><div class="body">Find the best move for ${PZ.st.turn === 'w' ? 'White' : 'Black'}.</div></div>
    <div class="playerbar"><button class="btn" id="pHint">${IC('bulb')} Hint</button><button class="btn" id="pNext">Skip ${IC('next')}</button></div>`;
  PZ.board = Board($('#board'), () => PZ.st, { interactive: true, flip: PZ.youTurn === 'b', lastMove: PZ.lastMove, onMove: onPuzzleMove });
  $('#pHint').onclick = () => setStat('HINT', p.hint || (p.theme.indexOf('mate') > -1 ? 'Look for a forcing check.' : 'Look for checks, captures and threats.'));
  $('#pNext').onclick = () => { if (!PZ.solved && !PZ.failed) scorePuzzle(false); loadPuzzle(pickPuzzle()); };
}
function setStat(meta, body, color) { const el = $('#pstat'); if (el) el.innerHTML = `<div class="meta">${esc(meta)}</div><div class="body" style="${color ? 'color:' + color : ''}">${esc(body)}</div>`; }
function scorePuzzle(solved) {
  if (PZ.scored) return; PZ.scored = true;
  const E = 1 / (1 + Math.pow(10, (PZ.p.rating - S.puzzleRating) / 400));
  S.puzzleRating = Math.max(100, Math.round(S.puzzleRating + 32 * ((solved ? 1 : 0) - E)));
  if (solved) { S.stats.puzzlesSolved++; S.stats.puzzleStreak++; S.stats.bestPuzzle = Math.max(S.stats.bestPuzzle, S.stats.puzzleStreak); } else S.stats.puzzleStreak = 0;
  save(); const pr = $('#prat'); if (pr) pr.textContent = S.puzzleRating;
}
function onPuzzleMove(m) {
  if (PZ.solved || PZ.failed) return;
  const sols = PZ.p.solution;
  if (PZ.p.oneMove) {
    const ok = sols.some(s => { const w = C.moveFromSAN(PZ.st, s); return w && w.from === m.from && w.to === m.to && (!w.promo || !m.promo || w.promo.toUpperCase() === m.promo.toUpperCase()); });
    if (!ok) { beep('cap'); PZ.failed = true; scorePuzzle(false); setStat('NOT QUITE', 'That is not the key move. New puzzle rating: ' + S.puzzleRating, 'var(--red)'); const b = $('#pNext'); b.innerHTML = `Next puzzle ${IC('next')}`; b.classList.add('accent'); PZ.board.clear(); return; }
    C.makeMove(PZ.st, m); PZ.lastMove = m; PZ.board.setLast(m); PZ.board.render(); beep('check'); return puzzleSolved();
  }
  const want = C.moveFromSAN(PZ.st, sols[PZ.step]);
  if (!want || m.from !== want.from || m.to !== want.to || (want.promo && m.promo && want.promo.toUpperCase() !== m.promo.toUpperCase())) { beep('cap'); PZ.failed = true; scorePuzzle(false); setStat('NOT QUITE', 'Not the key move. New puzzle rating: ' + S.puzzleRating, 'var(--red)'); const b = $('#pNext'); b.innerHTML = `Next puzzle ${IC('next')}`; b.classList.add('accent'); PZ.board.clear(); return; }
  C.makeMove(PZ.st, want); PZ.lastMove = want; PZ.step++; beep('move'); PZ.board.setLast(want); PZ.board.render();
  if (PZ.step >= sols.length) return puzzleSolved();
  setTimeout(() => { const opp = C.moveFromSAN(PZ.st, sols[PZ.step]); if (opp) { C.makeMove(PZ.st, opp); PZ.lastMove = opp; PZ.step++; beep('move'); PZ.board.setLast(opp); PZ.board.render(); } if (PZ.step >= sols.length) puzzleSolved(); else setStat('GOOD', 'Keep going.', 'var(--green)'); }, 350);
}
function puzzleSolved() { PZ.solved = true; scorePuzzle(true); beep('win'); setStat('SOLVED ✓', 'Well done! Puzzle rating: ' + S.puzzleRating, 'var(--green)'); const b = $('#pNext'); b.innerHTML = `Next puzzle ${IC('next')}`; b.classList.add('accent'); }

/* ================= MASTERS ================= */
VIEWS.games = () => {
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Masterclass</h1><p>Replay the greatest games ever played, with coaching notes.</p></div>
    <div class="list">${K.GAMES.map(g => `<button class="rowcard" data-g="${g.id}"><div class="top"><h3>${esc(g.white)} vs ${esc(g.black)}</h3>${g.tier === 'pro' && !isPro() ? `<span class="tag-pro">${IC('crown')}PRO</span>` : `<span class="chip">${g.year}</span>`}</div><p class="sub">${esc(g.summary)}</p><div class="chiprow"><span class="chip">${esc(g.event)}</span><span class="chip">${g.result}</span><span class="chip">${g.line.length} moves</span></div></button>`).join('')}</div>`);
  wireAppbar();
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = K.GAMES.find(x => x.id === b.dataset.g); if (g.tier === 'pro' && needPro('The full master game archive')) return; linePlayer({ title: `${g.white} – ${g.black}`, sub: `${g.event} ${g.year}`, intro: g.summary, line: g.line, comments: g.comments, kind: 'game:' + g.id, from: 'games' }); });
};

/* ================= PROFILE ================= */
VIEWS.profile = () => {
  const st = S.stats, total = st.gamesPlayed || 1;
  app.innerHTML = appbar(`<div class="screen-head"><h1 class="serif">Profile</h1></div>
    <div class="botcard" style="margin-bottom:16px">${avatarHTML(initial(S.account.name), S.avatarColor, 'lg')}<span class="mid"><span class="nm">${esc(S.account.name || 'You')} ${isPro() ? `<span class="tag-pro">${IC('crown')}PRO</span>` : ''}</span><span class="bl">${esc(S.account.email || '')}</span></span></div>
    <div class="statgrid">
      <div class="stat"><div class="v">${S.rating}</div><div class="l">Rating</div></div>
      <div class="stat"><div class="v">${S.puzzleRating}</div><div class="l">Puzzles</div></div>
      <div class="stat"><div class="v">${st.gamesPlayed}</div><div class="l">Games</div></div>
      <div class="stat"><div class="v">${Math.round(st.wins / total * 100)}%</div><div class="l">Win rate</div></div>
      <div class="stat"><div class="v">${st.bestPuzzle}</div><div class="l">Best streak</div></div>
      <div class="stat"><div class="v">${st.lessonsDone.length}</div><div class="l">Lessons</div></div></div>
    <div class="sect"><h2>Record</h2></div><div class="note">Wins ${st.wins} · Losses ${st.losses} · Draws ${st.draws}</div>
    ${isPro() ? `<div class="note" style="margin-top:12px">${IC('check')} Gambit Pro is active — every feature is unlocked.</div>` : `<button class="btn gold block lg" id="profPro" style="margin-top:14px">${IC('crown')} Upgrade to Pro</button>`}
    <button class="btn block" id="installBtn" style="margin-top:10px">${IC('install')} Install as an app</button>
    <button class="btn block ghost" id="openSettings" style="margin-top:10px">${IC('gear')} Settings</button>
    <button class="btn block ghost" id="logoutBtn" style="margin-top:10px">Log out</button>
    <button class="btn block ghost danger" id="resetBtn" style="margin-top:10px">Delete account & data</button>`);
  wireAppbar();
  const pp = $('#profPro'); if (pp) pp.onclick = () => showPaywall();
  $('#openSettings').onclick = showSettings; $('#installBtn').onclick = showInstall;
  $('#logoutBtn').onclick = () => { session.loggedIn = false; S.settings.remember = false; save(); showAuth('login'); };
  $('#resetBtn').onclick = () => { if (confirm('Delete your account and all progress on this device?')) { S = structuredClone(DEFAULT); try { localStorage.removeItem(DKEY); } catch (e) {} session.loggedIn = false; boot(); } };
};

/* ================= PAYWALL ================= */
function showPaywall(highlight) {
  const feats = [['swords', 'Every bot, every rating', 'All ten Stockfish bots up to 2600, plus any custom strength from 100 to 2850.'], ['chart', 'Game Review & analysis', 'Every move graded, your accuracy, and the live evaluation bar + hints.'], ['book', 'All courses', 'The complete opening repertoire, every tactics motif and the endgame trainers.'], ['trophy', 'Full master archive', 'Study every annotated grandmaster classic, move by move.'], ['puzzle', 'Everything unlocked', 'No limits, across the whole app.']];
  const canBuy = S.settings.stripeButtonId && S.settings.stripeKey;
  openSheet(`<div class="grab"></div><div class="prohead"><div class="crown">${IC('crown')}</div><h2 class="serif">Gambit Pro</h2><p>${highlight ? esc(highlight) : 'Unlock the full experience'}</p></div>
    ${feats.map(f => `<div class="feat"><span class="fi">${IC(f[0])}</span><div><b>${f[1]}</b><span>${f[2]}</span></div></div>`).join('')}
    <div class="price"><span class="amt">${esc(S.settings.priceLabel.split('/')[0].trim())}</span> <span class="per">/ ${esc((S.settings.priceLabel.split('/')[1] || 'month').trim())}</span></div>
    <div id="buyArea"></div><button class="btn block ghost" id="haveCode" style="margin-top:10px">I have an unlock code</button>
    <p style="color:var(--faint);font-size:12px;text-align:center;margin-top:10px">Payments processed securely by Stripe. Cancel anytime.</p>`,
    sh => { const area = sh.querySelector('#buyArea'); if (canBuy) mountStripe(area); else { area.innerHTML = `<div class="note">Checkout isn't connected yet. The owner can add Stripe in <b>Settings → Pro & payments</b>.<button class="btn sm gold block" id="ownerUnlock" style="margin-top:10px">${IC('crown')} Owner: unlock now</button></div>`; sh.querySelector('#ownerUnlock').onclick = askCode; } sh.querySelector('#haveCode').onclick = askCode; });
}
function mountStripe(area) { if (S.settings.stripeLink) { area.innerHTML = `<a class="btn accent block lg" href="${esc(S.settings.stripeLink)}" target="_blank" rel="noopener">Subscribe with Stripe ${IC('arrowRight')}</a><button class="btn block ghost" id="afterPay" style="margin-top:8px">I've paid — enter my code</button>`; area.querySelector('#afterPay').onclick = askCode; return; } if (!document.getElementById('stripeBuyScript')) { const sc = document.createElement('script'); sc.id = 'stripeBuyScript'; sc.async = true; sc.src = 'https://js.stripe.com/v3/buy-button.js'; document.head.appendChild(sc); } area.innerHTML = `<stripe-buy-button buy-button-id="${esc(S.settings.stripeButtonId)}" publishable-key="${esc(S.settings.stripeKey)}"></stripe-buy-button>`; }
function askCode() { openSheet(`<div class="grab"></div><h2 class="serif">Unlock Pro</h2><p style="color:var(--muted)">Enter the code from your Stripe receipt, or the owner master code.</p><div class="field"><input type="text" id="codeInput" placeholder="Unlock code" autocapitalize="characters"></div><button class="btn accent block lg" id="applyCode">Unlock</button>`, sh => sh.querySelector('#applyCode').onclick = () => { const v = sh.querySelector('#codeInput').value.trim().toUpperCase(); if (v === OWNER_CODE || (S.settings.unlockCode && v === String(S.settings.unlockCode).toUpperCase())) { S.pro = true; save(); closeSheet(); toast('Gambit Pro unlocked 🎉'); go(current); } else toast('That code was not recognised'); }); }

/* ================= SETTINGS ================= */
function showSettings() {
  const sw = (id, on) => `<span class="sw ${on ? 'on' : ''}" id="${id}"></span>`;
  openSheet(`<div class="grab"></div><h2 class="serif">Settings</h2>
    <div class="field"><label>Board theme</label><div class="choices" id="boardTheme">${[['green', 'Green'], ['walnut', 'Walnut'], ['blue', 'Blue'], ['slate', 'Slate'], ['neon', 'Neon'], ['classic', 'Classic']].map(([v, l]) => `<button class="chipbtn ${S.settings.board === v ? 'on' : ''}" data-b="${v}">${l}</button>`).join('')}</div></div>
    <div class="switch"><span>Sound effects</span>${sw('soundTog', S.settings.sound)}</div>
    <div class="switch"><span>Show coordinates</span>${sw('coordTog', S.settings.coords)}</div>
    <div class="switch"><span>Stay logged in on this device</span>${sw('remTog', S.settings.remember)}</div>
    <div class="sect"><h2>Cloud sync (Supabase)</h2></div><p style="color:var(--muted);font-size:13px;margin-top:0">Optional. Add a free Supabase project to turn on real cloud accounts that sync across devices.</p>
    <div class="field"><label>Supabase URL</label><input type="text" id="sbUrl" placeholder="https://xxx.supabase.co" value="${esc(S.settings.supabaseUrl)}"></div>
    <div class="field"><label>Supabase anon key</label><input type="text" id="sbKey" placeholder="eyJ…" value="${esc(S.settings.supabaseKey)}"></div>
    <div class="sect"><h2>Pro &amp; payments</h2></div><p style="color:var(--muted);font-size:13px;margin-top:0">Owner only. Paste a Stripe Buy Button or Payment Link. Stays on this device.</p>
    <div class="field"><label>Stripe publishable key</label><input type="text" id="skKey" placeholder="pk_live_…" value="${esc(S.settings.stripeKey)}"></div>
    <div class="field"><label>Stripe Buy Button ID</label><input type="text" id="skBtn" placeholder="buy_btn_…" value="${esc(S.settings.stripeButtonId)}"></div>
    <div class="field"><label>…or a Payment Link URL</label><input type="text" id="skLink" placeholder="https://buy.stripe.com/…" value="${esc(S.settings.stripeLink)}"></div>
    <div class="field"><label>Price label</label><input type="text" id="skPrice" value="${esc(S.settings.priceLabel)}"></div>
    <div class="field"><label>Customer unlock code</label><input type="text" id="skCode" value="${esc(S.settings.unlockCode || '')}"></div>
    <button class="btn accent block lg" id="saveSettings">Save</button><button class="btn block ghost" id="aboutBtn" style="margin-top:10px">About Gambit</button>`,
    sh => {
      sh.querySelectorAll('#boardTheme button').forEach(b => b.onclick = () => { S.settings.board = b.dataset.b; applyBoardTheme(); sh.querySelectorAll('#boardTheme button').forEach(x => x.classList.toggle('on', x === b)); save(); });
      const t = (id, k) => { const e = sh.querySelector('#' + id); e.onclick = () => { S.settings[k] = !S.settings[k]; e.classList.toggle('on', S.settings[k]); save(); if (k === 'coords' && G && G.board) G.board.render(); }; };
      t('soundTog', 'sound'); t('coordTog', 'coords'); t('remTog', 'remember');
      sh.querySelector('#saveSettings').onclick = () => { S.settings.supabaseUrl = sh.querySelector('#sbUrl').value.trim(); S.settings.supabaseKey = sh.querySelector('#sbKey').value.trim(); S.settings.stripeKey = sh.querySelector('#skKey').value.trim(); S.settings.stripeButtonId = sh.querySelector('#skBtn').value.trim(); S.settings.stripeLink = sh.querySelector('#skLink').value.trim(); S.settings.priceLabel = sh.querySelector('#skPrice').value.trim() || '£6.99 / month'; S.settings.unlockCode = sh.querySelector('#skCode').value.trim(); save(); closeSheet(); toast('Settings saved'); };
      sh.querySelector('#aboutBtn').onclick = showAbout;
    });
}
function showAbout() { openSheet(`<div class="grab"></div><h2 class="serif">About Gambit</h2><p style="line-height:1.7">Gambit is a chess coaching app: play the <b>Stockfish</b> engine at any strength, review your games, solve rated puzzles, study openings and endgames, and replay the greatest games in history.</p><p style="line-height:1.7;color:var(--muted)">The board, rules and engine run on your device and work offline. Stockfish is free software under the GPLv3 (see engine/LICENSE-stockfish.txt). Famous games are historical fact, annotated for study. Gambit is independent and not affiliated with any player, coach or other chess product.</p>`); }
function showInstall() { openSheet(`<div class="grab"></div><h2 class="serif">Install Gambit</h2><p style="line-height:1.7"><b>iPhone / iPad:</b> open in <b>Safari</b> → <b>Share</b> → <b>Add to Home Screen</b>.</p><p style="line-height:1.7"><b>Android / Chrome:</b> menu → <b>Install app</b>.</p><div class="note">Want a real App Store build (<code>.ipa</code>)? Wrap this with Capacitor in Xcode on a Mac — see <code>BUILD-IPA.md</code>.</div>`); }
function applyBoardTheme() { const b = S.settings.board; if (b === 'green' || !b) document.documentElement.removeAttribute('data-board'); else document.documentElement.dataset.board = b; }

/* ---------- boot ---------- */
function boot() {
  // one-time: move existing installs to the new vivid green board
  if (!S.flags.v3theme) { if (S.settings.board === 'walnut') S.settings.board = 'green'; S.flags.v3theme = true; save(); }
  applyBoardTheme();
  if (!S.account.created) return showAuth('signup');
  if (!session.loggedIn) { if (S.settings.remember) session.loggedIn = true; else return showAuth('login'); }
  if (!S.flags.sawSlides) return showSlides();
  if (!S.flags.didTutorial) return showTutorial();
  renderTabs(); go('home');
}
boot();
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
