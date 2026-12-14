/* GRANDMASTER board renderer: drag-and-drop + click-to-move, legal + last-move
   highlights, flip, coordinates, promotion callback. Diff-based for performance.
   window.makeBoard(container, getState, opts) -> { render,setLast,setFlip,clear,selectAt } */
(function (root) {
'use strict';
const C = root.Chess;
const FILLED = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const OUTLINE = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' };
function glyph(p) {
  const set = root.Store ? root.Store.settings.pieces : 'classic';
  const u = p.toUpperCase();
  if (set === 'outline') return C.isWhite(p) ? OUTLINE[u] : FILLED[u];
  return FILLED[u];
}

root.makeBoard = function (container, getState, opts) {
  opts = opts || {};
  let sel = -1, legal = [], dragSq = -1, moved = false, dragEl = null;
  const st = () => getState();
  container.className = 'board' + (opts.anim ? ' anim' : '');
  container.innerHTML = '';
  const cells = [];
  for (let i = 0; i < 64; i++) { const d = document.createElement('div'); cells.push(d); container.appendChild(d); }

  function coordsOn() { return root.Store ? root.Store.settings.coords : true; }
  function render() {
    const s = st(), flip = opts.flip, coords = coordsOn(), lm = opts.lastMove;
    const check = C.inCheck(s, s.turn) ? C.kingSquare(s, s.turn) : -1;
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
      const pc = p ? `<span class="pc ${C.isWhite(p) ? 'w' : 'b'}">${glyph(p)}</span>` : '';
      const sig = idx + '|' + co + pc;
      if (cell._sig !== sig) { cell.innerHTML = co + pc; cell.dataset.sq = idx; cell._sig = sig; }
    }
  }
  function squareFromPoint(x, y) {
    const rect = container.getBoundingClientRect(), cw = rect.width / 8;
    let cf = Math.floor((x - rect.left) / cw), cr = Math.floor((y - rect.top) / cw);
    if (cf < 0 || cf > 7 || cr < 0 || cr > 7) return -1;
    const r = opts.flip ? cr : 7 - cr, f = opts.flip ? 7 - cf : cf;
    return r * 8 + f;
  }
  function pcElAt(idx) { const c = cells.find(x => +x.dataset.sq === idx); return c ? c.querySelector('.pc') : null; }
  function selectAt(idx) { const s = st(); const p = s.board[idx]; if (p && C.colorOf(p) === s.turn) { sel = idx; legal = C.legalMoves(s).filter(m => m.from === idx); render(); return true; } return false; }
  function clearSel() { sel = -1; legal = []; render(); }

  function tryMove(to) {
    const mv = legal.find(m => m.to === to);
    if (!mv) return false;
    sel = -1; legal = [];
    if (mv.flag !== 'O-O' && mv.flag !== 'O-O-O' && mv.piece.toUpperCase() === 'P' && (to >> 3) === (C.isWhite(mv.piece) ? 7 : 0)) {
      const col = C.colorOf(mv.piece);
      return (opts.onPromote || defaultPromote)(col, pr => opts.onMove && opts.onMove({ ...mv, promo: col === 'w' ? pr : pr.toLowerCase() })), true;
    }
    opts.onMove && opts.onMove(mv); return true;
  }
  function defaultPromote(col, cb) { cb('Q'); }

  function down(e) {
    if (!opts.interactive) return;
    const idx = squareFromPoint(e.clientX, e.clientY); if (idx < 0) return;
    if (sel >= 0 && legal.some(m => m.to === idx)) { tryMove(idx); return; }
    const s = st(), p = s.board[idx];
    if (p && C.colorOf(p) === s.turn) {
      selectAt(idx); dragSq = idx; moved = false;
      dragEl = pcElAt(idx);
      if (dragEl) { dragEl.style.transition = 'none'; try { container.setPointerCapture(e.pointerId); } catch (_) {} moveDragTo(e.clientX, e.clientY); }
      e.preventDefault();
    } else clearSel();
  }
  function moveDragTo(x, y) {
    if (!dragEl) return;
    const cell = dragEl.parentElement, rect = cell.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    dragEl.style.transform = `translate(${x - cx}px,${y - cy}px) scale(1.14)`;
    dragEl.classList.add('drag');
  }
  function move(e) {
    if (dragSq < 0) return;
    moved = true; moveDragTo(e.clientX, e.clientY);
    const idx = squareFromPoint(e.clientX, e.clientY);
    cells.forEach(c => c.classList.toggle('hover', legal.some(m => m.to === idx) && +c.dataset.sq === idx));
  }
  function up(e) {
    if (dragSq < 0) return;
    const from = dragSq; dragSq = -1;
    cells.forEach(c => c.classList.remove('hover'));
    if (dragEl) { dragEl.classList.remove('drag'); dragEl.style.transform = ''; dragEl.style.transition = ''; dragEl = null; }
    const to = squareFromPoint(e.clientX, e.clientY);
    if (moved) { if (to >= 0 && to !== from && legal.some(m => m.to === to)) tryMove(to); else render(); }
    // if !moved it was a tap: selection stays, dots shown
  }
  container.addEventListener('pointerdown', down);
  container.addEventListener('pointermove', move);
  container.addEventListener('pointerup', up);
  container.addEventListener('pointercancel', up);

  render();
  return {
    render, selectAt, clear: clearSel,
    setLast(m) { opts.lastMove = m; },
    setFlip(f) { opts.flip = f; render(); },
    setInteractive(v) { opts.interactive = v; },
  };
};
})(window);
