// v0.8 TRD (docs/FEATURES-v08.md F4): the balance of the trade depot and haggling. Read by js/game/colony/trade.js,
// js/game/colony/haggle.js and js/game/work/tradedepot.js while flags.js TRADE2 is on. Integer percents only.
//   noDepotPct   a caravan with no reachable depot pays this percent for your goods and asks 100 + (100 - it) for its own
//   prizePct     a good the trader row `prizes` sells at this percent
//   haggle       up to `tries` asks a visit; an ask of `asks` percent wins when hash3(visit, try, tick) % 100 <
//                base + perSocial x the broker's Social - perPct x pct; `maxFails` failures end haggling for the visit
//   fairPct      a trade whose value is within this percent of the list prices is fair (+1 goodwill)
//   giftPer, giftMax  coins the caravan could not pay are a gift: +1 goodwill per giftPer coins, at most giftMax
//   tileTicks    ticks a caravan takes per tile on its walk from the map edge; edgeTries: edge starts tried
//   lotR         tiles around the depot's unloading spot where stacks are laid; brokerR: a broker stands within this
export const TRADE2 = Object.freeze({
  noDepotPct: 85,
  prizePct: 140,
  haggle: Object.freeze({ base: 60, perSocial: 4, perPct: 3, tries: 3, maxFails: 2, asks: Object.freeze([5, 10, 20]) }),
  fairPct: 10,
  giftPer: 100,
  giftMax: 5,
  tileTicks: 6,
  edgeTries: 6,
  lotR: 3,
  brokerR: 8,
  walkers: Object.freeze([2, 4]),
});
