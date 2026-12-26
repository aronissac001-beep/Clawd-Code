// v0.11 MODERN: the numbers of the first electric age (owner ELEC; behind MODERN, js/game/core/flags.js; docs/SYSTEMS-V10.md
// "How the modern age works"). Read by js/game/world/current.js and by whoever owns a machine that runs on current.
// Plain data; integers. Current is counted as the shafts count power: a unit is what one unit of a turning shaft gives.

/**
 * Every electric machine, by structure id.
 *   make, shaft   a dynamo: the current it makes at a full share of its shaft, and what it takes from that shaft
 *   store         an accumulator: units it holds (a unit runs a need of 1 for an hour)
 *   use           what the machine needs, an hour
 *   order         who comes first when there is too little: 'safety', then 'food', then 'work' (the player may move one)
 *   shot          an arc tower: stored units a shot takes (current.js drawShot)
 * A dynamo gives back all it takes (30 for 30), so a motor on a wire does what the shaft would have done there: electricity moves
 * power, it is not free power. A steam engine (40) turns one dynamo and has 10 left for its own shaft. One accumulator holds
 * twenty hours of a full dynamo: a windless night, not a season.
 */
const row = (o) => Object.freeze(o);
export const ELECTRIC = Object.freeze({
  dynamo: row({ make: 30, shaft: 30 }),
  accumulator: row({ store: 600 }),
  heater: row({ use: 5, order: 'food' }),
  chiller: row({ use: 6, order: 'food' }),
  growlamp: row({ use: 2, order: 'food' }),
  compressor: row({ use: 6, order: 'safety' }),
  controldesk: row({ use: 1, order: 'safety' }),
  sprayer: row({ use: 1, order: 'safety' }),
  arctower: row({ use: 2, order: 'safety', shot: 20 }),
});
/** Who is served first. The place in this list is what a save keeps: append only. */
export const ORDERS = Object.freeze(['safety', 'food', 'work']);

/** Wire: copper from the stock, by length. */
export const WIRE = Object.freeze({
  max: 40,        // tiles, the longest single wire
  perCopper: 3,   // tiles a copper ingot is drawn out to (at least 1 ingot a wire)
  auto: 8,        // a new electric machine this near a wired one, in the same space, is wired by itself
  carry: 120,     // what the wire of one circuit carries: four dynamos
  tripPct: 150,   // asked for more than this percent of that, the breaker trips
});

/** A motor: fitted to a machine that runs on a shaft (POWER, js/data/structures/utility.js); it needs what the machine took from the shaft. */
export const MOTOR = Object.freeze({
  cost: Object.freeze({ 'ingot:copper': 4, brass: 2 }),   // given back whole when it is taken off
  order: 'work',
  orders: Object.freeze({ pump: 'safety', screwpump: 'safety' }),   // a drowned mine is no workshop
});

export const CURRENT = Object.freeze({
  v: 1,
  shortH: 3,      // hours short with nothing stored before the breaker lets the workshops go
  overH: 2,       // hours over the wire's limit before it trips
  backH: 6,       // hours with enough for everything before a breaker sets itself again (one tap does it at once)
  every: 30,      // ticks between two looks at the water round the machines
  wet: 3,         // water this deep (0-7) on a machine's tiles stops it until it is dry ...
  wetPump: 7,     // ... but a pump stands in water: only when it is right under
});

/**
 * Words. A reason is { key: 'elec.why.<x>', args, fix, text }; text is the sentence below with its numbers in.
 * fix: 'wire' lay a wire from it | 'breaker' set the breaker | 'dynamo' build another dynamo or an accumulator | 'axle' join it to
 * a shaft | 'wheel' something must turn the shaft | 'motor' fit a motor | null nothing to press.
 */
export const ELEC_WORDS = Object.freeze({
  why: Object.freeze({
    noWire: 'No wire reaches it.',
    noDynamo: 'Nothing on this wire makes current.',
    still: 'The dynamo on this wire is not turning.',
    short: 'It gets {n} percent of the current it needs.',
    tripped: 'The breaker has switched the workshops off: there was too little current.',
    overload: 'The breaker has tripped: too much hangs on this wire.',
    flooded: 'It is flooded. It runs again when it is dry.',
    noShaft: 'No shaft joins the dynamo.',
    dynStill: 'Nothing turns the dynamo\'s shaft.',
    dynLoose: 'The dynamo is on no wire.',
    dynSlow: 'The shaft gives the dynamo {n} percent of the turn it can take.',
    accLoose: 'The accumulator is on no wire.',
  }),
  /** Why a wire, a motor or a switch is refused (the reason of a command, and `why` of wireCheck and canMotor as 'elec.no.<x>'). */
  no: Object.freeze({
    unknown: 'the hold does not know Electricity yet', noMotors: 'the hold does not know Electric motors yet',
    unbuilt: 'it is not finished', gone: 'there is nothing there', same: 'pick another machine',
    notElectric: 'it does not run on current', wantMotor: 'fit a motor to it first',
    joined: 'they are on one wire already', far: 'it is too far: a wire reaches {n} tiles', noWay: 'no way for a wire', copper: 'it takes {n} copper, and the stock has {have}',
    noShaftUse: 'it does not run on a shaft', hasMotor: 'it has a motor already', hasNoMotor: 'it has no motor', isElectric: 'it runs on current as it is',
    stock: 'the stock is short of {what}', noWireThere: 'there is no wire there', noCircuit: 'it is on no wire', notTripped: 'the breaker is set',
  }),
  shortTitle: 'The breaker let the workshops go',
  shortText: 'For {h} hours the machines on the wire of the {name} at {x}, {y} have asked for {use} current and got {make}, and nothing is stored. The workshops on it are switched off so that the rest keep going. Build another dynamo or an accumulator, or take a machine off the wire. Then set the breaker again with one tap; it also sets itself when there is enough for all.',
  shortNoWork: 'For {h} hours the machines on the wire of the {name} at {x}, {y} have asked for {use} current and got {make}, and nothing is stored. Build another dynamo or an accumulator, or take a machine off the wire.',
  overTitle: 'The breaker tripped',
  overText: 'The machines on the wire of the {name} at {x}, {y} ask for {use} current, and one wire carries {n}. All but what keeps people safe is switched off. Take a wire away to make two circuits of it, or switch some machines off, then set the breaker again with one tap.',
  autoTitle: 'Wired by itself',
  autoText: 'The {b} is wired to the {a} near it, for {n} copper. Tap either one to take the wire away or to lay another.',
});
