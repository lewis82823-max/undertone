/* Gambit engine wrapper around Stockfish (lite single-threaded, runs in a Web Worker).
   Serialises requests through a queue. Falls back to the built-in JS bot if Stockfish
   can't load (e.g. very old browser). Exposes window.SF. */
(function (root) {
'use strict';
const C = root.Chess, JSBot = root.Bot;
let worker = null, ready = false, busy = false;
const queue = [];
let cur = null, info = { cp: null, mate: null, pv: '', depth: 0 };
const readyWaiters = [];

function send(cmd) { if (worker) worker.postMessage(cmd); }

function init() {
  try {
    worker = new Worker('engine/stockfish.js');
    worker.onmessage = e => handle(typeof e.data === 'string' ? e.data : (e.data && e.data.data) || '');
    worker.onerror = () => { ready = false; worker = null; flushUnavailable(); };
    send('uci');
  } catch (e) { worker = null; ready = false; }
}
function flushUnavailable() { while (queue.length) { const job = queue.shift(); fallback(job); } if (cur) { fallback(cur); cur = null; } }

function handle(line) {
  if (!line) return;
  if (line === 'uciok') { send('setoption name Threads value 1'); send('setoption name Hash value 16'); send('isready'); return; }
  if (line === 'readyok' && !ready) { ready = true; readyWaiters.forEach(fn => fn()); readyWaiters.length = 0; pump(); return; }
  if (!cur) return;
  if (line.indexOf('info ') === 0 && line.indexOf(' pv ') > -1) {
    const d = /\bdepth (\d+)/.exec(line); if (d) info.depth = +d[1];
    const mate = /score mate (-?\d+)/.exec(line);
    const cp = /score cp (-?\d+)/.exec(line);
    if (mate) { info.mate = +mate[1]; info.cp = null; } else if (cp) { info.cp = +cp[1]; info.mate = null; }
    const pv = / pv (.+)$/.exec(line); if (pv) info.pv = pv[1].trim();
  } else if (line.indexOf('bestmove') === 0) {
    const bm = line.split(/\s+/)[1];
    const job = cur; cur = null; busy = false;
    const res = { bestmove: bm === '(none)' ? null : bm, cp: info.cp, mate: info.mate, pv: info.pv, depth: info.depth };
    try { job.cb(res); } catch (e) {}
    pump();
  }
}

function pump() {
  if (!ready || busy || !queue.length) return;
  cur = queue.shift(); busy = true; info = { cp: null, mate: null, pv: '', depth: 0 };
  const o = cur.opts;
  if (o.analyse) { send('setoption name UCI_LimitStrength value false'); send('setoption name Skill Level value 20'); }
  else if (o.elo < 1320) { send('setoption name UCI_LimitStrength value false'); send('setoption name Skill Level value ' + skillFor(o.elo)); }
  else { send('setoption name UCI_LimitStrength value true'); send('setoption name UCI_Elo value ' + Math.min(2850, Math.max(1320, o.elo | 0))); }
  send('position fen ' + o.fen);
  if (o.depth) send('go depth ' + o.depth);
  else send('go movetime ' + (o.movetime || 600));
}
function skillFor(elo) { return Math.max(0, Math.min(13, Math.round((elo - 250) / 82))); }

function enqueue(opts, cb) {
  if (!worker && !ready) { fallback({ opts, cb }); return; }
  queue.push({ opts, cb }); pump();
}
/* fallback to the simple JS bot when Stockfish is unavailable */
function fallback(job) {
  try {
    const st = C.fromFEN(job.opts.fen);
    if (job.opts.analyse) { const m = JSBot.chooseMove(st, 2600); let cp = JSBot.evaluate(st); if (st.turn === 'b') cp = -cp; job.cb({ bestmove: m ? C.SQ_NAMES[m.from] + C.SQ_NAMES[m.to] + (m.promo ? m.promo.toLowerCase() : '') : null, cp, mate: null, pv: '', depth: 0, fallback: true }); }
    else { const m = JSBot.chooseMove(st, job.opts.elo || 1200); job.cb({ bestmove: m ? C.SQ_NAMES[m.from] + C.SQ_NAMES[m.to] + (m.promo ? m.promo.toLowerCase() : '') : null, fallback: true }); }
  } catch (e) { job.cb({ bestmove: null }); }
}

root.SF = {
  get available() { return !!worker; },
  get ready() { return ready; },
  onReady(fn) { if (ready) fn(); else readyWaiters.push(fn); },
  /* play move for `elo`; cb(uciMoveString) */
  move(fen, elo, cb, movetime) { enqueue({ fen, elo, movetime: movetime || moveTimeFor(elo) }, r => cb(r.bestmove)); },
  /* full-strength analysis; cb({bestmove, cp, mate, pv, depth}) — cp is centipawns from side-to-move view */
  analyse(fen, cb, opts) { enqueue({ fen, analyse: true, movetime: (opts && opts.movetime) || 700, depth: opts && opts.depth }, cb); },
};
function moveTimeFor(elo) { return elo < 1000 ? 250 : elo < 1600 ? 400 : elo < 2200 ? 650 : 900; }

init();
})(window);
