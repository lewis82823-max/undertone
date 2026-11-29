/* The Dark Side: Toolkit, part 2. Bulk investigate, lookalike domains, error level analysis, video frames,
   document metadata, sun & shadow, email headers, phone numbers. Files never leave the device. */
(function () {
  'use strict';
  const DS = window.DS, $ = DS.$, esc = DS.esc;
  const reg = DS.registerKit;
  const enc = encodeURIComponent;
  const award = (a, k, m) => DS.award && DS.award(a, k, m);
  const head = (title, intro) => `<h2 class="kit-h">${title}</h2><p class="muted">${intro}</p>`;
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k).catch(() => null); } })); return out; }
  const dnsA = async (name) => {
    const r = await fetch(`https://dns.google/resolve?name=${enc(name)}&type=A`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) throw new Error('dns');
    const j = await r.json();
    return { status: j.Status, ips: (j.Answer || []).filter((a) => a.type === 1).map((a) => a.data) };
  };

  /* ===================== Bulk investigate ===================== */
  const KEY_LINKS = {
    domain: (v) => [['VirusTotal', `https://www.virustotal.com/gui/domain/${enc(v)}`], ['urlscan', `https://urlscan.io/domain/${enc(v)}`], ['crt.sh', `https://crt.sh/?q=%25.${enc(v)}`]],
    ip: (v) => [['AbuseIPDB', `https://www.abuseipdb.com/check/${enc(v)}`], ['Shodan', `https://www.shodan.io/host/${enc(v)}`], ['VirusTotal', `https://www.virustotal.com/gui/ip-address/${enc(v)}`]],
    email: (v) => [['HIBP', `https://haveibeenpwned.com/account/${enc(v)}`], ['Google', `https://www.google.com/search?q=${enc('"' + v + '"')}`]],
    url: (v) => [['VirusTotal', `https://www.virustotal.com/gui/search/${enc(enc(v))}`], ['Wayback', `https://web.archive.org/web/*/${v}`]],
    image: (v) => [['Google Lens', `https://lens.google.com/uploadbyurl?url=${enc(v)}`], ['TinEye', `https://tineye.com/search?url=${enc(v)}`]],
    hash: (v) => [['VirusTotal', `https://www.virustotal.com/gui/file/${enc(v)}`], ['MalwareBazaar', `https://bazaar.abuse.ch/browse.php?search=${enc(v)}`]],
    username: (v) => [['WhatsMyName', `https://whatsmyname.app/?q=${enc(v)}`], ['GitHub', `https://github.com/${enc(v)}`]],
    phone: (v) => [['Google', `https://www.google.com/search?q=${enc('"' + v + '"')}`], ['WhatsApp', `https://wa.me/${v.replace(/\D/g, '')}`]],
    btc: (v) => [['mempool', `https://mempool.space/address/${enc(v)}`]],
    eth: (v) => [['Etherscan', `https://etherscan.io/address/${enc(v)}`]],
    tron: (v) => [['Tronscan', `https://tronscan.org/#/address/${enc(v)}`]],
    sol: (v) => [['Solscan', `https://solscan.io/account/${enc(v)}`]],
    keyword: (v) => [['Google', `https://www.google.com/search?q=${enc('"' + v + '"')}`]]
  };
  let bulkPrefill = '';
  reg('bulk', (body) => {
    body.innerHTML = head('Bulk investigate', 'Paste up to 1,000 indicators: one per line, or separated by commas or spaces. Each one is cleaned up (including defanged ones like <code>evil[.]com</code>), sorted by type and given its key lookup links. You can resolve domains and IPs live, export a CSV, or send everything to your case.') +
      `<div class="card"><label><span>Indicators</span><textarea id="bkIn" class="tall" spellcheck="false" placeholder="example.com&#10;8.8.8.8&#10;someone@example.com&#10;hxxps://bad[.]site/login"></textarea></label>
      <div class="btn-row"><button class="btn go" id="bkRun">Analyse</button><label class="check"><input type="checkbox" id="bkLive"> Resolve domains and IPs live</label>
      <button class="btn" id="bkCsv" disabled>Export CSV</button><button class="btn" id="bkCase" disabled>Add all to case</button></div></div><div id="bkOut"></div>`;
    if (bulkPrefill) { $('#bkIn').value = bulkPrefill; bulkPrefill = ''; }
    let rows = [];
    const parse = (text) => {
      const seen = new Set(), out = [];
      text.split(/[\n,;]+|\s{2,}|\t/).map((x) => x.trim()).filter(Boolean).forEach((raw) => {
        const v = DS.refang(raw.replace(/^["'(<\[]+|["')>\].]+$/g, ''));
        if (!v || seen.has(v.toLowerCase())) return;
        seen.add(v.toLowerCase());
        out.push({ v, t: DS.detect(v) || 'keyword', extra: '' });
      });
      return out.slice(0, 1000);
    };
    const draw = () => {
      const counts = rows.reduce((m, r) => { m[r.t] = (m[r.t] || 0) + 1; return m; }, {});
      $('#bkOut').innerHTML = rows.length ? `<p class="examples"><span>Found</span>${Object.entries(counts).map(([t, n]) => `<span class="chip">${esc(DS.TYPE_LABEL[t] || t)} · ${n}</span>`).join('')}</p>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">#</th><th scope="col">Indicator</th><th scope="col">Type</th><th scope="col">Live</th><th scope="col">Look up</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows.map((r, i) => `<tr>
          <td class="mono">${i + 1}</td><td class="mono">${esc(r.v)}</td><td>${esc(DS.TYPE_LABEL[r.t] || r.t)}</td><td class="mono">${r.extra}</td>
          <td>${(KEY_LINKS[r.t] || KEY_LINKS.keyword)(r.v).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join(' · ')}</td>
          <td><button class="link-btn" data-i="${i}">Investigate</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nothing recognised yet.</p>';
      $('#bkCsv').disabled = $('#bkCase').disabled = !rows.length;
    };
    $('#bkRun').onclick = async () => {
      rows = parse($('#bkIn').value);
      draw();
      if (rows.length) award('bulk', rows.map((r) => r.v).join(',').slice(0, 200));
      if ($('#bkLive').checked) {
        const targets = rows.filter((r) => r.t === 'domain' || r.t === 'ip').slice(0, 150);
        targets.forEach((r) => { r.extra = '…'; });
        draw();
        await pool(targets, 5, async (r) => {
          try {
            if (r.t === 'domain') { const d = await dnsA(r.v); r.extra = d.status === 3 ? '<span class="st-bad">Doesn’t exist</span>' : d.ips.length ? esc(d.ips[0]) : 'No A record'; }
            else { const j = await (await fetch(`https://ipinfo.io/${enc(r.v)}/json`, { referrerPolicy: 'no-referrer', credentials: 'omit' })).json(); r.extra = esc([j.country, (j.org || '').slice(0, 40)].filter(Boolean).join(' · ') || '—'); }
          } catch (e) { r.extra = '<span class="muted">unavailable</span>'; }
        });
        draw();
      }
    };
    $('#bkOut').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { const r = rows[+b.dataset.i]; DS.investigate(r.v, r.t); } });
    $('#bkCsv').onclick = () => {
      const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
      const tmp = document.createElement('div');
      const csv = ['indicator,type,live,links'].concat(rows.map((r) => { tmp.innerHTML = r.extra; return [r.v, r.t, tmp.textContent, (KEY_LINKS[r.t] || KEY_LINKS.keyword)(r.v).map((l) => l[1]).join(' ')].map(q).join(','); })).join('\n');
      download(new Blob([csv], { type: 'text/csv' }), 'dark-side-bulk.csv');
    };
    $('#bkCase').onclick = () => { rows.forEach((r) => DS.addToCase(r.v, r.t === 'keyword' ? 'note' : r.t)); DS.toast(`Added ${rows.length} items to your case`); };
    if ($('#bkIn').value) $('#bkRun').click();
  });
  DS.openBulk = (text) => { bulkPrefill = text; DS.setMode('toolkit'); history.replaceState(null, '', '#toolkit'); DS.openKit('bulk'); };

  /* ===================== Lookalike domains ===================== */
  const KB = { q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij', i: 'uok', o: 'ipl', p: 'o', a: 'qsz', s: 'awdz', d: 'sefx', f: 'drgc', g: 'fthv', h: 'gyjb', j: 'hukn', k: 'jilm', l: 'ko', z: 'asx', x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk' };
  const GLYPH = { o: ['0'], l: ['1', 'i'], i: ['1', 'l'], e: ['3'], a: ['4'], s: ['5'], g: ['9', 'q'], b: ['6'], m: ['rn'], w: ['vv'], d: ['cl'], u: ['v'], n: ['m'] };
  const TLDS = ['com', 'net', 'org', 'co', 'io', 'info', 'biz', 'app', 'xyz', 'online', 'site', 'shop', 'store', 'live', 'support', 'help', 'top', 'co.uk', 'us'];
  function permute(domain) {
    const parts = domain.toLowerCase().split('.');
    const tld = parts.length > 2 && parts[parts.length - 2].length <= 3 ? parts.slice(-2).join('.') : parts.slice(-1)[0];
    const name = domain.toLowerCase().slice(0, -(tld.length + 1)).split('.').pop();
    const out = new Map();
    const add = (n, kind, t = tld) => { if (!n || n === name && t === tld || !/^[a-z0-9-]+$/.test(n) || /^-|-$/.test(n)) return; const d = `${n}.${t}`; if (!out.has(d)) out.set(d, kind); };
    for (let i = 0; i < name.length; i++) {
      add(name.slice(0, i) + name.slice(i + 1), 'Missing letter');
      add(name.slice(0, i) + name[i] + name.slice(i), 'Doubled letter');
      if (i < name.length - 1) add(name.slice(0, i) + name[i + 1] + name[i] + name.slice(i + 2), 'Swapped letters');
      (KB[name[i]] || '').split('').forEach((c) => add(name.slice(0, i) + c + name.slice(i + 1), 'Typo (nearby key)'));
      (GLYPH[name[i]] || []).forEach((c) => add(name.slice(0, i) + c + name.slice(i + 1), 'Look-alike character'));
      if (i > 0) add(name.slice(0, i) + '-' + name.slice(i), 'Hyphen added');
      if (i > 0) add(name.slice(0, i) + '.' + name.slice(i), 'Dot added');
      if ('aeiou'.includes(name[i])) 'aeiou'.split('').forEach((v) => add(name.slice(0, i) + v + name.slice(i + 1), 'Vowel swap'));
    }
    if (name.includes('rn')) add(name.replace('rn', 'm'), 'Look-alike character');
    TLDS.forEach((t) => add(name, 'Different ending', t));
    ['login', 'secure', 'account', 'support', 'my', 'online', 'verify', 'app'].forEach((w) => { add(`${name}-${w}`, 'Phishing word'); add(`${w}-${name}`, 'Phishing word'); });
    add(name + 's', 'Plural');
    return [...out.entries()].slice(0, 400).map(([d, kind]) => ({ d, kind, st: '' }));
  }
  reg('typo', (body) => {
    body.innerHTML = head('Lookalike domains', 'Generates the typos, look-alike characters and fake endings that criminals register to impersonate a brand, then checks live which ones actually exist. Use it to spot phishing sites aimed at you or your organisation.') +
      `<div class="card"><form class="add-row" id="tyF"><label class="sr-only" for="tyIn">Domain</label><input id="tyIn" placeholder="example.com" spellcheck="false"><button class="btn go">Generate</button></form>
      <div class="btn-row tight"><button class="btn sm" id="tyCheck" disabled>Check which are registered</button><label class="check"><input type="checkbox" id="tyOnly"> Show registered only</label><button class="btn sm" id="tyCopy" disabled>Copy list</button></div></div><div id="tyOut"></div>`;
    let list = [];
    const draw = () => {
      const show = $('#tyOnly').checked ? list.filter((x) => x.live) : list;
      const live = list.filter((x) => x.live).length;
      $('#tyOut').innerHTML = list.length ? `<p class="examples"><span>Variants</span><span class="chip">${list.length} generated</span>${list.some((x) => x.st) ? `<span class="chip"><b>${live}</b>&nbsp;registered</span>` : ''}</p>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">Domain</th><th scope="col">Trick</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${show.map((x) => `<tr>
          <td class="mono">${esc(x.d)}</td><td>${esc(x.kind)}</td><td class="mono">${x.st}</td><td>${x.live ? `<button class="link-btn" data-d="${esc(x.d)}">Investigate</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
      $('#tyCheck').disabled = $('#tyCopy').disabled = !list.length;
    };
    $('#tyF').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = $('#tyIn').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) { DS.toast('Enter a domain like example.com'); return; }
      list = permute(d); draw(); award('typo', d);
    });
    $('#tyCheck').onclick = async () => {
      $('#tyCheck').disabled = true;
      list.forEach((x) => { x.st = '…'; x.live = false; });
      draw();
      let n = 0;
      await pool(list, 6, async (x) => {
        try { const r = await dnsA(x.d); x.live = r.status === 0 && r.ips.length > 0; x.st = x.live ? `<span class="st-bad">Registered · ${esc(r.ips[0])}</span>` : r.status === 3 ? 'Available' : 'No website'; }
        catch (e) { x.st = '<span class="muted">unknown</span>'; }
        if (++n % 25 === 0) draw();
      });
      list.sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0));
      draw();
      DS.toast(`${list.filter((x) => x.live).length} lookalikes are live`);
    };
    $('#tyOnly').onchange = draw;
    $('#tyCopy').onclick = () => DS.copy(list.map((x) => x.d).join('\n'), 'Copied');
    $('#tyOut').addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) DS.investigate(b.dataset.d, 'domain'); });
  });

  /* ===================== Error level analysis ===================== */
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file isn’t an image this browser can read.')); i.src = src; });
  reg('ela', (body) => {
    body.innerHTML = head('Error level analysis', 'Saves the photo again as a JPEG and shows where it changes most. Parts pasted in or edited after the last save often glow brighter than the rest. It’s a clue, not proof: high-contrast edges and text always light up a little. The photo never leaves your device.') +
      `<div class="card"><label class="drop" id="elDrop"><input type="file" id="elFile" accept="image/*"><span><b>Choose a photo</b> or drop it here</span></label>
      <div class="form-grid" style="margin-top:12px"><label><span>JPEG quality: <em id="elQv">90</em></span><input type="range" id="elQ" min="60" max="98" value="90"></label><label><span>Brightness boost: <em id="elSv">20</em>×</span><input type="range" id="elS" min="5" max="60" value="20"></label></div></div>
      <div class="media-out two" id="elOut"></div>`;
    let img = null, name = '';
    const runEla = async () => {
      if (!img) return;
      const q = +$('#elQ').value / 100, s = +$('#elS').value;
      $('#elQv').textContent = $('#elQ').value; $('#elSv').textContent = s;
      const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const c1 = document.createElement('canvas'); c1.width = w; c1.height = h;
      const x1 = c1.getContext('2d', { willReadFrequently: true }); x1.drawImage(img, 0, 0, w, h);
      const re = await loadImg(c1.toDataURL('image/jpeg', q));
      const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
      const x2 = c2.getContext('2d', { willReadFrequently: true }); x2.drawImage(re, 0, 0);
      const a = x1.getImageData(0, 0, w, h), b = x2.getImageData(0, 0, w, h), o = x2.createImageData(w, h);
      for (let i = 0; i < a.data.length; i += 4) {
        o.data[i] = Math.min(255, Math.abs(a.data[i] - b.data[i]) * s);
        o.data[i + 1] = Math.min(255, Math.abs(a.data[i + 1] - b.data[i + 1]) * s);
        o.data[i + 2] = Math.min(255, Math.abs(a.data[i + 2] - b.data[i + 2]) * s);
        o.data[i + 3] = 255;
      }
      const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').putImageData(o, 0, 0);
      out.setAttribute('role', 'img'); out.setAttribute('aria-label', 'Error level analysis result');
      $('#elOut').innerHTML = `<figure style="margin:0"><figcaption class="lbl">Original</figcaption><img src="${img.src}" alt="Original photo"></figure><figure style="margin:0"><figcaption class="lbl">Error levels <button class="link-btn" id="elSave">Save</button></figcaption></figure>`;
      $('#elOut').lastElementChild.appendChild(out);
      $('#elSave').onclick = () => out.toBlob((bl) => download(bl, 'ela-' + name.replace(/\.\w+$/, '') + '.png'));
    };
    const handle = async (file) => {
      if (!file) return;
      try { name = file.name; img = await loadImg(URL.createObjectURL(file)); await runEla(); award('ela', file.name + file.size); }
      catch (e) { $('#elOut').innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
    };
    $('#elFile').onchange = (e) => handle(e.target.files[0]);
    $('#elQ').oninput = runEla; $('#elS').oninput = runEla;
    const drop = $('#elDrop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
  });

  /* ===================== Video frame extractor ===================== */
  reg('frames', (body) => {
    body.innerHTML = head('Video frame extractor', 'Pull still frames out of a video so you can reverse-image search them. Old footage passed off as new is the most common viral fake, and a single frame is often enough to find the original. The video stays on your device.') +
      `<div class="card"><label class="drop" id="frDrop"><input type="file" id="frFile" accept="video/*"><span><b>Choose a video</b> or drop it here (MP4, WebM, MOV)</span></label>
      <div class="form-grid" style="margin-top:12px"><label><span>Take a frame</span><select id="frMode"><option value="12">12 evenly spaced</option><option value="24">24 evenly spaced</option><option value="i1">Every second</option><option value="i2">Every 2 seconds</option><option value="i5">Every 5 seconds</option></select></label></div>
      <div class="btn-row"><button class="btn go" id="frRun" disabled>Extract frames</button><button class="btn" id="frAll" disabled>Download all</button></div><p class="muted small" id="frInfo"></p></div>
      <div class="frames" id="frOut"></div>
      <p class="muted small">Then upload a frame to <a class="link-btn" href="https://lens.google.com/" target="_blank" rel="noopener noreferrer">Google Lens</a>, <a class="link-btn" href="https://yandex.com/images/" target="_blank" rel="noopener noreferrer">Yandex</a> or <a class="link-btn" href="https://tineye.com/" target="_blank" rel="noopener noreferrer">TinEye</a>.</p>`;
    const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.preload = 'auto';
    let shots = [], fname = '';
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${String(Math.floor((t % 1) * 10))}`;
    const seek = (t) => new Promise((res) => { const on = () => { video.removeEventListener('seeked', on); res(); }; video.addEventListener('seeked', on); video.currentTime = t; });
    const load = (file) => {
      if (!file) return;
      fname = file.name.replace(/\.\w+$/, '');
      video.src = URL.createObjectURL(file);
      $('#frInfo').textContent = 'Loading…';
      video.onloadedmetadata = () => { $('#frInfo').textContent = `${file.name} · ${fmt(video.duration)} · ${video.videoWidth}×${video.videoHeight}`; $('#frRun').disabled = false; };
      video.onerror = () => { $('#frInfo').textContent = 'This browser can’t play that video format. Try MP4 (H.264) or WebM.'; };
    };
    $('#frRun').onclick = async () => {
      const d = video.duration; if (!isFinite(d) || !d) return;
      const m = $('#frMode').value;
      let times = m.startsWith('i') ? Array.from({ length: Math.min(120, Math.floor(d / +m.slice(1)) + 1) }, (_, i) => i * +m.slice(1)) : Array.from({ length: +m }, (_, i) => (d * (i + 0.5)) / +m);
      times = times.filter((t) => t < d);
      $('#frRun').disabled = true; $('#frOut').innerHTML = ''; shots.forEach((s) => URL.revokeObjectURL(s.url)); shots = [];
      const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
      const x = c.getContext('2d');
      for (const t of times) {
        await seek(t);
        x.drawImage(video, 0, 0);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
        const url = URL.createObjectURL(blob);
        shots.push({ t, url, blob });
        $('#frOut').insertAdjacentHTML('beforeend', `<figure><img src="${url}" alt="Frame at ${fmt(t)}"><figcaption><span>${fmt(t)}</span><button class="link-btn" data-s="${shots.length - 1}">Save</button></figcaption></figure>`);
        $('#frInfo').textContent = `Extracted ${shots.length} of ${times.length}…`;
      }
      $('#frInfo').textContent = `${shots.length} frames. Click Save on any frame, or Download all.`;
      $('#frRun').disabled = false; $('#frAll').disabled = !shots.length;
      award('frames', fname + d);
    };
    $('#frOut').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { const s = shots[+b.dataset.s]; download(s.blob, `${fname}-${s.t.toFixed(1)}s.jpg`); } });
    $('#frAll').onclick = async () => { for (const s of shots) { download(s.blob, `${fname}-${s.t.toFixed(1)}s.jpg`); await new Promise((r) => setTimeout(r, 250)); } };
    $('#frFile').onchange = (e) => load(e.target.files[0]);
    const drop = $('#frDrop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer.files[0]); });
  });

  /* ===================== Document metadata ===================== */
  async function unzipEntries(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Not a valid Office / ZIP file.');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      entries[name] = { method, csize, off };
      p += 46 + nlen + elen + clen;
    }
    entries.read = async (name) => {
      const e = entries[name]; if (!e) return null;
      const lnl = dv.getUint16(e.off + 26, true), lel = dv.getUint16(e.off + 28, true);
      const data = u8.subarray(e.off + 30 + lnl + lel, e.off + 30 + lnl + lel + e.csize);
      if (e.method === 0) return new TextDecoder().decode(data);
      if (e.method !== 8 || typeof DecompressionStream === 'undefined') return null;
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    };
    return entries;
  }
  const xmlVal = (xml, tag) => { const m = xml && xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`)); return m ? m[1].replace(/<[^>]+>/g, '').trim() : ''; };
  function pdfString(s) {
    if (!s) return '';
    if (s.startsWith('<')) {
      const b = (s.slice(1, -1).replace(/\s/g, '').match(/../g) || []).map((x) => parseInt(x, 16));
      if (b[0] === 0xfe && b[1] === 0xff) { let o = ''; for (let i = 2; i + 1 < b.length; i += 2) o += String.fromCharCode((b[i] << 8) | b[i + 1]); return o; }
      return String.fromCharCode(...b);
    }
    let t = s.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (m, c) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[c] || String.fromCharCode(parseInt(c, 8))));
    if (t.charCodeAt(0) === 0xfe && t.charCodeAt(1) === 0xff) { let o = ''; for (let i = 2; i + 1 < t.length; i += 2) o += String.fromCharCode((t.charCodeAt(i) << 8) | t.charCodeAt(i + 1)); t = o; }
    return t;
  }
  const pdfDate = (d) => { const m = /D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?/.exec(d || ''); if (!m) return d || ''; return `${m[1]}-${m[2] || '01'}-${m[3] || '01'} ${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}${m[7] === 'Z' ? ' UTC' : m[7] ? ` UTC${m[7]}${m[8]}:${m[9] || '00'}` : ''}`; };
  reg('docmeta', (body) => {
    body.innerHTML = head('Document metadata', 'Reveals who really wrote a document: author names, the computer’s user account, company, editing software, creation and edit times, total editing time, and the people who left comments or tracked changes. Works with PDF, Word, Excel, PowerPoint and OpenDocument files. Nothing is uploaded.') +
      `<div class="card"><label class="drop" id="dmDrop"><input type="file" id="dmFile" accept=".pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.docm,.xlsm,.pptm"><span><b>Choose a document</b> or drop it here</span></label></div><div id="dmOut"></div>`;
    const handle = async (file) => {
      if (!file) return;
      const out = $('#dmOut'); out.innerHTML = '<p class="muted">Reading…</p>';
      try {
        const buf = await file.arrayBuffer();
        const head4 = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)));
        let rows = [['File', file.name], ['Size', (file.size / 1024).toFixed(1) + ' KB']];
        const people = new Set();
        if (head4.startsWith('%PDF')) {
          const txt = new TextDecoder('latin1').decode(new Uint8Array(buf));
          rows.push(['Format', 'PDF ' + (head4.slice(5, 8) || '')]);
          const STR = '(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)';
          const info = {};
          ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate'].forEach((k) => { const m = txt.match(new RegExp('/' + k + '\\s*' + STR)); if (m) info[k] = pdfString(m[1]); });
          const xmp = (txt.match(/<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/) || [])[0] || '';
          const xa = xmlVal(xmp, 'dc:creator'), tool = xmlVal(xmp, 'xmp:CreatorTool'), cd = xmlVal(xmp, 'xmp:CreateDate'), md = xmlVal(xmp, 'xmp:ModifyDate');
          rows.push(['Title', info.Title || xmlVal(xmp, 'dc:title')], ['Author', info.Author || xa], ['Subject', info.Subject], ['Keywords', info.Keywords],
            ['Made with', info.Creator || tool], ['PDF made by', info.Producer || xmlVal(xmp, 'pdf:Producer')],
            ['Created', info.CreationDate ? pdfDate(info.CreationDate) : cd], ['Modified', info.ModDate ? pdfDate(info.ModDate) : md],
            ['Pages (approx.)', String((txt.match(/\/Type\s*\/Page[^s]/g) || []).length || '')],
            ['Edited after creation', (txt.match(/%%EOF/g) || []).length > 1 ? `Yes: saved ${(txt.match(/%%EOF/g) || []).length} times (incremental updates)` : ''],
            ['Document ID', (xmlVal(xmp, 'xmpMM:DocumentID') || '').replace(/^uuid:/, '')]);
          if (info.Author || xa) people.add(info.Author || xa);
        } else if (head4.startsWith('PK')) {
          const z = await unzipEntries(buf);
          const core = await z.read('docProps/core.xml'), app = await z.read('docProps/app.xml'), meta = await z.read('meta.xml');
          if (core || app) {
            rows.push(['Format', /xl\//.test(Object.keys(z).join(' ')) ? 'Excel workbook' : /ppt\//.test(Object.keys(z).join(' ')) ? 'PowerPoint deck' : 'Word document'],
              ['Title', xmlVal(core, 'dc:title')], ['Author', xmlVal(core, 'dc:creator')], ['Last saved by', xmlVal(core, 'cp:lastModifiedBy')],
              ['Created', xmlVal(core, 'dcterms:created')], ['Modified', xmlVal(core, 'dcterms:modified')], ['Last printed', xmlVal(core, 'cp:lastPrinted')],
              ['Revision', xmlVal(core, 'cp:revision')], ['Subject', xmlVal(core, 'dc:subject')], ['Keywords', xmlVal(core, 'cp:keywords')], ['Description', xmlVal(core, 'dc:description')],
              ['Company', xmlVal(app, 'Company')], ['Manager', xmlVal(app, 'Manager')], ['Software', [xmlVal(app, 'Application'), xmlVal(app, 'AppVersion')].filter(Boolean).join(' ')],
              ['Template', xmlVal(app, 'Template')], ['Total editing time', xmlVal(app, 'TotalTime') ? xmlVal(app, 'TotalTime') + ' minutes' : ''],
              ['Pages / words', [xmlVal(app, 'Pages'), xmlVal(app, 'Words')].filter(Boolean).join(' pages · ') + (xmlVal(app, 'Words') ? ' words' : '')]);
            [xmlVal(core, 'dc:creator'), xmlVal(core, 'cp:lastModifiedBy')].forEach((p) => p && people.add(p));
            for (const f of ['word/comments.xml', 'word/document.xml', 'word/people.xml']) {
              const x = await z.read(f);
              if (x) (x.match(/w(?:15)?:author="([^"]+)"/g) || []).forEach((m) => people.add(m.replace(/^.*?="|"$/g, '')));
            }
            const authorsXml = Object.keys(z).filter((k) => /^xl\/(comments|threadedComments|persons)/.test(k));
            for (const f of authorsXml) { const x = await z.read(f); (x && (x.match(/<author>([^<]+)<\/author>|displayName="([^"]+)"/g) || [])).forEach((m) => people.add(m.replace(/<\/?author>|displayName="|"/g, ''))); }
          } else if (meta) {
            rows.push(['Format', 'OpenDocument'], ['Title', xmlVal(meta, 'dc:title')], ['First author', xmlVal(meta, 'meta:initial-creator')], ['Last saved by', xmlVal(meta, 'dc:creator')],
              ['Created', xmlVal(meta, 'meta:creation-date')], ['Modified', xmlVal(meta, 'dc:date')], ['Software', xmlVal(meta, 'meta:generator')], ['Edit cycles', xmlVal(meta, 'meta:editing-cycles')], ['Editing time', xmlVal(meta, 'meta:editing-duration')]);
            [xmlVal(meta, 'meta:initial-creator'), xmlVal(meta, 'dc:creator')].forEach((p) => p && people.add(p));
          } else throw new Error('No document properties found in this file.');
        } else throw new Error('Unsupported file. Choose a PDF, Word, Excel, PowerPoint or OpenDocument file.');
        rows = rows.filter((r) => r[1]);
        out.innerHTML = `<dl class="facts col" style="margin-top:14px">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` +
          (people.size ? `<div class="card"><h3>People found in this file</h3><div class="perm">${[...people].map((p) => `<button class="chip" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div><p class="muted small">Click a name to investigate it. User account names often reuse the same handle elsewhere.</p></div>` : '');
        award('docmeta', file.name + file.size);
      } catch (e) { out.innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
    };
    $('#dmOut').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) DS.investigate(b.dataset.p); });
    $('#dmFile').onchange = (e) => handle(e.target.files[0]);
    const drop = $('#dmDrop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); });
  });

  /* ===================== Sun & shadow (chronolocation) ===================== */
  const RAD = Math.PI / 180, DAY = 864e5, J1970 = 2440588, J2000 = 2451545, OBL = RAD * 23.4397;
  function sunPos(date, lat, lng) {
    const d = date.valueOf() / DAY - 0.5 + J1970 - J2000;
    const M = RAD * (357.5291 + 0.98560028 * d);
    const L = M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
    const dec = Math.asin(Math.sin(OBL) * Math.sin(L));
    const ra = Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L));
    const H = RAD * (280.16 + 360.9856235 * d) - RAD * -lng - ra, phi = RAD * lat;
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
    const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    return { az: ((az / RAD) + 180 + 360) % 360, alt: alt / RAD };
  }
  reg('sun', (body) => {
    const now = new Date(), off = -now.getTimezoneOffset() / 60;
    const pad = (n) => String(n).padStart(2, '0');
    body.innerHTML = head('Sun & shadow', 'Work out when a photo was taken from its shadows. Enter the place and a time to see where the sun was and how long shadows were, or measure a shadow in the photo to find the times of day that match.') +
      `<div class="card"><div class="form-grid">
        <label><span>Location (coordinates or map link)</span><input id="snLoc" placeholder="51.5007, -0.1246" spellcheck="false"></label>
        <label><span>Date</span><input type="date" id="snDate" value="${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}"></label>
        <label><span>Local time</span><input type="time" id="snTime" value="${pad(now.getHours())}:${pad(now.getMinutes())}"></label>
        <label><span>UTC offset (hours)</span><input type="number" id="snOff" step="0.25" min="-12" max="14" value="${off}"></label>
      </div>
      <h3 class="kit-h3">Find the time from a shadow (optional)</h3>
      <div class="form-grid"><label><span>Object height</span><input type="number" id="snH" min="0" step="any" placeholder="e.g. 1.8"></label><label><span>Its shadow length (same units)</span><input type="number" id="snS" min="0" step="any" placeholder="e.g. 2.4"></label></div></div>
      <div id="snOut" aria-live="polite"></div>`;
    const compass = (az, alt) => {
      const r = 80, cx = 100, cy = 100, p = (a, rr) => [cx + rr * Math.sin(a * RAD), cy - rr * Math.cos(a * RAD)];
      const [sx, sy] = p(az, alt > 0 ? r * (1 - alt / 90) : r), [hx, hy] = p((az + 180) % 360, alt > 0 ? Math.min(r, 22 / Math.tan(Math.max(alt, 2) * RAD)) : 0);
      return `<svg class="compass" viewBox="0 0 200 200" role="img" aria-label="Sun bearing ${az.toFixed(0)} degrees, shadow points ${((az + 180) % 360).toFixed(0)} degrees">
        <circle cx="100" cy="100" r="80" fill="none" stroke="var(--line-3)"/><circle cx="100" cy="100" r="40" fill="none" stroke="var(--line)"/>
        <line x1="100" y1="16" x2="100" y2="184" stroke="var(--line)"/><line x1="16" y1="100" x2="184" y2="100" stroke="var(--line)"/>
        <text x="100" y="12" text-anchor="middle" fill="var(--faint)" font-size="11" font-family="var(--mono)">N</text><text x="192" y="104" text-anchor="middle" fill="var(--faint)" font-size="11" font-family="var(--mono)">E</text><text x="100" y="198" text-anchor="middle" fill="var(--faint)" font-size="11" font-family="var(--mono)">S</text><text x="8" y="104" text-anchor="middle" fill="var(--faint)" font-size="11" font-family="var(--mono)">W</text>
        ${alt > 0 ? `<line x1="100" y1="100" x2="${hx}" y2="${hy}" stroke="var(--text)" stroke-width="5"/>` : ''}
        <circle cx="${sx}" cy="${sy}" r="8" fill="${alt > 0 ? 'var(--warn)' : 'var(--line-3)'}"/></svg>`;
    };
    const runSun = () => {
      const loc = DS.parseCoords($('#snLoc').value || '');
      const out = $('#snOut');
      if (!loc) { out.innerHTML = '<p class="muted" style="margin-top:12px">Enter a location to begin.</p>'; return; }
      const [lat, lng] = loc, offH = +$('#snOff').value || 0;
      const [Y, Mo, D] = ($('#snDate').value || '').split('-').map(Number), [h, mi] = ($('#snTime').value || '12:00').split(':').map(Number);
      if (!Y) return;
      const utc = (H, Mi) => new Date(Date.UTC(Y, Mo - 1, D, H, Mi) - offH * 36e5);
      const s = sunPos(utc(h, mi), lat, lng);
      const day = []; for (let m = 0; m <= 1440; m += 2) { const p = sunPos(utc(0, m), lat, lng); day.push([m, p.alt, p.az]); }
      const hm = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m % 60))}`;
      let rise = null, set = null, noon = day.reduce((a, b) => (b[1] > a[1] ? b : a));
      for (let i = 1; i < day.length; i++) { if (day[i - 1][1] < -0.833 && day[i][1] >= -0.833 && rise === null) rise = day[i][0]; if (day[i - 1][1] >= -0.833 && day[i][1] < -0.833) set = day[i][0]; }
      const ratio = s.alt > 0 ? 1 / Math.tan(s.alt * RAD) : Infinity;
      let match = '';
      const H = +$('#snH').value, L = +$('#snS').value;
      if (H > 0 && L > 0) {
        const target = Math.atan(H / L) / RAD;
        const hits = day.filter((x) => Math.abs(x[1] - target) < 0.35);
        const groups = []; hits.forEach((x) => { const g = groups[groups.length - 1]; if (g && x[0] - g[g.length - 1][0] <= 6) g.push(x); else groups.push([x]); });
        match = `<div class="verdict ${groups.length ? 'good' : 'mid'}"><b>${groups.length ? 'Matching times: ' + groups.map((g) => { const mid = g[Math.floor(g.length / 2)]; return `${hm(mid[0])} (shadow points ${((mid[2] + 180) % 360).toFixed(0)}°)`; }).join(' or ') : 'The sun never gets that high or low here on this date'}</b><span>The sun was ${target.toFixed(1)}° above the horizon. Use the shadow’s direction in the photo to choose between morning and afternoon.</span></div>`;
      }
      out.innerHTML = `<div class="sun-out">${compass(s.az, s.alt)}<dl class="facts">
        <div><dt>Sun bearing</dt><dd>${s.az.toFixed(1)}° (${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(s.az / 45) % 8]})</dd></div>
        <div><dt>Sun height</dt><dd>${s.alt.toFixed(1)}° ${s.alt < 0 ? '(below the horizon)' : ''}</dd></div>
        <div><dt>Shadows point</dt><dd>${s.alt > 0 ? ((s.az + 180) % 360).toFixed(1) + '°' : 'No sun'}</dd></div>
        <div><dt>Shadow length</dt><dd>${s.alt > 0 ? `${ratio.toFixed(2)}× object height (a 1.8 m person: ${(1.8 * ratio).toFixed(1)} m)` : '—'}</dd></div>
        <div><dt>Sunrise</dt><dd>${rise !== null ? hm(rise) : '—'}</dd></div><div><dt>Solar noon</dt><dd>${hm(noon[0])} · ${noon[1].toFixed(1)}° high</dd></div>
        <div><dt>Sunset</dt><dd>${set !== null ? hm(set) : '—'}</dd></div></dl></div>${match}
        <p class="muted small">Accurate to about 1°. Check the result with <a class="link-btn" href="https://www.suncalc.org/#/${lat},${lng},17/${Y}.${pad(Mo)}.${pad(D)}/${pad(h)}:${pad(mi)}/1/3" target="_blank" rel="noopener noreferrer">SunCalc</a> or <a class="link-btn" href="https://shademap.app/@${lat},${lng},16z" target="_blank" rel="noopener noreferrer">ShadeMap</a>.</p>`;
      DS.awardLater('sun', `${lat},${lng},${Y}${Mo}${D}`);
    };
    body.addEventListener('input', runSun);
    runSun();
  });

  /* ===================== Email header analyser ===================== */
  const SAMPLE_HDR = `Delivered-To: you@example.com
Received: by 2002:a05:6a10:1a4d:b0:4d1:1234:5678 with SMTP id k13csp123456pxb;
        Tue, 12 Mar 2024 09:15:24 -0700 (PDT)
Received: from mail.suspicious-sender.biz (mail.suspicious-sender.biz. [203.0.113.45])
        by mx.google.com with ESMTPS id x2-20020a05600c21c200b00412345678sor1234567wmj.1
        for <you@example.com>; Tue, 12 Mar 2024 09:15:21 -0700 (PDT)
Received: from [192.168.1.20] (unknown [198.51.100.7])
        by mail.suspicious-sender.biz (Postfix) with ESMTPSA id 4AB12C0042
        for <you@example.com>; Tue, 12 Mar 2024 16:14:02 +0000 (UTC)
Authentication-Results: mx.google.com;
       dkim=fail header.i=@paypal.com header.s=pp-dkim1;
       spf=softfail (google.com: domain of transitioning billing@paypal.com does not designate 203.0.113.45 as permitted sender) smtp.mailfrom=billing@paypal.com;
       dmarc=fail (p=REJECT sp=REJECT dis=QUARANTINE) header.from=paypal.com
From: "PayPal Service" <billing@paypal.com>
Reply-To: secure-billing@protonmail-help.com
Return-Path: <bounce@suspicious-sender.biz>
To: you@example.com
Subject: Your account has been limited
Date: Tue, 12 Mar 2024 16:13:58 +0000
Message-ID: <20240312161358.4AB12C0042@mail.suspicious-sender.biz>
X-Mailer: PHPMailer 6.1.4 (https://github.com/PHPMailer/PHPMailer)`;
  function parseHeaders(raw) {
    const lines = raw.replace(/\r\n/g, '\n').split('\n'), out = [];
    for (const l of lines) { if (/^[ \t]/.test(l) && out.length) out[out.length - 1][1] += ' ' + l.trim(); else { const i = l.indexOf(':'); if (i > 0) out.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]); } }
    return out;
  }
  const isPrivate = (ip) => /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fe80:|fc|fd)/i.test(ip);
  const domOf = (s) => ((s || '').match(/@([a-z0-9.-]+\.[a-z]{2,})/i) || [])[1]?.toLowerCase() || '';
  const base = (d) => d.split('.').slice(-2).join('.');
  reg('headers', (body) => {
    body.innerHTML = head('Email header analyser', 'Paste the full headers of a suspicious email to see the real path it took, how long each hop took, which servers and IP addresses sent it, and whether it passed SPF, DKIM and DMARC. In Gmail: ⋮ → “Show original”. In Outlook: File → Properties → Internet headers.') +
      `<div class="card"><label><span>Raw headers</span><textarea id="hdIn" class="tall" spellcheck="false" placeholder="Received: from …"></textarea></label><div class="btn-row"><button class="btn go" id="hdRun">Analyse</button><button class="btn" id="hdSample">Load an example phishing email</button></div></div><div id="hdOut"></div>`;
    const runH = () => {
      const h = parseHeaders($('#hdIn').value);
      const out = $('#hdOut');
      if (!h.length) { out.innerHTML = '<p class="muted">No headers found. Paste the whole header block, starting at the top.</p>'; return; }
      const get = (n) => (h.find((x) => x[0].toLowerCase() === n) || [])[1] || '';
      const all = (n) => h.filter((x) => x[0].toLowerCase() === n).map((x) => x[1]);
      const recv = all('received').reverse();
      let prev = null;
      const hops = recv.map((r, i) => {
        const from = (r.match(/from\s+(\S+)/i) || [])[1] || '', by = (r.match(/by\s+(\S+)/i) || [])[1] || '';
        const ips = [...new Set((r.match(/(?:\d{1,3}\.){3}\d{1,3}|(?<=\[)[0-9a-f:]{6,}(?=\])/gi) || []))];
        const date = new Date((r.split(';').pop() || '').trim().replace(/\s*\(.*\)$/, ''));
        const delay = prev && !isNaN(date) && !isNaN(prev) ? Math.round((date - prev) / 1000) : null;
        if (!isNaN(date)) prev = date;
        return { i: i + 1, from, by, ips, date, delay, with: (r.match(/with\s+(\S+)/i) || [])[1] || '' };
      });
      const auth = all('authentication-results').join(' ') + ' ' + get('received-spf');
      const res = (k) => ((auth.match(new RegExp(k + '=(\\w+)', 'i')) || [])[1] || '').toLowerCase();
      const spf = res('spf') || (/^(pass|fail|softfail|neutral|none)/i.exec(get('received-spf')) || [])[1]?.toLowerCase() || '', dkim = res('dkim'), dmarc = res('dmarc');
      const from = get('from'), fromD = domOf(from), rt = get('reply-to'), rp = get('return-path'), mid = get('message-id');
      const warns = [];
      if (rt && domOf(rt) && base(domOf(rt)) !== base(fromD)) warns.push(`Replies go to a different domain (${domOf(rt)}) than the sender (${fromD}).`);
      if (rp && domOf(rp) && base(domOf(rp)) !== base(fromD)) warns.push(`The bounce address (${domOf(rp)}) doesn’t match the sender (${fromD}).`);
      if (mid && domOf(mid.replace(/[<>]/g, '')) && base(domOf(mid.replace(/[<>]/g, ''))) !== base(fromD)) warns.push(`The message ID was made by ${domOf(mid.replace(/[<>]/g, ''))}, not ${fromD}.`);
      [['SPF', spf], ['DKIM', dkim], ['DMARC', dmarc]].forEach(([n, v]) => { if (/fail/.test(v)) warns.push(`${n} ${v}: the sending server isn’t authorised for ${fromD || 'this domain'}.`); });
      if (/phpmailer|swiftmailer|mass mail|sendblaster/i.test(get('x-mailer'))) warns.push(`Sent with ${get('x-mailer').split(' ')[0]}, a script often used for bulk and phishing mail.`);
      const origin = hops.find((x) => x.ips.some((ip) => !isPrivate(ip)));
      const originIp = origin ? origin.ips.find((ip) => !isPrivate(ip)) : '';
      const badge = (v) => `<span class="${/pass/.test(v) ? 'st-ok' : /fail/.test(v) ? 'st-bad' : 'st-warn'}">${esc(v || 'not found')}</span>`;
      out.innerHTML = `<div class="verdict ${warns.length ? 'bad' : /pass/.test(dmarc + spf) ? 'good' : 'mid'}"><b>${warns.length ? `${warns.length} warning sign${warns.length > 1 ? 's' : ''}` : 'No obvious warning signs'}</b>${warns.map((w) => `<span>• ${esc(w)}</span>`).join('')}</div>
        <dl class="facts" style="margin-top:14px">
          <div><dt>From</dt><dd>${esc(from)}</dd></div><div><dt>Reply-To</dt><dd>${esc(rt || '—')}</dd></div><div><dt>Return-Path</dt><dd>${esc(rp || '—')}</dd></div>
          <div><dt>Subject</dt><dd>${esc(get('subject'))}</dd></div><div><dt>Date</dt><dd>${esc(get('date'))}</dd></div><div><dt>Mail client</dt><dd>${esc(get('x-mailer') || get('user-agent') || '—')}</dd></div>
          <div><dt>SPF</dt><dd>${badge(spf)}</dd></div><div><dt>DKIM</dt><dd>${badge(dkim)}</dd></div><div><dt>DMARC</dt><dd>${badge(dmarc)}</dd></div>
          <div><dt>Likely origin IP</dt><dd>${originIp ? `<button class="link-btn" data-inv="${esc(originIp)}" data-t="ip">${esc(originIp)}</button>` : '—'}</dd></div>
          ${get('x-originating-ip') ? `<div><dt>X-Originating-IP</dt><dd>${esc(get('x-originating-ip'))}</dd></div>` : ''}
        </dl>
        <div class="card"><h3>Route (${hops.length} hops, first to last)</h3>${hops.map((x) => `<div class="hop"><b>${x.i}</b><div><div>${esc(x.from || '?')} → ${esc(x.by || '?')} ${x.with ? `<span class="muted small">${esc(x.with)}</span>` : ''}</div>
          <div class="mono">${x.ips.map((ip) => isPrivate(ip) ? `${esc(ip)} (private)` : `<button class="link-btn" data-inv="${esc(ip)}" data-t="ip">${esc(ip)}</button>`).join(' · ') || 'no IP'} ${isNaN(x.date) ? '' : '· ' + esc(x.date.toISOString().replace('T', ' ').slice(0, 19)) + ' UTC'} ${x.delay !== null ? `· <span class="${x.delay > 300 || x.delay < -60 ? 'st-warn' : ''}">${x.delay < 0 ? 'clock skew ' : '+'}${Math.abs(x.delay)}s</span>` : ''}</div></div></div>`).join('')}</div>`;
      award('headers', (get('message-id') || from).slice(0, 120));
    };
    $('#hdRun').onclick = runH;
    $('#hdSample').onclick = () => { $('#hdIn').value = SAMPLE_HDR; runH(); };
    $('#hdOut').addEventListener('click', (e) => { const b = e.target.closest('[data-inv]'); if (b) DS.investigate(b.dataset.inv, b.dataset.t); });
  });

  /* ===================== Phone number analyser ===================== */
  reg('phone', (body) => {
    body.innerHTML = head('Phone number analyser', 'Check if a number is valid, which country it belongs to and whether it’s a mobile, landline, VoIP or premium-rate line. It works offline with Google’s phone-number rules, so the number isn’t sent anywhere.') +
      `<div class="card"><div class="form-grid"><label><span>Phone number</span><input id="phIn" inputmode="tel" placeholder="+44 7700 900123" autocomplete="off"></label><label><span>Country (if no +code)</span><select id="phCc"><option value="">Loading…</option></select></label></div></div><div id="phOut" aria-live="polite"></div>`;
    DS.loadPhoneLib().then((lib) => {
      let names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { names = null; }
      const cs = lib.getCountries().map((c) => [c, names ? names.of(c) : c]).sort((a, b) => a[1].localeCompare(b[1]));
      const guess = (navigator.language.split('-')[1] || '').toUpperCase();
      $('#phCc').innerHTML = '<option value="">From the + code</option>' + cs.map(([c, n]) => `<option value="${c}" ${c === guess ? 'selected' : ''}>${esc(n)} (+${lib.getCountryCallingCode(c)})</option>`).join('');
      const runP = () => {
        const v = $('#phIn').value.trim(), out = $('#phOut');
        if (v.replace(/\D/g, '').length < 4) { out.innerHTML = ''; return; }
        const n = lib.parsePhoneNumberFromString(v, $('#phCc').value || undefined);
        if (!n) { out.innerHTML = '<p class="muted" style="margin-top:12px">Couldn’t read that number. Add the country code, or pick a country.</p>'; return; }
        const digits = n.number.replace(/\D/g, '');
        out.innerHTML = `<div class="live" style="margin-top:14px"><div class="lv">${DS.phoneFacts(n)}</div></div>
          <div class="btn-row"><button class="btn go" data-inv="${esc(n.number)}">Investigate this number</button><a class="btn" href="https://wa.me/${digits}" target="_blank" rel="noopener noreferrer">Open in WhatsApp</a><a class="btn" href="https://t.me/+${digits}" target="_blank" rel="noopener noreferrer">Open in Telegram</a><a class="btn" href="https://www.google.com/search?q=${enc('"' + n.number + '" OR "' + n.formatNational() + '"')}" target="_blank" rel="noopener noreferrer">Search the web</a></div>`;
        DS.awardLater('phone', n.number);
      };
      body.addEventListener('input', runP); $('#phCc').onchange = runP;
      $('#phOut').addEventListener('click', (e) => { const b = e.target.closest('[data-inv]'); if (b) DS.investigate(b.dataset.inv, 'phone'); });
    }).catch((e) => { $('#phOut').innerHTML = `<p class="warn">${esc(e.message)}</p>`; });
  });

  // reopen the remembered tool now that every tool is registered
  DS.openKit(DS.store.get('kit', 'dork'));
})();
