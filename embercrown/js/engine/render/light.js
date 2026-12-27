// Light layer (owner C; doc 12.4 "Light and darkness"). It keeps one texture at ppt (LIGHT_PPT, 4) px per
// tile that combines fog, roof darkness, the sky level and firelight, and draws it scaled over the world.
// The sim's map s.rt.light (js/game/world/light.js, Uint8 0-3) says which tiles are lit; its four steps are far too
// coarse to draw, so v0.11.2 draws the same lights (light.js levelSources) as pools:
//   - Each light floods the open tiles round it (8-way, no corner cutting, blocked by rock, walls and closed doors: B's own
//     rule, world/pass.js isOpaque) and takes a share of the darkness off each, most at the flame and none at the rim
//     (reach). Shares of several lights add up, so a row of torches lights a hall evenly. The way round a corner
//     counts, a straight way is a true circle.
//   - The sky lights open tiles at the grade look's level and spills two tiles in under a roof (skyLevel).
//   - Light the sim has with no flame near (a shaft, a stair, lumenite) shows at its own level, without the warm cast.
//   - A tile's colour and darkness are read at its centre; the edges and corners between tiles that see each other take
//     the mean, and the pixels between are interpolated: no tile shows its edge in an open room.
//   - A wall or rock tile runs from the light on one side of it to the light on the other, brighter side first, and is never
//     darker than its dim body (ROCK_BODY), which rock with no open neighbour shows. Light never shows on the far side of a wall.
//   - Unexplored open tiles (fog bit 0) are fog.
// Kindled: the light is soft. The texture is small and is scaled up smoothly, with no bands and no dither; shade is a cool
// violet a floor can still be read through, and the bloom at each flame (gatherPools) is drawn by render/glow.js.
// Updates: changed tiles (light, fog, roof, terrain or opacity diffed against shadow copies when s.tick moves, plus
// markTile from the terrain patch queue), the reach of lights beside a changed wall or door, and what those touch; a full
// rebuild when the grade look changes or on setState. Only the bounding box of the visible tiles that carry darkness is
// drawn (nothing at noon on open ground). Flames flicker by modulating the alpha round them (cfg.flickerFlames nearest).
// The ruin of a fallen hold (colony/fall.js isFallen) ignores rt.light: every fire is out, so only the
// sky lights it ("The Hearth goes cold"); the entity layer reports no flames there (render/kit.js fireCold).
// Hollow emissive rims (SP.EMIS) are drawn after the darkness, as in the roguelite.
// The colour grade (W5.3; EMBERCROWN-WORLD.md 6.5): the sky level and the open-sky colour and least
// alpha come from the grade look (render/atmos.js gradeOf: the hour's keyframe, the season and the cloud;
// palette.js GRADE_LOOKS), so the look index IS the rebuild key: a clear day rebuilds the texture 6 times and the
// grade costs nothing per frame. setAmbient (debug scenes) bypasses it: the level it gives, today's night colour, no floor.

import { TILE, W, H, PLANE, TER_OPAQUE, ROOF, TER, getBit, DX8, DY8, zS } from '../../game/core/grid.js';
import { ambientOf, gradeOf, NIGHT_AMB } from './atmos.js';
import { GRADE_LOOKS } from '../art/palette.js';
import { bandOfLevel } from '../art/vertical.js';
import { unknownColour } from '../art/ground.js';
import { structDef } from '../../game/core/content.js';
import { isOpaque } from '../../game/world/pass.js';
import { levelSources } from '../../game/world/light.js';
import * as SP from '../sprites.js';
import { isFallen } from '../../game/colony/fall.js';

const T = TILE;
/** Darkness alpha at light level 0, 1, 2, 3 (S2: readable 1-tile tunnels at level 1). */
// Level 0 is 200 (was 236 in the S2 spike): an unlit dug tunnel stays readable as a darker groove
// next to the rock body (ROCK_BODY, level 1), which matters for digging in Stage 1a.
// Kindled: shade is a cool violet you can still read a floor through, not black. Two scales: under a roof (DARK_ALPHA) and
// under the open sky, where night has to look like night (SKY_ALPHA).
export const DARK_ALPHA = Object.freeze([132, 102, 62, 0]);
const SKY_ALPHA = [176, 146, 84, 0];
export { NIGHT_AMB, ambientOf };
const onScale = (S, lv) => { if (lv >= 3) return 0; if (lv <= 0) return S[0]; const k = lv | 0; return Math.round(S[k] + (S[k + 1] - S[k]) * (lv - k)); };
const alphaOf = (lv) => onScale(DARK_ALPHA, lv), skyAlpha = (lv) => onScale(SKY_ALPHA, lv);
/** The share of its colour a thing loses on light level lv (0 to 3), 0 to 1. */
export const darkOf = (lv) => alphaOf(lv) / 255;
const NIGHT_RGB = [10, 12, 34], UNDER_RGB = [15, 12, 26], FOG_RGB = [23, 19, 36], FOG_A = 245;
const AMB_STEPS = 8;    // a debug ambient is quantised to these steps a level
const HANG = { x: 0, y: 0, top: 0 };
/** Where the foot of wall light b is drawn (x, y in world units) and the top edge of its wall (top): up the front on the
 *  south face, out from the edge half way up on a side, behind the top edge on the north face. A built wall stands 16
 *  units above its tile (walls.js FACE), natural rock none. art/lights2.js draws there and the bloom sits there; one
 *  record, used again by the next call. */
export function hangOf(s, b) {
  const i = b.y * W + b.x, built = s && s.L && s.rt && s.rt.occ && s.rt.occ[i] >= 0 && s.L.terrain[i] !== TER.ROCK, f = b.rot & 3;
  HANG.top = b.y * T - (built ? 16 : 0);
  HANG.x = b.x * T + (f === 1 ? T : f === 3 ? 0 : T >> 1);
  HANG.y = f === 2 ? (b.y + 1) * T - 2 : f === 0 ? HANG.top + 8 : b.y * T + (built ? 14 : 22);
  return HANG;
}
/** What covers a roofed place nobody has seen (a sealed vault, a cavern): the colour undiscovered rock shows on that level, solid, so no secret shows through. */
export function veilOf(z) {
  const n = parseInt(unknownColour(bandOfLevel(z - zS)).slice(1), 16), k = BODY_A / 255, mix = (c, u) => Math.round(c + (u - c) * k);
  return ((255 << 24) | (mix(n & 255, UNDER_RGB[2]) << 16) | (mix((n >> 8) & 255, UNDER_RGB[1]) << 8) | mix(n >> 16, UNDER_RGB[0])) >>> 0;
}
/** Light level of a rock body with no open face (under a rock roof): dim, so unexplored massif reads as rock and unlit tunnels as darker grooves. */
export const ROCK_BODY = 1;
const BODY_A = alphaOf(ROCK_BODY);
const OPAQUE = -1, FOG = -2, BODY = -3, FOG32 = ((FOG_A << 24) | (FOG_RGB[2] << 16) | (FOG_RGB[1] << 8) | FOG_RGB[0]) >>> 0;

// ambientOf (the continuous clock level) and NIGHT_AMB live in atmos.js (re-exported above).
/** Ambient under a roof: built roofs let some light in by day, rock roofs none. */
const roofAmb = (roof, sky) => (roof === ROOF.OPEN ? sky : roof === ROOF.BUILT ? Math.min(sky, 1.6) : 0);
/** Light level of a darkness alpha (alphaOf undone). */
const levelOfAlpha = (a) => { const S = DARK_ALPHA; return a >= S[1] ? Math.max(0, (S[0] - a) / (S[0] - S[1])) : a >= S[2] ? 1 + (S[1] - a) / (S[1] - S[2]) : 2 + (S[2] - a) / S[2]; };

// Packed RGBA (little-endian Uint32: 0xAABBGGRR).
const rgba32 = (r, g, b, a) => (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;
// The colour of the veil by the share of light w a tile has from flames: cool violet shade, a dusky rose where the pool ends,
// amber, then the pale gold round the flame. Drawn at the tile's alpha it tints as much as it covers.
const WARM_STOPS = [[0, ...UNDER_RGB], [0.3, 42, 26, 30], [0.6, 122, 62, 44], [0.85, 226, 138, 66], [1, 255, 184, 104]];
function warmOf(w, c) {
  let k = 0; while (k < 3 && w >= WARM_STOPS[k + 1][0]) k++;
  const p = WARM_STOPS[k], q = WARM_STOPS[k + 1];
  return p[c + 1] + (q[c + 1] - p[c + 1]) * (w - p[0]) / (q[0] - p[0]);
}
/** How hard the lights add up to a tile's glow: under 1, so a pool still falls off from its flame where many lights meet. */
const GATHER = 0.62;
/** The share of the darkness a light of level 1, 2, 3 takes off its own tile. */
const TAKES = [0, 0.5, 0.9, 0.97];
/** The share of the darkness firelight leaves however many lights there are: its warm cast (WARM), so a hall at night is lit, not day. */
const CAST = 0.17;
/** The warm cast on the top of rock and walls: weaker, so the dark mass stays dark beside a lit floor. */
const ON_ROCK = 0.62;
const UNIT = 1024;      // shares are kept as whole numbers of -ln(1 - share) * UNIT, so taking a light away undoes it exactly
const SRC_EVERY = 20;   // ticks between looks at the light list when nothing on the level changed
/** Light px a tile: few, because the picture is scaled up smoothly (the pools and shades have no pixels of their own). */
const LIGHT_PPT = 4;
const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const BUCKETS = [];
let DIST = null;

export class LightLayer {
  constructor(cfg) {
    this.cfg = cfg;
    this.c = null; this.g = null; this.img = null; this.px = null;
    this.ppt = LIGHT_PPT;
    this.s = null; this.real = null;
    this.stale = true; this.ambOverride = null;   // stale: the whole texture is to be made again
    this.look = -1;            // the grade look of the texture (-1: the setAmbient override)
    this.sky = NIGHT_RGB;      // open-sky darkness colour of the look
    this.floor = 0;            // least open-sky darkness alpha of the look
    this.grades = 0;           // look changes (each is a full rebuild)
    this.prev = null;          // shadow copies for the diff
    this.lv = null;            // per tile: the drawn light level of an open tile, else OPAQUE (rock or a wall beside one), BODY (deeper in) or FOG
    this.rgb = null;           // per tile: 0xAABBGGRR at its centre (colour and darkness)
    this.fire = null;          // per tile: the summed shares of the lights that reach it
    this.src = new Map();      // the lights of the level: key -> { x, y, lvl, r, at, add }
    this.dirty = [];           // tiles to refresh
    this.dirtyMark = null;     // Uint8Array(PLANE) de-dupe
    this.pools = [];           // the flames' places and reach (gatherPools)
    this.flames = [];          // tile indexes of flames (set by the entity layer each frame)
    this.flickerNext = 0; this.flickerOn = new Int32Array(0); this.flickerOnN = 0; this.flickerBlkN = 0;
    this.st = { full: 0, tiles: 0, lastMs: 0, fullMs: 0, drawn: 0 };
    this.curA = 0;
    this.veil = FOG32;
    this.cold = false;         // the ruin: rt.light is ignored (every fire is out)
  }

  setState(s, opts = {}) {
    this.s = s; this.real = s.__L ? Object.getPrototypeOf(s) : s; this.z = s.__lvl | 0;   // a level view inherits from the hold (levelview.js)
    this.veil = veilOf(this.z);
    this.ppt = opts.ppt || LIGHT_PPT;
    if (!this.c) { this.c = document.createElement('canvas'); this.g = this.c.getContext('2d'); }
    const cw = W * this.ppt, ch = H * this.ppt;
    if (this.c.width !== cw || this.c.height !== ch) { this.c.width = cw; this.c.height = ch; }
    this.img = this.g.createImageData(cw, ch);
    this.texV = (this.texV | 0) + 1;    // counts the changes of the texture: draw() smooths it again only after one
    this.px = LE ? new Uint32Array(this.img.data.buffer) : null;
    this.base = new Uint8Array(cw * ch); // alpha before flicker
    this.dirtyMark = new Uint8Array(PLANE); this.dirty = [];
    this.lv = new Float32Array(PLANE); this.rgb = new Uint32Array(PLANE); this.fire = new Int32Array(PLANE); this.src = new Map(); this.srcAt = 0;
    this.chg = []; this.chgMark = new Uint8Array(PLANE); this.gen = 0; this.wrote = new Uint32Array(PLANE);
    this.pt = new Float64Array(36);     // the nine points of a tile: r, g, b, a each
    this.tileA = new Uint8Array(PLANE); // max alpha written for each tile (a fully lit view skips the draw)
    this.prev = { light: new Uint8Array(PLANE), roof: new Uint8Array(PLANE), ter: new Uint8Array(PLANE), fog: new Uint8Array(s.L.fog.length), known: new Uint8Array(s.L.known ? s.L.known.length : 0), op: new Uint8Array(PLANE), tick: -1 };
    this.stale = true; this.look = -1;
    this.flickerOnN = 0; this.flickerBlkN = 0;
  }
  /** Force the ambient sky level (debug scenes); null returns to the clock. */
  setAmbient(v) { this.ambOverride = v; this.stale = true; }
  markTile(i) { if (this.dirtyMark && !this.dirtyMark[i]) { this.dirtyMark[i] = 1; this.dirty.push(i); } }
  markAll() { this.stale = true; }
  /** Mark the tiles within r of tile i. */
  markNear(i, r) {
    const cx = i % W, cy = (i / W) | 0;
    for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) this.markTile(y * W + x);
  }

  /** Opaque for light: rock terrain, walls and closed doors (B's isOpaque, the sim's own rule). */
  opaque(s, i) { return TER_OPAQUE[s.L.terrain[i]] === 1 || (s.rt.occ && s.rt.occ[i] >= 0 && isOpaque(s, i)); }

  // ---- the lights ------------------------------------------------------------------------------------------------
  /** Flood light e over the open tiles it reaches: at (tiles) and add (its share on each). */
  reach(e) {
    const op = this.prev.op, R10 = e.r * 10, at = [], add = [], k = TAKES[Math.min(3, e.lvl)], src = e.y * W + e.x;
    if (!DIST || DIST.length !== PLANE) DIST = new Int16Array(PLANE).fill(-1);
    while (BUCKETS.length <= R10) BUCKETS.push([]);
    DIST[src] = 0; BUCKETS[0].push(src);
    for (let d = 0; d <= R10; d++) {
      const bk = BUCKETS[d];
      for (let q = 0; q < bk.length; q++) {
        const c = bk[q];
        if (DIST[c] !== d) continue;
        const cx = c % W, cy = (c / W) | 0, dx = Math.abs(cx - e.x), dy = Math.abs(cy - e.y);
        at.push(c);
        // the true distance, plus what the way round a wall adds
        const t = (Math.sqrt(dx * dx + dy * dy) + (d - 10 * Math.max(dx, dy) - 4 * Math.min(dx, dy)) / 10) / (e.r + 1);
        add.push(op[c] || t >= 1 ? 0 : Math.round(-Math.log(1 - k * (1 - Math.pow(t, 1.7))) * UNIT));
        for (let j = 0; j < 8; j++) {
          const nx = cx + DX8[j], ny = cy + DY8[j], nd = d + (j < 4 ? 10 : 14);
          if (nd > R10 || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (op[n] || (DIST[n] >= 0 && DIST[n] <= nd)) continue;
          if (j >= 4 && (op[cy * W + nx] || op[ny * W + cx])) continue;   // no corner cutting
          DIST[n] = nd; BUCKETS[nd].push(n);
        }
      }
    }
    for (let d = 0; d <= R10; d++) { const bk = BUCKETS[d]; for (let q = 0; q < bk.length; q++) DIST[bk[q]] = -1; bk.length = 0; }
    e.at = at; e.add = add;
  }
  /** Add (sign 1) or take away (-1) the shares of light e. */
  shine(e, sign) { const f = this.fire; for (let k = 0; k < e.at.length; k++) if (e.add[k]) { f[e.at[k]] += sign * e.add[k]; this.markTile(e.at[k]); } }
  /** Bring the lights up to date: new and gone ones, and those within reach of the tiles in `moved` (a wall or door came or went). */
  syncLights(moved) {
    const seen = new Set(), src = this.src;
    let changed = !this.pools.length;
    this.srcAt = this.real.tick + SRC_EVERY;
    if (!this.cold) for (const [x, y, lvl, r] of levelSources(this.real, this.z)) {
      const key = ((y * W + x) * 64 + r) * 4 + lvl;
      seen.add(key);
      if (!src.has(key) && lvl > 0) { const e = { x, y, lvl, r, at: null, add: null }; this.reach(e); this.shine(e, 1); src.set(key, e); changed = true; }
    }
    for (const [key, e] of src) {
      if (!seen.has(key)) { this.shine(e, -1); src.delete(key); changed = true; continue; }
      for (let k = 0; k < moved.length; k++) {
        if (Math.abs((moved[k] % W) - e.x) > e.r + 1 || Math.abs(((moved[k] / W) | 0) - e.y) > e.r + 1) continue;
        this.shine(e, -1); this.reach(e); this.shine(e, 1); break;
      }
    }
    if (changed) this.gatherPools();
  }
  /** Where each flame burns, for the bloom (render/glow.js): x, y in world units and the light's reach, three numbers a light. */
  gatherPools() {
    const P = this.pools, held = new Map();
    P.length = 0;
    if (this.src.size) for (const b of this.real.bld) {   // a lamp on a wall lights the tile in front of it: its flame is where the lamp hangs
      if (!b || b.st !== 'done' || (b.z !== undefined && (b.z | 0) !== this.z)) continue;
      if (!(b.def.startsWith('wall_') || b.def === 'crystal_sconce')) {   // a hearth of several tiles burns in its middle
        const d = structDef(b.def), z = d && d.size;
        if (!z || z[0] * z[1] < 2) continue;
        const w = b.rot & 1 ? z[1] : z[0], h = b.rot & 1 ? z[0] : z[1], mid = [b.x + w / 2, b.y + h / 2];
        for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) held.set(y * W + x, mid);
        continue;
      }
      const r = b.rot & 3, dx = r === 1 ? 1 : r === 3 ? -1 : 0, dy = r === 2 ? 1 : r === 0 ? -1 : 0;
      if (held.has((b.y + dy) * W + b.x + dx)) continue;
      const H = hangOf(this.s, b);
      held.set((b.y + dy) * W + b.x + dx, [(H.x + dx * 6) / T, (H.y - 16) / T]);
    }
    for (const e of this.src.values()) {
      const at = held.get(e.y * W + e.x);
      P.push((at ? at[0] : e.x + 0.5) * T, (at ? at[1] : e.y + 0.15) * T, e.r);
    }
  }

  // ---- a tile's own colour and darkness --------------------------------------------------------------------------
  /** Sky level of an open tile: its own under the sky, one and two levels less on the first two tiles in under a roof. */
  skyLevel(s, i, sky) {
    const roof = s.L.roof, op = this.prev.op;
    if (roof[i] === ROOF.OPEN) return sky;
    const a = roofAmb(roof[i], sky);
    if (sky - 1 <= a) return a;
    const x = i % W, y = (i / W) | 0;
    let far = false;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (op[j]) continue;
      if (roof[j] === ROOF.OPEN) return sky - 1;
      for (let e = 0; e < 4 && !far; e++) {
        const mx = nx + DX8[e], my = ny + DY8[e];
        if (mx >= 0 && my >= 0 && mx < W && my < H && !op[my * W + mx] && roof[my * W + mx] === ROOF.OPEN) far = true;
      }
    }
    return far && sky - 2 > a ? sky - 2 : a;
  }
  /** Note that tile i now reads v (its packed colour and darkness) at light level l. */
  put(i, v, l) {
    if (this.rgb[i] === v && this.lv[i] === l) return;
    this.rgb[i] = v; this.lv[i] = l;
    if (!this.chgMark[i]) { this.chgMark[i] = 1; this.chg.push(i); }
  }
  /** An open or fogged tile's colour and darkness (rim does the opaque ones, from these). */
  level(s, i, sky) {
    const L = s.L;
    if (this.prev.op[i]) { if (this.lv[i] !== OPAQUE && this.lv[i] !== BODY) this.put(i, 0, OPAQUE); return; }
    if (!getBit(L.fog, i)) { this.put(i, L.roof[i] === ROOF.OPEN ? FOG32 : this.veil, FOG); return; }
    const open = L.roof[i] === ROOF.OPEN, fire = this.fire[i], lt = s.rt.light && !this.cold ? s.rt.light[i] : 0;
    let v = this.skyLevel(s, i, sky);
    if (!fire && lt > v + 0.25) v = lt;
    let a = open ? skyAlpha(v) : alphaOf(v);
    if (open && a < this.floor) a = this.floor;   // the grade floor
    const c = open ? this.sky : UNDER_RGB, w = fire ? 1 - Math.exp(-fire * GATHER / UNIT) : 0;
    a = Math.round(a * (1 - (1 - CAST) * w));
    if (!fire) { this.put(i, rgba32(c[0], c[1], c[2], a), levelOfAlpha(a)); return; }
    const k = Math.min(1, w * 1.4);   // under the open sky the pool takes over from the night's own colour
    this.put(i, rgba32(c[0] + (warmOf(w, 0) - c[0]) * k, c[1] + (warmOf(w, 1) - c[1]) * k, c[2] + (warmOf(w, 2) - c[2]) * k, a), levelOfAlpha(a));
  }
  /** An opaque tile's centre: near the brightest open tile beside it, else at its corners; else its own body. */
  rim(s, i, sky) {
    const x = i % W, y = (i / W) | 0, lv = this.lv, rgb = this.rgb;
    let best = -1, n = 0, r = 0, g = 0, b = 0, a = 0;
    const seen = !s.L.known || s.L.terrain[i] !== TER.ROCK || getBit(s.L.known, i);   // rock nobody has seen is drawn black: no light on it
    if (seen) for (let d = 0; d < 8; d++) {
      if (d === 4 && n) break;
      const nx = x + DX8[d], ny = y + DY8[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx, l = lv[j];
      if (l < 0) continue;
      const v = rgb[j]; n++; r += v & 255; g += (v >> 8) & 255; b += (v >> 16) & 255; a += v >>> 24;
      if (best < 0 || v >>> 24 < rgb[best] >>> 24) best = j;
    }
    if (n) { const v = rgb[best], m = 0.75 * ON_ROCK, o = 0.25 * ON_ROCK / n; this.put(i, rgba32((v & 255) * m + r * o, ((v >> 8) & 255) * m + g * o, ((v >> 16) & 255) * m + b * o, Math.min(BODY_A, ((v >>> 24) * 0.75 + a * 0.25 / n))), OPAQUE); return; }
    const open = s.L.roof[i] === ROOF.OPEN, c = open ? this.sky : UNDER_RGB;
    if (!open && s.L.terrain[i] !== TER.ROCK && !getBit(s.L.fog, i)) { this.put(i, this.veil, FOG); return; }   // the wall of a place nobody has seen
    this.put(i, rgba32(c[0], c[1], c[2], open ? Math.max(skyAlpha(sky), this.floor) : BODY_A), BODY);
  }

  // ---- pixels ----------------------------------------------------------------------------------------------------
  pixel(p, tx, ty, r, g, b, a) {
    const q = a > 255 ? 255 : a < 0 ? 0 : a | 0;
    this.base[p] = a;
    if (q > this.curA) this.curA = q;
    if (this.px) this.px[p] = rgba32(r, g, b, q);
    else { const d = this.img.data, o = p * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = q; }
  }
  /** Fill tile (x, y) with one colour. */
  fill(x, y, v) {
    const ppt = this.ppt, cw = W * ppt, a = v >>> 24, px = this.px;
    if (a > this.curA) this.curA = a;
    for (let ty = y * ppt; ty < (y + 1) * ppt; ty++) {
      const p = ty * cw + x * ppt;
      this.base.fill(a, p, p + ppt);
      if (px) px.fill(v, p, p + ppt); else for (let k = 0; k < ppt; k++) this.pixel(p + k, x * ppt + k, ty, v & 255, (v >> 8) & 255, (v >> 16) & 255, a);
    }
  }
  /**
   * Write the pixels of tile i: interpolated between its centre and the eight points round its edge, each the mean of the
   * tiles that share it. An open tile counts only open tiles it sees (a diagonal one through an open side), a wall the
   * open tiles on that side of it, else its rock neighbours.
   */
  writeTile(i) {
    const x = i % W, y = (i / W) | 0, lv = this.lv, rgb = this.rgb, v = rgb[i], open = lv[i] >= 0, pt = this.pt;
    this.curA = 0;
    let flat = true;
    if (lv[i] !== FOG) for (let dy = -1; dy <= 1 && flat; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx, l = lv[j];
      if (rgb[j] !== v && l !== FOG && (!open || l >= 0)) { flat = false; break; }
    }
    if (flat) { this.fill(x, y, v); this.tileA[i] = this.curA; return; }
    for (let q = 0; q < 9; q++) {
      const dx = (q % 3) - 1, dy = ((q / 3) | 0) - 1, h = dx && x + dx >= 0 && x + dx < W ? i + dx : -1, u = dy && y + dy >= 0 && y + dy < H ? i + dy * W : -1, d = h >= 0 && u >= 0 ? u + dx : -1;
      const lh = h < 0 ? FOG : lv[h], lu = u < 0 ? FOG : lv[u], ld = d < 0 ? FOG : lv[d];
      let r = 0, g = 0, b = 0, a = 0, n = 0, m = 255;
      const add = (j) => { const c = rgb[j]; r += c & 255; g += (c >> 8) & 255; b += (c >> 16) & 255; a += c >>> 24; n++; };
      if (open) { add(i); if (lh >= 0) add(h); if (lu >= 0) add(u); if (ld >= 0 && (lh >= 0 || lu >= 0)) add(d); }
      else {
        if (lh >= 0) add(h); if (lu >= 0) add(u); if (ld >= 0) add(d); if (n) m = BODY_A;
        if (!n) {
          // rock behind rock: the light dies in the first tile, except up into the half tile where a wall's raised cap stands
          const mine = lv[i], up = dy > 0, a1 = up ? mine : lu, a2 = up ? lh : ld, b1 = up ? lu : mine, b2 = up ? ld : lh, deep = mine === BODY || lh === BODY || lu === BODY || ld === BODY;
          const cap = dy && a1 === BODY && b1 === OPAQUE && (!dx || (a2 === BODY && b2 === OPAQUE));
          if (!deep || cap) { add(i); if (lh === OPAQUE || lh === BODY) add(h); if (lu === OPAQUE || lu === BODY) add(u); if (ld === OPAQUE || ld === BODY) add(d); }
          else add(mine === BODY ? i : lh === BODY ? h : lu === BODY ? u : d);
        }
      }
      pt[q * 4] = r / n; pt[q * 4 + 1] = g / n; pt[q * 4 + 2] = b / n; pt[q * 4 + 3] = Math.min(m, a / n);
    }
    const ppt = this.ppt, half = ppt >> 1, cw = W * ppt, st = 1 / half;
    for (let py = 0; py < ppt; py++) {
      const lo = py < half ? 0 : 12, fy = ((py % half) + 0.5) * st, ty = y * ppt + py;
      for (let o = lo, k = 0; k < ppt; o += 4) {   // the left half of the row, then the right
        const r1 = pt[o + 4] + (pt[o + 16] - pt[o + 4]) * fy, g1 = pt[o + 5] + (pt[o + 17] - pt[o + 5]) * fy, b1 = pt[o + 6] + (pt[o + 18] - pt[o + 6]) * fy, a1 = pt[o + 7] + (pt[o + 19] - pt[o + 7]) * fy;
        let r = pt[o] + (pt[o + 12] - pt[o]) * fy, g = pt[o + 1] + (pt[o + 13] - pt[o + 1]) * fy, b = pt[o + 2] + (pt[o + 14] - pt[o + 2]) * fy, a = pt[o + 3] + (pt[o + 15] - pt[o + 3]) * fy;
        const dr = (r1 - r) * st, dg = (g1 - g) * st, db = (b1 - b) * st, da = (a1 - a) * st;
        r += dr / 2; g += dg / 2; b += db / 2; a += da / 2 + 0.5;
        for (const e = k + half; k < e; k++) { const tx = x * ppt + k; this.pixel(ty * cw + tx, tx, ty, r | 0, g | 0, b | 0, a | 0); r += dr; g += dg; b += db; a += da; }
      }
    }
    this.tileA[i] = this.curA;
  }

  /** Bring the texture up to date with s. A still frame is a few whole-number reads: no work, no allocation. */
  update(s) {
    // the ruin of a fallen hold ("The Hearth goes cold"): every fire is out, so no tile keeps its firelight
    const look = this.ambOverride !== null ? -1 : gradeOf(s), cold = isFallen(s), full = this.stale || look !== this.look || cold !== this.cold;
    return full || this.prev.tick !== s.tick || this.dirty.length > 0 ? this.refresh(s, look, cold, full) : false;
  }
  refresh(s, look, cold, full) {
    // the sky level and colour: the grade look (W5.3), or the debug override at the old quantised steps
    const q = look < 0 ? Math.round(this.ambOverride * AMB_STEPS) / AMB_STEPS : GRADE_LOOKS[look].amb;
    const t0 = performance.now();
    const P = this.prev, L = s.L, light = cold ? null : s.rt.light, occ = s.rt.occ, chg = this.chg;
    if (full) {
      if (look !== this.look && this.look >= 0 && look >= 0) this.grades++;
      this.stale = false; this.cold = cold; this.look = look;
      this.sky = look < 0 ? NIGHT_RGB : GRADE_LOOKS[look].rgb; this.floor = look < 0 ? 0 : GRADE_LOOKS[look].floor;
      const moved = [];
      for (let i = 0; i < PLANE; i++) { const op = this.opaque(s, i) ? 1 : 0; if (op !== P.op[i]) { P.op[i] = op; if (this.src.size) moved.push(i); } }
      this.syncLights(moved);
      for (let i = 0; i < PLANE; i++) this.level(s, i, q);
      for (let i = 0; i < PLANE; i++) if (P.op[i]) this.rim(s, i, q);
      for (let i = 0; i < PLANE; i++) this.writeTile(i);
      if (light) P.light.set(light); else P.light.fill(0);
      P.roof.set(L.roof); P.ter.set(L.terrain); P.fog.set(L.fog); if (L.known) P.known.set(L.known);
      P.tick = s.tick;
      this.dirty.length = 0; this.dirtyMark.fill(0); chg.length = 0; this.chgMark.fill(0);
      this.texV++; this.g.putImageData(this.img, 0, 0);
      this.st.full++; this.st.lastMs = this.st.fullMs = performance.now() - t0;
      return true;
    }
    let lamps = false;   // the light list may have changed
    if (P.tick !== s.tick) { // diff the inputs once per tick (about 0.1 ms at 128)
      P.tick = s.tick;
      if (s.tick >= this.srcAt || s.tick < this.srcAt - SRC_EVERY) lamps = true;
      for (let i = 0; i < PLANE; i++) {
        const lit = light && light[i] !== P.light[i], roof = L.roof[i] !== P.roof[i];
        if (lit || roof || L.terrain[i] !== P.ter[i] || (P.op[i] || (occ && occ[i] >= 0) ? this.opaque(s, i) : false) !== (P.op[i] === 1)) {
          if (light) P.light[i] = light[i];
          P.roof[i] = L.roof[i]; P.ter[i] = L.terrain[i];
          if (lit) lamps = true;
          if (roof) this.markNear(i, 2); else this.markTile(i);
        }
      }
      for (let k = 0; k < L.fog.length; k++) if (L.fog[k] !== P.fog[k] || (L.known && L.known[k] !== P.known[k])) {
        for (let b = 0; b < 8; b++) { const i = k * 8 + b; if (i < PLANE) this.markTile(i); }
        P.fog[k] = L.fog[k]; if (L.known) P.known[k] = L.known[k];
      }
    }
    const list = this.dirty, moved = this.moved || (this.moved = []);
    for (let k = 0; k < list.length; k++) { const i = list[k], op = this.opaque(s, i) ? 1 : 0; if (op !== P.op[i]) { P.op[i] = op; moved.push(i); } }
    for (let k = 0; k < moved.length; k++) this.markNear(moved[k], 2);
    if (lamps || moved.length) this.syncLights(moved);
    moved.length = 0;
    if (!list.length) return false;
    for (let k = 0; k < list.length; k++) { const i = list[k]; this.dirtyMark[i] = 0; if (P.op[i]) this.rim(s, i, q); else this.level(s, i, q); }
    this.st.tiles += list.length;
    list.length = 0;
    // the opaque tiles beside a changed one take their light from it, then every tile beside a changed one is written again
    for (let g = ++this.gen, k = 0, n = chg.length; k < n; k++) this.near(chg[k], g, (i) => { if (P.op[i]) this.rim(s, i, q); });
    const bb = this.bb || (this.bb = [W, H, -1, -1]); // dirty box x0 y0 x1 y1
    bb[0] = W; bb[1] = H; bb[2] = -1; bb[3] = -1;
    for (let g = ++this.gen, k = 0; k < chg.length; k++) { this.chgMark[chg[k]] = 0; this.near(chg[k], g, (i) => this.touch(i)); }
    chg.length = 0;
    if (bb[2] < 0) return false;
    const ppt = this.ppt;
    this.texV++; this.g.putImageData(this.img, 0, 0, bb[0] * ppt, bb[1] * ppt, (bb[2] - bb[0] + 1) * ppt, (bb[3] - bb[1] + 1) * ppt);
    this.st.lastMs = performance.now() - t0;
    return true;
  }
  /** Call f once a generation g for tile i and the eight round it. */
  near(i, g, f) {
    const x = i % W, y = (i / W) | 0, w = this.wrote;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(H - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(W - 1, x + 1); nx++) { const j = ny * W + nx; if (w[j] !== g) { w[j] = g; f(j); } }
  }
  /** Rewrite tile i and grow the dirty box this.bb. */
  touch(i) {
    this.writeTile(i);
    const bb = this.bb, x = i % W, y = (i / W) | 0;
    if (x < bb[0]) bb[0] = x; if (x > bb[2]) bb[2] = x; if (y < bb[1]) bb[1] = y; if (y > bb[3]) bb[3] = y;
  }
  /** Flicker: write the 3 x 3 tile block around flame tile c with the alpha moved toward darkness by dip at the flame, none at the block's edge (0 = restore), one put. */
  flickBlock(c, dip) {
    const ppt = this.ppt, cw = W * ppt, base = this.base, px32 = this.px, d = this.img.data;
    const cx = c % W, cy = (c / W) | 0, mx = (cx + 0.5) * ppt - 0.5, my = (cy + 0.5) * ppt - 0.5, k = 1 / (2.25 * ppt * ppt);
    const x0 = Math.max(0, cx - 1), y0 = Math.max(0, cy - 1), x1 = Math.min(W - 1, cx + 1), y1 = Math.min(H - 1, cy + 1);
    for (let ty = y0 * ppt; ty < (y1 + 1) * ppt; ty++) {
      let p = ty * cw + x0 * ppt;
      for (let tx = x0 * ppt; tx < (x1 + 1) * ppt; tx++, p++) {
        const a = base[p], n = dip ? 1 - ((tx - mx) * (tx - mx) + (ty - my) * (ty - my)) * k : 0, a2 = n > 0 ? a + (DARK_ALPHA[0] - a) * dip * n * Math.min(1, a / 60) : a; // no flicker in full light
        const q = a2 | 0;
        if (px32) px32[p] = ((q << 24) | (px32[p] & 0xffffff)) >>> 0; else d[p * 4 + 3] = q;
      }
    }
    this.texV++; this.g.putImageData(this.img, 0, 0, x0 * ppt, y0 * ppt, (x1 - x0 + 1) * ppt, (y1 - y0 + 1) * ppt);
  }
  flickRestore() {
    const blk = this.flickerBlk;
    for (let k = 0; k < this.flickerBlkN; k++) this.flickBlock(blk[k], 0);
    this.flickerBlkN = 0; this.flickerOnN = 0;
  }
  /** The cfg.flickerFlames flames nearest the camera tile (ctx, cty) into this.nearBuf (nearest first, ties by index); returns the count. No allocation. */
  nearestFlames(ctx, cty) {
    const f = this.flames, n = this.cfg.flickerFlames, buf = this.nearBuf, dist = this.nearD;
    let m = 0;
    for (let k = 0; k < f.length; k++) {
      const c = f[k], dx = (c % W) - ctx, dy = ((c / W) | 0) - cty, dd = dx * dx + dy * dy;
      let j = m;
      while (j > 0 && (dist[j - 1] > dd || (dist[j - 1] === dd && buf[j - 1] > c))) j--;
      if (j >= n) continue;
      for (let q = (m < n ? m : n - 1); q > j; q--) { buf[q] = buf[q - 1]; dist[q] = dist[q - 1]; }
      buf[j] = c; dist[j] = dd;
      if (m < n) m++;
    }
    return m;
  }
  /** Flame flicker: alpha modulation of the tiles of the nearest flames (render time only; no allocation). */
  flicker(time, camX, camY, reduceMotion) {
    if (!this.img) return;
    if (!this.flickerBlk) { const fn = Math.max(1, this.cfg.flickerFlames | 0); this.flickerBlk = new Int32Array(fn); this.flickerOn = new Int32Array(9 * fn); this.nearBuf = new Int32Array(fn); this.nearD = new Float64Array(this.nearBuf.length); }
    const blk = this.flickerBlk;
    if (reduceMotion || !this.flames.length) { if (this.flickerBlkN) this.flickRestore(); return; }
    if (time < this.flickerNext) return;
    this.flickerNext = time + 1 / this.cfg.flickerHz;
    this.flickRestore();
    const n = this.nearestFlames(camX / T, camY / T), buf = this.nearBuf, on = this.flickerOn;
    for (let k = 0; k < n; k++) {
      const c = buf[k], cx = c % W, cy = (c / W) | 0;
      const f = 0.88 + 0.12 * Math.sin(time * 11 + cx * 1.7) * Math.sin(time * 7.3 + cy);
      this.flickBlock(c, (1 - f) * 0.6);
      blk[this.flickerBlkN++] = c;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H) on[this.flickerOnN++] = y * W + x; }
    }
  }

  /** Draw the visible part of the texture over the world (g in world transform). */
  draw(g, view) {
    if (!this.c) return;
    const ppt = this.ppt;
    const tx0 = Math.max(0, Math.floor(view.x0 / T) - 1), ty0 = Math.max(0, Math.floor(view.y0 / T) - 1);
    const tx1 = Math.min(W, Math.ceil(view.x1 / T) + 1), ty1 = Math.min(H, Math.ceil(view.y1 / T) + 1);
    if (tx1 <= tx0 || ty1 <= ty0) return;
    // Only the bounding box of the visible tiles that carry any darkness (plus flickering tiles): a
    // view of the surface at noon draws nothing. The box keeps a 1-tile clear margin for smoothing.
    const A = this.tileA;
    let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
    for (let y = ty0; y < ty1; y++) {
      const row = y * W;
      let x = tx0;
      while (x < tx1 && !A[row + x]) x++;
      if (x === tx1) continue;
      if (x < bx0) bx0 = x;
      let xr = tx1 - 1;
      while (xr > x && !A[row + xr]) xr--;
      if (xr > bx1) bx1 = xr;
      if (y < by0) by0 = y;
      by1 = y;
    }
    const fo = this.flickerOn;
    for (let k = 0, fn = this.flickerOnN; k < fn; k++) { const i = fo[k], x = i % W, y = (i / W) | 0; if (x < tx0 || x >= tx1 || y < ty0 || y >= ty1) continue; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    this.st.drawn = bx1 >= 0 ? 1 : 0;
    if (bx1 < 0) return;
    const x0 = Math.max(0, bx0 - 1), y0 = Math.max(0, by0 - 1), x1 = Math.min(W, bx1 + 2), y1 = Math.min(H, by1 + 2);
    // The small texture is smoothed once into a canvas of the world's own art pixels (fewer when seen from far), and that
    // goes over the picture unsmoothed: a smooth stretch over the whole screen costs much more, and the art has no finer pixels.
    const k = view.z >= 0.75 ? 16 : view.z >= 0.4 ? 8 : 4, w = (x1 - x0) * k, h = (y1 - y0) * k;
    let S = this.soft;
    if (!S || S.width < w || S.height < h) {
      const c = S || (this.soft = document.createElement('canvas'));
      c.width = Math.max(c === S ? c.width : 0, (w + 63) & ~63); c.height = Math.max(c === S ? c.height : 0, (h + 63) & ~63);
      S = c; this.softG = c.getContext('2d'); this.softOf = [-1, 0, 0, 0, 0, 0];
    }
    const q = this.softG;
    const was = this.softOf;
    if (was[0] !== this.texV || was[1] !== x0 || was[2] !== y0 || was[3] !== x1 || was[4] !== y1 || was[5] !== k) {   // the light and the view as they were: so is the smoothed picture
      was[0] = this.texV; was[1] = x0; was[2] = y0; was[3] = x1; was[4] = y1; was[5] = k;
      q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.globalCompositeOperation = 'copy'; q.imageSmoothingEnabled = true;
      q.drawImage(this.c, x0 * ppt, y0 * ppt, (x1 - x0) * ppt, (y1 - y0) * ppt, 0, 0, w, h);
      this.st.smoothed = (this.st.smoothed | 0) + 1;
    }
    const sm = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;
    g.drawImage(S, 0, 0, w, h, x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T);
    g.imageSmoothingEnabled = sm;
  }

  /** Hollow rims and eyes, after the darkness so they are never darkened. depth: the entity layer, which knows what stands in front (cut). */
  drawEmissive(g, view, sky, depth = null) {
    const E = SP.EMIS, n = SP.emisLen();
    if (!n) return;
    const a = Math.min(1, 0.2 + 0.8 * Math.max(0, (3 - sky) / (3 - NIGHT_AMB)));
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a;
    for (let i = 0; i < n; i += SP.EMIS_N) {
      const rim = E[i + 1], dx = E[i + 2], dy = E[i + 3], k = E[i + 6];
      if (dx > view.x1 || dy > view.y1 || dx + E[i + 4] < view.x0 || dy + E[i + 5] < view.y0) continue;
      if (rim.m !== undefined) { // a pixel rim (art/pixel.js pixelRim), behind what stands in front of its owner
        if (depth) depth.cut(g, rim.c, dx - rim.m, dy - rim.m, rim.w, rim.h, E[i + 7] - 1); else g.drawImage(rim.c, dx - rim.m, dy - rim.m, rim.w, rim.h);
      }
      else g.drawImage(rim.c, dx - k, dy - k, rim.w * k, rim.h * k);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}
