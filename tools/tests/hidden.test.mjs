// v0.11.2: a sealed vault is a secret until someone sees it. Its walls and furniture showed through the fog, a tap named
// the "Marble wall" and Build outlined the room. Oracle: the tile's fog bit and roof.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenAt, tileCandidates } from '../../js/game/tools/pick.js';
import { TER, ROOF } from '../../js/game/core/grid.js';
import { veilOf } from '../../js/engine/render/light.js';

/** One tile (index 0) with a wall over it. */
const st = (terrain, roof, seen) => ({ L: { terrain: [terrain], roof: [roof], fog: [seen ? 1 : 0], zone: [0] }, rt: { occ: [0], itemAt: [-1] }, bld: [{ id: 0, def: 'wall', x: 0, y: 0, z: 0, st: 'done' }] });
const kinds = (s) => tileCandidates(s, { x: 0, y: 0, z: 0, i: 0 }).map((e) => e.kind);

test('a roofed place nobody has seen is hidden, and a tap finds only the tile', () => {
  const vault = st(TER.ROUGH, ROOF.ROCK ?? 1, false);
  assert.equal(hiddenAt(vault, 0), true);
  assert.deepEqual(kinds(vault), ['tile']);
});
test('a seen one, one under the open sky, and plain rock are not', () => {
  for (const s of [st(TER.ROUGH, ROOF.ROCK ?? 1, true), st(TER.ROUGH, ROOF.OPEN, false)]) { assert.equal(hiddenAt(s, 0), false); assert.deepEqual(kinds(s), ['building', 'tile']); }
  assert.equal(hiddenAt(st(TER.ROCK, ROOF.ROCK ?? 1, false), 0), false);
});
test('what covers it is solid: nothing shows through', () => {
  for (const z of [0, 3, 6, 14]) assert.equal(veilOf(z) >>> 24, 255);
});
