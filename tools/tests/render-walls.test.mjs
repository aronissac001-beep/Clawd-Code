// Walls and objects that never look broken (owner C with D for art; the RENDER pass of v0.6.2). Node only: the
// wall masks and depth keys are pure bookkeeping, and the painters run against a recording context (every
// fillRect is kept), so no canvas is needed. The browser pictures are in docs/render-fix.png.
//   1. wallMask: rock to the south sets ROCK_S (the cap runs down to the rock: no strip of bare floor); a wall
//      block does not join a fence (it keeps its face), while the fence still joins the wall;
//   2. a window, an arrow slit and iron bands on a piece with a wall to the south sit on its cap (they floated
//      below it, or hid behind the next piece of a north-south run);
//   3. the cap of a wall north of rock reaches row 15; the palisade's stakes show only at the top end of a run;
//   4. the kiln family (kiln, glassworks, charcoal kiln, blast furnace) paints nothing outside its dome;
//   5. a door sorts before a colonist standing in its doorway (an open door's dark opening hid them), and walls
//      and furniture still sort by their foot.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const { resetBus } = await import('../../js/game/core/bus.js');
const G = await import('../../js/game/core/grid.js');
const { TER } = G;
const { addBuilding } = await import('../../js/game/core/apply.js');
const { installWorld } = await import('../../js/game/world/terrain.js');
const { wallMask, ROCK_S } = await import('../../js/engine/art/index.js');
const { PARTS, TOP } = await import('../../js/engine/art/kit.js');
const { PARTS2 } = await import('../../js/engine/art/kit2.js');
const { Px } = await import('../../js/engine/art/pixel.js');
const { RAMP, PAL } = await import('../../js/engine/art/palette.js');
const { EntityLayer } = await import('../../js/engine/render/entities.js');
const { drawMarks } = await import('../../js/engine/art/combat2.js');
const { bodyRow } = await import('../../js/engine/art/people.js');
const { RENDER_DEFAULTS } = await import('../../js/engine/render/config.js');

/** A recording 2D context: every fillRect as [x, y, w, h, colour]. */
function recorder() {
  const rects = [];
  const g = { fillStyle: '', fillRect(x, y, w, h) { rects.push([x, y, w, h, this.fillStyle]); } };
  return { g, rects, p: new Px(g, 0, 0) };
}
const po = (key, mask = 0, extra = {}) => ({ W: 16, H: 16, rot: 0, mask, open: 0, v: 0, n: 0, cold: 0, fill: 0, mat: null, fam: 'stone', r: RAMP.granite, key, ...extra });

function yard() {
  resetBus(); installWorld();
  const s = createColony('WALLS', { w: 32 });
  for (let i = 0; i < G.PLANE; i++) s.L.terrain[i] = TER.DIRT;
  initRuntime(s);
  return s;
}
const at = (x, y) => y * G.W + x;
const done = (s, def, x, y, mat = 'granite') => addBuilding(s, def, x, y, 0, mat, { st: 'done' });

test('wallMask: rock to the south sets ROCK_S; a wall block does not join a fence, the fence joins the wall', () => {
  const s = yard();
  s.L.terrain[at(5, 6)] = TER.ROCK;
  const w = done(s, 'wall', 5, 5), w2 = done(s, 'wall', 6, 5);
  const m = wallMask(s, w);
  assert.equal(m & 4, 4, 'rock south joins');
  assert.equal(m & ROCK_S, ROCK_S, 'and is marked as rock');
  assert.equal(m & 2, 2, 'the wall to the east joins');
  assert.equal(wallMask(s, w2) & ROCK_S, 0, 'no rock south of the second wall');
  const f = done(s, 'fence', 7, 5, null);
  assert.equal(wallMask(s, w2) & 2, 0, 'a wall keeps its east edge beside a low fence');
  assert.equal(wallMask(s, f) & 8, 8, 'the fence rails still run to the wall');
  const w3 = done(s, 'wall', 10, 10), f2 = done(s, 'fence', 10, 11, null);
  assert.equal(wallMask(s, w3) & 4, 0, 'a wall over a fence keeps its face');
  assert.equal(wallMask(s, f2) & 1, 1, 'the fence joins the wall above it');
  const d = done(s, 'door', 11, 10, null);
  assert.equal(wallMask(s, w3) & 2, 2, 'a door is full height: the wall joins it');
  assert.equal(wallMask(s, d) & 8, 8);
});

test('a window, an arrow slit and iron bands sit on the cap of a piece with a wall to the south', () => {
  for (const key of ['window', 'embrasure', 'rwall']) {
    const face = recorder(); PARTS2.wallmark(face.p, po('struct.' + key, 0));
    assert.ok(face.rects.length > 0, key + ' draws on the face');
    for (const [, y, , h] of face.rects) assert.ok(y >= 8 && y + h <= 16, `${key} face mark inside the face rows (y ${y}, h ${h})`);
    const cap = recorder(); PARTS2.wallmark(cap.p, po('struct.' + key, 4));
    assert.ok(cap.rects.length > 0, key + ' still shows in a north-south run');
    for (const [, y, , h] of cap.rects) assert.ok(y >= -8 && y + h <= 8, `${key} cap mark inside the cap rows (y ${y}, h ${h})`);
  }
  const top = recorder(); PARTS2.wallmark(top.p, po('struct.palisade', 4));
  assert.ok(top.rects.some(([, y]) => y < -8), 'palisade stakes at the top end of a run');
  const mid = recorder(); PARTS2.wallmark(mid.p, po('struct.palisade', 5));
  assert.equal(mid.rects.length, 0, 'no stakes poking into the cap of the piece above');
  assert.ok(TOP.wallblock >= 13, 'the stakes fit in the sprite (they were cut off at the top)');
});

test('the cap of a wall north of rock runs down to the rock; a wall north of a wall stops at row 7', () => {
  const lowest = (rects) => Math.max(...rects.map(([, y, , h]) => y + h));
  for (const fam of ['stone', 'wood']) {
    const r = fam === 'wood' ? RAMP.wood : RAMP.granite;
    const wall = recorder(); PARTS.wallblock(wall.p, po('struct.wall', 4, { fam, r }));
    assert.equal(lowest(wall.rects), 8, `${fam}: a wall to the south draws its own cap up to row 8`);
    const rock = recorder(); PARTS.wallblock(rock.p, po('struct.wall', 4, { fam, r, fill: 1 }));
    assert.equal(lowest(rock.rects), 16, `${fam}: rock to the south: the cap meets the rock`);
    const open = recorder(); PARTS.wallblock(open.p, po('struct.wall', 0, { fam, r, fill: 1 }));
    assert.equal(lowest(open.rects), 16, `${fam}: nothing south: the face`);
  }
});

test('the kiln family paints nothing outside its dome (no specks past the silhouette)', () => {
  for (const [key, w, h] of [['struct.kiln', 2, 2], ['struct.glassworks', 2, 2], ['struct.charkiln', 2, 2], ['struct.blastfurnace', 2, 3], ['struct.blastfurnace', 3, 2]]) {
    const R = recorder();
    const o = po(key, 0, { W: w * 16, H: h * 16, fam: 'stone' });
    PARTS2.kiln(R.p, o);
    const top = key === 'struct.blastfurnace' ? -14 : -8, Hh = o.H;
    const span = new Map();
    // the body rows: the first full-width run of each row is the dome's extent there
    for (const [x, y, rw, rh] of R.rects) if (rh === 1 && y >= top && y < Hh - 1 && !span.has(y) && rw > 1) span.set(y, [x, x + rw]);
    let bad = 0;
    for (const [x, y, rw, rh] of R.rects) for (let yy = y; yy < y + rh; yy++) {
      const sp = span.get(yy);
      if (!sp) continue;
      if (x < sp[0] || x + rw > sp[1]) bad++;
    }
    assert.equal(bad, 0, `${key} ${w} x ${h}: ${bad} fills outside the dome`);
  }
});

test('a door sorts before a colonist in its doorway; walls and furniture sort by their foot', () => {
  const s = yard();
  for (let x = 3; x <= 7; x++) if (x !== 5) done(s, 'wall', x, 8);
  const door = done(s, 'door', 5, 8, null);
  const bed = done(s, 'bed', 3, 9, 'wood');
  const c = s.col[0] || { id: 1, x: 0, y: 0, z: 0, hp: {} };
  if (!s.col.length) s.col.push(c);
  c.x = 5 * G.TILE + 16; c.y = 8 * G.TILE + 16; c.z = 0;
  const E = new EntityLayer(RENDER_DEFAULTS);
  E.setState(s);
  const view = { x0: 0, y0: 0, x1: 32 * G.TILE, y1: 32 * G.TILE, z: 1 };
  const ctx = { footOf: (b) => (b.def === 'bed' ? [1, 2] : [1, 1]), alpha: 1, kit: null };
  E.gather(s, view, ctx);
  const recOf = (e) => E.list.find((r) => r.e === e);
  const rd = recOf(door), rc = E.list.find((r) => r.k === 'col' && r.e === c), rw = E.list.find((r) => r.k === 'bld' && r.e.def === 'wall' && r.e.x === 4);
  assert.ok(rd && rc && rw, 'door, colonist and wall gathered');
  assert.ok(rd.y < rc.y, `door (${rd.y}) before the colonist in its doorway (${rc.y})`);
  assert.ok(rw.y > rc.y, 'a wall still sorts by its foot (over whoever stands behind it)');
  assert.ok(rd.y > 8 * G.TILE, 'the door still draws after anyone north of it');
  assert.equal(recOf(bed).y, 11 * G.TILE - 2, 'a 1 x 2 bed sorts by its foot row');
});

test('someone on a stool or at a shelf draws over it, someone behind it stays behind (v0.11.4)', () => {
  const s = yard();
  const stool = done(s, 'stool', 5, 8, 'wood');
  s.rt.occ = s.rt.occ || new Int32Array(G.PLANE).fill(-1);
  s.rt.occ[8 * G.W + 5] = s.bld.indexOf(stool);
  const c = s.col[0] || { id: 1, x: 0, y: 0, z: 0, hp: {} };
  if (!s.col.length) s.col.push(c);
  const E = new EntityLayer(RENDER_DEFAULTS), view = { x0: 0, y0: 0, x1: 32 * G.TILE, y1: 32 * G.TILE, z: 1 }, ctx = { footOf: () => [1, 1], alpha: 1, kit: null };
  const order = (ty) => { E.setState(s); c.x = 5 * G.TILE + 16; c.y = ty * G.TILE + 16; c.z = 0; E.gather(s, view, ctx); return E.list.find((r) => r.k === 'col' && r.e === c).y - E.list.find((r) => r.e === stool).y; };
  assert.ok(order(8) > 0, 'on the stool: in front of it');
  assert.ok(order(7) < 0, 'a tile north of it: behind it');
  assert.ok(order(9) > 0, 'a tile south of it: in front of it');
});

test('the bandage sits on the chest of short people too, not over their eyes (v0.11.4)', () => {
  const rows = (ty) => { const out = [], g = { set fillStyle(v) { this.c = v; }, fillRect(x, y) { out.push(y); } }; drawMarks(g, { bandage: true, body: true }, 0, 0, { w: 48, h: 48, ty }, 0, 1, true); return Math.min(...out) / 2; };
  for (const id of ['human', 'murrow', 'quillet']) assert.equal(rows(bodyRow(id)), bodyRow(id) + 1, `${id}: on the row below the collar`);
  assert.equal(rows(undefined), 14, 'a sprite without its body row: where a tall body has it');
  assert.equal(bodyRow('human'), 13); assert.equal(bodyRow('murrow'), 16); assert.ok(bodyRow('quillet') >= 16);   // v0.12: the approved figure's body starts a row lower
});
