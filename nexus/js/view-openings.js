/* NEXUS — Opening Explorer: library, interactive detail, move-tree explorer,
   repertoire builder, spaced-repetition flashcards, quizzes. */
(function () {
'use strict';
const NX = window.NX, S = window.Store, C = window.Chess, IC = window.IC;
const O = window.OPENINGS;

/* shared: a step-through board for a SAN line. returns {el, goto, setLine} */
function lineBoard(sans, flip) {
  let cursor = 0, line = sans.slice();
  const states = rebuild(line);
  const wrap = NX.h(`<div><div class="board-wrap"><div class="lb"></div></div>
    <div class="ctrl-row" style="margin-top:12px">
      <button class="btn sm" data-n="first">${IC('first')}</button>
      <button class="btn sm" data-n="prev">${IC('prev')}</button>
      <button class="btn sm" data-n="next">${IC('next')}</button>
      <button class="btn sm" data-n="last">${IC('last')}</button>
      <button class="btn sm" data-n="flip">${IC('flip')}</button>
    </div>
    <div class="moves" id="lbMoves" style="max-height:120px;margin-top:10px"></div></div>`);
  NX.applyBoardTheme(wrap.querySelector('.board-wrap'));
  const bd = window.makeBoard(wrap.querySelector('.lb'), () => states[cursor], { flip: !!flip, interactive: false, anim: true });
  function rebuild(ln) { const sts = [C.newGame()]; const s = C.clone(sts[0]); for (const san of ln) { const m = C.moveFromSAN(s, san); if (!m) break; C.makeMove(s, m); sts.push(C.clone(s)); } return sts; }
  function lastMove() { if (cursor === 0) return null; const prev = states[cursor - 1]; return C.moveFromSAN(prev, line[cursor - 1]); }
  function renderMoves() {
    const ml = wrap.querySelector('#lbMoves'); let html = '';
    for (let i = 0; i < line.length; i += 2) html += `<div class="mv-row"><span class="no">${i / 2 + 1}.</span><span class="mv ${cursor === i + 1 ? 'on' : ''}" data-c="${i + 1}">${line[i]}</span>${line[i + 1] ? `<span class="mv ${cursor === i + 2 ? 'on' : ''}" data-c="${i + 2}">${line[i + 1]}</span>` : '<span></span>'}</div>`;
    ml.innerHTML = html || '<div class="faint" style="font-size:12px;padding:4px">—</div>';
  }
  function draw() { bd.setLast(lastMove()); bd.render(); renderMoves(); }
  function goto(c) { cursor = Math.max(0, Math.min(line.length, c)); draw(); }
  NX.on(wrap, 'click', '[data-n]', (e, t) => { const n = t.dataset.n; if (n === 'first') goto(0); else if (n === 'prev') goto(cursor - 1); else if (n === 'next') goto(cursor + 1); else if (n === 'last') goto(line.length); else if (n === 'flip') { flip = !flip; bd.setFlip(flip); } });
  NX.on(wrap, 'click', '.mv', (e, t) => goto(+t.dataset.c));
  draw();
  return { el: wrap, goto, setLine(ln) { line = ln.slice(); Object.assign(states, rebuild(line)); states.length = line.length + 1; cursor = Math.min(cursor, line.length); goto(line.length); }, last() { goto(line.length); } };
}

/* ============================================================ list view */
let tab = 'library', filterSide = 'all', filterQ = '';
NX.view('openings', (host, param, opts) => {
  opts = opts || {};
  if (opts.tab) tab = opts.tab;
  host.appendChild(NX.h(NX.pageHeader('Opening Encyclopedia', 'Opening Explorer', `${O.length} openings with variations, plans, traps, quizzes and a repertoire trainer.`)));
  host.appendChild(NX.h(`<div><div class="seg gold" id="oTab" style="margin-bottom:18px">
    <button data-t="library" class="${tab === 'library' ? 'on' : ''}">${IC('compass')} Library</button>
    <button data-t="explorer" class="${tab === 'explorer' ? 'on' : ''}">${IC('layers')} Explorer</button>
    <button data-t="repertoire" class="${tab === 'repertoire' ? 'on' : ''}">${IC('repertoire')} My Repertoire</button>
  </div><div id="oBody"></div></div>`));
  NX.on(host, 'click', '#oTab button', (e, t) => { tab = t.dataset.t; renderBody(host); });
  renderBody(host);
});
function renderBody(host) {
  let body = host.querySelector('#oBody'); const fresh = body.cloneNode(false); body.replaceWith(fresh); body = fresh;
  if (tab === 'library') renderLibrary(body);
  else if (tab === 'explorer') renderExplorer(body);
  else renderRepertoire(body);
}

function renderLibrary(body) {
  body.appendChild(NX.h(`<div><div class="row ac wrap" style="gap:10px;margin-bottom:16px">
    <div class="search" style="max-width:300px;flex:1">${IC('search')}<input id="oSearch" placeholder="Name, ECO or moves…" value="${NX.esc(filterQ)}"></div>
    <div class="seg" id="oSide"><button data-s="all" class="${filterSide === 'all' ? 'on' : ''}">All</button><button data-s="white" class="${filterSide === 'white' ? 'on' : ''}">White</button><button data-s="black" class="${filterSide === 'black' ? 'on' : ''}">Black</button></div>
  </div><div class="grid g3" id="oGrid"></div></div>`));
  const grid = body.querySelector('#oGrid');
  const paint = () => {
    const q = filterQ.toLowerCase();
    const list = O.filter(o => (filterSide === 'all' || o.side === filterSide) && (!q || o.search.includes(q)));
    grid.innerHTML = list.length ? list.map(cardHTML).join('') : `<div class="empty" style="grid-column:1/-1">${IC('search')}<p>No openings match “${NX.esc(filterQ)}”.</p></div>`;
  };
  paint();
  body.querySelector('#oSearch').oninput = e => { filterQ = e.target.value; paint(); };
  NX.on(body, 'click', '#oSide button', (e, t) => { filterSide = t.dataset.s; NX.$$('#oSide button', body).forEach(b => b.classList.toggle('on', b === t)); paint(); });
  NX.on(grid, 'click', '.gcard', (e, t) => NX.go('opening:' + t.dataset.id));
}
function cardHTML(o) {
  const fav = S.isFav(o.id);
  return `<div class="gcard" data-id="${o.id}">
    <div class="tag-row"><span class="tag eco">${NX.esc(o.eco)}</span><span class="tag gold">${NX.esc(o.side)}</span>${fav ? `<span style="margin-left:auto;color:var(--gold2)">${IC('star')}</span>` : ''}</div>
    <h3>${NX.esc(o.name)}</h3><p>${NX.esc(o.idea.slice(0, 96))}…</p>
    <div class="foot">${IC('book')} ${o.variations.length} lines · ${IC('bulb')} ${o.traps.length} trap${o.traps.length !== 1 ? 's' : ''} · ${IC('target')} ${o.quiz.length} quiz</div></div>`;
}

/* ============================================================ detail view */
NX.view('opening', (host, id) => {
  const o = window.openingById(id);
  if (!o) { host.innerHTML = `<div class="empty">${IC('compass')}<p>Opening not found.</p></div>`; return; }
  host.appendChild(NX.h(`<div class="row ac" style="margin-bottom:10px"><button class="btn sm ghost" id="oBack">${IC('back')} Explorer</button></div>`));
  host.querySelector('#oBack').onclick = () => NX.go('openings');
  host.appendChild(NX.h(`<div class="ph"><div class="row ac wrap" style="gap:10px"><span class="tag eco">${NX.esc(o.eco)}</span><span class="tag gold">${NX.esc(o.side)} opening</span><span class="chip">${NX.esc(o.family)}</span></div>
    <h1 style="margin-top:10px">${NX.esc(o.name)}</h1><p>${NX.esc(o.idea)}</p></div>`));

  const layout = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,440px) 1fr;gap:22px;align-items:start">
    <div class="col" style="gap:14px"><div class="card" id="boardCard"></div>
      <div class="row wrap" style="gap:8px">
        <button class="btn sm ${S.isFav(o.id) ? 'primary' : ''}" id="aFav">${IC('star')} ${S.isFav(o.id) ? 'Favourited' : 'Favourite'}</button>
        <button class="btn sm" id="aRep">${IC('repertoire')} Add to repertoire</button>
        <button class="btn sm" id="aStudy">${IC('check')} Mark studied</button>
      </div>
      <button class="btn block" id="aPractice">${IC('play')} Practice vs computer</button>
    </div>
    <div><div class="seg" id="dTab" style="margin-bottom:14px;flex-wrap:wrap">
      <button data-t="overview" class="on">Overview</button>
      <button data-t="variations">Variations</button>
      <button data-t="plans">Plans & mistakes</button>
      <button data-t="traps">Traps</button>
      <button data-t="quiz">Quiz</button>
    </div><div id="dBody"></div></div>
  </div>`);
  host.appendChild(layout);

  const lb = lineBoard(o.line, o.side === 'black');
  host.querySelector('#boardCard').appendChild(lb.el);

  host.querySelector('#aFav').onclick = (e) => { S.toggleFav(o.id); const b = e.currentTarget || e.target.closest('button'); b.classList.toggle('primary', S.isFav(o.id)); b.innerHTML = IC('star') + (S.isFav(o.id) ? ' Favourited' : ' Favourite'); NX.toast(S.isFav(o.id) ? 'Added to favourites' : 'Removed', 'good'); };
  host.querySelector('#aStudy').onclick = () => { S.markStudied(o.id); NX.toast('Marked as studied — counts toward your daily goal', 'good'); };
  host.querySelector('#aRep').onclick = () => addRepertoire(o);
  host.querySelector('#aPractice').onclick = () => practiceDialog(o);

  let dt = 'overview';
  const paint = () => { const b = host.querySelector('#dBody'); b.innerHTML = ''; b.appendChild(detailTab(dt, o, lb)); };
  NX.on(host, 'click', '#dTab button', (e, t) => { dt = t.dataset.t; NX.$$('#dTab button', host).forEach(x => x.classList.toggle('on', x === t)); paint(); });
  paint();
});

function detailTab(t, o, lb) {
  if (t === 'overview') return NX.h(`<div class="col" style="gap:14px">
    <div class="card"><div class="card-h">${IC('bulb')}<h3>Key concepts</h3></div><div class="row wrap" style="gap:8px">${o.concepts.map(c => `<span class="chip">${NX.esc(c)}</span>`).join('')}</div></div>
    <div class="card"><div class="card-h">${IC('academy')}<h3>Explained by level</h3></div>
      ${['beginner', 'intermediate', 'advanced'].map(l => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="tag gold" style="margin-bottom:6px">${NX.cap(l)}</div><p class="muted" style="font-size:13.5px">${NX.esc(o.levels[l])}</p></div>`).join('')}</div>
    <div class="card"><div class="card-h">${IC('arrowRight')}<h3>Recommended responses</h3></div><ul style="list-style:none;display:flex;flex-direction:column;gap:8px">${o.responses.map(r => `<li class="row" style="gap:8px;font-size:13.5px;color:var(--muted)">${IC('chev', 'gold')}${NX.esc(r)}</li>`).join('')}</ul></div>
  </div>`);
  if (t === 'variations') {
    const el = NX.h(`<div class="col" style="gap:10px">${o.variations.map((v, i) => `<div class="lrow varrow" data-i="${i}"><div class="ico">${IC('layers')}</div><div style="flex:1"><b>${NX.esc(v.name)} <span class="tag eco" style="margin-left:4px">${NX.esc(v.eco)}</span></b><div class="sub">${NX.esc(v.note)}</div><div class="faint" style="font-size:11.5px;font-family:var(--mono);margin-top:4px">${v.line.slice(0, 10).join(' ')}${v.line.length > 10 ? '…' : ''}</div></div><span class="chev">${IC('play')}</span></div>`).join('')}</div>`);
    NX.on(el, 'click', '.varrow', (e, t2) => { lb.setLine(o.variations[+t2.dataset.i].line); NX.toast('Loaded ' + o.variations[+t2.dataset.i].name + ' on the board'); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    return el;
  }
  if (t === 'plans') return NX.h(`<div class="col" style="gap:14px">
    <div class="grid g2"><div class="card"><div class="card-h">${IC('arrowRight')}<h3>White’s plans</h3></div><p class="muted" style="font-size:13.5px">${NX.esc(o.plans.white)}</p></div>
      <div class="card"><div class="card-h">${IC('arrowRight')}<h3>Black’s plans</h3></div><p class="muted" style="font-size:13.5px">${NX.esc(o.plans.black)}</p></div></div>
    <div class="card"><div class="card-h">${IC('info')}<h3>Typical mistakes</h3></div><ul style="list-style:none;display:flex;flex-direction:column;gap:9px">${o.mistakes.map(m => `<li class="row" style="gap:9px;font-size:13.5px;color:var(--muted)"><span style="color:var(--bad)">${IC('x')}</span>${NX.esc(m)}</li>`).join('')}</ul></div>
  </div>`);
  if (t === 'traps') {
    if (!o.traps.length) return NX.h(`<div class="empty">${IC('bulb')}<p>No notable traps catalogued for this opening.</p></div>`);
    const el = NX.h(`<div class="col" style="gap:12px">${o.traps.map((tr, i) => `<div class="card"><div class="card-h">${IC('bulb')}<h3>${NX.esc(tr.name)}</h3><button class="btn sm link-load" data-i="${i}" style="margin-left:auto">${IC('play')} Load</button></div><p class="muted" style="font-size:13.5px;margin-bottom:8px">${NX.esc(tr.note)}</p><div class="faint" style="font-size:12px;font-family:var(--mono)">${tr.line.join(' ')}</div></div>`).join('')}</div>`);
    NX.on(el, 'click', '.link-load', (e, t2) => { lb.setLine(o.traps[+t2.dataset.i].line); NX.toast('Trap loaded on the board'); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    return el;
  }
  if (t === 'quiz') return quizEl(o);
  return NX.h('<div></div>');
}

function quizEl(o) {
  if (!o.quiz.length) return NX.h(`<div class="empty">${IC('target')}<p>No quiz for this opening yet.</p></div>`);
  let qi = 0, score = 0, answered = false;
  const el = NX.h(`<div class="card"><div class="card-h">${IC('target')}<h3>Opening quiz</h3><span class="chip" id="qProg">1 / ${o.quiz.length}</span></div><div id="qBody"></div></div>`);
  function paint() {
    const q = o.quiz[qi]; answered = false;
    el.querySelector('#qProg').textContent = `${qi + 1} / ${o.quiz.length}`;
    const posFen = q.fen || (() => { const s = C.newGame(); (q.line || []).forEach(san => { const m = C.moveFromSAN(s, san); if (m) C.makeMove(s, m); }); return C.toFEN(s); })();
    el.querySelector('#qBody').innerHTML = `<div class="row" style="gap:16px;flex-wrap:wrap"><div style="width:160px">${NX.miniBoardHTML(posFen, o.side === 'black')}</div>
      <div style="flex:1;min-width:200px"><p style="font-weight:600;margin-bottom:12px">${NX.esc(q.q)}</p>
      <div class="col" style="gap:8px" id="qOpts">${q.options.map((op, i) => `<button class="btn qopt" data-i="${i}" style="justify-content:flex-start">${NX.esc(op)}</button>`).join('')}</div>
      <div id="qFb" style="margin-top:12px"></div></div></div>`;
    NX.on(el.querySelector('#qOpts'), 'click', '.qopt', (e, t) => {
      if (answered) return; answered = true; const i = +t.dataset.i; const ok = i === q.answer;
      NX.$$('.qopt', el).forEach((b, bi) => { b.disabled = true; if (bi === q.answer) b.classList.add('primary'); else if (bi === i) b.style.borderColor = 'var(--bad)'; });
      if (ok) { score++; NX.sound.good(); } else NX.sound.bad();
      el.querySelector('#qFb').innerHTML = `<div class="note ${ok ? '' : 'warn'}">${IC(ok ? 'check' : 'info')}<div>${ok ? '<b>Correct!</b> ' : '<b>Not quite.</b> '}${NX.esc(q.explain)}</div></div>
        <button class="btn primary block" id="qNext" style="margin-top:12px">${qi + 1 < o.quiz.length ? 'Next question' : 'See result'}</button>`;
      el.querySelector('#qNext').onclick = () => { if (qi + 1 < o.quiz.length) { qi++; paint(); } else finish(); };
    });
  }
  function finish() {
    S.markStudied(o.id);
    el.querySelector('#qBody').innerHTML = `<div style="text-align:center;padding:16px"><div class="serif" style="font-size:38px;color:var(--gold2)">${score}/${o.quiz.length}</div>
      <p class="muted" style="margin:8px 0 16px">${score === o.quiz.length ? 'Perfect — you know this opening!' : 'Good effort — review the ideas and try again.'}</p>
      <button class="btn primary" id="qRetry">${IC('refresh')} Retry</button></div>`;
    el.querySelector('#qRetry').onclick = () => { qi = 0; score = 0; paint(); };
  }
  paint(); return el;
}

function addRepertoire(o) {
  NX.openSheet('Add to repertoire', `<p class="muted" style="margin-bottom:16px">Which colour do you play this opening as? It’ll be added to your repertoire with spaced-repetition flashcards.</p>
    <div class="row"><button class="btn block" data-c="w">${IC('repertoire')} As White</button><button class="btn block" data-c="b">${IC('repertoire')} As Black</button></div>`, {
    onMount(body, close) { NX.on(body, 'click', '[data-c]', (e, t) => { S.addToRepertoire(o.id, t.dataset.c); close(); NX.toast(o.name + ' added to your ' + (t.dataset.c === 'w' ? 'White' : 'Black') + ' repertoire', 'good'); }); },
  });
}
function practiceDialog(o) {
  NX.openSheet('Practice ' + o.name, `<p class="muted" style="margin-bottom:16px">Start a game against the computer. Steer the opening toward this line — the board shows the main moves, and you can check the plan any time.</p>
    <div class="field"><label>Opponent strength</label><div class="seg gold" id="pStr"><button data-e="1000" class="on">1000</button><button data-e="1500">1500</button><button data-e="2000">2000</button></div></div>
    <button class="btn primary block" id="pGo">${IC('play')} Start practice game</button>`, {
    onMount(body, close) {
      let elo = 1000; NX.on(body, 'click', '#pStr button', (e, t) => { elo = +t.dataset.e; NX.$$('#pStr button', body).forEach(b => b.classList.toggle('on', b === t)); });
      body.querySelector('#pGo').onclick = () => { close(); S.markStudied(o.id); NX.go('play'); NX.toast('Tip: aim for ' + o.line.slice(0, 4).join(' ') + '…'); };
    },
  });
}

/* ============================================================ explorer (move tree) */
function renderExplorer(body) {
  let path = []; // SAN moves chosen
  const card = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,420px) 1fr;gap:22px;align-items:start">
    <div class="card" id="exBoard"></div>
    <div class="card"><div class="card-h">${IC('layers')}<h3>Moves from this position</h3><button class="btn sm ghost" id="exReset" style="margin-left:auto">${IC('refresh')} Reset</button></div>
      <div class="faint" style="font-size:12px;font-family:var(--mono);margin-bottom:12px" id="exPath">Starting position</div>
      <div id="exMoves"></div>
      <div id="exMatch" style="margin-top:14px"></div></div>
  </div>`);
  body.appendChild(card);
  NX.applyBoardTheme(card.querySelector('#exBoard'));
  const boardHost = NX.h('<div class="board-wrap"><div class="exb"></div></div>');
  card.querySelector('#exBoard').appendChild(boardHost);
  let st = C.newGame();
  const bd = window.makeBoard(boardHost.querySelector('.exb'), () => st, { flip: false, interactive: false, anim: true });
  function rebuild() { st = C.newGame(); const s = C.clone(st); let lm = null; for (const san of path) { const m = C.moveFromSAN(s, san); C.makeMove(s, m); lm = m; } st = s; bd.setLast(lm); bd.render(); }
  function nextMoves() {
    // gather continuations from encyclopedia (mainlines + variations) that match path
    const cont = {};
    const consider = (line, o) => { let i = 0; while (i < path.length && i < line.length && line[i] === path[i]) i++; if (i === path.length && line[i]) { const mv = line[i]; (cont[mv] = cont[mv] || { count: 0, names: new Set() }); cont[mv].count++; cont[mv].names.add(o.name); } };
    O.forEach(o => { consider(o.line, o); o.variations.forEach(v => consider(v.line, o)); });
    return cont;
  }
  function paint() {
    rebuild();
    card.querySelector('#exPath').textContent = path.length ? path.map((m, i) => (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + m).join(' ') : 'Starting position';
    const cont = nextMoves(); const keys = Object.keys(cont);
    const total = keys.reduce((a, k) => a + cont[k].count, 0) || 1;
    const moves = card.querySelector('#exMoves');
    if (!keys.length) { moves.innerHTML = `<div class="faint" style="font-size:13px">No more book moves — you’ve left known theory.</div>`; }
    else moves.innerHTML = keys.sort((a, b) => cont[b].count - cont[a].count).map(k => `<div class="lrow exmv" data-m="${NX.esc(k)}" style="padding:10px 13px"><b style="font-family:var(--mono);min-width:52px">${NX.esc(k)}</b><div class="track" style="flex:1;max-width:160px"><div class="fill" style="width:${Math.round(cont[k].count / total * 100)}%"></div></div><span class="faint" style="font-size:11.5px;margin-left:auto">${[...cont[k].names].slice(0, 2).join(', ')}</span></div>`).join('');
    // which openings match current path exactly / by prefix
    const matches = O.filter(o => { const L = o.line; let i = 0; while (i < path.length && i < L.length && L[i] === path[i]) i++; return i === path.length && path.length > 0; });
    card.querySelector('#exMatch').innerHTML = matches.length ? `<div class="note">${IC('compass')}<div>Transposes to: ${matches.map(o => `<a style="cursor:pointer" data-open="${o.id}">${NX.esc(o.name)}</a>`).join(', ')}</div></div>` : '';
    NX.on(card.querySelector('#exMatch'), 'click', '[data-open]', (e, t) => NX.go('opening:' + t.dataset.open));
    if (path.length) { let bq = card.querySelector('#exBack'); if (!bq) { bq = NX.h(`<button class="btn sm ghost block" id="exBack" style="margin-top:10px">${IC('prev')} Take back</button>`); moves.after(bq); bq.onclick = () => { path.pop(); paint(); }; } }
  }
  NX.on(card.querySelector('#exMoves') ? card : card, 'click', '.exmv', (e, t) => { path.push(t.dataset.m); paint(); });
  card.querySelector('#exReset').onclick = () => { path = []; const b = card.querySelector('#exBack'); if (b) b.remove(); paint(); };
  paint();
}

/* ============================================================ repertoire + flashcards */
function renderRepertoire(body) {
  const rep = S.state.openings.repertoire;
  const due = S.dueCards().filter(id => window.openingById(id));
  const total = rep.w.length + rep.b.length;
  body.appendChild(NX.h(`<div class="card" style="margin-bottom:16px"><div class="row ac" style="gap:16px;flex-wrap:wrap">
    <div class="stat" style="flex:1;min-width:150px"><div class="top">${IC('repertoire')} Lines saved</div><div class="big">${total}</div></div>
    <div class="stat" style="flex:1;min-width:150px"><div class="top">${IC('refresh')} Due for review</div><div class="big">${due.length}</div></div>
    <button class="btn primary lg" id="rvStart" ${due.length ? '' : 'disabled'}>${IC('brain')} Review ${due.length} card${due.length !== 1 ? 's' : ''}</button>
  </div></div>`));
  body.querySelector('#rvStart').onclick = () => startFlashcards(due);
  ['w', 'b'].forEach(col => {
    const list = rep[col];
    body.appendChild(NX.h(`<div class="card" style="margin-bottom:14px"><div class="card-h">${IC('repertoire')}<h3>${col === 'w' ? 'White' : 'Black'} repertoire</h3></div>
      ${list.length ? `<div class="col" style="gap:8px">${list.map(id => { const o = window.openingById(id); return o ? `<div class="lrow" data-open="${id}"><div class="ico">${IC('compass')}</div><div style="flex:1"><b>${NX.esc(o.name)}</b><div class="sub">${NX.esc(o.eco)} · ${o.line.slice(0, 6).join(' ')}</div></div><button class="btn sm danger rmrep" data-id="${id}" data-col="${col}">${IC('x')}</button></div>` : ''; }).join('')}</div>`
        : `<div class="empty" style="padding:24px">${IC('repertoire')}<p>No ${col === 'w' ? 'White' : 'Black'} openings yet. Add some from the Library.</p></div>`}</div>`));
  });
  NX.on(body, 'click', '.rmrep', (e, t) => { e.stopPropagation(); S.removeFromRepertoire(t.dataset.id, t.dataset.col); renderRepertoire(clearBody(body)); });
  NX.on(body, 'click', '[data-open]', (e, t) => { if (!e.target.closest('.rmrep')) NX.go('opening:' + t.dataset.open); });
}
function clearBody(body) { body.innerHTML = ''; return body; }

function startFlashcards(dueIds) {
  if (!dueIds.length) return;
  let qi = 0, correct = 0;
  const run = () => {
    const o = window.openingById(dueIds[qi]);
    // ask for a move partway through the mainline (trained side)
    const trainWhite = S.state.openings.repertoire.w.includes(o.id);
    const line = o.line;
    // pick a ply belonging to trained side (even=white move index)
    const candidates = []; for (let i = 0; i < Math.min(line.length, 10); i++) if ((i % 2 === 0) === trainWhite) candidates.push(i);
    const ply = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : 0;
    const st = C.newGame(); const s = C.clone(st); for (let i = 0; i < ply; i++) { const m = C.moveFromSAN(s, line[i]); C.makeMove(s, m); }
    const correctSan = line[ply];
    // options: correct + 3 other legal SANs
    const legal = C.legalMoves(s).map(m => C.moveSAN(s, m)).filter(x => x !== correctSan);
    const opts = [correctSan];
    while (opts.length < 4 && legal.length) { const x = legal.splice(Math.floor(Math.random() * legal.length), 1)[0]; opts.push(x); }
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    let answered = false;
    NX.openSheet('Flashcard · ' + o.name, `<div class="row" style="gap:16px;flex-wrap:wrap">
      <div style="width:170px">${NX.miniBoardHTML(C.toFEN(s), !trainWhite)}</div>
      <div style="flex:1;min-width:200px"><div class="chip" style="margin-bottom:8px">${qi + 1} / ${dueIds.length}</div>
      <p style="font-weight:600;margin-bottom:12px">What does ${trainWhite ? 'White' : 'Black'} play on move ${Math.floor(ply / 2) + 1}?</p>
      <div class="col" style="gap:8px" id="fcOpts">${opts.map(op => `<button class="btn fcopt" data-s="${NX.esc(op)}" style="justify-content:flex-start;font-family:var(--mono)">${NX.esc(op)}</button>`).join('')}</div>
      <div id="fcFb" style="margin-top:12px"></div></div></div>`, {
      onMount(bodyEl, close) {
        NX.on(bodyEl.querySelector('#fcOpts'), 'click', '.fcopt', (e, t) => {
          if (answered) return; answered = true; const ok = t.dataset.s === correctSan;
          NX.$$('.fcopt', bodyEl).forEach(b => { b.disabled = true; if (b.dataset.s === correctSan) b.classList.add('primary'); else if (b === t) b.style.borderColor = 'var(--bad)'; });
          if (ok) { correct++; NX.sound.good(); } else NX.sound.bad();
          S.reviewCard(o.id, ok ? 2 : 0);
          bodyEl.querySelector('#fcFb').innerHTML = `<div class="note ${ok ? '' : 'warn'}">${IC(ok ? 'check' : 'info')}<div>${ok ? '<b>Correct.</b> ' : `<b>The move is ${NX.esc(correctSan)}.</b> `}${NX.esc(o.idea.slice(0, 90))}…</div></div>
            <button class="btn primary block" id="fcNext" style="margin-top:12px">${qi + 1 < dueIds.length ? 'Next card' : 'Finish'}</button>`;
          bodyEl.querySelector('#fcNext').onclick = () => { close(); if (qi + 1 < dueIds.length) { qi++; run(); } else { NX.toast(`Review done — ${correct}/${dueIds.length} correct`, 'good'); NX.go('openings', { tab: 'repertoire' }); } };
        });
      },
    });
  };
  run();
}

NX.lineBoard = lineBoard;
})();
