// Hold verb: The light network and Vigils (EMBERCROWN-FORTRESS.md 1.2, 3.10). Owner K.
// Once a charter's signature mechanic; since Stage 2.9 every hold has it, and renown only changes how
// often its visitors come. Stage 0 skeleton.
// Lumen Conduits link lamps into a network that shares fuel; a Lore 8+ colonist leads a Vigil at a
// Warding Circle for one night of +1 light everywhere.
// Commands it will apply: vigil.
//
// ---- v0.8 LIT: wall-mounted lights (the sim side; js/game/tools/wallmount.js places them) ----
// A wall light (a structure row with `mount: 'wall'`, js/data/lights2.js) is a building record on the WALL voxel
// (b.x, b.y, b.z) whose b.rot names the face it hangs on: the open neighbour in grid.js DX8/DY8 order 0 north, 1 east,
// 2 south, 3 west. It has no footprint (pass.js setStructureInfo below): it takes no tile in rt.occ, so the wall keeps
// its own record there and the floor in front stays free; it blocks, supports and shades nothing. light.js floods its
// light from the face voxel, so only the open side is lit.
//   Building: the Build work type's 'wallmount' giver fetches each material to the face voxel (toil 'wmDeliver', the
//   same need / got records as any frame), then works buildWork(b) there and finishes it (construct.js
//   completeBuilding: BUS.built, the 'built' event). A wall light marked for deconstruction is taken down from the
//   face voxel and drops construct.js refundOf (as any deconstruction).
//   The wall: every tick the 'wallmount' system (slot 'jobs', after the toils) checks each wall light's wall (natural
//   rock, or a finished wall building); when it is mined, taken down or broken the light comes off and drops its
//   materials (the full cost of a finished light; what was delivered to an unfinished one) on its face voxel.
// None of this runs a step for a hold without a wall light (no record, no candidate, no write), so hashes hold.

import { W, H, N, TER, DX8, DY8, idx, tx, ty, tz } from '../../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../../core/bus.js';
import { bldById } from '../../core/state.js';
import { def, structDef, hasFlag, sizeOf } from '../../core/content.js';
import { removeBuilding, needOf } from '../../core/apply.js';
import { setStructureInfo, isOpaque } from '../../world/pass.js';
import { NEXT, END, T, makeJob, registerToil, registerEffect, keyBld, keyItem, keyId, myClaim } from '../../work/jobs.js';
import { candidates as itemCandidates, freeCount, carried, spawn } from '../../work/items.js';
import { release, colTile } from '../../work/reserve.js';
import { openTarget, standSpot, reachableFrom, distTo } from '../../work/windex.js';
import { needFilter, fitsNeed, remaining, openNeeds, supplied, buildWork, completeBuilding, refundOf, capUnits } from '../../work/construct.js';
import { installWallMountCmd } from '../../tools/wallmount.js';
import { isMountDef, mountFace } from '../../world/light.js';

export const VERB = Object.freeze({
  id: 'lightnet',
  /** Per-tick work (slot 'colony', through verbs/index.js). */
  tick: () => {},
});

// ---- v0.8 LIT ----------------------------------------------------------------------------------------------
export { isMountDef, mountFace };
/** Is b a wall-mounted light? */
export const isMount = (b) => !!b && isMountDef(structDef(b.def));
/** The wall voxel of a wall light. */
export const mountWall = (b) => idx(b.x, b.y, b.z | 0);
/**
 * Is voxel i a wall a light can hang on: natural rock (TER.ROCK, ore included), or a finished wall building (not a
 * door, not a blueprint)?
 */
export function isWallVoxel(s, i) {
  if (i < 0 || i >= N) return false;
  if (s.L.terrain[i] === TER.ROCK) return true;
  const id = s.rt.occ ? s.rt.occ[i] : -1;
  const o = id >= 0 ? s.bld[id] : null;
  if (!o || o.st !== 'done') return false;
  const d = structDef(o.def);
  return !!d && hasFlag(d, 'wall') && !hasFlag(d, 'door');
}

/** pass.js footprint with wall lights taking none (every other building: exactly pass.js defaultFootprint). */
function footprintLit2(s, b) {
  const d = structDef(b.def);
  const z = b.z | 0;
  if (d && d.mount === 'wall') return [];
  if (!d || !d.size || (d.size[0] === 1 && d.size[1] === 1)) return [idx(b.x, b.y, z)];
  const [w, h] = sizeOf(d, b.rot | 0), out = [];
  for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) if (x >= 0 && y >= 0 && x < W && y < H) out.push(idx(x, y, z));
  return out;
}

/** Wall lights of s in id order that want a hand (unfinished, or marked for deconstruction): one scan per tick. */
let memo = { s: null, tick: -1, ids: [] };
function pending(s) {
  if (memo.s === s && memo.tick === s.tick) return memo.ids;
  const ids = [];
  for (const b of s.bld) if (b && (b.st !== 'done' || b.dcon) && isMount(b)) ids.push(b.id);
  memo = { s, tick: s.tick, ids };
  return ids;
}
/** Forget the scan (a command or a test placed one mid-tick). */
export function wallMountTouched() { memo = { s: null, tick: -1, ids: [] }; }

const target = (s, col, b) => {
  if (!b || !isMount(b) || (b.st === 'done' && !b.dcon)) return null;
  if (!openTarget(s, col, keyBld(b.id))) return null;
  const f = mountFace(b);
  // v0.9.7: a door on the face is a way in, not a wall (a closed door is opaque, and lights facing one were never built)
  const fo = f >= 0 && s.rt.occ ? s.rt.occ[f] : -1, fd = fo >= 0 && s.bld[fo] ? structDef(s.bld[fo].def) : null;
  if (f < 0 || (isOpaque(s, f) && !(fd && hasFlag(fd, 'door')))) return null;
  const st = standSpot(s, col, [f], { onTarget: true });
  return st.i < 0 ? null : { key: keyBld(b.id), id: b.id, stand: st.i, d: st.d, plan: null };
};

/** The delivery for wall light b: the nearest free stack of its first open need that has one, carried to the face voxel. */
function deliverJob(s, col, b, stand) {
  const from = colTile(col);
  for (const key of openNeeds(b)) {
    const f = needFilter(key, b);
    const src = itemCandidates(s, { ...f, holder: col.id, minN: 1 }, from, (i) => reachableFrom(s, col, i));
    let it = null, bd = Infinity;
    for (const c of src) { const d = distTo(s, col, idx(c.x, c.y, c.z | 0)); if (d < bd) { bd = d; it = c; } }
    if (!it) continue;
    const n = Math.min(remaining(b, key), capUnits(col, it.k), freeCount(s, it.id, col.id));
    if (n <= 0) continue;
    const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n), T.carry(stand), { t: 'wmDeliver', b: b.id, n }];
    return { job: makeJob('wallmount', keyBld(b.id), toils), claims: [[keyItem(it.id), n], [keyBld(b.id), 0]] };
  }
  return null;
}
/** The job for wall light b from stand voxel `stand`: take it down, finish it, or bring a material. */
function mountJob(s, col, b, stand) {
  if (b.st === 'done' && b.dcon) {
    const n = Math.max(1, Math.floor(buildWork(b) / 200));
    return { job: makeJob('wallmount', keyBld(b.id), [T.goto(stand), T.work(n, { sk: 'construction', fx: 'wmTake', key: keyBld(b.id) })]), claims: [[keyBld(b.id), 0]] };
  }
  if (supplied(b)) {
    const n = Math.max(1, Math.floor(buildWork(b) / 100));
    return { job: makeJob('wallmount', keyBld(b.id), [T.goto(stand), T.work(n, { sk: 'construction', fx: 'wmBuild', key: keyBld(b.id) })]), claims: [[keyBld(b.id), 0]] };
  }
  return deliverJob(s, col, b, stand);
}

export const WALLMOUNT_GIVER = Object.freeze({
  id: 'wallmount', work: 'build', order: 1,
  board: (s) => pending(s).length > 0,
  candidates(s, col, k) {
    const out = [];
    for (const id of pending(s)) { const t = target(s, col, bldById(s, id)); if (t && t.d !== Infinity) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out.slice(0, k);
  },
  valid(s, col, t) {
    const b = bldById(s, t.id);
    if (!target(s, col, b)) return false;
    t.plan = mountJob(s, col, b, t.stand);
    return !!t.plan;
  },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { if (!tg || tg.kind !== 'bld') return null; return target(s, col, bldById(s, tg.id)); },
});

const atFace = (s, col, b) => { const f = mountFace(b), c = colTile(col); return f >= 0 && tz(c) === tz(f) && Math.max(Math.abs(tx(c) - tx(f)), Math.abs(ty(c) - ty(f))) <= 1; };
function wmDeliver(s, col, job, toil) {
  const b = bldById(s, toil.b);
  if (!b || !isMount(b) || b.st === 'done') return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  const c = carried(col);
  if (!c) return NEXT;
  if (!atFace(s, col, b)) return 'notThere';
  let n = Math.min(c.n, toil.n);
  for (const key of openNeeds(b)) {
    if (n <= 0) break;
    if (!fitsNeed(key, c.k, c.m, b)) continue;
    const amt = Math.min(n, remaining(b, key));
    if (amt <= 0) continue;
    c.n -= amt; n -= amt;
    b.got[c.k] = (b.got[c.k] | 0) + amt;
    if (!b.mat && c.m) b.mat = c.m;
    if (b.st === 'bp') b.st = 'frame';
  }
  if (c.n <= 0) job.carry = null;
  return NEXT;
}
function wmBuild(s, col, job) {
  const b = bldById(s, keyId(job.target));
  if (!b || !isMount(b) || b.st === 'done') return END.TARGET_GONE;
  if (!supplied(b)) return 'needsMaterials';
  release(s, col, keyBld(b.id));
  completeBuilding(s, b, col);
  wallMountTouched();
  return undefined;
}
function wmTake(s, col, job) {
  const b = bldById(s, keyId(job.target));
  if (!b || !isMount(b) || b.st !== 'done' || !b.dcon) return END.TARGET_GONE;
  release(s, col, keyBld(b.id));
  takeDown(s, b, refundOf(b));
  return undefined;
}

/** Where a wall light's things fall: its face voxel, or the wall voxel when that is open now (mined). */
function dropAt(s, b) {
  const f = mountFace(b);
  if (f >= 0 && !isOpaque(s, f)) return f;
  const w = mountWall(b);
  return isOpaque(s, w) ? (f >= 0 ? f : w) : w;
}
/** Remove wall light b and drop `back` ([[kind, mat, q, n]]) where it hung. */
function takeDown(s, b, back) {
  const at = dropAt(s, b);
  b.got = {};   // what an unfinished one held is in `back`; removeBuilding would drop it inside the wall
  removeBuilding(s, b);
  for (const [k, m, q, n] of back) if (n > 0 && def('item', k)) spawn(s, k, m, q, n, tx(at), ty(at), { z: tz(at) });
  wallMountTouched();
}
/** The full cost of a finished wall light as items ([[kind, mat, q, n]]); an unfinished one: what was delivered. */
export function mountMaterials(b) {
  if (b.st !== 'done') return Object.keys(b.got || {}).sort().map((k) => [k, b.mat || null, 0, b.got[k] | 0]);
  const d = structDef(b.def), cost = needOf(d, b.mat), out = [];
  for (const key of Object.keys(cost).sort()) {
    let k = key, m = b.mat || null;
    if (key.includes(':')) [k, m] = key.split(':');
    if (!def('item', k)) continue;
    out.push([k, m, 0, cost[key] | 0]);
  }
  return out;
}
/** The 'wallmount' tick system: a wall light whose wall is gone comes off and drops its materials. */
export function wallMountSystem(s) {
  let gone = null;
  for (const b of s.bld) if (b && isMount(b) && !isWallVoxel(s, mountWall(b))) (gone || (gone = [])).push(b);
  if (gone) for (const b of gone) takeDown(s, b, mountMaterials(b));
}

let installed = false;
/** Install the wall-light sim (idempotent): the footprint rule, the giver, its toils, the wall check and the command. */
export function installLights2({ giver = true } = {}) {
  setStructureInfo({ footprint: footprintLit2 });
  if (giver && !BUS.workGivers.includes(WALLMOUNT_GIVER)) BUS.workGivers.push(WALLMOUNT_GIVER);
  if (!tickSystems().some((x) => x.slot === 'jobs' && x.name === 'wallmount')) registerSystem('jobs', 'wallmount', wallMountSystem);
  installWallMountCmd();
  if (installed) return;
  installed = true;
  registerToil('wmDeliver', wmDeliver);
  registerEffect('wmBuild', wmBuild);
  registerEffect('wmTake', wmTake);
}
