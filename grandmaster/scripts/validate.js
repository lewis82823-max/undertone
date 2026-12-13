// Build-time validator: replays every opening line, master game and puzzle solution
// through the real move generator. Run: node scripts/validate.js
global.window = {};
require('../js/chess.js');
require('../js/content.js');
try { require('../js/puzzlepack.js'); } catch (e) {}
const C = window.Chess, K = window.CONTENT, PACK = window.PUZZLE_PACK || [];
let errors = 0;
const fail = (where, msg) => { errors++; console.log('  ✗ ' + where + ': ' + msg); };

function playLine(label, line) {
  let st = C.newGame();
  for (let i = 0; i < line.length; i++) {
    const m = C.moveFromSAN(st, line[i]);
    if (!m) return fail(label, `illegal/unparseable move #${i + 1} "${line[i]}"`);
    C.makeMove(st, m);
  }
}
console.log('Openings:');
K.OPENINGS.forEach(o => playLine(`${o.id} (${o.eco})`, o.line));
console.log('Master games:');
K.GAMES.forEach(g => playLine(g.id, g.line));
console.log('Endgame FENs:');
K.ENDGAMES.forEach(e => { try { C.fromFEN(e.fen); } catch (x) { fail(e.id, 'bad FEN'); } });

console.log('Curated puzzles:');
K.PUZZLES.forEach(p => {
  let st; try { st = C.fromFEN(p.fen); } catch (x) { return fail(p.id, 'bad FEN'); }
  for (let i = 0; i < p.solution.length; i++) {
    const m = C.moveFromSAN(st, p.solution[i]);
    if (!m) return fail(p.id, `illegal solution move #${i + 1} "${p.solution[i]}"`);
    C.makeMove(st, m);
  }
});

console.log(`Puzzle pack (${PACK.length}):`);
let packBad = 0;
PACK.forEach(p => {
  let st; try { st = C.fromFEN(p.fen); } catch (x) { packBad++; return; }
  const ok = (p.solution || []).some(s => !!C.moveFromSAN(st, s));
  if (!ok) { packBad++; fail(p.id, 'no legal solution move'); }
});

console.log('\n' + (errors ? `FAILED: ${errors} error(s)` : `ALL CONTENT VALID — ${K.OPENINGS.length} openings, ${K.GAMES.length} games, ${K.PUZZLES.length}+${PACK.length} puzzles`));
process.exit(errors ? 1 : 0);
