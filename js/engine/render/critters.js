// Life (owner C; W5.5, EMBERCROWN-WORLD.md 6.5 rows wind sway, debris and critters; 6.7 matrix; 6.8 budget).
// Cosmetic only: it reads the colony (terrain, plants, roofs, buildings, colonists) and ctx.atmos, and never
// writes state; its randomness is its own xorshift (never s.rng), seeded per spawn tile.
//
//   new CritterLayer()                      the entity layer owns one (render/entities.js)
//   .update(s, view, ctx, flames)           once per frame after the entity gather (flames: tile indexes)
//   .drawShadows(g) / .draw(g) / .drawEmissive(g)   under the entities, over them, and after the darkness
//                                           (one sheet, opaque draws: no alpha or composite state per frame)
//   .drawDebris(g, view)                    the screen-space debris over the entities (before the darkness)
//   .reset()                                drop every critter and mote (new state, level switch)
//   .st                                     counters: live, drawn, moving, emissive, debris, kinds (per kind
//                                           live), spawned (per kind, cumulative)
//
// Critters: a struct-of-arrays pool of CRIT_MAX (Float32 x, y, vx, vy, t, alt, life, aux; u8 kind, state, frame;
// u32 seed). x, y is the ground point (world units); alt lifts the body above it (its shadow stays on the
// ground). Spawned by biome, season, hour, view band and weather, off-screen for the bodies that fly or walk in
// (flocks, perching birds, butterflies, the heron, bats), in view for what appears from where it lives (fish
// rises, frogs from the marsh, fireflies, moths at lights, crickets by the rock, spores, motes, grit, sparks).
// 6.7: Default up to 48; Reduce motion perched and still only (birds, the heron, frogs and crickets set down in
// view, no animation, gone rather than flying off); Battery saver 12 and no emissive kinds; strategic zoom off.
// Debris: DEBRIS_MAX screen-space motes (leaves in Ashfall, petals in Thaw, flakes in a blizzard, dust in a
// drought, ash in an ashfall) that wrap at the view edges and move with the wind; surface only, off under Reduce
// motion, Battery saver and the strategic zoom.
// Cost: a few loops over typed arrays and one drawImage per drawn sprite from one sheet; no allocation per frame.
// v0.8 CAV: drawRuins(g) (called from drawShadows, under the entities) marks each found lost ruin on the view level with
// its art/caverns.js ruinSprite (looted ones emptied), while CAVERNS2 is on; at any zoom, Reduce motion included.

import { TILE, W, H, TER, ROOF, getBit } from '../../game/core/grid.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../game/core/time.js';
import { bandOfLevel } from '../art/vertical.js';
import { critterLayout, critterSheet, CF } from '../art/critters.js';
import { kindOf } from './atmos.js';
// ---- v0.8 CAV (exploring the caverns) ----
import { cav2On, ruinsOf, ruinsRec } from '../../game/world/ruins.js';
import { ruinSprite } from '../art/caverns.js';

const T = TILE, NPX = 2;
export const CRIT_MAX = 48, CRIT_SAVER = 12, DEBRIS_MAX = 32;
/** Critter kinds. */
export const CK = Object.freeze({ NONE: 0, FLOCK: 1, PERCH: 2, BUTTERFLY: 3, HERON: 4, FIREFLY: 5, MOTH: 6, BAT: 7, FISH: 8, FROG: 9, CRICKET: 10, SPORE: 11, MOTE: 12, GRIT: 13, SPARK: 14 });
export const CK_NAMES = Object.freeze(['none', 'flock', 'perch', 'butterfly', 'heron', 'firefly', 'moth', 'bat', 'fish', 'frog', 'cricket', 'spore', 'mote', 'grit', 'spark']);
const NK = CK_NAMES.length;
/** Kinds drawn in the emissive pass (after the darkness, `lighter`): none under Battery saver. */
export const EMISSIVE = Object.freeze([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1]);
/** Kinds that can sit still (the only ones under Reduce motion). */
export const STILL_OK = Object.freeze([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
/** Kinds that fly over the open ground and never show inside a room: flock, perching birds, butterfly, heron, bat. */
const OUTDOOR = Object.freeze([0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
/** Debris kinds. */
export const DK = Object.freeze({ NONE: 0, LEAF: 1, PETAL: 2, FLAKE: 3, DUST: 4, ASH: 5 });
const DEBRIS_F0 = [0, CF.LEAF_0, CF.PETAL_0, CF.FLAKE_0, CF.DUST_0, CF.ASH_0];
const DEBRIS_F1 = [0, CF.LEAF_1, CF.PETAL_1, CF.FLAKE_1, CF.DUST_1, CF.ASH_1];
const DEBRIS_FALL = [0, 14, 10, 34, 3, 8];   // world units per second

// states
const FREE = 0, MOVE = 1, LAND = 2, STILL = 3, FLEE = 4;
// terrain groups
const isWater = (t) => t === TER.SHALLOW || t === TER.DEEP;
const isWet = (t) => t === TER.MARSH || t === TER.SHALLOW;
const isGround = (t) => t === TER.GRASS || t === TER.MEADOW || t === TER.DIRT || t === TER.SAND || t === TER.RICH || t === TER.TILLED || t === TER.MOSS;
const isGreen = (t) => t === TER.GRASS || t === TER.MEADOW || t === TER.MARSH || t === TER.MOSS;
const isFloor = (t) => t !== TER.ROCK && t !== TER.VOID && t !== TER.AIR && t !== TER.LAVA && t !== TER.DEEP;

function hash3(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 2) || 0x2545f49; // 30 bits: a small integer, never a boxed number
}
const U = 1 / 1073741824; // rnd() and rndI() return 30-bit integers (no boxed double crosses a call): * U is 0..1
// presence sample slots
const P_WATER = 0, P_WET = 1, P_GROUND = 2, P_GREEN = 3, P_ROCKEDGE = 4, P_OPEN = 5, P_LAVA = 6, P_FLOOR = 7;

export class CritterLayer {
  constructor() {
    const N = CRIT_MAX;
    this.x = new Float32Array(N); this.y = new Float32Array(N); this.vx = new Float32Array(N); this.vy = new Float32Array(N);
    this.t = new Float32Array(N); this.alt = new Float32Array(N); this.life = new Float32Array(N); this.aux = new Float32Array(N);
    this.tx = new Float32Array(N); this.ty = new Float32Array(N);
    this.kind = new Uint8Array(N); this.state = new Uint8Array(N); this.frame = new Uint8Array(N); this.seed = new Uint32Array(N);
    this.dx = new Float32Array(DEBRIS_MAX); this.dy = new Float32Array(DEBRIS_MAX); this.dph = new Float32Array(DEBRIS_MAX);
    this.dKind = 0; this.dN = 0; this.dW = 0; this.dH = 0;
    this.weights = new Float32Array(NK); this.wSum = 0; this.want = 0; this.cap = CRIT_MAX;
    this.pres = new Uint16Array(8);
    this.r32 = new Uint32Array([0x2545f491]); this.count = 0;
    this.time = -1; this.dt = 0; this.cond = -1e9; this.cool = 0;
    this.s = null; this.lvl = -2; this.on = false; this.mining = false; this.hx = 0; this.hy = 0; this.reduce = false; this.battery = false;
    this.density = 1;                     // tools: a multiplier on the wanted count (the cap still holds)
    this.v = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this.flames = null; this.nFlame = 0;
    this.st = { live: 0, drawn: 0, moving: 0, emissive: 0, debris: 0, kinds: new Uint8Array(NK), spawned: new Uint32Array(NK), still: 0 };
    this.sheet = null; this.R = critterLayout().rects;
  }
  reset() { this.kind.fill(0); this.state.fill(FREE); this.dN = 0; this.cond = -1e9; this.st.live = 0; this.st.kinds.fill(0); }

  /** The layer's xorshift (choices): a 30-bit integer (times U for 0..1). */
  rnd() { const R = this.r32; let x = R[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; R[0] = x; return R[0] >>> 2; }
  /** Critter i's own xorshift (its motion): a 30-bit integer (times U for 0..1). */
  rndI(i) { const R = this.seed; let x = R[i]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; R[i] = x; return R[i] >>> 2; }

  // ---- conditions (twice a second): the kind weights and the wanted count ------------------------------------
  conditions(s, A) {
    const Wt = this.weights; Wt.fill(0);
    const tick = s.tick | 0, se = ((((tick / TICKS_PER_DAY) | 0) / DAYS_PER_SEASON) | 0) & 3, hour = ((tick % TICKS_PER_DAY) / TICKS_PER_HOUR) | 0;
    const day = 1 - A.night, p = A.rain > A.snowFall ? A.rain : A.snowFall, Pr = this.pres;
    this.sample(s);
    const biome = s.biome || (s.realm && s.realm.biome) || '';
    const fen = biome === 'fen' ? 1 : 0, ash = biome === 'ashlands' || biome === 'redscar' ? 1 : 0;
    let want = 0;
    if (A.rel >= 0) {
      const heights = A.rel > 0;
      if (day > 0.5 && p < 0.6) Wt[CK.FLOCK] = (se === 3 ? 0.6 : 1.4) * (ash ? 0.5 : 1);
      if (!heights && day > 0.5 && p < 0.4 && Pr[P_GROUND]) Wt[CK.PERCH] = se === 3 ? 1.5 : 3;
      if (!heights && day > 0.6 && p < 0.1 && A.wind < 0.6 && se <= 2 && Pr[P_GREEN]) Wt[CK.BUTTERFLY] = se === 1 ? 3 : se === 0 ? 2 : 0.5;
      if (!heights && day > 0.4 && p < 0.5 && (Pr[P_WET] || Pr[P_WATER])) Wt[CK.HERON] = fen ? 1.2 : 0.5;
      if (!heights && A.night > 0.6 && p < 0.2 && se <= 2 && Pr[P_GREEN]) Wt[CK.FIREFLY] = se === 1 ? 6 : 3;
      if (!heights && A.night > 0.5 && se !== 3 && this.nFlame) Wt[CK.MOTH] = 3;
      if (A.night > 0.3 && se !== 3 && p < 0.5) Wt[CK.BAT] = A.dawnDusk > 0.2 && hour >= 12 ? 4 : A.night > 0.8 ? 1 : 0;
      if (!heights && Pr[P_WATER]) Wt[CK.FISH] = A.dawnDusk > 0.2 ? 3 : 1.5;
      if (!heights && se !== 3 && (A.wet > 0.25 || fen) && Pr[P_WET]) Wt[CK.FROG] = fen ? 3 : 2;
      want = day > 0.5 ? 16 : 24;
    } else {
      const band = bandOfLevel(A.rel).id, cavern = band.startsWith('cavern'), ember = band === 'ember' || band === 'hollow';
      Wt[CK.MOTE] = Pr[P_OPEN] ? 4 : this.nFlame ? 1.5 : 0;
      if (this.mining) Wt[CK.GRIT] = 2;
      if (!ember && Pr[P_ROCKEDGE]) Wt[CK.CRICKET] = cavern ? 2 : 1.5;
      if (cavern && Pr[P_FLOOR]) Wt[CK.SPORE] = 5;
      if (ember && Pr[P_FLOOR]) Wt[CK.SPARK] = Pr[P_LAVA] ? 6 : 3;
      if (cavern && Pr[P_WATER]) Wt[CK.FISH] = 1;
      want = cavern || ember ? 26 : 12;
    }
    let sum = 0;
    for (let k = 1; k < NK; k++) {
      if (this.battery && EMISSIVE[k]) Wt[k] = 0;
      if (this.reduce && !STILL_OK[k]) Wt[k] = 0;
      sum += Wt[k];
    }
    this.wSum = sum;
    this.cap = this.battery ? CRIT_SAVER : CRIT_MAX;
    const w = Math.round(want * this.density);
    this.want = sum > 0 ? (w < this.cap ? w : this.cap) : 0;
    if (this.reduce && this.want > 10) this.want = 10;
    // debris (6.5): the kind and how many of the 32
    let dk = DK.NONE, dn = 0;
    if (A.rel >= 0 && !this.reduce && !this.battery) {
      const wk = kindOf(s, tick);
      if (wk === 'ashfall') { dk = DK.ASH; dn = 0.8; }
      else if (wk === 'blizzard') { dk = DK.FLAKE; dn = 0.4 + 0.6 * A.snowFall; }
      else if (wk === 'drought') { dk = DK.DUST; dn = 0.3 + 0.6 * A.wind; }
      else if (se === 2 && p < 0.5) { dk = DK.LEAF; dn = 0.25 + 0.75 * A.wind; }
      else if (se === 0 && p < 0.3 && day > 0.5) { dk = DK.PETAL; dn = 0.15 + 0.5 * A.wind; }
    }
    if (dk !== this.dKind) { this.dKind = dk; this.dN = 0; }
    const n = Math.round(DEBRIS_MAX * dn);
    if (n > this.dN) for (let k = this.dN; k < n; k++) { this.dx[k] = (this.rnd() * U) * 4096; this.dy[k] = (this.rnd() * U) * 4096; this.dph[k] = (this.rnd() * U) * 6.28; }
    this.dN = n > DEBRIS_MAX ? DEBRIS_MAX : n;
  }

  /** 48 random view tiles: which terrain groups are on screen (the weights need a pond for a heron). */
  sample(s) {
    const Pr = this.pres, L = s.L, v = this.v; Pr.fill(0);
    const tx0 = Math.max(0, (v.x0 / T) | 0), tx1 = Math.min(W - 1, (v.x1 / T) | 0), ty0 = Math.max(0, (v.y0 / T) | 0), ty1 = Math.min(H - 1, (v.y1 / T) | 0);
    if (tx1 < tx0 || ty1 < ty0) return;
    for (let k = 0; k < 48; k++) {
      const tx = tx0 + (((this.rnd() * U) * (tx1 - tx0 + 1)) | 0), ty = ty0 + (((this.rnd() * U) * (ty1 - ty0 + 1)) | 0), i = ty * W + tx, t = L.terrain[i];
      if (L.fog && !getBit(L.fog, i)) continue;   // unseen: nothing lives there for the player yet
      if (isWater(t)) Pr[P_WATER]++;
      if (isWet(t)) Pr[P_WET]++;
      if (isGround(t) && L.roof[i] === ROOF.OPEN) Pr[P_GROUND]++;
      if (isGreen(t) && L.roof[i] === ROOF.OPEN) Pr[P_GREEN]++;
      if (t === TER.LAVA) Pr[P_LAVA]++;
      if (isFloor(t)) { Pr[P_FLOOR]++; if (L.roof[i] === ROOF.OPEN) Pr[P_OPEN]++; if (this.rockNext(L, tx, ty)) Pr[P_ROCKEDGE]++; }
    }
  }
  rockNext(L, tx, ty) {
    return (tx > 0 && L.terrain[ty * W + tx - 1] === TER.ROCK) || (tx < W - 1 && L.terrain[ty * W + tx + 1] === TER.ROCK)
      || (ty > 0 && L.terrain[(ty - 1) * W + tx] === TER.ROCK) || (ty < H - 1 && L.terrain[(ty + 1) * W + tx] === TER.ROCK);
  }
  /** Nothing tall stands on the 2 tiles below (tx, ty) nor on it (a critter drawn over the entities stays honest). */
  clearBelow(s, tx, ty) {
    const L = s.L, occ = s.rt && s.rt.occ;
    for (let d = 0; d <= 2; d++) {
      const yy = ty + d; if (yy >= H) break;
      const i = yy * W + tx;
      if (L.plant[i] || (occ && occ[i] >= 0)) return false;
    }
    return true;
  }
  /** A colonist or foe within r world units of (x, y) on this level (x, y whole world units: no boxed double). */
  near(s, x, y, r) {
    const r2 = r * r, lz = this.lvl;
    for (let k = 0; k < 2; k++) {
      const A = k ? s.foes : s.col;
      if (!A) continue;
      for (let j = 0; j < A.length; j++) { const e = A[j]; if (lz >= 0 && (e.z | 0) !== lz) continue; const dx = e.x - x, dy = e.y - y; if (dx * dx + dy * dy <= r2) return true; }
    }
    return false;
  }
  /** A random tile in the view (inset by 1) that passes the kind's test, or -1 (8 tries). */
  pick(s, k) {
    const L = s.L, v = this.v;
    const tx0 = Math.max(0, ((v.x0 / T) | 0) + 1), tx1 = Math.min(W - 1, ((v.x1 / T) | 0) - 1), ty0 = Math.max(0, ((v.y0 / T) | 0) + 1), ty1 = Math.min(H - 3, ((v.y1 / T) | 0) - 1);
    if (tx1 < tx0 || ty1 < ty0) return -1;
    if (k === CK.GRIT) { // a rock face within 2 tiles of a miner in view
      const C = s.col, lz = this.lvl;
      for (let n = 0; n < 8; n++) {
        const c = C[((this.rnd() * U) * C.length) | 0];
        if (!c || !c.job || c.job.type !== 'mine' || (lz >= 0 && (c.z | 0) !== lz)) continue;
        const tx = ((c.x / T) | 0) + (((this.rnd() * U) * 5) | 0) - 2, ty = ((c.y / T) | 0) + (((this.rnd() * U) * 5) | 0) - 2;
        if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) continue;
        const i = ty * W + tx;
        if (L.terrain[i] === TER.ROCK && isFloor(L.terrain[i + W]) && !(L.fog && !getBit(L.fog, i + W))) return i;
      }
      return -1;
    }
    for (let n = 0; n < 8; n++) {
      if (k === CK.MOTH || (k === CK.MOTE && !this.pres[P_OPEN])) { // at a light in view
        if (!this.nFlame) return -1;
        const i = this.flames[((this.rnd() * U) * this.nFlame) | 0], fx = i % W, fy = (i / W) | 0;
        if (fx >= tx0 - 1 && fx <= tx1 + 1 && fy >= ty0 - 1 && fy <= ty1 + 1) return i;
        continue;
      }
      const tx = tx0 + (((this.rnd() * U) * (tx1 - tx0 + 1)) | 0), ty = ty0 + (((this.rnd() * U) * (ty1 - ty0 + 1)) | 0), i = ty * W + tx, t = L.terrain[i];
      if (L.fog && !getBit(L.fog, i)) continue;
      const open = L.roof[i] === ROOF.OPEN;
      switch (k) {
        case CK.PERCH: if (isGround(t) && open && this.clearBelow(s, tx, ty) && !this.near(s, tx * T + 16, ty * T + 16, 96)) return i; break;
        case CK.HERON: if (isWet(t) && open && this.clearBelow(s, tx, ty) && !this.near(s, tx * T + 16, ty * T + 16, 128)) return i; break;
        case CK.FIREFLY: if (isGreen(t) && open) return i; break;
        case CK.FISH: if (isWater(t) && !(s.rt && s.rt.occ && s.rt.occ[i] >= 0)) return i; break;   // not on a bridge
        case CK.FROG: if (isWet(t) && this.clearBelow(s, tx, ty) && !this.near(s, tx * T + 16, ty * T + 16, 64)) return i; break;
        case CK.BAT: if (t === TER.ROCK && ty > 0 && isFloor(L.terrain[i + W]) && L.roof[i + W] === ROOF.OPEN) return i; break;
        case CK.CRICKET: if (isFloor(t) && !isWater(t) && this.rockNext(L, tx, ty) && this.clearBelow(s, tx, ty)) return i; break;
        case CK.SPORE: if (isFloor(t) && !isWater(t)) return i; break;
        case CK.MOTE: if (isFloor(t) && open) return i; break;
        case CK.SPARK: if (t === TER.LAVA || (!this.pres[P_LAVA] && isFloor(t))) return i; break;
        default: return i;
      }
    }
    return -1;
  }
  free() { for (let i = 0; i < CRIT_MAX; i++) if (!this.kind[i]) return i; return -1; }
  /** A start point off-screen: from the edge facing -(this.hx, this.hy), with a spread across the view. */
  edge(i) {
    const hx = this.hx, hy = this.hy, v = this.v, cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, hw = (v.x1 - v.x0) / 2, hh = (v.y1 - v.y0) / 2;
    const r = Math.sqrt(hw * hw + hh * hh) + 48, sp = ((this.rndI(i) * U) - 0.5) * 1.6;
    this.x[i] = cx - hx * r - hy * sp * hw; this.y[i] = cy - hy * r + hx * sp * hh;
  }
  /** Start critter i of kind k (the tile is its seed; the caller places it). */
  born(i, k, tile) {
    this.kind[i] = k; this.state[i] = MOVE; this.seed[i] = hash3(tile, k, ++this.count);
    this.x[i] = 0; this.y[i] = 0; this.vx[i] = 0; this.vy[i] = 0; this.t[i] = (this.rndI(i) * U) * 6.28; this.alt[i] = 0; this.aux[i] = 0;
    this.tx[i] = 0; this.ty[i] = 0; this.life[i] = 10; this.frame[i] = 0;
    this.st.spawned[k]++;
  }

  /** One spawn: a kind by weight, then its place. */
  spawn(s, A) {
    let r = (this.rnd() * U) * this.wSum, k = 1;
    for (; k < NK; k++) { r -= this.weights[k]; if (r < 0) break; }
    if (k >= NK) return;
    if (k === CK.HERON && this.st.kinds[CK.HERON]) return;   // one heron at a time
    const i = this.free(); if (i < 0) return;
    const still = this.reduce;
    if (k === CK.FLOCK) {
      const n = 3 + (((this.rnd() * U) * 3) | 0);
      const a = A.wind > 0.3 ? Math.atan2(A.windY, A.windX) + ((this.rnd() * U) - 0.5) * 0.6 : (this.rnd() * U) * 6.283;
      const hx = Math.cos(a), hy = Math.sin(a), sp = 70 + (this.rnd() * U) * 30;
      this.born(i, k, (this.count * 31) & 0xffff); this.hx = hx; this.hy = hy; this.edge(i);
      const x0 = this.x[i], y0 = this.y[i], alt = 70 + (this.rnd() * U) * 50;
      for (let m = 0, j = i; m < n && j >= 0 && this.st.live + m < this.cap; m++, j = this.free()) {
        if (m) this.born(j, k, (this.count * 31) & 0xffff);
        this.x[j] = x0 - hx * m * 14 + (m ? ((this.rndI(j) * U) - 0.5) * 22 : 0); this.y[j] = y0 - hy * m * 14 + (m ? ((this.rndI(j) * U) - 0.5) * 22 : 0);
        this.vx[j] = hx * sp; this.vy[j] = hy * sp; this.alt[j] = alt + ((this.rndI(j) * U) - 0.5) * 16; this.life[j] = 40;
      }
      return;
    }
    if (k === CK.BUTTERFLY) {
      const a = (this.rnd() * U) * 6.283, hx = Math.cos(a), hy = Math.sin(a), sp = 16 + (this.rnd() * U) * 12;
      this.born(i, k, (this.count * 17) & 0xffff); this.hx = hx; this.hy = hy; this.edge(i);
      this.vx[i] = hx * sp; this.vy[i] = hy * sp; this.alt[i] = 10 + (this.rndI(i) * U) * 10; this.life[i] = 60;
      this.frame[i] = (this.rndI(i) * U) < 0.5 ? 0 : 2;   // the wing colouring
      return;
    }
    const tile = this.pick(s, k);
    if (tile < 0 && k === CK.BAT) { // no cavern mouth in view: in from the edge
      const a = (this.rnd() * U) * 6.283, hx = Math.cos(a), hy = Math.sin(a);
      this.born(i, k, (this.count * 13) & 0xffff); this.hx = hx; this.hy = hy; this.edge(i);
      this.vx[i] = hx * 75; this.vy[i] = hy * 75; this.alt[i] = 50; this.life[i] = 14;
      return;
    }
    if (tile < 0) return;
    const gx = (tile % W + 0.5) * T, gy = (((tile / W) | 0) + 0.5) * T;
    this.born(i, k, tile);
    this.x[i] = gx; this.y[i] = gy; this.tx[i] = gx; this.ty[i] = gy;
    switch (k) {
      case CK.PERCH: case CK.HERON: {
        this.tx[i] = gx + ((this.rndI(i) * U) - 0.5) * 12; this.ty[i] = gy + ((this.rndI(i) * U) - 0.5) * 8;
        this.life[i] = k === CK.HERON ? 30 + (this.rndI(i) * U) * 30 : 15 + (this.rndI(i) * U) * 25;
        if (still) { this.x[i] = this.tx[i]; this.y[i] = this.ty[i]; this.state[i] = STILL; break; }
        const a = (this.rndI(i) * U) * 6.283; this.hx = Math.cos(a); this.hy = Math.sin(a); this.edge(i);
        this.alt[i] = k === CK.HERON ? 90 : 70; this.state[i] = LAND;
        break;
      }
      case CK.FROG: case CK.CRICKET:
        this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * 14; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * 10;
        this.life[i] = 15 + (this.rndI(i) * U) * 15; this.state[i] = STILL; this.aux[i] = 1 + (this.rndI(i) * U) * 3;
        break;
      case CK.FIREFLY:
        this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * T; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * T;
        this.alt[i] = 6 + (this.rndI(i) * U) * 14; this.life[i] = 6 + (this.rndI(i) * U) * 6;
        break;
      case CK.MOTH: case CK.MOTE:
        this.tx[i] = gx; this.ty[i] = gy - 8; this.aux[i] = 8 + (this.rndI(i) * U) * 10; this.life[i] = 8 + (this.rndI(i) * U) * 8;
        if (k === CK.MOTE) { this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * T; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * T; this.alt[i] = 4 + (this.rndI(i) * U) * 24; this.life[i] = 4 + (this.rndI(i) * U) * 4; }
        break;
      case CK.BAT: {
        this.y[i] = gy + T; this.alt[i] = 20; this.life[i] = 12;
        const a = -1.57 + ((this.rndI(i) * U) - 0.5) * 2.4; this.vx[i] = Math.cos(a) * 70; this.vy[i] = Math.sin(a) * 40;
        break;
      }
      case CK.FISH: this.life[i] = 1.4; this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * 16; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * 10; break;
      case CK.SPORE: this.alt[i] = 2; this.life[i] = 5 + (this.rndI(i) * U) * 4; this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * T; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * T; break;
      case CK.GRIT: this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * 20; this.y[i] = gy + T * 0.6; this.alt[i] = 22; this.life[i] = 0.8; break;
      case CK.SPARK: this.alt[i] = 0; this.life[i] = 1 + (this.rndI(i) * U) * 1.5; this.x[i] = gx + ((this.rndI(i) * U) - 0.5) * T; this.y[i] = gy + ((this.rndI(i) * U) - 0.5) * T; break;
      default: break;
    }
  }

  /** Once per frame: the settings, the conditions, one spawn try, and every critter's step. */
  update(s, view, ctx, flames) {
    const A = ctx && ctx.atmos;
    const st = this.st;
    const time = ctx ? ctx.time : 0;
    this.dt = this.time < 0 ? 0 : time - this.time; if (this.dt < 0 || this.dt > 0.1) this.dt = this.dt < 0 ? 0 : 0.1;
    this.time = time;
    const lvl = s.__lvl === undefined ? -1 : s.__lvl;
    if (s !== this.s || lvl !== this.lvl) { this.reset(); this.s = s; this.lvl = lvl; }
    const v = this.v; v.x0 = view.x0; v.y0 = view.y0; v.x1 = view.x1; v.y1 = view.y1;
    this.on = !!A && !A.strategic && view.z >= 0.5;
    if (!this.on) { if (st.live) this.reset(); this.dN = 0; st.drawn = st.moving = st.emissive = st.debris = 0; return; }
    const reduce = !!A.reduce, battery = !!A.battery;
    if (reduce !== this.reduce || battery !== this.battery) { this.reduce = reduce; this.battery = battery; this.reset(); }
    this.flames = flames; this.nFlame = flames ? flames.length : 0;
    if (time - this.cond >= 0.5) {
      this.cond = time;
      this.mining = false;
      if (A.rel < 0) for (let j = 0; j < s.col.length; j++) { const c = s.col[j]; if ((lvl < 0 || (c.z | 0) === lvl) && c.job && c.job.type === 'mine' && c.x > v.x0 && c.x < v.x1 && c.y > v.y0 && c.y < v.y1) { this.mining = true; break; } }
      this.conditions(s, A);
    }
    this.cool -= this.dt;
    if (this.cool <= 0 && st.live < this.want && st.live < this.cap) { this.spawn(s, A); this.cool = reduce ? 0.05 : 0.12; }
    this.step(s, A);
  }

  step(s, A) {
    const dt = this.dt, v = this.v, st = this.st, K = this.kind, S = this.state;
    const mx0 = v.x0 - 240, mx1 = v.x1 + 240, my0 = v.y0 - 240, my1 = v.y1 + 240;
    let live = 0; st.kinds.fill(0);
    for (let i = 0; i < CRIT_MAX; i++) {
      const k = K[i];
      if (!k) continue;
      if (this.battery && EMISSIVE[k]) { K[i] = 0; continue; }
      this.life[i] -= dt; this.t[i] += dt;
      let gone = false;
      switch (k) {
        case CK.FLOCK: case CK.BUTTERFLY: {
          if (k === CK.BUTTERFLY && dt > 0) { this.vx[i] += ((this.rndI(i) * U) - 0.5) * 40 * dt + A.windX * 10 * dt; this.vy[i] += ((this.rndI(i) * U) - 0.5) * 40 * dt + A.windY * 10 * dt; }
          this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
          if (this.life[i] < 0 || this.x[i] < mx0 || this.x[i] > mx1 || this.y[i] < my0 || this.y[i] > my1) gone = true;
          break;
        }
        case CK.PERCH: case CK.HERON: {
          const S0 = S[i];
          if (S0 === LAND) {
            const dx = this.tx[i] - this.x[i], dy = this.ty[i] - this.y[i], d = Math.sqrt(dx * dx + dy * dy), sp = k === CK.HERON ? 55 : 85;
            if (d <= sp * dt + 0.5 || dt <= 0 && d < 1) { this.x[i] = this.tx[i]; this.y[i] = this.ty[i]; this.alt[i] = 0; S[i] = STILL; this.t[i] = 0; }
            else { const f = (sp * dt) / d; this.x[i] += dx * f; this.y[i] += dy * f; const a = d * 0.35; this.alt[i] = a < this.alt[i] ? a : this.alt[i]; this.vx[i] = dx; }
            if (this.near(s, this.tx[i] | 0, this.ty[i] | 0, k === CK.HERON ? 112 : 72)) this.flee(i);
          } else if (S0 === STILL) {
            if (this.near(s, this.x[i] | 0, this.y[i] | 0, k === CK.HERON ? 96 : 56) || this.life[i] < 0) { if (this.reduce) gone = true; else this.flee(i); }
          } else {
            this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.alt[i] += 60 * dt;
            if (this.x[i] < mx0 || this.x[i] > mx1 || this.y[i] < my0 || this.y[i] > my1 || this.t[i] > 12) gone = true;
          }
          break;
        }
        case CK.FROG: case CK.CRICKET: {
          if (this.life[i] < 0 || this.near(s, this.x[i] | 0, this.y[i] | 0, 40)) { gone = true; break; }
          if (this.reduce) break;
          if (S[i] === STILL) {
            this.aux[i] -= dt;
            if (this.aux[i] <= 0) { const a = (this.rndI(i) * U) * 6.283; this.vx[i] = Math.cos(a) * 48; this.vy[i] = Math.sin(a) * 30; S[i] = MOVE; this.aux[i] = 0.25; }
          } else {
            this.aux[i] -= dt; this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
            const u = this.aux[i] / 0.25; this.alt[i] = 6 * 4 * u * (1 - u);
            if (this.aux[i] <= 0) { S[i] = STILL; this.alt[i] = 0; this.aux[i] = 1.5 + (this.rndI(i) * U) * 3; }
          }
          break;
        }
        case CK.FIREFLY: {
          if (dt > 0) { this.vx[i] += ((this.rndI(i) * U) - 0.5) * 30 * dt; this.vy[i] += ((this.rndI(i) * U) - 0.5) * 30 * dt; this.vx[i] *= 0.98; this.vy[i] *= 0.98; }
          this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt;
          if (this.life[i] < 0) gone = true;
          break;
        }
        case CK.MOTH: case CK.MOTE: {
          if (k === CK.MOTH) { const a = this.t[i] * (4 + (this.seed[i] & 3)); this.x[i] = this.tx[i] + Math.cos(a) * this.aux[i]; this.y[i] = this.ty[i] + Math.sin(a * 1.3) * this.aux[i] * 0.5; this.alt[i] = 10 + Math.sin(a * 0.7) * 4; }
          else { this.alt[i] += Math.sin(this.t[i] * 1.3 + (this.seed[i] & 7)) * 3 * dt; this.x[i] += (0.5 + A.windX) * 3 * dt; }
          if (this.life[i] < 0) gone = true;
          break;
        }
        case CK.BAT: {
          if (dt > 0 && (this.rndI(i) * U) < dt * 2.5) { const a = Math.atan2(this.vy[i], this.vx[i]) + ((this.rndI(i) * U) - 0.5) * 2.2, sp = 60 + (this.rndI(i) * U) * 30; this.vx[i] = Math.cos(a) * sp; this.vy[i] = Math.sin(a) * sp; }
          this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; if (this.alt[i] < 60) this.alt[i] += 30 * dt;
          if (this.life[i] < 0 || this.x[i] < mx0 || this.x[i] > mx1 || this.y[i] < my0 || this.y[i] > my1) gone = true;
          break;
        }
        case CK.SPORE: this.alt[i] += 5 * dt; this.x[i] += Math.sin(this.t[i] * 1.7 + (this.seed[i] & 7)) * 4 * dt; if (this.life[i] < 0) gone = true; break;
        case CK.SPARK: this.alt[i] += 28 * dt; this.x[i] += (Math.sin(this.t[i] * 5 + (this.seed[i] & 7)) * 10 + A.windX * 12) * dt; if (this.life[i] < 0) gone = true; break;
        case CK.GRIT: this.alt[i] -= 30 * dt; if (this.alt[i] <= 0 || this.life[i] < 0) gone = true; break;
        default: if (this.life[i] < 0) gone = true; break;
      }
      if (gone) { K[i] = 0; S[i] = FREE; continue; }
      live++; st.kinds[k]++;
    }
    st.live = live;
  }
  flee(i) {
    const a = (this.rndI(i) * U) * 6.283, sp = this.kind[i] === CK.HERON ? 70 : 110;
    this.vx[i] = Math.cos(a) * sp; this.vy[i] = Math.sin(a) * sp - 20; this.state[i] = FLEE; this.t[i] = 0;
  }

  /** The sheet frame critter i shows now (and whether it is moving). */
  frameOf(i) {
    const k = this.kind[i], t = this.t[i], S = this.state[i], still = this.reduce;
    switch (k) {
      case CK.FLOCK: { const c = (t * 7) % 6; return c < 2 ? CF.BIRD_UP : c < 4 ? CF.BIRD_DOWN : CF.BIRD_GLIDE; }
      case CK.PERCH: return S === STILL ? (!still && ((t * 1.3 + (this.seed[i] & 3)) % 3) > 2.4 ? CF.PERCH_PECK : CF.PERCH) : (((t * 9) | 0) & 1 ? CF.PERCH_FLY : CF.PERCH);
      case CK.BUTTERFLY: return (this.frame[i] ? CF.FLY_B_OPEN : CF.FLY_A_OPEN) + (((t * 8) | 0) & 1);
      case CK.HERON: return S === STILL && !still && ((t * 0.5 + (this.seed[i] & 7) * 0.13) % 4) > 3.6 ? CF.HERON_STRIKE : CF.HERON;
      case CK.FIREFLY: return Math.sin(t * 2.6 + (this.seed[i] & 15)) > 0.2 ? CF.FIREFLY_ON : CF.FIREFLY_DIM;
      case CK.MOTH: return ((t * 12) | 0) & 1 ? CF.MOTH_SHUT : CF.MOTH_OPEN;
      case CK.BAT: return ((t * 10) | 0) & 1 ? CF.BAT_DOWN : CF.BAT_UP;
      case CK.FISH: return t < 0.35 ? CF.RISE_0 : t < 0.8 ? CF.RISE_1 : CF.RISE_2;
      case CK.FROG: return S === MOVE ? CF.FROG_HOP : CF.FROG;
      case CK.CRICKET: return S === MOVE ? CF.CRICKET_HOP : CF.CRICKET;
      case CK.SPORE: return this.life[i] > 1.2 && Math.sin(t * 3 + (this.seed[i] & 7)) > -0.4 ? CF.SPORE_ON : CF.SPORE_DIM;
      case CK.SPARK: return this.life[i] > 0.5 ? CF.SPARK_ON : CF.SPARK_DIM;
      case CK.MOTE: return CF.MOTE;
      case CK.GRIT: return CF.GRIT;
      default: return CF.MOTE;
    }
  }
  /** Draw frame f with its anchor at art px (ax, ay) (integers: world / NPX, rounded by the caller). */
  blit(g, f, ax, ay) {
    const R = this.R, o = f * 6, w = R[o + 2], h = R[o + 3];
    g.drawImage(this.sheet, R[o], R[o + 1], w, h, (ax - R[o + 4]) * NPX, (ay - R[o + 5]) * NPX, w * NPX, h * NPX);
  }
  inView(i, pad) { const v = this.v, x = this.x[i], y = this.y[i] - this.alt[i]; return x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad + this.alt[i]; }

  /** v0.8 CAV: the found ruins of the view level (ground marks, under the entities). */
  drawRuins(g) {
    const s = this.s, r = s && s.colony && cav2On() ? ruinsRec(s) : null;
    this.st.ruins = 0;
    if (!r || !r.found.length || this.lvl < 0) return;
    const v = this.v, T2 = T * 2;
    for (const ru of ruinsOf(s)) {
      if (ru.z !== this.lvl) continue;
      const x = ((ru.at % W) + 0.5) * T, y = ((((ru.at % (W * H)) / W) | 0) + 0.5) * T;
      if (x < v.x0 - T2 || x > v.x1 + T2 || y < v.y0 - T2 || y > v.y1 + T2) continue;
      if (!r.found.some((f) => f[0] === ru.key)) continue;
      const sp = ruinSprite(ru.kind, (ru.seed % 3) + (r.looted.includes(ru.key) ? 3 : 0));
      g.drawImage(sp.c, Math.round(x - sp.ax), Math.round(y + 8 - sp.ay), sp.w, sp.h);
      this.st.ruins++;
    }
  }
  /** Flies outdoors only: nothing of it shows inside a roofed room (its shadow there looked like dirt on the floor, a bird like a web). */
  indoors(x, y) {
    const L = this.s && this.s.L, tx = Math.floor(x / T), ty = Math.floor(y / T);
    return !!L && !!L.roof && tx >= 0 && ty >= 0 && tx < W && ty < H && L.roof[ty * W + tx] !== ROOF.OPEN;
  }
  /** What lies on the ground, under the entities: the shadows of what flies and the rings where a fish rose. */
  drawShadows(g) {
    this.drawRuins(g);   // v0.8 CAV
    this.st.drawn = this.st.moving = this.st.still = 0;
    if (!this.on || !this.st.live) return;
    if (!this.sheet && !(this.sheet = critterSheet())) return;
    // the shadow frame has its thin alpha baked in: no alpha state change per frame
    for (let i = 0; i < CRIT_MAX; i++) {
      const k = this.kind[i];
      if (k === CK.FISH && this.inView(i, 24)) { this.blit(g, this.frameOf(i), Math.round(this.x[i] * 0.5), Math.round(this.y[i] * 0.5)); this.st.drawn++; this.st.moving++; continue; }
      if ((k !== CK.FLOCK && k !== CK.PERCH && k !== CK.HERON) || this.alt[i] < 8 || !this.inView(i, 16) || this.indoors(this.x[i], this.y[i])) continue;
      this.blit(g, CF.SHADOW, Math.round(this.x[i] * 0.5), Math.round(this.y[i] * 0.5));
    }
  }
  /** The bodies (over the entities, under the darkness). */
  draw(g) {
    const st = this.st;
    if (!this.on || !st.live) return;
    if (!this.sheet && !(this.sheet = critterSheet())) return;
    for (let i = 0; i < CRIT_MAX; i++) {
      const k = this.kind[i];
      if (!k || k === CK.FISH || EMISSIVE[k] || !this.inView(i, 24)) continue;
      if (OUTDOOR[k] && this.indoors(this.x[i], this.y[i] - this.alt[i])) continue;
      this.blit(g, this.frameOf(i), Math.round(this.x[i] * 0.5), Math.round((this.y[i] - this.alt[i]) * 0.5));
      st.drawn++;
      if (this.state[i] === STILL) st.still++; else st.moving++;
    }
  }
  /**
   * The emissive kinds (fireflies, spores, sparks) after the darkness: their light pixels (flame, gold, teal,
   * frost) drawn over the dark read as glowing; drawn opaque (no composite switch: it breaks the draw batching).
   */
  drawEmissive(g) {
    const st = this.st; st.emissive = 0;
    if (!this.on || !st.live || this.battery || !this.sheet) return;
    for (let i = 0; i < CRIT_MAX; i++) {
      const k = this.kind[i];
      if (!k || !EMISSIVE[k] || !this.inView(i, 16)) continue;
      this.blit(g, this.frameOf(i), Math.round(this.x[i] * 0.5), Math.round((this.y[i] - this.alt[i]) * 0.5));
      st.emissive++; st.drawn++; st.moving++;
    }
  }

  /** The debris motes: positions in view space, wrapped at the view edges, moved by the wind. */
  drawDebris(g, view, ctx) {
    const st = this.st; st.debris = 0;
    const n = this.dN;
    if (!this.on || !n || this.reduce || this.battery) return;
    if (!this.sheet && !(this.sheet = critterSheet())) return;
    const A = ctx.atmos, dt = this.dt, vw = view.x1 - view.x0, vh = view.y1 - view.y0, dk = this.dKind;
    if (vw <= 0 || vh <= 0) return;
    const fall = DEBRIS_FALL[dk], wx = A.windX * 90 * A.gust, wy = A.windY * 40, t = this.time;
    const f0 = DEBRIS_F0[dk], f1 = DEBRIS_F1[dk];
    for (let k = 0; k < n; k++) {
      const ph = this.dph[k];
      let x = this.dx[k] + (wx + Math.sin(t * 1.9 + ph) * 10) * dt, y = this.dy[k] + (fall + wy + Math.cos(t * 1.3 + ph) * 4) * dt;
      x %= vw; if (x < 0) x += vw; y %= vh; if (y < 0) y += vh;
      this.dx[k] = x; this.dy[k] = y;
      if (this.indoors(view.x0 + x, view.y0 + y)) continue;   // petals and leaves stay outside too
      this.blit(g, ((t * 3 + ph) | 0) & 1 ? f1 : f0, Math.round((view.x0 + x) * 0.5), Math.round((view.y0 + y) * 0.5));
    }
    st.debris = n;
  }
}
