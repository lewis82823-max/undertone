/* GRANDMASTER AI coach. Uses Stockfish for every evaluation (never invented) and
   turns the numbers into plain-English feedback: per-move grades, accuracy,
   recurring weaknesses and recommended drills. window.Coach. */
(function (root) {
'use strict';
const C = root.Chess, SF = root.SF;
const VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

function winPct(cp) { return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1); }
function moveAccuracy(wBefore, wAfter) { if (wAfter >= wBefore) return 100; return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (wBefore - wAfter)) - 3.1669)); }
function material(st, color) { let s = 0; for (const p of st.board) if (p && C.colorOf(p) === color) s += VAL[p.toUpperCase()]; return s; }
function classify(loss) {
  if (loss <= 10) return ['Best', 'best'];
  if (loss <= 25) return ['Great', 'best'];
  if (loss <= 55) return ['Good', 'good'];
  if (loss <= 110) return ['Inaccuracy', 'inac'];
  if (loss <= 220) return ['Mistake', 'mist'];
  return ['Blunder', 'blun'];
}
function phaseOf(ply, st) { if (ply < 16) return 'opening'; const pieces = st.board.filter(p => p && p.toUpperCase() !== 'P' && p.toUpperCase() !== 'K').length; return pieces <= 6 ? 'endgame' : 'middlegame'; }

/* Analyse a finished game. moves = array of SAN strings. */
function analyseGame(moves, opts) {
  opts = opts || {};
  const mt = opts.movetime || 220;
  const states = [C.newGame()];
  const sans = [];
  for (const san of moves) { const prev = C.clone(states[states.length - 1]); const m = C.moveFromSAN(prev, san); if (!m) break; C.makeMove(prev, m); states.push(prev); sans.push({ san, m }); }
  const N = sans.length;
  const whitePov = new Array(N + 1).fill(0);   // cp, white POV
  const bestAt = new Array(N + 1).fill(null);  // best uci at each state
  const mateAt = new Array(N + 1).fill(null);

  return new Promise(resolve => {
    let i = 0;
    const step = () => {
      if (i > N) return finish();
      if (opts.onProgress) opts.onProgress(i, N);
      SF.analyse(C.toFEN(states[i]), r => {
        let cp = r.mate != null ? (r.mate > 0 ? 1600 : -1600) : (r.cp || 0);
        if (states[i].turn === 'b') cp = -cp;         // flip to white POV
        whitePov[i] = cp; bestAt[i] = r.bestmove; mateAt[i] = r.mate != null ? (states[i].turn === 'w' ? r.mate : -r.mate) : null;
        i++; step();
      }, { movetime: mt });
    };
    const finish = () => {
      const plies = [], acc = { w: [], b: [] }, counts = {};
      let bookDepth = detectBookDepth(sans.map(s => s.san));
      for (let k = 0; k < N; k++) {
        const mover = states[k].turn;                 // 'w' | 'b'
        const sign = mover === 'w' ? 1 : -1;
        const before = whitePov[k] * sign, after = whitePov[k + 1] * sign;
        const loss = Math.max(0, before - after);
        let [label, cls] = classify(loss);
        if (k < bookDepth) { label = 'Book'; cls = 'book'; }
        // brilliant: a best move that sacrifices material yet forces/keeps a winning game
        else if (cls === 'best') {
          const matBefore = material(states[k], mover), matAfter = material(states[k + 1], mover);
          const sacrificed = matBefore - matAfter + capturedValue(states[k], sans[k].m);
          const mateFor = mateAt[k + 1] != null && (mover === 'w' ? mateAt[k + 1] < 0 : mateAt[k + 1] > 0);
          if ((sacrificed >= 2 && after >= 120) || (sacrificed >= 1 && mateFor)) { label = 'Brilliant'; cls = 'brilliant'; }
        }
        const bestSan = bestAt[k] ? uciToSan(states[k], bestAt[k]) : '';
        const played = sans[k].san;
        const wBefore = winPct(before), wAfter = winPct(after);
        acc[mover].push(moveAccuracy(wBefore, wAfter));
        counts[label] = (counts[label] || 0) + 1;
        plies.push({ ply: k, san: played, label, cls, loss, bestSan, phase: phaseOf(k, states[k]), evalWhite: whitePov[k + 1], text: explain(label, cls, played, bestSan, loss, sans[k].m, states[k]) });
      }
      const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 100;
      const you = opts.youColor || 'w';
      const result = {
        plies, N,
        accuracy: { w: avg(acc.w), b: avg(acc.b), you: avg(acc[you]) },
        counts,
        weaknesses: weaknesses(plies, you),
        drills: [],
      };
      result.drills = drills(result, you);
      resolve(result);
    };
    step();
  });
}

function capturedValue(st, m) { const t = st.board[m.to]; let v = t ? VAL[t.toUpperCase()] : 0; if (m.flag === 'ep') v = 1; return v; }
function uciToSan(st, uci) { const m = C.moveFromSAN(st, uci); return m ? C.moveSAN(st, m) : uci; }
function detectBookDepth(sans) {
  const O = root.OPENINGS || (root.CONTENT && root.CONTENT.OPENINGS) || []; let best = 0;
  for (const o of O) {
    const line = o.line || (o.mainline && o.mainline.map(x => x.san)) || [];
    let n = 0; while (n < sans.length && n < line.length && sans[n] === line[n]) n++; if (n > best) best = n;
  }
  return Math.min(best, sans.length);
}

function explain(label, cls, played, bestSan, loss, m, st) {
  const cap = m.capture ? 'capture ' : '';
  switch (cls) {
    case 'book': return 'A well-known opening move — right out of theory.';
    case 'brilliant': return `Brilliant! ${played} is a sacrifice that works — the best move on the board and hard to find.`;
    case 'best': return loss <= 10 ? `${played} is the engine\'s top choice. Excellent.` : `${played} keeps your advantage — a strong, accurate move.`;
    case 'good': return `${played} is a sound move that holds the position.`;
    case 'inac': return `Slightly imprecise. ${bestSan} was a touch better here.`;
    case 'mist': return `A mistake — this hands back some of your position. ${bestSan} was clearly stronger.`;
    case 'blun': return `Blunder. ${played} loses serious ground${loss >= 400 ? ' (around ' + (loss / 100).toFixed(1) + ' points)' : ''}. ${bestSan} was the move.`;
    default: return '';
  }
}

function weaknesses(plies, you) {
  const mine = plies.filter(p => (p.ply % 2 === 0) === (you === 'w'));
  const bad = mine.filter(p => p.cls === 'blun' || p.cls === 'mist');
  const out = [];
  if (!mine.length) return out;
  const byPhase = { opening: 0, middlegame: 0, endgame: 0 };
  bad.forEach(p => byPhase[p.phase]++);
  const worst = Object.entries(byPhase).sort((a, b) => b[1] - a[1])[0];
  if (worst && worst[1] >= 2) out.push({ icon: 'target', title: `Watch the ${worst[0]}`, text: `Most of your errors came in the ${worst[0]} — ${worst[1]} slip${worst[1] > 1 ? 's' : ''} this game.` });
  const blunders = bad.filter(p => p.cls === 'blun').length;
  if (blunders >= 2) out.push({ icon: 'eye', title: 'Blunder-check every move', text: 'Before you move, scan for your opponent\'s checks, captures and threats. A one-second safety check prevents most blunders.' });
  const inac = mine.filter(p => p.cls === 'inac').length;
  if (!bad.length && inac <= 2) out.push({ icon: 'medal', title: 'Clean game', text: 'No real mistakes — your decisions were consistently sound. Keep it up.' });
  else if (inac >= 3) out.push({ icon: 'compass', title: 'Sharpen your precision', text: `${inac} small inaccuracies added up. Slow down in quiet positions and compare candidate moves.` });
  return out.slice(0, 3);
}

function drills(result, you) {
  const d = [];
  const mine = result.plies.filter(p => (p.ply % 2 === 0) === (you === 'w'));
  const blunders = mine.filter(p => p.cls === 'blun').length;
  const endErrs = mine.filter(p => (p.cls === 'blun' || p.cls === 'mist') && p.phase === 'endgame').length;
  const openErrs = mine.filter(p => (p.cls === 'blun' || p.cls === 'mist') && p.phase === 'opening').length;
  if (blunders >= 1) d.push({ icon: 'puzzle', title: 'Tactics trainer', text: 'Solve rated puzzles to sharpen your eye for captures and threats.', go: 'puzzles' });
  if (endErrs >= 1) d.push({ icon: 'dumbbell', title: 'Endgame practice', text: 'Drill the essential endgames — K+Q, K+R and K+P vs K.', go: 'learn:endgames' });
  if (openErrs >= 1) d.push({ icon: 'book', title: 'Opening study', text: 'Review your opening so you reach the middlegame on familiar ground.', go: 'learn:openings' });
  if (!d.length) d.push({ icon: 'swords', title: 'Play a stronger bot', text: 'You played accurately — try an opponent 150–200 points higher to keep improving.', go: 'play' });
  return d.slice(0, 3);
}

/* Quick one-position hint/eval for live play. cb({bestSan, cp, mate}) */
function hint(fen, cb) { SF.analyse(fen, r => { const st = C.fromFEN(fen); cb({ bestSan: r.bestmove ? uciToSan(st, r.bestmove) : null, cp: r.cp, mate: r.mate }); }, { movetime: 500 }); }

root.Coach = { analyseGame, hint, winPct };
})(window);
