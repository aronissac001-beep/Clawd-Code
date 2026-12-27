// Weather, fire, smoke and seasons in the renderer (owner C; doc 12.4, 14.8 row C; Stage 2).
// Render only: reads the saved world record (B's s.colony.world: weather, fire), the calendar
// (core/time.js seasonOf) and s.L; never writes state. Pixel style (docs/ART-STYLE.md): every piece
// is a baked native-size canvas, drawn at whole art pixels; nothing is dithered: what is thin is translucent.
//
//   seasonGround(t)          is terrain id t natural ground that shows the season (snow, dry grass, leaves)? The ground
//                            itself is painted into the chunks (terrain.js, art/ground.js).
//   snowLying(s)             how deep the snow lies on open ground now, 0-255
//   class WeatherLayer
//     update(s, view, time)  reads the weather kind and the burning tiles once a frame
//     drawGround(g, s, view, ctx) W5.4: puddles, drifts against walls in deep snow, footprints and the scorch of
//                            burning tiles, after the terrain and before the entities (render/index.js)
//     drawFlame(g, q, i, ctx) the flames of one burning tile (render/entities.js draws them in depth order)
//     drawFire(g, s, view, ctx)   the smoke rising over every burning tile in view
//                            (world transform, before the darkness so the light texture tints it;
//                            fires light themselves through the sim light map), then drawShade:
//                            W5.4 cloud shadows and the splash and ripple pool
//     drawSky(g, s, view, ctx)    fog sheets (cavern mist below the surface), the weather cast, rain and snow
//                            sheets (3 slants, 2 intensities) and lightning (after the darkness, before overlays)
//     onThunder              hook (W5.7): called with the power 0-1, 0.5-3 s after a lightning flash
//     st, flog, ms           counters, the flash frame log (time, alpha) and the W5.4 cost per frame (ms)
// W5.4 (EMBERCROWN-WORLD.md 6.5 rows clouds, fog, rain and snow, puddles, snow cover, lightning; 6.7 matrix;
// 6.8 budgets) reads the atmosphere director's ctx.atmos (render/atmos.js) and draws baked frames only
// (art/fx.js sky grids): view-anchored offscreens recomposed at 10 Hz (clouds, fog) or on a level step
// (ground decals), one drawImage each per frame.
//     fireFlames(out)        appends the tile index of each burning tile (the light layer's flicker list)
//     drawRumble(g, s, view, ctx)  cracks over tiles whose roof is about to fall (B's cave-in queue,
//                            s.colony.world.caveQ), shaking a pixel left and right (still with reduce motion)
//     markTile(i)            a roof or terrain change: the sky mask is rebuilt (at most once a second)
// Costs: one drawImage per burning tile plus 3 smoke puffs; precipitation draws a sparse hashed set
// of open-sky tiles (1 in 3 for rain, 1 in 4 for snow); the cast is one drawImage of a W x H mask.
// No per-frame allocation once warm.
import { TILE, W, H, PLANE, TER, ROOF, getBit } from '../../game/core/grid.js';
import { seasonOf } from '../../game/core/time.js';
import { TICKS_PER_DAY, TICKS_PER_MIN } from '../../game/core/time.js';
import { on as onEvent } from '../../game/core/events.js';
import { PAL, KIN, GRADE_LOOKS } from '../art/palette.js';
import { tileCanvas } from '../art/pixel.js';
import { fxLayout, fxTint, fxSheet, noiseField, cloudSheet, fogSheet, rainSheet, puddleGrid, driftGrid, bakeLevels } from '../art/fx.js';
import { ATMOS } from './atmos.js';
import { weatherKind, packOf, snowLevel } from '../../game/world/weather.js';
import { SEA2 } from '../../data/seasons2.js';
// ---- v0.9 ATM (atmospherics) ----
import { drawHaze, drawMotes, fogBoost, underSky } from './atmos2fx.js';

const T = TILE;
const NAT = new Uint8Array(32);
for (const t of [TER.GRASS, TER.MEADOW, TER.DIRT, TER.RICH, TER.MARSH, TER.MOSS, TER.SAND, TER.TILLED]) if (t !== undefined) NAT[t] = 1;
/** Natural open ground that shows the season (not rock, water, floors or mined floor). */
export const seasonGround = (t) => NAT[t] === 1;
/** How deep the snow lies on open ground now (0-255): the season's pack, or what the last storm laid if that is more
 *  (an old hold's weather keeps no depth: there the atmosphere director's own reckoning counts). */
export function snowLying(s) {
  const w = s && s.colony && s.colony.world && s.colony.world.weather;
  return Math.max(packOf(s), w && w.v >= 2 ? snowLevel(s) : (ATMOS.out.snowCover * 255) | 0);
}

/** Tile hash (render only; stable per tile). */
const hash = (i) => { let h = (i * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

// ---- Fire and smoke sprites ------------------------------------------------------------------------
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/** Scorch under a burning tile: a warm glow on the ground in three steps (16 x 16). */
const scorchTile = (v) => tileCanvas(`fire:scorch:${v & 1}`, (p) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = x - 7.5 + (v & 1), dy = y - 9, d = dx * dx + dy * dy * 1.6;
    if (d < 70) p.px(x, y, d < 20 ? rgba(PAL.orange, 0.7) : d < 42 ? rgba(PAL.ember1, 0.5) : rgba(PAL.ember0, 0.3));
  }
});
/** A smoke puff, k 0 (dense, small) to 2 (thin, wide): a grey disc with a lit side (8 x 8). */
const puffTile = (k) => tileCanvas(`fire:puff:${k}`, (p) => {
  const r = 2 + k, a = [0.8, 0.55, 0.3][k];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const dx = x - 3.5, dy = y - 3.5;
    if (dx * dx + dy * dy <= r * r + 0.5) p.px(x, y, rgba(dx + dy < -1 ? PAL.slate3 : PAL.slate2, a));
  }
}, 8, 8);
/** One rain streak (1 x 4 px) and one snow flake (2 x 2 px), drawn sparsely. */
// (painters hoisted: a closure literal per call would allocate in the frame loop)
const RAIN = [rgba(KIN.shallow[3], 0.34), rgba(KIN.shallow[3], 0.6)], FLAKE = [rgba(PAL.mist, 0.75), rgba(PAL.bone, 0.95)];
const paintDrop = (p) => { p.vl(0, 0, 3, RAIN[0]); p.px(0, 3, RAIN[1]); };
const paintFlake = (p) => { p.px(0, 0, FLAKE[1]); p.px(1, 1, FLAKE[1]); p.px(1, 0, FLAKE[0]); };
const dropTile = () => tileCanvas('wx:drop', paintDrop, 1, 4);
const flakeTile = () => tileCanvas('wx:flake', paintFlake, 2, 2);

const BLK = 4;
/** Cracks in a rumbling roof: ink fissures with bone dust (16 x 16, 2 variants). */
const crackTile = (v) => tileCanvas(`cave:crack:${v & 1}`, (p) => {
  const lines = v & 1 ? [[2, 3, 7, 8], [7, 8, 6, 13], [7, 8, 13, 6], [13, 6, 14, 2]] : [[3, 2, 8, 7], [8, 7, 4, 12], [8, 7, 12, 10], [12, 10, 13, 14]];
  for (const [a, b, c, d] of lines) p.line(a, b, c, d, PAL.ink);
  for (const [x, y] of [[5, 4], [9, 9], [11, 11], [6, 10], [12, 4]]) p.px(x, y, PAL.bone);
});

/** Weather casts (doc 9.7): cold snap frost blue, drought heat gold; rain and snow darken by light (sim). */
const CAST = { coldsnap: [PAL.mist, 0.14], drought: [PAL.gold, 0.1], snow: [PAL.bone, 0.06], rain: [PAL.slate1, 0.1],
  storm: [PAL.slate1, 0.14], blizzard: [PAL.bone, 0.1], heatwave: [PAL.gold, 0.12], ashfall: [PAL.slate2, 0.1] };

// ---- W5.4 sky effects (EMBERCROWN-WORLD.md 6.5, 6.7, 6.8) --------------------------------------------------
const NPX = 2;                         // world units per art pixel
const ART = T / NPX;                   // art pixels per tile (16)
const MARGIN = 4;                      // tiles of coverage around the view (sheets, decals)
const SPLASH_MAX = 24;                 // pooled splashes and ripples
const FOOT_MAX = 64;                   // the footprint ring
const FLASH_GAP = 4;                   // seconds between lightning flashes, at least (WCAG 2.3.1)
const DRIFTS = 176;                    // snow this deep heaps against walls
const FLOG = 256;                      // flash frame log (time, alpha) for the render check
// the sky glint of a puddle by grade look (palette.js GRADE_LOOKS ids)
const GLINT = { night: PAL.slate1, predawn: PAL.plum1, dawn: PAL.rose, day: PAL.frost, golden: PAL.gold, dusk: PAL.plum1, overcast: PAL.slate3, gloom: PAL.slate2 };
const GLINTS = GRADE_LOOKS.map((l) => GLINT[l.id] || PAL.mist);
const lookOf = (A) => (A && A.grade >= 0 && A.grade < GLINTS.length ? A.grade : 3);
const SUB = new Uint8Array(32);        // ground that takes puddles (not sand or marsh)
for (const t of [TER.GRASS, TER.MEADOW, TER.DIRT, TER.RICH, TER.MOSS, TER.TILLED]) if (t !== undefined) SUB[t] = 1;

// baked sheets and decals, cached by number (no key strings in the frame loop)
const FIELD = [null, null], FW = [256, 192];   // px across: 16 and 12 tiles, so a zoomed-out view shows no grid of like blobs
const fieldOf = (k) => FIELD[k] || (FIELD[k] = k ? noiseField(192, 192, 24, 29) : noiseField(256, 256, 40, 11));
const CLOUD = [];                      // [layer * 4 + cover step]
const cloudTile = (k, step) => CLOUD[k * 4 + step] || (CLOUD[k * 4 + step] = bakeLevels(cloudSheet(fieldOf(k), FW[k], FW[k], 0.2 + step * 0.15), [null, rgba(KIN.shade, 0.34), rgba(KIN.shade, 0.6), rgba(KIN.shade, 0.82)]));
const FOG = [];                        // [layer * 3 + density]
// an even veil and broad pale banks in it (the second sheet, laid over the first, is banks alone)
const fogTile = (k, d) => FOG[k * 3 + d] || (FOG[k * 3 + d] = veil(bakeLevels(fogSheet(fieldOf(k), FW[k], FW[k], d), [null, rgba(PAL.mist, 0.2), rgba(PAL.mist, 0.34), rgba(PAL.mist, 0.46)]), k ? 0 : 0.34 + d * 0.1));
function veil(c, a) { if (a) { const g = c.getContext('2d'); g.globalCompositeOperation = 'destination-over'; g.fillStyle = rgba(PAL.mist, a); g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; } return c; }
const PRECIP = [];                     // [snow * 6 + heavy * 3 + slant + 1], 128 x 128 (the 64 x 64 grid 2 x 2)
const precipSheet = (snow, heavy, slant) => {
  const k = snow * 6 + heavy * 3 + slant + 1;
  return PRECIP[k] || (PRECIP[k] = bakeLevels(rainSheet(slant, !!heavy, !!snow), snow ? [null, ...FLAKE] : [null, ...RAIN], 2));
};
const PUDDLE = [];                     // [look * 6 + shape * 2 + size]
const puddleDecal = (look, shape, size) => {
  const k = look * 6 + shape * 2 + size;
  return PUDDLE[k] || (PUDDLE[k] = bakeLevels(puddleGrid(shape, size), [null, rgba(KIN.shade, 0.3), rgba(KIN.shallow[1], 0.72), rgba(GLINTS[look], 0.75)]));
};
const DRIFT = [];                      // [side * 2 + v]
const driftDecal = (side, v) => DRIFT[side * 2 + v] || (DRIFT[side * 2 + v] = bakeLevels(driftGrid(side, v), [null, KIN.snow[0], KIN.snow[2], KIN.snow[3]]));
const patOf = (g, c) => c.__pat || (c.__pat = g.createPattern(c, 'repeat'));
/** A tile at 1 px per q art px (q 1, 2 or 4; nearest pixel), cached on the tile. */
const tileQ = (c, q) => {
  if (q === 1) return c;
  const k = q === 2 ? '__q2' : '__q4';
  if (c[k]) return c[k];
  const d = newCv(c.width / q, c.height / q), g = d.getContext('2d');
  g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, c.width, c.height, 0, 0, d.width, d.height);
  return (c[k] = d);
};
// alphas in hundredths as boxed numbers (a generic array: reading one hands the canvas setter an existing
// number object, where a computed double would be boxed anew every frame)
const AH = []; for (let k = 0; k <= 100; k++) AH.push(k / 100); AH.push(null);
const alphaOf = (a) => AH[a <= 0 ? 0 : a >= 1 ? 100 : (a * 100 + 0.5) | 0];
const newCv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

let FXF = null;
/** FX sheet frames (splash, ripple, foot) and tints, resolved once. */
function fxFrames() {
  if (FXF) return FXF;
  const L = fxLayout(), ix = L.index;
  FXF = { rects: L.rects, splash: new Int16Array([ix.splash0, ix.splash1]), ripple: new Int16Array([ix.ripple0, ix.ripple1, ix.ripple2, ix.ripple3]),
    foot: new Int16Array([ix.footLa0, ix.footLa1, ix.footLa2, ix.footRa0, ix.footRa1, ix.footRa2]), tintWater: fxTint('water'), tintFoot: fxTint('mist'), sheetWater: null, sheetFoot: null }; // native sheets: never dropped
  return FXF;
}
/** A view-anchored offscreen at 1 px per `q` art px over whole tiles (clouds, fog, ground decals). */
class Sheet {
  constructor() { this.cv = null; this.g = null; this.cw = 0; this.ch = 0; this.tx0 = 0; this.ty0 = 0; this.tw = 0; this.th = 0; this.q = 1; this.at = -1e9; this.ax = 1e9; this.ay = 1e9; this.key = -1; this.n = 0; this.ok = false; this.first = true; }
  covers(x0, y0, x1, y1, q) { return this.ok && q === this.q && x0 >= this.tx0 && y0 >= this.ty0 && x1 <= this.tx0 + this.tw && y1 <= this.ty0 + this.th; }
  /** Anchor to tiles [x0, x1) x [y0, y1) at q; the canvas only grows. */
  place(x0, y0, x1, y1, q) {
    this.tx0 = x0; this.ty0 = y0; this.tw = x1 - x0; this.th = y1 - y0; this.q = q;
    this.cw = (this.tw * ART) / q; this.ch = (this.th * ART) / q;
    if (!this.cv) { this.cv = newCv(this.cw, this.ch); this.g = this.cv.getContext('2d'); }
    else if (this.cv.width < this.cw || this.cv.height < this.ch) { this.cv.width = Math.max(this.cv.width, this.cw); this.cv.height = Math.max(this.cv.height, this.ch); }
    this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.globalAlpha = 1;
    this.g.imageSmoothingEnabled = false;
    this.first = true; this.ok = true;
  }
  /** Fill with a repeating tile shifted by (ax, ay) art px (the first fill after place() replaces the canvas). */
  fill(tile0, ax, ay) {
    const g = this.g, q = this.q, tile = tileQ(tile0, q), tw = tile.width, th = tile.height;
    // the shift in offscreen px (whole px: integer transforms only, nothing boxed)
    const sx = Math.floor((ax - this.tx0 * ART) / q), sy = Math.floor((ay - this.ty0 * ART) / q);
    const ex = (((sx % tw) + tw) % tw) - tw, ey = (((sy % th) + th) % th) - th;
    g.globalCompositeOperation = this.first ? 'copy' : 'source-over';
    g.setTransform(1, 0, 0, 1, ex, ey);
    g.fillStyle = patOf(g, tile);
    g.fillRect(0, 0, this.cv.width + tw * 2, this.cv.height + th * 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    this.first = false;
  }
  /** Keep only the pixels over the mask's tiles (a W x H canvas, opaque where the effect shows); soft: thinning out across the last tile, not cut at its edge. */
  clip(mask, soft = false) {
    const g = this.g;
    g.imageSmoothingEnabled = soft;
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, this.tx0, this.ty0, this.tw, this.th, 0, 0, this.cw, this.ch);
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
  }
  /** Draw at alpha a (an alphaOf value); the caller's alpha is 1 (render/index.js layers draw at 1). */
  draw(g, a) {
    if (!this.ok || !(a > 0)) return;
    g.globalAlpha = a;
    g.drawImage(this.cv, 0, 0, this.cw, this.ch, this.tx0 * T, this.ty0 * T, this.tw * T, this.th * T);
    g.globalAlpha = 1;
  }
}
/** The tile rectangle of the view plus MARGIN, clamped to the map, and the q that keeps it <= 1024 px wide (q >= q0). */
const COV = { x0: 0, y0: 0, x1: 0, y1: 0, q: 1 };
function coverOf(view, q0 = 1) {
  COV.x0 = Math.max(0, Math.floor(view.x0 / T) - MARGIN); COV.y0 = Math.max(0, Math.floor(view.y0 / T) - MARGIN);
  COV.x1 = Math.min(W, Math.ceil(view.x1 / T) + MARGIN); COV.y1 = Math.min(H, Math.ceil(view.y1 / T) + MARGIN);
  const art = Math.max(COV.x1 - COV.x0, COV.y1 - COV.y0) * ART;
  COV.q = art <= 1024 * q0 ? q0 : art <= 2048 ? 2 : 4;
  return COV;
}
const inView = (S, view, q0 = 1) => S.covers(Math.max(0, Math.floor(view.x0 / T)), Math.max(0, Math.floor(view.y0 / T)), Math.min(W, Math.ceil(view.x1 / T)), Math.min(H, Math.ceil(view.y1 / T)), coverOf(view, q0).q);

export class WeatherLayer {
  constructor() {
    this.kind = 'clear';
    this.fire = null;           // the saved [[tile, heat, fuel]] list (sorted), read-only
    this.mask = null; this.maskG = null; this.maskImg = null; this.maskKind = ''; this.maskDirty = true; this.maskAt = -1e9;
    this.blk = null; this.blkDirty = true; this.blkAt = -1e9;   // open-sky tiles per 4 x 4 block (precipitation sheets)
    this.st = { fires: 0, drops: 0, puffs: 0,
      clouds: 0, fog: 0, mist: 0, precip: 0, splashes: 0, puddles: 0, snow: 0, drifts: 0, prints: 0, flashes: 0, flashKind: 0,
      composes: 0, groundBuilds: 0, thunder: 0 };
    // W5.4: open-sky and cavern-mist masks (W x H, 1 px per tile), sheets, pools, lightning
    this.open = null; this.openG = null; this.openImg = null; this.mistM = null; this.mistN = 0; this.openDirty = true; this.openAt = -1e9;
    this.cloudS = new Sheet(); this.fogS = new Sheet(); this.mistS = new Sheet(); this.groundS = new Sheet(); this.groundB = new Sheet();
    this.job = -1; this.jobKey = -1; this.groundKey = -1; this.groundDirty = true; this.groundAt = -1e9;
    this.sp = { x: new Float32Array(SPLASH_MAX), y: new Float32Array(SPLASH_MAX), t: new Float32Array(SPLASH_MAX), k: new Uint8Array(SPLASH_MAX), on: new Uint8Array(SPLASH_MAX), acc: 0, any: 0 };
    this.fp = { x: new Float32Array(FOOT_MAX), y: new Float32Array(FOOT_MAX), t: new Float32Array(FOOT_MAX).fill(-1e9), r: new Uint8Array(FOOT_MAX), n: 0, at: -1e9, lx: new Float32Array(64), ly: new Float32Array(64) };
    this.lastShade = 0; this.mistG = null; this.mistImg = null; this.time = 0; this.now = 0;
    this.rs = new Int32Array([0x2545f491]);
    this.fl = { last: -1e9, frames: 0, kind: 0, queued: 0, next: 0, thunderAt: 0, power: 0 };
    this.flog = new Float32Array(FLOG * 2); this.flogN = 0; // ring of (time, alpha) per flash frame
    /** Thunder hook (W5.7 audio): called with the flash power 0-1, 0.5-3 s after a flash. */
    this.onThunder = null;
    this.unsubL = null;
    try { this.unsubL = onEvent('lightning', () => { this.fl.queued++; this.fl.power = 1; }); } catch (_) { /* events without lightning */ }
    this.fx = fxFrames();
  }
  setState() {
    this.maskDirty = true; this.maskKind = ''; this.fire = null; this.blk = null;
    this.openDirty = true; this.openAt = -1e9; this.seenAt = -1e9; this.groundDirty = true; this.groundKey = -1; this.job = -1;
    this.cloudS.ok = false; this.fogS.ok = false; this.mistS.ok = false; this.groundS.ok = false; this.groundB.ok = false;
    this.sp.on.fill(0); this.fp.n = 0; this.fp.t.fill(-1e9);
  }
  markTile() { this.maskDirty = true; this.blkDirty = true; this.openDirty = true; this.groundDirty = true; }
  /** Ground seen for the first time comes under the weather (looked at once a second). */
  watchSeen(L, t) {
    if (!L.fog || Math.abs(t - this.seenAt) < 1) return;
    this.seenAt = t;
    if (!this.seen || this.seen.length !== L.fog.length) this.seen = new Uint8Array(L.fog.length);
    const S = this.seen, F = L.fog;
    let k = 0;
    while (k < F.length && F[k] === S[k]) k++;
    if (k < F.length) { S.set(F); this.maskDirty = this.blkDirty = this.openDirty = true; }
  }
  dispose() { if (this.unsubL) this.unsubL(); this.unsubL = null; }
  /** Render-only xorshift (never the sim RNG). */
  rnd() { const R = this.rs; let x = R[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; R[0] = x; return x & 0xffff; } // 0-65535 (a Smi; the state lives in a typed array: no boxing)
  /** Open-sky tile count of every 4 x 4 block (16 = the whole block is under the sky). */
  buildBlocks(s) {
    const bw = Math.ceil(W / BLK), bh = Math.ceil(H / BLK);
    if (!this.blk || this.blk.length !== bw * bh) this.blk = new Uint8Array(bw * bh);
    const B = this.blk, L = s.L;
    B.fill(0);
    for (let i = 0; i < W * H; i++) if (underSky(L, i)) { const x = i % W, y = (i / W) | 0; B[((y / BLK) | 0) * bw + ((x / BLK) | 0)]++; }
    this.blkDirty = false;
  }
  /** The open-sky mask and the cavern mist mask (water and ember tiles and their neighbours), 1 px per tile. */
  buildOpen(s) {
    if (!this.open) {
      this.open = newCv(W, H); this.openG = this.open.getContext('2d'); this.openImg = this.openG.createImageData(W, H);
      this.mistM = newCv(W, H); this.mistG = this.mistM.getContext('2d'); this.mistImg = this.mistG.createImageData(W, H);
    }
    const d = this.openImg.data, m = this.mistImg.data, L = s.L, fl = L.fluid;
    let mn = 0;
    for (let i = 0; i < W * H; i++) {
      const t = L.terrain[i], o = underSky(L, i);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = o ? 255 : 0;
      let wet = 0;
      if (t !== TER.ROCK && !(L.fog && !getBit(L.fog, i))) {
        const x = i % W, y = (i / W) | 0;
        for (let dy = -1; dy <= 1 && !wet; dy++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = y + dy;
          if (u < 0 || v < 0 || u >= W || v >= H) continue;
          const j = v * W + u, tj = L.terrain[j];
          if (tj === TER.SHALLOW || tj === TER.DEEP || tj === TER.LAVA || (fl && (fl[j] & 15))) { wet = 1; break; }
        }
      }
      m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = 255; m[i * 4 + 3] = wet ? 255 : 0; mn += wet;
    }
    this.openG.putImageData(this.openImg, 0, 0); this.mistG.putImageData(this.mistImg, 0, 0);
    this.mistN = mn; this.openDirty = false;
    this.cloudS.ok = false; this.fogS.ok = false; this.mistS.ok = false;
  }

  /** The current weather kind and burning tiles (B's saved world record; none before Stage 2). */
  update(s, time) {
    const w = s && s.colony && s.colony.world;
    let k = 'clear';
    if (w && w.weather) { try { k = weatherKind(s); } catch (_) { k = w.weather.kind || 'clear'; } }
    this.kind = k;
    this.fire = w && w.fire && w.fire.length ? w.fire : null;
    this.time = time;
  }
  /** Tile indexes of burning tiles (for the flicker list). */
  /** The flames on the view level, as plane indexes (the fire list holds voxels; s.__lvl is the level a view shows). */
  fireFlames(out, s) { const lvl = s && s.__lvl; if (this.fire) for (const e of this.fire) { const i = e[0]; if (lvl === undefined) out.push(i); else if (((i / PLANE) | 0) === lvl) out.push(i % PLANE); } }

  /** Flames, scorch and smoke over burning tiles in view (world transform); then the sky's shade (before the darkness). */
  drawFire(g, s, view, ctx) {
    this.st.puffs = 0;
    if (!ctx.lowDetail) this.drawBurning(g, s, view, ctx, true);
    drawHaze(g, s, view, ctx);   // the air of rooms and caverns, and steam where water met magma
    this.drawShade(g, s, view, ctx);
  }
  /** The flames of a burning tile: q its row [voxel, heat, fuel], i its plane index (entities.js draws them in depth order). */
  drawFlame(g, q, i, ctx) {
    const K = ctx.kit, t = ctx.time || 0, calm = !!ctx.reduceMotion, heat = q[1] | 0, hv = hash(i);
    const cx = (i % W) * T + 16, by = ((i / W) | 0) * T + 26, r = heat >= 70 ? 12 : heat >= 35 ? 8 : 5;
    if (K && K.flame) {
      K.flame(g, cx - 4 + (hv & 7), by, r, t + (hv & 15) * 0.13, calm);
      if (heat >= 50) K.flame(g, cx + 6 - ((hv >> 3) & 7), by + 2, r - 3, t + 0.37, calm);
    } else {
      g.fillStyle = PAL.orange; g.fillRect(cx - 4, by - r * 2, 8, r * 2);
      g.fillStyle = PAL.flame; g.fillRect(cx - 2, by - r, 4, r);
    }
  }
  /** The scorched ground (smoke false) or the smoke over it (true) of every burning tile in view. */
  drawBurning(g, s, view, ctx, smoke) {
    const F = this.fire;
    if (!F) return;
    const t = ctx.time || 0, calm = !!ctx.reduceMotion;
    const tx0 = Math.floor(view.x0 / T) - 1, tx1 = Math.floor(view.x1 / T) + 1, ty0 = Math.floor(view.y0 / T) - 1, ty1 = Math.floor(view.y1 / T) + 2;
    const sm = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;
    const lvl = s.__lvl;   // a level view: the fire list holds voxels, only this level's burn here
    for (let k = 0; k < F.length; k++) {
      const v = F[k][0];
      if (lvl !== undefined && ((v / PLANE) | 0) !== lvl) continue;
      const i = lvl === undefined ? v : v % PLANE, x = i % W, y = (i / W) | 0;
      if (x < tx0 || x > tx1 || y < ty0 || y > ty1) continue;
      const hv = hash(i);
      if (!smoke) { this.st.fires++; g.drawImage(scorchTile(hv), x * T, y * T, T, T); continue; }
      const cx = x * T + 16, by = y * T + 26;
      // three puffs on a 2.4 s cycle each, rising 40 world units and widening as they thin
      for (let q = 0; q < 3; q++) {
        const ph = calm ? (q / 3) : ((t / 2.4 + q / 3 + (hv & 255) / 255) % 1);
        const kk = ph < 0.34 ? 0 : ph < 0.67 ? 1 : 2;
        const px = cx + Math.round((Math.sin((hv & 63) + ph * 3) * 4 + ph * 6) / 2) * 2 - 8;
        const py = by - 22 - Math.round((ph * 40) / 2) * 2;
        g.drawImage(puffTile(kk), px, py, 16, 16);
        this.st.puffs++;
      }
    }
    g.imageSmoothingEnabled = sm;
  }

  /**
   * Ground decals under the entities (world transform, after the terrain): puddles where hash < wet, in deep snow
   * drifts on the windward side of walls, and footprints in the snow (the snow itself is in the chunks). The
   * decals live in a view-anchored offscreen rebuilt when the wet level crosses a 1/16 step, the snow stage,
   * the sky glint or the wind side changes, the terrain changes (at most once a second) or the view leaves its
   * margin; a rebuild runs over frames (700 tiles a frame) into a back buffer. Drawing is one drawImage.
   */
  drawGround(g, s, view, ctx) {
    this.groundCover(g, s, view, ctx);
    this.st.fires = this.st.splashes = 0;
    this.drawBurning(g, s, view, ctx, false);
  }
  groundCover(g, s, view, ctx) {
    this.now = ctx.time || 0;
    const A = ctx.atmos || ATMOS.out, t = ctx.time || 0;
    const surf = A.surface !== 0;
    const wetStep = surf ? Math.min(16, (A.wet * 16 + 0.25) | 0) : 0;
    const deep = surf ? snowLying(s) : 0, snow = deep >= DRIFTS ? 3 : deep >= SEA2.pack.deep ? 2 : deep >= SEA2.pack.light ? 1 : 0;
    const look = lookOf(A), side = Math.abs(A.windX) >= Math.abs(A.windY) ? (A.windX > 0 ? 1 : 3) : (A.windY > 0 ? 2 : 0);
    const key = snow ? 1000 + snow * 10 + (snow === 3 ? side : 0) : wetStep ? wetStep * 100 + look : 0;
    if (!key) { this.groundS.ok = false; this.job = -1; this.groundKey = 0; this.st.puddles = 0; this.st.snow = 0; this.st.drifts = 0; }
    else {
      if (!s.L || !s.L.roof) return;
      const stale = key !== this.groundKey || !inView(this.groundS, view) || (this.groundDirty && t - this.groundAt > 1);
      if (stale && (this.job < 0 || this.jobKey !== key)) this.startGround(view, key);
      if (this.job >= 0) this.stepGround(s, A, snow, wetStep, look, side, this.groundS.ok ? 700 : 1e9);
      const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
      this.groundS.draw(g, 1);
      if (snow >= 2) this.drawPrints(g, s, view, A);
      g.imageSmoothingEnabled = sm;
    }
  }
  startGround(view, key) {
    const c = coverOf(view);
    this.groundB.place(c.x0, c.y0, c.x1, c.y1, c.q);
    this.groundB.g.clearRect(0, 0, this.groundB.cv.width, this.groundB.cv.height);
    this.job = c.y0; this.jobKey = key; this.groundAt = this.time || 0; this.groundDirty = false;
    this.st.puddles = 0; this.st.snow = 0; this.st.drifts = 0;
  }
  /** Paint up to `budget` tiles of the back buffer; swap it to the front when done. */
  stepGround(s, A, snow, wetStep, look, side, budget) {
    const B = this.groundB, L = s.L, g = B.g, q = B.q, D = ART / q;
    const wetLv = (wetStep * 255 * 0.16) / 16;
    const sx = side === 1 ? 1 : side === 3 ? -1 : 0, sy = side === 2 ? 1 : side === 0 ? -1 : 0;
    let n = 0, y = this.job;
    for (; y < B.ty0 + B.th && n < budget; y++) {
      for (let x = B.tx0; x < B.tx0 + B.tw; x++, n++) {
        const i = y * W + x, tt = L.terrain[i];
        if (L.roof[i] !== ROOF.OPEN || !NAT[tt]) continue;
        const hv = hash(i), px = (x - B.tx0) * D, py = (y - B.ty0) * D;
        if (snow) {
          this.st.snow++;
          if (snow === 3) {
            const u = x + sx, v = y + sy;
            if (u >= 0 && v >= 0 && u < W && v < H) { const j = v * W + u; if (L.terrain[j] === TER.ROCK || L.roof[j] !== ROOF.OPEN) { g.drawImage(driftDecal(side, (hv >> 3) & 1), px, py, D, D); this.st.drifts++; } }
          }
        } else if (SUB[tt] && (hv & 255) < wetLv) {
          const c = puddleDecal(look, (hv >> 8) % 3, (hv >> 11) & 1);
          const ox = Math.min(Math.max(0, ART - c.width), (hv >> 12) & 7), oy = Math.min(Math.max(0, ART - c.height), 3 + ((hv >> 15) & 7));
          g.drawImage(c, px + ox / q, py + oy / q, c.width / q, c.height / q); this.st.puddles++;
        }
      }
    }
    this.job = y;
    if (y >= B.ty0 + B.th) {
      const f = this.groundS; this.groundS = B; this.groundB = f; f.ok = false;
      this.groundKey = this.jobKey; this.job = -1; this.st.groundBuilds++;
    }
  }
  /** Footprints: a 64-entry ring of colonist steps on open snow, fading over 40 s. */
  drawPrints(g, s, view, A) {
    const P = this.fp, L = s.L, col = s.col, t = this.now;
    if (col && !A.reduce && t - P.at > 0.45) {
      P.at = t;
      const lvl = s.__lvl;
      for (let k = 0; k < col.length && k < 64; k++) {
        const c = col[k];
        if (!c || (lvl !== undefined && c.z !== lvl)) continue;
        const dx = c.x - P.lx[k], dy = c.y - P.ly[k];
        if (dx * dx + dy * dy < 100) continue;
        P.lx[k] = c.x; P.ly[k] = c.y;
        const tx = Math.floor(c.x / T), ty = Math.floor(c.y / T);
        if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
        const i = ty * W + tx;
        if (L.roof[i] !== ROOF.OPEN || !NAT[L.terrain[i]]) continue;
        const e = P.n++ % FOOT_MAX;
        P.x[e] = c.x; P.y[e] = c.y + 6; P.t[e] = t; P.r[e] = P.n & 1;
      }
    }
    const fx = this.fx, sheet = fx.sheetFoot || (fx.sheetFoot = fxSheet(fx.tintFoot, 1)), R = fx.rects;
    let n = 0;
    for (let e = 0; e < FOOT_MAX; e++) {
      const age = t - P.t[e];
      if (age < 0 || age > 40) continue;
      const x = P.x[e], y = P.y[e];
      if (x < view.x0 - 8 || x > view.x1 + 8 || y < view.y0 - 8 || y > view.y1 + 8) continue;
      const f = fx.foot[P.r[e] * 3 + (age < 20 ? 0 : age < 32 ? 1 : 2)], o = f * 6;
      g.drawImage(sheet, R[o], R[o + 1], R[o + 2], R[o + 3], Math.round((x - R[o + 4] * NPX) / NPX) * NPX + (P.r[e] ? 4 : -4), Math.round((y - R[o + 5] * NPX) / NPX) * NPX, R[o + 2] * NPX, R[o + 3] * NPX);
      n++;
    }
    this.st.prints = n;
  }

  /** Cloud shadows (surface, before the darkness) and the splash and ripple pool. */
  drawShade(g, s, view, ctx) {
    const A = ctx.atmos || ATMOS.out, t = ctx.time || 0;
    this.st.clouds = 0;
    if (A.surface === 0 || !s.L || !s.L.roof) return;
    if (this.openDirty && t - this.openAt > 1) { this.buildOpen(s); this.openAt = t; }
    const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
    // cloud shadows: drifting; static under Reduce motion; off under Battery saver; faint at strategic zoom
    if (A.cloud > 0.15 && !A.battery && this.open) {
      const step = A.cloud < 0.4 ? 0 : A.cloud < 0.6 ? 1 : A.cloud < 0.8 ? 2 : 3;
      const still = !!A.reduce, sp = 3 + A.wind * 10;
      const ax = still ? 0 : Math.floor(t * sp * (A.windX >= 0 ? 1 : -1) * (0.4 + Math.abs(A.windX))), ay = still ? 0 : Math.floor(t * sp * 0.5 * (A.windY >= 0 ? 1 : -1) * (0.3 + Math.abs(A.windY)));
      const S = this.cloudS, key = step;
      if (!inView(S, view, 2) || S.key !== key || (!still && (S.ax !== ax || S.ay !== ay) && t - S.at >= 0.1)) {
        const c = coverOf(view, 2);
        S.place(c.x0, c.y0, c.x1, c.y1, c.q);
        S.fill(cloudTile(0, step), ax, ay);
        S.fill(cloudTile(1, step), Math.floor(ax * 0.6) + 17, Math.floor(ay * 0.6) + 9);
        S.clip(this.open);
        S.key = key; S.ax = ax; S.ay = ay; S.at = t; S.n++; this.st.composes++;
      }
      S.draw(g, alphaOf((0.1 + 0.06 * Math.min(1, (A.cloud - 0.15) / 0.85)) * (A.strategic || view.z < 0.5 ? 0.5 : 1)));
      this.st.clouds = A.strategic || view.z < 0.5 ? 3 : still ? 1 : 2;
    }
    // splashes on ground and ripple rings on water: off under Reduce motion, Battery saver and strategic zoom
    const SP = this.sp;
    if (this.splashing(view, ctx)) {
      const dt = this.lastShade > 0 && t > this.lastShade ? Math.min(0.1, t - this.lastShade) : 0;
      SP.acc += dt * A.rain * 45;
      const L = s.L, fl = L.fluid;
      const tx0 = Math.max(0, Math.floor(view.x0 / T)), ty0 = Math.max(0, Math.floor(view.y0 / T)), tw = Math.min(W, Math.ceil(view.x1 / T)) - tx0, th = Math.min(H, Math.ceil(view.y1 / T)) - ty0;
      while (SP.acc >= 1 && tw > 0 && th > 0) {
        SP.acc -= 1;
        let e = -1;
        for (let k = 0; k < SPLASH_MAX; k++) if (!SP.on[k]) { e = k; break; }
        if (e < 0) { SP.acc = 0; break; }
        const x = tx0 + ((this.rnd() * tw) >> 16), y = ty0 + ((this.rnd() * th) >> 16), i = y * W + x, tt = L.terrain[i];
        if (!underSky(L, i)) continue;
        const water = (tt === TER.SHALLOW || tt === TER.DEEP || (fl && (fl[i] & 7) > 1)) && !(s.rt.occ && s.rt.occ[i] >= 0);   // on a bridge it splashes
        SP.on[e] = 1; SP.k[e] = water ? 1 : 0; SP.t[e] = t; SP.any = 1;
        SP.x[e] = x * T + 4 + ((this.rnd() * 24) >> 16); SP.y[e] = y * T + 6 + ((this.rnd() * 22) >> 16);
      }
      this.drawDrops(g, t, 0);
    } else { if (SP.any) { SP.on.fill(0); SP.any = 0; } SP.acc = 0; }
    this.lastShade = t;
    g.imageSmoothingEnabled = sm;
  }

  /** Rain drops show on the ground and on water: not under Reduce motion, Battery saver or strategic zoom. */
  splashing(view, ctx) {
    const A = ctx.atmos || ATMOS.out;
    return A.rain > 0.06 && !A.reduce && !A.battery && !A.strategic && view.z >= 0.5 && !ctx.lowDetail;
  }

  /** The splashes of the rain (water 0) or its rings on the water (1: before the entities, so a ring lies under whoever stands there). */
  drawDrops(g, t, water) {
    if (!this.sp.any) return;
    const SP = this.sp, fx = this.fx, sheet = fx.sheetWater || (fx.sheetWater = fxSheet(fx.tintWater, 1)), R = fx.rects, life = water ? 0.9 : 0.2;
    for (let k = 0; k < SPLASH_MAX; k++) {
      if (!SP.on[k] || SP.k[k] !== water) continue;
      const age = t - SP.t[k];
      if (age > life || age < 0) { SP.on[k] = 0; continue; }
      const f = water ? fx.ripple[Math.min(3, ((age / life) * 4) | 0)] : fx.splash[age < 0.1 ? 0 : 1], o = f * 6;
      g.drawImage(sheet, R[o], R[o + 1], R[o + 2], R[o + 3], Math.round(SP.x[k] / NPX - R[o + 4]) * NPX, Math.round(SP.y[k] / NPX - R[o + 5]) * NPX, R[o + 2] * NPX, R[o + 3] * NPX);
      this.st.splashes++;
    }
  }

  /** Rebuild the W x H open-sky mask in the cast colour (one pixel per tile). */
  buildMask(s, kind) {
    const c = CAST[kind];
    if (!c) { this.maskKind = kind; return; }
    if (!this.mask) { this.mask = document.createElement('canvas'); this.mask.width = W; this.mask.height = H; this.maskG = this.mask.getContext('2d'); this.maskImg = this.maskG.createImageData(W, H); }
    const d = this.maskImg.data, L = s.L;
    const hex = parseInt(c[0].slice(1), 16), r = (hex >> 16) & 255, gg = (hex >> 8) & 255, b = hex & 255, a = Math.round(c[1] * 255);
    for (let i = 0; i < W * H; i++) {
      d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = underSky(L, i) ? a : 0;
    }
    this.maskG.putImageData(this.maskImg, 0, 0);
    this.maskKind = kind; this.maskDirty = false;
  }

  /**
   * After the darkness (world transform): fog sheets (and cavern mist below the surface), the weather cast,
   * rain and snow sheets (3 slants by wind, 2 intensities; half density under Reduce motion and Battery
   * saver; none at strategic zoom) and lightning (at most one flash per 4 s; a 1-frame dim pulse under
   * Reduce motion; never white).
   */
  drawSky(g, s, view, ctx) {
    const kind = this.kind, A = ctx.atmos || ATMOS.out;
    this.now = ctx.time || 0;
    this.st.drops = 0; this.st.fog = 0; this.st.mist = 0; this.st.precip = 0; this.veil = 0;   // veil: how strong the fog lies over the view (the people are drawn through it)
    const t = ctx.time || 0, surf = A.surface !== 0;
    const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
    if (s.L) this.watchSeen(s.L, t);
    if (s.L && s.L.roof && this.openDirty && t - this.openAt > 1) { this.buildOpen(s); this.openAt = t; }
    // fog: the sim's fog plus a cosmetic morning mist on calm days, burnt off by 10:00
    let fog = A.fog;
    if (surf) {
      const m = ((s.tick % TICKS_PER_DAY) / TICKS_PER_MIN) | 0, se = seasonNow(s), day = (s.tick / TICKS_PER_DAY) | 0;
      if ((se === 0 || se === 2) && A.wind < 0.35 && A.rain < 0.1 && (hash(day * 7 + 3) & 3) === 0 && m >= 180 && m < 600) {
        const mist = m < 510 ? 0.3 : (0.3 * (600 - m)) / 90;
        if (mist > fog) fog = mist;
      }
      { const fb = fogBoost(s, A, se, m); if (fb > fog) fog = fb; }   // v0.9 ATM: Thaw morning fog banks
    }
    if (surf && fog > (A.strategic ? 0.35 : 0.08) && this.open) {   // a thin mist is only blots on a far view
      const d = fog < 0.35 ? 0 : fog < 0.65 ? 1 : 2, still = !!(A.reduce || A.battery);
      const ax = still ? 0 : Math.floor(t * (1 + A.wind * 5) * (A.windX >= 0 ? 1 : -1)), ay = still ? 0 : Math.floor(t * 0.6);
      const S = this.fogS;
      if (!inView(S, view) || S.key !== d || (!still && (S.ax !== ax || S.ay !== ay) && t - S.at >= 0.1)) {
        const c = coverOf(view);
        S.place(c.x0, c.y0, c.x1, c.y1, c.q);
        S.fill(fogTile(0, d), ax, ay);
        if (d) S.fill(fogTile(1, d - 1), -Math.floor(ax * 0.7) + 23, Math.floor(ay * 0.5) + 5);
        S.clip(this.open, true);
        S.key = d; S.ax = ax; S.ay = ay; S.at = t; S.n++; this.st.composes++;
      }
      this.veil = (0.18 + 0.22 * (fog > 1 ? 1 : fog)) * (1 - 0.35 * A.night);   // thinner by night: a mist without light on it is not grey
      S.draw(g, alphaOf(this.veil));   // a veil, not a wall: colonists read through it (6.1.5)
      this.st.fog = still ? 1 : 2;
    }
    // below the surface: a static mist over cavern water and the ember layer (heat haze)
    if (!surf && this.mistN > 0 && !A.strategic) {
      const S = this.mistS;
      if (!inView(S, view)) { const c = coverOf(view); S.place(c.x0, c.y0, c.x1, c.y1, c.q); S.fill(fogTile(0, 0), 0, 0); S.clip(this.mistM, true); S.n++; this.st.composes++; }
      S.draw(g, AH[30]);
      this.st.mist = 1;
    }
    if (kind !== 'clear' && CAST[kind]) {
      if (this.maskKind !== kind || (this.maskDirty && t - this.maskAt > 1)) { this.buildMask(s, kind); this.maskAt = t; }
      if (this.mask && this.maskKind === kind) {
        const x0 = Math.max(0, Math.floor(view.x0 / T)), y0 = Math.max(0, Math.floor(view.y0 / T));
        const x1 = Math.min(W, Math.ceil(view.x1 / T) + 1), y1 = Math.min(H, Math.ceil(view.y1 / T) + 1);
        g.drawImage(this.mask, x0, y0, x1 - x0, y1 - y0, x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T);
      }
    }
    this.drawPrecip(g, s, view, ctx, A);
    if (surf) drawMotes(g, s, view, ctx);   // v0.9 ATM: wind motes
    this.drawLightning(g, view, A, surf && (kind === 'storm' || (A.rain > 0.75 && A.cloud > 0.8)));
    g.imageSmoothingEnabled = sm;
  }
  drawPrecip(g, s, view, ctx, A) {
    const t = this.now;
    const rainA = A.rain, snowA = A.snowFall, rain = rainA >= snowA, amt = rain ? rainA : snowA;
    if (amt < 0.06 || A.surface === 0) return;
    if (ctx.lowDetail || view.z < 0.5 || A.strategic) return; // the strategic view keeps only the cast
    const L = s.L, half = !!(A.reduce || A.battery), calm = !!A.reduce;
    let heavy = amt > 0.6 ? 1 : 0, checker = false;
    if (half) { if (heavy) heavy = 0; else checker = true; }
    const slant = rain && !calm ? (A.windX > 0.3 ? 1 : A.windX < -0.3 ? -1 : 0) : 0;
    const sheet = precipSheet(rain ? 0 : 1, heavy, slant), sp = rain ? dropTile() : flakeTile();
    if (!this.blk || (this.blkDirty && t - this.blkAt > 1)) { this.buildBlocks(s); this.blkAt = t; }
    const every = (rain ? 3 : 4) * (heavy ? 1 : 2) * (checker ? 2 : 1), fall = rain ? 520 : 70, sw = rain ? 2 : 4, sh = rain ? 8 : 4;
    const tx0 = Math.max(0, Math.floor(view.x0 / T)), tx1 = Math.min(W - 1, Math.floor(view.x1 / T));
    const ty0 = Math.max(0, Math.floor(view.y0 / T)), ty1 = Math.min(H - 1, Math.floor(view.y1 / T));
    const bw = Math.ceil(W / BLK), BS = BLK * T;
    // the sheet scrolls down (rain fast, snow slowly, drifting with the wind); whole art pixels only
    const raw = calm ? 0 : (t * fall * 0.5) | 0, offY = raw & 63;
    const offX = calm ? 0 : rain ? ((raw * slant) >> 1) & 63 : (((t * A.windX * 24) | 0) + Math.round(Math.sin(t * 1.3) * 2)) & 63;
    this.st.precip = (rain ? 1 : 2) + (heavy ? 4 : 0) + (checker ? 8 : 0) + (slant + 1) * 16;
    for (let by = (ty0 / BLK) | 0; by <= ((ty1 / BLK) | 0); by++) for (let bx = (tx0 / BLK) | 0; bx <= ((tx1 / BLK) | 0); bx++) {
      const open = this.blk[by * bw + bx];
      if (!open || (checker && ((bx + by) & 1))) continue;
      if (open === BLK * BLK) { g.drawImage(sheet, 64 - offX, 64 - offY, 64, 64, bx * BS, by * BS, BS, BS); this.st.drops++; continue; }
      // a block at a roof or rock edge: drops on its open tiles one by one
      for (let y = by * BLK; y < Math.min(H, by * BLK + BLK); y++) for (let x = bx * BLK; x < Math.min(W, bx * BLK + BLK); x++) {
        const i = y * W + x, hv = hash(i);
        if (hv % every) continue;
        if (!underSky(L, i)) continue;
        const ph = calm ? ((hv >> 8) & 31) / 32 : ((t * fall) / T + ((hv >> 8) & 255) / 255) % 1;
        const dx = rain ? 0 : Math.round(Math.sin(t * 1.3 + (hv & 31)) * 3) * 2;
        const px = x * T + (((hv >> 4) & 7) * 4) + dx, py = y * T + Math.round((ph * (T - sh)) / 2) * 2;
        g.drawImage(sp, px, py, sw, sh);
        this.st.drops++;
      }
    }
  }
  /**
   * Lightning: a sim strike (the 'lightning' event) or, in a storm on the surface, a distant flash every
   * 5-17 s. A flash fills the view for 2 frames in mist (alpha 0.2, then 0.1; never white); under Reduce
   * motion a 1-frame slate pulse (0.08). At most one flash per FLASH_GAP seconds: strikes in between wait
   * and merge. Thunder (onThunder) follows 0.5-3 s later. Every flash frame goes to the frame log.
   */
  drawLightning(g, view, A, storm) {
    const F = this.fl, t = this.now;
    if (storm) { if (!F.next) F.next = t + 2 + this.rnd() / 10923; else if (t >= F.next) { F.queued++; F.power = 0.5 + this.rnd() / 163840; F.next = t + 5 + this.rnd() / 5461; } }
    else F.next = 0;
    if (F.thunderAt && t >= F.thunderAt) { F.thunderAt = 0; this.st.thunder++; if (this.onThunder) { try { this.onThunder(F.power); } catch (_) { /* audio is optional */ } } }
    if (A.surface === 0) { F.queued = 0; }
    if (!F.frames && F.queued && t - F.last >= FLASH_GAP) {
      F.queued = 0; F.last = t; F.kind = A.reduce ? 1 : 0; F.frames = A.reduce ? 1 : 2;
      F.thunderAt = t + 0.5 + this.rnd() / 26214; this.st.flashes++;
    }
    this.st.flashKind = F.frames ? F.kind + 1 : 0;
    if (!F.frames) return;
    const a = F.kind ? 8 : F.frames === 2 ? 20 : 10;   // hundredths
    g.globalAlpha = AH[a]; g.fillStyle = F.kind ? PAL.slate2 : PAL.mist;
    const x0 = Math.floor(view.x0) - T, y0 = Math.floor(view.y0) - T;
    g.fillRect(x0, y0, Math.ceil(view.x1) + T - x0, Math.ceil(view.y1) + T - y0);
    g.globalAlpha = 1;
    const e = (this.flogN++ % FLOG) * 2; this.flog[e] = t; this.flog[e + 1] = a / 100;
    F.frames--;
  }
}

/** Cracks over the rumbling tiles (after the darkness, so they read in a dark tunnel). */
WeatherLayer.prototype.drawRumble = function drawRumble(g, s, view, ctx) {
  const q = s && s.colony && s.colony.world && s.colony.world.caveQ;
  if (!q || !q.length) return;
  const t = ctx.time || 0, shake = ctx.reduceMotion ? 0 : (((t * 18) | 0) & 1) * 2 - 1;
  const sm = g.imageSmoothingEnabled; g.imageSmoothingEnabled = false;
  const lvl = s.__lvl;   // caveQ holds voxels: crack only this level's rumbling tiles, at their plane position
  for (const e of q) {
    const v = e[0];
    if (lvl !== undefined && ((v / PLANE) | 0) !== lvl) continue;
    const i = lvl === undefined ? v : v % PLANE, x = i % W, y = (i / W) | 0;
    if ((x + 1) * T < view.x0 || x * T > view.x1 || (y + 1) * T < view.y0 || y * T > view.y1) continue;
    g.drawImage(crackTile(hash(i)), x * T + shake * 2, y * T, T, T);
  }
  g.imageSmoothingEnabled = sm;
};

/** Season index (0 Thaw .. 3 Deepcold) of a colony now. */
export const seasonNow = (s) => (s ? seasonOf(s.tick) : 0);
