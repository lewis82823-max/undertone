/* NEXUS — Profile, My Games, Leaderboards, Settings. */
(function () {
'use strict';
const NX = window.NX, S = window.Store, C = window.Chess, IC = window.IC;

/* ============================================================ Profile */
NX.view('profile', (host) => {
  const s = S.state, p = s.profile;
  host.appendChild(NX.h(`<div class="card pad-lg fade" style="margin-bottom:18px"><div class="row ac" style="gap:18px;flex-wrap:wrap">
    ${NX.avatarHTML(72, p.username, p.avatarColor)}
    <div style="flex:1;min-width:200px"><div class="row ac" style="gap:10px"><h1 class="serif" style="font-size:26px">${NX.esc(p.username)}</h1>${S.isOwner() ? `<span class="tag gold">${IC('crown')} Owner</span>` : `<span class="chip">${NX.cap(S.effectiveTier())}</span>`}</div>
      ${p.title ? `<div class="gold" style="font-size:13px;margin-top:2px">${NX.esc(p.title)}</div>` : ''}
      <div class="faint" style="font-size:12.5px;margin-top:4px">Joined ${NX.fmtDate(p.created)} · ${s.stats.games} games · ${S.winRate()}% win rate</div>
      ${p.bio ? `<p class="muted" style="font-size:13px;margin-top:8px">${NX.esc(p.bio)}</p>` : ''}</div>
    <button class="btn sm" id="pfEdit">${IC('gear')} Edit</button></div></div>`));
  host.querySelector('#pfEdit').onclick = editProfile;

  // ratings + history
  const grid = NX.h(`<div class="grid g2" style="align-items:start;margin-bottom:18px">
    <div class="card"><div class="card-h">${IC('chart')}<h3>Ratings</h3><span class="chip" style="margin-left:auto">Glicko-2</span></div>
      ${S.TC.map(tc => { const r = s.ratings[tc]; return `<div class="rbar"><div class="lab">${IC({ bullet: 'bolt', blitz: 'fire', rapid: 'clock', classical: 'book' }[tc])}${NX.cap(tc)}</div><div class="track"><div class="fill" style="width:${Math.max(4, Math.min(100, (r.rating - 400) / 2200 * 100))}%"></div></div><div class="val">${Math.round(r.rating)}<span class="faint" style="font-size:11px;font-weight:400"> ±${Math.round(r.rd)}</span></div></div>`; }).join('')}
      <div class="rbar"><div class="lab">${IC('puzzle')}Puzzles</div><div class="track"><div class="fill" style="width:${Math.max(4, Math.min(100, (s.puzzle.rating - 400) / 2200 * 100))}%"></div></div><div class="val">${Math.round(s.puzzle.rating)}</div></div>
    </div>
    <div class="card"><div class="card-h">${IC('activity')}<h3>Rapid rating history</h3></div><canvas class="spark" id="pfSpark" style="height:110px"></canvas>
      <div class="grid g3" style="margin-top:14px">${miniStat('swords', s.stats.games, 'Games')}${miniStat('check', s.stats.w + 'W', 'Wins')}${miniStat('target', S.winRate() + '%', 'Win rate')}</div></div>
  </div>`);
  host.appendChild(grid);
  setTimeout(() => drawSpark(host.querySelector('#pfSpark'), (s.ratingHistory.rapid || []).map(x => x.r)), 40);

  // insights (honest, derived)
  const insights = deriveInsights(s);
  host.appendChild(NX.h(`<div class="grid g2" style="align-items:start;margin-bottom:18px">
    <div class="card"><div class="card-h">${IC('star')}<h3>Favourite openings</h3></div>
      ${s.openings.fav.length ? `<div class="col" style="gap:8px">${s.openings.fav.map(id => { const o = window.openingById(id); return o ? `<div class="lrow" data-go="opening:${id}"><div class="ico">${IC('compass')}</div><div style="flex:1"><b>${NX.esc(o.name)}</b><div class="sub">${NX.esc(o.eco)}</div></div><span class="chev">${IC('chev')}</span></div>` : ''; }).join('')}</div>` : `<div class="empty" style="padding:20px">${IC('star')}<p>No favourites yet. Star openings in the Explorer.</p></div>`}</div>
    <div class="card"><div class="card-h">${IC('target')}<h3>Strengths & focus areas</h3></div><div class="col" style="gap:10px">${insights.map(i => `<div class="row" style="gap:10px"><span style="color:${i.good ? 'var(--good)' : 'var(--warn)'}">${IC(i.good ? 'check' : 'target')}</span><div><b style="font-size:13.5px">${NX.esc(i.title)}</b><div class="faint" style="font-size:12px">${NX.esc(i.text)}</div></div></div>`).join('')}</div></div>
  </div>`));

  // achievements
  host.appendChild(NX.h(`<div class="card" style="margin-bottom:18px"><div class="card-h">${IC('trophy')}<h3>Achievements</h3><span class="chip" style="margin-left:auto">${s.achievements.length} / ${S.ACH.length}</span></div>
    <div class="grid g4">${S.ACH.map(a => { const un = s.achievements.includes(a.id); return `<div class="stat" style="opacity:${un ? 1 : 0.5};text-align:center"><div style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;margin:0 auto 8px;background:${un ? 'linear-gradient(145deg,var(--gold),var(--gold-deep))' : 'var(--panel3)'};color:${un ? '#1a140a' : 'var(--faint)'}">${IC(un ? a.icon : 'lock')}</div><b style="font-size:13px;display:block">${NX.esc(a.name)}</b><div class="faint" style="font-size:11px">${NX.esc(a.desc)}</div></div>`; }).join('')}</div></div>`));

  host.appendChild(NX.h(`<div class="grid g2"><div class="lrow" data-go="games"><div class="ico">${IC('history')}</div><div style="flex:1"><b>Game library</b><div class="sub">${s.games.length} saved games</div></div><span class="chev">${IC('chev')}</span></div>
    <div class="lrow" data-go="settings"><div class="ico">${IC('gear')}</div><div style="flex:1"><b>Settings</b><div class="sub">Themes, board, data</div></div><span class="chev">${IC('chev')}</span></div></div>`));
  NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
});
function miniStat(icon, big, label) { return `<div style="text-align:center"><div class="serif" style="font-size:22px">${big}</div><div class="faint" style="font-size:11px">${label}</div></div>`; }
function deriveInsights(s) {
  const out = [];
  const withAcc = s.games.filter(g => g.accuracy != null);
  if (s.puzzle.best >= 5) out.push({ good: true, title: 'Sharp tactics', text: `Best puzzle streak of ${s.puzzle.best}.` });
  if (S.winRate() >= 55 && s.stats.games >= 5) out.push({ good: true, title: 'Strong results', text: `${S.winRate()}% score across ${s.stats.games} games.` });
  if (Object.keys(s.openings.studied).length >= 3) out.push({ good: true, title: 'Opening knowledge', text: `Studied ${Object.keys(s.openings.studied).length} openings.` });
  if (s.stats.games < 5) out.push({ good: false, title: 'Play more games', text: 'A few more rated games will calibrate your ratings.' });
  if (s.puzzle.solved < 10) out.push({ good: false, title: 'Train tactics', text: 'Solve puzzles daily to sharpen your pattern recognition.' });
  if (!s.openings.repertoire.w.length && !s.openings.repertoire.b.length) out.push({ good: false, title: 'Build a repertoire', text: 'Add openings to your repertoire for consistent results.' });
  return out.slice(0, 4);
}
function editProfile() {
  const p = S.state.profile;
  const colors = ['#d9b25f', '#b5503a', '#5a7fb5', '#4a9a8a', '#8a6fb5', '#b54a7f', '#6a8fb5', '#c0884a'];
  NX.openSheet('Edit profile', `<div class="field"><label>Name</label><input class="input" id="epName" maxlength="20" value="${NX.esc(p.username)}"></div>
    <div class="field"><label>Title (optional)</label><input class="input" id="epTitle" maxlength="30" placeholder="e.g. Club player" value="${NX.esc(p.title || '')}"></div>
    <div class="field"><label>Bio (optional)</label><textarea class="input" id="epBio" maxlength="160" style="font-family:inherit;min-height:60px">${NX.esc(p.bio || '')}</textarea></div>
    <div class="field"><label>Avatar colour</label><div class="row wrap" id="epColors">${colors.map(c => `<div class="swatch ${c === p.avatarColor ? 'on' : ''}" data-c="${c}" style="background:linear-gradient(145deg,${c},${NX.shade(c, -30)})"></div>`).join('')}</div></div>
    <button class="btn primary block" id="epSave">${IC('check')} Save</button>`, {
    onMount(body, close) {
      let color = p.avatarColor;
      NX.on(body, 'click', '.swatch', (e, t) => { NX.$$('.swatch', body).forEach(x => x.classList.remove('on')); t.classList.add('on'); color = t.dataset.c; });
      body.querySelector('#epSave').onclick = () => { p.username = (body.querySelector('#epName').value || 'Player').trim(); p.title = body.querySelector('#epTitle').value.trim(); p.bio = body.querySelector('#epBio').value.trim(); p.avatarColor = color; S.save(); close(); NX.renderShell(); NX.go('profile'); NX.toast('Profile updated', 'good'); };
    },
  });
}
function drawSpark(cv, data) {
  if (!cv) return; const w = cv.clientWidth, hh = cv.clientHeight || 110; cv.width = w * 2; cv.height = hh * 2; const ctx = cv.getContext('2d'); ctx.scale(2, 2);
  ctx.clearRect(0, 0, w, hh);
  if (data.length < 2) { ctx.fillStyle = '#6b7384'; ctx.font = '12px Inter'; ctx.textAlign = 'center'; ctx.fillText('Play rated games to see your progress', w / 2, hh / 2); return; }
  const min = Math.min(...data), max = Math.max(...data), range = (max - min) || 1, pad = 8;
  const X = i => i / (data.length - 1) * (w - pad * 2) + pad, Y = v => hh - pad - (v - min) / range * (hh - pad * 2);
  ctx.beginPath(); data.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)));
  ctx.lineTo(X(data.length - 1), hh); ctx.lineTo(X(0), hh); ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, hh); grad.addColorStop(0, 'rgba(217,178,95,.3)'); grad.addColorStop(1, 'rgba(217,178,95,.01)'); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); data.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))); ctx.strokeStyle = '#d9b25f'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#f0d69a'; data.forEach((v, i) => { if (i === data.length - 1) { ctx.beginPath(); ctx.arc(X(i), Y(v), 3, 0, 7); ctx.fill(); } });
}

/* ============================================================ My Games */
NX.view('games', (host) => {
  const games = S.state.games;
  host.appendChild(NX.h(NX.pageHeader('My Games', 'Game Library', `${games.length} saved games. Replay, analyse or export any of them.`)));
  host.appendChild(NX.h(`<div class="row" style="gap:10px;margin-bottom:16px"><button class="btn" id="gImport">${IC('upload')} Import PGN</button><button class="btn ghost" data-go="analysis">${IC('chart')} Analysis Studio</button></div>`));
  host.querySelector('#gImport').onclick = () => NX.go('analysis');
  NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
  if (!games.length) { host.appendChild(NX.h(`<div class="empty">${IC('history')}<p>No games yet. Play one to build your library.</p><button class="btn primary sm" style="margin-top:12px" data-go="play">Play now</button></div>`)); NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go)); return; }
  const list = NX.h(`<div class="col" style="gap:8px">${games.map((g, i) => { const res = g.result === 'win' ? ['a-best', 'Win'] : g.result === 'loss' ? ['a-blun', 'Loss'] : g.result === 'draw' ? ['a-good', 'Draw'] : ['a-good', '—']; return `<div class="lrow" data-gi="${i}"><div class="ico">${IC('swords')}</div>
    <div style="flex:1"><b>vs ${NX.esc(g.oppName)} <span class="faint" style="font-weight:400">${g.oppElo ? '(' + g.oppElo + ')' : ''}</span></b><div class="sub">${NX.cap(g.tc)} · ${g.moves.length} moves · ${NX.fmtDate(g.date)} · ${NX.esc(g.reason || '')}</div></div>
    <span class="annot ${res[0]}">${res[1]}${g.delta != null ? ' ' + (g.delta >= 0 ? '+' : '') + g.delta : ''}</span><span class="chev">${IC('chev')}</span></div>`; }).join('')}</div>`);
  host.appendChild(list);
  NX.on(list, 'click', '.lrow', (e, t) => openGame(games[+t.dataset.gi]));
});
function openGame(g) {
  NX.openSheet('vs ' + g.oppName, `<div id="gvBoard"></div>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn primary block" id="gvAnalyse">${IC('brain')} Analyse</button><button class="btn block" id="gvPgn">${IC('download')} PGN</button><button class="btn danger" id="gvDel">${IC('x')}</button></div>`, {
    onMount(body, close) {
      const lb = NX.lineBoard(g.moves, g.you === 'b'); body.querySelector('#gvBoard').appendChild(lb.el);
      body.querySelector('#gvAnalyse').onclick = () => { close(); NX.go('analysis', { moves: g.moves, youColor: g.you || 'w' }); };
      body.querySelector('#gvPgn').onclick = () => NX._play.exportPGN(g.moves, { White: g.you === 'w' ? S.state.profile.username : g.oppName, Black: g.you === 'b' ? S.state.profile.username : g.oppName });
      body.querySelector('#gvDel').onclick = () => { const i = S.state.games.indexOf(g); if (i >= 0) S.state.games.splice(i, 1); S.save(); close(); NX.go('games'); NX.toast('Game deleted'); };
    },
  });
}

/* ============================================================ Leaderboards */
NX.view('leaderboards', (host) => {
  host.appendChild(NX.h(NX.pageHeader('Leaderboards', 'Leaderboards', 'See where you rank on this device’s ladder.')));
  host.appendChild(NX.h(`<div class="note warn" style="margin-bottom:16px">${IC('info')}<div><b>Local ladder.</b> Global online leaderboards require a backend server and user accounts, which aren’t part of this on-device build — so this ranks you against Nexus’s AI opponents by rating. It’s honest about what it is.</div></div>`));
  let lbtc = 'rapid';
  host.appendChild(NX.h(`<div class="seg gold" id="lbSeg" style="margin-bottom:16px">${S.TC.map(tc => `<button data-tc="${tc}" class="${tc === 'rapid' ? 'on' : ''}">${NX.cap(tc)}</button>`).join('')}</div><div id="lbBody"></div>`));
  const paint = () => {
    const you = { name: S.state.profile.username, elo: Math.round(S.state.ratings[lbtc].rating), you: true, color: S.state.profile.avatarColor, country: '' };
    const bots = NX._play.BOTS.map(b => ({ name: b.name, elo: b.elo, color: b.color, country: b.country }));
    const rows = [...bots, you].sort((a, b) => b.elo - a.elo);
    host.querySelector('#lbBody').innerHTML = `<div class="card"><div class="col" style="gap:6px">${rows.map((r, i) => `<div class="lrow" style="cursor:default;${r.you ? 'border-color:var(--gold);background:rgba(217,178,95,.06)' : ''}">
      <b style="width:28px;text-align:center;color:${i < 3 ? 'var(--gold2)' : 'var(--faint)'}">${i + 1}</b>
      ${r.you ? NX.avatarHTML(34, r.name, r.color) : `<div class="av" style="width:34px;height:34px;background:linear-gradient(145deg,${r.color},${NX.shade(r.color, -40)});font-size:16px">${r.country}</div>`}
      <div style="flex:1"><b>${NX.esc(r.name)}${r.you ? ' <span class="tag gold">You</span>' : ''}</b></div>
      <b class="serif" style="font-size:17px">${r.elo}</b></div>`).join('')}</div></div>`;
  };
  NX.on(host, 'click', '#lbSeg button', (e, t) => { lbtc = t.dataset.tc; NX.$$('#lbSeg button', host).forEach(b => b.classList.toggle('on', b === t)); paint(); });
  paint();
});

/* ============================================================ Settings */
NX.view('settings', (host) => {
  const st = S.settings;
  host.appendChild(NX.h(NX.pageHeader('Settings', 'Settings', 'Personalise the board, pieces and experience. Everything is stored on this device.')));
  const boards = [['obsidian', 'Obsidian'], ['classic', 'Classic'], ['walnut', 'Walnut'], ['marble', 'Marble'], ['azure', 'Azure'], ['gold', 'Gold']];
  const grid = NX.h(`<div class="grid g2" style="align-items:start">
    <div class="col" style="gap:16px">
      <div class="card"><div class="card-h">${IC('palette')}<h3>Appearance</h3></div>
        <div class="set-row"><div class="txt"><b>Theme</b></div><div class="sp"></div><div class="seg" id="stTheme"><button data-v="dark" class="${st.theme === 'dark' ? 'on' : ''}">Dark</button><button data-v="light" class="${st.theme === 'light' ? 'on' : ''}">Light</button></div></div>
        <div class="set-row" style="display:block"><div class="txt" style="margin-bottom:10px"><b>Board theme</b></div>
          <div class="row wrap" id="stBoard" style="gap:10px">${boards.map(([v, n]) => `<div style="text-align:center"><div class="swatch2 ${st.board === v ? 'on' : ''}" data-v="${v}" data-board="${v}" style="width:46px;height:46px;border-radius:9px;overflow:hidden;cursor:pointer;border:2px solid ${st.board === v ? 'var(--gold2)' : 'transparent'};display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr"><i style="background:var(--lt)"></i><i style="background:var(--dk)"></i><i style="background:var(--dk)"></i><i style="background:var(--lt)"></i></div><div class="faint" style="font-size:10px;margin-top:3px">${n}</div></div>`).join('')}</div></div>
        <div class="set-row"><div class="txt"><b>Piece style</b></div><div class="sp"></div><div class="seg" id="stPieces"><button data-v="classic" class="${st.pieces === 'classic' ? 'on' : ''}">Classic</button><button data-v="d3" class="${st.pieces === 'd3' ? 'on' : ''}">3D</button><button data-v="outline" class="${st.pieces === 'outline' ? 'on' : ''}">Outline</button></div></div>
      </div>
      <div class="card"><div class="card-h">${IC('sliders')}<h3>Gameplay</h3></div>
        ${toggle('coords', 'Board coordinates', st.coords)}
        ${toggle('sound', 'Sound effects', st.sound)}
        ${toggle('anim', 'Piece animation', st.anim)}
        ${toggle('confirmResign', 'Confirm before resigning', st.confirmResign)}
        <div class="set-row"><div class="txt"><b>Engine thinking time</b><small>Higher = stronger but slower AI replies</small></div><div class="sp"></div><input type="range" class="range" id="stMove" min="150" max="1200" step="50" value="${st.sfMovetime}" style="max-width:160px"></div>
      </div>
    </div>
    <div class="col" style="gap:16px">
      <div class="card"><div class="card-h">${IC('crown')}<h3>Plan</h3></div>
        <div class="row ac jb"><div><b>${S.isOwner() ? 'Owner (all access)' : NX.cap(S.effectiveTier())}</b><div class="faint" style="font-size:12px">${S.isOwner() ? 'Full access to everything' : 'Local preview — switch any time'}</div></div>
        <button class="btn sm primary" id="stPlans">${IC('sparkle')} Plans</button></div></div>
      <div class="card"><div class="card-h">${IC('shield')}<h3>Owner mode</h3></div>
        <div class="note warn" style="margin-bottom:12px">${IC('info')}<div>This toggle unlocks the owner dashboard <b>on this device only</b>. It is <b>not</b> secure access control — real owner/admin security requires a server-verified role, which isn’t possible in a static app. Nothing here can grant access to other users’ data.</div></div>
        <div class="set-row" style="border:none;padding:0"><div class="txt"><b>Enable owner mode (local)</b></div><div class="sp"></div><div class="switch ${S.isOwner() ? 'on' : ''}" id="stOwner"></div></div>
      </div>
      <div class="card"><div class="card-h">${IC('hash')}<h3>Language</h3></div>
        <div class="set-row" style="border:none;padding:0"><div class="txt"><b>Interface language</b><small>More languages planned</small></div><div class="sp"></div><select class="input" style="max-width:150px"><option>English</option></select></div></div>
      <div class="card"><div class="card-h">${IC('download')}<h3>Data</h3></div>
        <div class="row wrap" style="gap:8px"><button class="btn sm" id="stInstall">${IC('download')} Install app</button><button class="btn sm" id="stExport">${IC('upload')} Export data</button><button class="btn sm" id="stImport">${IC('download')} Import data</button><button class="btn sm danger" id="stReset">${IC('refresh')} Reset all</button></div></div>
      <div class="card"><div class="card-h">${IC('info')}<h3>About</h3></div><p class="muted" style="font-size:13px">Nexus Chess — a premium on-device chess platform. Engine: a from-scratch, perft-verified move generator with <b>Stockfish</b> for analysis and AI play. No account, no server: your data lives only in this browser. Keyboard: press <kbd style="font-size:10px;padding:1px 5px;background:var(--panel3);border-radius:4px">/</kbd> to search, <kbd style="font-size:10px;padding:1px 5px;background:var(--panel3);border-radius:4px">g</kbd> then a key to jump.</p></div>
    </div>
  </div>`);
  host.appendChild(grid);
  // wire
  NX.on(grid, 'click', '#stTheme button', (e, t) => { st.theme = t.dataset.v; S.save(); NX.applyBoardTheme && document.documentElement && (document.documentElement.dataset.theme = st.theme === 'light' ? 'light' : ''); NX.renderShell(); NX.go('settings'); });
  NX.on(grid, 'click', '#stBoard .swatch2', (e, t) => { st.board = t.dataset.v; S.save(); NX.$$('#stBoard .swatch2', grid).forEach(s => s.style.border = '2px solid transparent'); t.style.border = '2px solid var(--gold2)'; });
  NX.on(grid, 'click', '#stPieces button', (e, t) => { st.pieces = t.dataset.v; S.save(); NX.$$('#stPieces button', grid).forEach(b => b.classList.toggle('on', b === t)); });
  ['coords', 'sound', 'anim', 'confirmResign'].forEach(k => { const sw = grid.querySelector('#sw-' + k); sw.onclick = () => { st[k] = !st[k]; sw.classList.toggle('on', st[k]); S.save(); }; });
  grid.querySelector('#stMove').oninput = e => { st.sfMovetime = +e.target.value; S.save(); };
  grid.querySelector('#stPlans').onclick = NX.openUpgrade;
  grid.querySelector('#stOwner').onclick = (e) => {
    if (S.isOwner()) { S.set({ role: 'user' }); S.logAudit('owner.disable', 'Owner mode off'); NX.renderShell(); NX.go('settings'); NX.toast('Owner mode disabled'); }
    else { S.set({ role: 'owner' }); S.logAudit('owner.enable', 'Owner mode on (local)'); NX.renderShell(); NX.go('settings'); NX.toast('Owner mode enabled (local)', 'good'); }
  };
  grid.querySelector('#stInstall').onclick = installInfo;
  grid.querySelector('#stExport').onclick = () => { const blob = new Blob([JSON.stringify(S.state, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'nexus-chess-data.json'; a.click(); URL.revokeObjectURL(url); NX.toast('Data exported', 'good'); };
  grid.querySelector('#stImport').onclick = importData;
  grid.querySelector('#stReset').onclick = () => NX.confirmDialog('Reset everything?', 'This erases your profile, ratings, games and progress on this device. This cannot be undone.', 'Reset all', () => { S.reset(); location.hash = '#dashboard'; location.reload(); }, true);
  NX.openUpgrade && (NX.openUpgrade);
});
function toggle(key, label, val) { return `<div class="set-row"><div class="txt"><b>${label}</b></div><div class="sp"></div><div class="switch ${val ? 'on' : ''}" id="sw-${key}"></div></div>`; }
function installInfo() {
  NX.openSheet('Install Nexus Chess', `<p class="muted" style="margin-bottom:14px">Nexus is a Progressive Web App — install it for a full-screen, offline experience.</p>
    <div class="col" style="gap:10px">
      <div class="note">${IC('info')}<div><b>Desktop (Chrome/Edge):</b> click the install icon in the address bar, or menu → “Install Nexus Chess”.</div></div>
      <div class="note">${IC('info')}<div><b>iPhone/iPad (Safari):</b> tap Share → “Add to Home Screen”.</div></div>
      <div class="note">${IC('info')}<div><b>Android (Chrome):</b> menu → “Add to Home screen”.</div></div>
    </div>`);
}
function importData() {
  NX.openSheet('Import data', `<p class="muted" style="margin-bottom:12px">Paste a previously exported Nexus data file (JSON). This replaces your current data.</p>
    <textarea class="input" id="imIn" style="min-height:140px" placeholder="{ ... }"></textarea>
    <button class="btn primary block" id="imGo" style="margin-top:12px">${IC('download')} Import</button>`, {
    onMount(body, close) {
      body.querySelector('#imGo').onclick = () => { try { const d = JSON.parse(body.querySelector('#imIn').value); if (!d.profile) throw 0; localStorage.setItem('nexus.v1', JSON.stringify(d)); close(); location.reload(); } catch (e) { NX.toast('Invalid data file', 'bad'); } };
    },
  });
}
})();
