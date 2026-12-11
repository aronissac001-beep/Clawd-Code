// Creeds (EMBERCROWN-WORLD.md 5 row 16; owner G; step W6.4a). Seven creeds, each with tenets (an act the faithful
// react to and the thought it gives: a plus approves, a minus offends), a shrine (the W6.3 altar of the creed), a
// yearly rite on the creed's day, and whose creed it is (peoples and civ kinds: a colonist takes their people's or
// liege's creed at 70 %). The tenet and creed thoughts live here (kind 'thought'), not in thoughts.js.
// Logic: F js/game/people/creed.js (its ACTS table names every `act` below). Schema: js/data/schema.js SCHEMAS.creed.
// Ethic order (G13): trees, deep digging, fire, water, beasts, the dead, coin, law.
export const DATA = {
  creed: [
    { id: 'hearth', name: 'the Kindled Flame', text: 'A flame kept is a promise kept. The faithful tend the fire through every night and mourn each one let die.',
      tenets: [
        { act: 'hearth_lit', thought: 'creed_flame_kept', text: 'A fire must burn in the hold.' },
        { act: 'flame_out', thought: 'creed_flame_died', text: 'No sacred flame may go out.' },
      ],
      shrine: 'altar_hearth', rite: { name: 'The Long Watch', hours: 8, text: 'The faithful sit up with the fire from dusk to dawn.' },
      day: { season: 'deepcold', day: 2 }, peoples: ['emberkin', 'kilnfolk'], civs: ['clans', 'synod'], ethic: [0, 0, 2, 0, 0, 0, 0, 1] },
    { id: 'delving', name: 'the Delving Vow', text: 'Every stroke of the pick is a word of prayer. The deep gives to those who ask it with patience.',
      tenets: [
        { act: 'dig', thought: 'creed_dig_prayer', text: 'Digging is prayer.' },
        { act: 'cave_in', thought: 'creed_deep_angered', text: 'A fallen roof is the deep refusing.' },
      ],
      shrine: 'altar_delving', rite: { name: 'The First Stroke', hours: 4, text: 'Each of the faithful cuts one stone in silence.' },
      day: { season: 'ashfall', day: 3 }, peoples: ['deepforge', 'murrow', 'quillet'], civs: ['warren'], ethic: [-1, 2, 1, 0, 0, 0, 1, 0] },
    { id: 'green', name: 'the Green Covenant', text: 'The trees were here first and will be here after. Take fruit freely; take a trunk only with grief.',
      tenets: [
        { act: 'harvest', thought: 'creed_green_tended', text: 'To tend a growing thing is worship.' },
        { act: 'fell', thought: 'creed_tree_felled', text: 'A felled tree is a loss to mourn.' },
      ],
      shrine: 'altar_green', rite: { name: 'Seedfall', hours: 6, text: 'Seeds are carried out and given back to the soil.' },
      day: { season: 'thaw', day: 4 }, peoples: ['sylvari'], civs: ['wardens'], ethic: [2, -1, -1, 1, 1, 0, -1, 0] },
    { id: 'tide', name: 'the Tide Ledger', text: 'Water keeps an account of every debt. Rain is a payment owed; a dry season is a debt called in.',
      tenets: [
        { act: 'rain', thought: 'creed_rain_paid', text: 'Rain settles the ledger.' },
        { act: 'drought', thought: 'creed_ledger_dry', text: 'A drought is a debt called in.' },
      ],
      shrine: 'altar_tide', rite: { name: 'The Reckoning of Waters', hours: 4, text: 'The faithful pour out a measure of water and name what they owe.' },
      day: { season: 'highsun', day: 6 }, peoples: ['tarnfolk'], civs: ['court'], ethic: [0, 0, -1, 2, 0, 0, 1, 1] },
    { id: 'stones', name: 'the Ancestor Stones', text: 'The dead go into the stone and keep watch from it. A body left in the open is a watcher lost.',
      tenets: [
        { act: 'graves', thought: 'creed_dead_rest', text: 'The dead must rest in stone.' },
        { act: 'unburied', thought: 'creed_dead_open', text: 'No one may lie unburied.' },
      ],
      shrine: 'altar_stones', rite: { name: 'The Naming of the Dead', hours: 3, text: 'Every name the hold has lost is spoken aloud once.' },
      day: { season: 'ashfall', day: 9 }, peoples: ['human', 'lithen', 'corvane'], civs: ['realm', 'league'], ethic: [0, 0, 0, 0, 0, 2, 0, 1] },
    { id: 'grey', name: 'the Grey Path', text: 'Below the deepest hall lies a quiet that waits. The faithful walk toward it slowly, and listen.',
      tenets: [
        { act: 'deep', thought: 'creed_near_quiet', text: 'The deep places are holy.' },
        { act: 'ember', thought: 'creed_path_stirs', text: 'The Ember-touched have heard the quiet speak.' },
      ],
      shrine: 'altar_grey', rite: { name: 'The Quiet Hour', hours: 1, text: 'No one in the hold speaks for one hour.' },
      day: { season: 'deepcold', day: 9 }, peoples: ['greyborn', 'lamplost'], civs: ['choir', 'lamps', 'pilgrims'], ethic: [0, 1, 0, 0, 0, 1, -1, 0] },
    { id: 'road', name: 'the Open Road', text: 'Every traveller is owed a seat and a bowl. A door barred to a guest is barred to luck.',
      tenets: [
        { act: 'guests', thought: 'creed_guests_welcome', text: 'A guest honours the hold.' },
        { act: 'raid', thought: 'creed_road_bloodied', text: 'Blood on the road shames everyone.' },
      ],
      shrine: 'altar_road', rite: { name: 'Open Door Night', hours: 6, text: 'The doors stand open and a place is laid for whoever comes.' },
      day: { season: 'highsun', day: 2 }, peoples: ['wendrel', 'ostrel', 'rillkin'], civs: ['drovers', 'band'], ethic: [0, 0, 0, 0, 1, 0, 1, -1] },
  ],
  thought: [
    // tenets (timed: a condition tenet is refreshed every game hour while it holds)
    { id: 'creed_flame_kept', label: 'The sacred flame is kept', value: 3, durationH: 12, tags: ['creed'] },
    { id: 'creed_flame_died', label: 'A sacred flame went out', value: -6, durationH: 48, tags: ['creed'] },
    { id: 'creed_dig_prayer', label: 'Dug as a prayer', value: 3, durationH: 12, tags: ['creed'] },
    { id: 'creed_deep_angered', label: 'The deep refused us', value: -4, durationH: 48, tags: ['creed'] },
    { id: 'creed_green_tended', label: 'Tended the green', value: 2, durationH: 12, tags: ['creed'] },
    { id: 'creed_tree_felled', label: 'A tree was felled', value: -3, durationH: 48, stack: { max: 3, decay: 50 }, tags: ['creed'] },
    { id: 'creed_rain_paid', label: 'The rain settles the ledger', value: 3, durationH: 12, tags: ['creed'] },
    { id: 'creed_ledger_dry', label: 'The ledger runs dry', value: -4, durationH: 12, tags: ['creed'] },
    { id: 'creed_dead_rest', label: 'Our dead rest in stone', value: 2, durationH: 12, tags: ['creed', 'reverence'] },
    { id: 'creed_dead_open', label: 'The dead lie in the open', value: -5, durationH: 12, tags: ['creed', 'reverence'] },
    { id: 'creed_near_quiet', label: 'Close to the deep quiet', value: 2, durationH: 12, tags: ['creed'] },
    { id: 'creed_path_stirs', label: 'The Grey Path stirs', value: 4, durationH: 48, tags: ['creed'] },
    { id: 'creed_guests_welcome', label: 'Guests in the hold', value: 3, durationH: 12, tags: ['creed'] },
    { id: 'creed_road_bloodied', label: 'Blood on the road', value: -3, durationH: 12, tags: ['creed'] },
    // shrine, rite and conversion talks (every creed)
    { id: 'creed_shrine', label: 'A shrine of my creed', value: 2, durationH: 12, tags: ['creed'] },
    { id: 'creed_rite', label: 'Kept the yearly rite', value: 6, durationH: 48, tags: ['creed'] },
    { id: 'creed_rite_unkept', label: 'A rite with no altar', value: -2, durationH: 24, tags: ['creed'] },
    { id: 'creed_converted', label: 'Took up a new creed', value: 4, durationH: 72, tags: ['creed'] },
    { id: 'creed_won_over', label: 'Won someone to my creed', value: 3, durationH: 48, tags: ['creed'] },
    { id: 'creed_quarrel', label: 'A quarrel over creeds', value: -3, durationH: 48, stack: { max: 3, decay: 50 }, tags: ['creed'] },
  ],
};
