// v0.9 GOL: the hold's goals (owner GOL; only while GOALS2 is on). "Hold / Goals" (pushed from the Hold overview): every
// goal by tier with its icon, a plain description, a progress bar with the count (or the day it was reached) and a Pin
// button (44 pt; at most GOALS2.pinCap pinned, sent as the gol2 command). goalChip: the first pinned goal's small chip in
// the top bar (icon and count; a tap opens the Goals sheet), hidden while the threat chip needs the room in portrait; it
// also shows a toast when a goal is reached. Reads js/game/colony/goals.js; words gol2.* (js/ui/strings-en.js).
// t-keys: gol2.tier.* gol2.pinAria gol2.unpinAria
import { h, onTap, icon } from './kit.js';
import { secHead } from './widgets.js';
import { t as $t } from './strings.js';
import { goals2On, goalsView, pinnedChip, goalsRec, goalRow } from '../game/colony/goals.js';
import { GOALS, GOALS2 } from '../data/goals.js';
import { goalIcon } from '../engine/art/goals.js';

/** The Hold overview's line text, or null while GOALS2 is off. */
export function goalsLine(s) {
  if (!goals2On() || !s || !s.colony) return null;
  const r = goalsRec(s);
  return $t('gol2.ov', { n: r ? r.done.length : 0, m: GOALS.length });
}

function goalRowEl(ctx, r, pins) {
  const reached = r.day >= 0;
  const pct = r.n > 0 ? Math.min(100, Math.floor((r.have * 100) / r.n)) : 100;
  const meter = reached
    ? h('span.ec-gol2-when', { text: $t('gol2.reached', { day: r.day + 1 }) })
    : h('span.ec-gol2-meter', { role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(r.n), 'aria-valuenow': String(r.have), 'aria-label': $t('gol2.progress', { have: r.have, n: r.n }) },
      h('span.ec-gol2-bar', null, h('i', { style: { width: pct + '%' } })), h('b.ec-gol2-num', { text: $t('gol2.progress', { have: short(r.have), n: short(r.n) }) }));
  const body = h('span.ec-gol2-t', null, h('span.ec-gol2-n', { text: r.name }), h('span.ec-gol2-d', { text: r.text }), meter);
  let pin = null;
  if (!reached) {
    const can = r.pinned || pins < GOALS2.pinCap;
    pin = h('button.ec-gol2-pin' + (r.pinned ? '.on' : ''), { type: 'button', 'data-act': 'gol2-pin-' + r.id, 'aria-pressed': r.pinned ? 'true' : 'false',
      'aria-label': $t(r.pinned ? 'gol2.unpinAria' : 'gol2.pinAria', { name: r.name }), disabled: can ? null : true },
    h('span', { html: icon('banner'), 'aria-hidden': 'true' }), h('span.ec-gol2-pl', { text: r.pinned ? $t('gol2.unpin') : $t('gol2.pin') }));
    onTap(pin, () => {
      const res = ctx.send({ t: 'gol2', op: r.pinned ? 'unpin' : 'pin', id: r.id }, r.pinned ? null : $t('gol2.pinToast', { name: r.name }));
      if (res && res.ok && ctx.refreshSheet) ctx.refreshSheet();
    });
  }
  return h('div.ec-gol2-row' + (reached ? '.done' : ''), { 'data-row': 'gol2-' + r.id }, h('span.ec-gol2-ic', null, goalIcon(r.icon, 40, reached)), body, pin);
}
const short = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : String(n));

/** The Goals screen into el. */
export function goalsPane(el, ctx) {
  const s = ctx.s;
  if (!goals2On() || !s) { el.append(h('p.ec-note', { text: $t('gol2.off') })); return; }
  let rows = [];
  try { rows = goalsView(s, true); } catch (_) { rows = []; }
  const done = rows.filter((r) => r.day >= 0).length, pins = rows.filter((r) => r.pinned).length;
  el.append(h('p.ec-note.ec-gol2-intro', { text: $t('gol2.intro', { cap: GOALS2.pinCap }) }));
  el.append(h('p.ec-gol2-sum', { text: $t('gol2.ov', { n: done, m: rows.length }) }));
  const pinned = rows.filter((r) => r.pinned);
  if (pinned.length) {
    el.append(secHead('banner', $t('gol2.pinned'), { count: pinned.length }));
    for (const r of pinned) el.append(goalRowEl(ctx, r, pins));
  }
  for (const tier of [1, 2, 3]) {
    const list = rows.filter((r) => r.tier === tier && !r.pinned);
    if (!list.length) continue;
    // reached goals last, so what is still ahead reads first
    list.sort((a, b) => (a.day >= 0 ? 1 : 0) - (b.day >= 0 ? 1 : 0));
    el.append(secHead('trophy', $t('gol2.tier.' + tier), { count: list.filter((r) => r.day >= 0).length }));
    for (const r of list) el.append(goalRowEl(ctx, r, pins));
  }
}
/** "Hold / Goals" (pushed from the Hold sheet; opened on its own from the chip). */
export function openGoals(ctx, push = true) {
  ctx.openSheet($t('gol2.title'), (el) => goalsPane(el, ctx), { push });
}

/**
 * The top bar chip. getCtx(): the shell ctx; crowded(): true while the bar has no room for it; say(text): a toast.
 * Returns { el, render() }; it re-renders itself every second while on the page (UI only, never the sim).
 */
const roomKey = () => (typeof innerWidth === 'number' ? innerWidth : 0);
/** Does the chip overlap another item of the bar, or push the bar past its width? */
function overlapsSibling(el) {
  const p = el.parentElement;
  if (!p || typeof el.getBoundingClientRect !== 'function') return false;
  const r = el.getBoundingClientRect();
  if (!(r.width > 0)) return false;
  if (p.scrollWidth > p.clientWidth + 1) return true;
  const hit = (q) => { if (!q || q === el || q.hidden) return false; const b = q.getBoundingClientRect(); return b.width > 0 && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom && b.bottom > r.top; };
  for (const q of p.parentElement ? p.parentElement.querySelectorAll('.ec-clock, .ec-chip, button') : []) if (hit(q) && !el.contains(q)) return true;
  return false;
}
export function goalChip(getCtx, crowded = () => false, say = null) {
  const el = h('button.ec-chip.ec-gol2-chip', { type: 'button', 'data-act': 'gol2-chip', hidden: true });
  let last = '', seen = -1, timer = null, was = false, noRoomAt = null;
  onTap(el, () => { const ctx = getCtx(); if (ctx) openGoals(ctx, false); });
  function render() {
    const ctx = getCtx(), s = ctx && ctx.s;
    if (!s || !goals2On()) { el.hidden = true; return; }
    const r = goalsRec(s);
    const n = r ? r.done.length : 0;
    if (seen >= 0 && n > seen && say && r) { const g = goalRow(r.done[n - 1][0]); if (g) say($t('gol2.reachedToast', { name: g.name })); }
    seen = n;
    let v = null;
    try { v = pinnedChip(s); } catch (_) { v = null; }
    if (!v || crowded() || (noRoomAt !== null && noRoomAt === roomKey())) { el.hidden = true; return; }
    el.hidden = false;
    const key = `${v.id}:${v.have}/${v.n}`;
    if (key !== last) {
      last = key;
      el.replaceChildren(h('span.ec-gol2-cic', null, goalIcon(v.icon, 20, false)), h('span.ec-chip-t', { text: `${short(v.have)}/${short(v.n)}` }));
      el.setAttribute('aria-label', $t('gol2.chipAria', { name: v.name, have: v.have, n: v.n }));
    }
    // v0.9.4 W9-SHIP polish: a narrow top bar (a phone held upright) has no room for the chip beside the clock and the
    // food chip: it would cover the time. Hide it while the screen keeps that width.
    if (overlapsSibling(el)) { noRoomAt = roomKey(); el.hidden = true; }
    else noRoomAt = null;
  }
  if (typeof setInterval !== 'undefined') {
    timer = setInterval(() => {
      if (el.isConnected) { was = true; render(); } else if (was) { clearInterval(timer); timer = null; }
    }, 1000);
  }
  return { el, render };
}
