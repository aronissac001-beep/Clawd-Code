// v0.9 ATM: atmospherics you can read (js/game/world/atmos2.js over the one gas model, gas.js): what the room card and airAt say of
// a smoky room and a cleared one, the thoughts and the slower work, the words, the weather line, the budget of the wind motes, and
// a save round trip. The model itself is tested in gas.test.mjs. Small 32 x 32 x 5 holds: rock everywhere, rooms on level Z = 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW, W, H } from '../../js/game/core/grid.js';
import { roomTiles } from '../../js/game/world/rooms.js';
import { addBuilding } from '../../js/game/core/apply.js';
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
import * as G from '../../js/game/world/gas.js';
import { AIR3 } from '../../js/data/flow3.js';
import { roomAirLine, airLine, weatherLine } from '../../js/ui/atmos2text.js';
import { moteBudget } from '../../js/engine/render/atmos2fx.js';
import { WeatherLayer } from '../../js/engine/render/weather.js';

const Z = 2;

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
/** Air steps alone, `h` hours of them (nobody moves, nothing burns down). */
const hours = (s, h) => { for (let k = 0; k < (h * TICKS_PER_HOUR) / AIR3.every; k++) { s.tick += AIR3.every; G.gasStep(s); } return s; };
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

test('smoke gathers in a closed forge room: the card says how much, why and the fix', () => {
  const s = hold('ATM-GATHER');
  done(s, 'forge', 5, 4);
  settle(s);
  const a = rid(s, 4, 4), i = idx(4, 4, Z);
  assert.deepEqual([M.roomAirInfo(s, a).smoke, M.roomAirInfo(s, a).level, M.roomAirInfo(s, a).reason], [0, 'clear', null]);
  hours(s, 1);
  const early = M.roomAirInfo(s, a).smoke;
  hours(s, 12);
  const info = M.roomAirInfo(s, a);
  assert.ok(info.smoke > early, `gathers: ${early} -> ${info.smoke}`);
  assert.deepEqual([info.level, info.reason, info.fix, info.fires, info.doors, info.chimney], ['smoky', 'nochimney', 'atm2.fix.nochimney', [['forge', 1]], 1, false]);
  assert.match(roomAirLine(s, a), /Smoky/); assert.match(roomAirLine(s, a), /No chimney: build one or open a vent/);
  assert.equal(M.airAt(s, i).smoke, info.smoke); assert.ok(M.airAt(s, i).fresh < 255); assert.match(airLine(s, i), /Smoky air/);
  assert.equal(M.roomAirInfo(s, rid(s, 4, 12)).smoke, 0, 'the sealed room next door stays clear');
  assert.equal(M.roomAirInfo(s, 0), null);
  done(s, 'chimney', 2, 3); settle(s); hours(s, 24);
  const after = M.roomAirInfo(s, a);
  assert.deepEqual([after.chimney, after.level, after.reason], [true, 'clear', null]); assert.ok(after.smoke < A2.smoky, `${info.smoke} -> ${after.smoke}`);
});

test('the thoughts follow the smoke (smoky, choking, fresh air) and work slows in it', () => {
  const s = hold('ATM-THOUGHT'), i = idx(4, 4, Z);
  settle(s);
  const c = person(s, 4, 4), out = person(s, 20, 5), stay = () => { c.job = null; c.x = ctrW(4); c.y = ctrW(4); };
  G.addGas(s, i, 'smoke', 90000); hours(s, 0.1);
  assert.ok(has(c, 'smoky_room') && !has(c, 'choking_smoke')); assert.equal(M.airWorkPct(c), AIR3.work.smoky);
  assert.ok(!has(out, 'smoky_room') && M.airWorkPct(out) === 100, 'the passage is clear');
  stay(); G.addGas(s, i, 'smoke', 150000); hours(s, 0.1); stay();
  assert.equal(M.roomAirInfo(s, rid(s, 4, 4)).level, 'choking');
  assert.ok(has(c, 'choking_smoke') && !has(c, 'smoky_room')); assert.equal(M.airWorkPct(c), AIR3.work.choking);
  M.ensureAtm2Hook();
  const sp = workHooks().speed;
  assert.ok(sp.atm2);
  assert.equal(sp(s, c, null), Math.max(1, Math.floor((sp(s, out, null) * AIR3.work.choking) / 100)), 'choking smoke slows work');
  M.ensureAtm2Hook();
  assert.equal(workHooks().speed, sp, 'wrapped once');
  c.x = ctrW(20); c.y = ctrW(5); hours(s, 0.1);   // walks out
  assert.ok(!has(c, 'choking_smoke') && has(c, 'fresh_air')); assert.equal(M.airWorkPct(c), 100);
});

test('weatherNow and its line', () => {
  const s = foundColony({ seed: 'ATM-WX', name: 'Ember Hold' });
  step(s, 600);
  const w = M.weatherNow(s);
  assert.equal(typeof w.kind, 'string'); assert.equal(typeof w.temp, 'number');
  assert.ok(w.wind.from >= 0 && w.wind.from < 8 && w.wind.speed >= 0 && w.wind.speed <= 255);
  assert.ok(w.next === null || (typeof w.next.kind === 'string' && w.next.hours >= 0));
  assert.match(weatherLine(s), /\sC/);
});

test('weather particles are bounded and thin under Battery saver, none under Reduce motion', () => {
  const big = moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: false, surface: 1, strategic: false });
  assert.ok(big > 0 && big <= A2.motes, `${big}`);
  const saver = moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: true, surface: 1, strategic: false });
  assert.ok(saver <= big >> 1);
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: true, battery: false, surface: 1, strategic: false }), 0);
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 1, reduce: false, battery: false, surface: 0, strategic: false }), 0, 'none underground');
  assert.equal(moteBudget({ w: 4000, h: 4000 }, { wind: 0.05, reduce: false, battery: false, surface: 1, strategic: false }), 0, 'calm');
});

test('no weather over ground nobody has seen, and it comes there once somebody has', () => {
  const n = W * H, L = { roof: new Uint8Array(n), terrain: new Uint8Array(n).fill(TER.GRASS), fog: new Uint8Array(n >> 3) }, w = Object.create(WeatherLayer.prototype), open = () => { w.buildBlocks({ L }); return w.blk.reduce((a, b) => a + b, 0); };
  assert.equal(open(), 0, 'all unseen');
  w.watchSeen(L, 5); w.maskDirty = w.blkDirty = w.openDirty = false;
  L.fog[0] = 255; w.watchSeen(L, 5.5); assert.ok(!w.maskDirty, 'looked at once a second');
  w.watchSeen(L, 6.1); assert.ok(w.maskDirty && w.blkDirty && w.openDirty);
  assert.equal(open(), 8, 'the eight tiles seen');
});

test('deterministic through the sim, and a save round trip plays on to the same hash', () => {
  const run = () => {
    const s = hold('ATM-DET');
    done(s, 'forge', 5, 4); done(s, 'campfire', 9, 7, { fuel: TICKS_PER_DAY });
    settle(s);
    person(s, 4, 4); person(s, 4, 12);
    step(s, 1200);
    return s;
  };
  const s0 = run();
  assert.equal(s0.colony.world.atm2, undefined, 'the old room lines are gone'); assert.ok(s0.rt.air.n.length >= 1);
  assert.equal(stateHash(run()), stateHash(s0), 'deterministic');
  // a founded hold: a forge in a sealed cavity (a room) fills it; save, load, play on
  const s = foundColony({ seed: 'ATM-SAVE', name: 'Ember Hold' });
  step(s, 60);
  const rec = s.rt.rooms.find((r) => r && r.n >= 20);
  assert.ok(rec, 'a sealed room');
  const t = roomTiles(s, rec.id).find((i) => s.rt.room[i + 1] === rec.id && s.rt.room[i + W] === rec.id && s.rt.room[i + W + 1] === rec.id);
  addBuilding(s, 'forge', t % W, (t / W) | 0, 0, null, { st: 'done' });
  step(s, 1200);
  assert.ok(M.airAt(s, t).smoke > 0, 'smoke in the cavity');
  const h = stateHash(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), h);
  assert.deepEqual(s2.rt.air, s.rt.air);
  step(s, 900); step(s2, 900);
  assert.equal(stateHash(s2), stateHash(s), 'continues the same');
});
