// W7.4 underground dressing (EMBERCROWN-WORLD.md 12.9 W7.4 Test and Oracle; 7.2 item 12): cosmetic cavern props
// placed by hash on natural cavern tiles, with no sim state. Owner J; written by D and C, who own what it measures.
// `node tools/render-check.mjs --scene=caverns` runs it.
//   node tools/render-check-caverns.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--port=0]
// Node (render/levelview.js placeDress on tools/lib/bot3.mjs foundFortress holds, seeds 1-3):
//   1. pure: placing every level below the surface twice gives the same props, and stateHash is unchanged;
//   2. by hash: another seed places other props; every prop stands on natural cavern floor (terrain equal to the
//      pristine world's, no built floor, no fluid), so a tile the hold dug carries none;
//   3. all 7 kinds (stalagmite, stalactite, crystal, glowmoss, drip, ember crust, magma bloom) appear across 3 holds.
// Browser (Chromium with iPhone touch emulation, the real game page, a fortress made known on three cavern levels):
//   4. the props draw under the entities (drawn > 0 on each level) and the glowing kinds reach the emissive pass;
//   5. stateHash is unchanged over 120 rendered frames;
//   6. Reduce motion: the view is still (two frames 1.5 s apart are pixel-identical); otherwise the cycling moves;
//   7. cost: drawDress p95 <= 0.2 ms per frame while panning (warm, 20 repeats a frame against the coarse clock; the
//      first pan's slowest frame, which bakes the sprites, <= 8 ms); a re-placement after a terrain write <= 3 ms;
//   8. a contact sheet of every kind x variant x frame (and the glow masks): every cell has pixels;
//   9. no console errors. Screenshots go to tools/out/render/caverns-*.png.
//  10. v0.8 CAV: a contact sheet of the cavern life (every caveAnimalSprite kind x 4 frames, gloom hound and grey bat
//      included), the cavern plants (x 4 stages, puffball and mirebloom included) and the ruin markers (every kind x
//      3 variants, looted too): every cell has pixels; caverns-cav2.png.
// render/index.js calls levels.drawDress itself; the page wraps it only to time it.
// Exit 0 pass, 1 fail, 2 browser unavailable.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, node: {}, browser: {} };
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : 0; };
const KINDS = ['stalagmite', 'stalactite', 'crystal', 'glowmoss', 'drip', 'embercrust', 'magmabloom'];

// ---- node: placement ------------------------------------------------------------------------------------------------
{
  const { foundFortress } = await import('./lib/bot3.mjs');
  const { placeDress } = await import('../js/engine/render/levelview.js');
  const { stateHash } = await import('../js/game/core/state.js');
  const { pristineOf } = await import('../js/game/save/pristine.js');
  const GR = await import('../js/game/core/grid.js');
  const TR = await import('../js/game/world/terrain.js');
  const out = new Int32Array(1 << 16), out2 = new Int32Array(1 << 16);
  const tot = [0, 0, 0, 0, 0, 0, 0];
  let pure = true, hashSame = true, natural = true, differ = false, props = 0, ms = 0, places = 0;
  const firstOf = {};
  for (const seed of [1, 2, 3]) {
    const s = foundFortress(seed), h0 = stateHash(s), pr = pristineOf(s), pter = pr.layers.terrain, { PLANE } = GR;
    const sig = [];
    for (let z = 0; z < s.zS; z++) {
      const t0 = performance.now();
      const n = placeDress(s, z, out); ms += performance.now() - t0; places++;
      const n2 = placeDress(s, z, out2);
      if (n !== n2) pure = false;
      for (let k = 0; k < n; k++) {
        if (out[k] !== out2[k]) pure = false;
        const p = out[k] & 0xffff, i = z * PLANE + p, kind = (out[k] >>> 16) & 15;
        tot[kind]++;
        if (pter[i] !== s.L.terrain[i] || s.L.floor[i] || (s.L.fluid[i] & 7)) natural = false;
        sig.push(z, out[k]);
      }
      props += n;
    }
    firstOf[seed] = sig.slice(0, 400).join(',');
    if (stateHash(s) !== h0) hashSame = false;
    if (seed === 2 && firstOf[2] !== firstOf[1]) differ = true;
    // a dug tile: rock beside a prop is mined; it carries no prop (its pristine terrain is rock)
    if (seed === 1) {
      const z = s.zS - 7, n = placeDress(s, z, out);
      let dug = -1;
      for (let k = 0; k < n && dug < 0; k++) {
        const p = out[k] & 0xffff, i = z * PLANE + p;
        for (const j of [i - 1, i + 1]) if (s.L.terrain[j] === GR.TER.ROCK && dug < 0) { TR.setTerrain(s, j, GR.TER.ROUGH); dug = j; }
      }
      const m = placeDress(s, z, out);
      let on = false;
      for (let k = 0; k < m; k++) if (z * PLANE + (out[k] & 0xffff) === dug) on = true;
      report.node.dug = { dug, on };
      add('a tile the hold dug carries no prop (pristine terrain rock)', dug >= 0 && !on, `dug voxel ${dug}; prop there: ${on}`);
    }
  }
  report.node = { ...report.node, tot, props, msPerLevel: +(ms / places).toFixed(3) };
  add('pure: two placements of every level below the surface agree (3 holds)', pure, `${props} props`);
  add('no sim state: stateHash unchanged after placing every level (3 holds)', hashSame, `hash equal: ${hashSame}`);
  add('by hash: seed 2 places other props than seed 1', differ, `first props differ: ${differ}`);
  add('every prop on natural cavern floor (terrain = pristine, no built floor, no fluid)', natural, `${props} props checked`);
  add('all 7 kinds appear across 3 holds', tot.every((n) => n > 0), KINDS.map((k, i) => `${k} ${tot[i]}`).join(', '));
  add('placement of one level <= 3 ms (node)', ms / places <= 3, `${(ms / places).toFixed(2)} ms mean over ${places} levels`);
}

const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=caverns [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(+arg('port', 0));

for (const [vi, vp] of vps.entries()) {
  const tag = `${vp.w}x${vp.h}`;
  const R = (report.browser[tag] = {});
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + '?debug=1');
  await page.waitForTimeout(400);
  const dismiss = async () => { for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } } };
  const info = await page.evaluate(async () => {
    const s = (await import('/tools/lib/bot3.mjs')).foundFortress(1);
    await (await import('/js/ui/app.js')).enter(s);
    const sh = window.__ecUI.shell, r = sh.renderer;
    sh.ui.speed = 0; sh.loop.timeScale = 0;
    const GR = await import('/js/game/core/grid.js'), TR = await import('/js/game/world/terrain.js'), ST = await import('/js/game/core/state.js');
    const LV = await import('/js/engine/render/levelview.js');
    const { W, H, PLANE } = GR, zS = s.zS;
    // render/index.js calls levels.drawDress after the ground pass; the page wraps it to time it
    window.__hooked = false;
    const LVS = r.levels;
    if (!LVS.__dressWrap) {
      const orig = LVS.drawDress.bind(LVS);
      LVS.__dressWrap = true;
      window.__dress = { n: 0, ms: [] };
      LVS.drawDress = function (g, lv, view, cx) {
        // the browser clock is coarse (0.1 ms): while measuring (__rep > 1) the pass runs REP times on this frame's
        // state and transform and the mean is kept (the repeats overdraw this one frame only)
        const n = window.__rep || 1, t0 = performance.now();
        let out = 0;
        for (let k = 0; k < n; k++) { if (k) LVS.dressSt.glow = 0; out = orig(g, lv, view, cx); }
        window.__dress.ms.push((performance.now() - t0) / n); window.__hooked = true;
        return out;
      };
    }
    // three cavern levels made known; on each the place with the most props in a 12 x 12 window
    const out = new Int32Array(1 << 16), spots = [];
    for (const rel of [-7, -10, -13]) {
      const z = zS + rel;
      for (let p = 0; p < PLANE; p++) TR.setKnown(s, z * PLANE + p, true);
      const n = LV.placeDress(s, z, out), grid = new Int32Array((W >> 3) * (H >> 3));
      for (let k = 0; k < n; k++) { const p = out[k] & 0xffff; grid[(((p / W) | 0) >> 3) * (W >> 3) + ((p % W) >> 3)]++; }
      let best = 0;
      for (let k = 1; k < grid.length; k++) if (grid[k] > grid[best]) best = k;
      spots.push({ rel, z, n, x: (best % (W >> 3)) * 8 + 4, y: ((best / (W >> 3)) | 0) * 8 + 4 });
    }
    window.__spots = spots;
    window.__hash = () => ST.stateHash(s);
    window.__at = async (z, tx, ty, frames = 20) => {
      sh.camera.setLevel(z); sh.camera.setZoom(2); sh.camera.centerOn((tx + 0.5) * 32, (ty + 0.5) * 32, false);
      for (let k = 0; k < frames; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
    };
    window.__frames = async (n, pan) => {
      const c = sh.camera, x0 = c.x, y0 = c.y;
      for (let k = 0; k < n; k++) { if (pan) c.centerOn(x0 + Math.sin(k / 30) * 160, y0 + Math.cos(k / 40) * 120, false); sh.loop.poke(); await new Promise(requestAnimationFrame); }
      c.centerOn(x0, y0, false);
    };
    window.__pix = () => { const cv = r.canvas || document.querySelector('canvas'); const g2 = cv.getContext('2d'); const d = g2.getImageData(0, 0, cv.width, cv.height).data; let h = 2166136261; for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619); return h >>> 0; };
    return { spots, zS };
  });
  R.spots = info.spots;
  await dismiss();
  const h0 = await page.evaluate(() => window.__hash());
  for (const sp of info.spots) {
    await page.evaluate(([z, x, y]) => window.__at(z, x, y), [sp.z, sp.x, sp.y]);
    await dismiss();
    await page.evaluate(() => window.__frames(4, false));
    const st = await page.evaluate(() => ({ ...window.__ecUI.shell.renderer.levels.dressSt, hooked: window.__hooked, emis: 0 }));
    const file = `caverns-${sp.rel}-${tag}.png`;
    await page.screenshot({ path: join(OUT, file) });
    R[`lvl${sp.rel}`] = { ...st, file, placed: sp.n };
    add(`${tag}: level ${sp.rel}: props drawn under the entities (${sp.n} placed on the level)`, st.drawn > 0, `drawn ${st.drawn}, glowing ${st.glow}; ${file}`);
  }
  const glowAny = Object.values(R).some((x) => x && x.glow > 0);
  add(`${tag}: the glowing kinds reach the emissive pass`, glowAny, Object.entries(R).filter(([k]) => k.startsWith('lvl')).map(([k, x]) => `${k} ${x.glow}`).join(', '));
  // cost while panning on the busiest level
  const busy = info.spots.reduce((a, b) => (b.n > a.n ? b : a));
  await page.evaluate(([z, x, y]) => window.__at(z, x, y, 5), [busy.z, busy.x, busy.y]);
  // the first pan bakes the sprites it meets (reported); the second, warm one is measured with 20 repeats
  await page.evaluate(() => { window.__rep = 1; window.__dress.ms.length = 0; });
  await page.evaluate(() => window.__frames(200, true));
  const ms0 = await page.evaluate(() => window.__dress.ms.slice());
  await page.evaluate(() => { window.__rep = 20; window.__dress.ms.length = 0; });
  await page.evaluate(() => window.__frames(200, true));
  const ms = await page.evaluate(() => { window.__rep = 1; return window.__dress.ms.slice(); });
  R.firstPan = { max: +Math.max(...ms0).toFixed(2), p95: +p95(ms0).toFixed(3) };
  add(`${tag}: first pan (baking the props it meets): the slowest frame's dressing <= 8 ms`, Math.max(...ms0) <= 8, `max ${Math.max(...ms0).toFixed(2)} ms, p95 ${p95(ms0).toFixed(2)} ms`);
  R.cost = { p95: +p95(ms).toFixed(3), n: ms.length };
  add(`${tag}: drawDress p95 <= 0.2 ms while panning (warm; the 6.8 effects row) (level ${busy.rel})`, ms.length > 50 && p95(ms) <= 0.15, `p95 ${p95(ms).toFixed(3)} ms over ${ms.length} frames`);
  const rep = await page.evaluate(async () => {
    const r = window.__ecUI.shell.renderer, L = r.levels, v = L.get(r.viewZ), t = [];
    for (let k = 0; k < 10; k++) { L.ver++; const t0 = performance.now(); L.dressOf(v); t.push(performance.now() - t0); }
    t.sort((a, b) => a - b); return t[5];
  });
  R.replace = +rep.toFixed(3);
  add(`${tag}: re-placement after a terrain write <= 3 ms (median of 10)`, rep <= 3, `${rep.toFixed(2)} ms`);
  // reduce motion: still; otherwise cycling (the loop and the HUD are frozen by speed 0; the dressing alone moves)
  const motion = await page.evaluate(async () => {
    const sh = window.__ecUI.shell, r = sh.renderer, set = r.settings, prev = set.reduceMotion;
    const two = async () => {
      for (let k = 0; k < 3; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
      const a = window.__pix(); r.time += 1.5; sh.loop.poke(); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
      return [a, window.__pix()];
    };
    set.reduceMotion = true; const still = await two();
    set.reduceMotion = false;
    // compare dressing frames directly too: the frame chosen at two times
    const live = await two();
    set.reduceMotion = prev;
    return { still: still[0] === still[1], live: live[0] !== live[1] };
  });
  R.motion = motion;
  add(`${tag}: Reduce motion: the cavern view is still (two frames 1.5 s apart identical)`, motion.still, JSON.stringify(motion));
  add(`${tag}: without Reduce motion the cycling moves`, motion.live, JSON.stringify(motion));
  await page.evaluate(() => window.__frames(120, true));
  const h1 = await page.evaluate(() => window.__hash());
  add(`${tag}: stateHash unchanged over the rendered frames`, h0 === h1, `${h0} -> ${h1}`);
  // the contact sheet (once)
  if (vi === 0) {
    const sheet = await page.evaluate(async () => {
      const C = await import('/js/engine/art/caverns.js');
      const div = document.createElement('div');
      div.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#22202e;overflow:auto;padding:8px;color:#f1ead8;font:14px sans-serif';
      const cv = document.createElement('canvas'), Sc = 3, cw = 16 * Sc + 6, ch = 24 * Sc + 6;
      cv.width = cw * 9; cv.height = ch * C.CAVE_DRESS_KINDS.length * 2;
      cv.style.width = cv.width / 2 + 'px';
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      let empty = [], cells = 0;
      const has = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; };
      C.CAVE_DRESS_KINDS.forEach((name, k) => {
        let col = 0;
        for (let v = 0; v < C.CAVE_DRESS_VARIANTS; v++) for (let f = 0; f < C.CAVE_DRESS_FRAMES[k] && col < 9; f++, col++) {
          const sp = C.caveDressSprite(k, v, f); cells++;
          if (!has(sp.c)) empty.push(`${name}/${v}/${f}`);
          g.drawImage(sp.c, col * cw + 3, k * 2 * ch + 3, 16 * Sc, 24 * Sc);
          const gl = C.caveDressGlow(k, v, f);
          if (C.CAVE_DRESS_EMISSIVE[k]) { cells++; if (!gl || !has(gl.c)) empty.push(`${name}/${v}/${f} glow`); else g.drawImage(gl.c, col * cw + 3, (k * 2 + 1) * ch + 3, 16 * Sc, 24 * Sc); }
        }
      });
      div.appendChild(cv); document.body.appendChild(div);
      return { cells, empty };
    });
    await page.screenshot({ path: join(OUT, 'caverns-sheet.png') });
    R.sheet = sheet;
    add('contact sheet: every kind x variant x frame and every glow mask has pixels', sheet.empty.length === 0, `${sheet.cells} cells, empty: ${sheet.empty.join(', ') || 'none'}; caverns-sheet.png`);
    // ---- v0.8 CAV: the cavern life and the ruin markers
    const cav2 = await page.evaluate(async () => {
      const C = await import('/js/engine/art/caverns.js');
      for (const el of document.querySelectorAll('.cav2-sheet')) el.remove();
      const div = document.createElement('div');
      div.className = 'cav2-sheet';
      div.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#22202e;overflow:auto;padding:8px;color:#f1ead8;font:14px sans-serif';
      const Sc = 3, cw = 24 * Sc + 6, ch = 24 * Sc + 6, rows = C.CAVE_ANIMAL_KINDS.length + C.CAVE_PLANT_KINDS.length + C.RUIN_KINDS_ART.length;
      const cv = document.createElement('canvas'); cv.width = cw * 6; cv.height = ch * rows; cv.style.width = cv.width / 2 + 'px';
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
      const has = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; };
      const empty = []; let cells = 0, r = 0;
      const put = (sp, col, name) => { cells++; if (!has(sp.c)) empty.push(name); g.drawImage(sp.c, col * cw + 3, r * ch + 3, sp.w * Sc / 2, sp.h * Sc / 2); };
      for (const k of C.CAVE_ANIMAL_KINDS) { for (let f = 0; f < 4; f++) put(C.caveAnimalSprite(k, f, f === 3), f, `${k}/${f}`); r++; }
      for (const k of C.CAVE_PLANT_KINDS) { for (let st = 0; st < 4; st++) put(C.cavePlantSprite(k, st), st, `${k}/${st}`); r++; }
      for (const k of C.RUIN_KINDS_ART) { for (let v = 0; v < 6; v++) put(C.ruinSprite(k, v), v, `ruin ${k}/${v}`); r++; }
      div.appendChild(cv); document.body.appendChild(div);
      return { cells, empty, kinds: [...C.CAVE_ANIMAL_KINDS, ...C.CAVE_PLANT_KINDS, ...C.RUIN_KINDS_ART] };
    });
    await page.screenshot({ path: join(OUT, 'caverns-cav2.png') });
    R.cav2 = cav2;
    const want = ['gloom_hound', 'grey_bat', 'puffball', 'mirebloom', 'shrine', 'vault', 'barrow', 'camp', 'drowned'];
    add('v0.8 CAV contact sheet: cavern life, plants and ruin markers all have pixels', cav2.empty.length === 0 && want.every((k) => cav2.kinds.includes(k)), `${cav2.cells} cells, empty: ${cav2.empty.join(', ') || 'none'}; caverns-cav2.png`);
  }
  add(`${tag}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
await browser.close();
srv.close();
writeFileSync(join(OUT, 'caverns.json'), JSON.stringify({ report, checks }, null, 1));
const bad = checks.filter((c) => !c.ok);
console.log(`render-check --scene=caverns [${which}]: ${checks.length - bad.length}/${checks.length} checks pass`);
process.exit(bad.length ? 1 : 0);
