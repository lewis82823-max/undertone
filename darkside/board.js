/* The Dark Side: case link board and printable report.
   Every case target becomes a card you can drag around. Obvious relationships (an email and its domain, a URL and
   its host) are drawn automatically as dashed lines; your own links are solid and can carry a label. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const el = $('#board');
  if (!el) return;
  const LABEL = (t) => (t === 'note' ? 'Note' : (DS.TYPE_LABEL && DS.TYPE_LABEL[t]) || t);
  let linkMode = false, picked = null;

  const hostOf = (v) => { try { return new URL(v).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } };
  function autoLinks(targets) {
    const byV = new Map(targets.map((t) => [t.v.toLowerCase(), t.v]));
    const out = [];
    targets.forEach((t) => {
      const v = t.v.toLowerCase();
      if (t.type === 'email') {
        const [user, dom] = v.split('@');
        if (byV.has(dom)) out.push([t.v, byV.get(dom), 'domain']);
        if (byV.has(user)) out.push([t.v, byV.get(user), 'username']);
      }
      if (t.type === 'url' || t.type === 'image') { const h = hostOf(t.v); if (h && byV.has(h)) out.push([t.v, byV.get(h), 'host']); }
      if (t.type === 'domain') targets.forEach((o) => { if (o.type === 'domain' && o.v !== t.v && o.v.toLowerCase().endsWith('.' + v)) out.push([o.v, t.v, 'subdomain']); });
    });
    return out;
  }

  function place(k) {
    const n = k.targets.length;
    k.targets.forEach((t, i) => {
      if (k.pos[t.v]) return;
      const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      k.pos[t.v] = [0.5 + 0.36 * Math.cos(a) - 0.08, 0.5 + 0.38 * Math.sin(a) - 0.04];
    });
  }

  function render() {
    const k = DS.caseData();
    if (!k) return;
    if (!k.targets.length) { el.innerHTML = '<div class="board-empty">Add targets from Investigate, Bulk or the list below, and they’ll appear here as cards you can arrange and link.</div>'; return; }
    place(k);
    el.innerHTML = '<svg aria-hidden="true"></svg>' + k.targets.map((t, i) => {
      const p = k.pos[t.v];
      return `<button class="bn${picked === t.v ? ' picked' : ''}" data-v="${esc(t.v)}" data-i="${i}" style="left:${(p[0] * 100).toFixed(2)}%;top:${(p[1] * 100).toFixed(2)}%" aria-label="${esc(LABEL(t.type) + ': ' + t.v)}. Use arrow keys to move${linkMode ? ', Enter to pick for linking' : ''}."><small>${esc(LABEL(t.type))}</small>${esc(t.v.length > 48 ? t.v.slice(0, 46) + '…' : t.v)}</button>`;
    }).join('');
    lines();
  }
  function lines() {
    const k = DS.caseData(), svg = el.querySelector('svg');
    if (!svg) return;
    const centre = (v) => { const b = [...el.querySelectorAll('.bn')].find((x) => x.dataset.v === v); return b ? [b.offsetLeft + b.offsetWidth / 2, b.offsetTop + b.offsetHeight / 2] : null; };
    const draw = (l, user) => {
      const a = centre(l[0]), b = centre(l[1]);
      if (!a || !b) return '';
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" ${user ? 'class="ln-user"' : 'stroke-dasharray="4 4"'}/>${l[2] ? `<text x="${mid[0]}" y="${mid[1] - 4}" text-anchor="middle">${esc(l[2])}</text>` : ''}`;
    };
    svg.innerHTML = autoLinks(k.targets).map((l) => draw(l, false)).join('') + k.links.map((l) => draw(l, true)).join('');
  }

  // dragging
  let drag = null;
  el.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.bn');
    if (!b) return;
    const r = el.getBoundingClientRect();
    drag = { b, v: b.dataset.v, dx: e.clientX - b.getBoundingClientRect().left, dy: e.clientY - b.getBoundingClientRect().top, r, moved: false, sx: e.clientX, sy: e.clientY };
    b.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    const x = Math.min(Math.max(0, (e.clientX - drag.r.left - drag.dx) / drag.r.width), 0.95);
    const y = Math.min(Math.max(0, (e.clientY - drag.r.top - drag.dy) / drag.r.height), 0.92);
    DS.caseData().pos[drag.v] = [x, y];
    drag.b.style.left = (x * 100) + '%'; drag.b.style.top = (y * 100) + '%';
    lines();
  });
  const endDrag = () => { if (drag && drag.moved) DS.caseSave(); setTimeout(() => { drag = null; }, 0); };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  function pick(v) {
    if (!linkMode) return;
    if (!picked) { picked = v; render(); el.querySelector(`.bn[data-v="${CSS.escape(v)}"]`)?.focus(); return; }
    if (picked === v) { picked = null; render(); return; }
    const k = DS.caseData();
    const i = k.links.findIndex((l) => (l[0] === picked && l[1] === v) || (l[0] === v && l[1] === picked));
    if (i >= 0) { k.links.splice(i, 1); DS.toast('Link removed'); }
    else {
      const label = (window.prompt('Label this link (optional), e.g. “same owner”, “paid”, “registered by”', '') || '').trim().slice(0, 40);
      k.links.push([picked, v, label]);
      if (DS.award) DS.award('board_link', picked + '|' + v);
    }
    picked = null; DS.caseSave(); render();
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.bn');
    if (!b || (drag && drag.moved)) return;
    if (linkMode) pick(b.dataset.v);
    else { const t = DS.caseData().targets[+b.dataset.i]; if (t && t.type !== 'note') DS.investigate(t.v, t.type); }
  });
  el.addEventListener('keydown', (e) => {
    const b = e.target.closest('.bn');
    if (!b) return;
    const step = e.shiftKey ? 0.05 : 0.015, k = DS.caseData(), p = k.pos[b.dataset.v];
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (mv && p) {
      e.preventDefault();
      p[0] = Math.min(0.95, Math.max(0, p[0] + mv[0])); p[1] = Math.min(0.92, Math.max(0, p[1] + mv[1]));
      b.style.left = (p[0] * 100) + '%'; b.style.top = (p[1] * 100) + '%'; lines(); DS.caseSave();
    }
  });

  $('#bdLink').onclick = () => {
    linkMode = !linkMode; picked = null;
    $('#bdLink').setAttribute('aria-pressed', linkMode);
    $('#bdLink').textContent = linkMode ? 'Done linking' : 'Link two items';
    $('#bdHint').textContent = linkMode ? 'Linking: click one card, then another, to connect them. Linking two connected cards removes the link.' : 'Targets appear here automatically. Drag to arrange. Choose “Link two items”, then click two items to connect them.';
    render();
  };
  $('#bdTidy').onclick = () => {
    const k = DS.caseData();
    const order = ['username', 'email', 'phone', 'domain', 'url', 'image', 'ip', 'hash', 'btc', 'eth', 'tron', 'sol', 'keyword', 'note'];
    const rank = (t) => { const i = order.indexOf(t); return i < 0 ? order.length : i; };
    const list = k.targets.slice().sort((a, b) => rank(a.type) - rank(b.type));
    const cols = Math.max(1, Math.ceil(Math.sqrt(list.length * 1.8))), rows = Math.ceil(list.length / cols);
    list.forEach((t, i) => { k.pos[t.v] = [0.02 + ((i % cols) / cols) * 0.94, 0.05 + (rows > 1 ? (Math.floor(i / cols) / rows) * 0.86 : 0.4)]; });
    DS.caseSave(); render();
  };
  $('#bdPng').onclick = () => {
    const k = DS.caseData();
    if (!k.targets.length) { DS.toast('Nothing on the board yet'); return; }
    const W = el.clientWidth * 2, H = el.clientHeight * 2, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), cs = getComputedStyle(document.documentElement);
    const acc = `rgb(${cs.getPropertyValue('--acc-rgb').trim()})`, acc2 = `rgb(${cs.getPropertyValue('--acc2-rgb').trim()})`;
    x.fillStyle = '#0a0c0b'; x.fillRect(0, 0, W, H);
    x.scale(2, 2);
    const boxes = new Map([...el.querySelectorAll('.bn')].map((b) => [b.dataset.v, [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight, b]]));
    const ctr = (v) => { const b = boxes.get(v); return b ? [b[0] + b[2] / 2, b[1] + b[3] / 2] : null; };
    x.lineWidth = 1.5;
    autoLinks(k.targets).concat(k.links.map((l) => l.concat('user'))).forEach((l) => {
      const a = ctr(l[0]), b = ctr(l[1]); if (!a || !b) return;
      x.setLineDash(l[3] === 'user' ? [] : [4, 4]); x.strokeStyle = l[3] === 'user' ? acc : '#3a443f';
      x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      if (l[2] && l[2] !== 'user') { x.fillStyle = '#7a857f'; x.font = '10px "IBM Plex Mono", monospace'; x.textAlign = 'center'; x.fillText(l[2], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 4); }
    });
    x.setLineDash([]); x.textAlign = 'left';
    boxes.forEach(([bx, by, bw, bh, b]) => {
      x.fillStyle = '#0e1110'; x.fillRect(bx, by, bw, bh); x.strokeStyle = '#3a443f'; x.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      x.fillStyle = acc2; x.font = '600 9.5px "IBM Plex Mono", monospace'; x.fillText(b.querySelector('small').textContent.toUpperCase(), bx + 9, by + 15);
      x.fillStyle = '#e3e8e4'; x.font = '12px "IBM Plex Mono", monospace'; x.fillText(b.textContent.replace(b.querySelector('small').textContent, '').slice(0, 40), bx + 9, by + 31);
    });
    c.toBlob((blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (k.name || 'case').replace(/[^\w-]+/g, '-').toLowerCase() + '-board.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500); });
  };

  // printable report
  $('#caseReport').onclick = () => {
    const k = DS.caseData();
    let meta = document.querySelector('.print-meta');
    if (!meta) { meta = document.createElement('div'); meta.className = 'print-meta'; $('#pane-case .sec-top').appendChild(meta); }
    meta.innerHTML = `<p><b>${esc(k.name || 'Untitled case')}</b><br>Report generated ${esc(new Date().toLocaleString())} · ${k.targets.length} targets · ${k.links.length} links · ${k.timeline.length} timeline events<br>Prepared with The Dark Side. Verify every finding independently.</p>`;
    if (DS.award) DS.award('report', null);
    const ta = $('#caseNotes'); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px';
    setTimeout(() => window.print(), 50);
  };

  /* ---------- timeline ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function renderTimeline() {
    const k = DS.caseData(); if (!k) return;
    const list = k.timeline.slice().sort((a, b) => a.at.localeCompare(b.at));
    $('#tlCount').textContent = list.length ? `${list.length} event${list.length > 1 ? 's' : ''}` : '';
    $('#tlList').innerHTML = list.length ? list.map((e, i) => {
      const prev = list[i - 1], gap = prev ? (new Date(e.at) - new Date(prev.at)) / 864e5 : null;
      const gapTxt = gap === null ? '' : gap < 1 / 24 ? `+${Math.round(gap * 1440)} min` : gap < 1 ? `+${Math.round(gap * 24)} h` : `+${Math.round(gap)} days`;
      const src = e.src ? (/^https?:\/\//i.test(e.src) ? `<a class="link-btn" href="${esc(e.src)}" target="_blank" rel="noopener noreferrer nofollow">source</a>` : `<span class="muted">${esc(e.src)}</span>`) : '';
      return `<li><time datetime="${esc(e.at)}">${esc(e.at.replace('T', ' '))}</time>${gapTxt ? `<small>${gapTxt}</small>` : '<small></small>'}<span>${esc(e.what)} ${src}</span><button class="x" data-tl-del="${esc(e.id)}" aria-label="Remove event">✕</button></li>`;
    }).join('') : '<li class="muted empty-tl">No events yet. Add dates as you find them: registration dates, first posts, photo times. The order often tells the story.</li>';
  }
  DS.addToTimeline = (at, what, src) => {
    const k = DS.caseData(); if (!k) return;
    const d = at instanceof Date ? localIso(at) : String(at).slice(0, 16);
    if (k.timeline.some((e) => e.at === d && e.what === what)) return;
    k.timeline.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: d, what: String(what).slice(0, 300), src: src || '' });
    DS.caseSave(); renderTimeline();
    if (DS.award) DS.award('timeline', d + what);
  };
  $('#tlAt').value = localIso(new Date());
  $('#tlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    DS.addToTimeline($('#tlAt').value, $('#tlWhat').value.trim(), $('#tlSrc').value.trim());
    $('#tlWhat').value = ''; $('#tlSrc').value = ''; $('#tlWhat').focus();
  });
  $('#tlList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tl-del]'); if (!b) return;
    const k = DS.caseData(); k.timeline = k.timeline.filter((x) => x.id !== b.dataset.tlDel); DS.caseSave(); renderTimeline();
  });

  DS.onCaseChange = () => { render(); renderTimeline(); };
  if (!$('#pane-case').hidden) { render(); renderTimeline(); }
  new ResizeObserver(() => lines()).observe(el);
})();
