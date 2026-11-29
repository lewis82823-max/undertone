/* The Dark Side: tabs, routing, case notes, toast and clipboard. Loads last. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;

  /* ---------- toast & clipboard ---------- */
  let tT = 0;
  DS.toast = (msg) => {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), 2400);
  };
  DS.copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); DS.toast(msg || 'Copied'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); DS.toast(msg || 'Copied'); } catch (err) { DS.toast('Copy failed'); }
      ta.remove();
    }
  };

  /* ---------- modes ---------- */
  const MODES = ['home', 'directory', 'investigate', 'viral', 'toolkit', 'case'];
  let mode = null;
  function setMode(m, keepHash) {
    if (!MODES.includes(m) || !document.querySelector(`[data-pane="${m}"]:not([data-disabled])`)) m = 'home';
    const changed = m !== mode;
    mode = m;
    document.querySelectorAll('.pane').forEach((p) => { p.hidden = p.dataset.pane !== m; });
    document.querySelectorAll('.tab-list [data-mode]').forEach((a) => {
      if (a.dataset.mode === m) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('#dirTools').hidden = m !== 'directory';
    if (!keepHash && location.hash.split('=')[0].split('/')[0] !== '#' + m) history.replaceState(null, '', '#' + m);
    if (changed && m === 'directory') DS.render();
    if (changed && m === 'investigate') setTimeout(() => $('#invQ').focus({ preventScroll: true }), 30);
    if (changed && m === 'case') renderCase();
  }
  DS.setMode = setMode;

  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith('investigate=')) {
      const v = h.slice('investigate='.length);
      setMode('investigate', true);
      if (v && v !== $('#invQ').value) DS.investigate(v);
      return;
    }
    if (h.startsWith('toolkit/')) { setMode('toolkit', true); DS.openKit(h.split('/')[1]); return; }
    setMode(h || 'home', true);
  }
  window.addEventListener('hashchange', route);
  document.querySelector('.tab-list').addEventListener('click', (e) => {
    const a = e.target.closest('[data-mode]');
    if (!a) return;
    e.preventDefault();
    history.pushState(null, '', '#' + a.dataset.mode);
    setMode(a.dataset.mode, true);
  });

  /* header search: always searches the directory; offer Investigate for indicators */
  const chip = $('#invChip');
  DS.onSearch = (q) => {
    const v = q.trim();
    if (v && mode !== 'directory') setMode('directory');
    const t = v ? DS.detect(v) : null;
    const show = t && !['keyword', 'username'].includes(t);
    chip.hidden = !show;
    if (show) { chip.textContent = `Investigate “${v.length > 40 ? v.slice(0, 40) + '…' : v}” as ${DS.TYPE_LABEL[t]} →`; chip.dataset.v = v; }
  };
  chip.onclick = () => DS.investigate(chip.dataset.v);

  /* ---------- case notes ---------- */
  const empty = () => ({ name: '', notes: '', targets: [], links: [], pos: {}, timeline: [] });
  let kase = Object.assign(empty(), DS.store.get('case', {}));
  if (!Array.isArray(kase.links)) kase.links = [];
  if (!kase.pos || typeof kase.pos !== 'object') kase.pos = {};
  if (!Array.isArray(kase.timeline)) kase.timeline = [];
  const saveCase = () => {
    DS.store.set('case', kase);
    const n = kase.targets.length;
    $('#caseCount').hidden = !n; $('#caseCount').textContent = n;
  };
  DS.addToCase = (value, type) => {
    if (!value) return;
    if (kase.targets.some((t) => t.v === value)) return;
    kase.targets.push({ v: value, type: type || 'note', t: Date.now() });
    if (DS.award) DS.award('case', value);
    saveCase();
    if (mode === 'case') renderCase();
  };
  const LABEL = (t) => (t === 'note' ? 'Note' : DS.TYPE_LABEL[t] || t);
  function renderCase() {
    $('#caseName').value = kase.name;
    if (document.activeElement !== $('#caseNotes')) $('#caseNotes').value = kase.notes;
    $('#caseTargets').innerHTML = kase.targets.length ? kase.targets.map((t, i) => `<li>
      <span class="type-pill sm">${esc(LABEL(t.type))}</span>
      ${t.type === 'note' ? `<span class="tv">${esc(t.v)}</span>` : `<button class="tv link" data-i="${i}" title="Investigate">${esc(t.v)}</button>`}
      <time>${new Date(t.t).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</time>
      <button class="x" data-del="${i}" aria-label="Remove">✕</button></li>`).join('')
      : '<li class="muted">Nothing yet.</li>';
    if (DS.onCaseChange) DS.onCaseChange();
  }
  // shared with board.js
  DS.caseData = () => kase;
  DS.caseSave = () => saveCase();
  $('#caseTargets').addEventListener('click', (e) => {
    const d = e.target.closest('[data-del]');
    if (d) {
      const gone = kase.targets.splice(+d.dataset.del, 1)[0];
      if (gone) { kase.links = kase.links.filter((l) => l[0] !== gone.v && l[1] !== gone.v); delete kase.pos[gone.v]; }
      saveCase(); renderCase(); return;
    }
    const b = e.target.closest('[data-i]');
    if (b) { const t = kase.targets[+b.dataset.i]; DS.investigate(t.v, t.type); }
  });
  $('#caseAdd').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#caseAddQ').value.trim();
    if (!v) return;
    const t = DS.detect(v);
    DS.addToCase(v, t === 'keyword' ? 'note' : t);
    $('#caseAddQ').value = '';
  });
  let nT = 0;
  $('#caseNotes').addEventListener('input', (e) => {
    kase.notes = e.target.value;
    $('#caseSaved').textContent = 'Saving…';
    clearTimeout(nT); nT = setTimeout(() => { saveCase(); $('#caseSaved').textContent = 'Saved ' + new Date().toLocaleTimeString(); }, 400);
  });
  $('#caseNotes').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === ';') {
      e.preventDefault();
      const ta = e.target, stamp = `[${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC] `;
      ta.setRangeText(stamp, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  });
  $('#caseName').addEventListener('input', (e) => { kase.name = e.target.value; saveCase(); });
  function caseMd() {
    return `# ${kase.name || 'Untitled case'}\n\nExported ${new Date().toISOString()} from The Dark Side\n\n## Targets & findings\n\n` +
      (kase.targets.map((t) => `- **${LABEL(t.type)}**: ${t.v} _(added ${new Date(t.t).toISOString()})_`).join('\n') || '_None_') +
      (kase.links.length ? `\n\n## Links\n\n${kase.links.map((l) => `- ${l[0]} → ${l[1]}${l[2] ? ` (${l[2]})` : ''}`).join('\n')}` : '') +
      (kase.timeline.length ? `\n\n## Timeline\n\n${kase.timeline.slice().sort((a, b) => a.at.localeCompare(b.at)).map((e) => `- **${e.at.replace('T', ' ')}** ${e.what}${e.src ? ` (source: ${e.src})` : ''}`).join('\n')}` : '') +
      `\n\n## Notes\n\n${kase.notes || '_None_'}\n`;
  }
  $('#caseCopy').onclick = () => DS.copy(caseMd(), 'Case copied');
  $('#caseExport').onclick = () => {
    if (DS.award) DS.award('case_export', null);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([caseMd()], { type: 'text/markdown' }));
    a.download = (kase.name || 'case').replace(/[^\w-]+/g, '-').toLowerCase() + '.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#caseClear').onclick = () => {
    if ((kase.targets.length || kase.notes) && !confirm('Start a new case? Download or copy this one first if you want to keep it.')) return;
    kase = empty(); saveCase(); renderCase();
  };

  saveCase();
  route();
})();
