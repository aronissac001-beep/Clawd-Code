// C1.4a planner and civ hosts (EMBERCROWN-CITY.md 1.3, 1.4 thieves/raid/siege/great-siege rows, 1.6; owner H).
// Oracle: each civ rule fires exactly when its condition holds (property test, 1,000 random states); an island gets no
// surface host; no entry without src, path and why; the seasonal ceiling holds; the planner hash is stable (the same
// scene in Chromium: plannerScene below, run by the step's browser check). Owner decision: no hordes, no omens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, realmField } from '../../js/game/core/setup.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { hash32 } from '../../js/game/core/rand.js';
import { liegeOf, causeWeight, HORDE_INCIDENTS } from '../../js/game/threat/causes.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import { threatPoints } from '../../js/game/threat/raidplan.js';
import { scheduleIncident, storytellerSystem } from '../../js/game/threat/storyteller.js';
import * as A from '../../js/game/threat/arrivals.js';
import * as K from '../../js/game/threat/know.js';
import * as L from '../../js/game/threat/ladder.js';
import { ARRIVAL, CEILING, CALENDAR, DIFFICULTY } from '../../js/data/arrivals.js';
import { ancSeason } from '../../js/data/ancestries.js';

const worlds = new Map();
const worldOf = (seed) => worlds.get(seed) || worlds.set(seed, buildRealm({ seed }, { history: true })).get(seed);
const embarkables = (R) => { const a = []; for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) a.push(i); return a; };
function hold(R, i, seed = 'C14a') {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: `${seed}:${R.seed}:${i}`, name: 'Test Hold' });
  s.realm = realmField(R, i % R.n, (i / R.n) | 0);
  s.rt.realm = R;
  s.colony.tier = 4;
  s.st.v = 2;
  return s;
}
/** Every living civ but the liege at war with the liege, and every civ knowing `rep` of the hold. */
function warWorld(s, R, rep = [250000, 40000, 90, 50, 0]) {
  const lg = liegeOf(s, R);
  s.realm.wars = s.realm.wars || [];
  for (const c of R.tables.civs) if (c.id !== lg && c.fell === null) s.realm.wars.push([c.id, lg, 0]);
  for (const c of R.tables.civs) K.seedReport(s, c.id, rep);
}
const atSeason = (s, k) => { s.tick = k * DAYS_PER_SEASON * TICKS_PER_DAY; };

// ---- 1. the rule, restated (1.4) and checked on 1,000 random states ---------------------------------------------
function oracle(o) {
  if (o.sentThisSeason || !(o.levy > 0) || !Number.isFinite(o.days)) return null;
  const hosts = CALENDAR[o.season].hosts, ok = (id, stage, reach) => hosts.includes(id) && o.stage >= stage && o.days <= reach;
  if (ok('great_siege', 3, 20) && o.land && o.hostile && o.met.great && o.met.raid && o.citySite) return 'great_siege';
  if (ok('siege', 3, 20) && o.land && o.hostile && o.met.siege && o.met.raid) return 'siege';
  if (ok('raid', 2, 20) && o.land && o.hostile && o.met.raid) return 'raid';
  if (ok('thieves', 1, 16) && o.kind === 'band' && (o.hostile || o.thiefOk) && o.met.thieves) return 'thieves';
  return null;
}
test('C1.4a rule: each civ rule fires exactly when its condition holds (1,000 random states)', () => {
  let x = 0x9e3779b9;
  const r = (n) => { x = hash32('arr', x) >>> 0; return x % n; };
  const kinds = ['band', 'clans', 'realm', 'league', 'drovers'];
  const fired = {};
  for (let k = 0; k < 1000; k++) {
    const rep = [r(260000), r(40000), r(120), r(100), 0];
    const thrPct = [50, 100, 150, 200][r(4)], raids = r(4), raidsBefore = [1, 2, 3][r(3)], full = r(600), levy = r(2) ? full : r(full + 1);
    const metR = L.rulesMet(rep, { thrPct, raids, raidsBefore, levy, full });
    const o = { stage: L.stageFor(rep, { thrPct, raids, raidsBefore, levy, full }), met: metR, kind: kinds[r(kinds.length)], hostile: !!r(2), thiefOk: !!r(2),
      days: r(8) ? r(30) : Infinity, land: !!r(4), citySite: !!r(2), season: r(4), levy, sentThisSeason: !r(6) };
    const got = A.hostFor(o), want = oracle(o);
    assert.equal(got, want, `state ${k}: ${JSON.stringify(o)}`);
    fired[got] = (fired[got] || 0) + 1;
  }
  for (const id of ['thieves', 'raid', 'siege', 'great_siege', null]) assert.ok(fired[id] > 0, `${id} fired in some states (${JSON.stringify(fired)})`);
});

// ---- 2. scenes: entries, ceiling, island, sightings -----------------------------------------------------------
function warHolds(n = 4) {
  const out = [];
  for (let w = 1; w <= 6 && out.length < n; w++) {
    const R = worldOf(w), all = embarkables(R);
    for (let k = 0; k < 6 && out.length < n; k++) {
      const s = hold(R, all[Math.floor(((k + 0.5) * all.length) / 6)]);
      warWorld(s, R);
      if (A.civSources(s, R).some((c) => Number.isFinite(c.days))) out.push({ s, R });
    }
  }
  return out;
}
test('C1.4a planner: every entry has src, path and why; the seasonal ceiling holds over 8 seasons', () => {
  const hs = warHolds(4);
  assert.ok(hs.length >= 2, 'holds with hostile civs in reach');
  let total = 0;
  for (const { s } of hs) {
    for (let k = 0; k < 8; k++) {
      atSeason(s, k);
      const es = A.arrivalsHour(s, scheduleIncident);
      assert.equal(A.arrivalsHour(s, scheduleIncident).length, 0, 'once a season');
      const cls = { siege: 0, small: 0 }, civs = new Set();
      for (const e of es) {
        total++;
        assert.ok(Array.isArray(e.src) && e.src.length === 4, 'src');
        assert.ok(Array.isArray(e.path) && e.path.length >= 1, 'path');
        assert.ok(typeof e.why === 'string' && e.why.length > 10, 'why');
        assert.ok(Array.isArray(e.rules) && e.rules[0] === e.host, 'rule ids');
        assert.ok(e.depart >= s.tick && e.arriveTick > e.depart && e.warnTick <= e.arriveTick && e.warnTick >= e.depart - TICKS_PER_HOUR, 'times');
        assert.ok(Number.isInteger(e.pts) && e.pts > 0, 'budget');
        assert.equal(e.path[e.path.length - 1], s.realm.ry * s.rt.realm.n + s.realm.rx, 'the path ends at the hold');
        assert.ok(!HORDE_INCIDENTS.includes(e.inc), 'no horde');
        cls[ARRIVAL.find((r) => r.id === e.host).cls]++;
        assert.ok(!civs.has(e.src[0]), 'one host per civ a season');
        civs.add(e.src[0]);
      }
      assert.ok(cls.siege <= CEILING.siege && cls.small <= CEILING.small, `ceiling: ${JSON.stringify(cls)}`);
    }
  }
  assert.ok(total > 0, 'some hosts planned');
});
test('C1.4a planner: no report, no host; an island gets no surface host', () => {
  const { s, R } = warHolds(1)[0];
  s.st.know = {};
  atSeason(s, 1);
  assert.equal(A.planSeason(s, scheduleIncident).length, 0, 'nothing known: nobody comes');
  // the same hold on an island: every other region is sea
  const elev = Float32Array.from(R.fields.elev, (v, i) => (i === s.realm.ry * R.n + s.realm.rx ? v : R.seaLevel - 1));
  const I = { ...R, fields: { ...R.fields, elev } };
  s.rt.realm = I;
  warWorld(s, I);
  atSeason(s, 2);
  assert.ok(A.civSources(s, I).every((c) => !Number.isFinite(c.days)), 'no civ in reach');
  assert.equal(A.planSeason(s, scheduleIncident).length, 0, 'an island: no host');
});
test('C1.4a sightings: a host is silent until seen, then sighted (no omen stage, no omen letter)', () => {
  const { s } = warHolds(1)[0];
  atSeason(s, 1);
  const es = A.planSeason(s, scheduleIncident);
  assert.ok(es.length > 0);
  const e = es[0];
  for (let t = s.tick + TICKS_PER_HOUR; t < e.warnTick; t += TICKS_PER_HOUR) {
    s.tick = t; storytellerSystem(s);
    assert.equal(A.roadsView(s).length, s.st.queue.filter((q) => q.stage !== 'queued').length);
    assert.equal(e.stage, 'queued', 'unseen');
  }
  s.tick = e.warnTick; storytellerSystem(s);
  assert.equal(e.stage, 'sighted', 'seen');
  const v = A.roadsView(s).find((x) => x.id === e.id);
  assert.ok(v && v.why === e.why && Number.isInteger(v.pos), 'on the roads, with its why and position');
  assert.ok(!(s.st.letters || []).some((l) => l.kind === 'omen'), 'no omen letter');
  assert.ok(!s.st.queue.some((q) => q.stage === 'omen'), 'no omen stage');
});
test('C1.4a no hordes: a v2 hold gets no scripted first horde, and the horde incidents have no cause', () => {
  const R = worldOf(1), s = hold(R, embarkables(R)[3]);
  for (let t = s.tick - (s.tick % TICKS_PER_HOUR) + TICKS_PER_HOUR; t < 4 * TICKS_PER_DAY; t += TICKS_PER_HOUR) { s.tick = t; storytellerSystem(s); }
  assert.ok(!s.st.queue.some((e) => HORDE_INCIDENTS.includes(e.inc)) && !s.raids.some((r) => HORDE_INCIDENTS.includes(r.inc)), 'no horde');
  for (const id of HORDE_INCIDENTS) if (incidentDef(id)) assert.equal(causeWeight(s, incidentDef(id)), 0, id);
});
test('C1.4a raidplan: no calendar floor at st.v 2', () => {
  const R = worldOf(1), s = hold(R, embarkables(R)[3]);
  const o = { wealth: 5000, able: 8, adjPct: 100 };
  const at = (v, day) => { s.st.v = v; return threatPoints(s, { ...o, day }); };
  assert.equal(at(2, 0), at(2, 300), 'v2: the days alone add nothing');
  assert.ok(at(1, 300) >= at(1, 0), 'v1 unchanged (floor kept)');
});
test('C1.4a data: difficulty rows, calendar, ancestry seasons', () => {
  assert.deepEqual(Object.keys(DIFFICULTY), ['hearthkeeper', 'warden', 'steadfast', 'hard']);
  assert.deepEqual(Object.values(DIFFICULTY).map((d) => d.hostPct), [35, 70, 100, 140]);
  assert.equal(CALENDAR.length, 4);
  assert.equal(CALENDAR[3].highPct, 300, 'Deepcold closes the passes x3');
  assert.equal(ancSeason('human', 'tradeSeason'), 'highsun');
  assert.equal(ancSeason('deepforge', 'tradeSeason'), 'thaw');
});
test('C1.4a legacy sources: a hold with no realm record plans from the hostile roles', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'C14a:legacy', name: 'Test Hold' });
  s.st.v = 2;
  const src = A.civSources(s);
  assert.ok(src.length >= 1 && src.every((c) => c.legacy), 'legacy roles');
  for (const c of src) K.seedReport(s, c.key, [250000, 40000, 90, 50, 0]);
  atSeason(s, 1);
  const es = A.planSeason(s, scheduleIncident);
  assert.ok(es.length >= 1 && es.every((e) => e.src && e.path.length === 1 && typeof e.path[0] === 'string' && e.why));
});

// ---- 3. the planner hash (Node; the browser check runs plannerScene in Chromium and compares) -----------------------
export function plannerScene() {
  const out = [];
  for (const { s } of warHolds(3)) {
    for (let k = 0; k < 4; k++) { atSeason(s, k); A.arrivalsHour(s, scheduleIncident); }
    out.push(s.st.queue.map((e) => [e.id, e.inc, e.host, e.src.join(','), e.path.join(','), e.depart, e.warnTick, e.arriveTick, e.pts, e.side, e.why].join('|')).join('\n'));
    out.push(JSON.stringify(s.st.civ));
  }
  return hash32(out.join('#')) >>> 0;
}
test('C1.4a planner hash: stable across runs', () => {
  const a = plannerScene(), b = plannerScene();
  assert.equal(a, b);
  console.log(`# planner hash ${a}`);
});

// ---- 4. Settings > Threats switches (v0.5.3; C2.10 finding 2: the switches did nothing) ------------------------------
test('v0.5.3 switches: arrivalSet writes s.st.sw; Thieves and raids off: no thieves or raid; Sieges off: no siege', async () => {
  const { applyCommand } = await import('../../js/game/core/commands.js');
  const { SWITCHES } = await import('../../js/ui/threatsheet.js').catch(() => ({ SWITCHES: null }));
  const hs = warHolds(4);
  const ids = (s) => A.seasonCandidates(s).map((c) => c.id);
  const seen = new Set(), offSeen = { raids: new Set(), sieges: new Set() };
  for (const { s } of hs) {
    if (SWITCHES) assert.deepEqual([...SWITCHES], ['sieges', 'raids', 'worldBeasts', 'deepBeasts', 'wildlife']);
    // the command: a switch and a cap, and back to the defaults (no record: the legacy hash)
    assert.equal(s.st.sw, undefined);
    assert.ok(applyCommand(s, { t: 'arrivalSet', key: 'raids', on: false }).ok);
    assert.deepEqual(s.st.sw, { off: ['raids'] });
    assert.ok(applyCommand(s, { t: 'arrivalSet', key: 'pop', n: 60 }).ok);
    assert.ok(!applyCommand(s, { t: 'arrivalSet', key: 'pop', on: true }).ok, 'a cap takes n');
    assert.equal(s.st.sw.pop, 60);
    assert.ok(applyCommand(s, { t: 'arrivalSet', key: 'raids', on: true }).ok);
    assert.deepEqual(s.st.sw, { pop: 60 });
    delete s.st.sw.pop; A.setArrival(s, 'raids', { on: true });
    assert.equal(s.st.sw, undefined, 'all defaults: no record');
    // 16 seasons: each season the candidates with a class off, then the real turn with all on (raids add up to sieges)
    for (let k = 0; k < 16; k++) {
      atSeason(s, k);
      A.setArrival(s, 'raids', { on: false });
      for (const id of ids(s)) offSeen.raids.add(id);
      A.setArrival(s, 'raids', { on: true }); A.setArrival(s, 'sieges', { on: false });
      for (const id of ids(s)) offSeen.sieges.add(id);
      A.setArrival(s, 'sieges', { on: true });
      for (const id of ids(s)) seen.add(id);
      A.arrivalsHour(s, scheduleIncident);   // the turn (noteHost counts the raids that open the siege rule)
    }
  }
  console.log(`# hosts: all on ${[...seen]}; raids off ${[...offSeen.raids]}; sieges off ${[...offSeen.sieges]}`);
  assert.ok(seen.has('raid') || seen.has('thieves'), 'raids come with the switch on');
  assert.ok(seen.has('siege') || seen.has('great_siege'), 'sieges come with the switch on');
  assert.ok(!offSeen.raids.has('raid') && !offSeen.raids.has('thieves'), 'Thieves and raids off: none');
  assert.ok(!offSeen.sieges.has('siege') && !offSeen.sieges.has('great_siege'), 'Sieges off: none');
  // the season turn too: a whole planSeason with both off queues no civ host
  const { s } = hs[0];
  A.setArrival(s, 'raids', { on: false }); A.setArrival(s, 'sieges', { on: false });
  atSeason(s, 9);
  assert.equal(A.planSeason(s, scheduleIncident).length, 0, 'both off: no civ host this season');
});
