// Every real sheet in the game, on a phone both ways up and on a desktop: nothing off the edge, cut short or too small to press.
// node tests/panels.ts /tmp/panels.json && node tests/e2e/panels.mjs /tmp/panels.json [folder for screenshots]
import { readFileSync } from 'node:fs';
import { Player, browser, server, sleep } from './lib.mjs';
const all = JSON.parse(readFileSync(process.argv[2], 'utf8')), out = process.argv[3], host = await server(Number(process.env.PORT ?? 8179)), b = await browser(); let bad = 0;
await Promise.all([[390, 844], [844, 390], [1440, 900]].map(async ([width, height]) => {
  const pc = width > 1000; let p;
  if (pc) { const c = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' }); p = new Player(); p.c = c; p.page = await c.newPage(); p.errors = []; p.size = { width, height }; p.page.on('pageerror', (e) => p.errors.push(e.stack)); await p.page.goto(host.url); await p.page.waitForSelector('#load', { state: 'detached' }); await p.page.getByText('Play alone', { exact: true }).first().click(); await p.page.waitForSelector('.desk'); await p.page.getByText('Start the shift', { exact: true }).first().click(); await p.page.waitForFunction(() => window.deadshift.hud && window.deadshift.st.things.size > 3); }
  else { p = await Player.open(b, host.url, { width, height }); await p.tapText('Play alone'); await p.start('B', 'Passenger'); }
  await sleep(2500);
  for (const [k, u] of Object.entries(all)) {
    const r = await p.s((u) => { const { hud } = window.deadshift; try { hud.open2('panel', { ...u, id: 999999 }); document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }); } catch (e) { return [`breaks: ${e.message}`]; } const s = document.querySelector('#sheet'), body = s?.querySelector('.body') ?? s, q = s.getBoundingClientRect(), box = body.getBoundingClientRect(), faults = [];
      if (!q.width) return ['does not open']; if (/undefined|NaN|\[object/.test(s.textContent)) faults.push(`says ${/.{0,20}(undefined|NaN|\[object).{0,20}/.exec(s.textContent)[0]}`); if (body.scrollWidth - body.clientWidth > 1) faults.push(`${body.scrollWidth - body.clientWidth} too wide`); if (q.right > innerWidth + 1 || q.left < -1 || q.bottom > innerHeight + 1 || q.top < -1) faults.push('off the screen');
      for (const e of s.querySelectorAll('button,input,select')) { const z = e.getBoundingClientRect(); if (!z.width) continue; if (z.width < 28 || z.height < 28) faults.push(`small: ${e.textContent || e.className || e.type} ${Math.round(z.width)}x${Math.round(z.height)}`); if (z.right > box.right + 2 && z.left > box.left) faults.push(`cut off: ${e.textContent}`); }
      for (const e of s.querySelectorAll('button,span,b,h2,li,p')) if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 8 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).overflowX !== 'auto') faults.push(`text too long: ${e.textContent.slice(0, 40)}`); return [...new Set(faults)].slice(0, 4); }, u);
    await sleep(60); if (out) await p.page.screenshot({ path: `${out}/${width}-${k}.png` }); if (r.length) { bad++; console.log(`FAIL ${width}x${height} ${k}: ${r.join('; ')}`); }
  }
  if (p.errors.length) { bad++; console.log('FAIL', width, p.errors.slice(0, 3)); }
}));
await b.close(); host.stop(); console.log(bad ? `${bad} failed` : `all ${Object.keys(all).length} good`); process.exit(bad ? 1 : 0);
