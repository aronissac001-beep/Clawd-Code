// v0.10.2 FLOW3: the rows and the balance of the air model and of what a pipe may hold (docs/SYSTEMS-V10.md stage 3).
// Read by js/game/world/gas.js (owner AIR) and js/game/world/pipes.js (owner PIPE). Integers only; not a registry kind
// (DATA_FILES reuse entry). A gas or a liquid is a data row: a later mixture (stage 4) is one more row here, and every
// room, opening, vent and pipe carries it without new code.
//
// THE UNIT. One tile of space holds `U` (10,000) units of gas at normal pressure and 12 C. Water is counted in the same units:
// LIQ water `perDepth` units of steam are one depth step (of 7) of water in a tile.
//
// GAS rows (their order is the order of the amounts in a saved line: add new rows at the end):
//   rise     how it moves on stairs and shafts: +3 goes up three times as readily as down (smoke, steam, firedamp gather high),
//            -2 goes down twice as readily as up (foul air gathers low), 1 moves evenly
//   steps    the per mille of a space's normal fill at which a step begins: [[per mille, level]], mildest first
//   warn     per mille at which the hold is told, before harm
//   burns    { at, with, makes }: at this per mille a flame sets it off; it uses up as much of `with` and both become `makes`
//   cools    it turns to water: per mille of it a step in a space colder than each [C, per mille] row (first match)
export const GAS = Object.freeze([
  { id: 'air', name: 'Air', rise: 1 },
  { id: 'steam', name: 'Steam', rise: 3, steps: [[150, 'scalding']], cools: [[10, 120], [20, 70], [999, 40]] },
  { id: 'smoke', name: 'Smoke', rise: 3, steps: [[80, 'smoky'], [200, 'choking']], warn: 200 },
  { id: 'foul', name: 'Foul air', rise: -2, steps: [[150, 'stale'], [400, 'choking']], warn: 150 },
  { id: 'firedamp', name: 'Firedamp', rise: 3, steps: [[60, 'explosive']], warn: 30, burns: { at: 60, with: 'air', makes: 'foul' } },
].map((r) => Object.freeze(r)));

// LIQ rows: what a pipe may hold beside the gases (magma never enters a pipe).
//   perDepth   units (the air's) of steam or mist from one depth step (of 7) of water in a tile
export const LIQ = Object.freeze([
  Object.freeze({ id: 'water', name: 'Water', perDepth: 20000 }),
]);

// The steps of bad air, worst last. Effects: gas.js levelOf.
export const AIR_STEPS = Object.freeze(['fresh', 'stale', 'smoky', 'choking', 'scalding', 'explosive']);

export const AIR3 = Object.freeze({
  U: 10000,                  // units of gas in one tile at normal pressure and `T0` C
  T0: 12,
  every: 30,                 // ticks a step (3 game minutes; 20 steps an hour)
  // The ways air moves, in units an hour at a full difference (a tile holds 10,000).
  way: Object.freeze({
    tile: 400000,            // a tile of open floor between two stretches of a cavern
    stairs: 300000,          // a stair, a ramp or a hole in the floor
    sky: 600000,             // a tile open to the sky (a hole in a roof, a cave mouth)
    vent: 400000,            // a vent shaft
    chimney: 100000,         // a chimney (it also takes `flued` percent of the smoke of the fires in its room)
    grille: 60000,           // a heat vent in the wall between two rooms
  }),
  flued: 90,
  // A shut door leaks: units an hour (js/data/heat2.js has the same order: a padded door is the tightest).
  door: Object.freeze({ door: 120000, stonedoor: 80000, gate: 180000, woodgate: 180000, sallyport: 100000, fencegate: 400000, padded_door: 40000, draft_curtain: 90000 }),
  doorDefault: 120000,
  crack: 30,                 // every space breathes a little through its rock and walls: per mille of its fill an hour
  push: 4,                   // a pressure difference moves this many times as much as mixing does
  fan: 200,                  // a fan lets this many percent more through each way out of its space (times its turning, 100 by hand)
  // What makes bad air, in units an hour.
  person: 400,               // one person breathing (air into foul air)
  fireBench: 11000,          // a lit bench (a forge, a kiln, a smelter: air into smoke)
  fireHeat: 3000,            // any other fire
  fire: Object.freeze({      // and those that differ, by structure
    stove: 7000, campfire: 5000, hearthfire: 4000, hearthniche: 2000, brazier: 2000, altar_hearth: 1000, smokehouse: 8000, bathhouse: 3000,
    blastfurnace: 16000, greatforge: 16000, mint: 5000, soapworks: 5000, saltworks: 5000, alchemist: 3000, distillery: 4000, triphammermill: 8000,
  }),
  quiet: Object.freeze(['heat_vent', 'sewer', 'standingstone', 'endtable', 'emberfurnace', 'boiler', 'radiator']),   // warm, but no smoke of their own (a boiler's steam and smoke come from pipes.js through addGas)
  burning: 40000,            // a tile on fire
  corpse: 300, filth: 40, seep: 1500,   // a corpse; one unit of filth; a foul seep in the rock
  corpseKinds: Object.freeze(['corpse', 'carcass']),
  sewer: 600,                // a sewer in the space takes this much foul air an hour
  pit: 50,                   // refuse in a space with a cesspit fouls the air at this percent
  pocket: Object.freeze({ per: 350, hour: 1500 }),   // a gas pocket mined into: units per point of the map's row, then an hour for a day
  // A fire needs air: it goes out under `out` per mille of the normal air and may burn again from `lit`.
  starve: Object.freeze({ out: 450, lit: 600, douse: 12 }),
  thin: 400,                 // under this per mille of air people choke too
  leave: 250,                // foul air at which people walk out (well before 400, where it chokes)
  // Work speed percent by step.
  work: Object.freeze({ stale: 90, smoky: 90, choking: 75, scalding: 75, explosive: 100 }),
  // Harm: only after `after` hours in choking air, `dmg` an hour; steam burns `burn` at once every 6 minutes.
  harm: Object.freeze({ after: 3, dmg: 1, burn: 2, stay: 300 }),
  // Firedamp going off: `r` tiles, `bld` hit points of what stands there, people hurt by `blunt` and `burn`. It lights nothing.
  blast: Object.freeze({ r: 3, bld: 120, blunt: 7, burn: 4 }),
  // Lights that never set firedamp off (a shielded flame), so there is a safe light for a gassy mine.
  safeLights: Object.freeze(['lantern', 'lenslantern', 'lanternshrine', 'emberpit']),
  // Damp: water units a tile at which a space reads damp, the share that dries an hour (per mille), and the most puddles by size.
  wet: Object.freeze({ damp: 100, dry: 200, tile: 300, puddleTiles: 12, puddleHours: 24 }),
  drop: 1,                   // under this per mille of anything bad, and at normal pressure, a space is simply fresh
  // An old hold's first step: smoke, foul air and firedamp are capped at these per mille, so nobody chokes because of the update.
  convert: Object.freeze({ smoke: 120, foul: 120, firedamp: 20 }),
});

// Letters (js/game/people/letters.js): sent once for a space, well before harm, and again only after it cleared.
// {where}: 'upstairs', 'on the ground level', '3 levels down'.
export const AIR_LETTERS = Object.freeze({
  stale: Object.freeze(['The air is going stale', 'People are breathing the same air again and again {where}. They work slower there, and in some hours they will have to leave. Build a vent shaft, or keep a door open.']),
  smoke: Object.freeze(['A room is full of smoke', 'Smoke has no way out of a room {where}. People walk out until it clears. Build a chimney by the fire, or a vent shaft.']),
  gas: Object.freeze(['Firedamp in the tunnels', 'Gas is seeping from the rock {where}. A flame would set it off. Keep fires away, use lanterns, and dig a vent shaft to the sky.']),
  fire: Object.freeze(['A fire went out for want of air', 'A fire {where} used up the air in its room and went out. It burns again when air comes in: build a chimney or a vent shaft, or open a door.']),
});

// ---- v0.10.2 PIPE (pipes, tanks, valves, steam; read by js/game/world/pipes.js, pumps.js and power.js) ---------------------
// Pipe units: 10 of water are one depth step (of 7) in a tile, and one of any gas is `gasUnit` (40) of the gas units above, so a
// tile of pipe holds little: it is a line, a tank is a store. Water boils to `steam` (50) units of steam for each of its own.
//
// PIPED: what a network may hold; a saved network keeps the row's number, so new rows go at the end (magma never gets one).
//   phase   'liquid' fills the lowest level first and has weight; 'gas' is even everywhere
//   cap     units in a tile of pipe at 100 percent     mats   the pipe classes that hold it, plainest first     mixed   it may be any mix of GAS rows
export const PIPED = Object.freeze([
  null,
  Object.freeze({ id: 'water', phase: 'liquid', cap: 10, mats: Object.freeze(['wood', 'copper', 'iron']) }),
  Object.freeze({ id: 'steam', phase: 'gas', cap: 40, mats: Object.freeze(['copper', 'iron']) }),
  Object.freeze({ id: 'air', phase: 'gas', cap: 40, mats: Object.freeze(['wood', 'copper', 'iron']), mixed: true, rush: 5 }),   // rush: air runs this many times as fast
]);
/** Pipe classes: limit = the pressure it stands, percent of a full pipe; flow = water units a step through one tile. Other metals count as copper. */
export const PIPE_MAT = Object.freeze({
  wood: Object.freeze({ id: 'wood', limit: 150, flow: 10, of: Object.freeze([]) }),
  copper: Object.freeze({ id: 'copper', limit: 300, flow: 20, of: Object.freeze(['copper', 'bronze', 'brass']) }),
  iron: Object.freeze({ id: 'iron', limit: 600, flow: 40, of: Object.freeze(['iron', 'steel', 'cruciblesteel', 'embersteel', 'emberiron']) }),
});
/** The balance. A step is `every` ticks (30 an hour); integers, percents of a full pipe unless a line says otherwise. */
export const PIPE = Object.freeze({
  every: 20, routeMax: 200, depth: 10, gasUnit: 40, steam: 50,
  tank: 80,                                  // a tank holds as much as this many tiles of pipe
  head: 20,                                  // pressure per level of water standing above
  handPush: 120, drivenPush: 240, pushPct: 78,   // a pump stops here, and at this percent of the weakest pipe's limit
  grilleFlow: 4, gasFlow: 200, fan: 200,     // units a step through a grille (water, a gas) and a fan
  boilerStep: 17, boilerHard: 3, bankPct: 70, engine: 12, radiator: 2,   // steam a step (boilerHard: into a pipe past warnPct, so the letter leaves an hour or two); a minded boiler banks its fire at bankPct of the limit
  tendH: 24, callH: 8, smoke: 6000,          // hours a stoker's visit lasts, and when the next is called; gas units of smoke an hour's fire makes
  warnPct: 80, calmPct: 65, valveAt: 75,     // percent of the limit: the letter, when it may come again, where a relief valve opens
  leakHp: 60, leak: 1,                       // a piece below this many of its 100 points drips this much water a step
  burstLoss: 60, burstHurt: 14, scald: 18, crack: 45,   // units let out at once, harm to whoever is beside it, points its neighbours lose
  frostWarn: -8, frostAt: -12, crackH: 6,    // degrees; hours frozen before a piece cracks
  fieldR: 3, field: 3, bucketR: 15,          // tiles a grille waters, units an hour that takes; tiles to a fire-bucket point
  hold: 20, bathHour: 10, benchPct: 15,      // units a bench or a bath keeps by it; what a bath uses an hour; the work bonus in percent
});
/** The benches that work faster with running water, and the units each uses a step while someone works there. */
export const PIPE_BENCH = Object.freeze({ campfire: 1, stove: 1, brewery: 1, tannery: 1, dyer: 1, soapworks: 1, papermill: 1, apothecary: 1, distillery: 1, fishery: 1 });
