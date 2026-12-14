// v0.9 ECO (trade and economy): ECON2 is forced on per test with colony/economy.js setEcon2 (null after). Prices move with
// supply and demand and drift back, export goods are hauled to the depot, coins come as item stacks, the mint feeds the
// ledger, auto-sell stops at its limit, the treasury report adds up, a save reloads to the same hash, and with the flag
// off nothing changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { addBuilding, checkPlace } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { spawn, inStockpile } from '../../js/game/work/items.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { idx, W, H, tx, ty } from '../../js/game/core/grid.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { reachableFrom } from '../../js/game/work/windex.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { validate } from '../../js/data/schema.js';
import { ECON2 as E } from '../../js/data/economy.js';
import { ECON2 } from '../../js/game/core/flags.js';
import * as T from '../../js/game/colony/trade.js';
import * as HG from '../../js/game/colony/haggle.js';
import * as EC from '../../js/game/colony/economy.js';
import * as TDp from '../../js/game/work/tradedepot.js';

const on = (fn, trade2 = false) => { EC.setEcon2(true); HG.setTrade2(trade2); try { return fn(); } finally { EC.setEcon2(null); HG.setTrade2(null); } };
function colony(seed = 'ECO-1') {
  installSim({ stage: '2', reset: true, checks: false });
  return foundColony({ seed, name: 'Coin Hold' });
}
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
/** A free stockpile tile the first colonist can reach (a new stockpile by the plaza when there is none). */
function pile(s) {
  const h = centrePlaza(s), c0 = s.col[0];
  const free = () => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = idx(x, y, c0.z | 0); if (inStockpile(s, i) && s.rt.itemAt[i] < 0 && reachableFrom(s, c0, i)) return i; } return -1; };
  let sp = free();
  if (sp < 0) {
    assert.equal(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: h.x - 8, y0: h.y - 6, x1: h.x - 4, y1: h.y - 4, z: h.z | 0 } }).ok, true);
    step(s); sp = free();
  }
  assert.ok(sp >= 0, 'a free stockpile tile');
  return sp;
}
const put = (s, k, n, m = null) => { const sp = pile(s); return spawn(s, k, m, 0, n, tx(sp), ty(sp), { z: s.col[0].z | 0 }); };
const run = (s, n, until) => { for (let t = 0; t < n; t++) { step(s); if (until && until()) return t; } return -1; };
const toHour = (s) => run(s, 600 - (s.tick % 600));
const coinItems = (s) => s.items.reduce((n, it) => n + (it && it.k === 'coins' ? it.n : 0), 0);

test('ECO data and flag: balance keys, on since the ship step (v0.9.4), data validates', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(ECON2, true);
  assert.equal(EC.econ2On(), true);
  for (const c of E.cats) assert.ok(CONTENT.has('itemCat', c), c);
  for (const c of E.craftCats) assert.ok(E.cats.includes(c), c);
  assert.equal(E.season.length, 4);
});

test('ECO prices: a trader has plenty of what it sells and wants what it buys; selling floods, buying raises, both drift back', () => on(() => {
  const s = colony();
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  const mv = EC.marketView(s, v, fac);
  assert.ok(mv.plenty.includes('weapons') && mv.plenty.includes('tools'), JSON.stringify(mv));
  assert.ok(mv.wants.includes('gems') && mv.wants.includes('goods'), JSON.stringify(mv));
  assert.equal(EC.trendOf(s, v, fac, 'finepottery').dir, 1);
  // the price follows the index exactly
  EC.setEcon2(false); const list = T.sellPrice(s, 'ironmonger', 'finepottery', 1, fac, v); EC.setEcon2(true);
  const i0 = EC.priceIdx(s, v, fac, 'finepottery');
  assert.equal(T.sellPrice(s, 'ironmonger', 'finepottery', 1, fac, v), Math.floor((list * i0) / 100));
  // flood the market with fine pottery: sell 10 through the trade command
  put(s, 'finepottery', 1); for (let k = 0; k < 9; k++) put(s, 'finepottery', 1);
  v.coins = 99999;
  const p0 = T.sellPrice(s, 'ironmonger', 'finepottery', 1, fac, v);
  const r = applyCommand(s, { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'finepottery', n: 10 }] });
  assert.equal(r.ok, true, r.reason);
  const d = EC.devOf(s, fac, 'goods');
  assert.equal(d, -Math.min(E.devMax, Math.floor(r.got / E.floodCoins)), `flooded by ${r.got} coins`);
  assert.ok(d < 0);
  assert.ok(T.sellPrice(s, 'ironmonger', 'finepottery', 1, fac, v) < p0, 'the next sale pays less');
  // buying makes a good scarce there
  const g = v.stock.find((x) => x.k !== 'finepottery'), cat = EC.rootOf(g.k);
  const before = EC.devOf(s, fac, cat);
  EC.noteTrade(s, fac, [], [[g.k, 200]], 0, 200);
  assert.equal(EC.devOf(s, fac, cat), before + 10);
  // each dawn the index drifts back toward its target, and reaches it
  const d1 = EC.devOf(s, fac, 'goods');
  EC.driftDay(s);
  assert.equal(EC.devOf(s, fac, 'goods'), d1 + Math.max(1, Math.floor((-d1 * E.driftPct) / 100)));
  for (let k = 0; k < 60; k++) EC.driftDay(s);
  assert.equal(EC.devOf(s, fac, 'goods'), 0);
  assert.deepEqual(s.colony.econ.dev, [], 'settled rows are dropped');
}));

test('ECO prices: the season and the index bounds', () => on(() => {
  const s = colony('ECO-2');
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  const spring = EC.targetIdx(s, v, 'food');
  s.tick += 3 * 10 * 14400;   // deepcold
  assert.equal(EC.targetIdx(s, v, 'food'), spring + 20);
  EC.noteTrade(s, fac, [['finepottery', 100000]], [], 0, 0);
  assert.equal(EC.devOf(s, fac, 'goods'), -E.devMax);
  assert.ok(EC.catIdx(s, v, fac, 'goods') >= E.idxMin);
}));

test('ECO coins as items: a caravan pays in coin stacks (not the coffer); the mint strikes stacks and the ledger counts them', () => on(() => {
  const s = colony('ECO-3');
  T.ensureTreasury(s);
  const v = T.arrive(s, 'ironmonger');
  put(s, 'finepottery', 1); put(s, 'finepottery', 1);
  v.coins = 99999;
  const c0 = coinItems(s), coffer0 = T.treasuryCoins(s);
  const r = applyCommand(s, { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'finepottery', n: 2 }] });
  assert.equal(r.ok, true, r.reason);
  assert.equal(coinItems(s) - c0, r.got, 'coin stacks on the ground');
  assert.equal(T.treasuryCoins(s), coffer0, 'the coffer is untouched');
  // buying pays from the coffer first, then the stacks
  T.treasuryIn(s, 'tithe', 5);
  put(s, 'coins', 500);   // coin stacks count once they are stored (haulers carry them to a chest or stockpile)
  const g = v.stock[0];
  const r2 = applyCommand(s, { t: 'trade', visitId: v.id, buy: [{ k: g.k, m: g.m, n: 1 }], sell: [] });
  assert.equal(r2.ok, true, r2.reason);
  assert.equal(T.treasuryCoins(s), Math.max(0, 5 - r2.paid));
  // the mint: struck coins are not swallowed by the coffer (bills.js spawns them), and the ledger counts them
  assert.equal(T.mintCoins(s, 30), false);
  const rep = EC.treasuryReport(s);
  assert.equal(rep.seasons[0].mint, 30);
  assert.equal(rep.seasons[0].in, r.got);
  assert.equal(rep.seasons[0].out, r2.paid);
  assert.equal(rep.seasons[0].net, r.got + 30 - r2.paid);
  // the vault: coffer coins become a coin stack
  T.treasuryIn(s, 'tithe', 40);
  const c1 = coinItems(s), cof = T.treasuryCoins(s);
  const rv = applyCommand(s, { t: 'econ', op: 'vault', n: 25 });
  assert.equal(rv.ok, true, rv.reason);
  assert.equal(coinItems(s) - c1, 25); assert.equal(T.treasuryCoins(s), cof - 25);
}));

test('ECO export: kinds marked for export are put on a due caravan\'s bring list and hauled to the depot', () => on(() => {
  const s = colony('ECO-4'); depot(s);
  s.col.forEach((c) => { c.prio.fill(0); c.prio[WORK_IDS.indexOf('haul')] = 1; c.sched.fill(1); });
  put(s, 'ore', 10);
  assert.equal(applyCommand(s, { t: 'econ', op: 'export', k: 'ore', keep: 3 }).ok, true);
  assert.equal(applyCommand(s, { t: 'econ', op: 'export', k: 'statue', keep: 0 }).ok, true);   // refused by the ironmonger
  assert.deepEqual(s.colony.econ.exp, [['ore', 3], ['statue', 0]]);
  const v = T.arrive(s, 'ironmonger');
  toHour(s);
  assert.deepEqual(v.bring, [['ore', null, 7]]);
  assert.equal(v.exb, 1);
  const t = run(s, v.arr - s.tick + 6000, () => TDp.saleHave(s, v, { k: 'ore' }) >= 7);
  assert.ok(t >= 0, 'haulers brought the export ore');
  // dropping a kind
  assert.equal(applyCommand(s, { t: 'econ', op: 'export', k: 'ore', keep: -1 }).ok, true);
  assert.deepEqual(s.colony.econ.exp, [['statue', 0]]);
}, true));

test('ECO auto-sell: crafted goods go to a visiting trader up to the limit, one kind an hour, never past it', () => on(() => {
  const s = colony('ECO-5');
  for (let k = 0; k < 12; k++) put(s, 'finepottery', 1);
  assert.equal(applyCommand(s, { t: 'econ', op: 'auto', n: 100 }).ok, true);
  const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
  v.coins = 99999;
  const each = Math.floor(T.sellPrice(s, 'ironmonger', 'finepottery', 1, fac, v) / 10);
  assert.ok(each > 0 && each <= 100, `each ${each}`);
  const c0 = coinItems(s);
  for (let h = 0; h < 6; h++) toHour(s);
  assert.ok(v.aus > 0 && v.aus <= 100, `sold ${v.aus}`);
  assert.ok(100 - v.aus < each * 2, 'it sells up to the limit');
  assert.equal(coinItems(s) - c0, v.aus, 'paid in coin stacks');
  const rep = EC.treasuryReport(s);
  assert.equal(rep.seasons[0].auto, v.aus); assert.equal(rep.auto, 100);
  // a refused craft (art) is never sold
  const s2 = colony('ECO-6');
  put(s2, 'statue', 1, 'granite');
  applyCommand(s2, { t: 'econ', op: 'auto', n: 500 });
  const v2 = T.arrive(s2, 'ironmonger'); v2.coins = 99999;
  for (let h = 0; h < 3; h++) toHour(s2);
  assert.equal(v2.aus | 0, 0);
  assert.equal(applyCommand(s2, { t: 'econ', op: 'auto', n: 999999 }).ok, false, 'validated');
}));

test('ECO save: a hold mid-visit with moved prices, exports and auto-sell reloads to the same hash', () => on(() => {
  const s = colony('ECO-7');
  for (let k = 0; k < 6; k++) put(s, 'finepottery', 1);
  applyCommand(s, { t: 'econ', op: 'auto', n: 300 });
  applyCommand(s, { t: 'econ', op: 'export', k: 'ore', keep: 0 });
  const v = T.arrive(s, 'ironmonger'); v.coins = 99999;
  toHour(s); toHour(s);
  assert.ok(s.colony.econ.dev.length, 'prices moved');
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.econ, s.colony.econ);
  run(s, 14400); run(a, 14400);
  assert.equal(stateHash(a), stateHash(s), 'same a day later (drift at dawn)');
}));

test('ECO off: no record, legacy prices, the coffer takes caravan coins, the command refuses, hashes match', () => {
  HG.setTrade2(false); EC.setEcon2(false);   // v0.9.4: the flag is on; forced off here
  try {
    const run1 = () => {
      const s = colony('ECO-8');
      T.ensureTreasury(s);
      put(s, 'finepottery', 1);
      const v = T.arrive(s, 'ironmonger'); v.coins = 99999;
      const cof = T.treasuryCoins(s);
      const r = applyCommand(s, { t: 'trade', visitId: v.id, buy: [], sell: [{ k: 'finepottery', n: 1 }] });
      assert.equal(r.ok, true, r.reason);
      assert.equal(T.treasuryCoins(s) - cof, r.got, 'legacy: the coffer');
      run(s, 3000);
      return s;
    };
    const s = run1();
    assert.equal(s.colony.econ, undefined);
    assert.equal(T.mintCoins(s, 10), true, 'legacy mint into the coffer');
    assert.equal(applyCommand(s, { t: 'econ', op: 'auto', n: 10 }).ok, false);
    const v = T.arrive(s, 'ironmonger'), fac = T.visitFaction(s, v);
    assert.equal(T.sellPrice(s, 'ironmonger', 'finepottery', 3, fac, v), T.sellPrice(s, 'ironmonger', 'finepottery', 3, fac));
    for (const f of ['exb', 'aub', 'aus']) assert.equal(v[f], undefined, f);
    const s2 = run1();
    assert.equal(stateHash(s2) === stateHash(run1()), true);
  } finally { HG.setTrade2(null); EC.setEcon2(null); }
});
