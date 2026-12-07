// City C7.2 (EMBERCROWN-CITY.md 4.2, 4.3; owner M): the city record, district rates and the abstract tick.
//   node --test tools/tests/abstract.test.mjs
// Oracle: abstract hours are pure functions of the record and the hour; stock never negative; 5 districts < 0.25 ms per
// hour (desktop, warm median). Also: goods are conserved (district stocks + carts = start + made - used), flows are capped
// by road capacity and stop on a cut road, the growth step never takes a district below its named people, rates clamp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
const R = await import('../../js/game/city/record.js');
const { abstractHour, abstractTo, setInboundStep } = await import('../../js/game/city/abstract.js');
const { noteDay, rateOf, captureRates, captureDistrict, probeLive } = await import('../../js/game/city/rates.js');
const { TICKS_PER_HOUR, TICKS_PER_DAY } = await import('../../js/game/core/time.js');

/** A city of `n` districts (district 1 live) with rates from a scripted 10-day history, roads and flows. */
function city(n = 6, cityId = 'C7.2') {
  const rec = R.makeCityRecord({ cityId, wid: 'w', name: 'Test City', tick: 6 * TICKS_PER_HOUR, nextCol: 400 });
  for (let i = 1; i <= n; i++) {
    const d = R.addDistrict(rec, { rx: i, ry: 0, slot: `slot${i}`, name: `Ward ${i}` });
    d.pop = 20 + i * 5; d.adults = 15 + i * 4; d.named = 10 + i; d.namedA = 8 + i; d.housing = d.pop + 6;
    d.stock = { bread: 80, meal: 40, stone: 200 + i * 10, plank: 60, ironbar: 5 * i, ale: 30 };
    d.hist = [];
    for (let day = 0; day < 10; day++) {
      d.hist.push([day, { bread: -(6 + i) + (day % 3), meal: -4, stone: 12 + i - (day % 2), plank: (day % 2 ? 3 : -2), ironbar: i % 2 ? 2 : -1, ale: -3 + (i % 3) }]);
    }
    captureRates(d);
    if (i > 1) R.setRoad(rec, i - 1, i, i % 2 ? 'road' : 'track');
  }
  R.setFlow(rec, 2, 3, 'stone', 30);
  R.setFlow(rec, 3, 2, 'stone', 500);           // more than the track carries
  R.setFlow(rec, 4, 5, 'plank', 12);
  R.setFlow(rec, 5, 1, 'stone', 10);            // no road from 5 to 1: never moves
  if (n >= 2) R.setFlow(rec, 2, 1, 'stone', 18); // into the live district (the depot side)
  return rec;
}
const start = (rec) => R.cityGoods(rec);
function drift(rec, s0) {
  const now = R.cityGoods(rec), out = [];
  for (const k of [...new Set([...Object.keys(now), ...Object.keys(s0), ...Object.keys(rec.bal)])].sort()) {
    if ((now[k] || 0) !== (s0[k] || 0) + (rec.bal[k] || 0)) out.push(k);
  }
  return out;
}

test('abstract hours are pure functions of the record and the hour', () => {
  const a = city(), b = R.cloneCity(a);
  for (let h = a.hr + 1, end = a.hr + 720; h <= end; h++) abstractHour(a, h);
  // b: batched catch-ups through JSON round-trips at uneven points (a save and load between batches)
  let rec = b;
  const endTick = b.tick + 720 * TICKS_PER_HOUR;
  for (const step of [1, 7, 23, 24, 25, 100, 140, 400]) {
    const tick = Math.min(endTick, rec.tick + step * TICKS_PER_HOUR);
    abstractTo(rec, tick);
    rec = R.normalizeCity(JSON.parse(JSON.stringify(rec)));
  }
  abstractTo(rec, endTick);
  assert.equal(rec.hr, a.hr);
  const strip = (x) => { const y = R.cloneCity(x); y.tick = 0; return y; };
  assert.equal(R.cityHash(strip(rec)), R.cityHash(strip(a)));
  // the same record and hour give the same result; another hour gives another
  const base = city(), h = base.hr + 31;
  const x = abstractHour(R.cloneCity(base), h), y = abstractHour(R.cloneCity(base), h);
  assert.equal(R.cityHash(x), R.cityHash(y));
  // another cityId draws differently (hash32 keyed by the city): growth lines differ over a season
  const c1 = city(6, 'A'), c2 = city(6, 'B');
  abstractTo(c1, c1.tick + 10 * TICKS_PER_DAY); abstractTo(c2, c2.tick + 10 * TICKS_PER_DAY);
  assert.notEqual(JSON.stringify(c1.districts.map((d) => d.pop)) + JSON.stringify(c1.ledger), JSON.stringify(c2.districts.map((d) => d.pop)) + JSON.stringify(c2.ledger));
});

test('stock never negative; whole numbers; goods conserved (zero drift)', () => {
  const rec = city(), s0 = start(rec);
  let hours = 0;
  for (let day = 0; day < 60; day++) {
    hours += abstractTo(rec, rec.tick + TICKS_PER_DAY);
    for (const d of rec.districts) for (const k of Object.keys(d.stock)) {
      assert.ok(Number.isInteger(d.stock[k]) && d.stock[k] > 0, `d${d.id} ${k}=${d.stock[k]}`);
    }
    for (const c of rec.carts) assert.ok(Number.isInteger(c.n) && c.n > 0);
    assert.deepEqual(drift(rec, s0), [], `day ${day}`);
  }
  assert.equal(hours, 60 * 24);
  // the scripted food runs out: hunger lines appear, people leave, never below the named
  assert.ok(rec.ledger.some((l) => l[2] === 'short'), 'a food shortfall is logged');
  for (const d of rec.districts) { assert.ok(d.pop >= d.named && d.adults >= 0 && d.adults <= d.pop, `d${d.id}`); }
  assert.ok(rec.ledger.length <= R.LEDGER_MAX);
  // the live district (1) never runs: its counts hold, but carts reach its depot stock
  const live = R.districtOf(rec, 1);
  assert.equal(live.pop, 25);
  assert.ok(live.stock.stone > 210, 'flow 2 -> 1 delivered stone to the live depot');
  // a capture after live days books the change in bal: no drift either
  captureDistrict(live, { pop: 25, adults: 19, named: 25, namedA: 19, housing: 31, stock: { stone: 5, gem: 2 } }, rec.tick, rec);
  assert.deepEqual(drift(rec, s0), []);
});

test('flows are capped by road capacity and stop on a cut road', () => {
  const rec = city();
  const r23 = R.roadBetween(rec, 2, 3);
  assert.equal(r23.kind, 'road'); assert.equal(r23.cap, 60);
  let moved = 0;
  for (let day = 0; day < 5; day++) {
    const before = rec.seq;
    for (let h = 0; h < 24; h++) {
      abstractTo(rec, rec.tick + TICKS_PER_HOUR);
      for (const r of rec.roads) assert.ok(r.used <= r.cap, `road ${r.a}-${r.b} used ${r.used} of ${r.cap}`);
    }
    moved += rec.carts.filter((c) => c.id > before && ((c.from === 2 && c.to === 3) || (c.from === 3 && c.to === 2))).reduce((n, c) => n + c.n, 0);
  }
  assert.ok(moved > 0 && moved <= 5 * 60 + 60, `road 2-3 moved ${moved} in 5 days`);   // a day split across two midnights at most adds one cap
  assert.ok(!rec.carts.some((c) => c.from === 5 && c.to === 1), 'no road, no carts');
  // cut the road for 3 days: nothing loads on it
  r23.cut = 3;
  const seq = rec.seq;
  abstractTo(rec, rec.tick + 2 * TICKS_PER_DAY);
  assert.ok(!rec.carts.some((c) => c.id > seq && ((c.from === 2 && c.to === 3) || (c.from === 3 && c.to === 2))));
  abstractTo(rec, rec.tick + 3 * TICKS_PER_DAY);
  assert.equal(r23.cut, 0);
  const seq2 = rec.seq;
  abstractTo(rec, rec.tick + TICKS_PER_DAY);
  assert.ok(rec.carts.some((c) => c.id > seq2 && c.from === 2 && c.to === 3), 'flows resume once the road heals');
});

test('rates: 3-day average clamped to [0.5, 1.5] x the 10-day average', () => {
  const h = (vals) => vals.map((v, i) => [i, { k: v }]);
  assert.equal(rateOf(h([10, 10, 10, 10, 10, 10, 10, 10, 10, 10]), 'k'), 10);
  assert.equal(rateOf(h([1, 1, 1, 1, 1, 1, 1, 40, 40, 40]), 'k'), 19);   // a10 12.7 -> hi 19.05
  assert.equal(rateOf(h([10, 10, 10, 10, 10, 10, 10, 0, 0, 0]), 'k'), 4); // a10 7 -> lo 3.5 -> 4
  assert.equal(rateOf(h([-6, -6, -6, -6, -6, -6, -6, -6, -6, -6]), 'k'), -6);
  assert.equal(rateOf([], 'k'), 0);
  const d = R.makeDistrict({ id: 1 });
  noteDay(d, { stone: 10 }, 0);
  assert.equal(d.hist.length, 0);
  for (let day = 1; day <= 12; day++) noteDay(d, { stone: 10 + day * 5, bread: Math.max(0, 50 - day * 4) }, day);
  assert.equal(d.hist.length, 10);
  d.adults = 4; d.pop = 6;
  captureRates(d);
  assert.deepEqual(d.prod, { stone: 5 });
  assert.equal(d.cons.bread, 4);
  assert.deepEqual(d.rb, { a: 4, p: 6 });
});

test('probeLive reads a live hold without changing it', async () => {
  const { installSim, foundColony } = await import('../../js/game/core/setup.js');
  const { stateHash } = await import('../../js/game/core/state.js');
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed: 'C7.2:probe', name: 'Probe Hold', w: 64, d: 20 });
  const h0 = stateHash(s);
  const p = probeLive(s);
  assert.equal(stateHash(s), h0);
  assert.ok(p.pop > 0 && p.adults > 0 && p.housing >= p.pop && p.morale >= 0 && p.morale <= 100);
  assert.equal(typeof p.stock, 'object');
  const rec = R.makeCityRecord({ cityId: 'p', tick: s.tick });
  const d = R.addDistrict(rec, { name: 'Probe' });
  captureDistrict(d, p, s.tick, rec);
  assert.equal(d.pop, p.pop); assert.equal(d.lastLive, s.tick);
  assert.deepEqual(R.cityGoods(rec), rec.bal);
});

test('record: limits, normalize, inbound hook', () => {
  const rec = city(6);
  assert.throws(() => R.addDistrict(rec, {}), /6 districts/);
  const old = JSON.parse(JSON.stringify(rec));
  delete old.carts; delete old.bal; delete old.hr; old.districts[2].stock.bad = -5;
  const n = R.normalizeCity(old);
  assert.deepEqual(n.carts, []); assert.equal(n.hr, R.hourOf(n.tick)); assert.equal(n.districts[2].stock.bad, undefined);
  assert.equal(R.normalizeCity({ foo: 1 }), null);
  const seen = [];
  setInboundStep((r, d, hour) => { if (hour === r.hr + 0) seen.push(d.id); });
  abstractHour(rec, rec.hr + 1);
  setInboundStep(null);
  assert.deepEqual(seen, []);   // the hook runs before rec.hr is set: hour is rec.hr + 1 then
  const ids = [];
  setInboundStep((r, d) => ids.push(d.id));
  abstractHour(rec, rec.hr + 1);
  setInboundStep(null);
  assert.deepEqual(ids, [2, 3, 4, 5, 6]);
});

test('5 abstract districts: < 0.25 ms per hour (desktop, warm median)', () => {
  const rec = city(6);
  for (let i = 0; i < 200; i++) abstractHour(rec, rec.hr + 1);   // warm
  const samples = [];
  for (let b = 0; b < 30; b++) {
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) abstractHour(rec, rec.hr + 1);
    samples.push((performance.now() - t0) / 100);
  }
  samples.sort((x, y) => x - y);
  const med = samples[samples.length >> 1];
  console.log(`# abstract hour, 5 districts: median ${(med * 1000).toFixed(1)} us`);
  assert.ok(med < 0.25, `median ${med.toFixed(4)} ms`);
});
