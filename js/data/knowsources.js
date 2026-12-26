// v0.9.9 SRC: where knowledge comes from besides doing (owner SRC; v0.10.0). Read by
// js/game/colony/knowsources.js. Understanding is 0-1000 per technology (js/game/colony/knowledge.js); a hold can learn
// every technology by doing alone, so everything here only shortens the road.
//   settlers   what a newcomer worked at, their best skill and the people they come from
//   foes       a beaten raid's arms and engines, by the people that sent it
//   documents  the one existing item kind 'book', named "On <technology>": a scholar reads it at a Study desk, once
// Plain data; integers; technology ids are js/data/research.js rows (an id that is not there is skipped).

export const KSRC = Object.freeze({
  v: 1,
  settler: Object.freeze({
    base: 120,          // what anyone of a trade knows of it
    perLevel: 10,       // per level of the skill behind it
    home: 100,          // more when their people are known for that technology or its branch
    max: 350,
    secondLvl: 7,       // a best skill this high (or a home craft) brings a second technology ...
    secondPct: 60,      // ... at this share
    fadePer: 2, fadeMin: 40,   // each settler already taught from takes 2 % off the next one's, down to 40 %
    lines: 3,           // people named in a joining letter; the rest are counted
  }),
  foe: Object.freeze({
    minPct: 34,         // a raid that lost (fell, was taken or broke and ran) a smaller share than this only left: no lesson
    base: 80, perPct: 2,   // 80 + 2 for each percent beaten: 148 to 280
    captain: 60,        // its leader fell or was taken
    captive: 30, captiveMax: 90,   // for each captive
    siege: 150,         // engines left standing at the gate
    max: 550,
    secondAt: 75, secondPct: 50,   // beaten this thoroughly (or a siege): a second technology at half
    officerBookPct: 60, // a leader who fell carried a book
    beast: 60, beastPer: 1, beastMax: 150,   // beasts: hunting or medicine at most
  }),
  doc: Object.freeze({
    base: 200, perQ: 50,       // a book teaches 200 + 50 a quality step: Plain 250, Fine 300, Superior 350
    tablet: 500,               // an Old Crown tablet
    readMin: 180,              // game minutes at the desk
    deepPct: 50,               // a Deep Reader gets this much more from it
    q: Object.freeze({ ruin: 3, guest: 2, trade: 1, officer: 2, pact: 2 }),
    tradePct: 50,              // caravans that carry one
  }),
  pact: 250,                   // an allied people's scholar, once a year
});

/** Skill -> technologies someone good at it may know, plain ones first. ('mixtures', v0.10.3: skipped while its gate is closed.
 *  Recipes for mixtures come the same ways: how often is js/data/alchemy.js ALCH, settlerPct, foePct and docPct.)
 *  v0.11 ELEC: the electric age stands last in each list and is skipped in the same way while MODERN is off. */
export const SKILL_TECHS = Object.freeze({
  mining: Object.freeze(['bloomery', 'supports', 'prospecting', 'smelting', 'blasting', 'cartways']),
  construction: Object.freeze(['roofing', 'masonry', 'supports', 'watchtowers', 'masonry2', 'aqueducts', 'fieldworks', 'hoists']),
  woodcraft: Object.freeze(['carpentry', 'charcoal', 'fletching', 'waterworks', 'axles', 'sawmill', 'treadwheel']),
  masonry: Object.freeze(['masonry', 'pottery', 'masonry2', 'lime', 'sculpture', 'aqueducts', 'sanitation']),
  smithing: Object.freeze(['bloomery', 'charcoal', 'smelting', 'smithing', 'steel', 'crucible', 'triphammer', 'brass', 'emberforge', 'motors', 'compressedair', 'arcworks']),
  tailoring: Object.freeze(['tanning', 'weaving', 'tailoring']),
  cooking: Object.freeze(['cooking', 'brewing', 'milling', 'smokehouse']),
  growing: Object.freeze(['herbalism', 'milling', 'brewing', 'irrigation']),
  animals: Object.freeze(['tanning', 'hunting', 'husbandry']),
  medicine: Object.freeze(['herbalism', 'mixtures', 'medicine2', 'sanitation', 'alchemy', 'chemistry']),
  melee: Object.freeze(['smithing', 'watchtowers', 'siegecraft', 'steel', 'fieldworks']),
  archery: Object.freeze(['hunting', 'fletching', 'watchtowers', 'siegecraft', 'siegeengines']),
  social: Object.freeze(['brewing', 'coinage', 'guildcharters', 'lawcodes', 'broadsheets']),
  lore: Object.freeze(['herbalism', 'mixtures', 'waterworks', 'mechanisms', 'glassblowing', 'alchemy', 'lenses', 'printing', 'linkage', 'pumpworks', 'steam', 'electricity', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry']),
  art: Object.freeze(['pottery', 'sculpture', 'glassblowing', 'lanterns', 'jewellery', 'brass']),
});
/** The arms a foe carries (threat/stats.js gear) -> what they teach. */
export const GEAR_TECHS = Object.freeze({
  club: Object.freeze(['carpentry', 'smelting']),
  spear: Object.freeze(['bloomery', 'smithing']),
  sword: Object.freeze(['smithing', 'steel']),
  hammer: Object.freeze(['smithing', 'crucible']),
  shortbow: Object.freeze(['fletching']),
  longbow: Object.freeze(['fletching', 'watchtowers']),
  crossbow: Object.freeze(['siegecraft', 'mechanisms']),
  pick: Object.freeze(['supports', 'blasting', 'prospecting']),
});
/** v0.11 ARC: what an Old Crown tablet teaches first (the Guide says so): gears and levers before the engines made of them. */
export const TABLET_ORDER = Object.freeze(['mechanisms', 'siegecraft']);
export const SIEGE_TECHS = Object.freeze(['siegecraft', 'mechanisms', 'siegeengines', 'fieldworks', 'arcworks']);
/** What any host's kit may teach when its people's own crafts are known already. */
export const HOST_TECHS = Object.freeze(['smithing', 'fletching', 'watchtowers', 'siegecraft', 'steel', 'mechanisms', 'fieldworks', 'tailoring', 'crucible', 'siegeengines', 'blasting', 'alchemy', 'triphammer', 'cartways', 'electricity', 'motors', 'compressedair', 'chemistry', 'arcworks']);
export const BEAST_TECHS = Object.freeze(['hunting', 'herbalism', 'medicine2']);
/** The legacy raid roles (a hold with no world record): the people behind each (or their own crafts) and its name. */
export const ROLE_PEOPLES = Object.freeze({
  ashfang: Object.freeze({ people: 'emberkin', name: 'the Ashfang Clans' }),
  gutterkin: Object.freeze({ people: null, techs: Object.freeze(['supports', 'mechanisms', 'blasting', 'cartways', 'alchemy', 'hoists']), name: 'the Gutterkin' }),
  crown: Object.freeze({ people: 'human', name: 'the Crown' }),
});
/** Foe kind (js/data/raiders.js `kind`) -> its role when the raid names no people. */
export const FOE_ROLE = Object.freeze({ reaver: 'ashfang', gutterkin: 'gutterkin' });

/** Words. {n} amounts are understanding out of 1000. */
export const KSRC_WORDS = Object.freeze({
  settler: '{who} was {job} {where}: {techs}.',
  where: 'in {home}', among: 'among the {people}', human: 'in the old towns',
  more: { one: 'One more brings a trade of their own.', other: '{n} more bring trades of their own.' },
  tech: '{tech} +{n}',
  foe: 'From the arms of {people} the hold learned: {techs}',
  siege: 'From the engines {people} left behind the hold learned: {techs}',
  beast: 'From the slain beasts the hold learned: {techs}',
  foeTitle: 'What they left behind',
  book: 'Their leader carried a book: {book}',
  docTitle: 'On {tech}', docBy: 'On {tech}, by {who}',
  read: ' (read)',
  readLog: 'Read {book}: {techs}.',
  tradeTitle: 'A book for sale',
  tradeText: 'The {trader} carries a book: {book}. A scholar can read it at a Study desk.',
  pactScholar: 'A scholar of {civ} came by the road and taught what {civ} knows: {techs}.',
  msText: '{civ} offers a book, {book}, for {n} coins. A scholar can read it at a Study desk.',
  msBought: 'The book has come: {book}. A scholar can read it at a Study desk.',
  whyDoc: 'A book the hold has not read', whyTablet: 'An Old Crown tablet the hold has not read',
  old: {
    title: 'What the hold had studied',
    lore: 'The {n} lore your scholars had saved is now knowledge.', done: 'Learned: {x}.', part: 'Well begun: {x}.',
    now: 'From here on the hold learns by doing, from newcomers and beaten enemies, and from books. Hold, then Research, shows what is closest.',
  },
  labelDoc: '{book}', labelFoe: 'Beaten: {people}', labelBeast: 'Slain beasts',
});
