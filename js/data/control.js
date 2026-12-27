// v0.11 AUTO: the control desk's data (docs/SYSTEMS-V10.md "How the modern age works", Automatic control; owner AUTO). What a rule
// may ask, what it may do, the words a rule is made of, and the ready-made ones. The code is js/game/world/control.js, whose head
// describes the shape of a rule. Player text lives here because the words of a rule are also the words of its letters. Original text.

export const CTL = Object.freeze({
  every: 10,          // ticks between two looks at a desk's rules (a sensor's own pace)
  reach: 30,          // tiles round the desk, on any level; its circuit counts wherever it goes
  max: 8,             // rules a desk
  wake: 50,           // percent of its current below which a desk is asleep
  hold: 10, holdMax: 1440,                              // the shortest time between two changes of mind, in game minutes
  holds: Object.freeze([5, 10, 30, 60, 180]),           // the choices the screen offers
  tellTicks: 14400,   // a rule writes at most once a day
  ringTicks: 7200,    // a bell writes at most twice a day (as MECH2_BAL.ringHours)
  sprayMin: 60,       // game minutes between two sprays while a rule stays true
  // a rule that bars a gate against danger: how long it waits for people walking in through it, how long after it looks for whoever is
  // still out, and how long the gate stands open when the player lets them in (all game minutes)
  comeIn: 30, lookOut: 60, letIn: 60,
  stockItems: 60,     // items offered at most, those in stock first
});

/**
 * What a rule may ask, by kind. A source is written 'kind' or 'kind:<what>': a building id (gauge, tank, store), a voxel of the room
 * (temp, air, ours, foes), an item (stock).
 *   ops    'above', 'below' a number; 'is' (yes or no, or one of `values`)
 *   band   the dead band: once true, the reading must come back this far before it is not
 * A gauge takes its range, unit and band from its SENSOR row (js/data/structures/utility.js).
 */
const src = (o) => Object.freeze(o);
export const SOURCES = Object.freeze({
  gauge: src({ group: 'gauge', of: 'bld', ops: ['above', 'below'] }),
  temp: src({ group: 'room', of: 'room', ops: ['above', 'below'], unit: 'degrees', min: -20, max: 60, step: 1, def: 18, band: 1 }),
  air: src({ group: 'room', of: 'room', ops: ['above', 'below'], unit: 'percent', min: 5, max: 90, step: 5, def: 20, band: 5 }),
  ours: src({ group: 'room', of: 'room', ops: ['is'] }),
  foes: src({ group: 'room', of: 'room', ops: ['is'] }),
  tank: src({ group: 'store', of: 'bld', ops: ['above', 'below'], unit: 'percent', min: 5, max: 95, step: 5, def: 80, band: 5 }),
  store: src({ group: 'store', of: 'bld', ops: ['above', 'below'], unit: 'percent', min: 5, max: 95, step: 5, def: 30, band: 10 }),
  stock: src({ group: 'stock', of: 'item', ops: ['above', 'below'], unit: 'count', min: 0, max: 9999, step: 5, def: 20, band: 0 }),
  hour: src({ group: 'time', ops: ['above', 'below'], unit: 'hour', min: 0, max: 23, step: 1, def: 20, band: 0 }),
  night: src({ group: 'time', ops: ['is'] }),
  season: src({ group: 'time', ops: ['is'], values: ['thaw', 'highsun', 'ashfall', 'deepcold'] }),
  alert: src({ group: 'hold', ops: ['is'] }),
  raid: src({ group: 'hold', ops: ['is'] }),
});
/** Targets that are not one machine: every one of its kind in reach, built later too; and the player. */
export const CROWDS = Object.freeze({ gates: 'every gate', lamps: 'every lamp outside', works: 'every machine with a motor' });
export const ACTS = Object.freeze(['open', 'close', 'lock', 'run', 'stop', 'set', 'spray', 'ring', 'tell']);

// ---- the words -----------------------------------------------------------------------------------------------------------
export const WORDS = Object.freeze({
  // how a reading compares, by unit or kind: [above, below]
  cmp: Object.freeze({
    degrees: ['warmer than', 'colder than'], percent: ['over', 'under'], depth: ['deeper than', 'shallower than'], count: ['over', 'under'],
    hour: ['past', 'before'], full: ['more than', 'less than'], air: ['worse than', 'better than'],
  }),
  seasons: Object.freeze({ thaw: 'Thaw', highsun: 'Highsun', ashfall: 'Ashfall', deepcold: 'Deepcold' }),
  // what an act does to a machine, by its family: [the act, what happens when the rule is not true]
  do: Object.freeze({
    gate: { open: ['hold open', 'stands shut'], close: ['shut', 'goes back as it was'], lock: ['bar', 'goes back as it was'] },
    sluice: { open: ['open', 'stands shut'], close: ['shut', 'stands open'] },
    bridge: { open: ['lower', 'stands raised'], lock: ['raise', 'goes back as it was'] },
    machine: { run: ['run', 'stands still'], stop: ['stop', 'goes back as it was'] },
    electric: { run: ['turn on', 'is off'], stop: ['turn off', 'goes back as it was'] },
    valve: { run: ['open', 'stays shut'], stop: ['shut', 'goes back as it was'] },
    lamp: { run: ['light', 'is dark'], stop: ['put out', 'goes back as it was'] },
    climate: { set: ['set', 'goes back to its old number'] },
    sprayer: { spray: ['set off', 'rests'] },
    bell: { ring: ['ring', 'is quiet'] },
    me: { tell: ['send me word', ''] },
  }),
  gone: 'something that is gone', outdoors: 'a room that is gone', noFoe: 'no foe near',
  otherwise: 'Otherwise {t}.', stays: 'it stays as it is',
  side: Object.freeze({ mid: 'inner', n: 'north', ne: 'north-east', e: 'east', se: 'south-east', s: 'south', sw: 'south-west', w: 'west', nw: 'north-west' }),
  here: 'here', tiles: '{n} tiles {d}', level: '{n} level {d}', levels: '{n} levels {d}', up: 'up', down: 'down',
  // what a source tells, for the lists
  what: Object.freeze({
    gauge_water: 'How deep the water is', gauge_heat: 'How warm it is', gauge_air: 'How bad the air is', gauge_pressure: 'How hard the pipe is pressed', gauge_foe: 'A foe near it',
    temp: 'How warm it is', air: 'How bad the air is', foes: 'A foe in it', ours: 'One of ours in it', tank: 'How full it is', store: 'How full it is', stock: 'How much is in stock',
    hour: 'The hour', night: 'Night or day', season: 'The season', alert: 'The alarm', raid: 'Raiders on our land', me: 'Send me word',
  }),
  // ruleState's why, by its key's last word; {name} the machine or place
  why: Object.freeze({
    off: 'This rule is switched off.',
    asleep: 'The desk has no current, so it is asleep. Everything stays as it last was.',
    unbuilt: 'The desk is not built yet.',
    goneSrc: 'What it reads is gone. Pick something else to ask.',
    goneDst: 'What it works is gone. Pick another machine.',
    noRoom: 'That room is no longer closed in, so there is nothing to read.',
    noRead: 'The {name} has nothing to read.',
    far: 'The {name} is too far from this desk now. Wire it to the desk, or build a desk nearer.',
    noMotor: 'The {name} has no motor any more.',
    none: 'There is none in reach yet.',
    beaten: 'A rule further up has the {name} now: "{rule}"',
    waits: 'Someone stands in the {name}. It moves when they step out.',
    coming: '{who} is on the way in through the {name}. It is barred behind them.',
    letIn: 'The {name} is open for {who}. It is barred again within the hour.',
    cutOne: 'One of your people is cut off behind the {name}.', cutMany: '{n} of your people are cut off behind the {name}.',
    hand: 'Someone set the {name} by hand. The rule takes over when it next changes its mind.',
    holding: 'It changed a moment ago and waits a little before it changes again.',
    aim: 'The {name} is set to {n} C itself, so it stops there.',
    spray: 'The sprayer did not go off: {why}',
  }),
  refuse: Object.freeze({
    desk: 'that is not a control desk', unbuilt: 'the desk is not built yet', full: 'a desk holds {n} rules', none: 'no such rule',
    src: 'the desk cannot read that', op: 'it cannot be compared like that', v: 'set {a} to {b}', dst: 'the desk cannot work that', act: 'it cannot do that', far: 'that is too far from the desk',
  }),
  letter: Object.freeze({ tell: 'The control desk', ring: 'The bell rings', now: 'It reads {v} now.',
    out: 'Still outside', outOne: '{who} is outside, and {gate} is barred. Open it for an hour?', outMany: '{who} are outside, and {gate} is barred. Open it for an hour?', and: ' and ', more: '{n} others',
    open: 'Open it for an hour', leave: 'Keep it barred' }),
  held: 'The control desk holds it still: "{rule}"',
});

/**
 * The ready-made rules, in the order the screen offers them. `presetFit` in control.js fills each with the machines really there;
 * `need` is what it says when they are not.
 */
const pre = (id, name, text, need) => Object.freeze({ id, name, text, need });
export const PRESETS = Object.freeze([
  pre('keeproom', 'Keep the room at', 'Turns a heater, chiller or radiator on and off so its room stays right.', 'Needs a heater, a chiller or a radiator in a closed room.'),
  pre('fulltank', 'Keep the tank full', 'Runs the pump while the tank is low, and rests it when it is full.', 'Needs a tank and a pump or a valve that fills it.'),
  pre('clearsmoke', 'Clear the smoke', 'Runs the fan when the air in its room goes bad.', 'Needs a bellows fan in a closed room.'),
  pre('raidgates', 'Shut the gates in a raid', 'Bars every gate while raiders are on your land. It waits for people on their way in, and names whoever is still outside.', 'Needs a gate or a raising bridge.'),
  pre('gascorridor', 'Gas the corridor', 'Sets off the sprayer when a foe is in its room and none of ours is.', 'Needs a sprayer in a closed room.'),
  pre('flood', 'Pump out the flood', 'Runs the pump when the water gauge beside it feels deep water.', 'Needs a pump and a water gauge near it.'),
  pre('nightlamps', 'Lamps by night', 'Lights every lamp at night and puts them out by day.', 'Needs a lamp.'),
  pre('savetowers', 'Save current for the towers', 'Turns the work machines off while the accumulator is low, so the arc towers can shoot.', 'Needs an accumulator, an arc tower and a machine with a motor.'),
]);

// ---- the shape of a rule (the command's check; whether it means anything here is control.js's) ----------------------------
const SRC_RE = /^[a-z]+(:(\d{1,9}|-|[a-z][a-z0-9_]{0,47}))?$/;
const isInt = Number.isInteger;
const goneOk = (g) => g === undefined || (Array.isArray(g) && g.length === 4 && typeof g[0] === 'string' && g[0].length <= 48 && g.slice(1).every((n) => isInt(n) && n >= 0));
/** Why r is no rule at all, or null. */
export function ruleShape(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return 'must be a rule';
  for (const k of Object.keys(r)) if (!['id', 'on', 'when', 'join', 'then', 'hold'].includes(k)) return `a rule has no ${k}`;
  if (r.id !== undefined && r.id !== null && (!isInt(r.id) || r.id < 1)) return 'a rule id is a number';
  if (r.on !== undefined && typeof r.on !== 'boolean') return 'on must be true or false';
  if (!Array.isArray(r.when) || r.when.length < 1 || r.when.length > 2) return 'a rule asks one thing or two';
  for (const c of r.when) {
    if (!c || typeof c !== 'object' || typeof c.src !== 'string' || !SRC_RE.test(c.src) || !Object.hasOwn(SOURCES, c.src.split(':')[0])) return 'a rule asks something the desk knows';
    for (const k of Object.keys(c)) if (!['src', 'op', 'v', 'not', 'gone'].includes(k)) return `a condition has no ${k}`;
    if (!['above', 'below', 'is'].includes(c.op)) return 'above, below or is';
    if (c.v !== undefined && c.v !== null && !isInt(c.v)) return 'v must be a whole number';
    if (c.not !== undefined && typeof c.not !== 'boolean') return 'not must be true or false';
    if (!goneOk(c.gone)) return 'must be a rule';
  }
  if (r.join !== undefined && r.join !== 'and' && r.join !== 'or') return 'and, or';
  const t = r.then;
  if (!t || typeof t !== 'object' || !ACTS.includes(t.act)) return 'a rule does one thing';
  for (const k of Object.keys(t)) if (!['dst', 'act', 'v', 'gone'].includes(k)) return `a rule's end has no ${k}`;
  if (!(isInt(t.dst) && t.dst >= -1) && t.dst !== 'me' && !(typeof t.dst === 'string' && Object.hasOwn(CROWDS, t.dst))) return 'a rule works a machine';
  if (t.v !== undefined && t.v !== null && !isInt(t.v)) return 'v must be a whole number';
  if (!goneOk(t.gone)) return 'must be a rule';
  if (r.hold !== undefined && (!isInt(r.hold) || r.hold < 1 || r.hold > CTL.holdMax)) return `hold is 1 to ${CTL.holdMax} minutes`;
  return null;
}
