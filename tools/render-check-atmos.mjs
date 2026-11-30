// W5.4 sky effects (EMBERCROWN-WORLD.md 12.7 W5.4 Test and Oracle; 6.5 rows clouds, fog, rain and snow, puddles,
// snow cover, lightning; 6.7 matrix; 6.8 budgets). Owner J; written by C, who owns what it measures.
// `node tools/render-check.mjs --scene=atmos` runs this file.
//   node tools/render-check-atmos.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--frames=180]
// Node (no browser):
//   1. the sky grids of art/fx.js: noise fields tile seamlessly, cloud cover grows with the step, rain sheets
//      tile, puddles fit a tile, snow stages and drifts are distinct;
//   2. lightning cap: 600 s at 60 frames/s of a storm with sim strikes (single, and a burst of 10 in 1 s) through
//      the layer's own drawLightning: the frame log shows >= 4 s between flashes (so never 3 in a second), <= 2
//      frames a flash, alpha <= 0.2 in mist (never white); under Reduce motion 1 frame at 0.08.
// Browser, on the real game page with the colony bot's day-5 hold (Chromium with iPhone touch emulation):
//   3. scenes: storm at dusk (clouds, rain, splashes, puddles, lightning), blizzard (snow sheets, cover, drifts,
//      footprints), fog at dawn, and the same hold below the surface (no sky effects); screenshots of each;
//   4. budget 6.8: the W5.4 draw cost per frame (layer.ms) p95 over the running loop in each scene <= 1.0 ms
//      (clouds or fog 0.15 + 0.3 at 10 Hz, rain or snow 0.2-0.4, splashes and puddles 0.15), max reported;
//   5. 0 allocations: a CDP sampling heap profile (32 B) over 3000 steady frames of drawGround, drawShade and
//      drawSky (storm) attributes no bytes to render/weather.js or art/fx.js (the cleanest of up to 5 rounds: a
//      per-frame allocation shows in all of them, JIT warm-up fades);
//   6. the 6.7 matrix rows, by toggling settings in the scene: Default, Reduce motion, Battery saver and
//      strategic zoom each give the row's cloud, fog, rain-sheet, splash, puddle, snow and lightning modes;
//   7. a live storm logs at least one flash within 10 s and the frame log keeps the cap; no console errors.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const FRAMES = +arg('frames', 180);
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, node: {}, browser: {} };

// ---- 1: the sky grids --------------------------------------------------------------------------------------
const FX = await import('../js/engine/art/fx.js');
{
  const seam = (f, w, h) => { let d = 0; for (let y = 0; y < h; y++) d += Math.abs(f[y * w] - f[y * w + w - 1]); for (let x = 0; x < w; x++) d += Math.abs(f[x] - f[(h - 1) * w + x]); return d / (w + h); };
  const inner = (f, w, h) => { let d = 0; for (let y = 0; y < h; y++) d += Math.abs(f[y * w + 31] - f[y * w + 32]); return d / h; };
  const a = FX.noiseField(64, 64, 16, 11), b = FX.noiseField(48, 48, 12, 29);
  const cov = [0, 1, 2, 3].map((st) => FX.cloudSheet(a, 64, 64, 0.2 + st * 0.15).px.reduce((n, v) => n + v, 0) / 4096);
  const rainOk = [-1, 0, 1].every((sl) => { const g = FX.rainSheet(sl, true, false); return g.w === 64 && g.px.some((v) => v === 2); });
  const heavy = FX.rainSheet(0, true, false).px.filter(Boolean).length, light = FX.rainSheet(0, false, false).px.filter(Boolean).length;
  const pud = []; for (let sh = 0; sh < 3; sh++) for (let sz = 0; sz < 2; sz++) { const g = FX.puddleGrid(sh, sz); pud.push([g.w, g.h, g.px.filter((v) => v === 3).length]); }
  const sn1 = FX.snowGrid(1, 0).px.filter(Boolean).length, sn2 = FX.snowGrid(2, 0).px.filter(Boolean).length, dr = [0, 1, 2, 3].map((s) => FX.driftGrid(s, 0).px.filter(Boolean).length);
  report.node.grids = { seam: [seam(a, 64, 64), seam(b, 48, 48)], inner: inner(a, 64, 64), cov, heavy, light, pud, sn1, sn2, dr };
  add('fx: noise fields tile (edge step <= the step inside the field + 2)', seam(a, 64, 64) <= inner(a, 64, 64) + 2 && seam(b, 48, 48) <= inner(a, 64, 64) + 4, `seams ${seam(a, 64, 64).toFixed(1)} / ${seam(b, 48, 48).toFixed(1)}, inside ${inner(a, 64, 64).toFixed(1)}`);
  add('fx: cloud cover grows with the step (4 steps, 0.2-0.65)', cov.every((c, k) => k === 0 || c > cov[k - 1]) && Math.abs(cov[0] - 0.2) < 0.05 && Math.abs(cov[3] - 0.65) < 0.05, cov.map((c) => c.toFixed(2)).join(' '));
  add('fx: rain sheets in 3 slants, heavy about twice light', rainOk && heavy > light * 1.6, `heavy ${heavy} px, light ${light} px`);
  add('fx: puddles 3 shapes x 2 sizes, each with a glint, within 18 x 9 px', pud.every(([w, h, g]) => w <= 18 && h <= 9 && g >= 1), JSON.stringify(pud));
  add('fx: snow dusting < cover; drifts on 4 sides', sn1 < 80 && sn2 > 180 && dr.every((n) => n >= 64), `dusting ${sn1}, cover ${sn2}, drifts ${dr.join('/')}`);
}

// ---- 2: the lightning cap (node, through the layer's drawLightning) ------------------------------------------
globalThis.document = globalThis.document || { createElement: () => ({ getContext: () => null, width: 0, height: 0 }) };
const { WeatherLayer } = await import('../js/engine/render/weather.js');
function flashRun(reduce, seconds = 600) {
  const L = new WeatherLayer(), A = { surface: 1, reduce: reduce ? 1 : 0, rain: 1, cloud: 1 };
  const g = { globalAlpha: 1, fillStyle: '', fills: [], fillRect() { this.fills.push(this.fillStyle); } };
  const view = { x0: 0, y0: 0, x1: 400, y1: 600 };
  let thunder = 0; L.onThunder = () => { thunder++; };
  const strikes = [];
  for (let s = 13.37; s < seconds; s += 23.1) strikes.push(s);            // single sim strikes
  for (let k = 0; k < 10; k++) strikes.push(200 + k * 0.1);                // a burst of 10 in 1 s
  strikes.sort((a, b) => a - b);
  let si = 0;
  for (let f = 0; f < seconds * 60; f++) {
    const t = f / 60;
    while (si < strikes.length && strikes[si] <= t) { L.fl.queued++; si++; }
    L.now = t; L.drawLightning(g, view, A, true);
  }
  const n = Math.min(L.flogN, L.flog.length / 2), frames = [];
  for (let k = L.flogN - n; k < L.flogN; k++) { const e = (k % (L.flog.length / 2)) * 2; frames.push([L.flog[e], L.flog[e + 1]]); }
  const starts = [], per = [];
  for (const [t] of frames) { if (!starts.length || t - starts[starts.length - 1][1] > 0.05) { starts.push([t, t]); per.push(1); } else { starts[starts.length - 1][1] = t; per[per.length - 1]++; } }
  let gap = Infinity, in1 = 0;
  for (let k = 1; k < starts.length; k++) gap = Math.min(gap, starts[k][0] - starts[k - 1][0]);
  for (let k = 0; k < starts.length; k++) { let c = 0; for (let j = k; j < starts.length && starts[j][0] - starts[k][0] < 1; j++) c++; in1 = Math.max(in1, c); }
  const maxA = Math.max(...frames.map((x) => x[1])), cols = [...new Set(g.fills)];
  return { flashes: L.st.flashes, logged: starts.length, gap: +gap.toFixed(2), in1, perMax: Math.max(...per), perMin: Math.min(...per), maxA, cols, thunder };
}
{
  const d = flashRun(false), r = flashRun(true);
  report.node.lightning = { d, r };
  const white = (c) => /^#f{3,6}$/i.test(c);
  add('lightning cap: >= 4 s between flashes over 600 s with a burst of 10 strikes in 1 s; never 3 in a second', d.gap >= 4 && d.in1 <= 1 && d.flashes >= 20, `${d.flashes} flashes, min gap ${d.gap} s, max in 1 s ${d.in1}`);
  add('lightning: 2 frames a flash, alpha <= 0.2, mist (never white); thunder after each', d.perMax === 2 && d.perMin === 2 && d.maxA <= 0.2 + 1e-6 && !d.cols.some(white) && d.thunder >= d.flashes - 1, `frames ${d.perMin}-${d.perMax}, alpha <= ${d.maxA.toFixed(2)}, colours ${d.cols.join(' ')}, thunder ${d.thunder}`);
  add('lightning under Reduce motion: a 1-frame dim pulse (alpha 0.08), same cap', r.perMax === 1 && r.maxA <= 0.08 + 1e-6 && r.gap >= 4, `frames ${r.perMax}, alpha ${r.maxA.toFixed(2)}, min gap ${r.gap} s, colours ${r.cols.join(' ')}`);
}

// ---- 3-7: browser -----------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atmos [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
let STAND_IN = false;
const window_standIn = () => STAND_IN;
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : 0; };
for (const [vi, vp] of vps.entries()) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + '?debug=1');
  await page.waitForTimeout(400);
  const tag = `${vp.w}x${vp.h}`;
  await page.evaluate(async () => {
    (await import('/js/game/core/setup.js')).registerWorld1((await import('/tools/lib/mapgen1.js')).generateWorld);
    const s = await (await import('/tools/lib/bot.mjs')).botColony(1, 5);
    await (await import('/js/ui/app.js')).enter(s);
    const sh = window.__ecUI.shell;
    sh.ui.speed = 0; sh.loop.timeScale = 0;
    window.__atmos = await import('/js/engine/render/atmos.js');
    const h = s.colony.hearth, hb = h && h.id !== null ? s.bld[h.id] : null;
    sh.camera.setZoom(1.25);
    sh.camera.centerOn(((hb ? hb.x : s.w / 2) + 0.5) * 32, ((hb ? hb.y : s.h / 2) + 3.5) * 32, false);
    const WR = await import('/js/game/world/worldrec.js'), LP = await import('/js/game/world/light.js');
    // the ground decals draw between the terrain and the entities (render/index.js calls weather.drawGround after
    // terrain.draw; W5.4 request to the index.js owner). Until that line lands, this page stands in for it.
    const src = await (await fetch('/js/engine/render/index.js')).text();
    window.__standIn = !/weather\.drawGround\(/.test(src);
    if (window.__standIn) {
      const r = sh.renderer, td = r.terrain.draw.bind(r.terrain);
      r.terrain.draw = (g, view, z, cx, cy) => { td(g, view, z, cx, cy); r.weather.drawGround(g, r.ctx.state, view, r.ctx); };
    }
    // a scene: the weather kind at day 6, hour h:m, its v2 scalars when the record is v2; the director snaps
    window.__wx = async (kind, h, m, sc) => {
      const r = sh.renderer, w = WR.ensureWorld(s).weather, t = 6 * 14400 + h * 600 + m * 10;
      s.tick = t; w.kind = kind; w.since = t - 5 * 600; w.until = kind === 'clear' ? t : t + 6000;
      if (w.v >= 2) Object.assign(w, { cloud: 0, fog: 0, wet: 0, snow: 0 }, sc || {});
      s.rt.dirty.light = true; s.rt.dirty.lightAll = true; LP.lightPass(s);
      window.__atmos.ATMOS.reset(); r.weather.setState(s); r.weather.fl.next = 0;
      for (let k = 0; k < 8; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
    };
    // the W5.4 cost of a frame: the layer's ground, shade and sky passes, timed by wrappers (the shipped code
    // has no clock in it); window.__cost[name] adds up per frame, __frame() takes the total
    // (wrapped on the prototype and restored there before the allocation check: an own property per instance
    // would change the layer's shape, and deleting one would put it in dictionary mode)
    const P = Object.getPrototypeOf(sh.renderer.weather), cost = window.__cost = { ground: 0, shade: 0, sky: 0, step: 0 };
    window.__orig = {};
    for (const [name, fn] of [['ground', 'drawGround'], ['shade', 'drawShade'], ['sky', 'drawSky'], ['step', 'stepGround']]) {
      const f = window.__orig[fn] = P[fn];
      P[fn] = function (a, b, c, d, e, f6, g7) { const t0 = performance.now(); const r = f.call(this, a, b, c, d, e, f6, g7); cost[name] += performance.now() - t0; return r; };
    }
    window.__parts = [];
    window.__frame = () => { const c = window.__cost, v = c.ground + c.shade + c.sky; window.__parts.push([c.ground - c.step, c.step, c.shade, c.sky]); c.ground = c.shade = c.sky = c.step = 0; return v; };
    // run n frames of the live loop (poked, so the throttle does not idle); returns the W5.4 cost per frame
    window.__run = async (n, pan) => {
      const r = sh.renderer, c = sh.camera, x0 = c.x, y0 = c.y, ms = [];
      window.__frame(); window.__parts = [];
      for (let k = 0; k < n; k++) {
        if (pan) c.centerOn(x0 + Math.sin(k / 40) * 160, y0 + Math.cos(k / 50) * 120, false);
        const f0 = r.frames;
        sh.loop.poke(); await new Promise(requestAnimationFrame);
        const v = window.__frame();
        if (r.frames > f0) ms.push(v);
      }
      if (pan) c.centerOn(x0, y0, false);
      return ms;
    };
  });
  for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.waitForTimeout(200);
  STAND_IN = await page.evaluate(() => window.__standIn);
  report.standIn = STAND_IN;
  const st = () => page.evaluate(() => ({ ...window.__ecUI.shell.renderer.weather.st }));
  const shot = async (name) => {
    for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } }
    await page.evaluate(() => window.__run(3, false));
    const file = `atmos-sky-${name}-${tag}.png`; await page.screenshot({ path: join(OUT, file) }); return file; };
  const scenes = {};
  // 3 + 4: the scenes and their cost
  const SC = [
    ['storm-dusk', 'storm', 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }],
    ['blizzard', 'blizzard', 13, 0, { cloud: 235, snow: 240, wind: [2, 230] }],
    ['fog-dawn', 'fog', 6, 30, { cloud: 120, fog: 230, wind: [0, 10] }],
  ];
  for (const [name, kind, h, m, sc] of SC) {
    await page.evaluate(([k, h, m, sc]) => window.__wx(k, h, m, sc), [kind, h, m, sc]);
    const ms = await page.evaluate((n) => window.__run(n, true), FRAMES);
    const parts = await page.evaluate(() => { const P = window.__parts, k = ['ground', 'step', 'shade', 'sky'], o = {}; k.forEach((n, i) => { const a = P.map((x) => x[i]).sort((x, y) => x - y); o[n] = [+a[Math.floor(a.length * 0.5)].toFixed(3), +a[Math.floor(a.length * 0.95)].toFixed(3), +a[a.length - 1].toFixed(3)]; }); return o; });
    // the scene's counters: the last of 12 frames, splashes as the most live in any of them
    const s1 = await page.evaluate(async () => { let sp = 0; const L = window.__ecUI.shell.renderer.weather; for (let k = 0; k < 12; k++) { await window.__run(1, false); sp = Math.max(sp, L.st.splashes); } return { ...L.st, splashes: sp }; });
    const file = await shot(name);
    scenes[name] = { file, parts, p95: +p95(ms).toFixed(3), max: +Math.max(...ms).toFixed(3), mean: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(3), n: ms.length, st: s1 };
  }
  // the same hold one level down when it has levels (else the surface with the sky effects off by the band)
  const under = await page.evaluate(async () => {
    const sh = window.__ecUI.shell, r = sh.renderer;
    if (!r.d3) return null;
    const z = r.viewZ; sh.camera.setLevel ? sh.camera.setLevel(z - 2) : r.setViewLevel(z - 2);
    const ms = await window.__run(40, false);
    const st = { ...r.weather.st };
    sh.camera.setLevel ? sh.camera.setLevel(z) : r.setViewLevel(z);
    await window.__run(4, false);
    return { st, ms };
  });
  if (under) { scenes.under = { st: under.st, p95: +p95(under.ms).toFixed(3) }; }
  report.browser[tag] = { scenes };
  const S = scenes['storm-dusk'].st, B = scenes.blizzard.st, F = scenes['fog-dawn'].st;
  add(`${tag}: storm at dusk shows clouds, rain sheets, splashes and puddles`, S.clouds === 2 && S.precip > 0 && S.drops > 0 && S.splashes > 0 && S.puddles > 0, `clouds ${S.clouds}, precip ${S.precip}, sheets ${S.drops}, splashes ${S.splashes}, puddles ${S.puddles}`);
  add(`${tag}: blizzard shows snow sheets, cover and drifts`, B.precip > 0 && B.snow > 0 && B.drifts > 0, `precip ${B.precip}, snow tiles ${B.snow}, drifts ${B.drifts}, prints ${B.prints}`);
  add(`${tag}: fog at dawn shows drifting fog sheets`, F.fog === 2, `fog ${F.fog}, composes ${F.composes}`);
  if (under) add(`${tag}: below the surface: no clouds, rain, splashes or puddles`, under.st.clouds === 0 && under.st.precip === 0 && under.st.splashes === 0 && under.st.puddles === 0, `mist ${under.st.mist}, clouds ${under.st.clouds}, precip ${under.st.precip}`);
  for (const [name, r] of Object.entries(scenes)) if (r.n) add(`${tag}: ${name} W5.4 cost p95 <= 1.0 ms (6.8: clouds or fog, rain or snow, splashes and puddles)`, r.p95 <= 1.0, `p95 ${r.p95} ms, mean ${r.mean}, max ${r.max} over ${r.n} frames (panning); median/p95/max ms ${Object.entries(r.parts).map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}`);

  // 6: the 6.7 matrix in the storm and the fog scenes
  const row = async (kind, set) => page.evaluate(async ([kind, set]) => {
    const sh = window.__ecUI.shell, r = sh.renderer, z0 = sh.camera.zoom;
    r.settings.reduceMotion = !!set.reduce; r.settings.batterySaver = !!set.battery;
    if (set.zoom) sh.camera.setZoom(set.zoom);
    const L = r.weather; L.fl.last = -1e9; L.fl.queued = 1;
    let flash = 0, prec = 0, splash = 0, cl = -1, fog = -1, pud = 0, snow = 0;
    for (let k = 0; k < 24; k++) {
      sh.loop.poke(); await new Promise(requestAnimationFrame);
      const s = L.st;
      if (s.flashKind) flash = s.flashKind;
      prec = s.precip; splash = Math.max(splash, s.splashes); cl = Math.max(cl, s.clouds); fog = Math.max(fog, s.fog); pud = Math.max(pud, s.puddles); snow = Math.max(snow, s.snow);
    }
    const A = r.ctx.atmos;
    r.settings.reduceMotion = false; r.settings.batterySaver = false; if (set.zoom) sh.camera.setZoom(z0);
    for (let k = 0; k < 3; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
    return { clouds: cl, fog, precip: prec, heavy: (prec & 4) ? 1 : 0, checker: (prec & 8) ? 1 : 0, slant: prec ? (prec >> 4) - 1 : 0, splashes: splash, puddles: pud, snow, flash, battery: A.battery, reduce: A.reduce, strategic: A.strategic };
  }, [kind, set]);
  const rows = {};
  await page.evaluate(() => window.__wx('storm', 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }));
  rows.stormDefault = await row('storm', {}); rows.stormReduce = await row('storm', { reduce: 1 }); rows.stormBattery = await row('storm', { battery: 1 }); rows.stormStrategic = await row('storm', { zoom: 0.4 });
  await page.evaluate(() => window.__wx('fog', 6, 30, { cloud: 120, fog: 230, wind: [0, 10] }));
  rows.fogDefault = await row('fog', {}); rows.fogReduce = await row('fog', { reduce: 1 }); rows.fogBattery = await row('fog', { battery: 1 }); rows.fogStrategic = await row('fog', { zoom: 0.4 });
  report.browser[tag].matrix = rows;
  const R = rows;
  add(`${tag}: 6.7 cloud shadows: drifting / static / off / faint`, R.stormDefault.clouds === 2 && R.stormReduce.clouds === 1 && R.stormBattery.clouds === 0 && R.stormStrategic.clouds === 3, [R.stormDefault, R.stormReduce, R.stormBattery, R.stormStrategic].map((x) => x.clouds).join(' / '));
  add(`${tag}: 6.7 fog sheets: drifting / static / static / on`, R.fogDefault.fog === 2 && R.fogReduce.fog === 1 && R.fogBattery.fog === 1 && R.fogStrategic.fog >= 1, [R.fogDefault, R.fogReduce, R.fogBattery, R.fogStrategic].map((x) => x.fog).join(' / '));
  add(`${tag}: 6.7 rain sheets: on (heavy, slant) / half, no slant / half / off`, R.stormDefault.heavy === 1 && R.stormDefault.slant !== 0 && R.stormReduce.heavy === 0 && R.stormReduce.slant === 0 && R.stormBattery.heavy === 0 && R.stormStrategic.precip === 0,
    ['stormDefault', 'stormReduce', 'stormBattery', 'stormStrategic'].map((k) => `${k} heavy ${R[k].heavy} slant ${R[k].slant} precip ${R[k].precip}`).join('; '));
  add(`${tag}: 6.7 splashes and ripples: on / off / off / off`, R.stormDefault.splashes > 0 && R.stormReduce.splashes === 0 && R.stormBattery.splashes === 0 && R.stormStrategic.splashes === 0, [R.stormDefault, R.stormReduce, R.stormBattery, R.stormStrategic].map((x) => x.splashes).join(' / '));
  add(`${tag}: 6.7 puddles: on in every row`, ['stormDefault', 'stormReduce', 'stormBattery', 'stormStrategic'].every((k) => R[k].puddles > 0), ['stormDefault', 'stormReduce', 'stormBattery', 'stormStrategic'].map((k) => R[k].puddles).join(' / '));
  add(`${tag}: 6.7 lightning: capped flash / dim pulse / capped / capped`, R.stormDefault.flash === 1 && R.stormReduce.flash === 2 && R.stormBattery.flash === 1 && R.stormStrategic.flash === 1, [R.stormDefault, R.stormReduce, R.stormBattery, R.stormStrategic].map((x) => x.flash).join(' / '));
  {
    await page.evaluate(() => window.__wx('blizzard', 13, 0, { cloud: 235, snow: 240, wind: [2, 230] }));
    const sn = { d: await row('blizzard', {}), r: await row('blizzard', { reduce: 1 }), b: await row('blizzard', { battery: 1 }), s: await row('blizzard', { zoom: 0.4 }) };
    report.browser[tag].snowRows = sn;
    add(`${tag}: 6.7 snow cover: on in every row`, sn.d.snow > 0 && sn.r.snow > 0 && sn.b.snow > 0 && sn.s.snow > 0, `${sn.d.snow} / ${sn.r.snow} / ${sn.b.snow} / ${sn.s.snow} tiles`);
  }

  if (vi === 0 && which === 'chromium') {
    // 5: allocations over steady storm frames (the page loop stopped; the layer's own draw calls)
    await page.evaluate(() => window.__wx('storm', 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('HeapProfiler.enable');
    await page.evaluate(() => {
      const sh = window.__ecUI.shell, r = sh.renderer, L = r.weather, g = r.g, s = r.ctx.state, view = r.view, cx = r.ctx;
      sh.loop.stop();
      const P = Object.getPrototypeOf(L); for (const fn of Object.keys(window.__orig)) P[fn] = window.__orig[fn]; // the timing wrappers off
      let t = r.time;
      window.__wxLoop = (n) => {
        for (let k = 0; k < n; k++) {
          t += 1 / 60; cx.time = t; r.time = t;
          window.__atmos.ATMOS.update(s, t, 0, view.z, r.settings); cx.atmos = window.__atmos.ATMOS.out;
          L.update(s, t); L.drawGround(g, s, view, cx); L.drawFire(g, s, view, cx); L.drawSky(g, s, view, cx);
        }
      };
      for (let k = 0; k < 4; k++) window.__wxLoop(3000);
    });
    // let the optimising compiler finish (it compiles off the main thread), warm again, then sample
    await page.waitForTimeout(800); await page.evaluate(() => window.__wxLoop(6000)); await page.waitForTimeout(800);
    // up to five sampled rounds of 3000 frames, stopping at a clean one: a per-frame allocation (>= 12 B a frame,
    // 36 KB a round) shows in every round; JIT warm-up (code still unoptimised after a soft deopt, when a rare
    // branch such as the first ripple or flash first runs) fades from round to round. The check takes the cleanest.
    const rounds = [];
    for (let k = 0; k < 5 && !(rounds.length && rounds[rounds.length - 1].length === 0); k++) {
      await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      await page.evaluate(() => window.__wxLoop(3000));
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const h = [];
      const walk = (n) => { const u = n.callFrame.url || ''; if (n.selfSize > 0 && /(render\/weather|art\/fx)\.js/.test(u)) h.push(`${n.callFrame.functionName || '(anon)'}@${u.split('/').pop()}:${n.callFrame.lineNumber + 1} ${n.selfSize} B`); for (const c of n.children || []) walk(c); };
      walk(profile.head);
      rounds.push(h);
    }
    const hits = rounds.reduce((a, b) => (b.length < a.length ? b : a));
    report.browser.allocRounds = rounds;
    const stA = await st();
    await page.evaluate(() => window.__ecUI.shell.loop.start());
    report.browser.alloc = { hits, st: stA };
    add('0 allocations: 3000 steady storm frames of drawGround, drawFire (shade) and drawSky (CDP sampling heap profile, 32 B; the cleanest of up to 5 rounds)', hits.length === 0, hits.length ? hits.slice(0, 5).join('; ') : `no bytes in weather.js or fx.js (rounds: ${rounds.map((r) => r.length ? r.join(', ') : 'none').join(' / ')}; flashes ${stA.flashes})`);
    // 7: a live storm flashes within 10 s and keeps the cap
    await page.evaluate(() => window.__wx('storm', 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }));
    const live = await page.evaluate(async () => {
      const sh = window.__ecUI.shell, L = sh.renderer.weather, n0 = L.flogN, t0 = performance.now();
      while (performance.now() - t0 < 10000) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
      const fr = [];
      for (let k = n0; k < L.flogN; k++) { const e = (k % (L.flog.length / 2)) * 2; fr.push(L.flog[e]); }
      const starts = fr.filter((t, k) => k === 0 || t - fr[k - 1] > 0.05);
      let gap = Infinity; for (let k = 1; k < starts.length; k++) gap = Math.min(gap, starts[k] - starts[k - 1]);
      return { flashes: starts.length, gap: gap === Infinity ? null : +gap.toFixed(2) };
    });
    report.browser.live = live;
    await page.screenshot({ path: join(OUT, `atmos-sky-storm-live-${tag}.png`) });
    add('live storm: at least one flash in 10 s, >= 4 s apart', live.flashes >= 1 && (live.gap === null || live.gap >= 4), `${live.flashes} flashes, min gap ${live.gap ?? '-'} s`);
  }
  if (window_standIn(vi)) console.log(`info  ${tag}: render/index.js does not call weather.drawGround yet: the page stands in for it (W5.4 request)`);
  add(`${tag}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
await browser.close(); await srv.close();
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-atmos-${which}.json`), JSON.stringify({ ...report, checks }, null, 1));
console.log(`render-check --scene=atmos [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
process.exit(ok ? 0 : 1);
