/* The Dark Side: Customise panel. Each visitor's own look and layout, saved with their data. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc, P = window.DS_PREFS;
  const cfg = window.DS_CONFIG || { features: {} };
  if (!P || cfg.features.customise === false) { const b = $('#custBtn'); if (b) b.remove(); return; }

  const TABS = [['investigate', 'Investigate'], ['viral', 'Viral'], ['toolkit', 'Toolkit'], ['case', 'Case']].filter(([k]) => document.querySelector(`.tab-list [data-mode="${k}"]`));
  const THEME_NAMES = { site: 'Site default', signal: 'Signal', phosphor: 'Phosphor', amber: 'Amber', ice: 'Ice', red: 'Red team', paper: 'Paper' };
  const dlg = $('#custDlg');
  let p = P.get();

  const seg = (name, opts, cur) => `<div class="seg wide n${opts.length}" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(v) === String(cur)}" data-k="${name}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  function render() {
    const site = window.DS_CONFIG ? [window.DS_CONFIG.appearance.accent || '#36f07f', window.DS_CONFIG.appearance.accent2 || '#f0b43c'] : ['#36f07f', '#f0b43c'];
    dlg.innerHTML = `<div class="dlg-head"><h2>Customise</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
      <div class="dlg-body stack cust">
        <p class="muted small">Make The Dark Side yours. Changes apply instantly and are saved with your data${window.DS_AUTH && window.DS_AUTH.current() ? ' in your profile' : ''}.</p>
        <section><h3 class="sub0">Colours</h3>
          <div class="themes">${Object.keys(THEME_NAMES).map((k) => { const pr = k === 'site' ? site : P.THEMES[k]; return `<button type="button" class="theme-sw" aria-pressed="${p.theme === k}" data-theme="${k}"><i aria-hidden="true"><b style="flex:1;background:${esc(pr[0])}"></b><b style="flex:1;background:${esc(pr[1])}"></b></i>${THEME_NAMES[k]}</button>`; }).join('')}
          <button type="button" class="theme-sw" aria-pressed="${p.theme === 'custom'}" data-theme="custom"><i aria-hidden="true"><b style="flex:1;background:${esc(p.a)}"></b><b style="flex:1;background:${esc(p.b)}"></b></i>Custom</button></div>
          <div class="grid2 ${p.theme === 'custom' ? '' : 'dim'}" id="custCols"><label><span>Main colour</span><input type="color" id="cA" value="${esc(p.a)}"></label><label><span>Second colour</span><input type="color" id="cB" value="${esc(p.b)}"></label></div>
        </section>
        <section><h3 class="sub0">Text size</h3>${seg('size', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']], p.size)}</section>
        <section><h3 class="sub0">Font</h3>${seg('font', [['modern', 'Modern'], ['legible', 'Easy to read'], ['mono', 'Terminal']], p.font)}<p class="muted small">“Easy to read” uses Atkinson Hyperlegible, designed for low-vision readers.</p></section>
        <section><h3 class="sub0">Layout &amp; comfort</h3>
          ${seg('density', [['comfy', 'Roomy'], ['compact', 'Compact']], p.density)}
          ${seg('motion', [['full', 'Full motion'], ['reduced', 'Calm (less animation)']], p.motion)}
          <label class="ck-row"><div><b>High contrast</b><span>Brighter text and borders.</span></div><input type="checkbox" class="switch" id="cHc" ${p.contrast ? 'checked' : ''}></label>
        </section>
        <section><h3 class="sub0">Start on</h3>${seg('start', [['', 'Home'], ['directory', 'Directory']].concat(TABS), p.start)}</section>
        ${TABS.length ? `<section><h3 class="sub0">Show these tabs</h3><div class="tab-toggles">${TABS.map(([k, l]) => `<label class="check"><input type="checkbox" data-hide="${k}" ${(p.hide || []).includes(k) ? '' : 'checked'}> ${l}</label>`).join('')}</div></section>` : ''}
        <div class="btn-row"><button type="button" class="btn" id="custReset">Reset to default</button><button type="button" class="btn go" data-close>Done</button></div>
      </div>`;
  }
  function commit(rerender) {
    const oldFont = document.documentElement.className;
    P.set(p);
    if (oldFont !== document.documentElement.className) DS.refreshFonts();
    if (rerender) { const y = dlg.querySelector('.dlg-body') ? dlg.querySelector('.dlg-body').scrollTop : 0; render(); dlg.querySelector('.dlg-body').scrollTop = y; }
  }
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    const t = e.target.closest('[data-theme]');
    if (t) { p.theme = t.dataset.theme; commit(true); return; }
    const s = e.target.closest('[data-k]');
    if (s) { p[s.dataset.k] = s.dataset.v; commit(true); return; }
    if (e.target.closest('#custReset')) { p = Object.assign({}, P.DEFAULTS, { hide: [] }); commit(true); DS.toast('Back to the default look'); }
  });
  dlg.addEventListener('input', (e) => {
    if (e.target.id === 'cA' || e.target.id === 'cB') { p.theme = 'custom'; p.a = $('#cA').value; p.b = $('#cB').value; commit(false); dlg.querySelectorAll('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === 'custom')); $('#custCols').classList.remove('dim'); }
  });
  dlg.addEventListener('change', (e) => {
    if (e.target.id === 'cHc') { p.contrast = e.target.checked; commit(false); }
    if (e.target.dataset.hide) {
      const k = e.target.dataset.hide, h = new Set(p.hide || []);
      if (e.target.checked) h.delete(k); else h.add(k);
      p.hide = [...h]; commit(false);
    }
  });
  $('#custBtn').onclick = () => { p = P.get(); render(); dlg.showModal(); };

  // start tab
  if (!location.hash && p.start && DS.setMode) DS.setMode(p.start);
})();
