// City C9.3a (EMBERCROWN-CITY.md 8.2 Hoists and Cartways, 8.4, 4.9; owner E): the powered hoist and the cart winch.
// Oracle: a hoist moves 10 stacks a level faster than haulers; an unpowered hoist or winch does nothing; cartway road
// capacity 400 a day. Plus: the hoist placement rule, determinism, and no record in a hold without a hoist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { newColonist, newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER } from '../../js/game/core/grid.js';
import { def, structDef } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import * as I from '../../js/game/work/items.js';
import { installCarts, hoistStats, hoistPlaceWhy, hoistRoute, HOIST, lineFrom, winched, cartStats, CART } from '../../js/game/work/carts.js';
import { powerShare } from '../../js/game/world/power.js';
import * as R from '../../js/game/city/record.js';
import { abstractHour } from '../../js/game/city/abstract.js';

const WI = (w) => WORK_IDS.indexOf(w);
const filt = (p) => ({ cats: def('zonePreset', p).cats.slice(), mats: [], q: [0, 6] });
const KINDS = [['wood', 'pine'], ['stone', 'granite'], ['wood', 'oak'], ['stone', 'basalt'], ['wood', 'birch']];
const HX = 20, HY = 10, SX = 44;   // the hoist's corner (z 1, shaft to z 0); the stairs at (44, 10)

/** Two levels: open floor on z 1; a hall on z 0 (y 8..12, x 18..44) with a store around the hoist's foot; stairs at SX. */
function scene(seed, { hoist = true, power = true, haulers = 1, stacksAt = 'field' } = {}) {
  installSim({ stage: '1a', reset: true, checks: false });
  installCarts();
  const s = createColony(seed, { w: 56, d: 2, zS: 1, terrain: TER.ROCK });
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) s.L.terrain[idx(x, y, 1)] = TER.ROUGH;
  for (let y = 8; y <= 12; y++) for (let x = 18; x <= SX; x++) s.L.terrain[idx(x, y, 0)] = TER.ROUGH;
  s.L.terrain[idx(HX, HY, 0)] = TER.STAIR_U;              // the shaft under the hoist's corner
  s.L.terrain[idx(SX, HY, 0)] = TER.STAIR_U; s.L.terrain[idx(SX, HY, 1)] = TER.STAIR_D;
  s.L.mat.fill(3);
  s.zones.push(newZone(1, 'stockpile', { name: 'Hall store', filter: filt('all'), pri: 1 }));
  for (let y = HY - 2; y <= HY + 2; y++) for (let x = HX - 2; x <= HX + 3; x++) s.L.zone[idx(x, y, 0)] = 1;
  s.colony.stoneHaul = 'always';
  s.L.fog.fill(255);
  initRuntime(s);
  if (hoist) {
    assert.equal(hoistPlaceWhy(s, structDef('hoist'), HX, HY, 0, 1), null, 'a hoist stands over the shaft');
    put(s, 'hoist', HX, HY, 1);
    if (power) { put(s, 'gearbox', HX - 1, HY, 1); put(s, 'waterwheel', HX - 3, HY, 1); }
  }
  // ten stacks: in a field 8 tiles from the hoist, or on the hoist's landing area
  let k = 0;
  const spots = stacksAt === 'field' ? [[26, 16], [27, 16], [28, 16], [29, 16], [30, 16], [26, 17], [27, 17], [28, 17], [29, 17], [30, 17]]
    : [[19, 12], [20, 12], [21, 12], [19, 13], [20, 13], [21, 13], [22, 12], [22, 13], [18, 12], [18, 13]]  // within HOIST.reach 2 of the landing (20, 12);
  for (const [x, y] of spots) { const [kind, m] = KINDS[k % KINDS.length]; I.spawn(s, kind, m, 0, 5, x, y, { z: 1 }); k++; }
  for (let n = 0; n < haulers; n++) {
    const id = s.next.col++;
    const c = newColonist(id, { name: `H${id}`, x: ctrW(28 + n), y: ctrW(15), z: 1 });
    c.prio.fill(0); c.prio[WI('haul')] = 1;
    s.col.push(c);
  }
  return s;
}
function put(s, id, x, y, z, rot = 0) { const b = addBuilding(s, id, x, y, rot, null, { z }); completeBuilding(s, b); return b; }
const stored = (s) => s.items.reduce((a, it) => a + (it && s.L.zone[I.stackTile(it)] === 1 ? it.n : 0), 0) / 5;
const run = (s, n, until) => { for (let t = 0; t < n; t++) { tick(s); if (until(s)) return t + 1; } return n; };

test('oracle: a powered hoist moves 10 stacks a level faster than haulers', () => {
  const h = scene('HAUL', { hoist: false });
  const tH = run(h, 40000, (st) => stored(st) >= 10);
  assert.equal(stored(h), 10, 'the hauler stores all 10 stacks by the stairs');
  assert.equal(h.colony.hoist, undefined, 'no hoist, no record');
  const s = scene('HAUL');
  const hb = s.bld.find((b) => b.def === 'hoist');
  assert.equal(powerShare(s, hb), 100, 'the wheel turns the hoist at full power');
  assert.ok(hoistRoute(s, idx(26, 16, 1), idx(HX, HY, 0)), 'a haul between its levels goes by the hoist');
  const tS = run(s, 40000, (st) => stored(st) >= 10);
  assert.equal(stored(s), 10, 'the hoist lands all 10 stacks in the hall store');
  assert.ok(hoistStats(s).stacks >= 10, `the hoist carried them (${JSON.stringify(hoistStats(s))})`);
  assert.ok(tS < tH, `hoist ${tS} ticks < hauler by the stairs ${tH} ticks`);
  console.log(`# 10 stacks down a level: hoist + 1 hauler ${tS} ticks, 1 hauler by the stairs ${tH} ticks (${(tH / tS).toFixed(1)}x)`);
  // with nobody hauling, ten stacks on the landing go down in one trip of HOIST.ticksPerLevel
  const q = scene('LAND', { haulers: 0, stacksAt: 'landing' });
  const tQ = run(q, 2000, (st) => stored(st) >= 10);
  assert.equal(stored(q), 10);
  assert.deepEqual(hoistStats(q), { uses: 1, stacks: 10 }, 'ten stacks in one trip');
  assert.ok(tQ <= HOIST.scanTicks + HOIST.ticksPerLevel + 1, `one trip: ${tQ} ticks`);
  assert.deepEqual(JSON.parse(JSON.stringify(q.colony.hoist)), q.colony.hoist, 'the record is plain JSON');
});

test('an unpowered hoist does nothing; haulers take the stairs', () => {
  const s = scene('DARK', { power: false, haulers: 0, stacksAt: 'landing' });
  const hb = s.bld.find((b) => b.def === 'hoist');
  assert.ok(powerShare(s, hb) <= 0, 'no network');
  run(s, 1500, () => false);
  assert.equal(stored(s), 0, 'nothing moved');
  assert.equal(s.colony.hoist, undefined, 'no trip, no record');
  assert.equal(hoistRoute(s, idx(26, 16, 1), idx(HX, HY, 0)), null, 'no haul is sent to it');
  const t = scene('DARK2', { power: false });
  const n = run(t, 40000, (st) => stored(st) >= 10);
  assert.equal(stored(t), 10, `the hauler stored them by the stairs (${n} ticks)`);
  assert.equal(t.colony.hoist, undefined);
});

test('the hoist placement rule; the same run twice gives the same state', () => {
  const s = scene('RULE', { hoist: false, haulers: 0 });
  assert.match(hoistPlaceWhy(s, structDef('hoist'), 30, 20, 0, 1), /shaft/, 'no shaft under its corner');
  assert.match(hoistPlaceWhy(s, structDef('hoist'), 30, 54, 0, 1), /landing/, 'landing off the map');
  const a = scene('DET'), b = scene('DET');
  for (let t = 0; t < 3000; t++) { tick(a); tick(b); }
  assert.equal(stateHash(a), stateHash(b));
});

// ---- the cart winch ----
const Y = 10, X0 = 4, X1 = 44;
function cartScene(seed, winch) {
  installSim({ stage: '1a', reset: true, checks: false });
  installCarts();
  const s = createColony(seed, { w: 56, d: 2, zS: 1, terrain: TER.ROCK });
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) s.L.terrain[idx(x, y, 1)] = TER.ROUGH;
  s.L.mat.fill(3);
  s.zones.push(newZone(1, 'stockpile', { name: 'Far store', filter: filt('all'), pri: 1 }));
  for (let y = Y + 1; y <= Y + 2; y++) for (let x = X1 - 2; x <= X1 + 2; x++) s.L.zone[idx(x, y, 1)] = 1;
  s.colony.stoneHaul = 'always';
  s.L.fog.fill(255);
  initRuntime(s);
  let k = 0;
  for (const y of [Y - 2, Y - 1, Y + 1, Y + 2]) for (let x = X0 - 2; x <= X0 + 2 && k < 10; x++, k++) { const [kind, m] = KINDS[k % 4]; I.spawn(s, kind, m, 0, 5, x, y, { z: 1 }); }
  put(s, 'minecart', X0, Y, 1);
  for (let x = X0 + 1; x < X1; x++) put(s, 'track', x, Y, 1);
  put(s, 'cartstop', X1, Y, 1);
  if (winch) {
    put(s, 'cartwinch', 20, Y - 1, 1);
    if (winch === 'powered') { put(s, 'gearbox', 20, Y - 2, 1); put(s, 'waterwheel', 21, Y - 2, 1); }
  }
  return s;
}
const firstRun = (s) => { run(s, 400, (st) => !!(st.colony.carts && st.colony.carts.trips.length)); return s.colony.carts.trips[0].run; };

test('a powered cart winch hauls the carts along the line; an unpowered one does nothing', () => {
  const base = firstRun(cartScene('W0', null));
  assert.equal(base, 40 * CART.tileTicks, '40 tiles of track');
  const dark = cartScene('W1', 'unpowered');
  assert.equal(firstRun(dark), base, 'an unpowered winch: the same run');
  const lit = cartScene('W2', 'powered');
  const wb = lit.bld.find((b) => b.def === 'cartwinch');
  assert.equal(powerShare(lit, wb), 100);
  const r = firstRun(lit);
  assert.equal(r, Math.ceil(base / 2), `full power halves the run (${r} of ${base})`);
  assert.equal(winched(lit, lineFrom(lit, idx(X0, Y, 1)), base), r);
  run(lit, 3000, (st) => st.colony.carts.trips.length === 0);
  assert.deepEqual(cartStats(lit), { runs: 1, stacks: 10 });
});

test('oracle: a cartway road carries 400 a day', () => {
  assert.equal(R.ROAD_KINDS.cartway.cap, 400);
  const rec = R.makeCityRecord({ cityId: 'cartway', tick: 0 });
  for (let k = 1; k <= 2; k++) { const d = R.addDistrict(rec, { rx: k, ry: 0 }); d.adults = 20; d.pop = 20; d.stock = { stone: 5000 }; }
  rec.live = 0;
  R.setRoad(rec, 1, 2, 'cartway');
  R.setFlow(rec, 1, 2, 'stone', 2400);
  const sent = () => 5000 - (R.districtOf(rec, 1).stock.stone | 0);   // what left district 1 (carts unload on arrival)
  for (let h = 1; h <= 23; h++) abstractHour(rec, h);
  const day1 = sent();
  assert.equal(day1, 400, 'day one: the road carries 400 and no more');
  for (let h = 24; h <= 47; h++) abstractHour(rec, h);
  assert.equal(sent() - day1, 400, 'day two: 400 again');
  R.setRoad(rec, 1, 2, 'paved');
  for (let h = 48; h <= 71; h++) abstractHour(rec, h);
  assert.equal(sent() - 800, R.ROAD_KINDS.paved.cap, 'a paved road carries less');
  console.log(`# cartway: ${day1} on day one (cap 400)`);
});
