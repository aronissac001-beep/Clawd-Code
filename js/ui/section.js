// The section view (owner I; EMBERCROWN-FORTRESS.md 4.1, Stage Z4): a read-only side cut through the hold that
// shows every explored level at once along a line the player picks. Opened from the depth ruler ("Section
// view") or the chip's long-press menu. The cut runs through the camera centre, west-east by default; the
// axis button turns it north-south and the two arrow buttons move the line 4 tiles. Touch a level row and
// lift to jump there (the row under the finger is lit while it moves, so 8-12 pt rows are safe to aim at).
//   mountSection(root, ctx, { range, go, z }) -> { open(), close(), get isOpen, el, destroy() }
// Draws with js/engine/render/section.js. Never mutates sim state; the line and axis are view state only.

import { h, onTap } from './kit.js';
import { W, H, TILE } from '../game/core/grid.js';
import { levelName } from './levels.js';
import { sectionImage, drawSection } from '../engine/render/section.js';
import { t } from './strings.js';

const STEP = 4;
/**
 * Where the cut runs, as a compass word (W0.2, 11 item 6): a west-east cut (axis 'x') at row y is read facing
 * north and placed north or south; a north-south cut (axis 'y') at column x is read facing east, placed west or
 * east. { title: the heading ("Facing north"), where: the hint's lead ("Through the centre"), turn: the Turn label }.
 */
export function cutWords(axis, line) {
  const ew = axis === 'x', n = ew ? H : W, f = line / Math.max(1, n - 1);
  const [a, b] = ew ? ['north', 'south'] : ['west', 'east'];
  const where = f < 0.2 ? t('section.nearTheEdge', { a }) : f < 0.4 ? t('section.ofCentre', { v1: a[0].toUpperCase() + a.slice(1) }) : f <= 0.6 ? t('section.throughTheCentre') : f <= 0.8 ? t('section.ofCentre', { v1: b[0].toUpperCase() + b.slice(1) }) : t('section.nearTheEdge2', { b });
  return { title: t('section.facing', { v1: ew ? 'north' : 'east' }), where, turn: t('section.turnTheCutTo', { v1: ew ? 'east' : 'north' }) };
}
const textScale = () => { try { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ts')) || 1; } catch (_) { return 1; } };

export function mountSection(root, ctx, hooks) {
  const s = ctx.s;
  const st = { open: false, axis: 'x', line: 0, pick: null, lay: null, img: null, down: null };
  const title = h('div.ec-sec-title', { role: 'heading', 'aria-level': '2' });
  const axisB = h('button.ec-sec-btn', { type: 'button', 'data-act': 'section-axis', 'aria-label': t('section.turnTheCut') });
  const prevB = h('button.ec-sec-btn', { type: 'button', 'data-act': 'section-prev', 'aria-label': t('section.moveTheCutNorth'), text: '‹' });
  const nextB = h('button.ec-sec-btn', { type: 'button', 'data-act': 'section-next', 'aria-label': t('section.moveTheCutSouth'), text: '›' });
  const closeB = h('button.ec-sec-btn.ec-sec-x', { type: 'button', 'data-act': 'section-close', 'aria-label': t('section.closeTheSectionView'), text: '×' });
  const cv = h('canvas.ec-sec-cv', { role: 'img', 'aria-label': t('section.sideCutThroughThe') });
  const hint = h('div.ec-sec-hint', { role: 'status', text: t('section.touchALevelTo') });
  const el = h('section.ec-section', { hidden: true, role: 'dialog', 'aria-label': t('section.sectionView') },
    h('div.ec-sec-head', null, title, h('div.ec-sec-tools', null, axisB, prevB, nextB, closeB)), cv, hint);
  const scrim = h('div.ec-sec-scrim', { hidden: true });
  root.append(scrim, el);

  const camTile = () => { const c = ctx.cam; return c ? { x: Math.floor(c.x / TILE), y: Math.floor(c.y / TILE) } : { x: W >> 1, y: H >> 1 }; };
  function labels() {
    const ew = st.axis === 'x';
    const w = cutWords(st.axis, st.line);
    title.textContent = w.title;
    axisB.textContent = t('section.turn');
    axisB.setAttribute('aria-label', w.turn);
    prevB.setAttribute('aria-label', ew ? t('section.moveTheCutNorth') : t('section.moveTheCutWest'));
    nextB.setAttribute('aria-label', ew ? t('section.moveTheCutSouth') : t('section.moveTheCutEast'));
  }
  function draw() {
    if (!st.open) return;
    const r = hooks.range(), zHi = r.hi, zLo = Math.max(0, r.lo);
    st.img = sectionImage(s, st.axis, st.line, zLo, zHi);
    const ct = camTile(), ew = st.axis === 'x';
    const cols = [];
    for (const c of s.col) {
      if (!c || (c.hp && c.hp.dead)) continue;
      const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE);   // colonists stand in world units
      if (Math.abs((ew ? ty : tx) - st.line) <= 2) cols.push({ k: ew ? tx : ty, z: c.z | 0 });
    }
    st.lay = drawSection(cv, st.img, { viewZ: hooks.z(), mark: ew ? ct.x : ct.y, cols, pick: st.pick, ts: textScale() });
    const z = st.pick !== null ? st.pick : hooks.z();
    hint.textContent = st.pick !== null ? t('section.liftToGoTo', { v1: levelName(z) }) : t('section.touchALevelTo2', { v1: cutWords(st.axis, st.line).where });
    cv.setAttribute('aria-label', t('section.sideCutThroughThe2', { v1: levelName(zHi), v2: levelName(zLo) }));
  }
  const rowAt = (e) => {
    const L = st.lay, img = st.img;
    if (!L || !img || !img.rows) return null;
    const rc = cv.getBoundingClientRect(), y = e.clientY - rc.top - L.top;
    const r = Math.floor(y / L.rowH);
    return r < 0 || r >= img.rows ? null : img.zHi - r;
  };
  cv.addEventListener('pointerdown', (e) => { st.down = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } st.pick = rowAt(e); draw(); });
  cv.addEventListener('pointermove', (e) => { if (st.down !== e.pointerId) return; const p = rowAt(e); if (p !== st.pick) { st.pick = p; draw(); } });
  cv.addEventListener('pointerup', (e) => { if (st.down !== e.pointerId) return; st.down = null; const p = rowAt(e); st.pick = null; if (p !== null) { close(); hooks.go(p); } else draw(); });
  cv.addEventListener('pointercancel', () => { st.down = null; st.pick = null; draw(); });
  const lim = () => (st.axis === 'x' ? H : W) - 1;
  onTap(axisB, () => { const ct = camTile(); st.axis = st.axis === 'x' ? 'y' : 'x'; st.line = st.axis === 'x' ? ct.y : ct.x; labels(); draw(); });
  onTap(prevB, () => { st.line = Math.max(0, st.line - STEP); labels(); draw(); });
  onTap(nextB, () => { st.line = Math.min(lim(), st.line + STEP); labels(); draw(); });
  onTap(closeB, () => close());
  scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); close(); });
  const onResize = () => draw();

  function open() {
    const ct = camTile();
    st.open = true; st.pick = null; st.line = st.axis === 'x' ? ct.y : ct.x;
    el.hidden = false; scrim.hidden = false; document.body.classList.add('has-section');
    window.addEventListener('resize', onResize);
    labels(); draw();
  }
  function close() {
    if (!st.open) return;
    st.open = false; el.hidden = true; scrim.hidden = true; document.body.classList.remove('has-section');
    window.removeEventListener('resize', onResize);
  }
  return {
    el, st, open, close, draw,
    get isOpen() { return st.open; },
    destroy() { close(); el.remove(); scrim.remove(); },
  };
}
