/* The Dark Side: Home. The operations dashboard you land on. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const pane = $('#pane-home');
  const cfg = window.DS_CONFIG || { features: {}, site: {} };
  const on = (k) => cfg.features[k] !== false;

  const QA = [
    ['investigate', '02', 'Investigate', 'Live intel on any indicator', '#investigate'],
    ['toolkit', 'BK', 'Bulk investigate', 'Hundreds of indicators at once', '#toolkit/bulk'],
    ['case', '05', 'Case board', 'Link targets, print a report', '#case'],
    ['viral', '03', 'Check a viral post', 'Real post time, reused media', '#viral'],
    ['toolkit', 'EL', 'Photo forensics', 'EXIF, GPS and error levels', '#toolkit/ela'],
    ['toolkit', 'HD', 'Email headers', 'Trace a phishing email', '#toolkit/headers'],
    ['toolkit', 'LK', 'Lookalike domains', 'Find impersonation sites', '#toolkit/typo'],
    ['toolkit', 'SN', 'Sun & shadow', 'When was the photo taken?', '#toolkit/sun'],
    ['toolkit', 'DM', 'Document metadata', 'Who wrote that file?', '#toolkit/docmeta']
  ].filter(([m]) => on(m));

  const CHANGES = [
    ['New', 'Live intelligence inside Investigate: DNS, registration records, subdomains, IP ports, GitHub profiles and wallet balances.'],
    ['New', 'Case board with drag-and-drop links, and a printable case report.'],
    ['New', 'Eight new tools: bulk investigate, lookalike domains, error level analysis, video frames, document metadata, sun & shadow, email headers, phone numbers.'],
    ['New', 'Command palette: press Ctrl K (⌘K on Mac) anywhere.'],
    ['Changed', 'A completely new design, built for long sessions.']
  ];

  function render() {
    const name = (window.DS_AUTH && window.DS_AUTH.current()) ? window.DS_AUTH.current().name : '';
    const recent = (DS.store.get('recent', []) || []).slice(0, 6);
    const kase = DS.caseData ? DS.caseData() : { targets: [], name: '' };
    const pts = DS.store.get('points', null);
    const favs = DS.store.get('favs', []) || [];
    pane.innerHTML = `<div class="wrap">
      <div class="home-top">
        <div><h1>${esc((cfg.site && cfg.site.name) || 'The Dark Side')}</h1><p>${name ? `Welcome back, ${esc(name)}. ` : ''}An open-source intelligence workstation: ${DS.countTools ? DS.countTools() : '450+'} tools, live lookups, forensics and case files. Private by design: nothing you do here is tracked.</p></div>
        <div class="clock" aria-live="off"><b id="hClock">--:--</b><span id="hDate"></span></div>
      </div>
      <form class="home-go" id="hGo" autocomplete="off"><label class="sr-only" for="hGoIn">Investigate anything</label><input id="hGoIn" placeholder="Investigate a domain, IP, email, username, phone, wallet…" spellcheck="false"><button class="btn go">Investigate</button></form>
      <p class="muted small">Tip: press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump anywhere, or <kbd>/</kbd> to filter the directory.</p>
      <div class="home-grid">
        <section class="span-12"><h2 class="sub" style="margin-top:4px">Start</h2><nav class="qa" aria-label="Quick start">${QA.map(([, n, t, d, h]) => `<a href="${h}"><i>${n}</i><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('')}</nav></section>
        <section class="span-8"><div class="statline">
          <div><b>${DS.countTools ? DS.countTools() : '—'}</b><span>Tools</span></div>
          <div><b>${kase.targets.length}</b><span>Case targets</span></div>
          <div><b>${favs.length}</b><span>Favourites</span></div>
          <div><b>${pts && pts.xp ? pts.xp.toLocaleString() : 0}</b><span>XP</span></div></div></section>
        <section class="span-4 card"><div class="card-h"><h2>Current case</h2><a class="link-btn" href="#case">Open</a></div>
          <p style="margin:0;font-weight:600">${esc(kase.name || 'Untitled case')}</p><p class="muted small" style="margin:4px 0 0">${kase.targets.length} targets · ${(kase.links || []).length} links</p></section>
        <section class="span-6 card"><div class="card-h"><h2>Recent investigations</h2></div>
          ${recent.length ? `<ul class="mini-list">${recent.map((r) => `<li><button data-v="${esc(r.v)}" data-t="${esc(r.t)}">${esc(r.v)}</button><small>${esc((DS.TYPE_LABEL && DS.TYPE_LABEL[r.t]) || r.t)}</small></li>`).join('')}</ul>` : '<p class="muted small" style="margin:0">Nothing yet. Your last 15 investigations show here, saved only on this device.</p>'}</section>
        <section class="span-6 card"><div class="card-h"><h2>What’s new</h2></div><ul class="changelog">${CHANGES.map(([k, t]) => `<li><b>${k}:</b> ${esc(t)}</li>`).join('')}</ul></section>
      </div></div>`;
    tick();
  }
  function tick() {
    const c = $('#hClock'); if (!c) return;
    const d = new Date();
    c.textContent = d.toISOString().slice(11, 16) + ' UTC';
    $('#hDate').textContent = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + ' · local ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  setInterval(() => { if (!pane.hidden) tick(); }, 20000);
  pane.addEventListener('submit', (e) => { e.preventDefault(); const v = $('#hGoIn').value.trim(); if (v) DS.investigate(v); });
  pane.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) DS.investigate(b.dataset.v, b.dataset.t); });

  // re-render whenever Home is opened, so the numbers are fresh
  new MutationObserver(() => { if (!pane.hidden) render(); }).observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  render();
})();
