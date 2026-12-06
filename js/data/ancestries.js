// Ancestries (doc 4.1; EMBERCROWN-WORLD.md 4.1, 4.3). Data owner G since W4.1 (F reads it). learn: skill ->
// learning percent; mods: modifier list (13.3); passions: extra passions at generation; look: how many variants
// of each look part the art has (colonist generation rolls 0..n-1; D's colonist kit draws them).
//
// W4 (the ten peoples). Every field after `text` is optional; a field left out is the neutral default of
// js/data/schema.js ANCESTRY_DEFAULTS (ancField). On the four rows that predate W4 the new fields, and `mods2`
// (modifiers they gain: added to `mods` by the people code), are read only while PEOPLES2 is on, so those rows
// play exactly as before until the flag flips (W4.8). The six new rows carry gate: 'PEOPLES2': the registry
// indexes them (def('ancestry', 'murrow') works for tests and explicit callers) but all('ancestry') lists them
// only once the flag is on, so the seeded ancestry roll of generateColonist is unchanged until then.
//   quirk      the drawback, one plain line (4.3, G12); thoughts: role -> thought id for the people code
//   ethic      the 8 axes of js/data/realm/ethics.js ETHIC_AXES (trees, deep, fire, water, beasts, dead, coin, law)
//   homeBiomes biome fit weights 0-3 (realm biomes); settle, water, open, relief, guard, under: history fields
//              (js/data/realm/civkinds.js HISTORY_PEOPLES holds the same numbers for the four old peoples)
//   hunger, carry, trade: percents (food need rate, hauling capacity, trade prices); swim, light (own lantern radius)
//   rig        art (7.2 item 5): height in px, width offset, head shape, part slots
//   drinkLean  T.1 (docs/TAVERN.md 2.9): 'drinks' (default) or 'abstain' (tea or water at the tavern: joy, no inebriation)
//   typeLean C5.1 (EMBERCROWN-CITY.md 6.1, H22): city type -> -2..2, how this people's share leans the type scores (M)
//   circleBias C3.1 (EMBERCROWN-CITY.md 5.8): circle family -> tie strength added when a colonist of this people joins
//              one (guild, temple, house, kin, watch, commons; js/data/city/circles.js FAMILIES); neutral {}
//   lawLean    C3.1 (5.8): law options this people backs, 'law:option' (js/data/laws.js LAW_DATA); a Kin circle of
//              the people backs them in the Moot and may petition for one; neutral []
// Names and wording are original to Embercrown.
const P2 = 'PEOPLES2';

export const DATA = {
  ancestry: [
    { id: 'human', name: 'Human', typeLean: { fairstead: 1, chartertown: 1 }, mods: [], passions: 1, art: 'colonist.human', look: { skin: 6, hair: 4, hairC: 6, beard: 5, cloth: 6 },
      text: 'One extra passion. Underground and open-sky thoughts are halved.',
      playable: 'start', quirk: 'No hard drawback; one extra passion.', values: { coin: 1, order: 1 }, ethic: [0, 0, 0, 0, 0, 1, 1, 1],
      build: { roomTag: 'dining_decent', thought: 'build_human' }, homeBiomes: { greenvale: 3, shore: 3, moor: 2, taiga: 1, fen: 1, elderwood: 1 },
      settle: 'town', lifespan: [18, 60, 90], relations: {}, rig: { h: 15, w: 0, head: 'oval', parts: [] }, circleBias: { house: 1 }, lawLean: ['justice:standard', 'tithe:tenth'] },
    { id: 'sylvari', name: 'Thornwake', typeLean: { breadhold: 2, havenhold: 1 }, learn: { growing: 125, animals: 125 }, mods: [], art: 'colonist.sylvari', look: { skin: 4, hair: 4, hairC: 6, beard: 1, cloth: 6 },
      text: 'Growing and Animals learn faster; happier among trees, pressed under stone.',
      playable: 'start', quirk: 'Needs the open sky: two days without it and they suffer.', needs: ['sky'], ethic: [2, -1, 0, 0, 1, 0, 0, 0],
      build: { mats: ['capwood', 'elderwood'], thought: 'build_thornwake' }, homeBiomes: { elderwood: 3, greenvale: 2, taiga: 2 }, settle: 'grove',
      band: 'surface', lifespan: [30, 140, 220], rig: { h: 15, w: 0, head: 'thin', parts: ['ears'] }, circleBias: { temple: 1 }, lawLean: ['faith:free'] },
    { id: 'deepforge', name: 'Deepforge', typeLean: { deephall: 2, anvilseat: 1 }, learn: { mining: 125, smithing: 125 }, mods: [{ key: 'move.speed', op: 'pct', value: -8 }], art: 'colonist.deepforge',
      look: { skin: 5, hair: 4, hairC: 6, beard: 5, cloth: 6 }, text: 'Mining and Smithing learn faster; at home under rock, a little slow on foot.',
      playable: 'start', quirk: 'Slow on foot, and sour about surface work in the rain.', values: { craft: 2, kin: 1 }, ethic: [0, 2, 1, 0, 0, 1, 0, 0],
      mods2: [{ key: 'work.dark', op: 'pct', value: 20 }], thoughts: { rain_work: 'rain_on_the_beard' },
      build: { mats: ['granite', 'basalt', 'marble', 'slate'], roomTag: 'engraved', thought: 'build_deepforge' }, homeBiomes: { highcrag: 3, redscar: 3, moor: 1, tundra: 1 },
      settle: 'hold', relief: 1, guard: 3, band: 'middle', lifespan: [25, 110, 180], rig: { h: 13, w: 1, head: 'broad', parts: [] }, circleBias: { guild: 1 }, lawLean: ['monopoly:on', 'hours:long'] },
    { id: 'emberkin', name: 'Emberkin', typeLean: { bulwark: 2, anvilseat: 1 }, learn: { melee: 125 }, mods: [{ key: 'dmg.fire', op: 'pct', value: -50 }, { key: 'cold.rate', op: 'pct', value: 50 }, { key: 'break.minor', op: 'add', value: 4 }],
      art: 'colonist.emberkin', look: { skin: 4, hair: 4, hairC: 4, beard: 3, cloth: 6 }, text: 'Melee learns faster; fire hurts them half as much, cold half again as much. Quick tempered.',
      playable: 'start', quirk: 'Heat-lovers: comfortable from 18 to 35 C, and cold hurts them half again as much.', comfortC: [18, 35],
      values: { valour: 2, order: -1 }, ethic: [-1, 0, 2, 0, -1, 0, 0, -1], build: { mats: ['brick', 'basalt'], roomTag: 'forge_near', thought: 'build_emberkin' },
      homeBiomes: { ashlands: 3, redscar: 2, saltflat: 2 }, settle: 'town', lifespan: [16, 50, 75], rig: { h: 15, w: 1, head: 'broad', parts: ['tusks'] }, circleBias: { watch: 1 }, lawLean: ['justice:harsh', 'militia:on'] },

    // ---- New peoples (W4; gated until PEOPLES2) -------------------------------------------------------------
    { id: 'murrow', name: 'Murrow', typeLean: { deephall: 1, breadhold: 1 }, gate: P2, learn: { growing: 125, mining: 110, cooking: 115 },
      mods: [{ key: 'move.speed', op: 'pct', value: -5 }, { key: 'work.dig.soil', op: 'pct', value: 100 }],
      art: 'colonist.murrow', look: { skin: 4, hair: 3, hairC: 4, beard: 1, cloth: 6 },
      text: 'Small burrowers: Growing and Cooking learn faster, and they dig soil twice as fast. Happiest in a snug room.',
      playable: 'start', quirk: 'Close ceilings: content in rooms of 9 tiles or fewer, uneasy in a grand hall; carry a quarter less.', carry: 75,
      values: { kin: 2, thrift: 2, valour: -1 }, ethic: [0, -1, -1, 0, 0, 1, 1, 0], thoughts: { small: 'snug_burrow', grand: 'hall_too_wide' },
      build: { roomTag: 'burrow', thought: 'build_murrow' }, relations: { deepforge: 1, sylvari: 1, emberkin: -1 },
      homeBiomes: { greenvale: 3, fen: 2, moor: 2 }, settle: 'warren', band: 'topsoil', lifespan: [14, 45, 70],
      rig: { h: 11, w: 1, head: 'round', parts: ['snout', 'ridge', 'hands'], hairless: true }, circleBias: { kin: 1 }, lawLean: ['hours:rest', 'gates:kin_first'] },
    { id: 'tarnfolk', name: 'Tarnfolk', typeLean: { havenhold: 1, fairstead: 1 }, gate: P2, learn: { cooking: 140, medicine: 110 }, mods: [],
      art: 'colonist.tarnfolk', look: { skin: 4, hair: 4, hairC: 6, beard: 1, cloth: 6 },
      text: 'Pool-dwellers who swim as easily as they walk. Cooking (fishing and brewing) learns fast, Medicine a little faster.',
      playable: 'start', quirk: 'Must stay damp; heat hurts them, and draining still water is sacrilege.', needs: ['damp'], swim: true, comfortC: [6, 22],
      values: { kin: 1, order: 1 }, ethic: [0, 0, -1, 2, -1, 0, 0, 1], thoughts: { drained: 'water_drained', drained_mere: 'mere_drained' },
      build: { mats: ['shell'], roomTag: 'bath', thought: 'build_tarnfolk' }, relations: { lamplost: 1, murrow: 1, kilnfolk: -1 },
      homeBiomes: { fen: 3, shore: 3, greenvale: 1 }, settle: 'stilt', water: true, lifespan: [20, 80, 130],
      rig: { h: 14, w: 0, head: 'oval', parts: ['frills', 'stripe', 'hands'], hairless: true }, circleBias: { temple: 1 }, lawLean: ['faith:free', 'gates:open'] },
    { id: 'wendrel', name: 'Wendrel', typeLean: { bulwark: 1, fairstead: 1 }, gate: P2, learn: { animals: 140, melee: 115 },
      mods: [{ key: 'move.speed', op: 'pct', value: 10 }],
      art: 'colonist.wendrel', look: { skin: 4, hair: 4, hairC: 5, beard: 1, cloth: 6 },
      text: 'Tall horned herders: Animals learns fast, they carry half again as much, walk faster and bargain a little better.',
      playable: 'start', quirk: 'Big appetite, and they need the open sky: two days under rock and they suffer.', hunger: 130, needs: ['sky'], carry: 150, trade: 105,
      values: { hospitality: 2, valour: 1, order: -1 }, ethic: [0, -1, 0, 0, 1, 0, 1, -1],
      build: { mats: ['wool', 'wood'], roomTag: 'long_hall', thought: 'build_wendrel' }, relations: { human: 1, sylvari: 1, lamplost: -1 },
      homeBiomes: { moor: 3, saltflat: 3, highcrag: 2, tundra: 1 }, settle: 'nomad', band: 'surface', lifespan: [20, 70, 110],
      rig: { h: 16, w: 1, head: 'long', parts: ['horns', 'mantle', 'hooves'] }, circleBias: { watch: 1 }, lawLean: ['trade:free'] },
    { id: 'lamplost', name: 'Lamplost', typeLean: { havenhold: 2, lanternhold: 1 }, gate: P2, learn: { cooking: 130, animals: 125, mining: 115 },
      mods: [{ key: 'need.light', op: 'pct', value: 0 }, { key: 'glare.sun', op: 'pct', value: -20 }],
      art: 'colonist.lamplost', look: { skin: 3, hair: 3, hairC: 3, beard: 1, cloth: 6 },
      text: 'Pale cavern folk who carry their own lantern. No fear of the dark; Cooking, Animals and Mining learn faster.',
      playable: 'semi', quirk: 'Dark-born: the open sun by day dazzles them (slower work, a bad thought), and they pocket things left unstored.', light: 2,
      values: { coin: 1, order: -1, kin: 1 }, ethic: [0, 1, -1, 1, 0, 0, 1, -1], thoughts: { glare: 'sun_glare', lamp: 'lichen_lit' },
      build: { roomTag: 'lit_gallery', thought: 'build_lamplost' }, homeBiomes: {}, settle: 'warren', under: true, band: 'hollows', lifespan: [18, 55, 85],
      rig: { h: 14, w: -1, head: 'thin', parts: ['lantern'] }, circleBias: { kin: 1 }, lawLean: ['gates:closed'] },
    { id: 'kilnfolk', name: 'Kilnfolk', typeLean: { anvilseat: 2 }, gate: P2, learn: { smithing: 140, masonry: 125 },
      mods: [{ key: 'move.speed', op: 'pct', value: -10 }, { key: 'dmg.fire', op: 'pct', value: -75 }],
      art: 'colonist.kilnfolk', look: { skin: 3, hair: 1, hairC: 3, beard: 1, cloth: 4 },
      text: 'Living fired stone with an ember at the heart. Smithing (smelting too) and Masonry learn fast; never ill.',
      playable: 'semi', quirk: 'Eat coal, never meals; need a fire near; rest dormant 4 hours by heat; mended by masons, not healers.',
      diet: 'mineral', needs: ['heat'], sleepH: 0, dormantH: 4, heal: 'mason', births: 'rite', comfortC: [20, 45],
      values: { craft: 2, order: 1 }, ethic: [-1, 1, 2, -2, 0, 0, 0, 1], thoughts: { quenched: 'forge_quenched' },
      build: { mats: ['brick', 'basalt'], roomTag: 'hearth_niche', thought: 'build_kilnfolk' }, relations: { emberkin: 1, deepforge: 1, tarnfolk: -1, sylvari: -1 },
      homeBiomes: { ashlands: 3, redscar: 2 }, settle: 'kiln', guard: 2, band: 'deep', lifespan: [40, 200, 320],
      rig: { h: 13, w: 2, head: 'broad', parts: ['cracks', 'core', 'crown'], hairless: true }, circleBias: { guild: 1 }, lawLean: ['hours:long'] },
    { id: 'greyborn', name: 'Greyborn', typeLean: { lanternhold: 1, shrinehold: 1 }, gate: P2, learn: { medicine: 120, lore: 120, melee: 90 }, mods: [{ key: 'mood.scale', op: 'pct', value: -50 }],
      art: 'colonist.greyborn', look: { skin: 3, hair: 3, hairC: 2, beard: 2, cloth: 4 },
      text: 'Touched by the Grey and come back quiet. Medicine and Lore learn faster; they sense the Hollow stirring a day early.',
      playable: 'semi', quirk: 'Muted: every thought counts half; others are uneasy around them unless they scorn the old powers.',
      values: { reverence: 2, kin: -1 }, ethic: [0, 0, 0, 0, 0, 2, -1, 0], thoughts: { uneasy: 'uneasy_grey' }, roleRel: { pilgrims: 1, hearthwatch: -1 },
      homeBiomes: { ruins: 3, moor: 1, tundra: 1 }, settle: 'town', lifespan: [20, 70, 100],
      rig: { h: 14, w: 0, head: 'thin', parts: ['wrap'] }, circleBias: { temple: 1 }, lawLean: ['justice:lenient'], drinkLean: 'abstain' },
  ],
};

// C1.4a (EMBERCROWN-CITY.md 1.4 caravan and envoy rows): the season each people sends its caravans (`tradeSeason`)
// and its envoys (`envoySeason`). Kept beside DATA, not on the rows, until the C11 schema gains the two fields
// (request to js/data/schema.js); a people left out plays the neutral default. Read with ancSeason(id, kind).
export const SEASON_DEFAULTS = Object.freeze({ tradeSeason: 'highsun', envoySeason: 'ashfall' });
export const ANCESTRY_SEASONS = Object.freeze({
  sylvari: Object.freeze({ tradeSeason: 'ashfall' }),        // the harvest of the groves
  deepforge: Object.freeze({ tradeSeason: 'thaw' }),         // the passes open and the forges have wintered
  tarnfolk: Object.freeze({ tradeSeason: 'thaw', envoySeason: 'highsun' }),   // the meres thaw first
  wendrel: Object.freeze({ envoySeason: 'thaw' }),           // the herds move out
  kilnfolk: Object.freeze({ tradeSeason: 'deepcold' }),      // the kilns burn all winter
});
/** A people's trade or envoy season ('tradeSeason' | 'envoySeason'), the neutral default when it names none. */
export const ancSeason = (id, kind) => {
  const r = ANCESTRY_SEASONS[id];
  return (r && r[kind]) || SEASON_DEFAULTS[kind];
};

// C6.1 (EMBERCROWN-CITY.md 7.3, lore trade): the techs each people knows (`knows`, research.js tech ids). An allied
// or trade-pact civ of this people sells a manuscript (a research discount) or sends a scholar who halves one of
// these techs' cost; sheltered migrants of the people bring the same knowledge (Kilnfolk: glass half price). Kept
// beside DATA, not on the rows, until the C11 schema gains the field (request to js/data/schema.js, like
// ANCESTRY_SEASONS); a people left out knows nothing to trade (neutral default []). Read with ancKnows(id).
export const KNOWS_DEFAULT = Object.freeze([]);
export const ANCESTRY_KNOWS = Object.freeze({
  human: Object.freeze(['coinage', 'lawcodes']),
  sylvari: Object.freeze(['herbalism', 'husbandry']),
  deepforge: Object.freeze(['smelting', 'steel']),
  emberkin: Object.freeze(['smithing', 'siegecraft']),
  murrow: Object.freeze(['milling', 'irrigation']),
  tarnfolk: Object.freeze(['brewing', 'waterworks']),
  wendrel: Object.freeze(['tanning']),
  lamplost: Object.freeze(['lanterns', 'prospecting']),
  kilnfolk: Object.freeze(['glassblowing', 'crucible']),
  greyborn: Object.freeze(['sanitation']),
});
/** The techs a people knows (7.3), the neutral default [] when it names none. */
export const ancKnows = (id) => ANCESTRY_KNOWS[id] || KNOWS_DEFAULT;
