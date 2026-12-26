// A whole shift on a phone-sized screen, played alone on the device: visit the crew at work, talk to them, and see that the
// station keeps time and stays lit. node tests/e2e/shift.mjs [minutes]
import { mkdirSync } from 'node:fs';
import { Player, browser, server, sleep } from './lib.mjs';
const minutes = Number(process.argv[2] ?? 30), shots = process.env.SHOTS ?? 'shots'; mkdirSync(shots, { recursive: true });
const host = await server(Number(process.env.PORT ?? 8171)), b = await browser(), p = await Player.open(b, host.url, { width: 390, height: 844 }, Number(process.env.SCALE ?? 1));
let failed = 0; const check = (ok, what, x = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${x}`); if (!ok) failed++; };
await p.tapText('Play alone'); await p.start('S', 'Passenger'); const t0 = Date.now();
await p.s(() => { window.lines = []; const seen = new WeakSet(); setInterval(() => { for (const e of document.querySelectorAll('#bubbles *, #feed > *')) if (!seen.has(e)) { seen.add(e); lines.push(e.textContent); } }, 200); });
const clock = () => p.s(() => document.querySelector('#clock').textContent), secs = (c) => { const m = /(\d+):(\d+)(?::(\d+))?/.exec(c); return m ? (m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]) : NaN; }, c0 = secs(await clock());
const beside = () => p.s(() => { const { st } = window.deadshift; return [...st.things.values()].filter((t) => t.id !== st.me && t.human && Math.hypot(t.x - st.x, t.y - st.y) < 4).map((t) => t.extra?.n)[0] ?? ''; });
const ROUNDS = [['hall', 30.5, 25.5], ['bar', 34.5, 30.5], ['medlobby', 60.5, 26.5], ['concourse', 60.5, 46.5], ['bar2', 33.5, 32.5]]; let n = 0, asked = 0, answered = 0, low = 99;
while (Date.now() - t0 < minutes * 60000) {
  const [name, x, y] = ROUNDS[n++ % ROUNDS.length], ok = await p.walk(x, y, 1.2, 45000); await sleep(1500); await p.page.screenshot({ path: `${shots}/shift-${String(n).padStart(2, '0')}-${name}.png` });
  low = Math.min(low, await p.s(() => window.deadshift.stats.fps)); console.log(await clock(), name, ok ? '' : '(could not get there)', JSON.stringify(await p.s(() => lines.splice(0).slice(-6))));
  if (await p.page.locator('#sheet').isVisible().catch(() => false)) await p.page.locator('#sheet header .round').tap().catch(() => {});
  const who = await beside(); if (who) { asked++; await p.page.locator('#b-chat').tap(); await p.page.locator('#say').fill(`hey ${who.split(' ')[0]}, how are you?`); await p.page.locator('#sheet form .round').tap(); await p.page.locator('#sheet header .round').tap().catch(() => {}); await sleep(6000); const back = await p.s(() => lines.splice(0)); if (back.length > 1) answered++; console.log('  asked', who, JSON.stringify(back)); }
  await sleep(Math.min(20000, Math.max(0, minutes * 60000 - (Date.now() - t0))));
}
const ran = secs(await clock()) - c0, wall = (Date.now() - t0) / 1000;
check(Math.abs(ran) > wall * 0.97, 'the station keeps real time', `${ran} of ${Math.round(wall)} s`); check(low > 5, 'it keeps drawing', `lowest ${Math.round(low)} frames a second`); if (asked) check(answered > 0, 'the crew answer', `${answered} of ${asked}`); check(!p.errors.length, 'no script errors', p.errors.join('\n').slice(0, 600));
await b.close(); host.stop(); process.exit(failed ? 1 : 0);
