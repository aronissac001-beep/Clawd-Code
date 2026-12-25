// v0.9 ATM: atmospherics (flag ATMOS2, forced on per test with world/atmos2.js setAtmos2 and back after). The room air
// model: smoke gathers in a closed room with a forge, a chimney clears it, an opening clears it, the thoughts and the
// work slowdown follow it, damp gathers in a deep dead end, the read API (airAt, roomAirInfo, weatherNow) and its words,
// the render particle budget, determinism, a save round trip and the flag-off guarantee. Small 32 x 32 x 5 holds: rock
// everywhere, rooms carved on level Z = 2 (two levels under the surface zS = 4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW, W } from '../../js/game/core/grid.js';
import { roomTiles } from '../../js/game/world/rooms.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { validate } from '../../js/data/schema.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { ATMOS2 as FLAG } from '../../js/game/core/flags.js';
import { ATMOS2 as A2 } from '../../js/data/atmos2.js';
import { workHooks } from '../../js/game/work/jobs.js';
import * as M from '../../js/game/world/atmos2.js';
import { roomAirLine, airLine, weatherLine } from '../../js/ui/atmos2text.js';
import { moteBudget } from '../../js/engine/render/atmos2fx.js';

const Z = 2;
const on = (fn) => { M.setAtmos2(true); try { return fn(); } finally { M.setAtmos2(null); } };
const off = (fn) => { M.setAtmos2(false); try { return fn(); } finally { M.setAtmos2(null); } };

/** Room A x 2-12, y 2-8 (door at (13, 5) to a corridor east to the map edge: outdoors); room B x 2-12, y 10-14 sealed (a dead end). */
function hold(seed, opts = {}) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 2; y <= 14; y++) for (let x = 2; x <= 12; x++) if (y !== 9) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;
  for (let x = 13; x < 32; x++) s.L.terrain[idx(x, 5, Z)] = TER.ROUGH;
  if (opts.bDoor) s.L.terrain[idx(7, 9, Z)] = TER.ROUGH;
  s.L.fog.fill(255);
  s.tick = 10 * TICKS_PER_HOUR;
  initRuntime(s);
  setHoldCentre(s, 6, 5, Z);
  done(s, 'door', 13, 5);
  if (opts.bDoor) done(s, 'door', 7, 9);
  return s;
}
const done = (s, def, x, y, init = {}) => addBuilding(s, def, x, y, 0, null, { st: 'done', z: Z, ...init });
const settle = (s) => { initRuntime(s); return s; };
const rid = (s, x, y) => s.rt.room[idx(x, y, Z)];
const steps = (s, n) => { for (let k = 0; k < n; k++) M.atm2Step(s); return s; };
function person(s, x, y) {
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(x), y: ctrW(y), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = 0;
  c.sched.fill(1);
  c.custom = true;
  s.col.push(c);
  return c;
}
const has = (c, id) => c.thoughts.some((t) => t[0] === id);

test('ATM data: two thought rows, validated; the flag ships on (v0.9.7)', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(FLAG, true);   // v0.9.7 ships it on
  for (const id of ['smoky_room', 'damp_room', 'choking_smoke', 'fresh_air']) assert.ok(CONTENT.get('thought', id), id);
});

test('smoke gathers in a closed forge room, settles where roomAirInfo says, and the words name the fix', () => on(() => {
  const s = hold('ATM-GATHER');
  done(s, 'forge', 5, 4);
  settle(s);
  const a = rid(s, 4, 4);
  assert.ok(a > 0);
  const info0 = M.roomAirInfo(s, a);
  assert.equal(info0.smoke, 0);
  assert.equal(info0.made, A2.src.bench);
  assert.equal(info0.clear, A2.clear.base + A2.clear.door, 'one door');
  steps(s, 5);
  const s5 = M.roomAirInfo(s, a).smoke;
  steps(s, 60);
  const info = M.roomAirInfo(s, a);
  assert.ok(info.smoke > s5 && s5 > 0, `gathers: ${s5} -> ${info.smoke}`);
  assert.ok(Math.abs(info.smoke - info.settles) <= 8, `settles near ${info.settles}: ${info.smoke}`);
  assert.equal(info.level, 'smoky');
  assert.equal(info.reason, 'nochimney');
  assert.equal(info.fix, 'atm2.fix.nochimney');
  assert.deepEqual(info.fires, [['forge', 1]]);
  const line = roomAirLine(s, a);
  assert.match(line, /Smoky/); assert.match(line, /No chimney: build one or open a vent/);
  assert.equal(M.airAt(s, idx(4, 4, Z)).smoke, info.smoke, 'airAt reads the room line');
  assert.ok(M.airAt(s, idx(4, 4, Z)).fresh < 255);
  assert.match(airLine(s, idx(4, 4, Z)), /Smoky air/);
  assert.equal(M.roomAirInfo(s, rid(s, 4, 12)).smoke, 0, 'the sealed room next door stays clear');
}));

test('a chimney clears the room; opening more doors clears it too', () => on(() => {
  const s = hold('ATM-CHIMNEY');
  done(s, 'forge', 5, 4);
  settle(s);
  const a = rid(s, 4, 4);
  steps(s, 60);
  const smoky = M.roomAirInfo(s, a).smoke;
  assert.ok(smoky >= A2.smoky);
  const ch = done(s, 'chimney', 2, 3);
  settle(s);
  assert.equal(M.roomAirInfo(s, a).chimney, true);
  steps(s, 40);
  const after = M.roomAirInfo(s, a);
  assert.ok(after.smoke < A2.haze, `chimney clears: ${smoky} -> ${after.smoke}`);
  assert.equal(after.level, 'clear');
  assert.equal(after.reason, null);
  // without the chimney but with the dead-end room opened onto it (two doors): clears faster than one door
  removeBuilding(s, ch, false);
  settle(s);
  const one = M.roomAirInfo(s, a).clear;
  const s2 = hold('ATM-CHIMNEY', { bDoor: true });
  done(s2, 'forge', 5, 4); settle(s2);
  assert.ok(M.roomAirInfo(s2, rid(s2, 4, 4)).clear > one, 'another door clears more');
}));

test('the thoughts follow the smoke (smoky, choking, fresh air) and work slows in smoke', () => on(() => {
  const s = hold('ATM-THOUGHT');
  done(s, 'forge', 5, 4); done(s, 'kiln', 9, 3); done(s, 'forge', 5, 7);
  settle(s);
  const c = person(s, 4, 4), out = person(s, 20, 5);
  steps(s, 8);
  assert.ok(has(c, 'smoky_room') || has(c, 'choking_smoke'));
  assert.ok(!has(out, 'smoky_room') && !has(out, 'choking_smoke'), 'outdoors has no room smoke');
  steps(s, 80);
  assert.ok(M.roomAirInfo(s, rid(s, 4, 4)).smoke >= A2.choking, 'three benches choke a one-door room');
  assert.ok(has(c, 'choking_smoke') && !has(c, 'smoky_room'));
  assert.equal(M.smokeWorkPct(c), A2.chokingPct);
  M.ensureAtm2Hook();
  const sp = workHooks().speed;
  assert.ok(sp.atm2);
  const v = sp(s, c, null), w = sp(s, out, null);
  assert.equal(v, Math.max(1, Math.floor((w * A2.chokingPct) / 100)), 'choking smoke slows work');
  M.ensureAtm2Hook();
  assert.equal(workHooks().speed, sp, 'wrapped once');
  c.x = ctrW(20); c.y = ctrW(5);   // walks out
  steps(s, 1);
  assert.ok(!has(c, 'choking_smoke') && has(c, 'fresh_air'));
  assert.equal(M.smokeWorkPct(c), 100);
}));

test('damp gathers in a deep sealed dead end (mild), a fire dries it', () => on(() => {
  const s = hold('ATM-DAMP');
  settle(s);
  const b = rid(s, 4, 12), c = person(s, 4, 12);
  steps(s, A2.dampAt + 5);
  const info = M.roomAirInfo(s, b);
  assert.ok(info.stale && info.damp >= A2.dampAt, `damp ${info.damp}`);
  assert.equal(info.reason, 'damp');
  assert.ok(has(c, 'damp_room'));
  assert.equal(M.smokeWorkPct(c), 100, 'damp is mood only');
  assert.ok(CONTENT.get('thought', 'damp_room').value >= -2, 'mild');
  done(s, 'brazier', 8, 12, { fuel: TICKS_PER_DAY }); settle(s);
  steps(s, 30);
  assert.ok(M.roomAirInfo(s, b).damp < A2.dampAt);
  assert.ok(!has(c, 'damp_room'));
}));

test('weatherNow and its line', () => on(() => {
  const s = foundColony({ seed: 'ATM-WX', name: 'Ember Hold' });
  step(s, 600);
  const w = M.weatherNow(s);
  assert.equal(typeof w.kind, 'string'); assert.equal(typeof w.temp, 'number');
  assert.ok(w.wind.from >= 0 && w.wind.from < 8 && w.wind.speed >= 0 && w.wind.speed <= 255);
  assert.ok(w.next === null || (typeof w.next.kind === 'string' && w.next.hours >= 0));
  assert.match(weatherLine(s), /\sC/);
}));

test('weather particles are bounded and thin under Battery saver, none under Reduce motion', () => {
  const big = moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: false, surface: 1, strategic: false });
  assert.ok(big > 0 && big <= A2.motes, `${big}`);
  const saver = moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: true, surface: 1, strategic: false });
  assert.ok(saver <= big >> 1);
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: true, battery: false, surface: 1, strategic: false }), 0);
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: false, surface: 0, strategic: false }), 0, 'none underground');
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 0.05, reduce: false, battery: false, surface: 1, strategic: false }), 0, 'calm');
});

test('deterministic through the sim, and a save round trip plays on to the same hash', () => on(() => {
  const run = () => {
    const s = hold('ATM-DET');
    done(s, 'forge', 5, 4); done(s, 'campfire', 9, 7, { fuel: TICKS_PER_DAY });
    settle(s);
    person(s, 4, 4); person(s, 4, 12);
    step(s, 1200);
    return s;
  };
  const s0 = run();
  assert.ok(s0.colony.world.atm2 && s0.colony.world.atm2.rm.length >= 1, 'the tick system made the record');
  assert.equal(stateHash(run()), stateHash(s0), 'deterministic');
  // a founded hold: a forge in a sealed cavity (a room) fills it; save, load, play on
  const s = foundColony({ seed: 'ATM-SAVE', name: 'Ember Hold' });
  step(s, 60);
  const rec = s.rt.rooms.find((r) => r && r.n >= 20);
  assert.ok(rec, 'a sealed room');
  const t = roomTiles(s, rec.id).find((i) => s.rt.room[i + 1] === rec.id && s.rt.room[i + W] === rec.id && s.rt.room[i + W + 1] === rec.id);
  addBuilding(s, 'forge', t % W, (t / W) | 0, 0, null, { st: 'done' });
  step(s, 1200);
  assert.ok(s.colony.world.atm2 && s.colony.world.atm2.rm.some((r) => r[1] > 0), 'smoke in the cavity');
  const h = stateHash(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), h);
  assert.deepEqual(s2.colony.world.atm2, s.colony.world.atm2);
  step(s, 900); step(s2, 900);
  assert.equal(stateHash(s2), stateHash(s), 'continues the same');
}));

test('ATMOS2 off: no record, no thoughts, no hook; the same hash as before', () => {
  const run = () => {
    const s = hold('ATM-LEGACY');
    done(s, 'forge', 5, 4); done(s, 'kiln', 9, 3);
    settle(s);
    person(s, 4, 4);
    step(s, 900);
    return s;
  };
  const s = off(run);
  assert.equal(s.colony.world.atm2, undefined);
  assert.ok(!s.col.some((c) => has(c, 'smoky_room') || has(c, 'choking_smoke') || has(c, 'damp_room')));
  assert.equal(off(() => stateHash(run())), stateHash(s), 'deterministic');
  const g = on(() => stateHash(run()));
  assert.notEqual(g, stateHash(s), 'the flag does change play');
  // a fresh install with the flag off: the work hook is not wrapped
  off(() => { installSim({ stage: '2', reset: true }); step(createColony('ATM-HOOK', { w: 32, d: 5, zS: 4, terrain: TER.ROCK }), 120); });
  assert.ok(!workHooks().speed.atm2, 'no hook while off');
});
