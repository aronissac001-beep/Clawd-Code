// Starts (doc 8.5; owner G). band: one entry per colonist (anc or any, optional skill floor);
// items: the starting stock (food for about 6 days at 33 a colonist a day: meals 20, raw food 4 a unit,
// so the first grow zone and campfire matter by day 5); map: generation preferences (biome ids from biomes.js).
// EMBERCROWN-WORLD.md 3.8 (W4.1): band slots may say liege (the liege's people, anc is the fallback), worn (worn
// clothes) and hurt (starts injured); reach 'out' may found out of reach of every civ; tithePct: the yearly tithe
// an envoy collects (percent of stock value). The five new presets are gated until PEOPLES2 (all('start') leaves
// them out, so the start lists and the default lookup are unchanged); their fit rules are js/data/realm/params.js START_FIT.
const P2 = 'PEOPLES2';
export const DATA = {
  start: [
    { id: 'hearthwatch', name: 'Hearthwatch Remnant', default: true,
      band: [{ anc: 'human', liege: true, req: { skill: 'construction', min: 6 } }, { anc: 'human', liege: true }, { anc: 'human', liege: true }],
      items: { wood: 300, meal: 12, 'ingot:steel': 20, hearthroot: 120 }, map: { biome: 'greenvale', mountainD: 6 },
      story: { firstMajorD: 3 }, text: 'Three survivors of the old watch. A balanced start, and the tutorial.' },
    { id: 'deepforge', name: 'Deepforge Delve',
      band: [{ anc: 'deepforge' }, { anc: 'deepforge' }, { anc: 'human' }],
      items: { wood: 150, meal: 10, 'ingot:iron': 30, 'stone:granite': 60, hearthroot: 100 }, map: { biome: 'greenvale', mountainD: 0, cavernD: 25 },
      story: { firstMajorD: 4 }, text: 'Start against the mountain face: a miner and smith opening, with fewer trees.' },
    { id: 'lone_ember', name: 'Lone Ember', hard: true, band: [{ any: true }], items: { wood: 50, meal: 6, hearthroot: 40 }, map: { biome: 'greenvale' },
      story: { firstMajorD: 4, wandererD: 3 }, reach: 'out', text: 'One colonist of your choice. The storyteller sends a wanderer within 3 days.' },
    // ---- new presets (3.8) ----
    { id: 'murrow_warren', name: 'Murrow Warren', gate: P2,
      band: [{ anc: 'murrow', req: { skill: 'growing', min: 5 } }, { anc: 'murrow' }, { anc: 'murrow' }, { anc: 'murrow' }],
      items: { wood: 120, meal: 12, grain: 80, hearthroot: 220, 'ingot:iron': 8 }, map: { biome: 'greenvale', mountainD: 10 },
      story: { firstMajorD: 4 }, text: 'Four Murrow with sacks of seed and hardly a tool between them. Wants deep soil in the lowlands.' },
    { id: 'tarn_shore', name: 'Tarnfolk Shore', gate: P2,
      band: [{ anc: 'tarnfolk', req: { skill: 'cooking', min: 5 } }, { anc: 'tarnfolk' }, { anc: 'tarnfolk' }],
      items: { wood: 180, meal: 8, fish: 40, flax: 40, 'ingot:iron': 15, hearthroot: 80 }, map: { biome: 'greenvale' },
      story: { firstMajorD: 4 }, text: 'Three Tarnfolk with fish and reed. Found by a river, lake or shore; a way down to cavern water helps.' },
    { id: 'wendrel_drovers', name: 'Wendrel Drovers', gate: P2,
      band: [{ anc: 'wendrel', req: { skill: 'animals', min: 5 } }, { anc: 'wendrel' }, { anc: 'wendrel' }],
      items: { wood: 150, meal: 6, wool: 30, hide: 10, 'ingot:iron': 15, hearthroot: 40 }, animals: { sheep: 3, goat: 2, ox: 1 },
      map: { biome: 'greenvale' }, story: { firstMajorD: 4 }, text: 'Three Wendrel and six beasts, with little food. Best on moor, saltflat or high crags.' },
    { id: 'refugees', name: 'Refugee Band', gate: P2, hard: true, reach: 'out',
      band: [{ any: true, worn: true, hurt: true }, { any: true, worn: true, hurt: true }, { any: true, worn: true }, { any: true, worn: true }, { any: true, worn: true }],
      items: { wood: 60, meal: 10, hearthroot: 60 }, map: { biome: 'greenvale' },
      story: { firstMajorD: 5 }, text: 'Five survivors of mixed peoples in worn clothes, two of them hurt, with little of anything. May found anywhere.' },
    { id: 'crown_charter', name: 'Crown Charter', gate: P2, tithePct: 10,
      band: [{ anc: 'human', liege: true, req: { skill: 'construction', min: 6 } }, { anc: 'human', liege: true }, { anc: 'human', liege: true }, { anc: 'human', liege: true }],
      items: { wood: 600, meal: 24, 'ingot:steel': 40, hearthroot: 240 }, map: { biome: 'greenvale', mountainD: 6 },
      story: { firstMajorD: 3 }, text: 'Four settlers with twice the usual supplies under a charter from a nearby kingdom. Each year its envoy collects a tenth of the stock, or goodwill falls.' },
  ],
};
