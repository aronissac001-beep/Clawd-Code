// The selection highlight of a building (v0.4.9 fix): "select a carpenter's bench and a grid stretches far down".
// A footprint is VOXEL indexes (x + y * W + z * PLANE); the highlight's row is (i % PLANE) / W. Reading it as i / W put
// the bottom of a bench on level z at y + z * H, a 2 x 1800 strip of preview tiles running off the map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBlob } from '../../js/game/save/colonysave.js';
import { installSim } from '../../js/game/core/setup.js';
import { W, H, PLANE, idx, zS } from '../../js/game/core/grid.js';
import { footprint } from '../../js/game/world/pass.js';
import { footRect } from '../../js/game/tools/pick.js';
import { roomAt } from '../../js/game/tools/copy.js';

test('a bench highlight covers its footprint on its own level, on the surface and deep', async () => {
  installSim({ stage: '2' });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v4-z3-day120.ecsave', import.meta.url))));
  const benches = s.bld.filter((b) => b && b.def === 'carpenter' && b.st !== 'bp');
  assert.ok(benches.some((b) => b.z === zS) && benches.some((b) => b.z < zS), 'a bench on the surface and one below it');
  for (const b of benches) {
    const f = footprint(s, b);
    assert.ok(f.length >= 2 && f.every((i) => ((i / PLANE) | 0) === b.z), 'the footprint is voxels on the bench level');
    const r = footRect(b.x, b.y, f);
    assert.ok(r.x0 >= 0 && r.x1 < W && r.y0 >= 0 && r.y1 < H, `inside the map: ${JSON.stringify(r)}`);
    assert.ok(r.x1 - r.x0 <= 3 && r.y1 - r.y0 <= 3, `bench-sized, not a strip: ${JSON.stringify(r)}`);
    assert.equal((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1), f.length, 'exactly the footprint tiles');
    // the room under the bench is looked up at its voxel (the plane index is level 0, the bottom of the world)
    assert.equal(roomAt(s, idx(b.x, b.y, b.z)), s.rt.room[idx(b.x, b.y, b.z)] || roomAt(s, idx(b.x, b.y, b.z)));
  }
  assert.ok(benches.some((b) => roomAt(s, idx(b.x, b.y, b.z)) > 0), 'a bench stands in a room');
});

test('footRect: a lone tile, and plane indexes (a D = 1 map) still work', () => {
  assert.deepEqual(footRect(5, 6, null), { x0: 5, y0: 6, x1: 5, y1: 6 });
  assert.deepEqual(footRect(5, 6, [6 * W + 5, 7 * W + 6]), { x0: 5, y0: 6, x1: 6, y1: 7 });
  assert.deepEqual(footRect(5, 6, [idx(5, 6, 19), idx(6, 6, 19)]), { x0: 5, y0: 6, x1: 6, y1: 6 });
});
