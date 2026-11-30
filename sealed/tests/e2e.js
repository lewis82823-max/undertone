// End-to-end: two isolated browser profiles chat through the real UI.
// Run: node sealed/tests/e2e.js   (serves the folder itself on 127.0.0.1)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const problems = [];
  const mk = async (label) => {
    const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') problems.push(label + ' console: ' + m.text()); });
    p.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
    p.on('request', (rq) => { if (!rq.url().startsWith(url)) problems.push(label + ' external request: ' + rq.url()); });
    await p.goto(url);
    // Settings → "No servers at all" (the sandbox has no UDP to the internet)
    await p.click('#settingsBtn');
    await p.check('input[name=ice][value=none]');
    await p.click('#dlgActions button[value=ok]');
    return p;
  };
  const alice = await mk('alice'), bob = await mk('bob');
  const aliceId = (await alice.textContent('#myId')).trim(), bobId = (await bob.textContent('#myId')).trim();
  console.log('ids', aliceId, bobId);
  if (aliceId === bobId) fail('ids equal');

  await alice.click('text=Create invite');
  const invite = await alice.locator('textarea.code').first().inputValue({ timeout: 15000 });
  await alice.waitForFunction(() => document.querySelector('textarea.code')?.value.startsWith('SEALED-INVITE:'), null, { timeout: 15000 });
  const inv = await alice.locator('textarea.code').first().inputValue();
  console.log('invite length', inv.length);

  // wrong code types are rejected with a helpful message
  await bob.fill('textarea[aria-label="Invite code"]', 'hello');
  await bob.click('text=Join chat');
  if (!(await bob.textContent('.err')).includes("doesn't look like")) fail('bad invite not rejected');

  await bob.fill('textarea[aria-label="Invite code"]', inv);
  await bob.click('text=Join chat');
  await bob.waitForFunction(() => document.querySelector('textarea.code')?.value.startsWith('SEALED-REPLY:'), null, { timeout: 15000 });
  const reply = await bob.locator('textarea.code').first().inputValue();

  await alice.fill('textarea[aria-label="Reply code"]', reply);
  await alice.click('button:text-is("Connect")');
  await alice.waitForSelector('.composer textarea:not([disabled])', { timeout: 20000 });
  await bob.waitForSelector('.composer textarea:not([disabled])', { timeout: 20000 });
  console.log('connected');

  // the header shows the peer's ID
  const shownOnAlice = await alice.textContent('.chat-head .who span');
  if (shownOnAlice !== bobId) fail(`alice sees ${shownOnAlice}, expected ${bobId}`);

  const evil = '<img src=x onerror=alert(1)> **hi**\nline two';
  await alice.fill('.composer textarea', evil);
  await alice.press('.composer textarea', 'Enter');
  await bob.waitForSelector('.msg.them', { timeout: 5000 });
  const got = await bob.locator('.msg.them').first().evaluate((el) => el.firstChild.textContent);
  if (got !== evil) fail('message mismatch: ' + JSON.stringify(got));
  if (await bob.locator('.msg img').count()) fail('HTML was rendered!');

  await bob.fill('.composer textarea', 'hey alice');
  await bob.click('.composer button');
  await alice.waitForSelector('.msg.them', { timeout: 5000 });
  console.log('messages both ways ok');

  // safety numbers equal on both sides
  const sn = async (p) => { await p.click('text=Verify'); const t = await p.textContent('.safety'); await p.click('#dlgActions button[value=verify]'); return t; };
  const sa = await sn(alice), sb = await sn(bob);
  console.log('safety', sa);
  if (sa !== sb || sa.length !== 60) fail('safety numbers differ');
  if ((await alice.textContent('.badge')) !== 'Verified') fail('badge not updated');

  // disappearing messages: 30s → the setting syncs to the other side
  await alice.selectOption('.chat-head select', '30');
  await bob.waitForFunction(() => document.querySelector('.chat-head select').value === '30', null, { timeout: 5000 });
  console.log('ttl sync ok');

  // end chat → other side sees it ended
  await alice.click('text=End chat');
  await alice.click('#dlgActions button[value=ok]');
  await bob.waitForFunction(() => document.querySelector('.composer textarea').disabled, null, { timeout: 5000 });
  console.log('end ok:', await bob.locator('.sys').last().textContent());

  // Save identity, reload, unlock → same ID; wrong passphrase rejected
  await bob.click('#saveIdBtn');
  await bob.fill('#dlgBody input >> nth=0', 'correct horse battery staple');
  await bob.fill('#dlgBody input >> nth=1', 'correct horse battery staple');
  await bob.click('#dlgActions button[value=ok]');
  await bob.waitForFunction(() => localStorage.getItem('sealed.vault.v1'), null, { timeout: 15000 });
  const vault = await bob.evaluate(() => localStorage.getItem('sealed.vault.v1'));
  if (vault.includes('Contact') || vault.includes('turnUrl')) fail('vault not encrypted');
  await bob.reload();
  await bob.fill('input[type=password]', 'wrong passphrase!!');
  await bob.click('button:text-is("Unlock")');
  await bob.waitForSelector('text=Wrong passphrase.', { timeout: 15000 });
  await bob.fill('input[type=password]', 'correct horse battery staple');
  await bob.click('button:text-is("Unlock")');
  await bob.waitForSelector('text=Create invite', { timeout: 15000 });
  const bobId2 = (await bob.textContent('#myId')).trim();
  if (bobId2 !== bobId) fail('identity not restored');
  console.log('vault ok');

  // Wipe
  await bob.click('#wipeBtn');
  const navId0 = await bob.evaluate(() => performance.timeOrigin);
  await Promise.all([bob.waitForEvent('load', { timeout: 15000 }), bob.click('#dlgActions button[value=ok]')]);
  await bob.waitForSelector('text=Create invite', { timeout: 15000 });
  if ((await bob.evaluate(() => performance.timeOrigin)) === navId0) fail('page did not reload after wipe');
  if (await bob.evaluate(() => localStorage.length)) fail('wipe left data');
  if ((await bob.textContent('#myId')).trim() === bobId) fail('wipe kept identity');
  console.log('wipe ok');

  await alice.setViewportSize({ width: 390, height: 800 });
  await alice.click('#newChatBtn');
  if (process.env.SHOT_DIR) await alice.screenshot({ path: process.env.SHOT_DIR + '/mobile.png' });
  const overflow = await alice.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  if (overflow) fail('horizontal overflow on mobile');

  for (const p of problems) fail(p);
  await browser.close(); srv.close();
  console.log(process.exitCode ? 'E2E FAILED' : 'E2E PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
