// v0.8 ENG: engraved and smoothed rock, drawn over the terrain of the view level (owner ENG). Render only: it reads the
// engraving record (s.colony.engr: js/game/work/engrave.js) and never writes state. Called once per frame from
// js/engine/render/index.js before the darkness, so fog and light fall over it like over the rock itself.
//   drawEngravings(g, s, view, ctx)   every engraving (and smoothed wall face) of the view level inside the view
// The look: a carved line (a light edge and a dark edge one art pixel apart) per quality: Crude a few scratches; Plain an
// inset border; Fine a border and a motif; Superior a double border, the motif and corner studs; Masterwork the same in
// a gold-touched line; Legendary with the motif inlaid in gold. The motif (one of six 8 x 8 original glyphs) is picked by
// the voxel, so a carved hall reads as many scenes. A smoothed wall face gets a faint polish and a highlight edge.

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
/** A smoothed wall face: a faint polish and a highlight edge. */
export function drawSmoothed(g, x, y) {
  g.fillStyle = 'rgba(255,240,220,0.07)'; g.fillRect(x + P, y + P, T - 2 * P, T - 2 * P);
  g.fillStyle = 'rgba(255,240,220,0.16)'; g.fillRect(x + P, y + P, T - 2 * P, P / 2);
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
  const lo = b0 + ty0 * w, hi = Math.min(b1, b0 + (ty1 + 1) * w);
  for (let k = lower(r.sm, lo, (v) => v); k < r.sm.length && r.sm[k] < hi; k++) {
    const p = r.sm[k] - b0, x = p % w, y = (p / w) | 0;
    if (x < tx0 || x > tx1) continue;
    drawSmoothed(g, x * T, y * T); n++;
  }
  for (let k = lower(r.list, lo, (e) => e[0]); k < r.list.length && r.list[k][0] < hi; k++) {
    const e = r.list[k], p = e[0] - b0, x = p % w, y = (p / w) | 0;
    if (x < tx0 || x > tx1) continue;
    drawEngraving(g, x * T, y * T, e[1] | 0, e[0]); n++;
  }
  return n;
}
