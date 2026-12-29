// v0.9 FLU (liquid physics polish; flags.js FLUIDS2, balance js/data/fluids2.js). The hourly water sweeps, Drain orders
// and the read-outs the UI uses. The step rules themselves (levelling, lips, pressure, magma, obsidian) are stepCell2 in
// world/fluids.js.
//
//   Evaporation and rain (fluids2System, slot 'mechanisms'): level (tick % hour) for the first D ticks of each game hour,
//   like the seep sweep. A wet open-sky voxel (not a source, not magma):
//     dries one step when its depth <= FLU2.evap.maxDepth, in Highsun or a drought or heat wave, never in rain, with
//     chance FLU2.evap.pct (hash32 of voxel and hour: no RNG stream is drawn, so nothing else shifts);
//     gains one step when it rains or storms and its depth <= FLU2.rain.maxDepth, chance FLU2.rain.pct.
//   v0.12.3: natural open ground at the surface soaks water up (soaks(), FLU2.soak): one step an hour in any weather but
//     rain, and rain leaves only a puddle at that level. A flood used to stand until a drought came, and each rain deepened it.
//   Drain orders (the flu2 command): s.colony.world.flu2 = { drain: [[z, x0, y0, x1, y1]] } (lazily; dropped again when
//   the last mark goes). v0.9.8: a hauler bails each mark (work/givers/bail.js), one step every FLU2.drain.every ticks
//   from the deepest voxel of the mark (first in index order; never a source or magma); a mark with no water left
//   clears itself. A pump whose intake lies in a mark is listed by drainInfo, so the player sees what else is helping.
//   Read-outs (pure, for the UI and atmos): waterAt(s, i), activeFloods(s), floodWarning(s), drainInfo(s), steamEvents
//   (fluids.js). Off (FLUIDS2 false): the system returns at once, the command refuses, no record is made.

import { W, H, N, D, PLANE, DX4, DY4, TER, TER_COUNT, zS } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier, hasApplier } from '../core/commands.js';
import { TICKS_PER_HOUR, seasonOf } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { FL, setFluid } from './pass.js';
import { worldRec, ensureWorld } from './worldrec.js';
import { weatherKind, skyOpen, surgeOn } from './weather.js';
import { FLU2 } from '../../data/fluids2.js';
import { fluids2On, fluidRec, activateAround, fallsAt, fluidBlocked, sourceAt, holdsWater, FLOW } from './fluids.js';
import { isPump, pumpIntake, pumpOutlet, pumpState } from './pumps.js';

export { steamEvents } from './fluids.js';

export const flu2Rec = (s) => { const w = worldRec(s); return (w && w.flu2) || null; };

// ---- evaporation and rain ------------------------------------------------------------------------------------------
/** The hourly mode now: 'evap', 'rain' or null. */
export function skyMode(s) {
  const k = weatherKind(s);
  if (FLU2.rain.kinds.includes(k)) return 'rain';
  if (seasonOf(s.tick) === 1 || FLU2.evap.kinds.includes(k)) return 'evap';
  return null;
}
const SOAKS = new Uint8Array(TER_COUNT);
for (const k of ['GRASS', 'MEADOW', 'DIRT', 'SAND', 'RICH', 'TILLED', 'MOSS', 'MARSH', 'SHALLOW', 'DEEP', 'ICE']) SOAKS[TER[k]] = 1;
for (const k of ['ROUGH', 'RAMP', 'STAIR_U']) SOAKS[TER[k]] = 2;
/** At the surface natural ground takes water in, under a roof too, and an open stone yard runs dry; on a laid floor and on
 *  stone under a roof only a film (depth 1) dries, so a room filled on purpose stays full. A ditch, a span and a cistern
 *  hold their water, and so does any pit below. */
const soaks = (s, i, d) => {
  const k = SOAKS[s.L.terrain[i]];
  return k > 0 && (d === 1 || (!(s.L.floor && s.L.floor[i]) && (k === 1 || skyOpen(s, i)))) && !holdsWater(s, i);
};
/** Sweep level z once (soaking in, evaporation or rain); returns voxels written. */
export function skySweep(s, z, mode = skyMode(s)) {
  const fl = s.L.fluid;
  if (!fl || (!mode && z < zS) || z < 0 || z >= D) return 0;
  const hour = Math.floor(s.tick / TICKS_PER_HOUR), risen = z >= zS && surgeOn(s), wet = mode === 'rain';
  const pct = mode === 'rain' ? FLU2.rain.pct : FLU2.evap.pct, maxD = wet ? (z >= zS ? FLU2.soak.puddle - 1 : FLU2.rain.maxDepth) : FLU2.evap.maxDepth;
  let n = 0;
  for (let i = z * PLANE, e = i + PLANE; i < e; i++) {
    const v = fl[i], d = v & FL.DEPTH;
    if (!d || (v & (FL.EMBER | FL.SOURCE))) continue;
    if (z >= zS && soaks(s, i, d) && (!wet || d >= FLU2.soak.puddle)) {   // the ground takes it in; in rain it keeps its puddle
      if (risen || (wet && d === FLU2.soak.puddle) || hash32(i, hour, 'soak') % 100 >= FLU2.soak.pct) continue;
      setFluid(s, i, d > 1 ? v - 1 : 0);
      activateAround(s, i);
      n++;
      continue;
    }
    if (!mode || d > maxD) continue;
    if (!skyOpen(s, i) || hash32(i, hour, mode) % 100 >= pct) continue;
    setFluid(s, i, mode === 'rain' ? v + 1 : d > 1 ? v - 1 : 0);
    activateAround(s, i);
    n++;
  }
  return n;
}

// ---- Drain orders ----------------------------------------------------------------------------------------------------
const inMark = (m, i) => { const z = (i / PLANE) | 0, p = i % PLANE, x = p % W, y = (p / W) | 0; return z === m[0] && x >= m[1] && x <= m[3] && y >= m[2] && y <= m[4]; };
/** The deepest water voxel of mark m that can be bailed (first in index order; never a source or magma), or -1. */
export function deepestIn(s, m) {
  const fl = s.L.fluid, z = m[0];
  if (!fl) return -1;
  let best = -1, bd = 0;
  for (let y = m[2]; y <= m[4]; y++) for (let x = m[1]; x <= m[3]; x++) {
    const i = z * PLANE + y * W + x, v = fl[i], d = v & FL.DEPTH;
    if (!d || (v & (FL.EMBER | FL.SOURCE)) || d <= bd) continue;
    best = i; bd = d;
  }
  return best;
}
/** Bail one step from the deepest water voxel of mark m; returns the voxel or -1 when the mark is dry. */
export function bailMark(s, m) {
  const best = deepestIn(s, m);
  if (best < 0) return -1;
  const fl = s.L.fluid, v = fl[best], bd = v & FL.DEPTH;
  setFluid(s, best, bd > 1 ? v - 1 : 0);
  activateAround(s, best);
  return best;
}
/**
 * v0.9.8: the marks are bailed by people now (js/game/work/givers/bail.js: a hauler carries buckets, one step every
 * FLU2.drain.every ticks while at the mark); this beat only drops the marks with no water left. Returns marks still wet.
 */
export function drainStep(s) {
  const r = flu2Rec(s);
  if (!r || !r.drain || !r.drain.length) return 0;
  for (let k = 0; k < r.drain.length; k++) if (deepestIn(s, r.drain[k]) < 0) { r.drain.splice(k, 1); k--; }
  if (!r.drain.length) delete ensureWorld(s).flu2;
  return r.drain ? r.drain.length : 0;
}
/** The marks with what they hold: [{ z, x0, y0, x1, y1, water, pumps: [bldId] }]. */
export function drainInfo(s) {
  const r = flu2Rec(s), fl = s.L.fluid;
  if (!r || !r.drain || !fl) return [];
  return r.drain.map((m) => {
    let water = 0;
    for (let y = m[2]; y <= m[4]; y++) for (let x = m[1]; x <= m[3]; x++) { const v = fl[m[0] * PLANE + y * W + x]; if (!(v & FL.EMBER)) water += v & FL.DEPTH; }
    const pumps = [];
    for (const b of s.bld) if (b && isPump(b) && b.st === 'done') { const a = pumpIntake(b); if (a >= 0 && inMark(m, a)) pumps.push(b.id); }
    // v0.9.8: who is bailing it now (a hauler on the mark's bail job)
    let bailers = 0;
    for (const c of s.col || []) if (c && !(c.hp && c.hp.dead) && c.job && c.job.type === 'bail' && c.job.target === m[0] * PLANE + m[2] * W + m[1]) bailers++;
    return { z: m[0], x0: m[1], y0: m[2], x1: m[3], y1: m[4], water, pumps, bailers };
  });
}
/** The flu2 command: { op: 'drain' | 'undrain', rect: { x0, y0, x1, y1, z } }. */
export function flu2Cmd(s, c) {
  if (!fluids2On()) return { ok: false, reason: 'not yet' };
  if (D <= 1 || !s.L.fluid) return { ok: false, reason: 'no water to drain here' };
  const r = c.rect, z = r.z | 0;
  const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
  const cur = flu2Rec(s);
  if (c.op === 'undrain') {
    if (!cur || !cur.drain) return { ok: true, n: 0 };
    const keep = cur.drain.filter((m) => m[0] !== z || m[1] > x1 || m[3] < x0 || m[2] > y1 || m[4] < y0);
    const n = cur.drain.length - keep.length;
    if (keep.length) cur.drain = keep; else delete ensureWorld(s).flu2;
    return { ok: true, n };
  }
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > FLU2.drain.maxTiles) return { ok: false, reason: 'that area is too big to bail' };
  const w = ensureWorld(s);
  if (!w.flu2) w.flu2 = { drain: [] };
  const list = w.flu2.drain || (w.flu2.drain = []);
  if (list.some((m) => m[0] === z && m[1] === x0 && m[2] === y0 && m[3] === x1 && m[4] === y1)) return { ok: true, n: 0 };
  if (list.length >= FLU2.drain.maxAreas) return { ok: false, reason: 'too many areas marked to drain' };
  list.push([z, x0, y0, x1, y1]);
  return { ok: true, n: 1 };
}

// ---- read-outs -------------------------------------------------------------------------------------------------------
const lowerBound = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
/** Voxel i moved fluid on its last step (it is in the active set with no idle steps). */
export function movingAt(s, i) {
  const r = fluidRec(s);
  if (!r || !r.act.length) return false;
  const k = lowerBound(r.act, i);
  return r.act[k] === i && r.idle[k] === 0;
}
/**
 * What is at voxel i: { depth 0-7, flowDir, source, kind: 'none' | 'water' | 'magma', moving }. flowDir: -1 still, 0-3 the
 * planar way it runs (grid DX4/DY4 order, 0 north), 4 down (a fall). Pure; works with the flag off too.
 */
export function waterAt(s, i) {
  const out = { depth: 0, flowDir: -1, source: false, kind: 'none', moving: false };
  const fl = s && s.L && s.L.fluid;
  if (!fl || i < 0 || i >= N) return out;
  const v = fl[i], d = v & FL.DEPTH;
  out.source = sourceAt(s, i);
  if (!d) return out;
  out.depth = d; out.kind = v & FL.EMBER ? 'magma' : 'water';
  out.flowDir = flowDirAt(s, i);
  out.moving = out.flowDir >= 0 || movingAt(s, i);
  return out;
}
/**
 * The way the fluid at voxel i runs now, allocation-free (the renderer calls it per visible tile): 4 down (a fall), 0-3
 * toward the lowest open planar neighbour (DX4/DY4 order) when the voxel moved on its last step, else -1 (still).
 */
export function flowDirAt(s, i) {
  const fl = s.L.fluid, v = fl[i], d = v & FL.DEPTH;
  if (!d) return -1;
  if (!(v & FL.EMBER) && fallsAt(s, i)) return 4;
  if (!movingAt(s, i)) return -1;
  const p = i % PLANE, x = p % W, y = (p / W) | 0;
  let best = -1, low = d;
  for (let k = 0; k < 4; k++) {
    const nx = x + DX4[k], ny = y + DY4[k];
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = i + DY4[k] * W + DX4[k];
    if (fluidBlocked(s, j)) continue;
    const dj = fl[j] & FL.DEPTH;
    if (dj < low) { low = dj; best = k; }
  }
  return best;
}
/** Where the water of the active voxel i comes from: 'river' | 'spring' | 'above' | null. */
function originOf(s, i) {
  const fl = s.L.fluid, v = fl[i];
  if (sourceAt(s, i)) return (v & FL.SOURCE) ? 'spring' : 'river';
  if (i + PLANE < N && (fl[i + PLANE] & FL.DEPTH) && !(fl[i + PLANE] & FL.EMBER) && fallsAt(s, i + PLANE)) return 'above';
  return null;
}
const RANK = { river: 0, spring: 1, above: 2, pump: 3, spread: 4 };
/**
 * The floods now, deepest first: [{ z, n (moving water voxels), deep (>= FLOW.alertDepth), maxDepth, x0, y0, x1, y1,
 * from: 'river' | 'spring' | 'above' | 'pump' | 'spread', at: [x, y, z] (where it comes in) }], at most FLU2.floodsMax.
 * Built from the active set (at most FLOW.maxActive voxels); a level whose water is all still is not a flood.
 */
export function activeFloods(s) {
  const r = fluidRec(s), fl = s && s.L && s.L.fluid;
  if (!r || !fl || !r.act.length) return [];
  const by = new Map();
  for (let k = 0; k < r.act.length; k++) {
    const i = r.act[k], v = fl[i], d = v & FL.DEPTH;
    if ((v & FL.EMBER) || (!d && !sourceAt(s, i))) continue;
    const z = (i / PLANE) | 0, p = i % PLANE, x = p % W, y = (p / W) | 0;
    let f = by.get(z);
    if (!f) { f = { z, n: 0, deep: 0, maxDepth: 0, x0: x, y0: y, x1: x, y1: y, from: 'spread', at: [x, y, z], moving: 0 }; by.set(z, f); }
    if (!(v & FL.SOURCE)) { f.n++; if (d >= FLOW.alertDepth) f.deep++; }
    if (r.idle[k] === 0) f.moving++;
    if (d > f.maxDepth) f.maxDepth = d;
    if (x < f.x0) f.x0 = x; if (x > f.x1) f.x1 = x; if (y < f.y0) f.y0 = y; if (y > f.y1) f.y1 = y;
    const o = originOf(s, i);
    if (o && RANK[o] < RANK[f.from]) { f.from = o; f.at = [x, y, z]; }
  }
  for (const b of s.bld) {
    if (!b || !isPump(b) || pumpState(s, b) !== 'ok') continue;
    const o = pumpOutlet(b), f = o >= 0 ? by.get((o / PLANE) | 0) : null;
    if (f && RANK.pump < RANK[f.from]) { f.from = 'pump'; f.at = [o % W, ((o % PLANE) / W) | 0, (o / PLANE) | 0]; }
  }
  const out = [...by.values()].filter((f) => f.n > 0 && f.moving > 0);
  out.sort((a, b) => b.deep - a.deep || b.n - a.n || b.z - a.z);
  for (const f of out) delete f.moving;
  return out.slice(0, FLU2.floodsMax);
}
/** The hold-wide warning for the worst flood: { key: 'flu2.warn.<from>', z, tile: [x, y, z], n, deep } or null. */
export function floodWarning(s) {
  const f = activeFloods(s).find((x) => x.deep > 0);
  if (!f) return null;
  return { key: `flu2.warn.${f.from}`, z: f.z, tile: f.at, n: f.n, deep: f.deep };
}

// ---- the system ------------------------------------------------------------------------------------------------------
export function fluids2System(s) {
  if (!fluids2On() || D <= 1 || !s.L.fluid) return;
  const k = s.tick % TICKS_PER_HOUR;
  if (k < D) skySweep(s, k);
  if (s.tick % FLU2.drain.every === 0) drainStep(s);
}
export function installFluids2() {
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'fluids2')) registerSystem('mechanisms', 'fluids2', fluids2System, 21);
  if (!hasApplier('flu2')) registerApplier('flu2', flu2Cmd);
}
