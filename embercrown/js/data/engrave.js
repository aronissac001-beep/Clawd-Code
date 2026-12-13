// v0.8 ENG: Engrave and Prospect (the two Orders cards). Owner ENG. Logic: js/game/work/engrave.js (the engrave giver,
// subjects, room beauty, the admire thoughts) and js/game/work/prospect.js (the survey giver and its letter); art:
// js/engine/art/engrave.js. Every rule runs only while ENGRAVE2 is on (js/game/core/flags.js; tests and ?engrave2=1 force
// it with work/engrave.js setEngrave2). Words: the thoughts and the subject grammar here; screen words in
// js/ui/strings-en.js (eng2.*). Original text only.

/** Balance. Minutes are game minutes; beauty and value are per engraved tile at Plain (x the quality row's percent). */
export const ENG2 = Object.freeze({
  smoothMin: 40,        // dressing a rough face or floor first (Masonry XP)
  engraveMin: 90,       // carving the engraving (Art XP)
  beauty: 3,            // room beauty per engraved tile at Plain (js/data/quality.js beauty percent: Crude 1 ... Legendary 15)
  value: 8,             // room wealth (coins) per engraved tile at Plain (quality value percent)
  smoothBeauty: 1,      // a smoothed rock wall face beside a room (a smoothed floor is the f_flag floor's own beauty)
  admireEvery: 300,     // ticks between the passers-by checks (30 game minutes)
  admireMin: 2,         // the lowest quality index that is admired (Fine)
  greatMin: 4,          // Masterwork and Legendary give the greater thought
  patternPct: 30,       // of engravings, the share that are patterns rather than the hold's story ...
  legendPct: 25,        // ... and of the rest, the share drawn from the vale's legends (when the hold has its own story)
  prospectMin: 60,      // a survey from the face
  prospectR: 5,         // the radius read through the rock (Mining 10+: one more)
  prospectBonusSkill: 10,
  prospectDz: 1,        // levels up and down read on a map with levels
});

/** Patterns, for engravings that tell no story. */
export const PATTERNS = Object.freeze([
  'a band of interlocking rings',
  'rows of pick and hammer marks, set close as a mason\'s signature',
  'a spiral that winds inward to a single point',
  'a lattice of crossed lines like the rails of a cart road',
  'flames climbing in tight ranks',
  'mountains in profile, one ridge behind another',
  'a border of oak leaves and acorns',
  'stars over a dark valley',
  'a coiled serpent with its tail in its own mouth',
  'stacked stones balanced one upon another',
  'a chain of linked hands around the edge',
  'waves breaking on a narrow shore',
]);

/** The quality sentence by quality index (Crude 0 ... Legendary 5). */
export const QUALITY_LINES = Object.freeze([
  'It is crudely made.',
  'It is plainly made.',
  'It is finely made.',
  'It is of superior make.',
  'It is a masterwork.',
  'It is a legendary work, and people come to look at it.',
]);

/** Subject templates by source (the hold's Chronicle ids, the vale's legends). {x} are filled from the entry. */
export const SUBJECTS = Object.freeze({
  founded: 'the founding of {hold} in {season}, and the first fire lit there',
  death: '{name}, who died of {cause}',
  artifact: '{item}, made by {maker}',
  masterwork: '{maker} at work on {item}',
  raid: 'the day a raid was thrown back from the gates of {hold}',
  tier: 'the day {hold} grew into a {name}',
  research: 'the scholars of {hold} learning {name}',
  tamed: '{tamer} taming a {kind}',
  fish: '{fisher} landing the first {fish} ever caught at {hold}',   // v0.9.0 W7-SHIP
  fishmany: 'the fishers of {hold} hauling in their {n}th catch',   // v0.9.0 W7-SHIP
  figure: '{name}, {title}',
  tale: 'an old tale: {text}',
});

export const DATA = {
  thought: [
    { id: 'admired_engraving', label: 'Admired a fine engraving', value: 3, durationH: 4, tags: ['beauty'], text: 'Walked past a Fine or Superior engraving in the hold.' },
    { id: 'admired_engraving_great', label: 'Admired a great engraving', value: 6, durationH: 6, tags: ['beauty'], text: 'Walked past a masterwork engraving in the hold.' },
  ],
};
