// v0.8 ZON: allowed areas (js/game/world/areas.js; hooks in work/think.js, animals/wild.js) and the full stockpile filter
// (work/stockpiles.js filterAccepts / cleanFilter: freshness). AREAS2 is forced on per test with setAreas2 (off in
// flags.js until the ship step). The scene: a 40 x 40 map with levels, level 1 grass, haulers on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, tx, N } from '../../js/game/core/grid.js';
import * as I from '../../js/game/work/items.js';
import * as A from '../../js/game/world/areas.js';
import { colTile } from '../../js/game/work/reserve.js';
import { think } from '../../js/game/work/think.js';
import { makeJob, T } from '../../js/game/work/jobs.js';
import { filterAccepts, cleanFilter, freshOk } from '../../js/game/work/stockpiles.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { def } from '../../js/game/core/content.js';

const WI = (w) => WORK_IDS.indexOf(w);
const Z = 1;
const on = (fn) => { A.setAreas2(true); try { return fn(); } finally { A.setAreas2(null); } };
const v = (x, y) => idx(x, y, Z);
const R = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, z: Z });

function scene(seed, { haulers = 1, w = 40, at = [6, 20] } = {}) {
  installSim({ stage: '1a', reset: true, checks: false });
  const s = createColony(seed, { w, d: 2, zS: 1, terrain: TER.ROCK });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) s.L.terrain[v(x, y)] = TER.GRASS;
  s.L.mat.fill(3);
  s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s);
  for (let k = 0; k < haulers; k++) {
    const id = s.next.col++;
    const c = newColonist(id, { name: `H${id}`, x: ctrW(at[0] + (k % 20)), y: ctrW(at[1] + ((k / 20) | 0)), z: Z });
    c.prio.fill(0); c.prio[WI('haul')] = 1;
    s.col.push(c);
  }
  return s;
}
/** A stockpile on the west, stone on the west (inside "West") and on the east (outside it). */
function haulScene(seed) {
  const s = scene(seed);
  assert.equal(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: R(2, 2, 8, 8), preset: 'all' }).ok, true);
  I.spawn(s, 'wood', 'pine', 0, 5, 14, 20, { z: Z });   // west half
  I.spawn(s, 'wood', 'pine', 0, 5, 32, 20, { z: Z });   // east half
  return s;
}
const stackAt = (s, x, y) => s.items.find((it) => it && it.x === x && it.y === y && it.n > 0);

test('ZON off: area2 refuses, no record is made, hooks answer allowed, the hold hashes as before', () => {
  A.setAreas2(false);
  try {
    const s = haulScene('ZON-off');
    const h0 = stateHash(s);
    const r = applyCommand(s, { t: 'area2', op: 'new', name: 'West' });
    assert.equal(r.ok, false);
    assert.equal(s.colony.areas, undefined);
    s.col[0].area = 1;
    assert.equal(A.colArea(s, s.col[0]), 0);
    assert.equal(A.jobAllowed(s, s.col[0], makeJob('x', -1, [T.goto(v(39, 39))], { giver: 'haul' })), true);
    s.col[0].area = null;
    assert.equal(stateHash(s), h0);
    assert.equal(cleanFilter({ cats: ['food'], mats: [], q: [0, 6], fr: 1 }), 'the freshness filter is not available yet');
  } finally { A.setAreas2(null); }
});

test('ZON legacy: AREAS2 on with no area used plays and hashes as AREAS2 off', () => {
  const run = (flag) => { A.setAreas2(flag); try { const s = haulScene('ZON-legacy'); for (let t = 0; t < 1200; t++) tick(s); return stateHash(s); } finally { A.setAreas2(null); } };
  assert.equal(run(true), run(false));
});

test('ZON areas: the defaults, new and rename, paint and erase on a level, at most 8, delete clears assignments', () => on(() => {
  const s = scene('ZON-1');
  assert.deepEqual(A.areaList(s).map((a) => a.kind), ['home', 'safe', 'inside']);
  const r = applyCommand(s, { t: 'area2', op: 'new', name: 'West' });
  assert.equal(r.ok, true); assert.equal(r.id, 4);
  assert.deepEqual(A.areaList(s).map((a) => a.id), [1, 2, 3, 4]);
  assert.equal(applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: R(0, 0, 19, 39) }).n, 800);
  assert.equal(A.areaCount(s, 4), 800);
  assert.equal(A.inArea(s, 4, v(19, 5)), true); assert.equal(A.inArea(s, 4, v(20, 5)), false);
  assert.equal(A.inArea(s, 4, idx(5, 5, 0)), false, 'another level is untouched');
  applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: R(0, 0, 9, 39), on: false });
  assert.equal(A.areaCount(s, 4), 400);
  assert.deepEqual(s.colony.areas.list[3].runs.slice(0, 2), [v(10, 0), 10]);
  // the cache equals a rebuild
  const m = A.areaMask(s).slice();
  s.colony.areas = JSON.parse(JSON.stringify(s.colony.areas));
  assert.deepEqual(A.areaMask(s), m);
  for (let k = 0; k < 4; k++) assert.equal(applyCommand(s, { t: 'area2', op: 'new' }).ok, true);
  assert.equal(applyCommand(s, { t: 'area2', op: 'new' }).ok, false, 'at most 8');
  applyCommand(s, { t: 'area2', op: 'rename', id: 4, name: 'West wing' });
  assert.equal(A.areaById(s, 4).name, 'West wing');
  applyCommand(s, { t: 'area2', op: 'assign', id: 4, colIds: [s.col[0].id] });
  assert.equal(s.col[0].area, 4);
  assert.equal(applyCommand(s, { t: 'area2', op: 'delete', id: 1 }).ok, false, 'the standing areas stay');
  assert.equal(applyCommand(s, { t: 'area2', op: 'delete', id: 4 }).ok, true);
  assert.equal(s.col[0].area, null);
}));

test('ZON jobs: a hauler with an area takes only the stack inside it; Anywhere takes the other', () => on(() => {
  const s = haulScene('ZON-2');
  applyCommand(s, { t: 'area2', op: 'new', name: 'West' });
  applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: R(0, 0, 19, 39) });
  applyCommand(s, { t: 'area2', op: 'assign', id: 4, colIds: [s.col[0].id] });
  for (let t = 0; t < 3000; t++) tick(s);
  assert.equal(stackAt(s, 14, 20), undefined, 'the west stack was hauled');
  assert.ok(stackAt(s, 32, 20), 'the east stack (outside the area) stayed');
  assert.ok(tx(colTile(s.col[0])) <= 20, 'the hauler stayed in the west');
  applyCommand(s, { t: 'area2', op: 'assign', id: 0, colIds: [s.col[0].id] });
  for (let t = 0; t < 4000; t++) tick(s);
  assert.equal(stackAt(s, 32, 20), undefined, 'Anywhere: the east stack is hauled too');
}));

test('ZON idle: a colonist outside its area walks back in; needs and orders are exempt', () => on(() => {
  const s = scene('ZON-3', { at: [30, 20] });
  const c = s.col[0];
  c.prio.fill(0);
  applyCommand(s, { t: 'area2', op: 'paint', id: 1, rect: R(2, 2, 10, 10) });
  applyCommand(s, { t: 'area2', op: 'assign', id: 1, colIds: [c.id] });
  for (let t = 0; t < 1500; t++) tick(s);
  assert.equal(A.inArea(s, 1, colTile(c)), true, 'it walked into Home');
  const far = makeJob('eat', -1, [T.goto(v(35, 35))]);
  for (const g of ['urgent', 'schedule', 'fallback', 'forced', 'fire', 'dress']) assert.equal(A.jobAllowed(s, c, { ...far, giver: g }), true, g);
  assert.equal(A.jobAllowed(s, c, { ...far, giver: 'haul' }), false);
  assert.equal(A.jobAllowed(s, c, { ...makeJob('mine', -1, [T.goto(v(11, 5), true)]), giver: 'mine' }), true, 'reached from beside');
  // drafted: think does nothing and the move order takes it out of its area
  assert.equal(applyCommand(s, { t: 'draft', colIds: [c.id], on: true }).ok, true);
  assert.equal(think(s, c), false);
  assert.equal(applyCommand(s, { t: 'order', colIds: [c.id], kind: 'move', target: { x: 30, y: 30, z: Z } }).ok, true);
  for (let t = 0; t < 1500; t++) tick(s);
  assert.equal(A.inArea(s, 1, colTile(c)), false, 'drafted orders ignore areas');
}));

test('ZON everyone inside: all get the Safe area, old areas come back; refused while Safe is empty', () => on(() => {
  const s = scene('ZON-4', { haulers: 3 });
  assert.equal(applyCommand(s, { t: 'area2', op: 'inside', on: true }).ok, false, 'Safe is empty');
  applyCommand(s, { t: 'area2', op: 'paint', id: 2, rect: R(2, 2, 6, 6) });
  applyCommand(s, { t: 'area2', op: 'assign', id: 1, colIds: [s.col[1].id] });
  assert.equal(applyCommand(s, { t: 'area2', op: 'inside', on: true }).ok, true);
  assert.equal(A.insideOn(s), true);
  assert.deepEqual(s.col.map((c) => c.area), [2, 2, 2]);
  for (let t = 0; t < 1500; t++) tick(s);
  for (const c of s.col) assert.equal(A.inArea(s, 2, colTile(c)), true, c.name + ' is inside');
  applyCommand(s, { t: 'area2', op: 'inside', on: false });
  assert.deepEqual(s.col.map((c) => c.area), [null, 1, null]);
  assert.equal(A.insideOn(s), false);
}));

test('ZON animals: a tame animal with an area (its own) wanders inside it', () => on(() => {
  installSim({ stage: '2', reset: true, checks: false });
  const s = scene('ZON-5');
  installSim({ stage: '2', reset: false, checks: false });
  const id = s.next.anim++;
  s.anim.push({ id, kind: 'goat', name: null, x: ctrW(30), y: ctrW(30), hp: null, tame: true, owner: null, pen: null, age: 0, job: null, path: null, st: null, z: Z });
  applyCommand(s, { t: 'area2', op: 'new' });
  applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: R(4, 4, 9, 9) });
  assert.equal(applyCommand(s, { t: 'area2', op: 'animal', id: 4, animal: id }).ok, true);
  assert.equal(A.animArea(s, s.anim[0]), 4);
  assert.equal(applyCommand(s, { t: 'area2', op: 'animal', id: 4, animal: 99999 }).ok, false);
}));

test('ZON filter: kinds, excluded kinds, categories, materials, quality and freshness', () => on(() => {
  installSim({ stage: '2', reset: true, checks: false });
  const f = { cats: ['raw'], mats: [], q: [0, 6], xk: ['clay'], k: ['meal_simple'] };
  assert.equal(filterAccepts(f, { k: 'stone', m: 'granite', q: 0 }), true);
  assert.equal(filterAccepts(f, { k: 'clay', m: null, q: 0 }), false, 'excluded kind');
  assert.equal(filterAccepts({ ...f, x: ['stone'] }, { k: 'stone', m: 'granite', q: 0 }), false, 'excluded category');
  assert.equal(filterAccepts({ ...f, mats: ['marble'] }, { k: 'stone', m: 'granite', q: 0 }), false, 'material');
  assert.equal(filterAccepts({ ...f, q: [2, 6] }, { k: 'stone', m: 'granite', q: 1 }), false, 'quality');
  const food = ['meal_simple', 'hearthroot', 'meat'].find((k) => def('item', k) && def('item', k).shelfD);
  assert.ok(food, 'a food row with a shelf life');
  const half = (def('item', food).shelfD * 14400) >> 1;
  const fresh = { k: food, m: null, q: 0, age: 0 }, old = { k: food, m: null, q: 0, age: half };
  const ff = { cats: ['food'], mats: [], q: [0, 6] };
  assert.equal(filterAccepts({ ...ff, fr: 1 }, fresh), true); assert.equal(filterAccepts({ ...ff, fr: 1 }, old), false);
  assert.equal(filterAccepts({ ...ff, fr: 2 }, fresh), false); assert.equal(filterAccepts({ ...ff, fr: 2 }, old), true);
  assert.equal(freshOk(1, { k: 'stone', age: 1e9 }), true, 'stone never rots');
  assert.deepEqual(cleanFilter({ cats: ['food'], mats: [], q: [0, 6], fr: 2 }), { cats: ['food'], mats: [], q: [0, 6], fr: 2 });
  assert.equal(cleanFilter({ cats: ['food'], mats: [], q: [0, 6], fr: 3 }), 'bad freshness');
}));

test('ZON filter: zoneCfg keeps fr (the freshness rule) on the zone', () => on(() => {
  const s = scene('ZON-6');
  applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: R(2, 2, 6, 6), preset: 'all' });
  const z = s.zones[0];
  assert.equal(applyCommand(s, { t: 'zoneCfg', zoneId: z.id, patch: { filter: { cats: ['food'], mats: [], q: [0, 6], fr: 1 } } }).ok, true);
  assert.equal(z.filter.fr, 1);
}));

test('ZON save: areas and assignments reload to the same hash and play on the same', () => on(() => {
  const s = haulScene('ZON-7');
  applyCommand(s, { t: 'area2', op: 'new', name: 'West' });
  applyCommand(s, { t: 'area2', op: 'paint', id: 4, rect: R(0, 0, 19, 39) });
  applyCommand(s, { t: 'area2', op: 'assign', id: 4, colIds: [s.col[0].id] });
  for (let t = 0; t < 500; t++) tick(s);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.areas, s.colony.areas);
  assert.equal(a.col[0].area, 4);
  for (let t = 0; t < 1500; t++) { tick(s); tick(a); }
  assert.equal(stateHash(a), stateHash(s), 'the same after 1500 more ticks');
}));

test('ZON cost: 200 colonists with areas think about as fast as with none', () => on(() => {
  const run = (withArea) => {
    const s = scene('ZON-8', { haulers: 200, w: 64, at: [10, 10] });
    applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: R(2, 40, 20, 60), preset: 'all' });
    for (let k = 0; k < 40; k++) I.spawn(s, 'wood', 'pine', 0, 5, 30 + (k % 20), 30 + ((k / 20) | 0), { z: Z });
    if (withArea) {   // the whole level: the same play, so the time difference is the checks alone
      applyCommand(s, { t: 'area2', op: 'paint', id: 1, rect: R(0, 0, 63, 63) });
      applyCommand(s, { t: 'area2', op: 'assign', id: 1, colIds: s.col.map((c) => c.id) });
    }
    const t0 = process.hrtime.bigint();
    for (let t = 0; t < 600; t++) tick(s);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    hashes.push(JSON.stringify([s.items.map((it) => it && [it.x, it.y, it.n]), s.col.map((c) => [c.x, c.y, c.job && c.job.type])]));
    return ms;
  };
  const hashes = [];
  run(false);   // warm up
  const base = run(false), area = run(true);
  assert.equal(hashes[2], hashes[1], 'an area over everything plays as Anywhere');
  console.log(`# 200 colonists, 600 ticks: ${base.toFixed(0)} ms without areas, ${area.toFixed(0)} ms with`);
  assert.ok(area < base * 1.3 + 50, `areas cost ${area.toFixed(0)} ms vs ${base.toFixed(0)} ms`);
  // the check itself: 200 x 1000 job checks
  const s = scene('ZON-9', { haulers: 200, w: 64 });
  applyCommand(s, { t: 'area2', op: 'paint', id: 1, rect: R(0, 0, 40, 63) });
  for (const c of s.col) c.area = 1;
  const job = { ...makeJob('haul', -1, [T.goto(v(5, 5)), T.carry(v(30, 30)), T.drop(v(30, 30))]), giver: 'haul' };
  const t0 = process.hrtime.bigint();
  let n = 0;
  for (let k = 0; k < 1000; k++) for (const c of s.col) if (A.jobAllowed(s, c, job)) n++;
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`# 200,000 job checks: ${ms.toFixed(1)} ms`);
  assert.equal(n, 200000);
  assert.ok(ms < 400);
  void N;
}));
