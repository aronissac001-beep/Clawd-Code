// W5.9 the atmosphere total (EMBERCROWN-WORLD.md 6.8 "Atmosphere total <= 1.5 ms p95 in the worst weather, inside the
// 8 ms render p95", "Zero allocations per frame"; 10 "Atmosphere render"; 12.7 W5.9 Oracle). Owner J.
// `node tools/render-check.mjs --scene=atmos-total` runs this file (the gate's w5 row).
//   node tools/render-check-atmos-total.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--frames=180] [--rep=8]
// Browser (Chromium with iPhone touch emulation stands in for WebKit), on the real game page, the 6.8 scene set:
//   storm at dusk on a busy surface (the colony bot's day-5 hold, and a fresh 128 x 128 x 20 fortress), a blizzard and
//   fog at dawn (the bot's hold), and a cavern with spores (the fortress's Glowcaps level, rel -6, its densest floor
//   area made known and explored); screenshots of each.
//   1. the atmosphere per frame: every cosmetic atmosphere pass (the director ATMOS.update; the weather layer's ground,
//      update, fire and smoke, sky and rumble passes; the critter layer's update, shadows, bodies, emissive and debris;
//      the glow layer's under and over passes) timed together. The browser clock is coarse (0.1 ms without cross-origin
//      isolation), so while measuring, a hook at the end of the world passes runs all of them REP more times on the
//      frame's own state and transform and adds their mean (those frames overdraw; the screenshots are taken without
//      it). p95 over a panning run of FRAMES frames <= 1.5 ms in every scene (the A15 budget); the desktop gate of 10
//      (0.6 ms) is reported beside it (headless Chromium rasterises in software, so it is info here);
//   2. the render p95: the renderer's own frame time (renderer.lastMs) over a panning run without the hook <= 8 ms;
//   3. 0 allocations per frame: a CDP sampling heap profile (32 B) over 3000 steady frames of the whole renderer frame
//      (renderer.draw, the page loop stopped) in the storm and in the cavern attributes no bytes to the atmosphere
//      modules (render/atmos, weather, critters, glow, fluids, levelview, light; art/fx, critters) at the rate of a
//      per-frame allocation: no site with >= 12 B a frame on average (one heap object is >= 12 B, so a site under that
//      cannot allocate every frame; such sites, a spawn or a twice-a-second pass, are reported); the cleanest of up to
//      5 rounds (a per-frame allocation shows in every round, JIT warm-up fades); bytes elsewhere are reported;
//   4. each scene shows its weather (clouds and rain, snow, fog sheets, spores) and no console errors.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const FRAMES = +arg('frames', 180), REP = +arg('rep', 8);
const BUDGET = 1.5, DESKTOP = 0.6, RENDER = 8;
const ALLOC_FRAMES = 3000, PER_FRAME = 12;
const ATMOS_FILES = /(render\/(atmos|weather|critters|glow|fluids|levelview|light)|art\/(fx|critters))\.js/;
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, budget: { atmosP95: BUDGET, desktop: DESKTOP, renderP95: RENDER }, browser: {} };
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : 0; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atmos-total [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);

// page helpers, installed once the hold is entered: the atmosphere probe, a frame runner, the weather of a scene
const HELPERS = async (rep) => {
  const sh = window.__ecUI.shell, r = sh.renderer;
  sh.ui.speed = 0; sh.loop.timeScale = 0;
  const { ATMOS } = await import('/js/engine/render/atmos.js');
  const { BUS } = await import('/js/game/core/bus.js');
  const WR = await import('/js/game/world/worldrec.js'), LP = await import('/js/game/world/light.js');
  window.__ATMOS = ATMOS;
  const cost = window.__cost = { v: 0 };
  window.__rep = 0;
  // every cosmetic atmosphere pass of one frame, `rep` times on the frame's own state, view and transform
  window.__probe = (g, real, view) => {
    const n = window.__rep;
    if (n < 1) return;
    const W = r.weather, C = r.entities.critters, L = r.glow, cx = r.ctx, s = cx.state, rel = r.d3 ? r.viewZ - (real.zS || 0) : 0;
    const t0 = performance.now();
    for (let k = 0; k < n; k++) {
      ATMOS.update(real, r.time + (k + 1) * 1e-6, rel, view.z, r.settings);
      W.drawGround(g, s, view, cx); W.update(s, r.time); W.drawFire(g, s, view, cx);
      C.update(s, view, cx, r.entities.flames); C.drawShadows(g); C.draw(g); C.drawEmissive(g); C.drawDebris(g, view, cx);
      if (L) { L.drawUnder(g, real, view, r.time); L.drawOver(g, real, s, view, cx); }
      W.drawSky(g, s, view, cx); W.drawRumble(g, s, view, cx);
    }
    cost.v += (performance.now() - t0) / n;
  };
  BUS.draw.overlay.push(window.__probe);
  window.__run = async (n, pan, probe) => {
    const c = sh.camera, x0 = c.x, y0 = c.y, ms = [], fr = [];
    window.__rep = probe ? rep : 0; cost.v = 0;
    for (let k = 0; k < n; k++) {
      if (pan) c.centerOn(x0 + Math.sin(k / 40) * 140, y0 + Math.cos(k / 50) * 100, false);
      const f0 = r.frames;
      sh.loop.poke(); await new Promise(requestAnimationFrame);
      if (r.frames > f0) { ms.push(cost.v); fr.push(r.lastMs); }
      cost.v = 0;
    }
    window.__rep = 0;
    if (pan) c.centerOn(x0, y0, false);
    return { ms, fr };
  };
  // a scene: the weather kind at day d, hour h:m (v2 scalars when the record is v2), the level and the camera
  const WX = await import('/js/game/world/weather.js');
  window.__scene = async (kind, d, h, m, sc, z, tx, ty) => {
    const s = window.__s, rec = WR.ensureWorld(s), t = d * 14400 + h * 600 + m * 10;
    if (rec.weather.v !== 2 && WX.climate2On()) rec.weather = WX.weatherToV2(rec.weather);   // a paused hold: the v1 -> v2 step of its next tick
    const w = rec.weather;
    s.tick = t; w.kind = kind; w.since = t - 5 * 600; w.until = kind === 'clear' ? t : t + 6000;
    if (w.v >= 2) Object.assign(w, { cloud: 0, fog: 0, wet: 0, snow: 0 }, sc || {});
    s.rt.dirty.light = true; s.rt.dirty.lightAll = true; LP.lightPass(s);
    if (r.d3 && typeof z === 'number') sh.camera.setLevel(z);
    sh.camera.setZoom(1.25); sh.camera.centerOn((tx + 0.5) * 32, (ty + 0.5) * 32, false);
    ATMOS.reset(); r.weather.setState(s); r.weather.fl.next = 0; r.entities.critters.reset();
    for (let k = 0; k < 150; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }   // critters spawn, scalars settle
    const W = r.weather.st, C = r.entities.critters.st;
    return { v: w.v, clouds: W.clouds, fog: W.fog, precip: W.precip, snow: W.snow, puddles: W.puddles, live: C.live, spores: C.kinds[11], kinds: Array.from(C.kinds) };
  };
  // the allocation loop: whole renderer frames with the page loop stopped
  window.__drawLoop = (n) => {
    const cam = sh.camera, ui = window.__ui || (window.__ui = {});
    for (let k = 0; k < n; k++) r.draw(window.__s, cam, 1, 1 / 60, ui);
  };
};

const dismiss = async (page) => { for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } } };

async function allocRounds(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await page.evaluate(() => { window.__ecUI.shell.loop.stop(); for (let k = 0; k < 4; k++) window.__drawLoop(600); });
  await page.waitForTimeout(800); await page.evaluate(() => window.__drawLoop(1500)); await page.waitForTimeout(800);
  const rounds = [];
  for (let k = 0; k < 5 && !(rounds.length && rounds[rounds.length - 1].hits.length === 0); k++) {
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await page.evaluate((n) => window.__drawLoop(n), ALLOC_FRAMES);
    const { profile } = await cdp.send('HeapProfiler.stopSampling');
    const atmos = [], other = new Map();
    const walk = (n) => {
      const u = n.callFrame.url || '';
      if (n.selfSize > 0 && /\/js\//.test(u)) {
        const where = `${n.callFrame.functionName || '(anon)'}@${u.split('/js/').pop()}:${n.callFrame.lineNumber + 1}`;
        if (ATMOS_FILES.test(u)) atmos.push([where, n.selfSize]); else other.set(u.split('/js/').pop(), (other.get(u.split('/js/').pop()) || 0) + n.selfSize);
      }
      for (const c of n.children || []) walk(c);
    };
    walk(profile.head);
    const by = new Map(); for (const [w, b] of atmos) by.set(w, (by.get(w) || 0) + b);
    const all = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([w, b]) => `${w} ${b} B (${(b / ALLOC_FRAMES).toFixed(1)} B a frame)`);
    rounds.push({ hits: all.filter((x, i) => [...by.values()].sort((a, b) => b - a)[i] >= PER_FRAME * ALLOC_FRAMES), small: all.filter((x, i) => [...by.values()].sort((a, b) => b - a)[i] < PER_FRAME * ALLOC_FRAMES), other: [...other.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, b]) => `${f} ${b} B`) });
  }
  await page.evaluate(() => window.__ecUI.shell.loop.start());
  await cdp.detach().catch(() => {});
  return rounds.reduce((a, b) => (b.hits.length < a.hits.length ? b : a));
}

for (const [vi, vp] of vps.entries()) {
  const tag = `${vp.w}x${vp.h}`;
  const scenes = {};
  report.browser[tag] = { scenes };
  const holds = [
    // the colony bot's day-5 hold: a busy surface (buildings, stock, colonists at work)
    { id: 'bot', make: async () => {
      (await import('/js/game/core/setup.js')).registerWorld1((await import('/tools/lib/mapgen1.js')).generateWorld);
      const s = await (await import('/tools/lib/bot.mjs')).botColony(1, 5);
      const h = s.colony.hearth, hb = h && h.id !== null ? s.bld[h.id] : null;
      return { s, at: { z: null, x: hb ? hb.x : s.w >> 1, y: (hb ? hb.y : s.h >> 1) + 3 } };
    }, scenes: [
      ['storm-dusk', 'storm', 6, 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }],
      ['blizzard', 'blizzard', 6, 13, 0, { cloud: 235, snow: 240, wind: [2, 230] }],
      ['fog-dawn', 'fog', 6, 6, 30, { cloud: 120, fog: 230, wind: [0, 10] }],
    ] },
    // a fresh fortress (the shipped hold: 128 x 128 x 20): the storm on its surface, and its Glowcaps cavern
    { id: 'fort', make: async () => {
      const s = (await import('/tools/lib/bot3.mjs')).foundFortress(1);
      const { W, PLANE, TER } = await import('/js/game/core/grid.js'), TR = await import('/js/game/world/terrain.js');
      const zS = s.zS || 14, zc = zS - 6, ter = s.L.terrain;
      // the cavern is two levels: its floor is the level below's moss, this level open air over it except at the edges;
      // the densest floor window on -6 (spores need a seen floor tile in view)
      const open = (i) => { const t = ter[i]; return t !== TER.ROCK && t !== TER.VOID && t !== TER.AIR && t !== TER.RAMP_TOP && t !== TER.LAVA; };
      let best = -1, bn = 0;
      for (let y = 6; y < W - 6; y += 3) for (let x = 6; x < W - 6; x += 3) {
        let n = 0; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) n += open(zc * PLANE + (y + dy) * W + x + dx) ? 1 : 0;
        if (n > bn) { bn = n; best = y * W + x; }
      }
      const cx = best % W, cy = (best / W) | 0;
      for (let y = cy - 16; y <= cy + 16; y++) for (let x = cx - 16; x <= cx + 16; x++) if (x >= 0 && y >= 0 && x < W && y < W) { TR.setKnown(s, zc * PLANE + y * W + x, true); TR.setExplored(s, zc * PLANE + y * W + x, true); }
      const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]);
      window.__fort = { zS, zc, cave: [cx, cy], open: bn, hb: [hb.x, hb.y] };
      return { s, at: { z: zS, x: hb.x, y: hb.y + 3 } };
    }, scenes: [
      ['storm-dusk-fortress', 'storm', 6, 20, 10, { cloud: 240, wet: 230, wind: [6, 200] }],
      ['cavern-spores', 'clear', 6, 12, 0, {}, 'cave'],
    ] },
  ];
  for (const H of holds) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.goto(srv.url + '?debug=1&climate=1&air=1');
    await page.waitForTimeout(400);
    const at = await page.evaluate(async (src) => {
      const make = new Function(`return (${src})`)();
      const { s, at } = await make();
      window.__s = s;
      await (await import('/js/ui/app.js')).enter(s);
      return at;
    }, H.make.toString());
    await page.evaluate(HELPERS, REP);
    const F = await page.evaluate(() => window.__fort || null);
    if (F) report.browser[tag].fortress = F;
    await dismiss(page);
    for (const [name, kind, d, h, m, sc, where] of H.scenes) {
      const z = where === 'cave' ? F.zc : at.z, x = where === 'cave' ? F.cave[0] : at.x, y = where === 'cave' ? F.cave[1] : at.y;
      const st = await page.evaluate((a) => window.__scene(...a), [kind, d, h, m, sc, z, x, y]);
      await dismiss(page);
      const a = await page.evaluate((n) => window.__run(n, true, true), FRAMES);
      const b = await page.evaluate((n) => window.__run(n, true, false), FRAMES);
      await page.evaluate(() => window.__run(4, false, false));
      const file = `atmos-total-${name}-${tag}.png`;
      await page.screenshot({ path: join(OUT, file) });
      scenes[name] = { file, st, atmosP95: +p95(a.ms).toFixed(3), atmosMean: +mean(a.ms).toFixed(3), atmosMax: +Math.max(...a.ms).toFixed(3), n: a.ms.length, renderP95: +p95(b.fr).toFixed(2), renderMean: +mean(b.fr).toFixed(2), renderN: b.fr.length };
      const S = scenes[name];
      add(`${tag}: ${name}: the atmosphere p95 <= ${BUDGET} ms (6.8 worst weather; desktop gate ${DESKTOP} ms info: ${S.atmosP95 <= DESKTOP ? 'met' : 'over'})`, S.n >= FRAMES * 0.5 && S.atmosP95 <= BUDGET, `p95 ${S.atmosP95} ms, mean ${S.atmosMean}, max ${S.atmosMax} over ${S.n} frames (REP ${REP}, panning)`);
      add(`${tag}: ${name}: render p95 <= ${RENDER} ms`, S.renderN >= FRAMES * 0.5 && S.renderP95 <= RENDER, `p95 ${S.renderP95} ms, mean ${S.renderMean} over ${S.renderN} frames`);
      const shows = kind === 'storm' ? st.clouds > 0 && st.precip > 0 : kind === 'blizzard' ? st.precip > 0 && st.snow > 0 : kind === 'fog' ? st.fog > 0 : st.spores > 0;
      add(`${tag}: ${name}: shows its weather`, shows, `clouds ${st.clouds}, fog ${st.fog}, precip ${st.precip}, snow ${st.snow}, puddles ${st.puddles}; critters ${st.live} (spores ${st.spores})`);
      if (vi === 0 && which === 'chromium' && (name === 'storm-dusk' || name === 'cavern-spores')) {
        const al = await allocRounds(ctx, page);
        scenes[name].alloc = al;
        add(`${tag}: ${name}: 0 allocations per frame in the atmosphere modules (${ALLOC_FRAMES} whole frames, CDP sampling 32 B, no site >= ${PER_FRAME} B a frame, cleanest of up to 5)`, al.hits.length === 0,
          `${al.hits.length ? al.hits.slice(0, 5).join('; ') : 'none'}; under the per-frame rate: ${al.small.slice(0, 4).join('; ') || 'none'}; elsewhere: ${al.other.join(', ') || 'none'}`);
      }
    }
    add(`${tag}: ${H.id}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
    await ctx.close();
  }
}
await browser.close(); await srv.close();
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-atmos-total-${which}.json`), JSON.stringify({ ...report, checks }, null, 1));
console.log(`render-check --scene=atmos-total [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
process.exit(ok ? 0 : 1);
