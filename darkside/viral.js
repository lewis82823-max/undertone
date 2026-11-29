/* The Dark Side: Viral tab. Trending boards across platforms, trend tracking, and a viral-post checker. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const enc = encodeURIComponent;
  const google = (q) => 'https://www.google.com/search?q=' + enc(q);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

  /* ---------- trending boards ---------- */
  const BOARDS = [
    ['Search & news', 'SE', [
      ['Google Trends: trending now', 'https://trends.google.com/trending', 'Live searches spiking by country'],
      ['Google News: top stories', 'https://news.google.com/', 'Headlines everyone is covering'],
      ['Exploding Topics', 'https://explodingtopics.com/', 'Topics growing before they peak'],
      ['Wikipedia most read', 'https://pageviews.wmcloud.org/topviews/', 'What people are looking up today'],
      ['Ground News', 'https://ground.news/', 'Big stories and who is covering them']
    ]],
    ['X (Twitter)', 'X', [
      ['X Explore: trending', 'https://x.com/explore/tabs/trending', 'Official trending list (sign in)'],
      ['Trends24', 'https://trends24.in/', 'X trends by country, hour by hour'],
      ['GetDayTrends', 'https://getdaytrends.com/', 'X trends with tweet volumes']
    ]],
    ['TikTok', 'TT', [
      ['Creative Center: hashtags', 'https://ads.tiktok.com/business/creativecenter/trends/hashtag/pc/en', 'Fastest-growing hashtags'],
      ['Creative Center: songs', 'https://ads.tiktok.com/business/creativecenter/inspiration/popular/music/pc/en', 'Sounds going viral'],
      ['Exolyt', 'https://exolyt.com/', 'TikTok trend analytics']
    ]],
    ['Video & music', 'YT', [
      ['YouTube Charts', 'https://charts.youtube.com/', 'Top videos, songs and artists'],
      ['Twitch: live now', 'https://www.twitch.tv/directory', 'Biggest live streams'],
      ['Spotify Charts', 'https://charts.spotify.com/', 'Viral and top songs by country'],
      ['Social Blade', 'https://socialblade.com/', 'Channels growing fastest']
    ]],
    ['Communities', 'CM', [
      ['Reddit: popular', 'https://www.reddit.com/r/popular/', 'Front page of the internet'],
      ['Bluesky: explore', 'https://bsky.app/search', 'Trending topics on Bluesky'],
      ['Telegram: top channels', 'https://tgstat.com/ratings/channels', 'Biggest and fastest-growing channels'],
      ['Know Your Meme', 'https://knowyourmeme.com/', 'Where memes came from']
    ]],
    ['Tech', 'DV', [
      ['GitHub trending', 'https://github.com/trending', 'Repos blowing up today'],
      ['Hacker News', 'https://news.ycombinator.com/', 'Tech stories on the rise'],
      ['Product Hunt', 'https://www.producthunt.com/', 'New products launching today'],
      ['Downdetector', 'https://downdetector.com/', 'Outages people are talking about']
    ]]
  ];

  /* ---------- track a trend ---------- */
  function trackLinks(raw) {
    const q = raw.trim();
    const tag = q.replace(/^#/, '').replace(/\s+/g, '');
    const t = enc(tag), s = enc(q);
    return [
      ['Momentum', [
        ['Google Trends (past 7 days)', `https://trends.google.com/trends/explore?q=${s}&date=now%207-d`],
        ['Google Trends (past 5 years)', `https://trends.google.com/trends/explore?q=${s}&date=today%205-y`],
        ['Google News', `https://news.google.com/search?q=${s}`],
        ['Know Your Meme', `https://knowyourmeme.com/search?q=${s}`]
      ]],
      ['Latest posts', [
        ['X (latest)', `https://x.com/search?q=${s}&f=live`],
        ['TikTok hashtag', `https://www.tiktok.com/tag/${t}`],
        ['Instagram hashtag', `https://www.instagram.com/explore/tags/${t}/`],
        ['YouTube (newest first)', `https://www.youtube.com/results?search_query=${s}&sp=CAI%253D`],
        ['Reddit (newest)', `https://www.reddit.com/search/?q=${s}&sort=new`],
        ['Threads', `https://www.threads.net/search?q=${s}`],
        ['Bluesky', `https://bsky.app/search?q=${s}`],
        ['Telegram (TGStat)', `https://tgstat.com/search?q=${s}`]
      ]],
      ['Is it real?', [
        ['Fact-checks', google(`${q} (site:snopes.com OR site:politifact.com OR site:fullfact.org OR site:factcheck.afp.com OR site:reuters.com/fact-check OR site:apnews.com/ap-fact-check)`)],
        ['Google Fact Check Explorer', 'https://toolbox.google.com/factcheck/explorer'],
        ['Earliest mentions (Google, oldest results)', google(`"${q}" before:${new Date(Date.now() - 864e5 * 30).toISOString().slice(0, 10)}`)]
      ]]
    ];
  }

  /* ---------- viral post checker ---------- */
  const IG_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const fmt = (ms) => ({
    utc: new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    local: new Date(ms).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })
  });
  function parsePost(u) {
    let url;
    try { url = new URL(u); } catch (e) { return null; }
    const h = url.hostname.replace(/^(www|m|mobile|vm|vt)\./, '');
    const path = url.pathname;
    let m;
    if (/^(x|twitter)\.com$/.test(h) && (m = path.match(/^\/([^/]+)\/status(?:es)?\/(\d+)/))) {
      const id = BigInt(m[2]);
      return { platform: 'X', user: m[1], id: m[2], time: Number((id >> 22n) + 1288834974657n) };
    }
    if (h === 'tiktok.com' && (m = path.match(/^\/@([^/]+)\/(?:video|photo)\/(\d+)/))) {
      return { platform: 'TikTok', user: m[1], id: m[2], time: Number(BigInt(m[2]) >> 32n) * 1000 };
    }
    if (h === 'tiktok.com') return { platform: 'TikTok', short: true };
    if (h === 'instagram.com' && (m = path.match(/^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/))) {
      let id = 0n;
      for (const c of m[1].slice(0, 11)) { const i = IG_ALPHA.indexOf(c); if (i < 0) break; id = id * 64n + BigInt(i); }
      const time = Number((id >> 23n) + 1314220021721n);
      return { platform: 'Instagram', id: m[1], time: time > Date.UTC(2010, 0) && time < Date.now() + 864e5 ? time : null };
    }
    if (/^(youtube\.com|youtu\.be|music\.youtube\.com)$/.test(h)) {
      const vid = h === 'youtu.be' ? path.slice(1, 12) : (url.searchParams.get('v') || (path.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/) || [])[1]);
      if (vid) return { platform: 'YouTube', id: vid, thumbs: [`https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`] };
    }
    if (/reddit\.com$/.test(h) && (m = path.match(/^\/r\/([^/]+)\/comments\/([a-z0-9]+)/i))) {
      return { platform: 'Reddit', sub: m[1], id: m[2] };
    }
    if (h === 't.me' && (m = path.match(/^\/(?:s\/)?([^/]+)\/(\d+)/))) return { platform: 'Telegram', user: m[1], id: m[2] };
    if (/facebook\.com$|fb\.watch$/.test(h)) return { platform: 'Facebook' };
    if (h === 'threads.net' || h === 'threads.com') return { platform: 'Threads', user: (path.match(/^\/@([^/]+)/) || [])[1] };
    if (h === 'bsky.app' && (m = path.match(/^\/profile\/([^/]+)/))) return { platform: 'Bluesky', user: m[1] };
    return { platform: host(u) || 'Web page' };
  }

  function checkGroups(input, claim) {
    const v = input.trim();
    const isUrl = /^https?:\/\//i.test(v);
    const words = (claim || '').trim();
    const groups = [];
    const facts = [];
    let post = null;
    if (isUrl) {
      post = parsePost(v);
      facts.push(['Platform', post.platform]);
      if (post.user) facts.push(['Posted by', '@' + post.user.replace(/^@/, '')]);
      if (post.time) { const f = fmt(post.time); facts.push(['Posted (from the post ID)', f.utc], ['Your time', f.local]); }
      if (post.short) facts.push(['Note', 'Short TikTok links hide the video ID. Open it, then paste the full tiktok.com/@user/video/… link.']);
      if (post.platform === 'Facebook') facts.push(['Note', 'Facebook hides post dates from links. Hover the date on the post itself for the exact time.']);

      groups.push(['Save a copy now (posts get deleted)', [
        ['Wayback Machine: save now', `https://web.archive.org/save/${v}`],
        ['archive.today', `https://archive.ph/?url=${enc(v)}`],
        ['Ghostarchive', 'https://ghostarchive.org/'],
        ['Existing Wayback copies', `https://web.archive.org/web/*/${v}`]
      ]]);
      const media = [];
      if (post.thumbs) {
        post.thumbs.forEach((t, i) => {
          const label = i ? 'standard' : 'HD';
          media.push([`Google Lens: thumbnail (${label})`, `https://lens.google.com/uploadbyurl?url=${enc(t)}`]);
        });
        media.push(['TinEye: thumbnail', `https://tineye.com/search?url=${enc(post.thumbs[1])}`]);
        media.push(['Yandex: thumbnail', `https://yandex.com/images/search?rpt=imageview&url=${enc(post.thumbs[1])}`]);
        media.push(['YouTube Metadata (exact upload time)', 'https://mattw.io/youtube-metadata/']);
      }
      media.push(['InVID-WeVerify (keyframes from video)', 'https://www.invid-project.eu/tools-and-services/invid-verification-plugin/']);
      media.push(['Google Lens (upload a screenshot)', 'https://lens.google.com/']);
      media.push(['TinEye (oldest copies)', 'https://tineye.com/']);
      groups.push(['Is the picture or video old or reused?', media]);
      groups.push(['Who is sharing it', [
        ['X: posts linking to it', `https://x.com/search?q=${enc(v)}&f=live`],
        ['Reddit: posts linking to it', `https://www.reddit.com/search/?q=${enc('url:' + v)}`],
        ['Google: pages linking to it', google(`"${v}"`)]
      ].concat(post.platform === 'X' && post.id ? [['X: quotes of this post', `https://x.com/search?q=${enc('quoted_tweet_id:' + post.id)}&f=live`]] : [])
        .concat(post.platform === 'Reddit' ? [['Reveddit: removed comments', `https://www.reveddit.com/v/${enc(post.sub)}/comments/${enc(post.id)}/`]] : [])]);
    }
    const claimText = words || (!isUrl ? v : '');
    if (claimText) {
      groups.push(['Has it been fact-checked?', [
        ['Fact-check sites', google(`${claimText} (site:snopes.com OR site:politifact.com OR site:fullfact.org OR site:factcheck.afp.com OR site:reuters.com/fact-check OR site:apnews.com/ap-fact-check OR site:leadstories.com)`)],
        ['Google Fact Check Explorer', 'https://toolbox.google.com/factcheck/explorer'],
        ['Snopes', `https://www.snopes.com/search/?q=${enc(claimText)}`],
        ['PolitiFact', `https://www.politifact.com/search/?q=${enc(claimText)}`]
      ]]);
      groups.push(['Find the original source', [
        ['Google: exact wording', google(`"${claimText}"`)],
        ['Google News', `https://news.google.com/search?q=${enc(claimText)}`],
        ['X: top posts', `https://x.com/search?q=${enc(claimText)}&f=top`],
        ['Reddit', `https://www.reddit.com/search/?q=${enc(claimText)}&sort=new`]
      ]]);
    } else if (isUrl) {
      groups.push(['Has it been fact-checked?', [
        ['Google Fact Check Explorer', 'https://toolbox.google.com/factcheck/explorer'],
        ['Tip', '#claim']
      ]]);
    }
    return { groups, facts, post };
  }

  /* ---------- render ---------- */
  const pane = $('#pane-viral');
  pane.innerHTML = `<div class="wrap">
    <header class="sec-top"><h1 class="ttl"><i aria-hidden="true">03</i> Viral</h1><p class="lede">See what's trending across every major platform, follow any topic or hashtag everywhere at once, and check a viral post in minutes: when it was really posted, whether the picture is old, and whether it's already been debunked.</p></header>

    <div class="viral-top">
      <div class="card">
        <h2>Check a viral post</h2>
        <form id="vCheck" class="stack">
          <input id="vUrl" placeholder="Paste a post link (X, TikTok, Instagram, YouTube, Reddit…) or a claim" spellcheck="false" aria-label="Post link or claim">
          <input id="vClaim" placeholder="Optional: the claim in a few words, e.g. shark on flooded highway" aria-label="Claim in a few words">
          <button class="btn go">Check it</button>
        </form>
      </div>
      <div class="card">
        <h2>Track a trend everywhere</h2>
        <form id="vTrack" class="stack">
          <input id="vTag" placeholder="#hashtag, topic, name or sound" spellcheck="false" aria-label="Trend to track">
          <button class="btn go">Track it</button>
        </form>
        <div class="presets" id="vIdeas"></div>
      </div>
    </div>
    <div id="vOut"></div>

    <h2 class="sec">Trending now</h2>
    <p class="muted small sec-sub">Each board opens the platform's own live list in a new tab.</p>
    <div class="boards">${BOARDS.map(([name, icon, links]) => `<div class="card board"><div class="board-h"><span class="board-ic" aria-hidden="true">${icon}</span><h3>${esc(name)}</h3></div><ul>${links.map(([n, u, d]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer"><b>${esc(n)}</b><span>${esc(d)}</span></a></li>`).join('')}</ul></div>`).join('')}</div>

    <h2 class="sec">Before you share: the SIFT check</h2>
    <ol class="sift">
      <li><b>Stop.</b> Strong emotion is the hook. Pause before you repost.</li>
      <li><b>Investigate the source.</b> Who posted it first? Is the account new, anonymous, or known for this?</li>
      <li><b>Find better coverage.</b> Are trusted outlets or fact-checkers reporting the same thing?</li>
      <li><b>Trace it to the original.</b> Reverse-search the image or video. Old footage is the #1 trick in viral fakes.</li>
    </ol>
  </div>`;

  const out = $('#vOut');
  const linkList = (links) => `<ul>${links.map(([n, u]) => u === '#claim'
    ? '<li class="muted small tip">Add the claim in a few words above to search fact-check sites for it.</li>'
    : `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}<span>${esc(host(u))}</span></a></li>`).join('')}</ul>`;

  function showCheck() {
    const v = $('#vUrl').value.trim();
    if (!v) return;
    const { groups, facts, post } = checkGroups(v, $('#vClaim').value);
    out.innerHTML = `<div class="inv-head"><div><span class="type-pill">Viral check</span><code class="inv-val">${esc(v.length > 90 ? v.slice(0, 90) + '…' : v)}</code></div>
      <div class="inv-actions">${post && post.time ? `<button class="btn sm" data-tl="${post.time}">+ Add to timeline</button>` : ''}${post && post.user ? `<button class="btn sm" data-inv="${esc(post.user)}">Investigate @${esc(post.user)} →</button>` : ''}<button class="btn sm" data-case>+ Add to case</button></div></div>` +
      (facts.length ? `<dl class="facts">${facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>` : '') +
      `<div class="groups">${groups.map(([name, links]) => `<div class="card grp"><div class="grp-head"><h3>${esc(name)}</h3></div>${linkList(links)}</div>`).join('')}</div>`;
    if (DS.award) DS.award('viral_check', v);
    out._platform = post && post.platform ? post.platform + ' post' : 'Post';
    out._case = post && post.time ? `${v} (posted ${fmt(post.time).utc})` : v;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function showTrack(q) {
    if (!q.trim()) return;
    $('#vTag').value = q;
    out.innerHTML = `<div class="inv-head"><div><span class="type-pill">Trend</span><code class="inv-val">${esc(q)}</code></div><div class="inv-actions"><button class="btn sm" data-case>+ Add to case</button></div></div>` +
      `<div class="groups">${trackLinks(q).map(([name, links]) => `<div class="card grp"><div class="grp-head"><h3>${esc(name)}</h3></div>${linkList(links)}</div>`).join('')}</div>`;
    out._case = 'Trend: ' + q;
    if (DS.award) DS.award('trend', q);
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#vCheck').addEventListener('submit', (e) => { e.preventDefault(); showCheck(); });
  $('#vTrack').addEventListener('submit', (e) => { e.preventDefault(); showTrack($('#vTag').value); });
  out.addEventListener('click', (e) => {
    const inv = e.target.closest('[data-inv]');
    if (inv) { DS.investigate(inv.dataset.inv, 'username'); return; }
    if (e.target.closest('[data-case]')) { DS.addToCase(out._case, 'note'); DS.toast('Added to case notes'); }
    const tl = e.target.closest('[data-tl]');
    if (tl && DS.addToTimeline) { DS.addToTimeline(new Date(+tl.dataset.tl), `${out._platform || 'Post'} published`, $('#vUrl').value.trim()); DS.toast('Added to the case timeline'); }
  });
  const IDEAS = ['#fyp', 'AI', 'election', 'deepfake', 'earthquake'];
  $('#vIdeas').innerHTML = '<span class="muted small">Try:</span>' + IDEAS.map((i) => `<button class="chip" type="button" data-idea="${esc(i)}">${esc(i)}</button>`).join('');
  $('#vIdeas').addEventListener('click', (e) => { const b = e.target.closest('[data-idea]'); if (b) showTrack(b.dataset.idea); });

  Object.assign(DS, { parsePost });
})();
