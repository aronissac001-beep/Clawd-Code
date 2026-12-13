// v0.9 VIS: visitors with stories (owner VIS; behind GUESTS2, js/game/core/flags.js; tests and ?guests2=1 force it with
// js/game/colony/guests.js setGuests2). Logic: js/game/colony/guests.js (the season's stay, what guests do, their story,
// the petition, trouble), hooks in js/game/colony/visitors.js and js/game/people/perform.js; art: js/engine/art/guests.js
// (each guest kind carries a prop); screen words: js/ui/strings-en.js (gst2.*), js/ui/guestsui.js.
//
// Guests still come only the way the arrivals design sends them: down the roads from the known, friendly sites of the
// realm while the hold keeps an open tavern (threat/arrivals.js planGuests); scholars only with a library, pilgrims only
// with a shrine or temple. With GUESTS2 on, each guest who arrives asks in a short letter to stay the season; while they
// stay they act by their kind (perform in the tavern, write a book for the library, ask after the beasts of the country
// and go after a known one, pray at the shrine, speak for their kin's trade); each carries a short life story drawn from
// the world's history; at the season's end they may ask to join the hold, or go home. Rarely a guest makes trouble.
// Original names and text only.

/** Balance. Days are game days; percents and permilles are integers. */
export const GUESTS2 = Object.freeze({
  askHours: 24,          // the stay letter waits this long, then takes its default
  askDefault: 0,         // 0: Let them stay, 1: Send them on
  stayDays: 10,          // an accepted guest stays this many days (one season)
  movingAt: 70,          // a guest performance this good also gives "A guest's art moved me"
  perfPerDay: 1,         // performances a guest gives a day, at most
  bookDay: 4,            // a scholar finishes their book on this day of the stay
  bookLore: 40,          // lore points the book gives the hold's research
  beastDay: 2,           // an adventurer asks after the beasts on this day
  prayDay: 2,            // a pilgrim goes to the shrine on this day
  kinDay: 3,             // merchants' kin speak for their kin's trade on this day
  kinGoodwill: 3,        // goodwill with their kin's faction
  petitionPct: 40,       // at the season's end a guest asks to join with this chance (with room under the cap)
  petitionHours: 24,
  troublePermille: 6,    // a staying guest makes trouble on a day with this chance
  theftCoins: Object.freeze([5, 20]),
  pastCap: 16,           // guests remembered in the Guests list after they go
  didCap: 8,             // deeds kept per guest
  snowPack: 120,         // v0.9.3: a guest whose stay ends while the snowpack (SEASONS2) is this deep stays on, a day at a time
  snowMaxDays: 10,       // v0.9.3: ... for at most this many days
});

/**
 * Guest kinds GUESTS2 adds to the road (same shape as js/data/visitors.js CIV_VISITOR_KINDS, so the tavern code can read
 * them): tier is the told tavern tier that opens them (js/data/tavern.js TIERS); needs: 'library' | 'shrine' | null.
 */
export const GUEST_KINDS = Object.freeze([
  Object.freeze({ id: 'poet', name: 'poet', hall: 'tavern', skill: 'art', domain: 'lore', pay: Object.freeze([4, 12]), weight: 2, tier: 0, needs: null }),
  Object.freeze({ id: 'dancer', name: 'dancer', hall: 'tavern', skill: 'art', domain: 'lore', pay: Object.freeze([4, 12]), weight: 2, tier: 1, needs: null }),
  Object.freeze({ id: 'adventurer', name: 'adventurer', hall: 'tavern', skill: 'melee', domain: 'arms', pay: Object.freeze([2, 8]), weight: 2, tier: 0, needs: null }),
  Object.freeze({ id: 'road_pilgrim', name: 'pilgrim', hall: 'tavern', skill: 'growing', domain: 'growing', pay: Object.freeze([2, 6]), weight: 2, tier: 0, needs: 'shrine' }),
  Object.freeze({ id: 'merchant_kin', name: 'merchant\'s kin', hall: 'tavern', skill: 'social', domain: 'trade', pay: Object.freeze([6, 14]), weight: 2, tier: 0, needs: null }),
]);

/** What each kind does while it stays (kinds not listed only drink, pay and talk). form: the performing form. */
export const GUEST_ACTS = Object.freeze({
  bard: 'perform', world_bard: 'perform', facet_singer: 'perform', poet: 'perform', dancer: 'perform',
  scholar: 'book', cartographer: 'book',
  monster_hunter: 'beasts', adventurer: 'beasts',
  road_pilgrim: 'pray', preacher: 'pray', kiln_pilgrim: 'pray',
  merchant_kin: 'kin',
});
export const GUEST_FORMS = Object.freeze({ bard: 'song', world_bard: 'song', facet_singer: 'song', poet: 'poem', dancer: 'dance' });
/** The prop each kind carries in its sprite (js/engine/art/guests.js). */
export const GUEST_PROPS = Object.freeze({
  bard: 'lute', world_bard: 'lute', facet_singer: 'lute', poet: 'scroll', dancer: 'ribbon', scholar: 'book', cartographer: 'book',
  monster_hunter: 'spear', adventurer: 'spear', road_pilgrim: 'staff', preacher: 'staff', kiln_pilgrim: 'staff', merchant_kin: 'purse',
});

/** Letter and story words (sim text; the Guests list words are gst2.* in strings-en.js). */
export const GUEST_WORDS = Object.freeze({
  askTitle: 'A guest asks to stay',
  askText: '{name}, a {kind} from {home}, has come to {tavern} and asks to stay the season. {story}',
  askChoices: Object.freeze(['Let them stay', 'Send them on']),
  petTitle: 'A guest asks to join',
  petText: '{name} the {kind} has spent a season at {tavern} and asks to join the hold for good. Here they {did}.',
  petChoices: Object.freeze(['Welcome them', 'Not now']),
  beastTitle: 'Asking after beasts',
  beastText: '{name} the {kind} has been asking in {tavern} about the beasts of the country, and has heard of {beast}, {days} days away.',
  beastNone: '{name} the {kind} asked in {tavern} about the beasts of the country, but no one knows of a dangerous one near.',
  troubleTitle: 'Trouble with a guest',
  theftCaught: '{name} the {kind} was caught by {warden} taking {n} coins from the stores, and was sent out of the hold.',
  theftGone: '{name} the {kind} slipped away in the night with {n} coins from the stores.',
  rowdy: '{name} the {kind} drank too much and turned the tavern loud and sour.',
  noHome: 'the far roads',
  born: 'Born in {home}, a {site} of {civ}.',
  bornPlain: 'Born in {home}.',
  tale: 'They grew up on tales of {tale}, in {year}.',
  kinds: Object.freeze({
    perform: 'Now they wander from hall to hall with something to give each one.',
    book: 'They carry ink and paper, and write down what they learn.',
    beasts: 'They follow the roads where beasts are spoken of.',
    pray: 'They walk from shrine to shrine and count the miles as prayers.',
    kin: 'Their kin keep a counting house, and they travel to learn who trades fairly.',
    none: 'They have walked the roads a long while.',
  }),
  did: Object.freeze({
    perf: 'gave {n} performances, the best {q} of 100',
    book: 'wrote {book} for the library',
    beasts: 'asked after {beast}',
    hunt: 'went after {beast}',
    slain: 'slew {beast}',
    failed: 'came back from {beast} empty-handed',
    pray: 'prayed at the shrine',
    kin: 'spoke for their kin\'s trade',
    rowdy: 'made trouble in the tavern',
    theft: 'stole {n} coins',
    fest: 'joined {fest}',
    snow: 'was snowed in for the turn of the season',
    none: 'drank, talked and paid their way',
  }),
});

export const DATA = {
  thought: [
    { id: 'gst2_moved', label: 'A guest\'s art moved me', value: 6, durationH: 24, tags: ['joy'], text: 'A travelling performer gave the tavern a night to remember.' },
    { id: 'gst2_rowdy', label: 'A rowdy guest', value: -3, durationH: 12, tags: ['social'], text: 'A guest turned the tavern loud and sour.' },
    { id: 'gst2_new_book', label: 'A new book in the library', value: 2, durationH: 48, tags: ['joy', 'v_craft'], text: 'A visiting scholar left a book behind.' },
  ],
  text: [
    { id: 'gst2_chron_stay', text: '{name}, a {kind} from {home}, was welcomed to stay the season.', vars: ['name', 'kind', 'home'] },
    { id: 'gst2_chron_refused', text: '{name}, a {kind} from {home}, was sent on along the road.', vars: ['name', 'kind', 'home'] },
    { id: 'gst2_chron_perf', text: '{name} the {kind} gave the tavern a night to remember.', vars: ['name', 'kind'] },
    { id: 'gst2_chron_pray', text: '{name} the pilgrim prayed at the shrine.', vars: ['name'] },
    { id: 'gst2_chron_joined', text: '{name} the {kind} of {home} joined the hold after a season as a guest.', vars: ['name', 'kind', 'home'] },
    { id: 'gst2_chron_trouble', text: '{name} the {kind} made trouble and was gone.', vars: ['name', 'kind'] },
  ],
};
