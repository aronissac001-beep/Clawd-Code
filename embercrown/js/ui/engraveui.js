// v0.8 ENG: the Engrave and Prospect tools and the engraving's peek line (owner ENG). UI only: it reads state and sends
// the `engrave` and `prospect` commands (js/game/work/engrave.js, prospect.js); it never writes sim state.
//   eng2Tool(t, s, ctx, h)   a drag-a-rectangle tool (toolbar.js own section; t.id 'engrave' or 'prospect'), Add / Remove
//                            chip, undo for 5 s, a preview that is green over the tiles the order fits
//   engravePeek(s, i)        { sub, text } for the peek card of an engraved (or smoothed) tile, or null
import { TER, PLANE, W, DESIG } from '../game/core/grid.js';
import { rectOf } from '../game/tools/rect.js';
import { engravingAt, engraveFits, wallSmoothed, KIND } from '../game/work/engrave.js';
import { prospectFits } from '../game/work/prospect.js';
import { QUALITY_NAMES } from '../game/work/quality.js';
import { t as $t } from './strings.js';

// t-keys: eng2.tool.engrave eng2.tool.prospect eng2.label.engrave eng2.label.prospect eng2.hint.engrave eng2.hint.prospect eng2.peek.wall eng2.peek.floor
const fits = (s, id, i) => (id === 'prospect' ? prospectFits(s, i) : engraveFits(s, i));   // v0.9.1: open rock faces only

/** The tool session for Orders > Engrave / Prospect. h: { deep, zv, sendOk } from toolbar.js. */
export function eng2Tool(t, s, ctx, h) {
  const id = t.id === 'prospect' ? 'prospect' : 'engrave';
  t.name = $t('eng2.tool.' + id);
  const rz = (r) => (h.deep ? { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z: h.zv() } : { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 });
  t.chips = () => [{ id: 'mode', icon: t.mode === 'add' ? 'plus' : 'minus', label: t.mode === 'add' ? $t('toolbar.add') : $t('toolbar.remove'), on: t.mode === 'remove',
    act: () => { t.mode = t.mode === 'add' ? 'remove' : 'add'; ctx.refreshBar(); ctx.hint(); } }];
  const apply = (rect, erase) => {
    const add = !erase && t.mode === 'add';
    const cmd = { t: id, rect: rz(rect), add };
    h.sendOk(cmd, () => [{ t: id, rect: cmd.rect, add: !add }]);
    ctx.redraw();
  };
  t.tap = (tile) => apply(rectOf(tile, tile), false);
  t.strokeStart = (a, erase) => { t.stroke = { a, b: a, rect: rectOf(a, a), erase }; };
  t.strokeMove = (b) => { const st = t.stroke; if (!st) return; st.b = b; st.rect = rectOf(st.a, b); };
  t.strokeEnd = (cancelled) => { const st = t.stroke; t.stroke = null; if (!cancelled && st) apply(st.rect, st.erase); };
  /** How many tiles of the stroke the order fits (the loupe line). */
  const count = (r) => {
    const z = h.deep ? h.zv() : 0;
    let n = 0;
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) > 4096) return -1;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (fits(s, id, z * PLANE + y * W + x)) n++;
    return n;
  };
  t.label = () => {
    const st = t.stroke;
    if (!st) return '';
    if (st.erase || t.mode === 'remove') return $t('eng2.label.remove');
    const n = count(st.rect);
    return n < 0 ? $t('eng2.label.big') : $t('eng2.label.' + id, { n });
  };
  t.preview = () => (t.stroke ? { rect: t.stroke.rect, ok: !(t.stroke.erase || t.mode === 'remove') } : null);
  t.hintText = () => $t('eng2.hint.' + id);
  return t;
}

/** "An engraving of a spiral. It is finely made." -> "A spiral." (the name line already says engraved and how well). */
const shortWords = (t) => { const x = String(t).replace(/(\.)\s+It is [^.]*\.$/, '$1').replace(/^An engraving of /, ''); return x.charAt(0).toUpperCase() + x.slice(1); };
/** The peek card's words for tile i: an engraving ({ sub, text }), a smoothed wall face or a pending mark; else null. */
export function engravePeek(s, i) {
  const e = engravingAt(s, i);
  // the name line says the quality, so the words drop their last sentence ("It is finely made.") to fit two lines
  // v0.9.6: noun and quality apart too, so a narrow card keeps "Engraved wall" whole and lets the quality go
  if (e) return { sub: $t(e.kind === KIND.WALL ? 'eng2.peek.wall' : 'eng2.peek.floor', { q: QUALITY_NAMES[e.q] || '' }), noun: e.kind === KIND.WALL ? $t('eng2.peek.wallN') : $t('eng2.peek.floorN'), q: QUALITY_NAMES[e.q] || '', text: shortWords(e.text), full: e.text };
  if (s.L.terrain[i] === TER.ROCK && wallSmoothed(s, i)) return { sub: $t('eng2.peek.smoothed'), text: null };
  if (s.L.desig[i] & DESIG.ENGRAVE) return { sub: $t('eng2.peek.marked'), text: null };
  if (s.L.desig[i] & DESIG.PROSPECT) return { sub: $t('eng2.peek.prospect'), text: null };
  return null;
}
