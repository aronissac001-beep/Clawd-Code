// Animals in a fortress hold (D > 1; W4 gate fix). The animals giver measured reach, distance and the walk goal from
// animTile (the level-0 tile) and compared the colonist's voxel index as if it were a plane index, so at D > 1 no
// colonist could reach a beast: nothing was tamed, milked, shorn, culled or hunted, and a manhunter never bit.
// These cases put the herd and the colonist on the surface of a small 32 x 32 x 5 hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW } from '../../js/game/core/grid.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as aspawn from '../../js/game/animals/spawn.js';
import * as pens from '../../js/game/animals/pens.js';
import * as manhunter from '../../js/game/animals/manhunter.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';

const Z = 4;
function hold(seed) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: Z, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) s.L.terrain[idx(x, y, Z)] = TER.GRASS;
  s.L.fog.fill(255);
  s.tick = 8 * TICKS_PER_HOUR;
  initRuntime(s);
  const hb = addBuilding(s, 'hearth', 4, 4, 0, null, { st: 'done', z: Z, fuel: 5000 });   // a Great fire
  setHoldCentre(s, 5, 5, Z);   // v0.6.2: the hold centre (was the Hearth's middle)
  aspawn.herdRec(s).seeded = 1;   // no wild arrivals
  initRuntime(s);
  const c = newColonist(s.next.col++, { name: 'Drover', x: ctrW(8), y: ctrW(8), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = WORK_IDS[k] === 'animals' ? 1 : 0;
  c.custom = true;
  s.col.push(c);
  return { s, c };
}

test('a herder culls a grown beast from an overfull pen on the surface of a 3D hold', () => {
  const { s } = hold('A3D-CULL');
  const z = applyCommand(s, { t: 'zone', op: 'new', type: 'pen', rect: { x0: 16, y0: 16, x1: 19, y1: 19, z: Z } });
  assert.ok(z.ok, 'pen made');
  for (let k = 0; k < 5; k++) {
    const g = aspawn.spawnAnimal(s, 'goat', 16 + (k % 4), 16 + ((k / 4) | 0), { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
    assert.ok(pens.assignPen(s, g, z.zoneId));
  }
  const r = pens.penRoom(s, z.zoneId);
  assert.ok(r.used > r.cap, `overfull (${r.used} > ${r.cap})`);
  const n0 = s.anim.length;
  for (let h = 0; h < 24 && s.anim.length === n0; h++) step(s, TICKS_PER_HOUR);
  assert.ok(s.anim.length < n0, 'a goat was culled within a day');
});

test('a manhunter beside a colonist on its level bites; one a level below does not', () => {
  const { s, c } = hold('A3D-BITE');
  const wolf = aspawn.spawnAnimal(s, 'wolf', 9, 8, { z: Z, age: 5 * TICKS_PER_DAY });
  manhunter.enrage(s, wolf, c.id);
  const hp0 = JSON.stringify(c.hp);
  for (let t = 0; t < TICKS_PER_HOUR && JSON.stringify(c.hp) === hp0; t += 5) step(s, 5);
  assert.notEqual(JSON.stringify(c.hp), hp0, 'bitten on the same level');
  const { s: s2, c: c2 } = hold('A3D-BITE2');
  c2.z = Z - 1;   // in the rock below (a test placement): x and y beside the wolf, another level
  const w2 = aspawn.spawnAnimal(s2, 'wolf', 9, 8, { z: Z, age: 5 * TICKS_PER_DAY });
  manhunter.enrage(s2, w2, c2.id);
  const hp1 = JSON.stringify(c2.hp);
  for (let t = 0; t < 600; t += 5) { step(s2, 5); w2.x = ctrW(9); w2.y = ctrW(8); w2.z = Z; }
  assert.equal(JSON.stringify(c2.hp), hp1, 'no bite through the floor');
});
void TICKS_PER_DAY;
