// Alchemy on the screen (v0.10.3 AUI; docs/SYSTEMS-V10.md stage 4): say what a mixture should do and how you will use it,
// and the bench makes it. UI only: it reads js/game/colony/alchemy.js and js/game/threat/alchfight.js and sends commands.
//   THE BENCH (billsui.js)
//   alchBench(el, ctx, b, ui)     the Alchemist's bench: the effects, then the uses, then one button; the mixer. null: not one;
//                                 'top': its first screen, the bills follow; 'all': it filled the tab
//   mixBillName(bl), mixBillLine(bl), mixBillHave(s, bl), chemicals(s, recipes)     its bills in words, its other recipes
//   openBook(ctx, o)              the recipe book: search, filter by effect, a star to pin; o.onPick(key)
//   A MIXTURE IN WORDS
//   mixView(s, key, way)          { key, name, say, facts, known, hint, effects }
//   planFor(s, aspect, way)       the best mixture for an effect and a use, with its cost: what step two shows
//   costOf(s, key, way)           { ok, why, needs: [{ k, m, name, have, want, ok }] }
//   mixItemName(k, m)             'Flask of healing mist' for a stack that carries a mixture, or null
//   mixThumb(k, m, size)          its picture
//   WHERE IT GOES
//   gearMixes(el, ctx, c)         the flasks and arrows someone carries (colonistui.js gear tab)
//   openMixPicker(ctx, o)         what is in stock or in the book, for one use; o: { title, ways, cur, onPick(key | null) }
//   squadMixRows(card, ctx, id)   the squad kit's rows 'Flasks: Healing mist' and 'Arrows: Hare-shape' (military.js)
//   engineAct(ctx, b), engineBody(ctx, b), engineRow(ctx, b)     a siege engine's Load (peek.js, defenceplanui.js)
//   personBody(ctx, c)            what a mixture did to someone, and Throw and Drink, on their map card (peek.js)
//   startThrow(ctx, colId, key)   tap where it should land
//   WHAT IT DID
//   stateBody(s, e), foeStates(s, sel)     'Asleep, 2 h left' for a person or animal, and for a raid (peek.js, battleui.js)
//   THE GUIDE
//   alchGuideArt(id)              the pictures of the articles rule.alchemy and rule.concoctions
// t-keys: alch.*
import { h, onTap, icon, clear } from './kit.js';
import { t, has, list } from './strings.js';
import { def, structDef } from '../game/core/content.js';
import { itemThumb } from './thumbs.js';
import { secHead, pill, irow, empty } from './widgets.js';
import { TICKS_PER_HOUR, TICKS_PER_MIN, TICKS_PER_DAY } from '../game/core/time.js';
import { TILE, W, PLANE, idx, inB, tileOfW } from '../game/core/grid.js';
import { BASE, INGREDIENT, DELIVERY } from '../data/alchemy.js';
import { hasTech } from '../game/colony/research.js';
import * as ART from '../engine/art/alchemy2.js';
import * as MIX from '../game/colony/alchemy.js';
import * as FIGHT from '../game/threat/alchfight.js';

// ---- what the sim answers -----------------------------------------------------------------------------------------------
let R = MIX, F = FIGHT, A = ART;
/** The rules (colony/alchemy.js), the fight (threat/alchfight.js) and the art (art/alchemy2.js). Tests bind stand-ins. */
export function bindAlch(rules, fight, art) { if (rules) R = rules; if (fight) F = fight; if (art) A = art; }
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const ask = (M, fn, ...a) => (M && typeof M[fn] === 'function' ? safe(() => M[fn](...a)) : null);

/** The twelve things a mixture can do, in the order the bench shows them, and the use the bench offers first for each. */
export const EFFECTS = Object.freeze([
  ['heal', 'throw'], ['blast', 'siege'], ['frost', 'throw'], ['sleep', 'throw'], ['change', 'shot'], ['haste', 'drink'],
  ['stoneskin', 'drink'], ['fear', 'throw'], ['acid', 'shot'], ['smoke', 'throw'], ['glow', 'throw'], ['fire', 'throw'],
].map(([id, way]) => Object.freeze({ id, way })));
/** v0.11.0 MUI: the five that work in machines (Chemistry): a canister carries them. */
export const MACHINE_FX = Object.freeze(['seal', 'filter', 'purify', 'clean', 'cool'].map((id) => Object.freeze({ id, way: 'machine' })));
const ALL_FX = Object.freeze([...EFFECTS, ...MACHINE_FX]);
const isMachineFx = (id) => MACHINE_FX.some((e) => e.id === id);
/** The uses: what the player calls it, the delivery it makes. The fifth, 'machine', opens with Chemistry (waysNow). */
export const WAYS = Object.freeze([['drink', 'potion'], ['throw', 'flask'], ['shot', 'coated'], ['siege', 'vessel'], ['machine', 'canister']].map(([id, delivery]) => Object.freeze({ id, delivery })));
const wayOf = (id) => WAYS.find((w) => w.id === id) || WAYS[1];
/** v0.11.0 MUI: may this row (a use, a base, an ingredient) be used yet? The second age waits for Chemistry. */
const usable = (s, row) => !!row && (!row.age || row.age === 1 || (!!s && ask(R, 'usable', s, row) === true));
export const chemOn = (s) => usable(s, DELIVERY.canister);
const waysNow = (s) => WAYS.filter((w) => usable(s, DELIVERY[w.delivery]));
const wayFor = (delivery) => (WAYS.find((w) => w.delivery === delivery) || WAYS[1]).id;
/** Glyphs until a picture of its own is there. */
const FX_IC = Object.freeze({ heal: 'heart', blast: 'nova', frost: 'deepcold', sleep: 'moon', change: 'mystery', haste: 'fast', stoneskin: 'shield', fear: 'skull', acid: 'wx.rain', smoke: 'wx.fog', glow: 'beacon', fire: 'flame', seal: 'wall', filter: 'wind', purify: 'ov.water', clean: 'hammer', cool: 'deepcold' });
const WAY_IC = Object.freeze({ drink: 'food', throw: 'up', shot: 'sword', siege: 'tower', machine: 'gear' });
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const low = (x) => (x ? x.charAt(0).toLowerCase() + x.slice(1) : x);
export const fxName = (id) => t('alch.fx.' + id);
export const wayName = (id) => t('alch.way.' + id);

/** A picture for an effect, a use, a base or an item: AART's art, else the item's own, else a glyph. */
function pic(kind, id, size = 28) {
  const c = ask(A, 'alchIcon', kind, id, size);
  if (c) return c;
  return h('span.ec-alch-ic', { html: icon(kind === 'fx' ? FX_IC[id] || 'mystery' : kind === 'way' ? WAY_IC[id] || 'crate' : 'crate'), 'aria-hidden': 'true' });
}

/** The picture of a thing that goes in: its own art; else, for the many without any, what it does (a heart for honey). */
function stuffArt(k, m, size) {
  const d = def('item', k), own = d ? itemThumb(d, size, m || null) : null;
  if (own) return own;
  const b = Object.values(BASE).find((x) => x.k === k), g = Object.values(INGREDIENT).find((x) => x.k === k && (x.m || null) === (m || null));
  if (g && !(b && !m && b.k === k && g.k !== k)) return pic('fx', g.aspect, size);
  return b ? pic('base', b.id, size) : pic('way', k === 'bolt' ? 'shot' : 'throw', size);
}

// ---- a mixture in words ----------------------------------------------------------------------------------------------------
const infoOf = (key) => (key ? ask(R, 'mixInfo', key) : null);
export const mixNameOf = (key) => { const n = ask(R, 'mixName', key); return n || t('alch.mix.some'); };
const TILES = (n) => t('alch.num.tiles', { n });
/** Ticks as a person says them: '40 min', '2 h', '1 day'. */
export function spanWord(ticks) {
  const n = Math.max(0, ticks | 0);
  if (n < TICKS_PER_HOUR) return t('alch.num.min', { n: Math.max(1, Math.ceil(n / TICKS_PER_MIN)) });
  if (n < TICKS_PER_DAY) return t('alch.num.h', { n: Math.round(n / TICKS_PER_HOUR) });
  return t('alch.num.d', { n: Math.round(n / TICKS_PER_DAY) });
}
const lastsOf = (e) => (e.ticks ? e.ticks | 0 : e.hours ? e.hours * TICKS_PER_HOUR : 0);
/** An effect a mixture has, for a use: { id, name, strength, facts: ['3 of 5', '2 tiles', '40 min'] }. */
function effectView(e, way) {
  const facts = [], r = way === 'drink' || way === 'machine' ? 0 : e.radius | 0, l = lastsOf(e);
  if (r > 0) facts.push(TILES(r));
  if (l > 0) facts.push(spanWord(l));
  return { id: e.aspect, name: fxName(e.aspect), strength: Math.max(1, Math.min(5, e.strength | 0)), facts };
}
/** A mixture for the screen, or null: { key, name, say, base, ings, effects, known, hint, good, harms, lights }. */
export function mixView(s, key, way = 'throw') {
  const m = infoOf(key);
  if (!m) return null;
  const known = ask(R, 'knows', s, key) !== false;
  const say = ask(R, 'mixSay', key, wayOf(way).delivery) || m.words || '';
  return { key, name: m.name || mixNameOf(key), say, base: m.base, ings: m.ings || [], effects: (m.effects || []).map((e) => effectView(e, way)), known, hint: known ? null : ask(R, 'hintOf', s, m.base, m.ings) || t('alch.mix.noHint'), good: !!m.good, harms: !!m.harms, lights: !!m.lights };
}
const matName = (m) => { const d = m ? def('material', m) : null; return d ? d.name : ''; };
/** What an ingredient is called: 'Garnet', 'Glowcap'. */
export function stuffName(k, m = null) {
  const mn = m ? matName(m) : '';
  if (mn && (k === 'cutgem' || k === 'gem' || k === 'roughgem')) return mn;
  const d = def('item', k), n = d ? d.name : cap(String(k));
  return mn ? `${mn} ${low(n)}` : n;
}
/** The cost of one batch and what is missing: { ok, why, needs: [{ k, m, name, have, want, ok }] }. */
export function costOf(s, key, way) {
  const c = ask(R, 'canMake', s, wayOf(way).delivery, key) || { ok: false, why: null, needs: [] };
  const needs = (c.needs || []).map((n) => ({ k: n.k, m: n.m || null, name: n.name || stuffName(n.k, n.m), have: n.have | 0, want: n.want | 0, ok: (n.have | 0) >= (n.want | 0) }));
  return { ok: !!c.ok, why: c.why || null, needs, makes: c.makes || DELIVERY[wayOf(way).delivery].makes, never: !!c.never };
}
/** What the button makes: a mixture nobody has made yet is tried as a flask first, whatever its use will be; one for machines in a canister. */
const tryAs = (v, way) => { if (!v || v.known) return way; const l = (ask(R, 'firstWays', v.key) || ['flask']).map(wayFor); return l.includes(way) ? way : l[0] || 'throw'; };   // v0.11.0 MUI: firstWays
/** The best mixture for an effect and a use: { key, view, cost } or { key: null, why }. */
export function planFor(s, aspect, way) {
  const b = ask(R, 'bestFor', s, aspect, wayOf(way).delivery), key = b && typeof b === 'object' ? b.key : b;
  if (!key) return { key: null, why: (b && b.why) || t('alch.no.' + (has(`alch.no.${aspect}.${way}`) ? `${aspect}.${way}` : 'way')) };   // t-keys: alch.no.*
  const view = mixView(s, key, way);
  return { key, view, cost: costOf(s, key, tryAs(view, way)) };
}

// ---- a stack that carries a mixture -------------------------------------------------------------------------------------------
const mixOf = (it) => ask(R, 'mixOf', it);
/** 'Flask of healing mist', or null for a stack with no mixture. it: a stack or a bundle ({ k, m }). */
export function mixItemName(k, m) {
  const key = mixOf({ k, m });
  if (!key) return null;
  const way = wayOfItem(k);
  return t('alch.item.' + (way || 'other'), { mix: low(mixNameOf(key)), item: (def('item', k) || { name: '' }).name });
}
/** The use an item kind is for, or null when it is not a delivery. */
export function wayOfItem(k) { const d = Object.values(DELIVERY).find((x) => x.item === k); return d ? wayFor(d.id) : null; }
const itemOfWay = (way) => DELIVERY[wayOf(way).delivery].item;
/** Every mixture of a use that stands in stock: [{ key, n }], most first. */
export function mixStock(s, way) {
  const k = itemOfWay(way), n = new Map();
  if (k) for (const it of s.items) if (it && !it.f && it.k === k) { const key = mixOf(it); if (key) n.set(key, (n.get(key) || 0) + it.n); }
  return [...n.entries()].map(([key, c]) => ({ key, n: c })).sort((a, b) => b.n - a.n || (a.key < b.key ? -1 : 1));
}
const stockOf = (s, way, key) => { const e = mixStock(s, way).find((x) => x.key === key); return e ? e.n : 0; };
/** The picture of a mixture for a use: tinted art, else the picture of what it does. */
export function mixPic(key, way, size = 32) {
  const c = ask(A, 'alchThumb', wayOf(way).delivery, key, size);
  if (c) return c;
  const m = infoOf(key), e = m && m.effects && m.effects[0];
  return pic('fx', e ? e.aspect : 'heal', size);
}
/** What the mixture of a stack does: the item sheet's own card. */
export function mixFacts(k, m) { const way = wayOfItem(k) || 'throw', v = mixView(null, mixOf({ k, m }), way); return v ? mixCard({ ...v, known: true }, null, way, true) : h('div'); }
export function mixThumb(k, m, size = 32) { const key = mixOf({ k, m }); return key ? mixPic(key, wayOfItem(k) || 'throw', size) : null; }

// ---- small pieces ---------------------------------------------------------------------------------------------------------------
const btn = (cls, text, act, fn, attrs = {}) => { const b = h('button' + cls, { type: 'button', 'data-act': act, text, ...attrs }); onTap(b, fn); return b; };
const PIPS = 5;
const pips = (n) => h('span.ec-alch-pips', { role: 'img', 'aria-label': t('alch.num.strength', { n }) }, ...Array.from({ length: PIPS }, (_, i) => h('i' + (i < n ? '.on' : ''))));
/** Where a missing thing comes from is the sim's sentence; here only 'have 2 of 3'. */
function needChips(cost0, times = 1) {
  const cost = { needs: cost0.needs.map((n) => ({ ...n, want: n.want * times, ok: n.have >= n.want * times })) };
  return h('div.ec-alch-needs', { role: 'list', 'aria-label': t('alch.cost') }, ...cost.needs.map((n) => {
    const art = stuffArt(n.k, n.m, 24);
    return h('span.ec-alch-need' + (n.ok ? '' : '.bad'), { role: 'listitem', 'data-need': n.k, 'aria-label': t('alch.needAria', { name: n.name, want: n.want, have: n.have }) }, h('span.ec-alch-pic', null, art), h('b', { text: `${n.name} x${n.want}` }), h('span', { text: t('alch.have', { n: n.have }) }));   // ui-raw: the number and the item's own name
  }));
}
/** The card of one mixture: picture, name, the sentence, the numbers, the cost. */
function mixCard(v, cost, way, bare = false, times = 1) {
  const box = h('div.ec-alch-card' + (v.known ? '' : '.untried'), { 'data-mix': v.key });
  const tags = [v.known ? null : pill(t('alch.untried'), 'warn'), v.known && v.lights ? pill(t('alch.lights'), 'bad') : null].filter(Boolean);
  if (!bare) box.append(h('div.ec-alch-top', null, h('span.ec-alch-pic', null, v.known ? mixPic(v.key, way, 40) : h('span.ec-alch-ic', { html: icon('mystery') })),
    h('b.ec-alch-n', { text: v.known ? v.name : t('alch.mix.unknown') }), ...tags));
  box.append(h('p.ec-alch-say', { role: 'status', text: v.known ? v.say : v.hint }));
  if (!v.known) box.append(h('p.ec-alch-why.first', { text: t('alch.first') }));
  if (v.known) for (const e of v.effects) box.append(h('div.ec-alch-fact', { 'data-fx': e.id }, h('span.ec-alch-fi', null, pic('fx', e.id, 20)), h('span.ec-alch-fn', { text: e.name }), pips(e.strength), h('span.ec-alch-fv', { text: e.facts.join(' \u00b7 ') })));
  if (cost && cost.needs.length) box.append(needChips(cost, times));
  if (cost && !cost.ok && cost.why) box.append(h('p.ec-alch-why', { text: cost.why }));
  return box;
}

// ---- pinned mixtures: the reader's own mark, kept on this device ---------------------------------------------------------------------
const PIN_KEY = (s) => 'ec2.alch.pin.' + ((s && s.id) || 'hold');
const pinMem = new Map();
export function pinsOf(s) {
  const k = PIN_KEY(s);
  if (!pinMem.has(k)) { let v = []; try { v = JSON.parse(localStorage.getItem(k) || '[]'); } catch (_) { v = []; } pinMem.set(k, Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); }
  return pinMem.get(k);
}
export function togglePin(s, key) {
  const v = pinsOf(s), i = v.indexOf(key);
  if (i >= 0) v.splice(i, 1); else v.unshift(key);
  try { localStorage.setItem(PIN_KEY(s), JSON.stringify(v.slice(0, 60))); } catch (_) { /* private mode: this session remembers */ }
  return i < 0;
}
/** The book, the pinned ones first, then the newest. */
const bookList = (s) => { const b = ask(R, 'bookOf', s) || [], p = pinsOf(s); return [...p.filter((k) => b.includes(k)), ...b.filter((k) => !p.includes(k))]; };

// ---- the bench ----------------------------------------------------------------------------------------------------------------------
export const isAlchBench = (b) => !!b && b.def === 'alchemist';
const isMixRecipe = (r) => !!r && !!DELIVERY[r.mix];
/** What the bench makes besides mixtures, once the hold knows Alchemy. */
export const chemicals = (s, recipes) => recipes.filter((r) => !isMixRecipe(r) && (!r.tech || hasTech(s, r.tech)));
/** The mixture and the use of a bill, or null. */
const billMix = (bl) => (bl && bl.ingredients && bl.ingredients.mix) || null;
const billWay = (bl) => wayFor((Object.values(DELIVERY).find((d) => d.recipe === bl.recipe) || DELIVERY.flask).id);
export const mixBillName = (bl) => (billMix(bl) ? t('alch.item.' + billWay(bl), { mix: low(mixNameOf(billMix(bl))) }) : null);
/** 'Clean water 1, Herb 2' of a mixture bill. */
export function mixBillLine(bl) { const m = infoOf(billMix(bl)); return m ? cap(list([labelOf(BASE[m.base]), ...m.ings.map((id) => labelOf(INGREDIENT[id]))].map(low))) : null; }
/** '2 batches, 4 in all' of a bill that counts down. */
export const mixBillText = (bl) => (billMix(bl) && bl.mode === 'count' ? !(bl.n > 0) ? t('billsui.noneLeft') : t('alch.batches', { n: bl.n, all: bl.n * DELIVERY[wayOf(billWay(bl)).delivery].makes }) : null);
/** What a mixture bill waits for, in a sentence, or null: its ingredients follow the mixture, not the recipe's own row. */
export function mixBillWhy(s, bl) { const c = billMix(bl) && !bl.paused ? costOf(s, billMix(bl), billWay(bl)) : null; return c && !c.ok ? c.why : null; }
/** The bench's line on its map card: 'Flask of healing water: 2 batches, 4 in all'. null: not a mixture bill. */
export function mixBillStatus(s, bl) { if (!billMix(bl)) return null; const w = mixBillWhy(s, bl), h2 = mixBillHave(s, bl); return `${mixBillName(bl)}: ${w ? low(w) : mixBillText(bl) || (bl.mode === 'until' ? t('billsui.untilHave', { v1: h2.want, v2: '', have: h2.have }) : t('billsui.forever'))}`; }   // ui-raw: the mixture's name and its state
export function mixBillHave(s, bl) { return billMix(bl) ? { want: bl.n, have: stockOf(s, billWay(bl), billMix(bl)) } : null; }
const stateOf = (ui) => { if (!ui.alch) ui.alch = { view: 'home', fx: null, way: 'throw', key: null, base: null, ings: [], slot: -1, n: 0, keep: false }; return ui.alch; };
/** Another view of the same tab, from its top. */
const turn = (ctx) => { if (ctx.sheets && ctx.sheets.render) ctx.sheets.render(false); else ctx.refreshSheet(); };

const INTRO = 'ec2.alch.intro';
const introSeen = () => { try { return !!localStorage.getItem(INTRO); } catch (_) { return true; } };
const introDone = () => { try { localStorage.setItem(INTRO, '1'); } catch (_) { /* private mode */ } };

export function alchBench(el, ctx, b, ui) {
  if (!isAlchBench(b)) return null;
  const st = stateOf(ui);
  if (!st.tall) { st.tall = true; if (ctx.sheets && ctx.sheets.setDetent) ctx.sheets.setDetent('large'); }
  if (st.view === 'home') { homeView(el, ctx, b, st); return 'top'; }
  if (st.view === 'mix') mixerView(el, ctx, b, st); else pickView(el, ctx, b, st);
  return 'all';
}

/** Step one: what should it do? */
function homeView(el, ctx, b, st) {
  const s = ctx.s;
  if (st.intro === undefined) st.intro = !introSeen();
  if (st.intro) {
    const box = h('div.ec-alch-intro', { role: 'note' }, h('p', { text: t('alch.intro.1') }), h('p', { text: t('alch.intro.2') }), h('p', { text: t('alch.intro.3') }));
    el.append(box);
    introDone();   // once read it stays only while this sheet is open; the Guide has the rest
  }
  el.append(h('h3.ec-alch-q', { text: t('alch.q.what') }));
  const g = h('div.ec-alch-grid', { role: 'list' });
  for (const e of EFFECTS) {
    const c = h('button.ec-alch-fx', { type: 'button', 'data-act': 'alch-fx-' + e.id, 'data-fx': e.id }, h('span.ec-alch-pic', null, pic('fx', e.id, 32)), h('span', { text: fxName(e.id) }));
    onTap(c, () => { Object.assign(st, { intro: false, view: 'pick', fx: e.id, way: st.used && st.used[e.id] ? st.used[e.id] : e.way, key: null }); turn(ctx); });
    g.append(c);
  }
  el.append(g);
  if (chemOn(s)) {   // v0.11.0 MUI: the machine jobs, under a head of their own
    const g2 = h('div.ec-alch-grid', { role: 'list' });
    for (const e of MACHINE_FX) {
      const c = h('button.ec-alch-fx', { type: 'button', 'data-act': 'alch-fx-' + e.id, 'data-fx': e.id }, h('span.ec-alch-pic', null, pic('fx', e.id, 32)), h('span', { text: fxName(e.id) }));
      onTap(c, () => { Object.assign(st, { intro: false, view: 'pick', fx: e.id, way: 'machine', key: null }); turn(ctx); });
      g2.append(c);
    }
    el.append(h('h3.ec-alch-q', { text: t('alch.q.machine') }), g2);
  }
  const n = (ask(R, 'bookOf', s) || []).length;
  el.append(h('div.ec-row.ec-alch-two', null,
    btn('.ec-act', t('alch.b.book', { n }), 'alch-book', () => openBook(ctx, { onPick: (key) => loadMix(ctx, st, key) })),
    btn('.ec-act', t('alch.b.own'), 'alch-own', () => { startMixer(ctx, st, null); })));
  if (b.bills.length) el.append(h('h3.ec-sub', { text: t('alch.making') }));
}
/** Show a known mixture on the make screen, with a use that suits it. */
function loadMix(ctx, st, key) {
  const v = mixView(ctx.s, key), first = v && v.effects[0] ? v.effects[0].id : 'heal', row = ALL_FX.find((e) => e.id === first) || EFFECTS[0];
  let way = row.way;
  if (costOf(ctx.s, key, way).never) way = (waysNow(ctx.s).find((w) => !costOf(ctx.s, key, w.id).never) || WAYS[1]).id;
  Object.assign(st, { view: 'pick', fx: null, way, key });
  if (ctx.sheets && ctx.sheets.depth && ctx.sheets.depth()) ctx.sheets.back(); else turn(ctx);
}
/** The four uses as one row of pictures. */
function wayRow(s, st, ctx, keyOf) {
  const box = h('div.ec-alch-ways', { role: 'radiogroup', 'aria-label': t('alch.q.how') });
  for (const w of waysNow(s)) {
    const no = keyOf(w.id), on = st.way === w.id;
    const c = h('button.ec-alch-way' + (on ? '.on' : '') + (no ? '.dim' : ''), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'alch-way-' + w.id }, h('span.ec-alch-pic', null, pic('way', w.id, 26)), h('span', { text: wayName(w.id) }));
    onTap(c, () => { st.way = w.id; if (st.fx) (st.used = st.used || {})[st.fx] = w.id; ctx.refreshSheet(); });
    box.append(c);
  }
  return box;
}
/** The back row of the bench's inner screens: a 44 pt arrow and what this screen is about. */
function headRow(ctx, title, art, back) {
  const bk = h('button.ec-alch-back', { type: 'button', 'data-act': 'alch-back', 'aria-label': t('alch.b.back') }, h('span', { html: icon('back') }), art ? h('span.ec-alch-pic', null, art) : null, h('b', { text: title }));
  onTap(bk, back);
  return h('div.ec-alch-head', null, bk);
}

/** Step two: how will you use it? The best mixture, its cost, one button. */
function pickView(el, ctx, b, st) {
  const s = ctx.s;
  const never = st.fx ? (w) => !planFor(s, st.fx, w).key : (w) => costOf(s, st.key, w).never;
  const own = st.fx ? null : mixView(s, st.key, st.way);
  const plan = st.fx ? planFor(s, st.fx, st.way) : { key: st.key, view: own, cost: costOf(s, st.key, tryAs(own, st.way)) };
  if (st.fx) st.key = plan.key;
  const bar = h('div.ec-alch-bar');
  el.append(bar);
  bar.append(headRow(ctx, st.fx ? fxName(st.fx) : plan.view ? plan.view.name : '', st.fx ? pic('fx', st.fx, 26) : null, () => { st.view = 'home'; st.key = null; turn(ctx); }));
  if (st.fx && isMachineFx(st.fx)) { st.way = 'machine'; bar.append(h('p.ec-alch-where', { text: t('alch.where.' + st.fx) })); }   // v0.11.0 MUI: one use only, so where it goes stands there. t-keys: alch.where.*
  else bar.append(h('h3.ec-alch-q', { text: t('alch.q.how') }), wayRow(s, st, ctx, never));
  if (!plan.key || !plan.view) { el.append(h('p.ec-alch-none', { role: 'status', text: plan.why || t('alch.no.way') })); el.append(h('div.ec-row.ec-alch-two', null, btn('.ec-act', t('alch.b.change'), 'alch-change', () => startMixer(ctx, st, null)))); return; }
  el.append(mixCard(plan.view, plan.cost, st.way, false, batchesOf(st, plan.view, plan.cost)));
  makeRow(el, ctx, b, st, plan);
  el.append(h('div.ec-row.ec-alch-two', null, btn('.ec-act', t('alch.b.change'), 'alch-change', () => startMixer(ctx, st, plan.key)), btn('.ec-act', t('alch.b.bookShort'), 'alch-book', () => openBook(ctx, { fx: st.fx, onPick: (key) => loadMix(ctx, st, key) }))));
  if (st.way === 'drink' && plan.view.effects.some((e) => e.id === 'heal')) el.append(carerRow(ctx));
}
/** The standing order: carers bring a healing potion to one who bleeds badly or lies down. */
function carerRow(ctx) {
  const on = (ask(F, 'rulesOf', ctx.s) || { heal: true }).heal !== false;
  const b = h('button.ec-row.ec-toggle', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': 'alch-carers' }, h('span.ec-row-n', { text: t('alch.carers') }), h('span.ec-row-s', { text: t(on ? 'alch.carers.on' : 'alch.carers.off') }));
  onTap(b, () => { ctx.send({ t: 'mixRule', on: !on }); ctx.refreshSheet(); });
  return b;
}
/** Batches the button makes: what the player set, else two, or one when the stores hold no more. An untried one is made once. */
const TWO = 2;
const batchesOf = (st, v, cost) => (!v.known ? 1 : st.n || Math.max(1, Math.min(TWO, ...cost.needs.map((n) => Math.floor(n.have / Math.max(1, n.want))))));
/** How many, make or keep, and the one button. */
function makeRow(el, ctx, b, st, plan) {
  const v = plan.view, cost = plan.cost, per = cost.makes;   // st.n counts batches, the screen counts what comes out
  const n = batchesOf(st, v, cost), total = () => n * per;
  if (v.known) {
    const num = h('b.ec-alch-num', { text: String(total()), 'aria-live': 'polite' });
    const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': t('alch.amount') });
    for (const [k, on] of [['make', !st.keep], ['keep', st.keep]]) { const x = btn('.ec-seg-b' + (on ? '.on' : ''), t('alch.b.' + k), 'alch-mode-' + k, () => { st.keep = k === 'keep'; ctx.refreshSheet(); }, { role: 'radio', 'aria-checked': on ? 'true' : 'false' }); seg.append(x); }   // t-keys: alch.b.*
    const step = (d) => { st.n = Math.max(1, Math.min(40, n + d)); ctx.refreshSheet(); };
    el.append(h('div.ec-alch-amt', null, seg, btn('.ec-alch-pm', '\u2212', 'alch-less', () => step(-1), { 'aria-label': t('alch.fewer') }), num, btn('.ec-alch-pm', '+', 'alch-more', () => step(1), { 'aria-label': t('alch.more') })));
  }
  const label = !v.known ? t('alch.b.try') : t(st.keep ? 'alch.b.keepN' : 'alch.b.makeN', { n: total() });
  const go = btn('.ec-act.primary.ec-alch-go' + (cost.never ? '.dim' : ''), label, 'alch-make', () => {
    if (cost.never) { ctx.toast(cost.why || t('alch.no.way'), 'bad'); return; }
    const r = addMixBill(ctx, b, plan.key, st.way, n, v.known && st.keep, v);
    if (r && r.ok === false) return;   // the shell said why; nothing here changes
    Object.assign(st, { view: 'home', key: null, slot: -1, n: 0 });
    turn(ctx);
  }, { 'aria-disabled': null });
  el.append(go);
}
/** The bill: the delivery's recipe, the mixture, how many batches (a 'make' counts them down; a 'keep' counts the stock). */
export function addMixBill(ctx, b, key, way0, n, keep = false, v = null) {
  const view = v || mixView(ctx.s, key, way0), way = tryAs(view, way0), cost = costOf(ctx.s, key, way);
  const bill = ask(R, 'mixBill', wayOf(way).delivery, key, n, keep);
  const name = itemWords(way, view);
  return ctx.send({ t: 'bill', op: 'add', bId: b.id, bill }, cost.ok ? t(view.known ? 'alch.did.make' : 'alch.did.try', { name }) : t('alch.did.waits', { name }));
}
const itemWords = (way, v) => (v.known ? t('alch.item.' + way, { mix: low(v.name), item: '' }) : t('alch.mix.unknownLow'));   // t-keys: alch.item.*

// ---- the mixer: three slots -------------------------------------------------------------------------------------------------------------
const bases = (s) => Object.values(BASE).filter((r) => usable(s, r));
const stuffs = (s) => Object.values(INGREDIENT).filter((r) => usable(s, r));
const rowOf = (l, id) => l.find((x) => x.id === id) || null;
const labelOf = (row) => (row ? row.name || stuffName(row.k, row.m) : '');
const artOf = (row, size) => (BASE[row.id] === row ? pic('base', row.id, size) : stuffArt(row.k, row.m, size));
/** Units in the hold; null for a base that costs nothing. */
const haveOf = (s, row) => { if (!row.k) return null; let c = 0; for (const it of s.items) if (it && !it.f && it.k === row.k && (!row.m || it.m === row.m)) c += it.n; return c; };

function startMixer(ctx, st, key) {
  // with no mixture to start from: the first base and ingredient the hold has, so there is always something on the screen
  const s = ctx.s, m = key ? infoOf(key) : null, bl = bases(s), first = (l) => (l.find((r) => haveOf(s, r) !== 0) || l[0] || { id: null }).id;
  Object.assign(st, { view: 'mix', base: m ? m.base : first(bl), ings: m ? m.ings.slice(0, 2) : [first(stuffs(s))], slot: -1 });
  turn(ctx);
}
/** The mixture the three slots make, or null. */
const slotKey = (base, ings) => (base && ings.length ? ask(R, 'mixKey', base, ings.filter(Boolean)) : null);
function mixerView(body, ctx, b, st) {
  const s = ctx.s, ings = st.ings, el = h('div.ec-alch-mix'), bar = h('div.ec-alch-bar');
  body.append(el);
  el.append(bar);
  bar.append(headRow(ctx, t('alch.mixer'), null, () => { if (st.slot >= 0) { st.slot = -1; ctx.refreshSheet(); return; } st.view = st.fx || st.key ? 'pick' : 'home'; turn(ctx); }));
  const slots = h('div.ec-alch-slots', { role: 'group', 'aria-label': t('alch.slots') });
  const rows = [rowOf(bases(s), st.base), rowOf(stuffs(s), ings[0]), rowOf(stuffs(s), ings[1])];
  rows.forEach((r, i) => {
    const c = h('button.ec-alch-slot' + (st.slot === i ? '.on' : '') + (r ? '' : '.empty'), { type: 'button', 'data-act': 'alch-slot-' + i, 'aria-expanded': st.slot === i ? 'true' : 'false' },
      h('span.ec-alch-sl', { text: t('alch.slot.' + i) }), h('span.ec-alch-pic', null, r ? artOf(r, 32) : h('span.ec-alch-ic', { html: icon('plus') })), h('span.ec-alch-sn', { text: r ? labelOf(r) : t('alch.slot.none') }));   // t-keys: alch.slot.*
    onTap(c, () => { st.slot = st.slot === i ? -1 : i; ctx.refreshSheet(); });
    slots.append(c);
  });
  bar.append(slots);
  if (st.slot >= 0) { optionGrid(el, ctx, st); return; }
  const key = slotKey(st.base, ings), v = key ? mixView(s, key, st.way) : null;
  const cost = key ? costOf(s, key, tryAs(v, st.way)) : null;
  if (v && v.known) el.append(wayRow(s, st, ctx, (w) => costOf(s, key, w).never));   // an untried one is a flask first: nothing to choose yet
  if (!v) { el.append(h('p.ec-alch-none', { text: t('alch.no.mix') })); return; }
  el.append(mixCard(v, cost, st.way, false, batchesOf(st, v, cost)));
  makeRow(el, ctx, b, st, { key, view: v, cost });
}
/** What may go into the open slot; each tile says what the three together would make. */
function optionGrid(el, ctx, st) {
  const s = ctx.s, i = st.slot, base = i === 0;
  const g = h('div.ec-alch-opts', { role: 'list', 'aria-label': t('alch.slot.' + i) });
  const taken = base ? null : st.ings[i === 1 ? 1 : 0];   // two different ones: the other slot's is not offered
  const all = (base ? bases(s) : stuffs(s)).filter((r) => r.id !== taken).map((r) => ({ r, have: haveOf(s, r) }));
  const order = new Map(ALL_FX.map((e, q) => [e.id, q]));
  all.sort((a, b) => (b.have !== 0) - (a.have !== 0) || (order.get(a.r.aspect) ?? 0) - (order.get(b.r.aspect) ?? 0) || (b.r.s | 0) - (a.r.s | 0));
  const cur = base ? st.base : st.ings[i - 1];
  const make = (id) => { const ings = st.ings.slice(); if (!base) ings[i - 1] = id; return slotKey(base ? id : st.base, ings.filter(Boolean)); };
  const pick = (id) => { if (base) st.base = id; else { const ings = st.ings.slice(); ings[i - 1] = id; st.ings = ings.filter(Boolean); } st.slot = -1; ctx.refreshSheet(); };
  if (i === 2) g.append(optTile({ act: 'alch-opt-none', art: h('span.ec-alch-ic', { html: icon('x') }), name: t('alch.slot.nothing'), sub: t('alch.slot.nothingSub'), on: !cur, fn: () => pick(null) }));
  for (const { r, have } of all) {
    const key = make(r.id), known = key ? ask(R, 'knows', s, key) !== false : false;
    g.append(optTile({ act: 'alch-opt-' + r.id, art: artOf(r, 28), name: labelOf(r), have, on: r.id === cur, fn: () => pick(r.id),
      sub: base ? r.text : fxName(r.aspect), pips: base ? 0 : r.s, makes: !key ? '' : known ? mixNameOf(key) : t('alch.untried'), un: !known }));
  }
  el.append(g);
}
function optTile(o) {
  const c = h('button.ec-alch-opt' + (o.on ? '.on' : '') + (o.have === 0 ? '.none' : ''), { type: 'button', 'data-act': o.act, 'aria-pressed': o.on ? 'true' : 'false' },
    h('span.ec-alch-pic', null, o.art), h('span.ec-alch-ot', null, h('b', { text: o.name }), h('span', null, h('span', { text: o.sub + (o.pips ? ' ' : '') }), o.pips ? pips(o.pips) : null), o.makes ? h('span.ec-alch-om' + (o.un ? '.un' : ''), { text: o.makes }) : null),
    o.have !== undefined && o.have !== null ? h('span.ec-alch-oh', { text: String(o.have), 'aria-label': t('alch.have', { n: o.have }) }) : null);
  onTap(c, o.fn);
  return c;
}

// ---- the recipe book -------------------------------------------------------------------------------------------------------------------------
/** The recipe book as a page of the open sheet (or a sheet of its own). o: { onPick(key), fx: show this effect first } */
export function openBook(ctx, o = {}) {
  const st = { q: '', fx: o.fx || null };
  ctx.openSheet(t('alch.book.title'), (el) => bookView(el, ctx, st, o), { push: !!(ctx.sheets && ctx.sheets.isOpen && ctx.sheets.isOpen()), crumb: t('alch.book.title'), detent: 'large', guide: 'rule.alchemy' });
}
function bookView(el, ctx, st, o) {
  const s = ctx.s;
  const input = h('input.ec-gd-search', { type: 'search', 'data-act': 'alch-search', placeholder: t('alch.book.search'), 'aria-label': t('alch.book.search'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: '40', value: st.q });
  const chips = h('div.ec-gd-chips', { role: 'tablist', 'aria-label': t('alch.book.filter') }), res = h('div.ec-alch-book', { role: 'list', 'aria-live': 'polite' });
  const paint = () => {
    clear(chips); clear(res);
    const book = bookList(s), has1 = new Set();
    for (const k of book) for (const e of (infoOf(k) || { effects: [] }).effects) has1.add(e.aspect);
    for (const id of [null, ...ALL_FX.map((e) => e.id).filter((id) => has1.has(id))]) {
      const on = st.fx === id;
      const c = h('button.ec-gd-chip.ec-alch-chip' + (on ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', 'data-act': 'alch-f-' + (id || 'all') }, id ? pic('fx', id, 20) : null, h('span', { text: id ? fxName(id) : t('alch.book.all') }));
      onTap(c, () => { st.fx = id; paint(); });
      chips.append(c);
    }
    const q = st.q.trim().toLowerCase();
    const rows = book.map((k) => [k, mixView(s, k)]).filter(([, v]) => v && (!st.fx || v.effects.some((e) => e.id === st.fx)) && (!q || [v.name, v.say, ...v.effects.map((e) => e.name), ...v.ings.map((x) => labelOf(INGREDIENT[x])), labelOf(BASE[v.base])].join(' ').toLowerCase().includes(q)));
    if (!rows.length) { res.append(empty('book', book.length ? t('alch.book.none') : t('alch.book.empty'), book.length ? t('alch.book.noneText') : t('alch.book.emptyText'))); return; }
    const pins = pinsOf(s);
    for (const [k, v] of rows) res.append(bookRow(ctx, k, v, pins.includes(k), () => o.onPick && o.onPick(k), paint));
  };
  input.addEventListener('input', () => { st.q = input.value.slice(0, 40); paint(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  el.append(h('div.ec-gd-field', { role: 'search' }, h('span.ec-gd-lens', { html: icon('search'), 'aria-hidden': 'true' }), input), chips, res);
  paint();
}
const STAR = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.7L12 17.5l-5.9 3.3 1.3-6.7L2.5 9.5l6.6-.8z" fill="var(--star, none)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
function bookRow(ctx, key, v, pinned, fn, again) {
  const way = (ALL_FX.find((e) => v.effects[0] && e.id === v.effects[0].id) || EFFECTS[0]).way;
  const go = h('button.ec-alch-row', { type: 'button', 'data-act': 'alch-mix', 'data-mix': key }, h('span.ec-alch-pic', null, mixPic(key, way, 32)), h('span.ec-alch-ot', null, h('b', { text: v.name }), h('span', { text: (mixView(ctx.s, key, way) || v).say })));   // the picture and the sentence show the same use
  onTap(go, fn);
  const star = h('button.ec-alch-star' + (pinned ? '.on' : ''), { type: 'button', 'data-act': 'alch-pin', 'data-mix': key, 'aria-pressed': pinned ? 'true' : 'false', 'aria-label': t(pinned ? 'alch.unpin' : 'alch.pin', { name: v.name }), html: STAR });
  onTap(star, () => { togglePin(ctx.s, key); again(); });
  return h('div.ec-alch-br', { role: 'listitem' }, go, star);
}

// ---- picking a mixture for a use: what is in stock, then what is in the book -----------------------------------------------------------------
/**
 * One list for the squad kit and the siege engines. o: { title, way, cur, onPick(key | null), none: the words of the first row }.
 * v0.11.0 MUI, for a machine's canister: fits(key) leaves out what does nothing there, say(view) the line of a row, extra() stands on top.
 * A mixture nobody has made yet may be chosen too: the row says so, and the one who asked shows 'Make 4'.
 */
export function openMixPicker(ctx, o) {
  const s = ctx.s, open = !!(ctx.sheets && ctx.sheets.isOpen && ctx.sheets.isOpen());
  const choose = (key) => { o.onPick(key); if (open && ctx.sheets.back) ctx.sheets.back(); else ctx.closeSheet(); };
  ctx.openSheet(o.title, (el) => {
    const inStock = mixStock(s, o.way).filter((x) => !o.fits || o.fits(x.key)), have = new Set(inStock.map((x) => x.key));
    const book = bookList(s).filter((k) => !have.has(k) && !costOf(s, k, o.way).never && (!o.fits || o.fits(k)));
    const row = (key, n) => { const v = mixView(s, key, o.way); return v ? pickRow({ act: 'alch-pick', key, art: mixPic(key, o.way, 32), name: v.name, sub: (o.say && o.say(v)) || v.say, right: n, on: key === o.cur, fn: () => choose(key) }) : null; };
    const box = h('div.ec-alch-pick', { role: 'radiogroup', 'aria-label': o.title });
    if (o.extra) el.append(o.extra());
    box.append(pickRow({ act: 'alch-pick-none', art: h('span.ec-alch-ic', { html: icon('x') }), name: o.none || t('alch.kit.none'), sub: o.noneSub || '', on: !o.cur, fn: () => choose(null) }));
    if (inStock.length) box.append(h('h3.ec-sub', { text: t('alch.pick.stock') }), ...inStock.map((x) => row(x.key, x.n)).filter(Boolean));
    if (book.length) box.append(h('h3.ec-sub', { text: t('alch.pick.book') }), h('p.ec-note', { text: t('alch.pick.bookNote') }), ...book.map((k) => row(k, 0)).filter(Boolean));
    if (!inStock.length && !book.length) {
      box.append(h('p.ec-note', { text: t('alch.pick.nothing') }));
      const b = s.bld.find((x) => x && x.def === 'alchemist' && x.st === 'done'), go = b ? h('button.ec-btn.primary', { type: 'button', 'data-act': 'alch-pick-bench', text: t('ux2.hint.bill.fix') }) : null;
      if (go) { onTap(go, () => { ctx.closeSheet(); if (ctx.deep && ctx.setLevel) ctx.setLevel(b.z | 0); ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y, z: b.z | 0 }); ctx.centerOn((b.x + 0.5) * TILE, (b.y + 0.5) * TILE); }); box.append(go); }
    }
    el.append(box);
  }, { push: open, crumb: o.title, detent: 'large', guide: 'rule.concoctions' });
}
function pickRow(o) {
  const c = h('button.ec-alch-row' + (o.on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': o.on ? 'true' : 'false', 'data-act': o.act, 'data-mix': o.key || null },
    h('span.ec-alch-pic', null, o.art), h('span.ec-alch-ot', null, h('b', { text: o.name }), o.sub ? h('span', { text: o.sub }) : null),
    o.right ? h('span.ec-alch-oh', { text: String(o.right), 'aria-label': t('alch.have', { n: o.right }) }) : o.on ? h('span.ec-alch-ic', { html: icon('check') }) : null);
  onTap(c, o.fn);
  return c;
}
/** 'Flasks: Healing mist' as a 52 pt row that opens the picker; under it, when none are made, one button that makes them. */
function choiceRow(ctx, o) {
  const s = ctx.s, v = o.cur ? mixView(s, o.cur, o.way) : null, n = o.cur ? stockOf(s, o.way, o.cur) : 0;
  const sub = v ? (n ? t('alch.kit.inStock', { n }) : t('alch.kit.noneMade')) : o.noneSub || '';
  const row = h('button.ec-alch-choice', { type: 'button', 'data-act': o.act, 'aria-label': `${o.label}: ${v ? v.name : o.none}. ${sub}` },
    h('span.ec-alch-pic', null, v ? mixPic(o.cur, o.way, 32) : pic('way', o.way, 24)), h('span.ec-alch-ot', null, h('b', null, h('span', { text: o.label + ' ' }), h('em', { text: v ? v.name : o.none })), sub ? h('span' + (v && !n ? '.bad' : ''), { text: sub }) : null), h('span.ec-irow-chev', { html: icon('chev'), 'aria-hidden': 'true' }));
  onTap(row, () => openMixPicker(ctx, { title: o.title, way: o.way, cur: o.cur, none: o.none, noneSub: o.noneSub, onPick: o.onPick }));
  const out = [row], bench = v && !n ? benchFor(s) : null;
  if (bench) {
    const going = bench.bills.some((bl) => billMix(bl) === o.cur);
    if (!going) out.push(btn('.ec-act.ec-alch-order', t('alch.kit.makeSome', { n: 2 * DELIVERY[wayOf(o.way).delivery].makes }), o.act + '-make', () => { addMixBill(ctx, bench, o.cur, o.way, 2); ctx.refreshSheet(); }));
  }
  return out;
}
export const benchFor = (s) => s.bld.find((b) => b && isAlchBench(b) && b.st === 'done' && b.bills.length < 10) || null;

/** The mixtures of a squad's kit: { flask, coat }, each a key or null. */
const kitMix = (s, id) => ask(F, 'kitMix', s, id) || { flask: null, coat: null };
/** The mixture an engine is told to shoot, or null for plain shot. */
const loadOf = (s, b) => ask(F, 'loadOf', s, b);

// ---- the squad's kit ---------------------------------------------------------------------------------------------------------------------------
/** The kit rows of squad id: Flasks and Arrows. */
export function squadMixRows(card, ctx, id) {
  const kit = kitMix(ctx.s, id);
  const send = (u, ok) => { ctx.send({ t: 'squad', id, uniform: u }, ok); ctx.refreshSheet(); };
  const said = (key, way) => (key ? t('alch.kit.set.' + way, { mix: low(mixNameOf(key)) }) : t('alch.kit.cleared'));   // t-keys: alch.kit.set.*
  card.append(h('div.ec-alch-kit', null,
    ...choiceRow(ctx, { act: `sq${id}-flask`, way: 'throw', cur: kit.flask, label: t('alch.kit.flasks'), title: t('alch.kit.flaskTitle'), none: t('alch.kit.none'), noneSub: t('alch.kit.flaskNone'), onPick: (key) => send({ flask: key }, said(key, 'throw')) }),
    ...choiceRow(ctx, { act: `sq${id}-coat`, way: 'shot', cur: kit.coat, label: t('alch.kit.arrows'), title: t('alch.kit.arrowTitle'), none: t('alch.kit.plain'), noneSub: t('alch.kit.arrowNone'), onPick: (key) => send({ coat: key }, said(key, 'shot')) })));
}

// ---- a siege engine's load -----------------------------------------------------------------------------------------------------------------------
const isLoader = (b) => !!b && b.st === 'done' && !!ask(F, 'engineWay', b);
/** The engine's Load as a peek action, or null. */
export function engineAct(ctx, b) {
  if (!isLoader(b)) return null;
  return [t('alch.load.b'), () => pickLoad(ctx, b), 'alch-load'];
}
/** What the engine shoots and how much of it is left, for the middle of its map card; null while it shoots plain shot. */
export function engineBody(ctx, b) {
  const cur = isLoader(b) ? loadOf(ctx.s, b) : null, way = cur ? ask(F, 'engineWay', b) : null;
  if (!cur) return null;
  const n = stockOf(ctx.s, way, cur);
  return h('div.ec-alch-states', null, h('span.ec-alch-state.load', null, mixPic(cur, way, 32), h('span', { text: n ? t('alch.load.now', { mix: low(mixNameOf(cur)), n }) : t('alch.load.out', { mix: low(mixNameOf(cur)) }) })));
}
/** The engine's Load as a row of the defence plan. */
export function engineRow(ctx, b, name) {
  if (!isLoader(b)) return [];
  const way = ask(F, 'engineWay', b);
  return choiceRow(ctx, { act: 'alch-load-' + b.id, way, cur: loadOf(ctx.s, b), label: t('alch.load.label', { name }), title: t('alch.load.title', { name }), none: t('alch.load.plain'), noneSub: '', onPick: (key) => sendLoad(ctx, b, key) });
}
function pickLoad(ctx, b) {
  const name = (structDef(b.def) || { name: '' }).name;
  openMixPicker(ctx, { title: t('alch.load.title', { name }), way: ask(F, 'engineWay', b), cur: loadOf(ctx.s, b), none: t('alch.load.plain'), noneSub: t('alch.load.plainSub'), onPick: (key) => sendLoad(ctx, b, key) });
}
const sendLoad = (ctx, b, key) => ctx.send({ t: 'engineLoad', bId: b.id, mix: key }, key ? t('alch.load.set', { mix: low(mixNameOf(key)) }) : t('alch.load.cleared'));

// ---- someone who carries a mixture ------------------------------------------------------------------------------------------------------------------
/**
 * Throw and Drink for a person's card, or null. Throw: the flask they carry. Drink: a potion out of the stores, offered to
 * someone drafted or hurt; one who lies down has it brought to them (threat/mixuse.js).
 */
export function carryBody(ctx, c) {
  if (!c || !c.hp || c.hp.dead || (ask(F, 'heldMix', c) && !c.hp.down)) return null;   // a hen throws nothing
  const s = ctx.s, out = [], fl = c.hp.down ? null : (ask(F, 'carried', s, c) || []).find((x) => x && x.way === 'throw' && x.key && x.n > 0);
  if (fl) out.push(useBtn('throw', fl.key, t('alch.use.sub', { mix: mixNameOf(fl.key), n: fl.n }), () => startThrow(ctx, c.id, fl.key)));
  const hurt = c.hp.down || (c.hp.wounds || []).length > 0, l = c.drafted || hurt ? mixStock(s, 'drink') : [];
  if (l.length) out.push(useBtn('drink', l[0].key, l.length > 1 ? t('alch.use.choose', { n: l.length }) : t('alch.use.sub', { mix: mixNameOf(l[0].key), n: l[0].n }), () => (l.length > 1 ? pickDrink(ctx, c) : drink(ctx, c, l[0].key))));
  return out.length ? h('div.ec-alch-carry', null, ...out) : null;
}
function useBtn(way, key, sub, fn) {
  const b = h('button.ec-alch-use', { type: 'button', 'data-act': 'alch-' + way, 'data-mix': key }, h('span.ec-alch-pic', null, mixPic(key, way, 32)), h('span.ec-alch-ot', null, h('b', { text: wayName(way) }), h('span', { text: sub })));
  onTap(b, fn);
  return b;
}
const drink = (ctx, c, key) => ctx.send({ t: 'mixUse', how: 'drink', colId: c.id, key }, t(c.hp.down ? 'alch.use.brought' : 'alch.use.drinks', { name: c.name.split(' ')[0] }));
/** Which potion? Only those in stock. */
function pickDrink(ctx, c) {
  ctx.openSheet(t('alch.use.which', { name: c.name.split(' ')[0] }), (el) => {
    el.append(h('div.ec-alch-pick', null, ...mixStock(ctx.s, 'drink').map((x) => { const v = mixView(ctx.s, x.key, 'drink'); return v ? pickRow({ act: 'alch-pick', key: x.key, art: mixPic(x.key, 'drink', 32), name: v.name, sub: v.say, right: x.n, on: false, fn: () => { ctx.closeSheet(); drink(ctx, c, x.key); } }) : null; }).filter(Boolean)));
  }, { detent: 'medium', guide: 'rule.concoctions' });
}
const MIX_JOB = { mixHeld: 'alch.job.held', mixgive: 'alch.job.give', mixload: 'alch.job.load' };   // t-keys: alch.job.held alch.job.give alch.job.load
/** What someone does with a mixture right now, in words, or null: for the line under a name (peek.js; colonistui.js jobText may ask it too). */
export function mixJobText(c) { const k = c && c.job && !c.drafted && !c.hp.down && !c.hp.dead ? MIX_JOB[c.job.type] : null; return k ? t(k) : null; }
/** The gear tab's rows of what someone carries: 'Flask of healing water, 2'. Nothing when they carry none. */
export function gearMixes(el, ctx, c) {
  const l = ask(F, 'carried', ctx.s, c) || [];
  if (l.length) el.append(secHead('up', t('alch.gear')), h('div', { role: 'list' }, ...l.map((x) => { const v = mixView(ctx.s, x.key, x.way); return v ? irow({ art: mixPic(x.key, x.way, 32) || undefined, title: cap(itemWords(x.way, v)), sub: v.say, right: x.n }) : null; }).filter(Boolean)));
}
/** The middle of a person's map card: what a mixture did to them, then Throw and Drink; null when there is neither. */
export function personBody(ctx, c) {
  const l = [stateBody(ctx.s, c), carryBody(ctx, c)].filter(Boolean);
  return l.length ? h('div.ec-alch-mid', null, ...l) : null;
}
/** Who of ours a flask there would catch: 'Pell', 'Pell and 2 more', 'you' for the thrower's own feet. */
function oursWord(l, c) {
  const n = l.map((x) => (x.e === c ? t('alch.use.self') : (x.e.name || t('alch.use.beast')).split(' ')[0])), rest = n.length - 1;
  return rest ? t('alch.use.oursN', { who: n[0], n: rest }) : n[0];
}
/** A tap tool: where should it land? One tap throws and ends. */
export function startThrow(ctx, colId, key) {
  const s = ctx.s, c = s.col.find((x) => x.id === colId), v = mixView(s, key, 'throw');
  const tl = c ? ctx.startTool({ kind: 'pick', id: 'haul' }) : null;
  if (!tl) return null;
  const first = c.name.split(' ')[0], r = ask(F, 'throwReach', s, c) || 6;
  let from = -1, tiles = [];
  const lit = () => {   // asked again only when they have moved
    const x = tileOfW(c.x), y = tileOfW(c.y), i0 = idx(x, y, c.z | 0);
    if (i0 !== from) {
      from = i0; tiles = [];
      for (let yy = y - r; yy <= y + r; yy++) for (let xx = x - r; xx <= x + r; xx++) if (inB(xx, yy, c.z | 0)) { const i = idx(xx, yy, c.z | 0), ok = ask(F, 'canThrow', s, c, key, i); if (ok && ok.ok) tiles.push(i); }
    }
    return tiles;
  };
  // a harmful one asks twice where one of ours stands: their tiles are red, and the first tap there only says who
  const harms = !!v && v.harms, wide = ask(F, 'reachOf', key, 'throw') | 0;
  const ours = (i) => (harms ? ask(F, 'caughtAt', s, i, wide) || [] : []);
  let red = new Set(), seen = -1, sure = -1;
  const reds = () => { const k = (s.tick | 0) >> 3; if (harms && k !== seen) { seen = k; red = new Set(lit().filter((i) => ours(i).length)); } return red; };
  Object.assign(tl, {
    kind: 'throw', lit, reds, name: t('alch.b.throw'), stroke: null, pending: null, chips: () => [{ id: 'alch-what', icon: 'eye', label: v ? v.name : '', on: true, act: () => ctx.centerOn(c.x, c.y) }],
    canUndo: () => false, doUndo: () => {}, doneLabel: () => t('alch.b.stop'), hintText: () => t('alch.use.hint', { name: first }), label: () => '',
    tap: (tile) => {
      const i = idx(tile.x, tile.y, tile.z | 0), near = i === sure ? [] : lit().includes(i) ? ours(i) : [];
      if (near.length) { sure = i; ctx.toast(t('alch.use.ours', { who: oursWord(near, c) }), 'bad'); return { ok: false, reason: 'ours' }; }
      const r = ctx.send({ t: 'mixUse', how: 'throw', colId, key, at: { x: tile.x, y: tile.y, z: tile.z | 0 } }, null, true);
      if (r && r.ok === false) { ctx.toast(cap(r.reason || t('alch.use.cannot')), 'bad'); return r; }
      ctx.toast(t('alch.use.throws', { name: first }));
      ctx.endTool();
      ctx.select({ kind: 'colonist', id: colId });
      return r;
    },
    strokeStart: () => { tl.stroke = { pan: true }; }, strokeMove: () => {}, strokeEnd: () => { tl.stroke = null; }, preview: null,
    draw: (g) => {   // the tiles they can reach and see, lit
      const l = lit(), bad = reds();
      g.save();
      for (const i of l) { g.fillStyle = bad.has(i) ? 'rgba(226, 84, 70, 0.34)' : 'rgba(240, 200, 106, 0.26)'; g.fillRect((i % W) * TILE + 1, ((i % PLANE) / W | 0) * TILE + 1, TILE - 2, TILE - 2); }
      g.restore();
    },
  });
  ctx.refreshBar(); ctx.hint();
  return tl;
}

// ---- what a mixture has done to someone ---------------------------------------------------------------------------------------------------------------
const STATES = Object.freeze(['change', 'sleep', 'frost', 'stoneskin', 'haste', 'fear', 'heal', 'acid', 'fire', 'glow', 'smoke', 'blast']);
/** What is on a person, foe or animal now: [{ id, word, left }], the strongest thing first. */
export function statesOf(s, e) {
  const l = e ? ask(F, 'effectsOn', e) || [] : [];
  return l.filter((x) => x && (x.until | 0) > (s.tick | 0)).map((x) => ({ id: x.aspect, until: x.until | 0, word: x.aspect === 'change' ? t('alch.st.change', { what: beastWord(e) }) : t('alch.st.' + x.aspect), left: spanWord((x.until | 0) - (s.tick | 0)) }))   // t-keys: alch.st.*
    .sort((a, b) => STATES.indexOf(a.id) - STATES.indexOf(b.id) || b.until - a.until);
}
const beastWord = (e) => { const k = ask(F, 'shapeOf', e) || 'hare'; return t('alch.beast.' + k); };   // t-keys: alch.beast.*
const chip = (x, who = '') => h('span.ec-alch-state.' + x.id, { role: 'listitem', 'data-state': x.id }, pic('fx', x.id, 24), h('span', { text: who + (who ? low(lineOf(x)) : lineOf(x)) }));
const lineOf = (x) => t('alch.st.line', { word: x.word, left: x.left });
const chipBox = (l) => (l.length ? h('div.ec-alch-states', { role: 'list', 'aria-label': t('alch.st.title') }, ...l) : null);
/** The states of a person or an animal for the middle of its map card, each with the time left; null when there are none. */
export const stateBody = (s, e) => chipBox(statesOf(s, e).slice(0, 3).map((x) => chip(x)));
/** The same for a raid: the foe that was tapped (sel.foe), or the first of the raid something has hold of. */
export function foeStates(s, sel) {
  const r = s.raids.find((x) => x.id === sel.id), l = [];
  for (const f of s.foes) if (sel.foe !== undefined ? f.id === sel.foe : r && r.members.includes(f.id)) for (const x of statesOf(s, f).slice(0, sel.foe !== undefined ? 3 : 1)) l.push([f, x]);
  return chipBox([...l.slice(0, 3).map(([f, x]) => chip(x, foeName(f) + ': ')), l.length > 3 ? h('span.ec-alch-state', { text: t('alch.st.more', { n: l.length - 3 }) }) : null].filter(Boolean));
}
const foeName = (f) => f.name || (def('raider', f.kind) || { name: cap(f.kind) }).name;
/** The hold being played, told once a second (characterui.js cityLetters): the health tab's section has no hold to hand. */
let hold = null;
export function noteHold(s) { hold = s; }
/** The states section of the health tab (battleui.js woundsSection). */
export function stateSection(el, e) { const b = hold && hold.col.includes(e) ? stateBody(hold, e) : null; if (b) el.append(b); }

// ---- the Guide's pictures -----------------------------------------------------------------------------------------------------------------------------------
const sum = (kids, words) => h('figure.ec-alch-fig', null, h('div', null, ...kids), h('figcaption', { text: words }));
const plus = (x) => h('b.ec-alch-op', { text: x, 'aria-hidden': 'true' });
export function alchGuideArt(id) {
  if (id === 'rule.alchemy') {
    const ex = GUIDE_MIX.map((k) => infoOf(k)).find(Boolean), row = ex ? INGREDIENT[ex.ings[0]] : null;
    return h('div.ec-alch-figs', null,
      ex && row ? sum([pic('base', ex.base, 48), plus('+'), artOf(row, 48), plus('='), mixPic(ex.key, 'throw', 48)], t('alch.g.sum', { name: ex.name })) : null,
      h('figure.ec-alch-fig', null, h('div.ec-alch-gfx', null, ...EFFECTS.map((e) => h('span', null, pic('fx', e.id, 24), h('span', { text: fxName(e.id) })))), h('figcaption', { text: t('alch.g.fx') })));
  }
  if (id === 'rule.concoctions') return h('div.ec-alch-figs', null, h('figure.ec-alch-fig', null, h('div.ec-alch-gway', null, ...WAYS.map((w) => h('span', null, pic('way', w.id, 48), h('b', { text: wayName(w.id) }), h('span', { text: t('alch.g.way.' + w.id) }))))));   // t-keys: alch.g.way.*
  return null;
}
const GUIDE_MIX = ['water+herbs'];
/** The known mixtures a Guide search finds, as rows that open their card; null when none. */
export function guideMixRows(ctx, q) {
  const s = ctx.s, w = String(q).trim().toLowerCase(), hit = w ? bookList(s).map((k) => mixView(s, k)).filter((v) => v && (v.name.toLowerCase().includes(w) || v.effects.some((e) => e.name.toLowerCase().includes(w)))).slice(0, 8) : [];
  if (!hit.length) return null;
  const open = (v) => ctx.openSheet(v.name, (el) => { el.append(mixCard(v, null, 'throw'), madeOf(v)); }, { push: true, crumb: v.name, guide: 'rule.alchemy' });
  return h('div', null, h('h3.ec-gd-gh', { text: t('alch.guide.group', { n: hit.length }) }), h('div.ec-gd-list', { role: 'list' }, ...hit.map((v) => { const b = h('button.ec-gd-row', { type: 'button', 'data-act': 'guide-mix', 'data-mix': v.key }, h('span.ec-gd-art', null, mixPic(v.key, 'throw', 32)), h('span.ec-gd-t', { text: v.name }), h('span.ec-gd-chev', { html: icon('chev'), 'aria-hidden': 'true' })); onTap(b, () => open(v)); return b; })));
}
/** 'Made of clean water, herbs and honey.' */
const madeOf = (v) => h('p.ec-note', { text: t('alch.madeOf', { list: list([labelOf(BASE[v.base]), ...v.ings.map((id) => labelOf(INGREDIENT[id]))].map(low)) }) });
