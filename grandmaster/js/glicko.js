/* Glicko-2 rating system — standard implementation (Glickman 2013).
   Ratings stored on the familiar ~1500 scale with rating deviation (RD) and volatility.
   window.Glicko.update(player, results) where player={rating,rd,vol} and
   results=[{rating,rd,score}] (score: 1 win / 0.5 draw / 0 loss). Returns a new player. */
(function (root) {
'use strict';
const SCALE = 173.7178, TAU = 0.5, EPS = 1e-6;
const DEF = { rating: 1500, rd: 350, vol: 0.06 };

function g(phi) { return 1 / Math.sqrt(1 + 3 * phi * phi / (Math.PI * Math.PI)); }
function E(mu, muj, phij) { return 1 / (1 + Math.exp(-g(phij) * (mu - muj))); }

function update(player, results) {
  const p = Object.assign({}, DEF, player);
  // No games: RD grows toward the default (uncertainty increases over time, bounded).
  if (!results || !results.length) {
    const phi = p.rd / SCALE, phiStar = Math.min(Math.sqrt(phi * phi + p.vol * p.vol), DEF.rd / SCALE);
    return { rating: p.rating, rd: Math.min(DEF.rd, phiStar * SCALE), vol: p.vol };
  }
  const mu = (p.rating - 1500) / SCALE, phi = p.rd / SCALE;
  let vInv = 0, delSum = 0;
  for (const r of results) {
    const muj = (r.rating - 1500) / SCALE, phij = (r.rd == null ? 50 : r.rd) / SCALE;
    const gj = g(phij), Ej = E(mu, muj, phij);
    vInv += gj * gj * Ej * (1 - Ej);
    delSum += gj * (r.score - Ej);
  }
  const v = 1 / vInv, delta = v * delSum;
  // Solve for new volatility via the Illinois algorithm.
  const a = Math.log(p.vol * p.vol);
  const f = x => {
    const ex = Math.exp(x), d2 = delta * delta, ph2 = phi * phi;
    return (ex * (d2 - ph2 - v - ex)) / (2 * Math.pow(ph2 + v + ex, 2)) - (x - a) / (TAU * TAU);
  };
  let A = a, B;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else { let k = 1; while (f(a - k * TAU) < 0) k++; B = a - k * TAU; }
  let fA = f(A), fB = f(B), iter = 0;
  while (Math.abs(B - A) > EPS && iter++ < 100) {
    const C = A + (A - B) * fA / (fB - fA), fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else { fA = fA / 2; }
    B = C; fB = fC;
  }
  const newVol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newVol * newVol);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * delSum;
  return {
    rating: Math.round(newMu * SCALE + 1500),
    rd: Math.max(30, Math.round(newPhi * SCALE)),
    vol: +newVol.toFixed(6),
  };
}

// Convenience: single game vs an opponent of known rating (bots have low RD).
function game(player, oppRating, score, oppRd) { return update(player, [{ rating: oppRating, rd: oppRd == null ? 50 : oppRd, score }]); }
// Expected score (0..1) of player vs opponent — for win-probability display.
function expected(player, oppRating, oppRd) {
  const p = Object.assign({}, DEF, player);
  return E((p.rating - 1500) / SCALE, (oppRating - 1500) / SCALE, (oppRd == null ? 50 : oppRd) / SCALE);
}

root.Glicko = { update, game, expected, DEFAULT: DEF };
})(window);
