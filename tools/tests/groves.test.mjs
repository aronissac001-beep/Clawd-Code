// Zoomed out, plants are still pictures per block of map (js/engine/render/groves.js). No browser: the canvas is a stub that
// counts what is painted.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createImageData' || k === 'getImageData' ? (a, b, w, h) => ({ data: new Uint8ClampedArray(4 * (w || a) * (h || b)) }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => { const c = { width: 1, height: 1 }, g = stub(); c.getContext = () => g; return c; } };

const { TILE, W, H } = await import('../../js/game/core/grid.js');
const { Groves, REACH } = await import('../../js/engine/render/groves.js');
const { EntityLayer } = await import('../../js/engine/render/entities.js');
const { RENDER_DEFAULTS } = await import('../../js/engine/render/config.js');
const { PLANT_CODE } = await import('../../js/data/plants.js');
const { TICKS_PER_DAY, DAYS_PER_SEASON } = await import('../../js/game/core/time.js');
const KIT = await import('../../js/engine/art/index.js');

const ground = () => ({ plant: new Uint8Array(W * H), growth: new Uint8Array(W * H).fill(255) });
const ALL = { x0: 0, y0: 0, x1: 31, y1: 31 };
/** Settle until nothing is left to paint; returns how many plants were painted. */
function run(G, L, season = 1, lz = 14, marks = []) {
  let n = 0;
  for (let k = 0; k < 8; k++) { G.begin(); for (const m of marks) G.mark(...m); G.settle({ L }, lz, ALL, season, KIT, () => { n++; }); }
  return n;
}

test('no plant shows farther from its tile than the pictures reach', () => {
  const E = new EntityLayer(RENDER_DEFAULTS), L = ground(), bad = [];
  for (const [id, code] of Object.entries(PLANT_CODE)) for (const gr of [10, 120, 200, 255]) for (let se = 0; se < 4; se++) for (let v = 0; v < 3; v++) {
    const tx = 40 + v, ty = 40, i = ty * W + tx; L.plant[i] = code; L.growth[i] = gr;
    const g = { drawImage(c, x, y, w, h) { const l = x / TILE - tx, t = y / TILE - ty; if (l < -REACH.side || l + w / TILE > 1 + REACH.side || t < -REACH.up || t + h / TILE > 1 + REACH.down) bad.push(`${id} ${gr} ${se}`); } };
    E.drawPlant(g, { L, tick: se * DAYS_PER_SEASON * TICKS_PER_DAY }, { i, p: code }, { kit: KIT }, true);
    L.plant[i] = 0;
  }
  assert.deepEqual(bad, []);
});

test('a block of plants is painted once, and again only when a plant that shows in it changes', () => {
  const G = new Groves(), L = ground(), at = (x, y) => y * W + x, oak = PLANT_CODE.oak;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x += 2) L.plant[at(x, y)] = oak;
  assert.ok(run(G, L) > 0); assert.equal(G.st.shown, 16); assert.equal(G.st.live, 0);
  assert.equal(run(G, L), 0, 'nothing changed, nothing painted');
  const b0 = G.st.bakes;
  L.plant[at(12, 12)] = 0; run(G, L); assert.equal(G.st.bakes, b0 + 1, 'one tree felled in the middle of a block: that block');
  L.plant[at(8, 4)] = 0; run(G, L); assert.equal(G.st.bakes, b0 + 3, 'a tree at the edge leans into the block beside it: both');
  L.growth[at(12, 14)] = 20; run(G, L); assert.equal(G.st.bakes, b0 + 4, 'a tree of another size');
  L.growth[at(12, 14)] = 30; run(G, L); assert.equal(G.st.bakes, b0 + 4, 'it grew, and looks the same');
  run(G, L, 2); assert.equal(G.st.bakes, b0 + 20, 'a new season paints them all');
});

test('where something stands among the plants they are drawn one by one; bare ground costs nothing', () => {
  const G = new Groves(), L = ground(), oak = PLANT_CODE.oak;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) L.plant[y * W + x] = oak;
  run(G, L, 1, 14, [[9, 3, 11, 4]]);
  assert.equal(G.st.live, 1);
  assert.ok(G.isLive(12, 4)); assert.ok(G.isLive(7, 4), 'leans in from the left'); assert.ok(G.isLive(12, 10), 'reaches up from below');
  assert.ok(!G.isLive(5, 4)); assert.ok(!G.isLive(12, 12));
  assert.equal(G.st.shown, 11, 'the trees and the edge below them; no picture for bare ground');
});
