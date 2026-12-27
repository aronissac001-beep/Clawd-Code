// v0.10.3 MIX: the first age of alchemy (owner MIX; docs/SYSTEMS-V10.md, Alchemy).
// Rows only; the rules that turn them into mixtures are js/game/colony/alchemy.js, what a mixture does in the world is
// js/game/threat/alchfight.js. Original text only. Numbers are integers; 600 ticks are one game hour.
//
//   a mixture   = one BASE and one or two INGREDIENTS. Its key is their ids in row order: 'oil+glowcap+gem.garnet'
//   an effect   = one ASPECT at a strength of 1 to 5. Every ingredient brings one
//   two together: the same aspect is stronger; a PAIR is a mixture with a name of its own; OPPOSITES spoil; anything else
//                 gives both, each a step weaker. Water and brine drown fire and blasts
//   a DELIVERY  = one item kind that carries a mixture (in its material slot): potion, flask, coated arrows, siege vessel
//
// APPEND ONLY: INGREDIENT and BASE order is the order inside a key, and keys are in saves.
// THE SECOND AGE (v0.11 CHEM, chemistry for machines): rows with `age: 2` open with the technology Chemistry. Its aspects have
// side 'tool': they do nothing to anybody, each has one job in one kind of machine (MACHINE), and their strength says how long
// they last there. Its delivery is the canister, which carries any mixture, old or new; js/game/colony/chemistry.js loads it.

const F = Object.freeze;
const rows = (o) => { for (const k of Object.keys(o)) { o[k].id = k; F(o[k]); } return F(o); };

/** What a mixture may do. adj: its word in a name; does: after 'Whoever it touches'
 *  (brief: beside another one); ticks: how long at strength 3 (a quarter
 *  more or less a step); side: help, harm or both; smell: the hint of an untried one; dry: why nobody drinks it. */
export const ASPECT = rows({
  heal: { adj: 'Healing', does: 'heals and hurts less', brief: 'heals', noun: 'the healing', ticks: 2400, side: 'help', tint: '#e2617a', smell: 'It smells of clean linen.' },
  sleep: { adj: 'Sleeping', does: 'falls asleep', brief: 'falls asleep', noun: 'the sleep', ticks: 600, side: 'harm', tint: '#7f74c9', smell: 'One sniff and your eyes droop.' },
  frost: { adj: 'Freezing', does: 'slows down, and may freeze fast', brief: 'slows down with cold', noun: 'the cold', ticks: 400, side: 'harm', tint: '#8fd0ea', smell: 'The spoon comes out with frost on it.',
    dry: 'Nobody would drink this: it would freeze them. Throw it instead.' },
  smoke: { adj: 'Smoking', does: 'is hidden in thick smoke', brief: 'is hidden in smoke', noun: 'the smoke', ticks: 600, side: 'both', tint: '#9a96a2', smell: 'It smokes when it is stirred.',
    dry: 'Nobody can drink smoke. Throw it instead.' },
  acid: { adj: 'Biting', does: 'is burned, and it eats their armour', brief: 'is bitten by acid', noun: 'the bite', ticks: 1200, side: 'harm', tint: '#a9c94a', smell: 'It eats a hole in the cloth.',
    dry: 'Nobody would drink this: it eats metal. Throw it instead.' },
  glow: { adj: 'Glowing', does: 'glows in the dark', brief: 'glows in the dark', noun: 'the light', ticks: 1200, side: 'both', tint: '#ffd97a', smell: 'It shines a little when the lamp is out.' },
  haste: { adj: 'Quickening', does: 'moves and works faster', brief: 'moves faster', noun: 'the speed', ticks: 1800, side: 'help', tint: '#f0a13c', smell: 'It fizzes and will not sit still.' },
  stoneskin: { adj: 'Hardening', does: 'gets skin like stone and shrugs off blows', brief: 'gets hard skin', noun: 'the hard skin', ticks: 1800, side: 'help', tint: '#b9a48c', smell: 'It sets hard on the spoon.' },
  fear: { adj: 'Dreadful', does: 'loses heart and may run', brief: 'loses heart', noun: 'the dread', ticks: 600, side: 'harm', tint: '#6d4c86', smell: 'The cat will not come near it.',
    dry: 'Nobody wants to drink fear. Throw it instead.' },
  change: { adj: 'Changeling', does: 'turns into a small harmless animal', brief: 'turns into a small animal', noun: 'the change', ticks: 600, side: 'harm', tint: '#d66fc0', smell: 'It is a different colour each time you look.' },
  blast: { adj: 'Exploding', does: 'is hit by an explosion', brief: 'is hit by an explosion', need: 'explodes', noun: 'the blast', ticks: 0, side: 'harm', tint: '#ff8a4c', smell: 'It ticks. Put it down slowly.',
    dry: 'Nobody would drink this: it explodes. Throw it, or fire it from an engine.' },
  fire: { adj: 'Burning', does: 'burns, and so does what stands there', brief: 'burns', noun: 'the fire', ticks: 160, side: 'harm', tint: '#ff5a2e', smell: 'It is warm, and gets warmer.',
    dry: 'Nobody would drink this: it burns. Throw it instead.' },
  // ---- the second age: what a mixture does in a machine. need: after 'needs a mixture that'; ticks: a season at strength 3 ----
  seal: { adj: 'Sealing', does: 'closes leaks and cracks', brief: 'closes leaks', need: 'closes leaks', noun: 'the seal', ticks: 144000, side: 'tool', age: 2, tint: '#a08a5c', smell: 'Water runs off it in beads.',
    dry: 'Nobody would drink this: it sets hard. Put it in a machine.' },
  filter: { adj: 'Filtering', does: 'cleans the air that passes', brief: 'cleans the air', need: 'cleans the air', noun: 'the filter', ticks: 144000, side: 'tool', age: 2, tint: '#c9c2a4', smell: 'It smells of nothing, and soon so does the room.',
    dry: 'Nobody would drink this: it is full of grit. Put it in a machine.' },
  purify: { adj: 'Purifying', does: 'keeps stored water healthy', brief: 'keeps water healthy', need: 'keeps water healthy', noun: 'the purifier', ticks: 144000, side: 'tool', age: 2, tint: '#9fd8cf', smell: 'Cloudy water clears when a drop falls in.' },
  clean: { adj: 'Scouring', does: 'scrubs a boiler clean, so that it burns less', brief: 'scrubs a boiler clean', need: 'scrubs it clean', noun: 'the cleaner', ticks: 144000, side: 'tool', age: 2, tint: '#d9d0e6', smell: 'The spoon comes out shining.',
    dry: 'Nobody would drink this: it scours pots. Put it in a machine.' },
  cool: { adj: 'Cooling', does: 'carries the heat out of a chiller', brief: 'carries heat away', need: 'carries heat away', noun: 'the coolant', ticks: 144000, side: 'tool', age: 2, tint: '#6fb7d6', smell: 'The pot sweats, as if it stood in a cellar.',
    dry: 'Nobody would drink this: it is for machines. Put it in one.' },
});

/** The five bases: what carries it sets the manner. word: the last word of a name; str: strength for all, plus: for some;
 *  time: percent; r: tiles a flask reaches; drowns: aspects it kills; tail: ends the sentence; n: how much a batch takes. */
export const BASE = rows({
  water: { name: 'Water', word: 'water', k: null, m: null, n: 0, str: 0, time: 150, r: 2, drowns: F(['blast', 'fire']), tail: 'for a good while', text: 'Gentle and long. Costs nothing. It drowns fire and blasts.' },
  spirit: { name: 'Spirit', word: 'spirit', k: 'grainspirit', m: null, n: 1, str: 1, time: 75, r: 2, tail: 'at once', text: 'Quick and strong, and soon over.' },
  oil: { name: 'Oil', word: 'oil', k: 'tallow', m: null, n: 3, str: 0, plus: F({ fire: 1 }), time: 130, r: 1, tail: 'and it clings', text: 'Clings and soaks in, in a small space. It can burn.' },
  brine: { name: 'Brine', word: 'brine', k: 'salt', m: null, n: 4, str: 0, plus: F({ frost: 1, acid: 1, stoneskin: 1 }), time: 100, r: 2, drowns: F(['blast', 'fire']), tail: 'and it stings',
    text: 'Hard: strong with cold, acid and stone. It drowns fire and blasts.' },
  ember: { name: 'Ember salts', word: 'salts', k: 'embersalts', m: null, n: 1, str: 1, plus: F({ blast: 1, fire: 1 }), time: 60, r: 3, tail: 'over a wide space', text: 'Violent and wide: best for blasts and fire.' },
  // the second age
  steam: { name: 'Steam', word: 'vapour', k: 'coal', m: null, n: 2, str: 0, plus: F({ filter: 1, purify: 1, cool: 1 }), time: 110, r: 3, drowns: F(['fire']), tail: 'as fine as breath', age: 2, text: 'Water boiled off over coal: pure, fine and wide. Best for air and water. It drowns fire.' },
  wax: { name: 'Beeswax', word: 'wax', k: 'beeswax', m: null, n: 2, str: 0, plus: F({ seal: 1, stoneskin: 1 }), time: 200, r: 1, tail: 'and it stays', age: 2, text: 'Slow and lasting, in a small space. Best to seal with.' },
});

/** The ingredients: things the hold already has. s: strength; n: how many a batch takes. */
export const INGREDIENT = rows({
  herbs: { name: 'Herbs', k: 'herbs', m: null, aspect: 'heal', s: 1, n: 2 },
  honey: { name: 'Honey', k: 'honey', m: null, aspect: 'heal', s: 2, n: 3 },
  dimroot: { name: 'Dimroot', k: 'dimroot', m: null, aspect: 'sleep', s: 1, n: 3 },
  draught: { name: 'Sleeping draught', k: 'draught', m: null, aspect: 'sleep', s: 3, n: 1 },
  salt: { name: 'Salt', k: 'salt', m: null, aspect: 'frost', s: 1, n: 3 },
  ash: { name: 'Ash', k: 'ash', m: null, aspect: 'smoke', s: 2, n: 8 },
  lye: { name: 'Lye', k: 'lye', m: null, aspect: 'acid', s: 2, n: 2 },
  acid: { name: 'Acid', k: 'acid', m: null, aspect: 'acid', s: 4, n: 2 },
  glowcap: { name: 'Glowcap', k: 'glowcap', m: null, aspect: 'glow', s: 2, n: 3 },
  berries: { name: 'Berries', k: 'berries', m: null, aspect: 'haste', s: 1, n: 6 },
  bone: { name: 'Bone', k: 'bone', m: null, aspect: 'fear', s: 2, n: 5 },
  egg: { name: 'Eggs', k: 'egg', m: null, aspect: 'change', s: 1, n: 12 },
  coal: { name: 'Coal', k: 'coal', m: null, aspect: 'blast', s: 1, n: 5 },
  saltpetre: { name: 'Saltpetre', k: 'saltpetre', m: null, aspect: 'blast', s: 3, n: 4 },
  charcoal: { name: 'Charcoal', k: 'charcoal', m: null, aspect: 'fire', s: 1, n: 2 },
  'ingot.iron': { name: 'Iron', k: 'ingot', m: 'iron', aspect: 'stoneskin', s: 2, n: 1 },
  'gem.amber': { name: 'Amber', k: 'gem', m: 'amber', aspect: 'change', s: 3, n: 1 },
  'gem.garnet': { name: 'Garnet', k: 'gem', m: 'garnet', aspect: 'haste', s: 3, n: 1 },
  'gem.sapphire': { name: 'Sapphire', k: 'gem', m: 'sapphire', aspect: 'frost', s: 4, n: 1 },
  'gem.emerald': { name: 'Emerald', k: 'gem', m: 'emerald', aspect: 'heal', s: 4, n: 1 },
  'gem.ruby': { name: 'Ruby', k: 'gem', m: 'ruby', aspect: 'fire', s: 4, n: 1 },
  'gem.heartstone': { name: 'Heartstone', k: 'gem', m: 'heartstone', aspect: 'change', s: 5, n: 1 },
  // the second age
  clay: { name: 'Clay', k: 'clay', m: null, aspect: 'seal', s: 2, n: 6, age: 2 },
  sand: { name: 'Sand', k: 'sand', m: null, aspect: 'filter', s: 2, n: 8, age: 2 },
  lime: { name: 'Lime', k: 'lime', m: null, aspect: 'purify', s: 2, n: 3, age: 2 },
  potash: { name: 'Potash', k: 'potash', m: null, aspect: 'clean', s: 2, n: 3, age: 2 },
  'ingot.copper': { name: 'Copper', k: 'ingot', m: 'copper', aspect: 'cool', s: 2, n: 1, age: 2 },
  'ingot.silver': { name: 'Silver', k: 'ingot', m: 'silver', aspect: 'purify', s: 4, n: 1, age: 2 },
});

/** Two aspects that undo each other: the mixture comes to nothing. */
export const OPPOSITES = F([
  F(['frost', 'fire', 'Cold and fire undo each other']), F(['frost', 'haste', 'Cold and speed undo each other']),
  F(['sleep', 'haste', 'Sleep and speed undo each other']), F(['heal', 'acid', 'The acid eats the healing']),
  F(['smoke', 'glow', 'The smoke swallows the light']),
  // the second age
  F(['fire', 'cool', 'The heat eats the coolant']), F(['smoke', 'filter', 'The filter swallows the smoke']),
  F(['acid', 'purify', 'The acid spoils the water it should clean']), F(['seal', 'clean', 'The cleaner washes the seal away']),
]);

/** The named mixtures. ab: the two aspects, the leading one first; up: strength added to each; r: tiles more; time: percent;
 *  drop: an aspect that only shapes the other; drink: it may be drunk whatever its parts say. does: after 'Whoever it touches'. */
const P = (id, name, a, b, does, o = {}) => F({ id, name, ab: F([a, b]), up: F(o.up || [0, 0]), r: o.r || 0, time: o.time || 100, drop: o.drop || null, drink: o.drink === true, does, ...(o.tool ? { tool: o.tool } : {}) });
export const PAIR = F([
  P('deeprest', 'Deep rest', 'heal', 'sleep', 'sleeps soundly and wakes up mended', { up: [1, 0], time: 150 }),
  P('compress', 'Cold compress', 'heal', 'frost', 'stops bleeding under a cold crust', { up: [1, -1], drink: true }),
  P('incense', 'Incense', 'heal', 'smoke', 'breathes a sweet smoke that heals and hides them', { r: 1, drink: true }),
  P('dawnlight', 'Dawnlight', 'heal', 'glow', 'heals in a warm light that others can see by'),
  P('secondwind', 'Second wind', 'heal', 'haste', 'gets up healed and running'),
  P('ironbark', 'Ironbark', 'heal', 'stoneskin', 'heals behind skin as hard as bark'),
  P('moulting', 'Moulting', 'change', 'heal', 'spends a while as a small animal and comes back without the wounds', { up: [0, 1] }),
  P('searing', 'Searing', 'heal', 'fire', 'has their wounds burned shut, which hurts', { up: [1, -1] }),
  P('wintersleep', 'Winter sleep', 'sleep', 'frost', 'falls asleep under a crust of ice', { time: 150 }),
  P('drowsyfog', 'Drowsy fog', 'sleep', 'smoke', 'breathes a fog that puts a whole room to sleep', { r: 1 }),
  P('lullaby', 'Lullaby', 'sleep', 'glow', 'stares at a soft light and nods off', { up: [1, 0] }),
  P('statue', 'Statue', 'sleep', 'stoneskin', 'stands still as a statue, asleep and hard to hurt', { time: 150 }),
  P('nightmare', 'Nightmare', 'fear', 'sleep', 'dreams badly and wakes up terrified', { up: [1, 0] }),
  P('dormouse', 'Dormouse', 'change', 'sleep', 'becomes a small animal, curled up and snoring', { time: 150 }),
  P('knockout', 'Knockout', 'blast', 'sleep', 'is knocked flat and does not get up for a while'),
  P('freezingfog', 'Freezing fog', 'frost', 'smoke', 'is lost in a white fog that numbs the fingers', { r: 1 }),
  P('frostbite', 'Frostbite', 'frost', 'acid', 'freezes while their armour cracks with the cold', { up: [1, 0] }),
  P('starlight', 'Starlight', 'frost', 'glow', 'is covered in cold light that marks them for the archers'),
  P('glacier', 'Glacier', 'stoneskin', 'frost', 'wears a coat of ice that stops blows and slows the legs', { up: [1, -1] }),
  P('colddread', 'Cold dread', 'fear', 'frost', 'shivers, loses heart and backs away'),
  P('snowhare', 'Snow hare', 'change', 'frost', 'becomes a small white animal that can barely hop'),
  P('shatter', 'Shattering', 'blast', 'frost', 'is struck by a burst of ice splinters', { r: 1 }),
  P('stingcloud', 'Stinging', 'smoke', 'acid', 'coughs in a cloud that stings the eyes and pits the armour'),
  P('vanishing', 'Vanishing', 'haste', 'smoke', 'slips away fast behind a puff of smoke', { drink: true }),
  P('phantom', 'Phantom', 'fear', 'smoke', 'sees shapes move in the smoke and loses heart', { r: 1 }),
  P('conjuring', 'Conjuring', 'change', 'smoke', 'is gone in a puff of smoke, and a small animal runs out of it'),
  P('thunderclap', 'Thunderclap', 'blast', 'smoke', 'is shaken by a great bang and left in thick smoke', { r: 1 }),
  P('smoulder', 'Smouldering', 'fire', 'smoke', 'burns slowly under choking smoke', { time: 200 }),
  P('viper', 'Viper', 'acid', 'fear', 'feels it bite through leather and thinks of running'),
  P('siegebreaker', 'Wallbreaker', 'blast', 'acid', 'is hit by a blast that eats walls, doors and armour', { up: [1, 0] }),
  P('dragonspit', 'Dragon spit', 'fire', 'acid', 'burns under a liquid that eats iron', { up: [0, 1] }),
  P('firefly', 'Firefly', 'haste', 'glow', 'runs quick and bright as a firefly'),
  P('sentinel', 'Sentinel', 'stoneskin', 'glow', 'shines like a lamp and stands like a wall'),
  P('ghostlight', 'Ghostlight', 'fear', 'glow', 'sees by a pale light what they did not want to see', { up: [1, 0] }),
  P('glowworm', 'Glow-worm', 'change', 'glow', 'becomes a small animal that shines in the dark'),
  P('flash', 'Lightning', 'blast', 'glow', 'is dazzled by a white flash and thrown back'),
  P('beacon', 'Beacon', 'fire', 'glow', 'burns with a light seen from every tower', { time: 150 }),
  P('berserk', 'Warpaint', 'stoneskin', 'haste', 'fights fast and hardly feels a blow'),
  P('panic', 'Panic', 'fear', 'haste', 'runs, and cannot stop running', { up: [1, 0] }),
  P('scurry', 'Scurrying', 'change', 'haste', 'becomes a small animal that is gone in a blink', { time: 130 }),
  P('quickfire', 'Quickfire', 'fire', 'haste', 'catches fire at once and burns fast', { up: [1, 0], time: 60, drop: 'haste' }),
  P('tortoise', 'Tortoise', 'change', 'stoneskin', 'becomes a small animal with a very hard shell'),
  P('rockfall', 'Rockburst', 'blast', 'stoneskin', 'is struck by a burst of flying stone', { up: [1, 0], drop: 'stoneskin' }),
  P('mousehole', 'Mousehole', 'change', 'fear', 'becomes a small animal that looks for the nearest hole', { up: [1, 0] }),
  P('roar', 'Giant\'s roar', 'blast', 'fear', 'is hit by a blast like a roar and loses heart', { r: 1 }),
  P('dreadfire', 'Dreadfire', 'fire', 'fear', 'burns in black flames that break the spirit'),
  P('presto', 'Presto', 'change', 'blast', 'is changed into a small animal with a loud bang'),
  P('firestorm', 'Firestorm', 'blast', 'fire', 'is thrown back by a blast that leaves everything burning', { up: [1, 1], r: 1 }),
  // the second age. tool: what it does in a machine (after 'In a machine it'), when that is more than its parts say; a pair of two
  // machine aspects has no `does`: it touches nobody
  P('cisternglaze', 'Cistern glaze', 'seal', 'purify', null, { up: [1, 0], tool: 'lines a tank, so that it holds tight and its water stays healthy' }),
  P('winterputty', 'Winter putty', 'seal', 'cool', null, { up: [1, 0], tool: 'closes cracks that the cold would open again, and carries heat away' }),
  P('springair', 'Spring air', 'filter', 'purify', null, { up: [1, 1], tool: 'cleans whatever passes, air or water' }),
  P('clearflue', 'Clear flue', 'filter', 'clean', null, { up: [1, 0], tool: 'keeps soot out of the air and off the boiler' }),
  P('mountainair', 'Mountain air', 'filter', 'cool', null, { up: [1, 0], tool: 'lets the air out clean and fresh, as on a high pass' }),
  P('brightwork', 'Brightwork', 'clean', 'purify', null, { up: [1, 1], tool: 'keeps the boiler and the water bright' }),
  P('deepspring', 'Deep spring', 'cool', 'purify', null, { up: [0, 1], tool: 'runs as cold and clean as a spring under a hill' }),
  P('silkrunning', 'Silk running', 'cool', 'clean', null, { up: [1, 1], tool: 'keeps a boiler or a chiller clean inside, so that it runs easily' }),
  P('mineralspring', 'Mineral spring', 'heal', 'purify', 'drinks the ache away and is mended from within', { up: [1, 0] }),
  P('wardair', 'Sickroom air', 'heal', 'filter', 'mends in air that is easy to breathe', { r: 1 }),
  P('surgeonwash', 'Surgeon\'s wash', 'heal', 'clean', 'has their wounds washed clean and closed', { up: [1, 0] }),
  P('coolpillow', 'Cool pillow', 'sleep', 'cool', 'sleeps long, as if on the cool side of a pillow', { time: 150 }),
  P('bonecold', 'Bone cold', 'frost', 'cool', 'is caught by a cold that comes from the bones', { up: [1, 2] }),
  P('iceplug', 'Ice plug', 'frost', 'seal', 'is stuck to the ground by ice that sets like glue', { up: [0, 1] }),
  P('ironputty', 'Iron putty', 'stoneskin', 'seal', 'gets a skin like a riveted plate', { up: [0, 2] }),
  P('scaleeater', 'Scale eater', 'acid', 'clean', 'is stripped of armour as a kettle is of its scale', { up: [0, 2] }),
  P('tamped', 'Tamped charge', 'blast', 'seal', 'is hit by a blast that was held in until the last moment', { up: [2, 0], drop: 'seal' }),
  P('groundfog', 'Ground fog', 'smoke', 'cool', 'is lost in a fog that creeps along the floor and stays', { time: 150 }),
  P('moonwater', 'Moonwater', 'glow', 'purify', 'shines like water under the moon', { up: [0, 1] }),
  P('elbowgrease', 'Elbow grease', 'haste', 'clean', 'works as if everything had just been oiled', { up: [1, 0] }),
  P('deepbreath', 'Deep breath', 'haste', 'filter', 'breathes deep and gets more done', { r: 1 }),
  P('coldshower', 'Cold shower', 'haste', 'cool', 'gasps, wakes up and gets moving', { up: [1, 0], time: 60 }),
  P('springtonic', 'Spring tonic', 'haste', 'purify', 'feels ten years younger for a while', { up: [1, 0], drink: true }),
]);

/** The ways a mixture is carried. item, recipe: their ids; makes: units from one batch; vessel: what holds it, the first the
 *  hold has; dose: batches of base and ingredients it takes; who: starts the sentence. */
export const DELIVERY = rows({
  potion: { name: 'Potion', item: 'potion', recipe: 'mix_potion', makes: 2, dose: 1, vessel: F([F(['jar', 2]), F(['vials', 2])]), who: 'Whoever drinks it' },
  flask: { name: 'Flask', item: 'flask', recipe: 'mix_flask', makes: 2, dose: 1, vessel: F([F(['jar', 2]), F(['vials', 2])]), who: 'Everyone it splashes' },
  coated: { name: 'Arrows', item: 'coated', recipe: 'mix_coated', makes: 10, dose: 1, vessel: F([F(['bolt', 10]), F(['wood', 2])]), who: 'Whoever it hits' },
  vessel: { name: 'Siege vessel', item: 'vessel', recipe: 'mix_vessel', makes: 2, dose: 2, vessel: F([F(['jar', 4]), F(['vials', 4])]), who: 'Everyone where it lands' },
  // the second age: one item for every machine and the sprayer
  canister: { name: 'Canister', item: 'canister', recipe: 'mix_canister', makes: 2, dose: 2, vessel: F([F(['brass', 2]), F(['vials', 2]), F(['jar', 4])]), who: 'Everyone in the room', age: 2 },
});

/**
 * What goes into a machine (v0.11 CHEM). takes: the aspects that do something there, or '*' for whatever works on people (the
 * sprayer). of: structure ids; flag: any structure with this flag. a: the machine in a sentence. A mixture fits when one of its
 * effects is among `takes`. Another machine is another row here, and a use of chemPct (js/game/colony/chemistry.js) where it runs.
 */
export const MACHINE = rows({
  tank: { of: F(['tank']), takes: F(['seal', 'purify']), a: 'A tank' },
  valve: { of: F(['valve']), takes: F(['seal']), a: 'A valve' },
  grille: { of: F(['grille']), takes: F(['seal', 'filter']), a: 'A pipe grille' },
  vent: { of: F(['ventshaft']), takes: F(['filter']), a: 'A vent shaft' },
  fan: { of: F(['bellowsfan']), takes: F(['filter']), a: 'A fan' },
  heatvent: { of: F(['heat_vent']), takes: F(['filter']), a: 'A heat vent' },
  well: { of: F(['well']), takes: F(['purify']), a: 'A well' },
  cistern: { of: F(['cistern']), takes: F(['purify']), a: 'A cistern' },
  boiler: { of: F(['boiler']), takes: F(['clean']), a: 'A boiler' },
  chiller: { of: F(['chiller']), takes: F(['cool']), a: 'A chiller' },
  wall: { flag: 'wall', takes: F(['seal']), a: 'A wall' },
  sprayer: { of: F(['sprayer']), takes: '*', a: 'A sprayer' },
  rock: { takes: F(['blast']), a: 'A charge in the rock' },   // no building: the Blast order (work/vdig.js) takes a canister that explodes
});

/** The numbers of the second age (js/game/colony/chemistry.js). Integers; ticks: 600 an hour, 144,000 a season. */
export const CHEM = F({
  v: 1,
  // chemPct(s, b, what): [the aspect it needs, percent without it, percent with it]
  what: F({ leak: F(['seal', 100, 0]), dirt: F(['filter', 100, 0]), taint: F(['purify', 100, 0]), fuel: F(['clean', 100, 80]), stand: F(['clean', 100, 120]), coolant: F(['cool', 0, 100]) }),
  soon: 14400,              // a machine that is kept loaded gets its next canister this long before the last one is through
  pour: 100,                // ticks a hauler takes to load a machine
  filter: 60000,            // units of smoke, foul air and firedamp a filter takes out of its space an hour (a forge makes 11,000)
  wellR: 15,                // tiles round a purified well, cistern or tank in which nobody falls ill from water
  sealR: 6,                 // tiles along a wall that one canister seals
  sprays: 20,               // sprays in a canister
  reach: 9,                 // tiles of its room a sprayer reaches with current, in the open, and without current
  open: 5,
  thin: 3,
  mild: 1,                  // a helpful spray is this much weaker than a flask, and lasts this percent of its time
  time: 200,
  gap: 60,                  // ticks between two sprays
  outlets: 6,               // pipe grilles one sprayer blows through
  blastR: 2,                // tiles a canister charge reaches in rock (blasting powder: 1)
});

export const ALCH = F({
  v: 1,
  rMax: 3,                  // tiles the widest flask reaches (a siege vessel a little more: alchfight.js)
  weaker: 1,                // two that only share a pot: each loses this much strength
  same: 1,                  // the same aspect twice: the stronger one gains this much
  stepPct: 25,              // time a step of strength away from 3 adds or takes
  grades: F([null, 'Weak', 'Mild', null, 'Strong', 'Great']),   // the word for a strength
  yieldPer: 4,              // percent more out of a batch for each level of Medicine
  start: F(['water+herbs', 'water+dimroot', 'water+glowcap', 'oil+ash']),   // what anyone who learns Mixtures can already make
  start2: F(['water+clay', 'water+sand', 'water+lime', 'water+potash', 'water+ingot.copper']),   // and Chemistry: one for each job
  valuePct: 3,              // percent of the item's own price added for each tenth of a coin of ingredients
  score: F({ strength: 20, costDiv: 20, second: 15, wrong: 40 }),   // bestFor: strong first, but not at any price
  // recipes brought from outside
  settlerLvl: 5, settlerPct: 40, foePct: 25, docPct: 30,
});

export const ALCH_WORDS = F({
  touch: 'Whoever it touches',
  both: '{a} and {b}', bothEnd: '; each is weaker than on its own', moreEnd: '; stronger than either alone', drownEnd: '; the {base} drowned {noun}',
  spoil: '{why}: it comes to nothing.', drownedAll: 'The {base} drowns {noun}: it comes to nothing.',
  hintPair: 'Together they become something new.', hintSame: 'Two of a kind: it should be stronger.', hintPlain: 'They share the pot, but do not help each other.',
  hintOpposite: 'They hiss at each other. It may spoil.', hintDrown: 'The {base} may drown it.',
  friendArrow: 'An arrow hurts whoever it helps. Throw it in a flask instead.', friendSiege: 'A siege vessel lands like a boulder. Throw it in a flask to help friends.',
  flaskFirst: 'Nobody knows yet what it does. Try it once in a flask.',
  noTech: 'The hold must learn Mixtures first.', noKey: 'That is not a mixture.', noWay: 'There is no such use.',
  need: 'Needs {list}.', needOne: '{n} more {what}',
  startTitle: 'The hold can mix', startText: 'Build an Alchemist\'s bench. The recipe book begins with {list}.',
  newTitle: 'New mixture: {name}', newText: '{who} tried {ings} in {base}. {words} It is in the recipe book.',
  badTitle: 'It came to nothing', badText: '{who} tried {ings} in {base}. {words} The pots are kept, and nobody needs to try it again.',
  broughtTitle: 'A recipe: {name}', settlerText: '{who} knows how to make {name}, from {ings} in {base}. {words}',
  docText: '{who} read how to make {name}, from {ings} in {base}. {words}',
  foeLine: 'Among their things was a recipe for {name}',
  docTitle: 'On {name}, from {ings}', docLog: 'Read {book}: the hold can make {name}.',
  someone: 'The hold', and: ' and ',
  // the second age
  machine: 'In a machine it {does}.', toolWeak: ', each for less long than on its own', toolMore: ', and lasts longer',
  toolOnly: 'This does nothing to people. Put it in a machine, from a canister.',
  canFirst: 'Nobody knows yet what it does. Try it once in a flask or a canister.', canOnly: 'Nobody knows yet what it does. Try it once in a canister.',
  noTech2: 'The hold must learn Chemistry first.',
  fitNot: '{a} needs a mixture that {need}. This one {does}.', fitPeople: 'does something to people', or: ' or ',
  sprayTool: 'A sprayer needs a mixture that does something to people. This one {does}.', sprayBlast: 'It would blow the sprayer off the wall. Use it as a charge in the rock instead.',
  noMachine: 'Nothing can be loaded into that.',
  start2Title: 'Chemistry for machines', start2Text: 'The bench fills canisters now. Tap a boiler, tank, well, vent or chiller to load one.',
});

/** Words of the second age's machines (js/game/colony/chemistry.js). why: what a load does there, a sentence of its own. */
export const CHEM_WORDS = F({
  why: F({
    seal: 'Leaks and cracks of its pipes close, and new ones do not drip.', wall: 'No water seeps in along this wall any more.', filter: 'It cleans smoke, foul air and firedamp out of the room.',
    purify: 'Nobody falls ill from the water near it.', clean: 'It burns a fifth less fuel and stands a fifth more pressure.', cool: 'It can run: a chiller needs a coolant.', spray: 'Sprayed into the room, {n} times.',
  }),
  no: F({
    gone: 'There is nothing there.', built: 'It is not finished.', none: 'There is no canister of it in the hold.', key: 'No such mixture.', empty: 'It is empty.', wait: 'It has only just sprayed.',
    ours: 'It would hurt our own people in the room. Hold the button to spray anyway.', fire: 'It would set the room on fire. Hold the button to spray anyway.', nobody: 'Nobody there needs it.', sprayer: 'That is not a sprayer.',
    dryWall: 'No water comes in by this wall, so there is nothing to seal.',
  }),
  spray: F({ empty: 'It is empty. Tap Canister to choose a mixture.', ready: 'Ready: {n} sprays of {name} left.', thin: 'Ready: {n} sprays of {name} left. Without current it only reaches {r} tiles.', coming: 'A canister of {name} is on its way.', way: 'It waits for a canister of {name}: nobody can get to the sprayer.', can: 'It waits for a canister of {name}: nobody can get to it.', kept: 'It waits for a canister of {name}: that one is forbidden.', who: 'It waits for a canister of {name}: nobody does hauling.', want: 'It waits for a canister of {name}: there is none in the hold.' }),
  outTitle: 'A chiller has no coolant', outText: 'The chiller at {x}, {y} has used up its coolant and stands still, and the hold has no canister of {name} left. Make one at the Alchemist\'s bench: a chiller is the one machine that cannot do without.',
});

const G = 'ALCH2';
const mixItem = (id, name, stack, value, art, text) => ({ id, name, cat: 'goods', stack, mass: 1, value, art, gate: G, text });
const mixRecipe = (d, name, work, text) => ({ id: d.recipe, name, bench: ['alchemist'], in: [{ k: d.vessel[0][0], n: d.vessel[0][1] }], out: [{ k: d.item, n: d.makes }], mix: d.id, gate: G,
  skill: 'medicine', work, minSkill: 0, quality: false, tech: 'mixtures', xp: work * 10, stage: '2', text });
export const DATA = {
  item: [   // cat 'goods': most traders buy goods, and none sells them, so nobody ever carries an empty flask
    mixItem('potion', 'Potion', 25, 20, 'item.potion', 'A mixture to drink, or to rub in.'),
    mixItem('flask', 'Flask', 25, 20, 'item.flask', 'A thin flask of a mixture. It breaks where it is thrown.'),
    mixItem('coated', 'Arrows', 50, 4, 'item.coated', 'Arrows and bolts with a mixture on the heads, for bows, crossbows and the bolt battery.'),
    mixItem('vessel', 'Siege vessel', 10, 40, 'item.vessel', 'A clay pot of a mixture, for the stonethrower.'),
    { ...mixItem('canister', 'Canister', 10, 40, 'item.canister', 'A mixture in brass and glass, for a machine: a boiler, a tank, a vent, a chiller, a sprayer. Also a charge for the Blast order.'), gate: 'MODERN' },   // v0.11 CHEM
  ],
  recipe: [
    mixRecipe(DELIVERY.potion, 'Potion', 40, 'A mixture in two small jars, to drink.'),
    mixRecipe(DELIVERY.flask, 'Flask', 40, 'A mixture in two thin jars, to throw.'),
    mixRecipe(DELIVERY.coated, 'Coated arrows', 50, 'Ten bolts, or ten arrows cut from two logs, dipped in a mixture.'),
    mixRecipe(DELIVERY.vessel, 'Siege vessel', 70, 'Two heavy pots of a mixture for a stonethrower.'),
    // the one base with no source at home until now
    { id: 'roast_embersalts', name: 'Ember salts', bench: ['alchemist'], in: [{ k: 'coal', n: 4 }, { k: 'salt', n: 4 }], out: [{ k: 'embersalts', n: 2 }], gate: G,
      skill: 'medicine', work: 60, minSkill: 2, quality: false, tech: 'mixtures', xp: 600, stage: '2', text: 'Coal and salt roasted together until they glow.' },
    { ...mixRecipe(DELIVERY.canister, 'Canister', 70, 'Two canisters of a mixture, for machines and sprayers. Brass, glass or clay will hold it.'), gate: 'MODERN', tech: 'chemistry' },   // v0.11 CHEM
  ],
};
