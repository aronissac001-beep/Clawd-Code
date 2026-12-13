// v0.8 FSH: fishing (owner FSH). Every rule runs only while FISH2 is on (js/game/core/flags.js; tests and the debug URL
// ?fish2=1 force it with setFish2). With it off the `fish2` command refuses, the giver has no target and no record is
// made, so every hold plays and hashes as before.
//
// The order: `fish2 { rect, add }` marks (or clears) the fishable water tiles of the rectangle on its level as a Fishing
// spot. A tile is fishable when it is water (shallow or deep water, ice, or a cavern pool / flooded tile at least
// FISH2.fluidMin deep, never ember) and someone can stand at it (it is walkable itself: shallows, a bridge deck; or a
// 4-neighbour is). Marking measures the tile's water body once (a 4-way flood fill on its level, at most FISH2.bodyMax
// tiles) and keeps it: the body's first voxel (its key), its size and its kind (river: it reaches the map edge; sea on a
// Shorehold edge; lake or pond by size; on a cavern level pool / mere / deep by the cavern band).
//
// The giver (Cook, order 5): a fisher goes to the nearest marked tile with fish in its body and stands at its edge for
// FISH2.shiftMin minutes (toil 'fish2'). Every FISH2.tryMin minutes of work (skill and tools speed the work) is one try:
// the chance is chanceBase + chancePerSkill x Cooking (at most chanceMax, less through ice) scaled by how full the body
// is (FISH2.fullMin % .. 100 %), drawn from hash32(seed, 'fsh2', colonist, tick) (no stream draw). A catch lowers the body's stock by
// one and drops raw catch at the fisher's feet: the fish by pickSpecies (water, biome, season; hash32 of the voxel and
// tick). A body with no stock left gives nothing until it refills; while its stock is empty, living blindfish and mere
// eels within FISH2.ambientR tiles of the spot count as stock: each is one more catch (and the catch takes it).
//
// Saved state (lazy: absent until the first spot is marked):
//   s.colony.fish2 = { v: 1, t: [[voxel, key]], b: [[key, stock, cap, day, size, kind]], n: catches, sp?: [species ids caught] }
//   t sorted by voxel; b sorted by key; kind an index of js/data/fish.js WATERS; day: the day stock was last refilled to.
// Stock refills lazily (refill(): regenPct of the cap per whole day since `day`), so nothing ticks.

import { W, H, D, PLANE, TER, DX4, DY4, idx, tx, ty, tz, inB } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_MIN, dayOf, seasonOf } from '../core/time.js';
import { FISH2 as FISH2_ON } from '../core/flags.js';
import { def } from '../core/content.js';
import { T, RUN, NEXT, END, makeJob, keyTile, registerToil, myClaim, workHooks } from './jobs.js';
import { standSpot, openTarget } from './windex.js';
import { cityWorkSpeed } from './toils.js';
import { spawnAt } from './items.js';
import { colTile } from './reserve.js';
import { FL } from '../world/pass.js';
import { holdBiome } from '../world/plants.js';
import { cavernOfZ } from '../animals/caverns.js';
import { removeAnimal } from '../animals/spawn.js';
import { skillLevel } from './quality.js';
import { FISH2, WATERS, SPECIES, FALLBACK, AMBIENT } from '../../data/fish.js';
import { addChron } from '../colony/chronicle.js';
import { colArea, inArea, keyAllowed } from '../world/areas.js';   // v0.9.0 W7-SHIP: fishing spots respect allowed areas   // v0.9.0 W7-SHIP: fishing feats in the Chronicle (engravings draw on them)

let FORCE = null;
/** Is FISH2 on (the flag, or a test or debug override)? */
export const fish2On = () => (FORCE === null ? FISH2_ON : FORCE);
/** Tests and ?fish2=1: force on (true) or off (false); null follows the flag. */
export function setFish2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { const q = new URLSearchParams(location.search); if (q.get('fish2') === '1') setFish2(true); } catch (_) { /* no URL */ }
}

// ---- the record --------------------------------------------------------------------------------------------
/** The record, or null (never created by a read). */
export const fishRec = (s) => (s && s.colony && s.colony.fish2) || null;
function ensureRec(s) {
  if (!s.colony.fish2) s.colony.fish2 = { v: 1, t: [], b: [], n: 0 };
  return s.colony.fish2;
}
function lower(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] < v) lo = m + 1; else hi = m; }
  return lo;
}
/** The marked spot entry [voxel, key] at voxel i, or null. */
export function spotAt(s, i) {
  const r = fishRec(s);
  if (!r || !r.t.length) return null;
  const e = r.t[lower(r.t, i)];
  return e && e[0] === i ? e : null;
}
/** The body entry [key, stock, cap, day, size, kind] for key, or null. */
export function bodyOf(s, key) {
  const r = fishRec(s);
  if (!r) return null;
  const e = r.b[lower(r.b, key)];
  return e && e[0] === key ? e : null;
}
/** Every marked tile: [[voxel, key]] sorted by voxel. */
export const spotsOf = (s) => { const r = fishRec(s); return r ? r.t : []; };
/** Whole catches made since the first spot was marked. */
export const catchesOf = (s) => { const r = fishRec(s); return r ? r.n | 0 : 0; };

// ---- water ------------------------------------------------------------------------------------------------------
const isEmber = (s, i) => !!(s.L.fluid && (s.L.fluid[i] & FL.EMBER));
/** Is voxel i water that holds fish? ('ice' for a frozen tile, 'water' otherwise; null when not.) */
export function waterAt(s, i) {
  const t = s.L.terrain[i];
  if (t === TER.LAVA || isEmber(s, i)) return null;
  if (t === TER.SHALLOW || t === TER.DEEP) return 'water';
  if (t === TER.ICE) return 'ice';
  const f = s.L.fluid;
  if (f && (f[i] & FL.DEPTH) >= FISH2.fluidMin) return 'water';
  return null;
}
const walkable = (s, i) => { const w = s.rt.walkCost; return !!w && w[i] > 0; };
/** Can someone stand at water voxel i (on it, or on a walkable 4-neighbour)? */
export function hasEdge(s, i) {
  if (walkable(s, i)) return true;
  const x = tx(i), y = ty(i), z = tz(i);
  for (let k = 0; k < 4; k++) { const nx = x + DX4[k], ny = y + DY4[k]; if (inB(nx, ny) && walkable(s, idx(nx, ny, z))) return true; }
  return false;
}
/** Can voxel i be marked as a Fishing spot? */
export const fishFits = (s, i) => waterAt(s, i) !== null && hasEdge(s, i);

/** Measure the water body of voxel i: { key (its first voxel), size (capped), edge (reaches the map edge), seaSide }. */
export function measureBody(s, i, seen = null) {
  const z = tz(i), z0 = z * PLANE, max = FISH2.bodyMax;
  const q = [i], mark = new Set([i]);
  let key = i, edge = false;
  for (let h = 0; h < q.length && q.length < max; h++) {
    const j = q[h], x = tx(j), y = ty(j);
    if (j < key) key = j;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
    for (let k = 0; k < 4 && q.length < max; k++) {
      const nx = x + DX4[k], ny = y + DY4[k];
      if (!inB(nx, ny)) continue;
      const n = z0 + ny * W + nx;
      if (mark.has(n) || waterAt(s, n) === null) continue;
      mark.add(n); q.push(n);
    }
  }
  const out = { key, size: q.length, edge };
  if (seen) for (const j of q) seen.set(j, out);
  return out;
}
/** The kind of water (an index of WATERS) for a body measured at voxel i. */
export function waterKind(s, i, body) {
  const z = tz(i);
  if (D > 1) {
    let cav = null;
    try { cav = cavernOfZ(z); } catch (_) { cav = null; }
    if (cav === 'hollows') return WATERS.indexOf('pool');
    if (cav === 'mere') return WATERS.indexOf('mere');
    if (cav === 'reach') return WATERS.indexOf('deep');
    if (!isSurface(s, i)) return WATERS.indexOf('pool');
  }
  if (body.edge) return WATERS.indexOf(holdBiome(s) === 'shore' && body.size >= FISH2.bodyMax ? 'sea' : 'river');
  return WATERS.indexOf(body.size >= FISH2.lakeMin ? 'lake' : 'pond');
}
/** Is voxel i on the surface (open sky above every level over it)? */
function isSurface(s, i) {
  const t = s.L.terrain;
  for (let j = i + PLANE; j < t.length; j += PLANE) if (t[j] !== TER.AIR && t[j] !== TER.VOID) return false;
  return true;
}
/** The body's stock cap for its size. */
export const capFor = (size) => Math.max(FISH2.capMin, Math.min(FISH2.capMax, Math.floor((size * FISH2.capPer) / 10)));
/** Refill a body entry to `day` (regenPct of the cap per whole day passed). */
export function refill(b, day) {
  if (day <= b[3]) return b;
  const per = Math.max(1, Math.floor((b[2] * FISH2.regenPct) / 100));
  b[1] = Math.min(b[2], b[1] + per * (day - b[3]));
  b[3] = day;
  return b;
}

// ---- species ------------------------------------------------------------------------------------------------------
/** The species that can bite at a body of water kind `kind` (WATERS index), biome and season (0-3), each { id, item, w, n }. */
export function speciesFor(kind, biome, season) {
  const w = WATERS[kind], cave = w === 'pool' || w === 'mere' || w === 'deep';
  const out = SPECIES.filter((f) => f.waters.includes(w) && (cave || ((!f.biomes || f.biomes.includes(biome)) && (!f.seasons || f.seasons.includes(season)))));
  if (out.length) return out;
  const fb = SPECIES.find((f) => f.id === (cave ? FALLBACK.cavern : FALLBACK.surface));
  return fb ? [fb] : [];
}
const seedKey = (s) => (typeof s.seed === 'number' ? s.seed >>> 0 : String(s.seed));
/** The species a catch at voxel i on `tick` brings up (pure: hash32 only), or null. */
export function pickSpecies(s, i, tick, kind) {
  const list = speciesFor(kind, holdBiome(s) || 'greenvale', seasonOf(tick));
  if (!list.length) return null;
  let tot = 0;
  for (const f of list) tot += f.w;
  let r = hash32(seedKey(s), 'fsh2s', i, tick) % tot;
  for (const f of list) { if (r < f.w) return f; r -= f.w; }
  return list[list.length - 1];
}

// ---- ambient fish -------------------------------------------------------------------------------------------------
/** Living wild blindfish and mere eels on water within FISH2.ambientR of voxel i (on its level), in id order. */
export function ambientNear(s, i) {
  const out = [], x = tx(i), y = ty(i), z = tz(i), R = FISH2.ambientR, T0 = 32;
  for (const a of s.anim || []) {
    if (!a || a.tame || !AMBIENT[a.kind] || (a.hp && a.hp.hp <= 0)) continue;
    if ((D > 1 ? a.z | 0 : 0) !== z) continue;
    const ax = Math.floor(a.x / T0), ay = Math.floor(a.y / T0);
    if (Math.abs(ax - x) > R || Math.abs(ay - y) > R) continue;
    if (!inB(ax, ay) || waterAt(s, idx(ax, ay, z)) === null) continue;
    out.push(a);
  }
  out.sort((p, q) => p.id - q.id);
  return out;
}
/** Catches the body of spot voxel i can still give now (stock, then the ambient fish). */
export function stockAt(s, i, day = dayOf(s.tick)) {
  const e = spotAt(s, i);
  const b = e && bodyOf(s, e[1]);
  if (!b) return 0;
  refill(b, day);
  return b[1] > 0 ? b[1] : ambientNear(s, i).length;
}

// ---- the command --------------------------------------------------------------------------------------------------
const rectZ = (r) => (Number.isInteger(r.z) ? r.z : 0);
function fishCmd(s, c) {
  if (!fish2On()) return { ok: false, reason: 'fishing comes in a later update' };
  const r = c.rect, z = rectZ(r);
  const x0 = Math.max(0, Math.min(r.x0, r.x1)), x1 = Math.min(W - 1, Math.max(r.x0, r.x1));
  const y0 = Math.max(0, Math.min(r.y0, r.y1)), y1 = Math.min(H - 1, Math.max(r.y0, r.y1));
  let n = 0;
  if (!c.add) {
    const rec = fishRec(s);
    if (rec) {
      rec.t = rec.t.filter((e) => { const i = e[0]; if (tz(i) === z && tx(i) >= x0 && tx(i) <= x1 && ty(i) >= y0 && ty(i) <= y1) { n++; return false; } return true; });
      const used = new Set(rec.t.map((e) => e[1]));
      rec.b = rec.b.filter((b) => used.has(b[0]));
    }
    return n ? { ok: true, n } : { ok: false, reason: 'nothing to remove' };
  }
  const rec0 = fishRec(s), have = rec0 ? rec0.t.length : 0;
  const seen = new Map(), add = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = idx(x, y, z);
    if (spotAt(s, i) || !fishFits(s, i)) continue;
    if (have + add.length >= FISH2.maxSpots) break;
    const body = seen.get(i) || measureBody(s, i, seen);
    add.push([i, body.key, body]);
  }
  if (!add.length) return { ok: false, reason: have >= FISH2.maxSpots ? 'too many fishing spots' : 'no water to fish there: paint over a river, lake, pond or pool beside a bank' };
  const rec = ensureRec(s), day = dayOf(s.tick);
  for (const [i, key, body] of add) {
    rec.t.splice(lower(rec.t, i), 0, [i, key]);
    if (!bodyOf(s, key)) { const cap = capFor(body.size); rec.b.splice(lower(rec.b, key), 0, [key, cap, cap, day, body.size, waterKind(s, i, body)]); }
    n++;
  }
  return { ok: true, n };
}

// ---- the giver ----------------------------------------------------------------------------------------------------
function target(s, col, i) {
  if (!spotAt(s, i) || !fishFits(s, i)) return null;
  if (stockAt(s, i) <= 0) return null;
  if (!openTarget(s, col, keyTile(i))) return null;
  let st = standSpot(s, col, [i], { onTarget: true });
  if (st.i < 0) st = standSpot(s, col, [i]);
  if (st.i < 0) return null;
  // v0.9.0 W7-SHIP: a colonist kept to an allowed area fishes only from a standing spot inside it
  const area = colArea(s, col);
  if (area && !inArea(s, area, st.i)) return null;
  return { key: keyTile(i), i, stand: st.i, d: st.d };
}
export const FISH2_GIVER = Object.freeze({
  id: 'fish2', work: 'cook', order: 5,
  board: (s) => fish2On() && spotsOf(s).length > 0,
  candidates(s, col, k = 4) {
    if (!fish2On()) return [];
    const list = spotsOf(s);
    if (!list.length) return [];
    const from = colTile(col), fx = tx(from), fy = ty(from), fz = tz(from);
    // nearest first by a cheap distance (other levels after), then the standing spot for the closest few
    const near = [];
    for (const e of list) {
      if (!keyAllowed(s, col, keyTile(e[0]))) continue;   // v0.9.0 W7-SHIP: spots outside the colonist's allowed area are skipped before the nearest few
      near.push([Math.abs(tx(e[0]) - fx) + Math.abs(ty(e[0]) - fy) + Math.abs(tz(e[0]) - fz) * 64, e[0]]);
    }
    near.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const out = [];
    for (let j = 0; j < near.length && j < FISH2.scanK && out.length < k; j++) { const t = target(s, col, near[j][1]); if (t) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out;
  },
  valid(s, col, t) { return fish2On() && !!target(s, col, t.i); },
  make(s, col, t) {
    const key = keyTile(t.i);
    return { job: makeJob('fish2', key, [T.goto(t.stand), { t: 'fish2', i: t.i, n: FISH2.shiftMin * TICKS_PER_MIN, per: FISH2.tryMin * TICKS_PER_MIN, sk: 'cooking' }]), claims: [[key, 0]] };
  },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { if (!fish2On() || !tg || tg.x === undefined) return null; return target(s, col, idx(tg.x, tg.y, tg.z | 0)); },
});

/** The chance (percent) of a catch on one try by colonist col at spot voxel i (stock and ice included). */
export function catchChance(s, col, i) {
  const e = spotAt(s, i), b = e && bodyOf(s, e[1]);
  if (!b) return 0;
  const lvl = col ? skillLevel(col, 'cooking') : 0;
  let pct = Math.min(FISH2.chanceMax, FISH2.chanceBase + FISH2.chancePerSkill * lvl);
  if (waterAt(s, i) === 'ice') pct -= FISH2.iceMinus;
  const full = b[2] > 0 ? Math.min(100, Math.floor((Math.max(0, b[1]) * 100) / b[2])) : 0;
  const lo = FISH2.fullMin;   // v0.9.1: stronger depletion (was 50 % .. 100 %)
  return Math.max(5, Math.floor((pct * (lo + Math.floor((full * (100 - lo)) / 100))) / 100));
}
/**
 * One try for a catch at spot voxel i by col (the toil, also for tests). Returns the species row caught, null for no bite,
 * or 'empty' when the body has nothing left.
 */
export function tryCatch(s, col, i) {
  const e = spotAt(s, i), b = e && bodyOf(s, e[1]);
  if (!b) return 'empty';
  refill(b, dayOf(s.tick));
  const amb = b[1] > 0 ? null : ambientNear(s, i);
  if (b[1] <= 0 && !amb.length) return 'empty';
  const roll = hash32(seedKey(s), 'fsh2', col ? col.id : 0, s.tick) % 100;
  if (roll >= catchChance(s, col, i)) return null;
  let f = null;
  if (b[1] > 0) { b[1]--; f = pickSpecies(s, i, s.tick, b[5]); }
  else {
    // the stock is spent: the catch is one of the living fish swimming near (the lowest id), and it is gone
    const a = amb[0];
    f = SPECIES.find((x) => x.item === AMBIENT[a.kind]) || null;
    removeAnimal(s, a);
  }
  if (!f || !def('item', f.item)) return null;
  const rec = ensureRec(s);
  rec.n = (rec.n | 0) + 1;
  spawnAt(s, f.item, null, 0, f.n, col ? colTile(col) : i);
  fishFeat(s, rec, col, f);
  return f;
}

// ---- v0.9.0 W7-SHIP: fishing feats ---------------------------------------------------------------------------------
// The first catch of each kind of fish (rec.sp, made on the first catch) and the hold's 100th, 500th and 1000th catch go
// into the Chronicle, so the Engrave order can carve them like any other moment of the hold's story.
export const FISH_FEAT_N = Object.freeze([100, 500, 1000]);
function fishFeat(s, rec, col, f) {
  const it = def('item', f.item), fish = it ? it.name : f.id;
  if (!Array.isArray(rec.sp)) rec.sp = [];
  if (!rec.sp.includes(f.id)) {
    rec.sp.push(f.id);
    addChron(s, 'fish', 'chron_fish_first', { fisher: col ? col.name : null, fish, sp: f.id });
  }
  if (FISH_FEAT_N.includes(rec.n)) addChron(s, 'fish', 'chron_fish_many', { n: rec.n, hold: s.name || null });
}

// 'fish2': stand at the water; a try every `per` of work (x100 fixed point, as the workplace shift).
registerToil('fish2', (s, col, job, toil) => {
  if (!fish2On()) return END.TARGET_GONE;
  if (!spotAt(s, toil.i) || !fishFits(s, toil.i)) return END.TARGET_GONE;
  if (myClaim(s, keyTile(toil.i), col.id) < 0) return 'lostClaim';
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  const before = job.work;
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  const per = Math.max(1, toil.per | 0) * 100;
  const n = Math.floor(job.work / per) - Math.floor(before / per);
  for (let k = 0; k < n; k++) if (tryCatch(s, col, toil.i) === 'empty') return 'fishedOut';
  return job.work >= toil.n * 100 ? NEXT : RUN;
});

/** Install (work/index.js installWork): the command and the giver. */
export function installFishing({ giver = true } = {}) {
  registerApplier('fish2', fishCmd);
  if (giver && !BUS.workGivers.includes(FISH2_GIVER)) BUS.workGivers.push(FISH2_GIVER);
}
