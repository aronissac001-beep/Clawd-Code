// City types and scale (EMBERCROWN-CITY.md 6.1-6.4, H19-H21; step C5.1). Data owner G; logic M
// (js/game/city/citytype.js scores the types each season, scale.js counts adults; both C5.2). Names and wording are
// original to Embercrown (a quick web check of the nine type names found no game using them: 13 R10).
//
// citytype   one row per type. A type is never chosen and never gates a structure (H20, F27): it emerges from five inputs
//            (6.1) and gives bonuses through cityMod (M). weights: how much each input counts (sum 100). Each input map
//            is key -> weight 1-10 within that input:
//              built   structure tags (STRUCT_TAGS, a structure row's `tags`); signature rows count SIG.weight times
//              rooms   room roles (js/data/rooms.js) counted at grand quality or better (6.1)
//              people  ancestry -> weight (a share of the hold); 'mixed' counts peoples above PEOPLE_MIN_PCT each
//              circles (people input) circle row or family -> weight (its power share); creedPct: one creed above it
//              laws    'law:option' -> weight while that option is in force (negative: counts against the type)
//              renown  renown domain -> weight (the "known for" domains)
//              place   PLACE_FACTS -> weight (region facts, district roles)
//            threshold: the score (0-100) a type must pass to hold (with RULES.lead over the next type for RULES.holdSeasons).
//            signature: its two signature structures (structures/civic.js, each with a tech; tags carry 'sig').
//            mods: CITY_MOD_KEYS -> integer, read only through cityMod(s, key) (M; percents end in Pct).
//            world: WORLD_EFFECTS tokens, how the world treats the hold (H arrivals, K diplomacy).
// scale      one row per rank of the second axis (6.4): adults counted across districts. opens: SCALE_OPENS tokens.
//
// Works and Gearwork techs do not exist until C8.1 and C9.1. The four signature rows of those eras stand on a Hold-era
// tech now and are gated on their era's flag (POWER, GEARWORK), so no hold sees them early; LATER_TECH names the tech
// C8.1 / C9.1 repoint each to (validate-data notes it while the tech is missing, and fails once it exists but is unused).

/** Structure tags (6.1 built input): a structure row's `tags` (js/data/structures/*.js). 'sig': a signature structure. */
export const STRUCT_TAGS = Object.freeze(['civic', 'faith', 'defence', 'trade', 'forge', 'food', 'lore', 'deep', 'sig']);
/** The five score inputs (6.1). */
export const INPUTS = Object.freeze(['built', 'people', 'law', 'renown', 'place']);
/** Region and hold facts the place input reads (6.1 point 5; M derives them from the realm region and the map). */
export const PLACE_FACTS = Object.freeze(['river', 'coast', 'massif', 'ember', 'roads', 'levels', 'stronghold', 'remote', 'farmland', 'tainted']);
/** People tokens besides ancestry ids. mixed: peoples with at least PEOPLE_MIN_PCT of the hold, counted. */
export const PEOPLE_TOKENS = Object.freeze(['mixed']);
export const PEOPLE_MIN_PCT = 15;
/** Bonus keys read through cityMod(s, key) (6.2; M). Integer; a key ending in Pct is a percent change (15 = +15 %). */
export const CITY_MOD_KEYS = Object.freeze([
  'minePct',          // mining work speed
  'caveinWarnH',      // hours earlier a cave-in is warned (B support.js)
  'stoneRoomTier',    // room tiers added to rooms walled and floored in stone
  'caravansYear',     // extra caravans a year (K caravans.js)
  'pricePct',         // trade prices your way (K trade.js)
  'festivalPct',      // festival quality (K festivals.js)
  'pilgrims',         // pilgrims come (H arrivals.js): 1 on
  'unrestPct',        // unrest gained (M unrest.js)
  'trainPct',         // squad training speed
  'warnRegions',      // warning radius in regions (H)
  'levyPct',          // the liege's levy demands
  'metalPct',         // metalwork speed (E toils.js)
  'artifactPct',      // artifact chance
  'spoilPct',         // food spoilage
  'migrants',         // extra migrants a wave
  'researchPct',      // research speed (K research.js)
  'scholars',         // visiting scholars teach a tech: 1 on
  'kinMigrants',      // migrants come by kin: 1 on
  'kinUnrestPct',     // unrest of Kin circles
  'refugeeSkills',    // refugees arrive with skills: 1 on
]);
/** How the world treats a hold of the type (6.2 last column). Read by H (arrivals) and K (diplomacy, trade). */
export const WORLD_EFFECTS = Object.freeze([
  'deepCivsWarm', 'deepBeasts', 'tradePacts', 'thievesDrawn', 'creedAllies', 'creedGrievance', 'liegeLevies', 'siegeNotRaid',
  'smithEnvoys', 'armsBuyers', 'refugeeCivs', 'grainTribute', 'loreTrade', 'liegeDistrust', 'freePacts', 'exileGrievance',
]);
/** Scale effects (6.4 Opens). Read by M (Moot), K (eras), H (envoys). */
export const SCALE_OPENS = Object.freeze(['mootSeats2', 'reeves', 'eraWorks', 'districts', 'eraGearwork', 'mootChamber', 'gearworkCheap', 'allEnvoys', 'realmPower']);
/** Numbers for type scoring (6.1; M citytype.js). */
export const RULES = Object.freeze({
  holdSeasons: 2,       // a type holds after this many seasons above threshold and lead
  leadPct: 120,         // ... and at least 1.2 x the next type's score (C10.1: 130 let a common type block a planned one)
  becomingSeasons: 1,   // "Your hold is becoming a ..." after one season above threshold
  dropSeasons: 2,       // a held type is lost after this many seasons below threshold (no flip-flop within 2 seasons)
  secondaryPct: 80,     // the secondary type needs this share of its own threshold
  sigWeight: 3,         // a signature structure counts 3 x in the built input
  sigBoostPct: 25,      // a signature structure's effects are this much stronger while its type is held (H20)
  styleDays: 112,       // the leading people must lead a full year before the style changes (6.3; 4 seasons x 28 days)
});
/** Signature rows that wait for a tech of a later era (C8.1 Works, C9.1 Gearwork): structure id -> the tech id. */
export const LATER_TECH = Object.freeze({});   // C8.1 repointed the three Works rows, C9.1 the Star Bastion (fieldworks)

// C10.1 balance pass (tools/out/c10-balance.md): 'growing' and 'arms' renown are known by nearly every hold by day 100,
// so Breadhold (renown 20) sat at its threshold in every hold and, with a 1.3 lead, blocked the type a hold was built
// for. Breadhold and Bulwark now lean on what is built; Lanternhold (lore renown is rarely known) leans on built, people
// and law; Havenhold (no renown input) needs 36. Weights still sum to 100 per row.
const W = (built, people, law, renown, place) => ({ built, people, law, renown, place });

export const DATA = {
  citytype: [
    { id: 'deephall', name: 'Deephall', epithet: 'great mountain hold', order: 1, threshold: 40, weights: W(40, 20, 0, 20, 20),
      signature: ['greatstair', 'deephallnave'],
      built: { deep: 6, sig: 4 }, rooms: { hall: 3, workshop: 2 }, people: { deepforge: 5, murrow: 4 }, circles: { delvers: 5, chiselry: 3 },
      renown: { delving: 10 }, place: { levels: 6, massif: 4 },
      mods: { minePct: 15, caveinWarnH: 6, stoneRoomTier: 1 }, world: ['deepCivsWarm', 'deepBeasts'],
      text: 'Halls cut deep under the mountain: miners dig faster, cave-ins are felt sooner, stone rooms rank higher.' },
    { id: 'fairstead', name: 'Fairstead', epithet: 'trade city', order: 2, threshold: 40, weights: W(35, 15, 20, 20, 10),
      signature: ['markethall', 'countinghouse'],
      built: { trade: 7, sig: 3 }, rooms: { tavern: 2, storeroom: 2 }, people: { human: 3, tarnfolk: 3 }, circles: { shuttle: 3, wheelwrights: 3 },
      laws: { 'trade:free': 6, 'trade:tariffs': 4 }, renown: { trade: 10 }, place: { roads: 6, river: 3, coast: 3 },
      mods: { caravansYear: 1, pricePct: 10 }, world: ['tradePacts', 'thievesDrawn'],
      text: 'A market town on the roads: one more caravan a year, and prices lean your way.' },
    { id: 'shrinehold', name: 'Shrinehold', epithet: 'temple city', order: 3, threshold: 40, weights: W(35, 25, 25, 0, 15),
      signature: ['hightemple', 'pilgrimsrest'],
      built: { faith: 7, sig: 3 }, rooms: { temple: 6, tomb: 2 }, people: { greyborn: 3 }, circles: { temple: 6 }, creedPct: 60,
      laws: { 'rule:temple': 6, 'faith:hearth': 4, 'tithe:tenth': 2, 'tithe:fifth': 3 }, place: { remote: 3, tainted: 2 },
      mods: { festivalPct: 50, pilgrims: 1, unrestPct: -25 }, world: ['creedAllies', 'creedGrievance'],
      text: 'A hold of temples and rites: festivals run half again as fine, pilgrims come, and tempers cool.' },
    { id: 'bulwark', name: 'Bulwark', epithet: 'military stronghold', order: 4, threshold: 40, weights: W(45, 10, 20, 15, 10),
      signature: ['wardkeep', 'starbastion'],
      built: { defence: 7, sig: 3 }, rooms: { barracks: 6 }, people: { emberkin: 3, wendrel: 3 }, circles: { watch: 6 },
      laws: { 'rule:marshal': 6, 'militia:on': 4 }, renown: { arms: 10 }, place: { stronghold: 6, massif: 2 },
      mods: { trainPct: 25, warnRegions: 1, levyPct: -25 }, world: ['liegeLevies', 'siegeNotRaid'],
      text: 'Walls, towers and a ready watch: squads train a quarter faster and see foes a region sooner.' },
    { id: 'anvilseat', name: 'Anvilseat', epithet: 'forge city', order: 5, threshold: 40, weights: W(45, 20, 5, 20, 10),
      signature: ['greatforge', 'triphammermill'],
      built: { forge: 7, sig: 3 }, rooms: { workshop: 4 }, people: { kilnfolk: 5, deepforge: 3 }, circles: { forgebond: 6 },
      laws: { 'apprentices:on': 3, 'monopoly:on': 2 }, renown: { smithing: 10 }, place: { ember: 6, levels: 2 },
      mods: { metalPct: 15, artifactPct: 10 }, world: ['smithEnvoys', 'armsBuyers'],
      text: 'A city of forges and furnaces: metalwork goes faster and masterworks come a little more often.' },
    { id: 'breadhold', name: 'Breadhold', epithet: 'granary town', order: 6, threshold: 40, weights: W(50, 20, 5, 5, 20),
      signature: ['granaryvault', 'millrace'],
      built: { food: 7, sig: 3 }, rooms: { kitchen: 3, dining: 3, cellar: 2 }, people: { sylvari: 4, murrow: 3 }, circles: { hearthbound: 6 },
      laws: { 'hours:rest': 2 }, renown: { growing: 10 }, place: { farmland: 6, river: 4 },
      mods: { spoilPct: -25, migrants: 1 }, world: ['refugeeCivs', 'grainTribute'],
      text: 'Fields, granaries and mills: a quarter less food spoils, and more migrants come to a full table.' },
    { id: 'lanternhold', name: 'Lanternhold', epithet: 'city of learning', order: 7, threshold: 40, weights: W(45, 25, 15, 10, 5),
      signature: ['greatscriptorium', 'printinghouse'],
      built: { lore: 7, sig: 3 }, rooms: { court: 2, music: 2 }, people: { greyborn: 4, lamplost: 3 }, circles: { lampwrights: 6 },
      laws: { 'apprentices:on': 3, 'faith:free': 2 }, renown: { lore: 10 }, place: { roads: 2 },
      mods: { researchPct: 20, scholars: 1 }, world: ['loreTrade'],
      text: 'Studies, scribes and presses: the hold learns a fifth faster by doing, and a visiting scholar teaches two lessons, not one.' },
    { id: 'chartertown', name: 'Charter Town', epithet: 'free city', order: 8, threshold: 40, weights: W(20, 35, 35, 0, 10),
      signature: ['moothall', 'charterstone'],
      built: { civic: 6, sig: 4 }, rooms: { court: 4, guildhall: 4 }, people: { mixed: 8 }, circles: { kin: 4, commons: 4 },
      laws: { 'rule:moot': 8, 'rule:guilds': 4, 'rule:liege': -8 }, place: { roads: 3, remote: 2 },
      mods: { kinMigrants: 1, kinUnrestPct: -30 }, world: ['liegeDistrust', 'freePacts'],
      text: 'A free town ruled by its Moot and many peoples: kin call kin, and Kin circles grumble less.' },
    { id: 'havenhold', name: 'Havenhold', epithet: 'refuge', order: 9, threshold: 36, weights: W(30, 35, 25, 0, 10),
      signature: ['hospice', 'refugegate'],
      built: { civic: 4, faith: 2, sig: 4 }, rooms: { infirmary: 6, bath: 2 }, people: { mixed: 6, lamplost: 3, tarnfolk: 3 }, circles: { commons: 4, kin: 3 },
      laws: { 'gates:open': 8, 'justice:lenient': 2 }, place: { tainted: 4, remote: 2 },
      mods: { refugeeSkills: 1 }, world: ['exileGrievance'],
      text: 'Open gates and a place to heal: refugees come with their trades and skills.' },
  ],
  scale: [
    { id: 'hold', name: 'Hold', order: 1, minAdults: 0, districts: 1, opens: [], text: 'A hold under forty adults.' },
    { id: 'town', name: 'Town', order: 2, minAdults: 40, districts: 2, opens: ['mootSeats2', 'reeves', 'eraWorks', 'districts'],
      text: 'Forty adults: the Moot\'s second band of seats, Reeves, the Works era, and new districts.' },
    { id: 'city', name: 'City', order: 3, minAdults: 90, districts: 4, opens: ['eraGearwork', 'mootChamber'],
      text: 'Ninety adults: the Gearwork era and the district chamber of the Moot.' },
    { id: 'great', name: 'Great City', order: 4, minAdults: 180, districts: 6, opens: ['gearworkCheap', 'allEnvoys', 'realmPower'], gearworkCostPct: -20,
      text: 'A hundred and eighty adults: Gearwork costs a fifth less, every civ in reach sends envoys, and the realm counts you a power.' },
  ],
};
