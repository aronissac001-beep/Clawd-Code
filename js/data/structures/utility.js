// Structure defs (doc 7.1 schema; owner G). size [w, h] in tiles; cost is per tile for walls and
// floors, otherwise per structure; work is game minutes at speed 1.0 x the material work percent.
// art is a key in the art registry (D, js/engine/art/keys.js). stage: the build stage that
// introduces the def (schema STAGES; menus show availableIn(def, stage)).
// Stage 2 (7.8, Camp to Village; floodgate and ore track are Stage 3). The Hearth's `levels` are its
// upgrades to Hearth levels 2 and 3 (the costs of tiers.js hearthLevel; validate-data checks they
// match). Mechanisms (B, 7.8): a lever links up to 4 lockable gates, doors and linkable traps; a
// pressure plate fires its links when a hostile steps on it.
// Z2.9 (F27, ranks not unlocks): no row has a `tier` gate. `band` is the rank a row was written for (a
// content label for menus and tests, never read by a placement gate); a row is paced by its materials,
// its `tech` and, for furniture, its recipe's minSkill (js/data/recipes.js). A row that must wait for an
// arrival (a noble's rooms) would keep `tier` with the `arrival` flag; none does yet.
import { WINCH_ROWS } from './workshops.js';   // Z2.4: the winch and shaft (2.3)

export const DATA = {
  structure: [
    { id: 'hearth', name: 'The Hearth', cat: 'utility', kind: 'construct', size: [3, 3], hp: 3000, band: 'camp', claim: true, claimR: 14,
      light: { lvl: 3, r: 8, fuel: { k: 'wood', perDay: 10 } }, heat: 600, flags: ['start', 'unique', 'light'], art: 'struct.hearth', stage: '1a',
      levels: [
        { name: 'Banked', tech: 'masonry', cost: { block: 80, 'ingot:iron': 20 }, work: 600 },
        { name: 'Roaring', tech: 'steel', cost: { block: 120, 'ingot:steel': 30, 'ingot:silver': 20, cutgem: 2 }, work: 1200 },
      ],
      text: 'The heart of the hold: it claims land, lights the dark and fires on the Hollow at night. Bank it to reach Hamlet.' },
    { id: 'well', name: 'Well', cat: 'utility', tags: ['civic'], kind: 'construct', size: [1, 1], cost: { block: 20 }, work: 90, hp: 300, band: 'camp',
      needs: ['nearWater'], mods: [{ key: 'fire.fight', op: 'pct', value: 100, when: 'near' }], reach: { svc: 'water', r: 20 }, art: 'struct.well', stage: '2',
      text: 'Firefighters within 15 tiles on its level work twice as fast. On the surface it finds ground water; deeper, build it over water or on a seep.' },
    // ---- Stage 2 ----
    { id: 'waystone', name: 'Waystone', cat: 'utility', kind: 'furniture', size: [1, 1], band: 'camp', claim: true, claimR: 9, beauty: 2,
      mods: [{ key: 'claim.blight', op: 'pct', value: -40, when: 'near' }], art: 'beacon', stage: '2',
      text: 'Claims land within 9 tiles and cleanses blight. Carved at a mason; the rank limits how many stand.' },
    { id: 'grave', name: 'Grave', cat: 'utility', kind: 'construct', size: [1, 2], cost: { wood: 5 }, work: 60, band: 'camp', cap: 1, flags: ['grave'], art: 'skull', stage: '2',
      text: 'A buried colonist rests here and will not rise. Mourners visit.' },
    { id: 'burial', name: 'Burial zone', cat: 'utility', kind: 'zone', size: [1, 1], band: 'camp', flags: ['burial'], art: 'overlay.dump', stage: '2',
      text: 'Graves are dug here, and the dead laid in it do not rise as Husks.' },
    { id: 'sarcophagus', name: 'Sarcophagus', cat: 'utility', kind: 'furniture', size: [1, 2], band: 'hamlet', cap: 1, beauty: 3, flags: ['grave'], art: 'skull', stage: '2',
      text: 'A carved stone tomb: mourners take comfort from it.' },
    { id: 'bellows', name: 'Bellows', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, leather: 6 }, work: 40, hp: 80, band: 'hamlet', tech: 'smithing', needs: ['nearForge'],
      flags: ['flammable'], mods: [{ key: 'work.smith', op: 'pct', value: 20, when: 'adjacent' }], art: 'flame', stage: '2',
      text: 'Beside a forge or bloomery: smithing 20% faster there (40% with a water wheel in range).' },
    { id: 'headframe', name: 'Mine headframe', cat: 'utility', tags: ['deep'], kind: 'construct', size: [3, 3], cost: { wood: 100, block: 20 }, work: 300, hp: 600, band: 'hamlet', tech: 'supports', needs: ['tunnelMouth'],
      flags: ['storage', 'flammable'], store: { stacks: 6, cats: ['ore', 'fuel', 'stone', 'gems'] }, mods: [{ key: 'work.mine', op: 'pct', value: 10, when: 'near' }], art: 'pick', stage: '2',
      text: 'At a tunnel mouth: ore is hauled here, stone piles within 20 tiles count as stored, and miners within 20 work 10% faster.' },
    { id: 'crypt', name: 'Crypt', cat: 'utility', tags: ['deep'], kind: 'construct', size: [3, 3], cost: { block: 160 }, work: 600, hp: 1200, band: 'village', tech: 'masonry2', cap: 8, needs: ['underground'],
      flags: ['grave', 'shell'], art: 'skull', stage: '2', text: 'A stone vault under the hold for eight of the dead.' },
    { id: 'waterwheel', name: 'Water wheel', cat: 'utility', kind: 'construct', size: [2, 1], cost: { wood: 60, 'ingot:iron': 10 }, work: 200, hp: 400, band: 'village', tech: 'waterworks',
      needs: ['riverEdge'], flags: ['flammable'], mods: [{ key: 'work.bench', op: 'pct', value: 25, when: 'near' }], art: 'wheel', stage: '2',
      text: 'On a river edge: benches within 6 tiles work 25% faster (bellows, mill, loom).' },
    { id: 'lever', name: 'Lever', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 6, wood: 5 }, work: 40, hp: 100, band: 'village', tech: 'mechanisms',
      flags: ['lever'], art: 'lock', stage: '2', text: 'Opens, closes and locks up to 4 linked gates and doors from afar. A locked gate is a wall to hostiles until broken.' },
    { id: 'plate', name: 'Pressure plate', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 4, block: 4 }, work: 40, hp: 100, band: 'village', tech: 'mechanisms',
      flags: ['plate'], art: 'lock', stage: '2', text: 'When a hostile steps on it, its linked deadfalls, ember pits and gates fire.' },
    // ---- W0.3: the raising bridge (R3 2.8; world/fluids.js, world/mechanisms.js). Not 'floor'-flagged: a finished
    // floor def becomes the floor layer and its building is removed, and the bridge must stay a building to rise.
    // A lever holding it locked raises it (a wall to water and foes); closed or held open it lies lowered. ----
    { id: 'liftbridge', name: 'Raising bridge', cat: 'utility', kind: 'construct', size: [1, 3], cost: { wood: 30, block: 12, 'ingot:iron': 6 }, work: 150, hp: 500,
      band: 'village', tech: 'mechanisms', flags: ['lockable', 'liftbridge'], art: 'lock', stage: '2',
      text: 'Three tiles of deck across a channel. Lowered, folk walk over it and water runs under; a lever raises it into a wall that seals the channel against water and foes.' },
    // ---- Stage Z4: water engineering (world/pumps.js) ----
    { id: 'pump', name: 'Hand pump', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 10, wood: 10, 'ingot:iron': 6 }, work: 120, hp: 200, band: 'village', tech: 'waterworks',
      flags: ['pump', 'lockable'], art: 'struct.pump', stage: '2',
      text: 'Lifts water one level: it draws from the water under it and pours out on the side it faces. A hauler works it; a water wheel within 6 tiles turns it alone. A lever can lock it.' },
    ...WINCH_ROWS,
    // ---- W6.3 (EMBERCROWN-WORLD.md 5 P2 row 15, 6.3): air structures. The air sim (B js/game/world/air.js) reads the
    // flags: 'chimney' (no bench smoke in its 16 x 16 cell), 'vent' (-12 smoke, foul air and firedamp a step from its cell),
    // 'fan' (pushes its cell's air through open links). 'damplamp' is a sealed lamp: it lights, never ignites firedamp
    // (no heat and no fuel, so air.js counts no flame) and marks its cell for the firedamp readout (I). 'rod': a
    // lightning rod (B js/game/world/weather.js strikeCell). ----
    { id: 'chimney', name: 'Chimney', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 20 }, work: 90, hp: 500, band: 'camp', tech: 'masonry',
      needs: ['wallAdjacent'], flags: ['chimney'], art: 'tower', stage: '2',
      text: 'A flue against a workshop wall: the smoke of every forge, kiln and stove in its 16-tile block goes up it to the sky.' },
    { id: 'ventshaft', name: 'Vent shaft', cat: 'utility', tags: ['deep'], kind: 'construct', size: [1, 1], cost: { block: 10, wood: 10 }, work: 180, hp: 400, band: 'hamlet', tech: 'supports',
      flags: ['vent'], art: 'up', stage: '2',
      text: 'A lined channel to the sky: it draws smoke, foul air and firedamp out of its 16-tile block.' },
    { id: 'bellowsfan', name: 'Bellows fan', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 20, leather: 8, 'ingot:iron': 4 }, work: 120, hp: 150, band: 'village',
      tech: 'mechanisms', flags: ['fan', 'flammable'], art: 'wind', stage: '2',
      text: 'A great crank-worked bellows: it pushes the air of its block through open doors and passages into the next.' },
    { id: 'damplamp', name: 'Damp lamp', cat: 'utility', tags: ['deep'], kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 4, glass: 2 }, work: 60, hp: 100, band: 'hamlet', tech: 'supports',
      light: { lvl: 1, r: 2 }, flags: ['damplamp', 'light'], art: 'eye', stage: '2',
      text: 'A sealed safety lamp: its flame never touches the air, so firedamp cannot catch from it, and it burns red when firedamp gathers.' },
    { id: 'lightningrod', name: 'Lightning rod', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 10, block: 4 }, work: 90, hp: 300, band: 'hamlet',
      tech: 'smithing', needs: ['openSky'], flags: ['rod'], art: 'wx.storm', stage: '2',
      text: 'A tall iron rod grounded in the rock: lightning within 8 tiles strikes it, and nothing burns.' },
    // ---- C4.1 (EMBERCROWN-CITY.md 8.2, 8.3, append only): the Crown era's works. Systems read them by id: the aqueduct span,
    // cistern, channel gate, ditch and sluice (B fluids.js and plants.js, C4.2), the cesspit and sewer (B air.js, C4.3), the
    // crucible furnace, lime kiln and mortared wall (E bills.js, D art, C4.5). The channel gate and the sluice carry the
    // floodgate flag, so fluids.js already holds water at them until a lever opens them. The mortared wall comes after
    // walls.js in file order, so a stamp's wall (the first wall row) is unchanged. Icons stand in as art until D registers
    // struct.<id> (C4.5). ----
    { id: 'aqueduct', name: 'Aqueduct span', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 10, lime: 2 }, work: 120, hp: 800, band: 'hold', tech: 'aqueducts', flags: ['overair'],
      art: 'pillar', stage: '2', text: 'A stone channel on arches: water runs along it across a gap, where it would otherwise fall.' },
    { id: 'cistern', name: 'Cistern', cat: 'utility', kind: 'construct', size: [2, 2], cost: { block: 40, lime: 6 }, work: 240, hp: 1000, band: 'hold', tech: 'aqueducts',
      art: 'stone', stage: '2', text: 'A lined stone tank: it holds the water an aqueduct brings, for wells and the bathhouse.' },
    { id: 'channelgate', name: 'Channel gate', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 6, 'ingot:iron': 4 }, work: 60, hp: 600, band: 'hold', tech: 'aqueducts',
      flags: ['lockable', 'floodgate'], art: 'gate', stage: '2', text: 'An iron gate across a water channel: it holds the water back until a lever opens it.' },
    { id: 'ditch', name: 'Irrigation ditch', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 2 }, work: 45, hp: 200, band: 'hold', tech: 'irrigation',
      art: 'hoe', stage: '2', text: 'A shallow stone-lined ditch. A field within 3 tiles of a wet one yields a fifth more and does not wither in a drought.' },
    { id: 'sluice', name: 'Sluice', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 10, 'ingot:iron': 2 }, work: 45, hp: 300, band: 'hold', tech: 'irrigation',
      flags: ['lockable', 'floodgate', 'flammable'], art: 'gate', stage: '2', text: 'A wooden board in a ditch: it lets water into the ditches below it, or shuts them off.' },
    { id: 'cesspit', name: 'Cesspit', cat: 'utility', kind: 'construct', size: [2, 2], cost: { block: 20 }, work: 180, hp: 500, band: 'hold', tech: 'sanitation',
      beauty: -2, art: 'trash', stage: '2', text: 'A covered pit for the hold\'s waste: refuse under it fouls the air half as much.' },
    { id: 'sewer', name: 'Sewer channel', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 4, lime: 1 }, work: 60, hp: 600, band: 'hold', tech: 'sanitation',
      art: 'floor', stage: '2', text: 'A covered stone channel that carries waste away: foul air clears a little on its own tile and the four around it.' },
    { id: 'cruciblefurnace', name: 'Crucible furnace', cat: 'utility', tags: ['forge'], kind: 'construct', size: [2, 2], cost: { brick: 60, block: 20, 'ingot:steel': 10 }, work: 360, hp: 900,
      band: 'hold', tech: 'crucible', heat: 140, workbench: { workType: 'smith', autoBills: [{ recipe: 'make_cruciblesteel', mode: 'until', n: 20 }] }, art: 'flame', stage: '2',
      text: 'Steel sealed in clay pots with charcoal and fired for a day: it comes out as crucible steel.' },
    { id: 'limekiln', name: 'Lime kiln', cat: 'utility', kind: 'construct', size: [2, 2], cost: { block: 40, brick: 20 }, work: 180, hp: 600, band: 'hold', tech: 'lime',
      heat: 60, workbench: { workType: 'craft', autoBills: [{ recipe: 'burn_lime', mode: 'until', n: 30 }] }, art: 'flame', stage: '2', text: 'Burns limestone or chalk to quicklime for mortar.' },
    { id: 'mortarwall', name: 'Mortared wall', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 5, lime: 1 }, work: 30, hp: 450, band: 'hold', tech: 'lime',
      flags: ['wall', 'support'], art: 'wall', stage: '2', text: 'Stone blocks set in lime mortar: half again as strong as a plain wall of the same stone.' },
    // ---- C8.1 (EMBERCROWN-CITY.md 8.2, 8.4, append only): the Works era's drive parts, gated on POWER (dark until C8.8).
    // B's world/power.js (C8.2) joins them into networks by the POWER table below; E (C8.3) reads a consumer's share. Icons
    // stand in as art until D registers struct.<id> (C8.6). ----
    { id: 'axle', name: 'Axle', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 10, 'ingot:iron': 2 }, work: 40, hp: 200, band: 'crownhold', tech: 'axles', gate: 'POWER',
      flags: ['flammable'], art: 'wheel', stage: '2', text: 'A turning shaft: it carries the drive in a straight line to the next part.' },
    { id: 'gearbox', name: 'Gearbox', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 10, 'ingot:iron': 6 }, work: 90, hp: 300, band: 'crownhold', tech: 'axles', gate: 'POWER',
      art: 'wheel', stage: '2', text: 'Meshed gears in a frame: the drive turns a corner here, or climbs to the level above or below.' },
    { id: 'treadwheel', name: 'Treadwheel', cat: 'utility', kind: 'construct', size: [2, 2], cost: { wood: 60, 'ingot:iron': 4 }, work: 180, hp: 300, band: 'crownhold', tech: 'treadwheel', gate: 'POWER',
      workbench: { workType: 'haul', workplace: true }, flags: ['flammable'], art: 'wheel', stage: '2', text: 'A great wheel a worker or an ox walks inside: it turns the drive while someone walks it.' },
    { id: 'triphammer', name: 'Trip hammer', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, 'ingot:iron': 12 }, work: 120, hp: 400, band: 'crownhold', tech: 'triphammer', gate: 'POWER',
      needs: ['nearForge'], art: 'hammer', stage: '2', text: 'Beside a forge: a cam on the drive lifts a heavy hammer and drops it, and the smith works a third faster.' },
    { id: 'poweredbellows', name: 'Powered bellows', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, leather: 8, 'ingot:iron': 4 }, work: 90, hp: 150, band: 'crownhold',
      tech: 'triphammer', gate: 'POWER', needs: ['nearForge'], flags: ['flammable'], art: 'flame', stage: '2',
      text: 'Bellows worked by the drive instead of an arm: the forge beside it burns hotter all day.' },
    { id: 'powersaw', name: 'Powered saw', cat: 'utility', kind: 'construct', size: [2, 1], cost: { wood: 30, 'ingot:iron': 10 }, work: 120, hp: 250, band: 'crownhold', tech: 'sawmill', gate: 'POWER',
      flags: ['flammable'], art: 'axe', stage: '2', text: 'A toothed blade on the drive: a carpenter\'s bench beside it cuts its timber twice as fast.' },
  ],
};

/**
 * C8.1 (EMBERCROWN-CITY.md 8.4): the power drive by structure id, read by B's world/power.js (C8.2) and E's consumers (C8.3).
 *   make  power a source gives at full turn (the water wheel scales with flow, the windmill with the climate's wind)
 *   use   power a consumer needs to run at full speed (overload slows every consumer of a network pro rata)
 *   pct   a consumer's speed bonus at full power to the benches it serves (`serves`: bench ids beside it, or itself)
 *   carry a carrier: an axle runs straight, a gearbox turns and joins levels
 * Steam (the boiler, 40), the hoist (10) and the cart winch (8) are Gearwork rows (C9.1). The 25 % "benches within 6 tiles
 * of a wheel" rule stays for any bench that is not in a network (8.4 old saves).
 */
export const POWER = Object.freeze({
  waterwheel: Object.freeze({ make: 10 }),
  windmill: Object.freeze({ make: 6 }),
  treadwheel: Object.freeze({ make: 4 }),
  axle: Object.freeze({ carry: 'line' }),
  gearbox: Object.freeze({ carry: 'box' }),
  triphammer: Object.freeze({ use: 8, pct: 30, serves: Object.freeze(['forge', 'bloomery', 'greatforge', 'cruciblefurnace']) }),
  poweredbellows: Object.freeze({ use: 4, pct: 20, serves: Object.freeze(['forge', 'bloomery', 'greatforge', 'cruciblefurnace']) }),
  millstonedrive: Object.freeze({ use: 6, pct: 100, serves: Object.freeze(['millstonedrive']) }),
  powersaw: Object.freeze({ use: 6, pct: 100, serves: Object.freeze(['carpenter']) }),
  pump: Object.freeze({ use: 5 }),
  triphammermill: Object.freeze({ use: 8, pct: 30, serves: Object.freeze(['triphammermill']) }),
  millrace: Object.freeze({ make: 10 }),
  printinghouse: Object.freeze({ use: 6, pct: 50, serves: Object.freeze(['printinghouse']) }),
});
