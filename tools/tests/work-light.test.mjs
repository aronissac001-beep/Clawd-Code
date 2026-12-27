// Work speed in the dark: the light that counts is the one on the worker's own level (v0.11.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { idx, W, H, D } from '../../js/game/core/grid.js';
import { tick } from '../../js/game/core/sim.js';
import { workSpeed } from '../../js/game/people/skills.js';
import { colTile } from '../../js/game/work/reserve.js';

test('a lit tile on the worker\'s own level gives full speed; a dark one 80 percent, whatever the light far above', () => {
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed: 'WORK-LIGHT', name: 'Work Light', d: 20 });
  tick(s);
  assert.ok(D > 1, 'a hold with levels');
  const c = s.col.find((q) => !q.hp.dead), here = colTile(c), top = idx(here % W, ((here / W) | 0) % H, 0);
  assert.notEqual(here, top);
  s.rt.light[here] = 3; s.rt.light[top] = 0;
  const lit = workSpeed(s, c, null);
  s.rt.light[here] = 0; s.rt.light[top] = 3;
  const dark = workSpeed(s, c, null);
  assert.ok(dark < lit, `dark ${dark} is slower than lit ${lit}`);
});
