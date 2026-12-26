// v0.10.1 MEC (docs/SYSTEMS-V10.md stage 2): early machines, sensors, and a graph the player can read. MECH2 is switched on
// here with setMech2; the first test holds the data to its old self while it is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState, subMigrations } from '../../js/game/core/state.js';
import { step, tick } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, W } from '../../js/game/core/grid.js';
import { newBuilding, newColonist, newFoe } from '../../js/game/core/schema.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { all, def, registry } from '../../js/game/core/content.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { passable, mineTile } from '../../js/game/world/terrain.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { grantTech, hasTech, techIndex } from '../../js/game/colony/research.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { SENSOR, POWER, MECH2_BAL } from '../../js/data/structures/utility.js';
import * as P from '../../js/game/world/power.js';
import * as M from '../../js/game/world/mechanisms.js';
import { pumpState, pumpPeriod, pumpSystem } from '../../js/game/world/pumps.js';
import { lightOf } from '../../js/game/world/light.js';
import { survey, roomTerms } from '../../js/game/world/atmos2.js';
import { alertLevel } from '../../js/game/people/draft.js';
import { validate } from '../../js/data/schema.js';
import { ENTRIES, CONTENT } from '../../js/data/index.js';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const Z = 3, NAT = 2;
const OLD = (id) => { const d = def('structure', id); return JSON.stringify([d.cost, d.tech, d.band, d.text]); };
const before = Object.fromEntries(['lever', 'axle', 'gearbox', 'treadwheel', 'millstonedrive', 'plate', 'pump'].map((id) => [id, OLD(id)]));
const preOff = def('tech', 'mechanisms').pre.slice(), techsOff = all('tech').map((t) => t.id), started = M.mech2On();
installSim({ stage: '2' });

/** 48 x 48 x 5, grass on level Z, all open; techs known. */
function scene(techs = ['carpentry', 'simplemachines', 'mechanisms', 'waterworks'], seed = 'MEC') {
  M.setMech2(true);
  const s = createColony(seed, { w: 48, d: 5, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.colony.centre = { x: 24, y: 24, z: Z };
  for (const t of techs) grantTech(s, t);
  initRuntime(s);
  s.tick = 1;
  return s;
}
/** Build def through the game's own finish, so BUS.built (automatic links) runs. */
function put(s, id, x, y, rot = 0, z = Z) { const b = addBuilding(s, id, x, y, rot, null, { z }); completeBuilding(s, b); return b; }
const wallRow = (s, x0, x1, y) => { for (let x = x0; x <= x1; x++) put(s, 'wall', x, y); };
const foe = (s, x, y, z = Z) => { const f = newFoe(s.next.foe++, 'raider', { x: x * 32 + 16, y: y * 32 + 16, z, hp: { hp: 100, max: 100 } }); s.foes.push(f); return f; };
const man = (s, x, y, z = Z) => { const c = newColonist(s.next.col++, { name: 'Ada', x: x * 32 + 16, y: y * 32 + 16, z }); s.col.push(c); return c; };
/** The machine systems alone, n ticks (people and foes stand still). */
const run = (s, n = MECH2_BAL.every) => { for (let k = 0; k < n; k++) { s.tick++; M.mechanismSystem(s); M.sensorSystem(s); } };
const letters = (s, inc) => (s.rt.events || []).filter((e) => e.name === 'letter' && e.data.inc === inc);

test('data: off, every older row and the technology list are as they were; on, simple machines cost no iron', () => {
  M.setMech2(false);
  if (!started) {
    for (const id of Object.keys(before)) assert.equal(OLD(id), before[id], id);
    assert.deepEqual(all('tech').map((t) => t.id), techsOff);
    assert.ok(!techsOff.includes('simplemachines'));
    assert.ok(!all('structure').some((d) => d.gate === 'MECH2'));
  }
  M.setMech2(true);
  const T = all('tech');
  assert.equal(T[T.length - 1].id, 'simplemachines', 'the last row');
  if (!started) assert.deepEqual(T.slice(0, -1).map((t) => t.id), techsOff, 'no saved bit moved');
  const t = def('tech', 'simplemachines');
  assert.equal(t.branch, 'craft'); assert.deepEqual(t.pre, ['carpentry']);
  for (const id of ['lever', 'woodgate', 'treadwheel', 'axle', 'gearbox']) {
    const d = def('structure', id);
    assert.equal(d.tech, 'simplemachines', id);
    assert.ok(Object.keys(d.cost).every((k) => k === 'wood' || k === 'block'), `${id}: ${JSON.stringify(d.cost)}`);
  }
  assert.deepEqual(validate(CONTENT, ENTRIES).errors, []);
  // the whole check, the technology tree walked by doing alone included, as a page opened with ?mech2=1 sees the data
  const v = spawnSync(process.execPath, ['--import', "data:text/javascript,globalThis.location={search:'?mech2=1'}", fileURLToPath(new URL('../validate-data.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(v.status, 0, v.stdout.slice(-800)); assert.match(v.stdout, new RegExp(`technology tree: ${T.length} technologies, every one learned by doing alone`));
  for (const r of Object.values(SENSOR)) { assert.ok(all('structure').some((d) => d.id === r.id)); assert.ok(r.def >= r.min && r.def <= r.max && (r.def - r.min) % r.step === 0, r.id); }
  assert.deepEqual(Object.values(SENSOR).map((r) => r.senses).sort(), ['air', 'foe', 'heat', 'water']);
  M.setMech2(false);
  if (!started) { assert.deepEqual(def('tech', 'mechanisms').pre, preOff); for (const id of Object.keys(before)) assert.equal(OLD(id), before[id], id); }
  M.setMech2(true);
});

test('a lever works a timber gate; two links, then four, then eight', () => {
  const s = scene(['carpentry', 'simplemachines']);
  const g = put(s, 'woodgate', 20, 20), lv = put(s, 'lever', 22, 22);
  assert.equal(g.link, lv.id, 'linked by itself');
  assert.equal(M.linkInfo(s, g).auto, true);
  assert.equal(letters(s, 'mechlink').length, 1, 'a letter says what linked to what');
  assert.match(letters(s, 'mechlink')[0].data.text, /lever now works the timber gate/);
  for (const m of [1, 2, 0]) { applyCommand(s, { t: 'lever', bId: lv.id, mode: m }); assert.equal(M.gateMode(s, g), m); }
  assert.equal(M.maxLinks(s, lv), 2);
  grantTech(s, 'mechanisms'); assert.equal(M.maxLinks(s, lv), 4);
  grantTech(s, 'linkage'); assert.equal(M.maxLinks(s, lv), 8);
});

test('automatic links stay in one space and on one level, and never replace the player\'s', () => {
  const s = scene();
  // a walled room x 10-16, y 10-16 with a lever in it; a gate outside, two tiles from the lever
  for (let k = 10; k <= 16; k++) { put(s, 'wall', k, 10); put(s, 'wall', k, 16); if (k > 10 && k < 16) { put(s, 'wall', 10, k); put(s, 'wall', 16, k); } }
  const inside = put(s, 'lever', 15, 13);
  const out = put(s, 'woodgate', 18, 13);
  assert.equal(out.link, null, 'the lever is in another walled room');
  const far = put(s, 'lever', 26, 13);
  assert.equal(out.link, far.id, 'the farther one outside takes it');
  const below = put(s, 'lever', 30, 30, 0, Z + 1), up = put(s, 'woodgate', 30, 31);
  assert.equal(up.link, null, 'another level');
  void below;
  // by hand: across the wall is fine, and nothing takes it back
  assert.ok(applyCommand(s, { t: 'link', bId: out.id, to: inside.id }).ok);
  assert.equal(M.linkInfo(s, out).auto, false);
  put(s, 'lever', 18, 15);
  assert.equal(out.link, inside.id);
  assert.ok(applyCommand(s, { t: 'link', bId: out.id, to: null }).ok);
  put(s, 'lever', 19, 15);
  assert.equal(out.link, null, 'unlinked by hand: left alone');
});

test('water gauge: runs a pump above its line, with a dead band, and the setting is one command', () => {
  const s = scene();
  const g = put(s, 'watergauge', 20, 20), p = put(s, 'pump', 23, 20);
  assert.equal(p.link, g.id, 'its natural partner');
  let st = M.sensorState(s, g);
  assert.deepEqual([st.on, st.value, st.at, st.dir, st.act, st.unit], [false, 0, 3, 'above', 'run', 'depth']);
  assert.equal(pumpState(s, p), 'stopped', 'dry: the pump rests');
  const wet = (d) => { s.L.fluid[idx(21, 20, Z)] = d; run(s); return M.sensorState(s, g).on; };
  assert.equal(wet(3), false); assert.equal(wet(4), true); assert.equal(M.mechState(s, p.id), 0, 'free to run');
  assert.equal(wet(3), true, 'the dead band holds'); assert.equal(wet(2), false); assert.equal(M.mechState(s, p.id), 2);
  assert.equal(wet(3), false);
  assert.ok(applyCommand(s, { t: 'setSensor', bId: g.id, at: 1, act: 'stop' }).ok);
  st = M.sensorState(s, g); assert.equal(st.on, true); assert.equal(M.mechState(s, p.id), 2, 'stop: held while wet');
  assert.ok(applyCommand(s, { t: 'setSensor', bId: g.id, dir: 'below' }).ok);
  assert.equal(M.sensorState(s, g).on, false); assert.equal(M.mechState(s, p.id), 0);
  assert.equal(applyCommand(s, { t: 'setSensor', bId: g.id, at: 9 }).ok, false);
  assert.equal(applyCommand(s, { t: 'setSensor', bId: p.id, at: 3 }).ok, false);
  assert.deepEqual(M.sensorActs(s, g), ['run', 'stop']);
  s.L.fluid[idx(21, 20, Z)] = 7 | 8; run(s);
  assert.equal(M.sensorState(s, g).value, 0, 'magma is not water');
});

test('listening horn: bars a gate and rings the bell while a foe is near, and stands the hold down after', () => {
  const s = scene();
  const g = put(s, 'woodgate', 20, 20), h = put(s, 'foehorn', 24, 20), bell = put(s, 'alarmbell', 26, 22);
  assert.equal(g.link, null, 'a horn never takes a gate by itself'); assert.equal(bell.link, h.id);
  assert.equal(M.sensorState(s, h).act, 'ring', 'its first partner sets what it does');
  assert.ok(applyCommand(s, { t: 'link', bId: g.id, to: h.id }).ok);
  assert.equal(M.sensorState(s, h).act, 'lock', 'a gate joining a horn that only rings gives it something to do; the bell still rings');
  run(s); assert.equal(M.gateMode(s, g), 0);
  const f = foe(s, 40, 20); run(s);
  assert.equal(M.sensorState(s, h).on, false);
  f.x = 32 * 32; run(s);
  assert.equal(M.sensorState(s, h).on, true); assert.equal(M.gateMode(s, g), 2); assert.equal(M.bellRinging(s, bell), true);
  assert.equal(alertLevel(s), 'shelter');
  f.x = 34 * 32; run(s); assert.equal(M.sensorState(s, h).on, true, 'dead band');
  f.x = 38 * 32; run(s);
  assert.equal(M.sensorState(s, h).on, false); assert.equal(M.gateMode(s, g), 0); assert.equal(alertLevel(s), 'peace');
  foe(s, 24, 21, Z + 1); run(s); assert.equal(M.sensorState(s, h).on, false, 'another level');
});

test('every act on every kind of part', () => {
  const s = scene();
  const at = { gate: put(s, 'woodgate', 4, 4), flood: put(s, 'floodgate', 8, 4), bridge: put(s, 'liftbridge', 12, 4), pump: put(s, 'pump', 16, 4), fan: put(s, 'bellowsfan', 20, 4) };
  const want = { open: [[1, 0], [1, 0], [0, 2], [0, 2], [0, 2]], close: [[0, 1], [0, 1], [2, 0], [2, 0], [2, 0]], lock: [[2, 0], [0, 1], [2, 0], [2, 0], [2, 0]], run: [[1, 0], [1, 0], [0, 2], [0, 2], [0, 2]], stop: [[0, 1], [0, 1], [2, 0], [2, 0], [2, 0]] };
  Object.values(at).forEach((b, k) => { for (const a of Object.keys(want)) assert.deepEqual([M.modeFor(b, a, true), M.modeFor(b, a, false)], want[a][k], `${a} ${b.def}`); assert.equal(M.modeFor(b, 'ring', true), null); });
});

test('a lamp and a fan: a lever puts them out and still, and unlinking lets them go', () => {
  const s = scene();
  const lampId = all('structure').find((d) => d.light && !d.heat && !(d.flags || []).includes('trap') && !d.mount && d.size[0] === 1).id;
  const lv = put(s, 'lever', 20, 20), lamp = put(s, lampId, 22, 20), fan = put(s, 'bellowsfan', 23, 22);
  assert.equal(lamp.link, null); assert.equal(fan.link, null);
  for (const b of [lamp, fan]) assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: lv.id }).ok, b.def);
  assert.ok(lightOf(s, lamp));
  M.setLever(s, lv.id, 2); assert.equal(lightOf(s, lamp), null); assert.equal(P.fanPct(s, fan), 0);
  M.setLever(s, lv.id, 1); assert.ok(lightOf(s, lamp)); assert.equal(P.fanPct(s, fan), 100);
  M.setLever(s, lv.id, 2);
  removeBuilding(s, lv);
  assert.ok(lightOf(s, lamp), 'no source: it is free again'); assert.equal(P.fanPct(s, fan), 100);
});

test('a gate waits for the person in it, then closes; the peek says why', () => {
  const s = scene();
  const g = put(s, 'woodgate', 20, 20), lv = put(s, 'lever', 22, 22), c = man(s, 21, 20);
  M.setLever(s, lv.id, 2);
  assert.equal(M.gateMode(s, g), 0); assert.ok(passable(s, idx(21, 20, Z)));
  assert.equal(M.mechWhy(s, g).key, 'mech2.why.jammed');
  run(s, 30); assert.equal(M.gateMode(s, g), 0);
  c.y += 64; run(s); assert.equal(M.gateMode(s, g), 2); assert.equal(M.mechWhy(s, g), null);
  // changed its mind while waiting
  M.setLever(s, lv.id, 0); c.y -= 64; M.setLever(s, lv.id, 2); M.setLever(s, lv.id, 0); c.y += 64; run(s, 20);
  assert.equal(M.gateMode(s, g), 0);
});

test('people shut behind a barred gate: a letter after two hours, and one tap opens it', () => {
  const s = scene();
  for (let k = 6; k <= 12; k++) { put(s, 'wall', k, 6); put(s, 'wall', k, 12); if (k > 6 && k < 12) { put(s, 'wall', 6, k); if (k !== 9 && k !== 10) put(s, 'wall', 12, k); } }
  const g = put(s, 'woodgate', 12, 9, 1), lv = put(s, 'lever', 14, 9);
  const c = man(s, 9, 9); c.job = null; man(s, 24, 25);
  step(s);
  M.setLever(s, lv.id, 2); step(s);
  // hold them where they are: only the machines run
  c.x = 9 * 32 + 16; c.y = 9 * 32 + 16;
  assert.equal(M.shutIn(s).length, 1);
  s.tick = 5 * TICKS_PER_HOUR - 1;
  for (let h = 0; h < 4; h++) { run(s, 1); s.tick += TICKS_PER_HOUR - 1; }
  const l = s.st.letters.find((x) => x.inc === 'mechshut');
  assert.ok(l, 'the letter'); assert.equal(s.st.letters.filter((x) => x.inc === 'mechshut').length, 1);
  assert.equal(M.mechWhy(s, g).key, 'mech2.why.shutIn');
  assert.ok(applyCommand(s, { t: 'letter', id: l.id, choice: 0 }).ok);
  assert.equal(M.gateMode(s, g), 0); assert.equal(M.mechState(s, lv.id), 0);
});

test('plates are stepped on, and a foe on one bars the gate', () => {
  const s = scene();
  const p = put(s, 'plate', 20, 20), g = put(s, 'woodgate', 23, 20);
  assert.ok(passable(s, idx(20, 20, Z), 1), 'a foe can walk over it');
  assert.equal(g.link, p.id);
  foe(s, 20, 20); run(s, 1);
  assert.equal(M.gateMode(s, g), 2);
});

test('power early: a walked treadwheel turns a pump, a fan and a millstone through wooden shafts', () => {
  const s = scene(['carpentry', 'simplemachines', 'mechanisms', 'waterworks']);
  // treadwheel 20-21, axle 22 (east-west), pump 23 over water
  const tw = put(s, 'treadwheel', 20, 20), ax = put(s, 'axle', 22, 20, 1), p = put(s, 'pump', 23, 20, 1);
  s.L.terrain[idx(23, 20, Z - 1)] = TER.FLOOR ?? TER.AIR; s.L.fluid[idx(23, 20, Z - 1)] = 7;
  assert.equal(pumpState(s, p), 'ok');
  run(s); assert.equal(pumpPeriod(s, p), 0, 'nobody walks');
  assert.equal(M.mechWhy(s, p).key, 'mech2.why.noWalker'); assert.equal(M.treadWanted(s, tw), true);
  const c = man(s, 20, 21); c.job = { type: 'tread', i: 0, toils: [{ t: 'shift', b: tw.id, n: 1e6 }], claims: [] };
  run(s);
  assert.equal(P.powerNets(s).nets[0].make, 3); assert.equal(P.powerShare(s, p), 60); assert.ok(pumpPeriod(s, p) > 0);
  assert.equal(M.mechWhy(s, p), null);
  grantTech(s, 'treadwheel'); P.markLoadsStale(s); assert.equal(P.powerNets(s).nets[0].make, 4);
  // a lever that holds the pump still frees the wheel
  M.setGate(s, p, 2); assert.equal(P.powerNets(s).nets[0].use, 0); assert.equal(M.treadWanted(s, tw), false); assert.equal(M.mechWhy(s, p).key, 'mech2.why.sourceOff');
  M.setGate(s, p, 0);
  c.job = null; run(s); assert.equal(P.powerShare(s, p), 0);
  removeBuilding(s, ax); assert.equal(P.powerShare(s, p), -1); assert.equal(M.mechWhy(s, tw).key, 'mech2.why.loose');
  // the millstone: one shaft from a windmill
  put(s, 'windmill', 30, 30); put(s, 'axle', 32, 30, 1); const m = put(s, 'millstonedrive', 33, 30);
  assert.equal(P.powerShare(s, m), 100); assert.equal(P.benchPower(s, m).pct, 100);
  // wood carries so much, iron carries all
  for (const [x, y] of [[30, 34], [30, 36], [30, 38]]) put(s, 'windmill', x, y);
  for (let y = 34; y <= 39; y++) put(s, 'axle', 32, y, y < 39 ? 0 : 0);
  const big = P.powerNets(s).nets.find((n) => n.sources.length === 1 || n.sources.length === 0); void big;
  assert.equal(P.shaftCap(s), 12); grantTech(s, 'axles'); assert.equal(P.shaftCap(s), Infinity);
  assert.equal(POWER.treadwheel.make, 4, 'the table is untouched');
});

test('a fan clears its room twice as fast on full power, not at all when it is held still', () => {
  const s = scene();
  for (let k = 10; k <= 15; k++) { put(s, 'wall', k, 10); put(s, 'wall', k, 15); if (k > 10 && k < 15) { put(s, 'wall', 10, k); put(s, 'wall', 15, k); } }
  for (let y = 10; y <= 15; y++) for (let x = 10; x <= 15; x++) s.L.roof[idx(x, y, Z)] = 1;
  const fan = put(s, 'bellowsfan', 12, 12);
  step(s);
  const clear = () => { const id = s.rt.room[idx(13, 13, Z)]; assert.ok(id > 0); const e = survey(s).get(id) || null; return roomTerms(s.rt.rooms[id], e).clear; };
  const hand = clear();
  M.setGate(s, fan, 2); M.holdPart(s, fan, 2); const still = clear(); M.holdPart(s, fan, 0);
  assert.equal(hand - still, 15);
  put(s, 'gearbox', 12, 13); put(s, 'treadwheel', 13, 13); M.holdPart(s, s.bld[s.bld.length - 1], 1);
  const tw = s.bld.find((b) => b && b.def === 'treadwheel'); s.colony.world.mech = s.colony.world.mech.filter((e) => e[0] !== tw.id).concat([[tw.id, 1]]).sort((a, b) => a[0] - b[0]); P.markLoadsStale(s);
  assert.equal(P.powerShare(s, fan), 100); assert.equal(clear() - still, 30);
});

test('the graph: every wire, what is on, why a part does nothing; empty while MECH2 is off', () => {
  const s = scene();
  const lv = put(s, 'lever', 20, 20), g = put(s, 'woodgate', 22, 20), fl = put(s, 'floodgate', 40, 40), h = put(s, 'foehorn', 5, 40);
  put(s, 'door', 30, 5);
  let G = M.mechGraph(s);
  assert.deepEqual(G.wires, [{ from: lv.id, to: g.id, on: false, auto: true }]);
  assert.deepEqual(G.nodes.map((n) => [n.id, n.kind, n.why]), [[lv.id, 'lever', null], [g.id, 'gate', null], [fl.id, 'gate', 'mech2.why.noSource'], [h.id, 'sensor', 'mech2.why.noTarget']]);
  const h0 = stateHash(s); M.mechGraph(s); M.sensorState(s, h); assert.equal(stateHash(s), h0, 'pure');
  M.setLever(s, lv.id, 2); G = M.mechGraph(s, Z); assert.equal(G.wires[0].on, true); assert.equal(G.nodes[1].on, true);
  assert.deepEqual(M.mechGraph(s, Z + 1), { nodes: [], wires: [] });
  M.setMech2(false); assert.deepEqual(M.mechGraph(s), { nodes: [], wires: [] }); assert.equal(M.mechWhy(s, fl), null); M.setMech2(true);
});

test('loops and bad pairs are refused', () => {
  const s = scene();
  const lv = put(s, 'lever', 20, 20), d = put(s, 'deadfall', 40, 40), g = put(s, 'woodgate', 5, 5);
  assert.equal(M.linkWhy(s, d, lv), 'trap'); assert.equal(M.linkWhy(s, lv, g), 'no'); assert.equal(M.linkWhy(s, g, lv), null);
});

test('a real hold: a hauler walks the wheel for the pump, and a save half way goes on the same', async () => {
  M.setMech2(true); installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'MEC-hold', name: 'Wheel Hold', d: 20 });
  for (const id of ['carpentry', 'simplemachines', 'mechanisms', 'waterworks']) grantTech(s, id);
  tick(s);
  const [cx, cy, z] = holdCentre(s), free = (x, y) => passable(s, idx(x, y, z)) && s.rt.occ[idx(x, y, z)] < 0 && s.rt.region[idx(x, y, z)] !== 0;
  let at = null;
  for (let r = 2; r < 20 && !at; r++) for (let y = cy - r; y <= cy + r && !at; y++) for (let x = cx - r; x <= cx + r && !at; x++) {
    let ok = true;
    for (let v = -1; v < 5 && ok; v++) for (let u = -1; u < 9 && ok; u++) if (!free(x + u, y + v)) ok = false;
    if (ok) at = [x, y];
  }
  assert.ok(at, 'room to build');
  const [x, y] = at, P2 = (id, dx, dy, rot = 0) => { const b = addBuilding(s, id, x + dx, y + dy, rot, null, { z }); completeBuilding(s, b); return b; };
  const tw = P2('treadwheel', 0, 0), p = (P2('axle', 2, 0, 1), P2('pump', 3, 0, 1)), g = P2('watergauge', 6, 3), lv = P2('lever', 1, 3), gt = P2('woodgate', 3, 3);
  mineTile(s, idx(x + 3, y, z - 1)); setFluid(s, idx(x + 3, y, z - 1), FL.SOURCE | 7);
  assert.equal(gt.link, lv.id); assert.equal(p.link, g.id, 'the gauge beside it took the pump');
  assert.ok(applyCommand(s, { t: 'setSensor', bId: g.id, dir: 'below', at: 6 }).ok, 'run while it is shallower than 6');
  assert.equal(pumpState(s, p), 'ok');
  let walked = -1;
  for (let k = 0; k < 6000 && walked < 0; k++) { tick(s); if (M.mechState(s, tw.id) === 1) walked = s.tick; }
  assert.ok(walked > 0, 'someone walked it by themselves');
  assert.equal(P.powerShare(s, p), 60);
  for (let k = 0; k < 137; k++) tick(s);
  M.setLever(s, lv.id, 1);
  forgetPristine();
  const o1 = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(o1), stateHash(s));
  for (let k = 0; k < 2500; k++) { tick(s); tick(o1); if (k % 100 === 0) assert.equal(stateHash(o1), stateHash(s), `tick ${k}`); }
  assert.equal(stateHash(o1), stateHash(s)); assert.deepEqual(checkState(s), []);
  assert.equal(M.sensorState(s, s.bld[g.id]).at, 6);
});

test('old holds learn Simple machines once', () => {
  const o = scene(['carpentry', 'smithing', 'mechanisms']);
  assert.equal(hasTech(o, 'simplemachines'), false); assert.equal(M.knowSimple(o), true); assert.equal(hasTech(o, 'simplemachines'), true); assert.equal(M.knowSimple(o), false);
  assert.ok(subMigrations().some((m) => m.id === 'mech2' && m.flag === 'MECH2'));
  assert.equal(techIndex('simplemachines'), registry().all('tech').length - 1);
});

test('150 parts and 200 people: the machines cost under 0.3 ms a tick', () => {
  const s = scene(['carpentry', 'simplemachines', 'mechanisms', 'linkage', 'waterworks']);
  for (let k = 0; k < 30; k++) { const x = 2 + (k % 6) * 7, y = 2 + ((k / 6) | 0) * 8; put(s, ['watergauge', 'foehorn', 'airgauge', 'heatgauge'][k % 4], x, y); put(s, 'woodgate', x + 2, y); put(s, 'lever', x + 4, y + 2); put(s, 'pump', x + 1, y + 3); put(s, 'axle', x + 2, y + 3, 1); if (k % 10 === 0) put(s, 'treadwheel', x + 3, y + 3); }
  for (let k = 0; k < 200; k++) man(s, 1 + (k % 45), 46);
  for (let k = 0; k < 20; k++) foe(s, 5 + k * 2, 44);
  assert.ok(s.bld.length >= 150);
  run(s, 400);
  const ts = [];
  for (let k = 0; k < 1800; k++) { const t0 = performance.now(); run(s, 1); pumpSystem(s); P.boilerSystem(s); P.powerNets(s); ts.push(performance.now() - t0); }
  ts.sort((a, b) => a - b);
  const mean = ts.reduce((a, b) => a + b, 0) / ts.length, g0 = performance.now();
  for (let k = 0; k < 50; k++) M.mechGraph(s);
  const graph = (performance.now() - g0) / 50;
  console.log(`# mech2: mean ${mean.toFixed(4)} ms, p95 ${ts[(ts.length * 0.95) | 0].toFixed(4)} ms, max ${ts[ts.length - 1].toFixed(3)} ms; mechGraph ${graph.toFixed(3)} ms`);
  assert.ok(mean < 0.3, `mean ${mean}`);
  void NAT; void W; void newBuilding;
});
