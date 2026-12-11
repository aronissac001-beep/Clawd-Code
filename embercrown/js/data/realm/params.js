// Realm generation parameters and shape numbers (EMBERCROWN-WORLD.md 1.1-1.5; OWNER G).
// Read by js/game/realm/*. Bump REALM_GEN.version whenever a change here or in the generator would change the
// realm of a seed: the version is part of every step's stream (1.2) and of the world id (9.1), and the record's
// CRCs (9.2) only accept a regeneration made by the same version.

// (CITY 2.1, C1.2) `version` stays the land generator's version: every land stream (fields.js stream) and so every
// stored world's land. `latest` is the newest world-history rules a new world may take: a realm whose record says
// gv >= 2 runs history v2 (sparse settling, HISTORY_GEN2 in civkinds.js) and carries params `settle` and `activity`
// (PARAM_ROWS2); a gv 1 record has neither and regenerates CRC-identical. gen.js stamps gv 2 on new worlds once
// the ARRIVALS flag is on (C1.9; request to L/gen.js); until then every new world is gv 1 as before.
// PEOPLES3: `latest` 3 is history v2 plus the five new peoples' civs (civkinds.js ROSTER3 and the '*' pick over every
// HISTORY_PEOPLES key); a gv 2 record keeps ROSTER and the four old peoples, so it regenerates CRC-identical.
// v0.7.1: `latest` 4 is history v3 plus the three older founding peoples' civs (civkinds.js ROSTER4).
export const REALM_GEN = Object.freeze({ version: 1, latest: 4 });

/** World sizes (1.5): regions per side. */
export const SIZES = Object.freeze({ small: 48, standard: 64, large: 96 });

/** The Create world fields (1.5): allowed values and the default of each. */
export const PARAM_ROWS = Object.freeze({
  size: { values: ['small', 'standard', 'large'], def: 'standard' },
  history: { values: [150, 250, 400], def: 250 },
  peoples: { values: ['few', 'normal', 'many'], def: 'normal' },
  wildness: { values: ['low', 'normal', 'high'], def: 'normal' },
  hollowing: { values: ['low', 'normal', 'high'], def: 'normal' },
  sea: { values: [1, 2, 3, 'random'], def: 'random' },
});
/**
 * The Create world fields of a gv 2 world (CITY 2.1, 2.2): Settlement (history v2's density, HISTORY_GEN2.settle)
 * and World activity (the season tick's war start and battle chance at realm tv 2, ACTIVITY). Kept apart from
 * PARAM_ROWS so a gv 1 world's params (and its record CRCs) do not change.
 */
export const PARAM_ROWS2 = Object.freeze({
  settle: { values: ['sparse', 'normal', 'crowded'], def: 'sparse' },
  activity: { values: ['quiet', 'normal', 'turbulent'], def: 'normal' },
});
/** World activity (2.2): percent on the tv 2 war start and battle chances. A world without the field is 'normal'. */
export const ACTIVITY = Object.freeze({ quiet: 50, normal: 100, turbulent: 150 });
/** The history rules of a world: 2 when its record says gv >= 2 (2.1), else 1. */
export const historyRules = (realm) => (realm && (realm.gv | 0) >= 2 ? 2 : 1);
/** A gv 2 world's Settlement value (the default when absent or bad). */
export const settleOf = (params) => (params && PARAM_ROWS2.settle.values.includes(params.settle) ? params.settle : PARAM_ROWS2.settle.def);
/** A world's activity percent (ACTIVITY; 100 when absent or bad, so a gv 1 world reads 'normal'). */
export const activityPct = (params) => (params && ACTIVITY[params.activity] !== undefined && Object.prototype.hasOwnProperty.call(ACTIVITY, params.activity) ? ACTIVITY[params.activity] : 100);

/** Civ counts per `peoples` setting (1.5; used by the history step, W3). */
export const CIV_COUNT = Object.freeze({ few: 6, normal: 9, many: 13 });

/** Parts of the generated world name offered on the Create world sheet (original wording). */
export const NAME_PARTS = Object.freeze({
  a: ['Ash', 'Ember', 'Thorn', 'Grey', 'Rime', 'Gold', 'Iron', 'Mire', 'High', 'Deep', 'Wind', 'Stone', 'Red', 'Salt', 'Elder', 'Cold'],
  b: ['mark', 'reach', 'fell', 'vale', 'wold', 'moor', 'march', 'shire', 'water', 'holt', 'mere', 'down', 'scar', 'land'],
});

/** Generation shape numbers. Distances are in regions at the Standard size; the generator scales them by n / 64. */
export const GEN = Object.freeze({
  plates: { count: [8, 14], oceanicPct: 60, inlandOceanicPct: 10, oceanReach: 0.3, oldPct: 50, baseOcean: [70, 95], baseLand: [105, 140],
    drift: 3, width: 3, ridge: 3.2, rift: 1.6 },
  elev: { noise: 110, cell: 16, coast: 13, coastDrop: 150, coastJitter: 7, rim: 5, rimRise: 6, inland: 2, landPct: [55, 70] },
  islandMin: 6,
  /** Land elevation bands by percentile of non-lake land (permille from the top): peak, highland, upland. */
  bands: { peak: 45, highland: 140, upland: 380 },
  temp: { north: -7, south: 33, lapse: 8, noise: 6, min: -60, max: 60 },
  amp: { base: 5, perRegion: 0.5, maxDist: 24, north: 4 },
  rain: { westSea: 175, westLand: 110, seaCap: 215, pick: 0.25, base: 0.012, lift: 0.006, maxDrop: 0.6, fromAir: 0.75,
    fromDrop: 4, lake: 6, southDry: 0.55, noise: 50 },
  drain: { base: 112, noise: 150, slope: 5, basin: 7, lake: 70 },
  /** Flow accumulation per region is 1 + rain / perRain; class thresholds T1 (stream), T2 (river), T3 (great river). */
  river: { perRain: 32, t1: 60, t2: 170, t3: 520, lakeDepth: 4, lakeMax: 36 },
  volc: { hotspots: [2, 5], radius: [4, 8], boundary: 16, noise: 30 },
  taint: { falls: { low: [1, 2], normal: [2, 4], high: [4, 6] }, peak: { low: 205, normal: 235, high: 250 }, radius: [4, 6], noise: 40 },
  wild: { base: 40, noise: 120, taint: 5, offset: { low: -40, normal: 0, high: 40 } },
  /** Classification thresholds of 1.3. */
  classify: { ruinsTaint: 160, ashVolc: 180, ashRain: 90, frigid: -5, cold: 4, temperate: 14, warm: 22,
    arid: 40, dry: 90, moist: 160, lowDrain: 80, ashGeo: 170 },
  /** Step 11 (1.4). */
  guarantee: { embark: { small: 70, standard: 120, large: 120 }, biomes: { small: 5, standard: 6, large: 6 }, rerolls: 4 },
});

/**
 * What a region needs to fit each start preset (3.8), read by the guarantee step and the site finder (3.4).
 * relief 'thick': upland or higher, or a peak or highland next to it; deepSoil: lowland, drainage at least the
 * classify lowDrain, not saltflat or ashlands; water: a river, lake or coast; civ: needs a civ in reach (W3; the
 * W2 world has no civs, so this part is not checked yet).
 */
export const START_FIT = Object.freeze({
  hearthwatch: {},
  deepforge: { relief: 'thick' },
  lone_ember: {},
  murrow_warren: { deepSoil: true },
  tarn_shore: { water: true },
  wendrel_drovers: { biomes: ['moor', 'saltflat', 'highcrag'] },
  refugees: {},
  crown_charter: { civ: 'realm' },
});

/**
 * Embark provisions (BIOME step; read by js/game/world/mapgen3.js generateWorld3 on a region hold). The start
 * presets' stock feeds a band for about 6 days, which reaches the first harvest only where the year opens in the
 * growing season (greenvale, a realm-less hold). A region whose year opens cold, or that lies under drought, adds
 * `item` for the days it must wait: the days from day 0 to the first growing day (weather.js climateTable, daytime
 * base under growMin), plus droughtDays when the region's rain is under droughtRain, at most maxDays. Units =
 * ceil(days x band x nutrDay / perUnit), band = the start preset's band size (`band` when unknown); perUnit is the
 * item's nutrition (items.js hearthroot nutr 4). A region that opens in its growing season gets nothing.
 * (BIOME2) harvestDays: the first growing day is a sowing day, not a meal; the first hearthroot is ripe 6 days later
 * (plants.js hearthroot days), so a cold region's kit also covers those days (read by provisionDays once B adds it, with maxDays 22:
 * `wait + (wait > 0 ? K.harvestDays | 0 : 0)`).
 */
export const EMBARK_KIT = Object.freeze({ item: 'hearthroot', perUnit: 4, nutrDay: 32, maxDays: 16, harvestDays: 6, droughtRain: 30, droughtDays: 5, band: 3 });

/**
 * Region-hold guarantees beyond GEN3's (BIOME step; read by js/game/world/mapgen3.js generateBelow on a region hold
 * only). ironNear: a vein of iron within `r` tiles of the Hearth on the levels `levels` (relative to the surface), the
 * levels a first deep plan opens. GEN3's own guarantee asks only for iron somewhere above z 8, and in a region hold
 * the nearest vein was often 30-40 tiles out or below -6, so no Banked Hearth (20 iron) and no Hamlet. When the veins
 * hold none, one vein of `len` voxels is written into plain rock there (its own stream, 'ironNear').
 */
// (BIOME2) len 16, was 10: the two guaranteed veins gave about 20 iron ore, 16 ingots once smelted (10 ore make 8), under
// the Banked Hearth's 20, so a hold whose only iron they were never banked its Hearth nor reached Hamlet (realm 2:23,22,
// fen: 16 ingots and 4 ore from day 15 to day 60, 9 colonists). ironOutcrop len 10, was 6: a waterlogged fen digs no
// stair (the aquifer floods it), so the surface vein is all the iron it can reach without a trader.
// ironOutcrop: the same on the surface level (massif rock), for a hold whose bot or player has no stair shaft yet (a
// thin massif over the aquifer: realm 2:23,22, fen, bought its first iron on day 40).
export const REGION_GUARANTEE = Object.freeze({
  ironNear: Object.freeze({ r: 16, levels: Object.freeze([-6, -2]), len: 16, minR: 5 }),
  ironOutcrop: Object.freeze({ r: 20, levels: Object.freeze([0, 0]), len: 10, minR: 6 }),
});
