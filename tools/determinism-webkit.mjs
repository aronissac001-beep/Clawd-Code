// Gate check "Determinism" in Playwright WebKit (JavaScriptCore, the engine of every iPhone browser).
//   node tools/determinism-webkit.mjs [--scenes=slice,bot,raid,worker|stub] [--ticks=N] [--wticks=N] [--json] [--browser=webkit|chromium]
// Serves the repo on a free port, opens tools/web/determinism.html and reads window.RESULT.
// v0.8 WRK: the 'worker' scene (workerScene below): one fortress and one command log, played on the main thread and in
// a module worker (js/game/core/simworker.js through simhost.js WorkerHost), reach the same stateHash at each checkpoint;
// the worker's own log equals the log sent, and its mirror equals its hold.
import { serve } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const which = browserArg('webkit');
const browser = await launch(which);
if (!browser) {
  console.log(`determinism [${which}]: UNAVAILABLE - the Playwright ${which} build is not installed (npx playwright install ${which}); run with --browser=chromium as a stand-in`);
  process.exit(UNAVAILABLE);
}
const srv = await serve(0);
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let res;
// ---- v0.8 WRK: the 'worker' scene (on by default) runs here, after the page's own suite ----
const sceneList = arg('scenes', 'slice,bot,raid,worker').split(',');
const pageScenes = sceneList.filter((x) => x !== 'worker');
try {
  await page.goto(srv.url + 'tools/web/determinism.html?ticks=' + arg('ticks', 3000) + '&scenes=' + (pageScenes.length ? pageScenes.join(',') : 'stub'));
  await page.waitForFunction(() => window.RESULT, null, { timeout: 300000 });
  res = await page.evaluate(() => window.RESULT);
  if (!pageScenes.length) res = { ok: true, checks: [], hash: '', ticks: 0, ms: 0 };
  if (sceneList.includes('worker')) {
    const w = await page.evaluate(workerScene, +arg('wticks', 5000));
    for (const c of w.checks) res.checks.push({ ...c, name: 'worker: ' + c.name });
    if (!w.ok) res.ok = false;
    res.hash = [res.hash, w.hash].filter(Boolean).join('/'); res.ticks = (res.ticks || 0) + w.ticks;
  }
} catch (e) { res = { ok: false, error: String(e) }; }
await browser.close(); await srv.close();
if (errors.length) { res.ok = false; res.pageErrors = errors; }
if (process.argv.includes('--json')) console.log(JSON.stringify(res));
else {
  for (const c of res.checks || []) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${c.detail ? '  (' + c.detail + ')' : ''}`);
  if (res.error) console.log('error: ' + res.error);
  for (const e of errors) console.log('page error: ' + e);
  console.log(`determinism [${which}]: ${res.ok ? 'PASS' : 'FAIL'}  hash ${res.hash || '-'}  ${res.ticks || 0} ticks  ${res.ms || 0} ms`);
}
process.exit(res.ok ? 0 : 1);

// ---- v0.8 WRK (the sim in a worker) ----------------------------------------------------------------------------------
/** In the page: the same founding and command log on the main thread and in the worker; hashes at each checkpoint. */
async function workerScene(TICKS) {
  const t0 = performance.now(), checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail });
  try {
    const Setup = await import('/js/game/core/setup.js'), C = await import('/js/game/core/commands.js'), S = await import('/js/game/core/sim.js');
    const H = await import('/js/game/core/state.js'), CS = await import('/js/game/save/colonysave.js'), SH = await import('/js/game/core/simhost.js');
    const P = await import('/js/game/save/pristine.js'), CD = await import('/js/game/save/codec.js');
    Setup.installSim({ stage: '2', reset: true });   // the page's other scenes may have installed another stage
    const found = () => { const s = Setup.foundColony({ seed: 'DET-WORKER-1', name: 'Worker Hold', d: Setup.FORTRESS_D }); if (!P.pristineOf(s)) P.attachPristine(s, P.buildPristine(s, { worldKind: CD.WORLD_KIND.NATIVE, genVersion: s.genVersion | 0 })); return s; };
    const a = found(), start = a.tick, c = a.colony.centre || { x: 64, y: 64, z: Setup.FORTRESS_ZS };
    const { x, y, z } = c;
    const log = [
      [start, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x - 9, y0: y - 2, x1: x - 4, y1: y + 2, z }, preset: 'all' }],
      [start, { t: 'designate', kind: 'chop', rect: { x0: x - 12, y0: y - 12, x1: x + 12, y1: y + 12, z }, add: true }],
      [start + 37, { t: 'designate', kind: 'mine', rect: { x0: x + 12, y0: y, x1: x + 17, y1: y + 1, z }, add: true }],
      [start + 200, { t: 'place', def: 'campfire', x: x + 4, y: y + 1, rot: 0, z }],
      [start + 777, { t: 'zone', op: 'new', type: 'grow', rect: { x0: x - 2, y0: y + 13, x1: x + 4, y1: y + 17, z } }],
    ];
    const T = [start + 1000, start + Math.round(TICKS / 2), start + TICKS];
    // the main thread
    const mainH = []; let li = 0;
    for (const t of T) { while (a.tick < t) { while (li < log.length && log[li][0] === a.tick) C.applyCommand(a, log[li++][1]); S.tick(a); } mainH.push(H.stateHash(a)); }
    // the worker (its mirror is a second founding of the same hold)
    const m = found(), h = new SH.WorkerHost(m, {});
    await h.start({ bytes: await CS.saveBlob(m), pristine: P.pristineOf(m), stage: '2', id: m.id });
    const workH = []; li = 0;
    for (const t of T) {
      let now = m.tick;
      while (now < t) {
        while (li < log.length && log[li][0] === now) h.send(log[li++][1]);
        const next = li < log.length ? Math.min(t, log[li][0]) : t;
        now = await h.step(Math.max(1, next - now));
      }
      workH.push(await h.hash());
    }
    const wlog = await h.log();
    const snap = await h.snapshot();
    h.stop();
    T.forEach((t, k) => add(`tick +${t - start}: main = worker`, mainH[k] === workH[k], `${mainH[k]} ${mainH[k] === workH[k] ? '=' : '!='} ${workH[k]}`));
    add('the worker logged the commands sent, at their ticks', JSON.stringify(wlog) === JSON.stringify(log), `${wlog.length} of ${log.length}`);
    add('the mirror equals the worker hold', snap.mirror === snap.hash, `${snap.mirror} at ${snap.mirrorTick}`);
    return { ok: checks.every((x) => x.ok), checks, hash: workH[workH.length - 1], ticks: TICKS * 2, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    add('ran', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | '));
    return { ok: false, checks, hash: '-', ticks: 0 };
  }
}
