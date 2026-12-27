// Pipes, tanks, valves and steam (v0.10.2 PIPE; docs/SYSTEMS-V10.md stage 3; owner PIPE). Data: js/data/flow3.js
// (LIQ, PIPED, PIPE_MAT, PIPE, PIPE_BENCH) and the rows pipe, pipelag, valve, tank, grille, radiator, steamengine of
// js/data/structures/utility.js.
//
// THE LAYER. A pipe is a layer, like a floor: a finished piece is no building, holds no tile in rt.occ and changes no wall,
// floor or walk cost, so it runs under anything and through walls and rock. Its blueprint is a plain building record (def
// 'pipe', rot = what it is laid for, a PIPED number) that work/construct.js builds as any other; when it is done the piece is
// written here and the record goes. Pieces join on their four sides and straight up and down.
// A NETWORK is what is joined: pieces, tanks and open valves. It holds one thing. Pieces of unlike networks lie side by side
// and never mix, so a water line may run along a steam line; a machine on the wrong one says so (why 'mix'; Flush empties it).
// A MACHINE joins the pieces and tanks on its own tiles and on the four sides of them, and takes from (gives to) the network that
// holds what it needs (makes).
// PRESSURE is percent of a full network. Water fills the lowest level first, reaches a use only when it stands that high, and
// presses PIPE.head more for each level below its top. Over the limit of its weakest piece the pipe bursts: whoever stands beside
// it is hurt, water or steam comes out, that piece is broken. Nothing here ever lights a fire.
//
// Saved, plain JSON, made with the first piece or tank (save/fields.js):
//   s.colony.pipes     { v, c: change count, nx: next network id, p: [[voxel, mat, hp 0-100, lagged 0/1, net]] by voxel, t: [[bId, net]],
//                        x: the shut valves the networks were last worked out with }
//   s.colony.pipeNets  { v, n: [[net, kind, amount, moved in the last step, gases?]], u: [[bId, units it keeps, state]], b: [[broken voxel,
//                        units on their way out]], vs: [[bId, opens above percent]], gr: [[bId, depth]], fd: [[bId, 1 pushes]], fz: [[net, hours
//                        frozen]], w: [[net, bits told, tick]], led: { kind: [in, out to the world, used, lost] } }
// Everything else is worked out from these (view), so a loaded game goes on alike. No RNG: a hash picks the piece that breaks.
//
// READS (pure; the screen's too)
//   netAt(s, i)       the network on voxel i, or the one the machine there is on: { id, holds, amount, capacity, pressure, limit (both
//                     percent of full, at its worst place), sources [bId], uses [bId], leaks [voxel], size, at (a voxel of it), frozen,
//                     moved, why (a sentence or null), key, args, fix } or null
//   pipeNets(s)       all of them, the same shape     pipeAt(s, i)  { i, mat, st, net, hp, br, ice, leak, lag } or null
//   pipePieces(s, z)  the level's pieces, planned ones too, for engine/render/flow3.js layoutPipes
//   pipePart(b)       { out: [holds], in: [holds], any } for a building a pipe may join, or null
//   pipeWhy(s, b)     null | { key: 'flow3.why.<x>', args, fix, text }; mechWhy asks it first
//   pipeRoute(s, a, b, mat)   { path, cost: { key: n }, n, holds, mat } or { why }; a, b: building ids or { i: voxel }
//   pipeRefuse(s, i, mat)     why no pipe goes on voxel i, or null      pipeMats(s)  the pipes the hold can make
//   valveState(s, b) { shut, over, at, blow }    grilleState(s, b) { depth, way: 'out' | 'in' | null }    fanWay(s, b)   engineState(s, b)
//   ledger(s, holds)  { in, out, used, lost, held }: in = out + used + lost + held, always
// fix: 'mend' | 'lag' | 'relief' | 'flush' are ops of the `pipe` command and take { i } or { bId }; 'pipe' opens the pipe tool; 'pump',
//   'boiler', 'fuel', 'axle' name what is missing.
// THE COMMAND  { t: 'pipe', op, ... } (core/commands.js): lay { path, mat, holds? }, route { from, to, mat }, take { path }, flush, mend, lag,
//   relief { i | bId }, valve { bId, set: 'open' | 'shut' | 'over', at }, grille { bId, depth 0-7 }, fan { bId, set: 'draw' | 'push' }
//
// HOOKS for later stages: a new liquid or gas is a row of PIPED (a mixed network carries every row of GAS, new ones too); a new machine is a
// row of PARTS and a case in feed() or use(). The air a pipe takes or gives is world/gas.js's (takeGas, addGas, addWet; PIPE.gasUnit).

import { W, H, D, zS, PLANE, DX4, DY4, TER, TER_BUILDABLE, TER_WATER, TER_MINEABLE, getBit, setBit } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { bldById, registerSubMigration } from '../core/state.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { LIQ, PIPED, PIPE_MAT, PIPE, PIPE_BENCH } from '../../data/flow3.js';
import { structDef, hasFlag, allOf, materialDef } from './defs.js';
import { getKey, putKey, dropKey, worldRec, ensureWorld, hash3 } from './worldrec.js';
import { FL, setFluid, footprint as tilesOf } from './pass.js';
import { activate, fluidBlocked } from './fluids.js';
import { passable } from './terrain.js';
import { outdoorTemp } from './temperature.js';
import { PIPE_HOOK, isBoiler, boilerMinded, boilerWater, boilerState, BOILER, markLoadsStale, netOf, POWER_ROW } from './power.js';
import { PUMP_HOOK, PUMP, isPump, isWell, wellWatered, pumpPeriod, pumpIntake } from './pumps.js';
import { addBuilding, removeBuilding, checkPlace, atLevelOf, bindPipePlace } from '../core/apply.js';
import { sendLetter } from '../threat/letters.js';
import { knows } from './mechanisms.js';
import { RADIATOR } from './fuel.js';
import { FIELD_HOOK } from './plants.js';
import { gasAt, gasUnits, addGas, takeGas, addWet } from './gas.js';
import { damage } from '../people/health.js';
import { colTile } from '../work/reserve.js';
import { spawn as spawnItem } from '../work/items.js';
import { GAS } from '../../data/flow3.js';
import { CLIMATE } from '../../data/climate.js';   // v0.11 COLD

const WATER = 1, STEAM = 2, AIR = 3, NG = GAS.length;
const LOCKED = 2;
const DEP = PIPE.depth, UNIT = PIPE.gasUnit, WET = LIQ[0].perDepth / DEP;
const EMPTY_P = Object.freeze({ v: 1, c: 0, nx: 1, p: Object.freeze([]), t: Object.freeze([]), x: Object.freeze([]) });
const EMPTY_N = Object.freeze({ v: 1, n: Object.freeze([]), u: Object.freeze([]), b: Object.freeze([]), vs: Object.freeze([]), gr: Object.freeze([]), fd: Object.freeze([]), fz: Object.freeze([]), w: Object.freeze([]), led: Object.freeze({}) });
const recP = (s) => (s && s.colony && s.colony.pipes) || EMPTY_P;
const recN = (s) => (s && s.colony && s.colony.pipeNets) || EMPTY_N;
/** The live records, made on first use (sim only). */
function ensure(s) {
  if (!s.colony.pipes) s.colony.pipes = { v: 1, c: 0, nx: 1, p: [], t: [], x: [] };
  if (!s.colony.pipeNets) s.colony.pipeNets = { v: 1, n: [], u: [], b: [], vs: [], gr: [], fd: [], fz: [], w: [], led: {} };
  return s.colony.pipes;
}
export const hasPipes = (s) => recP(s).p.length > 0 || recP(s).t.length > 0;
const zOf = (i) => (i / PLANE) | 0, xOf = (i) => i % W, yOf = (i) => ((i % PLANE) / W) | 0;
const modeOf = (s, id) => { const e = getKey(worldRec(s).mech, id); return e ? e[1] | 0 : 0; };
const nameOf = (b) => ((b && structDef(b.def)) || { name: 'machine' }).name.toLowerCase();
const kindNo = (id) => { for (let k = 1; k < PIPED.length; k++) if (PIPED[k].id === id) return k; return 0; };
const holdsOf = (k) => (k ? PIPED[k].id : null);
const DIRS = 6;
/** The neighbour of voxel i on side d (0 N, 1 E, 2 S, 3 W, 4 up, 5 down), or -1. */
function side(i, d) {
  if (d === 4) return zOf(i) + 1 < D ? i + PLANE : -1;
  if (d === 5) return i - PLANE;   // below 0 off the map
  const x = xOf(i) + DX4[d], y = yOf(i) + DY4[d];
  return x < 0 || y < 0 || x >= W || y >= H ? -1 : i + DY4[d] * W + DX4[d];
}

// ---- materials -------------------------------------------------------------------------------------------------------------
const CLS = new Map();
/** The pipe class of a material: 'wood' | 'copper' | 'iron'. */
export function pipeClass(mat) {
  let c = CLS.get(mat);
  if (c) return c;
  const m = materialDef(mat);
  c = !m || m.group === 'wood' ? 'wood' : PIPE_MAT.iron.of.includes(mat) ? 'iron' : 'copper';
  CLS.set(mat, c);
  return c;
}

// ---- what a pipe may join ----------------------------------------------------------------------------------------------------
const part = (out, inn, any = false) => Object.freeze({ out: Object.freeze(out), in: Object.freeze(inn), any });
const PARTS = Object.freeze({
  boiler: part(['steam'], ['water']), steamengine: part([], ['steam']), radiator: part([], ['steam']),
  bellowsfan: part(['air'], ['air']), tank: part([], [], true), valve: part([], [], true), grille: part([], [], true),
  compressor: part(['air'], []),   // v0.11 COLD
});
const PUMP_PART = part(['water'], []), WET_PART = part([], ['water']);
/** What building b gives a pipe and takes from one, or null. */
export function pipePart(b) {
  if (!b) return null;
  const p = PARTS[b.def];
  if (p) return p;
  if (isPump(b)) return PUMP_PART;
  return PIPE_BENCH[b.def] || hasFlag(structDef(b.def), 'bath') ? WET_PART : null;
}
export const isValve = (b) => !!b && b.def === 'valve';
export const isGrille = (b) => !!b && b.def === 'grille';
export const isTank = (b) => !!b && b.def === 'tank';
/** The new machines a lever or a sensor can hold still (sensors.js isRunner): mode 2 shuts a valve or grille, stops an engine or radiator. */
export const isPipeRunner = (b) => !!b && (b.def === 'valve' || b.def === 'grille' || b.def === 'radiator' || b.def === 'steamengine');
const isPiece = (b) => !!b && (b.def === 'pipe' || b.def === 'pipelag');
const kindsOf = (b) => { const p = pipePart(b); return p ? [...p.out, ...p.in] : []; };
/** Every voxel of b and of its four sides, on its level: where a pipe joins it. Ascending within each part. */
function reachOf(s, b) {
  const own = tilesOf(s, b), out = own.slice(), at = new Set(own);
  for (const i of own) for (let d = 0; d < 4; d++) { const j = side(i, d); if (j >= 0 && !at.has(j)) { at.add(j); out.push(j); } }
  return out;
}

// ---- the graph ---------------------------------------------------------------------------------------------------------------
const shutValve = (s, b) => isValve(b) && b.st === 'done' && modeOf(s, b.id) === LOCKED;
/** The shut valves, as building ids: the networks are worked out again when this list changes. */
function shutList(s) { const out = []; for (const e of worldRec(s).mech) if (e[1] === LOCKED && isValve(bldById(s, e[0]))) out.push(e[0]); return out; }
/**
 * The pieces and tanks as nodes: { nodes: [{ i, z, m (times one tile of pipe), lim, flow, net, tank: bId | -1, e (piece row), iso }], at: voxel -> node }.
 * Broken pieces are no nodes. A piece under a tank joins it.
 */
function graph(s) {
  const P = recP(s), nodes = [], at = new Map(), tankAt = new Map(), iso = new Set();
  for (const id of P.x) { const b = bldById(s, id); if (b) iso.add((b.z | 0) * PLANE + b.y * W + b.x); }
  for (const e of P.p) {
    if (e[2] <= 0) continue;
    const c = PIPE_MAT[pipeClass(e[1])];
    at.set(e[0], nodes.length);
    nodes.push({ i: e[0], z: zOf(e[0]), m: 1, lim: c.limit, flow: c.flow, net: e[4], tank: -1, e, iso: iso.has(e[0]), cls: c.id });
  }
  for (const e of P.t) {
    const b = bldById(s, e[0]);
    if (!b || !isTank(b)) continue;
    const k = nodes.length, own = tilesOf(s, b);
    for (const i of own) tankAt.set(i, k);
    nodes.push({ i: own[0], z: b.z | 0, m: PIPE.tank, lim: 1e6, flow: 1e6, net: e[1], tank: b.id, e, iso: false, own, cls: null });
  }
  return { nodes, at, tankAt };
}
/** The nodes node k joins if their contents allow, ascending by side. */
function joins(g, k, out) {
  out.length = 0;
  const n = g.nodes[k];
  if (n.iso) return out;
  const add = (j) => { if (j !== undefined && j !== k && !g.nodes[j].iso && !out.includes(j)) out.push(j); };
  if (n.tank < 0) {
    add(g.tankAt.get(n.i));
    for (let d = 0; d < DIRS; d++) { const j = side(n.i, d); if (j < 0) continue; add(g.at.get(j)); if (d < 4) add(g.tankAt.get(j)); }
    return out;
  }
  for (const i of n.own) { add(g.at.get(i)); for (let d = 0; d < 4; d++) { const j = side(i, d); if (j >= 0) { add(g.at.get(j)); add(g.tankAt.get(j)); } } }
  return out;
}

/** May a pipe of class cls hold kind k? */
const fits = (k, cls) => !k || cls === null || PIPED[k].mats.includes(cls);
/** Work the networks out again after a change: what each held is shared over what it became, by room. */
function settle(s) {
  const P = recP(s), R = recN(s);
  P.x = shutList(s);
  const g = graph(s), N = g.nodes, comp = new Int32Array(N.length).fill(-1), comps = [], nb = [];
  const kindOfNet = (id) => { const e = getKey(R.n, id); return e ? e[1] : 0; };
  const order = N.map((_, k) => k).sort((a, b) => (kindOfNet(N[a].net) ? 0 : 1) - (kindOfNet(N[b].net) ? 0 : 1) || a - b);
  for (const k0 of order) {
    if (comp[k0] >= 0) continue;
    const c = { k: kindOfNet(N[k0].net), nodes: [k0] };
    comp[k0] = comps.length;
    for (let q = 0; q < c.nodes.length; q++) for (const j of joins(g, c.nodes[q], nb)) {
      if (comp[j] >= 0) continue;
      const kj = kindOfNet(N[j].net);
      if ((kj && c.k && kj !== c.k) || !fits(c.k, N[j].cls)) continue;
      comp[j] = comps.length; c.nodes.push(j);
    }
    comps.push(c);
  }
  // each network keeps its lowest old id; a part split off takes a new one
  const used = new Set(), room = new Map();   // old net -> [[comp, its room there]]
  for (let q = 0; q < comps.length; q++) {
    const c = comps[q], ids = [...new Set(c.nodes.map((k) => N[k].net))].sort((a, b) => a - b);
    c.id = ids.find((id) => id > 0 && !used.has(id)) || 0;
    if (!c.id) { c.id = P.nx++; }
    used.add(c.id);
    c.amt = 0; c.gas = c.k === AIR ? new Array(NG).fill(0) : null; c.moved = 0;
    for (const k of c.nodes) { const l = room.get(N[k].net) || []; if (!l.length || l[l.length - 1][0] !== q) l.push([q, 0]); l[l.length - 1][1] += N[k].m; room.set(N[k].net, l); }
  }
  for (const e of R.n) {
    if (!(e[2] > 0)) continue;
    const l = room.get(e[0]);
    if (!l) { lose(R, e[1], e[2]); continue; }
    let tot = 0; for (const x of l) tot += x[1];
    const deal = (n, put) => { let left = n; for (const [q, m] of l) { const v = Math.floor((n * m) / tot); put(comps[q], v); left -= v; } if (left) put(comps[l[0][0]], left); };
    if (e[4]) for (let y = 0; y < NG; y++) deal(e[4][y], (c, v) => { c.gas[y] += v; c.amt += v; });
    else deal(e[2], (c, v) => { c.amt += v; });
    for (const [q] of l) comps[q].moved = Math.max(comps[q].moved, e[3] | 0);
  }
  for (let q = 0; q < comps.length; q++) for (const k of comps[q].nodes) { const n = N[k]; if (n.tank < 0) n.e[4] = comps[q].id; else n.e[1] = comps[q].id; }
  R.n = comps.map((c) => (c.gas ? [c.id, c.k, c.amt, c.moved, c.gas] : [c.id, c.k, c.amt, c.moved])).sort((a, b) => a[0] - b[0]);
  R.fz = R.fz.filter((e) => used.has(e[0])); R.w = R.w.filter((e) => used.has(e[0]));
  P.c++;
}
const VIEW = new WeakMap();   // s.colony.pipes -> { c, len, t, v }
/** Everything worked out from the saved record: nodes, networks, who joins what. Cached until a change. */
function view(s) {
  const P = recP(s), slot = (s.tick | 0) >> 7;
  let e = VIEW.get(P);
  if (e && e.c === P.c && e.s === s && e.slot === slot) return e.v;   // rebuilt now and then too: a mirror's buildings may land after its pipes
  const g = graph(s), N = g.nodes, nets = new Map();
  for (let k = 0; k < N.length; k++) {
    const n = N[k];
    let t = nets.get(n.net);
    if (!t) nets.set(n.net, (t = { id: n.net, nodes: [], m: 0, lv: [], lim: new Map(), at: n.i, size: 0, tanks: [], out: [], leaks: [], ends: [], ports: [] }));
    t.nodes.push(k); t.m += n.m;
    let l = t.lv.find((x) => x[0] === n.z); if (!l) t.lv.push((l = [n.z, 0])); l[1] += n.m;
    if (n.tank < 0) { t.size++; if (!(t.lim.get(n.z) <= n.lim)) t.lim.set(n.z, n.lim); if (n.e[2] < PIPE.leakHp) t.leaks.push(n.i); } else t.tanks.push(n.tank);
  }
  for (const t of nets.values()) t.lv.sort((a, b) => a[0] - b[0]);
  // a break leaves its neighbours open: they pour out there until it is mended
  const broken = new Set();
  for (const p of P.p) if (p[2] <= 0) broken.add(p[0]);
  for (const i of broken) for (let d = 0; d < DIRS; d++) { const j = side(i, d), k = j >= 0 ? g.at.get(j) : undefined; if (k !== undefined && !N[k].iso) { const t = nets.get(N[k].net); if (!t.ends.includes(i)) t.ends.push(i); } }
  // the machines: the networks each touches, in the order of its own tiles, then its sides
  const ports = new Map(), valves = [];
  if (N.length) for (const b of s.bld) {
    if (!b || b.st !== 'done' || isPiece(b)) continue;
    const p = pipePart(b);
    if (!p) continue;
    if (isValve(b)) { valves.push(b.id); continue; }
    if (isTank(b)) continue;
    const l = [];
    for (const i of reachOf(s, b)) for (const k of [g.at.get(i), g.tankAt.get(i)]) if (k !== undefined && !N[k].iso && !l.some((x) => x.net === N[k].net)) l.push({ net: N[k].net, k });
    if (l.length) { ports.set(b.id, l); for (const x of l) nets.get(x.net).ports.push(b.id); }
  }
  const v = { g, nets, ports, valves, broken };
  VIEW.set(P, { c: P.c, s, slot, v });
  return v;
}

// ---- amounts -----------------------------------------------------------------------------------------------------------------
const led = (R, k) => R.led[PIPED[k].id] || (R.led[PIPED[k].id] = [0, 0, 0, 0]);
const lose = (R, k, n) => { if (n > 0 && k) led(R, k)[3] += n; };
const capOf = (t, k) => t.m * (k ? PIPED[k].cap : PIPED[WATER].cap);
const isLiquid = (k) => !k || PIPED[k].phase === 'liquid';
/** The room below level z: water stands over it only when there is more than this. */
function below(t, k, z) { if (!isLiquid(k)) return 0; let m = 0; for (const l of t.lv) if (l[0] < z) m += l[1]; return m * PIPED[k || WATER].cap; }
/** How much a use on level z can reach. */
const reach = (t, r, z) => Math.max(0, r[2] - below(t, r[1], z));
/** Pressure on level z, percent: how full it is, and for water the height it stands above. */
function pressAt(t, r, z) {
  const p = Math.floor((r[2] * 100) / capOf(t, r[1]));
  if (!isLiquid(r[1]) || !(r[2] > 0)) return p;
  let top = t.lv[0][0], m = 0;
  const cap = PIPED[r[1] || WATER].cap;
  for (const l of t.lv) { if (r[2] > m * cap) top = l[0]; m += l[1]; }
  return top > z ? p + PIPE.head * (top - z) : p;
}
/** The worst strain of the network: { z, p, lim, r: percent of the limit }. */
function strain(t, r) {
  let w = { z: t.lv.length ? t.lv[0][0] : 0, p: 0, lim: 100, r: -1 };
  for (const [z] of t.lv) { const lim = t.lim.get(z); if (!lim) continue; const p = pressAt(t, r, z), q = Math.floor((p * 100) / lim); if (q > w.r) w = { z, p, lim, r: q }; }
  if (w.r < 0) { const p = r[2] > 0 ? pressAt(t, r, w.z) : 0; w = { z: w.z, p, lim: PIPE_MAT.iron.limit, r: Math.floor((p * 100) / PIPE_MAT.iron.limit) }; }
  return w;
}
/** Take up to n units out of network row r: the units, or for a mixed gas the amounts of each. */
function takeOut(r, n) {
  n = Math.min(n, r[2]);
  if (n <= 0) return 0;
  if (r[4]) {
    const got = new Array(NG).fill(0); let left = n;
    for (let y = 0; y < NG; y++) { got[y] = Math.floor((r[4][y] * n) / r[2]); left -= got[y]; }
    for (let y = 0; y < NG && left > 0; y++) { const v = Math.min(left, r[4][y] - got[y]); got[y] += v; left -= v; }
    for (let y = 0; y < NG; y++) r[4][y] -= got[y];
    r[2] -= n;
    return got;
  }
  r[2] -= n;
  return n;
}
const flowCap = (v, k, kind) => Math.max(1, Math.floor((v.g.nodes[k].flow * PIPED[kind].cap * (PIPED[kind].rush || 1)) / PIPED[WATER].cap));
const userRow = (R, id) => getKey(R.u, id) || putKey(R.u, [id, 0, 0]);
const readUser = (s, id) => getKey(recN(s).u, id) || [id, 0, 0];
const frozenNet = (R, id) => { const e = getKey(R.fz, id); return !!e && e[1] > 0; };
/** The network of machine b that holds kind (an empty one only when it gives): { t, r, k } or null. */
function portFor(s, v, b, kind, gives = false) {
  const l = v.ports.get(b.id), R = recN(s);
  if (!l) return null;
  let free = null;
  for (const x of l) { const r = getKey(R.n, x.net); if (!r) continue; if (r[1] === kind) return { t: v.nets.get(x.net), r, k: x.k }; if (!r[1] && !free && v.nets.get(x.net).nodes.every((k) => fits(kind, v.g.nodes[k].cls))) free = { t: v.nets.get(x.net), r, k: x.k }; }
  return gives ? free : null;
}
/** Is b on a pipe that holds something else than kind? Its name, or null. */
function wrongPipe(s, v, b, kinds) {
  const l = v.ports.get(b.id); let bad = null;
  if (l) for (const x of l) { const r = getKey(recN(s).n, x.net); if (!r || !r[1] || kinds.includes(r[1])) return null; if (r[2] > 0 && !bad) bad = PIPED[r[1]].id; }
  return bad;
}
/** An empty network takes the kind of the first thing put in it. */
function claim(r, kind) { if (!r[1]) { r[1] = kind; if (PIPED[kind].mixed) r[4] = new Array(NG).fill(0); } }

// ---- the world's side --------------------------------------------------------------------------------------------------------
const GASES = GAS.map((g) => g.id);
/** Whoever stands on or beside voxel i is hurt: scalded by steam, struck by water or air. */
function hurt(s, i, k) {
  const z = zOf(i), x = xOf(i), y = yOf(i), hit = [];
  for (const c of s.col) if (c && !c.hp.dead && (c.z | 0) === z) { const j = colTile(c); if (Math.max(Math.abs(xOf(j) - x), Math.abs(yOf(j) - y)) <= 1) hit.push(c); }
  for (const c of hit) if (k === STEAM) damage(s, c, 'torso', 'burn', PIPE.scald); else damage(s, c, 'torso', 'blunt', PIPE.burstHurt);
}
/** Let n steam or a mix out into the air at voxel i. */
function vent(s, i, kind, got) { if (kind === STEAM) addGas(s, i, 'steam', got * UNIT); else for (let y = 0; y < NG; y++) if (got[y] > 0) addGas(s, i, GASES[y], got[y] * UNIT); }
/** Draw up to n units of the air at voxel i, as it is mixed there. */
function draw(s, i, n) {
  const out = new Array(NG).fill(0), has = GASES.map((g) => gasUnits(s, i, g)), tot = sumOf(has);
  for (let y = 0; y < NG; y++) {
    const w = tot > 0 ? Math.floor((n * has[y]) / tot) : y ? 0 : n;   // the sky: any amount of fresh air
    if (!(w > 0)) continue;
    const g = takeGas(s, i, GASES[y], w * UNIT), u = Math.floor(g / UNIT);
    if (g % UNIT) addGas(s, i, GASES[y], g % UNIT);
    out[y] = u;
  }
  return out;
}
const airAtPct = (s, i) => { const a = gasAt(s, i); return a ? a.pressure | 0 : 100; };
const sumOf = (a) => { let n = 0; for (const v of a) n += v; return n; };
/** Water on voxel i in depth steps (water terrain is deep and never runs out); -1: molten rock. */
function wetAt(s, i) {
  const f = s.L.fluid ? s.L.fluid[i] : 0;
  if (f & FL.EMBER) return -1;
  return (f & FL.DEPTH) || (TER_WATER[s.L.terrain[i]] ? 7 : 0);
}
/** Take one depth step off voxel i (a spring or a river tile stays as it is). */
function dip(s, i) {
  const f = s.L.fluid ? s.L.fluid[i] : 0, dep = f & FL.DEPTH;
  if (!dep || (f & FL.SOURCE)) return;
  setFluid(s, i, dep > 1 ? (f & ~FL.DEPTH) | (dep - 1) : 0);
  activate(s, i);
}
/** Pour one depth step on voxel i; false when there is no room. */
function pour(s, i) {
  if (!s.L.fluid || i < 0 || D <= 1 || fluidBlocked(s, i)) return false;
  const f = s.L.fluid[i];
  if ((f & FL.EMBER) || (f & FL.DEPTH) >= 7) return false;
  setFluid(s, i, (f & FL.SOURCE) | ((f & FL.DEPTH) + 1));
  activate(s, i);
  return true;
}
/** Where something let out at voxel i goes: i itself, or the first open tile beside it (a pipe in a wall), or -1. */
function outTile(s, i) {
  if (!fluidBlocked(s, i)) return i;
  for (let d = 0; d < 4; d++) { const j = side(i, d); if (j >= 0 && !fluidBlocked(s, j)) return j; }
  return -1;
}
/** Let up to n units of row r out at voxel i: water in whole depth steps through `keep` (units on their way), a gas at once. */
function spill(s, R, r, i, n, keep) {
  const k = r[1]; if (!k) return 0;
  const o = outTile(s, i), got = takeOut(r, n), u = Array.isArray(got) ? sumOf(got) : got;
  if (!u) return 0;
  if (isLiquid(k)) {
    keep[1] += u;
    while (keep[1] >= DEP) { keep[1] -= DEP; if (pour(s, o)) led(R, k)[1] += DEP; else lose(R, k, DEP); }
  } else { vent(s, o < 0 ? i : o, k, got); led(R, k)[1] += u; }
  return u;
}

// ---- one step ------------------------------------------------------------------------------------------------------------------
/** The tile a grille opens on: the one it faces, or its own when that is a wall. */
export function grilleTile(s, b) {
  const own = (b.z | 0) * PLANE + b.y * W + b.x, j = side(own, (b.rot | 0) & 3);
  return j < 0 || fluidBlocked(s, j) ? own : j;
}
export const grilleDepth = (s, b) => { const e = getKey(recN(s).gr, b.id); return e ? e[1] : 0; };
const fanPush = (s, b) => !!getKey(recN(s).fd, b.id);
function setVal(s, u, val, b) {
  if (u[2] === val) return;
  const was = u[2];
  u[2] = val;
  if (b.def === 'steamengine') markLoadsStale(s);
  if (b.def === 'radiator' && !was !== !val) s.rt.dirty.temperature = true;
}
/** What engine b must turn, percent of what it can: what its shafts use now, 0 with nothing on them. */
function engineLoad(s, b) {
  const n = netOf(s, b);
  if (!n || !(n.use > 0)) return 0;
  return Math.max(10, Math.min(100, Math.ceil((n.use * 100) / POWER_ROW('steamengine').make)));
}
const benchUsed = (s, b) => { for (const c of s.col) { const j = c && c.job, t = j && j.toils && j.toils[j.i]; if (t && t.b === b.id && t.t !== 'shift' && !(c.hp && c.hp.dead)) return true; } return false; };

/** Everything that gives to network t. */
function feed(s, R, v, t, r) {
  for (const id of t.ports) {
    const b = bldById(s, id);
    if (!b) continue;
    if (isBoiler(b)) {
      const p = portFor(s, v, b, STEAM, true), st = b.steam;
      if (!p || p.r !== r || !st || !(st.s > 0) || frozenNet(R, t.id)) continue;
      const w = strain(t, r).r;
      if (w >= PIPE.bankPct && boilerMinded(s, b)) continue;   // the stoker banks the fire
      const n = Math.min(w >= PIPE.warnPct ? PIPE.boilerHard : PIPE.boilerStep, st.s, flowCap(v, p.k, STEAM));
      claim(r, STEAM);
      st.s -= n; r[2] += n; led(R, STEAM)[0] += n; r[3] += n;
    } else if (isGrille(b)) grille(s, R, v, t, r, b);
    else if (b.def === 'bellowsfan') fan(s, R, v, t, r, b);
    else if (b.def === 'compressor') press(s, R, v, t, r, b);   // v0.11 COLD
  }
}
/** A grille on network t: it draws what lies deeper on its tile than its setting, and lets water out up to it; a gas goes either way. */
function grille(s, R, v, t, r, b) {
  const l = v.ports.get(b.id);
  if (!l || l[0].net !== t.id) return;
  const u = userRow(R, b.id), z = b.z | 0;
  if (modeOf(s, b.id) === LOCKED || frozenNet(R, t.id)) { u[2] = 0; return; }
  const o = grilleTile(s, b);
  if (isLiquid(r[1])) {
    const wet = wetAt(s, o), to = grilleDepth(s, b), n = Math.min(PIPE.grilleFlow, flowCap(v, l[0].k, WATER));
    // it takes in: a river, a pool, a puddle. The network fills no higher than the grille
    const up = isLiquid(r[1]) ? capUpTo(t, z) - r[2] : 0;
    if (wet > to && up > 0) {
      claim(r, WATER);
      if (u[1] < n) { dip(s, o); u[1] += DEP; led(R, WATER)[0] += DEP; }
      const q = Math.min(n, u[1], up);
      u[1] -= q; r[2] += q; r[3] += q; u[2] = 2;
      return;
    }
    if (r[1] !== WATER || wet > to || wet < 0) { u[2] = 0; return; }
    const q = Math.min(n, DEP - u[1], reach(t, r, z));
    if (q > 0) { takeOut(r, q); u[1] += q; r[3] += q; }
    if (u[1] >= DEP && wet < to && pour(s, o)) { u[1] -= DEP; led(R, WATER)[1] += DEP; u[2] = 1; } else if (wet >= to || q <= 0) u[2] = 0;
    return;
  }
  const cap = capOf(t, r[1]), p = Math.floor((r[2] * 100) / cap), a = r[1] === STEAM ? 0 : airAtPct(s, o), most = Math.min(PIPE.gasFlow, flowCap(v, l[0].k, r[1]));
  if (p > a + 1) {
    const got = takeOut(r, Math.min(most, Math.max(1, Math.ceil(((p - a) * cap) / 100)))), n = Array.isArray(got) ? sumOf(got) : got;
    vent(s, o, r[1], got); led(R, r[1])[1] += n; r[3] += n; u[2] = n > 0 ? 1 : 0;
  } else if (r[1] === AIR && p < a - 1) {
    const got = draw(s, o, Math.min(most, Math.max(1, Math.ceil(((a - p) * cap) / 100)))), n = sumOf(got);
    for (let y = 0; y < NG; y++) r[4][y] += got[y];
    r[2] += n; led(R, AIR)[0] += n; r[3] += n; u[2] = n > 0 ? 2 : 0;
  } else u[2] = 0;
}
/** The water the network holds with every level up to z full. */
function capUpTo(t, z) { let m = 0; for (const l of t.lv) if (l[0] <= z) m += l[1]; return m * PIPED[WATER].cap; }
/** A bellows fan draws the network's air and blows it out where it stands (or pushes the air there into the pipe). */
function fan(s, R, v, t, r, b) {
  const p = portFor(s, v, b, AIR, true);
  if (!p || p.r !== r) return;
  const u = userRow(R, b.id), pct = PIPE_HOOK.fanPct(s, b), i = (b.z | 0) * PLANE + b.y * W + b.x, most = Math.min(Math.floor((PIPE.fan * pct) / 100), flowCap(v, p.k, AIR));
  if (most <= 0) { u[2] = 0; return; }
  claim(r, AIR);
  if (fanPush(s, b)) {
    const n = Math.min(most, Math.max(0, Math.floor((capOf(t, AIR) * 130) / 100) - r[2])), got = n > 0 ? draw(s, i, n) : [], q = sumOf(got);
    for (let y = 0; y < got.length; y++) r[4][y] += got[y];
    r[2] += q; led(R, AIR)[0] += q; r[3] += q; u[2] = q > 0 ? 1 : 0;
  } else {
    const got = takeOut(r, most), q = got ? sumOf(got) : 0;
    if (q) { vent(s, i, AIR, got); led(R, AIR)[1] += q; r[3] += q; }
    u[2] = q > 0 ? 1 : 0;
  }
}
// ---- v0.11 COLD: the compressor (world/climate.js) ----
/** pct(s, b): the percent of its current compressor b has. chilled(s, i): how cold a machine keeps the room at voxel i, or null. tile: where a grille opens. */
export const AIR_HOOK = { pct: null, chilled: null, tile: grilleTile };
/** Compressor b packs clean air into its network, up to press percent: whatever a grille lets out of it is fresh. */
function press(s, R, v, t, r, b) {
  const p = portFor(s, v, b, AIR, true);
  if (!p || p.r !== r) return;
  const u = userRow(R, b.id), most = AIR_HOOK.pct ? Math.min(Math.floor((CLIMATE.compressor.flow * AIR_HOOK.pct(s, b)) / 100), flowCap(v, p.k, AIR)) : 0;
  if (most <= 0) { u[2] = 0; return; }
  claim(r, AIR);
  const n = Math.min(most, Math.max(0, Math.floor((capOf(t, AIR) * CLIMATE.compressor.press) / 100) - r[2]));
  if (n > 0) { r[4][0] += n; r[2] += n; led(R, AIR)[0] += n; r[3] += n; }
  u[2] = n > 0 ? 1 : 0;
}
/** What compressor b's air reaches: { grilles: [bId], open ones on its pipe; has: what its pipe holds instead, or null }. */
export function airPorts(s, b) {
  if (!hasPipes(s)) return { grilles: [], has: null };
  const v = view(s), p = portFor(s, v, b, AIR, true);
  if (!p) return { grilles: [], has: wrongPipe(s, v, b, [AIR]) };
  return { grilles: p.t.ports.filter((id) => isGrille(bldById(s, id)) && modeOf(s, id) !== LOCKED && v.ports.get(id)[0].net === p.t.id), has: null };
}
/** The unlagged pieces of t in rooms a machine keeps at `at` degrees or less, and the coldest of them: { l: [voxel], T }. */
function chilledPieces(s, v, t, at) {
  const l = []; let T = 99;
  if (AIR_HOOK.chilled) for (const k of t.nodes) { const n = v.g.nodes[k]; if (n.tank >= 0 || n.e[3]) continue; const c = AIR_HOOK.chilled(s, n.i); if (c !== null && c <= at) { l.push(n.i); if (c < T) T = c; } }
  return { l, T };
}
/** Everything that uses what network t holds, each in its turn. */
function use(s, R, v, t, r) {
  const k = r[1], step = Math.floor(s.tick / PIPE.every);
  if (!k || k === AIR) return;
  const ice = frozenNet(R, t.id), l = [];
  let all = 0;
  for (const id of t.ports) {
    const b = bldById(s, id), p = b && portFor(s, v, b, k);
    if (!p || p.r !== r || isGrille(b) || isBoiler(b) || isPump(b)) continue;
    let want = 0;
    if (k === STEAM) {
      if (modeOf(s, id) !== LOCKED) want = b.def === 'radiator' ? PIPE.radiator : b.def === 'steamengine' ? Math.ceil((PIPE.engine * engineLoad(s, b)) / 100) : 0;
      l.push([b, want, p.k]); all += want;
    } else {
      const u = userRow(R, id), rate = PIPE_BENCH[b.def];
      if (rate) { if (u[1] >= rate && benchUsed(s, b)) { u[1] -= rate; led(R, k)[2] += rate; } }
      else if (s.tick % TICKS_PER_HOUR === 0) { const q = Math.min(u[1], PIPE.bathHour); u[1] -= q; led(R, k)[2] += q; }
      want = PIPE.hold - u[1];
      if (want > 0) l.push([b, want, p.k]);
    }
  }
  if (!l.length) return;
  if (k === STEAM) {
    const has = ice ? 0 : r[2], give = l.map((x) => Math.min(x[1], flowCap(v, x[2], k), all <= has ? x[1] : Math.floor((x[1] * has) / all)));
    let left = Math.min(has, all) - sumOf(give);
    for (let q = 0; q < l.length && left > 0; q++) { const j = (q + step) % l.length; if (give[j] < Math.min(l[j][1], flowCap(v, l[j][2], k))) { give[j]++; left--; } }
    for (let q = 0; q < l.length; q++) {
      const [b, want] = l[q], n = give[q], u = userRow(R, b.id);
      takeOut(r, n); r[3] += n; led(R, k)[2] += n;
      setVal(s, u, !want || !n ? 0 : b.def === 'radiator' ? 1 : Math.max(10, Math.floor((n * 10) / want) * 10), b);
    }
    return;
  }
  if (ice) return;
  for (let q = 0; q < l.length; q++) {
    const [b, want, kn] = l[(q + step) % l.length], n = Math.min(want, flowCap(v, kn, k), reach(t, r, b.z | 0));
    if (n > 0) { takeOut(r, n); r[3] += n; userRow(R, b.id)[1] += n; }
  }
}
/** Damaged pieces drip, and what a break left open pours out. */
function leaks(s, R, t, r) {
  if (t.leaks.length && !t.ends.length && PIPE_CHEM.sealed && PIPE_CHEM.sealed(s, t)) return;   // v0.11 CHEM: a sealed network drips from no crack
  if (!r[1] || !(r[2] > 0) || frozenNet(R, t.id)) return;
  const x = PIPED[r[1]].cap / PIPED[WATER].cap;
  for (const i of t.leaks) { const n = Math.min(PIPE.leak * x, reach(t, r, zOf(i))); if (n > 0) { const got = takeOut(r, n); if (isLiquid(r[1])) { addWet(s, i, got * WET); led(R, r[1])[1] += got; } else { vent(s, i, r[1], got); led(R, r[1])[1] += Array.isArray(got) ? sumOf(got) : got; } } }
  for (const i of t.ends) { const n = Math.min(PIPE.leak * 5 * x, reach(t, r, Math.min(zOf(i), topOf(t)))); if (n > 0) spill(s, R, r, i, n, getKey(R.b, i) || putKey(R.b, [i, 0])); }
}
const topOf = (t) => t.lv[t.lv.length - 1][0];
/** A valve set to open above a pressure lets out what is over it. */
function relief(s, R, v, t, r, b) {
  const at = getKey(R.vs, b.id), u = userRow(R, b.id);
  let n = 0;
  if (at && r[1] && r[2] > 0 && !frozenNet(R, t.id)) {
    const w = strain(t, r);
    if (w.r > at[1]) {
      const over = Math.ceil((r[2] * (w.r - at[1])) / Math.max(1, w.r)), i = (b.z | 0) * PLANE + b.y * W + b.x;
      n = spill(s, R, r, i, Math.min(over, reach(t, r, b.z | 0), flowCap(v, v.g.at.get(i), r[1])), u);
    }
  }
  u[2] = n > 0 ? 1 : 0;
  r[3] += n;
}
/** Where voxel i of network t is, in words: 'by the boiler', 'by the tank 2 levels down'. */
function place(s, t, i) {
  let near = null, m = 1e9;
  for (const id of [...t.ports, ...t.tanks]) { const b = bldById(s, id); if (!b) continue; const q = Math.abs(b.x - xOf(i)) + Math.abs(b.y - yOf(i)) + 8 * Math.abs((b.z | 0) - zOf(i)); if (q < m) { m = q; near = b; } }
  const d = D > 1 ? zS - zOf(i) : 0, lv = d > 0 ? `${d} level${d > 1 ? 's' : ''} down` : d < 0 ? 'upstairs' : near ? '' : 'on the ground level';
  return [near ? 'by the ' + nameOf(near) : '', lv].filter(Boolean).join(' ');
}
/** Tell the player once about bit `bit` of network id; true when it is new. */
function tell(s, R, id, bit) { const e = getKey(R.w, id) || putKey(R.w, [id, 0, 0]); if (e[1] & bit) return false; e[1] |= bit; e[2] = s.tick; return true; }
const untell = (R, id, bit) => { const e = getKey(R.w, id); if (e && (e[1] & bit)) { e[1] &= ~bit; if (!e[1]) dropKey(R.w, id); } };
const reliefOn = (s, v, t, R) => v.valves.some((id) => { const e = getKey(R.vs, id), b = bldById(s, id), k = b ? v.g.at.get((b.z | 0) * PLANE + b.y * W + b.x) : undefined; return !!e && e[1] <= PIPE.warnPct && k !== undefined && v.g.nodes[k].net === t.id; });
/** The warning at PIPE.warnPct of the limit, and the burst past it. Returns true when a piece broke. */
function guard(s, R, v, t, r) {
  if (!r[1] || !(r[2] > 0) || !t.size) { untell(R, t.id, 1); return false; }
  const w = strain(t, r);
  if (w.r < PIPE.calmPct) untell(R, t.id, 1);
  if (w.r < PIPE.warnPct) return false;
  const what = PIPED[r[1]].id;
  if (w.r <= 100) {
    if (!reliefOn(s, v, t, R) && tell(s, R, t.id, 1)) sendLetter(s, 'incident', { inc: 'pipehot', title: `The ${what} pipe is under strain`,
      text: `The ${what} in the pipe ${place(s, t, t.at)} is at ${w.r} percent of what the pipe can stand. ${r[1] === STEAM ? 'Tap the pipe and choose Add a relief valve, or lay iron pipe.' : 'Tap the pipe and choose Add a relief valve, or lay it again in metal.'} At 100 it bursts.`,
      data: { k: 'pipehot', i: t.at, net: t.id } });
    return false;
  }
  let best = -1, h = 0;
  for (const k of t.nodes) { const n = v.g.nodes[k]; if (n.tank >= 0 || n.z !== w.z || n.lim !== w.lim) continue; const q = hash3(n.i, s.tick, 0x70697065); if (best < 0 || q < h) { best = k; h = q; } }
  if (best < 0) return false;
  burst(s, R, v, t, r, v.g.nodes[best].i);
  return true;
}
function burst(s, R, v, t, r, i) {
  const k = r[1], what = PIPED[k].id, x = PIPED[k].cap / PIPED[WATER].cap, e = getKey(recP(s).p, i);
  e[2] = 0;
  for (let d = 0; d < DIRS; d++) { const n = side(i, d) >= 0 ? getKey(recP(s).p, side(i, d)) : null; if (n && n[2] > 0) n[2] = Math.max(10, n[2] - PIPE.crack); }
  spill(s, R, r, i, PIPE.burstLoss * x, getKey(R.b, i) || putKey(R.b, [i, 0]));
  hurt(s, i, k);
  untell(R, t.id, 1);
  sendLetter(s, 'incident', { inc: 'pipeburst', title: `A ${what} pipe burst`,
    text: `The pressure was more than the pipe ${place(s, t, i)} could stand, and it tore open. ${what === 'water' ? 'Water' : what === 'steam' ? 'Steam' : 'Air'} pours out until it is mended. Tap the pipe to mend it, and give it a relief valve.`,
    data: { k: 'pipeburst', i, net: t.id } });
  recP(s).c++;
}
/** Is pipe voxel i out in the weather: open sky above, and no wall or rock round it? */
function outdoors(s, i) {
  if (TER_MINEABLE[s.L.terrain[i]] || fluidBlocked(s, i)) return false;
  return D > 1 ? !(s.rt.cover && s.rt.cover[i]) : !s.rt.room[i];
}
/** The unlagged pieces of t that stand outdoors. */
const bare = (s, v, t) => t.nodes.filter((k) => { const n = v.g.nodes[k]; return n.tank < 0 && !n.e[3] && outdoors(s, n.i); }).map((k) => v.g.nodes[k].i);
let coldT = null;
/** Tests: the temperature outside, or null for the weather's. */
export function testCold(c) { coldT = c; }
/** Once an hour: deep cold, and the water a grille gives a field. */
function hour(s, R, v) {
  const T0 = coldT === null ? outdoorTemp(s.tick, s) : coldT;
  for (const t of v.nets.values()) {
    const r = getKey(R.n, t.id);
    if (!r || r[1] !== WATER) continue;
    const z = getKey(R.fz, t.id), full = Math.floor((r[2] * 100) / capOf(t, WATER)) >= 50;
    let cold = T0 <= PIPE.frostWarn && full ? bare(s, v, t) : [], T = T0, inside = false;
    if (!cold.length && full) { const q = chilledPieces(s, v, t, PIPE.frostWarn); if (q.l.length) { cold = q.l; T = q.T; inside = true; } }   // v0.11 COLD: a room a chiller freezes
    if (!cold.length) { dropKey(R.fz, t.id); untell(R, t.id, 2); continue; }
    if (tell(s, R, t.id, 2)) {
      sendLetter(s, 'incident', { inc: 'pipefrost', title: 'A water pipe may freeze', text: `It is ${T} degrees ${inside ? 'in the cold room' : 'outside'}, and a full water pipe ${place(s, t, cold[0])} has nothing round it. At ${PIPE.frostAt} it freezes, and then it cracks. Tap the pipe and choose Wrap it.`, data: { k: 'pipefrost', i: cold[0], net: t.id } });
      continue;
    }
    const told = getKey(R.w, t.id);
    if (T > PIPE.frostAt) { if (z) dropKey(R.fz, t.id); continue; }
    if (s.tick - told[2] < 3 * TICKS_PER_HOUR) continue;   // never without warning
    const h = z ? z[1] + 1 : 1;
    putKey(R.fz, [t.id, h]);
    if (h % PIPE.crackH === 0) { const i = cold[hash3(t.id, h, s.tick) % cold.length], e = getKey(recP(s).p, i); e[2] = Math.max(1, e[2] - PIPE.crack); recP(s).c++; }
  }
  for (const b of s.bld) if (isGrille(b) && b.st === 'done') { const u = getKey(R.u, b.id); if (u && u[1] >= PIPE.field && waters(s, b)) { u[1] -= PIPE.field; led(R, WATER)[2] += PIPE.field; } }
  // a removal the player called off, and the like
  for (const b of s.bld.slice()) if (isPiece(b) && b.st === 'done' && !b.dcon) removeBuilding(s, b);
}
/** Does grille b have a grow zone near enough to water? */
function waters(s, b) {
  const R = PIPE.fieldR, z0 = (b.z | 0) * PLANE;
  if (!s.zones.some((z) => z && z.type === 'grow')) return false;
  for (let y = Math.max(0, b.y - R); y <= Math.min(H - 1, b.y + R); y++) for (let x = Math.max(0, b.x - R); x <= Math.min(W - 1, b.x + R); x++) { const q = s.L.zone[z0 + y * W + x]; if (q && s.zones.some((o) => o && o.id === q && o.type === 'grow')) return true; }
  return false;
}
export function pipeSystem(s) {
  if ((s.tick | 0) % PIPE.every !== 0 || !hasPipes(s)) return;
  const R = recN(s), P = recP(s);
  const x = shutList(s);
  if (x.length !== P.x.length || x.some((id, k) => id !== P.x[k])) settle(s);
  let v = view(s), broke = false;
  for (const t of v.nets.values()) {
    const r = getKey(R.n, t.id);
    if (!r) continue;
    r[3] = 0;
    if (r[4]) while (r[4].length < NG) r[4].push(0);   // saved before a new gas came
    feed(s, R, v, t, r);
    use(s, R, v, t, r);
    leaks(s, R, t, r);
  }
  for (const id of v.valves) {
    const b = bldById(s, id), k = b ? v.g.at.get((b.z | 0) * PLANE + b.y * W + b.x) : undefined;
    if (k === undefined || v.g.nodes[k].iso) { const u = getKey(R.u, id); if (u) u[2] = 0; continue; }
    const t = v.nets.get(v.g.nodes[k].net), r = getKey(R.n, t.id);
    if (r) relief(s, R, v, t, r, b);
  }
  for (const t of v.nets.values()) { const r = getKey(R.n, t.id); if (r && guard(s, R, v, t, r)) broke = true; }
  if (broke) { settle(s); v = view(s); }
  if (s.tick % TICKS_PER_HOUR === 0) hour(s, R, v);
}

// ---- what the machines ask -----------------------------------------------------------------------------------------------------
/** Can boiler b take n units of piped water? With `take`, it does. null: no water pipe reaches it. */
function boilerDrink(s, b, n, take) {
  const v = view(s), R = recN(s), p = portFor(s, v, b, WATER);
  if (!p) return null;
  if (frozenNet(R, p.t.id) || reach(p.t, p.r, b.z | 0) < n) return false;
  if (take) { takeOut(p.r, n); p.r[3] += n; led(R, WATER)[2] += n; }
  return true;
}
/** Does boiler b send its steam into a pipe (and not to its own shaft)? */
export const boilerPiped = (s, b) => hasPipes(s) && !!portFor(s, view(s), b, STEAM, true);
/** The strain on the pipe boiler b feeds, percent of its limit; 0 with none. */
export function boilerStrain(s, b) { const p = boilerPiped(s, b) ? portFor(s, view(s), b, STEAM, true) : null; return p ? strain(p.t, p.r).r : 0; }
/** A pump on a pipe: null when it is on none, else what pumpState says ('ok' | 'dry' | 'full' | 'mix' | 'frozen'). */
function pumpOn(s, b) {
  if (!hasPipes(s)) return null;
  const v = view(s), l = v.ports.get(b.id);
  if (!l) return null;
  const p = portFor(s, v, b, WATER, true);
  if (!p) return 'mix';
  if (frozenNet(recN(s), p.t.id)) return 'frozen';
  if (pumpFrom(s, b) === -1) return 'dry';
  return pressAt(p.t, p.r, b.z | 0) < pushOf(s, b, p.t) && p.r[2] + DEP <= capOf(p.t, WATER) * 6 ? 'ok' : 'full';
}
/** The pressure pump b stops at: a hand's or a shaft's, and never near the limit of the weakest pipe. */
function pushOf(s, b, t) {
  let lim = Infinity; for (const x of t.lim.values()) if (x < lim) lim = x;
  return Math.min(pumpPeriod(s, b) > 0 ? PIPE.drivenPush : PIPE.handPush, Math.floor((lim * PIPE.pushPct) / 100));
}
/** Where a piped pump draws from: the water under it, else beside it (a voxel), a well beside it (-2: ground water), or -1. */
function pumpFrom(s, b) {
  const a = pumpIntake(b), own = (b.z | 0) * PLANE + b.y * W + b.x;
  if (a >= 0 && wetAt(s, a) > 0) return a;
  let best = -1, w = 0;
  for (let d = 0; d < 4; d++) { const j = side(own, d); if (j < 0) continue; const q = wetAt(s, j); if (q > w) { w = q; best = j; } }
  if (best >= 0) return best;
  for (let d = 0; d < 4; d++) { const j = side(own, d), o = j >= 0 && s.rt.occ[j] >= 0 ? s.bld[s.rt.occ[j]] : null; if (isWell(o) && wellWatered(s, o)) return -2; }
  return -1;
}
/** One stroke into the pipe: a depth step of water (as much as the pipe passes). */
function pumpInto(s, b) {
  if (pumpOn(s, b) !== 'ok') return false;
  const v = view(s), R = recN(s), p = portFor(s, v, b, WATER, true), from = pumpFrom(s, b);
  claim(p.r, WATER);
  if (from >= 0) dip(s, from);
  p.r[2] += DEP; p.r[3] += DEP; led(R, WATER)[0] += DEP;
  return true;
}
/** Is the pipe low enough to call someone to pump b? (Once at it they go on until it is full.) */
function pumpCall(s, b) {
  if (pumpOn(s, b) !== 'ok') return false;
  const p = portFor(s, view(s), b, WATER, true);
  return pressAt(p.t, p.r, b.z | 0) * 100 < pushOf(s, b, p.t) * 60;
}
/** What a pressure gauge at b reads: percent of what the pipe on its tile or beside it can stand, or -1 with none. */
export function pressureNear(s, b) {
  if (!hasPipes(s)) return -1;
  const v = view(s), R = recN(s);
  let m = -1;
  for (const i of reachOf(s, b)) {
    const k = v.g.at.get(i) ?? v.g.tankAt.get(i), t = k !== undefined ? v.nets.get(v.g.nodes[k].net) : null;
    if (t) { const q = strain(t, getKey(R.n, t.id) || [t.id, 0, 0, 0]).r; if (q > m) m = q; }
  }
  return m;
}
/** How hard engine b turns, percent (0 while it stands still). */
export const enginePct = (s, b) => readUser(s, b.id)[2];
export function engineState(s, b) { return { pct: enginePct(s, b), load: engineLoad(s, b) }; }
export const radiatorOn = (s, b) => readUser(s, b.id)[2] > 0;
/** Bench b has running water by it now. */
export const benchWatered = (s, b) => !!b && !!PIPE_BENCH[b.def] && readUser(s, b.id)[1] >= PIPE_BENCH[b.def];
/** The bonus percent running water gives the work of a bench toil. */
export function pipeWorkPct(s, toil) {
  if (!toil || toil.t !== 'craft' || !(toil.b >= 0) || !hasPipes(s)) return 0;
  return benchWatered(s, bldById(s, toil.b)) ? PIPE.benchPct : 0;
}
/** A bath with running water keeps sickness down as a bathhouse does. */
export const runningBath = (s) => hasPipes(s) && s.bld.some((b) => b && b.st === 'done' && hasFlag(structDef(b.def), 'bath') && readUser(s, b.id)[1] >= PIPE.bathHour);
/** A grille with water stands on voxel i (fields near it are watered). */
export function pipeWet(s, i) {
  if (!hasPipes(s)) return false;
  const id = s.rt.occ[i], b = id >= 0 ? s.bld[id] : null;
  return isGrille(b) && b.st === 'done' && readUser(s, id)[1] > 0;
}
/** A tank or a grille with water stands within PIPE.bucketR tiles of voxel i: firefighters fill their buckets there. */
export function bucketNear(s, i) {
  if (!hasPipes(s)) return false;
  const x = xOf(i), y = yOf(i), z = zOf(i);
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !(isTank(b) || isGrille(b)) || Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) > PIPE.bucketR) continue;
    if (isGrille(b)) { if (readUser(s, b.id)[1] > 0) return true; continue; }
    const e = getKey(recP(s).t, b.id), r = e && getKey(recN(s).n, e[1]);
    if (r && r[1] === WATER && r[2] >= DEP) return true;
  }
  return false;
}

// ---- changes ---------------------------------------------------------------------------------------------------------------------
/** Put a finished piece on voxel i: new, or mended and in its new material where one lies. kind: what it was laid for (0: anything). */
export function setPiece(s, i, mat, kind = 0) {
  const P = ensure(s), R = recN(s), e = getKey(P.p, i);
  dropKey(R.b, i);
  if (e && e[2] > 0) { e[1] = mat; e[2] = 100; P.c++; return; }
  const id = P.nx++;
  putKey(P.p, [i, mat, 100, e ? e[3] : 0, id]);
  putKey(R.n, kind === AIR ? [id, AIR, 0, 0, new Array(NG).fill(0)] : [id, kind, 0, 0]);
  settle(s);
}
/** Take the piece on voxel i away: its share of what it held runs out there. */
export function dropPiece(s, i) {
  const P = recP(s), e = getKey(P.p, i);
  if (!e) return false;
  const R = recN(s), r = getKey(R.n, e[4]);
  if (e[2] > 0 && r && r[2] > 0) { const t = view(s).nets.get(e[4]); if (t) { const keep = [0, 0]; spill(s, R, r, i, Math.floor(r[2] / t.m), keep); lose(R, r[1], keep[1]); } }
  const b = getKey(R.b, i); if (b) { lose(R, WATER, b[1]); dropKey(R.b, i); }
  dropKey(P.p, i);
  settle(s);
  return true;
}
function onBuilt(s, b) {
  if (!b) return;
  const i = (b.z | 0) * PLANE + b.y * W + b.x;
  if (b.def === 'pipe') { setPiece(s, i, b.mat || 'wood', b.rot | 0); return; }
  if (b.def === 'pipelag') { const e = getKey(recP(s).p, i); if (e) { e[3] = 1; recP(s).c++; } return; }
  if (!pipePart(b)) return;
  if (isTank(b)) { const P = ensure(s), id = P.nx++; putKey(P.t, [b.id, id]); putKey(recN(s).n, [id, 0, 0, 0]); settle(s); return; }
  // a valve needs a pipe on its tile: it brings one, in the metal beside it
  if (isValve(b) && !getKey(recP(s).p, i)) {
    let mat = 'copper'; for (let d = 0; d < DIRS; d++) { const e = side(i, d) >= 0 ? getKey(recP(s).p, side(i, d)) : null; if (e && pipeClass(e[1]) !== 'wood') { mat = e[1]; break; } }
    setPiece(s, i, mat); return;
  }
  if (hasPipes(s)) { recP(s).c++; if (isValve(b)) settle(s); }
}
function onRemoved(s, b) {
  if (!b || !s.colony || !s.colony.pipes) return;
  const P = recP(s), R = recN(s), id = b.id;
  if (b.def === 'pipe') {
    if (b.st === 'done' && b.dcon && dropPiece(s, (b.z | 0) * PLANE + b.y * W + b.x) && b.mat && pipeClass(b.mat) !== 'wood') spawnItem(s, 'ingot', b.mat, 0, 1, b.x, b.y, { z: b.z | 0 });   // the metal is kept
    return;
  }
  if (!pipePart(b)) return;
  if (isTank(b) && getKey(P.t, id)) {
    const e = getKey(P.t, id), r = getKey(R.n, e[1]), t = view(s).nets.get(e[1]);
    if (r && t && r[2] > 0) { const keep = [0, 0]; spill(s, R, r, (b.z | 0) * PLANE + b.y * W + b.x, Math.floor((r[2] * PIPE.tank) / t.m), keep); lose(R, r[1], keep[1]); }
    dropKey(P.t, id);
  }
  const u = getKey(R.u, id);
  if (u && u[1] > 0) lose(R, WATER, u[1]);
  if (isBoiler(b) && b.steam && b.steam.s > 0) { led(R, STEAM)[0] += b.steam.s; lose(R, STEAM, b.steam.s); }
  for (const l of [R.u, R.vs, R.gr, R.fd]) dropKey(l, id);
  // the record is still in s.bld here: the networks are worked out without it
  if (isTank(b) || isValve(b)) { const st = b.st; b.st = 'gone'; settle(s); b.st = st; }
  P.c++;
  VIEW.delete(P);
}

// ---- laying pipe -------------------------------------------------------------------------------------------------------------------
const fogged = (s) => { const f = s.L.fog; for (let k = 0; k < f.length; k++) if (f[k]) return true; return false; };
function spot(s, i, fog) {
  if (!(i >= 0 && i < D * PLANE)) return 'off the map';
  if (fog && !getBit(s.L.fog, i)) return 'you have not seen that ground';
  const t = s.L.terrain[i], f = s.L.fluid ? s.L.fluid[i] : 0;
  if (f & FL.EMBER) return 'molten rock is in the way';
  if (TER_WATER[t] || (f & FL.DEPTH) >= 4) return 'deep water is in the way';
  if (!TER_BUILDABLE[t] && !TER_MINEABLE[t] && !(t >= TER.STAIR_U && t <= TER.RAMP)) return 'there is nothing there to hold a pipe';
  // a builder has to stand beside it
  const x = xOf(i), y = yOf(i), z = i - (i % PLANE);
  for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) if (passable(s, z + yy * W + xx)) return null;
  return 'that rock is too thick: no one can reach in';
}
/** The planned piece on voxel i, or null. */
function planAt(s, i, def = 'pipe') { const z = zOf(i), x = xOf(i), y = yOf(i); for (const b of s.bld) if (b && b.def === def && b.st !== 'done' && b.x === x && b.y === y && (b.z | 0) === z) return b; return null; }
/** Why no pipe (of this material, for what it is meant to hold) goes on voxel i, or null. */
export function pipeRefuse(s, i, mat = null) {
  const why = spot(s, i, fogged(s));
  if (why) return why;
  const e = getKey(recP(s).p, i);
  if (e && e[2] === 100 && (!mat || pipeClass(mat) === pipeClass(e[1]))) return 'there is a pipe there already';
  return planAt(s, i) ? 'a pipe is already planned there' : null;
}
/** The pipes the hold can make now: [{ id, name, cls, limit, flow, have }], the plainest first. */
export function pipeMats(s) {
  const n = new Map();
  for (const it of s.items) if (it && !it.f) { if (it.k === 'wood') n.set('wood', (n.get('wood') || 0) + it.n); else if (it.k === 'ingot') n.set(it.m, (n.get(it.m) || 0) + it.n); }
  const row = (id, must) => { const c = PIPE_MAT[pipeClass(id)], have = n.get(id) || 0; return must || have > 0 ? { id, name: (materialDef(id) || { name: id }).name, cls: c.id, limit: c.limit, flow: c.flow, have } : null; };
  const met = knows(s, 'bloomery') || knows(s, 'smelting');
  return [row('wood', true), row('copper', met), row('bronze', false), row('iron', met), row('steel', false)].filter(Boolean);
}
const both = (a, b) => a.filter((k) => b.includes(k));
/** What a pipe between a and b would hold (a PIPED number, 0: anything), or -1 when they have nothing to share. */
function sharedKind(s, a, b) {
  const pa = a && pipePart(a), pb = b && pipePart(b);
  const now = (o, p) => { if (!o || !p || !p.any) return 0; const n = netAt(s, (o.z | 0) * PLANE + o.y * W + o.x); if (n && n.holds) return kindNo(n.holds); return isGrille(o) && o.st === 'done' && wetAt(s, grilleTile(s, o)) > 0 ? WATER : 0; };
  const wa = !pa || pa.any, wb = !pb || pb.any;
  if (wa && wb) return now(a, pa) || now(b, pb);
  if (wa || wb) { const o = wa ? b : a, p = wa ? pb : pa, k = wa ? now(a, pa) : now(b, pb); if (k) return kindsOf(o).includes(PIPED[k].id) ? k : -1; return kindNo(p.out[0] || p.in[0]); }
  const l = [...both(pa.out, pb.in), ...both(pb.out, pa.in), ...both(pa.in, pb.in), ...both(pa.out, pb.out)];
  return l.length ? kindNo(l[0]) : -1;
}
/** The material to lay for kind: what was asked, or the plainest that holds it. */
function matFor(s, mat, kind) {
  const ok = (m) => !kind || PIPED[kind].mats.includes(pipeClass(m)), l = pipeMats(s);
  if (mat && ok(mat)) return mat;
  const plain = (m) => ok(m.id) && m.id !== 'steel' && m.id !== 'bronze';   // those go into a pipe only when asked for
  const have = l.find((m) => plain(m) && m.have > 0) || l.find(plain);
  return have ? have.id : kind && !ok('wood') ? 'copper' : 'wood';
}
const costOf = (mat, n) => ({ [pipeClass(mat) === 'wood' ? 'wood' : `ingot:${mat}`]: n });
const ROOM = 24, SEEN = 20000;   // how far round the straight way a route looks, tiles; the most tiles it looks at
const ends = (s, e) => { const b = typeof e === 'number' ? bldById(s, e) : e && e.id !== undefined && e.def ? e : null; return { b, i: !b && e && Number.isInteger(e.i) ? e.i : -1 }; };
/**
 * The tiles of a sensible run of pipe between two machines (or voxels): the cheapest way through known ground, along walls
 * and through them where that is much shorter, over pipe that is there already for nothing. { path, cost, n, holds, mat } | { why }.
 */
export function pipeRoute(s, from, to, mat = null) {
  const A = ends(s, from), B = ends(s, to);
  if ((!A.b && A.i < 0) || (!B.b && B.i < 0)) return { why: 'tap two machines a pipe can join' };
  for (const e of [A, B]) if (e.b && !pipePart(e.b)) return { why: `a ${nameOf(e.b)} has no use for a pipe` };
  if (A.b && A.b === B.b) return { why: 'a pipe needs two ends' };
  const kind = sharedKind(s, A.b, B.b);
  if (kind < 0) return { why: `a ${nameOf(A.b)} and a ${nameOf(B.b)} have nothing to send each other` };
  const m = matFor(s, mat, kind), fog = fogged(s), P = recP(s);
  const plans = new Map(); for (const b of s.bld) if (b && b.def === 'pipe' && b.st !== 'done') plans.set((b.z | 0) * PLANE + b.y * W + b.x, b.rot | 0);
  // the tiles that join each end: the pipes on it already, laid or planned, as far as they run; else the tiles beside it, or a valve's own
  const lies = (i) => { const e = getKey(P.p, i), r = e && e[2] > 0 ? getKey(recN(s).n, e[4]) : null, q = r ? r[1] : plans.has(i) ? plans.get(i) : -1; return q === 0 || q === kind; };
  const tanks = new Map();   // voxel -> the tanks it joins
  for (const b of s.bld) if (isTank(b)) for (const i of reachOf(s, b)) tanks.set(i, [...(tanks.get(i) || []), b]);
  const mouth = (e) => {
    const own = e.b ? tilesOf(s, e.b) : [e.i], beside = !e.b || isValve(e.b) ? own : reachOf(s, e.b).slice(own.length);
    const on = new Set(), q = (e.b ? reachOf(s, e.b) : own).filter(lies), through = new Set(e.b ? [e.b.id] : []);
    for (const i of q) on.add(i);
    for (let y = 0; y < q.length; y++) {
      const add = (j) => { if (j >= 0 && !on.has(j) && lies(j)) { on.add(j); q.push(j); } };
      for (let d = 0; d < DIRS; d++) add(side(q[y], d));
      for (const b of tanks.get(q[y]) || []) if (!through.has(b.id)) { through.add(b.id); reachOf(s, b).forEach(add); }
    }
    return !on.size || (e.b && pipePart(e.b).any) ? [...new Set([...on, ...beside])] : [...on];
  };
  const goal = new Set(mouth(B)), start = mouth(A);
  if (start.some((i) => goal.has(i) && lies(i))) return { path: [], cost: {}, n: 0, holds: holdsOf(kind), mat: m };   // joined already
  const zs = [zOf(start[0] ?? 0), ...[...goal].map(zOf)], z0 = Math.max(0, Math.min(...zs) - 1), z1 = Math.min(D - 1, Math.max(...zs) + 1);
  const box = [...start, ...goal].reduce((b, i) => [Math.min(b[0], xOf(i) - ROOM), Math.min(b[1], yOf(i) - ROOM), Math.max(b[2], xOf(i) + ROOM), Math.max(b[3], yOf(i) + ROOM)], [W, H, 0, 0]);
  // the other machines: a pipe beside one joins it, so keep off where there is room
  const shy = new Set(), own = new Set();
  for (const b of s.bld) { if (!b || isPiece(b) || !pipePart(b)) continue; const l = b === A.b || b === B.b ? own : shy; for (const i of l === own ? tilesOf(s, b) : reachOf(s, b)) l.add(i); }
  const good = new Map();
  const step = (i) => {   // the price of a tile, or -1
    let c = good.get(i);
    if (c !== undefined) return c;
    const e = getKey(P.p, i), r = e ? getKey(recN(s).n, e[4]) : null;
    if (e && e[2] > 0) c = kind && r && r[1] && r[1] !== kind ? -1 : 1;
    else if (spot(s, i, fog)) c = -1;
    else {
      const wall = fluidBlocked(s, i) || TER_MINEABLE[s.L.terrain[i]] > 0;
      let by = wall; if (!by) for (let d = 0; d < 4; d++) { const j = side(i, d); if (j < 0 || fluidBlocked(s, j)) { by = true; break; } }
      c = (wall ? 34 : by ? 9 : 10) + (own.has(i) ? 60 : 0) + (shy.has(i) ? 25 : 0) + (wetAt(s, i) > 0 ? 20 : 0);
      if (plans.has(i)) c = lies(i) ? 2 : -1;
    }
    good.set(i, c);
    return c;
  };
  const best = new Map(), prev = new Map(), heap = [];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (e) => { let k = heap.push(e) - 1; while (k) { const p = (k - 1) >> 1; if (!less(heap[k], heap[p])) break; [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[k])) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c; } } return t; };
  const goalL = [...goal], far = (i) => { let q = 1e9; for (const j of goalL) { const h = Math.abs(xOf(i) - xOf(j)) + Math.abs(yOf(i) - yOf(j)) + 2 * Math.abs(zOf(i) - zOf(j)); if (h < q) q = h; } return q * 8; };   // 8 a tile: about what one costs, so a phone answers at once
  for (const i of start) { const c = step(i); if (c >= 0 && !(best.get(i) <= c)) { best.set(i, c); prev.set(i, [-1, -1, 1]); push([c + far(i), i, c]); } }
  let end = -1, seen = 0;
  while (heap.length && seen < SEEN) {
    const [, i, c] = pop();
    if (best.get(i) !== c) continue;
    seen++;
    if (goal.has(i)) { end = i; break; }
    const [, was, len] = prev.get(i);
    if (len >= PIPE.routeMax) continue;
    for (let d = 0; d < DIRS; d++) {
      const j = side(i, d);
      if (j < 0 || zOf(j) < z0 || zOf(j) > z1 || xOf(j) < box[0] || xOf(j) > box[2] || yOf(j) < box[1] || yOf(j) > box[3]) continue;
      const q = step(j); if (q < 0) continue;
      const n = c + q + (was >= 0 && was !== d ? 3 : 0) + (d > 3 ? 20 : 0);
      if (best.get(j) <= n) continue;
      best.set(j, n); prev.set(j, [i, d, len + 1]); push([n + far(j), j, n]);
    }
  }
  if (end < 0) {
    for (const [e, l] of [[A, start], [B, goalL]]) if (!l.some((i) => step(i) >= 0)) return { why: e.b ? `no room for a pipe beside the ${nameOf(e.b)}` : spot(s, l[0], fog) || 'something else runs there' };
    return { why: 'no way through: deep water, thick rock or ground you have not seen lies between' };
  }
  const path = [];
  for (let i = end; i >= 0; i = prev.get(i)[0]) path.push(i);
  path.reverse();
  const n = path.filter((i) => { const e = getKey(P.p, i); return !(e && e[2] > 0) && !plans.has(i); }).length;
  return { path, cost: n ? costOf(m, n) : {}, n, holds: holdsOf(kind), mat: m };
}
/** What the machines at the two ends of a path would send through it. */
function pathKind(s, path) {
  const by = (i) => { let one = null; for (const b of s.bld) if (b && !isPiece(b) && pipePart(b) && (b.z | 0) === zOf(i) && reachOf(s, b).includes(i)) { if (!one || (pipePart(one).any && !pipePart(b).any)) one = b; } return one; };
  for (const i of [path[0], path[path.length - 1]]) { const e = getKey(recP(s).p, i), r = e && getKey(recN(s).n, e[4]); if (r && r[1]) return r[1]; }
  const a = by(path[0]), b = by(path[path.length - 1]);
  if (!a && !b) return 0;
  const k = sharedKind(s, a, b === a ? null : b);
  return k < 0 ? 0 : k;
}
const no = (reason) => ({ ok: false, reason });
const planOn = (s, def, i, rot, mat) => atLevelOf(zOf(i), () => addBuilding(s, def, xOf(i), yOf(i), rot, mat));
function lay(s, path, mat, holds) {
  if (!path || !path.length) return { ok: true, ids: [], path: [], n: 0 };
  const kind = holds ? kindNo(holds) : pathKind(s, path), m = matFor(s, mat, kind), put = [], ids = [];
  let why = null;
  for (const i of path) {
    const e = getKey(recP(s).p, i);
    if (e && e[2] > 0 && (!mat || pipeClass(e[1]) === pipeClass(m)) && e[2] === 100) continue;
    const w = pipeRefuse(s, i, m) || checkPlace(s, 'pipe', xOf(i), yOf(i), 0, zOf(i));
    if (w) { if (w !== 'a pipe is already planned there') why = why || w; continue; }
    ids.push(planOn(s, 'pipe', i, kind, pipeClass(m) === 'wood' && m === 'wood' ? null : m).id); put.push(i);
  }
  return ids.length ? { ok: true, ids, path: put, n: ids.length, holds: holdsOf(kind), mat: m } : why ? no(why) : { ok: true, ids, path: put, n: 0 };
}
/** Mark pieces to be taken out (a builder does it); planned ones go at once. */
function take(s, path) {
  let n = 0;
  for (const i of path || []) {
    const plan = planAt(s, i) || planAt(s, i, 'pipelag');
    if (plan) { removeBuilding(s, plan); n++; continue; }
    const e = getKey(recP(s).p, i);
    if (!e || s.bld.some((b) => b && b.def === 'pipe' && b.dcon && (b.z | 0) * PLANE + b.y * W + b.x === i)) continue;
    const b = atLevelOf(zOf(i), () => addBuilding(s, 'pipe', xOf(i), yOf(i), 0, e[1], { st: 'done', dcon: true }));
    if (b) n++;
  }
  return n ? { ok: true, n } : no('there is no pipe there');
}
/** The network a command names: by voxel or by machine. */
function netOfCmd(s, c) {
  const v = view(s), i = Number.isInteger(c.i) ? c.i : -1, b = Number.isInteger(c.bId) ? bldById(s, c.bId) : null;
  const n = i >= 0 ? netAt(s, i) : b ? netAt(s, (b.z | 0) * PLANE + b.y * W + b.x) : null;
  return n ? v.nets.get(n.id) : null;
}
const OPS = {
  lay: (s, c) => lay(s, c.path, c.mat || null, c.holds || null),
  route(s, c) { const r = pipeRoute(s, c.from, c.to, c.mat || null); return r.path ? lay(s, r.path, r.mat, r.holds) : no(r.why); },
  take: (s, c) => take(s, c.path),
  flush(s, c) {
    const t = netOfCmd(s, c);
    if (!t) return no('there is no pipe there');
    const R = recN(s), r = getKey(R.n, t.id), n = r[2];
    if (r[2] > 0) { const k = r[1]; takeOut(r, r[2]); lose(R, k, n); }
    // empty, it waits for what most of its machines send or take
    let k = 0, best = 0;
    for (let q = 1; q < PIPED.length; q++) { let m = 0; for (const id of t.ports) { const p = pipePart(bldById(s, id)); if (p.in.includes(PIPED[q].id)) m += 2; if (p.out.includes(PIPED[q].id)) m += 3; } if (m > best) { best = m; k = q; } }
    if (!t.nodes.every((x) => fits(k, view(s).g.nodes[x].cls))) k = 0;
    r[1] = k; r[3] = 0; r.length = 4;
    if (k && PIPED[k].mixed) r[4] = new Array(NG).fill(0);
    settle(s);
    return { ok: true, n };
  },
  mend(s, c) {
    const t = netOfCmd(s, c), P = recP(s), at = new Set(t ? [...t.leaks, ...t.ends] : []);
    if (Number.isInteger(c.i)) { const e = getKey(P.p, c.i); if (e && e[2] < 100) at.add(c.i); }
    let n = 0;
    for (const i of [...at].sort((a, b) => a - b)) { const e = getKey(P.p, i); if (!e || planAt(s, i)) continue; planOn(s, 'pipe', i, 0, pipeClass(e[1]) === 'wood' ? null : e[1]); n++; }
    return n ? { ok: true, n } : no(at.size ? 'the mending is planned already' : 'nothing there needs mending');
  },
  lag(s, c) {
    const t = netOfCmd(s, c), v = view(s);
    if (!t) return no('there is no pipe there');
    let n = 0;
    for (const i of bare(s, v, t)) { if (planAt(s, i, 'pipelag')) continue; planOn(s, 'pipelag', i, 0, null); n++; }
    return n ? { ok: true, n } : no('every pipe outside is wrapped already');
  },
  relief(s, c) {
    const t = netOfCmd(s, c), v = view(s);
    if (!t) return no('there is no pipe there');
    const R = recN(s), set = (id) => putKey(R.vs, [id, PIPE.valveAt]);
    for (const id of v.valves) { const b = bldById(s, id), k = v.g.at.get((b.z | 0) * PLANE + b.y * W + b.x); if (k !== undefined && v.g.nodes[k].net === t.id) { set(id); return { ok: true, id }; } }
    if (valveDue(s, v, t)) return no('a relief valve is planned there already');
    const d = dist(s, v, t);
    const l = t.nodes.filter((k) => v.g.nodes[k].tank < 0).sort((a, b) => (d.get(a) ?? 999) - (d.get(b) ?? 999) || v.g.nodes[a].i - v.g.nodes[b].i);
    for (const k of l) { const i = v.g.nodes[k].i; if (checkPlace(s, 'valve', xOf(i), yOf(i), 0, zOf(i))) continue; const b = planOn(s, 'valve', i, 0, null); set(b.id); return { ok: true, id: b.id }; }
    return no('no free tile on this pipe for a valve');
  },
  valve(s, c) {
    const b = bldById(s, c.bId);
    if (!isValve(b)) return no('that is no valve');
    ensure(s);
    const R = recN(s), w = ensureWorld(s);
    if (c.set === 'shut') putKey(w.mech, [b.id, LOCKED]); else dropKey(w.mech, b.id);
    if (c.set === 'over') putKey(R.vs, [b.id, c.at || PIPE.valveAt]); else if (c.set === 'open') dropKey(R.vs, b.id);
    if (hasPipes(s)) settle(s);
    return { ok: true };
  },
  grille(s, c) { const b = bldById(s, c.bId); if (!isGrille(b)) return no('that is no grille'); ensure(s); if (c.depth) putKey(recN(s).gr, [b.id, c.depth]); else dropKey(recN(s).gr, b.id); return { ok: true }; },
  fan(s, c) { const b = bldById(s, c.bId); if (!b || b.def !== 'bellowsfan') return no('that is no fan'); ensure(s); if (c.set === 'push') putKey(recN(s).fd, [b.id, 1]); else dropKey(recN(s).fd, b.id); return { ok: true }; },
};

// ---- reads for the screen ------------------------------------------------------------------------------------------------------------
/** Steps from what fills the network to each of its nodes (worked out again each tick: a fan is turned round, a grille takes in or lets out). */
function dist(s, v, t) {
  if (t.d && t.dAt === s.tick) return t.d;
  const d = new Map(), q = [], nb = [], give = [];
  for (const id of t.ports) { const b = bldById(s, id), p = b && pipePart(b); if (p && (b.def === 'bellowsfan' ? fanPush(s, b) : isGrille(b) ? readUser(s, id)[2] === 2 : p.out.length)) give.push(id); }
  for (const id of give.length ? give : t.tanks) { if (!give.length) { const k = t.nodes.find((x) => v.g.nodes[x].tank === id); if (k !== undefined && !d.has(k)) { d.set(k, 0); q.push(k); } continue; } for (const x of v.ports.get(id)) if (x.net === t.id && !d.has(x.k)) { d.set(x.k, 0); q.push(x.k); } }
  for (let y = 0; y < q.length; y++) for (const j of joins(v.g, q[y], nb)) if (v.g.nodes[j].net === t.id && !d.has(j)) { d.set(j, d.get(q[y]) + 1); q.push(j); }
  t.d = d; t.dAt = s.tick;
  return d;
}
const TEXT = {
  burst: () => 'a pipe has torn open', leak: () => 'a pipe is cracked and leaks', frozen: () => 'the pipe is frozen', hot: (a) => `the pressure is at ${a.n} percent of what the pipe can stand`, hotDue: (a) => `the pressure is at ${a.n} percent of what the pipe can stand and its relief valve is not built yet`,
  frost: () => 'it will freeze if it gets colder', noFill: () => 'nothing fills this pipe', wood: () => 'a wooden pipe cannot hold steam', noPipe: () => 'no pipe reaches it', mix: (a) => `the pipe holds ${a.has}`, noSteam: () => 'no steam comes', lowSteam: (a) => `only ${a.n} percent of the steam it needs comes`,
  noLoad: () => 'no shaft joins it', noWater: () => 'no water comes', noFuel: () => 'it has no fuel', shut: () => 'it is shut', dry: () => 'no water under or beside it', high: () => 'it cannot push the water any higher', empty: () => 'it is empty',
};
const whyOf = (x, fix = null, args = {}) => ({ key: 'flow3.why.' + x, args, fix, text: TEXT[x](args) });
/** Is a valve planned on network t and not built yet? */
const valveDue = (s, v, t) => s.bld.some((b) => { if (!b || b.def !== 'valve' || b.st === 'done') return false; const k = v.g.at.get((b.z | 0) * PLANE + b.y * W + b.x); return k !== undefined && v.g.nodes[k].net === t.id; });
function info(s, v, t) {
  const R = recN(s), r = getKey(R.n, t.id) || [t.id, 0, 0, 0], w = strain(t, r), ice = frozenNet(R, t.id), sources = [], uses = [];
  for (const id of t.ports) {
    const b = bldById(s, id), p = b && pipePart(b); if (!p) continue;
    const h = holdsOf(r[1]);
    if (isGrille(b)) { const val = readUser(s, id)[2]; if (val === 2) sources.push(id); else uses.push(id); } else if (b.def === 'bellowsfan') (fanPush(s, b) ? sources : uses).push(id);
    else if (p.out.includes(h) || (!h && p.out.length)) sources.push(id); else if (p.in.includes(h) || !h) uses.push(id);
  }
  let y = null;
  if (t.ends.length) y = whyOf('burst', 'mend'); else if (ice) y = whyOf('frozen', 'lag'); else if (t.leaks.length) y = whyOf('leak', 'mend');
  else if (w.r >= PIPE.warnPct && !reliefOn(s, v, t, R)) y = valveDue(s, v, t) ? whyOf('hotDue', null, { n: w.r }) : whyOf('hot', 'relief', { n: w.r });
  else if (((getKey(R.w, t.id) || [0, 0])[1] & 2) && bare(s, v, t).length) y = whyOf('frost', 'lag');
  else if (!r[2] && !sources.length && uses.length) y = whyOf('noFill', uses.some((id) => pipePart(bldById(s, id)).in.includes('steam')) ? 'boiler' : 'pump');
  return { id: t.id, holds: holdsOf(r[1]), amount: r[2], capacity: capOf(t, r[1]), pressure: w.p, limit: w.lim, sources, uses, leaks: [...t.leaks, ...t.ends].sort((a, b) => a - b), size: t.size, at: t.at, tanks: t.tanks.slice(),
    frozen: ice, moved: r[3], gases: r[4] ? Object.fromEntries(GASES.map((g, k) => [g, r[4][k]])) : null, why: y ? y.text : null, key: y ? y.key : null, args: y ? y.args : {}, fix: y ? y.fix : null };
}
/** The network on voxel i (a piece, a tank), or the one the machine on it is on; what it gives comes before what it takes. */
export function netAt(s, i) {
  if (!hasPipes(s)) return null;
  const v = view(s), k = v.g.at.get(i) ?? v.g.tankAt.get(i);
  let id = k !== undefined ? v.g.nodes[k].net : 0;
  if (!id && v.broken.has(i)) for (const t of v.nets.values()) if (t.ends.includes(i)) { id = t.id; break; }
  if (!id) {
    const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null, l = b && v.ports.get(b.id);
    if (!l) return null;
    const p = pipePart(b);
    for (const h of [...p.out, ...p.in]) if (!id) { const q = portFor(s, v, b, kindNo(h)); if (q) id = q.t.id; }
    id = id || l[0].net;
  }
  const t = v.nets.get(id);
  return t ? info(s, v, t) : null;
}
export function pipeNets(s) { if (!hasPipes(s)) return []; const v = view(s); return [...v.nets.values()].sort((a, b) => a.id - b.id).map((t) => info(s, v, t)); }
/** The piece on voxel i, or null. st: 'ok' | 'leak' | 'frozen' | 'broken'. */
export function pipeAt(s, i) {
  const e = getKey(recP(s).p, i);
  if (!e) return null;
  const br = e[2] <= 0, ice = !br && frozenNet(recN(s), e[4]), leak = !br && e[2] < PIPE.leakHp;
  return { i, mat: e[1], st: br ? 'broken' : ice ? 'frozen' : leak ? 'leak' : 'ok', net: e[4], hp: e[2], br, ice, leak, lag: !!e[3] };
}
export function pipePieces(s, z = 0) {
  const out = [], P = recP(s), R = recN(s), v = view(s), by = new Map();
  for (const e of P.p) {
    if (zOf(e[0]) !== z) continue;
    const k = v.g.at.get(e[0]), t = k !== undefined ? v.nets.get(e[4]) : null, r = t ? getKey(R.n, e[4]) : null, a = pipeAt(s, e[0]);
    const o = { i: e[0], x: xOf(e[0]), y: yOf(e[0]), m: 0, up: false, dn: false, net: e[4], holds: r ? holdsOf(r[1]) : null, flow: r && r[1] ? Math.min(1, r[3] / PIPED[r[1]].cap) : 0, plan: false, bad: a.br || a.leak, warn: !!r && strain(t, r).r >= PIPE.warnPct, d: t ? dist(s, v, t).get(k) ?? -1 : -1, mat: e[1], st: a.st, lag: a.lag, ice: a.ice, leak: a.leak, br: a.br };
    if (k !== undefined && !v.g.nodes[k].iso) {
      const same = (j) => { const q = v.g.at.get(j) ?? v.g.tankAt.get(j); return q !== undefined && !v.g.nodes[q].iso && v.g.nodes[q].net === e[4]; };
      for (let d = 0; d < DIRS; d++) { const j = side(e[0], d); if (j < 0) continue; if (d < 4) { if (same(j)) o.m |= 1 << d; } else { const q = v.g.at.get(j); if (q !== undefined && v.g.nodes[q].net === e[4] && !v.g.nodes[q].iso) { if (d === 4) o.up = true; else o.dn = true; } } }
    }
    by.set(e[0], o); out.push(o);
  }
  // a torn piece, and the piece under a shut valve, are in no network, but the run still goes through them to the eye: joined to the
  // pieces beside them, straight through where there is one on both sides
  for (const o of out) {
    const k = v.g.at.get(o.i), cut = o.br || k === undefined;
    if (!cut && !v.g.nodes[k].iso) continue;
    const nb = [0, 1, 2, 3].map((d) => by.get(side(o.i, d)) || null), ns = nb[0] && nb[2], ew = nb[1] && nb[3];
    for (let d = 0; d < 4; d++) if (nb[d] && (cut || !(ns || ew) || (ns ? !(d & 1) : d & 1))) { o.m |= 1 << d; nb[d].m |= 1 << ((d + 2) & 3); }
  }
  // the machines beside a piece
  for (const [id, l] of v.ports) {
    const b = bldById(s, id); if (!b || (b.z | 0) !== z) continue;
    for (const i of tilesOf(s, b)) for (let d = 0; d < 4; d++) { const j = side(i, d), o = j >= 0 ? by.get(j) : null; if (o && !o.br && l.some((x) => x.net === o.net)) o.m |= 1 << ((d + 2) & 3); }
  }
  const plan = new Map();
  for (const b of s.bld) if (b && b.def === 'pipe' && b.st !== 'done' && (b.z | 0) === z) { const i = z * PLANE + b.y * W + b.x; if (by.has(i)) continue; const o = { i, x: b.x, y: b.y, m: 0, up: false, dn: false, net: 0, holds: holdsOf(b.rot | 0), flow: 0, plan: true, bad: false, warn: false, d: -1, mat: b.mat || 'wood', st: 'plan', lag: false, ice: false, leak: false, br: false }; plan.set(i, o); out.push(o); }
  if (plan.size) for (const b of s.bld) if (b && !isPiece(b) && (b.z | 0) === z && pipePart(b)) for (const i of tilesOf(s, b)) for (let d = 0; d < 4; d++) { const j = side(i, d), o = j >= 0 ? plan.get(j) : null; if (o) o.m |= 1 << ((d + 2) & 3); }
  for (const o of plan.values()) for (let d = 0; d < DIRS; d++) {
    const j = side(o.i, d); if (j < 0) continue;
    const p = plan.get(j) || by.get(j), fit = p && !(p.holds && o.holds && p.holds !== o.holds);
    if (d < 4) { if (fit) { o.m |= 1 << d; if (!p.plan) p.m |= 1 << ((d + 2) & 3); } } else if (planAt(s, j) || getKey(P.p, j)) { if (d === 4) o.up = true; else o.dn = true; }
  }
  return out.sort((a, b) => a.i - b.i);
}
export function valveState(s, b) {
  if (!isValve(b)) return null;
  const at = getKey(recN(s).vs, b.id);
  return { shut: modeOf(s, b.id) === LOCKED, over: !!at, at: at ? at[1] : 0, blow: readUser(s, b.id)[2] > 0 };
}
export function grilleState(s, b) { if (!isGrille(b)) return null; const u = readUser(s, b.id); return { depth: grilleDepth(s, b), way: u[2] === 1 ? 'out' : u[2] === 2 ? 'in' : null, wet: u[1] > 0, shut: modeOf(s, b.id) === LOCKED }; }
export const fanWay = (s, b) => (fanPush(s, b) ? 'push' : 'draw');
export function ledger(s, holds) {
  const k = kindNo(holds), R = recN(s), l = R.led[holds] || [0, 0, 0, 0];
  let held = 0;
  for (const e of R.n) if (e[1] === k) held += e[2];
  if (k === WATER) { for (const u of R.u) held += u[1]; for (const b of R.b) held += b[1]; }
  return { in: l[0], out: l[1], used: l[2], lost: l[3], held };
}
/** Why machine b does nothing now, as far as pipes go: null when they are not the reason. */
export function pipeWhy(s, b) {
  if (!b || b.st !== 'done') return null;
  if (b.def === 'pressuregauge') return pressureNear(s, b) < 0 ? whyOf('noPipe') : null;
  const p = pipePart(b);
  if (!p) return null;
  const R = recN(s), v = view(s), l = v.ports.get(b.id);
  const mine = b.def === 'valve' || b.def === 'grille' || b.def === 'tank' || b.def === 'radiator' || b.def === 'steamengine';
  if (isPipeRunner(b) && modeOf(s, b.id) === LOCKED) return whyOf('shut', 'on');
  if (isValve(b)) return null;
  if (isTank(b)) { const e = getKey(recP(s).t, b.id), t = e && v.nets.get(e[1]); if (!t) return null; if (t.nodes.length < 2 && !t.ports.length) return whyOf('noPipe', 'pipe'); const n = info(s, v, t); return n.key ? { key: n.key, args: n.args, fix: n.fix, text: n.why } : null; }
  if (!l) return mine ? whyOf('noPipe', 'pipe') : boilerWhy(s, b, null);
  const want = [...p.out, ...p.in].map(kindNo), bad = want.length ? wrongPipe(s, v, b, want) : null;
  if (bad) return whyOf('mix', 'flush', { has: bad });
  if (want.includes(STEAM) && !isBoiler(b) && l.every((x) => !(getKey(R.n, x.net) || [0, 1])[1] && v.nets.get(x.net).nodes.some((k) => !fits(STEAM, v.g.nodes[k].cls)))) return whyOf('wood', 'pipe');
  const net = v.nets.get(l[0].net), n = info(s, v, net);
  if (n.key && (['mend', 'lag', 'relief'].includes(n.fix) || n.key === 'flow3.why.hotDue')) return { key: n.key, args: n.args, fix: n.fix, text: n.why };
  if (isPump(b)) { const st = pumpOn(s, b); if (st === 'dry') return whyOf('dry', 'water'); const q = portFor(s, v, b, WATER, true); return st === 'full' && q && Math.floor((q.r[2] * 100) / capOf(q.t, WATER)) < 60 ? whyOf('high') : null; }
  if (isBoiler(b)) return boilerWhy(s, b, l);
  if (b.def === 'steamengine') {
    if (!netOf(s, b)) return whyOf('noLoad', 'axle');
    const pct = readUser(s, b.id)[2], q = portFor(s, v, b, STEAM);
    if (!q || (!pct && q.r[2] <= 0)) return whyOf('noSteam', 'boiler');
    return pct && pct < 60 ? whyOf('lowSteam', 'boiler', { n: pct }) : null;
  }
  if (b.def === 'radiator') return readUser(s, b.id)[2] ? null : whyOf('noSteam', 'boiler');
  if (isGrille(b)) return n.holds === 'water' && !readUser(s, b.id)[1] ? whyOf('noWater', 'pump') : n.holds ? null : whyOf('empty', 'pump');
  if (p.in.includes('water')) return readUser(s, b.id)[1] > 0 ? null : whyOf('noWater', 'pump');
  return null;
}
function boilerWhy(s, b, l) {
  if (!isBoiler(b)) return null;
  const t = boilerState(b);
  if (t.lit) return null;
  if (t.fuel < BOILER.fuel) return whyOf('noFuel', 'fuel');
  return l || boilerWater(s, b) < 0 ? whyOf('noWater', 'pump') : null;
}

// ---- old holds ---------------------------------------------------------------------------------------------------------------------
/** The hand pump is one of the Simple machines now: a hold that knows Waterworks knows them. */
export function knowPumps(s) {
  const T = allOf('tech'), at = (id) => T.findIndex((t) => t.id === id), i = at('simplemachines'), w = at('waterworks'), A = s.colony && s.colony.techs;
  if (i < 0 || w < 0 || !A || !getBit(A, w) || getBit(A, i)) return false;
  setBit(A, i, 1);
  return true;
}
registerSubMigration('pipes', knowPumps, { flag: 'FLOW3', order: 86 });   // before 'know2' (90), as 'mech2'

// ---- v0.11 CHEM (a sealing canister, colony/chemistry.js, which fills this in) -----------------------------------------------------
/** sealed(s, t): is network t sealed now? A piece that breaks after that still pours until it is mended. */
export const PIPE_CHEM = { sealed: null };
/** The network of the pipe or tank on voxel i: its id, or 0. */
export function netIdAt(s, i) { const g = view(s).g, k = g.at.get(i) ?? g.tankAt.get(i); return k === undefined ? 0 : g.nodes[k].net; }
/** Close every crack and break of the network at voxel i. Returns how many. */
export function sealNet(s, i) {
  let n = 0;
  for (let k = 0; k < 99; k++) {   // again while a mended break joins it to a stretch with cracks of its own
    const at = netAt(s, i), t = at && view(s).nets.get(at.id), l = t ? [...new Set([...t.leaks, ...t.ends])].sort((a, b) => a - b) : [];
    if (!l.length) break;
    for (const q of l) { const e = getKey(recP(s).p, q); if (e) setPiece(s, q, e[1]); }
    n += l.length;
  }
  return n;
}

// ---- install -------------------------------------------------------------------------------------------------------------------------
export function installPipes() {
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  Object.assign(PUMP_HOOK, { state: pumpOn, stroke: pumpInto, call: pumpCall, bucket: bucketNear });
  Object.assign(PIPE_HOOK, { drink: boilerDrink, piped: boilerPiped, strain: boilerStrain, engine: enginePct,
    fired: (s, b) => { addGas(s, (b.z | 0) * PLANE + b.y * W + b.x, 'smoke', PIPE.smoke); } });
  RADIATOR.on = radiatorOn;
  FIELD_HOOK.wet = pipeWet;
  bindPipePlace((s, def, i, mat) => (def === 'pipelag' ? (getKey(recP(s).p, i) ? null : 'there is no pipe there') : pipeRefuse(s, i, mat)));
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'pipes')) registerSystem('mechanisms', 'pipes', pipeSystem, 28);
  registerApplier('pipe', (s, c) => OPS[c.op](s, c));
}
