// City C4.4 (EMBERCROWN-CITY.md 8.2 coinage, lawcodes, guildcharters; 8.6 treasury and tithe; owners K and M).
//   node --test tools/tests/coin.test.mjs
// Oracle: treasury in = out over a 100-day ledger; tribute paid in coins at full value. Also: a hold without the new
// records runs as before (the legacy-hash rule); the ERAS2 sub-migrations make them; Order and Labour need Law codes in a
// v2 book (the old justice switch never); a guildhall counts double for every guild once Guild charters is known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash, runSubMigrations } from '../../js/game/core/state.js';
import { SKILL_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import * as P from '../../js/game/people/colonists.js';
import { installCity } from '../../js/game/city/index.js';
import * as C from '../../js/game/city/circles.js';
import * as L from '../../js/game/city/laws.js';
import * as T from '../../js/game/colony/trade.js';
import * as R from '../../js/game/colony/research.js';
import { spawn } from '../../js/game/work/items.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
// v0.9.4 W9-SHIP: ECON2 is on (prices move, caravans and the mint pay in coin stacks); this file's oracles pin the rules
// it extends, so it plays with ECON2 off (tools/tests/economy.test.mjs covers it on)
import { setEcon2 } from '../../js/game/colony/economy.js';
setEcon2(false);

installSim({ stage: '2', reset: true, checks: false });
installCity();
L.installLaws();

const SK = (id) => SKILL_IDS.indexOf(id);
const at = (s, day, hour) => { s.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR; };
function hold(pop, seed = 1) {
  const s = foundColony({ seed: `COIN:${seed}`, name: 'Coin Hold', w: 128, d: 20 });
  const hb = centrePlaza(s);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); P.spawnColonist(s, c, hb.x, hb.y); c.z = hb.z; }
  s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id).forEach((c, k) => {
    c.age = 30; c.anc = 'human';
    c.sk[SK(['smithing', 'mining', 'cooking', 'masonry', 'tailoring', 'lore'][k % 6])][0] = 6 + (k % 12);
  });
  return s;
}
function political(pop = 40, seed = 1) {
  const s = hold(pop, seed);
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { at(s, d, C.DAY_HOUR); C.circlesSystem(s); }
  at(s, 3, L.DAWN_HOUR); L.lawsSystem(s);
  return s;
}
const stockCoins = (s) => s.items.reduce((n, it) => n + (it && it.k === 'coins' && !it.f ? it.n : 0), 0);

test('no treasury, no book v2: coins, levies and the law gate are as before; the ERAS2 migrations are dark', () => {
  const s = political(40, 2);
  const h = stateHash(s);
  assert.equal(T.treasuryOf(s), null);
  assert.equal(T.colonyCoins(s), T.stockCount(s, { k: 'coins' }));
  assert.equal(L.codesRule(s), false);
  assert.equal(L.lawLocked(s, 'hours'), false);
  T.treasuryHour(s); L.lawsSystem(s);
  assert.equal(stateHash(s), h, 'nothing new is written');
  const ran = runSubMigrations(s, { flags: { ERAS2: false } });   // ERAS2 pinned off: neither C4.4 migration runs
  assert.ok(!ran.includes('treasury') && !ran.includes('lawcodes'), ran.join(','));
  assert.equal(s.colony.treasury, undefined);
  assert.equal(L.bookOf(s).v, L.BOOK_V);
  assert.equal(L.proposeLaw(s, 'hours', 'long').ok, true, 'a v1 book may change Labour without Law codes');
});

test('the ERAS2 sub-migrations make the treasury and move the book to the law-codes rule (once)', () => {
  const s = political(40, 3);
  const ran = runSubMigrations(s, { flags: { ERAS2: true } });
  assert.ok(ran.includes('treasury') && ran.includes('lawcodes'), ran.join(','));
  assert.equal(T.treasuryOf(s).coins, 0);
  assert.equal(L.bookOf(s).v, L.CODES_V);
  assert.deepEqual(runSubMigrations(s, { flags: { ERAS2: true } }).filter((x) => x === 'treasury' || x === 'lawcodes'), []);
});

test('oracle: treasury in = out over a 100-day ledger (tithe, tariffs, mint, market, wages, tribute)', () => {
  const s = political(40, 4);
  L.ensureCodes(s); T.ensureTreasury(s);
  R.grantTech(s, 'coinage');
  const b = L.bookOf(s);
  b.cur.tithe = 'fifth'; b.cur.trade = 'tariffs'; b.fx = L.sumEffects(b.cur);
  const day0 = 4;
  let seasons = 0, wages = 0, tribute = 0, minted = 0;
  for (let d = day0; d < day0 + 100; d++) {
    for (let h = 0; h < 24; h++) {
      at(s, d, h);
      const before = T.treasuryOf(s).season;
      T.treasuryHour(s);
      if (T.treasuryOf(s).season !== before) seasons++;
    }
    if (d % 7 === 0) { assert.equal(T.mintCoins(s, 30), true); minted += 30; }
    if (d % 10 === 5) wages += T.spendTreasury(s, 'wages', 25);
    if (d % 30 === 0) tribute += T.payTribute(s, 40).coins;
  }
  const lg = T.treasuryLedger(s);
  assert.equal(lg.balanced, true);
  assert.equal(lg.open + lg.in - lg.out, lg.coins);
  assert.equal(seasons, 10, '100 days are 10 seasons');
  assert.equal(lg.inBy.tithe, 10 * 160, 'a fifth: 160 coins a season with Coinage');
  assert.equal(lg.inBy.tariffs, 10 * 60);
  assert.equal(lg.inBy.mint, minted);
  assert.equal(lg.outBy.wages, wages);
  assert.equal(lg.outBy.tribute, tribute);
  assert.ok(lg.in > 0 && lg.out > 0);
  // the log keeps the newest movements; each matches a ledger cause
  const t = T.treasuryOf(s);
  assert.ok(t.log.length > 0 && t.log.length <= T.TREASURY.logN);
  for (const [, cause, n] of t.log) assert.ok(n > 0 ? t.inn[cause] > 0 : t.out[cause] > 0, cause);
});

test('without Coinage the tithe comes in kind, at half', () => {
  const s = political(40, 5);
  L.ensureCodes(s); T.ensureTreasury(s);
  const b = L.bookOf(s); b.cur.tithe = 'tenth'; b.fx = L.sumEffects(b.cur);
  assert.deepEqual(T.leviesOf(s), [['tithe', 40]]);
  R.grantTech(s, 'coinage');
  assert.deepEqual(T.leviesOf(s), [['tithe', 80]]);
});

test('oracle: tribute paid in coins at full value; what coins cannot cover is paid in goods at half', () => {
  const s = political(40, 6);
  T.ensureTreasury(s); R.grantTech(s, 'coinage');
  T.treasuryIn(s, 'mint', 120);
  const st0 = stockCoins(s);
  const r = T.payTribute(s, 100);
  assert.deepEqual(r, { coins: 100, kind: 0, short: 0 }, 'a coin pays a coin of tribute');
  assert.equal(T.treasuryCoins(s), 20, 'the coffer pays first');
  assert.equal(stockCoins(s), st0, 'the coin stacks are untouched while the coffer can pay');
  // the coffer and the stacks short: goods make up the rest at half their value
  const hb = centrePlaza(s);
  for (const it of s.items) if (it && it.k === 'coins') it.f = true;   // put the coin stacks out of reach
  const coin = T.colonyCoins(s);
  assert.equal(coin, 20);
  spawn(s, 'cutgem', null, 0, 10, hb.x + 1, hb.y + 1, { z: hb.z });
  const r2 = T.payTribute(s, 60);
  assert.equal(r2.coins, 20);
  assert.ok(r2.kind + r2.short === 40, JSON.stringify(r2));
  assert.equal(T.treasuryLedger(s).balanced, true);
});

test('diplomacy and caravans draw the coffer first and pay sales into it', () => {
  const s = political(40, 7);
  T.ensureTreasury(s);
  T.treasuryIn(s, 'mint', 50);
  const st0 = stockCoins(s), all0 = T.colonyCoins(s);
  assert.equal(all0, T.stockCount(s, { k: 'coins' }) + 50);
  assert.equal(T.takeStock(s, { k: 'coins' }, 30), 30);
  assert.equal(T.treasuryCoins(s), 20);
  assert.equal(stockCoins(s), st0);
  assert.equal(T.treasuryOf(s).out.tribute, 30);
  const fromStacks = Math.min(5, T.stockCount(s, { k: 'coins' }));
  assert.equal(T.takeCoins(s, 25, 'bribe'), 20 + fromStacks);
  assert.equal(T.treasuryCoins(s), 0);
  assert.equal(stockCoins(s), st0 - fromStacks, 'the rest from the coin stacks');
  assert.equal(T.treasuryLedger(s).balanced, true);
});

test('Order and Labour need Law codes in a v2 book; the old justice switch never does', () => {
  const s = political(40, 8);
  L.ensureCodes(s);
  assert.equal(L.lawLocked(s, 'hours'), true);
  assert.equal(L.lawLocked(s, 'curfew'), true);
  assert.equal(L.lawLocked(s, 'tithe'), false, 'Coin is not gated');
  const r = L.proposeLaw(s, 'hours', 'long');
  assert.equal(r.ok, false); assert.match(r.reason, /Law codes/);
  assert.equal(L.proposeLaw(s, 'tithe', 'tenth').ok, true);
  assert.equal(L.switchToLaw(s, false).ok, true, 'the Settings > Laws switch still proposes justice');
  const v = L.lawBookView(s);
  assert.equal(v.cats.find((c) => c.id === 'labour').laws[0].locked, 'lawcodes');
  R.grantTech(s, 'lawcodes');
  assert.equal(L.lawLocked(s, 'hours'), false);
  assert.equal(L.proposeLaw(s, 'hours', 'long').ok, true);
});

test('a guildhall counts double for every guild once Guild charters is known', () => {
  const s = political(40, 9);
  const rec = C.polityRec(s);
  const guilds = rec.circles.filter((c) => c.fam === 'guild' && c.low < 0);
  assert.ok(guilds.length > 0, 'guilds formed');
  const live = new Map(s.col.filter((c) => !c.hp.dead).map((c) => [c.id, c]));
  const share = () => { C.computePower(s, rec, live, new Set()); return guilds.reduce((n, c) => n + c.pw, 0); };
  const base = share();
  rec.halls = { ...rec.halls, [C.GUILDHALL]: 4 };
  assert.equal(share(), base, 'without the tech a guildhall adds nothing');
  R.grantTech(s, C.GUILD_TECH);
  assert.ok(share() > base, 'with Guild charters the guilds gain power');
  assert.ok(C.hallTiers(s) && typeof C.hallTiers(s) === 'object');
});
