// Clearing rough stone (v0.12.2; js/game/work/tidy.js): stone from mining lies where it fell until somebody has nothing better
// to do; then it goes to a zone that names it (a dump, or a stockpile set to Stone), never to an ordinary stockpile. A dump
// heaps up. The scene: a walled house on grass with stone on its floor, and one or two haulers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, PLANE } from '../../js/game/core/grid.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { putAt, stacksOn, stackTile, countOn, checkItems } from '../../js/game/work/items.js';
import { takesStone, stoneHome, HEAP } from '../../js/game/work/tidy.js';
import { DATA as ADVICE } from '../../js/data/advice.js';

const Z = 1, w = 40, v = (x, y, z = Z) => idx(x, y, z), R = (x0, y0, x1, y1, z = Z) => ({ x0, y0, x1, y1, z });
function scene(seed, { people = 2 } = {}) {
  installSim({ stage: '2', reset: true, checks: false });
  const s = createColony(seed, { w, d: 6, zS: 1, terrain: TER.AIR });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { s.L.terrain[v(x, y, 0)] = TER.ROCK; s.L.terrain[v(x, y)] = TER.GRASS; }
  s.L.mat.fill(3); s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s);
  for (let k = 0; k < people; k++) {
    const id = s.next.col++, c = newColonist(id, { name: 'Hauler ' + k, x: ctrW(12 + k), y: ctrW(12), z: Z });
    c.prio.fill(0); c.prio[WORK_IDS.indexOf('haul')] = 3; s.col.push(c);
  }
  return s;
}
const strew = (s, n, k = 'stone', y0 = 5) => { for (let j = 0; j < n; j++) putAt(s, { k, n: 10, m: k === 'stone' ? 'granite' : 'oak', q: 2 }, v(5 + (j % 8), y0 + ((j / 8) | 0))); };
const zone = (s, type, preset, rect) => { const r = applyCommand(s, { t: 'zone', op: 'new', type, preset, rect }); assert.equal(r.ok, true, r.reason); return s.zones.find((z) => z.id === r.zoneId); };
const units = (s, f) => s.items.reduce((n, it) => n + (it && it.k === 'stone' && f(s.L.zone[stackTile(it)]) ? it.n : 0), 0);
const run = (s, n, until = null) => { for (let k = 0; k < n; k++) { tick(s); if (until && until()) return k; } return -1; };

test('idle people carry rough stone to a dump, and it heaps up there', () => {
  const s = scene('TIDY-a'); strew(s, 12);
  const z = zone(s, 'dump', 'dump', R(20, 5, 21, 6));
  assert.equal(takesStone(z), true);
  run(s, 14400, () => units(s, (q) => q === z.id) === 120);
  assert.equal(units(s, (q) => q === z.id), 120, 'every pile is on the dump');
  let top = 0; for (let y = 5; y <= 6; y++) for (let x = 20; x <= 21; x++) top = Math.max(top, countOn(s, v(x, y)));
  assert.ok(top > 1 && top <= HEAP, `piles on one tile: ${top}`);
});

test('a stockpile set to Stone takes it; an ordinary stockpile does not', () => {
  const s = scene('TIDY-b'); strew(s, 6);
  const all = zone(s, 'stockpile', 'all', R(16, 5, 19, 8));
  assert.equal(takesStone(all), false);
  run(s, 6000);
  assert.equal(units(s, (q) => q === 0), 60, 'nobody touched it');
  assert.equal(applyCommand(s, { t: 'zoneCfg', zoneId: all.id, patch: { filter: { cats: ['stone', 'blocks'], mats: [], q: [0, 6] } } }).ok, true);
  assert.equal(takesStone(all), true);
  run(s, 14400, () => units(s, (q) => q === all.id) === 60);
  assert.equal(units(s, (q) => q === all.id), 60);
});

test('other hauling comes first, and stone in an ordinary stockpile makes room too', () => {
  const s = scene('TIDY-c', { people: 1 });
  const all = zone(s, 'stockpile', 'all', R(16, 5, 19, 8)), dump = zone(s, 'dump', 'dump', R(24, 5, 25, 6));
  putAt(s, { k: 'stone', n: 10, m: 'granite', q: 2 }, v(17, 6)); strew(s, 4); strew(s, 4, 'wood', 9);
  const wood = () => s.items.reduce((n, it) => n + (it && it.k === 'wood' && s.L.zone[stackTile(it)] === all.id ? it.n : 0), 0);
  run(s, 14400, () => units(s, (q) => q === dump.id) > 0);
  assert.equal(wood(), 40, 'the wood was in before the first stone moved');
  run(s, 14400, () => units(s, (q) => q === dump.id) === 50);
  assert.equal(units(s, (q) => q === dump.id), 50, 'the pile in the stockpile went too');
  assert.deepEqual(stacksOn(s, v(17, 6)).map((i) => s.items[i].k).filter((k) => k === 'stone'), []);
});

test('piles walled in nearby do not keep anyone from the ones further off', () => {
  const s = scene('TIDY-g', { people: 1 });
  for (let y = 9; y <= 12; y++) for (let x = 13; x <= 18; x++) if (y === 9 || y === 12 || x === 13 || x === 18) s.L.terrain[v(x, y)] = TER.ROCK;
  initRuntime(s);
  for (let k = 0; k < 8; k++) putAt(s, { k: 'stone', n: 10, m: 'granite', q: 2 }, v(14 + (k % 4), 10 + (k >> 2)));
  putAt(s, { k: 'stone', n: 10, m: 'granite', q: 2 }, v(34, 34));
  const z = zone(s, 'dump', 'dump', R(20, 5, 21, 6));
  run(s, 14400, () => units(s, (q) => q === z.id) === 10);
  assert.equal(units(s, (q) => q === z.id), 10);
});

test('a stockpile for everything is not filled up with stone, and stone lying in it stays', () => {
  const s = scene('TIDY-h'); strew(s, 6);
  const all = zone(s, 'stockpile', 'all', R(16, 5, 19, 8));
  assert.equal(applyCommand(s, { t: 'zoneCfg', zoneId: all.id, patch: { filter: { cats: ['raw', 'food', 'stone', 'corpses'], mats: [], q: [0, 6] } } }).ok, true);
  putAt(s, { k: 'stone', n: 10, m: 'granite', q: 2 }, v(17, 6));
  assert.equal(takesStone(all), true); assert.equal(stoneHome(all), false);
  run(s, 6000);
  assert.equal(units(s, (q) => q === 0), 60, 'its places are for goods');
  s.rt.room = s.rt.room && s.rt.room.length ? s.rt.room : new Uint16Array(s.L.terrain.length);
  s.colony.techs = [1]; strew(s, 16, 'stone', 20);
  for (const it of s.items) if (it) s.rt.room[stackTile(it)] = 1;
  assert.equal(ADVICE.advice.find((a) => a.id === 'stone_clear').when(s), true, 'the next step still asks for a dump');
  const dump = zone(s, 'dump', 'dump', R(24, 5, 27, 8));
  run(s, 20000, () => units(s, (q) => q === dump.id) === 220);
  assert.equal(units(s, (q) => q === dump.id), 220); assert.equal(units(s, (q) => q === all.id), 10, 'told to keep stone, it keeps it');
});

test('nobody told to leave hauling alone does it, and nobody goes out with enemies about', () => {
  const s = scene('TIDY-d'); strew(s, 4);
  zone(s, 'dump', 'dump', R(20, 5, 21, 6));
  for (const c of s.col) c.prio.fill(0);
  run(s, 4000);
  assert.equal(units(s, (q) => q === 0), 40);
});

test('an old dump (chunks and corpses) takes stone once its hold is loaded; a heap saves, loads and outlives its zone', () => {
  const s = scene('TIDY-e'); strew(s, 8);
  const z = zone(s, 'dump', 'dump', R(20, 5, 20, 7));
  z.filter.cats = ['chunks', 'corpses'];
  const b = loadBlobSync(saveBlobSync(s)), zb = b.zones.find((q) => q.id === z.id);
  assert.equal(takesStone(zb), true); assert.ok(!zb.filter.cats.includes('chunks'));
  run(b, 14400, () => units(b, (q) => q === z.id) === 80);
  assert.equal(units(b, (q) => q === z.id), 80);
  const c = loadBlobSync(saveBlobSync(b));
  assert.equal(stateHash(c), stateHash(b));
  assert.equal(applyCommand(b, { t: 'zone', op: 'delete', zoneId: z.id }).ok, true);
  run(b, 50);
  assert.equal(checkItems(b), null); assert.equal(units(b, () => true), 80, 'not a stone lost');
});

test('the next step: stone lying in rooms asks for a dump until there is one with room', () => {
  const s = scene('TIDY-f', { people: 1 }), rule = ADVICE.advice.find((a) => a.id === 'stone_clear');
  assert.ok(rule);
  s.rt.room = s.rt.room && s.rt.room.length ? s.rt.room : new Uint16Array(s.L.terrain.length);
  s.colony.techs = [1]; strew(s, 16);
  assert.equal(rule.when(s), false, 'stone outdoors is nobody\'s trouble');
  for (const it of s.items) if (it) s.rt.room[stackTile(it)] = 1;
  assert.equal(rule.when(s), true);
  zone(s, 'dump', 'dump', R(20, 5, 23, 8));
  assert.equal(rule.when(s), false);
});
