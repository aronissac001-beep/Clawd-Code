// The bar along the bottom, by touch: pockets, belt, bag, stow, drop, dragging. node tests/e2e/bar.mjs
import { Player, browser, server, sleep } from './lib.mjs';
const until = async (f, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(80); } return false; };
const host = await server(Number(process.env.PORT ?? 8141)), b = await browser(); let bad = 0;
await Promise.all([[844, 390], [640, 360], [390, 844], [360, 640]].map(async ([width, height]) => {
  const p = await Player.open(b, host.url, { width, height }), say = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${width}x${height} ${what}`); };
  const inv = () => p.s(() => window.deadshift.hud.inv), mid = (s) => p.s((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s), tap = async (s) => p.page.touchscreen.tap(...(await mid(s))), sheet = () => p.s(() => document.body.dataset.sheet ?? '');
  await p.tapText('Play alone'); await p.start('S', 'Security Officer'); await sleep(1500);
  const gun = (await inv()).slots.pocket1; say(!!gun, 'starts with a full pocket');
  await tap('#pockets .cell:first-child'); say(await until(async () => (await inv()).hands[0]?.id === gun.id), 'a tap takes it out of the pocket');
  say(await p.s(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), a = [...document.querySelectorAll('#bar .cell,#b-bag,#acts button,#b-fight,#top button')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect()); void r; return a.every((q, i) => q.left >= 0 && q.right <= innerWidth && q.top >= 0 && q.bottom <= innerHeight && q.width >= 43.5 && q.height >= 43.5 && a.every((o, j) => i === j || q.right <= o.left + 1 || o.right <= q.left + 1 || q.bottom <= o.top + 1 || o.bottom <= q.top + 1)); }), 'every control is on screen, big enough and clear of the others');
  await tap('#pockets .cell:last-child'); say(await until(async () => (await inv()).slots.pocket2?.id === gun.id), 'a tap puts it in the other pocket');
  await tap('#pockets .cell:last-child'); await until(async () => (await inv()).hands[0]?.id === gun.id);
  await tap('#b-stow'); say(await until(async () => { const i = await inv(); return !i.hands[0] && !Object.values(i.slots).some((x) => x?.id === gun.id); }), 'stow puts it in the bag');
  await tap('#b-bag'); say(await until(async () => (await sheet()) === 'bag'), 'the bag opens'); await sleep(400);
  await tap(`#sheet [data-item="${gun.id}"]`); await sleep(150); await tap('.hand[data-hand="0"]'); say(await until(async () => (await inv()).hands[0]?.id === gun.id), 'picked in the bag, put in the hand');
  await tap('#b-bag'); say(await until(async () => (await sheet()) === ''), 'the bag button shuts it'); await sleep(300);
  const from = await mid('.hand[data-hand="0"]'), to = await mid('#b-bag'); await p.page.mouse.move(...from); await p.page.mouse.down(); await p.page.mouse.move((from[0] + to[0]) / 2, from[1] - 10, { steps: 4 }); await p.page.mouse.move(...to, { steps: 4 }); await p.page.mouse.up();
  say(await until(async () => !(await inv()).hands[0]), 'dragged onto the bag it goes in'); await sleep(300); say((await sheet()) === '', 'and the bag stays shut');
  await tap('#belt .cell'); say(await until(async () => (await sheet()) === 'bag'), 'a tap on the belt opens it'); await p.s(() => window.deadshift.hud.close()); await sleep(200);
  await tap('.hand[data-hand="1"]'); say(await until(async () => (await inv()).active === 1), 'a tap on the other hand switches');
  say(!p.errors.length, `no errors ${p.errors}`); await p.c.close();
}));
await b.close(); host.stop(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
