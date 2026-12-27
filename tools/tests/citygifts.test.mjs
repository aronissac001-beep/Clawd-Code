// v0.11.2: every gift a city type's text promises is given (eight of them were read by no rule), and a strongbox really
// holds a thief up. Oracle: the citytype rows' texts and numbers (js/data/city/citytypes.js), store.theftPct in the
// structure rows. Each case is done twice: a hold with no type (the old numbers), and one with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { idx, TER } from '../../js/game/core/grid.js';
import { CITY_MOD_KEYS, DATA as CITY } from '../../js/data/city/citytypes.js';
import { cityMod, cityScale } from '../../js/game/city/citymod.js';
import { rotPct } from '../../js/game/work/rot.js';
import { stepUp } from '../../js/game/people/effects.js';
import { callOf, tradesOf, nearNamedPeoples } from '../../js/game/threat/events2.js';
import { grabTicks, GRAB_TICKS } from '../../js/game/threat/raiders.js';
import { roomInfo } from '../../js/game/world/rooms.js';
import { caveWarnH } from '../../js/game/world/support.js';

const hold = (seed = 'gifts') => { installSim({ stage: '2', reset: true }); const s = foundColony({ seed, name: 'Gift Hold' }); s.st.queue.length = 0; return s; };
const as = (s, type, second = null) => { s.colony.city = type ? { v: 1, type, second } : null; return s; };
const src = (dir) => readdirSync(dir).flatMap((f) => { const p = dir + '/' + f; return statSync(p).isDirectory() ? src(p) : p.endsWith('.js') ? [readFileSync(p, 'utf8')] : []; });

test('no gift is only a word: every key a city type carries is asked for by a rule', () => {
  const code = src(new URL('../../js/game', import.meta.url).pathname).join('\n');
  const used = new Set(CITY.citytype.flatMap((r) => Object.keys(r.mods)));
  // the liege's levy is told nowhere: levyPct waits for a rule of its own
  const dead = [...used].filter((k) => k !== 'levyPct' && !new RegExp(`(cityMod|cityMul|cityScale)\\(s, '${k}'|: '${k}'`).test(code));
  assert.deepEqual(dead, []);
  for (const k of used) assert.ok(CITY_MOD_KEYS.includes(k), k);
});

test('a type gives its number, a second type half, and a hold with none gives nothing', () => {
  const s = hold();
  assert.equal(cityMod(as(s, null), 'spoilPct'), 0); assert.equal(cityScale(s, 'spoilPct', 77), 77);
  assert.equal(cityMod(as(s, 'breadhold'), 'spoilPct'), -25);
  assert.equal(cityMod(as(s, 'deephall', 'breadhold'), 'spoilPct'), -12);
  assert.equal(caveWarnH(as(s, 'deephall')), 6);
});

test('a Breadhold loses a quarter less food', () => {
  const s = hold(), c = s.col[0], i = idx((c.x / 32) | 0, (c.y / 32) | 0, c.z | 0), plain = rotPct(as(s, null), i);
  assert.ok(plain > 0);
  assert.equal(rotPct(as(s, 'breadhold'), i), Math.floor(plain * 0.75));
});

test('an Anvilseat lifts one forged piece in ten, and no other craft', () => {
  const s = hold(), c = s.col[0]; c.traits = []; s.rt.idx.aids = [];
  const share = (sk) => { let n = 0; for (let k = 0; k < 3000; k++) n += stepUp(s, c, sk, 2) - 2; return n / 3000; };
  as(s, null); assert.equal(share('smithing'), 0);
  as(s, 'anvilseat'); assert.ok(Math.abs(share('smithing') - 0.1) < 0.03); assert.equal(share('tailoring'), 0);
});

test('kin call kin in a Charter Town; refugees bring their trades to a Havenhold', () => {
  const s = hold(), K = nearNamedPeoples(s), here = new Set(s.col.map((c) => c.anc));
  const called = () => { let n = 0; for (let k = 0; k < 400; k++) if (here.has((callOf(s, K, k) || {}).anc)) n++; return n; };
  as(s, null); const before = called();
  as(s, 'chartertown'); assert.ok(called() - before > 120, 'about half are of the peoples already here');
  const c = { sk: [[2, 0], [5, 0], [3, 0]] };
  assert.equal(tradesOf(as(s, null), c).sk[1][0], 5);
  assert.deepEqual(tradesOf(as(s, 'havenhold'), c).sk.map((x) => x[0]), [2, 8, 3]);
});

test('a Deephall ranks a room cut from stone one step higher, and a room of planks as before', () => {
  const s = hold('deep'), z = s.col[0].z | 0, x = 4, y = 4;
  const id = s.rt.rooms.length, room = { id, z, x0: x, y0: y, x1: x + 2, y1: y + 2 };
  s.rt.rooms[id] = room;
  for (let dy = -1; dy <= 3; dy++) for (let dx = -1; dx <= 3; dx++) {
    const i = idx(x + dx, y + dy, z), inside = dx >= 0 && dy >= 0 && dx < 3 && dy < 3;
    s.rt.occ[i] = -1; s.L.floor[i] = 0; s.L.terrain[i] = inside ? TER.ROUGH : TER.ROCK; s.rt.room[i] = inside ? id : 0;
  }
  const plain = roomInfo(as(s, null), id);
  assert.ok(plain, 'the room is read');
  assert.equal(roomInfo(as(s, 'deephall'), id).tierIdx, plain.tierIdx + 1);
  s.L.terrain[idx(x + 1, y + 1, z)] = TER.DIRT;
  assert.equal(roomInfo(s, id).tierIdx, plain.tierIdx, 'one tile of bare earth and it is no stone hall');
});

test('a thief needs three seconds at an open pile, three times that at a strongbox, four at a treasury chest', () => {
  const s = hold(), c = s.col[0], x = (c.x / 32) | 0, y = (c.y / 32) | 0, z = c.z | 0, j = idx(x, y, z);
  s.rt.occ[j] = -1; assert.equal(grabTicks(s, j), GRAB_TICKS);
  for (const [def, k] of [['strongbox', 3], ['treasury', 4]]) {
    const b = { id: s.bld.length, def, x, y, z, rot: 0, st: 'done', hp: 100, mat: null };
    s.bld.push(b); s.rt.occ[j] = b.id;
    assert.equal(grabTicks(s, j), GRAB_TICKS * k, def);
  }
});
