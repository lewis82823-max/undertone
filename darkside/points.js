/* The Dark Side: points, ranks, badges and streaks.
   Points are earned for real investigative work, with daily caps and once-per-target rules so they can't be farmed.
   Everything is stored with the visitor's own data (their profile, or guest memory if allowed). No server, no leaderboard. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc, store = DS.store;
  const cfg = window.DS_CONFIG || { features: {} };
  if (cfg.features.points === false) { const c = $('#rankBtn'); if (c) c.remove(); DS.award = () => {}; return; }

  /* action: [xp, label, daily cap of awards, unique per target?] */
  const ACTIONS = {
    daily: [5, 'Daily check-in', 1, false],
    investigate: [10, 'Investigation', 25, true],
    pivot: [1, 'Opened a lead', 60, true],
    open_tool: [2, 'Opened a tool', 40, true],
    fav: [2, 'Saved a favourite', 15, true],
    viral_check: [10, 'Viral post checked', 15, true],
    trend: [5, 'Trend tracked', 15, true],
    dork: [5, 'Dork search', 15, true],
    decode: [3, 'Decoded something', 15, true],
    ioc: [5, 'Indicators extracted', 15, true],
    exif: [10, 'Photo metadata read', 15, true],
    time: [3, 'Timestamp decoded', 15, true],
    pwned: [5, 'Password checked', 10, true],
    perm: [5, 'Permutations generated', 15, true],
    coords: [3, 'Coordinates converted', 15, true],
    bulk: [10, 'Bulk investigation', 10, true],
    typo: [8, 'Lookalike domains checked', 10, true],
    ela: [10, 'Error level analysis', 10, true],
    frames: [10, 'Video frames extracted', 10, true],
    docmeta: [10, 'Document metadata read', 10, true],
    sun: [5, 'Sun position calculated', 10, true],
    headers: [10, 'Email headers analysed', 10, true],
    phone: [5, 'Phone number analysed', 10, true],
    board_link: [3, 'Linked two items', 20, true],
    link: [5, 'Link inspected', 15, true],
    qr: [8, 'QR code decoded', 10, true],
    hashfile: [8, 'File fingerprinted', 15, true],
    clean: [5, 'Photo cleaned', 10, true],
    diff: [5, 'Texts compared', 10, true],
    nearby: [8, 'Nearby places found', 10, true],
    vin: [8, 'VIN decoded', 10, true],
    iban: [5, 'IBAN checked', 10, true],
    names: [5, 'Name variants generated', 10, true],
    timeline: [3, 'Timeline event added', 30, true],
    report: [15, 'Case report printed', 3, false],
    case: [5, 'Case note added', 30, true],
    case_export: [10, 'Case exported', 5, false],
    mytool: [15, 'Tool added to My Tools', 10, true],
    suggest: [25, 'Tool suggested to the site', 5, true],
    badge: [0, 'Badge', 99, true]
  };
  const RANKS = [
    [0, 'Initiate'], [50, 'Scout'], [150, 'Recon'], [350, 'Operative'], [700, 'Analyst'], [1200, 'Investigator'],
    [2000, 'Hunter'], [3200, 'Specialist'], [5000, 'Ghost'], [8000, 'Phantom'], [12000, 'Legend']
  ];
  const BADGES = [
    ['first_blood', 'FL', 'First Lead', 'Run your first investigation', (s) => s.c.investigate >= 1, 15],
    ['pivot_master', 'PM', 'Pivot Master', 'Run 25 investigations', (s) => s.c.investigate >= 25, 75],
    ['polymath', 'PG', 'Polymath', 'Investigate 6 different kinds of target', (s) => (s.types || []).length >= 6, 60],
    ['myth_buster', 'MB', 'Myth Buster', 'Check 5 viral posts or claims', (s) => s.c.viral_check >= 5, 50],
    ['trendsetter', 'TW', 'Trend Watcher', 'Track 5 trends', (s) => s.c.trend >= 5, 30],
    ['geolocator', 'GL', 'Geolocator', 'Find GPS coordinates hidden in a photo', (s) => s.flags.gps, 50],
    ['code_breaker', 'CB', 'Code Breaker', 'Decode a hidden message', (s) => s.c.decode >= 1, 20],
    ['ioc_hunter', 'IO', 'IOC Hunter', 'Extract indicators from a report', (s) => s.c.ioc >= 1, 20],
    ['dorker', 'DK', 'Dorker', 'Run 10 Google dork searches', (s) => s.c.dork >= 10, 40],
    ['collector', 'CL', 'Collector', 'Save 10 favourites', (s) => s.c.fav >= 10, 30],
    ['explorer', 'EX', 'Explorer', 'Open tools from 10 different categories', (s) => (s.cats || []).length >= 10, 50],
    ['toolsmith', 'TS', 'Toolsmith', 'Add a tool to My Tools', (s) => s.c.mytool >= 1, 25],
    ['contributor', 'CT', 'Contributor', 'Suggest a tool to the site', (s) => s.c.suggest >= 1, 50],
    ['case_closed', 'CC', 'Case Closed', 'Export a case file', (s) => s.c.case_export >= 1, 30],
    ['streak3', '3D', 'On Fire', 'Visit 3 days in a row', (s) => s.streak.best >= 3, 30],
    ['streak7', '7D', 'Dedicated', 'Visit 7 days in a row', (s) => s.streak.best >= 7, 100],
    ['forensic', 'FX', 'Forensic Eye', 'Use error level analysis, frames or document metadata', (s) => (s.c.ela || 0) + (s.c.frames || 0) + (s.c.docmeta || 0) >= 1, 40],
    ['phish_hunter', 'PH', 'Phish Hunter', 'Analyse email headers or lookalike domains', (s) => (s.c.headers || 0) + (s.c.typo || 0) >= 1, 40],
    ['analyst_bulk', 'BK', 'Batch Analyst', 'Run a bulk investigation', (s) => (s.c.bulk || 0) >= 1, 30],
    ['reporter', 'RP', 'Reporter', 'Print a case report', (s) => (s.c.report || 0) >= 1, 30],
    ['night_owl', 'NO', 'Night Owl', 'Investigate between midnight and 4am', (s) => s.flags.night, 20]
  ];

  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fresh = () => ({ xp: 0, c: {}, day: today(), dayCount: {}, seen: [], badges: {}, types: [], cats: [], flags: {}, streak: { last: '', count: 0, best: 0 }, history: [] });
  let S = Object.assign(fresh(), store.get('points', {}));
  const save = () => store.set('points', S);

  const rankOf = (xp) => { let i = 0; while (i < RANKS.length - 1 && xp >= RANKS[i + 1][0]) i++; return i; };
  function progress() {
    const i = rankOf(S.xp), cur = RANKS[i][0], next = RANKS[i + 1] ? RANKS[i + 1][0] : null;
    return { i, level: i + 1, name: RANKS[i][1], pct: next ? (S.xp - cur) / (next - cur) : 1, toNext: next ? next - S.xp : 0, nextName: RANKS[i + 1] ? RANKS[i + 1][1] : null };
  }

  /* ---------- awarding ---------- */
  const floatQ = [];
  function award(action, target, meta) {
    const def = ACTIONS[action];
    if (!def) return 0;
    if (S.day !== today()) { S.day = today(); S.dayCount = {}; }
    const [xp, label, cap, unique] = def;
    if ((S.dayCount[action] || 0) >= cap) { count(action, meta); save(); return 0; }
    if (unique && target != null) {
      const key = action + ':' + String(target).slice(0, 200).toLowerCase();
      if (S.seen.includes(key)) { count(action, meta); save(); return 0; }
      S.seen.push(key); if (S.seen.length > 800) S.seen.splice(0, S.seen.length - 800);
    }
    S.dayCount[action] = (S.dayCount[action] || 0) + 1;
    count(action, meta);
    const before = rankOf(S.xp);
    S.xp += xp;
    if (xp) { S.history.unshift([Date.now(), action, xp]); S.history.length = Math.min(S.history.length, 40); floatXp(xp, label); }
    checkBadges();
    const after = rankOf(S.xp);
    save(); paint();
    if (after > before) levelUp(after);
    return xp;
  }
  function count(action, meta) {
    S.c[action] = (S.c[action] || 0) + 1;
    if (meta && meta.type && !S.types.includes(meta.type)) S.types.push(meta.type);
    if (meta && meta.cat && !S.cats.includes(meta.cat)) S.cats.push(meta.cat);
    if (meta && meta.gps) S.flags.gps = true;
    if (action === 'investigate') { const h = new Date().getHours(); if (h < 4) S.flags.night = true; }
  }
  function checkBadges() {
    for (const [id, icon, name, , test, bonus] of BADGES) {
      if (S.badges[id]) continue;
      let ok = false; try { ok = !!test(S); } catch (e) { ok = false; }
      if (ok) {
        S.badges[id] = Date.now();
        S.xp += bonus;
        S.history.unshift([Date.now(), 'badge:' + id, bonus]);
        setTimeout(() => DS.toast(`Badge unlocked: ${name} (+${bonus} XP)`), 700);
      }
    }
  }
  function streak() {
    const t = today();
    if (S.streak.last === t) return;
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yest = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    S.streak.count = S.streak.last === yest ? S.streak.count + 1 : 1;
    S.streak.last = t;
    S.streak.best = Math.max(S.streak.best, S.streak.count);
    award('daily', null);
    if (S.streak.count > 1) { const bonus = Math.min(20, S.streak.count * 2); S.xp += bonus; S.history.unshift([Date.now(), 'streak', bonus]); save(); paint(); setTimeout(() => DS.toast(`${S.streak.count}-day streak: +${bonus} XP`), 1200); }
  }

  /* ---------- UI ---------- */
  const btn = $('#rankBtn');
  function paint() {
    const p = progress();
    btn.innerHTML = `<span class="ring" style="--p:${Math.round(p.pct * 100)}"><b>${p.level}</b></span><span class="rank-name">${esc(p.name)}</span><span class="rank-xp">${S.xp.toLocaleString()} XP</span>`;
    btn.title = `Level ${p.level} · ${p.name} · ${S.xp} XP. Open your rank and badges.`;
  }
  let floatT = 0;
  function floatXp(xp, label) {
    floatQ.push([xp, label]);
    if (floatT) return;
    const next = () => {
      const item = floatQ.shift();
      if (!item) { floatT = 0; return; }
      const el = document.createElement('div');
      el.className = 'xp-float'; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `<b>+${item[0]} XP</b><span>${esc(item[1])}</span>`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1900);
      floatT = setTimeout(next, 650);
    };
    next();
  }
  function levelUp(i) {
    const el = document.createElement('div');
    el.className = 'levelup'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>Rank up</span><b>Level ${i + 1} · ${esc(RANKS[i][1])}</b>`;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
  }

  const dlg = $('#rankDlg');
  function renderDlg() {
    const p = progress();
    const got = BADGES.filter((b) => S.badges[b[0]]).length;
    const earn = Object.entries(ACTIONS).filter(([k, d]) => d[0] && k !== 'badge');
    dlg.innerHTML = `<div class="dlg-head"><h2>Your rank</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
      <div class="dlg-body stack">
        <div class="rank-hero">
          <span class="ring big" style="--p:${Math.round(p.pct * 100)}"><b>${p.level}</b></span>
          <div><b class="rank-title">${esc(p.name)}</b><span>${S.xp.toLocaleString()} XP${p.nextName ? ` · ${p.toNext.toLocaleString()} to ${esc(p.nextName)}` : ' · Max rank'}</span>
          <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.pct * 100)}" aria-label="Progress to next rank"><i style="width:${Math.round(p.pct * 100)}%"></i></div></div>
        </div>
        <div class="rank-stats"><div><b>${S.streak.count}</b><span>day streak</span></div><div><b>${S.streak.best}</b><span>best streak</span></div><div><b>${S.c.investigate || 0}</b><span>investigations</span></div><div><b>${got}/${BADGES.length}</b><span>badges</span></div></div>
        <h3 class="sub0">Badges</h3>
        <ul class="badges">${BADGES.map(([id, icon, name, how]) => `<li class="${S.badges[id] ? 'got' : ''}" title="${esc(how)}"><span aria-hidden="true">${esc(icon)}</span><b>${esc(name)}</b><small>${esc(how)}</small></li>`).join('')}</ul>
        <details><summary>How to earn XP</summary><ul class="earn">${earn.map(([, [xp, label, cap]]) => `<li><span>${esc(label)}</span><b>+${xp}</b><small>up to ${cap}× a day</small></li>`).join('')}<li><span>Daily streak bonus</span><b>+2/day</b><small>up to +20</small></li></ul>
        <p class="muted small">Repeating the same target doesn’t earn twice, and each action has a daily cap. Points are saved with your own data on this device${window.DS_AUTH && window.DS_AUTH.current() ? ' in your encrypted profile' : ''}. There’s no server, so there’s no public leaderboard.</p></details>
        <div class="btn-row"><button class="btn go" id="rankCard">Download rank card</button><button class="btn danger" id="rankReset">Reset my points</button></div>
      </div>`;
  }
  btn.onclick = () => { renderDlg(); dlg.showModal(); };
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    if (e.target.closest('#rankReset') && confirm('Reset all your points, badges and streaks? This can’t be undone.')) { S = fresh(); S.streak.last = today(); S.streak.count = S.streak.best = 1; save(); paint(); renderDlg(); }
    if (e.target.closest('#rankCard')) card();
  });

  function card() {
    const p = progress(), c = document.createElement('canvas');
    c.width = 1200; c.height = 630;
    const x = c.getContext('2d');
    const cs = getComputedStyle(document.documentElement);
    const A = `rgb(${cs.getPropertyValue('--acc-rgb').trim()})`, B = `rgb(${cs.getPropertyValue('--acc2-rgb').trim()})`;
    x.fillStyle = '#02060a'; x.fillRect(0, 0, 1200, 630);
    const g = x.createRadialGradient(1000, 0, 0, 1000, 0, 700); g.addColorStop(0, A.replace('rgb', 'rgba').replace(')', ',.25)')); g.addColorStop(1, 'transparent');
    x.strokeStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 1200; i += 48) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 630); x.stroke(); }
    for (let i = 0; i < 630; i += 48) { x.beginPath(); x.moveTo(0, i); x.lineTo(1200, i); x.stroke(); }
    const lg = x.createLinearGradient(0, 0, 1200, 0); lg.addColorStop(0, A); lg.addColorStop(1, B);
    x.fillStyle = A; x.font = '700 34px "IBM Plex Sans Condensed", sans-serif'; x.fillText((cfg.site && cfg.site.name) || 'The Dark Side', 80, 100);
    x.fillStyle = '#fff'; x.font = '700 96px "IBM Plex Sans Condensed", sans-serif'; x.fillText(p.name, 80, 290);
    x.fillStyle = 'rgba(232,255,243,.7)'; x.font = '500 30px "IBM Plex Mono", monospace'; x.fillText(`Level ${p.level} · ${S.xp.toLocaleString()} XP · ${Object.keys(S.badges).length} badges · best streak ${S.streak.best}`, 80, 350);
    x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(80, 400, 1040, 18);
    x.fillStyle = A; x.fillRect(80, 400, 1040 * p.pct, 18);
    let bx = 80;
    x.font = '600 22px "IBM Plex Mono", monospace'; x.textAlign = 'center';
    BADGES.filter((b) => S.badges[b[0]]).slice(0, 14).forEach((b) => { x.strokeStyle = A; x.lineWidth = 2; x.strokeRect(bx, 470, 60, 60); x.fillStyle = A; x.fillText(b[1], bx + 30, 508); bx += 74; });
    x.textAlign = 'left';
    x.fillStyle = 'rgba(232,255,243,.45)'; x.font = '500 22px "IBM Plex Mono", monospace'; x.fillText('OSINT rank card', 80, 590);
    c.toBlob((blob) => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dark-side-rank.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  /* ---------- hooks into the rest of the site ---------- */
  DS.award = award;
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[target="_blank"]');
    if (!a) return;
    if (a.closest('#treeView, #listView, #favList')) {
      const n = DS.findTool(a.getAttribute('href'));
      let top = n; while (top && top.parent && top.parent.depth > 0) top = top.parent;
      award('open_tool', a.href, { cat: top && top.depth === 1 ? top.name : null });
    } else if (a.closest('#invOut .grp, #vOut .grp, .board')) award('pivot', a.href);
  }, true);

  paint();
  streak();
})();
