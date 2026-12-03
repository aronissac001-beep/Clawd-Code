// Sparse worlds and quiet ticks (EMBERCROWN-CITY.md 2.1, 2.2; step C1.2, owner L). Oracles of 12.2 C1.2:
//   - v1 records regenerate CRC-identical (the record CRCs of v0.5.0 itself, below), and the tv 1 season tick is
//     unchanged (a 20-year run's hash, also from v0.5.0);
//   - 200 v2 (Sparse) seeds: median living sites <= 60 % of v1 on the same land, median claimed land <= 40 %, and
//     the per-civ caps hold for founding;
//   - tv 2 over 20 years on 50 seeds: at most one site changes owner per 2 years within 12 regions of the hold, and
//     no civ takes a site past 20 % of the living sites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRealm } from '../../js/game/realm/gen.js';
import { recordParts } from '../../js/game/realm/record.js';
import { settleHistory, civSiteCap, eventAt, eventCount } from '../../js/game/realm/history.js';
import { seasonStep, realmTickSystem, PREP_TICKS, SEASON_TICKS, realmTv, upgradeRealmTv, TICK } from '../../js/game/realm/tick.js';
import { HISTORY_GEN2 } from '../../js/data/realm/civkinds.js';
import { historyRules, settleOf, activityPct, PARAM_ROWS2 } from '../../js/data/realm/params.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { sitesNow } from '../../js/game/colony/factions.js';
import { yearOf } from '../../js/game/core/time.js';

const hex = (a) => a.map((c) => (c >>> 0).toString(16)).join(',');
const median = (a) => { const b = a.slice().sort((p, q) => p - q), m = b.length >> 1; return b.length & 1 ? b[m] : (b[m - 1] + b[m]) / 2; };
const living = (R) => R.tables.sites.filter((s) => s.razed === null && s.civ !== null);
function claimedShare(R) {
  const f = R.fields;
  let land = 0, cl = 0;
  for (let i = 0; i < f.elev.length; i++) if (f.elev[i] >= R.seaLevel) { land++; if (f.owner[i]) cl++; }
  return cl / land;
}

// ---- v1 unchanged ------------------------------------------------------------------------------------------------
// recordParts(buildRealm(p, { history: true })).crc as v0.5.0 (HEAD eef105d) wrote it.
const V1_CRC = {
  '1:standard': 'c973c97d,4e7bcaf7,ef40c337', '2:small': 'cb5e17b7,3f777b80,c60373a8', '3:standard': 'ff44f0c,d557ac95,adaf050f',
  '7:large': 'ff1f41a2,52dd26fd,8db0298f', 'Annals:small': 'f34f429e,b802d314,fac38b7f',
};
test('v1 records regenerate CRC-identical (gv 1: no settle or activity params, history v1)', () => {
  for (const [k, want] of Object.entries(V1_CRC)) {
    const [seed, size] = k.split(':'), R = buildRealm({ seed: /^\d+$/.test(seed) ? +seed : seed, size }, { history: true });
    assert.equal(R.gv, 1);
    assert.equal(historyRules(R), 1);
    assert.ok(!('settle' in R.params) && !('activity' in R.params), 'a v1 world has no v2 params');
    assert.equal(hex(recordParts(R).crc), want, k);
  }
});

/** A hold at the embarkable region nearest the centre of R; s for seasonStep (no ledger, no renown). */
function holdOn(R, tv) {
  const n = R.n, c = n >> 1;
  let best = -1, bd = 1e9;
  for (let i = 0; i < n * n; i++) {
    if (!isEmbarkable(R, i)) continue;
    const x = i % n, y = (i - x) / n, d = Math.max(Math.abs(x - c), Math.abs(y - c));
    if (d < bd) { bd = d; best = i; }
  }
  const rx = best % n, ry = (best - rx) / n;
  const realm = { wid: R.wid, seed: R.seed, gv: R.gv, params: R.params, rx, ry, embarkYear: R.years, year: R.years, sites: [], wars: [], dead: [], ev: [] };
  if (tv === 2) realm.tv = 2;
  return { tick: 0, realm, colony: {} };
}
/** Run `years` of season steps; calls each(s) after every step. */
function runYears(R, s, years, each) {
  for (let q = 1; q <= years * 4; q++) {
    s.tick = q * SEASON_TICKS;
    const y = s.realm.embarkYear + yearOf(s.tick);
    if (y > s.realm.year) s.realm.year = y;
    seasonStep(s, R);
    if (each) each(s);
  }
}
const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };

// JSON of s.realm after 20 years of tv 1 season steps (world seeds 1-3, standard), as v0.5.0 computed it.
const V1_TICK = { 1: '82cb65d7', 2: 'd951f54f', 3: 'd173c08f' };
test('tv 1 season ticks are unchanged (absent tv reads 1)', () => {
  for (const seed of [1, 2, 3]) {
    const R = buildRealm({ seed }, { history: true }), s = holdOn(R, 1);
    assert.equal(realmTv(s.realm), 1);
    runYears(R, s, 20);
    assert.equal(fnv(JSON.stringify(s.realm)), V1_TICK[seed], `seed ${seed}`);
  }
});

// ---- 2.1: sparse worlds ------------------------------------------------------------------------------------------
test('params rows: Settlement and World activity, defaults and fallbacks', () => {
  assert.deepEqual(PARAM_ROWS2.settle.values, ['sparse', 'normal', 'crowded']);
  assert.equal(settleOf({}), 'sparse'); assert.equal(settleOf({ settle: 'crowded' }), 'crowded'); assert.equal(settleOf({ settle: 'x' }), 'sparse');
  assert.equal(activityPct({}), 100); assert.equal(activityPct({ activity: 'quiet' }), 50); assert.equal(activityPct({ activity: 'turbulent' }), 150);
  assert.equal(activityPct({ activity: 'toString' }), 100);
  assert.equal(historyRules({ gv: 2 }), 2); assert.equal(historyRules({ gv: 1 }), 1); assert.equal(historyRules({}), 1);
});

test('200 Sparse seeds: living sites <= 60 % of v1, claimed land <= 40 %, per-civ caps hold, guarantees met', () => {
  const v1 = [], v2 = [], cl = [];
  let capFaults = 0, warnings = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const R = buildRealm({ seed }, { history: false });
    settleHistory(R);
    v1.push(living(R).length);
    R.gv = 2; R.params = { ...R.params, settle: 'sparse', activity: 'normal' }; R.warnings = [];
    settleHistory(R);
    const L = living(R);
    v2.push(L.length); cl.push(claimedShare(R));
    warnings += R.warnings.length;
    // founding never passes a civ's cap: a civ gains sites only by founding (stopped at its cap), by taking (counted
    // here) and by a split (at most half of a parent within its cap), so its living sites <= cap + the sites it took
    const T = R.tables, took = new Map(), row = HISTORY_GEN2.settle.sparse;
    for (let k = 0, n = eventCount(R); k < n; k++) { const e = eventAt(R, k); if (e.key === 'site.taken') took.set(e.a, (took.get(e.a) || 0) + 1); }
    for (const c of T.civs) if (L.filter((s) => s.civ === c.id).length > civSiteCap(c.kind, row) + (took.get(c.id) || 0)) capFaults++;
  }
  const m1 = median(v1), m2 = median(v2), mc = median(cl);
  console.log(`# sparse: median living sites v1 ${m1}, v2 ${m2} (${Math.round((m2 / m1) * 100)} %), median claimed land ${Math.round(mc * 100)} %, max ${Math.round(Math.max(...cl) * 100)} %, history warnings ${warnings}`);
  assert.ok(m2 <= 0.6 * m1, `median living sites ${m2} > 60 % of ${m1}`);
  assert.ok(mc <= 0.4, `median claimed land ${mc}`);
  assert.equal(capFaults, 0, 'per-civ founding caps');
  assert.ok(warnings <= 4, `history guarantee warnings on sparse worlds: ${warnings}`);
});

test('Settlement orders the density: sparse < normal < crowded (10 seeds, median living sites)', () => {
  const by = {};
  for (const settle of ['sparse', 'normal', 'crowded']) {
    by[settle] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const R = buildRealm({ seed }, { history: false });
      R.gv = 2; R.params = { ...R.params, settle };
      settleHistory(R);
      by[settle].push(living(R).length);
    }
  }
  assert.ok(median(by.sparse) < median(by.normal) && median(by.normal) <= median(by.crowded), JSON.stringify(by));
});

test('history v2 is deterministic', () => {
  const run = () => { const R = buildRealm({ seed: 11 }, { history: false }); R.gv = 2; R.params = { ...R.params, settle: 'sparse' }; settleHistory(R); return hex(recordParts(R).crc); };
  assert.equal(run(), run());
});

// ---- 2.2: quiet ticks ---------------------------------------------------------------------------------------------
function tickRun(R, tv, act) {
  const s = holdOn(R, tv), hold = { x: s.realm.rx, y: s.realm.ry };
  if (act) s.realm.params = { ...s.realm.params, activity: act };
  let prev = sitesNow(s, R).map((t) => t.civ), near = 0, shareFaults = 0;
  const rec = R.tables.sites;
  runYears(R, s, 20, () => {
    const now = sitesNow(s, R), all = now.filter((t) => t.civ !== null).length, by = new Map();
    for (const t of now) if (t.civ !== null) by.set(t.civ, (by.get(t.civ) || 0) + 1);
    now.forEach((t, k) => {
      if (t.civ === prev[k]) return;
      if (Math.max(Math.abs(t.x - hold.x), Math.abs(t.y - hold.y)) <= 12) near++;
      // a site taken (not freed back to its record civ) leaves its taker at most 20 % of the living sites
      if (tv === 2 && t.civ !== null && t.civ !== rec[k].civ && by.get(t.civ) * 100 > TICK.v2.sharePct * all + 100) shareFaults++;
    });
    prev = now.map((t) => t.civ);
  });
  return { near, shareFaults, wars: s.realm.wars.length };
}
test('tv 2 over 20 years on 50 seeds: <= 1 owner change per 2 years within 12 regions; no take past 20 %', () => {
  let worst = 0, sum1 = 0, sum2 = 0, faults = 0, wars1 = 0, wars2 = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const R = buildRealm({ seed }, { history: true });
    const a = tickRun(R, 1), b = tickRun(R, 2);
    sum1 += a.near; sum2 += b.near; wars1 += a.wars; wars2 += b.wars;
    if (b.near > worst) worst = b.near;
    faults += b.shareFaults;
  }
  console.log(`# 20 years x 50 seeds: owner changes within 12 regions tv1 ${sum1}, tv2 ${sum2} (worst seed ${worst}); delta wars tv1 ${wars1}, tv2 ${wars2}`);
  assert.ok(worst <= 10, `a seed had ${worst} owner changes in 20 years within 12 regions`);
  assert.equal(faults, 0, 'takes past the 20 % share');
  assert.ok(sum2 < sum1 || sum1 === 0, 'tv 2 is quieter than tv 1');
});

test('World activity scales the tv 2 world: quiet <= normal <= turbulent (wars declared, 20 seeds)', () => {
  const w = { quiet: 0, normal: 0, turbulent: 0 };
  for (let seed = 1; seed <= 20; seed++) {
    const R = buildRealm({ seed }, { history: true });
    for (const act of Object.keys(w)) w[act] += tickRun(R, 2, act).wars;
  }
  assert.ok(w.quiet <= w.normal && w.normal <= w.turbulent, JSON.stringify(w));
});

test('upgradeRealmTv is idempotent and leaves realm-less holds alone', () => {
  const s = { realm: { sites: [] } };
  assert.equal(upgradeRealmTv(s), true); assert.equal(s.realm.tv, 2); assert.equal(upgradeRealmTv(s), false);
  assert.equal(upgradeRealmTv({ realm: null }), false);
});

test('a tv 2 hold: the PREP_TICKS split and a JSON reload give the same world as whole season steps', () => {
  const R = buildRealm({ seed: 5 }, { history: true });
  const a = holdOn(R, 2);
  runYears(R, a, 6);
  let b = holdOn(R, 2);
  b.rt = { realm: R };
  for (let q = 1; q <= 24; q++) {
    const T0 = q * SEASON_TICKS;
    for (let t = T0 - PREP_TICKS; t <= T0; t++) { b.tick = t; realmTickSystem(b); }
    if (q === 12) { const rt = b.rt; b = JSON.parse(JSON.stringify({ ...b, rt: undefined })); b.rt = rt; }
  }
  assert.equal(JSON.stringify(b.realm), JSON.stringify(a.realm));
});
