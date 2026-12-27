// The tavern sheet (docs/TAVERN.md 3, step T.5; owner I). Hold > Tavern: the location's state, its keeper, kegs and
// rules (Tavern), the guests under its roof (Guests), its performers, instruments and dance floor (Stage) and the
// hold's named works (Works). Read-only views of K's colony/tavern.js and colony/works.js and of the guests (K
// visitors.js); every change is a command (A: tavDefine, tavName, tavRule, tavPost, tavRoom; tavNight once it exists).
//   tavUi(s)                    the tavern views are on: flags.js TAVERN (or ?tavern=1), or the hold has a tavern record
//   tavernPane(el, ctx)         the Hold sheet's Tavern tab (holdui.js); before a location exists: "Choose a room"
//   openTavern(ctx, sub, locId) the Hold sheet on its Tavern tab, on sub 'tavern' | 'guests' | 'stage' | 'works'
//   tavPeek(ctx, rid)           the peek card's tavern line and button for room rid (peek.js), or null
//   workEntries(s), workYearLines(s), workCard(el, s, key)   the Annals' works (annals.js)
//   requestNote(el, ctx, l)     a guest request letter's link to the Guests tab (letters.js)
// Taps (3): the sheet in 2 (Hold, Tavern); a keeper in 2 from it (Keeper row, a name), a performer in 3 (Stage,
// Assign, a name); a request in 1 from its letter (letters.js choices).
// UI memory only (never saved): the sub-tab, the location shown and the works' sort.
// t-keys: tav.sub.* tav.open.* tav.hours.* tav.need.* tav.form.* tav.why.* tav.band.* tav.skill.*
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { empty, tiles } from './widgets.js';
import { def } from '../game/core/content.js';
import { COMMANDS } from '../game/core/commands.js';
import { dayOf } from '../game/core/time.js';
import { gateOpen } from '../data/schema.js';
import { TAV, TIERS, FORMS, REQUESTS } from '../data/tavern.js';
import { fillText, letterById } from '../game/threat/letters.js';
import { roomInfo, roomById } from '../game/world/rooms.js';
import { level } from '../game/people/skills.js';
import { legendRecords, parseLegend } from '../game/colony/legends.js';
import {
  tavRec, locsOf, locById, locRoom, defineWhy, ruleOf, perfCap, postOf, locView, roomWhy, rentedRooms, tierNeed,
} from '../game/colony/tavern.js';
import { worksOf, workById, workKey, workSubjectName, isKnown } from '../game/colony/works.js';
import { sceneOf } from '../game/people/perform.js';
import { colBand } from '../game/people/drink.js';
import { VISITOR_KINDS, CIV_VISITOR_KINDS } from '../data/visitors.js';
import { realmOf } from './threatsheet.js';

export const TAV_KEY = 'tavern';
const SUBS = Object.freeze(['tavern', 'guests', 'stage', 'works']);
const mem = { sub: 'tavern', loc: null, sort: 'fame' };
const row44 = { minHeight: '44px' };
const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;
const colOf = (s, id) => (id === null || id === undefined ? null : s.col.find((c) => c && c.id === id) || null);
const text = (id, vars) => { const d = def('text', id); return d ? fillText(d.text, vars) : ''; };
const formName = (f) => t('tav.form.' + (FORMS.some((x) => x.id === f) ? f : 'song'));
const chev = () => h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', width: '20px', display: 'inline-flex' } });

/** The tavern views are on: the TAVERN flag (or ?tavern=1), or the hold already keeps a tavern record. */
export const tavUi = (s) => gateOpen('TAVERN') || !!tavRec(s);

/** The guests staying at location loc (K visitors.js; T.4 binds v.loc, an older visitor by its hall's room). */
export function guestsOf(s, loc) {
  const L = (s.colony && Array.isArray(s.colony.visitors)) ? s.colony.visitors : [];
  return L.filter((v) => v && (v.loc === loc.id || (v.loc === undefined && v.at === loc.at)));
}

/** The Hold sheet on its Tavern tab. */
export async function openTavern(ctx, sub = null, locId = null) {
  if (sub && SUBS.includes(sub)) mem.sub = sub;
  if (locId !== null) mem.loc = locId;
  const { openHold } = await import('./holdui.js');
  openHold(ctx, TAV_KEY);
}

// ---- small pieces ------------------------------------------------------------------------------------------------
function rowBtn(act, lines, fn, extra = {}) {
  const b = h('button.ec-row', { type: 'button', 'data-act': act, ...extra, style: { ...row44, alignItems: 'flex-start' } },
    h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, ...lines), chev());
  onTap(b, fn);
  return b;
}
const main = (s) => h('span.ec-row-n', { text: s, style: { overflowWrap: 'anywhere' } });
const help = (s) => h('span.ec-row-help', { text: s });
function seg(label, opts, cur, act, pick) {
  const g = h('div.ec-seg', { role: 'radiogroup', 'aria-label': label });
  for (const [k, lab] of opts) {
    const on = k === cur;
    const b = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': `${act}-${k}`, text: lab });
    onTap(b, () => pick(k));
    g.append(b);
  }
  return g;
}
function swRow(act, label, sub, on, tap) {
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': act },
    h('span.ec-row-n', null, label, h('span.ec-row-help', { text: sub })), h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => { const now = b.getAttribute('aria-checked') !== 'true'; if (tap(now) !== false) b.setAttribute('aria-checked', now ? 'true' : 'false'); });
  return b;
}
const back = (ctx) => { try { if (ctx.sheets && ctx.sheets.back) { ctx.sheets.back(); return; } } catch (_) { /* fall through */ } ctx.refreshSheet(); };
function roomWords(s, info) {
  const r = def('room', info.role), tr = def('roomTier', info.tier);
  return t('tav.roomWord', { role: r ? r.name : info.role, tier: tr ? tr.name : info.tier });
}

// ---- the pane ----------------------------------------------------------------------------------------------------
/** The Hold sheet's Tavern tab. */
export function tavernPane(el, ctx) {
  const s = ctx.s, box = h('div.ec-tavern', { 'data-pane': 'tavern' });
  el.append(box);
  const locs = locsOf(s);
  if (!locs.length) { choosePane(box, ctx); return; }
  const loc = locById(s, mem.loc) || locs[0];
  mem.loc = loc.id;
  if (locs.length > 1) box.append(seg(t('tav.which'), locs.map((l) => [String(l.id), l.name]), String(loc.id), 'tav-loc', (k) => { mem.loc = +k; ctx.refreshSheet(); }));
  const n = guestsOf(s, loc).length;
  box.append(tiles([{ ic: 'house', label: t('mx.tav.place'), value: loc.name }, { ic: 'pop', label: t('mx.tav.guests'), value: n, tone: n ? 'good' : '' }, { ic: 'crown', label: t('mx.tav.tier'), value: (loc.tier | 0) + 1 }]));
  const labs = { tavern: t('tav.sub.tavern'), guests: n ? t('tav.guestsN', { n }) : t('tav.sub.guests'), stage: t('tav.sub.stage'), works: t('tav.sub.works') };
  box.append(seg(t('hold.tab.tavern'), SUBS.map((k) => [k, labs[k]]), mem.sub, 'tav-sub', (k) => { mem.sub = k; ctx.refreshSheet(); }));
  const body = h('div', { 'data-sub': mem.sub });
  box.append(body);
  if (mem.sub === 'guests') guestsSub(body, ctx, loc);
  else if (mem.sub === 'stage') stageSub(body, ctx, loc);
  else if (mem.sub === 'works') worksSub(body, ctx);
  else tavernSub(body, ctx, loc);
}

/** No location yet: the rooms that can become one ("Choose a room"). */
function choosePane(box, ctx) {
  const s = ctx.s;
  box.append(h('h3.ec-sub', { text: t('tav.choose') }), h('p.ec-note', { text: t('tav.chooseHelp') }));
  // furnished rooms of the right role (a bare cave pocket reads as a hall: skipped), best first
  const rooms = (s.rt && s.rt.rooms) || [], fit = [];
  for (let id = 1; id < rooms.length; id++) {
    if (!roomById(s, id)) continue;
    let info = null;
    try { info = roomInfo(s, id); } catch (_) { info = null; }
    if (info && TAV.roles.includes(info.role) && info.contents.length) fit.push(info);
  }
  fit.sort((a, b) => TAV.roles.indexOf(a.role) - TAV.roles.indexOf(b.role) || b.tierIdx - a.tierIdx || a.id - b.id);
  const shown = Math.min(12, fit.length);
  for (const info of fit.slice(0, 12)) {
    const id = info.id, why = defineWhy(s, id), at = roomById(s, id).first;
    if (why) { box.append(h('div.ec-row', { 'data-row': 'tav-room', style: row44 }, h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, main(roomWords(s, info)), help(t('tav.why.' + why))))); continue; }
    box.append(rowBtn('tav-define', [main(roomWords(s, info)), help(t('tav.makeIt'))], () => {
      const r = ctx.send({ t: 'tavDefine', at }, t('tav.defined'));
      if (r && r.ok) { mem.sub = 'tavern'; mem.loc = r.id || null; }
      ctx.refreshSheet();
    }, { 'data-room': String(id) }));
  }
  if (!shown) box.append(empty('house', t('mx.tav.noneTitle'), t('tav.noRooms')));
}

// ---- Tavern ------------------------------------------------------------------------------------------------------
function tavernSub(el, ctx, loc) {
  const s = ctx.s, v = locView(s, loc), tier = loc.tier | 0, nx = TIERS[tier + 1] || null;
  const name = h('div.ec-row', { style: { ...row44, gap: '8px' } }, h('b.ec-row-n', { text: v.name, style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere' } }));
  const rn = h('button.ec-act', { type: 'button', 'data-act': 'tav-rename', text: t('tav.rename') });
  onTap(rn, () => openRename(ctx, loc));
  name.append(rn);
  el.append(name);
  if (v.closed) el.append(h('div.ec-row.warn', { 'data-row': 'tav-closed', style: row44 }, main(t('tav.closed'))));
  // the tier, renown toward the next floor, and what the next tier still needs
  const top = nx ? nx.renown : TAV.renown.max, pct = Math.max(0, Math.min(100, Math.round((v.renown * 100) / Math.max(1, top))));
  const bar = h('span', { 'aria-hidden': 'true', style: { flex: '1 1 auto', height: '10px', minWidth: '60px', background: 'var(--line, #3a3128)', borderRadius: '3px', overflow: 'hidden' } },
    h('i', { style: { display: 'block', height: '100%', width: pct + '%', background: 'var(--gold, #c9973e)' } }));
  el.append(h('div.ec-row', { 'data-row': 'tav-tier', style: { ...row44, gap: '8px' } }, h('b', { text: v.tier }), bar, h('span', { text: t('tav.renown', { n: v.renown, m: top }) })));
  if (nx) {
    const need = tierNeed(s, loc, tier + 1);
    const what = need ? t('tav.need.' + need, { n: TIERS[tier + 1].needs[need] || 0, room: TIERS[tier + 1].needs.room || '' }) : v.renown < nx.renown ? t('tav.need.renown', { n: nx.renown - v.renown }) : t('tav.need.ready');
    el.append(h('p.ec-note', { 'data-row': 'tav-next', text: t('tav.next', { tier: nx.name, what }) }));
  }
  // keeper, kegs, drink and cups
  const kp = colOf(s, loc.keeper);
  el.append(rowBtn('tav-keeper', [main(kp ? t('tav.keeperIs', { name: kp.name, n: level(kp, 'social') }) : t('tav.noKeeper')), help(t('tav.keeperHelp'))], () => openPicker(ctx, loc, 'keeper')));
  const kegs = v.kegs.length ? v.kegs.map((k) => t('tav.keg', { what: k.drink ? (def('item', k.drink) || { name: k.drink }).name : t('tav.empty'), n: k.n, m: TAV.keg.units })).join(', ') : t('tav.noKegs');
  el.append(h('div.ec-row', { 'data-row': 'tav-kegs', style: row44 }, h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, main(t('tav.kegs')), help(kegs))));
  el.append(h('div.ec-row' + (v.shortOfCups ? '.warn' : ''), { 'data-row': 'tav-drink', style: row44 }, h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, main(t('tav.drink', { days: v.drinkDays })), help(v.shortOfCups ? t('tav.cupsShort', { n: v.vessels, m: Math.ceil(v.seats / TAV.cupsPerSeats), seats: v.seats }) : t('tav.cupsOk', { n: v.vessels, seats: v.seats })))));
  // the rules
  el.append(h('h3.ec-sub', { text: t('tav.rules') }));
  el.append(h('div.ec-row-help', { text: t('tav.openTo'), style: { margin: '4px 0' } }));
  el.append(seg(t('tav.openTo'), TAV.rules.open.map((k) => [k, t('tav.open.' + k)]), TAV.rules.open[ruleOf(loc, 'open')], 'tav-open', (k) => rule(ctx, loc, 'open', TAV.rules.open.indexOf(k))));
  el.append(h('div.ec-row-help', { text: t('tav.hours'), style: { margin: '8px 0 4px' } }));
  el.append(seg(t('tav.hours'), TAV.rules.hours.map((k) => [k, t('tav.hours.' + k)]), TAV.rules.hours[ruleOf(loc, 'hours')], 'tav-hours', (k) => rule(ctx, loc, 'hours', TAV.rules.hours.indexOf(k))));
  el.append(swRow('tav-perform', t('tav.mayPerform'), t('tav.mayPerformHelp'), ruleOf(loc, 'perform') === 1, (on) => rule(ctx, loc, 'perform', on ? 1 : 0, false)));
  el.append(swRow('tav-drunk', t('tav.serveDrunk'), t('tav.serveDrunkHelp'), ruleOf(loc, 'drunk') === 1, (on) => rule(ctx, loc, 'drunk', on ? 1 : 0, false)));
  el.append(rowBtn('tav-rooms', [main(t('tav.rent', { n: v.rooms })), help(t('tav.rentHelp', { beds: v.beds, cap: v.guestCap }))], () => openRooms(ctx, loc)));
  if ('tavNight' in COMMANDS) {
    const b = h('button.ec-btn', { type: 'button', 'data-act': 'tav-night', style: { minHeight: '44px', width: '100%', marginTop: '10px' } }, h('span.ec-btn-label', { text: t('tav.night') }));
    onTap(b, () => { ctx.send({ t: 'tavNight', loc: loc.id }, t('tav.nightSet')); ctx.refreshSheet(); });
    el.append(b);
  }
}
function rule(ctx, loc, key, value, refresh = true) {
  const r = ctx.send({ t: 'tavRule', loc: loc.id, rule: key, value });
  if (refresh) ctx.refreshSheet();
  return !!(r && r.ok);
}
function openRename(ctx, loc) {
  ctx.openSheet(t('tav.rename'), (el) => {
    const inp = h('input.ec-input', { type: 'text', value: loc.name, maxLength: String(TAV.nameMax), 'aria-label': t('tav.rename'), 'data-act': 'tav-name-input', style: { width: '100%', minHeight: '44px', fontSize: '16px', boxSizing: 'border-box' } });
    const ok = h('button.ec-btn', { type: 'button', 'data-act': 'tav-name-save', style: { minHeight: '44px', width: '100%', marginTop: '10px' } }, h('span.ec-btn-label', { text: t('tav.save') }));
    onTap(ok, () => { const n = String(inp.value || '').trim(); if (n) ctx.send({ t: 'tavName', loc: loc.id, name: n.slice(0, TAV.nameMax) }, t('tav.renamed', { name: n })); back(ctx); });
    el.append(inp, ok);
  }, { push: true });
}
/** Keeper or performer: the hold's adults, best first (Social for the keeper, Art for a performer). */
function openPicker(ctx, loc, post) {
  const s = ctx.s, skill = post === 'keeper' ? 'social' : 'art';
  ctx.openSheet(post === 'keeper' ? t('tav.pickKeeper') : t('tav.pickPerf'), (el) => {
    if (post === 'keeper' && loc.keeper !== null) {
      el.append(rowBtn('tav-pick-none', [main(t('tav.noKeeperPick'))], () => { ctx.send({ t: 'tavPost', loc: loc.id, post, colId: loc.keeper, on: false }, t('tav.keeperCleared')); back(ctx); }));
    }
    const cols = s.col.filter((c) => alive(c) && !(c.age !== undefined && c.age < 18)).sort((a, b) => level(b, skill) - level(a, skill) || a.id - b.id);
    for (const c of cols) {
      const p = postOf(s, c.id);
      const sub = !p ? t('tav.free') : p.post === 'keeper' ? t('tav.isKeeper', { tavern: p.loc.name }) : t('tav.isPerf', { tavern: p.loc.name });
      el.append(rowBtn('tav-pick', [main(t('tav.pickRow', { name: c.name, skill: t('tav.skill.' + skill), n: level(c, skill) })), help(sub)], () => {
        const r = ctx.send({ t: 'tavPost', loc: loc.id, post, colId: c.id }, post === 'keeper' ? t('tav.keeperSet', { name: c.name }) : t('tav.perfSet', { name: c.name }));
        if (r && r.ok === false && post === 'perf') ctx.toast(t('tav.perfFull'));
        back(ctx);
      }, { 'data-col': String(c.id) }));
    }
  }, { push: true });
}
/** Rented rooms: those let now (tap: release) and the bedrooms and bunk rooms that could be (tap: rent). */
function openRooms(ctx, loc) {
  const s = ctx.s;
  ctx.openSheet(t('tav.roomsTitle'), (el) => {
    const let0 = rentedRooms(s, loc);
    el.append(h('p.ec-note', { text: t('tav.roomsHelp') }));
    for (const r of let0) {
      const info = roomInfo(s, r.room);
      el.append(rowBtn('tav-room-off', [main(info ? roomWords(s, info) : t('tav.aRoom')), help(t('tav.roomLet', { beds: r.beds }))], () => { ctx.send({ t: 'tavRoom', loc: loc.id, at: r.at, on: false }); ctx.refreshSheet(); }));
    }
    const rooms = (s.rt && s.rt.rooms) || [];
    let n = 0;
    for (let id = 1; id < rooms.length && n < 12; id++) {
      if (!roomById(s, id) || roomWhy(s, loc, id)) continue;
      const info = roomInfo(s, id);
      n++;
      el.append(rowBtn('tav-room-on', [main(roomWords(s, info)), help(t('tav.roomRent'))], () => { ctx.send({ t: 'tavRoom', loc: loc.id, at: roomById(s, id).first, on: true }); ctx.refreshSheet(); }));
    }
    if (!let0.length && !n) el.append(h('p.ec-note', { text: t('tav.noBedrooms') }));
  }, { push: true });
}

// ---- Guests ------------------------------------------------------------------------------------------------------
function kindName(k) {
  const d = VISITOR_KINDS.find((x) => x.id === k) || CIV_VISITOR_KINDS.find((x) => x.id === k);
  return (d && d.name) || String(k || '').replace(/_/g, ' ');
}
/** The realm record (threatsheet.js realmOf: loaded once per world; the open sheet redraws when it lands), or null. */
function realmNow(ctx) {
  try { return realmOf(ctx.s, () => { try { if (ctx.sheets && ctx.sheets.isOpen()) ctx.sheets.render(true); } catch (_) { /* closed */ } }); } catch (_) { return null; }
}
const siteOf = (R, id) => { if (!(R && R.tables && Number.isInteger(id))) return null; const L = R.tables.sites || [], x = L[id]; return x && (x.id === undefined || x.id === id) ? x : L.find((y) => y && y.id === id) || null; };
/** The request a guest is waiting on (K visitors.js: v.req is the letter id while it waits), or null. */
function pendingReq(s, g) {
  if (!(Number.isInteger(g.req) && g.req >= 0)) return null;
  const l = letterById(s, g.req);
  const rq = l && l.data ? REQUESTS.find((x) => x.id === l.data.req) : null;
  return rq ? { l, rq } : null;
}
const rented = (g) => Number.isInteger(g.room) && g.room >= 0;
function guestsSub(el, ctx, loc) {
  const s = ctx.s, v = locView(s, loc), G = guestsOf(s, loc), R = realmNow(ctx), day = dayOf(s.tick);
  el.append(h('div.ec-row', { 'data-row': 'tav-guests', style: row44 }, main(t('tav.guestsOf', { n: G.length, m: v.guestCap, beds: v.beds, bench: TAV.rent.benchGuests }))));
  if (!G.length) el.append(h('p.ec-note', { text: t('tav.noGuests') }));
  for (const g of G) {
    const site = siteOf(R, g.site);
    const who = site ? t('tav.guestOf', { name: g.name, kind: kindName(g.kind), site: site.name }) : t('tav.guestKind', { name: g.name, kind: kindName(g.kind) });
    const stay = Math.max(1, (g.leave | 0) - (g.day | 0)), d = Math.min(stay, day - (g.day | 0) + 1);
    const lines = [main(who), help(t('tav.guestStay', { d, n: stay, where: rented(g) ? t('tav.inRoom') : t('tav.onBench') }))];
    const pr = pendingReq(s, g);
    if (pr) lines.push(h('span.ec-row-help', { text: t('tav.asks', { what: pr.rq.name.replace(/^Ask /, '').toLowerCase() }), style: { color: 'var(--gold, #c9973e)' } }));
    el.append(rowBtn('tav-guest', lines, () => openGuest(ctx, loc, g), { 'data-guest': String(g.id) }));
  }
  const roads = rowBtn('tav-roads', [main(t('tav.roads'))], async () => { try { const W = await import('./worldui.js'); W.openWorld(ctx, W.ROADS_KEY); } catch (_) { /* no world */ } });
  el.append(roads);
}
function openGuest(ctx, loc, g) {
  const s = ctx.s;
  ctx.openSheet(g.name, (el) => {
    const R = realmNow(ctx), site = siteOf(R, g.site);
    el.append(h('p.ec-bio-d', { text: site ? t('tav.guestOf', { name: g.name, kind: kindName(g.kind), site: site.name }) : t('tav.guestKind', { name: g.name, kind: kindName(g.kind) }) }));
    if (g.why) el.append(h('p.ec-bio-d', { text: typeof g.why === 'string' ? g.why : t('tav.cameFor') }));
    const heard = (Array.isArray(g.heard) ? g.heard : []).map((id) => workById(s, id)).filter(Boolean);
    if (heard.length) el.append(h('p.ec-bio-d', { text: t('tav.heard', { list: heard.map((w) => w.name).join(', ') }) }));
    const pr = pendingReq(s, g);
    if (pr) {   // the waiting request: its letter, answered there in 1 tap
      const b = h('button.ec-btn', { type: 'button', 'data-act': 'tav-guest-req', style: { minHeight: '44px', width: '100%', marginTop: '10px' } }, h('span.ec-btn-label', { text: t('tav.answer', { what: pr.rq.name }) }));
      onTap(b, async () => { const Lt = await import('./letters.js'); Lt.openChoice(ctx, pr.l); });
      el.append(b);
    }
    const mark = typeof g.told === 'string' ? g.told : null;
    const ms = mark && /^ws\d+$/.test(mark) ? siteOf(R, +mark.slice(2)) : null;
    if (ms) {
      el.append(h('p.ec-bio-d', { text: t('tav.told', { place: ms.name }) }));
      const b = h('button.ec-btn', { type: 'button', 'data-act': 'tav-guest-map', style: { minHeight: '44px', marginTop: '10px' } }, h('span.ec-btn-label', { text: t('tav.showOnMap') }));
      onTap(b, async () => { try { const W = await import('./worldui.js'); W.openWorld(ctx, 'map', { select: { rx: ms.x, ry: ms.y } }); } catch (_) { /* no world */ } });
      el.append(b);
    }
  }, { push: true });
}

// ---- Stage -------------------------------------------------------------------------------------------------------
function stageSub(el, ctx, loc) {
  const s = ctx.s;
  let sc = null;
  try { sc = sceneOf(s, loc); } catch (_) { sc = null; }
  const [a, b] = TAV.hours[TAV.rules.hours[ruleOf(loc, 'hours')]];
  el.append(h('div.ec-row', { 'data-row': 'tav-stage', style: row44 }, main(t('tav.tonight', { a, b: b + 1 }))));
  el.append(h('h3.ec-sub', { text: t('tav.performers', { n: loc.perf.length, m: perfCap(loc) }) }));
  for (const id of loc.perf) {
    const c = colOf(s, id);
    if (!c) continue;
    const band = colBand(s, c);
    const r = h('div.ec-row', { 'data-row': 'tav-perf', style: { ...row44, gap: '8px' } },
      h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, main(t('tav.pickRow', { name: c.name, skill: t('tav.skill.art'), n: level(c, 'art') })), band ? help(t('tav.band.' + band)) : null));
    const x = h('button.ec-act', { type: 'button', 'data-act': 'tav-perf-off', text: t('tav.remove') });
    onTap(x, () => { ctx.send({ t: 'tavPost', loc: loc.id, post: 'perf', colId: id, on: false }, t('tav.perfOff', { name: c.name })); ctx.refreshSheet(); });
    r.append(x);
    el.append(r);
  }
  if (loc.perf.length < perfCap(loc)) {
    const add = h('button.ec-btn', { type: 'button', 'data-act': 'tav-perf-add', style: { minHeight: '44px', width: '100%' } }, h('span.ec-btn-label', { text: t('tav.assign') }));
    onTap(add, () => openPicker(ctx, loc, 'perf'));
    el.append(add);
  }
  const ins = sc && sc.insts.length ? sc.insts.map((i) => (def('item', i.k) || { name: i.k }).name).join(', ') : t('tav.noInst');
  el.append(h('div.ec-row', { 'data-row': 'tav-inst', style: row44 }, h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, main(t('tav.instruments')), help(ins))));
  el.append(h('div.ec-row', { 'data-row': 'tav-floor', style: row44 }, h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, main(t('tav.floor')), help(sc && sc.floor ? t('tav.floorYes') : t('tav.floorNo')))));
  const last = Array.isArray(loc.last) ? loc.last : null;   // K: [workId | -1, form, by, q, listeners, day] (T.5 request)
  if (last) {
    const w = last[0] >= 0 ? workById(s, last[0]) : null, by = colOf(s, last[2]);
    el.append(h('p.ec-note', { 'data-row': 'tav-last', text: t('tav.last', { what: w ? w.name : formName(last[1]), by: by ? by.name : t('tav.someone'), q: last[3] | 0, n: last[4] | 0 }) }));
  }
}

// ---- Works -------------------------------------------------------------------------------------------------------
function worksSub(el, ctx) {
  const s = ctx.s, L = worksOf(s).slice();
  L.sort(mem.sort === 'new' ? (a, b) => b.day - a.day || b.id - a.id : (a, b) => (b.fame | 0) - (a.fame | 0) || b.q - a.q || a.id - b.id);
  el.append(h('div.ec-row', { 'data-row': 'tav-works', style: { ...row44, gap: '8px' } }, main(t('tav.worksN', { n: L.length }))));
  el.append(seg(t('tav.sort'), [['fame', t('tav.sortFame')], ['new', t('tav.sortNew')]], mem.sort, 'tav-sort', (k) => { mem.sort = k; ctx.refreshSheet(); }));
  if (!L.length) el.append(h('p.ec-note', { text: t('tav.noWorks') }));
  const R = realmNow(ctx);
  for (const w of L.slice(0, 40)) {
    const by = colOf(s, w.by), sites = (w.heard || []).map((id) => siteOf(R, id)).filter(Boolean).map((x) => x.name);
    const lines = [main(t('tav.workRow', { name: w.name, form: formName(w.form), q: w.q | 0 })), help(t('tav.workBy', { name: by ? by.name : t('tav.someone'), fame: w.fame | 0 }))];
    if (sites.length) lines.push(help(t('tav.knownIn', { list: sites.join(', ') })));
    el.append(rowBtn('tav-work', lines, () => openWork(ctx, w), { 'data-work': workKey(w) }));
  }
}
function openWork(ctx, w) { ctx.openSheet(w.name, (el) => workCard(el, ctx.s, workKey(w), ctx), { push: true }); }

/** A work's card (the Works tab and the Annals' entry for key wk<id36>). Nothing for a forgotten work. */
export function workCard(el, s, key, ctx = null) {
  const w = worksOf(s).find((x) => workKey(x) === key);
  if (!w) return false;
  const by = colOf(s, w.by), R = ctx ? realmNow(ctx) : null;
  const facts = h('div.ec-facts', { 'data-work': key });
  const fact = (k, v) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: v })));
  fact(t('tav.card.form'), formName(w.form) + (w.inst ? t('tav.card.for', { inst: (def('item', w.inst) || { name: w.inst }).name.toLowerCase() }) : ''));
  fact(t('tav.card.by'), by ? by.name : t('tav.someone'));
  fact(t('tav.card.on'), workSubjectName(s, w));
  fact(t('tav.card.quality'), String(w.q | 0));
  fact(t('tav.card.fame'), isKnown(w) ? t('tav.card.known', { n: w.fame | 0 }) : String(w.fame | 0));
  fact(t('tav.card.perf'), String(w.perf | 0));
  const sites = (w.heard || []).map((id) => siteOf(R, id)).filter(Boolean).map((x) => x.name);
  if (sites.length) fact(t('tav.card.heard'), sites.join(', '));
  el.append(facts);
  return true;
}
/** Annals index entries for the kept works (annals.js annalsIndex). */
export function workEntries(s) {
  if (!tavRec(s)) return [];
  return worksOf(s).map((w) => { const by = colOf(s, w.by); return { key: workKey(w), name: w.name, sub: t('tav.card.sub', { form: formName(w.form), name: by ? by.name : t('tav.someone') }), day: w.day, group: 'work' }; });
}
/** The Annals' Years lines of composed works (every 'wk' record, kept or forgotten). */
export function workYearLines(s) {
  const out = [];
  if (!tavRec(s)) return out;
  for (const str of legendRecords(s)) {
    if (!str.startsWith('wk')) continue;
    const r = parseLegend(str), key = str.split(/[.~]/)[0], w = worksOf(s).find((x) => workKey(x) === key);
    const by = w ? colOf(s, w.by) : null;
    const line = w ? text('tav_annals_work', { name: by ? by.name : t('tav.someone'), work: w.name, form: formName(w.form).toLowerCase(), subject: workSubjectName(s, w) }) : (r.text || '');
    if (line) out.push({ day: r.day, text: line, key });
  }
  return out;
}

// ---- peek card and letters ---------------------------------------------------------------------------------------
/** The tavern line and button of a room's peek card: { sub, act: [label, fn, act] } or null. */
export function tavPeek(ctx, rid) {
  const s = ctx.s;
  if (!rid || !tavUi(s)) return null;
  const loc = locsOf(s).find((l) => locRoom(s, l) === rid);
  if (loc) {
    const sub = t('tav.peek', { name: loc.name, tier: TIERS[loc.tier | 0].name, n: guestsOf(s, loc).length });
    return { sub, act: [t('tav.open'), () => { ctx.closePeek && ctx.closePeek(); openTavern(ctx, 'tavern', loc.id); }, 'tav-open'] };
  }
  let why = 'room';
  try { why = defineWhy(s, rid); } catch (_) { why = 'room'; }
  if (why) return null;
  const at = roomById(s, rid).first;
  return { sub: null, act: [t('tav.make'), () => { const r = ctx.send({ t: 'tavDefine', at }, t('tav.defined')); if (r && r.ok) { ctx.closePeek && ctx.closePeek(); openTavern(ctx, 'tavern', r.id || null); } }, 'tav-make'] };
}
/** True for a guest request letter (K visitors.js requestFor: data { k: 'tavreq', visitorId, req, buttons }). */
export const isRequest = (l) => !!(l && l.data && l.data.k === 'tavreq');
/** Under a guest request letter: where they stay (a 44 pt row to the Guests tab). */
export function requestNote(el, ctx, l) {
  if (!isRequest(l)) return;
  const v = ((ctx.s.colony && ctx.s.colony.visitors) || []).find((x) => x && x.id === l.data.visitorId);
  const loc = v ? locById(ctx.s, v.loc) : null;
  if (!loc) return;
  el.append(rowBtn('tav-req-guests', [main(t('tav.reqAt', { tavern: loc.name }))], () => openTavern(ctx, 'guests', loc.id)));
}
