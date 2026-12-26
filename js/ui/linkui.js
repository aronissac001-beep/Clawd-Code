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
// v0.10.1 MUI (MECH2 on): the mode dims the map and outlines every part this source can work; startControl(ctx, bId) is
//   the same the other way round: from a gate, pump or bell tap a lever or sensor, pick one of the nearest from the row
//   over the bar, or take 'Build a lever here'. mechSim(name) reads the sim's functions by name (null until they exist).
// t-keys: mech2.side.*
import { TILE, W, idx } from '../game/core/grid.js';
import { structDef } from '../game/core/content.js';
import { COMMAND_NAMES } from '../game/core/commands.js';
import {
  isLever, isPlate, isGate, isLinkableTrap, isRelay, isRodLine, isTimer, isCounter, isWaterClock,
  linksOf, maxLinks, countOf, timerOf, clockWet,
} from '../game/world/mechanisms.js';
import { t as $t } from './strings.js';
// ---- v0.10.1 MUI (link both ways, valid parts outlined) ----
import * as M from '../game/world/mechanisms.js';
import { footprint } from '../game/world/power.js';
import { holdCentre } from '../game/colony/centre.js';
import { PLANE, H, TER_FLOOR } from '../game/core/grid.js';
import { ghost } from '../game/tools/place.js';
import { lockedWhy } from './architect.js';
import { levelText } from '../game/tools/levels.js';

const T = TILE;
const hasCmd = (name) => COMMAND_NAMES.includes(name);
const nameOf = (b) => { const d = b && structDef(b.def); return (d && d.name) || (b ? b.def : ''); };
const linked = (b) => b && b.link !== null && b.link !== undefined;

// ---- v0.10.1 MUI ----
let simTest = null;
/** Tests: stand-ins for the sim's functions ({ mechGraph, sensorState, ... }), or null for the real ones. */
export function setMechSim(o) { simTest = o; }
/** A function (or table) of js/game/world/mechanisms.js by name, or null while the sim has none. */
export const mechSim = (name) => (simTest && simTest[name] !== undefined ? simTest[name] : M[name] !== undefined ? M[name] : null);
/** The MECH2 switch, as the sim reads it. */
export const mech2On = () => { const f = mechSim('mech2On'); return typeof f === 'function' ? !!f() : false; };

/** A mechanism that drives links: a lever, plate, rod line, repeater, water clock or counter. */
export const isLinkSource = (b) => !!b && (!!(mechSim('isSensor') && mechSim('isSensor')(b)) || isLever(b) || isPlate(b) || isRodLine(b) || isTimer(b) || isCounter(b));
/** A part a source may drive: a gate, door, floodgate, bridge, pump, linkable trap, rod line or counter. */
export const isLinkTarget = (b) => !!b && (!!(mech2On() && mechSim('isMechTarget') && mechSim('isMechTarget')(b)) || isGate(b) || isLinkableTrap(b) || isRelay(b));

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
  const m2 = mech2On();
  Object.assign(t, {
    kind: 'link', srcId, name: $t('linkui.linkName', { name: nameOf(src) }), stroke: null, pending: null,
    chips: () => {
      const others = linksOf(s, srcId).filter((b) => (b.z | 0) !== zv()).length;
      return [{ id: 'link-src', icon: mech2On() ? 'mach.wire' : 'gear', label: $t('linkui.nOfLinked', { n: count(), max: cap() }) + (others ? $t('linkui.otherLevels', { n: others }) : ''), on: true,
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
      if (!b || b.id === srcId || !isLinkTarget(b)) { ctx.toast(b && b.id === srcId ? $t('linkui.thatIsTheSource') : mech2On() ? $t('mech2.link.what') : $t('linkui.tapATarget')); return null; }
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
    hintText: () => (m2 && count() < cap() ? $t('mech2.link.hint', { n: count(), max: cap() }) : count() >= cap() ? $t('linkui.hintFull', { max: cap() }) : $t('linkui.hint', { name: nameOf(src) })),
    done: () => { const b = s.bld[srcId]; if (b && ctx.select) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => {
      const b0 = s.bld[srcId]; if (!b0) return;
      if (m2) { drawLinkMode(g, view, s, zv(), b0, s.bld.filter((b) => b && b.id !== srcId && isLinkTarget(b) && (b.link === srcId || !linkRefusal(s, b, src))), linksOf(s, srcId)); return; }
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

// ---- v0.10.1 MUI: from the part to its source ----------------------------------------------------------------------
/** Why source src cannot take target b (null: it can). The sim's own rule when it offers one, else the known ones. */
export function linkRefusal(s, b, src) {
  if (!isLinkTarget(b) || !isLinkSource(src) || b.id === src.id) return 'no';
  const f = mechSim('linkWhy');
  if (typeof f === 'function') return f(s, b, src);
  if (isLever(src) && isLinkableTrap(b) && !isGate(b)) return 'trap';
  if (isCounter(b) && !(isPlate(src) || isRodLine(src))) return 'counter';
  if (isRelay(b)) for (let k = src, n = 0; k && n <= s.bld.length; n++) { if (k.id === b.id) return 'loop'; k = linked(k) ? s.bld[k.link] : null; }
  if (b.link !== src.id && linksOf(s, src.id).length >= maxLinks(s, src)) return 'full';
  return null;
}
/** "Gate", or "West gate" when the hold has more than one: the side of the hold it stands on. */
export function partName(s, b) {
  const name = nameOf(b);
  if (!b || !s.bld.some((o) => o && o !== b && o.def === b.def)) return name;
  const [cx, cy, cz] = holdCentre(s), dx = b.x - cx, dy = b.y - cy;
  const near = Math.max(Math.abs(dx), Math.abs(dy)) < 4;
  const side = near ? 'mid' : ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'][(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
  const full = $t('mech2.side.' + side, { name: name.charAt(0).toLowerCase() + name.slice(1) });
  return (b.z | 0) === (cz | 0) ? full : $t('mech2.side.level', { name: full, z: levelText(b.z | 0) });
}
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) + Math.abs((a.z | 0) - (b.z | 0)) * 6;
/** The sources that could work part b, nearest first: [{ b, d, dz }]. */
export function nearestSources(s, b, max = 6) {
  const out = [];
  for (const o of s.bld) if (o && (o.st === 'done' || o.id === b.link) && isLinkSource(o) && !linkRefusal(s, b, o)) out.push({ b: o, d: Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)), dz: (o.z | 0) - (b.z | 0), k: cheb(o, b) });
  out.sort((p, q) => p.k - q.k || p.b.id - q.b.id);
  return out.slice(0, max);
}

/**
 * The best free tile for a one-tile part beside building b: near it, against a wall, on the hold's side, never in the
 * doorway and never where it would cut a passage. { x, y, z } or null.
 */
export function nearSpot(s, b, defId, reach = 7) {
  const [x0, y0, x1, y1] = footprint(b), z = b.z | 0, base = z * PLANE, c = holdCentre(s);
  const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && TER_FLOOR[s.L.terrain[base + y * W + x]] === 1 && !(s.rt.occ[base + y * W + x] >= 0);
  const RING = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  let best = null, bs = Infinity;
  for (let y = y0 - reach; y <= y1 + reach; y++) for (let x = x0 - reach; x <= x1 + reach; x++) {
    if (!open(x, y)) continue;
    const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1);
    if (dx + dy <= 1) continue;   // the tiles a door opens on to
    // the ring round the tile must stay one piece when it is filled (no passage is cut)
    let turns = 0, walls = 0;
    for (let k = 0; k < 8; k++) {
      const a = open(x + RING[k][0], y + RING[k][1]), n = open(x + RING[(k + 1) % 8][0], y + RING[(k + 1) % 8][1]);
      if (a !== n) turns++;
      if (k % 2 === 0 && !a) walls++;
    }
    if (turns > 2 || walls === 4) continue;
    const g0 = ghost(s, defId, x, y, 0, ctxDeep(s) ? z : null);
    if (!g0.ok) continue;
    const sc = Math.max(dx, dy) * 10 - walls * 3 + Math.hypot(x - c[0], y - c[1]) * 0.6;
    if (sc < bs) { bs = sc; best = { x, y, z }; }
  }
  return best;
}
const ctxDeep = (s) => (s.d || 1) > 1;

/** Dim the map, leave the parts that can be used clear and outlined; the linked ones are solid with a filled corner. */
function drawLinkMode(g, view, s, z, from, valid, on) {
  const k = 1 / view.z, box = (b) => { const [x0, y0, x1, y1] = footprint(b); return [x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T]; };
  const here = valid.filter((b) => (b.z | 0) === z), isOn = new Set(on.map((b) => b.id));
  g.save();
  g.beginPath();
  g.rect(view.x0 - T, view.y0 - T, view.x1 - view.x0 + 2 * T, view.y1 - view.y0 + 2 * T);
  for (const b of [...here, ...((from.z | 0) === z ? [from] : [])]) { const [x, y, w, h0] = box(b); g.rect(x, y, w, h0); }
  g.fillStyle = 'rgba(8, 6, 14, 0.62)'; g.fill('evenodd');
  for (const b of here) {
    const [x, y, w, h0] = box(b), live = isOn.has(b.id);
    g.strokeStyle = 'rgba(10, 8, 16, 0.9)'; g.lineWidth = 5 * k; g.setLineDash([]); g.strokeRect(x, y, w, h0);
    g.strokeStyle = live ? 'rgb(158, 240, 130)' : 'rgb(240, 200, 106)'; g.lineWidth = 2.5 * k; if (!live) g.setLineDash([7 * k, 5 * k]);
    g.strokeRect(x, y, w, h0); g.setLineDash([]);
    if (live) { const r = 6 * k; g.fillStyle = 'rgb(158, 240, 130)'; g.fillRect(x - r / 2, y - r / 2, r * 1.6, r * 1.6); }
  }
  if ((from.z | 0) === z) { const [x, y, w, h0] = box(from); g.strokeStyle = 'rgb(255, 255, 255)'; g.lineWidth = 3.5 * k; g.strokeRect(x - 2 * k, y - 2 * k, w + 4 * k, h0 + 4 * k); }
  g.restore();
}

/** Place a lever by part b and link them: the row's 'Build a lever here'. then(id) runs once it is planned. */
export function leverHere(ctx, b, then = null) {
  const s = ctx.s, d = structDef('lever'), why = d ? lockedWhy(s, d) : 'x';
  if (why) { ctx.toast(`${d ? d.name : ''}: ${why}`, 'bad'); return null; }
  const at = nearSpot(s, b, 'lever');
  if (!at) { ctx.toast($t('mech2.ctl.noSpot'), 'bad'); return null; }
  const cmd = { t: 'place', def: 'lever', x: at.x, y: at.y, rot: 0 };
  if (ctx.deep) cmd.z = at.z;
  return ctx.send(cmd, null, false, (r) => {
    if (!r || !r.ok || r.id === undefined) return;
    ctx.send({ t: 'link', bId: b.id, to: r.id }, null, true, (q) => { if (q && q.ok) ctx.toast($t('mech2.ctl.leverPlanned', { name: nameOf(b).toLowerCase() })); if (then) then(r.id); });
  });
}

/** Control: part bId looks for its source (tap one, take one of the nearest, or build a lever). */
export function startControl(ctx, bId) {
  const s = ctx.s, tg = s.bld[bId];
  if (!isLinkTarget(tg)) return null;
  const t = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!t) return null;
  const zv = () => (ctx.deep && ctx.z ? ctx.z() : 0);
  const word = partName;
  let undo = null;
  const refresh = () => { ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const pick = (src) => {
    const prev = linked(tg) ? tg.link : null, to = prev === src.id ? null : src.id;
    return ctx.send({ t: 'link', bId, to }, null, true, (r) => {
      if (r && r.ok) { undo = [{ t: 'link', bId, to: prev }]; ctx.toast(to === null ? $t('linkui.unlinked', { name: nameOf(tg) }) : $t('mech2.ctl.linked', { name: nameOf(tg), src: word(s, src) })); }
      else ctx.toast($t('linkui.cannot', { why: (r && r.reason) || '' }), 'bad');
      refresh();
    });
  };
  Object.assign(t, {
    kind: 'link', tgtId: bId, name: nameOf(tg), stroke: null, pending: null,
    row: () => {
      const cur = s.bld[bId] && linked(tg) ? tg.link : -1, near = nearestSources(s, tg, 5), have = near.some((o) => o.b.id === cur);
      const list = have || !s.bld[cur] ? near : [{ b: s.bld[cur], d: 0, dz: 0 }, ...near];
      const lock = structDef('lever') ? lockedWhy(s, structDef('lever')) : 'x';
      return [...list.map((o) => ({ id: 'src-' + o.b.id, icon: o.b.id === cur ? 'check' : isLever(o.b) ? 'mach.lever' : 'gear', on: o.b.id === cur, label: $t(o.dz ? 'mech2.ctl.srcLevel' : 'mech2.ctl.src', { name: word(s, o.b), n: o.d, z: o.dz > 0 ? '+' + o.dz : o.dz }), act: () => pick(o.b) })),
        ...(lock && list.length ? [] : [{ id: 'newlever', icon: lock ? 'lock' : 'plus', label: $t('mech2.ctl.newLever'), wide: true, act: () => leverHere(ctx, tg, (id) => { undo = [{ t: 'link', bId, to: null }, { t: 'deconstruct', ids: [id] }]; refresh(); }) }])];
    },
    chips: () => [{ id: 'link-tgt', icon: 'gate', label: linked(tg) && s.bld[tg.link] ? $t('mech2.ctl.by', { src: word(s, s.bld[tg.link]) }) : $t('mech2.ctl.free'), on: linked(tg),
      act: () => { if (ctx.deep && ctx.setLevel) ctx.setLevel(tg.z | 0); ctx.centerOn((tg.x + 0.5) * T, (tg.y + 0.5) * T); } }],
    canUndo: () => !!undo,
    doUndo: () => { if (!undo) return; for (const c of undo) ctx.send(c, null, true); undo = null; ctx.toast($t('linkui.undone')); refresh(); },
    tap: (tile) => {
      if (!s.bld[bId]) { ctx.toast($t('linkui.gone'), 'bad'); ctx.endTool(); return null; }
      const b = targetAt(s, tile);
      if (!b || b.id === bId || !isLinkSource(b)) { ctx.toast($t('mech2.ctl.tapSource')); return null; }
      return pick(b);
    },
    strokeStart: () => { t.stroke = { pan: true }; }, strokeMove: () => {}, strokeEnd: () => { t.stroke = null; }, label: () => '',
    hintText: () => $t('mech2.ctl.hint'),
    done: () => { const b = s.bld[bId]; if (b && ctx.select) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => { if (s.bld[bId]) drawLinkMode(g, view, s, zv(), tg, s.bld.filter((b) => b && (b.st === 'done' || b.id === tg.link) && isLinkSource(b) && !linkRefusal(s, tg, b)), linked(tg) && s.bld[tg.link] ? [s.bld[tg.link]] : []); },
  });
  refresh();
  return t;
}
