// Rich veins (docs/FEATURES-v08.md F3; step GEM). Owner GEM. Behind flags.js GEMS2 (setGems2 for tests).
//
// When a voxel of an ore or gem deposit is mined (js/game/work/givers/mine.js, where the yield is decided), it either
// belongs to a known rich pocket (x GEMS.richYieldPct, the row is used up) or rolls hash32(seed, voxel, 7) % 1000 <
// GEMS.richPermille (ore 6, gem 4). A hit opens a pocket of 3-6 voxels (hash32(seed, voxel, 8) picks the size): the mined
// voxel and the adjoining voxels (6 faces, outward) of the same deposit, taken in hash order (hash32(seed, j, 9), then
// voxel index): no stream draw. Every voxel of the pocket yields x3; the rest are marked known on the map (fog) and a
// letter "A rich vein of {mat}" is sent. One hash per mined voxel; no scans.
//
// Saved state (lazy: absent until the first pocket): s.colony.rich = { v: 1, p: [[voxel, deposit, left]] }, one row per
// unmined voxel of a pocket (deposit: the L.ore id; left: how many voxels of its pocket were still to come when it was
// found, for the letter and tests). A hold that never finds a pocket saves and hashes as before.
//
// Yield (GEMS2 on): a deposit with a worldgen row gives its item x its yield; a vein with no row (silver, gold, clay and
// the gems, js/data/gems.js VEIN_YIELD) gives its goods too (with GEMS2 off they give nothing, as before).

import { hash32 } from '../core/rand.js';
import { W, H, D, PLANE, TER } from '../core/grid.js';
import { GEMS2 } from '../core/flags.js';
import { GEMS, VEIN_YIELD } from '../../data/gems.js';
import { depositDef, depositName } from './defs.js';
import { setKnown } from './terrain.js';
import { def } from '../core/content.js';
import { sendLetter } from '../threat/letters.js';

let ON = GEMS2;
/** Turn rich veins on or off (tests, the debug URL). */
export function setGems2(on) { ON = !!on; }
export const gems2On = () => ON;

const seedOf = (s) => (typeof s.seed === 'number' ? s.seed >>> 0 : String(s.seed));

/** What deposit id `ore` gives per voxel: { item, mat, n, kind: 'ore' | 'gem' | 'other' } or null (nothing). */
export function veinYield(ore) {
  const dep = depositDef(ore);
  if (dep && dep.yield > 0) return { item: dep.item, mat: dep.mat || null, n: dep.yield, kind: dep.item === 'gem' ? 'gem' : dep.item === 'ore' ? 'ore' : 'other' };
  if (!ON) return null;
  const v = VEIN_YIELD[depositName(ore)];
  return v ? { item: v[0], mat: v[1], n: v[2], kind: v[0] === 'gem' ? 'gem' : v[0] === 'ore' ? 'ore' : 'other' } : null;
}

/** The record, or null (never created by a read). */
export const richRec = (s) => (s.colony && s.colony.rich) || null;
/** The pocket voxels still to mine: [[voxel, deposit, left]]. */
export const richVoxels = (s) => (richRec(s) ? richRec(s).p : []);

/** The 6 face neighbours of voxel i that are rock of deposit `ore` (in index order). */
function sameDeposit(s, i, ore) {
  const x = i % W, y = ((i % PLANE) / W) | 0, z = (i / PLANE) | 0, out = [];
  const L = s.L;
  const look = (j) => { if (L.terrain[j] === TER.ROCK && L.ore[j] === ore) out.push(j); };
  if (z > 0) look(i - PLANE);
  if (y > 0) look(i - W);
  if (x > 0) look(i - 1);
  if (x < W - 1) look(i + 1);
  if (y < H - 1) look(i + W);
  if (z < D - 1) look(i + PLANE);
  return out;
}

/** The pocket a hit at voxel i opens: i first, then up to size-1 adjoining voxels of the same deposit in hash order. */
export function pocketOf(s, i, ore) {
  const seed = seedOf(s), [lo, hi] = GEMS.pocket;
  const size = lo + (hash32(seed, i, 8) % (hi - lo + 1));
  const out = [i], seen = new Set([i]);
  let front = [i];
  while (out.length < size && front.length) {
    const next = [];
    for (const f of front) for (const j of sameDeposit(s, f, ore)) if (!seen.has(j)) { seen.add(j); next.push(j); }
    next.sort((a, b) => hash32(seed, a, 9) - hash32(seed, b, 9) || a - b);
    for (const j of next) { if (out.length >= size) break; out.push(j); }
    front = next.filter((j) => out.includes(j));
  }
  return out;
}

/**
 * The yield percent for mining voxel i of deposit `ore` (100, or GEMS.richYieldPct in a rich pocket). Called once per
 * mined ore or gem voxel, after B's mineTile cleared it. With GEMS2 off: always 100 and nothing is touched.
 */
export function richYieldPct(s, i, ore, kind) {
  if (!ON || !ore || (kind !== 'ore' && kind !== 'gem')) return 100;
  const rec = richRec(s);
  if (rec) {
    const k = rec.p.findIndex((r) => r[0] === i);
    if (k >= 0) { rec.p.splice(k, 1); return GEMS.richYieldPct; }
  }
  if (hash32(seedOf(s), i, GEMS.salt) % 1000 >= GEMS.richPermille[kind]) return 100;
  const pocket = pocketOf(s, i, ore);
  const r = s.colony.rich || (s.colony.rich = { v: 1, p: [] });
  for (let n = 1; n < pocket.length; n++) {
    const j = pocket[n];
    r.p.push([j, ore, pocket.length - 1]);
    setKnown(s, j, true);
  }
  const name = depositName(ore), m = def('material', name);
  const mat = m ? m.name : name;
  sendLetter(s, 'minor', { title: `A rich vein of ${mat}`, text: `The miners broke into a rich pocket of ${mat}: ${pocket.length} faces that give three times the usual yield. They are marked on the map.`,
    data: { k: 'richVein', i, ore, n: pocket.length } });
  return GEMS.richYieldPct;
}
