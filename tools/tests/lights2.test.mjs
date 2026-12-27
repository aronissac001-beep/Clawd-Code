// v0.8 LIT: wall-mounted lights and lights with no fuel (flag LIGHTS2, forced on per test with world/fuel.js setLights2
// and back after). Placement on a wall face, no refuel work for a light, the light on the open side only, a wall light
// coming off with its wall, building one through the giver, a save round trip, and the flag-off guarantee. Small
// 32 x 32 x 5 holds: rock everywhere, a carved floor on level Z (no sky reaches it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW } from '../../js/game/core/grid.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { footprint } from '../../js/game/world/pass.js';
import { lightRebuild, lightOf } from '../../js/game/world/light.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { heatSources } from '../../js/game/world/temperature.js';
import * as F from '../../js/game/world/fuel.js';
import { checkMount, resolveTap, mountSpots, wallMountTool } from '../../js/game/tools/wallmount.js';
import { wallMountSystem, WALLMOUNT_GIVER } from '../../js/game/colony/verbs/lightnet.js';
import { refuelTargets } from '../../js/game/world/fuel.js';
import { spawn } from '../../js/game/work/items.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { validate } from '../../js/data/schema.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { BUILD_TABS } from '../../js/ui/architect.js';
import { LIGHTS2 as FLAG } from '../../js/game/core/flags.js';

const Z = 2;
const WALLS = ['wall_torch', 'wall_sconce', 'wall_lantern', 'crystal_sconce'];
const on = (fn) => { F.setLights2(true); try { return fn(); } finally { F.setLights2(null); } };
const off = (fn) => { F.setLights2(false); try { return fn(); } finally { F.setLights2(null); } };

/** Level Z carved: room A x 2-12, y 2-8 and room B x 2-12, y 10-14, with a 1-thick rock wall at y 9 between them. */
function hold(seed, work = 'build') {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 2; y <= 14; y++) for (let x = 2; x <= 12; x++) if (y !== 9) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;
  s.L.fog.fill(255);
  s.tick = 22 * TICKS_PER_HOUR;   // night
  initRuntime(s);
  setHoldCentre(s, 6, 5, Z);
  initRuntime(s);
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(4), y: ctrW(4), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = WORK_IDS[k] === work ? 1 : 0;
  c.sched.fill(1);
  c.custom = true;
  s.col.push(c);
  return { s, c };
}
const done = (s, def, x, y, rot = 0, init = {}) => {
  const b = addBuilding(s, def, x, y, rot, null, { st: 'done', z: Z, ...init });
  s.rt.dirty.light = true;
  return b;
};
const light = (s) => lightRebuild(s);

test('LIT data: four wall lights, validated, no fuel, mount wall; the flag is on since v0.8.6', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(FLAG, true, 'on since v0.8.6 (W6 ship)');
  for (const id of WALLS) {
    const d = CONTENT.get('structure', id);
    assert.ok(d, id);
    assert.equal(d.mount, 'wall');
    assert.ok(d.light && !d.light.fuel, `${id} burns nothing`);
    assert.ok(d.cost && Object.keys(d.cost).length, `${id} has a cost`);
    assert.ok(d.flags.includes('light'));
  }
  const tab = BUILD_TABS.find((t) => t.id === 'light');
  off(() => assert.ok(!WALLS.some((id) => tab.pick(CONTENT.get('structure', id))), 'not in the menu with the flag off'));
  on(() => {
    assert.ok(WALLS.every((id) => tab.pick(CONTENT.get('structure', id))), 'listed under Light with the flag on');
    assert.match(tab.help, /no fuel/i);
  });
});

test('placement: a wall face with an open side; never a floor, a shut side or the same face twice', () => on(() => {
  const { s } = hold('LIT-PLACE');
  // the rock at (7, 9) between the rooms: north face opens on room A, south face on room B
  assert.equal(checkMount(s, 'wall_torch', 7, 9, Z, 0), null, 'north face');
  assert.equal(checkMount(s, 'wall_torch', 7, 9, Z, 2), null, 'south face');
  assert.match(checkMount(s, 'wall_torch', 7, 9, Z, 1), /not open/, 'east of it is more rock');
  assert.match(checkMount(s, 'wall_torch', 7, 5, Z, 0), /needs a wall/, 'a floor is no wall');
  assert.match(checkMount(s, 'brazier', 7, 9, Z, 0), /not a wall light/);
  assert.match(checkMount(s, 'wall_torch', 20, 20, Z, 0), /not open/, 'solid rock all round');
  // a tap on the floor in room B hangs it on the wall to its north, lighting that floor
  const t1 = resolveTap(s, 'wall_torch', 7, 10, Z, null);
  assert.ok(t1.ok, t1.why);
  assert.deepEqual([t1.x, t1.y, t1.face], [7, 9, 2], 'a floor tap at y 10 finds the wall at y 9 to its north (its south face)');
  assert.equal(t1.open, idx(7, 10, Z));
  // a tap on the wall itself picks the south face first
  const t2 = resolveTap(s, 'wall_torch', 7, 9, Z, null);
  assert.deepEqual([t2.x, t2.y, t2.face], [7, 9, 2]);
  // v0.12.0: every side that fits, the one seen first ahead: both faces of the thin wall, the two walls of a corner
  const at = (x, y) => mountSpots(s, 'wall_torch', x, y, Z).map((p) => [p.x, p.y, p.face]);
  assert.deepEqual(at(7, 9), [[7, 9, 2], [7, 9, 0]], 'the wall between two rooms');
  assert.deepEqual(at(2, 2), [[2, 1, 2], [1, 2, 1]], 'a floor in a corner: the wall to its north, the wall to its west');
  assert.deepEqual(at(7, 10), [[7, 9, 2]], 'a floor beside one wall'); assert.deepEqual(at(7, 5), [], 'the middle of a room'); assert.deepEqual(at(20, 20), [], 'solid rock');
  // place it: no footprint, nothing in occ, the floor in front stays free for a building
  const r = applyCommand(s, { t: 'wallMount', def: 'wall_torch', x: 7, y: 9, z: Z, face: 2 });
  assert.ok(r.ok, r.reason);
  const b = s.bld[r.id];
  assert.deepEqual(footprint(s, b), []);
  assert.equal(s.rt.occ[idx(7, 9, Z)], -1);
  assert.equal(s.rt.occ[idx(7, 10, Z)], -1);
  assert.deepEqual(b.need, { wood: 4 });
  assert.match(checkMount(s, 'wall_torch', 7, 9, Z, 2), /already hangs/);
  assert.equal(checkMount(s, 'wall_sconce', 7, 9, Z, 0), null, 'the other face is free');
  const r2 = applyCommand(s, { t: 'place', def: 'bed', x: 7, y: 10, z: Z, rot: 0 });
  assert.ok(r2.ok, 'a bed still fits on the floor in front: ' + r2.reason);
  // a finished built wall takes a light too, a blueprint wall does not
  const w = addBuilding(s, 'wall', 4, 6, 0, null, { z: Z });
  assert.match(checkMount(s, 'wall_torch', 4, 6, Z, 2), /needs a wall/, 'a wall blueprint');
  removeBuilding(s, w);
  addBuilding(s, 'wall', 4, 6, 0, null, { st: 'done', z: Z });
  assert.equal(checkMount(s, 'wall_torch', 4, 6, Z, 2), null, 'a finished wall');
  assert.equal(s.rt.occ[idx(4, 6, Z)] >= 0, true);
  // flag off: refused
  off(() => assert.match(checkMount(s, 'wall_torch', 7, 9, Z, 0), /not available/));
}));

test('no light needs fuel: no refuel target, no burn, stored fuel kept; fires that heat still burn for their heat', () => on(() => {
  const { s } = hold('LIT-FUEL');
  const sc = done(s, 'sconce', 3, 3, 0, { fuel: 777 });
  const ln = done(s, 'lantern', 5, 3, 0, { fuel: 0 });
  const br = done(s, 'brazier', 9, 3, 0, { fuel: 0 });
  const cf = done(s, 'campfire', 11, 7, 0, { fuel: 0 });
  assert.equal(F.usesFuel(s, sc), false); assert.equal(F.usesFuel(s, ln), false);
  assert.equal(F.usesFuel(s, br), true, 'a brazier heats: it still burns');
  assert.equal(F.usesFuel(s, cf), true);
  assert.deepEqual(refuelTargets(s), [br.id, cf.id].sort((a, b) => a - b), 'only the fires that heat are refuelled');
  assert.ok(lightOf(s, ln) && lightOf(s, sc), 'lights shine with no fuel');
  assert.ok(lightOf(s, br), 'a cold brazier still gives light');
  assert.ok(!heatSources(s).some((h) => h.b.id === br.id), 'but no heat without fuel');
  step(s, 600);
  assert.equal(sc.fuel, 777, 'stored fuel ignored, not deleted');
  const L = light(s);
  assert.ok(L[idx(5, 4, Z)] >= 2, 'the lantern lights its floor with no candle');
  // flag off: the same lantern with no candle is dark, and the sconce burns its wood again
  off(() => {
    assert.equal(lightOf(s, ln), null);
    assert.equal(F.usesFuel(s, sc), true);
    assert.ok(refuelTargets(s).includes(ln.id));
  });
}));

test('a wall light lights the open side only: room B is lit, room A behind the 1-thick wall is not', () => on(() => {
  const { s } = hold('LIT-SIDE');
  done(s, 'wall_lantern', 7, 9, 2);   // south face: lights room B
  const L = light(s);
  assert.equal(L[idx(7, 10, Z)], 2, 'full light on the face tile');
  assert.ok(L[idx(7, 14, Z)] >= 1, 'within 6 tiles');
  assert.equal(L[idx(7, 8, Z)], 0, 'the other side of the wall stays dark');
  assert.equal(L[idx(7, 5, Z)], 0);
  assert.equal(L[idx(7, 9, Z)], 0, 'the wall holds no light');
  // the torch on the north face lights room A with radius 4 and level 2
  done(s, 'wall_torch', 7, 9, 0);
  const L2 = light(s);
  assert.equal(L2[idx(7, 8, Z)], 2);
  assert.equal(L2[idx(7, 3, Z)], 0, '5 tiles from the face: out of reach');
  // a shut face (a wall built in front) gives no light at all
  addBuilding(s, 'wall', 7, 10, 0, null, { st: 'done', z: Z });
  const L3 = light(s);
  assert.equal(L3[idx(6, 10, Z)], 0, 'no light leaks round a shut face');
  // the sim's own light pass agrees with the rebuild (C13)
  step(s, 2);
  assert.deepEqual([...s.rt.light], [...lightRebuild(s)]);
}));

test('mining or taking down the wall drops the light and its materials on the face tile', () => on(() => {
  const { s } = hold('LIT-WALL');
  const a = done(s, 'wall_torch', 7, 9, 2);
  const w = addBuilding(s, 'wall', 4, 6, 0, null, { st: 'done', z: Z });
  const b = done(s, 'wall_sconce', 4, 6, 3);   // the built wall's west face
  const bp = addBuilding(s, 'wall_lantern', 7, 9, 0, null, { z: Z });
  bp.got = { glass: 1 }; bp.st = 'frame';
  wallMountSystem(s);
  assert.ok(s.bld[a.id] && s.bld[b.id] && s.bld[bp.id], 'walls stand: nothing comes off');
  setTerrain(s, idx(7, 9, Z), TER.ROUGH);   // mined
  wallMountSystem(s);
  assert.ok(!s.bld[a.id], 'the torch is gone with its rock');
  assert.ok(!s.bld[bp.id], 'and the frame on the other face');
  const at = (x, y, k) => s.items.filter((it) => it && it.k === k && it.x === x && it.y === y && (it.z | 0) === Z).reduce((n, it) => n + it.n, 0);
  assert.equal(at(7, 10, 'wood'), 4, 'the torch drops its 4 wood on its face tile');
  assert.equal(at(7, 8, 'glass'), 1, 'the frame drops what was delivered on its face tile');
  removeBuilding(s, w);   // the built wall taken down
  wallMountSystem(s);
  assert.ok(!s.bld[b.id]);
  const near = (x, y, k) => s.items.filter((it) => it && it.k === k && Math.max(Math.abs(it.x - x), Math.abs(it.y - y)) <= 1 && (it.z | 0) === Z).reduce((n, it) => n + it.n, 0);
  assert.equal(near(3, 6, 'block'), 2, 'its 2 blocks at its face (one stack a tile: they spill beside it)'); assert.equal(near(3, 6, 'wood'), 2);
}));

test('a builder hangs a wall torch: fetches the wood to the face tile, works, and it shines', () => on(() => {
  const { s, c } = hold('LIT-BUILD');
  spawn(s, 'wood', null, 0, 10, 3, 3, { z: Z });
  const r = applyCommand(s, { t: 'wallMount', def: 'wall_torch', x: 7, y: 9, z: Z, face: 0 });
  assert.ok(r.ok, r.reason);
  assert.ok(WALLMOUNT_GIVER.candidates(s, c, 4).length === 1, 'one candidate');
  for (let k = 0; k < 40 && s.bld[r.id].st !== 'done'; k++) step(s, 60);
  const b = s.bld[r.id];
  assert.equal(b.st, 'done', 'built');
  step(s, 1);
  assert.ok(s.rt.light[idx(7, 8, Z)] >= 2, 'it lights the floor in front');
  const left = s.items.filter((it) => it && it.k === 'wood').reduce((n, it) => n + it.n, 0);
  assert.equal(left, 6, 'took its 4 wood');
  // marked for deconstruction: taken down from the face, refund dropped there
  assert.ok(applyCommand(s, { t: 'deconstruct', ids: [b.id] }).ok);
  for (let k = 0; k < 20 && s.bld[r.id]; k++) step(s, 60);
  assert.ok(!s.bld[r.id], 'taken down');
}));

test('save and reload: the same hash, and both go on the same', () => on(() => {
  const s = foundColony({ seed: 'LIT-SAVE', name: 'Lamp Hold' });
  const ce = s.colony.centre, z = ce.z | 0;
  // find a rock voxel beside an open one near the centre
  let put = null;
  for (let r = 1; r < 14 && !put; r++) for (let dy = -r; dy <= r && !put; dy++) for (let dx = -r; dx <= r && !put; dx++) {
    const x = ce.x + dx, y = ce.y + dy;
    for (let f = 0; f < 4 && !put; f++) if (!checkMount(s, 'wall_torch', x, y, z, f)) put = { x, y, f };
  }
  if (put) {
    const rr = applyCommand(s, { t: 'wallMount', def: 'wall_torch', x: put.x, y: put.y, z, face: put.f });
    assert.ok(rr.ok, rr.reason);
    addBuilding(s, 'wall_sconce', put.x, put.y, (put.f + 2) & 3, null, { st: 'done', z });
  }
  step(s, 300);
  const h = stateHash(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), h);
  step(s, 600); step(s2, 600);
  assert.equal(stateHash(s2), stateHash(s), 'continues the same');
}));

test('LIGHTS2 off: a sconce burns and goes dark as before; refuel targets as before (the legacy rule)', () => off(() => {
  const { s } = hold('LIT-LEGACY');
  const sc = done(s, 'sconce', 3, 3, 0);
  assert.ok(F.usesFuel(s, sc));
  sc.fuel = 0;
  assert.equal(lightOf(s, sc), null, 'no fuel, no light');
  assert.deepEqual(refuelTargets(s), [sc.id]);
  const run = () => { const { s: a } = hold('LIT-LEGACY-RUN'); done(a, 'brazier', 5, 5, 0, { fuel: TICKS_PER_DAY }); step(a, 900); return stateHash(a); };
  assert.equal(run(), run(), 'deterministic');
}));

/** The Build tool for a wall torch in the two rooms of hold(), with what it sent and said. */
function torchTool(s) {
  const sent = [], said = [], T = { undo: null };
  const S = { hint: (n) => n, onFace: (n, d) => `${n} ${d}`, sides: ['North', 'East', 'South', 'West'], pick: 'pick', side: (d) => d + ' side', wall: (d) => d + ' wall', stale: 'gone' };
  const ctx = { toast: (m) => said.push(m), redraw() {}, refreshBar() {}, hint() {} };
  const boxes = [], h = { S, deep: true, zv: () => Z, tileBox: (g, v, i) => boxes.push(i), lamp: (g, p) => boxes.push([p.x, p.y, p.face]), costText: () => '',
    sendOk: (c) => { sent.push(c); return applyCommand(s, c); } };
  return { t: wallMountTool({ kind: 'place', def: 'wall_torch', pending: null }, s, ctx, h), sent, said, boxes };
}
test('v0.12.0: more than one side fits: the tool shows them all and asks; one side fits: it hangs at once', () => on(() => {
  const { s } = hold('LIT-SIDES'), { t, sent, said, boxes } = torchTool(s), T = (x, y) => ({ x, y, z: Z });
  t.tap(T(7, 10)); assert.equal(sent.length, 1, 'one side: at once'); assert.equal(t.pending, null); assert.deepEqual(t.row(), []);
  // the wall between the rooms: two sides, nothing sent yet, both drawn with a lamp, a button each
  t.tap(T(5, 9)); assert.equal(sent.length, 1); assert.equal(t.pending.spots.length, 2); assert.equal(t.hintText(), 'pick');
  assert.deepEqual(t.row().map((b) => [b.id, b.icon, b.label]), [['side-2', 'wind.4', 'South side'], ['side-0', 'wind.0', 'North side']]);
  t.draw({}, { z: 1 }); assert.ok(boxes.some((b) => Array.isArray(b) && b[2] === 0) && boxes.some((b) => Array.isArray(b) && b[2] === 2));
  t.tap(T(5, 9)); assert.equal(sent.length, 1, 'the wall itself does not say which side'); assert.equal(t.pending.spots.length, 2);
  t.tap(T(5, 8)); assert.deepEqual([sent[1].x, sent[1].y, sent[1].face, sent[1].z], [5, 9, 0, Z], 'a tap on the floor of the side wanted'); assert.equal(t.pending, null);
  // a corner of a room: the walls are the choice, by button
  t.tap(T(2, 2)); assert.deepEqual(t.row().map((b) => [b.icon, b.label]), [['wind.0', 'North wall'], ['wind.6', 'West wall']]);
  t.row()[1].act(); assert.deepEqual([sent[2].x, sent[2].y, sent[2].face], [1, 2, 1]); assert.equal(t.pending, null);
  // a tap elsewhere asks there instead; Done with a question open hangs nothing; a spot built over meanwhile says so
  t.tap(T(9, 9)); t.tap(T(3, 9)); assert.deepEqual(t.pending.spots.map((p) => p.x), [3, 3]); t.done(); assert.equal(t.pending, null); assert.equal(sent.length, 3);
  t.tap(T(7, 5)); assert.match(said.at(-1), /tap a wall/); t.tap(T(5, 9)); assert.equal(sent.length, 4, 'one side left on that wall: at once'); t.tap(T(5, 9)); assert.match(said.at(-1), /already hangs/); assert.equal(sent.length, 4);
  // a drag ends as a tap does
  t.strokeStart(T(9, 9)); t.strokeMove(T(8, 9)); t.strokeEnd(false); assert.deepEqual(t.pending.spots.map((p) => [p.x, p.face]), [[8, 2], [8, 0]]); t.strokeStart(T(8, 8)); t.strokeEnd(true); assert.equal(sent.length, 4);
}));
