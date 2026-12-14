/* NEXUS — Dashboard */
(function () {
'use strict';
const NX = window.NX, S = window.Store, IC = window.IC, C = window.Chess;

function dailyPuzzle() {
  const pack = window.PUZZLE_PACK || [];
  if (!pack.length) return null;
  const day = new Date().toISOString().slice(0, 10);
  let hash = 0; for (const ch of day) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return pack[hash % pack.length];
}

NX.view('dashboard', (host) => {
  const s = S.state; S.ensureGoals();
  const g = s.goals, target = { play: 1, puzzles: 3, study: 1 };
  const goalPct = Math.min(100, Math.round(((Math.min(g.play, target.play) + Math.min(g.puzzles, target.puzzles) + Math.min(g.study, target.study)) / (target.play + target.puzzles + target.study)) * 100));
  const dp = dailyPuzzle();
  const recent = s.games.slice(0, 4);
  const recOpenings = window.OPENINGS.slice().sort((a, b) => b.pop - a.pop).slice(0, 3);
  const topMaster = window.MASTERS.PLAYERS[Math.floor(Math.random() * window.MASTERS.PLAYERS.length)];

  const ratingBars = S.TC.map(tc => {
    const r = Math.round(s.ratings[tc].rating);
    const pct = Math.max(4, Math.min(100, (r - 400) / 2200 * 100));
    const icon = { bullet: 'bolt', blitz: 'fire', rapid: 'clock', classical: 'book' }[tc];
    return `<div class="rbar"><div class="lab">${IC(icon)}${NX.cap(tc)}</div><div class="track"><div class="fill" style="width:${pct}%"></div></div><div class="val">${r}</div></div>`;
  }).join('');

  host.appendChild(NX.h(`<div class="stagger">
    ${S.isOwner() ? `<div class="owner-banner">${IC('crown')}<div><b>Owner mode active.</b> <span class="muted">You have full access to every feature and the owner dashboard.</span></div><button class="btn sm" style="margin-left:auto" onclick="NX.go('owner')">Open panel</button></div>` : ''}

    <div class="hero">
      <div class="eyebrow">${greet()} · ${new Date().toLocaleDateString(undefined, { weekday: 'long' })}</div>
      <h1>Welcome back, ${NX.esc(s.profile.username)}</h1>
      <p>Play a game, sharpen your tactics, or let the AI coach break down where your last game turned.</p>
      <div class="row wrap"><button class="btn primary lg" id="dQuick">${IC('bolt')} Quick Play</button>
        <button class="btn lg" id="dTrain">${IC('brain')} Train with AI</button>
        <button class="btn lg ghost" id="dDaily">${IC('puzzle')} Daily Puzzle</button></div>
    </div>

    <div class="grid g4" style="margin-top:18px">
      ${tile('star', 'Rapid rating', Math.round(s.ratings.rapid.rating), deltaStr())}
      ${tile('swords', 'Games', s.stats.games, `${s.stats.w}W · ${s.stats.l}L · ${s.stats.d}D`)}
      ${tile('target', 'Win rate', S.winRate() + '%', 'all formats')}
      ${tile('puzzle', 'Puzzle rating', Math.round(s.puzzle.rating), s.puzzle.solved + ' solved')}
    </div>

    <div class="grid g2" style="margin-top:18px;grid-template-columns:1.4fr 1fr">
      <div class="card"><div class="card-h">${IC('chart')}<h3>Your ratings</h3><span class="chip">Glicko-2</span></div>${ratingBars}</div>
      <div class="card"><div class="card-h">${IC('target')}<h3>Daily goals</h3></div>
        <div class="row ac" style="gap:20px">
          <svg width="96" height="96" class="ring" viewBox="0 0 96 96"><circle class="bg" cx="48" cy="48" r="40"/><circle class="fg" cx="48" cy="48" r="40" stroke-dasharray="${2 * Math.PI * 40}" stroke-dashoffset="${2 * Math.PI * 40 * (1 - goalPct / 100)}"/><text x="48" y="54" text-anchor="middle" fill="var(--ink)" font-size="22" font-weight="800" transform="rotate(90 48 48)" font-family="var(--display)">${goalPct}%</text></svg>
          <div style="flex:1">
            ${goalRow('play', 'Play a game', g.play, target.play)}
            ${goalRow('puzzle', 'Solve 3 puzzles', g.puzzles, target.puzzles)}
            ${goalRow('book', 'Study an opening', g.study, target.study)}
          </div>
        </div>
      </div>
    </div>

    <div class="grid g2" style="margin-top:18px;grid-template-columns:1fr 1fr">
      <div class="card"><div class="card-h">${IC('puzzle')}<h3>Daily puzzle</h3><span class="link" data-go="tactics">Open tactics ${IC('chev')}</span></div>
        ${dp ? `<div class="row" style="gap:16px"><div style="width:140px;flex:none;cursor:pointer" id="dpMini">${NX.miniBoardHTML(dp.fen, dp.fen.split(' ')[1] === 'b')}</div>
          <div><div class="tag gold" style="margin-bottom:8px">${NX.esc(dp.theme)}</div>
          <p class="muted" style="font-size:13px">${dp.fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to play and win. Rated ${dp.rating}.</p>
          <button class="btn sm primary" id="dpSolve" style="margin-top:12px">${IC('play')} Solve</button></div></div>` : '<div class="empty">No puzzle today.</div>'}
      </div>
      <div class="card"><div class="card-h">${IC('academy')}<h3>Grandmaster spotlight</h3><span class="link" data-go="masters">Academy ${IC('chev')}</span></div>
        <div class="master-card" style="cursor:pointer" id="spotMaster">
          <div class="por" style="background:linear-gradient(145deg,${topMaster.color},${NX.shade(topMaster.color, -40)})">${topMaster.country}</div>
          <div><b style="font-size:16px">${NX.esc(topMaster.name)}</b><div class="faint" style="font-size:12px;margin:3px 0 6px">${NX.esc(topMaster.tagline)}</div>
          <p class="muted" style="font-size:12.5px;line-height:1.45">${NX.esc(topMaster.style.slice(0, 120))}…</p></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:18px"><div class="card-h">${IC('compass')}<h3>Recommended openings</h3><span class="link" data-go="openings">Explore all ${IC('chev')}</span></div>
      <div class="grid g3">${recOpenings.map(o => `<div class="gcard" data-go="opening:${o.id}">
        <div class="tag-row"><span class="tag eco">${NX.esc(o.eco)}</span><span class="tag gold">${NX.esc(o.side)}</span></div>
        <h3>${NX.esc(o.name)}</h3><p>${NX.esc(o.idea.slice(0, 90))}…</p>
        <div class="foot">${IC('book')} ${o.variations.length} variations · ${IC('bulb')} ${o.traps.length} trap${o.traps.length !== 1 ? 's' : ''}</div></div>`).join('')}</div>
    </div>

    <div class="card" style="margin-top:18px"><div class="card-h">${IC('history')}<h3>Recent games</h3><span class="link" data-go="games">All games ${IC('chev')}</span></div>
      ${recent.length ? recent.map(gameRow).join('') : `<div class="empty">${IC('swords')}<p>No games yet — play your first!</p><button class="btn primary sm" style="margin-top:12px" id="emptyPlay">Play now</button></div>`}
    </div>
  </div>`));

  // wire
  NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
  const q = (id) => host.querySelector('#' + id);
  q('dQuick').onclick = () => NX.go('play');
  q('dTrain').onclick = () => NX.go('play', { train: true });
  q('dDaily') && (q('dDaily').onclick = () => NX.go('tactics', { daily: true }));
  if (dp) { const solve = () => NX.go('tactics', { daily: true }); q('dpSolve') && (q('dpSolve').onclick = solve); q('dpMini') && (q('dpMini').onclick = solve); }
  q('spotMaster').onclick = () => NX.go('master:' + topMaster.id);
  q('emptyPlay') && (q('emptyPlay').onclick = () => NX.go('play'));
});

function greet() { const hr = new Date().getHours(); return hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; }
function tile(icon, label, big, sub) {
  return `<div class="stat"><div class="top">${IC(icon)}${label}</div><div class="big">${big}</div><div class="sub">${sub}</div></div>`;
}
function deltaStr() {
  const hist = S.state.ratingHistory.rapid || [];
  if (hist.length < 2) return 'unrated';
  const d = Math.round(hist[hist.length - 1].r - hist[hist.length - 2].r);
  return `<span class="delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}</span> last game`;
}
function goalRow(icon, label, cur, target) {
  const done = cur >= target;
  return `<div class="row ac" style="gap:10px;padding:6px 0;font-size:13px"><span style="color:${done ? 'var(--good)' : 'var(--faint)'}">${IC(done ? 'check' : icon)}</span>
    <span style="flex:1;${done ? 'color:var(--muted);text-decoration:line-through' : ''}">${label}</span><b class="faint">${Math.min(cur, target)}/${target}</b></div>`;
}
function gameRow(g) {
  const res = g.result === 'win' ? ['a-best', 'Win'] : g.result === 'loss' ? ['a-blun', 'Loss'] : ['a-good', 'Draw'];
  return `<div class="lrow" data-go="games"><div class="ico">${IC('swords')}</div>
    <div style="flex:1"><b>vs ${NX.esc(g.oppName)} <span class="faint" style="font-weight:400">(${g.oppElo})</span></b>
      <div class="sub">${NX.cap(g.tc)} · ${g.moves.length} moves · ${NX.fmtDate(g.date)}</div></div>
    ${g.accuracy != null ? `<span class="chip">${g.accuracy}% acc</span>` : ''}
    <span class="annot ${res[0]}">${res[1]} ${g.delta != null ? (g.delta >= 0 ? '+' : '') + g.delta : ''}</span></div>`;
}
})();
