// C8.4 Blasting (EMBERCROWN-CITY.md 8.2 `blasting`, H28; owner E vdig.js, H know.js). A blast mark on the middle of a
// 3 x 3 block needs the Blasting powder tech; a miner fetches one blast charge, sets it from the ring two steps out and
// breaks every rock voxel of the block that the Mine support rule (mineAllowed) lets go, voxel by voxel in ascending
// order. Oracle: support rules apply to every blasted voxel (the result equals a sequential Mine-rule replay, nothing
// is left unsupported, nothing rumbles); deep noise rises exactly by the 1.2 row (blasting x LOCAL.blastPer, scaled).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, TER_MINEABLE } from '../../js/game/core/grid.js';
import { verifyCaches } from '../../js/game/core/rtcontract.js';
import * as I from '../../js/game/work/items.js';
import { VD, vdigAt, vdigList, designateVertical, blastCells } from '../../js/game/work/vdig.js';
import { colTile } from '../../js/game/work/reserve.js';
import { mineTile } from '../../js/game/world/terrain.js';
import { mineAllowed, unsupportedCount } from '../../js/game/world/support.js';
import { grantTech } from '../../js/game/colony/research.js';
import * as K from '../../js/game/threat/know.js';

const WI = (w) => WORK_IDS.indexOf(w);
/** Rock below a rough-floor top level; a hall on level 4 (x hx0..hx1, y 2..6). */
function world({ hx1 = 5, hy1 = 6, pillar = null, tech = true, seed = 'BLAST' } = {}) {
  installSim({ stage: '1a', reset: true, checks: true });
  const w = 32, d = 6;
  const s = createColony(seed, { w, d, zS: d - 1, terrain: TER.ROCK });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) s.L.terrain[idx(x, y, d - 1)] = TER.ROUGH;
  for (let y = 2; y <= hy1; y++) for (let x = 2; x <= hx1; x++) s.L.terrain[idx(x, y, 4)] = TER.ROUGH;
  if (pillar) for (const [x, y] of pillar) s.L.terrain[idx(x, y, 4)] = TER.ROCK;
  s.L.mat.fill(3);
  s.L.fog.fill(255);
  initRuntime(s);
  if (tech) grantTech(s, 'blasting');
  if (!s.st) s.st = {};
  s.st.v = 2;                                    // the arrivals rules run: local counters are live
  return s;
}
function addCol(s, x, y, z) {
  const id = s.next.col++;
  const c = newColonist(id, { name: `C${id}`, x: ctrW(x), y: ctrW(y), z });
  c.prio.fill(0); c.prio[WI('mine')] = 1;
  s.col.push(c);
  return c;
}
const run = (s, n, until) => { for (let t = 0; t < n; t++) { tick(s); if (until && until(s)) return t + 1; } return n; };
const mark = (s, x, y, z, add = true) => designateVertical(s, { kind: 'blast', rect: { x0: x, y0: y, x1: x, y1: y, z }, add });
const charges = (s) => s.items.filter((it) => it && it.k === 'blastcharge').reduce((a, it) => a + it.n, 0);
/** The Mine rule replayed on a fresh copy of the scene: rock voxels of the block, ascending, each if mineAllowed now. */
function replay(opts, cx, cy, z) {
  const s = world(opts), out = [];
  for (const j of blastCells(s, idx(cx, cy, z))) if (TER_MINEABLE[s.L.terrain[j]] && mineAllowed(s, j) && mineTile(s, j)) out.push(j);
  return out;
}

test('the mark needs the tech, sits on the block middle, and a drag marks a 3-step lattice', () => {
  const s0 = world({ tech: false });
  assert.equal(mark(s0, 7, 4, 4).reason, 'needs Blasting powder');
  const s = world();
  assert.equal(mark(s, 7, 4, 4).ok, true);
  assert.equal(vdigAt(s, idx(7, 4, 4)), VD.BLAST);
  assert.equal(mark(s, 7, 4, 4).ok, false, 'already marked');
  assert.equal(mark(s, 7, 4, 4, false).ok, true);
  assert.equal(vdigList(s).length, 0);
  const r = designateVertical(s, { kind: 'blast', rect: { x0: 10, y0: 10, x1: 15, y1: 12, z: 3 }, add: true });
  assert.equal(r.n, 2);
  assert.deepEqual(vdigList(s).map((e) => e[0]), [idx(11, 11, 3), idx(14, 11, 3)]);
  assert.equal(designateVertical(s, { kind: 'blast', rect: { x0: 3, y0: 3, x1: 3, y1: 3, z: 4 }, add: true }).ok, false, 'no rock in an open hall middle');
});

test('a blast breaks the 3 x 3 block, spends one charge, and the deep hears exactly the row', () => {
  const opts = { seed: 'BLAST-A' };
  const s = world(opts);
  const m = addCol(s, 3, 4, 4);
  I.spawn(s, 'blastcharge', null, 0, 2, 2, 2, { z: 4 });
  const cells = blastCells(s, idx(7, 4, 4));
  const expect = replay(opts, 7, 4, 4);
  assert.equal(mark(s, 7, 4, 4).ok, true);
  const noise0 = K.deepNoise(s), loc0 = s.st.loc ? s.st.loc.slice() : null;
  const ticks = run(s, 20000, (st) => !vdigList(st).length);
  assert.equal(vdigList(s).length, 0, 'the blast is done');
  const open = cells.filter((j) => s.L.terrain[j] === TER.ROUGH);
  assert.deepEqual(open, expect, 'exactly the voxels the Mine support rule lets go');
  assert.ok(open.length >= 6, `the block opened (${open.length})`);
  assert.equal(charges(s), 1, 'one charge spent');
  const st = colTile(m);
  assert.ok(!cells.includes(st), 'the blaster stood outside the block');
  assert.equal(s.st.loc[2], (loc0 ? loc0[2] : 0) + 1, 'one blast noted');
  assert.equal(K.deepNoise(s) - noise0, Math.floor((s.st.loc[1] + K.LOCAL.blastPer) / K.LOCAL.deepDiv) - Math.floor(s.st.loc[1] / K.LOCAL.deepDiv), 'deep noise rises by blasting x 20, scaled (1.2)');
  assert.equal(K.LOCAL.blastPer, 20);
  assert.equal(unsupportedCount(s), 0, 'no roof left unsupported');
  assert.equal((s.colony.world && s.colony.world.caveQ || []).length, 0, 'nothing rumbles');
  assert.deepEqual(verifyCaches(s), [], 'runtime caches equal a rebuild');
  console.log(`# blast in ${ticks} ticks, ${open.length} voxels, deep noise ${noise0} -> ${K.deepNoise(s)}`);
});

test('support: a blast leaves the voxels that hold the roof standing', () => {
  // a 7 x 7 hall (x, y 2..8; the soil ceiling holds within 2) whose middle is held only by a 3-voxel pillar row
  // (4..6, 5); the block at (5, 5)
  // holds that row: the Mine rule lets two go and keeps the one that then holds the middle alone
  const opts = { hx1: 8, hy1: 8, pillar: [[4, 5], [5, 5], [6, 5]], seed: 'BLAST-B' };
  const s = world(opts);
  addCol(s, 3, 4, 4);
  I.spawn(s, 'blastcharge', null, 0, 1, 2, 2, { z: 4 });
  const cells = blastCells(s, idx(5, 5, 4));
  const expect = replay(opts, 5, 5, 4);
  const rock0 = cells.filter((j) => s.L.terrain[j] === TER.ROCK);
  assert.equal(rock0.length, 3);
  assert.equal(expect.length, 2, 'the replay keeps one pillar voxel standing');
  const keep = rock0.find((j) => !expect.includes(j));
  const u0 = unsupportedCount(s);
  assert.equal(u0, 0, 'the hall is held before');
  assert.equal(mark(s, 5, 5, 4).ok, true);
  run(s, 20000, (st) => !vdigList(st).length);
  run(s, 200);
  const open = rock0.filter((j) => s.L.terrain[j] === TER.ROUGH);
  assert.deepEqual(open, expect, 'each voxel passed the Mine rule in turn');
  assert.equal(s.L.terrain[keep], TER.ROCK, 'the holding voxel stands');
  assert.equal(charges(s), 0, 'the charge was spent');
  assert.equal(unsupportedCount(s), 0, 'the blast left nothing unsupported');
  assert.equal((s.colony.world && s.colony.world.caveQ || []).length, 0, 'nothing rumbles');
  // a block whose every rock voxel holds the roof is never blasted: the mark waits, the charge is kept
  const t = world({ ...opts, pillar: [[5, 5]], seed: 'BLAST-C' });
  addCol(t, 3, 4, 4);
  I.spawn(t, 'blastcharge', null, 0, 1, 2, 2, { z: 4 });
  assert.equal(unsupportedCount(t), 0);
  assert.equal(mark(t, 5, 5, 4).ok, true);
  run(t, 3000);
  assert.equal(t.L.terrain[idx(5, 5, 4)], TER.ROCK);
  assert.equal(vdigAt(t, idx(5, 5, 4)), VD.BLAST);
  assert.equal(charges(t), 1);
});

test('no charge, no blast; the same scene twice gives the same hash', () => {
  const s = world();
  addCol(s, 3, 4, 4);
  assert.equal(mark(s, 7, 4, 4).ok, true);
  run(s, 3000);
  assert.equal(vdigAt(s, idx(7, 4, 4)), VD.BLAST, 'waits for a charge');
  assert.equal(s.L.terrain[idx(7, 4, 4)], TER.ROCK);
  const h = [];
  for (let k = 0; k < 2; k++) {
    const t = world({ seed: 'BLAST-H' });
    addCol(t, 3, 4, 4);
    I.spawn(t, 'blastcharge', null, 0, 1, 2, 2, { z: 4 });
    mark(t, 7, 4, 4);
    run(t, 3000);
    h.push(stateHash(t));
  }
  assert.equal(h[0], h[1]);
});
