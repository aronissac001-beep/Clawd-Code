// Gate test `amend-idempotent` (EMBERCROWN-FORTRESS.md 5.6; EMBERCROWN-WORLD.md 9.3 step 4; step W5.2; owner B): load each
// fixture, apply every world amendment twice; the second pass changes nothing. Amendment 1 (gas pockets, amend/1.js)
// writes rows into the pristine meta only, in chunks never seen and never touched: no layer, no pristine CRC and no
// state hash changes. A GEN3 v2 world is born with every amendment applied; a v1 world made today gets amendment 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { LAYERS, PLANE, W, H, CW, CH, TER } from '../../js/game/core/grid.js';
import { pristineOf, layerCrcs } from '../../js/game/save/pristine.js';
import { applyAmendments, AMENDMENTS, LATEST_AMENDMENT } from '../../js/game/world/amend/index.js';
import { gasRows } from '../../js/game/world/amend/1.js';

installSim({ stage: '2' });
const FIX = new URL('../fixtures/', import.meta.url);
const NAMES = ['v4-z3-day120', 'v4-z3-flood', 'v4-z3-beast'];
const layersHash = (s) => LAYERS.map((l) => { let h = 0; const a = s.L[l.name]; for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + a[i]) | 0; return h; }).join(',') + ':' + (s.L.fluid ? s.L.fluid.reduce((h, v) => (Math.imul(h, 31) + v) | 0, 0) : 0);
const chunkOf = (i) => { const z = (i / PLANE) | 0, r = i - z * PLANE; return (z * CH + (((r / W) | 0) >> 4)) * CW + ((r % W) >> 4); };
function chunkSeen(s, ch) {
  const z = (ch / (CW * CH)) | 0, r = ch - z * CW * CH, x0 = (r % CW) * 16, y0 = ((r / CW) | 0) * 16;
  for (let y = y0; y < Math.min(H, y0 + 16); y++) for (let x = x0; x < Math.min(W, x0 + 16); x++) {
    const i = (z * H + y) * W + x;
    if ((s.L.fog[i >> 3] >> (i & 7)) & 1 || (s.L.known[i >> 3] >> (i & 7)) & 1) return true;
  }
  return false;
}

test('the runner lists amendment 1 (gas pockets)', () => {
  assert.deepEqual(AMENDMENTS.map((a) => a.n), [1]);
  assert.equal(LATEST_AMENDMENT, 1);
});

for (const name of NAMES) {
  test(`${name}: every amendment applies once; the second pass changes nothing`, async () => {
    // the load path (colonysave restore3) runs the amendments: the fixture predates them all, so it gets amendment 1
    // there, once (fixtures-v4.test.mjs checks the loaded hashes against the sidecars, written before any amendment)
    forgetPristine();
    const s = await loadBlob(new Uint8Array(readFileSync(new URL(`${name}.ecsave`, FIX))));
    const p = pristineOf(s);
    assert.ok(p, 'the fixture carries its pristine world');
    assert.deepEqual(p.amended, [1], 'a W0 fixture predates every amendment: the load applied amendment 1');
    assert.deepEqual(p.meta.amendments, [1]);
    const rows = p.meta.dormant.filter((r) => r[0] === 'gas');
    assert.ok(rows.length >= 1 && rows.length <= 6, `${rows.length} pockets`);
    for (const [, v] of rows) {
      assert.equal(s.L.terrain[v], TER.ROCK, 'a pocket sits in rock');
      assert.ok(!chunkSeen(s, chunkOf(v)), `pocket ${v} is in a chunk someone has seen`);
    }
    const h0 = stateHash(s), l0 = layersHash(s), crc0 = layerCrcs(p.layers, s.w * s.h * s.d).join(',');
    const meta1 = JSON.stringify(p.meta);
    const r2 = applyAmendments(s, p);
    assert.deepEqual(r2, { applied: [], changed: false });
    assert.equal(JSON.stringify(p.meta), meta1, 'the second pass changes nothing');
    assert.equal(stateHash(s), h0, 'no state hash change');
    assert.equal(layersHash(s), l0, 'no live layer change');
    assert.equal(layerCrcs(p.layers, s.w * s.h * s.d).join(','), crc0, 'no pristine layer change');
    // deterministic: the same fixture loaded again gets the same rows
    forgetPristine();
    const s2 = await loadBlob(new Uint8Array(readFileSync(new URL(`${name}.ecsave`, FIX))));
    applyAmendments(s2);
    assert.equal(JSON.stringify(pristineOf(s2).meta), meta1);
  });
}

test('a v1 world made today gets amendment 1 at load; amend 1 marks a pocket row only once', () => {
  const s = foundColony({ seed: 'AMEND-V1', name: 'Old Hold', d: 20 });
  const p = pristineOf(s);
  assert.equal(p.genVersion, 1);
  assert.deepEqual(p.meta.amendments, []);
  assert.equal(p.meta.dormant.filter((r) => r[0] === 'gas').length, 0, 'v1 worlds have no pockets from mapgen');
  const r = applyAmendments(s, p);
  assert.deepEqual(r.applied, [1]);
  const n = p.meta.dormant.filter((x) => x[0] === 'gas').length;
  assert.ok(n >= 1 && n <= 6, `${n} pockets`);
  p.meta.amendments = [];   // a lost list: the amendment still writes no second set
  applyAmendments(s, p);
  assert.equal(p.meta.dormant.filter((x) => x[0] === 'gas').length, n);
});

test('gasRows is pure and spreads its pockets (>= 12 tiles apart on a level)', () => {
  const s = foundColony({ seed: 'AMEND-V1', name: 'Old Hold', d: 20 });
  const a = gasRows(pristineOf(s).layers, s.seed), b = gasRows(pristineOf(s).layers, s.seed);
  assert.deepEqual(a, b);
  for (const [, u] of a) for (const [, v] of a) {
    if (u === v || ((u / PLANE) | 0) !== ((v / PLANE) | 0)) continue;
    assert.ok(Math.max(Math.abs((u % W) - (v % W)), Math.abs((((u % PLANE) / W) | 0) - (((v % PLANE) / W) | 0))) >= 12);
  }
});
