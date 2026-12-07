// City C7.6 (EMBERCROWN-CITY.md 4.7, 4.8, 4.9; owners H arrivals.js, M city/inbound.js, city/roads.js).
//   node --test tools/tests/city-arrivals.test.mjs
// Oracle: a host whose path crosses a stronghold fights it first; abstract outcome bands are monotone in defence; a cut
// road stops flows until cleared. Also: no city, no change (the legacy hash); the planner's draws are the same with a
// city; a broken host's losses reach the civ's levy once; road projects open roads; a tunnel cannot be cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { stateHash } from '../../js/game/core/state.js';
import { liegeOf } from '../../js/game/threat/causes.js';
import { scheduleIncident } from '../../js/game/threat/storyteller.js';
import * as A from '../../js/game/threat/arrivals.js';
import * as K from '../../js/game/threat/know.js';
import * as L from '../../js/game/threat/ladder.js';
import * as R from '../../js/game/city/record.js';
import { abstractHour } from '../../js/game/city/abstract.js';
import { setLiveCity, tagDistrict } from '../../js/game/city/switch.js';
import * as I from '../../js/game/city/inbound.js';
import * as RD from '../../js/game/city/roads.js';

const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (W) => { const a = []; for (let i = 0; i < W.n * W.n; i++) if (isEmbarkable(W, i)) a.push(i); return a; };
function hold(W, i) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: `C76:${W.seed}:${i}`, name: 'Test Hold' });
  s.realm = realmField(W, i % W.n, (i / W.n) | 0);
  s.rt.realm = W;
  s.colony.tier = 4;
  s.st.v = 2;
  const lg = liegeOf(s, W);
  s.realm.wars = s.realm.wars || [];
  for (const c of W.tables.civs) if (c.id !== lg && c.fell === null) s.realm.wars.push([c.id, lg, 0]);
  for (const c of W.tables.civs) K.seedReport(s, c.id, [250000, 40000, 90, 50, 0]);
  return s;
}
const atSeason = (s, k) => { s.tick = k * DAYS_PER_SEASON * TICKS_PER_DAY; };
const plain = (es) => JSON.stringify(es.map((e) => ({ ...e, cast: undefined })));
/** Holds (twice each, same seed) whose first season sends at least one host with a path of 3+ regions. */
function scenes(n = 3) {
  const out = [];
  for (let w = 1; w <= 6 && out.length < n; w++) {
    const W = worldOf(w), all = embarkables(W);
    for (let k = 0; k < 8 && out.length < n; k++) {
      const i = all[Math.floor(((k + 0.5) * all.length) / 8)];
      const probe = hold(W, i);
      atSeason(probe, 1);
      const es = A.planSeason(probe, scheduleIncident).filter((e) => Array.isArray(e.path) && e.path.length >= 3);
      if (es.length) out.push({ W, i, es, story: probe.rng.story >>> 0, hash: stateHash(probe) });
    }
  }
  return out;
}
let SC = null;
const sc = () => SC || (SC = scenes());

test('no city, no change: with the city hooks installed, a single hold plans exactly as before', () => {
  const [{ W, i, es, hash }] = sc();
  I.installInbound();
  setLiveCity(null);
  const s = hold(W, i);
  atSeason(s, 1);
  const got = A.planSeason(s, scheduleIncident).filter((e) => Array.isArray(e.path) && e.path.length >= 3);
  assert.equal(plain(got), plain(es));
  assert.equal(stateHash(s), hash, 'the legacy hash holds');
});

test('a host whose path crosses a stronghold fights it first (abstract), then goes on or turns back', (t) => {
  I.installInbound();
  let crossed = 0;
  const bands = [];
  for (const { W, i, es, story } of sc()) {
    const s = hold(W, i), n = W.n;
    const rx = s.realm.rx, ry = s.realm.ry;
    const e0 = es[0], mid = e0.path[e0.path.length - 2];   // the region before the hold on the first host's road
    const rec = R.makeCityRecord({ cityId: 7600 + i, tick: s.tick, name: 'Test City' });
    const d1 = R.addDistrict(rec, { rx, ry, name: 'Crown Ward' });
    const sh = R.addDistrict(rec, { rx: mid % n, ry: (mid / n) | 0, role: 'stronghold', name: 'Pass Keep' });
    rec.capital = 1; rec.live = 1;
    d1.pop = 40; d1.adults = 30; d1.wealth = 20000;
    sh.pop = 10; sh.adults = 10; sh.jobs = { soldiers: 0 }; sh.stock = { stone: 100 };
    R.setRoad(rec, 1, 2, 'road');
    setLiveCity(rec);
    tagDistrict(s, rec, 1);
    atSeason(s, 1);
    const got = A.planSeason(s, scheduleIncident);
    assert.equal(s.rng.story >>> 0, story, 'the planner draws the same numbers with a city');
    const blocked = es.filter((e) => e.path.slice(1).includes(mid));
    assert.ok(blocked.length >= 1);
    assert.equal(sh.inbound.length, blocked.length, 'every host on the stronghold road stops there');
    for (const x of sh.inbound) {
      crossed++;
      assert.equal(x.path[x.path.length - 1], mid, 'its road ends at the stronghold');
      assert.equal(x.then, 1, 'its target is beyond');
    }
    assert.equal(got.filter((e) => e && e.dist === 1).length, es.length - blocked.length, 'the rest come to the live district');
    // weak keep (no soldiers): overrun, the host goes on to Crown Ward, weakened, after the road's days
    const host = sh.inbound[0], due = host.due;
    for (let h = rec.hr + 1; h <= due; h++) abstractHour(rec, h);
    assert.equal(sh.inbound.filter((x) => x.id === host.id).length, 0, 'resolved at the keep');
    const line = rec.ledger.find((l) => l[1] === 2 && ['repelled', 'costly', 'overrun'].includes(l[2]));
    assert.ok(line, 'the keep fought it');
    bands.push(line[2]);
    if (line[2] === 'overrun') {
      const on = d1.inbound.find((x) => x.via === 2);
      assert.ok(on && on.pts <= host.pts && on.due === due + 24, 'it goes on to the target');
      // the target is live: the next live hour queues it (once)
      I.liveHour(s, scheduleIncident, rec);
      I.liveHour(s, scheduleIncident, rec);
      assert.equal(s.st.queue.filter((q) => q.cin === on.id).length, 1, 'queued live once');
      assert.equal(d1.inbound.length, 0);
    } else assert.equal(d1.inbound.length, 0, 'a broken host turns back');
    // the host's losses reach the civ's levy, once
    const civ = host.civ, before = L.civRow(s, civ)[L.CIV.lost];
    const owed = rec.pend.filter((p) => p[1] === civ).reduce((a, p) => a + p[2], 0);
    I.liveHour(s, scheduleIncident, rec);
    s.st.inAck = 0;                       // a stale ack: the record's watermark still holds
    I.liveHour(s, scheduleIncident, rec);
    assert.equal(L.civRow(s, civ)[L.CIV.lost], before + owed, 'levy losses applied exactly once');
  }
  setLiveCity(null);
  t.diagnostic(`scenes ${sc().length}, hosts stopped at a keep ${crossed}, bands ${bands.join(' ')}`);
  assert.ok(crossed >= 1);
});

test('a strong keep breaks the host: it turns back, nothing reaches the target', () => {
  const rec = R.makeCityRecord({ cityId: 76, tick: 0 });
  R.addDistrict(rec, { rx: 0, ry: 0 });
  const sh = R.addDistrict(rec, { rx: 1, ry: 0, role: 'stronghold' });
  sh.pop = 30; sh.adults = 30; sh.jobs = { soldiers: 20 }; sh.walls = 100; sh.towers = 4;
  rec.live = 1;
  I.pushInbound(rec, 2, { inc: 'reaver_raid', host: 'raid', civ: '3', pts: 200, due: 5, then: 1 });
  for (let h = 1; h <= 5; h++) abstractHour(rec, h);
  assert.equal(rec.ledger.find((l) => l[1] === 2 && l[2] === 'repelled')[3], 'raid');
  assert.equal(R.districtOf(rec, 1).inbound.length, 0);
  assert.ok(rec.pend.length === 1 && rec.pend[0][2] > 0, 'its losses are noted for the levy');
});

test('abstract outcome bands are monotone in defence (every roll, every host size)', () => {
  const rank = (b) => I.BANDS.indexOf(b);
  for (let pts = 1; pts <= 2000; pts += 37) {
    for (let roll = -I.ROLL; roll <= I.ROLL; roll++) {
      let last = -1;
      for (let def = 0; def <= 4000; def += 13) { const r = rank(I.bandFor(def, pts, roll)); assert.ok(r >= last); last = r; }
    }
  }
  // defence itself rises with soldiers, adults, walls and towers
  const base = { jobs: { soldiers: 4 }, adults: 10, walls: 20, towers: 1 };
  const d0 = I.defenceOf(base);
  for (const more of [{ jobs: { soldiers: 5 } }, { adults: 11 }, { walls: 21 }, { towers: 2 }]) assert.ok(I.defenceOf({ ...base, ...more }) >= d0);
  // and through resolveHost: the same host, the same hour, a stronger district never fares worse
  for (let id = 1; id <= 60; id++) {
    let last = -1;
    for (let sol = 0; sol <= 30; sol += 2) {
      const rec = R.makeCityRecord({ cityId: 1000 + id });
      R.addDistrict(rec, { rx: 0, ry: 0 });
      const d = R.addDistrict(rec, { rx: 1, ry: 0 });
      d.pop = 40; d.adults = 30; d.jobs = { soldiers: sol }; d.walls = 10; d.stock = { stone: 50 };
      rec.inSeq = id - 1;
      const e = I.pushInbound(rec, 2, { inc: 'reaver_raid', host: 'raid', civ: '1', pts: 300, due: 9 });
      d.inbound = [];
      const r = rank(I.resolveHost(rec, d, e, 9).band);
      assert.ok(r >= last, `monotone (host ${id}, soldiers ${sol})`);
      last = r;
    }
  }
});

test('a cut road stops flows until cleared; a tunnel cannot be cut; repairs and road projects', () => {
  const rec = R.makeCityRecord({ cityId: 'roads', tick: 0 });
  for (let k = 1; k <= 3; k++) { const d = R.addDistrict(rec, { rx: k, ry: 0, role: k === 3 ? 'stronghold' : 'district' }); d.adults = 20; d.pop = 20; d.stock = { stone: 5000, wood: 200, block: 200 }; }
  rec.live = 1;
  R.setRoad(rec, 2, 3, 'road');
  R.setFlow(rec, 2, 3, 'stone', 48);
  const carts = () => rec.carts.filter((c) => c.from === 2).length;
  assert.ok(RD.cutRoad(rec, 2, 3, 30));
  for (let h = 1; h <= 24 * 5; h++) abstractHour(rec, h);
  assert.equal(carts(), 0, 'nothing moves on a cut road');
  assert.ok(RD.clearRoad(rec, 2, 3));
  for (let h = 24 * 5 + 1; h <= 24 * 6; h++) abstractHour(rec, h);
  assert.ok(carts() > 0, 'cleared: the flow moves again');
  // a repair (paid) clears it too
  RD.cutRoad(rec, 2, 3, 30);
  const before = R.districtOf(rec, 2).stock.stone;
  assert.equal(RD.repairRoad(rec, 2, 3, 2).ok, true);
  assert.ok(R.districtOf(rec, 2).stock.stone < before && R.roadBetween(rec, 2, 3).cut === 0);
  // a tunnel between a district and a stronghold: built by a project, and hosts cannot cut it
  assert.equal(RD.startRoad(rec, 1, 3, 'tunnel').ok, false, 'not neighbours');
  assert.equal(RD.startRoad(rec, 2, 3, 'tunnel').ok, true);
  let h = 24 * 6;
  while (rec.works.length && h < 24 * 30) abstractHour(rec, ++h);
  assert.equal(R.roadBetween(rec, 2, 3).kind, 'tunnel', 'the project finished');
  assert.equal(RD.cutRoad(rec, 2, 3, 5), false, 'a tunnel holds');
  // an overrun district loses roads to cuts (some host, some hour)
  let cuts = 0;
  for (let id = 1; id <= 40 && !cuts; id++) {
    const c = R.makeCityRecord({ cityId: `cut${id}` });
    R.addDistrict(c, { rx: 0, ry: 0 }); const d = R.addDistrict(c, { rx: 1, ry: 0 }); d.pop = 5; d.adults = 5;
    R.setRoad(c, 1, 2, 'road');
    const e = I.pushInbound(c, 2, { inc: 'reaver_raid', host: 'raid', civ: '1', pts: 900, due: 3 }); d.inbound = [];
    cuts += I.resolveHost(c, d, e, 3).cut;
  }
  assert.ok(cuts > 0, 'raids cut roads');
});

test('abstract inbound resolution is pure: same record and hours, same result', () => {
  const mk = () => {
    const rec = R.makeCityRecord({ cityId: 'pure' });
    for (let k = 1; k <= 4; k++) { const d = R.addDistrict(rec, { rx: k, ry: 0 }); d.pop = 20 + k; d.adults = 15; d.jobs = { soldiers: k }; d.stock = { stone: 100 * k }; }
    R.setRoad(rec, 1, 2); R.setRoad(rec, 2, 3); R.setRoad(rec, 3, 4);
    for (let k = 0; k < 12; k++) I.pushInbound(rec, 2 + (k % 3), { inc: 'reaver_raid', host: k % 4 ? 'raid' : 'siege', civ: String(k % 3), pts: 50 + 40 * k, due: 3 + 7 * k });
    return rec;
  };
  const a = mk(), b = R.cloneCity(mk());
  for (let h = 1; h <= 120; h++) abstractHour(a, h);
  for (let h = 1; h <= 120; h++) { abstractHour(b, h); if (h % 17 === 0) Object.assign(b, JSON.parse(JSON.stringify(b))); }
  assert.equal(R.cityHash(a), R.cityHash(b));
  for (const d of a.districts) { assert.ok(d.pop >= 0 && d.adults >= 0); for (const k of Object.keys(d.stock)) assert.ok(d.stock[k] > 0); }
});
