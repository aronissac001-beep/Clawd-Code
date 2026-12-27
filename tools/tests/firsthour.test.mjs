// The first hour of a new hold (polish after v0.11.1): the faults a newcomer met first, held here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { frameWhy, needName } from '../../js/ui/why.js';

const newHold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'First' }); };
/** Five wooden walls in the open ground north of the camp. */
function fiveWalls(s) {
  const z = s.col[0].z | 0, cx = s.col[0].x >> 5, cy = (s.col[0].y >> 5) - 5, out = [];
  for (let dy = 0; dy < 12 && out.length < 5; dy++) for (let dx = -3; dx <= 3 && out.length < 5; dx++) {
    const had = s.bld.length, r = applyCommand(s, { t: 'place', def: 'wall', x: cx + dx, y: cy - dy, z, rot: 0, mat: 'wood' });
    if (r.ok) { const b = s.bld.slice(had).find((q) => q && q.def === 'wall') || s.bld.filter((q) => q && q.def === 'wall').pop(); out.push(b); }
  }
  return out;
}

test('the wood a band brings builds wooden walls, with no tree felled', () => {
  const s = newHold('FIRST-WOOD');
  const wood = s.items.filter((it) => it && it.k === 'wood');
  assert.ok(wood.length && wood.every((it) => !it.m), 'the start stock carries no material (the case at fault)');
  const walls = fiveWalls(s);
  assert.equal(walls.length, 5);
  assert.equal(frameWhy(s, walls[0]), null, 'and nothing says the hold has no wood');
  for (let k = 0; k < 40 && !walls.every((b) => b.st === 'done'); k++) step(s, 300);
  assert.ok(walls.every((b) => b.st === 'done'), 'every wall stands: ' + walls.map((b) => b.st).join(' '));
});

test('a missing material is named once', () => {
  installSim({ stage: '2', reset: true });
  assert.equal(needName({ k: 'wood', m: 'wood' }, 8), 'wood');
  assert.equal(needName({ k: 'ingot', m: 'iron' }, 2), 'iron ingots');
});
