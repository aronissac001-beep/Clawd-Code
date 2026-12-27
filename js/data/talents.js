// v0.11.2: what each talent (js/data/perks.js) does, in numbers. The rules are in js/game/people/talents.js; the
// words a player reads are the perk rows' own `text`, and tools/tests/talents.test.mjs holds each one to its effect.
export const TALENT = Object.freeze({
  // work speed, percent of the usual
  propPct: 200, buildPct: 150, trapPct: 200, engravePct: 200,
  // what the hands bring in, percent more
  orePct: 25, ingotPct: 25, mealPct: 25, cropPct: 25,
  legendaryPct: 33,          // of a Crownsmith's masterworks
  refundPct: 100,            // of a structure a Salvager takes down
  // the sickbed
  fieldTend: 15,             // tending quality where there is no infirmary
  taintPer: 20,              // Grey Taint points a Taintbreaker's round takes out, over good care's own
  // the fight
  guardPct: 75,              // harm that gets past a Shieldwall on a held spot
  duelPct: 150,              // harm to captains, champions and nemeses
  dreadPts: 15, dreadR: 6,   // morale a foe loses near a Warcry
  burnArrowPct: 125,
  watchPct: 75,              // the time between an Overwatch's shots on a held spot
  weakPct: 20, weakX: 3,     // Deadeye: chance of a weak spot, and its harm
  volleyHit: 10,             // points of hit chance for the archers of a Volley Captain's squad
  bladePct: 120,             // harm of a weapon an Ashquencher forged
  // folk and beasts
  tamePermille: 200, bargainPct: 5,
});
