// W2.5 world map atlas and biome ground sets (EMBERCROWN-WORLD.md 12.4 W2.5 Test and Oracle). Owner J; written
// by C and D, who own what it measures. `node tools/render-check.mjs --scene=atlas,biomes` runs this file
// (either scene alone with --scene=atlas or --scene=biomes).
//   node tools/render-check-atlas.mjs [--browser=chromium|webkit] [--scene=atlas,biomes] [--vp=390x664@3,844x335@3]
// atlas (the world map rows of section 10, desktop gates):
//   1. bake: the atlas of each fixture world (seeds 1-3 Standard, 1 Small, 1 Large) bakes in < 30 ms (median of 3);
//   2. the 10 layers (Atlas ... Rock): each layer switch rebakes in < 30 ms;
//   3. frame: a pan and pinch sweep from fit to 8x at each viewport draws in < 1.5 ms p95 (drawAtlas time);
//   4. memory: atlas + one layer canvas <= 2 MB (the 6 MB row: atlas 1 MB, one layer 1 MB); 0 after release;
//   5. every pixel of the atlas and of every layer is a colour of the palette or of the map's own land and water ramps; the same seed bakes the same pixels;
//   6. borders, roads, site icons, the selection frame and the loupe draw without error (a synthetic settled world).
// biomes:
//   7. the contact sheet `?debug=1&scene=art` reports 0 errors, and the atlas art samples (every biome ground
//      set, the glyphs, the site icons, the layer ramps, the cloud tile) mount on it without error;
//   8. each of the 8 new ground sets repaints its terrains (every repainted tile differs from the default),
//      every ground tile is calm (close tones), and holds with no world (or a biome of today) keep the default set.
// city (C7.8, `--scene=atlas,city`): 9. see the city section below.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const scenes = new Set(arg('scene', 'atlas,biomes').split(','));
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };

const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atlas [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const report = { engine: which, atlas: {}, biomes: {}, city: {} };

async function pageAt(vp, path = 'js/engine/render/atlas.js') { // any same-origin document: the checks import modules into it
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + path);
  if (path.endsWith('.js')) await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#15131c"></body>');
  return { ctx, page, errs };
}

// ---- atlas ---------------------------------------------------------------------------------------------
if (scenes.has('atlas')) {
  const { ctx, page, errs } = await pageAt(vps[0]);
  const res = await page.evaluate(async () => {
    const A = await import('/js/engine/render/atlas.js'), Art = await import('/js/engine/art/atlas.js'), P = await import('/js/engine/art/palette.js');
    const { buildRealm } = await import('/js/game/realm/gen.js');
    // the colours the map may use: the palette, its Kindled twins (glyphs), the biome ramps and water, the layer stops in shade
    const { KPAL } = await import('/js/engine/art/kindled.js');
    const own = [...Object.values(P.PAL), ...Object.values(KPAL), ...Art.ATLAS_WATER, ...Object.values(Art.ATLAS_BIOME).flatMap((b) => b.r), ...Object.values(P.PAL).map(Art.duskOf)];
    const pal = new Set(own.map((h) => { const [r, g, b] = P.rgbOf(h); return (r << 16) | (g << 8) | b; }));
    const scan = (cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let bad = 0, h = 0x811c9dc5, first = null;
      for (let o = 0; o < d.length; o += 4) {
        const v = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
        if (d[o + 3] !== 255 || !pal.has(v)) { bad++; if (!first) first = `${(o / 4) % cv.width},${Math.floor(o / 4 / cv.width)}=${d[o]},${d[o + 1]},${d[o + 2]},${d[o + 3]}`; }
        h = Math.imul(h ^ v, 0x01000193);
      }
      return { bad, first, hash: (h >>> 0).toString(16) };
    };
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const worlds = [{ seed: 1 }, { seed: 2 }, { seed: 3 }, { seed: 4, size: 'small' }, { seed: 5, size: 'large' }];
    const out = { worlds: [], layers: {}, layerBad: [], bytes: [], released: null, same: null, cold: null };
    // the cold first bake (JIT warm-up) is reported, not gated: world creation has run the realm code just before
    { const r0 = buildRealm({ seed: 9, size: 'small' }), t = A.createAtlas(r0); out.cold = { bake: t.ms.bake, layer: A.setLayer(t, 'elev') }; A.releaseAtlas(t); }
    // timing first (no pixel reads in between: a getImageData readback disturbs the next bakes), then the scans
    const realms = worlds.map((p) => buildRealm(p));
    realms.forEach((realm, w) => {
      const p = worlds[w], times = [];
      for (let k = 0; k < 5; k++) { const at = A.createAtlas(realm); times.push(at.ms.bake); A.releaseAtlas(at); }
      const at = A.createAtlas(realm), row = { seed: p.seed, size: p.size || 'standard', n: at.n, px: at.size, bakeMs: med(times), layers: {} };
      for (const L of Art.ATLAS_LAYERS) {
        if (L.id === 'atlas') { row.layers.atlas = 0; continue; }
        const ms = []; for (let k = 0; k < 3; k++) { A.setLayer(at, 'atlas'); ms.push(A.setLayer(at, L.id)); }
        row.layers[L.id] = +med(ms).toFixed(2);
        out.layers[L.id] = Math.max(out.layers[L.id] || 0, row.layers[L.id]);
      }
      A.releaseAtlas(at);
      out.worlds.push(row);
    });
    realms.forEach((realm, w) => {
      const p = worlds[w], row = out.worlds[w], at = A.createAtlas(realm), sc = scan(at.canvas);
      Object.assign(row, { bad: sc.bad, first: sc.first, hash: sc.hash });
      for (const L of Art.ATLAS_LAYERS) {
        if (L.id === 'atlas') continue;
        A.setLayer(at, L.id);
        const s2 = scan(at.layerCanvas); if (s2.bad) out.layerBad.push(`${p.seed}/${L.id}: ${s2.bad} (${s2.first})`);
      }
      out.bytes.push(A.atlasBytes(at));
      if (p.seed === 1) { const b = A.createAtlas(realm); out.same = scan(b.canvas).hash === sc.hash; A.releaseAtlas(b); }
      A.releaseAtlas(at); out.released = Math.max(out.released || 0, A.atlasBytes(at));
    });
    out.layers.atlas = 0;
    return out;
  });
  report.atlas.bake = res;
  const worst = Math.max(...res.worlds.map((w) => w.bakeMs));
  add('atlas bake < 30 ms (seeds 1-3 Standard, Small, Large; median of 5)', worst < 30, res.worlds.map((w) => `${w.size} ${w.seed}: ${w.bakeMs} ms (${w.px} px)`).join('; ') + `; cold first bake (Small, info) ${res.cold.bake} ms, layer ${res.cold.layer} ms`);
  for (const [id, ms] of Object.entries(res.layers)) add(`layer ${id}: switch rebake < 30 ms`, ms < 30, `${ms} ms (worst world)`);
  add('every atlas and layer pixel is a palette colour', res.worlds.every((w) => w.bad === 0) && res.layerBad.length === 0, `atlas bad ${res.worlds.map((w) => w.bad).join('/')}${res.worlds.find((w) => w.first) ? ' first ' + res.worlds.find((w) => w.first).first : ''}; layers ${res.layerBad.slice(0, 3).join('; ') || 'none'}`);
  add('same seed bakes the same atlas', res.same === true, `seed 1 hash ${res.worlds[0].hash}`);
  const mb = Math.max(...res.bytes) / 1048576;
  add('memory: atlas + one layer <= 2 MB; 0 after release', mb <= 2 && res.released === 0, `${mb.toFixed(2)} MB held at most; ${res.released} B after release`);
  await ctx.close();

  // frame time and screenshots at each viewport
  for (const vp of vps) {
    const { ctx: c2, page: pg, errs: e2 } = await pageAt(vp);
    const fr = await pg.evaluate(async (vp) => {
      const A = await import('/js/engine/render/atlas.js');
      const { buildRealm } = await import('/js/game/realm/gen.js');
      document.body.style.margin = '0'; document.body.style.background = '#15131c';
      const cv = document.createElement('canvas'); cv.width = vp.w * vp.dpr; cv.height = vp.h * vp.dpr; cv.style.width = vp.w + 'px'; cv.style.height = vp.h + 'px'; cv.style.display = 'block';
      document.body.replaceChildren(cv);
      const g = cv.getContext('2d');
      const realm = buildRealm({ seed: 3 }), at = A.createAtlas(realm);
      const fit = Math.min(vp.w, vp.h) / at.n; // CSS px per region at fit
      const frame = () => new Promise(requestAnimationFrame);
      const times = [];
      // pinch from fit to 8x around the centre, pan across at 4x and 8x, back to fit; clouds drifting
      const steps = [];
      for (let k = 0; k <= 60; k++) steps.push({ z: fit * (1 + 7 * k / 60), cx: 0.5, cy: 0.5 });
      for (let k = 0; k <= 90; k++) steps.push({ z: fit * 8, cx: 0.1 + 0.8 * k / 90, cy: 0.3 + 0.4 * k / 90 });
      for (let k = 0; k <= 60; k++) steps.push({ z: fit * 4, cx: 0.9 - 0.8 * k / 60, cy: 0.7 });
      for (let k = 0; k <= 30; k++) steps.push({ z: fit * (4 - 3 * k / 30), cx: 0.5, cy: 0.5 });
      let n = 0;
      for (const st of steps) {
        const scale = st.z, mw = at.n * scale;
        const view = { ox: vp.w / 2 - st.cx * mw, oy: vp.h / 2 - st.cy * mw, scale, w: vp.w, h: vp.h, dpr: vp.dpr };
        if (n === 100) A.setLayer(at, 'temp'); if (n === 160) A.setLayer(at, 'atlas');
        times.push(A.drawAtlas(g, at, view, { clouds: 'drift', t: n / 30 }));
        A.drawFrame(g, at, view, 31, 20, n / 30);
        n++; await frame();
      }
      times.sort((a, b) => a - b);
      const p95 = times[Math.floor(times.length * 0.95)], max = times[times.length - 1];
      // the screenshots: fit with the frame, then 8x, then a synthetic settled world with a loupe
      const shots = {};
      const fitView = { ox: (vp.w - at.n * fit) / 2, oy: (vp.h - at.n * fit) / 2, scale: fit, w: vp.w, h: vp.h, dpr: vp.dpr };
      A.drawAtlas(g, at, fitView, { clouds: 'static' }); A.drawFrame(g, at, fitView, 31, 20, 0);
      window.__shot = 'fit';
      return { p95: +p95.toFixed(3), max: +max.toFixed(3), frames: times.length, fit: +fit.toFixed(2), bake: at.ms.bake };
    }, vp);
    const tag = `${vp.w}x${vp.h}@${vp.dpr}`;
    await pg.screenshot({ path: join(OUT, `atlas-fit-${tag}.png`) });
    await pg.evaluate(async (vp) => {
      const A = await import('/js/engine/render/atlas.js');
      const { buildRealm } = await import('/js/game/realm/gen.js');
      const cv = document.querySelector('canvas'), g = cv.getContext('2d');
      const realm = buildRealm({ seed: 3 }), at = A.createAtlas(realm), scale = Math.min(vp.w, vp.h) / at.n * 8;
      const view = { ox: vp.w / 2 - 31.5 * scale, oy: vp.h / 2 - 20.5 * scale, scale, w: vp.w, h: vp.h, dpr: vp.dpr };
      A.drawAtlas(g, at, view, { clouds: 'static' }); A.drawFrame(g, at, view, 31, 20, 0);
    }, vp);
    await pg.screenshot({ path: join(OUT, `atlas-8x-${tag}.png`) });
    const syn = await pg.evaluate(async (vp) => {
      const A = await import('/js/engine/render/atlas.js');
      const { buildRealm } = await import('/js/game/realm/gen.js');
      const cv = document.querySelector('canvas'), g = cv.getContext('2d');
      const realm = buildRealm({ seed: 2 }), n = realm.n, f = realm.fields;
      // a synthetic settled world: three civs owning discs of land, roads between their towns, sites of every kind
      const kinds = ['camp', 'hamlet', 'village', 'town', 'city', 'hold', 'tower', 'ruin', 'lair', 'pin'];
      realm.tables.civs = [{ id: 0 }, { id: 1 }, { id: 2 }];
      const land = []; for (let i = 0; i < n * n; i++) if (f.elev[i] >= realm.seaLevel) land.push(i);
      const sites = [];
      for (let k = 0; k < 10; k++) { const i = land[Math.floor((k + 0.5) * land.length / 10)]; sites.push({ x: i % n, y: Math.floor(i / n), kind: kinds[k], civ: k % 3, razed: k === 7 }); }
      for (let i = 0; i < n * n; i++) {
        if (f.elev[i] < realm.seaLevel) continue;
        const x = i % n, y = Math.floor(i / n);
        for (let c = 0; c < 3; c++) { const s = sites[c * 3]; if ((x - s.x) ** 2 + (y - s.y) ** 2 < 49) { f.owner[i] = c + 1; break; } }
      }
      for (const s of sites.slice(0, 6)) { for (let x = s.x; x < Math.min(n - 1, s.x + 4); x++) f.road[s.y * n + x] |= 2; for (let y = s.y; y < Math.min(n - 1, s.y + 3); y++) f.road[y * n + s.x + 4] |= 4; }
      realm.tables.sites = sites;
      const at = A.createAtlas(realm), fit = Math.min(vp.w, vp.h) / n, scale = fit * 2, s0 = sites[3];
      const view = { ox: vp.w / 2 - (s0.x + 0.5) * scale, oy: vp.h / 2 - (s0.y + 0.5) * scale, scale, w: vp.w, h: vp.h, dpr: vp.dpr };
      A.setLayer(at, 'peoples'); A.setLayer(at, 'atlas');
      A.drawAtlas(g, at, view, { clouds: 'off' });
      A.drawLoupe(g, at, view, s0.x, s0.y, vp.w * 0.22, vp.h * 0.25, 3);
      const hit = A.regionAt(at, view, vp.w / 2, vp.h / 2);
      return { hit, want: { rx: s0.x, ry: s0.y }, bytes: A.atlasBytes(at) };
    }, vp);
    await pg.screenshot({ path: join(OUT, `atlas-settled-${tag}.png`) });
    report.atlas[tag] = { ...fr, syn };
    add(`frame p95 < 1.5 ms at ${tag} (fit ${fr.fit} px/region to 8x, ${fr.frames} frames)`, fr.p95 < 1.5, `p95 ${fr.p95} ms, max ${fr.max} ms`);
    add(`borders, roads, sites, frame and loupe draw at ${tag}; picking is exact`, e2.length === 0 && syn.hit && syn.hit.rx === syn.want.rx && syn.hit.ry === syn.want.ry, `${e2.slice(0, 2).join(' | ') || 'no errors'}; hit ${JSON.stringify(syn.hit)} want ${JSON.stringify(syn.want)}`);
    await c2.close();
  }
  add('no console errors (atlas)', errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
}

// ---- city (C7.8: EMBERCROWN-CITY.md 12.8; `--scene=atlas,city`) -------------------------------------------------
// 9. a 6-district city (a stronghold, every road kind, a cut road, two-way flows, an alert, seen hosts) draws over the
//    atlas at fit, 2x and 8x with 0 errors; the World map frame with the city stays < 1.5 ms p95 (R4 10) and the city
//    overlay alone (host tokens included) <= 0.2 ms p95 (C 11); every drawn pixel is a palette colour; a hold with no
//    record draws only its hosts; no host is drawn that was not passed in (no foreknowledge).
if (scenes.has('city')) {
  for (const vp of vps) {
    const { ctx, page, errs } = await pageAt(vp);
    const res = await page.evaluate(async (vp) => {
      const A = await import('/js/engine/render/atlas.js'), Art = await import('/js/engine/art/atlas.js'), P = await import('/js/engine/art/palette.js'), C = await import('/js/game/city/record.js');
      const { KPAL } = await import('/js/engine/art/kindled.js');
      const { buildRealm } = await import('/js/game/realm/gen.js');
      document.body.style.margin = '0';
      const cv = document.createElement('canvas'); cv.width = vp.w * vp.dpr; cv.height = vp.h * vp.dpr; cv.style.width = vp.w + 'px'; cv.style.height = vp.h + 'px'; cv.style.display = 'block';
      document.body.replaceChildren(cv);
      const g = cv.getContext('2d', { willReadFrequently: true });
      const realm = buildRealm({ seed: 3 }), n = realm.n, f = realm.fields, at = A.createAtlas(realm);
      // a land region with land around it
      let hx = 0, hy = 0;
      for (let i = 0; i < n * n; i++) { const x = i % n, y = (i / n) | 0; if (x < 3 || y < 3 || x > n - 5 || y > n - 5) continue; let ok = true; for (let dy = -1; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (f.elev[(y + dy) * n + x + dx] < realm.seaLevel) ok = false; if (ok && Math.abs(x - n / 2) + Math.abs(y - n / 2) < Math.abs(hx - n / 2) + Math.abs(hy - n / 2)) { hx = x; hy = y; } }
      realm.tables.sites = [{ x: hx, y: hy, kind: 'hold', civ: null }];
      const rec = C.makeCityRecord({ cityId: 'check' });
      const cells = [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [2, 0]];
      cells.forEach(([dx, dy], k) => C.addDistrict(rec, { rx: hx + dx, ry: hy + dy, role: k === 5 ? 'stronghold' : 'district' }));
      const kinds = ['road', 'track', 'paved', 'tunnel', 'cartway'];
      [[1, 2], [1, 3], [1, 4], [4, 5], [2, 6]].forEach(([a, b], k) => C.setRoad(rec, a, b, kinds[k]));
      rec.roads[1].cut = 3;
      C.setFlow(rec, 1, 2, 'block', 120); C.setFlow(rec, 2, 1, 'bread', 30); C.setFlow(rec, 1, 4, 'ore', 10); C.setFlow(rec, 1, 3, 'wood', 40);
      rec.live = 2; rec.districts[3].inbound.push({ k: 'raid' });
      const hosts = [{ rx: hx + 6, ry: hy - 2, kind: 'host' }, { rx: hx - 5, ry: hy + 3, kind: 'host' }, { rx: hx + 3, ry: hy, kind: 'host' }, { rx: hx, ry: hy - 7, kind: 'host' }];
      const marks = A.cityMarks(rec, { hosts: [...hosts, { rx: 1, ry: 1, kind: 'home' }] });
      const bare = A.cityMarks(null, { hosts });
      const pal = new Set([...Object.values(P.PAL), ...Object.values(KPAL), ...Art.ATLAS_WATER, ...Object.values(Art.ATLAS_BIOME).flatMap((b) => b.r)].map((h) => { const [r, gg, b] = P.rgbOf(h); return (r << 16) | (gg << 8) | b; }));
      const scan = () => { const d = g.getImageData(0, 0, cv.width, cv.height).data; let bad = 0, first = null; for (let o = 0; o < d.length; o += 4) { const v = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2]; if (d[o + 3] !== 255 || !pal.has(v)) { bad++; if (!first) first = `${(o / 4) % cv.width},${Math.floor(o / 4 / cv.width)}=${d[o]},${d[o + 1]},${d[o + 2]}`; } } return { bad, first }; };
      const fit = Math.min(vp.w, vp.h) / n, frame = () => new Promise(requestAnimationFrame);
      const viewAt = (z, cx = hx + 1, cy = hy + 0.5) => ({ ox: vp.w / 2 - (cx + 0.5) * z, oy: vp.h / 2 - (cy + 0.5) * z, scale: z, w: vp.w, h: vp.h, dpr: vp.dpr });
      const total = [], over = [];
      for (let k = 0; k <= 120; k++) {
        const z = fit * (1 + 11 * Math.min(1, k / 60)), view = viewAt(z, hx + 1 + (k > 60 ? (k - 90) / 10 : 0));
        total.push(A.drawAtlas(g, at, view, { clouds: 'drift', t: k / 30, city: marks }));
        over.push(A.drawCity(g, at, view, marks, { t: k / 30 }));
        await frame();
      }
      total.sort((a, b) => a - b); over.sort((a, b) => a - b);
      const p95 = (a) => +a[Math.floor(a.length * 0.95)].toFixed(3);
      const pix = {};
      for (const [tag, z] of [['fit', fit], ['2x', fit * 2], ['8x', fit * 8]]) { A.drawAtlas(g, at, viewAt(z), { clouds: 'off', city: marks, motion: false }); pix[tag] = scan(); }
      // the hold with no record: hosts only; and nothing at all when no host is seen
      const v8 = viewAt(fit * 8);
      A.drawAtlas(g, at, v8, { clouds: 'off' }); const plain = g.getImageData(0, 0, cv.width, cv.height).data;
      A.drawAtlas(g, at, v8, { clouds: 'off', city: A.cityMarks(null, {}) }); const none = g.getImageData(0, 0, cv.width, cv.height).data;
      let diff = 0; for (let i = 0; i < plain.length; i++) if (plain[i] !== none[i]) diff++;
      return { total: p95(total), over: p95(over), maxOver: +over[over.length - 1].toFixed(3), pix, marks: { d: marks.districts.length, r: marks.roads.length, f: marks.flows.length, h: marks.hosts.length }, bare: { d: bare.districts.length, h: bare.hosts.length }, emptyDiff: diff, home: [hx, hy] };
    }, vp);
    const tag = `${vp.w}x${vp.h}@${vp.dpr}`;
    // screenshots at 2x and 8x with the same model (motion off)
    for (const zk of [2, 8]) {
      await page.evaluate(async ({ vp, zk, home }) => {
        const A = await import('/js/engine/render/atlas.js'), C = await import('/js/game/city/record.js');
        const { buildRealm } = await import('/js/game/realm/gen.js');
        const cv = document.querySelector('canvas'), g = cv.getContext('2d');
        const realm = buildRealm({ seed: 3 }), n = realm.n, [hx, hy] = home;
        realm.tables.sites = [{ x: hx, y: hy, kind: 'hold', civ: null }];
        const at = A.createAtlas(realm), rec = C.makeCityRecord({ cityId: 'check' });
        [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [2, 0]].forEach(([dx, dy], k) => C.addDistrict(rec, { rx: hx + dx, ry: hy + dy, role: k === 5 ? 'stronghold' : 'district' }));
        [[1, 2], [1, 3], [1, 4], [4, 5], [2, 6]].forEach(([a, b], k) => C.setRoad(rec, a, b, ['road', 'track', 'paved', 'tunnel', 'cartway'][k]));
        rec.roads[1].cut = 3; C.setFlow(rec, 1, 2, 'block', 120); C.setFlow(rec, 2, 1, 'bread', 30); C.setFlow(rec, 1, 4, 'ore', 10);
        rec.live = 2; rec.districts[3].inbound.push({ k: 'raid' });
        const z = Math.min(vp.w, vp.h) / n * zk, view = { ox: vp.w / 2 - (hx + 1.5) * z, oy: vp.h / 2 - (hy + 1) * z, scale: z, w: vp.w, h: vp.h, dpr: vp.dpr };
        A.drawAtlas(g, at, view, { clouds: 'static', city: A.cityMarks(rec, { hosts: [{ rx: hx + 3, ry: hy, kind: 'host' }, { rx: hx + 1, ry: hy - 2, kind: 'host' }] }), t: 0.3 });
      }, { vp, zk, home: res.home });
      await page.screenshot({ path: join(OUT, `atlas-city-${zk}x-${tag}.png`) });
    }
    report.city = report.city || {}; report.city[tag] = res;
    add(`city: World map frame with the city < 1.5 ms p95 at ${tag}`, res.total < 1.5, `p95 ${res.total} ms`);
    add(`city: overlay (districts, roads, carts, banners, host tokens) <= 0.2 ms p95 at ${tag}`, res.over <= 0.2, `p95 ${res.over} ms, max ${res.maxOver} ms`);
    add(`city: every pixel a palette colour at fit, 2x, 8x at ${tag}`, Object.values(res.pix).every((p) => p.bad === 0), Object.entries(res.pix).map(([k, p]) => `${k} ${p.bad}${p.first ? ' first ' + p.first : ''}`).join('; '));
    add(`city: model at ${tag} (6 districts, 5 roads, 4 flows, 4 seen hosts; no record -> hosts only; nothing seen -> nothing drawn)`, res.marks.d === 6 && res.marks.r === 5 && res.marks.f === 4 && res.marks.h === 4 && res.bare.d === 0 && res.bare.h === 4 && res.emptyDiff === 0, JSON.stringify({ ...res.marks, bare: res.bare, emptyDiff: res.emptyDiff }));
    add(`city: no console errors at ${tag}`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
    await ctx.close();
  }
}

// ---- biomes --------------------------------------------------------------------------------------------
if (scenes.has('biomes')) {
  for (const vp of vps) {
    const { ctx, page, errs } = await pageAt(vp, '?debug=1&scene=art');
    await page.waitForFunction(() => window.__ecArt && window.__ecArt.ready, null, { timeout: 30000 }).catch(() => {});
    const res = await page.evaluate(async () => {
      const r = window.__ecArt || {};
      const art = { ready: !!r.ready, errors: (r.errors || ['no report']).slice(0, 5), drawn: r.drawn, keys: r.keys };
      const Art = await import('/js/engine/art/atlas.js'), Gd = await import('/js/engine/art/ground.js'), P = await import('/js/engine/art/palette.js');
      const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) + 0.05; };
      // mount the atlas art samples on the sheet (the section D adds to sheet.js; mounted here if absent)
      let mounted = 0, mountErr = null, onSheet = !!document.querySelector('[data-atlas-art]');
      if (!onSheet) {
        try {
          const sec = document.createElement('section'); sec.dataset.atlasArt = '1'; sec.style.cssText = 'background:#22202e;color:#f1ead8;font:14px sans-serif;padding:8px';
          const h = document.createElement('h2'); h.textContent = 'World map art and biome ground sets (atlas.js, ground.js)'; sec.appendChild(h);
          const s = Art.atlasArtSamples(document); s.figures.forEach((f) => sec.appendChild(f)); mounted = s.figures.length;
          document.body.prepend(sec); document.body.style.display = 'block'; window.scrollTo(0, 0);
        } catch (e) { mountErr = String(e && e.message); }
      }
      // every ground set is calm (nine of ten px of a tile lie close to its body colour), and repainted tiles differ from the default tiles
      const tile = (set, t, v) => {
        const fake = { L: { terrain: new Uint8Array(4096 * 4) }, realm: set === 'default' ? null : { embark: { biome: set } } };
        fake.L.terrain.fill(t);
        const c2 = document.createElement('canvas'); c2.width = 16; c2.height = 16; const g2 = c2.getContext('2d'); g2.scale(0.5, 0.5); g2.translate(-32 * (1 + v), -32);
        Gd.paintSurfaceTile(g2, fake, 1 + v, 1, false);
        return g2.getImageData(0, 0, 16, 16).data;
      };
      const sets = {}, loudSet = [];
      for (const set of Gd.GROUND_SET_IDS) {
        const ts = set === 'default' ? [1, 2, 3, 4, 5, 6, 12] : Gd.groundSetTerrains(set);
        let differ = 0;
        for (const t of ts) for (let v = 0; v < 4; v++) {
          const a = tile(set, t, v), b = tile('default', t, v);
          let same = true, loud = 0;
          const body = lum(...P.rgbOf(Gd.terrainColour(t, set)));
          for (let o = 0; o < a.length; o += 4) { if (a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2]) same = false; const l = lum(a[o], a[o + 1], a[o + 2]); if (Math.max(l, body) / Math.min(l, body) > 1.45) loud++; }
          if (loud > 26) loudSet.push(`${set}/${t}: ${loud} px`);
          if (!same) differ++;
        }
        sets[set] = { terrains: ts.length, differ, tiles: ts.length * 4 };
      }
      const legacy = [Gd.groundSetOf({}), Gd.groundSetOf({ realm: null }), Gd.groundSetOf({ realm: { embark: { biome: 'greenvale' } } }), Gd.groundSetOf({ realm: { embark: { biome: 'ashlands' } } })];
      const byIndex = Gd.groundSetOf({ realm: { embark: { biome: 6 } } });
      return { art, mounted, mountErr, onSheet, sets, loudSet: [...new Set(loudSet)].slice(0, 6), legacy, byIndex };
    });
    const tag = `${vp.w}x${vp.h}@${vp.dpr}`;
    // the screenshot: the samples alone on a plain page (the sheet's own layout covers the body)
    await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:8px;background:#22202e;color:#f1ead8;font:14px sans-serif"></body>');
    await page.evaluate(async () => { const Art = await import('/js/engine/art/atlas.js'); for (const f of Art.atlasArtSamples(document).figures) { f.style.margin = '0 0 8px'; document.body.appendChild(f); } });
    await page.screenshot({ path: join(OUT, `biomes-sheet-${tag}.png`), fullPage: true });
    report.biomes[tag] = res;
    add(`contact sheet at ${tag}: 0 errors`, res.art.ready && res.art.errors.length === 0, `${res.art.drawn}/${res.art.keys} keys drawn; errors ${res.art.errors.join('; ') || 'none'}`);
    add(`atlas art samples on the sheet at ${tag}`, !res.mountErr && (res.onSheet || res.mounted >= 9 + 3), res.onSheet ? 'in sheet.js' : `mounted ${res.mounted} figures (sheet.js section pending)${res.mountErr ? ' error ' + res.mountErr : ''}`);
    const newSets = Object.entries(res.sets).filter(([k]) => k !== 'default');
    add(`8 new ground sets repaint their terrains at ${tag}`, newSets.length === 8 && newSets.every(([, s]) => s.terrains >= 3 && s.differ === s.tiles), newSets.map(([k, s]) => `${k} ${s.differ}/${s.tiles}`).join(', '));
    add(`ground set tiles are calm at ${tag}`, res.loudSet.length === 0, res.loudSet.join(', ') || 'all');
    add(`holds with no world or a biome of today keep the default set at ${tag}`, res.legacy.every((x) => x === 'default') && res.byIndex === 'fen', `${res.legacy.join(', ')}; biome index 6 -> ${res.byIndex}`);
    add(`no console errors (biomes ${tag})`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
    await ctx.close();
  }
}

const ok = checks.every((c) => c.ok);
report.checks = checks;
writeFileSync(join(OUT, `render-check-atlas-${which}.json`), JSON.stringify(report, null, 1));
console.log(`render-check --scene=${[...scenes].join(',')} [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
await browser.close(); await srv.close();
process.exit(ok ? 0 : 1);
