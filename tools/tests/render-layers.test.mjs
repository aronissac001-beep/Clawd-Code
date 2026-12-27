// What is drawn over what (v0.12): on small canvases with real pixels, so a test can say who covers whom.
import { test } from 'node:test';
import assert from 'node:assert/strict';

/** A canvas of RGBA bytes with the few calls the entity layer makes: nearest-pixel pictures, one scale and offset, three ways to compose. */
class Ctx {
  constructor(c) { this.canvas = c; this.m = [1, 0, 0]; this.fillStyle = '#000'; this.globalAlpha = 1; this.globalCompositeOperation = 'source-over'; this.stack = []; }
  setTransform(a, _b, _c, _d, e, f) { this.m = [a, e, f]; }
  save() { this.stack.push([this.m, this.globalAlpha, this.box]); }
  restore() { [this.m, this.globalAlpha, this.box] = this.stack.pop(); }
  translate(x, y) { const [k, e, f] = this.m; this.m = [k, e + k * x, f + k * y]; }
  scale() {} beginPath() {} rect() {} clip() {} stroke() {} fill() {} moveTo() {} lineTo() {} ellipse() {} arc() {}
  at(x, y) { const c = this.canvas, o = (y * c.width + x) * 4; return c.data.slice(o, o + 4); }
  paint(x, y, w, h, src) {
    const c = this.canvas, [k, e, f] = this.m, X0 = x * k + e, Y0 = y * k + f, X1 = X0 + w * k, Y1 = Y0 + h * k;
    for (let q = Math.max(0, Math.round(Y0)); q < Math.min(c.height, Math.round(Y1)); q++) for (let p = Math.max(0, Math.round(X0)); p < Math.min(c.width, Math.round(X1)); p++) {
      const s = src((p + 0.5 - X0) / (X1 - X0), (q + 0.5 - Y0) / (Y1 - Y0)), o = (q * c.width + p) * 4, a = (s[3] / 255) * this.globalAlpha, op = this.globalCompositeOperation;
      if (op === 'destination-out') c.data[o + 3] = Math.round(c.data[o + 3] * (1 - a));
      else if (op === 'copy') for (let i = 0; i < 4; i++) c.data[o + i] = s[i];
      else if (a > 0) { const d = (c.data[o + 3] / 255) * (1 - a), A = a + d; for (let i = 0; i < 3; i++) c.data[o + i] = Math.round((s[i] * a + c.data[o + i] * d) / A); c.data[o + 3] = Math.round(255 * A); }
    }
  }
  fillRect(x, y, w, h) { const n = parseInt(String(this.fillStyle).slice(1), 16) || 0, s = [n >> 16, (n >> 8) & 255, n & 255, 255]; this.paint(x, y, w, h, () => s); }
  clearRect(x, y, w, h) { const op = this.globalCompositeOperation; this.globalCompositeOperation = 'copy'; this.paint(x, y, w, h, () => [0, 0, 0, 0]); this.globalCompositeOperation = op; }
  drawImage(im, ...r) {
    if (r.length < 8) r = [0, 0, im.width, im.height, r[0], r[1], r[2] ?? im.width, r[3] ?? im.height];
    const [sx, sy, sw, sh, dx, dy, dw, dh] = r;
    this.paint(dx, dy, dw, dh, (u, v) => { const o = (Math.floor(sy + v * sh) * im.width + Math.floor(sx + u * sw)) * 4; return im.data.slice(o, o + 4); });
  }
  getImageData(x, y, w, h) { const d = new Uint8ClampedArray(w * h * 4); for (let q = 0; q < h; q++) for (let p = 0; p < w; p++) d.set(this.at(x + p, y + q), (q * w + p) * 4); return { data: d }; }
}
class Canvas {
  constructor(w = 1, h = 1) { this.w = w; this.h = h; this.wipe(); }
  wipe() { this.data = new Uint8ClampedArray(this.w * this.h * 4); }
  get width() { return this.w; } set width(v) { this.w = v; this.wipe(); }
  get height() { return this.h; } set height(v) { this.h = v; this.wipe(); }
  getContext() { return this.g || (this.g = new Ctx(this)); }
}
globalThis.document = { createElement: () => new Canvas() };

const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const { resetBus, BUS } = await import('../../js/game/core/bus.js');
const G = await import('../../js/game/core/grid.js');
const { addBuilding } = await import('../../js/game/core/apply.js');
const { installWorld } = await import('../../js/game/world/terrain.js');
const { EntityLayer } = await import('../../js/engine/render/entities.js');
const { RENDER_DEFAULTS } = await import('../../js/engine/render/config.js');
const { wadeFrame } = await import('../../js/engine/art/critters.js');
const { PANE, PANE_NS } = await import('../../js/engine/render/glow.js');
const { PARTS2 } = await import('../../js/engine/art/kit2.js');
const { Px } = await import('../../js/engine/art/pixel.js');
const { hangOf, LightLayer } = await import('../../js/engine/render/light.js');
const { installFluidRender } = await import('../../js/engine/render/fluids.js');
const SP = await import('../../js/engine/sprites.js');
const T = G.TILE, { TER } = G;

const RED = '#ff0000', BLUE = '#0000ff';
/** A one-colour picture w x h art px (2 world units each) that stands on its foot, (ax, ay) in world units. */
function block(w, h, colour, ax = w, ay = 2 * h) { const c = new Canvas(w, h), g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, w, h); return { c, w: 2 * w, h: 2 * h, ax, ay, k: `t:${w}:${h}:${colour}` }; }
const MAN = block(8, 14, RED, 8, 20), WALL = block(16, 24, BLUE, 0, 16);
const KIT = { colonistSprite: () => MAN, foeSprite: () => MAN, restFrame: () => 0, pixelRim: () => ({ c: MAN.c, w: MAN.w, h: MAN.h, m: 0 }) };

function yard() {
  resetBus(); installWorld();
  const s = createColony('LAYERS', { w: 32 });
  for (let i = 0; i < G.PLANE; i++) s.L.terrain[i] = TER.DIRT;
  initRuntime(s);
  s.col.length = 0; s.foes.length = 0; s.anim.length = 0;
  return s;
}
const done = (s, def, x, y, rot = 0, init = {}) => addBuilding(s, def, x, y, rot, 'granite', { st: 'done', ...init });
const man = (s, tx, ty, id = 1) => { const c = { id, x: tx * T + 16, y: ty * T + 16, z: 0, hp: { blood: 1e9 }, job: null }; s.col.push(c); return c; };
function scene(s) {
  const E = new EntityLayer(RENDER_DEFAULTS);
  E.setState(s);
  const view = { x0: 0, y0: 0, x1: 20 * T, y1: 20 * T, z: 1 };
  const ctx = { state: s, kit: KIT, alpha: 1, time: 0, scale: 2, reduceMotion: true, footOf: (b) => (b.def === 'bed' ? [1, 2] : [1, 1]), artFor: () => ({ shape: () => WALL, draw() {} }), sizeOf: () => 1, weather: { drawFlame() {} }, fires: null };
  const picture = () => new Canvas(20 * T, 20 * T).getContext('2d');
  return { E, view, ctx, picture, draw: () => { const g = picture(); SP.emisClear(); E.draw(g, s, view, ctx); return g; } };
}
const place = (E, e) => E.ord.findIndex((k) => E.list[k].e === e);

test('drawn again over the darkness, a person keeps behind the wall in front of them', () => {
  const s = yard();
  done(s, 'wall', 5, 8);
  man(s, 5, 7);
  const S = scene(s); S.draw();
  const over = S.picture();
  S.E.drawOverDark(over, () => 0);
  const x = 5 * T + 16;
  assert.ok(over.at(x, 8 * T - 24)[3] > 0, 'the head above the wall is lit up again');
  for (let y = 8 * T - 16; y < 8 * T + 16; y += 2) assert.equal(over.at(x, y)[3], 0, `nothing of them on the wall at row ${y - 8 * T}`);
});

test('a foe keeps its glowing rim behind the wall in front of it, and in front of the wall behind it', () => {
  const s = yard();
  done(s, 'wall', 5, 8);
  s.foes.push({ id: 7, kind: 'husk', x: 5 * T + 16, y: 7 * T + 16, z: 0, hp: { hp: 5, max: 5 }, st: {} });
  const S = scene(s); S.draw();
  const L = new LightLayer(RENDER_DEFAULTS), rims = () => { const g = S.picture(); L.drawEmissive(g, S.view, 0, S.E); return g; };
  let g = rims();
  assert.ok(g.at(5 * T + 16, 8 * T - 24)[3] > 0 || g.at(5 * T + 9, 8 * T - 24)[3] > 0, 'its head glows');
  assert.equal(g.at(5 * T + 16, 8 * T - 12)[3], 0, 'no glow through the wall');
  s.foes[0].y = 9 * T + 16; S.E.motion.clear(); S.draw(); g = rims();
  assert.ok(g.at(5 * T + 16, 9 * T + 6)[3] > 0, 'south of the wall the whole of it glows');
});

test('a wall light sorts by its face, whatever its place in the list of buildings', () => {
  const s = yard(), wall = done(s, 'wall', 5, 8), light = (rot) => ({ ...done(s, 'wall_torch', 5, 8, rot) });
  const lights = [0, 1, 2, 3].map((r) => { light(r); return s.bld[s.bld.length - 1]; });
  s.bld.reverse();   // the lights now come before their wall, as in a slot used again
  const c = man(s, 6, 8), S = scene(s); S.draw();
  const at = lights.map((b) => place(S.E, b)), w = place(S.E, wall);
  assert.ok(at[2] > w, 'on the south face: over the wall');
  assert.ok(at[0] < w, 'on the north face: behind it');
  assert.ok(at[1] < place(S.E, c), 'someone who walks past the east face goes in front');
});

test('a wall light and its glow share one place: beside the wall on its sides, over its top edge on the north', () => {
  const s = yard();
  done(s, 'wall', 5, 8);
  const at = (rot) => ({ ...hangOf(s, { x: 5, y: 8, rot }) });
  assert.equal(at(1).x, 6 * T); assert.equal(at(3).x, 5 * T);
  assert.equal(at(1).y, at(3).y);
  assert.ok(at(1).y <= 8 * T + 16, 'its foot ends over the cap of the wall that runs on to the south');
  assert.equal(at(0).top, 8 * T - 16, 'a built wall stands half a tile over its own');
  assert.ok(at(0).y - 16 < at(0).top, 'the flame burns above that edge');
  assert.equal(hangOf(s, { x: 9, y: 9, rot: 0 }).top, 9 * T, 'rock ends at its tile');
});

test('a fire burns on the piece it is on and behind the person in front of it', () => {
  const s = yard(), shelf = done(s, 'shelf', 5, 8), c = man(s, 5, 9), q = [8 * G.W + 5, 80, 5], S = scene(s);
  S.ctx.fires = [q]; S.draw();
  assert.ok(place(S.E, q) > place(S.E, shelf), 'over the shelf');
  assert.ok(place(S.E, q) < place(S.E, c), 'behind whoever stands before it');
});

test('someone on the upper end of a bed is in front of the bed', () => {
  const s = yard(), bed = done(s, 'bed', 5, 8), c = man(s, 5, 8), S = scene(s);
  s.rt.occ[8 * G.W + 5] = s.rt.occ[9 * G.W + 5] = s.bld.indexOf(bed);
  S.draw();
  assert.ok(place(S.E, c) > place(S.E, bed));
});

test('in water someone stands lower, with nothing of them under the line of the water', () => {
  const w = wadeFrame(MAN, 5), top = (sp) => { const g = sp.c.getContext('2d'); for (let y = 0; y < sp.c.height; y++) if (g.at(4, y)[3]) return y; return -1; };
  assert.equal(top(MAN), 0); assert.equal(top(w), 5);
  assert.deepEqual([...w.c.getContext('2d').at(4, MAN.c.height - 1)].slice(0, 3), [0xbc, 0xd1, 0xd3], 'the water closes over the last row');
  assert.equal(wadeFrame(MAN, 5), w, 'made once');
  const s = yard(); man(s, 5, 8);
  s.L.terrain[8 * G.W + 5] = TER.DEEP;
  const S = scene(s); S.draw();
  assert.equal(S.E.lit[0], w, 'deep water: up to the shoulders');
  const bridge = done(s, 'bridge_wood', 5, 8); s.rt.occ[8 * G.W + 5] = s.bld.indexOf(bridge); S.draw();
  assert.equal(S.E.lit[0], MAN, 'on a bridge: dry');
});

test('the water of a level lies under what stands in it: only jets, mist and splashes are drawn after the entities', () => {
  resetBus();
  const r = { d3: false, viewZ: 0, settings: {} }, layer = installFluidRender(r), calls = [];
  layer.draw = () => calls.push('water'); layer.drawOver = () => calls.push('over');
  for (const f of BUS.draw.world.slice(0, 1)) f(null, {}, {}, 0);
  assert.deepEqual(calls, ['over']);
  layer.under(null, {}, {}, 0);
  assert.deepEqual(calls, ['over', 'water']);
  layer.unhook();
});

test('a lit window glows where the kit draws its pane', () => {
  for (const [mask, pane] of [[0, PANE], [4, PANE_NS]]) {
    const rects = [], g = { fillStyle: '', fillRect(x, y, w, h) { rects.push([x, y, w, h]); } };
    PARTS2.wallmark(new Px(g, 0, 0), { W: 16, H: 16, key: 'window', mask });
    const [x, y, w, h] = rects[1];   // the frame, then the pane
    assert.deepEqual([x, y, w, h].map((v) => v * 2), [...pane], `mask ${mask}`);
  }
});

test('the pillows of a double bed are where its sleepers lay their heads', async () => {
  const { PARTS } = await import('../../js/engine/art/kit.js');
  const pillows = (rot) => { const out = [], g = { fillStyle: '', fillRect(x, y, w, h) { if (this.fillStyle === '#fffaf0') out.push([x, y, w, h]); } }; PARTS.pillow(new Px(g, 0, 0), { W: 32, H: 32, rot }); return out; };
  const n = pillows(0), so = pillows(2), e = pillows(1), w = pillows(3);
  assert.equal(n.length, 2); assert.equal(so.length, 2);   // one in each tile across, as drawSleeper lays them
  for (const [k, q] of [[0, n], [2, so]]) for (const t of [0, 1]) assert.ok(q[t][0] >= t * 16 && q[t][0] + q[t][2] <= t * 16 + 16, `rot ${k}: pillow ${t} in its own half`);
  assert.ok(n[0][1] < 8 && so[0][1] > 16, 'at the head end');
  assert.ok(e[0][0] > 16 && w[0][0] < 8);
});

test('moss and leaves on a round roof fall on the roof, not on the ground beside it', async () => {
  const { CITYSTYLE_PARTS } = await import('../../js/engine/art/citystyle.js'), { PAL, RAMP } = await import('../../js/engine/art/palette.js');
  for (const [part, people, colour] of [['cs.stall', 'murrow', PAL.moss2], ['cs.stall', 'sylvari', RAMP.grass[3]], ['cs.gate', 'sylvari', RAMP.grass[2]]]) {
    const on = new Set(); let dots = 0, bare = 0;
    const g = { fillStyle: '', fillRect(x, y, w, h) {
      if (w === 1 && h === 1 && this.fillStyle === colour) { dots++; if (!on.has(`${x},${y}`)) bare++; }
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) on.add(`${i},${j}`);
    } };
    CITYSTYLE_PARTS[part](new Px(g, 0, 0), { W: part === 'cs.gate' ? 64 : 32, H: 16, key: `citystyle.${people}.${part.slice(3)}`, id: `citystyle.${people}.${part.slice(3)}` });
    assert.ok(dots > 10, `${people} ${part}: dotted`);
    assert.ok(bare <= 7, `${people} ${part}: ${bare} dots on bare ground`);   // the leaf roof's own fringe hangs free
  }
});

test('a person drawn over the dark never looks darker in half light than in full dark', async () => {
  const { overDark } = await import('../../js/engine/render/entities.js'), { darkOf } = await import('../../js/engine/render/light.js');
  let last = 0;
  for (let lv = 0; lv <= 3; lv += 0.05) { const k = overDark(lv), kept = k + (1 - k) * (1 - darkOf(lv)); assert.ok(kept >= last - 1e-9 && kept > 0.89, `level ${lv.toFixed(2)}: ${kept.toFixed(3)} of the colour kept`); last = kept; }
  assert.equal(overDark(3), 0, 'nothing is drawn twice in full light');
});

test('the wash of a zone and of a planned building lies on the ground: over people in the light only their borders are drawn', async () => {
  const { OverlayLayer } = await import('../../js/engine/render/overlays.js');
  const s = yard(), O = new OverlayLayer(), z = 1;
  s.zones = []; s.zones[0] = { id: z, type: 'stockpile' };
  for (let y = 4; y < 9; y++) for (let x = 4; x < 9; x++) s.L.zone[y * G.W + x] = z;
  addBuilding(s, 'table', 12, 5, 0, 'oak', { st: 'bp' });
  O.set('zones', true);
  let log = [];
  const pic = (name) => ({ c: { name }, w: T, h: T });
  const kit = { zoneSprite: (type, edges, i, border) => pic(border ? 'zone border' : 'zone whole'), ghostSprite: (w, h, border) => pic(border ? 'plan border' : 'plan whole') };
  const g = { globalAlpha: 1, drawImage(c, x, y) { log.push([c.name, Math.floor(x / T), Math.floor(y / T), this.globalAlpha]); } };
  const view = { x0: 0, y0: 0, x1: 20 * T, y1: 14 * T, z: 1 }, ctx = (lv) => ({ kit, scale: 1, time: 0, footOf: () => [2, 1], sizeOf: () => 1, levelOf: () => lv });
  O.drawUnder(g, s, view, ctx(3));
  assert.equal(log.filter((q) => q[0] === 'zone whole' && q[3] === 1).length, 25, 'the whole zone lies on the ground');
  assert.deepEqual(log.filter((q) => q[0] === 'plan whole').map((q) => q.slice(1, 3)), [[12, 5]]);
  log = []; O.draw(g, s, view, ctx(3));
  assert.ok(!log.some((q) => / whole/.test(q[0])), 'in the light nothing washes over people');
  assert.equal(log.filter((q) => q[0] === 'zone border').length, 16, 'the border, round the edge only');
  assert.equal(log.filter((q) => q[0] === 'plan border').length, 1);
  log = []; O.draw(g, s, view, ctx(0));
  assert.equal(log.filter((q) => q[0] === 'zone whole').length, 25, 'in the dark the zone still shows');
  assert.ok(log.every((q) => !/zone whole/.test(q[0]) || q[3] < 1), 'and more thinly');
});

test('the water of a broad fall is one sheet: no ground shows between two falling tiles, and only its outer ends have an edge', async () => {
  const { WaterFx } = await import('../../js/engine/render/waterfx.js');
  const fx = new WaterFx(); fx.calm = true; fx.fallCol = (fl, ter, i) => i === 10 || i === 11;
  const columns = (x, i) => { const seen = new Set(); fx.sheet({ fillStyle: '', fillRect(px, py, w, h) { if (h === T) for (let q = 0; q < w; q++) seen.add(px + q); } }, x, 0, 0, null, null, i); return seen; };
  const a = columns(10, 10), b = columns(11, 11);
  for (let q = 10 * T + 2; q < 12 * T - 2; q++) assert.ok(a.has(q) || b.has(q), `dry strip at ${q - 10 * T}`);
  assert.ok(!a.has(10 * T) && !b.has(12 * T - 1), 'the outer ends stay narrower than the tile');
});

test('a crowd in the dark is drawn again on one canvas: the same picture as one by one, for far less work', () => {
  const s = yard();
  for (let x = 4; x < 14; x += 3) done(s, 'wall', x, 8);
  for (let k = 0; k < 90; k++) { const c = man(s, 4, 5, k + 1); c.x += (k * 53) % (4 * T); c.y += (k * 37) % (3 * T); }
  const S = scene(s); S.draw();
  let calls = 0;
  const real = Ctx.prototype.drawImage;
  Ctx.prototype.drawImage = function (...a) { calls++; return real.apply(this, a); };
  const lv = (i) => (((i % G.W) >> 1) & 1 ? 0 : 1.4), over = (many) => { S.E.many = many; calls = 0; const g = S.picture(); S.E.drawOverDark(g, lv); return [g, calls]; };
  try {
    const [one, slow] = over(1e9), [all, fast] = over(0);
    let off = 0, seen = 0;
    for (let i = 0; i < one.canvas.data.length; i++) { const d = Math.abs(one.canvas.data[i] - all.canvas.data[i]); if (one.canvas.data[i]) seen++; if (d > off) off = d; }
    assert.ok(seen > 1000, 'people are lit up again');
    assert.ok(off <= 3, `the two pictures differ by ${off}`);
    assert.ok(fast <= 90 * 2 + 4 + 1, `${fast} pictures drawn for 90 people (one by one: ${slow})`);
    assert.ok(slow > fast * 3, `one by one ${slow}, together ${fast}: the crowd overlaps, or this proves nothing`);
  } finally { Ctx.prototype.drawImage = real; }
});
