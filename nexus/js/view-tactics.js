/* NEXUS — Tactics: rated puzzle ladder, motif trainer, endgame trainer, blindfold. */
(function () {
'use strict';
const NX = window.NX, S = window.Store, C = window.Chess, SF = window.SF, IC = window.IC;
const PACK = window.PUZZLE_PACK || [];

let ttab = 'puzzles', themeFilter = 'all';

NX.view('tactics', (host, param, opts) => {
  opts = opts || {};
  if (opts.daily) ttab = 'puzzles';
  host.appendChild(NX.h(NX.pageHeader('Tactics Trainer', 'Tactics', `Sharpen your eye on ${PACK.length} engine-verified puzzles, learn the motifs, and drill endgames.`)));
  host.appendChild(NX.h(`<div><div class="seg gold" id="tTab" style="margin-bottom:18px;flex-wrap:wrap">
    <button data-t="puzzles" class="${ttab === 'puzzles' ? 'on' : ''}">${IC('puzzle')} Puzzles</button>
    <button data-t="motifs" class="${ttab === 'motifs' ? 'on' : ''}">${IC('bolt')} Motifs</button>
    <button data-t="endgames" class="${ttab === 'endgames' ? 'on' : ''}">${IC('dumbbell')} Endgames</button>
    <button data-t="blindfold" class="${ttab === 'blindfold' ? 'on' : ''}">${IC('blind')} Blindfold</button>
  </div><div id="tBody"></div></div>`));
  NX.on(host, 'click', '#tTab button', (e, t) => { ttab = t.dataset.t; paint(host, {}); });
  paint(host, opts);
});
function paint(host, opts) {
  let body = host.querySelector('#tBody'); const fresh = body.cloneNode(false); body.replaceWith(fresh); body = fresh;
  if (ttab === 'puzzles') renderPuzzles(body, opts);
  else if (ttab === 'motifs') renderMotifs(body);
  else if (ttab === 'endgames') renderEndgames(body);
  else renderBlindfold(body);
}

/* ============================================================ puzzle ladder */
function pickPuzzle(daily) {
  if (daily) { const d = new Date().toISOString().slice(0, 10); let hsh = 0; for (const ch of d) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0; return PACK[hsh % PACK.length]; }
  const r = S.state.puzzle.rating;
  let pool = PACK.filter(p => (themeFilter === 'all' || p.theme === themeFilter) && Math.abs(p.rating - r) < 300);
  if (!pool.length) pool = PACK.filter(p => themeFilter === 'all' || p.theme === themeFilter);
  if (!pool.length) pool = PACK;
  return pool[Math.floor(Math.random() * pool.length)];
}
function renderPuzzles(body, opts) {
  const p = S.state.puzzle;
  body.appendChild(NX.h(`<div class="grid g4" style="margin-bottom:16px">
    ${stat('target', 'Puzzle rating', Math.round(p.rating))}
    ${stat('fire', 'Current streak', p.streak)}
    ${stat('medal', 'Best streak', p.best)}
    ${stat('check', 'Solved', p.solved)}
  </div>`));
  body.appendChild(NX.h(`<div class="row ac jb wrap" style="margin-bottom:14px;gap:10px">
    <div class="seg" id="thSeg"><button data-th="all" class="${themeFilter === 'all' ? 'on' : ''}">All</button><button data-th="mate in 1" class="${themeFilter === 'mate in 1' ? 'on' : ''}">Mate in 1</button><button data-th="forced mate" class="${themeFilter === 'forced mate' ? 'on' : ''}">Forced mate</button></div>
    <span class="faint" style="font-size:12px">Daily solved: ${p.daySolved || 0}</span>
  </div>`));
  const area = NX.h('<div id="pzArea"></div>'); body.appendChild(area);
  NX.on(body, 'click', '#thSeg button', (e, t) => { themeFilter = t.dataset.th; NX.$$('#thSeg button', body).forEach(b => b.classList.toggle('on', b === t)); loadPuzzle(area, false); });
  loadPuzzle(area, !!opts.daily);
}
function loadPuzzle(area, daily) {
  const puz = pickPuzzle(daily);
  if (!puz) { area.innerHTML = `<div class="empty">${IC('puzzle')}<p>No puzzles available.</p></div>`; return; }
  area.innerHTML = '';
  const st = C.fromFEN(puz.fen);
  const youColor = st.turn; let step = 0; let done = false; let failed = false;
  window.__pz = { fen: puz.fen, solution: puz.solution, youColor };
  const card = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,440px) 1fr;gap:22px;align-items:start">
    <div class="card" id="pzBoard"></div>
    <div class="col" style="gap:14px">
      <div class="card"><div class="row ac jb"><div><div class="tag gold" style="margin-bottom:6px">${daily ? 'DAILY' : NX.esc(puz.theme)}</div><h3 style="font-size:17px">${youColor === 'w' ? 'White' : 'Black'} to play and win</h3></div><span class="chip">${puz.rating}</span></div>
        <p class="muted" style="font-size:13px;margin-top:10px" id="pzMsg">Find the best move${puz.solution.length > 1 ? 's' : ''} for ${youColor === 'w' ? 'White' : 'Black'}.</p>
        <div id="pzActions" class="row" style="gap:8px;margin-top:14px"></div>
      </div>
      <div class="card"><div class="card-h">${IC('bulb')}<h3>Help</h3></div>
        <div class="row" style="gap:8px"><button class="btn sm" id="pzHint">${IC('bulb')} Hint</button><button class="btn sm ghost" id="pzSolve">${IC('eye')} Show solution</button></div></div>
    </div>
  </div>`);
  area.appendChild(card);
  NX.applyBoardTheme(card.querySelector('#pzBoard'));
  const bw = NX.h('<div class="board-wrap"><div class="pzb"></div></div>'); card.querySelector('#pzBoard').appendChild(bw);
  const bd = window.makeBoard(bw.querySelector('.pzb'), () => st, { flip: youColor === 'b', interactive: true, anim: true, onMove: onMove, onPromote: (col, cb) => cb('Q') });
  bd.setLast(null);

  function setMsg(t, cls) { const m = card.querySelector('#pzMsg'); m.textContent = t; m.style.color = cls === 'good' ? 'var(--good)' : cls === 'bad' ? 'var(--bad)' : ''; }
  function actions(html) { card.querySelector('#pzActions').innerHTML = html; }

  function onMove(m) {
    if (done) return;
    const san = C.moveSAN(st, m);
    const expect = puz.solution[step];
    const isLast = step === puz.solution.length - 1;
    const c2 = C.clone(st); C.makeMove(c2, m); const givesMate = C.status(c2).over && C.status(c2).reason === 'checkmate';
    const ok = sameMove(san, expect) || (isLast && givesMate);
    if (!ok) {
      failed = true; NX.sound.bad();
      C.makeMove(st, m); bd.setLast(m); bd.render(); bd.setInteractive(false);
      setMsg('Not the best move. ' + (expect ? 'The move was ' + expect + '.' : ''), 'bad');
      S.recordPuzzle(false, puz.rating);
      actions(`<button class="btn" id="pzRetry">${IC('refresh')} Try again</button><button class="btn primary" id="pzNext">${IC('next')} Next puzzle</button>`);
      card.querySelector('#pzRetry').onclick = () => loadPuzzle(area, daily);
      card.querySelector('#pzNext').onclick = () => loadPuzzle(area, daily);
      return;
    }
    // correct
    C.makeMove(st, m); bd.setLast(m); NX.sound.good(); step++;
    if (step >= puz.solution.length || (isLast && givesMate)) { bd.render(); return success(); }
    // play opponent reply
    bd.render(); bd.setInteractive(false); setMsg('Correct! Keep going…', 'good');
    setTimeout(() => {
      const reply = puz.solution[step]; const rm = reply ? C.moveFromSAN(st, reply) : null;
      if (rm) { C.makeMove(st, rm); bd.setLast(rm); step++; }
      bd.render(); bd.setInteractive(true);
      if (step >= puz.solution.length) success();
      else setMsg('Your move.', '');
    }, 450);
  }
  function success() {
    done = true; bd.setInteractive(false); NX.sound.win();
    if (!failed) S.recordPuzzle(true, puz.rating);
    const newAch = S.checkAchievements(); S.save();
    setMsg(failed ? 'Solved (after a slip).' : 'Solved! ' + (S.state.puzzle.streak > 1 ? 'Streak ' + S.state.puzzle.streak + ' 🔥' : 'Nice.'), 'good');
    actions(`<button class="btn primary block" id="pzNext2">${IC('next')} Next puzzle</button>`);
    card.querySelector('#pzNext2').onclick = () => loadPuzzle(area, false);
    // refresh stat tiles
    const tiles = area.parentElement.querySelectorAll('.stat .big');
  }
  card.querySelector('#pzHint').onclick = () => {
    const expect = puz.solution[step]; if (!expect) return;
    const m = C.moveFromSAN(st, expect); if (m) { bd.selectAt ? bd.selectAt(m.from) : null; bd.render(); NX.toast('Move the piece on ' + C.SQ_NAMES[m.from]); }
  };
  card.querySelector('#pzSolve').onclick = () => {
    if (done) return; done = true; bd.setInteractive(false); failed = true; S.recordPuzzle(false, puz.rating);
    // animate solution from current step
    let s2 = step; const play = () => { if (s2 >= puz.solution.length) { setMsg('Solution shown.', ''); actions(`<button class="btn primary block" id="pzNext3">${IC('next')} Next</button>`); card.querySelector('#pzNext3').onclick = () => loadPuzzle(area, false); return; } const mv = C.moveFromSAN(st, puz.solution[s2]); if (mv) { C.makeMove(st, mv); bd.setLast(mv); bd.render(); } s2++; setTimeout(play, 500); };
    play();
  };
}
function sameMove(a, b) { const norm = x => String(x).replace(/[+#!?]/g, ''); return norm(a) === norm(b); }
function stat(icon, label, big) { return `<div class="stat"><div class="top">${IC(icon)} ${label}</div><div class="big">${big}</div></div>`; }

/* ============================================================ motifs */
function renderMotifs(body) {
  body.appendChild(NX.h(`<div class="grid g2" id="moGrid">${window.CONTENT.MOTIFS.map(m => `<div class="gcard" data-id="${m.id}"><div class="row ac" style="gap:12px;margin-bottom:10px"><div class="ico" style="width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:var(--panel3);color:var(--gold2)">${IC(m.icon)}</div><h3>${NX.esc(m.name)}</h3>${m.example ? '<span class="chip" style="margin-left:auto">example</span>' : ''}</div><p style="font-size:13px;color:var(--muted)">${NX.esc(m.what)}</p></div>`).join('')}</div>`));
  NX.on(body, 'click', '.gcard', (e, t) => openMotif(window.motifById(t.dataset.id)));
}
function openMotif(m) {
  NX.openSheet(m.name, `<div class="col" style="gap:14px">
    <div><div class="tag gold" style="margin-bottom:6px">What it is</div><p class="muted" style="font-size:14px;line-height:1.5">${NX.esc(m.what)}</p></div>
    <div><div class="tag gold" style="margin-bottom:6px">How to spot it</div><p class="muted" style="font-size:14px;line-height:1.5">${NX.esc(m.spot)}</p></div>
    <div class="note">${IC('bulb')}<div>${NX.esc(m.tip)}</div></div>
    <div id="moEx"></div>
  </div>`, {
    onMount(bodyEl) {
      if (m.example) {
        const box = NX.h(`<div><div class="tag gold" style="margin-bottom:8px">Worked example</div><div id="moBoard"></div><p class="muted" style="font-size:13px;margin-top:10px">${NX.esc(m.example.note)}</p></div>`);
        bodyEl.querySelector('#moEx').appendChild(box);
        box.querySelector('#moBoard').innerHTML = '';
        const st = C.fromFEN(m.example.fen);
        const wrap = NX.h('<div class="board-wrap" style="max-width:320px"><div class="mob"></div></div>'); NX.applyBoardTheme(wrap);
        box.querySelector('#moBoard').appendChild(wrap);
        let shown = C.clone(st); let played = false;
        const bd = window.makeBoard(wrap.querySelector('.mob'), () => shown, { flip: st.turn === 'b', interactive: false, anim: true });
        const btn = NX.h(`<button class="btn sm primary block" style="margin-top:10px">${IC('play')} Play the ${m.name.toLowerCase()}</button>`);
        box.appendChild(btn);
        btn.onclick = () => { if (played) { shown = C.clone(st); played = false; bd.setLast(null); bd.render(); btn.innerHTML = IC('play') + ' Play the ' + m.name.toLowerCase(); return; } let s2 = C.clone(st); let lm = null; for (const san of m.example.line) { const mv = C.moveFromSAN(s2, san); if (mv) { C.makeMove(s2, mv); lm = mv; } } shown = s2; played = true; bd.setLast(lm); bd.render(); btn.innerHTML = IC('refresh') + ' Reset'; };
      }
    },
  });
}

/* ============================================================ endgame trainer */
function renderEndgames(body) {
  body.appendChild(NX.h(`<div class="note" style="margin-bottom:16px">${IC('info')}<div>Play these positions out against the engine (full strength as the defender). Follow the plan on the right.</div></div>
    <div class="grid g2" id="egGrid">${window.CONTENT.ENDGAMES.map(e => `<div class="gcard" data-id="${e.id}"><div class="tag-row"><span class="tag gold">${NX.esc(e.level)}</span></div><h3>${NX.esc(e.name)}</h3><p style="font-size:12.5px;color:var(--muted)">${NX.esc(e.idea.slice(0, 90))}…</p><div class="foot">${IC('play')} Train</div></div>`).join('')}</div>`));
  NX.on(body, 'click', '.gcard', (e, t) => trainEndgame(body, window.endgameById(t.dataset.id)));
}
function trainEndgame(body, eg) {
  body.innerHTML = '';
  body.appendChild(NX.h(`<div class="row ac" style="margin-bottom:12px"><button class="btn sm ghost" id="egBack">${IC('back')} Endgames</button></div>`));
  body.querySelector('#egBack').onclick = () => renderEndgames(clearB(body));
  let st = C.fromFEN(eg.fen); const youColor = eg.side; let over = false; let lastMove = null;
  const card = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,420px) 1fr;gap:22px;align-items:start">
    <div class="card" id="egBoard"></div>
    <div class="col" style="gap:14px">
      <div class="card"><div class="card-h">${IC('dumbbell')}<h3>${NX.esc(eg.name)}</h3></div><p class="muted" style="font-size:13.5px;line-height:1.5">${NX.esc(eg.idea)}</p>
        <div id="egMsg" class="note" style="margin-top:12px">${IC('target')}<div>You play ${youColor === 'w' ? 'White' : 'Black'}. Make your move.</div></div></div>
      <div class="card"><div class="card-h">${IC('list')}<h3>Plan</h3></div><ol style="margin-left:18px;display:flex;flex-direction:column;gap:7px">${eg.steps.map(s => `<li style="font-size:13px;color:var(--muted)">${NX.esc(s)}</li>`).join('')}</ol></div>
      <button class="btn ghost block" id="egRestart">${IC('refresh')} Restart position</button>
    </div>
  </div>`);
  body.appendChild(card);
  NX.applyBoardTheme(card.querySelector('#egBoard'));
  const bw = NX.h('<div class="board-wrap"><div class="egb"></div></div>'); card.querySelector('#egBoard').appendChild(bw);
  const bd = window.makeBoard(bw.querySelector('.egb'), () => st, { flip: youColor === 'b', interactive: true, anim: true, onMove: onMove, onPromote: (col, cb) => cb('Q') });
  function msg(t, cls) { card.querySelector('#egMsg').innerHTML = IC(cls === 'good' ? 'check' : cls === 'bad' ? 'info' : 'target') + '<div>' + t + '</div>'; card.querySelector('#egMsg').className = 'note' + (cls === 'bad' ? ' warn' : ''); }
  function check() { const s = C.status(st); if (s.over) { over = true; bd.setInteractive(false); if (s.reason === 'checkmate') { const winner = st.turn === 'w' ? 'b' : 'w'; msg(winner === youColor ? 'Checkmate — well done! 🏆' : 'You got mated. Try again.', winner === youColor ? 'good' : 'bad'); if (winner === youColor) NX.sound.win(); } else msg('Draw (' + s.reason + '). ' + (eg.id === 'philidor' ? 'That’s the goal here!' : 'Keep practising the technique.'), eg.id === 'philidor' ? 'good' : ''); return true; } return false; }
  function onMove(m) { if (over) return; C.makeMove(st, m); lastMove = m; bd.setLast(m); bd.render(); if (check()) return; bd.setInteractive(false); msg('Engine thinking…', ''); setTimeout(() => { SF.move(C.toFEN(st), 2850, uci => { let rm = uci ? C.moveFromSAN(st, uci) : null; if (!rm) { const lm = C.legalMoves(st); rm = lm[0]; } if (rm) { C.makeMove(st, rm); lastMove = rm; bd.setLast(rm); bd.render(); } if (!check()) { bd.setInteractive(true); msg('Your move.', ''); } }, 400); }, 300); }
  card.querySelector('#egRestart').onclick = () => { st = C.fromFEN(eg.fen); over = false; bd.setLast(null); bd.setInteractive(true); bd.render(); msg('You play ' + (youColor === 'w' ? 'White' : 'Black') + '. Make your move.', ''); };
}
function clearB(b) { b.innerHTML = ''; return b; }

/* ============================================================ blindfold */
function renderBlindfold(body) {
  let st = C.newGame(); const history = []; let reveal = false; let over = false;
  body.appendChild(NX.h(`<div class="note" style="margin-bottom:16px">${IC('blind')}<div>Play with the pieces hidden to train your visualisation. Type your moves (e.g. <b>e4</b>, <b>Nf3</b> or <b>e2e4</b>). The engine plays at a gentle level.</div></div>`));
  const card = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,420px) 1fr;gap:22px;align-items:start">
    <div class="card" id="bfBoard"></div>
    <div class="col" style="gap:14px">
      <div class="card"><div class="card-h">${IC('blind')}<h3>Your move</h3><button class="btn sm ghost" id="bfReveal" style="margin-left:auto">${IC('eye')} Reveal</button></div>
        <div class="row" style="gap:8px"><input class="input" id="bfIn" placeholder="e.g. e4" autocomplete="off"><button class="btn primary" id="bfGo">${IC('arrowRight')}</button></div>
        <div id="bfMsg" class="faint" style="font-size:12.5px;margin-top:8px">White to move.</div>
      </div>
      <div class="card"><div class="card-h">${IC('list')}<h3>Moves</h3></div><div class="moves" id="bfMoves" style="max-height:220px"></div></div>
      <button class="btn ghost block" id="bfNew">${IC('refresh')} New game</button>
    </div>
  </div>`);
  body.appendChild(card);
  NX.applyBoardTheme(card.querySelector('#bfBoard'));
  const bw = NX.h('<div class="board-wrap"><div class="bfb"></div></div>'); card.querySelector('#bfBoard').appendChild(bw);
  const viewSt = () => reveal ? st : blankFrom(st);
  const bd = window.makeBoard(bw.querySelector('.bfb'), viewSt, { flip: false, interactive: false, anim: false });
  function blankFrom(s) { const c = C.clone(s); c.board = new Array(64).fill(''); return c; }
  function renderMoves() { const ml = card.querySelector('#bfMoves'); let html = ''; for (let i = 0; i < history.length; i += 2) html += `<div class="mv-row"><span class="no">${i / 2 + 1}.</span><span class="mv">${history[i]}</span><span class="mv">${history[i + 1] || ''}</span></div>`; ml.innerHTML = html || '<div class="faint" style="font-size:12px;padding:4px">No moves yet.</div>'; ml.scrollTop = ml.scrollHeight; }
  function msg(t, cls) { const m = card.querySelector('#bfMsg'); m.textContent = t; m.style.color = cls === 'bad' ? 'var(--bad)' : cls === 'good' ? 'var(--good)' : ''; }
  function endCheck() { const s = C.status(st); if (s.over) { over = true; msg('Game over: ' + s.reason + (s.result !== '1/2-1/2' ? ' (' + s.result + ')' : ''), 'good'); reveal = true; bd.render(); return true; } return false; }
  function submit() {
    if (over) return; const v = card.querySelector('#bfIn').value.trim(); if (!v) return;
    const m = C.moveFromSAN(st, v);
    if (!m) { msg('“' + v + '” isn’t a legal move here. Try again.', 'bad'); NX.sound.bad(); return; }
    history.push(C.moveSAN(st, m)); C.makeMove(st, m); card.querySelector('#bfIn').value = ''; renderMoves(); bd.render(); NX.sound.move();
    if (endCheck()) return;
    msg('Engine thinking…', '');
    SF.move(C.toFEN(st), 1400, uci => { let rm = uci ? C.moveFromSAN(st, uci) : null; if (!rm) { const lm = C.legalMoves(st); rm = lm[Math.floor(Math.random() * lm.length)]; } if (rm) { history.push(C.moveSAN(st, rm)); C.makeMove(st, rm); renderMoves(); bd.render(); } if (!endCheck()) msg((st.turn === 'w' ? 'White' : 'Black') + ' to move.', ''); }, 500);
  }
  card.querySelector('#bfGo').onclick = submit;
  card.querySelector('#bfIn').addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  card.querySelector('#bfReveal').onmousedown = () => { reveal = true; bd.render(); };
  card.querySelector('#bfReveal').onmouseup = () => { if (!over) { reveal = false; bd.render(); } };
  card.querySelector('#bfReveal').onclick = () => { reveal = !reveal; bd.render(); };
  card.querySelector('#bfNew').onclick = () => { st = C.newGame(); history.length = 0; over = false; reveal = false; renderMoves(); bd.render(); msg('White to move.', ''); };
  renderMoves(); bd.render();
}
})();
