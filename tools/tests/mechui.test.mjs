// Gate test `mechui` (v0.10.1 MUI): links both ways, the wires overlay, a machine as one sentence, the ready-made setups
// (js/ui/linkui.js, js/ui/mechui.js, js/engine/render/wires.js). Pure: no page. A blank hold.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony } from '../../js/game/core/state.js';
import { structDef, all } from '../../js/game/core/content.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TILE, PLANE, W, TER, zS } from '../../js/game/core/grid.js';
import { grantTech } from '../../js/game/colony/research.js';
import { SENSOR, SENSOR_ACTS } from '../../js/data/structures/utility.js';
import { ensureWorld, putKey } from '../../js/game/world/worldrec.js';
import { initRuntime } from '../../js/game/core/state.js';
import * as LU from '../../js/ui/linkui.js';
import * as MU from '../../js/ui/mechui.js';
import { BUILD_TABS, tabDefs } from '../../js/ui/architect.js';
import { overlaysFor } from '../../js/ui/overlays.js';
import { layoutWires, drawWires, markAt } from '../../js/engine/render/wires.js';
import { missingKeys } from '../../js/ui/strings.js';

let s;
before(() => { installSim({ stage: '2' }); });
/** A blank hold whose ground is open floor round (20..80, 20..80) on the surface and one level down. */
function fresh() {
  s = createColony(7);
  for (const z of [zS, zS - 1]) for (let y = 20; y <= 80; y++) for (let x = 20; x <= 80; x++) { const i = z * PLANE + y * W + x; s.L.terrain[i] = z === zS ? TER.GRASS : TER.ROUGH; }
  s.colony.centre = { x: 50, y: 50, z: zS };
  initRuntime(s);
  for (const x of ['carpentry', 'simplemachines', 'smithing', 'mechanisms', 'masonry2', 'axles']) grantTech(s, x);
  return s;
}
const put = (id, x, y, z = zS, st = 'done') => { const b = { id: s.bld.length, def: id, x, y, z, rot: 0, st, link: null, bills: [], owner: null, need: {}, got: {}, hp: 100, mat: null, lvl: 0 }; s.bld.push(b); const [w, h] = structDef(id).size; for (let q = 0; q < h; q++) for (let p = 0; p < w; p++) s.rt.occ[z * PLANE + (y + q) * W + x + p] = b.id; return b; };
/** The shell's context, as far as a tool session needs it. */
function shell() {
  const log = [], c = { s, deep: true, ui: { tool: null, sel: null }, log, z: () => zS, setLevel: (z) => { log.push(['z', z]); }, toast: (x) => log.push(['toast', x]), refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, endTool() { c.ui.tool = null; }, select: (q) => { c.ui.sel = q; }, closeSheet() {},
    startTool: (spec) => { c.ui.tool = { ...spec }; return c.ui.tool; }, send: (cmd, ok, quiet, then) => { const r = applyCommand(s, cmd); log.push([cmd.t, r.ok, r.reason]); if (then) then(r); return r; } };
  return c;
}
const at = (b) => ({ x: b.x, y: b.y, z: b.z });
/** A canvas context that counts its calls. */
function fakeG() { const n = {}; return new Proxy({ n, measureText: () => ({ width: 20 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { n[k] = (n[k] || 0) + 1; void a; }), set: (o, k, v) => { o[k] = v; return true; } }); }

test('wires: lines on the level, one mark for each other level, a sign on what does nothing', () => {
  const P = { 1: { x: 10, y: 10, w: 1, h: 1, z: 5 }, 2: { x: 20, y: 10, w: 2, h: 1, z: 5 }, 3: { x: 10, y: 12, w: 1, h: 1, z: 4 }, 4: { x: 12, y: 12, w: 1, h: 1, z: 4 } };
  const g = { nodes: [{ id: 1, kind: 'lever', on: true }, { id: 2, kind: 'gate', on: true, why: 'x' }], wires: [{ from: 1, to: 2, on: true }, { from: 1, to: 3, on: false }, { from: 1, to: 4, on: true }] };
  const lay = layoutWires(g, (id) => P[id], 5);
  assert.equal(lay.lines.length, 1); assert.equal(lay.bad.length, 1);
  assert.ok(lay.lines[0].x0 > 11 * TILE - 2 && lay.lines[0].x1 < 20 * TILE + 2, 'trimmed to the edges');
  assert.deepEqual(lay.marks.map((m) => [m.id, m.z, m.dz, m.n, m.on]), [[1, 4, -1, 2, true]]);
  assert.equal(markAt(lay, lay.marks[0].x + 20, lay.marks[0].y, 1), lay.marks[0], 'a 44 pt target');
  assert.equal(markAt(lay, lay.marks[0].x + 60, lay.marks[0].y, 1), null);
  const below = layoutWires(g, (id) => P[id], 4);
  assert.deepEqual(below.marks.map((m) => [m.id, m.dz]), [[3, 1], [4, 1]]);
  assert.equal(layoutWires(g, () => null, 5).lines.length, 0, 'parts that are gone draw nothing');
});
test('wires: on and off differ by shape; motion only when it may move', () => {
  const lay = { lines: [{ from: 1, to: 2, on: true, x0: 0, y0: 0, x1: 200, y1: 0 }], marks: [], bad: [] }, off = { ...lay, lines: [{ ...lay.lines[0], on: false }] };
  const view = { x0: 0, y0: -50, x1: 300, y1: 50, z: 1 };
  const moving = fakeG(), still = fakeG(), rest = fakeG();
  drawWires(moving, lay, view, { time: 1 }); drawWires(still, lay, view, { time: 1, reduce: true }); drawWires(rest, off, view, { time: 1 });
  assert.ok(moving.n.arc >= 7, 'beads'); assert.equal(still.n.arc, 1, 'reduced motion: no beads'); assert.ok(still.n.closePath >= 3, 'arrow heads'); assert.equal(rest.n.arc, 1);
  assert.ok(!rest.n.closePath);
});

test('link from the lever, control from the gate, undo both', () => {
  fresh();
  const lv = put('lever', 40, 40), gt = put('gate', 44, 40), c = shell();
  let t = LU.startLinking(c, lv.id);
  t.tap(at(gt)); assert.equal(gt.link, lv.id); t.doUndo(); assert.equal(gt.link, null);
  const lv2 = put('lever', 60, 40);
  t = LU.startControl(c, gt.id);
  assert.deepEqual(t.row().map((r) => r.id), [`src-${lv.id}`, `src-${lv2.id}`, 'newlever'], 'nearest first, then build one');
  t.row()[0].act(); assert.equal(gt.link, lv.id, 'two taps: Control, then the nearest');
  t.tap(at(lv2)); assert.equal(gt.link, lv2.id, 'or a tap on the map'); t.doUndo(); assert.equal(gt.link, lv.id);
});
test('Build a lever here: near the gate, off its doorway, linked, undone', () => {
  fresh();
  const gt = put('gate', 44, 40), c = shell(), t = LU.startControl(c, gt.id);
  t.row().find((r) => r.id === 'newlever').act();
  const lv = s.bld.find((b) => b && b.def === 'lever');
  assert.ok(lv, JSON.stringify(c.log)); assert.equal(gt.link, lv.id); assert.equal(lv.z, zS);
  assert.ok(Math.max(Math.abs(lv.x - 44), Math.abs(lv.y - 40)) <= 4); assert.ok(!(lv.x >= 44 && lv.x <= 45 && Math.abs(lv.y - 40) <= 1), 'not in the doorway');
  t.doUndo(); assert.equal(gt.link, null); assert.ok(!s.bld[lv.id]);
});
test('nearSpot never cuts a passage', () => {
  fresh();
  for (let y = 25; y <= 60; y++) for (let x = 25; x <= 60; x++) if (x !== 40) s.L.terrain[zS * PLANE + y * W + x] = TER.ROCK;
  assert.equal(LU.nearSpot(s, put('door', 40, 40), 'lever'), null, 'a corridor one tile wide has no room');
});

test('a sensor reads as one sentence and each piece is what the hold has', () => {
  fresh();
  const id = MU.sensorFor('water'); assert.ok(id);
  const sn = put(id, 30, 50), a = put('gate', 25, 50), b = put('gate', 70, 50), c = shell();
  for (const g of [a, b]) assert.ok(c.send({ t: 'link', bId: g.id, to: sn.id }).ok, JSON.stringify(c.log));
  assert.ok(c.send({ t: 'setSensor', bId: sn.id, at: 3, dir: 'above', act: 'close' }).ok, JSON.stringify(c.log));
  const q = MU.sentence(s, sn);
  assert.equal(q.text, 'When water is deeper than 3, close: West iron-bound gate and East iron-bound gate. Now: off (depth 0).');
  assert.deepEqual(MU.actsFor(s, sn).filter((x) => x === 'run'), [], 'gates are not run');
  c.send({ t: 'setSensor', bId: sn.id, at: 5, dir: 'below', act: 'open' });
  const r = MU.sentence(s, sn); assert.equal(r.at, 5); assert.equal(r.dirId, 'below'); assert.equal(r.actId, 'open'); assert.match(r.text, /shallower than 5, open/);
  for (const k of Object.keys(SENSOR)) { const x = put(k, 30, 60); assert.ok(!/mech2\./.test(MU.sentence(s, x).text), MU.sentence(s, x).text); s.bld[x.id] = null; }
});
test('why it does nothing: a line of words for every reason, with a fix that runs', () => {
  fresh();
  const gt = put('gate', 44, 40), lv = put('lever', 30, 30), c = shell();
  for (const b of [gt, lv]) { const w = MU.whyOf(c, b); if (w) { assert.ok(!/mech2\.|\{/.test(w.text), w.text); if (w.fix) assert.equal(typeof w.fix.run, 'function'); } }
  assert.ok(MU.whyOf(c, lv), 'a lever that works nothing says so');
});
test('power: made, used and what is slowed', () => {
  fresh();
  assert.equal(MU.powerView(s, put('gearbox', 40, 40)).joined, false);
  assert.equal(MU.powerView(s, put('door', 60, 40)), null);
  // two water wheels' worth is not needed: one treadwheel (walked) against two trip hammers
  fresh();
  const tw = put('treadwheel', 30, 30), ax = put('axle', 32, 30), g = put('gearbox', 33, 30), a = put('triphammer', 34, 30), b = put('triphammer', 33, 31); ax.rot = 1;
  putKey(ensureWorld(s).mech, [tw.id, 1]);
  const v = MU.powerView(s, ax);
  assert.equal(v.joined, true); assert.ok(v.make > 0 && v.use > v.make, JSON.stringify([v.make, v.use])); assert.ok(v.pct < 100);
  assert.deepEqual(v.slowed.map((x) => x.id), [a.id, b.id]); void g;
});
test('the three setups: two placements each, linked at the end, a standing part is used', () => {
  for (const su of MU.SETUPS) {
    fresh(); grantTech(s, 'smelting'); grantTech(s, 'watchtowers');
    const c = shell(), why = MU.setupLocked(s, su); assert.equal(why, null, su.id + ' ' + why);
    const t = MU.startSetup(c, su.id); assert.ok(t);
    t.tap({ x: 40, y: 40, z: zS }); t.tap({ x: 46, y: 44, z: zS });
    const done = s.bld.filter(Boolean); assert.equal(done.length, 2, su.id + JSON.stringify(c.log));
    assert.equal(done[1 - su.src].link, done[su.src].id, su.id); assert.equal(t.canUndo(), true);
    if (SENSOR[done[su.src].def]) { const e = s.colony.world.mech.find((x) => x[0] === done[su.src].id); assert.equal(SENSOR_ACTS[e[4]], su.set.act, su.id + ' is set before it is built'); }
    t.doUndo(); t.doUndo(); assert.equal(s.bld.filter(Boolean).length, 0);
  }
  fresh();
  const gt = put('gate', 40, 40), c = shell(), t = MU.startSetup(c, 'gate');
  t.tap(at(gt)); t.chips().find((x) => x.id === 'auto').act();
  assert.equal(s.bld.filter(Boolean).length, 2); assert.ok(gt.link !== null, 'the lever put by itself');
});
test('the overlay and the Machines group', () => {
  fresh(); put('lever', 40, 40);
  assert.ok(overlaysFor(s).includes('wires')); assert.match(MU.wiresSummary(s, zS), /link/);
  const c = shell(); assert.equal(MU.wiresWanted(c).on, false);
  c.ui.sel = { kind: 'building', id: s.bld.length - 1 }; assert.equal(MU.wiresWanted(c).on, true, 'on while a machine is selected');
  c.ui.sel = null; c.ui.tool = { kind: 'place', def: 'lever' }; assert.equal(MU.wiresWanted(c).on, true, 'and while one is placed');
  const seen = new Map(); for (const x of BUILD_TABS) for (const d of tabDefs(x.id)) seen.set(d.id, (seen.get(d.id) || 0) + 1);
  assert.deepEqual([...seen].filter(([, n]) => n > 1), [], 'each def on one tab');
  assert.ok(tabDefs('machines').some((d) => d.id === 'lever'));
  assert.ok(tabDefs('machines').some((d) => d.id === 'woodgate'), 'the timber gate stands with its lever'); assert.ok(!tabDefs('utility').some((d) => d.id === 'lever'));
  void all;
});
test('every word has a row', () => { assert.deepEqual(missingKeys().filter((k) => /^mech2|linkui/.test(k)), []); });
test('v0.12.0: the wheel offered beside a machine is one that can stand near it: a water wheel only by water', () => {
  fresh(); for (const x of ['waterworks', 'windmills']) if (all('tech').some((t) => t.id === x)) grantTech(s, x);
  const ids = MU.wheelDefs(s); assert.equal(ids[0], 'waterwheel'); assert.ok(ids.length > 1, ids.join(' '));
  const g = put('gearbox', 50, 50); assert.equal(MU.wheelFor(s, g), ids[1], 'no water anywhere near');
  s.L.terrain[zS * PLANE + 52 * W + 58] = TER.SHALLOW; assert.equal(MU.wheelFor(s, g), 'waterwheel', 'a pond eight tiles off');
});
