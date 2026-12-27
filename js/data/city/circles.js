// Circles: the hold's inner politics (EMBERCROWN-CITY.md 5.1-5.6, H15-H18; step C3.1). Data owner G; logic M
// (js/game/city/circles.js, petitions.js, laws.js, moot.js, unrest.js). Names and wording are original to Embercrown.
//
// circle        one row per circle the hold can grow. Guild and Temple rows are fixed (one per guild, one per creed);
//               House and Kin rows are templates (one live circle per office-holding family / per people), named
//               from {surname}, {people} and {hold}. forms: members needed (pct: and this share of the hold);
//               skills / work: a guild's tie (best skill >= FAMILIES.guild.bestSkill in one of them, or the work type
//               held most hours); creed: a temple's creed; tech: the guild opens only once it is known; hall: the room
//               role its hall is (power gains the hall's tier); domain: the renown domain that adds to its power.
// circleDemand  what a circle asks for (5.3). `circle` (one row) or `family` (every circle of it). kind: a
//               DEMAND_KINDS key; each kind has a judge (how the petition is judged met or broken). what: see
//               DEMAND_KINDS[kind].what. n: amount, days: time allowed, weight: standing moved on grant or refusal.
// rivalry       circles that resent each other (5.4): granting one side's demand costs the other `cost` standing;
//               their members lose `opinion` of each other. a / b: a circle row or a family. why: ethic (needs
//               `dist`: the ethic distance on one axis, of peoples for Kin and of creeds for Temples), interest
//               (needs `law`: the law the two pull apart on, or `item`), or office (zero-sum offices).
// The law rows (kinds lawCat, law) live in js/data/laws.js and are registered here (see the note there).
import { LAW_DATA } from '../laws.js';

/** The six circle families (5.1). tie: how a colonist joins; forms: members (or adults) for a circle to form. */
export const FAMILIES = Object.freeze({
  guild: Object.freeze({ name: 'Guild', tie: 'skill', bestSkill: 6, forms: 5 }),
  temple: Object.freeze({ name: 'Temple', tie: 'creed', forms: 4 }),
  house: Object.freeze({ name: 'House', tie: 'kin', minKin: 2 }),
  kin: Object.freeze({ name: 'Kin', tie: 'people', forms: 4, pct: 10 }),
  watch: Object.freeze({ name: 'Watch', tie: 'squad', forms: 6 }),
  commons: Object.freeze({ name: 'Commons', tie: 'none', adults: 30 }),
});
export const FAMILY_IDS = Object.freeze(Object.keys(FAMILIES));

/** The judges: how a petition of each kind is judged met (grant, promise kept) or broken. Logic M (petitions.js). */
export const JUDGES = Object.freeze({
  mandate: 'n of the item made by the deadline (offices.js makeMandateFor and mandateMade)',
  stock: 'at least n of the item in store on every dawn until the deadline',
  room: 'a room of the role at the tier or better stands by the deadline',
  law: 'the law option in force by the deadline, and kept until it',
  office: 'one of the circle\'s members holds the office (or a Moot seat) by the deadline',
  tradeout: 'none of the item leaves the hold until the deadline (offices.js mandateBars and noteTradeOut)',
  rite: 'the rite or festival held on its day, before the deadline',
});
/** Demand kinds (5.3): each names its judge and what `what` holds. */
export const DEMAND_KINDS = Object.freeze({
  make: Object.freeze({ judge: 'mandate', what: 'item', name: 'Make' }),
  keep: Object.freeze({ judge: 'stock', what: 'item', name: 'Keep in store' }),
  build: Object.freeze({ judge: 'room', what: 'room', name: 'Build' }),
  law: Object.freeze({ judge: 'law', what: 'law', name: 'Pass a law' }),
  office: Object.freeze({ judge: 'office', what: 'office', name: 'An office' }),
  ban: Object.freeze({ judge: 'tradeout', what: 'item', name: 'Ban an export' }),
  rite: Object.freeze({ judge: 'rite', what: 'rite', name: 'Keep a rite' }),
});
export const DEMAND_KIND_IDS = Object.freeze(Object.keys(DEMAND_KINDS));
/** Tokens a demand's `what` may hold besides a row id. build 'need': the people's extra need source (sky, damp,
 *  heat); law 'lean': an option the people leans to (ancestries.js lawLean); office 'own': any office for one of
 *  theirs, 'seat': Moot seats, 'priest' and 'speaker': the offices C3.5 adds; rite 'own': the circle's creed rite. */
export const WHAT_TOKENS = Object.freeze({ build: ['need'], law: ['lean'], office: ['own', 'seat', 'priest', 'speaker'], rite: ['own'] });

/** Numbers for the circle logic (5.1-5.6). Days are game days. */
export const RULES = Object.freeze({
  maxTies: 3,                    // ties a colonist keeps [circle, strength 1-3]
  dissolveDays: 40,              // a circle below its forming size this long dissolves (a year)
  weights: Object.freeze({ adult: 1, office: 3, artifact: 2, child: 0 }),   // power per tie strength
  standingMin: -100, standingMax: 100,
  driftPct: 10,                  // standing drifts this share toward 0 each season
  petitionBelow: 20,             // a circle with standing below this raises a demand
  petitionsPerSeason: 3,         // petitions heard a season; the rest wait
  waitCost: 1,                   // standing lost every waitEvery days a petition waits unheard
  waitEvery: 5,
  promiseBreakMult: 2,           // a broken promise costs this many times a refusal
  moodMax: 3,                    // stack cap of circle_content / circle_aggrieved
  mootAdults: 30, mootAdultsDistrict: 6,
  seats: Object.freeze([[30, 12], [90, 24], [180, 36]]),                  // [adults, seats]
  aggrievedNoPct: 50,            // an aggrieved circle votes against the hold's proposals half again as often
  majorityPct: 50, twoThirdsPct: 67,
  failedLawWaitDays: 10,
  lawStanding: 10,               // standing a circle gains or loses when a law it backs or opposes takes force         // a failed law cannot be proposed again for a season
  quellUnrest: -20, quellStanding: -30,
  speechDays: 1,
  secedeMaxPct: 25,
});
/** Unrest bands (5.6): at `min` and above the effect applies (the highest band reached). */
export const UNREST = Object.freeze([
  Object.freeze({ id: 'grumble', min: 10, thought: 'hold_grumbles' }),
  Object.freeze({ id: 'slowdown', min: 25, workPct: -15 }),
  Object.freeze({ id: 'walkout', min: 40, days: 1 }),
  Object.freeze({ id: 'riot', min: 55, thought: 'riot_in_hold' }),
  Object.freeze({ id: 'seizure', min: 70 }),
  Object.freeze({ id: 'secession', min: 85, maxPct: 25 }),
]);

const G = (id, name, skills, work, hall, domain, text, extra = {}) => ({ id, name, family: 'guild', forms: 5, skills, work, hall, domain, text, ...extra });
const TPL = (creed, id, name, text) => ({ id, name, family: 'temple', forms: 4, creed, hall: 'temple', text });

export const DATA = {
  circle: [
    // guilds
    G('forgebond', 'the Forgebond', ['smithing'], ['smith'], 'workshop', 'smithing', 'Smiths and armourers, who think the hold stands on its anvils.'),
    G('chiselry', 'the Chiselry', ['masonry', 'art'], ['art'], 'workshop', 'delving', 'Masons and carvers, proud of every lintel.'),
    G('delvers', 'the Delvers\' Lodge', ['mining'], ['mine'], 'workshop', 'delving', 'Miners, who know the rock better than the sky.'),
    G('hearthbound', 'the Hearthbound Fellowship', ['cooking', 'growing'], ['cook', 'grow'], 'kitchen', 'growing', 'Cooks, brewers and farmers: the hold eats because of them.'),
    G('shuttle', 'the Shuttle Guild', ['tailoring'], ['tailor'], 'workshop', 'trade', 'Weavers, tailors and tanners, who clothe everyone and are thanked by no one.'),
    G('lampwrights', 'the Lampwrights', ['lore'], ['lore'], 'workshop', 'lore', 'Scholars, glassblowers and gem cutters who keep the lamps of learning lit.'),
    G('wheelwrights', 'the Wheelwrights\' Round', ['construction', 'woodcraft'], ['build'], 'workshop', 'trade', 'Builders of gears, levers and wheels, who see the hold as a machine.', { tech: 'mechanisms' }),
    // temples: one per creed
    TPL('hearth', 'temple_hearth', 'the Flamekeepers', 'The faithful of the Kindled Hearth.'),
    TPL('delving', 'temple_delving', 'the Stroke-sworn', 'The faithful of the Delving Vow.'),
    TPL('green', 'temple_green', 'the Rootward', 'The faithful of the Green Covenant.'),
    TPL('tide', 'temple_tide', 'the Ledger Faithful', 'The faithful of the Tide Ledger.'),
    TPL('stones', 'temple_stones', 'the Stonewatch', 'The faithful of the Ancestor Stones.'),
    TPL('grey', 'temple_grey', 'the Quiet Walkers', 'The faithful of the Grey Path.'),
    TPL('road', 'temple_road', 'the Wayfellows', 'The faithful of the Open Road.'),
    // templates and the rest
    { id: 'house', name: 'House {surname}', family: 'house', forms: 3, hall: 'bedroom', text: 'The kin of an office holder, who want their name to rise with them.' },
    { id: 'kin', name: 'the {people} of {hold}', family: 'kin', forms: 4, pct: 10, hall: 'dining', text: 'A people who are not the founders, and who mean to be heard.' },
    { id: 'shieldhall', name: 'the Shieldhall', family: 'watch', forms: 6, hall: 'barracks', domain: 'arms', text: 'Soldiers and the Marshal, who stand between the hold and the dark.' },
    { id: 'commons', name: 'the Commons of {hold}', family: 'commons', forms: 30, hall: 'dining', text: 'Everyone with no stronger tie: the hold\'s ordinary folk.' },
  ],
  circleDemand: [
    // guilds (all)
    { id: 'guild_hall', family: 'guild', kind: 'build', what: 'workshop', tier: 'fine', n: 1, days: 28, weight: 15, text: 'A fine hall where the guild can meet.' },
    { id: 'guild_monopoly', family: 'guild', kind: 'law', what: 'monopoly:on', n: 1, days: 28, weight: 20, text: 'A guild\'s mark on a guild\'s work.' },
    { id: 'guild_apprentices', family: 'guild', kind: 'law', what: 'apprentices:on', n: 1, days: 28, weight: 10, text: 'Let the children learn the trade.' },
    // guilds (each)
    { id: 'forge_steel', circle: 'forgebond', kind: 'keep', what: 'ingot', mat: 'steel', n: 20, days: 28, weight: 10, text: 'Keep twenty steel bars in store.' },
    { id: 'forge_ban', circle: 'forgebond', kind: 'ban', what: 'sword', n: 1, days: 56, weight: 10, text: 'No sword of ours leaves the hold.' },
    { id: 'chisel_statue', circle: 'chiselry', kind: 'make', what: 'statue', n: 2, days: 28, weight: 10, text: 'Two statues for the halls.' },
    { id: 'delve_ore', circle: 'delvers', kind: 'keep', what: 'ore', n: 60, days: 28, weight: 8, text: 'Keep sixty ore in store.' },
    { id: 'delve_gem', circle: 'delvers', kind: 'ban', what: 'gem', n: 1, days: 56, weight: 10, text: 'Rough gems stay in the hold.' },
    { id: 'hearth_meals', circle: 'hearthbound', kind: 'keep', what: 'finemeal', n: 30, days: 28, weight: 10, text: 'Keep thirty fine meals in store.' },
    { id: 'hearth_ale', circle: 'hearthbound', kind: 'keep', what: 'ale', n: 40, days: 28, weight: 8, text: 'Keep forty mugs of ale in store.' },
    { id: 'shuttle_tapestry', circle: 'shuttle', kind: 'make', what: 'tapestry', n: 2, days: 28, weight: 10, text: 'Two tapestries for the walls.' },
    { id: 'shuttle_cloth', circle: 'shuttle', kind: 'ban', what: 'cloth', n: 1, days: 56, weight: 8, text: 'Our cloth stays in the hold.' },
    { id: 'lamp_books', circle: 'lampwrights', kind: 'make', what: 'book', n: 3, days: 28, weight: 10, text: 'Three books for the shelves.' },
    { id: 'lamp_library', circle: 'lampwrights', kind: 'build', what: 'workshop', tier: 'decent', n: 1, days: 28, weight: 10, text: 'A decent room to study in.' },
    { id: 'wheel_bands', circle: 'wheelwrights', kind: 'keep', what: 'ironbands', n: 10, days: 28, weight: 8, text: 'Keep ten iron bands in store.' },
    // temples
    { id: 'temple_room', family: 'temple', kind: 'build', what: 'temple', tier: 'decent', n: 1, days: 28, weight: 15, text: 'A decent temple for the faithful.' },
    { id: 'temple_grand', family: 'temple', kind: 'build', what: 'temple', tier: 'grand', n: 1, days: 56, weight: 25, text: 'A grand temple worthy of the creed.' },
    { id: 'temple_rite', family: 'temple', kind: 'rite', what: 'own', n: 1, days: 28, weight: 15, text: 'Keep the creed\'s rite on its day.' },
    { id: 'temple_tenet', family: 'temple', kind: 'law', what: 'faith:hearth', n: 1, days: 28, weight: 20, text: 'Make our creed the hold\'s faith.' },
    { id: 'temple_priest', family: 'temple', kind: 'office', what: 'priest', n: 1, days: 28, weight: 15, text: 'A priest of ours in the council.' },
    // houses
    { id: 'house_office', family: 'house', kind: 'office', what: 'own', n: 1, days: 56, weight: 20, text: 'An office for one of the family.' },
    { id: 'house_rooms', family: 'house', kind: 'build', what: 'bedroom', tier: 'fine', n: 1, days: 28, weight: 10, text: 'Fine rooms for the family.' },
    { id: 'house_tomb', family: 'house', kind: 'build', what: 'tomb', tier: 'decent', n: 1, days: 56, weight: 10, text: 'A decent tomb for the family\'s dead.' },
    // kin
    { id: 'kin_need', family: 'kin', kind: 'build', what: 'need', n: 1, days: 28, weight: 15, text: 'What our people need to live well here.' },
    { id: 'kin_ethic', family: 'kin', kind: 'law', what: 'lean', n: 1, days: 28, weight: 15, text: 'A law our people can live by.' },
    { id: 'kin_gates', family: 'kin', kind: 'law', what: 'gates:open', n: 1, days: 28, weight: 15, text: 'Keep the gates open to every people.' },
    { id: 'kin_seats', family: 'kin', kind: 'office', what: 'seat', n: 2, days: 56, weight: 15, text: 'Seats in the Moot for our people.' },
    // the Watch
    { id: 'watch_barracks', family: 'watch', kind: 'build', what: 'barracks', tier: 'fine', n: 1, days: 28, weight: 15, text: 'Fine barracks for the soldiers.' },
    { id: 'watch_kit', family: 'watch', kind: 'make', what: 'mailshirt', mat: 'steel', n: 4, days: 28, weight: 15, text: 'Four steel mail shirts.' },
    { id: 'watch_militia', family: 'watch', kind: 'law', what: 'militia:on', n: 1, days: 28, weight: 10, text: 'Every able adult should drill.' },
    // the Commons
    { id: 'commons_food', family: 'commons', kind: 'keep', what: 'meal', n: 60, days: 28, weight: 10, text: 'Keep sixty meals in store.' },
    { id: 'commons_rest', family: 'commons', kind: 'law', what: 'hours:rest', n: 1, days: 28, weight: 15, text: 'An easier week for those who work.' },
    { id: 'commons_tithe', family: 'commons', kind: 'law', what: 'tithe:none', n: 1, days: 28, weight: 15, text: 'No tithe on honest folk.' },
    { id: 'commons_free', family: 'commons', kind: 'law', what: 'hours:free', n: 1, days: 28, weight: 10, text: 'No forced long shifts.' },
    { id: 'commons_hall', family: 'commons', kind: 'build', what: 'dining', tier: 'decent', n: 1, days: 28, weight: 10, text: 'A decent hall to eat in together.' },
  ],
  rivalry: [
    { id: 'delvers_quiet', a: 'delvers', b: 'temple_grey', why: 'ethic', dist: 2, cost: 10, opinion: 8, text: 'The Lodge breaks the quiet the Walkers keep holy.' },
    { id: 'green_axes', a: 'wheelwrights', b: 'temple_green', why: 'ethic', dist: 2, cost: 8, opinion: 6, text: 'Every wheel was once a tree the Rootward mourned.' },
    { id: 'kin_ethic', a: 'kin', b: 'kin', why: 'ethic', dist: 3, cost: 8, opinion: 8, text: 'Two peoples who cannot agree what is right.' },
    { id: 'temple_ethic', a: 'temple', b: 'temple', why: 'ethic', dist: 3, cost: 8, opinion: 6, text: 'Two creeds that call each other\'s rites wrong.' },
    { id: 'tithe_quarrel', a: 'commons', b: 'house', why: 'interest', law: 'tithe', cost: 8, opinion: 4, text: 'The Commons pay the tithe the Houses live on.' },
    { id: 'rations', a: 'hearthbound', b: 'shieldhall', why: 'interest', item: 'ration', cost: 6, opinion: 4, text: 'The cooks feed the soldiers first and are never thanked.' },
    { id: 'monopoly_quarrel', a: 'guild', b: 'commons', why: 'interest', law: 'monopoly', cost: 6, opinion: 4, text: 'The guilds\' marks leave the work of the Commons in the shade.' },
    { id: 'house_offices', a: 'house', b: 'house', why: 'office', cost: 12, opinion: 10, text: 'Two families, one seat at the table.' },
  ],
  lawCat: LAW_DATA.lawCat,
  law: LAW_DATA.law,
};
