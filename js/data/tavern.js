// The tavern (docs/TAVERN.md 2, 4.1; step T.1). Data owner G. Read by K js/game/colony/tavern.js (locations, tiers,
// renown, rented rooms, brawls), K colony/works.js (named works), F people/drink.js and people/perform.js, E
// work/givers/tavern.js, K colony/visitors.js and H threat/arrivals.js (guests), I js/ui/tavernui.js.
//
// Registry rows (DATA): the tavern thoughts (2.11) and the letter, Chronicle and Annals lines. Every row carries
// gate: 'TAVERN' (js/data/schema.js GATES): the registry indexes it (get / has work for code and tests) but all(kind)
// lists it only once js/game/core/flags.js TAVERN is on (T.6; debug URL ?tavern=1), so no seeded pick over all(kind)
// changes and the legacy hashes hold.
// Plain frozen tables (not registry kinds): TAV, TIERS, NAMES, FORMS, WORK_NAMES, INE, REQUESTS, RUMOURS.
// Owner decision: no omens and no Hollow night hordes. Tales report only facts from the realm tables; nothing foretells.
// Every name, word and line here is original to Embercrown. Numbers are integers; percents are whole percents.

const G = 'TAVERN';

/** Constants (2.1-2.6, 2.9, 2.10). Hours are game hours of the day; D days, H hours. */
export const TAV = Object.freeze({
  v: 1,                                    // s.colony.tav.v
  kinds: Object.freeze(['tav']),           // location kinds built now (temple and library later: 8.3)
  roles: Object.freeze(['tavern', 'dining', 'hall']), minRoomTier: 'plain',   // rooms a location may be defined from
  maxLocs: 3, nameMax: 24,
  rules: Object.freeze({ open: Object.freeze(['all', 'ours', 'guests']), perform: true, drunk: false, rent: true, hours: Object.freeze(['evening', 'allday']) }),
  hours: Object.freeze({ evening: Object.freeze([16, 23]), allday: Object.freeze([0, 23]) }),
  // posts (2.2): one keeper; performers 1 + tier (0-based tier index: Taproom 1 ... Hall of Song 4, capped at perfMax)
  posts: Object.freeze({ keeper: 1, perfBase: 1, perfMax: 5 }),
  keeper: Object.freeze({ base: 6, socialDiv: 2, tapStandPct: 150, noKegPct: 50 }),   // pours an hour = base + Social / socialDiv
  noKeeper: Object.freeze({ joyPct: 70, stayD: -1 }),
  cupsPerSeats: 2,                         // "Short of cups" below 1 vessel per 2 seats (TAV.cupsPer of 4.1)
  vessels: Object.freeze(['woodmug', 'firedmug', 'goblet']),
  fineVesselQ: 3,                          // quality index (Fine) at which a goblet gives "Drank from a fine goblet"
  keg: Object.freeze({ units: 25, refillBelowPct: 25 }),
  coinPerDrink: 1,
  rent: Object.freeze({ base: 2, benchGuests: 2, benchStayD: -2, fineStayD: 1, grandStayD: 2, fineGuestRenown: 5 }),
  renown: Object.freeze({ max: 1000, drinksPer: 10, perfQDiv: 20, fameDiv: 10, kindPerSeason: 2, brawl: -10, dryDay: -5, closedDay: -2, driftPct: 5 }),
  perform: Object.freeze({ hours: 1, minListeners: 2, skillMul: 6, instMax: 20, workQDiv: 4, roomTierMul: 2, drunk: -15, noInst: -30, jitter: 8, stayAtQ: 70 }),
  compose: Object.freeze({ minArt: 6, workH: 16, subjectYears: 2 }),
  works: Object.freeze({ cap: 64, fameMax: 100, perfMinListeners: 4, perfQDiv: 25, festival: 5, guestHeard: 3, heardAtMax: 4, idleSeason: -1, knownAt: 50 }),
  brawl: Object.freeze({ opinionMax: -20, basePermille: 40, bothDrunk: 20, watchedPct: 50, perDay: 1, blows: Object.freeze([3, 6]), witness: -2, guestRel: -2 }),
  night: Object.freeze({ perSeason: 1, w: Object.freeze({ food: 10, drink: 40, music: 30, room: 20 }), renownDiv: 5 }),
  venue: Object.freeze({ minTier: 1, perPerformer: 15, stage: 10, fameDiv: 4, openFame: 5 }),
  request: Object.freeze({ dayFrom: 2, dayTo: 4, waitH: 24 }),
  marksCap: 64, migrateRenown: 60,
});

/**
 * Tiers (2.6), lowest first. renown: the floor; reach: draw reach in travel days; guests: guests at once; ratePct: the
 * draw rate. Needs: keeper, rooms (rented rooms), kegs, room (room tier id), stage (a Skald's stage in the room),
 * perf (performers), known (works known in the vale), library (a library hall in the hold for the scholars).
 * opens: the visitor kinds this tier adds (js/data/visitors.js VISITOR_KINDS and CIV_VISITOR_KINDS ids; '*': every
 * kind of every civ in reach).
 */
export const TIERS = Object.freeze([
  Object.freeze({ id: 'taproom', name: 'Taproom', renown: 0, reach: 8, guests: 3, ratePct: 100, needs: Object.freeze({}),
    opens: Object.freeze(['traveller', 'mercenary', 'delver', 'smith', 'herd_guard', 'pearl_diver', 'tax_clerk']) }),
  Object.freeze({ id: 'wayhouse', name: 'Wayhouse', renown: 150, reach: 12, guests: 5, ratePct: 100, needs: Object.freeze({ keeper: 1, rooms: 1, kegs: 2 }),
    opens: Object.freeze(['bard']) }),
  Object.freeze({ id: 'guesthall', name: 'Guesthall', renown: 400, reach: 16, guests: 8, ratePct: 100,
    needs: Object.freeze({ keeper: 1, rooms: 3, kegs: 2, room: 'fine', stage: 1, perf: 2 }),
    opens: Object.freeze(['scholar', 'cartographer', 'monster_hunter', 'world_bard']), library: Object.freeze(['scholar', 'cartographer']) }),
  Object.freeze({ id: 'hall_of_song', name: 'Hall of Song', renown: 800, reach: 20, guests: 12, ratePct: 200,
    needs: Object.freeze({ keeper: 1, rooms: 5, kegs: 2, room: 'grand', stage: 1, perf: 3, known: 2 }),
    opens: Object.freeze(['*']) }),
]);
export const TIER_IDS = Object.freeze(TIERS.map((t) => t.id));

/** Tavern names (2.1): grammar only. adj and noun are single words; pat uses {adj}, {noun} and {noun2} (a second,
 *  different noun) with the fixed words of NAME_WORDS. Every expansion fits TAV.nameMax. */
export const NAMES = Object.freeze({
  adj: Object.freeze(['Banked', 'Lame', 'Sleeping', 'Crooked', 'Copper', 'Smoky', 'Merry', 'Patient', 'Lucky', 'Tired', 'Wandering', 'Grey',
    'Honest', 'Laughing', 'Rusted', 'Silver', 'Drowsy', 'Thirsty', 'Bright', 'Restless', 'Gilded', 'Mossy', 'Kindly', 'Brass']),
  noun: Object.freeze(['Coal', 'Ox', 'Lantern', 'Kettle', 'Anvil', 'Hearth', 'Crow', 'Badger', 'Barrel', 'Bell', 'Plough', 'Heron',
    'Ember', 'Wheel', 'Hound', 'Stag', 'Ladle', 'Tankard', 'Goat', 'Moth', 'Cinder', 'Lark', 'Hammer', 'Spindle']),
  pat: Object.freeze(['The {adj} {noun}', 'The {noun} and {noun2}', '{noun}\'s Rest']),
});
/** The only fixed words a NAMES or WORK_NAMES pattern may hold besides its slots (the lint in schema.js). */
export const NAME_WORDS = Object.freeze(['The', 'the', 'and', 'Rest', 'of', 'for', 'on', 'to', 'A', 'An', 'Lament', 'Song', 'Ballad', 'Measure',
  'Lines', 'Verses', 'Stanzas', 'Ode', 'Step', 'Reel', 'Round', 'Turn', 'Telling', 'Tale', 'Story', 'How', 'Held']);

/** Expand a tavern name from a 32-bit hash (callers draw it: hash32(seed, 'tav', 'name', locId)). Pure. */
export function tavernName(h) {
  const u = h >>> 0, A = NAMES.adj, N = NAMES.noun;
  const pat = NAMES.pat[u % NAMES.pat.length];
  const a = A[(u >>> 2) % A.length], n = N[(u >>> 8) % N.length];
  let n2 = N[(u >>> 16) % N.length];
  if (n2 === n) n2 = N[(N.indexOf(n) + 1) % N.length];
  return pat.replace('{adj}', a).replace('{noun2}', n2).replace('{noun}', n);
}

/**
 * Forms of a performance or a composed work (2.4). skill: the skill that scores it; attr: an attribute that also
 * scores it (dance: grace); inst: needs an instrument on a music stand of the kind it was composed for (or a
 * fiddle or lap harp: anyInst); musician: needs a second performer playing; floor: needs a dance floor in the room.
 */
export const FORMS = Object.freeze([
  Object.freeze({ id: 'song', name: 'Song', skill: 'art', attr: null, inst: true, musician: false, floor: false, thought: 'tav_fine_song' }),
  Object.freeze({ id: 'poem', name: 'Poem', skill: 'art', attr: null, inst: false, musician: false, floor: false, thought: 'tav_stirring_poem' }),
  Object.freeze({ id: 'dance', name: 'Dance', skill: 'art', attr: 'grace', inst: false, musician: true, floor: true, thought: 'tav_danced' }),
  Object.freeze({ id: 'tale', name: 'Tale', skill: 'art', attr: null, inst: false, musician: false, floor: false, thought: 'tav_stirring_poem' }),
]);
export const FORM_IDS = Object.freeze(FORMS.map((f) => f.id));
/** Instruments that play any song; the others play only songs composed for them (items.js INSTRUMENT_KINDS). */
export const ANY_INSTRUMENT = Object.freeze(['fiddle', 'lapharp']);

/**
 * Work names (2.4): 4 patterns per form. Slots: {who} (a person of the subject), {event} (the subject's short name),
 * {place} (the hold or a site), {word} (WORK_NAMES.word). A pattern whose slot the subject lacks falls back to the
 * next pattern; the {word} pattern always fits.
 */
export const WORK_NAMES = Object.freeze({
  song: Object.freeze(['The Lament for {who}', 'A Song of {place}', 'The Ballad of {event}', '{word} Measure']),
  poem: Object.freeze(['Lines on {event}', 'Verses for {who}', 'An Ode to {place}', 'The {word} Stanzas']),
  dance: Object.freeze(['The {place} Step', '{who}\'s Turn', 'The Round of {event}', 'The {word} Reel']),
  tale: Object.freeze(['How {who} Held', 'The Telling of {event}', 'A Tale of {place}', 'The {word} Story']),
  word: Object.freeze(['Ashfall', 'Ember', 'Lantern', 'Deepcold', 'Thaw', 'Highsun', 'Hearthstone', 'Long Road', 'Low Fire', 'Grey Morning',
    'Iron', 'Quiet Water']),
});
/** Subjects a composed work may take from the hold's Annals of the last 2 years (2.4), by legend event. */
export const WORK_SUBJECTS = Object.freeze(['siege', 'beast', 'founding', 'death', 'artifact', 'festival']);

/** Inebriation (2.9): col.ine 0-255. A drink adds food.joy x perJoy; it falls decayPerH an hour. */
export const INE = Object.freeze({
  max: 255, perJoy: 4, decayPerH: 6,
  bands: Object.freeze([
    Object.freeze({ id: 'merry', name: 'Merry', at: 25, joyPct: 120, chatPct: 150 }),
    Object.freeze({ id: 'drunk', name: 'Drunk', at: 55, workPct: 75, walkPct: 90, perform: -15, brawl: true }),
    Object.freeze({ id: 'sodden', name: 'Sodden', at: 80, sleepH: 4, after: 'tav_hungover' }),
  ]),
  abstain: Object.freeze(['tea', 'water']),   // what a people with drinkLean 'abstain' takes at the tavern (joy, no ine)
});

/**
 * Guest requests (2.7): one a stay, by hash on day TAV.request.dayFrom..dayTo, as a choice letter whose default after
 * TAV.request.waitH hours is 'notnow'. kinds: the visitor kinds that ask it; tier: the tier index it opens at;
 * needs: 'library' (a library hall); buttons: the letter's choices (REQUEST_BUTTONS); effect: what K's visitors.js
 * does on Yes; text: the letter row (DATA.text).
 */
export const REQUESTS = Object.freeze([
  Object.freeze({ id: 'work', name: 'Ask for work', kinds: Object.freeze(['traveller', 'delver', 'smith', 'herd_guard', 'pearl_diver']), tier: 0, needs: null,
    buttons: Object.freeze(['yes', 'notnow']), effect: 'join', text: 'tav_req_work' }),
  Object.freeze({ id: 'perform', name: 'Ask to perform', kinds: Object.freeze(['bard', 'world_bard']), tier: 1, needs: null,
    buttons: Object.freeze(['yes', 'resident', 'notnow']), effect: 'perform', text: 'tav_req_perform' }),
  Object.freeze({ id: 'study', name: 'Ask to study', kinds: Object.freeze(['scholar', 'cartographer']), tier: 2, needs: 'library',
    buttons: Object.freeze(['resident', 'notnow']), effect: 'resident', text: 'tav_req_study' }),
  Object.freeze({ id: 'serve', name: 'Ask to serve', kinds: Object.freeze(['mercenary']), tier: 0, needs: null, coins: 40,
    buttons: Object.freeze(['hire', 'join', 'notnow']), effect: 'serve', text: 'tav_req_serve' }),
  Object.freeze({ id: 'hunt', name: 'Ask leave to hunt', kinds: Object.freeze(['monster_hunter']), tier: 2, needs: null, returnMul: 2,
    buttons: Object.freeze(['yes', 'notnow']), effect: 'hunt', text: 'tav_req_hunt' }),
]);
export const REQUEST_BUTTONS = Object.freeze({ yes: 'Yes', resident: 'As a resident', hire: 'Hire for a season', join: 'Join the hold', notnow: 'Not now' });
export const RESIDENT = Object.freeze({ renewD: 112, kinds: Object.freeze({ perform: 'performer', study: 'scholar', serve: 'soldier' }) });

/**
 * Rumours (2.8): what a world-figure guest tells on their first evening, only from R.tables. key: the typed mark
 * prefix in visitRec.marks ('ws40'); null: no mark (news goes out as a letter line). reachD: travel days.
 */
export const RUMOURS = Object.freeze([
  Object.freeze({ id: 'place', key: 'ws', table: 'sites', reachD: 20, text: 'tav_rumour_place' }),
  Object.freeze({ id: 'beast', key: 'wb', table: 'beasts', reachD: 20, text: 'tav_rumour_beast' }),
  Object.freeze({ id: 'thing', key: 'wa', table: 'artifacts', reachD: 0, text: 'tav_rumour_thing' }),
  Object.freeze({ id: 'news', key: null, table: 'ev', reachD: 0, text: 'tav_rumour_news' }),
]);

const st2 = Object.freeze({ max: 2, decay: 100 });
export const DATA = {
  // 2.11: every row stacks with a cap of 2. "Revelry in the tavern" (visitors.js) stays the base hall thought.
  thought: [
    { id: 'tav_fine_song', label: 'Heard a fine song', value: 4, durationH: 24, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_stirring_poem', label: 'A stirring poem', value: 3, durationH: 24, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_danced', label: 'Danced the night through', value: 4, durationH: 24, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_own_song', label: 'Heard our own song', value: 5, durationH: 48, stack: st2, tags: ['joy', 'tavern'], gate: G,
      text: 'A work made in the hold, sung in the hold.' },
    { id: 'tav_fine_goblet', label: 'Drank from a fine goblet', value: 2, durationH: 12, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_merry', label: 'A merry evening', value: 2, durationH: 12, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_wretched', label: 'A wretched performance', value: -1, durationH: 12, stack: st2, tags: ['tavern'], gate: G },
    { id: 'tav_dry', label: 'The tavern ran dry', value: -2, durationH: 24, stack: st2, tags: ['tavern'], gate: G },
    { id: 'tav_brawl_seen', label: 'Brawl in the tavern', value: -2, durationH: 24, stack: st2, tags: ['tavern'], gate: G, text: 'Saw a brawl break out.' },
    { id: 'tav_hungover', label: 'Hungover', value: -3, durationH: 12, stack: st2, tags: ['tavern'], gate: G },
    { id: 'tav_performed', label: 'Performed well', value: 4, durationH: 24, stack: st2, tags: ['joy', 'tavern'], gate: G },
    { id: 'tav_botched', label: 'Botched it', value: -3, durationH: 24, stack: st2, tags: ['tavern'], gate: G },
    { id: 'tav_work_heard', label: 'My work was performed', value: 6, durationH: 72, stack: st2, tags: ['joy', 'tavern'], gate: G },
  ],
  text: [
    // letters (I's letters.js shows them; buttons come from REQUEST_BUTTONS)
    { id: 'tav_req_work', gate: G, text: '{name}, a {kind} from {site} ({civ}), has spent {days} days at {tavern}. {history} Skilled in {skill}, they ask for work: to stay as one of us.',
      vars: ['name', 'kind', 'site', 'civ', 'days', 'tavern', 'history', 'skill'] },
    { id: 'tav_req_perform', gate: G, text: '{name}, a {kind} from {site} ({civ}), has spent {days} days at {tavern}. {history} They ask to take the stage, for this stay or for good.',
      vars: ['name', 'kind', 'site', 'civ', 'days', 'tavern', 'history'] },
    { id: 'tav_req_study', gate: G, text: '{name}, a {kind} from {site} ({civ}), has spent {days} days at {tavern}. {history} They ask to stay and study among our books.',
      vars: ['name', 'kind', 'site', 'civ', 'days', 'tavern', 'history'] },
    { id: 'tav_req_serve', gate: G, text: '{name}, a {kind} from {site} ({civ}), has spent {days} days at {tavern}. {history} They offer their sword: hired for a season at {coins} coins, or sworn to the hold.',
      vars: ['name', 'kind', 'site', 'civ', 'days', 'tavern', 'history', 'coins'] },
    { id: 'tav_req_hunt', gate: G, text: '{name}, a {kind} from {site} ({civ}), has spent {days} days at {tavern}. {history} They ask leave to go after {beast}, {away} days away.',
      vars: ['name', 'kind', 'site', 'civ', 'days', 'tavern', 'history', 'beast', 'away'] },
    { id: 'tav_hunt_slain', gate: G, text: '{name} has come back from the lair of {beast}. The beast is dead.', vars: ['name', 'beast'] },
    { id: 'tav_hunt_failed', gate: G, text: '{name} went after {beast} and did not bring it down.', vars: ['name', 'beast'] },
    { id: 'tav_resident_renew', gate: G, text: '{name} has lived a year among us as a resident {post}. Should they stay another year?', vars: ['name', 'post'] },
    { id: 'tav_keeper_wanted', gate: G, text: '{tavern} has no keeper. {name} has the best way with people of anyone free. Make them the keeper?', vars: ['tavern', 'name'] },
    { id: 'tav_song_abroad', gate: G, text: 'A bard from {site} tells us they sing {work} there now.', vars: ['site', 'work'] },
    { id: 'tav_short_cups', gate: G, text: '{tavern} is short of cups: {n} for {seats} seats.', vars: ['tavern', 'n', 'seats'] },
    { id: 'tav_closed', gate: G, text: '{tavern} has lost its room and is closed until the room is whole again.', vars: ['tavern'] },
    { id: 'tav_reopened', gate: G, text: '{tavern} has its room again and is open.', vars: ['tavern'] },
    { id: 'tav_tier_up', gate: G, text: '{tavern} is now a {tier}. Word of it will travel with the next guest who leaves.', vars: ['tavern', 'tier'] },
    // rumours (2.8): what history says, never a prophecy
    { id: 'tav_rumour_place', gate: G, text: '{name} speaks of {place}, {away} days off: {fact}', vars: ['name', 'place', 'away', 'fact'] },
    { id: 'tav_rumour_beast', gate: G, text: '{name} speaks of {beast}, which lairs at {place}, {away} days off. It has killed {kills}.', vars: ['name', 'beast', 'place', 'away', 'kills'] },
    { id: 'tav_rumour_thing', gate: G, text: '{name} speaks of {thing}, last known at {place}.', vars: ['name', 'thing', 'place'] },
    { id: 'tav_rumour_news', gate: G, text: '{name} brings news: {news}', vars: ['name', 'news'] },
    // On the roads (H): why a guest travels
    { id: 'tav_why', gate: G, text: 'Why: your {tier}, as told in {site}.', vars: ['tier', 'site'] },
    // Chronicle lines
    { id: 'tav_chron_defined', gate: G, text: '{tavern} opened its doors.', vars: ['tavern'] },
    { id: 'tav_chron_keeper', gate: G, text: '{name} became keeper of {tavern}.', vars: ['name', 'tavern'] },
    { id: 'tav_chron_brawl', gate: G, text: '{a} and {b} came to blows in {tavern}.', vars: ['a', 'b', 'tavern'] },
    { id: 'tav_chron_rented', gate: G, text: '{name} the {kind} took a room at {tavern}.', vars: ['name', 'kind', 'tavern'] },
    { id: 'tav_chron_resident', gate: G, text: '{name} the {kind} stayed on as a resident {post}.', vars: ['name', 'kind', 'post'] },
    { id: 'tav_chron_night', gate: G, text: 'A Tavern Night at {tavern}.', vars: ['tavern'] },
    { id: 'tav_chron_dry', gate: G, text: '{tavern} ran dry.', vars: ['tavern'] },
    // Annals lines (legend kind wk)
    { id: 'tav_annals_work', gate: G, text: '{name} composed {work}, a {form} on {subject}.', vars: ['name', 'work', 'form', 'subject'] },
    { id: 'tav_annals_known', gate: G, text: '{work} by {name} is sung across the vale.', vars: ['work', 'name'] },
    { id: 'tav_annals_hunt', gate: G, text: '{name}, a guest of {tavern}, slew {beast}.', vars: ['name', 'tavern', 'beast'] },
    { id: 'tav_annals_hall', gate: G, text: '{tavern} became a Hall of Song.', vars: ['tavern'] },
    { id: 'tav_subject_hold', gate: G, text: 'the hold itself' },
  ],
};
