// What is over a tile, and whether it can be opened to the sky (v0.12.1). Pure reads and one saved list; the command, the
// digging and the marks are js/game/work/roofing.js, the Roofs view is js/ui/overlays.js, the tool is js/ui/roofui.js.
//
//   roofKind(s, i)    RK of floor voxel i: OPEN sky, a BUILT roof (rooms.js puts those over walled rooms), ROCK that can be
//                     dug away from below (only hill over it, at most ROOF_MAX layers), or what cannot be opened from here
//                     and why: another LEVEL of floors, a WAY up (a ramp or stairs: take those out first), a BUILDING, WATER in
//                     or beside the rock, or too much rock (DEEP).
//                     NONE for a voxel without a floor to stand on, and for walls and doors.
//   roofLayers(s, i)  the voxels over i that go when it is dug open, the lowest first.
//   keptOpen(s, i)    the player opened this tile: rooms.js autoRoof leaves it to the sky.
//
// Saved: s.colony.openSky, ascending voxels, only while there are some (a hold that never opens a roof saves and hashes as
// before). A tile is kept when it lies in a room; a roof left over open ground is just taken off.

import { W, H, D, PLANE, N, TER, TER_FLOOR, TER_MINEABLE, TER_WATER, ROOF } from '../core/grid.js';
import { TER_SKY } from './vertical.js';
import { FL, WALK_DOOR, isOpaque } from './pass.js';

/** Layers of rock over a room that can be dug away from inside it. */
export const ROOF_MAX = 6;
export const RK = Object.freeze({ NONE: 0, OPEN: 1, BUILT: 2, ROCK: 3, LEVEL: 4, BUILDING: 5, WATER: 6, DEEP: 7, WAY: 8 });
/** The kinds that cannot be opened from below, as the words the command and the texts use. */
export const RK_WHY = Object.freeze({ [RK.LEVEL]: 'level', [RK.BUILDING]: 'building', [RK.WATER]: 'water', [RK.DEEP]: 'deep', [RK.WAY]: 'way' });

const wet = (s, j) => TER_WATER[s.L.terrain[j]] === 1 || s.L.terrain[j] === TER.LAVA || !!(s.L.fluid && (s.L.fluid[j] & FL.DEPTH));
/** Water in voxel j or right beside it on its level. */
function wetAround(s, j) {
  if (wet(s, j)) return true;
  const p = j % PLANE, x = p % W, y = (p / W) | 0;
  return (x > 0 && wet(s, j - 1)) || (x < W - 1 && wet(s, j + 1)) || (y > 0 && wet(s, j - W)) || (y < H - 1 && wet(s, j + W));
}
/** A wall or a door stands on i (a roof over it is part of the wall). */
export const roofWall = (s, i) => isOpaque(s, i) || s.rt.walkCost[i] === WALK_DOOR;

/** RK of what lies over voxel i; with `into`, the layers a digger takes away are pushed onto it, the lowest first. */
export function roofKind(s, i, into = null) {
  const L = s.L, ter = L.terrain, t = ter[i];
  if (TER_FLOOR[t] !== 1 || t === TER.RAMP_TOP || roofWall(s, i)) return RK.NONE;
  const own = L.roof[i];
  if (D === 1) return own === ROOF.OPEN ? RK.OPEN : own === ROOF.BUILT ? RK.BUILT : RK.DEEP;
  let n = 0, floor = false;
  for (let j = i + PLANE; j < N; j += PLANE) {
    if (s.rt.occ[j] >= 0 || L.floor[j] || L.roof[j] === ROOF.BUILT) return RK.BUILDING;
    const u = ter[j];
    if (u === TER.RAMP_TOP) return RK.WAY;
    if (TER_SKY[u] === 1) { if (wet(s, j)) return RK.WATER; continue; }   // open air
    if (floor) return RK.LEVEL;                                          // a floor with something over it: a level, not a hilltop
    if (wetAround(s, j)) return RK.WATER;
    if (TER_MINEABLE[u] !== 1) {
      if (u >= TER.STAIR_U && u <= TER.RAMP_TOP) return RK.WAY;
      if (TER_FLOOR[u] !== 1) return RK.LEVEL;
      floor = true;
    }
    if (++n > ROOF_MAX) return RK.DEEP;
    if (into) into.push(j);
  }
  return n ? RK.ROCK : own === ROOF.BUILT ? RK.BUILT : RK.OPEN;
}
/** The voxels over i that go when its roof is dug open, the lowest first; null when it is not rock that can be. */
export function roofLayers(s, i) { const out = []; return roofKind(s, i, out) === RK.ROCK ? out : null; }

// ---- The tiles kept open ------------------------------------------------------------------------------------------
const find = (a, i) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < i) lo = m + 1; else hi = m; } return lo; };
export const openList = (s) => (s.colony && s.colony.openSky) || null;
export function keptOpen(s, i) { const a = openList(s); return !!a && a[find(a, i)] === i; }
/** Keep voxel i open to the sky, or let it be roofed again. Returns true on a change. */
export function keepOpen(s, i, on = true) {
  let a = openList(s);
  if (!a) { if (!on) return false; a = s.colony.openSky = []; }
  const k = find(a, i), had = a[k] === i;
  if (had === on) { if (!a.length) delete s.colony.openSky; return false; }
  a.splice(k, on ? 0 : 1, ...(on ? [i] : []));
  if (!a.length) delete s.colony.openSky;
  return true;
}
