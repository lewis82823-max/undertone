/* NEXUS — PGN import/export. window.PGN */
(function (root) {
'use strict';
const C = root.Chess;

function toPGN(sans, headers) {
  headers = headers || {};
  const h = Object.assign({
    Event: 'Nexus Chess', Site: 'Nexus Chess (local)', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    Round: '-', White: 'White', Black: 'Black', Result: headers.Result || '*',
  }, headers);
  let out = '';
  for (const k of ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result']) out += `[${k} "${h[k]}"]\n`;
  for (const k in h) if (!['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'].includes(k)) out += `[${k} "${h[k]}"]\n`;
  out += '\n';
  let body = '';
  for (let i = 0; i < sans.length; i++) { if (i % 2 === 0) body += (i / 2 + 1) + '. '; body += sans[i] + ' '; }
  body += h.Result;
  // wrap at ~80 cols
  const words = body.split(' '); let line = '';
  for (const w of words) { if ((line + w).length > 78) { out += line.trimEnd() + '\n'; line = ''; } line += w + ' '; }
  out += line.trimEnd() + '\n';
  return out;
}

/* Parse a PGN string (single game). Returns { headers, sans:[], result } or throws. */
function parse(text) {
  const headers = {};
  const hre = /\[(\w+)\s+"([^"]*)"\]/g; let m;
  while ((m = hre.exec(text))) headers[m[1]] = m[2];
  // movetext = everything after the last header line / first blank line
  let movetext = text;
  const blank = text.indexOf('\n\n');
  if (blank >= 0 && /\[/.test(text.slice(0, blank))) movetext = text.slice(blank + 2);
  else movetext = text.replace(/\[[^\]]*\]/g, ' ');
  // strip comments { } ; and variations ( ) and NAGs $n
  movetext = movetext.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  // remove nested parentheses (variations)
  let prev; do { prev = movetext; movetext = movetext.replace(/\([^()]*\)/g, ' '); } while (movetext !== prev);
  movetext = movetext.replace(/\$\d+/g, ' ');
  const result = (movetext.match(/(1-0|0-1|1\/2-1\/2|\*)\s*$/) || [])[1] || headers.Result || '*';
  movetext = movetext.replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, ' ');
  const tokens = movetext.split(/\s+/).filter(Boolean);
  const sans = [];
  for (let t of tokens) {
    t = t.replace(/^\d+\.(\.\.)?/, '');        // strip leading move number like "12." or "12..."
    t = t.replace(/^\.+/, '');                  // stray dots
    if (!t || t === '...') continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue;
    sans.push(t);
  }
  // validate by replaying, normalising each token to canonical SAN
  const st = C.newGame(); const clean = [];
  for (const san of sans) {
    const mv = C.moveFromSAN(st, san);
    if (!mv) throw new Error('Illegal or unreadable move in PGN: "' + san + '"');
    clean.push(C.moveSAN(st, mv));
    C.makeMove(st, mv);
  }
  return { headers, sans: clean, result, count: clean.length };
}

/* Validate a SAN list; returns the number of legal moves it plays from the start. */
function validateSans(sans) {
  const st = C.newGame(); let n = 0;
  for (const s of sans) { const mv = C.moveFromSAN(st, s); if (!mv) break; C.makeMove(st, mv); n++; }
  return n;
}

root.PGN = { toPGN, parse, validateSans };
})(window);
