// The Offices screen (EMBERCROWN-FORTRESS.md 3.4, F17; step Z2.2). Colony > Hold > Offices. Logic:
// js/game/colony/offices.js (K); words: js/data/offices.js.
//
//   openOffices(ctx)               the sheet
//   officesPanel(el, s, ctx, st)   the same view into any element (ctx null: read only)
//
// Each office is a card: its name, the holder (or Vacant, or what opens it), what the office does, the holder's
// requests with a Met or Unmet mark, and the nobles' open mandates with their progress. Appointed offices have
// Appoint and Clear (a colonist picker of 44 pt rows); the Steward's card holds the stock targets (+10 and -10
// steps, Remove, and a short list to add from). Commands: `office { id, colId }`, `stockTarget { k, m, n }`
// (A's specs); a Make mandate offers "Make it", a `bill` add at the bench that can make it.
import { h, onTap, clear } from './kit.js';
import { def } from '../game/core/content.js';
import { COMMANDS } from '../game/core/commands.js';
import * as O from '../game/colony/offices.js';
import { topSkills } from './peopleui.js';
import { t } from './strings.js';
import { nobles2On } from '../game/people/seizures.js';   // v0.8 NOB: the Demands list

const ROW = { minHeight: '44px' };
const CARD = { border: '1px solid var(--line-soft)', borderRadius: 'var(--r-lg)', padding: '10px 12px', margin: '10px 0', background: 'var(--surface-2)', boxShadow: 'var(--bevel)' };
const MET = { color: 'var(--good)', fontWeight: '650' }, UNMET = { color: 'var(--bad-text)', fontWeight: '650' };
/** What the Steward's add list offers (those the data has). */
export const TARGET_KINDS = Object.freeze(['meal', 'finemeal', 'block', 'brick', 'cloth', 'bandage', 'ale']);
const STEP = 10;

/** Send through A's command path; until its spec exists, apply directly (the screen stays usable in dev). */
function send(ctx, cmd, okText) {
  if (cmd.t in COMMANDS) return ctx.send(cmd, okText);
  const fn = cmd.t === 'office' ? O.officeCmd : cmd.t === 'stockTarget' ? O.stockTargetCmd : null;
  const res = fn ? fn(ctx.s, cmd) : { ok: false, reason: t('officesui.notAvailableYet') };
  if (ctx.toast) ctx.toast(res.ok ? okText : String(res.reason || t('officesui.notPossible')), res.ok ? undefined : 'bad');
  return res;
}

export function openOffices(ctx) {
  const st = { pick: null };
  ctx.openSheet(t('officesui.offices'), (el) => officesPanel(el, ctx.s, ctx, st), { push: true });
}

export function officesPanel(el, s, ctx = null, st = { pick: null }) {
  el.classList.add('ec-offices');
  const box = h('div.ec-offices-box');
  el.append(box);
  let mode = null;
  const draw = () => {
    clear(box);
    // a switch between the list and the picker starts at the top
    const m = st.pick ? 'pick' : 'list', sb = box.closest ? box.closest('.ec-sheet-body') : null;
    if (mode !== null && m !== mode && sb) sb.scrollTop = 0;
    mode = m;
    if (st.pick) { pickerView(box, s, ctx, st, draw); return; }
    box.append(h('p.ec-note', { text: t('officesui.officesGiveTheHold') }));
    if (nobles2On()) box.append(demandsCard(s, ctx, draw));   // v0.8 NOB
    for (const o of O.officesView(s)) box.append(card(s, ctx, st, o, draw));
  };
  draw();
  return el;
}

function btn(label, act, fn, primary = false) {
  const b = h('button.ec-rchip' + (primary ? '' : '.second'), { type: 'button', 'data-act': act, text: label, style: { minHeight: '44px', minWidth: '44px' } });
  onTap(b, fn);
  return b;
}

function card(s, ctx, st, o, draw) {
  const el = h('div.ec-office', { 'data-office': o.id, style: CARD });
  const who = o.holder ? o.holder.name : o.open ? t('officesui.vacant') : t('officesui.notOpenYet');
  el.append(h('h3.ec-sub', { text: o.name, style: { margin: '0 0 2px' } }),
    h('p.ec-bio-d', { text: who, style: { color: o.holder ? 'var(--brass-hi)' : undefined, margin: '0 0 4px' } }),
    h('p.ec-bio-d', { text: o.verb }));
  if (!o.open && !o.holder) el.append(h('p.ec-note', { text: o.openText }));
  if (o.holder || o.by !== 'player') {
    el.append(h('p.ec-bio-d', { text: o.holder ? t('officesui.requests') : t('officesui.willAskFor'), style: { margin: '6px 0 2px', fontWeight: '650' } }));
    for (const n of o.needs) {
      el.append(h('div.ec-log', { 'data-need': n.id }, h('span.ec-log-d', { text: o.holder ? (n.met ? t('officesui.met') : t('officesui.unmet')) : t('officesui.needs'), style: o.holder ? (n.met ? MET : UNMET) : null }), h('span.ec-log-t', { text: n.label })));
    }
    if (o.holder && o.unmetDays > 0) el.append(h('p.ec-note', { text: t('officesui.unmetForDayAfter', { unmetDays: o.unmetDays, v1: o.unmetDays === 1 ? '' : 's' }) }));
  }
  for (const m of o.mandates) {
    if (m.kind === 'item' || m.kind === 'room') continue;   // v0.8 NOB: demands are in the Demands list
    const line = m.kind === 'make' ? `Mandate: ${m.what}. Made ${Math.min(m.made, m.n)} of ${m.n}; ${m.daysLeft} day${m.daysLeft === 1 ? '' : 's'} left.` : t('officesui.mandateNoMayBe', { what: m.what, daysLeft: m.daysLeft });
    el.append(h('p.ec-bio-d', { text: line, style: { color: 'var(--brass-hi)' } }));
    if (ctx && m.kind === 'make') {
      const p = O.benchFor(s, m.k, null);
      if (p) el.append(h('div.ec-rchips', { style: { justifyContent: 'flex-start' } }, btn(t('officesui.makeIt'), 'office-make', () => {
        send(ctx, { t: 'bill', op: 'add', bId: p.b.id, bill: { recipe: p.r.id, mode: 'count', n: Math.max(1, m.n - m.made) } }, t('officesui.aBillForAt', { what: m.what, v1: (def('structure', p.b.def) || { name: p.b.def }).name.toLowerCase() }));
        draw();
      }, true)));
      else el.append(h('p.ec-note', { text: t('officesui.noBenchInThe') }));
    }
  }
  if (ctx && o.by === 'player' && (o.open || o.holder)) {
    const row = h('div.ec-rchips', { style: { justifyContent: 'flex-start', marginTop: '6px' } });
    row.append(btn(o.holder ? t('officesui.replace') : t('officesui.appoint'), 'office-appoint', () => { st.pick = o.id; draw(); }, true));
    if (o.holder) row.append(btn(t('officesui.clear'), 'office-clear', () => { send(ctx, { t: 'office', id: o.id, colId: null }, t('officesui.theIsVacant', { name: o.name })); draw(); }));
    el.append(row);
  }
  if (o.id === 'steward' && (o.open || o.holder)) el.append(targetsView(s, ctx, draw, !!o.holder));
  return el;
}

function targetsView(s, ctx, draw, live) {
  const el = h('div.ec-targets', { style: { marginTop: '8px' } });
  el.append(h('p.ec-bio-d', { text: live ? t('officesui.stockTargets') : t('officesui.stockTargetsKeptOnce'), style: { margin: '6px 0 2px', fontWeight: '650' } }));
  const plan = O.stewardPlan(s);
  if (!plan.length) el.append(h('p.ec-note', { text: t('officesui.noTargetsYet') }));
  for (const p of plan) {
    const bench = p.benchDef ? (def('structure', p.benchDef) || { name: p.benchDef }).name : null;
    const sub = `Keep ${p.n}; ${O.stockLabel(s, p.stock)} in stock. ${p.why ? (p.why === 'no Steward' ? t('officesui.waitingForASteward') : t('officesui.noBenchInThe2')) : t('officesui.aBillAtThe', { v1: bench.toLowerCase() })}`;
    el.append(h('div.ec-target', { 'data-target': p.key, style: { padding: '4px 0', borderBottom: '1px solid var(--line-faint)' } },
      h('span.ec-ruler-t', { text: p.name }), h('span.ec-bio-d', { text: sub, style: { display: 'block', margin: '0 0 4px' } })));
    if (ctx) el.append(h('div.ec-rchips', { style: { justifyContent: 'flex-start' } },
      btn(`-${STEP}`, 'target-less', () => { send(ctx, { t: 'stockTarget', k: p.k, ...(p.m ? { m: p.m } : {}), n: Math.max(0, p.n - STEP) }, t('officesui.keep', { v1: Math.max(0, p.n - STEP), v2: p.name.toLowerCase() })); draw(); }),
      btn(`+${STEP}`, 'target-more', () => { send(ctx, { t: 'stockTarget', k: p.k, ...(p.m ? { m: p.m } : {}), n: p.n + STEP }, t('officesui.keep', { v1: p.n + STEP, v2: p.name.toLowerCase() })); draw(); }),
      btn(t('officesui.remove'), 'target-remove', () => { send(ctx, { t: 'stockTarget', k: p.k, ...(p.m ? { m: p.m } : {}), n: 0 }, t('officesui.noTargetFor', { v1: p.name.toLowerCase() })); draw(); })));
  }
  if (ctx) {
    const have = new Set(plan.map((p) => p.k));
    const add = TARGET_KINDS.filter((k) => def('item', k) && !have.has(k));
    if (add.length) {
      el.append(h('p.ec-bio-d', { text: t('officesui.addATarget'), style: { margin: '8px 0 2px' } }));
      const chips = h('div.ec-rchips', { style: { flexWrap: 'wrap', justifyContent: 'flex-start' } });
      for (const k of add) { const it = def('item', k); chips.append(btn(it.name, 'target-add', () => { send(ctx, { t: 'stockTarget', k, n: 40 }, t('officesui.keep40', { v1: it.name.toLowerCase() })); draw(); })); }
      el.append(chips);
    }
  }
  return el;
}

function pickerView(el, s, ctx, st, draw) {
  const id = st.pick, name = O.officeName(s, id);
  const back = btn(t('officesui.back'), 'office-back', () => { st.pick = null; draw(); });
  el.append(h('div.ec-rchips', { style: { justifyContent: 'flex-start' } }, back), h('h3.ec-sub', { text: t('officesui.appointThe', { name }) }));
  const cur = O.holderOf(s, id);
  let n = 0;
  for (const c of s.col) {
    if (c.hp.dead || O.canAppoint(s, id, c.id)) continue;
    const other = O.officeOf(s, c.id);
    const sub = [c === cur ? t('officesui.theNow', { name }) : other ? t('officesui.nowTheThisMoves', { v1: O.officeName(s, other) }) : null, topSkills(c)].filter(Boolean).join(' \u00b7 ');
    const b = h('button.ec-ruler-row', { type: 'button', 'data-act': 'office-pick', 'data-col': String(c.id), style: { ...ROW, width: '100%', textAlign: 'left' } },
      h('span.ec-ruler-t', { text: c.name }), sub ? h('span.ec-bio-d', { text: sub, style: { display: 'block', margin: '0' } }) : null);
    onTap(b, () => { const r = send(ctx, { t: 'office', id, colId: c.id }, t('officesui.isThe', { v1: c.name.split(' ')[0], name })); if (!r || r.ok) st.pick = null; draw(); });
    el.append(b);
    n++;
  }
  if (!n) el.append(h('p.ec-note', { text: t('officesui.nobodyCanTakeThis') }));
}

// ---- v0.8 NOB (nobles' demands; NOBLES2, docs/FEATURES-v08.md F7) ------------------------------------------------
// The Demands list at the top of Offices: each open demand with who asks, what, the reason, a deadline bar (the share
// of its time left) and, for an item, "Make it" (a bill at a bench that can make it).
function demandsCard(s, ctx, draw) {
  const el = h('div.ec-demands', { style: CARD });
  el.append(h('h3.ec-sub', { text: t('nob2.demands'), style: { margin: '0 0 4px' } }));
  const list = O.demandsView(s);
  if (!list.length) { el.append(h('p.ec-note', { text: t('nob2.noDemands') })); return el; }
  for (const m of list) {
    const row = h('div.ec-demand', { 'data-demand': String(m.id) },
      h('p.ec-bio-d', { text: t('nob2.demandLine', { title: m.title, who: m.who, what: m.what }), style: { margin: '0', fontWeight: '650', color: 'var(--brass-hi)' } }),
      h('p.ec-bio-d', { text: t('nob2.because', { why: m.reason }), style: { margin: '2px 0' } }),
      h('div.ec-deadline', { role: 'meter', 'aria-label': t('nob2.timeLeft'), 'aria-valuenow': String(m.timePct), 'aria-valuemin': '0', 'aria-valuemax': '100' },
        h('i', { style: { width: m.timePct + '%' } })),
      h('p.ec-bio-d', { text: m.made >= m.n ? t('nob2.doneWaiting') : t('nob2.daysLeft', { n: m.daysLeft }), style: { margin: '2px 0 0' } }));
    if (ctx && m.kind === 'item' && m.made < m.n) {
      const p = O.benchFor(s, m.k, null);
      if (p) row.append(h('div.ec-rchips', { style: { justifyContent: 'flex-start' } }, btn(t('officesui.makeIt'), 'demand-make', () => {
        send(ctx, { t: 'bill', op: 'add', bId: p.b.id, bill: { recipe: p.r.id, mode: 'count', n: 1 } }, t('officesui.aBillForAt', { what: m.what, v1: (def('structure', p.b.def) || { name: p.b.def }).name.toLowerCase() }));
        draw();
      }, true)));
    }
    el.append(row);
  }
  return el;
}
