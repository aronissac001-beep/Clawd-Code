// The Military tab (owner I; EMBERCROWN-FORTRESS.md 3.8, Stage Z2.5): Colony > Military. The alert level
// (Peace, Muster, Shelter), then one card per squad: its members, Drilled, its standing order with a level
// badge, its uniform (tap a slot to cycle what it asks for), its training schedule for this season, and
// what it lacks ("First Watch lacks 2 helms"). Read-only views of F's people/draft.js; every change is a
// command (squad, order with squad, alert; C3 v3).
//   militaryTab(el, ctx)          fill the tab (People > Squads, peopleui.js; the old Colony > Military)
//   alertSwitch(ctx, after)       the Peace | Muster | Shelter switch (pinned on the People list)
//   startPost(ctx, squad, kind)   the tool that taps a post, or a patrol's 2 to 4 points, on the map (Undo, Done)
//   openMembers(ctx, id)          who is in a squad: a tap takes someone in or out (a new number makes the squad)
import { h, onTap, icon } from './kit.js';
import { def } from '../game/core/content.js';
import { idx, W, PLANE, TILE } from '../game/core/grid.js';
import { seasonOf, SEASON_NAMES } from '../game/core/time.js';
import { t } from './strings.js';
import { levelName } from './levels.js';
import { roomName } from './heat2text.js';
import { shortName } from './widgets.js';
import { topSkills } from './peopleui.js';
import { canSoldier } from '../game/people/family.js';
import { refugeDoors } from '../game/threat/orders.js';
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
const at = (i) => { const z = Math.floor(i / PLANE), p = i - z * PLANE; return { x: p % W, y: Math.floor(p / W), z }; };
/** Where a point is, in words: "in the Kitchen, Surface", or "on Surface" out of doors. */
function whereIs(s, i) {
  const id = s.rt && s.rt.room ? s.rt.room[i] : 0, r = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null, level = levelName(at(i).z);
  return r && r.roofed ? t('military.inRoom', { room: roomName(s, id), level }) : t('military.outside', { level });
}
function orderText(s, o) {
  if (!o) return t('military.noStandingOrderOn', { place: s.bld.some((b) => b && b.def === 'barracks' && b.st === 'done') ? t('military.theBarracks') : drillSite(s) ? t('military.theYard') : t('military.theCentre') });
  if (o.kind === 'patrol') return t('military.onPatrol', { n: o.pts.length, where: whereIs(s, o.pts[0]) });
  return `${ORDER_TEXT[o.kind] || o.kind}${o.pts && o.pts.length ? ' ' + whereIs(s, o.pts[0]) : ''}.`;
}

/** The post tool: a station is one tap, a patrol 2 to 4 (Undo takes the last one back, Done sends them out). */
export function startPost(ctx, squad, kind) {
  const tl = ctx.startTool({ kind: 'pick', id: 'haul' }), s = ctx.s, patrol = kind === 'patrol', pts = [];
  const name = (squadList(s).find((q) => q.id === squad) || { name: '' }).name;
  const send = () => ctx.send({ t: 'order', kind, squad, pts: pts.slice() }, patrol ? t('military.patrollingPointsInA', { n: pts.length }) : t('military.stationedTheyStayThere'));
  Object.assign(tl, {
    kind: 'post', name, stroke: null, pending: null, preview: null, chips: () => [{ id: 'post-squad', icon: 'sword', label: name, on: true, act: () => {} }],
    canUndo: () => pts.length > 0, doUndo: () => { pts.pop(); ctx.refreshBar(); }, label: () => '',
    doneLabel: () => (patrol && pts.length >= 2 ? t('military.done') : t('military.cancel')),
    done: () => { if (patrol && pts.length >= 2) send(); },
    hintText: () => (!patrol ? t('military.tapTheGroundWhere') : pts.length ? t('military.pointsSet', { n: pts.length }) : t('military.tap2To4')),
    tap: (tile) => {
      const i = idx(tile.x, tile.y, tile.z | 0);
      if (!s.rt.walkCost[i]) { ctx.toast(t('military.nobodyCanStand'), 'bad'); return { ok: false, reason: 'closed' }; }
      if (pts.includes(i)) return { ok: true };
      pts.push(i);
      if (!patrol || pts.length >= 4) ctx.endTool(true);
      if (!patrol) send();
      return { ok: true };
    },
    strokeStart: () => { tl.stroke = { pan: true }; }, strokeMove: () => {}, strokeEnd: () => { tl.stroke = null; },
    draw: (g) => {
      const v = ctx.z ? ctx.z() : null, l = pts.map(at);
      g.save();
      g.strokeStyle = 'rgba(240, 200, 106, 0.9)'; g.lineWidth = 3; g.setLineDash([8, 6]);
      if (l.length > 1) { g.beginPath(); l.forEach((q, k) => g[k ? 'lineTo' : 'moveTo']((q.x + 0.5) * TILE, (q.y + 0.5) * TILE)); g.closePath(); g.stroke(); }
      g.setLineDash([]);
      for (const q of l) { g.fillStyle = v === null || q.z === v ? 'rgba(240, 200, 106, 0.55)' : 'rgba(240, 200, 106, 0.2)'; g.fillRect(q.x * TILE + 1, q.y * TILE + 1, TILE - 2, TILE - 2); g.strokeRect(q.x * TILE + 2, q.y * TILE + 2, TILE - 4, TILE - 4); }
      g.restore();
    },
  });
  ctx.refreshBar(); ctx.hint();
  return tl;
}

/** A row of a pick list: words, a line under them, a tick when it is the one. */
function pickRow(act, name, sub, on, fn, extra = {}) {
  const b = h('button.ec-row', { type: 'button', role: 'checkbox', 'aria-checked': on ? 'true' : 'false', 'data-act': act, ...extra },
    h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, h('span.ec-row-n', { text: name }), sub ? h('span.ec-row-help', { text: sub }) : null),
    on ? h('span', { html: icon('check'), 'aria-hidden': 'true', style: { color: 'var(--brass-hi)', display: 'inline-flex' } }) : null);
  onTap(b, fn);
  return b;
}
/** The number of the next squad nobody uses, or 0 when the hold may have no more. */
export function freeSquad(s) { const have = new Set(squadList(s).map((q) => q.id)); for (let n = 1; n <= maxSquads(s); n++) if (!have.has(n)) return n; return 0; }
/** Who is in squad `id`: every grown colonist, a tick on the members. A tap takes them in (with soldier duty) or out. */
export function openMembers(ctx, id) {
  const s = ctx.s, nameOf = (n) => (squadList(s).find((q) => q.id === n) || { name: t('military.newSquad') }).name;
  ctx.openSheet(t('military.whoIsIn'), (el) => {
    el.append(h('p.ec-note', { text: t('military.membersHelp', { squad: nameOf(id) }) }));
    for (const c of s.col) {
      if (c.hp.dead || !canSoldier(c)) continue;
      const on = c.squad === id, sub = [on ? null : c.squad ? t('military.inSquad', { squad: nameOf(c.squad) }) : null, topSkills(c)].filter(Boolean).join(' \u00b7 ');
      el.append(pickRow('squad-member', c.name, sub, on, () => {
        const r = ctx.send(on ? { t: 'squad', id, remove: [c.id] } : { t: 'squad', id, add: [c.id] }, on ? t('military.leaves', { name: shortName(s, c), squad: nameOf(id) }) : null);
        if (r && r.ok) { const duty = !on || !!(c.role && c.role.includes('soldier')); if (!!c.soldier !== duty) ctx.send({ t: 'soldier', colId: c.id, on: duty }, null, true); }
        if (r && r.ok && !on) ctx.toast(t('military.joins', { name: shortName(s, c), squad: nameOf(id) }));
        ctx.refreshSheet();
      }, { 'data-col': String(c.id) }));
    }
  }, { push: true, crumb: t('military.whoIsIn') });
}
/** What a uniform slot asks for: nothing, the best there is, or one kind (how many lie in store). */
function openSlot(ctx, sq, key, spec) {
  const s = ctx.s, have = (k) => { let n = 0; for (const it of s.items) if (it && it.k === k && !it.f) n += it.n || 1; return n; };
  ctx.openSheet(SLOT_LABEL[key], (el) => {
    const pick = (k) => { ctx.send({ t: 'squad', id: sq.id, uniform: { [key]: k === null ? null : [k, spec && spec[0] === k ? spec[1] : 0, null] } }); if (ctx.sheets && ctx.sheets.back) ctx.sheets.back(); else ctx.refreshSheet(); };
    el.append(pickRow('slot-none', t('military.none'), t('military.noneSub'), !spec, () => pick(null)), pickRow('slot-any', t('military.any'), t('military.anySub'), !!spec && spec[0] === 'any', () => pick('any')));
    for (const k of SLOT_KINDS[key]) { const n = have(k); el.append(pickRow('slot-' + k, kindName(k), n ? t('military.inStore', { n }) : t('military.noneInStore'), !!spec && spec[0] === k, () => pick(k))); }
  }, { push: true, crumb: SLOT_LABEL[key] });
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
  const squads = squadList(s);
  const lacks = uniformShortfall(s);
  if (lacks.length) el.append(h('div.ec-facts', null, ...lacks.map((x) => h('div.ec-fact.bad', null, h('span', { html: icon('shield') }), h('b', { text: x.text })))));
  if (!squads.length) {
    el.append(h('p.ec-note', { text: t('military.noSquadsYetGive') }), btn(t('military.makeSquad'), 'squad-new', () => openMembers(ctx, 1), '.primary'));
    battlesSection(el, ctx);   // v0.9 CMB
    return;
  }
  const season = seasonOf(s.tick);
  for (const sq of squads) {
    const e = squadMil(s, sq.id), u = uniformOf(s, sq.id), o = e ? e[3] : null;
    const card = h('section', { 'data-squad': String(sq.id), style: { borderTop: '1.5px solid var(--line)', marginTop: '8px', paddingTop: '4px' } });
    const names = sq.members.map((id) => s.col.find((x) => x.id === id)).filter(Boolean).map((c) => shortName(s, c)), out = sq.members.some((id) => { const c = s.col.find((x) => x.id === id); return c && c.drafted; });
    const head = h('button.ec-peek-head', { type: 'button', 'data-act': `sq${sq.id}-members`, 'aria-label': `${sq.name}. ${t('military.whoIsIn')}`, style: { width: '100%', textAlign: 'left' } }, h('span.ec-peek-ic', { html: icon('sword') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: sq.name }), squadDrilled(s, sq.id) ? h('span.ec-row-s', { text: t('military.drilled'), style: { color: 'var(--good)', fontWeight: '600' } }) : null),
        h('div.ec-peek-sub.ec-squad-names', { text: names.length ? names.join(', ') : t('military.nobodyYet') })), h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { color: 'var(--brass-hi)', display: 'inline-flex' } }));
    onTap(head, () => openMembers(ctx, sq.id));
    card.append(head);
    // the standing order
    card.append(h('p.ec-note', { text: orderText(s, o) }),
      h('div.ec-row', null,
        btn(t('military.station'), `sq${sq.id}-station`, () => startPost(ctx, sq.id, 'station')),
        btn(t('military.patrol'), `sq${sq.id}-patrol`, () => startPost(ctx, sq.id, 'patrol')),
        !refugeDoors(s).length ? null : btn(t('military.refuge'), `sq${sq.id}-refuge`, () => { ctx.send({ t: 'order', kind: 'defendRefuge', squad: sq.id }, t('military.theyStandAtThe')); ctx.refreshSheet(); }),
        o ? btn(t('military.relieve'), `sq${sq.id}-relieve`, () => { ctx.send({ t: 'order', kind: 'hold', squad: sq.id }, t('military.relievedOffDutyAt')); ctx.refreshSheet(); }) : null,
        out ? retreatButton(ctx, sq.id) : null));   // v0.9 CMB: Retreat to the Safe area (COMBAT2 only)
    // the uniform
    const grid = h('div.ec-facts');
    for (const key of UNIFORM_KEYS) {
      const spec = u[key];
      const b = h('button.ec-fact.ec-tap', { type: 'button', 'data-act': `sq${sq.id}-u-${key}`, 'aria-label': `${SLOT_LABEL[key]}: ${spec ? kindName(spec[0]) : t('military.none')}`, style: { minHeight: '44px', width: '100%', background: 'none', border: 'none', borderBottom: '1px solid rgba(201, 151, 62, 0.12)', padding: '0', font: 'inherit' } },
        h('span', { text: SLOT_LABEL[key] }), h('b', { text: spec ? kindName(spec[0]) : t('military.none'), style: { marginLeft: 'auto' } }), h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: '0 0 auto', display: 'inline-flex', marginLeft: '8px' } }));
      onTap(b, () => openSlot(ctx, sq, key, spec));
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
  const free = freeSquad(s);
  if (free) el.append(btn(t('military.makeAnother'), 'squad-new', () => openMembers(ctx, free)), h('p.ec-note', { text: t('military.upToSquadsNew', { n: maxSquads(s) }) }));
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
