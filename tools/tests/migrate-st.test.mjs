// Old saves under the arrivals rules (EMBERCROWN-CITY.md 1.6 "Old saves", 10.2-10.4; step C1.6; owner H).
// Sub-record migration st.v 1 -> 2 (js/game/threat/migrate-st.js) through core/state.js runSubMigrations, on the three
// W7 fixtures: off while ARRIVALS is off (legacy hashes), local state untouched, idempotent, queued entries finish (no
// omen), hordes and omens dropped (owner decision), no new host in the migration season, long_night -> Hard thresholds,
// the noworld fixture on legacy roles, moods, and the determinism check of 10.4 (Node; Chromium for one fixture).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../../js/game/threat/migrate-st.js';
import { difficultyRow, migrateSt, ST_V } from '../../js/game/threat/migrate-st.js';
import { installSim } from '../../js/game/core/setup.js';
import { loadBlob, saveBlob } from '../../js/game/save/colonysave.js';
import { embeddedRealmOf } from '../../js/game/save/realmstore.js';
import { decodeRecord } from '../../js/game/realm/record.js';
import { runSubMigrations, subMigrations, stateHash, valueHash, checkState } from '../../js/game/core/state.js';
import { LAYERS } from '../../js/game/core/grid.js';
import { tick } from '../../js/game/core/sim.js';
import { phaseOf } from '../../js/game/core/time.js';
import { MOOD_MAX } from '../../js/game/people/mood.js';
import { arrivalsHour } from '../../js/game/threat/arrivals.js';
import { scheduleIncident } from '../../js/game/threat/storyteller.js';
import { seasonIndex } from '../../js/game/threat/know.js';
import { HORDE_INCIDENTS } from '../../js/game/threat/causes.js';
import { LEGACY_SOURCES } from '../../js/data/arrivals.js';
import * as FLAGS from '../../js/game/core/flags.js';

const HOUR = 600, DAY = 14400, SEASON = 10 * DAY, MOOD_FIX = MOOD_MAX / 100;
const ON = { flags: { ARRIVALS: true, TAVERN: false, POLITY: false, ERAS2: false, CITYTYPE: false, RETIRE_ITEMS: false, KNOW2: false, MECH2: false, FLOW3: false } };   // v0.10.1: the 'mech2' row (mech2.test.mjs, ship101.test.mjs), v0.10.0: the 'know2' row (knowledge.test.mjs) and v0.9.7: the 'items.retire' row (items097.test.mjs) kept out too; T.6: the 'tav' row (migrate-tav.test.mjs), (C3.8) the 'polity' row and (C4.7) the ERAS2 and (C5.6) the CITYTYPE rows kept out of these
const NAMES = ['v5-w7-day120', 'v5-w7-siege', 'v5-w7-noworld'];
const FIX = new URL('../fixtures/', import.meta.url);
const CIV_HOSTS = new Set(['thieves', 'raid', 'siege', 'great_siege']);
const HORDE = new Set(HORDE_INCIDENTS);
installSim({ stage: '2' });

const bytesOf = (n) => new Uint8Array(readFileSync(new URL(`${n}.ecsave`, FIX)));
const recs = new Map();
async function load(name, bytes = bytesOf(name)) {
  if (!recs.has(name)) recs.set(name, await embeddedRealmOf(bytesOf(name)));
  const s = await loadBlob(bytes), rec = recs.get(name);
  if (rec && s.realm) s.rt.realm = await decodeRecord(rec);
  return s;
}
const layerHashes = (s) => LAYERS.map((l) => valueHash(s.L[l.name]));
const until = (s, t, each = null) => { while (s.tick < t && s.colony.fallen !== true) { tick(s); if (each && s.tick % HOUR === 0) each(s); } };

// ---- the continuation (10.4), one fresh process per fixture ------------------------------------------------------
async function continuation(name) {
  const watch = (seen) => (s) => {
    for (const e of s.st.queue) { if (e.stage === 'omen') seen.omen++; if (e.id > seen.maxId && e.host && CIV_HOSTS.has(e.host)) seen.hosts++; }
    for (const l of s.st.letters || []) if (l.kind === 'omen') seen.omenLetters++;
  };
  const run = async (reload) => {
    let s = await load(name);
    const plain = await load(name);
    const t0 = s.tick;
    const changed = runSubMigrations(s, ON);
    const seen = { omen: 0, omenLetters: 0, hosts: 0, maxId: s.next.raid - 1 };
    until(s, t0 + HOUR, watch(seen));
    until(plain, t0 + HOUR);
    const moodDiff = Math.max(0, ...s.col.map((c) => { const p = plain.col.find((x) => x.id === c.id); return p ? Math.abs((c.mood | 0) - (p.mood | 0)) / MOOD_FIX : 0; }));   // mood points (0-100)
    let again = [];
    if (reload) { s = await load(name, await saveBlob(s)); again = runSubMigrations(s, ON); }
    until(s, t0 + DAY, watch(seen));
    const errs = checkState(s);
    until(s, t0 + 2 * DAY, watch(seen));
    return { changed, again, moodDiff, seen, errs: errs.slice(0, 3), day2: stateHash(s), v: s.st.v };
  };
  const a = await run(false), b = await run(true);
  return { a, b };
}
if (process.env.MIGRATE_ST_WORKER) {
  const r = await continuation(process.env.MIGRATE_ST_WORKER);
  process.stdout.write(JSON.stringify(r) + '\n');
  process.exit(0);
}
const SELF = fileURLToPath(import.meta.url);
const cont = (n) => new Promise((res, rej) => {
  const ch = spawn(process.execPath, [SELF], { env: { ...process.env, MIGRATE_ST_WORKER: n }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { err += d; });
  ch.on('exit', (code) => { try { if (code !== 0) throw new Error(`exit ${code}`); res(JSON.parse(out.trim().split('\n').pop())); } catch (e) { rej(new Error(`${n}: ${e.message}: ${err.slice(-1500)}`)); } });
});
const has = (n) => existsSync(new URL(`${n}.ecsave`, FIX));
const RUNS = Object.fromEntries(NAMES.filter(has).map((n) => { const p = cont(n); p.catch(() => {}); return [n, p]; }));

// ---- in-process checks -------------------------------------------------------------------------------------------
test('the list: realm.tv, st.v and (v0.5.3) husks behind ARRIVALS (on since C1.9), then rules behind SCALE2 (on since C2.10)', () => {
  assert.deepEqual(subMigrations().filter((m) => m.flag === 'ARRIVALS' || m.flag === 'SCALE2').map((m) => [m.id, m.flag]), [['realm.tv', 'ARRIVALS'], ['st.v', 'ARRIVALS'], ['husks', 'ARRIVALS'], ['rules', 'SCALE2']]);
  assert.equal(FLAGS.ARRIVALS, true, 'ARRIVALS is on since C1.9');
});

for (const name of NAMES) {
  test(`${name}: off changes nothing; on migrates once, leaves the layers alone, and is idempotent`, async () => {
    const s = await load(name), h0 = stateHash(s), L0 = layerHashes(s);
    assert.deepEqual(runSubMigrations(s, { flags: { ARRIVALS: false, SCALE2: false, TAVERN: false, POLITY: false, ERAS2: false, CITYTYPE: false, RETIRE_ITEMS: false, KNOW2: false, MECH2: false, FLOW3: false } }), [], 'flags off: no row runs');
    assert.equal(stateHash(s), h0, 'flag off: the legacy hash holds');
    const got = runSubMigrations(s, ON);
    assert.deepEqual(got, s.realm ? ['realm.tv', 'st.v', 'rules'] : ['st.v', 'rules']);   // C2.10: rules 1 -> 2 at the next dawn (s.rulesAt)
    assert.equal(s.st.v, ST_V);
    if (s.realm) assert.equal(s.realm.tv, 2);
    assert.deepEqual(layerHashes(s), L0, 'every L layer byte-identical');
    assert.equal(s.st.planS, seasonIndex(s.tick), 'the planner waits for next season');
    assert.ok(s.st.cooldowns && 'majorDay' in s.st.cooldowns && typeof s.st.tension === 'number', 'old story fields stay, unused');
    for (const r of Object.values(s.st.civ || {})) assert.equal(r[2], seasonIndex(s.tick), 'lastSeason = now');
    const h1 = stateHash(s);
    assert.deepEqual(runSubMigrations(s, ON), [], 'idempotent');
    assert.equal(stateHash(s), h1);
    assert.deepEqual(checkState(s), []);
  });

  test(`${name}: no new host in the migration season (the planner is silent until the next season turn)`, async () => {
    const s = await load(name);
    runSubMigrations(s, ON);
    const t0 = s.tick, end = (seasonIndex(t0) + 1) * SEASON;
    let calls = 0;
    const spy = () => { calls++; return null; };
    for (let t = Math.ceil(t0 / HOUR) * HOUR; t < end; t += HOUR) { s.tick = t; assert.deepEqual(arrivalsHour(s, spy), []); }
    assert.equal(calls, 0, 'nothing scheduled in the migration season');
    s.tick = end;
    arrivalsHour(s, spy);
    assert.equal(s.st.planS, seasonIndex(end), 'the next season turn plans');
  });
}

test('long_night maps to Hard thresholds with the hold\'s current host size; steady and wandering to nothing', async () => {
  for (const [st, want] of [['long_night', 'hard'], ['steady', null], ['wandering', null]]) {
    const s = await load('v5-w7-noworld');
    s.colony.storyteller = st;
    assert.equal(s.colony.difficulty, 'warden');
    runSubMigrations(s, ON);
    const d = difficultyRow(s);
    if (want) { assert.deepEqual(s.st.diff, ['hard', 'warden']); assert.equal(d.thrPct, 50); assert.equal(d.raidsBefore, 1); assert.equal(d.hostPct, 70, 'host size of Warden kept'); }
    else { assert.equal(s.st.diff, undefined); assert.equal(d.thrPct, 150); assert.equal(d.hostPct, 70); }
  }
});

test('noworld: legacy roles are the sources (no realm record); realm fixtures use civ ids', async () => {
  const roles = new Set(LEGACY_SOURCES.map((r) => r.role));
  const n = await load('v5-w7-noworld');
  runSubMigrations(n, ON);
  assert.ok(Object.keys(n.st.civ || {}).length > 0, 'hostile roles seeded');
  for (const k of Object.keys(n.st.civ)) assert.ok(roles.has(k), `legacy role ${k}`);
  assert.ok(n.st.know && n.st.know.hearthwatch, 'the legacy liege knows the hold');
  const d = await load('v5-w7-day120');
  runSubMigrations(d, ON);
  for (const k of [...Object.keys(d.st.civ || {}), ...Object.keys(d.st.know || {})]) assert.match(k, /^\d+$/, `civ id ${k}`);
});

test('queued entries finish under the old rules, unforetold; queued hordes and omen letters are dropped', async () => {
  const s = await load('v5-w7-day120');
  const t0 = Math.ceil((s.tick + 1) / HOUR) * HOUR;
  const raid = scheduleIncident(s, 'reaver_raid', t0, t0 + 6 * HOUR);
  const horde = scheduleIncident(s, 'hollow_horde', t0, t0 + 5 * HOUR);
  const flood = scheduleIncident(s, 'flood', t0, t0 + 4 * HOUR);
  until(s, t0 + 1);   // the old storyteller foretells all three
  assert.equal(raid.stage, 'omen'); assert.equal(horde.stage, 'omen');
  assert.ok(s.raids.some((r) => r.id === raid.id && r.stage === 'warned'));
  s.st.letters = [...(s.st.letters || []), { id: 999999, kind: 'omen', inc: 'hollow_horde', title: '', text: '', choices: [], data: { entry: horde.id }, until: t0 + DAY, deflt: 0 }];
  runSubMigrations(s, ON);
  assert.ok(!s.st.queue.some((e) => HORDE.has(e.inc)), 'the horde is dropped');
  assert.ok(!s.raids.some((r) => HORDE.has(r.inc)), 'its raid record too');
  assert.ok(!(s.st.letters || []).some((l) => l.kind === 'omen'), 'no omen letter');
  const q = s.st.queue.find((e) => e.id === raid.id);
  assert.ok(q && q.stage === 'queued' && Array.isArray(q.src) && q.warnTick >= s.tick && q.warnTick <= q.arriveTick, 'the raid is unforetold, seen later');
  assert.ok(!s.raids.some((r) => r.id === raid.id), 'its warned record is dropped until it is seen');
  const f = s.st.queue.find((e) => e.id === flood.id);
  assert.ok(f && f.stage === 'queued' && f.warnTick === f.arriveTick, 'the flood keeps its day, without a warning');
  let omen = 0, sighted = false;
  until(s, t0 + 7 * HOUR, (x) => { for (const e of x.st.queue) { if (e.stage === 'omen') omen++; if (e.id === raid.id && e.stage !== 'queued') sighted = true; } for (const l of x.st.letters || []) if (l.kind === 'omen') omen++; });
  assert.equal(omen, 0, 'nothing is foretold after the migration');
  assert.ok(sighted, 'the raid was sighted before it came');
  assert.ok(!s.st.queue.some((e) => e.id === raid.id || e.id === flood.id), 'both queued entries finished');
  assert.ok(s.raids.some((r) => r.id === raid.id) || s.st.history.some((h) => h.inc === 'reaver_raid'), 'the raid came');
  assert.ok(!s.foes.some((x) => x.raid === horde.id));
});

test('a live horde leaves the map cleanly at the migration (one history line)', async () => {
  const s = await load('v5-w7-noworld');
  const t0 = Math.ceil((s.tick + 1) / HOUR) * HOUR;
  let at = t0 + HOUR;
  while (phaseOf(at) !== 'night') at += HOUR;   // a horde in daylight flees the sky at once (D > 1)
  const e = scheduleIncident(s, 'hollow_horde', t0, at);
  until(s, at + 1);
  const r = s.raids.find((x) => x.id === e.id);
  assert.ok(r && r.stage === 'active' && r.members.length > 0, 'the old rules spawned it');
  const others = s.raids.filter((x) => x.id !== e.id).map((x) => x.id), nh = s.st.history.length;
  runSubMigrations(s, ON);
  assert.ok(!s.raids.some((x) => HORDE.has(x.inc)) && !s.foes.some((f) => f.raid === e.id), 'gone from the map');
  assert.deepEqual(s.raids.map((x) => x.id), others, 'other raids (the great beast) untouched');
  assert.equal(s.st.history.at(-1).inc, 'hollow_horde'); assert.equal(s.st.history.at(-1).result, 'fled');
  assert.ok(s.st.history.length <= Math.max(40, nh + 1));
  assert.deepEqual(checkState(s), []);
  until(s, s.tick + 2 * HOUR);
  assert.deepEqual(checkState(s), []);
});

for (const name of NAMES) {
  test(`${name}: migrate, continue 2 days, save and reload at +1 h: identical; no omen, no new host; moods within 5`, async () => {
    const { a, b } = await RUNS[name];
    assert.deepEqual(a.errs, []);
    assert.equal(a.day2, b.day2, 'reload at +1 h gives the same 2-day hash');
    assert.deepEqual(b.again, [], 'a migrated save does not migrate again');
    assert.equal(a.v, ST_V);
    assert.equal(a.seen.omen + a.seen.omenLetters, 0, 'nothing foretold');
    assert.equal(a.seen.hosts, 0, 'no new civ host in the migration season');
    assert.ok(a.moodDiff <= 5, `mood moved ${a.moodDiff} in the first hour from the migration alone`);
  });
}

test('determinism in Chromium (stand-in for WebKit): noworld migrated + 1 h hashes as in Node', async (t) => {
  let browsers, server;
  try { browsers = await import('../lib/browsers.mjs'); server = await import('../lib/static-server.mjs'); } catch (_) { t.skip('playwright unavailable'); return; }
  const br = await browsers.launch('chromium');
  if (!br) { t.skip('chromium not installed'); return; }
  const s = await load('v5-w7-noworld');
  runSubMigrations(s, ON);
  until(s, s.tick + HOUR);
  const node = stateHash(s);
  const srv = await server.serve(0);
  try {
    const page = await br.newPage();
    await page.goto(srv.url + 'tools/fixtures/v5-w7-noworld.json');   // same origin for the module imports
    const web = await page.evaluate(async (base) => {
      const M = (p) => import(base + p);
      await M('js/game/threat/migrate-st.js');
      const [{ installSim: inst }, { loadBlob: lb }, ST, { tick: tk }] = await Promise.all([M('js/game/core/setup.js'), M('js/game/save/colonysave.js'), M('js/game/core/state.js'), M('js/game/core/sim.js')]);
      inst({ stage: '2' });
      const bytes = new Uint8Array(await (await fetch(base + 'tools/fixtures/v5-w7-noworld.ecsave')).arrayBuffer());
      const x = await lb(bytes);
      ST.runSubMigrations(x, { flags: { ARRIVALS: true, TAVERN: false, POLITY: false, ERAS2: false, CITYTYPE: false, RETIRE_ITEMS: false, KNOW2: false, MECH2: false, FLOW3: false } });
      const end = x.tick + 600;
      while (x.tick < end) tk(x);
      return ST.stateHash(x);
    }, srv.url);
    assert.equal(web, node);
  } finally { await br.close(); await srv.close(); }
});

test('migrateSt is a no-op on a migrated or empty state', () => {
  assert.equal(migrateSt(null), false);
  assert.equal(migrateSt({ st: { v: 2 } }), false);
});
