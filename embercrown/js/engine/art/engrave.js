// v0.8 ENG: engraved and smoothed rock, drawn over the terrain of the view level (owner ENG). Render only: it reads the
// engraving record (s.colony.engr: js/game/work/engrave.js) and never writes state. Called once per frame from
// js/engine/render/index.js before the darkness, so fog and light fall over it like over the rock itself.
//   drawEngravings(g, s, view, ctx)   every engraving (and smoothed wall face) of the view level inside the view
// The look: a carved line (a light edge and a dark edge one art pixel apart) per quality: Crude a few scratches; Plain an
// inset border; Fine a border and a motif; Superior a double border, the motif and corner studs; Masterwork the same in
// a gold-touched line; Legendary with the motif inlaid in gold. The motif (one of six 8 x 8 original glyphs) is picked by
// the voxel, so a carved hall reads as many scenes. A smoothed wall face gets a faint polish and a highlight edge.
// v0.9.1: a wall is carved on its VISIBLE face only, not over its whole top: the front face toward the viewer (rows 10-15
// of the rock art when the tile south of it is open: art/ground.js drawRock), else a narrow band along its open side (west
// or east), else the lit rim along the top (north). The wall carving is a frieze (grooves, small glyphs, studs) that fits
// a face only 6 art pixels tall; floors keep the full-tile carving.

import { TER } from '../../game/core/grid.js';

const T = 32, P = 2;   // world units per tile, per art pixel
/** 8 x 8 motif glyphs ('x' set). Original. */
export const MOTIFS = Object.freeze([
  ['..xxxx..', '.x....x.', 'x..xx..x', 'x.x..x.x', 'x.x.xx.x', 'x..x...x', '.x....x.', '..xxxx..'],   // spiral
  ['...xx...', '..xxxx..', '...xx...', '.xxxxxx.', '...xx...', '..x..x..', '.x....x.', '........'],   // a figure
  ['x..x..x.', '.x.x.x..', '..xxx...', 'xxxxxxx.', '..xxx...', '.x.x.x..', 'x..x..x.', '........'],   // a sun
  ['........', '.x...x..', 'x.x.x.x.', '...x...x', '........', '.x...x..', 'x.x.x.x.', '...x...x'],   // waves
  ['...x....', '..xxx...', '.xxxxx..', 'xxxxxxx.', '...x....', '...x....', '..xxx...', '........'],   // a tree
  ['........', '..x..x..', '.xxxxxx.', 'xx.xx.xx', 'xxxxxxxx', '.x....x.', 'x......x', '........'],   // a beast
]);
const LIGHT = 'rgba(255,238,205,0.30)', DARK = 'rgba(10,6,4,0.38)', GOLD = 'rgba(240,196,96,0.62)', GOLD_D = 'rgba(90,60,10,0.45)';
const motifOf = (i) => ((i * 2654435761) >>> 0) % MOTIFS.length;

/** A carved run: the dark groove and its lit lower-right lip (art pixels, tile-local). */
function groove(g, x, y, ax, ay, w, h, light, dark) {
  g.fillStyle = dark; g.fillRect(x + ax * P, y + ay * P, w * P, h * P);
  g.fillStyle = light; g.fillRect(x + (ax + 1) * P - P / 2, y + (ay + 1) * P - P / 2, w * P, h * P / 2);
}
function border(g, x, y, inset, light, dark) {
  const a = inset, b = 15 - inset, n = b - a + 1;
  groove(g, x, y, a, a, n, 1, light, dark); groove(g, x, y, a, b, n, 1, light, dark);
  groove(g, x, y, a, a + 1, 1, n - 2, light, dark); groove(g, x, y, b, a + 1, 1, n - 2, light, dark);
}
function motif(g, x, y, rows, color, shade) {
  for (let r = 0; r < 8; r++) {
    const row = rows[r];
    for (let c = 0; c < 8; c++) {
      if (row[c] !== 'x') continue;
      g.fillStyle = shade; g.fillRect(x + (4 + c) * P, y + (4 + r) * P, P, P);
      g.fillStyle = color; g.fillRect(x + (4 + c) * P - P / 2, y + (4 + r) * P - P / 2, P, P);
    }
  }
}
/** One engraving of quality q (0-5) at tile (x, y) world units; i picks the motif. */
export function drawEngraving(g, x, y, q, i) {
  const gold = q >= 4, light = gold ? GOLD : LIGHT, dark = gold ? GOLD_D : DARK, rows = MOTIFS[motifOf(i)];
  if (q <= 0) {   // a few scratches
    groove(g, x, y, 3, 4, 4, 1, LIGHT, DARK); groove(g, x, y, 8, 9, 5, 1, LIGHT, DARK); groove(g, x, y, 5, 12, 3, 1, LIGHT, DARK);
    return;
  }
  border(g, x, y, 1, light, dark);
  if (q >= 3) border(g, x, y, 3, light, dark);
  if (q >= 2) motif(g, x, y, rows, q >= 5 ? GOLD : light, dark);
  if (q >= 3) for (const [cx, cy] of [[1, 1], [14, 1], [1, 14], [14, 14]]) { g.fillStyle = gold ? GOLD : LIGHT; g.fillRect(x + cx * P, y + cy * P, P, P); }
}
/** A smoothed wall face: a faint polish and a highlight edge (mask: the wall's open sides, 1 N 2 E 4 S 8 W; 0 = whole tile). */
export function drawSmoothed(g, x, y, mask = 0) {
  const f = mask ? faceOf(mask) : [1, 1, 14, 14];
  g.fillStyle = 'rgba(255,240,220,0.07)'; g.fillRect(x + f[0] * P, y + f[1] * P, f[2] * P, f[3] * P);
  g.fillStyle = 'rgba(255,240,220,0.16)'; g.fillRect(x + f[0] * P, y + f[1] * P, f[2] * P, P / 2);
}

/** 3 x 3 frieze glyphs for wall faces ('x' set). Original. */
export const GLYPHS = Object.freeze([['x.x', '.x.', 'x.x'], ['.x.', 'xxx', '.x.'], ['xxx', 'x.x', 'xxx'], ['x..', '.x.', '..x'], ['.x.', 'x.x', '.x.'], ['xx.', '.xx', '..x']]);
/**
 * The visible face of a wall with open sides `mask` as an art-pixel rect [ax, ay, w, h] inside the tile: the front face
 * (south open), else the band along the open west or east side, else the top rim (north open; a pillar: its front).
 */
export function faceOf(mask) {
  if ((mask & 15) === 15) return [3, 8, 10, 5];
  if (mask & 4) return [1, 11, 14, 4];
  if (mask & 8) return [1, 2, 3, 12];
  if (mask & 2) return [12, 2, 3, 12];
  return [1, 1, 14, 3];
}
/** One wall engraving of quality q (0-5) on the visible face of the wall at (x, y) world units; i picks the glyphs. */
export function drawWallEngraving(g, x, y, q, i, mask) {
  const [ax, ay, w, h] = faceOf(mask), gold = q >= 4, light = gold ? GOLD : LIGHT, dark = gold ? GOLD_D : DARK, wide = w >= h;
  if (q <= 0) {   // a few scratches
    if (wide) { groove(g, x, y, ax + 2, ay + 1, 3, 1, LIGHT, DARK); groove(g, x, y, ax + w - 6, ay + h - 2, 4, 1, LIGHT, DARK); }
    else { groove(g, x, y, ax + 1, ay + 2, 1, 3, LIGHT, DARK); groove(g, x, y, ax + 1, ay + h - 5, 1, 3, LIGHT, DARK); }
    return 0;
  }
  // the frieze lines along the long sides of the face
  if (wide) { groove(g, x, y, ax, ay, w, 1, light, dark); if (h >= 3) groove(g, x, y, ax, ay + h - 1, w, 1, light, dark); }
  else { groove(g, x, y, ax, ay, 1, h, light, dark); if (w >= 3) groove(g, x, y, ax + w - 1, ay, 1, h, light, dark); }
  if (q >= 2 && Math.min(w, h) >= 3) {   // small glyphs along the face
    const gl = GLYPHS[motifOf(i) % GLYPHS.length], col = q >= 5 ? GOLD : light, len = wide ? w : h, step = 5;
    for (let o = 1; o + 3 <= len - 1; o += step) {
      const gx = wide ? ax + o : ax + ((w - 3) >> 1), gy = wide ? ay + ((h - 3) >> 1) : ay + o;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        if (gl[r][c] !== 'x') continue;
        g.fillStyle = dark; g.fillRect(x + (gx + c) * P, y + (gy + r) * P, P, P);
        g.fillStyle = col; g.fillRect(x + (gx + c) * P - P / 2, y + (gy + r) * P - P / 2, P, P);
      }
    }
  }
  if (q >= 3) {   // studs at the ends
    g.fillStyle = gold ? GOLD : LIGHT;
    if (wide) { g.fillRect(x + ax * P, y + (ay + (h >> 1)) * P, P, P); g.fillRect(x + (ax + w - 1) * P, y + (ay + (h >> 1)) * P, P, P); }
    else { g.fillRect(x + (ax + (w >> 1)) * P, y + ay * P, P, P); g.fillRect(x + (ax + (w >> 1)) * P, y + (ay + h - 1) * P, P, P); }
  }
  return 1;
}
/** The open sides of rock voxel v (plane width w, height h): 1 N, 2 E, 4 S, 8 W (as the rock art reads them). */
export function wallMask(ter, v, w, h) {
  const p = v % (w * h), x = p % w, y = (p / w) | 0, rock = (j) => ter[j] === TER.ROCK;
  return (y > 0 && !rock(v - w) ? 1 : 0) | (x < w - 1 && !rock(v + 1) ? 2 : 0) | (y < h - 1 && !rock(v + w) ? 4 : 0) | (x > 0 && !rock(v - 1) ? 8 : 0);
}

function lower(a, v, get) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (get(a[m]) < v) lo = m + 1; else hi = m; }
  return lo;
}
/** Every engraving and smoothed face of the view level inside the view (ctx.lvl: the level, -1 on a D = 1 map). */
export function drawEngravings(g, s, view, ctx) {
  const r = s && s.colony && s.colony.engr;
  if (!r || (!r.list.length && !r.sm.length)) return 0;
  const w = s.w || 128, h = s.h || 128, plane = w * h, z = ctx && ctx.lvl > 0 ? ctx.lvl : 0, b0 = z * plane, b1 = b0 + plane;
  const tx0 = Math.max(0, Math.floor(view.x0 / T) - 1), tx1 = Math.min(w - 1, Math.ceil(view.x1 / T) + 1);
  const ty0 = Math.max(0, Math.floor(view.y0 / T) - 1), ty1 = Math.min(h - 1, Math.ceil(view.y1 / T) + 1);
  let n = 0;
  const ter = s.L && s.L.terrain;
  const lo = b0 + ty0 * w, hi = Math.min(b1, b0 + (ty1 + 1) * w);
  for (let k = lower(r.sm, lo, (v) => v); k < r.sm.length && r.sm[k] < hi; k++) {
    const p = r.sm[k] - b0, x = p % w, y = (p / w) | 0;
    if (x < tx0 || x > tx1) continue;
    drawSmoothed(g, x * T, y * T, ter ? wallMask(ter, r.sm[k], w, h) || 4 : 0); n++;
  }
  for (let k = lower(r.list, lo, (e) => e[0]); k < r.list.length && r.list[k][0] < hi; k++) {
    const e = r.list[k], p = e[0] - b0, x = p % w, y = (p / w) | 0;
    if (x < tx0 || x > tx1) continue;
    if (e[5] === 1 && ter && ter[e[0]] === TER.ROCK) drawWallEngraving(g, x * T, y * T, e[1] | 0, e[0], wallMask(ter, e[0], w, h) || 4);   // v0.9.1: the face only
    else drawEngraving(g, x * T, y * T, e[1] | 0, e[0]);
    n++;
  }
  return n;
}
