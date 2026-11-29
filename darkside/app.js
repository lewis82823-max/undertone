/* The Dark Side: collapsible OSINT resource tree (SVG) with a list view, search and favourites. */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // boot.js provides the real store (cookie consent + encrypted profiles); this is a fallback
  const store = window.DS_STORE || {
    get(k, d) { try { const v = localStorage.getItem('darkside.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('darkside.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };

  /* ---------- model (rebuildable, so visitors' own tools appear instantly) ---------- */
  const MINE = '★ My Tools';
  let uid = 0, all = [], root, byPath, byId, branches, leafUrls;
  function build(arr, parent) {
    const n = { id: uid++, name: arr[0], parent, depth: parent ? parent.depth + 1 : 0 };
    n.path = parent ? parent.path + '/' + n.name : n.name;
    n.mine = !!(parent && (parent.mine || (parent.depth === 0 && n.name === MINE))) || (n.depth === 1 && n.name === MINE);
    if (Array.isArray(arr[1])) {
      n.children = arr[1].map((c) => build(c, n));
      n.leaves = n.children.reduce((s, c) => s + (c.children ? c.leaves : 1), 0);
    } else {
      n.url = arr[1];
      n.flags = arr[2] || '';
      n.desc = arr[3] || '';
      try { n.host = new URL(n.url).hostname.replace(/^www\./, ''); } catch (e) { n.host = ''; }
    }
    n.hay = (n.name + ' ' + (n.url || '') + ' ' + (n.desc || '')).toLowerCase();
    all.push(n);
    return n;
  }
  function treeData() {
    const base = window.DARKSIDE_DATA;
    const cfg = window.DS_CONFIG;
    const mine = (cfg && cfg.features && cfg.features.mytools === false) ? [] : store.get('mytools', []);
    if (!Array.isArray(mine) || !mine.length) return base;
    return [base[0], [[MINE, mine.map((t) => [t.name, t.url, t.flags || '', t.desc || ''])]].concat(base[1])];
  }
  function model() {
    uid = 0; all = [];
    root = build(treeData(), null);
    byPath = new Map(all.map((n) => [n.path, n]));
    byId = []; all.forEach((n) => { byId[n.id] = n; });
    branches = all.filter((n) => n.children);
    leafUrls = new Set(all.filter((n) => n.url).map((n) => n.url));
    $('#stats').textContent = `${leafUrls.size} resources · ${root.children.length} categories`;
  }
  model();

  /* ---------- state ---------- */
  const expanded = new Set(store.get('open', [root.path]).filter((p) => byPath.has(p)));
  expanded.add(root.path);
  const favs = new Set(store.get('favs', []).filter((u) => leafUrls.has(u)));
  const dv = (window.DS_CONFIG && window.DS_CONFIG.appearance.defaultView) || 'auto';
  let view = store.get('view', null) || (dv === 'tree' || dv === 'list' ? dv : (window.innerWidth < 700 ? 'list' : 'tree'));
  let query = '';
  let keep = null;     // Set of nodes kept by the current search
  let hits = null;     // Set of nodes that match directly

  const saveOpen = () => store.set('open', [...expanded]);
  const saveFavs = () => { store.set('favs', [...favs]); $('#favCount').textContent = favs.size; };

  function applySearch() {
    const q = query.trim().toLowerCase();
    if (!q) { keep = hits = null; return; }
    keep = new Set(); hits = new Set();
    (function mark(n, inherited) {
      const m = n.hay.includes(q);
      if (m) hits.add(n);
      let kept = inherited || m;
      if (n.children) for (const c of n.children) if (mark(c, inherited || m)) kept = true;
      if (kept) keep.add(n);
      return kept;
    })(root, false);
    if (keep.size === 1 && !hits.has(root)) keep.clear();
  }
  const isOpen = (n) => !!n.children && (keep ? true : expanded.has(n.path));
  const kids = (n) => !n.children ? [] : keep ? n.children.filter((c) => keep.has(c)) : (expanded.has(n.path) ? n.children : []);

  /* ---------- text measuring ---------- */
  const ctx = document.createElement('canvas').getContext('2d');
  const wCache = new Map();
  function textW(s, font) {
    const key = font + '|' + s;
    let w = wCache.get(key);
    if (w == null) { ctx.font = font; w = ctx.measureText(s).width; wCache.set(key, w); }
    return w;
  }
  // label fonts follow the CSS variables, so the visitor's font choice is measured correctly
  let F_NODE, F_ROOT, F_FLAG;
  function setFonts() {
    const cs = getComputedStyle(document.documentElement);
    const sans = cs.getPropertyValue('--sans').trim() || 'Inter, system-ui, sans-serif';
    const head = cs.getPropertyValue('--head').trim() || sans;
    F_NODE = `500 13px ${sans}`; F_ROOT = `600 19px ${head}`; F_FLAG = `600 11px ${sans}`;
  }
  setFonts();
  function labelW(n) {
    let w = textW(n.name, n.depth === 0 ? F_ROOT : F_NODE);
    if (n.flags) w += 6 + textW('(' + n.flags + ')', F_FLAG);
    if (n.url && favs.has(n.url)) w += 16;
    if (n.children && !isOpen(n)) w += textW(` ${n.leaves}`, F_FLAG) + 4;
    return w;
  }

  /* ---------- tree view ---------- */
  const svg = $('#svg'), vp = $('#vp'), gLinks = $('#links'), gNodes = $('#nodes');
  const ROW = 24, GAP = 46, R = 4.5;
  const T = { x: 40, y: 0, k: 1 };
  let visible = [];
  let shownIds = new Set();

  function layout() {
    visible = [];
    let row = 0;
    (function place(n) {
      const ks = kids(n);
      visible.push(n);
      if (!ks.length) { n.y = row++ * ROW; return; }
      ks.forEach(place);
      n.y = (ks[0].y + ks[ks.length - 1].y) / 2;
    })(root);
    const maxW = [];
    for (const n of visible) maxW[n.depth] = Math.max(maxW[n.depth] || 0, labelW(n));
    const colX = [0];
    // the root's label sits to the left of its node, so it takes no column width
    for (let d = 1; d < maxW.length; d++) colX[d] = colX[d - 1] + (d === 1 ? 70 : maxW[d - 1] + GAP + 14);
    for (const n of visible) n.x = colX[n.depth];
  }

  function hl(name) {
    // returns [before, match, after] for the first match, for SVG highlight sizing
    const q = query.trim().toLowerCase();
    const i = q ? name.toLowerCase().indexOf(q) : -1;
    return i < 0 ? null : [name.slice(0, i), name.slice(i, i + q.length)];
  }

  function renderTree() {
    layout();
    const now = new Set(visible.map((n) => n.id));
    const fresh = (n) => shownIds.size && !shownIds.has(n.id) ? ' fresh' : '';
    let L = '', N = '';
    for (const n of visible) {
      if (n.parent) {
        const p = n.parent, mx = (p.x + n.x) / 2;
        const hot = hits && hits.has(n) ? ' hot' : '';
        L += `<path class="link${hot}${fresh(n)}" d="M${p.x + R},${p.y}C${mx},${p.y} ${mx},${n.y} ${n.x - R},${n.y}"/>`;
      }
      const isHit = hits && hits.has(n) && n.depth > 0;
      const font = n.depth === 0 ? F_ROOT : F_NODE;
      let label = '';
      if (isHit) {
        const h = hl(n.name);
        if (h) label += `<rect class="hitbg" x="${10 + textW(h[0], font) - 2}" y="-9" width="${textW(h[1], font) + 4}" height="18" rx="2"/>`;
      }
      const tx = n.depth === 0 ? -14 : 10;
      let extra = '';
      if (n.flags) extra += `<tspan class="fl" dx="6">(${esc(n.flags)})</tspan>`;
      if (n.url && favs.has(n.url)) extra += `<tspan class="star" dx="6">★</tspan>`;
      if (n.children && !isOpen(n)) extra += `<tspan class="fl" dx="6">${n.leaves}</tspan>`;
      const h2 = isHit ? hl(n.name) : null;
      const nameHtml = h2 ? `${esc(h2[0])}<tspan class="hm">${esc(h2[1])}</tspan>${esc(n.name.slice(h2[0].length + h2[1].length))}` : esc(n.name);
      label += `<text x="${tx}">${nameHtml}${extra}</text>`;
      const cls = n.depth === 0 ? 'root branch' : n.children ? 'branch' + (isOpen(n) ? '' : ' closed') : 'leaf';
      const tr = `transform="translate(${n.x},${n.y})"`;
      const c = `<circle r="${n.depth === 0 ? 6 : R}"/>`;
      if (n.url) {
        N += `<g class="node ${cls}${fresh(n)}" ${tr} role="treeitem"><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer"><title>${esc(n.desc ? n.desc + '\n' + n.url : n.url)}</title>${c}${label}</a></g>`;
      } else {
        N += `<g class="node ${cls}${isHit ? ' hitnode' : ''}${fresh(n)}" ${tr} data-id="${n.id}" role="treeitem" tabindex="0" aria-expanded="${isOpen(n)}">${c}${label}</g>`;
      }
    }
    gLinks.innerHTML = L;
    gNodes.innerHTML = N;
    shownIds = now;
  }

  const applyT = () => vp.setAttribute('transform', `translate(${T.x},${T.y}) scale(${T.k})`);
  function fit(maxK) {
    const box = svg.getBoundingClientRect();
    if (!box.width || !visible.length) return;
    let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
    for (const n of visible) {
      x1 = Math.min(x1, n.depth === 0 ? n.x - labelW(n) - 20 : n.x - 10); x2 = Math.max(x2, n.x + labelW(n) + 20);
      y1 = Math.min(y1, n.y - 12); y2 = Math.max(y2, n.y + 12);
    }
    const pad = 32;
    const k = Math.max(0.15, Math.min(maxK || 1.25, (box.width - pad * 2) / (x2 - x1), (box.height - pad * 2) / (y2 - y1)));
    T.k = k;
    T.x = pad - x1 * k + Math.max(0, (box.width - pad * 2 - (x2 - x1) * k) / 2);
    T.y = box.height / 2 - ((y1 + y2) / 2) * k;
    applyT();
  }
  function zoomAt(f, sx, sy) {
    const k = Math.max(0.1, Math.min(4, T.k * f));
    T.x = sx - (sx - T.x) * (k / T.k);
    T.y = sy - (sy - T.y) * (k / T.k);
    T.k = k;
    applyT();
  }

  function toggle(n) {
    if (!n.children) return;
    if (keep) { // leaving search: open the path to this node and show the normal tree
      for (let p = n; p; p = p.parent) expanded.add(p.path);
      query = ''; $('#q').value = ''; applySearch();
    } else if (expanded.has(n.path)) {
      if (n !== root) expanded.delete(n.path);
    } else expanded.add(n.path);
    saveOpen();
    const sx = n.x * T.k + T.x, sy = n.y * T.k + T.y;
    renderTree();
    T.x = sx - n.x * T.k; T.y = sy - n.y * T.k;
    applyT();
  }

  // pointer: pan, pinch, click
  const ptrs = new Map();
  let moved = false, start = null, pinch = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { moved = false; start = { x: e.clientX, y: e.clientY, tx: T.x, ty: T.y }; }
    if (ptrs.size === 2) pinch = pinchState();
  });
  function pinchState() {
    const [a, b] = [...ptrs.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  window.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const box = svg.getBoundingClientRect();
    if (ptrs.size >= 2 && pinch) {
      const p = pinchState();
      moved = true;
      T.x += p.mx - pinch.mx; T.y += p.my - pinch.my;
      zoomAt(p.d / (pinch.d || 1), p.mx - box.left, p.my - box.top);
      pinch = p;
      return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    svg.classList.add('dragging');
    T.x = start.tx + dx; T.y = start.ty + dy;
    applyT();
  });
  function endPtr(e) {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 1) { const [p] = ptrs.values(); start = { x: p.x, y: p.y, tx: T.x, ty: T.y }; }
    if (!ptrs.size) { start = null; svg.classList.remove('dragging'); }
  }
  window.addEventListener('pointerup', endPtr);
  window.addEventListener('pointercancel', endPtr);
  svg.addEventListener('click', (e) => {
    if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; return; }
    const g = e.target.closest('.node[data-id]');
    if (g) toggle(byId[+g.dataset.id]);
  }, true);
  gNodes.addEventListener('keydown', (e) => {
    const g = e.target.closest('.node[data-id]');
    if (g && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const id = g.dataset.id;
      toggle(byId[+id]);
      const again = gNodes.querySelector(`[data-id="${id}"]`);
      if (again) again.focus();
    }
  });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const m = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const box = svg.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * m * 0.01), e.clientX - box.left, e.clientY - box.top);
    else { T.x -= e.deltaX * m; T.y -= e.deltaY * m; applyT(); }
  }, { passive: false });
  const zoomCenter = (f) => { const b = svg.getBoundingClientRect(); zoomAt(f, b.width / 2, b.height / 2); };
  $('#zIn').onclick = () => zoomCenter(1.25);
  $('#zOut').onclick = () => zoomCenter(0.8);
  $('#zFit').onclick = () => fit();

  /* ---------- list view ---------- */
  const listEl = $('#listView');
  function mark(s) {
    const q = query.trim().toLowerCase();
    const i = q ? s.toLowerCase().indexOf(q) : -1;
    if (i < 0) return esc(s);
    return esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length));
  }
  function flagsHtml(f) { return f ? [...f].map((c) => `<b class="flag" title="${flagTitle[c] || ''}">${esc(c)}</b>`).join('') : ''; }
  const flagTitle = { T: 'Install and run locally', D: 'Google dork', R: 'Registration needed', M: 'Edit the URL by hand' };
  function leafRow(n, showPath) {
    const on = favs.has(n.url);
    return `<div class="row lf"><button class="fav" data-url="${esc(n.url)}" aria-pressed="${on}" aria-label="${on ? 'Remove from' : 'Add to'} favourites">${on ? '★' : '☆'}</button>` +
      `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${mark(n.name)}</a>${flagsHtml(n.flags)}` +
      (showPath ? `<span class="path">${esc(n.parent.path.split('/').slice(1).join(' › '))}</span>` : '') +
      (n.desc ? `<span class="desc">${mark(n.desc)}</span>` : '') +
      `<span class="host">${esc(n.host)}</span></div>`;
  }
  function renderList() {
    const li = (n) => {
      if (n.url) return `<li>${leafRow(n)}</li>`;
      const open = isOpen(n);
      const ks = kids(n);
      return `<li><div class="row br" data-path="${esc(n.path)}" role="button" tabindex="0" aria-expanded="${open}">` +
        `<span class="tg${open ? ' open' : ''}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="n">${mark(n.name)}</span><span class="ct">${n.leaves}</span></div>` +
        (open && ks.length ? `<ul>${ks.map(li).join('')}</ul>` : '') + '</li>';
    };
    const top = kids(root);
    listEl.innerHTML = `<ul>${top.map(li).join('')}</ul>`;
  }
  listEl.addEventListener('click', (e) => {
    const f = e.target.closest('.fav');
    if (f) { toggleFav(f.dataset.url); return; }
    const b = e.target.closest('.row.br');
    if (b) listToggle(b.dataset.path);
  });
  listEl.addEventListener('keydown', (e) => {
    const b = e.target.closest('.row.br');
    if (b && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      const p = b.dataset.path;
      listToggle(p);
      const again = [...listEl.querySelectorAll('.row.br')].find((r) => r.dataset.path === p);
      if (again) again.focus();
    }
  });
  function listToggle(path) {
    const n = byPath.get(path);
    if (!n) return;
    if (keep) { for (let p = n; p; p = p.parent) expanded.add(p.path); query = ''; $('#q').value = ''; applySearch(); }
    else if (expanded.has(path)) expanded.delete(path); else expanded.add(path);
    saveOpen();
    render();
  }

  /* ---------- favourites ---------- */
  function toggleFav(url) {
    if (favs.has(url)) favs.delete(url); else { favs.add(url); if (DS.award) DS.award('fav', url); }
    saveFavs();
    render(true);
    if ($('#favDlg').open) renderFavs();
  }
  function renderFavs() {
    const seen = new Set();
    const items = all.filter((n) => n.url && favs.has(n.url) && !seen.has(n.url) && seen.add(n.url));
    $('#favList').innerHTML = items.length
      ? items.map((n) => leafRow(n, true)).join('')
      : '<p class="none">No favourites yet. Tap ☆ next to a tool in the List view to save it here.</p>';
  }
  $('#favList').addEventListener('click', (e) => { const f = e.target.closest('.fav'); if (f) toggleFav(f.dataset.url); });
  $('#favBtn').onclick = () => { renderFavs(); $('#favDlg').showModal(); };
  $('#favClose').onclick = () => $('#favDlg').close();
  $('#favDlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  /* ---------- top-level render ---------- */
  function render(keepView) {
    const empty = keep && keep.size === 0;
    $('#empty').hidden = !empty;
    $('#treeView').hidden = view !== 'tree';
    listEl.hidden = view !== 'list';
    $('#viewTree').setAttribute('aria-pressed', view === 'tree');
    $('#viewList').setAttribute('aria-pressed', view === 'list');
    if (view === 'tree') {
      if (keepView) {
        // re-render without moving the camera
        renderTree();
      } else { renderTree(); fit(); }
    } else renderList();
  }

  $('#viewTree').onclick = () => { view = 'tree'; store.set('view', view); render(); };
  $('#viewList').onclick = () => { view = 'list'; store.set('view', view); render(); };
  $('#expandAll').onclick = () => {
    query = ''; $('#q').value = ''; applySearch();
    branches.forEach((b) => expanded.add(b.path)); saveOpen(); render();
  };
  $('#collapseAll').onclick = () => {
    query = ''; $('#q').value = ''; applySearch();
    expanded.clear(); expanded.add(root.path); saveOpen(); render();
  };

  let qTimer = 0;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { query = e.target.value; applySearch(); if (DS.onSearch) DS.onSearch(query); render(); }, 120);
  });
  $('#q').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; query = ''; applySearch(); if (DS.onSearch) DS.onSearch(''); render(); e.target.blur(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('#favDlg').open) { e.preventDefault(); $('#q').focus(); }
  });

  if (matchMedia('(pointer: coarse)').matches) $('#hint').textContent = 'Tap a node to open it · drag to pan · pinch to zoom';

  let rT = 0;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (view === 'tree') fit(); }, 150); });

  // shared with shell.js, investigate.js and toolkit.js
  const DS = window.DS = {
    $, esc, store, render: () => render(), get query() { return query; },
    rebuild() { model(); applySearch(); render(true); },
    refreshFonts() { setFonts(); wCache.clear(); if (view === 'tree') render(true); },
    categories: () => root.children.filter((c) => c.children && !c.mine).map((c) => c.name),
    findTool: (url) => all.find((n) => n.url === url),
    countTools: () => leafUrls.size
  };

  saveFavs();
  render();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { wCache.clear(); if (view === 'tree') render(); });

  /* ---------- background: drifting node network ---------- */
  const cv = $('#rain'), rc = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let rainOn = store.get('fx', !reduce);
  let pts = [], last = 0, raf = 0, W = 0, H = 0, dpr = 1;
  const mouse = { x: -1e4, y: -1e4 };
  function sizeRain() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    rc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.min(110, Math.round((W * H) / 16000));
    pts = Array.from({ length: n }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.6 + 0.6, hub: Math.random() < 0.08
    }));
  }
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (t - last < 33) return;
    last = t;
    rc.clearRect(0, 0, W, H);
    const L = 140, L2 = L * L;
    const cs = getComputedStyle(document.documentElement);
    const A = cs.getPropertyValue('--acc-rgb').trim() || '0,255,136', B = cs.getPropertyValue('--acc2-rgb').trim() || '51,225,255';
    for (const p of pts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;
    }
    rc.lineWidth = 1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < L2) {
          rc.strokeStyle = `rgba(${A},${(1 - d2 / L2) * 0.22})`;
          rc.beginPath(); rc.moveTo(a.x, a.y); rc.lineTo(b.x, b.y); rc.stroke();
        }
      }
      const mx = a.x - mouse.x, my = a.y - mouse.y, md = mx * mx + my * my;
      if (md < 180 * 180) {
        rc.strokeStyle = `rgba(${B},${(1 - md / 32400) * 0.35})`;
        rc.beginPath(); rc.moveTo(a.x, a.y); rc.lineTo(mouse.x, mouse.y); rc.stroke();
      }
    }
    for (const p of pts) {
      rc.fillStyle = p.hub ? `rgba(${B},.9)` : `rgba(${A},.75)`;
      rc.shadowColor = p.hub ? `rgb(${B})` : `rgb(${A})`;
      rc.shadowBlur = p.hub ? 12 : 6;
      rc.beginPath(); rc.arc(p.x, p.y, p.hub ? p.r + 1.2 : p.r, 0, Math.PI * 2); rc.fill();
    }
    rc.shadowBlur = 0;
  }
  window.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.x = mouse.y = -1e4; });
  function setRain(on) {
    rainOn = on;
    store.set('fx', on);
    document.body.classList.toggle('no-rain', !on);
    $('#rainBtn').setAttribute('aria-pressed', on);
    cancelAnimationFrame(raf);
    if (on && !document.hidden) { sizeRain(); raf = requestAnimationFrame(tick); }
  }
  $('#rainBtn').onclick = () => setRain(!rainOn);
  document.addEventListener('visibilitychange', () => setRain(rainOn));
  window.addEventListener('resize', () => { if (rainOn) sizeRain(); });
  setRain(rainOn);
})();
