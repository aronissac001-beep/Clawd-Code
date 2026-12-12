// v0.8 NOB: nobles' demands and strange moods (docs/FEATURES-v08.md F7; step NOB, wave 3). Owner NOB.
// Logic: js/game/colony/offices.js (demands, section "v0.8 NOB"), js/game/people/seizures.js (the claim, gather and
// make phases, section "v0.8 NOB"), js/game/colony/legends.js (the hold's artifacts in the world's history). Every rule
// runs only while NOBLES2 is on (js/game/core/flags.js; tests and ?nobles2=1 force it with seizures.js setNobles2).
// Words: the reasons, letters and mood names here; the artifact grammar in js/data/text/artifacts.js; screen words in
// js/ui/strings-en.js (nob2.*). No Hollow words: the three moods are Inspired, Grieving maker and Grim mood.

/** Demand balance (F7). Days are game days. */
export const NOB2 = Object.freeze({
  firstYearDays: 40,      // no demand in the hold's first year (DAYS_PER_YEAR, 40 days; kept here so the data reads alone; v0.8.2 W3-SHIP: was 112)
  dueMin: 10, dueMax: 20, // the deadline, by hash of the seed, the day and the noble
  roomPct: 30,            // of demands, the share that ask for a room (an unmet need of the office) when one is unmet
  gemPct: 40,             // of item demands, the share that want a gem set in the piece (when the hold has cut gems)
  moodMet: 10, moodMissed: -10,
  renownMet: 3,           // renown points (officeRec.bonus, the item's domain) for a met demand
  visitAfterDays: 30,     // an artifact this old may draw a visitor who asks to see it ...
  visitPct: 20,           // ... with this daily chance (a hash), at most one a season
  renownVisit: 1,
});

/** What each office may demand (item kinds, in order of the office's taste). Gem-settable kinds may come gem-set. */
export const DEMAND_KINDS = Object.freeze({
  thane: Object.freeze(['goblet', 'ring', 'amulet', 'bracelet', 'figurine', 'statue', 'chair', 'table', 'finepottery', 'book']),
  lord: Object.freeze(['crown', 'circlet', 'goblet', 'amulet', 'statue', 'tapestry', 'sword', 'chair', 'table', 'banner']),
});

/** The reason a demand gives (grammar keys; the letter reads `text`). */
export const REASONS = Object.freeze([
  { id: 'why_guest', text: 'a guest of rank will sit at our table before the season turns' },
  { id: 'why_name', text: 'a noble of this hold must not be seen with less than the nobles of the lowlands' },
  { id: 'why_oath', text: 'an oath sworn at the founding is to be renewed upon it' },
  { id: 'why_kin', text: 'it is a gift promised to kin far away' },
  { id: 'why_feast', text: 'the next feast should have something worth the telling' },
  { id: 'why_dream', text: 'they saw it in a dream and cannot rest until it is real' },
  { id: 'why_rival', text: 'a rival boasted of one, and the hold will not be outdone' },
  { id: 'why_memory', text: 'one like it was lost in their youth' },
]);

/** Letter words. {title} {name} {what} {why} {days} {stakes}. */
export const DEMAND_TEXT = Object.freeze({
  title: 'A demand from {title} {name}',
  item: 'They ask for {what} within {days} days, because {why}.',
  room: 'They ask for {what} within {days} days, because {why}.',
  stakes: 'Met: renown for the hold and a glad noble. Missed: a bitter noble, and the matter may come before the law.',
  metTitle: 'A demand met',
  met: '{name} has {what}, as demanded. The hold\'s name grows.',
  missedTitle: 'A demand missed',
  missed: 'The demand of {name} was not met in time: {what}.',
  gemSet: 'gem-set',
  visitTitle: 'A visitor asks to see {art}',
  visit: 'A traveller has heard of {art}, made by {maker}, and asks to see it. They leave with the tale, and the hold\'s name travels with them.',
});

/** The moods' player names (seizure ids stay 'ember', 'brooding', 'whispered'). */
export const MOOD_NAMES = Object.freeze({ ember: 'Inspired', brooding: 'Grieving maker', whispered: 'Grim mood' });
/** Grim mood artifact names (original; picked by hash). Used while NOBLES2 is on, in place of the older grey names. */
export const GRIM_NAMES = Object.freeze(['The Long Night', 'Gravewright', 'Coldiron', 'The Bitter Vow', 'Blackmantle',
  'The Shut Door', 'Rustheart', 'The Ninth Bell', 'Weeping Anvil', 'The Low Fire']);

export const DATA = {
  thought: [
    { id: 'nob_demand_met', label: 'My demand was met', value: 10, durationH: 240, tags: ['office'], text: 'What they asked for was made in time.' },
    { id: 'nob_demand_missed', label: 'My demand was ignored', value: -10, durationH: 240, tags: ['office'], text: 'What they asked for never came.' },
    { id: 'nob_grim_work', label: 'Grim mood', value: -2, durationH: 0, tags: ['ember'], text: 'A dark need to make something will not let go.' },
    { id: 'nob_grim_made', label: 'Made something grim', value: 2, durationH: 120, tags: ['ember'] },
  ],
  // ---- v0.8 W3-SHIP (glue): the Chronicle lines of a met or missed demand (offices.js closeDemand; the Annals' Years) ----
  text: [
    { id: 'chron_demand_met', text: '{name} had {what}, as they demanded.', vars: ['name', 'what'] },
    { id: 'chron_demand_missed', text: 'The demand of {name} went unmet: {what}.', vars: ['name', 'what'] },
  ],
};
