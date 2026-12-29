// Fluids lite (owner B/C, Stage Z3.4; EMBERCROWN-FORTRESS.md 2.8 Z3, 6.2). Water and ember flow on the
// `fluid` layer (bits 0-2 depth, bit 3 ember, bit 4 source).
//
//   The active set: s.colony.world.fluid = { act: [voxel], idle: [steps unchanged], q: [voxel], cur }.
//   It lives in the world record (JSON, saved with the colony and covered by the state hash), so a save
//   made mid-flood continues identically (C13); old saves have no record and get an empty one on the first
//   activation. act and q are sorted; idle runs parallel to act. A voxel enters when its fluid or a
//   neighbour's passability changes (terrain writes via onTileWrite, buildings built or removed, a toggled
//   door, gate, floodgate or bridge) and leaves after FLOW.idle unchanged steps. At most FLOW.maxActive
//   (4,096) voxels are active; beyond that new activations wait in q (sorted, drained lowest index first).
//
//   A step (water every 4 ticks, ember every 16): at most FLOW.perStep (2,048) active voxels in index order
//   from the saved cursor:
//     1. fall: as much as fits into the open voxel below, when this voxel has no floor (AIR, a stair down);
//     2. else spread: to each open planar neighbour whose depth is lower by >= 2, toward the average;
//     3. a source refills to 7. A voxel at zS-1 under river, lake or marsh terrain is a source (the breach).
//   Water meeting ember makes cinderstone (rock, mineable). No pressure: water never rises.
//   Solid for fluid: rock, void, lava, walls, closed or locked doors and gates, closed or locked floodgates,
//   a raised bridge (mechanism mode LOCKED). A held-open one passes fluid.
//
//   API: installFluids(), activate(s, i), activateAround(s, i), fluidStep(s, kind), fluidSystem(s),
//   fluidRec(s), fluidBlocked(s, i), activeCount(s), wadeOut(s).
//
//   Wading out (Z3b): water deep enough to block walking (depth >= 4) that rises over a colonist used to trap
//   them where they stood (no region, so no path to food or bed: a seed-2 digger starved in a flooded room).
//   Every water step a colonist on such a voxel swims one tile toward the nearest walkable voxel of the level,
//   through wet voxels, within WADE_R steps.
//
//   River surge (W5.1, EMBERCROWN-WORLD.md 6.2): surgeStep below (the floodgate hook).
//
//   Aqueducts (C4.2, EMBERCROWN-CITY.md 8.2): a finished aqueduct span or cistern is a fluid floor (FLUID_FLOOR): water
//   over a hole there runs along it and does not fall, so a span carries water across a gap and nothing else does. The
//   channel gate and the sluice are floodgates (closed holds, open passes). storedWater(s, b) reads a cistern's water;
//   the ditch is read by plants.js (irrigation). CHANNEL voxels (span, open channel gate, ditch, open sluice) also run
//   their water along a straight run toward its lower end (runTo, step 1b), so a channel carries water past the
//   6-tile slope of plain spreading.
//
//   Screw pump stacks (C9.3b, EMBERCROWN-CITY.md 8.2 `pumpworks`; Gearwork, dark behind GEARWORK until C9.7): finished screw
//   pumps standing straight above one another at one (x, y) form one stack (screwStack). The stack's intake is the voxel
//   under its bottom pump, its outlet the voxel beside its top pump in the top pump's facing, so a stack of n pumps lifts
//   water exactly n levels (one level per pump). It runs only on the drive: every pump must be in a power network
//   (world/power.js; a screw pump has no water-wheel rule and no hand crank), at the lowest share among them, one stroke
//   every ceil(STACK.stroke x 100 / share) ticks; a lever holding any of its pumps LOCKED stops it. A stroke moves one
//   depth step from the intake to the outlet (water only, never ember): volume is conserved (a source intake refills on its
//   own fluid step, as for the hand pump). screwSystem (slot 'mechanisms', after the pumps) strokes stacks bottom first in
//   bld order; with no screw pump it costs one cached length check. Runtime only (the stack cache): nothing is saved.

import { W, H, N, D, PLANE, zS, TER, TILE, DX4, DY4 } from '../core/grid.js';
import { EVENTS, emit } from '../core/events.js';
import { registerSystem, tickSystems, BUS } from '../core/bus.js';
import { FL, setFluid, footprint } from './pass.js';
import { worldRec, ensureWorld, getKey } from './worldrec.js';
import { structDef, hasFlag, stoneId } from './defs.js';
import { setTerrain, onTileWrite, passable } from './terrain.js';
import { canSwim } from '../systems/pathing.js';
import { weatherV2, surgeOn, surgeEnd, skyOpen } from './weather.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { powerShare } from './power.js';
import { installMist } from './mist.js';
import * as FLAGS from '../core/flags.js';
import { FLU2 } from '../../data/fluids2.js';
import { installFluids2 } from './fluids2.js';
import { addGas } from './gas.js';
import { LIQ } from '../../data/flow3.js';

// ---- v0.9 FLU (liquid physics polish) -------------------------------------------------------------------------------
// FLUIDS2 (core/flags.js): the stepCell2 rules below replace stepCell while the flag is on (tests and ?fluids2=1 turn it on
// with setFluids2). Off, not one line of the legacy step runs differently, so every hold steps and hashes as before.
//   levelling   a water voxel that cannot spread locally moves one depth step to the nearest voxel of its pool (planar BFS
//               through wet voxels, FLU2.levelReach nodes) that is lower by >= 2: a pool settles to within 1 everywhere and
//               no move ever goes back (each move lowers the sum of squared depths), so there is no flicker at equal levels;
//   lips        even a film (depth 1) runs over the edge into a hole, a down stair or a ramp top whose voxel below is open;
//               a ramp top (TER.RAMP_TOP) is a hole for water, so water runs down ramps into the level below;
//   pressure    a full source (7, the source bit; a river breach) or water falling onto a full voxel pushes one depth step
//               through the full voxels it touches (BFS down, sideways, up through holes, FLU2.pressReach nodes) to the
//               first voxel that is not full and no higher than (source level - 1): U-shapes fill, bounded and cheap;
//               a breach's source level is the river above it (zS), so breach water rises to zS - 1;
//   magma       ember spreads one depth step at a time (and still steps every FLOW.ember ticks); water meeting ember makes
//               obsidian (the ember voxel turns to rock) and boils one depth step of the water into steam (gas.js), with a puff (steamEvents);
//   evaporation, rain and Drain orders are hourly sweeps in world/fluids2.js.
let F2_DEBUG = null;
/** Tools and tests: force FLUIDS2 on (true), off (false) or back to the flag (null). */
export function setFluids2(on) { F2_DEBUG = on === null || on === undefined ? null : !!on; }
export const fluids2On = () => (F2_DEBUG === null ? FLAGS.FLUIDS2 === true : F2_DEBUG);

export const FLOW = Object.freeze({ water: 4, ember: 16, perStep: 2048, maxActive: 4096, idle: 8, maxQueue: 65536, alertDepth: 4 });

const SOLID_T = new Uint8Array(32);
SOLID_T[TER.ROCK] = 1; SOLID_T[TER.VOID] = 1; SOLID_T[TER.LAVA] = 1;
const HOLE_T = new Uint8Array(32);
HOLE_T[TER.AIR] = 1; HOLE_T[TER.STAIR_D] = 1; HOLE_T[TER.STAIR_UD] = 1;
const SURF_T = new Uint8Array(32);
SURF_T[TER.SHALLOW] = 1; SURF_T[TER.DEEP] = 1; SURF_T[TER.MARSH] = 1;

/** The fluid record (read-only empty view when none). */
export function fluidRec(s) { const w = worldRec(s); return (w && w.fluid) || null; }
function liveRec(s) {
  const w = ensureWorld(s);
  if (!w.fluid) w.fluid = { act: [], idle: [], q: [], cur: 0 };
  return w.fluid;
}
export const activeCount = (s) => { const r = fluidRec(s); return r ? r.act.length : 0; };

const lowerBound = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };

/** Mechanism mode of building b (0 closed, 1 open, 2 locked), from saved state only. */
const modeOf = (s, b) => { const e = getKey(worldRec(s).mech, b.id); return e ? e[1] : 0; };
export const isFloodgate = (b) => !!b && hasFlag(structDef(b.def), 'floodgate');
export const isLiftBridge = (b) => !!b && hasFlag(structDef(b.def), 'liftbridge');
/** A raising bridge is raised (a wall) when its mode is LOCKED (2); otherwise it is a lowered floor. */
export const bridgeRaised = (s, b) => isLiftBridge(b) && b.st === 'done' && modeOf(s, b) === 2;

/** The building at voxel i blocks fluid. */
function bldBlocks(s, i) {
  const id = s.rt.occ[i];
  if (id < 0) return false;
  const b = s.bld[id];
  if (!b || b.st !== 'done') return false;
  const d = structDef(b.def);
  if (!d) return false;
  if (hasFlag(d, 'liftbridge')) return modeOf(s, b) === 2;
  if (hasFlag(d, 'door') || hasFlag(d, 'floodgate')) return modeOf(s, b) !== 1;
  return hasFlag(d, 'wall') || hasFlag(d, 'window');   // Z4: a glass window holds water like a wall
}
/** Voxel i is solid for fluid (2.8 Z3). */
export function fluidBlocked(s, i) { return SOLID_T[s.L.terrain[i]] === 1 || bldBlocks(s, i); }
/**
 * C4.2 (EMBERCROWN-CITY.md 8.2): the aqueduct span and the cistern are fluid floors. A finished one over a hole holds
 * the water in its voxel (it runs along the span instead of falling) while the voxel stays open to fluid. Keyed by
 * structure id, so holds without them step exactly as before (the legacy-hash rule).
 */
export const FLUID_FLOOR = Object.freeze(new Set(['aqueduct', 'cistern']));
export const isFluidFloor = (b) => !!b && b.st === 'done' && FLUID_FLOOR.has(b.def);
/** Voxel i has no floor: fluid in it falls (a hole, not covered by a lowered bridge, built floor or aqueduct span). */
function holeAt(s, i) {
  if (!HOLE_T[s.L.terrain[i]]) return false;
  const id = s.rt.occ[i];
  if (id >= 0) { const b = s.bld[id]; if (b && b.st === 'done' && (FLUID_FLOOR.has(b.def) || hasFlag(structDef(b.def), 'floor'))) return false; }
  return true;
}
/** C4.2: water a cistern (or any building) holds now: the sum of the fluid depth over its footprint voxels (ember not counted). */
export function storedWater(s, b) {
  const fl = s.L.fluid;
  if (!fl || !b) return 0;
  let n = 0;
  for (const i of footprint(s, b)) { const v = fl[i]; if (!(v & FL.EMBER)) n += v & FL.DEPTH; }
  return n;
}
/**
 * TRACK WATER (mist.js, render/waterfx.js): water at voxel i is falling now: it sits in a hole (no floor: AIR or a stair
 * down, not under a built floor or an aqueduct span) and the voxel below it is open to fluid. Read-only.
 */
export function fallsAt(s, i) {
  const fl = s.L.fluid;
  if (!fl || i < PLANE || i >= N) return false;
  const v = fl[i];
  if (!(v & FL.DEPTH) || (v & FL.EMBER) || !HOLE_T[s.L.terrain[i]] || !holeAt(s, i)) return false;
  return !fluidBlocked(s, i - PLANE);
}
/** A voxel at zS-1 under surface water: the river breach source. */
const surfSource = (s, i) => D > 1 && ((i / PLANE) | 0) === zS - 1 && SURF_T[s.L.terrain[i + PLANE]] === 1;
/** Voxel i refills on its own: the source bit (a seep, a spring) or a river breach under surface water. */
export const sourceAt = (s, i) => !!(s.L.fluid && (s.L.fluid[i] & FL.SOURCE)) || surfSource(s, i);

// ---- Activation -------------------------------------------------------------------------------------
/** Add voxel i to the active set (or the queue when full). */
export function activate(s, i) {
  if (!s.L.fluid || i < 0 || i >= N) return;
  if (pend) { pend.push(i); return; }      // raised during a step: applied after the walk
  const r = liveRec(s), a = r.act;
  const k = lowerBound(a, i);
  if (a[k] === i) { r.idle[k] = 0; return; }
  if (a.length < FLOW.maxActive) { a.splice(k, 0, i); r.idle.splice(k, 0, 0); if (k < r.cur) r.cur++; return; }
  const q = r.q, j = lowerBound(q, i);
  if (q[j] !== i && q.length < FLOW.maxQueue) q.splice(j, 0, i);
}
const wet = (s, i) => (s.L.fluid[i] & FL.DEPTH) !== 0;
/** Activate i (when it holds fluid or is a breach source) and its 6 neighbours holding fluid. */
export function activateAround(s, i) {
  const fl = s.L.fluid;
  if (!fl || i < 0 || i >= N) return;
  if (wet(s, i) || (fl[i] & FL.SOURCE) || surfSource(s, i)) activate(s, i);
  const x = i % W, y = ((i % PLANE) / W) | 0;
  if (x > 0 && wet(s, i - 1)) activate(s, i - 1);
  if (x < W - 1 && wet(s, i + 1)) activate(s, i + 1);
  if (y > 0 && wet(s, i - W)) activate(s, i - W);
  if (y < H - 1 && wet(s, i + W)) activate(s, i + W);
  if (i >= PLANE && wet(s, i - PLANE)) activate(s, i - PLANE);
  if (i + PLANE < N && wet(s, i + PLANE)) activate(s, i + PLANE);
}
/** Activate every voxel of a building's footprint and the fluid around it (a toggle, a build, a removal). */
export function activateBuilding(s, b, tiles) { if (s.L.fluid) for (const i of tiles) activateAround(s, i); }

// ---- The step --------------------------------------------------------------------------------------
// Scratch for one step (never read across steps): the layers in locals, the written voxels, and the
// activations raised while the active set is being walked (applied after the walk).
let T = null, OCC = null, FLU = null, changed = null, pend = null, alerts = 0, F2 = false, IDLE = 0;
const blk = (s, j) => SOLID_T[T[j]] === 1 || (OCC[j] >= 0 && bldBlocks(s, j));
function put(s, i, v) { if (setFluid(s, i, v)) changed.push(i); }
function cinder(s, i, w = -1) {
  if (F2) {   // FLUIDS2: obsidian, and the water boils one step (a steam puff for the renderer)
    const m = stoneId(FLU2.obsidian) || stoneId('cinderstone');
    setFluid(s, i, 0); changed.push(i);
    setTerrain(s, i, TER.ROCK, m || s.L.mat[i]);
    if (w >= 0) {
      const u = FLU[w], d = (u & FL.DEPTH) - 1;
      put(s, w, d > 0 || (u & FL.SOURCE) ? (u & ~FL.DEPTH) | (d > 0 ? d : 0) : 0);
      if (d >= 0) addGas(s, w, 'steam', LIQ[0].perDepth);   // v0.10.2: the water that boils is steam in the air there
    }
    steamPuff(s, w >= 0 ? w : i);
    return;
  }
  const m = stoneId('cinderstone');
  setFluid(s, i, 0); changed.push(i);
  setTerrain(s, i, TER.ROCK, m || s.L.mat[i]);
}
// ---- FLUIDS2 steam puffs (runtime only, never saved or hashed): where water met magma, newest last ----
const STEAM = new WeakMap();
function steamPuff(s, i) {
  let a = STEAM.get(s);
  if (!a) { a = []; STEAM.set(s, a); }
  a.push({ i, tick: s.tick });
  if (a.length > FLU2.steamMax) a.splice(0, a.length - FLU2.steamMax);
  emit(s, 'steam', { i });   // v0.9.7: the worker's mirror gets the puff as an event (noteSteam on the main thread)
}
/** v0.9.7: record a puff the worker posted (a 'steam' event) on the main thread's mirror state, once. */
export function noteSteam(s, i, tick) {
  let a = STEAM.get(s);
  if (!a) { a = []; STEAM.set(s, a); }
  if (a.some((e) => e.i === i && e.tick === tick)) return;
  a.push({ i, tick });
  if (a.length > FLU2.steamMax) a.splice(0, a.length - FLU2.steamMax);
}
/** FLUIDS2: the steam puffs raised at or after tick `since` ([{ i: voxel, tick }], oldest first). For UX and atmos. */
export function steamEvents(s, since = 0) { const a = STEAM.get(s); return a ? a.filter((e) => e.tick >= since) : []; }
/** Move up to `amt` of the fluid in i (byte v) into j; returns the amount moved (-1: cinderstone formed). */
function moveInto(s, i, v, j, amt) {
  const u = FLU[j], dj = u & FL.DEPTH, ember = v & FL.EMBER;
  if (dj && (u & FL.EMBER) !== ember) { cinder(s, ember ? i : j, ember ? j : i); return -1; }   // water meets ember
  const room = 7 - dj;
  const m = amt < room ? amt : room;
  if (m <= 0) return 0;
  if (dj < FLOW.alertDepth && dj + m >= FLOW.alertDepth && !ember) alerts++;
  put(s, j, (u & FL.SOURCE) | ember | (dj + m));
  return m;
}
// ---- Channels (C4.2): water runs along an aqueduct span, an open channel gate, a ditch or an open sluice ----------
// A straight run of channel voxels carries water like a fall: each step a wet channel voxel moves all it can one voxel
// along the run, toward the end whose voxel beyond is lower by >= 2 than the voxel beyond the other end (the water
// comes in at the high end and runs out at the low one). Volume moves, never appears; it stops when the ends level.
export const CHANNEL = Object.freeze(new Set(['aqueduct', 'channelgate', 'ditch', 'sluice']));
const RUN_MAX = 32;
function chanAt(s, j) {
  const id = OCC[j];
  if (id < 0) return false;
  const b = s.bld[id];
  return !!b && b.st === 'done' && CHANNEL.has(b.def) && !bldBlocks(s, j);
}
/** A finished channel, span or cistern at voxel i: its water does not soak into the ground (fluids2.js soaks). */
export function holdsWater(s, i) { const id = s.rt.occ ? s.rt.occ[i] : -1, b = id >= 0 ? s.bld[id] : null; return !!b && b.st === 'done' && (CHANNEL.has(b.def) || FLUID_FLOOR.has(b.def)); }
/** A finished ditch at voxel i, below its brim: its water stays between its banks, and passes only into what holds water too (v0.12.3). */
const banked = (s, i, dep) => { const id = dep < 7 ? OCC[i] : -1, b = id >= 0 ? s.bld[id] : null; return !!b && b.st === 'done' && b.def === 'ditch'; };
/** Level of voxel j as the end of a run: -1 when solid, 7 for a source, else its depth. */
const endLevel = (s, j) => (blk(s, j) ? -1 : (FLU[j] & FL.SOURCE) || surfSource(s, j) ? 7 : FLU[j] & FL.DEPTH);
/** The voxel channel voxel i runs its water into now, or -1. */
function runTo(s, i) {
  const x = i % W, y = ((i % PLANE) / W) | 0;
  let best = -1, diff = 1;
  for (let ax = 0; ax < 2; ax++) {
    const st = ax ? W : 1, c0 = ax ? y : x, cmax = ax ? H - 1 : W - 1;
    let a = i, ca = c0, k = 0;
    while (ca > 0 && k < RUN_MAX && chanAt(s, a - st)) { a -= st; ca--; k++; }
    let b = i, cb = c0; k = 0;
    while (cb < cmax && k < RUN_MAX && chanAt(s, b + st)) { b += st; cb++; k++; }
    if (ca === 0 || cb === cmax) continue;                 // a run that ends at the map edge does not run
    const lo = endLevel(s, a - st), hi = endLevel(s, b + st);
    if (lo < 0 || hi < 0) continue;
    if (lo - hi > diff) { diff = lo - hi; best = i + st; } else if (hi - lo > diff) { diff = hi - lo; best = i - st; }
  }
  return best;
}

function stepCell(s, i) {
  let v = FLU[i], dep = v & FL.DEPTH;
  const src = (v & FL.SOURCE) !== 0 || surfSource(s, i);
  const chan = dep !== 0 && OCC[i] >= 0 && chanAt(s, i);
  if (!src && dep < 2 && !(dep && (HOLE_T[T[i]] || chan))) return;   // quiet: too shallow to spread, nothing to fall
  if (blk(s, i)) return;                                   // a wall built in water holds it until removed
  if (dep) {
    let fell = false;
    if (i >= PLANE && HOLE_T[T[i]] && holeAt(s, i) && !blk(s, i - PLANE)) {           // 1. fall
      const m = moveInto(s, i, v, i - PLANE, dep);
      if (m < 0) return;
      if (m > 0) { fell = true; dep -= m; v = dep || (v & FL.SOURCE) ? (v & ~FL.DEPTH) | dep : 0; put(s, i, v); }
    }
    if (!fell && chan) {                                                                // 1b. run (C4.2)
      const j = runTo(s, i);
      if (j >= 0) {
        const m = moveInto(s, i, v, j, dep);
        if (m < 0) return;
        if (m > 0) { fell = true; dep -= m; v = dep || (v & FL.SOURCE) ? (v & ~FL.DEPTH) | dep : 0; put(s, i, v); }
      }
    }
    if (!fell && dep >= 2) {                                                            // 2. else spread
      const x = i % W, y = ((i % PLANE) / W) | 0;
      for (let k = 0; k < 4 && dep >= 2; k++) {
        let j;
        if (k === 0) { if (y === 0) continue; j = i - W; } else if (k === 1) { if (x === 0) continue; j = i - 1; }
        else if (k === 2) { if (x === W - 1) continue; j = i + 1; } else { if (y === H - 1) continue; j = i + W; }
        const dj = FLU[j] & FL.DEPTH;
        if (dep - dj < 2 || blk(s, j)) continue;
        const m = moveInto(s, i, v, j, (dep - dj) >> 1);
        if (m < 0) return;
        if (m > 0) { dep -= m; v = (v & ~FL.DEPTH) | dep; put(s, i, v); }
      }
    }
  }
  if (src && dep < 7) put(s, i, (v & (FL.EMBER | FL.SOURCE)) | 7);                   // 3. sources refill
}

// ---- FLUIDS2: stepCell2 (see the v0.9 FLU note at the top) ---------------------------------------------------------
const HOLE2_T = new Uint8Array(32);
HOLE2_T[TER.AIR] = 1; HOLE2_T[TER.STAIR_D] = 1; HOLE2_T[TER.STAIR_UD] = 1; HOLE2_T[TER.RAMP_TOP] = 1;
/** FLUIDS2: voxel j has no floor for water (a hole, a down stair or a ramp top, not under a built floor or span). */
function hole2(s, j) {
  if (!HOLE2_T[s.L.terrain[j]]) return false;
  const id = s.rt.occ[j];
  if (id >= 0) { const b = s.bld[id]; if (b && b.st === 'done' && (FLUID_FLOOR.has(b.def) || hasFlag(structDef(b.def), 'floor'))) return false; }
  return true;
}
/** FLUIDS2: water at j would fall on: a hole over an open voxel that is not full. */
const sinkAt = (s, j) => j >= PLANE && hole2(s, j) && !blk(s, j - PLANE) && (FLU[j - PLANE] & FL.DEPTH) < 7;
// BFS scratch (reused; a stamp per visit so nothing is cleared between searches)
let SEEN = null, GEN = 0, QU = null;
function scratch() {
  if (!SEEN || SEEN.length !== N) { SEEN = new Uint32Array(N); GEN = 0; QU = new Int32Array(Math.max(FLU2.pressReach, FLU2.levelReach) * 6 + 8); }
  if (++GEN >= 0xfffffff0) { SEEN.fill(0); GEN = 1; }
}
/**
 * FLUIDS2: run a far search (levelling, pressure) this step? Only when the voxel is fresh (idle 0: it or a neighbour just
 * changed) or on its last idle step before it leaves the active set: the same unchanged neighbourhood gives the same
 * answer, so the steps between are skipped (the search budget of a settled pool is two searches, not FLOW.idle).
 */
const search = () => IDLE === 0 || IDLE === FLOW.idle - 1;
/** FLUIDS2: voxel i (depth dep) has an open planar neighbour of depth dep - 1 (a gradient a levelling search can follow). */
function onSlope(s, i, dep) {
  const x = i % W, y = ((i % PLANE) / W) | 0, want = dep - 1;
  if (y > 0 && (FLU[i - W] & 15) === want && !blk(s, i - W)) return true;
  if (x > 0 && (FLU[i - 1] & 15) === want && !blk(s, i - 1)) return true;
  if (x < W - 1 && (FLU[i + 1] & 15) === want && !blk(s, i + 1)) return true;
  return y < H - 1 && (FLU[i + W] & 15) === want && !blk(s, i + W);
}
/** FLUIDS2 levelling: the nearest voxel of i's pool (same level) lower than dep by >= 2, or -1. */
function levelTarget(s, i, dep) {
  scratch();
  const z0 = ((i / PLANE) | 0) * PLANE, want = dep - 2, bank = banked(s, i, dep);
  let h = 0, t = 0, seen = 1;
  QU[t++] = i; SEEN[i] = GEN;
  while (h < t) {
    const a = QU[h++], p = a - z0, x = p % W, y = (p / W) | 0;
    for (let k = 0; k < 4; k++) {
      let b;
      if (k === 0) { if (y === 0) continue; b = a - W; } else if (k === 1) { if (x === 0) continue; b = a - 1; }
      else if (k === 2) { if (x === W - 1) continue; b = a + 1; } else { if (y === H - 1) continue; b = a + W; }
      if (SEEN[b] === GEN) continue;
      SEEN[b] = GEN;
      const u = FLU[b];
      if ((u & FL.EMBER) || blk(s, b) || (bank && !holdsWater(s, b))) continue;
      const d = u & FL.DEPTH;
      if (d <= want) return b;
      if (d && seen < FLU2.levelReach) { QU[t++] = b; seen++; }
    }
  }
  return -1;
}
/** FLUIDS2 pressure: from full voxel a, the first voxel past full water that is not full and no higher than maxZ, or -1. */
function pressTarget(s, a, maxZ, from = -1) {
  if (maxZ < 0) return -1;
  scratch();
  let h = 0, t = 0, seen = 1;
  QU[t++] = a; SEEN[a] = GEN;
  if (from >= 0) SEEN[from] = GEN;
  while (h < t) {
    const c = QU[h++], z = (c / PLANE) | 0, p = c % PLANE, x = p % W, y = (p / W) | 0;
    for (let k = 0; k < 6; k++) {
      let b;
      if (k === 0) { if (z === 0 || !hole2(s, c)) continue; b = c - PLANE; }
      else if (k === 1) { if (y === 0) continue; b = c - W; } else if (k === 2) { if (x === 0) continue; b = c - 1; }
      else if (k === 3) { if (x === W - 1) continue; b = c + 1; } else if (k === 4) { if (y === H - 1) continue; b = c + W; }
      else { if (z + 1 >= D || !hole2(s, c + PLANE)) continue; b = c + PLANE; }
      if (SEEN[b] === GEN) continue;
      SEEN[b] = GEN;
      const u = FLU[b];
      if ((u & FL.EMBER) || blk(s, b)) continue;
      if ((u & FL.DEPTH) < 7) { if (((b / PLANE) | 0) <= maxZ) return b; continue; }
      if (seen < FLU2.pressReach) { QU[t++] = b; seen++; }
    }
  }
  return -1;
}
/** Take m depth steps out of voxel i (byte v); returns the new byte. */
function lessen(s, i, v, m) {
  const d = (v & FL.DEPTH) - m;
  const nv = d > 0 || (v & FL.SOURCE) ? (v & ~FL.DEPTH) | (d > 0 ? d : 0) : 0;
  put(s, i, nv);
  return nv;
}
function stepCell2(s, i) {
  let v = FLU[i], dep = v & FL.DEPTH;
  const srcBit = (v & FL.SOURCE) !== 0, surf = !srcBit && surfSource(s, i), src = srcBit || surf;
  if (!dep && !src) return;
  if (blk(s, i)) return;
  const em = (v & FL.EMBER) !== 0, z = (i / PLANE) | 0;
  let moved = false;
  if (dep) {
    if (i >= PLANE && hole2(s, i) && !blk(s, i - PLANE)) {                                   // 1. fall
      const j = i - PLANE, u = FLU[j];
      if (!em && (u & FL.DEPTH) >= 7 && !(u & FL.EMBER)) {                                      // onto full water: pressure
        if (!src && search()) {
          const t = pressTarget(s, j, z - 1, i);
          if (t >= 0) { const m = moveInto(s, i, v, t, 1); if (m < 0) return; if (m > 0) { v = lessen(s, i, v, m); dep = v & FL.DEPTH; moved = true; } }
        }
      } else {
        const m = moveInto(s, i, v, j, dep);
        if (m < 0) return;
        if (m > 0) { v = lessen(s, i, v, m); dep = v & FL.DEPTH; moved = true; }
      }
    }
    if (!moved && dep && OCC[i] >= 0 && chanAt(s, i)) {                                       // 1b. run (C4.2)
      const j = runTo(s, i);
      if (j >= 0) { const m = moveInto(s, i, v, j, dep); if (m < 0) return; if (m > 0) { v = lessen(s, i, v, m); dep = v & FL.DEPTH; moved = true; } }
    }
    if (!moved && dep) {                                                                       // 2. spread
      const x = i % W, y = ((i % PLANE) / W) | 0, bank = !em && banked(s, i, dep);
      for (let k = 0; k < 4 && dep; k++) {
        let j;
        if (k === 0) { if (y === 0) continue; j = i - W; } else if (k === 1) { if (x === 0) continue; j = i - 1; }
        else if (k === 2) { if (x === W - 1) continue; j = i + 1; } else { if (y === H - 1) continue; j = i + W; }
        if (blk(s, j) || (bank && !holdsWater(s, j))) continue;
        const u = FLU[j], dj = u & FL.DEPTH;
        if (dj && (u & FL.EMBER) !== (v & FL.EMBER)) { moveInto(s, i, v, j, 1); return; }    // water meets magma
        let amt = 0;
        if (dep - dj >= 2) amt = em ? FLU2.magmaStep : (dep - dj) >> 1;
        else if (!em && !dj && sinkAt(s, j)) amt = 1;                                          // a film runs over the lip
        if (!amt) continue;
        const m = moveInto(s, i, v, j, amt);
        if (m < 0) return;
        if (m > 0) { v = lessen(s, i, v, m); dep = v & FL.DEPTH; moved = true; }
      }
    }
    if (!moved && !em && dep >= 2 && search() && onSlope(s, i, dep)) {                                     // 3. level the pool
      const t = levelTarget(s, i, dep);
      if (t >= 0) { const m = moveInto(s, i, v, t, 1); if (m < 0) return; if (m > 0) { v = lessen(s, i, v, m); dep = v & FL.DEPTH; moved = true; } }
    }
  }
  if (src) {
    if (dep < 7) put(s, i, (v & (FL.EMBER | FL.SOURCE)) | 7);                                 // 4. sources refill
    else if (!em && !moved && search()) {                                                       // 5. a full source presses
      const t = pressTarget(s, i, surf ? zS - 1 : z - 1);
      if (t >= 0) moveInto(s, i, v, t, 1);
    }
  }
}

/**
 * One fluid step over the active set (`kind`: 'water' steps water voxels, 'ember' ember voxels, 'all' both).
 * Returns { done, changed } for tests and benches.
 */
export function fluidStep(s, kind = 'all') {
  const r = fluidRec(s);
  if (!r || !s.L.fluid) return { done: 0, changed: 0 };
  while (r.q.length && r.act.length < FLOW.maxActive) {   // drain the queue into free slots
    const i = r.q.shift(), k = lowerBound(r.act, i);
    if (r.act[k] !== i) { r.act.splice(k, 0, i); r.idle.splice(k, 0, 0); }
  }
  const a = r.act, idle = r.idle, n0 = a.length;
  if (!n0) { r.cur = 0; return { done: 0, changed: 0 }; }
  T = s.L.terrain; OCC = s.rt.occ; FLU = s.L.fluid; changed = []; pend = []; alerts = 0; F2 = fluids2On();
  const cell = F2 ? stepCell2 : stepCell;
  const todo = n0 < FLOW.perStep ? n0 : FLOW.perStep, wantW = kind !== 'ember', wantE = kind !== 'water';
  let c = r.cur >= n0 ? 0 : r.cur, drop = 0;
  for (let k = 0; k < todo; k++) {
    const i = a[c], v = FLU[i], em = (v & FL.EMBER) !== 0 && (v & FL.DEPTH) !== 0;
    if (em ? wantE : wantW) {
      const before = changed.length;
      IDLE = idle[c];
      cell(s, i);
      if (changed.length > before) idle[c] = 0;
      else if (++idle[c] >= FLOW.idle) { idle[c] = -1; drop++; }
    }
    if (++c >= n0) c = 0;
  }
  const nextStart = todo >= n0 ? -1 : a[c];
  if (drop) {
    let w = 0;
    for (let k = 0; k < n0; k++) if (idle[k] >= 0) { a[w] = a[k]; idle[w] = idle[k]; w++; }
    a.length = w; idle.length = w;
  }
  const wrote = changed, late = pend;
  T = OCC = FLU = null; changed = null; pend = null; F2 = false;
  for (const i of wrote) activateAround(s, i);
  for (const i of late) activate(s, i);
  r.cur = nextStart < 0 ? 0 : lowerBound(a, nextStart);
  if (alerts && 'flood' in EVENTS) emit(s, 'flood', { i: wrote[0], z: (wrote[0] / PLANE) | 0, n: alerts });
  return { done: todo, changed: wrote.length };
}

/** Tick system (slot 'mechanisms', after the plates): water every 4 ticks, ember every 16. */
const WADE_R = 24;
const tileOfCol = (c) => { const x = Math.floor(c.x / TILE), y = Math.floor(c.y / TILE); return x < 0 || y < 0 || x >= W || y >= H ? -1 : (c.z | 0) * PLANE + y * W + x; };
/** The first step from voxel i toward the nearest walkable voxel of its level through wet voxels (-1: none in reach). */
export function wadeStep(s, i) {
  const fl = s.L.fluid, z0 = ((i / PLANE) | 0) * PLANE;
  const from = new Map([[i, -1]]);
  let front = [i];
  for (let d = 0; d < WADE_R && front.length; d++) {
    const next = [];
    for (const a of front) {
      const p = a - z0, x = p % W, y = (p / W) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + DX4[k], ny = y + DY4[k];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const b = z0 + ny * W + nx;
        if (from.has(b)) continue;
        from.set(b, a);
        if (passable(s, b, 0)) { let c = b; while (from.get(c) !== i) c = from.get(c); return c; }
        if ((fl[b] & FL.DEPTH) && !(fl[b] & FL.EMBER) && !SOLID_T[s.L.terrain[b]] && !bldBlocks(s, b)) next.push(b);
      }
    }
    front = next;
  }
  return -1;
}
/** The nearest walkable voxel of i's level within 8 tiles (ring scan, lowest index first on a ring), -1 when none. */
export function nearestWalkable(s, i) {
  const z0 = ((i / PLANE) | 0) * PLANE, p = i - z0, x = p % W, y = (p / W) | 0;
  for (let r = 1; r <= 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const j = z0 + ny * W + nx;
    if (passable(s, j, 0)) return j;
  }
  return -1;
}
/** Colonists on voxels that water made unwalkable swim one tile toward dry footing (see the header). */
export function wadeOut(s) {
  const fl = s.L.fluid;
  for (const c of s.col) {
    if (!c || (c.hp && c.hp.dead)) continue;
    const i = tileOfCol(c);
    if (i < 0) continue;
    // entombed: the voxel turned solid under them (cinderstone where water met ember, a cave-in); they step out to the
    // nearest walkable voxel of the level (v4 soak seed 3: a colonist stood in rock for days and starved there)
    if (SOLID_T[s.L.terrain[i]]) { const j = nearestWalkable(s, i); if (j >= 0) { c.x = (j % W) * TILE + TILE / 2; c.y = (((j % PLANE) / W) | 0) * TILE + TILE / 2; c.path = null; } continue; }
    if (c.job && c.job.type === 'getout') continue;   // v0.10.3 SAFE: on their way out through the water (work/escape.js)
    if (canSwim(c)) continue;   // W4.3: swimmers cross deep water on their own
    if (!(fl[i] & FL.DEPTH) || (fl[i] & FL.EMBER) || passable(s, i, 0)) continue;
    const j = wadeStep(s, i);
    if (j < 0) continue;
    c.x = (j % W) * TILE + TILE / 2; c.y = (((j % PLANE) / W) | 0) * TILE + TILE / 2; c.path = null;
  }
}

// ---- River surge (W5.1; EMBERCROWN-WORLD.md 6.2) -------------------------------------------------------------------
// A storm or a Thaw melt (weather.surgeOn, a v2 weather record) at a region with a river (s.realm.embark.river.in, the
// inflow side) holds the open-sky river voxels of the inflow edge at depth 7 every water step for 6-24 h; the water
// spreads from there like any flood (the fluid caps above hold). For SURGE.drainH hours after the surge ends, every
// SURGE.every ticks each open-sky voxel of the edge band (SURGE.band tiles deep) loses 1 depth: the river carries it off.
export const SURGE = Object.freeze({ band: 12, every: 60, drainH: 24 });
/** The side a river comes in on ('n', 'e', 's', 'w'), or null. */
export const riverIn = (s) => { const e = s.realm && s.realm.embark, r = e && e.river; return r && 'nesw'.includes(r.in) && r.in.length === 1 ? r.in : null; };
/** The voxel at depth `t` (0 = the edge) and position `u` along side `side` on level z. */
const edgeVox = (side, t, u, z) => z * PLANE + (side === 'n' ? t * W + u : side === 's' ? (H - 1 - t) * W + u : side === 'w' ? u * W + t : u * W + (W - 1 - t));
/** The open-sky river voxels on the inflow edge (sorted). */
export function surgeEdge(s, side = riverIn(s)) {
  const out = [];
  if (!side) return out;
  const len = side === 'n' || side === 's' ? W : H;
  for (let z = 0; z < D; z++) for (let u = 0; u < len; u++) {
    const i = edgeVox(side, 0, u, z);
    if (SURF_T[s.L.terrain[i]] === 1 && s.L.terrain[i] !== TER.MARSH && skyOpen(s, i)) out.push(i);
  }
  return out.sort((a, b) => a - b);
}
/** One surge beat: fill the edge during a surge, drain the band after it. Returns voxels written. */
export function surgeStep(s) {
  const side = riverIn(s);
  if (!side || !weatherV2(s)) return 0;
  let n = 0;
  if (surgeOn(s)) {
    if (s.tick % FLOW.water !== 0) return 0;
    for (const i of surgeEdge(s, side)) { const v = s.L.fluid[i]; if ((v & FL.DEPTH) < 7 && !(v & FL.EMBER)) { setFluid(s, i, (v & FL.SOURCE) | 7); activate(s, i); n++; } }
    return n;
  }
  const end = surgeEnd(s);
  if (!end || s.tick % SURGE.every !== 0 || s.tick >= end + SURGE.drainH * TICKS_PER_HOUR) return 0;
  const len = side === 'n' || side === 's' ? W : H, deep = Math.min(SURGE.band, side === 'n' || side === 's' ? H : W);
  for (let z = 0; z < D; z++) for (let t = 0; t < deep; t++) for (let u = 0; u < len; u++) {
    const i = edgeVox(side, t, u, z), v = s.L.fluid[i], dep = v & FL.DEPTH;
    if (!dep || (v & (FL.EMBER | FL.SOURCE)) || !skyOpen(s, i)) continue;
    setFluid(s, i, dep - 1 ? (v & ~FL.DEPTH) | (dep - 1) : 0); activateAround(s, i); n++;
  }
  return n;
}

export function fluidSystem(s) {
  if (D <= 1 || !s.L.fluid) return;
  if (s.tick % FLOW.water === 0) wadeOut(s);
  if (s.realm) surgeStep(s);
  const r = fluidRec(s);
  if (!r || (!r.act.length && !r.q.length)) return;
  const t = s.tick;
  if (t % FLOW.ember === 0) fluidStep(s, 'all');
  else if (t % FLOW.water === 0) fluidStep(s, 'water');
}

// ---- screw pump stacks (C9.3b) ---------------------------------------------------------------------------------------
export const STACK = Object.freeze({ stroke: 20, def: 'screwpump' });
const LOCKED_MODE = 2;   // mechanisms.GATE.LOCKED (read from the saved mech record)
export const isScrewPump = (b) => !!b && b.def === STACK.def && b.st === 'done';
const SCREWS = new WeakMap();   // s -> { len, dirty, at: Map(voxel -> b), bottoms: [b] }
/** Mark the stack cache stale (BUS hooks; tests that edit s.bld directly may call it). */
export function markScrewDirty(s) { const c = SCREWS.get(s); if (c) c.dirty = true; }
function screws(s) {
  let c = SCREWS.get(s);
  if (c && !c.dirty && c.len === s.bld.length) return c;
  const at = new Map(), list = [];
  for (const b of s.bld) if (isScrewPump(b)) { at.set(idx3(b.x, b.y, b.z | 0), b); list.push(b); }
  const bottoms = list.filter((b) => !((b.z | 0) > 0 && at.has(idx3(b.x, b.y, (b.z | 0) - 1))));
  c = { len: s.bld.length, dirty: false, at, bottoms };
  SCREWS.set(s, c);
  return c;
}
const idx3 = (x, y, z) => z * PLANE + y * W + x;
/**
 * The stack screw pump b stands in: { pumps: [b] bottom to top, intake, outlet, levels } (intake / outlet -1 off the map),
 * or null when b is not a finished screw pump.
 */
export function screwStack(s, b) {
  if (!isScrewPump(b)) return null;
  const { at } = screws(s);
  let bot = b;
  while ((bot.z | 0) > 0 && at.has(idx3(bot.x, bot.y, (bot.z | 0) - 1))) bot = at.get(idx3(bot.x, bot.y, (bot.z | 0) - 1));
  const pumps = [bot];
  for (let z = (bot.z | 0) + 1; z < D && at.has(idx3(bot.x, bot.y, z)); z++) pumps.push(at.get(idx3(bot.x, bot.y, z)));
  const top = pumps[pumps.length - 1], r = (top.rot | 0) & 3, ox = top.x + DX4[r], oy = top.y + DY4[r];
  const intake = (bot.z | 0) > 0 ? idx3(bot.x, bot.y, (bot.z | 0) - 1) : -1;
  const outlet = ox < 0 || oy < 0 || ox >= W || oy >= H ? -1 : idx3(ox, oy, top.z | 0);
  return { pumps, intake, outlet, levels: pumps.length };
}
/** The stack's drive: the lowest power share among its pumps (0 when any pump is outside every network). */
export function stackShare(s, st) {
  let m = 100;
  for (const b of st.pumps) { const sh = powerShare(s, b); if (sh <= 0) return 0; if (sh < m) m = sh; }
  return m;
}
/** Ticks between strokes (0: it does not turn). */
export const stackPeriod = (s, st) => { const sh = stackShare(s, st); return sh > 0 ? Math.ceil((STACK.stroke * 100) / sh) : 0; };
/** Why a stack would or would not stroke now: 'ok' | 'stopped' | 'unpowered' | 'dry' | 'blocked' | 'full'. */
export function stackState(s, st) {
  const mech = worldRec(s).mech;
  for (const b of st.pumps) { const e = mech ? getKey(mech, b.id) : null; if (e && e[1] === LOCKED_MODE) return 'stopped'; }
  if (!stackShare(s, st)) return 'unpowered';
  const fl = s.L.fluid;
  if (!fl || D <= 1 || st.intake < 0) return 'dry';
  const v = fl[st.intake];
  if ((v & FL.EMBER) || !(v & FL.DEPTH)) return 'dry';
  if (st.outlet < 0 || fluidBlocked(s, st.outlet)) return 'blocked';
  const u = fl[st.outlet];
  if ((u & FL.EMBER) || (u & FL.DEPTH) >= 7) return 'full';
  return 'ok';
}
/** One stroke: one depth step from the stack's intake to its outlet, st.levels levels up. Returns true when water moved. */
export function stackStroke(s, st) {
  if (stackState(s, st) !== 'ok') return false;
  const fl = s.L.fluid, a = st.intake, o = st.outlet, v = fl[a], u = fl[o];
  const left = (v & FL.DEPTH) - 1;
  setFluid(s, a, left || (v & FL.SOURCE) ? (v & ~FL.DEPTH) | left : 0);
  setFluid(s, o, (u & FL.SOURCE) | ((u & FL.DEPTH) + 1));
  activate(s, a); activate(s, o);
  return true;
}
/** v0.9 FLU: a screw stack's card read-out: { state, powered, perHour (depth steps lifted an hour), levels }. */
export function stackInfo(s, st) {
  const state = stackState(s, st), p = stackPeriod(s, st);
  return { state, powered: p > 0, perHour: p > 0 ? Math.floor(TICKS_PER_HOUR / p) : 0, levels: st.levels, running: state === 'ok' };
}
/** Every tick: each stack (bottom pumps in bld order) strokes when the tick falls on its period. */
export function screwSystem(s) {
  if (D <= 1 || !s.L.fluid) return;
  const c = screws(s);
  if (!c.bottoms.length) return;
  for (const b of c.bottoms) {
    const st = screwStack(s, b), p = stackPeriod(s, st);
    if (p > 0 && s.tick % p === 0) stackStroke(s, st);
  }
}

const onWrite = (s, i, layer) => { if ((layer === 'terrain' || layer === 'floor') && s.L.fluid && D > 1) activateAround(s, i); };
let unWrite = null;
export function installFluids(footprintOf) {
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'fluids')) registerSystem('mechanisms', 'fluids', fluidSystem, 20);
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'screwpumps')) registerSystem('mechanisms', 'screwpumps', screwSystem, 26);
  if (!BUS.built.some((f) => f.screwHook)) { const f = (s) => markScrewDirty(s); f.screwHook = 1; BUS.built.push(f); }
  if (!BUS.removed.some((f) => f.screwHook)) { const f = (s) => markScrewDirty(s); f.screwHook = 1; BUS.removed.push(f); }
  if (!unWrite) unWrite = onTileWrite(onWrite);
  installFluids2();   // v0.9 FLU: evaporation, rain and Drain orders (inert while FLUIDS2 is off)
  installMist();   // TRACK WATER: the mist field (mist.js), slot 'mechanisms' after the fluid step
  const tiles = (s, b) => (footprintOf ? footprintOf(s, b) : []);
  if (!BUS.built.some((f) => f.fluidHook)) { const f = (s, b) => { if (s.L.fluid && D > 1) activateBuilding(s, b, tiles(s, b)); }; f.fluidHook = 1; BUS.built.push(f); }
  if (!BUS.removed.some((f) => f.fluidHook)) { const f = (s, b) => { if (s.L.fluid && D > 1) activateBuilding(s, b, tiles(s, b)); }; f.fluidHook = 1; BUS.removed.push(f); }
}
