// v0.11 AUTO (docs/SYSTEMS-V10.md "How the modern age works", Automatic control): the control desk, "when this, do that".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState } from '../../js/game/core/state.js';
import { step, tick } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, W } from '../../js/game/core/grid.js';
import { newColonist, newFoe, newRaid } from '../../js/game/core/schema.js';
import { applyCommand, validateCommand, COMMANDS, registerApplier, hasApplier } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { def } from '../../js/game/core/content.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { spawn } from '../../js/game/work/items.js';
import { grantTech } from '../../js/game/colony/research.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { passable } from '../../js/game/world/terrain.js';
import { MirrorSource, applyPatch } from '../../js/game/core/mirror.js';
import { BUS } from '../../js/game/core/bus.js';
import { onRenderDirty } from '../../js/game/world/terrain.js';
import { pristineOf } from '../../js/game/save/pristine.js';
import { SENSOR } from '../../js/data/structures/utility.js';
import { CTL, SOURCES, CROWDS, PRESETS, WORDS, ruleShape } from '../../js/data/control.js';
import * as M from '../../js/game/world/mechanisms.js';
import * as C from '../../js/game/world/control.js';
import * as E from '../../js/game/world/current.js';
import * as CL from '../../js/game/world/climate.js';
import * as CH from '../../js/game/colony/chemistry.js';
import { pumpState } from '../../js/game/world/pumps.js';
import { lightOf } from '../../js/game/world/light.js';
import { roomTempOf } from '../../js/game/world/temperature.js';
import { addGas } from '../../js/game/world/gas.js';
import { alertLevel, setAlert } from '../../js/game/people/draft.js';

const Z = 3;
installSim({ stage: '2' });

/** 64 x 64 x 5, grass on level Z, all open. */
function scene(seed = 'DESK') {
  const s = createColony(seed, { w: 64, d: 5, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.colony.centre = { x: 32, y: 32, z: Z };
  for (const t of ['carpentry', 'simplemachines', 'mechanisms', 'waterworks', 'linkage', 'axles', 'steam', 'brass', 'electricity', 'motors', 'automatic']) grantTech(s, t);
  initRuntime(s);
  s.tick = 12 * TICKS_PER_HOUR + 1;   // noon
  assert.ok(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: 58, y0: 58, x1: 61, y1: 61, z: Z }, preset: 'all' }).ok);
  spawn(s, 'ingot', 'copper', 0, 60, 58, 58, { z: Z });
  return s;
}
function put(s, id, x, y, rot = 0, z = Z, mat = null) { const b = addBuilding(s, id, x, y, rot, mat, { z }); completeBuilding(s, b); return b; }
/** Walls round x0..x1, y0..y1 with a door in the south wall: a room. */
function room(s, x0, y0, x1, y1, z = Z) {
  for (let x = x0; x <= x1; x++) { put(s, 'wall', x, y0, 0, z); if (x !== x0 + 1) put(s, 'wall', x, y1, 0, z); }
  for (let y = y0 + 1; y < y1; y++) { put(s, 'wall', x0, y, 0, z); put(s, 'wall', x1, y, 0, z); }
  const d = put(s, 'door', x0 + 1, y1, 0, z);
  return { door: d, at: idx(x0 + 2, y0 + 2, z) };
}
const foe = (s, x, y, z = Z) => { const f = newFoe(s.next.foe++, 'raider', { x: x * 32 + 16, y: y * 32 + 16, z, hp: { hp: 100, max: 100 } }); s.foes.push(f); return f; };
const man = (s, x, y, z = Z) => { const c = newColonist(s.next.col++, { name: 'Ada', x: x * 32 + 16, y: y * 32 + 16, z }); s.col.push(c); return c; };
const raid = (s, stage = 'active') => { const r = newRaid(s.next.raid++, 'raid', { stage }); s.raids.push(r); return r; };
/** The machine systems alone, n ticks (people and foes stand still). */
const run = (s, n = CTL.every) => { for (let k = 0; k < n; k++) { s.tick++; M.mechanismSystem(s); M.sensorSystem(s); C.controlSystem(s); E.currentSystem(s); } };
const past = (s) => run(s, CTL.hold * 10 + CTL.every);   // long enough for a change of mind
const letters = (s, inc) => (s.rt.events || []).filter((e) => e.name === 'letter' && e.data.inc === inc);
/** A desk on a wire with a full accumulator beside it: awake for as long as a test runs. */
function powered(s, x = 32, y = 32) {
  const a = put(s, 'accumulator', x, y + 1), d = put(s, 'controldesk', x, y);
  if (!E.circuitOf(s, d)) { const r = applyCommand(s, { t: 'wire', a: a.id, b: d.id }); assert.ok(r.ok, r.reason); }
  const e = s.colony.current.s.find((q) => q[0] === a.id) || (s.colony.current.s.push([a.id, 0, 0]), s.colony.current.s.sort((p, q) => p[0] - q[0]), s.colony.current.s.find((q) => q[0] === a.id));
  e[1] = 600 * TICKS_PER_HOUR; E.currentStale(s); s.tick--; run(s, 1);
  return { d, a };
}
const rule = (s, d, r, more = {}) => applyCommand(s, { t: 'rule', desk: d.id, rule: r, ...more });
const add = (s, d, r, more) => { const q = rule(s, d, r, more); assert.ok(q.ok, `${JSON.stringify(r)}: ${q.reason}`); return q.id; };
const when = (src, op, v, not = false) => ({ src, op, ...(v === undefined ? {} : { v }), not });
const mode = (s, b) => M.mechState(s, b.id);
const get = (s, d, id) => C.rulesOf(s, d).find((q) => q.id === id);
const state = (s, d, id) => C.ruleState(s, get(s, d, id));
// ==== tests ================================================================================================================

test('data: the desk, its words, its command and its technology', () => {
  const d = def('structure', 'controldesk');
  assert.ok(d); assert.equal(d.gate, 'MODERN'); assert.equal(d.tech, 'automatic'); assert.deepEqual(d.size, [1, 1]); assert.ok(def('tech', 'automatic'));
  assert.equal(CTL.max, 8); assert.equal(CTL.reach, 30);
  for (const [k, r] of Object.entries(SOURCES)) assert.ok(r.ops.length && r.group && (k === 'gauge' || WORDS.what[k]), k);
  for (const q of Object.values(SENSOR)) assert.ok(WORDS.what['gauge_' + q.senses], q.id);
  assert.equal(PRESETS.length, 8);
  const all = JSON.stringify([WORDS, CROWDS, PRESETS]);
  assert.doesNotMatch(all, /[!…—]|\betc\b/, 'plain words');
  const ok = { when: [when('night', 'is')], then: { dst: 'me', act: 'tell' } };
  assert.equal(ruleShape(ok), null);
  for (const bad of [null, [], {}, { ...ok, x: 1 }, { ...ok, when: [] }, { ...ok, when: [ok.when[0], ok.when[0], ok.when[0]] }, { ...ok, when: [when('constructor', 'is')] }, { ...ok, when: [when('hour', 'near', 3)] },
    { ...ok, then: { dst: 'constructor', act: 'run' } }, { ...ok, then: { dst: 1, act: 'burn' } }, { ...ok, hold: 0 }, { ...ok, hold: 1.5 }, { ...ok, join: 'xor' }]) assert.equal(typeof ruleShape(bad), 'string', JSON.stringify(bad));
  assert.equal(validateCommand(null, { t: 'rule', desk: 3, rule: ok }), null);
  for (const c of [{ desk: 3 }, { desk: -1, rule: ok }, { desk: 3, id: 0, rule: ok }, { desk: 3, id: 1, at: 8 }]) assert.ok(validateCommand(null, { t: 'rule', ...c }), JSON.stringify(c));
});

/** A scene with one of every source and every target a desk may have; what each source needs to be true, and false. */
function everything() {
  const s = scene('ALL'), { d, a } = powered(s), R = room(s, 20, 20, 27, 26);
  const B = { d, a, R, watergauge: put(s, 'watergauge', 36, 24), foehorn: put(s, 'foehorn', 50, 32), airgauge: put(s, 'airgauge', 24, 23), heatgauge: put(s, 'heatgauge', 25, 23), pressuregauge: put(s, 'pressuregauge', 56, 20), tank: put(s, 'tank', 45, 20) };
  const T = { gate: put(s, 'gate', 40, 44), door: R.door, bridge: put(s, 'liftbridge', 50, 44), sluice: put(s, 'floodgate', 38, 48), pump: put(s, 'pump', 30, 44), fan: put(s, 'bellowsfan', 22, 21), lamp: put(s, 'lantern', 44, 40), valve: put(s, 'valve', 24, 44), bell: put(s, 'alarmbell', 20, 40), bench: put(s, 'poweredbellows', 48, 24) };
  T.bench.motor = 1;
  for (const id of ['heater', 'chiller', 'growlamp', 'compressor', 'arctower', 'sprayer']) if (def('structure', id)) T[id] = put(s, id, 22 + Object.keys(T).length % 4, 23 + (Object.keys(T).length > 14 ? 1 : 0));
  for (const b of s.bld) if (b && b.link != null) b.link = null;   // a desk works them, no lever or sensor
  for (const b of Object.values(T)) if (b.st === 'done') s.colony.world.mech = s.colony.world.mech.filter((e) => e[0] !== b.id);
  step(s); s.foes.length = 0; s.raids.length = 0;
  return { s, d, a, R, B, T };
}

test('every source with every act: it reads, it says one sentence, and it does the act and its opposite', () => {
  const { s, d, B, R, T } = everything();
  const pipe = { v: 0 };   // the pressure gauge has no pipe here: it must rest its rules and say so
  const put1 = (i, v) => { s.L.fluid[i] = v; };
  const F = foe(s, 60, 5), who = man(s, 60, 6);
  const at = (e, x, y) => { e.x = x * 32 + 16; e.y = y * 32 + 16; };
  const acc = s.colony.current.s.find((q) => q[0] === B.a.id);
  // src -> [condition, make it true, make it false]
  const CASES = {
    [`gauge:${B.watergauge.id}`]: [['above', 3], () => put1(idx(37, 24, Z), 6), () => put1(idx(37, 24, Z), 0)],
    [`gauge:${B.foehorn.id}`]: [['below', 6], () => at(F, 52, 32), () => at(F, 60, 5)],
    [`gauge:${B.airgauge.id}`]: [['below', 90], () => {}, null],
    [`gauge:${B.heatgauge.id}`]: [['above', -15], () => {}, null],
    [`temp:${R.at}`]: [['above', -10], () => {}, null],
    [`air:${R.at}`]: [['below', 60], () => {}, null],
    [`foes:${R.at}`]: [['is'], () => at(F, 24, 24), () => at(F, 60, 5)],
    [`ours:${R.at}`]: [['is'], () => at(who, 25, 25), () => at(who, 60, 6)],
    [`store:${B.a.id}`]: [['below', 40], () => { acc[1] = 200 * TICKS_PER_HOUR; }, () => { acc[1] = 600 * TICKS_PER_HOUR; }],
    'stock:ingot': [['above', 10], () => { s.rt.stock.ingot = 50; }, () => { s.rt.stock.ingot = 0; }],
    hour: [['above', 13], () => { s.tick = 14 * TICKS_PER_HOUR + 1; }, () => { s.tick = 26 * TICKS_PER_HOUR + 1; }],
    night: [['is'], () => { s.tick = 23 * TICKS_PER_HOUR + 1; }, () => { s.tick = 36 * TICKS_PER_HOUR + 1; }],
    season: [['is', 0], () => { s.tick = 12 * TICKS_PER_HOUR + 1; }, () => { s.tick = 15 * TICKS_PER_DAY + 1; }],
    alert: [['is'], () => setAlert(s, 'muster'), () => setAlert(s, 'peace')],
    raid: [['is'], () => { if (!s.raids.length) raid(s); }, () => { s.raids.length = 0; }],
  };
  const kinds = new Set(C.sourcesFor(s, d).map((x) => x.kind));
  assert.deepEqual([...kinds].sort(), Object.keys(SOURCES).sort(), 'the desk offers every kind of source');
  const TT = [...Object.values(T).map((b) => b.id), ...Object.keys(CROWDS), 'me'];
  const offered = C.targetsFor(s, d);
  for (const t of TT) assert.ok(offered.some((o) => o.dst === t), `target ${typeof t === 'number' ? s.bld[t].def : t} is offered`);
  assert.ok(!offered.some((o) => o.dst === d.id || o.dst === B.a.id), 'not the desk itself, nor an accumulator');
  let pairs = 0;
  const seen = new Set();
  const start = s.tick;
  for (const [src, [c, yes, no]] of Object.entries(CASES)) for (const t of TT) for (const { act, words, v } of C.actsFor(s, t)) {
    if (act === 'spray') continue;   // below, with a loaded sprayer
    const label = `${src} -> ${typeof t === 'number' ? s.bld[t].def : t} ${act}`;
    s.tick = start; s.colony.current.t = start; acc[1] = 600 * TICKS_PER_HOUR; E.currentStale(s);
    if (no) no(); else yes();
    s.colony.world.ctl = undefined; delete s.colony.world.ctl;
    s.colony.world.mech = s.colony.world.mech.filter((e) => !TT.includes(e[0]));
    const id = add(s, d, { when: [when(src, ...c)], then: { dst: t, act, ...(v ? { v: v.max } : {}) }, hold: 1 });
    const q = get(s, d, id), text = C.ruleWords(s, q);
    assert.match(text, /^When .+, .+\.$/, label); assert.doesNotMatch(text, /undefined|null|NaN|\{|  /, `${label}: ${text}`);
    assert.ok(text.includes(words) || act === 'set', `${label}: ${text}`);
    assert.equal(C.ruleParts(s, q).map((p) => p.text).join(''), text);
    seen.add(text);
    assert.equal(state(s, d, id).on, !no, `${label} at first`);
    const w = (b) => (act === 'set' ? null : M.mechState(s, b.id));
    const ones = typeof t === 'number' ? [s.bld[t]] : t === 'me' ? [] : s.bld.filter((b) => b && offered.some((o) => o.dst === b.id) && (t === 'gates' ? M.isLockable(b) && !M.isRunner(b) && !['pump', 'floodgate'].includes(b.def) : t === 'lamps' ? b.def === 'lantern' : b === T.bench));
    if (no) for (const b of ones) if (w(b) !== null && act !== 'ring') {
      const drives = act === 'run' || act === 'open' || (act === 'close' && b.def === 'floodgate');
      assert.equal(w(b), drives ? M.modeFor(b, act, false) : 0, `${label}: ${b.def} not true yet`);
    }
    yes(); run(s, 30);
    assert.equal(state(s, d, id).on, true, `${label} ${JSON.stringify(state(s, d, id))}`);
    for (const b of ones) if (w(b) !== null && act !== 'ring' && !(b.def === 'liftbridge' && act === 'close')) assert.equal(w(b), M.modeFor(b, act, true), `${label}: ${b.def}`);
    if (act === 'ring') assert.ok(M.bellRinging(s, s.bld[t]), label);
    if (no) {
      no(); run(s, 30);
      assert.equal(state(s, d, id).on, false, `${label} after`);
      for (const b of ones) if (w(b) !== null && act !== 'ring') assert.equal(w(b), ['run', 'open'].includes(act) || (act === 'close' && b.def === 'floodgate') ? M.modeFor(b, act, false) : 0, `${label}: ${b.def} after`);
      if (act === 'ring') assert.ok(!M.bellRinging(s, s.bld[t]), label);
    }
    pairs++;
  }
  assert.ok(pairs > 200, `${pairs} pairs`); assert.ok(seen.size > 200, `${seen.size} sentences`);
  // what cannot be read rests, and says so
  delete s.colony.world.ctl;
  const id = add(s, d, { when: [when(`gauge:${B.pressuregauge.id}`, 'above', 50)], then: { dst: T.fan.id, act: 'run' } });
  assert.match(state(s, d, id).why.text, /pressure gauge has nothing to read/); assert.equal(state(s, d, id).on, false);
  const id2 = add(s, d, { when: [when(`tank:${B.tank.id}`, 'below', 50)], then: { dst: T.pump.id, act: 'run' } });
  assert.equal(state(s, d, id2).on, true, 'an empty tank'); assert.equal(mode(s, T.pump), 0); void pipe;
});

test('one or two things to ask, each may be not; the sentence says it', () => {
  const s = scene(), { d } = powered(s), R = room(s, 20, 20, 26, 26), F = put(s, 'bellowsfan', 22, 21);
  step(s);
  const f = foe(s, 60, 5), c = man(s, 60, 6), at = (e, x, y) => { e.x = x * 32 + 16; e.y = y * 32 + 16; };
  const W1 = [when(`foes:${R.at}`, 'is'), when(`ours:${R.at}`, 'is', undefined, true)];
  const id = add(s, d, { when: W1, join: 'and', then: { dst: F.id, act: 'run' }, hold: 1 });
  assert.equal(C.ruleWords(s, get(s, d, id)), 'When a foe is in the hall and none of ours is there, run the bellows fan.');
  assert.equal(C.ruleElse(s, get(s, d, id)), 'Otherwise the bellows fan stands still.');
  const on = () => { run(s, 20); return state(s, d, id).on; };
  assert.equal(on(), false); at(f, 23, 23); assert.equal(on(), true); at(c, 24, 24); assert.equal(on(), false);
  assert.ok(rule(s, d, { when: W1, join: 'or', then: { dst: F.id, act: 'run' }, hold: 1 }, { id }).ok);
  assert.equal(on(), true); at(f, 60, 5); assert.equal(on(), false); at(c, 60, 6); assert.equal(on(), true);
  // the words of each 'not'
  const say = (w, then = { dst: F.id, act: 'stop' }) => C.ruleWords(s, { when: w, join: 'and', then });
  assert.equal(say([when('night', 'is', 1, true)]), 'When it is day, stop the bellows fan.');
  assert.equal(say([when('raid', 'is', 1, true), when('alert', 'is', 1, true)]), 'When no raiders are here and no alarm is raised, stop the bellows fan.');
  assert.equal(say([when(`temp:${R.at}`, 'above', 4, true)]), 'When the hall is not warmer than 4 C, stop the bellows fan.');
  const wg = put(s, 'watergauge', 44, 44); assert.equal(say([when(`gauge:${wg.id}`, 'above', 3, true)]), 'When the water gauge does not read deeper than 3, stop the bellows fan.');
  assert.equal(say([when('season', 'is', 3, true), when('hour', 'above', 20)]), 'When it is not Deepcold and it is past 20:00, stop the bellows fan.');
  assert.equal(say([when('stock:ingot', 'below', 20)], { dst: 'me', act: 'tell' }), 'When the stock of ingots is under 20, send me word.');
});

test('a dead band, and the shortest time between two changes of mind', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'watergauge', 36, 24), p = put(s, 'bellowsfan', 40, 28), i = idx(37, 24, Z);
  const id = add(s, d, { when: [when(`gauge:${g.id}`, 'above', 3)], then: { dst: p.id, act: 'run' }, hold: 10 });
  const wet = (v, n = CTL.every) => { s.L.fluid[i] = v; run(s, n); return state(s, d, id); };
  assert.equal(mode(s, p), 2, 'stands still at first');
  assert.equal(wet(4).on, true, 'it may change its mind at once the first time'); assert.equal(mode(s, p), 0);
  assert.equal(wet(3, 200).on, true, 'the dead band holds');
  assert.equal(wet(2).on, false); assert.equal(mode(s, p), 2);
  const st = wet(5); assert.equal(st.on, false, 'too soon'); assert.equal(st.met, true); assert.equal(st.why.key, 'ctl.why.holding');
  assert.equal(wet(5, 100).on, true, 'ten minutes later');
  // a reading that flickers every tick moves the machine at most once a hold time
  let moves = 0, was = mode(s, p);
  for (let k = 0; k < 2000; k++) { s.L.fluid[i] = k % 2 ? 7 : 0; run(s, 1); const m = mode(s, p); if (m !== was) { moves++; was = m; } }
  assert.ok(moves <= 20, `${moves} moves in 200 minutes`);
});

test('two rules that fight: the upper one wins and the lower one says so; moving it changes who wins', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'gate', 40, 30);
  const a = add(s, d, { when: [when('hour', 'above', 6)], then: { dst: g.id, act: 'lock' } });
  const b = add(s, d, { when: [when('stock:ingot', 'above', 10)], then: { dst: g.id, act: 'open' } });
  run(s, 20);
  assert.equal(mode(s, g), 2, 'the upper one'); assert.equal(state(s, d, a).why, null);
  const w = state(s, d, b).why; assert.equal(w.key, 'ctl.why.beaten'); assert.equal(w.fix, 'up'); assert.match(w.text, /A rule further up has the iron-bound gate now: "When it is past 6:00, bar the iron-bound gate\."/);
  assert.ok(applyCommand(s, { t: 'rule', desk: d.id, id: b, at: 0 }).ok);
  assert.deepEqual(C.rulesOf(s, d).map((q) => q.id), [b, a]); assert.equal(mode(s, g), 1, 'now the other'); assert.equal(state(s, d, a).why.key, 'ctl.why.beaten');
  assert.ok(applyCommand(s, { t: 'rule', desk: d.id, id: b }).ok);   // taken away
  assert.equal(mode(s, g), 2, 'the one below takes over'); assert.equal(state(s, d, a).why, null);
  assert.ok(applyCommand(s, { t: 'rule', desk: d.id, id: a }).ok); assert.equal(mode(s, g), 0, 'and with none the gate is as it was'); assert.equal(C.ruleHolds(s, g), null);
  // on above one number, off above another: between them the machine stays as it is
  const G = put(s, 'watergauge', 36, 24), f = put(s, 'bellowsfan', 42, 26), i = idx(37, 24, Z);
  const r1 = add(s, d, { when: [when(`gauge:${G.id}`, 'above', 5)], then: { dst: f.id, act: 'run' }, hold: 1 }); add(s, d, { when: [when(`gauge:${G.id}`, 'below', 2)], then: { dst: f.id, act: 'stop' }, hold: 1 });
  run(s, 20); assert.equal(mode(s, f), 2); s.L.fluid[i] = 4; run(s, 20); assert.equal(mode(s, f), 2, 'between: still'); s.L.fluid[i] = 7; run(s, 20); assert.equal(mode(s, f), 0);
  s.L.fluid[i] = 4; run(s, 20); assert.equal(mode(s, f), 0, 'between: still running'); s.L.fluid[i] = 0; run(s, 20); assert.equal(mode(s, f), 2);
  assert.equal(C.ruleElse(s, get(s, d, r1)), 'Otherwise it stays as it is.');
  // two desks: the older one comes first
  const d2 = put(s, 'controldesk', 33, 32); s.colony.current.p.push([d2.id, 100]); s.colony.current.p.sort((p, q) => p[0] - q[0]);
  add(s, d, { when: [when('hour', 'above', 6)], then: { dst: g.id, act: 'lock' } }); const o = add(s, d2, { when: [when('hour', 'above', 6)], then: { dst: g.id, act: 'open' } });
  assert.equal(mode(s, g), 2); assert.equal(state(s, d2, o).why.key, 'ctl.why.beaten');
});

test('a hand on a lever or a button wins until the rule next changes its mind', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'gate', 40, 30), lv = put(s, 'lever', 42, 30);
  assert.equal(g.link, lv.id);
  const id = add(s, d, { when: [when('stock:ingot', 'above', 10)], then: { dst: g.id, act: 'lock' }, hold: 1 });
  run(s, 20); assert.equal(mode(s, g), 2);
  assert.ok(applyCommand(s, { t: 'lever', bId: lv.id, mode: 1 }).ok);
  assert.equal(mode(s, g), 1); past(s); run(s, 700);
  assert.equal(mode(s, g), 1, 'an hour later it is still as the hand left it'); assert.equal(state(s, d, id).why.key, 'ctl.why.hand'); assert.equal(C.ruleHolds(s, g), null);
  s.rt.stock.ingot = 0; run(s, 20); assert.equal(state(s, d, id).on, false); assert.equal(mode(s, g), 1, 'let go: the hand\'s setting stays');
  s.rt.stock.ingot = 60; run(s, 20); assert.equal(mode(s, g), 2, 'it changed its mind: the rule has it'); assert.equal(state(s, d, id).why, null);
  s.rt.stock.ingot = 0; run(s, 20); assert.equal(mode(s, g), 1, 'and gives it back as the hand had it');
});

test('safety: a gate waits for whoever stands in it, and a rule adds no way round that', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'gate', 40, 30), c = man(s, 40, 30);
  const id = add(s, d, { when: [when('raid', 'is')], then: { dst: 'gates', act: 'lock' }, hold: 1 });
  raid(s); run(s, 20);
  assert.equal(state(s, d, id).on, true); assert.equal(mode(s, g), 0, 'not on a person'); assert.equal(state(s, d, id).why.key, 'ctl.why.waits');
  c.x = 45 * 32; run(s, 20); assert.equal(mode(s, g), 2, 'behind them'); assert.equal(state(s, d, id).why, null);
  assert.equal(M.shutIn(s).length, 0, 'nobody is cut off');
  s.raids.length = 0; run(s, 20); assert.equal(mode(s, g), 0);
});

test('asleep without current: nothing moves, the desk says so, its bells fall silent, and it wakes by itself', () => {
  const s = scene(), { d, a } = powered(s), g = put(s, 'gate', 40, 30), bell = put(s, 'alarmbell', 45, 45);
  const id = add(s, d, { when: [when('raid', 'is')], then: { dst: g.id, act: 'lock' }, hold: 1 }), rb = add(s, d, { when: [when('raid', 'is')], then: { dst: bell.id, act: 'ring' }, hold: 1 });
  raid(s); run(s, 20); assert.equal(mode(s, g), 2); assert.ok(M.bellRinging(s, bell));
  assert.ok(applyCommand(s, { t: 'unwire', a: d.id, b: a.id }).ok); run(s, 20);
  assert.equal(C.deskState(s, d).awake, false); assert.equal(state(s, d, id).why.key, 'ctl.why.asleep'); assert.match(state(s, d, id).why.text, /asleep/);
  assert.equal(M.bellRinging(s, bell), false, 'a bell does not ring for ever'); void rb;
  s.raids.length = 0; run(s, 700); assert.equal(mode(s, g), 2, 'the last state stands');
  assert.ok(applyCommand(s, { t: 'wire', a: d.id, b: a.id }).ok); run(s, 40); assert.equal(C.deskState(s, d).awake, true); assert.equal(mode(s, g), 0, 'awake again');
});

test('at most eight rules, and a rule that bars a gate against danger goes to the top', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'gate', 40, 30), l = put(s, 'lantern', 44, 40);
  for (let k = 0; k < 7; k++) add(s, d, { when: [when('hour', 'above', k + 1)], then: { dst: l.id, act: 'run' } });
  const id = add(s, d, { when: [when('raid', 'is')], then: { dst: g.id, act: 'lock' } });
  assert.equal(C.rulesOf(s, d)[0].id, id); assert.equal(C.deskState(s, d).n, 8);
  const r = rule(s, d, { when: [when('night', 'is')], then: { dst: l.id, act: 'run' } });
  assert.equal(r.ok, false); assert.match(r.reason, /8 rules/);
  assert.ok(rule(s, d, { when: [when('night', 'is')], then: { dst: l.id, act: 'run' } }, { id }).ok, 'changing one is fine');
  assert.equal(C.rulesOf(s, d).length, 8);
});

test('reach: thirty tiles on any level, or the same wire; refusals are plain words', () => {
  const s = scene(), { d, a } = powered(s, 10, 10), near = put(s, 'lantern', 40, 20), far = put(s, 'lantern', 41, 20), up = put(s, 'lantern', 12, 12, 0, 1);
  const can = (b) => C.targetsFor(s, d).some((t) => t.dst === b.id);
  assert.ok(can(near)); assert.ok(!can(far)); assert.ok(can(up), 'another level');
  const q = (b) => ({ when: [when('night', 'is')], then: { dst: b.id, act: 'run' } });
  assert.match(rule(s, d, q(far)).reason, /too far/);
  const bench = put(s, 'poweredbellows', 45, 12); bench.motor = 1;
  assert.ok(!can(bench)); const mid = put(s, 'accumulator', 28, 12);
  for (const [x, y] of [[a, mid], [mid, bench]]) { const r = applyCommand(s, { t: 'wire', a: x.id, b: y.id }); assert.ok(r.ok, r.reason); }
  assert.ok(can(bench), 'on its wire'); const id = add(s, d, { when: [when('night', 'is')], then: { dst: bench.id, act: 'stop' } }); assert.equal(state(s, d, id).why, null);
  assert.ok(applyCommand(s, { t: 'unwire', a: mid.id, b: bench.id }).ok); run(s, 20);
  assert.equal(state(s, d, id).why.key, 'ctl.why.far'); assert.equal(state(s, d, id).why.fix, 'wire');
  const bad = (r) => { const v = rule(s, d, r); assert.equal(v.ok, false, JSON.stringify(r)); assert.match(v.reason, /^[a-z][^{}]+$/); };
  bad({ when: [when('night', 'is')], then: { dst: d.id, act: 'run' } }); bad({ when: [when('night', 'is')], then: { dst: near.id, act: 'lock' } }); bad({ when: [when('night', 'above', 3)], then: { dst: near.id, act: 'run' } });
  bad({ when: [when('hour', 'above', 24)], then: { dst: near.id, act: 'run' } }); bad({ when: [when(`gauge:${near.id}`, 'above', 3)], then: { dst: near.id, act: 'run' } }); bad({ when: [when('stock:moonbeam', 'above', 3)], then: { dst: near.id, act: 'run' } });
  bad({ when: [when('season', 'is', 4)], then: { dst: near.id, act: 'run' } }); bad({ when: [when('night:3', 'is')], then: { dst: near.id, act: 'run' } }); bad({ when: [when('night', 'is')], then: { dst: 9999, act: 'run' } });
});

test('tell me: one short message, at most once a day for each rule', () => {
  const s = scene(), { d } = powered(s);
  add(s, d, { when: [when('stock:ingot', 'below', 10)], then: { dst: 'me', act: 'tell' }, hold: 1 });
  const flip = () => { s.rt.stock.ingot = 5; run(s, 20); s.rt.stock.ingot = 60; run(s, 20); };
  flip(); flip(); flip();
  const L = letters(s, 'desk'); assert.equal(L.length, 1); assert.equal(L[0].data.text, 'The stock of ingots is under 10. It reads 5 now.');
  s.tick += TICKS_PER_DAY; s.tick -= s.tick % 10; flip(); assert.equal(letters(s, 'desk').length, 2, 'the next day it may again');
});

test('bells: a desk rings for danger and people shelter; an alarm that rings a bell does not hold itself up', () => {
  const s = scene(), { d } = powered(s), bell = put(s, 'alarmbell', 45, 45);
  add(s, d, { when: [when('raid', 'is')], then: { dst: bell.id, act: 'ring' }, hold: 1 });
  raid(s); run(s, 20); assert.ok(M.bellRinging(s, bell)); assert.equal(alertLevel(s), 'shelter');
  s.raids.length = 0; run(s, 40); assert.ok(!M.bellRinging(s, bell)); assert.equal(alertLevel(s), 'peace', 'stood down');
  // the loop: the alarm rings the bell, the bell must not raise the alarm
  add(s, d, { when: [when('alert', 'is')], then: { dst: bell.id, act: 'ring' }, hold: 1 });
  setAlert(s, 'shelter'); run(s, 20); assert.ok(M.bellRinging(s, bell)); setAlert(s, 'peace'); run(s, 40);
  assert.equal(alertLevel(s), 'peace'); assert.ok(!M.bellRinging(s, bell));
});

test('ghosts: what is taken away rests its rules, its number given to another is not mistaken for it, and the same thing built again is taken up', () => {
  const s = scene(), { d } = powered(s), g = put(s, 'watergauge', 36, 24), f = put(s, 'bellowsfan', 42, 26);
  const id = add(s, d, { when: [when(`gauge:${g.id}`, 'above', 3)], then: { dst: f.id, act: 'run' }, hold: 1 });
  run(s, 20); assert.equal(mode(s, f), 2);
  const fid = f.id; removeBuilding(s, f, true); run(s, 20);
  let q = get(s, d, id); assert.equal(q.then.dst, -1); assert.equal(state(s, d, id).why.key, 'ctl.why.goneDst'); assert.equal(state(s, d, id).why.fix, 'dst'); assert.match(C.ruleWords(s, q), /run the bellows fan that is gone\.$/);
  const l = put(s, 'lantern', 50, 26); assert.equal(l.id, fid, 'its number goes to a lantern'); run(s, 40); assert.equal(mode(s, l), 0, 'which the rule leaves alone');
  const f2 = put(s, 'bellowsfan', 42, 26); assert.equal(get(s, d, id).then.dst, f2.id); run(s, 20); assert.equal(mode(s, f2), 2, 'taken up again');
  removeBuilding(s, g, false); run(s, 20); q = get(s, d, id); assert.equal(q.when[0].src, 'gauge:-'); assert.equal(state(s, d, id).why.key, 'ctl.why.goneSrc'); assert.equal(mode(s, f2), 0, 'the fan is let go');
  assert.match(C.ruleWords(s, q), /^When the water gauge that is gone /);
  assert.ok(rule(s, d, { ...q, on: false }, { id }).ok, 'a ghost rule can still be switched off'); assert.equal(state(s, d, id).why.key, 'ctl.why.off'); assert.ok(rule(s, d, q, { id }).ok);
  assert.equal(rule(s, d, { ...q, id: undefined }).ok, false, 'but not be made anew');
  put(s, 'watergauge', 36, 24); run(s, 20); assert.equal(state(s, d, id).why, null); assert.equal(mode(s, f2), 2);
  // the desk: destroyed and rebuilt it keeps its rules; taken down it does not
  removeBuilding(s, d, true); assert.equal(mode(s, f2), 0, 'let go'); const d2 = put(s, 'controldesk', 32, 32); assert.equal(C.rulesOf(s, d2).length, 1); assert.equal(C.rulesOf(s, d2)[0].id, id);
  removeBuilding(s, d2, false); const d3 = put(s, 'controldesk', 32, 32); assert.equal(C.rulesOf(s, d3).length, 0);
  // a room that is opened up has nothing to read
  const R = room(s, 20, 20, 26, 26); step(s); s.colony.current.p.push([d3.id, 100]); s.colony.current.p.sort((p, r) => p[0] - r[0]);
  const t = add(s, d3, { when: [when(`temp:${R.at}`, 'below', 40)], then: { dst: f2.id, act: 'run' } }); assert.equal(state(s, d3, t).on, true);
  removeBuilding(s, s.bld.find((b) => b && b.def === 'wall' && b.x === 26 && b.y === 23), true); step(s);
  if (!s.rt.room[R.at]) { assert.equal(state(s, d3, t).why.key, 'ctl.why.noRoom'); assert.match(C.ruleWords(s, get(s, d3, t)), /a room that is gone/); }
});

test('levers and sensors work electric machines and set off a sprayer; a desk may switch its own circuit', () => {
  const s = scene(), { d, a } = powered(s);
  // the desk turns off a motor on the wire it lives by: no loop, it stays awake
  const bench = put(s, 'poweredbellows', 36, 34); bench.motor = 1; assert.ok(applyCommand(s, { t: 'wire', a: a.id, b: bench.id }).ok || E.circuitOf(s, bench));
  add(s, d, { when: [when(`store:${a.id}`, 'below', 50)], then: { dst: 'works', act: 'stop' }, hold: 1 });
  const acc = s.colony.current.s.find((e) => e[0] === a.id); acc[1] = 100 * TICKS_PER_HOUR; run(s, 700);
  assert.equal(mode(s, bench), 2); assert.equal(E.circuitOf(s, d).use, 1, 'it asks for nothing now'); assert.ok(C.deskState(s, d).awake);
  acc[1] = 600 * TICKS_PER_HOUR; run(s, 700); assert.equal(mode(s, bench), 0);
  for (const id of ['heater', 'chiller', 'growlamp', 'compressor', 'arctower']) {
    if (!def('structure', id)) continue;
    const b = put(s, id, 50, 50), lv = put(s, 'lever', 52, 53), w = put(s, 'watergauge', 54, 53);
    assert.equal(b.link ?? null, null, `${id}: never linked by itself`);
    assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: lv.id }).ok, id); applyCommand(s, { t: 'lever', bId: lv.id, mode: 2 }); assert.equal(mode(s, b), 2); applyCommand(s, { t: 'lever', bId: lv.id, mode: 0 }); assert.equal(mode(s, b), 0);
    assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: w.id }).ok, id); assert.ok(applyCommand(s, { t: 'setSensor', bId: w.id, act: 'run' }).ok); run(s, 20); assert.equal(mode(s, b), 2, `${id}: dry, so it stands still`);
    assert.equal(M.mechGraph(s).nodes.find((p) => p.id === b.id).on, false, id);
    for (const o of [b, lv, w]) removeBuilding(s, o, false);
  }
});

test('the ready-made rules, filled in with what is really there', () => {
  const s = scene(), { d, a } = powered(s);
  for (const p of PRESETS) { const f = C.presetFit(s, d, p); assert.equal(f.ok, false, p.id); assert.equal(f.why, p.need); assert.match(f.why, /^Needs /); }
  const R = room(s, 20, 20, 27, 26), made = new Set();
  const M1 = { fan: put(s, 'bellowsfan', 22, 21), rad: put(s, 'radiator', 26, 21), gate: put(s, 'gate', 40, 44), lamp: put(s, 'lantern', 44, 40), gauge: put(s, 'watergauge', 31, 45), pump: put(s, 'pump', 30, 44), tank: put(s, 'tank', 36, 46), bench: put(s, 'poweredbellows', 48, 24) };
  for (const b of Object.values(M1)) b.link = null; s.colony.world.mech = [];
  M1.bench.motor = 1;
  if (def('structure', 'sprayer')) put(s, 'sprayer', 25, 24);
  if (def('structure', 'arctower')) put(s, 'arctower', 50, 30);
  const under = put(s, 'lantern', 33, 40, 0, 1); void a;   // in the rock: day and night are one to it
  step(s);
  const want = {
    keeproom: 'When the hall is colder than 18 C, open the radiator.', fulltank: 'When the tank is less than 80% full, run the hand pump.', clearsmoke: 'When the air in the hall is worse than 20 of 100, run the bellows fan.',
    raidgates: 'When raiders are here, bar every gate.', gascorridor: 'When a foe is in the hall and none of ours is there, set off the sprayer.', flood: 'When the water gauge is deeper than 1, run the hand pump.', nightlamps: 'When it is night, light every lamp outside.', savetowers: 'When the accumulator is less than 30% full, turn off every machine with a motor.',
  };
  for (const p of PRESETS) {
    const f = C.presetFit(s, d, p.id);
    if (!f.ok) { assert.ok((p.id === 'gascorridor' && !def('structure', 'sprayer')) || (p.id === 'savetowers' && !def('structure', 'arctower')), p.id + ': ' + f.why); continue; }
    made.add(p.id); const text = C.ruleWords(s, f.rule);
    if (p.id === 'flood') assert.match(text, /^When the water gauge reads deeper than 1, run the hand pump\.$/); else if (!(p.id === 'keeproom' && def('structure', 'heater'))) assert.equal(text, want[p.id]);
    const id = add(s, d, f.rule); assert.equal(C.ruleState(s, get(s, d, id)).why === null || p.id === 'fulltank' || p.id === 'flood', true, `${p.id}: ${JSON.stringify(state(s, d, id).why)}`);
  }
  assert.ok(made.size >= 6);
  s.tick = 23 * TICKS_PER_HOUR + 1; run(s, 150); assert.equal(mode(s, M1.lamp), 0); s.tick = 36 * TICKS_PER_HOUR + 1; run(s, 150); assert.equal(mode(s, M1.lamp), 2, 'dark by day'); assert.equal(lightOf(s, M1.lamp), null); assert.equal(mode(s, under), 0, 'a lamp underground is left alone');
  for (let k = 0; k < 40 && mode(s, M1.fan); k++) { addGas(s, R.at, 'smoke', 20000); run(s, 100); } assert.equal(mode(s, M1.fan), 0, 'smoke: the fan runs');
  // an empty tank runs the pump; a full one rests it
  assert.equal(mode(s, M1.pump), 0); assert.notEqual(pumpState(s, M1.pump), 'stopped');
});

test('a heater and a chiller by rule: on and off, its number, the number given back, and the hint when its own number stops it', { skip: !def('structure', 'heater') }, () => {
  const s = scene(), { d } = powered(s), R = room(s, 20, 20, 26, 26), b = put(s, 'heater', 22, 21);
  step(s);
  const f = C.presetFit(s, d, 'keeproom'); assert.ok(f.ok); assert.equal(C.ruleWords(s, f.rule), 'When the hall is colder than 18 C, turn on the electric heater.');
  const id = add(s, d, { ...f.rule, hold: 1 }); run(s, 20); assert.equal(state(s, d, id).on, roomTempOf(s, s.rt.room[R.at]) < 18); assert.equal(mode(s, b), 0); assert.equal(state(s, d, id).why, null);
  assert.ok(applyCommand(s, { t: 'aim', id: b.id, to: 10 }).ok); assert.equal(state(s, d, id).why.key, 'ctl.why.aim'); assert.equal(state(s, d, id).why.fix, 'aim'); assert.match(state(s, d, id).why.text, /electric heater is set to 10 C itself/);
  // by day 21, by night what the player had set
  const n = add(s, d, { when: [when('night', 'is')], then: { dst: b.id, act: 'set', v: 21 }, hold: 1 });
  assert.equal(C.ruleWords(s, get(s, d, n)), 'When it is night, set the electric heater to 21 C.'); assert.equal(C.ruleElse(s, get(s, d, n)), 'Otherwise the electric heater goes back to its old number.');
  let day = 0; const night = (v) => { s.tick = (v ? 23 : 36) * TICKS_PER_HOUR + 1 + day * TICKS_PER_DAY; if (!v) day++; s.colony.current.t = s.tick; run(s, 20); return CL.aimOf(s, b); };
  assert.equal(night(true), 21); assert.equal(mode(s, b), 0, 'the rule that turns it on and off is another matter'); assert.equal(night(false), 10, 'its old number');
  assert.equal(night(true), 21); assert.ok(applyCommand(s, { t: 'aim', id: b.id, to: 15 }).ok); run(s, 40); assert.equal(CL.aimOf(s, b), 15, 'a hand on the dial'); assert.equal(state(s, d, n).why.key, 'ctl.why.hand'); assert.equal(night(false), 15);
  assert.equal(rule(s, d, { when: [when('night', 'is')], then: { dst: b.id, act: 'set', v: 99 } }).ok, false);
  // a chiller in the north wall cools the room it faces; the rule asks that room
  removeBuilding(s, s.bld.find((o) => o && o.def === 'wall' && o.x === 23 && o.y === 20), false); const c = put(s, 'chiller', 23, 20); removeBuilding(s, b, false); step(s);
  const g = C.presetFit(s, d, 'keeproom'); assert.ok(g.ok, g.why); assert.equal(g.rule.then.dst, c.id); assert.equal(C.ruleWords(s, g.rule), 'When the hall is warmer than 2 C, turn on the chiller.');
});

test('gas the corridor: it sprays when a foe is in and none of ours is, waits while one of ours is, and a lever or a sensor sets a sprayer off too', { skip: !COMMANDS.spray }, () => {
  const s = scene(), { d } = powered(s), R = room(s, 20, 20, 26, 26), b = put(s, 'sprayer', 23, 23), at = (e, x, y) => { e.x = x * 32 + 16; e.y = y * 32 + 16; };
  step(s);
  const f = foe(s, 60, 5), c = man(s, 60, 6), id = add(s, d, { ...C.presetFit(s, d, 'gascorridor').rule, hold: 1 });
  assert.equal(C.ruleWords(s, get(s, d, id)), 'When a foe is in the hall and none of ours is there, set off the sprayer.');
  at(f, 24, 24); run(s, 20); let w = state(s, d, id); assert.equal(w.on, true); assert.equal(w.why.key, 'ctl.why.spray'); assert.equal(w.why.fix, 'load', 'nothing in it');
  CH.stow(s, b, 'spirit+dimroot'); const left = () => (CH.loadOf(s, b) || { left: 0 }).left, full = left();
  run(s, 20); assert.equal(left(), full - 1, 'loaded: it goes off at the next look'); run(s, 200); assert.equal(left(), full - 1, 'and not again at once');
  at(c, 25, 25); run(s, CTL.sprayMin * 10 + 40); assert.equal(left(), full - 1, 'one of ours is in the room'); at(c, 60, 6); run(s, 20); assert.equal(left(), full - 2, 'gone again: it sprays');
  assert.ok(applyCommand(s, { t: 'rule', desk: d.id, id }).ok); s.tick += 6000;
  const lv = put(s, 'lever', 30, 30); assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: lv.id }).ok); applyCommand(s, { t: 'lever', bId: lv.id, mode: 1 }); assert.equal(left(), full - 3, 'a lever thrown'); applyCommand(s, { t: 'lever', bId: lv.id, mode: 0 }); assert.equal(left(), full - 3, 'not when it goes back');
  s.tick += 6000 - s.tick % 10; const h = put(s, 'foehorn', 30, 34); assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: h.id }).ok); run(s, 20); at(f, 31, 35); const was = left(); CH.stow(s, b, 'spirit+dimroot'); run(s, 0); at(f, 60, 5); run(s, 20); s.tick += 6000; const n = left(); at(f, 31, 35); run(s, 20); assert.equal(left(), n - 1, `a horn that hears a foe (${was})`);
});

test('v0.11.1: things and rooms that share a name and a side are numbered, the same after a load; letters stay short', () => {
  const s = scene('TWINS'), { d } = powered(s), names = (l) => l.map((x) => x.name || x.words);
  const c1 = put(s, 'chiller', 30, 12), c2 = put(s, 'chiller', 34, 12), c3 = put(s, 'chiller', 52, 32), q = (id) => ({ when: [when('night', 'is')], then: { dst: id, act: 'run' } });
  assert.equal(C.ruleWords(s, q(c1.id)), 'When it is night, turn on the north chiller 1.'); assert.equal(C.ruleWords(s, q(c2.id)), 'When it is night, turn on the north chiller 2.'); assert.equal(C.ruleWords(s, q(c3.id)), 'When it is night, turn on the east chiller.');
  const t = names(C.targetsFor(s, d)); assert.equal(new Set(t).size, t.length, 'every machine by a name of its own: ' + t);
  // two halls in the north, one in the south
  const r1 = room(s, 24, 14, 29, 19), r2 = room(s, 33, 14, 38, 19), r3 = room(s, 28, 42, 34, 47); initRuntime(s);
  const temp = (r) => ({ when: [when(`temp:${r.at}`, 'below', 18)], then: { dst: c3.id, act: 'stop' } });
  assert.deepEqual([r1, r2, r3].map((r) => C.ruleWords(s, temp(r)).slice(0, 27)), ['When the north hall 1 is co', 'When the north hall 2 is co', 'When the south hall is cold']);
  const src = C.sourcesFor(s, d).map((x) => `${x.name}: ${x.what}`); assert.equal(new Set(src).size, src.length, 'every source by a name of its own: ' + src);
  // one of them taken away: the other needs no number
  removeBuilding(s, c1, false); assert.equal(C.ruleWords(s, q(c2.id)), 'When it is night, turn on the north chiller.'); assert.equal(C.ruleWords(s, q(c3.id)), 'When it is night, turn on the east chiller.');
});

test('save and load: the same rules and the same hash, also half way in a real hold', async () => {
  const s = foundColony({ seed: 'DESK-hold', name: 'Desk Hold', d: 20 });
  for (const t of ['carpentry', 'mechanisms', 'waterworks', 'electricity', 'automatic']) grantTech(s, t);
  tick(s);
  const [cx, cy, z] = holdCentre(s), P2 = [];
  for (let r = 2; r < 20 && P2.length < 5; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r && P2.length < 5; x += 2) {
    const i = idx(x, y, z); if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || !passable(s, i) || s.rt.occ[i] >= 0 || s.rt.occ[i + W] >= 0) continue;
    P2.push(put(s, ['accumulator', 'controldesk', 'gate', 'lantern', 'watergauge'][P2.length], x, y, 0, z));
  }
  const [a, d, g, l, w] = P2; assert.ok(w, 'room to build');
  for (const q of [g, l]) q.link = null;
  s.colony.current.w.push([Math.min(a.id, d.id), Math.max(a.id, d.id), idx(a.x, a.y, z), '', 0]); s.colony.current.n++; s.colony.current.s.push([a.id, 600 * TICKS_PER_HOUR, 0]); E.currentStale(s); tick(s);
  assert.ok(C.deskState(s, d).awake);
  add(s, d, { when: [when(`gauge:${w.id}`, 'below', 3), when('stock:ingot', 'below', 1, true)], join: 'or', then: { dst: l.id, act: 'run' }, hold: 5 }); add(s, d, { when: [when('raid', 'is')], then: { dst: 'gates', act: 'lock' } });
  raid(s); for (let k = 0; k < 333; k++) tick(s);
  // the screen's copy of the hold (core/mirror.js) says the same, and an order given while the game is paused shows on it at once
  const m = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) }), src = new MirrorSource(s, { bus: BUS, onRender: onRenderDirty }), post = (full) => applyPatch(m, structuredClone(src.collect({ full }).patch), { mark: () => {} });
  post(true); const r = rule(s, d, { when: [when('night', 'is')], then: { dst: g.id, act: 'open' } }); assert.ok(r.ok); src.ack(1, r); post(false);
  const tell = (x) => JSON.stringify([C.rulesOf(x, d.id).map((q) => [C.ruleWords(x, q), C.ruleElse(x, q), C.ruleState(x, q)]), C.sourcesFor(x, d.id), C.targetsFor(x, d.id), PRESETS.map((p) => C.presetFit(x, d.id, p)), C.deskState(x, d.id)]);
  assert.equal(C.rulesOf(m, d.id).length, 3); assert.equal(tell(m), tell(s)); assert.equal(stateHash(m), stateHash(s)); src.dispose();
  assert.ok(applyCommand(s, { t: 'rule', desk: d.id, id: r.id }).ok);
  forgetPristine();
  const t = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(t), stateHash(s)); assert.deepEqual(C.rulesOf(t, d.id), C.rulesOf(s, d.id)); assert.equal(C.rulesOf(t, d.id).length, 2);
  for (let k = 0; k < 1500; k++) { tick(s); tick(t); }
  assert.equal(stateHash(t), stateHash(s), 'they run on alike'); assert.deepEqual(checkState(s), []);
  assert.deepEqual(C.rulesOf(t, d.id).map((q) => C.ruleWords(t, q)), C.rulesOf(s, d.id).map((q) => C.ruleWords(s, q)));
});

test('nothing at all without a rule: no record, no change of the hash', () => {
  const s = scene('NONE'); put(s, 'gate', 40, 30); put(s, 'controldesk', 32, 32);
  for (let k = 0; k < 40; k++) { step(s); }
  assert.equal(s.colony.world.ctl, undefined);
  const h = stateHash(s); s.tick -= 0; C.controlSystem(s); C.sourcesFor(s, s.bld[1]); C.targetsFor(s, s.bld[1]); for (const p of PRESETS) C.presetFit(s, s.bld[1], p); assert.equal(stateHash(s), h, 'reads change nothing');
  const src = readFileSync(new URL('../../js/game/world/control.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Math\.random|Date\b|performance\.|setTimeout/);
});

test('the time it takes: twenty rules on three desks', { timeout: 120000 }, () => {
  const s = scene('TIME'), { d } = powered(s), R = room(s, 20, 20, 27, 26), desks = [d];
  const g = put(s, 'watergauge', 36, 24), h = put(s, 'foehorn', 40, 24), gate = put(s, 'gate', 40, 44), T = [];
  for (let k = 0; k < 60; k++) T.push(put(s, k % 3 ? 'lantern' : 'bellowsfan', 34 + (k % 10) * 2, 48 + ((k / 10) | 0)));
  for (const x of [28, 29]) { const e = put(s, 'controldesk', x, 32); desks.push(e); }
  step(s);
  for (const e of desks) if (!s.colony.current.p.some((p) => p[0] === e.id)) { s.colony.current.p.push([e.id, 100]); s.colony.current.p.sort((p, q) => p[0] - q[0]); }
  const W1 = [['night', 'is'], ['raid', 'is'], [`foes:${R.at}`, 'is'], [`ours:${R.at}`, 'is'], [`temp:${R.at}`, 'above', 4], [`air:${R.at}`, 'above', 20], [`gauge:${g.id}`, 'above', 3], [`gauge:${h.id}`, 'below', 6], ['stock:ingot', 'below', 20]];
  for (let k = 0; k < 20; k++) add(s, desks[k % 3], { when: [when(...W1[k % W1.length]), when(...W1[(k + 4) % W1.length])].map((c) => ({ ...c, not: k % 2 === 1 })), join: k % 3 ? 'and' : 'or', then: k % 5 === 4 ? { dst: k % 2 ? 'gates' : 'lamps', act: k % 2 ? 'lock' : 'run' } : { dst: T[k * 2].id, act: k % 2 ? 'stop' : 'run' }, hold: 1 });
  void gate; for (let k = 0; k < 40; k++) { man(s, 22 + (k % 5), 22); foe(s, 60, 10 + k); }
  // the same stretch five times over; the best time of each tick leaves out what else the machine was busy with
  const keep = JSON.stringify([s.colony.world, s.colony.current]), T0 = s.tick, n = 6000, best = new Float64Array(n).fill(1e9);
  for (let rep = 0; rep < 5; rep++) {
    s.tick = T0; [s.colony.world, s.colony.current] = JSON.parse(keep);
    for (let k = 0; k < n; k++) { s.tick++; if (k % 200 === 0) s.L.fluid[idx(37, 24, Z)] = (k / 200) % 2 ? 6 : 0; const t = performance.now(); C.controlSystem(s); best[k] = Math.min(best[k], performance.now() - t); }
  }
  const mean = best.reduce((p, q) => p + q, 0) / n, top = Math.max(...best);
  console.log(`# control desk: mean ${mean.toFixed(4)} ms a tick, worst tick ${top.toFixed(3)} ms`);
  assert.ok(mean < 0.05, `mean ${mean}`); assert.ok(top < 2, `spike ${top}`);
  const empty = scene('E'); const t = performance.now(); for (let k = 0; k < 200000; k++) C.controlSystem(empty); assert.ok((performance.now() - t) / 200000 < 0.002, 'nothing without a rule');
});

test('a gate barred against raiders: it waits for whoever walks in, then a letter names who is still out and one tap lets them in', () => {
  const s = scene(), { d } = powered(s);
  for (let x = 24; x <= 40; x++) { put(s, 'wall', x, 24); put(s, 'wall', x, 40); }
  for (let y = 25; y < 40; y++) { put(s, 'wall', 24, y); if (y !== 32) put(s, 'wall', 40, y); }
  const g = put(s, 'gate', 40, 32), ada = man(s, 44, 32), bo = man(s, 50, 50), cy = man(s, 30, 30), dan = man(s, 52, 50);
  bo.name = 'Bo Stone'; cy.name = 'Cy Reed'; dan.name = 'Dan Ash'; dan.drafted = true;
  const id = add(s, d, { when: [when('raid', 'is')], then: { dst: 'gates', act: 'lock' }, hold: 1 });
  ada.path = { tiles: Uint32Array.from([43, 42, 41, 40, 39, 38].map((x) => idx(x, 32, Z))), i: 0 };
  cy.path = { tiles: Uint32Array.from([39, 40, 41, 42].map((x) => idx(x, 32, Z))), i: 0 };   // on the way out: nobody waits for that
  raid(s); run(s, 20);
  assert.equal(mode(s, g), 0, 'she is walking in'); assert.equal(state(s, d, id).why.key, 'ctl.why.coming'); assert.match(state(s, d, id).why.text, /^Ada is on the way in through the iron-bound gate/);
  const mid = JSON.stringify(s.colony.world.ctl);
  ada.x = 38 * 32 + 16; ada.path = null; run(s, 20);
  assert.equal(mode(s, g), 2, 'barred behind her');
  const at = [[ada, 38, 32], [bo, 50, 50], [cy, 30, 30], [dan, 52, 50]], still = () => { const l = s.raids.map((q) => ({ ...q })); step(s); s.raids.splice(0, s.raids.length, ...l); for (const [c, x, y] of at) { c.x = x * 32 + 16; c.y = y * 32 + 16; c.path = null; } };
  still(); run(s, 20);   // one whole tick: the map's parts are worked out again
  const l = ((s.st && s.st.letters) || []).filter((x) => x.inc === 'deskshut');
  assert.equal(l.length, 1); assert.match(l[0].text, /^Bo is outside, and the iron-bound gate is barred\. Open it for an hour\?$/, 'not Dan, whom the player sent out');
  run(s, 700); assert.equal(s.st.letters.filter((x) => x.inc === 'deskshut').length, 1, 'once');
  assert.equal(s.st.letters.filter((x) => x.inc === 'mechshut').length, 0);
  const r = applyCommand(s, { t: 'letter', id: l[0].id, choice: 0 }); assert.ok(r.ok, r.reason);
  assert.equal(mode(s, g), 0, 'at once'); assert.equal(state(s, d, id).why.key, 'ctl.why.letIn');
  bo.x = 35 * 32 + 16; bo.y = 35 * 32 + 16; run(s, 590); assert.equal(mode(s, g), 0); run(s, 40); assert.equal(mode(s, g), 2, 'and barred again');
  s.raids.length = 0; run(s, 40); assert.equal(mode(s, g), 0); assert.equal(s.colony.world.ctl.g, undefined, 'nothing is left of it');
  // whoever never gets through does not hold it open for ever
  bo.x = 44 * 32 + 16; bo.y = 32 * 32 + 16; bo.path = { tiles: Uint32Array.from([43, 42, 41, 40, 39].map((x) => idx(x, 32, Z))), i: 0 };
  raid(s); run(s, 100); assert.equal(mode(s, g), 0); run(s, CTL.comeIn * 10); assert.equal(mode(s, g), 2);
  assert.ok(mid.includes('"in"'));
});
