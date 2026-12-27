// v0.11.2: the plain effects of tools, weapons, helper buildings and the land underfoot, in numbers. How much each thing
// helps is on its own row (js/data/items.js, js/data/structures: `mods`); this file says who it helps and how far it reaches.
// The rules: js/game/people/effects.js. tools/validate-data.mjs makes a mod key that no rule reads an error.

/** Tool mod key -> the skills whose work it speeds (`job`: only in that job; `soil`: only on soil, not rock). */
export const TOOL_WORK = Object.freeze({
  'work.mine': { work: 'mine', skills: ['mining'] },
  'work.dig.soil': { work: 'mine', skills: ['mining'], soil: true },
  'work.chop': { work: 'chop', skills: ['growing'], job: 'chop' },
  'work.build': { work: 'build', skills: ['construction'] },
  'work.grow': { work: 'grow', skills: ['growing'], not: 'chop' },
  'work.smith': { work: 'smith', skills: ['smithing'] },
  'work.tailor': { work: 'tailor', skills: ['tailoring'] },
  'work.craft': { work: 'craft', skills: ['woodcraft'] },
  'work.art': { work: 'craft', skills: ['art', 'masonry'] },
  'work.cook': { work: 'cook', skills: ['cooking'], not: 'fish2' },
  'work.fish': { work: 'cook', skills: ['cooking'], job: 'fish2' },
  'work.animals': { work: 'animals', skills: ['animals'] },
  'work.care': { work: 'care', skills: ['medicine'] },
  'work.lore': { work: 'lore', skills: ['lore'] },
  'tend.quality': { work: 'care', skills: [] },
});
/** The hour's minute at which tools are handed round (game ticks after the hour). */
export const TOOL_AT = 40;

/** Buildings that help work near them: def -> { key (the mod read), skills, job, r (tiles from its edge) }. */
export const HELPERS = Object.freeze({
  woodyard: { key: 'work.chop', skills: ['growing'], job: 'chop', r: 12 },
  headframe: { key: 'work.mine', skills: ['mining'], r: 20 },
  bellows: { key: 'work.smith', skills: ['smithing'], r: 1 },
});
/** Buildings the other near rules look for (they are kept in the same small index). */
export const NEAR = Object.freeze({ greatanvil: 6, scarecrow: 6, compost: 2, mushbed: 2, huntstand: 14 });

/** Beds: an end table counts within this many tiles of the bed. */
export const TABLE_R = 1;
/** Chance in a hundred that a Great Anvil or a Craftmaster lifts a piece one step. */
export const STEP_PCT = Object.freeze({ greatanvil: 20, craftmaster: 20 });
