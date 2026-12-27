// Needs, in the fixed core order NEED_IDS (doc 4.4). OWNER F (data: G since W4.1).
// fallPerDay: points (0-100) lost per game day: food always, rest while awake, joy always (Stage 2),
// light ("dread") while the colonist stands in darkness (rt.light 0; dim light 1 falls at
// NEEDS.light.dimPct of it, lit tiles restore it). Warmth falls only below PEOPLE.warmth.below C, by
// PEOPLE.warmth.perDegree a day for every degree under it. thoughts: condition thoughts by threshold;
// the lowest `below` that holds is the one shown (Starving replaces Ravenous replaces Hungry).
// stage: the build stage whose sim runs the need (people/needs.js activeNeeds).
export const DATA = {
  need: [
    { id: 'food', name: 'Food', fallPerDay: 33, stage: '1b',
      thoughts: [{ below: 25, thought: 'hungry' }, { below: 10, thought: 'ravenous' }, { below: 1, thought: 'starving' }],
      text: 'Falls about a third a day. A simple meal gives 20, raw food 4 a unit.' },
    { id: 'rest', name: 'Rest', fallPerDay: 99, stage: '1b',
      thoughts: [{ below: 30, thought: 'tired' }, { below: 10, thought: 'exhausted' }],
      text: 'Falls while awake. Sleep in a bed restores it fully; on the ground at 60%.' },
    { id: 'joy', name: 'Joy', fallPerDay: 30, stage: '2', thoughts: [{ below: 30, thought: 'bored' }, { below: 10, thought: 'joyless' }],
      text: 'Chats, ale, games, prayer and an hour by a fire. Joy hours and low joy send colonists to it.' },
    { id: 'warmth', name: 'Warmth', fallPerDay: 0, stage: '2', thoughts: [{ below: 30, thought: 'chilly' }, { below: 10, thought: 'freezing' }],
      text: 'Falls below 10 C, faster the colder it is; clothes slow it. Warm rooms and fires restore it.' },
    { id: 'light', name: 'Light', fallPerDay: 180, stage: '1b',
      thoughts: [{ below: 40, thought: 'uneasy' }, { below: 20, thought: 'dread' }, { below: 5, thought: 'terror' }],
      text: 'Dread: falls in darkness and faster near the Hollow; lit tiles and fires restore it.' },
  ],
  // Per-ancestry needs (EMBERCROWN-WORLD.md 4.2, W4.1): only a colonist whose ancestry lists the need has it
  // (ancestry.needs), so they are not in the positional `need` table above (the saved need array keeps NEED_IDS).
  // Read by the people code only while PEOPLES2 is on. fallPerDay and refillPerH are points (0-100).
  extraNeed: [
    { id: 'sky', name: 'Sky', fallPerDay: 48, refillPerH: 25, sources: ['sky', 'skylight', 'shaft'],
      thoughts: [{ below: 30, thought: 'sky_longing' }, { below: 1, thought: 'sky_starved' }],
      text: 'Falls 2 an hour under a roof. Standing under the open sky, a skylight or a light shaft refills it.' },
    { id: 'damp', name: 'Damp', fallPerDay: 48, refillPerH: 40, sources: ['pool', 'bath', 'rain'], outsidePct: 200,
      thoughts: [{ below: 30, thought: 'drying_out' }, { below: 1, thought: 'parched_skin' }],
      text: 'Falls 2 an hour, twice as fast above ground in Highsun. A pool, a bathing room or rain refills it.' },
    { id: 'heat', name: 'Heat', fallPerDay: 48, refillPerH: 30, sources: ['forge', 'furnace', 'kiln', 'hearth', 'ember'], r: 3,
      thoughts: [{ below: 30, thought: 'core_cooling' }, { below: 1, thought: 'ember_guttering' }],
      text: 'Falls 2 an hour. Within 3 tiles of a lit fire of any kind, a forge or a kiln, or on the ember layer, it refills.' },
  ],
};

/**
 * Stage 2 people tuning (doc 4.4-4.8, 8.1; read by js/game/people/*). Integers: points are need or
 * mood points (0-100), times in game hours or days, chances in per-mille or percent as named.
 */
export const PEOPLE = Object.freeze({
  // Joy (4.4): what an hour of each kind restores; chats add `chat` to both (a friend counts double).
  joy: { hearth: 12, shrine: 14, games: 16, spar: 12, admire: 10, wander: 6, chat: 4, ale: 0, devoutPct: 200, seekBelow: 35, until: 85, maxH: 2, hearthR: 4,
    lonelyDays: 3 },
  // Warmth (4.4, 3.6): below `below` C it falls perDegree a day per degree; above, it returns warmPerDay.
  // insulPct: each point of apparel insulation (item wear.insul) cuts the fall by this percent (max maxInsulPct).
  warmth: { below: 10, perDegree: 8, warmPerDay: 240, seekBelow: 25, seekTo: 70, seekTemp: 14, seekR: 40, insulPct: 3, maxInsulPct: 80,
    frostEveryH: 3, frostDmg: 4 },
  // A people's own need (sky, damp, heat): below seekBelow they go to a source before work, below idleBelow when there is
  // nothing to do, and stay until seekTo or maxH hours; a source is looked for seekR tiles around them.
  xneed: { seekBelow: 30, idleBelow: 60, seekTo: 85, maxH: 3, seekR: 40 },
  // Rooms and surroundings (7.11, 4.4): checked once a game hour per colonist.
  rooms: { sharedBedroom: 'shared_bedroom', barracks: 'slept_barracks', crowd: 8, blightR: 3, corpseR: 6 },
  // Health (4.6): infection, Grey Taint, illness, healing.
  health: {
    infectH: 12, tendedSafePct: 60, infectPerDay: 25, tendedCurePerDay: 20, tendDayH: 24,
    taintChancePct: 15, taintPerDay: 34, taintBedPerDay: 25, taintRestPerDay: 50, taintRestR: 12, taintAlerts: [50, 80],
    healInfirmaryPct: 200, scarPct: 10, scarDmg: 10,
    caveDmg: [20, 45], burnDmg: 4,
    // Ember Hands (Medicine 20 perk): once a day the healer stops the bleeding of a colonist whose blood
    // is below emberHandsBlood, within emberHandsR tiles. Scars: each costs scarWorkPct of work speed (at
    // most scarMax count).
    emberHandsBlood: 35, emberHandsR: 8, scarWorkPct: 2, scarMax: 5,
    // v0.8 MED (MEDICINE2, docs/FEATURES-v08.md F2): a blunt hit of fractureDmg+ on a limb (or a fall of 2+ levels)
    // breaks it fracturePct of the time (hashed); set with a splint by a doctor of setMin Medicine it heals in setDays,
    // unset in crookedDays and leaves it crooked (crookedPct work for an arm, moves for a leg). A broken leg moves at
    // legMovePct and does not haul, a broken arm works at armWorkPct. Surgery: Medicine surgeryMin, success
    // surgeryBase + surgeryPerLvl x Medicine + the room's bonus (cap surgeryCap), 1 suture kit, surgeryH hours; a failure
    // adds surgeryFailDmg to the part. A blunt hit of ibDmg+ on head or torso may bleed inside (ibPerH blood an hour,
    // clots by itself after ibClotH). Hospital: tend +hospitalTend, healing hospitalHealPct. Quarantine: only doctors
    // catch it there, at quarantinePct of the rate. A broken limb keeps its owner in bed for restH hours waiting a doctor.
    fractureDmg: 12, fracturePct: 35, setDays: 8, crookedDays: 14, setMin: 4, crookedPct: 90, legMovePct: 30, armWorkPct: 50,
    surgeryMin: 6, surgeryBase: 40, surgeryPerLvl: 5, surgeryCap: 95, surgeryH: 2, surgeryCut: 20, surgeryInf: 60, surgeryFailDmg: 10,
    ibDmg: 20, ibPerH: 3, ibClotH: 24, hospitalTend: 10, hospitalHealPct: 250, quarantinePct: 25, restH: 48, fallLevels: 2,
  },
  // Ageing (4.6; on by default, A's setting may turn it off): a year every daysPerYear game days (at
  // midnight); from frailFrom each birthday rolls frailPct for a permanent frailty (work and moves
  // at frailWorkPct); from oldFrom each birthday rolls oldDeathPctPerYear x (age - oldFrom + 1).
  age: { daysPerYear: 40, frailFrom: 65, frailPct: 2, frailWorkPct: 90, oldFrom: 80, oldDeathPctPerYear: 3 },
  // Illnesses (4.6, incidents): severity and immunity in points a day; contagious ones spread to
  // colonists who sleep in the same room (chance per day, percent).
  illness: [
    { id: 'grey_cough', name: 'Grey Cough', sevPerDay: 18, immPerDay: 16, restPct: 60, tendPct: 70, contagionPct: 20, workPct: 70 },
    { id: 'rot_fever', name: 'Rot Fever', sevPerDay: 22, immPerDay: 18, restPct: 60, tendPct: 60, contagionPct: 0, workPct: 60 },
    { id: 'food_poisoning', name: 'Food poisoning', sevPerDay: 40, immPerDay: 80, restPct: 80, tendPct: 80, contagionPct: 0, workPct: 50, maxSev: 60 },
    // ---- v0.8 MED (MEDICINE2): spread paths (room: sharing a sleeping room at midnight; touch: a chat; water: wading or
    // drinking at untreated standing water; food: a spoilt meal), incubation incD days before symptoms; contagionPct is
    // the chance per exposure. Rows without `paths` keep the old rule (room when contagious). immune: never again after.
    { id: 'marsh_ague', name: 'Marsh ague', paths: ['water'], incD: 2, sevPerDay: 20, immPerDay: 18, restPct: 60, tendPct: 70, contagionPct: 15, workPct: 70 },
    { id: 'red_rash', name: 'Red rash', paths: ['touch'], incD: 1, sevPerDay: 6, immPerDay: 20, restPct: 100, tendPct: 80, contagionPct: 10, workPct: 100, maxSev: 40,
      immune: true, thought: 'red_rash' },
    { id: 'damp_lung', name: 'Damp lung', paths: ['room'], incD: 2, sevPerDay: 10, immPerDay: 10, restPct: 60, tendPct: 70, contagionPct: 12, workPct: 80, foul: true },
  ],
  // Breaks (4.5) beyond the 1b pair: how far and how hard.
  breaks: { tantrumHits: [1, 3], tantrumDmg: 30, darkR: 30, insultOp: [5, 10], whisperTaint: 0, firestarterR: 12, catatonicBedH: 48 },
  // Inspirations (4.5): mood >= NEEDS.inspireAt for NEEDS.inspireHours, then inspireChancePerDayPct a day.
  inspo: { fervourDays: 2, fervourPct: 150, tradeDays: 10, teachingDays: 1, teachingPct: 200, teachingR: 6 },
  // Relationships (4.7)
  social: { chatR: 3, chatPermille: 600, opMin: 1, opMax: 5, kindPct: 150, abrasive: -5, sameAnc: 1, samePassion: 1, loverOp: 60, loverPermille: 20, weddingOp: 75, weddingPermille: 100, weddingHallTiles: 30,
    griefFriend: 'friend_died', griefLover: 'lover_died', griefKin: 'kin_died', rivalRoom: 'rival_near' },
  // Death and burial (4.8). riseDays: unused since v0.5.3 (nothing rises; kept for the data shape).
  death: { riseDays: 2, corpseCheckH: 1, buryWork: 30 },
  // Ember-touched (4.5)
  ember: { minLvl: 6, minMood: 30, minDay: 10, chancePermille: 15, afterMajorDays: 3, cooldownDays: 20, deadlineDays: 10, workH: 10, moodDays: 10,
    unmetEvery: 24, touchedPct: 10, artifactQ: [4, 5] },
});
