// The W7 save fixtures (EMBERCROWN-CITY.md 10.4 and 12.2 step C1.1; owner J). Each tools/fixtures/v5-w7-*.ecsave is a
// real state v5 save of a 128 x 128 x 20 hold made by colony bot v4 with every system on, by v0.5.0 (the commit its
// .json sidecar names); the sidecar records what that build did next with no commands: the stateHash after 1 game hour
// (and every colonist's mood), 1 game day and 2 game days, loaded in a fresh process.
//   v5-w7-day120   a realm hold (world 4, the W6 soak's region, record on) at the end of game day 120
//   v5-w7-siege    a realm hold with a live major raid caused by a civ, its host (3 or more) in melee reach of a
//                  standing colonist for 30 ticks
//   v5-w7-noworld  a hold with no world: bot v4 seed 3 at the end of game day 120 (tools/capture-fixture.mjs --bot=v4)
// The realm fixtures embed their realm record (EC3 flags bit 1, as a dawn backup or an export does) and continue with it
// as s.rt.realm (tools/gate.mjs continueFixture, --fixture-continue). This tree must load each one, continue
// identically after a save and reload, and reproduce the sidecar exactly until a step re-baselines (12.1: C1.9, C2.10,
// C3.8, C5.6, C6.8, C8.8, C9.7), which records a `rebaselined` block and says so; the `continue` block is never rewritten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readAnyHeader, FLAG_PRISTINE, FLAG_REALM } from '../../js/game/save/codec.js';
import { loadBlob } from '../../js/game/save/colonysave.js';
import { embeddedRealmOf } from '../../js/game/save/realmstore.js';
import { readRecordHeader } from '../../js/game/realm/record.js';
import { installSim } from '../../js/game/core/setup.js';

const HOUR = 600, DAY = 14400;
const FIX = new URL('../fixtures/', import.meta.url);
const GATE = fileURLToPath(new URL('../gate.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const NAMES = ['v5-w7-day120', 'v5-w7-siege', 'v5-w7-noworld'];
const REALM = { 'v5-w7-day120': true, 'v5-w7-siege': true, 'v5-w7-noworld': false };
const has = (n) => existsSync(new URL(`${n}.ecsave`, FIX)) && existsSync(new URL(`${n}.json`, FIX));
const bytesOf = (n) => new Uint8Array(readFileSync(new URL(`${n}.ecsave`, FIX)));
const metaOf = (n) => JSON.parse(readFileSync(new URL(`${n}.json`, FIX), 'utf8'));

// the three continuations start at once, each in a fresh process (as a player's reload would)
const cont = (n) => new Promise((res, rej) => {
  const ch = spawn(process.execPath, [GATE, `--fixture-continue=${fileURLToPath(new URL(`${n}.ecsave`, FIX))}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { err += d; });
  ch.on('exit', (code) => { try { if (code !== 0) throw new Error(`exit ${code}`); res(JSON.parse(out.trim().split('\n').pop())); } catch (e) { rej(new Error(`${n}: continuation failed (${e.message}): ${err.slice(-1500)}`)); } });
});
const RUNS = Object.fromEntries(NAMES.filter(has).map((n) => { const p = cont(n); p.catch(() => {}); return [n, p]; }));

test('the three W7 fixtures and their sidecars are present (C1.1: day120, siege, noworld)', () => {
  for (const n of NAMES) assert.ok(has(n), `${n}.ecsave or ${n}.json missing`);
});

for (const name of NAMES) {
  if (!has(name)) continue;
  const bytes = bytesOf(name), meta = metaOf(name);
  const want = meta.rebaselined || meta.continue;

  test(`${name}: header and sidecar agree (made by ${meta.commit}, v0.5.0)`, async () => {
    const { header } = readAnyHeader(bytes);
    assert.equal(bytes.length, meta.bytes);
    assert.equal(header.stateVersion, meta.stateVersion);
    assert.equal(header.formatVersion, 3);
    assert.equal(header.tick, meta.tick);
    assert.equal(meta.stateVersion, 5, 'a W7 fixture is state version 5');
    assert.equal(meta.bot, 'v4');
    assert.equal(meta.dirty, false, 'made from a clean tree');
    assert.deepEqual([meta.fortress.w, meta.fortress.d], [128, 20], 'a 128 x 128 x 20 hold');
    assert.ok(header.flags & FLAG_PRISTINE, 'the pristine world is embedded');
    const c = meta.continue.checks;
    assert.ok(c.reloadAtHourSameDayHash && c.reloadAtHourSameDay2Hash && c.stateValidAtDay, 'the capturing build itself continued identically');
    assert.ok(meta.continue.day2 && want.day2, 'the sidecar records the 2-day hash');
    const rec = await embeddedRealmOf(bytes);
    if (REALM[name]) {
      assert.ok(header.flags & FLAG_REALM, 'the realm record is embedded (flags bit 1)');
      assert.equal(readRecordHeader(rec).wid >>> 0, meta.world.wid, 'the embedded record is the hold\'s world');
      assert.equal(meta.continue.realm, true, 'the capturing build continued with the record as s.rt.realm');
    } else {
      assert.equal(rec, null, 'no realm record');
    }
  });

  test(`${name}: loads, continues 2 days identically after a save and reload, and matches ${meta.rebaselined ? `the re-baseline (${meta.rebaselined.commit})` : meta.commit}`, async () => {
    const c = await RUNS[name];
    assert.deepEqual(c.checks.errs, [], 'state valid after a day');
    assert.ok(c.checks.reloadAtHourSameDayHash, 'a save and reload at +1 h continues to the same day hash');
    assert.ok(c.checks.reloadAtHourSameDay2Hash, 'a save and reload at +1 h continues to the same 2-day hash');
    assert.equal(c.realm, REALM[name], REALM[name] ? 'continued with its realm record' : 'a hold with no world');
    assert.equal(c.tick, meta.tick);
    assert.equal(c.hour.tick, meta.tick + HOUR);
    assert.equal(c.day.tick, meta.tick + DAY);
    assert.equal(c.day2.tick, meta.tick + 2 * DAY);
    if (!meta.rebaselined) assert.equal(c.hashAtLoad, meta.hashAtSave, 'the loaded state hashes as the build saved it');
    assert.deepEqual(c.hour.moods.map((m) => [m.id, m.name, m.mood, m.dead]), want.hour.moods.map((m) => [m.id, m.name, m.mood, m.dead]), 'moods after 1 h');
    assert.equal(c.hour.hash, want.hour.hash, 'stateHash after 1 h');
    assert.equal(c.day.hash, want.day.hash, 'stateHash after 1 day');
    assert.equal(c.day2.hash, want.day2.hash, 'stateHash after 2 days');
  });
}

test('v5-w7-day120: a living realm hold at the end of day 120', { skip: !has('v5-w7-day120') }, async () => {
  const meta = metaOf('v5-w7-day120');
  assert.equal(meta.at.day, 120);
  assert.ok(meta.alive > 0, `${meta.alive} alive`);
  installSim({ stage: '2' });
  const s = await loadBlob(bytesOf('v5-w7-day120'));
  assert.equal(s.realm.wid >>> 0, meta.world.wid);
  assert.deepEqual([s.realm.rx, s.realm.ry], [meta.world.rx, meta.world.ry]);
});

test('v5-w7-siege: a civ\'s host is on the map, in a live major raid, when it loads', { skip: !has('v5-w7-siege') }, async () => {
  const meta = metaOf('v5-w7-siege');
  assert.ok(Number.isInteger(meta.at.civ) && meta.at.host >= 3 && meta.at.meleeTicks >= 30, JSON.stringify(meta.at));
  installSim({ stage: '2' });
  const s = await loadBlob(bytesOf('v5-w7-siege'));
  assert.ok(s.realm, 'a realm hold');
  const r = s.raids.find((x) => x.id === meta.at.raid);
  assert.ok(r && r.stage === 'active' && r.inc === meta.at.inc, 'the raid is live');
  assert.equal(s.foes.filter((f) => f && f.raid === r.id && !(f.hp && f.hp.dead)).length, meta.at.host, 'the same host');
  assert.ok(s.foes.some((f) => f.id === meta.at.foe), 'the foe in melee is on the map');
});

test('v5-w7-noworld: bot v4 seed 3 at the end of day 120, a living hold with no world', { skip: !has('v5-w7-noworld') }, async () => {
  const meta = metaOf('v5-w7-noworld');
  assert.equal(meta.seed, 3);
  assert.equal(meta.at.day, 120);
  assert.ok(meta.alive > 0, `${meta.alive} alive`);
  installSim({ stage: '2' });
  const s = await loadBlob(bytesOf('v5-w7-noworld'));
  assert.ok(!s.realm, 'no world');
});
