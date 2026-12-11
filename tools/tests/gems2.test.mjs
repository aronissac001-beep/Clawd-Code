// v0.8 GEM (docs/FEATURES-v08.md F3): gem setting, the magma workshops, rich veins (flag GEMS2, forced on per test with
// richveins.js setGems2 and off after), save round-trips and the flag-off guarantee.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS, SKILL_IDS, newBill } from '../../js/game/core/schema.js';
import { stateHash } from '../../js/game/core/state.js';
import { addBuilding, checkPlace } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { spawn, getItem, forEachItem, take, put } from '../../js/game/work/items.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { idx, W, PLANE, TER, getBit } from '../../js/game/core/grid.js';
import { def, structDef } from '../../js/game/core/content.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { mineTile } from '../../js/game/world/terrain.js';
import { depositName } from '../../js/game/world/defs.js';
import * as AD from '../../js/game/work/addons.js';
import * as RV from '../../js/game/world/richveins.js';
import { oreYield } from '../../js/game/work/givers/mine.js';
import { setGemWork, setTarget, setGemPick } from '../../js/game/work/givers/craft.js';
import { stackValue } from '../../js/game/colony/wealth.js';
import { GEMS, MAGMA_IDS } from '../../js/data/gems.js';
import { CONTENT } from '../../js/data/index.js';
import { validate } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { GEMS2 } from '../../js/game/core/flags.js';
import { grantTech } from '../../js/game/colony/research.js';

function colony(seed = 'GEM-1', d = 1) {
  installSim({ stage: '2', reset: true, checks: false });
  const s = foundColony({ seed, name: 'Gem Hold', d });
  for (const t of ['bloomery', 'smelting', 'smithing', 'steel', 'jewellery', 'pottery', 'glassblowing']) grantTech(s, t);
  return s;
}
const withGems = (fn) => { RV.setGems2(true); try { return fn(); } finally { RV.setGems2(GEMS2); } };
function built(s, id, x, y, z = 0) { const b = addBuilding(s, id, x, y, 0, null, z ? { z } : {}); completeBuilding(s, b); return b; }
/** Every colonist but one off work; that one does only `work`, at skill `sk` level n. */
function onlyWorker(s, work, sk, n = 10) {
  s.col.forEach((c, k) => {
    c.prio.fill(0);
    if (k === 0) { c.prio[WORK_IDS.indexOf(work)] = 1; c.sk[SKILL_IDS.indexOf(sk)][0] = n; }
    c.sched.fill(1);   // work every hour
  });
  return s.col[0];
}
const run = (s, n, until) => { for (let t = 0; t < n; t++) { step(s); if (until && until()) return t; } return -1; };

test('GEM data: validates; the magma workshops, their fuel-free recipes and Set a gem', () => {
  const r = validate(CONTENT, ENTRIES);
  assert.deepEqual(r.errors || [], []);
  for (const id of MAGMA_IDS) { const d = CONTENT.get('structure', id); assert.ok(d && d.needs.includes('emberPool'), id); }
  const mg = CONTENT.get('recipe', 'mg_smelt_iron');
  assert.deepEqual(mg.bench, ['magma_smelter']);
  assert.ok(!mg.in.some((x) => x.cat === 'fuel'), 'no fuel');
  assert.equal(mg.out[0].matFrom, 0);
  assert.ok(CONTENT.get('recipe', 'mg_fire_bricks') && CONTENT.get('recipe', 'mg_make_glass'));
  assert.ok(!CONTENT.get('recipe', 'mg_melt_weapons'), 'add-on recipes stay at their benches');
  const sg = CONTENT.get('recipe', 'set_gem');
  assert.deepEqual(sg.in.map((x) => x.tag || x.k), ['quality', 'cutgem']);
  assert.deepEqual(sg.out, []);
  assert.deepEqual(GEMS.richPermille, { ore: 6, gem: 4 });
});

test('GEM: Set a gem raises the value by the rule, the item keeps it through hauling, save and reload', () => {
  const s = colony();
  const h = centrePlaza(s);
  const [jx, jy] = findSite(s, h.x + 5, h.y + 5, 2, 1, 1);
  const jw = built(s, 'jeweller', jx, jy);
  const sword = spawn(s, 'spear', 'iron', 3, 1, jx, jy + 2);
  const gem = spawn(s, 'cutgem', 'ruby', 2, 1, jx + 1, jy + 2);
  const before = stackValue(getItem(s, sword));
  const hash0 = stateHash(s);
  assert.equal(AD.setValueOf(getItem(s, sword)), 0);
  const ok = applyCommand(s, { t: 'bill', op: 'add', bId: jw.id, bill: { recipe: 'set_gem', mode: 'count', n: 1, ingredients: { of: 'spear', gem: null } } });
  assert.ok(ok.ok, JSON.stringify(ok));
  const col = onlyWorker(s, 'art', 'art', 10);
  assert.equal(setTarget(s, col, 'spear').id, sword);
  assert.equal(setGemPick(s, col, null).id, gem);
  assert.ok(setGemWork(s, col, jw));
  let set = null;
  run(s, 6000, () => { forEachItem(s, (it) => { if (it.k === 'spear' && it.set) set = it; }); return !!set; });
  assert.ok(set, 'the spear was set');
  assert.deepEqual(set.set, [['ruby', 2]]);
  assert.ok(!getItem(s, gem) || getItem(s, gem).k !== 'cutgem' || getItem(s, gem).m !== 'ruby', 'the gem is used');
  assert.equal(jw.bills[0].n, 0);
  const gv = AD.cutGemValue('ruby', 2);
  assert.equal(gv, Math.floor((def('item', 'cutgem').value * def('material', 'ruby').value) / 100) * 3, 'value x material x (1 + grade)');
  assert.equal(AD.setValueOf(set), GEMS.setValueX * gv);
  assert.equal(stackValue(set) + AD.setValueOf(set), before + 3 * gv);
  assert.ok(!AD.canSet(set), 'one setting for a spear');
  assert.equal(AD.maxSettings('crown'), 3);
  assert.notEqual(stateHash(s), hash0);
  // hauling keeps it (take and put carry `set`)
  const b = take(s, set.id, 1);
  assert.deepEqual(b.set, [['ruby', 2]]);
  const id2 = put(s, b, jx, jy + 3);
  assert.deepEqual(getItem(s, id2).set, [['ruby', 2]]);
  // save and reload: same hash, same setting; the next ticks match
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), stateHash(s));
  assert.deepEqual(getItem(s2, id2).set, [['ruby', 2]]);
  for (let t = 0; t < 200; t++) { step(s); step(s2); }
  assert.equal(stateHash(s2), stateHash(s));
});

test('GEM: an item with no setting hashes and saves as before (the field is left out while null)', () => {
  const s = colony('GEM-2');
  const h = centrePlaza(s);
  const id = spawn(s, 'spear', 'iron', 1, 1, h.x + 3, h.y + 3);
  assert.equal(getItem(s, id).set, null);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), stateHash(s));
  assert.equal(getItem(s2, id).set, null);
});

test('GEM: a magma smelter is refused away from an ember pool, accepted beside one, and smelts with no fuel', () => {
  const s = colony('GEM-3');
  const h = centrePlaza(s);
  const [x, y] = findSite(s, h.x + 6, h.y + 6, 2, 2, 1);
  assert.equal(checkPlace(s, 'magma_smelter', x, y, 0, 0), AD.EMBER_POOL_WHY);
  assert.equal(AD.emberPlaceWhy(s, structDef('magma_smelter'), x, y, 0, 0), 'Next to an ember pool');
  if (!s.L.fluid) s.L.fluid = new Uint8Array(s.L.terrain.length);
  s.L.fluid[idx(x + 2, y + 1, 0)] = 8 | 4;   // an ember pool voxel beside the footprint
  assert.equal(AD.emberPlaceWhy(s, structDef('magma_smelter'), x, y, 0, 0), null);
  assert.equal(checkPlace(s, 'magma_smelter', x, y, 0, 0), null);
  assert.equal(AD.emberPlaceWhy(s, structDef('bloomery'), x + 9, y, 0, 0), null, 'other benches do not care');
  const ms = built(s, 'magma_smelter', x, y);
  while (ms.bills.length) applyCommand(s, { t: 'bill', op: 'remove', bId: ms.id, bill: { i: 0 } });
  assert.ok(applyCommand(s, { t: 'bill', op: 'add', bId: ms.id, bill: { recipe: 'mg_smelt_iron', mode: 'count', n: 1 } }).ok);
  spawn(s, 'ore', 'iron', 0, 10, x, y + 3);
  forEachItem(s, (it) => { if (def('item', it.k) && def('item', it.k).cat === 'fuel') it.f = true; });   // no fuel to be had
  onlyWorker(s, 'smith', 'smithing', 8);
  let ingots = () => { let n = 0; forEachItem(s, (it) => { if (it.k === 'ingot' && it.m === 'iron' && !it.f) n += it.n; }); return n; };
  const was = ingots();
  run(s, 8000, () => ingots() > was);
  assert.equal(ingots() - was, 8, 'eight iron ingots, no fuel burned');
});

/** Mine ore voxels of one deposit kind in index order (mineTile, then the yield rule) until a pocket opens. */
function mineUntilPocket(s, kind, max = 6000) {
  const col = s.col[0];
  let n = 0;
  for (let i = 0; i < s.L.ore.length && n < max; i++) {
    const ore = s.L.ore[i];
    if (!ore || s.L.terrain[i] !== TER.ROCK) continue;
    const y = RV.veinYield(ore);
    if (!y || y.kind !== kind) continue;
    n++;
    mineTile(s, i, col.id);
    oreYield(s, col, ore, i);
    if (s.colony.rich) return { i, ore, n };
  }
  return { i: -1, ore: 0, n };
}

test('GEM rich veins (GEMS2 on): a seeded hold finds a rich pocket deterministically; it yields x3 and is known', () => withGems(() => {
  const a = colony('GEM-R', 20), b = colony('GEM-R', 20);
  const ra = mineUntilPocket(a, 'ore'), rb = mineUntilPocket(b, 'ore');
  assert.ok(ra.i >= 0, `a pocket within ${ra.n} mined ore voxels`);
  assert.deepEqual(ra, rb, 'the same voxel twice');
  assert.deepEqual(a.colony.rich, b.colony.rich);
  assert.equal(stateHash(a), stateHash(b));
  const rec = a.colony.rich;
  assert.equal(rec.v, 1);
  assert.ok(rec.p.length >= 0 && rec.p.length <= GEMS.pocket[1] - 1);
  for (const [v, dep] of rec.p) { assert.equal(dep, ra.ore); assert.equal(a.L.ore[v], ra.ore); assert.equal(getBit(a.L.known, v), 1); }
  // a pocket voxel yields x3 and is used up
  if (rec.p.length) {
    const [v] = rec.p[0], y = RV.veinYield(ra.ore);
    const count = () => { let n = 0; forEachItem(a, (it) => { if (it.k === y.item && it.m === y.mat) n += it.n; }); return n; };
    const c0 = count();
    mineTile(a, v, a.col[0].id);
    oreYield(a, a.col[0], ra.ore, v);
    assert.equal(count() - c0, y.n * 3);
    assert.ok(!a.colony.rich.p.some((r) => r[0] === v));
  }
  const a2 = loadBlobSync(saveBlobSync(a));
  assert.equal(stateHash(a2), stateHash(a));
  assert.deepEqual(a2.colony.rich, a.colony.rich);
  // gem veins give rough gems with GEMS2 on
  const gemOre = [...new Set(a.L.ore)].find((o) => o && RV.veinYield(o) && RV.veinYield(o).kind === 'gem');
  if (gemOre) assert.equal(RV.veinYield(gemOre).item, 'gem');
  assert.equal(depositName(ra.ore) !== null, true);
}));

test('GEM rich veins (GEMS2 off): mining yields and hashes as before, no record', () => {
  RV.setGems2(false);
  const a = colony('GEM-R', 20);
  const r = mineUntilPocket(a, 'ore', 1500);
  assert.equal(r.i, -1);
  assert.ok(!('rich' in a.colony));
  const silver = [...new Set(a.L.ore)].find((o) => depositName(o) === 'silver');
  if (silver) assert.equal(RV.veinYield(silver), null, 'no row: nothing, as before');
  RV.setGems2(GEMS2);
});
