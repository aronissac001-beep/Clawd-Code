// Water effects (track WATER of the v0.7 content pass): the live, cosmetic water of the view level, drawn by the fluid
// layer (render/fluids.js) after its depth fills. Render-only: it reads s.L.fluid, s.L.terrain, s.bld, s.col, the item
// index and the sim's mist record (s.colony.world.mist, js/game/world/mist.js), and writes nothing the sim reads.
//
//   flow     current streaks along the depth slope of moving water (none on a level pool), wet edges on dry ground
//            beside water, slow rings on still deep water;
//   falls    a falling sheet on every level a fall passes (a hole tile with water in it or beside it (the
//            lip), or under falling water higher up the same open column, MAX_UP levels at most), and a foam pool with spray where it lands (a floored tile
//            under a falling column);
//   fountains jets and a ring of drops over a running spray basin, tiered fountain or decor fountain;
//   mist     the sim's mist field as one soft drifting haze (1 px per tile, scaled up smooth: no tile edges);
//   splashes a ring of drops when a colonist steps into water at least 2 deep or an item lands in water (a ring buffer).
//
// Reduce motion: everything holds still (streaks, sheets and haze at rest; no ripples, spray or splashes). Battery
// saver: no ripples, spray or splashes. Allocation-free per frame: fixed typed
// arrays, colour strings built at load, the fountain list rebuilt only when s.bld changes length.

import { TILE, W, H, PLANE, N, TER, DX4, DY4 } from '../../game/core/grid.js';
import { KPAL as PAL } from '../art/kindled.js';   // the falls wear the tones of the drawn water
import { structDef } from '../../game/world/defs.js';

const T = TILE;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgba = (h, a) => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };

const STREAK = rgba(PAL.mist, 0.42), STREAK2 = rgba(PAL.shallow, 0.55);
const WETEDGE = rgba(PAL.deep, 0.32);
const RING = rgba(PAL.mist, 0.30);
const SHEET = rgba(PAL.shallow, 0.78), SHEET_D = rgba(PAL.water, 0.85), SHEET_S = rgba(PAL.bone, 0.65), SHEET_E = rgba(PAL.deep, 0.55);
const FOAM = rgba(PAL.bone, 0.70), FOAM2 = rgba(PAL.mist, 0.55), SPRAY = rgba(PAL.bone, 0.80);
/** The foam where a fall lands, as rows of a round pool: [x, y, w, h] in the tile. */
const POOL = [[2, 2, 10], [4, 4, 6], [8, 16, 2], [24, 4, 6], [28, 2, 10]];   // the round pool of one tile, in bands: top, height, inset at each end
const MIST_RGB = hex(PAL.mist);
const JET = rgba(PAL.mist, 0.85), DROP = rgba(PAL.shallow, 0.9);
const SPLASH = [rgba(PAL.bone, 0.85), rgba(PAL.mist, 0.6), rgba(PAL.mist, 0.3)];

const HOLE_T = new Uint8Array(32);
HOLE_T[TER.AIR] = 1; HOLE_T[TER.STAIR_D] = 1; HOLE_T[TER.STAIR_UD] = 1;
const SOLID_T = new Uint8Array(32);
SOLID_T[TER.ROCK] = 1; SOLID_T[TER.VOID] = 1; SOLID_T[TER.LAVA] = 1;
export const MAX_UP = 8, SPL_MAX = 16;
const FOUNTAIN_IDS = new Set(['spraybasin', 'tieredfountain', 'fountain']);

/** A cheap per-tile hash 0-255. */
const h8 = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 24;
const waterAt = (fl, i) => (fl[i] & 7) !== 0 && (fl[i] & 8) === 0;
const pour = (fl, i) => (fl[i] & 7) !== 0 && (fl[i] & 8) === 0;

export class WaterFx {
  constructor() {
    this.calm = false; this.saver = false;
    this.falls = 0; this.foam = 0; this.jets = 0; this.mist = 0; this.streaks = 0; this.splashes = 0;
    this.spl = new Float32Array(SPL_MAX * 3); this.splN = 0; this.splAt = 0;
    this.colWet = new Uint8Array(1024);
    this.itemWet = null; this.lastZ = -1; this.primed = false;
    this.hazeC = null; this.hazeG = null; this.hazeI = null; this.hazeOf = null; this.hazeZ = -1; this.hazeT = -1;
    this.fount = []; this.fountLen = -1; this.fountS = null;
  }
  reset() { this.falls = 0; this.foam = 0; this.jets = 0; this.streaks = 0; this.splashes = 0; }

  /** Is voxel i (a hole on the view level) part of a falling column? */
  fallCol(fl, ter, i) {
    if (!HOLE_T[ter[i]]) return false;
    if (i >= PLANE && SOLID_T[ter[i - PLANE]]) return false;        // a hole onto rock holds its water: no fall
    if (waterAt(fl, i)) return true;
    // the lip: water beside the hole on its level pours over the edge
    const p = i % PLANE, x = p % W, y = (p / W) | 0;
    if ((x > 0 && pour(fl, i - 1)) || (x < W - 1 && pour(fl, i + 1)) || (y > 0 && pour(fl, i - W)) || (y < H - 1 && pour(fl, i + W))) return true;
    for (let k = 1, j = i + PLANE; k <= MAX_UP && j < N; k++, j += PLANE) {
      const t = ter[j];
      if (waterAt(fl, j)) return HOLE_T[t] === 1;
      if (!HOLE_T[t]) return false;
    }
    return false;
  }

  /** Flow streaks, wet edges and ripples for the water tile (x, y) of depth d at voxel i. */
  flow(g, fl, ter, i, x, y, d, time, dir = -2) {
    const l = x > 0 ? fl[i - 1] & 7 : d, r = x < W - 1 ? fl[i + 1] & 7 : d, u = y > 0 ? fl[i - W] & 7 : d, dn = y < H - 1 ? fl[i + W] & 7 : d;
    // v0.9 FLU (FLUIDS2): `dir` is the sim's flow (fluids2.flowDirAt: -1 still, 0-3 DX4/DY4): streaks only on water that
    // moved, along the way it runs, so a settled pool lies calm; -2 (legacy) reads the depth slope as before
    const ex = dir >= 0 && dir < 4 ? DX4[dir] : dir === -2 ? (x > 0 && !SOLID_T[ter[i - 1]] ? l : d) - (x < W - 1 && !SOLID_T[ter[i + 1]] ? r : d) : 0;
    const ey = dir >= 0 && dir < 4 ? DY4[dir] : dir === -2 ? (y > 0 && !SOLID_T[ter[i - W]] ? u : d) - (y < H - 1 && !SOLID_T[ter[i + W]] ? dn : d) : 0;
    const px = x * T, py = y * T, hh = h8(x, y);
    // wet edges on dry, open neighbours
    g.fillStyle = WETEDGE;
    if (x > 0 && !l && !SOLID_T[ter[i - 1]] && !HOLE_T[ter[i - 1]]) g.fillRect(px - 4, py, 4, T);
    if (x < W - 1 && !r && !SOLID_T[ter[i + 1]] && !HOLE_T[ter[i + 1]]) g.fillRect(px + T, py, 4, T);
    if (y > 0 && !u && !SOLID_T[ter[i - W]] && !HOLE_T[ter[i - W]]) g.fillRect(px, py - 4, T, 4);
    if (y < H - 1 && !dn && !SOLID_T[ter[i + W]] && !HOLE_T[ter[i + W]]) g.fillRect(px, py + T, T, 4);
    if (ex || ey) {
      // current: two short streaks drifting down the slope (still under Reduce motion)
      const ph = this.calm ? (hh & 15) : ((time * 24 + hh) % T) | 0;
      g.fillStyle = d >= 4 ? STREAK : STREAK2;
      if (Math.abs(ex) >= Math.abs(ey)) {
        const sgn = ex > 0 ? 1 : -1, o = sgn > 0 ? ph : T - ph;
        g.fillRect(px + ((o - 8 + T) % T), py + 8 + (hh & 3) * 2, 8, 2);
        g.fillRect(px + ((o + 6) % T), py + 20 + ((hh >> 2) & 3), 6, 2);
      } else {
        const sgn = ey > 0 ? 1 : -1, o = sgn > 0 ? ph : T - ph;
        g.fillRect(px + 8 + (hh & 3) * 2, py + ((o - 8 + T) % T), 2, 8);
        g.fillRect(px + 20 + ((hh >> 2) & 3), py + ((o + 6) % T), 2, 6);
      }
      this.streaks++;
    } else if (d >= 3 && !this.calm && !this.saver && (hh % 7) === 0 && (l >= 3) + (r >= 3) + (u >= 3) + (dn >= 3) >= 2) {
      // a slow ring on a still deep pool (a tile with two deep neighbours at least; never on a lone puddle)
      const a = ((time * 0.6 + hh / 64) % 3);
      if (a < 1.6) {
        const rr = 2 + ((a * 6) | 0) * 2, cx = px + 16, cy = py + 16;
        g.fillStyle = RING;
        const ry = (rr >> 2) * 2 + 2, c = (rr >> 2) * 2;   // two low arcs, not a box
        g.fillRect(cx - rr + c, cy - ry, (rr - c) * 2, 2); g.fillRect(cx - rr + c, cy + ry - 2, (rr - c) * 2, 2);
        if (c) { g.fillRect(cx - rr, cy - ry + 2, c, 2); g.fillRect(cx + rr - c, cy - ry + 2, c, 2); g.fillRect(cx - rr, cy + ry - 4, c, 2); g.fillRect(cx + rr - c, cy + ry - 4, c, 2); }
      }
    }
  }

  /** A falling sheet over hole tile (x, y), voxel i; the sheets of a broad fall run into one. */
  sheet(g, x, y, time, fl, ter, i) {
    const px = x * T, py = y * T, hh = h8(x, y);
    const l = x > 0 && this.fallCol(fl, ter, i - 1) ? 0 : 2, r = x < W - 1 && this.fallCol(fl, ter, i + 1) ? 0 : 2;   // the dry margin left and right
    g.fillStyle = SHEET; g.fillRect(px + l, py, T - l - r, T);
    g.fillStyle = SHEET_E; if (l) g.fillRect(px + 2, py, 2, T); if (r) g.fillRect(px + T - 4, py, 2, T);
    g.fillStyle = SHEET_D;
    for (let k = 0; k < 3; k++) g.fillRect(px + 7 + k * 8 + ((hh >> k) & 1) * 2, py, 2, T);
    // bright streaks pouring down (at rest under Reduce motion)
    g.fillStyle = SHEET_S;
    for (let k = 0; k < 4; k++) {
      const len = 8 + ((hh >> (k * 2)) & 3) * 2;
      const o = this.calm ? ((hh * (k + 3)) % T) : (((time * 64 + k * 11 + hh) % T) | 0);
      const sx = px + 5 + k * 6 + ((hh >> k) & 1);
      if (o + len <= T) g.fillRect(sx, py + o, 2, len);
      else { g.fillRect(sx, py + o, 2, T - o); g.fillRect(sx, py, 2, o + len - T); }
    }
    if (!this.calm && !this.saver) {   // spray thrown off both edges of the sheet
      g.fillStyle = SPRAY;
      for (let k = 0; k < 4; k++) {
        const t = (time * 1.3 + k * 0.25 + hh / 256) % 1, side = k & 1 ? 1 : -1;
        if (!(k & 1 ? r : l)) continue;
        g.fillRect(px + 16 + side * (14 + t * 8) - 1, py + ((k * 9 + hh) % 28) + t * 6, 2, 2);
      }
    }
    this.falls++;
  }

  /** A foam pool and spray where a fall lands on tile (x, y), voxel i; the pools of a broad fall run into one. */
  foamAt(g, fl, ter, i, x, y, time) {
    const px = x * T, py = y * T, hh = h8(x, y), o = i + PLANE;
    const pulse = this.calm ? 0 : ((time * 6) | 0) & 1;
    const l = x > 0 && this.fallCol(fl, ter, o - 1), r = x < W - 1 && this.fallCol(fl, ter, o + 1), u = y > 0 && this.fallCol(fl, ter, o - W), d = y < H - 1 && this.fallCol(fl, ter, o + W);
    g.fillStyle = FOAM2;
    if (u) g.fillRect(px, py, T, 8);
    if (d) g.fillRect(px, py + 24, T, 8);
    for (let k = u ? 2 : 0; k < (d ? 3 : 5); k++) { const b = POOL[k], x0 = l ? 0 : b[2], x1 = r ? T : T - b[2]; g.fillRect(px + x0, py + b[0], x1 - x0, b[1]); }
    g.fillStyle = FOAM;
    for (let k = 0; k < 6; k++) {
      const fx = px + 5 + (((hh >> k) * 5 + k * 9 + pulse * 3) % 18), fy = py + 8 + (((hh >> (k + 1)) * 3 + k * 7 + pulse * 2) % 13);
      g.fillRect(fx, fy, 4 + (k & 1) * 2, 4);
    }
    if (!this.calm && !this.saver) {
      g.fillStyle = SPRAY;
      for (let k = 0; k < 8; k++) {
        const t = (time * 1.6 + k / 8 + hh / 256) % 1, ang = k * 0.785 + hh * 0.02;
        const rr = 6 + t * 22, lift = t * (1 - t) * 28;
        g.fillRect(px + 16 + Math.cos(ang) * rr - 1, py + 16 + Math.sin(ang) * rr * 0.6 - lift - 1, 2, 2);
      }
    }
    this.foam++;
  }

  /** Building id b is a finished fountain (its basin water is drawn by the sprite and the jets, not as a flood tile). */
  inFountain(s, b) { const o = s.bld[b]; return !!o && o.st === 'done' && FOUNTAIN_IDS.has(o.def); }
  /** Rebuild the fountain list when s.bld changes length (a new or removed building). */
  fountains(s) {
    if (this.fountS !== s || this.fountLen !== s.bld.length) {
      this.fount.length = 0;
      for (const b of s.bld) if (b && FOUNTAIN_IDS.has(b.def)) this.fount.push(b);
      this.fountLen = s.bld.length; this.fountS = s;
    }
    return this.fount;
  }
  /** Jets over each running fountain on level z in view. */
  drawFountains(g, s, view, z, time) {
    const list = this.fountains(s), fl = s.L.fluid;
    for (let n = 0; n < list.length; n++) {
      const b = list[n];
      if (!b || b.st !== 'done' || (b.z | 0) !== z) continue;
      const dd = structDef(b.def), sz = dd && dd.size, sw = sz ? sz[0] : 1, sh = sz ? sz[1] : 1, w = b.rot & 1 ? sh : sw, h = b.rot & 1 ? sw : sh;   // no array per frame
      const bx = b.x * T, by = b.y * T;
      if (bx + w * T < view.x0 || bx > view.x1 || by + h * T < view.y0 || by > view.y1) continue;
      let run = false;
      for (let yy = 0; yy < h && !run; yy++) for (let xx = 0; xx < w && !run; xx++) {
        const i = z * PLANE + (b.y + yy) * W + b.x + xx;
        if (waterAt(fl, i) || (i >= PLANE && waterAt(fl, i - PLANE))) run = true;
      }
      if (!run) continue;
      const cx = bx + (w * T) / 2, top = by + (h > 1 ? 4 : 2), big = w > 1;
      const hgt = big ? 34 : 22, spread = big ? 22 : 12;
      // the centre column
      g.fillStyle = JET; g.fillRect(cx - 1, top - hgt, 3, hgt);
      // drops arcing out and back into the basin
      g.fillStyle = DROP;
      const jets = big ? 8 : 5;
      for (let k = 0; k < jets; k++) {
        const t = this.calm ? (k + 0.5) / jets : (time * 0.9 + k / jets) % 1;
        const side = k & 1 ? 1 : -1, reach = spread * (0.5 + 0.5 * ((k >> 1) % 3) / 2);
        const dx = side * reach * t, dy = -hgt + hgt * 1.1 * t * t + (1 - t) * 2;
        g.fillRect(cx + dx - 1, top + dy - 1 + (h * T) / 3, 2, 3);
      }
      // the splash ring in the pool
      g.fillStyle = SPRAY;
      const ry = big ? 18 : 10, rx = big ? 24 : 12, ph = this.calm ? 0 : time * 2;
      for (let k = 0; k < 6; k++) { const a = ph + k * 1.047; g.fillRect(cx + Math.cos(a) * rx - 1, by + (h * T) * 0.6 + Math.sin(a) * ry * 0.4 - 1, 2, 2); }
      this.jets++;
    }
  }

  /** The sim's mist on level z as one drifting haze; its picture is made again when the mist has moved. */
  drawMist(g, s, view, z, time) {
    const w = s.colony && s.colony.world, r = w && w.mist;
    if (!r || !r.length) { this.mist = 0; return; }
    if (!this.hazeC) { this.hazeC = document.createElement('canvas'); this.hazeC.width = W; this.hazeC.height = H; this.hazeG = this.hazeC.getContext('2d'); this.hazeI = this.hazeG.createImageData(W, H); }
    if (this.hazeOf !== r || this.hazeZ !== z || this.hazeT !== s.tick) { this.hazeOf = r; this.hazeZ = z; this.hazeT = s.tick; this.mistPicture(r, z); }
    if (!this.mist) return;
    const x0 = Math.max(0, Math.floor(view.x0 / T) - 2), y0 = Math.max(0, Math.floor(view.y0 / T) - 2), x1 = Math.min(W, Math.ceil(view.x1 / T) + 2), y1 = Math.min(H, Math.ceil(view.y1 / T) + 2);
    const dx = this.calm ? 0 : Math.sin(time * 0.45) * 5, dy = this.calm ? 0 : Math.cos(time * 0.3) * 3, was = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.hazeC, x0, y0, x1 - x0, y1 - y0, x0 * T + dx, y0 * T + dy, (x1 - x0) * T, (y1 - y0) * T);
    g.imageSmoothingEnabled = was;
  }
  mistPicture(r, z) {
    const d = this.hazeI.data, [cr, cg, cb] = MIST_RGB, lo0 = z * PLANE;
    d.fill(0);
    let lo = 0, hi = r.length, n = 0;   // binary search to the level, then a walk
    while (lo < hi) { const m = (lo + hi) >> 1; if (r[m][0] < lo0) lo = m + 1; else hi = m; }
    for (; lo < r.length && r[lo][0] < lo0 + PLANE; lo++, n++) { const o = (r[lo][0] - lo0) * 4; d[o] = cr; d[o + 1] = cg; d[o + 2] = cb; d[o + 3] = 14 + (r[lo][1] >> 2); }
    this.hazeG.putImageData(this.hazeI, 0, 0);
    this.mist = n;
  }

  /** Splashes: a colonist stepping into water >= 2 deep, an item landing in water. Spawned into the ring buffer. */
  spawn(x, y, time) { const k = this.splAt; this.spl[k * 3] = x; this.spl[k * 3 + 1] = y; this.spl[k * 3 + 2] = time; this.splAt = (k + 1) % SPL_MAX; if (this.splN < SPL_MAX) this.splN++; }
  watchSplashes(s, z, time) {
    const fl = s.L.fluid, cw = this.colWet, live = !this.calm && !this.saver && this.primed;
    for (let n = 0; n < s.col.length; n++) {
      const c = s.col[n];
      if (!c || (c.hp && c.hp.dead)) continue;
      const id = c.id & 1023, x = Math.floor(c.x / T), y = Math.floor(c.y / T);
      if ((c.z | 0) !== z || x < 0 || y < 0 || x >= W || y >= H) { cw[id] = 0; continue; }
      const i = z * PLANE + y * W + x, wet = (fl[i] & 8) === 0 && (fl[i] & 7) >= 2 ? 1 : 0;
      if (wet && !cw[id] && live) this.spawn(c.x, c.y, time);
      cw[id] = wet;
    }
  }
  /** An item index on wet tile i of the view level: a splash when one appears there. */
  watchItem(s, i, x, y, time) {
    const ia = s.rt && s.rt.itemAt;
    if (!ia || !this.itemWet) return;
    const p = i % PLANE, has = ia[i] >= 0 ? 1 : 0;
    if (has && !this.itemWet[p] && !this.calm && !this.saver && this.primed) this.spawn(x * T + 16, y * T + 16, time);
    this.itemWet[p] = has;
  }
  drawSplashes(g, time) {
    if (this.calm || this.saver) { this.splN = 0; return; }
    for (let k = 0; k < SPL_MAX; k++) {
      const t0 = this.spl[k * 3 + 2], a = time - t0;
      if (!(a >= 0 && a < 0.7) || (this.spl[k * 3] === 0 && t0 === 0)) continue;
      const x = this.spl[k * 3], y = this.spl[k * 3 + 1], rr = 4 + a * 30, st = a < 0.25 ? 0 : a < 0.5 ? 1 : 2;
      g.fillStyle = SPLASH[st];
      for (let j = 0; j < 8; j++) { const ang = j * 0.785; g.fillRect(x + Math.cos(ang) * rr - 1, y + Math.sin(ang) * rr * 0.6 - 1, 3, 2); }
      const lift = a * (0.7 - a) * 60;
      g.fillRect(x - 3, y - lift - 4, 2, 3); g.fillRect(x + 2, y - lift * 0.8 - 6, 2, 3);
      this.splashes++;
    }
  }
  /** Level change: forget what was wet (the first frame on a level only records, so nothing splashes at once). */
  level(z) {
    if (z === this.lastZ) { this.primed = true; return; }
    this.lastZ = z; this.primed = false; this.colWet.fill(0);
    if (!this.itemWet) this.itemWet = new Uint8Array(PLANE); else this.itemWet.fill(0);
  }
}
export { HOLE_T as FX_HOLE_T, SOLID_T as FX_SOLID_T };
