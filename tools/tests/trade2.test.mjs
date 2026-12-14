// v0.8 TRD (docs/FEATURES-v08.md F4): the trade depot and haggling. TRADE2 is forced on per test with haggle.js setTrade2
// (off after): a caravan walks from the edge and unloads on a depot, goods brought by haulers can be sold, a prized good
// pays 40 percent more, a refused good is rejected, haggling follows the hash and the 2-fail rule, a save mid-visit reloads
// to the same hash, and with TRADE2 off a visit is exactly the old one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { addBuilding, checkPlace } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { spawn, getItem, inStockpile } from '../../js/game/work/items.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { idx, W, H, PLANE, tx, ty } from '../../js/game/core/grid.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { reachableFrom } from '../../js/game/work/windex.js';
import { hash3 } from '../../js/game/people/peoplerec.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { validate } from '../../js/data/schema.js';
import { TRADE2 as TD } from '../../js/data/trade2.js';
import { TRADE2 } from '../../js/game/core/flags.js';
import * as T from '../../js/game/colony/trade.js';
import * as HG from '../../js/game/colony/haggle.js';
import * as TDp from '../../js/game/work/tradedepot.js';
// v0.9.4 W9-SHIP: ECON2 is on (prices move, caravans and the mint pay in coin stacks); this file's oracles pin the rules
// it extends, so it plays with ECON2 off (tools/tests/economy.test.mjs covers it on)
import { setEcon2 } from '../../js/game/colony/economy.js';
setEcon2(false);

const on = (fn) => { HG.setTrade2(true); try { return fn(); } finally { HG.setTrade2(null); } };
function colony(seed = 'TRD-1') {
  installSim({ stage: '2', reset: true, checks: false });
  return foundColony({ seed, name: 'Trade Hold' });
}
/** A finished depot south of the plaza. */
function depot(s) {
  const h = centrePlaza(s);
  for (let dy = 4; dy < 24; dy++) for (let dx = -10; dx < 10; dx++) {
    const x = h.x + dx, y = h.y + dy, r = checkPlace(s, 'tradepost', x, y, 0, h.z | 0);
    if (r && (r.ok === false || r.why)) continue;
    const b = addBuilding(s, 'tradepost', x, y, 0, null, h.z ? { z: h.z } : {});
    completeBuilding(s, b);
    if (TDp.depotSpot(s, b) >= 0) return b;
  }
  throw new Error('no room for a depot');
}
const run = (s, n, until) => { for (let t = 0; t < n; t++) { step(s); if (until && until()) return t; } return -1; };
const SOC = SKILL_IDS.indexOf('social');
const onEdge = (i) => { const p = i % PLANE, x = p % W, y = (p / W) | 0; return x === 0 || y === 0 || x === W - 1 || y === H - 1; };

test('TRD data: every trader prizes and refuses something; prizes name a category or an item; balance keys', () => {
  const r = validate(CONTENT, ENTRIES);
  assert.deepEqual(r.errors || [], []);
  for (const t of CONTENT.all('trader')) {
    assert.ok(Array.isArray(t.prizes) && t.prizes.length, `${t.id} prizes`);
    assert.ok(Array.isArray(t.refuses) && t.refuses.length, `${t.id} refuses`);
    for (const p of t.prizes) assert.ok(CONTENT.has('itemCat', p) || CONTENT.has('item', p), `${t.id} prize ${p}`);
  }
  assert.equal(CONTENT.get('trader', 'kiln_synod').prizes.includes('coal'), true);
  assert.equal(CONTENT.get('structure', 'tradepost').name, 'Trade depot');
  assert.equal(TD.noDepotPct, 85); assert.equal(TD.prizePct, 140);
  assert.deepEqual([TD.haggle.base, TD.haggle.perSocial, TD.haggle.perPct, TD.haggle.tries], [60, 4, 3, 3]);
  assert.equal(TRADE2, true, 'on since v0.8.1 (W2-SHIP)');
});

test('TRD: a caravan walks from the map edge to the depot and unloads its stock there as forbidden lots', () => on(() => {
  const s = colony(), b = depot(s);
  const v = T.arrive(s, 'ironmonger');
  assert.equal(v.depot, b.id);
  assert.ok(onEdge(v.road[0]), 'starts on the map edge');
  assert.equal(v.road[v.road.length - 1], TDp.depotSpot(s, b));
  assert.equal(v.arr, s.tick + (v.road.length - 1) * TD.tileTicks);
  assert.equal(v.until, v.arr + 14400, 'stays one day from arrival');
  assert.match(T.checkTrade(s, { visitId: v.id, buy: [{ k: v.stock[0].k, n: 1 }], sell: [] }).why, /still on the road/);
  assert.equal(TDp.caravanAt(s, v), v.road[0]);
  run(s, v.arr - s.tick + 1);
  assert.ok(Array.isArray(v.lots) && v.lots.length >= v.stock.length, JSON.stringify(v.lots));
  const spot = TDp.depotSpot(s, b);
  for (const [id, n] of v.lots) {
    const it = getItem(s, id);
    assert.ok(it && it.f, 'forbidden to haulers');
    assert.ok(Math.max(Math.abs(it.x - tx(spot)), Math.abs(it.y - ty(spot))) <= TD.lotR, 'by the depot');
    assert.ok(n > 0);
  }
  // buying takes from the lots and lands the hold's goods by the depot
  const g = v.stock[0], before = v.lots.reduce((n, l) => n + l[1], 0);
  T.ensureTreasury(s); T.treasuryIn(s, 'mint', 5000);
  const r = applyCommand(s, { t: 'trade', visitId: v.id, buy: [{ k: g.k, m: g.m, n: 1 }], sell: [] });
  assert.equal(r.ok, true, r.reason);
  assert.equal(v.lots.reduce((n, l) => n + l[1], 0), before - 1);
  // the visit leaves: its lots go with it
  const ids = v.lots.map((l) => l[0]);
  s.tick = v.until - (v.until % 600) + 600 - 1; step(s);
  assert.ok(!T.visitById(s, v.id), 'gone');
  assert.ok(ids.every((id) => { const it = getItem(s, id); return !it || !it.f; }), 'no lot is left behind');
}));

test('TRD: without a depot the visit is depot-less and prices are 15 percent worse', () => on(() => {
  const s = colony('TRD-2');
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  assert.equal(v.depot, -1); assert.equal(v.road, undefined);
  const sell = T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac), sellV = T.sellPrice(s, 'ironmonger', 'finepottery', 10, fac, v);
  assert.equal(sellV, Math.floor((sell * TD.noDepotPct) / 100));
  const buy = T.buyPrice(s, 'ironmonger', 'pick', 2, fac), buyV = T.buyPrice(s, 'ironmonger', 'pick', 2, fac, v);
  assert.equal(buyV, Math.ceil((buy * (200 - TD.noDepotPct)) / 100));
}));

test('TRD: goods marked Bring to depot are hauled there and only they can be sold; a prized good pays 40 percent more', () => on(() => {
  const s = colony('TRD-3'), b = depot(s);
  s.col.forEach((c) => { c.prio.fill(0); c.prio[WORK_IDS.indexOf('haul')] = 1; c.sched.fill(1); });
  // stockpiled goods the ironmonger buys: ore (prized) and fine pottery (not)
  const h = centrePlaza(s);
  let sp = -1;
  const c0 = s.col[0];
  for (let y = 0; y < H && sp < 0; y++) for (let x = 0; x < W && sp < 0; x++) { const i = idx(x, y, c0.z | 0); if (inStockpile(s, i) && s.rt.itemAt[i] < 0 && reachableFrom(s, c0, i)) sp = i; }
  if (sp < 0) {
    const r = applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: h.x - 8, y0: h.y - 6, x1: h.x - 4, y1: h.y - 4, z: h.z | 0 } });
    assert.equal(r.ok, true, r.reason);
    step(s);
    for (let y = h.y - 6; y <= h.y - 4 && sp < 0; y++) for (let x = h.x - 8; x <= h.x - 4 && sp < 0; x++) { const i = idx(x, y, h.z | 0); if (inStockpile(s, i) && s.rt.itemAt[i] < 0) sp = i; }
  }
  assert.ok(sp >= 0, 'a free stockpile tile');
  spawn(s, 'ore', null, 0, 10, tx(sp), ty(sp), { z: c0.z | 0 });
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  run(s, v.arr - s.tick + 1);
  const ore = s.items.find((it) => it && it.k === 'ore' && !it.f);
  assert.ok(ore && inStockpile(s, idx(ore.x, ore.y, ore.z | 0)), 'ore in the stores');
  const sellOre = { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'ore', m: ore.m, n: 4 }] };
  assert.match(T.checkTrade(s, sellOre).why, /not enough of that on the trade depot/, 'stockpiled goods cannot be sold');
  assert.equal(applyCommand(s, { t: 'depotBring', visitId: v.id, k: 'ore', m: ore.m, n: 4 }).ok, true);
  assert.deepEqual(v.bring, [['ore', ore.m, 4]]);
  const t = run(s, 6000, () => TDp.saleHave(s, v, { k: 'ore', m: ore.m }) >= 4);
  assert.ok(t >= 0, 'a hauler brought the ore');
  assert.ok(v.sale.every(([id]) => getItem(s, id).f), 'laid out forbidden');
  // prized: 140 percent of the price of the same goods at a trader that does not prize them
  const base = T.sellPrice(s, 'ironmonger', 'ore', 4, fac), prized = T.sellPrice(s, 'ironmonger', 'ore', 4, fac, v);
  assert.ok(HG.prizedBy(CONTENT.get('trader', 'ironmonger'), 'ore'));
  assert.equal(prized, Math.floor((base * TD.prizePct) / 100));
  assert.ok(!HG.prizedBy(CONTENT.get('trader', 'ironmonger'), 'finepottery'));
  assert.equal(T.sellPrice(s, 'ironmonger', 'finepottery', 4, fac, v), T.sellPrice(s, 'ironmonger', 'finepottery', 4, fac));
  const gw0 = s.colony.trade && (s.colony.goodwill || {})[fac];
  const coins0 = v.coins, r = applyCommand(s, sellOre);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.got, Math.floor(prized / 10));
  assert.equal(TDp.saleHave(s, v, { k: 'ore', m: ore.m }), 0, 'sold off the depot');
  assert.ok(v.coins < coins0);
  assert.equal(r.goodwill, 1, 'a fair trade');
  void gw0;
}));

test('TRD: a refused good is rejected by the trade and depotBring commands', () => on(() => {
  const s = colony('TRD-4'); depot(s);
  const v = T.arrive(s, 'ironmonger');
  run(s, v.arr - s.tick + 1);
  const t = CONTENT.get('trader', 'ironmonger');
  assert.ok(HG.refusedBy(t, 'statue'), 'the ironmonger refuses art');
  const r = applyCommand(s, { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'statue', n: 1 }] });
  assert.equal(r.ok, false); assert.match(r.reason, /will not take that/);
  const r2 = applyCommand(s, { t: 'depotBring', visitId: v.id, k: 'statue', n: 1 });
  assert.equal(r2.ok, false); assert.match(r2.reason, /will not take that/);
}));

test('TRD: haggling follows hash3(visit, try, tick) and two failures end it', () => on(() => {
  const s = colony('TRD-5'); depot(s);
  const v = T.arrive(s, 'ironmonger');
  run(s, v.arr - s.tick + 1);
  // a broker of Social 0 asking 20 percent: 60 - 60 = 0, every ask fails
  s.col.forEach((c) => { c.sk[SOC][0] = 0; });
  const fac = T.visitFaction(s, v);
  const gw = () => { const g = s.colony.goodwill || (s.colony.trade && s.colony.trade.gw) || null; return g; };
  void gw;
  let r = applyCommand(s, { t: 'haggle', visitId: v.id, pct: 20 });
  assert.equal(r.ok, true); assert.equal(r.won, false); assert.equal(r.chance, 0);
  step(s);
  r = applyCommand(s, { t: 'haggle', visitId: v.id, pct: 20 });
  assert.equal(r.won, false); assert.equal(r.ended, true);
  assert.deepEqual(v.haggle, [2, 2, 0]);
  r = applyCommand(s, { t: 'haggle', visitId: v.id, pct: 5 });
  assert.equal(r.ok, false); assert.match(r.reason, /will not haggle/);
  // a second visit: the outcome of each ask is exactly the hash rule
  const s2 = colony('TRD-6'); depot(s2);
  const v2 = T.arrive(s2, 'ironmonger');
  run(s2, v2.arr - s2.tick + 1);
  s2.col.forEach((c, k) => { c.sk[SOC][0] = k === 0 ? 6 : 1; });
  const broker = HG.brokerOf(s2, v2, T.envoyOf(s2));
  const soc = broker.sk[SOC][0];
  const fails = [];
  for (let k = 0; k < 3; k++) {
    const pct = [5, 10, 20][k], h = HG.haggleOf(v2).slice();
    if (h[1] >= 2) break;
    const want = hash3(v2.id, h[0], s2.tick) % 100 < HG.haggleChance(soc, pct);
    const rr = applyCommand(s2, { t: 'haggle', visitId: v2.id, pct });
    assert.equal(rr.won, want, `ask ${k}`);
    if (!want) fails.push(k);
    if (want) assert.equal(HG.hagglePct(v2), pct);
    step(s2);
  }
  assert.equal(HG.haggleOf(v2)[1], fails.length);
  // an agreed ask moves the price, and the trade spends it
  if (HG.hagglePct(v2)) {
    const fac2 = T.visitFaction(s2, v2), p = HG.hagglePct(v2), k = v2.stock[0].k;
    assert.equal(T.buyPrice(s2, 'ironmonger', k, 1, fac2, v2), Math.ceil((T.buyPrice(s2, 'ironmonger', k, 1, fac2) * (100 - p)) / 100));
  }
  void fac;
}));

test('TRD: a save mid-visit (on the road, then unloaded with a bring list) reloads to the same hash', () => on(() => {
  const s = colony('TRD-7'); depot(s);
  const v = T.arrive(s, 'ironmonger');
  run(s, 50);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.trade.visits.find((x) => x.id === v.id).road, v.road);
  run(s, v.arr - s.tick + 30); run(a, v.arr - a.tick + 30);
  assert.equal(stateHash(a), stateHash(s), 'same after the unload');
  applyCommand(s, { t: 'haggle', visitId: v.id, pct: 5 });
  const b2 = loadBlobSync(saveBlobSync(s));
  run(s, 600); run(b2, 600);
  assert.equal(stateHash(b2), stateHash(s));
}));

test('TRD off: a visit carries no new field, prices and the old drop are as before, the commands refuse', () => {
  HG.setTrade2(false);   // on since v0.8.1: forced off here
  const s = colony('TRD-8'); depot(s);
  const h0 = stateHash(s);
  const v = T.arrive(s, 'ironmonger');
  for (const f of ['depot', 'road', 'arr', 'wn', 'lots', 'sale', 'bring', 'haggle']) assert.equal(v[f], undefined, f);
  assert.equal(v.until, s.tick + 14400);
  const fac = T.visitFaction(s, v);
  assert.equal(T.sellPrice(s, 'ironmonger', 'ore', 4, fac, v), T.sellPrice(s, 'ironmonger', 'ore', 4, fac));
  assert.equal(applyCommand(s, { t: 'haggle', visitId: v.id, pct: 5 }).ok, false);
  assert.equal(applyCommand(s, { t: 'depotBring', visitId: v.id, k: 'ore', n: 1 }).ok, false);
  // the same hold run twice with the flag off gives the same hash (and the arrival draws as before)
  const s2 = colony('TRD-8'); depot(s2);
  assert.equal(stateHash(s2), h0);
  T.arrive(s2, 'ironmonger');
  run(s, 1200); run(s2, 1200);
  assert.equal(stateHash(s2), stateHash(s));
  HG.setTrade2(null);
});
