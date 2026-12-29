// Biome plants and animals (EMBERCROWN-WORLD.md 5 P2 rows 10-11; step W6.1; owners G, B, D).
// Oracle: every region biome has >= 3 plants and >= 3 animals of its own (js/data/plants.js BIOME_FLORA,
// js/data/animals.js BIOME_FAUNA), and a founded hold of the biome shows them; v1 (realm-less) worlds spawn as before:
// the same stateHash after 3 days as before W6.1 (the legacy-hash rule, 12.1), with today's weights and first herds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';
import { BIOME_FLORA, REGION_CAVE_FLORA, DATA as PLANT_DATA } from '../../js/data/plants.js';
import { BIOME_FAUNA, DATA as ANIMAL_DATA } from '../../js/data/animals.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { idx, isEmbarkable } from '../../js/game/realm/query.js';
import { regionOpts } from '../../js/game/realm/region.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { PLANTS } from '../../js/game/world/defs.js';
import { holdBiome } from '../../js/game/world/plants.js';
import { ANIMALS, spawnWeights, firstHerds } from '../../js/game/animals/spawn.js';
import { isCaveDweller } from '../../js/game/animals/caverns.js';
import { animalDrawn, treeSprite, cropSprite, TREE_KINDS, CROP_KINDS } from '../../js/engine/art/beings.js';

installSim({ stage: '2' });
const EMBARK = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);
const PLANT_IDS = new Set(PLANT_DATA.plant.map((p) => p.id)), ANIMAL_IDS = new Set(ANIMAL_DATA.animal.map((a) => a.id));

test('every region biome has >= 3 plants and >= 3 animals of its own, all real rows, no two biomes alike', () => {
  const seenF = new Map(), seenA = new Map();
  for (const b of EMBARK) {
    const F = BIOME_FLORA[b], A = BIOME_FAUNA[b];
    assert.ok(F && A, `${b}: a flora and a fauna row`);
    assert.ok(F.own.length >= 3 && A.own.length >= 3, `${b}: >= 3 own plants (${F.own.length}) and animals (${A.own.length})`);
    for (const id of [...F.own, ...(F.trees || []).map((r) => r[0]), ...F.wild.map((r) => r[0])]) assert.ok(PLANT_IDS.has(id), `${b}: plant ${id}`);
    for (const id of [...A.own, ...A.first, ...A.wild.map((r) => r[0])]) assert.ok(ANIMAL_IDS.has(id), `${b}: animal ${id}`);
    // an own plant is placed by the biome's rows (or by mapgen3: oak, pine, berry); an own animal walks in by its weights
    const placed = new Set(['oak', 'pine', 'berry', ...(F.trees || []).map((r) => r[0]), ...F.wild.map((r) => r[0])]);
    for (const id of F.own) assert.ok(placed.has(id), `${b}: own plant ${id} is placed`);
    for (const id of A.own) assert.ok(A.wild.some((r) => r[0] === id), `${b}: own animal ${id} spawns`);
    const kf = [...F.own].sort().join(), ka = [...A.own].sort().join();
    assert.ok(!seenF.has(kf), `${b} and ${seenF.get(kf)} share their plants`); seenF.set(kf, b);
    assert.ok(!seenA.has(ka), `${b} and ${seenA.get(ka)} share their animals`); seenA.set(ka, b);
  }
  assert.deepEqual(BIOME_FAUNA.greenvale.wild, ANIMALS.weights, 'greenvale is today\'s table');
  for (const [id] of REGION_CAVE_FLORA) assert.ok(PLANT_IDS.has(id), id);
  assert.ok(PLANT_DATA.plant.length >= 13 + 20 && ANIMAL_DATA.animal.length >= 14 + 18, 'P2 rows 10-11: +20 plants, +18 animals');
});

test('every new animal, tree and plant has its own look', () => {
  for (const a of ANIMAL_DATA.animal.slice(14)) assert.ok(animalDrawn(a.id), `animal ${a.id}`);
  for (const p of PLANT_DATA.plant.slice(13)) {
    if (p.kind === 'tree') assert.ok(TREE_KINDS.includes(p.id), `tree ${p.id}`);
    else assert.ok(CROP_KINDS.includes(p.id), `plant ${p.id}`);
  }
  assert.equal(typeof treeSprite, 'function'); assert.equal(typeof cropSprite, 'function');
});

/** The first embarkable region of each biome over world seeds 1 up (row order, step 2). */
function regions() {
  const out = {};
  for (let ws = 1; ws <= 8 && Object.keys(out).length < EMBARK.length; ws++) {
    const realm = buildRealm({ seed: ws }, { history: false });
    for (let ry = 2; ry < realm.n - 2; ry += 2) for (let rx = 2; rx < realm.n - 2; rx += 2) {
      if (!isEmbarkable(realm, idx(realm, rx, ry))) continue;
      const b = regionOpts(realm, rx, ry).biome;
      if (!out[b]) out[b] = { realm, rx, ry };
    }
  }
  return out;
}

test('a founded hold of each biome shows >= 3 of its own plants and draws its own animals', () => {
  const R = regions();
  assert.deepEqual(Object.keys(R).sort(), [...EMBARK].sort(), 'an embarkable region of every biome');
  for (const b of EMBARK) {
    const { realm, rx, ry } = R[b], s = foundColony({ name: 'Biome Hold', realm, rx, ry, d: 20 });
    assert.equal(holdBiome(s), b, `${b}: the hold's biome`);
    assert.deepEqual(spawnWeights(s), BIOME_FAUNA[b].wild, `${b}: its weights`);
    assert.deepEqual(firstHerds(s), BIOME_FAUNA[b].first, `${b}: its first herds`);
    const born = new Set();
    while (s.tick < TICKS_PER_DAY / 2) { tick(s); for (const a of s.anim) if (!a.tame && !isCaveDweller(a)) born.add(a.kind); }
    const have = new Set();
    for (let i = 0; i < s.L.plant.length; i++) if (s.L.plant[i]) have.add(PLANTS[s.L.plant[i] - 1].id);
    const own = BIOME_FLORA[b].own.filter((id) => have.has(id));
    assert.ok(own.length >= 3, `${b}: own plants on the map ${own} of ${BIOME_FLORA[b].own}`);
    assert.ok(s.colony.herd.bio > 0, `${b}: the flora was seeded once (${s.colony.herd.bio})`);
    const allowed = new Set(BIOME_FAUNA[b].wild.map((r) => r[0]).concat(BIOME_FAUNA[b].first));
    for (const k of born) assert.ok(allowed.has(k), `${b}: ${k} is not of this biome`);
    assert.ok(born.size >= 2, `${b}: wild groups came in (${[...born]})`);
  }
});

// The legacy-hash rule: a realm-less hold, seed 7, after 3 days hashes as it did before W6.1 (measured on a81479b plus
// the W6 tree before this step's edits). A later re-baseline step (12.1) updates this pin with its own baseline.
// v0.8 W4-SHIP re-baselined it: CAVERNS2 (the Reach's dens and the new cavern flora, the new ruin rows) moves the hash.
// v0.8.6 W6-SHIP re-baselined it: TALK2 (talks, thoughts with causes) and LIGHTS2 (no light burns fuel) move the hash.
// v0.8.8 re-baselined it: the talk tuning (more talk, milder quarrels) moves the hash (with v0.8.7's talk.js and
// data/talk.js the v0.8.8 tree still hashes 1a887f7a4c216df8).
// v0.9.0 W7-SHIP re-baselined it: FISH2's early-food advisor sends its letter in this hold on day 1 (6 days of food left).
// v0.9.3 re-baselined it: SEASONS2 keeps its snowpack record (s.colony.world.sea2) from the first hour.
// v0.9.4 W9-SHIP re-baselined it: GOALS2 measures a goal each hour (s.colony.goals2) and WORKSHOP2 wears gear from day 1.
// v0.10.0 W11-SHIP re-baselined it: every hold keeps an understanding record (s.colony.know2), and the three technologies
// known from the start are no longer counted or chronicled as learned.
// v0.10.2 W13-SHIP re-baselined it: the air of every room and open stretch is one record (s.rt.air v3), kept in the save.
// v0.11.0 re-baselined it: a 'keep N' bill counts every unused piece at hand, not only stockpiled ones, and the early-food letter is
// reworded. With only those two (work/bills.js, data/fish.js) put back, the v0.10.4 hash returns: the modern age is not in it.
// v0.11.2 re-baselined it: letters name the menus as they are now (the text is kept in the save), and the tools in the stores are
// lent to workers each hour (s.colony.gear). Checked commit by commit: nothing else since v0.11.1 moves it.
// v0.12.3 re-baselined it: walking in deep spring mud is felt ('mud_trudge', people/surround.js). With only that line off, the
// v0.11.2 hash returns.
const LEGACY = { seed: 7, days: 3, hash: '7429ab1f9bafb321' };
test('v1 worlds spawn as before: today\'s weights and first herds, the same hash after 3 days', () => {
  const s = foundColony({ seed: LEGACY.seed, name: 'Pin Hold', d: 20 });
  assert.equal(holdBiome(s), null);
  assert.equal(spawnWeights(s), ANIMALS.weights);
  assert.deepEqual(firstHerds(s), ['goat', 'deer']);
  while (s.tick < LEGACY.days * TICKS_PER_DAY) tick(s);
  assert.equal(s.colony.herd.bio, undefined, 'no biome flora on a realm-less hold');
  assert.equal(stateHash(s), LEGACY.hash);
});
