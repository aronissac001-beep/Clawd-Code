// Gems and magma (docs/FEATURES-v08.md F3; step GEM, wave 1). Owner GEM. Logic: js/game/work/addons.js (the magma
// placement rule, gem values), js/game/work/givers/craft.js (the Set a gem job), js/game/world/richveins.js (rich veins).
//
// Structures (drawn with their benches' art until W1-SHIP or art adds their own): three magma workshops for the ember layer (rel -12, 38 C). Each is built on a tile next to an ember pool
// (`needs: ['emberPool', 'underground']`, the Ember forge's rule; js/game/work/addons.js refuses other tiles with
// "Next to an ember pool") and burns no fuel. Each stands in for benches (MAGMA[id].for): its recipes are the base
// recipes of those benches (no add-on recipe), copied here as rows of their own with the bench set to the workshop and
// every { cat: 'fuel' } ingredient taken out (the ember pool is the fire). Their ids are 'mg_' + the source id.
//
// Recipe set_gem (the jeweller): one finished item with quality of the bill's chosen kind (`{ tag: 'quality' }`) and one
// cut gem. The item is not consumed: it gains a setting (`set`: [[gemMat, gemQuality], ...], js/game/core/schema.js item
// field). Its out list is empty (the same item comes back). The bill keeps its choice in bill.ingredients
// ({ of: item kind, gem: gem material or null for the best cut gem }).
//
// Balance GEMS (F3): richPermille (per 1000 mined voxels of an ore or gem deposit), the pocket size, the rich yield
// percent, the value of a setting (x the gem's value), the settings per item kind, the item categories a gem may be
// set in. VEIN_YIELD: what a vein with no worldgen deposit row gives when mined (GEMS2 on).

import { DATA as RECIPES } from './recipes.js';

export const GEMS = Object.freeze({
  richPermille: Object.freeze({ ore: 6, gem: 4 }),
  pocket: Object.freeze([3, 6]),
  richYieldPct: 300,
  setValueX: 3,
  maxSet: Object.freeze({ crown: 3, throne: 3 }),
  setCats: Object.freeze(['weapons', 'armour', 'furniture', 'art']),
  setBeauty: 1,
  salt: 7,
});

/** The magma workshops: the benches each stands in for. */
export const MAGMA = Object.freeze({
  magma_smelter: Object.freeze({ for: Object.freeze(['bloomery']) }),
  magma_kiln: Object.freeze({ for: Object.freeze(['kiln', 'potter']) }),
  magma_glass: Object.freeze({ for: Object.freeze(['glassworks']) }),
});
export const MAGMA_IDS = Object.freeze(Object.keys(MAGMA));
export const MAGMA_PREFIX = 'mg_';

/** Veins with no worldgen deposit row: [item, material] (null material: the item's own), and the count a voxel gives. */
export const VEIN_YIELD = Object.freeze({
  silver: Object.freeze(['ore', 'silver', 4]), gold: Object.freeze(['ore', 'gold', 4]), clay: Object.freeze(['clay', null, 4]),
  amber: Object.freeze(['gem', 'amber', 1]), garnet: Object.freeze(['gem', 'garnet', 1]), sapphire: Object.freeze(['gem', 'sapphire', 1]),
  emerald: Object.freeze(['gem', 'emerald', 1]), ruby: Object.freeze(['gem', 'ruby', 1]), heartstone: Object.freeze(['gem', 'heartstone', 1]),
});

/** A source recipe at a magma workshop: fuel ingredients out, matFrom re-pointed (null when it pointed at fuel). */
function magmaRecipe(r, bench) {
  const keep = [], map = new Map();
  (r.in || []).forEach((x, i) => { if (x.cat !== 'fuel') { map.set(i, keep.length); keep.push(x); } });
  if (!keep.length) return null;
  const out = [];
  for (const o of r.out || []) {
    if (o.matFrom === undefined) { out.push(o); continue; }
    if (!map.has(o.matFrom)) return null;
    out.push({ ...o, matFrom: map.get(o.matFrom) });
  }
  const { addon, ...rest } = r;
  return { ...rest, id: MAGMA_PREFIX + r.id, bench: [bench], in: keep, out, ...(r.stage === '1a' || r.stage === '1b' ? { stage: '2' } : {}) };
}
const magmaRecipes = () => {
  const rows = [];
  for (const id of MAGMA_IDS) {
    for (const r of RECIPES.recipe) {
      if (r.addon || !(r.bench || []).some((b) => MAGMA[id].for.includes(b))) continue;
      if ((MAGMA_PREFIX + r.id).length > 32) continue;
      const m = magmaRecipe(r, id);
      if (m && !rows.some((x) => x.id === m.id)) rows.push(m);
    }
  }
  return rows;
};

const magma = (id, name, cost, work, tech, workType, art, text) => ({ id, name, cat: 'workshops', kind: 'construct', size: [2, 2], cost, work, hp: 600,
  band: 'village', tech, needs: ['emberPool', 'underground'], workbench: { workType }, art, stage: '2', text });

export const DATA = {
  structure: [
    magma('magma_smelter', 'Magma smelter', { block: 40, 'ingot:iron': 10 }, 240, 'steel', 'smith', 'struct.magma_smelter',
      'Built next to an ember pool: smelts ore like a bloomery and burns no fuel.'),
    magma('magma_kiln', 'Magma kiln', { block: 40 }, 200, 'pottery', 'craft', 'struct.magma_kiln',
      'Built next to an ember pool: fires bricks and pottery like a kiln and a potter\'s wheel, with no fuel.'),
    magma('magma_glass', 'Magma glass furnace', { block: 30, brick: 20 }, 240, 'glassblowing', 'craft', 'struct.magma_glass',
      'Built next to an ember pool: makes glass and glassware like a glassworks, with no fuel.'),
  ],
  recipe: [
    { id: 'set_gem', name: 'Set a gem', bench: ['jeweller'], in: [{ tag: 'quality', n: 1 }, { k: 'cutgem', n: 1 }], out: [],
      skill: 'art', work: 90, minSkill: 2, quality: false, tech: 'jewellery', xp: 900, stage: '2',
      text: 'Sets a cut gem into a finished weapon, armour, furniture or art piece: it is worth three times the gem more.' },
    ...magmaRecipes(),
  ],
};
