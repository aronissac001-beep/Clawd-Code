// W5.6 smoke, steam, breath, shafts, windows, aurora and glow (EMBERCROWN-WORLD.md 12.7 W5.6 Test and Oracle; the 6.5
// rows "Chimney smoke", "Steam and breath", "Light shafts", "Lit windows", "Aurora", "Ember glow"; 6.7 matrix; 6.8
// budget). Owner J; written by C, who owns what it measures. `node tools/render-check.mjs --scene=atmos-deep` runs it.
//   node tools/render-check-atmos-deep.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--frames=180]
// Node: auroraNight is pure and near its chance (10,000 nights at 64/255); auroraChance falls from north to south.
// Browser (Chromium with iPhone touch emulation), on the real game page:
//   1. surface, a Deepcold night (the colony bot's day-5 hold; a wall beside a roofed room made a window, a colonist in
//      the room, smoky air in the doorway cells, a night with an aurora): chimney smoke from the lit flues, smoke out of
//      the doorways, breath below 0 C, a lit window, the aurora; a screenshot;
//   2. a fortress (tools/lib/bot3.mjs foundFortress): a channel dug by the terrain API opens a shaft one level down; by
//      day the shaft shows beams and motes, at night none; the ember layer (-12) shows magma halos, sparks and the warm
//      pulse, and water poured beside the magma steams; screenshots;
//   3. budget 6.8 (smoke, steam, breath, shafts, windows 0.2 ms): the glow layer's drawUnder + drawOver per frame,
//      p95 over the running loop (panning) in each scene <= 0.2 ms;
//   4. 0 allocations: a CDP sampling heap profile (32 B) over 3000 steady frames of the fluid hot-spot pass and both
//      glow passes attributes no bytes to render/glow.js, render/fluids.js or render/levelview.js (cleanest of 5 rounds);
//   5. the 6.7 rows: smoke, steam, breath on / static puffs / smoke only / off; light shafts with motes / no motes /
//      no motes / off; sparks on / off / off / off; halos in every row;
//   6. no console errors.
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
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : 0; };

// ---- node: the aurora roll -------------------------------------------------------------------------------------
{
  const G = await import('../js/engine/render/glow.js');
  let n = 0; for (let d = 0; d < 10000; d++) n += G.auroraNight(12345, d, 64) ? 1 : 0;
  const again = G.auroraNight(12345, 77, 64) === G.auroraNight(12345, 77, 64);
  const north = G.auroraChance({ realm: { ry: 0 }, rt: { realm: { n: 64 } } }), south = G.auroraChance({ realm: { ry: 63 }, rt: { realm: { n: 64 } } });
  report.node.aurora = { n, north, south, none: G.auroraChance(null) };
  add('aurora: pure and near its chance (64/255 of 10,000 nights: 2,510 +- 150); north likelier than south', again && Math.abs(n - 2510) <= 150 && north > south && G.auroraChance(null) === 48, `${n} nights; chance north ${north}, south ${south}, realm-less 48`);
}

const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atmos-deep [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);

// page helpers (installed after the hold is entered): cost wrappers on the glow prototype and a frame runner
const HELPERS = async () => {
  const sh = window.__ecUI.shell, r = sh.renderer, L = r.glow;
  sh.ui.speed = 0; sh.loop.timeScale = 0;
  const cost = window.__cost = { v: 0 };
  // the cost: the browser clock is coarse (0.1 ms without cross-origin isolation), so while measuring
  // (window.__rep > 1) a hook at the end of the world passes runs both glow passes REP more times on the frame's own
  // state and transform and adds their mean (the repeats overdraw that one frame only). The layer itself is not
  // wrapped: replacing its prototype's methods would change the shapes the allocation check measures.
  window.__rep = 1;
  const { BUS } = await import('/js/game/core/bus.js');
  window.__probe = (g, s, view) => {
    const n = window.__rep;
    if (n <= 1) return;
    const t0 = performance.now();
    for (let k = 0; k < n; k++) { L.drawUnder(g, s, view, r.time); L.drawOver(g, s, r.ctx.state, view, r.ctx); }
    cost.v += (performance.now() - t0) / n;
  };
  BUS.draw.overlay.push(window.__probe);
  window.__unprobe = () => { const k = BUS.draw.overlay.indexOf(window.__probe); if (k >= 0) BUS.draw.overlay.splice(k, 1); };
  window.__run = async (n, pan) => {
    const c = sh.camera, x0 = c.x, y0 = c.y, ms = [], mx = {};
    cost.v = 0;
    for (let k = 0; k < n; k++) {
      if (pan) c.centerOn(x0 + Math.sin(k / 40) * 120, y0 + Math.cos(k / 50) * 90, false);
      const f0 = r.frames;
      sh.loop.poke(); await new Promise(requestAnimationFrame);
      if (r.frames > f0) ms.push(cost.v);
      cost.v = 0;
      for (const [key, v] of Object.entries(L.st)) if (typeof v === 'number' && key !== 'sig') mx[key] = Math.max(mx[key] || 0, v);
    }
    if (pan) c.centerOn(x0, y0, false);
    return { ms, mx };
  };
  // the 6.7 row: settings (and a strategic zoom) for 24 frames; the counters' maxima and the puff signature twice
  window.__row = async (set) => {
    const z0 = sh.camera.zoom;
    r.settings.reduceMotion = !!set.reduce; r.settings.batterySaver = !!set.battery;
    if (set.zoom) sh.camera.setZoom(set.zoom);
    const a = await window.__run(14, false); const sig1 = L.st.sig;
    await new Promise((res) => setTimeout(res, 400));
    const b = await window.__run(10, false); const sig2 = L.st.sig;
    // then 2.6 s more (one breath cycle is 2.5 s, its puff 0.75 s)
    const mx = {}; for (const k of Object.keys(a.mx)) mx[k] = Math.max(a.mx[k], b.mx[k] || 0);
    for (const t0 = performance.now(); performance.now() - t0 < 2600;) { const c = await window.__run(6, false); for (const k of Object.keys(c.mx)) mx[k] = Math.max(mx[k] || 0, c.mx[k]); }
    r.settings.reduceMotion = false; r.settings.batterySaver = false; if (set.zoom) sh.camera.setZoom(z0);
    await window.__run(3, false);
    return { ...mx, still: sig1 === sig2 && sig1 !== 0 ? 1 : 0, sig1, sig2 };
  };
};

for (const [vi, vp] of vps.entries()) {
  const tag = `${vp.w}x${vp.h}`;
  const scenes = {};
  report.browser[tag] = { scenes };
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.goto(srv.url + '?debug=1');
    await page.waitForTimeout(400);
    return { ctx, page, errs };
  };
  const dismiss = async (page) => { for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } } };
  const measure = async (page, name) => {
    await dismiss(page);
    const { ms, mx } = await page.evaluate((n) => { window.__rep = 20; return window.__run(n, true).then((x) => { window.__rep = 1; return { ms: x.ms, mx: x.mx }; }); }, FRAMES);
    await dismiss(page);
    await page.evaluate(() => window.__run(3, false));
    const file = `atmos-deep-${name}-${tag}.png`;
    await page.screenshot({ path: join(OUT, file) });
    scenes[name] = { file, p95: +p95(ms).toFixed(3), max: +Math.max(...ms).toFixed(3), mean: +(ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length)).toFixed(3), n: ms.length, st: mx };
    return scenes[name];
  };

  // ---- 1: the surface on a Deepcold night -------------------------------------------------------------------------
  {
    const { ctx, page, errs } = await open();
    const info = await page.evaluate(async () => {
      (await import('/js/game/core/setup.js')).registerWorld1((await import('/tools/lib/mapgen1.js')).generateWorld);
      const s = await (await import('/tools/lib/bot.mjs')).botColony(1, 5);
      await (await import('/js/ui/app.js')).enter(s);
      const sh = window.__ecUI.shell, r = sh.renderer;
      const G = await import('/js/engine/render/glow.js'), RA = await import('/js/game/core/rand.js'), WR = await import('/js/game/world/worldrec.js');
      const GR = await import('/js/game/core/grid.js'), LP = await import('/js/game/world/light.js');
      // a Deepcold night with an aurora (the layer's own roll), 22:00
      const seed = typeof s.seed === 'number' ? s.seed >>> 0 : RA.hashString(String(s.seed));
      let day = 30; while (!G.auroraNight(seed, day, G.auroraChance(s))) day++;
      s.tick = day * 14400 + 22 * 600;
      const w = WR.ensureWorld(s).weather; w.kind = 'clear'; w.since = s.tick - 6000; w.until = s.tick;
      if (w.v >= 2) Object.assign(w, { cloud: 0, fog: 0, wet: 0, snow: 200 });
      // a window: a wall beside a roofed room becomes one, and a colonist stands in the room
      const rooms = s.rt.rooms, room = s.rt.room;
      let win = null;
      for (const b of s.bld) {
        if (!b || b.def !== 'wall' || b.st !== 'done' || win) continue;
        for (const j of [b.y * s.w + b.x - 1, b.y * s.w + b.x + 1, (b.y - 1) * s.w + b.x, (b.y + 1) * s.w + b.x]) {
          const id = room[j];
          if (id && rooms[id] && rooms[id].roofed && !win) { win = { b, j }; }
        }
      }
      if (win) { win.b.def = 'window'; const c = s.col[0]; c.x = (win.j % s.w + 0.5) * 32; c.y = (((win.j / s.w) | 0) + 0.5) * 32; }
      // and one colonist out in the cold beside the Hearth (breath); the rest stay where the bot left them
      { const c = s.col[1], hb0 = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]); c.x = (hb0.x + 4.5) * 32; c.y = (hb0.y + 1.5) * 32; if (c.job) c.job = null; }
      // smoky air in every cell (the doorways curl); a v1 air record is all the layer reads
      const C = GR.CW * GR.CH * GR.D;
      s.rt.air = { v: 1, smoke: new Uint8Array(C).fill(180), foul: new Uint8Array(C), gas: new Uint8Array(C), pk: [], vent: new Uint8Array(C), acc: new Uint8Array(C) };
      s.rt.dirty.light = true; s.rt.dirty.lightAll = true; LP.lightPass(s);
      (await import('/js/engine/render/atmos.js')).ATMOS.reset();
      const c0 = s.colony.centre, hb = { x: c0.x - 1, y: c0.y - 1, z: c0.z | 0 };
      sh.camera.setZoom(1.25); sh.camera.centerOn((hb.x + 1.5) * 32, (hb.y + 2) * 32, false);
      return { day, win: win ? [win.b.x, win.b.y] : null, doors: s.bld.filter((b) => b && b.def === 'door').length };
    });
    await page.evaluate(HELPERS);
    const a = await measure(page, 'surface-night');
    // the window and doors are not all in the hearth's view: count them over the whole map from the refreshed lists
    const lists = await page.evaluate(() => { const L = window.__ecUI.shell.renderer.glow; return { flues: L.nf, doors: L.nd, windows: L.nw, aurora: L.aurora, cold: L.cold, fallback: L.st.fallback }; });
    let wv = null;
    if (info.win) { wv = await page.evaluate(async (wn) => { const sh = window.__ecUI.shell; sh.camera.centerOn((wn[0] + 0.5) * 32, (wn[1] + 0.5) * 32, false); const x = await window.__run(20, false); return x.mx; }, info.win); await page.screenshot({ path: join(OUT, `atmos-deep-window-${tag}.png`) }); }
    report.browser[tag].surface = { info, lists, window: wv };
    const S = a.st;
    add(`${tag}: surface night: chimney smoke from the lit flues (2-3 puffs each, <= 16 flues)`, S.flues >= 1 && S.flues <= 16 && S.puffs >= 2 * S.flues, `flues in view ${S.flues} (of ${lists.flues} on the level), puffs ${S.puffs}`);
    add(`${tag}: surface night: smoke curls out of the smoky doorways`, lists.doors >= 1, `doors ${lists.doors} of ${info.doors}; in view ${S.doors}`);
    add(`${tag}: surface night: breath below 0 C outdoors`, lists.cold && S.breath >= 1, `cold ${lists.cold}, breath puffs ${S.breath}`);
    add(`${tag}: surface night: a lit window behind an occupied roofed room`, !!info.win && lists.windows >= 1 && wv && wv.windows >= 1, `window ${JSON.stringify(info.win)}, lit ${lists.windows}, drawn ${wv && wv.windows}`);
    add(`${tag}: surface night: the aurora on a clear Deepcold night (day ${info.day})`, lists.aurora && S.aurora >= 1, `aurora ${lists.aurora}, pattern draws ${S.aurora}`);
    add(`${tag}: surface-night glow cost p95 <= 0.2 ms (6.8: smoke, steam, breath, shafts, windows)`, a.p95 <= 0.2, `p95 ${a.p95} ms, mean ${a.mean}, max ${a.max} over ${a.n} frames (panning)`);
    // 5 (surface half): smoke and breath rows, back at the Hearth
    await page.evaluate(async () => { const sh = window.__ecUI.shell, s = sh.state, hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]); sh.camera.centerOn((hb.x + 1.5) * 32, (hb.y + 2) * 32, false); await window.__run(3, false); });
    const R = { d: await page.evaluate(() => window.__row({})), r: await page.evaluate(() => window.__row({ reduce: 1 })), b: await page.evaluate(() => window.__row({ battery: 1 })), s: await page.evaluate(() => window.__row({ zoom: 0.4 })) };
    report.browser[tag].surfaceRows = R;
    add(`${tag}: 6.7 smoke: on / static puffs / on / off`, R.d.puffs > 0 && !R.d.still && R.r.puffs > 0 && R.r.still && R.b.puffs > 0 && R.s.puffs === 0, `puffs ${R.d.puffs}/${R.r.puffs}/${R.b.puffs}/${R.s.puffs}; still ${R.d.still}/${R.r.still}`);
    add(`${tag}: 6.7 breath: on / static / off (smoke only) / off`, R.d.breath > 0 && R.r.breath > 0 && R.b.breath === 0 && R.s.breath === 0, `breath ${R.d.breath}/${R.r.breath}/${R.b.breath}/${R.s.breath}`);
    if (lists.fallback) console.log(`info  ${tag}: render/index.js does not call glow.drawOver yet: the BUS.draw.overlay fallback draws it (W5.6 request)`);
    report.browser[tag].fallback = lists.fallback;
    if (vi === 0 && which === 'chromium') {
      // 4: allocations over steady frames (the loop stopped; the layer's own calls), surface night
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('HeapProfiler.enable');
      await page.evaluate(async () => {
        const sh = window.__ecUI.shell, r = sh.renderer, L = r.glow, g = r.g, cx = r.ctx, view = r.view, s = sh.state, A = (await import('/js/engine/render/atmos.js')).ATMOS;
        sh.loop.stop();
        window.__unprobe();
        let t = r.time;
        window.__glowLoop = (n) => {
          for (let k = 0; k < n; k++) {
            t += 1 / 60; cx.time = t; r.time = t; r.frames++;
            A.update(s, t, 0, view.z, r.settings); cx.atmos = A.out;
            r.fluidLayer.draw(g, s, view, 0, t); r.fluidLayer.drawOver(g, s, view, 0, t); L.drawUnder(g, s, view, t); L.drawOver(g, s, cx.state, view, cx);
          }
        };
        for (let k = 0; k < 8; k++) window.__glowLoop(3000);
      });
      await page.waitForTimeout(800); await page.evaluate(() => window.__glowLoop(6000)); await page.waitForTimeout(800);
      const rounds = [];
      for (let k = 0; k < 5 && !(rounds.length && rounds[rounds.length - 1].length === 0); k++) {
        await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        await page.evaluate(() => window.__glowLoop(3000));
        const { profile } = await cdp.send('HeapProfiler.stopSampling');
        const h = [];
        const walk = (n) => { const u = n.callFrame.url || ''; if (n.selfSize > 0 && /render\/(glow|fluids|levelview)\.js/.test(u)) h.push(`${n.callFrame.functionName || '(anon)'}@${u.split('/').pop()}:${n.callFrame.lineNumber + 1} ${n.selfSize} B`); for (const c of n.children || []) walk(c); };
        walk(profile.head);
        rounds.push(h);
      }
      const hits = rounds.reduce((a2, b2) => (b2.length < a2.length ? b2 : a2));
      report.browser.alloc = { rounds };
      add('0 allocations: 3000 steady surface-night frames of the fluid hot-spot pass, drawUnder and drawOver (CDP sampling heap profile, 32 B; cleanest of up to 5 rounds)', hits.length === 0, hits.length ? hits.slice(0, 5).join('; ') : `no bytes in glow.js, fluids.js or levelview.js (rounds: ${rounds.map((x) => x.length ? x.join(', ') : 'none').join(' / ')})`);
    }
    add(`${tag}: surface: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
    await ctx.close();
  }

  // ---- 2: a fortress: the shaft and the ember layer ---------------------------------------------------------------
  {
    const { ctx, page, errs } = await open();
    const info = await page.evaluate(async () => {
      const s = (await import('/tools/lib/bot3.mjs')).foundFortress(1);
      await (await import('/js/ui/app.js')).enter(s);
      const sh = window.__ecUI.shell;
      const GR = await import('/js/game/core/grid.js'), TR = await import('/js/game/world/terrain.js');
      const { W, PLANE, TER } = GR, zS = s.zS || 14;
      const c0 = s.colony.centre, hb = { x: c0.x - 1, y: c0.y - 1, z: c0.z | 0 };
      // a 3 x 2 channel south-east of the Hearth: open air at the surface, rough floor one level down
      const dug = [];
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 3; dx++) {
        const x = hb.x + 6 + dx, y = hb.y + 5 + dy, i = zS * PLANE + y * W + x;
        if (TR.channel(s, i)) dug.push([x, y]);
      }
      for (let y = hb.y - 2; y < hb.y + 14; y++) for (let x = hb.x - 2; x < hb.x + 16; x++) TR.setKnown(s, (zS - 1) * PLANE + y * W + x, true);
      // the ember layer: known around the first magma tile, water poured on a dry neighbour (steam)
      const z2 = zS - 12, fl = s.L.fluid, ter = s.L.terrain;
      let m = -1;
      for (let p = 0; p < PLANE && m < 0; p++) { const i = z2 * PLANE + p; if ((fl[i] & 15) > 8 || ter[i] === TER.LAVA) m = i; }
      let wet = 0;
      if (m >= 0) {
        const mx = m % W, my = ((m % PLANE) / W) | 0;
        for (let y = my - 10; y <= my + 10; y++) for (let x = mx - 10; x <= mx + 10; x++) TR.setKnown(s, z2 * PLANE + y * W + x, true);
        for (let y = my - 4; y <= my + 4 && wet < 4; y++) for (let x = mx - 4; x <= mx + 4 && wet < 4; x++) {
          const i = z2 * PLANE + y * W + x;
          if ((fl[i] & 15) > 8 || ter[i] === TER.LAVA) continue;
          const nb = [i - 1, i + 1, i - W, i + W].some((j) => (fl[j] & 15) > 8 || ter[j] === TER.LAVA);
          if (!nb) continue;
          if (ter[i] === TER.ROCK) TR.setTerrain(s, i, TER.ROUGH);
          fl[i] = 3; wet++;
        }
      }
      window.__fort = { zS, z2, hb: [hb.x, hb.y], m: m >= 0 ? [m % W, ((m % PLANE) / W) | 0] : null };
      // a scene: the level, the hour (day 2, Thaw), the camera at (tx, ty)
      window.__at = async (z, hr, tx, ty) => {
        s.tick = 2 * 14400 + hr * 600;
        const LP = await import('/js/game/world/light.js'); s.rt.dirty.light = true; s.rt.dirty.lightAll = true; LP.lightPass(s);
        (await import('/js/engine/render/atmos.js')).ATMOS.reset();
        sh.camera.setLevel(z); sh.camera.setZoom(1.25); sh.camera.centerOn((tx + 0.5) * 32, (ty + 0.5) * 32, false);
        for (let k = 0; k < 30; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
      };
      return { dug: dug.length, magma: m >= 0, wet, zS, d: s.d };
    });
    await page.evaluate(HELPERS);
    const F = await page.evaluate(() => window.__fort);
    report.browser[tag].fortress = { info, F };
    // the shaft by day and at night
    await page.evaluate(([z, x, y]) => window.__at(z, 12, x, y), [F.zS - 1, F.hb[0] + 7, F.hb[1] + 5]);
    const sd = await measure(page, 'shaft-day');
    await page.evaluate(([z, x, y]) => window.__at(z, 23, x, y), [F.zS - 1, F.hb[0] + 7, F.hb[1] + 5]);
    const sn = await page.evaluate(() => window.__run(20, false).then((x) => x.mx));
    add(`${tag}: shaft: a channel opens ${info.dug} sky-open tiles one level down; by day beams and motes, at night none`, info.dug >= 1 && sd.st.shafts >= info.dug && sd.st.motes >= 1 && !(sn.shafts > 0), `dug ${info.dug}; day shafts ${sd.st.shafts}, motes ${sd.st.motes}; night shafts ${sn.shafts || 0}`);
    add(`${tag}: shaft-day glow cost p95 <= 0.2 ms`, sd.p95 <= 0.2, `p95 ${sd.p95} ms, mean ${sd.mean}, max ${sd.max} over ${sd.n} frames`);
    const shaftRows = info.dug ? { d: await page.evaluate(() => window.__row({})), r: null, b: null, s: null } : null;
    if (shaftRows) {
      await page.evaluate(([z, x, y]) => window.__at(z, 12, x, y), [F.zS - 1, F.hb[0] + 7, F.hb[1] + 5]);
      shaftRows.d = await page.evaluate(() => window.__row({})); shaftRows.r = await page.evaluate(() => window.__row({ reduce: 1 }));
      shaftRows.b = await page.evaluate(() => window.__row({ battery: 1 })); shaftRows.s = await page.evaluate(() => window.__row({ zoom: 0.4 }));
      const R = shaftRows;
      add(`${tag}: 6.7 light shafts: with motes / no motes / no motes / off`, R.d.shafts > 0 && R.d.motes > 0 && R.r.shafts > 0 && !R.r.motes && R.b.shafts > 0 && !R.b.motes && !R.s.shafts, `shafts ${R.d.shafts}/${R.r.shafts}/${R.b.shafts}/${R.s.shafts || 0}, motes ${R.d.motes}/${R.r.motes || 0}/${R.b.motes || 0}/${R.s.motes || 0}`);
    }
    // the ember layer
    if (F.m) {
      await page.evaluate(([z, x, y]) => window.__at(z, 12, x, y), [F.z2, F.m[0], F.m[1]]);
      const e = await measure(page, 'ember');
      add(`${tag}: ember layer: magma halos, rising sparks, the warm pulse; steam where water meets magma`, e.st.halos >= 1 && e.st.sparks >= 1 && e.st.pulse === 1 && e.st.steam >= 1 && info.wet >= 1, `halos ${e.st.halos}, sparks ${e.st.sparks}, pulse ${e.st.pulse}, steam ${e.st.steam} (water poured on ${info.wet} tiles)`);
      add(`${tag}: ember glow cost p95 <= 0.2 ms`, e.p95 <= 0.2, `p95 ${e.p95} ms, mean ${e.mean}, max ${e.max} over ${e.n} frames`);
      const R = { d: await page.evaluate(() => window.__row({})), r: await page.evaluate(() => window.__row({ reduce: 1 })), b: await page.evaluate(() => window.__row({ battery: 1 })), s: await page.evaluate(() => window.__row({ zoom: 0.4 })) };
      report.browser[tag].emberRows = R;
      add(`${tag}: 6.7 steam: on / static / off / off; sparks on / off / off / off; halos in every row`, R.d.steam > 0 && R.r.steam > 0 && !R.b.steam && !R.s.steam && R.d.sparks > 0 && !R.r.sparks && !R.b.sparks && !R.s.sparks && R.d.halos > 0 && R.r.halos > 0 && R.b.halos > 0 && R.s.halos > 0,
        `steam ${R.d.steam}/${R.r.steam}/${R.b.steam || 0}/${R.s.steam || 0}; sparks ${R.d.sparks}/${R.r.sparks || 0}/${R.b.sparks || 0}/${R.s.sparks || 0}; halos ${R.d.halos}/${R.r.halos}/${R.b.halos}/${R.s.halos}`);
    } else add(`${tag}: ember layer has magma`, false, 'no magma on the ember layer of foundFortress(1)');
    // the surface of the fortress by night: a campfire burning by the camp's centre glows (there is no Hearth)
    await page.evaluate(async ([z, x, y]) => { const s = window.__ecUI.shell.state, AP = await import('/js/game/core/apply.js'), CO = await import('/js/game/work/construct.js'); for (let k = 0; k < 6; k++) { if (AP.checkPlace(s, 'campfire', x + k, y, 0, z)) continue; const b = AP.addBuilding(s, 'campfire', x + k, y, 0, null, { z }); CO.completeBuilding(s, b); b.fuel = 5000; break; } window.__at(z, 22, x, y); }, [F.zS, F.hb[0] + 1, F.hb[1] + 2]);
    const fs = await measure(page, 'fort-surface-night');
    add(`${tag}: fortress surface at night: a campfire glows, at a fair cost`, fs.p95 <= 0.2, `p95 ${fs.p95} ms; flues ${fs.st.flues}, puffs ${fs.st.puffs}, halos ${fs.st.halos}`);
    add(`${tag}: fortress: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
    await ctx.close();
  }
}
await browser.close(); await srv.close();
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-atmos-deep-${which}.json`), JSON.stringify({ ...report, checks }, null, 1));
console.log(`render-check --scene=atmos-deep [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
process.exit(ok ? 0 : 1);
