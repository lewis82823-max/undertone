/* NEXUS — AI Coach (conversational + game review) and Analysis Studio.
   Engine evaluations come from Stockfish; natural-language explanations come from a
   built-in rule-based knowledge base (clearly labelled — not an LLM). */
(function () {
'use strict';
const NX = window.NX, S = window.Store, C = window.Chess, IC = window.IC, Coach = window.Coach;

/* ============================================================ shared analysis renderer */
function runAnalysis(host, sans, opts) {
  opts = opts || {};
  const youColor = opts.youColor || 'w';
  host.innerHTML = '';
  const prog = NX.h(`<div class="card" style="text-align:center;padding:40px"><div class="load-bar" style="margin:0 auto 16px"><i></i></div>
    <b>Analysing with Stockfish…</b><p class="muted" id="anProg" style="margin-top:6px">Preparing…</p></div>`);
  host.appendChild(prog);
  Coach.analyseGame(sans, {
    youColor, movetime: S.can('elite') ? 300 : 200,
    onProgress: (i, n) => { const p = host.querySelector('#anProg'); if (p) p.textContent = `Position ${i} of ${n}`; },
  }).then(res => { S.unlock('analyse'); if (res.plies.some(p => p.cls === 'brilliant')) S.unlock('brilliant'); S.save(); renderResult(host, sans, res, opts); })
    .catch(e => { host.innerHTML = `<div class="empty">${IC('info')}<p>Analysis failed: ${NX.esc(e.message)}</p></div>`; });
}

function renderResult(host, sans, res, opts) {
  host.innerHTML = '';
  const youColor = opts.youColor || 'w';
  // build states
  const states = [C.newGame()]; const s = C.clone(states[0]);
  for (const san of sans) { const m = C.moveFromSAN(s, san); if (!m) break; C.makeMove(s, m); states.push(C.clone(s)); }
  let ply = states.length - 1;

  const youAcc = res.accuracy[youColor];
  const grade = youAcc >= 95 ? ['Exceptional', 'var(--brilliant)'] : youAcc >= 85 ? ['Excellent', 'var(--good)'] : youAcc >= 72 ? ['Good', 'var(--good)'] : youAcc >= 60 ? ['Decent', 'var(--warn)'] : ['Needs work', 'var(--bad)'];

  const layout = NX.h(`<div class="fade">
    <div class="grid g4" style="margin-bottom:16px">
      <div class="stat"><div class="top">${IC('gauge')} Your accuracy</div><div class="big" style="color:${grade[1]}">${youAcc}%</div><div class="sub">${grade[0]}</div></div>
      <div class="stat"><div class="top">${IC('check')} White</div><div class="big">${res.accuracy.w}%</div><div class="sub">accuracy</div></div>
      <div class="stat"><div class="top">${IC('check')} Black</div><div class="big">${res.accuracy.b}%</div><div class="sub">accuracy</div></div>
      <div class="stat"><div class="top">${IC('sparkle')} Highlights</div><div class="big">${(res.counts.Brilliant || 0) + (res.counts.Best || 0)}</div><div class="sub">${res.counts.Brilliant ? res.counts.Brilliant + ' brilliant · ' : ''}${res.counts.Best || 0} best</div></div>
    </div>
    <div class="grid" style="grid-template-columns:minmax(0,440px) 1fr;gap:22px;align-items:start">
      <div class="col" style="gap:14px">
        <div class="card" id="anBoard"></div>
        <div class="card"><div class="card-h">${IC('activity')}<h3>Evaluation graph</h3></div><canvas class="evalgraph" id="anGraph"></canvas></div>
      </div>
      <div class="col" style="gap:14px">
        <div class="card"><div class="card-h">${IC('info')}<h3>Move commentary</h3></div><div id="anComment"><p class="muted" style="font-size:13px">Step through the moves to see the coach’s notes.</p></div></div>
        <div class="card"><div class="row wrap" style="gap:6px">${countChips(res.counts)}</div></div>
        <div class="card"><div class="card-h">${IC('list')}<h3>Moves</h3></div><div class="moves" id="anMoves" style="max-height:240px"></div></div>
      </div>
    </div>
    ${res.weaknesses.length ? `<div class="card" style="margin-top:16px"><div class="card-h">${IC('target')}<h3>What to work on</h3></div><div class="grid g3">${res.weaknesses.map(w => `<div class="lrow" style="cursor:default"><div class="ico">${IC(w.icon)}</div><div><b>${NX.esc(w.title)}</b><div class="sub">${NX.esc(w.text)}</div></div></div>`).join('')}</div></div>` : ''}
    ${res.drills.length ? `<div class="card" style="margin-top:16px"><div class="card-h">${IC('dumbbell')}<h3>Recommended training</h3></div><div class="grid g3" id="anDrills">${res.drills.map(d => `<div class="lrow" data-go="${d.go}"><div class="ico">${IC(d.icon)}</div><div style="flex:1"><b>${NX.esc(d.title)}</b><div class="sub">${NX.esc(d.text)}</div></div><span class="chev">${IC('chev')}</span></div>`).join('')}</div></div>` : ''}
    <div class="row" style="margin-top:16px;gap:10px"><button class="btn" id="anExport">${IC('download')} Download report</button><button class="btn ghost" id="anAgain">${IC('refresh')} Analyse another</button></div>
  </div>`);
  host.appendChild(layout);
  NX.applyBoardTheme(layout.querySelector('#anBoard'));
  const bw = NX.h('<div class="board-wrap"><div class="anb"></div></div>');
  layout.querySelector('#anBoard').appendChild(bw);
  let flip = youColor === 'b';
  const bd = window.makeBoard(bw.querySelector('.anb'), () => states[ply], { flip, interactive: false, anim: true });

  function lastMove() { return ply > 0 ? C.moveFromSAN(states[ply - 1], sans[ply - 1]) : null; }
  function renderMoves() {
    const ml = layout.querySelector('#anMoves'); let html = '';
    for (let i = 0; i < res.plies.length; i += 2) {
      html += `<div class="mv-row"><span class="no">${i / 2 + 1}.</span>${cell(i)}${res.plies[i + 1] ? cell(i + 1) : '<span></span>'}</div>`;
    }
    ml.innerHTML = html; const onEl = ml.querySelector('.mv.on'); if (onEl) onEl.scrollIntoView({ block: 'nearest' });
  }
  function cell(i) { const p = res.plies[i]; return `<span class="mv ${ply === i + 1 ? 'on' : ''}" data-ply="${i + 1}">${p.san} <span class="annot a-${p.cls}" style="padding:0 4px;font-size:9px">${sym(p.cls)}</span></span>`; }
  function showComment() {
    const c = layout.querySelector('#anComment');
    if (ply === 0) { c.innerHTML = '<p class="muted" style="font-size:13px">Starting position.</p>'; return; }
    const p = res.plies[ply - 1];
    c.innerHTML = `<div class="row ac" style="gap:8px;margin-bottom:8px"><span class="annot a-${p.cls}">${sym(p.cls)} ${p.label}</span><b style="font-family:var(--mono)">${p.san}</b></div>
      <p class="muted" style="font-size:13.5px;line-height:1.5">${NX.esc(p.text)}</p>
      ${p.bestSan && p.cls !== 'best' && p.cls !== 'brilliant' && p.cls !== 'book' ? `<div class="note" style="margin-top:10px">${IC('bulb')}<div>Engine’s choice: <b style="font-family:var(--mono)">${NX.esc(p.bestSan)}</b></div></div>` : ''}`;
  }
  function drawGraph() {
    const cv = layout.querySelector('#anGraph'); const w = cv.clientWidth, hh = 120; cv.width = w * 2; cv.height = hh * 2; const ctx = cv.getContext('2d'); ctx.scale(2, 2);
    ctx.clearRect(0, 0, w, hh);
    const evals = [0, ...res.plies.map(p => p.evalWhite)];
    const clamp = v => Math.max(-600, Math.min(600, v));
    ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(0, 0, w, hh / 2);
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.beginPath(); ctx.moveTo(0, hh / 2); ctx.lineTo(w, hh / 2); ctx.stroke();
    ctx.beginPath();
    evals.forEach((e, i) => { const x = i / (evals.length - 1 || 1) * w; const y = hh / 2 - clamp(e) / 600 * (hh / 2 - 6); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.lineTo(w, hh / 2); ctx.lineTo(0, hh / 2); ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, hh); grad.addColorStop(0, 'rgba(217,178,95,.35)'); grad.addColorStop(1, 'rgba(217,178,95,.02)'); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath(); evals.forEach((e, i) => { const x = i / (evals.length - 1 || 1) * w; const y = hh / 2 - clamp(e) / 600 * (hh / 2 - 6); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.strokeStyle = '#d9b25f'; ctx.lineWidth = 1.5; ctx.stroke();
    // current ply marker
    const x = ply / (evals.length - 1 || 1) * w; ctx.strokeStyle = 'rgba(240,214,154,.6)'; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, hh); ctx.stroke();
    cv.onclick = (e) => { const rect = cv.getBoundingClientRect(); const frac = (e.clientX - rect.left) / rect.width; goto(Math.round(frac * (evals.length - 1))); };
  }
  function goto(p) { ply = Math.max(0, Math.min(states.length - 1, p)); bd.setLast(lastMove()); bd.render(); renderMoves(); showComment(); drawGraph(); }
  NX.on(layout.querySelector('#anMoves'), 'click', '.mv', (e, t) => goto(+t.dataset.ply));
  NX.on(layout, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
  layout.querySelector('#anExport').onclick = () => downloadReport(sans, res, opts);
  layout.querySelector('#anAgain').onclick = () => NX.go('analysis');
  // keyboard nav
  NX._onKey = (e) => { if (e.key === 'ArrowLeft') goto(ply - 1); else if (e.key === 'ArrowRight') goto(ply + 1); };
  goto(ply);
  setTimeout(drawGraph, 50); window.addEventListener('resize', drawGraph);
}
const SYM = { brilliant: '!!', best: '!', good: '✓', book: '📖', inac: '?!', mist: '?', blun: '??' };
function sym(cls) { return SYM[cls] || ''; }
function countChips(counts) {
  const order = [['Brilliant', 'brilliant'], ['Best', 'best'], ['Great', 'best'], ['Good', 'good'], ['Book', 'book'], ['Inaccuracy', 'inac'], ['Mistake', 'mist'], ['Blunder', 'blun']];
  return order.filter(([l]) => counts[l]).map(([l, cls]) => `<span class="annot a-${cls}">${counts[l]} ${l}</span>`).join('');
}
function downloadReport(sans, res, opts) {
  let txt = `NEXUS CHESS — GAME ANALYSIS REPORT\n${'='.repeat(40)}\n`;
  txt += `Accuracy — White ${res.accuracy.w}%  Black ${res.accuracy.b}%\n\n`;
  const states = [C.newGame()]; const s = C.clone(states[0]);
  txt += 'Moves:\n';
  res.plies.forEach((p, i) => { txt += `${i % 2 === 0 ? (i / 2 + 1) + '. ' : '   '}${p.san} [${p.label}]${p.bestSan && p.cls !== 'best' && p.cls !== 'brilliant' && p.cls !== 'book' ? ' (best: ' + p.bestSan + ')' : ''}\n     ${p.text}\n`; });
  if (res.weaknesses.length) { txt += `\nWhat to work on:\n`; res.weaknesses.forEach(w => txt += ` - ${w.title}: ${w.text}\n`); }
  txt += `\nGenerated by Nexus Chess · engine: Stockfish\n`;
  const blob = new Blob([txt], { type: 'text/plain' }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'nexus-analysis.txt'; a.click(); URL.revokeObjectURL(url);
  NX.toast('Report downloaded', 'good');
}

/* ============================================================ AI Coach view */
NX.view('coach', (host, param, opts) => {
  opts = opts || {};
  if (opts.moves && opts.moves.length) {
    host.appendChild(NX.h(NX.pageHeader('AI Coach', 'Game Review', `Stockfish-powered review of your game vs ${NX.esc(opts.oppName || 'opponent')}.`)));
    const box = NX.h('<div></div>'); host.appendChild(box);
    runAnalysis(box, opts.moves, { youColor: opts.youColor });
    return;
  }
  host.appendChild(NX.h(NX.pageHeader('AI Coach', 'Your Coach', 'Ask a chess question, review your last game, or get a hint for any position.')));
  const lastGame = S.state.games[0];
  host.appendChild(NX.h(`<div class="grid g3" style="margin-bottom:18px">
    <div class="lrow" id="cRevLast"><div class="ico">${IC('brain')}</div><div style="flex:1"><b>Review last game</b><div class="sub">${lastGame ? 'vs ' + NX.esc(lastGame.oppName) + ' · ' + lastGame.moves.length + ' moves' : 'No games yet'}</div></div><span class="chev">${IC('chev')}</span></div>
    <div class="lrow" data-go="analysis"><div class="ico">${IC('chart')}</div><div style="flex:1"><b>Analysis Studio</b><div class="sub">Import a PGN & analyse</div></div><span class="chev">${IC('chev')}</span></div>
    <div class="lrow" id="cPos"><div class="ico">${IC('bulb')}</div><div style="flex:1"><b>Hint for a position</b><div class="sub">Paste a FEN</div></div><span class="chev">${IC('chev')}</span></div>
  </div>`));

  // conversational coach
  const chat = NX.h(`<div class="card"><div class="card-h">${IC('brain')}<h3>Ask the coach</h3>
    <span class="chip" style="margin-left:auto" title="How this works">${IC('info')} rule-based</span></div>
    <div class="note" style="margin-bottom:14px">${IC('info')}<div>Answers come from a built-in chess knowledge base (not a large language model). Position evaluations and hints use the <b>Stockfish</b> engine.</div></div>
    <div id="chatLog" style="display:flex;flex-direction:column;gap:12px;max-height:340px;overflow-y:auto;margin-bottom:14px"></div>
    <div class="row wrap" style="gap:6px;margin-bottom:10px" id="chatSugg"></div>
    <div class="row" style="gap:8px"><input class="input" id="chatIn" placeholder="e.g. What is a fork? How do I improve?"><button class="btn primary" id="chatSend">${IC('arrowRight')}</button></div>
  </div>`);
  host.appendChild(chat);
  host.querySelector('#cRevLast').onclick = () => { if (!lastGame) { NX.toast('Play a game first', 'bad'); return; } NX.go('coach', { moves: lastGame.moves, youColor: lastGame.you, oppName: lastGame.oppName }); };
  host.querySelector('#cPos').onclick = positionHint;
  NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));

  const log = chat.querySelector('#chatLog');
  const addMsg = (who, html) => { log.appendChild(NX.h(`<div class="row" style="gap:10px;${who === 'you' ? 'flex-direction:row-reverse' : ''}">
    <div class="av" style="width:30px;height:30px;flex:none;font-size:13px;background:${who === 'you' ? 'linear-gradient(145deg,' + S.state.profile.avatarColor + ',' + NX.shade(S.state.profile.avatarColor, -30) + ')' : 'linear-gradient(145deg,#8a6fb5,#5a4a7a)'}">${who === 'you' ? NX.esc(S.state.profile.username.slice(0, 1).toUpperCase()) : '♟'}</div>
    <div style="background:${who === 'you' ? 'var(--panel3)' : 'var(--panel)'};border:1px solid var(--line);border-radius:12px;padding:10px 13px;max-width:80%;font-size:13.5px;line-height:1.5">${html}</div></div>`));
    log.scrollTop = log.scrollHeight; };
  addMsg('coach', 'Hi! I’m your Nexus coach. Ask me about openings, tactics, strategy or how to improve — or tap a suggestion below.');
  const sugg = ['How do I improve?', 'What is a fork?', 'Explain the pin', 'Best opening for beginners?', 'How to avoid blunders?', 'Endgame tips'];
  chat.querySelector('#chatSugg').innerHTML = sugg.map(q => `<span class="chip" data-q="${NX.esc(q)}" style="cursor:pointer">${NX.esc(q)}</span>`).join('');
  NX.on(chat.querySelector('#chatSugg'), 'click', '[data-q]', (e, t) => { ask(t.dataset.q); });
  const send = () => { const v = chat.querySelector('#chatIn').value.trim(); if (v) { chat.querySelector('#chatIn').value = ''; ask(v); } };
  chat.querySelector('#chatSend').onclick = send;
  chat.querySelector('#chatIn').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  function ask(q) { addMsg('you', NX.esc(q)); setTimeout(() => addMsg('coach', coachAnswer(q)), 250); }
});

function positionHint() {
  NX.openSheet('Hint for a position', `<div class="field"><label>FEN</label><input class="input" id="fenIn" placeholder="${C.START_FEN}" value="${C.START_FEN}"></div>
    <button class="btn primary block" id="fenGo">${IC('bulb')} Get engine hint</button><div id="fenOut" style="margin-top:14px"></div>`, {
    onMount(body) {
      body.querySelector('#fenGo').onclick = () => {
        let fen = body.querySelector('#fenIn').value.trim() || C.START_FEN; let st;
        try { st = C.fromFEN(fen); if (!C.legalMoves(st).length) throw 0; } catch (e) { body.querySelector('#fenOut').innerHTML = `<div class="note warn">${IC('info')}<div>That doesn’t look like a valid position.</div></div>`; return; }
        body.querySelector('#fenOut').innerHTML = `<div class="skl" style="height:60px"></div>`;
        Coach.hint(fen, r => {
          body.querySelector('#fenOut').innerHTML = `<div style="width:170px;margin-bottom:12px">${NX.miniBoardHTML(fen, st.turn === 'b')}</div>
          <div class="note">${IC('bulb')}<div><b>Best move:</b> ${r.bestSan ? '<span style="font-family:var(--mono)">' + NX.esc(r.bestSan) + '</span>' : '—'} · <b>Eval:</b> ${r.mate != null ? 'Mate in ' + Math.abs(r.mate) : ((r.cp || 0) >= 0 ? '+' : '') + ((r.cp || 0) / 100).toFixed(1)} <span class="faint">(${st.turn === 'w' ? 'White' : 'Black'} to move, Stockfish)</span></div></div>`;
        });
      };
    },
  });
}

/* ---- rule-based knowledge base ---- */
function coachAnswer(qRaw) {
  const q = qRaw.toLowerCase();
  const kb = [
    { k: ['improve', 'get better', 'progress', 'rating up'], a: 'The fastest way to improve: <b>(1)</b> solve tactics daily — most games are decided by them; <b>(2)</b> after every game, check where the evaluation swung and why; <b>(3)</b> learn key endgames (K+P vs K, Lucena, Philidor); <b>(4)</b> play slower games so you can calculate. Use our Tactics, Analysis Studio and Courses for each of these.' },
    { k: ['fork'], a: 'A <b>fork</b> is one piece attacking two or more targets at once — the opponent can only save one. Knights are the best forkers because their attack can’t be blocked. The deadliest is the royal fork: knight hits king and queen together. Look for enemy pieces a knight’s-move apart.' },
    { k: ['pin'], a: 'A <b>pin</b> freezes a piece because moving it would expose something more valuable behind it. An <i>absolute</i> pin is against the king (the piece legally can’t move). Once a piece is pinned, pile more attackers on it — it can’t run.' },
    { k: ['skewer'], a: 'A <b>skewer</b> is a pin in reverse: a valuable piece is attacked in front, and when it moves, a lesser piece behind it falls. Checks that line the king up with the queen often win material by skewer.' },
    { k: ['discover'], a: 'A <b>discovered attack</b> happens when you move one piece to unleash an attack from a piece behind it. A discovered <i>check</i> is brutal — the opponent must deal with the check while your moving piece grabs material.' },
    { k: ['blunder', 'avoid mistake', 'hang'], a: 'To cut blunders: before every move, do a one-second safety check — look at every <b>check, capture and threat</b> your opponent has. Ask “is anything of mine undefended?” This single habit prevents most losses. Our Analysis Studio flags exactly where blunders happened in your games.' },
    { k: ['opening', 'beginner', 'first opening', 'what opening'], a: 'For beginners I recommend the <b>Italian Game</b> (1.e4 e5 2.Nf3 Nc6 3.Bc4) with White and the <b>Caro-Kann</b> or <b>Scandinavian</b> with Black — all easy to learn and principle-based. Open the Opening Explorer to study them with interactive boards.' },
    { k: ['endgame', 'ending'], a: 'Start with these endings: <b>K+P vs K</b> (opposition & key squares), <b>Lucena</b> (winning rook ending — “build a bridge”) and <b>Philidor</b> (the drawing method). They come up constantly. Try the Endgame Trainer in Tactics to play them out against the engine.' },
    { k: ['tactic', 'combination'], a: 'Tactics are short forcing sequences that win material or mate — forks, pins, skewers, discovered attacks, deflection and sacrifices. The way to get good at them is volume: solve a few every day in the Tactics trainer and your pattern recognition will soar.' },
    { k: ['castle', 'castling'], a: 'Castle early — usually within the first 7–10 moves — to tuck your king safely behind its pawns and connect your rooks. Don’t push the pawns in front of your castled king without a good reason.' },
    { k: ['sicilian'], a: 'The <b>Sicilian (1...c5)</b> is Black’s most ambitious answer to 1.e4, fighting for d4 asymmetrically and playing for a win. It’s sharp — pick one system (Najdorf, Taimanov or Dragon) and learn its plans. See the Opening Explorer.' },
    { k: ['time', 'clock'], a: 'Spend your clock time on critical, complex positions and move quickly in familiar or simple ones. Never drift into time trouble in a quiet position, and always keep a buffer for the end of the game.' },
    { k: ['sacrifice', 'sac'], a: 'A <b>sacrifice</b> gives up material for something greater — a mating attack, the initiative, or a winning endgame. A sound sacrifice is backed by concrete calculation: count the forcing follow-up to the end before you commit.' },
  ];
  for (const e of kb) if (e.k.some(k => q.includes(k))) return e.a;
  if (/\b[a-h][1-8]\b|fen|position|evaluate|best move/.test(q)) return 'For a specific position, tap <b>“Hint for a position”</b> above and paste the FEN — I’ll give you Stockfish’s best move and evaluation.';
  if (/(hello|hi|hey)/.test(q)) return 'Hello! Ask me about any chess concept — openings, tactics, strategy, endgames — or how to improve.';
  return 'Good question! I cover openings, tactics (forks, pins, skewers, discovered attacks, sacrifices), strategy, endgames, and how to improve. Try rephrasing, or for a concrete position use “Hint for a position”. For a full game breakdown, open the Analysis Studio.';
}

/* ============================================================ Analysis Studio */
NX.view('analysis', (host, param, opts) => {
  opts = opts || {};
  if (opts.moves && opts.moves.length) {
    host.appendChild(NX.h(NX.pageHeader('Analysis Studio', 'Game Analysis', 'Engine evaluation, accuracy, blunder detection and move-by-move notes.')));
    const box = NX.h('<div></div>'); host.appendChild(box); runAnalysis(box, opts.moves, opts); return;
  }
  host.appendChild(NX.h(NX.pageHeader('Analysis Studio', 'Analysis Studio', 'Import a PGN or analyse a recent game. Powered by Stockfish.')));
  const lastGames = S.state.games.slice(0, 6);
  host.appendChild(NX.h(`<div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h">${IC('upload')}<h3>Import PGN</h3></div>
      <textarea class="input" id="pgnIn" placeholder="Paste PGN here…&#10;&#10;1. e4 e5 2. Nf3 Nc6 ..."></textarea>
      <div class="row" style="margin-top:12px;gap:8px"><button class="btn primary" id="pgnGo">${IC('chart')} Analyse</button>
      <button class="btn ghost" id="pgnSample">Load sample</button></div>
      <div id="pgnErr"></div>
    </div>
    <div class="card"><div class="card-h">${IC('history')}<h3>Your recent games</h3></div>
      ${lastGames.length ? `<div class="col" style="gap:8px">${lastGames.map((g, i) => `<div class="lrow" data-gi="${i}"><div class="ico">${IC('swords')}</div><div style="flex:1"><b>vs ${NX.esc(g.oppName)}</b><div class="sub">${NX.cap(g.tc)} · ${g.moves.length} moves · ${NX.fmtDate(g.date)}</div></div><span class="chev">${IC('chart')}</span></div>`).join('')}</div>`
      : `<div class="empty">${IC('history')}<p>No games yet. Play one, or import a PGN.</p></div>`}
    </div>
  </div>`));
  host.querySelector('#pgnSample').onclick = () => { host.querySelector('#pgnIn').value = window.PGN.toPGN(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O', 'h3', 'Na5', 'Bc2', 'c5', 'd4', 'Qc7'], { White: 'Sample', Black: 'Sample' }); };
  host.querySelector('#pgnGo').onclick = () => {
    const txt = host.querySelector('#pgnIn').value.trim();
    if (!txt) { host.querySelector('#pgnErr').innerHTML = `<div class="note warn" style="margin-top:10px">${IC('info')}<div>Paste a PGN first.</div></div>`; return; }
    let parsed; try { parsed = window.PGN.parse(txt); } catch (e) { host.querySelector('#pgnErr').innerHTML = `<div class="note warn" style="margin-top:10px">${IC('info')}<div>Couldn’t read that PGN: ${NX.esc(e.message)}</div></div>`; return; }
    if (!parsed.sans.length) { host.querySelector('#pgnErr').innerHTML = `<div class="note warn" style="margin-top:10px">${IC('info')}<div>No moves found in that PGN.</div></div>`; return; }
    NX.go('analysis', { moves: parsed.sans, youColor: 'w', headers: parsed.headers });
  };
  NX.on(host, 'click', '[data-gi]', (e, t) => { const g = lastGames[+t.dataset.gi]; NX.go('analysis', { moves: g.moves, youColor: g.you }); });
});

NX._coach = { runAnalysis };
})();
