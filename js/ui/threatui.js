// Threats in the UI (owner I; doc 9.4, 9.5, 10.1, 10.6): the threat chip, the omen letter, the
// Imminent slowdown, the raid peek card and the drafted orders. Every view comes from H's read-only
// warnings.js (threatViews / threatChip / omenText); every change is a command (draft, order).
//   chipView(s)              -> { text, label, stage, hours, tone } | null   for the top bar chip
//   threatWatch(s)           -> { poll() -> [{ kind: 'sighted' | 'imminent' | 'active' | 'end', view }] }
//                               stage changes seen since the last poll (UI memory; letters already
//                               shown are remembered per colony in localStorage 'ec2.letters.<id>')
//                               C1.7 (owner decision): there are no omens. threatWatch never reports one and chipView
//                               shows no chip for a threat nobody has seen; omenLetter stays only for old callers.
//   omenLetter(ctx, v, first)   the omen letter (a card sheet): text, edge, hours; the first one carries
//                               the coach lines on warnings, drafting and light (10.9, day 2 18:00)
//   foeAt(s, wx, wy, zoom)   the nearest hostile within 22 pt of a world point, or null
//   draftAll(ctx) / orderDrafted(ctx, target)   the draft and order commands for every drafted colonist
//   raidPeek(ctx, sel)       the raid peek card: composition, Draft all, Jump to edge
import { h, icon, onTap } from './kit.js';
import { TILE } from '../game/core/grid.js';
import { TICKS_PER_MIN } from '../game/core/time.js';
import { nemesisCard, nemesisOf, faceThreat } from './letters.js';
import { fullName } from '../game/threat/nemesis.js';
import { incidentDef } from '../game/threat/incidents.js';
import { linksOf, mechState, isLever, isGate } from '../game/world/mechanisms.js';
import { structDef } from '../game/world/defs.js';
import { threatViews, threatChip, omenText, composition } from '../game/threat/warnings.js';
import { D, zS, W, PLANE, getBit } from '../game/core/grid.js';
import { plural, foeName } from '../game/threat/battlelog.js';
import { draftableIds } from '../game/people/draft.js';
import { DATA as CAUSES } from '../data/causes.js';
import { levelText } from '../game/tools/levels.js';
import { levelName } from './levels.js';
import { t as $t } from './strings.js';
import { areas2On, insideOn } from '../game/world/areas.js';   // v0.8 ZON
import { toggleInside } from './zonesui.js';   // v0.8 ZON

// ---- Stage Z3.5: threats on levels (EMBERCROWN-FORTRESS.md 4.x, 2.10) ---------------------------------
//   threatZ(v)               the level (absolute z) a threat is on, or enters at (its edge voxel); null at D = 1
//   causeName(s, v)          the live cause behind a threat ("Woken seep", "Opened cavern"), or null
//   routeChevrons(s, v?)     where the route preview changes level: [{ i (voxel), x, y, from, to }]
//   leverLinks(s, id)        a lever's linked gates with their levels; leverActs(ctx, b) its peek actions
const CAUSE_NAME = Object.freeze(Object.fromEntries(CAUSES.cause.map((c) => [c.id, c.name])));
export function threatZ(v) {
  if (D <= 1 || !v) return null;
  if (v.at) return v.at.z;
  return v.edge ? (v.edge.z !== undefined ? v.edge.z : 0) : zS;
}
export function causeName(s, v) {
  if (!v) return null;
  const e = s.st.queue.find((q) => q.id === v.id || q.raid === v.id);
  const r = s.raids.find((q) => q.id === v.id);
  const c = (e && e.cause) || (r && r.cause) || null;
  return c ? CAUSE_NAME[c[0]] || null : null;
}
const zOf = (i) => (i / PLANE) | 0;
/** Level changes along a route (the stair chevrons). v: a threat view; default the first one still on its way. */
export function routeChevrons(s, v = null) {
  if (D <= 1) return [];
  const view = v || threatViews(s).find((q) => (q.stage === 'sighted' || q.stage === 'imminent') && q.route && q.route.length > 1);
  const r = view && view.route;
  if (!r || r.length < 2) return [];
  const out = [];
  for (let j = 1; j < r.length; j++) {
    const a = zOf(r[j - 1]), b = zOf(r[j]);
    if (a === b) continue;
    const p = r[j - 1] % PLANE, q = r[j] % PLANE;
    out.push({ i: r[j - 1], x: p % W, y: (p / W) | 0, from: a, to: b });   // leaving level a toward b
    out.push({ i: r[j], x: q % W, y: (q / W) | 0, from: b, to: a, back: true });   // arriving: back toward where it came from
  }
  return out;
}

/** The chip: "Hollow horde: 14 h" shortened to fit (icon + "14h"); aria label in full. */
export function chipView(s) {
  const v = threatChip(s);
  // C1.7 (owner decision): no omens. A threat nobody has seen yet (a legacy hold's 'omen' stage) has no chip.
  if (!v || v.stage === 'omen') return null;
  // the last hour counts in minutes (play-test: "1h" stood still from 20:00 to the arrival at 21:00)
  const mins = Math.max(0, Math.ceil((v.arriveTick - s.tick) / TICKS_PER_MIN));
  const short = v.stage === 'active' ? 'here' : v.stage === 'retreat' ? 'fleeing' : mins < 60 ? `${mins}m` : `${v.hours}h`;
  const tone = v.stage === 'active' || v.stage === 'imminent' ? 'bad' : v.stage === 'retreat' ? '' : 'warn';
  const label = v.stage === 'active' ? $t('threatui.onTheMap', { name: v.name, v1: v.onMap ? ': ' + v.onMap : '' }) : v.stage === 'retreat' ? $t('threatui.fleeingAtDawn', { name: v.name }) : $t('threatui.inFromThe', { name: v.name, v1: mins < 60 ? mins + ' minutes' : v.hours + ' hours', v2: v.edge ? v.edge.word : 'edge' });
  const z = threatZ(v), cause = causeName(s, v);
  const deep = z !== null && z < zS;   // from below: the level says where to look; on a hill it only puzzled ("4h +3")
  const lvl = z !== null ? levelName(z) : '';
  // v0.9.6: below ground an active threat shows just its level ("here -3" ran out of its pill on a phone); the red chip says it is here
  return { text: deep ? (v.stage === 'active' ? levelText(z) : `${short} ${levelText(z)}`) : short, label: label + (lvl ? `, ${lvl}` : '') + (cause ? $t('threatui.cause', { cause }) : ''), stage: v.stage, hours: v.hours, tone, view: v, z, cause };
}

const LKEY = (s) => 'ec2.letters.' + (s.id || 'colony');
function loadSeen(s) { try { const v = JSON.parse(localStorage.getItem(LKEY(s)) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
function saveSeen(s, v) { try { localStorage.setItem(LKEY(s), JSON.stringify(v.slice(-40))); } catch (_) { /* private mode */ } }

/** Stage changes of the warned and live threats since the last poll. */
export function threatWatch(s) {
  const stages = new Map(), last = new Map();   // last: the latest view of each threat (the end toast names its kind)
  const seen = new Set(loadSeen(s));
  // what is already on the map when the shell opens is not news (a continued colony)
  for (const v of threatViews(s)) stages.set(v.id, v.stage);
  return {
    seen,
    poll() {
      const out = [];
      const now = threatViews(s);
      const ids = new Set();
      for (const v of now) {
        ids.add(v.id);
        const was = stages.get(v.id);
        // C1.7 (owner decision): no omen letters; a threat is news once it is sighted, an hour away, or on the map
        if (was !== v.stage && (v.stage === 'sighted' || v.stage === 'imminent' || v.stage === 'active')) out.push({ kind: v.stage, view: v });
        stages.set(v.id, v.stage); last.set(v.id, v);
      }
      for (const [id] of stages) if (!ids.has(id)) { stages.delete(id); out.push({ kind: 'end', view: last.get(id) || { id } }); last.delete(id); }
      return out;
    },
    markSeen(id) { seen.add(id); saveSeen(s, [...seen]); },
  };
}

/** Is this the colony's first omen (no major in the history yet)? */
export const firstOmen = (s) => !s.st.history.some((x) => x.cat === 'major') && s.raids.filter((r) => r.stage !== 'warned').length === 0;

/** How to meet each kind of threat (by the incident's first tag): one short paragraph on every omen
 *  after the first, so each new raid kind is explained the first time it comes (X 2.7 play-test: the
 *  reaver omen offered braziers, which only matter against the Hollow). */
export const TACTICS = Object.freeze({
  hollow: $t('threatui.theHollowComeFor'),
  breach: $t('threatui.theHollowComeUp'),
  rift: $t('threatui.aRiftSpawnsHollow'),
  reaver: $t('threatui.reaversComeByDay'),
  thief: 'Thieves grab the most valuable stacks and run for the edge. Draft and cut them off; a strongbox holds them up three times as long.',
  beast: $t('threatui.maddenedBeastsHuntYour'),
  sapper: 'Sappers dig through rock and walls toward your stores; their planned tunnel shows on the route. Meet them where it comes out.',
  siege: $t('threatui.aSiegeCampSets'),
});
const HOLLOWISH = new Set(['hollow', 'breach', 'rift']);
const tagOf = (v) => { const d = incidentDef(v.inc); const t = (d && d.tags) || []; return t.find((x) => TACTICS[x]) || null; };
/** The one-line order on the Imminent toast, by kind (X 2.7 play-test: a thief's toast said "hold by the fire"). */
const SHORT = Object.freeze({
  hollow: $t('threatui.draftEveryoneAndHold'), breach: $t('threatui.draftEveryoneAndHold2'), rift: $t('threatui.draftAGuardAnd'),
  reaver: $t('threatui.draftYourFightersBehind'), thief: $t('threatui.draftAFewTo'), beast: $t('threatui.draftEveryoneTogetherIn'),
  sapper: $t('threatui.draftEveryoneWhereTheir'), siege: $t('threatui.draftEveryoneAndBreak'),
});
export const imminentAdvice = (v) => SHORT[tagOf(v)] || SHORT.beast;   // v0.9.3: an untagged raid: together in a doorway (was the Hollow's fire)
/** The raid-over toast: the Hollow flee, the others are gone (v0.9.3: an untagged raid no longer says Hollow).
 *  v0.11 ARC: 'undraft' only while somebody is drafted. */
export const endText = (v, s = null) => (tagOf(v) && HOLLOWISH.has(tagOf(v)) ? $t('threatui.theHollowAreGone') : s && !draftedIds(s).length ? $t('arc.raidOver') : $t('threatui.theRaidIsOver'));

/** The omen letter (10.6: a card sheet with text and choices). onClose() resumes the speed. */
export function omenLetter(ctx, v, opts = {}) {
  const s = ctx.s;
  const first = opts.first !== undefined ? opts.first : firstOmen(s);
  // (no omens since C1.7: the sheet is titled by the threat's own name, the old 'Omen: ...' string is retired)
  ctx.openSheet(nemesisOf(s, v) ? fullName(nemesisOf(s, v)) : v.name, (el) => {
    el.classList.add('ec-letter');
    el.append(h('div.ec-letter-ic', { html: icon('omen') }), h('p.ec-letter-t', { text: omenText(s, v) }));
    const facts = h('div.ec-facts');
    const row = (k, val) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: val })));
    row($t('threatui.arrivesIn'), $t('threatui.hours', { hours: v.hours }));
    row($t('threatui.from'), $t('threatui.the', { v1: v.edge ? v.edge.word : 'edge' }));
    if (threatZ(v) !== null) row($t('threatui.level'), levelName(threatZ(v)));
    if (causeName(s, v)) row($t('threatui.cause2'), causeName(s, v));
    if (v.size) row($t('threatui.size'), v.size.text);
    if (v.prey !== null && v.prey !== undefined) { const c = s.col.find((x) => x.id === v.prey); if (c) row($t('threatui.huntingFor'), c.name); }
    el.append(facts);
    // the nemesis omen card (9.10): a returning enemy leads this raid
    const nem = nemesisOf(s, v);
    if (nem) el.append(h('h3.ec-sub', { text: $t('threatui.ledByANemesis') }), nemesisCard(ctx, nem));
    // the first omen teaches the raid before its buttons (play-test: "Got it" was tapped before the text was seen)
    if (first) {
      el.append(h('h3.ec-sub', { text: $t('threatui.theFirstNight') }),
        h('p.ec-bio-d', { text: 'The chip at the top counts down. The red marker on the map edge shows where they come from; their route shows a few hours before.' }),
        h('p.ec-bio-d', { text: $t('threatui.theyComeForThe') }),
        h('p.ec-bio-d', { text: $t('threatui.whenTheyAreClose') }));
    }
    const tag = tagOf(v);
    if (!first && tag) el.append(h('h3.ec-sub', { text: $t('threatui.howToMeetThem') }), h('p.ec-bio-d', { text: TACTICS[tag] }));
    const acts = h('div.ec-peek-acts');
    const btn = (label, act, fn) => { const b = h('button.ec-act', { type: 'button', 'data-act': act, text: label }); onTap(b, fn); acts.append(b); };
    btn($t('threatui.showTheEdge'), 'letter-edge', () => { ctx.closeSheet(); jumpToEdge(ctx, v); });
    // braziers only matter against the Hollow (light hurts them); other raids get the draft
    if (!tag || HOLLOWISH.has(tag)) btn($t('threatui.braziers'), 'letter-braziers', () => { ctx.closeSheet(); ctx.startTool({ kind: 'place', def: 'brazier' }); });
    else if (ctx.draftAll) btn($t('threatui.draftAll'), 'letter-draft', () => { ctx.closeSheet(); ctx.draftAll(); });
    btn($t('threatui.gotIt'), 'letter-ok', () => ctx.closeSheet());
    el.append(acts);
  }, { onClose: opts.onClose, letter: true, detent: 'medium' });
  faceThreat(ctx, v);   // 11 item 27 (W1.9)
}

/** Centre the camera on the threat: its first foe on the map, else where its road first comes into ground the hold has seen, else its edge marker. */
export function jumpToEdge(ctx, v) {
  if (!v) return false;
  const go = (x, y, z) => { if (D > 1 && ctx.setLevel) ctx.setLevel(z); ctx.centerOn(x, y); return true; };
  if (v.at) return go(v.at.x, v.at.y, v.at.z);
  const L = ctx.s.L, i = L && L.fog && v.route ? v.route.find((k) => getBit(L.fog, k)) : undefined;
  if (i !== undefined) return go((i % W + 0.5) * TILE, (((i % PLANE) / W | 0) + 0.5) * TILE, zOf(i));
  return v.edge ? go((v.edge.x + 0.5) * TILE, (v.edge.y + 0.5) * TILE, threatZ(v)) : false;
}

/** The nearest hostile within 22 pt (screen) of a world point. */
export function foeAt(s, wx, wy, zoom) {
  const r = Math.max(22 / Math.max(0.05, zoom), 14);
  let best = null, bd = r * r;
  for (const f of s.foes) { const d = (f.x - wx) ** 2 + (f.y - wy) ** 2; if (d <= bd) { bd = d; best = f; } }
  return best;
}

/** Who else can be drafted: never a child, the downed or someone in a break (one of them refused the whole draft). */
const undrafted = (s) => { const on = draftedIds(s); return draftableIds(s).filter((id) => !on.includes(id)); };
/** Bring the drafted into view when none of them is: the next tap is an order, and it is given on the map. */
function showDrafted(ctx, ids) {
  const cam = ctx.cam, l = ctx.s.col.filter((c) => ids.includes(c.id)), z = ctx.z ? ctx.z() : 0;
  if (!l.length || !cam || !ctx.centerOn) return;
  if (l.some((c) => (c.z | 0) === z && Math.abs(c.x - cam.x) * cam.zoom < cam.vw / 2 && Math.abs(c.y - cam.y) * cam.zoom < cam.vh / 2)) return;
  if (D > 1 && ctx.setLevel) ctx.setLevel(l[0].z | 0);
  ctx.centerOn(l[0].x, l[0].y);
}
/** Draft everyone who can fight. Returns the command result. */
export function draftAll(ctx) {
  const ids = undrafted(ctx.s), on = draftedIds(ctx.s);
  if (!ids.length) {
    // all already drafted: still select them, so the next tap on the ground orders the group (play-test)
    if (on.length) { ctx.select({ kind: 'drafted' }); showDrafted(ctx, on); ctx.toast($t('threatui.everyoneWhoCanFight')); }
    else ctx.toast($t('threatui.nobodyCanBeDrafted'));
    return null;
  }
  const r = ctx.send({ t: 'draft', colIds: ids, on: true }, ids.length === 1 ? $t('threatui.drafted') : $t('threatui.draftedTapTheGround', { length: ids.length }));
  if (r && r.ok) { ctx.select({ kind: 'drafted' }); showDrafted(ctx, [...on, ...ids]); }
  return r;
}
export const draftedIds = (s) => s.col.filter((c) => c.drafted && !c.hp.dead).map((c) => c.id);
/** The hostile on the map an Attack button means: `id` while it stands, else the one nearest the drafted (their level first). */
function foeToAttack(s, ids, id = null) {
  const on = s.raids.filter((r) => r.stage === 'active').flatMap((r) => r.members), l = s.foes.filter((f) => on.includes(f.id) && !(f.st && f.st.down));
  const c = s.col.find((x) => ids.includes(x.id));
  const far = (f) => (f.id === id ? -1 : (f.x - c.x) ** 2 + (f.y - c.y) ** 2 + ((f.z | 0) === (c.z | 0) ? 0 : 1e9));
  return c && l.length ? l.reduce((a, b) => (far(b) < far(a) ? b : a)) : null;
}
/** The Attack action: the drafted go for that hostile, and stay selected for the next order. */
function attackAct(ctx, ids, foe) {
  return [$t('threatui.attack'), () => {
    const r = orderDrafted(ctx, ids, { foe });
    if (!r || !r.ok) return;
    ctx.select({ kind: 'drafted' });
    ctx.toast($t('threatui.attacking', { n: ids.length, foe: foeName(foe.kind) }));
  }, 'attack'];
}

/** Order the drafted colonists in the selection: move to a tile, or attack a hostile. */
export function orderDrafted(ctx, ids, target) {
  if (!ids.length) return null;
  const cmd = target.foe ? { t: 'order', colIds: ids, kind: 'attack', target: { id: target.foe.id, kind: 'foe' } } : { t: 'order', colIds: ids, kind: 'move', target: target.z === undefined ? { x: target.x, y: target.y } : { x: target.x, y: target.y, z: target.z } };   // at D > 1 the level shown (4.4)
  const r = ctx.send(cmd, null, true);
  if (r && r.ok) ctx.orderLine(ids, target);
  else ctx.toast($t('threatui.theyCannotGoThere', { v1: r && r.reason ? ': ' + r.reason : '' }), 'bad');
  return r;
}

/** What the drafted are doing, in a few words: "Going for the reaver captain", "Holding where they stand", or how to order them. */
function ordersText(s, ids) {
  const jobs = s.col.filter((c) => ids.includes(c.id)).map((c) => c.job).filter((j) => j && j.type === 'order');
  const foe = jobs.map((j) => (j.order === 'attack' ? s.foes.find((f) => f.id === j.foe) : null)).find(Boolean);
  return foe ? $t('threatui.goingFor', { foe: foeName(foe.kind) }) : $t('threatui.tapTheGroundTo');
}
/** Who comes: "2 reavers and a reaver captain" once counted, "about 12: reaver, wolf" from afar. */
function whoText(v) {
  if (v.comp) { const l = v.comp.map((c) => plural(foeName(c.id), c.n)); return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || ''; }
  return !v.size ? '' : v.types && v.size.n === 1 ? plural(v.types[0].toLowerCase(), 1) : v.size.text + (v.types ? `: ${v.types.join(', ').toLowerCase()}` : '');
}
/** "Here in 4 hours, from the north"; in minutes for the last hour. */
export function whenText(s, v) {
  const m = Math.max(0, Math.ceil((v.arriveTick - s.tick) / TICKS_PER_MIN)), edge = v.edge ? v.edge.word : 'edge';
  return m < 60 ? $t('threatui.inMinutes', { n: m, edge }) : $t('threatui.inHours', { n: v.hours, edge });
}
/** Peek card content for a raid ({ kind: 'raid', id, foe? }) or the drafted group ({ kind: 'drafted' }). */
export function threatPeek(ctx, sel) {
  const s = ctx.s, ids = draftedIds(s), more = undrafted(s).length;
  if (sel.kind === 'drafted') {
    if (!ids.length) return null;
    const names = ids.map((id) => s.col.find((c) => c.id === id).name.split(' ')[0]), foe = foeToAttack(s, ids);
    const head = h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon('sword') }),
      h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: ids.length === 1 ? $t('threatui.drafted2', { v1: names[0] }) : $t('threatui.drafted3', { length: ids.length }) })),
        h('div.ec-peek-sub', { text: ordersText(s, ids) })));
    return { head, acts: [
      ...(foe ? [attackAct(ctx, ids, foe)] : more ? [[$t('threatui.draftAll'), () => draftAll(ctx), 'draft-all']] : []),
      [$t('threatui.hold'), () => ctx.send({ t: 'order', colIds: ids, kind: 'hold' }, $t('threatui.holdingTheyStrikeWhat')), 'hold'],
      [$t('threatui.undraft'), () => { ctx.send({ t: 'draft', colIds: ids, on: false }, $t('threatui.backToWork')); ctx.closePeek(); }, 'undraft-all'],
    ] };
  }
  const views = threatViews(s);
  const v = views.find((x) => x.id === sel.id) || views[0];
  if (!v) return null;
  const z = threatZ(v), who = whoText(v), here = v.stage === 'active' || v.stage === 'retreat', foe = v.stage === 'active' ? foeToAttack(s, ids, sel.foe) : null;
  const when = v.stage === 'active' ? $t('threatui.onTheMap2', { who }) : v.stage === 'retreat' ? $t('threatui.fleeingAtDawn2', { who }) : whenText(s, v) + (who ? `: ${who}` : '');
  const sub = `${when}${z !== null && z < zS ? ` · ${levelName(z)}` : ''}`;
  const head = h('div.ec-peek-head', null, h('span.ec-peek-ic.bad', { html: icon('horde') }),
    h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: v.name })), h('div.ec-peek-sub.ec-ux2-peekline', { text: sub })));
  return { head, body: !here && v.why ? h('p.ec-note', { text: v.why }) : null, acts: [
    ...(foe ? [attackAct(ctx, ids, foe)] : []),
    ...(!foe || more ? [[$t('threatui.draftAll'), () => draftAll(ctx), 'draft-all']] : []),
    [here ? $t('threatui.showThem') : $t('threatui.showWhere'), () => jumpToEdge(ctx, v), 'jump-edge'],
    ...(foe && more ? [] : [areas2On() ? [insideOn(s) ? $t('zon2.insideBack') : $t('zon2.insideAct'), () => { toggleInside(ctx); ctx.closePeek(); }, 'all-inside']   // v0.8 ZON: Everyone inside in Close's place
      : [$t('threatui.close'), () => ctx.closePeek(), 'close-peek']]),
  ] };
}

/** Composition text of a raid's members on the map (for toasts). */
export function raidText(s, raid) {
  const kinds = raid.members.map((id) => { const f = s.foes.find((x) => x.id === id); return f ? f.kind : null; }).filter(Boolean);
  return composition(kinds).map((c) => `${c.n} ${c.name}`).join(', ');
}

// ---- the lever-link UI (Z3.5; 2.8 Z3: a link is a building pair, so a lever may sit on any level) -------
const MODE_WORD = ['closed', $t('threatui.heldOpen'), 'locked'];
const LEVER_R = 24;   // tiles: link candidates within this square radius, on any level
const bname = (b) => { const d = structDef(b.def); return (d && d.name) || b.def; };
/** A lever's linked gates, doors, floodgates and bridges: [{ b, name, z, level }], sorted by id. */
export function leverLinks(s, id) {
  return linksOf(s, id).map((b) => ({ b, name: bname(b), z: b.z | 0, level: D > 1 ? levelName(b.z | 0) : null }));
}
/** Unlinked gates a lever could take (near it in plan, any level), nearest first then id. */
export function linkCandidates(s, id, max = 6) {
  const lv = s.bld[id];
  if (!lv) return [];
  const out = [];
  for (const b of s.bld) {
    if (!b || b.id === id || !isGate(b) || b.link === id) continue;
    const d = Math.max(Math.abs(b.x - lv.x), Math.abs(b.y - lv.y));
    if (d > LEVER_R) continue;
    out.push({ b, d: d + Math.abs((b.z | 0) - (lv.z | 0)) });
  }
  out.sort((p, q) => p.d - q.d || p.b.id - q.b.id);
  return out.slice(0, max).map(({ b }) => ({ b, name: bname(b), z: b.z | 0, level: D > 1 ? levelName(b.z | 0) : null, linked: b.link !== null && b.link !== undefined }));
}
/** Extra peek actions for a finished lever: Pull, Links. [label, fn, act] rows (peek.js appends them). */
export function leverActs(ctx, b) {
  if (!b || b.st !== 'done' || !isLever(b)) return [];
  return [
    [$t('threatui.pull'), () => { ctx.send({ t: 'lever', bId: b.id }, null, true, (r) => { if (r && r.ok) ctx.toast($t('threatui.leverPulledGates', { v1: MODE_WORD[r.mode] || 'closed' })); else ctx.toast($t('threatui.itWillNotMove', { v1: r && r.reason ? ': ' + r.reason : '' }), 'bad'); }); }, 'lever-pull'],
    [$t('threatui.links'), () => openLeverLinks(ctx, b.id), 'lever-links'],
  ];
}
/** The lever sheet: its mode, each linked gate with its level (Go switches the view there), Unlink, and the
 *  candidates to Link. Every change is a command (lever, link). */
export function openLeverLinks(ctx, id) {
  const s = ctx.s;
  const go = (b) => { ctx.closeSheet(); if (D > 1 && ctx.setLevel) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 0.5) * TILE, (b.y + 0.5) * TILE); };
  const btn = (text, act, fn) => { const e = h('button.ec-act', { type: 'button', 'data-act': act, text, style: { padding: '0 14px' } }); onTap(e, fn); return e; };
  const refresh = () => (ctx.refreshSheet ? ctx.refreshSheet() : null);
  ctx.openSheet($t('threatui.leverLinks'), (el) => {
    const lv = s.bld[id];
    if (!lv) { el.append(h('p', { text: $t('threatui.theLeverIsGone') })); return; }
    el.append(h('p.ec-lever-t', { text: $t('threatui.holdsItsGatesA', { v1: MODE_WORD[mechState(s, id)] || 'closed', v2: D > 1 ? ` · ${levelName(lv.z | 0)}` : '' }) }));
    el.append(btn($t('threatui.pullTheLever'), 'lever-pull', () => { ctx.send({ t: 'lever', bId: id }, null, true); refresh(); }));
    const rowOf = (x, acts) => h('div.ec-lever-row', { style: { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', flexWrap: 'wrap' } },
      h('span', { style: { flex: '1 1 140px', fontSize: 'var(--fs-2)' }, text: x.level !== null ? `${x.name} · ${x.level}` : x.name }), ...acts);
    const ls = leverLinks(s, id);
    el.append(h('h3', { text: ls.length ? $t('threatui.linked') : $t('threatui.nothingLinkedYet') }));
    for (const x of ls) el.append(rowOf(x, [btn($t('threatui.go'), 'lever-go', () => go(x.b)), btn($t('threatui.unlink'), 'lever-unlink', () => { ctx.send({ t: 'link', bId: x.b.id, to: null }, $t('threatui.unlinked'), true); refresh(); })]));
    const cs = ls.length < 4 ? linkCandidates(s, id) : [];
    if (cs.length) el.append(h('h3', { text: $t('threatui.linkAGate') }));
    for (const x of cs) el.append(rowOf(x, [btn($t('threatui.go'), 'lever-go', () => go(x.b)), btn(x.linked ? $t('threatui.moveLink') : $t('threatui.link'), 'lever-link', () => { const r = ctx.send({ t: 'link', bId: x.b.id, to: id }, null, true); if (!(r && r.ok)) ctx.toast($t('threatui.cannotLink', { v1: r && r.reason ? ': ' + r.reason : '' }), 'bad'); refresh(); })]));
  });
}
