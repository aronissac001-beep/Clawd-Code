// v0.9 WSH: deeper workshops (owner WSH; behind WORKSHOP2, js/game/core/flags.js; tests and ?workshop2=1 force it with
// js/game/work/repair.js setWorkshop2). Logic: js/game/work/repair.js (daily wear, breaking, the Repair job, the
// workshop record), js/game/work/masterworks.js (named masterwork furniture), js/game/work/wear.js (the shared wear
// helper: CMB's js/game/threat/wear.js plus furniture wear), furniture quality in js/game/world/rooms.js; art:
// js/engine/art/furniture2.js (trims on Fine and better furniture, a crack on broken furniture); screen words:
// js/ui/strings-en.js (wsh2.*), js/ui/workshop2ui.js. Original names and text only.

/** Balance. Wear is 0 (like new) .. 100 (broken); days are game days; percents are integers. */
export const WORKSHOP2 = Object.freeze({
  hour: 5,                  // the daily wear pass runs at this hour
  wearAt: 50,               // wear from here on is 'worn' (a worn bed or tool works a little worse)
  badAt: 75,                // wear from here on is 'badly worn'
  breakAt: 100,             // wear at this breaks the piece
  repairAt: 40,             // a piece at or above this is repaired (shared with CMB's armour wear)
  perDay: Object.freeze({   // wear a day by category while in use
    apparel: 2, armour: 1, weapons: 1, tools: 1, furniture: 1,
  }),
  furnEvery: 2,             // furniture in use wears once every this many days (staggered by building id)
  workPct: Object.freeze([100, 100, 90, 70, 0]),   // how well a piece works by band: sound, used, worn, badly worn, broken
  repairWork: 60,           // game minutes of work at speed 1.0 for one repair
  repairMat: 1,             // units of material one repair uses
  furnBeautyQ: Object.freeze([0, 0, 1, 2, 4, 6]),   // furniture beauty by quality (Crude..Legendary) with WORKSHOP2 on
  furnWealthPct: Object.freeze([90, 100, 115, 135, 170, 220]),   // furniture room wealth by quality, percent of its value
  recentCap: 5,             // recent products kept per workshop
  namedCap: 64,             // named masterworks kept in the record
});

/** The repair material item kind by material group (an item's material, else its def's first material). */
export const REPAIR_MAT = Object.freeze({ metal: 'ingot', cloth: 'cloth', hide: 'leather', wood: 'wood', stone: 'block', gem: 'block', mineral: 'block' });
/** The work type whose workshop repairs a piece, by material group (furniture goes to the craft benches). */
export const REPAIR_WORK = Object.freeze({ metal: 'smith', cloth: 'tailor', hide: 'tailor', wood: 'craft', stone: 'craft', gem: 'craft', mineral: 'craft' });
/** Item categories that wear with use. */
export const WEAR_CATS = Object.freeze(['apparel', 'armour', 'weapons', 'tools']);

/** Words for a named masterwork: "The {adj} {noun}". Original. */
export const MW_WORDS = Object.freeze({
  adj: Object.freeze(['Patient', 'Quiet', 'Ember', 'Steadfast', 'Graven', 'Gilded', 'Deep', 'Watchful', 'Kindled', 'Silent',
    'Long', 'Bright', 'Stone-Sworn', 'Ashen', 'Faithful', 'Winter', 'Lantern', 'Iron-Hearted', 'Slow', 'Mended']),
  noun: Object.freeze({
    bed: 'Rest', doublebed: 'Rest', cot: 'Rest', bunk: 'Rest', bedroll: 'Rest', cradle: 'Cradle',
    table: 'Board', longtable: 'Board', endtable: 'Board', gamingtable: 'Board',
    chair: 'Seat', stool: 'Seat', bench: 'Seat', throne: 'Seat',
    statue: 'Watcher', bigstatue: 'Watcher', bust: 'Watcher', obelisk: 'Spire', pillar: 'Spire', waystone: 'Spire',
    tapestry: 'Tale', banner: 'Tale', rug: 'Weave',
    wardrobe: 'Keep', shelf: 'Keep', displaycase: 'Keep', cabinet: 'Keep', sarcophagus: 'Sleep', fountain: 'Spring',
  }),
  nounElse: Object.freeze(['Work', 'Piece', 'Making', 'Gift']),
  /** Decorations when the hold's history gives none. */
  motif: Object.freeze(['interlocking rings', 'mountain peaks under stars', 'a coiled serpent of the deep', 'running water and reeds',
    'a forge in full blaze', 'a ring of hands', 'the turning seasons', 'a lantern in the dark', 'a ram with curled horns', 'falling leaves']),
  /** Decorations from Chronicle lines, by line id: {name}, {tier}, {hold} come from the line. */
  hist: Object.freeze({
    chron_founded: 'the founding of {hold}',
    chron_death: 'the memory of {name}',
    chron_raid: 'a raid thrown back from the gates',
    chron_tier: 'the hold becoming a {name}',
    chron_artifact: '{item}',
    chron_masterwork: 'a masterwork by {maker}',
    chron_born: 'a newborn in the pens',
  }),
});

export const DATA = {
  text: [
    { id: 'wsh2_chron_named', text: '{maker} made a masterwork {item}, {name}.', vars: ['maker', 'item', 'name'] },
    { id: 'wsh2_chron_broke', text: '{name}\'s {item} wore through and broke.', vars: ['name', 'item'] },
  ],
};
