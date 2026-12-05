// Arrivals: the world, not dice (EMBERCROWN-CITY.md 1.3, 1.4, 1.6; step C1.4a). Data owner G; read by H's
// js/game/threat/arrivals.js (the seasonal planner) and ladder.js / know.js (DIFFICULTY, FAME).
//
// Not a registry file (no DATA export): plain frozen rows, like js/data/realm/params.js. Numbers are integers;
// percents are whole percents. C1.8 retunes them from the soak and writes them back into 1.4.
//
// OWNER DECISION (newer than the design doc): there are no Hollow night hordes, husks rising, Rift or omens. Threats
// come only from the world (hostile civs, beasts, the deep) and become known only when someone sees them (the watch
// radius below). The civ hosts are the rows here; peaceful, beast and wild sources are C1.4b's rows.

/**
 * The civ host rows of 1.4 (Steadfast; the difficulty's thrPct scales the ladder thresholds in ladder.js LADDER).
 *   id       the host kind; stage: the ladder stage (ladder.js STAGE) a civ must stand on to send it
 *   inc      the incident it arrives as (js/data/incidents.js); incSmall: the incident when its budget is small
 *   reach    travel days its source may be from the hold
 *   kinds    civ kinds that may send it (null: any hostile civ)
 *   land     true: needs a land path (the sea closes it)
 *   sizePct  host budget = min(levy, threatPoints x sizePct / 100)
 *   cls      'siege' or 'small' (the seasonal ceiling counts them apart)
 *   lead     the figure roles that lead it, best first (null: the raid leader order of causes.js raidLeaders)
 */
export const ARRIVAL = Object.freeze([
  Object.freeze({ id: 'thieves', stage: 1, inc: 'thieves', incSmall: 'lone_thief', smallBelow: 60, reach: 16, kinds: Object.freeze(['band']), land: false, sizePct: 40, cls: 'small', lead: null }),
  Object.freeze({ id: 'raid', stage: 2, inc: 'reaver_raid', incSmall: null, smallBelow: 0, reach: 20, kinds: null, land: true, sizePct: 60, cls: 'small', lead: null }),
  Object.freeze({ id: 'siege', stage: 3, inc: 'siege', incSmall: null, smallBelow: 0, reach: 20, kinds: null, land: true, sizePct: 100, cls: 'siege', lead: null }),
  Object.freeze({ id: 'great_siege', stage: 3, inc: 'siege', incSmall: null, smallBelow: 0, reach: 20, kinds: null, land: true, sizePct: 160, cls: 'siege',
    lead: Object.freeze(['hero', 'ruler']), citySize: 4 }),
]);
export const arrivalRow = (id) => ARRIVAL.find((r) => r.id === id) || null;

/** The seasonal ceiling (1.3): at most this many hosts of each class a season, the oldest-qualifying civ first. */
export const CEILING = Object.freeze({ siege: 1, small: 2, perCiv: 1 });

/**
 * The watch radius (1.3, owner decision): a host is SEEN (and only then shown on On the roads, the World map and the
 * threat chip) when it enters this many regions of the hold. Regions are counted Chebyshev from the hold's region.
 */
export const WATCH = Object.freeze({ base: 1, perTower: 1, beacon: 2, perAlly: 1, stronghold: 2, bulwark: 1, max: 8 });

/** Difficulty rows (1.6). thrPct: trigger thresholds; hostPct: host size (balance.js difficultyPct, kept); raidsBefore:
 *  raids before the first siege; beastSeasons: the world and deep beast period; healPct: levy healing a year. */
export const DIFFICULTY = Object.freeze({
  hearthkeeper: Object.freeze({ thrPct: 200, hostPct: 35, raidsBefore: 3, beastSeasons: 10, healPct: 40 }),
  warden: Object.freeze({ thrPct: 150, hostPct: 70, raidsBefore: 2, beastSeasons: 8, healPct: 30 }),
  steadfast: Object.freeze({ thrPct: 100, hostPct: 100, raidsBefore: 2, beastSeasons: 6, healPct: 25 }),
  hard: Object.freeze({ thrPct: 50, hostPct: 140, raidsBefore: 1, beastSeasons: 4, healPct: 20 }),
});
export const DIFFICULTY_IDS = Object.freeze(Object.keys(DIFFICULTY));

/** Fame 0-100 (1.2): renown levels, Dawn Ledger deeds, named artifacts and scale (adults -> points). */
export const FAME = Object.freeze({
  renownPer: 4, renownLvlCap: 3,
  deedPer: 2, deedCap: 30,
  artifactPer: 3, artifactCap: 15,
  scale: Object.freeze([Object.freeze([180, 20]), Object.freeze([90, 10]), Object.freeze([40, 5])]),
  max: 100,
  // T.1 (docs/TAVERN.md 2.6): the best reported tavern tier (js/data/tavern.js TIERS index) and the works known in the
  // vale. Read only once a hold has a tavern record (s.colony.tav), so a hold without one scores as before.
  tavTierPer: 3, tavTierCap: 9,
  worksPer: 2, worksCap: 10,
});

/**
 * The guest row (docs/TAVERN.md 2.7; arrival.guest of 4.1). Not a row of ARRIVAL (the hosts): K's and H's guest source
 * reads it, only with the TAVERN flag on and a tavern location defined. At each season's planner pass every living
 * site within the REPORTED tier's reach (TIERS[tier].reach travel days), not at war with the hold or its liege, sends
 * floor(siteSize x TIERS[tier].ratePct / 100 / sizeDiv) guests, at most perSite, drawn by hash32(seed, 'guest', site,
 * season). Kinds come from the site's figures (visitors.js worldVisitors roles) and its civ kind (CIV_VISITOR_KINDS),
 * filtered to the kinds the tier opens. noRealm: holds with no realm use the five legacy roles as abstract sources.
 */
export const GUEST = Object.freeze({ id: 'guest', sizeDiv: 4, perSite: 3, war: false, noRealm: 'legacy', why: 'tav_why' });

/**
 * Calendar rows (H6): the calendar alone never raises the threat; a season only sets WHEN hosts march.
 *   hosts     the host kinds that may set out this season
 *   highPct   travel cost on regions of the highland band and above (Deepcold closes the passes: x3)
 *   departDay the first and last day of the season a host may set out (0-based; the planner draws one between)
 *   hour      the hour of the day it sets out
 */
export const CALENDAR = Object.freeze([
  Object.freeze({ id: 'thaw', hosts: Object.freeze(['thieves', 'raid', 'siege', 'great_siege']), highPct: 100, departDay: Object.freeze([1, 8]), hour: 6 }),
  Object.freeze({ id: 'highsun', hosts: Object.freeze(['thieves', 'raid', 'siege', 'great_siege']), highPct: 100, departDay: Object.freeze([0, 8]), hour: 6 }),
  Object.freeze({ id: 'ashfall', hosts: Object.freeze(['thieves', 'raid', 'siege', 'great_siege']), highPct: 100, departDay: Object.freeze([0, 7]), hour: 6 }),
  Object.freeze({ id: 'deepcold', hosts: Object.freeze(['thieves', 'raid']), highPct: 300, departDay: Object.freeze([1, 7]), hour: 8 }),
]);

/** Holds with no realm record (R4 9.2): the hostile legacy roles as abstract sources (1.6 "Old saves"). */
export const LEGACY_SOURCES = Object.freeze([
  Object.freeze({ role: 'gutterkin', kind: 'band', days: 8, hostileBelow: 0 }),
  Object.freeze({ role: 'ashfang', kind: 'clans', days: 8, hostileBelow: 1 }),
]);
