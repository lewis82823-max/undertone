/* The Dark Side: Toolkit. Dork builder, decoder & hashes, IOC extractor, EXIF/GPS reader, time & ID decoder.
   Everything here runs locally; nothing is uploaded. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  let body = $('#kitBody'); // replaced on each tool switch so old listeners are dropped
  const enc = new TextEncoder(), dec = new TextDecoder();

  /* ================= helpers ================= */
  const awardT = {};
  // award once the visitor stops typing, so each keystroke isn't a new "target"
  const awardLater = (action, key, meta) => { clearTimeout(awardT[action]); awardT[action] = setTimeout(() => { if (DS.award) DS.award(action, key, meta); }, 1500); };
  const printable = (s) => {
    if (!s) return 0;
    const bad = (s.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F�]/g) || []).length;
    return 1 - bad / s.length;
  };
  const bytesToHex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

  function md5(bytes) {
    const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
    const len = bytes.length, nb = ((len + 8) >> 6) + 1, w = new Uint32Array(nb * 16);
    for (let i = 0; i < len; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8);
    w[len >> 2] |= 0x80 << ((len % 4) * 8);
    w[nb * 16 - 2] = (len * 8) >>> 0;
    w[nb * 16 - 1] = Math.floor(len / 0x20000000);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let o = 0; o < nb * 16; o += 16) {
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + w[o + g]) >>> 0;
        A = D; D = C; C = B;
        const s = S[(i >> 4) * 4 + (i % 4)];
        B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map((x) => [0, 8, 16, 24].map((s) => ((x >>> s) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }
  async function sha(alg, bytes) { return bytesToHex(new Uint8Array(await crypto.subtle.digest(alg, bytes))); }

  /* ================= 1. Dork builder ================= */
  const DORK_FIELDS = [
    ['all', 'All of these words', 'leaked report'],
    ['exact', 'This exact phrase', 'internal use only'],
    ['any', 'Any of these words', 'budget salary payroll'],
    ['none', 'None of these words', 'template sample'],
    ['site', 'Site or domain (site:)', 'example.com'],
    ['filetype', 'File type (filetype:)', ''],
    ['intitle', 'Words in the title (intitle:)', 'index of'],
    ['inurl', 'Words in the URL (inurl:)', 'admin'],
    ['intext', 'Words in the page text (intext:)', 'password'],
    ['after', 'Published after (after:)', ''],
    ['before', 'Published before (before:)', '']
  ];
  const FILETYPES = ['', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'log', 'sql', 'json', 'xml', 'kml', 'kmz', 'eml', 'msg'];
  const PRESETS = [
    ['Documents on a site', { site: 'example.com', any: '', filetype: 'pdf' }],
    ['Spreadsheets mentioning a name', { exact: 'Jane Example', filetype: 'xlsx' }],
    ['Open directory listings', { intitle: 'index of', all: 'parent directory', site: 'example.com' }],
    ['Pastes mentioning a term', { exact: 'example.com', site: 'pastebin.com' }],
    ['LinkedIn people at a company', { site: 'linkedin.com/in', exact: 'Example Ltd' }],
    ['Mentions, excluding own site', { exact: 'example.com', none: 'site:example.com' }],
    ['Google Drive / Docs shared links', { site: 'docs.google.com', exact: 'example' }],
    ['Map files (KML)', { filetype: 'kml', all: 'example' }]
  ];
  const quoteIf = (s) => (/\s/.test(s) && !/^".*"$/.test(s) ? `"${s}"` : s);
  function buildDork(v) {
    const p = [];
    if (v.all) p.push(v.all.trim());
    if (v.exact) p.push(`"${v.exact.trim().replace(/"/g, '')}"`);
    if (v.any) { const w = v.any.trim().split(/\s+/); p.push(w.length > 1 ? '(' + w.join(' OR ') + ')' : w[0]); }
    if (v.none) v.none.trim().split(/\s+/).forEach((w) => p.push('-' + w.replace(/^-/, '')));
    if (v.site) p.push('site:' + v.site.trim().replace(/^https?:\/\//, '').replace(/\/$/, ''));
    if (v.filetype) p.push('filetype:' + v.filetype);
    if (v.intitle) p.push('intitle:' + quoteIf(v.intitle.trim()));
    if (v.inurl) p.push('inurl:' + quoteIf(v.inurl.trim()));
    if (v.intext) p.push('intext:' + quoteIf(v.intext.trim()));
    if (v.after) p.push('after:' + v.after);
    if (v.before) p.push('before:' + v.before);
    return p.filter(Boolean).join(' ');
  }
  function kitDork() {
    body.innerHTML = `<div class="card">
      <p class="muted">Fill in any fields. The query updates as you type. Google supports every operator. Other engines support most of them.</p>
      <div class="presets"><span class="muted small">Presets:</span>${PRESETS.map((p, i) => `<button class="chip" data-preset="${i}">${esc(p[0])}</button>`).join('')}</div>
      <div class="form-grid">${DORK_FIELDS.map(([k, label, ph]) => `<label><span>${label}</span>${
        k === 'filetype' ? `<select data-k="${k}">${FILETYPES.map((f) => `<option value="${f}">${f || 'Any'}</option>`).join('')}</select>`
        : k === 'after' || k === 'before' ? `<input type="date" data-k="${k}">`
        : `<input data-k="${k}" placeholder="${esc(ph)}" spellcheck="false">`}</label>`).join('')}</div>
      <div class="query-out"><code id="dorkQ">Start typing above</code></div>
      <div class="btn-row">
        <button class="btn go" data-eng="google">Google</button>
        <button class="btn" data-eng="bing">Bing</button>
        <button class="btn" data-eng="ddg">DuckDuckGo</button>
        <button class="btn" data-eng="yandex">Yandex</button>
        <button class="btn" data-eng="brave">Brave</button>
        <button class="btn" id="dorkCopy">Copy query</button>
        <button class="btn" id="dorkClear">Clear</button>
      </div></div>`;
    const read = () => { const v = {}; body.querySelectorAll('[data-k]').forEach((el) => { v[el.dataset.k] = el.value; }); return v; };
    const upd = () => { const q = buildDork(read()); $('#dorkQ').textContent = q || 'Start typing above'; return q; };
    body.addEventListener('input', upd);
    body.querySelectorAll('[data-preset]').forEach((b) => b.onclick = () => {
      body.querySelectorAll('[data-k]').forEach((el) => { el.value = ''; });
      const p = PRESETS[+b.dataset.preset][1];
      Object.keys(p).forEach((k) => { body.querySelector(`[data-k="${k}"]`).value = p[k]; });
      upd();
    });
    const ENG = { google: 'https://www.google.com/search?q=', bing: 'https://www.bing.com/search?q=', ddg: 'https://duckduckgo.com/?q=', yandex: 'https://yandex.com/search/?text=', brave: 'https://search.brave.com/search?q=' };
    body.querySelectorAll('[data-eng]').forEach((b) => b.onclick = () => {
      const q = upd();
      if (!q) { DS.toast('Fill in at least one field'); return; }
      window.open(ENG[b.dataset.eng] + encodeURIComponent(q), '_blank', 'noopener');
      if (DS.award) DS.award('dork', q);
    });
    $('#dorkCopy').onclick = () => { const q = upd(); if (q) DS.copy(q, 'Query copied'); };
    $('#dorkClear').onclick = () => { body.querySelectorAll('[data-k]').forEach((el) => { el.value = ''; }); upd(); };
  }

  /* ================= 2. Decode & hash ================= */
  const b64dec = (s) => {
    let t = s.trim().replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    const bin = atob(t);
    return dec.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };
  const b64enc = (s) => { let bin = ''; enc.encode(s).forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const rot = (s, n) => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + n) % 26 + b); });
  const rot47 = (s) => s.replace(/[!-~]/g, (c) => String.fromCharCode(33 + (c.charCodeAt(0) + 14) % 94));
  const htmlDec = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
  const OPS = {
    'Base64 decode': b64dec,
    'Base64 encode': b64enc,
    'URL decode': (s) => decodeURIComponent(s.replace(/\+/g, ' ')),
    'URL encode': (s) => encodeURIComponent(s),
    'Hex decode': (s) => { const h = s.replace(/0x|\\x|[\s:,-]/gi, ''); if (!/^([0-9a-f]{2})+$/i.test(h)) throw 0; return dec.decode(Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16))); },
    'Hex encode': (s) => bytesToHex(enc.encode(s)),
    'Binary decode': (s) => { const b = s.replace(/[^01]/g, ''); if (!b || b.length % 8) throw 0; return dec.decode(Uint8Array.from(b.match(/.{8}/g), (x) => parseInt(x, 2))); },
    'Binary encode': (s) => [...enc.encode(s)].map((b) => b.toString(2).padStart(8, '0')).join(' '),
    'ROT13': (s) => rot(s, 13),
    'ROT47': rot47,
    'HTML entities decode': htmlDec,
    'HTML entities encode': (s) => s.replace(/[ -￿<>&"']/g, (c) => `&#${c.charCodeAt(0)};`),
    'Unicode escapes decode': (s) => s.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (m, a, b, c) => String.fromCodePoint(parseInt(a || b || c, 16))),
    'JWT decode': (s) => { const p = s.trim().split('.'); if (p.length < 2) throw 0; return 'Header:\n' + JSON.stringify(JSON.parse(b64dec(p[0])), null, 2) + '\n\nPayload:\n' + JSON.stringify(JSON.parse(b64dec(p[1])), null, 2) + '\n\n(Signature not verified)'; },
    'Reverse': (s) => [...s].reverse().join(''),
    'Defang': (s) => s.replace(/http/gi, 'hxxp').replace(/\./g, '[.]').replace(/@/g, '[@]'),
    'Refang': (s) => DS.refang(s)
  };
  const MAGIC = ['Base64 decode', 'Hex decode', 'Binary decode', 'URL decode', 'JWT decode', 'Unicode escapes decode', 'HTML entities decode', 'ROT13', 'ROT47'];
  function kitDecode() {
    body.innerHTML = `<div class="card">
      <div class="dec-top">
        <label class="grow"><span>Operation</span><select id="decOp"><option value="magic">✦ Magic: try every decoder</option><option value="hash">Hashes: MD5, SHA-1, SHA-256, SHA-512</option>${Object.keys(OPS).map((k) => `<option>${k}</option>`).join('')}</select></label>
        <button class="btn" id="decSwap" title="Use the output as the new input">↻ Output → input</button>
      </div>
      <div class="two">
        <label><span>Input</span><textarea id="decIn" spellcheck="false" placeholder="Paste text, Base64, hex, a JWT, a URL…"></textarea></label>
        <div><span class="lbl">Output</span><div id="decOut" class="out-box"></div></div>
      </div></div>`;
    const run = async () => {
      const s = $('#decIn').value, op = $('#decOp').value, o = $('#decOut');
      if (!s) { o.innerHTML = '<p class="muted">Output appears here.</p>'; return; }
      if (op === 'magic') {
        const res = [];
        for (const k of MAGIC) {
          // ROT ciphers always "succeed", so only offer them when nothing else decodes
          if (k.startsWith('ROT') && res.length) continue;
          try { const r = OPS[k](s); if (r && r !== s && printable(r) > 0.9) res.push([k, r]); } catch (e) { /* not this one */ }
        }
        if (res.length) awardLater('decode', s.slice(0, 120));
        o.innerHTML = res.length ? res.map(([k, r]) => `<div class="res"><div class="res-h">${esc(k)}<button class="link-btn" data-copy>Copy</button></div><pre>${esc(r)}</pre></div>`).join('') : '<p class="muted">No decoder produced readable text. Try a specific operation, or CyberChef for chained encodings.</p>';
        return;
      }
      if (op === 'hash') {
        const b = enc.encode(s);
        const rows = [['MD5', md5(b)], ['SHA-1', await sha('SHA-1', b)], ['SHA-256', await sha('SHA-256', b)], ['SHA-512', await sha('SHA-512', b)]];
        o.innerHTML = rows.map(([k, r]) => `<div class="res"><div class="res-h">${k}<button class="link-btn" data-copy>Copy</button></div><pre>${r}</pre></div>`).join('') + '<p class="muted small">Hashes of the text exactly as typed (UTF-8).</p>';
        return;
      }
      try { o.innerHTML = `<div class="res"><div class="res-h">${esc(op)}<button class="link-btn" data-copy>Copy</button></div><pre>${esc(OPS[op](s))}</pre></div>`; if (/decode/i.test(op)) awardLater('decode', op + s.slice(0, 120)); }
      catch (e) { o.innerHTML = `<p class="muted">That input isn't valid for ${esc(op)}.</p>`; }
    };
    $('#decIn').oninput = run; $('#decOp').onchange = run;
    $('#decOut').addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) DS.copy(b.closest('.res').querySelector('pre').textContent, 'Copied'); });
    $('#decSwap').onclick = () => { const p = $('#decOut').querySelector('pre'); if (p) { $('#decIn').value = p.textContent; run(); } };
    run();
  }

  /* ================= 3. IOC extractor ================= */
  const NOT_TLD = new Set('exe dll png jpg jpeg gif bmp svg webp txt pdf doc docx xls xlsx ppt pptx js ts json html htm php asp aspx jsp zip rar 7z gz tar py sh bat ps1 log csv xml css ini tmp cfg conf md yml yaml lnk iso img msi apk jar class so bin dat db sqlite vbs hta scr cpl sys'.split(' '));
  const IOC_RE = [
    ['url', 'URLs', /\bhttps?:\/\/[^\s"'<>()[\]{}]+/gi],
    ['email', 'Emails', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g],
    ['ip', 'IPv4 addresses', /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g],
    ['domain', 'Domains', /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b/gi],
    ['hash', 'SHA-256', /\b[a-f0-9]{64}\b/gi],
    ['hash', 'SHA-1', /\b[a-f0-9]{40}\b/gi],
    ['hash', 'MD5', /\b[a-f0-9]{32}\b/gi],
    ['eth', 'EVM wallets', /\b0x[a-fA-F0-9]{40}\b/g],
    ['btc', 'Bitcoin wallets', /\b(?:bc1[02-9ac-hj-np-z]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g],
    ['cve', 'CVE IDs', /\bCVE-\d{4}-\d{4,7}\b/gi]
  ];
  function extract(text) {
    const t = text.replace(/hxxp/gi, 'http').replace(/\[\.\]|\(\.\)|\{\.\}|\[dot\]/gi, '.').replace(/\[@\]|\[at\]/gi, '@').replace(/\[:\]/g, ':');
    return IOC_RE.map(([type, label, re]) => {
      let m = [...new Set((t.match(re) || []).map((x) => x.replace(/[.,;:]+$/, '')))];
      if (label === 'Domains') m = m.filter((d) => !NOT_TLD.has(d.split('.').pop().toLowerCase()) && !/^\d+(\.\d+)+$/.test(d)).map((d) => d.toLowerCase());
      if (label === 'Bitcoin wallets') m = m.filter((a) => /\d/.test(a) && /[a-z]/i.test(a));
      return { type, label, items: [...new Set(m)] };
    }).filter((g) => g.items.length);
  }
  const defang = (s) => s.replace(/^http/i, 'hxxp').replace(/\./g, '[.]').replace(/@/g, '[@]');
  function kitIoc() {
    body.innerHTML = `<div class="card">
      <p class="muted">Paste a report, email, log or chat. It pulls out every URL, email, IP, domain, hash, wallet and CVE, even if they're defanged like <code>hxxp://evil[.]com</code>.</p>
      <textarea id="iocIn" class="tall" spellcheck="false" placeholder="Paste text here…"></textarea>
      <div class="btn-row"><label class="check"><input type="checkbox" id="iocDefang"> Show defanged (safe to share)</label>
      <button class="btn" id="iocCopy">Copy all</button><button class="btn" id="iocCase">Add all to case</button></div>
      <div id="iocOut"></div></div>`;
    let groups = [];
    const show = (s) => ($('#iocDefang').checked ? defang(s) : s);
    const run = () => {
      groups = extract($('#iocIn').value);
      if (groups.length) awardLater('ioc', groups.map((g) => g.items.join(',')).join('|').slice(0, 200));
      $('#iocOut').innerHTML = groups.length ? groups.map((g) => `<div class="ioc-g"><h2>${esc(g.label)} <span class="muted">${g.items.length}</span></h2><ul>${g.items.map((it) =>
        `<li><code>${esc(show(it))}</code><button class="link-btn" data-inv="${esc(it)}" data-type="${g.type}">Investigate →</button></li>`).join('')}</ul></div>`).join('')
        : ($('#iocIn').value.trim() ? '<p class="muted">No indicators found.</p>' : '');
    };
    $('#iocIn').oninput = run; $('#iocDefang').onchange = run;
    $('#iocOut').addEventListener('click', (e) => {
      const b = e.target.closest('[data-inv]');
      if (!b) return;
      const t = b.dataset.type;
      DS.investigate(b.dataset.inv, t === 'cve' ? 'keyword' : t);
    });
    $('#iocCopy').onclick = () => { if (groups.length) DS.copy(groups.map((g) => `# ${g.label}\n` + g.items.map(show).join('\n')).join('\n\n'), 'Indicators copied'); };
    $('#iocCase').onclick = () => {
      let n = 0;
      groups.forEach((g) => g.items.forEach((it) => { DS.addToCase(it, g.type === 'cve' ? 'keyword' : g.type); n++; }));
      DS.toast(n ? `Added ${n} items to case notes` : 'Nothing to add');
    };
  }

  /* ================= 4. EXIF & GPS ================= */
  const TAGS = {
    0x010E: 'Description', 0x010F: 'Camera make', 0x0110: 'Camera model', 0x0112: 'Orientation', 0x0131: 'Software', 0x0132: 'Modified',
    0x013B: 'Artist', 0x8298: 'Copyright', 0x9003: 'Taken', 0x9004: 'Digitised', 0x9010: 'Time offset', 0x9011: 'Time offset (taken)',
    0x829A: 'Exposure', 0x829D: 'F-number', 0x8827: 'ISO', 0x920A: 'Focal length (mm)', 0xA405: 'Focal length (35mm eq.)', 0xA002: 'Width', 0xA003: 'Height',
    0xA420: 'Image unique ID', 0xA430: 'Camera owner', 0xA431: 'Camera serial number', 0xA433: 'Lens make', 0xA434: 'Lens model', 0xA435: 'Lens serial number', 0x9286: 'User comment'
  };
  function findTiff(dv) {
    const n = dv.byteLength;
    const lim = Math.min(n - 10, 4 * 1024 * 1024);
    for (let i = 0; i < lim; i++) {
      // "Exif\0\0"
      if (dv.getUint32(i) === 0x45786966 && dv.getUint16(i + 4) === 0) return i + 6;
      // PNG eXIf chunk
      if (dv.getUint32(i) === 0x65584966) { const t = dv.getUint16(i + 4); if (t === 0x4949 || t === 0x4D4D) return i + 4; }
    }
    return -1;
  }
  function parseExif(buf) {
    const dv = new DataView(buf);
    const T = findTiff(dv);
    if (T < 0) return null;
    const le = dv.getUint16(T) === 0x4949;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le), s32 = (o) => dv.getInt32(o, le);
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    function val(e) {
      const type = u16(e + 2), count = u32(e + 4), sz = (SIZE[type] || 1) * count;
      const off = sz <= 4 ? e + 8 : T + u32(e + 8);
      if (off + sz > dv.byteLength) return null;
      const arr = [];
      for (let i = 0; i < Math.min(count, 256); i++) {
        if (type === 1 || type === 7) arr.push(dv.getUint8(off + i));
        else if (type === 2) arr.push(dv.getUint8(off + i));
        else if (type === 3) arr.push(u16(off + i * 2));
        else if (type === 4) arr.push(u32(off + i * 4));
        else if (type === 9) arr.push(s32(off + i * 4));
        else if (type === 5) arr.push(u32(off + i * 8) / (u32(off + i * 8 + 4) || 1));
        else if (type === 10) arr.push(s32(off + i * 8) / (s32(off + i * 8 + 4) || 1));
      }
      if (type === 2) return String.fromCharCode(...arr).replace(/\0+$/, '').trim();
      if (type === 7) { const s = String.fromCharCode(...arr).replace(/^(ASCII|UNICODE)\0*/, '').replace(/\0/g, '').trim(); return /^[\x20-\x7E]*$/.test(s) ? s : null; }
      return count === 1 ? arr[0] : arr;
    }
    function ifd(off) {
      const out = {};
      const base = T + off;
      if (base + 2 > dv.byteLength) return out;
      const n = u16(base);
      for (let i = 0; i < n && i < 512; i++) {
        const e = base + 2 + i * 12;
        if (e + 12 > dv.byteLength) break;
        try { out[u16(e)] = val(e); } catch (err) { /* skip broken tag */ }
      }
      return out;
    }
    const ifd0 = ifd(u32(T + 4));
    const exif = ifd0[0x8769] ? ifd(ifd0[0x8769]) : {};
    const gps = ifd0[0x8825] ? ifd(ifd0[0x8825]) : {};
    return { ifd0, exif, gps };
  }
  function gpsToDec(arr, ref) {
    if (!Array.isArray(arr) || arr.length < 3) return null;
    let d = arr[0] + arr[1] / 60 + arr[2] / 3600;
    if (ref === 'S' || ref === 'W') d = -d;
    return isFinite(d) ? +d.toFixed(6) : null;
  }
  function kitExif() {
    body.innerHTML = `<div class="card">
      <p class="muted">Open a photo to read its hidden metadata: camera, date taken, software and GPS location. The file stays on your device. Photos saved from social networks have usually had this removed, so originals from email, cloud drives or cameras work best.</p>
      <label class="drop" id="exDrop"><input type="file" id="exFile" accept="image/*,.heic,.heif,.tif,.tiff"><span><b>Choose a photo</b> or drop it here</span></label>
      <div id="exOut"></div></div>`;
    const handle = async (file) => {
      if (!file) return;
      const out = $('#exOut');
      out.innerHTML = '<p class="muted">Reading…</p>';
      const buf = await file.arrayBuffer();
      let ex = null;
      try { ex = parseExif(buf); } catch (e) { ex = null; }
      const rows = [['File name', file.name], ['File size', (file.size / 1024).toFixed(1) + ' KB'], ['File type', file.type || 'unknown'], ['File last modified (your device)', new Date(file.lastModified).toLocaleString()]];
      let gpsHtml = '';
      if (ex) {
        const all = Object.assign({}, ex.ifd0, ex.exif);
        for (const [tag, label] of Object.entries(TAGS)) {
          let v = all[tag];
          if (v == null || v === '') continue;
          if (+tag === 0x829A && typeof v === 'number') v = v < 1 ? '1/' + Math.round(1 / v) + ' s' : v + ' s';
          if (+tag === 0x829D && typeof v === 'number') v = 'f/' + v.toFixed(1);
          if (typeof v === 'number') v = +v.toFixed(2);
          if (Array.isArray(v)) v = v.join(', ');
          rows.push([label, String(v)]);
        }
        const g = ex.gps;
        const lat = gpsToDec(g[2], g[1]), lon = gpsToDec(g[4], g[3]);
        if (lat != null && lon != null && !(lat === 0 && lon === 0)) {
          rows.push(['GPS latitude', String(lat)], ['GPS longitude', String(lon)]);
          if (typeof g[6] === 'number') rows.push(['GPS altitude', (g[5] === 1 ? '-' : '') + g[6].toFixed(1) + ' m']);
          if (typeof g[17] === 'number') rows.push(['Camera direction', g[17].toFixed(0) + '° ' + (g[16] === 'M' ? 'magnetic' : 'true')]);
          if (g[29]) rows.push(['GPS date (UTC)', g[29] + (Array.isArray(g[7]) ? ' ' + g[7].map((x) => String(Math.floor(x)).padStart(2, '0')).join(':') : '')]);
          const ll = `${lat},${lon}`;
          gpsHtml = `<div class="gps"><b>This photo has a location</b><code>${ll}</code><div class="btn-row">
            <a class="btn go" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${ll}">Google Maps</a>
            <a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}">OpenStreetMap</a>
            <a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll}">Street View</a>
            <a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.suncalc.org/#/${lat},${lon},17/null/null/null/null">SunCalc</a>
            <button class="btn" id="exCase">+ Add to case</button></div></div>`;
        }
      }
      const url = URL.createObjectURL(file);
      out.innerHTML = `<div class="exif-grid"><img src="${url}" alt="Preview of ${esc(file.name)}">
        <div>${gpsHtml}${ex ? '' : '<p class="warn">No EXIF metadata found in this file. It was probably stripped by the app or site it came from.</p>'}
        <dl class="facts col">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <p class="muted small">For every field (makernotes, XMP, thumbnails) use ExifTool.</p></div></div>`;
      const img = out.querySelector('img'); if (img) img.addEventListener('error', () => img.remove());
      if (DS.award) DS.award('exif', file.name + file.size, { gps: !!gpsHtml });
      const cb = $('#exCase');
      if (cb) cb.onclick = () => { DS.addToCase(`${file.name} → GPS ${rows.find((r) => r[0] === 'GPS latitude')[1]}, ${rows.find((r) => r[0] === 'GPS longitude')[1]}`, 'note'); DS.toast('Added to case notes'); };
    };
    $('#exFile').onchange = (e) => handle(e.target.files[0]);
    const drop = $('#exDrop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
  }

  /* ================= 5. Time & ID decoder ================= */
  const ZONES = ['UTC', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Europe/Berlin', 'Europe/Moscow', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney'];
  const SNOWFLAKES = [
    ['an X / Twitter post or user ID', (id) => Number((id >> 22n) + 1288834974657n)],
    ['a Discord ID (user, message, server)', (id) => Number((id >> 22n) + 1420070400000n)],
    ['a TikTok video ID', (id) => Number(id >> 32n) * 1000],
    ['an Instagram media ID', (id) => Number((id >> 23n) + 1314220021721n)]
  ];
  function rel(ms) {
    const d = (ms - Date.now()) / 1000, a = Math.abs(d);
    const u = a < 60 ? [a, 'second'] : a < 3600 ? [a / 60, 'minute'] : a < 86400 ? [a / 3600, 'hour'] : a < 2629800 ? [a / 86400, 'day'] : a < 31557600 ? [a / 2629800, 'month'] : [a / 31557600, 'year'];
    return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(d < 0 ? -u[0] : u[0]), u[1]);
  }
  function timeTable(ms) {
    const d = new Date(ms);
    const fmt = (tz) => d.toLocaleString('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'long' });
    return `<dl class="facts col">
      <div><dt>ISO 8601 (UTC)</dt><dd>${d.toISOString()}</dd></div>
      <div><dt>Your time</dt><dd>${esc(d.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' }))}</dd></div>
      <div><dt>Relative</dt><dd>${rel(ms)}</dd></div>
      <div><dt>Unix seconds</dt><dd>${Math.floor(ms / 1000)}</dd></div>
      <div><dt>Unix milliseconds</dt><dd>${ms}</dd></div>
      ${ZONES.map((z) => `<div><dt>${z.replace(/_/g, ' ')}</dt><dd>${esc(fmt(z))}</dd></div>`).join('')}
    </dl>`;
  }
  function kitTime() {
    body.innerHTML = `<div class="card">
      <p class="muted">Paste a Unix timestamp, a date, or a post or user ID from X, Discord, TikTok or Instagram. IDs contain the exact time they were created, even when the post shows only "2y ago".</p>
      <div class="add-row"><input id="tIn" placeholder="e.g. 1700000000, 2024-05-01 14:00, or 1790000000000000000" spellcheck="false"><button class="btn" id="tNow">Now</button></div>
      <div id="tOut"></div></div>`;
    const run = () => {
      const s = $('#tIn').value.trim(), o = $('#tOut');
      if (!s) { o.innerHTML = ''; return; }
      let html = '';
      if (/^\d+$/.test(s)) {
        const n = s.length;
        if (n <= 11) html += `<h2>As Unix seconds</h2>${timeTable(+s * 1000)}`;
        else if (n <= 14) html += `<h2>As Unix milliseconds</h2>${timeTable(+s)}`;
        else if (n <= 17) html += `<h2>As Unix microseconds</h2>${timeTable(Math.floor(+s / 1000))}`;
        if (n >= 15) {
          const id = BigInt(s);
          const lo = Date.UTC(2006, 0, 1), hi = Date.now() + 864e5 * 365;
          const hits = SNOWFLAKES.map(([name, f]) => [name, f(id)]).filter(([, ms]) => ms > lo && ms < hi);
          html += hits.length ? hits.map(([name, ms]) => `<h2>Read as ${esc(name)}</h2>${timeTable(ms)}`).join('') : (html ? '' : '<p class="muted">That number is not a timestamp or a known ID format.</p>');
        }
      } else {
        const ms = Date.parse(s);
        html = isNaN(ms) ? '<p class="muted">Couldn\'t read that as a date. Try 2024-05-01 14:00 or a Unix timestamp.</p>' : timeTable(ms);
      }
      o.innerHTML = html;
      if (html.includes('<dl')) awardLater('time', s);
    };
    $('#tIn').oninput = run;
    $('#tNow').onclick = () => { $('#tIn').value = String(Math.floor(Date.now() / 1000)); run(); };
  }

  /* ================= 6. Leaked-password check (k-anonymity) ================= */
  function kitPwned() {
    body.innerHTML = `<div class="card">
      <p class="muted">Check if a password has appeared in a data breach, using Have I Been Pwned's k-anonymity service. Your password <b>never leaves this page</b>: it is hashed here, and only the first 5 characters of the hash are sent. The rest of the check happens in your browser.</p>
      <form id="pwnF" class="add-row"><input id="pwnIn" type="password" autocomplete="off" placeholder="Password to check" aria-label="Password to check"><button class="btn go">Check</button></form>
      <label class="check"><input type="checkbox" id="pwnShow"> Show password</label>
      <div id="pwnOut" aria-live="polite"></div></div>`;
    $('#pwnShow').onchange = (e) => { $('#pwnIn').type = e.target.checked ? 'text' : 'password'; };
    const strength = (pw) => {
      let pool = 0;
      if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
      let bits = pw.length * Math.log2(pool || 1);
      if (/^(.)\1+$/.test(pw) || /^(?:0?1?2?3?4?5?6?7?8?9?)+$/.test(pw) || /(password|qwerty|letmein|admin|welcome|iloveyou)/i.test(pw)) bits = Math.min(bits, 20);
      return bits < 28 ? ['Very weak', 'st-bad'] : bits < 45 ? ['Weak', 'st-bad'] : bits < 65 ? ['Fair', 'st-warn'] : bits < 90 ? ['Strong', 'st-ok'] : ['Very strong', 'st-ok'];
    };
    $('#pwnF').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = $('#pwnIn').value, out = $('#pwnOut');
      if (!pw) return;
      out.innerHTML = '<p class="muted">Checking…</p>';
      try {
        const h = (await sha('SHA-1', enc.encode(pw))).toUpperCase();
        const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' } });
        if (!r.ok) throw new Error('The breach service did not answer (' + r.status + ').');
        const line = (await r.text()).split('\n').find((l) => l.startsWith(h.slice(5)));
        const n = line ? parseInt(line.split(':')[1], 10) : 0;
        const st = strength(pw);
        out.innerHTML = (n
          ? `<div class="verdict bad"><b>Found in ${n.toLocaleString()} breaches</b><span>Don’t use this password anywhere. Change it wherever you have used it.</span></div>`
          : '<div class="verdict good"><b>Not found in known breaches</b><span>That’s good, but it doesn’t prove the password is strong.</span></div>') +
          `<p>Strength estimate: <b class="${st[1]}">${st[0]}</b> · ${pw.length} characters</p>`;
        if (DS.award) DS.award('pwned', h.slice(0, 12));
      } catch (ex) { out.innerHTML = `<p class="warn">${esc(ex.message || 'Could not reach the breach service.')}</p>`; }
    });
  }

  /* ================= 7. Email & username permutator ================= */
  function kitPerm() {
    body.innerHTML = `<div class="card">
      <p class="muted">Turn a name into the email addresses and usernames that person is most likely to use. Click any result to investigate it.</p>
      <div class="form-grid">
        <label><span>First name</span><input id="pFirst" placeholder="Jane" autocomplete="off"></label>
        <label><span>Middle name or initial (optional)</span><input id="pMid" placeholder="Q" autocomplete="off"></label>
        <label><span>Last name</span><input id="pLast" placeholder="Doe" autocomplete="off"></label>
        <label><span>Email domain (optional)</span><input id="pDom" placeholder="example.com" spellcheck="false" autocomplete="off"></label>
        <label><span>Year or number (optional)</span><input id="pNum" placeholder="1990" inputmode="numeric" autocomplete="off"></label>
      </div>
      <div class="btn-row"><button class="btn" id="pCopyE">Copy emails</button><button class="btn" id="pCopyU">Copy usernames</button></div>
      <div id="pOut"></div></div>`;
    const clean = (x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
    let emails = [], users = [];
    const run = () => {
      const f = clean($('#pFirst').value), l = clean($('#pLast').value), m = clean($('#pMid').value), n = $('#pNum').value.replace(/\D/g, '');
      const dom = $('#pDom').value.trim().toLowerCase().replace(/^@/, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (!f && !l) { $('#pOut').innerHTML = ''; emails = users = []; return; }
      const fi = f[0] || '', li = l[0] || '', mi = m[0] || '';
      const base = [`${f}.${l}`, `${f}${l}`, `${fi}${l}`, `${fi}.${l}`, `${f}_${l}`, `${f}-${l}`, `${f}`, `${l}`, `${l}.${f}`, `${l}${f}`, `${l}${fi}`, `${f}${li}`, `${f}.${li}`, `${l}.${fi}`, `${fi}${li}`];
      if (mi) base.push(`${f}.${mi}.${l}`, `${f}${mi}${l}`, `${fi}${mi}${l}`);
      const local = [...new Set(base.filter((x) => x && !/^[._-]|[._-]$/.test(x)))];
      emails = dom && /\./.test(dom) ? local.map((x) => `${x}@${dom}`) : [];
      const u = local.concat(n ? [`${f}${l}${n}`, `${f}.${l}${n}`, `${f}${n}`, `${fi}${l}${n}`, `${f}_${l}${n}`, `${f}${l}${n.slice(-2)}`] : []).concat([`the${f}${l}`, `real${f}${l}`, `${f}${l}official`, `its${f}`, `iam${f}${l}`]);
      users = [...new Set(u.filter((x) => x.length > 2 && !/^[._-]|[._-]$/.test(x)))];
      const list = (arr, type) => `<ul class="perm">${arr.map((x) => `<li><button class="chip" data-inv="${esc(x)}" data-type="${type}">${esc(x)}</button></li>`).join('')}</ul>`;
      $('#pOut').innerHTML = (emails.length ? `<h2>Likely emails <span class="muted">${emails.length}</span></h2>${list(emails, 'email')}<p class="muted small">Check which ones exist with <a href="https://hunter.io/email-verifier" target="_blank" rel="noopener noreferrer">Hunter’s verifier</a> or <a href="https://epieos.com/" target="_blank" rel="noopener noreferrer">Epieos</a>.</p>` : '<p class="muted small">Add an email domain to get email guesses.</p>') +
        `<h2>Likely usernames <span class="muted">${users.length}</span></h2>${list(users, 'username')}`;
      awardLater('perm', `${f} ${m} ${l} ${dom} ${n}`);
    };
    body.addEventListener('input', run);
    $('#pOut').addEventListener('click', (e) => { const b = e.target.closest('[data-inv]'); if (b) DS.investigate(b.dataset.inv, b.dataset.type); });
    $('#pCopyE').onclick = () => (emails.length ? DS.copy(emails.join('\n'), 'Emails copied') : DS.toast('Add a name and domain first'));
    $('#pCopyU').onclick = () => (users.length ? DS.copy(users.join('\n'), 'Usernames copied') : DS.toast('Add a name first'));
  }

  /* ================= 8. Coordinate converter ================= */
  const GH32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  function geohash(lat, lon, len = 9) {
    let la = [-90, 90], lo = [-180, 180], h = '', bit = 0, ch = 0, even = true;
    while (h.length < len) {
      const r = even ? lo : la, v = even ? lon : lat, mid = (r[0] + r[1]) / 2;
      if (v >= mid) { ch = (ch << 1) | 1; r[0] = mid; } else { ch <<= 1; r[1] = mid; }
      even = !even;
      if (++bit === 5) { h += GH32[ch]; bit = 0; ch = 0; }
    }
    return h;
  }
  function ungeohash(h) {
    let la = [-90, 90], lo = [-180, 180], even = true;
    for (const c of h.toLowerCase()) {
      const v = GH32.indexOf(c); if (v < 0) return null;
      for (let b = 4; b >= 0; b--) { const r = even ? lo : la, mid = (r[0] + r[1]) / 2; if ((v >> b) & 1) r[0] = mid; else r[1] = mid; even = !even; }
    }
    return [(la[0] + la[1]) / 2, (lo[0] + lo[1]) / 2];
  }
  function parseCoords(s) {
    const t = s.trim();
    if (!t) return null;
    if (/^[0-9bcdefghjkmnpqrstuvwxyz]{4,12}$/i.test(t) && !/^\d+$/.test(t)) return ungeohash(t);
    const g = t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || t.match(/[?&](?:q|ll|query|mlat)=(-?\d+\.?\d*)[,&](?:mlon=)?(-?\d+\.?\d*)/);
    if (g) return [+g[1], +g[2]];
    const dms = [...t.matchAll(/(-?\d+(?:\.\d+)?)\s*[°º d]\s*(?:(\d+(?:\.\d+)?)\s*['′m]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:["″]|''|s)\s*)?([NSEW])?/gi)];
    if (dms.length >= 2) {
      const v = dms.slice(0, 2).map((m) => { let d = Math.abs(+m[1]) + (+m[2] || 0) / 60 + (+m[3] || 0) / 3600; if (+m[1] < 0 || /[SW]/i.test(m[4] || '')) d = -d; return d; });
      if (/[EW]/i.test(dms[0][4] || '') && /[NS]/i.test(dms[1][4] || '')) v.reverse();
      return v;
    }
    const n = t.match(/(-?\d+(?:\.\d+)?)\s*([NS])?[\s,;]+(-?\d+(?:\.\d+)?)\s*([EW])?/i);
    if (n) { let a = +n[1], b = +n[3]; if (/S/i.test(n[2] || '')) a = -a; if (/W/i.test(n[4] || '')) b = -b; return [a, b]; }
    return null;
  }
  const toDms = (d, pos, neg) => { const a = Math.abs(d), deg = Math.floor(a), mf = (a - deg) * 60, m = Math.floor(mf), sec = ((mf - m) * 60).toFixed(1); return `${deg}°${m}′${sec}″${d < 0 ? neg : pos}`; };
  function kitCoords() {
    body.innerHTML = `<div class="card">
      <p class="muted">Paste coordinates in any common format: decimal (<code>51.5072, -0.1276</code>), degrees-minutes-seconds (<code>51°30′26″N 0°07′39″W</code>), a geohash (<code>gcpvj0dyd</code>) or a Google Maps / OpenStreetMap link. Get every format plus one-click links to maps, street view, satellite and sun position.</p>
      <div class="add-row"><input id="cIn" placeholder="Coordinates, geohash or map link" spellcheck="false" autocomplete="off" aria-label="Coordinates"><button class="btn" id="cMe">Use my location</button></div>
      <div id="cOut"></div></div>`;
    const run = () => {
      const v = parseCoords($('#cIn').value), o = $('#cOut');
      if (!$('#cIn').value.trim()) { o.innerHTML = ''; return; }
      if (!v || !isFinite(v[0]) || !isFinite(v[1]) || Math.abs(v[0]) > 90 || Math.abs(v[1]) > 180) { o.innerHTML = '<p class="muted">Couldn’t read those coordinates. Latitude goes first and must be between -90 and 90.</p>'; return; }
      const [la, lo] = v.map((x) => +x.toFixed(6)), ll = `${la},${lo}`;
      const links = [['Google Maps', `https://www.google.com/maps?q=${ll}`], ['Street View', `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll}`], ['Google Earth', `https://earth.google.com/web/search/${ll}`], ['OpenStreetMap', `https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=17/${la}/${lo}`], ['Bing Maps', `https://www.bing.com/maps?cp=${la}~${lo}&lvl=17`], ['Yandex Maps', `https://yandex.com/maps/?ll=${lo},${la}&z=17&pt=${lo},${la}`], ['Apple Maps', `https://maps.apple.com/?ll=${ll}&q=${ll}`], ['Mapillary', `https://www.mapillary.com/app/?lat=${la}&lng=${lo}&z=17`], ['Sentinel EO Browser', `https://apps.sentinel-hub.com/eo-browser/?zoom=14&lat=${la}&lng=${lo}`], ['SunCalc', `https://www.suncalc.org/#/${ll},17/null/null/null/null`], ['Wikimapia', `https://wikimapia.org/#lat=${la}&lon=${lo}&z=17`], ['PeakVisor', `https://peakvisor.com/panorama.html?lat=${la}&lng=${lo}`]];
      o.innerHTML = `<dl class="facts">
        <div><dt>Decimal</dt><dd>${la}, ${lo}</dd></div>
        <div><dt>Degrees, minutes, seconds</dt><dd>${toDms(la, 'N', 'S')} ${toDms(lo, 'E', 'W')}</dd></div>
        <div><dt>Degrees, decimal minutes</dt><dd>${Math.floor(Math.abs(la))}° ${((Math.abs(la) % 1) * 60).toFixed(3)}′ ${la < 0 ? 'S' : 'N'}, ${Math.floor(Math.abs(lo))}° ${((Math.abs(lo) % 1) * 60).toFixed(3)}′ ${lo < 0 ? 'W' : 'E'}</dd></div>
        <div><dt>Geohash</dt><dd>${geohash(la, lo)}</dd></div></dl>
        <div class="card grp"><div class="grp-head"><h2>Open this spot</h2><button class="link-btn" id="cCase">+ Add to case</button></div><ul>${links.map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}<span>${esc(new URL(u).hostname.replace(/^www\./, ''))}</span></a></li>`).join('')}</ul></div>`;
      $('#cCase').onclick = () => { DS.addToCase(`Location ${ll}`, 'note'); DS.toast('Added to case notes'); };
      awardLater('coords', ll);
    };
    $('#cIn').oninput = run;
    $('#cMe').onclick = () => {
      if (!navigator.geolocation) { DS.toast('Your browser can’t share location'); return; }
      navigator.geolocation.getCurrentPosition((pos) => { $('#cIn').value = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`; run(); }, () => DS.toast('Location permission was refused'), { enableHighAccuracy: true, timeout: 10000 });
    };
  }

  /* ================= nav ================= */
  const KITS = { dork: kitDork, decode: kitDecode, ioc: kitIoc, exif: kitExif, time: kitTime, perm: kitPerm, coords: kitCoords, pwned: kitPwned };
  function openKit(k) {
    if (!KITS[k]) k = 'dork';
    $('#kitNav').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', b.dataset.kit === k));
    const fresh = body.cloneNode(false);
    body.replaceWith(fresh);
    body = fresh;
    KITS[k]();
    DS.store.set('kit', k);
  }
  $('#kitNav').addEventListener('click', (e) => { const b = e.target.closest('[data-kit]'); if (b) openKit(b.dataset.kit); });
  // other files (tools2.js) add tools here; they get the live tool container
  DS.registerKit = (k, fn) => { KITS[k] = () => fn(body); };
  Object.assign(DS, { openKit, md5, sha, awardLater, parseCoords, geohash, parseExif });
  openKit(DS.store.get('kit', 'dork'));
})();
