// The wires overlay (v0.10.1 MUI; docs/SYSTEMS-V10.md stage 2): a line from every source (lever, plate, sensor, timer, rod
// line, counter) to each part it works. Pure drawing in world space: it reads the graph it is handed (mechGraph's nodes and
// wires, js/game/world) and the places of the parts, never the state. js/ui/mechui.js decides when it shows.
//   layoutWires(graph, at, z)  { lines, marks, bad }: what stands on level z. at(id) -> { x, y, w, h, z } in tiles, or null.
//     lines  [{ from, to, on, x0, y0, x1, y1 }] both ends on z, trimmed to the parts' edges (world px)
//     marks  [{ id, dz, z, n, on, x, y }]       an end on another level: one up or down mark a level, beside the part
//     bad    [{ id, x, y }]                     a part that does nothing (node.why)
//   drawWires(g, lay, view, o) draws a layout. o: { time, reduce, focus: Set|null, levelWord(z), hint }
//   markAt(lay, wx, wy, zoom)  the up/down mark under a finger (44 pt), or null
// On and off differ by shape and motion, not only by colour: a live line is thick and solid with beads running from the
// source to the part (arrow heads standing still when motion is reduced); a resting line is thin and dashed and ends in an
// open ring.
import { TILE } from '../../game/core/grid.js';

const T = TILE;
export const WIRE = Object.freeze({ on: '#ffd66b', off: '#b9c7dc', under: 'rgba(14, 11, 20, 0.86)', bad: '#ff7a5c', bead: '#fff6d8', gap: 26, speed: 34 });
const mid = (p) => [(p.x + p.w / 2) * T, (p.y + p.h / 2) * T];
/** How far from the centre of box p the edge lies along (dx, dy). */
function edge(p, dx, dy) {
  const hx = (p.w * T) / 2 + 1, hy = (p.h * T) / 2 + 1, ax = Math.abs(dx), ay = Math.abs(dy);
  return Math.min(ax > 1e-6 ? hx / ax : Infinity, ay > 1e-6 ? hy / ay : Infinity);
}

export function layoutWires(graph, at, z) {
  const lines = [], marks = [], bad = [], byKey = new Map(), places = new Map();
  const place = (id) => { if (!places.has(id)) places.set(id, at(id) || null); return places.get(id); };
  for (const w of (graph && graph.wires) || []) {
    const a = place(w.from), b = place(w.to);
    if (!a || !b) continue;
    const az = a.z | 0, bz = b.z | 0;
    if (az === z && bz === z) {
      const [ax, ay] = mid(a), [bx, by] = mid(b), d = Math.hypot(bx - ax, by - ay);
      if (d < 1) continue;
      const ux = (bx - ax) / d, uy = (by - ay) / d, ea = Math.min(edge(a, ux, uy), d * 0.3), eb = Math.min(edge(b, ux, uy), d * 0.3);
      lines.push({ from: w.from, to: w.to, on: !!w.on, x0: ax + ux * ea, y0: ay + uy * ea, x1: bx - ux * eb, y1: by - uy * eb });
    } else if (az === z || bz === z) {
      const here = az === z ? a : b, id = az === z ? w.from : w.to, other = az === z ? bz : az, key = `${id}:${other}`;
      const m = byKey.get(key);
      if (m) { m.n++; m.on = m.on || !!w.on; continue; }
      const k = marks.filter((x) => x.id === id).length;
      const mk = { id, z: other, dz: other > z ? 1 : -1, n: 1, on: !!w.on, x: (here.x + here.w) * T + 2 + k * 30, y: here.y * T - 2 };
      byKey.set(key, mk); marks.push(mk);
    }
  }
  for (const n of (graph && graph.nodes) || []) {
    if (!n.why) continue;
    const p = place(n.id);
    if (p && (p.z | 0) === z) bad.push({ id: n.id, x: p.x * T, y: p.y * T });
  }
  return { lines, marks, bad };
}

/** The screen size of a mark, in world units at this zoom (never smaller than it reads at 1x). */
const markSize = (zoom) => 13 / Math.max(0.05, zoom);
export function markAt(lay, wx, wy, zoom) {
  let best = null, bd = 22 / Math.max(0.05, zoom);
  for (const m of (lay && lay.marks) || []) {
    const d = Math.hypot(m.x - wx, m.y - wy);
    if (d <= bd) { bd = d; best = m; }
  }
  return best;
}

export function drawWires(g, lay, view, o = {}) {
  if (!lay) return 0;
  const k = 1 / Math.max(0.05, view.z || 1), t = o.time || 0, focus = o.focus || null;
  const out = (x0, y0, x1, y1) => Math.max(x0, x1) < view.x0 - 40 || Math.min(x0, x1) > view.x1 + 40 || Math.max(y0, y1) < view.y0 - 40 || Math.min(y0, y1) > view.y1 + 40;
  let n = 0;
  g.save();
  g.lineCap = 'round';
  // resting lines first, so a live one always lies on top
  for (const pass of [false, true]) for (const l of lay.lines) {
    if (l.on !== pass || out(l.x0, l.y0, l.x1, l.y1)) continue;
    n++;
    g.globalAlpha = focus && !focus.has(l.from) && !focus.has(l.to) ? 0.28 : 1;
    const dx = l.x1 - l.x0, dy = l.y1 - l.y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const path = () => { g.beginPath(); g.moveTo(l.x0, l.y0); g.lineTo(l.x1, l.y1); g.stroke(); };
    g.setLineDash([]);
    g.strokeStyle = WIRE.under; g.lineWidth = (l.on ? 7 : 5) * k; path();
    g.strokeStyle = l.on ? WIRE.on : WIRE.off; g.lineWidth = (l.on ? 3.5 : 2) * k;
    if (!l.on) g.setLineDash([5 * k, 6 * k]);
    path();
    g.setLineDash([]);
    if (l.on) {
      const gap = WIRE.gap * k;
      if (o.reduce) {
        // no motion: arrow heads along the line show the way it runs
        g.fillStyle = WIRE.bead;
        for (let q = gap; q < d - 6 * k; q += gap * 1.4) head(g, l.x0 + ux * q, l.y0 + uy * q, ux, uy, 5.5 * k);
      } else {
        g.fillStyle = WIRE.bead;
        for (let q = ((t * WIRE.speed) % WIRE.gap) * k; q < d; q += gap) { g.beginPath(); g.arc(l.x0 + ux * q, l.y0 + uy * q, 3.4 * k, 0, 6.3); g.fill(); }
      }
    }
    // the far end: a filled plug while it works, an open ring while it rests
    g.beginPath(); g.arc(l.x1, l.y1, 5.5 * k, 0, 6.3);
    g.fillStyle = l.on ? WIRE.on : WIRE.under; g.fill();
    g.strokeStyle = l.on ? WIRE.under : WIRE.off; g.lineWidth = 2 * k; g.stroke();
  }
  g.globalAlpha = 1;
  const r = markSize(view.z || 1);
  for (const b of lay.bad) {
    if (out(b.x, b.y, b.x, b.y)) continue;
    n++;
    const x = b.x, y = b.y, s = r * 0.85;
    g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.8); g.lineTo(x - s, y + s * 0.8); g.closePath();
    g.fillStyle = WIRE.under; g.fill(); g.strokeStyle = WIRE.bad; g.lineWidth = 2.5 * k; g.lineJoin = 'round'; g.stroke();
    g.fillStyle = WIRE.bad; g.fillRect(x - 1.2 * k, y - s * 0.35, 2.4 * k, s * 0.62); g.fillRect(x - 1.2 * k, y + s * 0.42, 2.4 * k, 2.2 * k);
  }
  for (const m of lay.marks) {
    if (out(m.x, m.y, m.x, m.y)) continue;
    n++;
    g.globalAlpha = focus && !focus.has(m.id) ? 0.4 : 1;
    g.beginPath(); g.arc(m.x, m.y, r, 0, 6.3); g.fillStyle = WIRE.under; g.fill();
    g.strokeStyle = m.on ? WIRE.on : WIRE.off; g.lineWidth = 2.5 * k; if (!m.on) g.setLineDash([4 * k, 3 * k]); g.stroke(); g.setLineDash([]);
    g.fillStyle = m.on ? WIRE.on : WIRE.off;
    head(g, m.x, m.y - m.dz * r * 0.42, 0, -m.dz, r * 0.62);
    g.fillRect(m.x - r * 0.14, m.y - (m.dz > 0 ? r * 0.3 : r * 0.45), r * 0.28, r * 0.78);
    if (o.levelWord && k <= 2.2) {
      const fs = 14 * k, txt = o.levelWord(m.z);
      g.font = `700 ${fs}px system-ui, -apple-system, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
      const w = g.measureText(txt).width;
      g.fillStyle = WIRE.under; g.fillRect(m.x + r, m.y - fs * 0.65, w + 8 * k, fs * 1.3);
      g.fillStyle = m.on ? WIRE.on : WIRE.off; g.fillText(txt, m.x + r + 4 * k, m.y);
    }
  }
  g.restore();
  return n;
}
/** A small arrow head at (x, y) pointing along (ux, uy). */
function head(g, x, y, ux, uy, s) {
  g.beginPath(); g.moveTo(x + ux * s, y + uy * s); g.lineTo(x - uy * s - ux * s * 0.7, y + ux * s - uy * s * 0.7); g.lineTo(x + uy * s - ux * s * 0.7, y - ux * s - uy * s * 0.7); g.closePath(); g.fill();
}
