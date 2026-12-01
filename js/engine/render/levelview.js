// Level views (owner C; EMBERCROWN-FORTRESS.md 6.3, Stage Z1 E6). The renderer draws ONE level at a time,
// and every layer under js/engine/render/ was written for one plane (index y * W + x). A level view is a
// read-only stand-in for the colony whose layers are that level's slice, so the plane code runs unchanged:
//   view.L.<layer>     u8/u16/... layers of N: subarray [z * PLANE, (z + 1) * PLANE) (no copy)
//                      bitsets of N bits (known, fog, ...): the byte subarray of the level (PLANE % 8 === 0)
//   view.L.roof        DERIVED: the saved roof where it is BUILT, else 3 (covered) where the voxel has rock or
//                      a floor above it (cover >= 1, 2.4), else OPEN. Every render rule that reads "roofed"
//                      (light ambient, known rock, rain, the season palette) then means "has a ceiling".
//   view.rt.<array>    N-sized runtime arrays sliced the same way (light, occ, room, walkCost, ...); the rest
//                      of rt (rooms, dirty, ...) is inherited
//   view.__lvl, __base the level and its first voxel; everything else (col, bld, items, tick ...) is inherited
//   view.__open, __nOpen  W5.6 light shafts (EMBERCROWN-WORLD.md 6.5): below the surface, the plane indexes of the
//                      level's sky-open standing tiles (derived roof OPEN: no rock or floor anywhere above; not rock,
//                      not open air), in index order; recomputed with the derived roof (no work per frame)
//   view.__dress, __nDress  W7.4 underground dressing (EMBERCROWN-WORLD.md 7.2 item 12): cosmetic cavern props placed
//                      by hash on natural cavern floor (placeDress), recomputed lazily with the derived roof;
//                      drawDress(g, view, rect, ctx) draws them under the entities and queues the glowing ones for the
//                      light layer's emissive pass. Reads the colony, writes nothing (stateHash unchanged).
// Entities are NOT filtered here (bld is indexed by id): the entity layer filters by e.z === __lvl.
// A view is rebuilt when an array it slices was replaced (load, initRuntime) and its derived roof is
// recomputed when the renderer's write version moved (a terrain or roof write anywhere; 16k bytes, about
// 20 us). Render only: never written, never read by js/game/.

import { N, PLANE, ROOF, TER, zS, W, H, TILE } from '../../game/core/grid.js';
import { coverRebuild, columnScan } from '../../game/world/vertical.js';
import { pristineOf } from '../../game/save/pristine.js';
import { caveDressSprite, caveDressGlow, CAVE_DRESS_EMISSIVE } from '../art/caverns.js';
import * as SP from '../sprites.js';

const COVERED = 3;

export class LevelViews {
  constructor() {
    this.s = null; this.views = new Map(); this.cover = null; this.ver = 0; this.builds = 0;
    this.dressSt = { placed: 0, drawn: 0, glow: 0, places: 0 };
  }
  setState(s) { this.s = s; this.views.clear(); this.cover = null; this.ver++; }
  /** A terrain or roof write at voxel i (the renderer's onRenderDirty sink): derived roofs go stale. */
  touch(i) {
    this.ver++;
    if (this.cover && !(this.s.rt && this.s.rt.cover) && i >= 0 && i < N) columnScan(this.s, i % PLANE, this.cover, null);
  }
  coverOf() {
    const rt = this.s.rt;
    if (rt && rt.cover && rt.cover.length === N) return rt.cover;
    if (!this.cover || this.cover.length !== N) this.cover = coverRebuild(this.s);
    return this.cover;
  }
  /** The view of level z (cached; checked against the colony's arrays on every call). */
  get(z) {
    const s = this.s;
    let v = this.views.get(z);
    if (!v || !this.fresh(v)) { v = this.build(z, v); this.views.set(z, v); }
    if (v.__ver !== this.ver) this.derive(v);
    return v;
  }
  fresh(v) {
    const s = this.s;
    if (v.__L !== s.L || v.__rt !== s.rt || v.__nk !== Object.keys(s.rt).length) return false;
    const src = v.__src;
    for (let k = 0; k < src.length; k += 3) if (src[k][src[k + 1]] !== src[k + 2]) return false;
    return true;
  }
  build(z, old) {
    const s = this.s, base = z * PLANE, bits = (N + 7) >> 3, src = [];
    const slice = (o, k, out) => {
      const a = o[k];
      if (!ArrayBuffer.isView(a)) return;
      if (a.length === N) { out[k] = a.subarray(base, base + PLANE); src.push(o, k, a); }
      else if (a.length === bits && N !== bits) { out[k] = a.subarray(base >> 3, (base + PLANE) >> 3); src.push(o, k, a); }
    };
    const L = {};
    for (const k of Object.keys(s.L)) { L[k] = s.L[k]; slice(s.L, k, L); }
    L.roof = old && old.L.roof && old.L.roof.length === PLANE ? old.L.roof : new Uint8Array(PLANE);
    const rt = Object.create(s.rt || null);
    if (s.rt) for (const k of Object.keys(s.rt)) slice(s.rt, k, rt);
    const v = Object.create(s);
    v.L = L; v.rt = rt; v.__lvl = z; v.__base = base; v.__src = src; v.__L = s.L; v.__rt = s.rt; v.__nk = s.rt ? Object.keys(s.rt).length : 0; v.__ver = -1;
    v.__open = old && old.__open ? old.__open : null; v.__nOpen = 0;
    v.__dress = old && old.__dress ? old.__dress : null; v.__nDress = 0; v.__dver = -1;
    this.builds++;
    return v;
  }
  /** W5.6: the sky-open standing tiles of a level below the surface into v.__open (grown only when it must). */
  openOf(v) {
    v.__nOpen = 0;
    if (v.__lvl >= zS) return;
    const out = v.L.roof, ter = this.s.L.terrain, base = v.__base;
    let n = 0;
    for (let p = 0; p < PLANE; p++) if (out[p] === ROOF.OPEN) { const t = ter[base + p]; if (t !== TER.ROCK && t !== TER.AIR && t !== TER.VOID) n++; }
    if (!n) return;
    if (!v.__open || v.__open.length < n) v.__open = new Int32Array(Math.max(64, n));
    const o = v.__open;
    n = 0;
    for (let p = 0; p < PLANE; p++) if (out[p] === ROOF.OPEN) { const t = ter[base + p]; if (t !== TER.ROCK && t !== TER.AIR && t !== TER.VOID) o[n++] = p; }
    v.__nOpen = n;
  }
  derive(v) {
    const roof = this.s.L.roof, cov = this.coverOf(), out = v.L.roof, base = v.__base;
    for (let p = 0; p < PLANE; p++) {
      const r = roof[base + p];
      out[p] = r !== ROOF.OPEN ? r : cov[base + p] ? COVERED : ROOF.OPEN;
    }
    v.__ver = this.ver;
    this.openOf(v);
  }
  /** W7.4: the cavern props of level view v (placed when the derived roof was last recomputed). */
  dressOf(v) {
    if (v.__ver !== this.ver) this.derive(v);
    if (v.__dver === v.__ver) return v.__nDress;
    v.__dver = v.__ver; v.__nDress = 0;
    if (v.__lvl >= zS) return 0;
    if (!v.__dress) v.__dress = new Int32Array(PLANE >> 3);
    let n = placeDress(this.s, v.__lvl, v.__dress);
    if (n > v.__dress.length) { v.__dress = new Int32Array(n + (n >> 2)); n = placeDress(this.s, v.__lvl, v.__dress); }
    v.__nDress = n;
    this.dressSt.placed = v.__nDress; this.dressSt.places++;
    return v.__nDress;
  }
  /**
   * W7.4: draw level view v's cavern props inside rect (world px; { x0, y0, x1, y1, z }) under the entities. ctx: the
   * renderer's frame context (time, reduceMotion). Props hide where the tile is unknown or now holds a plant, a zone,
   * a structure or standing fluid (checked per frame, so exploring and building need no re-placement). Glowing kinds
   * are queued for light.drawEmissive (SP.EMIS). Below strategic zoom nothing is drawn. No allocation per frame.
   */
  drawDress(g, v, rect, ctx) {
    const st = this.dressSt;
    st.drawn = 0; st.glow = 0;
    if (!v || v.__lvl === undefined || v.__lvl >= zS || (rect.z || 1) < DRESS_MIN_ZOOM) return 0;
    const n = this.dressOf(v);
    if (!n) return 0;
    const D = v.__dress, L = v.L, known = L.known, plant = L.plant, zone = L.zone, fl = L.fluid, occ = v.rt && v.rt.occ;
    const still = !!(ctx && ctx.reduceMotion), time = ctx && ctx.time ? ctx.time : 0;
    const tx0 = Math.floor(rect.x0 / TILE) - 1, tx1 = Math.ceil(rect.x1 / TILE) + 1, ty0 = Math.floor(rect.y0 / TILE) - 1, ty1 = Math.ceil(rect.y1 / TILE) + 2;
    for (let k = 0; k < n; k++) {
      const e = D[k], p = e & 0xffff, x = p % W, y = (p / W) | 0;
      if (x < tx0 || x > tx1 || y < ty0 || y > ty1) continue;
      if (known && !((known[p >> 3] >> (p & 7)) & 1)) continue;
      if ((plant && plant[p]) || (zone && zone[p]) || (fl && (fl[p] & 7)) || (occ && occ[p] >= 0)) continue;
      const kind = (e >>> 16) & 15, vr = (e >>> 20) & 3, ph = (e >>> 22) & 7;
      const f = still ? 0 : dressFrame(kind, time, ph);
      const sp = caveDressSprite(kind, vr, f);
      const dx = (x + 0.5) * TILE - sp.ax, dy = (y + 0.5) * TILE + DRESS_DROP - sp.ay;
      g.drawImage(sp.c, dx, dy, sp.w, sp.h);
      st.drawn++;
      if (CAVE_DRESS_EMISSIVE[kind]) { const gl = caveDressGlow(kind, vr, f); if (gl && gl.c.width > 0) { SP.pushEmissive(sp, gl, dx, dy, sp.w, sp.h, 1); st.glow++; } }
    }
    return st.drawn;
  }
}

// ---- W7.4 placement -------------------------------------------------------------------------------------------------
const DRESS_MIN_ZOOM = 0.5;   // config.js strategicZoom: below it the props would be specks
const DRESS_DROP = 8;         // world px from the tile centre to the prop's anchor (caverns.js: 4 art px)
const K_STALAGMITE = 0, K_STALACTITE = 1, K_CRYSTAL = 2, K_GLOWMOSS = 3, K_DRIP = 4, K_EMBERCRUST = 5, K_MAGMABLOOM = 6;
// natural floor terrain a prop may stand on (no stairs, ramps, tilled soil, water or ice)
const DRESS_TER = new Uint8Array(32);
for (const t of [TER.ROUGH, TER.MOSS, TER.DIRT, TER.SAND, TER.MARSH, TER.GRASS, TER.MEADOW, TER.RICH]) DRESS_TER[t] = 1;
/** The frame of a prop kind at time t (s) with phase ph (0-7): palette cycling rates by kind; frame 0 is the still one. */
function dressFrame(kind, t, ph) {
  switch (kind) {
    case K_CRYSTAL: return ((t * 1.5 + ph * 0.5) | 0) & 3;
    case K_GLOWMOSS: return ((t * 0.7 + ph * 0.25) | 0) & 1;
    case K_DRIP: { const q = ((t * 4 + ph * 3) | 0) % 12; return q < 9 ? 0 : q - 8; }
    case K_EMBERCRUST: return ((t * 2 + ph) | 0) % 3;
    case K_MAGMABLOOM: return ((t * 3 + ph) | 0) % 3;
    default: return 0;
  }
}
/** A 32-bit hash of the world seed and a voxel (integer mix; pure). */
function dressHash(seed, i) {
  let h = Math.imul((i + 0x632be5ab) ^ seed, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca77); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae3d); h ^= h >>> 16;
  return h >>> 0;
}
const isHot = (fl, ter, i) => (fl && (fl[i] & 15) > 8) || ter[i] === TER.LAVA;
/**
 * W7.4: the cavern props of level z (below the surface) by hash: entries p | kind << 16 | variant << 20 | phase << 22
 * into out (when given; entries past its length are counted, not written), in plane-index order; returns their count. A prop stands only on natural cavern floor: a
 * DRESS_TER voxel with no built floor and no fluid that the hold has never changed (its terrain equals the pristine
 * world's; without a pristine record, rough floor and cave moss count). The kind follows the place: beside magma an
 * ember crust or a magma bloom; on the ember layer (-11 and below) crusts, crystals and cones; by water drips and
 * glowmoss; under a wall to the north a stalactite fringe; on cave moss glowmoss; by a wall a stalagmite or (from -7)
 * a crystal; in the open a rare stalagmite or (from -9) a crystal. Reads s.L, s.seed and the pristine record; pure.
 */
export function placeDress(s, z, out) {
  if (!s || !s.L || z >= zS || z < 0) return 0;
  const L = s.L, ter = L.terrain, floor = L.floor, fl = L.fluid, base = z * PLANE, rel = z - zS;
  const pr = pristineOf(s), pter = pr && pr.layers && pr.layers.terrain && pr.layers.terrain.length === N ? pr.layers.terrain : null;
  const seed = (typeof s.seed === 'number' ? s.seed : 0) >>> 0;
  let n = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x, i = base + p, t = ter[i];
    if (!DRESS_TER[t] || (floor && floor[i]) || (fl && (fl[i] & 7))) continue;
    if (pter ? pter[i] !== t : t !== TER.ROUGH && t !== TER.MOSS) continue;
    const h = dressHash(seed, i), roll = h & 255, pick = (h >>> 8) & 255;
    if (roll >= 72) continue;   // the most any place gets (beside magma); the rest by context below
    const north = ter[i - W] === TER.ROCK;
    let rock = north || ter[i + W] === TER.ROCK || ter[i - 1] === TER.ROCK || ter[i + 1] === TER.ROCK;
    let hot = false, wet = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dy * W + dx;
      if (isHot(fl, ter, j)) hot = true;
      else if ((fl && (fl[j] & 7)) || ter[j] === TER.SHALLOW || ter[j] === TER.DEEP) wet = true;
    }
    let kind = -1;
    if (hot) kind = pick < 150 ? K_EMBERCRUST : K_MAGMABLOOM;
    else if (rel <= -11) { if (roll < 26) kind = pick < 70 ? K_EMBERCRUST : pick < 110 ? K_MAGMABLOOM : pick < 180 ? K_CRYSTAL : north ? K_STALACTITE : K_STALAGMITE; }
    else if (wet) { if (roll < 40) kind = north && pick < 130 ? K_DRIP : pick < 170 ? K_GLOWMOSS : K_STALAGMITE; }
    else if (north) { if (roll < 40) kind = pick < 150 ? K_STALACTITE : pick < 180 ? K_DRIP : K_STALAGMITE; }
    else if (t === TER.MOSS) { if (roll < 30) kind = pick < 180 ? K_GLOWMOSS : K_STALAGMITE; }
    else if (rock) { if (roll < 30) kind = rel <= -7 && pick >= 150 ? K_CRYSTAL : K_STALAGMITE; }
    else if (roll < 10) kind = rel <= -9 && pick >= 170 ? K_CRYSTAL : K_STALAGMITE;
    if (kind < 0) continue;
    if (out && n < out.length) out[n] = p | (kind << 16) | (((h >>> 16) % 3) << 20) | (((h >>> 24) & 7) << 22);
    n++;
  }
  return n;
}
