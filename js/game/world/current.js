// Current: dynamos, copper wire, accumulators, motors and the breaker (v0.11 ELEC; behind MODERN, js/game/core/flags.js;
// docs/SYSTEMS-V10.md "How the modern age works"). Numbers and words: js/data/modern.js.
//
// A DYNAMO is a consumer on a shaft (world/power.js): at a share of N percent it makes N percent of its current. While no machine
// on its wire wants any and the accumulators are full it turns free and takes nothing from the shaft (dynamoIdle), so a steam
// engine burns nothing for it.
// WIRE joins two machines. It finds its own way (wayFor) along walls and floors, through walls and rock and between levels, holds no
// tile, needs no digging, costs copper by length out of the stock at once, and goes when either end goes (the copper is given
// back unless the end was destroyed). A CIRCUIT is everything joined by wire. A new electric machine (or motor) within WIRE.auto
// tiles of a wired one, or of a dynamo, on its level and in its space (sensors.js sameSpace) is wired by itself while there is
// copper; a machine the player unwired is left alone after that.
// WHO GETS IT. Each hour: what the dynamos make, then what is stored, goes round in the order safety, food, work; within one order
// all get the same percent. What is spare fills the accumulators. Shares hold until the next hour, or until something is built,
// removed, wired, switched or flooded, or a shaft changes.
// THE BREAKER of a circuit: short for CURRENT.shortH hours with nothing stored, it cuts the 'work' machines and the hold is told
// once; asked for more than WIRE.tripPct percent of what its wire carries for CURRENT.overH hours, it cuts all but 'safety'. One
// tap (`breaker`) sets it; it sets itself after CURRENT.backH hours with enough for all, so a calm night is no chore. Nothing here
// lights a fire or hurts anyone.
// A MOTOR is a mark on a building (b.motor), no building of its own. While it gets current its machine is a drive network of its own
// in power.js (netOf, powerShare, powerNets, benchPower), so benches, pumps, fans, hoists and winches treat it as a turning shaft. With
// no current the motor lets go, and the machine is what it was without one: on its shaft, or worked by hand.
//
// Saved: s.colony.current (save/fields.js), made with the first electric machine, and b.motor. Circuits and paths are worked out
// from it and kept in a cache (its n and k tell when that is old, on the worker's mirror too). Every loop is in id order; no RNG.
//
// READS (pure; the screen's too; b may be a building or its id)
//   currentOf(s, b)     0-100, the percent of its need the machine gets now (0: no wire, flooded, held still by a lever, cut)
//                       A machine that wants nothing now (bindNeed 0) still reads what it would get.
//   askNow(s, b)        what it asks for now, units an hour
//   needsCurrent(b)     it runs on current: an electric machine or one with a motor (not a dynamo or an accumulator)
//   isElectric(b)       it may be the end of a wire: the above, a dynamo or an accumulator
//   hasMotor(s, b)      canMotor(s, b) -> { ok, why, text, cost }       orderOf(s, b) 'safety' | 'food' | 'work' (orderMade: as made)
//   wireCheck(s, a, b)  -> { ok, why: 'elec.no.<x>' | null, text, cost: { 'ingot:copper': n }, path: [voxel], n: tiles }
//   wires(s, z?)        [{ a, b, path: [voxel], auto, on }] (z: those that touch level z)
//   circuitOf(s, b)     { id, make, use, served, stored, cap, tripped: null | 'work' | 'all', parts: [bId], short: [name], dynamos: [bId],
//                       carry, flow (units an hour into (+) or out of (-) store), need: [safety, food, work] } or null (on no wire)
//   circuits(s)         all of them     currentWhy(s, b) null | { key, args, fix, text } (fix: js/data/modern.js ELEC_WORDS)
//   flooded(s, b)       storedIn(s, b) { stored, cap } of one accumulator     dynamoIdle(s, b)     stoppedNow(s, b) a lever holds it still
// CALLS FROM THE SIM
//   drawShot(s, b, n)   take n stored units for machine b now: true, or false and nothing taken
//   bindNeed(def, fn)   fn(s, b) -> 0-100: how much of its need machine `def` wants now (left out: all of it); read when shares are
//                       worked out, so it must come from saved state. A heater that is warm enough answers 0.
//   currentStale(s)     something about a machine's need changed: work the shares out again on the next tick
// COMMANDS  motor { id, on }, wire { a, b }, unwire { a, b? }, breaker { id }, currentorder { id, to }

import { W, H, PLANE, TER, TER_WATER, TER_OPAQUE } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { modernOn } from '../core/flags.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { ELECTRIC, ORDERS, WIRE, MOTOR, CURRENT, ELEC_WORDS as WD } from '../../data/modern.js';
import { structDef, hasFlag, itemDefOf } from './defs.js';
import { getKey, putKey, dropKey, worldRec } from './worldrec.js';
import { footprint as rectOf, POWER_ROW, MOTOR_HOOK, netOf, powerShare, reloadLoads, markPowerDirty } from './power.js';
import { sendLetter } from '../threat/letters.js';
import { spawn, take, inStockpile, stackTile } from '../work/items.js';

const HOUR = TICKS_PER_HOUR, SAFETY = 0, FOOD = 1, WORK = 2, NO = ORDERS.length;
const LOCKED = 2;   // world/mechanisms.js GATE.LOCKED: a lever or sensor holds the machine still
const HARD = 2, SOFT = 1;
const rec = (s) => (s && s.colony && s.colony.current) || null;
function ensure(s) { return s.colony.current || (s.colony.current = { v: CURRENT.v, n: 0, k: 0, t: s.tick, d: 0, w: [], o: [], x: [], s: [], p: [], i: [], f: [], c: [], auto: 0 }); }
const bldOf = (s, b) => (b && typeof b === 'object' ? b : Number.isInteger(b) && b >= 0 && b < s.bld.length ? s.bld[b] : null);
const done = (b) => !!b && b.st === 'done';
const rowOf = (b) => (b && ELECTRIC[b.def]) || null;
const nameOf = (b) => (structDef(b.def) || { name: 'machine' }).name;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));
const no = (x, args = {}, more = {}) => ({ ok: false, why: `elec.no.${x}`, args, text: fill(WD.no[x], args), ...more });
let knows = () => true;   // world/mechanisms.js knows, handed over by installCurrent (no import cycle)

// ---- what a machine is ---------------------------------------------------------------------------------------------------
export const isDynamo = (b) => !!(rowOf(b) && rowOf(b).make);
export const isAccumulator = (b) => !!(rowOf(b) && rowOf(b).store);
export const hasMotor = (s, b) => { const o = bldOf(s, b); return !!o && o.motor === 1; };
export const needsCurrent = (b) => !!b && typeof b === 'object' && (!!(rowOf(b) && rowOf(b).use) || b.motor === 1);
export const isElectric = (b) => !!rowOf(b) || needsCurrent(b);
const NEED = new Map();
/** fn(s, b) -> 0-100: the part of its need machine `def` wants now. */
export function bindNeed(def, fn) { if (fn) NEED.set(def, fn); else NEED.delete(def); }
const useOf = (b) => { const r = rowOf(b); return r && r.use ? r.use : b.motor === 1 && POWER_ROW(b.def) ? POWER_ROW(b.def).use | 0 : 0; };
export const stoppedNow = (s, b) => { const e = getKey(worldRec(s).mech, b.id); return !!e && e.length < 3 && e[1] === LOCKED; };
/** What machine b asks for now, units an hour. */
export function askNow(s, b) {
  if (!done(b) || stoppedNow(s, b) || isFlooded(s, b.id)) return 0;
  const n = useOf(b), fn = NEED.get(b.def);
  if (!fn || !n) return n;
  const p = Math.max(0, Math.min(100, fn(s, b) | 0));
  return Math.ceil((n * p) / 100);
}
/** The order a machine has when nobody has moved it. */
export function orderMade(b) { const r = rowOf(b); return (r && r.order) || MOTOR.orders[b.def] || MOTOR.order; }
const orderIx = (s, b) => { if (!b) return WORK; const r = rec(s), e = r ? getKey(r.o, b.id) : null; return e ? e[1] : Math.max(0, ORDERS.indexOf(orderMade(b))); };
export const orderOf = (s, b) => { const o = bldOf(s, b); return o ? ORDERS[orderIx(s, o)] : null; };
const isFlooded = (s, id) => { const r = rec(s); return !!r && r.f.includes(id); };
export const flooded = (s, b) => { const o = bldOf(s, b); return !!o && isFlooded(s, o.id); };
/** Is it under water now, by what lies on its tiles? */
function wetNow(s, b) {
  const fl = s.L.fluid;
  if (!fl) return false;
  const [x0, y0, x1, y1] = rectOf(b), z = (b.z | 0) * PLANE, at = hasFlag(structDef(b.def), 'pump') ? CURRENT.wetPump : CURRENT.wet;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = fl[z + y * W + x]; if (!(v & 8) && (v & 7) >= at) return true; }
  return false;
}

// ---- circuits ------------------------------------------------------------------------------------------------------------
const CACHE = new WeakMap();   // s -> { r, n, list: [{ root, ids, dyn, acc, use (machines, and joints that lost their motor) }], of: Map(bId -> circuit), paths }
const DX = [0, 1, 0, -1, 0, 0], DY = [-1, 0, 1, 0, 0, 0], DZ = [0, 0, 0, 0, 1, -1], STEP = 'nesWud';
function pathOf(e) {
  const out = [e[2]];
  let i = e[2];
  for (const c of e[3]) { const k = STEP.indexOf(c); i += DX[k] + DY[k] * W + DZ[k] * PLANE; out.push(i); }
  return out;
}
function topo(s) {
  const r = rec(s);
  if (!r) return null;
  let c = CACHE.get(s);
  if (c && c.r === r && c.n === r.n) return c;
  const par = new Map(), find = (k) => { while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
  for (const e of r.w) {
    for (const k of [e[0], e[1]]) if (!par.has(k)) par.set(k, k);
    const a = find(e[0]), b = find(e[1]);
    if (a !== b) { if (a < b) par.set(b, a); else par.set(a, b); }
  }
  const by = new Map();
  let whole = true;   // the worker's mirror gets records in turn: a wire may name a building that is not there yet, or no longer
  for (const id of [...par.keys()].sort((a, b) => a - b)) {
    const root = find(id);
    let g = by.get(root);
    if (!g) by.set(root, (g = { root, ids: [], dyn: [], acc: [], use: [] }));
    g.ids.push(id);
    const b = s.bld[id];
    if (!b) whole = false; else if (isDynamo(b)) g.dyn.push(id); else if (isAccumulator(b)) g.acc.push(id); else g.use.push(id);
  }
  const of = new Map();
  for (const g of by.values()) for (const id of g.ids) of.set(id, g);
  c = { r, n: whole ? r.n : -1, list: [...by.values()], of, paths: null };
  CACHE.set(s, c);
  return c;
}
/** The circuits' shape changed: count it, and work the shares out again. */
function changed(s, r) { r.n++; r.d = HARD; }
export function currentStale(s) { const r = rec(s); if (r) r.d = HARD; }

// ---- the hour's reckoning ------------------------------------------------------------------------------------------------
const capOf = (b) => (rowOf(b) ? rowOf(b).store | 0 : 0);
/** Bring the accumulators up to this tick: each has had its flow (units an hour) since r.t. Stored is kept in units x HOUR. */
function reckon(s, r) {
  const el = s.tick - r.t;
  r.t = s.tick;
  if (el > 0) for (const e of r.s) if (e[2]) { const b = s.bld[e[0]]; e[1] = Math.max(0, Math.min(capOf(b) * HOUR, e[1] + e[2] * el)); }
}
const storedU = (e) => Math.floor(e[1] / HOUR);
const accRow = (r, id) => getKey(r.s, id) || putKey(r.s, [id, 0, 0]);
const cirRow = (r, root) => getKey(r.c, root) || putKey(r.c, [root, 0, 0, 0, 0, 0, 0, 0, 0]);   // [root, cut, short h, enough h, over h, told, made, asked, served]
const TOLD_SHORT = 1, TOLD_OVER = 2;
/** Serve asks [safety, food, work] out of `have`; -> { pct: [3], used }. */
function share(asks, have, cut) {
  const pct = [0, 0, 0];
  let left = have, used = 0;
  for (let g = 0; g < NO; g++) {
    if ((cut >= 1 && g === WORK) || (cut >= 2 && g === FOOD)) continue;
    const n = asks[g];
    pct[g] = n > 0 ? Math.min(100, Math.floor((left * 100) / n)) : left > 0 ? 100 : 0;
    const u = Math.min(left, n);
    left -= u; used += u;
  }
  return { pct, used };
}
/** Work out every circuit: who gets how much until the next time. hour: it is a new hour (the breaker counts them). */
export function solve(s, hour = false) {
  const r = rec(s);
  if (!r) return;
  const T = topo(s);
  reckon(s, r);
  r.d = 0;
  // 1. what is asked; a dynamo whose circuit asks nothing and has nothing to fill turns free
  const work = [], idle = [];
  for (const g of T.list) {
    const row = cirRow(r, g.root), asks = [0, 0, 0], each = [];
    for (const id of g.use) { const b = s.bld[id]; if (!needsCurrent(b)) continue; const n = askNow(s, b), o = orderIx(s, b); asks[o] += n; each.push([id, o]); }   // a joint asks nothing
    let stored = 0, room = 0;
    for (const id of g.acc) { const e = accRow(r, id); e[2] = 0; if (isFlooded(s, id)) continue; stored += storedU(e); room += Math.ceil((capOf(s.bld[id]) * HOUR - e[1]) / HOUR); }
    const every = asks[0] + asks[1] + asks[2];   // what the breaker holds back counts: the dynamo must show that it could feed it again
    if (!every && !room) idle.push(...g.dyn);
    work.push({ g, row, asks, each, stored, room, all: every });
  }
  idle.sort((a, b) => a - b);
  const moved = idle.length !== r.i.length || idle.some((id, k) => id !== r.i[k]);
  if (moved) { r.i = idle; r.k++; }
  if (hour || moved) reloadLoads(s);
  // 2. what is made, who gets it, what is stored
  const p = [];
  for (const c of work) {
    const { g, row, asks } = c;
    let make = 0;
    for (const id of g.dyn) make += madeBy(s, s.bld[id]);
    row[6] = make; row[7] = c.all;
    const have = (m) => Math.min(WIRE.carry, m + c.stored);
    let q = share(asks, have(make), row[1]);
    if (hour) {
      const was = row[1];
      breakerHour(s, c, make, q);
      if (row[1] !== was) q = share(asks, have(make), row[1]);
    }
    row[8] = q.used;
    let flow = Math.min(make, WIRE.carry) - q.used;
    for (const id of g.acc) {
      if (!flow) break;
      if (isFlooded(s, id)) continue;
      const e = accRow(r, id), room = Math.ceil((capOf(s.bld[id]) * HOUR - e[1]) / HOUR);
      const f = flow > 0 ? Math.min(flow, room) : -Math.min(-flow, storedU(e));
      e[2] = f; flow -= f;
    }
    for (const [id, o] of c.each) { const b = s.bld[id], v = !done(b) || isFlooded(s, id) || stoppedNow(s, b) ? 0 : q.pct[o]; if (v) p.push([id, v]); }
  }
  p.sort((a, b) => a[0] - b[0]);
  if (r.c.length > work.length) { const keep = new Set(work.map((c) => c.g.root)); r.c = r.c.filter((e) => keep.has(e[0])); }
  if (p.length !== r.p.length || p.some((e, k) => e[0] !== r.p[k][0] || e[1] !== r.p[k][1])) { r.p = p; r.k++; }
}
/** What dynamo b makes now. */
function madeBy(s, b) { if (!done(b) || isFlooded(s, b.id)) return 0; const sh = powerShare(s, b); return sh > 0 ? Math.floor((rowOf(b).make * sh) / 100) : 0; }
/** One hour of a circuit's breaker. */
function breakerHour(s, c, make, q) {
  const { row, asks, all, g } = c, limit = Math.floor((WIRE.carry * WIRE.tripPct) / 100);
  const enough = make >= all && all <= limit;
  if (row[1]) {
    row[3] = enough ? row[3] + 1 : 0;
    if (row[3] >= CURRENT.backH) { row[1] = 0; row[3] = 0; row[2] = 0; row[4] = 0; }
  }
  row[4] = all > limit ? row[4] + 1 : 0;
  if (row[4] >= CURRENT.overH && row[1] < 2) { row[1] = 2; row[2] = 0; row[3] = 0; row[4] = 0; tell(s, c, TOLD_OVER, make); return; }
  const live = asks[SAFETY] + (row[1] < 2 ? asks[FOOD] : 0) + (row[1] < 1 ? asks[WORK] : 0);
  row[2] = q.used < live && !c.stored && g.dyn.length ? row[2] + 1 : 0;   // a wire nobody makes current for is not short, it is new
  if (row[2] < CURRENT.shortH || row[1]) return;
  if (asks[WORK]) row[1] = 1;
  row[2] = 0; row[3] = 0;
  tell(s, c, TOLD_SHORT, make);
}
function tell(s, c, bit, make) {
  const { g, row, asks, all } = c;
  if (row[5] & bit) return;
  row[5] |= bit;
  const b = s.bld[g.dyn[0] ?? g.root], over = bit === TOLD_OVER;
  const args = { name: nameOf(b).toLowerCase(), x: b.x, y: b.y, h: CURRENT.shortH, use: all, make, n: WIRE.carry };
  sendLetter(s, 'incident', { inc: over ? 'breakerover' : 'breakershort', title: over ? WD.overTitle : WD.shortTitle,
    text: fill(over ? WD.overText : asks[WORK] ? WD.shortText : WD.shortNoWork, args), data: { k: 'breaker', bld: b.id, x: b.x, y: b.y, z: b.z | 0 } });
}
/** Tap: set the breaker of the circuit b is on. */
export function setBreaker(s, b) {
  const o = bldOf(s, b), T = topo(s), g = T && o ? T.of.get(o.id) : null;
  if (!g) return no('noCircuit');
  const row = cirRow(rec(s), g.root);
  if (!row[1]) return no('notTripped');
  row[1] = 0; row[2] = 0; row[3] = 0; row[4] = 0; row[5] = 0;
  solve(s);
  return { ok: true };
}

// ---- the way of a wire ---------------------------------------------------------------------------------------------------
const cellsOf = (b) => { const [x0, y0, x1, y1] = rectOf(b), z = (b.z | 0) * PLANE, o = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push(z + y * W + x); return o; };
/** Tiles between the nearest sides of two machines: [flat, levels]. */
function gapOf(a, b) {
  const A = rectOf(a), B = rectOf(b);
  return [Math.max(0, B[0] - A[2], A[0] - B[2]) + Math.max(0, B[1] - A[3], A[1] - B[3]), Math.abs((a.z | 0) - (b.z | 0))];
}
const chebGap = (a, b) => { const A = rectOf(a), B = rectOf(b); return Math.max(0, B[0] - A[2], A[0] - B[2], B[1] - A[3], A[1] - B[3]); };
/** What a wire pays to lie on voxel i: least along a wall, then on open floor, then inside a wall, then in the air; 0 never. */
function wayCost(s, i) {
  const t = s.L.terrain[i];
  if (t === TER.VOID || t === TER.LAVA || (s.L.fluid && (s.L.fluid[i] & 8) && (s.L.fluid[i] & 7))) return 0;
  if (t === TER.AIR && !s.L.floor[i]) return 16;
  if (TER_WATER[t]) return 15;
  if (solid(s, i)) return 13;
  const c = i % PLANE, x = c % W, y = (c / W) | 0;
  return (x > 0 && solid(s, i - 1)) || (x < W - 1 && solid(s, i + 1)) || (y > 0 && solid(s, i - W)) || (y < H - 1 && solid(s, i + W)) ? 10 : 12;
}
function solid(s, i) {
  if (TER_OPAQUE[s.L.terrain[i]]) return true;
  const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null;
  return done(b) && hasFlag(structDef(b.def), 'wall');
}
const PAD = 5, UP = 14, BUCKETS = 32;
/** The voxels of a wire from a to b (both ends included), or null when there is none within WIRE.max tiles. */
export function wayFor(s, a, b) {
  const [flat, up] = gapOf(a, b);
  if (flat + up > WIRE.max) return null;
  const way = search(s, a, b, false);
  return way && way.length - 1 <= WIRE.max ? way : search(s, a, b, true);
}
function search(s, a, b, plain) {
  const A = rectOf(a), B = rectOf(b), z0 = Math.min(a.z | 0, b.z | 0), z1 = Math.max(a.z | 0, b.z | 0);
  const x0 = Math.max(0, Math.min(A[0], B[0]) - PAD), x1 = Math.min(W - 1, Math.max(A[2], B[2]) + PAD);
  const y0 = Math.max(0, Math.min(A[1], B[1]) - PAD), y1 = Math.min(H - 1, Math.max(A[3], B[3]) + PAD);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h * (z1 - z0 + 1);
  const cost = new Int32Array(n).fill(0x7fffffff), from = new Int8Array(n).fill(-1);
  const at = (i) => { const c = i % PLANE; return ((((i / PLANE) | 0) - z0) * h + ((c / W) | 0) - y0) * w + (c % W) - x0; };
  const q = Array.from({ length: BUCKETS }, () => []), goal = new Set(cellsOf(b));
  let left = 0;
  for (const i of cellsOf(a)) { cost[at(i)] = 0; q[0].push(i); left++; }
  for (let d = 0; left > 0; d++) {
    const l = q[d % BUCKETS];
    for (let k = 0; k < l.length; k++) {
      const i = l[k], ii = at(i);
      left--;
      if (cost[ii] !== d) continue;
      if (goal.has(i)) {
        const out = [i];
        for (let c = i, cc = ii; from[cc] >= 0; cc = at(c)) { const f = from[cc]; c -= DX[f] + DY[f] * W + DZ[f] * PLANE; out.push(c); }
        return out.reverse();
      }
      const c = i % PLANE, x = c % W, y = (c / W) | 0, z = (i / PLANE) | 0;
      for (let f = 0; f < 6; f++) {
        const nx = x + DX[f], ny = y + DY[f], nz = z + DZ[f];
        if (nx < x0 || nx > x1 || ny < y0 || ny > y1 || nz < z0 || nz > z1) continue;
        const j = nz * PLANE + ny * W + nx, v = goal.has(j) ? 10 : wayCost(s, j);
        if (!v) continue;
        const nd = d + (plain ? 1 : f > 3 ? v + UP : v), jj = at(j);
        if (nd >= cost[jj]) continue;
        cost[jj] = nd; from[jj] = f; q[nd % BUCKETS].push(j); left++;
      }
    }
    l.length = 0;
  }
  return null;
}
const copperFor = (n) => Math.max(1, Math.ceil(n / WIRE.perCopper));

// ---- the stock -----------------------------------------------------------------------------------------------------------
const split = (key) => { const [k, m] = key.split(':'); return { k, m: m || null }; };
const fits = (s, it, g) => !!it && it.k === g.k && !it.f && (!g.m || it.m === g.m) && inStockpile(s, stackTile(it));
const haveOf = (s, key) => { const g = split(key); let n = 0; for (const it of s.items) if (fits(s, it, g)) n += it.n; return n; };
function pay(s, cost) {
  for (const key of Object.keys(cost)) { const g = split(key); let left = cost[key]; for (let id = 0; id < s.items.length && left > 0; id++) if (fits(s, s.items[id], g)) { const b = take(s, id, left); if (b) left -= b.n; } }
}
/** Lay cost beside machine b. */
function giveBack(s, cost, b) { for (const key of Object.keys(cost)) { const g = split(key); if (cost[key] > 0) spawn(s, g.k, g.m, 0, cost[key], b.x, b.y, { z: b.z | 0 }); } }
const itemName = (key) => { const g = split(key), d = itemDefOf(g.k); return (g.m ? `${g.m} ` : '') + ((d && d.name) || g.k).toLowerCase(); };

// ---- wires ---------------------------------------------------------------------------------------------------------------
const wireOf = (r, a, b) => r.w.find((e) => e[0] === Math.min(a, b) && e[1] === Math.max(a, b)) || null;
const onWire = (r, id) => r.w.some((e) => e[0] === id || e[1] === id);
export function wireCheck(s, a, b) {
  const p = bldOf(s, a), q = bldOf(s, b);
  if (!p || !q) return no('gone');
  if (p === q) return no('same');
  if (!knows(s, 'electricity')) return no('unknown');
  if (!done(p) || !done(q)) return no('unbuilt');
  for (const o of [p, q]) if (!isElectric(o)) return no(motorRow(o) ? 'wantMotor' : 'notElectric', {}, { id: o.id });
  const T = topo(s), g = T ? T.of.get(p.id) : null;
  if (g && g === T.of.get(q.id)) return no('joined');
  const [flat, up] = gapOf(p, q);
  if (flat + up > WIRE.max) return no('far', { n: WIRE.max });
  const path = wayFor(s, p, q);
  if (!path) return no('noWay');
  const n = path.length - 1, c = copperFor(n), cost = { 'ingot:copper': c }, have = haveOf(s, 'ingot:copper');
  if (have < c) return no('copper', { n: c, have }, { cost, path, n });
  return { ok: true, why: null, text: '', cost, path, n };
}
/** Lay a wire between machines a and b. auto: the hold did it by itself. */
function lay(s, a, b, auto) {
  const v = wireCheck(s, a, b);
  if (!v.ok) return v;
  const r = ensure(s), lo = Math.min(a, b), hi = Math.max(a, b), path = lo === a ? v.path : v.path.slice().reverse();
  let steps = '';
  for (let k = 1; k < path.length; k++) { const d = path[k] - path[k - 1]; for (let f = 0; f < 6; f++) if (d === DX[f] + DY[f] * W + DZ[f] * PLANE) { steps += STEP[f]; break; } }
  pay(s, v.cost);
  // the circuits it joins keep the harder breaker state of the two
  const T = topo(s), rows = [a, b].map((id) => (T.of.get(id) ? getKey(r.c, T.of.get(id).root) : null)).filter(Boolean);
  r.w.push([lo, hi, path[0], steps, auto ? 1 : 0]);
  r.w.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  changed(s, r);
  if (rows.length) {
    const g = topo(s).of.get(a), cut = Math.max(...rows.map((e) => e[1])), told = rows.reduce((n, e) => n | e[5], 0);
    for (const e of rows) dropKey(r.c, e[0]);
    putKey(r.c, [g.root, cut, 0, 0, 0, told, 0, 0, 0]);
  }
  return { ok: true, n: v.n, cost: v.cost };
}
/** Take wire e away; its copper falls beside building `at` (null: it is lost). */
function strip(s, r, e, at) {
  const T = topo(s), old = T.of.get(e[0]), row = old ? getKey(r.c, old.root) : null;
  r.w.splice(r.w.indexOf(e), 1);
  changed(s, r);
  if (at) giveBack(s, { 'ingot:copper': copperFor(e[3].length) }, at);
  // both halves of a split circuit keep its breaker as it was
  if (row) {
    const now = topo(s), roots = new Set([e[0], e[1]].map((id) => (now.of.get(id) ? now.of.get(id).root : -1)));
    dropKey(r.c, row[0]);
    for (const k of roots) if (k >= 0) putKey(r.c, [k, ...row.slice(1)]);
  }
}
const leave = (r, id, on) => { const k = r.x.indexOf(id); if (on && k < 0) { r.x.push(id); r.x.sort((p, q) => p - q); } else if (!on && k >= 0) r.x.splice(k, 1); };

/** A machine is new on the scene (built, or its motor fitted): find it a wire. */
function autoWire(s, b) {
  const r = ensure(s);
  if (r.x.includes(b.id) || !knows(s, 'electricity')) return;
  const near = (test) => s.bld.filter((o) => o && o !== b && done(o) && (o.z | 0) === (b.z | 0) && isElectric(o) && test(o) && chebGap(o, b) <= WIRE.auto).sort((p, q) => chebGap(p, b) - chebGap(q, b) || p.id - q.id);
  const join = (o) => {
    if (!space || !space(s, o, b, WIRE.auto + 4)) return false;
    const v = lay(s, o.id, b.id, true);
    if (!v.ok) return false;
    if (!r.auto) {
      r.auto = 1;
      sendLetter(s, 'minor', { inc: 'wireauto', title: WD.autoTitle, text: fill(WD.autoText, { a: nameOf(o).toLowerCase(), b: nameOf(b).toLowerCase(), n: v.cost['ingot:copper'] }), data: { k: 'wireauto', bld: b.id, to: o.id, x: b.x, y: b.y, z: b.z | 0 } });
    }
    return true;
  };
  if (!onWire(r, b.id)) for (const o of near((o) => onWire(r, o.id) || isDynamo(o))) if (join(o)) break;
  // what stood there before the first dynamo came
  if (isDynamo(b)) for (const o of near((q) => !onWire(r, q.id) && !r.x.includes(q.id))) join(o);
}
let space = null;   // world/sensors.js sameSpace

/** Every wire, its way worked out once. */
export function wires(s, z = null) {
  const T = topo(s);
  if (!T) return [];
  if (!T.paths) T.paths = T.r.w.map((e) => { const path = pathOf(e), zs = new Set(path.map((i) => (i / PLANE) | 0)); return { a: e[0], b: e[1], path, zs, auto: !!e[4] }; });
  const live = new Map(T.list.map((g) => { const row = getKey(T.r.c, g.root); return [g, !!row && (row[6] > 0 || g.acc.some((id) => { const e = getKey(T.r.s, id); return !!e && e[1] >= HOUR; }))]; }));
  const out = [];
  for (const e of T.paths) if (z === null || z === undefined || e.zs.has(z)) out.push({ a: e.a, b: e.b, path: e.path, auto: e.auto, on: !!live.get(T.of.get(e.a)) });
  return out;
}

// ---- motors --------------------------------------------------------------------------------------------------------------
/** The drive row of a machine a motor fits, or null. */
const motorRow = (b) => { const p = b && !rowOf(b) ? POWER_ROW(b.def) : null; return p && p.use > 0 ? p : null; };
export function canMotor(s, b) {
  const o = bldOf(s, b), cost = { ...MOTOR.cost };
  if (!o) return no('gone', {}, { cost });
  if (rowOf(o)) return no('isElectric', {}, { cost });
  if (!motorRow(o)) return no('noShaftUse', {}, { cost });
  if (o.motor === 1) return no('hasMotor', {}, { cost });
  if (!knows(s, 'motors')) return no('noMotors', {}, { cost });
  if (!done(o)) return no('unbuilt', {}, { cost });
  for (const key of Object.keys(cost)) if (haveOf(s, key) < cost[key]) return no('stock', { what: itemName(key) }, { cost });
  return { ok: true, why: null, text: '', cost };
}
function setMotor(s, id, on) {
  const b = bldOf(s, id);
  if (!b) return no('gone');
  if (on) {
    const v = canMotor(s, b);
    if (!v.ok) return v;
    pay(s, v.cost);
    b.motor = 1;
    const r = ensure(s);
    changed(s, r); markPowerDirty(s);
    autoWire(s, b);
    solve(s);
    return { ok: true, cost: v.cost, wired: onWire(r, b.id) };
  }
  if (b.motor !== 1) return no('hasNoMotor');
  const r = ensure(s), mine = r.w.filter((e) => e[0] === b.id || e[1] === b.id);
  if (mine.length === 1) strip(s, r, mine[0], b);   // the end of a line goes with it; a wire that goes on to others stays
  b.motor = null;
  dropKey(r.o, b.id); leave(r, b.id, false);
  giveBack(s, MOTOR.cost, b);
  changed(s, r); markPowerDirty(s);
  solve(s);
  return { ok: true };
}

// ---- reads ---------------------------------------------------------------------------------------------------------------
export function currentOf(s, b) { const r = rec(s), o = r ? bldOf(s, b) : null, e = o ? getKey(r.p, o.id) : null; return e ? e[1] : 0; }
export const dynamoIdle = (s, b) => { const r = rec(s), o = r ? bldOf(s, b) : null; return !!o && r.i.includes(o.id); };
/** What accumulator b holds now: { stored, cap } in units. */
export function storedIn(s, b) {
  const r = rec(s), o = bldOf(s, b), cap = o ? capOf(o) : 0, e = r && o ? getKey(r.s, o.id) : null;
  return { stored: e ? Math.floor(Math.max(0, Math.min(cap * HOUR, e[1] + e[2] * Math.max(0, s.tick - r.t))) / HOUR) : 0, cap };
}
function describe(s, r, g) {
  const row = getKey(r.c, g.root) || [g.root, 0, 0, 0, 0, 0, 0, 0, 0], need = [0, 0, 0], short = [];
  let stored = 0, cap = 0, flow = 0;
  for (const id of g.acc) { const v = storedIn(s, id), e = getKey(r.s, id); stored += v.stored; cap += v.cap; flow += e ? e[2] : 0; }
  for (const id of g.use) { const b = s.bld[id], n = needsCurrent(b) ? askNow(s, b) : 0; need[orderIx(s, b)] += n; if (n && currentOf(s, b) < 100) short.push(nameOf(b)); }
  return { id: g.root, make: row[6], use: row[7], served: row[8], stored, cap, tripped: row[1] === 1 ? 'work' : row[1] ? 'all' : null, parts: g.ids.slice(), short, dynamos: g.dyn.slice(), carry: WIRE.carry, flow, need };
}
export function circuitOf(s, b) { const T = topo(s), o = T ? bldOf(s, b) : null, g = o ? T.of.get(o.id) : null; return g ? describe(s, T.r, g) : null; }
export function circuits(s) { const T = topo(s); return T ? T.list.map((g) => describe(s, T.r, g)) : []; }

const why = (x, fix = null, args = {}) => ({ key: `elec.why.${x}`, args, fix, text: fill(WD.why[x], args) });
export function currentWhy(s, b) {
  const o = bldOf(s, b);
  if (!done(o) || !isElectric(o)) return null;
  if (flooded(s, o)) return why('flooded');
  const T = topo(s), g = T ? T.of.get(o.id) : null, row = g ? getKey(T.r.c, g.root) : null, cut = row ? row[1] : 0;
  if (isDynamo(o)) {
    if (!netOf(s, o)) return why('noShaft', 'axle');
    if (!g) return why('dynLoose', 'wire');
    if (T.r.i.includes(o.id)) return null;   // nobody asks: it turns free
    const sh = powerShare(s, o);
    if (sh <= 0) return why('dynStill', 'wheel');
    return sh < 100 && row && row[7] > row[6] ? why('dynSlow', 'wheel', { n: sh }) : null;
  }
  if (isAccumulator(o)) return !g ? why('accLoose', 'wire') : g.dyn.length ? null : why('noDynamo', 'dynamo');
  if (stoppedNow(s, o)) return null;   // world/sensors.js mechWhy says which lever
  if (!g) return why('noWire', 'wire');
  if (cut && orderIx(s, o) > 2 - cut) return why(cut === 1 ? 'tripped' : 'overload', 'breaker');
  const n = currentOf(s, o);
  if (n >= 100 || !askNow(s, o)) return null;
  if (n > 0) return why('short', 'dynamo', { n });
  if (!g.dyn.length) return why('noDynamo', 'dynamo');
  return row && row[6] > 0 ? why('short', 'dynamo', { n }) : why('still', 'wheel');
}

/** Take n stored units for machine b (an arc tower's shot). */
export function drawShot(s, b, n) {
  const r = rec(s), o = r ? bldOf(s, b) : null, g = o ? topo(s).of.get(o.id) : null;
  if (!g || !(n > 0) || !done(o) || isFlooded(s, o.id) || stoppedNow(s, o)) return false;   // a lever or a rule holds an arc tower still
  const row = getKey(r.c, g.root);
  if (row && row[1] && orderIx(s, o) > 2 - row[1]) return false;
  reckon(s, r);
  const l = g.acc.filter((id) => !isFlooded(s, id)).map((id) => accRow(r, id));
  if (l.reduce((q, e) => q + storedU(e), 0) < n) return false;
  let left = n;
  for (const e of l) { const u = Math.min(left, storedU(e)); e[1] -= u * HOUR; left -= u; if (!left) break; }
  if (!r.d) r.d = SOFT;   // there is room again: a dynamo that turned free starts up
  return true;
}

// ---- the tick, what is built and removed ---------------------------------------------------------------------------------
/** Slot 'mechanisms': on the hour, and after a change; a look at the water now and then. Nothing in a hold with no electric machine. */
export function currentSystem(s) {
  const r = rec(s);
  if (!r) return;
  const t = s.tick, hour = t % HOUR === 0, look = t % CURRENT.every === 0;
  if (look && s.L.fluid && r.w.length) {
    const f = [];
    for (const g of topo(s).list) for (const id of g.ids) { const b = s.bld[id]; if (done(b) && isElectric(b) && wetNow(s, b)) f.push(id); }
    f.sort((a, b) => a - b);
    if (f.length !== r.f.length || f.some((id, k) => id !== r.f[k])) { r.f = f; r.d = HARD; }
  }
  if (hour || r.d === HARD || (r.d && look)) solve(s, hour);
}
function onBuilt(s, b) {
  if (!done(b)) return;
  if (rowOf(b)) { if (!modernOn()) return; const r = ensure(s); autoWire(s, b); changed(s, r); } else if (rec(s) && POWER_ROW(b.def)) rec(s).d = HARD;
}
function onRemoved(s, b, destroyed) {
  const r = rec(s);
  if (!r) return;
  if (!isElectric(b) && !onWire(r, b.id)) { if (POWER_ROW(b.def)) r.d = HARD; return; }
  if (!destroyed && b.motor === 1) giveBack(s, MOTOR.cost, b);
  for (const e of r.w.filter((q) => q[0] === b.id || q[1] === b.id)) strip(s, r, e, destroyed ? null : b);
  for (const l of [r.o, r.s, r.p, r.c]) dropKey(l, b.id);
  for (const l of [r.x, r.i, r.f]) { const k = l.indexOf(b.id); if (k >= 0) l.splice(k, 1); }
  changed(s, r);
}

export function installCurrent({ knows: k = null, sameSpace = null } = {}) {
  if (k) knows = k;
  if (sameSpace) space = sameSpace;
  // power.js asks these; null while there is nothing electric
  MOTOR_HOOK.stamp = (s) => { const r = rec(s); return r ? r.k : 0; };
  MOTOR_HOOK.motors = (s) => { const r = rec(s), T = r && r.p.length ? topo(s) : null; return T ? r.p.filter((e) => hasMotor(s, e[0])) : null; };
  MOTOR_HOOK.free = (s, b) => { const r = rec(s); return !!r && (isDynamo(b) ? r.i.includes(b.id) || isFlooded(s, b.id) || !topo(s).of.has(b.id) : b.motor === 1 && !!getKey(r.p, b.id)); };
  MOTOR_HOOK.stale = (s) => { const r = rec(s); if (r && !r.d) r.d = SOFT; };
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'current')) registerSystem('mechanisms', 'current', currentSystem, 23);
  const cmd = (name, fn) => { if (COMMANDS[name]) registerApplier(name, (s, c) => { if (!modernOn()) return { ok: false, reason: WD.no.unknown }; const v = fn(s, c); return v.ok ? v : { ok: false, reason: v.text, why: v.why }; }); };
  cmd('motor', (s, c) => setMotor(s, c.id, c.on));
  cmd('wire', (s, c) => { const v = lay(s, c.a, c.b, false); if (v.ok) { const r = rec(s); leave(r, c.a, false); leave(r, c.b, false); solve(s); } return v; });
  cmd('unwire', (s, c) => {
    const r = rec(s), b = bldOf(s, c.a), l = !r ? [] : c.b === undefined || c.b === null ? r.w.filter((e) => e[0] === c.a || e[1] === c.a) : [wireOf(r, c.a, c.b)].filter(Boolean);
    if (!l.length) return no('noWireThere');
    for (const e of l) strip(s, r, e, b);
    for (const id of new Set(l.flatMap((e) => [e[0], e[1]]))) if (!onWire(r, id) && !isDynamo(s.bld[id])) leave(r, id, true);
    solve(s);
    return { ok: true, n: l.length };
  });
  cmd('breaker', (s, c) => setBreaker(s, c.id));
  cmd('currentorder', (s, c) => {
    const b = bldOf(s, c.id);
    if (!needsCurrent(b)) return no(b ? 'notElectric' : 'gone');
    const r = ensure(s);
    if (!c.to || c.to === orderMade(b)) dropKey(r.o, b.id); else putKey(r.o, [b.id, ORDERS.indexOf(c.to)]);
    solve(s);
    return { ok: true, order: orderOf(s, b) };
  });
}
