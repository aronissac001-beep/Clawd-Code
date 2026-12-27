// Crime and justice (EMBERCROWN-FORTRESS.md 3.9, F18; step Z2.12). Data owner G for K; logic
// js/game/colony/justice.js (K); screen js/ui/justiceui.js (I). On by default (owner decision 1): Settings > Hold
// > Laws turns it off, at most once a season.
//
// CRIMES: the acts that open a case while the laws are on. sev is the base severity (1-4); `worse` names the
//   detail that adds one (vandalism: a thing destroyed or three hits; theft: an artifact; assault: the victim was
//   downed). Without the laws the same acts happen as break behaviour, with no case.
//   `becomes` (disorder): with the worse detail the case opens as that crime instead of one step more severe.
// SENTENCE: the pure table of sentence(severity, record) (justice.js). score = sev + min(record, recordMax), where
//   record is the offender's sentenced cases in the last year. A score maps to a labour fine (the offender's work
//   is Haul and Clean only) or confinement in a Lockup; a confinement with no free cell in any Lockup is served as
//   a labour fine of commuteDays[days] days instead.
// RULES: timings (game hours and days) and the reaction sizes.
// WARDEN: the Warden of Law (3.4): opens at 12 colonists, only with the laws on; appointed by the player; wants a
//   Lockup room. (Not a row of js/data/offices.js: justice.js keeps the holder in its own record.)
// CELL_BED: the structure that makes a Lockup (the role is in js/data/rooms.js). G request: add this row to
//   js/data/structures/housing.js; rooms.js turns the Lockup role on once a `cellbed` structure exists.
// DATA.thought: the justice thoughts.

export const CRIMES = Object.freeze({
  vandalism: { name: 'Vandalism', sev: 1, worse: 'destroyed', verb: 'smashed {what}' },
  theft: { name: 'Theft', sev: 2, worse: 'artifact', verb: 'took {what}' },
  assault: { name: 'Assault', sev: 3, worse: 'downed', verb: 'hurt {victim}' },
  mandate: { name: 'A broken mandate', sev: 2, worse: null, verb: 'let the mandate for {what} fail' },
  // T.1 (docs/TAVERN.md 2.9): a tavern brawl. becomes: a downed fighter makes the case this crime instead (Assault).
  disorder: { name: 'Disorder', sev: 1, worse: 'downed', becomes: 'assault', verb: 'brawled in {what}' },
});
export const CRIME_IDS = Object.freeze(Object.keys(CRIMES));

export const SENTENCE = Object.freeze({
  recordMax: 3,
  // score -> [kind, days]; scores past the end use the last row
  byScore: [null, ['fine', 2], ['fine', 4], ['confine', 2], ['confine', 3], ['confine', 4], ['confine', 5]],
  commuteDays: [0, 3, 4, 5, 6, 6],   // confinement days -> labour fine days, when no cell is free
});

export const RULES = Object.freeze({
  hearingHours: 6,        // a case is heard this long after it opens (and once the offender is out of their break)
  lawlessDays: 3,         // a case waiting longer than this: "Lawless hold" for Order-valuing colonists
  orderMin: 1,            // Order value at or above this: the colonist reacts to justice and its lack
  victimOpinion: 10,      // the victim's opinion of the offender after the sentence
  witnessR: 8,            // tiles: a colonist this close on the same level, with a clear line, saw it
  exileCases: 3,          // cases in a year that bring the exile letter
  exileMinLeft: 4,        // never offer exile when fewer free colonists would remain
  exileHours: 48,         // the letter waits this long, then "Let them stay"
  cellRestPerHour: 13,    // Rest a confined colonist regains each sleep hour on the cell bed (the bed rate)
  caseCap: 40,            // cases kept on the record (closed ones drop oldest first)
  histCap: 60,            // sentenced-case dates kept for the records
});

export const WARDEN = Object.freeze({
  id: 'warden', name: 'Warden of Law', opens: { pop: 12 },
  verb: 'Hears each case and sentences it: confinement in a Lockup or a labour fine. No beatings and no executions.',
  open: 'Opens at 12 colonists, while the laws are on.',
  need: 'A Lockup: a room with a cell bed and a door',
});

export const CELL_BED = Object.freeze({
  id: 'cellbed', name: 'Cell bed', cat: 'housing', kind: 'construct', size: [1, 2], cost: { block: 12 }, work: 90, hp: 400, band: 'hamlet',
  art: 'bed', stage: '2', text: 'A stone bunk with a door between it and the hold. A room with one is a Lockup, where the Warden of Law confines offenders.',
});

/** Words for letters, the Annals and the screen. */
export const TEXT = Object.freeze({
  caseOpened: '{name}: {crime}',
  pettyWhat: 'a few coins',
  sentenceConfine: '{name} is confined to the lockup for {days} days ({crime}).',
  sentenceFine: '{name} is set to hauling and cleaning for {days} days ({crime}).',
  sentenceCommuted: 'No cell is free: {name} is set to hauling and cleaning for {days} days instead ({crime}).',
  sentenceTitle: 'A sentence',
  annalsCrime: '{name} {verb}',
  annalsSentence: '{name} sentenced: {what}',
  exileTitle: 'A repeat offender',
  exileText: '{name} has answered for {n} cases this year. The Warden asks whether {name} should be sent from the hold for good.',
  exileChoices: ['Exile them', 'Let them stay'],
  exiled: '{name} is sent from the hold.',
  stays: '{name} stays, under the Warden\'s eye.',
  lawsOn: 'The laws are kept: each crime is heard and sentenced.',
  lawsOff: 'No laws: tantrums and thefts go unanswered.',
  bySeason: 'The laws can be changed once a season.',
  noWarden: 'No Warden of Law: cases wait.',
  common: 'Until the hold has a Warden of Law, cases are settled by common judgement.',
});

export const DATA = {
  thought: [
    { id: 'justice_done', label: 'Justice is done', value: 2, durationH: 72, tags: ['justice', 'v_order'], text: 'A case was heard and sentenced.' },
    { id: 'lawless_hold', label: 'Lawless hold', value: -3, durationH: 30, tags: ['justice', 'v_order'], text: 'A crime has waited days for a hearing.' },
    { id: 'confined', label: 'Locked in the lockup', value: -2, durationH: 24, tags: ['justice'] },
    { id: 'laws_kind', label: 'The laws are kind', value: 1, durationH: 0, stack: { max: 10, decay: 100 }, tags: ['justice'], text: 'The laws in force make life easier.' },
    { id: 'laws_hard', label: 'The laws are hard', value: -1, durationH: 0, stack: { max: 10, decay: 100 }, tags: ['justice'], text: 'The laws in force make life harder.' },
    { id: 'fined', label: 'Sentenced to labour', value: -1, durationH: 24, tags: ['justice'] },
  ],
};

// ---- The law book (EMBERCROWN-CITY.md 5.7, H17; step C3.1). Data G; logic M js/game/city/laws.js ----------------
// Six categories (LAW_CATS); each law row is one choice with `options` (exactly one in force). An option's
// `backers` and `opposers` name circle rows or circle families (js/data/city/circles.js); a Kin circle also backs
// the options its people lean to (ancestries.js `lawLean`). `effects` are integer sizes keyed by LAW_EFFECTS
// (js/data/schema.js); the logic reads them, the data only sizes them. A change takes force at the next dawn and
// then waits `cooldownDays`. `vote`: the share of Moot seats a change needs. The rows are registered as kinds
// `lawCat` and `law` through js/data/city/circles.js; this file itself registers its thoughts only (DATA, below the tables above).
// Rule options carry `gov`: who heads the hold, what the Moot may do, how its seats are split.
// Old saves: today's single Settings > Laws switch maps to the Order category (LAW_LEGACY).
export const LAW_DATA = Object.freeze({
  lawCat: [
    { id: 'rule', name: 'Rule', order: 1, vote: 'twothirds', text: 'Who leads the hold, and who has a say.' },
    { id: 'order', name: 'Order', order: 2, vote: 'majority', text: 'How crimes are answered and the peace kept.' },
    { id: 'labour', name: 'Labour', order: 3, vote: 'majority', text: 'Hours, rest and who may take on apprentices.' },
    { id: 'faith', name: 'Faith', order: 4, vote: 'majority', text: 'Which creeds may keep shrines and rites.' },
    { id: 'kin', name: 'Kin', order: 5, vote: 'majority', text: 'Which peoples are welcome at the gate.' },
    { id: 'coin', name: 'Coin', order: 6, vote: 'majority', text: 'Trade at the gate and the tithe the hold takes.' },
  ],
  law: [
    { id: 'rule', cat: 'rule', name: 'Government', default: 'band', cooldownDays: 112, options: [
      { id: 'liege', name: 'Liege-held', text: 'The liege names the hold\'s head; the Moot only advises. Pacts come easier under a great name.', gov: { head: 'liege', moot: 'advise', seats: 'power' },
        backers: ['house'], opposers: ['commons'], effects: { pactEase: 10 } },
      { id: 'band', name: 'Band', text: 'The founder leads, held up by the good opinion of the rest.', gov: { head: 'founder', moot: 'advise', seats: 'power' },
        backers: ['commons'], opposers: ['house'], effects: {} },
      { id: 'moot', name: 'Moot', text: 'The Moot votes the laws and elects a Speaker each year. Pacts come a little easier.', gov: { head: 'speaker', moot: 'vote', seats: 'power' },
        backers: ['commons', 'kin'], opposers: ['house'], effects: { pactEase: 5 } },
      { id: 'guilds', name: 'Guild Council', text: 'The guilds sit in the Moot by their wealth and choose the head from among them. They gain weight, and prices are better.', gov: { head: 'guilds', moot: 'vote', seats: 'guild' },
        backers: ['guild'], opposers: ['commons', 'temple'], effects: { guildPower: 20, tradePct: 5 } },
      { id: 'temple', name: 'Temple Rule', text: 'The high priest of one creed leads; that creed\'s temple holds the most seats. The Kin circles sulk.', gov: { head: 'priest', moot: 'vote', seats: 'temple' },
        backers: ['temple'], opposers: ['guild', 'kin'], effects: { templeStanding: 10, kinStanding: -10 } },
      { id: 'marshal', name: 'Marshal\'s Rule', text: 'Martial law: the Marshal leads and the Moot is silent. Fewer crimes, and lower spirits.', gov: { head: 'marshal', moot: 'none', seats: 'power' },
        backers: ['watch'], opposers: ['commons', 'guild'], effects: { crimePct: -30, moodAdd: -2, watchStanding: 10 } },
    ] },
    { id: 'justice', cat: 'order', name: 'Justice', default: 'standard', cooldownDays: 28, options: [
      { id: 'none', name: 'No laws', text: 'Crimes go unanswered: no Warden, no cases.', backers: [], opposers: ['watch', 'commons'], effects: { crimePct: 25 } },
      { id: 'lenient', name: 'Lenient justice', text: 'Sentences one step lighter, and a few more crimes; the Watch grumbles.', backers: ['commons'], opposers: ['watch'], effects: { sentence: -1, crimePct: 10, commonsStanding: 5 } },
      { id: 'standard', name: 'Standard justice', text: 'The Warden sentences by the table.', backers: ['house'], opposers: [], effects: {} },
      { id: 'harsh', name: 'Harsh justice', text: 'Sentences one step heavier; fewer crimes, and the Commons fear the Watch.', backers: ['watch'], opposers: ['commons'], effects: { sentence: 1, crimePct: -20, commonsStanding: -5, watchStanding: 5 } },
    ] },
    { id: 'curfew', cat: 'order', name: 'Curfew', default: 'off', cooldownDays: 28, options: [
      { id: 'off', name: 'No curfew', text: 'No rule for the dark hours.', backers: ['commons'], opposers: [], effects: {} },
      { id: 'on', name: 'Curfew', text: 'A rule of quiet after dark: fewer crimes, and lower spirits.', backers: ['watch'], opposers: ['commons'], effects: { crimePct: -15, moodAdd: -1 } },
    ] },
    { id: 'militia', cat: 'order', name: 'Militia duty', default: 'off', cooldownDays: 28, options: [
      { id: 'off', name: 'No militia duty', text: 'Only the squads drill.', backers: ['guild'], opposers: [], effects: {} },
      { id: 'on', name: 'Militia duty', text: 'Time goes to standing guard: all work is a little slower, and the Watch rises.', backers: ['watch'], opposers: ['guild', 'commons'], effects: { workPct: -3, watchStanding: 10 } },
    ] },
    { id: 'hours', cat: 'labour', name: 'Working hours', default: 'free', cooldownDays: 28, options: [
      { id: 'free', name: 'Free hours', text: 'Each keeps their own schedule.', backers: ['commons'], opposers: [], effects: {} },
      { id: 'long', name: 'Long shifts', text: 'People rise two hours earlier and work faster; tired, sour people.', backers: ['guild'], opposers: ['commons'], effects: { workPct: 10, moodAdd: -3, restHours: -2 } },
      { id: 'rest', name: 'Rest days', text: 'An easier week: all work is slower, and people are happier.', backers: ['commons', 'temple'], opposers: ['guild'], effects: { workPct: -8, moodAdd: 3 } },
    ] },
    { id: 'apprentices', cat: 'labour', name: 'Child apprentices', default: 'off', cooldownDays: 28, options: [
      { id: 'off', name: 'Children play', text: 'Children play; a trade can wait until they are twelve.', backers: ['commons'], opposers: [], effects: {} },
      { id: 'on', name: 'Child apprentices', text: 'Children from ten stand beside a master of a trade, and every apprentice learns twice as fast. Some think it hard.', backers: ['guild'], opposers: ['commons', 'house'], effects: { learnPct: 100, moodAdd: -1 } },
    ] },
    { id: 'monopoly', cat: 'labour', name: 'Guild marks', default: 'off', cooldownDays: 56, options: [
      { id: 'off', name: 'No guild marks', text: 'Every maker\'s work counts alike.', backers: ['commons'], opposers: [], effects: {} },
      { id: 'on', name: 'Guild marks', text: 'What a guild\'s member makes comes out a step better, and the guilds gain weight in the hold.', backers: ['guild'], opposers: ['commons'], effects: { guildPower: 15, qualityAdd: 1 } },
    ] },
    { id: 'faith', cat: 'faith', name: 'Faith', default: 'free', cooldownDays: 56, options: [
      { id: 'free', name: 'Free faith', text: 'The hold favours no creed over another.', backers: ['kin'], opposers: [], effects: {} },
      { id: 'hearth', name: 'Hearth faith', text: 'The hold honours its temples above all: they rise, and the Kin circles sulk.', backers: ['temple'], opposers: ['kin'], effects: { templeStanding: 15, kinStanding: -10 } },
      { id: 'none', name: 'No creed', text: 'The hold honours no creed, and the temples fall far in standing. Shrines may still be raised.', backers: ['guild'], opposers: ['temple'], effects: { templeStanding: -30 } },
    ] },
    { id: 'gates', cat: 'kin', name: 'The gate', default: 'open', cooldownDays: 56, options: [
      { id: 'open', name: 'Open gates', text: 'Any people may settle here, and large groups of settlers come a little larger.', backers: ['kin', 'commons'], opposers: [], effects: { migrantsPct: 10, goodwill: 5 } },
      { id: 'kin_first', name: 'Kin first', text: 'About half of the settlers are of the founding people. Fewer come, and the Kin circles sulk.', backers: ['house'], opposers: ['kin'], effects: { migrantsPct: -10, kinStanding: -10 } },
      { id: 'closed', name: 'Closed gates', text: 'Fewer settlers come, the other peoples of the hold resent it, and their realms hear of it.', backers: ['watch'], opposers: ['kin'], effects: { migrantsPct: -20, kinStanding: -25, goodwill: -15 } },
    ] },
    { id: 'trade', cat: 'coin', name: 'Trade at the gate', default: 'free', cooldownDays: 28, options: [
      { id: 'free', name: 'Free trade', text: 'Caravans pay nothing to enter, and give the hold better prices.', backers: ['commons'], opposers: [], effects: { tradePct: 5, goodwill: 5 } },
      { id: 'tariffs', name: 'Tariffs', text: 'A toll fills the coffers each season; prices are worse, and other peoples think less of the hold.', backers: ['house'], opposers: ['guild'], effects: { coinsSeason: 60, tradePct: -10, goodwill: -5 } },
      { id: 'bans', name: 'Guild prices', text: 'The guilds speak for the hold at the gate: they gain weight, and prices are a little worse.', backers: ['guild'], opposers: ['commons'], effects: { guildPower: 10, tradePct: -5 } },
    ] },
    { id: 'tithe', cat: 'coin', name: 'The tithe', default: 'none', cooldownDays: 56, options: [
      { id: 'none', name: 'No tithe', text: 'The hold takes nothing from its people.', backers: ['commons'], opposers: ['house'], effects: { commonsStanding: 5 } },
      { id: 'tenth', name: 'A tenth', text: 'The people pay coins into the hold\'s coffers each season; the Commons grumble.', backers: ['house'], opposers: ['commons'], effects: { coinsSeason: 80, commonsStanding: -5 } },
      { id: 'fifth', name: 'A fifth', text: 'Twice the coins of a tenth each season; the Commons count every one.', backers: ['house', 'watch'], opposers: ['commons', 'guild'], effects: { coinsSeason: 160, commonsStanding: -15 } },
    ] },
  ],
});
/** Old saves: the Settings > Laws switch (s.colony.justice on/off) is this option of `justice`. */
export const LAW_LEGACY = Object.freeze({ justice: Object.freeze({ on: 'standard', off: 'none' }) });
/** The default Rule by the founding people's civ kind (5.8); a kind not listed founds a Band. */
export const RULE_BY_CIVKIND = Object.freeze({ realm: 'liege', league: 'guilds', synod: 'temple', choir: 'temple', clans: 'marshal' });
