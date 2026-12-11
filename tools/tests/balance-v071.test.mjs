// v0.7.1 BALANCE track: the founding provisions of an untended hold and the older peoples in world history.
//   1. provisions: starterAid sets down the Founding stores (NEEDS.forage.prov 'provisions'), preserved food the vermin
//      incident never touches, eaten once no meal or raw food is in reach (people/needjobs.js foodFor), rotting at
//      roofRotPct of the rate under a roof; the eat order keeps meals and raw food first;
//   2. history: gv 1, 2 and 3 worlds regenerate CRC-identical to v0.7.0 (the CRCs below were taken from HEAD 1589cc0),
//      while a gv 4 world (REALM_GEN.latest) can found Murrow, Tarnfolk and Wendrel civs (civkinds.js ROSTER4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { def } from '../../js/game/core/content.js';
import { idx, ROOF } from '../../js/game/core/grid.js';
import { starterAid, storeDays } from '../../js/game/people/forage.js';
import { foodFor } from '../../js/game/people/needjobs.js';
import { rotSystem, ROT, underRoof } from '../../js/game/work/rot.js';
import { SIM_RULES } from '../../js/game/threat/events2.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { recordParts } from '../../js/game/realm/record.js';
import { checkHistory } from '../../js/game/realm/history.js';
import { REALM_GEN } from '../../js/data/realm/params.js';
import { ROSTER3, NEWER_PEOPLES, HISTORY_PEOPLES } from '../../js/data/realm/civkinds.js';
import { PEOPLE_ETHIC } from '../../js/data/realm/ethics.js';

const hold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'Prov Hold' }); };
const prov = (s) => s.items.filter((it) => it && it.k === 'provisions');
const units = (s, k) => s.items.reduce((a, it) => a + (it && it.k === k ? it.n : 0), 0);

test('provisions: the Founding stores are preserved, vermin-proof, worth nothing to traders and keep long', () => {
  const d = def('item', 'provisions');
  assert.ok(d, 'the item exists');
  assert.equal(d.cat, 'preserved');
  assert.equal(d.value, 0, 'never traded or counted as wealth');
  assert.ok(d.shelfD >= 90 && d.food.nutr >= 30 && d.roofRotPct < 100);
});

test('provisions: starterAid sets down 40 days of Founding stores in a few sacks', () => {
  const s = hold('PROV-1');
  starterAid(s);
  const sacks = prov(s), n = units(s, 'provisions');
  assert.ok(sacks.length >= 2 && sacks.length <= 6, `${sacks.length} sacks`);
  const living = s.col.filter((c) => !c.hp.dead).length;
  assert.ok(n * def('item', 'provisions').food.nutr >= 40 * 33 * living, `${n} units feed the band 40 days`);
  assert.ok(storeDays(s) >= 40);
});

test('provisions: the vermin incident spoils raw food but never the sealed sacks', () => {
  const s = hold('PROV-2');
  starterAid(s);
  const p0 = units(s, 'provisions'), r0 = units(s, 'hearthroot');
  assert.ok(r0 > 0);
  SIM_RULES.vermin.fire(s);
  assert.equal(units(s, 'provisions'), p0);
  assert.ok(units(s, 'hearthroot') < r0, 'raw food lost a fifth');
});

test('provisions: eaten once no meal or raw food is in reach; meals and raw food come first', () => {
  const s = hold('PROV-3');
  starterAid(s);
  const c = s.col.find((x) => !x.hp.dead);
  const first = foodFor(s, c);
  assert.ok(first && first.k !== 'provisions', `meals or raw food first (${first && first.k})`);
  for (const it of s.items) if (it && (it.k === 'meal' || it.k === 'hearthroot' || it.k === 'berries')) it.f = 1;
  // forbidden stacks are skipped by the eat search
  const it = foodFor(s, c);
  assert.ok(it && it.k === 'provisions', `then the Founding stores (${it && it.k})`);
});

test('provisions: under a roof they rot at roofRotPct of the rate; other kinds as before', () => {
  const s = hold('PROV-4');
  starterAid(s);
  const [a, b] = prov(s);
  const ia = idx(a.x, a.y, a.z | 0);
  assert.equal(underRoof(s, ia), false, 'set down under the sky');
  s.L.roof[idx(b.x, b.y, b.z | 0)] = ROOF.BUILT;
  a.age = b.age = 0;
  for (let k = 0; k < 20; k++) { s.tick = (Math.floor(s.tick / ROT.every) + 1) * ROT.every; rotSystem(s); }
  if (a.age > 0) assert.ok(b.age <= Math.ceil(a.age / 2) + ROT.every, `roofed ${b.age} vs open ${a.age}`);
  else assert.equal(b.age, 0);
});

const hex = (a) => a.map((x) => (x >>> 0).toString(16)).join(',');
const world = (seed, gv, more = {}) => buildRealm({ seed, ...more }, { history: true, gv });

test('history: gv 1, 2 and 3 worlds regenerate as in v0.7.0', () => {
  assert.equal(hex(recordParts(world(11, 1, { size: 'small' })).crc), 'fb2ddb1e,1c6d676e,291063e1');
  assert.equal(hex(recordParts(world(11, 2, { size: 'small' })).crc), '96f5d8e0,5dfcf831,de89ffc6');
  assert.equal(hex(recordParts(world(11, 3, { size: 'small' })).crc), '858c90af,f8df639e,76b32a57');
  assert.ok(!ROSTER3.some((r) => ['murrow', 'tarnfolk', 'wendrel'].includes(r[0])), 'ROSTER3 is unchanged');
});

test('history: a gv 4 world founds civs of the older peoples', () => {
  assert.equal(REALM_GEN.latest, 4);
  for (const p of ['murrow', 'tarnfolk', 'wendrel']) {
    assert.ok(HISTORY_PEOPLES[p] && PEOPLE_ETHIC[p] && NEWER_PEOPLES.includes(p), p);
    assert.deepEqual(PEOPLE_ETHIC[p], def('ancestry', p).ethic, `${p}: the ancestry row's ethic`);
  }
  const got = new Set();
  for (const seed of [1, 3]) {
    const R = world(seed, 4, { size: 'standard' });
    assert.deepEqual(checkHistory(R), [], `world ${seed}`);
    for (const c of R.tables.civs) got.add(c.people);
  }
  assert.ok(got.has('murrow') && got.has('tarnfolk') && got.has('wendrel'), [...got].join(' '));
});

test('joiners: the by-name peoples with a civ in reach join through migrants; no world record, no change', async () => {
  const { nearNamedPeoples, KIN_JOIN_PCT } = await import('../../js/game/threat/events2.js');
  const { reachOf } = await import('../../js/game/realm/finder.js');
  const { isEmbarkable, idx: ridx } = await import('../../js/game/realm/query.js');
  assert.deepEqual(nearNamedPeoples({ rt: {}, realm: null }), { near: [], far: [], pct: 0 });
  assert.ok(KIN_JOIN_PCT.far > 0 && KIN_JOIN_PCT.far < KIN_JOIN_PCT.near && KIN_JOIN_PCT.near < 50);
  const R = world(7, 3, { size: 'standard', peoples: 'many' });
  let hit = null;
  for (let i = 0; i < R.n * R.n && !hit; i++) {
    const rx = i % R.n, ry = (i - rx) / R.n;
    if (!isEmbarkable(R, ridx(R, rx, ry))) continue;
    if (reachOf(R, rx, ry).civs.some((r) => ['quillet', 'ostrel', 'rillkin', 'lithen', 'corvane'].includes(r.civ.people) && r.civ.fell === null)) hit = { rx, ry };
  }
  assert.ok(hit, 'a region in reach of a new people');
  const got = nearNamedPeoples({ rt: { realm: R }, realm: hit });
  assert.equal(got.pct, KIN_JOIN_PCT.near);
  assert.ok(got.near.length >= 1 && got.near.every((p) => got.far.includes(p) && ['quillet', 'ostrel', 'rillkin', 'lithen', 'corvane'].includes(p)), got.near.join(' '));
  // a gv 1 world has no such civs: no newcomer changes
  assert.equal(nearNamedPeoples({ rt: { realm: world(11, 1, { size: 'small' }) }, realm: { rx: 5, ry: 5 } }).pct, 0);
});
