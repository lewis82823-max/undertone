/* The Dark Side: live intelligence. Pulls real data into Investigate results from free, keyless, CORS-enabled
   public sources. Each card fails on its own without breaking the rest. The visitor can pause it at any time. */
(function () {
  'use strict';
  const DS = window.DS, esc = DS.esc;
  const enc = encodeURIComponent;
  const cache = new Map();

  async function getJSON(url, opts = {}) {
    const key = (opts.method || 'GET') + url + (opts.body || '');
    if (cache.has(key)) return cache.get(key);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), opts.timeout || 15000);
    const p = fetch(url, { method: opts.method || 'GET', headers: opts.headers, body: opts.body, signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit' })
      .then(async (r) => {
        if (r.status === 404) { const e = new Error('Not found'); e.status = 404; throw e; }
        if (r.status === 429) throw new Error('The source is rate-limiting. Try again in a minute.');
        if (!r.ok) throw new Error('The source returned an error (' + r.status + ').');
        return r.json();
      })
      .catch((e) => { cache.delete(key); throw e.name === 'AbortError' ? new Error('The source took too long to answer.') : e; })
      .finally(() => clearTimeout(t));
    cache.set(key, p);
    return p;
  }

  const enabled = () => DS.store.get('live', true) !== false;
  const kv = (rows) => `<dl class="kv">${rows.filter((r) => r && r[1] != null && r[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const fmtDate = (d) => { const x = new Date(d); return isNaN(x) ? esc(d) : x.toISOString().slice(0, 10); };
  const ago = (d) => { const days = (Date.now() - new Date(d)) / 864e5; if (!isFinite(days)) return ''; return days < 1 ? 'today' : days < 60 ? Math.round(days) + ' days ago' : days < 730 ? Math.round(days / 30.4) + ' months ago' : (days / 365.25).toFixed(1) + ' years ago'; };

  /* ---------- DNS over HTTPS (Google Public DNS JSON API) ---------- */
  const DNS_T = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, CAA: 257 };
  async function dns(name, type) {
    const j = await getJSON(`https://dns.google/resolve?name=${enc(name)}&type=${type}`);
    return (j.Answer || []).filter((a) => a.type === DNS_T[type]).map((a) => String(a.data));
  }
  const unq = (s) => s.replace(/^"|"$/g, '').replace(/"\s*"/g, '');

  /* ---------- RDAP ---------- */
  function rdapEntity(j, role) {
    const e = (j.entities || []).find((x) => (x.roles || []).includes(role));
    if (!e) return '';
    const v = e.vcardArray && e.vcardArray[1];
    const fn = v && v.find((f) => f[0] === 'fn');
    return fn ? fn[3] : (e.handle || '');
  }
  const rdapEvent = (j, action) => { const e = (j.events || []).find((x) => x.eventAction === action); return e ? e.eventDate : ''; };

  /* ---------- card helpers ---------- */
  function cardsHtml(cards) {
    return cards.map(([id, title, src, srcUrl]) => `<section class="lv" id="lv-${id}" aria-busy="true"><h3><span>${esc(title)}</span><a href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">${esc(src)}</a></h3><p class="pend">Fetching…</p></section>`).join('');
  }
  function fill(root, id, html) { const el = root.querySelector('#lv-' + id); if (!el) return; el.removeAttribute('aria-busy'); el.querySelector('.pend, .err, .body') && el.querySelectorAll('.pend, .err, .body').forEach((x) => x.remove()); el.insertAdjacentHTML('beforeend', `<div class="body">${html}</div>`); }
  function fail(root, id, e) { const el = root.querySelector('#lv-' + id); if (!el) return; el.removeAttribute('aria-busy'); el.querySelectorAll('.pend, .body').forEach((x) => x.remove()); el.insertAdjacentHTML('beforeend', `<p class="err">${esc(e && e.status === 404 ? 'No record found.' : (e && e.message) || 'Unavailable right now.')}</p>`); }
  const run = (root, id, fn) => fn().then((h) => fill(root, id, h)).catch((e) => fail(root, id, e));

  /* ---------- per-type lookups ---------- */
  const DISPOSABLE = new Set('mailinator.com guerrillamail.com guerrillamail.net sharklasers.com 10minutemail.com temp-mail.org tempmail.com yopmail.com trashmail.com getnada.com dispostable.com maildrop.cc throwawaymail.com fakeinbox.com mintemail.com mohmal.com emailondeck.com tempmailo.com tempr.email discard.email spamgourmet.com mailnesia.com mytemp.email burnermail.io'.split(' '));
  const FREEMAIL = new Set('gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.de gmx.net web.de mail.com yandex.com yandex.ru mail.ru zoho.com tutanota.com tuta.io fastmail.com hey.com qq.com 163.com'.split(' '));

  const L = {};
  L.domain = (root, d) => {
    const cards = [
      ['dns', 'DNS records', 'Google DNS', `https://dns.google/query?name=${enc(d)}`],
      ['reg', 'Registration', 'RDAP', `https://lookup.icann.org/en/lookup?name=${enc(d)}`],
      ['host', 'Hosting', 'IPinfo', 'https://ipinfo.io/'],
      ['mail', 'Email security', 'DNS', `https://mxtoolbox.com/SuperTool.aspx?action=dmarc%3a${enc(d)}&run=toolpage`],
      ['subs', 'Subdomains from certificate logs', 'crt.sh', `https://crt.sh/?q=%25.${enc(d)}`],
      ['arch', 'Archive history', 'Wayback Machine', `https://web.archive.org/web/*/${enc(d)}`]
    ];
    root.innerHTML = cardsHtml(cards);
    run(root, 'dns', async () => {
      const types = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'CAA'];
      const res = await Promise.all(types.map((t) => dns(d, t).catch(() => [])));
      const rows = types.map((t, i) => [t, res[i].length ? res[i].map((x) => esc(t === 'TXT' ? unq(x) : x)).join('<br>') : null]);
      if (!rows.some((r) => r[1])) return '<p class="err">No DNS records. The domain may not exist or may not resolve.</p>';
      return kv(rows);
    });
    run(root, 'reg', async () => {
      const j = await getJSON(`https://rdap.org/domain/${enc(d)}`);
      const created = rdapEvent(j, 'registration'), expires = rdapEvent(j, 'expiration'), changed = rdapEvent(j, 'last changed');
      return kv([
        ['Registrar', esc(rdapEntity(j, 'registrar'))],
        ['Registered', created ? `${fmtDate(created)} <span class="muted">(${ago(created)})</span>` : null],
        ['Expires', expires ? fmtDate(expires) : null],
        ['Updated', changed ? fmtDate(changed) : null],
        ['Registrant', esc(rdapEntity(j, 'registrant')) || '<span class="muted">Redacted / private</span>'],
        ['Name servers', (j.nameservers || []).map((n) => esc((n.ldhName || '').toLowerCase())).join('<br>')],
        ['DNSSEC', j.secureDNS ? (j.secureDNS.delegationSigned ? 'Signed' : 'Not signed') : null],
        ['Status', (j.status || []).map(esc).join(', ')]
      ]);
    });
    run(root, 'host', async () => {
      const ips = await dns(d, 'A');
      if (!ips.length) return '<p class="err">No IPv4 address to look up.</p>';
      const j = await getJSON(`https://ipinfo.io/${enc(ips[0])}/json`);
      return kv([
        ['IP', `<button class="link-btn" data-inv="${esc(ips[0])}" data-type="ip">${esc(ips[0])}</button>${ips.length > 1 ? ` <span class="muted">+${ips.length - 1} more</span>` : ''}`],
        ['Network', esc(j.org || '')], ['Location', esc([j.city, j.region, j.country].filter(Boolean).join(', '))], ['Hostname', esc(j.hostname || '')]
      ]);
    });
    run(root, 'mail', async () => {
      const [mx, txt, dmarc] = await Promise.all([dns(d, 'MX').catch(() => []), dns(d, 'TXT').catch(() => []), dns('_dmarc.' + d, 'TXT').catch(() => [])]);
      const spf = txt.map(unq).find((t) => /^v=spf1/i.test(t));
      const dm = dmarc.map(unq).find((t) => /^v=DMARC1/i.test(t));
      const pol = dm && (dm.match(/;\s*p=(\w+)/i) || [])[1];
      const verdict = !mx.length ? ['No mail servers', 'muted'] : spf && pol && pol !== 'none' ? ['Protected against spoofing', 'st-ok'] : spf || dm ? ['Partly protected', 'st-warn'] : ['Spoofable: no SPF or DMARC', 'st-bad'];
      return `<p class="${verdict[1]}" style="margin:0 0 8px;font-weight:600">${esc(verdict[0])}</p>` + kv([
        ['MX', mx.length ? mx.map(esc).join('<br>') : 'None'], ['SPF', spf ? esc(spf) : 'Missing'], ['DMARC', dm ? esc(dm) : 'Missing']
      ]);
    });
    run(root, 'subs', async () => {
      const rows = await getJSON(`https://crt.sh/?q=${enc('%.' + d)}&output=json`, { timeout: 30000 });
      const names = new Set(); let first = null;
      (Array.isArray(rows) ? rows : []).forEach((r) => {
        String(r.name_value || '').split(/\s+/).forEach((n) => { n = n.toLowerCase().replace(/^\*\./, ''); if (n === d || n.endsWith('.' + d)) names.add(n); });
        if (r.not_before && (!first || r.not_before < first)) first = r.not_before;
      });
      const list = [...names].sort();
      if (!list.length) return '<p class="err">No certificates found.</p>';
      return `<p style="margin:0 0 6px"><span class="big">${list.length}</span> <span class="muted">unique names${first ? ` · first certificate ${fmtDate(first)}` : ''}</span></p>
        <ul>${list.slice(0, 300).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>${list.length > 300 ? `<p class="muted small">Showing 300 of ${list.length}.</p>` : ''}
        <div class="btn-row tight" style="margin-top:8px"><button class="btn sm" data-copy-list="${esc(list.join('\n'))}">Copy all</button><button class="btn sm" data-bulk="${esc(list.slice(0, 500).join('\n'))}">Bulk investigate</button></div>`;
    });
    run(root, 'arch', async () => {
      const [first, last] = await Promise.all([
        getJSON(`https://web.archive.org/cdx/search/cdx?url=${enc(d)}&output=json&limit=1&fl=timestamp`).catch(() => null),
        getJSON(`https://web.archive.org/cdx/search/cdx?url=${enc(d)}&output=json&limit=-1&fl=timestamp`).catch(() => null)
      ]);
      const ts = (j) => (Array.isArray(j) && j[1] ? j[1][0] : null);
      const f = ts(first), l = ts(last);
      const pretty = (t) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
      if (!f && !l) return '<p class="err">Never archived, or the archive is unavailable.</p>';
      return kv([
        ['First capture', f ? `<a class="link-btn" href="https://web.archive.org/web/${f}/${esc(d)}" target="_blank" rel="noopener noreferrer">${pretty(f)}</a> <span class="muted">(${ago(pretty(f))})</span>` : null],
        ['Latest capture', l ? `<a class="link-btn" href="https://web.archive.org/web/${l}/${esc(d)}" target="_blank" rel="noopener noreferrer">${pretty(l)}</a>` : null]
      ]);
    });
  };

  L.ip = (root, ip) => {
    const v4 = /^\d+\.\d+\.\d+\.\d+$/.test(ip);
    root.innerHTML = cardsHtml([
      ['geo', 'Location & network', 'IPinfo', `https://ipinfo.io/${enc(ip)}`],
      ['idb', 'Open ports & known vulnerabilities', 'Shodan InternetDB', `https://www.shodan.io/host/${enc(ip)}`],
      ['rdap', 'Registration', 'RDAP', `https://rdap.org/ip/${enc(ip)}`],
      ['ptr', 'Reverse DNS', 'Google DNS', 'https://dns.google/']
    ]);
    run(root, 'geo', async () => {
      const j = await getJSON(`https://ipinfo.io/${enc(ip)}/json`);
      if (j.bogon) return '<p class="err">Private or reserved address: it has no public owner.</p>';
      const map = j.loc ? `<a class="link-btn" href="https://www.openstreetmap.org/?mlat=${enc(j.loc.split(',')[0])}&mlon=${enc(j.loc.split(',')[1])}#map=10/${enc(j.loc.split(',')[0])}/${enc(j.loc.split(',')[1])}" target="_blank" rel="noopener noreferrer">${esc(j.loc)}</a>` : null;
      return kv([['Network', esc(j.org || '')], ['City', esc([j.city, j.region].filter(Boolean).join(', '))], ['Country', esc(j.country || '')], ['Coordinates', map], ['Timezone', esc(j.timezone || '')], ['Hostname', esc(j.hostname || '')]]) +
        '<p class="muted small" style="margin:8px 0 0">IP location is approximate, usually city-level, and often points at the ISP rather than the person.</p>';
    });
    run(root, 'idb', async () => {
      if (!v4) return '<p class="err">InternetDB covers IPv4 only.</p>';
      let j;
      try { j = await getJSON(`https://internetdb.shodan.io/${enc(ip)}`); } catch (e) { if (e.status === 404) return '<p class="err">Nothing exposed: no open ports seen recently.</p>'; throw e; }
      const vulns = j.vulns || [];
      return kv([
        ['Open ports', (j.ports || []).length ? `<span class="tagrow">${j.ports.map((p) => `<span class="tag">${esc(p)}</span>`).join('')}</span>` : 'None seen'],
        ['Hostnames', (j.hostnames || []).map(esc).join('<br>')],
        ['Tags', (j.tags || []).map(esc).join(', ')],
        ['Software', (j.cpes || []).slice(0, 8).map((c) => esc(c.replace(/^cpe:\/\w:/, ''))).join('<br>')],
        ['Known CVEs', vulns.length ? `<span class="tagrow">${vulns.slice(0, 20).map((v) => `<a class="tag hot" href="https://nvd.nist.gov/vuln/detail/${enc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>`).join('')}</span>${vulns.length > 20 ? ` <span class="muted">+${vulns.length - 20}</span>` : ''}` : 'None listed']
      ]);
    });
    run(root, 'rdap', async () => {
      const j = await getJSON(`https://rdap.org/ip/${enc(ip)}`);
      const cidr = (j.cidr0_cidrs || []).map((c) => (c.v4prefix || c.v6prefix) + '/' + c.length).join(', ');
      return kv([['Network name', esc(j.name || '')], ['Owner', esc(rdapEntity(j, 'registrant') || rdapEntity(j, 'administrative'))], ['Range', esc(cidr || [j.startAddress, j.endAddress].filter(Boolean).join(' – '))], ['Country', esc(j.country || '')], ['Abuse contact', esc(rdapEntity(j, 'abuse'))], ['Registered', rdapEvent(j, 'registration') ? fmtDate(rdapEvent(j, 'registration')) : null]]);
    });
    run(root, 'ptr', async () => {
      if (!v4) return '<p class="err">Shown for IPv4 only.</p>';
      const names = await dns(ip.split('.').reverse().join('.') + '.in-addr.arpa', 'PTR');
      return names.length ? kv([['PTR', names.map(esc).join('<br>')]]) : '<p class="err">No reverse DNS name.</p>';
    });
  };

  L.email = (root, em) => {
    const dom = em.split('@')[1].toLowerCase();
    root.innerHTML = cardsHtml([
      ['prov', 'Address check', 'offline', 'https://en.wikipedia.org/wiki/Disposable_email_address'],
      ['mx', 'Can it receive mail?', 'Google DNS', `https://mxtoolbox.com/SuperTool.aspx?action=mx%3a${enc(dom)}`]
    ]);
    run(root, 'prov', async () => kv([
      ['Domain', `<button class="link-btn" data-inv="${esc(dom)}" data-type="domain">${esc(dom)}</button>`],
      ['Provider type', DISPOSABLE.has(dom) ? '<span class="st-bad">Disposable / throwaway</span>' : FREEMAIL.has(dom) ? 'Free webmail (says little about the owner)' : 'Custom or organisation domain'],
      ['Gmail rule', /^(gmail|googlemail)\.com$/.test(dom) ? 'Dots and anything after + are ignored, so <code>' + esc(em.split('@')[0].replace(/\./g, '').replace(/\+.*/, '')) + '@gmail.com</code> is the same inbox' : null]
    ]));
    run(root, 'mx', async () => {
      const mx = await dns(dom, 'MX');
      return mx.length ? `<p class="st-ok" style="margin:0 0 6px;font-weight:600">Yes: ${mx.length} mail server${mx.length > 1 ? 's' : ''}</p>` + kv([['MX', mx.map(esc).join('<br>')]]) : '<p class="st-bad" style="margin:0;font-weight:600">No: the domain has no mail servers.</p>';
    });
  };

  L.username = (root, u) => {
    const name = u.replace(/^@/, '');
    root.innerHTML = cardsHtml([['gh', 'GitHub account', 'GitHub API', `https://github.com/${enc(name)}`]]);
    run(root, 'gh', async () => {
      let j;
      try { j = await getJSON(`https://api.github.com/users/${enc(name)}`); } catch (e) { if (e.status === 404) return '<p class="err">No GitHub account with this username.</p>'; throw e; }
      const repos = await getJSON(`https://api.github.com/users/${enc(name)}/repos?sort=updated&per_page=5`).catch(() => []);
      return `${j.avatar_url ? `<img class="avatar-img" src="${esc(j.avatar_url)}&s=112" alt="" referrerpolicy="no-referrer">` : ''}` + kv([
        ['Name', esc(j.name || '')], ['Bio', esc(j.bio || '')], ['Company', esc(j.company || '')], ['Location', esc(j.location || '')],
        ['Website', j.blog ? `<a class="link-btn" href="${esc(/^https?:/.test(j.blog) ? j.blog : 'https://' + j.blog)}" target="_blank" rel="noopener noreferrer nofollow">${esc(j.blog)}</a>` : null],
        ['X / Twitter', j.twitter_username ? `<button class="link-btn" data-inv="${esc(j.twitter_username)}" data-type="username">@${esc(j.twitter_username)}</button>` : null],
        ['Public email', j.email ? `<button class="link-btn" data-inv="${esc(j.email)}" data-type="email">${esc(j.email)}</button>` : null],
        ['Created', j.created_at ? `${fmtDate(j.created_at)} <span class="muted">(${ago(j.created_at)})</span>` : null],
        ['Activity', `${j.public_repos} repos · ${j.followers} followers · ${j.following} following`],
        ['Recent repos', Array.isArray(repos) && repos.length ? repos.map((r) => `<a class="link-btn" href="${esc(r.html_url)}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a>`).join(', ') : null]
      ]);
    });
  };

  L.url = (root, url) => {
    let host = ''; try { host = new URL(url).hostname; } catch (e) { /* ignore */ }
    root.innerHTML = cardsHtml([['wb', 'Archived copy of this exact page', 'Wayback Machine', `https://web.archive.org/web/*/${url}`], ['dns2', 'Where it’s hosted', 'Google DNS', 'https://dns.google/']]);
    run(root, 'wb', async () => {
      const j = await getJSON(`https://archive.org/wayback/available?url=${enc(url)}`);
      const c = j.archived_snapshots && j.archived_snapshots.closest;
      return c && c.available ? kv([['Closest copy', `<a class="link-btn" href="${esc(c.url.replace(/^http:/, 'https:'))}" target="_blank" rel="noopener noreferrer">${esc(c.timestamp.slice(0, 4) + '-' + c.timestamp.slice(4, 6) + '-' + c.timestamp.slice(6, 8))}</a>`], ['Status then', esc(c.status || '')]])
        : `<p class="err">Not archived yet. <a class="link-btn" href="https://web.archive.org/save/${esc(url)}" target="_blank" rel="noopener noreferrer">Save it now</a></p>`;
    });
    run(root, 'dns2', async () => {
      if (!host) return '<p class="err">Invalid link.</p>';
      const a = await dns(host, 'A');
      return kv([['Host', `<button class="link-btn" data-inv="${esc(host)}" data-type="domain">${esc(host)}</button>`], ['IP', a.length ? a.map((x) => `<button class="link-btn" data-inv="${esc(x)}" data-type="ip">${esc(x)}</button>`).join(' ') : 'Doesn’t resolve']]);
    });
  };
  L.image = L.url;

  L.btc = (root, a) => {
    root.innerHTML = cardsHtml([['btc', 'Wallet activity', 'mempool.space', `https://mempool.space/address/${enc(a)}`]]);
    run(root, 'btc', async () => {
      const j = await getJSON(`https://mempool.space/api/address/${enc(a)}`);
      const c = j.chain_stats || {}, m = j.mempool_stats || {};
      const bal = ((c.funded_txo_sum || 0) - (c.spent_txo_sum || 0)) / 1e8;
      return `<p style="margin:0 0 6px"><span class="big">${bal.toLocaleString(undefined, { maximumFractionDigits: 8 })} BTC</span></p>` + kv([
        ['Transactions', String((c.tx_count || 0) + (m.tx_count || 0))], ['Total received', ((c.funded_txo_sum || 0) / 1e8).toLocaleString(undefined, { maximumFractionDigits: 8 }) + ' BTC'], ['Total sent', ((c.spent_txo_sum || 0) / 1e8).toLocaleString(undefined, { maximumFractionDigits: 8 }) + ' BTC'], ['Unconfirmed', m.tx_count ? m.tx_count + ' pending' : 'None']
      ]);
    });
  };
  L.eth = (root, a) => {
    root.innerHTML = cardsHtml([['eth', 'Wallet on Ethereum mainnet', 'PublicNode RPC', `https://etherscan.io/address/${enc(a)}`]]);
    run(root, 'eth', async () => {
      const rpc = (method, params) => getJSON('https://ethereum-rpc.publicnode.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const [b, n, code] = await Promise.all([rpc('eth_getBalance', [a, 'latest']), rpc('eth_getTransactionCount', [a, 'latest']), rpc('eth_getCode', [a, 'latest'])]);
      const wei = BigInt(b.result || '0x0');
      const eth = Number(wei / 10n ** 12n) / 1e6;
      return `<p style="margin:0 0 6px"><span class="big">${eth.toLocaleString(undefined, { maximumFractionDigits: 6 })} ETH</span></p>` + kv([
        ['Sent transactions', String(parseInt(n.result || '0x0', 16))], ['Account type', code.result && code.result !== '0x' ? 'Smart contract' : 'Regular wallet (EOA)']
      ]) + '<p class="muted small" style="margin:8px 0 0">Tokens and other chains: open the explorers below.</p>';
    });
  };

  L.keyword = (root, q) => {
    root.innerHTML = cardsHtml([['wiki', 'Encyclopedia', 'Wikipedia', `https://en.wikipedia.org/w/index.php?search=${enc(q)}`], ['news', 'Latest news coverage', 'GDELT', `https://news.google.com/search?q=${enc(q)}`]]);
    run(root, 'wiki', async () => {
      const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=5&format=json&origin=*`);
      const r = (j.query && j.query.search) || [];
      return r.length ? `<ul>${r.map((x) => `<li><a class="link-btn" href="https://en.wikipedia.org/wiki/${enc(x.title.replace(/ /g, '_'))}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join('')}</ul>` : '<p class="err">No articles.</p>';
    });
    run(root, 'news', async () => {
      const j = await getJSON(`https://api.gdeltproject.org/api/v2/doc/doc?query=${enc('"' + q + '"')}&mode=artlist&maxrecords=8&format=json&sort=datedesc`);
      const arts = (j && j.articles) || [];
      return arts.length ? `<ul>${arts.map((a) => `<li><a class="link-btn" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(a.title || a.url)}</a> <span class="muted">${esc(a.domain || '')}</span></li>`).join('')}</ul>` : '<p class="err">No recent articles.</p>';
    });
  };

  L.phone = (root, p) => {
    root.innerHTML = cardsHtml([['ph', 'Number analysis', 'libphonenumber (offline)', 'https://github.com/catamphetamine/libphonenumber-js']]);
    run(root, 'ph', async () => {
      const lib = await DS.loadPhoneLib();
      const n = lib.parsePhoneNumberFromString(p.trim().startsWith('+') ? p : '+' + p.replace(/\D/g, ''));
      if (!n) return '<p class="err">Couldn’t parse it. Include the country code, e.g. +44.</p>';
      return DS.phoneFacts(n, lib);
    });
  };

  /* ---------- public entry ---------- */
  const SOURCES = { domain: 'Google DNS, RDAP, IPinfo, crt.sh, Wayback Machine', ip: 'IPinfo, Shodan InternetDB, RDAP, Google DNS', email: 'Google DNS', username: 'GitHub API', url: 'Wayback Machine, Google DNS', image: 'Wayback Machine, Google DNS', btc: 'mempool.space', eth: 'PublicNode', keyword: 'Wikipedia, GDELT', phone: 'none (runs on your device)' };
  DS.live = function (type, value, mount) {
    if (!L[type]) return;
    const box = document.createElement('section');
    box.className = 'live';
    box.setAttribute('aria-label', 'Live intelligence');
    if (!enabled() && type !== 'phone') {
      box.innerHTML = `<div class="live-h"><h2>Live intelligence: paused</h2><button class="btn sm" data-live-on>Turn on</button></div>`;
      mount.prepend(box);
      return;
    }
    box.innerHTML = `<div class="live-h"><h2>Live intelligence</h2><span class="muted small">Sources: ${esc(SOURCES[type])}${type === 'phone' ? '' : ' · your query is sent to them'} · <button class="link-btn" data-live-off>Pause</button></span></div><div class="live-grid"></div>`;
    mount.prepend(box);
    L[type](box.querySelector('.live-grid'), value);
  };
  document.addEventListener('click', (e) => {
    const on = e.target.closest('[data-live-on]'), off = e.target.closest('[data-live-off]');
    if (on || off) { DS.store.set('live', !!on); DS.toast(on ? 'Live intelligence on' : 'Live intelligence paused. Nothing is fetched until you turn it back on.'); const q = document.getElementById('invQ'); if (q && q.value && document.getElementById('invForm')) document.getElementById('invForm').requestSubmit(); return; }
    const inv = e.target.closest('.live [data-inv]');
    if (inv) { DS.investigate(inv.dataset.inv, inv.dataset.type); return; }
    const cp = e.target.closest('[data-copy-list]');
    if (cp) { DS.copy(cp.dataset.copyList, 'Copied'); return; }
    const bk = e.target.closest('[data-bulk]');
    if (bk && DS.openBulk) DS.openBulk(bk.dataset.bulk);
  });

  /* ---------- phone helpers shared with the Toolkit ---------- */
  let phonePromise = null;
  DS.loadPhoneLib = () => phonePromise || (phonePromise = new Promise((res, rej) => {
    if (window.libphonenumber) return res(window.libphonenumber);
    const s = document.createElement('script'); s.src = 'vendor/libphonenumber.js';
    s.onload = () => res(window.libphonenumber); s.onerror = () => { phonePromise = null; rej(new Error('Couldn’t load the phone library.')); };
    document.head.appendChild(s);
  }));
  const TYPES = { MOBILE: 'Mobile', FIXED_LINE: 'Landline', FIXED_LINE_OR_MOBILE: 'Landline or mobile', TOLL_FREE: 'Toll-free', PREMIUM_RATE: 'Premium rate', SHARED_COST: 'Shared cost', VOIP: 'VoIP (internet number)', PERSONAL_NUMBER: 'Personal number', PAGER: 'Pager', UAN: 'Company number', VOICEMAIL: 'Voicemail' };
  DS.phoneFacts = (n) => {
    let region = n.country || '';
    try { region = region ? `${new Intl.DisplayNames(['en'], { type: 'region' }).of(region)} (${region})` : (n.isValid() ? 'Non-geographic (e.g. satellite or international service)' : 'Unknown'); } catch (e) { /* keep code */ }
    const type = n.getType ? n.getType() : undefined;
    return kv([
      ['Valid', n.isValid() ? '<span class="st-ok">Yes</span>' : '<span class="st-bad">No: not a valid number for this country</span>'],
      ['Country', esc(region)], ['Line type', esc(TYPES[type] || (type ? type : 'Unknown'))],
      ['E.164', esc(n.number)], ['International', esc(n.formatInternational())], ['National', esc(n.formatNational())],
      ['Calling code', '+' + esc(n.countryCallingCode)]
    ]) + (type === 'VOIP' ? '<p class="warn small" style="margin:8px 0 0">VoIP numbers are easy to get anonymously and are common in scams.</p>' : '');
  };
})();
