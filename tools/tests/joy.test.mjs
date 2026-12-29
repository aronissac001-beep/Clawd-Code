// Joy (people/joy.js) with the tavern's listening (docs/TAVERN.md 2.4; step T.3). Oracle: a colonist at joy goes to hear
// the performers only at an open tavern location with a performer posted, on a free tile of its room; a hold with no
// tavern record never does, and still hashes as the legacy pin (biome-spawn.test.mjs LEGACY).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { colTile } from '../../js/game/work/reserve.js';
import { PEOPLE } from '../../js/game/people/defs.js';
import { joyJob, joyPerHour, JOY_KINDS } from '../../js/game/people/joy.js';

installSim({ stage: '2' });
const LEGACY = { seed: 7, days: 3, hash: '7429ab1f9bafb321' };   // v0.12.3 re-baseline: deep mud is felt; v0.11.2 (menu names in a kept letter; lent tools; see biome-spawn.test.mjs); v0.11.0 ('keep N' bills count every piece at hand; food at 0 to 4 C keeps five times as long), as biome-spawn.test.mjs

test('the joy kinds are unchanged; listening takes the games rate', () => {
  assert.deepEqual([...JOY_KINDS], ['drink', 'shrine', 'games', 'spar', 'hearth']);
  const s = foundColony({ seed: 7, name: 'Joy Hold', d: 20 });
  assert.equal(joyPerHour(s.col[0], 'listen'), PEOPLE.joy.games);
});

const kindOf = (r) => (r && (r.job || r).joy) || null;
const gotoOf = (r) => { const j = r && (r.job || r); return j && j.toils[0].t === 'goto' ? j.toils[0].i : -1; };

function withTavern(open) {
  const s = foundColony({ seed: 7, name: 'Joy Hold', d: 20 });
  const cs = s.col.filter(Boolean);
  const z = cs[0].z | 0, c0 = colTile(cs[0]), W = 128, x0 = c0 % W, y0 = Math.floor(c0 / W) % W;
  const id = s.rt.rooms.length, tiles = [];
  for (let y = y0 - 3; y <= y0 + 3; y++) for (let x = x0 - 3; x <= x0 + 3; x++) { const i = z * W * W + y * W + x; s.rt.room[i] = id; tiles.push(i); }
  s.rt.rooms.push({ id, z, n: tiles.length, x0: x0 - 3, y0: y0 - 3, x1: x0 + 3, y1: y0 + 3, first: tiles[0], doors: [], built: 0, sky: 0, under: false, roofed: true });
  s.colony.tav = { v: 1, seq: 1, locs: [{ id: 1, kind: 'tav', at: tiles[0], closed: !open, rules: ['all', true, false, true, 'evening'], perf: [cs[1].id] }], works: [], stat: [0, 0, 0, 0] };
  return { s, cs, room: new Set(tiles) };
}

test('at an open tavern with a performer some colonists go to listen, always inside the room; closed: never', () => {
  for (const open of [true, false]) {
    const { s, cs, room } = withTavern(open);
    let listen = 0, n = 0;
    for (let h = 16; h <= 23; h++) for (let d = 1; d < 6; d++) {
      s.tick = d * TICKS_PER_DAY + h * TICKS_PER_HOUR;
      for (const c of cs) {
        const r = joyJob(s, c);
        n++;
        if (kindOf(r) === 'listen') { listen++; assert.ok(room.has(gotoOf(r)), 'a tile of the room'); }
      }
    }
    if (open) assert.ok(listen > 0 && listen < n, `listened ${listen}/${n}`); else assert.equal(listen, 0);
    // outside open hours nobody listens
    s.tick = 2 * TICKS_PER_DAY + 9 * TICKS_PER_HOUR;
    for (const c of cs) assert.notEqual(kindOf(joyJob(s, c)), 'listen');
  }
});

test('legacy: no tavern record, no listening; seed 7 after 3 days hashes as the pin', () => {
  const s = foundColony({ seed: LEGACY.seed, name: 'Pin Hold', d: 20 });
  while (s.tick < LEGACY.days * TICKS_PER_DAY) {
    tick(s);
    if (s.tick % TICKS_PER_HOUR === 0) for (const c of s.col) if (c && c.job) assert.notEqual(c.job.joy, 'listen');
  }
  assert.equal(s.colony.tav, undefined);
  assert.equal(stateHash(s), LEGACY.hash);
});
