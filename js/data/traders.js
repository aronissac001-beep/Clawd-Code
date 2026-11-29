// Trader caravan types (doc 9.8; owner G, logic K). buyPct/sellPct: the price the colony pays and
// gets, as a percent of base value, before the Envoy's Social adjusts it.
// Stage 2 (14.8 row G): the Camp pedlar and the five Hamlet and Village caravans of 9.8. river: the
// caravan comes by barge and needs a river on the map.
//
// W4.7 (EMBERCROWN-WORLD.md 4.5, section 5 row 9): one caravan per new civ kind, each with its people's and region's
// goods. They are gated on PEOPLES2 (all('trader') leaves them out until W4.8 flips it, so every legacy caravan roll
// is unchanged) and carry no faction: the civ kinds that send them fill no role (G7, faction key c<n>). CIV_TRADER
// says which civ kind sends which (its people, the art its caravan walks with, and its cause: the reason the letter
// names, F26); trade.js sends them only from a realm source of that kind (tradersFrom) and never from the legacy
// schedule (tradersNow).
const P2 = 'PEOPLES2';
/** Civ kind -> { trader id, people, art (the caravan's walkers), cause (the letter's reason) }. */
export const CIV_TRADER = Object.freeze({
  warren: Object.freeze({ trader: 'warren_cart', people: 'murrow', art: 'colonist.murrow', cause: 'Grain for tools: the warrens trade what their fields give for iron they cannot dig.' }),
  court: Object.freeze({ trader: 'pearl_court', people: 'tarnfolk', art: 'colonist.tarnfolk', cause: 'The Mere court trades pearls and shell where water meets the hold.' }),
  synod: Object.freeze({ trader: 'kiln_synod', people: 'kilnfolk', art: 'colonist.kilnfolk', cause: 'The synod buys coal and ore, and sells what its kilns make of them.' }),
  drovers: Object.freeze({ trader: 'drover_herd', people: 'wendrel', art: 'colonist.wendrel', cause: 'The drovers pass on their seasonal road with herds, wool and felt.' }),
  wardens: Object.freeze({ trader: 'warden_barter', people: 'sylvari', art: 'colonist.sylvari', cause: 'The Rootwardens barter herbs and fibre with holds that spare the old trees.' }),
  lamps: Object.freeze({ trader: 'lamp_traders', people: 'lamplost', art: 'colonist.lamplost', cause: 'Lantern-traders come up from the caverns to the cavern mouth.' }),
});
export const DATA = {
  trader: [
    { id: 'pedlar', name: 'Pedlar', tier: 'camp', faction: 'league', sells: ['rawfood', 'cloth', 'tools', 'herbs', 'gems'], buys: ['goods', 'art', 'meals'],
      buyPct: 140, sellPct: 60, text: 'A lone pedlar with a mule: a little of everything, now and then a gem.' },
    { id: 'ironmonger', name: 'Ironmonger', tier: 'hamlet', faction: 'league', sells: ['ingots', 'tools', 'weapons', 'fuel'], buys: ['ore', 'gems', 'goods'],
      buyPct: 140, sellPct: 60, text: 'Metals, tools and weapons.' },
    { id: 'clothier', name: 'Clothier', tier: 'hamlet', faction: 'league', sells: ['cloth', 'leather', 'apparel', 'fibre'], buys: ['animal', 'goods', 'art'],
      buyPct: 140, sellPct: 60, text: 'Cloth, leather and clothes; buys hides, wool and fine work.' },
    { id: 'grainbarge', name: 'Grain barge', tier: 'hamlet', faction: 'league', sells: ['rawfood', 'preserved', 'drink', 'animal'], buys: ['goods', 'tools', 'ingots'],
      buyPct: 130, sellPct: 60, river: true, text: 'Comes up the river with grain, seed, salted food and livestock.' },
    { id: 'hunters', name: 'Hollow-hunter company', tier: 'hamlet', faction: 'hearthwatch', sells: ['weapons', 'armour', 'medicine'], buys: ['meals', 'preserved', 'drink', 'medicine'],
      buyPct: 150, sellPct: 60, text: 'Veterans of the watch: silver weapons and medicine, and a soldier for hire.' },
    { id: 'gembroker', name: 'Gem broker', tier: 'village', faction: 'league', sells: ['gems', 'art'], buys: ['art', 'gems', 'goods'],
      buyPct: 150, sellPct: 70, text: 'Gems and jewellery; pays well for art.' },
    // ---- W4.7: the caravans of the new civs (gated; see CIV_TRADER) ----
    { id: 'warren_cart', name: 'Warren cart', tier: 'camp', sells: ['rawfood', 'preserved', 'drink', 'herbs'], buys: ['tools', 'ingots', 'goods'],
      buyPct: 130, sellPct: 65, gate: P2, text: 'Murrow carters with grain, preserves and burrow ale; they want tools and good iron.' },
    { id: 'pearl_court', name: 'Mere court caravan', tier: 'hamlet', sells: ['gems', 'glass', 'fibre', 'rawfood'], buys: ['preserved', 'cloth', 'tools'],
      buyPct: 145, sellPct: 65, gate: P2, text: 'Tarnfolk of the Mere court with pearls, shell inlay and reed paper; they buy salted food and cloth.' },
    { id: 'kiln_synod', name: 'Kiln synod wagons', tier: 'hamlet', sells: ['ingots', 'gems', 'weapons'], buys: ['fuel', 'ore'],
      buyPct: 150, sellPct: 75, gate: P2, text: 'Kilnfolk wagons with embersteel and heartstone; they pay well for coal and ore.' },
    { id: 'drover_herd', name: 'Drover herd', tier: 'camp', sells: ['animal', 'leather', 'cloth', 'fibre'], buys: ['meals', 'drink', 'tools'],
      buyPct: 135, sellPct: 60, gate: P2, text: 'Wendrel drovers on their seasonal road: livestock, hides, wool and felt for food and drink.' },
    { id: 'warden_barter', name: 'Rootwarden barter', tier: 'camp', sells: ['herbs', 'medicine', 'fibre', 'rawfood'], buys: ['art', 'cloth', 'goods'],
      buyPct: 140, sellPct: 60, gate: P2, text: 'Rootwardens with herbs and fibre from the old groves; they will not buy timber.' },
    { id: 'lamp_traders', name: 'Lantern-traders', tier: 'camp', sells: ['gems', 'glass', 'herbs'], buys: ['meals', 'preserved', 'fuel'],
      buyPct: 140, sellPct: 65, gate: P2, text: 'Lamplost from the caverns with cave gems and glowcap; they want food and fuel.' },
  ],
};
