// Step C7.4 (EMBERCROWN-CITY.md 4.5, 4.2 crash safety, 4.9): depots and flows.
// Oracle: a stack hauled into a depot leaves the map into the ledger exactly once; flows capped by road capacity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { newColonist, newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER } from '../../js/game/core/grid.js';
import { def, structDef } from '../../js/game/core/content.js';
import { checkPlace, addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import * as I from '../../js/game/work/items.js';
import { installDepot, depotTiles, setDepotSend, waiting, DEPOT } from '../../js/game/work/depot.js';
import * as R from '../../js/game/city/record.js';
import { syncDepot, trimDepot, advanceCity, orderGoods, flowView, liveFlowHour } from '../../js/game/city/flows.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';

const WI = (w) => WORK_IDS.indexOf(w);
const filt = (p) => ({ cats: def('zonePreset', p).cats.slice(), mats: [], q: [0, 6] });
const run = (s, n, until = () => false) => { for (let t = 0; t < n; t++) { tick(s); if (until(s)) return t + 1; } return n; };
const onMap = (s, k) => s.items.reduce((a, it) => a + (it && it.k === k ? it.n : 0), 0);

function scene(seed = 'DEPOT', city = true) {
  installSim({ stage: '1a', reset: true, checks: false });
  installDepot();
  const s = createColony(seed, { w: 56, d: 2, zS: 1, terrain: TER.ROCK });
  for (let y = 0; y < 56; y++) for (let x = 0; x < 56; x++) s.L.terrain[idx(x, y, 1)] = TER.ROUGH;
  s.L.mat.fill(3);
  s.colony.stoneHaul = 'always';
  if (city) s.cityId = 77;
  s.L.fog.fill(255);
  initRuntime(s);
  return s;
}
function depotAt(s, x = 1, y = 20) {
  assert.equal(checkPlace(s, 'depot', x, y, 0, 1), null, 'depot placeable');
  const b = addBuilding(s, 'depot', x, y, 0, null, { z: 1 });
  completeBuilding(s, b);
  return b;
}
function city() {
  const rec = R.makeCityRecord({ cityId: 77, tick: 0 });
  R.addDistrict(rec, { name: 'Crown Ward', slot: 'a' });
  R.addDistrict(rec, { name: 'Quarry Ward', slot: 'b' });
  rec.live = 1;
  R.setRoad(rec, 1, 2, 'track');
  return rec;
}
const drift = (rec, g0) => {
  const now = R.cityGoods(rec), keys = new Set([...Object.keys(now), ...Object.keys(g0), ...Object.keys(rec.bal)]);
  return [...keys].filter((k) => (now[k] || 0) !== (g0[k] || 0) + (rec.bal[k] || 0));
};

test('the depot row and its placement rule', () => {
  const d = structDef('depot');
  assert.ok(d && d.store && d.store.stacks > 0 && d.text.length < 120, 'a storage construct');
  const s0 = scene('P0', false);
  assert.match(checkPlace(s0, 'depot', 1, 20, 0, 1), /second district/, 'not outside a city');
  const s = scene('P1');
  assert.match(checkPlace(s, 'depot', 25, 25, 0, 1), /edge/, 'not in the middle of the map');
  depotAt(s);
  assert.match(checkPlace(s, 'depot', 1, 40, 0, 1), /one depot/, 'one per district');
});

test('oracle: a stack hauled into the depot leaves the map into the ledger exactly once', () => {
  const s = scene('HAUL');
  const b = depotAt(s);
  // a stockpile drawn over the depot taking blocks: its filter is the depot's send filter
  s.zones.push(newZone(1, 'stockpile', { name: 'To the road', filter: { cats: ['blocks'], mats: [], q: [0, 6] }, pri: 2 }));
  for (const i of depotTiles(b)) s.L.zone[i] = 1;
  initRuntime(s);
  I.spawn(s, 'block', 'granite', 0, 30, 12, 20, { z: 1 });
  I.spawn(s, 'wood', 'pine', 0, 10, 12, 22, { z: 1 });
  const id = s.next.col++;
  const c = newColonist(id, { name: 'Hauler', x: ctrW(10), y: ctrW(20), z: 1 });
  c.prio.fill(0); c.prio[WI('haul')] = 1;
  s.col.push(c);
  const t = run(s, 6000, (st) => st.colony.depot && st.colony.depot.log.length > 0);
  assert.ok(t < 6000, `hauled and sent in ${t} ticks`);
  console.log(`# hauled into the depot and sent in ${t} ticks`);
  assert.equal(onMap(s, 'block'), 0, 'the blocks left the map');
  assert.equal(onMap(s, 'wood'), 10, 'the wood (not sent) stays');
  assert.deepEqual(s.colony.depot.log.map((e) => e.slice(1)), [['block', 30]]);
  assert.equal(s.colony.depot.mats.block, 'granite');
  // the record: applied once, however often the bridge runs
  const rec = city(), g0 = R.cityGoods(rec);
  const old = R.cloneCity(rec);
  assert.equal(syncDepot(rec, s).applied, 1);
  assert.equal(syncDepot(rec, s).applied, 0);
  assert.equal(R.liveDistrict(rec).stock.block, 30, 'in the ledger exactly once');
  assert.deepEqual(drift(rec, g0), [], 'no ledger drift');
  // a record older than the hold (kill after a pagehide quick-save): catches up once
  syncDepot(old, s); syncDepot(old, s);
  assert.equal(R.liveDistrict(old).stock.block, 30, 'the older record catches up exactly once');
  // trimmed only after commit; a trimmed line never comes back
  assert.equal(trimDepot(s, rec), 1);
  assert.equal(syncDepot(rec, s).applied, 0);
  assert.equal(R.liveDistrict(rec).stock.block, 30);
  run(s, 200);
  assert.equal(s.colony.depot.log.length, 0, 'nothing sent twice');
});

test('arrivals are set down beside the depot, never on it, and never sent back', () => {
  const s = scene('IN');
  const b = depotAt(s);
  setDepotSend(s, ['stone']);
  run(s, DEPOT.scanTicks);
  const rec = city(), g0 = R.cityGoods(rec);
  R.liveDistrict(rec).stock = { wood: 200, stone: 15 };
  const g1 = R.cityGoods(rec);
  const r = syncDepot(rec, s);
  assert.equal(r.pulled, 200, 'the wood comes; the stone (on the send list) stays in the ledger');
  assert.deepEqual(R.liveDistrict(rec).stock, { stone: 15 });
  assert.deepEqual(drift(rec, g1).length, 0);
  run(s, DEPOT.scanTicks * 3);
  assert.equal(onMap(s, 'wood'), 200, 'set down as stacks');
  assert.deepEqual(waiting(s), {});
  const own = new Set(depotTiles(b));
  assert.ok(s.items.every((it) => !it || !own.has(I.stackTile(it))), 'not on the depot');
  syncDepot(rec, s);
  assert.equal(syncDepot(rec, s).applied, 0, 'acked once');
  assert.equal(R.liveDistrict(rec).stock.wood || 0, 0, 'not pulled twice');
  void g0;
});

test('oracle: flows are capped by road capacity; a cut road carries nothing', () => {
  const rec = city();
  R.districtOf(rec, 1).stock = { block: 5000 };
  R.districtOf(rec, 2).stock = { stone: 5000 };
  R.setFlow(rec, 1, 2, 'block', 500);      // from the live district (its depot stock)
  R.setFlow(rec, 2, 1, 'stone', 500);      // from the abstract district
  const g0 = R.cityGoods(rec);
  const cap = R.roadBetween(rec, 1, 2).cap;
  assert.equal(cap, 20, 'a track carries 20 a day');
  let maxDay = 0;
  for (let day = 0; day < 4; day++) {
    advanceCity(rec, (day + 1) * TICKS_PER_DAY - 1);
    maxDay = Math.max(maxDay, R.roadBetween(rec, 1, 2).used);
  }
  assert.ok(maxDay <= cap, `a day's load ${maxDay} <= ${cap}`);
  const moved = rec.carts.reduce((a, c) => a + c.n, 0) + (R.districtOf(rec, 1).stock.stone || 0) + (R.districtOf(rec, 2).stock.block || 0);
  assert.ok(moved > 0 && moved <= cap * 4, `moved ${moved} in 4 days on one track`);
  assert.deepEqual(drift(rec, g0), [], 'no drift');
  const v = flowView(rec);
  assert.equal(v.roads[0].want, 1000);
  assert.equal(v.flows.reduce((a, f) => a + f.carried, 0), cap, 'the road share sums to its capacity');
  assert.equal(v.flows[1].why, 'road full');
  // a cut road
  R.roadBetween(rec, 1, 2).cut = 30;
  const n0 = rec.seq;
  advanceCity(rec, 8 * TICKS_PER_DAY - 1);
  assert.equal(rec.seq, n0, 'no cart while the road is cut');
  assert.equal(flowView(rec).flows[0].why, 'road cut');
  assert.equal(orderGoods(rec, 1, 2, 'block', 10), 0, 'no order either');
  R.roadBetween(rec, 1, 2).cut = 0;
  rec.roads[0].used = 0;
  assert.equal(orderGoods(rec, 1, 2, 'block', 50), 20, 'an order is capped by the road too');
  assert.equal(liveFlowHour(rec, rec.hr + 1), 0, 'the road is full for today');
});

test('determinism, and no record in a hold without a depot', () => {
  const a = scene('DET'), b = scene('DET');
  for (const s of [a, b]) { depotAt(s); setDepotSend(s, ['block']); I.spawn(s, 'block', 'granite', 0, 20, 2, 20, { z: 1 }); run(s, 400); }
  assert.equal(stateHash(a), stateHash(b));
  const n = scene('NONE');
  run(n, 400);
  assert.equal(n.colony.depot, undefined);
});
