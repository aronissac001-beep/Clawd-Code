// v0.8 CAV: exploring the caverns (docs/FEATURES-v08.md F8; step CAV, wave 4). Owner CAV.
// Logic: js/game/world/ruins.js (ruins found on sight, loot, what has been seen in each cavern, puffballs, bats),
// js/game/animals/caverns.js (the Reach's dens and the new cavern flora), js/game/world/mapgen3.js (new holds' ruin
// rows). Every rule runs only while CAVERNS2 is on (js/game/core/flags.js; tests and ?caverns2=1 force it with
// world/ruins.js setCaverns2). Screen words live in js/ui/strings-en.js (cav2.*). No Hollow creatures: the Reach's
// sealed barrows are ruins and never raise anything.

/**
 * The three cavern bands (js/data/levels.js ids). Per band:
 *   creatures  animal ids that live there (the card's "Seen here" lists only those a colonist has sighted)
 *   plants     plant ids of its own flora
 *   hazards    hazard ids (HAZARDS below) that may be met there
 *   ruins      [ruin kind, weight]: the kinds of the new ruin rows mapgen3 writes for a new hold (ruins2)
 *   guardian   the cavern creature that may keep a ruin (GUARD.pct)
 */
export const CAV2_BANDS = Object.freeze([
  Object.freeze({ band: 'hollows', creatures: Object.freeze(['beetle', 'spider', 'great_spider', 'blindfish']), plants: Object.freeze(['glowcap', 'greyshank', 'puffball']),
    hazards: Object.freeze(['puffball']), ruins: Object.freeze([['ruin_shrine', 3], ['ruin_vault', 2], ['ruin_camp', 2]]), guardian: 'great_spider' }),
  Object.freeze({ band: 'mere', creatures: Object.freeze(['blindfish', 'mire_leech', 'shellback']), plants: Object.freeze(['merereed', 'lichen', 'dimroot', 'mirebloom']),
    hazards: Object.freeze(['deep_water', 'gas']), ruins: Object.freeze([['ruin_drowned', 3], ['ruin_shrine', 2], ['ruin_vault', 1]]), guardian: 'shellback' }),
  Object.freeze({ band: 'reach', creatures: Object.freeze(['gloom_hound', 'grey_bat']), plants: Object.freeze([]),
    hazards: Object.freeze(['cold', 'gas']), ruins: Object.freeze([['ruin_vault', 2], ['ruin_shrine', 2], ['ruin_drowned', 1]]), guardian: 'gloom_hound' }),
]);
export const cav2Band = (id) => CAV2_BANDS.find((b) => b.band === id) || null;

/** Hazards: shown on a cavern card once sighted. */
export const HAZARDS = Object.freeze({
  puffball: Object.freeze({ name: 'Spore puffballs', text: 'Ripe puffballs burst underfoot: a bad cough, sometimes the Grey Cough.' }),
  deep_water: Object.freeze({ name: 'Deep water', text: 'Water too deep to wade. Colonists must swim it, and a tired swimmer can drown.' }),
  gas: Object.freeze({ name: 'Mire gas', text: 'Pockets of firedamp in the rock. Mined open, the gas gathers; a flame can set it off.' }),
  cold: Object.freeze({ name: 'Bitter cold', text: 'The Reach sits at 2 degrees. Bring fires and warm clothes.' }),
});

/**
 * Ruin kinds: the dormant row kinds read as lost ruins. 'vault' (Old Crown vaults) and 'sealed_barrow' (the Reach's
 * barrows; 'husk_barrow' is the same row under its pre-v0.8.3 name) exist in every fortress world; the ruin_* kinds are
 * written for new holds only. loot: the LOOT table; vault rows keep the chest and goods mapgen3 already placed.
 */
export const RUIN_KINDS = Object.freeze({
  vault: Object.freeze({ name: 'Old Crown Vault', kind: 'Vault', loot: null, fixed: true }),
  sealed_barrow: Object.freeze({ name: 'Barrow', kind: 'Sealed barrow', loot: 'barrow' }),
  husk_barrow: Object.freeze({ name: 'Barrow', kind: 'Sealed barrow', loot: 'barrow' }),
  ruin_shrine: Object.freeze({ name: 'Shrine', kind: 'Forgotten shrine', loot: 'shrine' }),
  ruin_vault: Object.freeze({ name: 'Treasury', kind: 'Buried treasury', loot: 'vault' }),
  ruin_camp: Object.freeze({ name: 'Camp', kind: 'Lost delvers\u2019 camp', loot: 'camp' }),
  ruin_drowned: Object.freeze({ name: 'Hall', kind: 'Drowned hall', loot: 'drowned' }),
});
/** Name words of a ruin, picked by the hash of its row (so a hold's ruins read apart): "the {adj} {name}" (a fixed name stays). */
export const RUIN_ADJ = Object.freeze(['Silent', 'Grey', 'Hollowed', 'Fallen', 'Weeping', 'Broken', 'Lantern', 'Ninefold', 'Sunken', 'Ashen', 'Patient', 'Long']);

/**
 * Loot tables: [item, n] rows always given, then a rare book (lore) at bookPct and a realm artifact (an old-world piece
 * from s.realm.arts, made in another hold) at artPct, each by the hash of the row. lore: research points granted when
 * a looted ruin held a book.
 */
export const LOOT = Object.freeze({
  barrow: Object.freeze({ goods: Object.freeze([['coins', 40], ['bone', 4]]), bookPct: 40, artPct: 35 }),
  shrine: Object.freeze({ goods: Object.freeze([['coins', 25], ['cutgem', 1]]), bookPct: 70, artPct: 25 }),
  vault: Object.freeze({ goods: Object.freeze([['coins', 80], ['cutgem', 2]]), bookPct: 30, artPct: 45 }),
  camp: Object.freeze({ goods: Object.freeze([['coins', 15], ['cloth', 3]]), bookPct: 50, artPct: 10 }),
  drowned: Object.freeze({ goods: Object.freeze([['coins', 50]]), bookPct: 35, artPct: 40 }),
  lore: 60,
  bookName: 'Lost book', artItem: 'figurine',
});
/** Guardians: the share of ruins (by hash) that keep one, and how many. */
export const GUARD = Object.freeze({ pct: 35, n: 1 });
/** Ruins-system cadence and reach. */
export const CAV2 = Object.freeze({
  every: 30,        // ticks between sight checks (ruins, creatures, hazards)
  seeR: 9,          // a creature or hazard within this many tiles of a colonist on its level is "seen"
  batR: 3, batEvery: 600,   // a grey bat within batR tiles frightens (thought cav_bats); one check per batEvery ticks
  puffSick: 10,     // percent chance (hash) that a burst puffball gives the Grey Cough
  lootEvery: 300,   // ticks between looted checks of found ruins
  lootR: 4,         // a found ruin is looted when no item is left within lootR tiles of its voxel on its level (the spill radius)
  floraPermille: Object.freeze({ puffball: 18, mirebloom: 140 }),
  dens: Object.freeze({ den_gloom_hound: 2, den_grey_bat: 3 }),
});

/** Letter words: {ruin} the ruin's name, {band} its cavern, {name} who found it. */
export const CAV2_TEXT = Object.freeze({
  foundTitle: 'A lost ruin',
  found: '{name} has come upon {ruin} in {band}. Whatever was left there is ours to carry home.',
  guard: ' Something still keeps it.',
});

export const DATA = {
  thought: [
    { id: 'cav_puffball', label: 'Choked on puffball spores', value: -2, durationH: 12, tags: ['env'], text: 'A puffball burst underfoot in a grey cloud.' },
    { id: 'cav_bats', label: 'Startled by bats', value: -2, durationH: 6, tags: ['env'], text: 'A swarm of grey bats boiled past in the dark.' },
    { id: 'cav_ruin', label: 'Found a lost ruin', value: 4, durationH: 48, tags: ['env'], text: 'Something old and forgotten, found again.' },
  ],
  text: [
    { id: 'chron_ruin_found', text: '{name} found {ruin} in {band}.', vars: ['name', 'ruin', 'band'] },
    { id: 'chron_ruin_looted', text: 'The goods of {ruin} were carried home.', vars: ['ruin'] },
  ],
};
