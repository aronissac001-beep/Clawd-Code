// The law book and government (EMBERCROWN-CITY.md 5.7, H17; step C3.4). Owner M. Data (G): js/data/laws.js
// LAW_DATA (kinds lawCat and law, registered through js/data/city/circles.js), LAW_LEGACY, RULE_BY_CIVKIND;
// circles RULES (js/data/city/circles.js). The Moot (C3.5) votes through setVoteHook; justice (K) reads the Order
// sentence offset and routes the old Settings > Laws switch here through justice.setLawBook.
//
// Saved state: s.colony.polity.book (inside the polity record, so a hold without circles has no book and runs
// nothing here: the legacy hashes hold until C3.8 re-baselines). Created lazily by ensureBook (the daily step of a
// hold with a polity record, or the first proposal):
//   { v: 1,
//     cur:   { lawId: optId }        the option in force, every law row
//     since: { lawId: day }          the day the option took force (-1: the founding default; no cooldown)
//     pend:  [[lawId, optId, at, by]] changes waiting for the dawn tick `at` (one per law; sorted by law id)
//     failed:{ lawId: day }          a failed Moot vote: no new proposal for RULES.failedLawWaitDays
//     fx:    { effect: n }           the summed effects of the options in force, rebuilt only at dawn }
//
// Rules (5.7):
//   - a change is proposed (proposeLaw). If the government says the Moot votes (gov.moot 'vote'), or the change is
//     to the Rule (two thirds, always), the Moot votes through the vote hook; a Rule change with no Moot is refused
//     unless it comes by seizure (5.6) or independence (7.4) (enactLaw).
//   - a passed change takes force at the next dawn (06:00) and only then: cur, since and fx change in the dawn step.
//     Every effect is read from fx (lawEffect), so nothing a law does moves between dawns.
//   - after taking force a law waits its row's cooldownDays before the next change (seizure and independence
//     excepted). A failed vote bars the law for RULES.failedLawWaitDays.
//   - standing: at the dawn a change takes force, each circle that backs the new option (or opposed the old one)
//     gains LAW_STANDING, each that opposes it (or backed the old one) loses it; the family standing effects
//     (commonsStanding, watchStanding, templeStanding, kinStanding) move that family's circles by their difference.
//     A Kin circle backs the options its people lean to (ancestries.js lawLean).
//   - old saves: the single Settings > Laws switch (s.colony.laws) maps to the Order law `justice` (LAW_LEGACY);
//     with a book, the switch proposes that law, and the dawn step sets s.colony.laws to match (justice.forceLaws).
//   - the default Rule: with a liege, RULE_BY_CIVKIND of the liege's civ kind (Liege-held for a realm); without one,
//     Band (5.8).
//
// C4.4 (8.2 lawcodes): in a book of v >= CODES_V the Order and Labour categories (CODE_CATS) are written law: a change
// to one of their laws needs the Law codes tech (lawLocked); what is in force stays in force. The old Settings > Laws
// switch (the Order law `justice` between its two legacy options) is never locked. A book reaches CODES_V only by
// ensureCodes (the 'lawcodes' sub-migration once ERAS2 is on, a new hold under ERAS2 from js/main.js, tests), so a v1
// book runs exactly as before (the legacy hashes hold).
//
// Determinism: no random draws. Everything runs in law-row order and circle-id order.

import { TICKS_PER_DAY, TICKS_PER_HOUR, START_HOUR, dayOf } from '../core/time.js';
import { all, def } from '../core/content.js';
import { ancField } from '../../data/schema.js';
import { LAW_LEGACY, RULE_BY_CIVKIND } from '../../data/laws.js';
import { RULES } from '../../data/city/circles.js';
import { CIVKINDS } from '../../data/realm/civkinds.js';
import { polityRec, ensurePolity, circlesOf, addStanding } from './circles.js';
import { lawEffect } from './citymod.js';
import { lawsOn, forceLaws, setLawBook } from '../colony/justice.js';
import { liegeCiv, realmRec, addGoodwill, factionOfCiv, GOODWILL_IDS } from '../colony/factions.js';
import { hasTech } from '../colony/research.js';
import { registerSubMigration } from '../core/state.js';

export const BOOK_V = 1;
/** C4.4: the book version from which Order and Labour need Law codes. */
export const CODES_V = 2;
export const CODE_CATS = Object.freeze(['order', 'labour']);
export const CODES_TECH = 'lawcodes';
export const DAWN_HOUR = START_HOUR;
/** Standing a circle gains (loses) when an option it backs (opposes) takes force. G request: RULES.lawStanding. */
export const LAW_STANDING = RULES.lawStanding !== undefined ? RULES.lawStanding | 0 : 10;
const DAWN0 = DAWN_HOUR * TICKS_PER_HOUR;
const FAM_ST = Object.freeze({ commonsStanding: 'commons', watchStanding: 'watch', templeStanding: 'temple', kinStanding: 'kin' });

// ---- rows ------------------------------------------------------------------------------------------------------
/** The law rows in data order. */
export const lawRows = () => all('law');
export const lawRow = (id) => def('law', id) || null;
export const optionOf = (lawId, optId) => { const r = lawRow(lawId); return (r && r.options.find((o) => o.id === optId)) || null; };
export const catOf = (lawId) => { const r = lawRow(lawId); return r ? def('lawCat', r.cat) : null; };

/** The next dawn tick strictly after `tick`. */
export const nextDawn = (tick) => (Math.floor((tick - DAWN0) / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + DAWN0;

// ---- the record ------------------------------------------------------------------------------------------------
/** The book, or null (no polity, or not made yet). */
export const bookOf = (s) => { const p = polityRec(s); return (p && p.book) || null; };

/** The default Rule (5.8): by the liege's civ kind; Band without a liege. */
export function defaultRule(s) {
  const L = liegeCiv(s);
  if (L === null) return 'band';
  const R = realmRec(s), c = R && R.tables.civs[L];
  const kind = c ? (typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id : c.kind) : null;
  const o = (kind && RULE_BY_CIVKIND[kind]) || 'liege';
  return optionOf('rule', o) ? o : 'band';
}

/** Create the book if absent (idempotent; creates the polity record too). */
export function ensureBook(s) {
  const p = ensurePolity(s);
  if (!p.book || typeof p.book !== 'object') {
    const cur = {}, since = {};
    for (const r of lawRows()) { cur[r.id] = r.default; since[r.id] = -1; }
    if (cur.rule !== undefined) cur.rule = defaultRule(s);
    const leg = LAW_LEGACY.justice;
    if (cur.justice !== undefined && leg) cur.justice = lawsOn(s) ? leg.on : leg.off;
    p.book = { v: BOOK_V, cur, since, pend: [], failed: {}, fx: {} };
    p.book.fx = sumEffects(p.book.cur);
  }
  const b = p.book;
  if (!b.cur || typeof b.cur !== 'object') b.cur = {};
  if (!b.since || typeof b.since !== 'object') b.since = {};
  if (!Array.isArray(b.pend)) b.pend = [];
  if (!b.failed || typeof b.failed !== 'object') b.failed = {};
  for (const r of lawRows()) {   // rows added after the book was made (append-only data): their default, no cooldown
    if (!optionOf(r.id, b.cur[r.id])) b.cur[r.id] = r.default;
    if (!Number.isInteger(b.since[r.id])) b.since[r.id] = -1;
  }
  if (!b.fx || typeof b.fx !== 'object') b.fx = sumEffects(b.cur);
  return b;
}

/** The summed effects of the options in `cur` (keys in first-seen order, zeros dropped). */
export function sumEffects(cur) {
  const fx = {};
  for (const r of lawRows()) {
    const o = optionOf(r.id, cur[r.id]);
    if (!o || !o.effects) continue;
    for (const [k, v] of Object.entries(o.effects)) fx[k] = (fx[k] | 0) + (v | 0);
  }
  for (const k of Object.keys(fx)) if (!fx[k]) delete fx[k];
  return fx;
}

// ---- reading -----------------------------------------------------------------------------------------------------
/** The option in force for a law (the row default with no book). */
export function lawOf(s, lawId) {
  const b = bookOf(s);
  if (b && b.cur[lawId] !== undefined) return b.cur[lawId];
  const r = lawRow(lawId);
  return r ? r.default : null;
}
export { lawEffect };
/** The Order sentence offset (justice.js): -1 lenient, +1 harsh. */
export const sentenceOffset = (s) => lawEffect(s, 'sentence');
/** The government: the Rule option row's gov ({ head, moot, seats }) and its id. */
export function govOf(s) {
  const id = bookOf(s) ? lawOf(s, 'rule') : defaultRule(s);
  const o = optionOf('rule', id);
  return { id, name: o ? o.name : id, ...(o && o.gov ? o.gov : { head: 'founder', moot: 'advise', seats: 'power' }) };
}
/** Does a change to this law go to a Moot vote, and at what share? null: the head decides. */
export function voteNeed(s, lawId) {
  const r = lawRow(lawId);
  if (!r) return null;
  if (r.cat === 'rule') return 'twothirds';
  if (govOf(s).moot !== 'vote') return null;
  const c = def('lawCat', r.cat);
  return (c && c.vote) || 'majority';
}
/** Days until this law may change again (0: now). */
export function cooldownLeft(s, lawId, day = dayOf(s.tick)) {
  const b = bookOf(s), r = lawRow(lawId);
  if (!b || !r) return 0;
  const since = b.since[lawId];
  const c = Number.isInteger(since) && since >= 0 ? since + (r.cooldownDays | 0) - day : 0;
  const f = Number.isInteger(b.failed[lawId]) ? b.failed[lawId] + (RULES.failedLawWaitDays | 0) - day : 0;
  return Math.max(0, c, f);
}
export const pendingOf = (s, lawId) => { const b = bookOf(s); return (b && b.pend.find((p) => p[0] === lawId)) || null; };

// ---- law codes (C4.4) ------------------------------------------------------------------------------------------
/** Does this hold's book follow the law-codes rule (v >= CODES_V)? */
export const codesRule = (s) => { const b = bookOf(s); return !!b && (b.v | 0) >= CODES_V; };
/** Is a change to this law barred until Law codes is known? (Order and Labour, in a CODES_V book.) */
export function lawLocked(s, lawId) {
  const r = lawRow(lawId);
  return !!r && CODE_CATS.includes(r.cat) && codesRule(s) && !hasTech(s, CODES_TECH);
}
/** Move the book to the law-codes rule (idempotent; makes the polity record and the book if absent). */
export function ensureCodes(s) {
  const b = ensureBook(s);
  if ((b.v | 0) < CODES_V) b.v = CODES_V;
  return b;
}
// C4.4: an old hold's book follows the law-codes rule on load once ERAS2 is on (dark until C4.7); after 'polity' (60)
registerSubMigration('lawcodes', (s) => { if (!s.colony || !s.colony.polity || codesRule(s)) return false; ensureCodes(s); return true; }, { flag: 'ERAS2', order: 70 });

// ---- stances ---------------------------------------------------------------------------------------------------
const sideMatch = (side, c) => side === c.row || side === c.fam;
const leanOf = (c) => (c.fam === 'kin' ? ancField(def('ancestry', c.sub), 'lawLean') || [] : []);
/** A circle's stance on an option: 1 backs, -1 opposes, 0 neither (backing wins over opposing). */
export function stanceOf(c, lawId, opt) {
  const o = optionOf(lawId, opt);
  if (!o) return 0;
  if ((o.backers || []).some((x) => sideMatch(x, c)) || leanOf(c).includes(`${lawId}:${opt}`)) return 1;
  if ((o.opposers || []).some((x) => sideMatch(x, c))) return -1;
  return 0;
}
/** Every circle's stance on changing lawId to opt: [[cid, stance]] (new option's stance minus the old one's, clamped). */
export function stancesOn(s, lawId, opt) {
  const old = lawOf(s, lawId);
  return circlesOf(s).map((c) => { const d = stanceOf(c, lawId, opt) - stanceOf(c, lawId, old); return [c.id, d > 0 ? 1 : d < 0 ? -1 : 0]; });
}

// ---- the Moot hook (C3.5) ----------------------------------------------------------------------------------------
let voteHook = null;
/**
 * moot.js hands over vote(s, { law, opt, need: 'majority' | 'twothirds' }) -> { pass: bool, yes, no } when the hold
 * has a seated Moot, or null when it has none.
 */
export function setVoteHook(fn) { voteHook = typeof fn === 'function' ? fn : null; }

// ---- changes -----------------------------------------------------------------------------------------------------
const TEXT = Object.freeze({
  noLaw: 'No such law.', noOpt: 'No such choice for that law.', same: 'That law is already in force.',
  pending: 'A change to that law waits for the dawn.', codes: 'Order and Labour laws need Law codes first.', noMoot: 'A change of government needs two thirds of the Moot.',
  cooldown: 'That law changed lately: it may change again in {n} days.', failed: 'The Moot voted it down.',
});
const fill = (t, n) => t.replace('{n}', String(n));

function queue(s, b, lawId, opt, by) {
  b.pend = b.pend.filter((p) => p[0] !== lawId);
  b.pend.push([lawId, opt, nextDawn(s.tick), by]);
  b.pend.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
}

/**
 * Propose a change (the player, or the head of the hold). Returns { ok, at? (the dawn tick it takes force),
 * vote? ({ pass, yes, no }), reason? }.
 */
export function proposeLaw(s, lawId, opt, by = 'player', legacySwitch = false) {
  const r = lawRow(lawId);
  if (!r) return { ok: false, reason: TEXT.noLaw };
  if (!optionOf(lawId, opt)) return { ok: false, reason: TEXT.noOpt };
  const b = ensureBook(s);
  if (!legacySwitch && lawLocked(s, lawId)) return { ok: false, reason: TEXT.codes };
  if (pendingOf(s, lawId)) return { ok: false, reason: TEXT.pending };
  if (b.cur[lawId] === opt) return { ok: false, reason: TEXT.same };
  const left = cooldownLeft(s, lawId);
  if (left > 0) return { ok: false, reason: fill(TEXT.cooldown, left) };
  const need = voteNeed(s, lawId);
  let vote = null;
  if (need) {
    vote = voteHook ? voteHook(s, { law: lawId, opt, need }) : null;
    if (!vote) {
      if (r.cat === 'rule') return { ok: false, reason: TEXT.noMoot };
    } else if (!vote.pass) {
      b.failed[lawId] = dayOf(s.tick);
      return { ok: false, reason: TEXT.failed, vote };
    }
  }
  queue(s, b, lawId, opt, by);
  return { ok: true, at: nextDawn(s.tick), vote };
}

/** A change forced by a seizure (5.6) or independence (7.4): no vote, no cooldown; it still waits for the dawn. */
export function enactLaw(s, lawId, opt, by = 'seizure') {
  if (!lawRow(lawId)) return { ok: false, reason: TEXT.noLaw };
  if (!optionOf(lawId, opt)) return { ok: false, reason: TEXT.noOpt };
  const b = ensureBook(s);
  if (b.cur[lawId] === opt) { b.pend = b.pend.filter((p) => p[0] !== lawId); return { ok: true, at: s.tick }; }
  queue(s, b, lawId, opt, by);
  return { ok: true, at: nextDawn(s.tick) };
}

/** Withdraw a change still waiting for the dawn. */
export function withdrawLaw(s, lawId) {
  const b = bookOf(s);
  if (!b || !pendingOf(s, lawId)) return false;
  b.pend = b.pend.filter((p) => p[0] !== lawId);
  return true;
}

function standingFor(s, lawId, from, to) {
  const oFrom = optionOf(lawId, from), oTo = optionOf(lawId, to);
  const famD = {};
  for (const [k, fam] of Object.entries(FAM_ST)) {
    const d = ((oTo && oTo.effects && oTo.effects[k]) | 0) - ((oFrom && oFrom.effects && oFrom.effects[k]) | 0);
    if (d) famD[fam] = d;
  }
  for (const c of circlesOf(s).slice()) {
    let d = (stanceOf(c, lawId, to) - stanceOf(c, lawId, from)) * LAW_STANDING;
    d += famD[c.fam] | 0;
    if (d) addStanding(s, c.id, d);
  }
}

/** Word travels: every people the hold has a standing with thinks better or worse of it by the change in the law's goodwill
 *  (the difference, as with the circles: a law kept from the founding day moves nothing). */
function goodwillFor(s, lawId, from, to) {
  const g = (id) => { const o = optionOf(lawId, id); return (o && o.effects && o.effects.goodwill) | 0; }, d = g(to) - g(from);
  if (!d) return;
  for (const id of GOODWILL_IDS) addGoodwill(s, id, d);
  for (const row of ((s.realm && s.realm.stand) || []).slice()) if (!GOODWILL_IDS.includes(factionOfCiv(s, row[0]))) addGoodwill(s, 'c' + row[0], d);
}

/** The dawn step: every change whose dawn has come takes force. Returns the changes [[law, from, to, by]]. */
export function lawsDawn(s) {
  const b = bookOf(s);
  if (!b || !b.pend.length) return [];
  const out = [], keep = [], day = dayOf(s.tick);
  for (const p of b.pend) {
    if (p[2] > s.tick) { keep.push(p); continue; }
    const [lawId, opt, , by] = p;
    if (!optionOf(lawId, opt)) continue;
    const from = b.cur[lawId];
    b.cur[lawId] = opt;
    b.since[lawId] = day;
    out.push([lawId, from, opt, by]);
  }
  b.pend = keep;
  if (!out.length) return out;
  b.fx = sumEffects(b.cur);
  for (const [lawId, from, to] of out) {
    standingFor(s, lawId, from, to);
    goodwillFor(s, lawId, from, to);
    if (lawId === 'justice') {
      const leg = LAW_LEGACY.justice;
      forceLaws(s, !(leg && to === leg.off));
    }
  }
  return out;
}

/** Tick system (slot 'colony'): only in a hold with a polity record; at the dawn tick it makes the book and applies changes. */
export function lawsSystem(s) {
  if (!polityRec(s)) return;
  if (s.tick % TICKS_PER_DAY !== DAWN0) return;
  ensureBook(s);
  lawsDawn(s);
}

// ---- the old Settings > Laws switch ----------------------------------------------------------------------------
/** justice.setLaws with a book: the switch proposes the Order law `justice`. null: no book (the old rules run). */
export function switchToLaw(s, on) {
  if (!bookOf(s)) return null;
  const leg = LAW_LEGACY.justice;
  const want = on ? (lawOf(s, 'justice') === leg.off ? leg.on : lawOf(s, 'justice')) : leg.off;
  if (lawOf(s, 'justice') === want) { withdrawLaw(s, 'justice'); return { ok: true }; }
  return proposeLaw(s, 'justice', want, 'player', true);   // the old switch is never locked (C4.4)
}

/** Hand justice.js the Order offset and the switch (idempotent). The city index registers lawsSystem. */
export function installLaws() {
  setLawBook({ offset: sentenceOffset, propose: switchToLaw });
}

// ---- the screen (pure) -----------------------------------------------------------------------------------------
/** Everything a law-book screen shows: [{ cat, laws: [{ id, name, cur, options, pend, cooldown, vote }] }] and gov. */
export function lawBookView(s) {
  const cats = all('lawCat').slice().sort((a, b) => a.order - b.order);
  return {
    gov: govOf(s),
    cats: cats.map((c) => ({ id: c.id, name: c.name, text: c.text, laws: lawRows().filter((r) => r.cat === c.id).map((r) => {
      const p = pendingOf(s, r.id);
      return { id: r.id, name: r.name, cur: lawOf(s, r.id), pend: p ? { opt: p[1], at: p[2] } : null, cooldown: cooldownLeft(s, r.id), vote: voteNeed(s, r.id),
        locked: lawLocked(s, r.id) ? CODES_TECH : null,
        options: r.options.map((o) => ({ id: o.id, name: o.name, text: o.text })) };
    }) })),
  };
}
