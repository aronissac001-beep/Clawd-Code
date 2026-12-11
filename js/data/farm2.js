// v0.8 FARM: animals and farming II (docs/FEATURES-v08.md F5; step FARM, wave 2). Owner FARM.
// Logic: js/game/world/plants.js (seasons, biomes, fertility, irrigation; section "v0.8 FARM"),
// js/game/work/givers/grow.js (yield, the fertilise job, the plough), js/game/animals/roles.js (pets, work animals,
// guard dogs), js/game/animals/breeding.js and pens.js (Breed / No breeding, the cap). Every rule runs only while
// FARM2 is on (js/game/core/flags.js; tests and ?farm2=1 force it with world/plants.js setFarm2).
//
// Rows here are new content that nothing uses until a player orders it: the fertiliser item (its own item category,
// Soil care, which no trader sells, so no stock roll changes), its three compost heap recipes, the pet thoughts and two
// Chronicle lines. The new crops themselves are rows of js/data/plants.js (the plant layer stores index + 1).

/** Balance (F5). */
export const FARM2 = Object.freeze({
  fertStart: 60, fertField: 100, fertHarvest: 10, fertAdd: 30, fertMax: 100,
  irrigR: 3, irrigPct: 25, petMood: 4, petNearR: 8, petDiedD: 5, mulePct: 300, oxSowPct: 140,
  catRotCutPct: 20, barkR: 12, oldPct: 80, oldYieldPct: 50, penCapMax: 40,
});

/** The crops FARM adds (js/data/plants.js): sown only while FARM2 is on. */
export const FARM2_CROPS = Object.freeze(['sunbarley', 'frostkale', 'marsh_rice', 'stonebean', 'emberpepper']);

/**
 * Sow windows and biomes of the crops that existed before v0.8 (read only while FARM2 is on, so their rows stay
 * untouched): seasons (0 Thaw, 1 Highsun, 2 Ashfall, 3 Deepcold) on open sky; biomes where they grow outdoors (empty or
 * absent: anywhere). A crop not listed may be sown in any season (cave crops: underground, no seasons).
 */
export const CROP_SEASONS = Object.freeze({
  hearthroot: Object.freeze({ seasons: [0, 1, 2] }),
  grain: Object.freeze({ seasons: [0, 1] }),
  greens: Object.freeze({ seasons: [0, 1, 2] }),
  flax: Object.freeze({ seasons: [0, 1] }),
  herb: Object.freeze({ seasons: [0, 1, 2] }),
  barley: Object.freeze({ seasons: [0, 1, 2] }),
  turnip: Object.freeze({ seasons: [0, 2, 3] }),
  woad: Object.freeze({ seasons: [0, 1] }),
  madder: Object.freeze({ seasons: [1], biomes: ['greenvale', 'ruins', 'ashlands', 'saltflat', 'redscar', 'shore'] }),
  hops: Object.freeze({ seasons: [0, 1] }),
  seakale: Object.freeze({ seasons: [0, 1, 2], biomes: ['shore', 'saltflat', 'fen'] }),
  reedmace: Object.freeze({ seasons: [0, 1], biomes: ['fen', 'shore', 'moor'] }),
});

/** Lifespans in days (a year is 40): past FARM2.oldPct % of it an animal gives FARM2.oldYieldPct % of its products. */
export const LIFE_D = Object.freeze({ default: 160, hen: 80, goat: 120, sheep: 120, rock_goat: 120, ox: 200, longhorn: 200, mule: 200, dog: 120, cat: 120, beehive: 240 });

/** The roles a tame animal can take (command animalRole), and the kinds that may take each. */
export const ROLE_IDS = Object.freeze(['none', 'pet', 'pack', 'plough', 'guard']);
export const ROLE_KINDS = Object.freeze({
  pet: Object.freeze(['dog', 'cat']),
  pack: Object.freeze(['mule', 'steppe_pony']),
  plough: Object.freeze(['ox', 'longhorn']),
  guard: Object.freeze(['dog']),
});

export const DATA = {
  itemCat: [
    // a new leaf no trader sells, so the fertiliser never enters a caravan's stock roll
    { id: 'soilcare', name: 'Soil care', parent: 'materials' },
  ],
  item: [
    { id: 'fertiliser', name: 'Fertiliser', cat: 'soilcare', stack: 50, mass: 1, value: 2, art: 'farm',
      text: 'Rotted scraps, ground bone and ash from the compost heap. Growers spread it on a field: +30 fertility.' },
  ],
  recipe: [
    { id: 'make_fertiliser', name: 'Fertiliser from bone', bench: ['compost'], in: [{ k: 'bone', n: 10 }], out: [{ k: 'fertiliser', n: 4 }],
      skill: 'growing', work: 30, minSkill: 0, quality: false, xp: 300, stage: '2', text: 'Ten bones, ground and rotted down, make four fertiliser.' },
    { id: 'make_fertiliser_ash', name: 'Fertiliser from ash', bench: ['compost'], in: [{ k: 'ash', n: 10 }], out: [{ k: 'fertiliser', n: 4 }],
      skill: 'growing', work: 30, minSkill: 0, quality: false, xp: 300, stage: '2', text: 'Ten ash worked into the heap make four fertiliser.' },
    { id: 'make_fertiliser_scraps', name: 'Fertiliser from scraps', bench: ['compost'], in: [{ cat: 'rawfood', n: 10 }], out: [{ k: 'fertiliser', n: 4 }],
      skill: 'growing', work: 30, minSkill: 0, quality: false, xp: 300, stage: '2', text: 'Ten raw food going soft, rotted down, make four fertiliser.' },
  ],
  thought: [
    { id: 'pet_near', label: 'My pet is close by', value: 4, durationH: 2, tags: ['social'], text: 'A dog at the heel or a cat on the bench: good company.' },
    { id: 'pet_died', label: 'My pet died', value: -12, durationH: 120, tags: ['social'], text: 'The animal that kept them company is gone.' },
  ],
  text: [
    { id: 'chron_dog_bark', text: '{dog} barked at {foe} coming near the hold.', vars: ['dog', 'foe'] },
    { id: 'chron_pet_died', text: '{name} lost {pet}, a faithful {kind}.', vars: ['name', 'pet', 'kind'] },
  ],
};
