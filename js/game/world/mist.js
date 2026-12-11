// Water mist (owner B; track WATER of the v0.7 content pass). Falling water and running fountains throw a fine spray
// over the tiles round them: a cheap, deterministic mist field the sim reads, and a drifting haze the renderer draws
// (js/engine/render/waterfx.js reads the same field; nothing it does reaches the sim).
//
//   The field: s.colony.world.mist = [[voxel, value]] sorted by voxel, value 1-255. It lives in the world record (JSON,
//   saved with the colony and covered by the state hash). A hold with no falling water and no fountain never gets the
//   record, so it steps and hashes exactly as before; the record goes away again when the last mist decays.
//
//   mistStep (every MIST.every ticks, slot 'mechanisms' after the fluid step):
//     1. decay: every value loses MIST.decay;
//     2. sources stamp a square of radius R round a centre voxel, value strength - d x strength / (R + 1) at Chebyshev
//        distance d, kept as the max with what is there (never on a voxel solid to fluid):
//          a falling voxel (fluids.fallsAt: water in a hole over an open voxel) MIST.fall x depth / 7, radius MIST.fallR,
//          and where it lands (the voxel below has a floor) MIST.land, radius MIST.landR;
//          a running fountain (spray basin, tiered fountain or the WARES decor fountain; finished, with water in its
//          footprint or under it) MIST.fountain (the tiered one MIST.grand, one tile wider), centred on its footprint.
//        Falls are read from the fluid active set (at most 4,096 voxels, FLOW.maxActive), fountains from a cached list,
//        so the scan stays inside the fluid budget; the field is capped at MIST.max voxels (later new voxels are dropped
//        in a fixed order, so the cap is deterministic).
//     3. fire: a flame on a voxel with mist >= MIST.douse loses mist / 2 fuel ticks and 10 heat a step (fire.js
//        extinguish: less heat is a slower spread), and one under mist >= MIST.drown goes out at once.
//     4. every MIST.thinkEvery ticks a living colonist standing in mist >= MIST.feel gets "Felt the cool mist"
//        (mist_cool, +3 for 6 h); the river and pool peoples (ancestry swim: true) get mist_cool_river (+6 for 8 h).
//   Mist is mild: it does not change walking, so paths, regions and the slip-free floors stay as they were; the
//   renderer shows a damp sheen on misty floors. MIST (core/flags.js) turns the field off; off, the record never forms.
//
//   API: installMist(), setMist(on) (tools), mistStep(s), mistAt(s, i), mistRec(s), mistCount(s), isFountain(b), fountainRunning(s, b).
//   Pure: reads saved state (fluid layer, act set, bld, fire list) and writes only the mist record, fire entries
//   (through extinguish) and thoughts. No RNG.

import { W, H, D, PLANE, N, TILE } from '../core/grid.js';
import { registerSystem, tickSystems, BUS } from '../core/bus.js';
import { FL, footprint } from './pass.js';
import { worldRec, ensureWorld, findKey } from './worldrec.js';
import { fluidRec, fallsAt, fluidBlocked } from './fluids.js';
import { extinguish } from './fire.js';
import { addThought } from '../people/mood.js';
import { canSwim } from '../systems/pathing.js';
import { MIST as MIST_FLAG } from '../core/flags.js';

let MIST_ON = MIST_FLAG;
/** Tools only (the legacy-hash check, like air.js setAir): turn the mist field on or off for this process. */
export function setMist(on) { MIST_ON = !!on; }

export const MIST = Object.freeze({
  every: 16, max: 2048, decay: 12,
  fall: 150, fallR: 2, land: 220, landR: 3,
  fountain: 140, grand: 190, fountainR: 3,
  feel: 40, douse: 60, drown: 170, thinkEvery: 64,
});
/** The structure ids that make mist when water reaches them. */
export const FOUNTAINS = Object.freeze(new Set(['spraybasin', 'tieredfountain', 'fountain']));   // + the WARES decor fountain
const STRENGTH = Object.freeze({ spraybasin: [MIST.fountain, MIST.fountainR], tieredfountain: [MIST.grand, MIST.fountainR + 1], fountain: [MIST.fountain, MIST.fountainR] });
export const isFountain = (b) => !!b && b.st === 'done' && FOUNTAINS.has(b.def);

/** The mist list (null when the hold has none). */
export function mistRec(s) { const w = worldRec(s); return (w && w.mist) || null; }
export const mistCount = (s) => { const r = mistRec(s); return r ? r.length : 0; };
/** Mist value 0-255 at voxel i. */
export function mistAt(s, i) {
  const r = mistRec(s);
  if (!r || !r.length) return 0;
  const k = findKey(r, i);
  return k >= 0 ? r[k][1] : 0;
}

// ---- fountains (runtime cache; nothing saved) -------------------------------------------------------------------------
const FOUNT = new WeakMap();   // s -> { len, dirty, list: [b] }
export function markFountainsDirty(s) { const c = FOUNT.get(s); if (c) c.dirty = true; }
function fountains(s) {
  let c = FOUNT.get(s);
  if (c && !c.dirty && c.len === s.bld.length) return c.list;
  const list = [];
  for (const b of s.bld) if (b && FOUNTAINS.has(b.def)) list.push(b);
  c = { len: s.bld.length, dirty: false, list };
  FOUNT.set(s, c);
  return list;
}
const wetVox = (fl, i) => i >= 0 && i < N && (fl[i] & FL.DEPTH) !== 0 && (fl[i] & FL.EMBER) === 0;
/** A finished fountain runs when water stands in its footprint (a pump pouring in, a channel) or right under it. */
export function fountainRunning(s, b) {
  if (!isFountain(b) || !s.L.fluid) return false;
  const fl = s.L.fluid;
  for (const i of footprint(s, b)) if (wetVox(fl, i) || wetVox(fl, i - PLANE)) return true;
  return false;
}

// ---- the step ------------------------------------------------------------------------------------------------------------
/** Stamp a square of radius R round voxel c into map m (value strength - d x strength / (R + 1)), max-merged. */
function stamp(s, m, c, strength, R) {
  const z0 = ((c / PLANE) | 0) * PLANE, p = c - z0, cx = p % W, cy = (p / W) | 0, step = Math.floor(strength / (R + 1));
  for (let dy = -R; dy <= R; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= W) continue;
      const i = z0 + y * W + x;
      const d = Math.max(Math.abs(dx), Math.abs(dy)), v = Math.min(255, strength - d * step);
      if (v <= 0) continue;
      const old = m.get(i);
      if (old === undefined) { if (m.size >= MIST.max || fluidBlocked(s, i)) continue; m.set(i, v); }
      else if (v > old) m.set(i, v);
    }
  }
}

/** One mist step (see the header). Returns the number of mist voxels after it. */
export function mistStep(s) {
  if (!MIST_ON || D <= 1 || !s.L.fluid) return 0;
  const w = worldRec(s);
  const old = (w && w.mist) || null;
  const fr = fluidRec(s), act = fr ? fr.act : null;
  const fl = fountains(s);
  if (!old && !fl.length) {                                  // nothing can make mist unless something falls: no record
    let any = false;
    if (act) for (let k = 0; k < act.length && !any; k++) any = fallsAt(s, act[k]);
    if (!any) return 0;
  }
  const m = new Map();
  if (old) for (const [i, v] of old) { const n = v - MIST.decay; if (n > 0) m.set(i, n); }
  if (act) for (const i of act) {
    if (!fallsAt(s, i)) continue;
    const dep = s.L.fluid[i] & FL.DEPTH;
    stamp(s, m, i, Math.floor((MIST.fall * Math.max(3, dep)) / 7), MIST.fallR);
    const b = i - PLANE;
    if (b >= 0 && !fallsAt(s, b) && !fluidBlocked(s, b) && !holeBelow(s, b)) stamp(s, m, b, MIST.land, MIST.landR);
  }
  for (const b of fl) {
    if (!fountainRunning(s, b)) continue;
    const ft = footprint(s, b);
    const [st, R] = STRENGTH[b.def];
    stamp(s, m, ft[ft.length >> 1] ?? ft[0], st, R);
  }
  if (!m.size) { if (old) delete ensureWorld(s).mist; return 0; }
  const keys = [...m.keys()].sort((a, b) => a - b);
  ensureWorld(s).mist = keys.map((i) => [i, m.get(i)]);
  douse(s, m);
  if (s.tick % MIST.thinkEvery === 0) feel(s, m);
  return keys.length;
}
/** The voxel below b's has no floor either (water landing on b falls on): b is not a landing. */
const holeBelow = (s, b) => fallsAt(s, b);

/** Mist on burning voxels slows and puts out the flames. */
function douse(s, m) {
  const w = s.colony.world;
  if (!w || !w.fire || !w.fire.length) return;
  const hit = [];
  for (const e of w.fire) { const v = m.get(e[0]); if (v !== undefined && v >= MIST.douse) hit.push(e[0], v); }
  for (let k = 0; k < hit.length; k += 2) extinguish(s, hit[k], hit[k + 1] >= MIST.drown ? 1 << 20 : hit[k + 1] >> 1);
}
/** Colonists standing in mist feel it. */
function feel(s, m) {
  for (const c of s.col) {
    if (!c || (c.hp && c.hp.dead)) continue;
    const x = Math.floor(c.x / TILE), y = Math.floor(c.y / TILE);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const v = m.get((c.z | 0) * PLANE + y * W + x);
    if (v === undefined || v < MIST.feel) continue;
    addThought(s, c, canSwim(c) ? 'mist_cool_river' : 'mist_cool');
  }
}

export function mistSystem(s) { if (s.tick % MIST.every === 0) mistStep(s); }

export function installMist() {
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'mist')) registerSystem('mechanisms', 'mist', mistSystem, 22);
  if (!BUS.built.some((f) => f.mistHook)) { const f = (s) => markFountainsDirty(s); f.mistHook = 1; BUS.built.push(f); }
  if (!BUS.removed.some((f) => f.mistHook)) { const f = (s) => markFountainsDirty(s); f.mistHook = 1; BUS.removed.push(f); }
}
