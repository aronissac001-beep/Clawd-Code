// v0.8 WRK check (docs/FEATURES-v08.md F10): the sim in a module worker against the main thread, in a real browser.
//   node tools/worker-check.mjs [--browser=webkit|chromium] [--port=N] [--ticks=20000] [--pop=200] [--json] [--shots]
// 1. Determinism: a hold founded from the title (App.foundNew) plays in the worker (?debug=1&worker=1) at 3x on the
//    worker's own clock while commands are sent, then is stepped to start + 1,000, 5,000 and `ticks`; the worker's
//    command log is replayed on the main thread (a second page, ?debug=1, the same founding) and must reach the same
//    stateHash at each of those ticks. The debug mirror checks (a hold rebuilt from a worker blob every 1,000 ticks
//    equals the mirror) must all pass.
// 2. Save and reload: saveNow writes the worker's blob (IndexedDB from the main thread); Continue boots a new worker on
//    it at the same hash.
// 3. Fallback: the worker is killed; the newest blob loads on the main thread, the shell re-enters and shows
//    "Running on the main thread", and the hold plays on.
// 4. Performance at `pop` people (tools/lib/populate.mjs's way: generated colonists by the hold centre), 3x for 10 s:
//    main-thread frame p95 <= 8 ms, mirror apply p95 <= 2 ms, posted bytes <= 300 KB/s.
// Exit 0 pass, 1 fail, 2 browser unavailable. WebKit is the gate browser; --browser=chromium is the stand-in.
import { serve } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const which = browserArg('webkit');
const TICKS = +arg('ticks', 20000), POP = +arg('pop', 200), SEED = arg('seed', 'WRK-CHECK-1');
const LIM = { frameP95: 8, applyP95: 2, bytesPerS: 300 * 1024 };
const OUT = join(ROOT, 'tools/out/v08');
const shots = process.argv.includes('--shots');
if (shots) mkdirSync(OUT, { recursive: true });

const browser = await launch(which);
if (!browser) {
  console.log(`worker-check [${which}]: UNAVAILABLE - the Playwright ${which} build is not installed; run with --browser=chromium as a stand-in`);
  process.exit(UNAVAILABLE);
}
const srv = await serve(+arg('port', 0));
const checks = [];
const add = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail }); if (!process.argv.includes('--json')) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  (' + detail + ')' : ''}`); };
const errors = [];
async function newPage(url, vp = { width: 390, height: 664 }) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${url}: ${e.message.slice(0, 300)}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${url}: ${m.text().slice(0, 300)}`); });
  await page.goto(srv.url + url);
  await page.waitForFunction(() => window.__ec && window.__ecUI, null, { timeout: 20000 });
  return { ctx, page };
}

try {
  // ---- 1. the worker run ----------------------------------------------------------------------------------------
  const { ctx: c1, page } = await newPage('?debug=1&worker=1');
  const t0 = Date.now();
  const start = await page.evaluate(async (seed) => {
    const App = await import('/js/ui/app.js');
    const s = await App.foundNew(seed);
    await App.enter(s);
    return { tick: s.tick, id: s.id, mode: window.__ec.mode, centre: s.colony.centre || null };
  }, SEED);
  add('boots in the worker (?debug=1&worker=1)', start.mode === 'worker', `mode ${start.mode}, tick ${start.tick}`);
  const T = [start.tick + 1000, start.tick + 5000, start.tick + TICKS];
  // 3x on the worker's clock, with commands sent while it runs (the hold centre's neighbourhood)
  const played = await page.evaluate(async (c) => {
    const sh = window.__ecUI.shell, ec = window.__ec, z = c ? c.z : 0, x = c ? c.x : 64, y = c ? c.y : 64;
    sh.setSpeed(3);
    const cmds = [
      { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x - 9, y0: y - 2, x1: x - 4, y1: y + 2, z }, preset: 'all' },
      { t: 'designate', kind: 'chop', rect: { x0: x - 12, y0: y - 12, x1: x + 12, y1: y + 12, z }, add: true },
      { t: 'designate', kind: 'mine', rect: { x0: x + 12, y0: y, x1: x + 17, y1: y + 1, z }, add: true },
      { t: 'place', def: 'campfire', x: x + 4, y: y + 1, rot: 0, z },
      { t: 'zone', op: 'new', type: 'grow', rect: { x0: x - 2, y0: y + 13, x1: x + 4, y1: y + 17, z } },
    ];
    const res = [];
    for (const cmd of cmds) { res.push(ec.send(cmd).ok); await new Promise((r) => setTimeout(r, 700)); }
    await new Promise((r) => setTimeout(r, 4000));
    sh.setSpeed(0);
    await new Promise((r) => setTimeout(r, 300));
    return { sent: res, tick: (await ec.stats()).tick };
  }, start.centre);
  add('plays at 3x on its own clock with commands', played.tick > start.tick + 300 && played.sent.some(Boolean), `${played.tick - start.tick} ticks in about 7.5 s, commands accepted ${played.sent.filter(Boolean).length}/${played.sent.length}`);
  const wres = await page.evaluate(async (T) => {
    const ec = window.__ec, out = [];
    // stepped 1,000 ticks at a time, so a patch lands at each debug mirror check
    for (const t of T) { let now = (await ec.stats()).tick; while (now < t) now = await ec.step(Math.min(1000, t - now)); out.push([t, await ec.hash()]); }
    const log = await ec.host.log();
    return { out, log, checks: ec.host.checks.slice(), mirror: window.__ec.state.tick };
  }, T);
  const passed = wres.checks.filter((c) => c.ok).length;
  add('debug mirror checks (a worker blob rebuilt = the mirror, every 1,000 ticks)', wres.checks.length >= 3 && passed === wres.checks.length, `${passed}/${wres.checks.length} at ticks ${wres.checks.slice(0, 4).map((c) => c.tick).join(', ')}${wres.checks.length > 4 ? ' ...' : ''}`);

  // ---- 2. save and reload ---------------------------------------------------------------------------------------
  const sr = await page.evaluate(async () => {
    const ec = window.__ec, App = await import('/js/ui/app.js'), H = await import('/js/game/core/state.js'), CS = await import('/js/game/save/colonysave.js');
    const before = await ec.hash(), tick = (await ec.stats()).tick;
    const r = await ec.saveNow('check');
    const id = ec.state.id;
    // the slot holds the worker's hold at that tick (written by this thread)
    const slot = await ec.storage.readSlots(id).then((x) => x[0]);
    const blob = await CS.loadBlob(slot.bytes, { pristine: ec.storage.pristineResolver(id) });
    App.showTitle();
    const s = await App.titleApi().continueColony(id);
    const loaded = H.stateHash(s);   // after Continue's load steps (as on the main thread)
    await App.enter(s, { resumed: true });
    return { before, tick, saved: r && r.tick, slotTick: slot.tick, blob: H.stateHash(blob), loaded, after: await ec.hash(), mode: ec.mode, now: (await ec.stats()).tick };
  });
  add('save and reload: the slot is the worker\'s hold; Continue boots a worker on it', sr.mode === 'worker' && sr.blob === sr.before && sr.slotTick === sr.tick && sr.after === sr.loaded && sr.now === sr.tick,
    `worker ${sr.before} at ${sr.tick}, slot ${sr.blob} at ${sr.slotTick}; continued ${sr.loaded}, new worker ${sr.after} at ${sr.now}`);
  if (shots) await page.screenshot({ path: join(OUT, 'wrk-check-worker.png') });

  // ---- 3. fallback ----------------------------------------------------------------------------------------------
  const fb = await page.evaluate(async () => {
    const ec = window.__ec;
    const tick = ec.state.tick, old = ec.state;
    ec.host.crash();
    for (let k = 0; k < 200 && !(ec.state !== old && window.__ecUI.shell && window.__ecUI.shell.state === ec.state); k++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 200));
    const toast = [...document.querySelectorAll('.ec-toast, [role=status]')].some((e) => /main thread/i.test(e.textContent));
    window.__ecUI.shell.setSpeed(3);
    await new Promise((r) => setTimeout(r, 1500));
    return { mode: ec.mode, toast, from: tick, now: ec.state.tick, hostMode: ec.app.host && ec.app.host.mode };
  });
  add('fallback: a killed worker leaves the hold playing on the main thread', fb.mode === 'main' && fb.hostMode === 'main' && fb.now > fb.from && fb.toast, `mode ${fb.mode}, toast ${fb.toast}, tick ${fb.from} -> ${fb.now}`);
  if (shots) await page.screenshot({ path: join(OUT, 'wrk-check-fallback.png') });
  await c1.close();

  // ---- 1b. the main-thread replay of the worker's log ------------------------------------------------------------
  const { ctx: c2, page: p2 } = await newPage('?debug=1');
  const mres = await p2.evaluate(async ([seed, T, log]) => {
    const App = await import('/js/ui/app.js'), C = await import('/js/game/core/commands.js'), S = await import('/js/game/core/sim.js'), H = await import('/js/game/core/state.js');
    const s = await App.foundNew(seed);
    App.useStage();
    const out = []; let li = 0;
    for (const t of T) {
      while (s.tick < t) { while (li < log.length && log[li][0] === s.tick) C.applyCommand(s, log[li++][1]); S.tick(s); }
      out.push([t, H.stateHash(s)]);
    }
    return { out, mode: window.__ec.mode };
  }, [SEED, T, wres.log]);
  await c2.close();
  const same = T.map((t, k) => wres.out[k][1] === mres.out[k][1]);
  add(`determinism: the worker's command log (${wres.log.length} commands) on the main thread`, same.every(Boolean) && mres.mode === 'main',
    T.map((t, k) => `+${t - start.tick}: ${wres.out[k][1]} ${same[k] ? '=' : '!='} ${mres.out[k][1]}`).join(', '));

  // ---- 4. performance at POP people -------------------------------------------------------------------------------
  const { ctx: c3, page: p3 } = await newPage('?debug=1&worker=1');
  const perf = await p3.evaluate(async (POP) => {
    const App = await import('/js/ui/app.js'), P = await import('/js/game/people/colonists.js');
    const s = await App.foundNew('wrk-pop');
    const hb = s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : { x: 60, y: 60, z: 0 };
    for (let k = 0; s.col.filter((c) => !c.hp.dead).length < POP && k < POP * 2; k++) {
      const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x + (k % 9) - 4, hb.y + 2 + ((k / 9) | 0) % 5); c.z = hb.z | 0;
    }
    await App.enter(s);
    const sh = window.__ecUI.shell, h = window.__ec.host;
    sh.setSpeed(3);
    await new Promise((r) => setTimeout(r, 2500));
    h.resetMeters(); sh.loop.frameLog = [];
    const tick0 = s.tick, t0 = performance.now();
    await new Promise((r) => setTimeout(r, 10000));
    const secs = (performance.now() - t0) / 1000;
    const f = (sh.loop.frameLog || []).slice().sort((a, b) => a - b);
    const ms = h.mirrorStats(), st = await window.__ec.stats();
    sh.setSpeed(0);
    return { mode: window.__ec.mode, pop: s.col.filter((c) => !c.hp.dead).length, frames: f.length, frameP95: f.length ? f[Math.floor(f.length * 0.95)] : 99,
      applyP95: ms.applyP95, applyMax: ms.applyMax, bytesPerS: ms.bytesPerS, tps: (s.tick - tick0) / secs, tickP95: st.tickP95 };
  }, POP);
  if (shots) await p3.screenshot({ path: join(OUT, 'wrk-check-pop.png') });
  await c3.close();
  add(`performance at ${perf.pop} people, 3x: main-thread frame p95 <= ${LIM.frameP95} ms`, perf.mode === 'worker' && perf.frameP95 <= LIM.frameP95, `${perf.frameP95.toFixed(2)} ms over ${perf.frames} drawn frames; ${perf.tps.toFixed(1)} ticks/s, worker tick p95 ${perf.tickP95.toFixed(2)} ms`);
  add(`mirror apply p95 <= ${LIM.applyP95} ms`, perf.applyP95 <= LIM.applyP95, `${perf.applyP95.toFixed(2)} ms (max ${perf.applyMax.toFixed(2)})`);
  add('posted bytes <= 300 KB/s', perf.bytesPerS <= LIM.bytesPerS, `${(perf.bytesPerS / 1024).toFixed(0)} KB/s`);
  add('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
  console.log(`worker-check [${which}]: ${checks.every((c) => c.ok) ? 'PASS' : 'FAIL'}  ${Math.round((Date.now() - t0) / 1000)} s`);
} catch (e) {
  add('ran', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | '));
  for (const x of errors.slice(0, 5)) console.log('page error: ' + x);
}
await browser.close(); await srv.close();
const ok = checks.length > 0 && checks.every((c) => c.ok);
if (process.argv.includes('--json')) console.log(JSON.stringify({ ok, browser: which, checks }));
process.exit(ok ? 0 : 1);
