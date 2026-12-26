// v0.11 ELEC (docs/SYSTEMS-V10.md "How the modern age works"): dynamos, wire, accumulators, the breaker and motors.
import './modernurl.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState, entitiesJSON } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, W } from '../../js/game/core/grid.js';
import { newZone } from '../../js/game/core/schema.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR as H } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/core/content.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { ELECTRIC, ORDERS, WIRE, MOTOR, CURRENT, ELEC_WORDS } from '../../js/data/modern.js';
import { POWER } from '../../js/data/structures/utility.js';
import { powerWorkPct } from '../../js/game/work/toils.js';
import { hoistPower } from '../../js/game/work/carts.js';
import { stackShare, screwStack } from '../../js/game/world/fluids.js';
import { passable } from '../../js/game/world/terrain.js';
import { spawn } from '../../js/game/work/items.js';
import { setModern, MODERN } from '../../js/game/core/flags.js';
import { pumpPeriod, PUMP } from '../../js/game/world/pumps.js';
import * as P from '../../js/game/world/power.js';
import * as C from '../../js/game/world/current.js';
import { MirrorSource, applyPatch } from '../../js/game/core/mirror.js';
import { pristineOf } from '../../js/game/save/pristine.js';
import * as W_REC from '../../js/game/world/worldrec.js';

const Z = 3;
installSim({ stage: '2' });

/** 64 x 64 x 5, grass on level Z, all open, every technology known, a stockpile of copper, brass and gears at 2, 2. */
function scene(seed = 'ELEC', copper = 200) {
  const s = createColony(seed, { w: 64, d: 5, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.colony.centre = { x: 32, y: 32, z: Z };
  for (const t of all('tech')) grantTech(s, t.id);
  s.zones.push(newZone(1, 'stockpile'));
  for (let y = 1; y < 6; y++) for (let x = 1; x < 24; x++) s.L.zone[idx(x, y, Z)] = 1;
  initRuntime(s);
  s.tick = 1;
  if (copper) spawn(s, 'ingot', 'copper', 0, copper, 2, 2, { z: Z });
  spawn(s, 'brass', null, 0, 60, 18, 3, { z: Z });
  return s;
}
const put = (s, id, x, y, rot = 0, z = Z) => { const b = addBuilding(s, id, x, y, rot, null, { z }); completeBuilding(s, b); return b; };
const copperIn = (s) => s.items.reduce((n, it) => n + (it && it.k === 'ingot' && it.m === 'copper' ? it.n : 0), 0);
const cmd = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${c.t}: ${r.reason}`); return r; };
const no = (s, c, re) => { const r = applyCommand(s, c); assert.equal(r.ok, false, c.t); assert.match(r.reason, re); };
/** The current alone, n ticks. */
const run = (s, n = 1) => { for (let k = 0; k < n; k++) { s.tick++; C.currentSystem(s); } };
/** To the next full hour, h times. */
const hours = (s, h = 1) => { for (let k = 0; k < h; k++) run(s, H - (s.tick % H)); };
const letters = (s, inc) => (s.rt.events || []).filter((e) => e.name === 'letter' && e.data.inc === inc);
/** A boiler (40) that is lit, a shaft and a dynamo beside it at (x, y); n dynamos on the line. */
function plant(s, x, y, n = 1) {
  const b = put(s, 'boiler', x, y);
  b.steam = { fuel: 48, lit: 1, p: 0, warn: -1 };
  const out = [];
  for (let k = 0; k < n; k++) { put(s, 'gearbox', x + 2 + k * 3, y); out.push(put(s, 'dynamo', x + 3 + k * 3, y)); }
  P.markPowerDirty(s);
  return n === 1 ? { b, d: out[0] } : { b, d: out[0], all: out };
}
const wire = (s, a, b) => cmd(s, { t: 'wire', a: a.id, b: b.id });

test('data: eight technologies, two buildings and the numbers', () => {
  assert.equal(MODERN, MODERN === true, 'a plain flag');
  const T = all('tech').map((t) => t.id), at = T.indexOf('mixtures');
  assert.deepEqual(T.slice(at + 1, at + 9), ['electricity', 'motors', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry', 'arcworks'], 'the place is the saved bit');
  const pre = { electricity: ['steam', 'brass'], motors: ['electricity'], growlamps: ['electricity', 'lenses'], compressedair: ['steam', 'pumpworks'], refrigeration: ['compressedair', 'alchemy'], automatic: ['electricity', 'linkage'], chemistry: ['alchemy', 'mixtures'], arcworks: ['motors', 'siegeengines'] };
  for (const [id, l] of Object.entries(pre)) { const t = def('tech', id); assert.deepEqual(t.pre, l, id); assert.equal(t.gate, 'MODERN'); assert.ok(t.learn.some((w) => w.by === 'do' && w.give === undefined), id); }
  for (const id of ['dynamo', 'accumulator']) { const d = def('structure', id); assert.equal(d.gate, 'MODERN'); assert.equal(d.tech, 'electricity'); assert.ok(ELECTRIC[id]); }
  assert.deepEqual(def('structure', 'dynamo').size, [2, 2]); assert.deepEqual(def('structure', 'accumulator').size, [1, 1]);
  assert.equal(POWER.dynamo.use, ELECTRIC.dynamo.shaft); assert.equal(ELECTRIC.dynamo.make, ELECTRIC.dynamo.shaft, 'it moves power, it makes none');
  assert.deepEqual(ORDERS, ['safety', 'food', 'work']);
  for (const r of Object.values(ELECTRIC)) if (r.use) assert.ok(ORDERS.includes(r.order));
  const v = spawnSync(process.execPath, ['--import', fileURLToPath(new URL('./modernurl.mjs', import.meta.url)), fileURLToPath(new URL('../validate-data.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(v.status, 0, v.stdout.slice(-600)); assert.match(v.stdout, /technology tree: 68 technologies, every one learned by doing alone/);
});

test('a dynamo makes current by its share of the shaft, and takes nothing while nobody asks', () => {
  const s = scene(), { b, d } = plant(s, 10, 10);
  assert.equal(P.netOf(s, d).use, 0, 'on no wire: it turns free');
  assert.equal(C.currentWhy(s, d).key, 'elec.why.dynLoose'); assert.equal(C.currentWhy(s, d).fix, 'wire');
  const acc = put(s, 'accumulator', 17, 10);
  run(s);
  assert.equal(P.netOf(s, d).use, 30, 'an empty accumulator wants filling'); assert.equal(P.powerShare(s, d), 100);
  assert.equal(C.circuitOf(s, d).make, 30); assert.equal(C.currentWhy(s, d), null);
  // a saw and a hammer on the same shaft: 44 asked of 40
  put(s, 'powersaw', 10, 9); put(s, 'triphammer', 12, 11); hours(s);
  const n = P.netOf(s, d);
  assert.equal(n.use, 38); assert.equal(n.share, 100);
  put(s, 'screwpump', 12, 9); put(s, 'poweredbellows', 11, 12); put(s, 'gearbox', 11, 13); hours(s);
  put(s, 'gearbox', 12, 12); hours(s);
  const m = P.netOf(s, d); assert.ok(m.share < 100, `${m.use} of 40`);
  assert.equal(C.circuitOf(s, d).make, Math.floor((30 * m.share) / 100), 'in proportion');
  b.steam.lit = 0; P.markLoadsStale(s); run(s, CURRENT.every);
  assert.equal(C.circuitOf(s, d).make, 0); assert.equal(C.currentWhy(s, d).key, 'elec.why.dynStill');
  // full and nobody asks: idle
  b.steam.lit = 1; P.markLoadsStale(s); s.colony.current.s[0][1] = 600 * H; hours(s);
  assert.equal(C.dynamoIdle(s, d), true); assert.equal(P.useNow(s, d), 0); assert.equal(C.currentWhy(s, d), null);
});

test('wire finds its way through walls and between levels, costs copper by length, holds no tile', () => {
  const s = scene(), { d } = plant(s, 10, 10);
  for (let y = 5; y < 20; y++) put(s, 'wall', 26, y);
  for (let k = 0; k < 9; k++) s.L.terrain[idx(33 + (k % 3), 10 + ((k / 3) | 0), 1)] = TER.ROUGH;   // a hollow two levels down, no way to it
  const a = put(s, 'accumulator', 30, 10), low = put(s, 'accumulator', 34, 11, 0, 1);
  const have = copperIn(s), v = C.wireCheck(s, d, a);
  assert.ok(v.ok); assert.equal(v.n, 30 - 14); assert.deepEqual(v.cost, { 'ingot:copper': Math.ceil(16 / WIRE.perCopper) });
  const walk = v.path.filter((i) => !passable(s, i)).length;
  wire(s, d, a);
  assert.equal(copperIn(s), have - v.cost['ingot:copper']);
  const w = C.wires(s)[0];
  assert.deepEqual([w.a, w.b], [Math.min(d.id, a.id), Math.max(d.id, a.id)]);
  assert.deepEqual(w.path, w.a === d.id ? v.path : v.path.slice().reverse());
  for (let k = 1; k < w.path.length; k++) assert.ok([1, W, PLANE].includes(Math.abs(w.path[k] - w.path[k - 1])), 'step by step');
  assert.ok(w.path.some((i) => i === idx(26, (i % PLANE / W) | 0, Z)), 'through the wall');
  assert.equal(w.path.filter((i) => !passable(s, i)).length, walk, 'nothing else is in the way than before');
  const dn = C.wireCheck(s, a.id, low.id); assert.ok(dn.ok, dn.text); assert.equal(dn.n, 4 + 1 + 2);
  wire(s, a, low); assert.equal(C.wires(s, 1).length, 1); assert.equal(C.wires(s, Z).length, 2);
  assert.equal(C.circuitOf(s, low).id, C.circuitOf(s, d).id, 'one circuit'); assert.equal(s.L.terrain[idx(32, 10, 2)], TER.ROCK, 'nothing was dug');
  assert.equal(C.wireCheck(s, d, low).why, 'elec.no.joined');
  assert.equal(C.wireCheck(s, d, d).why, 'elec.no.same');
  const lever = put(s, 'lever', 20, 30), saw = put(s, 'powersaw', 24, 30), far = put(s, 'accumulator', 60, 60);
  assert.equal(C.wireCheck(s, d, lever).why, 'elec.no.notElectric'); assert.equal(C.wireCheck(s, d, saw).why, 'elec.no.wantMotor');
  assert.equal(C.wireCheck(s, d, far).why, 'elec.no.far'); assert.match(C.wireCheck(s, d, far).text, /40 tiles/);
  no(s, { t: 'wire', a: d.id, b: far.id }, /too far/);
  const edge = put(s, 'accumulator', 14 + 40, 11); assert.equal(C.wireCheck(s, d, edge).n, 40, 'forty is not too far');
  assert.deepEqual(checkState(s), []);
});

test('a wire goes when either end goes; its copper comes back unless the end was destroyed', () => {
  const s = scene(), { d } = plant(s, 10, 10), a = put(s, 'accumulator', 26, 10), b = put(s, 'accumulator', 38, 10);
  const have = copperIn(s);
  wire(s, d, a); wire(s, a, b); assert.ok(copperIn(s) < have);
  cmd(s, { t: 'unwire', a: a.id, b: b.id }); assert.equal(C.circuitOf(s, b), null); assert.equal(C.wires(s).length, 1);
  removeBuilding(s, a); assert.equal(C.wires(s).length, 0); assert.equal(copperIn(s), have, 'all of it');
  const c = put(s, 'accumulator', 26, 10); wire(s, d, c); const left = copperIn(s);
  removeBuilding(s, c, true); assert.equal(copperIn(s), left); assert.equal(C.wires(s).length, 0);
  assert.equal(C.circuitOf(s, d), null); no(s, { t: 'unwire', a: d.id }, /no wire/);
  const r = s.colony.current; assert.deepEqual([r.w, r.s.filter((e) => e[0] === c.id), r.p], [[], [], []]);
});

test('a new machine near a wired one is wired by itself, in its own space, and the player can undo it', () => {
  const s = scene(), { d } = plant(s, 10, 10);
  const a = put(s, 'accumulator', 18, 10);
  assert.ok(C.circuitOf(s, a), 'eight tiles or nearer'); assert.equal(C.wires(s)[0].auto, true);
  assert.equal(letters(s, 'wireauto').length, 1); assert.match(letters(s, 'wireauto')[0].data.text, /accumulator is wired to the dynamo near it, for 2 copper/);
  assert.equal(C.circuitOf(s, put(s, 'accumulator', 18, 30)), null, 'too far');
  // a walled room beside it
  for (let k = 20; k <= 24; k++) { put(s, 'wall', k, 8); put(s, 'wall', k, 12); if (k > 20 && k < 24) { put(s, 'wall', 20, k - 12); put(s, 'wall', 24, k - 12); } }
  const inside = put(s, 'accumulator', 22, 10);
  assert.equal(C.circuitOf(s, inside), null, 'another space'); assert.equal(C.currentWhy(s, inside).key, 'elec.why.accLoose');
  wire(s, a, inside); assert.ok(C.circuitOf(s, inside), 'by hand it goes through the wall');
  // undone by hand: left alone from then on
  cmd(s, { t: 'unwire', a: a.id, b: d.id }); assert.equal(C.circuitOf(s, d), null);
  const e = put(s, 'accumulator', 16, 13);
  assert.equal(C.wires(s).filter((w) => w.a === e.id || w.b === e.id).length, 1); assert.equal(letters(s, 'wireauto').length, 1, 'told once');
  // no copper, no wire
  const t = scene('POOR', 0), q = plant(t, 10, 10).d, x = put(t, 'accumulator', 16, 10);
  assert.equal(C.circuitOf(t, x), null); assert.equal(C.wireCheck(t, q, x).why, 'elec.no.copper'); assert.deepEqual(C.wireCheck(t, q, x).cost, { 'ingot:copper': 1 });
  // the machines stood first, the dynamo came later
  const u = scene('LATE'), m1 = put(u, 'accumulator', 18, 10), m2 = put(u, 'accumulator', 18, 13); assert.equal(C.circuits(u).length, 0);
  const late = plant(u, 10, 10).d; assert.equal(C.circuitOf(u, late).parts.length, 3);
});

test('safety, then food, then work; what is spare is stored and given back; one machine may move', () => {
  const s = scene(), { b, d } = plant(s, 10, 10);
  const pump = put(s, 'screwpump', 30, 10), h = put(s, 'hoist', 34, 20), saw = put(s, 'powersaw', 30, 14), saw2 = put(s, 'powersaw', 30, 17), saw3 = put(s, 'powersaw', 30, 20);
  for (const m of [pump, h, saw, saw2, saw3]) cmd(s, { t: 'motor', id: m.id, on: true });
  wire(s, d, pump); for (const m of [h, saw, saw2, saw3]) if (!C.circuitOf(s, m) || C.circuitOf(s, m).id !== C.circuitOf(s, d).id) wire(s, pump, m);
  hours(s);
  let c = C.circuitOf(s, d);
  assert.equal(c.use, 5 + 10 + 18); assert.equal(c.make, 30); assert.deepEqual(c.need, [5, 0, 28]);
  assert.equal(C.orderOf(s, pump), 'safety'); assert.equal(C.currentOf(s, pump), 100);
  assert.equal(C.currentOf(s, saw), Math.floor((25 * 100) / 28)); assert.equal(C.currentOf(s, h), C.currentOf(s, saw), 'pro rata');
  assert.deepEqual(c.short.sort(), ['Powered hoist', 'Powered saw', 'Powered saw', 'Powered saw']);
  assert.equal(C.currentWhy(s, saw).key, 'elec.why.short'); assert.equal(C.currentWhy(s, saw).fix, 'dynamo'); assert.match(C.currentWhy(s, saw).text, /89 percent/);
  cmd(s, { t: 'currentorder', id: h.id, to: 'food' });
  assert.equal(C.currentOf(s, h), 100); assert.equal(C.currentOf(s, saw), Math.floor((15 * 100) / 18));
  cmd(s, { t: 'currentorder', id: h.id }); assert.equal(C.orderOf(s, h), 'work'); assert.deepEqual(s.colony.current.o, []);
  no(s, { t: 'currentorder', id: b.id, to: 'food' }, /does not run on current/);
  // two saws off: 21 spare... and back again
  cmd(s, { t: 'motor', id: saw2.id, on: false }); cmd(s, { t: 'motor', id: saw3.id, on: false });
  const a = put(s, 'accumulator', 30, 12); hours(s);
  c = C.circuitOf(s, d); assert.equal(c.use, 21); assert.equal(c.flow, 9);
  const was = c.stored; hours(s, 10); c = C.circuitOf(s, d); assert.equal(c.stored, was + 90); assert.equal(C.storedIn(s, a).stored, c.stored); assert.equal(c.cap, 600);
  b.steam.lit = 0; P.markLoadsStale(s); hours(s);
  c = C.circuitOf(s, d); const full = c.stored; assert.equal(c.make, 0); assert.equal(C.currentOf(s, saw), 100, 'from the store'); assert.equal(c.flow, -21); assert.equal(c.tripped, null);
  hours(s, 2); assert.equal(C.circuitOf(s, d).stored, full - 42);
  run(s, H / 2); assert.equal(C.circuitOf(s, d).stored, full - 42 - 11, 'by the minute, for the card');
  while (C.circuitOf(s, d).stored > 5) hours(s);
  hours(s); assert.equal(C.circuitOf(s, d).stored, 0); assert.equal(C.currentOf(s, saw), 0); assert.equal(C.currentWhy(s, saw).key, 'elec.why.still');
});

test('taking current in the middle of an hour makes none and loses none', () => {
  const s = scene(), { d } = plant(s, 10, 10), a = put(s, 'accumulator', 16, 10), saw = put(s, 'powersaw', 16, 12);
  hours(s); const one = structuredClone(s.colony.current.s);
  run(s, H); assert.equal(s.colony.current.s[0][1] - one[0][1], 30 * H);
  // the same hour with a motor going on and off again every minute
  cmd(s, { t: 'motor', id: saw.id, on: true });
  const was = s.colony.current.s[0][1]; let want = 0;
  for (let k = 0; k < 60; k++) { cmd(s, { t: 'currentorder', id: saw.id, to: k % 2 ? 'work' : 'food' }); run(s, 10); want += 10 * 24; }
  C.solve(s); assert.equal(s.colony.current.s[0][1] - was, want, '24 an hour are left whatever was tapped');
  assert.equal(C.drawShot(s, saw, 20), true); const now = C.circuitOf(s, d).stored; assert.equal(C.drawShot(s, saw, now + 1), false); assert.equal(C.circuitOf(s, d).stored, now, 'nothing taken');
  assert.equal(C.drawShot(s, put(s, 'accumulator', 50, 50), 1), false, 'on no wire');
});

test('the breaker: short for hours it lets the workshops go, says so once, and one tap sets it', () => {
  const s = scene(), { d } = plant(s, 10, 10), l = [];
  const pump = put(s, 'screwpump', 30, 10); l.push(pump);
  for (let k = 0; k < 6; k++) l.push(put(s, 'powersaw', 30, 13 + k * 2));
  for (const m of l) cmd(s, { t: 'motor', id: m.id, on: true });
  for (const m of l) if (!C.circuitOf(s, d) || !C.circuitOf(s, d).parts.includes(m.id)) wire(s, d, m);
  hours(s, 2); assert.equal(C.circuitOf(s, d).tripped, null); assert.equal(letters(s, 'breakershort').length, 0);
  hours(s, 1);
  let c = C.circuitOf(s, d);
  assert.equal(c.tripped, 'work'); assert.equal(C.currentOf(s, pump), 100, 'safety stays'); assert.equal(C.currentOf(s, l[1]), 0);
  const q = letters(s, 'breakershort'); assert.equal(q.length, 1); assert.match(q[0].data.text, /asked for 41 current and got 30/); assert.match(q[0].data.text, /Build another dynamo or an accumulator/); assert.doesNotMatch(q[0].data.text, /\{/);
  assert.deepEqual([C.currentWhy(s, l[1]).key, C.currentWhy(s, l[1]).fix], ['elec.why.tripped', 'breaker']); assert.equal(C.currentWhy(s, pump), null);
  hours(s, 12); assert.equal(C.circuitOf(s, d).tripped, 'work', 'still too little for all'); assert.equal(letters(s, 'breakershort').length, 1, 'told once');
  cmd(s, { t: 'breaker', id: l[3].id }); assert.equal(C.circuitOf(s, d).tripped, null); assert.ok(C.currentOf(s, l[1]) > 0, 'at once');
  no(s, { t: 'breaker', id: pump.id }, /the breaker is set/);
  hours(s, 3); assert.equal(C.circuitOf(s, d).tripped, 'work'); assert.equal(letters(s, 'breakershort').length, 2, 'set by hand, it speaks again');
  // enough for everyone: it sets itself after a while, with no letter
  cmd(s, { t: 'motor', id: l[5].id, on: false }); cmd(s, { t: 'motor', id: l[6].id, on: false });
  hours(s, CURRENT.backH - 1); assert.equal(C.circuitOf(s, d).tripped, 'work'); hours(s, 1); c = C.circuitOf(s, d); assert.equal(c.tripped, null); assert.deepEqual(c.short, []);
  assert.equal(s.colony.world ? s.colony.world.fire.length : 0, 0, 'no fire');
  for (const e of s.rt.events || []) assert.ok(!/fire|burn/i.test(e.name), e.name);
});

test('the breaker: a circuit of workshops alone comes back by itself when the shaft turns again', () => {
  const s = scene(), { b, d } = plant(s, 10, 10), l = [0, 1].map((k) => put(s, 'powersaw', 16, 12 + k * 3));
  for (const m of l) cmd(s, { t: 'motor', id: m.id, on: true });
  hours(s); assert.equal(C.currentOf(s, l[0]), 100);
  b.steam.lit = 0; P.markLoadsStale(s); hours(s, 5); assert.equal(C.circuitOf(s, d).tripped, 'work'); assert.equal(C.dynamoIdle(s, d), false, 'it must show that it could');
  b.steam.lit = 1; P.markLoadsStale(s); hours(s, CURRENT.backH + 1); assert.equal(C.circuitOf(s, d).tripped, null); assert.equal(C.currentOf(s, l[0]), 100); assert.equal(letters(s, 'breakershort').length, 1);
});

test('the breaker: a circuit asked for far more than its wire carries trips, all but safety', () => {
  const s = scene('OVER', 600), { d } = plant(s, 10, 10), l = [];
  for (let k = 0; k < 20; k++) { const m = put(s, 'hoist', 20 + (k % 5) * 3, 20 + ((k / 5) | 0) * 3); l.push(m); spawn(s, 'brass', null, 0, 2, 4, 3, { z: Z }); cmd(s, { t: 'motor', id: m.id, on: true }); }
  const pump = put(s, 'screwpump', 20, 16); cmd(s, { t: 'motor', id: pump.id, on: true });
  for (const m of [...l, pump]) if (!C.circuitOf(s, d) || !C.circuitOf(s, d).parts.includes(m.id)) wire(s, d, m);
  assert.equal(C.circuitOf(s, d).use, 205); assert.ok(205 > (WIRE.carry * WIRE.tripPct) / 100);
  hours(s, 1); assert.equal(C.circuitOf(s, d).tripped, null); hours(s, 1);
  assert.equal(C.circuitOf(s, d).tripped, 'all'); assert.equal(letters(s, 'breakerover').length, 1); assert.match(letters(s, 'breakerover')[0].data.text, /ask for 205 current, and one wire carries 120/);
  assert.equal(C.currentOf(s, l[0]), 0); assert.equal(C.currentOf(s, pump), 100, 'nobody is harmed'); assert.equal(C.currentWhy(s, l[0]).key, 'elec.why.overload');
  cmd(s, { t: 'breaker', id: d.id }); assert.equal(C.circuitOf(s, d).tripped, null);
  hours(s, 2); assert.equal(C.circuitOf(s, d).tripped, 'all', 'nothing has changed');
});

test('never more than the wire carries', () => {
  const s = scene('CARRY', 600), all5 = [];
  for (let k = 0; k < 5; k++) all5.push(plant(s, 8, 8 + k * 4).d);
  for (let k = 1; k < 5; k++) if (!C.circuitOf(s, all5[k]) || C.circuitOf(s, all5[k]).id !== C.circuitOf(s, all5[0]).id) wire(s, all5[0], all5[k]);
  const l = []; for (let k = 0; k < 14; k++) { const m = put(s, 'hoist', 24 + (k % 5) * 3, 20 + ((k / 5) | 0) * 3); l.push(m); cmd(s, { t: 'motor', id: m.id, on: true }); }
  for (const m of l) if (!C.circuitOf(s, all5[0]).parts.includes(m.id)) wire(s, all5[0], m);
  hours(s); const c = C.circuitOf(s, all5[0]);
  assert.equal(c.make, 150); assert.equal(c.use, 140); assert.equal(c.served, WIRE.carry); assert.equal(c.flow, 0); assert.equal(C.currentOf(s, l[0]), Math.floor(12000 / 140));
});

test('motors: every machine that runs on a shaft takes one, and then it is a turning drive', () => {
  const users = Object.keys(POWER).filter((k) => POWER[k].use && k !== 'dynamo');
  assert.ok(['triphammer', 'poweredbellows', 'powersaw', 'millstonedrive', 'pump', 'screwpump', 'hoist', 'cartwinch', 'printinghouse', 'bellowsfan', 'triphammermill'].every((k) => users.includes(k)), users.join());
  const s = scene('MOT', 900), { d } = plant(s, 10, 10), l = [];
  for (let k = 0; k < 40; k++) spawn(s, 'brass', null, 0, 2, 4, 4, { z: Z });
  users.forEach((k, i) => l.push(put(s, k, 20 + (i % 4) * 5, 20 + ((i / 4) | 0) * 5)));
  for (const m of l) { assert.equal(C.canMotor(s, m).ok, true, m.def); assert.equal(C.needsCurrent(m), false); }
  for (const k of ['boiler', 'dynamo', 'accumulator', 'gearbox', 'windmill', 'bed']) { const x = put(s, k, 50, 50); assert.equal(C.canMotor(s, x).ok, false, k); removeBuilding(s, x); }
  // one at a time, so that each gets all it needs
  for (const m of l) {
    const brass = s.rt.stock.brass, was = P.powerShare(s, m);
    assert.deepEqual(C.canMotor(s, m).cost, { ...MOTOR.cost });
    const r = cmd(s, { t: 'motor', id: m.id, on: true });
    if (!r.wired) wire(s, d, m); else if (!C.circuitOf(s, d) || !C.circuitOf(s, d).parts.includes(m.id)) wire(s, d, m);
    assert.equal(s.rt.stock.brass, brass - 2); assert.equal(C.hasMotor(s, m), true); assert.equal(C.canMotor(s, m).why, 'elec.no.hasMotor');
    assert.equal(P.powerShare(s, m), 100, m.def); assert.ok(P.netOf(s, m).motor); assert.equal(P.netOf(s, m).use, POWER[m.def].use);
    assert.equal(P.shaftCap(s), Infinity); assert.equal(P.netOf(s, d).use, 30);
    if (POWER[m.def].serves && POWER[m.def].serves.includes(m.def)) { assert.deepEqual(P.benchPower(s, m), { net: true, pct: POWER[m.def].pct }); assert.equal(powerWorkPct(s, { t: 'craft', b: m.id }), POWER[m.def].pct); }
    if (m.def === 'pump') assert.equal(pumpPeriod(s, m), PUMP.stroke);
    if (m.def === 'bellowsfan') assert.equal(P.fanPct(s, m), 200);
    if (m.def === 'hoist') assert.equal(hoistPower(s, m), 100);
    if (m.def === 'screwpump') assert.equal(stackShare(s, screwStack(s, m) || { pumps: [m] }), 100);
    const lies = copperIn(s);
    cmd(s, { t: 'motor', id: m.id, on: false });
    assert.equal(C.hasMotor(s, m), false); assert.equal(m.motor, null); assert.equal(P.powerShare(s, m), was, 'as it was'); assert.ok(copperIn(s) > lies, 'the copper comes back'); assert.equal(C.circuitOf(s, m), null, 'and its wire with it');
  }
  no(s, { t: 'motor', id: l[0].id, on: false }, /no motor/);
});

test('motors: a bench beside one gets what a shaft would give it, once; with no current the machine is what it was', () => {
  const s = scene('BENCH'), { b, d } = plant(s, 10, 10);
  const forge = put(s, 'forge', 30, 10), size = def('structure', 'forge').size, ham = put(s, 'triphammer', 30 + size[0], 10);
  cmd(s, { t: 'motor', id: ham.id, on: true }); wire(s, d, ham);
  assert.deepEqual(P.benchPower(s, forge), { net: true, pct: 30 }); assert.equal(powerWorkPct(s, { t: 'craft', b: forge.id }), 30);
  // the same hammer on a shaft of its own, turning too: not twice
  const w = put(s, 'boiler', 40, 10); w.steam = { fuel: 48, lit: 1, p: 0, warn: -1 };
  for (let x = 31 + size[0]; x < 40; x++) put(s, 'axle', x, 10, 1);
  P.markPowerDirty(s); run(s);
  assert.equal(P.benchPower(s, forge).pct, 30); assert.equal(P.powerNets(s).baseOf.get(ham.id).use, 0, 'it takes nothing from the shaft now');
  b.steam.lit = 0; P.markLoadsStale(s); run(s, CURRENT.every);
  assert.equal(C.currentOf(s, ham), 0); assert.equal(P.netOf(s, ham).motor, undefined); assert.equal(P.powerShare(s, ham), 100, 'the shaft takes over'); assert.equal(P.powerNets(s).baseOf.get(ham.id).use, 8);
  // a hand pump with a dead motor is worked by hand
  const pump = put(s, 'pump', 50, 40); cmd(s, { t: 'motor', id: pump.id, on: true });
  assert.equal(P.powerShare(s, pump), -1); assert.equal(pumpPeriod(s, pump), 0); assert.equal(C.currentWhy(s, pump).key, 'elec.why.noWire');
  // held still by a lever, a machine asks for nothing
  b.steam.lit = 1; P.markLoadsStale(s); const saw = put(s, 'powersaw', 30, 20); cmd(s, { t: 'motor', id: saw.id, on: true }); wire(s, d, saw); hours(s);
  const use = C.circuitOf(s, d).use; assert.equal(use, 14);
  s.colony.world = s.colony.world || null; const { ensureWorld, putKey } = W_REC; putKey(ensureWorld(s).mech, [saw.id, 2]); P.markLoadsStale(s); run(s, CURRENT.every);
  assert.equal(C.circuitOf(s, d).use, 8); assert.equal(C.currentOf(s, saw), 0);
});

test('flooded machines stop until dry and say so; a pump stands in water', () => {
  const s = scene(), { d } = plant(s, 10, 10), a = put(s, 'accumulator', 16, 10), saw = put(s, 'powersaw', 18, 12), pump = put(s, 'pump', 18, 9);
  for (const m of [saw, pump]) cmd(s, { t: 'motor', id: m.id, on: true });
  hours(s, 2); assert.equal(C.currentOf(s, saw), 100); assert.equal(C.currentOf(s, pump), 100);
  const wet = (b, v) => { s.L.fluid[idx(b.x, b.y, Z)] = v; run(s, CURRENT.every); };
  wet(saw, 2); assert.equal(C.currentOf(s, saw), 100, 'wet feet'); wet(saw, 5); wet(pump, 5);
  assert.equal(C.currentOf(s, saw), 0); assert.equal(C.currentWhy(s, saw).key, 'elec.why.flooded'); assert.equal(C.currentOf(s, pump), 100); assert.equal(C.circuitOf(s, d).use, 5);
  wet(d, 6); assert.equal(C.circuitOf(s, d).make, 0); assert.equal(P.useNow(s, d), 0); assert.equal(C.currentOf(s, pump), 100, 'from the store');
  wet(a, 6); assert.equal(C.currentOf(s, pump), 0); assert.equal(C.drawShot(s, pump, 1), false);
  for (const b of [saw, pump, d, a]) wet(b, 0);
  assert.equal(C.currentOf(s, saw), 100); assert.equal(C.currentWhy(s, saw), null); assert.deepEqual(s.colony.current.f, []);
});

test('a machine may ask for less than all (bindNeed)', () => {
  const s = scene(), { d } = plant(s, 10, 10), saw = put(s, 'powersaw', 16, 12);
  let part = 50;
  try {
    C.bindNeed('powersaw', () => part); cmd(s, { t: 'motor', id: saw.id, on: true }); hours(s);
    assert.equal(C.circuitOf(s, d).use, 3); part = 0; hours(s); assert.equal(C.circuitOf(s, d).use, 0); assert.equal(C.dynamoIdle(s, d), true); assert.equal(C.currentWhy(s, saw), null);
    part = 100; C.currentStale(s); run(s); assert.equal(C.circuitOf(s, d).use, 6); assert.equal(C.currentOf(s, saw), 100);
  } finally { C.bindNeed('powersaw', null); }
});

/** A founded hold with a plant, stores and motors, played whole with step(). */
function hold(seed) {
  const s = foundColony({ seed, name: 'Copperhold', d: 20 });
  step(s);
  const z = s.zS;
  for (const t of all('tech')) grantTech(s, t.id);
  const OPEN = [TER.GRASS, TER.MEADOW, TER.DIRT], c = s.colony.centre;
  let at = null;
  const free = (x, y) => { for (let j = 0; j < 7; j++) for (let i = 0; i < 12; i++) { const v = idx(x + i, y + j, z); if (!OPEN.includes(s.L.terrain[v]) || s.rt.occ[v] >= 0 || s.L.zone[v]) return false; } return true; };
  for (let r = 6; r < 60 && !at; r++) for (let y = Math.max(2, c.y - r); y <= Math.min(s.h - 10, c.y + r) && !at; y++) for (let x = Math.max(2, c.x - r); x <= Math.min(s.w - 15, c.x + r) && !at; x++) if (free(x, y)) at = [x, y];
  assert.ok(at, 'room for a plant');
  const put3 = (id, dx, dy) => put(s, id, at[0] + dx, at[1] + dy, 0, z), zone = Math.max(1, ...s.zones.map((q) => q.id + 1));
  s.zones.push(newZone(zone, 'stockpile', { name: 'Copper' }));
  for (let i = 0; i < 6; i++) s.L.zone[idx(at[0] + i, at[1] + 6, z)] = zone;
  spawn(s, 'ingot', 'copper', 0, 150, at[0], at[1] + 6, { z }); spawn(s, 'brass', null, 0, 20, at[0] + 5, at[1] + 6, { z });
  const b = put3('boiler', 0, 0); b.steam = { fuel: 48, lit: 1, p: 0, warn: -1 };
  put3('gearbox', 2, 0);
  return { s, b, d: put3('dynamo', 3, 0), a: put3('accumulator', 6, 0), m: [put3('powersaw', 7, 2), put3('pump', 4, 3), put3('triphammer', 9, 0), put3('accumulator', 10, 4)] };
}

test('save and load in the middle: the hold goes on as if nothing had happened', async () => {
  const { s, b, d, a, m } = hold('CUR-SAVE');
  for (const k of m.slice(0, 3)) cmd(s, { t: 'motor', id: k.id, on: true });
  cmd(s, { t: 'currentorder', id: m[0].id, to: 'safety' });
  assert.equal(C.circuits(s).length, 1); assert.equal(C.circuitOf(s, d).parts.length, 6);
  for (let k = 0; k < 817; k++) step(s);
  forgetPristine();
  const q = await loadBlob(await saveBlob(s));
  assert.deepEqual(q.colony.current, s.colony.current); assert.equal(q.bld[m[0].id].motor, 1); assert.equal(stateHash(q), stateHash(s));
  assert.deepEqual(C.wires(q), C.wires(s)); assert.deepEqual(P.powerNets(q).nets.map((n) => [n.parts, n.share, n.use]), P.powerNets(s).nets.map((n) => [n.parts, n.share, n.use]));
  const play = (x) => {
    const go = (n) => { for (let k = 0; k < n; k++) step(x); };
    go(100); x.bld[b.id].steam.lit = 0; P.markLoadsStale(x); go(700);
    cmd(x, { t: 'unwire', a: a.id }); go(333);
    cmd(x, { t: 'wire', a: a.id, b: d.id }); go(700);
    removeBuilding(x, x.bld[m[2].id]); go(200);
    return stateHash(x);
  };
  const one = play(s), two = play(q);
  assert.equal(two, one, 'the same to the last bit'); assert.deepEqual(C.circuits(q), C.circuits(s)); assert.deepEqual(checkState(s), []);
});

test('the screen of a hold that runs in the worker: every read is safe while records come in turn, and right in the end', async () => {
  const { s, b, d, a, m } = hold('CUR-MIR');
  const q = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) }), src = new MirrorSource(s);
  const post = (full) => applyPatch(q, structuredClone(src.collect({ full }).patch), { mark: () => {} });
  const look = () => { C.circuits(q); C.wires(q, q.zS); for (const o of q.bld) if (o) { C.currentWhy(q, o); C.currentOf(q, o); C.circuitOf(q, o); C.orderOf(q, o); C.canMotor(q, o); C.storedIn(q, o); C.wireCheck(q, d.id, o); P.powerShare(q, o); P.useNow(q, o); } };
  post(true); look();
  const go = (n) => { for (let k = 0; k < n; k++) { step(s); post(false); look(); } };
  for (const k of m.slice(0, 3)) cmd(s, { t: 'motor', id: k.id, on: true });
  go(9); cmd(s, { t: 'motor', id: m[0].id, on: false }); go(5); removeBuilding(s, m[2]); go(5);
  const n = put(s, 'accumulator', a.x, a.y + 2, 0, s.zS); go(5); cmd(s, { t: 'unwire', a: a.id }); go(5); removeBuilding(s, n); go(5);
  s.bld[b.id].steam.lit = 0; P.markLoadsStale(s); go(700);
  const before = JSON.stringify(q.colony.current); look(); assert.equal(JSON.stringify(q.colony.current), before, 'reading changes nothing');
  assert.deepEqual(q.colony.current, s.colony.current); assert.deepEqual(C.circuits(q), C.circuits(s)); assert.deepEqual(C.wires(q), C.wires(s));
  for (const o of s.bld) if (o) { assert.deepEqual(C.currentWhy(q, o.id), C.currentWhy(s, o.id)); assert.equal(P.powerShare(q, q.bld[o.id]), P.powerShare(s, o)); }
});

test('a hold with nothing electric keeps no record, hashes as before, and costs nothing', () => {
  const s = scene();
  put(s, 'powersaw', 20, 20); put(s, 'pump', 24, 20); run(s, 1300);
  assert.equal(s.colony.current, undefined); assert.doesNotMatch(entitiesJSON(s), /"motor"/);
  assert.deepEqual(C.circuits(s), []); assert.deepEqual(C.wires(s), []); assert.equal(C.currentOf(s, 0), 0); assert.equal(C.circuitOf(s, 0), null); assert.equal(C.currentWhy(s, 0), null);
  setModern(false);
  try {
    put(s, 'dynamo', 30, 30); assert.equal(s.colony.current, undefined, 'the flag off: nothing happens');
    no(s, { t: 'motor', id: 0, on: true }, /Electricity/); no(s, { t: 'wire', a: 0, b: 1 }, /Electricity/);
  } finally { setModern(null); setModern(true); }
  // a page without the flag: no row is listed
  const code = "const c = await import('./js/game/core/content.js'); const f = await import('./js/game/core/flags.js'); const T = c.all('tech').map((t) => t.id); console.log(JSON.stringify([f.MODERN, f.modernOn(), T.includes('electricity'), T.indexOf('mixtures'), T.length, c.all('structure').some((d) => d.gate === 'MODERN')]));";
  const v = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd: fileURLToPath(new URL('../..', import.meta.url)) }), o = JSON.parse(v.stdout);
  if (!o[0]) assert.deepEqual(o, [false, false, false, 59, 60, false]); else assert.deepEqual(o.slice(2, 5), [true, 59, 68]);
});

test('words: every reason has a sentence, and nothing is left unfilled', () => {
  for (const g of [ELEC_WORDS.why, ELEC_WORDS.no]) for (const [k, t] of Object.entries(g)) assert.ok(t.length > 10 && !/[^\x20-\x7e]/.test(t), k);
  assert.ok(hasTech(scene(), 'motors'));
});

test('budget: 60 machines on 4 circuits', () => {
  const s = scene('BUDGET', 5000), list = [];
  spawn(s, 'brass', null, 0, 200, 14, 3, { z: Z });
  for (let c = 0; c < 4; c++) {
    const X = 8 + (c % 2) * 34, Y = 8 + (c >> 1) * 32, { d } = plant(s, X, Y), first = [d];   // far enough apart to stay four
    for (let k = 0; k < 14; k++) { const x = X + (k % 4) * 3, y = Y + 4 + ((k / 4) | 0) * 3, m = put(s, k < 2 ? 'accumulator' : ['powersaw', 'pump', 'hoist', 'triphammer', 'bellowsfan'][k % 5], x, y); if (k >= 2) cmd(s, { t: 'motor', id: m.id, on: true }); first.push(m); }
    for (const m of first) if (m !== d && !(C.circuitOf(s, d) && C.circuitOf(s, d).parts.includes(m.id))) { const o = C.circuitOf(s, m); if (!o || o.id !== C.circuitOf(s, d)?.id) wire(s, d, m); }
    list.push(...first);
  }
  assert.ok(list.length >= 60); assert.deepEqual(C.circuits(s).map((c) => c.parts.length), [15, 15, 15, 15]);
  run(s, 1200);
  const round = (n) => { let sum = 0, top = 0; for (let k = 0; k < n; k++) { if (k % 100 === 0) P.markLoadsStale(s); s.tick++; const a = performance.now(); C.currentSystem(s); P.powerNets(s); const t = performance.now() - a; sum += t; if (t > top) top = t; } return [sum / n, top]; };
  // a spike of our own comes back in every round of three hours; one of a busy computer does not
  const l = Array.from({ length: 10 }, () => round(1800)), mean = l.reduce((a, r) => a + r[0], 0) / l.length, top = Math.min(...l.map((r) => r[1]));
  // laying, building and fitting are taps: one look for a way over the longest wire
  const x = put(s, 'accumulator', 4, 60), y = put(s, 'accumulator', 40, 57), ways = Array.from({ length: 20 }, () => { const a = performance.now(); assert.ok(C.wayFor(s, x, y).length - 1 <= WIRE.max); return performance.now() - a; }).sort((p, q) => p - q);
  console.log(`# current: ${C.circuits(s).length} circuits, ${list.length} machines: mean ${mean.toFixed(4)} ms a tick, worst tick ${top.toFixed(2)}, a way of ${C.wayFor(s, x, y).length - 1} tiles ${ways[10].toFixed(2)}`);
  assert.ok(mean < 0.2, `${mean}`); assert.ok(top < 4, `${top}`); assert.ok(ways[10] < 4);
});
