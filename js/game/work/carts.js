// Mine-cart lines (owner E; EMBERCROWN-WORLD.md 5 P2 row 18, 11 item 18, step W6.6; R3 Z4 "mine-cart tracks
// with ramps").
//
// A line is a 4-connected run of line pieces on one level, one piece per tile (js/data/structures/storage.js,
// G): 'track', 'ramptrack', 'cartstop' and 'minecart'. A ramp track joins the line to the pieces beside the far
// end of a dug ramp beside it (B's rampLinks, js/game/world/vertical.js), so a line climbs or drops a level.
// Only finished pieces count.
//
// The cart's own tile is its home. Every CART.scanTicks an idle cart looks at the stacks lying within
// CART.reach tiles of its home (Chebyshev, same level; tile then id order) and at the stops on its line,
// nearest first. A stack goes on board when a stockpile tile within CART.reach of a stop takes it (the zone's
// filter accepts it, its priority beats where the stack lies now, the tile has a free slot): the first stack
// that fits fixes the trip's stop, and up to `cap` stacks (the cart row, 10) that fit there come along. The
// cart loads (CART.loadTicks a stack), runs to the stop (CART.tileTicks a tile, CART.rampTicks through a ramp),
// unloads into the slots it chose (or the nearest room: spilled around the stop) and runs home. So a cart never
// carries what no stop can store, and never moves a stack to a priority that is not higher (no ping-pong with
// the haulers). Haulers feed it by storing near its home; miners and cutters drop work beside it.
//
// Saved state (plain JSON on the colony record, made when the first trip starts, so every old save and every
// hold without a cart has none):
//   s.colony.carts = { v: 1, runs, stacks, trips: [{ b, stop, home, at, run, arr, back, done, cargo: [{ t, bn }] }] }
//   b: the cart's building id; stop: the stop's id; home / at: their voxels; run: ticks one way; arr: the tick it reaches the stop
//   (and unloads); back: the tick it is home again (the trip ends); cargo: bundles (items.js makeBundle) with
//   their chosen slot voxel t.
// Determinism: buildings in s.bld order, tiles in index order, stacks in id order; no rng, no rt key (the line
// is a pure walk of s.rt.occ, rebuilt at each scan).
//
// Hooks into other owners' code (requests in the W6.6 report):
//   work/index.js (E)   installWork() calls installCarts() (the 'colony' tick system 'carts' and the ramp
//                       track placement rule)
//   world/pass.js (B)   line pieces are walked over (FURN), as furniture is
//   engine/art (D)      keys.js / index.js register struct.track, struct.ramptrack, struct.cartstop and
//                       struct.minecart from the painters in js/engine/art/vertical.js (trackMask for the rails)
//   render (C)          draws the cart away from home at cartAt(s, b)

import { W, H, PLANE, idx, tx, ty, tz } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { bldById, zoneById } from '../core/state.js';
import { structDef } from '../core/content.js';
import { stacksOn, getItem, take, putAt, freeCount, countOn, capAt } from './items.js';
import { curPri, zoneAccepts } from './stockpiles.js';
import { rampLinks, rampTrackWhy } from '../world/vertical.js';

export const CART = Object.freeze({
  stacks: 10,        // stacks a trip when the cart row has no cap
  reach: 2,          // tiles around the home (loading) and a stop (unloading)
  tileTicks: 4,      // a tile of track (walking is about 6.5: x 1.6, R2 7.8 "haul speed x1.6 along track")
  rampTicks: 12,     // through a ramp to the next level (3 tiles of track)
  loadTicks: 6,      // a stack on or off
  scanTicks: 20,     // idle carts look for a load this often (1 s at 1x)
  maxNodes: 4096,    // a line longer than this is cut (the scan stays bounded)
});
/** The line piece defs. */
export const LINE = Object.freeze(['track', 'ramptrack', 'cartstop', 'minecart']);
const LINE_SET = new Set(LINE);
export const isLineDef = (id) => LINE_SET.has(id);
const isPiece = (b) => !!b && b.st === 'done' && LINE_SET.has(b.def);
const isCart = (b) => !!b && b.st === 'done' && b.def === 'minecart';
/** The finished line piece on voxel i, or null. */
export function pieceAt(s, i) {
  const o = s.rt.occ[i];
  if (o < 0) return null;
  const b = bldById(s, o);
  return isPiece(b) ? b : null;
}
/** Stacks a trip of cart b (its row's cap). */
export const cartCap = (b) => { const d = structDef(b.def); return (d && d.cap) | 0 || CART.stacks; };
const voxOf = (b) => idx(b.x, b.y, b.z | 0);

// ---- The line ---------------------------------------------------------------------------------------
const D4 = [-W, 1, W, -1];   // N, E, S, W
/** Line neighbours of piece b on voxel i: fn(j, cost units) (1 a tile, 3 through a ramp). */
function eachNext(s, i, b, fn) {
  const x = i % W, y = ((i % PLANE) / W) | 0;
  for (let k = 0; k < 4; k++) {
    if ((k === 0 && y === 0) || (k === 1 && x === W - 1) || (k === 2 && y === H - 1) || (k === 3 && x === 0)) continue;
    const j = i + D4[k];
    if (pieceAt(s, j)) fn(j, 1);
  }
  for (const j of rampLinks(s, i)) {
    const nb = pieceAt(s, j);
    if (nb && (b.def === 'ramptrack' || nb.def === 'ramptrack')) fn(j, 3);
  }
}
/**
 * The line from voxel `home` (a piece): Map voxel -> { d (units: a tile 1, a ramp 3), p (the voxel before it) }.
 * Dial's buckets with a fixed neighbour order, so ties always resolve the same way.
 */
export function lineFrom(s, home) {
  const out = new Map();
  const hb = pieceAt(s, home);
  if (!hb) return out;
  out.set(home, { d: 0, p: -1 });
  const buckets = [[home]];
  for (let d = 0; d < buckets.length; d++) {
    const q = buckets[d];
    if (!q) continue;
    for (let k = 0; k < q.length; k++) {
      const i = q[k], e = out.get(i);
      if (e.d !== d) continue;
      if (out.size >= CART.maxNodes) return out;
      eachNext(s, i, pieceAt(s, i), (j, c) => {
        const nd = d + c, f = out.get(j);
        if (f && f.d <= nd) return;
        out.set(j, { d: nd, p: i });
        (buckets[nd] || (buckets[nd] = [])).push(j);
      });
    }
  }
  return out;
}
/** The stops on cart b's line, nearest first (then by id): [{ b, i, d }]. */
export function stopsOf(s, b, line = lineFrom(s, voxOf(b))) {
  const out = [];
  for (const [i, e] of line) { const p = pieceAt(s, i); if (p && p.def === 'cartstop') out.push({ b: p, i, d: e.d }); }
  out.sort((a, c) => a.d - c.d || a.b.id - c.b.id);
  return out;
}
/** The rails mask of piece b for its art: N 1, E 2, S 4, W 8 (neighbours that are line pieces, any state). */
export function trackMask(s, b) {
  if (!s || !b) return 0;
  const z = b.z | 0;
  let m = 0;
  const at = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const o = s.rt.occ[idx(x, y, z)]; const n = o >= 0 ? bldById(s, o) : null; return !!n && LINE_SET.has(n.def); };
  if (at(b.x, b.y - 1)) m |= 1;
  if (at(b.x + 1, b.y)) m |= 2;
  if (at(b.x, b.y + 1)) m |= 4;
  if (at(b.x - 1, b.y)) m |= 8;
  return m;
}

// ---- Slots and loads ----------------------------------------------------------------------------------
/** Tiles within CART.reach of voxel c on its level, in index order. */
function around(c) {
  const x0 = tx(c), y0 = ty(c), z = tz(c), out = [];
  for (let y = Math.max(0, y0 - CART.reach); y <= Math.min(H - 1, y0 + CART.reach); y++) {
    for (let x = Math.max(0, x0 - CART.reach); x <= Math.min(W - 1, x0 + CART.reach); x++) out.push(idx(x, y, z));
  }
  return out;
}
const zoneAt = (s, t) => { const zid = s.L.zone[t]; return zid ? zoneById(s, zid) : null; };
/** Free stack slots on stockpile tile t (0 when it is no storage tile). */
const roomAt = (s, t) => (zoneAt(s, t) ? Math.max(0, capAt(s, t) - countOn(s, t)) : 0);
/** The first slot around a stop that takes stack-like `it` (kind k) above priority `cur`, or -1. */
function slotFor(s, slots, it, cur, left) {
  for (const t of slots) {
    if ((left.get(t) | 0) <= 0) continue;
    const z = zoneAt(s, t);
    if (z && z.pri > cur && zoneAccepts(z, it)) return t;
  }
  return -1;
}
/** Plan and start a trip for idle cart b. Returns true when it left. */
function startTrip(s, r, b) {
  const home = voxOf(b);
  const line = lineFrom(s, home);
  const stops = stopsOf(s, b, line);
  if (!stops.length) return false;
  const cap = cartCap(b);
  // the slots of each stop, made when the stop is first asked
  const slotsOf = new Map(), leftOf = new Map();
  const slots = (st) => {
    let a = slotsOf.get(st.i);
    if (!a) {
      a = around(st.i).filter((t) => roomAt(s, t) > 0);
      const left = new Map();
      for (const t of a) left.set(t, roomAt(s, t));
      slotsOf.set(st.i, a); leftOf.set(st.i, left);
    }
    return a;
  };
  let stop = null;
  const pick = [];
  for (const t of around(home)) {
    if (t === home) continue;
    for (const id of stacksOn(s, t)) {
      const it = getItem(s, id);
      if (!it || it.f || !(it.n > 0) || freeCount(s, id) < it.n) continue;
      const cur = curPri(s, it);
      if (stop) {
        const u = slotFor(s, slotsOf.get(stop.i), it, cur, leftOf.get(stop.i));
        if (u >= 0) { leftOf.get(stop.i).set(u, leftOf.get(stop.i).get(u) - 1); pick.push([id, u]); }
      } else {
        for (const st of stops) {
          const u = slotFor(s, slots(st), it, cur, leftOf.get(st.i));
          if (u < 0) continue;
          stop = st; leftOf.get(st.i).set(u, leftOf.get(st.i).get(u) - 1); pick.push([id, u]);
          break;
        }
      }
      if (pick.length >= cap) break;
    }
    if (pick.length >= cap) break;
  }
  if (!stop) return false;
  const cargo = [];
  for (const [id, t] of pick) { const it = getItem(s, id); const bn = it ? take(s, id, it.n) : null; if (bn) cargo.push({ t, bn }); }
  if (!cargo.length) return false;
  const run = runTicks(s, line, stop.i);
  const work = CART.loadTicks * cargo.length;
  const arr = s.tick + work + run;
  r.trips.push({ b: b.id, stop: stop.b.id, home, at: stop.i, run, arr, back: arr + work + run, done: false, cargo });
  r.runs++; r.stacks += cargo.length;
  return true;
}
/** Ticks along the line from its home to voxel `to` (the units walked back through the parents). */
function runTicks(s, line, to) {
  let ticks = 0;
  for (let i = to, e = line.get(i); e && e.p >= 0; i = e.p, e = line.get(i)) ticks += e.d - line.get(e.p).d === 1 ? CART.tileTicks : CART.rampTicks;
  return ticks;
}
/** Unload a trip at its stop: each bundle into its slot, else any slot around the stop that takes it, else spilled there. */
function unload(s, r, trip) {
  const slots = around(trip.at);
  for (const c of trip.cargo) {
    const bn = c.bn;
    const ok = (t) => { const z = zoneAt(s, t); return !!z && zoneAccepts(z, bn) && roomAt(s, t) > 0; };
    if (ok(c.t)) putAt(s, bn, c.t);
    for (let k = 0; k < slots.length && bn.n > 0; k++) if (ok(slots[k])) putAt(s, bn, slots[k]);
    if (bn.n > 0) putAt(s, bn, trip.at);
    if (bn.n > 0) putAt(s, bn, trip.home);
  }
  trip.cargo = [];
  trip.done = true;
}

// ---- The record and the tick ---------------------------------------------------------------------------
/** The record, made on the first trip. */
export function cartsOf(s) {
  let r = s.colony.carts;
  if (!r) r = s.colony.carts = { v: 1, runs: 0, stacks: 0, trips: [] };
  return r;
}
/** Trips and stacks moved so far. */
export const cartStats = (s) => { const r = s.colony && s.colony.carts; return r ? { runs: r.runs, stacks: r.stacks } : { runs: 0, stacks: 0 }; };
/** The trip cart b is on, or null (it is home). */
export const tripOf = (s, b) => { const r = s.colony && s.colony.carts; return r ? r.trips.find((t) => t.b === b.id) || null : null; };

/** Tick (slot 'colony'): unload the trips that reach their stop, end the trips that are home, then send idle carts. */
export function cartTick(s) {
  const r = s.colony.carts;
  if (r && r.trips.length) {
    let keep = null;
    for (let k = 0; k < r.trips.length; k++) {
      const t = r.trips[k];
      if (!t.done && t.arr <= s.tick) unload(s, r, t);
      if (t.done && t.back <= s.tick) { if (!keep) keep = r.trips.slice(0, k); continue; }
      if (keep) keep.push(t);
    }
    if (keep) r.trips = keep;
  }
  if (s.tick % CART.scanTicks !== 0) return;
  let rr = r;
  for (const b of s.bld) {
    if (!isCart(b)) continue;
    if (rr && rr.trips.some((t) => t.b === b.id)) continue;
    const rec = rr || { v: 1, runs: 0, stacks: 0, trips: [] };
    if (startTrip(s, rec, b) && !rr) rr = s.colony.carts = rec;
  }
}

// ---- Render reads (never the sim) ------------------------------------------------------------------------
const PATHS = new WeakMap();
/**
 * Where cart b is drawn: null at home, else { i, j, f }: between voxels i and j, f (0..1) of the way. Out at
 * its stop (arr to arr + unloading) it stands on the stop.
 */
export function cartAt(s, b, tick = s.tick) {
  const t = tripOf(s, b);
  if (!t) return null;
  let path = PATHS.get(t);
  if (!path) {
    const line = lineFrom(s, t.home);
    path = [];
    for (let i = t.at, e = line.get(i); e; i = e.p, e = line.get(i)) { path.push(i); if (e.p < 0) break; }
    path.reverse();
    PATHS.set(t, path);
  }
  if (path.length < 2 || path[0] !== t.home) return { i: t.at, j: t.at, f: 0 };
  const run = Math.max(1, t.run | 0), L = path.length - 1;
  const go = t.arr - run, stay = t.back - run;     // leaves home at go (after loading); leaves the stop at stay
  let u;
  if (tick < go) return null;
  if (tick < t.arr) u = ((tick - go) * L) / run;
  else if (tick < stay) return { i: t.at, j: t.at, f: 0 };
  else u = L - ((tick - stay) * L) / run;
  u = Math.max(0, Math.min(path.length - 1, u));
  const k = Math.min(path.length - 2, Math.floor(u));
  return { i: path[k], j: path[k + 1], f: u - k };
}

// ---- Install -------------------------------------------------------------------------------------------
/** Why a line piece cannot stand at (x, y) on level z (null when it can): a ramp track needs a ramp beside it. */
export function linePlaceWhy(s, d, x, y, rot = 0, z = null) {
  if (!d || d.id !== 'ramptrack' || z === null || z === undefined) return null;
  return rampTrackWhy(s, idx(x, y, z | 0));
}
const placeHook = (s, d, x, y, rot, z) => { const why = linePlaceWhy(s, d, x, y, rot, z); return why ? { ok: false, reason: why } : null; };
/** Register the 'carts' tick system and the ramp track placement rule (idempotent). */
export function installCarts() {
  if (!BUS.canPlace.includes(placeHook)) BUS.canPlace.push(placeHook);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'carts')) registerSystem('colony', 'carts', cartTick);
}
