// Regression: Wipe pressed while "Keep identity" is still deriving its key must
// leave nothing behind. Run: node sealed/tests/wipe-race.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.env.SEALED_ROOT || path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  const rel = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const send = () => { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); };
  // Slow network (e.g. over Tor): the page itself takes 1.5 s to arrive.
  if (f.endsWith('index.html')) setTimeout(send, 1500); else send();
});
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  let failed = 0;
  for (let run = 0; run < 5; run++) {
    const page = await (await browser.newContext()).newPage();
    let errors = 0;
    page.on('pageerror', (e) => { errors++; console.log('  pageerror:', e.message); });
    await page.goto(url);
    // Make key derivation slow and observable, so the race is hit every time.
    // Worst-case timing: the key derivation finishes in the instant right after the
    // wipe deletes the vault and before the page unloads.
    await page.evaluate(() => {
      const orig = crypto.subtle.deriveKey.bind(crypto.subtle);
      let release;
      const gate = new Promise((r) => { release = r; });
      const rm = Storage.prototype.removeItem;
      Storage.prototype.removeItem = function (k) { rm.call(this, k); release(); };
      crypto.subtle.deriveKey = (...a) => gate.then(() => orig(...a));
    });
    await page.click('#saveIdBtn');
    await page.fill('#dlgBody input >> nth=0', 'correct horse battery staple');
    await page.fill('#dlgBody input >> nth=1', 'correct horse battery staple');
    await page.click('#dlgActions button[value=ok]');      // key derivation now running
    await page.click('#wipeBtn');                           // ...and the user panics
    await Promise.all([page.waitForEvent('load'), page.click('#dlgActions button[value=ok]')]);
    await page.waitForTimeout(500);                        // give a late write every chance
    const left = await page.evaluate(() => localStorage.length);
    const locked = await page.locator('text=Unlock Sealed').count();
    console.log(`run ${run}: localStorage items after wipe = ${left}, unlock screen shown = ${!!locked}, page errors = ${errors}`);
    if (left || locked || errors) failed++;
    await page.context().close();
  }
  await browser.close(); srv.close();
  console.log(failed ? `WIPE RACE: FAILED ${failed}/5` : 'WIPE RACE: PASSED 5/5');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
