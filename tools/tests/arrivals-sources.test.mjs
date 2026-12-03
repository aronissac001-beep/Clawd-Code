// C1.4b peaceful, beast and wild sources (EMBERCROWN-CITY.md 1.4 migrant, refugee, caravan, envoy, world-beast,
// deep-beast, cavern, hollow, wildlife, relief and pilgrim rows; owner H).
// Oracle: waves 1-2 have fixed sizes and later waves follow the size formula on reported values only; caravans come in
// their people's tradeSeason; a beast never comes inside its period; a hostile pack only above wild anger.
// Owner decision: no Hollow host and no omen from any source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON, SEASONS } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { hash32 } from '../../js/game/core/rand.js';
import { liegeOf, HORDE_INCIDENTS } from '../../js/game/threat/causes.js';
import { caravanSources } from '../../js/game/colony/caravans.js';
import { scheduleIncident, storytellerSystem } from '../../js/game/threat/storyteller.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import * as A from '../../js/game/threat/arrivals.js';
import * as K from '../../js/game/threat/know.js';
import * as B from '../../js/game/threat/beasts/index.js';
import { ancSeason } from '../../js/data/ancestries.js';
import { DATA as RENOWN } from '../../js/data/renown.js';
import { ensureRenown } from '../../js/game/colony/renown.js';

const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (R) => { const a = []; for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) a.push(i); return a; };
function hold(R, i, seed = 'C14b', d = 1) {
  installSim({ stage: '2', reset: true, checks: true });
  if (d > 1) B.installBeasts();
  const s = foundColony({ seed: `${seed}:${R ? R.seed : 0}:${i}`, name: 'Test Hold', ...(d > 1 ? { d } : {}) });
  if (R) { s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; }
  s.colony.tier = 4;
  s.st.v = 2;
  return s;
}
const atSeason = (s, k) => { s.tick = k * DAYS_PER_SEASON * TICKS_PER_DAY; };
const rnd = (() => { let x = 0x51ed27; return (n) => { x = hash32('src', x) >>> 0; return x % n; }; })();
/** A hold whose liege has a site in migrant reach and which has caravan sources. */
function friendlyHold() {
  for (let w = 1; w <= 8; w++) {
    const R = worldOf(w), all = embarkables(R);
    for (let k = 0; k < 8; k++) {
      const s = hold(R, all[Math.floor(((k + 0.5) * all.length) / 8)]);
      if (liegeOf(s, R) !== null && caravanSources(s, R).length) return { s, R };
    }
  }
  throw new Error('no friendly hold in 8 worlds');
}
const entries = (s) => s.st.queue.filter((e) => e.src);

// ---- migrants ------------------------------------------------------------------------------------------------------
function waveOracle(o) {
  const room = o.cap - o.heads;
  if (room <= 0) return 0;
  let n;
  if (o.wave <= 2 && o.season < 2) n = 3 + (o.fixedRoll % 3);
  else {
    if (!o.rep || ![0, 1].includes(o.season % 4)) return 0;
    const t = (v) => Math.floor((v * o.thrPct) / 100);
    if (!(o.rep[0] >= t(2000 * o.wave) || o.rep[3] >= t(20))) return 0;
    const cap = o.adults >= 90 ? 20 : o.adults >= 40 ? 16 : 12;
    n = Math.min(cap, 2 + Math.floor(o.rep[0] / 6000) + Math.floor(o.rep[3] / 20));
  }
  if (o.crisis) n = Math.max(1, Math.floor(n / 2));
  return Math.min(n, room);
}
test('C1.4b waves: the size rule restated on 1,000 random states', () => {
  let fixed = 0, later = 0;
  for (let k = 0; k < 1000; k++) {
    const o = { wave: 1 + rnd(8), season: rnd(12), rep: rnd(5) ? [rnd(120000), 0, rnd(200), rnd(100), 0] : null, heads: rnd(60), cap: 20 + rnd(181),
      adults: rnd(150), crisis: !rnd(4), fixedRoll: rnd(1e6), thrPct: [50, 100, 150, 200][rnd(4)] };
    const got = A.waveSize(o), want = waveOracle(o);
    assert.equal(got, want, JSON.stringify(o));
    if (got && o.wave <= 2 && o.season < 2) fixed++; else if (got) later++;
  }
  assert.ok(fixed > 20 && later > 20, `both kinds seen (${fixed}, ${later})`);
});
test('C1.4b waves: waves 1-2 are fixed (3-5); later waves follow the REPORT, never the live hold', () => {
  const { s, R } = friendlyHold();
  const L = String(liegeOf(s, R));
  for (const k of [0, 1]) {
    atSeason(s, k);
    const e = A.planSources(s, scheduleIncident).find((x) => x.inc === 'migrants');
    assert.ok(e, `wave ${k + 1} planned`);
    const full = 3 + (hash32('arr4b', s.seed >>> 0, k, 'wave') >>> 0) % 3;
    assert.equal(e.n, A.inCrisis(s) ? Math.max(1, Math.floor(full / 2)) : full, `wave ${k + 1} fixed size`);
    assert.ok(e.src && e.path && e.why && e.n >= 1, 'src, path, why');
  }
  // season 4 (Thaw, year 2): no report -> no wave
  delete s.st.know;
  atSeason(s, 4);
  assert.ok(!A.planSources(s, scheduleIncident).some((x) => x.inc === 'migrants'), 'no report, no wave');
  // a report: the wave follows it; the live hold is unchanged
  const live = K.measure(s);
  for (const [w, f] of [[9000, 0], [40000, 45], [100000, 0]]) {
    s.st.know = { [L]: [w, 0, 5, f, 0] };
    const season = 4 + 4 * (s.st.waves | 0);   // each try in a Thaw
    atSeason(s, season);
    const wave = (s.st.waves | 0) + 1, e = A.planSources(s, scheduleIncident).find((x) => x.inc === 'migrants');
    const want = waveOracle({ wave, season, rep: [w, 0, 5, f, 0], heads: live[2], cap: A.popCapOf(s), adults: K.adultsOf(s),
      crisis: A.inCrisis(s), fixedRoll: 0, thrPct: 100 });
    assert.equal(e ? e.n : 0, want, `report wealth ${w} fame ${f}`);
  }
  assert.deepEqual(K.measure(s).slice(0, 4), live.slice(0, 4), 'the live hold did not move');
});

// ---- caravans and envoys -------------------------------------------------------------------------------------------
test('C1.4b caravans: each comes in its people\'s tradeSeason, one a year; the liege\'s factor every Ashfall', () => {
  const { s, R } = friendlyHold();
  const srcs = caravanSources(s, R);
  const seen = new Map();
  for (let k = 0; k < 8; k++) {
    atSeason(s, k);
    for (const p of A.planSources(s, scheduleIncident).filter((x) => x.k === 'caravan' || x.k === 'envoy')) {
      assert.ok(p.id < 0 && p.src && p.path && p.why && p.arrive > p.depart && p.seen <= p.arrive, 'party fields');
      if (p.k === 'envoy') { assert.equal(k % 4, 2, 'the factor comes in Ashfall'); assert.equal(p.civ, liegeOf(s, R)); continue; }
      const want = SEASONS.indexOf(ancSeason(p.people, 'tradeSeason'));
      assert.equal(k % 4, want, `civ ${p.civ} (${p.people}) in its trade season`);
      seen.set(p.civ, (seen.get(p.civ) || 0) + 1);
    }
  }
  assert.ok(seen.size >= 1 && srcs.every((c) => (seen.get(c.civ) | 0) === 2), `one a year from each source (${[...seen]})`);
  // the consumer API: a due party is taken once
  s.tick += 400 * TICKS_PER_DAY;
  const due = A.dueParties(s, 'caravan');
  if (due.length) { assert.ok(A.takeParty(s, due[0].id)); assert.equal(A.takeParty(s, due[0].id), null); }
});
test('C1.4b caravans: the per-year rule restated', () => {
  for (const p of ['sylvari', 'deepforge', 'tarnfolk', 'kilnfolk', 'human', null]) {
    const first = SEASONS.indexOf(ancSeason(p, 'tradeSeason'));
    for (let per = 1; per <= 3; per++) for (let sent = 0; sent <= 3; sent++) for (let season = 0; season < 4; season++)
      assert.equal(A.caravanDue(p, season, sent, per), sent < per && season === (first + sent) % 4);
  }
});

// ---- beasts --------------------------------------------------------------------------------------------------------
test('C1.4b beasts: the rules restated; never inside the period', () => {
  for (let k = 0; k < 1000; k++) {
    const o = { since: rnd(12), period: 2 + rnd(9), heads: rnd(80), wealth: rnd(120000), fame: rnd(100), thrPct: [50, 100, 150, 200][rnd(4)], caverns: rnd(3), noise: rnd(256), roll: rnd(1e9) };
    const t = (v) => Math.floor((v * o.thrPct) / 100);
    const w = o.since >= o.period && ((o.heads >= t(30) && o.wealth >= t(50000)) || o.fame >= t(60));
    const d = o.since >= o.period && o.caverns > 0 && o.wealth >= t(30000) && o.roll % 1000 < Math.floor((o.noise * 1000) / 128);
    assert.equal(A.worldBeastRule(o), w); assert.equal(A.deepBeastRule(o), d);
    if (o.since < o.period) assert.ok(!A.worldBeastRule(o) && !A.deepBeastRule(o));
  }
});
test('C1.4b beasts: a famous hold draws a world beast at most once a period, with no omen', () => {
  let tried = 0;
  for (let w = 1; w <= 10 && tried < 1; w++) {
    const R = worldOf(w), all = embarkables(R);
    for (const i of all) {
      const rx = i % R.n, ry = (i / R.n) | 0;
      if (!(R.tables.beasts || []).some((b) => b.alive && Math.max(Math.abs(b.x - rx), Math.abs(b.y - ry)) <= 6)) continue;
      const s = hold(R, i, 'C14b', 20);
      ensureRenown(s); s.colony.renown.pts = RENOWN.renown.map(() => 1e6);
      s.colony.deeds = Array.from({ length: 15 }, (_, k) => ({ id: 'd' + k }));
      if (K.fameOf(s) < 60) continue;
      tried++;
      const per = A.beastPeriods(s).world, at = [];
      for (let k = 0; k < 24; k++) {
        atSeason(s, k);
        const es = A.planSources(s, scheduleIncident);
        for (const e of es) if (e.inc === 'great_beast') {
          at.push(k);
          assert.equal(e.host, 'world_beast');
          assert.ok(e.src && e.path && e.why && e.warnTick <= e.arriveTick && e.warnTick >= e.depart, 'seen on the road');
          assert.ok(B.visitorBeast(s, e.gb) || B.beastByKey(s, e.gb), 'the beast is known');
          if (at.length === 1) {   // the first one walks in: silent until seen, then on the map, with no omen letter
            const letters0 = JSON.stringify(s.st.letters || []).match(/omen/g);
            for (s.tick = e.depart - (e.depart % 300); s.tick <= e.arriveTick; s.tick += 300) storytellerSystem(s);
            assert.ok(B.gbOf(s).on, 'the beast came into the hold');
            assert.equal(JSON.stringify(s.st.letters || []).match(/omen/g), letters0, 'no omen letter');
            B.gbOf(s).on = null; s.raids = []; s.foes.length = 0;
          }
        }
        s.st.queue = []; s.st.letters = (s.st.letters || []);
      }
      assert.ok(at.length >= 2, `beasts came (${at})`);
      for (let k = 1; k < at.length; k++) assert.ok(at[k] - at[k - 1] >= per, `period ${per} kept (${at})`);
      break;
    }
  }
  assert.equal(tried, 1, 'a hold near a realm beast was found');
});

// ---- the cavern and the wild ---------------------------------------------------------------------------------------
test('C1.4b wild: a hostile pack only above wild anger (or carrion); herds in Thaw and Highsun', () => {
  for (let k = 0; k < 1000; k++) {
    const o = { packOn: !!rnd(5), anger: rnd(256), wild: rnd(256), carrion: !rnd(6), season: rnd(8) };
    const want = o.packOn && (o.anger > o.wild || o.carrion) ? 'wolf_pair' : [0, 1].includes(o.season % 4) ? 'herd_passing' : null;
    assert.equal(A.wildFor(o), want);
  }
  const s = hold(null, 0);
  const wild = A.regionWild(s);
  for (const [felled, pack] of [[wild + 20, true], [Math.max(0, wild - 20), false], [wild, false]]) {
    atSeason(s, 6);
    s.st.loc = [5, 0, 0, felled, 0];
    s.st.queue = [];
    const es = A.planSources(s, scheduleIncident);
    assert.equal(es.some((e) => e.inc === 'wolf_pair'), pack, `anger ${felled} vs wild ${wild}`);
  }
  s.st.sw = { off: ['wildlife'] }; atSeason(s, 10); s.st.loc = [9, 0, 0, 255, 50]; s.st.queue = [];
  assert.ok(!A.planSources(s, scheduleIncident).some((e) => e.inc === 'wolf_pair'), 'switched off');
});
test('C1.4b cavern: noise floors restated', () => {
  for (let k = 0; k < 500; k++) {
    const o = { noise: rnd(256), packOk: !!rnd(2), lampOk: !!rnd(2), tradeOk: !!rnd(2), sinceTrade: rnd(8) };
    const want = o.noise >= 96 && o.lampOk ? 'lamplost_thieves' : o.noise >= 32 && o.packOk ? 'cavern_pack' : o.tradeOk && o.noise < 96 && o.sinceTrade >= 4 ? 'lamplost_trade' : null;
    assert.equal(A.cavernFor(o), want);
  }
});

// ---- no Hollow, no omen; dormant rows; peaceful parties are not hosts ------------------------------------------------
test('C1.4b owner decision: no Hollow host, no omen; relief and pilgrims dormant; views split', () => {
  assert.equal(A.SOURCE.hollow.retired, true);
  assert.ok(A.SOURCE.relief.dormant && A.SOURCE.pilgrims.dormant);
  const { s } = friendlyHold();
  for (let k = 0; k < 8; k++) {
    atSeason(s, k);
    s.st.loc = [k - 1, 300, 5, 0, 0];
    for (const e of A.planSources(s, scheduleIncident)) {
      if (e.k) continue;
      assert.ok(!HORDE_INCIDENTS.includes(e.inc), `no horde (${e.inc})`);
      assert.ok(e.src && e.path && e.why, `${e.inc}: src, path and why`);
    }
  }
  for (const e of entries(s)) assert.notEqual(e.stage, 'omen');
  for (let t = 0; t < 40; t++) { s.tick += TICKS_PER_DAY / 4; for (const e of s.st.queue) if (e.src && s.tick >= e.warnTick && e.stage === 'queued') e.stage = 'sighted'; }
  for (const v of A.roadsView(s)) assert.ok(incidentDef(v.inc) && v.why, 'roadsView: seen incident parties');
  for (const v of A.partiesView(s)) assert.ok(v.inc === null && (v.k === 'caravan' || v.k === 'envoy') && v.id < 0, 'partiesView: caravans and envoys');
});
test('C1.4b determinism: the same hold plans the same sources', () => {
  const run = () => {
    const { s } = friendlyHold();
    const out = [];
    for (let k = 0; k < 8; k++) { atSeason(s, k); out.push(...A.planSources(s, scheduleIncident).map((e) => [e.inc || e.k, e.arriveTick || e.arrive, e.n | 0])); }
    return hash32(JSON.stringify(out));
  };
  assert.equal(run(), run());
});
