// Smoke tests with Playwright and iPhone emulation.
//
//   npm run build && npm run preview &      (or npm run dev)
//   E2E_URL=http://localhost:4173/ node e2e/run.mjs
//
// E2E_BROWSER=webkit (default) or chromium. Multiplayer runs two tabs over the
// BroadcastChannel transport (?net=local), so no signalling server is needed.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const pw = require('playwright');
const URL0 = process.env.E2E_URL ?? 'http://localhost:5173/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
let browserName = process.env.E2E_BROWSER ?? 'webkit';
const only = process.argv.slice(2);

async function launch() {
  try {
    return await pw[browserName].launch(browserName === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
  } catch (e) {
    if (browserName !== 'webkit') throw e;
    console.warn('WebKit is not installed here; falling back to Chromium.');
    browserName = 'chromium';
    return launch();
  }
}

const results = [];
const allErrors = [];
async function test(name, fn) {
  if (only.length && !only.includes(name)) return;
  const t0 = Date.now();
  try {
    await fn();
    results.push([name, 'PASS', Date.now() - t0]);
    console.log(`PASS ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push([name, 'FAIL', Date.now() - t0, e.message]);
    console.log(`FAIL ${name}: ${e.message}`);
    if (allErrors.length) console.log('  page errors:\n  ' + allErrors.slice(-8).join('\n  '));
  }
}

function watchErrors(page, label) {
  const errors = [];
  const push = (x) => { errors.push(x); allErrors.push(x); };
  page.on('pageerror', (e) => push(`${label}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') push(`${label} error: ${m.text()}`);
    else if (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text())) allErrors.push(`${label} warning: ${m.text()}`);
  });
  return errors;
}

const browser = await launch();
const SE = pw.devices['iPhone SE'];
const MAX = pw.devices['iPhone 15 Pro Max'];
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });
const url = (q) => `${URL0}${URL0.includes('?') ? '&' : '?'}${q}`;
const state = (page) => page.evaluate(() => {
  const s = window.app?.session?.state;
  return s ? { seq: s.seq, phase: s.phase.k, players: s.players.map((p) => ({ cash: p.cash, pos: p.pos, bankrupt: p.bankrupt, connected: p.connected })) } : null;
});

// ------------------------------------------------------------------ lobby

await test('lobby', async () => {
  for (const [dev, tag] of [[SE, 'se'], [MAX, 'promax']]) {
    const ctx = await browser.newContext({ ...dev });
    const page = await ctx.newPage();
    const errors = watchErrors(page, tag);
    await page.goto(url('net=local'));
    await page.getByText('Play vs bots').waitFor({ timeout: 30000 });
    await page.waitForTimeout(600);
    await shot(page, `lobby-home-${tag}`);
    await page.getByText('Host a game').click();
    await page.locator('#roomcode').waitFor();
    await page.getByText('+ Normal bot').click();
    await page.waitForTimeout(300);
    await shot(page, `lobby-host-${tag}`);
    // Layout check: nothing important off-screen horizontally.
    const overflow = await page.evaluate(() => document.querySelector('.screen').scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error(`horizontal overflow on ${tag}`);
    await page.getByText('Close room').click();
    await page.getByText('Join a game').click();
    await page.locator('.field.code').waitFor();
    await shot(page, `lobby-join-${tag}`);
    if (errors.length) throw new Error(errors.join('\n'));
    await ctx.close();
  }
});

// ------------------------------------------------------------------ bot game

await test('bot-game', async () => {
  const ctx = await browser.newContext({ ...SE });
  const page = await ctx.newPage();
  const errors = watchErrors(page, 'solo');
  await page.goto(url('net=local&turbo=25&autoplay&debug'));
  await page.getByText('Play vs bots').click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByText('Start game').click();
  await page.locator('#sheet').waitFor();
  await page.waitForTimeout(3000);
  await shot(page, 'game-se');
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < 12 * 60_000) {
    const s = await state(page);
    if (s?.phase === 'gameover') break;
    const line = `seq ${s?.seq} ${s?.phase} cash ${s?.players.map((p) => p.bankrupt ? 'X' : p.cash).join('/')}`;
    if (line !== last && Date.now() % 10 === 0) console.log('   ', line);
    last = line;
    await page.waitForTimeout(2000);
  }
  const s = await state(page);
  if (s?.phase !== 'gameover') throw new Error(`game did not finish: ${last}`);
  await page.getByText(/wins!/).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  await shot(page, 'end-se');
  if (errors.length) throw new Error(errors.slice(0, 5).join('\n'));
  await ctx.close();
});

// ------------------------------------------------------------------ multiplayer

await test('multiplayer', async () => {
  // Same browser context = same origin storage + BroadcastChannel, like two tabs.
  const ctx = await browser.newContext({ ...MAX });
  const host = await ctx.newPage();
  const hostErr = watchErrors(host, 'host');
  await host.goto(url('net=local&debug'));
  await host.getByText('Host a game').click();
  const code = (await host.locator('#roomcode').textContent()).trim();
  console.log('    room', code);

  // The joiner has its own profile (separate clientId), so give it its own storage key space
  // by using a second context sharing nothing but... BroadcastChannel needs the same context,
  // so instead we override the profile before load.
  const joiner = await ctx.newPage();
  const joinErr = watchErrors(joiner, 'joiner');
  await joiner.addInitScript(() => {
    const id = sessionStorage.getItem('e2e-id') ?? crypto.randomUUID();
    sessionStorage.setItem('e2e-id', id);
    const orig = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      if (this === localStorage && k === 'rentopia:profile') return JSON.stringify({ name: 'Joiner', token: 5, clientId: id });
      return orig.call(this, k);
    };
  });
  await joiner.goto(url(`net=local&join=${code}&debug`));
  await joiner.locator('#join-btn').click();
  await host.getByText('Joiner').waitFor({ timeout: 15000 });
  await host.getByText('+ Easy bot').click();
  await shot(host, 'mp-lobby-host');
  await host.getByText(/Start game/).click();
  await joiner.locator('#sheet').waitFor({ timeout: 15000 });
  await joiner.waitForTimeout(2500);
  await shot(joiner, 'mp-game-joiner');

  // Let the joiner take an action on its own turn if it comes up quickly.
  for (let k = 0; k < 40; k++) {
    const roll = joiner.locator('.rollbtn');
    if (await roll.count()) { await roll.click(); console.log('    joiner rolled'); break; }
    const end = joiner.getByText('End turn');
    if (await end.count()) { await end.click(); }
    await joiner.waitForTimeout(1000);
  }

  // 1) Soft drop: the data channel dies (phone locked). The client must reconnect and resync.
  await joiner.evaluate(() => window.app.session.client.dropConnection());
  await joiner.waitForTimeout(12000);
  const status = await joiner.evaluate(() => window.app.session.client.status);
  if (status !== 'online') throw new Error(`joiner did not reconnect (status ${status})`);

  // 2) Hard drop: the tab goes away; the host auto-plays the seat; the player comes back.
  await joiner.close();
  await host.waitForTimeout(14000);
  const hs = await state(host);
  if (hs.players[1].connected) throw new Error('host did not notice the disconnect');
  const back = await ctx.newPage();
  const backErr = watchErrors(back, 'rejoin');
  await back.addInitScript(() => {
    const orig = Storage.prototype.getItem;
    Storage.prototype.getItem = function (k) {
      if (this === localStorage && k === 'rentopia:profile') return JSON.stringify({ name: 'Joiner', token: 5, clientId: window.__e2eId });
      return orig.call(this, k);
    };
  });
  // Reuse the same clientId as before.
  const id = await host.evaluate(() => window.app.session.lobby.seats[1].clientId);
  await back.addInitScript((cid) => { window.__e2eId = cid; }, id);
  await back.goto(url(`net=local&join=${code}&debug`));
  await back.locator('#join-btn').click();
  await back.locator('#sheet').waitFor({ timeout: 20000 });
  await back.waitForTimeout(4000);
  const a = await state(host);
  const b = await state(back);
  if (!b || Math.abs(a.seq - b.seq) > 2) throw new Error(`resync mismatch host ${a?.seq} vs client ${b?.seq}`);
  if (!a.players[1].connected) throw new Error('host still shows the player disconnected');
  await shot(back, 'mp-rejoined');

  // 3) Host reload: resumes the same room from localStorage; the client follows.
  await host.reload();
  await host.locator('#sheet').waitFor({ timeout: 20000 });
  await back.waitForTimeout(12000);
  const a2 = await state(host);
  const b2 = await state(back);
  if (!a2 || !b2 || Math.abs(a2.seq - b2.seq) > 2) throw new Error(`after host reload: host ${a2?.seq} vs client ${b2?.seq}`);
  const errs = [...hostErr, ...joinErr, ...backErr].filter((e) => !/WebGL|GPU stall/.test(e));
  if (errs.length) throw new Error(errs.slice(0, 5).join('\n'));
  await ctx.close();
});

await browser.close();
console.log(`\nbrowser: ${browserName}`);
for (const r of results) console.log(r.slice(0, 2).join('  '), r[3] ?? '');
process.exit(results.some((r) => r[1] === 'FAIL') ? 1 : 0);
