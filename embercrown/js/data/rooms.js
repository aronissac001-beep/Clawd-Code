// Rooms: role detection, impressiveness tiers and room stamps (doc 7.11, 10.11; owner G, logic B).
// Roles match in `order` (lowest first); thoughts are the six tier thoughts (Squalid..Majestic).
// Stamps (14.6 slice: Bedroom, Store, Workshop, Plain room): walls, a door and floors, then the
// furnish list inside (a zone def paints that zone over the interior with the stamp's preset).
// Stage 2 (7.11; B's rooms with roles, stats and tiers): every Camp to Village role, the Cellar
// among them (casks or barrel racks underground; the Cooper's ageing comes with Stage 3 specs),
// and stamps for them. A stamp's `stage` is the build stage whose menus offer it (default 1a).
// HALLS (Z2.8, 3.13; js/game/colony/visitors.js reads them): the three halls that draw visitors. A hall is a room
// whose role is one of `roles` (or, with no `roles`, any room not in `notRoles`) at tier `minTier` or better that
// holds one finished building of every group in `has` (ids not yet in the content are skipped: a bar counter, an
// altar and a bookshelf are G requests), plus:
//   drink: the hold's stock of drink (items with food.kind 'drink') is at least this
//   books: at least this many books (items `bookKinds`) lie on shelf tiles (`shelves`) in the room
// The tavern takes the Dining role too: a table in the room makes it a dining hall (order 50 before 90), and the
// role order stays as it is so no existing room changes role.
// T.1 (docs/TAVERN.md 4.1): HALLS[0] (the tavern hall) is kept for legacy holds only: with the TAVERN flag on, a defined
// tavern location (js/game/colony/tavern.js) draws and houses guests instead, and its `has` is not read for them.
// LOCKUP_ROLE (Z2.12, 3.9; js/game/colony/justice.js reads it): a room with a cell bed (and a door) is a Lockup,
// where the Warden of Law confines offenders. It sits before Bedroom so a cell with a cot in it stays a Lockup. The
// role is in DATA.room only while a `cellbed` structure exists (js/data/laws.js CELL_BED; a G request to add the
// row to structures/housing.js), so the registry never names a missing structure.
import { DATA as HOUSING } from './structures/housing.js';
import { DATA as CIVIC } from './structures/civic.js';
export const LOCKUP_ROLE = Object.freeze({ id: 'lockup', name: 'Lockup', order: 38, match: { any: ['cellbed'] }, thoughts: [-3, -2, -1, 0, 1, 2],
  text: 'A cell bed behind a door: where the Warden of Law confines offenders.' });
const HAS_CELLBED = HOUSING.structure.some((r) => r.id === 'cellbed');
// EMBASSY_ROLE (C6.1, EMBERCROWN-CITY.md 7.3; K js/game/colony/pacts.js reads it): a room with an envoy's seat is an
// Embassy, where a civ keeps an envoy (goodwill drifts +2 a season; js/data/realm/pacts.js EMBASSY). It sits before
// Bedroom so the envoy's quarters (a seat and a bed) stay an Embassy. Like the Lockup, the role (and its stamp) is in
// DATA only while an `envoyseat` structure exists (a G request: a gated 'PACTS' row in structures/civic.js), so the
// registry never names a missing structure; no room built before that row has the seat, so no room changes role.
export const EMBASSY_ROLE = Object.freeze({ id: 'embassy', name: 'Embassy', order: 36, match: { any: ['envoyseat'] }, thoughts: [-3, -1, 1, 2, 4, 6],
  text: "An envoy's seat: a foreign civ keeps its envoy here, and its goodwill grows each season." });
const HAS_ENVOYSEAT = CIVIC.structure.some((r) => r.id === 'envoyseat');

export const HALLS = Object.freeze([
  { id: 'tavern', name: 'Tavern', roles: ['tavern', 'dining'], minTier: 'plain', has: [['bar', 'tavern', 'dicetable', 'stage'], ['table', 'longtable']], drink: 5 },
  { id: 'temple', name: 'Temple', roles: ['temple'], minTier: 'plain', has: [['altar', 'shrine', 'temple', 'altar_hearth', 'altar_delving', 'altar_green', 'altar_tide', 'altar_stones', 'altar_grey', 'altar_road']] },
  { id: 'library', name: 'Library', notRoles: ['bedroom', 'barracks', 'tomb', 'infirmary', 'nursery'], minTier: 'plain',
    has: [['desk', 'study', 'scriptorium']], shelves: ['bookshelf', 'shelf'], books: 5, bookKinds: ['book', 'tablet'] },
]);

export const DATA = {
  room: [
    { id: 'infirmary', name: 'Infirmary', order: 10, match: { any: ['infirmary', 'surgery'] }, thoughts: [-4, 0, 1, 2, 3, 4],
      text: 'Infirmary beds or a surgery table. Its tier improves tending.' },
    { id: 'barracks', name: 'Barracks', order: 20, match: { any: ['bunk', 'barracks'], count: 2 }, thoughts: [-4, -2, 0, 1, 2, 3],
      text: 'Two bunks or more. Soldiers mind it less than others.' },
    ...(HAS_ENVOYSEAT ? [EMBASSY_ROLE] : []),
    ...(HAS_CELLBED ? [LOCKUP_ROLE] : []),
    { id: 'bedroom', name: 'Bedroom', order: 40, match: { any: ['bed', 'doublebed', 'cot', 'bedroll'], count: 1 }, thoughts: [-4, 0, 2, 4, 6, 8],
      text: 'A bed of one\'s own behind a door. The better the room, the better its owner feels on waking.' },
    // Z2.8 (3.13): a room with cradles and no bed; newborns are laid in its cradles
    { id: 'nursery', name: 'Nursery', order: 45, match: { any: ['cradle'] }, thoughts: [-3, 0, 1, 2, 3, 5],
      text: 'Cradles and no beds: where the hold\'s youngest sleep.' },
    { id: 'dining', name: 'Dining hall', order: 50, match: { any: ['table', 'longtable'] }, thoughts: [-3, 0, 2, 4, 6, 9],
      text: 'A table and seats, and no beds.' },
    { id: 'kitchen', name: 'Kitchen', order: 60, match: { any: ['campfire', 'stove'] }, thoughts: [-2, 0, 1, 2, 3, 4],
      text: 'A campfire or a stove. A clean kitchen poisons fewer meals.' },
    { id: 'workshop', name: 'Workshop', order: 70, match: { workbench: true }, thoughts: [-2, 0, 1, 2, 3, 4],
      text: 'A workbench. Fine and better workshops add quality to what is made there.' },
    { id: 'cellar', name: 'Cellar', order: 75, match: { any: ['cask', 'barrelrack', 'cask_cellar'], underground: true }, thoughts: [0, 0, 1, 2, 3, 4],
      text: 'Casks or barrel racks underground: food and drink keep cool.' },
    { id: 'storeroom', name: 'Storeroom', order: 80, match: { any: ['shelf', 'granary', 'stockpile', 'strongbox'] }, thoughts: [0, 0, 0, 1, 2, 3],
      text: 'Shelves or a stockpile over most of the floor.' },
    { id: 'temple', name: 'Temple', order: 85, match: { any: ['shrine', 'temple', 'altar_hearth', 'altar_delving', 'altar_green', 'altar_tide', 'altar_stones', 'altar_grey', 'altar_road'] }, thoughts: [-2, 0, 2, 3, 4, 6], text: 'A shrine or a temple.' },
    { id: 'tavern', name: 'Tavern', order: 90, match: { any: ['dicetable', 'tavern', 'stage'] }, thoughts: [-2, 0, 2, 3, 5, 7], text: 'Games, music or a tap.' },
    { id: 'tomb', name: 'Tomb', order: 95, match: { any: ['grave', 'sarcophagus', 'burialurn', 'crypt'] }, thoughts: [-3, -1, 0, 1, 2, 3], text: 'A roofed resting place: graves, sarcophagi, urns or a crypt. A fine one comforts those who mourn.' },
    { id: 'hall', name: 'Hall', order: 100, match: { fallback: true },
      text: 'Any room without a purpose yet. Furnish it, and it becomes something.' },
  ],
  roomTier: [
    { id: 'squalid', name: 'Squalid', min: 0 },
    { id: 'plain', name: 'Plain', min: 20 },
    { id: 'decent', name: 'Decent', min: 40 },
    // (Z2: 60, was 65: a 5 x 5 bedroom with two beds, a flagstone floor, a wardrobe, an end table and a sconce scores
    // 61; at 65 it took fine-quality furniture or statues, and Fine gates births, so no ordinary hold had a child)
    { id: 'fine', name: 'Fine', min: 60 },
    { id: 'grand', name: 'Grand', min: 90 },
    { id: 'majestic', name: 'Majestic', min: 130 },
  ],
  // lights (v0.5.0.2): pairs of sconces a symmetric layout ('sym' stamps only) hangs on the side walls
  stamp: [
    { id: 'bedroom', name: 'Bedroom', room: 'bedroom', minSize: 3, furnish: [{ def: 'bed' }] },
    { id: 'workshop', name: 'Workshop', room: 'workshop', minSize: 3, bench: true, furnish: [], lights: 1 },
    { id: 'store', name: 'Store', room: 'hall', minSize: 3, preset: 'all', furnish: [{ def: 'stockpile' }] },
    { id: 'plain', name: 'Plain room', room: 'hall', minSize: 3, furnish: [] },
    // Stage 2
    { id: 'dining', name: 'Dining hall', room: 'dining', minSize: 4, furnish: [{ def: 'table', per: 12 }, { def: 'chair', per: 6 }], lights: 1, stage: '2' },
    { id: 'kitchen', name: 'Kitchen', room: 'kitchen', minSize: 3, furnish: [{ def: 'campfire' }], stage: '2' },
    { id: 'barracks', name: 'Barracks', room: 'barracks', minSize: 4, furnish: [{ def: 'bunk', per: 8 }], lights: 1, stage: '2' },
    { id: 'storeroom', name: 'Storeroom', room: 'storeroom', minSize: 3, preset: 'all', furnish: [{ def: 'stockpile' }, { def: 'shelf', per: 6 }], stage: '2' },
    { id: 'foodstore', name: 'Food store', room: 'storeroom', minSize: 3, preset: 'store', furnish: [{ def: 'stockpile' }], stage: '2' },
    { id: 'infirmary', name: 'Infirmary', room: 'infirmary', minSize: 4, furnish: [{ def: 'infirmary', per: 8 }], lights: 1, stage: '2' },
    { id: 'cellar', name: 'Cellar', room: 'cellar', minSize: 3, furnish: [{ def: 'cask', per: 4 }], stage: '2' },
    { id: 'shrine', name: 'Shrine room', room: 'temple', minSize: 3, furnish: [{ def: 'shrine' }], stage: '2' },
    // T.1 (docs/TAVERN.md 2.5): a bunk room for the tavern's guests (assigned on the tavern sheet; one guest a bunk).
    // gate 'TAVERN': the stamp menu lists it only once the flag is on.
    { id: 'guestbunks', name: 'Guest bunk room', room: 'barracks', minSize: 4, furnish: [{ def: 'bunk', per: 8 }], lights: 1, stage: '2', gate: 'TAVERN' },
    // C6.1 (7.3): the embassy stamp, offered only once the envoy's seat exists (EMBASSY_ROLE above)
    ...(HAS_ENVOYSEAT ? [{ id: 'embassy', name: 'Embassy', room: 'embassy', minSize: 4, furnish: [{ def: 'envoyseat' }, { def: 'bed' }], lights: 1, stage: '2', gate: 'PACTS' }] : []),
  ],
};

// ---- v0.8 MED (medicine) ----
// HOSPITAL (docs/FEATURES-v08.md F2; js/game/people/disease.js hospitalOf reads it, only while MEDICINE2 is on): the
// hospital is not a role of its own in DATA.room (that would take the infirmary's bonuses, offices and stamps from every
// room that qualified): it is an Infirmary that holds at least `needs` of each structure. There, tending gains
// PEOPLE.health.hospitalTend, healing runs at hospitalHealPct and doctors take its patients first; a hospital room can be
// set to Quarantine (command roomCfg).
export const HOSPITAL = Object.freeze({ id: 'hospital', name: 'Hospital', role: 'infirmary',
  needs: Object.freeze([Object.freeze(['infirmary', 2]), Object.freeze(['surgery', 1]), Object.freeze(['medchest', 1])]) });
