// v0.11.0 ship test: the modern age end to end, in real holds, by the commands the screen sends.
//   node --test tools/tests/ship110.test.mjs
// Oracle: (a) a steam engine turns a dynamo, two machines are wired by two taps each and a saw runs by its motor with no shaft;
// (b) a cold store keeps food through ten days of high summer on a canister the hold's own people made at the Alchemist's bench
// and carried to the chiller, while the same food outside turns; (c) a lamp-lit room underground yields in midwinter, sown and cut
// by people; (d) a ready-made rule holds, and "Gas the corridor" puts raiders to sleep and never fires with one of ours inside;
// (e) an arc tower helps in a raid and stops without current; (f) short of supply the breaker goes, says so once, one tap sets it and
// nothing burns; (g) each of them saved half way and loaded goes on to the same hash. Then: every machine with every load, every
// thing a desk can ask with every thing it can do, how a hold learns all of it by doing, and what a young hold is shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash, checkState } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as FLAGS from '../../js/game/core/flags.js';
import { all, def, structDef } from '../../js/game/core/content.js';
import { idx, TER, W, PLANE, ctrW, tileOfW } from '../../js/game/core/grid.js';
import { WORK_IDS, newFoe, newRaid } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR as HOUR, TICKS_PER_DAY as DAY } from '../../js/game/core/time.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { mineTile, setTerrain, passable } from '../../js/game/world/terrain.js';
import { revealAround } from '../../js/game/world/fog.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import { spawn } from '../../js/game/work/items.js';
import { END } from '../../js/game/work/jobs.js';
import { endJob } from '../../js/game/work/reserve.js';
import { fireCount } from '../../js/game/world/fire.js';
import { stoneId } from '../../js/game/world/defs.js';
import { heldMix } from '../../js/game/threat/mixstate.js';
import * as PI from '../../js/game/world/pipes.js';
import * as PW from '../../js/game/world/power.js';
import * as C from '../../js/game/world/current.js';
import * as CL from '../../js/game/world/climate.js';
import * as CT from '../../js/game/world/control.js';
import * as CH from '../../js/game/colony/chemistry.js';
import * as MIX from '../../js/game/colony/alchemy.js';
import * as ARC from '../../js/game/defence/arctower.js';
import * as KNOW from '../../js/data/knowsources.js';
import * as U from '../../js/ui/modernui.js';
import { startFlowSetup } from '../../js/ui/flowui.js';
import { ELECTRIC } from '../../js/data/modern.js';
import { ACTS, CTL } from '../../js/data/control.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { DECK } from '../../js/ui/intros.js';

const SEASON = 10 * DAY, COOL = 'water+ingot.copper', SLEEP = 'spirit+dimroot';
/** A hold of today with every technology, no story of its own, `season` 0 to 3. */
function hold(seed, season = 0, techs = 'all') {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Ship Hold', d: 20 });
  if (season) s.tick += season * SEASON;
  s.st.queue.length = 0;
  for (const t of all('tech')) if (techs === 'all' || techs.includes(t.id)) grantTech(s, t.id);
  if (s.L.fog) s.L.fog.fill(255);
  MIX.alchHour(s); tick(s);
  return s;
}
const clone = async (s) => { forgetPristine(); return loadBlob(await saveBlob(s)); };
let post = [];
const calm = (s) => { if (s.tick % HOUR === 0) s.st.queue.length = 0; };
/** n ticks of a hold where nobody goes hungry or tired and nothing comes from outside. */
const play = (s, n, until = null, each = null) => { let k = 0; for (; k < n && !(until && until()); k++) { calm(s); for (const c of s.col) c.need.fill(9000); if (each) each(s); s.rt.events.length = 0; tick(s); for (const e of s.rt.events) if (e.name === 'letter') post.push({ ...e.data, tick: s.tick }); } return k; };
/** The same ticks for both, checked as they go. */
const both = (a, b, n, until = null, each = null) => { let k = 0; for (; k < n && !(until && until()); k++) { play(a, 1, null, each); calm(b); for (const c of b.col) c.need.fill(9000); if (each) each(b); b.rt.events.length = 0; tick(b); if (k % 300 === 0) assert.equal(stateHash(b), stateHash(a), `tick ${a.tick}`); } assert.equal(stateHash(b), stateHash(a), 'the same in the end'); return k; };
const send = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.reason}`); return r; };
const build = (s, d, x, y, z, rot = 0) => { const b = s.bld[send(s, { t: 'place', def: d, x, y, z, rot }).id]; completeBuilding(s, b); return b; };
const finish = (s) => { for (const b of s.bld.slice()) if (b && b.st !== 'done') completeBuilding(s, b); };
function site(s, w, h, z, ok) { const [cx, cy] = holdCentre(s); for (let r = 2; r < 50; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { if (x < 3 || y < 3 || x + w > W - 3 || y + h > W - 3 || Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue; let good = true; for (let v = 0; v < h && good; v++) for (let u = 0; u < w && good; u++) good = ok(x + u, y + v, z); if (good) return [x, y]; } return null; }
const openFloor = (s) => (x, y, z) => passable(s, idx(x, y, z)) && s.rt.occ[idx(x, y, z)] < 0 && s.rt.region[idx(x, y, z)] !== 0 && !s.L.plant[idx(x, y, z)];
/** The nearest open ground w x h with no building, its trees and bushes cleared. */
function yard(s, w, h) {
  const z = holdCentre(s)[2], soil = (x, y) => { const i = idx(x, y, z), t = s.L.terrain[i]; return t !== TER.WATER && t !== TER.DEEP && t !== TER.AIR && s.L.terrain[i + PLANE] === TER.AIR && !(s.L.fluid && s.L.fluid[i] & 7) && s.rt.occ[i] < 0 && !s.L.zone[i]; }, at = site(s, w, h, z, soil);
  assert.ok(at, `open ground of ${w} x ${h}`);
  for (let y = at[1]; y < at[1] + h; y++) for (let x = at[0]; x < at[0] + w; x++) { const i = idx(x, y, z); s.L.plant[i] = 0; if (s.L.growth) s.L.growth[i] = 0; setTerrain(s, i, TER.DIRT); }
  play(s, 2);
  return at;
}
/** The shell's context, as far as a tool or a setup needs it (it works on level z). */
function shell(s, z) {
  const c = { s, deep: true, ui: { tool: null, sel: null }, cam: { zoom: 1 }, said: [], z: () => z, setLevel() {}, toast: (x) => c.said.push(x), refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, closePeek() {}, refreshPeek() {}, endTool() { c.ui.tool = null; }, select: (q) => { c.ui.sel = q; }, openSheet() {}, closeSheet() {},
    startTool: (q) => (c.ui.tool = { ...q }), send: (cmd, ok, quiet, then) => { const r = applyCommand(s, cmd); if (!r.ok) c.said.push(r.reason); else if (ok) c.said.push(ok); if (then) then(r); return r; } };
  return c;
}
/** The stores: what machines, wire and canisters are made of, in a stockpile near the middle. */
function stores(s, extra = []) {
  const z = holdCentre(s)[2], [x, y] = site(s, 9, 4, z, openFloor(s));
  send(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x, y0: y, x1: x + 8, y1: y + 3, z }, preset: 'all' });
  [['ingot', 120, 'copper'], ['ingot', 60, 'iron'], ['brass', 40], ['glass', 30], ['gears', 10], ['jar', 20], ['wood', 60], ...extra].forEach(([k, n, m], j) => spawn(s, k, m || null, 1, n, x + (j % 9), y + ((j / 9) | 0), { z }));
  s.rt.dirty.stock = true; tick(s);
  return { x, y, z };
}
/** A full accumulator, by the record itself: a power station in one line. */
const charge = (s, a, n = 600) => { C.circuits(s); const l = s.colony.current.s, e = l.find((q) => q[0] === a.id); if (e) e[1] = n * HOUR; else { l.push([a.id, n * HOUR, 0]); l.sort((p, q) => p[0] - q[0]); } C.currentStale(s); };
const only = (s, ...jobs) => { for (const c of s.col) { c.prio.fill(0); jobs.forEach((j, k) => { const i = WORK_IDS.indexOf(j); assert.ok(i >= 0, j); c.prio[i] = 1 + k; }); c.sched.fill(1); } };
const count = (s, k, m = null) => s.items.reduce((n, it) => n + (it && it.k === k && (m === null || it.m === m) ? it.n : 0), 0);
const fires = (s) => fireCount(s) + s.colony.world.fire.length;
const alive = (s) => assert.ok(s.col.every((q) => !q.hp.dead), 'everyone lives');

/** A spring, a pump, a boiler with its valve, a steam engine and a dynamo on its shaft, in a yard of 18 x 8 at (x, y); `fire`: keep it burning, called each tick. */
function plant(s, x, y, c) {
  const z = c.z();
  mineTile(s, idx(x + 2, y + 4, z - 1)); setFluid(s, idx(x + 2, y + 4, z - 1), FL.SOURCE | 7);
  const p = build(s, 'pump', x + 2, y + 4, z), tl = startFlowSetup(c, 'steam'); assert.ok(tl, c.said.join());
  tl.tap({ x: x + 4, y: y + 1 }); tl.tap({ x: x + 11, y: y + 1 }); assert.ok(tl.pending, c.said.join(' / ')); tl.done(); finish(s);
  const b = s.bld.find((q) => q && q.def === 'boiler'), e = s.bld.find((q) => q && q.def === 'steamengine');
  build(s, 'gearbox', e.x + 2, e.y, z); const d = build(s, 'dynamo', e.x + 3, e.y, z);
  for (const id of send(s, { t: 'pipe', op: 'route', from: p.id, to: b.id, mat: 'copper' }).ids) completeBuilding(s, s.bld[id]);
  PW.boilerFeed(s, b, 'wood', 48);
  return { b, e, d, fire: (q) => { const o = q.bld[b.id]; if (o.steam && o.steam.fuel < 20) PW.boilerFeed(q, o, 'wood', 24); } };
}

test('(a) a steam engine turns a dynamo; two machines are wired by two taps each; a saw runs by its motor, no shaft near it', async () => {
  const s = hold('SHIP110-a'), z = holdCentre(s)[2]; stores(s, [['coal', 40]]);
  const [x, y] = yard(s, 18, 8), c = shell(s, z), fire0 = fires(s);
  const { b, e, d } = plant(s, x, y, c);
  // far from the shaft and out of the reach in which a new machine is wired by itself
  const cheb = (q, x0, y0) => Math.max(Math.abs(q.x - x0), Math.abs(q.y - y0)), away = (l) => (x0, y0, zz) => openFloor(s)(x0, y0, zz) && !s.L.zone[idx(x0, y0, zz)] && l.every((q) => cheb(q, x0, y0) > 10) && cheb(d, x0, y0) < 26;
  const at1 = site(s, 6, 3, z, away([d])), saw = build(s, 'powersaw', at1[0] + 3, at1[1], z), acc = build(s, 'accumulator', ...site(s, 1, 1, z, away([d, saw])), z), cu = count(s, 'ingot', 'copper');
  assert.equal(PW.netOf(s, saw) ? PW.netOf(s, saw).make : 0, 0, 'no shaft'); send(s, { t: 'motor', id: saw.id, on: true });
  assert.ok(!C.circuitOf(s, d) || C.circuitOf(s, d).parts.length === 1, 'nothing wired yet');
  let taps = 0; const tap = (b1) => { taps++; c.ui.tool.tap({ x: b1.x, y: b1.y }); };
  U.startWire(c, { from: d.id }); taps++; tap(saw); assert.match(c.said.at(-1), /^Wired to the powered saw/);
  tap(acc); assert.equal(taps, 3, 'dynamo, saw, accumulator: two taps a wire, the dynamo tapped once');
  assert.ok(count(s, 'ingot', 'copper') < cu, 'wire costs copper'); assert.ok(C.circuitOf(s, d).parts.includes(saw.id) && C.circuitOf(s, d).parts.includes(acc.id));
  play(s, DAY, () => PI.enginePct(s, e) >= 60 && C.currentOf(s, saw) >= 90);
  assert.ok(PI.enginePct(s, e) >= 60, `steam: ${PI.enginePct(s, e)}`); assert.equal(C.currentOf(s, saw), 100, JSON.stringify([C.currentWhy(s, saw), C.circuitOf(s, d)]));
  const o = await clone(s), had = () => C.circuitOf(s, d).stored, st0 = had();
  both(s, o, 4 * HOUR); assert.ok(had() > st0 || had() === 600, `what is spare is stored: ${st0} to ${had()}`);
  // work at a bench beside it goes as fast as on a shaft
  const sz = structDef('carpenter').size, bench = build(s, 'carpenter', saw.x - sz[0], saw.y, z); play(s, HOUR + 1); assert.deepEqual(PW.benchPower(s, bench), { net: true, pct: PW.POWER.powersaw.pct });
  assert.equal(fires(s), fire0); alive(s); assert.deepEqual(checkState(s), []);
});

test('(b) a cold store keeps food through ten days of high summer, with coolant its own people made and carried', async () => {
  const s = hold('SHIP110-b', 1), at = stores(s, [['wood', 60], ['block', 40, 'granite'], ['stone', 60], ['jar', 20]]), z = at.z, c = shell(s, z);
  const tl = U.startModernSetup(c, 'cold'); assert.ok(tl && tl.pending, (tl && tl.why) || c.said.join()); const q = tl.pending.stamp.rect; tl.done(); finish(s); play(s, 2);
  const ch = s.bld.find((b) => b && b.def === 'chiller'), room = [q.x0 + 2, q.y0 + 2], temp = () => s.rt.roomTemp[s.rt.room[idx(...room, z)]];
  assert.ok(s.rt.room[idx(...room, z)] > 0, 'a room'); assert.equal(CL.climateWhy(s, ch).fix, 'coolant', 'what it wants first');
  // the canister: the card's choice, the bench's own bill, the crafter and the hauler
  assert.ok(CH.loadsFor(s, ch).length > 0); assert.equal(MIX.knows(s, COOL) || !!MIX.learnMix(s, COOL), true);
  send(s, { t: 'load', id: ch.id, key: COOL, keep: true }); assert.equal(CH.wantOf(s, ch), COOL);
  const free1 = (x, y, zz) => openFloor(s)(x, y, zz) && !s.L.zone[idx(x, y, zz)] && s.rt.room[idx(x, y, zz)] !== s.rt.room[idx(...room, z)], p = site(s, 4, 3, z, free1), bench = build(s, 'alchemist', p[0] + 1, p[1] + 1, z);
  send(s, { t: 'bill', op: 'add', bId: bench.id, bill: MIX.mixBill('canister', COOL, 2) }); only(s, 'haul', 'care', 'craft', 'cook');
  play(s, 2 * DAY, () => CH.chemPct(s, ch, 'coolant') === 100); assert.equal(CH.chemPct(s, ch, 'coolant'), 100, `loaded by ${s.tick % DAY}: ${count(s, 'canister', COOL)} canisters, ${JSON.stringify(bench.bills)}`);
  const acc = build(s, 'accumulator', ...(site(s, 1, 1, z, (x, y, zz) => openFloor(s)(x, y, zz) && Math.max(Math.abs(x - ch.x), Math.abs(y - ch.y)) < 12 && s.rt.room[idx(x, y, zz)] !== s.rt.room[idx(...room, z)])), z);
  if (!C.circuitOf(s, ch) || !C.circuitOf(s, ch).parts.includes(acc.id)) send(s, { t: 'wire', a: acc.id, b: ch.id });
  charge(s, acc); play(s, 6 * HOUR); assert.ok(temp() <= 4, `${temp()} C: ${JSON.stringify(CL.climateWhy(s, ch))}`);
  // the same food inside and out in the yard, nobody hauling
  for (const w of s.col) w.prio.fill(0);
  const out = site(s, 1, 1, z, (x, y, zz) => openFloor(s)(x, y, zz) && s.rt.room[idx(x, y, zz)] === 0 && !s.L.zone[idx(x, y, zz)]), meat = () => s.items.filter((it) => it && it.k === 'meat');
  spawn(s, 'meat', null, 1, 30, ...room, { z }); spawn(s, 'meat', null, 1, 30, ...out, { z }); for (const it of meat()) it.f = true;
  const inside = () => meat().filter((it) => s.rt.room[idx(it.x, it.y, it.z)] === s.rt.room[idx(...room, z)]).reduce((n, it) => n + it.n, 0), outside = () => meat().filter((it) => it.x === out[0] && it.y === out[1]).reduce((n, it) => n + it.n, 0);
  const o = await clone(s); both(s, o, 4 * HOUR);
  assert.deepEqual([inside(), outside()], [30, 30]);
  let hot = 0; for (let d = 0; d < 10; d++) { charge(s, acc); play(s, DAY); hot = Math.max(hot, temp()); }
  assert.ok(hot <= 4, `never warmer than ${hot} C`); assert.equal(outside(), 0, 'out in the yard it is long gone'); assert.equal(inside(), 30, 'in the store it is all there');
  assert.ok(s.tick < 2 * SEASON + 3 * DAY && s.tick > SEASON + 9 * DAY); assert.equal(fires(s), 0); alive(s); assert.deepEqual(checkState(s), []);
});

test('(c) a grow room underground yields in midwinter: people sow it and cut it', async () => {
  const s = hold('SHIP110-c', 3), at = stores(s), z = at.z - 1, crop = 'hearthroot';
  const rock = (x, y) => s.L.terrain[idx(x, y, z)] === TER.ROCK && passable(s, idx(x, y, z + 1)) && s.rt.occ[idx(x, y, z + 1)] < 0 && !s.L.plant[idx(x, y, z + 1)];
  const [x, y] = site(s, 10, 7, z, rock);
  for (let v = 1; v <= 5; v++) for (let u = 1; u <= 7; u++) { mineTile(s, idx(x + u, y + v, z)); s.L.mat[idx(x + u, y + v, z)] = stoneId('loam'); }
  setTerrain(s, idx(x + 8, y + 3, z), TER.STAIR_U); setTerrain(s, idx(x + 8, y + 3, z + 1), TER.STAIR_D); play(s, 2);
  for (const v of [1, 2, 4, 5]) build(s, 'wall', x + 7, y + v, z); build(s, 'door', x + 7, y + 3, z);
  const lamp = build(s, 'growlamp', x + 3, y + 3, z), heat = build(s, 'heater', x + 1, y + 1, z), acc = build(s, 'accumulator', x + 6, y + 1, z);
  for (const b of [lamp, heat]) if (!C.circuitOf(s, b) || !C.circuitOf(s, b).parts.includes(acc.id)) send(s, { t: 'wire', a: acc.id, b: b.id });
  charge(s, acc); play(s, 4 * HOUR); const w0 = CL.climateWhy(s, lamp); assert.equal(w0.key, 'climate.why.noField', 'the lamp asks for a field'); const c = shell(s, z);
  U.whyNow(c, lamp).fix.run(); assert.equal(c.ui.tool.type, 'grow', 'and its button takes the grow brush');
  const zn = send(s, { t: 'zone', op: 'new', type: 'grow', rect: { x0: x + 1, y0: y + 2, x1: x + 6, y1: y + 5, z } }).zoneId; send(s, { t: 'zoneCfg', zoneId: zn, patch: { crop } });
  const warm = s.rt.roomTemp[s.rt.room[idx(x + 2, y + 4, z)]]; assert.ok(warm >= 10, `warm: ${warm}`); only(s, 'grow', 'haul'); spawn(s, 'seed', crop, 0, 60, at.x + 4, at.y + 2, { z: at.z });
  const n0 = count(s, crop), grown = () => count(s, crop) - n0; let half = null;
  for (let d = 0; d < 9; d++) { charge(s, acc); play(s, DAY); if (d === 1) { half = await clone(s); both(s, half, 2 * HOUR); } }
  assert.equal(s.tick >= 3 * SEASON && s.tick < 4 * SEASON, true, 'it is winter still'); assert.ok(grown() > 0, `cut: ${grown()}; ${JSON.stringify([CL.climateState(s, lamp), CL.climateWhy(s, lamp)])}`); console.log(`  ${grown()} ${crop} in nine winter days from ${CL.lampTiles(s, lamp).length} tiles`);
  assert.equal(fires(s), 0); alive(s); assert.deepEqual(checkState(s), []);
});

/** A closed hall of 9 x 7 inside with a door in its south wall, on the hold's level: { x, y (its first inner tile), z, door }. */
function hall(s, w = 9, h = 7) {
  const [x0, y0] = yard(s, w + 12, h + 6), z = holdCentre(s)[2], x = x0 + 6, y = y0 + 2;
  for (let v = -1; v <= h; v++) for (let u = -1; u <= w; u++) if ((u < 0 || u === w || v < 0 || v === h) && !(u === 2 && v === h)) build(s, 'wall', x + u, y + v, z);
  const door = build(s, 'door', x + 2, y + h, z);
  play(s, 3); assert.ok(s.rt.room[idx(x + 1, y + 1, z)] > 0, 'a hall');
  return { x, y, z, w, h, door, at: idx(x + 1, y + 1, z), room: () => s.rt.room[idx(x + 1, y + 1, z)] };
}
const put = (e, x, y, z) => { e.x = ctrW(x); e.y = ctrW(y); e.z = z; e.path = null; return e; };
/** Raiders of a real raid; they are stood where the story wants them, before each tick. */
function raid(s, n, kind = 'reaver_club', hp = 4000) {
  const r = newRaid(s.next.raid++, 'reaver_raid', { stage: 'active' }); s.raids.push(r);
  return Array.from({ length: n }, () => { const f = newFoe(s.next.foe++, kind, { x: 32, y: 32, z: holdCentre(s)[2], hp: { hp, max: hp }, raid: r.id }); s.foes.push(f); r.members.push(f.id); return f; });
}
const away = (s, at) => { for (const [k, c] of s.col.entries()) { if (c.job) endJob(s, c, END.CANCEL); put(c, at[0] + k, at[1], holdCentre(s)[2]); } };

test('(b2) a ready-made room never stands before a door, and looks for open ground before it looks inside another room', () => {
  const s = hold('SHIP110-door', 0), z = holdCentre(s)[2], c = shell(s, z), h = hall(s); play(s, 2);
  const door = s.bld.find((b) => b && b.def === 'door' && b.x >= h.x - 1 && b.x <= h.x + h.w && b.y >= h.y - 1 && b.y <= h.y + h.h); assert.ok(door, 'the hall has a door');
  const tl = U.startModernSetup(c, 'cold'); assert.ok(tl.pending); const r = tl.pending.stamp.rect;
  assert.ok(!(s.rt.room[idx(r.x0 + 2, r.y0 + 2, z)] > 0), 'not inside the hall');
  let n = 0;
  for (let y = h.y - 4; y < h.y + h.h + 4; y++) for (let x = h.x - 4; x < h.x + h.w + 4; x++) {
    tl.pending = null; tl.tap({ x, y }); if (!tl.pending) continue;
    const q = tl.pending.stamp.rect; n++;
    const dx = door.x < q.x0 ? q.x0 - door.x : door.x > q.x1 ? door.x - q.x1 : 0, dy = door.y < q.y0 ? q.y0 - door.y : door.y > q.y1 ? door.y - q.y1 : 0;
    assert.ok(dx + dy > 1, `a plan at ${q.x0},${q.y0} shuts the door at ${door.x},${door.y}`);
  }
  assert.ok(n > 0, 'some taps make a plan');
});
test('(d) "Gas the corridor": raiders in the hall fall asleep, and it never fires while one of ours is inside', async () => {
  const s = hold('SHIP110-d'); stores(s); const h = hall(s), z = h.z, c = shell(s, z);
  const tl = U.startModernSetup(c, 'trap'); assert.ok(tl && tl.pending, (tl && tl.why) || c.said.join()); tl.tap({ x: h.x + 4, y: h.y }); assert.ok(tl.pending, c.said.join()); tl.done(); finish(s); play(s, 2);
  const sp = s.bld.find((b) => b && b.def === 'sprayer'), desk = s.bld.find((b) => b && b.def === 'controldesk'), acc = build(s, 'accumulator', ...site(s, 1, 1, z, (x, y, zz) => openFloor(s)(x, y, zz) && Math.max(Math.abs(x - desk.x), Math.abs(y - desk.y)) < 8 && !s.L.zone[idx(x, y, zz)]), z);
  for (const b of [desk, sp]) if (!C.circuitOf(s, b) || !C.circuitOf(s, b).parts.includes(acc.id)) send(s, { t: 'wire', a: acc.id, b: b.id });
  charge(s, acc); assert.ok(sp && s.rt.room[idx(sp.x, sp.y, z)] === h.room());
  // the rule, as the desk's ready-made list fills it in
  const fit = CT.presetFit(s, desk, 'gascorridor'); assert.ok(fit.ok, fit.why); if (!CT.rulesOf(s, desk).length) send(s, { t: 'rule', desk: desk.id, rule: fit.rule });
  const rule = CT.rulesOf(s, desk)[0]; assert.match(CT.ruleWords(s, rule), /^When a foe is in .* and none of ours is there, set off the sprayer\.$/);
  MIX.learnMix(s, SLEEP); assert.equal(CH.refuse(s, sp, SLEEP), null); CH.stow(s, sp, SLEEP); const left = () => (CH.loadOf(s, sp) || { left: 0 }).left, full = left(); assert.ok(full >= 10);
  const far = site(s, 8, 1, z, (x, y, zz) => openFloor(s)(x, y, zz) && Math.abs(x - h.x) + Math.abs(y - h.y) > 26), foes = raid(s, 3), who = s.col[0].id;
  const stand = (inside) => (q) => { away(q, far); if (inside) put(q.col.find((v) => v.id === who), h.x + 6, h.y + 4, z); q.foes.forEach((f, k) => { if (!heldMix(f)) put(f, h.x + 2 + 2 * k, h.y + 3, z); }); };
  play(s, 3 * HOUR, null, stand(true)); assert.equal(left(), full, 'one of ours is inside: never'); assert.ok(!foes.some((f) => heldMix(f)));
  const o = await clone(s); both(s, o, 600, () => foes.every((f) => heldMix(f)), stand(false));
  assert.ok(foes.every((f) => heldMix(f)), `all asleep: ${JSON.stringify([left(), CT.ruleState(s, rule, desk.id)])}`); assert.equal(left(), full - 1, 'one spray did it');
  const o2 = await clone(s); both(s, o2, 300, null, stand(true)); assert.equal(left(), full - 1, 'she is back: it waits');
  assert.equal(fires(s), 0); alive(s); assert.deepEqual(checkState(s), []);
});

test('(e) an arc tower helps in a raid, by itself, and stands still without current', async () => {
  const s = hold('SHIP110-e'); stores(s); const [x, y] = yard(s, 16, 12), z = holdCentre(s)[2];
  const t = build(s, 'arctower', x + 4, y + 5, z), acc = build(s, 'accumulator', x + 1, y + 9, z); if (!C.circuitOf(s, t)) send(s, { t: 'wire', a: acc.id, b: t.id });
  charge(s, acc, 200); assert.equal(ARC.shotsLeft(s, t), 10);
  const far = site(s, 8, 1, z, (u, v, zz) => openFloor(s)(u, v, zz) && Math.abs(u - x) + Math.abs(v - y) > 30), foes = raid(s, 4), stand = (q) => { away(q, far); q.foes.forEach((f, k) => put(f, x + 9 + (k & 1), y + 4 + k, z)); }, hurt = () => foes.reduce((n, f) => n + f.hp.max - f.hp.hp, 0);
  play(s, 200, null, stand); assert.ok(hurt() > 0, 'it strikes with nobody at it');
  const o = await clone(s); both(s, o, 4 * HOUR, () => ARC.shotsLeft(s, t) === 0, stand); assert.equal(ARC.shotsLeft(s, t), 0, 'ten shots and it is out'); play(s, 60, null, stand);
  const h1 = hurt(); play(s, HOUR, null, stand); assert.equal(hurt(), h1, 'no current, no strike'); const w = U.whyNow(shell(s, z), t); assert.ok(w && w.text && w.fix, JSON.stringify(w)); console.log(`  ten shots: ${h1} harm to four raiders; then "${w.text}" [${w.fix.label}]`);
  charge(s, acc, 200); play(s, 200, null, stand); assert.ok(hurt() > h1, 'and again with current');
  // nothing of ours was touched and nothing burns
  assert.ok(s.col.every((q) => !q.hp.wounds.length)); assert.equal(fires(s), 0); alive(s); assert.deepEqual(checkState(s), []);
});

test('(f) short of supply: the breaker goes, one letter, one tap sets it again; nothing burns', async () => {
  const s = hold('SHIP110-f'); stores(s, [['brass', 60], ['ingot', 100, 'iron'], ['ingot', 100, 'copper'], ['gears', 20]]); const [x, y] = yard(s, 20, 18), z = holdCentre(s)[2], c = shell(s, z); post = [];
  const { e, d, fire } = plant(s, x, y, c); play(s, DAY, () => PI.enginePct(s, e) >= 100 && C.isDynamo(d) && PW.powerShare(s, d) === 100, fire);
  const m = Array.from({ length: 8 }, (_, k) => build(s, 'powersaw', x + 3 + (k % 4) * 4, y + 9 + ((k / 4) | 0) * 3, z)), lamp = build(s, 'controldesk', x + 1, y + 16, z);
  for (const o of m) { send(s, { t: 'motor', id: o.id, on: true }); if (!C.circuitOf(s, d) || !C.circuitOf(s, d).parts.includes(o.id)) send(s, { t: 'wire', a: d.id, b: o.id }); }
  if (!C.circuitOf(s, d).parts.includes(lamp.id)) send(s, { t: 'wire', a: d.id, b: lamp.id });
  // the desk first, by its order on the card
  send(s, { t: 'currentorder', id: lamp.id, to: 'safety' }); play(s, 3 * HOUR - 100, null, fire); assert.equal(C.circuitOf(s, d).tripped, null, 'not at once');
  const o = await clone(s); both(s, o, 2 * HOUR, null, fire); const cc = C.circuitOf(s, d); assert.equal(cc.tripped, 'work', JSON.stringify(cc)); assert.equal(C.currentOf(s, m[0]), 0); assert.equal(C.currentOf(s, lamp), 100, `what matters most stays on ${JSON.stringify([cc, C.askNow(s, lamp), C.orderOf(s, lamp), C.currentWhy(s, lamp)])}`);
  const l = post.filter((q) => q.inc === 'breakershort'); assert.equal(l.length, 1, 'told once'); assert.match(l[0].text, /asked for \d+ current and got \d+/); assert.doesNotMatch(l[0].text, /[{}]/);
  const w = U.whyNow(c, m[0]); assert.equal(w.fix.id, 'breaker'); w.fix.run(); assert.equal(C.circuitOf(s, d).tripped, null, 'one tap'); assert.ok(C.currentOf(s, m[0]) > 0, 'and at once');
  for (const q of m.slice(4)) send(s, { t: 'motor', id: q.id, on: false }); const o2 = await clone(s); both(s, o2, 8 * HOUR, null, fire); assert.equal(C.circuitOf(s, d).tripped, null); assert.equal(C.currentOf(s, m[0]), 100);
  assert.equal(fires(s), 0); assert.equal(s.rt.events.filter((e) => /fire|burn/i.test(e.name)).length, 0); alive(s); assert.deepEqual(checkState(s), []);
});

test('(h) people do it all themselves: the ready-made power station, the heater beside it, the fire and the water; and by building they learn Motors', () => {
  const s = hold('SHIP110-h', 0, all('tech').map((t) => t.id).filter((id) => !U.MODERN_TECHS.includes(id) || id === 'electricity')), at = stores(s, [['brick', 60], ['wood', 60], ['gears', 20], ['brass', 40], ['ingot', 100, 'iron'], ['ingot', 100, 'copper'], ['wood', 60]]);
  const [x, y] = yard(s, 14, 10), z = at.z, c = shell(s, z); assert.equal(hasTech(s, 'motors'), false); assert.ok(U.modernShown(s)); post = [];
  const tl = U.startModernSetup(c, 'station'); assert.ok(tl, c.said.join()); tl.tap({ x: x + 3, y: y + 4 }); assert.ok(tl.pending, `${tl.why} ${c.said.join()}`);
  const bp = tl.pending.parts.find((p) => p.def === 'boiler'); assert.ok(bp); mineTile(s, idx(bp.x, bp.y, z - 1)); setFluid(s, idx(bp.x, bp.y, z - 1), FL.SOURCE | 7);   // it stands over a spring
  tl.done();
  const ids = ['boiler', 'gearbox', 'dynamo', 'accumulator'].map((d) => { const b = s.bld.find((q) => q && q.def === d); assert.ok(b, d); return b.id; });
  only(s, 'build', 'haul', 'craft'); const all4 = () => ids.every((id) => s.bld[id] && s.bld[id].st === 'done');
  play(s, 6 * DAY, all4); assert.ok(all4(), `built by hand: ${ids.map((id) => s.bld[id] && [s.bld[id].def, s.bld[id].st, JSON.stringify(s.bld[id].need), JSON.stringify(s.bld[id].got)]).join(' | ')}`); const [bo, , dy, ac] = ids.map((id) => s.bld[id]);
  assert.ok(C.circuitOf(s, dy) && C.circuitOf(s, dy).parts.includes(ac.id), 'the accumulator stands on its wire without a tap');
  play(s, 2 * DAY, () => C.circuitOf(s, dy).make >= 30); assert.ok(C.circuitOf(s, dy).make >= 30, `they fire it: ${JSON.stringify([PW.boilerState(bo), PW.boilerWater(s, bo), C.currentWhy(s, dy)])}`);
  play(s, DAY); assert.ok(C.circuitOf(s, dy).stored > 100 || C.storedIn(s, ac).stored === 600, 'and it stores');
  // two more accumulators and a dynamo: four built, and Motors is known
  const n0 = post.length; let k = 0; for (const [d, u, v] of [['accumulator', 9, 1], ['accumulator', 11, 1], ['dynamo', 9, 6]]) { send(s, { t: 'place', def: d, x: x + u, y: y + v, z, rot: 0 }); k++; } assert.equal(k, 3);
  play(s, 6 * DAY, () => hasTech(s, 'motors')); assert.ok(hasTech(s, 'motors'), 'learned by building'); play(s, HOUR + 1); assert.ok(post.length >= n0);
  assert.equal(fires(s), 0); alive(s); assert.deepEqual(checkState(s), []);
});

test('every machine with every load it can take, and every load it cannot says why', () => {
  const s = hold('SHIP110-w'); stores(s); const h = hall(s), z = h.z, [x, y] = yard(s, 20, 9), M = {}; let yes = 0, no = 0;
  for (const [k, d, u, v] of [['tank', 'tank', 1, 1], ['well', 'well', 5, 1], ['cistern', 'cistern', 8, 1], ['boiler', 'boiler', 12, 1], ['vent', 'ventshaft', 1, 5], ['fan', 'bellowsfan', 4, 5], ['grille', 'grille', 7, 5], ['chiller', 'chiller', 10, 5]]) M[k] = build(s, d, x + u, y + v, z);
  M.sprayer = build(s, 'sprayer', h.x + 4, h.y, z); M.wall = s.bld.find((b) => b && b.def === 'wall' && b.x === h.x - 1 && b.y === h.y + 1); play(s, 2);
  for (const key of MIX.allMixes()) MIX.learnMix(s, key);
  const sent = (t) => assert.match(t, /^[A-Z][^{}_]{8,}[.!]$/, t);
  for (const [k, b] of Object.entries(M)) {
    // what its card offers, by effect: the first, a middle and the last mixture that has it
    for (const { aspect, why } of CH.loadsFor(s, b)) { sent(why); const l = MIX.allMixes().filter((key) => MIX.mixInfo(key).effects.some((e) => e.aspect === aspect) && CH.refuse(s, b, key) === null); assert.ok(l.length, `${k}: nothing gives ${aspect}`);
      for (const key of new Set([l[0], l[l.length >> 1], l.at(-1)])) { send(s, { t: 'load', id: b.id, key }); assert.ok(CH.wantOf(s, b) === key || CH.loadOf(s, b).key === key); CH.stow(s, b, key); assert.equal(CH.loadOf(s, b).key, key); yes++; } }
    if (CH.loadOf(s, b)) { send(s, { t: 'load', id: b.id, key: null }); assert.equal(CH.wantOf(s, b), null); }
    for (const key of [COOL, SLEEP, 'water+honey', 'spirit+charcoal']) { const r = applyCommand(s, { t: 'load', id: b.id, key }); if (!r.ok) { sent(r.reason); no++; } }
    play(s, 20);
  }
  console.log(`  ${yes} loads work, ${no} say why`); assert.ok(yes > 50 && no > 10); assert.equal(fires(s), 0); assert.deepEqual(checkState(s), []);
});

test('every thing the desk asks with every thing it can do: a sentence, a state, no crash, and it all comes off again', () => {
  const s = hold('SHIP110-r'); stores(s); const h = hall(s), z = h.z, [x, y] = yard(s, 20, 9);
  const desk = build(s, 'controldesk', h.x + 7, h.y + 5, z), acc = build(s, 'accumulator', h.x + 8, h.y + 5, z); if (!C.circuitOf(s, desk)) send(s, { t: 'wire', a: acc.id, b: desk.id }); charge(s, acc);
  for (const [d, u, v] of [['tank', 1, 1], ['pump', 5, 1], ['watergauge', 8, 1], ['foehorn', 10, 1], ['airgauge', 12, 1], ['heatgauge', 14, 1], ['bellowsfan', 1, 5], ['gate', 5, 5], ['lantern', 8, 5], ['powersaw', 11, 5], ['arctower', 15, 4], ['alarmbell', 17, 1]]) build(s, d, x + u, y + v, z);
  for (const [d, u, v] of [['heater', 0, 0], ['sprayer', 4, 0], ['growlamp', 5, 3], ['radiator', 0, 5]]) build(s, d, h.x + u, h.y + v, z);
  send(s, { t: 'motor', id: s.bld.find((b) => b && b.def === 'powersaw').id, on: true }); play(s, 5);
  const S0 = CT.sourcesFor(s, desk), T0 = CT.targetsFor(s, desk), kinds = new Set(), acts = new Set(); let n = 0; assert.ok(S0.length > 12 && T0.length > 12, `${S0.length} ${T0.length}`);
  for (const a of S0) for (const b of T0) for (const act of CT.actsFor(s, b.dst)) {
    if (S0.filter((q) => q.kind === a.kind).indexOf(a) > 1) continue;
    const r = send(s, { t: 'rule', desk: desk.id, rule: { on: true, join: 'and', hold: 1, when: [{ src: a.src, op: a.ops[n % a.ops.length], v: a.def ?? 1, not: n % 2 === 1 }], then: { dst: b.dst, act: act.act, ...(act.v !== undefined && act.v !== null ? { v: typeof act.v === 'object' ? act.v.def ?? act.v.min : act.v } : {}) } } });
    const q = CT.rulesOf(s, desk).find((v) => v.id === r.id), w = CT.ruleWords(s, q); assert.match(w, /^When [^{}]+, [^{}]+\.$/, w); if (n % 7 === 0) play(s, CTL.every + 1);
    const st = CT.ruleState(s, q, desk.id); assert.ok(st && typeof st.on === 'boolean' && (!st.why || !/[{}]/.test(st.why.text)), JSON.stringify(st)); send(s, { t: 'rule', desk: desk.id, id: q.id }); kinds.add(a.kind); acts.add(act.act); n++;
  }
  for (const a of ACTS) assert.ok(acts.has(a), `${a}: ${[...acts]}`); assert.ok(kinds.size >= 12, [...kinds].join());
  console.log(`  ${n} rules of ${kinds.size} kinds of question and ${acts.size} acts`); assert.equal(CT.rulesOf(s, desk).length, 0); play(s, HOUR); assert.equal(fires(s), 0); assert.deepEqual(checkState(s), []);
});

test('each of the eight technologies is learned by doing alone, with what a hold can make by then; a young hold sees none of it', () => {
  const T = (id) => def('tech', id), before = (id, out = new Set()) => { for (const p of T(id).pre || []) if (!out.has(p)) { out.add(p); before(p, out); } return out; };
  const free = (tech, known) => !tech || known.has(tech);
  for (const id of U.MODERN_TECHS) {
    const known = before(id), ways = T(id).learn.filter((w) => w.by === 'do'); assert.ok(ways.length >= 2, id);
    for (const w of ways) {
      const l = w.any || (w.k ? [w.k] : []), full = (w.give || 1000) >= 1000;
      const can = w.ev === 'built' ? l.some((k) => k === 'pipe' ? known.has('waterworks') || true : structDef(k) && free(structDef(k).tech, known)) : w.ev === 'crafted' ? l.some((k) => all('recipe').some((r) => r.out && r.out.some((o) => o.k === k) && free(r.tech, known))) : true;
      if (!full) continue;
      assert.ok(can, `${id}: "${w.text}" cannot be done with ${[...known].join()}`);
    }
    assert.ok(ways.some((w) => (w.give || 1000) >= 1000), `${id}: one way is enough by itself`);
    assert.ok(KNOW.HOST_TECHS.includes(id) || Object.values(KNOW.SKILL_TECHS).some((l) => l.includes(id)), `${id}: people bring it too`);
  }
  // the machines of a technology need nothing that comes after it
  for (const id of U.MODERN_TECHS) { const known = before(id); known.add(id); for (const d of all('structure').filter((q) => q.tech === id)) for (const k of Object.keys(d.cost || {})) { const [it] = k.split(':'), rs = all('recipe').filter((r) => r.out && r.out.some((o) => o.k === it)); assert.ok(!rs.length || rs.some((r) => free(r.tech, known)), `${d.id}: ${k} cannot be made with ${id}`); } }
  installSim({ stage: '2', reset: true }); const s = foundColony({ seed: 'SHIP110-young', name: 'Young Hold', d: 20 }); tick(s);
  assert.equal(U.modernShown(s), false); assert.equal(U.powerOffered(s), false); assert.equal(s.colony.current, undefined); assert.equal(s.colony.climate, undefined); assert.equal(s.colony.chem, undefined); assert.equal((s.colony.world || {}).ctl, undefined);
});

test('MODERN ships on, its switches are gone, and the Guide\'s links hold', () => {
  assert.equal(FLAGS.MODERN, true); assert.equal(FLAGS.setModern, undefined); assert.equal(FLAGS.modernOn, undefined);
  const T = all('tech').map((t) => t.id); assert.equal(T[59], 'mixtures'); assert.deepEqual(T.slice(60), ['electricity', 'motors', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry', 'arcworks']);
  assert.ok(Object.keys(ELECTRIC).every((id) => structDef(id)));
  for (const a of GUIDE.articles) for (const k of a.see || []) assert.ok(GUIDE.articles.some((q) => q.id === k) || def(k.split('.')[0].replace('research', 'tech'), k.split('.')[1]), `${a.id} -> ${k}`);
});

test('What is new: four cards each of v0.11.0 and v0.11.2', () => {
  for (const [v, want] of [['v0110', ['current110', 'cold110', 'desk110', 'older110']], ['v0112', ['gear112', 'trade112', 'ore112', 'older112']], ['v0113', ['crown113', 'raid113', 'laws113', 'older113']], ['v0120', ['look120', 'ages120', 'lights120', 'fixes120']], ['v0121', ['roofs121']], ['v0122', ['stone122', 'clear122']], ['v0123', ['feast123', 'works123', 'ward123', 'level123', 'flood123']]]) {
    const set = DECK.filter((c) => c.set === v).map((c) => c.id);
    assert.deepEqual(set, want);
    for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
  }
});

const FX = new URL('../fixtures/v17-w15-modern.json', import.meta.url);
test('W15-SHIP fixture v17-w15-modern: a real v0.11.0 hold with every new machine at work loads and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const j = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2' }); forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v17-w15-modern.ecsave', import.meta.url))));
  assert.equal(stateHash(s), j.hashAtSave);
  for (const id of U.MODERN_DEFS) assert.ok(s.bld.some((b) => b && b.def === id && b.st === 'done'), id);
  assert.ok(C.circuits(s).some((c) => c.make > 0 && c.served > 0), 'current'); assert.ok(s.bld.some((b) => b && b.def === 'controldesk' && CT.rulesOf(s, b).length), 'rules');
  for (let k = 0; k < 600; k++) tick(s);
  assert.deepEqual(checkState(s), []); const b = await clone(s); for (let k = 0; k < 300; k++) { tick(s); tick(b); } assert.equal(stateHash(b), stateHash(s));
});
