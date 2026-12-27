// tools/tests/fsim-fixes.test.mjs (F-sim, v0.6.0 hunt fixes): frost on lost limbs, the Hearth's coal fallback,
// the firewood aid on other levels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { damage, healStep, PART } from '../../js/game/people/health.js';
import { fuelKinds, ticksPerUnit, acceptsFuel } from '../../js/game/world/fuel.js';
import { bldById } from '../../js/game/core/state.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { addBuilding } from '../../js/game/core/apply.js';

installSim({ stage: '2' });

test('H-sys 4: a destroyed limb takes no new wounds, and healStep keeps one wound there at most', () => {
  const s = foundColony({ seed: 'fsim-frost', name: 'Frost Hold' });
  const c = s.col[0];
  c.hp.parts[PART.larm] = 0;
  const n0 = c.hp.wounds.length;
  for (let k = 0; k < 20; k++) damage(s, c, PART.larm, 'frost', 2);
  assert.equal(c.hp.wounds.length, n0);
  // an older save: dozens of frost wounds on the lost arm
  for (let k = 0; k < 30; k++) c.hp.wounds.push({ part: PART.larm, kind: 'frost', dmg: 1, bleed: 0, tended: 1, infected: 0, age: 0 });
  healStep(c);
  assert.ok(c.hp.wounds.filter((w) => w.part === PART.larm).length <= 1);
  assert.equal(c.hp.parts[PART.larm], 1, 'v0.12.0: frost alone took it, so it comes back');
  assert.ok(!c.hp.dead);
});

/** v0.6.2: no Hearth: a Great fire on the founding plaza, with fuel (as the bot builds first). */
const greatFire = (s) => { const p = centrePlaza(s), g = addBuilding(s, 'hearth', p.x, p.y, 0, null, { st: 'done', ...(p.z ? { z: p.z } : {}) }); g.fuel = 3 * TICKS_PER_DAY; return g; };

test('H-play 2: a Great fire takes charcoal and coal, after its own wood', () => {
  const s = foundColony({ seed: 'fsim-coal', name: 'Coal Hold' });
  const b = greatFire(s);
  assert.deepEqual(fuelKinds(b), ['wood', 'charcoal', 'coal']);
  assert.ok(acceptsFuel(s, b, 'coal'));
  assert.equal(ticksPerUnit(b, 'coal'), ticksPerUnit(b, 'charcoal'));
});

test('H-play 2: with no wood but coal in store, haulers keep a Great fire lit', () => {
  let s = foundColony({ seed: 'fsim-coal2', name: 'Coal Hold' });
  const gid = greatFire(s).id;
  for (const it of s.items) if (it && it.k === 'wood') it.k = 'coal';
  // no trees for the aid either: the hold must burn coal (the round trip rebuilds the item indexes)
  for (let i = 0; i < s.L.plant.length; i++) s.L.plant[i] = 0;
  s = loadBlobSync(saveBlobSync(s));
  for (let t = 0; t < 4 * TICKS_PER_DAY; t++) step(s);
  assert.ok(s.bld[gid].fuel > 0, 'the fire still burns on day 4');
  const coal = s.items.reduce((n, it) => n + (it && it.k === 'coal' ? it.n : 0), 0);
  assert.ok(coal < 300, 'coal was burnt');
});

test('H-play 2: the firewood aid marks trees on other levels when the centre level has none', async () => {
  const { firewoodMarks, centreOf: hearthOf } = await import('../../js/game/people/forage.js');
  const { idx, DESIG } = await import('../../js/game/core/grid.js');
  const { isTreeCode } = await import('../../js/game/world/defs.js');
  const s = foundColony({ seed: 'fsim-wood', name: 'Wood Hold', w: 128, d: 20 });
  s.colony.aid = { v: 1, foraged: 0 };
  const b = hearthOf(s), z0 = b.z | 0, plane = s.w * s.h;
  for (let i = z0 * plane; i < (z0 + 1) * plane; i++) if (isTreeCode(s.L.plant[i])) s.L.plant[i] = 0;
  let tree = 0; while (!isTreeCode(tree)) tree++;
  const zb = z0 - 2, i = idx(b.x + 3, b.y + 3, zb);
  s.L.plant[i] = tree;
  assert.ok(firewoodMarks(s) >= 1);
  assert.ok(s.L.desig[i] & DESIG.CHOP, 'the cave tree two levels down is marked');
});
