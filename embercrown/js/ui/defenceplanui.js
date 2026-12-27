// v0.8 MIL: the Plans and Animals tabs of Military (docs/FEATURES-v08.md F6; owner MIL). Shown only while MIL2 is on
// (defence/plans.js mil2On). Read-only views of defence/plans.js and animals/war.js; every change is a command
// (defPlan, defAlert, warAnimal).
//   plansTab(el, ctx)     the plan picker, the 56 pt Raise alert, one row per squad and the civilians with a 44 pt
//                         Change (the stations open below the row), the engines' crews, the auto-raise switch, the
//                         siege threats seen with a suggested station
//   animalsTab(el, ctx)   the kennel, the handler, each tame dog or wolf: Train, then its squad
import { h, onTap } from './kit.js';
import { t } from './strings.js';
import { def } from '../game/core/content.js';
import { structDef } from '../game/world/defs.js';
import { squadList } from '../game/people/draft.js';
import { MIL2 } from '../data/military2.js';
import { planList, stationOptions, siegeThreats, isEngineBld, autoPlan } from '../game/defence/plans.js';
import { warRec, warCandidates, kennelOf, handlerOf } from '../game/animals/war.js';
import { level } from '../game/people/skills.js';
import { engineRow } from './alchui.js';   // v0.10.3 AUI: what an engine shoots
import { arcRows } from './arcui.js';   // v0.11 ARC

let sel = null;        // the plan shown
let open = null;       // the row whose stations are open (its q)

const btn = (cls, text, act, fn, extra = {}) => { const b = h('button' + cls, { type: 'button', 'data-act': act, text, ...extra }); onTap(b, fn); return b; };
const bldBy = (s, id) => s.bld.find((b) => b && b.id === id) || null;
const zoneBy = (s, id) => s.zones.find((z) => z && z.id === id) || null;
/** A station as the player reads it. */
export function whereText(s, k, r) {
  if (k === 'muster') return t('mil2.st.muster');
  if (k === 'refuge' && !r) return t('mil2.st.refuge');
  if (k === 'refuge' || k === 'wall') {
    const z = zoneBy(s, r);
    if (!z) return t('mil2.st.gone');
    const name = z.name || t('mil2.st.area', { id: z.id });
    return k === 'wall' ? t('mil2.st.wall', { name }) : name;
  }
  const b = bldBy(s, r);
  if (!b) return t('mil2.st.gone');
  if (k === 'gate') return t('mil2.st.gate', { id: b.id });
  return `${(structDef(b.def) || { name: b.def }).name} ${b.id}`;   // ui-raw: a building's data name and its number
}
const squadName = (s, q) => { const sq = squadList(s).find((x) => x.id === q); return sq ? sq.name : ''; };
const whoText = (s, q) => (q === 0 ? t('mil2.civilians') : t('mil2.squadRow', { id: q, name: squadName(s, q) }));

/** Fill the Plans tab. */
export function plansTab(el, ctx) {
  const s = ctx.s, plans = planList(s), m = s.colony.mil || {};
  if (sel === null || !plans.some((p) => p.id === sel)) sel = m.plan || (plans[0] ? plans[0].id : null);
  const newBtn = () => btn('.ec-act.ec-mil2-new', t('mil2.newPlan'), 'mil2-plan-new', () => {
    // v0.8.5: the new plan's id comes with the applied result (in the worker, a patch later)
    ctx.send({ t: 'defPlan', op: 'add' }, t('mil2.planMade'), false, (r) => { if (r && r.ok && r.planId) { sel = r.planId; ctx.refreshSheet(); } });
    open = null;
    ctx.refreshSheet();
  });
  if (!plans.length) { el.append(h('p.ec-note', { text: t('mil2.plansIntro') }), h('p.ec-note', { text: t('mil2.noPlans') }), h('div.ec-row', null, newBtn())); return; }
  // the plan shown and its Raise alert first (one tap, 56 pt), the picker below the rows
  const p = plans.find((x) => x.id === sel);
  const raised = m.plan === p.id;
  el.append(h('h3.ec-sub', { text: `${t('mil2.plan', { name: p.name })}${raised ? ' ' + t('mil2.active') : ''}` }));
  el.append(raised
    ? btn('.ec-mil2-raise.down', t('mil2.standDown'), 'mil2-standdown', () => { ctx.send({ t: 'defAlert', plan: null }, t('mil2.stoodDown')); ctx.refreshSheet(); })
    : btn('.ec-mil2-raise', t('mil2.raise'), 'mil2-raise', () => { ctx.send({ t: 'defAlert', plan: p.id }, t('mil2.raised', { name: p.name })); ctx.refreshSheet(); }));
  // the rows: every squad (a squad made after the plan musters), then the civilians
  const rows = new Map(p.rows.map((r) => [r[0], r]));
  const qs = [...squadList(s).map((x) => x.id), 0];
  const list = h('div.ec-mil2-rows');
  for (const q of qs) {
    const r = rows.get(q) || (q ? [q, 'muster', 0] : [0, 'refuge', 0]);
    const row = h('div.ec-mil2-row', { 'data-q': String(q) },
      h('div.ec-mil2-rt', null, h('b', { text: whoText(s, q) }), h('span', { text: whereText(s, r[1], r[2]) })),
      btn('.ec-act.ec-mil2-chg', open === q ? t('mil2.close') : t('mil2.change'), `mil2-change-${q}`, () => { open = open === q ? null : q; ctx.refreshSheet(); }));
    list.append(row);
    if (open === q) {
      const ch = h('div.ec-mil2-opts', { 'aria-label': t('mil2.pickFor', { who: whoText(s, q) }) });
      for (const o of stationOptions(s, q)) {
        const cur = o.k === r[1] && o.r === r[2];
        ch.append(btn('.ec-act.ec-mil2-opt' + (cur ? '.on' : ''), whereText(s, o.k, o.r), `mil2-opt-${q}-${o.k}-${o.r}`, () => {
          ctx.send({ t: 'defPlan', op: 'edit', id: p.id, row: [q, o.k, o.r] }, t('mil2.set', { who: whoText(s, q), where: whereText(s, o.k, o.r) }));
          open = null; ctx.refreshSheet();
        }));
      }
      list.append(ch);
    }
  }
  el.append(list);
  // engines and their crews
  const engines = s.bld.filter((b) => isEngineBld(b));
  if (engines.length) {
    el.append(h('h3.ec-sub', { text: t('mil2.engines') }));
    for (const b of engines) {
      const r = p.rows.find((x) => x[0] > 0 && x[1] === 'engine' && x[2] === b.id), name = whereText(s, 'engine', b.id);
      el.append(h('p.ec-note', { text: r ? t('mil2.crewedBy', { engine: name, squad: whoText(s, r[0]) }) : t('mil2.uncrewed', { engine: name }) }), ...engineRow(ctx, b, name));   // v0.10.3 AUI: its Load
    }
  }
  // ---- v0.11 ARC: the arc towers stand with the engines; they need a wire, not a crew
  const arcs = arcRows(ctx);
  if (arcs.length) { if (!engines.length) el.append(h('h3.ec-sub', { text: t('mil2.engines') })); el.append(...arcs); }
  // auto raise
  const auto = autoPlan(s) === p.id;
  const sw = h('button.ec-row.ec-toggle.ec-mil2-auto', { type: 'button', role: 'switch', 'aria-checked': auto ? 'true' : 'false', 'data-act': 'mil2-auto' },
    h('span.ec-row-n', { text: t('mil2.auto') }), h('span.ec-row-s', { text: auto ? t('mil2.on') : t('mil2.off') }));
  onTap(sw, () => { ctx.send({ t: 'defPlan', op: 'edit', id: p.id, auto: !auto }); ctx.refreshSheet(); });
  el.append(sw, h('p.ec-note', { text: t('mil2.autoHelp') }));
  // siege threats seen
  const th = siegeThreats(s);
  if (th.length) {
    el.append(h('h3.ec-sub', { text: t('mil2.siege') }));
    const first = squadList(s)[0];
    th.forEach((x, i) => {
      const side = ['n', 'e', 's', 'w', 'deep'].includes(x.side) ? t('mil2.side.' + x.side) : '';   // t-keys: mil2.side.*
      el.append(h('div.ec-fact.bad', null, h('b', { text: t('mil2.siegeRow', { n: x.n, name: x.name, side }) }),
        h('span', { text: x.suggest ? t('mil2.suggest', { where: whereText(s, x.suggest.k, x.suggest.r) }) : t('mil2.noSuggest') })));
      if (x.suggest && first) el.append(h('div.ec-row', null, btn('.ec-act', t('mil2.useSuggest', { id: first.id }), `mil2-suggest-${i}`, () => {
        ctx.send({ t: 'defPlan', op: 'edit', id: p.id, row: [first.id, x.suggest.k, x.suggest.r] }, t('mil2.set', { who: whoText(s, first.id), where: whereText(s, x.suggest.k, x.suggest.r) }));
        ctx.refreshSheet();
      })));
    });
  }
  // the picker and New plan
  el.append(h('h3.ec-sub', { text: t('mil2.tab.plans') }), h('p.ec-note', { text: t('mil2.plansIntro') }));
  const g = h('div.ec-seg.ec-mil2-pick', { role: 'radiogroup', 'aria-label': t('mil2.tab.plans') });
  for (const x of plans) {
    const b = h('button.ec-seg-b' + (x.id === sel ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': x.id === sel ? 'true' : 'false', 'data-act': `mil2-plan-${x.id}`, text: x.name });
    onTap(b, () => { sel = x.id; open = null; ctx.refreshSheet(); });
    g.append(b);
  }
  el.append(g, plans.length < MIL2.plans ? h('div.ec-row', null, newBtn()) : h('p.ec-note', { text: t('mil2.maxPlans', { n: MIL2.plans }) }));
  el.append(h('div.ec-row', null, btn('.ec-act', t('mil2.removePlan'), 'mil2-plan-remove', () => { ctx.send({ t: 'defPlan', op: 'remove', id: p.id }, t('mil2.removed')); sel = null; open = null; ctx.refreshSheet(); })));
}

/** Fill the Animals tab. */
export function animalsTab(el, ctx) {
  const s = ctx.s;
  el.append(h('p.ec-note', { text: t('mil2.animalsIntro') }));
  if (!kennelOf(s)) el.append(h('p.ec-note.bad', { text: t('mil2.noKennel') }));
  const hd = handlerOf(s);
  el.append(h('p.ec-note', { text: hd ? t('mil2.handler', { name: hd.name, n: level(hd, 'animals') }) : t('mil2.noHandler') }));
  const list = warCandidates(s);
  if (!list.length) { el.append(h('p.ec-note', { text: t('mil2.noAnimals') })); return; }
  const squads = squadList(s);
  for (const a of list) {
    const r = warRec(s, a.id), kind = (def('animal', a.kind) || { name: a.kind }).name, name = a.name || kind;
    const card = h('section.ec-mil2-animal', { 'data-anim': String(a.id) });
    card.append(h('div.ec-mil2-rt', null, h('b', { text: `${name}` }), h('span', { text: `${kind}: ${!r ? t('mil2.untrained') : r.w ? t('mil2.warAnimal') : t('mil2.training', { d: r.d, n: MIL2.warTrainDays })}` })));   // ui-raw: name and kind come from data
    if (!r) card.append(h('div.ec-row', null, btn('.ec-act', t('mil2.train'), `mil2-train-${a.id}`, () => { ctx.send({ t: 'warAnimal', animal: a.id }, t('mil2.trainStarted', { name })); ctx.refreshSheet(); })));
    else {
      const g = h('div.ec-seg.ec-mil2-sq', { role: 'radiogroup', 'aria-label': t('mil2.tab.squads') });
      for (const [q, text] of [[0, t('mil2.squadNone')], ...squads.map((x) => [x.id, t('mil2.squadN', { id: x.id })])]) {
        const b = h('button.ec-seg-b' + (r.q === q ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': r.q === q ? 'true' : 'false', 'data-act': `mil2-asq-${a.id}-${q}`, text });
        onTap(b, () => { ctx.send({ t: 'warAnimal', animal: a.id, squad: q }, t('mil2.assigned', { name, squad: q ? squadName(s, q) : t('mil2.squadNone') })); ctx.refreshSheet(); });
        g.append(b);
      }
      card.append(g);
    }
    el.append(card);
  }
}
