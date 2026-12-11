// Research: eras and techs (doc 7.12; owner G, logic K). cost in lore points; discover halves or
// zeroes the cost when an event happens (event names are C8, core/events.js; k narrows it to one
// kind, as deed goals do).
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
    { id: 'tanning', name: 'Tanning', era: 'kindling', cost: 80, discover: { event: 'butchered', effect: 'free' }, text: 'The tannery: leather and fur. Free after the first butchering.' },
    { id: 'pottery', name: 'Pottery', era: 'kindling', cost: 80, discover: { event: 'oreFound', k: 'clay', effect: 'half' }, text: 'Potter\'s wheel and brick kiln: jars, fine pottery and bricks. Half cost once clay is mined.' },
    { id: 'charcoal', name: 'Charcoal', era: 'kindling', cost: 60, text: 'The charcoal kiln: wood becomes smelting fuel.' },
    { id: 'hunting', name: 'Hunting', era: 'kindling', cost: 60, text: 'Hunting game, the hunter\'s lodge and the fisher\'s hut.' },
    { id: 'herbalism', name: 'Herbalism', era: 'kindling', cost: 100, discover: { event: 'harvested', k: 'herbs', effect: 'half' }, text: 'The apothecary: poultices and candles. Half cost after the first herbs are picked.' },
    { id: 'roofing', name: 'Roofing', era: 'kindling', cost: 60, text: 'Build roofs over open ground; cottages and the palisade.' },
    // ---- Hearth (Hamlet) ----
    { id: 'smithing', name: 'Smithing', era: 'hearth', cost: 250, text: 'Bronze, iron tools, axes, swords, helms, shields and iron bands.' },
    // (Z2: Kindling, so a young hold's tavern has drink of its own; a Hearth-era brewery left a Camp's tavern dry)
    { id: 'brewing', name: 'Brewing', era: 'kindling', cost: 100, text: 'The brewery and fermenting casks: ale, mead and berry wine.' },
    { id: 'milling', name: 'Milling', era: 'hearth', cost: 150, text: 'The windmill, flour and bread.' },
    { id: 'weaving', name: 'Weaving', era: 'hearth', cost: 150, text: 'The loom: linen and wool cloth.' },
    { id: 'tailoring', name: 'Tailoring', era: 'hearth', cost: 150, text: 'The tailor\'s bench: clothes, leather gear, bandages and carpets.' },
    { id: 'husbandry', name: 'Animal husbandry', era: 'hearth', cost: 200, discover: { event: 'tamed', effect: 'half' }, text: 'Pens, coops, troughs and cheese. Half cost after the first taming.' },
    { id: 'smokehouse', name: 'Smokehouse', era: 'hearth', cost: 120, text: 'Smoked meat and fish keep six times as long; trail rations.' },
    { id: 'supports', name: 'Support pillars', era: 'hearth', cost: 120, discover: { event: 'caveRumble', effect: 'free' }, text: 'Mine headframes and stone doors. Free after the first cave-in warning.' },
    { id: 'watchtowers', name: 'Watchtowers', era: 'hearth', cost: 150, text: 'Archer platforms, barracks, the alarm bell and deadfalls.' },
    // ---- Hold (Village) ----
    { id: 'steel', name: 'Steel', era: 'hold', cost: 500, text: 'The blast furnace: steel, steel helms, tower shields and halberds.' },
    { id: 'glassblowing', name: 'Glassblowing', era: 'hold', cost: 300, text: 'The glassworks: glass, windows, lanterns and vials.' },
    { id: 'jewellery', name: 'Jewellery', era: 'hold', cost: 350, discover: { event: 'gemFound', effect: 'half' }, text: 'The jeweller: cut gems, rings, amulets and circlets. Half cost on the first gem.' },
    { id: 'sculpture', name: 'Sculpture', era: 'hold', cost: 300, text: 'The sculptor\'s studio: statues and figurines.' },
    { id: 'medicine2', name: 'Medicine II: salves', era: 'hold', cost: 300, text: 'Healing salves, sleeping draughts and the surgery table.' },
    { id: 'prospecting', name: 'Prospecting', era: 'hold', cost: 250, discover: { event: 'discovery', k: 'vault', effect: 'free' }, text: 'Silver and gold smelting and the survey table. Free on the first vault.' },
    { id: 'waterworks', name: 'Waterworks', era: 'hold', cost: 350, text: 'The watermill, the water wheel and the hand pump.' },
    { id: 'masonry2', name: 'Masonry II', era: 'hold', cost: 300, text: 'Reinforced walls, iron-bound gates and stone houses.' },
    { id: 'siegecraft', name: 'Siegecraft', era: 'hold', cost: 450, text: 'The ballista, the stone tower and the crossbow.' },
    { id: 'lanterns', name: 'Lantern-making', era: 'hold', cost: 250, text: 'Lantern posts, signal beacons and ward stones.' },
    { id: 'mechanisms', name: 'Mechanisms', era: 'hold', cost: 400, text: 'Levers, pressure plates, locked gates, floodgates and linked deadfalls.' },
    // ---- Kindling, appended ----
    { id: 'bloomery', name: 'Bloomery smelting', era: 'kindling', cost: 60, discover: { event: 'oreFound', effect: 'free' }, text: 'The bloomery and the forge: ore and coal become ingots, ingots become picks and spears. Free once ore is found.' },
    // ---- Crown (Hold tier), appended (EMBERCROWN-CITY.md 8.2, C4.1): rows 33-40. No row is free and none has a discover
    // rule, so research.js learns none of them by itself and an old hold's bitset decodes to the same techs. ----
    { id: 'coinage', name: 'Coinage', era: 'crown', cost: 400, text: 'The mint: silver and gold ingots are struck into coins, and the treasury keeps them. Coins pay tribute and tithe at full value.' },
    { id: 'lawcodes', name: 'Law codes', era: 'crown', cost: 350, text: 'The court hall and the judge\'s bench; the Order and Labour laws can be written.' },
    { id: 'guildcharters', name: 'Guild charters', era: 'crown', cost: 300, text: 'The guildhall, raised in three tiers, and the apprentice bench. A guildhall counts double for its guild.' },
    { id: 'aqueducts', name: 'Aqueducts', era: 'crown', cost: 450, text: 'The aqueduct span carries water across a gap; the cistern holds it and the channel gate shuts it off.' },
    { id: 'irrigation', name: 'Irrigation', era: 'crown', cost: 300, text: 'Ditches and sluices: a field within 3 tiles of a wet ditch yields a fifth more and does not wither in a drought.' },
    { id: 'sanitation', name: 'Sanitation', era: 'crown', cost: 350, text: 'The cesspit, the sewer channel and the bathhouse: foul air clears near a sewer, and less sickness spreads.' },
    { id: 'crucible', name: 'Crucible steel', era: 'crown', cost: 600, text: 'The crucible furnace: steel sealed in clay with charcoal becomes crucible steel, harder than any steel before it.' },
    { id: 'lime', name: 'Lime mortar', era: 'crown', cost: 250, text: 'The lime kiln burns limestone or chalk to quicklime; mortared walls stand half again as strong.' },
    // ---- Works (Crownhold tier or Town scale), appended (EMBERCROWN-CITY.md 8.2, C8.1): rows 41-50. The rows themselves are
    // NOT gated (a gated tech would leave all('tech'), and the bitset is positional); their era is (POWER), so while it is
    // dark none can be researched, discovered or learned from a tablet, and an old hold's bitset decodes to the same techs. ----
    { id: 'axles', name: 'Axles and gears', era: 'works', cost: 400, text: 'Axles and gearboxes carry the turn of a wheel to the benches; the millstone drive and the Mill Race.' },
    { id: 'treadwheel', name: 'Treadwheels', era: 'works', cost: 200, text: 'A great wheel walked by a worker or an ox: power wherever there is a pair of legs.' },
    { id: 'triphammer', name: 'Trip hammers', era: 'works', cost: 350, text: 'The trip hammer and the powered bellows: a forge on a turning drive works a third faster. The Trip-hammer Mill.' },
    { id: 'sawmill', name: 'Sawmill', era: 'works', cost: 300, text: 'The powered saw: beside a carpenter\'s bench on a turning drive, timber is cut twice as fast.' },
    { id: 'lenses', name: 'Lenses', era: 'works', cost: 350, text: 'The lens grinder: lenses, the spyglass (a tower watches one region further) and the lens lantern, which throws its light far.' },
    { id: 'alchemy', name: 'Alchemy', era: 'works', cost: 500, discover: { event: 'crafted', k: 'vials', effect: 'half' },
      text: 'The alchemist\'s bench: acid, saltpetre, quicklime and dyes. Half cost once the glassworks has blown vials.' },
    { id: 'blasting', name: 'Blasting powder', era: 'works', cost: 550, discover: { event: 'caveIn', effect: 'half' },
      text: 'Blast charges break a 3 by 3 block of rock at once. The deep hears it. Half cost after a cave-in.' },
    { id: 'printing', name: 'Printing', era: 'works', cost: 450, text: 'The press prints books on paper, the school teaches the children, and the Printing House; every library hall speeds research.' },
    { id: 'broadsheets', name: 'Broadsheets', era: 'works', cost: 250, text: 'The news board: less unrest within its reach, and the hold\'s fame travels faster.' },
    { id: 'brass', name: 'Brass and bells', era: 'works', cost: 300, text: 'Brass, copper melted down with potash and charcoal, and the clock tower: the day keeps better time and its bell carries the alarm further.' },
    // ---- Gearwork (City scale), appended (EMBERCROWN-CITY.md 8.2, C9.1): rows 50-57. As with the Works rows, the techs are
    // not gated (positional bitset); their era is (GEARWORK), so none can be researched, discovered or read while it is dark. ----
    { id: 'linkage', name: 'Linkage', era: 'gearwork', cost: 450, text: 'Rod lines, repeaters, counters and the water clock: one lever drives up to eight gates and traps, and gates open by the hour.' },
    { id: 'hoists', name: 'Hoists', era: 'gearwork', cost: 400, text: 'The powered hoist: ten stacks at a time between one level and the next, faster than any line of haulers.' },
    { id: 'cartways', name: 'Cartways', era: 'gearwork', cost: 350, text: 'A powered winch draws the carts along their track, and cartway roads join the districts of the city.' },
    { id: 'steam', name: 'Steam engines', era: 'gearwork', cost: 800, text: 'The boiler: fuel and water each hour turn the drive four times as hard as a water wheel. Tend it, or it bursts.' },
    { id: 'pumpworks', name: 'Pump stacks', era: 'gearwork', cost: 400, text: 'The screw pump on the drive: stacked one above another, each lifts water one level.' },
    { id: 'siegeengines', name: 'Siege engines', era: 'gearwork', cost: 600, text: 'The stonethrower, the bolt battery and the siege workshop: engines for the walls and for squads sent abroad.' },
    { id: 'fieldworks', name: 'Field fortification', era: 'gearwork', cost: 350, text: 'Earthworks, sally ports and murder holes, and the Star Bastion, whose points cover each other.' },
    { id: 'emberforge', name: 'Ember forging', era: 'gearwork', cost: 900, text: 'The ember furnace, built on the Ember Layer where the rock runs hot: ember-iron, which no fire softens.' },
  ],
};
