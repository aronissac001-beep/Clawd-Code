// The Linkage UI (City C9.6, EMBERCROWN-CITY.md 8.5 and 12.10; owner I).
// Link a lever (or a plate, rod line, repeater, water clock or counter) to its targets by tapping them on the map:
//   peek of a finished source > Link > tap a gate, door, floodgate, bridge, pump, linkable trap, rod line or counter:
//   linked (a `link { bId, to }` command). Tap a linked target again: unlinked. Undo puts the last change back; Done
//   ends the mode and shows the source's peek again. Three targets are linked in 5 taps (the source, Link, 3 targets).
//   The mode draws the source and its targets on the view level with a line to each (other levels: in the chip).
// The peek line of a mechanism: a counter's number ("Counted 3 of 5"), a timer's hours, a water clock's water, a rod
// line's source, plus how many it drives ("2 of 8 linked"). Set cycles a counter's number or a timer's hours (mechset).
// Commands: link and lever are A's (commands.js, C3 contract); without them Link and Pull do not show (a dark merge).
// Every change is a command; nothing here reads the sim's random streams or writes state.
//   isLinkSource(b), isLinkTarget(b), targetAt(s, tile), mechLine(s, b), linkActs(ctx, b) -> [[label, fn, act]],
//   startLinking(ctx, srcId) -> the tool session.
import { TILE, W, idx } from '../game/core/grid.js';
import { structDef } from '../game/core/content.js';
import { COMMAND_NAMES } from '../game/core/commands.js';
import {
  isLever, isPlate, isGate, isLinkableTrap, isRelay, isRodLine, isTimer, isCounter, isWaterClock,
  linksOf, maxLinks, countOf, timerOf, clockWet,
} from '../game/world/mechanisms.js';
import { t as $t } from './strings.js';

const T = TILE;
const hasCmd = (name) => COMMAND_NAMES.includes(name);
const nameOf = (b) => { const d = b && structDef(b.def); return (d && d.name) || (b ? b.def : ''); };
const linked = (b) => b && b.link !== null && b.link !== undefined;

/** A mechanism that drives links: a lever, plate, rod line, repeater, water clock or counter. */
export const isLinkSource = (b) => !!b && (isLever(b) || isPlate(b) || isRodLine(b) || isTimer(b) || isCounter(b));
/** A part a source may drive: a gate, door, floodgate, bridge, pump, linkable trap, rod line or counter. */
export const isLinkTarget = (b) => !!b && (isGate(b) || isLinkableTrap(b) || isRelay(b));

/** The link target on a tapped tile ({ x, y, z? }) on that level, or null: the building on the tile, else one
 *  anchored there (a plate or trap under a walkable tile). */
export function targetAt(s, tile) {
  if (!tile || tile.x < 0 || tile.y < 0 || tile.x >= W) return null;
  const z = tile.z | 0;
  const o = s.rt && s.rt.occ ? s.rt.occ[idx(tile.x, tile.y, z)] : -1;
  const b = o >= 0 ? s.bld[o] : null;
  if (isLinkTarget(b) || isLinkSource(b)) return b;
  for (const q of s.bld) if (q && q.x === tile.x && q.y === tile.y && (q.z | 0) === z && (isLinkTarget(q) || isLinkSource(q))) return q;
  return b;
}

/** The peek line of a finished mechanism, or null (not a C9 part): its number, hours or source, and its links. */
export function mechLine(s, b) {
  if (!b || b.st !== 'done' || !(isTimer(b) || isCounter(b) || isRodLine(b))) return null;
  const n = linksOf(s, b.id).length, cap = maxLinks(s, b);
  const links = $t('linkui.nOfLinked', { n, max: cap });
  if (isCounter(b)) { const c = countOf(s, b.id) || { count: 0, n: 0 }; return `${$t('linkui.counted', { count: c.count, n: c.n })} · ${links}`; }
  if (isTimer(b)) {
    const every = $t('linkui.every', { n: timerOf(s, b.id) });
    let wet = true; try { wet = !isWaterClock(b) || clockWet(s, b); } catch (_) { wet = true; }
    return `${every}${wet ? '' : $t('linkui.dry')} · ${links}`;
  }
  const src = linked(b) ? s.bld[b.link] : null;
  return `${src ? $t('linkui.from', { name: nameOf(src) }) : $t('linkui.noSource')} · ${links}`;
}

const COUNT_STEPS = [1, 2, 3, 5, 10, 20];
const HOUR_STEPS = [1, 2, 3, 6, 12, 24];
const nextStep = (steps, v) => steps.find((x) => x > v) || steps[0];

/** Peek actions of a finished source: Link, then Pull (a lever) or Set (a counter or timer). At most 2 rows. */
export function linkActs(ctx, b) {
  if (!b || b.st !== 'done' || !isLinkSource(b) || !hasCmd('link')) return [];
  const s = ctx.s;
  const repeek = () => { if (s.bld[b.id] && ctx.select) ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }, false, true); };
  const out = [[$t('linkui.link'), () => startLinking(ctx, b.id), 'link-start']];
  if (isLever(b) && hasCmd('lever')) {
    out.push([$t('linkui.pull'), () => {
      const r = ctx.send({ t: 'lever', bId: b.id }, null, true);
      if (!(r && r.ok)) ctx.toast($t('linkui.cannot', { why: (r && r.reason) || '' }), 'bad');
      repeek();
    }, 'lever-pull']);
  } else if ((isCounter(b) || isTimer(b)) && hasCmd('mechset')) {
    out.push([$t('linkui.set'), () => {
      const cmd = isCounter(b) ? { t: 'mechset', bId: b.id, count: nextStep(COUNT_STEPS, (countOf(s, b.id) || { n: 0 }).n) } : { t: 'mechset', bId: b.id, every: nextStep(HOUR_STEPS, timerOf(s, b.id)) };
      const r = ctx.send(cmd, null, true);
      if (r && r.ok) ctx.toast(isCounter(b) ? $t('linkui.countSet', { n: cmd.count }) : $t('linkui.everySet', { n: cmd.every }));
      else ctx.toast($t('linkui.cannot', { why: (r && r.reason) || '' }), 'bad');
      repeek();
    }, 'mech-set']);
  }
  return out;
}

/** Start the link mode for source srcId: a tool session whose taps link and unlink targets. */
export function startLinking(ctx, srcId) {
  const s = ctx.s;
  const src = s.bld[srcId];
  if (!isLinkSource(src)) return null;
  // the shell's tool session (bar, hint, Done, the overlay hook): a plain tap tool, then made a link session
  const t = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!t) return null;
  const zv = () => (ctx.deep && ctx.z ? ctx.z() : 0);
  let last = null;   // { bId, prev } the last change, for Undo
  const count = () => linksOf(s, srcId).length;
  const cap = () => maxLinks(s, src);
  const send = (bId, to) => ctx.send({ t: 'link', bId, to }, null, true);
  Object.assign(t, {
    kind: 'link', srcId, name: $t('linkui.linkName', { name: nameOf(src) }), stroke: null, pending: null,
    chips: () => {
      const others = linksOf(s, srcId).filter((b) => (b.z | 0) !== zv()).length;
      return [{ id: 'link-src', icon: 'gear', label: $t('linkui.nOfLinked', { n: count(), max: cap() }) + (others ? $t('linkui.otherLevels', { n: others }) : ''), on: true,
        act: () => { if (ctx.deep && ctx.setLevel) ctx.setLevel(src.z | 0); ctx.centerOn((src.x + 0.5) * T, (src.y + 0.5) * T); } }];
    },
    canUndo: () => !!last,
    doUndo: () => {
      if (!last) return;
      const r = send(last.bId, last.prev);
      ctx.toast(r && r.ok ? $t('linkui.undone') : $t('linkui.cannot', { why: (r && r.reason) || '' }), r && r.ok ? undefined : 'bad');
      last = null; ctx.refreshBar(); ctx.redraw();
    },
    tap: (tile) => {
      if (!s.bld[srcId]) { ctx.toast($t('linkui.gone'), 'bad'); ctx.endTool(); return null; }
      const b = targetAt(s, tile);
      if (!b || b.id === srcId || !isLinkTarget(b)) { ctx.toast(b && b.id === srcId ? $t('linkui.thatIsTheSource') : $t('linkui.tapATarget')); return null; }
      const prev = linked(b) ? b.link : null;
      const to = prev === srcId ? null : srcId;
      const r = send(b.id, to);
      if (r && r.ok) {
        last = { bId: b.id, prev };
        ctx.toast(to === null ? $t('linkui.unlinked', { name: nameOf(b) }) : $t('linkui.linked', { name: nameOf(b), n: count(), max: cap() }));
      } else ctx.toast($t('linkui.cannot', { why: (r && r.reason) || '' }), 'bad');
      ctx.refreshBar(); ctx.redraw();
      return r;
    },
    strokeStart: () => { t.stroke = { pan: true }; },
    strokeMove: () => {},
    strokeEnd: () => { t.stroke = null; },
    label: () => '',
    hintText: () => (count() >= cap() ? $t('linkui.hintFull', { max: cap() }) : $t('linkui.hint', { name: nameOf(src) })),
    done: () => { const b = s.bld[srcId]; if (b && ctx.select) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => {
      const b0 = s.bld[srcId]; if (!b0) return;
      const z = zv(), k = 1 / view.z;
      const cx = (b0.x + 0.5) * T, cy = (b0.y + 0.5) * T;
      g.save();
      g.lineWidth = 2 * k;
      for (const b of linksOf(s, srcId)) {
        if ((b.z | 0) !== z) continue;
        const x = (b.x + 0.5) * T, y = (b.y + 0.5) * T;
        if ((b0.z | 0) === z) { g.strokeStyle = 'rgba(255,214,140,0.8)'; g.setLineDash([5 * k, 4 * k]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.setLineDash([]); }
        g.fillStyle = 'rgba(120,230,120,0.30)'; g.fillRect(b.x * T, b.y * T, T, T);
        g.strokeStyle = 'rgba(170,255,170,0.95)'; g.strokeRect(b.x * T + 1, b.y * T + 1, T - 2, T - 2);
      }
      if ((b0.z | 0) === z) { g.strokeStyle = 'rgba(255,200,90,1)'; g.lineWidth = 3 * k; g.strokeRect(b0.x * T + 1, b0.y * T + 1, T - 2, T - 2); }
      g.restore();
    },
  });
  ctx.refreshBar(); ctx.hint(); ctx.redraw();
  return t;
}

