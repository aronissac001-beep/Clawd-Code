// Remove stairs and ramps (v0.5.0.1; DF's "remove up stairs/ramps"; vdig.js VD.REMOVE, vertical.js removeResult,
// terrain.js removeStair). A miner removes an up stair under a down stair (the down stair opens to air over the
// new floor, the levels part), a ramp with its ramp top (marked from the top), a built stair; a colonist on a
// voxel that loses its stair steps off first, and in a closed shaft the job waits; the region graph, the
// caches and the state hash stay exact; the same scene twice gives the same hash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, PLANE } from '../../js/game/core/grid.js';
import { verifyCaches } from '../../js/game/core/rtcontract.js';
import { validateCommand } from '../../js/game/core/commands.js';
import * as I from '../../js/game/work/items.js';
import { VD, vdigAt, vdigList, designateVertical, cancelVertical } from '../../js/game/work/vdig.js';
import { colTile } from '../../js/game/work/reserve.js';
import { regionDist, compOf, removeResult, removeTarget, walkable } from '../../js/game/world/terrain.js';

const WI = (w) => WORK_IDS.indexOf(w);
/** A w x w x d world: rock below the top level, rough floor on top, a 4 x 4 hall on level 4 (its walls hold the soil ceiling); paint(s) before the runtime. */
function world({ w = 32, d = 6, paint = null, seed = 'STAIR-RM' } = {}) {
  installSim({ stage: '1a', reset: true, checks: true });
  const s = createColony(seed, { w, d, zS: d - 1, terrain: TER.ROCK });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) s.L.terrain[idx(x, y, d - 1)] = TER.ROUGH;
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) s.L.terrain[idx(x, y, 4)] = TER.ROUGH;
  s.L.mat.fill(3);
  if (paint) paint(s);
  s.L.fog.fill(255);
  initRuntime(s);
  return s;
}
function addCol(s, x, y, z, works = {}) {
  const id = s.next.col++;
  const c = newColonist(id, { name: `C${id}`, x: ctrW(x), y: ctrW(y), z });
  c.prio.fill(0);
  for (const [wk, p] of Object.entries(works)) c.prio[WI(wk)] = p;
  s.col.push(c);
  return c;
}
const run = (s, n, until) => { for (let t = 0; t < n; t++) { tick(s); if (until && until(s)) return t + 1; } return n; };
const mark = (s, x, y, z, add = true) => designateVertical(s, { kind: 'removestairs', rect: { x0: x, y0: y, x1: x, y1: y, z }, add });
const stones = (s) => s.items.filter((it) => it && it.k === 'stone').reduce((a, it) => a + it.n, 0);
const ALL = (s) => verifyCaches(s);

test('the command spec lists Remove; the rules leave nothing leading nowhere', () => {
  const s = world({ paint(st) {
    // a 3-level stack at (20, 20): D on 5, UD on 4, U on 3 (in rock below the hall level)
    st.L.terrain[idx(20, 20, 5)] = TER.STAIR_D; st.L.terrain[idx(20, 20, 4)] = TER.STAIR_UD; st.L.terrain[idx(20, 20, 3)] = TER.STAIR_U;
    // a 4-level stack at (22, 20): D 5, UD 4, UD 3, U 2
    st.L.terrain[idx(22, 20, 5)] = TER.STAIR_D; st.L.terrain[idx(22, 20, 4)] = TER.STAIR_UD; st.L.terrain[idx(22, 20, 3)] = TER.STAIR_UD; st.L.terrain[idx(22, 20, 2)] = TER.STAIR_U;
  } });
  assert.equal(validateCommand(s, { t: 'designate', kind: 'removestairs', rect: { x0: 1, y0: 1, x1: 2, y1: 2, z: 4 }, add: true }), null);
  // the middle of a 3-stack: it and both ends go (the ends would lead nowhere)
  assert.deepEqual(removeResult(s, idx(20, 20, 4)), [[idx(20, 20, 4), TER.ROUGH], [idx(20, 20, 5), TER.AIR], [idx(20, 20, 3), TER.ROUGH]]);
  // a 4-stack: the UD neighbours keep their other link
  assert.deepEqual(removeResult(s, idx(22, 20, 3)), [[idx(22, 20, 3), TER.ROUGH], [idx(22, 20, 4), TER.STAIR_U], [idx(22, 20, 2), TER.ROUGH]]);
  // marking the top (a down stair) marks the piece under it; a plain floor or rock is not removable
  assert.equal(removeTarget(s, idx(20, 20, 5)), idx(20, 20, 4));
  assert.equal(removeTarget(s, idx(5, 5, 5)), -1);
  assert.equal(removeTarget(s, idx(25, 25, 3)), -1);
  assert.equal(mark(s, 5, 5, 5).ok, false, 'nothing to remove on plain floor');
  // a mark made on the top answers to Cancel on either level
  assert.equal(mark(s, 20, 20, 5).ok, true);
  assert.equal(vdigAt(s, idx(20, 20, 4)), VD.REMOVE);
  assert.equal(cancelVertical(s, { x0: 19, y0: 19, x1: 21, y1: 21, z: 5 }, ['removestairs']), 1);
  assert.equal(vdigList(s).length, 0);
});

test('removing an up stair under a down stair: the levels part, the down stair opens to air', () => {
  const s = world({ paint(st) { st.L.terrain[idx(4, 4, 5)] = TER.STAIR_D; st.L.terrain[idx(4, 4, 4)] = TER.STAIR_U; } });
  const S = idx(4, 4, 4), D5 = idx(4, 4, 5);
  const m = addCol(s, 3, 3, 5, { mine: 1 });
  const top = idx(3, 3, 5), hall = idx(2, 2, 4);
  assert.ok(regionDist(s, top, hall, 0) < Infinity, 'the hall is reachable down the stair before');
  assert.equal(compOf(s, top, 0), compOf(s, hall, 0));
  const st0 = stones(s);
  const r = mark(s, 4, 4, 4);
  assert.equal(r.ok, true, r.reason);
  assert.equal(vdigAt(s, S), VD.REMOVE);
  const ticks = run(s, 20000, (st) => !vdigList(st).length);
  assert.equal(vdigList(s).length, 0, 'the mark is done');
  assert.equal(s.L.terrain[S], TER.ROUGH, 'the up stair is plain floor');
  assert.equal(s.L.mat[S], 3, 'of its material');
  assert.equal(s.L.terrain[D5], TER.AIR, 'the down stair above is an open hole over the new floor');
  assert.equal(regionDist(s, top, hall, 0), Infinity, 'the hall is cut off from the top now');
  assert.notEqual(compOf(s, top, 0), compOf(s, hall, 0));
  assert.equal(m.z, 5, 'the miner worked it from the top level and stays there');
  assert.ok(walkable(s, colTile(m)), 'standing on floor');
  assert.deepEqual(ALL(s), [], 'every runtime cache equals a rebuild');
  console.log(`# up stair removed in ${ticks} ticks; stone ${st0} -> ${stones(s)}`);
});

test('removing a ramp with its ramp top (marked from the top level)', () => {
  const s = world({ paint(st) { st.L.terrain[idx(2, 4, 4)] = TER.RAMP; st.L.terrain[idx(2, 4, 5)] = TER.RAMP_TOP; } });
  const R = idx(2, 4, 4), RT = idx(2, 4, 5);
  addCol(s, 8, 8, 5, { mine: 1 });
  assert.ok(regionDist(s, idx(8, 8, 5), idx(4, 4, 4), 0) < Infinity, 'the ramp joins the levels');
  const r = mark(s, 2, 4, 5);
  assert.equal(r.ok, true, r.reason);
  assert.equal(vdigAt(s, R), VD.REMOVE, 'the mark sits on the ramp under the top');
  run(s, 20000, (st) => !vdigList(st).length);
  assert.equal(s.L.terrain[R], TER.ROUGH);
  assert.equal(s.L.terrain[RT], TER.AIR, 'the ramp top is open air over the floor');
  assert.equal(regionDist(s, idx(8, 8, 5), idx(4, 4, 4), 0), Infinity);
  assert.deepEqual(ALL(s), []);
});

test('removing a built stair gives the hole back', () => {
  const s = world({ paint(st) { st.L.terrain[idx(5, 5, 5)] = TER.AIR; } });
  addCol(s, 3, 3, 5, { mine: 1, build: 1 });
  I.spawn(s, 'stone', 'granite', 0, 2, 4, 3, { z: 5 });
  assert.equal(designateVertical(s, { kind: 'bstairs', rect: { x0: 5, y0: 5, x1: 5, y1: 5, z: 5 }, add: true, levels: 2 }).ok, true);
  run(s, 40000, (st) => !vdigList(st).length);
  assert.equal(s.L.terrain[idx(5, 5, 5)], TER.STAIR_D);
  assert.equal(s.L.terrain[idx(5, 5, 4)], TER.STAIR_U);
  assert.ok(regionDist(s, idx(3, 3, 5), idx(2, 2, 4), 0) < Infinity);
  assert.equal(mark(s, 5, 5, 4).ok, true);
  run(s, 20000, (st) => !vdigList(st).length);
  assert.equal(s.L.terrain[idx(5, 5, 4)], TER.ROUGH);
  assert.equal(s.L.terrain[idx(5, 5, 5)], TER.AIR, 'the built stair over air is a hole again');
  assert.equal(regionDist(s, idx(3, 3, 5), idx(2, 2, 4), 0), Infinity);
  assert.deepEqual(ALL(s), []);
});

test('a colonist on the stair steps off first; in a closed shaft the job waits', () => {
  // a shaft at (20, 20) through rock: D on 5, U on 4 (no open floor round it on level 4)
  const s = world({ paint(st) { st.L.terrain[idx(20, 20, 5)] = TER.STAIR_D; st.L.terrain[idx(20, 20, 4)] = TER.STAIR_U; } });
  const U = idx(20, 20, 4), D5 = idx(20, 20, 5);
  addCol(s, 16, 16, 5, { mine: 1 });
  const b = addCol(s, 20, 20, 4);
  b.drafted = true;                          // holds where it stands
  assert.equal(mark(s, 20, 20, 4).ok, true);
  run(s, 3000);
  assert.equal(s.L.terrain[U], TER.STAIR_U, 'not removed while someone stands at the shaft foot');
  assert.equal(vdigAt(s, U), VD.REMOVE, 'the mark waits');
  // now b stands on the down stair at the top (open floor round it): b steps off and is not dropped
  b.x = ctrW(20); b.y = ctrW(20); b.z = 5; b.path = null;
  run(s, 20000, (st) => !vdigList(st).length);
  assert.equal(s.L.terrain[U], TER.ROUGH);
  assert.equal(s.L.terrain[D5], TER.AIR);
  assert.equal(b.z, 5, 'b stepped off on its own level instead of falling');
  assert.notEqual(colTile(b), D5);
  assert.ok(walkable(s, colTile(b)), 'onto walkable floor');
  assert.deepEqual(ALL(s), []);
});

test('determinism: the same removal twice gives the same state hash', () => {
  const scene = () => {
    const s = world({ seed: 'STAIR-RM-DET', paint(st) {
      st.L.terrain[idx(4, 4, 5)] = TER.STAIR_D; st.L.terrain[idx(4, 4, 4)] = TER.STAIR_U;
      st.L.terrain[idx(2, 5, 4)] = TER.RAMP; st.L.terrain[idx(2, 5, 5)] = TER.RAMP_TOP;
    } });
    addCol(s, 3, 3, 5, { mine: 1 }); addCol(s, 12, 3, 5, { mine: 2 });
    assert.equal(mark(s, 4, 4, 5).ok, true); assert.equal(mark(s, 2, 5, 4).ok, true);
    const hs = [];
    run(s, 12000, (st) => { if (st.tick % 500 === 0) hs.push(stateHash(st)); return false; });
    assert.equal(vdigList(s).length, 0);
    return hs.join(',');
  };
  assert.equal(scene(), scene());
});
