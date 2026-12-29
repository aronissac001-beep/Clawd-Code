// Structure defs (doc 7.1 schema; owner G). size [w, h] in tiles; cost is per tile for walls and
// floors, otherwise per structure; work is game minutes at speed 1.0 x the material work percent.
// art is a key in the art registry (D, js/engine/art/keys.js). stage: the build stage that
// introduces the def (schema STAGES; menus show availableIn(def, stage)).
// Stage 2 (7.8, Camp to Village; floodgate and ore track are Stage 3). Mechanisms (B, 7.8): a lever links up to 4 lockable gates, doors and linkable traps; a
// pressure plate fires its links when a hostile steps on it.
// Z2.9 (F27, ranks not unlocks): no row has a `tier` gate. `band` is the rank a row was written for (a
// content label for menus and tests, never read by a placement gate); a row is paced by its materials,
// its `tech` and, for furniture, its recipe's minSkill (js/data/recipes.js). A row that must wait for an
// arrival (a noble's rooms) would keep `tier` with the `arrival` flag; none does yet.
import { DATA as WORKSHOPS, WINCH_ROWS } from './workshops.js';   // Z2.4: the winch and shaft (2.3)

export const DATA = {
  structure: [
    // v0.6.2: there is no Hearth. The row keeps its id (old saves' Hearths load as one, colony/centre.js migrateHearth;
    // the art key stays) and is an ordinary large fire a player may build: warmth and light, wood for fuel.
    { id: 'hearth', name: 'Great fire', cat: 'utility', kind: 'construct', size: [3, 3], cost: { wood: 50 }, work: 120, hp: 600, band: 'camp',
      light: { lvl: 3, r: 8, fuel: { k: 'wood', perDay: 8 } }, heat: 600, flags: ['light'], art: 'struct.hearth', stage: '1b',
      text: 'A ring of stones round a big fire: warmth and light for a wide yard. Burns 8 wood a day.' },
    { id: 'well', name: 'Well', cat: 'utility', tags: ['civic'], kind: 'construct', size: [1, 1], cost: { block: 20 }, work: 90, hp: 300, band: 'camp',
      needs: ['nearWater'], reach: { svc: 'water', r: 20 }, art: 'struct.well', stage: '2',
      text: 'Firefighters within 15 tiles on its level work twice as fast. On the surface it finds ground water; deeper, build it over water or on a seep.' },
    // ---- Stage 2 ----
    { id: 'waystone', name: 'Waystone', cat: 'utility', kind: 'furniture', size: [1, 1], band: 'camp', claim: true, claimR: 9, beauty: 2,
      art: 'beacon', stage: '2',
      text: 'Claims land within 9 tiles and cleanses blight. Carved at a mason; the rank limits how many stand.' },
    { id: 'grave', name: 'Grave', cat: 'utility', kind: 'construct', size: [1, 2], cost: { wood: 5 }, work: 60, band: 'camp', cap: 1, flags: ['grave'], art: 'skull', stage: '2',
      text: 'One of the dead rests here, and those who mourn them come to visit.' },
    { id: 'burial', name: 'Burial zone', cat: 'utility', kind: 'zone', size: [1, 1], band: 'camp', flags: ['burial'], art: 'overlay.dump', stage: '2',
      text: 'Graves are dug here, and the dead laid in it rest in peace.' },
    { id: 'sarcophagus', name: 'Sarcophagus', cat: 'utility', kind: 'furniture', size: [1, 2], band: 'hamlet', cap: 1, beauty: 3, flags: ['grave'], art: 'skull', stage: '2',
      text: 'A carved stone tomb: mourners take comfort from it.' },
    { id: 'burialurn', name: 'Burial urn', cat: 'utility', kind: 'furniture', size: [1, 1], band: 'hamlet', cap: 1, beauty: 2, flags: ['grave'], art: 'struct.burialurn', stage: '3',
      text: 'The ashes of one of the dead, in a glazed urn: a third of the room a sarcophagus takes. Made at a potter\'s wheel or a kiln with a Glazing kiln beside it.' },
    { id: 'bellows', name: 'Bellows', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, leather: 6 }, work: 40, hp: 80, band: 'hamlet', tech: 'smithing', needs: ['nearForge'],
      flags: ['flammable'], mods: [{ key: 'work.smith', op: 'pct', value: 20, when: 'adjacent' }], art: 'flame', stage: '2',
      text: 'Beside a forge or bloomery: smithing 20% faster there.' },
    { id: 'headframe', name: 'Mine headframe', cat: 'utility', tags: ['deep'], kind: 'construct', size: [3, 3], cost: { wood: 100, block: 20 }, work: 300, hp: 600, band: 'hamlet', tech: 'supports', needs: ['tunnelMouth'],
      flags: ['storage', 'flammable'], store: { stacks: 6, cats: ['ore', 'fuel', 'stone', 'gems'] }, mods: [{ key: 'work.mine', op: 'pct', value: 10, when: 'near' }], art: 'pick', stage: '2',
      text: 'At a tunnel mouth: it stores six stacks of ore and stone, and miners within 20 tiles work 10% faster.' },
    { id: 'crypt', name: 'Crypt', cat: 'utility', tags: ['deep'], kind: 'construct', size: [3, 3], cost: { block: 160 }, work: 600, hp: 1200, band: 'village', tech: 'masonry2', cap: 8, needs: ['underground'],
      flags: ['grave', 'shell'], art: 'skull', stage: '2', text: 'A stone vault under the hold for eight of the dead.' },
    { id: 'waterwheel', name: 'Water wheel', cat: 'utility', kind: 'construct', size: [2, 1], cost: { wood: 60, 'ingot:iron': 10 }, work: 200, hp: 400, band: 'village', tech: 'waterworks',
      needs: ['riverEdge'], flags: ['flammable'], art: 'wheel', stage: '2',
      text: 'Beside water: benches within 6 tiles work 25% faster (bellows, mill, loom).' },
    { id: 'lever', name: 'Lever', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 8, block: 1 }, work: 40, hp: 100, band: 'camp', tech: 'simplemachines',
      flags: ['lever'], art: 'lock', stage: '2', text: 'Works two gates or machines from afar: open, shut or barred, running or still. Four with Mechanisms, eight with Linkage.' },
    { id: 'plate', name: 'Pressure plate', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 4, block: 4, 'ingot:iron': 1 }, work: 40, hp: 100, band: 'village', tech: 'mechanisms',
      flags: ['plate', 'step'], art: 'lock', stage: '2', text: 'When a foe steps on it, its gates lock, its deadfalls drop and its bells ring.' },
    // ---- W0.3: the raising bridge (R3 2.8; world/fluids.js, world/mechanisms.js). Not 'floor'-flagged: a finished
    // floor def becomes the floor layer and its building is removed, and the bridge must stay a building to rise.
    // A lever holding it locked raises it (a wall to water and foes); closed or held open it lies lowered. ----
    { id: 'liftbridge', name: 'Raising bridge', cat: 'utility', kind: 'construct', size: [1, 3], cost: { wood: 30, block: 12, 'ingot:iron': 6 }, work: 150, hp: 500,
      band: 'village', tech: 'mechanisms', flags: ['lockable', 'liftbridge'], art: 'lock', stage: '2',
      text: 'Three tiles of deck across a channel. Lowered, folk walk over it and water runs under; a lever raises it into a wall that seals the channel against water and foes.' },
    // ---- Stage Z4: water engineering (world/pumps.js) ----
    // v0.10.2: the first pump is a wooden one; it fills a pipe, or lifts water one level as it always did
    { id: 'pump', name: 'Hand pump', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 24, block: 6 }, work: 120, hp: 200, band: 'camp', tech: 'simplemachines',
      flags: ['pump', 'lockable'], art: 'struct.pump', stage: '2',
      text: 'Fills a pipe with water from under it, beside it or from a well beside it. With no pipe it lifts water one level and pours it out in front. A hauler works it, or a shaft or a water wheel within 6 tiles turns it alone.' },
    ...WINCH_ROWS,
    // ---- WATER track (js/game/world/mist.js; art js/engine/art/water.js): fountains run on water from a pump, a channel or a source and make mist ----
    { id: 'spraybasin', name: 'Spray basin', cat: 'utility', tags: ['civic'], kind: 'construct', size: [1, 1], cost: { block: 24 }, work: 150, hp: 300, band: 'village', tech: 'waterworks',
      beauty: 6, art: 'struct.spraybasin', stage: '2',
      text: 'A carved basin that plays when water reaches it: build it over water or let a pump pour into it. Its mist cools folk nearby and damps fires.' },
    { id: 'tieredfountain', name: 'Tiered fountain', cat: 'utility', tags: ['civic'], kind: 'construct', size: [2, 2], cost: { block: 60, 'ingot:copper': 4 }, work: 320, hp: 600, band: 'village', tech: 'waterworks',
      beauty: 14, art: 'struct.tieredfountain', stage: '2',
      text: 'A tiered courtyard fountain. Fed by a pump or a channel, it throws a wide cool mist that folk love to stand in.' },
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
      text: 'A great bellows: it clears smoke and bad air from its room. On a shaft with full power it clears twice as much. A lever or sensor can stop it.' },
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
      art: 'hoe', stage: '2', text: 'A shallow stone-lined ditch: water let in at one end runs along all the joined ditches and stays between the banks. A field within 3 tiles of a wet one yields a quarter more and does not wither in a drought.' },
    { id: 'sluice', name: 'Sluice', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 10, 'ingot:iron': 2 }, work: 45, hp: 300, band: 'hold', tech: 'irrigation',
      flags: ['lockable', 'floodgate', 'flammable'], art: 'gate', stage: '2', text: 'A wooden board in a ditch: it lets water into the ditches below it, or shuts them off.' },
    { id: 'cesspit', name: 'Cesspit', cat: 'utility', kind: 'construct', size: [2, 2], cost: { block: 20 }, work: 180, hp: 500, band: 'hold', tech: 'sanitation',
      beauty: -2, art: 'trash', stage: '2', text: 'A covered pit for the hold\'s waste: refuse in the same room fouls the air half as much.' },
    { id: 'sewer', name: 'Sewer channel', cat: 'utility', kind: 'construct', size: [1, 1], cost: { block: 4, lime: 1 }, work: 60, hp: 600, band: 'hold', tech: 'sanitation',
      art: 'floor', stage: '2', text: 'A covered stone channel that carries waste away. It clears the stale air of the room it is in, a little every hour.' },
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
    { id: 'axle', name: 'Axle', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 8 }, work: 40, hp: 200, band: 'camp', tech: 'simplemachines', gate: 'POWER',
      flags: ['flammable'], art: 'wheel', stage: '2', text: 'A wooden shaft: it carries the turn of a wheel in a straight line to the next part. Wood carries 12 power; Learn Axles and gears to carry more.' },
    { id: 'gearbox', name: 'Gearbox', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 14, block: 2 }, work: 90, hp: 300, band: 'camp', tech: 'simplemachines', gate: 'POWER',
      art: 'wheel', stage: '2', text: 'Wooden gears in a frame: the shaft turns a corner here, or climbs to the level above or below.' },
    { id: 'treadwheel', name: 'Treadwheel', cat: 'utility', kind: 'construct', size: [2, 2], cost: { wood: 60, block: 4 }, work: 180, hp: 300, band: 'camp', tech: 'simplemachines', gate: 'POWER',
      workbench: { workType: 'haul', workplace: true }, flags: ['flammable'], art: 'wheel', stage: '2', text: 'A great wheel one worker walks inside. A hauler walks it whenever something on its shaft needs power.' },
    { id: 'triphammer', name: 'Trip hammer', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, 'ingot:iron': 12 }, work: 120, hp: 400, band: 'crownhold', tech: 'triphammer', gate: 'POWER',
      needs: ['nearForge'], art: 'hammer', stage: '2', text: 'Beside a forge: a cam on the drive lifts a heavy hammer and drops it, and the smith works a third faster.' },
    { id: 'poweredbellows', name: 'Powered bellows', cat: 'utility', tags: ['forge'], kind: 'construct', size: [1, 1], cost: { wood: 20, leather: 8, 'ingot:iron': 4 }, work: 90, hp: 150, band: 'crownhold',
      tech: 'triphammer', gate: 'POWER', needs: ['nearForge'], flags: ['flammable'], art: 'flame', stage: '2',
      text: 'Bellows worked by the drive instead of an arm: the forge beside it burns hotter all day.' },
    { id: 'powersaw', name: 'Powered saw', cat: 'utility', kind: 'construct', size: [2, 1], cost: { wood: 30, 'ingot:iron': 10 }, work: 120, hp: 250, band: 'crownhold', tech: 'sawmill', gate: 'POWER',
      flags: ['flammable'], art: 'axe', stage: '2', text: 'A toothed blade on the drive: a carpenter\'s bench beside it cuts its timber twice as fast.' },
    // ---- C9.1 (EMBERCROWN-CITY.md 8.2, 8.4, 8.5, append only): the Gearwork era's machines, gated on GEARWORK (dark until C9.7).
    // B's world/mechanisms.js (C9.2) reads the LINK table below, world/power.js and fluids.js (C9.3b) the boiler and the
    // screw pump, E's haul.js and carts.js (C9.3a) the hoist and the cart winch. Icons stand in as art until C9.5. ----
    { id: 'rodline', name: 'Rod line', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 2 }, work: 20, hp: 150, band: 'crownhold', tech: 'linkage', gate: 'GEARWORK',
      art: 'lock', stage: '2', text: 'Iron rods on pivots: a lever\'s pull runs along them to gates and traps far away. It carries a signal, not power.' },
    { id: 'repeater', name: 'Repeater', cat: 'utility', kind: 'construct', size: [1, 1], cost: { gears: 1, 'ingot:iron': 4 }, work: 60, hp: 150, band: 'crownhold', tech: 'linkage', gate: 'GEARWORK',
      art: 'lock', stage: '2', text: 'A wound spring and a catch: it pulls its linked gates and traps again and again, at the hours set on it.' },
    { id: 'counter', name: 'Counter', cat: 'utility', kind: 'construct', size: [1, 1], cost: { gears: 1, 'ingot:iron': 2 }, work: 60, hp: 150, band: 'crownhold', tech: 'linkage', gate: 'GEARWORK',
      art: 'lock', stage: '2', text: 'A toothed wheel that counts each press of its plates: at the number set on it, it pulls its links and starts again.' },
    { id: 'waterclock', name: 'Water clock', cat: 'utility', kind: 'construct', size: [1, 2], cost: { block: 20, brass: 4, gears: 1 }, work: 120, hp: 300, band: 'crownhold', tech: 'linkage', gate: 'GEARWORK',
      needs: ['nearWater'], art: 'struct.waterclock', stage: '2', text: 'A vessel that fills drop by drop and tips at its hour: it pulls its links on time, while water runs into it.' },
    { id: 'hoist', name: 'Powered hoist', cat: 'utility', kind: 'construct', size: [2, 2], cost: { wood: 40, 'ingot:iron': 20, gears: 2 }, work: 300, hp: 500, band: 'crownhold', tech: 'hoists', gate: 'GEARWORK',
      art: 'wheel', stage: '2', text: 'A cage on chains and the drive to lift it: ten stacks at a time to the level above or below. Without power it stands still.' },
    { id: 'cartwinch', name: 'Cart winch', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 20, 'ingot:iron': 10, gears: 1 }, work: 120, hp: 300, band: 'crownhold', tech: 'cartways', gate: 'GEARWORK',
      art: 'wheel', stage: '2', text: 'At the end of a cart track: the drive hauls the loaded carts along it with no one pushing. Without power it stands still.' },
    { id: 'boiler', name: 'Boiler', cat: 'utility', kind: 'construct', size: [2, 2], cost: { brick: 40, 'ingot:iron': 30, gears: 2 }, work: 480, hp: 800, band: 'crownhold', tech: 'steam', gate: 'GEARWORK',
      heat: 120, workbench: { workType: 'haul', workplace: true }, art: 'flame', stage: '2',
      text: 'An iron drum over a firebox: fuel and water each hour turn the drive four times as hard as a water wheel. Leave it untended and it bursts.' },
    { id: 'screwpump', name: 'Screw pump', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 20, 'ingot:iron': 10, gears: 1 }, work: 150, hp: 300, band: 'crownhold', tech: 'pumpworks', gate: 'GEARWORK',
      flags: ['pump', 'lockable'], art: 'struct.screwpump', stage: '2',
      text: 'A great screw in a tube, turned by the drive: it lifts water one level, and a stack of them lifts it as many levels as there are pumps.' },
    { id: 'emberfurnace', name: 'Ember furnace', cat: 'utility', tags: ['forge', 'deep'], kind: 'construct', size: [2, 2], cost: { block: 60, 'ingot:cruciblesteel': 10 }, work: 600, hp: 1500, band: 'crownhold',
      tech: 'emberforge', gate: 'GEARWORK', needs: ['underground'], heat: 220, workbench: { workType: 'smith', autoBills: [{ recipe: 'make_emberiron', mode: 'until', n: 10 }] }, art: 'flame', stage: '2',
      text: 'A furnace built into the hot rock of the Ember Layer: it smelts ember-iron, and the air around it scorches.' },
    // ---- v0.10.1 MEC: the timber gate and the sensors (SENSOR below; world/sensors.js) ----
    { id: 'woodgate', name: 'Timber gate', cat: 'utility', tags: ['defence'], kind: 'construct', size: [2, 1], cost: { wood: 30 }, work: 60, hp: 300, band: 'camp', tech: 'simplemachines',
      flags: ['door', 'lockable', 'flammable'], art: 'gate', stage: '2', text: 'A wide wooden gate. Your people walk through; a lever can hold it open, shut it or bar it.' },
    { id: 'watergauge', name: 'Water gauge', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 8, block: 2, 'ingot:iron': 1 }, work: 50, hp: 100, band: 'village', tech: 'mechanisms',
      art: 'lock', stage: '2', text: 'A float on a chain. It feels how deep the water beside it is, and works what you link to it: a bell, a pump, a floodgate.' },
    { id: 'foehorn', name: 'Listening horn', cat: 'utility', tags: ['defence'], kind: 'construct', size: [1, 1], cost: { wood: 8, block: 2, 'ingot:iron': 1 }, work: 50, hp: 100, band: 'village', tech: 'mechanisms',
      art: 'alert', stage: '2', text: 'A great ear to the ground. It hears a foe come near on its level, and works what you link to it: a gate, a bell, a bridge.' },
    { id: 'airgauge', name: 'Air gauge', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 6, glass: 2, 'ingot:iron': 1 }, work: 60, hp: 80, band: 'village', tech: 'lanterns',
      art: 'wind', stage: '2', text: 'A small flame behind glass that sinks in smoke, damp and foul air. It works what you link to it: a bellows fan, a bell.' },
    { id: 'heatgauge', name: 'Heat gauge', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 4, brass: 2 }, work: 60, hp: 100, band: 'crownhold', tech: 'brass',
      art: 'flame', stage: '2', text: 'A brass strip that bends with the heat. It feels how warm it is, and works what you link to it: a bell, a fan, a gate.' },
    // ---- v0.10.2 PIPE: pipes and steam (world/pipes.js; what a pipe holds and stands: js/data/flow3.js). A 'pipe' row is a layer: its plan holds no tile ----
    { id: 'pipe', name: 'Pipe', cat: 'utility', kind: 'construct', size: [1, 1], costByMat: [{ cat: 'wood', n: 1 }, { cat: 'ingots', n: 1 }], work: 12, hp: 60, band: 'camp', tech: 'simplemachines', gate: 'FLOW3',
      flags: ['pipe'], art: 'struct.pipe', stage: '2', text: 'Carries water, steam or air under floors and through walls, one thing at a time. Wood is for water and air, copper for steam, iron for high pressure.' },
    { id: 'pipelag', name: 'Pipe wrapping', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 1 }, work: 8, hp: 60, band: 'camp', tech: 'simplemachines', gate: 'FLOW3',
      flags: ['pipe'], art: 'struct.pipe', stage: '2', text: 'Bark and straw bound round a pipe outdoors, so it does not freeze in deep cold.' },
    { id: 'tank', name: 'Tank', cat: 'utility', kind: 'construct', size: [2, 2], cost: { wood: 40, block: 4 }, work: 120, hp: 300, band: 'camp', tech: 'simplemachines', gate: 'FLOW3',
      art: 'struct.tank', stage: '2', text: 'Holds as much as 80 tiles of pipe. Firefighters within 15 tiles fill their buckets at a tank of water.' },
    { id: 'grille', name: 'Pipe grille', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 6 }, work: 30, hp: 80, band: 'camp', tech: 'simplemachines', gate: 'FLOW3',
      flags: ['step'], art: 'struct.grille', stage: '2', text: 'The open end of a pipe. It takes in water, smoke or stale air where it stands, or lets it out. With water it wets the fields within 3 tiles.' },
    { id: 'valve', name: 'Valve', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:copper': 2 }, work: 40, hp: 100, band: 'village', tech: 'waterworks', gate: 'FLOW3',
      flags: ['step'], art: 'struct.valve', stage: '2', text: 'Shuts a pipe, by hand or by a lever or sensor. Set to open by itself, it lets out what is over the pressure you choose, so the pipe never bursts.' },
    { id: 'pressuregauge', name: 'Pressure gauge', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 4, 'ingot:copper': 2 }, work: 50, hp: 100, band: 'village', tech: 'waterworks', gate: 'FLOW3',
      flags: ['step'], art: 'struct.pressuregauge', stage: '2', text: 'A dial on a pipe. It reads how near the pipe beside it is to bursting, and works what you link to it: a bell, a valve, a pump.' },
    { id: 'radiator', name: 'Radiator', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:iron': 8 }, work: 80, hp: 200, band: 'crownhold', tech: 'steam', gate: 'FLOW3',
      heat: 160, flags: ['noflame'], art: 'struct.radiator', stage: '2', text: 'Steam from a pipe warms the room, with no flame and no smoke.' },
    { id: 'steamengine', name: 'Steam engine', cat: 'utility', kind: 'construct', size: [2, 2], cost: { 'ingot:iron': 30, brass: 4, gears: 2 }, work: 480, hp: 600, band: 'crownhold', tech: 'steam', gate: 'FLOW3',
      art: 'struct.steamengine', stage: '2', text: 'Steam from a pipe turns the shaft beside it, four times as hard as a water wheel, wherever you need it. It uses only what the shaft takes.' },
    // ---- v0.11 ELEC: current (world/current.js; numbers in js/data/modern.js) ----
    { id: 'dynamo', name: 'Dynamo', cat: 'utility', kind: 'construct', size: [2, 2], cost: { 'ingot:copper': 16, 'ingot:iron': 12, brass: 4, gears: 1 }, work: 360, hp: 500, band: 'crownhold', tech: 'electricity', gate: 'MODERN',
      art: 'struct.dynamo', stage: '2', text: 'Copper coils on a shaft: whatever turns the shaft makes current. Tap it, then another machine, and the wire is laid.' },
    { id: 'accumulator', name: 'Accumulator', cat: 'utility', kind: 'construct', size: [1, 1], cost: { glass: 6, 'ingot:copper': 6, brass: 1 }, work: 120, hp: 150, band: 'crownhold', tech: 'electricity', gate: 'MODERN',
      art: 'struct.accumulator', stage: '2', text: 'Glass jars of copper plates. It keeps the current nobody needs now and gives it back when there is too little.' },
    // ---- v0.11 AUTO: the control desk (world/control.js; what a rule may ask and do: js/data/control.js) ----
    { id: 'controldesk', name: 'Control desk', cat: 'utility', kind: 'construct', size: [1, 1], cost: { wood: 10, 'ingot:copper': 6, brass: 4, gears: 2, glass: 2 }, work: 300, hp: 200, band: 'crownhold', tech: 'automatic', gate: 'MODERN',
      art: 'struct.controldesk', stage: '2', text: 'Dials, small lamps and a row of brass switches. It keeps your rules: when this happens, do that, for every machine within 30 tiles or on its wire.' },
    // ---- v0.11 COLD: heat, cold, light and clean air (world/climate.js; numbers in js/data/climate.js) ----
    { id: 'heater', name: 'Electric heater', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:copper': 6, 'ingot:iron': 4, brass: 2 }, work: 120, hp: 150, band: 'crownhold', tech: 'refrigeration', gate: 'MODERN',
      art: 'struct.heater', stage: '2', text: 'Copper coils in a brass grille. Set a number and it keeps its room that warm, with no smoke and no flame, so it may stand by a bed.' },
    { id: 'chiller', name: 'Chiller', cat: 'utility', kind: 'construct', size: [1, 1], cost: { 'ingot:copper': 10, 'ingot:iron': 6, brass: 3, gears: 1 }, work: 240, hp: 300, band: 'crownhold', tech: 'refrigeration', gate: 'MODERN',
      flags: ['wall', 'support'], art: 'struct.chiller', stage: '2', text: 'Set it in the wall of a store: it cools the room on one side to the number you set and gives the heat off on the other. Needs a canister of coolant each season.' },
    { id: 'growlamp', name: 'Grow lamp', cat: 'utility', kind: 'construct', size: [1, 1], cost: { glass: 4, 'ingot:copper': 3, brass: 1 }, work: 100, hp: 60, band: 'crownhold', tech: 'growlamps', gate: 'MODERN',
      flags: ['step'], art: 'struct.growlamp', stage: '2', text: 'Hangs over a field: grow zones and planter boxes within 3 tiles grow underground and all winter, if it is warm enough. People walk under it.' },
    { id: 'compressor', name: 'Compressor', cat: 'utility', kind: 'construct', size: [2, 1], cost: { 'ingot:iron': 14, 'ingot:copper': 4, brass: 4, gears: 1 }, work: 300, hp: 400, band: 'crownhold', tech: 'compressedair', gate: 'MODERN',
      art: 'struct.compressor', stage: '2', text: 'Keeps the air clean where it stands and, through a pipe, wherever a pipe grille opens. Miners within 12 tiles of it dig a third faster.' },
    // ---- v0.11 CHEM: the sprayer (colony/chemistry.js; numbers in js/data/alchemy.js CHEM) ----
    { id: 'sprayer', name: 'Sprayer', cat: 'utility', kind: 'construct', size: [1, 1], cost: { brass: 4, 'ingot:copper': 2, vials: 1 }, work: 120, hp: 100, band: 'crownhold', tech: 'chemistry', gate: 'MODERN',
      needs: ['wallAdjacent'], flags: ['step'], art: 'struct.sprayer', stage: '2', text: 'A brass nozzle on the wall with a canister behind it. It sprays any mixture into its room when you, a lever, a sensor or a control desk says so.' },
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
  // C9.1 (8.4, Gearwork, gated GEARWORK): the boiler makes 40 only while fed (`fuel` per hour, `water` per hour; C9.3b),
  // the hoist and the cart winch do nothing unpowered (C9.3a), and a screw pump lifts one level per pump (C9.3b).
  boiler: Object.freeze({ make: 40, fuel: 1, water: 1 }),
  hoist: Object.freeze({ use: 10 }),
  cartwinch: Object.freeze({ use: 8 }),
  screwpump: Object.freeze({ use: 5 }),
  steamengine: Object.freeze({ make: 40 }),   // v0.10.2 PIPE: at full steam (js/data/flow3.js PIPE.engine units a step)
  bellowsfan: Object.freeze({ use: 3 }),   // v0.10.1: on a shaft it clears twice as much (MECH2_BAL.fanPct); alone it is cranked by hand
  // ---- v0.11 ELEC: what a dynamo takes from its shaft; nothing while no machine on its wire wants current (world/current.js) ----
  dynamo: Object.freeze({ use: 30 }),
});

/**
 * C9.1 (EMBERCROWN-CITY.md 8.5): automation by structure id, read by B's world/mechanisms.js (C9.2). The structure schema has
 * no `link` field, so the 8.5 `link: { in, out, delay }` lives here, as POWER does for the drive.
 *   in     what fires it: 'lever' (a pulled lever or a signal on a rod line), 'plate' (a press), 'hours' (a timer)
 *   out    how many targets it may drive (a lever with Linkage drives up to 8)
 *   delay  ticks from its input to its pulse
 *   carry  a rod line carries a signal to the next part (no power)
 *   count  a counter fires on every Nth press (default; the player sets it)
 *   every  a timer's default period in game hours (the player sets it); `water` a water clock runs only with water in reach
 */
export const LINK = Object.freeze({
  lever: Object.freeze({ in: 'lever', out: 8, base: 4, tech: 'linkage', delay: 0 }),   // 8 targets once Linkage is known, else the old 4
  rodline: Object.freeze({ carry: 'signal', delay: 0 }),
  repeater: Object.freeze({ in: 'hours', out: 8, delay: 0, every: 6 }),
  counter: Object.freeze({ in: 'plate', out: 8, delay: 0, count: 5 }),
  waterclock: Object.freeze({ in: 'hours', out: 8, delay: 0, every: 12, water: true }),
});

// ---- v0.10.1 MEC (docs/SYSTEMS-V10.md stage 2; read by js/game/world/sensors.js, js/ui/mechui.js) ----
/**
 * The sensors, by structure id. A sensor is a source like a plate: it holds what is linked to it one way while its condition is
 * true and lets go when it is not.
 *   senses  'water' depth 0-7 beside it | 'heat' degrees C | 'air' the worst of smoke, damp, foul air and gas, 0-100 |
 *           'foe' tiles to the nearest foe on its level (dir 'above' means one is within `at` tiles, 'below' that none is) |
 *           'pressure' percent of what the pipe on its tile or beside it can stand
 *   min, max, step, def    the threshold the player sets; dir the side it starts on; act what its targets do at first
 *   band    the dead band: once on, the reading must fall back this far before it lets go
 * A new sensor is a row here and a reader in sensors.js READ; nothing else changes.
 */
const sen = (id, o) => Object.freeze({ id, ...o });
export const SENSOR = Object.freeze({
  watergauge: sen('watergauge', { senses: 'water', unit: 'depth', min: 1, max: 6, step: 1, def: 3, dir: 'above', act: 'run', band: 1, lo: 0, hi: 7 }),
  foehorn: sen('foehorn', { senses: 'foe', unit: 'tiles', min: 2, max: 14, step: 1, def: 8, dir: 'above', act: 'lock', band: 2, lo: 0, hi: 99 }),
  airgauge: sen('airgauge', { senses: 'air', unit: 'percent', min: 10, max: 90, step: 10, def: 20, dir: 'above', act: 'run', band: 5, lo: 0, hi: 100 }),
  pressuregauge: sen('pressuregauge', { senses: 'pressure', unit: 'percent', min: 10, max: 100, step: 10, def: 70, dir: 'above', act: 'ring', band: 5, lo: 0, hi: 999 }),
  heatgauge: sen('heatgauge', { senses: 'heat', unit: 'degrees', min: -20, max: 60, step: 5, def: 35, dir: 'above', act: 'ring', band: 2, lo: -99, hi: 999 }),
});
/** What a sensor may do to its targets while it is on, in the order the player steps through them. */
export const SENSOR_ACTS = Object.freeze(['open', 'close', 'lock', 'run', 'stop', 'ring']);
/** MECH2 balance: links a lever works before Mechanisms, the most power wooden shafts carry before Axles, the treadwheel. */
export const MECH2_BAL = Object.freeze({ leverLinks: 2, woodCap: 12, treadEarly: 3, fanPct: 200, every: 10, shutHours: 2, ringHours: 12 });
