// v0.8 FSH: fishing and the early-food advisor (owner FSH; behind FISH2, js/game/core/flags.js; tests and ?fish2=1 force it
// with js/game/work/fishing.js setFish2). Logic: js/game/work/fishing.js (the Fishing spots, the catch, the fish stock of
// each water body), js/game/colony/advisor.js (the early-food letter); art: js/engine/art/fish.js; screen words:
// js/ui/strings-en.js (fsh2.*), js/ui/fishui.js.
//
// A Fishing spot is painted on water (a river, a lake, a pond, the shore, the Mere, a cavern pool; a frozen tile is fished
// through the ice). A Cook stands at its edge (on the bank, in the shallows or on a bridge deck) and tries for a catch every
// FISH2.tryMin minutes of work. What bites comes from SPECIES by the water, the hold's biome and the season. Each water
// body keeps a fish stock that a catch lowers and that refills slowly each day, so a small pond fished hard runs empty.
// The catch is raw (cat 'catch': it cannot be eaten as it is); a Fishery cleans it into fish, which every kitchen already
// cooks into meals, the smokehouse smokes, the saltworks salts and the Fishery's racks dry.
//
// The Fishery row and its two recipes were stage '4' while FISH2 was off, so no menu or bill list showed them (js/data/schema.js
// availableIn); v0.9.0 (W7-SHIP) set it to '2' to show them. The Fishing spot sheet also offers the Fishery, and a new
// Fishery comes with its two bills (autoBills: clean every catch; dry fish until 20 are stored). Original names and text only.

/** Balance. Minutes are game minutes; percents are integers. */
export const FISH2 = Object.freeze({
  shiftMin: 120,        // one fishing job: two hours at the water, then the fisher thinks again
  // v0.9.1: tuned down (one river fed a whole hold): a skilled fisher on a good spot now feeds about 2-3 people
  tryMin: 45,           // a try for a catch every 45 minutes of work (skill speeds the work)
  chanceBase: 18,       // the chance of a bite on one try at skill 0 ...
  chancePerSkill: 2,    // ... plus this per skill level ...
  chanceMax: 55,        // ... at most this
  fullMin: 25,          // an emptying body bites less: the chance scales from fullMin % (empty) to 100 % (full)
  iceMinus: 15,         // fishing through the ice: this much less
  // a water body's stock (catches): cap = clamp(tiles x capPer / 10, capMin, capMax); it refills regenPct of the cap a day
  // (v0.9.1: was 8 / 3 / 160 / 8 %: a river held 160 catches and gave 12 back a day; now 30 and 6)
  capPer: 3, capMin: 3, capMax: 30, regenPct: 20,
  bodyMax: 600,         // the flood fill that measures a body stops here (tiles)
  lakeMin: 60,          // a closed body this big is a lake, a smaller one a pond
  fluidMin: 2,          // a cavern pool or flooded tile needs this fluid depth to hold fish
  ambientR: 12,         // once a body's stock is spent, each living blindfish or mere eel within this many tiles is one more catch
  maxSpots: 400,        // marked tiles in all
  scanK: 12,            // candidate tiles a fisher weighs at once (nearest first)
  // the early-food advisor: once per hold, when the stores hold this many days of food or fewer (after the first day)
  advDays: 10, advHours: 72,
});

/** The kinds of water a spot can lie on (fishing.js waterKind). */
export const WATERS = Object.freeze(['river', 'lake', 'pond', 'sea', 'pool', 'mere', 'deep']);
/** Plain words for each kind of water (peek card and sheet). */
export const WATER_WORDS = Object.freeze({ river: 'a river', lake: 'a lake', pond: 'a pond', sea: 'the sea', pool: 'a cavern pool', mere: 'the Sunless Mere', deep: 'a pool of the Reach' });
/** Living wild creatures that count as fish stock where they swim (js/data/animals.js). */
export const AMBIENT = Object.freeze({ blindfish: 'catch_blindfish', mere_eel: 'catch_mereeel' });

const ALL_SEASONS = null, ANY_BIOME = null;
/**
 * The fish. item: the raw catch row below. waters: kinds of water it lives in. biomes: hold biomes (js/data/realm/biomes.js)
 * or null for any. seasons: 0 thaw, 1 high sun, 2 ashfall, 3 deep cold (null: all year). w: weight among those that fit.
 * n: units of raw catch one catch gives. Cavern waters ignore the season and the biome.
 */
export const SPECIES = Object.freeze([
  Object.freeze({ id: 'trout', item: 'catch_trout', waters: ['river'], biomes: ['greenvale', 'elderwood', 'highcrag', 'taiga', 'moor', 'redscar'], seasons: [0, 1, 2], w: 30, n: 3 }),
  Object.freeze({ id: 'perch', item: 'catch_perch', waters: ['river', 'lake', 'pond'], biomes: ANY_BIOME, seasons: ALL_SEASONS, w: 24, n: 2 }),
  Object.freeze({ id: 'carp', item: 'catch_carp', waters: ['lake', 'pond'], biomes: ['greenvale', 'fen', 'ashlands', 'saltflat', 'ruins', 'elderwood'], seasons: [1, 2], w: 26, n: 4 }),
  Object.freeze({ id: 'eel', item: 'catch_eel', waters: ['river', 'lake', 'sea'], biomes: ['fen', 'shore', 'greenvale', 'elderwood'], seasons: [0, 2], w: 18, n: 3 }),
  Object.freeze({ id: 'crayfish', item: 'catch_crayfish', waters: ['river', 'pond'], biomes: ANY_BIOME, seasons: [1, 2], w: 16, n: 1 }),
  Object.freeze({ id: 'pike', item: 'catch_pike', waters: ['lake', 'river'], biomes: ['taiga', 'tundra', 'highcrag', 'moor', 'greenvale'], seasons: [2, 3], w: 18, n: 5 }),
  Object.freeze({ id: 'herring', item: 'catch_herring', waters: ['sea', 'river'], biomes: ['shore'], seasons: ALL_SEASONS, w: 34, n: 2 }),
  Object.freeze({ id: 'loach', item: 'catch_loach', waters: ['river', 'pond', 'lake'], biomes: ['ashlands', 'redscar', 'saltflat'], seasons: ALL_SEASONS, w: 22, n: 1 }),
  Object.freeze({ id: 'char', item: 'catch_char', waters: ['lake', 'river'], biomes: ['tundra', 'taiga', 'highcrag'], seasons: [3, 0], w: 20, n: 3 }),
  Object.freeze({ id: 'blindfish', item: 'catch_blindfish', waters: ['pool', 'mere'], biomes: ANY_BIOME, seasons: ALL_SEASONS, w: 30, n: 2 }),
  Object.freeze({ id: 'mereeel', item: 'catch_mereeel', waters: ['mere', 'pond'], biomes: ['fen'], seasons: ALL_SEASONS, w: 14, n: 3 }),
  Object.freeze({ id: 'glowfin', item: 'catch_glowfin', waters: ['mere', 'deep'], biomes: ANY_BIOME, seasons: ALL_SEASONS, w: 12, n: 2 }),
]);
/** What bites when nothing else fits the water (a perch is in every pond, a blindfish in every cave). */
export const FALLBACK = Object.freeze({ surface: 'perch', cavern: 'blindfish' });

/** The early-food letter (js/game/colony/advisor.js). {left}: 'N more days' of food; {who}: 'all N of us' (or 'one'). */
export const ADVICE = Object.freeze({
  title: 'The stores are running low',
  text: 'The food we brought will feed {who} for about {left}. Nothing else feeds the hold yet, and hunger comes quickly once the sacks are empty.\n\n'
    + 'Plant a field: Zones > Grow on open soil; crops take a season, so start now. Fish: mark water as a Fishing spot and build a Fishery to clean the catch. '
    + 'Hunt: Orders > Hunt on the wild game. Forage: Orders > Harvest on berry bushes and wild plants. Caravans sell food for coin when they call.',
  choices: Object.freeze(['We will see to it']),
});

const raw = (id, name, value, text) => ({ id, name, cat: 'catch', stack: 50, mass: 1, value, shelfD: 2, art: 'food', text });
export const DATA = {
  itemCat: [
    // a new leaf under Food: the Food store keeps it; no trader sells or buys it, so no caravan stock roll changes
    { id: 'catch', name: 'Fresh catch', parent: 'food' },
  ],
  item: [
    raw('catch_trout', 'Brook trout', 7, 'Speckled and quick, from cold running water. Clean it at a Fishery.'),
    raw('catch_perch', 'Reed perch', 5, 'A striped fish of slow water and reed beds. Clean it at a Fishery.'),
    raw('catch_carp', 'Mudcarp', 6, 'A heavy bronze fish that wallows in warm still water. Clean it at a Fishery.'),
    raw('catch_eel', 'Silver eel', 8, 'Long and strong; it runs to the sea in autumn. Clean it at a Fishery.'),
    raw('catch_crayfish', 'Stone crayfish', 6, 'Small and armoured, from under river stones. Clean it at a Fishery.'),
    raw('catch_pike', 'Ice pike', 9, 'A long-jawed hunter of cold lakes, fished through the ice. Clean it at a Fishery.'),
    raw('catch_herring', 'Shore herring', 5, 'Silver fish that come in shoals along the coast. Clean it at a Fishery.'),
    raw('catch_loach', 'Cinder loach', 6, 'A small whiskered fish of warm, mineral water. Clean it at a Fishery.'),
    raw('catch_char', 'Rime char', 8, 'Red-bellied fish of the coldest lakes. Clean it at a Fishery.'),
    raw('catch_blindfish', 'Blindfish', 7, 'Pale and eyeless, from the still pools of the caverns. Clean it at a Fishery.'),
    raw('catch_mereeel', 'Mere eel', 8, 'A dark slick eel of the fens and the Sunless Mere. Clean it at a Fishery.'),
    raw('catch_glowfin', 'Glowfin', 12, 'Its fins shine faintly blue in the deep dark. Clean it at a Fishery.'),
  ],
  structure: [
    { id: 'fishery', name: 'Fishery', cat: 'workshops', tags: ['food'], kind: 'construct', size: [2, 2], cost: { wood: 30 }, work: 90, hp: 250, band: 'camp',
      workbench: { workType: 'cook', autoBills: [{ recipe: 'clean_catch', mode: 'forever', n: 1 }, { recipe: 'rack_dry_fish', mode: 'until', n: 20 }] }, flags: ['flammable'], art: 'farm', stage: '2',
      text: 'A gutting table and drying racks. A Cook cleans the raw catch into fish for the kitchen, and hangs fish on the racks to dry.' },
  ],
  recipe: [
    { id: 'clean_catch', name: 'Clean fish', bench: ['fishery'], in: [{ cat: 'catch', n: 4 }], out: [{ k: 'fish', n: 4 }],
      skill: 'cooking', work: 15, minSkill: 0, quality: false, xp: 150, stage: '2', text: 'Gut, scale and fillet the raw catch: fish for the kitchen, the smokehouse or the salt.' },
    { id: 'rack_dry_fish', name: 'Dry fish on racks', bench: ['fishery'], in: [{ k: 'fish', n: 10 }], out: [{ k: 'smokedfish', n: 7 }],
      skill: 'cooking', work: 30, minSkill: 0, quality: false, xp: 300, stage: '2', waitH: 24, text: 'Fillets hung in the wind for a day: they keep for weeks. A smokehouse wastes less.' },
  ],
};
