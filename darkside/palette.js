/* The Dark Side: command palette (Ctrl K / ⌘K). Jump to any section, tool, action or directory entry,
   or investigate whatever you type. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const dlg = $('#cmdDlg');
  const go = (h) => () => { location.hash = h; };
  const click = (sel) => () => { const b = $(sel); if (b) b.click(); };
  const STATIC = [
    ['Go to', 'Home', '#home', go('#home')],
    ['Go to', 'Directory', '#directory', go('#directory')],
    ['Go to', 'Investigate', '#investigate', go('#investigate')],
    ['Go to', 'Viral', '#viral', go('#viral')],
    ['Go to', 'Toolkit', '#toolkit', go('#toolkit')],
    ['Go to', 'Case', '#case', go('#case')],
    ['Tool', 'Dork builder', 'Google operators', go('#toolkit/dork')],
    ['Tool', 'Bulk investigate', 'many indicators', go('#toolkit/bulk')],
    ['Tool', 'Email & username guesser', 'permutations', go('#toolkit/perm')],
    ['Tool', 'Lookalike domains', 'typosquatting', go('#toolkit/typo')],
    ['Tool', 'Photo EXIF & GPS', 'metadata', go('#toolkit/exif')],
    ['Tool', 'Error level analysis', 'edited photos', go('#toolkit/ela')],
    ['Tool', 'Video frame extractor', 'keyframes', go('#toolkit/frames')],
    ['Tool', 'Document metadata', 'PDF, Word, Excel', go('#toolkit/docmeta')],
    ['Tool', 'Coordinates', 'convert & map', go('#toolkit/coords')],
    ['Tool', 'Sun & shadow', 'chronolocation', go('#toolkit/sun')],
    ['Tool', 'Time & ID decoder', 'snowflakes', go('#toolkit/time')],
    ['Tool', 'Email header analyser', 'phishing', go('#toolkit/headers')],
    ['Tool', 'Phone number analyser', 'line type', go('#toolkit/phone')],
    ['Tool', 'IOC extractor', 'indicators', go('#toolkit/ioc')],
    ['Tool', 'Decode & hash', 'base64, hex, jwt', go('#toolkit/decode')],
    ['Tool', 'Leaked password check', 'breaches', go('#toolkit/pwned')],
    ['Tool', 'Link inspector', 'phishing, redirects, homographs', go('#toolkit/link')],
    ['Tool', 'QR code decoder', 'quishing', go('#toolkit/qr')],
    ['Tool', 'File hasher', 'malware lookup', go('#toolkit/hashfile')],
    ['Tool', 'Photo cleaner', 'remove metadata', go('#toolkit/clean')],
    ['Tool', 'Text compare', 'diff', go('#toolkit/diff')],
    ['Tool', 'Nearby places', 'geolocation, OpenStreetMap', go('#toolkit/nearby')],
    ['Tool', 'Vehicle VIN decoder', 'cars', go('#toolkit/vin')],
    ['Tool', 'IBAN checker', 'bank accounts', go('#toolkit/iban')],
    ['Tool', 'Name variants', 'transliteration, nicknames', go('#toolkit/names')],
    ['Action', 'Keyboard shortcuts', 'help', () => DS.openShortcuts && DS.openShortcuts()],
    ['Action', 'Print case report', 'case', () => { location.hash = '#case'; setTimeout(click('#caseReport'), 150); }],
    ['Action', 'Add my own tool', 'my tools', click('#mineBtn')],
    ['Action', 'Show favourites', 'starred', click('#favBtn')],
    ['Action', 'Customise the look', 'theme, text size', click('#custBtn')],
    ['Action', 'Your rank & badges', 'points', click('#rankBtn')],
    ['Action', 'Cookie settings', 'privacy', click('#ckLink')],
    ['Action', 'Sign in or create a profile', 'account', click('#acctBtn')],
    ['Page', 'Privacy, terms & accessibility', 'privacy.html', () => { location.href = 'privacy.html'; }]
  ];
  function directory() { return (window.DARKSIDE_DATA_FLAT || (window.DARKSIDE_DATA_FLAT = flat())); }
  function flat() {
    const out = [];
    (function w(n, path) { if (Array.isArray(n[1])) n[1].forEach((c) => w(c, path.concat(n[0]))); else out.push(['Directory', n[0], (n[3] || path.slice(1).join(' › ')), () => window.open(n[1], '_blank', 'noopener')]); })(window.DARKSIDE_DATA, []);
    return out;
  }
  function score(q, text) {
    const t = text.toLowerCase();
    if (!q) return 1;
    const i = t.indexOf(q);
    if (i === 0) return 100;
    if (i > 0) return 80 - Math.min(i, 40);
    let j = 0, s = 0;
    for (const c of t) { if (c === q[j]) { j++; s++; if (j === q.length) return 20 + s; } }
    return 0;
  }
  let items = [], sel = 0;
  function render(q) {
    q = q.trim().toLowerCase();
    const list = [];
    const raw = $('#cmdIn').value.trim();
    if (raw) {
      const t = DS.detect ? DS.detect(raw) : 'keyword';
      // an indicator (domain, IP, email…) goes first; a plain word ranks below strong tool matches
      list.push([['username', 'keyword'].includes(t) ? 60 : 100000, ['Investigate', raw, (DS.TYPE_LABEL && DS.TYPE_LABEL[t]) || '', () => DS.investigate(raw)]]);
    }
    STATIC.concat(directory()).forEach((it) => { const s = Math.max(score(q, it[1]), score(q, it[2] || '') * 0.6); if (s > 0) list.push([s + (it[0] === 'Go to' ? 5 : it[0] === 'Tool' ? 3 : it[0] === 'Action' ? 2 : 0), it]); });
    items = list.sort((a, b) => b[0] - a[0]).slice(0, q ? 40 : 30).map((x) => x[1]);
    sel = 0;
    $('#cmdList').innerHTML = items.length ? items.map((it, i) => `<li role="option" id="cmd-${i}" aria-selected="${i === sel}" data-i="${i}"><span class="k">${esc(it[0])}</span><span class="t">${esc(it[1])}${it[2] ? `<small>${esc(it[2])}</small>` : ''}</span><span class="h">${i === sel ? 'Enter' : ''}</span></li>`).join('') : '<li class="none" role="option" aria-disabled="true">No matches</li>';
    $('#cmdIn').setAttribute('aria-activedescendant', items.length ? 'cmd-0' : '');
  }
  function move(d) {
    if (!items.length) return;
    sel = (sel + d + items.length) % items.length;
    $('#cmdList').querySelectorAll('li').forEach((li, i) => { li.setAttribute('aria-selected', i === sel); li.querySelector('.h').textContent = i === sel ? 'Enter' : ''; });
    const cur = $('#cmd-' + sel); if (cur) cur.scrollIntoView({ block: 'nearest' });
    $('#cmdIn').setAttribute('aria-activedescendant', 'cmd-' + sel);
  }
  function runSel(i) { const it = items[i]; if (!it) return; dlg.close(); it[3](); if (DS.award) DS.award('pivot', 'palette:' + it[1]); }
  function open() {
    dlg.innerHTML = `<div class="cmd-in"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="cmdIn" role="combobox" aria-expanded="true" aria-controls="cmdList" aria-autocomplete="list" aria-label="Search commands, tools and the directory, or type something to investigate" placeholder="Jump to… or type anything to investigate" autocomplete="off" spellcheck="false"></div>
      <ul class="cmd-list" id="cmdList" role="listbox" aria-label="Results"></ul>
      <div class="cmd-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>`;
    dlg.showModal();
    render('');
    const inp = $('#cmdIn');
    inp.focus();
    inp.addEventListener('input', () => render(inp.value));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      if (e.key === 'Enter') { e.preventDefault(); runSel(sel); }
    });
  }
  dlg.addEventListener('click', (e) => { if (e.target === dlg) { dlg.close(); return; } const li = e.target.closest('li[data-i]'); if (li) runSel(+li.dataset.i); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (dlg.open) dlg.close(); else open(); }
  });
  $('#cmdBtn').onclick = open;
  DS.openPalette = open;
  /* ---------- keyboard shortcuts ---------- */
  const KEYS = [['Ctrl K / ⌘K', 'Command palette: jump anywhere or investigate'], ['/', 'Filter the directory'], ['?', 'Show these shortcuts'], ['G then H', 'Go to Home'], ['G then D', 'Go to Directory'], ['G then I', 'Go to Investigate'], ['G then V', 'Go to Viral'], ['G then T', 'Go to Toolkit'], ['G then C', 'Go to Case'], ['Esc', 'Close a dialog, or clear the filter'], ['Ctrl ;', 'Insert the time in case notes'], ['Arrow keys', 'Move a selected card on the link board (Shift for bigger steps)']];
  const keys = $('#keysDlg');
  function openKeys() {
    keys.innerHTML = `<div class="dlg-head"><h2>Keyboard shortcuts</h2><button class="btn icon" data-close aria-label="Close">✕</button></div><div class="dlg-body"><table class="tbl"><tbody>${KEYS.map(([k, d]) => `<tr><td style="white-space:nowrap">${k.split(' / ').map((x) => x.split(' then ').map((y) => y.split(' ').map((z) => `<kbd>${esc(z)}</kbd>`).join(' ')).join(' then ')).join(' / ')}</td><td>${esc(d)}</td></tr>`).join('')}</tbody></table></div>`;
    keys.showModal();
  }
  keys.addEventListener('click', (e) => { if (e.target === keys || e.target.closest('[data-close]')) keys.close(); });
  DS.openShortcuts = openKeys;
  const kl = $('#keysLink'); if (kl) kl.onclick = openKeys;
  let gAt = 0;
  document.addEventListener('keydown', (e) => {
    const t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === '?') { e.preventDefault(); openKeys(); return; }
    if (e.key === 'g' || e.key === 'G') { gAt = Date.now(); return; }
    if (Date.now() - gAt < 1200) {
      const to = { h: 'home', d: 'directory', i: 'investigate', v: 'viral', t: 'toolkit', c: 'case' }[e.key.toLowerCase()];
      if (to) { e.preventDefault(); location.hash = '#' + to; }
      gAt = 0;
    }
  });
  /* ---------- online / offline status ---------- */
  const net = () => { const n = $('#netState'); if (n) n.textContent = navigator.onLine ? 'Private: no tracking' : 'Offline: built-in tools still work'; document.documentElement.classList.toggle('offline', !navigator.onLine); };
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
})();
