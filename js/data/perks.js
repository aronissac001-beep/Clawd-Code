// Skill perks (doc 4.2, 8.1; EMBERCROWN-FORTRESS.md 3.1): the six key skills have 2 perks at levels 10 and 20
// (24 perks); each of the other nine has one signature perk at 15 (9 perks): 33 in all. OWNER F.
// Growth by doing (F10): no perk is picked. A colonist EARNS a perk when its skill level is reached and its
// deed is done; how each one is earned (the 3.1 table) lives in js/data/deeds-col.js PERK_EARN, keyed by these
// ids, until the C11 perk schema (G) takes an `earn` field on the row. Both perks of a level can be earned.
// Every perk adds an action or changes a rule; `grants` names ONE hook: a rule from schema RULE_IDS,
// or a toil / action id for the hooks that list does not hold yet (code reads either through
// people/perks.js hasGrant). A grant shows a toast and writes the Chronicle lines below.
// Hooks live with the system that owns the verb. v0.11.2: every one of the 33 does what its text says
// (js/game/people/talents.js, numbers in js/data/talents.js, held to it by tools/tests/talents.test.mjs); until then
// about two in three granted a name that nothing read.
export const DATA = {
  perk: [
    // Mining (key)
    { id: 'cave_sense', skill: 'mining', lvl: 10, name: 'Cave Sense', text: 'The whole hold is warned of a cave-in two hours sooner.', grants: { rule: 'caveSense' }, mods: [] },
    { id: 'seam_follower', skill: 'mining', lvl: 10, name: 'Seam Follower', text: 'Mining one vein tile makes the whole connected vein known.', grants: { rule: 'seamFollower' }, mods: [] },
    { id: 'stonefriend', skill: 'mining', lvl: 20, name: 'Stonefriend', text: 'Every tile of plain rock they dig gives a stone.', grants: { toil: 'stonefriend' }, mods: [] },
    { id: 'heartdelver', skill: 'mining', lvl: 20, name: 'Heartdelver', text: 'Ore and gems they mine come out a quarter more.', grants: { toil: 'heartdelver' }, mods: [] },
    // Construction (key)
    { id: 'quick_shoring', skill: 'construction', lvl: 10, name: 'Quick Shoring', text: 'Builds props and pillars twice as fast.', grants: { rule: 'quickShoring' }, mods: [] },
    { id: 'salvager', skill: 'construction', lvl: 10, name: 'Salvager', text: 'Gets every material back from a structure they take down.', grants: { toil: 'salvager' }, mods: [] },
    { id: 'master_builder', skill: 'construction', lvl: 20, name: 'Master Builder', text: 'Builds walls, doors and other structures half as fast again.', grants: { toil: 'master_builder' }, mods: [] },
    { id: 'siege_engineer', skill: 'construction', lvl: 20, name: 'Siege Engineer', text: 'Repairs twice as fast while a raid is on.', grants: { toil: 'siege_engineer' }, mods: [] },
    // Smithing (key)
    { id: 'reforger', skill: 'smithing', lvl: 10, name: 'Reforger', text: 'Gets a quarter more ingots out of everything they smelt or melt down.', grants: { toil: 'reforger' }, mods: [] },
    { id: 'temperer', skill: 'smithing', lvl: 10, name: 'Temperer', text: 'Tries each piece of smithing twice and keeps the better one.', grants: { rule: 'temper' }, mods: [] },
    { id: 'crownsmith', skill: 'smithing', lvl: 20, name: 'Crownsmith', text: 'One in three of their masterworks at the forge turns out Legendary.', grants: { toil: 'crownsmith' }, mods: [] },
    { id: 'ashquencher', skill: 'smithing', lvl: 20, name: 'Ashquencher', text: 'Weapons they forged strike a fifth harder in any hands of the hold.', grants: { toil: 'ashquencher' }, mods: [] },
    // Medicine (key)
    { id: 'field_surgeon', skill: 'medicine', lvl: 10, name: 'Field Surgeon', text: 'Tends the hurt where they lie as well as in an infirmary.', grants: { rule: 'fieldSurgeon' }, mods: [] },
    { id: 'fever_watch', skill: 'medicine', lvl: 10, name: 'Fever Watch', text: 'Wounds they tend never fester.', grants: { toil: 'fever_watch' }, mods: [] },
    { id: 'taintbreaker', skill: 'medicine', lvl: 20, name: 'Taintbreaker', text: 'Each round of their care cuts 20 points of Grey Taint out.', grants: { toil: 'taintbreaker' }, mods: [] },
    { id: 'ember_hands', skill: 'medicine', lvl: 20, name: 'Ember Hands', text: "Once a day, stops a dying colonist's blood loss with a touch.", grants: { toil: 'ember_hands' }, mods: [] },
    // Melee (key)
    { id: 'shieldwall', skill: 'melee', lvl: 10, name: 'Shieldwall', text: 'Holding a spot, they take a quarter less harm from every blow.', grants: { toil: 'shieldwall' }, mods: [] },
    { id: 'duelist', skill: 'melee', lvl: 10, name: 'Duelist', text: 'Strikes captains, champions and nemeses half as hard again.', grants: { toil: 'duel' }, mods: [] },
    { id: 'unbroken', skill: 'melee', lvl: 20, name: 'Unbroken', text: 'Survives the first lethal hit of each raid at 1 HP.', grants: { toil: 'unbroken' }, mods: [] },
    { id: 'warcry', skill: 'melee', lvl: 20, name: 'Warcry', text: 'Foes within 6 tiles of them lose heart sooner and run.', grants: { toil: 'warcry' }, mods: [] },
    // Archery (key)
    { id: 'fire_arrows', skill: 'archery', lvl: 10, name: 'Fire Arrows', text: 'Their arrows burn as they strike: a quarter more harm. They set nothing else alight.', grants: { toil: 'fire_arrows' }, mods: [] },
    { id: 'overwatch', skill: 'archery', lvl: 10, name: 'Overwatch', text: 'Holding a spot, they shoot a third more often.', grants: { toil: 'overwatch' }, mods: [] },
    { id: 'deadeye', skill: 'archery', lvl: 20, name: 'Deadeye', text: 'One shot in five finds a weak spot and does three times the harm.', grants: { toil: 'deadeye' }, mods: [] },
    { id: 'volley_captain', skill: 'archery', lvl: 20, name: 'Volley Captain', text: 'Archers of their squad hit more often while they stand with them.', grants: { toil: 'volley' }, mods: [] },
    // Signature perks at 15
    { id: 'trapwright', skill: 'woodcraft', lvl: 15, name: 'Trapwright', text: 'Builds and rearms traps twice as fast.', grants: { toil: 'trapwright' }, mods: [] },
    { id: 'stone_carver', skill: 'masonry', lvl: 15, name: 'Stone Carver', text: 'Tries each piece of stone furniture twice and keeps the better one.', grants: { rule: 'stoneCarver' }, mods: [] },
    { id: 'banner_maker', skill: 'tailoring', lvl: 15, name: 'Banner-maker', text: 'Soldiers within 8 tiles of a banner never break or run.', grants: { toil: 'banner_maker' }, mods: [] },
    { id: 'hearth_cook', skill: 'cooking', lvl: 15, name: 'Hearth Cook', text: 'Gets a quarter more meals out of the same food.', grants: { rule: 'hearthCook' }, mods: [] },
    { id: 'graft_hand', skill: 'growing', lvl: 15, name: 'Graft-hand', text: 'Brings in a quarter more from every plant they harvest.', grants: { toil: 'graft' }, mods: [] },
    { id: 'beast_friend', skill: 'animals', lvl: 15, name: 'Beast-friend', text: 'Tames beasts more easily, and a failed try does not scare them off.', grants: { toil: 'calm_beast' }, mods: [] },
    { id: 'deep_reader', skill: 'lore', lvl: 15, name: 'Deep Reader', text: 'Learns half as much again from a book, and more from a tablet.', grants: { toil: 'deep_reader' }, mods: [] },
    { id: 'chronicler', skill: 'art', lvl: 15, name: 'Chronicler', text: 'Engraves twice as fast, tries each picture twice and keeps the better one.', grants: { toil: 'chronicle' }, mods: [] },
    { id: 'silver_tongue', skill: 'social', lvl: 15, name: 'Silver Tongue', text: 'Every trade of the hold is 5% better, and they calm a breaking friend more often.', grants: { toil: 'parley' }, mods: [] },
  ],
  // The Chronicle lines of a grant (people/perks.js) and of a Stage 2 pair choice the v2 to v3 migration settled.
  text: [
    { id: 'chron_perk', text: '{name} has learned {perk}: {why}.', vars: ['name', 'perk', 'why'] },
    { id: 'chron_perk_settled', text: '{name} settled into the ways of a {perk}.', vars: ['name', 'perk'] },
  ],
};
