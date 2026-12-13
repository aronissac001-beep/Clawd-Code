// v0.9 ECO (trade and economy): the balance of moving prices, export goods, coin as items, auto-sell and the treasury
// report. Read by js/game/colony/economy.js (and trade.js through it) while flags.js ECON2 is on. Integer percents only;
// not a registry kind (DATA_FILES reuse entry).
//   cats        the market categories a price index is kept for (top-level item categories; a good's index is its root's)
//   idxMin/Max  a price index (percent of the list price) stays inside these
//   devMax      how far trade can push an index from its target, either way
//   floodCoins  every this many coins of one category sold to a market lowers its index 1 (bought from it: raises it 1)
//   driftPct    each dawn an index moves this percent of the way back to its target (at least 1 point)
//   plentyPct   the target of a category the market's caravans sell (or its people and biome make) drops this much
//   wantPct     the target of a category its caravans buy but do not make rises this much
//   lackPct     the target of a category its biome lacks (biomeLack) rises this much
//   warPct      the target of weapons, armour and medicine (warCats) rises this much while the market's people are at war
//   season      per season (spring, summer, autumn, winter): [[category, +-points]]
//   showPct     a category whose index is this far above 100 is "They want", this far below "They have plenty of"
//   craftCats   the categories auto-sell may sell (crafted goods)
//   autoMax     the highest auto-sell limit (coins a visit); autoStep: the -/+ step on the Treasury
//   seasonsKept seasons of income and spending the treasury report keeps
export const ECON2 = Object.freeze({
  cats: Object.freeze(['raw', 'materials', 'food', 'medicine', 'apparel', 'weapons', 'armour', 'tools', 'furniture', 'art', 'gems', 'goods']),
  idxMin: 50,
  idxMax: 200,
  devMax: 60,
  floodCoins: 20,
  driftPct: 15,
  plentyPct: 20,
  wantPct: 15,
  lackPct: 20,
  warPct: 30,
  warCats: Object.freeze(['weapons', 'armour', 'medicine']),
  biomeLack: Object.freeze({
    greenvale: Object.freeze(['gems', 'tools']), elderwood: Object.freeze(['materials', 'tools']), ruins: Object.freeze(['food']),
    ashlands: Object.freeze(['food', 'apparel']), fen: Object.freeze(['materials', 'tools']), moor: Object.freeze(['furniture', 'materials']),
    taiga: Object.freeze(['food', 'medicine']), tundra: Object.freeze(['food', 'raw']), saltflat: Object.freeze(['food', 'raw']),
    redscar: Object.freeze(['food', 'apparel']), shore: Object.freeze(['materials', 'weapons']), highcrag: Object.freeze(['food', 'apparel']),
  }),
  season: Object.freeze([
    Object.freeze([['raw', 10]]),
    Object.freeze([['food', -10]]),
    Object.freeze([['food', -5], ['apparel', 10]]),
    Object.freeze([['food', 20], ['apparel', 15], ['medicine', 10]]),
  ]),
  showPct: 10,
  craftCats: Object.freeze(['furniture', 'art', 'goods', 'apparel', 'weapons', 'armour', 'tools']),
  autoMax: 2000,
  autoStep: 50,
  seasonsKept: 8,
});
