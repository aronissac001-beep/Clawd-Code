// Fighting with thumbs: tap to hit, hold to keep hitting, flick for a wide swing, tap and hold to shoot. Two phones, empty station.
import { mkdirSync } from 'node:fs';
import { Player, browser, server, sleep } from './lib.mjs';
process.env.EMPTY_STATION = '1';
const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }], only = process.argv[2], shots = process.env.SHOTS ?? 'shots'; mkdirSync(shots, { recursive: true });
let failed = 0; const check = (ok, what, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${ok ? '' : JSON.stringify(x)}`); if (!ok) failed++; };
const until = async (fn, ms = 4000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await sleep(50); } };
const host = await server(Number(process.env.PORT ?? 8241)), b = await browser();
await Promise.all(SIZES.filter((s) => !only || `${s.width}x${s.height}` === only).map(async (size) => {
  const tag = `${size.width}x${size.height}`, say = (ok, w, x) => check(ok, `${tag} ${w}`, x);
  const code = (await (await fetch(host.url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).code;
  const A = await Player.open(b, `${host.url}/?join=${code}`, size), B = await Player.open(b, `${host.url}/?join=${code}`, size);
  await A.start('Ann Ace', 'Security Officer'); await B.start('Ben Bag', 'Security Officer'); const id = await B.s(() => window.deadshift.st.me);
  const spot = [30.5, 25.5], p = spot; await Promise.all([A.walk(spot[0], spot[1], 0.35, 60000), B.walk(spot[0] - 0.9, spot[1], 0.35, 60000)]); say(await until(() => A.s((i) => window.deadshift.st.things.has(i), id)), 'they stand together', [p, await B.pos()]);
  const blows = () => B.s(() => window.deadshift.view.hits ?? 0); await B.s(() => { const v = window.deadshift.view, was = v.show.bind(v), me = window.deadshift.st.me; v.hits = 0; v.show = (st, l) => { v.hits += l.filter((e) => e[0] === 'h' && e[1] === me && e[2] !== 'Drip').length; was(st, l); }; });
  const at = async (i) => { await A.still(); return A.s((i) => { const { view } = window.deadshift, q = view.place(i); return view.toScreen(q[0], q[1] - 0.1); }, i); };
  await A.page.locator('#b-fight').tap(); await until(() => A.s(() => window.deadshift.hud.combat)); await sleep(700);
  let q = await at(id); await A.page.touchscreen.tap(q[0], q[1]); say(await until(async () => (await blows()) === 1, 1500), 'one tap lands one blow', await blows());
  await sleep(1100); await A.page.touchscreen.tap(q[0] - 16, q[1] + 10); say(await until(async () => (await blows()) === 2, 1500), 'a sloppy tap still lands', await blows());
  await sleep(1100); q = await at(id); const c0 = await blows(), t0 = Date.now(); await A.touch('touchStart', [q]); await sleep(3300); await A.page.screenshot({ path: `${shots}/${tag}-fight-hold.png` }); await A.touch('touchEnd', []); const n = await blows(), secs = (Date.now() - t0) / 1000; say(n - c0 >= secs - 1 && n - c0 <= secs + 1.5, 'holding keeps hitting, once a second', [n - c0, secs]);
  await sleep(1200); const m = await blows(); say(m <= n + 1, 'and stops when lifted', [n, m]);
  const pad = await A.mid('#aim'), dir = await A.s((i) => { const { st, view } = window.deadshift, q = view.place(i); const d = Math.hypot(q[0] - st.x, q[1] - st.y); return [(q[0] - st.x) / d, (q[1] - st.y) / d]; }, id);
  const push = async (k, ms) => { await A.touch('touchStart', [pad]); await A.touch('touchMove', [[pad[0] + dir[0] * k, pad[1] + dir[1] * k]]); await sleep(ms); await A.touch('touchEnd', []); };
  await sleep(1000); let c = await blows(); await push(48, 30); say(await until(async () => (await blows()) > c, 1500), 'a flick of the stick swings wide');
  await sleep(1500); c = await blows(); await push(48, 2600); say((await blows()) - c >= 2, 'holding the stick keeps hitting', (await blows()) - c);
  // Walking with one thumb while hitting with the other.
  await sleep(1200); c = await blows(); const s = [size.width * 0.2, size.height - 120]; await A.touch('touchStart', [s]); await A.touch('touchMove', [[s[0] + 14, s[1]]]); await A.touch('touchStart', [[s[0] + 14, s[1]], q]); await sleep(500); await A.touch('touchEnd', []); say(await until(async () => (await blows()) > c, 1500), 'one thumb walks while the other hits');
  say(await until(() => A.s(() => !window.deadshift.st.moving), 600), 'and nobody keeps walking afterwards');
  // Guns: draw the pistol from a pocket, back off, and shoot by touching.
  await A.s(() => window.deadshift.act({ t: 'move', id: window.deadshift.hud.inv.slots.pocket1.id, to: { k: 'hand', i: window.deadshift.hud.inv.active } }));
  const rounds = () => A.s(() => window.deadshift.hud.gun?.[0] ?? -1); say(await until(async () => (await rounds()) > 0), 'the pistol is in hand'); await B.walk(33.4, 25.5, 0.35, 15000); await A.walk(30.5, 25.5, 0.35, 15000);
  await sleep(400); let full = await rounds(); c = await blows(); q = await at(id); await A.page.touchscreen.tap(q[0], q[1]); say(await until(async () => (await rounds()) === full - 1, 1500), 'one tap fires one shot', [full, await rounds()]); say(await until(async () => (await blows()) > c, 1500), 'and it hits them');
  await sleep(500); full = await rounds(); await push(24, 700); say((await rounds()) === full, 'half a push only takes aim', [full, await rounds()]); await A.touch('touchStart', [pad]); await A.touch('touchMove', [[pad[0] + 26, pad[1]]]); await sleep(250); await A.page.screenshot({ path: `${shots}/${tag}-fight-aim.png` }); await A.touch('touchEnd', []);
  full = await rounds(); await push(48, 700); say((await rounds()) < full, 'a full push fires', [full, await rounds()]);
  await sleep(500); full = await rounds(); q = await at(id); await A.touch('touchStart', [q]); await sleep(1200); await A.touch('touchEnd', []); await sleep(400); const left = await rounds(); say(full - left >= Math.min(full, 3), 'holding keeps shooting', [full, left]); await sleep(700); say((await rounds()) === left, 'and stops when lifted', [left, await rounds()]);
  say(!A.errors.length && !B.errors.length, 'no script errors', [...A.errors, ...B.errors].slice(0, 2)); await A.c.close(); await B.c.close();
}).map((q) => q.catch((e) => check(false, 'crashed', e.stack.slice(0, 500)))));
await b.close(); host.stop(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
