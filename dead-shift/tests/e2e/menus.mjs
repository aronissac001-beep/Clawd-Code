// Menus stay where you left them while the station keeps changing them: the scroll place, an open fold and half-typed words.
// node tests/e2e/menus.mjs
import { mkdirSync } from 'node:fs';
import { Player, browser, server, sleep } from './lib.mjs';
const shots = process.env.SHOTS ?? 'shots'; mkdirSync(shots, { recursive: true });
const host = await server(Number(process.env.PORT ?? 8173)), b = await browser(); let failed = 0;
const check = (ok, what, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${x}`); if (!ok) failed++; };
const visit = async (job, proto, look) => {
  const p = await Player.open(b, host.url, { width: 390, height: 844 }); await p.tapText('Play alone'); await p.start('M', job);
  const spot = await p.s((proto) => { const { st } = window.deadshift; const l = [...st.things.values()].filter((t) => t.p === proto).map((t) => [t.x, t.y, Math.hypot(t.x - st.x, t.y - st.y)]).sort((a, b) => a[2] - b[2]); return l[0] ?? null; }, proto);
  if (!spot) { check(false, `${job} finds a ${proto}`); return p.c.close(); }
  await p.walk(spot[0], spot[1], 1.4, 60000); await p.tapAt(spot[0], spot[1]); await p.page.waitForSelector('#sheet.panel .body', { timeout: 8000 }).catch(() => {});
  if (!(await p.page.locator('#sheet.panel .body').count())) check(false, `${proto} opens`); else await look(p, proto);
  check(!p.errors.length, `${proto}: no errors`, p.errors.slice(0, 2).join(' ')); await p.c.close();
};
const top = (p) => p.s(() => Math.round(document.querySelector('#sheet .body').scrollTop)), drawn = (p) => p.s(() => { window.redrawn = 0; window.watcher?.disconnect(); window.watcher = new MutationObserver(() => window.redrawn++); window.watcher.observe(document.querySelector('#sheet'), { childList: true }); });
/** Taps something that may be redrawn between looking and touching. */
const press = async (p, sel, i = 0) => { await p.s(([sel, i]) => document.querySelectorAll(sel)[i].scrollIntoView({ block: 'nearest' }), [sel, i]); await sleep(300); const [x, y] = await p.s(([sel, i]) => { const r = document.querySelectorAll(sel)[i].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [sel, i]); await p.page.touchscreen.tap(x, y); await sleep(200); };
const scrolls = async (p, proto) => {
  const box = await p.s(() => { const { x, y, width, height } = document.querySelector('#sheet .body').getBoundingClientRect(); return { x, y, width, height }; }), x = box.x + box.width / 2, y = box.y + box.height - 40; await drawn(p);
  await p.touch('touchStart', [[x, y]]); for (let i = 1; i <= 10; i++) { await p.touch('touchMove', [[x, y - i * 16]]); await sleep(16); } await sleep(150); const under = await top(p);
  await sleep(2600); const held = await top(p); await p.touch('touchEnd', []); await sleep(2600); const after = await top(p), n = await p.s(() => window.redrawn);
  check(under > 60 && held === under, `${proto}: stays put under a resting thumb`, `${under} then ${held}`); check(after >= held - 1 && (n > 0 || proto !== 'ChemDispenser'), `${proto}: stays put while its readings change`, `${after}, redrawn ${n} times`);
};
await Promise.all([
  visit('Chemist', 'ChemDispenser', async (p, k) => {
    await press(p, '#sheet summary'); await scrolls(p, k); await p.page.screenshot({ path: `${shots}/menus-dispenser.png` });
    check(await p.s(() => document.querySelector('#sheet details').open), 'the recipe book stays open');
    const find = p.page.locator('#sheet input[type=search]').first(); await find.fill('bica', { timeout: 6000 }); await sleep(1500); await p.page.locator('#sheet h2').tap(); await sleep(1800); check((await find.inputValue()) === 'bica', 'the search keeps its words'); check((await p.page.locator('#sheet .book li').count()) < 12, 'and its results', String(await p.page.locator('#sheet .book li').count()));
    await p.s(() => { document.querySelector('#sheet .body').scrollTop = 40; }); await sleep(300); const was = await top(p); await press(p, '#sheet .chips button', 4); await sleep(300); check(Math.abs((await top(p)) - was) < 3, 'choosing an amount does not move the page');
  }),
  visit('Bartender', 'VendingMachineBooze', scrolls),
  (async () => { // hurt over and over with a finger on a button: the tap still counts, and the button is brought up to date afterwards
    const p = await Player.open(b, host.url, { width: 390, height: 844 }); await p.tapText('Play alone'); await p.start('M', 'Passenger');
    const box = await p.s(() => { const { hud } = window.deadshift; hud.feel({ ...hud.mine, cuffs: true }); window.sent = 0; const old = hud.send; hud.send = (m) => { if (m.t === 'resist') window.sent++; else old.call(hud, m); }; const r = [...document.querySelectorAll('#quick button')].find((q) => /Struggle/.test(q.textContent)).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.touch('touchStart', [box]); for (let i = 0; i < 6; i++) { await p.s((i) => { const { hud } = window.deadshift; hud.feel({ ...hud.mine, cuffs: true, hp: i % 4 }); }, i); await sleep(20); } await p.touch('touchEnd', []); await sleep(200);
    check((await p.s(() => window.sent)) === 1, 'a tap counts while the buttons are changing', String(await p.s(() => window.sent))); await p.s(() => { const { hud } = window.deadshift; hud.feel({ ...hud.mine, cuffs: false, hp: 1 }); }); check(!(await p.s(() => /Struggle/.test(document.querySelector('#quick').textContent))), 'and they catch up afterwards'); await p.c.close();
  })(),
]);
await b.close(); host.stop(); process.exit(failed ? 1 : 0);
