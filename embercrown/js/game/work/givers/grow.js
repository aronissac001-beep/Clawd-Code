// The Grow work giver (doc 5.1, 6.5; owner E; Stage 1b). Targets: tiles of grow zones (idx.plants,
// by cluster, nearest-first) that need work now, and Harvest designations (wild berry bushes).
//   harvest  a ripe crop or bush on the tile (B's isRipe): the grower stands on it, works
//            harvestWork minutes (Growing), B's harvestPlant pulls a crop (the tile is free to sow
//            again) or resets a bush, and the yield drops on the tile (haulers store it).
//   sow      an empty tile where the zone's crop can be sown now (B's canSow: fertile, open sky,
//            warm enough, nothing on it): sowWork minutes, then B's sowPlant. A zone with no crop
//            set grows hearthroot.
// Effects go through B's plants API and E's item API (C5, C6).

import { idx, tx, ty, inB, DESIG } from '../../core/grid.js';
import { TICKS_PER_MIN } from '../../core/time.js';
import { plantCode } from '../../world/defs.js';
import { harvestMore } from '../../people/effects.js';   // v0.11.2
import { isRipe, harvestPlant, harvestWork, canSow, sowPlant, sowWork } from '../../world/plants.js';
import { T, makeJob, registerEffect, keyTile, keyId } from '../jobs.js';
import { spawn, spawnAt } from '../items.js';
import { def } from '../../core/content.js';
import { emit } from '../../core/events.js';
import { collect, standSpot, openTarget, clearDesig, postedIn } from '../windex.js';

export const DEFAULT_CROP = 'hearthroot';
const zoneOf = (s, i) => { const id = s.L.zone[i]; if (!id) return null; for (const z of s.zones) if (z.id === id) return z; return null; };
/** The plant code a grow zone tile should hold (its zone's crop, default hearthroot), or 0. */
export function cropCode(s, i) {
  const z = zoneOf(s, i);
  if (!z || z.type !== 'grow') return 0;
  return plantCode(z.crop || DEFAULT_CROP);
}
/** What tile i of a grow zone needs now: 'harvest', 'sow' or null. */
export function growNeed(s, i) {
  if (s.L.desig[i] & DESIG.FORBID) return null;
  if (s.L.plant[i]) return isRipe(s, i) ? 'harvest' : null;
  const code = cropCode(s, i);
  return code && canSow(s, i, code) === null ? 'sow' : null;
}
/** growNeed with the crop of each zone looked up once per scan (`crops`: zone id -> plant code; PERF2: the zones
 *  do not change during one giver's scan, and each tile's zone was found by a walk over s.zones). */
function growNeedIn(s, i, crops) {
  if (s.L.desig[i] & DESIG.FORBID) return null;
  if (s.L.plant[i]) return isRipe(s, i) ? 'harvest' : null;
  const id = s.L.zone[i];
  let code = id ? crops.get(id) : 0;
  if (code === undefined) { code = cropCode(s, i); crops.set(id, code); }
  return code && canSow(s, i, code) === null ? 'sow' : null;
}
const target = (s, col, i, what) => {
  if (!what || !openTarget(s, col, keyTile(i))) return null;
  const st = standSpot(s, col, [i], { onTarget: true });
  return st.i < 0 ? null : { key: keyTile(i), i, stand: st.i, d: st.d, what };
};
function growJob(s, col, t) {
  const key = keyTile(t.i);
  let n = Math.max(1, t.what === 'sow' ? sowWork(s, t.i) : harvestWork(s, t.i)) * TICKS_PER_MIN;
  if (t.what === 'sow' && farm2On() && ploughOf(s, s.L.zone[t.i])) n = Math.max(1, Math.floor((n * 100) / FARM2.oxSowPct));   // v0.8 FARM: a plough ox
  return { job: makeJob(t.what === 'sow' ? 'sow' : 'harvest', key, [T.goto(t.stand), T.work(n, { sk: 'growing', fx: t.what, key })], t.what === 'sow' ? { crop: cropCode(s, t.i) } : {}), claims: [[key, 0]] };
}

export const GROW_GIVER = Object.freeze({
  id: 'grow', work: 'grow', order: 0,
  board: (s) => postedIn(s.rt.idx.plants) > 0,   // the job board (City C2.2): no grow zone tile, no scan
  candidates(s, col, k) { const p = s.rt.idx.plants, crops = new Map(); return collect(s, col, p, (i) => target(s, col, i, growNeedIn(s, i, crops)), k); },
  valid(s, col, t) { return !!target(s, col, t.i, growNeed(s, t.i)) && growNeed(s, t.i) === t.what; },
  make(s, col, t) { return growJob(s, col, t); },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { if (!tg || tg.x === undefined || !inB(tg.x, tg.y)) return null; const i = idx(tg.x, tg.y, tg.z | 0); return target(s, col, i, growNeed(s, i) || (wildRipe(s, i) ? 'harvest' : null)); },
});

/** A designated wild plant that is ripe (the Harvest designation, any tile). */
const wildRipe = (s, i) => !!(s.L.desig[i] & DESIG.HARVEST) && !(s.L.desig[i] & DESIG.FORBID) && isRipe(s, i);
/** Harvest designations (wild berries): the Grow work type, after the zones. */
export const HARVEST_GIVER = Object.freeze({
  id: 'harvest', work: 'grow', order: 10,
  board: (s) => postedIn(s.rt.idx.desig.harvest) > 0,
  candidates(s, col, k) { const d = s.rt.idx.desig.harvest; return collect(s, col, d, (i) => (wildRipe(s, i) ? target(s, col, i, 'harvest') : null), k); },
  valid(s, col, t) { return wildRipe(s, t.i) && !!target(s, col, t.i, 'harvest'); },
  make(s, col, t) { return growJob(s, col, t); },
  keyOf: (t) => t.key,
});

registerEffect('harvest', (s, col, job) => {
  const i = keyId(job.target);
  const y = harvestPlant(s, i);
  if (y && farm2On() && s.L.zone[i] && cropCode(s, i)) y.n = farmHarvest(s, i, y.n);   // v0.8 FARM: fertility and irrigation
  if (s.L.desig[i] & DESIG.HARVEST) clearDesig(s, i, DESIG.HARVEST);
  if (y && y.n > 0) y.n = talentMore(s, col, y.n, 'graft', TALENT.cropPct);   // v0.11.2
  if (y && y.n > 0) y.n = harvestMore(s, col, i, y.item, y.n);   // v0.11.2: a green thumb, a compost heap, a mushroom bed
  if (y && y.n > 0 && def('item', y.item)) {
    spawnAt(s, y.item, null, 0, y.n, i);
    emit(s, 'harvested', { colId: col.id, k: y.item, n: y.n });   // C8: K's ledger and deeds, the grower's deed (3.1 Graft-hand)
  }
  return undefined;
});
registerEffect('sow', (s, col, job) => {
  const i = keyId(job.target);
  const code = job.crop || cropCode(s, i);
  if (code) sowPlant(s, i, code);   // the tile may have changed since: sowPlant checks canSow again
  return undefined;
});

export const GIVER = GROW_GIVER;

// ---- v0.8 FARM (animals and farming; FARM2, docs/FEATURES-v08.md F5) ------------------------------------------
// The fertilise job (Grow work, after the zones): a grow zone whose fertility is at or under fertMax - fertAdd wants
// fertiliser; a grower fetches what it wants (one unit per fertAdd short of fertMax) from the nearest free stack, carries
// it to the zone's first tile and spreads it (world/plants.js fertilise). The zone key (its first tile) is claimed so
// one grower goes at a time. Off (no board) while FARM2 is off. A zone with a plough ox (animals/roles.js) sows faster.
import { farm2On, farmHarvest, fertilise, fertWanted, growTilesOf } from '../../world/plants.js';
import { ploughOf } from '../../animals/roles.js';
import { FARM2 } from '../../../data/farm2.js';
import { NEXT, registerToil, keyItem, WORK } from '../jobs.js';
import { candidates as itemCandidates, anyCandidate, freeCount, carried } from '../items.js';
import { colTile } from '../reserve.js';
import { reachableFrom, distTo } from '../windex.js';
import { capUnits } from '../construct.js';
import { talentMore } from '../../people/talents.js';   // v0.11.2
import { TALENT } from '../../../data/talents.js';

const FERT = 'fertiliser';
const fertZones = (s) => s.zones.filter((z) => z.type === 'grow' && fertWanted(s, z.id) > 0);
const fertTarget = (s, col, z) => {
  if (!z || z.type !== 'grow' || !fertWanted(s, z.id)) return null;
  const tiles = growTilesOf(s, z.id);
  if (!tiles.length) return null;
  const key = keyTile(tiles[0]);
  if (!openTarget(s, col, key)) return null;
  const st = standSpot(s, col, [tiles[0]], { onTarget: true });
  return st.i < 0 ? null : { key, zid: z.id, i: tiles[0], stand: st.i, d: st.d, plan: null };
};
function fertJob(s, col, t) {
  const want = fertWanted(s, t.zid);
  if (!want) return null;
  const src = itemCandidates(s, { k: FERT, holder: col.id, minN: 1 }, colTile(col), (i) => reachableFrom(s, col, i), WORK.candidatesK);
  let it = null, bd = Infinity;
  for (const c of src) { const d = distTo(s, col, idx(c.x, c.y, c.z | 0)); if (d < bd) { bd = d; it = c; } }
  if (!it) return null;
  const n = Math.min(want, capUnits(col, it.k), freeCount(s, it.id, col.id));
  if (n <= 0) return null;
  const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n), T.carry(t.stand), { t: 'fertilise', z: t.zid }];
  return { job: makeJob('fertilise', t.key, toils), claims: [[keyItem(it.id), n], [t.key, 0]] };
}
export const FERT_GIVER = Object.freeze({
  id: 'fertilise', work: 'grow', order: 5,
  board: (s) => farm2On() && s.zones.some((z) => z.type === 'grow') && fertZones(s).length > 0,
  candidates(s, col, k) {
    const out = [];
    if (!farm2On() || !anyCandidate(s, { k: FERT, holder: col.id, minN: 1 }, (i) => reachableFrom(s, col, i))) return out;
    for (const z of fertZones(s)) { const t = fertTarget(s, col, z); if (t && t.d !== Infinity) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.zid - q.zid);
    return out.slice(0, k);
  },
  valid(s, col, t) {
    if (!farm2On()) return false;
    const z = s.zones.find((x) => x.id === t.zid);
    if (!fertTarget(s, col, z)) return false;
    t.plan = fertJob(s, col, t);
    return !!t.plan;
  },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
});
registerToil('fertilise', (s, col, job, toil) => {
  const c = carried(col);
  if (!c || c.k !== FERT) return NEXT;
  const used = fertilise(s, toil.z, c.n);
  c.n -= used;
  if (c.n <= 0) job.carry = null;
  return NEXT;
});
