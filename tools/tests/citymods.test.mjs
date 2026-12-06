// City C5.3a (EMBERCROWN-CITY.md 6.2; owners E and K): the city type bonuses to work, prices, caravans and research.
//   node --test tools/tests/citymods.test.mjs
// Oracle: each bonus equals its row (js/data/city/citytypes.js mods) in a scene; with no type every mod is 1.0, and a
// hold with a city record but no type runs hash-identical to one without (the legacy-hash rule).
// C5.3b adds its own tests (threat and world) below its own header in this file.
globalThis.location = globalThis.location || { search: '?citytype=1' };
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { installSim, foundColony } = await import('../../js/game/core/setup.js');
const { tick } = await import('../../js/game/core/sim.js');
const { stateHash } = await import('../../js/game/core/state.js');
const { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR } = await import('../../js/game/core/time.js');
const CT = await import('../../js/game/city/citytype.js');
const { DATA } = await import('../../js/data/city/citytypes.js');
const TOILS = await import('../../js/game/work/toils.js');
const { toilHandler, setWorkHooks, workHooks, RUN } = await import('../../js/game/work/jobs.js');
const TR = await import('../../js/game/colony/trade.js');
const CV = await import('../../js/game/colony/caravans.js');
const RS = await import('../../js/game/colony/research.js');
const { all } = await import('../../js/game/colony/defs.js');

installSim({ stage: '2', reset: true, checks: false });
const ROW = Object.fromEntries(DATA.citytype.map((r) => [r.id, r.mods || {}]));
const hold = (seed) => foundColony({ seed: `CITYMODS:${seed}`, name: 'Mods Hold', w: 64, d: 20 });
/** A hold of a held type (primary only), or with a record and no type (type null). */
function typed(s, type, second = null) { const r = CT.ensureCity(s); r.type = type; r.second = second; return s; }

test('no type: every mod is neutral (1.0)', () => {
  const s = typed(hold(1), null);
  for (const k of ['minePct', 'metalPct', 'pricePct', 'caravansYear', 'researchPct']) assert.equal(CT.cityMod(s, k), 0, k);
  for (const sk of ['mining', 'smithing', 'masonry', null]) assert.equal(TOILS.cityWorkSpeed(s, { sk }, 100), 100, String(sk));
  assert.equal(RS.cityLore(s, 7), 7);
  assert.equal(TR.cityPricePct(s), 0);
});

test('work: mining and metalwork speed equal the Deephall and Anvilseat rows', () => {
  const base = { ...workHooks() };
  setWorkHooks({ speed: () => 100, xp: null });
  try {
    for (const [type, sk, key] of [['deephall', 'mining', 'minePct'], ['anvilseat', 'smithing', 'metalPct']]) {
      const s = typed(hold(2), type), p = ROW[type][key];
      assert.ok(p > 0, `${type} has ${key}`);
      assert.equal(TOILS.cityWorkSpeed(s, { sk }, 100), 100 + p, `${type} ${sk}`);
      assert.equal(TOILS.cityWorkSpeed(s, { sk: 'masonry' }, 100), 100, `${type}: other work unchanged`);
      // the scene: a 'work' toil of 30 units of work, run tick by tick, ends in ceil(3000 / (100 + p)) ticks
      const ticks = (st) => { const job = { work: 0, i: 0, toils: [{ t: 'work', n: 30, sk, key: -1 }] }; let n = 0; while (toilHandler('work')(st, { id: 0 }, job, job.toils[0]) === RUN) n++; return n + 1; };
      assert.equal(ticks(s), Math.ceil(3000 / (100 + p)), `${type} toil ticks`);
      assert.equal(ticks(typed(hold(3), null)), 30, 'no type: 30 ticks');
      // half the secondary's value
      const s2 = typed(hold(4), 'fairstead', type);
      assert.equal(TOILS.cityWorkSpeed(s2, { sk }, 100), 100 + Math.trunc(p / 2), `${type} as secondary`);
    }
  } finally { setWorkHooks(base); }
});

test('research: lore points equal the Lanternhold row (+20 %)', () => {
  const s = typed(hold(5), 'lanternhold'), p = ROW.lanternhold.researchPct;
  assert.equal(p, 20);
  assert.equal(RS.cityLore(s, 100), 120);
  let sum = 0;
  for (let t = 0; t < 5000; t++) { s.tick = t; sum += RS.cityLore(s, 1); }
  assert.ok(Math.abs(sum / 5000 - 1.2) < 0.02, `1 point averages 1.2 (${sum / 5000})`);
  // through addLore: banked lore (no research running) gets the same bonus
  s.colony.research = { cur: null, pts: 0 }; s.colony.lore = 0; s.tick = 0;
  RS.addLore(s, 50);
  assert.equal(s.colony.lore, 60);
  const n = typed(hold(6), null); n.colony.research = { cur: null, pts: 0 }; n.colony.lore = 0;
  RS.addLore(n, 50);
  assert.equal(n.colony.lore, 50);
});

test('prices: a Fairstead buys 10 % cheaper and sells 10 % dearer', () => {
  const p = ROW.fairstead.pricePct;
  assert.equal(p, 10);
  const a = typed(hold(7), null), b = typed(hold(7), 'fairstead');
  const t = all('trader')[0], k = all('item').find((d) => d.value >= 50 && d.cat !== 'coins').id;
  for (const n of [1, 10, 100]) {
    const buy0 = TR.buyPrice(a, t.id, k, n), sell0 = TR.sellPrice(a, t.id, k, n);
    assert.equal(TR.buyPrice(b, t.id, k, n), Math.ceil(buy0 * (100 - p) / 100), `buy ${n}`);
    assert.equal(TR.sellPrice(b, t.id, k, n), Math.floor(sell0 * (100 + p) / 100), `sell ${n}`);
  }
});

test('caravans: a Fairstead gets its +1 caravan a year on a hashed day', () => {
  const n = ROW.fairstead.caravansYear;
  assert.equal(n, 1);
  for (let y = 0; y < 6; y++) {
    const d = CV.extraCaravanDays(123, y, n);
    assert.equal(d.length, n);
    assert.deepEqual(d, CV.extraCaravanDays(123, y, n), 'pure');
    assert.ok(d[0] >= 0 && d[0] < DAYS_PER_YEAR);
  }
  const three = CV.extraCaravanDays(9, 2, 3);
  assert.equal(three.length, 3);
  for (let i = 1; i < 3; i++) assert.ok(three[i] - three[i - 1] >= CV.EXTRA_CARAVAN.gap);
  // the scene: on the extra day at the extra hour, the Fairstead gets one more visit than the same hold with no type
  const a = typed(hold(8), null), b = typed(hold(8), 'fairstead');
  const y = Math.floor(a.tick / (DAYS_PER_YEAR * TICKS_PER_DAY)) + 1, day = y * DAYS_PER_YEAR + CV.extraCaravanDays(b.seed >>> 0, y, 1)[0];
  const at = day * TICKS_PER_DAY + CV.EXTRA_CARAVAN.hour * TICKS_PER_HOUR;
  for (const s of [a, b]) { TR.tradeRec(s).visits = []; TR.tradeRec(s).next = at + 99 * TICKS_PER_DAY; s.tick = at; TR.tradeSystem(s); }
  assert.equal(TR.tradeRec(a).visits.length, 0, 'no type: no extra caravan');
  assert.equal(TR.tradeRec(b).visits.length, 1, 'Fairstead: the extra caravan');
  // and on no other hour of that year
  b.tick = at + TICKS_PER_HOUR; TR.tradeRec(b).visits = []; TR.tradeSystem(b);
  assert.equal(TR.tradeRec(b).visits.length, 0);
});

test('hash: a hold with a city record and no type runs identical to one without (legacy-hash rule)', () => {
  const a = hold(9), b = typed(hold(9), null);
  for (let t = 0; t < 6 * TICKS_PER_HOUR; t++) { tick(a); tick(b); }
  delete b.colony.city;
  assert.equal(stateHash(b), stateHash(a));
});

// ==== C5.3b (EMBERCROWN-CITY.md 6.2, 1.4; owners H, B, K): threat and world bonuses ==================================
// Oracle: a Bulwark gets sieges, not raids, at equal thresholds; a Shrinehold gets pilgrims. Also: the Bulwark's +1
// watch region, the Deephall's earlier cave-in warning, the Shrinehold's festival quality; no type: all neutral.
const A3 = await import('../../js/game/threat/arrivals.js');
const K3 = await import('../../js/game/threat/know.js');
const SUP3 = await import('../../js/game/world/support.js');
const FEST3 = await import('../../js/game/colony/festivals.js');
const CR3 = await import('../../js/game/people/creed.js');
const { buildRealm: buildRealm3 } = await import('../../js/game/realm/gen.js');
const { isEmbarkable: isEmb3 } = await import('../../js/game/realm/query.js');
const { realmField: realmField3 } = await import('../../js/game/core/setup.js');
const { liegeOf: liegeOf3 } = await import('../../js/game/threat/causes.js');
const { scheduleIncident: sched3 } = await import('../../js/game/threat/storyteller.js');
const { DAYS_PER_SEASON: DPS3 } = await import('../../js/game/core/time.js');
const { WATCH: WATCH3 } = await import('../../js/data/arrivals.js');

const worlds3 = new Map();
const world3 = (seed) => worlds3.get(seed) || worlds3.set(seed, buildRealm3({ seed }, { history: true })).get(seed);
function realmHold(R, i, tag) {
  const s = foundColony({ seed: `C53b:${tag}:${R.seed}:${i}`, name: 'Mods Hold' });
  s.realm = realmField3(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; s.colony.tier = 4; s.st.v = 2;
  return s;
}
const atSeason3 = (s, k) => { s.tick = k * DPS3 * TICKS_PER_DAY; };
/** Holds at war with every civ but the liege, each civ told `rep`. */
function warHolds3(rep, n = 3) {
  const out = [];
  for (let w = 1; w <= 6 && out.length < n; w++) {
    const R = world3(w), emb = [];
    for (let i = 0; i < R.n * R.n; i++) if (isEmb3(R, i)) emb.push(i);
    for (let k = 0; k < 6 && out.length < n; k++) {
      const i = emb[Math.floor(((k + 0.5) * emb.length) / 6)], s = realmHold(R, i, 'war'), lg = liegeOf3(s, R);
      s.realm.wars = s.realm.wars || [];
      for (const c of R.tables.civs) if (c.id !== lg && c.fell === null) s.realm.wars.push([c.id, lg, 0]);
      for (const c of R.tables.civs) K3.seedReport(s, c.id, rep);
      if (A3.civSources(s, R).some((c) => Number.isFinite(c.days) && c.days <= 20)) out.push({ R, i, lg });
    }
  }
  return out;
}

test('C5.3b siege preference: hostFor, restated (a Bulwark is besieged at the raid thresholds)', () => {
  const base = { stage: 2, met: { thieves: true, raid: true, siege: false, great: false }, kind: 'realm', hostile: true, thiefOk: false,
    days: 5, land: true, citySite: false, season: 0, levy: 100, sentThisSeason: false };
  assert.equal(A3.hostFor(base), 'raid');
  assert.equal(A3.hostFor({ ...base, siegeFirst: true }), 'siege');
  assert.equal(A3.hostFor({ ...base, siegeFirst: true, levyOk: false }), 'raid', 'a spent levy still raids');
  assert.equal(A3.hostFor({ ...base, siegeFirst: true, season: 3 }), 'raid', 'no siege in Deepcold');
  assert.equal(A3.hostFor({ ...base, siegeFirst: true, met: { ...base.met, raid: false }, stage: 1 }), null, 'below the raid rule: nothing');
});

test('C5.3b oracle: a Bulwark gets sieges, not raids, at equal thresholds', () => {
  const rep = [30000, 0, 25, 10, 0];   // the raid rule (wealth >= 20,000), not the siege rule (60,000 / 40 heads)
  const hs = warHolds3(rep);
  assert.ok(hs.length >= 2, 'holds with hostile civs in reach');
  let raids = 0, sieges = 0;
  for (const { R, i } of hs) {
    const ids = (type) => {
      const s = realmHold(R, i, 'war'), lg = liegeOf3(s, R);
      s.realm.wars = [];
      for (const c of R.tables.civs) if (c.id !== lg && c.fell === null) s.realm.wars.push([c.id, lg, 0]);
      for (const c of R.tables.civs) K3.seedReport(s, c.id, rep);
      if (type !== undefined) typed(s, type);
      atSeason3(s, 4);   // a Thaw
      return A3.seasonCandidates(s).map((c) => c.id);
    };
    const plain = ids(undefined), none = ids(null), bul = ids('bulwark'), fair = ids('fairstead');
    assert.deepEqual(none, plain, 'a record with no type plans as no record');
    assert.deepEqual(fair, plain, 'another type: no change');
    assert.ok(!plain.includes('siege') && !plain.includes('great_siege'), 'below the siege rule');
    assert.ok(!bul.includes('raid'), 'a Bulwark is never raided by a civ that would raid');
    assert.equal(bul.length, plain.length, 'the same civs come');
    for (let k = 0; k < plain.length; k++) if (plain[k] === 'raid') assert.equal(bul[k], 'siege', 'raid -> siege');
    raids += plain.filter((x) => x === 'raid').length; sieges += bul.filter((x) => x === 'siege').length;
  }
  assert.ok(raids > 0 && sieges === raids, `raids ${raids} became sieges ${sieges}`);
  console.log(`# C5.3b: ${raids} raids at the raid rule; a Bulwark: ${sieges} sieges, 0 raids`);
});

test('C5.3b warning: a Bulwark sees hosts one region farther; other types and no type unchanged', () => {
  const s = hold(30), r0 = A3.watchRadius(s, 'n');
  assert.equal(r0, WATCH3.base);
  typed(s, 'fairstead'); assert.equal(A3.watchRadius(s, 'n'), r0);
  typed(s, 'bulwark'); assert.equal(A3.watchRadius(s, 'n'), r0 + ROW.bulwark.warnRegions);
  assert.equal(A3.watchRadius(s, 'n', 0, { bulwark: true }), r0 + 1, 'the old option does not add twice');
});

test('C5.3b cave-ins: a Deephall rumbles caveinWarnH hours sooner; no type: as before', () => {
  const s = hold(31), base = SUP3.rumbleTicks(s);
  typed(s, null); assert.equal(SUP3.rumbleTicks(s), base);
  typed(s, 'deephall'); assert.equal(SUP3.rumbleTicks(s), base + ROW.deephall.caveinWarnH * TICKS_PER_HOUR);
  assert.equal(SUP3.caveWarnH(s), CT.cityMod(s, 'caveinWarnH'), 'the mirror equals cityMod');
  typed(s, 'fairstead', 'deephall'); assert.equal(SUP3.caveWarnH(s), CT.cityMod(s, 'caveinWarnH'), 'secondary: half');
});

test('C5.3b festivals: a Shrinehold festival is festivalPct better (capped at 100); no type: the same', () => {
  const s = hold(32);
  for (const q of [0, 10, 40, 66, 67, 100]) assert.equal(FEST3.cityQuality(s, q), q);
  typed(s, 'shrinehold');
  const p = ROW.shrinehold.festivalPct;
  assert.equal(p, 50);
  for (const q of [0, 10, 40, 66, 67, 100]) assert.equal(FEST3.cityQuality(s, q), Math.min(100, Math.floor((q * (100 + p)) / 100)));
  // the scene: the same hold holds the same festival, with and without the type
  const f = all('festival').find((r) => r.on !== 'creed');
  const a = typed(hold(33), null), b = typed(hold(33), 'shrinehold');
  const qa = FEST3.holdFestival(a, f).q, qb = FEST3.holdFestival(b, f).q;
  assert.equal(qb, Math.min(100, Math.floor((qa * (100 + p)) / 100)), `festival ${qa} -> ${qb}`);
});

test('C5.3b oracle: a Shrinehold gets pilgrims of its creed; no type, none', () => {
  let found = 0;
  for (let w = 1; w <= 8 && found < 2; w++) {
    const R = world3(w), emb = [];
    for (let i = 0; i < R.n * R.n; i++) if (isEmb3(R, i)) emb.push(i);
    for (let k = 0; k < 8 && found < 2; k++) {
      const i = emb[Math.floor(((k + 0.5) * emb.length) / 8)];
      const run = (type) => {
        const s = realmHold(R, i, 'pil');
        // every colonist keeps the creed of the nearest civ that keeps one
        const civ = R.tables.civs.find((c) => c && c.fell === null && A3.civCreedOf(c));
        if (!civ) return null;
        const creed = A3.civCreedOf(civ), cr = CR3.ensureCreeds(s);
        cr.of = s.col.filter((c) => c && !c.hp.dead).map((c) => [c.id, creed]).sort((x, y) => x[0] - y[0]);
        if (type !== undefined) typed(s, type);
        const out = [];
        for (let q = 0; q < 4; q++) { atSeason3(s, 4 + q); out.push(...A3.planSources(s, sched3).filter((e) => e.k === 'pilgrim')); }
        return { s, out, creed };
      };
      const sh = run('shrinehold');
      if (!sh || !sh.out.length) continue;
      found++;
      assert.equal(A3.leadCreed(sh.s), sh.creed);
      for (const p of sh.out) {
        assert.ok(p.n >= 2 && p.n <= 6, 'size 2-6');
        assert.equal(p.creed, sh.creed);
        assert.equal(A3.civCreedOf(R.tables.civs[p.civ]), sh.creed, 'a same-creed civ');
        assert.ok(p.path && p.why && p.arrive > p.depart && p.seen <= p.arrive, 'a road, a why, seen on the way');
      }
      assert.equal(sh.out.length, 4, 'one party a season');
      const due = (() => { sh.s.tick = sh.out[sh.out.length - 1].arrive; return A3.dueParties(sh.s, 'pilgrim'); })();
      assert.ok(due.length >= 1, 'due parties for visitors.js');
      assert.equal(run(null).out.length, 0, 'a record with no type: no pilgrims');
      assert.equal(run(undefined).out.length, 0, 'no record: no pilgrims');
      assert.equal(run('bulwark').out.length, 0, 'another type: no pilgrims');
      console.log(`# C5.3b: world ${w}: ${sh.out.length} pilgrim parties in 4 seasons (${sh.out.map((p) => p.n).join(', ')})`);
    }
  }
  assert.ok(found >= 1, 'a Shrinehold with a same-creed civ in reach');
});

test('C5.3b pilgrims after a creed festival (a hold with a city record, no type)', () => {
  const s = hold(34);
  typed(s, null);
  const f = all('festival').find((r) => r.on === 'creed' && r.creed);
  if (!f) return;
  atSeason3(s, 6);
  assert.equal(A3.pilgrimCause(s), null);
  s.colony.fest = { v: 1, last: [], held: 1, hist: [[5 * DPS3 * TICKS_PER_DAY + 3 * TICKS_PER_DAY, f.id, 50, 4]] };
  assert.deepEqual(A3.pilgrimCause(s), { creed: f.creed, why: 'festival' });
  atSeason3(s, 7);
  assert.equal(A3.pilgrimCause(s), null, 'only the season after');
  delete s.colony.city; atSeason3(s, 6);
  assert.equal(A3.pilgrimCause(s), null, 'no city record: the legacy rules');
});
