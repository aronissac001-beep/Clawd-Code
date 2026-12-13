// v0.8 FSH: the Fishing spots and the fishers' lines, drawn over the water of the view level (owner FSH). Render only: it
// reads the fishing record (s.colony.fish2: js/game/work/fishing.js) and the colonists' jobs, and never writes state.
// Called once per frame from js/engine/render/index.js (its FSH line) before the entities, under fog and light.
//   drawFishing(g, s, view, ctx)   every marked tile of the view level inside the view, then each fisher's line and float
// The look: a marked tile takes a faint pale wash; the spot's outer border is a dashed pale line with a reed stake here
// and there, so a painted spot reads as "fished here" without hiding the water; both fade as the body's stock runs low. A fisher holds a short rod; a
// line falls to a red-and-white float that bobs on the tile being fished. Colours are fixed pixel-art tones.

const T = 32, P = 2;   // world units per tile, per art pixel
const RING = 'rgba(214,240,255,', STAKE = '#6b4a2a', STAKE_HI = '#a77b4a', LINE = 'rgba(235,235,225,0.75)', ROD = '#5a3b1e';
const FLOAT_R = '#d8402f', FLOAT_W = '#f4efe2';

function lower(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] < v) lo = m + 1; else hi = m; }
  return lo;
}
/**
 * One marked tile at world (x, y): a faint pale wash, a dashed edge on each side `open` marks as the spot's border (bits
 * 1 north, 2 east, 4 south, 8 west), its strength by fullness (0-100), and on some border tiles a reed stake; k: the voxel.
 */
export function drawSpot(g, x, y, full, k, open) {
  const f = Math.max(0, Math.min(100, full)) / 100;
  g.fillStyle = RING + (0.06 + 0.08 * f).toFixed(3) + ')';
  g.fillRect(x, y, T, T);
  if (!open) return;
  g.fillStyle = RING + (0.35 + 0.45 * f).toFixed(3) + ')';
  for (let d = 0; d < 16; d += 4) {   // dashes of 3 art pixels
    if (open & 1) g.fillRect(x + d * P, y, 3 * P, P);
    if (open & 4) g.fillRect(x + d * P, y + T - P, 3 * P, P);
    if (open & 8) g.fillRect(x, y + d * P, P, 3 * P);
    if (open & 2) g.fillRect(x + T - P, y + d * P, P, 3 * P);
  }
  if (((k * 7) >>> 0) % 5 === 0) {   // a reed stake marks the spot here and there along its edge
    g.fillStyle = STAKE; g.fillRect(x + 2 * P, y + 2 * P, P, 5 * P);
    g.fillStyle = STAKE_HI; g.fillRect(x + 2 * P, y + 2 * P, P, P);
    g.fillStyle = RING + '0.5)'; g.fillRect(x + P, y + 7 * P, 3 * P, P);
  }
}
/** A fisher at world (cx, cy) fishing tile (tx, ty) (tile coordinates); bob 0/1 lifts the float a pixel. */
export function drawLine(g, cx, cy, tx, ty, bob) {
  const fx = tx * T + T / 2, fy = ty * T + T / 2 - bob * P;
  const side = fx >= cx ? 1 : -1, rx = cx + side * 5 * P, ry = cy - 9 * P;
  g.fillStyle = ROD;
  for (let k = 0; k < 4; k++) g.fillRect(cx + side * (k + 1) * P - P / 2, cy - (k * 2 + 2) * P, P, P);
  g.strokeStyle = LINE; g.lineWidth = 1;
  g.beginPath(); g.moveTo(rx, ry); g.quadraticCurveTo((rx + fx) / 2, Math.min(ry, fy) - 2 * P, fx, fy - P); g.stroke();
  g.fillStyle = FLOAT_R; g.fillRect(fx - P, fy - P * 2, 2 * P, P);
  g.fillStyle = FLOAT_W; g.fillRect(fx - P, fy - P, 2 * P, P);
}

/** Every marked tile and fisher of the view level inside the view (ctx.lvl: the level, -1 on a D = 1 map). */
export function drawFishing(g, s, view, ctx) {
  const r = s && s.colony && s.colony.fish2;
  if (!r || !r.t || !r.t.length) return 0;
  const w = s.w || 128, h = s.h || 128, plane = w * h, z = ctx && ctx.lvl > 0 ? ctx.lvl : 0, b0 = z * plane, b1 = b0 + plane;
  const tx0 = Math.max(0, Math.floor(view.x0 / T) - 1), tx1 = Math.min(w - 1, Math.ceil(view.x1 / T) + 1);
  const ty0 = Math.max(0, Math.floor(view.y0 / T) - 1), ty1 = Math.min(h - 1, Math.ceil(view.y1 / T) + 1);
  const full = new Map();
  for (const b of r.b || []) full.set(b[0], b[2] ? Math.floor((Math.max(0, b[1]) * 100) / b[2]) : 0);
  let n = 0;
  const lo = b0 + ty0 * w, hi = Math.min(b1, b0 + (ty1 + 1) * w);
  for (let k = lower(r.t, lo); k < r.t.length && r.t[k][0] < hi; k++) {
    const e = r.t[k], p = e[0] - b0, x = p % w, y = (p / w) | 0;
    if (x < tx0 || x > tx1) continue;
    const has = (j) => { const q = r.t[lower(r.t, j)]; return !!q && q[0] === j; };
    const open = (y > 0 && has(e[0] - w) ? 0 : 1) | (x < w - 1 && has(e[0] + 1) ? 0 : 2) | (y < h - 1 && has(e[0] + w) ? 0 : 4) | (x > 0 && has(e[0] - 1) ? 0 : 8);
    drawSpot(g, x * T, y * T, full.has(e[1]) ? full.get(e[1]) : 100, e[0], open); n++;
  }
  const bob = ((s.tick / 20) | 0) & 1;
  for (const c of s.col || []) {
    const job = c && c.job, toil = job && job.toils && job.toils[job.i];
    if (!toil || toil.t !== 'fish2' || (c.hp && (c.hp.dead || c.hp.down))) continue;
    const i = toil.i;
    if (i < b0 || i >= b1) continue;
    const p = i - b0;
    drawLine(g, c.x, c.y, p % w, (p / w) | 0, bob);
  }
  return n;
}
