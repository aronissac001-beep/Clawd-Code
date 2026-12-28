// Roofs on the screens (v0.12.1). UI only: it reads js/game/world/roofs.js and sends the `roof` command (js/game/work/roofing.js).
//   roofTool(tl, s, ctx, hk)       Mark > Remove roof: drag over rooms (chips: Take off / Put back, Whole room; undo). The Roofs
//                                  view and its colours stand under it while it is open (tl.view; js/ui/overlays.js lend)
//   roofMarks(s, getZ)             the draw hook of what is marked to be dug open, tool open or not
//   roofRoomSection(el, ctx, rid)  the room card: what is over the room, and Take off / Put back for all of it
//   roofLine(s, i)                 one line on what is over tile i (Inspect)
import { h, onTap } from './kit.js';
import { t } from './strings.js';
import { secHead } from './widgets.js';
import { TILE, W, H, PLANE } from '../game/core/grid.js';
import { rectOf, rectLabel } from '../game/tools/rect.js';
import { roomTiles } from '../game/world/rooms.js';
import { RK, RK_WHY, roofKind, roofLayers, keptOpen, openList } from '../game/world/roofs.js';
import { vdigList, vdigAt, VD } from '../game/work/vdig.js';
// t-keys: roof.why.way roof.why.level roof.why.building roof.why.water roof.why.deep roof.why.held roof.toCover roof.toOpen roof.hintBackRoom roof.hintBack roof.hintRoom roof.hint
// t-keys: roof.act.off roof.act.dig roof.act.back roof.act.cancel roof.in.kept roof.in.open

/** What the tiles hold: { built, rock, open (opened by the player, or marked), shut: { level, building, water, deep }, top (the commonest reason) }. */
export function roofCount(s, tiles) {
  const o = { built: 0, rock: 0, open: 0, shut: 0, top: null }, why = {};
  for (const i of tiles) {
    if (keptOpen(s, i) || vdigAt(s, i) === VD.OPENROOF) { o.open++; continue; }
    const k = roofKind(s, i);
    if (k === RK.BUILT) o.built++; else if (k === RK.ROCK) o.rock++; else if (RK_WHY[k]) { o.shut++; why[RK_WHY[k]] = (why[RK_WHY[k]] || 0) + 1; }
  }
  o.top = Object.keys(why).sort((a, b) => why[b] - why[a])[0] || null;
  return o;
}
/** What the command did, in words. */
export function roofSaid(r, on) {
  if (on) return t('roof.back', { n: r.n });
  const out = [], sk = r.skip || {}, top = Object.keys(sk).filter((k) => sk[k]).sort((a, b) => sk[b] - sk[a])[0];
  if (r.now) out.push(t('roof.off', { n: r.now }));
  if (r.dig) out.push(t('roof.dig', { n: r.dig }));
  if (top) out.push(t('roof.left', { n: Object.values(sk).reduce((a, b) => a + b, 0), why: t('roof.why.' + top) }));
  return out.join(' ');
}
const undoOf = (r, on) => (r.done && r.done.length <= 4000 ? [{ t: 'roof', on: !on, tiles: r.done }] : []);

/** The tool session. hk: { deep, zv, sendOk } from toolbar.js. */
export function roofTool(tl, s, ctx, hk) {
  tl.name = t('roof.tool'); tl.view = 'roof';
  tl.on = false; tl.room = false;
  const z = () => (hk.deep ? hk.zv() : 0);
  tl.chips = () => [
    { id: 'mode', icon: tl.on ? 'plus' : 'minus', label: tl.on ? t('roof.putBack') : t('roof.takeOff'), on: tl.on, act: () => { tl.on = !tl.on; ctx.refreshBar(); ctx.hint(); ctx.redraw(); } },
    { id: 'room', icon: 'ov.rooms', label: t('roof.wholeRoom'), aria: t('roof.wholeRoomAria'), on: tl.room, act: () => { tl.room = !tl.room; ctx.refreshBar(); ctx.hint(); } },
  ];
  const send = (what, on) => {
    hk.sendOk({ t: 'roof', on, ...what }, (r) => { ctx.toast(roofSaid(r, on)); if (ctx.refreshView) ctx.refreshView(); return undoOf(r, on); });
    ctx.redraw();
  };
  const roomAt = (tile) => { const id = s.rt.room ? s.rt.room[z() * PLANE + tile.y * W + tile.x] | 0 : 0; return id ? roomTiles(s, id) : null; };
  const apply = (rect, erase) => send({ rect: { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1, z: z() } }, erase ? !tl.on : tl.on);
  tl.tap = (tile) => {
    if (!tl.room) { apply(rectOf(tile, tile), false); return; }
    const all = roomAt(tile);
    if (all) send({ tiles: all }, tl.on); else ctx.toast(t('roof.noRoom'), 'bad');
  };
  tl.strokeStart = (a, erase) => { tl.stroke = { a, b: a, rect: rectOf(a, a), erase: !!erase, n: -1 }; };
  tl.strokeMove = (b) => { const st = tl.stroke; if (!st) return; st.b = b; st.rect = rectOf(st.a, b); st.n = -1; };
  tl.strokeEnd = (cancelled) => {
    const st = tl.stroke; tl.stroke = null;
    if (cancelled || !st) return;
    if (tl.room && st.a.x === st.b.x && st.a.y === st.b.y) tl.tap(st.a); else apply(st.rect, st.erase);
  };
  /** Tiles of the stroke the command would change. */
  const hits = () => {
    const st = tl.stroke;
    if (st.n >= 0) return st.n;
    const q = st.rect, b = z() * PLANE, list = [];
    for (let y = Math.max(0, q.y0); y <= Math.min(H - 1, q.y1); y++) for (let x = Math.max(0, q.x0); x <= Math.min(W - 1, q.x1); x++) list.push(b + y * W + x);
    const c = roofCount(s, list);
    st.n = (st.erase ? !tl.on : tl.on) ? c.open : c.built + c.rock;
    return st.n;
  };
  tl.label = () => (tl.stroke ? `${rectLabel(tl.stroke.rect)} · ${hits() ? t((tl.stroke.erase ? !tl.on : tl.on) ? 'roof.toCover' : 'roof.toOpen', { n: hits() }) : t('roof.nothing')}` : '');
  tl.preview = () => (tl.stroke ? { rect: tl.stroke.rect, ok: hits() > 0 } : null);
  tl.hintText = () => t(tl.on ? (tl.room ? 'roof.hintBackRoom' : 'roof.hintBack') : tl.room ? 'roof.hintRoom' : 'roof.hint');
  return tl;
}

/** Draw hook: a dashed frame and an opening's sign on every tile marked to be dug open on the view level. */
export function roofMarks(s, getZ) {
  return (g, st, view) => {
    const list = vdigList(s);
    if (!list.length) return;
    const b = getZ() * PLANE, T = TILE, px = 1 / view.z;
    let on = false;
    for (const [i, k] of list) {
      if (k !== VD.OPENROOF || i < b || i >= b + PLANE) continue;
      const x = ((i - b) % W) * T, y = (((i - b) / W) | 0) * T;
      if (x > view.x1 || y > view.y1 || x + T < view.x0 || y + T < view.y0) continue;
      if (!on) { g.save(); g.lineWidth = Math.max(1.5, 1.5 * px); on = true; }
      g.fillStyle = 'rgba(30, 40, 70, 0.34)'; g.fillRect(x, y, T, T);
      g.strokeStyle = 'rgba(150, 215, 255, 0.95)';
      g.setLineDash([T * 0.2, T * 0.12]); g.strokeRect(x + T * 0.1, y + T * 0.1, T * 0.8, T * 0.8);
      g.setLineDash([]); g.beginPath();
      g.moveTo(x + T * 0.5, y + T * 0.74); g.lineTo(x + T * 0.5, y + T * 0.28); g.moveTo(x + T * 0.32, y + T * 0.46); g.lineTo(x + T * 0.5, y + T * 0.28); g.lineTo(x + T * 0.68, y + T * 0.46); g.stroke();
    }
    if (on) g.restore();
  };
}

/** The room card: what is over the room, and the buttons for all of it. */
export function roofRoomSection(el, ctx, rid) {
  const s = ctx.s, tiles = roomTiles(s, rid);
  if (!tiles.length) return;
  const c = roofCount(s, tiles), box = h('div.ec-roof-acts');
  const words = [];
  if (c.built) words.push(t('roof.room.built', { n: c.built }));
  if (c.rock) words.push(t('roof.room.rock', { n: c.rock }));
  if (c.shut) words.push(t('roof.room.shut', { n: c.shut, why: t('roof.why.' + c.top) }));
  const marked = tiles.filter((i) => vdigAt(s, i) === VD.OPENROOF).length;
  if (c.open - marked) words.push(t('roof.room.open', { n: c.open - marked }));
  if (marked) words.push(t('roof.room.marked', { n: marked }));
  if (!words.length) return;
  el.append(secHead('ov.roof', t('sheet.roof')), h('p.ec-note', { 'data-roof': 'line', text: words.join(' ') }));
  const act = (on, label, name) => {
    const b = h('button.ec-act.ec-wide', { type: 'button', 'data-act': name, text: label });
    onTap(b, () => ctx.send({ t: 'roof', on, tiles }, null, false, (r) => { if (!r || !r.ok) return; ctx.toast(roofSaid(r, on)); if (ctx.refreshSheet) ctx.refreshSheet(); if (ctx.refreshView) ctx.refreshView(); }));
    box.append(b);
  };
  if (c.built + c.rock) act(false, t(c.built ? 'roof.act.off' : 'roof.act.dig'), 'roof-off');
  if (c.open) act(true, t(c.open === marked ? 'roof.act.cancel' : 'roof.act.back'), 'roof-back');
  if (box.childNodes.length) el.append(box);
}

/** One line on what is over tile i, or '' where nothing can be. */
export function roofLine(s, i) {
  if (vdigAt(s, i) === VD.OPENROOF) return t('roof.in.marked');
  const k = roofKind(s, i);
  if (k === RK.NONE) return '';
  if (k === RK.OPEN) return t(openList(s) && keptOpen(s, i) ? 'roof.in.kept' : 'roof.in.open');
  if (k === RK.BUILT) return t('roof.in.built');
  if (k === RK.ROCK) return t('roof.in.rock', { n: (roofLayers(s, i) || []).length });
  return t('roof.in.shut', { why: t('roof.why.' + RK_WHY[k]) });
}
