// v0.9 CMB: better combat (owner CMB; behind COMBAT2, js/game/core/flags.js; tests and ?combat2=1 force it with
// js/game/threat/morale.js setCombat2). Logic: js/game/threat/morale.js (morale for both sides, the rout and the flight to
// safety), js/game/threat/battlelog.js (the battle record and its report), js/game/threat/wear.js (armour wear, the
// shared 0-100 'wear' helper), hooks in js/game/threat/fight.js (blows wear armour; blows are logged) and
// js/game/people/draft.js (the squad Retreat order); art: js/engine/art/combat2.js (bleeding, limping and bandaged marks
// on sprites); words on screen: js/ui/strings-en.js (cmb2.*), js/ui/battleui.js (the Battles list). Original text only.

/** Balance. Percents and points are integers; morale is 0-100. */
export const COMBAT2 = Object.freeze({
  // armour wear (an item's hp: wear = 100 - hp; js/game/threat/wear.js)
  wear: Object.freeze({
    perBlockPct: 35,     // a blocked blow wears each covering piece by this percent of the damage it stopped (at least 1)
    shieldPct: 150,      // a shield in the hands takes this share of that wear (it meets the blow first)
    floorPct: 40,        // a piece at wear 100 still gives this share of its armour (the protection falls linearly to it)
    repairAt: 40,        // wear at or above this flags the piece for repair
    breakAt: 100,        // wear at this breaks the piece: it falls at the wearer's feet (v0.9.4), to be repaired
  }),
  // morale (js/game/threat/morale.js): base + modifiers, clamped 0-100
  morale: Object.freeze({
    every: 20,           // ticks between morale checks (staggered by id)
    base: 60,            // a colonist or foe with nothing to fear or cheer
    radius: 8,           // tiles: allies and foes counted, a leader near, a fortress in sight
    painPer: 1,          // morale lost per point of untended wound damage (pain)
    painCap: 30,
    hurtFoeCap: 40,      // a foe loses up to this as its hp runs out
    fallenPer: 8,        // morale lost per ally fallen in this fight
    fallenCap: 32,
    outnumberPer: 5,     // per head the other side has more within the radius (negative when they have fewer)
    outnumberCap: 20,
    leader: 10,          // a squad leader or the Marshal near (colonists); the raid's leader alive and near (foes)
    leaderDown: 15,      // foes: the raid's leader has fallen
    fortress: 10,        // a wall or tower within the radius: + for colonists, - for foes
    drafted: 10,         // a drafted soldier is steadier than a civilian
    brave: 15, steady: 8, craven: -15,
    elite: 20,           // an elite foe or a nemesis
    beast: -5,           // beasts break more easily
    breakAt: 25,         // morale under this breaks: foes rout, drafted soldiers fall back, civilians flee
    rallyAt: 45,         // a broken colonist rallies at or above this
    fleeHours: 1,        // a fleeing civilian keeps to safety this long, then looks again (v0.9.4 tried 15 minutes: worse)
  }),
  // battle reports (js/game/threat/battlelog.js)
  report: Object.freeze({
    keep: 20,            // reports kept in the Battles list
    blows: 3,            // notable blows named in a report
  }),
});

/** Plain words for wounds by body part (the health tab) and for battle reports. */
export const CMB2_WORDS = Object.freeze({
  part: Object.freeze({ head: 'head', torso: 'chest and belly', larm: 'left arm', rarm: 'right arm', lleg: 'left leg', rleg: 'right leg' }),
  kind: Object.freeze({ cut: 'cut', stab: 'stab wound', blunt: 'bruise', burn: 'burn', bite: 'bite', frost: 'frostbite', taint: 'taint', fracture: 'broken bone', drowning: 'near drowning' }),
  size: Object.freeze(['a small', 'a', 'a deep', 'a terrible']),   // by damage: 1-3, 4-8, 9-15, 16+
  state: Object.freeze({ bleeding: 'bleeding', bandaged: 'bandaged', infected: 'infected', healing: 'healing', set: 'set', unset: 'not set yet', inside: 'bleeding inside' }),
  result: Object.freeze({ repelled: 'The hold won the fight', fled: 'The foe fell back and fled', routed: 'The foe broke and ran', defeated: 'The hold lost the fight', ended: 'The fight is over' }),
  blow: '{who} struck {whom} in the {part} ({dmg})',
  hit: '{who} struck {whom} ({dmg})',
  wounds: 'Wounds taken: {n}',
  dead: 'Fallen: {names}',
  kills: 'Kills: {list}',
  taken: 'Taken alive: {n}',
  fled: '{n} of them fled',
  broke: 'Armour broken: {list}',
  loot: 'Gear they left behind: {n}',
  fought: '{names} fought',
  nobody: 'Nobody stood to fight',
  title: 'Battle report: {foes}',
});

export const DATA = {
  thought: [
    { id: 'cmb2_terror', label: 'Ran from the fight', value: -4, durationH: 24, tags: ['event'], text: 'Fear took hold and they ran for safety.' },
    { id: 'cmb2_held', label: 'Stood firm in battle', value: 3, durationH: 24, tags: ['event'], text: 'Held the line while the fight raged.' },
  ],
  text: [
    { id: 'cmb2_chron', text: 'A fight with {foes}: {result}. {tally}', vars: ['foes', 'result', 'tally'] },
  ],
};
