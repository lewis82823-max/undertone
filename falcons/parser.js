/* Falcons Watch: parses Liquipedia's rendered match tickers into plain match objects.
   Classic script with no imports. In the browser it defines window.FalconsParser; in Node,
   `import "./parser.js"` defines globalThis.FalconsParser. It handles both the older table
   ticker (infobox_matches_content) and the newer match-info cards. */
(function (root) {
  "use strict";

  var TEAM_RE = /falcons/i;

  function decode(s) {
    return String(s || "")
      .replace(/<[^>]*>/g, "")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
      .replace(/\s+/g, " ").trim();
  }

  // Cut the page into one chunk per match, using every known container class as a boundary.
  var START_RE = /<(?:table|div|tr)\b[^>]*class="[^"]*\b(?:infobox_matches_content|match-info|match-row|brkts-matchlist-match)\b(?![-\w])[^"]*"[^>]*>/gi;

  function chunks(html) {
    var idx = [], m;
    START_RE.lastIndex = 0;
    while ((m = START_RE.exec(html))) idx.push(m.index);
    var out = [];
    for (var i = 0; i < idx.length; i++) out.push(html.slice(idx[i], i + 1 < idx.length ? idx[i + 1] : Math.min(html.length, idx[i] + 12000)));
    return out;
  }

  function teamsIn(chunk) {
    var names = [], m;
    var pats = [
      /class="[^"]*\bteam-template-text\b[^"]*"[^>]*>\s*<a\b[^>]*title="([^"]+)"/gi,
      /class="[^"]*\bname\b[^"]*"[^>]*>\s*<a\b[^>]*title="([^"]+)"/gi,
      /class="[^"]*\bmatch-info-header-opponent\b[^"]*"[\s\S]*?<a\b[^>]*title="([^"]+)"/gi,
      /data-highlightingclass="([^"]+)"/gi
    ];
    for (var p = 0; p < pats.length && names.length < 2; p++) {
      pats[p].lastIndex = 0;
      while ((m = pats[p].exec(chunk))) {
        var n = decode(m[1]).replace(/\s*\(page does not exist\)$/i, "");
        if (n && names.indexOf(n) < 0) names.push(n);
      }
    }
    // Fallback for the old table: anchors inside team-left / team-right cells.
    if (names.length < 2) {
      ["team-left", "team-right"].forEach(function (side) {
        var r = new RegExp('class="[^"]*\\b' + side + '\\b[^"]*"[\\s\\S]*?title="([^"]+)"', "i");
        var mm = chunk.match(r);
        if (mm) { var n = decode(mm[1]); if (n && names.indexOf(n) < 0) names.push(n); }
      });
    }
    return names.filter(function (n) { return !/^(tbd|tba)$/i.test(n); }).slice(0, 2);
  }

  function attr(chunk, name) {
    var m = chunk.match(new RegExp(name + '="([^"]*)"', "i"));
    return m ? decode(m[1]) : "";
  }

  function tournamentIn(chunk) {
    var pats = [
      /match-info-tournament-name[\s\S]*?<a\b[^>]*href="([^"]*)"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
      /match-info-tournament[\s\S]*?<a\b[^>]*href="([^"]*)"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
      /tournament-text[^"]*"[^>]*>[\s\S]*?<a\b[^>]*href="([^"]*)"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
      /class="text-nowrap"[^>]*>\s*<a\b[^>]*href="([^"]*)"[^>]*title="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    ];
    for (var i = 0; i < pats.length; i++) {
      var m = chunk.match(pats[i]);
      if (m) {
        var text = decode(m[3]) || decode(m[2]);
        var href = m[1];
        if (href && href.charAt(0) === "/") href = "https://liquipedia.net" + href;
        return { name: text, page: decode(m[2]), url: href };
      }
    }
    return { name: "", page: "", url: "" };
  }

  function scoreIn(chunk) {
    // New cards: two scoreholder-score spans.
    var s = [], m, r = /match-info-header-scoreholder-score[^"]*"[^>]*>\s*([0-9]+)\s*</gi;
    while ((m = r.exec(chunk))) s.push(+m[1]);
    if (s.length >= 2) return [s[0], s[1]];
    // Old table: "2:1" inside the versus cell.
    m = chunk.match(/class="[^"]*\bversus\b[^"]*"[^>]*>[\s\S]{0,400}?\b(\d{1,2})\s*:\s*(\d{1,2})\b/i);
    if (m) return [+m[1], +m[2]];
    return null;
  }

  function streamsIn(chunk) {
    var out = [], m, r = /data-stream-([a-z0-9_-]+)="([^"]+)"/gi;
    while ((m = r.exec(chunk))) {
      var platform = m[1].toLowerCase(), id = decode(m[2]);
      if (!id) continue;
      var url = "https://liquipedia.net/counterstrike/Special:Stream/" + platform + "/" + encodeURIComponent(id);
      if (platform === "twitch") url = "https://www.twitch.tv/" + encodeURIComponent(id);
      else if (platform === "kick") url = "https://kick.com/" + encodeURIComponent(id);
      else if (platform === "youtube") url = "https://www.youtube.com/@" + encodeURIComponent(id) + "/live";
      if (!out.some(function (x) { return x.url === url; })) out.push({ platform: platform, channel: id, url: url });
    }
    return out;
  }

  function parse(html) {
    var out = [], seen = {};
    chunks(String(html || "")).forEach(function (c) {
      var tsm = c.match(/data-timestamp="(\d{9,11})"/i);
      if (!tsm) return;
      var teams = teamsIn(c);
      var fi = -1;
      teams.forEach(function (t, i) { if (fi < 0 && TEAM_RE.test(t)) fi = i; });
      if (fi < 0) return; // not a Falcons match
      var opp = teams[1 - fi] || "TBD";
      var start = +tsm[1] * 1000;
      var fmt = (c.match(/\b(Bo\s?\d)\b/i) || [])[1] || "";
      var score = scoreIn(c);
      if (score && fi === 1) score = [score[1], score[0]]; // always [falcons, opponent]
      var finished = /data-finished="(?:finished|true)"/i.test(c) || /match-info[^"]*\bfinished\b/i.test(c);
      var key = start + "|" + opp.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      var t = tournamentIn(c);
      out.push({
        id: "m" + Math.floor(start / 1000) + "-" + opp.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        start: new Date(start).toISOString(),
        team: teams[fi],
        opponent: opp,
        format: fmt.replace(/\s/g, ""),
        tournament: t.name,
        tournamentUrl: t.url,
        score: score,
        finished: finished,
        streams: streamsIn(c)
      });
    });
    out.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    return out;
  }

  // Merge fresh results into an existing list: newer fields win, old entries are kept as history.
  function merge(oldList, freshLists, now) {
    now = now || Date.now();
    var map = {};
    (oldList || []).forEach(function (m) { map[m.id] = m; });
    freshLists.forEach(function (list) {
      (list || []).forEach(function (m) {
        var prev = map[m.id] || {};
        var next = Object.assign({}, prev, m);
        if (!m.score && prev.score) next.score = prev.score;
        if (!m.streams.length && prev.streams) next.streams = prev.streams;
        if (!m.tournament && prev.tournament) { next.tournament = prev.tournament; next.tournamentUrl = prev.tournamentUrl; }
        next.finished = !!(m.finished || prev.finished);
        map[m.id] = next;
      });
    });
    // Drop placeholder entries rescheduled away: a TBD opponent that never got filled in and is long past.
    var list = Object.keys(map).map(function (k) { return map[k]; }).filter(function (m) {
      return !(m.opponent === "TBD" && Date.parse(m.start) < now - 864e5);
    });
    list.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var past = list.filter(function (m) { return Date.parse(m.start) < now - 6 * 36e5; });
    var future = list.filter(function (m) { return Date.parse(m.start) >= now - 6 * 36e5; });
    return past.slice(-30).concat(future);
  }

  function durationMs(fmt) {
    var n = +(String(fmt || "").match(/\d/) || [3])[0];
    return (n <= 1 ? 1.5 : n <= 3 ? 3 : 5) * 36e5;
  }

  function icsDate(ms) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
  function icsText(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function fold(line) {
    var out = [];
    while (line.length > 74) { out.push(line.slice(0, 74)); line = " " + line.slice(74); }
    out.push(line);
    return out.join("\r\n");
  }

  // Build an iCalendar file. alarmMin = minutes before start for a reminder (0 = none).
  function ics(matches, opts) {
    opts = opts || {};
    var alarm = opts.alarmMin == null ? 15 : opts.alarmMin;
    var stamp = icsDate(Date.now());
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Falcons Watch//CS2 schedule//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "X-WR-CALNAME:" + icsText(opts.name || "Team Falcons CS2"), "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
    (matches || []).forEach(function (m) {
      var s = Date.parse(m.start);
      var title = "Falcons vs " + m.opponent + (m.format ? " (" + m.format + ")" : "");
      if (m.score) title += " — " + m.score[0] + ":" + m.score[1];
      var desc = [m.tournament, m.streams && m.streams.length ? "Watch: " + m.streams.map(function (x) { return x.url; }).join(" ") : "", "Liquipedia: https://liquipedia.net/counterstrike/Team_Falcons"].filter(Boolean).join("\n");
      L.push("BEGIN:VEVENT", "UID:" + m.id + "@falcons-watch", "DTSTAMP:" + stamp, "DTSTART:" + icsDate(s), "DTEND:" + icsDate(s + durationMs(m.format)),
        "SUMMARY:" + icsText(title), "DESCRIPTION:" + icsText(desc), "LOCATION:" + icsText(m.tournament || "Online"));
      if (m.tournamentUrl) L.push("URL:" + m.tournamentUrl);
      if (alarm > 0 && s > Date.now()) L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsText(title + " starts in " + alarm + " min"), "TRIGGER:-PT" + alarm + "M", "END:VALARM");
      L.push("END:VEVENT");
    });
    L.push("END:VCALENDAR");
    return L.map(fold).join("\r\n") + "\r\n";
  }

  root.FalconsParser = { parse: parse, merge: merge, decode: decode, ics: ics, durationMs: durationMs };
})(typeof window !== "undefined" ? window : globalThis);
