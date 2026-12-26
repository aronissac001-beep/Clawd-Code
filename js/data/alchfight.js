// v0.10.3 THROW: what a mixture does once it leaves the bench (owner THROW; behind ALCH2, js/game/core/flags.js). What is in a
// mixture is js/data/alchemy.js (MIX); how it lands is js/game/threat/alchfight.js; the small reads other systems make (who
// is held, hidden, slowed, hardened) are js/game/threat/mixstate.js. Original text only. Numbers are integers; 20 ticks are
// one second at 1x, 600 one game hour.

/** One row an effect. ticks: how long it lasts at strength 3 (each point of strength more or less changes it by a quarter);
 *  linger: how long its cloud hangs where it bursts; every: a cloud with it works again on those inside every so often. */
export const FX = Object.freeze({
  heal: Object.freeze({ good: true, ticks: 2400, linger: 100, every: 40, blood: 10, ease: 12, foeHp: 8 }),
  sleep: Object.freeze({ harm: true, held: true, ticks: 600, linger: 120, every: 20, rest: 2 }),
  frost: Object.freeze({ harm: true, ticks: 400, linger: 400, every: 40, freezeAfter: 60, holdFrom: 2, slowPct: 50, chill: 60 }),
  smoke: Object.freeze({ ticks: 0, linger: 600, every: 0, aimPct: 35, seeTiles: 2, gas: 40 }),
  acid: Object.freeze({ harm: true, ticks: 1200, linger: 60, every: 0, dmg: 3, wear: 12, door: 30, softPct: 10 }),
  glow: Object.freeze({ ticks: 1200, linger: 1200, every: 0, aim: 10, lvl: 3, r: 4 }),
  haste: Object.freeze({ good: true, ticks: 1800, linger: 0, every: 0, movePct: 150, workPct: 125 }),
  stoneskin: Object.freeze({ good: true, ticks: 1800, linger: 0, every: 0, guardPct: 12, guardMax: 60 }),
  fear: Object.freeze({ harm: true, ticks: 600, linger: 0, every: 0, morale: 13 }),
  change: Object.freeze({ harm: true, held: true, ticks: 600, linger: 0, every: 0, hop: 15 }),
  blast: Object.freeze({ harm: true, ticks: 0, linger: 20, every: 0, dmg: 9, bld: 45 }),
  fire: Object.freeze({ harm: true, ticks: 160, linger: 60, every: 0, dmg: 2, burnEvery: 20 }),
});
export const FX_IDS = Object.freeze(Object.keys(FX));
/** Opposites: when one lands on the other, both are gone. Nothing else mixes: the same effect twice keeps the stronger. */
export const FX_UNDO = Object.freeze({ frost: Object.freeze(['fire', 'haste']), fire: Object.freeze(['frost']), haste: Object.freeze(['frost', 'sleep']), sleep: Object.freeze(['haste']) });
/** What a changed person or foe looks like, by id (the art and the thought agree). */
export const SHAPES = Object.freeze(['hare', 'hen', 'frog', 'piglet']);

export const ALCHF = Object.freeze({
  radius: 2,             // tiles a thrown flask reaches when the mixture does not say
  siegeRadius: 1,        // and a vessel this much further
  shotPct: 50,           // a coated shot carries this much of the time a flask would
  range: 6,              // tiles a flask can be thrown
  throwEvery: 100,       // ticks between two throws by one soldier
  look: 20,              // ticks between two looks for a target
  flight: Object.freeze({ throw: 3, siege: 3, base: 6, shot: 8 }),   // ticks a tile in the air, and the least
  keep: Object.freeze({ flask: 3, coated: 12 }),   // what a soldier with a kit row carries
  clouds: 24, flights: 64,        // the most at once (the oldest cloud goes first)
  hurtBlood: 70,         // blood percent under which a friend is badly hurt
  beastPct: 25,          // a great beast shakes a change, a sleep or a freeze off in this share of the time
  beastHp: 200,          // an elite or a foe with this much health counts as one
  noBlast: 2,            // tiles a soldier keeps an exploding flask from the hold's own buildings
  siegePct: 50,          // a vessel does this much of the engine's plain damage on top of its mixture
  miss: 2,               // tiles a vessel that misses falls off by
  load: 10,              // vessels or coated bolts carried to an engine at once
  loadAt: 3,             // an engine with fewer than this is brought more
  ice: 1200,             // ticks shallow water stays frozen
  raidPct: 9,            // of a hundred raiders, those who carry a flask once the hold has made mixtures
  raidMax: 2,            // the most in one raid
  raidKeys: Object.freeze(['oil+ash', 'oil+charcoal', 'spirit+dimroot']),   // smoke, fire, sleep
  raidRange: 5,
  lightEvery: 40,      // ticks between two steps of a carried light
  recipePct: 34,         // a beaten one leaves its recipe this often
  report: 4,             // mixtures named in a battle report
});

/** Words. {name} is a mixture ('healing mist'). */
export const ALCHF_WORDS = Object.freeze({
  used: 'Mixtures used: {list}',
  hitOwn: '{who} hurt {whom} with {name}',
  no: Object.freeze({
    off: 'Mixtures come in a later version',
    key: 'No such mixture',
    who: 'Nobody to use it',
    dead: 'They are dead',
    down: 'They cannot do that now',
    none: 'There is none of it in the hold',
    carry: 'They carry none of it',
    far: 'Too far to throw: 6 tiles at most',
    sight: 'They cannot see that spot',
    draft: 'Draft them first',
    engine: 'That is not a siege engine',
    nobody: 'Nobody is free to bring it',
    target: 'Nobody there to give it to',
    flight: 'Too much is in the air already',
  }),
  recipeTitle: 'A recipe: {name}',
  recipe: '{who} carried a flask of {name}. The hold knows how it is made now.',
});

export const DATA = {
  thought: [
    { id: 'mix_saved', label: 'A healing flask saved me', value: 6, durationH: 48, tags: ['event'], text: 'They were bleeding badly, and then they were not.' },
    { id: 'mix_hare', label: 'I was a hare for an hour', value: 2, durationH: 24, tags: ['event'], text: 'Everything smelled of clover.' },
    { id: 'mix_hen', label: 'I was a hen for an hour', value: 2, durationH: 24, tags: ['event'], text: 'There is still a feather somewhere.' },
    { id: 'mix_frog', label: 'I was a frog for an hour', value: -1, durationH: 24, tags: ['event'], text: 'They do not want to talk about the flies.' },
    { id: 'mix_piglet', label: 'I was a piglet for an hour', value: 2, durationH: 24, tags: ['event'], text: 'The mud was better than they expected.' },
    { id: 'mix_hurt', label: 'Hurt by our own flask', value: -8, durationH: 48, tags: ['event'], text: 'Somebody on our side threw it.' },
    { id: 'mix_brisk', label: 'A quick draught', value: 2, durationH: 6, tags: ['event'], text: 'The whole day seems to stand still for them.' },
  ],
};
