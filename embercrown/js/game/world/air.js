// The air at a voxel in the simple 0-255 shape of the first air sim (owner B; EMBERCROWN-WORLD.md 6.3). Since v0.10.2 the one
// gas model runs the air (gas.js: rooms, caverns and the sky, moving by pressure); this module keeps the reads that health,
// incidents, the lights and the overlays ask, and answers them from it.
//
//   airAt(s, i)     [smoke, foul, firedamp] at voxel i, 0-255 each: smoke 60 smoky and 150 choking, foul 60 stale, 96 bad and
//                   160 choking, firedamp past 128 goes off at a flame
//   smokeAt, foulAt, gasAt     one of them       worstAt(s, i)   the worst and which one
//   airOf(s)        the whole hold by cell of 16 x 16 tiles (grid.clusterOf), each cell the worst of the spaces in it, or null
//                   with no record: { v: 1, smoke, foul, gas: Uint8Array(cells), pk: [[voxel, until]] }. Read only
//   onBlast(fn)     fn(s, { i, cell, gas, node }) when firedamp goes off. Returns an unsubscribe
//
// A save from before v0.10.2 carries s.rt.air in the airOf shape (v 1). gas.js convert turns it into amounts on the hold's first
// step; until then (the title's preview, the page before its first tick) these reads answer from it as it lies.

import { W, H, D, PLANE, CW, CH } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { gasRec, gasSystem, installGas, oldAirAt, oldAirView, onGasBlast } from './gas.js';
import { installAtmos2 } from './atmos2.js';

export const AIR_V = 1;
export const AIR = Object.freeze({ levels: Object.freeze({ bad: 96, worse: 160, warn: 64, blast: 128 }) });

export const airCells = () => CW * CH * D;
/** An empty record in the old shape (tests of an old save's first step). */
export function newAir() {
  const C = airCells();
  return { v: AIR_V, smoke: new Uint8Array(C), foul: new Uint8Array(C), gas: new Uint8Array(C), pk: [], vent: new Uint8Array(C), acc: new Uint8Array(C) };
}
export const airOf = (s) => (gasRec(s) ? oldAirView(s) : s && s.rt && s.rt.air && s.rt.air.v === AIR_V ? s.rt.air : null);
/** The cell of voxel i (the cluster index). */
export const cellOf = (i) => { const z = (i / PLANE) | 0, r = i - z * PLANE; return (z * CH + (((r / W) | 0) >> 4)) * CW + ((r % W) >> 4); };
const NONE = Object.freeze({ smoke: 0, foul: 0, gas: 0 });
function read(s, i) {
  if (gasRec(s)) return oldAirAt(s, i);
  const a = airOf(s);
  if (!a) return NONE;
  const c = cellOf(i);
  return { smoke: a.smoke[c], foul: a.foul[c], gas: a.gas[c] };
}
export function airAt(s, i) { const o = read(s, i); return [o.smoke, o.foul, o.gas]; }
export const smokeAt = (s, i) => read(s, i).smoke;
export const foulAt = (s, i) => read(s, i).foul;
export const gasAt = (s, i) => read(s, i).gas;
/** The worst value at voxel i and which one ('smoke' | 'foul' | 'gas'). */
export function worstAt(s, i) {
  const [sm, fo, ga] = airAt(s, i);
  return ga >= sm && ga >= fo ? { k: 'gas', v: ga } : fo >= sm ? { k: 'foul', v: fo } : { k: 'smoke', v: sm };
}
export const onBlast = onGasBlast;

export function installAir() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'air')) registerSystem('weather', 'air', gasSystem, 10);
  installAtmos2();
  installGas();
}
