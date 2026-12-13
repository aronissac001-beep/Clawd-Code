// v0.8 FSH: the Fishing spot card, sheet and tool, the fishing peek line and the early-food letter's buttons (owner FSH).
// UI only: it reads state and sends the `fish2` command (js/game/work/fishing.js); it never writes sim state. Shown only
// while FISH2 is on (fish2On).
//   fishCard(ctx)                    the Zones card (js/ui/zonesui.js, its one FSH row), or null while FISH2 is off
//   openFishing(ctx)                 the sheet: what fishing needs, Mark / Clear, Build a Fishery, each water body fished
//   fish2Tool(t, s, ctx, h)          a drag-a-rectangle tool (toolbar.js FSH line; t.kind 'fish2'), Add / Remove chip
//   fishPeek(s, i)                   { sub, text } for the peek card of a marked water tile, or null
//   adviceNote(el, ctx, l)           the early-food letter (data.k 'fsh2Advice'): a button for each tool (js/ui/letters.js)
import { h, onTap } from './kit.js';
import { def } from '../game/core/content.js';
import { PLANE, W } from '../game/core/grid.js';
import { seasonOf } from '../game/core/time.js';
import { rectOf } from '../game/tools/rect.js';
import { holdBiome } from '../game/world/plants.js';
import { fish2On, fishFits, spotAt, bodyOf, stockAt, speciesFor, spotsOf, fishRec, catchesOf } from '../game/work/fishing.js';
import { WATERS, WATER_WORDS } from '../data/fish.js';
import { card } from './architect.js';
import { meter } from './widgets.js';
import { openWorld } from './worldui.js';
import { t as $t } from './strings.js';

export const FISH_TOOL = Object.freeze({ kind: 'fish2' });
const fishNames = (s, kind) => speciesFor(kind, holdBiome(s) || 'greenvale', seasonOf(s.tick)).map((f) => (def('item', f.item) || { name: f.id }).name);

/** The Zones card, or null while FISH2 is off. */
export function fishCard(ctx) {
  if (!fish2On()) return null;
  const n = spotsOf(ctx.s).length;
  return card($t('fsh2.card'), 'farm', { sub: n ? $t('fsh2.cardSubN', { n }) : $t('fsh2.cardSub'), act: 'zone-fish2', onPick: () => (n ? openFishing(ctx) : ctx.startTool(FISH_TOOL)) });
}

/** The Fishing sheet. */
export function openFishing(ctx) {
  ctx.openSheet($t('fsh2.title'), (el) => {
    const s = ctx.s;
    el.append(h('p.ec-note', { text: $t('fsh2.how') }));
    const acts = h('div.ec-choices.ec-fsh2-acts');
    const btn = (label, act, fn, primary) => { const b = h('button.ec-act' + (primary ? '.primary' : ''), { type: 'button', 'data-act': act, text: label }); onTap(b, fn); acts.append(b); };
    btn($t('fsh2.mark'), 'fish2-mark', () => ctx.startTool(FISH_TOOL), true);
    if (spotsOf(s).length) btn($t('fsh2.clear'), 'fish2-clear', () => ctx.startTool({ kind: 'fish2', mode: 'remove' }));
    const hasFishery = (s.bld || []).some((b) => b && b.def === 'fishery');
    btn(hasFishery ? $t('fsh2.anotherFishery') : $t('fsh2.buildFishery'), 'fish2-fishery', () => ctx.startTool({ kind: 'place', def: 'fishery' }));
    el.append(acts);
    if (!hasFishery) el.append(h('p.ec-note', { text: $t('fsh2.needFishery') }));
    const rec = fishRec(s);
    if (!rec || !rec.b.length) return;
    el.append(h('h3.ec-sub', { text: $t('fsh2.waters') }));
    for (const b of rec.b) {
      const tiles = rec.t.filter((e) => e[1] === b[0]);
      if (!tiles.length) continue;
      const left = stockAt(s, tiles[0][0]);
      const pct = b[2] ? Math.round((Math.min(left, b[2]) * 100) / b[2]) : 0;
      const row = h('div.ec-fsh2-body', { role: 'group' },
        h('div.ec-fsh2-head', null, h('b', { text: $t('fsh2.water.' + WATERS[b[5]]) }), h('span.ec-row-s', { text: $t('fsh2.spots', { n: tiles.length }) })),   // t-keys: fsh2.water.*
        meter($t('fsh2.stock'), pct, { value: left <= 0 ? $t('fsh2.empty') : `${pct}%`, tone: pct < 25 ? 'bad' : pct < 60 ? 'warn' : 'good' }),
        h('p.ec-note', { text: $t('fsh2.bites', { list: fishNames(s, b[5]).join(', ') }) }));
      el.append(row);
    }
    el.append(h('p.ec-note', { text: $t('fsh2.caught', { n: catchesOf(s) }) }));
  });
}

/** The tool session for the Fishing spot (toolbar.js FSH line). h: { deep, zv, sendOk } from toolbar.js. */
export function fish2Tool(t, s, ctx, hk) {
  t.name = $t('fsh2.tool');
  if (t.spec && t.spec.mode === 'remove') t.mode = 'remove';
  const rz = (r) => (hk.deep ? { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z: hk.zv() } : { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 });
  t.chips = () => [{ id: 'mode', icon: t.mode === 'add' ? 'plus' : 'minus', label: t.mode === 'add' ? $t('toolbar.add') : $t('toolbar.remove'), on: t.mode === 'remove',
    act: () => { t.mode = t.mode === 'add' ? 'remove' : 'add'; ctx.refreshBar(); ctx.hint(); } }];
  const apply = (rect, erase) => {
    const add = !erase && t.mode === 'add';
    const cmd = { t: 'fish2', rect: rz(rect), add };
    hk.sendOk(cmd, () => [{ t: 'fish2', rect: cmd.rect, add: !add }]);
    ctx.redraw();
  };
  t.tap = (tile) => apply(rectOf(tile, tile), false);
  t.strokeStart = (a, erase) => { t.stroke = { a, b: a, rect: rectOf(a, a), erase }; };
  t.strokeMove = (b) => { const st = t.stroke; if (!st) return; st.b = b; st.rect = rectOf(st.a, b); };
  t.strokeEnd = (cancelled) => { const st = t.stroke; t.stroke = null; if (!cancelled && st) apply(st.rect, st.erase); };
  const count = (r) => {
    const z = hk.deep ? hk.zv() : 0;
    if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) > 4096) return -1;
    let n = 0;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const i = z * PLANE + y * W + x; if (fishFits(s, i) && !spotAt(s, i)) n++; }
    return n;
  };
  t.label = () => {
    const st = t.stroke;
    if (!st) return '';
    if (st.erase || t.mode === 'remove') return $t('fsh2.labelRemove');
    const n = count(st.rect);
    return n < 0 ? $t('fsh2.labelBig') : $t('fsh2.label', { n });
  };
  t.preview = () => (t.stroke ? { rect: t.stroke.rect, ok: !(t.stroke.erase || t.mode === 'remove') } : null);
  t.hintText = () => (t.mode === 'remove' ? $t('fsh2.hintRemove') : $t('fsh2.hint'));
  return t;
}

/** The peek card's words for a marked water tile: the water, its stock and what bites now; else null. */
export function fishPeek(s, i) {
  const e = spotAt(s, i);
  if (!e) return null;
  const b = bodyOf(s, e[1]);
  if (!b) return null;
  const left = stockAt(s, i);
  return { sub: $t('fsh2.peek', { water: WATER_WORDS[WATERS[b[5]]] || '' }), text: left > 0 ? $t('fsh2.bites', { list: fishNames(s, b[5]).join(', ') }) : $t('fsh2.peekEmpty') };
}

/** The early-food letter: a button for each way to food (it opens the tool and answers the letter). */
export function adviceNote(el, ctx, l) {
  if (!l || !l.data || l.data.k !== 'fsh2Advice') return;
  const box = h('div.ec-choices.ec-fsh2-advice');
  const go = (label, act, fn) => {
    const b = h('button.ec-act', { type: 'button', 'data-act': act, text: label });
    onTap(b, () => { try { ctx.send({ t: 'letter', id: l.id, choice: 0 }, null, true); } catch (_) { /* answered */ } try { ctx.closeSheet(); } catch (_) { /* closed */ } fn(); });
    box.append(b);
  };
  go($t('fsh2.adv.field'), 'fsh2-adv-field', () => ctx.startTool({ kind: 'zone', op: 'new', type: 'grow' }));
  if (fish2On()) go($t('fsh2.adv.fish'), 'fsh2-adv-fish', () => ctx.startTool(FISH_TOOL));
  go($t('fsh2.adv.hunt'), 'fsh2-adv-hunt', () => ctx.startTool({ kind: 'pick', id: 'hunt' }));
  go($t('fsh2.adv.forage'), 'fsh2-adv-forage', () => ctx.startTool({ kind: 'rect', id: 'harvest' }));
  go($t('fsh2.adv.trade'), 'fsh2-adv-trade', () => openWorld(ctx, 'peoples'));
  el.append(h('h3.ec-sub', { text: $t('fsh2.adv.head') }), box);
}
