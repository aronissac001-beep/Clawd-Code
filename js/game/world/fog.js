// Fog and discovery (owner B; doc 3.5, 3.4). Two saved bitsets (C1): `fog` = explored, `known` =
// a rock tile's material and ore are visible.
//   Surface: explored-only fog. Each colonist reveals radius SIGHT.surface (9) around it, or
//   SIGHT.roofed (4) when it stands under a roof. Sight floods through open tiles from the
//   colonist (rock, walls and closed doors stop it), so a tunnel does not reveal the next tunnel.
//   Every opaque tile the flood touches is explored; a rock tile touched from an open tile is also
//   known (an exposed face: material and ore show). Once explored, a tile stays explored.
//   Underground: rock interiors stay unknown until mined next to (terrain.mineTile marks the 8
//   neighbours known) or surveyed (Stage 2 prospecting and the Survey Table use revealKnown).
// The fog system runs in the 'movement' tick slot after movement, every SIGHT.every ticks, for each
// colonist in s.col order (deterministic, stateless: it reads only saved state). Writes go through
// terrain.setExplored / setKnown (render patches) and emit `oreFound` for a newly known ore face.
//
// Levels (Stage Z1 E4; EMBERCROWN-FORTRESS.md 2.7). At D > 1 `fog` and `known` are bitsets of N:
//   - a colonist reveals its own level (radius 9 under open sky, cover 0; 4 under a ceiling), one level up and
//     down through a stair or ramp pair (radius 2), and down through open air: a voxel of open air within 3
//     of it shows the floor it would fall to (radius 1 around that floor);
//   - mining marks the 6 face neighbours known (terrain.js the 8 planar ones; the onMined hook here the
//     voxels above and below), and the first voxel mined or seen in a band writes its discovery (levels.js
//     `disc`: soil, aquifer, each stone band, each cavern, the ember layer, the Seal) as `discovery`
//     { kind, i } once (s.colony.world.disc keeps the kinds met);
//   - revealKnown(s, i, r, dz) reveals a cylinder of radius r and +-dz levels (Prospect r 5 dz 1, the Survey
//     Table r 12 dz 2); sounding(s, i) reveals the column 1-3 levels below in radius 3 (Sounding, 2.7).
//
// Fog skip (C2.3; EMBERCROWN-CITY.md 3.3 #4). A sight that cannot explore or know anything new is skipped; the
// saved bits, the events and so the hash are those of the unskipped run. Runtime only (a WeakMap per state, never
// saved). Two tests, both exact:
//   same   someone already looked from this voxel with this radius (a memo per voxel), and no cluster that sight read
//          (its box at its level, the voxels above and below, the stair-linked boxes, the fall columns and the
//          boxes of the floors seen down through open air) changed since. A change is every tile of rt.dirty.tiles
//          (all opacity, roof, cover, passability and stair changes put their tile there) and every terrain or
//          roof write and known-bit clear (onTileWrite), drained before each sight round and on every tick.
//   sealed a per-cluster "all seen" bit: every open tile of the cluster is explored, and every opaque tile that
//          touches an open tile (in plane, 8-way) is explored and, if rock or rubble, known. When every cluster
//          the sight could reach is sealed (its box, the stair-linked boxes, and the boxes of the floors under
//          every open-air voxel within SIGHT3.lip), the flood would add nothing. Reset by any change at or next
//          to the cluster, and by new bits written in it by a sight.

import { W, H, N, D, PLANE, zS, TER, ROOF, getBit, DX8, DY8, CLUSTER, CW, CH, CLUSTERS, clusterOf } from '../core/grid.js';
import { emit } from '../core/events.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { isOpaque } from './pass.js';
import { setExplored, setKnown, onMined, onTileWrite } from './terrain.js';
import { linksOf, fallTarget, coverAt } from './vertical.js';
import { bandOfRel, SOUNDING, SIGHT3 } from '../../data/levels.js';
import { ensureWorld, worldRec } from './worldrec.js';

export const SIGHT = Object.freeze({ surface: 9, roofed: 4, every: 10 });

let qbuf = null, dbuf = null, mark = null, gen = 0;
function bufs() {
  if (!qbuf || qbuf.length !== N) { qbuf = new Int32Array(N); dbuf = new Uint8Array(N); mark = new Uint32Array(N); gen = 0; }
  if (++gen >= 0xffffffff) { mark.fill(0); gen = 1; }
}

/** Mark rock tile j known (and emit oreFound once for a newly seen ore face). */
function knowRock(s, j) {
  if (getBit(s.L.known, j)) return;
  setKnown(s, j, true);
  if (s.L.terrain[j] === TER.ROCK && s.L.ore[j]) emit(s, 'oreFound', { i: j, ore: s.L.ore[j] });
}

/**
 * Reveal what is visible from tile i within Euclidean radius r: a flood over open tiles (8-way,
 * no corner cutting past opaque tiles); opaque tiles reached are explored, rock faces become known.
 * quiet = true writes the bits directly (world creation: no events, no render patches).
 * @returns {number} tiles newly explored
 */
export function revealAround(s, i, r, quiet = false, lip = null) {
  bufs();
  const L = s.L, r2 = r * r, base = i - (i % PLANE), ox = i % W, oy = ((i % PLANE) / W) | 0;
  let h = 0, t = 0, fresh = 0;
  const c0 = cur;
  const visit = (j) => {
    if (!getBit(L.fog, j)) { fresh++; if (c0) unsealAt(c0, j); if (quiet) L.fog[j >> 3] |= 1 << (j & 7); else setExplored(s, j, true); }
  };
  const know = (j) => {
    if (L.terrain[j] !== TER.ROCK && L.terrain[j] !== TER.RUBBLE) return;
    if (c0 && !getBit(L.known, j)) unsealAt(c0, j);
    if (quiet) L.known[j >> 3] |= 1 << (j & 7); else knowRock(s, j);
  };
  mark[i] = gen; visit(i);
  if (isOpaque(s, i)) { know(i); return fresh; }
  qbuf[t++] = i;
  while (h < t) {
    const c = qbuf[h++], cx = c % W, cy = ((c % PLANE) / W) | 0;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DX8[d], ny = cy + DY8[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const dx = nx - ox, dy = ny - oy;
      if (dx * dx + dy * dy > r2) continue;
      const j = base + ny * W + nx;
      if (mark[j] === gen) continue;
      if (d >= 4 && isOpaque(s, base + cy * W + nx) && isOpaque(s, base + ny * W + cx)) continue; // no seeing through a diagonal gap
      mark[j] = gen;
      visit(j);
      if (isOpaque(s, j)) { know(j); continue; }
      if (lip && L.terrain[j] === TER.AIR && dx * dx + dy * dy <= SIGHT3.lip * SIGHT3.lip) lip.push(j);
      qbuf[t++] = j;
    }
  }
  return fresh;
}

/** Make rock tiles within radius r of tile i known (prospecting, the Survey Table; Stage 2 callers). */
export function revealKnown(s, i, r, dz = 0) {
  const ox = i % W, oy = ((i % PLANE) / W) | 0, oz = (i / PLANE) | 0, r2 = r * r;
  let n = 0;
  for (let z = Math.max(0, oz - dz); z <= Math.min(D - 1, oz + dz); z++) {
    const base = z * PLANE;
    for (let y = Math.max(0, oy - r); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(W - 1, ox + r); x++) {
      if ((x - ox) * (x - ox) + (y - oy) * (y - oy) > r2) continue;
      const j = base + y * W + x;
      if (s.L.terrain[j] === TER.ROCK && !getBit(s.L.known, j)) { knowRock(s, j); n++; }
    }
  }
  return n;
}
/** Prospect and the Survey Table across levels (2.7): radius 5 and +-1 level, radius 12 and +-2 levels. */
export const PROSPECT3 = Object.freeze({ prospect: { r: 5, dz: 1 }, survey: { r: 12, dz: 2 } });
/**
 * Sounding (2.7; Mining 6+, at a stair bottom, 2 game hours: E's job calls this when the work is done):
 * every voxel of the column 1..SOUNDING.levels levels below voxel i within radius SOUNDING.r becomes known
 * (open voxels too, so the player reads caverns and the aquifer before cutting into them). Returns voxels newly known.
 */
export function sounding(s, i) {
  const ox = i % W, oy = ((i % PLANE) / W) | 0, oz = (i / PLANE) | 0, r = SOUNDING.r, r2 = r * r;
  let n = 0;
  for (let z = oz - 1; z >= Math.max(0, oz - SOUNDING.levels); z--) {
    const base = z * PLANE;
    for (let y = Math.max(0, oy - r); y <= Math.min(H - 1, oy + r); y++) for (let x = Math.max(0, ox - r); x <= Math.min(W - 1, ox + r); x++) {
      if ((x - ox) * (x - ox) + (y - oy) * (y - oy) > r2) continue;
      const j = base + y * W + x;
      if (getBit(s.L.known, j)) continue;
      if (s.L.terrain[j] === TER.ROCK) knowRock(s, j); else setKnown(s, j, true);
      n++;
    }
  }
  return n;
}

const tileOf = (e) => {
  const x = Math.min(W - 1, Math.max(0, Math.floor(e.x / 32))), y = Math.min(H - 1, Math.max(0, Math.floor(e.y / 32)));
  return D > 1 ? Math.max(0, Math.min(D - 1, e.z | 0)) * PLANE + y * W + x : y * W + x;
};
/** The fog system: every SIGHT.every ticks, each colonist reveals its sight radius (skipped when exact: C2.3). */
export function fogSystem(s) {
  const c = FOG_SKIP.on ? cacheOf(s) : null;
  if (c) drain(s, c);
  if (s.tick % SIGHT.every !== 0) return;
  if (!c) {
    for (const col of s.col) {
      if (!col || (col.hp && col.hp.dead)) continue;   // the dead see nothing (and cost nothing: the soak, 14.8 J)
      const i = tileOf(col);
      if (D > 1) { sight3(s, i); continue; }
      revealAround(s, i, s.L.roof[i] === ROOF.OPEN ? SIGHT.surface : SIGHT.roofed);
    }
    return;
  }
  const st = FOG_SKIP.stats;
  cur = c;
  try {
    // v0.9.1: each colonist's last voxel and the clock it was settled at (by its index in s.col): standing on the same
    // voxel with nothing bumped since, the answer is the same as last round (the clock moves on every terrain change)
    const li = c.li, lc = c.lc;
    for (let ci = 0; ci < s.col.length; ci++) {
      const col = s.col[ci];
      if (!col || (col.hp && col.hp.dead)) continue;
      const i = tileOf(col);
      if (li[ci] === i && lc[ci] === c.clock) { st.same++; continue; }
      li[ci] = i; lc[ci] = c.clock;
      const r = D > 1 ? (coverAt(s, i) === 0 ? SIGHT.surface : SIGHT.roofed) : (s.L.roof[i] === ROOF.OPEN ? SIGHT.surface : SIGHT.roofed);
      const key = i * 2 + (r === SIGHT.surface ? 1 : 0), rec = c.memo.get(key);
      if (rec && clean(c, rec)) { st.same++; continue; }
      // v0.9.1: a spot found all sealed stays sealed while nothing is bumped (only a bump turns a sealed cluster back)
      if (c.smemo.get(key) === c.clock) { st.sealed++; continue; }
      if (allSealed(s, c, i, r)) { if (c.smemo.size >= MEMO_CAP) c.smemo.clear(); c.smemo.set(key, c.clock); st.sealed++; continue; }
      st.sights++;
      depStart(c);
      depBox(c, i, r);
      if (D > 1) {
        if (i + PLANE < N) depOne(c, clusterOf(i + PLANE));
        if (i >= PLANE) depOne(c, clusterOf(i - PLANE));
        sight3(s, i, c);
      } else revealAround(s, i, r);
      if (c.memo.size >= MEMO_CAP) c.memo.clear();
      c.memo.set(key, { stamp: c.clock, deps: c.dl.slice(0, c.dn) });
    }
  } finally { cur = null; }
}
/** D > 1 sight from voxel i: its level, the stair-linked levels, and floors seen down through open air. */
export function sight3(s, i, dep = null) {
  const lip = [];
  let n = revealAround(s, i, coverAt(s, i) === 0 ? SIGHT.surface : SIGHT.roofed, false, lip);
  for (const j of linksOf(s, i)) { if (dep) depBox(dep, j, SIGHT3.stair); n += revealAround(s, j, SIGHT3.stair); }
  const seen = new Set();
  for (const j of lip) {
    const f = fallTarget(s, j);
    if (f === j || seen.has(f)) continue;
    seen.add(f);
    if (dep) { for (let v = f; v <= j; v += PLANE) depOne(dep, clusterOf(v)); depBox(dep, f, 1); }
    n += revealAround(s, f, 1);
  }
  if (n) discoverBand(s, i);
  return n;
}

// ---- Fog skip (C2.3) ----------------------------------------------------------------------------------------
/** on: the skip runs (tests turn it off for the unskipped reference run); stats: sights run and skipped. */
export const FOG_SKIP = { on: true, stats: { sights: 0, same: 0, sealed: 0 } };
const caches = new WeakMap();
const MEMO_CAP = 1 << 16;             // voxel sights remembered (about 6 MB at most); the memo is dropped whole when full
let cur = null;                       // the cache of the state whose sight round is running (revealAround unseals)
function cacheOf(s) {
  let c = caches.get(s);
  if (c && c.rt === s.rt && c.fog === s.L.fog && c.n === CLUSTERS) return c;
  c = { rt: s.rt, fog: s.L.fog, n: CLUSTERS, ver: new Uint32Array(CLUSTERS), clock: 1, seal: new Uint8Array(CLUSTERS),
    mark: new Uint32Array(CLUSTERS), gen: 0, dl: new Int32Array(64), dn: 0, dref: null, dpos: 0, memo: new Map(), smemo: new Map(), li: [], lc: [] };
  caches.set(s, c);
  return c;
}
/** Tile t changed: its cluster's version moves on; it and the clusters touching t lose their sealed bit. */
function bump(c, t) {
  if (!(t >= 0 && t < N)) return;
  c.ver[clusterOf(t)] = ++c.clock;
  unsealNear(c, t);
}
function unsealNear(c, t) {
  const z = (t / PLANE) | 0, p = t - z * PLANE, x = p % W, y = (p / W) | 0;
  const x0 = (Math.max(0, x - 1) / CLUSTER) | 0, x1 = (Math.min(W - 1, x + 1) / CLUSTER) | 0;
  const y0 = (Math.max(0, y - 1) / CLUSTER) | 0, y1 = (Math.min(H - 1, y + 1) / CLUSTER) | 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    c.seal[(z * CH + cy) * CW + cx] = 0;
  }
}
/** A sight wrote a new bit at j: an unsealed cluster there may be sealed now (a sealed one has nothing to write). */
function unsealAt(c, j) { const k = clusterOf(j); if (c.seal[k] === 2) c.seal[k] = 0; }
/** Bring the cache up to date with rt.dirty.tiles (the list endOfTick drops: the old list is finished first). */
function drain(s, c) {
  const d = s.rt.dirty;
  if (d !== c.dref) {
    if (c.dref) { const o = c.dref.tiles; for (let k = c.dpos; k < o.length; k++) bump(c, o[k]); }
    c.dref = d; c.dpos = 0;
  }
  const t = d.tiles;
  for (let k = c.dpos; k < t.length; k++) bump(c, t[k]);
  c.dpos = t.length;
}
// v0.9.1: nothing bumped since the sight (the clock has not moved): clean without reading its clusters
const clean = (c, rec) => { if (rec.stamp >= c.clock) return true; const v = c.ver, d = rec.deps; for (let k = 0; k < d.length; k++) if (v[d[k]] > rec.stamp) return false; return true; };
function depStart(c) { if (++c.gen >= 0xffffffff) { c.mark.fill(0); c.gen = 1; } c.dn = 0; }
function depOne(c, k) {
  if (c.mark[k] === c.gen) return;
  c.mark[k] = c.gen;
  if (c.dn === c.dl.length) { const b = new Int32Array(c.dl.length * 2); b.set(c.dl); c.dl = b; }
  c.dl[c.dn++] = k;
}
/** The clusters of the square of radius r around voxel i, at its level. */
function depBox(c, i, r) {
  const z = (i / PLANE) | 0, p = i - z * PLANE, x = p % W, y = (p / W) | 0;
  const x0 = (Math.max(0, x - r) / CLUSTER) | 0, x1 = (Math.min(W - 1, x + r) / CLUSTER) | 0;
  const y0 = (Math.max(0, y - r) / CLUSTER) | 0, y1 = (Math.min(H - 1, y + r) / CLUSTER) | 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) depOne(c, (z * CH + cy) * CW + cx);
}
/** Every cluster a sight from i (radius r) could reach is sealed: the sight would add nothing. */
function allSealed(s, c, i, r) {
  if (isOpaque(s, i)) return false;   // a colonist inside rock (knows its own voxel): always look
  if (!sealed(s, c, clusterOf(i))) return false;   // v0.9.1: its own cluster is open: no need to gather the rest
  depStart(c);
  depBox(c, i, r);
  if (D > 1) {
    for (const j of linksOf(s, i)) { if (isOpaque(s, j)) return false; depBox(c, j, SIGHT3.stair); }
    const L = s.L, z = (i / PLANE) | 0, p = i - z * PLANE, ox = p % W, oy = (p / W) | 0, lr = SIGHT3.lip, base = z * PLANE;
    for (let y = Math.max(0, oy - lr); y <= Math.min(H - 1, oy + lr); y++) for (let x = Math.max(0, ox - lr); x <= Math.min(W - 1, ox + lr); x++) {
      if ((x - ox) * (x - ox) + (y - oy) * (y - oy) > lr * lr) continue;
      const j = base + y * W + x;
      if (L.terrain[j] !== TER.AIR) continue;
      const f = fallTarget(s, j);
      if (f === j) continue;
      if (isOpaque(s, f)) return false;
      depBox(c, f, 1);
    }
  }
  for (let k = 0; k < c.dn; k++) if (!sealed(s, c, c.dl[k])) return false;
  return true;
}
function sealed(s, c, k) {
  let v = c.seal[k];
  if (v === 0) { v = sealedNow(s, k) ? 1 : 2; c.seal[k] = v; }
  return v === 1;
}
/** Cluster k as it is now: every open tile explored, every opaque tile touching an open one explored and known. */
export function sealedNow(s, k) {
  const L = s.L, pl = CW * CH, z = (k / pl) | 0, rem = k - z * pl, cy = (rem / CW) | 0, cx = rem - cy * CW;
  const x0 = cx * CLUSTER, y0 = cy * CLUSTER, x1 = Math.min(W, x0 + CLUSTER), y1 = Math.min(H, y0 + CLUSTER), base = z * PLANE;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const j = base + y * W + x, t = L.terrain[j], ex = getBit(L.fog, j);
    if (ex && ((t !== TER.ROCK && t !== TER.RUBBLE) || getBit(L.known, j))) continue;
    if (!isOpaque(s, j)) { if (!ex) return false; continue; }
    for (let d = 0; d < 8; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (!isOpaque(s, base + ny * W + nx)) return false;
    }
  }
  return true;
}

// ---- Discoveries by band (2.7, D > 1) ---------------------------------------------------------------------
/** The band of voxel i is met: write its discovery once (`discovery` { kind, i }). Returns the kind or null. */
export function discoverBand(s, i) {
  if (D === 1) return null;
  const b = bandOfRel(((i / PLANE) | 0) - zS);
  if (!b.disc) return null;
  const known = worldRec(s).disc;
  if (known && known.includes(b.disc)) return null;
  const w = ensureWorld(s);
  if (!w.disc) w.disc = [];
  if (w.disc.includes(b.disc)) return null;
  w.disc.push(b.disc); w.disc.sort();
  emit(s, 'discovery', { kind: b.disc, i });
  return b.disc;
}
let minedHooked = false;
/** D > 1: a mined voxel makes the voxels above and below known too (its 6 faces) and meets its band. */
function minedFaces(s, i) {
  if (D === 1) return;
  if (i + PLANE < N) knowFace(s, i + PLANE);
  if (i >= PLANE) knowFace(s, i - PLANE);
  discoverBand(s, i);
}
function knowFace(s, j) {
  if (getBit(s.L.known, j)) return;
  if (s.L.terrain[j] === TER.ROCK) knowRock(s, j); else setKnown(s, j, true);
}
export const isExplored = (s, i) => getBit(s.L.fog, i) === 1;

export function installFog() {
  if (!minedHooked) {
    minedHooked = true;
    onMined((s, i) => minedFaces(s, i));
    // C2.3: terrain and roof writes and known-bit clears change what a sight reads (rt.dirty.tiles has most of them)
    onTileWrite((s, i, layer, before, after) => {
      if (layer !== 'terrain' && layer !== 'roof' && !(layer === 'known' && !after)) return;
      const c = caches.get(s);
      if (c && c.rt === s.rt) bump(c, i);
    });
  }
  if (tickSystems().some((x) => x.slot === 'movement' && x.name === 'fog')) return;
  registerSystem('movement', 'fog', fogSystem, 50);
}
