// The Military tab (owner I; EMBERCROWN-FORTRESS.md 3.8, Stage Z2.5): Colony > Military. The alert level
// (Peace, Muster, Shelter), then one card per squad: its members, Drilled, its standing order with a level
// badge, its uniform (tap a slot to cycle what it asks for), its training schedule for this season, and
// what it lacks ("First Watch lacks 2 helms"). Read-only views of F's people/draft.js; every change is a
// command (squad, order with squad, alert; C3 v3).
//   militaryTab(el, ctx)          fill the tab (People > Squads, peopleui.js; the old Colony > Military)
//   alertSwitch(ctx, after)       the Peace | Muster | Shelter switch (pinned on the People list)
//   militaryTap(ctx, tile)        the world tap while a Station or Patrol pick is open: true when used
//   militaryPicking()             the open pick ({ squad, kind, pts }) or null (the shell's tap hint)
import { h, onTap, icon } from './kit.js';
import { def } from '../game/core/content.js';
import { idx, relLevel, W, PLANE } from '../game/core/grid.js';
import { seasonOf, SEASON_NAMES } from '../game/core/time.js';
import { t } from './strings.js';
import {
  squadList, squadMil, uniformOf, uniformShortfall, squadDrilled, drillsThisSeason, alertLevel, maxSquads,
  UNIFORM_KEYS, ALERTS, MIL, drillSite, marshalOf,
} from '../game/people/draft.js';

const ALERT_TEXT = {
  peace: t('military.peaceSoldiersWorkAnd'),
  muster: t('military.musterSoldiersDropWork'),
  shelter: t('military.shelterSoldiersMusterAnd'),
};
const SLOT_LABEL = { weapon: t('military.weapon'), helm: t('military.helm'), body: t('military.body'), legs: t('military.legs'), shield: t('military.shield') };
/** What a slot may ask for, in tap order: nothing, any, then the item kinds that fit. */
const SLOT_KINDS = {
  weapon: ['spear', 'axe', 'sword', 'maul', 'halberd', 'shortbow', 'longbow', 'crossbow'],
  helm: ['leathercap', 'ironhelm', 'steelhelm'],
  body: ['jerkin', 'gambeson', 'mailshirt'],
  legs: ['boots'],
  shield: ['woodshield', 'ironshield', 'towershield'],
};
const ORDER_TEXT = { station: t('military.stationed'), patrol: t('military.patrolling'), defendRefuge: t('military.defendingTheRefuge'), guard: t('military.guarding'), move: t('military.holdingAPoint') };
const kindName = (k) => (k === 'any' ? t('military.any') : ((def('item', k) || { name: k }).name));
const levelBadge = (i) => { const z = Math.floor(i / PLANE), r = relLevel(z); return r === 0 ? 'surface' : r > 0 ? `+${r}` : String(r); };
const pt = (i) => { const z = Math.floor(i / PLANE), p = i - z * PLANE; return `${p % W}, ${Math.floor(p / W)} (${levelBadge(i)})`; };

let pick = null;
export const militaryPicking = () => pick;
/** A world tap during a Station or Patrol pick. Station sends on the first point; Patrol collects 2-4. */
export function militaryTap(ctx, tile) {
  if (!pick || !tile) return false;
  pick.pts.push(idx(tile.x, tile.y, tile.z | 0));
  if (pick.kind === 'station') return finishPick(ctx);
  if (pick.pts.length >= 4) return finishPick(ctx);
  ctx.toast(t('military.pointSetTapThe', { length: pick.pts.length, v1: pick.pts.length >= 2 ? t('military.orTapDoneIn') : '' }));
  return true;
}
function finishPick(ctx) {
  const p = pick;
  pick = null;
  if (!p || (p.kind === 'patrol' && p.pts.length < 2)) { ctx.toast(t('military.aPatrolNeeds2'), 'bad'); return true; }
  ctx.send({ t: 'order', kind: p.kind, squad: p.squad, pts: p.pts }, p.kind === 'station' ? t('military.stationedTheyStayThere') : t('military.patrollingPointsInA', { length: p.pts.length }));
  return true;
}
function startPick(ctx, squad, kind) {
  pick = { squad, kind, pts: [] };
  ctx.closeSheet();
  ctx.toast(kind === 'station' ? t('military.tapTheGroundWhere') : t('military.tap2To4'));
}

function seg(label, items, cur, act, fn) {
  const g = h('div.ec-seg', { role: 'radiogroup', 'aria-label': label });
  for (const [v, text] of items) {
    const b = h('button.ec-seg-b' + (cur === v ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': cur === v ? 'true' : 'false', 'data-act': `${act}-${v}`, text });
    onTap(b, () => fn(v));
    g.append(b);
  }
  return g;
}
const btn = (text, act, fn, extra = '') => { const b = h('button.ec-act' + extra, { type: 'button', 'data-act': act, text }); onTap(b, fn); return b; };

/** The alert switch: Peace | Muster | Shelter (one tap; the People list pins it, W1.3a). after(): refresh. */
export function alertSwitch(ctx, after = null) {
  return seg(t('military.alertLevel'), ALERTS.map((a) => [a, a[0].toUpperCase() + a.slice(1)]), alertLevel(ctx.s), 'alert', (v) => { ctx.send({ t: 'alert', level: v }, ALERT_TEXT[v]); if (after) after(); });
}
/** Fill the Military tab. */
export function militaryTab(el, ctx) {
  const s = ctx.s;
  if (mil2On()) {   // v0.8 MIL: Squads | Plans | Animals
    el.append(seg(t('mil2.tabs'), [['squads', t('mil2.tab.squads')], ['plans', t('mil2.tab.plans')], ['animals', t('mil2.tab.animals')]], milTab, 'mil2-tab', (v) => { milTab = v; ctx.refreshSheet(); }));
    if (milTab === 'plans') { plansTab(el, ctx); return; }
    if (milTab === 'animals') { animalsTab(el, ctx); return; }
  }
  const level = alertLevel(s);
  el.append(h('h3.ec-sub', { text: t('military.alert') }), alertSwitch(ctx, () => ctx.refreshSheet()), h('p.ec-note', { text: ALERT_TEXT[level] }));
  if (areas2On()) el.append(insideToggle(ctx, 'mil-inside'));   // v0.9.0 W7-SHIP: Everyone inside sits under the alert
  const carers = carerSwitch(ctx, 'mil-carers');   // v0.11 ARC: the standing order for healing potions
  if (carers) el.append(carers);
  if (pick) {
    el.append(h('p.ec-note', { text: t('military.pickingSet', { v1: pick.kind === 'patrol' ? t('military.patrolPoints') : t('military.aStation'), length: pick.pts.length }) }),
      h('div.ec-row', null, pick.kind === 'patrol' && pick.pts.length >= 2 ? btn(t('military.done'), 'pick-done', () => { finishPick(ctx); ctx.refreshSheet(); }) : null,
        btn(t('military.cancel'), 'pick-cancel', () => { pick = null; ctx.refreshSheet(); })));
  }
  const squads = squadList(s);
  const lacks = uniformShortfall(s);
  if (lacks.length) el.append(h('div.ec-facts', null, ...lacks.map((x) => h('div.ec-fact.bad', null, h('span', { html: icon('shield') }), h('b', { text: x.text })))));
  if (!squads.length) {
    el.append(h('p.ec-note', { text: t('military.noSquadsYetGive') }));
    battlesSection(el, ctx);   // v0.9 CMB
    return;
  }
  const season = seasonOf(s.tick);
  for (const sq of squads) {
    const e = squadMil(s, sq.id), u = uniformOf(s, sq.id), o = e ? e[3] : null;
    const card = h('section', { 'data-squad': String(sq.id), style: { borderTop: '1.5px solid var(--line)', marginTop: '8px', paddingTop: '4px' } });
    const names = sq.members.map((id) => { const c = s.col.find((x) => x.id === id); return c ? c.name.split(' ')[0] : '?'; });
    card.append(h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon('sword') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: sq.name }), squadDrilled(s, sq.id) ? h('span.ec-row-s', { text: t('military.drilled'), style: { color: 'var(--good)', fontWeight: '600' } }) : null),
        h('div.ec-peek-sub.ec-squad-names', { text: names.length ? names.join(', ') : t('military.nobodyYet') }))));
    // the standing order
    const ord = o ? `${ORDER_TEXT[o.kind] || o.kind}${o.pts && o.pts.length ? ': ' + o.pts.map(pt).join(' > ') : ''}` : t('military.noStandingOrderOn');
    card.append(h('p.ec-note', { text: ord }),
      h('div.ec-row', null,
        btn(t('military.station'), `sq${sq.id}-station`, () => startPick(ctx, sq.id, 'station')),
        btn(t('military.patrol'), `sq${sq.id}-patrol`, () => startPick(ctx, sq.id, 'patrol')),
        btn(t('military.refuge'), `sq${sq.id}-refuge`, () => { ctx.send({ t: 'order', kind: 'defendRefuge', squad: sq.id }, t('military.theyStandAtThe')); ctx.refreshSheet(); }),
        o ? btn(t('military.relieve'), `sq${sq.id}-relieve`, () => { ctx.send({ t: 'order', kind: 'hold', squad: sq.id }, t('military.relievedOffDutyAt')); ctx.refreshSheet(); }) : null,
        retreatButton(ctx, sq.id)));   // v0.9 CMB: Retreat to the Safe area (COMBAT2 only)
    // the uniform
    const grid = h('div.ec-facts');
    for (const key of UNIFORM_KEYS) {
      const spec = u[key];
      const b = h('button.ec-fact.ec-tap', { type: 'button', 'data-act': `sq${sq.id}-u-${key}`, 'aria-label': t('military.tapToChange', { v1: SLOT_LABEL[key], v2: spec ? kindName(spec[0]) : 'none' }), style: { minHeight: '44px', width: '100%', background: 'none', border: 'none', borderBottom: '1px solid rgba(201, 151, 62, 0.12)', padding: '0', font: 'inherit' } },
        h('span', { text: SLOT_LABEL[key] }), h('b', { text: spec ? kindName(spec[0]) : t('military.none') }));
      onTap(b, () => {
        const opts = [null, 'any', ...SLOT_KINDS[key]];
        const cur = spec ? opts.indexOf(spec[0]) : 0;
        const next = opts[(cur + 1) % opts.length];
        ctx.send({ t: 'squad', id: sq.id, uniform: { [key]: next === null ? null : [next, spec ? spec[1] : 0, null] } });
        ctx.refreshSheet();
      });
      grid.append(b);
    }
    card.append(h('h3.ec-sub', { text: t('military.uniform') }), grid);
    if (mil2On()) kitRows(card, ctx, sq.id);   // v0.8 MIL
    // training this season
    const n = e ? e[2][season] | 0 : 0;
    const site = drillSite(s);
    card.append(h('h3.ec-sub', { text: t('military.trainingIn', { v1: SEASON_NAMES[season] }) }),
      h('div.ec-row', null,
        btn('-', `sq${sq.id}-train-less`, () => { const a = e ? e[2].slice() : [0, 0, 0, 0]; a[season] = Math.max(0, n - 1); ctx.send({ t: 'squad', id: sq.id, sched: a }); ctx.refreshSheet(); }),
        h('b', { text: n ? t('military.daysIn10', { n }) : t('military.noDrill'), style: { flex: '2', textAlign: 'center', fontSize: 'var(--fs-3)' } }),
        btn('+', `sq${sq.id}-train-more`, () => { const a = e ? e[2].slice() : [0, 0, 0, 0]; a[season] = Math.min(10, n + 1); ctx.send({ t: 'squad', id: sq.id, sched: a }); ctx.refreshSheet(); })),
      h('p.ec-note', { text: marshalOf(s) === null ? t('military.drillingNeedsAMarshal') : !site ? t('military.drillingNeedsATraining')
        : t('military.ofDrillsThisSeason', { v1: drillsThisSeason(s, sq.id), drilledAt: MIL.drilledAt }) }));
    el.append(card);
  }
  if (squads.length < maxSquads(s)) el.append(h('p.ec-note', { text: t('military.upToSquadsNew', { v1: maxSquads(s), v2: maxSquads(s) < 6 ? '; a War Room allows 6' : '' }) }));
  battlesSection(el, ctx);   // v0.9 CMB: the Battles list (COMBAT2 only)
}

// ---- v0.8 MIL (military depth) ----
// MIL2 (defence/plans.js mil2On; the debug URL ?mil2=1 turns it on for the page, as tests do): the tab gains Squads | Plans |
// Animals (js/ui/defenceplanui.js) and each squad card its kit: Melee | Ranged, the ammunition kept (None | Bolts | Stones)
// and Sleep in the barracks. Changes go through the `squad` command's uniform object (mode, ammo, sleep).
import { mil2On, setMil2, kitOf } from '../game/defence/plans.js';
import { plansTab, animalsTab } from './defenceplanui.js';
import { areas2On } from '../game/world/areas.js';   // v0.9.0 W7-SHIP
import { insideToggle } from './zonesui.js';   // v0.9.0 W7-SHIP
import { carerSwitch } from './arcui.js';   // v0.11 ARC
import { battlesSection, retreatButton } from './battleui.js';   // v0.9 CMB (better combat)
import { squadMixRows } from './alchui.js';   // v0.10.3 AUI
try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('mil2') === '1') setMil2(true); } catch (_) { /* no location */ }
let milTab = 'squads';
function kitRows(card, ctx, id) {
  const k = kitOf(ctx.s, id);
  const send = (u) => { ctx.send({ t: 'squad', id, uniform: u }); ctx.refreshSheet(); };
  card.append(h('h3.ec-sub', { text: t('mil2.kit') }), h('p.ec-note', { text: t('mil2.mode') }),
    seg(t('mil2.mode'), [['melee', t('mil2.melee')], ['ranged', t('mil2.ranged')]], k.mode, `sq${id}-mode`, (v) => send({ mode: v })),
    h('p.ec-note', { text: t('mil2.ammo') }), seg(t('mil2.ammo'), [['none', t('mil2.ammoNone')], ['bolt', t('mil2.ammoBolt')], ['stone', t('mil2.ammoStone')]], k.ammo || 'none', `sq${id}-ammo`, (v) => send({ ammo: v === 'none' ? null : v })));
  squadMixRows(card, ctx, id);   // v0.10.3 AUI: Flasks and Arrows
  const sw = h('button.ec-row.ec-toggle.ec-mil2-auto', { type: 'button', role: 'switch', 'aria-checked': k.sleep ? 'true' : 'false', 'data-act': `sq${id}-sleep` },
    h('span.ec-row-n', { text: t('mil2.sleep') }), h('span.ec-row-s', { text: k.sleep ? t('mil2.on') : t('mil2.off') }));
  onTap(sw, () => send({ sleep: !k.sleep }));
  card.append(sw);
  if (k.mode === 'ranged') card.append(h('p.ec-note', { text: t('mil2.rangedNote') }));
}
