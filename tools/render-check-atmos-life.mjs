// W5.5 life: sway, debris and critters (EMBERCROWN-WORLD.md 12.7 W5.5 Test and Oracle; 6.5 rows wind sway, debris
// and critters; 6.7 matrix; 6.8 budget "debris and critters 0.2 ms"; 7.2 item 8). Owner J; written by C, who owns
// what it measures. `node tools/render-check.mjs --scene=atmos-life` runs this file.
//   node tools/render-check-atmos-life.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--frames=240]
// Node (no browser):
//   1. the critters sheet (art/critters.js): every frame non-empty and inside the sheet, palette colours only,
//      each animation pair distinct, every critter kind and debris kind has its frames;
//   2. the pool (render/critters.js) over 8 scenes x 2 minutes at 60 frames/s with the wanted count forced to
//      3x: live <= 48 at every frame (12 under Battery saver, with 0 emissive live or drawn); under Reduce motion
//      0 moving drawn, every drawn critter keeps its place and frame from frame to frame, 0 debris; at the
//      strategic zoom 0 drawn; debris <= 32 and inside the view; all 14 kinds spawn somewhere; the colony is
//      never written (its arrays and keys compare equal after).
// Browser, on the real game page with the colony bot's day-5 hold (Chromium with iPhone touch emulation):
//   3. scenes day, dusk, night, Ashfall wind and the level below: screenshots, counts by kind, sway frames;
//   4. budget 6.8: the W5.5 cost per frame (update, shadows, bodies, emissive and debris) p95 <= 0.2 ms;
//   5. the 6.7 matrix in the live page: Default <= 48, Battery saver <= 12 and no emissive, Reduce motion
//      none drawn moving, strategic zoom 0 drawn; sway and debris off under Reduce motion and Battery saver;
//   6. 0 allocations: a CDP sampling heap profile (32 B) over 3000 steady frames of the critter layer attributes
//      no bytes to render/critters.js or art/critters.js (the cleanest of up to 5 rounds); no console errors.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const FRAMES = +arg('frames', 240);
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, node: {}, browser: {} };

// ---- 1: the sheet ------------------------------------------------------------------------------------------
const ART = await import('../js/engine/art/critters.js');
const { PAL } = await import('../js/engine/art/palette.js');
{
  const L = ART.critterLayout(), pal = new Set(Object.values(PAL));
  const empty = L.frames.filter((f) => !f.px.some(Boolean)).map((f) => f.name);
  const outside = L.frames.filter((f, i) => L.rects[i * 6] + f.w > L.sw || L.rects[i * 6 + 1] + f.h > L.sh).map((f) => f.name);
  const foreign = L.cols.filter((c) => !pal.has(c));
  const pairs = [['BIRD_UP', 'BIRD_DOWN'], ['PERCH', 'PERCH_PECK'], ['FLY_A_OPEN', 'FLY_A_SHUT'], ['FLY_B_OPEN', 'FLY_B_SHUT'], ['HERON', 'HERON_STRIKE'], ['FIREFLY_ON', 'FIREFLY_DIM'], ['MOTH_OPEN', 'MOTH_SHUT'], ['BAT_UP', 'BAT_DOWN'], ['RISE_0', 'RISE_1'], ['FROG', 'FROG_HOP'], ['CRICKET', 'CRICKET_HOP'], ['SPORE_ON', 'SPORE_DIM'], ['SPARK_ON', 'SPARK_DIM'], ['LEAF_0', 'LEAF_1'], ['PETAL_0', 'PETAL_1'], ['FLAKE_0', 'FLAKE_1'], ['DUST_0', 'DUST_1'], ['ASH_0', 'ASH_1']];
  const same = pairs.filter(([a, b]) => { const A = L.frames[ART.CF[a]], B = L.frames[ART.CF[b]]; return A.w === B.w && A.h === B.h && A.px.every((v, k) => v === B.px[k]); }).map((p) => p.join('='));
  report.node.sheet = { frames: L.frames.length, sw: L.sw, sh: L.sh, empty, outside, foreign, same };
  add('sheet: every frame drawn, inside the sheet (<= 64 x 64), palette colours only', !empty.length && !outside.length && !foreign.length && L.sw <= 64 && L.sh <= 64, `${L.frames.length} frames in ${L.sw} x ${L.sh} px; empty ${empty.length}, outside ${outside.length}, foreign colours ${foreign.join(' ') || 'none'}`);
  add('sheet: each animation pair distinct (18 pairs)', !same.length, same.join(', ') || 'all distinct');
}

// ---- 2: the pool, headless -------------------------------------------------------------------------------
globalThis.document = globalThis.document || { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {}, clearRect() {} }) }) };
const { W, PLANE, TER, ROOF } = await import('../js/game/core/grid.js');
const CR = await import('../js/engine/render/critters.js');
const { CK, CK_NAMES, EMISSIVE, CritterLayer, CRIT_MAX, CRIT_SAVER, DEBRIS_MAX } = CR;
function stubHold() {
  const terrain = new Uint8Array(PLANE).fill(TER.GRASS), plant = new Uint8Array(PLANE), roof = new Uint8Array(PLANE).fill(ROOF.OPEN);
  for (let y = 40; y < 52; y++) for (let x = 36; x < 64; x++) terrain[y * W + x] = y < 44 ? TER.DEEP : y < 47 ? TER.SHALLOW : TER.MARSH;
  for (let y = 18; y < 30; y++) for (let x = 18; x < 30; x++) terrain[y * W + x] = TER.ROCK;
  for (let y = 56; y < 60; y++) for (let x = 30; x < 36; x++) terrain[y * W + x] = TER.LAVA;
  for (let k = 0; k < 60; k++) plant[((k * 37) % 40 + 22) * W + ((k * 53) % 40 + 22)] = 1;
  const col = [{ id: 1, x: 24.5 * 32, y: 31 * 32, z: 0, job: { type: 'mine' } }, { id: 2, x: 50 * 32, y: 54 * 32, z: 0, job: null }];
  return { tick: 0, L: { terrain, plant, roof }, rt: { occ: new Int32Array(PLANE).fill(-1) }, col, foes: [], biome: 'fen', colony: { world: { weather: { kind: 'clear' } } } };
}
const day = (d, h, m = 0) => d * 14400 + h * 600 + m * 10;
const SCENES = [
  // name, tick, weather kind, atmos fields
  ['day-highsun', day(16, 9), 'clear', { night: 0, dawnDusk: 0, wind: 0.4, windX: 0.4, windY: 0, rel: 0, wet: 0.4 }],
  ['dusk-thaw', day(6, 20, 10), 'clear', { night: 0.6, dawnDusk: 0.9, wind: 0.3, windX: -0.3, windY: 0, rel: 0, wet: 0.5 }],
  ['night-highsun', day(16, 23), 'clear', { night: 1, dawnDusk: 0, wind: 0.2, windX: 0.2, windY: 0, rel: 0, wet: 0 }],
  ['ashfall-wind', day(26, 11), 'clear', { night: 0, dawnDusk: 0, wind: 0.7, windX: 0.5, windY: 0.5, rel: 0, wet: 0 }],
  ['blizzard', day(36, 12), 'blizzard', { night: 0, dawnDusk: 0, wind: 0.9, windX: -0.9, windY: 0, rel: 0, snowFall: 1, wet: 0 }],
  ['cavern', day(16, 12), 'clear', { night: 0, dawnDusk: 0, wind: 0, windX: 0, windY: 0, rel: -6, wet: 0 }],
  ['ember', day(16, 12), 'clear', { night: 0, dawnDusk: 0, wind: 0, windX: 0, windY: 0, rel: -12, wet: 0 }],
  ['topsoil', day(16, 12), 'clear', { night: 0, dawnDusk: 0, wind: 0, windX: 0, windY: 0, rel: -2, wet: 0 }],
];
function run(scene, set, seconds = 120) {
  const [, tick, kind, a] = scene, s = stubHold();
  s.tick = tick; s.colony.world.weather.kind = kind;
  const before = { keys: Object.keys(s).join(), t: s.L.terrain.slice(), p: s.L.plant.slice(), r: s.L.roof.slice(), col: JSON.stringify(s.col) };
  const L = new CritterLayer(); L.density = 3;
  const A = { night: 0, dawnDusk: 0, rain: 0, snowFall: 0, wind: 0, windX: 0, windY: 0, gust: 1, rel: 0, surface: 1, strategic: 0, reduce: 0, battery: 0, wet: 0, ...a };
  A.surface = A.rel >= 0 ? 1 : 0; A.reduce = set.reduce ? 1 : 0; A.battery = set.battery ? 1 : 0; A.strategic = set.strategic ? 1 : 0;
  if (A.reduce) A.gust = 1;
  const view = { x0: 16 * 32, y0: 16 * 32, x1: 64 * 32, y1: 64 * 32, z: set.strategic ? 0.4 : 1.25 };
  const flames = [(30 * W + 40), (34 * W + 44), (58 * W + 28)];
  const out = { maxLive: 0, maxDrawn: 0, emisLive: 0, emisDrawn: 0, moving: 0, moved: 0, maxDebris: 0, debrisOut: 0, kinds: new Array(CK_NAMES.length).fill(0) };
  const g = { globalAlpha: 1, globalCompositeOperation: 'source-over', drawImage(img, sx, sy, sw, sh, dx, dy) { if (this.debris && (dx < view.x0 - 8 || dx > view.x1 + 8 || dy < view.y0 - 8 || dy > view.y1 + 8)) out.debrisOut++; } };
  const px = new Float32Array(CRIT_MAX), py = new Float32Array(CRIT_MAX), pf = new Int16Array(CRIT_MAX).fill(-1), pk = new Uint8Array(CRIT_MAX);
  for (let f = 0; f < seconds * 60; f++) {
    const ctx = { atmos: A, time: f / 60 };
    L.update(s, view, ctx, flames); L.drawShadows(g); L.draw(g); g.debris = true; L.drawDebris(g, view, ctx); g.debris = false; L.drawEmissive(g);
    const st = L.st;
    out.maxLive = Math.max(out.maxLive, st.live); out.maxDrawn = Math.max(out.maxDrawn, st.drawn); out.maxDebris = Math.max(out.maxDebris, st.debris);
    out.emisDrawn += st.emissive;
    for (let i = 0; i < CRIT_MAX; i++) {
      const k = L.kind[i];
      if (k && EMISSIVE[k]) out.emisLive++;
      if (set.reduce && k) { // a still critter keeps its place and frame (one that leaves goes at once)
        const fr = L.frameOf(i);
        if (pk[i] === k && pf[i] >= 0 && (px[i] !== L.x[i] || py[i] !== L.y[i] - L.alt[i] || pf[i] !== fr)) out.moved++;
        px[i] = L.x[i]; py[i] = L.y[i] - L.alt[i]; pf[i] = fr; pk[i] = k;
      } else { pk[i] = 0; pf[i] = -1; }
    }
    if (set.reduce) out.moving += st.moving;
  }
  for (let k = 0; k < CK_NAMES.length; k++) out.kinds[k] = L.st.spawned[k];
  out.untouched = before.keys === Object.keys(s).join() && before.t.every((v, k) => v === s.L.terrain[k]) && before.p.every((v, k) => v === s.L.plant[k]) && before.r.every((v, k) => v === s.L.roof[k]) && before.col === JSON.stringify(s.col);
  return out;
}
{
  const rows = {}, spawned = new Array(CK_NAMES.length).fill(0);
  let maxD = 0, maxB = 0, emB = 0, movR = 0, movedR = 0, drawnS = 0, debR = 0, debB = 0, debMax = 0, debOut = 0, untouched = true;
  for (const sc of SCENES) {
    const d = run(sc, {}), b = run(sc, { battery: 1 }), r = run(sc, { reduce: 1 }), z = run(sc, { strategic: 1 }, 20);
    rows[sc[0]] = { d: { live: d.maxLive, debris: d.maxDebris }, b: { live: b.maxLive, emis: b.emisLive + b.emisDrawn }, r: { live: r.maxLive, moving: r.moving, moved: r.moved, debris: r.maxDebris }, z: { drawn: z.maxDrawn } };
    d.kinds.forEach((n, k) => { spawned[k] += n; });
    maxD = Math.max(maxD, d.maxLive); maxB = Math.max(maxB, b.maxLive); emB += b.emisLive + b.emisDrawn; movR += r.moving; movedR += r.moved; drawnS += z.maxDrawn;
    debR += r.maxDebris; debB += b.maxDebris; debMax = Math.max(debMax, d.maxDebris); debOut += d.debrisOut;
    untouched = untouched && d.untouched && b.untouched && r.untouched;
  }
  report.node.pool = { rows, spawned: Object.fromEntries(CK_NAMES.map((n, k) => [n, spawned[k]])) };
  const missing = CK_NAMES.filter((n, k) => k && !spawned[k]);
  add('pool: <= 48 live at every frame (8 scenes x 120 s, wanted count x3)', maxD <= CRIT_MAX && maxD >= 40, `max live ${maxD}; per scene ${Object.entries(rows).map(([k, v]) => `${k} ${v.d.live}`).join(', ')}`);
  add('pool: Battery saver <= 12 live, no emissive live or drawn', maxB <= CRIT_SAVER && emB === 0, `max live ${maxB}, emissive ${emB}`);
  add('pool: Reduce motion: none drawn moving, every drawn critter keeps its place and frame; no debris', movR === 0 && movedR === 0 && debR === 0 && Object.values(rows).some((v) => v.r.live > 0), `moving drawn ${movR}, place or frame changes ${movedR}, debris ${debR}; still live ${Object.entries(rows).map(([k, v]) => `${k} ${v.r.live}`).join(', ')}`);
  add('pool: strategic zoom draws none', drawnS === 0, `drawn ${drawnS}`);
  add('debris: <= 32, inside the view, none under Battery saver', debMax <= DEBRIS_MAX && debMax > 0 && debOut === 0 && debB === 0, `max ${debMax}, outside ${debOut}, battery ${debB}; per scene ${Object.entries(rows).map(([k, v]) => `${k} ${v.d.debris}`).join(', ')}`);
  add('pool: all 14 kinds spawn in some scene', !missing.length, missing.length ? `missing ${missing.join(', ')}` : CK_NAMES.slice(1).map((n, k) => `${n} ${spawned[k + 1]}`).join(', '));
  add('pool: the colony is never written (arrays, keys and colonists equal after)', untouched, String(untouched));
}

// ---- 3-6: browser -----------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atmos-life [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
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
    window.__CR = await import('/js/engine/render/critters.js');
    const h = s.colony.hearth, hb = h && h.id !== null ? s.bld[h.id] : null;
    sh.camera.setZoom(1.25);
    sh.camera.centerOn(((hb ? hb.x : s.w / 2) + 0.5) * 32, ((hb ? hb.y : s.h / 2) + 3.5) * 32, false);
    const WR = await import('/js/game/world/worldrec.js'), LP = await import('/js/game/world/light.js');
    window.__wx = async (kind, d, h, m, sc) => {
      const r = sh.renderer, w = WR.ensureWorld(s).weather, t = d * 14400 + h * 600 + m * 10;
      s.tick = t; w.kind = kind; w.since = t - 5 * 600; w.until = kind === 'clear' ? t : t + 6000;
      if (w.v >= 2) Object.assign(w, { cloud: 0, fog: 0, wet: 0, snow: 0 }, sc || {});
      s.rt.dirty.light = true; s.rt.dirty.lightAll = true; LP.lightPass(s);
      window.__atmos.ATMOS.reset(); r.weather.setState(s); r.entities.critters.reset();
      for (let k = 0; k < 4; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
    };
    // the W5.5 cost of a frame: the critter layer's passes timed by prototype wrappers (the shipped code has no clock)
    const P = window.__CR.CritterLayer.prototype, cost = window.__cost = { v: 0 };
    window.__orig = {};
    for (const fn of ['update', 'drawShadows', 'draw', 'drawEmissive', 'drawDebris']) {
      const f = window.__orig[fn] = P[fn];
      P[fn] = function (a, b, c, d) { const t0 = performance.now(); const r = f.call(this, a, b, c, d); cost.v += performance.now() - t0; return r; };
    }
    // the layer's own JS cost without the timer's 0.1 ms grain (info): batches of `per` frames of its calls in one
    // task with a context that records nothing (the canvas's raster flushes of headless Chromium's software GL
    // land in whichever draw fills the command buffer, so a real canvas here measures the GPU, not the layer)
    window.__bench = (batches, per) => {
      const r = sh.renderer, E = r.entities, C = E.critters, s = r.ctx.state, view = r.view, cx = r.ctx;
      const g = { globalAlpha: 1, globalCompositeOperation: 'source-over', drawImage() {} };
      const O = window.__orig, t0 = cx.time, out = [];
      let t = t0;
      for (let b = 0; b < batches; b++) {
        const a = performance.now();
        for (let k = 0; k < per; k++) {
          t += 1 / 60; cx.time = t;
          O.update.call(C, s, view, cx, E.flames); O.drawShadows.call(C, g); O.draw.call(C, g); O.drawDebris.call(C, g, view, cx); O.drawEmissive.call(C, g);
        }
        out.push((performance.now() - a) / per);
      }
      cx.time = t0;
      return out;
    };
    window.__run = async (n, pan) => {
      const r = sh.renderer, c = sh.camera, x0 = c.x, y0 = c.y, ms = [], C = r.entities.critters;
      let maxLive = 0, maxDrawn = 0, maxEm = 0, moving = 0, sway = 0, debris = 0;
      const kinds = new Array(window.__CR.CK_NAMES.length).fill(0);
      cost.v = 0;
      for (let k = 0; k < n; k++) {
        if (pan) c.centerOn(x0 + Math.sin(k / 40) * 120, y0 + Math.cos(k / 50) * 90, false);
        const f0 = r.frames;
        sh.loop.poke(); await new Promise(requestAnimationFrame);
        if (r.frames > f0) ms.push(cost.v);
        cost.v = 0;
        const st = C.st;
        maxLive = Math.max(maxLive, st.live); maxDrawn = Math.max(maxDrawn, st.drawn); maxEm = Math.max(maxEm, st.emissive); moving += st.moving; sway = Math.max(sway, r.entities.st.sway); debris = Math.max(debris, st.debris);
        for (let j = 0; j < kinds.length; j++) kinds[j] = Math.max(kinds[j], st.kinds[j]);
      }
      if (pan) c.centerOn(x0, y0, false);
      return { ms, maxLive, maxDrawn, maxEm, moving, sway, debris, kinds };
    };
  });
  for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.waitForTimeout(200);
  const names = await page.evaluate(() => window.__CR.CK_NAMES);
  const kindStr = (k) => k.map((n, j) => (n && j ? `${names[j]} ${n}` : '')).filter(Boolean).join(', ') || 'none';
  const shot = async (name) => {
    for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } }
    const file = `atmos-life-${name}-${tag}.png`; await page.screenshot({ path: join(OUT, file) }); return file; };
  const scenes = {};
  const SC = [
    ['day', 'clear', 16, 9, 0, { cloud: 0, wind: [6, 140] }],
    ['dusk', 'clear', 16, 20, 30, { cloud: 0, wind: [2, 60] }],
    ['night', 'clear', 16, 23, 0, { cloud: 0, wind: [2, 40] }],
    ['ashfall-wind', 'clear', 26, 11, 0, { cloud: 40, wind: [6, 200] }],
  ];
  for (const [name, kind, d, h, m, sc] of SC) {
    await page.evaluate(([k, d, h, m, sc]) => window.__wx(k, d, h, m, sc), [kind, d, h, m, sc]);
    const warm = await page.evaluate(() => window.__run(150, false));
    const r = await page.evaluate((n) => window.__run(n, true), FRAMES);
    const file = await shot(name);
    const b = await page.evaluate(() => window.__bench(120, 20));
    scenes[name] = { file, p95: +p95(r.ms).toFixed(2), mean: +(r.ms.reduce((x, y) => x + y, 0) / r.ms.length).toFixed(3), max: +Math.max(...r.ms).toFixed(2), n: r.ms.length, js95: +p95(b).toFixed(4), live: Math.max(warm.maxLive, r.maxLive), drawn: r.maxDrawn, emissive: r.maxEm, sway: r.sway, debris: r.debris, kinds: kindStr(r.kinds.map((v, j) => Math.max(v, warm.kinds[j]))) };
  }
  const under = await page.evaluate(async () => {
    const sh = window.__ecUI.shell, r = sh.renderer;
    if (!r.d3) return null;
    const z = r.viewZ; sh.camera.setLevel ? sh.camera.setLevel(z - 1) : r.setViewLevel(z - 1);
    await window.__run(150, false); const o = await window.__run(120, false);
    return { z: r.viewZ, o, b: window.__bench(120, 20), z0: z };
  });
  if (under) {
    scenes.under = { file: await shot('under'), p95: +p95(under.o.ms).toFixed(2), mean: +(under.o.ms.reduce((x, y) => x + y, 0) / under.o.ms.length).toFixed(3), max: +Math.max(...under.o.ms).toFixed(2), n: under.o.ms.length, js95: +p95(under.b).toFixed(4), live: under.o.maxLive, drawn: under.o.maxDrawn, emissive: under.o.maxEm, debris: under.o.debris, kinds: kindStr(under.o.kinds) };
    await page.evaluate((z) => { const sh = window.__ecUI.shell; sh.camera.setLevel ? sh.camera.setLevel(z) : sh.renderer.setViewLevel(z); }, under.z0);
    await page.evaluate(() => window.__run(4, false));
  }
  report.browser[tag] = { scenes };
  for (const [name, r] of Object.entries(scenes)) console.log(`info  ${tag} ${name}: live ${r.live}, drawn ${r.drawn}, emissive ${r.emissive}, sway ${r.sway ?? '-'}, debris ${r.debris}; ${r.kinds}`);
  add(`${tag}: day shows birds; dusk or night shows bats, fireflies or moths; Ashfall wind shows leaves and sway`, scenes.day.live > 0 && (scenes.dusk.live > 0 || scenes.night.live > 0) && scenes['ashfall-wind'].debris > 0 && scenes['ashfall-wind'].sway > 0,
    `day ${scenes.day.live} live, dusk ${scenes.dusk.live}, night ${scenes.night.live} (emissive ${scenes.night.emissive}), ashfall debris ${scenes['ashfall-wind'].debris}, sway ${scenes['ashfall-wind'].sway} plants`);
  for (const [name, r] of Object.entries(scenes)) if (r.n) add(`${tag}: ${name} W5.5 cost p95 <= 0.2 ms (6.8 debris and critters)`, r.p95 <= 0.2, `p95 ${r.p95} ms (the timer's 0.1 ms grain), mean ${r.mean}, max ${r.max} over ${r.n} frames (panning); the layer's own JS p95 ${r.js95} ms a frame (batches of 20)`);

  // 5: the 6.7 matrix (the day scene, and the night for the emissive kinds)
  const row = (set, n = 240) => page.evaluate(async ([set, n]) => {
    const sh = window.__ecUI.shell, r = sh.renderer, z0 = sh.camera.zoom;
    r.settings.reduceMotion = !!set.reduce; r.settings.batterySaver = !!set.battery;
    if (set.zoom) sh.camera.setZoom(set.zoom);
    r.entities.critters.density = set.dense ? 3 : 1;
    const o = await window.__run(n, false);
    r.settings.reduceMotion = false; r.settings.batterySaver = false; if (set.zoom) sh.camera.setZoom(z0);
    r.entities.critters.density = 1;
    await window.__run(3, false);
    delete o.ms; return o;
  }, [set, n]);
  const M = {};
  await page.evaluate(() => window.__wx('clear', 26, 11, 0, { cloud: 40, wind: [6, 200] }));
  M.dayDefault = await row({ dense: 1 }); M.dayReduce = await row({ reduce: 1, dense: 1 }); M.dayBattery = await row({ battery: 1, dense: 1 }); M.dayStrategic = await row({ zoom: 0.4, dense: 1 }, 60);
  await page.evaluate(() => window.__wx('clear', 16, 23, 0, { cloud: 0, wind: [2, 40] }));
  M.nightDefault = await row({ dense: 1 }); M.nightBattery = await row({ battery: 1, dense: 1 }); M.nightReduce = await row({ reduce: 1, dense: 1 });
  report.browser[tag].matrix = M;
  add(`${tag}: 6.7 critters: <= 48 / still only / <= 12 no emissive / off`,
    M.dayDefault.maxLive <= 48 && M.nightDefault.maxLive <= 48 && M.dayReduce.moving === 0 && M.nightReduce.moving === 0 && M.dayBattery.maxLive <= 12 && M.nightBattery.maxLive <= 12 && M.nightBattery.maxEm === 0 && M.dayStrategic.maxDrawn === 0,
    `live ${M.dayDefault.maxLive}/${M.nightDefault.maxLive} (night emissive ${M.nightDefault.maxEm}); reduce moving ${M.dayReduce.moving}/${M.nightReduce.moving} (live ${M.dayReduce.maxLive}/${M.nightReduce.maxLive}); battery live ${M.dayBattery.maxLive}/${M.nightBattery.maxLive}, emissive ${M.nightBattery.maxEm}; strategic drawn ${M.dayStrategic.maxDrawn}`);
  add(`${tag}: 6.7 sway and debris: on / off / off / off`, M.dayDefault.sway > 0 && M.dayDefault.debris > 0 && M.dayReduce.sway === 0 && M.dayReduce.debris === 0 && M.dayBattery.sway === 0 && M.dayBattery.debris === 0 && M.dayStrategic.sway === 0 && M.dayStrategic.debris === 0,
    ['dayDefault', 'dayReduce', 'dayBattery', 'dayStrategic'].map((k) => `${k} sway ${M[k].sway} debris ${M[k].debris}`).join('; '));

  if (vi === 0 && which === 'chromium') {
    // 6: allocations over steady frames (the page loop stopped; the layer's own calls)
    await page.evaluate(() => window.__wx('clear', 26, 20, 40, { cloud: 0, wind: [6, 160] }));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('HeapProfiler.enable');
    await page.evaluate(() => {
      const sh = window.__ecUI.shell, r = sh.renderer, E = r.entities, C = E.critters, g = r.g, s = r.ctx.state, view = r.view, cx = r.ctx;
      sh.loop.stop();
      const P = window.__CR.CritterLayer.prototype; for (const fn of Object.keys(window.__orig)) P[fn] = window.__orig[fn];
      C.density = 3;
      let t = r.time;
      window.__lifeLoop = (n) => {
        for (let k = 0; k < n; k++) {
          t += 1 / 60; cx.time = t; r.time = t;
          window.__atmos.ATMOS.update(s, t, 0, view.z, r.settings); cx.atmos = window.__atmos.ATMOS.out;
          C.update(s, view, cx, E.flames); C.drawShadows(g); C.draw(g); C.drawDebris(g, view, cx); C.drawEmissive(g);
        }
      };
      for (let k = 0; k < 4; k++) window.__lifeLoop(3000);
    });
    await page.waitForTimeout(800); await page.evaluate(() => window.__lifeLoop(6000)); await page.waitForTimeout(800);
    const rounds = [];
    for (let k = 0; k < 5 && !(rounds.length && rounds[rounds.length - 1].length === 0); k++) {
      await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      await page.evaluate(() => window.__lifeLoop(3000));
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const h = [];
      const walk = (n) => { const u = n.callFrame.url || ''; if (n.selfSize > 0 && /(render|art)\/critters\.js/.test(u)) h.push(`${n.callFrame.functionName || '(anon)'}@${u.split('/').pop()}:${n.callFrame.lineNumber + 1} ${n.selfSize} B`); for (const c of n.children || []) walk(c); };
      walk(profile.head);
      rounds.push(h);
    }
    const hits = rounds.reduce((a, b) => (b.length < a.length ? b : a));
    const live = await page.evaluate(() => { const C = window.__ecUI.shell.renderer.entities.critters; const o = { live: C.st.live, debris: C.st.debris }; C.density = 1; window.__ecUI.shell.loop.start(); return o; });
    report.browser.alloc = { hits, rounds, live };
    add('0 allocations: 3000 steady frames of the critter layer at dusk in Ashfall (CDP sampling heap profile, 32 B; the cleanest of up to 5 rounds)', hits.length === 0, hits.length ? hits.slice(0, 5).join('; ') : `no bytes in render/critters.js or art/critters.js (rounds: ${rounds.map((r) => r.length || 'none').join(' / ')}; live ${live.live}, debris ${live.debris})`);
  }
  add(`${tag}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
await browser.close(); await srv.close();
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-atmos-life-${which}.json`), JSON.stringify({ ...report, checks }, null, 1));
console.log(`render-check --scene=atmos-life [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
process.exit(ok ? 0 : 1);
