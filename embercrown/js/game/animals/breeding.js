// Breeding and animal products (doc 6.5): tame animals of a kind breed up to their pen's room when
// fed and housed; hens lay, goats give milk and sheep wool. Owner K.
//
// Daily, at midnight (breedingSystem):
//   - births: per pen and kind with at least two grown animals (age >= BREED.adultD days) that are fed
//     (outside Deepcold the pen's ground feeds them; in Deepcold a feed trough or barn stack of animal
//     goods or raw food in the pen does, one unit per animal) and the pen has room for one more: a
//     BREED.permille chance (the 'main' stream) of one newborn, tame, in the same pen. Stops at the
//     animal cap. A birth is counted in the ledger (born) and the Chronicle.
//   - products: each grown tame animal's product counters (a.st.prod, days since the last) rise by one;
//     hens lay on their own (eggs drop where they stand); milk and wool wait for a handler (the Animals
//     giver: productReady / takeProduct).
// Tuning lives here until G moves it into balance.js.

import { TICKS_PER_DAY, seasonOf } from '../core/time.js';
import { nextU32 } from '../core/rand.js';
import { W, PLANE, D } from '../core/grid.js';
import { def } from '../colony/defs.js';
import { bump } from '../colony/ledger.js';
import { addChron } from '../colony/chronicle.js';
import { spawn as spawnItem, stacksOn, consume } from '../work/items.js';
import { atCap, spawnAnimal, animTile, animVoxel, herdRec } from './spawn.js';
import { penZones, penRoom, penTiles, penBreed } from './pens.js';
import { farm2On } from '../world/plants.js';
import { FARM2, LIFE_D } from '../../data/farm2.js';

export const BREED = Object.freeze({ adultD: 3, permille: 350, deepcold: 3 });
export const grown = (a) => a.age >= BREED.adultD * TICKS_PER_DAY;
const LAY = new Set(['egg']);

/** Can the animals of a pen eat today? Outside Deepcold yes; in Deepcold if a feed stack lies in it. */
function fed(s, penId, n) {
  if (seasonOf(s.tick) !== BREED.deepcold) return true;
  let left = n;
  for (const i of penTiles(s, penId)) {
    for (const id of stacksOn(s, i).slice()) {
      const it = s.items[id];
      const d = def('item', it.k);
      if (!d || it.f || (d.cat !== 'animal' && d.cat !== 'rawfood')) continue;
      left -= consume(s, id, left);
      if (left <= 0) return true;
    }
  }
  return left <= 0;
}
/** Products of a grown tame animal that are due: [{ k, n }]. */
export function productsDue(a) {
  const d = def('animal', a.kind);
  if (!d || !d.products || !a.tame || !grown(a)) return [];
  const p = (a.st && a.st.prod) || {};
  const old = farm2On() && isOld(a);   // v0.8 FARM: an old animal gives less
  return d.products.filter((x) => (p[x.k] | 0) >= x.everyD).map((x) => ({ k: x.k, n: old ? Math.max(1, Math.floor((x.n * FARM2.oldYieldPct) / 100)) : x.n }));
}
/** A handler's product (milk, wool) is ready on this animal? */
export const productReady = (a) => productsDue(a).some((x) => !LAY.has(x.k));
/** Take the handler's products off the animal (milking, shearing): spawns them at its tile. */
export function takeProduct(s, a) {
  const due = productsDue(a).filter((x) => !LAY.has(x.k));
  const i = animTile(a);
  for (const x of due) { if (def('item', x.k)) spawnItem(s, x.k, null, 0, x.n, i % W, (i / W) | 0, D > 1 ? { z: a.z | 0 } : {}); a.st.prod[x.k] = 0; }
  return due.length;
}

/** Tick system (slot 'animals'), daily. */
export function breedingSystem(s) {
  if (s.tick % TICKS_PER_DAY !== 0) return;
  // products: counters, and hens lay
  for (const a of s.anim) {
    const d = def('animal', a.kind);
    if (!a.tame || !d || !d.products || !grown(a)) continue;
    if (!a.st) a.st = { mode: 'graze', until: 0, target: null };
    const p = a.st.prod || (a.st.prod = {});
    for (const x of d.products) {
      p[x.k] = (p[x.k] | 0) + 1;
      if (LAY.has(x.k) && p[x.k] >= x.everyD && def('item', x.k)) { const i = animTile(a); spawnItem(s, x.k, null, 0, layN(a, x.n), i % W, (i / W) | 0, D > 1 ? { z: a.z | 0 } : {}); p[x.k] = 0; }
    }
  }
  // births, pen by pen and kind by kind (pens by id, kinds in data order)
  for (const z of penZones(s).sort((p, q) => p.id - q.id)) {
    const here = s.anim.filter((a) => a.tame && a.pen === z.id);
    if (!here.length || !fed(s, z.id, here.length)) continue;
    const pb = farm2On() ? penBreed(s, z.id) : null;   // v0.8 FARM: No breeding, or the pen's cap reached
    if (pb && (!pb.breed || (pb.cap > 0 && here.length >= pb.cap))) continue;
    const kinds = [];
    for (const a of here) if (!kinds.includes(a.kind)) kinds.push(a.kind);
    kinds.sort();
    for (const k of kinds) {
      if (atCap(s)) return;
      const adults = here.filter((a) => a.kind === k && grown(a));
      if (adults.length < 2) continue;
      const room = penRoom(s, z.id), size = (def('animal', k) || {}).size | 0 || 1;
      if (room.used + size > room.cap) continue;
      if (nextU32(s, 'main') % 1000 >= BREED.permille) continue;
      const mom = adults[0], i = animVoxel(mom);
      const baby = spawnAnimal(s, k, i % W, ((i % PLANE) / W) | 0, { ...(D > 1 ? { z: (i / PLANE) | 0 } : {}), tame: true, pen: z.id, age: 0, st: { mode: 'graze', until: s.tick + 200, target: null } });
      if (!baby) continue;
      herdRec(s).born++;
      bump(s, 'born');
      addChron(s, 'animal', 'chron_born', { kind: (def('animal', k) || {}).name || k, animId: baby.id });
    }
  }
}

// ---- v0.8 FARM (animals and farming; FARM2) ----
/** Lifespan of a kind in days (js/data/farm2.js LIFE_D, else its default). */
export const lifeDays = (kind) => LIFE_D[kind] || LIFE_D.default;
/** Older than FARM2.oldPct % of its lifespan: it gives FARM2.oldYieldPct % of its products. */
export const isOld = (a) => a.age > Math.floor((lifeDays(a.kind) * TICKS_PER_DAY * FARM2.oldPct) / 100);
const layN = (a, n) => (farm2On() && isOld(a) ? Math.max(1, Math.floor((n * FARM2.oldYieldPct) / 100)) : n);
