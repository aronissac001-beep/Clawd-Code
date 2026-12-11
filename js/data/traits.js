// Traits (doc 4.3). OWNER F. Exclusive pairs point at each other (excl); weight is the relative
// chance at generation; mods use the modifier keys of 13.3 (roots from schema MOD_ROOTS). Flags are
// read by js/game/people/* (and E / H for work, quality and combat keys, listed per trait).
// Stage 1a shipped the four slice traits (Hardworking, Lazy, Quick Learner, Dark-sighted); Stage 2
// completes the 24 of the 4.3 table. Colonists generated before Stage 2 roll only the slice traits
// (STAGE1_TRAITS), so a Stage 1b colony is exactly as it was.
export const STAGE1_TRAITS = Object.freeze(['hardworking', 'lazy', 'quick_learner', 'dark_sighted']);
// W6.5 (EMBERCROWN-WORLD.md 5 P3 row 21): ten traits of weather, air and the herds. Their rows carry weight 0, so the
// founding and wanderer rolls of every hold draw exactly as before (a weight-0 row adds nothing to the weighted pool:
// the legacy-hash rule, 12.1); a hold of a world rolls them with REALM_TRAIT_WEIGHTS instead (F's colonists.js
// rollTraits). Effects: need.*, cold.rate and dmg.fire are read by F today; the flags are read by
// js/game/threat/incidents.js (warn.gas, mood.fogBorn) and by F's weather and air thoughts (mood.*, hp.smokeOk).
export const W6_TRAITS = Object.freeze(['sky_sick', 'water_shy', 'iron_lungs', 'herd_hand', 'lantern_eyed', 'ember_blooded', 'storm_fearful', 'fog_born', 'sleeps_light', 'gas_nose']);
export const REALM_TRAIT_WEIGHTS = Object.freeze({ sky_sick: 4, water_shy: 4, iron_lungs: 3, herd_hand: 4, lantern_eyed: 4, ember_blooded: 3, storm_fearful: 4, fog_born: 3, sleeps_light: 5, gas_nose: 3 });
export const DATA = {
  trait: [
    { id: 'hardworking', name: 'Hardworking', excl: 'lazy', weight: 10, mods: [{ key: 'work.speed', op: 'pct', value: 15 }], text: 'Works 15% faster.' },
    { id: 'lazy', name: 'Lazy', excl: 'hardworking', weight: 10, mods: [{ key: 'work.speed', op: 'pct', value: -15 }], text: 'Works 15% slower.' },
    { id: 'quick_learner', name: 'Quick Learner', excl: 'slow', weight: 8, mods: [{ key: 'learn.xp', op: 'pct', value: 40 }], text: 'Learns every skill 40% faster.' },
    { id: 'dark_sighted', name: 'Dark-sighted', excl: 'fearful_dark', weight: 6, mods: [{ key: 'work.dark', op: 'flag', value: true }], text: 'No work penalty and no dread in darkness.' },
    // Stage 2
    { id: 'slow', name: 'Slow', excl: 'quick_learner', weight: 8, mods: [{ key: 'learn.xp', op: 'pct', value: -30 }], text: 'Learns every skill 30% slower.' },
    { id: 'steady', name: 'Steady', excl: 'volatile', weight: 8, mods: [{ key: 'break.threshold', op: 'add', value: -5 }], text: 'Breaks only when things are 5 points worse.' },
    { id: 'volatile', name: 'Volatile', excl: 'steady', weight: 8, mods: [{ key: 'break.threshold', op: 'add', value: 6 }], text: 'Breaks when things are 6 points better than others would.' },
    { id: 'cheerful', name: 'Cheerful', excl: 'gloomy', weight: 8, mods: [{ key: 'mood.base', op: 'add', value: 6 }], text: 'Mood 6 higher.' },
    { id: 'gloomy', name: 'Gloomy', excl: 'cheerful', weight: 8, mods: [{ key: 'mood.base', op: 'add', value: -6 }], text: 'Mood 6 lower.' },
    { id: 'brave', name: 'Brave', excl: 'craven', weight: 6, mods: [{ key: 'break.brave', op: 'flag', value: true }, { key: 'dmg.melee', op: 'pct', value: 10 }],
      text: 'Never flees; 10% more melee damage.' },
    { id: 'craven', name: 'Craven', excl: 'brave', weight: 6, mods: [{ key: 'break.craven', op: 'flag', value: true }],
      text: 'Flees when badly hurt and will not be drafted while mood is under 40.' },
    { id: 'night_owl', name: 'Night Owl', weight: 6, mods: [{ key: 'work.nightOwl', op: 'flag', value: true }],
      text: 'Keeps the night watch: no dark-work penalty at night, unhappy working in daylight.' },
    { id: 'firekeeper', name: 'Firekeeper', weight: 6, mods: [{ key: 'mood.firekeeper', op: 'flag', value: true }],
      text: 'Happy near a lit fire or brazier; never starts fires on a break.' },
    { id: 'fearful_dark', name: 'Fearful of the Dark', excl: 'dark_sighted', weight: 6, mods: [{ key: 'need.light', op: 'pct', value: 100 }],
      text: 'Dread grows twice as fast in darkness.' },
    { id: 'glutton', name: 'Glutton', weight: 6, mods: [{ key: 'need.food', op: 'pct', value: 40 }, { key: 'break.binge', op: 'flag', value: true }],
      text: 'Hungry 40% sooner; comfort binges come easily.' },
    { id: 'ascetic', name: 'Ascetic', excl: 'greedy', weight: 5, mods: [{ key: 'thought.ascetic', op: 'flag', value: true }],
      text: 'Ignores comfort and beauty; dislikes a Fine or better bedroom.' },
    { id: 'greedy', name: 'Greedy', excl: 'ascetic', weight: 5, mods: [{ key: 'thought.greedy', op: 'flag', value: true }],
      text: 'Wants a Fine or better bedroom, or sulks about it.' },
    { id: 'kind', name: 'Kind', excl: 'abrasive', weight: 6, mods: [{ key: 'mood.kind', op: 'flag', value: true }],
      text: 'Opinions grow half again as fast; others enjoy talking with them.' },
    { id: 'abrasive', name: 'Abrasive', excl: 'kind', weight: 6, mods: [{ key: 'mood.abrasive', op: 'flag', value: true }],
      text: 'Says the wrong thing: every chat costs the other 5 opinion.' },
    { id: 'green_thumb', name: 'Green Thumb', weight: 5, mods: [{ key: 'yield.grow', op: 'pct', value: 20 }], text: 'Harvests 20% more.' },
    { id: 'iron_stomach', name: 'Iron Stomach', weight: 5, mods: [{ key: 'need.rawOk', op: 'flag', value: true }],
      text: 'Eats raw food without complaint and never gets food poisoning.' },
    { id: 'tough', name: 'Tough', excl: 'delicate', weight: 5, mods: [{ key: 'dmg.taken', op: 'pct', value: -25 }], text: 'Takes a quarter less damage.' },
    { id: 'delicate', name: 'Delicate', excl: 'tough', weight: 5, mods: [{ key: 'dmg.taken', op: 'pct', value: 25 }, { key: 'hp.heal', op: 'pct', value: 20 }],
      text: 'Takes a quarter more damage, but heals a fifth faster.' },
    { id: 'hollow_touched', name: 'Hollow-Touched', weight: 3, mods: [{ key: 'hp.taintSurvive', op: 'flag', value: true }, { key: 'dmg.hollow', op: 'pct', value: -20 },
      { key: 'mood.hearthWarm', op: 'flag', value: true }], text: 'Lives through a Grey Taint once; the Hollow hurt them less; a fire close by feels too warm.' },
    { id: 'craftmaster', name: 'Craftmaster', weight: 4, mods: [{ key: 'quality.step', op: 'flag', value: true }], text: 'One crafted item in five comes out a step better.' },
    { id: 'pyromaniac', name: 'Pyromaniac', weight: 3, mods: [{ key: 'fire.pyro', op: 'flag', value: true }], text: 'Loves fire; on a bad break sets things alight.' },
    { id: 'beauty_lover', name: 'Beauty-Lover', weight: 5, mods: [{ key: 'beauty.lover', op: 'flag', value: true }], text: 'Feels beauty and ugliness twice as much.' },
    { id: 'loner', name: 'Loner', weight: 5, mods: [{ key: 'mood.loner', op: 'flag', value: true }],
      text: 'Never lonely and gets no joy from chats; dislikes crowded halls, likes their own room.' },
    { id: 'devout', name: 'Devout', weight: 5, mods: [{ key: 'mood.devout', op: 'flag', value: true }], text: 'Prays for joy, and shrines and temples please them twice as much.' },
    // ---- W6.5 (weight 0: see REALM_TRAIT_WEIGHTS above) ----
    { id: 'sky_sick', name: 'Sky-sick', weight: 0, mods: [{ key: 'mood.skySick', op: 'flag', value: true }], text: 'Uneasy under an open sky; calm with rock overhead.' },
    { id: 'water_shy', name: 'Water-shy', weight: 0, mods: [{ key: 'mood.waterShy', op: 'flag', value: true }], text: 'Hates rain and wading: getting soaked hurts their mood twice as much.' },
    { id: 'iron_lungs', name: 'Iron Lungs', weight: 0, mods: [{ key: 'hp.smokeOk', op: 'flag', value: true }], text: 'Smoke and foul air do not trouble them.' },
    { id: 'herd_hand', name: 'Herd-hand', weight: 0, mods: [{ key: 'tend.speed', op: 'pct', value: 30 }, { key: 'mood.herdHand', op: 'flag', value: true }], text: 'Tends animals 30% faster and is glad when the herds pass.' },
    { id: 'lantern_eyed', name: 'Lantern-eyed', weight: 0, mods: [{ key: 'need.light', op: 'pct', value: -50 }], text: 'Needs only a little light: dread grows half as fast in the dark.' },
    { id: 'ember_blooded', name: 'Ember-blooded', weight: 0, mods: [{ key: 'cold.rate', op: 'pct', value: -30 }, { key: 'dmg.fire', op: 'pct', value: -25 }], text: 'Feels the cold a third less, and fire burns them a quarter less.' },
    { id: 'storm_fearful', name: 'Storm-fearful', weight: 0, mods: [{ key: 'mood.stormFear', op: 'flag', value: true }], text: 'Thunder and hail shake them badly, even indoors.' },
    { id: 'fog_born', name: 'Fog-born', weight: 0, mods: [{ key: 'mood.fogBorn', op: 'flag', value: true }], text: 'At home in fog and mist, which unsettle everyone else.' },
    { id: 'sleeps_light', name: 'Sleeps Light', weight: 0, mods: [{ key: 'need.rest', op: 'pct', value: 20 }, { key: 'warn.wake', op: 'flag', value: true }], text: 'Tires a fifth sooner, but wakes at the first alarm.' },
    { id: 'gas_nose', name: 'Gas-nose', weight: 0, mods: [{ key: 'warn.gas', op: 'flag', value: true }], text: 'Smells firedamp and foul air before anyone else, and calls the diggers back.' },
  ],
};
