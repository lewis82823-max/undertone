/* Kingside bot: evaluation + alpha-beta search, tuned to approximate Elo bands. */
(function (root) {
'use strict';
const C = root.Chess;
const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

// Piece-square tables (from white's view, a1=0). Encourage sane development.
const PST = {
  P: [0,0,0,0,0,0,0,0, 5,10,10,-20,-20,10,10,5, 5,-5,-10,0,0,-10,-5,5, 0,0,0,20,20,0,0,0, 5,5,10,25,25,10,5,5, 10,10,20,30,30,20,10,10, 50,50,50,50,50,50,50,50, 0,0,0,0,0,0,0,0],
  N: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,5,5,0,-20,-40, -30,5,10,15,15,10,5,-30, -30,0,15,20,20,15,0,-30, -30,5,15,20,20,15,5,-30, -30,0,10,15,15,10,0,-30, -40,-20,0,0,0,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  B: [-20,-10,-10,-10,-10,-10,-10,-20, -10,5,0,0,0,0,5,-10, -10,10,10,10,10,10,10,-10, -10,0,10,10,10,10,0,-10, -10,5,5,10,10,5,5,-10, -10,0,5,10,10,5,0,-10, -10,0,0,0,0,0,0,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  R: [0,0,0,5,5,0,0,0, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 5,10,10,10,10,10,10,5, 0,0,0,0,0,0,0,0],
  Q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,5,0,0,0,0,-10, -10,5,5,5,5,5,0,-10, 0,0,5,5,5,5,0,-5, -5,0,5,5,5,5,0,-5, -10,0,5,5,5,5,0,-10, -10,0,0,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  K: [20,30,10,0,0,10,30,20, 20,20,0,0,0,0,20,20, -10,-20,-20,-20,-20,-20,-20,-10, -20,-30,-30,-40,-40,-30,-30,-20, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30],
};
const mirror = i => (7 - (i >> 3)) * 8 + (i & 7);

function evaluate(st) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = st.board[i]; if (!p) continue;
    const up = p.toUpperCase(), white = p === up;
    const v = VAL[up] + PST[up][white ? i : mirror(i)];
    score += white ? v : -v;
  }
  return st.turn === 'w' ? score : -score; // side-to-move relative
}

function orderMoves(moves) {
  // MVV-LVA: captures of big pieces by small pieces first
  return moves.map(m => {
    let s = 0;
    if (m.capture) s = 10 * VAL[m.capture.toUpperCase()] - VAL[m.piece.toUpperCase()] + 10000;
    if (m.promo) s += VAL[m.promo.toUpperCase()];
    return { m, s };
  }).sort((a, b) => b.s - a.s).map(x => x.m);
}

function quiesce(st, alpha, beta, nodes) {
  let stand = evaluate(st);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  const caps = orderMoves(C.legalMoves(st).filter(m => m.capture || m.promo));
  for (const m of caps) {
    nodes.n++; if (nodes.n > nodes.cap) return alpha;
    const c = C.clone(st); C.makeMove(c, m);
    const sc = -quiesce(c, -beta, -alpha, nodes);
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(st, depth, alpha, beta, nodes, useQ) {
  if (nodes.n > nodes.cap) return evaluate(st);
  const moves = C.legalMoves(st);
  if (!moves.length) return C.inCheck(st, st.turn) ? -100000 + (nodes.ply || 0) : 0;
  if (depth === 0) return useQ ? quiesce(st, alpha, beta, nodes) : evaluate(st);
  let best = -Infinity;
  for (const m of orderMoves(moves)) {
    nodes.n++; if (nodes.n > nodes.cap) break;
    const c = C.clone(st); C.makeMove(c, m);
    const sc = -negamax(c, depth - 1, -beta, -alpha, nodes, useQ);
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return best;
}

/* Map an Elo (roughly 250..2800) to engine parameters. */
function params(elo) {
  elo = Math.max(100, Math.min(2850, elo | 0));
  if (elo < 500) return { depth: 1, q: false, nodeCap: 4000, blunder: 0.55, randTop: 6 };
  if (elo < 800) return { depth: 1, q: false, nodeCap: 8000, blunder: 0.38, randTop: 5 };
  if (elo < 1100) return { depth: 2, q: false, nodeCap: 20000, blunder: 0.26, randTop: 4 };
  if (elo < 1400) return { depth: 2, q: true, nodeCap: 45000, blunder: 0.16, randTop: 3 };
  if (elo < 1700) return { depth: 3, q: true, nodeCap: 120000, blunder: 0.09, randTop: 3 };
  if (elo < 2000) return { depth: 3, q: true, nodeCap: 300000, blunder: 0.04, randTop: 2 };
  if (elo < 2300) return { depth: 4, q: true, nodeCap: 700000, blunder: 0.015, randTop: 2 };
  return { depth: 4, q: true, nodeCap: 1500000, blunder: 0, randTop: 1 };
}

/* Choose a move for the side to move at the given Elo. Returns the move object. */
function chooseMove(st, elo) {
  const moves = C.legalMoves(st);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];
  const pm = params(elo);
  const nodes = { n: 0, cap: pm.nodeCap, ply: 0 };

  // Weak bots sometimes just play a (reasonable-ish) random move — models human blunders.
  if (Math.random() < pm.blunder) {
    // prefer not to hang the queen for free even when blundering: avoid obvious self-captures-into-loss lightly
    const safeish = moves.filter(m => !(m.piece.toUpperCase() === 'Q' && m.capture === '' && hangs(st, m)));
    const pool = safeish.length ? safeish : moves;
    return pool[(Math.random() * pool.length) | 0];
  }

  // Score each move with negamax, keep the top-N and pick among them (adds variety at lower levels).
  const scored = [];
  for (const m of orderMoves(moves)) {
    nodes.n++;
    const c = C.clone(st); C.makeMove(c, m);
    const sc = -negamax(c, pm.depth - 1, -Infinity, Infinity, nodes, pm.q);
    scored.push({ m, sc });
    if (nodes.n > nodes.cap) { /* finish scoring remaining cheaply */ }
  }
  scored.sort((a, b) => b.sc - a.sc);
  const topN = Math.max(1, pm.randTop);
  const band = scored.filter(x => x.sc >= scored[0].sc - 15).slice(0, topN);
  const pick = band[(Math.random() * band.length) | 0] || scored[0];
  return pick.m;
}

// crude: does moving here let the moved piece be captured for nothing next move?
function hangs(st, m) {
  const c = C.clone(st); C.makeMove(c, m);
  return C.attacked(c, m.to, c.turn) && !C.attacked(c, m.to, c.turn === 'w' ? 'b' : 'w');
}

root.Bot = { chooseMove, evaluate, params };
})(window);
