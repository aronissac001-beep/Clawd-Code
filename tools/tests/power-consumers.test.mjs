// C8.3 (EMBERCROWN-CITY.md 8.2, 8.4, 12.9): power consumers. Oracle: a bench's work speed = base x (100 + power share x
// row pct) / 100 for the trip hammer, powered bellows, millstone drive and powered saw; a bench outside every network
// (unpowered, or only near an old water wheel) works at exactly its base speed, so old saves hash as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWER, powerNets } from '../../js/game/world/power.js';
import { benchWorkSpeed, powerWorkPct, cityWorkSpeed } from '../../js/game/work/toils.js';
import { BILL_HOOKS, cityWorkSpeed as billSpeed } from '../../js/game/work/bills.js';

function bare(parts) {
  const s = { tick: 0, bld: [], col: [] };
  for (const [def, x, y, z, rot] of parts) s.bld.push({ id: s.bld.length, def, x, y, z, rot, st: 'done' });
  return s;
}
const craft = (b, sk = 'smithing') => ({ t: 'craft', b, n: 10, sk });
const expect = (base, pct) => Math.max(1, Math.floor((base * (100 + pct)) / 100));

test('bills and workplaces read the power drive through the speed hook', () => {
  assert.equal(BILL_HOOKS.speed, benchWorkSpeed);
  const s = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['triphammer', 3, 2, 0, 0], ['forge', 4, 2, 0, 0]]);
  assert.equal(billSpeed(s, craft(3), 100), 130, 'bills.js craft and givers/craft.js shift');
  assert.equal(billSpeed(s, { t: 'shift', b: 3, sk: null }, 100), 130);
});

test('trip hammer at full power: +30 x share; overload slows pro rata', () => {
  // wheel 10 against a trip hammer 8: share 100
  const s = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['triphammer', 3, 2, 0, 0], ['forge', 4, 2, 0, 0]]);
  assert.equal(powerNets(s).nets[0].share, 100);
  assert.equal(powerWorkPct(s, craft(3)), POWER.triphammer.pct);
  for (const base of [37, 100, 163, 250]) assert.equal(benchWorkSpeed(s, craft(3), base), expect(base, 30));
  // add powered bellows on the shaft (a gearbox below the hammer row): use 12 against make 10: share 83
  const o = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['gearbox', 3, 2, 0, 0], ['triphammer', 4, 2, 0, 0],
    ['poweredbellows', 3, 3, 0, 0], ['forge', 4, 3, 0, 0]]);
  const n = powerNets(o).nets[0];
  assert.equal(n.use, 12); assert.equal(n.share, 83);
  const pct = Math.floor((30 * 83) / 100) + Math.floor((20 * 83) / 100);
  assert.equal(powerWorkPct(o, craft(5)), pct);
  assert.equal(benchWorkSpeed(o, craft(5), 100), expect(100, pct));
});

test('millstone drive and powered saw: +100 x share', () => {
  // wheel 10 against millstone 6 + saw 6 = 12: share 83
  const s = bare([['waterwheel', 0, 2, 0, 0], ['gearbox', 2, 2, 0, 0], ['millstonedrive', 3, 2, 0, 0], ['axle', 2, 3, 0, 0],
    ['powersaw', 2, 4, 0, 0], ['carpenter', 2, 5, 0, 0]]);
  const n = powerNets(s).nets[0];
  assert.equal(n.use, 12); assert.equal(n.share, 83);
  assert.equal(benchWorkSpeed(s, craft(2, 'cooking'), 100), 183, 'the millstone drive serves itself');
  assert.equal(benchWorkSpeed(s, craft(5, 'crafting'), 120), expect(120, 83), 'the carpenter beside the saw');
  // the saw alone on the wheel: full share, planks x2
  const f = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['powersaw', 3, 2, 0, 0], ['carpenter', 3, 3, 0, 0]]);
  assert.equal(benchWorkSpeed(f, craft(3, 'crafting'), 100), 200);
});

test('unpowered = base: no network, the old wheel row, a dry network, non-bench toils', () => {
  // a hammer beside a forge with no shaft (machines link only through a carrier), and a forge 2 tiles from a wheel
  const s = bare([['waterwheel', 0, 0, 0, 0], ['triphammer', 3, 0, 0, 0], ['forge', 4, 0, 0, 0]]);
  assert.equal(powerNets(s).nets.length, 0);
  for (const base of [1, 77, 100, 240]) assert.equal(benchWorkSpeed(s, craft(2), base), cityWorkSpeed(s, craft(2), base));
  assert.equal(benchWorkSpeed(s, craft(2), 100), 100, 'the old 25 % wheel row never touched work speed');
  // a network with no source: share 0
  const d = bare([['axle', 2, 2, 0, 1], ['triphammer', 3, 2, 0, 0], ['forge', 4, 2, 0, 0]]);
  assert.equal(powerNets(d).nets[0].share, 0);
  assert.equal(benchWorkSpeed(d, craft(2), 100), 100);
  // a powered forge, but a toil that is no bench toil (building, hauling) or a bench under construction
  const p = bare([['waterwheel', 0, 2, 0, 0], ['axle', 2, 2, 0, 1], ['triphammer', 3, 2, 0, 0], ['forge', 4, 2, 0, 0]]);
  assert.equal(benchWorkSpeed(p, { t: 'work', b: 3, sk: 'construction', n: 5 }, 100), 100);
  assert.equal(benchWorkSpeed(p, { t: 'craft', n: 5 }, 100), 100);
  p.bld[3].st = 'plan';
  assert.equal(benchWorkSpeed(p, craft(3), 100), 100);
  assert.equal(benchWorkSpeed(p, craft(3), 0), 0, 'no speed stays no speed');
});
