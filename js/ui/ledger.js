// The Dawn Ledger and Next steps (owner I; doc 10.10; counters K's colony/ledger.js, rules G's
// js/data/advice.js). One card at the top of the world view:
//   - at 06:00 each game day it appears toast-sized ("Dawn, day 5: 40 tiles mined, 3 built"), tap to
//     expand; on every resume (Continue, or coming back to the tab) it appears expanded, and the shell
//     pauses the game (2.2, D4);
//   - expanded: the day's counts (built, crafted, meals, mined, hauled, raids, lost), the open alerts,
//     and, once the coach has ended, Next steps: the top 3 advice rules by score whose `when` holds and
//     that were not dismissed in the last cooldownD game days (default 2), each with a Go button.
// UI only: it reads the state; dismissals are per colony in localStorage ('ec2.advice.<id>', game ticks).
import { fuelSpec } from '../game/world/fuel.js';   // v0.8 LIT
import { h, onTap, icon, clear } from './kit.js';
import { all, def } from '../game/core/content.js';
import { dayOf, TICKS_PER_DAY, TICKS_PER_HOUR } from '../game/core/time.js';
import { dawnLedger, RESET_TICK } from '../game/colony/ledger.js';
import { t } from './strings.js';
import { W, PLANE, TILE } from '../game/core/grid.js';
import { bedAt, camp, nearRock, nearTrees } from './guide.js';
import { tierStep, runGo } from './techtree.js';
import { frameWhy, onItsWay, cutOff, peopleComps, needName } from './why.js';
import { chipView } from './threatui.js';
import { knownOf } from './ores.js';
import { lockedWhy } from '../game/colony/research.js';

const ROW_ICON = { mined: 'pick', built: 'hammer', crafted: 'saw', hauled: 'crate', meals: 'food', raidsRepelled: 'shield', deaths: 'skull', kills: 'sword' };
/** The known coal nearest the camp, or -1. */
const coalAt = (s) => {
  const c = knownOf(s, 'coal'), l = c && c.levels.reduce((a, b) => (b.d < a.d ? b : a)), o = camp(s) % PLANE;
  const far = (i) => Math.abs(i % W - o % W) + Math.abs(((i % PLANE) / W | 0) - (o / W | 0));
  return l ? l.tiles.reduce((a, b) => (far(b) < far(a) ? b : a)) : -1;
};
/** Where each rule's Go button leads (a tool where one fits better than the data's panel). */
const GO = {
  campfire: { tool: { kind: 'place', def: 'campfire' } },
  beds: (s) => (bedAt(s) >= 0 ? { tool: { kind: 'place', def: 'bed' }, at: bedAt } : { tool: { kind: 'stamp', stamp: 'bedroom' } }),
  wood_low: { tool: { kind: 'rect', id: 'chop' }, at: nearTrees },
  dig_down: { tool: { kind: 'vert', id: 'stairs' } },
  dark_tunnels: { tool: { kind: 'place', def: 'sconce' } },
  iron_bloomery: { tool: { kind: 'place', def: 'bloomery' } },
  ingots_forge: { tool: { kind: 'place', def: 'forge' } },
  horde_braziers: { tool: { kind: 'place', def: 'brazier' } },
  hearth_fuel: (s) => (s.items.some((it) => it && !it.f && it.k === 'wood') ? { fire: true } : { tool: { kind: 'rect', id: 'chop' }, at: nearTrees }),   // the fire lowest on fuel; with no wood, trees
  idle_hands: { tool: { kind: 'rect', id: 'mine' }, at: nearRock },
  smelt_fuel: (s) => (coalAt(s) >= 0 ? { tool: { kind: 'rect', id: 'mine' }, at: coalAt } : { tool: { kind: 'place', def: 'charkiln' } }),
  downed: { colony: t('ledger.people') },
  // Stage 2 rules whose data names a bare tool: the zone each one means
  first_stockpile: { tool: { kind: 'zone', op: 'new', type: 'stockpile', preset: 'all' } },
  food_grow: { tool: { kind: 'zone', op: 'new', type: 'grow' } },
  grow_more: { tool: { kind: 'zone', op: 'new', type: 'grow' } },
  pen_animals: { tool: { kind: 'zone', op: 'new', type: 'pen' } },
  stockpile_more: { tool: { kind: 'zone', op: 'new', type: 'stockpile', preset: 'all' } },
  stone_clear: { tool: { kind: 'zone', op: 'new', type: 'dump', preset: 'dump' } },
  sow_grain: { tool: { kind: 'zone', op: 'new', type: 'grow', crop: 'grain' } },
};
/** A data `go` (G's advice: { tool: 'place', def } or { tool: 'zone' }, { panel }) as a tool spec or a target. */
function normGo(g) {
  if (!g) return {};
  if (typeof g.tool === 'string') {
    if (g.tool === 'place') return { tool: { kind: 'place', def: g.def } };
    if (g.tool === 'zone') return { tool: { kind: 'zone', op: 'new', type: g.type || 'stockpile', preset: g.preset || 'all' } };
    return { tool: { kind: g.tool, ...(g.def ? { def: g.def } : {}) } };
  }
  return g;
}

const KEY = (s) => 'ec2.advice.' + (s.id || 'colony');
function loadDismissed(s) { try { const v = JSON.parse(localStorage.getItem(KEY(s)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }
function saveDismissed(s, v) { try { localStorage.setItem(KEY(s), JSON.stringify(v)); } catch (_) { /* private mode */ } }

/** The top `n` advice rules now: [{ id, text, score, go }] (pure reads; a throwing rule is skipped). */
export function nextSteps(s, dismissed = {}, n = 3) {
  const out = [];
  for (const r of all('advice')) {
    if (r.id === 'horde_braziers' && !chipView(s)) continue;   // nobody has seen them yet
    const cd = (r.cooldownD === undefined ? 2 : r.cooldownD) * TICKS_PER_DAY;
    if (dismissed[r.id] !== undefined && s.tick - dismissed[r.id] < cd) continue;
    let ok = false, sc = 0;
    try { ok = !!r.when(s); sc = ok ? +r.score(s) || 0 : 0; } catch (_) { ok = false; }
    if (!ok || (r.id === 'smelt_fuel' && (knownOf(s, 'coal') || {}).marked)) continue;
    const go = (typeof GO[r.id] === 'function' ? GO[r.id](s) : GO[r.id]) || r.go || null, { tool } = normGo(go);
    if (tool && tool.kind === 'place' && lockedWhy(s, def('structure', tool.def))) continue;   // not learned yet: nothing to tap
    out.push({ id: r.id, text: r.text, score: sc, go });
  }
  if (dismissed.waits === undefined || s.tick - dismissed.waits >= 2 * TICKS_PER_DAY) {   // a plan nobody can get to, or one that waits for what the hold lacks (wood has a step of its own)
    const plans = s.bld.filter((b) => b && (b.st === 'bp' || b.st === 'frame')), comps = plans.length ? peopleComps(s) : null, cut = plans.find((b) => cutOff(s, b, comps));
    const b = cut || plans.find((p) => { const w = frameWhy(s, p); return w && w.f.k !== 'wood' && !onItsWay(s, w.f); }), w = b && !cut ? frameWhy(s, b) : null;
    if (b) out.push({ id: 'waits', text: w ? t('ledger.waits', { what: def('structure', b.def).name, n: w.n, need: needName(w.f, w.n) }) : t('ledger.cutOff', { what: def('structure', b.def).name }), score: w ? 62 : 73, go: { building: b.id } });
  }
  { let w = null; try { w = tierStep(s); } catch (_) { w = null; }   // one thing left for the next rank
    if (w) { out.push({ id: 'tier', text: w.text, score: 63, go: w }); const k = out.findIndex((x) => x.id === 'hearth_upgrade'); if (k >= 0) out.splice(k, 1); } }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return out.slice(0, n);
}

/** Do a step: arm its tool (where it is best used), or go to what it is about. */
export function runStep(ctx, step) {
  const s = ctx.s, g = normGo(step.go), at = g.at || (g.tool ? camp : null);
  if (at) { const i = at(s); if (i >= 0) { if (ctx.setLevel && (s.d || 1) > 1) ctx.setLevel((i / PLANE) | 0); ctx.centerOn((i % W + 0.5) * TILE, (((i % PLANE) / W | 0) + 0.5) * TILE); } }
  if (g.tool) ctx.startTool(g.tool);
  else if (g.fire) {
    // the finished fuelled fire lowest on fuel; with none, the chop tool (wood feeds them)
    let b = null;
    for (const x of s.bld) { const xd = x && x.st === 'done' ? def('structure', x.def) : null; if (xd && xd.light && fuelSpec(x) && (!b || (x.fuel | 0) < (b.fuel | 0))) b = x; }
    if (b) { if (ctx.setLevel && (s.d || 1) > 1) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 1) * 32, (b.y + 1) * 32); ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }); }
    else ctx.startTool({ kind: 'rect', id: 'chop' });
  }
  else if (step.id === 'tier' || g.building !== undefined) runGo(ctx, g);
  else if (g.colony) ctx.openColony(g.colony);
  else if (g.panel === 'work') ctx.openColony(t('ledger.work'));
  else if (g.panel === 'build' || g.panel === 'orders' || g.panel === 'zones') ctx.openPanel(g.panel);
  else if (g.panel === 'research') ctx.openColony(t('ledger.research'));
  else if (g.panel) ctx.openColony(t('ledger.hold'));
}
/** The steps the player has not put off. */
export const stepsNow = (s, n = 3) => nextSteps(s, loadDismissed(s), n);

/** The ledger lines: [[icon, text]] from dawnLedger(s) (the day that ended at the last 06:00). */
export function ledgerLines(s) {
  const d = dawnLedger(s);
  if (!d) return [];
  return d.rows.map(([k, label, n]) => [ROW_ICON[k] || 'check', `${label}: ${n}`]);
}

/**
 * Mount the card. ctx: the shell context (s, openPanel, startTool, select, centerOn, openColony,
 * toast); opts.coachDone() says whether the coach has ended (Next steps show only after it);
 * opts.alerts() the open alerts; opts.busy() whether another card or something the player opened is up (the card waits); opts.playing(). Returns { el, showDawn(), showResume(), check(), hide(), open }.
 */
export function mountLedger(root, ctx, opts) {
  const s = ctx.s;
  const el = h('aside.ec-ledger', { hidden: true, 'aria-label': t('ledger.dawnLedger'), 'data-act': 'ledger' });
  root.append(el);
  let dismissed = loadDismissed(s);
  let mode = null;            // null | 'small' | 'full'
  let lastSince = s.colony.ledger ? s.colony.ledger.since : null;
  let due = null;             // the mode of a card that waits for a free map
  let smallAt = -1;           // tick the dawn chip appeared (it folds away 3 game hours later)
  const api = {
    el,
    get open() { return mode; },
    showDawn() { if (due !== 'full' && mode !== 'full') due = 'small'; smallAt = s.tick; flush(); },
    showResume() { if (dawnLedger(s)) { due = 'full'; flush(); } },   // before the first dawn there is nothing to tell
    hide() { mode = null; due = null; el.hidden = true; document.body.classList.remove('has-ledger'); },
    /** Once a second: a new dawn roll of the counters (at 06:00, never the lazy first use of the record) shows the small card. */
    check() {
      const since = s.colony.ledger ? s.colony.ledger.since : null;
      if (since !== lastSince) { lastSince = since; if (since !== null && since > RESET_TICK && since % TICKS_PER_DAY === RESET_TICK) api.showDawn(); }
      // the dawn chip is toast-sized news: unread by mid-morning, it folds away (play-test: it sat over the night's raid)
      else if ((mode === 'small' || due === 'small') && s.tick - smallAt > 3 * TICKS_PER_HOUR) api.hide();
      else if (due === 'full' && opts.playing && opts.playing()) due = null;   // the player played on without it
      else flush();
    },
    refresh() { if (mode) render(); },
  };
  function flush() { if (due && !(opts.busy && opts.busy())) { mode = due; due = null; render(); } }
  function go(step) { api.hide(); runStep(ctx, step); }
  function render() {
    clear(el);
    el.hidden = !mode;
    document.body.classList.toggle('has-ledger', !!mode);
    if (!mode) return;
    el.classList.toggle('small', mode === 'small');
    const day = dayOf(s.tick) + 1;
    const lines = ledgerLines(s);
    if (mode === 'small') {
      const sum = lines.length ? lines.slice(0, 3).map((l) => l[1]).join(' · ') : t('ledger.aQuietNight');
      const b = h('button.ec-ledger-chip', { type: 'button', 'data-act': 'ledger-open', 'aria-label': t('ledger.dawnLedgerDay', { day, sum }) },
        h('span', { html: icon('sun') }), h('span.ec-ledger-sum', { text: t('ledger.dawnDay', { day, sum }) }));
      onTap(b, () => { mode = 'full'; render(); });
      const x = h('button.ec-ibtn.ec-ledger-x', { type: 'button', 'data-act': 'ledger-close', 'aria-label': t('ledger.close'), html: icon('x') });
      onTap(x, () => api.hide());
      el.append(b, x);
      return;
    }
    const x = h('button.ec-ibtn.ec-ledger-x', { type: 'button', 'data-act': 'ledger-close', 'aria-label': t('ledger.close'), html: icon('x') });
    onTap(x, () => api.hide());
    el.append(h('div.ec-ledger-head', null, h('h2.ec-ledger-t', { text: t('ledger.dawnLedgerDay2', { day }) }), x));
    const list = h('div.ec-ledger-rows');
    if (lines.length) for (const [ic, t] of lines) list.append(h('div.ec-ledger-row', null, h('span', { html: icon(ic) }), h('span', { text: t })));
    else list.append(h('p.ec-note', { text: t('ledger.aQuietDayNothing') }));
    el.append(list);
    const al = opts.alerts ? opts.alerts().filter((a) => a.id !== 'next') : [];   // the next steps have their own list below
    if (al.length) {
      el.append(h('h3.ec-sub', { text: t('ledger.openAlerts') }));
      for (const a of al.slice(0, 3)) el.append(h('div.ec-ledger-row.' + (a.tone || 'warn'), null, h('span', { html: icon(a.icon) }), h('span', { text: a.text })));
    }
    if (opts.coachDone && opts.coachDone()) {
      const steps = nextSteps(s, dismissed);
      if (steps.length) {
        el.append(h('h3.ec-sub', { text: t('ledger.nextSteps') }));
        for (const st of steps) {
          const goB = h('button.ec-act.ec-ledger-go', { type: 'button', 'data-act': 'advice-go', 'data-advice': st.id, text: t('ledger.go') });
          onTap(goB, () => go(st));
          const no = h('button.ec-ibtn.ec-ledger-no', { type: 'button', 'data-act': 'advice-dismiss', 'aria-label': t('ledger.notNow'), html: icon('x') });
          onTap(no, () => { dismissed[st.id] = s.tick; saveDismissed(s, dismissed); render(); });
          el.append(h('div.ec-advice', { 'data-advice': st.id }, h('p.ec-advice-t', { text: st.text }), goB, no));
        }
      }
    }
    const ok = h('button.ec-act.ec-wide', { type: 'button', 'data-act': 'ledger-ok', text: t('ledger.carryOn') });
    // Carry on also lifts the resume pause (opts.carryOn); the close button only hides the card
    onTap(ok, () => { api.hide(); if (opts.carryOn) opts.carryOn(); });
    el.append(ok);
    void def;
  }
  return api;
}
