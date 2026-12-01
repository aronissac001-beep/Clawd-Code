// Rendered play test (W7 gate row "Rendered play test (40 days)"). Owner J. The real game page, drawn by the real
// render loop, played from the title through a new hold to day 40 (three season changes: days 10, 20 and 30), so a
// hang or a throw that only happens with the renderer on (the day-10 freeze, c43f379) fails the gate.
//   node tools/playtest.mjs [--browser=chromium|webkit] [--days=40] [--chunk=1440] [--seed=1] [--untended]
// Playwright with iPhone touch emulation at 390 x 664, `index.html?debug=1`: the title, New hold, Quick start (taps
// data-act 'new' then 'quick'). Left alone a Quick start hold falls before day 40 (its stores run out near day 8 and
// its three colonists starve by day 11-18; with fields, raids bleed them by day 23), and a fallen hold stops ticking,
// so the test plays like a light player: Hearthkeeper in the New hold options first ('new-options', 'opt-hearthkeeper',
// 'opt-found' leads to the same Quick start), and three 8 x 5 fields by the Hearth (the zone command the Zones card
// sends). Math.random is seeded (--seed=N, default 1) so the world and the hold are the same each run. Then
// window.__ec.step in chunks of 1,440 ticks, each chunk in its own setTimeout after
// an animation frame, so the render loop draws between chunks. Fails when the tick stalls for 15 s (the page is then
// paused with the CDP Debugger and its stack printed; Chromium only), on any page error or console error, or on any
// frame over 2 s (the longest gap between two animation frames, a chunk included). Prints the days reached and the
// slowest frame. Exit 0 pass, 1 fail, 2 browser unavailable.
import { serve } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const UNTENDED = process.argv.includes('--untended');
const DAYS = +arg('days', 40), SEED = +arg('seed', 1), CHUNK = +arg('chunk', 1440), TPD = 14400, STALL_MS = 15000, FRAME_MAX = 2000;
const which = browserArg('chromium');
const browser = await launch(which);
if (!browser) { console.log(`playtest [${which}]: UNAVAILABLE - Playwright ${which} is not installed`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const fails = [];
const errs = [];
let code = 1;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: which !== 'firefox', deviceScaleFactor: 2 });
  // a seeded Math.random (xorshift32): the world seed of Quick start comes from it
  await ctx.addInitScript((sd) => { let x = sd >>> 0 || 1; Math.random = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }, (SEED * 2654435761) >>> 0);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message + ' ' + String(e.stack || '').split('\n').slice(0, 4).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 300)); });
  await p.goto(srv.url + 'index.html?debug=1');
  await p.waitForSelector('[data-act="new"]', { timeout: 20000 });
  if (UNTENDED) await p.tap('[data-act="new"]');
  else {
    await p.tap('[data-act="new-options"]');
    await p.waitForSelector('[data-act="opt-hearthkeeper"]', { state: 'visible', timeout: 20000 });
    await p.tap('[data-act="opt-hearthkeeper"]');
    await p.waitForSelector('[data-act="opt-hearthkeeper"][aria-checked="true"]', { timeout: 10000 });
    await p.tap('[data-act="opt-found"]');
  }
  await p.waitForSelector('[data-act="quick"]', { state: 'visible', timeout: 20000 });
  await p.tap('[data-act="quick"]');
  await p.waitForFunction(() => !!(window.__ec && window.__ec.state), null, { timeout: 60000 });
  const t0 = await p.evaluate(() => window.__ec.state.tick);
  const fields = UNTENDED ? null : await p.evaluate(() => {
    const s = window.__ec.state, h = s.bld.find((b) => b && b.def === 'hearth');
    if (!h) return { n: 0, diff: s.colony.difficulty };
    let n = 0;
    for (const [ox, oy] of [[3, -6], [-12, -6], [3, 4], [-12, 4], [-5, 8], [-5, -12], [10, -2], [-18, -2]]) {
      if (n >= 120) break;
      const r = window.__ec.send({ t: 'zone', op: 'new', type: 'grow', rect: { x0: h.x + ox, y0: h.y + oy, x1: h.x + ox + 7, y1: h.y + oy + 4, z: h.z } });
      if (r.ok) n += r.n;
    }
    return { n, diff: s.colony.difficulty };
  });
  console.log(`playtest [${which}]: new hold via Quick start (seed ${SEED}${fields ? `, ${fields.diff}, ${fields.n} field tiles` : ', untended'}) at tick ${t0}; stepping to day ${DAYS} in chunks of ${CHUNK} ticks`);
  let cdp = null, paused = null;
  if (which === 'chromium') { cdp = await ctx.newCDPSession(p); await cdp.send('Debugger.enable'); cdp.on('Debugger.paused', (ev) => { paused = ev; }); }
  const goal = DAYS * TPD;
  await p.evaluate(({ goal, chunk }) => {
    const P = window.__pt = { tick: window.__ec.state.tick, err: null, done: false, maxGap: 0, maxChunk: 0, frames: 0, last: 0 };
    const raf = (t) => { if (P.last) { const g = t - P.last; if (g > P.maxGap) P.maxGap = g; } P.last = t; P.frames++; if (!P.done) requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    const go = () => {
      try {
        const a = performance.now();
        window.__ec.step(chunk);
        const d = performance.now() - a; if (d > P.maxChunk) P.maxChunk = d;
        P.tick = window.__ec.state.tick;
        if (P.tick >= goal) { P.done = true; return; }
        requestAnimationFrame(() => setTimeout(go, 0));
      } catch (e) { P.err = String((e && e.stack) || e).slice(0, 1500); }
    };
    setTimeout(go, 0);
  }, { goal, chunk: CHUNK });
  let last = -1, lastAt = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    const pr = await Promise.race([p.evaluate(() => ({ ...window.__pt })), new Promise((r) => setTimeout(() => r(null), 4000))]);
    if (pr && pr.err) { fails.push('step threw: ' + pr.err); break; }
    if (errs.length) { fails.push(`${errs.length} page/console errors`); break; }
    if (pr && pr.tick !== last) { last = pr.tick; lastAt = Date.now(); if (((pr.tick / TPD) | 0) % 5 === 0) process.stdout.write(`  day ${(pr.tick / TPD).toFixed(2)}\n`); }
    if (pr && pr.done) break;
    const fell = await Promise.race([p.evaluate(() => { const a = window.__ec.app; if (!a.ruin) return null; const r = window.__ec.ruinSummary(); return r && { day: r.daysLived, fell: r.fellText, dead: r.dead.map((d) => d.cause), alive: window.__ec.state.col.filter((c) => !(c.hp && c.hp.dead)).length, last: r.lastPage.map((e) => e[2]).slice(-12) }; }), new Promise((r) => setTimeout(() => r(null), 4000))]);
    if (fell) { fails.push(`the hold fell (${fell.fell}, ${fell.day} days lived; ${fell.alive} alive; dead: ${fell.dead.join(', ') || 'none'})`); console.log('  last chronicle:', fell.last.join(', ')); break; }
    if (Date.now() - lastAt >= STALL_MS) {
      fails.push(`progress stalled 15 s at tick ${last} (day ${(last / TPD).toFixed(3)})`);
      const diag = await Promise.race([p.evaluate(() => ({ stats: window.__ec.stats && window.__ec.stats(), acts: [...document.querySelectorAll('[data-act]')].filter((e) => e.offsetParent).map((e) => e.dataset.act).slice(0, 20) })).catch((e) => String(e)), new Promise((r) => setTimeout(() => r('(no answer)'), 4000))]);
      console.log('  page:', JSON.stringify(diag));
      await p.screenshot({ path: 'tools/out/playtest-stall.png' }).catch(() => {});
      if (cdp) {
        await cdp.send('Debugger.pause').catch(() => {});
        await new Promise((r) => setTimeout(r, 2000));
        if (paused) for (const f of paused.callFrames.slice(0, 20)) console.log('  at', f.functionName || '(anon)', f.url.replace(/^https?:\/\/[^/]+\//, '') || '(page)', `${f.location.lineNumber + 1}:${f.location.columnNumber}`);
        else console.log('  (the debugger did not pause)');
      }
      break;
    }
  }
  const fin = await Promise.race([p.evaluate(() => window.__pt), new Promise((r) => setTimeout(() => r(null), 4000))]);
  if (fin) {
    const days = fin.tick / TPD;
    console.log(`days reached: ${days.toFixed(2)} (tick ${fin.tick}); frames drawn ${fin.frames}; slowest frame ${fin.maxGap.toFixed(0)} ms; slowest chunk ${fin.maxChunk.toFixed(0)} ms`);
    if (fin.maxGap > FRAME_MAX) fails.push(`a frame took ${fin.maxGap.toFixed(0)} ms (> ${FRAME_MAX} ms)`);
    if (fin.tick < goal && !fails.length) fails.push(`stopped at day ${days.toFixed(2)}`);
  }
  if (errs.length) console.log('errors:\n  ' + errs.slice(0, 10).join('\n  '));
  code = fails.length ? 1 : 0;
} catch (e) {
  fails.push('playtest: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '));
} finally {
  await browser.close().catch(() => {}); await srv.close();
}
console.log(`playtest [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${fails.length ? 'FAIL - ' + fails.join('; ') : `PASS (day ${DAYS})`}`);
process.exit(fails.length ? 1 : code);
