// v0.8 FARM (docs/FEATURES-v08.md F5): crop seasons, fertility and fertiliser, irrigation, pets, pack mules, plough
// oxen, Breed / cap per pen (flag FARM2, forced on per test with world/plants.js setFarm2 and back after), save
// round-trips and the flag-off guarantee. Small 32 x 32 x 5 holds with a grass surface (as animals3d.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW } from '../../js/game/core/grid.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { plantCode } from '../../js/game/world/defs.js';
import * as P from '../../js/game/world/plants.js';
import * as aspawn from '../../js/game/animals/spawn.js';
import * as pens from '../../js/game/animals/pens.js';
import * as roles from '../../js/game/animals/roles.js';
import { breedingSystem } from '../../js/game/animals/breeding.js';
import { capUnits, completeBuilding } from '../../js/game/work/construct.js';
import { GROW_GIVER } from '../../js/game/work/givers/grow.js';
import { spawn } from '../../js/game/work/items.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { validate } from '../../js/data/schema.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { FARM2 as FLAG } from '../../js/game/core/flags.js';
import { FARM2, FARM2_CROPS } from '../../js/data/farm2.js';

const Z = 4;
const on = (fn) => { P.setFarm2(true); try { return fn(); } finally { P.setFarm2(null); } };
function hold(seed, work = 'grow') {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: Z, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) s.L.terrain[idx(x, y, Z)] = TER.GRASS;
  s.L.fog.fill(255);
  s.tick = 8 * TICKS_PER_HOUR;
  initRuntime(s);
  addBuilding(s, 'hearth', 4, 4, 0, null, { st: 'done', z: Z, fuel: 5000 });
  setHoldCentre(s, 5, 5, Z);
  aspawn.herdRec(s).seeded = 1;   // no wild arrivals
  initRuntime(s);
  const c = newColonist(s.next.col++, { name: 'Tamsin Reed', x: ctrW(8), y: ctrW(8), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = WORK_IDS[k] === work ? 1 : 0;
  c.sched.fill(1);
  c.custom = true;
  s.col.push(c);
  return { s, c };
}
const growZone = (s, x0 = 14, y0 = 14, x1 = 17, y1 = 17) => {
  const r = applyCommand(s, { t: 'zone', op: 'new', type: 'grow', rect: { x0, y0, x1, y1, z: Z } });
  assert.ok(r.ok, 'grow zone made');
  return r.zoneId;
};
const atSeason = (s, k) => { s.tick = k * DAYS_PER_SEASON * TICKS_PER_DAY + 8 * TICKS_PER_HOUR; };

test('FARM data: validates; the flag is on since v0.8.1; the new crops are rows of plants.js and are not sown with it off', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(FLAG, true, 'on since v0.8.1 (W2-SHIP)');
  for (const id of FARM2_CROPS) assert.ok(plantCode(id) > 0, id);
  assert.ok(CONTENT.get('item', 'fertiliser') && CONTENT.get('recipe', 'make_fertiliser'));
  assert.ok(CONTENT.get('structure', 'compost').workbench, 'the compost heap is a workbench');
  P.setFarm2(false);
  try {
    const { s } = hold('FARM-OFF');
    growZone(s);
    atSeason(s, 1);
    const i = idx(15, 15, Z);
    assert.equal(P.canSow(s, i, plantCode('sunbarley')), 'not a sown plant');
    assert.equal(P.canSow(s, i, plantCode('hearthroot')), null);
  } finally { P.setFarm2(null); }
});

test('a crop is not sown out of its season (FARM2 on); the zone rests and the window is known', () => on(() => {
  const { s } = hold('FARM-SEASON');
  growZone(s);
  const i = idx(15, 15, Z), sb = plantCode('sunbarley');
  atSeason(s, 0);
  assert.equal(P.canSow(s, i, sb), 'out of season', 'sunbarley waits for Highsun');
  assert.equal(P.nextWindow(CONTENT.get('plant', 'sunbarley'), 0), 1);
  assert.equal(P.inWindow(CONTENT.get('plant', 'grain'), 3), false, 'an old crop takes its window from farm2.js');
  atSeason(s, 1);
  const why = P.canSow(s, i, sb);
  assert.ok(why === null || why === 'too cold to sow', `in season: ${why}`);
  assert.equal(P.canSow(s, i, plantCode('marsh_rice')), 'it needs irrigated ground');
  assert.equal(P.canSow(s, i, plantCode('emberpepper')), 'it grows only on the ember layer');
}));

test('fertility falls with each harvest and rises with fertiliser a grower spreads; yield follows it', () => on(() => {
  const { s, c } = hold('FARM-FERT');
  const zid = growZone(s);
  const r = P.zoneFarm(s, zid);
  assert.equal(r.fert, FARM2.fertStart);
  const i = idx(15, 15, Z);
  // v0.8.1 (W2-SHIP): one harvest of the zone is as many tile reaps as the zone has tiles (r.n), not one per tile
  assert.equal(r.n, 16, 'a 4 x 4 zone');
  const n1 = P.farmHarvest(s, i, 100);
  assert.equal(r.fert, FARM2.fertStart, 'one tile reaped: the field is not yet spent');
  for (let k = 1; k < r.n; k++) P.farmHarvest(s, i, 100);
  assert.equal(r.fert, FARM2.fertStart - FARM2.fertHarvest, 'a whole harvest of the zone');
  for (let k = 0; k < 10 * r.n; k++) P.farmHarvest(s, i, 100);
  assert.equal(r.fert, 0, 'never below 0');
  const n0 = P.farmHarvest(s, i, 100);
  assert.ok(n0 < n1, `a spent field yields less (${n0} < ${n1})`);
  assert.equal(P.fertWanted(s, zid), Math.ceil(100 / FARM2.fertAdd));
  // a grower brings fertiliser from the ground
  spawn(s, 'fertiliser', null, 0, 6, 9, 9, { z: Z });
  assert.equal(c.prio[WORK_IDS.indexOf('grow')], 1);
  for (let h = 0; h < 12 && r.fert === 0; h++) step(s, TICKS_PER_HOUR);
  assert.ok(r.fert >= FARM2.fertAdd, `fertilised (fert ${r.fert})`);
  assert.ok(r.fert <= FARM2.fertMax);
}));

test('tiles within 3 of water are irrigated (checked once a day) and yield a quarter more', () => on(() => {
  const { s } = hold('FARM-IRR');
  const zid = growZone(s, 14, 14, 21, 14);
  for (let y = 15; y <= 16; y++) s.L.terrain[idx(14, y, Z)] = TER.SHALLOW;   // a pool under the west end
  const r = P.zoneFarm(s, zid);
  assert.ok(r.irr > 0 && r.irr < 8, `some tiles irrigated (${r.irr})`);
  const wet = idx(14, 14, Z), dry = idx(21, 14, Z);
  assert.equal(P.farmIrrigated(s, wet), true);
  assert.equal(P.farmIrrigated(s, dry), false);
  let a = 0, b = 0;
  for (let k = 0; k < 20; k++) { r.fert = 60; a += P.farmHarvest(s, wet, 40); r.fert = 60; b += P.farmHarvest(s, dry, 40); }
  assert.ok(a > b && Math.abs(a / b - 1.25) < 0.06, `irrigated ${a} vs ${b}`);
  // the daily pass: at hour zoneId % 24 the cache follows the water
  s.L.terrain[idx(14, 15, Z)] = TER.GRASS; s.L.terrain[idx(14, 16, Z)] = TER.GRASS;
  const d0 = r.d;
  for (let h = 0; h < 25; h++) step(s, TICKS_PER_HOUR);
  assert.ok(r.d > d0 && r.irr === 0, `rechecked (irr ${r.irr})`);
}));

test('a pet: the owner is glad of it nearby, grieves when it dies; a dog barks at a foe it sees', () => on(() => {
  const { s, c } = hold('FARM-PET');
  const dog = aspawn.spawnAnimal(s, 'dog', 9, 8, { tame: true, age: 5 * TICKS_PER_DAY, z: Z, name: 'Bramble' });
  const goat = aspawn.spawnAnimal(s, 'goat', 10, 8, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
  assert.equal(applyCommand(s, { t: 'animalRole', animal: goat.id, role: 'pet', col: c.id }).ok, false, 'a goat is not a pet');
  assert.ok(applyCommand(s, { t: 'animalRole', animal: dog.id, role: 'pet', col: c.id }).ok);
  assert.equal(roles.roleOf(s, dog), 'pet');
  assert.equal(dog.owner, c.id);
  for (let h = 0; h < 2; h++) step(s, TICKS_PER_HOUR);
  assert.ok(c.thoughts.some((t) => t[0] === 'pet_near'), 'My pet is close by');
  aspawn.removeAnimal(s, dog);
  step(s, TICKS_PER_HOUR);
  assert.ok(c.thoughts.some((t) => t[0] === 'pet_died'), 'My pet died');
  assert.equal(roles.roleRec(s, dog.id), null);
  assert.ok(s.chron.some((e) => e[2] === 'chron_pet_died'));
  // a guard dog sees a wolf 6 tiles off (no sighting before it is seen: a wolf 20 tiles off is not barked at)
  const g = aspawn.spawnAnimal(s, 'dog', 5, 5, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
  assert.ok(applyCommand(s, { t: 'animalRole', animal: g.id, role: 'guard' }).ok);
  s.foes.push({ id: 77, kind: 'wolf', raid: null, x: ctrW(28), y: ctrW(28), z: Z, hp: { hp: 10, max: 10 }, target: null, nem: null, job: null, path: null, st: null });
  for (let t = 0; t < 40; t++) { step(s); g.x = ctrW(5); g.y = ctrW(5); }
  assert.ok(!s.chron.some((e) => e[2] === 'chron_dog_bark'), 'not seen, not barked at');
  s.foes[0].x = ctrW(11); s.foes[0].y = ctrW(9);
  for (let t = 0; t < 40; t++) { step(s); g.x = ctrW(5); g.y = ctrW(5); }
  assert.ok(s.chron.some((e) => e[2] === 'chron_dog_bark'), 'barked');
}));

test('a tame cat in a room slows the rot of the food there by a fifth', () => on(() => {
  const ages = (cat) => {
    const { s } = hold('FARM-CAT' + cat);
    for (let x = 10; x <= 16; x++) for (let y = 10; y <= 16; y++) {
      if (x !== 10 && y !== 10 && x !== 16 && y !== 16) continue;
      const w = addBuilding(s, x === 13 && y === 16 ? 'door' : 'wall', x, y, 0, x === 13 && y === 16 ? null : 'granite', { z: Z });
      completeBuilding(s, w);
    }
    step(s, 3);
    const it = spawn(s, 'greens', null, 0, 10, 12, 12, { z: Z });
    if (cat) aspawn.spawnAnimal(s, 'cat', 14, 14, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
    for (let t = 0; t < 3000; t++) { step(s); const k = s.anim.find((a) => a.kind === 'cat'); if (k) { k.x = ctrW(14); k.y = ctrW(14); } }
    assert.ok(s.rt.room[idx(12, 12, Z)] > 0, 'a room');
    return (s.items[typeof it === 'number' ? it : it.id] || {}).age | 0;
  };
  const a0 = ages(false), a1 = ages(true);
  assert.ok(a0 > 0 && a1 < a0 && Math.abs(a1 / a0 - 0.8) < 0.05, `aged ${a1} with a cat, ${a0} without`);
}));

test('a hauler with a pack mule carries three times as much', () => on(() => {
  const { s, c } = hold('FARM-MULE', 'haul');
  const base = capUnits(c, 'block');   // mass 1: units = the mass cap
  const mule = aspawn.spawnAnimal(s, 'mule', 9, 8, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
  assert.ok(applyCommand(s, { t: 'animalRole', animal: mule.id, role: 'pack', col: c.id }).ok);
  assert.equal(c.gear.pack, mule.id);
  assert.equal(capUnits(c, 'block'), Math.floor((base * FARM2.mulePct) / 100), 'x3');
  assert.ok(applyCommand(s, { t: 'animalRole', animal: mule.id, role: 'none' }).ok);
  assert.equal(c.gear.pack, undefined);
  assert.equal(capUnits(c, 'block'), base);
  P.setFarm2(false);
  assert.equal(applyCommand(s, { t: 'animalRole', animal: mule.id, role: 'pack', col: c.id }).ok, false, 'refused with FARM2 off');
}));

test('a plough ox makes its zone sow faster; pets and working animals leave the pen', () => on(() => {
  const { s, c } = hold('FARM-OX');
  const zid = growZone(s);
  const ti = idx(15, 15, Z), sowN = () => GROW_GIVER.make(s, c, { i: ti, what: 'sow', stand: ti }).job.toils.find((x) => x.t === 'work').n;
  const n0 = sowN();
  const ox = aspawn.spawnAnimal(s, 'ox', 9, 8, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
  assert.ok(applyCommand(s, { t: 'animalRole', animal: ox.id, role: 'plough' }).ok);
  assert.equal(roles.roleRec(s, ox.id).z, zid);
  assert.equal(roles.ploughOf(s, zid), ox);
  assert.equal(ox.pen, null);
  assert.equal(sowN(), Math.floor((n0 * 100) / FARM2.oxSowPct), 'sows at 140 %');
}));

test('breeding: No breeding stops births; a cap stops them at the cap', () => on(() => {
  const births = (breed, cap) => {
    const { s } = hold('FARM-BREED-' + breed + cap, 'animals');
    const pen = applyCommand(s, { t: 'zone', op: 'new', type: 'pen', rect: { x0: 16, y0: 16, x1: 25, y1: 25, z: Z } }).zoneId;
    for (let k = 0; k < 4; k++) { const g = aspawn.spawnAnimal(s, 'goat', 16 + k, 16, { tame: true, age: 5 * TICKS_PER_DAY, z: Z }); pens.assignPen(s, g, pen); }
    if (breed !== null) assert.ok(applyCommand(s, { t: 'penCfg', zoneId: pen, breed, cap }).ok);
    const n0 = s.anim.length;
    for (let d = 1; d <= 12; d++) { s.tick = d * TICKS_PER_DAY; breedingSystem(s); }
    return s.anim.length - n0;
  };
  assert.ok(births(null, 0) > 0, 'Breed (the default) gives births');
  assert.equal(births(false, 0), 0, 'No breeding');
  assert.equal(births(true, 4), 0, 'at the cap');
  const some = births(true, 6);
  assert.ok(some > 0 && some <= 2, `up to the cap (${some})`);
}));

test('save and reload: the farm record round-trips and the hash holds', () => on(() => {
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed: 'FARM-SAVE', name: 'Farm Hold' }), c = s.col[0];
  const ce = s.colony.centre;
  const r = applyCommand(s, { t: 'zone', op: 'new', type: 'grow', rect: { x0: ce.x + 6, y0: ce.y + 6, x1: ce.x + 9, y1: ce.y + 9 } });
  assert.ok(r.ok, r.reason);
  const zid = r.zoneId;
  P.zoneFarm(s, zid).fert = 37;
  const dog = aspawn.spawnAnimal(s, 'dog', ce.x + 2, ce.y + 2, { tame: true, age: 5 * TICKS_PER_DAY });
  assert.ok(applyCommand(s, { t: 'animalRole', animal: dog.id, role: 'pet', col: c.id }).ok);
  step(s, 300);
  const h = stateHash(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), h);
  assert.equal(s2.colony.farm.z[String(zid)].fert, 37);
  step(s, 600); step(s2, 600);
  assert.equal(stateHash(s2), stateHash(s), 'continues the same');
}));

test('FARM2 off: no record, no role, nothing sown differently (the legacy-hash rule)', () => {
  P.setFarm2(false);
  try {
    const run = () => {
      const { s, c } = hold('FARM-LEGACY');
      growZone(s);
      const dog = aspawn.spawnAnimal(s, 'dog', 9, 8, { tame: true, age: 5 * TICKS_PER_DAY, z: Z });
      applyCommand(s, { t: 'animalRole', animal: dog.id, role: 'pet', col: c.id });
      applyCommand(s, { t: 'penCfg', zoneId: 1, breed: false });
      for (let h = 0; h < 30; h++) step(s, TICKS_PER_HOUR);
      return s;
    };
    const s = run();
    assert.equal(s.colony.farm, undefined, 'no farm record');
    assert.ok(s.col.every((c) => !c.gear || c.gear.pack === undefined));
    assert.equal(stateHash(run()), stateHash(s), 'deterministic');
  } finally { P.setFarm2(null); }
});
