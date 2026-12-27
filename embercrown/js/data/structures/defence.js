// Structure defs (doc 7.1 schema; owner G). size [w, h] in tiles; cost is per tile for walls and
// floors, otherwise per structure; work is game minutes at speed 1.0 x the material work percent.
// art is a key in the art registry (D, js/engine/art/keys.js). stage: the build stage that
// introduces the def (schema STAGES; menus show availableIn(def, stage)). Stage 1a: the slice
// structures of 14.6 are tagged '1a'; the rest are early samples for later stages.
// Stage 2 (7.7, Camp to Village; the emberthrower, mage spire, lumen lamp and mirror are Stage 3).
// Towers: cap = archers manned; mods name the range and warning numbers H reads. Traps: 'trap';
// a 'linkable' trap fires from a linked pressure plate (B's mechanisms). An icon stands in as art
// until D registers struct.<id>.
// Z2.9 (F27, ranks not unlocks): no row has a `tier` gate. `band` is the rank a row was written for (a
// content label for menus and tests, never read by a placement gate); a row is paced by its materials,
// its `tech` and, for furniture, its recipe's minSkill (js/data/recipes.js). A row that must wait for an
// arrival (a noble's rooms) would keep `tier` with the `arrival` flag; none does yet.
export const DATA = {
  structure: [
    { id: 'sconce', name: 'Torch sconce', cat: 'defence', kind: 'construct', size: [1, 1], cost: { wood: 10 }, work: 15, hp: 60, band: 'camp',
      needs: ['wallAdjacent'], light: { lvl: 2, r: 4, fuel: { k: 'wood', perDay: 2 } }, flags: ['light', 'flammable'], art: 'struct.sconce', stage: '1a',
      text: 'A torch beside a wall: light 2 within 4 tiles. Tunnels need it.' },
    { id: 'brazier', name: 'Brazier', cat: 'defence', kind: 'construct', size: [1, 1], cost: { wood: 10, stone: 1 }, work: 20, hp: 150, band: 'camp',
      light: { lvl: 3, r: 5, fuel: { k: 'wood', perDay: 6 } }, heat: 60, flags: ['light'], art: 'struct.brazier', stage: '1b',
      text: 'Bright light. The Hollow take more damage in it.' },
    { id: 'spiketrap', name: 'Spike trap', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 15 }, work: 30, hp: 60, band: 'camp',
      flags: ['trap'], art: 'struct.spiketrap', stage: '2', text: 'Strikes the first hostile to step on it for 35; a hauler rearms it.' },
    // ---- Stage 2 ----
    { id: 'tower', name: 'Watchtower', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 80 }, work: 180, hp: 500, band: 'camp', cap: 1,
      flags: ['tower', 'flammable'], mods: [{ key: 'dmg.range', op: 'add', value: 3 }, { key: 'warn.edge', op: 'add', value: 2 }], reach: { svc: 'watch', r: 16 }, art: 'tower', stage: '2',
      text: 'One archer: 3 tiles more range and sight 12. Raids from its edge are seen 2 hours sooner.' },
    { id: 'barricade', name: 'Log barricade', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 12 }, work: 15, hp: 200, band: 'camp',
      flags: ['flammable'], mods: [{ key: 'armour.ranged', op: 'add', value: 40, when: 'behind' }, { key: 'move.speed', op: 'pct', value: -60, when: 'here' }], art: 'wall', stage: '2',
      text: 'Low cover: arrows hit 40% less behind it. It can be climbed over, slowly.' },
    { id: 'platform', name: 'Archer platform', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 100 }, work: 200, hp: 400, band: 'hamlet', tech: 'watchtowers', cap: 2,
      flags: ['tower', 'flammable'], mods: [{ key: 'dmg.range', op: 'add', value: 2 }], art: 'tower', stage: '2', text: 'Two archers on a raised wooden stage. It burns.' },
    { id: 'deadfall', name: 'Deadfall', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 20, stone: 2 }, work: 60, hp: 60, band: 'hamlet', tech: 'watchtowers', needs: ['roofed'],
      flags: ['trap', 'linkable'], art: 'skull', stage: '2', text: 'In a roofed tunnel: drops rock for 60 on the first hostile. Single use; rebuild it. A pressure plate can trigger it.' },
    { id: 'barracks', name: 'Barracks', cat: 'defence', tags: ['defence'], kind: 'construct', size: [4, 3], cost: { wood: 120, block: 40 }, work: 480, hp: 900, band: 'hamlet', tech: 'watchtowers', cap: 6,
      roomRole: 'barracks', flags: ['shell'], mods: [{ key: 'mood.soldier', op: 'add', value: 3, when: 'here' }], art: 'barracks', stage: '2',
      text: 'A walled hall with six bunks: soldiers sleep happier and answer the draft faster.' },
    { id: 'alarmbell', name: 'Alarm bell', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 20, 'ingot:copper': 10 }, work: 40, hp: 100, band: 'hamlet', tech: 'watchtowers',
      art: 'alert', stage: '2', text: 'Tap it: everyone who is not drafted runs to their safe room, and soldiers draft.' },
    { id: 'stonetower', name: 'Stone tower', cat: 'defence', tags: ['defence'], kind: 'construct', size: [3, 3], cost: { block: 200 }, work: 600, hp: 1500, band: 'village', tech: 'siegecraft', cap: 3,
      flags: ['tower'], mods: [{ key: 'dmg.range', op: 'add', value: 4 }, { key: 'warn.edge', op: 'add', value: 3 }], reach: { svc: 'watch', r: 24 }, art: 'tower', stage: '2',
      text: 'Three archers behind stone: it does not burn.' },
    { id: 'ballista', name: 'Ballista', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 60, 'ingot:iron': 20 }, work: 400, hp: 600, band: 'village', tech: 'siegecraft', cap: 1,
      flags: ['tower'], art: 'tower', stage: '2', text: 'An Archery operator looses a heavy bolt that pierces through a line of foes.' },
    { id: 'emberpit', name: 'Ember pit', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { block: 10, tallow: 5 }, work: 60, hp: 80, band: 'village', tech: 'mechanisms',
      flags: ['trap', 'linkable'], light: { lvl: 2, r: 2, fuel: { k: 'tallow', perDay: 1 } }, art: 'flame', stage: '2', text: 'Flares for 10 seconds under a hostile; refuelled with tallow.' },
    { id: 'lantern', name: 'Lantern post', cat: 'defence', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 4, glass: 4 }, work: 40, hp: 120, band: 'village', tech: 'lanterns',
      light: { lvl: 2, r: 5, fuel: { k: 'candle', perDay: 1 } }, flags: ['light'], art: 'brazier', stage: '2', text: 'A glass lantern: light 2 within 5 tiles; it needs no fuel.' },
    { id: 'wardstone', name: 'Ward stone', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { block: 40, cutgem: 1 }, work: 240, hp: 800, band: 'village', tech: 'lanterns',
      mods: [{ key: 'threat.phase', op: 'flag', value: false, when: 'near' }], art: 'beacon', stage: '2', text: 'Shades cannot phase through rock within 6 tiles; blight falls back within 9.' },
    { id: 'beacon', name: 'Signal beacon', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 60, block: 40 }, work: 240, hp: 500, band: 'village', tech: 'lanterns', needs: ['openSky'],
      light: { lvl: 2, r: 6, fuel: { k: 'wood', perDay: 4 } }, flags: ['light'], mods: [{ key: 'warn.all', op: 'add', value: 6 }], art: 'beacon', stage: '2',
      text: 'On a hill or a tower top: every raid is seen 6 hours sooner.' },
    // Stage 2.9: once a charter structure (structures/charter.js, removed); now any hold may build it.
    { id: 'keep', name: 'Keep', cat: 'defence', tags: ['defence'], kind: 'construct', size: [5, 5], cost: { block: 500 }, work: 1800, hp: 6000, band: 'hamlet', tech: 'supports',
      flags: ['shell'], art: 'struct.keep', stage: '3', text: 'A stone shell for the garrison and a last stand.' },
    // ---- C8.1 (EMBERCROWN-CITY.md 8.2 Lenses, append only; gated on POWER, dark until C8.8) ----
    { id: 'lenslantern', name: 'Lens lantern', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 6, glass: 2, lens: 1 }, work: 60, hp: 150, band: 'crownhold', tech: 'lenses',
      gate: 'POWER', light: { lvl: 2, r: 9, fuel: { k: 'candle', perDay: 1 } }, flags: ['light'], art: 'brazier', stage: '2',
      text: 'A lantern with a lens before the flame: light 2 within 9 tiles, and no fuel.' },
    // ---- C9.1 (EMBERCROWN-CITY.md 8.2 Siege engines, Field fortification; append only, gated on GEARWORK, dark until C9.7).
    // H's defence (C9.4) reads the SIEGE table below; icons stand in as art until D registers struct.<id> (C9.5). ----
    { id: 'stonethrower', name: 'Stonethrower', cat: 'defence', tags: ['defence'], kind: 'construct', size: [3, 3], cost: { wood: 120, 'ingot:iron': 20, gears: 2 }, work: 600, hp: 900, band: 'crownhold',
      tech: 'siegeengines', gate: 'GEARWORK', cap: 2, flags: ['tower', 'flammable'], art: 'tower', stage: '2',
      text: 'A great throwing arm and a counterweight: two crew hurl a stone block far beyond bowshot, and it breaks a crowd where it lands.' },
    { id: 'boltbattery', name: 'Bolt battery', cat: 'defence', tags: ['defence'], kind: 'construct', size: [2, 2], cost: { wood: 60, 'ingot:steel': 12, gears: 3 }, work: 500, hp: 700, band: 'crownhold',
      tech: 'siegeengines', gate: 'GEARWORK', cap: 2, flags: ['tower'], art: 'tower', stage: '2',
      text: 'Five heavy bows on one geared frame: two crew loose a fan of siege bolts at once.' },
    { id: 'earthwork', name: 'Earthwork', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { block: 2, wood: 2 }, work: 40, hp: 700, band: 'crownhold',
      tech: 'fieldworks', gate: 'GEARWORK', flags: ['wall'], art: 'wall', stage: '2',
      text: 'Packed earth faced with timber and stone: cheap to raise, and it soaks up a stone that would break a wall.' },
    { id: 'sallyport', name: 'Sally port', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { block: 20, 'ingot:iron': 8 }, work: 120, hp: 1200, band: 'crownhold',
      tech: 'fieldworks', gate: 'GEARWORK', flags: ['door', 'lockable'], art: 'lock', stage: '2',
      text: 'A narrow iron-bound door in the wall: a squad slips out to strike and back in, and a lever can lock it behind them.' },
    { id: 'murderhole', name: 'Murder hole', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { block: 10, 'ingot:iron': 2 }, work: 60, hp: 500, band: 'crownhold',
      tech: 'fieldworks', gate: 'GEARWORK', flags: ['linkable'], art: 'brazier', stage: '2',
      text: 'A slot in the floor over a gate passage: stones and hot sand fall on whoever stands below.' },
    // ---- v0.11 ARC: the one electric defence (js/game/defence/arctower.js; its current: js/data/modern.js ELECTRIC) ----
    { id: 'arctower', name: 'Arc tower', cat: 'defence', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { 'ingot:steel': 12, 'ingot:copper': 30, brass: 8, glass: 6 }, work: 900, hp: 500, band: 'crownhold',
      tech: 'arcworks', gate: 'MODERN', art: 'struct.arctower', stage: '2',
      text: 'A brass ball on a copper coil. It needs no crew: with current stored on its wire it strikes the nearest foe in sight and jumps on to two more.' },
  ],
};

/**
 * C9.1 (EMBERCROWN-CITY.md 8.2 Siege engines, Field fortification): engine and field-work numbers by structure id, read by
 * H's defence (C9.4: engine aim) and K's expeditions (C9.4: expedition strength).
 *   crew  people needed at the engine for it to fire (an engine with fewer, or with no `ammo` in reach, does not fire)
 *   ammo  the item it shoots, one per shot (`mat` narrows it)
 *   dmg / every / range / splash  damage per shot, ticks between shots, reach in tiles, radius of the blow in tiles
 *   expo  expedition strength a squad gains per engine it takes (crew go with it)
 *   drop  a murder hole's damage to each foe below when its linked lever or plate fires
 *   bulwark  a field work's weight in the Bulwark city type score and a stronghold's defence
 */
export const SIEGE = Object.freeze({
  stonethrower: Object.freeze({ crew: 2, ammo: Object.freeze({ k: 'block' }), dmg: 40, every: 240, range: 30, splash: 2, expo: 12 }),
  boltbattery: Object.freeze({ crew: 2, ammo: Object.freeze({ k: 'siegebolt' }), dmg: 18, every: 120, range: 20, splash: 0, expo: 8 }),
  murderhole: Object.freeze({ drop: 25, bulwark: 1 }),
  earthwork: Object.freeze({ bulwark: 1 }),
  sallyport: Object.freeze({ bulwark: 2 }),
  starbastion: Object.freeze({ bulwark: 20 }),
});
