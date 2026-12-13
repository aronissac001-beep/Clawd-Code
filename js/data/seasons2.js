// v0.9 SEA: seasons you can see and feel (owner SEA; behind SEASONS2, js/game/core/flags.js; tests and ?seasons2=1 force
// it with js/game/world/seasons2.js setSeasons2). Logic: js/game/world/seasons2.js (the snowpack, the Thaw flood, the
// Highsun heat), hooks in js/game/world/weather.js (move speed, growth, fire spread), js/game/colony/festivals.js (the
// Leaf-Fall Fair) and js/engine/render/terrain.js (the snow cover and the leaf litter drawn on open ground).
//
// SEA2 balance (all integers; the snowpack is 0-255 like the weather record's snow):
//   pack.deepcold   snowpack added each Deepcold hour on open ground (a dusting builds to deep snow in about 5 days)
//   pack.snowing    extra each hour while it snows (a snow or blizzard front)
//   pack.thaw       snowpack that melts each Thaw hour (about 2 to 3 days to clear a full pack); the melt wets the ground
//   pack.warm       melt each hour in Highsun and Ashfall (a late or early fall never lasts)
//   pack.light, pack.deep   the drawn cover: a patchy dusting from `light`, full cover from `deep`
//   flood.minPack   a Thaw melt of at least this pack raises the river (a v2 weather surge at a region with a river)
//   flood.hours     how long the river runs high (a hashed span; the existing fluid caps and the edge drain bound it)
//   heat.hour       the hour of the Highsun heat check; heat.minC: the daytime base that counts as a hot day even
//                   without a heat wave or a drought
//   fire.highsunPct extra outdoor fire spread (percent) in Highsun
//   fair            the Leaf-Fall Fair: Ashfall `day` (1-based), held only when the stores' food score is at least
//                   `minFood` (the festival food score, 0-100)
export const SEA2 = Object.freeze({
  pack: Object.freeze({ deepcold: 2, snowing: 6, thaw: 4, warm: 12, light: 24, deep: 120 }),
  flood: Object.freeze({ minPack: 96, hours: Object.freeze([18, 36]) }),
  heat: Object.freeze({ hour: 14, minC: 24 }),
  fire: Object.freeze({ highsunPct: 15 }),
  fair: Object.freeze({ day: 9, minFood: 60 }),
});

/** The Leaf-Fall Fair: a festival row for festivals.js holdFestival (not in the registry, so legacy holds never list it). */
export const FAIR = Object.freeze({
  id: 'leaf_fall_fair', name: 'the Leaf-Fall Fair', on: 'date', day: Object.freeze({ season: 'ashfall', day: 9 }), hours: 6,
  text: 'The leaves come down red and gold, the stores are full, and the hold walks out under the trees to eat and dance in them.',
  weights: Object.freeze({ food: 50, drink: 20, music: 20, room: 10 }),
  thoughts: Object.freeze([
    Object.freeze({ min: 0, thought: 'festival_meagre' }),
    Object.freeze({ min: 30, thought: 'festival' }),
    Object.freeze({ min: 60, thought: 'festival_fine' }),
    Object.freeze({ min: 85, thought: 'festival_grand' }),
  ]),
  renown: Object.freeze({ measure: 'harvest', pts: 30 }),
});

/** Letters ({v} placeholders filled by threat/letters.js fillText). */
export const SEA2_LETTERS = Object.freeze({
  flood: Object.freeze({
    title: 'The river is rising',
    text: 'The snow is going fast and the meltwater has nowhere to go but the river. It will run high and spill its banks for about {hours} hours. '
      + 'Keep stores and beds off the low ground by the water; it will fall again on its own.',
  }),
});

export const DATA = {
  thought: [
    { id: 'sea2_heat', label: 'Parched in the heat', value: -3, durationH: 8, tags: ['event'], text: 'Worked out under the Highsun glare with a dry throat.' },
  ],
};
