// v0.9.7 UX (UX2): explain-as-you-go (owner request: make the game easier to understand quickly and to manipulate).
//   ux2On() / setUx2(on)    the switch (flags.js UX2; tests and the debug URL ?ux2=1 force it on)
//   explainLine(kind)       one plain line on how an overlay or a system works ('temp', 'water', 'air' ...)
//   Hints: the first time the hold meets cold, smoke, a flood or a stuck bill, a short card explains it in one or two
//     plain sentences with a button to the fix. Each hint shows once (ever, on this device) and never repeats; Settings >
//     Hints turns them off. The memory is a localStorage set ('ec2.ux2.hints'), UI only: never in the save or the hash.
//       dueHint(s)             -> null | { id, tile }   the first unseen hint whose condition holds now
//       hintsOn() / setHintsOn(on), hintSeen(id), markHint(id), resetHints()
//       mountExplain(root, ctx, hooks) -> { el, check(), show(id, tile), hide(), destroy() }
//       hintsRow(o)            the Settings switch row (settingsui.js adds it to Play while UX2 is on)
//   Labels: long-press any icon-only button for its name (mountLabels(root, toast)).
// UI only: every function here reads the colony; none writes it.
// t-keys: ux2.ex.* ux2.hint.*

import * as FLAGS from '../game/core/flags.js';
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { W, PLANE, TILE } from '../game/core/grid.js';
import { coldPeople } from '../game/people/needjobs.js';
import { roomAirInfo } from '../game/world/atmos2.js';
import { floodWarning } from '../game/world/fluids2.js';
import { holdFloodVoxel } from './fluids2text.js';
import { billWhy, holdWaits } from './why.js';
import { oreNeedNow, prospectAt, mineAll, oreTitle, knownOf as oreDeposit, READ_MS } from './ores.js';   // v0.9.8 ORE
import { levelText } from '../game/tools/levels.js';
import { openSubjectSheet } from './sheet.js';

// ---- the switch ------------------------------------------------------------------------------------------------------
let DEBUG = null;
/** Tests and ?ux2=1: force on (true) or off (false); null follows the flag. */
export function setUx2(on) { DEBUG = on === null || on === undefined ? null : !!on; }
export const ux2On = () => (DEBUG === null ? FLAGS.UX2 === true : DEBUG);
try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('ux2') === '1') DEBUG = true; } catch (_) { /* no URL */ }

/** One plain line on how a thing works. */
export const explainLine = (kind) => t('ux2.ex.' + kind);

// ---- the hint memory (localStorage, UI only) -------------------------------------------------------------------------
export const HINTS = Object.freeze(['cold', 'smoke', 'flood', 'ore', 'bill']);   // v0.9.8: 'ore' (where to find the ore work waits for)
const KEY = 'ec2.ux2.hints';
let mem = null;   // { seen: [], off: bool }
function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; }
}
function load() {
  if (mem) return mem;
  mem = { seen: [], off: false };
  try { const ls = store(); const v = ls ? JSON.parse(ls.getItem(KEY) || 'null') : null; if (v && Array.isArray(v.seen)) mem = { seen: v.seen.filter((x) => typeof x === 'string'), off: !!v.off }; } catch (_) { /* fresh */ }
  return mem;
}
function save() { try { const ls = store(); if (ls) ls.setItem(KEY, JSON.stringify(load())); } catch (_) { /* private mode: this session only */ } }
export const hintsOn = () => !load().off;
export function setHintsOn(on) { load().off = !on; save(); }
export const hintSeen = (id) => load().seen.includes(id);
export function markHint(id) { const m = load(); if (!m.seen.includes(id)) { m.seen.push(id); save(); } }
/** v0.9.7: a hint put away before it was read (something opened over it) can show again. */
export function unmarkHint(id) { const m = load(), k = m.seen.indexOf(id); if (k >= 0) { m.seen.splice(k, 1); save(); } }
/** Tests: forget every hint seen and turn hints back on. */
export function resetHints() { mem = { seen: [], off: false }; save(); }

// ---- the conditions ------------------------------------------------------------------------------------------------
const colTile = (c) => ((c.z | 0) * PLANE) + Math.floor(c.y / TILE) * W + Math.floor(c.x / TILE);
const alive = (s) => s.col.filter((c) => c && !(c.hp && (c.hp.dead || c.hp.down === 'dead')));

/** Someone is cold now: { tile } or null. */
export function coldNow(s) {
  let list = [];
  try { list = coldPeople(s); } catch (_) { list = []; }
  const e = list.find((x) => x.reason !== 'warming');
  if (!e) return null;
  const c = s.col.find((x) => x.id === e.id);
  return { tile: c ? colTile(c) : -1, room: e.room | 0 };
}
/** Someone is in a smoky room now (the ATMOS2 room air). */
export function smokeNow(s) {
  const seen = new Set();
  for (const c of alive(s)) {
    const i = colTile(c), id = s.rt.room ? s.rt.room[i] | 0 : 0;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    let a = null;
    try { a = roomAirInfo(s, id); } catch (_) { a = null; }
    if (a && a.level !== 'clear') return { tile: i, room: id, fix: a.reason };
  }
  return null;
}
/** A flood: the FLUIDS2 warning (the worst flood, where its water comes in). */
export function floodNow(s) {
  let w = null;
  try { w = floodWarning(s); } catch (_) { w = null; }
  if (!w || !w.tile) return null;
  let i = -1;
  try { i = holdFloodVoxel(s); } catch (_) { i = -1; }
  if (i < 0) return null;   // v0.9.9: water only at the river's edge, away from the hold, needs no card
  const [x, y, z] = w.tile;
  return { tile: z * PLANE + y * W + x };
}
/** A bill that cannot start: { tile, bld } or null. */
export function billNow(s) {
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !Array.isArray(b.bills) || !b.bills.length) continue;
    for (const bl of b.bills) {
      let why = null;
      try { why = billWhy(s, b, bl); } catch (_) { why = null; }
      if (why) return { tile: (b.z | 0) * PLANE + b.y * W + b.x, bld: b.id, why: why.text };
    }
  }
  return null;
}
/** v0.9.8 ORE: work waits for an ore the hold has none of and has not marked: { tile, ore, z, known, msg } or null. */
export function oreNow(s) {
  let rows = [];
  try { rows = holdWaits(s, 30); } catch (_) { rows = []; }
  const n = oreNeedNow(s, rows);
  if (!n) return null;
  const b = n.row && n.row.b;
  return { tile: b ? (b.z | 0) * PLANE + b.y * W + b.x : -1, ore: n.name, z: n.plan.z, known: !!n.plan.known,
    title: t('ore.need.title', { name: oreTitle(n.name).toLowerCase() }), msg: (n.row && n.row.text ? n.row.title + ': ' : '') + n.plan.text };
}
/** The brazier hint is for a hold with no fire indoors, built or planned. */
const coldFirst = (s) => (s.bld.some((b) => b && (b.def === 'brazier' || b.def === 'hearthfire')) ? null : coldNow(s));
const COND = { cold: coldFirst, smoke: smokeNow, flood: floodNow, ore: oreNow, bill: billNow };

/** The first unseen hint whose condition holds now (null when hints are off or none is due). */
export function dueHint(s) {
  if (!hintsOn()) return null;
  for (const id of HINTS) {
    if (hintSeen(id)) continue;
    const hit = COND[id](s);
    if (hit) return { id, ...hit };
  }
  return null;
}

/** The fix button of a hint: [label, fn(ctx, hit)]. */
const FIX = {
  cold: [() => t('ux2.hint.cold.fix'), (ctx, hit) => { if (ctx.overlays) ctx.overlays.set('heat'); goTile(ctx, hit.tile); ctx.startTool({ kind: 'place', def: 'brazier' }); }],
  smoke: [() => t('ux2.hint.smoke.fix'), (ctx, hit) => { goTile(ctx, hit.tile); ctx.startTool({ kind: 'place', def: 'chimney' }); }],
  // v0.9.7 W10-SHIP: the flood hint opens the Water overlay at the breach and the Drain order
  flood: [() => t('ux2.hint.flood.fix'), (ctx, hit) => { if (ctx.overlays) ctx.overlays.set('water'); goTile(ctx, hit.tile); ctx.startTool({ kind: 'drain2' }); }],
  // v0.9.8 ORE: a known deposit: go there and mark it to mine; else go to the level where it usually lies and prospect
  ore: [(hit) => (hit && hit.known ? t('ore.need.fixKnown', { lv: levelText(hit.z) }) : hit && hit.z !== undefined ? t('ore.need.fix', { lv: levelText(hit.z) }) : t('ux2.hint.ore.fix')), (ctx, hit) => {
    if (hit.known) { const dep = oreDeposit(ctx.s, hit.ore); if (dep) { mineAll(ctx, dep); const lv = dep.levels.slice().sort((a, b) => a.d - b.d)[0]; goTile(ctx, lv.tiles[0]); return; } }
    prospectAt(ctx, hit.z);
  }],
  bill: [() => t('ux2.hint.bill.fix'), (ctx, hit) => { const b = ctx.s.bld[hit.bld]; if (b) { goTile(ctx, hit.tile); openSubjectSheet(ctx, { kind: 'building', id: b.id, x: b.x, y: b.y, tile: hit.tile }); } }],
};
function goTile(ctx, i) {
  if (!(i >= 0)) return;
  const z = (i / PLANE) | 0, p = i - z * PLANE;
  if (ctx.deep && ctx.setLevel) ctx.setLevel(z);
  if (ctx.centerOn) ctx.centerOn(((p % W) + 0.5) * TILE, (((p / W) | 0) + 0.5) * TILE);
}

// ---- the hint card -----------------------------------------------------------------------------------------------
/** v0.12.2: seconds on the screen (check() runs once a second, not while the app is away) after which a hint leaves by itself. */
const UP_S = 25;
/**
 * Mount the hint card. hooks: { busy() (a sheet, tool or panel is open: wait) }. check() runs once a second (the shell's
 * uiSecond); the conditions are looked at every 4th call.
 */
export function mountExplain(root, ctx, hooks = {}) {
  const el = h('div.ec-ux2-hint', { hidden: true, role: 'status', 'aria-live': 'polite' });
  root.append(el);
  let n = 0, cur = null, at = 0, up = 0;
  function hide() { el.hidden = true; cur = null; }
  function show(id, hit = {}) {
    cur = { id, ...hit }; at = Date.now(); up = 0;
    markHint(id);   // shown once: never again, even if closed without reading
    const [lab, fn] = FIX[id];
    const fix = h('button.ec-ux2-hint-fix', { type: 'button', 'data-act': 'hint-fix', text: lab(hit) });
    const x = h('button.ec-ux2-hint-x', { type: 'button', 'data-act': 'hint-x', 'aria-label': t('ux2.hint.close'), html: icon('x') });
    onTap(fix, () => { const c = cur; hide(); fn(ctx, c || hit); });
    onTap(x, hide);
    el.replaceChildren(h('div.ec-ux2-hint-body', null, h('b', { text: hit.title || t('ux2.hint.' + id + '.title') }), h('p', { text: hit.msg || t('ux2.hint.' + id + '.text') }), fix), x);
    el.dataset.hint = id;
    el.hidden = false;
  }
  const api = {
    el, show, hide, current: () => (cur ? cur.id : null),
    check() {
      if (!ux2On() || !hintsOn()) return null;
      // v0.9.7 W10-SHIP: a panel, sheet or tool opened over a hint: put it away, to show again later when it was too short to read
      if (cur) { if (hooks.busy && hooks.busy()) { if (Date.now() - at < READ_MS) unmarkHint(cur.id); hide(); } else if (++up > UP_S) hide(); return null; }
      if (n++ % 4) return null;
      if (hooks.busy && hooks.busy()) return null;
      const d = dueHint(ctx.s);
      if (d) show(d.id, d);
      return d;
    },
    destroy() { el.remove(); },
  };
  return api;
}

/** Settings > Play > Hints (a switch row like settingsui.js's own; the value lives here, not in the save settings). */
export function hintsRow() {
  let on = hintsOn();
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': 'set-ux2hints' },
    h('span.ec-row-n', null, t('ux2.set.hints'), h('span.ec-row-help', { text: t('ux2.set.hintsHelp') })),
    h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => { on = !on; setHintsOn(on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  return b;
}

// ---- long-press labels ---------------------------------------------------------------------------------------------
// buttons that already do something on a long-press keep it (the rail portraits, alerts, the stock chip, Orders, Mark)
// v0.9.7 W10-SHIP: the speed button (hold for the fan) and the level arrows and chip (hold to jump, hold for the menu)
// keep their own long-press too
const OWN_LP = '.ec-rail button, .ec-alerts button, [data-act="stock"], [data-act="tab-orders"], [data-act="tab-mark"], [data-act="overlay"], [data-act="speed"], .ec-fan-btn, [data-act="level-up"], [data-act="level-down"], [data-act="level-chip"]';
/** The name of an icon-only button, or '' (a button that shows its own words needs no label). */
export function labelOf(b) {
  if (!b || b.tagName !== 'BUTTON') return '';
  const words = (b.textContent || '').trim();
  const lab = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
  if (!lab || (words.length > 1 && lab.toLowerCase().startsWith(words.toLowerCase()))) return '';
  return lab;
}
/** Long-press (550 ms) an icon-only button: its name as a toast; the tap that ends the press does nothing. */
export function mountLabels(root, toast) {
  let timer = 0, at = null, fired = null;
  const cancel = () => { clearTimeout(timer); timer = 0; at = null; };
  const down = (e) => {
    if (!ux2On()) return;
    const b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!b || !root.contains(b) || b.closest(OWN_LP)) return;
    const lab = labelOf(b);
    if (!lab) return;
    cancel();
    at = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => { timer = 0; fired = b; b.classList.remove('pressed'); toast(lab); }, 550);
  };
  const move = (e) => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 12) cancel(); };
  const up = (e) => {
    cancel();
    if (fired) { const b = fired; fired = null; if (b.contains(e.target)) { e.stopPropagation(); b.classList.remove('pressed'); } }
  };
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', cancel, true);
  return { destroy() { cancel(); document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', cancel, true); } };
}
