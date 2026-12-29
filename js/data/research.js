// Technologies: the rows (doc 7.12; owner G) and the tree that says how each is learned (TREE below; logic: colony/knowledge.js).
// Nothing is bought (v0.10.0): `cost` is a weight (0 is known from the start; the rest only divides an old hold's banked
// lore), `era` a label, and `discover` a rule of before v0.10.0; an old hold's conversion reads all three.
// The tech list is POSITIONAL: s.colony.techs is a bitset by index in this list (K, research.js), so
// it is APPEND ONLY. Stage 2 (14.8 row G): the Kindling, Hearth and Hold eras, Mechanisms included.
// The Crown era (Hold tier) is filled by C4.1 (EMBERCROWN-CITY.md 8.2): eight techs appended after Bloomery smelting.
// An era may later carry `scale` (8.1: it opens at a tier OR a scale rank; Works and Gearwork, C8 and C9); Crown opens by tier.
// Deviation from the 7.12 table: the bloomery's own tech, Bloomery smelting, is a Kindling tech
// (the 1b bloomery is a Camp building, and the forge Hamlet needs works its iron), free
// on the first ore. Smelting stays the Forge-era (id 'hearth') tech of 7.12 and opens the alloys (bronze).

export const DATA = {
  era: [
    { id: 'kindling', name: 'Kindling', tier: 'camp' },
    { id: 'hearth', name: 'Forge', tier: 'hamlet' },   // v0.6.2: the id stays (saves, tablets); shown as the Forge era
    { id: 'hold', name: 'Hold', tier: 'village' },
    { id: 'crown', name: 'Crown', tier: 'hold' },
    // C8.1 (8.1): Works opens at the Crownhold tier OR the Town scale. Gated on POWER (dark until C8.8): all('era') leaves it
    // out and research.js eraOpen treats a gated era as closed, so no hold researches, discovers or reads a tablet into it.
    { id: 'works', name: 'Works', tier: 'crownhold', scale: 'town', gate: 'POWER' },
    // C9.1 (8.1): Gearwork opens at the City scale. The era schema needs a tier, so it carries the top one (Crownhold) as well;
    // gated on GEARWORK (dark until C9.7), so eraOpen keeps it closed whatever the tier or scale until then.
    { id: 'gearwork', name: 'Gearwork', tier: 'crownhold', scale: 'city', gate: 'GEARWORK' },
  ],
  tech: [
    // 0-2: Stages 1a and 1b (do not move)
    { id: 'masonry', name: 'Masonry', era: 'kindling', cost: 0, text: 'Mason bench, stone blocks and stone walls.' },
    { id: 'carpentry', name: 'Carpentry', era: 'kindling', cost: 0, text: 'Carpenter bench, beds and tables.' },
    { id: 'smelting', name: 'Smelting', era: 'hearth', cost: 200, discover: { event: 'oreFound', effect: 'free' }, text: 'Alloys at the bloomery: copper and tin become bronze.' },
    // ---- Kindling (Camp) ----
    { id: 'cooking', name: 'Cooking', era: 'kindling', cost: 0, text: 'Campfire meals and the butcher\'s table.' },
    { id: 'fletching', name: 'Fletching', era: 'kindling', cost: 80, text: 'The fletcher\'s bench: shortbows and longbows.' },
    { id: 'tanning', name: 'Tanning', era: 'kindling', cost: 80, discover: { event: 'butchered', effect: 'free' }, text: 'The tannery: leather and fur.' },
    { id: 'pottery', name: 'Pottery', era: 'kindling', cost: 80, discover: { event: 'oreFound', k: 'clay', effect: 'half' }, text: 'Potter\'s wheel and brick kiln: jars, fine pottery and bricks.' },
    { id: 'charcoal', name: 'Charcoal', era: 'kindling', cost: 60, text: 'The charcoal kiln: wood becomes smelting fuel.' },
    { id: 'hunting', name: 'Hunting', era: 'kindling', cost: 60, text: 'Hunting game, the hunter\'s lodge and the fisher\'s hut.' },
    { id: 'herbalism', name: 'Herbalism', era: 'kindling', cost: 100, discover: { event: 'harvested', k: 'herbs', effect: 'half' }, text: 'The apothecary: poultices and candles.' },
    { id: 'roofing', name: 'Roofing', era: 'kindling', cost: 60, text: 'Build roofs over open ground; cottages and the palisade.' },
    // ---- Hearth (Hamlet) ----
    { id: 'smithing', name: 'Smithing', era: 'hearth', cost: 250, text: 'Bronze, iron tools, axes, swords, helms, shields and iron bands.' },
    // (Z2: Kindling, so a young hold's tavern has drink of its own; a Hearth-era brewery left a Camp's tavern dry)
    { id: 'brewing', name: 'Brewing', era: 'kindling', cost: 100, text: 'The brewery and fermenting casks: ale, mead and berry wine.' },
    { id: 'milling', name: 'Milling', era: 'hearth', cost: 150, text: 'The windmill, flour and bread.' },
    { id: 'weaving', name: 'Weaving', era: 'hearth', cost: 150, text: 'The loom: linen and wool cloth.' },
    { id: 'tailoring', name: 'Tailoring', era: 'hearth', cost: 150, text: 'The tailor\'s bench: clothes, leather gear, bandages and carpets.' },
    { id: 'husbandry', name: 'Animal husbandry', era: 'hearth', cost: 200, discover: { event: 'tamed', effect: 'half' }, text: 'Pens, coops, troughs and cheese.' },
    { id: 'smokehouse', name: 'Smokehouse', era: 'hearth', cost: 120, text: 'Smoked meat and fish keep six times as long; trail rations.' },
    { id: 'supports', name: 'Support pillars', era: 'hearth', cost: 120, discover: { event: 'caveRumble', effect: 'free' }, text: 'Mine headframes and stone doors.' },
    { id: 'watchtowers', name: 'Watchtowers', era: 'hearth', cost: 150, text: 'Archer platforms, barracks, the alarm bell and deadfalls.' },
    // ---- Hold (Village) ----
    { id: 'steel', name: 'Steel', era: 'hold', cost: 500, text: 'The blast furnace: steel, steel helms, tower shields and halberds.' },
    { id: 'glassblowing', name: 'Glassblowing', era: 'hold', cost: 300, text: 'The glassworks: glass, windows, lanterns and vials.' },
    { id: 'jewellery', name: 'Jewellery', era: 'hold', cost: 350, discover: { event: 'gemFound', effect: 'half' }, text: 'The jeweller: cut gems, rings, amulets and circlets.' },
    { id: 'sculpture', name: 'Sculpture', era: 'hold', cost: 300, text: 'The sculptor\'s studio: statues and figurines.' },
    { id: 'medicine2', name: 'Medicine II: salves', era: 'hold', cost: 300, text: 'Healing salves, sleeping draughts and the surgery table.' },
    { id: 'prospecting', name: 'Prospecting', era: 'hold', cost: 250, discover: { event: 'discovery', k: 'vault', effect: 'free' }, text: 'Silver and gold smelting and the survey table.' },
    { id: 'waterworks', name: 'Waterworks', era: 'hold', cost: 350, text: 'The watermill, the water wheel and the hand pump.' },
    { id: 'masonry2', name: 'Masonry II', era: 'hold', cost: 300, text: 'Reinforced walls, iron-bound gates and stone houses.' },
    { id: 'siegecraft', name: 'Siegecraft', era: 'hold', cost: 450, text: 'The ballista, the stone tower and the crossbow.' },
    { id: 'lanterns', name: 'Lantern-making', era: 'hold', cost: 250, text: 'Lantern posts, signal beacons and ward stones.' },
    { id: 'mechanisms', name: 'Mechanisms', era: 'hold', cost: 400, text: 'A lever works four things, not two. Pressure plates, water gauges, listening horns, floodgates and raising bridges.' },
    // ---- Kindling, appended ----
    { id: 'bloomery', name: 'Bloomery smelting', era: 'kindling', cost: 60, discover: { event: 'oreFound', effect: 'free' }, text: 'The bloomery and the forge: ore and coal become ingots, ingots become picks and spears.' },
    // ---- Crown (Hold tier), appended (EMBERCROWN-CITY.md 8.2, C4.1): rows 33-40. No row is free and none has a discover
    // rule, so research.js learns none of them by itself and an old hold's bitset decodes to the same techs. ----
    { id: 'coinage', name: 'Coinage', era: 'crown', cost: 400, text: 'The mint: silver and gold ingots are struck into coins, and the treasury keeps them. Coins pay tribute and tithe at full value.' },
    { id: 'lawcodes', name: 'Law codes', era: 'crown', cost: 350, text: 'The court hall and the judge\'s bench; the Order and Labour laws can be written.' },
    { id: 'guildcharters', name: 'Guild charters', era: 'crown', cost: 300, text: 'The guildhall, raised in three tiers, and the apprentice bench. A guildhall counts double for its guild.' },
    { id: 'aqueducts', name: 'Aqueducts', era: 'crown', cost: 450, text: 'The aqueduct span carries water across a gap; the cistern holds it and the channel gate shuts it off.' },
    { id: 'irrigation', name: 'Irrigation', era: 'crown', cost: 300, text: 'Ditches and sluices: a field within 3 tiles of a wet ditch yields a quarter more and does not wither in a drought.' },
    { id: 'sanitation', name: 'Sanitation', era: 'crown', cost: 350, text: 'The cesspit, the sewer channel and the bathhouse: foul air clears in a room with a sewer, and less sickness spreads.' },
    { id: 'crucible', name: 'Crucible steel', era: 'crown', cost: 600, text: 'The crucible furnace: steel sealed in clay with charcoal becomes crucible steel, harder than any steel before it.' },
    { id: 'lime', name: 'Lime mortar', era: 'crown', cost: 250, text: 'The lime kiln burns limestone or chalk to quicklime; mortared walls stand half again as strong.' },
    // ---- Works (Crownhold tier or Town scale), appended (EMBERCROWN-CITY.md 8.2, C8.1): rows 41-50. The rows themselves are
    // NOT gated (a gated tech would leave all('tech'), and the bitset is positional); their era is (POWER), so while it is
    // dark none can be researched, discovered or learned from a tablet, and an old hold's bitset decodes to the same techs. ----
    { id: 'axles', name: 'Axles and gears', era: 'works', cost: 400, text: 'Iron-shod shafts and brass bearings: shafts and gears carry any load. The Mill Race.' },
    { id: 'treadwheel', name: 'Treadwheels', era: 'works', cost: 200, text: 'A better treadwheel, geared and greased: each one gives a third more power.' },
    { id: 'triphammer', name: 'Trip hammers', era: 'works', cost: 350, text: 'The trip hammer and the powered bellows: a forge on a turning drive works a third faster. The Trip-hammer Mill.' },
    { id: 'sawmill', name: 'Sawmill', era: 'works', cost: 300, text: 'The powered saw: beside a carpenter\'s bench on a turning drive, timber is cut twice as fast.' },
    { id: 'lenses', name: 'Lenses', era: 'works', cost: 350, text: 'The lens grinder: lenses, the spyglass (a tower watches one region further) and the lens lantern, which throws its light far.' },
    { id: 'alchemy', name: 'Alchemy', era: 'works', cost: 500, discover: { event: 'crafted', k: 'vials', effect: 'half' },
      text: 'The alchemist\'s bench: acid, saltpetre, quicklime and dyes.' },
    { id: 'blasting', name: 'Blasting powder', era: 'works', cost: 550, discover: { event: 'caveIn', effect: 'half' },
      text: 'Blast charges break a 3 by 3 block of rock at once. The deep hears it.' },
    { id: 'printing', name: 'Printing', era: 'works', cost: 450, text: 'The press prints books on paper, the school teaches the children, and the Printing House; in every library hall the hold learns faster by doing.' },
    { id: 'broadsheets', name: 'Broadsheets', era: 'works', cost: 250, text: 'The news board: less unrest within its reach, and the hold\'s fame travels faster.' },
    { id: 'brass', name: 'Brass and bells', era: 'works', cost: 300, text: 'Brass, copper melted down with potash and charcoal, and the clock tower: the day keeps better time and its bell carries the alarm further.' },
    // ---- Gearwork (City scale), appended (EMBERCROWN-CITY.md 8.2, C9.1): rows 50-57. As with the Works rows, the techs are
    // not gated (positional bitset); their era is (GEARWORK), so none can be researched, discovered or read while it is dark. ----
    { id: 'linkage', name: 'Linkage', era: 'gearwork', cost: 450, text: 'Rod lines, repeaters, counters and the water clock: one lever works up to eight things, and gates open by the hour.' },
    { id: 'hoists', name: 'Hoists', era: 'gearwork', cost: 400, text: 'The powered hoist: ten stacks at a time between one level and the next, faster than any line of haulers.' },
    { id: 'cartways', name: 'Cartways', era: 'gearwork', cost: 350, text: 'A powered winch draws the carts along their track, and cartway roads join the districts of the city.' },
    { id: 'steam', name: 'Steam engines', era: 'gearwork', cost: 800, text: 'The boiler: fuel and water each hour turn the drive four times as hard as a water wheel. Tend it, or it bursts.' },
    { id: 'pumpworks', name: 'Pump stacks', era: 'gearwork', cost: 400, text: 'The screw pump on the drive: stacked one above another, each lifts water one level.' },
    { id: 'siegeengines', name: 'Siege engines', era: 'gearwork', cost: 600, text: 'The stonethrower, the bolt battery and the siege workshop: engines for the walls and for squads sent abroad.' },
    { id: 'fieldworks', name: 'Field fortification', era: 'gearwork', cost: 350, text: 'Earthworks, sally ports and murder holes, and the Star Bastion, whose points cover each other.' },
    { id: 'emberforge', name: 'Ember forging', era: 'gearwork', cost: 900, text: 'The ember furnace, built on the Ember Layer where the rock runs hot: ember-iron, which no fire softens.' },
    // ---- v0.10.1 MEC (a technology's place is its saved bit: new ones go after this one) ----
    { id: 'simplemachines', name: 'Simple machines', era: 'kindling', cost: 60, text: 'Wooden levers and gates, a treadwheel to walk, shafts and gears, and a hand pump with wooden pipes and tanks. No iron needed.' },
    // ---- v0.10.3 MIX (gated: with the flag off the tree and its bits are as before) ----
    { id: 'mixtures', name: 'Mixtures', era: 'hearth', cost: 150, gate: 'ALCH2', text: 'The Alchemist\'s bench: potions, flasks to throw, coated arrows and siege vessels, from herbs, salts, cave plants and gems.' },
    // ---- v0.11 ELEC: the first electric age (gated 'MODERN'; a technology's place is its saved bit: new ones go after these) ----
    { id: 'electricity', name: 'Electricity', era: 'gearwork', cost: 900, gate: 'MODERN', text: 'The dynamo on a shaft makes current, copper wire carries it through walls and between levels, and the accumulator keeps what is spare.' },
    { id: 'motors', name: 'Electric motors', era: 'gearwork', cost: 900, gate: 'MODERN', text: 'Fit a motor to any machine that runs on a shaft, with one tap: it then runs on current, wherever it stands.' },
    { id: 'growlamps', name: 'Grow lamps', era: 'gearwork', cost: 800, gate: 'MODERN', text: 'A lamp bright enough for crops, hung over a field: they grow underground and through the winter.' },
    { id: 'compressedair', name: 'Compressed air', era: 'gearwork', cost: 800, gate: 'MODERN', text: 'The compressor fills sealed rooms with clean air and drives the miners\' drills near it.' },
    { id: 'refrigeration', name: 'Refrigeration', era: 'gearwork', cost: 1000, gate: 'MODERN', text: 'The chiller makes a cold store that keeps food for months; the electric heater warms a room with no smoke. Both hold the warmth you set.' },
    { id: 'automatic', name: 'Automatic control', era: 'gearwork', cost: 1000, gate: 'MODERN', text: 'The control desk: when a gauge says this, a machine does that, in plain sentences you pick.' },
    { id: 'chemistry', name: 'Chemistry', era: 'gearwork', cost: 900, gate: 'MODERN', text: 'Canisters carry a mixture into a machine: sealant, filters, cleaner, coolant. The sprayer puts any mixture into a room.' },
    { id: 'arcworks', name: 'Arc works', era: 'gearwork', cost: 1200, gate: 'MODERN', text: 'The arc tower: it throws stored current at the nearest foes.' },
  ],
};

// ---- The branching tree and learning by doing (v0.10.0; js/game/colony/knowledge.js) ----------------
// Each technology above gains (merged below, so ids and row order never move):
//   branch  the part of the tree it is drawn in (TECH_BRANCHES)
//   pre     the technologies it builds on: it is open when all are known, whatever the hold tier (eras are only a label)
//   learn   the ways the hold comes to understand it, each { by, ev, k?, mat?, any?, n, give?, text }:
//             by    'do' (practice), 'document' (an Old Crown tablet) or 'scholar' (a visitor)
//             ev    the event that counts (js/game/core/events.js); 'tablet' and 'scholar' for the other two
//             k     the kind (an item, a structure, a deposit, a raid's result), mat its material, any: one of several kinds
//                   or materials (a k or mat that is in `any` is only the example a screen points to)
//             n     how many times for the whole of it; give: how much understanding that is (of 1000; 1000 when left out)
// Ways add up. Every technology has a 'do' way worth 1000 that needs nothing but its prerequisites: tools/validate-data.mjs
// proves it, so no hold can get stuck. The old `discover` and "discovered when" rows live on as ways.
export const TECH_BRANCHES = Object.freeze(['stone', 'fire', 'water', 'air', 'craft', 'life', 'war']);
const FURNITURE = ['bed', 'chair', 'table', 'stool', 'bench', 'shelf', 'wardrobe', 'endtable', 'doublebed', 'longtable', 'bunk', 'cradle', 'beam'];
const MEALS = ['meal', 'finemeal', 'feast', 'stew', 'porridge', 'bread', 'flatbread', 'rootroast', 'mushbroth', 'omelette', 'meatpie', 'fishpie'];
const GEMS = ['amber', 'garnet', 'sapphire', 'emerald', 'ruby', 'heartstone'];
const TREE = {
  masonry: { branch: 'stone', pre: [], learn: [
    { by: 'do', ev: 'mined', n: 20, text: 'Mine 20 tiles of rock.' },
  ] },
  carpentry: { branch: 'craft', pre: [], learn: [
    { by: 'do', ev: 'built', n: 10, text: 'Build 10 things.' },
  ] },
  smelting: { branch: 'fire', pre: ['bloomery'], learn: [
    { by: 'do', ev: 'crafted', k: 'ingot', n: 16, text: 'Smelt 16 loads of ingots.' },
    { by: 'do', ev: 'oreFound', n: 1, give: 300, text: 'Find ore or coal in the rock.' },
  ] },
  cooking: { branch: 'life', pre: [], learn: [
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 5, text: 'Cook 5 meals.' },
  ] },
  fletching: { branch: 'war', pre: ['carpentry'], learn: [
    { by: 'do', ev: 'crafted', k: 'woodshield', any: ['woodshield', 'club', 'quarterstaff', 'spikedclub', 'kiteshield', 'spear'], n: 12, text: 'Make 12 wooden shields, clubs, staves or spears.' },
  ] },
  tanning: { branch: 'life', pre: ['cooking'], learn: [
    { by: 'do', ev: 'butchered', n: 1, text: 'Butcher an animal.' },
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 60, text: 'Cook 60 meals.' },
  ] },
  pottery: { branch: 'fire', pre: ['masonry'], learn: [
    { by: 'do', ev: 'oreFound', k: 'clay', n: 1, give: 500, text: 'Find a vein of clay.' },
    { by: 'do', ev: 'mined', mat: 'clay', n: 20, text: 'Dig 20 tiles of clay.' },
    { by: 'do', ev: 'crafted', k: 'block', n: 80, text: 'Cut 80 loads of blocks.' },
  ] },
  charcoal: { branch: 'fire', pre: [], learn: [
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 60, text: 'Cook 60 meals over a fire.' },
    { by: 'do', ev: 'mined', mat: 'coal', n: 20, text: 'Mine 20 tiles of coal.' },
  ] },
  hunting: { branch: 'life', pre: ['cooking'], learn: [
    { by: 'do', ev: 'butchered', k: 'meat', n: 4, text: 'Butcher 4 animals.' },
    { by: 'do', ev: 'harvested', k: 'berries', any: ['berries', 'herbs'], n: 40, text: 'Pick 40 berry bushes or herbs.' },
    { by: 'do', ev: 'tamed', n: 6, text: 'Tame 6 animals.' },
  ] },
  herbalism: { branch: 'life', pre: [], learn: [
    { by: 'do', ev: 'harvested', k: 'herbs', n: 1, give: 500, text: 'Pick herbs for the first time.' },
    { by: 'do', ev: 'harvested', k: 'herbs', n: 12, text: 'Pick herbs 12 times.' },
    { by: 'do', ev: 'harvested', n: 250, text: 'Bring in 250 harvests.' },
  ] },
  roofing: { branch: 'stone', pre: ['carpentry'], learn: [
    { by: 'do', ev: 'built', k: 'wall', any: ['wall', 'door', 'palisade'], n: 25, text: 'Build 25 walls or doors.' },
  ] },
  smithing: { branch: 'fire', pre: ['bloomery'], learn: [
    { by: 'do', ev: 'crafted', k: 'ingot', mat: 'iron', n: 12, text: 'Smelt 12 loads of iron.' },
    { by: 'do', ev: 'crafted', k: 'pick', any: ['pick', 'spear'], n: 15, text: 'Forge 15 picks or spears.' },
  ] },
  brewing: { branch: 'life', pre: ['cooking'], learn: [
    { by: 'do', ev: 'harvested', k: 'grain', any: ['grain', 'berries'], n: 40, text: 'Bring in 40 harvests of grain or berries.' },
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 220, text: 'Cook 220 meals.' },
  ] },
  milling: { branch: 'air', pre: ['masonry', 'cooking'], learn: [
    { by: 'do', ev: 'harvested', k: 'grain', n: 60, text: 'Bring in 60 harvests of grain.' },
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 400, text: 'Cook 400 meals.' },
  ] },
  weaving: { branch: 'craft', pre: ['carpentry'], learn: [
    { by: 'do', ev: 'harvested', k: 'flax', n: 15, text: 'Bring in 15 harvests of flax.' },
    { by: 'do', ev: 'crafted', k: 'chair', any: FURNITURE, n: 50, text: 'Make 50 pieces of furniture.' },
  ] },
  tailoring: { branch: 'craft', pre: ['weaving'], learn: [
    { by: 'do', ev: 'crafted', k: 'cloth', n: 6, text: 'Weave 6 batches of cloth.' },   // v0.10.1 BAL: was 20 (160 cloth nothing else uses); bandages wait for this
    { by: 'do', ev: 'crafted', k: 'leather', n: 8, text: 'Tan 8 batches of leather.' },
  ] },
  husbandry: { branch: 'life', pre: ['hunting'], learn: [
    { by: 'do', ev: 'tamed', n: 1, give: 500, text: 'Tame an animal.' },
    { by: 'do', ev: 'tamed', n: 10, text: 'Tame 10 animals.' },
    { by: 'do', ev: 'harvested', n: 400, text: 'Bring in 400 harvests.' },
  ] },
  smokehouse: { branch: 'air', pre: ['cooking', 'masonry'], learn: [
    { by: 'do', ev: 'butchered', k: 'meat', n: 10, text: 'Butcher 10 animals.' },
    { by: 'do', ev: 'crafted', k: 'meal', any: MEALS, n: 450, text: 'Cook 450 meals.' },
  ] },
  supports: { branch: 'stone', pre: ['masonry'], learn: [
    { by: 'do', ev: 'caveRumble', n: 1, text: 'Hear the rock crack before a cave-in.' },
    { by: 'do', ev: 'built', k: 'pillar', any: ['pillar', 'prop'], n: 8, text: 'Set 8 pillars or props.' },
    { by: 'do', ev: 'mined', n: 500, text: 'Mine 500 tiles of rock.' },
  ] },
  watchtowers: { branch: 'war', pre: ['fletching'], learn: [
    { by: 'do', ev: 'crafted', k: 'shortbow', any: ['shortbow', 'longbow'], n: 16, text: 'Make 16 bows.' },
    { by: 'do', ev: 'built', k: 'spiketrap', any: ['spiketrap', 'barricade', 'tower'], n: 15, text: 'Build 15 spike traps, barricades or towers.' },
    { by: 'do', ev: 'raidEnd', k: 'repelled', n: 6, text: 'Drive off 6 raids.' },
  ] },
  steel: { branch: 'fire', pre: ['smelting', 'smithing', 'charcoal', 'pottery'], learn: [
    { by: 'do', ev: 'crafted', mat: 'iron', n: 60, text: 'Make 60 iron things.' },
  ] },
  glassblowing: { branch: 'fire', pre: ['pottery', 'charcoal'], learn: [
    { by: 'do', ev: 'mined', mat: 'sand', n: 30, text: 'Dig 30 tiles of sand.' },
    { by: 'do', ev: 'crafted', k: 'brick', n: 25, text: 'Fire 25 loads of bricks.' },
  ] },
  jewellery: { branch: 'stone', pre: ['smithing'], learn: [
    { by: 'do', ev: 'oreFound', k: 'amber', any: GEMS, n: 1, give: 500, text: 'Uncover a gem.' },
    { by: 'do', ev: 'mined', mat: 'amber', any: GEMS, n: 12, text: 'Mine 12 tiles of gems.' },
    { by: 'do', ev: 'crafted', k: 'bonecraft', any: ['bonecraft', 'bonering', 'figurine'], n: 30, text: 'Carve 30 trinkets of bone or shell.' },
  ] },
  sculpture: { branch: 'stone', pre: ['masonry'], learn: [
    { by: 'do', ev: 'mined', mat: 'marble', n: 20, text: 'Dig 20 tiles of marble.' },
    { by: 'do', ev: 'crafted', k: 'block', n: 250, text: 'Cut 250 loads of blocks.' },
  ] },
  medicine2: { branch: 'life', pre: ['herbalism', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'poultice', any: ['poultice', 'bandage', 'splint', 'tonic', 'salve', 'calmingtea'], n: 80, text: 'Make 80 remedies: poultices, bandages, splints or tonics.' },
    { by: 'scholar', ev: 'scholar', n: 1, give: 1000, text: 'A visiting scholar teaches it.' },
  ] },
  prospecting: { branch: 'stone', pre: ['bloomery'], learn: [
    { by: 'do', ev: 'mined', mat: 'iron', any: ['copper', 'tin', 'iron', 'silver', 'gold'], n: 80, text: 'Mine 80 tiles of metal ore.' },
    { by: 'do', ev: 'discovery', k: 'vault', n: 1, text: 'Open an Old Crown vault.' },
  ] },
  waterworks: { branch: 'water', pre: ['milling', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'flour', n: 50, text: 'Grind 50 loads of flour.' },
    { by: 'do', ev: 'built', k: 'well', n: 2, give: 400, text: 'Dig 2 wells.' },
    { by: 'scholar', ev: 'scholar', n: 1, give: 1000, text: 'A visiting scholar teaches it.' },
    { by: 'do', ev: 'built', k: 'pipe', n: 40, give: 600, text: 'Lay 40 pipes.' },   // v0.10.2 PIPE: valves come with it
  ] },
  masonry2: { branch: 'stone', pre: ['masonry', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'block', n: 120, text: 'Cut 120 loads of blocks.' },
  ] },
  siegecraft: { branch: 'war', pre: ['watchtowers', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'shortbow', any: ['shortbow', 'longbow'], n: 40, text: 'Make 40 bows.' },
    { by: 'do', ev: 'built', k: 'spiketrap', any: ['spiketrap', 'barricade', 'tower', 'platform', 'deadfall'], n: 40, text: 'Build 40 traps, barricades or towers.' },
    { by: 'do', ev: 'raidEnd', k: 'repelled', n: 15, text: 'Drive off 15 raids.' },
    { by: 'document', ev: 'tablet', n: 1, give: 1000, text: 'Read an Old Crown tablet.' },
  ] },
  lanterns: { branch: 'fire', pre: ['glassblowing', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'glass', n: 16, text: 'Make 16 batches of glass.' },
  ] },
  mechanisms: { branch: 'craft', pre: ['smithing', 'carpentry', 'simplemachines'], learn: [
    { by: 'do', ev: 'crafted', k: 'ironbands', any: ['ironbands', 'nails', 'needles'], n: 30, text: 'Forge 30 loads of iron bands, nails or needles.' },
    { by: 'do', ev: 'built', k: 'door', any: ['door', 'spiketrap', 'deadfall', 'stonedoor'], n: 30, text: 'Build 30 doors, traps or deadfalls.' },
    { by: 'document', ev: 'tablet', n: 1, give: 1000, text: 'Read an Old Crown tablet.' },
  ] },
  bloomery: { branch: 'fire', pre: [], learn: [
    { by: 'do', ev: 'oreFound', n: 1, text: 'Find ore or coal in the rock.' },
    { by: 'do', ev: 'mined', n: 120, text: 'Mine 120 tiles of rock.' },
  ] },
  coinage: { branch: 'craft', pre: ['prospecting', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'ingot', any: ['silver', 'gold'], n: 15, text: 'Smelt 15 loads of silver or gold.' },
  ] },
  lawcodes: { branch: 'craft', pre: ['masonry2', 'weaving'], learn: [
    { by: 'do', ev: 'crafted', k: 'book', any: ['book', 'scroll'], n: 15, text: 'Write 15 books or scrolls.' },
  ] },
  guildcharters: { branch: 'craft', pre: ['smelting', 'carpentry', 'masonry'], learn: [
    { by: 'do', ev: 'crafted', n: 1200, text: 'Finish 1200 pieces of work.' },
    { by: 'do', ev: 'masterwork', n: 5, text: 'Make 5 masterworks.' },
  ] },
  aqueducts: { branch: 'water', pre: ['waterworks', 'lime'], learn: [
    { by: 'do', ev: 'built', k: 'pump', any: ['pump', 'well', 'waterwheel', 'watermill'], n: 6, text: 'Build 6 pumps, wells or water wheels.' },
    { by: 'do', ev: 'crafted', k: 'lime', n: 40, text: 'Burn 40 loads of lime.' },
  ] },
  irrigation: { branch: 'water', pre: ['waterworks'], learn: [
    { by: 'do', ev: 'harvested', n: 600, text: 'Bring in 600 harvests.' },
    { by: 'do', ev: 'built', k: 'pump', n: 4, text: 'Build 4 pumps.' },
  ] },
  sanitation: { branch: 'water', pre: ['herbalism', 'lime'], learn: [
    { by: 'do', ev: 'crafted', k: 'soap', n: 25, text: 'Boil 25 loads of soap.' },
    { by: 'do', ev: 'crafted', k: 'poultice', any: ['poultice', 'bandage', 'splint', 'tonic', 'salve', 'calmingtea'], n: 150, text: 'Make 150 remedies.' },
  ] },
  crucible: { branch: 'fire', pre: ['steel'], learn: [
    { by: 'do', ev: 'crafted', mat: 'steel', n: 60, text: 'Make 60 steel things.' },
  ] },
  lime: { branch: 'stone', pre: ['masonry2', 'pottery'], learn: [
    { by: 'do', ev: 'crafted', k: 'brick', n: 45, text: 'Fire 45 loads of bricks.' },
    { by: 'do', ev: 'mined', mat: 'limestone', n: 350, text: 'Mine 350 tiles of limestone.' },
  ] },
  axles: { branch: 'craft', pre: ['mechanisms', 'waterworks'], learn: [
    { by: 'do', ev: 'built', k: 'lever', any: ['lever', 'plate', 'floodgate', 'liftbridge'], n: 6, text: 'Build 6 levers, pressure plates or floodgates.' },
    { by: 'do', ev: 'built', k: 'waterwheel', any: ['waterwheel', 'watermill', 'windmill'], n: 3, text: 'Build 3 water wheels or mills.' },
  ] },
  treadwheel: { branch: 'craft', pre: ['axles'], learn: [
    { by: 'do', ev: 'built', k: 'axle', any: ['axle', 'gearbox'], n: 10, text: 'Set 10 axles or gearboxes.' },
  ] },
  triphammer: { branch: 'craft', pre: ['axles'], learn: [
    { by: 'do', ev: 'crafted', mat: 'iron', any: ['iron', 'steel'], n: 150, text: 'Make 150 iron or steel things.' },
  ] },
  sawmill: { branch: 'craft', pre: ['axles'], learn: [
    { by: 'do', ev: 'crafted', k: 'chair', any: FURNITURE, n: 120, text: 'Make 120 pieces of furniture.' },
  ] },
  lenses: { branch: 'fire', pre: ['glassblowing', 'smithing'], learn: [
    { by: 'do', ev: 'crafted', k: 'lens', any: ['lens', 'vials', 'goblet', 'glassfigurine'], n: 20, text: 'Make 20 lenses, vials or goblets.' },
  ] },
  alchemy: { branch: 'life', pre: ['medicine2', 'glassblowing', 'smokehouse'], learn: [
    { by: 'do', ev: 'crafted', k: 'vials', n: 1, give: 500, text: 'Blow the first glass vials.' },
    { by: 'do', ev: 'crafted', k: 'vials', n: 12, text: 'Blow 12 batches of glass vials.' },
    { by: 'do', ev: 'crafted', k: 'lye', any: ['lye', 'potash', 'soap'], n: 40, text: 'Make 40 loads of lye, potash or soap.' },
  ] },
  blasting: { branch: 'stone', pre: ['alchemy', 'supports', 'weaving'], learn: [
    { by: 'do', ev: 'caveIn', n: 1, give: 500, text: 'Live through a cave-in.' },
    { by: 'do', ev: 'crafted', k: 'saltpetre', any: ['saltpetre', 'acid'], n: 15, text: 'Make 15 loads of saltpetre or acid.' },
    { by: 'do', ev: 'mined', n: 2500, text: 'Mine 2500 tiles of rock.' },
  ] },
  printing: { branch: 'craft', pre: ['weaving', 'mechanisms'], learn: [
    { by: 'do', ev: 'crafted', k: 'paper', n: 60, text: 'Make 60 loads of paper.' },
    { by: 'do', ev: 'crafted', k: 'book', any: ['book', 'scroll'], n: 25, text: 'Write 25 books or scrolls.' },
  ] },
  broadsheets: { branch: 'craft', pre: ['printing'], learn: [
    { by: 'do', ev: 'crafted', k: 'book', n: 20, text: 'Print or write 20 books.' },
    { by: 'do', ev: 'crafted', k: 'paper', n: 120, text: 'Make 120 loads of paper.' },
  ] },
  brass: { branch: 'fire', pre: ['smelting', 'charcoal', 'herbalism'], learn: [
    { by: 'do', ev: 'crafted', mat: 'copper', any: ['copper', 'tin', 'bronze'], n: 60, text: 'Make 60 things of copper, tin or bronze.' },
  ] },
  linkage: { branch: 'craft', pre: ['axles', 'brass'], learn: [
    { by: 'do', ev: 'crafted', k: 'brass', n: 15, text: 'Melt 15 loads of brass.' },
    { by: 'do', ev: 'built', k: 'lever', any: ['lever', 'plate', 'axle', 'gearbox'], n: 14, text: 'Build 14 levers, plates, axles or gearboxes.' },
  ] },
  hoists: { branch: 'craft', pre: ['linkage'], learn: [
    { by: 'do', ev: 'crafted', k: 'gears', n: 12, text: 'Cut 12 sets of gears.' },
    { by: 'do', ev: 'built', k: 'winch', n: 4, text: 'Build 4 winches.' },
  ] },
  cartways: { branch: 'craft', pre: ['linkage'], learn: [
    { by: 'do', ev: 'built', k: 'track', any: ['track', 'ramptrack'], n: 80, text: 'Lay 80 tiles of cart track.' },
    { by: 'do', ev: 'crafted', k: 'gears', n: 20, text: 'Cut 20 sets of gears.' },
  ] },
  steam: { branch: 'air', pre: ['linkage', 'steel'], learn: [
    { by: 'do', ev: 'built', k: 'waterwheel', any: ['waterwheel', 'watermill', 'windmill', 'treadwheel'], n: 8, text: 'Build 8 mills, water wheels or treadwheels.' },
    { by: 'do', ev: 'crafted', k: 'gears', n: 30, text: 'Cut 30 sets of gears.' },
  ] },
  pumpworks: { branch: 'water', pre: ['waterworks', 'linkage'], learn: [
    { by: 'do', ev: 'built', k: 'pump', n: 8, text: 'Build 8 pumps.' },
    { by: 'do', ev: 'crafted', k: 'gears', n: 16, text: 'Cut 16 sets of gears.' },
  ] },
  siegeengines: { branch: 'war', pre: ['siegecraft', 'linkage', 'steel'], learn: [
    { by: 'do', ev: 'built', k: 'ballista', n: 4, text: 'Build 4 ballistas.' },
    { by: 'do', ev: 'crafted', k: 'crossbow', any: ['crossbow', 'bolt'], n: 30, text: 'Make 30 crossbows or loads of bolts.' },
    { by: 'do', ev: 'raidEnd', k: 'repelled', n: 25, text: 'Drive off 25 raids.' },
  ] },
  fieldworks: { branch: 'war', pre: ['siegecraft', 'masonry2'], learn: [
    { by: 'do', ev: 'built', k: 'rwall', any: ['rwall', 'gate', 'stonetower'], n: 40, text: 'Build 40 reinforced walls, gates or stone towers.' },
    { by: 'do', ev: 'raidEnd', k: 'repelled', n: 18, text: 'Drive off 18 raids.' },
  ] },
  emberforge: { branch: 'fire', pre: ['crucible'], learn: [
    { by: 'do', ev: 'crafted', mat: 'cruciblesteel', n: 50, text: 'Make 50 crucible steel things.' },
  ] },
  // ---- v0.10.1 MEC ----
  simplemachines: { branch: 'craft', pre: ['carpentry'], learn: [
    { by: 'do', ev: 'built', k: 'door', any: ['door', 'woodgate', 'fencegate', 'stonedoor', 'gate'], n: 6, text: 'Build 6 doors.' },
    { by: 'do', ev: 'crafted', k: 'chair', any: FURNITURE, n: 20, text: 'Make 20 pieces of furniture.' },
  ] },
  // ---- v0.10.3 MIX ----
  mixtures: { branch: 'life', pre: ['herbalism'], learn: [
    { by: 'do', ev: 'tended', n: 12, text: 'Tend 12 wounds.' },
    { by: 'do', ev: 'harvested', k: 'glowcap', any: ['glowcap', 'dimroot'], n: 30, text: 'Gather glowcap or dimroot from 30 plants.' },
    { by: 'do', ev: 'crafted', k: 'ale', any: ['ale', 'mead', 'wine'], n: 12, text: 'Brew 12 batches of ale, mead or wine.' },
  ] },
  // ---- v0.11 ELEC: learned by going on with the work of what each builds on. A technology waits for what its machines cannot do
  // without: an accumulator for glass, a sprayer for brass, a compressor for current, a chiller for the coolant of Chemistry ----
  electricity: { branch: 'air', pre: ['steam', 'brass', 'glassblowing'], learn: [
    { by: 'do', ev: 'built', k: 'boiler', any: ['boiler', 'steamengine'], n: 6, text: 'Build 6 boilers or steam engines.' },
    { by: 'do', ev: 'crafted', k: 'brass', n: 45, text: 'Melt 45 loads of brass.' },
  ] },
  motors: { branch: 'craft', pre: ['electricity'], learn: [
    { by: 'do', ev: 'built', k: 'dynamo', any: ['dynamo', 'accumulator'], n: 4, text: 'Build 4 dynamos or accumulators.' },
    { by: 'do', ev: 'crafted', k: 'gears', n: 50, text: 'Cut 50 sets of gears.' },
  ] },
  growlamps: { branch: 'life', pre: ['electricity', 'lenses'], learn: [
    { by: 'do', ev: 'crafted', k: 'lens', any: ['lens', 'vials', 'goblet', 'glassfigurine'], n: 50, text: 'Make 50 lenses, vials or goblets.' },
    { by: 'do', ev: 'harvested', n: 900, give: 600, text: 'Bring in 900 harvests.' },
  ] },
  compressedair: { branch: 'air', pre: ['electricity', 'pumpworks'], learn: [
    { by: 'do', ev: 'built', k: 'screwpump', any: ['screwpump', 'pump', 'bellowsfan'], n: 12, text: 'Build 12 pumps, screw pumps or bellows fans.' },
    { by: 'do', ev: 'built', k: 'pipe', n: 150, give: 600, text: 'Lay 150 pipes.' },
  ] },
  refrigeration: { branch: 'water', pre: ['compressedair', 'chemistry'], learn: [
    { by: 'do', ev: 'crafted', k: 'saltpetre', any: ['saltpetre', 'acid'], n: 30, text: 'Make 30 loads of saltpetre or acid.' },
    { by: 'do', ev: 'built', k: 'tank', any: ['tank', 'radiator'], n: 16, text: 'Build 16 tanks or radiators.' },
  ] },
  automatic: { branch: 'craft', pre: ['electricity', 'linkage'], learn: [
    { by: 'do', ev: 'built', k: 'repeater', any: ['repeater', 'counter', 'waterclock', 'rodline', 'watergauge', 'heatgauge', 'airgauge', 'pressuregauge', 'foehorn'], n: 24, text: 'Build 24 rod lines, repeaters, counters or gauges.' },
    { by: 'do', ev: 'crafted', k: 'gears', n: 60, text: 'Cut 60 sets of gears.' },
  ] },
  chemistry: { branch: 'life', pre: ['alchemy', 'mixtures', 'brass'], learn: [
    { by: 'do', ev: 'crafted', k: 'flask', any: ['potion', 'flask', 'coated', 'vessel'], n: 40, text: 'Mix 40 batches of potions, flasks, coated shot or vessels.' },
    { by: 'do', ev: 'crafted', k: 'acid', any: ['acid', 'saltpetre', 'lye', 'potash'], n: 40, text: 'Make 40 loads of acid, saltpetre, lye or potash.' },
  ] },
  arcworks: { branch: 'war', pre: ['motors', 'siegeengines'], learn: [
    { by: 'do', ev: 'built', k: 'ballista', any: ['ballista', 'stonethrower', 'boltbattery'], n: 8, text: 'Build 8 engines for the walls.' },
    { by: 'do', ev: 'raidEnd', k: 'repelled', n: 35, text: 'Drive off 35 raids.' },
  ] },
};
for (const t of DATA.tech) Object.assign(t, TREE[t.id]);

/** Understanding: 1000 is a technology learned. Percents and counts; integers. */
export const KNOW = Object.freeze({
  v: 1, full: 1000,
  deskPct: 25,        // a finished Study desk: practice counts a quarter more
  scholarPct: 25,     // and a quarter more with a scholar in the hold (neither is needed)
  // Old holds: banked lore becomes a head start, once
  bankDone: 3,        // at most this many technologies finished
  bankPart: 600,      // the most any other gets
  srcCap: 120,        // remembered sources
});
