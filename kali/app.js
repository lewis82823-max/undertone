(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DATA = window.KALI || [];
let cat = 'all', query = '';
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1600); }

/* theme */
try { const m = localStorage.getItem('kali.mode'); if (m) document.documentElement.dataset.mode = m; } catch (e) {}
if (!document.documentElement.dataset.mode) document.documentElement.dataset.mode = 'dark';
$('#themeBtn').addEventListener('click', () => {
  const m = document.documentElement.dataset.mode === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.mode = m;
  try { localStorage.setItem('kali.mode', m); } catch (e) {}
});

/* highlight search terms */
function hl(text, q) {
  text = esc(text);
  if (!q) return text;
  const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
  return text.replace(re, '<mark>$1</mark>');
}
function cmdHTML(c, note, q) {
  return `<div class="cmd"><pre><span class="prompt">$ </span>${hl(c, q)}</pre>` +
    (note ? `<span class="note">${hl(note, q)}</span>` : '') +
    `<button class="copy" type="button" data-cmd="${esc(c)}" title="Copy">⧉</button></div>`;
}

function matches(tool, q) {
  if (!q) return true;
  const hay = (tool.name + ' ' + tool.role + ' ' + tool.desc + ' ' + (tool.tags || []).join(' ') + ' ' +
    (tool.ex || []).map(e => e.c + ' ' + e.n).join(' ')).toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

function toolCard(t, q) {
  const ex = t.ex || [];
  const first = ex[0];
  const rest = ex.slice(1);
  return `<article class="tool">
    <div class="top"><h3>${hl(t.name, q)}</h3><span class="role">${esc(t.role)}</span></div>
    <p>${hl(t.desc, q)}</p>
    <div class="tags">${(t.tags || []).map(tg => `<span class="tag">${esc(tg)}</span>`).join('')}</div>
    ${first ? cmdHTML(first.c, first.n, q) : ''}
    ${rest.length ? `<button class="more" type="button">Show ${rest.length} more example${rest.length > 1 ? 's' : ''}</button>
      <div class="examples">${rest.map(e => cmdHTML(e.c, e.n, q)).join('')}</div>` : ''}
    ${t.learn ? `<div class="learn">📖 ${linkify(t.learn)}</div>` : ''}
  </article>`;
}
function linkify(s) {
  return esc(s).replace(/(https?:\/\/[^\s·]+)/g, u => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\//, '')}</a>`);
}

function render() {
  const q = query.trim();
  let total = 0;
  const groups = DATA.filter(g => cat === 'all' || g.id === cat).map(g => {
    const tools = g.tools.filter(t => matches(t, q));
    total += tools.length;
    if (!tools.length) return '';
    return `<section class="catgroup" id="cat-${g.id}">
      <h2><span class="emoji">${g.emoji}</span>${hl(g.name, q)}</h2>
      <p class="desc">${esc(g.desc)}</p>
      <div class="cards">${tools.map(t => toolCard(t, q)).join('')}</div>
    </section>`;
  }).join('');

  const wf = (cat === 'all' && !q && window.KALI_WORKFLOW) ? `
    <section class="catgroup">
      <h2><span class="emoji">🧗</span>A sensible order to work in</h2>
      <p class="desc">New to this? These tools fit together as a workflow. Always start with the first line.</p>
      <ol style="margin:0;padding-left:20px;color:var(--text);line-height:1.9">
        ${window.KALI_WORKFLOW.map(s => `<li>${esc(s)}</li>`).join('')}
      </ol>
    </section>` : '';

  $('#results').innerHTML = wf + (groups || `<div class="empty">No tools match “${esc(q)}”. Try a different word, or clear the search.</div>`);
  $('#count').textContent = q || cat !== 'all' ? total + ' tool' + (total === 1 ? '' : 's') : total + ' tools';
}

function renderCats() {
  const totalAll = DATA.reduce((a, g) => a + g.tools.length, 0);
  $('#cats').innerHTML = `<button class="${cat === 'all' ? 'on' : ''}" data-cat="all">All<span class="n">${totalAll}</span></button>` +
    DATA.map(g => `<button class="${cat === g.id ? 'on' : ''}" data-cat="${g.id}">${g.emoji} ${esc(g.name)}<span class="n">${g.tools.length}</span></button>`).join('');
}

/* events */
document.addEventListener('click', e => {
  const copy = e.target.closest('.copy');
  if (copy) {
    const txt = copy.dataset.cmd;
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => {
      copy.textContent = '✓'; copy.classList.add('ok'); toast('Copied');
      setTimeout(() => { copy.textContent = '⧉'; copy.classList.remove('ok'); }, 1200);
    }).catch(() => toast('Press Ctrl+C to copy'));
    return;
  }
  const more = e.target.closest('.more');
  if (more) { const t = more.closest('.tool'); t.classList.toggle('open'); more.textContent = t.classList.contains('open') ? 'Hide examples' : more.textContent.replace('Hide examples', 'Show more'); if (!t.classList.contains('open')) { const n = t.querySelectorAll('.examples .cmd').length; more.textContent = `Show ${n} more example${n > 1 ? 's' : ''}`; } return; }
  const cb = e.target.closest('#cats button');
  if (cb) { cat = cb.dataset.cat; renderCats(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
});

const qEl = $('#q');
qEl.addEventListener('input', () => { query = qEl.value; render(); });
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== qEl) { e.preventDefault(); qEl.focus(); }
  if (e.key === 'Escape' && document.activeElement === qEl) { qEl.value = ''; query = ''; render(); qEl.blur(); }
});

const totop = $('#totop');
window.addEventListener('scroll', () => { totop.hidden = window.scrollY < 500; });
totop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

renderCats();
render();
})();
