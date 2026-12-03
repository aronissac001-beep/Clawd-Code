// C1.3 the report and the ladder (EMBERCROWN-CITY.md 1.2, 1.4 levy and ladder; owner H).
// Oracle: `know` changes only when a carrier leaves (scene: a caravan arrives, the hold doubles its wealth, the report is
// unchanged until the caravan leaves); levy equals the formula on 20 random realms; ladder stages monotone in thresholds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON, DAYS_PER_YEAR } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable, travelDays } from '../../js/game/realm/query.js';
import { hash32 } from '../../js/game/core/rand.js';
import { computeWealth } from '../../js/game/colony/wealth.js';
import { arrive, tradeSystem, tradeRec, tradersFrom } from '../../js/game/colony/trade.js';
import { caravanSources } from '../../js/game/colony/caravans.js';
import { spawn } from '../../js/game/work/items.js';
import { realmSites } from '../../js/game/threat/causes.js';
import { storyToPlain } from '../../js/game/core/schema.js';
import * as K from '../../js/game/threat/know.js';
import * as L from '../../js/game/threat/ladder.js';

const D1 = TICKS_PER_DAY;
const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (R) => { const a = []; for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) a.push(i); return a; };
function hold(R, i, seed = 'C13') {
  installSim({ stage: '2', reset: true, checks: true });
  const rx = i % R.n, ry = (i / R.n) | 0;
  const s = foundColony({ seed: `${seed}:${R.seed}:${rx},${ry}`, name: 'Test Hold' });
  s.realm = realmField(R, rx, ry);
  s.rt.realm = R;
  s.colony.tier = 4;
  return s;
}
/** A realm hold with at least one caravan source. */
function tradingHold() {
  for (let w = 1; w <= 12; w++) {
    const R = worldOf(w), all = embarkables(R);
    for (let k = 0; k < 8; k++) {
      const s = hold(R, all[Math.floor(((k + 0.5) * all.length) / 8)]);
      const src = caravanSources(s, R);
      if (src.length && tradersFrom(s, src[0]).length) return { s, R, src: src[0] };
    }
  }
  return null;
}
/** The hook requested of K (C1.3 report): tradeSystem's departures call carrierLeft for each visit that leaves. */
function tradeHour(s, R) {
  const before = tradeRec(s).visits.slice();
  tradeSystem(s);
  for (const v of before) if (!tradeRec(s).visits.includes(v)) K.carrierLeft(s, K.carrierKey(s, v.fac), 'caravan', R);
}

test('C1.3 know: the report changes only when a carrier leaves', () => {
  const h = tradingHold();
  assert.ok(h, 'a hold with a caravan source');
  const { s, R, src } = h;
  s.st.v = 2;
  const civ = src.civ;
  s.tick = 2 * D1 + 600 * 3;
  // a first report, written by an earlier carrier
  K.carrierLeft(s, civ, 'envoy', R);
  const first = K.reportOf(s, civ);
  assert.equal(first[K.REPORT.wealth], computeWealth(s).total);
  // the caravan arrives; the hold doubles its wealth
  const v = arrive(s, tradersFrom(s, src)[0].id, src);
  assert.ok(v && v.fac !== undefined);
  const w0 = computeWealth(s).total;
  const hearth = s.bld.find((b) => b && b.st === 'done') || { x: s.w >> 1, y: s.h >> 1 };
  spawn(s, 'coins', null, 0, Math.max(1, w0), hearth.x + 1, hearth.y + 3);
  const w1 = computeWealth(s).total;
  assert.ok(w1 >= 2 * w0, `wealth doubled (${w0} -> ${w1})`);
  // hours pass while the caravan stays: nothing changes
  let t = Math.ceil((s.tick + 1) / 600) * 600, hours = 0;
  for (; t < v.until; t += 600, hours++) {
    s.tick = t;
    tradeHour(s, R);
    assert.deepEqual(K.reportOf(s, civ), first, `unchanged at tick ${t} while the caravan is here`);
  }
  assert.ok(hours >= 4, `the caravan stayed ${hours} hours`);
  assert.ok(w0 > 0);
  // the caravan leaves: its civ now knows
  s.tick = t;
  tradeHour(s, R);
  assert.ok(!tradeRec(s).visits.includes(v), 'the caravan left');
  const now = K.reportOf(s, civ);
  assert.equal(now[K.REPORT.wealth], w1, 'the report carries the doubled wealth');
  assert.ok(now[K.REPORT.day] >= first[K.REPORT.day]);
  // other civs know nothing
  for (const k of K.knowers(s)) assert.equal(k, String(civ));
});

test('C1.3 know: gated by st.v, allies hear a season late, legacy roles keyed by role', () => {
  const R0 = worldOf(1), all = embarkables(R0);
  const s = hold(R0, all[all.length >> 1]);
  const plain0 = JSON.stringify(storyToPlain(s.st));
  assert.equal(K.carrierLeft(s, 0, 'caravan', R0), null, 'st.v < 2: no write');
  K.noteDeepDug(s, 50); K.noteFelled(s, 9);
  assert.equal(JSON.stringify(storyToPlain(s.st)), plain0, 'a legacy hold saves exactly as before');
  s.st.v = 2;
  // a copy of the record where civs 0 and 1 hold a pact
  const R = { ...R0, tables: { ...R0.tables, civs: R0.tables.civs.map((c) => (c.id === 0 ? { ...c, pacts: [1] } : c)) } };
  assert.deepEqual(K.alliesOf(R, 1), [0]);
  assert.deepEqual(K.alliesOf(R, 0), [1]);
  s.tick = 3 * D1;
  K.carrierLeft(s, 0, 'caravan', R);
  assert.equal(K.reportOf(s, 1), null, 'the ally has not heard yet');
  assert.equal(K.knowSeason(s), 0);
  s.tick = DAYS_PER_SEASON * D1;
  assert.equal(K.knowSeason(s), 1);
  assert.deepEqual(K.reportOf(s, 1), K.reportOf(s, 0), 'the ally copies the report one season later');
  assert.equal(s.st.knowQ.length, 0);
  // an older rumour never overwrites a newer report
  s.tick += 2 * D1;
  K.carrierLeft(s, 1, 'visitor', R);
  const own = K.reportOf(s, 1);
  s.st.knowQ.push([0, '1', [1, 0, 0, 0, 0]]);
  K.knowSeason(s);
  assert.deepEqual(K.reportOf(s, 1), own);
  // legacy role keys and civ keys
  assert.equal(K.carrierKey(s, 'c7'), 7);
  assert.equal(K.carrierKey(s, 'gutterkin'), Number.isInteger(s.realm.bind && s.realm.bind.gutterkin) ? s.realm.bind.gutterkin : 'gutterkin');
  s.realm = null;
  assert.equal(K.carrierKey(s, 'league'), 'league');
  K.carrierLeft(s, 'league', 'caravan', null);
  assert.ok(K.reportOf(s, 'league'));
  // local measures: this season only, clamped
  K.noteDeepDug(s, 10); K.noteBlast(s, 1); K.noteFelled(s, 4); K.noteHunted(s, 2);
  assert.equal(K.deepNoise(s), Math.floor((10 + 20) / 2));
  assert.equal(K.wildAnger(s), 4 + 6);
  K.noteDeepDug(s, 10000);
  assert.equal(K.deepNoise(s), 255);
  s.tick += DAYS_PER_SEASON * D1;
  assert.equal(K.deepNoise(s), 0, 'a new season starts quiet');
  assert.equal(K.wildAnger(s), 0);
  const f = K.fameOf(s);
  assert.ok(Number.isInteger(f) && f >= 0 && f <= 100);
  const d = K.depthOf(s);
  assert.ok(d.deepest >= 0 && d.caverns >= 0);
});

test('C1.3 levy equals the formula on 20 random realms', () => {
  let checked = 0, nonzero = 0;
  for (let w = 1; w <= 20; w++) {
    const R = worldOf(100 + w), all = embarkables(R);
    const i = all[hash32(w, 7) % all.length], rx = i % R.n, ry = (i / R.n) | 0;
    const s = hold(R, i);
    s.st.v = 2;
    const sites = realmSites(s, R);
    for (const c of R.tables.civs) {
      let want = 0;
      for (const x of sites) if (x.civ === c.id && travelDays(R, rx, ry, x.x, x.y) <= L.LADDER.reach) want += 20 * x.size * x.size;
      const full = L.levyFull(R, sites, rx, ry, c.id);
      assert.equal(full, want, `world ${100 + w} civ ${c.id}`);
      L.noteLoss(s, c.id, 7);
      assert.equal(L.levyNow(s, c.id, full), Math.max(0, want - 7));
      checked++; if (want > 0) nonzero++;
    }
    // healing: once a year, by the difficulty's percent
    const c0 = R.tables.civs[0].id;
    L.noteLoss(s, c0, 93);
    s.tick = DAYS_PER_YEAR * D1;
    assert.ok(L.ladderHeal(s));
    assert.equal(L.civRow(s, c0)[L.CIV.lost], 100 - 25);
    assert.ok(!L.ladderHeal(s), 'once a year');
  }
  assert.ok(checked >= 20 && nonzero >= 20, `${checked} civs checked, ${nonzero} with a levy in reach`);
});

test('C1.3 ladder: stages monotone in the report and in the thresholds; quiet after two failed sieges', () => {
  let seed = 1;
  const rnd = (n) => (seed = hash32(seed, 0x9e37)) % n;
  for (let k = 0; k < 2000; k++) {
    const rep = [rnd(260000), rnd(40000), rnd(100), rnd(101), 0];
    const o = { thrPct: [50, 100, 150, 200][rnd(4)], raids: rnd(4), raidsBefore: 1 + rnd(3), full: rnd(3000), levy: 0 };
    o.levy = rnd(o.full + 1);
    const st = L.stageFor(rep, o);
    // more of anything known never lowers the stage
    const up = rep.slice(); up[rnd(3)] += 1 + rnd(50000);
    assert.ok(L.stageFor(up, o) >= st, 'monotone in the report');
    assert.ok(L.stageFor(rep, { ...o, raids: o.raids + 1 }) >= st, 'monotone in raids');
    assert.ok(L.stageFor(rep, { ...o, levy: o.full }) >= st, 'monotone in the levy');
    // higher thresholds (an easier difficulty) never raise it
    assert.ok(L.stageFor(rep, { ...o, thrPct: o.thrPct + 50 }) <= st, 'anti-monotone in thresholds');
    // never besieging without the raids first
    if (st === L.STAGE.besieging) assert.ok(o.raids >= o.raidsBefore);
    const m = L.rulesMet(rep, o);
    if (m.great) assert.ok(m.siege);
  }
  assert.equal(L.stageFor(null, {}), L.STAGE.watching, 'nothing known: Watching');
  // Steadfast rows of 1.4
  assert.equal(L.stageFor([8000, 0, 0, 0, 0], {}), L.STAGE.probing);
  assert.equal(L.stageFor([0, 30000, 0, 0, 0], {}), L.STAGE.raiding);
  assert.equal(L.stageFor([0, 0, 40, 0, 0], { raids: 1, raidsBefore: 2 }), L.STAGE.raiding);
  assert.equal(L.stageFor([0, 0, 40, 0, 0], { raids: 2, raidsBefore: 2, full: 1000, levy: 399 }), L.STAGE.raiding, 'levy under 40 %');
  assert.equal(L.stageFor([0, 0, 40, 0, 0], { raids: 2, raidsBefore: 2, full: 1000, levy: 400 }), L.STAGE.besieging);
  // the season step on a hold, quiet after two failed sieges, the next threshold
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C13-ladder', name: 'Test Hold' });
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360 }), 0, 'st.v < 2: no write');
  assert.equal(s.st.civ, undefined);
  s.st.v = 2;
  L.noteHost(s, 'gutterkin'); L.noteHost(s, 'gutterkin');
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360 }), L.STAGE.besieging);
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360, hostile: false }), L.STAGE.watching);
  L.noteSiegeFailed(s, 'gutterkin');
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360 }), L.STAGE.besieging);
  L.noteSiegeFailed(s, 'gutterkin');
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360 }), L.STAGE.watching, 'quiet');
  s.tick += 4 * DAYS_PER_YEAR * D1;
  assert.equal(L.ladderStep(s, 'gutterkin', [0, 0, 50, 0, 0], { full: 360 }), L.STAGE.besieging, 'back after 4 years');
  s.colony.difficulty = 'hearthkeeper';
  L.seedCiv(s, 'league', 0, 0);
  assert.deepEqual(L.nextThreshold(s, 'league'), { stage: 1, heads: 20, wealth: 16000 });
  // the saved rows are plain JSON
  const p = JSON.parse(JSON.stringify(storyToPlain(s.st)));
  assert.deepEqual(p.civ, s.st.civ);
});
