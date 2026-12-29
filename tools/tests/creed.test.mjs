// Creeds (EMBERCROWN-WORLD.md 5 row 16; step W6.4a). Oracle: a colonist takes the people's or liege's creed at 70 %
// (seeded); conversion talks stay <= 1 per 20 colonist-days. Also: the rows are whole (acts known, shrines built from
// W6.3 altars, one creed per people and per civ kind), tenets reach the faithful only, the rite and the shrine, the
// record saves and reloads to the same hash, and a realm-less hold never gets a creed (the legacy-hash rule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT } from '../../js/data/index.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { idx, isEmbarkable } from '../../js/game/realm/query.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, SEASONS, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { saveBlob, loadBlob } from '../../js/game/save/colonysave.js';
import * as C from '../../js/game/people/creed.js';

installSim({ stage: '2' });
C.installCreeds();
const creeds = CONTENT.all('creed');

test('the creed rows: 6-8 creeds, known acts, W6.3 altars, one creed per people and per civ kind, tenet thoughts here', () => {
  assert.ok(creeds.length >= 6 && creeds.length <= 8, `${creeds.length} creeds`);
  const peoples = new Map(), civs = new Map();
  for (const c of creeds) {
    for (const t of c.tenets) {
      assert.ok(C.ACTS.includes(t.act), `${c.id}: act ${t.act} is in creed.js ACTS`);
      const d = CONTENT.get('thought', t.thought);
      assert.ok(d && d.tags.includes('creed'), `${c.id}: ${t.thought} is a creed thought`);
    }
    assert.ok(CONTENT.has('structure', c.shrine), `${c.id}: shrine ${c.shrine} is a structure`);
    for (const p of c.peoples || []) { assert.ok(!peoples.has(p), `${p} in two creeds`); peoples.set(p, c.id); }
    for (const k of c.civs || []) { assert.ok(!civs.has(k), `${k} in two creeds`); civs.set(k, c.id); }
  }
  for (const a of CONTENT.all('ancestry')) assert.ok(peoples.has(a.id), `people ${a.id} has a creed`);
});

test('oracle: the people\'s or liege\'s creed at 70 % (seeded), the same pick every time', () => {
  const ancs = CONTENT.all('ancestry').map((a) => a.id);
  for (const [seed, liege] of [[11, null], [12345, 'stones'], [987654321, 'road']]) {
    let home = 0, N = 4000;
    for (let id = 1; id <= N; id++) {
      const col = { id, anc: ancs[id % ancs.length] };
      const p = C.pickCreed(col, seed, liege), q = C.pickCreed(col, seed, liege);
      assert.deepEqual(p, q);
      const hs = C.homeCreeds(col, liege);
      assert.equal(p.home, hs.includes(p.id));
      if (p.home) home++;
    }
    const pct = (100 * home) / N;
    console.log(`  seed ${seed} liege ${liege}: home creed ${pct.toFixed(1)} %`);
    assert.ok(Math.abs(pct - C.HOME_PCT) <= 2.5, `home ${pct} % (70 +- 2.5)`);
  }
});

// a realm hold (world 11, with history) with a liege bound, and the realm record loaded as the game does
const realm = buildRealm({ seed: 11 });
function regionPick() {
  for (let ry = 3; ry < realm.n - 3; ry += 2) for (let rx = 3; rx < realm.n - 3; rx += 2) if (isEmbarkable(realm, idx(realm, rx, ry))) return [rx, ry];
  return null;
}
const [RX, RY] = regionPick();
const LIEGE = realm.tables.civs.find((c) => c.fell === null && C.civCreed(c.kind)) || realm.tables.civs[0];
function found() {
  const s = foundColony({ seed: 'x', name: 'Creed Hold', realm, rx: RX, ry: RY, start: null, d: 20 });
  s.realm.civ = LIEGE.id;
  s.rt.realm = realm;
  return s;
}
const run = (s, ticks) => { const end = s.tick + ticks; while (s.tick < end && s.colony.fallen !== true) tick(s); return s; };

test('a realm hold: every colonist keeps a creed within the hour; the liege\'s creed is fixed in the record', () => {
  const s = found();
  assert.equal(s.colony.creed, undefined);
  run(s, TICKS_PER_HOUR);
  const rec = C.creedRec(s);
  assert.ok(rec, 'the record exists');
  assert.equal(rec.liege, C.civCreed(LIEGE.kind) ? C.civCreed(LIEGE.kind).id : null);
  for (const c of s.col) {
    const id = C.creedIdOf(s, c.id), p = C.pickCreed(c, s.seed, rec.liege);
    assert.equal(id, p.id, `${c.name} keeps the seeded pick`);
  }
  const v = C.creedsView(s);
  assert.equal(v.rows.reduce((a, r) => a + r.faithful.length, 0), s.col.filter((c) => !c.hp.dead).length);
});

test('tenets reach the faithful only; the shrine; the rite on the creed\'s day', () => {
  const s = found();
  run(s, TICKS_PER_HOUR);
  const rec = C.creedRec(s);
  const a = s.col[0], ka = C.creedIdOf(s, a.id);
  const ca = CONTENT.get('creed', ka);
  // give one colonist another creed: an event act of a's creed reaches a, not b
  const b = s.col[1], other = creeds.find((c) => c.id !== ka);
  rec.of.find((e) => e[0] === b.id)[1] = other.id;
  const evAct = ca.tenets.find((t) => C.EVENT_ACTS.includes(t.act));
  const anyAct = ca.tenets[0];
  const th = (evAct || anyAct).thought;
  a.thoughts = a.thoughts.filter((t) => t[0] !== th); b.thoughts = b.thoughts.filter((t) => t[0] !== th);
  C.creedAct(s, (evAct || anyAct).act);
  assert.ok(a.thoughts.some((t) => t[0] === th), `${a.name} (${ka}) takes ${th}`);
  if (!other.tenets.some((t) => t.thought === th)) assert.ok(!b.thoughts.some((t) => t[0] === th), `${b.name} (${other.id}) does not`);
  // actor-only: another colonist of a's creed does not react
  const c3 = s.col[2]; rec.of.find((e) => e[0] === c3.id)[1] = ka;
  a.thoughts = a.thoughts.filter((t) => t[0] !== th); c3.thoughts = c3.thoughts.filter((t) => t[0] !== th);
  C.creedAct(s, (evAct || anyAct).act, a.id);
  assert.ok(a.thoughts.some((t) => t[0] === th) && !c3.thoughts.some((t) => t[0] === th), 'only the actor');
  // the Open Road: guests in the hold (a condition tenet, hourly)
  rec.of.find((e) => e[0] === b.id)[1] = 'road';
  s.colony.visitors = [{ id: 1, kind: 'bard', name: 'Test', day: 0, hall: 'inn', at: 0 }];
  run(s, TICKS_PER_HOUR);
  assert.ok(b.thoughts.some((t) => t[0] === 'creed_guests_welcome'), 'guests welcome');
  s.colony.visitors = [];
  // the shrine: a's creed altar, built
  s.bld.push({ ...s.bld.find((x) => x), id: s.bld.length, def: ca.shrine, st: 'done', bills: [], need: {}, got: {} });
  assert.ok(C.shrinesBuilt(s).has(ka));
  run(s, TICKS_PER_HOUR);
  assert.ok(a.thoughts.some((t) => t[0] === 'creed_shrine'), 'a shrine of my creed');
  // the rite: a's creed day at RITE_HOUR
  const day = SEASONS.indexOf(ca.day.season) * DAYS_PER_SEASON + ca.day.day - 1;
  s.tick = (day + 40) * TICKS_PER_DAY + (C.RITE_HOUR - 1) * TICKS_PER_HOUR;
  run(s, TICKS_PER_HOUR);
  assert.ok(a.thoughts.some((t) => t[0] === 'creed_rite'), 'kept the rite with a built shrine');
  assert.ok(!b.thoughts.some((t) => t[0] === 'creed_rite' || t[0] === 'creed_rite_unkept') || CONTENT.get('creed', 'road').day.season === ca.day.season, 'not the other creed\'s rite');
});

test('oracle: conversion talks <= 1 per 20 colonist-days (400 days of a mixed hold), and some happen', () => {
  const s = found();
  run(s, TICKS_PER_HOUR);
  const rec = C.creedRec(s);
  rec.of.forEach((e, k) => { e[1] = creeds[k % 3].id; });   // three creeds in one hold
  let colDays = 0, seen = 0, conv = 0;
  for (let d = 0; d < 400; d++) {
    s.tick = (d + 1) * TICKS_PER_DAY + C.TALK_HOUR * TICKS_PER_HOUR;
    colDays += s.col.filter((c) => !c.hp.dead).length;
    const t = C.talks(s, rec);
    if (t) { seen++; if (t.converted) conv++; }
    assert.ok(rec.talks * C.TALK_COST <= colDays, `day ${d}: ${rec.talks} talks over ${colDays} colonist-days`);
    if (d % 40 === 39) rec.of.forEach((e, k) => { e[1] = creeds[(k + d) % 3].id; });   // keep the hold mixed
  }
  console.log(`  ${seen} talks (${conv} conversions) over ${colDays} colonist-days: 1 per ${(colDays / Math.max(1, seen)).toFixed(1)}`);
  assert.equal(seen, rec.talks);
  assert.ok(seen > 0 && colDays / seen >= 20, `1 per ${colDays / seen} colonist-days`);
});

test('a realm hold: 6 days twice give the same hashes, talks within the cap, and a save reloads to the same hash', async () => {
  const days = 6, hs = [[], []], ss = [];
  for (const k of [0, 1]) {
    const s = found();
    ss.push(s);
    for (let d = 1; d <= days; d++) { run(s, TICKS_PER_DAY); hs[k].push(stateHash(s)); }
  }
  assert.deepEqual(hs[0], hs[1]);
  const s = ss[0], rec = C.creedRec(s);
  assert.ok(rec.of.length > 0);
  assert.ok(rec.talks * C.TALK_COST <= days * s.col.length, `${rec.talks} talks in ${days} days`);
  const s2 = await loadBlob(await saveBlob(s));
  s2.rt.realm = realm;
  assert.deepEqual(s2.colony.creed, rec);
  assert.equal(stateHash(s2), stateHash(s));
  run(s, TICKS_PER_DAY); run(s2, TICKS_PER_DAY);
  assert.equal(stateHash(s2), stateHash(s), 'save, reload and a day: the same hash');
  console.log(`  ${days} days: ${rec.of.length} colonists, ${new Set(rec.of.map((e) => e[1])).size} creeds, ${rec.talks} talks, ${rec.conv} conversions`);
});

test('legacy-hash rule: a realm-less hold never gets a creed; seed 7 after 3 days hashes as the W6.1 pin', () => {
  const s = foundColony({ seed: 7, name: 'Pin Hold', d: 20 });
  while (s.tick < 3 * TICKS_PER_DAY) tick(s);
  assert.equal(s.colony.creed, undefined);
  assert.ok(!s.col.some((c) => c.thoughts.some((t) => String(t[0]).startsWith('creed_'))));
  assert.equal(stateHash(s), '7429ab1f9bafb321', 'biome-spawn.test.mjs LEGACY pin (v0.12.3 re-baseline: deep mud is felt; v0.11.2: menu names in a kept letter, lent tools; v0.11.0: keep-N bills count every piece at hand; food at 0 to 4 C keeps five times as long)');
});
