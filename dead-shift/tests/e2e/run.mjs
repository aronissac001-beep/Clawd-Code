// Milestone 1's check, on three phone shapes: two phones share a shift, trade an item, and one
// drops its connection and comes back. Then solo play and the touch controls.
import { mkdirSync } from 'node:fs';
import { Player, browser, cable, server, sleep } from './lib.mjs';

const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }];
const shots = process.env.SHOTS ?? 'shots'; mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (ok, what, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${extra}`}`); if (!ok) failed++; };
const until = async (fn, ms = 6000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await sleep(60); } };

async function pair(b, url, size, port) {
  const tag = `${size.width}x${size.height}`, say = (ok, w, x) => check(ok, `${tag} ${w}`, x), snap = (p, n) => p.page.screenshot({ path: `${shots}/${tag}-${n}.png` });
  const A = await Player.open(b, url, size);
  await snap(A, 'title');
  await A.tapText('Host a shift'); await A.tapText('Open the shift'); await A.page.waitForSelector('.desk');
  const code = new URL(A.page.url()).searchParams.get('join');
  say(/^[A-Z]{4}$/.test(code), 'host gets a room code', code); await snap(A, 'jobs');
  await A.start('A', 'Passenger');
  const line = await cable(port, Number(new URL(url).port)), B = await Player.open(b, `${line.url}/?join=${code}`, size);
  await B.start('B', 'Passenger');
  const ids = [await A.s(() => window.deadshift.st.me), await B.s(() => window.deadshift.st.me)];
  say(ids[0] !== ids[1], 'two phones, two people, one shift');
  // Meet in the concourse, walking with the thumb pad and opening doors by walking into them.
  const spot = [30.5, 25.5], went = await Promise.all([A.walk(spot[0], spot[1]), B.walk(spot[0] + 1, spot[1])]);
  say(went.every(Boolean), 'both walk to the meeting place through doors', JSON.stringify([await A.pos(), await B.pos()]));
  say(await until(() => A.s((id) => window.deadshift.st.things.has(id), ids[1])), 'they can see each other');
  // Trade: take the PDA... out of the bag instead, since everyone starts with something in it.
  await A.page.locator('#b-bag').tap(); await A.page.waitForSelector('.grid .item'); await snap(A, 'bag');
  const item = await A.s(() => document.querySelector('.grid .item').dataset.item);
  await A.drag(await A.mid(`.grid .item[data-item="${item}"]`), await A.mid('.hand[data-hand="0"]'));
  say(await until(() => A.s((i) => window.deadshift.hud.inv.hands[0]?.id === Number(i), item)), 'dragging from bag to hand works');
  await A.page.locator('#sheet header .round').tap(); await sleep(500);
  // An arm is a tile and a half long: step closer if the walk ended short.
  let at = await A.s((id) => window.deadshift.view.place(id), ids[1]); for (let i = 0; i < 4; i++) { const me = await A.pos(); if (Math.hypot(at[0] - me[0], at[1] - me[1]) < 1.35) break; await A.walk(at[0] - 0.7, at[1]); at = await A.s((id) => window.deadshift.view.place(id), ids[1]); }
  await A.tapAt(at[0], at[1]);
  say(await B.page.waitForSelector('#offer', { timeout: 5000 }).then(() => true, () => false), 'the offer shows on the other phone'); await snap(B, 'offer');
  await B.page.locator('#offer .main').tap();
  say(await until(() => B.s((i) => window.deadshift.hud.inv.hands.some((h) => h?.id === Number(i)), item)), 'the item changes hands');
  say(await until(() => A.s(() => !window.deadshift.hud.inv.hands[0])), 'and leaves the first person\'s hand');
  await A.page.locator('#b-chat').tap(); await A.page.locator('#say').fill('nice doing business'); await A.page.locator('#sheet form .round').tap();
  say(await until(() => B.s(() => /nice doing business/.test(document.querySelector('#feed').textContent + document.querySelector('#bubbles').textContent))), 'speech reaches the person beside you'); await snap(A, 'chat'); await snap(B, 'meet');
  await A.page.locator('#sheet header .round').tap();
  // Pull the plug on B for longer than the ten seconds before a stand-in takes over.
  line.cut(); const t0 = Date.now();
  say(await until(() => B.s(() => !document.querySelector('#line').hidden), 9000), 'the lost connection is shown'); await snap(B, 'lost');
  say(await A.s((id) => window.deadshift.st.things.has(id), ids[1]), 'the body stays on the station');
  await sleep(Math.max(0, 17000 - (Date.now() - t0)));
  line.mend();
  say(await until(() => B.s(() => document.querySelector('#line').hidden && window.deadshift.st.things.size > 3), 9000), 'the phone gets back in by itself');
  say((await B.s(() => window.deadshift.st.me)) === ids[1], 'into the same body');
  say(await B.s((i) => window.deadshift.hud.inv.hands.some((h) => h?.id === Number(i)), item), 'still holding the traded item');
  const note = await until(() => B.s(() => /Welcome back[^·]*stand-in/.exec(document.querySelector('#toasts').textContent)?.[0]), 1500);
  say(note, 'with a note about the time away and the stand-in', await B.s(() => document.querySelector('#toasts').textContent)); await snap(B, 'back');
  // The stand-in may have left them against a wall, in a gap or in a chair, so try every way.
  const moved = [], push = async (dx, dy) => { const p0 = await B.pos(); await B.drag([size.width * 0.2, size.height - 130], [size.width * 0.2 + dx, size.height - 130 + dy], 900); const p1 = await B.pos(), d = Math.sign(dx) * (p1[0] - p0[0]) + Math.sign(dy) * (p1[1] - p0[1]); moved.push(d.toFixed(1)); return d > 0.8; };
  say((await push(-50, 0)) || (await push(50, 0)) || (await push(0, -50)) || (await push(0, 50)), 'and can walk again', `${moved} from ${await B.pos()}`);
  // A full reload is the other way phones lose a game.
  await B.page.reload(); say(await B.page.waitForFunction((id) => window.deadshift?.st.me === id, ids[1], { timeout: 15000 }).then(() => true, () => false), 'reloading the page also returns to the same body');
  say(!A.errors.length && !B.errors.filter((e) => !/ERR_|WebSocket|Failed to load/.test(e)).length, 'no script errors', [...A.errors, ...B.errors].join('\n').slice(0, 900));
  await A.c.close(); await B.c.close(); line.stop();
}

async function touch(b, url, size) {
  const tag = `${size.width}x${size.height}`, say = (ok, w, x) => check(ok, `${tag} solo: ${w}`, x), p = await Player.open(b, url, size), snap = (n) => p.page.screenshot({ path: `${shots}/${tag}-${n}.png` });
  await p.tapText('Play alone'); await p.start('S', 'Station Engineer'); await sleep(400);
  say((await p.s(() => window.deadshift.st.things.size)) > 10, 'the shift starts with no server'); await snap('solo');
  const small = await p.s(() => [...document.querySelectorAll('#hud button, .hand')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden').map((e) => [e.id || e.className, e.getBoundingClientRect()]).filter(([, r]) => r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(([n]) => n));
  say(!small.length, 'every control is at least 44 px and on screen', small.join());
  const inReach = () => p.s(() => { const { st, view } = window.deadshift; const l = [...st.things.values()].filter((t) => t.def.item).map((t) => [t.x, t.y, t.id, Math.hypot(t.x - st.x, t.y - st.y)]).sort((a, b) => a[3] - b[3]); return l[0]; });
  const it = await inReach(); say(!!it, 'something to pick up is in view');
  const box = [Math.floor(it[0]) + 0.5, Math.floor(it[1]) + 0.5]; let got = false;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!got && !(await p.s(([x, y]) => window.deadshift.st.blocked(Math.floor(x), Math.floor(y)), [box[0] + dx, box[1] + dy])) && (await p.walk(box[0] + dx, box[1] + dy, 0.3, 15000))) got = true;
  await p.tapAt(it[0], it[1]);
  say(await until(() => p.s(() => !!window.deadshift.hud.inv.hands[0])), 'tap picks up');
  await p.page.locator('#b-throw').tap(); const me = await p.pos(); await p.tapAt(me[0] - 1.5, me[1]);
  say(await until(() => p.s(() => !window.deadshift.hud.inv.hands[0])), 'throw empties the hand');
  await p.page.locator('.hand[data-hand="1"]').tap(); say(await until(() => p.s(() => window.deadshift.hud.inv.active === 1)), 'swap changes hands');
  const c = await p.s(() => window.deadshift.view.toScreen(window.deadshift.st.x + 0.01, window.deadshift.st.y)); await p.hold(c[0], c[1], 700);
  say(await until(() => p.s(() => !document.querySelector('#radial').hidden)), 'holding a finger opens the choices'); await snap('radial');
  const off = await p.s(() => [...document.querySelectorAll('#radial button')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length); say(!off, 'and they all fit on screen');
  await p.page.mouse.click(4, 200); await p.page.locator('#b-pda').tap(); await sleep(250); await snap('map'); await p.page.locator('#sheet header .round').tap();
  await p.page.locator('#b-menu').tap(); await p.tapText('Settings'); await sleep(200); await snap('settings');
  const wide = await p.s(() => document.documentElement.scrollWidth > innerWidth); say(!wide, 'nothing spills sideways');
  say(!p.errors.length, 'no script errors', p.errors.join('\n').slice(0, 900)); await p.c.close();
}

const host = await server(Number(process.env.PORT ?? 8123)), b = await browser(), only = process.argv[2];
try {
  for (const [i, size] of SIZES.entries()) {
    const tag = `${size.width}x${size.height}`; if (only && tag !== only) continue;
    for (const f of [pair, touch]) await f(b, host.url, size, 9301 + i + (Number(new URL(host.url).port) % 100) * 4).catch((e) => check(false, `${tag} ${f.name} crashed`, e.stack.slice(0, 700)));
  }
} finally { await b.close(); host.stop(); }
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
