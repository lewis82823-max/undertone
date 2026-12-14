/* Build-time validator: loads the engine + data in a fake window and checks that
   every opening line and every famous-game move list is fully legal. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {}, console };
ctx.window.window = ctx.window;
vm.createContext(ctx);
function run(rel) { vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8'), ctx, { filename: rel }); }

run('js/chess.js');
run('js/data-openings.js');
run('js/data-masters.js');
run('js/data-content.js');

const C = ctx.window.Chess;
let errors = 0, lines = 0, moves = 0;

function checkLine(label, sans) {
  const st = C.newGame();
  for (let i = 0; i < sans.length; i++) {
    const m = C.moveFromSAN(st, sans[i]);
    if (!m) { console.error(`  ✗ ${label}: illegal/unrecognised move #${i + 1} "${sans[i]}" (after ${sans.slice(0, i).join(' ')})`); errors++; return false; }
    C.makeMove(st, m); moves++;
  }
  lines++; return true;
}

console.log('— Openings —');
for (const o of ctx.window.OPENINGS) {
  checkLine(`${o.name} mainline`, o.line);
  (o.variations || []).forEach(v => checkLine(`${o.name} / ${v.name}`, v.line));
  (o.traps || []).forEach(t => checkLine(`${o.name} trap "${t.name}"`, t.line));
  (o.quiz || []).forEach((q, i) => { if (q.line) checkLine(`${o.name} quiz#${i + 1}`, q.line); });
}

console.log('— Master classics —');
for (const g of ctx.window.MASTERS.CLASSICS) {
  const ok = checkLine(`${g.title} (${g.white}–${g.black})`, g.moves);
  if (ok) {
    // confirm the result matches the final position where possible
    const st = C.newGame(); g.moves.forEach(s => { const m = C.moveFromSAN(st, s); C.makeMove(st, m); });
    const stat = C.status(st);
    const last = g.moves[g.moves.length - 1];
    if (/#$/.test(last) && !(stat.over && stat.reason === 'checkmate')) console.error(`  ! ${g.title}: last move marked mate but position is not checkmate`);
  }
}

console.log('— Motif examples —');
for (const m of ctx.window.CONTENT.MOTIFS) {
  if (!m.example) continue;
  const st = C.fromFEN(m.example.fen);
  let ok = true;
  const cc = C.clone(st);
  for (let i = 0; i < m.example.line.length; i++) {
    const mv = C.moveFromSAN(cc, m.example.line[i]);
    if (!mv) { console.error(`  ✗ Motif ${m.name}: illegal move "${m.example.line[i]}"`); errors++; ok = false; break; }
    C.makeMove(cc, mv); moves++;
  }
  if (ok) { lines++; const last = m.example.line[m.example.line.length - 1]; const stt = C.status(cc);
    if (/#$/.test(last) && !(stt.over && stt.reason === 'checkmate')) { console.error(`  ✗ Motif ${m.name}: "${last}" marked mate but is not checkmate`); errors++; } }
}

console.log('— Endgame positions —');
for (const e of ctx.window.CONTENT.ENDGAMES) {
  try {
    const st = C.fromFEN(e.fen);
    const lm = C.legalMoves(st);
    if (!lm.length) { console.error(`  ✗ Endgame ${e.name}: no legal moves in start position`); errors++; }
    else if (st.turn !== e.side) { console.error(`  ✗ Endgame ${e.name}: side-to-move ${st.turn} != declared ${e.side}`); errors++; }
    else lines++;
  } catch (x) { console.error(`  ✗ Endgame ${e.name}: bad FEN`); errors++; }
}

console.log(`\n${errors ? '✗ ' + errors + ' ERROR(S)' : '✓ ALL VALID'} — ${lines} positions/lines, ${moves} moves checked`);
process.exit(errors ? 1 : 0);
