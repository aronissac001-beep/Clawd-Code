// v0.10.3 MIX: the first age of alchemy (owner MIX; behind ALCH2, js/game/core/flags.js; docs/SYSTEMS-V10.md, Alchemy).
// Rows only; the rules that turn them into mixtures are js/game/colony/alchemy.js, what a mixture does in the world is
// js/game/threat/alchfight.js. Original text only. Numbers are integers; 600 ticks are one game hour.
//
//   a mixture   = one BASE and one or two INGREDIENTS. Its key is their ids in row order: 'oil+glowcap+gem.garnet'
//   an effect   = one ASPECT at a strength of 1 to 5. Every ingredient brings one
//   two together: the same aspect is stronger; a PAIR is a mixture with a name of its own; OPPOSITES spoil; anything else
//                 gives both, each a step weaker. Water and brine drown fire and blasts
//   a DELIVERY  = one item kind that carries a mixture (in its material slot): potion, flask, coated arrows, siege vessel
//
// APPEND ONLY: INGREDIENT and BASE order is the order inside a key, and keys are in saves. The second age (chemistry) adds
// rows here: a base or an ingredient with `age: 2`, aspects of its own, and a delivery for pipes and vents.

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
  blast: { adj: 'Exploding', does: 'is hit by an explosion', brief: 'is hit by an explosion', noun: 'the blast', ticks: 0, side: 'harm', tint: '#ff8a4c', smell: 'It ticks. Put it down slowly.',
    dry: 'Nobody would drink this: it explodes. Throw it, or fire it from an engine.' },
  fire: { adj: 'Burning', does: 'burns, and so does what stands there', brief: 'burns', noun: 'the fire', ticks: 160, side: 'harm', tint: '#ff5a2e', smell: 'It is warm, and gets warmer.',
    dry: 'Nobody would drink this: it burns. Throw it instead.' },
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
});

/** Two aspects that undo each other: the mixture comes to nothing. */
export const OPPOSITES = F([
  F(['frost', 'fire', 'Cold and fire undo each other']), F(['frost', 'haste', 'Cold and speed undo each other']),
  F(['sleep', 'haste', 'Sleep and speed undo each other']), F(['heal', 'acid', 'The acid eats the healing']),
  F(['smoke', 'glow', 'The smoke swallows the light']),
]);

/** The named mixtures. ab: the two aspects, the leading one first; up: strength added to each; r: tiles more; time: percent;
 *  drop: an aspect that only shapes the other; drink: it may be drunk whatever its parts say. does: after 'Whoever it touches'. */
const P = (id, name, a, b, does, o = {}) => F({ id, name, ab: F([a, b]), up: F(o.up || [0, 0]), r: o.r || 0, time: o.time || 100, drop: o.drop || null, drink: o.drink === true, does });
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
]);

/** The ways a mixture is carried. item, recipe: their ids; makes: units from one batch; vessel: what holds it, the first the
 *  hold has; dose: batches of base and ingredients it takes; who: starts the sentence. */
export const DELIVERY = rows({
  potion: { name: 'Potion', item: 'potion', recipe: 'mix_potion', makes: 2, dose: 1, vessel: F([F(['jar', 2]), F(['vials', 2])]), who: 'Whoever drinks it' },
  flask: { name: 'Flask', item: 'flask', recipe: 'mix_flask', makes: 2, dose: 1, vessel: F([F(['jar', 2]), F(['vials', 2])]), who: 'Everyone it splashes' },
  coated: { name: 'Arrows', item: 'coated', recipe: 'mix_coated', makes: 10, dose: 1, vessel: F([F(['bolt', 10]), F(['wood', 2])]), who: 'Whoever it hits' },
  vessel: { name: 'Siege vessel', item: 'vessel', recipe: 'mix_vessel', makes: 2, dose: 2, vessel: F([F(['jar', 4]), F(['vials', 4])]), who: 'Everyone where it lands' },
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
  noTech: 'The hold must learn Mixtures first.', noKey: 'That is not a mixture.', noWay: 'There is no such use.', later: 'Mixtures come in a later version.',
  need: 'Needs {list}.', needOne: '{n} more {what}',
  startTitle: 'The hold can mix', startText: 'An Alchemist\'s bench needs only wood and stone blocks. Say there what a mixture should do and how you will use it. The recipe book begins with {list}; everything else is learned by trying it once.',
  newTitle: 'New mixture: {name}', newText: '{who} tried {ings} in {base}. {words} It is in the recipe book.',
  badTitle: 'It came to nothing', badText: '{who} tried {ings} in {base}. {words} The pots are kept, and nobody needs to try it again.',
  broughtTitle: 'A recipe: {name}', settlerText: '{who} knows how to make {name}, from {ings} in {base}. {words}',
  docText: '{who} read how to make {name}, from {ings} in {base}. {words}',
  foeLine: 'Among their things was a recipe for {name}',
  docTitle: 'On {name}, from {ings}', docLog: 'Read {book}: the hold can make {name}.',
  someone: 'The hold', and: ' and ',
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
  ],
  recipe: [
    mixRecipe(DELIVERY.potion, 'Potion', 40, 'A mixture in two small jars, to drink.'),
    mixRecipe(DELIVERY.flask, 'Flask', 40, 'A mixture in two thin jars, to throw.'),
    mixRecipe(DELIVERY.coated, 'Coated arrows', 50, 'Ten bolts, or ten arrows cut from two logs, dipped in a mixture.'),
    mixRecipe(DELIVERY.vessel, 'Siege vessel', 70, 'Two heavy pots of a mixture for a stonethrower.'),
    // the one base with no source at home until now
    { id: 'roast_embersalts', name: 'Ember salts', bench: ['alchemist'], in: [{ k: 'coal', n: 4 }, { k: 'salt', n: 4 }], out: [{ k: 'embersalts', n: 2 }], gate: G,
      skill: 'medicine', work: 60, minSkill: 2, quality: false, tech: 'mixtures', xp: 600, stage: '2', text: 'Coal and salt roasted together until they glow.' },
  ],
};
