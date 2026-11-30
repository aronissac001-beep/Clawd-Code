// Step W4.3 (owner B; EMBERCROWN-WORLD.md 4.2 "Swimming", 12.6): swim and walk cost classes in
// js/game/systems/pathing.js, the swimmer's fallback search, followPath in water, and drowning.
// Oracle: a brute-force Dijkstra with swim costs equals plain A* cost on 200 seeded pairs; walker paths are
// unchanged (equal to the walker Dijkstra on the same pairs; { swim: false } hashes as no opts); a non-swimmer in
// deep water takes damage after 30 game seconds (600 ticks at 1x), and only while the PEOPLES2 gate is open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, TER_WALK10, TILE, W, H, D, N, PLANE, DX8, DY8, TER_UP, TER_DOWN } from '../../js/game/core/grid.js';
import { newColonist } from '../../js/game/core/schema.js';
import { rint } from '../../js/game/core/rand.js';
import { installContent } from '../../js/game/core/content.js';
import { installWorld } from '../../js/game/world/terrain.js';
import { buildStubMap } from '../../js/game/world/stubmap.js';
import { stepCost, passW } from '../../js/game/world/pass.js';
import { PEOPLES2 as PEOPLES2_ON } from '../../js/game/core/flags.js';
import {
  findPath, installMovement, requestPath, pathSystem, pathMover, movementSystem, GOAL, PATH, DROWN, canSwim, searchCap,
} from '../../js/game/systems/pathing.js';

const FLD = 7, EMB = 8;
/** flat3d with water: a deep river splitting level 0, wading and swimming pools of fluid, shallow fords, ember. */
function waterWorld(seed, w = 40, d = 4) {
  resetBus(); installContent(); installWorld(); installMovement();
  const s = createColony('SW-' + seed, { w, d });
  buildStubMap(s, 'flat3d', seed);
  if (!s.L.fluid) s.L.fluid = new Uint8Array(N);         // mapgen3 allocates it; the stub map does not
  const L = s.L, R = { rng: { main: seed * 7919 } }, r = (a, b) => rint(R, 'main', a, b);
  const open = (i) => TER_WALK10[L.terrain[i]] !== 0 && !TER_UP[L.terrain[i]] && !TER_DOWN[L.terrain[i]];
  for (let y = 0; y < H; y++) for (let x = 14; x <= 17; x++) { const i = idx(x, y, 0); if (open(i)) L.terrain[i] = y % 13 === 0 && x === 14 ? TER.SHALLOW : TER.DEEP; }
  // a deep moat (x 22-23) on every level, and no stairs or ramps east of it: the east blocks are walker islands
  for (let z = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 22; x < W; x++) {
    const i = idx(x, y, z), t = L.terrain[i];
    if (TER_UP[t] || TER_DOWN[t]) L.terrain[i] = TER.ROUGH;
    if (x <= 23 && TER_WALK10[L.terrain[i]] !== 0) L.terrain[i] = TER.DEEP;
  }
  for (let z = 0; z < D; z++) {
    for (let k = 0; k < 6; k++) {
      const x0 = r(1, W - 8), y0 = r(1, H - 8), ww = r(2, 7), hh = r(2, 7), dep = r(1, 7), ember = k === 5 && z === D - 1;
      for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + ww; x++) { const i = idx(x, y, z); if (open(i)) L.fluid[i] = ember ? 4 | EMB : dep; }
    }
  }
  initRuntime(s);
  return s;
}

/** The swim rule of 4.2, written here independently of pathing.js (no buildings on the stub map). */
function swimCode(s, i) {
  const t = s.L.terrain[i], v = s.L.fluid ? s.L.fluid[i] : 0;
  if ((v & EMB) && (v & FLD)) return 0;
  const wet = t === TER.DEEP || t === TER.SHALLOW || ((v & FLD) !== 0 && TER_WALK10[t] !== 0);
  return wet ? 10 : s.rt.walkCost[i];
}
const walkCode = (s, i) => s.rt.walkCost[i];

/** Brute-force 3D Dijkstra (bucketed, array scan for the minimum) under a cost code function. */
function dijkstraAll(s, from, code) {
  const ter = s.L.terrain, dist = new Float64Array(N).fill(Infinity), done = new Uint8Array(N);
  const buckets = new Map(), keys = [];
  const add = (i, dd) => { let b = buckets.get(dd); if (!b) { buckets.set(dd, (b = [])); keys.push(dd); } b.push(i); };
  dist[from] = 0; add(from, 0);
  while (keys.length) {
    let m = 0; for (let k = 1; k < keys.length; k++) if (keys[k] < keys[m]) m = k;
    const dd = keys[m]; keys.splice(m, 1);
    const b = buckets.get(dd); buckets.delete(dd);
    for (const cur of b) {
      if (done[cur] || dist[cur] !== dd) continue;
      done[cur] = 1;
      const z = Math.floor(cur / PLANE), base = z * PLANE, x = cur % W, y = Math.floor((cur - base) / W);
      const relax = (ni, step) => { const nd = dd + step; if (nd < dist[ni]) { dist[ni] = nd; add(ni, nd); } };
      for (let k = 0; k < 8; k++) {
        const nx = x + DX8[k], ny = y + DY8[k];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = base + ny * W + nx, c = stepCost(code(s, ni), 0);
        if (!c) continue;
        if (k >= 4 && (!passW(code(s, base + y * W + nx), 0) || !passW(code(s, base + ny * W + x), 0))) continue;
        relax(ni, c * (k < 4 ? 10 : 14));
      }
      if (z < D - 1 && TER_UP[ter[cur]] && TER_DOWN[ter[cur + PLANE]]) { const c = stepCost(code(s, cur + PLANE), 0); if (c) relax(cur + PLANE, (c * PATH.VERT) / 10); }
      if (z > 0 && TER_DOWN[ter[cur]] && TER_UP[ter[cur - PLANE]]) { const c = stepCost(code(s, cur - PLANE), 0); if (c) relax(cur - PLANE, (c * PATH.VERT) / 10); }
    }
  }
  return dist;
}
/** Every step is legal under `code` and the costs add up to r.cost. */
function checkPath(s, from, r, code) {
  let prev = from, cost = 0;
  for (const t of r.tiles) {
    const c = stepCost(code(s, t), 0), pz = Math.floor(prev / PLANE), tz = Math.floor(t / PLANE);
    assert.ok(c > 0, 'steps onto a passable voxel');
    if (pz !== tz) { assert.equal(t % PLANE, prev % PLANE); cost += (c * PATH.VERT) / 10; } else {
      const dx = Math.abs((t % W) - (prev % W)), dy = Math.abs(Math.floor((t % PLANE) / W) - Math.floor((prev % PLANE) / W));
      assert.ok(dx <= 1 && dy <= 1 && dx + dy > 0);
      cost += c * (dx + dy === 2 ? 14 : 10);
    }
    prev = t;
  }
  assert.equal(cost, r.cost, 'path cost adds up');
}
const fnv = (h, v) => { h ^= v; return Math.imul(h, 0x01000193) >>> 0; };

test('swim costs: plain A* equals a brute-force swim Dijkstra on 200 seeded pairs (incl. walker-unreachable ones)', () => {
  const s = waterWorld(11);
  const cand = [];
  for (let i = 0; i < N; i++) if (passW(swimCode(s, i), 0)) cand.push(i);
  const R = { rng: { main: 0x5717 } };
  let pairs = 0, reach = 0, fallback = 0, wet = 0;
  for (let a = 0; a < 20; a++) {
    const from = cand[rint(R, 'main', 0, cand.length - 1)];
    const dist = dijkstraAll(s, from, swimCode), wdist = dijkstraAll(s, from, walkCode);
    for (let b = 0; b < 10; b++) {
      const goal = cand[rint(R, 'main', 0, cand.length - 1)];
      const r = findPath(s, from, goal, GOAL.TILE, 0, N, { heur: 'plain', swim: true });
      pairs++;
      if (from === goal) { assert.equal(r.status, 'here'); continue; }
      if (dist[goal] === Infinity) { assert.ok(r.status === 'fail' || r.status === 'unreachable', `swim-unreachable: ${r.status}`); continue; }
      assert.equal(r.status, 'ok', `pair ${from} -> ${goal}`);
      assert.equal(r.cost, dist[goal], `pair ${from} -> ${goal}`);
      checkPath(s, from, r, swimCode);
      reach++;
      if (wdist[goal] === Infinity) fallback++;
      if (r.tiles.some((t) => swimCode(s, t) !== walkCode(s, t))) wet++;
      // the walker on the same pair: its own costs, unchanged
      const w = findPath(s, from, goal, GOAL.TILE, 0, N, { heur: 'plain' });
      if (wdist[goal] === Infinity) assert.equal(w.status, 'unreachable');
      else { assert.equal(w.status, 'ok'); assert.equal(w.cost, wdist[goal]); checkPath(s, from, w, walkCode); assert.ok(r.cost <= w.cost); }
    }
  }
  assert.equal(pairs, 200);
  assert.ok(reach >= 150, `most pairs reachable by swimming (${reach})`);
  assert.ok(fallback >= 20, `many pairs only a swimmer reaches (${fallback})`);
  assert.ok(wet >= 60, `many swim paths use water (${wet})`);
  console.log(`# swim: 200 pairs, ${reach} reachable (${fallback} walker-unreachable, ${wet} through water), all costs equal`);
});

test('walker paths are unchanged: { swim: false } and no opts give identical paths on 200 pairs (hash)', () => {
  const s = waterWorld(5);
  const cand = [];
  for (let i = 0; i < N; i++) if (passW(s.rt.walkCost[i], 0)) cand.push(i);
  const R = { rng: { main: 0x3a1c } };
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5;
  for (let k = 0; k < 200; k++) {
    const a = cand[rint(R, 'main', 0, cand.length - 1)], b = cand[rint(R, 'main', 0, cand.length - 1)];
    const r1 = findPath(s, a, b), r2 = findPath(s, a, b, GOAL.TILE, 0, undefined, { swim: false });
    for (const r of [[r1, 1], [r2, 2]]) {
      let h = r[1] === 1 ? h1 : h2;
      h = fnv(h, r[0].status.length); h = fnv(h, r[0].expanded); h = fnv(h, r[0].cost);
      if (r[0].tiles) for (const t of r[0].tiles) h = fnv(h, t);
      if (r[1] === 1) h1 = h; else h2 = h;
    }
  }
  assert.equal(h1, h2);
  console.log(`# walker hash ${h1.toString(16)}`);
});

/** A D = 1 strip: a deep river (x 10-12) splits the map; no ford. */
function riverStrip() {
  resetBus(); installContent(); installWorld(); installMovement();
  const s = createColony('SW-river', { w: 32 });
  buildStubMap(s, 'flat', 1);
  for (let y = 0; y < H; y++) for (let x = 10; x <= 12; x++) s.L.terrain[idx(x, y, 0)] = TER.DEEP;
  initRuntime(s);
  return s;
}
const at = (x, y, z = 0) => ({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2, z });

test('a Tarnfolk crosses deep water the walker graph calls unreachable; a Human is refused with no search', () => {
  const s = riverStrip();
  const tarn = newColonist(0, { anc: 'tarnfolk', ...at(4, 8) }), hum = newColonist(1, { anc: 'human', ...at(4, 9) });
  s.col.push(tarn, hum);
  assert.equal(canSwim(tarn), true); assert.equal(canSwim(hum), false);
  const goal = idx(20, 8, 0);
  assert.equal(pathMover.request(s, hum, goal, false), false, 'walker: the region graph rejects it');
  assert.equal(pathMover.request(s, tarn, goal, false), true, 'swimmer: queued for the water search');
  pathSystem(s);
  assert.equal(pathMover.status(s, tarn), 'moving');
  const tiles = Array.from(tarn.path.tiles);
  assert.ok(tiles.some((t) => s.L.terrain[t] === TER.DEEP), 'the path swims');
  assert.equal(tiles.length, 16, 'straight across: 16 steps');
  // swimming is 1x: the walk takes as long as 16 tiles of dry ground
  let ticks = 0;
  while (tarn.path && ticks < 1000) { movementSystem(s); ticks++; }
  assert.equal(Math.floor(tarn.x / TILE), 20); assert.equal(Math.floor(tarn.y / TILE), 8);
  const dry = newColonist(2, { anc: 'human', ...at(14, 2) });
  s.col.push(dry);
  assert.equal(pathMover.request(s, dry, idx(30, 2, 0), false), true);
  pathSystem(s);
  let dt = 0;
  while (dry.path && dt < 1000) { movementSystem(s); dt++; }
  assert.equal(ticks, dt, `16 tiles swum (${ticks} ticks) = 16 tiles walked (${dt})`);
  // a swim search into a sealed pocket fails (and is not a hang): the open set runs dry
  for (let y = 20; y <= 24; y++) for (let x = 20; x <= 24; x++) if (x === 20 || x === 24 || y === 20 || y === 24) s.L.terrain[idx(x, y, 0)] = TER.ROCK;
  initRuntime(s);
  const r = findPath(s, idx(4, 8, 0), idx(22, 22, 0), GOAL.TILE, 0, undefined, { swim: true });
  assert.ok(r.status === 'fail' || r.status === 'trunc', r.status);
  assert.ok(r.expanded > 0 && r.expanded <= searchCap(), 'bounded by the usual cap');
  const w = findPath(s, idx(4, 8, 0), idx(22, 22, 0));
  assert.equal(w.status, 'unreachable'); assert.equal(w.expanded, 0);
});

test('pathSystem: a swimmer request through the saved queue gets the water path; a walker stays rejected', () => {
  const s = riverStrip();
  s.col.push(newColonist(0, { anc: 'tarnfolk', ...at(2, 2) }), newColonist(1, { anc: 'deepforge', ...at(2, 3) }));
  requestPath(s, 'c', 0, idx(25, 2, 0)); requestPath(s, 'c', 1, idx(25, 3, 0));
  pathSystem(s);
  assert.ok(s.col[0].path && s.col[0].path.i === 0 && s.col[0].path.tiles.length > 0);
  assert.equal(s.col[1].path.i, -1, 'the walker gets the FAILED marker');
  assert.equal(s.rt.pathQ.length, 0);
});

test('drowning: a non-swimmer in deep water is hurt at 30 game seconds (600 ticks), every 60 ticks after; swimmers never', () => {
  const s = riverStrip();
  const hum = newColonist(0, { anc: 'human', ...at(11, 5) }), tarn = newColonist(1, { anc: 'tarnfolk', ...at(11, 6) });
  s.col.push(hum, tarn);
  const prev = globalThis.location;
  try {
    // gate closed (legacy hashes): nothing. Only while flags.js PEOPLES2 is off (it is on from the W4 gate)
    if (!PEOPLES2_ON) {
      globalThis.location = undefined;
      for (let t = 0; t < 700; t++) movementSystem(s);
      assert.equal(hum.hp.drown, undefined); assert.equal(hum.hp.wounds.length, 0);
    }
    globalThis.location = { search: '?peoples=1' };
    for (let t = 0; t < DROWN.grace - 1; t++) movementSystem(s);
    assert.equal(hum.hp.drown, DROWN.grace - 1); assert.equal(hum.hp.wounds.length, 0, 'no harm before 30 s');
    movementSystem(s);
    assert.equal(hum.hp.wounds.length, 1, 'hurt at 30 s');
    assert.equal(hum.hp.wounds[0].kind, 'drowning'); assert.equal(hum.hp.wounds[0].part, 1);
    for (let t = 0; t < DROWN.every; t++) movementSystem(s);
    assert.equal(hum.hp.wounds.length, 2, 'and again every 3 s');
    assert.equal(tarn.hp.wounds.length, 0); assert.equal(tarn.hp.drown, undefined);
    // out of the water the count clears
    Object.assign(hum, at(4, 5));
    movementSystem(s);
    assert.equal(hum.hp.drown, undefined);
    // fluid too deep to walk drowns too; wading depth does not
    const s2 = waterWorld(3);
    const i = s2.L.fluid.findIndex((v, k) => (v & FLD) >= 4 && !(v & EMB) && s2.L.terrain[k] !== TER.DEEP);
    const j = s2.L.fluid.findIndex((v) => (v & FLD) >= 1 && (v & FLD) <= 3);
    const pos = (k) => ({ x: (k % W) * TILE + 16, y: Math.floor((k % PLANE) / W) * TILE + 16, z: Math.floor(k / PLANE) });
    const a = newColonist(0, { anc: 'human', ...pos(i) }), b = newColonist(1, { anc: 'human', ...pos(j) });
    s2.col.push(a, b);
    for (let t = 0; t < DROWN.grace; t++) movementSystem(s2);
    assert.equal(a.hp.wounds.length, 1); assert.equal(b.hp.wounds.length, 0); assert.equal(b.hp.drown, undefined);
  } finally { globalThis.location = prev; }
});
