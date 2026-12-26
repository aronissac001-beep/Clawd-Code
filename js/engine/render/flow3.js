// Pipes and moving air over the map (v0.10.2 FUI; docs/SYSTEMS-V10.md stage 3). Pure drawing in world space, as wires.js:
// it draws the layouts it is handed and never reads the state. js/ui/flowui.js makes them and decides when they show.
//   layoutPipes(pieces, opts)   { runs, marks, bad, ends }     pieces: [{ i, x, y, m, up, dn, net, holds, flow, plan, bad, warn, d }]
//     m      the sides it joins: 1 north, 2 east, 4 south, 8 west; up, dn: it joins the level above or below
//     d      steps from what fills the network: the dots run from a small d to a larger one
//     runs   straight stretches [{ x0, y0, x1, y1, holds, flow, plan, warn }] (world px), the flow from 0 to 1
//   drawPipes(g, lay, view, o)  o: { time, reduce, focus: net id | null }
//   layoutAir(nodes, arrows)    the words, worst first, and the arrows
//   drawAir(g, lay, view, o)    o: { time, reduce, focus: node id | null }; returns what it drew { words, arrows }
// What a pipe holds differs by shape, not only by colour: water runs as round beads, steam as open rings, air and other gases
// as arrow heads; an empty pipe is hollow and a planned one dashed.
import { TILE } from '../../game/core/grid.js';

const T = TILE;
export const FLOW_LOOK = Object.freeze({
  water: Object.freeze({ core: '#4aa3f0', bead: '#e4f4ff', shape: 'dot' }),
  steam: Object.freeze({ core: '#c9b8e6', bead: '#ffffff', shape: 'ring' }),
  gas: Object.freeze({ core: '#7fae9e', bead: '#eafff6', shape: 'head' }),
  none: Object.freeze({ core: '#5a5468', bead: '#5a5468', shape: 'none' }),
  under: 'rgba(14, 11, 20, 0.88)', warn: '#ff7a5c', plan: '#f0c86a',
});
export const lookOf = (holds) => (holds === 'water' || holds === 'steam' ? FLOW_LOOK[holds] : holds ? FLOW_LOOK.gas : FLOW_LOOK.none);
const SIDES = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]];

export function layoutPipes(pieces) {
  const at = new Map(), runs = [], marks = [], bad = [];
  for (const p of pieces) at.set(p.y * 4096 + p.x, p);
  const c = (v) => (v + 0.5) * T;
  /** The way the flow runs between two joined pieces: 1 from a to b, -1 back, 0 not known. */
  const way = (a, b) => (b && a.d !== b.d && a.d >= 0 && b.d >= 0 ? (a.d < b.d ? 1 : -1) : 0);
  for (const [bit, back, dx, dy] of [[2, 8, 1, 0], [4, 1, 0, 1]]) {
    // the joins of this direction in walking order; one that goes on where the last ended, and alike, makes it longer
    let cur = null, key = '';
    for (const a of pieces.slice().sort(dx ? (p, q) => p.y - q.y || p.x - q.x : (p, q) => p.x - q.x || p.y - q.y)) {
      const b = a.m & bit ? at.get((a.y + dy) * 4096 + a.x + dx) : null;
      if (!b || !(b.m & back)) { cur = null; continue; }
      const v = way(a, b), k = `${a.net}|${a.holds}|${v}|${!!a.flow}|${!!(a.plan || b.plan)}|${!!a.warn}`;
      if (cur && k === key) { if (v < 0) { cur.x0 = c(b.x); cur.y0 = c(b.y); } else { cur.x1 = c(b.x); cur.y1 = c(b.y); } continue; }
      const f = v < 0 ? [b, a] : [a, b];
      cur = { x0: c(f[0].x), y0: c(f[0].y), x1: c(f[1].x), y1: c(f[1].y), holds: a.holds, flow: v ? a.flow || 0 : 0, plan: !!(a.plan || b.plan), warn: !!a.warn, net: a.net };
      key = k; runs.push(cur);
    }
  }
  const ends = [];
  for (const p of pieces) {
    // a side that joins a machine, not another piece: a short stub into it
    for (const [bit, dx, dy] of SIDES) if (p.m & bit && !at.has((p.y + dy) * 4096 + p.x + dx)) ends.push({ x0: c(p.x), y0: c(p.y), x1: c(p.x) + dx * T * 0.62, y1: c(p.y) + dy * T * 0.62, holds: p.holds, plan: p.plan, warn: p.warn, net: p.net });
    if (!p.m && !p.up && !p.dn) ends.push({ x0: c(p.x), y0: c(p.y), x1: c(p.x), y1: c(p.y), holds: p.holds, plan: p.plan, warn: p.warn, net: p.net });
    if (p.up || p.dn) marks.push({ x: c(p.x), y: c(p.y), up: !!p.up, dn: !!p.dn, holds: p.holds, net: p.net });
    if (p.bad) bad.push({ x: c(p.x), y: c(p.y), net: p.net });
  }
  return { runs, ends, marks, bad, n: pieces.length };
}

export function drawPipes(g, lay, view, o = {}) {
  if (!lay || !lay.n) return 0;
  const z = Math.max(0.05, view.z || 1), k = 1 / z, t = o.time || 0;
  // a pipe is 9 px wide in the world, and never thinner than 4 px on the glass
  const wide = Math.max(9, 5 * k), core = wide * 0.5, gap = Math.max(20, 16 * k), speed = 30;
  const out = (a) => Math.max(a.x0, a.x1) < view.x0 - 40 || Math.min(a.x0, a.x1) > view.x1 + 40 || Math.max(a.y0, a.y1) < view.y0 - 40 || Math.min(a.y0, a.y1) > view.y1 + 40;
  const dim = (net) => (o.focus !== null && o.focus !== undefined && o.focus !== net ? 0.35 : 1);
  let n = 0;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  const all = [...lay.ends, ...lay.runs];
  for (const pass of [0, 1]) for (const l of all) {
    if (out(l)) continue;
    if (!pass) n++;
    g.globalAlpha = dim(l.net);
    g.beginPath(); g.moveTo(l.x0, l.y0); g.lineTo(l.x1 === l.x0 && l.y1 === l.y0 ? l.x1 + 0.01 : l.x1, l.y1);
    if (!pass) { g.setLineDash([]); g.strokeStyle = l.warn ? FLOW_LOOK.warn : FLOW_LOOK.under; g.lineWidth = wide + (l.warn ? 3 * k : 0); g.stroke(); if (l.warn) { g.strokeStyle = FLOW_LOOK.under; g.lineWidth = wide - 1.5 * k; g.stroke(); } continue; }
    if (l.plan) { g.setLineDash([5 * k, 5 * k]); g.strokeStyle = FLOW_LOOK.plan; g.lineWidth = core * 0.8; g.stroke(); g.setLineDash([]); continue; }
    g.strokeStyle = lookOf(l.holds).core; g.lineWidth = l.holds ? core : Math.max(1.5 * k, core * 0.3); g.stroke();
  }
  for (const l of lay.runs) {
    if (!l.flow || l.plan || out(l)) continue;
    const look = lookOf(l.holds), dx = l.x1 - l.x0, dy = l.y1 - l.y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, r = Math.max(2.6, 2.8 * k);
    g.globalAlpha = dim(l.net); g.fillStyle = look.bead; g.strokeStyle = look.bead; g.lineWidth = 1.5 * k;
    // still beads (arrow heads for every kind) when motion is reduced
    const from = o.reduce ? gap / 2 : (t * speed) % gap;
    for (let q = from; q < d; q += gap) {
      const x = l.x0 + ux * q, y = l.y0 + uy * q;
      if (o.reduce || look.shape === 'head') { head(g, x, y, ux, uy, r * 1.35); continue; }
      g.beginPath(); g.arc(x, y, r, 0, 6.3);
      if (look.shape === 'ring') g.stroke(); else g.fill();
    }
  }
  const r = 9 * k;
  for (const m of lay.marks) {
    if (m.x < view.x0 - 20 || m.x > view.x1 + 20 || m.y < view.y0 - 20 || m.y > view.y1 + 20) continue;
    g.globalAlpha = dim(m.net);
    g.beginPath(); g.arc(m.x, m.y, r, 0, 6.3); g.fillStyle = FLOW_LOOK.under; g.fill(); g.strokeStyle = lookOf(m.holds).core; g.lineWidth = 2 * k; g.stroke();
    g.fillStyle = '#fff6d8';
    if (m.up) head(g, m.x, m.y - (m.dn ? r * 0.42 : 0), 0, -1, r * (m.dn ? 0.4 : 0.6));
    if (m.dn) head(g, m.x, m.y + (m.up ? r * 0.42 : 0), 0, 1, r * (m.up ? 0.4 : 0.6));
  }
  g.globalAlpha = 1;
  for (const b of lay.bad) {
    if (b.x < view.x0 - 20 || b.x > view.x1 + 20 || b.y < view.y0 - 20 || b.y > view.y1 + 20) continue;
    sign(g, b.x, b.y - 4 * k, 11 * k, k);
  }
  g.restore();
  return n;
}

// ---- the air -------------------------------------------------------------------------------------------------------------
/** What a word looks like: its ground, its edge and a small sign, so the kinds differ without their colour. */
export const AIR_LOOK = Object.freeze({
  stale: Object.freeze({ bg: '#4f5a24', line: '#c9d870', rank: 1 }),
  damp: Object.freeze({ bg: '#2c4a56', line: '#8fd0dc', rank: 1 }),
  smoky: Object.freeze({ bg: '#4a4a55', line: '#d2d2dc', rank: 2 }),
  choking: Object.freeze({ bg: '#2b2b32', line: '#ffb59a', rank: 4 }),
  scalding: Object.freeze({ bg: '#6b3a52', line: '#ffd4ec', rank: 5 }),
  explosive: Object.freeze({ bg: '#7a2a16', line: '#ffb07a', rank: 6 }),
  thin: Object.freeze({ bg: '#33405e', line: '#a9c2f5', rank: 3 }),
});
export const airRank = (level) => (AIR_LOOK[level] ? AIR_LOOK[level].rank : 0);
export function layoutAir(nodes, arrows) {
  const words = nodes.filter((q) => q.word).slice().sort((a, b) => airRank(b.level) - airRank(a.level) || (b.n | 0) - (a.n | 0) || (a.id < b.id ? -1 : 1));
  return { words, arrows: arrows || [] };
}
export function drawAir(g, lay, view, o = {}) {
  const got = { words: 0, arrows: 0 };
  if (!lay) return got;
  const z = Math.max(0.05, view.z || 1), k = 1 / z, t = o.time || 0;
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (z > 0.35) for (const a of lay.arrows) {
    if (a.x < view.x0 - 30 || a.x > view.x1 + 30 || a.y < view.y0 - 30 || a.y > view.y1 + 30) continue;
    got.arrows++;
    // three heads one behind the other; they slide through the opening while the air moves
    const s = Math.max(6, 6.5 * k), step = s * 1.5, run = o.reduce ? 0 : ((t * 0.9) % 1) * step;
    for (let q = -1; q <= 1; q++) {
      const off = q * step + run - step / 2, x = a.x + a.ux * off, y = a.y + a.uy * off;
      g.globalAlpha = o.reduce ? 0.95 : 0.95 * (1 - Math.abs(off) / (step * 2));
      g.fillStyle = 'rgba(12, 10, 18, 0.9)'; head(g, x, y, a.ux, a.uy, s * 1.3);
      g.fillStyle = a.bad ? '#ffcf9a' : '#e6fff8'; head(g, x, y, a.ux, a.uy, s * 0.92);
    }
  }
  g.globalAlpha = 1;
  const fs = 14 * k, boxes = [];
  g.font = `700 ${fs}px system-ui, -apple-system, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (const w of lay.words) {
    if (w.x < view.x0 || w.x > view.x1 || w.y < view.y0 || w.y > view.y1) continue;
    const look = AIR_LOOK[w.level] || AIR_LOOK.stale, tw = g.measureText(w.word).width, bw = tw + 16 * k, bh = 24 * k, x = w.x - bw / 2, y = w.y - bh / 2;
    if (w.id !== o.focus && boxes.some((b) => x < b[0] + b[2] && x + bw > b[0] && y < b[1] + b[3] && y + bh > b[1])) continue;   // the worse word keeps the place
    boxes.push([x - 3 * k, y - 3 * k, bw + 6 * k, bh + 6 * k]);
    got.words++;
    g.beginPath(); if (g.roundRect) g.roundRect(x, y, bw, bh, 7 * k); else g.rect(x, y, bw, bh);
    g.fillStyle = look.bg; g.globalAlpha = 0.94; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = w.id === o.focus ? '#ffffff' : look.line; g.lineWidth = (w.id === o.focus ? 2.5 : 1.5) * k; g.stroke();
    g.fillStyle = '#ffffff'; g.fillText(w.word, w.x, w.y + 0.5 * k);
  }
  g.restore();
  return got;
}

/** A warning sign: a triangle with a bar and a dot. */
function sign(g, x, y, s, k) {
  g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.8); g.lineTo(x - s, y + s * 0.8); g.closePath();
  g.fillStyle = FLOW_LOOK.under; g.fill(); g.strokeStyle = FLOW_LOOK.warn; g.lineWidth = 2.5 * k; g.stroke();
  g.fillStyle = FLOW_LOOK.warn; g.fillRect(x - 1.2 * k, y - s * 0.35, 2.4 * k, s * 0.62); g.fillRect(x - 1.2 * k, y + s * 0.42, 2.4 * k, 2.2 * k);
}
/** A small arrow head at (x, y) pointing along (ux, uy). */
function head(g, x, y, ux, uy, s) {
  g.beginPath(); g.moveTo(x + ux * s, y + uy * s); g.lineTo(x - uy * s - ux * s * 0.7, y + ux * s - uy * s * 0.7); g.lineTo(x + uy * s - ux * s * 0.7, y - ux * s - uy * s * 0.7); g.closePath(); g.fill();
}
