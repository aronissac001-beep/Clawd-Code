// v0.8 WRK (docs/FEATURES-v08.md F10): the worker mirror's diff path in Node, without a real Worker.
// - chunk diff and apply round trip on typed layers (plane-shaped u8 / u16 / u32 and a flat bitset)
// - nested diff apply: entity patches (fields, sub-fields, deleted keys, id order), sub-records with their key order
// - a mirror fed only patches equals the source (stateHash) after 2,000 ticks of a bot scene (a fortress, bot v3),
//   every patch structured-cloned as postMessage would, and stays equal to a hold rebuilt from a save blob
// - an order given while the game is paused shows on the mirror at once (v0.10.3)
// - MainHost is today's path: send is applyCommand with the log, step ticks
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MirrorSource, applyPatch, applyDiff, layerGeom, diffChunks, packChunks, unpackChunks, fingerprint, patchBytes } from '../../js/game/core/mirror.js';
import { MainHost } from '../../js/game/core/simhost.js';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { tick } from '../../js/game/core/sim.js';
import { grantTech } from '../../js/game/colony/research.js';
import { mixBill } from '../../js/game/colony/alchemy.js';
import { kitMix } from '../../js/game/threat/alchfight.js';
import { stateHash } from '../../js/game/core/state.js';
import { BUS } from '../../js/game/core/bus.js';
import { drain } from '../../js/game/core/events.js';
import { onRenderDirty } from '../../js/game/world/terrain.js';
import { saveBlob, loadBlob } from '../../js/game/save/colonysave.js';
import { pristineOf } from '../../js/game/save/pristine.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { idx } from '../../js/game/core/grid.js';
import { compOf } from '../../js/game/world/terrain.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { foodCutOff } from '../../js/ui/why.js';

test('chunk diff and apply: plane layers and a flat bitset round trip', () => {
  const w = 40, h = 24, d = 3;   // 40 is not a multiple of 16: edge chunks are narrower
  for (const T of [Uint8Array, Uint16Array, Uint32Array, Int32Array]) {
    const len = w * h * d, g = layerGeom(len, w, h);
    assert.equal(g.flat, false); assert.equal(g.n, 3 * 2 * 3);
    const a = new T(len), shadow = new T(len), mirror = new T(len);
    for (let i = 0; i < len; i++) a[i] = (i * 7) % 200;
    const all = Array.from({ length: g.n }, (_, k) => k);
    unpackChunks(g, mirror, all, packChunks(g, a, all, shadow));
    assert.deepEqual(Array.from(mirror), Array.from(a));
    assert.deepEqual(diffChunks(g, a, shadow), []);
    // two writes: one in the last (narrow) chunk of level 2, one at the first voxel
    a[2 * w * h + 23 * w + 39] = 99; a[0] = 1;
    const keys = diffChunks(g, a, shadow);
    assert.deepEqual(keys, [0, 2 * 6 + 5]);
    unpackChunks(g, mirror, keys, packChunks(g, a, keys, shadow));
    assert.deepEqual(Array.from(mirror), Array.from(a));
    assert.deepEqual(diffChunks(g, a, shadow), []);
  }
  const bits = new Uint8Array(10001), sh = new Uint8Array(10001), m = new Uint8Array(10001), g = layerGeom(bits.length, 40, 24);
  assert.equal(g.flat, true);
  bits[5000] = 3; bits[10000] = 8;
  const keys = diffChunks(g, bits, sh);
  assert.deepEqual(keys, [1, 2]);
  unpackChunks(g, m, keys, packChunks(g, bits, keys, sh));
  assert.deepEqual(Array.from(m), Array.from(bits));
});

test('entity and sub-record patches apply in place, with deletions and key order', () => {
  const s = { tick: 5, w: 16, h: 16, L: {}, rt: { events: [] }, colony: { a: 1, b: { x: [1, 2], y: 'q' } }, st: { v: 1 }, col: [{ id: 3, x: 1, job: { k: 'dig', n: 9 }, extra: 1 }, { id: 7, x: 4, job: null }], anim: [], foes: [], raids: [], zones: [], items: [null, { id: 1, k: 'stone' }], bld: [] };
  const m = structuredClone(s);
  const keep = m.col[0];
  const src = new MirrorSource(s);
  applyPatch(m, structuredClone(src.collect({ full: true }).patch));
  s.tick = 6; s.col[0].job.n = 8; delete s.col[0].extra; s.col[0].job.t = 2;
  s.col.reverse(); s.col.push({ id: 9, x: 0 });
  s.colony.c = 3; delete s.colony.a; s.colony.b.x.push(3);
  s.items[1] = null; s.items.push({ id: 2, k: 'log' });
  s.tick = 20;   // every record is due again
  const { patch } = src.collect();
  assert.ok(patchBytes(patch) > 0);
  applyPatch(m, structuredClone(patch));
  assert.equal(m.col.find((c) => c.id === 3), keep, 'the colonist keeps its object');
  assert.deepEqual(m.col.map((c) => c.id), [7, 3, 9]);
  assert.deepEqual(keep, { id: 3, x: 1, job: { k: 'dig', n: 8, t: 2 } });
  assert.deepEqual(Object.keys(m.colony), ['b', 'c']);
  assert.deepEqual(m.colony.b.x, [1, 2, 3]);
  assert.deepEqual(m.items, [null, null, { id: 2, k: 'log' }]);
  assert.equal(m.tick, 20);
  // nothing changed: nothing is posted but the tick
  s.tick = 30;
  const p2 = src.collect().patch;
  assert.equal(p2.ent, undefined); assert.equal(p2.colony, undefined); assert.equal(p2.slots, undefined);
  // a nested diff alone
  const o = { a: { b: 1, c: [1, 2] }, d: 2 };
  applyDiff(o, { o: ['d', 'a'], s: { a: { v: { b: 5 }, s: { c: { n: 1 } } } } });
  assert.deepEqual(o, { d: 2, a: { b: 5, c: [1] } });
  assert.deepEqual(Object.keys(o), ['d', 'a']);
  assert.notEqual(fingerprint({ a: 1, b: 2 }), fingerprint({ b: 2, a: 1 }), 'key order counts');
  assert.equal(fingerprint(new Uint8Array([1, 2, 3])), fingerprint(new Uint8Array([1, 2, 3])));
});

test('an order given while the game is paused shows on the mirror at once: a hold record, a squad\'s kit, a bench\'s bill', async () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'PAUSED', name: 'Paused Hold' });
  for (const id of ['herbalism', 'mixtures']) grantTech(s, id);
  for (let k = 0; k < 700; k++) tick(s);
  const c = s.col[0], at = findSite(s, c.x >> 5, c.y >> 5, 2, 1, 1), b = addBuilding(s, 'alchemist', at[0], at[1], 0, null, { st: 'done' });
  assert.ok(applyCommand(s, { t: 'squad', id: 1, add: [c.id] }).ok); assert.ok(applyCommand(s, { t: 'squad', id: 1, uniform: { flask: 'water+herbs' } }).ok);
  const m = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) }), src = new MirrorSource(s, { bus: BUS, onRender: onRenderDirty });
  const post = (full) => applyPatch(m, structuredClone(src.collect({ full }).patch), { mark: () => {} });
  post(true); post(false); assert.equal(stateHash(m), stateHash(s));
  const order = (id, cmd) => { const r = applyCommand(s, cmd); assert.ok(r.ok, r.reason); src.ack(id, r); post(false); assert.equal(stateHash(m), stateHash(s), `${cmd.t}: the mirror follows with no tick`); };
  order(1, { t: 'squad', id: 1, uniform: { flask: null } });
  assert.equal(kitMix(m, 1).flask, null);
  order(2, { t: 'bill', op: 'add', bId: b.id, bill: mixBill('flask', 'water+herbs', 2) });
  assert.equal(m.bld[b.id].bills.length, 1);
  order(3, { t: 'squad', id: 1, uniform: { flask: 'oil+ash' } });
  order(4, { t: 'mixRule', on: false });
  src.dispose();
});

test('a mirror fed only patches equals its source after 2,000 ticks of a bot fortress', async () => {
  const { runBot2 } = await import('../lib/bot2.mjs');
  const { foundFortress, makeDeep } = await import('../lib/bot3.mjs');
  const { runLog } = await import('./slice-scene.mjs');
  const TICKS = 2000;
  installSim({ stage: '2', reset: true });
  const bot = await runBot2({ seed: 1, ticks: TICKS, found: foundFortress, wrap: makeDeep });
  installSim({ stage: '2', reset: true });
  const s = foundFortress(1);
  const m = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) });   // the main thread's copy (as enter() has it)
  const src = new MirrorSource(s, { bus: BUS, onRender: onRenderDirty });
  let marks = 0, posts = 0, events = 0, first = true;
  const post = (full) => { const { patch } = src.collect({ full }); posts++; marks += applyPatch(m, structuredClone(patch), { mark: () => {} }).marks; };
  const checks = [];
  await runLog(s, bot.log, s.tick + TICKS, {
    onTickEnd: (st) => {
      const ev = drain(st); events += ev.length; src.addEvents(ev);
      if (first || st.tick % 2 === 0) { post(first); first = false; }
      if (st.tick % 1000 === 0) { post(true); checks.push([st.tick, stateHash(st), stateHash(m)]); }
    },
  });
  post(true);
  assert.ok(posts > 900 && marks > 0, `posts ${posts}, marks ${marks}`);
  assert.ok(m.rt.events.length === events, 'every bus event reached the mirror once');
  for (const [t, a, b] of checks) assert.equal(b, a, `mirror hash at tick ${t}`);
  assert.equal(stateHash(m), stateHash(s));
  // the hold rebuilt from the worker's save blob equals the live mirror (the debug check of F10)
  const t = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) });
  assert.equal(stateHash(t), stateHash(m));
});

test('v0.11.1: the screen\'s copy knows who can reach what after walls and doors went up', async () => {
  installSim({ stage: '2' });
  const s = foundColony({ seed: 'REACH', name: 'Reach', d: 20 }); for (let k = 0; k < 20; k++) tick(s);
  const [hx, hy, z] = holdCentre(s), m = await loadBlob(await saveBlob(s), { pristine: pristineOf(s) }), src = new MirrorSource(s, { bus: BUS, onRender: onRenderDirty });
  const post = (full = false) => applyPatch(m, structuredClone(src.collect({ full }).patch), { mark: () => {} }), play = () => { for (let k = 0; k < 20; k++) { tick(s); post(); } };
  const alike = (why) => { compOf(m, 0, 0); assert.ok(!m.rt.regionGraph.stale, why); assert.deepEqual(m.rt.regionGraph, s.rt.regionGraph, why); };
  const free = (x, y) => s.rt.occ[idx(x, y, z)] < 0 && s.rt.walkCost[idx(x, y, z)] > 0 && compOf(s, idx(x, y, z), 0) === compOf(s, idx(hx, hy, z), 0);
  /** The nearest open ground of 7 x 7, not there where the last one was. */
  const spot = (not) => { for (let r = 4; r < 40; r++) for (let y = hy - r; y <= hy + r; y++) for (let x = hx - r; x <= hx + r; x++) { if (Math.max(Math.abs(x - hx), Math.abs(y - hy)) !== r || (not && Math.max(Math.abs(x - not[0]), Math.abs(y - not[1])) < 8)) continue; let ok = true; for (let q = 0; q < 49 && ok; q++) ok = free(x - 3 + (q % 7), y - 3 + ((q / 7) | 0)); if (ok) return [x, y]; } return null; };
  const wall = (id, x, y) => completeBuilding(s, addBuilding(s, id, x, y, 0, null, { z }));
  const box = ([cx, cy]) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) wall(dx === -2 && dy === 0 ? 'door' : 'wall', cx + dx, cy + dy); };
  const hungry = (x) => { const o = x.col.map((c) => [c, Array.from(c.need)]); for (const [c] of o) c.need.fill(2000); const r = foodCutOff(x); for (const [c, n] of o) n.forEach((v, k) => { c.need[k] = v; }); return r ? r.text : null; };
  const c = s.col[0], a = spot(null), b = spot(a), stay = () => { c.x = b[0] * 32 + 16; c.y = b[1] * 32 + 16; c.z = z; c.job = null; c.path = null; post(true); };
  post(true); assert.equal(hungry(m), null); alike('at first');
  box(a); play(); assert.equal(hungry(m), hungry(s)); alike('a room');
  stay(); box(b); play(); stay(); assert.equal(hungry(s), null, 'its room has a door'); assert.equal(hungry(m), null, 'no false alarm for whoever is in a new room'); alike('a room round someone');
  removeBuilding(s, s.bld[s.rt.occ[idx(b[0] - 2, b[1], z)]], false); wall('wall', b[0] - 2, b[1]); play(); stay();
  assert.match(hungry(s) || '', /cannot reach any food/); assert.equal(hungry(m), hungry(s)); alike('walled in'); assert.equal(stateHash(m), stateHash(s)); src.dispose();
});

test('MainHost is the main thread path: applyCommand with the log, step and dispatch', () => {
  installSim({ stage: '2', reset: true });
  const s = { tick: 0 };
  const log = [];
  const h = new MainHost(s, { log });
  assert.equal(h.mode, 'main');
  assert.equal(h.state, s);
  const r = h.send({ t: 'nonsense' });
  assert.equal(r.ok, false);
  assert.equal(log.length, 0);
  assert.equal(h.alpha(), null);
});
