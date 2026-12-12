// v0.8 BRG: bridges over water (js/game/work/bridges.js, js/data/bridges2.js). BRIDGES2 is forced on per test with
// setBridges2 (off in flags.js until the ship step). The scene: a 40 x 40 map with levels, level 1 (the surface) grass with
// a 10-tile-wide river of deep water from x 14 to 23 (shallow tiles where a test wants a pier), banks on both sides.
// Cavern pools (water on a floor voxel, fluid depth) are checked by the span rule and the water test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, tx, ty, N } from '../../js/game/core/grid.js';
import { structDef } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import * as I from '../../js/game/work/items.js';
import * as B from '../../js/game/work/bridges.js';
import { colTile } from '../../js/game/work/reserve.js';
import { findPath, GOAL, drownStep, deepWater, swimWater } from '../../js/game/systems/pathing.js';
import { SIDE, DECK_DEFS } from '../../js/game/world/pass.js';
import { activate, fluidStep, fluidBlocked } from '../../js/game/world/fluids.js';
import { lineFrom } from '../../js/game/work/carts.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { BRIDGE2 } from '../../js/data/bridges2.js';

const WI = (w) => WORK_IDS.indexOf(w);
const Z = 1, X0 = 14, X1 = 23, Y = 10;
const on = (fn) => { B.setBridges2(true); try { return fn(); } finally { B.setBridges2(null); } };
const v = (x, y) => idx(x, y, Z);
/** The scene; pierAt: x columns of the pool that are shallow (fluid 2) on row Y. */
function scene(seed, { pierAt = [], builders = 1, wood = 300 } = {}) {
  installSim({ stage: '1a', reset: true, checks: false });
  const s = createColony(seed, { w: 40, d: 2, zS: 1, terrain: TER.ROCK });
  s.L.fluid = new Uint8Array(N);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    s.L.terrain[v(x, y)] = x >= X0 && x <= X1 ? (pierAt.includes(x) && y === Y ? TER.SHALLOW : TER.DEEP) : TER.GRASS;
  }
  s.L.mat.fill(3);
  s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s);
  for (let k = 0; k < builders; k++) {
    const id = s.next.col++;
    const c = newColonist(id, { name: `B${id}`, x: ctrW(8 + k), y: ctrW(Y + 2), z: Z });
    c.prio.fill(0); c.prio[WI('build')] = 1; c.prio[WI('haul')] = 0;
    s.col.push(c);
  }
  if (wood) I.spawn(s, 'wood', 'pine', 0, Math.min(75, wood), 6, Y, { z: Z });
  if (wood > 75) I.spawn(s, 'wood', 'pine', 0, Math.min(75, wood - 75), 6, Y + 1, { z: Z });
  if (wood > 150) I.spawn(s, 'wood', 'pine', 0, Math.min(75, wood - 150), 6, Y + 2, { z: Z });
  if (wood > 225) I.spawn(s, 'wood', 'pine', 0, Math.min(75, wood - 225), 6, Y + 3, { z: Z });
  return s;
}
const plan = (s, mat = 'wood', a = [X0 - 1, Y], b = [X1 + 1, Y]) => applyCommand(s, { t: 'bridgePlan', x0: a[0], y0: a[1], x1: b[0], y1: b[1], z: Z, mat });
const reach = (s, from, to) => { const r = findPath(s, from, to, GOAL.TILE, SIDE.COL); return r && r.tiles && r.tiles.length ? r.tiles : null; };

test('BRG data: three deck rows, hidden flags, and the span rule per material', () => {
  installSim({ stage: '1a', reset: true });
  for (const m of BRIDGE2.mats) {
    const d = structDef(BRIDGE2.defs[m]);
    assert.ok(d && d.kind === 'construct' && d.cost && d.work > 0, m);
    assert.ok(DECK_DEFS.has(d.id), `${m} is a walkable deck`);
  }
  assert.deepEqual([BRIDGE2.span.wood, BRIDGE2.span.stone, BRIDGE2.span.metal], [8, 14, 20]);
});

test('BRG spans: valid and invalid drags (banks, water, land, the deep run, piers, snapping, cost)', () => on(() => {
  const s = scene('BRG-1');
  // 10 tiles over deep water: too far for wood (8), fine for stone (14) and metal (20)
  let p = B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y }, Z, 'wood');
  assert.equal(p.ok, false); assert.equal(p.why, 'brg2.why.span'); assert.equal(p.run, 10);
  p = B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y }, Z, 'stone');
  assert.equal(p.ok, true); assert.equal(p.len, 10); assert.deepEqual(p.cost, { block: 50 });
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y }, Z, 'metal').ok, true);
  // a slightly crooked drag snaps to its row
  p = B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y + 2 }, Z, 'stone');
  assert.equal(p.ok, true); assert.ok(p.tiles.every((i) => ty(i) === Y));
  // starting in the water, ending in the water, stopping short, passing the far bank
  assert.equal(B.planSpan(s, { x: X0, y: Y }, { x: X1 + 1, y: Y }, Z, 'stone').why, 'brg2.why.startWater');
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1, y: Y }, Z, 'stone').why, 'brg2.why.endWater');
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 3, y: Y }, Z, 'stone').why, 'brg2.why.landMid');
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y }, { x: X0, y: Y }, Z, 'stone').why, 'brg2.why.short');
  // dry land to dry land with no water between is no bridge
  assert.equal(B.planSpan(s, { x: 2, y: Y }, { x: 9, y: Y }, Z, 'wood').why, 'brg2.why.landMid');
  // a rock bank is no bank
  s.L.terrain[v(X0 - 1, Y + 5)] = TER.ROCK; initRuntime(s);
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y + 5 }, { x: X1 + 1, y: Y + 5 }, Z, 'stone').why, 'brg2.why.startBank');
  // piers: shallow tiles split the deep run (4 + pier + 5): wood is fine now
  const s2 = scene('BRG-1b', { pierAt: [X0 + 4] });
  p = B.planSpan(s2, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y }, Z, 'wood');
  assert.equal(p.ok, true, p.why); assert.deepEqual(p.piers, [4]); assert.equal(p.run, 5);
  // a cavern pool: water on a rough floor (fluid 5 deep, fluid 2 shallow), and ember is never water
  for (let x = X0; x <= X1; x++) { s.L.terrain[v(x, 30)] = TER.ROUGH; s.L.fluid[v(x, 30)] = x === X0 + 5 ? 2 : 5; }
  initRuntime(s);
  p = B.planSpan(s, { x: X0 - 1, y: 30 }, { x: X1 + 1, y: 30 }, Z, 'wood');
  assert.equal(p.ok, true, p.why); assert.deepEqual(p.piers, [5]);
  s.L.fluid[v(X0 + 2, 30)] = 5 | 8; initRuntime(s);
  assert.equal(B.planSpan(s, { x: X0 - 1, y: 30 }, { x: X1 + 1, y: 30 }, Z, 'metal').why, 'brg2.why.blocked');
  // too long for any material: 41 tiles
  assert.ok(BRIDGE2.maxLen < 41);
  // the command refuses what the preview refuses, and a built tile is busy
  assert.equal(plan(s, 'wood').ok, false);
  const r = plan(s, 'stone');
  assert.equal(r.ok, true); assert.equal(r.n, 10);
  assert.equal(B.planSpan(s, { x: X0 - 1, y: Y }, { x: X1 + 1, y: Y }, Z, 'stone').why, 'brg2.why.busy');
  assert.equal(B.bridgesOf(s).length, 1);
}));

/** Run until the bridge is done, recording the order decks finish and where builders stand. */
function buildOut(s, maxTicks = 60000) {
  const g = B.bridgesOf(s)[0];
  const order = [];
  const done = new Set();
  let swam = 0;
  for (let t = 0; t < maxTicks; t++) {
    tick(s);
    for (let k = 0; k < g.t.length; k++) {
      const d = B.deckOf(s, g, k);
      if (d && d.st === 'done' && !done.has(k)) { done.add(k); order.push(k); }
    }
    for (const c of s.col) {
      const i = colTile(c);
      const k = g.t.indexOf(i), d = k >= 0 ? B.deckOf(s, g, k) : null;
      if (B.waterAt(s, i) === 2 && !(d && d.st === 'done')) swam++;
    }
    if (done.size === g.t.length) return { g, order, swam, ticks: t + 1 };
  }
  return { g, order, swam, ticks: -1 };
}

test('BRG build: builders lay the deck from the banks outward, never in the water; the path crosses after', () => on(() => {
  const s = scene('BRG-2', { pierAt: [X0 + 4], builders: 2 });
  const west = v(X0 - 3, Y), east = v(X1 + 3, Y);
  assert.equal(reach(s, west, east), null, 'no way across before');
  assert.equal(plan(s, 'wood').ok, true);
  const { g, order, swam, ticks } = buildOut(s);
  assert.ok(ticks > 0, 'the bridge was finished');
  assert.equal(swam, 0, 'no builder stood in deep water off a finished deck');
  const seen = new Set();
  for (const k of order) {
    const ok = k === 0 || k === g.t.length - 1 || seen.has(k - 1) || seen.has(k + 1);
    assert.ok(ok, `deck ${k} was laid next to a bank or a finished deck (order ${order.join(',')})`);
    seen.add(k);
  }
  for (const i of g.t) assert.equal(s.rt.walkCost[i], BRIDGE2.walk10, 'a finished deck walks at 10');
  const path = reach(s, west, east);
  assert.ok(path && path.length, 'a path crosses the bridge');
  // a cart line runs across the decks between two track pieces
  for (const x of [X0 - 1, X1 + 1]) { const b = addBuilding(s, 'track', x, Y, 0, null, { z: Z }); completeBuilding(s, b); }
  assert.ok(lineFrom(s, v(X0 - 1, Y)).has(v(X1 + 1, Y)), 'carts ride the deck');
}));

test('BRG footing: no one drowns or swims on a finished deck; the water beside it is as deep as ever', () => on(() => {
  const s = scene('BRG-2b', { wood: 0 });
  assert.equal(plan(s, 'stone').ok, true);
  const g = B.bridgesOf(s)[0];
  for (let k = 0; k < g.t.length; k++) completeBuilding(s, B.deckOf(s, g, k));
  const mid = g.t[4];
  assert.equal(deepWater(s, mid), false); assert.equal(swimWater(s, mid), false);
  assert.equal(deepWater(s, v(X0 + 4, Y + 1)), true, 'the river beside the deck is deep');
  const c = s.col[0];
  c.x = ctrW(X0 + 4); c.y = ctrW(Y); c.path = null;
  for (let t = 0; t < 2000; t++) drownStep(s, c);
  assert.equal(c.hp.drown, undefined, 'no drowning count on the deck');
  assert.ok(!c.hp.dead);
}));

test('BRG water: fluid runs under a finished deck exactly as with no bridge', () => on(() => {
  const mk = (withBridge) => {
    const s = scene('BRG-3', { wood: 0 });
    if (withBridge) {
      assert.equal(plan(s, 'stone').ok, true);
      for (const g of B.bridgesOf(s)) for (let k = 0; k < g.t.length; k++) completeBuilding(s, B.deckOf(s, g, k));
    }
    // a cavern pool on row Y under the deck: rock on both sides of the row, rough floor, a surge of water at one end
    for (let x = X0; x <= X1; x++) { s.L.terrain[v(x, Y - 1)] = TER.ROCK; s.L.terrain[v(x, Y + 1)] = TER.ROCK; s.L.terrain[v(x, Y)] = TER.ROUGH; s.L.fluid[v(x, Y)] = 1; }
    s.L.terrain[v(X0 - 1, Y)] = TER.ROCK; s.L.terrain[v(X1 + 1, Y)] = TER.ROCK;
    initRuntime(s);
    s.L.fluid[v(X0, Y)] = 7;
    activate(s, v(X0, Y));
    for (let k = 0; k < 30; k++) fluidStep(s, 'water');
    return s;
  };
  const a = mk(true), b = mk(false);
  assert.equal(fluidBlocked(a, v(X0 + 4, Y)), false);
  assert.ok(a.L.fluid[v(X0 + 2, Y)] > 1, 'water spread along the pool under the deck');
  assert.ok(a.rt.occ[v(X0 + 2, Y)] >= 0, 'with the deck standing over it');
  assert.deepEqual(Array.from(a.L.fluid), Array.from(b.L.fluid), 'the same water with and without the bridge');
}));

test('BRG take down: one builder from a bank, everyone on it steps to a bank, half the wood comes back', () => on(() => {
  const s = scene('BRG-4', { wood: 0 });
  assert.equal(plan(s, 'stone').ok, true);
  const g = B.bridgesOf(s)[0];
  for (let k = 0; k < g.t.length; k++) completeBuilding(s, B.deckOf(s, g, k));
  // a walker in the middle of the bridge
  const id = s.next.col++;
  const w = newColonist(id, { name: 'W', x: ctrW(X0 + 4), y: ctrW(Y), z: Z });
  w.prio.fill(0); s.col.push(w);
  assert.equal(applyCommand(s, { t: 'bridgeTake', id: g.id }).ok, true);
  assert.equal(applyCommand(s, { t: 'bridgeTake', id: g.id }).ok, false, 'already coming down');
  let t = 0;
  for (; t < 20000 && B.bridgesOf(s).length; t++) tick(s);
  assert.equal(B.bridgesOf(s).length, 0, 'the bridge is gone');
  for (const i of g.t) { assert.equal(s.rt.occ[i], -1); assert.equal(s.rt.walkCost[i], 0); }
  const wi = colTile(w);
  assert.ok(wi === g.a || wi === g.b || s.rt.walkCost[wi] > 0, 'the walker stands on a bank');
  assert.ok(tx(wi) < X0 || tx(wi) > X1, 'off the water');
  const blocks = s.items.reduce((n, it) => n + (it && it.k === 'block' ? it.n : 0), 0);
  assert.equal(blocks, Math.floor((5 * 10 * BRIDGE2.refundPct) / 100), 'half the blocks back');
  for (const it of s.items) if (it) assert.ok(it.x < X0 || it.x > X1, 'refunds lie on a bank');
}));

test('BRG cut: deconstructing one deck or cancelling a blueprint takes the whole bridge down', () => on(() => {
  const s = scene('BRG-5', { wood: 0 });
  assert.equal(plan(s, 'stone').ok, true);
  const g = B.bridgesOf(s)[0];
  completeBuilding(s, B.deckOf(s, g, 0));
  // cancel a blueprint in the middle: the unfinished decks go, the finished one is marked
  assert.equal(applyCommand(s, { t: 'deconstruct', ids: [B.deckOf(s, g, 5).id] }).ok, true);
  for (let t = 0; t < BRIDGE2.every * 2; t++) tick(s);
  assert.ok(g.x, 'coming down');
  for (let k = 1; k < g.t.length; k++) assert.equal(B.deckOf(s, g, k), null, `blueprint ${k} cancelled`);
  assert.ok(B.deckOf(s, g, 0).dcon, 'the finished deck is marked');
}));

test('BRG save: a bridge half built reloads to the same hash and plays on the same', () => on(() => {
  const s = scene('BRG-6', { pierAt: [X0 + 4] });
  assert.equal(plan(s, 'wood').ok, true);
  for (let t = 0; t < 2500; t++) tick(s);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.bridges2, s.colony.bridges2);
  for (let t = 0; t < 1500; t++) { tick(s); tick(a); }
  assert.equal(stateHash(a), stateHash(s), 'the same after 1500 more ticks');
}));

test('BRG off: the commands refuse, no record is made, the hold hashes as before', () => {
  B.setBridges2(false);
  try {
    const s = scene('BRG-7');
    const h0 = stateHash(s);
    assert.equal(plan(s, 'stone').ok, false);
    assert.equal(applyCommand(s, { t: 'bridgeTake', id: 1 }).ok, false);
    assert.equal(s.colony.bridges2, undefined);
    assert.equal(stateHash(s), h0);
    const s2 = scene('BRG-7');
    for (let t = 0; t < 600; t++) { tick(s); tick(s2); }
    assert.equal(stateHash(s), stateHash(s2));
    assert.equal(s.colony.bridges2, undefined);
  } finally { B.setBridges2(null); }
});
