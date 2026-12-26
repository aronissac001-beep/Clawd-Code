// v0.10.1 MART: the machines' art and sound (js/engine/art/machines2.js, js/engine/audio/machines.js). Pure parts only:
// which look a structure has, the state it shows, the render clock (paused, Reduce motion, speed by share), the drive
// shares, the frame tally the gear loop reads, and that drawing never writes the sim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, stateHash } from '../../js/game/core/state.js';
import { idx, TER } from '../../js/game/core/grid.js';
import { addBuilding } from '../../js/game/core/apply.js';
import * as ME from '../../js/game/world/mechanisms.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import * as UT from '../../js/data/structures/utility.js';
import { setMech2 } from '../../js/game/world/mech2flag.js';
import * as M from '../../js/engine/art/machines2.js';
import { ART } from '../../js/engine/art/keys.js';
import { ALL_PARTS } from '../../js/engine/art/index.js';
import { ICON_NAMES, iconBits } from '../../js/ui/icons.js';
import { SFX_NAMES } from '../../js/engine/audio.js';
import { MV, loopTarget, LOOP_MAX, machineSound, MACHINE_SFX } from '../../js/engine/audio/machines.js';

const Z = 2;
function hold() {
  installSim({ stage: '2', reset: true });
  const s = createColony(11, { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
  for (let y = 2; y < 20; y++) for (let x = 2; x < 24; x++) s.L.terrain[idx(x, y, Z)] = TER.FLOOR ?? s.L.terrain[idx(0, 0, 4)];
  return s;
}
const put = (s, def, x, y, rot = 0) => addBuilding(s, def, x, y, rot, null, { z: Z, st: 'done' });
/** Run the clock from t0 for sec seconds at 30 frames a second; ticking or standing. */
function run(s, t0, sec, ticking, still = false) { let t = t0; for (let k = 0; k < sec * 30; k++) { t += 1 / 30; if (ticking && k % 3 === 0) s.tick++; M.tickClock({ time: t, reduceMotion: still }, s); } return t; }

test('every look is drawn, every sensor row and gate has one, and the keys are registered', () => {
  for (const k of ['lever', 'plate', 'woodgate', 'irongate', 'woodsluice', 'ironsluice', 'water', 'heat', 'air', 'foe', 'bell', 'axle', 'gearbox', 'treadwheel', 'waterwheel', 'windmill', 'fan']) assert.equal(typeof M.MACH[k], 'function', k);
  assert.equal(M.lookOf('lever'), 'lever'); assert.equal(M.lookOf('gate'), 'irongate'); assert.equal(M.lookOf('woodgate'), 'woodgate'); assert.equal(M.lookOf('wall'), null);
  for (const [id, row] of Object.entries(UT.SENSOR || {})) { assert.equal(M.lookOf(id), row.senses, id); assert.ok(ART['struct.' + id], id); }
  assert.ok(ALL_PARTS.machine2);
  for (const n of ['lever', 'sensorwater', 'sensorheat', 'sensorair', 'sensorfoe', 'bell', 'axle', 'wire']) { assert.ok(ICON_NAMES.includes('mach.' + n), n); assert.ok(iconBits('mach.' + n).some((r) => r)); }
  for (const n of MACHINE_SFX) assert.ok(SFX_NAMES.includes(n));
});

test('every look paints distinct states and frames', () => {
  const sig = (look, v, n, ns = false) => { let q = 7; const f = (x) => { q = (Math.imul(q, 33) + (typeof x === 'string' ? [...x].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 1) : Math.round(x * 8))) | 0; };
    const p = new Proxy({ ox: 0, oy: 0 }, { get: (o, k) => (k in o ? o[k] : (...a) => { f(String(k)); a.flat().forEach((x) => f(x ?? 0)); }) }); M.MACH[look](p, { W: 32, H: 32, v, n, rot: 0, ns }); return q; };
  for (const k of ['lever', 'woodgate', 'irongate', 'woodsluice', 'ironsluice']) assert.equal(new Set([0, 1, 2].map((v) => sig(k, v, 0))).size, 3, k);
  for (const k of ['woodgate', 'irongate']) assert.equal(new Set([0, 1, 2].map((v) => sig(k, v, 0, true))).size, 3, k + ' north-south');
  for (const k of ['plate', 'water', 'heat', 'air', 'foe', 'bell']) assert.notEqual(sig(k, 0, 0), sig(k, 1, 0), k);
  for (const k of ['axle', 'gearbox', 'treadwheel', 'waterwheel', 'windmill']) assert.equal(new Set([0, 1, 2, 3].map((n) => sig(k, 0, n))).size, 4, k);
});

test('the clock: turns with the tick, speed follows the share, stops when paused, still under Reduce motion', () => {
  const s = { tick: 0 }, count = (sh, sec, on, still, t) => { let n = 0, last = M.frameOf(sh); for (let k = 0; k < sec * 30; k++) { t.v = run(s, t.v, 1 / 30, on, still); const f = M.frameOf(sh); if (f !== last) n++; last = f; } return n; };
  const t = { v: 0 };
  run(s, 0, 0.2, true); t.v = 0.2;
  const full = count(1, 4, true, false, t), half = count(0.5, 4, true, false, t);
  assert.ok(full > 30 && Math.abs(half - full / 2) <= 3, `full ${full}, half ${half}`);
  assert.equal(count(0, 2, true, false, t), 0, 'no power, no turn');
  t.v = run(s, t.v, 1, false);
  assert.equal(count(1, 2, false, false, t), 0, 'paused');
  t.v = run(s, t.v, 0.1, true, true);
  assert.equal(count(1, 2, true, true, t), 0, 'Reduce motion'); assert.equal(M.frameOf(1), 0);
});

test('the state of a lever, gate and drive is read from the hold, and reading writes nothing', () => {
  const s = hold();
  const lv = put(s, 'lever', 5, 5), gt = put(s, 'gate', 8, 5);
  gt.link = lv.id;
  for (const m of [0, 1, 2]) { ME.setLever(s, lv.id, m); assert.equal(M.machState(s, lv), m); assert.equal(M.machState(s, gt, 'irongate', 2, 1), m); }
  const wheel = put(s, 'windmill', 3, 10), ax = put(s, 'axle', 5, 10, 1), h1 = put(s, 'triphammer', 6, 10), lone = put(s, 'axle', 15, 15);
  const mill = put(s, 'waterwheel', 18, 5);
  const before = stateHash(s);
  M.tickClock({ time: 100 }, s);
  assert.equal(M.shareOf(s, lone), 0, 'a shaft joined to nothing stands');
  assert.equal(M.shareOf(s, h1), 0, 'a windmill under rock makes nothing, so its hammer stands'); assert.equal(M.shareOf(s, ax), 0); assert.equal(M.shareOf(s, wheel), 0);
  assert.equal(M.shareOf(s, mill), 1, 'a lone water wheel turns with the river');
  assert.equal(stateHash(s), before);
});

test('an overloaded drive turns slower than a light one', () => {
  const s = hold();
  put(s, 'waterwheel', 3, 5); const a = put(s, 'axle', 5, 5, 1); put(s, 'gearbox', 6, 5);
  M.tickClock({ time: 200 }, s);
  assert.equal(M.shareOf(s, a), 1);
  put(s, 'triphammer', 7, 5); put(s, 'triphammer', 6, 4);   // 16 wanted of 10
  M.tickClock({ time: 201 }, s);
  assert.ok(M.shareOf(s, a) > 0.5 && M.shareOf(s, a) < 0.7, String(M.shareOf(s, a)));
});

test('MECH2 parts: a sensor and its bell, a held lamp and a held fan show what the hold holds', () => {
  setMech2(true);
  try {
    const s = hold(), sn = put(s, 'watergauge', 5, 5), bell = put(s, 'alarmbell', 7, 5), fan = put(s, 'bellowsfan', 9, 5), lamp = put(s, 'damplamp', 11, 5), wg = put(s, 'woodgate', 13, 5);
    bell.link = sn.id;
    assert.equal(M.machState(s, sn), 0); assert.equal(M.machState(s, bell), 0); assert.equal(M.lampOut(s, lamp), false);
    M.tickClock({ time: 300 }, s); assert.equal(M.shareOf(s, fan), 0.5, 'cranked by hand');
    ensureWorld(s).mech = [[sn.id, 1], [fan.id, 2], [lamp.id, 2], [wg.id, 2]];
    assert.equal(M.machState(s, sn), 1); assert.equal(M.machState(s, bell), 1); assert.equal(M.lampOut(s, lamp), true); assert.equal(M.shareOf(s, fan), 0);
    assert.equal(M.machState(s, wg, 'woodgate', 2, 1), 2);
  } finally { setMech2(null); }
});

test('the gear loop: quiet, capped, one source, released, silent when muted or saving battery', () => {
  assert.equal(loopTarget(0), 0); assert.ok(loopTarget(1) < loopTarget(8)); assert.equal(loopTarget(500), LOOP_MAX); assert.ok(LOOP_MAX <= 0.1);
  let made = 0, played = [];
  const node = () => ({ gain: { value: 0, setTargetAtTime() {} }, pan: { setTargetAtTime() {} }, connect() {}, disconnect() {}, start() {}, stop() {} });
  const c = { currentTime: 1, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: () => { made++; return node(); }, createGain: node, createStereoPanner: node };
  const eng = { ctx: c, ready: true, muted: false, sfxBus: {}, play: (k) => played.push(k) }, view = { x0: 0, x1: 640 };
  const frame = (n) => { MV.n = n; MV.x = n * 100; c.currentTime += 0.3; machineSound.tick(eng, view, false); };
  frame(0); assert.equal(made, 0, 'nothing turning, nothing made');
  for (let k = 0; k < 10; k++) frame(4); assert.equal(made, 1); assert.equal(MV.n, 0, 'the tally is taken each frame');
  for (let k = 0; k < 30; k++) frame(0); assert.equal(machineSound.src, null, 'released');
  MV.cue.push({ k: 'clunk', x: 10 }); frame(0); assert.deepEqual(played, ['clunk']);
  frame(4); assert.equal(made, 2); eng.muted = true; MV.cue.push({ k: 'clunk', x: 10 }); frame(4); assert.equal(machineSound.src, null); assert.equal(played.length, 1);
  eng.muted = false; MV.n = 4; c.currentTime += 0.3; machineSound.tick(eng, view, true); assert.equal(machineSound.src, null, 'Battery saver');
});
