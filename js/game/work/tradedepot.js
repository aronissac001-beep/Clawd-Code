// v0.8 TRD: the trade depot (docs/FEATURES-v08.md F4; owner TRD). The depot is the 'tradepost' structure (shown as
// "Trade depot"); js/game/work/depot.js is the CITY depot and has nothing to do with this file.
// Every rule runs only while TRADE2 is on (colony/haggle.js trade2On) and only for a visit startVisit gave a `depot`.
//
// A caravan's walk: when a visit arrives (colony/trade.js arrive), startVisit looks for the first finished depot (s.bld
// order) whose unloading spot (depotSpot: the first open tile in the ring around its footprint, the tile below its middle
// first) a walker can reach from the map edge: up to TRADE2.edgeTries open edge voxels (index order, the first picked by
// hash32(seed, visit id)), one synchronous A* each (systems/pathing.js findPath; one path per arrival). Found: the visit
// saves its road (the start voxel and the path's voxels), the tick it reaches the depot (`arr`: TRADE2.tileTicks a tile),
// its walkers (`wn`) and stays TRADE2 stay 1 day from arrival (`until`). Not found: `depot: -1` (the old drop at the hold
// centre, and TRADE2.noDepotPct prices). caravanAt(s, v) is where the wagon is now (the renderer's glue reads it).
// Unloading (depotTick, every tick while a visit walks): at `arr` its stock is laid out as forbidden stacks on free tiles
// within TRADE2.lotR of the spot (ring order), one stack each, and recorded as lots [[itemId, n]] (owned by the visit:
// forbidden, so haulers leave them). Buying takes from the lots (lotsTake) and the hold's goods land on the depot.
// The bring list: visit.bring = [[k, m, n]] (the depotBring command). The Trade depot work giver (Haul) carries stockpiled
// stacks of a row to the spot while fewer than n lie there for sale; the toil 'tdLay' lays the load as a forbidden stack on
// a free tile by the depot and records it in visit.sale [[itemId, n]]. Only goods in `sale` can be sold to a depot visit
// (saleHave, saleTake). When the visit leaves (visitGone) its remaining lots go with it and the hold's unsold goods are
// allowed again (haulers carry them back).
// Determinism: buildings in s.bld order, tiles in index or ring order, stacks in id order; hash32 for the edge pick; no
// stream draws, so a hold where TRADE2 is off, or that never builds a depot, draws exactly as before.

import { W, H, D, PLANE, idx, tx, ty, tz, inB } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { def, structDef } from '../core/content.js';
import { findPath, GOAL } from '../systems/pathing.js';
import { SIDE } from '../world/pass.js';
import { skyZAt } from '../world/vertical.js';
import { T, makeJob, registerToil, keyItem, keyBld, NEXT } from './jobs.js';
import { getItem, spawn, take, put, carried, capAt, countOn, setForbidden, inStockpile, candidates as itemCandidates, freeCount, stackLimit, categoryOf } from './items.js';
import { catChain } from './stockpiles.js';
import { colTile } from './reserve.js';
import { reachableFrom, distTo, openTarget } from './windex.js';
import { capUnits } from './construct.js';
import { TRADE2 as TD } from '../../data/trade2.js';
import { trade2On, refusedBy } from '../colony/haggle.js';

export const DEPOT_DEF = 'tradepost';
const visitsOf = (s) => (s.colony && s.colony.trade && Array.isArray(s.colony.trade.visits) ? s.colony.trade.visits : []);
const visitById = (s, id) => visitsOf(s).find((v) => v.id === id) || null;
const sizeOfB = (b) => { const d = structDef(b.def); return (d && d.size) || [1, 1]; };
const open = (s, i) => s.rt.walkCost[i] !== 0;

/** The finished trade depots, in s.bld order. */
export function depotsOf(s) { const out = []; for (const b of s.bld) if (b && b.st === 'done' && b.def === DEPOT_DEF) out.push(b); return out; }
/** Ring tiles around building b's footprint at distance r (index order of a walk: top row, sides, bottom row). */
function ring(b, r) {
  const [sw, sh] = sizeOfB(b), z = b.z | 0, x0 = b.x - r, y0 = b.y - r, x1 = b.x + sw - 1 + r, y1 = b.y + sh - 1 + r, out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (x !== x0 && x !== x1 && y !== y0 && y !== y1) continue;
    if (inB(x, y)) out.push(idx(x, y, z));
  }
  return out;
}
/** The depot's unloading spot: the open tile below its middle, else the first open ring tile that holds stacks; -1. */
export function depotSpot(s, b) {
  if (!b) return -1;
  const [sw, sh] = sizeOfB(b), mx = b.x + (sw >> 1), my = b.y + sh;
  if (inB(mx, my)) { const i = idx(mx, my, b.z | 0); if (open(s, i) && capAt(s, i) > 0) return i; }
  for (const i of ring(b, 1)) if (open(s, i) && capAt(s, i) > 0) return i;
  return -1;
}
/** Free tiles for a stack near the spot (same level, rings 0..lotR around it, index order within a ring). */
function freeTileNear(s, spot) {
  const x0 = tx(spot), y0 = ty(spot), z = tz(spot);
  for (let r = 0; r <= TD.lotR; r++) for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
    if (Math.max(Math.abs(x - x0), Math.abs(y - y0)) !== r || !inB(x, y)) continue;
    const i = idx(x, y, z);
    if (capAt(s, i) > 0 && countOn(s, i) === 0 && !inStockpile(s, i)) return i;
  }
  return -1;
}
/** Open map-edge voxels a walker can stand on (the surface level of each edge column at D > 1), ascending. */
export function edgeStarts(s) {
  const out = [], col = (c) => { const z = D > 1 ? Math.min(D - 1, skyZAt(s, c)) : 0; const i = z * PLANE + c; if (open(s, i)) out.push(i); };
  for (let x = 0; x < W; x++) col(x);
  for (let y = 1; y < H - 1; y++) { col(y * W); col(y * W + W - 1); }
  for (let x = 0; x < W; x++) col((H - 1) * W + x);
  return out.sort((a, b) => a - b);
}
/** The road from the edge to `spot`: [start, ...voxels] or null (TRADE2.edgeTries starts tried). */
function roadTo(s, spot, seedKey) {
  const starts = edgeStarts(s);
  if (!starts.length) return null;
  const n = Math.min(TD.edgeTries, starts.length), first = hash32(s.seed >>> 0, 'trd', seedKey) % starts.length, step = Math.max(1, Math.floor(starts.length / n));
  for (let k = 0; k < n; k++) {
    const from = starts[(first + k * step) % starts.length];
    const r = findPath(s, from, spot, GOAL.TILE, SIDE.COL);
    if (r && (r.status === 'ok' || r.status === 'here') && r.tiles) return [from, ...Array.from(r.tiles)];
  }
  return null;
}

/** A visit arrives with TRADE2 on (trade.js arrive): pick the depot and start the walk, else mark it depot-less. */
export function startVisit(s, v) {
  for (const b of depotsOf(s)) {
    const spot = depotSpot(s, b);
    if (spot < 0) continue;
    const road = roadTo(s, spot, v.id);
    if (!road) continue;
    v.depot = b.id;
    v.road = road;
    v.arr = s.tick + (road.length - 1) * TD.tileTicks;
    v.wn = TD.walkers[0] + (hash32(s.seed >>> 0, 'trdw', v.id) % (TD.walkers[1] - TD.walkers[0] + 1));
    v.until = v.arr + TICKS_PER_DAY;   // VISIT.stayD (1) days from arrival
    return v;
  }
  v.depot = -1;
  return v;
}
/** Where the caravan's wagon is now (a voxel of its road; the spot once it has arrived), or -1 for a visit with no road. */
export function caravanAt(s, v) {
  if (!v || !Array.isArray(v.road) || !v.road.length) return -1;
  const k = Math.max(0, Math.min(v.road.length - 1, Math.floor((s.tick - (v.arr - (v.road.length - 1) * TD.tileTicks)) / TD.tileTicks)));
  return v.road[k];
}
export const onRoad = (s, v) => !!v && Number.isInteger(v.arr) && s.tick < v.arr;
/** The depot's spot for a visit (-1 when it has none or the building is gone). */
export const spotOf = (s, v) => { const b = v && v.depot >= 0 ? s.bld[v.depot] : null; return b && b.def === DEPOT_DEF ? depotSpot(s, b) : -1; };

/** Lay the visit's stock out as its lots (once, at arrival). */
export function unload(s, v) {
  if (Array.isArray(v.lots)) return;
  v.lots = [];
  const spot = spotOf(s, v);
  if (spot < 0) return;
  for (const e of v.stock || []) {
    let left = e.n | 0;
    const lim = stackLimit(e.k);
    while (left > 0) {
      const i = freeTileNear(s, spot);
      if (i < 0) return;
      const n = Math.min(left, lim), id = spawn(s, e.k, e.m ?? null, e.q | 0, n, tx(i), ty(i), { f: true, z: tz(i) });
      if (id < 0) return;
      v.lots.push([id, n]);
      left -= n;
    }
  }
}
/** Every tick with TRADE2 on: caravans that reach their depot unload. */
export function depotTick(s) {
  for (const v of visitsOf(s)) if (Number.isInteger(v.arr) && v.depot >= 0 && !v.lots && s.tick >= v.arr) unload(s, v);
}
// v0.9.4 W9-SHIP (ECON2): a goods row that names its quality (g.q set) takes only stacks of that quality
const qOk = (g, it) => g.q === undefined || g.q === null || (it.q | 0) === (g.q | 0);
const lotMatch = (it, k, m) => it && it.f && it.k === k && (m === undefined || m === null || it.m === m);
/** Take n of { k, m } from the visit's lots (bought goods); returns how many came off the ground. */
export function lotsTake(s, v, k, m, n) {
  let left = n;
  for (const l of v.lots || []) {
    if (left <= 0) break;
    const it = getItem(s, l[0]);
    if (!lotMatch(it, k, m) || l[1] <= 0) continue;
    const b = take(s, it.id, Math.min(left, l[1], it.n));
    if (b) { l[1] -= b.n; left -= b.n; }
  }
  if (v.lots) v.lots = v.lots.filter((l) => l[1] > 0);
  return n - left;
}
/** Units of { k, m } the hold has laid out for sale at the visit's depot. */
export function saleHave(s, v, g) {
  let n = 0;
  for (const l of v.sale || []) { const it = getItem(s, l[0]); if (lotMatch(it, g.k, g.m) && qOk(g, it)) n += Math.min(l[1], it.n); }
  return n;
}
/** Take n of { k, m } from the goods laid out for sale; returns how many were taken. */
export function saleTake(s, v, g, n) {
  let left = n;
  for (const l of v.sale || []) {
    if (left <= 0) break;
    const it = getItem(s, l[0]);
    if (!lotMatch(it, g.k, g.m) || !qOk(g, it)) continue;
    const b = take(s, it.id, Math.min(left, l[1], it.n));
    if (b) { l[1] -= b.n; left -= b.n; }
  }
  if (v.sale) v.sale = v.sale.filter((l) => l[1] > 0);
  return n - left;
}
/** Where bought goods land for a depot visit: the spot (null: use trade.js dropSpot). */
export function landing(s, v) { const i = spotOf(s, v); return i < 0 ? null : [tx(i), ty(i), tz(i)]; }
/** The visit leaves (trade.js departures): its lots go with it, the hold's unsold goods are allowed again. */
export function visitGone(s, v) {
  for (const l of v.lots || []) { const it = getItem(s, l[0]); if (it && it.f && l[1] > 0) take(s, it.id, Math.min(l[1], it.n)); }
  for (const l of v.sale || []) { const it = getItem(s, l[0]); if (it && it.f) setForbidden(s, it.id, false); }
  v.lots = []; v.sale = [];
}

// ---- The bring list and its haul -----------------------------------------------------------------------------
const dealsIn = (cats, k) => { try { return catChain(categoryOf(k)).some((c) => cats.includes(c)); } catch (_) { return false; } };
/** The depotBring command { visitId, k, m, n }: n of { k, m } wanted on the depot (0 drops the row). */
export function depotBringCmd(s, c) {
  if (!trade2On()) return { ok: false, reason: 'the trade depot comes in a later version' };
  const v = visitById(s, c.visitId);
  if (!v || s.tick >= v.until) return { ok: false, reason: 'no trader is visiting' };
  if (!(v.depot >= 0)) return { ok: false, reason: 'the caravan has no trade depot to come to' };
  const t = def('trader', v.trader), d = def('item', c.k);
  if (!t || !d) return { ok: false, reason: 'unknown goods' };
  if (refusedBy(t, c.k)) return { ok: false, reason: `the ${t.name} will not take that` };
  if (!dealsIn(t.buys || [], c.k)) return { ok: false, reason: `the ${t.name} does not buy that` };
  const m = c.m ?? null;
  const rows = Array.isArray(v.bring) ? v.bring.filter((r) => !(r[0] === c.k && r[1] === m)) : [];
  if (c.n > 0) rows.push([c.k, m, c.n]);
  v.bring = rows;
  return { ok: true, n: c.n };
}
/** Units of a bring row still wanted at the depot. */
const needOf = (s, v, r) => Math.max(0, r[2] - saleHave(s, v, { k: r[0], m: r[1] }));
/** Visits whose depot takes goods now: arrived, unloaded, staying, with a bring row still wanting some. */
function bringVisits(s) {
  if (!trade2On()) return [];
  const out = [];
  for (const v of visitsOf(s)) if (v.depot >= 0 && Array.isArray(v.lots) && s.tick < v.until && Array.isArray(v.bring) && v.bring.some((r) => needOf(s, v, r) > 0) && spotOf(s, v) >= 0) out.push(v);
  return out;
}
function target(s, col, v, r) {
  const need = needOf(s, v, r), spot = spotOf(s, v);
  if (need <= 0 || spot < 0 || !openTarget(s, col, keyBld(v.depot)) || !reachableFrom(s, col, spot)) return null;
  const f = { k: r[0], holder: col.id, minN: 1, pred: (it) => inStockpile(s, idx(it.x, it.y, it.z | 0)) };
  if (r[1] !== null) f.m = r[1];
  const src = itemCandidates(s, f, colTile(col), (i) => reachableFrom(s, col, i), 4);
  if (!src.length) return null;
  const it = src[0];
  return { key: keyBld(v.depot), id: it.id, v: v.id, r, need, spot, d: distTo(s, col, idx(it.x, it.y, it.z | 0)), plan: null };
}
function plan(s, col, t) {
  const it = getItem(s, t.id);
  if (!it || it.f) return null;
  const n = Math.min(t.need, stackLimit(it.k), capUnits(col, it.k), freeCount(s, it.id, col.id));
  if (n <= 0) return null;
  const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n), T.carry(t.spot), { t: 'tdLay', v: t.v }];
  return { job: makeJob('trade', t.key, toils), claims: [[keyItem(it.id), n], [t.key, 0]] };
}
export const TRADE_DEPOT_GIVER = Object.freeze({
  id: 'tradeDepot', work: 'haul', order: 6,
  board: (s) => bringVisits(s).length > 0,
  candidates(s, col, k) {
    const out = [];
    for (const v of bringVisits(s)) for (const r of v.bring) { const t = target(s, col, v, r); if (t) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.id - q.id);
    return out.slice(0, k);
  },
  valid(s, col, t) {
    const v = visitById(s, t.v);
    if (!v || !bringVisits(s).includes(v)) return false;
    const r = v.bring.find((x) => x[0] === t.r[0] && x[1] === t.r[1]);
    const t2 = r ? target(s, col, v, r) : null;
    if (!t2 || t2.id !== t.id) return false;
    t.need = t2.need; t.spot = t2.spot;
    t.plan = plan(s, col, t);
    return !!t.plan;
  },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
  fromTarget() { return null; },
});
/** Lay what the hauler carries for sale by the depot (a forbidden stack on a free tile; leftovers drop as usual). */
function layToil(s, col, job, toil) {
  const c = carried(col), v = visitById(s, toil.v);
  if (!c) return NEXT;
  const spot = v && s.tick < v.until ? spotOf(s, v) : -1;
  if (spot < 0) return NEXT;
  const i = freeTileNear(s, spot);
  if (i < 0) return NEXT;
  const n0 = c.n, id = put(s, c, tx(i), ty(i), { f: true, z: tz(i) });
  if (id >= 0) { if (!Array.isArray(v.sale)) v.sale = []; v.sale.push([id, n0 - c.n]); }
  if (c.n <= 0) job.carry = null;
  return NEXT;
}

/** Register the toil, the command and (unless `giver` is false) the work giver (work/index.js installWork; idempotent). */
export function installTradeDepot({ giver = true } = {}) {
  registerToil('tdLay', layToil);
  registerApplier('depotBring', depotBringCmd);
  if (giver && !BUS.workGivers.includes(TRADE_DEPOT_GIVER)) BUS.workGivers.push(TRADE_DEPOT_GIVER);
}
