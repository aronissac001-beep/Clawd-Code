// v0.8 ZON: the Allowed area tool (owner ZON; flag AREAS2). Drag a rectangle on the view level to paint it into the chosen
// area (or erase it from the area with the Erase chip); the area's tiles on this level show tinted while the tool is
// open. Chips: the area (tap for the next one) and Paint / Erase. Release sends area2 paint (js/game/world/areas.js).
// js/ui/toolbar.js hands it its helpers and translated strings (areaTool(t, s, ctx, h)), so this file reads state only
// and sends commands.

import { TILE, W, PLANE } from '../core/grid.js';
import { rectOf, rectLabel } from './rect.js';
import { areaList, areaById, setAreas2 } from '../world/areas.js';

// ?areas2=1 opens AREAS2 for this page (tests and the debug build), never in a save
try {
  const q = typeof globalThis !== 'undefined' && globalThis.location && globalThis.location.search;
  if (q && new URLSearchParams(q).get('areas2') === '1') setAreas2(true);
} catch (_) { /* no location */ }

/** Tints per area id (1-8): a fill and an outline. */
export const AREA_TINT = Object.freeze([null,
  ['rgba(120,200,255,0.26)', 'rgba(150,215,255,0.95)'], ['rgba(120,230,140,0.26)', 'rgba(160,250,170,0.95)'],
  ['rgba(240,200,110,0.26)', 'rgba(255,220,140,0.95)'], ['rgba(230,130,220,0.26)', 'rgba(250,170,240,0.95)'],
  ['rgba(250,150,100,0.26)', 'rgba(255,180,140,0.95)'], ['rgba(170,150,255,0.26)', 'rgba(195,180,255,0.95)'],
  ['rgba(120,230,220,0.26)', 'rgba(160,250,240,0.95)'], ['rgba(230,230,230,0.22)', 'rgba(250,250,250,0.95)']]);

/** Draw area `id`'s voxels on level z as row spans (world pixels). */
export function drawArea(g, s, id, z, fill) {
  const a = areaById(s, id);
  if (!a) return;
  const lo = z * PLANE, hi = lo + PLANE;
  g.fillStyle = fill;
  for (let k = 0; k + 1 < a.runs.length; k += 2) {
    let i = Math.max(lo, a.runs[k]);
    const e = Math.min(hi, a.runs[k] + a.runs[k + 1]);
    while (i < e) {
      const p = i - lo, y = (p / W) | 0, x = p % W, n = Math.min(e - i, W - x);
      g.fillRect(x * TILE, y * TILE, n * TILE, TILE);
      i += n;
    }
  }
}

/** The tool session. h: { S, sendOk, deep, zv }; S: { title, name(area), paint, erase, hint(name), label(name, rect) }. */
export function areaTool(t, s, ctx, h) {
  const { S } = h;
  const list = () => areaList(s);
  if (!list().some((a) => a.id === t.area)) t.area = list()[0].id;
  t.erase = !!t.erase;
  t.name = S.title;
  const cur = () => list().find((a) => a.id === t.area) || list()[0];
  t.chips = () => [
    { id: 'area', icon: 'map', label: S.name(cur()), on: true, act: () => { const l = list(), k = l.findIndex((a) => a.id === t.area); t.area = l[(k + 1) % l.length].id; ctx.refreshBar(); ctx.hint(); ctx.redraw(); } },
    { id: 'erase', icon: t.erase ? 'minus' : 'plus', label: t.erase ? S.erase : S.paint, on: t.erase, act: () => { t.erase = !t.erase; ctx.refreshBar(); ctx.hint(); } },
  ];
  const apply = (rect, erase) => {
    const r = { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1, z: h.deep ? h.zv() : 0 };
    h.sendOk({ t: 'area2', op: 'paint', id: t.area, rect: r, on: !(erase || t.erase) }, null);
    ctx.redraw();
  };
  t.tap = (tile) => apply(rectOf(tile, tile), false);
  t.strokeStart = (a, erase) => { t.stroke = { a, b: a, rect: rectOf(a, a), erase: !!erase }; };
  t.strokeMove = (b) => { const st = t.stroke; if (!st) return; st.b = b; st.rect = rectOf(st.a, b); };
  t.strokeEnd = (cancelled) => { const st = t.stroke; t.stroke = null; if (!cancelled && st) apply(st.rect, st.erase); };
  t.label = () => (t.stroke ? S.label(S.name(cur()), rectLabel(t.stroke.rect), t.erase || t.stroke.erase) : '');
  t.preview = () => (t.stroke ? { rect: t.stroke.rect, ok: !(t.erase || t.stroke.erase) } : null);
  t.draw = (g) => {
    const tint = AREA_TINT[t.area] || AREA_TINT[1];
    drawArea(g, s, t.area, h.deep ? h.zv() : 0, tint[0]);
  };
  t.hintText = () => S.hint(S.name(cur()), t.erase);
  return t;
}
