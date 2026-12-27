// Renderer logic without a browser (owner C; doc 12.4, 14.6 row C). Canvas calls go to a no-op
// stub; what is checked is the bookkeeping: band choice and hysteresis, the frame-rate rule and the
// loop throttle (sim ticks never depend on draws), patches instead of bakes (and skipped when nothing
// baked changed), at most two adjacent bands held, and the light texture never showing light
// through a 1-tile rock wall. Pixel checks run in the browser (render-check).
import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---- a minimal canvas stub (no DOM in Node) ----
function fakeCtx(c) {
  const noop = () => {};
  return new Proxy({ canvas: c, imageSmoothingEnabled: true, globalAlpha: 1 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'getImageData') return (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
globalThis.document = globalThis.document || { createElement: () => { const c = { width: 300, height: 150 }; c.getContext = () => fakeCtx(c); return c; } };

const { RENDER_DEFAULTS } = await import('../../js/engine/render/config.js');
const { bandFor, TerrainLayer } = await import('../../js/engine/render/terrain.js');
const { LightLayer, DARK_ALPHA } = await import('../../js/engine/render/light.js');
const { Loop, fpsTarget } = await import('../../js/engine/loop.js');
const { lodOf } = await import('../../js/engine/render/index.js');
const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const G = await import('../../js/game/core/grid.js'); // live W (a destructured copy would keep 128)
const { TER, ROOF, setBit } = G;
const { BIOMES } = await import('../../js/data/biomes.js');

const cfg = RENDER_DEFAULTS;

test('bands: near >= 0.75, mid 0.45-0.75, far below; +-0.03 hysteresis at each edge', () => {
  const B = cfg.bands, h = cfg.hysteresis;
  assert.equal(bandFor(B, 1.0, -1, h), 0);
  assert.equal(bandFor(B, 0.6, -1, h), 1);
  assert.equal(bandFor(B, 0.33, -1, h), 2);
  assert.equal(bandFor(B, 0.74, 0, h), 0, 'near holds just under its edge');
  assert.equal(bandFor(B, 0.71, 0, h), 1, 'near leaves past the hysteresis');
  assert.equal(bandFor(B, 0.77, 1, h), 1, 'mid holds just over the near edge');
  assert.equal(bandFor(B, 0.79, 1, h), 0);
  assert.equal(bandFor(B, 0.3, 0, h), 2, 'a jump crosses two bands at once');
  const l = lodOf(0.4, cfg, -1);
  assert.equal(l.bandName, 'far'); assert.equal(l.strategic, true); assert.equal(l.calm, false);
  assert.equal(lodOf(0.33, cfg, -1).calm, true);
});

test('fpsTarget: 60 moving or in combat, 30 still, 10 paused, 0 covered; saver and 5x cap at 30', () => {
  const f = cfg.fps;
  assert.equal(fpsTarget({}, f), 30);
  assert.equal(fpsTarget({ moving: true }, f), 60);
  assert.equal(fpsTarget({ combat: true }, f), 60);
  assert.equal(fpsTarget({ paused: true }, f), 10);
  assert.equal(fpsTarget({ paused: true, moving: true }, f), 60);
  assert.equal(fpsTarget({ covered: true, moving: true }, f), 0);
  assert.equal(fpsTarget({ moving: true, saver: true }, f), 30);
  assert.equal(fpsTarget({ combat: true, fast: true }, f), 30);
});

test('Loop throttle: draws per second follow the target at 60 and 120 Hz; sim ticks never depend on draws', () => {
  globalThis.requestAnimationFrame = () => 0;
  for (const hz of [60, 120]) {
    for (const [target, want] of [[60, 60], [30, 30], [10, 10], [0, 0]]) {
      let ticks = 0, draws = 0;
      const loop = new Loop({ step: 1 / 20, update: () => { ticks++; }, render: () => { draws++; }, fpsFor: () => target });
      loop.running = true; loop.last = 0; loop.poked = false;
      for (let k = 1; k <= hz * 4; k++) loop._frame((k * 1000) / hz);
      const dps = draws / 4, tps = ticks / 4;
      assert.ok(Math.abs(dps - want) <= 1, `${hz} Hz target ${target}: ${dps} draws/s`);
      assert.ok(Math.abs(tps - 20) <= 1, `${hz} Hz target ${target}: ${tps} ticks/s`);
    }
  }
  delete globalThis.requestAnimationFrame;
});

test('a fault in the drawing costs one picture, never the game: the loop asks for the next frame and the clock goes on', () => {
  let asked = 0, ticks = 0; const said = [], was = console.error;
  globalThis.requestAnimationFrame = () => ++asked; console.error = (...a) => said.push(a);
  try {
    const loop = new Loop({ step: 1 / 20, update: () => { ticks++; }, render: () => { throw new Error('bad sprite'); } });
    loop.running = true; loop.last = 0;
    for (let k = 1; k <= 60; k++) loop._frame((k * 1000) / 60);
    assert.equal(asked, 60); assert.ok(ticks >= 19); assert.equal(said.length, 1, 'told once');
  } finally { delete globalThis.requestAnimationFrame; console.error = was; }
});

function tunnelColony() {
  const s = createColony('render-test', { w: 32, h: 24 });
  const L = s.L;
  L.terrain.fill(TER.ROCK); L.roof.fill(ROOF.MOUNTAIN); L.mat.fill(3);
  const open = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) L.terrain[y * G.W + x] = TER.ROUGH; };
  open(2, 8, 28, 8);   // lit tunnel
  open(2, 10, 28, 10); // dark tunnel under a 1-tile rock wall (row 9)
  initRuntime(s);
  for (let i = 0; i < G.W * 24; i++) { setBit(L.fog, i, 1); setBit(L.known, i, 1); }
  s.rt.light.fill(0);
  for (let x = 2; x <= 28; x++) s.rt.light[8 * G.W + x] = 3;
  return s;
}

test('light texture: light falls off across a 1-tile rock wall and never shows through it', () => {
  const s = tunnelColony();
  const L = new LightLayer(cfg);
  L.setState(s, { ppt: 2 });
  L.update(s);
  const a = (px, py) => L.img.data[((py * G.W * 2) + px) * 4 + 3];
  for (let x = 4; x < 26; x++) {
    assert.equal(a(x * 2, 8 * 2), 0, 'lit tunnel is clear');
    assert.ok(a(x * 2, 9 * 2) <= 50, 'the wall face toward the lit tunnel (top half) is lit');
    assert.ok(a(x * 2, 9 * 2 + 1) >= DARK_ALPHA[0] * 0.37, 'the wall face toward the dark tunnel (bottom half) is dim');
    assert.equal(a(x * 2, 10 * 2 + 1), DARK_ALPHA[0], 'the dark tunnel stays dark');
  }
  // a change: the dark tunnel gets a light; only dirty tiles are rewritten (no full rebuild)
  const full0 = L.st.full;
  s.tick++; s.rt.light[10 * G.W + 14] = 3;
  L.update(s);
  assert.equal(L.st.full, full0);
  assert.ok(L.st.tiles >= 1);
  assert.ok(a(14 * 2, 10 * 2) < DARK_ALPHA[0]);
});

test('light texture: it is smoothed again only when the light or the view has changed', () => {
  const s = tunnelColony(), L = new LightLayer(cfg), g = fakeCtx({}), view = { x0: 0, y0: 0, x1: 20 * G.TILE, y1: 20 * G.TILE, z: 1 };
  L.setState(s, { ppt: 2 }); L.update(s);
  const n = () => { L.draw(g, view); return L.st.smoothed; };
  assert.equal(n(), 1); assert.equal(n(), 1, 'nothing changed: the picture is kept');
  view.x0 += 3 * G.TILE; view.x1 += 3 * G.TILE; assert.equal(n(), 2, 'another part of the land');
  s.tick++; s.rt.light[10 * G.W + 14] = 3; L.update(s); assert.equal(n(), 3, 'a new light'); assert.equal(n(), 3);
  view.z = 0.5; assert.equal(n(), 4, 'seen from further off');
  L.setState(s, { ppt: 2 }); L.update(s); assert.equal(n(), 5, 'another level');
});

test('light texture: a flame makes a round pool with no tile edges, the wall stops it, and it goes out without a trace', () => {
  const s = tunnelColony(), T0 = s.L.terrain;
  for (let y = 2; y <= 20; y++) for (let x = 2; x <= 28; x++) T0[y * G.W + x] = x === 20 ? TER.ROCK : TER.ROUGH;   // two halls and the wall between
  s.rt.light.fill(0); s.colony = { world: { fire: [[11 * G.W + 14, 9]] } };
  const L = new LightLayer(cfg), P = 8, base = (tx, ty) => L.base[ty * G.W * P + tx];
  L.setAmbient(0); L.setState(s, { ppt: P }); L.setAmbient(0); L.update(s);
  assert.ok(L.src.size === 1);
  const cx = 14.5 * P, cy = 11.5 * P;
  assert.ok(base(cx, cy) < 60, `${base(cx, cy)} at the flame`);
  for (let ty = 3 * P; ty < 20 * P; ty++) for (let tx = 3 * P; tx < 20 * P - 1; tx++) {
    assert.ok(Math.abs(base(tx, ty) - base(tx + 1, ty)) <= 16 && Math.abs(base(tx, ty) - base(tx, ty + 1)) <= 16, `an edge at light pixel ${tx},${ty}`);
    if (tx > cx) assert.ok(base(tx + 1, ty) + 1 >= base(tx, ty), 'darker the further out');
  }
  for (let ty = 3 * P; ty < 20 * P; ty++) for (let tx = 21 * P; tx < 28 * P; tx++) assert.equal(base(tx, ty), DARK_ALPHA[0], 'nothing beyond the wall');
  // a wall goes up with a gap in it: the light goes through the gap only; the fire dies: all is dark again
  s.tick++; for (let y = 2; y <= 20; y++) T0[y * G.W + 16] = y === 11 ? TER.ROUGH : TER.ROCK; L.update(s);
  assert.ok(base(17 * P + 2, 11.5 * P) < DARK_ALPHA[0] - 20, 'through the gap'); assert.equal(base(17.5 * P, 8.5 * P), DARK_ALPHA[0], 'not beside it');
  s.colony.world.fire = []; s.tick += 25; L.update(s);
  assert.equal(L.src.size, 0); assert.ok(L.fire.every((v) => v === 0)); assert.equal(base(cx, cy), DARK_ALPHA[0]);
});

test('terrain: mining queues a 3 x 3 patch (not a bake); unchanged tiles are skipped; two adjacent bands at most', () => {
  const s = tunnelColony();
  const T = new TerrainLayer(cfg);
  T.setState(s, BIOMES.greenvale);
  const g = fakeCtx({});
  const view = { x0: 0, y0: 0, x1: 32 * 32, y1: 24 * 32, z: 1 };
  let filling = 0;
  for (let k = 0; k < 40; k++) { T.draw(g, view, 1, 512, 384); if (T.filling) filling++; } // bake everything visible, 1 per frame
  assert.equal(filling, T.st.bakes - 1, 'filling (the loop keeps its full rate) until the last chunk in view is painted, then no more');
  const bakes = T.st.bakes;
  assert.ok(bakes > 0 && T.held[0].size === bakes);
  T.markDirty(5, 5);                       // nothing baked changed: skipped
  assert.equal(T.patchQ.length, 0); assert.equal(T.st.patchSkips, 1);
  s.L.terrain[9 * G.W + 5] = TER.ROUGH;      // mined (the terrain API calls markDirty)
  T.markDirty(5, 9);
  assert.equal(T.patchQ.length, 1);
  T.draw(g, view, 1, 512, 384);
  assert.equal(T.st.patches, 1); assert.equal(T.st.bakes, bakes, 'a patch, not a bake');
  // band walk near -> mid -> far: near is freed at once when the band is two steps away
  for (let k = 0; k < 4; k++) T.draw(g, view, 0.6, 512, 384);
  assert.ok(T.held[0].size > 0 && T.held[1].size > 0, 'near and mid while in mid');
  for (let k = 0; k < 4; k++) T.draw(g, view, 0.33, 512, 384);
  assert.equal(T.held[0].size, 0, 'near released in far');
  T.draw(g, view, 1.2, 512, 384);          // a jump far -> near
  assert.equal(T.held[2].size, 0, 'far is freed at once on a jump to near (never near + far)');
  assert.equal(T.st.blankRects, 0);
});
