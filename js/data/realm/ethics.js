// Civ ethics (EMBERCROWN-WORLD.md 4.4, G13; OWNER G). Read by js/game/realm/civs.js and history.js.
//
// A civ's ethic vector is 8 numbers, -2..+2, in the axis order below (APPEND-ONLY: the vector is saved in the
// realm record's civ rows). Until W4 gives js/data/ancestries.js its `ethic` field, PEOPLE_ETHIC holds the four
// existing peoples' vectors here; a people missing from both is neutral (all 0, G12).

export const ETHIC_AXES = Object.freeze(['trees', 'deep', 'fire', 'water', 'beasts', 'dead', 'coin', 'law']);

/** Base vectors per people id (4.3 Values column, read as ethics); W4 moves these to the ancestry rows. */
export const PEOPLE_ETHIC = Object.freeze({
  human: [0, 0, 0, 0, 0, 1, 1, 1],
  sylvari: [2, -1, 0, 0, 1, 0, 0, 0],
  deepforge: [0, 2, 1, 0, 0, 1, 0, 0],
  emberkin: [-1, 0, 2, 0, -1, 0, 0, -1],
  // PEOPLES3 (the same vectors as their ancestry rows' `ethic`)
  quillet: [0, 1, 0, -1, 0, 1, 0, 1],
  ostrel: [0, -2, 0, 1, 1, -1, 1, -1],
  rillkin: [1, -1, 0, 1, 1, 0, 1, -1],
  lithen: [0, 2, -1, 1, 0, 2, -1, 1],
  corvane: [0, -1, 0, 0, 1, 1, 1, 0],
  // ROSTER4 (v0.7.1; the same vectors as their ancestry rows' `ethic`): civs only in a gv 4 world
  murrow: [0, -1, -1, 0, 0, 1, 1, 0],
  tarnfolk: [0, 0, -1, 2, -1, 0, 0, 1],
  wendrel: [0, -1, 0, 0, 1, 0, 1, -1],
});

/**
 * Relation numbers (2.3 step 2, 4.4): rel = base - perDist * L1(ethics) + sharedHome + pact bonuses + amity
 * - compete - grievances. `amity` accrues `amityRate` a year of peaceful contact up to `amityMax` (it is what
 * lets neighbours of one mind reach the pact line); grievances fade `griefFade` a year.
 */
export const REL = Object.freeze({
  base: 40, perDist: 8, sharedHome: 5, compete: 10, competeGap: 3, pact: 10,
  amityRate: 1, amityMax: 40, griefFade: 1, griefMax: 120,
  /** grievance added for: a site razed, a site taken, tribute paid, an oath broken, a split, a kin figure slain. */
  grief: { razed: 25, taken: 15, tribute: 8, oath: 30, split: 20, kin: 10 },
  /** a civ's vector: its people's plus up to +-1 on `jitterAxes` seeded axes, clamped to -2..2 (4.4). */
  jitterAxes: 2,
});

/** Oath names (4.4): "the <a>-and-<b> pact" or "the <c> <d>"; original wording. */
export const OATH_PARTS = Object.freeze({
  a: ['Salt', 'Ash', 'Iron', 'Reed', 'Ember', 'Stone', 'Horn', 'Bread', 'Lamp', 'Thorn', 'Wool', 'Copper'],
  b: ['Ash', 'Water', 'Oak', 'Bone', 'Honey', 'Slate', 'Ember', 'Barley', 'Silver', 'Ice'],
  c: ['Open', 'Long', 'Quiet', 'Twin', 'Grey', 'Kept', 'Bright', 'Low', 'First', 'Mended'],
  d: ['Hand', 'Road', 'Cup', 'Knot', 'Gate', 'Fire', 'Table', 'Bridge', 'Hearth', 'Word'],
});

// ---- Refusals, envoy demands and oaths in the hold (4.4; W4.5, read by js/game/colony/diplomacy.js) ----------------
// Live only in a hold with its realm record, once PEOPLES2 is on (or once the hold carries a diplomacy record: G31).

/**
 * Goods a civ refuses (4.4 Refusals): a civ whose vector holds `sign` x 2 on `axis` will not take them. A good matches
 * when its item id is in `items`, or its material (the stack's m) is in `mats` (and, with `cats`, its item category is
 * one of them). APPEND-ONLY: the row index is saved in the offence record.
 */
export const REFUSE = Object.freeze([
  { id: 'oldgrowth', axis: 'trees', sign: 1, name: 'old-growth timber', items: [], mats: ['elderwood'] },
  { id: 'meresalt', axis: 'water', sign: 1, name: 'Mere-salt goods', items: ['shell'], mats: ['shell'] },
  { id: 'quenched', axis: 'fire', sign: 1, name: 'water-quenched steel', items: [], mats: ['steel'], cats: ['weapons', 'tools', 'apparel'] },
  { id: 'beastgoods', axis: 'beasts', sign: 1, name: 'leather and bone goods', items: ['leather', 'hide', 'bone'], mats: ['leather', 'fur'] },
  { id: 'grave', axis: 'dead', sign: 1, name: 'grave goods', items: ['burialurn', 'sarcophagus', 'corpse'], mats: [] },
]);

/**
 * Selling refused goods anyway escalates, one step per offence against the same civ (4.4): 1 the caravan leaves early,
 * 2 an ambush (the incident of the highest tier reached in `ambush`, `ambushH` hours after the offence, caused by that
 * civ), 3 and after a siege cause (the civ's goodwill falls to `siegeGw` or lower, so it is hostile, and it is listed in
 * the siege record). Each offence also costs `gw` goodwill with that civ.
 */
export const OFFENCE = Object.freeze({
  steps: ['leave', 'ambush', 'siege'], gw: -5, siegeGw: -45, ambushH: 10,
  ambush: [['camp', 'thieves'], ['hamlet', 'reaver_raid']],
});

/**
 * Envoy demands (4.4 table). `kind`: the civ kind that asks (null: any kind); `liege`: only the hold's liege asks it.
 * `cond`: depth (mine nothing below `level` on the side facing the civ's nearest site), mere (keep `keepPct` of the
 * Mere's water), forge (a forge burning at the deadline: one of `blds`), goods (hand over `n` of `k` at the deadline),
 * fell (fell no more than `n` surface trees: `plants`), coins (pay `n` coins, plus `perTier` a tier of the hold), levy
 * (send one grown colonist for `days`; they come back with `melee` more Melee levels, or die with `diePct` percent).
 * `days`: the deadline after the demand is made. `gw`: goodwill [met, failed]. APPEND-ONLY: the row index is saved.
 */
export const DEMANDS = Object.freeze([
  { id: 'warren_depth', kind: 'warren', cond: 'depth', level: -6, days: 20, gw: [6, -12],
    text: 'Dig no deeper than level {level} under our warren side, the {side} of your hold.' },
  { id: 'court_mere', kind: 'court', cond: 'mere', keepPct: 90, days: 20, gw: [6, -12], text: 'Do not drain the Mere.' },
  { id: 'synod_forge', kind: 'synod', cond: 'forge', blds: ['forge', 'bloomery', 'blastfurnace'], days: 10, gw: [5, -10],
    text: 'Keep a forge lit for our people.' },
  { id: 'synod_coal', kind: 'synod', cond: 'goods', k: 'coal', n: 40, days: 10, gw: [6, -8], text: 'Send {n} coal.' },
  { id: 'wardens_fell', kind: 'wardens', cond: 'fell', n: 30, plants: ['oak', 'pine'], days: 40, gw: [8, -15],
    text: 'Fell no more than {n} old trees a year.' },
  { id: 'crown_tithe', kind: 'realm', liege: true, cond: 'coins', n: 60, perTier: 60, days: 10, gw: [5, -15], text: 'Pay the tithe of {n} coins.' },
  { id: 'liege_levy', kind: null, liege: true, cond: 'levy', days: 10, melee: 3, diePct: 20, answerH: 48, gw: [8, -10],
    text: 'Send a levy: one of your people to serve with our host for a season. One in five does not come home.' },
]);

/**
 * Demand pacing: from `tier`, a demand may be made every `everyD` days at `hour`, while fewer than `maxOpen` are open;
 * the asker is a living civ within `reach` regions (Chebyshev) of the hold, or the liege, with a row that fits and no
 * demand of its own within `civGapD` days. Rolls are hash32 of the world, the day and the row (never s.rng).
 */
export const DEMAND_PACE = Object.freeze({ tier: 'hamlet', everyD: 12, hour: 9, maxOpen: 2, reach: 10, civGapD: 40 });

/**
 * Oaths (4.4). A civ in reach whose goodwill is `offerAt` or more offers its oath (a choice letter, `answerH` hours,
 * declined by default), at most one offer open, and the same civ again after `reofferD` days. Swearing: +`swearGw`.
 * Breaking (a sworn civ's demand failed, or refused goods pressed on it): `breakGw` with that civ and `everyGw` with
 * every other living civ ("oathbreaker"), and an Annals event.
 */
export const OATH = Object.freeze({ offerAt: 25, answerH: 48, reofferD: 40, hour: 10, swearGw: 5, breakGw: -30, everyGw: -10 });

/** Letter words for refusals, demands and oaths ({civ}, {oath}, {goods}, {name}, {what} fill in). Original wording. */
export const DIPLO_TEXT = Object.freeze({
  refuseTitle: 'Goods refused',
  refuse: ['The traders of {civ} will not touch {goods}. They pack up and leave early.',
    'The traders of {civ} will not forget the {goods} we pressed on them. Their kin mean to ambush the hold.',
    'Word of the {goods} has reached the halls of {civ}. They now count the hold among their enemies.'],
  refuseWhy: 'The traders of {civ} will not take {goods}.',
  ambushWhy: '{civ} take revenge for the {goods} the hold pressed on their traders.',
  demandTitle: 'An envoy of {civ}',
  tribute: 'Pay the season\'s tribute of {n} coins.',
  demand: '{civ} ask: {what} They will judge the hold in {days} days.',
  metTitle: 'A demand met',
  met: '{civ} are satisfied: the hold did as they asked.',
  failedTitle: 'A demand failed',
  failed: '{civ} are angered: the hold did not do as they asked.',
  levyChoices: ['Send one', 'Refuse'],
  levyNone: 'No one can be spared for the levy of {civ}.',
  levyGone: '{name} leaves to serve with the host of {civ} for a season.',
  levyBack: '{name} comes home from the host of {civ}, hardened by a season of drill and battle.',
  levyDied: '{name} fell while serving with the host of {civ}, far from the hold.',
  oathTitle: 'An oath offered',
  oathOffer: '{civ} offer to swear {oath} with the hold. A sworn oath binds: to break it shames the hold before every people.',
  oathChoices: ['Swear the oath', 'Not now'],
  sworn: 'The hold swore {oath} with {civ}.',
  brokenTitle: 'Oathbreaker',
  broken: 'The hold broke {oath}, sworn with {civ}. Every people of the world hears of it.',
});
