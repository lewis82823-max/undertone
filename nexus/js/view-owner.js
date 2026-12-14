/* NEXUS — Owner panel. LOCAL-ONLY, on-device. NOT secure access control.
   A static site has no server, so there is no real auth, no verified role, no
   protected user data. Every page here says so plainly. */
(function () {
'use strict';
const NX = window.NX, S = window.Store, IC = window.IC;

const DISCLAIMER = `<div class="owner-banner" style="margin-bottom:18px">${IC('shield')}<div><b>Owner panel — local preview only.</b> This dashboard runs entirely in your browser. It is <b>not</b> secure admin access: a static site has no server to verify an owner role, so there are no real user accounts, no protected data and no billing here. Anyone opening this build can toggle owner mode on their own device. Real administration requires a backend (verified roles, a database and server-side checks).</div></div>`;

function guard(host) {
  if (!S.isOwner()) { NX.go('dashboard'); return false; }
  host.appendChild(NX.h(DISCLAIMER));
  return true;
}
const esc = NX.esc;

/* ============================================================ Dashboard */
NX.view('owner', (host) => {
  if (!guard(host)) return;
  const s = S.state;
  host.appendChild(NX.h(NX.pageHeader('Owner', 'Owner Dashboard', 'A control centre for this on-device build of Nexus Chess.')));
  const kpis = [
    ['users', '1', 'Local profiles', 'Only this device'],
    ['swords', s.games.length, 'Games recorded', 'On this device'],
    ['puzzle', s.puzzle.solved, 'Puzzles solved', 'Lifetime'],
    ['compass', window.OPENINGS.length, 'Openings', 'In the library'],
    ['crown', window.MASTERS.PLAYERS.length, 'Grandmasters', 'Knowledge centre'],
    ['book', window.COURSES.length, 'Courses', 'Academy'],
  ];
  host.appendChild(NX.h(`<div class="grid g3" style="margin-bottom:18px">${kpis.map(k => `<div class="stat"><div class="row ac" style="gap:10px"><div class="ico">${IC(k[0])}</div><div><div class="serif" style="font-size:26px">${k[1]}</div><div class="faint" style="font-size:12px">${k[2]}</div></div></div><div class="faint" style="font-size:11px;margin-top:8px">${k[3]}</div></div>`).join('')}</div>`));
  // health snapshot
  const sf = window.SF;
  const sfOk = sf && sf.available;
  host.appendChild(NX.h(`<div class="grid g2" style="align-items:start;margin-bottom:18px">
    <div class="card"><div class="card-h">${IC('server')}<h3>System snapshot</h3></div><div class="col" style="gap:8px">
      ${healthRow('Chess engine', 'window.Chess loaded', !!window.Chess, window.Chess ? 'Ready' : 'Missing')}
      ${healthRow('Stockfish', 'Analysis & AI', sfOk, sfOk ? (sf.ready ? 'Ready' : 'Loading…') : 'Fallback bot')}
      ${healthRow('Local storage', 'Browser persistence', storageOk(), storageOk() ? 'Available' : 'Blocked')}
    </div><button class="btn sm block" style="margin-top:12px" data-go="owner-health">${IC('activity')} Full diagnostics</button></div>
    <div class="card"><div class="card-h">${IC('bolt')}<h3>Quick actions</h3></div><div class="grid g2">
      ${qa('users', 'Users', 'owner-users')}${qa('card', 'Subscriptions', 'owner-subs')}
      ${qa('layers', 'Content', 'owner-content')}${qa('cpu', 'AI config', 'owner-ai')}
      ${qa('activity', 'Analytics', 'owner-analytics')}${qa('list', 'Audit log', 'owner-audit')}
    </div></div>
  </div>`));
  // recent audit
  const log = s.admin.auditLog.slice(0, 6);
  host.appendChild(NX.h(`<div class="card"><div class="card-h">${IC('list')}<h3>Recent activity</h3><button class="btn sm ghost" style="margin-left:auto" data-go="owner-audit">View all</button></div>
    ${log.length ? `<div class="col" style="gap:6px">${log.map(e => auditRow(e)).join('')}</div>` : `<div class="empty" style="padding:20px">${IC('list')}<p>No activity logged yet.</p></div>`}</div>`));
  NX.on(host, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
});
function qa(icon, label, route) { return `<div class="lrow" data-go="${route}"><div class="ico">${IC(icon)}</div><div style="flex:1"><b>${label}</b></div><span class="chev">${IC('chev')}</span></div>`; }
function healthRow(name, sub, ok, status) { return `<div class="row ac" style="gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span class="dot" style="width:9px;height:9px;border-radius:50%;background:${ok ? 'var(--good)' : 'var(--warn)'};box-shadow:0 0 8px ${ok ? 'var(--good)' : 'var(--warn)'}"></span><div style="flex:1"><b style="font-size:13.5px">${name}</b><div class="faint" style="font-size:11.5px">${sub}</div></div><span class="chip ${ok ? '' : 'warn'}">${status}</span></div>`; }
function auditRow(e) { return `<div class="row ac" style="gap:10px;padding:7px 0;border-bottom:1px solid var(--line)"><span class="mono faint" style="font-size:11px;min-width:120px">${NX.fmtDate(e.t)}</span><b style="font-size:12.5px;min-width:130px">${esc(e.action)}</b><span class="faint" style="font-size:12px;flex:1">${esc(e.detail)}</span></div>`; }
function storageOk() { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch (e) { return false; } }

/* ============================================================ Users */
NX.view('owner-users', (host) => {
  if (!guard(host)) return;
  const s = S.state, p = s.profile;
  host.appendChild(NX.h(NX.pageHeader('Owner · Users', 'Users', 'Manage accounts on this device.')));
  host.appendChild(NX.h(`<div class="note warn" style="margin-bottom:16px">${IC('info')}<div>There is exactly <b>one</b> local profile — the person using this browser. Multi-user management (inviting people, seeing their games, moderating) needs a backend with real accounts, which this static build doesn’t have.</div></div>`));
  const row = NX.h(`<div class="card"><div class="card-h">${IC('users')}<h3>Local profile</h3></div>
    <div class="lrow" style="cursor:default">${NX.avatarHTML(42, p.username, p.avatarColor)}
      <div style="flex:1"><b>${esc(p.username)}</b><div class="sub">Joined ${NX.fmtDate(p.created)} · ${s.stats.games} games</div></div>
      <span class="tag ${S.isOwner() ? 'gold' : ''}">${S.isOwner() ? 'Owner' : 'User'}</span>
      <span class="chip">${NX.cap(S.state.tier)}</span></div>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn sm" id="uRole">${IC('shield')} Toggle role</button><button class="btn sm" id="uTier">${IC('crown')} Change tier</button></div></div>`);
  host.appendChild(row);
  row.querySelector('#uRole').onclick = () => { const nr = S.isOwner() ? 'user' : 'owner'; S.set({ role: nr }); S.logAudit('user.role', `Set role → ${nr}`); if (nr === 'user') { NX.renderShell(); NX.go('dashboard'); } else { NX.renderShell(); NX.go('owner-users'); } NX.toast('Role: ' + nr); };
  row.querySelector('#uTier').onclick = () => {
    NX.openSheet('Change tier (local)', `<p class="muted" style="margin-bottom:12px">Set the subscription tier for this device. No payment is involved.</p>
      <div class="col" style="gap:8px">${['free', 'pro', 'elite'].map(t => `<button class="btn block ${S.state.tier === t ? 'primary' : ''}" data-t="${t}">${NX.cap(t)}</button>`).join('')}</div>`, {
      onMount(body, close) { NX.on(body, 'click', '[data-t]', (e, t) => { S.set({ tier: t.dataset.t }); S.logAudit('user.tier', 'Set tier → ' + t.dataset.t); close(); NX.renderShell(); NX.go('owner-users'); NX.toast('Tier: ' + t.dataset.t, 'good'); }); },
    });
  };

  // promo codes (local)
  const pc = s.admin.promoCodes;
  const pcCard = NX.h(`<div class="card" style="margin-top:16px"><div class="card-h">${IC('tag')}<h3>Promo codes</h3><span class="chip" style="margin-left:auto">${pc.length}</span></div>
    <div class="row" style="gap:8px;margin-bottom:12px"><input class="input" id="pcCode" placeholder="CODE" maxlength="20" style="text-transform:uppercase"><select class="input" id="pcTier" style="max-width:120px"><option value="pro">Pro</option><option value="elite">Elite</option></select><button class="btn" id="pcAdd">${IC('plus')} Add</button></div>
    <div id="pcList"></div></div>`);
  host.appendChild(pcCard);
  const paintPc = () => { pcCard.querySelector('#pcList').innerHTML = pc.length ? `<div class="col" style="gap:6px">${pc.map((c, i) => `<div class="lrow" style="cursor:default"><div class="ico">${IC('tag')}</div><div style="flex:1"><b class="mono">${esc(c.code)}</b><div class="sub">Grants ${esc(c.tier)} · created ${NX.fmtDate(c.t)}</div></div><button class="btn sm danger" data-del="${i}">${IC('x')}</button></div>`).join('')}</div>` : `<div class="empty" style="padding:16px">${IC('tag')}<p>No promo codes.</p></div>`; };
  paintPc();
  pcCard.querySelector('#pcAdd').onclick = () => { const code = (pcCard.querySelector('#pcCode').value || '').toUpperCase().trim(); if (!code) return; pc.unshift({ code, tier: pcCard.querySelector('#pcTier').value, t: Date.now() }); S.save(); S.logAudit('promo.add', code); pcCard.querySelector('#pcCode').value = ''; paintPc(); NX.toast('Code added', 'good'); };
  NX.on(pcCard, 'click', '[data-del]', (e, t) => { pc.splice(+t.dataset.del, 1); S.save(); paintPc(); });
});

/* ============================================================ Subscriptions */
NX.view('owner-subs', (host) => {
  if (!guard(host)) return;
  host.appendChild(NX.h(NX.pageHeader('Owner · Subscriptions', 'Subscriptions', 'Tier configuration for this build.')));
  host.appendChild(NX.h(`<div class="note warn" style="margin-bottom:16px">${IC('info')}<div><b>No real billing.</b> Payments need a payment processor (e.g. Stripe) and a server to verify them — impossible in a static, serverless build. Tiers here are a <b>local preview</b> that unlock gated features on this device only. Nothing is charged, and no subscription state is real.</div></div>`));
  host.appendChild(NX.h(`<div class="grid g3" style="margin-bottom:18px">${NX.TIERS.map(t => `<div class="card" style="${S.effectiveTier() === t.id ? 'border-color:rgba(217,178,95,.4)' : ''}"><div class="card-h">${IC(t.icon || 'crown')}<h3>${t.name}</h3></div>
    <div class="serif" style="font-size:28px">${t.price}<span class="faint" style="font-size:13px">${t.per || ''}</span></div>
    <div class="faint" style="font-size:11px;margin:4px 0 12px">Local preview — no payment</div>
    <ul style="list-style:none;padding:0;margin:0;font-size:13px" class="col">${(t.feats || []).map(f => `<li class="row ac" style="gap:8px;padding:3px 0"><span style="color:var(--good)">${IC('check')}</span>${esc(f)}</li>`).join('')}</ul></div>`).join('')}</div>`));
  // config: prices/labels stored locally (display only)
  host.appendChild(NX.h(`<div class="card"><div class="card-h">${IC('activity')}<h3>Subscriber overview</h3></div>
    <div class="grid g3">
      <div style="text-align:center"><div class="serif" style="font-size:24px">1</div><div class="faint" style="font-size:12px">Active (this device)</div></div>
      <div style="text-align:center"><div class="serif" style="font-size:24px">${NX.cap(S.effectiveTier())}</div><div class="faint" style="font-size:12px">Current tier</div></div>
      <div style="text-align:center"><div class="serif" style="font-size:24px">£0</div><div class="faint" style="font-size:12px">Revenue (no billing)</div></div>
    </div></div>`));
});

/* ============================================================ Content */
NX.view('owner-content', (host) => {
  if (!guard(host)) return;
  const s = S.state;
  host.appendChild(NX.h(NX.pageHeader('Owner · Content', 'Content', 'Everything players can learn from, and announcements you can post.')));
  const counts = [
    ['compass', window.OPENINGS.length, 'Openings', 'Lines, traps, quizzes'],
    ['crown', window.MASTERS.PLAYERS.length, 'Grandmasters', window.MASTERS.CLASSICS.length + ' replayable classics'],
    ['book', window.COURSES.length, 'Courses', window.COURSES.reduce((a, c) => a + c.lessons.length, 0) + ' lessons'],
    ['puzzle', window.PUZZLE_PACK.length, 'Puzzles', 'Rated tactics'],
    ['target', window.CONTENT.MOTIFS.length, 'Tactical motifs', 'With examples'],
    ['flag', window.CONTENT.ENDGAMES.length, 'Endgames', 'Playable positions'],
  ];
  host.appendChild(NX.h(`<div class="note" style="margin-bottom:16px">${IC('check')}<div>All lines, famous games, motif examples and endgame positions in this build were <b>verified legal by the chess engine</b> before shipping. Unverifiable content was removed rather than guessed.</div></div>`));
  host.appendChild(NX.h(`<div class="grid g3" style="margin-bottom:18px">${counts.map(c => `<div class="stat"><div class="row ac" style="gap:10px"><div class="ico">${IC(c[0])}</div><div><div class="serif" style="font-size:24px">${c[1]}</div><div class="faint" style="font-size:12px">${c[2]}</div></div></div><div class="faint" style="font-size:11px;margin-top:6px">${c[3]}</div></div>`).join('')}</div>`));

  // announcements
  const ann = s.admin.announcements;
  const card = NX.h(`<div class="card"><div class="card-h">${IC('bell')}<h3>Announcements</h3><span class="chip" style="margin-left:auto">${ann.length}</span></div>
    <div class="field"><input class="input" id="anTitle" placeholder="Title" maxlength="60"></div>
    <div class="field"><textarea class="input" id="anBody" placeholder="Message to show on the dashboard" maxlength="240" style="min-height:60px;font-family:inherit"></textarea></div>
    <button class="btn primary" id="anAdd">${IC('plus')} Post announcement</button>
    <div id="anList" style="margin-top:14px"></div></div>`);
  host.appendChild(card);
  const paint = () => { card.querySelector('#anList').innerHTML = ann.length ? `<div class="col" style="gap:8px">${ann.map((a, i) => `<div class="lrow" style="cursor:default"><div class="ico">${IC('bell')}</div><div style="flex:1"><b>${esc(a.title)}</b><div class="sub">${esc(a.body)}</div><div class="faint" style="font-size:11px;margin-top:2px">${NX.fmtDate(a.t)}</div></div><button class="btn sm danger" data-del="${i}">${IC('x')}</button></div>`).join('')}</div>` : `<div class="empty" style="padding:16px">${IC('bell')}<p>No announcements. Posted ones appear on every user’s dashboard (this device).</p></div>`; };
  paint();
  card.querySelector('#anAdd').onclick = () => { const title = card.querySelector('#anTitle').value.trim(); const body = card.querySelector('#anBody').value.trim(); if (!title) return NX.toast('Add a title', 'bad'); ann.unshift({ title, body, t: Date.now() }); S.save(); S.logAudit('announce.add', title); card.querySelector('#anTitle').value = ''; card.querySelector('#anBody').value = ''; paint(); NX.toast('Posted', 'good'); };
  NX.on(card, 'click', '[data-del]', (e, t) => { ann.splice(+t.dataset.del, 1); S.save(); paint(); });
});

/* ============================================================ AI Configuration */
NX.view('owner-ai', (host) => {
  if (!guard(host)) return;
  const cfg = S.state.admin.aiConfig, st = S.settings;
  host.appendChild(NX.h(NX.pageHeader('Owner · AI', 'AI Configuration', 'Tune the engine and coach for this build.')));
  host.appendChild(NX.h(`<div class="note" style="margin-bottom:16px">${IC('info')}<div>Nexus uses a real <b>Stockfish</b> engine (WebAssembly) for analysis and strong play. The coach’s written explanations are <b>rule-based</b>, not a large language model, and are clearly labelled as such in the app. Engine evaluations are never dressed up as something they aren’t.</div></div>`));
  const card = NX.h(`<div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h">${IC('cpu')}<h3>Engine</h3></div>
      <div class="set-row" style="display:block"><div class="txt" style="margin-bottom:8px"><b>Analysis thinking time</b><small>Per position — higher is deeper/slower (<span id="aiMtV">${cfg.engineMovetime}</span>ms)</small></div><input type="range" class="range" id="aiMt" min="100" max="1500" step="50" value="${cfg.engineMovetime}" style="width:100%"></div>
      <div class="set-row" style="display:block"><div class="txt" style="margin-bottom:8px"><b>Max search depth</b><small>Cap on engine depth (<span id="aiDpV">${cfg.maxDepth}</span>)</small></div><input type="range" class="range" id="aiDp" min="8" max="30" step="1" value="${cfg.maxDepth}" style="width:100%"></div>
      <div class="set-row" style="display:block"><div class="txt" style="margin-bottom:8px"><b>Game AI move time</b><small>Affects opponent speed in play (<span id="aiGmV">${st.sfMovetime}</span>ms)</small></div><input type="range" class="range" id="aiGm" min="150" max="1200" step="50" value="${st.sfMovetime}" style="width:100%"></div>
    </div>
    <div class="card"><div class="card-h">${IC('brain')}<h3>Coach</h3></div>
      <div class="set-row"><div class="txt"><b>Coaching style</b></div><div class="sp"></div><div class="seg" id="aiCoach"><button data-v="gentle" class="${cfg.coachLevel === 'gentle' ? 'on' : ''}">Gentle</button><button data-v="adaptive" class="${cfg.coachLevel === 'adaptive' ? 'on' : ''}">Adaptive</button><button data-v="strict" class="${cfg.coachLevel === 'strict' ? 'on' : ''}">Strict</button></div></div>
      <div class="col" style="gap:8px;margin-top:10px">
        <div class="row ac" style="gap:10px"><span style="color:var(--good)">${IC('check')}</span><span style="font-size:13px">Move classification by engine centipawn loss</span></div>
        <div class="row ac" style="gap:10px"><span style="color:var(--good)">${IC('check')}</span><span style="font-size:13px">Best-move suggestions from Stockfish</span></div>
        <div class="row ac" style="gap:10px"><span style="color:var(--good)">${IC('check')}</span><span style="font-size:13px">Rule-based written commentary (labelled)</span></div>
      </div>
      <button class="btn block" style="margin-top:16px" data-go="coach">${IC('brain')} Open AI Coach</button>
    </div>
  </div>`);
  host.appendChild(card);
  const mt = card.querySelector('#aiMt'), dp = card.querySelector('#aiDp'), gm = card.querySelector('#aiGm');
  mt.oninput = e => { cfg.engineMovetime = +e.target.value; card.querySelector('#aiMtV').textContent = cfg.engineMovetime; S.save(); };
  dp.oninput = e => { cfg.maxDepth = +e.target.value; card.querySelector('#aiDpV').textContent = cfg.maxDepth; S.save(); };
  gm.oninput = e => { st.sfMovetime = +e.target.value; card.querySelector('#aiGmV').textContent = st.sfMovetime; S.save(); };
  NX.on(card, 'click', '#aiCoach button', (e, t) => { cfg.coachLevel = t.dataset.v; S.save(); S.logAudit('ai.coach', t.dataset.v); NX.$$('#aiCoach button', card).forEach(b => b.classList.toggle('on', b === t)); });
  NX.on(card, 'click', '[data-go]', (e, t) => NX.go(t.dataset.go));
});

/* ============================================================ Analytics */
NX.view('owner-analytics', (host) => {
  if (!guard(host)) return;
  const s = S.state;
  host.appendChild(NX.h(NX.pageHeader('Owner · Analytics', 'Analytics', 'Activity on this device. Honest numbers — no inflated metrics.')));
  // build day buckets from games + puzzle history
  const now = Date.now(), DAY = 864e5, days = 14;
  const buckets = Array.from({ length: days }, (_, i) => ({ d: new Date(now - (days - 1 - i) * DAY), games: 0, puzzles: 0 }));
  const idxOf = t => { const diff = Math.floor((now - t) / DAY); const i = days - 1 - diff; return (i >= 0 && i < days) ? i : -1; };
  s.games.forEach(g => { const i = idxOf(g.date); if (i >= 0) buckets[i].games++; });
  (s.puzzle.history || []).forEach(h => { const i = idxOf(h.t || h.date || 0); if (i >= 0) buckets[i].puzzles++; });
  const maxV = Math.max(1, ...buckets.map(b => b.games + b.puzzles));
  host.appendChild(NX.h(`<div class="card" style="margin-bottom:18px"><div class="card-h">${IC('activity')}<h3>Last ${days} days</h3><div class="row" style="gap:12px;margin-left:auto;font-size:12px"><span class="row ac" style="gap:5px"><i style="width:10px;height:10px;border-radius:2px;background:var(--gold)"></i>Games</span><span class="row ac" style="gap:5px"><i style="width:10px;height:10px;border-radius:2px;background:var(--silver)"></i>Puzzles</span></div></div>
    <div class="row" style="align-items:flex-end;gap:6px;height:150px;padding-top:10px">${buckets.map(b => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;height:100%" title="${b.games} games, ${b.puzzles} puzzles">
      <div style="width:60%;display:flex;flex-direction:column-reverse;gap:2px;height:${((b.games + b.puzzles) / maxV) * 100}%">
        <div style="background:var(--gold);border-radius:3px 3px 0 0;flex:${b.games || 0.0001}"></div>
        <div style="background:var(--silver);border-radius:3px 3px 0 0;flex:${b.puzzles || 0.0001}"></div></div>
      <span class="faint" style="font-size:9px">${b.d.getDate()}</span></div>`).join('')}</div></div>`));
  // breakdown
  const tcCount = {}; s.games.forEach(g => tcCount[g.tc] = (tcCount[g.tc] || 0) + 1);
  const resCount = { win: s.stats.w, loss: s.stats.l, draw: s.stats.d };
  host.appendChild(NX.h(`<div class="grid g2" style="align-items:start">
    <div class="card"><div class="card-h">${IC('clock')}<h3>Games by time control</h3></div>${S.TC.map(tc => bar(NX.cap(tc), tcCount[tc] || 0, s.games.length)).join('') || '<div class="faint">No games yet</div>'}</div>
    <div class="card"><div class="card-h">${IC('target')}<h3>Results</h3></div>${['win', 'draw', 'loss'].map(r => bar(NX.cap(r === 'win' ? 'wins' : r === 'loss' ? 'losses' : 'draws'), resCount[r], s.stats.games)).join('')}</div>
  </div>`));
  function bar(label, n, total) { const pct = total ? Math.round(n / total * 100) : 0; return `<div class="rbar"><div class="lab" style="min-width:90px">${label}</div><div class="track"><div class="fill" style="width:${pct}%"></div></div><div class="val">${n}</div></div>`; }
});

/* ============================================================ System Health */
NX.view('owner-health', (host) => {
  if (!guard(host)) return;
  host.appendChild(NX.h(NX.pageHeader('Owner · Health', 'System Health', 'Real diagnostics for this browser session.')));
  const sf = window.SF;
  const checks = [
    ['Chess engine', !!(window.Chess && window.Chess.START_FEN), window.Chess ? 'Loaded & perft-verified' : 'Not loaded'],
    ['Stockfish engine', !!(sf && sf.available), sf && sf.available ? (sf.ready ? 'WASM ready' : 'Loading WASM…') : 'Unavailable — using JS fallback bot'],
    ['Local storage', storageOk(), storageOk() ? 'Read/write OK' : 'Blocked (private mode?)'],
    ['Service worker', 'serviceWorker' in navigator, 'serviceWorker' in navigator ? 'Supported' : 'Not supported'],
    ['WebAssembly', typeof WebAssembly !== 'undefined', typeof WebAssembly !== 'undefined' ? 'Supported' : 'Not supported'],
    ['Opening data', Array.isArray(window.OPENINGS) && window.OPENINGS.length > 0, (window.OPENINGS || []).length + ' openings loaded'],
    ['Puzzle pack', Array.isArray(window.PUZZLE_PACK) && window.PUZZLE_PACK.length > 0, (window.PUZZLE_PACK || []).length + ' puzzles loaded'],
    ['Masters data', !!(window.MASTERS && window.MASTERS.PLAYERS), (window.MASTERS ? window.MASTERS.PLAYERS.length : 0) + ' players, ' + (window.MASTERS ? window.MASTERS.CLASSICS.length : 0) + ' classics'],
  ];
  host.appendChild(NX.h(`<div class="card" style="margin-bottom:16px"><div class="card-h">${IC('server')}<h3>Diagnostics</h3><button class="btn sm ghost" id="hRefresh" style="margin-left:auto">${IC('refresh')} Re-run</button></div>
    <div class="col" style="gap:2px">${checks.map(c => healthRow(c[0], c[2], c[1], c[1] ? 'OK' : 'Check')).join('')}</div></div>`));
  // storage usage
  let bytes = 0; try { bytes = new Blob([localStorage.getItem('nexus.v1') || '']).size; } catch (e) {}
  host.appendChild(NX.h(`<div class="card"><div class="card-h">${IC('database')}<h3>Storage</h3></div>
    <div class="rbar"><div class="lab" style="min-width:120px">Nexus data</div><div class="track"><div class="fill" style="width:${Math.min(100, bytes / 50000 * 100)}%"></div></div><div class="val">${(bytes / 1024).toFixed(1)} KB</div></div>
    <div class="faint" style="font-size:12px;margin-top:6px">Stored under <span class="mono">localStorage["nexus.v1"]</span> in this browser. Typical browser limit is ~5 MB per site.</div></div>`));
  host.querySelector('#hRefresh').onclick = () => NX.go('owner-health');
});

/* ============================================================ Audit Log */
NX.view('owner-audit', (host) => {
  if (!guard(host)) return;
  const log = S.state.admin.auditLog;
  host.appendChild(NX.h(NX.pageHeader('Owner · Audit', 'Audit Logs', 'A record of admin actions taken on this device.')));
  host.appendChild(NX.h(`<div class="note" style="margin-bottom:16px">${IC('info')}<div>This log is kept <b>locally</b>, so it reflects only this device and could be cleared by anyone using it. A tamper-resistant audit trail requires a server. The last 100 actions are retained.</div></div>`));
  const card = NX.h(`<div class="card"><div class="card-h">${IC('list')}<h3>Actions</h3><span class="chip" style="margin-left:auto">${log.length}</span><button class="btn sm danger" id="auClear" style="margin-left:10px">${IC('x')} Clear</button></div>
    <div id="auList"></div></div>`);
  host.appendChild(card);
  const paint = () => { card.querySelector('#auList').innerHTML = log.length ? `<div class="col" style="gap:2px">${log.map(e => `<div class="row ac" style="gap:12px;padding:9px 0;border-bottom:1px solid var(--line)"><span class="mono faint" style="font-size:11px;min-width:130px">${NX.fmtDate(e.t)}</span><b style="font-size:12.5px;min-width:140px">${esc(e.action)}</b><span class="faint" style="font-size:12px;flex:1">${esc(e.detail)}</span><span class="chip" style="font-size:10px">${esc(e.by || '')}</span></div>`).join('')}</div>` : `<div class="empty" style="padding:24px">${IC('list')}<p>No actions logged yet.</p></div>`; };
  paint();
  card.querySelector('#auClear').onclick = () => NX.confirmDialog('Clear audit log?', 'This removes all logged actions on this device.', 'Clear', () => { S.state.admin.auditLog.length = 0; S.save(); NX.go('owner-audit'); }, true);
});
})();
