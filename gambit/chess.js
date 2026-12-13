/* Kingside chess engine: legal move generation and rules.
   Board is a 64-entry array, index = rank*8 + file, a1=0 .. h8=63.
   Pieces: white PNBRQK (uppercase), black pnbrqk (lowercase), '' = empty. */
(function (root) {
'use strict';

const WP = 'PNBRQK', BP = 'pnbrqk';
const isWhite = p => p && WP.indexOf(p) >= 0;
const isBlack = p => p && BP.indexOf(p) >= 0;
const colorOf = p => (p ? (isWhite(p) ? 'w' : 'b') : null);
const file = s => s & 7;
const rank = s => s >> 3;
const sq = (f, r) => r * 8 + f;
const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const SQ_NAMES = [];
for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) SQ_NAMES[sq(f, r)] = 'abcdefgh'[f] + (r + 1);
const nameToSq = n => sq('abcdefgh'.indexOf(n[0]), parseInt(n[1], 10) - 1);

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function fromFEN(fen) {
  const [pos, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
  const board = new Array(64).fill('');
  const rows = pos.split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[7 - r]) {
      if (/\d/.test(ch)) f += +ch;
      else { board[sq(f, r)] = ch; f++; }
    }
  }
  return {
    board, turn: turn || 'w',
    castling: { K: cast.includes('K'), Q: cast.includes('Q'), k: cast.includes('k'), q: cast.includes('q') },
    ep: (ep && ep !== '-') ? nameToSq(ep) : -1,
    half: +half || 0, full: +full || 1,
  };
}
function toFEN(st) {
  let pos = '';
  for (let r = 7; r >= 0; r--) {
    let empty = 0, row = '';
    for (let f = 0; f < 8; f++) {
      const p = st.board[sq(f, r)];
      if (!p) empty++;
      else { if (empty) { row += empty; empty = 0; } row += p; }
    }
    if (empty) row += empty;
    pos += row + (r ? '/' : '');
  }
  const c = (st.castling.K ? 'K' : '') + (st.castling.Q ? 'Q' : '') + (st.castling.k ? 'k' : '') + (st.castling.q ? 'q' : '') || '-';
  return `${pos} ${st.turn} ${c} ${st.ep >= 0 ? SQ_NAMES[st.ep] : '-'} ${st.half} ${st.full}`;
}

function newGame() { return fromFEN(START_FEN); }
function clone(st) {
  return { board: st.board.slice(), turn: st.turn, castling: { ...st.castling }, ep: st.ep, half: st.half, full: st.full };
}

/* Is square `s` attacked by `by` ('w'/'b')? */
function attacked(st, s, by) {
  const b = st.board, f0 = file(s), r0 = rank(s);
  // pawns
  const dir = by === 'w' ? -1 : 1; // a white pawn attacking s sits one rank below s
  for (const df of [-1, 1]) {
    const f = f0 + df, r = r0 + dir;
    if (onBoard(f, r)) { const p = b[sq(f, r)]; if (p === (by === 'w' ? 'P' : 'p')) return true; }
  }
  // knights
  for (const [df, dr] of KNIGHT) {
    const f = f0 + df, r = r0 + dr;
    if (onBoard(f, r)) { const p = b[sq(f, r)]; if (p === (by === 'w' ? 'N' : 'n')) return true; }
  }
  // king
  for (const [df, dr] of KING) {
    const f = f0 + df, r = r0 + dr;
    if (onBoard(f, r)) { const p = b[sq(f, r)]; if (p === (by === 'w' ? 'K' : 'k')) return true; }
  }
  // sliders
  const diag = by === 'w' ? 'BQ' : 'bq', orth = by === 'w' ? 'RQ' : 'rq';
  for (const [df, dr] of BISHOP) {
    let f = f0 + df, r = r0 + dr;
    while (onBoard(f, r)) { const p = b[sq(f, r)]; if (p) { if (diag.includes(p)) return true; break; } f += df; r += dr; }
  }
  for (const [df, dr] of ROOK) {
    let f = f0 + df, r = r0 + dr;
    while (onBoard(f, r)) { const p = b[sq(f, r)]; if (p) { if (orth.includes(p)) return true; break; } f += df; r += dr; }
  }
  return false;
}

function kingSquare(st, color) {
  const k = color === 'w' ? 'K' : 'k';
  for (let i = 0; i < 64; i++) if (st.board[i] === k) return i;
  return -1;
}
function inCheck(st, color) { return attacked(st, kingSquare(st, color), color === 'w' ? 'b' : 'w'); }

/* Pseudo-legal moves for side to move. Each move: {from,to,piece,capture,promo,flag} flag: '', 'ep','2','O-O','O-O-O' */
function pseudoMoves(st) {
  const b = st.board, side = st.turn, me = side === 'w' ? isWhite : isBlack, opp = side === 'w' ? isBlack : isWhite;
  const moves = [];
  const push = m => moves.push(m);
  for (let s = 0; s < 64; s++) {
    const p = b[s]; if (!p || !me(p)) continue;
    const f0 = file(s), r0 = rank(s), up = p.toUpperCase();
    if (up === 'P') {
      const dir = side === 'w' ? 1 : -1, startRank = side === 'w' ? 1 : 6, promoRank = side === 'w' ? 7 : 0;
      const r1 = r0 + dir;
      if (onBoard(f0, r1) && !b[sq(f0, r1)]) {
        if (r1 === promoRank) for (const pr of 'QRBN') push({ from: s, to: sq(f0, r1), piece: p, capture: '', promo: side === 'w' ? pr : pr.toLowerCase() });
        else push({ from: s, to: sq(f0, r1), piece: p, capture: '' });
        if (r0 === startRank && !b[sq(f0, r0 + 2 * dir)]) push({ from: s, to: sq(f0, r0 + 2 * dir), piece: p, capture: '', flag: '2' });
      }
      for (const df of [-1, 1]) {
        const f = f0 + df, r = r1;
        if (!onBoard(f, r)) continue;
        const t = sq(f, r), tp = b[t];
        if (tp && opp(tp)) {
          if (r === promoRank) for (const pr of 'QRBN') push({ from: s, to: t, piece: p, capture: tp, promo: side === 'w' ? pr : pr.toLowerCase() });
          else push({ from: s, to: t, piece: p, capture: tp });
        } else if (t === st.ep) push({ from: s, to: t, piece: p, capture: side === 'w' ? 'p' : 'P', flag: 'ep' });
      }
    } else if (up === 'N' || up === 'K') {
      for (const [df, dr] of (up === 'N' ? KNIGHT : KING)) {
        const f = f0 + df, r = r0 + dr; if (!onBoard(f, r)) continue;
        const t = sq(f, r), tp = b[t];
        if (!tp || opp(tp)) push({ from: s, to: t, piece: p, capture: tp || '' });
      }
      if (up === 'K') {
        const rights = st.castling, rr = side === 'w' ? 0 : 7, eRank = rr;
        const kStart = sq(4, eRank);
        if (s === kStart && !inCheck(st, side)) {
          const ks = side === 'w' ? rights.K : rights.k, qs = side === 'w' ? rights.Q : rights.q;
          if (ks && !b[sq(5, eRank)] && !b[sq(6, eRank)] && b[sq(7, eRank)] === (side === 'w' ? 'R' : 'r') &&
              !attacked(st, sq(5, eRank), side === 'w' ? 'b' : 'w') && !attacked(st, sq(6, eRank), side === 'w' ? 'b' : 'w'))
            push({ from: s, to: sq(6, eRank), piece: p, capture: '', flag: 'O-O' });
          if (qs && !b[sq(3, eRank)] && !b[sq(2, eRank)] && !b[sq(1, eRank)] && b[sq(0, eRank)] === (side === 'w' ? 'R' : 'r') &&
              !attacked(st, sq(3, eRank), side === 'w' ? 'b' : 'w') && !attacked(st, sq(2, eRank), side === 'w' ? 'b' : 'w'))
            push({ from: s, to: sq(2, eRank), piece: p, capture: '', flag: 'O-O-O' });
        }
      }
    } else {
      const dirs = up === 'B' ? BISHOP : up === 'R' ? ROOK : KING; // Q uses KING (8 dirs)
      for (const [df, dr] of dirs) {
        let f = f0 + df, r = r0 + dr;
        while (onBoard(f, r)) {
          const t = sq(f, r), tp = b[t];
          if (!tp) push({ from: s, to: t, piece: p, capture: '' });
          else { if (opp(tp)) push({ from: s, to: t, piece: p, capture: tp }); break; }
          f += df; r += dr;
        }
      }
    }
  }
  return moves;
}

function makeMove(st, m) {
  const b = st.board, side = st.turn, eRank = side === 'w' ? 0 : 7;
  b[m.to] = m.promo || m.piece;
  b[m.from] = '';
  if (m.flag === 'ep') b[sq(file(m.to), rank(m.from))] = '';
  if (m.flag === 'O-O') { b[sq(5, eRank)] = b[sq(7, eRank)]; b[sq(7, eRank)] = ''; }
  if (m.flag === 'O-O-O') { b[sq(3, eRank)] = b[sq(0, eRank)]; b[sq(0, eRank)] = ''; }
  // castling rights
  const up = m.piece.toUpperCase();
  if (up === 'K') { if (side === 'w') { st.castling.K = st.castling.Q = false; } else { st.castling.k = st.castling.q = false; } }
  const touch = s => {
    if (s === sq(0, 0)) st.castling.Q = false; if (s === sq(7, 0)) st.castling.K = false;
    if (s === sq(0, 7)) st.castling.q = false; if (s === sq(7, 7)) st.castling.k = false;
  };
  touch(m.from); touch(m.to);
  st.ep = m.flag === '2' ? sq(file(m.from), (rank(m.from) + rank(m.to)) / 2) : -1;
  st.half = (up === 'P' || m.capture) ? 0 : st.half + 1;
  if (side === 'b') st.full++;
  st.turn = side === 'w' ? 'b' : 'w';
  return st;
}

function legalMoves(st) {
  const out = [];
  const side = st.turn;
  for (const m of pseudoMoves(st)) {
    const c = clone(st);
    makeMove(c, m);
    if (!inCheck(c, side)) out.push(m);
  }
  return out;
}

function moveSAN(st, m) {
  if (m.flag === 'O-O') return 'O-O';
  if (m.flag === 'O-O-O') return 'O-O-O';
  const up = m.piece.toUpperCase();
  let s = '';
  if (up === 'P') {
    if (m.capture) s = 'abcdefgh'[file(m.from)] + 'x';
    s += SQ_NAMES[m.to];
    if (m.promo) s += '=' + m.promo.toUpperCase();
  } else {
    s = up;
    // disambiguation
    const others = legalMoves(st).filter(x => x.piece === m.piece && x.to === m.to && x.from !== m.from);
    if (others.length) {
      if (!others.some(x => file(x.from) === file(m.from))) s += 'abcdefgh'[file(m.from)];
      else if (!others.some(x => rank(x.from) === rank(m.from))) s += (rank(m.from) + 1);
      else s += SQ_NAMES[m.from];
    }
    if (m.capture) s += 'x';
    s += SQ_NAMES[m.to];
  }
  const c = clone(st); makeMove(c, m);
  if (inCheck(c, c.turn)) s += legalMoves(c).length ? '+' : '#';
  return s;
}

function status(st) {
  const moves = legalMoves(st);
  const check = inCheck(st, st.turn);
  if (!moves.length) return check ? { over: true, result: st.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' }
    : { over: true, result: '1/2-1/2', reason: 'stalemate' };
  if (st.half >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule' };
  if (insufficient(st)) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
  return { over: false, check };
}
function insufficient(st) {
  const ps = st.board.filter(Boolean).map(p => p.toUpperCase());
  if (ps.some(p => p === 'P' || p === 'Q' || p === 'R')) return false;
  const minors = ps.filter(p => p === 'B' || p === 'N').length;
  return minors <= 1;
}

function perft(st, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(st)) { const c = clone(st); makeMove(c, m); n += perft(c, depth - 1); }
  return n;
}

/* Find the legal move matching a SAN string (decorations ignored) or coordinate form e2e4 / e7e8q. */
function moveFromSAN(st, san) {
  const clean = String(san).replace(/[+#!?]+$/g, '').replace(/[!?]/g, '');
  const moves = legalMoves(st);
  // coordinate notation
  const coord = clean.replace(/[-x]/g, '');
  if (/^[a-h][1-8][a-h][1-8][qrbnQRBN]?$/.test(coord)) {
    const from = nameToSq(coord.slice(0, 2)), to = nameToSq(coord.slice(2, 4)), promo = coord[4];
    return moves.find(m => m.from === from && m.to === to && (!promo || (m.promo && m.promo.toUpperCase() === promo.toUpperCase()))) || null;
  }
  for (const m of moves) if (moveSAN(st, m).replace(/[+#!?]+$/g, '') === clean) return m;
  return null;
}

root.Chess = {
  START_FEN, fromFEN, toFEN, newGame, clone, legalMoves, makeMove, moveSAN, moveFromSAN, status,
  inCheck, attacked, kingSquare, perft, SQ_NAMES, nameToSq, file, rank, sq, colorOf, isWhite, isBlack,
};
})(window);
