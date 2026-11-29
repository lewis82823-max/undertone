/* The Dark Side: Toolkit, part 3. Link inspector, QR decoder, file hasher, photo cleaner, text compare,
   nearby places, VIN decoder, IBAN checker, name variants. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const reg = DS.registerKit, enc = encodeURIComponent;
  const award = (a, k, m) => DS.award && DS.award(a, k, m);
  const head = (title, intro) => `<h2 class="kit-h">${title}</h2><p class="muted">${intro}</p>`;
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const facts = (rows) => `<dl class="facts col">${rows.filter((r) => r[1] != null && r[1] !== '').map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  function dropZone(id, onFile) {
    const drop = $('#' + id), input = drop.querySelector('input');
    input.onchange = (e) => { if (e.target.files.length) onFile(e.target.files); };
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) onFile(e.dataTransfer.files); });
  }
  const loadScript = (src, global) => new Promise((res, rej) => { if (window[global]) return res(window[global]); const s = document.createElement('script'); s.src = src; s.onload = () => res(window[global]); s.onerror = () => rej(new Error('Couldn’t load a helper library.')); document.head.appendChild(s); });

  /* ======================= Link inspector ======================= */
  function punyDecode(input) {
    const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
    let n = 128, i = 0, bias = 72; const out = [];
    let b = input.lastIndexOf('-'); if (b < 0) b = 0;
    for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
    const adapt = (delta, num, first) => { let k = 0; delta = first ? Math.floor(delta / damp) : delta >> 1; delta += Math.floor(delta / num); for (; delta > ((base - tMin) * tMax) >> 1; k += base) delta = Math.floor(delta / (base - tMin)); return Math.floor(k + ((base - tMin + 1) * delta) / (delta + skew)); };
    for (let idx = b > 0 ? b + 1 : 0; idx < input.length;) {
      const oldi = i;
      for (let w = 1, k = base; ; k += base) {
        const c = input.charCodeAt(idx++);
        const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
        if (digit >= base) throw new Error('bad punycode');
        i += digit * w;
        const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
        if (digit < t) break;
        w *= base - t;
      }
      bias = adapt(i - oldi, out.length + 1, oldi === 0);
      n += Math.floor(i / (out.length + 1)); i %= out.length + 1;
      out.splice(i++, 0, n);
    }
    return String.fromCodePoint(...out);
  }
  const unicodeHost = (h) => h.split('.').map((l) => { try { return /^xn--/i.test(l) ? punyDecode(l.slice(4)) : l; } catch (e) { return l; } }).join('.');
  const CONFUSE = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'ԛ': 'q', 'ԝ': 'w', 'ο': 'o', 'α': 'a', 'ν': 'v', 'ρ': 'p', 'τ': 't', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'υ': 'u', 'ɡ': 'g', 'ⅼ': 'l', 'ｅ': 'e', 'ｏ': 'o' };
  const skeleton = (s) => [...s].map((c) => CONFUSE[c] || c).join('');
  const scripts = (s) => { const set = new Set(); for (const c of s) { if (/[a-z]/i.test(c)) set.add('Latin'); else if (/[Ѐ-ӿ]/.test(c)) set.add('Cyrillic'); else if (/[Ͱ-Ͽ]/.test(c)) set.add('Greek'); else if (/[^\x00-\x7F]/.test(c)) set.add('other'); } return [...set]; };
  const SLD = new Set('co.uk org.uk gov.uk ac.uk me.uk ltd.uk plc.uk com.au net.au org.au gov.au co.nz org.nz co.za co.jp ne.jp or.jp com.br com.cn com.mx com.tr com.sg com.hk co.in co.kr co.il com.ar com.co'.split(' '));
  const regDomain = (h) => { const p = h.split('.'); return p.length > 2 && SLD.has(p.slice(-2).join('.')) ? p.slice(-3).join('.') : p.slice(-2).join('.'); };
  const TRACK = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_eid|mc_cid|igshid|igsh|_hsenc|_hsmi|__hssc|__hstc|hsctatracking|yclid|twclid|ttclid|li_fat_id|mkt_tok|oly_anon_id|oly_enc_id|vero_id|wickedid|_ga|_gl|spm|scm|ref_src|ref_url|si|s_kwcid|epik|trk|trkCampaign|sc_cid|cmpid|icid)$/i;
  const REDIR = /^(url|u|q|redirect|redirect_uri|redirect_url|redirecturl|next|dest|destination|target|continue|return|returnto|return_to|returnurl|r|link|goto|out|to|uri|path|data|ru|rurl)$/i;
  const SHORT = new Set('bit.ly t.co tinyurl.com goo.gl ow.ly is.gd buff.ly rebrand.ly cutt.ly shorturl.at s.id rb.gy t.ly lnkd.in tiny.cc bl.ink short.io qrco.de linktr.ee shorturl.com v.gd x.co trib.al dlvr.it'.split(' '));
  const RISKY_TLD = new Set('zip mov xyz top click link work gq tk ml cf ga icu buzz rest cam sbs cfd lol quest bond'.split(' '));
  const tryB64 = (v) => { if (!/^[A-Za-z0-9+/_-]{16,}={0,2}$/.test(v)) return ''; try { const t = atob(v.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((v.length + 3) % 4)); return /^[\x20-\x7E\s]+$/.test(t) ? t : ''; } catch (e) { return ''; } };
  function inspect(raw, depth = 0) {
    const v = DS.refang(raw.trim());
    let u; try { u = new URL(/^[a-z][\w+.-]*:/i.test(v) ? v : 'https://' + v); } catch (e) { return { error: 'That isn’t a valid link.' }; }
    const warn = [], params = [], nested = [];
    if (/^(javascript|data|vbscript|file):$/i.test(u.protocol)) warn.push(['bad', `Dangerous link type (${u.protocol}): it runs code or opens local data instead of a website.`]);
    if (u.protocol === 'http:') warn.push(['mid', 'Not encrypted (http). Anything typed on that page can be read in transit.']);
    if (u.username || u.password) warn.push(['bad', `The part before “@” (${u.username}) is a decoy. The real site is ${u.hostname}.`]);
    const host = u.hostname.toLowerCase(), uni = unicodeHost(host), reg = regDomain(host);
    if (/^\d+\.\d+\.\d+\.\d+$|^\[/.test(host)) warn.push(['bad', 'The link points at a raw IP address instead of a domain name, a common phishing trick.']);
    if (/xn--/i.test(host)) {
      const sc = scripts(uni.replace(/\./g, ''));
      warn.push([sc.length > 1 || sc.includes('Cyrillic') || sc.includes('Greek') ? 'bad' : 'mid', `International domain: shown to people as “${uni}”${skeleton(uni) !== uni ? `, which looks like “${skeleton(uni)}”` : ''}. Letters from ${sc.join(' and ')}.`]);
    }
    const sub = host.slice(0, Math.max(0, host.length - reg.length - 1));
    if (sub && /(paypal|apple|microsoft|office|outlook|google|amazon|netflix|bank|login|secure|account|verify|update|wallet|coinbase|binance|metamask|facebook|instagram|whatsapp|dhl|fedex|ups|usps|royalmail|hmrc|irs|gov)/i.test(sub)) warn.push(['bad', `“${sub}” is only the start of the address. The site really belongs to ${reg}.`]);
    if (host.split('.').length > 4) warn.push(['mid', `Unusually many parts in the address (${host.split('.').length}).`]);
    if (RISKY_TLD.has(host.split('.').pop())) warn.push(['mid', `The .${host.split('.').pop()} ending is cheap and often abused by scammers.`]);
    if (SHORT.has(host)) warn.push(['mid', 'This is a link shortener: the real destination is hidden. Expand it safely with WhereGoes before opening.']);
    if (/%25[0-9a-f]{2}/i.test(u.href)) warn.push(['mid', 'Double-encoded characters, sometimes used to slip past filters.']);
    u.searchParams.forEach((val, key) => {
      let kind = 'Data', note = '';
      if (TRACK.test(key)) kind = 'Tracking';
      if (REDIR.test(key) && /^(https?:)?\/\/|^https?%3a/i.test(val)) { kind = 'Redirect'; if (depth < 3) nested.push(val); }
      const b = tryB64(val); if (b) { note = 'Base64: ' + b.slice(0, 120); if (/^https?:\/\//.test(b) && depth < 3) { kind = 'Redirect'; nested.push(b); } }
      if (/@/.test(val) && /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(val)) note = (note ? note + ' · ' : '') + 'contains an email address (yours?)';
      params.push([key, val, kind, note]);
    });
    if (nested.length) warn.push(['bad', `Hidden redirect: this link forwards you to ${nested.length > 1 ? 'other sites' : 'another site'} (shown below).`]);
    const clean = new URL(u.href); [...clean.searchParams.keys()].forEach((k) => { if (TRACK.test(k)) clean.searchParams.delete(k); });
    return { u, host, uni, reg, warn, params, nested: nested.map((n) => inspect(n, depth + 1)), clean: clean.href };
  }
  function renderInspect(r, depth = 0) {
    if (r.error) return `<p class="warn">${esc(r.error)}</p>`;
    const bad = r.warn.filter((w) => w[0] === 'bad').length;
    return `${depth ? '<h3 class="kit-h3">Forwards to</h3>' : ''}<div class="verdict ${bad ? 'bad' : r.warn.length ? 'mid' : 'good'}"><b>${bad ? `${bad} danger sign${bad > 1 ? 's' : ''}` : r.warn.length ? 'Some things to check' : 'No obvious tricks found'}</b>${r.warn.map((w) => `<span>• ${esc(w[1])}</span>`).join('')}</div>` +
      facts([['Real owner domain', `<button class="link-btn" data-inv="${esc(r.reg)}" data-t="domain">${esc(r.reg)}</button>`], ['Full host', esc(r.host) + (r.uni !== r.host ? ` <span class="muted">(displays as ${esc(r.uni)})</span>` : '')], ['Path', esc(decodeURIComponent(r.u.pathname))], ['Fragment', esc(r.u.hash)]]) +
      (r.params.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">Parameter</th><th scope="col">Value</th><th scope="col">Kind</th></tr></thead><tbody>${r.params.map(([k, v, kind, note]) => `<tr><td class="mono">${esc(k)}</td><td class="mono">${esc(decodeURIComponent(v.replace(/\+/g, ' ')).slice(0, 300))}${note ? `<br><span class="muted">${esc(note)}</span>` : ''}</td><td class="${kind === 'Redirect' ? 'st-bad' : kind === 'Tracking' ? 'st-warn' : ''}">${kind}</td></tr>`).join('')}</tbody></table></div>` : '') +
      (depth === 0 ? `<div class="query-out" style="margin-top:12px">${esc(r.clean)}</div><div class="btn-row"><button class="btn" data-copy-clean="${esc(r.clean)}">Copy clean link (no tracking)</button><button class="btn" data-inv="${esc(r.u.href)}" data-t="url">Investigate the link</button><a class="btn" href="https://wheregoes.com/" target="_blank" rel="noopener noreferrer">Expand a short link safely</a></div>` : '') +
      r.nested.map((n) => renderInspect(n, depth + 1)).join('');
  }
  DS.inspectLink = (raw) => renderInspect(inspect(raw));
  reg('link', (body) => {
    body.innerHTML = head('Link inspector', 'Paste a suspicious link (from an email, text message or QR code) to see where it really goes, without opening it. It unmasks look-alike letters, decoy text before “@”, brand names hidden in subdomains, hidden redirects and tracking codes, and gives you a clean version.') +
      `<div class="card"><label><span>Link</span><input id="lkIn" placeholder="https://secure-paypal.com.account-verify.xyz/login?next=…" spellcheck="false" style="width:100%"></label>
      <div class="presets"><span>Examples</span><button class="chip" data-ex="https://www.paypal.com@203.0.113.9/login">Decoy before @</button><button class="chip" data-ex="https://xn--pypal-4ve.com/signin">Look-alike letters</button><button class="chip" data-ex="https://login.microsoftonline.com.verify-account.top/?redirect=https%3A%2F%2Fevil.example%2Fsteal&utm_source=mail">Hidden redirect</button></div></div><div id="lkOut"></div>`;
    const run = () => { const v = $('#lkIn').value.trim(); $('#lkOut').innerHTML = v ? renderInspect(inspect(v)) : ''; if (v) DS.awardLater('link', v.slice(0, 200)); };
    $('#lkIn').oninput = run;
    body.addEventListener('click', (e) => { const x = e.target.closest('[data-ex]'); if (x) { $('#lkIn').value = x.dataset.ex; run(); } });
  });
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy-clean]'); if (c) { DS.copy(c.dataset.copyClean, 'Clean link copied'); return; }
    const i = e.target.closest('#lkOut [data-inv], #qrOut [data-inv]'); if (i) DS.investigate(i.dataset.inv, i.dataset.t);
  });

  /* ======================= QR code decoder ======================= */
  async function decodeQR(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if ('BarcodeDetector' in window) {
      try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); const r = await det.detect(img); if (r.length) return r.map((x) => x.rawValue); } catch (e) { /* fall back */ }
    }
    const jsQR = await loadScript('vendor/jsqr.js', 'jsQR');
    for (const scale of [1, Math.min(1, 1200 / Math.max(w, h)), 2]) {
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
      const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = scale < 1; x.drawImage(img, 0, 0, c.width, c.height);
      const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      if (r && r.data) return [r.data];
    }
    return [];
  }
  function qrMeaning(t) {
    if (/^https?:\/\//i.test(t)) return { kind: 'Website link', html: DS.inspectLink(t) };
    const wifi = /^WIFI:/i.test(t) && Object.fromEntries((t.slice(5).match(/([TSPH]):((?:\\.|[^;])*);/g) || []).map((p) => [p[0], p.slice(2, -1).replace(/\\(.)/g, '$1')]));
    if (wifi) return { kind: 'Wi-Fi login', html: facts([['Network', esc(wifi.S || '')], ['Security', esc(wifi.T || 'none')], ['Password', esc(wifi.P || '')], ['Hidden', wifi.H === 'true' ? 'Yes' : 'No']]) };
    if (/^otpauth:/i.test(t)) return { kind: 'Two-factor secret', html: '<div class="verdict bad"><b>This is a 2FA secret key</b><span>Anyone who scans it can generate your login codes. Never share it.</span></div>' };
    if (/^(mailto|tel|sms|smsto):/i.test(t)) return { kind: t.split(':')[0].toUpperCase() + ' action', html: `<p>Opening it would start ${/^mailto/i.test(t) ? 'an email' : /^tel/i.test(t) ? 'a phone call' : 'a text message'} to <code>${esc(t.split(':')[1].split('?')[0])}</code>.</p>` };
    if (/^geo:/i.test(t)) { const [la, lo] = t.slice(4).split(/[,;?]/); return { kind: 'Map location', html: `<p><a class="link-btn" href="https://www.openstreetmap.org/?mlat=${enc(la)}&mlon=${enc(lo)}#map=17/${enc(la)}/${enc(lo)}" target="_blank" rel="noopener noreferrer">${esc(la)}, ${esc(lo)}</a></p>` }; }
    if (/^(BEGIN:VCARD|MECARD:)/i.test(t)) return { kind: 'Contact card', html: '<p class="muted">A contact card: check the name, phone and email inside before saving it.</p>' };
    if (/^(bitcoin|ethereum|litecoin|monero):/i.test(t)) return { kind: 'Crypto payment request', html: `<div class="verdict mid"><b>Payment request</b><span>Scanning this opens a wallet to send money to <code>${esc(t.split(':')[1].split('?')[0])}</code>. Scam QR codes often swap the address.</span></div>` };
    return { kind: 'Text', html: '' };
  }
  reg('qr', (body) => {
    body.innerHTML = head('QR code decoder', 'Read a QR code from a photo or screenshot, or paste an image with Ctrl V, and see exactly what it does before you scan it with your phone. Links are checked automatically. Fake QR stickers on parking meters and in emails are a fast-growing scam.') +
      `<div class="card"><label class="drop" id="qrDrop"><input type="file" accept="image/*"><span><b>Choose an image</b>, drop it here, or paste one</span></label></div><div id="qrOut" aria-live="polite"></div>`;
    const handle = async (file) => {
      const out = $('#qrOut'); out.innerHTML = '<p class="muted">Reading…</p>';
      try {
        const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
        const codes = await decodeQR(img);
        if (!codes.length) { out.innerHTML = '<p class="warn">No QR code found. Try a sharper, straighter photo, or crop closer to the code.</p>'; return; }
        out.innerHTML = codes.map((t) => { const m = qrMeaning(t); return `<div class="card" style="margin-top:12px"><div class="card-h"><h3>${esc(m.kind)}</h3><button class="btn sm" data-copy-clean="${esc(t)}">Copy</button></div><div class="query-out" style="margin:0 0 12px">${esc(t)}</div>${m.html}</div>`; }).join('');
        award('qr', codes[0].slice(0, 200));
      } catch (e) { out.innerHTML = `<p class="warn">${esc(e.message || 'Couldn’t read that image.')}</p>`; }
    };
    dropZone('qrDrop', (f) => handle(f[0]));
    const onPaste = (e) => { if (!document.body.contains(body) || !$('#qrDrop')) { document.removeEventListener('paste', onPaste); return; } const f = [...(e.clipboardData || {}).files || []].find((x) => x.type.startsWith('image/')); if (f) handle(f); };
    document.addEventListener('paste', onPaste);
  });

  /* ======================= File hasher ======================= */
  const MAGIC = [[[0x4d, 0x5a], 'Windows program (EXE/DLL)', ['exe', 'dll', 'scr', 'sys', 'com', 'cpl']], [[0x7f, 0x45, 0x4c, 0x46], 'Linux program (ELF)', ['', 'so', 'bin', 'elf']], [[0x25, 0x50, 0x44, 0x46], 'PDF document', ['pdf']], [[0x50, 0x4b, 0x03, 0x04], 'ZIP archive (or Office / APK / JAR)', ['zip', 'docx', 'xlsx', 'pptx', 'apk', 'jar', 'odt', 'epub', 'docm', 'xlsm']], [[0xd0, 0xcf, 0x11, 0xe0], 'Old Office / MSI file (OLE)', ['doc', 'xls', 'ppt', 'msi', 'msg']], [[0x89, 0x50, 0x4e, 0x47], 'PNG image', ['png']], [[0xff, 0xd8, 0xff], 'JPEG image', ['jpg', 'jpeg']], [[0x47, 0x49, 0x46, 0x38], 'GIF image', ['gif']], [[0x52, 0x61, 0x72, 0x21], 'RAR archive', ['rar']], [[0x37, 0x7a, 0xbc, 0xaf], '7-Zip archive', ['7z']], [[0xcf, 0xfa, 0xed, 0xfe], 'macOS program (Mach-O)', ['', 'dylib']], [[0x23, 0x21], 'Script (#!)', ['sh', 'py', 'pl', '']], [[0x1f, 0x8b], 'GZIP archive', ['gz', 'tgz']], [[0x4c, 0x00, 0x00, 0x00], 'Windows shortcut (LNK)', ['lnk']]];
  reg('hashfile', (body) => {
    body.innerHTML = head('File hasher', 'Fingerprint suspicious files (attachments, downloads, USB finds) and check them against malware databases. The file never leaves your device: only the fingerprint (hash) is used, and only if you click a lookup. It also spots files pretending to be something they’re not.') +
      `<div class="card"><label class="drop" id="hfDrop"><input type="file" multiple><span><b>Choose files</b> or drop them here (up to 10, 500 MB each)</span></label></div><div id="hfOut"></div>`;
    dropZone('hfDrop', async (files) => {
      const out = $('#hfOut'); out.innerHTML = '';
      for (const f of [...files].slice(0, 10)) {
        const card = document.createElement('div'); card.className = 'card'; card.style.marginTop = '12px';
        card.innerHTML = `<div class="card-h"><h3>${esc(f.name)}</h3><span class="muted small">${(f.size / 1048576).toFixed(2)} MB</span></div><p class="muted">Hashing…</p>`;
        out.appendChild(card);
        if (f.size > 500 * 1048576) { card.lastElementChild.textContent = 'Too large to hash in the browser. Use certutil -hashfile or sha256sum instead.'; continue; }
        const buf = new Uint8Array(await f.arrayBuffer());
        const [sha1, sha256] = await Promise.all([DS.sha('SHA-1', buf), DS.sha('SHA-256', buf)]);
        const md5 = DS.md5(buf);
        const m = MAGIC.find(([sig]) => sig.every((b, i) => buf[i] === b));
        const ext = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
        const mismatch = m && ext && !m[2].includes(ext) && !(m[1].startsWith('ZIP') && ext.length);
        const doubleExt = /\.(pdf|docx?|xlsx?|jpe?g|png|txt|zip)\.(exe|scr|js|vbs|bat|cmd|lnk|hta|ps1|com|pif|jar)$/i.test(f.name);
        card.lastElementChild.outerHTML = (doubleExt || (mismatch && /program|shortcut|Script/.test(m[1])) ? `<div class="verdict bad"><b>This file is disguised</b><span>${doubleExt ? `The name hides a second extension: it will run as a .${ext} program.` : `It’s named .${esc(ext)} but is really a ${esc(m[1])}.`} Don’t open it.</span></div>` : mismatch ? `<div class="verdict mid"><b>The extension doesn’t match the contents</b><span>Named .${esc(ext)}, but it looks like a ${esc(m[1])}.</span></div>` : '') +
          facts([['Real file type', esc(m ? m[1] : 'Unknown / plain data')], ['SHA-256', `<code>${sha256}</code>`], ['SHA-1', `<code>${sha1}</code>`], ['MD5', `<code>${md5}</code>`]]) +
          `<div class="btn-row"><a class="btn go" href="https://www.virustotal.com/gui/file/${sha256}" target="_blank" rel="noopener noreferrer">VirusTotal</a><a class="btn" href="https://bazaar.abuse.ch/browse.php?search=sha256%3A${sha256}" target="_blank" rel="noopener noreferrer">MalwareBazaar</a><a class="btn" href="https://www.hybrid-analysis.com/search?query=${sha256}" target="_blank" rel="noopener noreferrer">Hybrid Analysis</a><a class="btn" href="https://otx.alienvault.com/indicator/file/${sha256}" target="_blank" rel="noopener noreferrer">AlienVault OTX</a><button class="btn" data-copy-clean="${sha256}">Copy SHA-256</button><button class="btn" data-case-hash="${sha256}">+ Add to case</button></div>`;
        award('hashfile', sha256);
      }
    });
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-case-hash]'); if (b) { DS.addToCase(b.dataset.caseHash, 'hash'); DS.toast('Added to case'); } });
  });

  /* ======================= Photo cleaner ======================= */
  reg('clean', (body) => {
    body.innerHTML = head('Photo cleaner', 'Remove hidden metadata (GPS location, camera serial number, date, editing software) from a photo before you post or send it. The image is redrawn on your device and saved as a new clean copy; the original is untouched. Good OpSec for investigators and anyone sharing photos.') +
      `<div class="card"><label class="drop" id="clDrop"><input type="file" accept="image/jpeg,image/png,image/webp" multiple><span><b>Choose photos</b> or drop them here</span></label></div><div id="clOut"></div>`;
    dropZone('clDrop', async (files) => {
      const out = $('#clOut'); out.innerHTML = '';
      for (const f of [...files].slice(0, 20)) {
        let before = [];
        try {
          const ex = DS.parseExif ? DS.parseExif(await f.arrayBuffer()) : null;
          if (ex) {
            if (ex.gps && ex.gps[2]) before.push('GPS location');
            if (ex.ifd0 && (ex.ifd0[0x010F] || ex.ifd0[0x0110])) before.push('camera make & model');
            if (ex.exif && ex.exif[0xA431]) before.push('camera serial number');
            if (ex.exif && ex.exif[0x9003]) before.push('date taken');
            if (ex.ifd0 && ex.ifd0[0x0131]) before.push('software');
            if (ex.ifd0 && (ex.ifd0[0x013B] || ex.exif[0xA430])) before.push('owner name');
            if (!before.length) before.push('other EXIF data');
          }
          const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
          const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
          const type = f.type === 'image/png' ? 'image/png' : 'image/jpeg';
          const blob = await new Promise((r) => c.toBlob(r, type, 0.93));
          const name = f.name.replace(/(\.\w+)?$/, '') + '-clean.' + (type === 'image/png' ? 'png' : 'jpg');
          const row = document.createElement('div'); row.className = 'card'; row.style.marginTop = '12px';
          row.innerHTML = `<div class="card-h"><h3>${esc(f.name)}</h3><span class="muted small">${(f.size / 1024).toFixed(0)} KB → ${(blob.size / 1024).toFixed(0)} KB</span></div>
            <p style="margin:0 0 10px">${before.length ? `Removed: <b class="st-warn">${esc(before.join(', '))}</b>` : '<span class="st-ok">No metadata found, but here’s a clean copy anyway.</span>'}</p><button class="btn go">Save clean copy</button>`;
          row.querySelector('button').onclick = () => download(blob, name);
          out.appendChild(row);
          award('clean', f.name + f.size);
        } catch (e) { out.insertAdjacentHTML('beforeend', `<p class="warn">${esc(f.name)}: couldn’t read this image.</p>`); }
      }
    });
  });

  /* ======================= Text compare ======================= */
  function diff(a, b) {
    const n = a.length, m = b.length;
    if ((n + 1) * (m + 1) > 12e6) return null;
    const dp = new Uint16Array((n + 1) * (m + 1)), W = m + 1;
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * W + j] = a[i] === b[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (a[i] === b[j]) { out.push(['=', a[i]]); i++; j++; } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) out.push(['-', a[i++]]); else out.push(['+', b[j++]]); }
    while (i < n) out.push(['-', a[i++]]); while (j < m) out.push(['+', b[j++]]);
    return out;
  }
  reg('diff', (body) => {
    body.innerHTML = head('Text compare', 'See exactly what changed between two versions of a text: an edited post, a quietly updated statement, a policy, or an article before and after. Deleted words are struck through, added words are highlighted.') +
      `<div class="card"><div class="two"><label><span>Before</span><textarea id="dfA" spellcheck="false"></textarea></label><label><span>After</span><textarea id="dfB" spellcheck="false"></textarea></label></div>
      <div class="btn-row"><div class="seg" role="group" aria-label="Compare by"><button id="dfW" aria-pressed="true">Words</button><button id="dfL" aria-pressed="false">Lines</button></div><button class="btn go" id="dfRun">Compare</button></div></div><div id="dfOut"></div>`;
    let mode = 'w';
    const run = () => {
      const tok = (s) => (mode === 'w' ? s.match(/\s+|[^\s]+/g) || [] : s.split(/(?<=\n)/));
      const A = tok($('#dfA').value), B = tok($('#dfB').value);
      const d = diff(A, B);
      if (!d) { $('#dfOut').innerHTML = '<p class="warn">These texts are too long to compare word by word. Switch to Lines.</p>'; return; }
      const words = (arr, k) => arr.filter((x) => x[0] === k && /\S/.test(x[1])).length;
      const same = d.filter((x) => x[0] === '=' && /\S/.test(x[1])).length, total = Math.max(1, same + words(d, '-') + words(d, '+'));
      $('#dfOut').innerHTML = `<div class="statline" style="margin-top:14px"><div><b>${words(d, '-')}</b><span>Removed</span></div><div><b>${words(d, '+')}</b><span>Added</span></div><div><b>${same}</b><span>Unchanged</span></div><div><b>${Math.round((same / total) * 100)}%</b><span>Similar</span></div></div>
        <div class="card diff-out" style="margin-top:12px">${d.map(([k, t]) => k === '=' ? esc(t) : k === '-' ? `<del>${esc(t)}</del>` : `<ins>${esc(t)}</ins>`).join('')}</div>`;
      award('diff', ($('#dfA').value + '|' + $('#dfB').value).slice(0, 200));
    };
    $('#dfRun').onclick = run;
    $('#dfW').onclick = () => { mode = 'w'; $('#dfW').setAttribute('aria-pressed', 'true'); $('#dfL').setAttribute('aria-pressed', 'false'); run(); };
    $('#dfL').onclick = () => { mode = 'l'; $('#dfL').setAttribute('aria-pressed', 'true'); $('#dfW').setAttribute('aria-pressed', 'false'); run(); };
  });

  /* ======================= Nearby places (OpenStreetMap / Overpass) ======================= */
  const CATS = { all: '', food: '["amenity"~"restaurant|cafe|bar|pub|fast_food|ice_cream"]', shop: '["shop"]', transport: '["public_transport"]', religion: '["amenity"="place_of_worship"]', education: '["amenity"~"school|university|college|kindergarten"]', health: '["amenity"~"hospital|clinic|pharmacy|doctors|dentist"]', tourism: '["tourism"]', fuel: '["amenity"~"fuel|charging_station"]' };
  const kindOf = (t) => t.amenity || t.shop && 'shop: ' + t.shop || t.tourism || t.railway || t.public_transport || t.highway || t.leisure || t.building || t.office || t.historic || t.natural || t.landuse || 'place';
  const dist = (a, b, c, d) => { const R = 6371e3, p1 = a * Math.PI / 180, p2 = c * Math.PI / 180, dp = (c - a) * Math.PI / 180, dl = (d - b) * Math.PI / 180; const x = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const bearing = (a, b, c, d) => { const y = Math.sin((d - b) * Math.PI / 180) * Math.cos(c * Math.PI / 180), x = Math.cos(a * Math.PI / 180) * Math.sin(c * Math.PI / 180) - Math.sin(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.cos((d - b) * Math.PI / 180); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; };
  reg('nearby', (body) => {
    body.innerHTML = head('Nearby places', 'List the named places around a spot (shops, cafés, stations, churches, schools) from OpenStreetMap. Use it to confirm a guess when geolocating a photo: if the shop sign in the picture is on the list, you’re close. Live from the free Overpass service.') +
      `<div class="card"><div class="form-grid"><label><span>Location</span><input id="nbLoc" placeholder="51.5007, -0.1246 or a map link" spellcheck="false"></label>
      <label><span>Radius</span><select id="nbR"><option value="100">100 m</option><option value="250" selected>250 m</option><option value="500">500 m</option><option value="1000">1 km</option></select></label>
      <label><span>Type</span><select id="nbC"><option value="all">Everything named</option><option value="food">Food &amp; drink</option><option value="shop">Shops</option><option value="transport">Public transport</option><option value="religion">Places of worship</option><option value="education">Schools</option><option value="health">Health</option><option value="tourism">Tourism</option><option value="fuel">Fuel &amp; charging</option></select></label></div>
      <div class="btn-row"><button class="btn go" id="nbRun">Find places</button><span class="muted small">Sends the coordinates to overpass-api.de</span></div></div><div id="nbOut" aria-live="polite"></div>`;
    $('#nbRun').onclick = async () => {
      const loc = DS.parseCoords($('#nbLoc').value || ''), out = $('#nbOut');
      if (!loc) { out.innerHTML = '<p class="warn">Enter coordinates first.</p>'; return; }
      const [la, lo] = loc, R = +$('#nbR').value;
      out.innerHTML = '<p class="muted">Asking OpenStreetMap…</p>';
      const q = `[out:json][timeout:25];(nwr(around:${R},${la},${lo})[name]${CATS[$('#nbC').value]};);out center 200;`;
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
        const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + enc(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit' });
        clearTimeout(t);
        if (r.status === 429 || r.status === 504) throw new Error('OpenStreetMap is busy right now. Try again in a minute or use a smaller radius.');
        if (!r.ok) throw new Error('OpenStreetMap returned an error (' + r.status + ').');
        const j = await r.json();
        const rows = (j.elements || []).map((e) => { const p = e.center || e; return { name: e.tags.name, kind: kindOf(e.tags).replace(/_/g, ' '), lat: p.lat, lon: p.lon, d: dist(la, lo, p.lat, p.lon), b: bearing(la, lo, p.lat, p.lon), url: `https://www.openstreetmap.org/${e.type}/${e.id}`, extra: [e.tags['addr:street'] && `${e.tags['addr:housenumber'] || ''} ${e.tags['addr:street']}`.trim(), e.tags['name:en'] !== e.tags.name && e.tags['name:en']].filter(Boolean).join(' · ') }; }).filter((x) => x.lat != null).sort((a, b) => a.d - b.d);
        const C = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        out.innerHTML = rows.length ? `<p class="examples"><span>Found</span><span class="chip">${rows.length} places within ${R} m</span><button class="btn sm" id="nbCopy">Copy list</button></p><div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">Distance</th><th scope="col">Direction</th><th scope="col">Open</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${esc(x.name)}${x.extra ? `<br><span class="muted small">${esc(x.extra)}</span>` : ''}</td><td>${esc(x.kind)}</td><td class="mono">${Math.round(x.d)} m</td><td class="mono">${C[Math.round(x.b / 45) % 8]} ${Math.round(x.b)}°</td><td><a href="${x.url}" target="_blank" rel="noopener noreferrer">OSM</a> · <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${x.lat},${x.lon}" target="_blank" rel="noopener noreferrer">Street View</a></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No named places of that type in range. Try a larger radius or “Everything named”.</p>';
        const cp = $('#nbCopy'); if (cp) cp.onclick = () => DS.copy(rows.map((x) => `${x.name}\t${x.kind}\t${Math.round(x.d)} m`).join('\n'), 'Copied');
        award('nearby', `${la},${lo},${R}`);
      } catch (e) { out.innerHTML = `<p class="warn">${esc(e.name === 'AbortError' ? 'OpenStreetMap took too long. Try a smaller radius.' : e.message)}</p>`; }
    };
  });

  /* ======================= VIN decoder ======================= */
  const VIN_MAP = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
  const VIN_W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  const YEARS = 'ABCDEFGHJKLMNPRSTVWXY123456789';
  const REGION = [[/^[1-5]/, 'North America'], [/^[6-7]/, 'Oceania'], [/^[8-9]/, 'South America'], [/^J/, 'Japan'], [/^K[L-R]/, 'South Korea'], [/^L/, 'China'], [/^MA|^MB|^MC|^MD|^ME/, 'India'], [/^S[A-M]/, 'United Kingdom'], [/^S[N-T]/, 'Germany (former East)'], [/^V[F-R]/, 'France'], [/^V[S-W]/, 'Spain'], [/^W/, 'Germany'], [/^X[3-9]|^X0/, 'Russia'], [/^Y[S-W]/, 'Sweden'], [/^Y[A-E]/, 'Belgium'], [/^Y[F-K]/, 'Finland'], [/^Z[A-R]/, 'Italy'], [/^T[J-P]/, 'Czechia'], [/^T[R-V]/, 'Hungary'], [/^U[U-Z]/, 'Romania'], [/^N[L-R]/, 'Turkey'], [/^A[A-H]/, 'South Africa']];
  reg('vin', (body) => {
    body.innerHTML = head('Vehicle VIN decoder', 'A vehicle identification number (17 characters, on the dashboard, door frame or documents) tells you the maker, model, year and factory. Checked offline first, then decoded live from the US NHTSA database, which covers most cars sold in North America and many others.') +
      `<div class="card"><form class="add-row" id="vnF"><label class="sr-only" for="vnIn">VIN</label><input id="vnIn" maxlength="17" placeholder="1HGCM82633A004352" spellcheck="false" style="text-transform:uppercase;font-family:var(--mono)"><button class="btn go">Decode</button></form></div><div id="vnOut" aria-live="polite"></div>`;
    $('#vnF').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = $('#vnIn').value.toUpperCase().replace(/[\s-]/g, ''), out = $('#vnOut');
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) { out.innerHTML = '<p class="warn">A VIN has exactly 17 letters and numbers, and never uses I, O or Q.</p>'; return; }
      const sum = [...v].reduce((s, c, i) => s + (/\d/.test(c) ? +c : VIN_MAP[c]) * VIN_W[i], 0) % 11;
      const check = sum === 10 ? 'X' : String(sum), ok = v[8] === check;
      const region = (REGION.find(([re]) => re.test(v)) || [, 'Unknown'])[1];
      const yi = YEARS.indexOf(v[9]), years = yi >= 0 ? [1980 + yi, 2010 + yi].filter((y) => y <= new Date().getFullYear() + 1) : [];
      out.innerHTML = facts([['Check digit', ok ? '<span class="st-ok">Valid</span>' : region === 'North America' ? `<span class="st-bad">Wrong: expected ${check}. The VIN may be mistyped or fake.</span>` : '<span class="muted">Not used outside North America</span>'], ['Made in', esc(region)], ['Manufacturer code', `<code>${esc(v.slice(0, 3))}</code>`], ['Model year', esc(years.join(' or ') || 'Unknown')], ['Serial number', `<code>${esc(v.slice(11))}</code>`]]) + '<p class="muted">Decoding live…</p>';
      try {
        const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${enc(v)}?format=json`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
        const j = await r.json(); const x = (j.Results || [])[0] || {};
        const rows = [['Make', x.Make], ['Model', x.Model], ['Year', x.ModelYear], ['Trim', x.Trim], ['Body', x.BodyClass], ['Type', x.VehicleType], ['Engine', [x.DisplacementL && (+x.DisplacementL).toFixed(1) + ' L', x.EngineCylinders && x.EngineCylinders + ' cyl', x.FuelTypePrimary].filter(Boolean).join(' · ')], ['Drive', x.DriveType], ['Built by', x.Manufacturer], ['Factory', [x.PlantCity, x.PlantCountry].filter(Boolean).join(', ')]].filter((q) => q[1]).map(([k, val]) => [k, esc(val)]);
        out.querySelector('p.muted:last-child').outerHTML = (rows.length ? `<h3 class="kit-h3">From NHTSA</h3>${facts(rows)}` : '<p class="muted">NHTSA has no details for this VIN (common for vehicles sold outside North America).</p>') +
          `<div class="btn-row"><a class="btn" href="https://www.nhtsa.gov/recalls?vin=${enc(v)}" target="_blank" rel="noopener noreferrer">Safety recalls</a><a class="btn" href="https://www.google.com/search?q=${enc('"' + v + '"')}" target="_blank" rel="noopener noreferrer">Search the web for this VIN</a><a class="btn" href="https://www.nicb.org/vincheck" target="_blank" rel="noopener noreferrer">Stolen check (US, NICB)</a><button class="btn" data-case-vin="${esc(v)}">+ Add to case</button></div>`;
      } catch (err) { const p = out.querySelector('p.muted:last-child'); if (p) p.textContent = 'Couldn’t reach NHTSA. The offline checks above still apply.'; }
      award('vin', v);
    });
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-case-vin]'); if (b) { DS.addToCase('VIN ' + b.dataset.caseVin, 'note'); DS.toast('Added to case'); } });
  });

  /* ======================= IBAN checker ======================= */
  const IBAN_LEN = { AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29, BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28, HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MD: 24, ME: 22, MK: 19, MR: 27, MT: 31, MU: 30, NL: 18, NO: 15, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, SA: 24, SC: 31, SE: 24, SI: 19, SK: 24, SM: 27, ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22, VG: 24, XK: 20 };
  const BANK = { GB: [[4, 8, 'Bank code'], [8, 14, 'Sort code']], IE: [[4, 8, 'Bank code'], [8, 14, 'Sort code']], DE: [[4, 12, 'Bank code (BLZ)']], FR: [[4, 9, 'Bank code'], [9, 14, 'Branch code']], ES: [[4, 8, 'Bank code'], [8, 12, 'Branch code']], IT: [[5, 10, 'Bank code (ABI)'], [10, 15, 'Branch code (CAB)']], NL: [[4, 8, 'Bank code']], BE: [[4, 7, 'Bank code']], CH: [[4, 9, 'Bank code']], AT: [[4, 9, 'Bank code']], PL: [[4, 12, 'Bank & branch code']], PT: [[4, 8, 'Bank code']], SE: [[4, 7, 'Bank code']], LT: [[4, 9, 'Bank code']], AE: [[4, 7, 'Bank code']] };
  reg('iban', (body) => {
    body.innerHTML = head('IBAN checker', 'Check an international bank account number (IBAN) from an invoice, scam message or payment request. It validates the checksum and country length offline, and shows the country and bank code, so you can spot typos and some forged invoices. Nothing is sent anywhere.') +
      `<div class="card"><label><span>IBAN</span><input id="ibIn" placeholder="GB82 WEST 1234 5698 7654 32" spellcheck="false" style="width:100%;font-family:var(--mono);text-transform:uppercase"></label></div><div id="ibOut" aria-live="polite"></div>`;
    $('#ibIn').oninput = () => {
      const v = $('#ibIn').value.toUpperCase().replace(/[^A-Z0-9]/g, ''), out = $('#ibOut');
      if (v.length < 5) { out.innerHTML = ''; return; }
      const cc = v.slice(0, 2), want = IBAN_LEN[cc];
      const r = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
      let mod = 0; for (let i = 0; i < r.length; i += 7) mod = +(String(mod) + r.slice(i, i + 7)) % 97;
      const lenOk = want ? v.length === want : null, sumOk = mod === 1;
      let country = cc; try { country = `${new Intl.DisplayNames(['en'], { type: 'region' }).of(cc)} (${cc})`; } catch (e) { /* code only */ }
      const ok = sumOk && lenOk;
      out.innerHTML = `<div class="verdict ${ok ? 'good' : 'bad'}" style="margin-top:12px"><b>${ok ? 'Valid IBAN' : 'Not a valid IBAN'}</b>${!want ? '<span>Unknown country code, or a country that doesn’t use IBANs.</span>' : ''}${want && !lenOk ? `<span>${esc(country)} IBANs have ${want} characters; this has ${v.length}.</span>` : ''}${!sumOk ? '<span>The check digits don’t match: it’s mistyped or made up.</span>' : ''}${ok ? '<span>The format and checksum are correct. That doesn’t prove who owns the account.</span>' : ''}</div>` +
        facts([['Formatted', `<code>${esc(v.replace(/(.{4})/g, '$1 ').trim())}</code>`], ['Country', esc(country)], ['Check digits', esc(v.slice(2, 4))], ...(BANK[cc] || []).map(([a, b, l]) => [l, `<code>${esc(v.slice(a, b))}</code>`]), ['Account part (BBAN)', `<code>${esc(v.slice(4))}</code>`]]) +
        (ok && BANK[cc] ? `<div class="btn-row"><a class="btn" href="https://www.google.com/search?q=${enc(`${cc} bank code ${v.slice(BANK[cc][0][0], BANK[cc][0][1])}`)}" target="_blank" rel="noopener noreferrer">Identify the bank</a><button class="btn" data-case-iban="${esc(v)}">+ Add to case</button></div>` : '');
      if (ok) DS.awardLater('iban', v);
    };
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-case-iban]'); if (b) { DS.addToCase('IBAN ' + b.dataset.caseIban, 'note'); DS.toast('Added to case'); } });
  });

  /* ======================= Name variants ======================= */
  const RU = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' };
  const SCHEMES = {
    'English (BGN/PCGN)': { ё: 'yo', й: 'y', ю: 'yu', я: 'ya', е0: 'ye' },
    'Passport (ICAO)': { ё: 'e', й: 'i', ю: 'iu', я: 'ia', ъ: 'ie', ы: 'y' },
    'Simple': { х: 'h', й: 'i', ю: 'yu', я: 'ya', кс: 'x', ий: 'y', ый: 'y' },
    'German': { в: 'w', ж: 'sch', й: 'j', х: 'ch', ц: 'z', ч: 'tsch', ш: 'sch', щ: 'schtsch', ю: 'ju', я: 'ja', ё: 'jo', е0: 'je', с: 's' },
    'French': { ж: 'j', й: 'i', х: 'kh', ц: 'ts', ч: 'tch', ш: 'ch', щ: 'chtch', у: 'ou', ю: 'iou', я: 'ia', ё: 'io', ы: 'y' },
    'Ukrainian (official)': { г: 'h', и: 'y', і: 'i', ї: 'yi', є: 'ye', й: 'y', ю: 'yu', я: 'ya', х: 'kh', щ: 'shch', ьо: "'o" }
  };
  function translit(word, scheme) {
    const m = SCHEMES[scheme], w = word.toLowerCase(); let out = '';
    for (let i = 0; i < w.length; i++) {
      const two = w.slice(i, i + 2);
      if (m[two] !== undefined) { out += m[two]; i++; continue; }
      const c = w[i];
      if (c === 'е' && m.е0 && (i === 0 || 'аеёиоуыэюяьъ'.includes(w[i - 1]))) { out += m.е0; continue; }
      out += m[c] !== undefined ? m[c] : RU[c] !== undefined ? RU[c] : c;
    }
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  function toCyr(word) {
    let w = word.toLowerCase(), out = '';
    const DG = [['shch', 'щ'], ['sch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'], ['ch', 'ч'], ['sh', 'ш'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'], ['ye', 'е'], ['iy', 'ий'], ['yi', 'ый']];
    const S = { a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', e: 'е', z: 'з', i: 'и', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', u: 'у', f: 'ф', h: 'х', x: 'кс', c: 'к', w: 'в', j: 'й', q: 'к', y: 'ы' };
    for (let i = 0; i < w.length;) {
      const dg = DG.find(([l]) => w.startsWith(l, i));
      if (dg) { out += dg[1]; i += dg[0].length; continue; }
      const c = w[i];
      if (c === 'y' && i > 0 && 'aeiou'.includes(w[i - 1])) out += 'й'; else out += S[c] || c;
      i++;
    }
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  const NICK = { william: 'bill will billy liam', robert: 'rob bob bobby robbie', richard: 'rich rick ricky dick', james: 'jim jimmy jamie', john: 'jack johnny jon', joseph: 'joe joey', michael: 'mike mikey mick', thomas: 'tom tommy', christopher: 'chris kit', daniel: 'dan danny', matthew: 'matt', anthony: 'tony', andrew: 'andy drew', edward: 'ed eddie ted ned', charles: 'charlie chuck chas', elizabeth: 'liz lizzie beth betty eliza', margaret: 'maggie meg peggy', katherine: 'kate kathy katie kat', catherine: 'cathy kate cat', jennifer: 'jen jenny', alexander: 'alex sasha xander sandy', alexandra: 'alex sasha lexi', nicholas: 'nick nicky', benjamin: 'ben benny', samuel: 'sam sammy', jonathan: 'jon jonny', patricia: 'pat patty trish', susan: 'sue susie', deborah: 'deb debbie', rebecca: 'becky becca', victoria: 'vicky tori', steven: 'steve', stephen: 'steve', timothy: 'tim', gregory: 'greg', jeffrey: 'jeff', kenneth: 'ken kenny', ronald: 'ron ronnie', donald: 'don donnie', lawrence: 'larry', frederick: 'fred freddie', theodore: 'ted teddy theo', zachary: 'zach zack', nathaniel: 'nate nat', nathan: 'nate', joshua: 'josh', jacob: 'jake', abigail: 'abby', amanda: 'mandy', samantha: 'sam', jessica: 'jess jessie', mohammed: 'mohamed muhammad mohammad mo', muhammad: 'mohammed mohamed mo', aleksandr: 'sasha shura alexander', dmitry: 'dima dmitri dmitriy', vladimir: 'vova volodya', mikhail: 'misha michael', sergey: 'seryozha sergei serhiy', ivan: 'vanya', nikolay: 'kolya nikolai', yekaterina: 'katya ekaterina', anastasia: 'nastya', maria: 'masha mariya', tatyana: 'tanya tatiana', natalya: 'natasha natalia', olga: 'olya', elena: 'lena yelena olena', yevgeny: 'zhenya evgeny', konstantin: 'kostya', pavel: 'pasha', oleksandr: 'sasha alexander', volodymyr: 'vova vladimir' };
  reg('names', (body) => {
    body.innerHTML = head('Name variants', 'People appear online under many spellings. Enter a name in Latin or Cyrillic letters to get its transliterations (passport, English, German, French, Ukrainian systems), common nicknames, and the formats databases use, then search them all at once.') +
      `<div class="card"><label><span>Full name</span><input id="nmIn" placeholder="Aleksandr Ivanov, Олександр Шевченко or William Smith" spellcheck="false" style="width:100%"></label></div><div id="nmOut"></div>`;
    $('#nmIn').oninput = () => {
      const raw = $('#nmIn').value.trim().replace(/\s+/g, ' '), out = $('#nmOut');
      if (raw.length < 3) { out.innerHTML = ''; return; }
      const parts = raw.split(' ');
      const isCyr = /[Ѐ-ӿ]/.test(raw);
      // Latin names only go through Cyrillic when they look Slavic; "William Smith" must stay William Smith
      const slavic = isCyr || /(ov|ev|ova|eva|in|ina|sky|ski|skiy|skaya|enko|uk|chuk|vich|ovich|evich|yov|iy|yy)$/i.test(parts[parts.length - 1]) || /(kh|zh|shch|yu|ya|yo)/i.test(raw);
      const cyr = isCyr ? parts : slavic ? parts.map(toCyr) : null;
      const groups = [];
      const translits = new Set(isCyr ? [] : [raw]);
      if (cyr) Object.keys(SCHEMES).forEach((s) => { if (s.startsWith('Ukrainian') && !(isCyr && /[іїєґ]/i.test(cyr.join('')))) return; translits.add(cyr.map((p) => translit(p, s)).join(' ')); });
      if (translits.size > 1 || isCyr) groups.push(['Spellings', [...translits]]);
      if (cyr && !isCyr) groups.push(['Possible Cyrillic spelling (best guess)', [cyr.join(' ')]]);
      else if (isCyr) groups.push(['Original', [raw]]);
      const lead = isCyr ? [...translits][0] : raw;
      const first = lead.split(' ')[0].toLowerCase(), last = lead.split(' ').slice(-1)[0];
      const nick = new Set(); [lead].concat([...translits]).forEach((t) => { const f = t.split(' ')[0].toLowerCase(); (NICK[f] || '').split(' ').filter(Boolean).forEach((n) => nick.add(n.charAt(0).toUpperCase() + n.slice(1) + ' ' + last)); });
      if (nick.size) groups.push(['Nicknames', [...nick]]);
      const F = first.charAt(0).toUpperCase() + first.slice(1), Fi = F[0], mid = parts.length > 2 ? parts.slice(1, -1).map((m) => m[0].toUpperCase() + '.').join(' ') : '';
      groups.push(['Formats', [`${last}, ${F}`, `${last} ${F}`, `${Fi}. ${last}`, `${F} ${last[0]}.`, mid && `${F} ${mid} ${last}`, `${F}${last}`, `${first}.${last.toLowerCase()}`, `${Fi.toLowerCase()}${last.toLowerCase()}`].filter(Boolean)]);
      const all = [...new Set(groups.flatMap((g) => g[1]))];
      out.innerHTML = groups.map(([t, list]) => `<h3 class="kit-h3">${esc(t)}</h3><div class="perm">${list.map((n) => `<button class="chip" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>`).join('') +
        `<div class="btn-row"><a class="btn go" href="https://www.google.com/search?q=${enc(all.slice(0, 8).map((n) => `"${n}"`).join(' OR '))}" target="_blank" rel="noopener noreferrer">Search the top 8 on Google</a><a class="btn" href="https://yandex.com/search/?text=${enc(all.slice(0, 6).map((n) => `"${n}"`).join(' | '))}" target="_blank" rel="noopener noreferrer">Search on Yandex</a><button class="btn" id="nmCopy">Copy all</button></div><p class="muted small">Click a variant to investigate it.</p>`;
      $('#nmCopy').onclick = () => DS.copy(all.join('\n'), 'Copied');
      DS.awardLater('names', raw);
    };
    $('#nmOut').addEventListener('click', (e) => { const b = e.target.closest('[data-name]'); if (b) DS.investigate(b.dataset.name, 'keyword'); });
  });

  DS.openKit(DS.store.get('kit', 'dork'));
})();
