/* Falcons Watch: loads the schedule, renders it, counts down, and fires browser alerts. */
(function () {
  "use strict";
  var P = window.FalconsParser;
  var $ = function (id) { return document.getElementById(id); };
  var LIVE_API = "https://liquipedia.net/counterstrike/api.php?action=parse&format=json&formatversion=2&prop=text&origin=*&page=Team_Falcons";
  var POLL_MS = 5 * 60e3;
  var STALE_MS = 50 * 60e3;

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("fw." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("fw." + k, JSON.stringify(v)); } catch (e) {} }
  };

  var state = { matches: [], updated: null, source: "", error: "", loading: false };

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ms(m) { return Date.parse(m.start); }
  function endMs(m) { return ms(m) + P.durationMs(m.format); }
  function isLive(m, now) { return !m.finished && ms(m) <= now && now < endMs(m); }
  function isDone(m, now) { return m.finished || now >= endMs(m); }
  function initials(name) {
    var n = String(name || "?").replace(/^(team|esports?)\s+/i, "").replace(/\s+(esports?|gaming|team|club)$/i, "");
    var w = n.split(/[\s.-]+/).filter(Boolean);
    return (w.length > 1 ? w.slice(0, 3).map(function (x) { return x[0]; }).join("") : n.slice(0, 3)).toUpperCase();
  }
  var fmtTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  var fmtDay = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });
  var fmtShort = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  function dayLabel(t) {
    var d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
    var diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 864e5);
    return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : fmtDay.format(d);
  }
  function ago(t) {
    var s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return Math.round(s / 86400) + " d ago";
  }
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function gcalLink(m) {
    var f = function (t) { return new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent("Falcons vs " + m.opponent + (m.format ? " (" + m.format + ")" : "")) +
      "&dates=" + f(ms(m)) + "/" + f(endMs(m)) + "&details=" + encodeURIComponent((m.tournament || "") + (m.streams && m.streams[0] ? "\nWatch: " + m.streams[0].url : "")) +
      "&location=" + encodeURIComponent(m.tournament || "");
  }
  function downloadIcs(m) {
    var blob = new Blob([P.ics([m], { alarmMin: +store.get("lead", 15) })], { type: "text/calendar" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "falcons-vs-" + m.opponent.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function watchLinks(m, cls) {
    return (m.streams || []).slice(0, 3).map(function (s) {
      return '<a class="btn ' + cls + '" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.platform[0].toUpperCase() + s.platform.slice(1)) + " · " + esc(s.channel) + "</a>";
    }).join("");
  }

  // ---------- rendering ----------
  function pick(now) {
    var live = state.matches.filter(function (m) { return isLive(m, now); });
    var next = state.matches.filter(function (m) { return !isDone(m, now) && !isLive(m, now); });
    var done = state.matches.filter(function (m) { return isDone(m, now); }).reverse();
    return { live: live, next: next, done: done };
  }

  function renderHero(now) {
    var g = pick(now), hero = $("hero"), m = g.live[0] || g.next[0];
    hero.classList.toggle("live", !!g.live[0]);
    if (!m) {
      var last = g.done[0];
      hero.innerHTML = '<div class="hero-empty"><h1>' + (state.loading ? "Checking the schedule…" : "No Falcons match scheduled yet") + "</h1><p>" +
        (state.loading ? "" : "New matches show up here as soon as Liquipedia lists them." + (last ? " Last played: vs " + esc(last.opponent) + " on " + fmtShort.format(ms(last)) + "." : "")) + "</p></div>";
      document.title = "Falcons Watch";
      return;
    }
    var live = isLive(m, now);
    var t = ms(m), d = Math.max(0, t - now);
    var dd = Math.floor(d / 864e5), hh = Math.floor(d / 36e5) % 24, mm = Math.floor(d / 6e4) % 60, ss = Math.floor(d / 1e3) % 60;
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var score = m.score ? '<span class="score">' + m.score[0] + ":" + m.score[1] + "</span>" : "";
    hero.innerHTML =
      '<div class="eyebrow">' + (live ? '<span class="livepill">LIVE</span>' : "Next match") +
        (m.tournament ? '<span class="sep">·</span>' + (m.tournamentUrl ? '<a href="' + esc(m.tournamentUrl) + '" target="_blank" rel="noopener">' + esc(m.tournament) + "</a>" : "<span>" + esc(m.tournament) + "</span>") : "") +
        (m.format ? '<span class="sep">·</span><span>' + esc(m.format) + "</span>" : "") + "</div>" +
      '<div class="versus">' +
        '<div class="side-team"><span class="mono-badge flc">FLC</span><span class="tname">Team Falcons</span></div>' +
        '<div class="vs">' + (score || "VS") + "</div>" +
        '<div class="side-team r"><span class="mono-badge">' + esc(initials(m.opponent)) + '</span><span class="tname">' + esc(m.opponent) + "</span></div>" +
      "</div>" +
      (live ? "" : '<div class="countdown" aria-label="Time until start">' +
        (dd ? '<div class="cd-unit"><b>' + dd + "</b><span>days</span></div>" : "") +
        '<div class="cd-unit"><b>' + pad(hh) + '</b><span>hours</span></div><div class="cd-unit"><b>' + pad(mm) + '</b><span>min</span></div><div class="cd-unit"><b>' + pad(ss) + "</b><span>sec</span></div></div>") +
      '<div class="hero-foot"><div class="when">' + (live ? "Started at <b>" + fmtTime.format(t) + "</b> your time" : "<b>" + esc(dayLabel(t)) + "</b> at <b>" + fmtTime.format(t) + "</b> your time") + "</div>" +
        '<div class="btnrow">' + watchLinks(m, live ? "live" : "") +
          (live ? "" : '<button class="btn" data-ics="' + esc(m.id) + '">Add to calendar</button>') + "</div></div>";
    document.title = live ? "LIVE · Falcons vs " + m.opponent : (dd ? dd + "d " : "") + pad(hh) + ":" + pad(mm) + ":" + pad(ss) + " · Falcons vs " + m.opponent;
  }

  function renderLists(now) {
    var g = pick(now);
    var up = g.live.concat(g.next), html = "", lastDay = "";
    up.forEach(function (m) {
      var t = ms(m), day = dayLabel(t), live = isLive(m, now);
      if (day !== lastDay) { html += '<li class="day">' + esc(day) + "</li>"; lastDay = day; }
      html += '<li><div class="mrow"><div class="mtime">' + fmtTime.format(t) + "</div>" +
        '<div><div class="mopp">vs ' + esc(m.opponent) + (m.format ? '<span class="chip">' + esc(m.format) + "</span>" : "") + (live ? '<span class="chip live">LIVE</span>' : "") + "</div>" +
        '<div class="mmeta">' + (m.tournamentUrl ? '<a href="' + esc(m.tournamentUrl) + '" target="_blank" rel="noopener">' + esc(m.tournament) + "</a>" : esc(m.tournament || "")) + "</div></div>" +
        '<div class="mact">' + (live && m.streams && m.streams[0] ? '<a class="btn sm live" href="' + esc(m.streams[0].url) + '" target="_blank" rel="noopener">Watch</a>' :
          '<a class="btn sm" href="' + esc(gcalLink(m)) + '" target="_blank" rel="noopener" title="Add to Google Calendar">Google</a><button class="btn sm" data-ics="' + esc(m.id) + '" title="Download .ics">.ics</button>') + "</div></div></li>";
    });
    $("upcoming").innerHTML = html || '<li class="empty">' + (state.loading ? "Loading…" : "Nothing on the schedule right now.") + "</li>";

    var w = 0, l = 0, rh = "";
    g.done.slice(0, 12).forEach(function (m) {
      var s = m.score, r = s ? (s[0] > s[1] ? "w" : s[0] < s[1] ? "l" : "u") : "u";
      if (r === "w") w++; if (r === "l") l++;
      rh += '<li><div class="mrow"><span class="res ' + r + '">' + (r === "w" ? "W" : r === "l" ? "L" : "–") + "</span>" +
        '<div><div class="mopp">vs ' + esc(m.opponent) + '</div><div class="mmeta">' + fmtShort.format(ms(m)) + (m.tournament ? " · " + esc(m.tournament) : "") + "</div></div>" +
        '<span class="rscore">' + (s ? s[0] + ":" + s[1] : '<span class="muted small">—</span>') + "</span></div></li>";
    });
    $("recent").innerHTML = rh || '<li class="empty">No results recorded yet.</li>';
    $("record").textContent = w + l ? w + "W – " + l + "L" : "";
  }

  function renderStatus() {
    var dot = $("statusDot"), s = $("status");
    if (state.loading && !state.updated) { s.textContent = "Loading…"; dot.className = "dot"; return; }
    if (!state.updated) { s.textContent = state.error || "Waiting for the first schedule update"; dot.className = "dot warn"; return; }
    var stale = Date.now() - state.updated > 3 * 36e5;
    s.textContent = "Updated " + ago(state.updated) + (state.source ? " · " + state.source : "") + (state.error ? " · " + state.error : "");
    dot.className = "dot " + (stale ? "warn" : "on");
  }

  function renderAll() { var now = Date.now(); renderHero(now); renderLists(now); renderStatus(); }

  // ---------- data ----------
  function applyData(list, updated, source) {
    state.matches = P.merge(state.matches, [list]);
    if (updated && (!state.updated || updated > state.updated)) { state.updated = updated; state.source = source; }
    store.set("cache", { matches: state.matches, updated: state.updated, source: state.source });
  }

  function loadFile() {
    return fetch("data/matches.json?t=" + Math.floor(Date.now() / 60e3), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { applyData(j.matches || [], j.updated ? Date.parse(j.updated) : 0, "auto-updated feed"); });
  }

  // Direct browser fetch from Liquipedia, at most once per 10 minutes per browser (their API asks for light use).
  function loadLive(force) {
    var last = store.get("liveAt", 0);
    if (!force && Date.now() - last < 10 * 60e3) return Promise.resolve();
    store.set("liveAt", Date.now());
    return fetch(LIVE_API)
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) {
        if (j.error) throw new Error(j.error.info || "API error");
        var html = typeof j.parse.text === "string" ? j.parse.text : j.parse.text["*"];
        applyData(P.parse(html), Date.now(), "Liquipedia (live)");
      });
  }

  function refresh(force) {
    state.loading = true; $("refreshBtn").classList.add("spin"); renderAll();
    var errs = [];
    return loadFile().catch(function (e) { errs.push("feed unavailable"); })
      .then(function () {
        if (force || !state.updated || Date.now() - state.updated > STALE_MS) return loadLive(force).catch(function () { errs.push("Liquipedia unreachable"); });
      })
      .then(function () {
        state.loading = false; state.error = state.updated && errs.length < 2 ? "" : errs.join(", ");
        $("refreshBtn").classList.remove("spin"); renderAll(); checkAlerts();
      });
  }

  // ---------- alerts ----------
  function notifySupported() { return "Notification" in window; }
  function updateNotifyUI() {
    var on = store.get("notify", false), st = $("notifyStatus");
    $("notifyToggle").checked = on && notifySupported() && Notification.permission === "granted";
    st.className = "small";
    if (!notifySupported()) { st.textContent = "This browser doesn't support notifications. Use the calendar subscription instead."; st.className = "small warn"; $("notifyToggle").disabled = true; }
    else if (Notification.permission === "denied") { st.textContent = "Notifications are blocked for this site in your browser settings."; st.className = "small warn"; }
    else if ($("notifyToggle").checked) { st.textContent = "On. Keep this tab open (it can be in the background)."; }
    else st.textContent = "";
  }
  function fire(key, title, body, url) {
    var sent = store.get("sent", {});
    if (sent[key]) return;
    sent[key] = Date.now();
    Object.keys(sent).forEach(function (k) { if (Date.now() - sent[k] > 14 * 864e5) delete sent[k]; });
    store.set("sent", sent);
    try {
      var n = new Notification(title, { body: body, tag: key, icon: document.querySelector("link[rel=icon]").href });
      n.onclick = function () { window.focus(); if (url) window.open(url, "_blank", "noopener"); n.close(); };
    } catch (e) {}
    toast(title);
  }
  function checkAlerts() {
    if (!store.get("notify", false) || !notifySupported() || Notification.permission !== "granted") return;
    var now = Date.now(), lead = +store.get("lead", 15) * 60e3;
    state.matches.forEach(function (m) {
      var t = ms(m), url = m.streams && m.streams[0] ? m.streams[0].url : "";
      if (m.finished || m.opponent === "TBD") return;
      if (now >= t - lead && now < t) fire(m.id + ":soon", "Falcons vs " + m.opponent + " in " + Math.max(1, Math.round((t - now) / 60e3)) + " min", (m.tournament || "") + " · " + fmtTime.format(t), url);
      if (isLive(m, now) && now - t < 30 * 60e3) fire(m.id + ":live", "Falcons vs " + m.opponent + " is live", (m.tournament || "") + (url ? " · tap to watch" : ""), url);
    });
  }

  // ---------- setup ----------
  function setupCalendarLinks() {
    var abs = new URL("falcons.ics", location.href).href;
    var webcal = abs.replace(/^https?:/, "webcal:");
    $("webcalBtn").href = location.protocol === "https:" ? webcal : abs;
    $("gcalBtn").href = "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcal);
    $("copyIcs").addEventListener("click", function () {
      (navigator.clipboard ? navigator.clipboard.writeText(abs) : Promise.reject()).then(function () { toast("Calendar link copied"); }, function () { prompt("Calendar link:", abs); });
    });
  }

  function init() {
    var cached = store.get("cache", null);
    if (cached && cached.matches) { state.matches = cached.matches; state.updated = cached.updated; state.source = cached.source; }
    $("tzLabel").textContent = "Times in " + (Intl.DateTimeFormat().resolvedOptions().timeZone || "local time").replace(/_/g, " ");
    $("leadSel").value = String(store.get("lead", 15));
    setupCalendarLinks();
    updateNotifyUI();

    $("notifyToggle").addEventListener("change", function (e) {
      if (!e.target.checked) { store.set("notify", false); updateNotifyUI(); return; }
      Notification.requestPermission().then(function (p) {
        store.set("notify", p === "granted");
        updateNotifyUI();
        if (p === "granted") { toast("Alerts on"); checkAlerts(); }
      });
    });
    $("leadSel").addEventListener("change", function (e) { store.set("lead", +e.target.value); });
    $("refreshBtn").addEventListener("click", function () { refresh(true); });
    $("themeBtn").addEventListener("click", function () {
      var dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      var next = dark ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("fw.theme", next); } catch (e) {}
    });
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ics]");
      if (!b) return;
      var m = state.matches.find(function (x) { return x.id === b.getAttribute("data-ics"); });
      if (m) downloadIcs(m);
    });
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(false); });

    renderAll();
    refresh(false);
    setInterval(function () { renderHero(Date.now()); }, 1000);
    setInterval(function () { renderLists(Date.now()); renderStatus(); checkAlerts(); }, 30e3);
    setInterval(function () { refresh(false); }, POLL_MS);
  }

  init();
})();
