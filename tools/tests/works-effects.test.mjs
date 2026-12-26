// City C8.5 (EMBERCROWN-CITY.md 8.2, 12.9): the Works effects of Lenses, Printing, Broadsheets and Brass. Owners B (light),
// K (colony/research.js), M (city/unrest.js).
//   node --test tools/tests/works-effects.test.mjs
// Oracle: each effect equals its row in a scene: the lens lantern lights 2 within 9 tiles; a library hall adds 10 % research
// per tier; a school teaches the children; a news board calms 10 % of unrest for the share of homes in its reach; the
// spyglass, news-fame and clock-tower hooks give their WORKS_FX values. Without the tech every effect is 0 (legacy hashes).
globalThis.location = globalThis.location || { search: '?power=1' };   // the Works rows' content gate (POWER is off until C8.8)
import { practice } from '../../js/game/colony/knowledge.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centrePlaza } from '../../js/game/colony/centre.js';
const { installSim, foundColony, findSite } = await import('../../js/game/core/setup.js');
const { tick } = await import('../../js/game/core/sim.js');
const { addBuilding } = await import('../../js/game/core/apply.js');
const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const { resetBus } = await import('../../js/game/core/bus.js');
const { idx, TER, N, PLANE } = await import('../../js/game/core/grid.js');
const { newBuilding, SKILL_IDS } = await import('../../js/game/core/schema.js');
const { TICKS_PER_DAY, TICKS_PER_HOUR } = await import('../../js/game/core/time.js');
const { hash32 } = await import('../../js/game/core/rand.js');
const { installWorld, refreshBuilding } = await import('../../js/game/world/terrain.js');
const { setWorldStage } = await import('../../js/game/world/worldrec.js');
const { lightSources, lightRebuild3 } = await import('../../js/game/world/light.js');
const { structDef } = await import('../../js/game/world/defs.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const { spawn } = await import('../../js/game/work/items.js');
const P = await import('../../js/game/people/colonists.js');
const R = await import('../../js/game/colony/research.js');
const { hallsOf } = await import('../../js/game/colony/visitors.js');
const { tierIndex } = await import('../../js/game/colony/tiers.js');
const { pairKey } = await import('../../js/game/people/social.js');
const { installCity } = await import('../../js/game/city/index.js');
const C = await import('../../js/game/city/circles.js');
const U = await import('../../js/game/city/unrest.js');

const FX = R.WORKS_FX;
const know = (s, ...ids) => { s.colony.tier = Math.max(s.colony.tier | 0, tierIndex('crownhold')); for (const id of ids) R.grantTech(s, id); };

test('Lenses: the lens lantern lights 2 within 9 tiles, as its row says', () => {
  const ZS = 4, ZB = ZS - 2;
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony('LENS', { w: 32, d: 6, zS: ZS });
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  for (let x = 2; x < 30; x++) s.L.terrain[idx(x, 10, ZB)] = TER.ROUGH;    // an open corridor at a rock level
  initRuntime(s);
  const row = structDef('lenslantern').light;
  assert.deepEqual([row.lvl, row.r], [2, 9]);
  const b = newBuilding(s.bld.length, 'lenslantern', 5, 10, 0, null, { z: ZB, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b);
  assert.deepEqual(lightSources(s)[ZB].find((e) => e[0] === 0), [0, 5, 10, row.lvl, row.r]);
  const L = lightRebuild3(s), at = (x) => L[idx(x, 10, ZB)];
  assert.equal(at(5), 2); assert.equal(at(6), 2);
  assert.ok(at(5 + row.r) >= 1, `lit at ${row.r} tiles`);
  assert.equal(at(5 + row.r + 1), 0, 'dark past its radius');
});

function hold(seed) {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Works Hold' });
  for (const c of s.col) c.job = null;
  return s;
}
const hb = (s) => centrePlaza(s);
function room(s, furn, dx, dy, size = 7) {
  const h = hb(s);
  const [x0, y0] = findSite(s, h.x + dx, h.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, 'wall', x, y, 0, 'granite'));
  }
  const b = [];
  for (const [fx, fy, d, q = 4] of furn) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = q; completeBuilding(s, o); b.push(o); }
  for (let k = 0; k < 3; k++) tick(s);
  return b;
}

test('Printing: practice +10 % per library tier (a hall from Plain), capped; nothing without the tech', () => {
  const s = hold('WORKS-LIB');
  const b = room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [1, 3, 'study'], [5, 4, 'shelf'], [5, 5, 'shelf']], 6, -14);
  for (let k = 0; k < 3; k++) spawn(s, 'book', null, 2, 1, b[3].x, b[3].y);
  for (let k = 0; k < 2; k++) spawn(s, 'book', null, 2, 1, b[4].x, b[4].y);
  tick(s);
  const lib = hallsOf(s).filter((h) => h.id === 'library');
  assert.equal(lib.length, 1, 'one library hall');
  assert.equal(R.libraryPct(s), 0, 'no Printing: no bonus');
  assert.equal(practice(s).library, 0);
  know(s, 'printing');
  assert.ok(R.hasTech(s, 'printing'));
  const tiers = ['squalid', 'plain', 'decent', 'fine', 'grand', 'majestic'];
  const steps = Math.max(1, tiers.indexOf(lib[0].tier));
  const want = Math.min(FX.libMaxPct, FX.libPct * steps);
  assert.equal(R.libraryPct(s), want, `a ${lib[0].tier} library`);
  s.tick++;
  assert.equal(practice(s).library, want, 'practice carries the bonus exactly');
});

test('Printing: a school teaches up to its seats of children each day; no school, no lesson', () => {
  const s = hold('WORKS-SCHOOL');
  const h = hb(s);
  const kids = [];
  for (let k = 0; k < FX.schoolSeats + 2; k++) { const c = P.generateColonist(s); P.spawnColonist(s, c, h.x, h.y); c.z = h.z; c.age = 6; kids.push(c); }
  know(s, 'printing');
  assert.equal(R.schoolDay(s), 0, 'no school yet');
  const [x, y] = findSite(s, h.x + 8, h.y + 8, 3, 3, 1);
  completeBuilding(s, addBuilding(s, 'school', x, y, 0, 'granite'));
  const xp = (c) => c.sk.reduce((a, k) => a + k[0] * 1e6 + k[1], 0);
  const before = kids.map(xp);
  s.tick = 3 * TICKS_PER_DAY + FX.schoolHour * TICKS_PER_HOUR;
  assert.equal(R.schoolDay(s), FX.schoolSeats, 'one school: schoolSeats pupils');
  const learnt = kids.map((c, k) => xp(c) > before[k]);
  assert.equal(learnt.filter(Boolean).length, FX.schoolSeats);
  assert.deepEqual(learnt.slice(-2), [false, false], 'the highest ids wait for a second school');
  const c0 = kids[0], k0 = hash32(s.seed >>> 0, 'school', 3, c0.id) % SKILL_IDS.length;
  assert.ok(c0.sk[k0][0] > 0 || c0.sk[k0][1] > 0, `studied ${SKILL_IDS[k0]} (the hashed skill)`);
});

test('Broadsheets: a news board calms 10 % of unrest for the share of homes in its reach', () => {
  installSim({ stage: '2', reset: true, checks: false });
  installCity(); U.installUnrest();
  const s = foundColony({ seed: 'WORKS-NEWS', name: 'News Hold', w: 128, d: 20 });
  const h = hb(s);
  while (s.col.filter((c) => !c.hp.dead).length < 40) { const c = P.generateColonist(s); P.spawnColonist(s, c, h.x, h.y); c.z = h.z; }
  const L = s.col.filter((c) => !c.hp.dead).sort((a, b) => a.id - b.id);
  L.forEach((c, k) => { c.age = 30; c.sk[SKILL_IDS.indexOf(['smithing', 'mining', 'cooking', 'masonry'][k % 4])][0] = 8 + (k % 10); });
  s.colony.offices = { thane: L[0].id };
  for (const k of [2, 3]) s.rel[pairKey(L[0].id, L[k].id)] = [20, 'kin'];
  C.ensurePolity(s);
  for (let d = 1; d <= 2; d++) { s.tick = d * TICKS_PER_DAY + C.DAY_HOUR * TICKS_PER_HOUR; C.circlesDay(s); }
  for (const c of C.activeCircles(s)) c.st = -40;
  const raw = U.rawUnrest(s);
  assert.ok(raw >= 20, `raw unrest ${raw}`);
  // beds: one near the board (in reach), one far (out of reach)
  const near = addBuilding(s, 'bed', h.x + 3, h.y + 3, 0, 'oak'); completeBuilding(s, near);
  const far = addBuilding(s, 'bed', h.x + 40 < 120 ? h.x + 40 : h.x - 40, h.y, 0, 'oak'); completeBuilding(s, far);
  near.z = far.z = h.z;
  L.forEach((c, k) => { c.bed = k % 2 ? far.id : near.id; });
  const base = U.holdUnrest(s);
  know(s, 'broadsheets');
  assert.equal(U.newsCalm(s), 0, 'no board yet');
  const nb = addBuilding(s, 'newsboard', h.x + 4, h.y + 1, 0, 'oak'); nb.z = h.z; completeBuilding(s, nb);
  const n = L.length, inReach = L.filter((c, k) => k % 2 === 0).length;
  const want = Math.floor((raw * FX.newsPct * inReach) / (100 * n));
  assert.equal(U.newsCalm(s), want);
  assert.ok(want > 0);
  assert.equal(U.holdUnrest(s), Math.max(0, base - want));
  L.forEach((c) => { c.bed = near.id; });
  assert.equal(U.newsCalm(s), Math.floor((raw * FX.newsPct) / 100), 'every home in reach: the full tenth');
});

test('Lenses, Broadsheets, Brass hooks: their WORKS_FX values with the tech and the thing; 0 without', () => {
  const s = hold('WORKS-HOOKS');
  const h = hb(s);
  assert.equal(R.spyglassRegions(s), 0); assert.equal(R.newsFamePct(s), 0);
  assert.deepEqual(R.clockTower(s), { schedulePct: 0, alarmTiles: 0 });
  know(s, 'lenses', 'broadsheets', 'brass');
  assert.equal(R.spyglassRegions(s), 0, 'no spyglass in stock');
  spawn(s, 'spyglass', null, 2, 1, h.x + 2, h.y + 2);
  assert.equal(R.spyglassRegions(s), FX.spyglassRegions);
  const [x, y] = findSite(s, h.x - 8, h.y - 8, 2, 2, 1);
  assert.deepEqual(R.clockTower(s), { schedulePct: 0, alarmTiles: 0 }, 'no clock tower');
  completeBuilding(s, addBuilding(s, 'clocktower', x, y, 0, 'granite'));
  assert.deepEqual(R.clockTower(s), { schedulePct: FX.schedulePct, alarmTiles: FX.alarmTiles });
  completeBuilding(s, addBuilding(s, 'newsboard', h.x + 4, h.y + 1, 0, 'oak'));
  assert.equal(R.newsFamePct(s), FX.famePct);
});
