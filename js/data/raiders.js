// Raiders and the great beasts' legends (doc 9.2, 9.3; EMBERCROWN-FORTRESS.md 3.12). OWNER H.
// pts: threat cost (9.2); hp: hit points; tags pick which incidents may bring them (raidplan.raiderPool).
// Combat numbers (speed, damage, reach, cadence, aggro, the tier a raider first appears at, ranged and
// digging) live in js/game/threat/stats.js until the C11 raider schema (G) takes those fields.
// art: a foe key in D's registry (js/engine/art/keys.js).
const P2 = 'PEOPLES2';
export const DATA = {
  raider: [
    // ---- the Hollow ----
    // Husks are out of the game (owner decision): no incident that still runs may bring them; the rows stay so old saves load.
    // The breach from the deep brings hounds, shades and knights.
    { id: 'husk', name: 'Husk', kind: 'hollow', pts: 20, hp: 40, tags: ['hollow', 'rift'], art: 'foe.husk' },
    { id: 'swift_husk', name: 'Swift Husk', kind: 'hollow', pts: 28, hp: 34, tags: ['hollow', 'rift'], art: 'foe.swift_husk' },
    { id: 'gloom_hound', name: 'Gloom Hound', kind: 'hollow', pts: 30, hp: 45, tags: ['hollow', 'beast', 'breach'], art: 'foe.hound' },
    { id: 'shade', name: 'Shade', kind: 'hollow', pts: 45, hp: 50, tags: ['hollow', 'shade', 'breach'], art: 'foe.shade' },
    { id: 'hollow_knight', name: 'Hollow Knight', kind: 'hollow', pts: 90, hp: 140, tags: ['hollow', 'knight', 'breach'], art: 'foe.knight' },
    // the tear itself: a Hollow Rift on the map (it does not move; close it or break it)
    { id: 'rift', name: 'Hollow Rift', kind: 'hollow', pts: 160, hp: 400, tags: ['rift'], art: 'foe.rift' },
    // ---- the Gutterkin (thieves and sappers) ----
    { id: 'gutter_thief', name: 'Gutterkin thief', kind: 'gutterkin', pts: 25, hp: 30, tags: ['thief'], art: 'foe.thief' },
    { id: 'delver', name: 'Gutterkin delver', kind: 'gutterkin', pts: 50, hp: 50, tags: ['sapper'], art: 'foe.delver' },
    // ---- the Ashfang reavers (real gear; it drops as loot) ----
    { id: 'reaver_club', name: 'Reaver', kind: 'reaver', pts: 40, hp: 60, tags: ['reaver'], art: 'foe.reaver' },
    { id: 'reaver_spear', name: 'Reaver spearman', kind: 'reaver', pts: 55, hp: 65, tags: ['reaver'], art: 'foe.reaver_spear' },
    { id: 'reaver_bow', name: 'Reaver archer', kind: 'reaver', pts: 55, hp: 50, tags: ['reaver'], art: 'foe.reaver_bow' },
    { id: 'reaver_xbow', name: 'Reaver crossbowman', kind: 'reaver', pts: 80, hp: 55, tags: ['reaver'], art: 'foe.reaver_xbow' },
    { id: 'reaver_captain', name: 'Reaver captain', kind: 'reaver', pts: 120, hp: 110, tags: ['reaver'], art: 'foe.captain' },
    // ---- beasts (manhunter packs, and spiders from opened caverns) ----
    { id: 'wolf', name: 'Wolf', kind: 'beast', pts: 25, hp: 55, tags: ['beast'], art: 'foe.wolf' },
    { id: 'boar', name: 'Wild boar', kind: 'beast', pts: 30, hp: 80, tags: ['beast'], art: 'foe.boar' },
    { id: 'cave_spider', name: 'Cave spider', kind: 'beast', pts: 35, hp: 50, tags: ['beast'], art: 'foe.spider' },
    { id: 'great_spider', name: 'Great spider', kind: 'beast', pts: 140, hp: 220, tags: ['beast'], art: 'foe.great_spider' },
    // ---- W4.7 (EMBERCROWN-WORLD.md 4.5): the raiders of the new civs. Gated on PEOPLES2 and untagged, so no legacy
    // incident's pool (raidplan.raiderPool) ever lists them: they come only with a raid whose cause is a civ of their
    // people (raidplan.js PEOPLE_RAIDERS; the civ is at war with the liege or hates the hold, causes.js). kind
    // 'reaver': armed people (they do not flee, they can be downed and taken, their gear drops).
    { id: 'wendrel_outrider', name: 'Wendrel outrider', kind: 'reaver', pts: 50, hp: 70, art: 'foe.wendrel_outrider', gate: P2 },
    { id: 'rootwarden_archer', name: 'Rootwarden archer', kind: 'reaver', pts: 55, hp: 50, art: 'foe.rootwarden_archer', gate: P2 },
    { id: 'rootwarden_warden', name: 'Rootwarden', kind: 'reaver', pts: 60, hp: 75, art: 'foe.rootwarden_warden', gate: P2 },
    { id: 'slagguard', name: 'Slagguard', kind: 'reaver', pts: 95, hp: 150, art: 'foe.slagguard', gate: P2 },
    { id: 'netcaster', name: 'Tarn netcaster', kind: 'reaver', pts: 50, hp: 55, art: 'foe.netcaster', gate: P2 },
    { id: 'crown_levy', name: 'Crown levy', kind: 'reaver', pts: 40, hp: 60, art: 'foe.crown_levy', gate: P2 },
    { id: 'crown_knight', name: 'Crown knight', kind: 'reaver', pts: 110, hp: 120, art: 'foe.crown_knight', gate: P2 },
    { id: 'ash_zealot', name: 'Ash zealot', kind: 'reaver', pts: 45, hp: 55, art: 'foe.ash_zealot', gate: P2 },
  ],
  // The three legends (3.12): unique bodies under the same sim rules as the generated beasts (Z3). A
  // beast is never summoned and gates nothing; it comes when its cause holds in the world (2.10).
  beast: [
    { id: 'gloomwyrm', name: 'Gloomwyrm', art: 'boss.gloomwyrm', legend: true, lair: 'eyrie', causes: ['rumour'],
      text: 'A winged hoarder from a cliff eyrie. Its breath sets fires and its shadow snuffs torches.' },
    { id: 'colossus', name: 'Bone Colossus', art: 'boss.colossus', legend: true, lair: 'deep', causes: ['near_lair', 'opened_cavern'],
      text: 'A giant of bone from the deep stone. It walks through walls; its legs shatter under blunt blows.' },
    { id: 'hollowking', name: 'Hollow King', legend: true, lair: 'sleep', causes: ['seal', 'near_lair', 'hunger'],
      text: 'Asleep under the Seal-stone. It steps from shadow to shadow, so lit halls stop it, and Knights answer its call.' },
  ],
};
