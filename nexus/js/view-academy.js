/* NEXUS — Chess Academy (structured courses). */
(function () {
'use strict';
const NX = window.NX, S = window.Store, IC = window.IC;
const COURSES = window.COURSES;
const LEVEL_ORDER = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

NX.view('courses', (host) => {
  host.appendChild(NX.h(NX.pageHeader('Chess Academy', 'Courses', 'Structured lessons from your first moves to master-level strategy.')));
  const byLevel = {};
  COURSES.forEach(c => { (byLevel[c.level] = byLevel[c.level] || []).push(c); });
  const order = [...new Set([...LEVEL_ORDER, ...COURSES.map(c => c.level)])].filter(l => byLevel[l]);
  order.forEach(level => {
    host.appendChild(NX.h(`<div class="nav-sec" style="padding:18px 0 10px;font-size:11px">${NX.esc(level)}</div>`));
    host.appendChild(NX.h(`<div class="grid g3" data-level="${NX.esc(level)}">${byLevel[level].map(cardHTML).join('')}</div>`));
  });
  NX.on(host, 'click', '.gcard', (e, t) => NX.go('course:' + t.dataset.id));
});
function cardHTML(c) {
  const pct = S.courseProgress(c.id, c.lessons.length);
  return `<div class="gcard" data-id="${c.id}">
    <div class="row ac" style="gap:12px;margin-bottom:12px"><div class="ico" style="width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(145deg,${c.color}33,transparent);color:${c.color}">${IC(c.icon)}</div>
    <div style="flex:1"><h3 style="font-size:15px">${NX.esc(c.title)}</h3><div class="faint" style="font-size:11.5px">${c.lessons.length} lessons</div></div></div>
    <p style="font-size:12.5px;color:var(--muted)">${NX.esc(c.desc)}</p>
    <div class="track" style="margin-top:14px"><div class="fill" style="width:${pct}%;background:linear-gradient(90deg,${c.color},${NX.shade(c.color, 30)})"></div></div>
    <div class="foot" style="margin-top:8px">${pct === 100 ? IC('check') + ' Completed' : pct > 0 ? pct + '% complete' : IC('play') + ' Start course'}</div></div>`;
}

NX.view('course', (host, id) => {
  const c = window.courseById(id);
  if (!c) { host.innerHTML = `<div class="empty">${IC('courses')}<p>Course not found.</p></div>`; return; }
  const prog = S.state.courses[c.id] || { done: [] };
  let idx = 0; for (let i = 0; i < c.lessons.length; i++) if (!prog.done.includes(i)) { idx = i; break; }
  host.appendChild(NX.h(`<div class="row ac" style="margin-bottom:12px"><button class="btn sm ghost" id="cBack">${IC('back')} Academy</button></div>`));
  host.querySelector('#cBack').onclick = () => NX.go('courses');
  host.appendChild(NX.h(`<div class="ph"><div class="row ac" style="gap:8px"><span class="tag gold">${NX.esc(c.level)}</span><span class="chip">${c.lessons.length} lessons</span></div><h1 style="margin-top:8px">${NX.esc(c.title)}</h1><p>${NX.esc(c.desc)}</p></div>`));
  const layout = NX.h(`<div class="grid" style="grid-template-columns:260px 1fr;gap:22px;align-items:start">
    <div class="card" style="padding:12px"><div id="lessonNav" class="col" style="gap:4px"></div></div>
    <div class="card pad-lg" id="lessonPane"></div>
  </div>`);
  host.appendChild(layout);

  function renderNav() {
    const p = S.state.courses[c.id] || { done: [] };
    layout.querySelector('#lessonNav').innerHTML = c.lessons.map((l, i) => `<div class="nav ${i === idx ? 'on' : ''}" data-i="${i}" style="margin:0"><span style="width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;flex:none;background:${p.done.includes(i) ? 'var(--good)' : 'var(--panel3)'};color:${p.done.includes(i) ? '#07080b' : 'var(--faint)'}">${p.done.includes(i) ? '✓' : i + 1}</span><span style="font-size:13px">${NX.esc(l.title)}</span></div>`).join('');
  }
  function renderLesson() {
    const l = c.lessons[idx]; const p = S.state.courses[c.id] || { done: [] }; const doneL = p.done.includes(idx);
    layout.querySelector('#lessonPane').innerHTML = `<div class="fade"><div class="faint" style="font-size:12px;margin-bottom:6px">Lesson ${idx + 1} of ${c.lessons.length}</div>
      <h2 class="serif" style="font-size:23px;margin-bottom:14px">${NX.esc(l.title)}</h2>
      <p style="font-size:15px;line-height:1.7;color:var(--silver)">${NX.esc(l.body)}</p>
      <div class="row" style="gap:10px;margin-top:24px">
        <button class="btn" id="lPrev" ${idx === 0 ? 'disabled' : ''}>${IC('prev')} Previous</button>
        <button class="btn ${doneL ? 'ghost' : 'primary'}" id="lDone">${doneL ? IC('check') + ' Completed' : IC('check') + ' Mark complete'}</button>
        <div class="sp"></div>
        <button class="btn" id="lNext" ${idx === c.lessons.length - 1 ? 'disabled' : ''}>Next ${IC('next')}</button>
      </div></div>`;
    layout.querySelector('#lPrev').onclick = () => { if (idx > 0) { idx--; renderLesson(); renderNav(); } };
    layout.querySelector('#lNext').onclick = () => { if (idx < c.lessons.length - 1) { idx++; renderLesson(); renderNav(); } };
    layout.querySelector('#lDone').onclick = () => { S.completeLesson(c.id, idx); NX.sound.good(); NX.toast('Lesson complete', 'good'); if (idx < c.lessons.length - 1) { idx++; } renderLesson(); renderNav(); };
  }
  NX.on(layout, 'click', '#lessonNav .nav', (e, t) => { idx = +t.dataset.i; renderLesson(); renderNav(); });
  renderNav(); renderLesson();
});
})();
