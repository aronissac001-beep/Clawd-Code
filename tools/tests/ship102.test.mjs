// v0.10.2 ship test: air, water and steam end to end, in real holds, by the commands the screen sends.
//   node --test tools/tests/ship102.test.mjs
// Oracle: (a) a first-year hold with no iron builds a hand pump, a wooden pipe, a tank and a tap at the cooking fire from wood and stone,
// and somebody works the pump though the hauling never ends (by hand, and by a treadwheel); (b) a forge room with no way out
// turns smoky, says so and why, and the ready-made fan and pipe clear it; (c) a boiler nobody minds climbs past the safe part,
// a letter comes, a relief valve saves it, and without one the pipe bursts, hurts and spills but lights nothing; (d) a sealed
// mine with firedamp warns hours before harm; (e) each saved half way and loaded goes on to the same hash; (f) over 20 days
// every unit of air and water is accounted for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash, checkState } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as FLAGS from '../../js/game/core/flags.js';
import { def } from '../../js/game/core/content.js';
import { idx, TER, W, PLANE, ctrW } from '../../js/game/core/grid.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { grantTech } from '../../js/game/colony/research.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { mineTile, setTerrain, passable } from '../../js/game/world/terrain.js';
import { revealAround } from '../../js/game/world/fog.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { END } from '../../js/game/work/jobs.js';
import { endJob } from '../../js/game/work/reserve.js';
import * as M from '../../js/game/world/mechanisms.js';
import * as PI from '../../js/game/world/pipes.js';
import * as PW from '../../js/game/world/power.js';
import * as G from '../../js/game/world/gas.js';
import { crewWhy } from '../../js/game/work/givers/duty.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { PIPE, PIPE_MAT, AIR3 } from '../../js/data/flow3.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { DECK } from '../../js/ui/intros.js';
import * as F from '../../js/ui/flowui.js';
import * as MU from '../../js/ui/mechui.js';

const hold = (seed) => { installSim({ stage: '2', reset: true, checks: true }); const s = foundColony({ seed, name: 'Ship Hold', d: 20 }); for (const id of ['carpentry', 'simplemachines']) grantTech(s, id); tick(s); return s; };
const clone = async (s) => { forgetPristine(); const b = await loadBlob(await saveBlob(s)); assert.equal(stateHash(b), stateHash(s), 'as saved'); return b; };
let post = [];   // [letter, day] of the first of the two
const play = (s, n, until = null) => { let k = 0; for (; k < n && !(until && until()); k++) { s.rt.events.length = 0; tick(s); for (const e of s.rt.events) if (e.name === 'letter') post.push({ ...e.data, tick: s.tick }); } return k; };
/** The same ticks for both, checked as they go. */
const both = (a, b, n, until = null) => { let k = 0; for (; k < n && !(until && until()); k++) { play(a, 1); b.rt.events.length = 0; tick(b); if (k % 200 === 0) assert.equal(stateHash(b), stateHash(a), `tick ${a.tick}`); } assert.equal(stateHash(b), stateHash(a)); return k; };
const send = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.reason}`); return r; };
const plan = (s, d, x, y, z, rot = 0) => s.bld[send(s, { t: 'place', def: d, x, y, z, rot }).id];
const build = (s, d, x, y, z, rot = 0) => { const b = plan(s, d, x, y, z, rot); completeBuilding(s, b); return b; };
const finish = (s) => { for (const b of s.bld.slice()) if (b && b.st !== 'done') completeBuilding(s, b); };
const connect = (s, a, b, mat) => { const r = send(s, { t: 'pipe', op: 'route', from: a.id, to: b.id, ...(mat ? { mat } : {}) }); for (const id of r.ids) completeBuilding(s, s.bld[id]); return r; };
function site(s, w, h, z, ok) { const [cx, cy] = holdCentre(s); for (let r = 2; r < 48; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { if (x < 3 || y < 3 || x + w > W - 3 || y + h > W - 3 || Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue; let f = true; for (let v = 0; v < h && f; v++) for (let u = 0; u < w && f; u++) f = ok(x + u, y + v, z); if (f) return [x, y]; } return null; }
const openFloor = (s) => (x, y, z) => passable(s, idx(x, y, z)) && s.rt.occ[idx(x, y, z)] < 0 && s.rt.region[idx(x, y, z)] !== 0;
const spring = (s, x, y, z) => { mineTile(s, idx(x, y, z - 1)); setFluid(s, idx(x, y, z - 1), FL.SOURCE | 7); };
const iron = (s) => s.items.reduce((n, it) => n + (it && it.k === 'ingot' ? it.n : 0), 0);
const booksOk = (s, what) => { for (const [k, v] of Object.entries(G.gasBalance(s))) assert.equal(v.sum, v.want, `${what}: ${k}`); for (const h of ['water', 'steam', 'air']) { const l = PI.ledger(s, h); assert.equal(l.in, l.out + l.used + l.lost + l.held, `${what}: piped ${h}`); } };
/** The shell's context, as far as a setup needs it (it works on level z). */
function shell(s, z) {
  const c = { s, deep: true, ui: { tool: null, sel: null }, said: [], z: () => z, setLevel() {}, toast: (x) => c.said.push(x), refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, closePeek() {}, endTool() { c.ui.tool = null; }, select: (q) => { c.ui.sel = q; }, overlays: { current: () => null, set() {} },
    startTool: (q) => (c.ui.tool = { ...q }), send: (cmd, ok, quiet, then) => { const r = send(s, cmd); if (ok) c.said.push(ok); if (then) then(r); return r; } };
  return c;
}
/** A hauling job that never ends: stones all over the yard and a stockpile that wants them (what a small busy hold is like). */
function busy(s, x, y, z) {
  send(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x + 8, y0: y + 6, x1: x + 13, y1: y + 8, z } });
  let n = 0; const [cx, cy] = holdCentre(s);
  for (let r = 6; r < 40 && n < 260; r++) for (let v = -r; v <= r && n < 260; v++) for (let u = -r; u <= r && n < 260; u += Math.abs(v) === r ? 1 : 2 * r) { const i = idx(cx + u, cy + v, z); if (cx + u > 2 && cy + v > 2 && cx + u < W - 3 && cy + v < W - 3 && openFloor(s)(cx + u, cy + v, z) && (u + v) % 3 === 0) { if (spawnItem(s, 'block', 'granite', 0, 5, cx + u, cy + v, { z })) n++; void i; } }
}

test('(a) first year, no iron: people build a pump, a wooden pipe, a tank and a tap at the cooking fire, and the pump is worked though the hauling never ends', async () => {
  const s = hold('SHIP102-a'), z = holdCentre(s)[2], at = site(s, 15, 10, z, openFloor(s)); assert.ok(at);
  const [x, y] = at, c = shell(s, z), iron0 = iron(s);
  spring(s, x + 2, y + 2, z);
  for (let k = 0; k < 4; k++) spawnItem(s, 'wood', null, 0, 60, x + 4 + k, y + 5, { z }); for (let k = 0; k < 3; k++) spawnItem(s, 'block', 'granite', 0, 50, x + 9 + k, y + 5, { z });
  const tl = F.startFlowSetup(c, 'water'); assert.ok(tl, c.said.join());
  tl.tap({ x: x + 5, y: y + 2 }); assert.match(c.said.pop(), /No water there/);
  tl.tap({ x: x + 2, y: y + 2 }); tl.tap({ x: x + 8, y: y + 2 }); assert.match(tl.hintText(), /^Water: \d+ pipes/); tl.done();
  const p = s.bld.find((b) => b && b.def === 'pump'), t = s.bld.find((b) => b && b.def === 'tank'), k0 = plan(s, 'campfire', x + 11, y + 2, z);
  send(s, { t: 'pipe', op: 'route', from: t.id, to: k0.id });
  busy(s, x, y, z);
  play(s, 4 * TICKS_PER_DAY, () => s.bld.every((b) => !b || b.st === 'done'));
  assert.deepEqual(s.bld.filter((b) => b && b.st !== 'done').map((b) => [b.def, b.need, b.got, b.mat]), [], 'all built'); const built = s.tick;
  assert.ok(PI.pipeNets(s)[0].mat === 'wood' || s.colony.pipes.p.every((e) => PI.pipeAt(s, e[0]).mat === 'wood'), 'of wood');
  const b = await clone(s);
  both(s, b, TICKS_PER_DAY / 2, () => PI.ledger(s, 'water').held >= 300);
  assert.ok(PI.ledger(s, 'water').held >= 300, `the tank fills: ${JSON.stringify(PI.ledger(s, 'water'))}`);
  assert.ok(s.tick - built < TICKS_PER_DAY / 2, 'within half a day of being built');
  assert.equal(M.mechWhy(s, k0), null, 'the kitchen has its water'); assert.equal(PI.benchWatered(s, k0), true);
  // three days on: it never runs dry, and the pipe is topped up between the hauls
  let low = 0, n = 0, at0 = 0; play(s, 3 * TICKS_PER_DAY, () => { for (const q of s.col) if (q.job && q.job.type === 'pump') at0++; if (s.tick % TICKS_PER_HOUR === 0) { n++; if (PI.ledger(s, 'water').held < 100) low++; } return false; });
  assert.ok(at0 < 3 * TICKS_PER_DAY / 4, `the pump takes ${(at0 / 432).toFixed(1)} percent of one person`);
  assert.equal(low, 0, `${low} of ${n} hours nearly dry`); assert.ok(s.col.every((q) => !q.hp.dead));
  assert.equal(iron(s), iron0, 'not one ingot'); booksOk(s, 'a'); assert.deepEqual(checkState(s), []);
});

test('(a2) the same by treadwheel; with nobody to haul the card says so and offers the work grid', () => {
  const s = hold('SHIP102-a2'), z = holdCentre(s)[2], [x, y] = site(s, 15, 10, z, openFloor(s));
  spring(s, x + 6, y + 2, z);
  const tw = build(s, 'treadwheel', x + 2, y + 2, z); build(s, 'axle', x + 4, y + 2, z, 1); build(s, 'axle', x + 5, y + 2, z, 1);
  const p = build(s, 'pump', x + 6, y + 2, z, 1), t = build(s, 'tank', x + 10, y + 2, z); connect(s, p, t);
  busy(s, x, y, z);
  const HAUL = WORK_IDS.indexOf('haul'), was = s.col.map((c) => c.prio[HAUL]);
  for (const c of s.col) send(s, { t: 'prio', colId: c.id, work: 'haul', p: 0 });
  play(s, 3000); const q = MU.whyOf(shell(s, z), tw);
  assert.equal(M.mechState(s, tw.id), 0); assert.equal(crewWhy(s, tw).x, 'noHauler'); assert.equal(q.text, 'Nobody hauls, so nobody works it.'); assert.equal(q.fix.label, 'Set the work');
  assert.equal(PI.ledger(s, 'water').in, 0);
  s.col.forEach((c, k) => send(s, { t: 'prio', colId: c.id, work: 'haul', p: was[k] || 3 }));
  play(s, TICKS_PER_DAY, () => M.mechState(s, tw.id) === 1 || PI.ledger(s, 'water').in > 0);
  assert.ok(s.tick < 2 * TICKS_PER_DAY); let dry = 0;
  play(s, 2 * TICKS_PER_DAY, () => PI.ledger(s, 'water').held >= 300); assert.ok(PI.ledger(s, 'water').held >= 300, JSON.stringify(PI.ledger(s, 'water')));
  play(s, 2 * TICKS_PER_DAY, () => { if (s.tick % TICKS_PER_HOUR === 0 && PI.ledger(s, 'water').held < 100) dry++; return false; });
  assert.equal(dry, 0); booksOk(s, 'a2'); assert.deepEqual(checkState(s), []);
});

/** A forge room under the ground with a door, a passage and a stair up to the open: { room, z, fg, out }. */
function forgeRoom(s) {
  const z0 = holdCentre(s)[2], z = z0 - 1, rock = (x, y) => s.L.terrain[idx(x, y, z)] === TER.ROCK && passable(s, idx(x, y, z0)) && s.rt.occ[idx(x, y, z0)] < 0 && !s.L.plant[idx(x, y, z0)];
  const at = site(s, 14, 8, z, rock); assert.ok(at, 'rock for a forge room');
  const [x, y] = at;
  for (let v = 1; v <= 5; v++) for (let u = 1; u <= 6; u++) mineTile(s, idx(x + u, y + v, z));
  for (let u = 7; u <= 11; u++) mineTile(s, idx(x + u, y + 3, z)); mineTile(s, idx(x + 10, y + 4, z));
  setTerrain(s, idx(x + 12, y + 3, z), TER.STAIR_U); setTerrain(s, idx(x + 12, y + 3, z0), TER.STAIR_D);
  for (const u of [3, 9]) revealAround(s, idx(x + u, y + 3, z), 7);
  tick(s); build(s, 'door', x + 7, y + 3, z);
  const fg = build(s, 'forge', x + 1, y + 1, z); fg.fuel = 100000;
  return { x, y, z, fg, i: idx(x + 3, y + 3, z), out: { x: x + 10, y: y + 4 } };
}

test('(b) a forge room with no chimney turns smoky and says so; the ready-made fan, grille and pipe clear it', async () => {
  const s = hold('SHIP102-b'); for (const id of ['mechanisms', 'smithing', 'axles', 'bloomery']) grantTech(s, id);
  const r = forgeRoom(s), c = shell(s, r.z), air = () => G.gasAt(s, r.i);
  const n0 = play(s, TICKS_PER_DAY, () => air().level === 'smoky'); assert.equal(air().level, 'smoky', JSON.stringify(air())); assert.ok(n0 >= 60);
  const node = G.gasNode(s, G.nodeOf(s, r.i)); assert.equal(node.made[0][0], 'forge'); assert.equal(node.fix, 'chimney');
  const v = F.airView(s, r.i); assert.match(JSON.stringify(v), /[Ss]mok/); assert.match(JSON.stringify(v), /[Cc]himney/);
  const b = await clone(s); both(s, b, 1500);
  const worst = air().smoke;
  const tl = F.startFlowSetup(c, 'smoke'); assert.ok(tl, c.said.join());
  tl.tap({ x: r.x + 4, y: r.y + 2 }); tl.tap(r.out); assert.ok(tl.pending, c.said.join(' / ')); tl.done(); finish(s);
  const d = await clone(s);
  both(s, d, TICKS_PER_DAY, () => air().level === 'fresh' && air().smoke < worst / 4);
  assert.equal(air().level, 'fresh', JSON.stringify(air()));
  play(s, TICKS_PER_DAY); assert.equal(air().level, 'fresh', 'and it stays clear with the forge lit'); assert.ok(r.fg.fuel > 0 && !G.gasRec(s).out.includes(r.fg.id));
  assert.ok(s.col.every((q) => !q.hp.dead)); booksOk(s, 'b'); assert.deepEqual(checkState(s), []);
});

/** A boiler, an engine and their pipe in the yard, a full tank of water; nobody hauls, so nobody minds the fire. */
function steamYard(seed, valve) {
  const s = hold(seed), z = holdCentre(s)[2]; for (const id of ['mechanisms', 'waterworks', 'axles', 'steam', 'smithing', 'bloomery', 'sawmill']) grantTech(s, id);
  const [x, y] = site(s, 16, 8, z, openFloor(s)), c = shell(s, z);
  spring(s, x + 2, y + 4, z);
  const p = build(s, 'pump', x + 2, y + 4, z), tl = F.startFlowSetup(c, 'steam'); assert.ok(tl, c.said.join());
  tl.tap({ x: x + 4, y: y + 1 }); tl.tap({ x: x + 11, y: y + 1 }); assert.ok(tl.pending, c.said.join(' / ')); tl.done();
  const vv = s.bld.find((b) => b && b.def === 'valve'); assert.ok(vv, 'the setup brings its relief valve');
  finish(s);
  const b = s.bld.find((q) => q && q.def === 'boiler'), e = s.bld.find((q) => q && q.def === 'steamengine');
  if (!valve) { send(s, { t: 'deconstruct', ids: [vv.id] }); play(s, TICKS_PER_DAY, () => !s.bld[vv.id]); assert.ok(!s.bld[vv.id], 'taken out'); }
  const lv = build(s, 'lever', x + 9, y + 5, z), gb = build(s, 'gearbox', e.x + 2, e.y, z), saw = build(s, 'powersaw', e.x + 3, e.y, z); send(s, { t: 'link', bId: e.id, to: lv.id });
  connect(s, p, b, 'copper'); PW.boilerFeed(s, b, 'wood', 48);
  return { s, x, y, z, b, e, lv, vv, gb, saw };
}
const fires = (s) => s.colony.world.fire.length;
const heat = (s, b) => PI.boilerStrain(s, b);

test('(c) a boiler drives an engine; left alone with the engine stopped its pressure climbs, a letter comes, and the relief valve saves it', async () => {
  const { s, b, e, lv, saw } = steamYard('SHIP102-c', true);
  play(s, TICKS_PER_DAY, () => PI.enginePct(s, e) >= 60); assert.ok(PI.enginePct(s, e) >= 60, JSON.stringify([M.mechWhy(s, e), M.mechWhy(s, b), PI.pipeNets(s)]));
  assert.ok(PW.netOf(s, saw).share > 0, 'the saw turns');
  for (const c of s.col) send(s, { t: 'prio', colId: c.id, work: 'haul', p: 0 });
  send(s, { t: 'lever', bId: lv.id, mode: 1 });   // barred: the engine stands, the fire does not
  play(s, 6 * TICKS_PER_HOUR);
  const o = await clone(s); post = [];
  let top = 0, blew = false; both(s, o, 2 * TICKS_PER_DAY, () => { const v = PI.valveState(s, s.bld.find((q) => q && q.def === 'valve')); top = Math.max(top, heat(s, b)); blew = blew || !!v.blow; return false; });
  assert.ok(blew, `the valve blew off (top ${top})`); assert.ok(top < 100, `it never reaches the limit: ${top}`);
  assert.equal(post.filter((l) => l.inc === 'pipeburst').length, 0); assert.ok(s.colony.pipes.p.every((q) => q[2] > 60), 'the pipe is whole');
  assert.equal(fires(s), 0); booksOk(s, 'c'); assert.deepEqual(checkState(s), []);
});

test('(c2) without the valve the letter comes first, then the pipe bursts: it hurts who stands by and spills, and lights nothing', async () => {
  const { s, z, b, e, lv } = steamYard('SHIP102-c', false);
  play(s, TICKS_PER_DAY, () => PI.enginePct(s, e) >= 60);
  for (const c of s.col) send(s, { t: 'prio', colId: c.id, work: 'haul', p: 0 });
  send(s, { t: 'lever', bId: lv.id, mode: 1 }); post = [];
  const got = (inc) => post.find((l) => l.inc === inc);
  play(s, 4 * TICKS_PER_DAY, () => got('pipehot')); assert.ok(got('pipehot'), `a warning: ${heat(s, b)}`);
  { const q = await clone(s), w = () => M.mechWhy(q, q.bld[b.id]), c = { t: 'pipe', op: 'relief', bId: b.id }; assert.equal(w().fix, 'relief'); send(q, c); assert.equal(w().key, 'flow3.why.hotDue'); assert.ok(!applyCommand(q, c).ok, 'one valve is enough'); assert.match(got('pipehot').text, /by the boiler/); }
  const o = await clone(s), pipes = s.colony.pipes.p.map((q) => q[0]).filter((i) => ((i / PLANE) | 0) === z);
  const wounds = () => s.col.reduce((n, q) => n + q.hp.wounds.length, 0), hurt0 = wounds();
  both(s, o, 2 * TICKS_PER_DAY, () => { for (const q of [s, o]) for (const [j, m] of q.col.entries()) { const i = pipes[(j * 2) % pipes.length] + W; if (m.hp.dead || !passable(q, i)) continue; if (m.job) endJob(q, m, END.INTERRUPT); m.path = null; m.x = ctrW(i % W); m.y = ctrW(((i % PLANE) / W) | 0); m.z = z; } return !!got('pipeburst'); });
  assert.ok(got('pipeburst'), `it burst: ${heat(s, b)}`); assert.ok(got('pipeburst').tick - got('pipehot').tick >= TICKS_PER_HOUR, 'with an hour or more to act');
  assert.ok(s.colony.pipes.p.some((q) => q[2] <= 0), 'one piece is torn');
  assert.ok(wounds() > hurt0, 'who stood by it is hurt'); assert.ok(s.col.every((q) => !q.hp.dead), 'nobody dies of it');
  assert.equal(fires(s), 0, 'and nothing burns'); both(s, o, 1200); assert.equal(fires(s), 0);
  assert.equal(M.mechWhy(s, b)?.fix ?? 'mend', 'mend'); booksOk(s, 'c2'); assert.deepEqual(checkState(s), []);
});

test('(d) a sealed mine with firedamp: the hold is told hours before a flame could set it off', async () => {
  const s = hold('SHIP102-d'), z = holdCentre(s)[2] - 2, rock = (x, y) => s.L.terrain[idx(x, y, z)] === TER.ROCK, [x, y] = site(s, 8, 6, z, rock);
  for (let v = 1; v <= 4; v++) for (let u = 1; u <= 6; u++) mineTile(s, idx(x + u, y + v, z)); revealAround(s, idx(x + 3, y + 2, z), 5);
  play(s, 60); G.gasRec(s).pk.push([idx(x + 1, y + 1, z), s.tick + TICKS_PER_DAY]); G.gasRec(s).pk.sort((p, q) => p[0] - q[0]); post = [];
  const i = idx(x + 3, y + 2, z); play(s, TICKS_PER_DAY, () => post.length > 0);
  const l = post.find((q) => /[Ff]iredamp/.test(q.title)); assert.ok(l, JSON.stringify(post.map((q) => q.title))); assert.notEqual(G.gasAt(s, i).level, 'explosive', 'not yet'); assert.match(l.text, /lantern/); assert.equal(l.kind, 'incident', 'it waits until it is read');
  { const v = F.airView(s, i); assert.equal(v.word, 'Firedamp', 'the card says so from the letter on'); assert.equal(v.fix.id, 'vent'); }
  const o = await clone(s), t0 = s.tick; both(s, o, TICKS_PER_DAY, () => G.gasAt(s, i).level === 'explosive');
  assert.equal(G.gasAt(s, i).level, 'explosive'); assert.ok(s.tick - t0 >= 2 * TICKS_PER_HOUR, `${((s.tick - t0) / 600).toFixed(1)} h of warning`);
  const v = F.airView(s, i); assert.match(JSON.stringify(v), /[Ff]iredamp|flame/); assert.equal(fires(s), 0); booksOk(s, 'd'); assert.deepEqual(checkState(s), []);
});

test('(f) twenty days of a hold with all of it: every unit of air, smoke, water and steam is accounted for, and nobody is hurt by it', () => {
  const s = hold('SHIP102-f'), z = holdCentre(s)[2]; s.st.v = 2;   // as in every real game: no night horde (three Husks came for this hold, and with its stokers dead a pipe burst)
  for (const id of ['mechanisms', 'waterworks', 'axles', 'steam', 'smithing', 'bloomery', 'sawmill']) grantTech(s, id); grantTech(s, 'cooking');
  const r = forgeRoom(s), g = build(s, 'grille', r.x + 4, r.y + 2, r.z), f = build(s, 'bellowsfan', r.out.x, r.out.y, r.z); connect(s, g, f);
  const [x, y] = site(s, 16, 10, z, openFloor(s)); spring(s, x + 2, y + 2, z);
  const p = build(s, 'pump', x + 2, y + 2, z), t = build(s, 'tank', x + 7, y + 2, z), st = build(s, 'stove', x + 11, y + 2, z), b = build(s, 'boiler', x + 2, y + 6, z), e = build(s, 'steamengine', x + 9, y + 6, z), rad = build(s, 'radiator', x + 12, y + 8, z);
  connect(s, p, t); connect(s, t, st); connect(s, p, b, 'copper'); connect(s, b, e, 'copper'); connect(s, b, rad, 'copper');
  for (let k = 0; k < 6; k++) spawnItem(s, 'wood', null, 0, 60, x + 4 + k, y + 9, { z }); for (let k = 0; k < 8; k++) spawnItem(s, 'meal', null, 1, 50, x + 4 + k, y + 4, { z });
  post = []; let days = 0;
  for (; days < 20; days++) { play(s, TICKS_PER_DAY); booksOk(s, `day ${days + 1}`); }
  const w = PI.ledger(s, 'water'), v = PI.ledger(s, 'steam'), a = PI.ledger(s, 'air');
  assert.ok(w.in > 1000 && v.in > 1000 && a.in > 1000, JSON.stringify([w, v, a]));
  assert.equal(post.filter((l) => l.inc === 'pipeburst').length, 0); assert.ok(s.col.every((c) => !c.hp.dead || !/air|steam|burst|gas/.test(String(c.hp.cause || ''))));
  assert.deepEqual(checkState(s), []);
});

test('FLOW3 ships on, its switches are gone, and the Guide\'s numbers are the data\'s', () => {
  assert.equal(FLAGS.FLOW3, true); assert.equal(FLAGS.setFlow3, undefined); assert.equal(FLAGS.flow3On, undefined);
  const at = (id) => GUIDE.articles.find((a) => a.id === id);
  for (const id of ['rule.air2', 'rule.pipes', 'rule.steam']) { assert.ok(at(id), id); for (const k of at(id).see || []) assert.ok(k.startsWith('structure.') ? def('structure', k.slice(10)) : at(k), `${id} -> ${k}`); }
  for (const d of ['pump', 'pipe', 'tank', 'grille']) { const x = def('structure', d); assert.ok(!Object.keys(x.cost || {}).some((k) => k.startsWith('ingot')), `${d} needs no iron`); }
  assert.ok(PIPE.warnPct < 100 && PIPE.valveAt < 100 && PIPE_MAT.wood.limit < PIPE_MAT.copper.limit && PIPE_MAT.copper.limit < PIPE_MAT.iron.limit); assert.ok(AIR3.leave < 400);
});

test('What is new: four cards of v0.10.2', () => {
  const set = DECK.filter((c) => c.set === 'v0102').map((c) => c.id);
  assert.deepEqual(set, ['water102', 'air102', 'steam102', 'older102']);
  for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
});

const FX = new URL('../fixtures/v15-w13-flow.json', import.meta.url);
test('W13-SHIP fixture v15-w13-flow: a real v0.10.2 hold with air, water and steam at work loads and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const j = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2' }); forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v15-w13-flow.ecsave', import.meta.url))));
  assert.equal(stateHash(s), j.hashAtSave);
  assert.ok(PI.pipeNets(s).length >= 2, 'pipes'); assert.ok(G.gasRec(s).n.length > 0, 'air'); booksOk(s, 'as saved');
  for (let k = 0; k < 600; k++) tick(s);
  booksOk(s, 'an hour on'); assert.deepEqual(checkState(s), []);
  const b = await clone(s); assert.equal(stateHash(b), stateHash(s));
});
