// The simple air reads (EMBERCROWN-WORLD.md 6.3; js/game/world/air.js) on a 128 x 128 x 20 region hold. Since v0.10.2 they answer
// from the one gas model (gas.test.mjs tests the model itself): a new hold has gas pockets in its rock, the reads give the old
// 0-255 numbers, an old save reads as it lies until its first step, firedamp tells who listens, and a clone plays on alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { initRuntime, stateHash, raidLive } from '../../js/game/core/state.js';
import { savedKeys } from '../../js/game/core/rtcontract.js';
import { tick } from '../../js/game/core/sim.js';
import { TER, PLANE, W, H, CW, CH, zS } from '../../js/game/core/grid.js';
import { pristineOf, attachPristine } from '../../js/game/save/pristine.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import * as A from '../../js/game/world/air.js';
import * as G from '../../js/game/world/gas.js';

installSim({ stage: '2' });
const realm = buildRealm({ seed: 11 }, { history: false });
let RX = 0, RY = 0;
for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) { RX = i % realm.n; RY = (i / realm.n) | 0; break; }
const found = () => foundColony({ seed: 'AIR', name: 'Air Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
const run = (s, n) => { for (let k = 0; k < n; k++) tick(s); return s; };
/** A load-like clone (cache-drop.test.mjs dropClone). */
function clone(s) {
  const { rt, ...rest } = s;
  const c = structuredClone(rest);
  initRuntime(c);
  for (const k of savedKeys(raidLive(s))) c.rt[k] = structuredClone(rt[k]);
  attachPristine(c, pristineOf(s));
  return c;
}
const BASE = found();
const pockets = (s) => pristineOf(s).meta.dormant.filter((r) => r[0] === 'gas');

test('a GEN3 v2 hold has 2-6 gas pockets in rock and lists amendment 1 as applied', () => {
  const rows = pockets(BASE);
  assert.ok(rows.length >= 2 && rows.length <= 6, `${rows.length} pockets`);
  for (const r of rows) { assert.equal(BASE.L.terrain[r[1]], TER.ROCK); assert.ok(((r[1] / PLANE) | 0) < zS); }
  assert.deepEqual(pristineOf(BASE).meta.amendments, [1]);
  assert.equal(A.airCells(), CW * CH * 20);
});

test('the reads answer in the old shape: smoke, foul air and firedamp 0-255 at a voxel and by cell', () => {
  const s = clone(BASE);
  assert.deepEqual(A.airAt(s, 0), [0, 0, 0]);
  run(s, 60);
  const v = pockets(s)[0][1];
  s.L.terrain[v] = TER.ROUGH; s.rt.dirty.rooms = true; run(s, 1);
  assert.deepEqual(A.airAt(s, v), [0, 0, 0], 'a fresh hole');
  G.addGas(s, v, 'firedamp', 900); G.addGas(s, v, 'foul', 500);
  const [smoke, foul, gas] = A.airAt(s, v);
  assert.equal(smoke, 0); assert.ok(foul > 0 && gas > 128 && gas <= 255, `foul ${foul}, firedamp ${gas}`);
  assert.deepEqual([A.smokeAt(s, v), A.foulAt(s, v), A.gasAt(s, v), A.worstAt(s, v)], [0, foul, gas, { k: 'gas', v: gas }]);
  const a = A.airOf(s);
  assert.deepEqual([a.smoke.length, a.gas[A.cellOf(v)], a.foul[A.cellOf(v)]], [A.airCells(), gas, foul]);
});

test('an old save reads as it lies until its first step, then its air is amounts', () => {
  const s = clone(BASE), old = A.newAir(), i = zS * PLANE + 60 * W + 60;
  s.rt.air = old; old.foul[A.cellOf(i)] = 77;
  assert.equal(A.airOf(s), old); assert.equal(A.foulAt(s, i), 77);
  run(s, 60);
  assert.equal(s.rt.air.v, 2); assert.equal(G.gasRec(s), s.rt.air);
});

test('firedamp at a flame tells who listens (raids, music, letters), and the alarm can be taken off', () => {
  const s = clone(BASE), heard = [], off = A.onBlast((st, e) => heard.push(e));
  run(s, 60);
  const v = pockets(s)[0][1], z = (v / PLANE) | 0, x = v % W, y = ((v % PLANE) / W) | 0;
  assert.ok(x > 1 && y > 1 && x < W - 2 && y < H - 2);
  for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) s.L.terrain[z * PLANE + (y + q) * W + x + p] = TER.ROUGH;
  s.rt.dirty.rooms = true; run(s, 1);
  s.bld.push({ ...structuredClone(BASE.bld.find((b) => b)), id: s.bld.length, def: 'brazier', x, y, z, st: 'done', fuel: 9000, hp: 100, link: null });
  initRuntime(s);
  G.addGas(s, v, 'firedamp', 9000);
  run(s, 60); off();
  assert.equal(heard.length, 1, JSON.stringify(heard)); assert.equal(heard[0].cell, A.cellOf(v)); assert.ok(heard[0].gas >= 128);
  assert.equal(A.gasAt(s, v), 0, 'burnt');
});

test('a clone plays on alike with pockets open for a day', () => {
  const s = clone(BASE);
  for (const [, v] of pockets(s).slice(0, 3)) s.L.terrain[v] = TER.ROUGH;
  s.rt.dirty.rooms = true;
  run(s, 1200);
  const c = clone(s), d = clone(s);
  run(c, TICKS_PER_DAY);
  for (let k = 0; k < TICKS_PER_DAY; k++) { tick(d); if (k % 137 === 0) G.gasMapClear(d); }
  assert.deepEqual(c.rt.air, d.rt.air); assert.equal(stateHash(c), stateHash(d));
});
