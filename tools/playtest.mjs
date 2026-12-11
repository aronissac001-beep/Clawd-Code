// Rendered play test (W7 gate row "Rendered play test (40 days)"). Owner J. The real game page, drawn by the real
// render loop, played from the title through a new hold to day 40 (three season changes: days 10, 20 and 30), so a
// hang or a throw that only happens with the renderer on (the day-10 freeze, c43f379) fails the gate.
//   node tools/playtest.mjs [--browser=chromium|webkit] [--days=40] [--chunk=1440] [--seed=N] [--min-days=20] [--tended]
// Playwright with iPhone touch emulation at 390 x 664, `index.html?debug=1`: the title, New hold, Quick start (taps
// data-act 'new' then 'quick'), then nothing more: a plain Quick start (Steadfast, the default), no fields painted,
// no orders, real Math.random (a new world each run; --seed=N seeds it, xorshift32, to repeat one). The STARVE step
// made such a hold fair: it starts with 40 days of provisions (no starter field since v0.6.2), forages wild food when its stores run low and
// stands together when hostiles close in (js/game/people/forage.js, s.colony.aid). A fallen hold stops ticking, so a
// fall before --min-days (default 20, the Steadfast floor for an untended start) fails; a later fall passes with a
// WARN and the days it lived. --tended plays the old light player (Hearthkeeper from the New hold options, three
// 8 x 5 fields by the hold centre). Then window.__ec.step in chunks of 1,440 ticks, each chunk in its own setTimeout after
// an animation frame, so the render loop draws between chunks. Fails when the tick stalls for 15 s (the page is then
// paused with the CDP Debugger and its stack printed; Chromium only), on any page error or console error, or on any
// frame over 2 s (the longest gap between two animation frames, a chunk included). Prints the days reached, the
// living, the starter aid's work and the slowest frame. Exit 0 pass, 1 fail, 2 browser unavailable.
import { serve } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const TENDED = process.argv.includes('--tended');
const SEEDED = process.argv.some((x) => x.startsWith('--seed='));
const DAYS = +arg('days', 40), SEED = +arg('seed', 1), MIN_DAYS = +arg('min-days', 20), CHUNK = +arg('chunk', 1440), TPD = 14400, STALL_MS = 15000, FRAME_MAX = 2000;
const which = browserArg('chromium');
const browser = await launch(which);
if (!browser) { console.log(`playtest [${which}]: UNAVAILABLE - Playwright ${which} is not installed`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const fails = [];
const errs = [];
const warns = [];
let code = 1, fellAt = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: which !== 'firefox', deviceScaleFactor: 2 });
  // --seed=N: a seeded Math.random (xorshift32; the world seed of Quick start comes from it); else the real one
  if (SEEDED) await ctx.addInitScript((sd) => { let x = sd >>> 0 || 1; Math.random = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }, (SEED * 2654435761) >>> 0);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message + ' ' + String(e.stack || '').split('\n').slice(0, 4).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console ' + m.text().slice(0, 300)); });
  await p.goto(srv.url + 'index.html?debug=1');
  await p.waitForSelector('[data-act="new"]', { timeout: 20000 });
  if (!TENDED) await p.tap('[data-act="new"]');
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
  const fields = !TENDED ? null : await p.evaluate(() => {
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
  const info = await p.evaluate(() => { const s = window.__ec.state, a = s.colony.aid; let f = 0; if (a && a.field) for (let i = 0; i < s.L.zone.length; i++) if (s.L.zone[i] === a.field) f++; return { diff: s.colony.difficulty, seed: s.seed, aid: !!a, field: f }; });
  console.log(`playtest [${which}]: new hold via Quick start (${SEEDED ? `Math.random seed ${SEED}` : 'real Math.random'}, hold seed ${info.seed}, ${info.diff}; ${fields ? `tended: ${fields.n} field tiles` : `untended: starter aid ${info.aid ? 'on' : 'OFF'}, starter field ${info.field} tiles`}) at tick ${t0}; stepping to day ${DAYS} in chunks of ${CHUNK} ticks`);
  if (!TENDED && !info.aid) fails.push('the Quick start hold has no starter aid (s.colony.aid)');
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
    if (fell) {
      const why = `the hold fell (${fell.fell}, ${fell.day} days lived; ${fell.alive} alive; dead: ${fell.dead.join(', ') || 'none'})`;
      if (TENDED || fell.day < MIN_DAYS) fails.push(why + (TENDED ? '' : ` before the ${MIN_DAYS}-day floor`)); else { warns.push(why + `, after the ${MIN_DAYS}-day floor`); fellAt = fell.day; }
      console.log('  last chronicle:', fell.last.join(', ')); break;
    }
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
    const st = await Promise.race([p.evaluate(() => { const s = window.__ec.state, a = s.colony.aid || {}; return { alive: s.col.filter((c) => !(c.hp && c.hp.dead)).length, of: s.col.length, foraged: a.foraged | 0, starve: s.col.filter((c) => c.hp && c.hp.dead && /hunger|starv/.test(String(c.hp.cause || ''))).length }; }), new Promise((r) => setTimeout(() => r(null), 4000))]);
    console.log(`days reached: ${days.toFixed(2)} (tick ${fin.tick}); ${st ? `${st.alive} of ${st.of} alive, ${st.starve} starved, ${st.foraged} plants marked by foraging; ` : ''}frames drawn ${fin.frames}; slowest frame ${fin.maxGap.toFixed(0)} ms; slowest chunk ${fin.maxChunk.toFixed(0)} ms`);
    // v0.6.2: an untended hold has no starter field (no grow zone at founding), so hunger after the floor is a WARN
    if (st && st.starve) { if (TENDED || days < MIN_DAYS) fails.push(`${st.starve} colonist(s) starved`); else warns.push(`${st.starve} colonist(s) starved after the ${MIN_DAYS}-day floor (no starter field since v0.6.2)`); }
    if (fin.maxGap > FRAME_MAX) fails.push(`a frame took ${fin.maxGap.toFixed(0)} ms (> ${FRAME_MAX} ms)`);
    if (fin.tick < goal && !fails.length && !fellAt) fails.push(`stopped at day ${days.toFixed(2)}`);
  }
  if (errs.length) console.log('errors:\n  ' + errs.slice(0, 10).join('\n  '));
  code = fails.length ? 1 : 0;
} catch (e) {
  fails.push('playtest: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '));
} finally {
  await browser.close().catch(() => {}); await srv.close();
}
if (warns.length) console.log('WARN: ' + warns.join('; '));
console.log(`playtest [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${fails.length ? 'FAIL - ' + fails.join('; ') : fellAt ? `PASS (fell on day ${fellAt}, past the ${MIN_DAYS}-day floor)` : `PASS (day ${DAYS})`}`);
process.exit(fails.length ? 1 : code);
