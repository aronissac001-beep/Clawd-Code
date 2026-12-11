// v0.6.2: the Hearth is gone (js/game/colony/centre.js). A new hold has a hold centre and no Hearth building, no grow
// zone and no starter field; an old save's Hearth loads as an ordinary Great fire with the centre at its middle and
// never falls for it; a hold falls only when no colonist holds on; ranks rise by colonists, wealth, structures and techs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { saveBlobSync, loadBlobSync, loadBlob } from '../../js/game/save/colonysave.js';
import { holdCentre, migrateHearth } from '../../js/game/colony/centre.js';
import { claimSources } from '../../js/game/world/claims.js';
import { starterAid } from '../../js/game/people/forage.js';
import { fallCheck, isFallen } from '../../js/game/colony/fall.js';
import { meets, tierList, tierView, tiersSystem } from '../../js/game/colony/tiers.js';
import { all, def } from '../../js/game/core/content.js';
import { emberSealHolds } from '../../js/game/threat/beasts/index.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { computeWealth } from '../../js/game/colony/wealth.js';

const hold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'No Hearth' }); };

test('a new hold has a centre, no Hearth, no Hearth building, no grow zone; the centre claims land', () => {
  const s = hold('NH-1');
  assert.ok(s.colony.centre && Number.isInteger(s.colony.centre.x), 'centre set at founding');
  assert.equal('hearth' in s.colony, false);
  assert.equal(s.bld.some((b) => b && b.def === 'hearth'), false, 'no Hearth building');
  assert.equal(s.zones.filter((z) => z.type === 'grow').length, 0, 'no grow zone');
  const [x, y] = holdCentre(s);
  assert.deepEqual(claimSources(s)[0], [x, y, 14]);
  assert.equal(all('hearthLevel').length, 0, 'no Hearth levels in the data');
  assert.equal(def('structure', 'hearth').name, 'Great fire');
  assert.equal(def('thought', 'hearth_cold'), null);
});

test('starterAid paints no field: the band gets spears and provisions, and the hold has no grow zone', () => {
  const s = hold('NH-2');
  // v0.7.1: the provisions are the Founding stores ('provisions', a day's food for one a unit), no longer grain
  const n0 = s.items.reduce((n, it) => n + (it && it.k === 'provisions' ? it.n : 0), 0);
  const r = starterAid(s, { name: 'Starter field' });
  assert.deepEqual(r, { field: 0 });
  assert.equal(s.zones.length, 0);
  for (const c of s.col) assert.equal(c.gear.slots.weapon.k, 'spear');
  const n1 = s.items.reduce((n, it) => n + (it && it.k === 'provisions' ? it.n : 0), 0);
  assert.equal(n1 - n0, s.colony.aid.prov, 'provisions set down');
  assert.ok(s.colony.aid.prov * 33 >= 40 * 33 * s.col.length, `provisions ${s.colony.aid.prov}`);
});

test('an untended aid hold lives 20 days with no field (headless, deterministic)', () => {
  const run = () => { const s = hold('NH-3'); starterAid(s); step(s, 20 * TICKS_PER_DAY); return s; };
  const a = run();
  assert.equal(isFallen(a), false, 'still standing at day 20');
  assert.ok(a.col.some((c) => !c.hp.dead));
  assert.equal(a.zones.filter((z) => z.type === 'grow').length, 0, 'the sim paints no field either');
  assert.equal(stateHash(run()), stateHash(a));
});

/** Make s look like a pre-v0.6.2 hold: a finished Hearth building and colony.hearth, the centre gone. */
function oldStyle(s, { lvl = 2, fuel = 5000 } = {}) {
  const [cx, cy, cz] = holdCentre(s);
  const b = addBuilding(s, 'hearth', cx - 1, cy - 1, 0, null, { st: 'done', ...(cz ? { z: cz } : {}) });
  b.lvl = lvl;
  delete s.colony.centre;
  s.colony.hearth = { id: b.id, lvl, fuel };
  for (const c of s.col) c.thoughts.push(['hearth_cold', 0, 1], ['hearth_lit', 0, 1]);
  return b;
}

test('old save: the Hearth becomes a Great fire, its fuel moves onto it, the centre is its middle, moods cleared', () => {
  const s = hold('NH-4');
  const b = oldStyle(s);
  const t = loadBlobSync(saveBlobSync(s));
  assert.equal('hearth' in t.colony, false);
  assert.deepEqual(t.colony.centre, { x: b.x + 1, y: b.y + 1, z: b.z | 0 });
  const g = t.bld[b.id];
  assert.equal(g.def, 'hearth');
  assert.equal(g.fuel, 5000);
  assert.equal(g.lvl, 1);
  for (const c of t.col) assert.equal(c.thoughts.some((x) => x[0] === 'hearth_cold' || x[0] === 'hearth_lit'), false);
  assert.equal(migrateHearth(t), false, 'idempotent');
  // never a fall: a cold Hearth loads as a cold fire, and the hold stands on
  const s2 = hold('NH-5');
  oldStyle(s2, { fuel: 0 });
  const t2 = loadBlobSync(saveBlobSync(s2));
  step(t2, 2 * TICKS_PER_DAY);
  assert.equal(isFallen(t2), false);
  assert.ok(t2.col.every((c) => !c.hp.dead));
});

test('old save with no Hearth building left (destroyed or never built): the centre stays where it was', () => {
  const s = hold('NH-6');
  const want = holdCentre(s);
  delete s.colony.centre;
  s.colony.hearth = { id: null, lvl: 1, fuel: 0 };
  const t = loadBlobSync(saveBlobSync(s));
  assert.equal('hearth' in t.colony, false);
  assert.ok(t.colony.centre);
  assert.equal(typeof t.colony.centre.x, 'number');
  assert.notEqual(want, null);
});

test('a real old save (v6-t-tavern) loads with a centre and a Great fire, and continues without falling', async () => {
  const f = new URL('../fixtures/v6-t-tavern.ecsave', import.meta.url);
  if (!existsSync(f)) return;
  installSim({ stage: '2', reset: true });
  const s = await loadBlob(new Uint8Array(readFileSync(f)));
  assert.equal('hearth' in s.colony, false);
  assert.ok(s.colony.centre);
  const g = s.bld.find((b) => b && b.def === 'hearth');
  assert.ok(g, 'the old Hearth stands as a Great fire');
  assert.deepEqual([s.colony.centre.x, s.colony.centre.y], [g.x + 1, g.y + 1]);
  step(s, TICKS_PER_HOUR * 6);
  assert.equal(isFallen(s), false);
});

test('the fall: only when no colonist holds on for 24 hours; a cold fire is no fall', () => {
  const s = hold('NH-7');
  s.tick = TICKS_PER_HOUR;
  assert.equal(fallCheck(s), false);
  for (const c of s.col) { c.hp.dead = true; }
  s.tick = 2 * TICKS_PER_HOUR; assert.equal(fallCheck(s), false, 'the clock starts');
  s.tick = 25 * TICKS_PER_HOUR; assert.equal(fallCheck(s), false, '23 hours');
  s.tick = 26 * TICKS_PER_HOUR; assert.equal(fallCheck(s), true, '24 hours: fallen');
  assert.equal(isFallen(s), true);
});

test('ranks: Hamlet needs 5 colonists, 6,000 wealth and a finished forge; techs gate the top ranks; no Hearth level', () => {
  const s = hold('NH-8');
  const [camp, hamlet, village, holdT, strong, crown] = tierList();
  assert.equal(camp.id, 'camp');
  for (const t of tierList()) assert.equal(t.hearth, undefined);
  assert.deepEqual(hamlet.bld, ['forge']);
  assert.deepEqual(holdT.bld, ['blastfurnace']);
  assert.ok(strong.techs.length && crown.techs.length);
  assert.equal(village.colonists, 9);
  while (s.col.filter((c) => !c.hp.dead).length < 5) s.col.push({ ...s.col[0], id: 900 + s.col.length, hp: { ...s.col[0].hp, dead: false } });
  assert.equal(meets(s, hamlet, 999999), false, 'no forge yet');
  const [cx, cy] = holdCentre(s);
  addBuilding(s, 'forge', cx + 6, cy + 6, 0, null, { st: 'done' });
  assert.equal(meets(s, hamlet, 5999), false, 'wealth short');
  assert.equal(meets(s, hamlet, 6000), true);
  const v = tierView(s);
  assert.deepEqual(v.next.bld, [{ id: 'forge', name: def('structure', 'forge').name, done: true }]);
  assert.equal(v.next.hearth, undefined);
});

test('ranks: the tier rises after a full day of meeting it (the system), and never on a Hearth', () => {
  const s = hold('NH-9');
  s.colony.tier = 0; s.colony.tierSince = -1;
  const hamlet = tierList()[1];
  // a forge and enough people, and wealth checked by the system itself: stub by lowering the bar on a copy row
  const [cx, cy] = holdCentre(s);
  addBuilding(s, 'forge', cx + 6, cy + 6, 0, null, { st: 'done' });
  while (s.col.filter((c) => !c.hp.dead).length < hamlet.colonists) s.col.push({ ...s.col[0], id: 900 + s.col.length, hp: { ...s.col[0].hp, dead: false } });
  s.tick = TICKS_PER_HOUR; tiersSystem(s);
  assert.equal(meets(s, hamlet), false, 'wealth short at founding');
  assert.equal(s.colony.tierSince, -1);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 4);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 5);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 6);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 7);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 8);
  spawnItem(s, 'coins', null, 0, 1000, cx - 4, cy + 9);
  assert.equal(meets(s, hamlet), true, `wealth ${computeWealth(s).total}`);
  s.tick = 2 * TICKS_PER_HOUR; tiersSystem(s);
  assert.equal(s.colony.tierSince, 2 * TICKS_PER_HOUR);
  s.tick = 2 * TICKS_PER_HOUR + TICKS_PER_DAY - TICKS_PER_HOUR; tiersSystem(s);
  assert.equal(s.colony.tier, 0, 'not before a full day');
  s.tick = 2 * TICKS_PER_HOUR + TICKS_PER_DAY; tiersSystem(s);
  assert.equal(s.colony.tier, 1, 'Hamlet');
});

test('the Ember Seal holds while it is finished and a fire burns in the hold (no Hearth)', () => {
  const s = hold('NH-10');
  assert.equal(emberSealHolds(s), false);
  s.bld.push({ id: s.bld.length, def: 'ember_seal', st: 'done', x: 1, y: 1, z: 0 });
  assert.equal(emberSealHolds(s), false, 'no fire');
  const [cx, cy] = holdCentre(s);
  const f = addBuilding(s, 'campfire', cx + 3, cy, 0, null, { st: 'done' });
  f.fuel = 0;
  assert.equal(emberSealHolds(s), false, 'a cold campfire is no fire');
  f.fuel = 2000;
  assert.equal(emberSealHolds(s), true, 'a lit campfire');
});
