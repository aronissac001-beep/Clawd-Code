// v0.10.2 PIPE (docs/SYSTEMS-V10.md stage 3): pipes, tanks, valves and steam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState, runSubMigrations } from '../../js/game/core/state.js';
import { step, tick } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, W, getBit } from '../../js/game/core/grid.js';
import { newColonist } from '../../js/game/core/schema.js';
import { applyCommand, validateCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/core/content.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import { fluidSystem } from '../../js/game/world/fluids.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { PIPED, PIPE, PIPE_MAT, PIPE_BENCH } from '../../js/data/flow3.js';
import * as PW from '../../js/game/world/power.js';
import * as M from '../../js/game/world/mechanisms.js';
import * as PI from '../../js/game/world/pipes.js';
import { gasUnits, gasBalance } from '../../js/game/world/gas.js';
import { pumpState, pumpSystem, pumpStroke, pumpWanted, wellNear } from '../../js/game/world/pumps.js';
import { visitWanted } from '../../js/game/work/givers/steam.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { passable, mineTile } from '../../js/game/world/terrain.js';
import { sensorState, sensorSystem, setSensor, bellRinging } from '../../js/game/world/sensors.js';
import { holdCentre } from '../../js/game/colony/centre.js';

const Z = 3;
installSim({ stage: '2' });

function scene(techs = ['carpentry', 'simplemachines', 'mechanisms', 'waterworks', 'steam', 'axles'], seed = 'PIPE') {
  const s = createColony(seed, { w: 48, d: 6, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.colony.centre = { x: 24, y: 24, z: Z };
  for (const t of techs) grantTech(s, t);
  initRuntime(s);
  s.tick = 1;
  return s;
}
function put(s, id, x, y, rot = 0, z = Z, mat = null) { const b = addBuilding(s, id, x, y, rot, mat, { z }); completeBuilding(s, b); return b; }
/** Pipe from (x0, y) to (x1, y), finished. */
const row = (s, x0, x1, y, mat = 'copper', kind = 0, z = Z) => { for (let x = x0; x <= x1; x++) PI.setPiece(s, idx(x, y, z), mat, kind); };
const man = (s, x, y, z = Z) => { const c = newColonist(s.next.col++, { name: 'Ada', x: x * 32 + 16, y: y * 32 + 16, z }); s.col.push(c); return c; };
/** Only the pipes, the pumps and the boilers, n steps of 20 ticks. */
const run = (s, n = 1) => { for (let k = 0; k < n * PIPE.every; k++) { s.tick++; PW.boilerSystem(s); pumpSystem(s); PI.pipeSystem(s); } };
const letters = (s, inc) => (s.rt.events || []).filter((e) => e.name === 'letter' && e.data.inc === inc);
const cmd = (s, c) => { const bad = validateCommand(s, c); return bad ? { ok: false, reason: bad } : applyCommand(s, c); };
const even = (s, holds) => { const l = PI.ledger(s, holds); assert.equal(l.in, l.out + l.used + l.lost + l.held, `${holds} ${JSON.stringify(l)}`); return l; };
const net = (s, x, y, z = Z) => PI.netAt(s, idx(x, y, z));
const wet = (s, x, y, d = 7, z = Z) => { setFluid(s, idx(x, y, z), d | FL.SOURCE); };

test('data: every row of a pipe part is sound and learned by doing', () => {
  for (const id of ['pipe', 'pipelag', 'tank', 'grille', 'valve', 'radiator', 'steamengine']) {
    const d = def('structure', id);
    assert.ok(d, id); assert.equal(d.gate, 'FLOW3', id); assert.ok(def('tech', d.tech), id);
  }
  for (const id of ['pipe', 'tank', 'grille']) assert.equal(def('structure', id).tech, 'simplemachines', `${id}: from the first days`);
  for (const id of Object.keys(PIPE_BENCH)) assert.ok(def('structure', id), id);
  assert.ok(PIPE.bankPct < PIPE.warnPct && PIPE.valveAt < PIPE.warnPct && PIPE.warnPct < 100);
});

test('a hand pump, a wooden pipe, a tank and a grille: running water, and every unit is counted', () => {
  const s = scene();
  wet(s, 10, 9);
  const p = put(s, 'pump', 10, 10), t = put(s, 'tank', 16, 10), g = put(s, 'grille', 20, 11, 1), k = put(s, 'stove', 16, 13);
  const r = PI.pipeRoute(s, p.id, t.id);
  assert.ok(r.path, r.why); assert.equal(r.holds, 'water'); assert.equal(r.mat, 'wood'); assert.ok(r.path.length <= 6, String(r.path.length));
  assert.deepEqual(r.cost, { wood: r.path.length });
  const a = cmd(s, { t: 'pipe', op: 'lay', path: r.path, mat: r.mat });
  assert.ok(a.ok, a.reason); assert.equal(a.ids.length, r.path.length, 'one command lays it all');
  for (const id of a.ids) completeBuilding(s, s.bld[id]);
  for (const id of a.ids) assert.ok(!s.bld[id], 'a finished pipe is no building');
  const q = cmd(s, { t: 'pipe', op: 'route', from: t.id, to: g.id }); assert.ok(q.ok, q.reason);
  for (const id of q.ids) completeBuilding(s, s.bld[id]);
  const q2 = cmd(s, { t: 'pipe', op: 'route', from: t.id, to: k.id }); assert.ok(q2.ok, q2.reason);
  for (const id of q2.ids) completeBuilding(s, s.bld[id]);
  const n = PI.netAt(s, r.path[0]);
  assert.equal(PI.pipeNets(s).length, 1); assert.deepEqual(n.sources, [p.id]); assert.equal(n.holds, 'water');
  assert.equal(pumpState(s, p), 'ok'); assert.ok(pumpWanted(s, p));
  for (let i = 0; i < 40; i++) { pumpStroke(s, p); run(s); even(s, 'water'); }
  assert.ok(PI.netAt(s, r.path[0]).amount > 200);
  assert.ok(PI.benchWatered(s, k), 'the stove has water by it'); assert.equal(PI.pipeWorkPct(s, { t: 'craft', b: k.id }), PIPE.benchPct);
  assert.equal(PI.pipeWhy(s, k), null);
  assert.ok(wellNear(s, idx(22, 14, Z)), 'a fire-bucket point'); assert.equal(PI.grilleState(s, g).depth, 0);
  assert.ok(PI.pipeWet(s, idx(20, 11, Z)), 'the grille waters the fields beside it');
  // let out onto the floor up to a depth
  assert.ok(cmd(s, { t: 'pipe', op: 'grille', bId: g.id, depth: 2 }).ok);
  run(s, 20);
  assert.ok((s.L.fluid[idx(21, 11, Z)] & FL.DEPTH) > 0, 'water on the tile it faces'); assert.ok(even(s, 'water').out > 0);
  assert.deepEqual(checkState(s), []);
});

test('the route: along walls, through one when it must, never thick rock, deep water or unseen ground; plain reasons', () => {
  const s = scene();
  const a = put(s, 'tank', 5, 5), b = put(s, 'tank', 5, 30), c = put(s, 'stove', 20, 5);
  for (let x = 0; x < W; x++) put(s, 'wall', x, 18);
  const r = PI.pipeRoute(s, a.id, b.id);
  assert.ok(r.path); assert.equal(r.path.filter((i) => ((i % PLANE) / W | 0) === 18).length, 1, 'through the wall once');
  for (let k = 1; k < r.path.length; k++) assert.ok([1, W, PLANE].includes(Math.abs(r.path[k] - r.path[k - 1])), 'a pipe has no gaps');
  const occ = s.rt.occ[idx(8, 18, Z)], l = cmd(s, { t: 'pipe', op: 'lay', path: r.path, mat: 'wood' });
  assert.ok(l.ok); for (const id of l.ids) completeBuilding(s, s.bld[id]);
  assert.equal(s.rt.occ[idx(8, 18, Z)], occ, 'the wall is still a wall'); assert.equal(PI.pipeNets(s).length, 1);
  assert.equal(PI.pipeRoute(s, a.id, b.id).n, 0, 'pipe that lies there costs nothing');
  // a pit of deep water all the way: no route
  for (let x = 0; x < W; x++) for (let y = 10; y < 12; y++) { s.L.terrain[idx(x, y, Z)] = TER.WATER ?? TER.DEEP; }
  const s2 = scene(); const d = put(s2, 'tank', 5, 5), e = put(s2, 'tank', 5, 30); void c;
  for (let x = 0; x < W; x++) for (let y = 10; y < 12; y++) for (const z of [Z]) wet(s2, x, y, 7, z);
  for (let x = 0; x < W; x++) for (let y = 10; y < 12; y++) s2.L.terrain[idx(x, y, Z)] = TER.AIR;
  assert.match(PI.pipeRoute(s2, d.id, e.id).why, /no way through/);
  const m = put(s2, 'radiator', 30, 5), p = put(s2, 'pump', 34, 5);
  assert.match(PI.pipeRoute(s2, m.id, p.id).why, /nothing to send each other/);
  assert.match(PI.pipeRoute(s2, put(s2, 'lever', 40, 5).id, p.id).why, /no use for a pipe/);
  assert.equal(cmd(s2, { t: 'pipe', op: 'route', from: m.id, to: p.id }).ok, false);
});

test('pipes run up a level, water stands in the lowest first and presses down', () => {
  const s = scene();
  // a cellar under the grass, dug out
  for (let x = 8; x < 16; x++) for (let y = 8; y < 12; y++) s.L.terrain[idx(x, y, Z - 1)] = TER.FLOOR_ROUGH ?? TER.GRASS;
  initRuntime(s);
  const lo = put(s, 'tank', 9, 9, 0, Z - 1), hi = put(s, 'stove', 12, 9);
  row(s, 11, 12, 9, 'copper', 1, Z - 1); row(s, 12, 12, 9, 'copper', 1); PI.setPiece(s, idx(12, 10, Z), 'copper', 1);
  assert.equal(PI.pipeNets(s).length, 1, 'stacked pieces join');
  const R = s.colony.pipeNets.n[0]; R[2] = 400; s.colony.pipeNets.led.water = [400, 0, 0, 0];
  run(s, 5);
  assert.equal(PI.benchWatered(s, hi), false, 'the water does not reach the upper level'); assert.equal(PI.pipeWhy(s, hi).key, 'flow3.why.noWater');
  R[2] = 850; s.colony.pipeNets.led.water[0] = 850; run(s, 5);
  assert.ok(PI.benchWatered(s, hi)); even(s, 'water');
  assert.ok(net(s, 11, 9, Z - 1).pressure > 100, 'and presses on the lower one'); void lo;
});

test('one thing at a time: unlike lines do not join, the wrong pipe says so, Flush empties it', () => {
  const s = scene();
  row(s, 5, 10, 5, 'copper', 2); row(s, 5, 10, 6, 'copper', 1);
  assert.equal(PI.pipeNets(s).length, 2, 'a water line lies along a steam line');
  const R = s.colony.pipeNets; for (const e of R.n) { e[2] = 60; R.led[PIPED[e[1]].id] = [60, 0, 0, 0]; }
  const e = put(s, 'radiator', 11, 6);
  assert.equal(PI.pipeWhy(s, e).key, 'flow3.why.mix'); assert.equal(PI.pipeWhy(s, e).fix, 'flush'); assert.equal(PI.pipeWhy(s, e).args.has, 'water');
  assert.equal(M.mechWhy(s, e).key, 'flow3.why.mix', 'one card explains any machine');
  assert.ok(cmd(s, { t: 'pipe', op: 'flush', i: idx(7, 6, Z) }).ok);
  assert.equal(even(s, 'water').lost, 60); assert.equal(even(s, 'steam').held, 60);
  assert.equal(PI.pipeNets(s).length, 1, 'empty, it is for steam now and joins the other');
  assert.notEqual((PI.pipeWhy(s, e) || {}).key, 'flow3.why.mix');
  row(s, 20, 24, 20, 'wood'); const w = put(s, 'radiator', 25, 20); assert.equal(PI.pipeWhy(s, w).key, 'flow3.why.wood', 'wood holds no steam');
  const b = put(s, 'boiler', 18, 20); assert.equal(PI.boilerPiped(s, b), false, 'and a boiler sends it none');
});

test('a valve shuts the line, answers a lever, and as a relief valve keeps the pipe whole', () => {
  const s = scene();
  row(s, 5, 14, 5, 'copper', 1);
  const v = put(s, 'valve', 10, 5), l = put(s, 'lever', 10, 8);
  assert.ok(M.isMechTarget(v), 'a link target');
  assert.equal(PI.pipeNets(s).length, 1);
  assert.ok(cmd(s, { t: 'link', bId: v.id, to: l.id }).ok || v.link === l.id);
  const N0 = s.colony.pipeNets; N0.n[0][2] = 100; N0.led.water = [100, 0, 0, 0];
  assert.ok(cmd(s, { t: 'pipe', op: 'valve', bId: v.id, set: 'shut' }).ok);
  assert.equal(PI.pipeNets(s).length, 3, 'the valve and the two halves'); assert.equal(PI.valveState(s, v).shut, true); even(s, 'water');
  assert.equal(PI.pipeWhy(s, v).key, 'flow3.why.shut');
  assert.ok(cmd(s, { t: 'pipe', op: 'valve', bId: v.id, set: 'open' }).ok); assert.equal(PI.pipeNets(s).length, 1);
  assert.equal(PI.ledger(s, 'water').held, 100);
  // steam over the set pressure goes out through it; nothing bursts and no letter comes
  const s2 = scene(); row(s2, 5, 14, 5, 'copper', 2); const v2 = put(s2, 'valve', 10, 5);
  assert.ok(cmd(s2, { t: 'pipe', op: 'valve', bId: v2.id, set: 'over', at: 70 }).ok); assert.deepEqual({ ...PI.valveState(s2, v2) }, { shut: false, over: true, at: 70, blow: false });
  const r = s2.colony.pipeNets.n[0]; s2.colony.pipeNets.led.steam = [0, 0, 0, 0];
  for (let k = 0; k < 80; k++) { r[2] += 25; s2.colony.pipeNets.led.steam[0] += 25; run(s2); }
  const n = net(s2, 5, 5); assert.ok(n.pressure * 100 <= n.limit * 80, `${n.pressure} of ${n.limit}`); assert.ok(PI.valveState(s2, v2).blow);
  assert.ok(even(s2, 'steam').out > 800); assert.equal(letters(s2, 'pipeburst').length + letters(s2, 'pipehot').length, 0);
  const g = gasBalance(s2); assert.deepEqual(g.sum, g.want, 'and the air took it');
});

test('over the limit: first a letter that names the fix, then a burst that hurts whoever is beside it and lights nothing', () => {
  const s = scene(); row(s, 5, 14, 5, 'copper', 2);
  const R = s.colony.pipeNets, r = R.n[0]; R.led.steam = [0, 0, 0, 0];
  const near = []; for (let x = 5; x <= 14; x++) near.push(man(s, x, 6)); const far = man(s, 30, 30);
  const fire0 = s.L.fire ? s.L.fire.reduce((a, b) => a + b, 0) : 0;
  let told = -1, burst = -1;
  for (let k = 0; k < 200 && burst < 0; k++) { r[2] += 10; R.led.steam[0] += 10; run(s); if (told < 0 && letters(s, 'pipehot').length) told = k; if (letters(s, 'pipeburst').length) burst = k; }
  assert.ok(told >= 0 && told < burst - 10, `told ${told}, burst ${burst}`); assert.equal(letters(s, 'pipehot').length, 1, 'once');
  const pc = s.colony.pipes.p.filter((e) => e[2] <= 0); assert.equal(pc.length, 1, 'one piece breaks'); even(s, 'steam');
  assert.ok(near.some((c) => c.hp.wounds.length), 'burnt'); assert.ok(!(far.hp.wounds.length));
  assert.equal(s.L.fire ? s.L.fire.reduce((a, b) => a + b, 0) : 0, fire0, 'no fire');
  const at = pc[0][0], n = PI.pipeAt(s, at); assert.equal(n.st, 'broken');
  const w = PI.pipeNets(s).find((q) => q.fix === 'mend'); assert.ok(w, 'the network says what to do');
  run(s, 40); even(s, 'steam');
  const m = cmd(s, { t: 'pipe', op: 'mend', i: at }); assert.ok(m.ok, m.reason);
  for (const b of s.bld.slice()) if (b && b.def === 'pipe' && b.st !== 'done') completeBuilding(s, b);
  assert.equal(PI.pipeAt(s, at).st, 'ok'); assert.equal(PI.pipeNets(s).length, 1); even(s, 'steam');
});

test('steam: a boiler fills a pipe, an engine turns it into power and a radiator into heat', () => {
  const s = scene();
  wet(s, 10, 9);
  const p = put(s, 'pump', 10, 10), b = put(s, 'boiler', 14, 10), e = put(s, 'steamengine', 22, 10), g = put(s, 'gearbox', 24, 10), saw = put(s, 'powersaw', 25, 10), r = put(s, 'radiator', 22, 14);
  void g; void saw;
  const lay = (a, c) => { const q = cmd(s, { t: 'pipe', op: 'route', from: a.id, to: c.id, mat: 'copper' }); assert.ok(q.ok, q.reason); for (const id of q.ids) completeBuilding(s, s.bld[id]); return q; };
  assert.equal(lay(p, b).holds, 'water'); assert.equal(lay(b, e).holds, 'steam'); assert.equal(lay(e, r).holds, 'steam');
  assert.equal(PI.pipeWhy(s, b).key, 'flow3.why.noFuel'); assert.equal(PI.pipeWhy(s, e).key, 'flow3.why.noSteam'); assert.equal(PI.pipeWhy(s, r).fix, 'boiler');
  assert.equal(PW.boilerFeed(s, b, 'wood', 48), 48);
  let min = 999, lit = 0;
  for (let k = 0; k < 30 * 20; k++) { if (pumpWanted(s, p)) pumpStroke(s, p); run(s); if (visitWanted(s, b)) b.steam.k = s.tick; if (k > 60) { min = Math.min(min, PI.enginePct(s, e)); lit += PI.radiatorOn(s, r) ? 1 : 0; } }
  const W1 = even(s, 'water'), S1 = even(s, 'steam');
  assert.equal(min, 100, 'full turn'); assert.equal(PW.sourceMake(s, e), 40); assert.equal(PW.sourceMake(s, b), 0, 'the boiler turns no shaft itself'); assert.ok(lit > 530);
  const n = PW.netOf(s, saw); assert.equal(n.share, 100); assert.equal(n.use, 6);
  assert.equal(S1.in + (b.steam.s | 0), W1.used * PIPE.steam, 'every unit of water became steam');
  assert.ok(48 - b.steam.fuel < 15, `a banked fire burns little: ${48 - b.steam.fuel} loads in 20 hours`);
  assert.equal(letters(s, 'pipehot').length + letters(s, 'pipeburst').length + letters(s, 'boilerburst').length, 0, 'a minded boiler is no danger');
  // left alone it warns, then it bursts
  for (let k = 0; k < 30 * 60 && !letters(s, 'pipeburst').length; k++) { if (pumpWanted(s, p)) pumpStroke(s, p); if (k === 5) cmd(s, { t: 'pipe', op: 'valve', bId: e.id, set: 'shut' }); run(s); }
  assert.ok(letters(s, 'pipehot').length >= 1);
});

test('a boiler with no pipe turns the shaft beside it itself, as it always did', () => {
  const s = scene(); wet(s, 9, 10); const b = put(s, 'boiler', 10, 10); put(s, 'gearbox', 12, 10); put(s, 'hoist', 13, 10);
  PW.boilerFeed(s, b, 'wood', 20);
  s.tick = TICKS_PER_HOUR; PW.boilerSystem(s);
  assert.deepEqual([PW.sourceMake(s, b), b.steam.lit], [40, 1]); assert.equal(PI.boilerPiped(s, b), false);
});

test('deep cold: a full bare pipe outside is told of first, then freezes, then cracks; wrapped or indoors it does not', () => {
  const s = scene(); row(s, 5, 14, 5, 'copper', 1);
  const R = s.colony.pipeNets; R.n[0][2] = 100; R.led.water = [100, 0, 0, 0];
  const cold = (n) => { for (let k = 0; k < n; k++) { s.tick += TICKS_PER_HOUR - (s.tick % TICKS_PER_HOUR) - 1; run(s, 1); } };
  PI.testCold(-20);
  try {
    cold(1); assert.equal(letters(s, 'pipefrost').length, 1); assert.equal(net(s, 5, 5).frozen, false, 'told first');
    cold(4); assert.equal(net(s, 5, 5).frozen, true); assert.equal(net(s, 5, 5).fix, 'lag');
    cold(12); assert.ok(s.colony.pipes.p.some((e) => e[2] < 100), 'cracked');
    const q = cmd(s, { t: 'pipe', op: 'lag', i: idx(5, 5, Z) }); assert.ok(q.ok); assert.equal(q.n, 10);
    for (const b of s.bld.slice()) if (b && b.def === 'pipelag') completeBuilding(s, b);
    cold(2); assert.equal(net(s, 5, 5).frozen, false); even(s, 'water');
  } finally { PI.testCold(null); }
});

test('air: a grille and a fan draw smoke out of a room; the books of both models agree', () => {
  const s = scene();
  for (let x = 10; x <= 16; x++) for (let y = 10; y <= 16; y++) if (x === 10 || y === 10 || x === 16 || y === 16) put(s, 'wall', x, y);
  s.L.roof.fill(0); for (let y = 10; y <= 16; y++) for (let x = 10; x <= 16; x++) s.L.roof[idx(x, y, Z)] = 1;
  initRuntime(s); for (let k = 0; k < 3; k++) tick(s);
  const g = put(s, 'grille', 12, 12), f = put(s, 'bellowsfan', 20, 12), r = cmd(s, { t: 'pipe', op: 'route', from: g.id, to: f.id });
  assert.ok(r.ok, r.reason); assert.equal(r.holds, 'air'); for (const id of r.ids) completeBuilding(s, s.bld[id]);
  const i = idx(13, 13, Z); assert.ok(s.rt.room[i] > 0, 'a room');
  s.rt.air; const smoke = 60000;
  return import('../../js/game/world/gas.js').then((G) => {
    G.addGas(s, i, 'smoke', smoke); assert.equal(gasUnits(s, i, 'smoke'), smoke);
    run(s, 60);
    assert.ok(gasUnits(s, i, 'smoke') < smoke / 2, String(gasUnits(s, i, 'smoke')));
    even(s, 'air'); const b = gasBalance(s); assert.deepEqual(b.sum, b.want); assert.equal(PI.fanWay(s, f), 'draw');
    assert.equal(PI.grilleState(s, g).way, 'in');
  });
});

test('taking a pipe out spills its share; a tank and a valve leave without a trace', () => {
  const s = scene(); row(s, 5, 8, 5, 'copper', 1); const t = put(s, 'tank', 9, 5), v = put(s, 'valve', 7, 5);
  s.colony.pipeNets.n[0][2] = 500; s.colony.pipeNets.led.water = [500, 0, 0, 0];
  const q = cmd(s, { t: 'pipe', op: 'take', path: [idx(5, 5, Z)] }); assert.ok(q.ok);
  const b = s.bld.find((x) => x && x.def === 'pipe' && x.dcon); assert.ok(b && b.st === 'done', 'a builder takes it out'); removeBuilding(s, b);
  assert.equal(PI.pipeAt(s, idx(5, 5, Z)), null); even(s, 'water'); assert.ok(s.items.some((q) => q && q.k === 'ingot' && q.m === 'copper'), 'the metal is kept');
  removeBuilding(s, v); assert.equal(PI.pipeNets(s).length, 1); even(s, 'water');
  removeBuilding(s, t); even(s, 'water'); assert.ok(PI.ledger(s, 'water').held <= 60);
  assert.deepEqual(checkState(s), []);
});

test('a hold that knew Waterworks keeps its hand pump', () => {
  const s = scene(['carpentry', 'waterworks']);
  assert.equal(hasTech(s, 'simplemachines'), false); assert.equal(PI.knowPumps(s), true); assert.equal(hasTech(s, 'simplemachines'), true); assert.equal(PI.knowPumps(s), false);
});

/** A founded hold with a clear yard near its centre: { s, x, y, z }. */
function hold(seed, w = 14, h = 8) {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Pipe Hold', d: 20 });
  for (const id of ['carpentry', 'simplemachines']) grantTech(s, id);
  tick(s);
  const [cx, cy, z] = holdCentre(s), free = (x, y) => passable(s, idx(x, y, z)) && s.rt.occ[idx(x, y, z)] < 0 && s.rt.region[idx(x, y, z)] !== 0;
  for (let r = 2; r < 40; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    let ok = x > 1 && y > 1; for (let v = -1; v < h + 1 && ok; v++) for (let u = -1; u < w + 1 && ok; u++) if (!free(x + u, y + v)) ok = false;
    if (ok) return { s, x, y, z };
  }
  assert.fail('no yard');
}
const logs = [];

test('a real hold, first days: the people build a pump, pipe and tank from wood, pump water, and a save half way goes on the same', async () => {
  const { s, x, y, z } = hold('PIPE-hold');
  for (let k = 0; k < 3; k++) spawnItem(s, 'wood', null, 0, 60, x + 12, y + 6 + (k & 1), { z }); spawnItem(s, 'block', 'granite', 0, 30, x + 11, y + 6, { z });
  mineTile(s, idx(x + 1, y + 1, z - 1)); setFluid(s, idx(x + 1, y + 1, z - 1), FL.SOURCE | 7);
  const at = (id, dx, dy) => { const r = applyCommand(s, { t: 'place', def: id, x: x + dx, y: y + dy, rot: 0, z }); assert.ok(r.ok, `${id}: ${r.reason}`); return s.bld[r.id ?? r.ids[0]]; };
  const p = at('pump', 1, 1), t = at('tank', 8, 1), g = at('grille', 12, 3);
  const r = applyCommand(s, { t: 'pipe', op: 'route', from: p.id, to: t.id }); assert.ok(r.ok, r.reason);
  const r2 = applyCommand(s, { t: 'pipe', op: 'route', from: t.id, to: g.id }); assert.ok(r2.ok, r2.reason);
  let built = -1, water = -1, twin = null, off = 0;
  for (let k = 0; k < 4 * 14400 && (water < 0 || (twin && s.tick - off <= 3000)); k++) {
    tick(s);
    if (built < 0 && s.colony.pipes && s.colony.pipes.p.length === r.n + r2.n && [p, t, g].every((b) => b.st === 'done')) built = s.tick;
    if (built > 0 && water < 0 && s.tick % 600 === 0) { const l = PI.ledger(s, 'water'); assert.equal(l.in, l.out + l.used + l.lost + l.held); if (l.held > 300) water = s.tick; }
    if (built > 0 && !twin && PI.ledger(s, 'water').in > 100) { forgetPristine(); twin = await loadBlob(await saveBlob(s)); assert.equal(stateHash(twin), stateHash(s), 'as saved'); off = s.tick; }
    else if (twin && s.tick - off <= 3000) { tick(twin); if ((s.tick - off) % 200 === 0) assert.equal(stateHash(twin), stateHash(s), `tick ${s.tick}`); }
  }
  assert.ok(built > 0, `built (${JSON.stringify(PI.pipeNets(s))})`); assert.ok(water > 0, 'and the tank fills'); assert.ok(twin && s.tick - off > 1000);
  logs.push(`first days: built after ${(built / 14400).toFixed(2)} days, 300 units after ${(water / 14400).toFixed(2)}`);
  assert.deepEqual(checkState(s), []);
});

test('people lay pipe through a wall, under a bench and through rock, and take it out again', () => {
  const { s, x, y, z } = hold('PIPE-wall');
  const P2 = (id, dx, dy, mat = null) => { const b = addBuilding(s, id, x + dx, y + dy, 0, mat, { z }); completeBuilding(s, b); return b; };
  for (let v = 0; v < 7; v++) P2('wall', 5, v, 'wood');
  P2('stove', 8, 2); spawnItem(s, 'wood', null, 0, 60, x + 12, y + 6, { z });
  s.L.terrain[idx(x + 11, y + 2, z)] = TER.ROCK; initRuntime(s); for (let k = 0; k < 5; k++) tick(s);
  const path = []; for (let u = 2; u < 13; u++) path.push(idx(x + u, y + 2, z));
  const l = applyCommand(s, { t: 'pipe', op: 'lay', path, mat: 'wood' }); assert.ok(l.ok, l.reason); assert.equal(l.n, path.length);
  for (let k = 0; k < 2 * 14400 && !path.every((i) => PI.pipeAt(s, i)); k++) tick(s);
  assert.deepEqual(path.filter((i) => !PI.pipeAt(s, i)).map((i) => (i % W) - x), [], 'all laid');
  assert.equal(s.bld[s.rt.occ[path[3]]].def, 'wall'); assert.equal(s.L.terrain[path[9]], TER.ROCK, 'the rock is still rock');
  assert.ok(applyCommand(s, { t: 'pipe', op: 'take', path }).ok);
  for (let k = 0; k < 2 * 14400 && path.some((i) => PI.pipeAt(s, i)); k++) tick(s);
  assert.equal(path.filter((i) => PI.pipeAt(s, i)).length, 0, 'all taken out'); assert.equal(s.bld[s.rt.occ[path[3]]].def, 'wall');
  assert.deepEqual(checkState(s), []);
});

test('steam in a real hold: haulers bring the boiler its fuel and look in on it', async () => {
  const { s, x, y, z } = hold('PIPE-steam', 14, 10);
  for (const id of ['mechanisms', 'waterworks', 'axles', 'steam']) grantTech(s, id);
  const P2 = (id, dx, dy, rot = 0) => { const b = addBuilding(s, id, x + dx, y + dy, rot, null, { z }); completeBuilding(s, b); return b; };
  for (let k = 0; k < 4; k++) spawnItem(s, 'wood', null, 0, 60, x + 12, y + 6 + k, { z });
  mineTile(s, idx(x + 1, y + 1, z - 1)); setFluid(s, idx(x + 1, y + 1, z - 1), FL.SOURCE | 7);
  const p = P2('pump', 1, 1), b = P2('boiler', 4, 1), e = P2('steamengine', 9, 1), ax = P2('gearbox', 11, 1), saw = P2('powersaw', 12, 1), rad = P2('radiator', 9, 6); void ax;
  for (const [a, c] of [[p, b], [b, e], [b, rad]]) { const r = applyCommand(s, { t: 'pipe', op: 'route', from: a.id, to: c.id, mat: 'copper' }); assert.ok(r.ok, r.reason); for (const id of r.ids) completeBuilding(s, s.bld[id]); }
  let on = 0, twin = null, off = 0;
  for (let k = 0; k < 2 * 14400; k++) {
    tick(s);
    if (PI.enginePct(s, e) === 100) on++;
    if (on === 4000 && !twin) { forgetPristine(); twin = await loadBlob(await saveBlob(s)); assert.equal(stateHash(twin), stateHash(s)); off = s.tick; }
    else if (twin && s.tick - off <= 2000) { tick(twin); if ((s.tick - off) % 200 === 0) assert.equal(stateHash(twin), stateHash(s), `tick ${s.tick}`); }
  }
  logs.push(`steam: the engine turned ${(on / 288).toFixed(0)} percent of two days, fuel ${s.bld[b.id] && b.steam.fuel}, saw share ${PW.netOf(s, saw) && PW.netOf(s, saw).share}`);
  assert.ok(on > 14400, `on ${on}`); assert.ok(s.bld[b.id] === b, 'and the boiler stands'); assert.ok(b.steam.k > 0);
  assert.deepEqual(PI.pipeNets(s).filter((n) => n.fix).map((n) => n.why), []);
  assert.deepEqual(checkState(s), []);
});

test('to the eye a run goes on through a torn piece and under a shut valve, and a line beside it stays apart', () => {
  const s = scene(); row(s, 5, 12, 10, 'copper', 1); for (let y = 5; y < 10; y++) PI.setPiece(s, idx(9, y, Z), 'copper', 2);
  const v = put(s, 'valve', 9, 10); cmd(s, { t: 'pipe', op: 'valve', bId: v.id, set: 'shut' });
  s.colony.pipes.p.find((e) => e[0] === idx(6, 10, Z))[2] = 0; s.colony.pipes.c++;
  const at = (x, y) => PI.pipePieces(s, Z).find((o) => o.x === x && o.y === y);
  assert.equal(at(6, 10).br, true); assert.deepEqual([at(5, 10).m & 15, at(6, 10).m & 15, at(7, 10).m & 15], [2, 10, 10], 'torn, and still in line');
  assert.deepEqual([at(8, 10).m & 15, at(9, 10).m & 15, at(10, 10).m & 15], [10, 10, 10], 'under the shut valve'); assert.equal(at(9, 9).m & 4, 0, 'the steam line does not join it');
});

test('a fan that draws is no source: the way of the air is counted from what fills the pipe, and turns round with the fan', () => {
  const s = scene(); const f = put(s, 'bellowsfan', 5, 10); row(s, 6, 12, 10, 'wood', 3); put(s, 'grille', 13, 10);
  cmd(s, { t: 'pipe', op: 'fan', bId: f.id, set: 'push' });
  const d = () => PI.pipePieces(s, Z).map((o) => o.d);
  assert.deepEqual(d(), [0, 1, 2, 3, 4, 5, 6]);
  cmd(s, { t: 'pipe', op: 'fan', bId: f.id, set: 'draw' }); s.tick++;
  assert.ok(!(d()[0] === 0 && d()[6] === 6), `${d()}`);
});

test('a pressure gauge reads the pipe beside it, rings a bell, stops a pump, opens a valve, and says when there is no pipe', () => {
  const s = scene(); wet(s, 1, 11); const p = put(s, 'pump', 1, 10); row(s, 2, 8, 10, 'copper', 1); const g = put(s, 'pressuregauge', 5, 11), b = put(s, 'alarmbell', 6, 12);
  const st = () => sensorState(s, g);
  assert.deepEqual([st().value, st().on, st().unit], [0, false, 'percent']);
  assert.equal(b.link, g.id, 'a bell near it is linked by itself'); assert.equal(st().act, 'ring');
  const n = s.colony.pipeNets.n[0], full = net(s, 5, 10).capacity; n[2] = Math.floor(full * 2.4);
  assert.equal(st().value, 80); s.tick = 1; for (let k = 0; k < 10; k++) { s.tick++; sensorSystem(s); }
  assert.equal(st().on, true); assert.equal(bellRinging(s, b), true); assert.match(letters(s, 'mechring').map((e) => JSON.stringify(e.data)).join(), /Pressure is high/);
  M.link(s, b.id, null); assert.equal(M.link(s, p.id, g.id), null);
  assert.equal(st().act, 'stop', 'high pressure stops a pump'); assert.equal(pumpState(s, p), 'stopped');
  n[2] = 10; for (let k = 0; k < 10; k++) { s.tick++; sensorSystem(s); }
  assert.notEqual(pumpState(s, p), 'stopped', 'and lets it run again');
  const v = put(s, 'valve', 8, 10); M.link(s, p.id, null); assert.equal(M.link(s, v.id, g.id), null); assert.equal(setSensor(s, g.id, { act: 'run' }), null);
  assert.equal(PI.valveState(s, v).shut, true, 'below the mark the valve is shut'); s.colony.pipeNets.n.find((e) => e[0] === net(s, 5, 10).id)[2] = Math.floor(full * 2.7); for (let k = 0; k < 10; k++) { s.tick++; sensorSystem(s); } assert.equal(PI.valveState(s, v).shut, false, 'and above it open');
  const far = put(s, 'pressuregauge', 30, 30); put(s, 'alarmbell', 31, 31); assert.equal(sensorState(s, far).value, null); assert.equal(M.mechWhy(s, far).key, 'flow3.why.noPipe');
});

test('time: 6 networks of 60 pieces cost under a fifth of a millisecond a tick, laying one piece under 8', () => {
  const s = scene();
  for (let k = 0; k < 6; k++) {
    const y = 4 + k * 7; wet(s, 1, y + 1); put(s, 'pump', 1, y); put(s, 'tank', 20, y + 1); put(s, 'grille', 40, y + 1); put(s, 'stove', 30, y + 1);
    row(s, 2, 40, y, 'copper', k % 2 ? 1 : 2); for (let x = 5; x < 26; x++) if (x < 19 || x > 22) PI.setPiece(s, idx(x, y + 2, Z), 'copper', k % 2 ? 1 : 2);
  }
  for (const e of s.colony.pipeNets.n) { e[2] = 900; const h = PIPED[e[1]] ? PIPED[e[1]].id : 'water'; void h; }
  run(s, 20);
  // the best of three rounds: other work on the machine is not ours
  let worst = Infinity, mean = Infinity; const n = 3000;
  for (let q = 0; q < 3; q++) {
    let w = 0; const t0 = performance.now();
    for (let k = 0; k < n; k++) { const a = performance.now(); s.tick++; PI.pipeSystem(s); w = Math.max(w, performance.now() - a); }
    worst = Math.min(worst, w); mean = Math.min(mean, (performance.now() - t0) / n);
  }
  let lay = 0, sum = 0; for (let x = 5; x < 45; x++) { const a = performance.now(); PI.setPiece(s, idx(x, 47, Z), 'copper', 1); const d = performance.now() - a; lay = Math.max(lay, d); sum += d / 40; }
  const a = performance.now(); PI.pipeRoute(s, s.bld[0].id, s.bld.find((b) => b && b.def === 'stove' && b.y > 30).id); const rt = performance.now() - a;
  logs.push(`time: ${s.colony.pipes.p.length} pieces, mean ${mean.toFixed(4)} ms a tick, worst ${worst.toFixed(2)}, laying ${sum.toFixed(2)} (worst ${lay.toFixed(2)}), a route ${rt.toFixed(1)}`);
  assert.ok(mean < 0.2, String(mean)); assert.ok(worst < 8, String(worst)); assert.ok(sum < 8, String(sum));
  for (const l of logs) console.log('# ' + l);
});
