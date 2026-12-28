// Contract C3 (13.3): a validator for every command; invalid commands are dropped with a reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony } from '../../js/game/core/state.js';
import { newColonist, newBuilding, newZone, newBill } from '../../js/game/core/schema.js';
import { COMMANDS, COMMAND_NAMES, validateCommand, applyCommand, registerApplier, resetAppliers, setContentLookup } from '../../js/game/core/commands.js';

// The command list of doc 13.3, typed out independently so a missing command fails here. Stage 2.9
// (EMBERCROWN-FORTRESS.md 1.2, 1.4) removed the four pick and summon commands (REMOVED below).
const DOC = ['designate', 'cancelRect', 'place', 'placeLine', 'stamp', 'carve', 'copyRoom', 'paste', 'deconstruct', 'zone', 'zoneCfg',
  'bill', 'role', 'prio', 'sched', 'soldier', 'draft', 'order', 'prioritise', 'forbid', 'upgrade', 'assign', 'outfit', 'research',
  'letter', 'mechset', 'lever', 'link', 'trade', 'caravan', 'garrison', 'vigil', 'feast',
  // Z2 (EMBERCROWN-FORTRESS.md 7.4 C3 v3)
  'squad', 'alert', 'office', 'stockTarget', 'petition', 'births', 'laws', 'warden',
  'tavDefine', 'tavName', 'tavRule', 'tavPost', 'tavRoom', 'tavNight', 'request', // Stage T (docs/TAVERN.md 4.2; T.4)
  'arrivalSet', // v0.5.3: Settings > Threats (switches and caps)
  'law', 'petitionSteward', 'quell', 'speech', 'bargain', // City C3.3-C3.6 (5.3, 5.6, 5.7), C3.5 bargain
  'expedition', // City C6.5 (7.6)
  'declareFree', 'takeVassal', // City C6.4 (7.1, 7.4)
  'pact', // City C6.8
  'goDistrict', 'depotSend', // City C7.3, C7.4
  'foundDistrict', // City C7.5
  // ---- v0.8 MED (medicine) ----
  'roomCfg', // v0.8 MED
  // ---- v0.8 TRD (trade depot and haggling) ----
  'depotBring', 'haggle', // v0.8 TRD
  'animalRole', 'penCfg', // v0.8 FARM
  'defPlan', 'defAlert', 'warAnimal', // v0.8 MIL
  'bridgePlan', 'bridgeTake', // v0.8 BRG
  'area2', // v0.8 ZON
  'wallMount', // v0.8 LIT
  'engrave', 'prospect', // v0.8 ENG
  'fish2', // v0.8 FSH
  'wsh2', // v0.9 WSH
  'econ', // v0.9 ECO
  'gol2', // v0.9 GOL
  'flu2', // v0.9 FLU
  'rebuildSet', // v0.9.8 rebuild destroyed buildings
  'roof', // v0.12.1 take roofs off and put them back
  'mixUse', 'engineLoad', 'mixRule', // v0.10.3 THROW
  'rescue', // v0.10.3 SAFE
  'motor', 'wire', 'unwire', 'breaker', 'currentorder', // v0.11 ELEC
  'load', 'spray', // v0.11 CHEM
  'dropCopy',
  'rule', // v0.11 AUTO
  'aim', // v0.11 COLD
  'heat2Mode', 'setSensor', 'pipe']; // v0.9 HEAT; v0.10.1 MEC; v0.10.2 PIPE
const REMOVED = { spec: { bId: 0, spec: 'joiner' }, charter: { id: 'forgehold' }, perk: { colId: 1, perk: 'cave_sense' }, challenge: { lord: 'gloomwyrm' } };

function world() {
  const s = createColony('CMD');
  s.col.push(newColonist(1, { name: 'A' }), newColonist(2, { name: 'B' }));
  s.bld[0] = newBuilding(0, 'carpenter_bench', 10, 10, 0, 'pine', { st: 'done', bills: [newBill('chair'), newBill('table')] });
  s.zones.push(newZone(1, 'stockpile'));
  return s;
}
const R = { x0: 2, y0: 3, x1: 8, y1: 9 };
const VALID = {
  designate: { kind: 'mine', rect: R, add: true },
  cancelRect: { rect: R, kinds: ['mine', 'bp'] },
  place: { def: 'wall', x: 5, y: 5, rot: 0, mat: 'granite' },
  placeLine: { def: 'wall', path: [[1, 1], [2, 1], [3, 2]], mat: null },
  stamp: { kind: 'bedroom', rect: R, wallMat: 'granite', floorMat: null, door: { x: 2, y: 5 }, furnish: true },
  carve: { rect: R, pattern: 'natural', smooth: false },
  copyRoom: { roomId: 3 },
  paste: { templateId: 0, x: 20, y: 20, rot: 2 },
  deconstruct: { ids: [0] },
  zone: { op: 'new', type: 'stockpile', rect: R, preset: 'all' },
  zoneCfg: { zoneId: 1, patch: { name: 'Food', pri: 2 } },
  bill: { op: 'add', bId: 0, bill: { recipe: 'stool', mode: 'count', n: 4 } },
  role: { colId: 1, primary: 'miner', secondary: 'hauler' },
  prio: { colId: 1, work: 'mine', p: 1 },
  sched: { colId: 1, hours: Array(24).fill(3) },
  soldier: { colId: 2, on: true },
  draft: { colIds: [1, 2], on: true },
  order: { colIds: [1], kind: 'move', target: { x: 30, y: 30 } },
  prioritise: { colId: 1, target: { x: 4, y: 4 }, work: 'build' },
  forbid: { rect: R, on: true },
  upgrade: { bId: 0 },
  assign: { bId: 0, colId: 2 },
  outfit: { colId: 1, outfit: 'worker' },
  research: { tech: 'masonry' },
  letter: { id: 3, choice: 1 },
  mechset: { bId: 0, every: 2 },
  lever: { bId: 0, mode: 1 },
  link: { bId: 0, to: null },
  trade: { visitId: 1, buy: [{ k: 'iron_ingot', n: 5 }], sell: [{ k: 'chair', m: 'pine', q: 2, n: 1 }] },
  caravan: { colIds: [1], goods: [{ k: 'meal', n: 10 }], town: 'brindle' },
  garrison: { colId: 1, bId: 0 },
  vigil: { colId: 1, bId: 0 },
  feast: { roomId: 2 },
  squad: { id: 1, add: [1], sched: [2, 2, 1, 0] },
  alert: { level: 'muster' },
  office: { id: 'steward', colId: 1 },
  stockTarget: { k: 'meal', n: 40 },
  petition: { visitorId: 3, accept: true },
  births: { on: false },
  laws: { on: true },
  warden: { colId: null },
  law: { law: 'justice', opt: 'harsh' },
  petitionSteward: { on: true },
  quell: { cid: 'c1' },
  speech: {},
  bargain: { cid: 'c1', how: 'gift' },
  tavDefine: { at: 120 },
  tavName: { loc: 1, name: 'The Low Lamp' },
  tavRule: { loc: 1, rule: 'hours', value: 1 },
  tavPost: { loc: 1, post: 'keeper', colId: 2, on: true },
  tavRoom: { loc: 1, at: 140, on: false },
  tavNight: { loc: 1 },
  request: { visitorId: 3, button: 'resident' },
  arrivalSet: { key: 'sieges', on: false },
  goDistrict: { to: 2 },
  depotSend: { kinds: ['block', 'plank'] },
  roomCfg: { room: 2, quarantine: true }, // v0.8 MED
  depotBring: { visitId: 1, k: 'ore', n: 4 }, haggle: { visitId: 1, pct: 10 }, // v0.8 TRD
  animalRole: { animal: 3, role: 'pet', col: 1 }, penCfg: { zoneId: 2, breed: false, cap: 6 }, // v0.8 FARM
  defPlan: { op: 'edit', id: 1, row: [1, 'tower', 4], auto: true }, defAlert: { plan: 1 }, warAnimal: { animal: 3, squad: 1 }, // v0.8 MIL
  bridgePlan: { x0: 3, y0: 4, x1: 9, y1: 4, mat: 'stone' }, bridgeTake: { id: 1 }, // v0.8 BRG
  area2: { op: 'paint', id: 2, rect: { x0: 1, y0: 1, x1: 4, y1: 4 }, on: true }, // v0.8 ZON
  wallMount: { def: 'wall_torch', x: 3, y: 4, face: 2 }, // v0.8 LIT
  engrave: { rect: { x0: 1, y0: 1, x1: 4, y1: 4 }, add: true }, prospect: { rect: { x0: 1, y0: 1, x1: 4, y1: 4 }, add: false }, // v0.8 ENG
  fish2: { rect: { x0: 1, y0: 1, x1: 4, y1: 4 }, add: true }, // v0.8 FSH
  wsh2: { op: 'bill', bId: 3, on: true }, // v0.9 WSH
  gol2: { op: 'pin', id: 'first_child' }, // v0.9 GOL
  econ: { op: 'export', k: 'wood', keep: 10 }, // v0.9 ECO
  flu2: { op: 'drain', rect: { x0: 1, y0: 1, x1: 4, y1: 4 } }, // v0.9 FLU
  rebuildSet: { on: true }, // v0.9.8
  roof: { on: false, rect: R }, // v0.12.1
  heat2Mode: { bId: 3, mode: 'cold' }, // v0.9 HEAT
  setSensor: { bId: 3, at: 5, dir: 'above', act: 'ring' }, // v0.10.1 MEC
  pipe: { op: 'lay', path: [5, 6], mat: 'copper' }, // v0.10.2 PIPE
  mixUse: { how: 'throw', colId: 1, key: 'spirit+dimroot', at: { x: 5, y: 6, z: 0 } }, engineLoad: { bId: 3, mix: null }, mixRule: { on: true }, // v0.10.3 THROW
  rescue: { colId: 1 }, // v0.10.3 SAFE
  motor: { id: 0, on: true }, wire: { a: 0, b: 1 }, unwire: { a: 0 }, breaker: { id: 0 }, currentorder: { id: 0, to: 'food' }, // v0.11 ELEC
  dropCopy: { templateId: 0 },
  rule: { desk: 0, rule: { when: [{ src: 'raid', op: 'is' }, { src: 'hour', op: 'above', v: 20, not: true }], join: 'or', then: { dst: 'gates', act: 'lock' }, hold: 10 } }, // v0.11 AUTO
  load: { id: 0, key: 'water+clay', keep: false }, spray: { id: 0, sure: true }, // v0.11 CHEM
  aim: { id: 0, to: -5 }, // v0.11 COLD
  foundDistrict: { rx: 3, ry: 4, to: 2, ids: [1, 2, 3, 4], goods: [['wood', 5]] },
  expedition: { kind: 'raid', site: 2, squad: 1 },
  declareFree: {},
  takeVassal: { civ: 3, beaten: true },
  pact: { civ: 3, act: 'propose', pact: 'trade' },
};
const INVALID = {
  designate: [{ kind: 'dig', rect: R, add: true }, { kind: 'mine', rect: { x0: 0, y0: 0, x1: 500, y1: 1 }, add: true }, { kind: 'mine', rect: R }],
  cancelRect: [{ rect: R, kinds: [] }, { rect: R, kinds: ['laser'] }],
  place: [{ def: 'wall', x: 999, y: 5, rot: 0, mat: null }, { def: 'Wall!', x: 5, y: 5, rot: 0 }, { def: 'wall', x: 5, y: 5, rot: 4 }],
  placeLine: [{ def: 'wall', path: [[1, 1], [5, 5]] }, { def: 'wall', path: [] }],
  stamp: [{ kind: 'bedroom', rect: R, furnish: 'yes' }],
  carve: [{ rect: R, pattern: 'spiral', smooth: false }],
  copyRoom: [{ roomId: 0 }],
  dropCopy: [{}, { templateId: -1 }],
  paste: [{ templateId: -1, x: 1, y: 1, rot: 0 }],
  deconstruct: [{}, { ids: [0], rect: R }],
  zone: [{ op: 'new', type: 'stockpile' }, { op: 'delete', zoneId: 99 }, { op: 'expand', zoneId: 1 }, { op: 'paint', zoneId: 1 }],
  zoneCfg: [{ zoneId: 1, patch: { colour: 'red' } }, { zoneId: 1, patch: { pri: 9 } }],
  bill: [{ op: 'remove', bId: 0, bill: { i: 7 } }, { op: 'add', bId: 5, bill: { recipe: 'stool' } }, { op: 'move', bId: 0, bill: { i: 0, to: 9 } }],
  role: [{ colId: 99, primary: 'miner' }, { colId: 1, primary: 'miner', secondary: 'miner' }],
  prio: [{ colId: 1, work: 'dance', p: 1 }, { colId: 1, work: 'mine', p: 5 }],
  sched: [{ colId: 1, hours: [1, 2, 3] }],
  soldier: [{ colId: 1, on: 1 }],
  draft: [{ colIds: [], on: true }, { colIds: [1, 1], on: true }],
  order: [{ colIds: [1], kind: 'move' }, { colIds: [1], kind: 'dance', target: { x: 1, y: 1 } }, { kind: 'hold' }, { colIds: [1], kind: 'patrol', target: { x: 1, y: 1 } }, { squad: 1, kind: 'patrol' }],
  prioritise: [{ colId: 1, target: { x: -1, y: 4 }, work: 'build' }],
  forbid: [{ on: true }],
  upgrade: [{ bId: 3 }],
  assign: [{ bId: 0, colId: 77 }],
  outfit: [{ colId: 1 }],
  research: [{ tech: 5 }],
  letter: [{ id: 1, choice: 12 }],
  mechset: [{ bId: 0, every: 25 }, { bId: 0, count: 0 }, { bId: 0, mode: 3 }],
  lever: [{ bId: 0, mode: 3 }, { bId: 77 }],
  link: [{ bId: 0, to: 77 }],
  trade: [{ visitId: 1, buy: [{ k: 'iron', n: 0 }], sell: [] }],
  caravan: [{ colIds: [1], goods: 'all', town: 'brindle' }],
  garrison: [{ colId: 1, bId: 44 }],
  vigil: [{ colId: 5, bId: 0 }],
  feast: [{ roomId: 'hall' }],
  squad: [{ id: 0 }, { id: 1, sched: [1, 2] }],
  alert: [{ level: 'panic' }],
  office: [{ id: 'Steward!', colId: 1 }, { id: 'steward', colId: 99 }],
  stockTarget: [{ k: 'meal', n: -1 }],
  petition: [{ visitorId: 1, accept: 'yes' }],
  births: [{ on: 1 }],
  laws: [{}],
  warden: [{ colId: 42 }],
  law: [{ law: 'No Law', opt: 'harsh' }, { law: 'justice', opt: 'Bad Id' }],
  petitionSteward: [{ on: 'yes' }],
  quell: [{ cid: '' }, { cid: 7 }],
  speech: [{ x: 1 }],
  bargain: [{ cid: '', how: 'gift' }, { cid: 'c1', how: 'bribe' }, { cid: 'c1', how: 'petition', pid: -1 }],
  tavDefine: [{ at: -1 }, { at: 'x' }],
  tavName: [{ loc: 1, name: 'x'.repeat(25) }],
  tavRule: [{ loc: 1, rule: 'loud', value: 1 }],
  tavPost: [{ loc: 1, post: 'cook', colId: 2 }, { loc: 1, post: 'keeper', colId: 42 }],
  tavRoom: [{ loc: 0, at: 140 }],
  tavNight: [{ loc: 0 }],
  request: [{ visitorId: 3, button: 'maybe' }, { visitorId: -1, button: 'yes' }],
  arrivalSet: [{ key: 'hordes', on: false }, { key: 'sieges' }, { key: 'pop', n: 19 }, { key: 'pop', on: true }, { key: 'raids', on: true, n: 40 }],
  expedition: [{ kind: 'Bad Kind' }, { kind: 1, squad: 0 }, { kind: 1, ids: [] }, { kind: -1 }],
  declareFree: [{ x: 1 }],
  takeVassal: [{}, { civ: -1 }, { civ: 1.5 }, { civ: 2, beaten: 1 }],
  pact: [{}, { civ: 2 }, { civ: 2, act: 'beg' }, { civ: 2, act: 'propose', pact: 'Bad Id' }, { civ: 2, act: 'terms', how: 'all' }],
  goDistrict: [{}, { to: 0 }, { to: 1.5 }],
  depotSend: [{}, { kinds: 'block' }, { kinds: ['Bad Kind'] }],
  roomCfg: [{}, { room: 0 }, { room: 2, quarantine: 'yes' }], // v0.8 MED
  depotBring: [{}, { visitId: 1, k: 'ore', n: -1 }, { visitId: 1, k: 'Bad Kind', n: 1 }], haggle: [{}, { visitId: 1, pct: 15 }, { visitId: -1, pct: 5 }], // v0.8 TRD
  animalRole: [{}, { animal: 3, role: 'rider' }, { animal: 0, role: 'pet' }], penCfg: [{}, { zoneId: 2, cap: 41 }, { zoneId: 2, breed: 1 }], // v0.8 FARM
  defPlan: [{}, { op: 'edit' }, { op: 'add', row: [1, 'tower'] }], defAlert: [{ plan: 0 }, { plan: 'walls' }], warAnimal: [{}, { animal: 0 }, { animal: 3, squad: 12 }], // v0.8 MIL
  bridgePlan: [{}, { x0: 3, y0: 4, x1: 9, y1: 4, mat: 'gold' }, { x0: 3, y0: 4, x1: 99999, y1: 4, mat: 'wood' }], bridgeTake: [{}, { id: 0 }, { bId: -1 }], // v0.8 BRG
  area2: [{}, { op: 'paint', id: 2 }, { op: 'assign', id: 9, colIds: [1] }], // v0.8 ZON
  wallMount: [{}, { def: 'wall_torch', x: 3, y: 4, face: 5 }, { def: 'wall_torch', x: -1, y: 4, face: 0 }], // v0.8 LIT
  engrave: [{ rect: R }, { rect: { x0: 0, y0: 0, x1: 500, y1: 1 }, add: true }], prospect: [{ add: true }, { rect: R, add: 'yes' }], // v0.8 ENG
  fish2: [{ rect: R }, { add: true }, { rect: { x0: 0, y0: 0, x1: 500, y1: 1 }, add: true }], // v0.8 FSH
  wsh2: [{ op: 'bill', on: true }, { op: 'auto' }, { op: 'fix', on: true }], // v0.9 WSH
  econ: [{ op: 'export', k: 'wood' }, { op: 'auto' }, { op: 'mint', n: 1 }], // v0.9 ECO
  gol2: [{ op: 'pin' }, { id: 'first_child' }, { op: 'star', id: 'first_child' }, { op: 'pin', id: 7 }], // v0.9 GOL
  rebuildSet: [{}, { on: 'yes' }], // v0.9.8
  roof: [{ rect: R }, { on: false }, { on: 'no', rect: R }, { on: true, rect: R, tiles: [1] }, { on: false, tiles: ['a'] }], // v0.12.1
  flu2: [{ rect: R }, { op: 'fill', rect: R }], heat2Mode: [{ bId: 3 }, { bId: 3, mode: 'warm' }], setSensor: [{ bId: 3, act: 'sing' }, { bId: 3, dir: 'left' }], // v0.9 FLU, HEAT
  pipe: [{ op: 'lay' }, { op: 'route', from: 3 }, { op: 'valve', set: 'open' }, { op: 'take', path: [] }, { op: 'dig', i: 3 }], // v0.10.2 PIPE
  mixUse: [{ how: 'throw', colId: 1, key: 'a' }, { how: 'eat', colId: 1, key: 'a' }, { how: 'drink', colId: 1, key: 'a', to: { kind: 'bld', id: 1 } }], engineLoad: [{ mix: 'a' }], mixRule: [{}], // v0.10.3 THROW
  rescue: [{}, { colId: 99 }, { colId: 'a' }], // v0.10.3 SAFE
  motor: [{}, { id: 0 }, { id: -1, on: true }, { id: 0, on: 2 }], wire: [{}, { a: 0 }, { a: 'x', b: 1 }], unwire: [{}, { a: -1 }, { a: 0, b: 'x' }], breaker: [{}, { id: 1.5 }], currentorder: [{}, { id: 0, to: 'war' }], // v0.11 ELEC
  rule: [{}, { desk: 0 }, { desk: 0, rule: {} }, { desk: 0, id: 1, at: 8 }, { desk: 0, rule: { when: [{ src: 'raid', op: 'is' }], then: { dst: 'gates', act: 'burn' } } }], // v0.11 AUTO
  load: [{}, { id: -1, key: 'water+clay' }, { id: 0, key: 5 }, { id: 0, keep: 'yes' }], spray: [{}, { id: 'x' }, { id: 0, sure: 1 }], // v0.11 CHEM
  aim: [{}, { id: -1, to: 5 }, { id: 0, to: 2.5 }, { id: 0, to: 900 }, { id: 0, turn: 1 }], // v0.11 COLD
  foundDistrict: [{}, { rx: 3, ry: 4, to: 2, ids: [1, 2, 3], goods: [] }, { rx: 3, ry: 4, to: 2, ids: [1, 2, 3, 4], goods: [['wood', 0]] }],
};

test('every 13.3 command has a spec, and nothing else is a command', () => {
  assert.deepEqual([...COMMAND_NAMES].sort(), [...DOC].sort());
  assert.ok(!('speed' in COMMANDS), 'speed is not a command');
});

test('Stage 2.9: no command picks a charter, specialisation or perk, or summons a beast', () => {
  const s = world();
  for (const [name, payload] of Object.entries(REMOVED)) {
    assert.ok(!(name in COMMANDS), `${name} is not a command`);
    assert.match(validateCommand(s, { t: name, ...payload }), /unknown command/, name);
    assert.equal(applyCommand(s, { t: name, ...payload }).ok, false, name);
    assert.throws(() => registerApplier(name, () => null), name);
  }
});

test('a valid payload passes every validator', () => {
  const s = world();
  for (const name of DOC) assert.equal(validateCommand(s, { t: name, ...VALID[name] }), null, name);
});

test('invalid payloads are rejected with a reason', () => {
  const s = world();
  for (const name of DOC) {
    assert.ok(INVALID[name] && INVALID[name].length, `${name} has invalid samples`);
    for (const bad of INVALID[name]) {
      const r = validateCommand(s, { t: name, ...bad });
      assert.equal(typeof r, 'string', `${name} ${JSON.stringify(bad)} should be invalid`);
      assert.ok(r.length > 3);
    }
  }
  assert.match(validateCommand(s, { t: 'warp' }), /unknown command/);
  assert.match(validateCommand(s, { t: 'upgrade', bId: 0, extra: 1 }), /unexpected field/);
  assert.equal(typeof validateCommand(s, null), 'string');
});

test('appliers are stubbed until an owner registers one; the log records accepted commands', () => {
  resetAppliers();
  const s = world();
  const log = [];
  assert.deepEqual(applyCommand(s, { t: 'designate', ...VALID.designate }, log), { ok: true, stub: true });
  assert.equal(applyCommand(s, { t: 'designate', kind: 'x', rect: R, add: true }, log).ok, false);
  assert.equal(log.length, 1); assert.equal(log[0][0], 0);
  let seen = null;
  registerApplier('designate', (st, c) => { seen = c.kind; return { ok: true }; });
  assert.deepEqual(applyCommand(s, { t: 'designate', ...VALID.designate }), { ok: true });
  assert.equal(seen, 'mine');
  assert.throws(() => registerApplier('teleport', () => null));
  resetAppliers();
});

test('content lookup plugs in (unknown ids are refused once data exists)', () => {
  const s = world();
  setContentLookup((kind, id) => !(kind === 'structure' && id === 'moonbase'));
  assert.match(validateCommand(s, { t: 'place', def: 'moonbase', x: 1, y: 1, rot: 0 }), /unknown structure/);
  assert.equal(validateCommand(s, { t: 'place', def: 'wall', x: 1, y: 1, rot: 0 }), null);
  setContentLookup(null);
});

test('C3 v3: rects and points take an optional level z (0 <= z < D); levels stay inside the map', async () => {
  const { createColony } = await import('../../js/game/core/state.js');
  const { validateCommand, zOf } = await import('../../js/game/core/commands.js');
  const s = createColony('Z-CMD');
  const r = { x0: 1, y0: 1, x1: 3, y1: 3 };
  assert.equal(validateCommand(s, { t: 'designate', kind: 'mine', rect: r, add: true }), null, 'no z reads as level 0');
  assert.equal(validateCommand(s, { t: 'designate', kind: 'mine', rect: { ...r, z: 0 }, add: true }), null);
  assert.match(validateCommand(s, { t: 'designate', kind: 'mine', rect: { ...r, z: 1 }, add: true }), /level/);
  assert.match(validateCommand(s, { t: 'designate', kind: 'mine', rect: r, add: true, levels: 2 }), /off the map/, 'D = 1: one level only');
  assert.equal(validateCommand(s, { t: 'designate', kind: 'mine', rect: r, add: true, levels: 1, dir: 'down' }), null);
  assert.match(validateCommand(s, { t: 'place', def: 'wall', x: 2, y: 2, z: 3, rot: 0 }), /level/);
  assert.equal(zOf({ x: 1 }), 0); assert.equal(zOf({ z: 2 }), 2);
  const s3 = createColony('Z-CMD3', { d: 4, zS: 2 });
  assert.equal(validateCommand(s3, { t: 'designate', kind: 'mine', rect: { ...r, z: 3 }, add: true, levels: 4 }), null, 'z 3 down to 0');
  assert.match(validateCommand(s3, { t: 'designate', kind: 'mine', rect: { ...r, z: 3 }, add: true, levels: 2, dir: 'up' }), /off the map/);
  assert.match(validateCommand(s3, { t: 'placeLine', def: 'wall', path: [[1, 1, 0], [2, 1, 1]] }), /one level/);
  createColony('Z-CMD-RESET');
});
