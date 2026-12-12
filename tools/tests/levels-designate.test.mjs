// v0.8.8: a Levels count on Mine (and Chop, Risky, Carve hall and Cancel) reaches every level of the stack, not
// only the level in view. Before v0.8.8 the slice appliers read the rect's level alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { idx, TER, DESIG } from '../../js/game/core/grid.js';

function world(d = 6) {
  installSim({ stage: '1a', reset: true });
  const s = createColony('LV-888', { w: 32, d, zS: d - 1, terrain: TER.ROCK });
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) s.L.terrain[idx(x, y, d - 1)] = TER.ROUGH;
  s.L.mat.fill(3);
  s.L.fog.fill(255);
  initRuntime(s);
  return s;
}
const rect = { x0: 4, y0: 4, x1: 6, y1: 6 };
const marked = (s, z, bit) => { let n = 0; for (let y = 4; y <= 6; y++) for (let x = 4; x <= 6; x++) if (s.L.desig[idx(x, y, z)] & bit) n++; return n; };

test('Mine with Levels 3 marks the view level and the two below it', () => {
  const s = world();
  const r = applyCommand(s, { t: 'designate', kind: 'mine', rect: { ...rect, z: 4 }, add: true, levels: 3, dir: 'down' });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.n, 27);
  for (const z of [4, 3, 2]) assert.equal(marked(s, z, DESIG.MINE), 9, `level ${z}`);
  assert.equal(marked(s, 1, DESIG.MINE), 0, 'not past the count');
  assert.equal(marked(s, 5, DESIG.MINE), 0, 'not above');
});

test('Levels up, Risky, the undo (remove) and Cancel reach every level too', () => {
  const s = world();
  assert.equal(applyCommand(s, { t: 'designate', kind: 'mine', rect: { ...rect, z: 1 }, add: true, levels: 3, dir: 'up' }).n, 27);
  for (const z of [1, 2, 3]) assert.equal(marked(s, z, DESIG.MINE), 9);
  assert.equal(applyCommand(s, { t: 'designate', kind: 'risky', rect: { ...rect, z: 1 }, add: true, levels: 3, dir: 'up' }).n, 27);
  const off = applyCommand(s, { t: 'designate', kind: 'mine', rect: { ...rect, z: 3 }, add: false, levels: 2, dir: 'down' });
  assert.equal(off.n, 18);
  assert.equal(marked(s, 3, DESIG.MINE) + marked(s, 2, DESIG.MINE), 0);
  assert.equal(marked(s, 1, DESIG.MINE), 9);
  const c = applyCommand(s, { t: 'cancelRect', rect: { ...rect, z: 3 }, kinds: ['risky', 'mine'], levels: 3 });
  assert.equal(c.ok, true, c.reason);
  for (const z of [1, 2, 3]) assert.equal(marked(s, z, DESIG.RISKY) + marked(s, z, DESIG.MINE), 0);
});

test('a level with nothing to mark does not fail the stack', () => {
  const s = world();
  // the top level is open floor: nothing to mine there, but the two below are rock
  const r = applyCommand(s, { t: 'designate', kind: 'mine', rect: { ...rect, z: 5 }, add: true, levels: 3 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.n, 18);
});

test('Carve hall with Levels 2 marks both levels', () => {
  const s = world();
  const r = applyCommand(s, { t: 'carve', rect: { ...rect, z: 3 }, pattern: 'prop', smooth: false, levels: 2, dir: 'down' });
  assert.equal(r.ok, true, r.reason);
  assert.equal(marked(s, 3, DESIG.MINE), 9);
  assert.equal(marked(s, 2, DESIG.MINE), 9);
});
