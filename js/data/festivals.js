// Festivals (EMBERCROWN-WORLD.md 5 row 17; owner G; step W6.4b). Logic: K js/game/colony/festivals.js.
// Schema: js/data/schema.js SCHEMAS.festival.
//
// Eleven rows: three on fixed dates (first thaw, harvest home, longest night), founding day (the hold's founding
// day in the Annals, from its first anniversary on), and one per creed (on the creed's day, kept by its faithful).
// Row 17 says 10 rows; W6.4a landed 7 creeds, so "one per creed" makes 11.
// weights: the percent of quality from food, drink, music and the room (sum 100). thoughts: by quality, the
// highest `min` reached wins (a meagre feast, a festival, a fine one, one to remember). renown: the points at
// quality 100 (scaled by quality) to a renown measure's domain (js/data/renown.js).
const TIERS = Object.freeze([
  { min: 0, thought: 'festival_meagre' },
  { min: 30, thought: 'festival' },
  { min: 60, thought: 'festival_fine' },
  { min: 85, thought: 'festival_grand' },
]);
const tiers = () => TIERS.map((t) => ({ ...t }));

export const DATA = {
  festival: [
    { id: 'first_thaw', name: 'First Thaw', on: 'date', day: { season: 'thaw', day: 3 }, hours: 6,
      text: 'The ice lets go of the streams. The hold opens its doors, plays loud and drinks to the green coming back.',
      weights: { food: 25, drink: 25, music: 30, room: 20 }, thoughts: tiers(), renown: { measure: 'harvest', pts: 40 } },
    { id: 'harvest_home', name: 'Harvest Home', on: 'date', day: { season: 'ashfall', day: 6 }, hours: 8,
      text: 'The last sheaf comes in. Every table is laid with the year\'s plenty, and the hold eats until it sings.',
      weights: { food: 45, drink: 25, music: 15, room: 15 }, thoughts: tiers(), renown: { measure: 'food_value', pts: 60 } },
    { id: 'longest_night', name: 'Longest Night', on: 'date', day: { season: 'deepcold', day: 5 }, hours: 10,
      text: 'The dark is longest tonight. Every lamp is lit, every hearth is fed, and no one sleeps alone in the cold.',
      weights: { food: 30, drink: 30, music: 15, room: 25 }, thoughts: tiers(), renown: { measure: 'light_built', pts: 40 } },
    { id: 'founding_day', name: 'Founding Day', on: 'founding', hours: 6,
      text: 'Another year since the first fire was lit here. The founders\' names are read from the Annals and toasted.',
      weights: { food: 25, drink: 25, music: 25, room: 25 }, thoughts: tiers(), renown: { measure: 'caravan', pts: 50 } },
    // one per creed (js/data/creeds.js), kept by that creed's faithful on its day
    { id: 'kindling_feast', name: 'the Kindling Feast', on: 'creed', creed: 'hearth', hours: 6,
      text: 'Bread is baked on the sacred fire and broken around it, so that everyone eats from the flame.',
      weights: { food: 30, drink: 20, music: 20, room: 30 }, thoughts: tiers(), renown: { measure: 'light_built', pts: 30 } },
    { id: 'first_seam', name: 'the Feast of the First Seam', on: 'creed', creed: 'delving', hours: 6,
      text: 'A seat is cut into the rock for each of the faithful, and they eat in the stone they have prayed through.',
      weights: { food: 35, drink: 35, music: 10, room: 20 }, thoughts: tiers(), renown: { measure: 'level_opened', pts: 30 } },
    { id: 'greening', name: 'Greening Day', on: 'creed', creed: 'green', hours: 6,
      text: 'Garlands go up on every door. The meal is green things only, and songs are sung to the oldest tree.',
      weights: { food: 40, drink: 20, music: 25, room: 15 }, thoughts: tiers(), renown: { measure: 'harvest', pts: 30 } },
    { id: 'water_fair', name: 'the Water Fair', on: 'creed', creed: 'tide', hours: 6,
      text: 'Debts are settled in cups. Each of the faithful pours for another until every account is square.',
      weights: { food: 25, drink: 40, music: 20, room: 15 }, thoughts: tiers(), renown: { measure: 'trade_value', pts: 30 } },
    { id: 'supper_of_names', name: 'the Supper of Names', on: 'creed', creed: 'stones', hours: 4,
      text: 'A place is laid for each of the hold\'s dead, and the living eat beside the empty bowls.',
      weights: { food: 40, drink: 20, music: 10, room: 30 }, thoughts: tiers(), renown: { measure: 'research', pts: 30 } },
    { id: 'still_supper', name: 'the Still Supper', on: 'creed', creed: 'grey', hours: 3,
      text: 'A meal eaten in silence, deep in the hold. The room and the quiet are the feast; no one plays.',
      weights: { food: 30, drink: 10, music: 0, room: 60 }, thoughts: tiers(), renown: { measure: 'cavern_opened', pts: 30 } },
    { id: 'wayfarers_table', name: 'the Wayfarers\' Table', on: 'creed', creed: 'road', hours: 8,
      text: 'The longest table in the hold is set by the gate, and anyone who walks by is fed and given a song.',
      weights: { food: 40, drink: 30, music: 20, room: 10 }, thoughts: tiers(), renown: { measure: 'caravan', pts: 30 } },
  ],
  thought: [
    // the lowest festival tier (festival, festival_fine and festival_grand are in thoughts.js)
    { id: 'festival_meagre', label: 'A meagre festival', value: 1, durationH: 12, tags: ['event'] },
  ],
};
