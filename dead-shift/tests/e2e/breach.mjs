// Milestone 2's check, played with real touches on three phone shapes: break a hull window,
// feel the room empty, get hurt, dress for vacuum, put the window back and refill the room.
import { mkdirSync } from 'node:fs';
import { Player, browser, server, sleep } from './lib.mjs';

const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }];
const shots = process.env.SHOTS ?? 'shots'; mkdirSync(shots, { recursive: true });
let failed = 0;
const until = async (fn, ms = 6000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await sleep(80); } };

async function breach(b, url, size, live) {
  const tag = `${size.width}x${size.height}`, t0 = Date.now(), room = (await (await fetch(url + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).code, p = await Player.open(b, `${url}/?join=${room}`, size, Number(process.env.SCALE ?? 1)); live.p = p; const snap = live.snap = (n) => p.page.screenshot({ path: `${shots}/${tag}-m2-${n}.png` });
  const say = (ok, what, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${tag} ${what}${ok ? '' : ` ${x}`} (${Math.round((Date.now() - t0) / 1000)} s)`); if (!ok) throw new Error(what); return ok; };
  p.page.setDefaultTimeout(5000); 
  const things = (re) => p.s((src) => { const { st } = window.deadshift, r = new RegExp(src); return [...st.things.values()].filter((t) => r.test(t.p)).map((t) => ({ id: t.id, p: t.p, x: t.x, y: t.y, d: Math.hypot(t.x - st.x, t.y - st.y) })).sort((a, b) => a.d - b.d); }, re.source);
  const inv = () => p.s(() => window.deadshift.hud.inv), me = () => p.s(() => window.deadshift.st.me2), shut = () => p.page.locator('#sheet header .round').tap();
  const holding = async (re) => (await inv()).hands.some((h) => h && re.test(h.p)), wall = (k) => p.s((k) => { const { MAP, fabric } = window.deadshift; return MAP.walls[fabric.wall[k] - 1] ?? ''; }, k);
  const hand = async (i) => { if ((await inv()).active !== i) { await p.page.locator(`.hand[data-hand="${i}"]`).tap(); await until(async () => (await inv()).active === i); } };
  /** Picks a thing off the floor or a table into the given hand. */
  const take = async (re, i) => { await hand(i); const [t] = await until(async () => { const l = await things(re); return l.length && l; }) || []; if (!t) return false; if (t.d > 1.3 && !(await beside(t))) return false; await p.tapAt(t.x, t.y); if (await until(() => holding(re), 900)) return true;
    if ((await inv()).hands[i]) { await p.page.locator('#b-drop').tap(); await sleep(250); await p.tapAt(t.x, t.y); if (await until(() => holding(re), 900)) return true; }
    // Something else lies on top: put it down, and choose from the list a long press gives.
    if ((await inv()).hands[i]) { await p.page.locator('#b-drop').tap(); await sleep(250); } await p.still(); const name = await p.s((id) => window.deadshift.st.things.get(id)?.def.name, t.id), at = await p.s(([x, y]) => window.deadshift.view.toScreen(x, y), [t.x, t.y]);
    await p.hold(...at); await sleep(300); const row = p.page.locator('#radial .pick button', { hasText: name }).first(); if (await row.count()) { await row.tap(); await sleep(150); } await p.page.locator('#radial button', { hasText: /^(Take|Pick up)$/ }).first().tap().catch(() => {}); return until(() => holding(re), 1500); };
  const beside = async (t, near = 0.45) => { for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = Math.floor(t.x) + dx + 0.5, y = Math.floor(t.y) + dy + 0.5; if (!(await p.s(([x, y]) => window.deadshift.st.blocked(Math.floor(x), Math.floor(y)), [x, y])) && (await p.walk(x, y, near, 45000))) return true; } return false; };
  const slot = async (from, to) => { await p.drag(await p.mid(from), await p.mid(to)); await sleep(250); };

  await p.start('S', 'Station Engineer'); await sleep(300);
  // Dress from the suit cabinet: suit and helmet, air tank, mask.
  const [cab] = await things(/^SuitStorageEngi/); say(cab && (await beside(cab)), 'walk to the suit cabinet'); await p.tapAt(cab.x, cab.y);
  say(await until(async () => (await things(/^ClothingOuterHardsuit/)).length), 'it opens with an engineer\'s ID');
  for (const slotName of ['outer', 'head']) if ((await inv()).slots[slotName]) { // not everyone starts with a hat or vest
    await p.page.locator('#b-bag').tap(); await sleep(300); await slot(`[data-drop="slot:${slotName}"] .item`, '.hand[data-hand="0"]'); await shut(); await p.page.locator('#b-drop').tap(); await sleep(250);
  }
  for (const [re, to] of [[/^ClothingOuterHardsuit/, 'outer'], [/^OxygenTank/, 'suitstorage'], [/^ClothingMaskBreath/, 'mask']]) {
    say(await take(re, 0), `pick up ${re.source}`);
    await p.page.locator('#b-bag').tap(); await sleep(300); await p.page.locator('.hand[data-hand="0"]').tap(); await p.tapText('Wear'); await sleep(250); void to; await shut();
  }
  const on = (await inv()).slots; say(/Hardsuit/.test(on.outer?.p) && /Hardsuit/.test(on.head?.p) && on.mask && on.suitstorage, 'suit, helmet, mask and tank go on', JSON.stringify(Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v.p])))); await snap('1suited');
  // Glass in the left hand, crowbar from the belt in the right.
  say(await take(/^SheetRGlass/, 1), 'pick up reinforced glass'); await hand(0);
  await p.page.locator('#b-bag').tap(); await sleep(300); const belt = await p.mid('[data-drop="slot:belt"]'); await p.page.touchscreen.tap(...belt); await sleep(150); await p.tapText('Open'); await until(() => p.s(() => /belt/i.test(document.querySelector('#sheet h2').textContent)));
  const bar = await p.s(() => window.deadshift.hud.ui.items.find((i) => /Crowbar/.test(i.p))?.id); await slot(`.grid .item[data-item="${bar}"]`, '.hand[data-hand="0"]'); await shut(); say(await holding(/Crowbar/), 'crowbar from the belt');
  // Lower the helmet: this has to hurt.
  await p.page.locator('#b-bag').tap(); await sleep(300); await p.page.touchscreen.tap(...(await p.mid('[data-drop="slot:outer"]'))); await sleep(200); await p.tapText('Lower helmet'); await sleep(200); await shut();
  say(await until(async () => !(await inv()).slots.head), 'helmet down');
  const X = 45, Y = 57, W = await p.s(() => window.deadshift.MAP.w), k = Y * W + X; say(await p.walk(X + 0.5, Y - 0.5, 0.25, 60000), 'walk to the evacuation lounge window', JSON.stringify(await p.pos()));
  await p.still(); const off = await p.s(() => { const { st, view } = window.deadshift, at = view.place(st.me); return Math.hypot(at[0] - st.x, at[1] - st.y); }); say(off < 0.05, 'you are drawn where you stand', off);
  await p.page.locator('#b-fight').tap(); say(await until(async () => (await me()).combat === 1), 'combat mode on'); let n = 0;
  while (/Window/.test(await wall(k)) && n < 45) { await p.tapAt(X + 0.5, Y + 0.4); n++; if (n === 9) await snap('2cracks'); await sleep(1000); }
  say((await wall(k)) === 'Grille', `the window breaks, after ${n} blows`, await wall(k)); await p.page.locator('#b-fight').tap();
  say(await until(async () => (await me()).al.some((a) => /lowpressure/.test(a)), 60000), 'the room empties: the pressure warning shows');
  say(await until(async () => (await me()).hp >= 1, 30000), 'and it hurts'); await snap('3vented');
  await p.page.locator('#b-bag').tap(); await sleep(300); await p.page.touchscreen.tap(...(await p.mid('[data-drop="slot:outer"]'))); await sleep(200); await p.tapText('Raise helmet'); await sleep(200); await shut(); say(await until(async () => !!(await inv()).slots.head), 'helmet back up');
  await p.tapText('Use tank'); say(await until(async () => (await me()).air === 2), 'breathing from the tank');
  await hand(1); await p.tapAt(X + 0.5, Y + 0.4); say(await until(async () => (await me()).doing), 'glass on the empty frame starts the repair', JSON.stringify(await me())); await snap('4repair');
  say(await until(async () => (await wall(k)) === 'ReinforcedWindow', 9000), 'the window is back', await wall(k));
  // The room's air alarm refills it.
  const [al] = await things(/^AirAlarm/); say(al && (await p.walk(al.x, al.y + 1, 0.5, 30000)), 'walk to the air alarm', JSON.stringify(al)); await hand(0); await p.page.locator('#b-drop').tap(); await sleep(200); await p.tapAt(al.x, al.y);
  say(await p.page.getByText('Refill', { exact: true }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'its screen opens'); await snap('5alarm'); await p.tapText('Refill');
  const kpa = () => p.s(() => window.deadshift.hud.ui?.kpa ?? -1), low = await kpa(); await until(async () => (await kpa()) > low + 15, 25000); const now = await kpa(); say(now > low + 15, `the pressure climbs again (${low} to ${now} kPa)`); await snap('6refill');
  say(!p.errors.length, 'no script errors', p.errors.join('\n').slice(0, 900)); await p.c.close();
}
process.env.EMPTY_STATION = '1'; // no crew: a good engineer would mend the hole first
const own = !process.env.URL, host = own ? await server(Number(process.env.PORT ?? 8223)) : { url: process.env.URL, stop() {} }, b = await browser(), only = process.argv[2];
try { await Promise.all(SIZES.filter((s) => !only || `${s.width}x${s.height}` === only).map((s) => { const live = {}; return breach(b, host.url, s, live).catch(async (e) => { failed++; if (live.p) console.log(await live.p.s(() => { const { st, hud } = window.deadshift; return JSON.stringify({ said: [...document.querySelectorAll('#hud *')].filter((q) => !q.children.length && q.textContent.length > 12).map((q) => q.textContent).slice(-14), floor: [...st.things.values()].filter((t) => /Crowbar|RGlass|Puddle/.test(t.p)).map((t) => [t.p, t.x.toFixed(1), t.y.toFixed(1)]), at: [st.x, st.y], hands: hud.inv.hands.map((h) => h?.p), me: st.me2, near: [...st.things.values()].filter((t) => Math.hypot(t.x - st.x, t.y - st.y) < 1.6).map((t) => [t.p, t.x.toFixed(2), t.y.toFixed(2), t.state]) }); }).catch(() => '')); await live.snap?.('stopped').catch(() => {}); console.log(`FAIL ${s.width}x${s.height} stopped: ${e.stack.slice(0, 600)}`); }); })); } finally { await b.close(); host.stop(); }
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
