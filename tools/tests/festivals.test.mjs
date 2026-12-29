// Festivals (EMBERCROWN-WORLD.md 5 row 17; step W6.4b). Oracle: a festival's quality follows its inputs monotonically;
// each festival day fires once per year. Also: the rows are whole (date, founding and one per creed; thoughts and
// renown measures known), a raid through the whole window cancels the year's festival, the record saves and reloads to
// the same hash, and a realm-less hold never holds one (the legacy-hash rule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT } from '../../js/data/index.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { idx, isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR } from '../../js/game/core/time.js';
import { saveBlob, loadBlob } from '../../js/game/save/colonysave.js';
import * as F from '../../js/game/colony/festivals.js';

installSim({ stage: '2' });
F.installFestivals();
const fests = CONTENT.all('festival'), creeds = CONTENT.all('creed');

test('the festival rows: three dates, founding day, one per creed; thoughts and renown measures known', () => {
  assert.equal(fests.filter((f) => f.on === 'date').length, 3);
  assert.equal(fests.filter((f) => f.on === 'founding').length, 1);
  const per = fests.filter((f) => f.on === 'creed').map((f) => f.creed).sort();
  assert.deepEqual(per, creeds.map((c) => c.id).sort(), 'one festival per creed');
  for (const f of fests) {
    assert.ok(F.festivalDay(f) >= 0, `${f.id} has a day`);
    for (const t of f.thoughts) assert.ok(CONTENT.has('thought', t.thought), `${f.id}: ${t.thought}`);
    assert.ok(F.measureDomain(f.renown.measure), `${f.id}: ${f.renown.measure} has a renown domain`);
    assert.ok(F.tierThought(f, 0) && F.tierThought(f, 100), `${f.id}: a thought at every quality`);
  }
  const d = new Set(fests.filter((f) => f.on === 'date').map((f) => F.festivalDay(f)));
  assert.equal(d.size, 3, 'the dates differ');
});

test('oracle: quality follows each input monotonically (scores and the weighted sum, 11 rows x 3000 draws)', () => {
  let x = 12345;
  const rnd = (n) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };
  const KEYS = ['foodPts', 'drink', 'instr', 'instrQ', 'imp', 'hall'];
  let checks = 0, rises = 0;
  for (const f of fests) {
    for (let k = 0; k < 3000; k++) {
      const raw = { heads: 1 + rnd(30), foodPts: rnd(600), drink: rnd(120), instr: rnd(8), instrQ: rnd(60), hall: rnd(2) === 1, imp: rnd(200) };
      const q0 = F.festivalQuality(f, F.scores(raw)), s0 = F.scores(raw);
      for (const key of KEYS) {
        const up = { ...raw, [key]: key === 'hall' ? true : raw[key] + 1 + rnd(40) };
        const s1 = F.scores(up), q1 = F.festivalQuality(f, s1);
        for (const i of F.INPUTS) assert.ok(s1[i] >= s0[i], `${f.id}: ${key} up lowers ${i}`);
        assert.ok(q1 >= q0, `${f.id}: ${key} up lowers quality ${q0} -> ${q1}`);
        if (q1 > q0) rises++;
        checks++;
      }
      // more heads with the same stock never raises quality; every score stays 0-100
      const crowd = { ...raw, heads: raw.heads + 1 + rnd(10) };
      assert.ok(F.festivalQuality(f, F.scores(crowd)) <= q0, `${f.id}: more heads raised quality`);
      for (const i of F.INPUTS) assert.ok(s0[i] >= 0 && s0[i] <= 100);
    }
    // the extremes: nothing gives 0, plenty gives 100; the tier thought rises with quality
    assert.equal(F.festivalQuality(f, F.scores({ heads: 5, foodPts: 0, drink: 0, instr: 0, instrQ: 0, hall: false, imp: 0 })), 0);
    assert.equal(F.festivalQuality(f, F.scores({ heads: 5, foodPts: 1e4, drink: 1e3, instr: 9, instrQ: 99, hall: true, imp: 500 })), 100);
    let lastMin = -1;
    for (let q = 0; q <= 100; q++) { const th = F.tierThought(f, q), m = f.thoughts.find((t) => t.thought === th).min; assert.ok(m >= lastMin); lastMin = m; }
  }
  console.log(`  ${checks} single-input raises: none lowered quality, ${rises} raised it`);
  assert.ok(rises > checks / 4);
});

// a realm hold (world 11), as creed.test.mjs founds it
const realm = buildRealm({ seed: 11 });
function regionPick() {
  for (let ry = 3; ry < realm.n - 3; ry += 2) for (let rx = 3; rx < realm.n - 3; rx += 2) if (isEmbarkable(realm, idx(realm, rx, ry))) return [rx, ry];
  return null;
}
const [RX, RY] = regionPick();
function found() {
  const s = foundColony({ seed: 'x', name: 'Feast Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
  s.rt.realm = realm;
  return s;
}
const run = (s, ticks) => { const end = s.tick + ticks; while (s.tick < end && s.colony.fallen !== true) tick(s); return s; };
/** The faithful of today's creed festival: every colonist but the first keeps the creed whose day it is (a sorted
 *  creed record, as creed.js keeps it); the first keeps another creed. */
function creedsFor(s, day) {
  const today = creeds.find((c) => F.festivalDay(fests.find((f) => f.creed === c.id)) === day % DAYS_PER_YEAR) || creeds[0];
  const other = creeds.find((c) => c.id !== today.id);
  const ids = s.col.map((c) => c.id).sort((a, b) => a - b);
  s.colony.creed = { v: 1, liege: null, of: ids.map((id, k) => [id, (k ? today : other).id]), credit: 0, talks: 0, conv: 0, last: -1 };
}

test('a hold\'s stock raises quality: food, then drink (the live inputs)', () => {
  const s = found();
  const f = CONTENT.get('festival', 'harvest_home');
  const heads = s.col.length, base = F.festivalQuality(f, F.scores(F.rawInputs(s, heads)));
  s.rt.stock.feast = (s.rt.stock.feast | 0) + 3 * heads;
  const fed = F.festivalQuality(f, F.scores(F.rawInputs(s, heads)));
  s.rt.stock.ale = (s.rt.stock.ale | 0) + 3 * heads;
  const drunk = F.festivalQuality(f, F.scores(F.rawInputs(s, heads)));
  console.log(`  harvest home with ${heads} heads: ${base} bare, ${fed} with feasts, ${drunk} with ale too`);
  assert.ok(fed > base && drunk > fed);
});

test('oracle: each festival day fires once per year (3 years hour by hour, every hour twice; a raid cancels one year)', () => {
  const s = found();
  const years = 3, count = new Map(), seenAt = new Map();
  const raidYear = 1, raidFest = CONTENT.get('festival', 'harvest_home'), raidDay = DAYS_PER_YEAR * raidYear + F.festivalDay(raidFest);
  for (let day = 0; day < years * DAYS_PER_YEAR; day++) {
    s.raids = day === raidDay ? [{ id: 99, stage: 'active' }] : [];
    creedsFor(s, day);
    for (let h = 0; h < 24; h++) {
      s.tick = day * TICKS_PER_DAY + h * TICKS_PER_HOUR;
      for (let rep = 0; rep < 2; rep++) {
        const before = s.colony.fest ? s.colony.fest.held : 0;
        F.festivalSystem(s);
        const r = F.festRec(s);
        for (let j = r ? r.hist.length - ((r.held - before)) : 0; r && j < r.hist.length; j++) {
          const [t, id, q, n] = r.hist[j], key = `${id}@${Math.floor(t / TICKS_PER_DAY / DAYS_PER_YEAR)}`;
          count.set(key, (count.get(key) || 0) + 1);
          seenAt.set(key, [t, q, n]);
          assert.ok(F.festivalToday(CONTENT.get('festival', id), t, F.foundingDay(s)), `${id} held on its day`);
          assert.equal(Math.floor((t % TICKS_PER_DAY) / TICKS_PER_HOUR), F.FEST_HOUR, `${id} at the festival hour`);
        }
      }
    }
  }
  s.raids = [];
  for (const f of fests) for (let y = 0; y < years; y++) {
    const key = `${f.id}@${y}`, want = (f.on === 'founding' && y === 0) || (f.id === raidFest.id && y === raidYear) ? 0 : 1;
    assert.equal(count.get(key) || 0, want, `${key} held ${count.get(key) || 0} times`);
  }
  const r = F.festRec(s);
  console.log(`  ${r.held} festivals over ${years} years (${fests.length} rows; founding from year 2; ${raidFest.id} cancelled by a raid in year ${raidYear + 1})`);
  assert.equal(r.held, fests.length * years - 1 - 1);
  // the thought reached the participants of a creed festival only
  const cf = fests.find((f) => f.on === 'creed');
  creedsFor(s, F.festivalDay(cf));
  assert.equal(seenAt.get(`${cf.id}@2`)[2], s.col.length - 1, 'a creed festival: its faithful only');
  assert.equal(F.participants(s, cf).length, s.col.length - 1);
});

test('a realm hold: 3 days twice give the same hashes, First Thaw is held, and a save reloads to the same hash', async () => {
  const hs = [[], []], ss = [];
  for (const k of [0, 1]) {
    const s = found();
    ss.push(s);
    for (let d = 1; d <= 3; d++) { run(s, TICKS_PER_DAY); hs[k].push(stateHash(s)); }
  }
  assert.deepEqual(hs[0], hs[1]);
  const s = ss[0], r = F.festRec(s);
  assert.ok(r && r.hist.some((h) => h[1] === 'first_thaw'), 'First Thaw was held on Thaw day 3');
  const [t0, , q, n] = r.hist.find((h) => h[1] === 'first_thaw'), th = F.tierThought(CONTENT.get('festival', 'first_thaw'), q);
  assert.equal(Math.floor(t0 / TICKS_PER_DAY), F.festivalDay(CONTENT.get('festival', 'first_thaw')));
  // a third run stops just after the festival: every living colonist took the tier thought
  const s3 = found();
  run(s3, t0 + 1 - s3.tick);
  const live = s3.col.filter((c) => !c.hp.dead);
  assert.equal(n, live.length);
  assert.ok(live.every((c) => c.thoughts.some((x) => x[0] === th)), `everyone took ${th}`);
  const s2 = await loadBlob(await saveBlob(s));
  s2.rt.realm = realm;
  assert.deepEqual(s2.colony.fest, r);
  assert.equal(stateHash(s2), stateHash(s));
  run(s, TICKS_PER_DAY); run(s2, TICKS_PER_DAY);
  assert.equal(stateHash(s2), stateHash(s), 'save, reload and a day: the same hash');
  const v = F.festivalsView(s);
  assert.ok(v.on && v.rows.length === fests.length && v.rows.every((x, i, a) => !i || a[i - 1].inDays <= x.inDays));
  console.log(`  First Thaw: quality ${q}, ${n} colonists took ${th}; next: ${v.rows[0].name} in ${v.rows[0].inDays} days`);
});

test('legacy-hash rule: a realm-less hold never holds a festival; seed 7 after 3 days hashes as the W6.1 pin', () => {
  const s = foundColony({ seed: 7, name: 'Pin Hold', d: 20 });
  while (s.tick < 3 * TICKS_PER_DAY) tick(s);
  assert.equal(s.colony.fest, undefined);
  assert.ok(!s.col.some((c) => c.thoughts.some((t) => String(t[0]).startsWith('festival'))));
  assert.equal(stateHash(s), '7429ab1f9bafb321', 'biome-spawn.test.mjs LEGACY pin (v0.12.3 re-baseline: deep mud is felt; v0.11.2: menu names in a kept letter, lent tools; v0.11.0: keep-N bills count every piece at hand; food at 0 to 4 C keeps five times as long)');
});
