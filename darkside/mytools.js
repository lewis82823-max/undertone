/* The Dark Side: My Tools. Visitors add their own tools to the directory and can suggest them to the site owner
   (as a pre-filled GitHub issue, which the owner sees in the Owner Console under Suggestions). */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc, store = DS.store;
  const cfg = window.DS_CONFIG || { features: {}, site: {} };
  if (cfg.features.mytools === false) { const b = $('#mineBtn'); if (b) b.remove(); return; }

  const FLAGS = [['T', 'Install & run locally'], ['D', 'Google dork'], ['R', 'Needs registration'], ['M', 'Edit URL by hand']];
  const repo = () => {
    if (cfg.site.repo && /^[\w.-]+\/[\w.-]+$/.test(cfg.site.repo)) return cfg.site.repo;
    const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
    return /\.github\.io$/.test(h) && seg ? `${h.split('.')[0]}/${seg}` : 'lewis82823-max/undertone';
  };
  const list = () => { const l = store.get('mytools', []); return Array.isArray(l) ? l : []; };
  const save = (l) => { store.set('mytools', l); DS.rebuild(); };
  const validUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.'); } catch (e) { return false; } };
  const persistent = () => !!((window.DS_AUTH && window.DS_AUTH.current()) || (window.DS_CONSENT && window.DS_CONSENT.memoryAllowed()));

  function suggestUrl(t) {
    const body = [
      `**Tool name:** ${t.name}`,
      `**Link:** ${t.url}`,
      `**Category:** ${t.cat || 'Not sure'}`,
      `**What it does:** ${t.desc || '-'}`,
      `**Tags:** ${t.flags || '-'}`,
      '',
      '_Suggested from The Dark Side. The site owner reviews suggestions in the Owner Console._'
    ].join('\n');
    return `https://github.com/${repo()}/issues/new?title=${encodeURIComponent('[Tool suggestion] ' + t.name)}&body=${encodeURIComponent(body)}`;
  }

  const dlg = $('#mineDlg');
  let editing = -1;
  function render() {
    const l = list();
    const cats = DS.categories();
    const t = editing >= 0 ? l[editing] : { name: '', url: '', desc: '', flags: '', cat: '' };
    dlg.innerHTML = `<div class="dlg-head"><h2>My tools <span class="muted small">${l.length}</span></h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
      <div class="dlg-body stack">
        <p class="muted small">Add any site or tool you use. It appears at the top of the directory under <b>★ My Tools</b>, in both the tree and the list, and works with search and favourites.${persistent() ? '' : ' <span class="warn">You aren’t signed in and Memory is off, so these disappear when you leave. Sign in or allow Memory in Cookie settings to keep them.</span>'}</p>
        <form id="mineF" class="stack" novalidate>
          <div class="grid2">
            <label><span>Name</span><input name="name" maxlength="60" required value="${esc(t.name)}"></label>
            <label><span>Link</span><input name="url" type="url" inputmode="url" required placeholder="https://…" spellcheck="false" value="${esc(t.url)}"></label>
          </div>
          <label><span>What it does (optional)</span><input name="desc" maxlength="100" value="${esc(t.desc)}"></label>
          <label><span>Best category, if you suggest it</span><select name="cat"><option value="">Not sure</option>${cats.map((c) => `<option ${c === t.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
          <fieldset class="flag-pick"><legend class="lbl">Tags</legend>${FLAGS.map(([k, label]) => `<label class="check"><input type="checkbox" name="f${k}" ${(t.flags || '').includes(k) ? 'checked' : ''}> <b class="flag">${k}</b> ${label}</label>`).join('')}</fieldset>
          <p class="form-err" role="alert"></p>
          <div class="btn-row">
            <button class="btn go" name="add">${editing >= 0 ? 'Save changes' : 'Add to my tools'}</button>
            <button class="btn" type="button" data-suggest-form>Suggest to the site ↗</button>
            ${editing >= 0 ? '<button class="btn" type="button" data-cancel>Cancel</button>' : ''}
          </div>
          <p class="muted small">Suggesting opens a pre-filled GitHub issue (free GitHub account needed). The site owner reviews each one and can add it for everyone.</p>
        </form>
        ${l.length ? `<ul class="mine-list">${l.map((x, i) => `<li>
          <div><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a>${x.flags ? [...x.flags].map((f) => `<b class="flag">${esc(f)}</b>`).join('') : ''}<span>${esc(x.desc || x.url)}</span></div>
          <div class="row-btns"><button class="link-btn" data-edit="${i}">Edit</button><button class="link-btn" data-suggest="${i}">Suggest</button><button class="link-btn danger-text" data-del="${i}">Delete</button></div></li>`).join('')}</ul>` : ''}
      </div>`;
  }
  function readForm(f) {
    return {
      name: f.elements.name.value.trim(), url: f.elements.url.value.trim(), desc: f.elements.desc.value.trim(), cat: f.elements.cat.value,
      flags: FLAGS.map(([k]) => k).filter((k) => f.elements['f' + k].checked).join('')
    };
  }
  function check(t, f) {
    const err = $('.form-err', f);
    err.textContent = '';
    if (!t.name) { err.textContent = 'Give the tool a name.'; f.elements.name.focus(); return false; }
    if (!validUrl(t.url)) { err.textContent = 'Enter a full link starting with https://'; f.elements.url.focus(); return false; }
    return true;
  }
  dlg.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, t = readForm(f);
    if (!check(t, f)) return;
    const l = list();
    const dupe = l.findIndex((x, i) => x.url === t.url && i !== editing);
    if (dupe >= 0) { $('.form-err', f).textContent = 'That link is already in your tools.'; return; }
    const existing = DS.findTool(t.url);
    if (editing >= 0) l[editing] = t; else l.unshift(t);
    save(l);
    if (editing < 0 && DS.award) DS.award('mytool', t.url);
    editing = -1;
    render();
    DS.toast(existing && !existing.mine ? `Added. Note: the directory already has this as “${existing.name}”.` : 'Added to ★ My Tools');
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    const l = list();
    if (b.hasAttribute('data-cancel')) { editing = -1; render(); }
    if (b.dataset.edit) { editing = +b.dataset.edit; render(); $('#mineF').elements.name.focus(); }
    if (b.dataset.del) { const t = l[+b.dataset.del]; if (confirm(`Delete “${t.name}” from your tools?`)) { l.splice(+b.dataset.del, 1); save(l); editing = -1; render(); } }
    const suggest = (t) => { window.open(suggestUrl(t), '_blank', 'noopener'); if (DS.award) DS.award('suggest', t.url); };
    if (b.dataset.suggest) suggest(l[+b.dataset.suggest]);
    if (b.hasAttribute('data-suggest-form')) { const f = $('#mineF'), t = readForm(f); if (check(t, f)) suggest(t); }
  });
  const open = () => { editing = -1; render(); dlg.showModal(); };
  $('#mineBtn').onclick = open;
  DS.openMyTools = open;
})();
