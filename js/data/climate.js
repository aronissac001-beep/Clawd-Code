// v0.11 COLD: heater, chiller, grow lamp and compressor (behind MODERN, js/game/core/flags.js; docs/SYSTEMS-V10.md "How the
// modern age works"). Read by js/game/world/climate.js. The rows of the four are in js/data/structures/utility.js, what they need
// of the current in js/data/modern.js. Integers only; heat in the units of js/data/heat2.js (a brazier gives 60). Not a registry
// kind (DATA_FILES reuse entry).

export const CLIMATE = Object.freeze({
  v: 1,
  every: 60,          // ticks between two looks a machine takes at its room (6 game minutes)
  quiet: 10,          // percent of its need a machine takes while it is at its number: it only holds on
  up: 5, down: 2,     // percent of its power a look: full power two hours after the current comes, and what it did is gone five after it fails
  heater: Object.freeze({ def: 18, min: 0, max: 40, step: 1, power: 1800 }),
  // hotMax: the most C its heat warms the room behind it, and never over hotTo; the rest goes into the stone.
  // out: in the open, C round its back for every `per` units it moves, `max` at most, on `r` tiles round
  chiller: Object.freeze({ def: 2, min: -10, max: 25, step: 1, power: 1500, hotMax: 12, hotTo: 30, out: Object.freeze({ per: 100, max: 6, r: 1 }) }),
  growlamp: Object.freeze({ r: 3 }),        // tiles round it, in its own space: seven by seven
  // clean: units of bad air it changes for clean in an hour, over all its spaces (a sleeper fouls 400); r: tiles round it where the
  // drills run on its air, grilleR: round each grille; drill: percent faster; press: percent it fills its pipe to
  compressor: Object.freeze({ clean: 14400, r: 12, grilleR: 6, drill: 33, press: 112, flow: 300, calm: 20 }),
  // Food (work/rot.js): at `cold` C and under it keeps this much of the plain rate; under 0 it does not spoil
  rot: Object.freeze({ cold: 4, pct: 5 }),
});

/**
 * Words. `now`: the one plain line of what it is doing. `why`: { key: 'climate.why.<x>', args, fix, text }; text is the sentence
 * here with its numbers in. fix: 'coolant' load a canister | 'turn' the command aim { id, turn: true } | null nothing to press.
 */
export const CLIMATE_WORDS = Object.freeze({
  now: Object.freeze({
    heat: 'Holds the room at {aim} C.', heatUp: 'Warming the room: {now} C now, {aim} C set.', heatRest: 'The room is warm enough by itself: {now} C.',
    cold: 'Keeps the room at {aim} C.', coldUp: 'Cooling the room: {now} C now, {aim} C set.', coldRest: 'The room is cold enough by itself: {now} C.',
    lamp: { one: 'Lights 1 field tile.', other: 'Lights {n} field tiles.' }, lampRest: 'Nothing grows under it now, so it is turned down.',
    air: 'The air here is clean.', airUp: 'Clearing the air: {bad} percent of it is bad.', airPipe: { one: 'The air is clean here and at 1 grille.', other: 'The air is clean here and at {n} grilles.' },
    off: 'It stands still.', offAt: 'It stands still. The room is {now} C.',
  }),
  why: Object.freeze({
    held: 'A lever or a rule holds it still.',
    noCurrent: 'It gets no current.',
    open: 'It stands in the open. Put it in a room with walls and a door.',
    noRoom: 'The side it cools is no closed room. Close it in with walls and a door.',
    sameRoom: 'Both its sides are in one room, so it cools and warms the same air. Set it in the wall.',
    behind: 'There is a wall or rock behind it, so its heat has nowhere to go.',
    front: 'There is a wall or rock on the side it cools.',
    turned: 'It cools the open air and warms the room. Turn it round.',
    coolant: 'It has no coolant. Load one canister and it runs for a season.',
    weak: 'It can do no better than {now} C here: the room is too big or lets too much through.',
    power: 'It gets too little current for {aim} C.',
    against: 'Another machine in this room works against it.',
    noField: 'No field in its reach. Paint a grow zone round it.',
    cold: 'It is too cold here for what grows: {now} C. Put a heater in the room.',
    noWay: 'The {gas} here has no way out. Open a door, or dig a vent shaft.',
    pipe: 'Its pipe holds {has}. Give it a pipe of its own.',
  }),
  gas: Object.freeze({ smoke: 'smoke', firedamp: 'firedamp', steam: 'steam' }),
});
