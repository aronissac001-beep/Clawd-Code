// v0.11.2: every row that can stand on the map draws its own picture, and a turned one fills its turned place. No browser: a small
// raster stub keeps the pixels. (Rows whose data art is only an icon took the picture of the row with that name: a chimney was a
// watchtower; a turned hammock was cut in half; the halls of the city kinds were bare boxes.)
import { test } from 'node:test';
import assert from 'node:assert/strict';

function raster(c) {
  let buf = null, bw = 0, bh = 0;
  const px = () => { if (!buf || bw !== c.width || bh !== c.height) { bw = c.width; bh = c.height; buf = new Uint8ClampedArray(bw * bh * 4); } return buf; };
  const own = {
    canvas: c, globalAlpha: 1, fillStyle: '#000000',
    fillRect(x, y, w, h) { const d = px(); for (let j = Math.max(0, y | 0); j < Math.min(bh, (y | 0) + h); j++) for (let i = Math.max(0, x | 0); i < Math.min(bw, (x | 0) + w); i++) d[(j * bw + i) * 4 + 3] = 255; },
    clearRect() { px().fill(0); }, drawImage() {},
    getImageData(x, y, w, h) { return { width: w, height: h, data: Uint8ClampedArray.from(px()) }; },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(im) { px().set(im.data); },
  };
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}
globalThis.document = { createElement: () => { const c = { width: 300, height: 150 }; let g = null; c.getContext = () => g || (g = raster(c)); return c; } };

const { installSim } = await import('../../js/game/core/setup.js');
const { all } = await import('../../js/game/core/content.js');
const KIT = await import('../../js/engine/art/index.js');
const { artFor, useArtKit } = await import('../../js/engine/render/index.js');
const { ART } = await import('../../js/engine/art/keys.js');
installSim({ stage: '2', reset: true });
useArtKit(KIT);
/** Rows that never stand on the map as a building, or that other code draws (floors, zones, wall lights). */
const ELSE = (d) => d.kind === 'zone' || (d.flags || []).includes('floor') || /^lit2\./.test(d.art || '') || ['stockpile', 'dump', 'growzone', 'pen', 'burial', 'garden'].includes(d.id);
const ROWS = all('structure').filter((d) => !ELSE(d));

test('every row on the map has a picture, and it is its own', () => {
  const by = new Map();
  for (const d of ROWS) {
    if (d.id === 'pipelag') continue;   // the wrapping draws the pipe under it, wrapped (pipes3.js)
    const e = artFor({ def: d.id, rot: 0 });
    assert.ok(e, `${d.id} has no picture`);
    assert.ok(e.key === d.art || e.key === `struct.${d.id}`, `${d.id} draws ${e.key}`);
    if (e.key === 'struct.wall' || e.key === 'struct.door') assert.equal(`struct.${d.id}`, e.key, `${d.id} looks like a plain one`);
    if (d.id === 'wardkeep' || d.id === 'school_bench') continue;   // a keep and a bench by another name
    const was = by.get(e.key); assert.ok(!was, `${d.id} and ${was} both draw ${e.key}`); by.set(e.key, d.id);
  }
});

test('a turned piece fills its turned place: nothing cut off, nothing left out', () => {
  const bad = [];
  for (const d of ROWS) {
    if (d.id === 'waterwheel') continue;   // its wheel is drawn turning, over this (machines2.js)
    const key = artFor({ def: d.id }).key, [w, h] = d.size; if (w === h || ART[key].kind !== 'struct') continue;
    for (let rot = 0; rot < 4; rot++) {
      const sp = KIT.kitSprite(key, 1, { rot, v: 0 }), a = sp.c.getContext('2d').getImageData(0, 0, sp.c.width, sp.c.height).data, W = sp.c.width, W1 = (rot & 1 ? h : w) * 16, H1 = (rot & 1 ? w : h) * 16;
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      for (let k = 3; k < a.length; k += 4) if (a[k]) { const q = k >> 2, x = q % W, y = (q / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 - x0 < W1 * 0.5 || y1 - y0 < H1 * 0.6) bad.push(`${d.id} turned ${rot}: ${x1 - x0 + 1} x ${y1 - y0 + 1} px of ${W1} x ${H1}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('a stone piece is drawn in stone whatever was carried to it first, and a card shows what its cost says', async () => {
  const { madeOf } = await import('../../js/ui/thumbs.js'), row = (id) => all('structure').find((d) => d.id === id);
  const px = (key, mat) => { const c = KIT.kitSprite(key, 2, { mat }).c; return Buffer.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).toString('base64'); };
  for (const key of ['struct.mason', 'struct.quarry', 'struct.campfire']) assert.ok(px(key, 'wood') === px(key, null), key);
  assert.deepEqual(['f_planks', 'rwall', 'f_brick'].map((id) => madeOf(row(id))), ['wood', 'granite', 'brick']);
});
test('the selection frame goes up round what stands over its tile', () => {
  const over = (def) => KIT.standsOver({ def, rot: 0 });
  assert.ok(over('waterclock') > 16 && over('keep') > 16 && over('wall') > 0, 'tall pieces');
  assert.equal(over('f_planks'), 0); assert.equal(over('nothing'), 0);
});
test('a plank floor is boards on every rock; a flagstone floor takes the stone of its place', () => {
  const P = {}, drawn = (id, mat) => { let c = null; P.floor({ drawImage: (x) => { c = x; }, imageSmoothingEnabled: false }, 0, 0, { id, mat, detail: true }); return c; };
  KIT.installKit(() => {}, (k, f) => { P[k] = f; });
  assert.ok(drawn('f_planks', 4) && drawn('f_planks', 4) === drawn('f_planks', 0));
  assert.ok(drawn('f_flag', 4) !== drawn('f_flag', 1));
});
