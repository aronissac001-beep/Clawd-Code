// v0.9 GOL: hold-wide goals (owner GOL; behind GOALS2, js/game/core/flags.js; tests and ?goals2=1 force it with
// js/game/colony/goals.js setGoals2). Logic: js/game/colony/goals.js (the measures, the hourly round robin, pins, the
// rewards); art: js/engine/art/goals.js (one small pixel icon per goal); screen words: js/ui/strings-en.js (gol2.*),
// js/ui/goalsui.js (Hold > Goals and the pinned chip in the top bar).
//
// Goals are optional ambitions the player can browse and pin, in the spirit of a fortress's long-term aims: never
// required, nothing locks behind them and none of them ends the game (there is no win). Progress is read from records
// the hold already keeps (colonists, rooms, stock, the ledger's lifetime counts, the family record, engravings, depth,
// goodwill); one goal is measured each in-game hour, in turn. Reaching one writes a Chronicle line, gives every colonist
// a good thought and adds renown in the goal's domain (js/data/renown.js ids), and the Goals list keeps the day.
// Original names and text only.

/** Balance. */
export const GOALS2 = Object.freeze({
  pinCap: 3,          // goals pinned at once (each shows a chip; the top bar shows the first)
  masterLvl: 15,      // a 'master' measure counts colonists with a craft skill at this level (Master) or more
  grandLvl: 20,       // a 'grand' measure counts colonists with a craft skill at this level (Grandmaster) or more
  fineTier: 3,        // the room tier index (js/data/rooms.js roomTier) that counts as Fine
  friendly: 15,       // goodwill at or above which a neighbour counts as at peace with the hold (Friendly)
});

/** The skills a 'master' or 'grand' measure counts (crafts, not arms or talk). */
export const CRAFT_SKILLS = Object.freeze(['woodcraft', 'masonry', 'smithing', 'tailoring', 'cooking', 'art', 'construction', 'mining']);

/**
 * The goals, in list order. tier: 1 first steps, 2 a growing hold, 3 the work of years. m: the measure
 * (js/game/colony/goals.js MEASURES), n: the count to reach, dom: the renown domain, rn: renown points, icon: the art key
 * (js/engine/art/goals.js ICONS).
 */
export const GOALS = Object.freeze([
  // ---- tier 1: first steps ----
  { id: 'first_year', tier: 1, m: 'years', n: 1, dom: 'delving', rn: 20, icon: 'sun', name: 'A year below the mountain', text: 'Keep the hold going through all four seasons of a year.' },
  { id: 'twenty_souls', tier: 1, m: 'pop', n: 20, dom: 'trade', rn: 20, icon: 'people', name: 'Twenty souls', text: 'Have twenty people living in the hold.' },
  { id: 'first_child', tier: 1, m: 'born', n: 1, dom: 'growing', rn: 20, icon: 'cradle', name: 'A child of the hold', text: 'A child is born in the hold.' },
  { id: 'well_fed', tier: 1, m: 'wellfed', n: 1, dom: 'growing', rn: 25, icon: 'bowl', name: 'Well fed', text: 'Go a whole season without anyone going hungry.' },
  { id: 'first_master', tier: 1, m: 'master', n: 1, dom: 'smithing', rn: 20, icon: 'hammer', name: 'A master\'s hand', text: 'A crafter reaches Master in a craft.' },
  { id: 'first_masterwork', tier: 1, m: 'masterworks', n: 1, dom: 'smithing', rn: 20, icon: 'star', name: 'A masterwork', text: 'Someone makes a masterwork.' },
  { id: 'bridge_builders', tier: 1, m: 'bridges', n: 10, dom: 'trade', rn: 20, icon: 'bridge', name: 'Bridge builders', text: 'Build ten spans of bridge.' },
  { id: 'gate_held', tier: 1, m: 'raids', n: 1, dom: 'arms', rn: 25, icon: 'shield', name: 'The gate held', text: 'Drive off a raid on the hold.' },
  { id: 'first_lore', tier: 1, m: 'researched', n: 5, dom: 'lore', rn: 20, icon: 'scroll', name: 'Scholars\' beginning', text: 'Finish five pieces of research.' },
  { id: 'herd_keepers', tier: 1, m: 'tamed', n: 5, dom: 'growing', rn: 20, icon: 'paw', name: 'Herd keepers', text: 'Tame five animals.' },
  { id: 'into_stone', tier: 1, m: 'depth', n: 5, dom: 'delving', rn: 20, icon: 'pick', name: 'Into the stone', text: 'Dig down five levels below the surface, to the Middle Stone.' },
  // ---- v0.9.4 W9-SHIP glue: battles won (CMB), named masterworks (WSH), the treasury (ECO) ----
  { id: 'first_battle', tier: 1, m: 'battles', n: 1, dom: 'arms', rn: 25, icon: 'shield', name: 'A battle won', text: 'Win a fight with raiders: they are driven off, flee or break and run. People, then Squads, keeps the battle report.' },
  { id: 'first_coffer', tier: 1, m: 'coins', n: 500, dom: 'trade', rn: 20, icon: 'coin', name: 'Coin in the coffer', text: 'Hold 500 coins, in the coffer or in coin stacks.' },
  // ---- tier 2: a growing hold ----
  { id: 'great_hall', tier: 2, m: 'dining', n: 20, dom: 'trade', rn: 40, icon: 'hall', name: 'A great hall', text: 'Furnish a dining hall of Fine value or better with twenty seats.' },
  { id: 'fifty_souls', tier: 2, m: 'pop', n: 50, dom: 'trade', rn: 40, icon: 'people', name: 'Fifty souls', text: 'Have fifty people living in the hold.' },
  { id: 'gem_vault', tier: 2, m: 'cutgems', n: 20, dom: 'delving', rn: 40, icon: 'gem', name: 'A gem vault', text: 'Keep twenty cut gems in the stockpiles.' },
  { id: 'named_artifact', tier: 2, m: 'artifacts', n: 1, dom: 'smithing', rn: 50, icon: 'crown', name: 'A named artifact', text: 'A crafter makes an artifact that carries its own name.' },
  { id: 'full_library', tier: 2, m: 'books', n: 12, dom: 'lore', rn: 40, icon: 'book', name: 'A full library', text: 'Keep twelve books in the hold.' },
  { id: 'engraved_halls', tier: 2, m: 'engraved', n: 50, dom: 'lore', rn: 40, icon: 'chisel', name: 'Engraved halls', text: 'Engrave fifty stretches of wall or floor.' },
  { id: 'fine_chambers', tier: 2, m: 'finebeds', n: 10, dom: 'trade', rn: 40, icon: 'bed', name: 'Fine chambers', text: 'Have ten bedrooms of Fine value or better.' },
  { id: 'worthy_temple', tier: 2, m: 'temple', n: 1, dom: 'lore', rn: 40, icon: 'temple', name: 'A worthy temple', text: 'Raise a temple of Fine value or better.' },
  { id: 'first_cavern', tier: 2, m: 'caverns', n: 1, dom: 'delving', rn: 40, icon: 'cave', name: 'The first cavern', text: 'Break into a cavern under the hold.' },
  { id: 'peace_all', tier: 2, m: 'peace', n: 3, dom: 'trade', rn: 50, icon: 'dove', name: 'Peace with all neighbours', text: 'Be on friendly terms with every neighbouring people, at war with none.' },
  { id: 'year_of_plenty', tier: 2, m: 'wellfed', n: 4, dom: 'growing', rn: 40, icon: 'bowl', name: 'Seasons of plenty', text: 'Go four seasons, one at a time, without anyone going hungry.' },
  { id: 'ten_raids', tier: 2, m: 'raids', n: 10, dom: 'arms', rn: 50, icon: 'shield', name: 'Ten raids turned back', text: 'Drive off ten raids on the hold.' },
  { id: 'rich_hold', tier: 2, m: 'wealth', n: 100000, dom: 'trade', rn: 40, icon: 'coin', name: 'A rich hold', text: 'Raise the hold\'s wealth to 100,000.' },
  { id: 'five_years', tier: 2, m: 'years', n: 5, dom: 'delving', rn: 50, icon: 'sun', name: 'Five years', text: 'Keep the hold going for five years.' },
  // ---- v0.9.4 W9-SHIP glue ----
  { id: 'battle_hardened', tier: 2, m: 'battles', n: 5, dom: 'arms', rn: 50, icon: 'shield', name: 'Battle-hardened', text: 'Win five fights with raiders.' },
  { id: 'named_furniture', tier: 2, m: 'namedmw', n: 3, dom: 'smithing', rn: 50, icon: 'star', name: 'Named furniture', text: 'Make three masterwork pieces of furniture that earn names of their own.' },
  { id: 'full_coffers', tier: 2, m: 'coins', n: 5000, dom: 'trade', rn: 40, icon: 'coin', name: 'Full coffers', text: 'Hold 5,000 coins, in the coffer or in coin stacks.' },
  // ---- tier 3: the work of years ----
  { id: 'deep_delvers', tier: 3, m: 'depth', n: 12, dom: 'delving', rn: 80, icon: 'flame', name: 'Deep delvers', text: 'Dig down twelve levels, to the Ember Layer.' },
  { id: 'master_craftsfolk', tier: 3, m: 'grand', n: 5, dom: 'smithing', rn: 80, icon: 'hammer', name: 'Master craftsfolk', text: 'Five crafters reach Grandmaster, the height of their craft.' },
  { id: 'three_generations', tier: 3, m: 'generations', n: 3, dom: 'growing', rn: 80, icon: 'tree', name: 'Three generations', text: 'A grandchild of the hold is born: three generations under one mountain.' },
  { id: 'hundred_souls', tier: 3, m: 'pop', n: 100, dom: 'trade', rn: 80, icon: 'people', name: 'A hundred souls', text: 'Have a hundred people living in the hold.' },
  { id: 'all_caverns', tier: 3, m: 'caverns', n: 3, dom: 'delving', rn: 80, icon: 'cave', name: 'Every cavern', text: 'Break into all three cavern bands.' },
  { id: 'artifact_hall', tier: 3, m: 'artifacts', n: 5, dom: 'smithing', rn: 80, icon: 'crown', name: 'A hall of artifacts', text: 'Crafters of the hold make five named artifacts.' },
  { id: 'crownhold', tier: 3, m: 'tier', n: 5, dom: 'arms', rn: 100, icon: 'crown', name: 'A Crownhold', text: 'Grow the hold into a Crownhold.' },
  { id: 'ten_years', tier: 3, m: 'years', n: 10, dom: 'delving', rn: 100, icon: 'sun', name: 'Ten years', text: 'Keep the hold going for ten years.' },
]);

export const DATA = {
  thought: [
    { id: 'gol2_reached', label: 'The hold reached a goal', value: 4, durationH: 48, tags: ['joy'], text: 'The whole hold did something to be proud of.' },
  ],
  text: [
    { id: 'gol2_chron_reached', text: 'The hold reached a goal: {goal}.', vars: ['goal'] },
  ],
};
