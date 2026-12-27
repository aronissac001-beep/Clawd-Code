// Prosperity tiers (hold ranks; doc 8.4; owner G, logic K). File order is tier order.
// waystones -1 = unlimited. A rank is reached when its wealth, living colonists, finished structures (`bld`: each one
// built at least once) and known techs (`techs`) all hold for a game day. Ranks never drop.
// v0.6.2 (no Hearth): the Hearth levels are gone. Each gate that asked for a Hearth level asks for what that level
// cost the hold instead: Banked (masonry, 20 iron ingots; Hamlet, Village) is a finished forge (iron worked), Roaring
// (steel; Hold) a finished blast furnace. Stronghold and Crownhold asked for a level 4 no hold could build (they were
// never reached); they now ask for two Crown-era techs each, so they come late, after the Hold rank opens the era.
// Deviation from 8.4 (X 2.7 balance, bot v2 over seeds 1-5): Hamlet at 6,000 wealth (was 8,000) and Village
// at 20,000 (was 25,000). A careful 5-7 colonist hold has about 6,000 at day 25 and 20,000 by day 60-70
// (items at full value, buildings at half); at the doc's figures no seed reached Hamlet by day 25 or
// Village by day 70 (14.8 G).
// Z2.9 (F27): ranks, not unlocks. A rank changes who arrives (migrants, nobles, caravans), the threat
// scale, the research eras and how many Waystones stand; it gates no structure (js/data/structures/*.js
// rows carry a `band` label, not a `tier` gate).
export const DATA = {
  tier: [
    { id: 'camp', name: 'Camp', abbr: 'C', i: 0, wealth: 0, colonists: 0, waystones: 1, text: 'Kindling era: beasts, thieves and the first caravans.' },
    { id: 'hamlet', name: 'Hamlet', abbr: 'H', i: 1, wealth: 6000, colonists: 5, bld: ['forge'], waystones: 3, text: 'Forge era: more caravans, and reavers.' },
    { id: 'village', name: 'Village', abbr: 'V', i: 2, wealth: 20000, colonists: 9, bld: ['forge'], waystones: 6, text: 'Hold era: sappers, and settlers who come in groups.' },
    { id: 'hold', name: 'Hold', abbr: 'Ho', i: 3, wealth: 70000, colonists: 14, bld: ['blastfurnace'], waystones: 10, text: 'Crown era: sieges, and breaches from the deep.' },
    { id: 'stronghold', name: 'Stronghold', abbr: 'S', i: 4, wealth: 160000, colonists: 20, bld: ['blastfurnace'], techs: ['coinage', 'lawcodes'], waystones: 16,
      text: 'A name in the vale: larger raids and richer visitors.' },
    { id: 'crownhold', name: 'Crownhold', abbr: 'Cr', i: 5, wealth: 350000, colonists: 26, bld: ['blastfurnace'], techs: ['crucible', 'aqueducts'], waystones: -1,
      text: 'The crown of the vale. There is no end here, only the years to come.' },
  ],
};
