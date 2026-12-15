import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { checkPlace, addBuilding } from '../../js/game/core/apply.js';
import { all, hasFlag } from '../../js/game/core/content.js';
import { step } from '../../js/game/core/sim.js';
test('floor under furniture', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'FLR', name: 'T' });
  const floors = all('structure').filter((d) => hasFlag(d, 'floor')).map((d) => d.id);
  const wall = all('structure').find((d) => hasFlag(d, 'wall') && !(d.size && d.size[0] * d.size[1] > 1)).id;
  const furn = all('structure').find((d) => d.id === 'table' || d.id === 'bed') .id;
  // find an open buildable tile near centre
  const c = s.colony.centre; let spot = null;
  for (let r = 3; r < 30 && !spot; r++) for (let dx = -r; dx <= r && !spot; dx++) { const x = c.x + dx, y = c.y + r; if (!checkPlace(s, furn, x, y, 0) && !checkPlace(s, wall, x + 3, y, 0) && !checkPlace(s, wall, x+3,y,0)) spot = [x, y]; }
  assert.ok(spot);
  const [x, y] = spot;
  const fb = addBuilding(s, furn, x, y, 0, null, { st: 'done' });
  const wb = addBuilding(s, wall, x + 3, y, 0, null, { st: 'done' });
  const fl = floors.find((f) => !checkPlace(s, f, x - 2, y, 0)) || floors[0];
  assert.equal(checkPlace(s, fl, x, y, 0), null, 'floor allowed under furniture');
  assert.notEqual(checkPlace(s, fl, wb.x, wb.y, 0), null, 'floor refused under a wall');
  const i = s.rt.occ.indexOf(fb.id);
  const fp = addBuilding(s, fl, x, y, 0);
  assert.equal(s.rt.occ[i], fb.id, 'the furniture keeps its tile');
  assert.notEqual(checkPlace(s, fl, x, y, 0), null, 'no second floor plan on top');
  // colonists build it: the floor is laid under the bed and the bed stays
  for (let k = 0; k < 40 && s.bld[fp.id] && s.bld[fp.id] === fp; k++) step(s, 600);
  assert.ok(s.L.floor[i] > 0, 'the floor was laid under the bed');
  assert.equal(s.rt.occ[i], fb.id, 'the bed still stands there');
  void wb;
});
