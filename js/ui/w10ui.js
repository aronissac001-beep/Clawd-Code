// v0.9.7 W10-SHIP (glue): the heat, water and air read-outs on the screens a player already opens. UI only: the fire
// mode switch sends the heat2Mode command; nothing else writes the state.
//   w10BuildingSection(el, ctx, b, d)  a fire's mode (Keep lit / Only when cold / Off) and its room's temperature line;
//                                      a hand pump's flow ("Powered: moves 30 steps of water an hour")
//   w10RoomSection(el, ctx, rid)       the room's temperature and air in one line each (why, and the fix)
//   w10PeekSub(s, b)                   the short word for the peek card (a fire's mode, a pump's state)
//   drainTool(t, s, ctx, hk)           Orders > Drain: drag over flooded tiles (Add / Remove chip, undo), the flu2 command
// Text: heat2.* (js/ui/heat2text.js), flu2.* (js/ui/fluids2text.js), atm2.* (js/ui/atmos2text.js) and w10.* in strings-en.js.
import { h, onTap } from './kit.js';
import { t } from './strings.js';
import { secHead } from './widgets.js';
import { isFire } from '../game/world/fuel.js';
import { isPump } from '../game/world/pumps.js';
import { fireModeInfo, roomTempInfo } from '../game/world/temperature.js';
import { roomAirInfo } from '../game/world/atmos2.js';
import { fireModeLine, fireModeLabel, roomTempLine } from './heat2text.js';
import { roomAirLine } from './atmos2text.js';
import { pumpLine, drainLine } from './fluids2text.js';
import { HEAT2 } from '../data/heat2.js';
import { W, PLANE } from '../game/core/grid.js';
import { rectOf } from '../game/tools/rect.js';
import { drainInfo } from '../game/world/fluids2.js';
import { FLU2 } from '../data/fluids2.js';

const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const roomOf = (s, b) => (s.rt && s.rt.room ? s.rt.room[(b.z | 0) * PLANE + b.y * W + b.x] | 0 : 0);

/** A fire's mode switch and what it does now; a pump's flow. */
export function w10BuildingSection(el, ctx, b, d) {
  const s = ctx.s;
  if (!b || b.st !== 'done') return;
  if (safe(() => isFire(b), false)) {
    const m = safe(() => fireModeInfo(s, b));
    if (!m || !m.fire) return;
    el.append(secHead('flame', t('w10.fire.head'), { help: t('w10.fire.help', { c: HEAT2.comfort }) }));
    const line = h('p.ec-note', { role: 'status', 'data-w10': 'fire-line', text: safe(() => fireModeLine(s, b), '') });
    const seg = h('div.ec-seg', { role: 'group', 'aria-label': t('w10.fire.head') });
    for (const mode of HEAT2.modes) {
      const btn = h('button.ec-seg-b' + (m.mode === mode ? '.on' : ''), { type: 'button', 'data-act': 'fire-mode-' + mode, 'aria-pressed': m.mode === mode ? 'true' : 'false', text: fireModeLabel(mode) });
      onTap(btn, () => {
        ctx.send({ t: 'heat2Mode', bId: b.id, mode }, t('w10.fire.set', { mode: fireModeLabel(mode) }));
        for (const x of seg.children) { const on = x === btn; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        setTimeout(() => { line.textContent = safe(() => fireModeLine(ctx.s, b), line.textContent); }, 400);
      });
      seg.append(btn);
    }
    el.append(seg, line);
    const rid = roomOf(s, b);
    const rl = rid ? safe(() => roomTempLine(s, rid), '') : '';
    if (rl) el.append(h('p.ec-note', { 'data-w10': 'room-temp', text: rl }));
    return;
  }
  if (safe(() => isPump(b), false)) {
    const pl = safe(() => pumpLine(s, b), '');
    if (pl) el.append(secHead('ov.water', t('w10.pump.head')), h('p.ec-note', { role: 'status', 'data-w10': 'pump', text: pl }));
  }
}

/** The room's temperature and air, each in one line. */
export function w10RoomSection(el, ctx, rid) {
  const s = ctx.s;
  const tl = safe(() => (roomTempInfo(s, rid) ? roomTempLine(s, rid) : ''), '');
  const air = safe(() => roomAirInfo(s, rid));
  const al = air ? safe(() => roomAirLine(s, rid), '') : '';
  if (!tl && !al) return;
  el.append(secHead('ov.heat', t('w10.room.head')));
  if (tl) el.append(h('p.ec-note', { 'data-w10': 'room-temp', text: tl }));
  if (al) el.append(h('p.ec-note', { 'data-w10': 'room-air', text: al }));
}

/** The peek card's word for a fire's mode (when not Keep lit) or a pump's state. */
export function w10PeekSub(s, b) {
  if (!b || b.st !== 'done') return '';
  const m = safe(() => (isFire(b) ? fireModeInfo(s, b) : null));
  if (m && m.fire && m.mode !== 'on') return fireModeLabel(m.mode);
  if (safe(() => isPump(b), false)) return safe(() => pumpLine(s, b), '');
  return '';
}

// ---- Orders > Drain: drag over flooded tiles to mark them for the bucket line (the flu2 command) ----------------------
/** The tool session for Orders > Drain. hk: { deep, zv, sendOk } from toolbar.js. */
export function drainTool(tl, s, ctx, hk) {
  tl.name = t('flu2.drain.label');
  if (!tl.mode) tl.mode = 'add';
  const rz = (r) => ({ x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z: hk.deep ? hk.zv() : 0 });
  tl.chips = () => [{ id: 'mode', icon: tl.mode === 'add' ? 'plus' : 'minus', label: tl.mode === 'add' ? t('toolbar.add') : t('toolbar.remove'), on: tl.mode === 'remove',
    act: () => { tl.mode = tl.mode === 'add' ? 'remove' : 'add'; ctx.refreshBar(); ctx.hint(); } }];
  const apply = (rect, erase) => {
    const add = !erase && tl.mode === 'add';
    const cmd = { t: 'flu2', op: add ? 'drain' : 'undrain', rect: rz(rect) };
    hk.sendOk(cmd, () => [{ t: 'flu2', op: add ? 'undrain' : 'drain', rect: cmd.rect }]);
    ctx.redraw();
  };
  const big = (r) => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) > FLU2.drain.maxTiles;
  tl.tap = (tile) => apply(rectOf(tile, tile), false);
  tl.strokeStart = (a, erase) => { tl.stroke = { a, b: a, rect: rectOf(a, a), erase }; };
  tl.strokeMove = (b) => { const st = tl.stroke; if (!st) return; st.b = b; st.rect = rectOf(st.a, b); };
  tl.strokeEnd = (cancelled) => { const st = tl.stroke; tl.stroke = null; if (!cancelled && st) apply(st.rect, st.erase); };
  tl.label = () => {
    const st = tl.stroke;
    if (!st) return '';
    if (st.erase || tl.mode === 'remove') return t('w10.drain.remove');
    if (big(st.rect)) return t('w10.drain.big');
    return t('w10.drain.label', { n: (st.rect.x1 - st.rect.x0 + 1) * (st.rect.y1 - st.rect.y0 + 1) });
  };
  tl.preview = () => (tl.stroke ? { rect: tl.stroke.rect, ok: !(tl.stroke.erase || tl.mode === 'remove') && !big(tl.stroke.rect) } : null);
  tl.hintText = () => {
    const info = safe(() => drainInfo(ctx.s), []), n = info.length;
    // v0.9.8: the progress of the marks (water left, who is bailing), the view level's first
    const z = hk.deep ? hk.zv() : 0, m = info.find((x) => x.z === z) || info[0];
    return n ? t('w10.drain.hintN', { help: t('flu2.drain.help'), n }) + ' ' + safe(() => drainLine(m), '') : t('flu2.drain.help');
  };
  return tl;
}
