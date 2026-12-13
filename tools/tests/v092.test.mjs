// v0.9.2: long-play fixes. A lost limb keeps one settled wound (blows to a destroyed arm or leg piled up wounds that never
// heal: 40-70 on a year-old veteran, a long Health tab, a bigger save and mirror patch), and the warmth scan works out the
// outdoor temperature once (the same answer as per tile).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { damage, pruneLostPart, PART } from '../../js/game/people/health.js';
import { tempAt, outdoorTemp } from '../../js/game/world/terrain.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { stateHash } from '../../js/game/core/state.js';
import { W, H } from '../../js/game/core/grid.js';

installSim({ stage: '2' });

const settled = (part, kind = 'cut') => ({ part, kind, dmg: 4, bleed: 0, tended: 30, infected: 0, age: 9 * TICKS_PER_DAY, rolled: 1 });

test('a lost limb keeps its oldest wound and the ones that still matter; live parts keep all', () => {
  const s = foundColony({ seed: 'v092-wounds', name: 'Scarhold' });
  const c = s.col[0];
  c.hp.parts[PART.rarm] = 0;
  c.hp.parts[PART.lleg] = 10;
  c.hp.wounds = [];
  for (let k = 0; k < 30; k++) c.hp.wounds.push(settled(PART.rarm, k % 2 ? 'blunt' : 'cut'));
  c.hp.wounds.push({ ...settled(PART.rarm), tended: 0 });                // untended: pain and bleeding
  c.hp.wounds.push({ ...settled(PART.rarm), infected: 20, infx: 2000 }); // infected
  c.hp.wounds.push({ ...settled(PART.rarm), rolled: 0 });                // not yet rolled for infection
  c.hp.wounds.push({ ...settled(PART.rarm, 'fracture'), set: 0 });
  c.hp.wounds.push({ ...settled(PART.rarm, 'blunt'), ib: 1 });
  for (let k = 0; k < 3; k++) c.hp.wounds.push(settled(PART.lleg));
  const first = c.hp.wounds[0];
  pruneLostPart(c);
  const arm = c.hp.wounds.filter((w) => w.part === PART.rarm);
  assert.equal(arm.length, 6, 'the oldest settled wound plus the five that still matter');
  assert.equal(arm[0], first);
  assert.equal(c.hp.wounds.filter((w) => w.part === PART.lleg).length, 3, 'a part that still has HP keeps its wounds');
  const n = c.hp.wounds.length;
  pruneLostPart(c);
  assert.equal(c.hp.wounds.length, n, 'idempotent');
});

test('in play: blows to a lost arm do not pile up once tended, and a save round trip keeps the hash', () => {
  const s = foundColony({ seed: 'v092-play', name: 'Stumphold' });
  const c = s.col[0];
  c.hp.parts[PART.larm] = 0;
  c.hp.wounds = [settled(PART.larm)];
  for (let k = 0; k < 25; k++) { damage(s, c, PART.larm, 'cut', 3); const w = c.hp.wounds[c.hp.wounds.length - 1]; w.tended = 40; w.bleed = 0; w.rolled = 1; }
  assert.ok(c.hp.wounds.length >= 26);
  step(s, 40);   // two health steps for every colonist
  assert.equal(c.hp.wounds.filter((w) => w.part === PART.larm).length, 1);
  step(s, TICKS_PER_DAY / 4);
  const h = stateHash(s);
  assert.equal(stateHash(loadBlobSync(saveBlobSync(s))), h);
});

test('tempAt with the outdoor temperature passed in reads the same as without', () => {
  const s = foundColony({ seed: 'v092-temp', name: 'Chillhold' });
  step(s, 200);
  const out = outdoorTemp(s.tick, s);
  let n = 0;
  for (let i = 0; i < W * H; i += 37) { assert.equal(tempAt(s, i, out), tempAt(s, i)); n++; }
  assert.ok(n > 100);
});
