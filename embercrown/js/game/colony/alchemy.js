// v0.10.3 MIX: the rules of mixtures (owner MIX). Rows: js/data/alchemy.js. What a
// mixture does once it is drunk, thrown or shot: js/game/threat/alchfight.js.
//
//   A MIXTURE     mixKey(base, ings) -> its key, the ids in row order: 'oil+glowcap+gem.garnet' (null: no such mixture)
//                 mixInfo(key) -> { key, name, base, ings, effects: [{ aspect, strength 1-5, ticks, radius }], good (only helps
//                   friends), harms, lights (it burns), spoils, pair, words (one plain sentence), why (it spoils because ...) }
//                 mixName(key), mixSay(key, delivery) the same sentence for one use, mixCost(key) tenths of a coin a batch
//   WHO HAS IT    mixOf(stack or bundle) -> key or null. It sits in the stack's material slot, so equal mixtures stack, haul,
//                 trade and save like any material; def('material', key) answers with a name and a price (setMadeRows)
//   THE BOOK      bookOf(s) newest first, knows(s, key), hintOf(s, base, ings), learnMix(s, key, how, who), bringRecipe(s, h)
//   THE BENCH     canMake(s, delivery, key) -> { ok, why, never, first, makes, needs: [{ k, m, name, have, want }] }
//                 bestFor(s, aspect, delivery) -> the best key the hold can make now, else the nearest, else null
//                 mixBill(delivery, key, n, keep) -> the bill to send ({ t: 'bill', op: 'add', bId, bill })
//                 deliveryOfItem, itemOfDelivery, deliveryOfRecipe, baseList, ingredientList, haveOf, usable
//
// A bill of a mixture is the delivery's recipe with bill.ingredients = { mix: key }; bills.js asks HOOK below what goes in,
// which stock counts and what comes out. The first batch of an untried mixture is a flask: it teaches the hold what it does.
// No batch fails by chance; skill only adds to it.
//
// Saved (json, made when the hold first knows Mixtures): s.colony.alch = { v: 1, book: [key] oldest first, bad: [key] those
// that spoil, st: 1 once the first recipes were given }.
// Second age (v0.11 CHEM): rows with `age: 2` join the same tables once the hold knows Chemistry (usable). Their aspects have side
// 'tool': they work in machines, from a canister, and do nothing to anybody. mixInfo adds tools [aspects]; whyNot takes a machine as
// its third argument ('boiler', a structure id or a building); machineOf(b) its MACHINE row; firstWays(key) how an untried one is
// tried; allMixes(1) the first age alone. Loading and spraying: js/game/colony/chemistry.js. st: 2 once Chemistry's first were given.

import { ASPECT, BASE, INGREDIENT, OPPOSITES, PAIR, DELIVERY, MACHINE, ALCH, ALCH_WORDS as WD } from '../../data/alchemy.js';
import { setMadeRows } from '../../data/schema.js';
import { hash32 } from '../core/rand.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { emit } from '../core/events.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { SKILL_IDS } from '../core/schema.js';
import { def } from './defs.js';
import { spawn } from '../work/items.js';
import { BILL_HOOKS } from '../work/bills.js';
import { hasTech, learn, grantTech } from './research.js';
import { structDef, hasFlag } from '../world/defs.js';
import { sendLetter } from '../threat/letters.js';

const BASES = Object.keys(BASE), INGS = Object.keys(INGREDIENT), ASPECTS = Object.keys(ASPECT), WAYS = Object.keys(DELIVERY);
const at = new Map(INGS.map((id, i) => [id, i]));
const low = (t) => t.charAt(0).toLowerCase() + t.slice(1), cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const pairKey = (a, b) => (ASPECTS.indexOf(a) < ASPECTS.indexOf(b) ? a + '/' + b : b + '/' + a);
const PAIRS = new Map(PAIR.map((p) => [pairKey(p.ab[0], p.ab[1]), p]));
const UNDO = new Map(OPPOSITES.map(([a, b, why]) => [pairKey(a, b), why]));

// ---- the key ------------------------------------------------------------------------------------------------------------
/** The key of a base and one or two different ingredients, or null. */
export function mixKey(base, ings) {
  const l = (Array.isArray(ings) ? ings : [ings]).filter(Boolean);
  if (!own(BASE, base) || !l.length || l.length > 2 || !l.every((x) => own(INGREDIENT, x)) || (l.length === 2 && l[0] === l[1])) return null;
  return [base, ...l.slice().sort((a, b) => at.get(a) - at.get(b))].join('+');
}
const second = (key) => { const [b, ...l] = key.split('+'); return BASE[b].age === 2 || l.some((x) => INGREDIENT[x].age === 2); };
const listOf = (B, I) => { const out = []; for (const b of B) I.forEach((x, i) => { out.push(`${b}+${x}`); for (let j = i + 1; j < I.length; j++) out.push(`${b}+${x}+${I[j]}`); }); return Object.freeze(out); };
let every = null, first = null;
/** Every mixture there is, in row order; age 1: only those of the first age (the same list, in the same order, as before Chemistry). */
export function allMixes(age = 0) {
  if (age === 1) return first || (first = listOf(BASES.filter((b) => !BASE[b].age), INGS.filter((x) => !INGREDIENT[x].age)));
  return every || (every = listOf(BASES, INGS));
}

// ---- what a mixture is -----------------------------------------------------------------------------------------------------
const strengthOf = (b, ing) => ing.s + b.str + ((b.plus && b.plus[ing.aspect]) | 0);
/** One effect as it lands: strength 1-5, ticks and the tiles a flask reaches. */
function effect(b, aspect, s, o = {}) {
  const A = ASPECT[aspect], strength = clamp(s, 1, 5);
  const ticks = Math.floor((A.ticks * (100 + ALCH.stepPct * (strength - 3)) * b.time * (o.time || 100)) / 1000000);
  return Object.freeze({ aspect, strength, ticks: ticks - (ticks % 10), radius: Math.min(ALCH.rMax, b.r + (o.r | 0)) });
}
const nameWith = (e, what, b) => { const g = ALCH.grades[e.strength]; return `${g ? g + ' ' + low(what) : what} ${b.word}`; };
const orderIngs = (ings) => ings.map((id) => INGREDIENT[id]).sort((x, y) => ASPECTS.indexOf(x.aspect) - ASPECTS.indexOf(y.aspect) || at.get(x.id) - at.get(y.id));

function work(base, ings) {
  const b = BASE[base], I = orderIngs(ings), asp = I.map((x) => x.aspect), wet = I.filter((x) => (b.drowns || []).includes(x.aspect));
  const TOOL = asp.map((a) => ASPECT[a].side === 'tool'), tools = TOOL.some(Boolean);
  const spoilt = (why) => ({ effects: [], spoils: true, pair: null, name: `Spoiled ${b.word}`, does: null, why, words: why });
  const undo = I.length === 2 ? UNDO.get(pairKey(asp[0], asp[1])) : null;
  if (undo) return spoilt(fill(WD.spoil, { why: undo }));
  if (wet.length === I.length) return spoilt(fill(WD.drownedAll, { base: low(b.name), noun: [...new Set(wet.map((x) => ASPECT[x.aspect].noun))].join(WD.and) }));
  if (wet.length) {   // half of it drowns: the other half is left, a step weaker
    const x = I.find((q) => !wet.includes(q)), e = effect(b, x.aspect, strengthOf(b, x) - ALCH.weaker);
    if (tools) return { effects: [e], pair: null, name: nameWith(e, ASPECT[x.aspect].adj, b), does: null, tool: ASPECT[x.aspect].does, toolEnd: fill(WD.drownEnd, { base: low(b.name), noun: ASPECT[wet[0].aspect].noun }) };
    return { effects: [e], pair: null, name: nameWith(e, ASPECT[x.aspect].adj, b), does: ASPECT[x.aspect].does, end: fill(WD.drownEnd, { base: low(b.name), noun: ASPECT[wet[0].aspect].noun }) };
  }
  if (I.length === 1 || asp[0] === asp[1]) {
    const s = Math.max(...I.map((x) => strengthOf(b, x))) + (I.length === 2 ? ALCH.same : 0), e = effect(b, asp[0], s), A = ASPECT[asp[0]];
    if (tools) return { effects: [e], pair: null, name: nameWith(e, A.adj, b), does: null, tool: A.does, toolEnd: I.length === 2 ? WD.toolMore : '' };
    return { effects: [e], pair: null, name: nameWith(e, A.adj, b), does: A.does, end: I.length === 2 ? WD.moreEnd : '' };
  }
  const p = PAIRS.get(pairKey(asp[0], asp[1]));
  if (p) {
    const l = p.ab.map((a, k) => [a, strengthOf(b, I.find((x) => x.aspect === a)) + p.up[k]]).filter(([a]) => a !== p.drop).map(([a, s]) => effect(b, a, s, p));
    const t = tools && l.filter((e) => ASPECT[e.aspect].side === 'tool');
    return { effects: l, pair: p.id, name: nameWith(l[0], p.name, b), does: p.does, ...(t && t.length ? { tool: p.tool || ASPECT[t[0].aspect].does } : {}) };
  }
  const l = I.map((x) => effect(b, x.aspect, strengthOf(b, x) - ALCH.weaker));
  if (tools) {   // the part that works on people, and the part that works in a machine
    const who = asp.filter((a, k) => !TOOL[k]), in1 = asp.filter((a, k) => TOOL[k]).map((a) => ASPECT[a].brief);
    return { effects: l, pair: null, name: nameWith(l[0], `${ASPECT[asp[0]].adj} and ${low(ASPECT[asp[1]].adj)}`, b), does: who.length ? ASPECT[who[0]].does : null,
      tool: in1.length > 1 ? fill(WD.both, { a: in1[0], b: in1[1] }) : in1[0], toolEnd: in1.length > 1 ? WD.toolWeak : WD.bothEnd };
  }
  return { effects: l, pair: null, name: nameWith(l[0], `${ASPECT[asp[0]].adj} and ${low(ASPECT[asp[1]].adj)}`, b), does: fill(WD.both, { a: ASPECT[asp[0]].brief, b: ASPECT[asp[1]].brief }), end: WD.bothEnd };
}
const priceOf = (k, m) => { const d = def('item', k), q = m ? def('material', m) : null; return d ? Math.floor((d.value * (q ? q.value : 100)) / 100) : 0; };
const INFO = new Map();
/** Everything there is to know of a mixture, or null when the key is not one. Frozen and kept. */
export function mixInfo(key) {
  if (INFO.has(key)) return INFO.get(key);
  const [base, ...rest] = typeof key === 'string' ? key.split('+') : [], k = mixKey(base, rest);
  if (!k) return null;
  if (k !== key) return mixInfo(k);
  const b = BASE[base], ings = Object.freeze(k.split('+').slice(1)), w = work(base, ings);
  const side = (t) => w.effects.some((e) => ASPECT[e.aspect].side === t), harms = side('harm');
  const say = w.does ? `${w.does}, ${b.tail}${w.end || ''}` : null, inside = w.tool ? fill(WD.machine, { does: w.tool + (w.toolEnd || '') }) : null;
  const tools = Object.freeze(w.effects.map((e) => e.aspect).filter((a) => ASPECT[a].side === 'tool'));
  const info = Object.freeze({ key: k, name: w.name, base, ings, effects: Object.freeze(w.effects), good: side('help') && !harms, harms, lights: w.effects.some((e) => e.aspect === 'fire'),
    spoils: w.spoils === true, pair: w.pair, does: say, words: w.words || [say && `${WD.touch} ${say}.`, inside].filter(Boolean).join(' '), why: w.why || null, tools, inside });
  INFO.set(k, info);
  return info;
}
export const mixName = (key) => { const m = mixInfo(key); return m ? m.name : null; };
/** The sentence of a mixture for one use: 'Everyone it splashes heals and hurts less, at once.' */
export function mixSay(key, delivery) { const m = mixInfo(key), d = own(DELIVERY, delivery) ? DELIVERY[delivery] : null; return !m ? null : m.does && d ? `${d.who} ${m.does}.${d.age === 2 && m.inside ? ' ' + m.inside : ''}` : m.words; }
/** What a batch of base and ingredients is worth, in tenths of a coin. */
export function mixCost(key) {
  const m = mixInfo(key);
  if (!m) return 0;
  const b = BASE[m.base];
  return m.ings.reduce((n, id) => n + INGREDIENT[id].n * priceOf(INGREDIENT[id].k, INGREDIENT[id].m), b.k ? b.n * priceOf(b.k, b.m) : 0);
}
/** The mixture a stack, a bundle or a goods row carries, or null. */
export function mixOf(it) { return it && typeof it.m === 'string' && it.m.includes('+') && deliveryOfItem(it.k) && mixInfo(it.m) ? it.m : null; }
// A mixture asked for as a material: a name for every screen, and a price that follows what went in. Only true keys.
const MADE = new Map();
function materialOf(key) {
  if (MADE.has(key)) return MADE.get(key);
  const m = mixInfo(key);
  if (!m || m.key !== key) return null;
  MADE.set(key, null);   // the price asks for its ingredients' materials, never for itself
  const row = Object.freeze({ id: key, name: m.name, group: 'mineral', hp: 100, work: 100, beauty: 0, value: 100 + ALCH.valuePct * mixCost(key), tags: Object.freeze([]), tint: m.effects.length ? ASPECT[m.effects[0].aspect].tint : '#8a8378' });
  MADE.set(key, row);
  return row;
}
setMadeRows('material', materialOf);

// ---- deliveries ---------------------------------------------------------------------------------------------------------------
const byItem = new Map(WAYS.map((w) => [DELIVERY[w].item, w])), byRecipe = new Map(WAYS.map((w) => [DELIVERY[w].recipe, w]));
export const deliveryOfItem = (k) => byItem.get(k) || null;
export const deliveryOfRecipe = (id) => byRecipe.get(id) || null;
export const itemOfDelivery = (d) => (own(DELIVERY, d) ? DELIVERY[d].item : null);
/** The MACHINE row of a building, a structure id or a row's own id, or null: what can be loaded there. */
const ofDef = new Map(Object.values(MACHINE).flatMap((r) => (r.of || []).map((id) => [id, r])));
export function machineOf(b) {
  const id = b && typeof b === 'object' ? b.def : b;
  if (!id) return null;
  const r = ofDef.get(id);
  if (r) return r;
  if (own(MACHINE, id)) return MACHINE[id];
  const d = structDef(id);
  return d && hasFlag(d, 'wall') ? MACHINE.wall : null;
}
const doesOf = (m) => (m.tools.length ? m.tools.map((a) => ASPECT[a].brief).join(WD.and) : WD.fitPeople);
/** Why mixture m does nothing in machine r, in a sentence; null when it does something. */
function whyNotIn(r, m) {
  if (!r) return WD.noMachine;
  if (r.takes === '*') {
    if (m.effects.some((e) => e.aspect === 'blast')) return WD.sprayBlast;
    return m.effects.some((e) => ASPECT[e.aspect].side !== 'tool') ? null : fill(WD.sprayTool, { does: doesOf(m) });
  }
  return m.effects.some((e) => r.takes.includes(e.aspect)) ? null : fill(WD.fitNot, { a: r.a, need: r.takes.map((a) => ASPECT[a].need || ASPECT[a].brief).join(WD.or), does: doesOf(m) });
}
/** Why a mixture makes no sense in a delivery (and, for a canister, in a machine), in a sentence; null when it does. */
export function whyNot(delivery, key, machine = null) {
  const m = mixInfo(key), D = own(DELIVERY, delivery) ? DELIVERY[delivery] : null;
  if (!m) return WD.noKey;
  if (!D) return WD.noWay;
  if (m.spoils) return m.why;
  if (delivery === 'canister') return machine ? whyNotIn(machineOf(machine), m) : null;   // something takes every mixture: a machine, a sprayer or the rock
  if (m.tools.length === m.effects.length) return WD.toolOnly;
  if (delivery === 'potion') { const p = m.pair && PAIR.find((x) => x.id === m.pair), bad = m.effects.find((e) => ASPECT[e.aspect].dry); return bad && !(p && p.drink) ? ASPECT[bad.aspect].dry : null; }
  if (m.good && delivery === 'coated') return WD.friendArrow;
  if (m.good && delivery === 'vessel') return WD.friendSiege;
  return null;
}

// ---- the recipe book ----------------------------------------------------------------------------------------------------------
const rec = (s) => (s && s.colony && s.colony.alch) || null;
const ensure = (s) => rec(s) || (s.colony.alch = { v: ALCH.v, book: [], bad: [], st: 0 });
/** Does the hold know Mixtures? */
export const mixesOn = (s) => !!s && !!s.colony && hasTech(s, 'mixtures');
/** The mixtures the hold knows how to make, newest first (those that spoil are not among them). */
export const bookOf = (s) => { const r = rec(s); return r ? r.book.slice().reverse() : []; };
/** Does the hold know what this one does (a spoiled one too)? */
export const knows = (s, key) => { const r = rec(s); return !!r && (r.book.includes(key) || r.bad.includes(key)); };
const ingWords = (m) => m.ings.map((id) => low(INGREDIENT[id].name)).join(WD.and);
const baseWord = (m) => low(BASE[m.base].name);
/** What the nose says of a pairing nobody has tried. */
export function hintOf(s, base, ings) {
  const k = mixKey(base, ings), m = k ? mixInfo(k) : null;
  if (!m) return null;
  const b = BASE[base], I = orderIngs(m.ings), asp = I.map((x) => x.aspect), wet = I.find((x) => (b.drowns || []).includes(x.aspect));
  const more = wet ? fill(WD.hintDrown, { base: low(b.name) }) : I.length < 2 ? '' : asp[0] === asp[1] ? WD.hintSame : UNDO.has(pairKey(asp[0], asp[1])) ? WD.hintOpposite : m.pair ? WD.hintPair : WD.hintPlain;
  return [ASPECT[(m.pair ? PAIR.find((p) => p.id === m.pair).ab[0] : asp[0])].smell, more].filter(Boolean).join(' ');
}
/**
 * Write a mixture into the hold's book. how: 'tried' (who made it), 'settler' or 'document' (who knew or read it): a short
 * letter each; 'quiet' (a battle report or a first page tells it). Returns true when it was new.
 */
export function learnMix(s, key, how = 'quiet', who = null) {
  const m = mixInfo(key);
  if (!m || knows(s, m.key)) return false;
  const r = ensure(s), v = { name: m.name, who: who || WD.someone, ings: ingWords(m), base: baseWord(m), words: m.words };
  (m.spoils ? r.bad : r.book).push(m.key);
  const L = how === 'tried' ? (m.spoils ? [WD.badTitle, WD.badText] : [WD.newTitle, WD.newText]) : how === 'settler' ? [WD.broughtTitle, WD.settlerText] : how === 'document' ? [WD.broughtTitle, WD.docText] : null;
  if (L) sendLetter(s, 'minor', { title: fill(L[0], v), text: fill(L[1], v), data: { k: 'mix', mix: m.key } });
  return true;
}
let named = null, named2 = null;
/** Has this mixture a name of its own? (As mixInfo(key).pair, without working the mixture out.) */
function isNamed(key) {
  const [b, x, y] = key.split('+');
  if (!y) return false;
  const p = INGREDIENT[x].aspect, q = INGREDIENT[y].aspect, wet = BASE[b].drowns || [];
  return p !== q && !wet.includes(p) && !wet.includes(q) && PAIRS.has(pairKey(p, q));
}
/** A named mixture the hold does not know yet, picked by h (a hash), or null: what a stranger, a book or a beaten foe brings. */
export function bringRecipe(s, h) {
  if (!mixesOn(s)) return null;
  if (!named) named = allMixes(1).filter(isNamed);
  const chem = hasTech(s, 'chemistry');
  if (chem && !named2) named2 = allMixes().filter(isNamed);
  const L = chem ? named2 : named;
  for (let j = 0, i = (h >>> 0) % L.length; j < L.length; j++, i = (i + 1) % L.length) if (!knows(s, L[i])) return L[i];
  return null;
}
// A recipe on paper is an ordinary book whose title says it all: 'On Frostbite oil, from salt and lye' (knowsources.js).
export const recipeTitle = (key) => { const m = mixInfo(key); return m ? fill(WD.docTitle, { name: m.name.toLowerCase(), ings: ingWords(m) }) : null; };
const byWord = new Map(INGS.map((id) => [low(INGREDIENT[id].name), id]));
/** The mixture an unread recipe teaches the hold, or null (any other book, or one it knows already). */
export function recipeIn(s, it) {
  if (!it || it.k !== 'book' || typeof it.name !== 'string' || !it.name.startsWith('On ')) return null;
  const at0 = it.name.lastIndexOf(', from '), l = at0 < 0 ? [] : it.name.slice(at0 + 7).split(WD.and).map((w) => byWord.get(w));
  if (!l.length || l.includes(undefined)) return null;
  const k = BASES.map((b) => mixKey(b, l)).find((q) => q && recipeTitle(q) === it.name);
  return k && !knows(s, k) && (hasTech(s, 'chemistry') || !second(k)) ? k : null;
}

// ---- what the bench can make ----------------------------------------------------------------------------------------------------
/** Units of a kind (and material) lying anywhere in the hold, not forbidden. k null (water): there is always enough. */
export function haveOf(s, k, m = null) {
  if (!k) return 999;
  let n = 0;
  for (const id of (s.rt && s.rt.idx && s.rt.idx.items && s.rt.idx.items[k]) || []) { const it = s.items[id]; if (it && !it.f && (!m || it.m === m)) n += it.n; }
  return n;
}
/** May the hold work with this row (a base, an ingredient, a delivery) yet? */
export const usable = (s, row) => !row.age || row.age === 1 || (row.age === 2 && hasTech(s, 'chemistry'));
/** May the hold work with everything in this mixture, and this way of using it? */
const allowed = (s, m, D) => usable(s, D) && usable(s, BASE[m.base]) && m.ings.every((id) => usable(s, INGREDIENT[id]));
/** The deliveries an untried mixture may first be made in: a flask teaches what it does to people, a canister what it does in a machine. */
export function firstWays(key) {
  const m = mixInfo(key), T = m ? m.ings.filter((id) => ASPECT[INGREDIENT[id].aspect].side === 'tool').length : 0;
  return !m ? [] : T === 0 ? ['flask'] : T < m.ings.length && !(m.tools.length && m.tools.length === m.effects.length) ? ['flask', 'canister'] : ['canister'];
}
export const baseList = () => BASES.map((id) => BASE[id]);
export const ingredientList = () => INGS.map((id) => INGREDIENT[id]);
const nameOf = (k, m) => (k === 'gem' && m ? (def('material', m) || {}).name : m ? `${(def('material', m) || {}).name} ${low((def('item', k) || { name: k }).name)}` : (def('item', k) || { name: k }).name);
/** What a batch takes besides its vessel: [{ k, m, n }]. */
function partsOf(delivery, key) {
  const m = mixInfo(key), D = DELIVERY[delivery], b = BASE[m.base], out = [];
  const add = (k, mat, n) => { const e = out.find((x) => x.k === k && x.m === mat); if (e) e.n += n; else out.push({ k, m: mat, n }); };   // salt in brine is one heap
  if (b.k) add(b.k, b.m, b.n * D.dose);
  for (const id of m.ings) add(INGREDIENT[id].k, INGREDIENT[id].m, INGREDIENT[id].n * D.dose);
  return out;
}
/** Can the hold make a batch now? never: it makes no sense this way, or not yet; first: nobody has made it before. */
export function canMake(s, delivery, key) {
  const m = mixInfo(key), D = own(DELIVERY, delivery) ? DELIVERY[delivery] : null;
  const no = (why, o = {}) => ({ ok: false, why, never: true, first: false, makes: D ? D.makes : 0, needs: [], ...o });
  if (!m) return no(WD.noKey);
  if (!D) return no(WD.noWay);
  const known = knows(s, m.key), first = !known;
  const ways = known ? null : firstWays(m.key);
  const why = known ? whyNot(delivery, m.key) : ways.includes(delivery) ? null : ways.length > 1 ? WD.canFirst : ways[0] === 'canister' ? WD.canOnly : WD.flaskFirst;
  if (why) return no(why, { first });
  const row = ([k, n]) => ({ k, m: null, name: nameOf(k, null), have: haveOf(s, k), want: n });
  const pots = D.vessel.map(row), pot = pots.find((p) => p.have >= p.want) || pots.slice().sort((a, b) => b.have * a.want - a.have * b.want)[0];
  const needs = [pot, ...partsOf(delivery, m.key).map((p) => ({ k: p.k, m: p.m, name: nameOf(p.k, p.m), have: haveOf(s, p.k, p.m), want: p.n }))];
  const out = { ok: true, why: null, never: false, first, makes: D.makes, needs }, lack = needs.filter((n) => n.have < n.want);
  if (!hasTech(s, 'mixtures')) return { ...out, ok: false, why: WD.noTech };
  if (!allowed(s, m, D)) return { ...out, ok: false, why: WD.noTech2 };
  return lack.length ? { ...out, ok: false, why: fill(WD.need, { list: lack.map((n) => fill(WD.needOne, { n: n.want - n.have, what: low(n.name) })).join(WD.and) }) } : out;
}
/**
 * The best mixture for an effect and a use: one from the book the hold can make now, else an untried single ingredient it can
 * try, else the nearest of either. Strong ones first, but a jewel is not spent where honey does. null: nothing works that way.
 */
export function bestFor(s, aspect, delivery) {
  if (!own(ASPECT, aspect) || !own(DELIVERY, delivery)) return null;
  const S = ALCH.score, help = ASPECT[aspect].side === 'help', seen = new Set(), rows = [];
  const look = (key) => {
    const m = mixInfo(key), j = m.effects.findIndex((e) => e.aspect === aspect);
    if (seen.has(key) || j < 0 || whyNot(delivery, key)) return;
    seen.add(key);
    const c = canMake(s, delivery, key), lack = c.needs.reduce((n, x) => n + Math.max(0, x.want - x.have) * priceOf(x.k, x.m), 0);
    const score = m.effects[j].strength * S.strength - Math.floor(mixCost(key) / S.costDiv) - (j > 0 ? S.second : 0) - (help && m.harms ? S.wrong : 0);
    rows.push({ key, g: (c.ok ? 0 : 2) + (c.first ? 1 : 0), lack: c.ok ? 0 : lack, score });
  };
  for (const key of bookOf(s)) look(key);
  for (const id of INGS) if (INGREDIENT[id].aspect === aspect && usable(s, INGREDIENT[id])) for (const b of BASES) if (usable(s, BASE[b])) look(mixKey(b, [id]));
  rows.sort((a, b) => a.g - b.g || a.lack - b.lack || b.score - a.score || (a.key < b.key ? -1 : 1));
  return rows.length ? rows[0].key : null;
}
/** The bill that makes n batches of a mixture (keep: until n are in stock). */
export function mixBill(delivery, key, n = 1, keep = false) {
  const m = mixInfo(key), D = own(DELIVERY, delivery) ? DELIVERY[delivery] : null;
  return m && D ? { recipe: D.recipe, ingredients: { mix: m.key }, mode: keep ? 'until' : 'count', n: Math.max(1, n | 0) * (keep ? D.makes : 1), paused: false } : null;
}

// ---- the bench at work (work/bills.js BILL_HOOKS.mix) ---------------------------------------------------------------------------
const level = (col) => { const e = col && col.sk && col.sk[SKILL_IDS.indexOf('medicine')]; return e ? e[0] | 0 : 0; };
/** Units out of one batch: a better hand gets a little more, never less. */
export function yieldOf(s, D, col, mark) {
  const pct = D.makes * (100 + ALCH.yieldPer * level(col)), n = Math.floor(pct / 100);
  return n + (hash32((s.seed >>> 0) || 1, 'mix', s.tick, mark) % 100 < pct % 100 ? 1 : 0);
}
const HOOK = Object.freeze({
  /** Is a mixture bill worth starting (the key is one, and it makes sense this way or is a first try)? */
  ok(s, r, key) { const m = mixInfo(key); return !!m && m.key === key && own(DELIVERY, r.mix) && allowed(s, m, DELIVERY[r.mix]) && (knows(s, key) ? !whyNot(r.mix, key) : firstWays(key).includes(r.mix)); },
  /** What goes in, as recipe rows; the vessel's may name others (`or`). */
  inputs(r, key) {
    if (!mixInfo(key) || !own(DELIVERY, r.mix)) return r.in || [];
    const v = DELIVERY[r.mix].vessel.map(([k, n]) => ({ k, n }));
    return [{ ...v[0], or: v.slice(1) }, ...partsOf(r.mix, key).map((p) => (p.m ? { k: p.k, mat: p.m, n: p.n } : { k: p.k, n: p.n }))];
  },
  /** A batch is done: its goods beside the maker, and what it does in the book. Returns true when the bill must go (it spoils). */
  done(s, r, key, col, b, x, y, bundles) {
    const m = mixInfo(key), D = DELIVERY[r.mix], z = b.z | 0;
    learnMix(s, key, 'tried', col ? String(col.name).split(' ')[0] : null);
    if (m.spoils) { for (const [k, n] of D.vessel) if (k !== 'wood' && bundles.some((q) => q.k === k)) { spawn(s, k, null, 0, n, x, y, { z }); break; } return true; }
    const id = spawn(s, D.item, key, 0, yieldOf(s, D, col, b.id), x, y, { z });
    emit(s, 'crafted', { itemId: id, k: D.item, q: 0, colId: col ? col.id : null });
    return false;
  },
  /** What a unit of a kind is worth when it carries this mixture. */
  value(k, m, value) { const d = deliveryOfItem(k) ? materialOf(m) : null; return d ? Math.floor((value * d.value) / 100) : value; },
});

// ---- the hour ----------------------------------------------------------------------------------------------------------------------
/** Who knows Alchemy knows Mixtures (an old hold's bench moved to it); and who first knows Mixtures can make a few. */
export function alchHour(s) {
  if (!s.colony) return;
  if (hasTech(s, 'alchemy') && !hasTech(s, 'mixtures') && !learn(s, 'mixtures')) grantTech(s, 'mixtures');
  if (!hasTech(s, 'mixtures')) return;
  const r = ensure(s), begin = (st, keys, title, text) => {
    r.st = st;
    const l = keys.filter((k) => learnMix(s, k)).map((k) => low(mixName(k)));
    if (l.length) sendLetter(s, 'minor', { title, text: fill(text, { list: l.length > 1 ? l.slice(0, -1).join(', ') + WD.and + l[l.length - 1] : l[0] }), data: { k: 'mixStart' } });
  };
  if (!r.st) begin(1, ALCH.start, WD.startTitle, WD.startText);
  if (r.st < 2 && hasTech(s, 'chemistry')) begin(2, ALCH.start2, WD.start2Title, WD.start2Text);   // v0.11 CHEM
}
const alchSystem = (s) => { if (s.tick % TICKS_PER_HOUR === 0) alchHour(s); };
/** Register the bench's hook and the hourly step (idempotent). */
export function installAlchemy() {
  BILL_HOOKS.mix = HOOK;
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'alchemy')) registerSystem('colony', 'alchemy', alchSystem, 121);
}
