// v0.8 BRG: the Bridge tool (owner BRG; flag BRIDGES2). Drag from a bank across the water to the far bank: the line snaps
// to its row or column, the deck tiles show green (or red with the reason on the label), the piers in shallow water show
// as posts, the banks as outlines, and the label gives the length and the material cost. Release sends bridgePlan
// (js/game/work/bridges.js, which re-checks the same planSpan rule); Undo cancels the blueprints. Chips pick wood,
// stone or metal; the hint explains the span rule. js/ui/toolbar.js hands it its helpers and translated strings
// (bridgeTool(t, s, ctx, h)), so this file reads state only and sends commands.

import { TILE, W, PLANE } from '../core/grid.js';
import { needsText } from './place.js';
import { planSpan, setBridges2, bridges2On } from '../work/bridges.js';
import { BRIDGE2 } from '../../data/bridges2.js';

// ?bridges2=1 opens BRIDGES2 for this page (tests and the debug build), never in a save
try {
  const q = typeof globalThis !== 'undefined' && globalThis.location && globalThis.location.search;
  if (q && new URLSearchParams(q).get('bridges2') === '1') setBridges2(true);
} catch (_) { /* no location */ }

export { bridges2On };
/** The material last chosen (UI memory for this page, never saved). */
const MEM = { mat: 'wood' };

/**
 * The Bridge tool session. h: { S, sendOk, deep, zv, tileBox, OK_FILL, BAD_FILL, OK_LINE, BAD_LINE, WALL_FILL, WALL_LINE }
 * S: { title, mat(m), hint(m, span), label(name, n, cost, piers), why(key, vars), tapHint }.
 */
export function bridgeTool(t, s, ctx, h) {
  const { S } = h;
  t.mat = BRIDGE2.mats.includes(t.mat) ? t.mat : MEM.mat;
  t.name = S.title;
  t.chips = () => BRIDGE2.mats.map((m) => ({ id: 'mat-' + m, icon: m === 'wood' ? 'wood' : m === 'stone' ? 'stone' : 'gear', label: S.mat(m), on: t.mat === m,
    act: () => { t.mat = m; MEM.mat = m; if (t.stroke) t.stroke.plan = plan(t.stroke.a, t.stroke.b); ctx.refreshBar(); ctx.redraw(); } }));
  const plan = (a, b) => planSpan(s, a, b, h.deep ? h.zv() : 0, t.mat);
  t.tap = () => { ctx.toast(S.tapHint); };
  t.strokeStart = (a) => { t.stroke = { a, b: a, plan: plan(a, a) }; };
  t.strokeMove = (b) => { const st = t.stroke; if (!st) return; st.b = b; st.plan = plan(st.a, b); };
  t.strokeEnd = (cancelled) => {
    const st = t.stroke; t.stroke = null;
    if (cancelled || !st) return;
    const p = st.plan;
    if (!p.ok) { if (st.a.x !== st.b.x || st.a.y !== st.b.y) ctx.toast(S.why(p.why, p.vars || {}), 'bad'); else ctx.toast(S.tapHint); ctx.redraw(); return; }
    const cmd = { t: 'bridgePlan', x0: st.a.x, y0: st.a.y, x1: p.dir === 0 ? st.b.x : st.a.x, y1: p.dir === 0 ? st.a.y : st.b.y, mat: t.mat };
    if (h.deep) cmd.z = h.zv();
    h.sendOk(cmd, (r) => (r.ids && r.ids.length ? [{ t: 'deconstruct', ids: r.ids.slice() }] : []));
    ctx.redraw();
  };
  t.label = () => {
    const st = t.stroke;
    if (!st) return '';
    const p = st.plan;
    if (!p.ok) return st.a.x === st.b.x && st.a.y === st.b.y ? S.tapHint : S.why(p.why, p.vars || {});
    return S.label(S.mat(t.mat), p.len, needsText(p.cost), p.piers.length);
  };
  t.draw = (g, view) => {
    const st = t.stroke;
    if (!st) return;
    const p = st.plan, ok = p.ok;
    for (const i of p.tiles) h.tileBox(g, view, i, ok ? h.OK_FILL : h.BAD_FILL, ok ? h.OK_LINE : h.BAD_LINE);
    for (const k of p.piers) pier(g, view, p.tiles[k], ok);
    for (const i of [p.a, p.b]) if (i >= 0) h.tileBox(g, view, i, null, ok ? h.WALL_LINE : h.BAD_LINE);
  };
  t.hintText = () => S.hint(S.mat(t.mat), BRIDGE2.span[t.mat]);
  return t;
}
/** A pier post drawn in the middle of tile i. */
function pier(g, view, i, ok) {
  const q = i % PLANE, x = (q % W) * TILE, y = ((q / W) | 0) * TILE, k = 1 / view.z;
  g.save();
  g.fillStyle = ok ? 'rgba(240,226,190,0.9)' : 'rgba(255,150,140,0.9)';
  g.fillRect(x + TILE * 0.375, y + TILE * 0.375, TILE * 0.25, TILE * 0.25);
  g.strokeStyle = 'rgba(20,16,20,0.9)'; g.lineWidth = 1.5 * k;
  g.strokeRect(x + TILE * 0.375, y + TILE * 0.375, TILE * 0.25, TILE * 0.25);
  g.restore();
}
