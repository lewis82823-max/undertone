/* NEXUS — Grandmaster Knowledge Centre + replayable classic games. */
(function () {
'use strict';
const NX = window.NX, IC = window.IC;
const { PLAYERS, CLASSICS } = window.MASTERS;

let mtab = 'players';
NX.view('masters', (host) => {
  host.appendChild(NX.h(NX.pageHeader('Grandmaster Academy', 'Knowledge Centre', 'Study the legends — their style, openings and lessons — then replay the most famous games in history, move by move.')));
  host.appendChild(NX.h(`<div><div class="seg gold" id="mTab" style="margin-bottom:18px">
    <button data-t="players" class="${mtab === 'players' ? 'on' : ''}">${IC('academy')} Legends</button>
    <button data-t="classics" class="${mtab === 'classics' ? 'on' : ''}">${IC('history')} Timeless Classics</button>
  </div><div id="mBody"></div></div>`));
  NX.on(host, 'click', '#mTab button', (e, t) => { mtab = t.dataset.t; paint(host); });
  paint(host);
});
function paint(host) {
  let body = host.querySelector('#mBody'); const fresh = body.cloneNode(false); body.replaceWith(fresh); body = fresh;
  if (mtab === 'players') {
    body.appendChild(NX.h(`<div class="grid g2">${PLAYERS.map(p => `<div class="gcard master-card" data-id="${p.id}">
      <div class="por" style="background:linear-gradient(145deg,${p.color},${NX.shade(p.color, -45)})">${p.country}</div>
      <div style="flex:1"><div class="row ac jb"><b style="font-size:16px">${NX.esc(p.name)}</b><span class="tag eco">${NX.esc(p.years)}</span></div>
      <div class="faint" style="font-size:12px;margin:3px 0 7px">${NX.esc(p.tagline)}</div>
      <p style="font-size:12.5px;color:var(--muted)">${NX.esc(p.style.slice(0, 96))}…</p></div></div>`).join('')}</div>`));
    NX.on(body, 'click', '.master-card', (e, t) => NX.go('master:' + t.dataset.id));
  } else {
    body.appendChild(NX.h(`<div><div class="note" style="margin-bottom:16px">${IC('info')}<div>Every game here is reproduced from the public historical record and <b>verified move-by-move by the engine</b> before shipping. Games we can’t verify exactly are referenced by name on a player’s page rather than shown with invented moves.</div></div>
      <div class="grid g2" id="clGrid">${CLASSICS.map(c => `<div class="gcard" data-id="${c.id}"><div class="tag-row"><span class="tag gold">${NX.esc(c.result)}</span><span class="tag eco">${c.moves.length} ply</span></div>
      <h3>${NX.esc(c.title)}</h3><p style="font-size:12.5px;color:var(--muted)">${NX.esc(c.white)} vs ${NX.esc(c.black)} · ${NX.esc(c.event)}</p>
      <div class="foot">${IC('play')} Replay move by move</div></div>`).join('')}</div></div>`));
    NX.on(body, 'click', '.gcard', (e, t) => NX.go('classic:' + t.dataset.id));
  }
}

/* ---------- player detail ---------- */
NX.view('master', (host, id) => {
  const p = window.masterById(id);
  if (!p) { host.innerHTML = `<div class="empty">${IC('academy')}<p>Player not found.</p></div>`; return; }
  host.appendChild(NX.h(`<div class="row ac" style="margin-bottom:12px"><button class="btn sm ghost" id="mBack">${IC('back')} Academy</button></div>`));
  host.querySelector('#mBack').onclick = () => NX.go('masters');
  host.appendChild(NX.h(`<div class="card pad-lg fade" style="margin-bottom:16px"><div class="row ac" style="gap:18px;flex-wrap:wrap">
    <div class="por" style="width:80px;height:80px;border-radius:20px;font-size:34px;background:linear-gradient(145deg,${p.color},${NX.shade(p.color, -45)})">${p.country}</div>
    <div style="flex:1;min-width:200px"><h1 class="serif" style="font-size:28px">${NX.esc(p.name)}</h1>
    <div class="faint" style="margin:4px 0 2px">${NX.esc(p.years)}</div><div class="gold" style="font-weight:600;font-size:13.5px">${NX.esc(p.tagline)}</div></div></div></div>`));

  const grid = NX.h(`<div class="grid g2" style="align-items:start"></div>`);
  grid.appendChild(NX.h(`<div class="col" style="gap:14px">
    <div class="card"><div class="card-h">${IC('user')}<h3>Biography</h3></div><p class="muted" style="font-size:13.5px;line-height:1.55">${NX.esc(p.bio)}</p></div>
    <div class="card"><div class="card-h">${IC('sparkle')}<h3>Playing style</h3></div><p class="muted" style="font-size:13.5px;line-height:1.55">${NX.esc(p.style)}</p></div>
    ${p.quote ? `<div class="card" style="border-color:rgba(217,178,95,.28)"><div class="card-h">${IC('mega')}<h3>Attributed quote</h3></div>
      <p class="serif" style="font-size:17px;line-height:1.5">“${NX.esc(p.quote.text)}”</p><div class="faint" style="font-size:11.5px;margin-top:8px">${NX.esc(p.quote.note)}</div></div>` : ''}
  </div>`));
  grid.appendChild(NX.h(`<div class="col" style="gap:14px">
    <div class="card"><div class="card-h">${IC('compass')}<h3>Opening preferences</h3></div><ul style="list-style:none;display:flex;flex-direction:column;gap:8px">${p.openings.map(o => `<li class="row" style="gap:8px;font-size:13px;color:var(--muted)">${IC('chev', 'gold')}${NX.esc(o)}</li>`).join('')}</ul></div>
    <div class="card"><div class="card-h">${IC('bulb')}<h3>Lessons to steal</h3></div><ul style="list-style:none;display:flex;flex-direction:column;gap:8px">${p.lessons.map(l => `<li class="row" style="gap:8px;font-size:13px;color:var(--muted)">${IC('check', 'gold')}${NX.esc(l)}</li>`).join('')}</ul></div>
    <div class="card"><div class="card-h">${IC('trophy')}<h3>Famous games & feats</h3></div><ul style="list-style:none;display:flex;flex-direction:column;gap:8px">${p.famous.map(f => `<li class="row" style="gap:8px;font-size:13px;color:var(--muted)">${IC('star', 'gold')}${NX.esc(f)}</li>`).join('')}</ul></div>
  </div>`));
  host.appendChild(grid);

  const games = (p.games || []).map(window.classicById).filter(Boolean);
  if (games.length) {
    const sec = NX.h(`<div class="card" style="margin-top:16px"><div class="card-h">${IC('play')}<h3>Replay a verified classic</h3></div><div class="grid g2" id="pGames">${games.map(g => `<div class="gcard" data-id="${g.id}"><h3 style="font-size:15px">${NX.esc(g.title)}</h3><p style="font-size:12px;color:var(--muted)">${NX.esc(g.event)} · ${NX.esc(g.result)}</p><div class="foot">${IC('play')} Replay</div></div>`).join('')}</div></div>`);
    host.appendChild(sec);
    NX.on(sec, 'click', '.gcard', (e, t) => NX.go('classic:' + t.dataset.id));
  }
});

/* ---------- classic game replay ---------- */
NX.view('classic', (host, id) => {
  const g = window.classicById(id);
  if (!g) { host.innerHTML = `<div class="empty">${IC('history')}<p>Game not found.</p></div>`; return; }
  host.appendChild(NX.h(`<div class="row ac" style="margin-bottom:12px"><button class="btn sm ghost" id="cBack">${IC('back')} Classics</button></div>`));
  host.querySelector('#cBack').onclick = () => NX.go('masters');
  host.appendChild(NX.h(`<div class="ph"><div class="row ac wrap" style="gap:8px"><span class="tag gold">${NX.esc(g.result)}</span><span class="tag eco">${g.moves.length} ply</span></div>
    <h1 style="margin-top:8px">${NX.esc(g.title)}</h1><p>${NX.esc(g.white)} vs ${NX.esc(g.black)} · ${NX.esc(g.event)}</p></div>`));
  const layout = NX.h(`<div class="grid" style="grid-template-columns:minmax(0,440px) 1fr;gap:22px;align-items:start">
    <div class="card" id="cBoard"></div>
    <div class="card"><div class="card-h">${IC('bulb')}<h3>About this game</h3></div><p class="muted" style="font-size:14px;line-height:1.6">${NX.esc(g.note)}</p>
      <div class="note" style="margin-top:16px">${IC('info')}<div>Use the controls under the board, or click any move, to step through. Every move is confirmed legal by the engine.</div></div></div>
  </div>`);
  host.appendChild(layout);
  const lb = NX.lineBoard(g.moves, false);
  layout.querySelector('#cBoard').appendChild(lb.el);
});
})();
