/* The Dark Side: Investigate. Detects what a value is and builds pivot links for it. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;

  /* ---------- detection ---------- */
  const RE = {
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
    ipv4: /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/,
    ipv6: /^(?=.*:)[0-9a-f:]{2,39}$/i,
    url: /^https?:\/\/\S+$/i,
    image: /\.(jpe?g|png|gif|webp|bmp|avif|heic|tiff?)(\?.*)?$/i,
    hash: /^([a-f0-9]{32}|[a-f0-9]{40}|[a-f0-9]{64})$/i,
    eth: /^0x[a-fA-F0-9]{40}$/,
    btc: /^(bc1[02-9ac-hj-np-z]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/,
    tron: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
    sol: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
    domain: /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i,
    phone: /^\+?[\d\s().-]{7,20}$/,
    username: /^@?[\w.-]{2,40}$/
  };

  // undo common defanging: hxxp, [.] (.) {.} [dot] [@] [at]
  function refang(s) {
    return s.trim()
      .replace(/^hxxp/i, 'http').replace(/^fxp/i, 'ftp')
      .replace(/\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)/gi, '.')
      .replace(/\[@\]|\(@\)|\[at\]|\(at\)/gi, '@')
      .replace(/\[:\]/g, ':').replace(/\[\/\]/g, '/');
  }

  function detect(raw) {
    const v = refang(raw);
    if (!v) return null;
    if (RE.url.test(v)) return RE.image.test(v.split('#')[0]) ? 'image' : 'url';
    if (RE.email.test(v)) return 'email';
    if (RE.ipv4.test(v) || (RE.ipv6.test(v) && v.split(':').length > 2)) return 'ip';
    if (RE.eth.test(v)) return 'eth';
    if (RE.hash.test(v)) return 'hash';
    if (RE.btc.test(v) && !/^\d+$/.test(v)) return 'btc';
    if (RE.tron.test(v)) return 'tron';
    if (RE.phone.test(v) && v.replace(/\D/g, '').length >= 7) return 'phone';
    if (RE.domain.test(v.replace(/^www\./i, '')) && !/^\d+(\.\d+)+$/.test(v)) return 'domain';
    if (RE.sol.test(v) && /\d/.test(v) && /[A-Z]/.test(v) && /[a-z]/.test(v)) return 'sol';
    if (RE.username.test(v)) return 'username';
    return 'keyword';
  }

  const TYPE_LABEL = {
    username: 'Username', email: 'Email address', domain: 'Domain', ip: 'IP address', phone: 'Phone number',
    url: 'URL', image: 'Image URL', hash: 'File hash', btc: 'Bitcoin address', eth: 'Ethereum / EVM address',
    tron: 'Tron address', sol: 'Solana address', keyword: 'Name / keyword'
  };

  /* ---------- link templates ----------
     {q} = URI-encoded value, {r} = raw value. Groups render in order. */
  const G = (name, links) => ({ name, links });
  const google = (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q);
  const exactSearch = (v) => G('Search engines (exact match)', [
    ['Google', google(`"${v}"`)],
    ['Bing', 'https://www.bing.com/search?q=' + encodeURIComponent(`"${v}"`)],
    ['DuckDuckGo', 'https://duckduckgo.com/?q=' + encodeURIComponent(`"${v}"`)],
    ['Yandex', 'https://yandex.com/search/?text=' + encodeURIComponent(`"${v}"`)],
    ['Brave Search', 'https://search.brave.com/search?q=' + encodeURIComponent(`"${v}"`)]
  ]);
  const socialSearch = (v) => {
    const q = encodeURIComponent(v);
    return G('Social media mentions', [
      ['X (latest)', `https://x.com/search?q=${q}&f=live`],
      ['Reddit', `https://www.reddit.com/search/?q=${q}`],
      ['YouTube', `https://www.youtube.com/results?search_query=${q}`],
      ['TikTok', `https://www.tiktok.com/search?q=${q}`],
      ['Bluesky', `https://bsky.app/search?q=${q}`],
      ['Facebook', `https://www.facebook.com/search/top?q=${q}`],
      ['LinkedIn', `https://www.linkedin.com/search/results/all/?keywords=${q}`],
      ['Telegram (TGStat)', `https://tgstat.com/search?q=${q}`]
    ]);
  };

  const BUILD = {
    username(v) {
      const u = v.replace(/^@/, ''), q = encodeURIComponent(u);
      return [
        G('Profiles (open the ones that exist)', [
          ['GitHub', `https://github.com/${q}`], ['GitLab', `https://gitlab.com/${q}`],
          ['Reddit', `https://www.reddit.com/user/${q}`], ['X', `https://x.com/${q}`],
          ['Instagram', `https://www.instagram.com/${q}/`], ['Threads', `https://www.threads.net/@${q}`],
          ['TikTok', `https://www.tiktok.com/@${q}`], ['YouTube', `https://www.youtube.com/@${q}`],
          ['Twitch', `https://www.twitch.tv/${q}`], ['Telegram', `https://t.me/${q}`],
          ['Bluesky', `https://bsky.app/profile/${q}.bsky.social`], ['Mastodon (.social)', `https://mastodon.social/@${q}`],
          ['Snapchat', `https://www.snapchat.com/add/${q}`], ['Pinterest', `https://www.pinterest.com/${q}/`],
          ['Medium', `https://medium.com/@${q}`], ['SoundCloud', `https://soundcloud.com/${q}`],
          ['Vimeo', `https://vimeo.com/${q}`], ['Flickr', `https://www.flickr.com/people/${q}/`],
          ['Patreon', `https://www.patreon.com/${q}`], ['Linktree', `https://linktr.ee/${q}`],
          ['Keybase', `https://keybase.io/${q}`], ['Hacker News', `https://news.ycombinator.com/user?id=${q}`],
          ['Steam', `https://steamcommunity.com/id/${q}`], ['Chess.com', `https://www.chess.com/member/${q}`],
          ['Docker Hub', `https://hub.docker.com/u/${q}`], ['npm', `https://www.npmjs.com/~${q}`],
          ['Gravatar', `https://gravatar.com/${q}`]
        ]),
        G('Check hundreds of sites at once', [
          ['WhatsMyName', `https://whatsmyname.app/?q=${q}`],
          ['Namechk', 'https://namechk.com/'], ['Instant Username Search', 'https://instantusername.com/'],
          ['Sherlock (CLI)', 'https://github.com/sherlock-project/sherlock']
        ]),
        exactSearch(u),
        socialSearch(u)
      ];
    },
    email(v) {
      const q = encodeURIComponent(v), dom = v.split('@')[1];
      return [
        G('Breaches & leaks', [
          ['Have I Been Pwned', `https://haveibeenpwned.com/account/${q}`],
          ['Intelligence X', `https://intelx.io/?s=${q}`],
          ['DeHashed', `https://dehashed.com/search?query=${q}`],
          ['LeakCheck', 'https://leakcheck.io/']
        ]),
        G('Accounts & reputation', [
          ['Epieos', 'https://epieos.com/'], ['EmailRep', `https://emailrep.io/${q}`],
          ['Hunter verifier', 'https://hunter.io/email-verifier'],
          ['holehe (CLI)', 'https://github.com/megadose/holehe']
        ]),
        G('Who else uses this domain', [
          ['Hunter: domain emails', `https://hunter.io/search/${encodeURIComponent(dom)}`],
          ['Google: "@' + dom + '"', google(`"@${dom}"`)]
        ]),
        exactSearch(v),
        G('Documents & pastes', [
          ['Google: in documents', google(`"${v}" (filetype:pdf OR filetype:doc OR filetype:docx OR filetype:xls OR filetype:xlsx OR filetype:txt)`)],
          ['Google: on paste sites', google(`"${v}" (site:pastebin.com OR site:ghostbin.site OR site:rentry.co)`)],
          ['GitHub code', `https://github.com/search?q=${encodeURIComponent('"' + v + '"')}&type=code`]
        ])
      ];
    },
    domain(v) {
      const d = v.replace(/^www\./i, '').toLowerCase(), q = encodeURIComponent(d);
      return [
        G('Whois & registration', [
          ['ICANN Lookup', `https://lookup.icann.org/en/lookup?name=${q}`],
          ['who.is', `https://who.is/whois/${q}`],
          ['DomainTools', `https://whois.domaintools.com/${q}`],
          ['Whoxy', `https://www.whoxy.com/${q}`]
        ]),
        G('DNS & hosting', [
          ['Google Dig (all records)', `https://toolbox.googleapps.com/apps/dig/#ANY/${q}`],
          ['MXToolbox MX', `https://mxtoolbox.com/SuperTool.aspx?action=mx%3a${q}&run=toolpage`],
          ['SecurityTrails', `https://securitytrails.com/domain/${q}/dns`],
          ['Robtex', `https://www.robtex.com/dns-lookup/${q}`],
          ['DNSViz', `https://dnsviz.net/d/${q}/analyze/`],
          ['Other sites on the same IP', `https://viewdns.info/reverseip/?host=${q}&t=1`]
        ]),
        G('Subdomains & certificates', [
          ['crt.sh', `https://crt.sh/?q=%25.${q}`],
          ['Censys', `https://search.censys.io/search?resource=hosts&q=${q}`],
          ['Shodan', `https://www.shodan.io/search?query=hostname%3A${q}`],
          ['Google: subdomains', google(`site:*.${d} -site:www.${d}`)]
        ]),
        G('Reputation & scans', [
          ['VirusTotal', `https://www.virustotal.com/gui/domain/${q}`],
          ['urlscan.io', `https://urlscan.io/domain/${q}`],
          ['AlienVault OTX', `https://otx.alienvault.com/indicator/domain/${q}`],
          ['URLVoid', `https://www.urlvoid.com/scan/${q}/`],
          ['Cisco Talos', `https://talosintelligence.com/reputation_center/lookup?search=${q}`],
          ['Google Safe Browsing', `https://transparencyreport.google.com/safe-browsing/search?url=${q}`]
        ]),
        G('The site itself', [
          ['BuiltWith', `https://builtwith.com/${q}`],
          ['Similarweb', `https://www.similarweb.com/website/${q}/`],
          ['Netcraft', `https://sitereport.netcraft.com/?url=${encodeURIComponent('https://' + d)}`],
          ['SSL Labs', `https://www.ssllabs.com/ssltest/analyze.html?d=${q}`],
          ['Security Headers', `https://securityheaders.com/?q=${q}&followRedirects=on`],
          ['Lookalike domains (dnstwist)', 'https://dnstwist.it/']
        ]),
        G('History', [
          ['Wayback Machine', `https://web.archive.org/web/*/${d}*`],
          ['archive.today', `https://archive.ph/${d}`]
        ]),
        G('Google dorks', [
          ['Everything indexed', google(`site:${d}`)],
          ['Documents', google(`site:${d} (filetype:pdf OR filetype:docx OR filetype:xlsx OR filetype:pptx OR filetype:csv)`)],
          ['Email addresses', google(`"@${d}" -site:${d}`)],
          ['Mentions elsewhere', google(`"${d}" -site:${d}`)],
          ['Directory listings', google(`site:${d} intitle:"index of"`)],
          ['On paste sites', google(`"${d}" (site:pastebin.com OR site:rentry.co)`)],
          ['Emails at domain (Hunter)', `https://hunter.io/search/${q}`]
        ])
      ];
    },
    ip(v) {
      const q = encodeURIComponent(v);
      return [
        G('Owner & location', [
          ['IPinfo', `https://ipinfo.io/${q}`],
          ['Hurricane Electric BGP', `https://bgp.he.net/ip/${q}`],
          ['RIPEstat', `https://stat.ripe.net/${q}`],
          ['Spur (VPN / proxy?)', `https://spur.us/context/${q}`]
        ]),
        G('Open ports & services', [
          ['Shodan', `https://www.shodan.io/host/${q}`],
          ['Censys', `https://search.censys.io/hosts/${q}`],
          ['GreyNoise', `https://viz.greynoise.io/ip/${q}`]
        ]),
        G('Reputation', [
          ['AbuseIPDB', `https://www.abuseipdb.com/check/${q}`],
          ['VirusTotal', `https://www.virustotal.com/gui/ip-address/${q}`],
          ['AlienVault OTX', `https://otx.alienvault.com/indicator/ip/${q}`],
          ['Cisco Talos', `https://talosintelligence.com/reputation_center/lookup?search=${q}`],
          ['urlscan.io', `https://urlscan.io/ip/${q}`]
        ]),
        G('Related', [
          ['Domains on this IP', `https://viewdns.info/reverseip/?host=${q}&t=1`],
          ['Was it a Tor relay? (ExoneraTor)', `https://metrics.torproject.org/exonerator.html?ip=${q}`]
        ]),
        exactSearch(v)
      ];
    },
    phone(v) {
      const digits = v.replace(/\D/g, '');
      const intl = v.trim().startsWith('+') ? '+' + digits : digits;
      const variants = [...new Set([intl, digits, v.trim()])];
      return [
        G('Search engines (several formats)', [
          ['Google', google(variants.map((x) => `"${x}"`).join(' OR '))],
          ['Bing', 'https://www.bing.com/search?q=' + encodeURIComponent(variants.map((x) => `"${x}"`).join(' OR '))],
          ['DuckDuckGo', 'https://duckduckgo.com/?q=' + encodeURIComponent(`"${intl}"`)],
          ['Yandex', 'https://yandex.com/search/?text=' + encodeURIComponent(`"${intl}"`)]
        ]),
        G('Messaging apps', [
          ['WhatsApp chat', `https://wa.me/${digits}`],
          ['Telegram', `https://t.me/+${digits}`]
        ]),
        G('Carrier & spam reports', [
          ['Free Carrier Lookup', 'https://freecarrierlookup.com/'],
          ['Truecaller', 'https://www.truecaller.com/'],
          ['Google: spam / scam reports', google(`"${intl}" (scam OR spam OR fraud)`)],
          ['PhoneInfoga (CLI)', 'https://github.com/sundowndev/phoneinfoga']
        ])
      ];
    },
    url(v) {
      const q = encodeURIComponent(v);
      return [
        G('Is it safe?', [
          ['VirusTotal', `https://www.virustotal.com/gui/search/${encodeURIComponent(q)}`],
          ['Google Safe Browsing', `https://transparencyreport.google.com/safe-browsing/search?url=${q}`],
          ['urlscan.io (scan it)', 'https://urlscan.io/'],
          ['CheckPhish', 'https://checkphish.bolster.ai/'],
          ['Follow redirects (WhereGoes)', 'https://wheregoes.com/'],
          ['Open in a remote browser', 'https://www.browserling.com/']
        ]),
        G('Archives', [
          ['Wayback: all captures', `https://web.archive.org/web/*/${v}`],
          ['Wayback: save now', `https://web.archive.org/save/${v}`],
          ['archive.today', `https://archive.ph/newest/${v}`],
          ['Ghostarchive', 'https://ghostarchive.org/']
        ]),
        G('Who links to it', [
          ['Google: mentions', google(`"${v}"`)],
          ['X', `https://x.com/search?q=${q}&f=live`],
          ['Reddit', `https://www.reddit.com/search/?q=${q}`]
        ])
      ];
    },
    image(v) {
      const q = encodeURIComponent(v);
      return [
        G('Reverse image search (try them all, results differ a lot)', [
          ['Google Lens', `https://lens.google.com/uploadbyurl?url=${q}`],
          ['Bing Visual Search', `https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${q}`],
          ['Yandex Images', `https://yandex.com/images/search?rpt=imageview&url=${q}`],
          ['TinEye', `https://tineye.com/search?url=${q}`]
        ]),
        G('Metadata & forensics', [
          ["Jeffrey's EXIF viewer", `https://exif.regex.info/exif.cgi?imgurl=${q}`],
          ['FotoForensics', 'https://fotoforensics.com/'],
          ['Forensically', 'https://29a.ch/photo-forensics/'],
          ['Content Credentials', 'https://contentcredentials.org/verify']
        ])
      ].concat(BUILD.url(v));
    },
    hash(v) {
      const h = v.toLowerCase(), q = encodeURIComponent(h);
      const kind = { 32: 'md5', 40: 'sha1', 64: 'sha256' }[h.length];
      return [
        G('Malware databases', [
          ['VirusTotal', `https://www.virustotal.com/gui/file/${q}`],
          ['MalwareBazaar', `https://bazaar.abuse.ch/browse.php?search=${kind}%3A${q}`],
          ['Hybrid Analysis', `https://www.hybrid-analysis.com/search?query=${q}`],
          ['AlienVault OTX', `https://otx.alienvault.com/indicator/file/${q}`]
        ]),
        G('If it is a password hash', [
          ['CrackStation', 'https://crackstation.net/'],
          ['Hash Analyzer', 'https://www.tunnelsup.com/hash-analyzer/']
        ]),
        exactSearch(h)
      ];
    },
    btc(v) {
      const q = encodeURIComponent(v);
      return [
        G('Explorers', [
          ['mempool.space', `https://mempool.space/address/${q}`],
          ['Blockstream', `https://blockstream.info/address/${q}`],
          ['Blockchair', `https://blockchair.com/bitcoin/address/${q}`]
        ]),
        G('Attribution', [
          ['WalletExplorer', `https://www.walletexplorer.com/address/${q}`],
          ['Arkham', `https://intel.arkm.com/explorer/address/${q}`],
          ['Chainabuse reports', `https://www.chainabuse.com/address/${q}`]
        ]),
        exactSearch(v)
      ];
    },
    eth(v) {
      const q = encodeURIComponent(v);
      return [
        G('Explorers (same address works on every EVM chain)', [
          ['Etherscan', `https://etherscan.io/address/${q}`],
          ['BscScan', `https://bscscan.com/address/${q}`],
          ['Polygonscan', `https://polygonscan.com/address/${q}`],
          ['Blockchair', `https://blockchair.com/ethereum/address/${q}`]
        ]),
        G('Attribution', [
          ['Arkham', `https://intel.arkm.com/explorer/address/${q}`],
          ['DeBank', `https://debank.com/profile/${q}`],
          ['Chainabuse reports', `https://www.chainabuse.com/address/${q}`]
        ]),
        exactSearch(v)
      ];
    },
    tron(v) {
      const q = encodeURIComponent(v);
      return [
        G('Explorers & attribution', [
          ['Tronscan', `https://tronscan.org/#/address/${q}`],
          ['Arkham', `https://intel.arkm.com/explorer/address/${q}`],
          ['Chainabuse reports', `https://www.chainabuse.com/address/${q}`]
        ]),
        exactSearch(v)
      ];
    },
    sol(v) {
      const q = encodeURIComponent(v);
      return [
        G('Explorers & attribution', [
          ['Solscan', `https://solscan.io/account/${q}`],
          ['Arkham', `https://intel.arkm.com/explorer/address/${q}`],
          ['Chainabuse reports', `https://www.chainabuse.com/address/${q}`]
        ]),
        exactSearch(v)
      ];
    },
    keyword(v) {
      const q = encodeURIComponent(v);
      return [
        exactSearch(v),
        socialSearch(v),
        G('News & fact-checks', [
          ['Google News', `https://news.google.com/search?q=${q}`],
          ['Fact Check Explorer', 'https://toolbox.google.com/factcheck/explorer'],
          ['Wikipedia', `https://en.wikipedia.org/w/index.php?search=${q}`]
        ]),
        G('Companies, courts & sanctions', [
          ['OpenCorporates', `https://opencorporates.com/companies?q=${q}`],
          ['Companies House (UK)', `https://find-and-update.company-information.service.gov.uk/search?q=${q}`],
          ['OpenSanctions', `https://www.opensanctions.org/search/?q=${q}`],
          ['ICIJ Offshore Leaks', `https://offshoreleaks.icij.org/search?q=${q}`],
          ['CourtListener', `https://www.courtlistener.com/?q=${q}`],
          ['Google Scholar', `https://scholar.google.com/scholar?q=${q}`]
        ]),
        G('Documents', [
          ['Google: documents', google(`"${v}" (filetype:pdf OR filetype:docx OR filetype:xlsx OR filetype:pptx)`)],
          ['DocumentCloud', `https://www.documentcloud.org/app?q=${q}`]
        ])
      ];
    }
  };

  /* ---------- local facts (computed in the browser) ---------- */
  const CC = { 1: 'USA / Canada / Caribbean', 7: 'Russia / Kazakhstan', 20: 'Egypt', 27: 'South Africa', 30: 'Greece', 31: 'Netherlands', 32: 'Belgium', 33: 'France', 34: 'Spain', 36: 'Hungary', 39: 'Italy', 40: 'Romania', 41: 'Switzerland', 43: 'Austria', 44: 'United Kingdom', 45: 'Denmark', 46: 'Sweden', 47: 'Norway', 48: 'Poland', 49: 'Germany', 51: 'Peru', 52: 'Mexico', 53: 'Cuba', 54: 'Argentina', 55: 'Brazil', 56: 'Chile', 57: 'Colombia', 58: 'Venezuela', 60: 'Malaysia', 61: 'Australia', 62: 'Indonesia', 63: 'Philippines', 64: 'New Zealand', 65: 'Singapore', 66: 'Thailand', 81: 'Japan', 82: 'South Korea', 84: 'Vietnam', 86: 'China', 90: 'Turkey', 91: 'India', 92: 'Pakistan', 93: 'Afghanistan', 94: 'Sri Lanka', 95: 'Myanmar', 98: 'Iran', 212: 'Morocco', 213: 'Algeria', 216: 'Tunisia', 218: 'Libya', 233: 'Ghana', 234: 'Nigeria', 251: 'Ethiopia', 254: 'Kenya', 255: 'Tanzania', 256: 'Uganda', 351: 'Portugal', 352: 'Luxembourg', 353: 'Ireland', 354: 'Iceland', 355: 'Albania', 356: 'Malta', 357: 'Cyprus', 358: 'Finland', 359: 'Bulgaria', 370: 'Lithuania', 371: 'Latvia', 372: 'Estonia', 373: 'Moldova', 374: 'Armenia', 375: 'Belarus', 380: 'Ukraine', 381: 'Serbia', 385: 'Croatia', 386: 'Slovenia', 387: 'Bosnia and Herzegovina', 420: 'Czechia', 421: 'Slovakia', 852: 'Hong Kong', 853: 'Macau', 855: 'Cambodia', 880: 'Bangladesh', 886: 'Taiwan', 960: 'Maldives', 961: 'Lebanon', 962: 'Jordan', 963: 'Syria', 964: 'Iraq', 965: 'Kuwait', 966: 'Saudi Arabia', 967: 'Yemen', 968: 'Oman', 970: 'Palestine', 971: 'United Arab Emirates', 972: 'Israel', 973: 'Bahrain', 974: 'Qatar', 977: 'Nepal', 992: 'Tajikistan', 993: 'Turkmenistan', 994: 'Azerbaijan', 995: 'Georgia', 998: 'Uzbekistan' };

  function ipFacts(ip) {
    if (!RE.ipv4.test(ip)) return [['Version', 'IPv6']];
    const [a, b] = ip.split('.').map(Number);
    let kind = 'Public';
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) kind = 'Private (RFC 1918): only meaningful inside a local network';
    else if (a === 127) kind = 'Loopback: this computer';
    else if (a === 169 && b === 254) kind = 'Link-local';
    else if (a === 100 && b >= 64 && b <= 127) kind = 'Carrier-grade NAT (shared by many users)';
    else if (a >= 224 && a <= 239) kind = 'Multicast';
    else if (a >= 240) kind = 'Reserved';
    else if (a === 0) kind = 'Reserved ("this network")';
    return [['Version', 'IPv4'], ['Range', kind]];
  }

  function facts(type, v) {
    const f = [];
    if (type === 'ip') f.push(...ipFacts(v));
    if (type === 'email') {
      const [user, dom] = v.split('@');
      f.push(['Local part', user], ['Domain', dom]);
      if (/^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|aol|gmx|yandex|mail)\./i.test(dom)) f.push(['Provider', 'Free webmail: the domain says little about the owner']);
    }
    if (type === 'phone') {
      const d = v.replace(/\D/g, '');
      if (v.trim().startsWith('+') || d.length > 10) {
        let hit = null;
        for (let n = 3; n >= 1 && !hit; n--) if (CC[d.slice(0, n)]) hit = ['+' + d.slice(0, n), CC[d.slice(0, n)]];
        f.push(['Country code', hit ? `${hit[0]} · ${hit[1]}` : 'Unknown']);
      } else f.push(['Country code', 'None given. Add + and the country code for better results']);
      f.push(['Digits', d]);
    }
    if (type === 'hash') f.push(['Algorithm (by length)', { 32: 'MD5 (or NTLM)', 40: 'SHA-1', 64: 'SHA-256' }[v.length]]);
    if (type === 'url' || type === 'image') {
      try {
        const u = new URL(v);
        f.push(['Host', u.hostname]);
        if (u.pathname !== '/') f.push(['Path', decodeURIComponent(u.pathname)]);
        u.searchParams.forEach((val, key) => f.push(['?' + key, val]));
        if (u.hash) f.push(['Fragment', u.hash]);
      } catch (e) { /* ignore */ }
    }
    if (type === 'eth') f.push(['Chains', 'Same address on Ethereum, BNB Chain, Polygon, Arbitrum, Base and other EVM chains']);
    if (type === 'username' && v.startsWith('@')) f.push(['Note', 'Leading @ removed for profile links']);
    return f;
  }

  function pivots(type, v) {
    const p = [];
    if (type === 'email') {
      const [user, dom] = v.split('@');
      p.push(['username', user], ['domain', dom]);
    }
    if (type === 'url' || type === 'image') {
      try { p.push(['domain', new URL(v).hostname.replace(/^www\./, '')]); } catch (e) { /* ignore */ }
    }
    if (type === 'domain') p.push(['keyword', v.split('.').slice(-2, -1)[0]]);
    return p;
  }

  /* ---------- render ---------- */
  const out = $('#invOut');
  let current = null;

  function run(raw, forced) {
    const v0 = refang(raw || '');
    if (!v0) { out.innerHTML = ''; current = null; return; }
    const type = forced && forced !== 'auto' ? forced : detect(v0);
    const v = type === 'domain' ? v0.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : v0;
    current = { type, value: v };
    const groups = BUILD[type](v).filter((g) => g.links);
    const f = facts(type, v);
    const pv = pivots(type, v);
    const total = groups.reduce((s, g) => s + g.links.length, 0);
    out.innerHTML =
      `<div class="inv-head">
        <div><span class="type-pill">${esc(TYPE_LABEL[type])}</span><code class="inv-val">${esc(v)}</code>${v !== (raw || '').trim() ? '<span class="muted small"> (cleaned up)</span>' : ''}</div>
        <div class="inv-actions">
          <span class="muted small">${total} links</span>
          <button class="btn sm" data-act="case">+ Add to case</button>
          <button class="btn sm" data-act="copy">Copy all links</button>
          <button class="btn sm" data-act="share">Copy share link</button>
        </div>
      </div>` +
      (f.length ? `<dl class="facts">${f.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>` : '') +
      (pv.length ? `<div class="pivots"><span class="muted small">Pivot to:</span>${pv.map(([t, val]) => `<button class="chip" data-pivot-type="${t}" data-pivot="${esc(val)}">${esc(TYPE_LABEL[t])}: <b>${esc(val)}</b></button>`).join('')}</div>` : '') +
      `<div id="liveMount"></div><h2 class="sub">Search the web · ${total} ready-made searches</h2><div class="groups">${groups.map((g, gi) => `<div class="card grp"><div class="grp-head"><h2>${esc(g.name)}</h2><button class="link-btn" data-open="${gi}" title="Your browser may ask to allow pop-ups">Open all ${g.links.length}</button></div>` +
        `<ul>${g.links.map(([n, u]) => { let h = ''; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch (e) { /* ignore */ } return `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}<span>${esc(h)}</span></a></li>`; }).join('')}</ul></div>`).join('')}</div>`;
    out._groups = groups;
    if (DS.live) DS.live(type, v, out.querySelector('#liveMount'));
    try {
      const rec = (DS.store.get('recent', []) || []).filter((r) => !(r.v === v && r.t === type));
      rec.unshift({ v, t: type, at: Date.now() }); DS.store.set('recent', rec.slice(0, 15));
    } catch (e) { /* ignore */ }
    if (DS.award) DS.award('investigate', type + ':' + v, { type });
    $('#invType').value = forced || 'auto';
    $('#invType').options[0].textContent = 'Auto: ' + TYPE_LABEL[detect(v0)];
    if ($('#invQ').value !== raw) $('#invQ').value = raw;
  }

  out.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !current) return;
    if (b.dataset.pivot) { go(b.dataset.pivot, b.dataset.pivotType); return; }
    if (b.dataset.open) {
      const links = out._groups[+b.dataset.open].links;
      let blocked = 0;
      links.forEach(([, u]) => { const w = window.open(u, '_blank'); if (w) w.opener = null; else blocked++; });
      if (blocked === links.length && links.length > 1) DS.toast('Your browser blocked the pop-ups. Allow pop-ups for this site, or open links one by one.');
      return;
    }
    const act = b.dataset.act;
    if (act === 'case') { DS.addToCase(current.value, current.type); DS.toast('Added to case notes'); }
    if (act === 'copy') DS.copy(out._groups.map((g) => `## ${g.name}\n` + g.links.map(([n, u]) => `- ${n}: ${u}`).join('\n')).join('\n\n'), 'Links copied');
    if (act === 'share') DS.copy(location.href.split('#')[0] + '#investigate=' + encodeURIComponent(current.value), 'Share link copied');
  });

  function go(value, type) {
    $('#invQ').value = value;
    $('#invType').value = type || 'auto';
    run(value, type);
    history.replaceState(null, '', '#investigate=' + encodeURIComponent(value));
    DS.setMode && DS.setMode('investigate', true);
    $('#pane-investigate').scrollTop = 0;
  }

  $('#invForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#invQ').value;
    const t = $('#invType').value;
    run(v, t === 'auto' ? null : t);
    if (current) history.replaceState(null, '', '#investigate=' + encodeURIComponent(current.value));
  });
  $('#invQ').addEventListener('input', () => {
    const t = detect($('#invQ').value);
    $('#invType').options[0].textContent = t ? 'Auto: ' + TYPE_LABEL[t] : 'Auto-detect';
  });
  $('#invType').addEventListener('change', () => { if ($('#invQ').value.trim()) $('#invForm').requestSubmit(); });

  const EX = [['username', 'torvalds'], ['domain', 'example.com'], ['ip', '8.8.8.8'], ['email', 'someone@example.com'], ['phone', '+44 20 7946 0000'], ['eth', '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe'], ['keyword', 'Acme Holdings Ltd']];
  $('#invExamples').innerHTML = '<span class="muted small">Try:</span>' + EX.map(([t, v]) => `<button class="chip" data-ex="${esc(v)}" data-t="${t}">${esc(v)}</button>`).join('');
  $('#invExamples').addEventListener('click', (e) => { const b = e.target.closest('[data-ex]'); if (b) go(b.dataset.ex); });

  Object.assign(DS, { detect, refang, investigate: go, TYPE_LABEL });
})();
