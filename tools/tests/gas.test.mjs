// v0.10.2 AIR (flag FLOW3): the one gas model, js/game/world/gas.js. The books always balance (what leaves one space arrives in
// another or is counted as lost to the sky); pressure drives flow; smoke rises and foul air sinks; a door, a chimney or a vent
// keeps a forge room fit to work in; a hut with a door never needs a thought; a sealed crowded room turns bad over many hours,
// with a letter long before harm; a fire in a sealed room starves; firedamp breaks and hurts but lights nothing; steam turns to
// damp, at most to a puddle; walls and digging split and join the air by tiles; an old hold converts without choking anyone;
// a saved hold goes on the same; and with the flag off nothing is made. Small 32 x 32 x 5 holds of rock, rooms on level Z = 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW, W, PLANE, zS } from '../../js/game/core/grid.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { newColonist, newBuilding, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { roomTiles } from '../../js/game/world/rooms.js';
import { mineTile, setTerrain } from '../../js/game/world/terrain.js';
import { isBurning } from '../../js/game/world/fuel.js';
import { setGate } from '../../js/game/world/mechanisms.js';
import { ignite } from '../../js/game/world/fire.js';
import { workHooks } from '../../js/game/work/jobs.js';
import * as G from '../../js/game/world/gas.js';
import * as A1 from '../../js/game/world/air.js';
import * as A2 from '../../js/game/world/atmos2.js';
import { populatedHold } from '../lib/populate.mjs';
import { buildRealm } from '../../js/game/realm/gen.js';
import { isEmbarkable } from '../../js/game/realm/query.js';
import { FLOW3 } from '../../js/game/core/flags.js';
import { GAS, LIQ, AIR3, AIR_STEPS } from '../../js/data/flow3.js';

const Z = 2, HOUR = TICKS_PER_HOUR / AIR3.every;
const flow = (fn) => { G.setFlow3(true); try { return fn(); } finally { G.setFlow3(null); } };
/** Room A 2-12 x 2-8 (77 tiles, a door at (13, 5) unless { sealed }), a passage to a stair under the open sky at (30, 5); room B 2-5 x 10-12 (12 tiles, sealed). */
function hold(seed, { door = true, carve = null } = {}) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: 4, terrain: TER.ROCK }), t = s.L.terrain;
  s.L.mat.fill(3); s.L.fog.fill(255);
  const cut = (x0, y0, x1, y1, z = Z, v = TER.ROUGH) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) t[idx(x, y, z)] = v; };
  cut(2, 2, 12, 8); cut(2, 10, 5, 12); cut(14, 5, 30, 5);
  if (door) cut(13, 5, 13, 5);
  t[idx(30, 5, 2)] = TER.STAIR_U; t[idx(30, 5, 3)] = TER.STAIR_UD; t[idx(30, 5, 4)] = TER.STAIR_D;
  if (carve) carve(cut, t);
  s.tick = 10 * TICKS_PER_HOUR;
  initRuntime(s);
  setHoldCentre(s, 6, 5, Z);
  if (door) put(s, 'door', 13, 5);
  return settle(s);
}
const put = (s, def, x, y, z = Z) => addBuilding(s, def, x, y, 0, null, { st: 'done', z });
const settle = (s) => { initRuntime(s); return s; };
function person(s, x, y, z = Z) {
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(x), y: ctrW(y), z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = 0;
  c.sched.fill(1); c.custom = true;
  s.col.push(c);
  return c;
}
/** Air steps alone, `h` hours of them (nobody moves, nothing burns down). */
const hours = (s, h, opts) => { for (let k = 0; k < Math.round(h * HOUR); k++) { s.tick += AIR3.every; G.gasStep(s, opts); } return s; };
const at = (s, x, y, z = Z) => G.gasAt(s, idx(x, y, z));
const node = (s, x, y, z = Z) => G.gasNode(s, G.nodeOf(s, idx(x, y, z)));
const held = (s) => { const t = {}; for (const [k, v] of Object.entries(G.gasBalance(s))) t[k] = v.sum; return t; };
function balanced(s, what = '') { for (const [k, v] of Object.entries(G.gasBalance(s))) assert.equal(v.sum, v.want, `${what}: the books of ${k}`); assert.equal(G.gasMapCheck(s), '', what + ': the kept map is the true one'); }

test('the rows: every gas has a place, air first; the steps are named; the flag has a switch', () => {
  assert.deepEqual(GAS.map((r) => r.id), ['air', 'steam', 'smoke', 'foul', 'firedamp']);
  assert.equal(LIQ[0].id, 'water');
  for (const r of GAS) for (const [pm, l] of r.steps || []) assert.ok(pm > 0 && AIR_STEPS.includes(l), `${r.id} ${l}`);
  G.setFlow3(true); assert.equal(G.flow3On(), true); G.setFlow3(false); assert.equal(G.flow3On(), false); G.setFlow3(null); assert.equal(G.flow3On(), FLOW3);
});

test('the flag off: no record of the new kind, writes do nothing, and the hold plays by the old model', () => {
  G.setFlow3(false);
  try {
    const s = hold('GAS-OFF'); put(s, 'forge', 5, 4); settle(s);
    assert.equal(G.addGas(s, idx(4, 4, Z), 'smoke', 5000), 0);
    step(s, 300);
    assert.ok(!s.rt.air || s.rt.air.v === 1);
    assert.equal(G.gasRec(s), null);
    assert.equal(at(s, 4, 4).level, 'fresh', 'a read still answers');
    assert.equal(A2.atm2Rec(s) !== null, true, 'the room lines run');
  } finally { G.setFlow3(null); }
});

test('pressure: gas put in raises it, it leaks out by the door, and every unit is accounted for', () => flow(() => {
  const s = hold('GAS-PRESS'), i = idx(4, 4, Z);
  assert.deepEqual([at(s, 4, 4).pressure, at(s, 4, 4).air, at(s, 4, 4).level], [100, 100, 'fresh']);
  assert.equal(G.addGas(s, i, 'air', 400000), 400000);
  assert.ok(at(s, 4, 4).pressure >= 148, `pressure ${at(s, 4, 4).pressure}`);
  balanced(s, 'after the pump');
  assert.ok(node(s, 4, 4).openings.some((o) => o.by === 'doorshut' && o.rate > 0), 'the door lets it out');
  const p = [at(s, 4, 4).pressure];
  for (let k = 0; k < 8; k++) { hours(s, 1, { sources: false }); p.push(at(s, 4, 4).pressure); balanced(s, `hour ${k}`); }
  for (let k = 1; k < p.length; k++) assert.ok(p[k] <= p[k - 1], `falls: ${p}`);
  assert.ok(p[8] < 115, `it leaked out: ${p}`);
  // taking gas: never more than there is, and a pumped-out room draws air back in
  assert.equal(G.takeGas(s, i, 'smoke', 100), 0);
  const got = G.takeGas(s, i, 'air', 1e9);
  assert.ok(got > 700000 && at(s, 4, 4).pressure === 0, `took ${got}`);
  hours(s, 6, { sources: false });
  assert.ok(at(s, 4, 4).pressure > 65, `air came back: ${at(s, 4, 4).pressure}`);
  balanced(s, 'after the vacuum');
  // the open sky takes and gives, and the books know
  const sky = idx(20, 20, 4), b0 = held(s);
  for (let x = 20; x < 32; x++) s.L.terrain[idx(x, 20, 4)] = TER.ROUGH;   // open ground to the map's edge
  settle(s);
  assert.equal(G.takeGas(s, sky, 'air', 500), 500); assert.equal(G.addGas(s, sky, 'smoke', 700), 700);
  assert.deepEqual(held(s), b0); balanced(s, 'the sky');
}));

test('smoke rises and foul air sinks through a stair between two closed rooms', () => flow(() => {
  const s = hold('GAS-RISE', { door: false, carve: (cut, t) => { cut(2, 2, 12, 8, 3); t[idx(3, 3, 2)] = TER.STAIR_U; t[idx(3, 3, 3)] = TER.STAIR_D; } });
  G.addGas(s, idx(5, 5, 3), 'foul', 90000); G.addGas(s, idx(5, 5, 2), 'smoke', 90000);
  hours(s, 10, { sources: false });
  const lo = at(s, 5, 5, 2), hi = at(s, 5, 5, 3);
  assert.ok(hi.smoke > lo.smoke * 1.5, `smoke above ${hi.smoke}, below ${lo.smoke}`);
  assert.ok(lo.foul > hi.foul, `foul below ${lo.foul}, above ${hi.foul}`);
  assert.ok(node(s, 5, 5, 2).openings.some((o) => o.by === 'stairs'));
  balanced(s);
}));

test('a forge behind a door is smoky, not deadly; a chimney or a vent clears it; the card names why and the fix', () => flow(() => {
  const make = (more) => { const s = hold('GAS-FORGE'); put(s, 'forge', 5, 4); for (const [d, x, y] of more) put(s, d, x, y); settle(s); hours(s, 48); balanced(s); return s; };
  const plain = make([]), n = node(plain, 4, 4);
  assert.equal(n.level, 'smoky', JSON.stringify(n));
  assert.deepEqual([n.made[0], n.fix, n.why.key, n.volume], [['forge', 1], 'chimney', 'air.why.smoky', 77]);
  assert.equal(n.openings[0].by, 'doorshut');
  assert.equal(at(plain, 20, 5).level, 'fresh', 'the passage stays fit');
  assert.equal(at(make([['chimney', 2, 3]]), 4, 4).level, 'fresh');
  assert.equal(at(make([['forge', 9, 4], ['ventshaft', 2, 3]]), 4, 4).level, 'fresh', 'a vent shaft carries two forges');
  const two = make([['forge', 9, 4]]);
  assert.notEqual(at(two, 4, 4).level, 'fresh');
  // the old reads answer in the old shapes
  const r = plain.rt.room[idx(4, 4, Z)], info = A2.roomAirInfo(plain, r), a = A2.airAt(plain, idx(4, 4, Z));
  assert.deepEqual([info.level, info.reason, info.fix, info.fires], ['smoky', 'nochimney', 'atm2.fix.nochimney', [['forge', 1]]]);
  assert.ok(a.smoke >= 60 && a.smoke < 150 && a.fresh < 200, JSON.stringify(a));
  assert.equal(A1.smokeAt(plain, idx(4, 4, Z)), a.smoke);
  assert.equal(A1.airOf(plain).smoke[A1.cellOf(idx(4, 4, Z))], a.smoke, 'the overlay cell reads the worst space in it');
  assert.deepEqual(A2.hazeRooms(plain), [[r, a.smoke]]);
}));

test('a door held open lets the air through; a locked gate leaks like a shut one', () => flow(() => {
  const s = hold('GAS-DOOR'), b = s.bld.find((q) => q && q.def === 'door'); put(s, 'forge', 5, 4); settle(s); hours(s, 24);
  const shut = at(s, 4, 4).smoke, all = held(s);
  setGate(s, b, 1); step(s, 1);
  assert.equal(at(s, 4, 4).node, at(s, 14, 5).node, 'one space with the passage'); assert.deepEqual(held(s), all); balanced(s, 'open');
  hours(s, 24); assert.ok(at(s, 4, 4).smoke < shut, `open ${at(s, 4, 4).smoke}, shut ${shut}`);
  const q = hold('GAS-LOCK', { door: false, carve: (cut) => cut(13, 5, 13, 5) }), g = put(q, 'stonedoor', 13, 5), leaks = () => { const e = settle(q) && node(q, 4, 4).openings[0]; return [e && e.by, e && Math.abs(e.rate)]; };
  settle(q); G.addGas(q, idx(4, 4, Z), 'air', 200000);
  const open = leaks(); assert.equal(open[0], 'doorshut');
  setGate(q, g, 2); assert.deepEqual(leaks(), open);
  hours(q, 6, { sources: false }); assert.ok(at(q, 4, 4).pressure < 110, `${at(q, 4, 4).pressure}`); balanced(q, 'locked');
}));

test('a hut with a door is always fine: six people and a fire for four days, no thought and no letter', () => flow(() => {
  const s = hold('GAS-HUT', { carve: (cut, t) => { cut(16, 10, 24, 16, 4, TER.GRASS); void t; } }), z = 4;
  for (let y = 10; y <= 14; y++) for (let x = 17; x <= 22; x++) if (x === 17 || x === 22 || y === 10 || y === 14) put(s, x === 19 && y === 14 ? 'door' : 'wall', x, y, z);
  put(s, 'campfire', 18, 11, z);
  for (let k = 0; k < 6; k++) person(s, 18 + (k % 4), 12 + (k >> 2), z);
  settle(s); step(s, 2);
  assert.ok(s.rt.room[idx(19, 12, z)] > 0, 'it is a room');
  let worst = 'fresh';
  for (let h = 0; h < 96; h++) { hours(s, 1); const l = at(s, 19, 12, z).level; if (l !== 'fresh') worst = l; }
  assert.equal(worst, 'fresh', JSON.stringify(at(s, 19, 12, z)));
  assert.deepEqual(s.rt.air.al, []);
  assert.ok(s.col.every((c) => !c.thoughts.some((t) => ['damp_room', 'smoky_room', 'choking_smoke', 'foul_air'].includes(t[0]))));
  balanced(s);
}));

test('a sealed small room: one sleeper never harms it; six people turn it stale after hours, are told, and choke only much later', () => flow(() => {
  const one = hold('GAS-ONE'); person(one, 3, 11); settle(one); hours(one, 240);
  assert.equal(at(one, 3, 11).level, 'fresh', JSON.stringify(at(one, 3, 11)));
  const s = hold('GAS-SIX');
  for (let k = 0; k < 6; k++) person(s, 2 + (k % 4), 10 + (k >> 2));
  settle(s);
  let told = -1, stale = -1, choke = -1;
  for (let h = 1; h <= 72 && choke < 0; h++) {
    hours(s, 1);
    for (const c of s.col) { c.job = null; c.x = ctrW(3); c.y = ctrW(11); }   // they do not leave
    const l = at(s, 3, 11).level;
    if (told < 0 && s.rt.air.al.some((r) => r[1] & 1)) told = h;
    if (stale < 0 && l === 'stale') stale = h;
    if (l === 'choking') choke = h;
  }
  assert.ok(stale >= 6, `stale after ${stale} h`);
  assert.ok(told === stale && choke - told >= 18, `told at ${told} h, choking at ${choke} h`);
  const n = node(s, 3, 11);
  assert.deepEqual([n.made[0], n.fix], [['people', 6], 'door'], 'nothing lets it in or out');
  assert.ok(s.col.every((c) => c.hp.parts[1] > 30), 'and nobody is badly hurt yet');
  balanced(s);
}));

test('a fire in a sealed room starves, goes out, and burns again when the wall is opened', () => flow(() => {
  const s = hold('GAS-STARVE'), f = put(s, 'forge', 2, 10);
  settle(s);
  assert.equal(isBurning(s, f), true);
  hours(s, 1.5);
  assert.equal(at(s, 5, 12).level, 'smoky', 'smoky first');
  hours(s, 10);
  assert.deepEqual(s.rt.air.out, [f.id]); assert.equal(isBurning(s, f), false);
  assert.ok(s.rt.air.al.some((r) => r[1] & 8), 'the hold is told');
  const smoke = at(s, 5, 12).smoke;
  // a door into the next room
  for (const y of [9]) { mineTile(s, idx(4, y, Z)); }
  step(s, 1); hours(s, 6);
  assert.ok(at(s, 5, 12).smoke < smoke);
  assert.equal(isBurning(s, f), true, 'lit again');
  balanced(s);
  // a tile on fire in a sealed room goes out for want of air
  const q = hold('GAS-BURN', { door: false }), t = idx(3, 11, Z);
  put(q, 'bench', 3, 11); settle(q); ignite(q, t, 100);
  if (q.colony.world.fire.length) { q.colony.world.fire[0][2] = 1e6; hours(q, 3); assert.equal(q.colony.world.fire.length, 0, 'the flames starved'); balanced(q); }
}));

test('firedamp needs a flame: it breaks and hurts, lights nothing, and a lantern is safe', () => flow(() => {
  const make = (def) => { const s = hold('GAS-DAMP', { door: false }); const b = put(s, def, 5, 4); b.fuel = 5000; put(s, 'bench', 7, 4); const c = person(s, 6, 6); settle(s); G.addGas(s, idx(4, 4, Z), 'firedamp', 70000); return { s, b, c }; };
  const safe = make('lantern'); hours(safe.s, 2);
  assert.equal(at(safe.s, 4, 4).level, 'explosive'); assert.ok(safe.s.rt.air.al.some((r) => r[1] & 4), 'told of the gas');
  assert.equal(safe.c.hp.wounds.length, 0);
  let seen = null; const off = A1.onBlast((s, e) => { seen = e; });
  const { s, b, c } = make('forge'), hp = b.hp, n0 = held(s);
  hours(s, 0.1);
  off();
  assert.ok(seen && s.rt.room[seen.i] > 0, 'it went off');
  assert.ok(!s.bld[b.id] || s.bld[b.id].hp < hp, 'it broke what stood near'); assert.ok(c.hp.wounds.length >= 1, 'and hurt who stood near'); assert.ok(!c.hp.dead);
  assert.equal(s.colony.world.fire ? s.colony.world.fire.length : 0, 0, 'and lit nothing');
  assert.ok(at(s, 4, 4).firedamp === 0 && held(s).foul > n0.firedamp, 'it left foul air');
  balanced(s);
}));

test('steam: a kettle leaves damp, a burst pipe a scalding room and at most a few puddles, and the water adds up', () => flow(() => {
  const s = hold('GAS-STEAM', { door: false }); s.L.fluid = s.L.fluid || new Uint8Array(s.L.terrain.length); settle(s);
  const wet = () => { let n = 0; for (let i = Z * PLANE; i < (Z + 1) * PLANE; i++) n += s.L.fluid[i] & 7; return n; };
  G.addGas(s, idx(4, 4, Z), 'steam', 6000); hours(s, 6, { sources: false });
  assert.equal(at(s, 4, 4).steam, 0); assert.equal(wet(), 0, 'no water on the floor');
  G.addGas(s, idx(4, 4, Z), 'steam', 200000);
  assert.equal(at(s, 4, 4).level, 'scalding'); assert.ok(at(s, 4, 4).pressure > 120);
  for (let k = 0; k < 10; k++) { G.addGas(s, idx(4, 4, Z), 'steam', 100000); hours(s, 1, { sources: false }); balanced(s, `hour ${k}`); }
  assert.ok(wet() >= 1 && wet() <= Math.floor(77 / AIR3.wet.puddleTiles), `${wet()} puddles of 77 tiles`);
  assert.equal(s.rt.air.led.w[2], wet() * LIQ[0].perDepth, 'each puddle is its steam');
  assert.ok(A2.airAt(s, idx(4, 4, Z)).damp > 0, 'it is damp');
  hours(s, 48); assert.equal(wet(), 0, 'dry again in two days');
  balanced(s);
}));

test('walls and picks: a room split in two, joined, dug larger and opened to the sky keeps every unit', () => flow(() => {
  const s = hold('GAS-SHAPE'), i = idx(3, 5, Z);
  G.addGas(s, i, 'smoke', 77000); G.addGas(s, i, 'foul', 7700);
  const all = held(s);
  for (let y = 2; y <= 8; y++) put(s, 'wall', 7, y);   // 5 columns west (35 tiles), 5 east (35)
  step(s, 1);
  assert.notEqual(G.nodeOf(s, idx(3, 5, Z)), G.nodeOf(s, idx(10, 5, Z)));
  assert.deepEqual(held(s), all, 'the wall only squeezed it');
  assert.equal(G.gasUnits(s, idx(3, 5, Z), 'smoke'), 38500); assert.equal(G.gasUnits(s, idx(10, 5, Z), 'smoke'), 38500);
  assert.ok(at(s, 3, 5).pressure > 105, 'tighter in the smaller rooms');
  balanced(s, 'split');
  removeBuilding(s, s.bld.find((b) => b && b.def === 'wall' && b.y === 4)); step(s, 1);
  assert.equal(G.nodeOf(s, idx(3, 5, Z)), G.nodeOf(s, idx(10, 5, Z)));
  assert.deepEqual(held(s), all, 'joined again'); balanced(s, 'joined');
  // digging into the rock: the same gas in more room; into a fresh room: its air joins, from the books
  mineTile(s, idx(2, 9, Z)); step(s, 1);
  const n = held(s);
  assert.deepEqual([n.smoke, n.foul], [77000, 7700]);
  assert.equal(n.air - all.air, 12 * AIR3.U, 'the 12 tiles of room B brought their air');
  assert.equal(G.nodeOf(s, idx(3, 11, Z)), G.nodeOf(s, idx(10, 5, Z)));
  balanced(s, 'dug');
  // a stair cut between two closed rooms joins their air although no room changes
  const u = hold('GAS-CUT', { door: false, carve: (cut) => cut(2, 2, 12, 8, 3) });
  step(u, 60); G.addGas(u, idx(5, 5, Z), 'smoke', 90000); step(u, 30);
  assert.equal(at(u, 5, 5, 3).smoke, 0);
  setTerrain(u, idx(9, 7, 3), TER.STAIR_D); setTerrain(u, idx(9, 7, Z), TER.STAIR_U);
  step(u, 1); assert.equal(G.gasMapCheck(u), ''); step(u, 600);
  assert.ok(at(u, 5, 5, 3).smoke > 0, 'it rises into the room above'); balanced(u, 'a stair');
  // a room filled with rock gives up its gas to the sky
  const q = hold('GAS-FILL', { door: false }); G.addGas(q, idx(3, 11, Z), 'smoke', 5000);
  step(q, 1);
  for (let y = 10; y <= 12; y++) for (let x = 2; x <= 5; x++) setTerrain(q, idx(x, y, Z), TER.ROCK);
  step(q, 1);
  assert.deepEqual(q.rt.air.n, []); assert.equal(q.rt.air.led.sky[2], -5000); balanced(q, 'filled');
}));

test('people walk out of choking air, feel it, and work slower while they stay', () => flow(() => {
  const s = hold('GAS-PEOPLE'), c = person(s, 4, 4), i = idx(4, 4, Z);
  settle(s); step(s, 60);
  const v0 = workHooks().speed(s, c, {});
  G.addGas(s, i, 'smoke', 100000); step(s, 60);
  assert.ok(c.thoughts.some((t) => t[0] === 'smoky_room'), JSON.stringify(c.thoughts));
  assert.equal(workHooks().speed(s, c, {}), Math.floor((v0 * AIR3.work.smoky) / 100));
  G.addGas(s, i, 'smoke', 150000); step(s, 60);
  assert.ok(c.thoughts.some((t) => t[0] === 'choking_smoke'));
  assert.equal(c.job && c.job.type, 'leaveAir');
  step(s, 400);
  assert.ok(Math.floor(c.x / 32) > 12, `out by the door: ${c.x / 32}`);
  assert.ok(!c.thoughts.some((t) => t[0] === 'choking_smoke') && c.thoughts.some((t) => t[0] === 'fresh_air'));
  assert.equal(c.hp.wounds.length, 0, 'nobody is hurt who can walk out');
  balanced(s);
}));

test('an old hold converts once: smoke, damp and cells become gas, nobody chokes, the pockets stay open', () => {
  G.setFlow3(false);
  const s = hold('GAS-OLD'); put(s, 'forge', 5, 4); settle(s); person(s, 4, 6);
  step(s, 120);
  const air = s.rt.air || (s.rt.air = A1.newAir());
  s.colony.world.atm2 = { v: 1, rm: [[idx(2, 2, Z), 255, 0], [idx(2, 10, Z), 0, 100]] };
  air.pk = [[idx(9, 9, Z), 99999]]; air.foul[A1.cellOf(idx(20, 5, Z))] = 255; air.gas[A1.cellOf(idx(20, 5, Z))] = 255;
  G.setFlow3(true);
  try {
    step(s, AIR3.every);
    assert.equal(s.rt.air.v, 2); assert.equal(s.colony.world.atm2, undefined);
    assert.deepEqual(s.rt.air.pk, [[idx(9, 9, Z), 99999]]);
    const a = at(s, 4, 4), b = at(s, 3, 11);
    assert.ok(a.smoke >= 9 && a.level === 'smoky', JSON.stringify(a)); assert.ok(b.foul >= 9 && b.level === 'fresh', JSON.stringify(b));
    for (const r of s.rt.air.n) assert.ok(['fresh', 'smoky'].includes(G.gasNode(s, r[0]).level), JSON.stringify(G.gasNode(s, r[0])));
    balanced(s);
    step(s, 600); assert.ok(!s.col[0].thoughts.some((t) => t[0] === 'choking_smoke')); balanced(s);
  } finally { G.setFlow3(null); }
});

test('a save carries it: a loaded hold goes on the same, tick for tick, through digging and smoke', () => flow(() => {
  installSim({ stage: '2', reset: true });
  const realm = buildRealm({ seed: 11 }, { history: false });
  let at0 = 0; while (!isEmbarkable(realm, at0)) at0++;
  const s = foundColony({ seed: 'AIR', name: 'Air Hold', realm, rx: at0 % realm.n, ry: (at0 / realm.n) | 0, start: null, d: 20 });
  step(s, 60);
  const [pk] = A1.pocketsOf(s)[0], r = s.rt.rooms.find((q) => q && q.n >= 20 && q.n < 200 && q.z > 0 && q.z < zS), t = roomTiles(s, r.id).find((i) => s.rt.room[i + 1] === r.id && s.rt.room[i + W] === r.id && s.rt.room[i + W + 1] === r.id);
  addBuilding(s, 'forge', t % W, ((t % PLANE) / W) | 0, 0, null, { st: 'done', z: (t / PLANE) | 0 });
  const wall = roomTiles(s, r.id).map((i) => i + 1).find((i) => s.L.terrain[i] === TER.ROCK && i % W < W - 2);
  step(s, 900);
  G.addGas(s, t, 'steam', 90000);
  step(s, 615);
  assert.ok(s.rt.air.n.some((q) => q[0] === s.rt.rooms[s.rt.room[t]].first), 'its room has a line');
  // the picks break into a gas pocket of the rock
  mineTile(s, pk); step(s, 45);
  assert.deepEqual(s.rt.air.pk.map((p) => p[0]), [pk]); assert.equal(G.gasAt(s, pk).level, 'explosive', 'the pocket let go');
  const c = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(c.rt.air, s.rt.air); assert.equal(stateHash(c), stateHash(s));
  for (const x of [s, c]) { step(x, 100); mineTile(x, wall); step(x, 1100); }
  assert.equal(stateHash(c), stateHash(s)); assert.deepEqual(c.rt.air, s.rt.air);
  G.gasMapClear(s); step(s, 200); step(c, 200);
  assert.equal(stateHash(c), stateHash(s), 'a cold map answers the same'); balanced(s);
}));

test('time: 200 people in 72 rooms with doors, 24 forges and 24 braziers cost under a tenth of a millisecond a tick', async () => {
  G.setFlow3(true);
  try {
    installSim({ stage: '2', reset: true });
    const { s } = await populatedHold({ pop: 200 }), t = s.L.terrain, X0 = 40, Y0 = 40, lv = [zS - 1, zS - 2, zS - 3];
    const each = (fn) => { for (const z of lv) for (let ry = 0; ry < 4; ry++) for (let rx = 0; rx < 6; rx++) fn(X0 + rx * 7, Y0 + ry * 8, z, rx + ry); };
    for (const z of lv) for (let ry = 0; ry < 4; ry++) {
      const y = Y0 + ry * 8 + 6;
      for (let x = X0; x < X0 + 48; x++) t[idx(x, y, z)] = TER.ROUGH;
      t[idx(X0 + 47, y, z)] = z === zS - 3 ? TER.STAIR_U : TER.STAIR_UD; if (z === zS - 1) t[idx(X0 + 47, y, zS)] = TER.STAIR_D;
    }
    each((x, y, z) => { for (let q = 0; q < 25; q++) t[idx(x + (q % 5), y + ((q / 5) | 0), z)] = TER.ROUGH; t[idx(x + 2, y + 5, z)] = TER.ROUGH; });
    const lay = (def, x, y, z) => s.bld.push(newBuilding(s.bld.length, def, x, y, 0, null, { st: 'done', z, fuel: 1e8 }));
    each((x, y, z, k) => { lay('door', x + 2, y + 5, z); if (k % 3 < 2) lay(k % 3 ? 'brazier' : 'forge', x, y, z); });
    s.col.forEach((c, k) => { c.x = ctrW(X0 + (k % 6) * 7 + 1 + (k % 3)); c.y = ctrW(Y0 + ((k >> 2) % 4) * 8 + 2); c.z = lv[k % 3]; });
    settle(s);
    s.tick = Math.ceil(s.tick / AIR3.every) * AIR3.every; hours(s, 5);
    const T = [];
    for (let k = 0; k < 600; k++) { s.tick += AIR3.every; const t0 = performance.now(); G.gasStep(s); T.push(performance.now() - t0); for (const c of s.col) c.job = null; }
    T.sort((p, q) => p - q);
    const mean = T.reduce((p, q) => p + q, 0) / T.length;
    assert.ok(s.rt.air.n.length >= 72, `${s.rt.air.n.length} spaces in play`);
    assert.ok(mean / AIR3.every < 0.1 && T[Math.floor(T.length * 0.95)] < 8, `a step ${mean.toFixed(3)} ms, p95 ${T[Math.floor(T.length * 0.95)].toFixed(2)}`);
    balanced(s);
  } finally { G.setFlow3(null); }
});
