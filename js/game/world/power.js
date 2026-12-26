// The power drive (owner B; EMBERCROWN-CITY.md 8.4, H27, Stage C8.2).
//
//   Parts are finished buildings with a row in the POWER table (js/data/structures/utility.js, C8.1):
//     sources    make > 0: water wheel 10 and Mill Race 10 (x the river's flow), windmill 6 (open sky, x the wind),
//                treadwheel 4 (while someone walks it: a colonist's current toil is { t: 'tread', b: its id }; E's
//                giver, C8.3 or later; an ox counts the same way when it walks one)
//     carriers   carry: 'line' (axle: links only along its axis, rot 0/2 north-south, 1/3 east-west),
//                       'box'  (gearbox: links on all four sides and to the part directly above or below it)
//     consumers  use > 0: trip hammer 8, powered bellows 4, millstone drive 6, saw 6, pump 5, ...
//   Links: two parts link when their footprints touch side by side on one level (or, for a gearbox, the voxel straight
//   above or below it is covered by the other part) and both ends accept that side. A machine (a source or consumer) has no
//   axis: it accepts every side and the vertical. Machines link only through carriers: two machines side by side with no
//   shaft between them are not joined (an old water wheel beside an old pump stays on its old rule, so old saves hold).
//   A network is a linked group of at least two parts with at least one carrier (union-find, ids in bld order).
//     make  sum of its sources' output this hour; use  sum of its consumers' need
//     share min(100, floor(make x 100 / use)) (0 with no make): overload slows every consumer of the network pro rata.
//   Cost: rebuilt only when a structure is built or removed (BUS.built, BUS.removed), when s.bld changes length, on load
//   (the cache is runtime, per state object) or by markPowerDirty; source outputs are re-read once a game hour. At most
//   POWER_MAX parts take part (in bld order). Runtime only: nothing is saved, everything is a pure function of saved state.
//   Old saves: no carriers exist before the Works era (gated on POWER), so no network exists, every bench keeps the
//   25 % "within 6 tiles of a water wheel" rule (legacyWheelPct) and every pump keeps its old wheel rule (pumps.js).
//
//   The boiler (C9.3b; EMBERCROWN-CITY.md 8.2 `steam`, 8.4; Gearwork, dark behind GEARWORK until C9.7): a source of 40 that
//   makes power only in an hour it fires. Once a game hour (boilerSystem, slot 'mechanisms', before the pumps) each finished
//   boiler in bld order fires when it holds at least BOILER.fuel hours of fuel AND a water voxel touches it (beside its
//   footprint on its level, or under it): it burns one hour of fuel and boils off one depth step of that water (a source
//   refills on its own fluid step). Saved state on the building: b.steam = { fuel, lit, p, warn } (hours of fuel, fired this
//   hour 0/1, untended firing hours, the tick of its warning letter or -1); created on its first hour, so old saves (which
//   hold no boiler) are untouched. Tended = a living colonist's current toil is { t: 'shift' | 'tend', b: its id } (E's
//   stoker, a workplace giver on the boiler's Haul workbench). A tended hour sets p to 0 and clears the warning; an
//   untended firing hour adds 1; a cold hour cools it by 1. At p = BOILER.warnAt the warning letter goes out (once); a
//   boiler bursts ONLY when it was warned, still untended, and p reaches BOILER.burstAt (at least burstAt - warnAt hours
//   after the letter): it is destroyed (removeBuilding, destroyed) and an incident letter with the cause 'neglect' says so.
//   API for E (the stoker and fuel hauling) and I (the card): boilerState, boilerFuelWanted, boilerFeed, boilerTended,
//   boilerWater, boilerHour, boilerSystem.

import { TICKS_PER_HOUR } from '../core/time.js';
import { BUS } from '../core/bus.js';
import { structDef, sizeOf } from './defs.js';
import { POWER, MECH2_BAL } from '../../data/structures/utility.js';
import { worldRec, getKey } from './worldrec.js';
import { weatherV2, weatherKind, skyOpen } from './weather.js';
import { idx, W, H, PLANE, DX4, DY4 } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { FL, setFluid } from './pass.js';
import { activate } from './fluids.js';
import { removeBuilding } from '../core/apply.js';
import { sendLetter } from '../threat/letters.js';
import { PIPE } from '../../data/flow3.js';

export { POWER };
export const POWER_MAX = 1000;
export const LEGACY = Object.freeze({ wheelR: 6, pct: 25 });   // the waterwheel row's 'work.bench' near mod (old saves)

// v0.10.1 MEC: a bellows fan is a consumer; a part held still by a lever or sensor (saved mode 2) needs no
// power; a treadwheel is walked while its saved mark says so (sensors.js marks it every MECH2_BAL.every ticks, so a loaded
// hold agrees with a running one) and gives MECH2_BAL.treadEarly before Treadwheels; shafts carry MECH2_BAL.woodCap at most
// before Axles and gears (bindPowerTech hands the tech check over: no import cycle).
const row = (b) => (b && b.st === 'done' ? POWER[b.def] || null : null);
let techKnown = null;
export function bindPowerTech(fn) { techKnown = fn; }
const modeOf = (s, b) => { const e = getKey(worldRec(s).mech, b.id); return e ? e[1] : 0; };
/** The need of consumer b now (0 while it is held still; v0.11 ELEC: or while a motor turns it, or it is a dynamo nobody asks). */
export const useNow = (s, b) => { const r = row(b); return !r || modeOf(s, b) === 2 || (MOTOR_HOOK.free !== null && r.use > 0 && MOTOR_HOOK.free(s, b)) ? 0 : r.use | 0; };
/** The most power the shafts carry (Infinity once Axles and gears is known). */
export const shaftCap = (s) => (techKnown && techKnown(s, 'axles') ? Infinity : MECH2_BAL.woodCap);
/** How well bellows fan b clears, percent: 100 cranked by hand, 0 held still, in a network fanPct x its share. */
export function fanPct(s, b) {
  if (modeOf(s, b) === 2) return 0;
  const sh = powerShare(s, b);
  return sh < 0 ? 100 : Math.floor((MECH2_BAL.fanPct * sh) / 100);
}
// ---- v0.11 ELEC (dynamos and motors; world/current.js fills this in, so there is no import cycle) ----
// A machine whose motor gets current is a network of its own here ({ motor: true, parts: [it], share: its current }): it takes nothing
// from its shaft, and netOf, powerShare, powerNets and benchPower answer for it as for a turning shaft. A motor with no current is as
// if it were not there. free(s, b): b takes nothing from its shaft now (such a machine, or a dynamo nobody asks); motors(s):
// [[bId, percent]] with current, or null; stamp(s): a count that moves when either changes; stale(s): a shaft changed. All unset:
// as before.
export const MOTOR_HOOK = { free: null, motors: null, stamp: null, stale: null };
function motorNets(s, c) {
  const l = MOTOR_HOOK.motors ? MOTOR_HOOK.motors(s) : null;
  c.nets = c.base; c.of = c.baseOf;
  if (!l || !l.length) return;
  c.nets = c.base.slice(); c.of = new Map(c.baseOf);
  for (const [id, share] of l) {
    const b = byId(s, id), use = b ? POWER[b.def].use | 0 : 0;
    if (!b) continue;
    const n = { id: c.nets.length, parts: [id], carriers: 0, sources: [], consumers: [id], motor: true, made: Math.floor((use * share) / 100), make: Math.floor((use * share) / 100), use, share, load: 100 };
    c.nets.push(n); c.of.set(id, n);
  }
}
/** Read the shafts again at the next powerNets call, without telling the wires (world/current.js asks for it itself). */
export function reloadLoads(s) { const c = CACHE.get(s); if (c) c.hour = -1; }
// ---- v0.10.2 PIPE (steam in pipes; world/pipes.js fills this in, so there is no import cycle) ----
// With a steam pipe beside it a boiler sends its steam there and turns no shaft itself; a steam engine turns the steam into power.
// drink(s, b, n, take) piped water: null no pipe, false too little, true; piped(s, b) it feeds a pipe; strain(s, b) percent of
// that pipe's limit; engine(s, b) percent. b.steam.s: units of steam made and not yet in the pipe. All unset: as before.
export const PIPE_HOOK = { drink: null, piped: null, strain: null, engine: null, fanPct, fired: null };
export const POWER_ROW = (id) => POWER[id];
const STEAM_HOUR = PIPE.steam * PIPE.depth;   // steam from one depth step of water
export const isPowerPart = (b) => !!row(b);
export const isCarrier = (b) => { const r = row(b); return !!(r && r.carry); };
const key = (x, y, z) => ((z & 63) * 4096 + (y & 4095)) * 4096 + (x & 4095);

/** Footprint [x0, y0, x1, y1] (inclusive) of a building. */
export function footprint(b) {
  const [w, h] = sizeOf(structDef(b.def), b.rot | 0);
  return [b.x, b.y, b.x + w - 1, b.y + h - 1];
}
/** Does part b accept a link on side d (0 N, 1 E, 2 S, 3 W, 4 up, 5 down)? */
export function accepts(b, d) {
  const r = row(b);
  if (!r) return false;
  if (r.carry === 'line') return d < 4 && (d & 1) === ((b.rot | 0) & 1);
  return true;   // a gearbox and every machine accept all sides
}
/**
 * The turn (0 north-south, 1 east-west) a shaft laid on voxel (x, y, z) takes to join the parts beside it, planned ones
 * too: the axis with the more of them; null when neither has more.
 */
export function shaftTurn(s, x, y, z = 0) {
  const n = [0, 0];
  for (let d = 0; d < 4; d++) {
    const nx = x + (d === 1) - (d === 3), ny = y + (d === 2) - (d === 0);
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const k = s.rt.occ[z * W * H + ny * W + nx], b = k >= 0 ? s.bld[k] : null, r = b ? POWER[b.def] : null;
    if (r && (r.carry !== 'line' || ((b.rot | 0) & 1) === (d & 1))) n[d & 1]++;
  }
  return n[0] === n[1] ? null : n[1] > n[0] ? 1 : 0;
}
/** Do parts a and b link (symmetric)? Exported for tests (the brute-force flood uses its own geometry). */
export function linked(a, b) {
  if (a === b || !row(a) || !row(b)) return false;
  if (!isCarrier(a) && !isCarrier(b)) return false;   // machines link only through a carrier
  const za = a.z | 0, zb = b.z | 0, [ax0, ay0, ax1, ay1] = footprint(a), [bx0, by0, bx1, by1] = footprint(b);
  if (za === zb) {
    const oy = ay0 <= by1 && by0 <= ay1, ox = ax0 <= bx1 && bx0 <= ax1;
    if (oy && ax1 + 1 === bx0) return accepts(a, 1) && accepts(b, 3);
    if (oy && bx1 + 1 === ax0) return accepts(a, 3) && accepts(b, 1);
    if (ox && ay1 + 1 === by0) return accepts(a, 2) && accepts(b, 0);
    if (ox && by1 + 1 === ay0) return accepts(a, 0) && accepts(b, 2);
    return false;
  }
  if (Math.abs(za - zb) !== 1) return false;
  // vertical: a gearbox and the part covering the voxel straight above or below it
  const box = row(a).carry === 'box' ? a : row(b).carry === 'box' ? b : null;
  if (!box) return false;
  const o = box === a ? b : a, [ox0, oy0, ox1, oy1] = footprint(o);
  if (box.x < ox0 || box.x > ox1 || box.y < oy0 || box.y > oy1) return false;
  const up = (o.z | 0) > (box.z | 0);
  return accepts(box, up ? 4 : 5) && accepts(o, up ? 5 : 4);
}

// ---- source output (re-read once a game hour) ------------------------------------------------------------------------
/** Flow percent of the river: half in a drought, none while the water is frozen (cold snap, blizzard). */
export function flowPct(s) {
  const k = weatherKind(s);
  return k === 'drought' ? 50 : k === 'coldsnap' || k === 'blizzard' ? 0 : 100;
}
/** Wind percent: 50 in a calm to 150 in a gale (v2 weather), else 100. */
export function windPct(s) {
  const w = weatherV2(s);
  return w && w.wind ? 50 + Math.floor(((w.wind[1] | 0) * 100) / 255) : 100;
}
/** Someone walks the treadwheel now: a living colonist (or animal) whose current toil is { t: 'tread' (or 'shift'), b: b.id }. */
export function treadWalked(s, b) {
  const on = (a) => { const j = a && a.job; if (!j || !j.toils || !(j.i < j.toils.length)) return false; const t = j.toils[j.i]; return !!t && (t.t === 'tread' || t.t === 'shift') && t.b === b.id; };
  for (const c of s.col || []) if (!(c.hp && c.hp.dead) && on(c)) return true;
  for (const a of s.anim || []) if (a && on(a)) return true;
  return false;
}
/** A source's output now (0 for a consumer or carrier). */
export function sourceMake(s, b) {
  const r = row(b);
  if (!r || !(r.make > 0)) return 0;
  if (b.def === 'waterwheel' || b.def === 'millrace') return Math.floor((r.make * flowPct(s)) / 100);
  if (b.def === 'windmill') {
    let open = true;
    try { open = !s.L || !s.L.terrain ? true : skyOpen(s, idx(b.x, b.y, b.z | 0)); } catch { open = true; }
    return open ? Math.floor((r.make * windPct(s)) / 100) : 0;
  }
  if (b.def === 'treadwheel') return modeOf(s, b) !== 1 ? 0 : techKnown && techKnown(s, 'treadwheel') ? r.make : MECH2_BAL.treadEarly;
  if (b.def === 'boiler') return b.steam && b.steam.lit && !(PIPE_HOOK.piped && PIPE_HOOK.piped(s, b)) ? r.make : 0;   // fired this hour (fuel and water), else cold
  if (b.def === 'steamengine') return PIPE_HOOK.engine ? Math.floor((r.make * PIPE_HOOK.engine(s, b)) / 100) : 0;   // v0.10.2 PIPE
  return r.make;
}

// ---- networks --------------------------------------------------------------------------------------------------------
const CACHE = new WeakMap();   // s -> { dirty, len, hour, parts, of: Map(bId -> net), nets }
/** Mark the topology stale (BUS hooks call it; tests and scenes that edit s.bld directly may too). */
export function markPowerDirty(s) { const c = CACHE.get(s); if (c) c.dirty = true; }

/** Union-find over the power parts: [{ id, parts: [bId], carriers, sources: [bId], consumers: [bId] }] in first-id order. */
export function buildTopology(s) {
  const parts = [];
  for (const b of s.bld) if (b && row(b)) { parts.push(b); if (parts.length >= POWER_MAX) break; }
  const n = parts.length, par = new Int32Array(n);
  for (let k = 0; k < n; k++) par[k] = k;
  const find = (k) => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } };
  // voxel -> part index, for neighbour lookups (a part covers its footprint on its level)
  // voxel -> part index: an open-addressed table (keys are voxel keys, < 2^30; values part indices), no Map churn
  const fps = new Array(n);
  let cells = 0;
  for (let k = 0; k < n; k++) { const f = (fps[k] = footprint(parts[k])); cells += (f[2] - f[0] + 1) * (f[3] - f[1] + 1); }
  let cap = 16; while (cap < cells * 2) cap <<= 1;
  const mask = cap - 1, keys = new Int32Array(cap).fill(-1), vals = new Int32Array(cap);
  const slot = (kk) => { let h = Math.imul(kk, 0x9e3779b1) >>> 0 & mask; while (keys[h] !== -1 && keys[h] !== kk) h = (h + 1) & mask; return h; };
  for (let k = 0; k < n; k++) {
    const f = fps[k], z = parts[k].z | 0;
    for (let y = f[1]; y <= f[3]; y++) for (let x = f[0]; x <= f[2]; x++) { const kk = key(x, y, z), h = slot(kk); keys[h] = kk; vals[h] = k; }
  }
  const at = { get: (kk) => { const h = slot(kk); return keys[h] === kk ? vals[h] : undefined; } };
  const DXS = [0, 1, 0, -1, 0, 0], DYS = [-1, 0, 1, 0, 0, 0], DZS = [0, 0, 0, 0, 1, -1];
  // the rows and the link test over cached rows and footprints (the same answer as linked(), without its lookups)
  const rows = parts.map(row), car = rows.map((r) => r.carry || null);
  const acc = (k, d) => car[k] !== 'line' || (d < 4 && (d & 1) === ((parts[k].rot | 0) & 1));
  const lk = (a, b) => {
    if (!car[a] && !car[b]) return false;
    const A = fps[a], B = fps[b], za = parts[a].z | 0, zb = parts[b].z | 0;
    if (za === zb) {
      const oy = A[1] <= B[3] && B[1] <= A[3], ox = A[0] <= B[2] && B[0] <= A[2];
      if (oy && A[2] + 1 === B[0]) return acc(a, 1) && acc(b, 3);
      if (oy && B[2] + 1 === A[0]) return acc(a, 3) && acc(b, 1);
      if (ox && A[3] + 1 === B[1]) return acc(a, 2) && acc(b, 0);
      if (ox && B[3] + 1 === A[1]) return acc(a, 0) && acc(b, 2);
      return false;
    }
    if (Math.abs(za - zb) !== 1) return false;
    const box = car[a] === 'box' ? a : car[b] === 'box' ? b : -1;
    if (box < 0) return false;
    const o = box === a ? b : a, O = fps[o], bx = parts[box];
    if (bx.x < O[0] || bx.x > O[2] || bx.y < O[1] || bx.y > O[3]) return false;
    const up = (parts[o].z | 0) > (bx.z | 0);
    return acc(box, up ? 4 : 5) && acc(o, up ? 5 : 4);
  };
  // a side pair is tested once, from its lower index (linked is symmetric); `seen` marks the pairs of part k by stamp
  const seen = new Int32Array(n).fill(-1);
  for (let k = 0; k < n; k++) {
    const b = parts[k], f = fps[k], z = b.z | 0, isBox = car[k] === 'box';
    for (let y = f[1]; y <= f[3]; y++) for (let x = f[0]; x <= f[2]; x++) {
      for (let d = 0, dn = isBox ? 6 : 4; d < dn; d++) {   // a vertical link always has a gearbox in it: looked up from the box
        if (z + DZS[d] < 0) continue;
        const j = at.get(key(x + DXS[d], y + DYS[d], z + DZS[d]));
        if (j === undefined || j === k || (d < 4 && j < k) || seen[j] === k) continue;
        seen[j] = k;
        if (lk(k, j)) unite(k, j);
      }
    }
  }
  const groups = new Map();
  for (let k = 0; k < n; k++) { const r = find(k); let g = groups.get(r); if (!g) groups.set(r, (g = [])); g.push(k); }
  const nets = [];
  for (const [, g] of [...groups].sort((a, b) => a[0] - b[0])) {
    if (g.length < 2) continue;
    let carriers = 0;
    const ids = [], sources = [], consumers = [];
    for (const k of g) { const r = rows[k], id = parts[k].id; ids.push(id); if (r.carry) carriers++; if ((r.make | 0) > 0) sources.push(id); if ((r.use | 0) > 0) consumers.push(id); }
    if (!carriers) continue;
    nets.push({ id: nets.length, parts: ids, carriers, sources, consumers });
  }
  return nets;
}

const byId = (s, id) => { const b = s.bld[id]; return b && b.id === id ? b : s.bld.find((o) => o && o.id === id) || null; };
function loads(s, nets) {
  for (const n of nets) {
    let make = 0, use = 0;
    for (const id of n.sources) make += sourceMake(s, byId(s, id));
    for (const id of n.consumers) { const b = byId(s, id); use += b ? useNow(s, b) : 0; }
    n.made = make; make = Math.min(make, shaftCap(s));
    n.make = make; n.use = use;
    n.share = use > 0 ? Math.min(100, Math.floor((make * 100) / use)) : make > 0 ? 100 : 0;
    n.load = make > 0 ? Math.min(999, Math.floor((use * 100) / make)) : use > 0 ? 999 : 0;   // % of what it makes in use (the overlay)
  }
}

/** The networks now: { nets, of: Map(bId -> net) }. Cached; rebuilt only on change, loads once a game hour. */
export function powerNets(s) {
  const hour = Math.floor((s.tick | 0) / TICKS_PER_HOUR), len = s.bld.length;
  let c = CACHE.get(s);
  if (!c || c.dirty || c.len !== len) {
    const nets = buildTopology(s), of = new Map();
    for (const n of nets) for (const id of n.parts) of.set(id, n);
    c = { dirty: false, len, hour: -1, nets, of, base: nets, baseOf: of, cur: 0 };
    CACHE.set(s, c);
  }
  if (MOTOR_HOOK.stamp !== null) { const k = MOTOR_HOOK.stamp(s); if (c.cur !== k) { c.cur = k; c.hour = -1; } }   // v0.11 ELEC
  if (c.hour !== hour) { loads(s, c.base); motorNets(s, c); c.hour = hour; }
  return c;
}
/** Re-read the source outputs on the next powerNets call (a boiler lit or went cold within the hour). */
export function markLoadsStale(s) { const c = CACHE.get(s); if (c) c.hour = -1; if (MOTOR_HOOK.stale) MOTOR_HOOK.stale(s); }
/** The network a part is in, or null. */
export const netOf = (s, b) => (b && row(b) ? powerNets(s).of.get(b.id) || null : null);
/** A consumer's share of its need (0-100), or -1 when it is not in a network. */
export function powerShare(s, b) { const n = netOf(s, b); return n ? n.share : -1; }

/** Does consumer c serve bench b (its own row, or a bench of a served id whose footprint touches c's on its level)? */
export function serves(c, b) {
  const r = row(c);
  if (!r || !r.serves || !b || !r.serves.includes(b.def)) return false;
  if (c === b) return true;
  if ((c.z | 0) !== (b.z | 0)) return false;
  const [cx0, cy0, cx1, cy1] = footprint(c), [bx0, by0, bx1, by1] = footprint(b);
  return cx0 <= bx1 + 1 && bx0 <= cx1 + 1 && cy0 <= by1 + 1 && by0 <= cy1 + 1;
}
/** The old rule (8.4 old saves): LEGACY.pct when a finished water wheel stands within LEGACY.wheelR tiles on the level. */
export function legacyWheelPct(s, b) {
  for (const o of s.bld) {
    if (!o || o.def !== 'waterwheel' || o.st !== 'done' || (o.z | 0) !== (b.z | 0)) continue;
    if (Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= LEGACY.wheelR) return LEGACY.pct;
  }
  return 0;
}
/**
 * A bench's power bonus (C8.3 reads it): { net, pct }. In a network (served by a networked consumer, or a networked
 * consumer itself): net true, pct = sum over its serving consumers of floor(row pct x share / 100). Outside every
 * network: net false, pct = the old 25 % rule (legacyWheelPct).
 */
export function benchPower(s, b) {
  if (!b) return { net: false, pct: 0 };
  const c = powerNets(s);
  let net = false, pct = 0;
  for (const n of c.nets) for (const id of n.consumers) {
    const k = byId(s, id);
    if (k && c.of.get(id) === n && serves(k, b)) { net = true; pct += Math.floor(((POWER[k.def].pct | 0) * n.share) / 100); }
  }
  return net ? { net, pct } : { net: false, pct: legacyWheelPct(s, b) };
}

// ---- the boiler (C9.3b) -----------------------------------------------------------------------------------------------
/** Tuning: hours of fuel per unit of item, the most it holds, the untended firing hours to its warning and its burst. */
export const BOILER = Object.freeze({
  fuel: POWER.boiler ? POWER.boiler.fuel | 0 || 1 : 1,     // hours of fuel burnt per firing hour (data row)
  water: POWER.boiler ? POWER.boiler.water | 0 || 1 : 1,   // depth steps of water boiled off per firing hour (data row)
  cap: 48,                                                 // hours of fuel it holds
  refillBelow: 12,                                         // the stoker brings fuel below this many hours
  value: Object.freeze({ wood: 1, charcoal: 2, coal: 2 }), // hours of firing per unit of item
  warnAt: 6,                                               // untended firing hours to the warning letter
  burstAt: 12,                                             // untended firing hours to the burst (only once warned)
});
export const isBoiler = (b) => !!b && b.def === 'boiler';
const steamOf = (b) => b.steam || (b.steam = { fuel: 0, lit: 0, p: 0, warn: -1 });
/** Read view of a boiler's state (no writes): { fuel, lit, p, warn }. */
export function boilerState(b) { const t = b && b.steam; return t ? { fuel: t.fuel | 0, lit: t.lit | 0, p: t.p | 0, warn: t.warn ?? -1 } : { fuel: 0, lit: 0, p: 0, warn: -1 }; }
/** Someone stokes it now: a living colonist whose current toil is { t: 'shift' or 'tend', b: its id }. */
export function boilerTended(s, b) {
  for (const c of s.col || []) {
    if (!c || (c.hp && c.hp.dead)) continue;
    const j = c.job;
    if (!j || !j.toils || !(j.i < j.toils.length)) continue;
    const t = j.toils[j.i];
    if (t && (t.t === 'shift' || t.t === 'tend' || t.t === 'stoke') && t.b === b.id) return true;
  }
  return false;
}
/** v0.10.2 PIPE: was a stoker here within PIPE.tendH hours (b.steam.k: the last visit)? A minded boiler never overfills its pipe. */
export const boilerMinded = (s, b) => (b.steam && b.steam.k !== undefined && s.tick - b.steam.k < PIPE.tendH * TICKS_PER_HOUR) || boilerTended(s, b);
/** The water voxel it draws from: the lowest index wet (water, not ember) voxel beside its footprint on its level or under it, or -1. */
export function boilerWater(s, b) {
  const fl = s.L && s.L.fluid;
  if (!fl) return -1;
  const [x0, y0, x1, y1] = footprint(b), z = b.z | 0;
  let best = -1;
  const look = (x, y, zz) => {
    if (x < 0 || y < 0 || x >= W || y >= H || zz < 0) return;
    const i = zz * PLANE + y * W + x, v = fl[i];
    if (!(v & FL.EMBER) && (v & FL.DEPTH) && (best < 0 || i < best)) best = i;
  };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    look(x, y, z - 1);
    for (let d = 0; d < 4; d++) { const nx = x + DX4[d], ny = y + DY4[d]; if (nx < x0 || nx > x1 || ny < y0 || ny > y1) look(nx, ny, z); }
  }
  return best;
}
/** Units of item k it takes to fill it (k: wood, charcoal, coal), or 0 when it is not below BOILER.refillBelow hours. */
export function boilerFuelWanted(s, b, k = 'wood') {
  const v = BOILER.value[k] | 0;
  if (!isBoiler(b) || b.st !== 'done' || !v) return 0;
  const f = boilerState(b).fuel;
  return f < BOILER.refillBelow ? Math.floor((BOILER.cap - f) / v) : 0;
}
/** Put up to n units of item k in (never past BOILER.cap hours). Returns the units used (the stoker's delivery). */
export function boilerFeed(s, b, k, n) {
  const v = BOILER.value[k] | 0;
  if (!isBoiler(b) || b.st !== 'done' || !v || !(n > 0)) return 0;
  const t = steamOf(b), used = Math.max(0, Math.min(n | 0, Math.floor((BOILER.cap - (t.fuel | 0)) / v)));
  t.fuel = (t.fuel | 0) + used * v;
  if (used) t.k = s.tick | 0;
  return used;
}
const where = (b) => `at ${b.x}, ${b.y}`;
/** v0.11 CHEM (colony/chemistry.js fills this in): pct(s, b, 'fuel' | 'stand'), percent. */
export const BOILER_CHEM = { pct: null };
/** One game hour of a boiler: fire or go cold, then pressure, the warning letter and the burst. Returns 'burst' or null. */
export function boilerHour(s, b) {
  if (!isBoiler(b) || b.st !== 'done') return null;
  const t = steamOf(b), was = t.lit | 0;
  // v0.10.2 PIPE: steam for a pipe; an hour's steam still in the drum burns nothing (the fire is banked), and piped water comes first
  const piped = !!PIPE_HOOK.piped && PIPE_HOOK.piped(s, b), make = STEAM_HOUR * BOILER.water, banked = piped && (t.s | 0) >= make;
  // v0.11 CHEM: a scrubbed boiler burns nothing in one hour of five, and stands more hours untended
  const pct = BOILER_CHEM.pct, share = pct ? pct(s, b, 'fuel') : 100, hr = Math.floor(s.tick / TICKS_PER_HOUR), burn = share < 100 && Math.floor((hr * share) / 100) === Math.floor(((hr - 1) * share) / 100) ? 0 : BOILER.fuel;
  const stand = pct ? pct(s, b, 'stand') : 100, warnAt = Math.floor((BOILER.warnAt * stand) / 100), burstAt = Math.floor((BOILER.burstAt * stand) / 100);
  const drink = !banked && (t.fuel | 0) >= BOILER.fuel && PIPE_HOOK.drink ? PIPE_HOOK.drink(s, b, BOILER.water * PIPE.depth, true) : null;
  const wi = !banked && !drink && (t.fuel | 0) >= BOILER.fuel ? boilerWater(s, b) : -1;
  if (piped && (drink || wi >= 0)) t.s = (t.s | 0) + make;
  if (banked) t.lit = 1;
  else if (drink) { t.fuel -= burn; t.lit = 1; }
  else if (wi >= 0) {
    t.fuel -= burn;
    const fl = s.L.fluid, v = fl[wi];
    if (!(v & FL.SOURCE)) { const left = Math.max(0, (v & FL.DEPTH) - BOILER.water); setFluid(s, wi, left ? (v & ~FL.DEPTH) | left : 0); activate(s, wi); }
    t.lit = 1;
  } else t.lit = 0;
  if (t.lit && !banked && PIPE_HOOK.fired) PIPE_HOOK.fired(s, b);   // its smoke
  if (was !== t.lit) markLoadsStale(s);
  if (boilerTended(s, b)) { t.p = 0; t.warn = -1; t.k = s.tick | 0; return null; }
  const safe = piped && (boilerMinded(s, b) || PIPE_HOOK.strain(s, b) < PIPE.warnPct);   // v0.10.2 PIPE: the pipe takes the steam, so nothing builds up in the drum
  t.p = t.lit && !safe ? (t.p | 0) + 1 : Math.max(0, (t.p | 0) - 1);
  if (t.p >= warnAt && t.warn < 0) {
    t.warn = s.tick | 0;
    sendLetter(s, 'incident', { inc: 'boilerwarn', title: 'The boiler is untended',
      text: `No one has stoked the boiler ${where(b)} for ${t.p} hours and the pressure is climbing. Send a stoker to it, or it will burst.`,
      data: { k: 'boilerwarn', bld: b.id, cause: 'neglect' } });
  }
  if (t.warn >= 0 && t.p >= burstAt) {
    const x = b.x, y = b.y, id = b.id;
    removeBuilding(s, b, true);
    markPowerDirty(s);
    sendLetter(s, 'incident', { inc: 'boilerburst', title: 'The boiler burst',
      text: `The boiler at ${x}, ${y} was left untended after its warning, and the pressure tore it apart. Nothing of it is left to fire.`,
      data: { k: 'boilerburst', bld: id, cause: 'neglect' } });
    return 'burst';
  }
  return null;
}
/** Once a game hour: every finished boiler in bld order (none in old saves: nothing changes there). */
export function boilerSystem(s) {
  if ((s.tick | 0) % TICKS_PER_HOUR !== 0) return;
  for (const b of s.bld.slice()) if (b && isBoiler(b) && b.st === 'done') boilerHour(s, b);
}

const onChange = (s) => markPowerDirty(s);
/** Install the BUS hooks and the boiler system (pumps.js installPumps calls it). */
export function installPower() {
  if (!BUS.built.includes(onChange)) BUS.built.push(onChange);
  if (!BUS.removed.includes(onChange)) BUS.removed.push(onChange);
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'boilers')) registerSystem('mechanisms', 'boilers', boilerSystem, 22);
}
