/* The Dark Side: account menu, sign-in dialogs, cookie banner and cookie settings. Loads last. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const AUTH = window.DS_AUTH, CONSENT = window.DS_CONSENT, STORE = window.DS_STORE;
  const me = AUTH.current();
  const cryptoOK = !!(window.crypto && crypto.subtle);

  /* ---------- header button ---------- */
  const btn = $('#acctBtn');
  const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  btn.innerHTML = me
    ? `<span class="avatar">${esc(initials(me.name))}</span><span class="acct-name">${esc(me.name)}</span>`
    : `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span class="acct-name">Sign in</span>`;
  btn.title = me ? `Signed in as ${me.name}` : 'Sign in or create a profile';

  /* ---------- menu ---------- */
  const menu = $('#acctMenu');
  const item = (act, label, cls) => `<button role="menuitem" data-act="${act}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
  menu.innerHTML = (me
    ? `<div class="menu-head"><span class="avatar lg">${esc(initials(me.name))}</span><div><b>${esc(me.name)}</b><span>Encrypted profile on this device</span></div></div>` +
      item('export', 'Export my data') + item('import', 'Import data') + item('password', 'Change password') + '<hr>' +
      item('cookies', 'Cookie settings') + item('signout', 'Sign out') + item('delete', 'Delete profile', 'danger')
    : `<div class="menu-head"><span class="avatar lg ghost">?</span><div><b>Guest</b><span>${CONSENT.memoryAllowed() ? 'Remembered on this device' : 'Not remembered after you leave'}</span></div></div>` +
      item('signin', 'Sign in') + item('create', 'Create a profile') + '<hr>' +
      item('export', 'Export my data') + item('import', 'Import data') + item('cookies', 'Cookie settings'));
  const closeMenu = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('button').focus();
  };
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); btn.focus(); } });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    closeMenu();
    ({ signin: () => openAuth('signin'), create: () => openAuth('create'), export: exportData, import: () => $('#importFile').click(),
      password: () => openPw('password'), delete: () => openPw('delete'), cookies: openCookies,
      signout: async () => { await AUTH.signOut(); location.reload(); } })[b.dataset.act]();
  });

  /* ---------- sign in / create dialog ---------- */
  const dlg = $('#authDlg');
  function openAuth(tab) {
    if (!cryptoOK) { DS.toast('Profiles need a secure (https) connection.'); return; }
    renderAuth(tab);
    dlg.showModal();
    const f = dlg.querySelector('input:not([type=checkbox])');
    if (f) f.focus();
  }
  function renderAuth(tab) {
    const list = AUTH.profiles();
    if (tab === 'signin' && !list.length) tab = 'create';
    const memNote = CONSENT.memoryAllowed() ? '' : ' (you have Memory cookies off, so this is the only way your work is kept)';
    dlg.innerHTML = `<div class="dlg-head"><h2>${tab === 'signin' ? 'Sign in' : 'Create a profile'}</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
      <div class="dlg-body">
        <div class="seg wide" role="tablist"><button type="button" role="tab" data-tab="signin" aria-selected="${tab === 'signin'}">Sign in</button><button type="button" role="tab" data-tab="create" aria-selected="${tab === 'create'}">Create profile</button></div>
        ${tab === 'signin' ? `
        <form id="authForm" class="stack">
          ${list.length ? `<div class="prof-list">${list.map((p) => `<button type="button" class="prof" data-name="${esc(p.name)}"><span class="avatar">${esc(initials(p.name))}</span>${esc(p.name)}</button>`).join('')}</div>` : ''}
          <label><span>Profile name</span><input name="name" autocomplete="username" required></label>
          <label><span>Password</span><input name="pw" type="password" autocomplete="current-password" required></label>
          <label class="check"><input type="checkbox" name="remember"> Keep me signed in on this device for 30 days</label>
          <p class="form-err" role="alert"></p>
          <button class="btn go big">Sign in</button>
        </form>` : `
        <form id="authForm" class="stack">
          <p class="muted small">Your favourites, open folders, case notes and settings are saved under this profile, encrypted with your password${memNote}. Profiles live only on this device: use Export / Import to move one.</p>
          <label><span>Profile name</span><input name="name" autocomplete="username" maxlength="32" required></label>
          <label><span>Password (8+ characters)</span><input name="pw" type="password" autocomplete="new-password" minlength="8" required></label>
          <label><span>Confirm password</span><input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
          <label class="check"><input type="checkbox" name="bring" checked> Bring over what I've saved as a guest</label>
          <label class="check"><input type="checkbox" name="remember"> Keep me signed in on this device for 30 days</label>
          <p class="warn small">There is no password reset. Your data is encrypted with the password, so if you forget it, nobody can recover the profile.</p>
          <p class="form-err" role="alert"></p>
          <button class="btn go big">Create profile</button>
        </form>`}
      </div>`;
  }
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    const t = e.target.closest('[data-tab]');
    if (t) { renderAuth(t.dataset.tab); const f = dlg.querySelector('input:not([type=checkbox])'); if (f) f.focus(); return; }
    const p = e.target.closest('.prof');
    if (p) { dlg.querySelector('[name=name]').value = p.dataset.name; dlg.querySelector('[name=pw]').focus(); }
  });
  dlg.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.form-err'), go = f.querySelector('.btn.go');
    const v = (n) => (f.elements[n] ? f.elements[n].value : '');
    const c = (n) => !!(f.elements[n] && f.elements[n].checked);
    err.textContent = '';
    if (f.elements.pw2 && v('pw') !== v('pw2')) { err.textContent = 'The passwords don’t match.'; return; }
    const label = go.textContent;
    go.disabled = true; go.textContent = f.elements.pw2 ? 'Creating…' : 'Unlocking…';
    try {
      if (f.elements.pw2) await AUTH.create(v('name'), v('pw'), { remember: c('remember'), bringGuest: c('bring') });
      else await AUTH.signIn(v('name'), v('pw'), { remember: c('remember') });
      location.reload();
    } catch (ex) {
      err.textContent = ex.message || 'Something went wrong.';
      go.disabled = false; go.textContent = label;
    }
  });

  /* ---------- change password / delete ---------- */
  const pwDlg = $('#pwDlg');
  function openPw(kind) {
    pwDlg.innerHTML = kind === 'password'
      ? `<div class="dlg-head"><h2>Change password</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
        <form class="dlg-body stack" data-kind="password">
          <label><span>Current password</span><input name="old" type="password" autocomplete="current-password" required></label>
          <label><span>New password (8+ characters)</span><input name="pw" type="password" autocomplete="new-password" minlength="8" required></label>
          <label><span>Confirm new password</span><input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
          <p class="form-err" role="alert"></p><button class="btn go big">Change password</button></form>`
      : `<div class="dlg-head"><h2>Delete profile</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
        <form class="dlg-body stack" data-kind="delete">
          <p>This permanently deletes <b>${esc(me.name)}</b> and everything saved in it from this device. Export your data first if you want to keep it.</p>
          <label><span>Password to confirm</span><input name="old" type="password" autocomplete="current-password" required></label>
          <p class="form-err" role="alert"></p><button class="btn big danger-solid">Delete forever</button></form>`;
    pwDlg.showModal();
    pwDlg.querySelector('input').focus();
  }
  pwDlg.addEventListener('click', (e) => { if (e.target === pwDlg || e.target.closest('[data-close]')) pwDlg.close(); });
  pwDlg.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.form-err'), b = f.querySelector('button.big');
    err.textContent = '';
    try {
      b.disabled = true;
      if (f.dataset.kind === 'password') {
        if (f.elements.pw.value !== f.elements.pw2.value) throw new Error('The new passwords don’t match.');
        await AUTH.changePassword(f.elements.old.value, f.elements.pw.value);
        pwDlg.close(); DS.toast('Password changed');
      } else {
        await AUTH.deleteProfile(f.elements.old.value);
        location.reload();
      }
    } catch (ex) { err.textContent = ex.message; b.disabled = false; }
  });

  /* ---------- export / import ---------- */
  function exportData() {
    const data = { app: 'the-dark-side', version: 1, exported: new Date().toISOString(), profile: me ? me.name : null, data: STORE.snapshot() };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `dark-side-${(me ? me.name : 'guest').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    DS.toast('Exported. This file is not encrypted, so keep it somewhere safe.');
  }
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (j.app !== 'the-dark-side' || typeof j.data !== 'object') throw new Error();
      if (!confirm(`Import data${j.profile ? ` from “${j.profile}”` : ''} into ${me ? 'your profile' : 'this guest session'}? Matching items (favourites, case notes, settings) will be replaced.`)) return;
      STORE.replaceAll(j.data);
      await AUTH.flush();
      location.reload();
    } catch (ex) { DS.toast('That file isn’t a Dark Side export.'); }
  });

  /* ---------- cookies ---------- */
  const bar = $('#cookieBar');
  const ckDlg = $('#cookieDlg');
  function openCookies() {
    const c = CONSENT.get();
    ckDlg.innerHTML = `<div class="dlg-head"><h2>Cookie settings</h2><button class="btn icon" data-close aria-label="Close">✕</button></div>
      <div class="dlg-body stack">
        <p class="muted small">The Dark Side has no ads, no analytics and no tracking. It uses a few cookies and browser storage only to make the site work and to remember things for you. Nothing is sent to a server.</p>
        <div class="ck-row"><div><b>Essential</b><span>Remembers your cookie choice, and which profile is signed in if you use one. Profiles you create are always saved, encrypted. Needed for the site to work.</span></div><span class="pill-on">Always on</span></div>
        <label class="ck-row"><div><b>Memory</b><span>Remembers your favourites, open folders, case notes, toolkit tab and background setting while you're not signed in. Turning this off deletes that guest data.</span></div><input type="checkbox" class="switch" id="ckMem" ${c && c.m ? 'checked' : ''}></label>
        <details class="ck-details"><summary>Exactly what's stored</summary>
          <ul>
            <li><code>ds_consent</code> cookie: your choice here (1 year)</li>
            <li><code>ds_session</code> cookie: the signed-in profile's ID (until you close the browser, or 30 days with “Keep me signed in”)</li>
            <li><code>dsx.profiles</code>: profile names and password checks (never the password)</li>
            <li><code>dsx.vault.*</code>: each profile's data, encrypted with AES-256</li>
            <li><code>dsx.key.*</code>: the unlock key, only while signed in</li>
            <li><code>darkside.*</code>: guest memory, only if Memory is on</li>
          </ul>
        </details>
        <div class="btn-row"><button class="btn go" id="ckSave">Save choices</button><button class="btn" id="ckAll">Accept all</button><button class="btn danger" id="ckWipe">Delete all data on this device</button></div>
      </div>`;
    ckDlg.showModal();
  }
  function decide(memory) {
    CONSENT.set(memory);
    bar.hidden = true;
    DS.toast(memory ? 'Memory on. Your work will be remembered on this device.' : 'Essential only. Guest work won’t be kept after you leave.');
  }
  ckDlg.addEventListener('click', (e) => {
    if (e.target === ckDlg || e.target.closest('[data-close]')) { ckDlg.close(); return; }
    if (e.target.closest('#ckSave')) { decide($('#ckMem').checked); ckDlg.close(); }
    if (e.target.closest('#ckAll')) { decide(true); ckDlg.close(); }
    if (e.target.closest('#ckWipe')) {
      if (!confirm('Delete every profile, saved item and cookie The Dark Side has stored on this device? This can’t be undone.')) return;
      CONSENT.wipeDevice();
      location.reload();
    }
  });
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ck]');
    if (!b) return;
    if (b.dataset.ck === 'manage') openCookies();
    else decide(b.dataset.ck === 'all');
  });
  $('#ckLink').onclick = openCookies;
  if (!CONSENT.get()) setTimeout(() => { bar.hidden = false; }, 400);

  /* welcome back */
  if (me && !sessionStorage.getItem('dsx.welcomed')) { try { sessionStorage.setItem('dsx.welcomed', '1'); } catch (e) { /* ignore */ } DS.toast(`Welcome back, ${me.name}`); }
})();
