// Understanding, the way a hold learns technologies (owner TREE; v0.10.0).
//
// Every technology (js/data/research.js) has prerequisites (`pre`) and an understanding from 0 to 1000 (KNOW.full). At 1000 it
// is learned through research.learn(), so the Chronicle, the ledger and the 'researched' event are as before; while a
// prerequisite is missing it waits at 1000 and is learned the moment that is known. Nothing is bought.
//   doing      the `learn` rows with by 'do': the events of the tick (ledger.js onTap) count toward every unknown technology,
//              also before it is open. n events are worth `give` understanding. A Study desk and a scholar make each count
//              more (KNOW.deskPct, scholarPct), as do a library (Printing) and a Lanternhold; none is needed.
//   the rest   settlers, foes, documents and scholars: addKnowledge, called by knowsources.js.
// Old holds: the load into v0.10.0 (or the first tick) keeps what is known and turns the banked lore, the research under way and the old
// discoveries into a head start on the open technologies, once (convertOld): at most KNOW.bankDone finished.
//
// Saved: s.colony.know2 (js/game/save/fields.js). Determinism: integers and counters in row order; no rng, no clock.

import { TICKS_PER_DAY } from '../core/time.js';
import { getItem } from '../work/items.js';
import { stoneName, depositDef } from '../world/defs.js';
import { def, all, registry } from './defs.js';
import { learn, hasTech, grantTech, legacyKnown, libraryPct } from './research.js';
import { cityMod } from '../city/citytype.js';
import { docReadable } from './knowsources.js';
import { registerSubMigration } from '../core/state.js';
import { sendLetter } from '../threat/letters.js';
import { KNOW } from '../../data/research.js';
import { KSRC_WORDS, TABLET_ORDER } from '../../data/knowsources.js';

const FULL = KNOW.full, UNIT = 100;   // one deed counts UNIT; more with a desk or a scholar
const dayNo = (s) => Math.floor(s.tick / TICKS_PER_DAY);
const giveOf = (w) => (w.give === undefined ? FULL : w.give);
const eraDark = (t) => { const r = registry(); return !!(r && r.gated && r.gated('era', t.era)); };

// ---- the record ----------------------------------------------------------------------------------------------------------
/** The record, or null (never made by a read). */
export const know2Rec = (s) => (s && s.colony && s.colony.know2) || null;
/** The record, made on first use (an old hold is converted then). */
export function ensureKnow2(s) {
  if (!s.colony.know2) { s.colony.know2 = { v: KNOW.v, u: {}, n: {}, src: [] }; convertOld(s); }
  return s.colony.know2;
}

// ---- reads (pure) ----------------------------------------------------------------------------------------------------------
/** The prerequisites of a technology the hold does not know yet. */
export const missingPre = (s, id) => ((def('tech', id) || {}).pre || []).filter((p) => !hasTech(s, p));
const isOpen = (s, t) => !eraDark(t) && missingPre(s, t.id).length === 0;
/** Everything a screen needs about one technology (see the header), or null for an unknown id. */
export function know(s, id) {
  const t = def('tech', id), r = know2Rec(s);
  if (!t) return null;
  const known = hasTech(s, id), missing = known ? [] : missingPre(s, id), n = (r && r.n[id]) || [];
  return {
    u: known ? FULL : (r && r.u[id]) || 0, open: known || (!missing.length && !eraDark(t)), known, missing,
    ways: (t.learn || []).map((w, k) => ({ by: w.by, text: w.text, done: known ? w.n : Math.min(w.n, Math.floor((n[k] || 0) / UNIT)), need: w.n, give: giveOf(w) })),
    sources: r ? r.src.filter((x) => x[0] === id).map((x) => ({ from: x[1], label: typeof x[2] === 'number' ? wayLabel(t, x[2]) : x[2], amount: x[3], day: x[4] })) : [],
  };
}
const wayLabel = (t, k) => { const w = (t.learn || [])[k]; return w ? w.text.replace(/\.$/, '') : t.name; };
/** The technologies that can be learned now (all prerequisites known), closest first, then in row order: [tech id]. */
export function frontier(s) {
  const r = know2Rec(s), u = (id) => (r && r.u[id]) || 0;
  return all('tech').filter((t) => !hasTech(s, t.id) && isOpen(s, t)).map((t, k) => ({ id: t.id, k })).sort((a, b) => u(b.id) - u(a.id) || a.k - b.k).map((x) => x.id);
}
/** What a scholar would learn from this item now, { tech, amount, why }, or null. */
export const readable = (s, item) => (item ? docReadable(s, item) : null);

const PCT = new WeakMap();
/** How much a deed counts, in percent, and why: { pct, desk, scholar, library, city }. Memoised per tick. */
export function practice(s) {
  const m = PCT.get(s);
  if (m && m.tick === s.tick && m.n === s.bld.length) return m.v;
  const desk = s.bld.some((b) => b && b.def === 'study' && b.st === 'done') ? KNOW.deskPct : 0;
  const scholar = s.col.some((c) => c && !c.gone && c.hp && !c.hp.dead && (c.role || []).includes('scholar')) ? KNOW.scholarPct : 0;
  const library = libraryPct(s), city = cityMod(s, 'researchPct') | 0;
  const v = { pct: 100 + desk + scholar + library + city, desk, scholar, library, city };
  PCT.set(s, { tick: s.tick, n: s.bld.length, v });
  return v;
}

// ---- learning --------------------------------------------------------------------------------------------------------------
function remember(r, row) {
  // practice is one row a technology and way: it adds up; anything else is a line of its own
  if (typeof row[2] === 'number') {
    const old = r.src.find((x) => x[0] === row[0] && x[2] === row[2]);
    if (old) { old[3] += row[3]; old[4] = row[4]; return; }
  }
  r.src.push(row);
  if (r.src.length <= KNOW.srcCap) return;
  const k = r.src.findIndex((x) => x[1] === 'do');   // practice is forgotten first
  r.src.splice(k < 0 ? 0 : k, 1);
}
/** Learn every technology that is fully understood and open (row order, until none is left). */
export function learnReady(s) {
  const r = know2Rec(s);
  if (!r) return 0;
  let n = 0;
  for (let again = true; again;) {
    again = false;
    for (const t of all('tech')) if (r.u[t.id] >= FULL && !hasTech(s, t.id) && isOpen(s, t) && learn(s, t.id)) { n++; again = true; }
  }
  return n;
}
/** A technology is known now: only where it came from is kept (research.js learn). */
export function forgetProgress(s, id) { const r = know2Rec(s); if (r) { delete r.u[id]; delete r.n[id]; } }
/** A technology learned from outside while a prerequisite is missing: fully understood, it waits (research.js learn). */
export function waitFor(s, id) { ensureKnow2(s).u[id] = FULL; }
function gain(s, r, id, amount, from, label) {
  const u = r.u[id] || 0, add = Math.min(amount, FULL - u);
  if (add <= 0) return 0;
  r.u[id] = u + add;
  remember(r, [id, from, label, add, dayNo(s)]);
  return add;
}
/**
 * Add understanding of a technology. source: { from: 'do' | 'settler' | 'foe' | 'document' | 'scholar', label }.
 * At KNOW.full it is learned, or waits for its prerequisites. Returns what was added (0: known, full or no such technology).
 */
export function addKnowledge(s, id, amount, source = {}) {
  if (!def('tech', id)) return 0;
  const r = ensureKnow2(s), n = Math.floor(amount);
  if (!(n > 0) || hasTech(s, id)) return 0;
  const add = gain(s, r, id, n, source.from || 'document', String(source.label || ''));
  if (r.u[id] >= FULL) learnReady(s);
  return add;
}

// ---- doing -----------------------------------------------------------------------------------------------------------------
let ROWS = null, ROWS_OF = null;
/** Event name -> its learn rows [{ t, k, w }] in technology order. */
function rowsOf(ev) {
  if (ROWS_OF !== registry()) {
    ROWS_OF = registry(); ROWS = new Map();
    for (const t of all('tech')) (t.learn || []).forEach((w, k) => { if (!ROWS.has(w.ev)) ROWS.set(w.ev, []); ROWS.get(w.ev).push({ t, k, w }); });
  }
  return ROWS.get(ev);
}
/** Does a deed of these kinds and materials count for a learn row? */
export function wayMatches(w, kinds, mats) {
  const A = w.any || [];   // a k or mat that is one of `any` is only the example a screen points to
  if (A.length && !A.some((x) => kinds.includes(x) || mats.includes(x))) return false;
  return (!w.k || A.includes(w.k) || kinds.includes(w.k)) && (!w.mat || A.includes(w.mat) || mats.includes(w.mat));
}
/** The kinds and materials of an event: [kinds, materials]. */
function subject(s, e, kind) {
  const d = e.data || {}, dep = e.name === 'mined' || e.name === 'oreFound' ? depositDef(d.ore) : null;
  switch (e.name) {
    case 'mined': return [dep ? [dep.id] : [], [typeof d.mat === 'number' ? stoneName(d.mat) : d.mat, dep && (dep.mat || dep.id)]];
    case 'oreFound': return [dep ? [dep.id, dep.mat] : [], []];
    case 'crafted': case 'masterwork': { const it = d.itemId >= 0 && d.itemId !== null ? getItem(s, d.itemId) : null; return [[d.k || (it && it.k)], [it && it.m]]; }
    case 'built': return [[d.def], []];
    case 'raidEnd': return [[d.result], []];
    case 'discovery': return [[d.kind], []];
    default: return [[d.k || kind || null], []];
  }
}
/** Count one deed toward every technology it teaches. pct: practice() (100: a visitor's lesson or a tablet). */
export function practise(s, ev, kinds, mats, pct = 100) {
  const rows = rowsOf(ev);
  if (!rows) return 0;
  let r = null, got = 0, full = false;
  for (const { t, k, w } of rows) {
    if (!wayMatches(w, kinds, mats) || hasTech(s, t.id)) continue;
    r = r || ensureKnow2(s);
    if (hasTech(s, t.id)) continue;   // the conversion may just have learned it
    const n = r.n[t.id] || (r.n[t.id] = t.learn.map(() => 0)), max = w.n * UNIT;
    while (n.length < t.learn.length) n.push(0);
    if (n[k] >= max) continue;
    const a = n[k], b = Math.min(max, a + Math.round((UNIT * pct) / 100)), g = giveOf(w);
    n[k] = b;
    const add = Math.floor((b * g) / max) - Math.floor((a * g) / max);
    if (add > 0) got += gain(s, r, t.id, add, w.by, k);
    if (r.u[t.id] >= FULL) full = true;
  }
  if (full) learnReady(s);
  return got;
}
/** The events tap (ledger.js onTap; research.js installs it with the gates). */
export function knowTap(s, e, kind = null) {
  if (!rowsOf(e.name)) return;
  const [kinds, mats] = subject(s, e, kind);
  practise(s, e.name, kinds, mats, practice(s).pct);
}
/** A lesson of a tablet or a visiting scholar: the first technology with such a row and not yet understood. Its id or null. */
export function lesson(s, by) {
  const r = ensureKnow2(s);
  const rank = (id) => { const at = TABLET_ORDER.indexOf(id); return at < 0 ? TABLET_ORDER.length : at; };   // v0.11 ARC: a tablet teaches Mechanisms before Siegecraft
  const rows = rowsOf(by === 'document' ? 'tablet' : 'scholar') || [];
  for (const { t, k, w } of by === 'document' ? rows.slice().sort((a, b) => rank(a.t.id) - rank(b.t.id)) : rows) {
    if (hasTech(s, t.id) || (r.u[t.id] || 0) >= FULL) continue;
    const n = r.n[t.id] || (r.n[t.id] = t.learn.map(() => 0));
    if (n[k] >= w.n * UNIT) continue;
    n[k] = w.n * UNIT;
    gain(s, r, t.id, giveOf(w), by, k);
    if (r.u[t.id] >= FULL) learnReady(s);
    return t.id;
  }
  return null;
}

/** Tick step (research.js researchSystem): the record on the first tick, and hourly the technologies that are free or ready. */
export function knowSystem(s, hour) {
  if (!s.colony.know2) ensureKnow2(s); else if (!hour) return;
  for (const t of all('tech')) if (t.cost === 0) learn(s, t.id);   // free from the start (their bits)
  creditShorter(s);
  learnReady(s);
}
/** v0.10.1 BAL: a hold saved while a way asked for more (Tailoring: 20 batches of cloth, now 6) gets its worth once the count it kept is enough. */
function creditShorter(s) {
  const r = s.colony.know2;
  for (const t of all('tech')) {
    const n = r.n[t.id];
    if (n && !hasTech(s, t.id)) t.learn.forEach((w, k) => { const lack = giveOf(w) - (r.u[t.id] || 0); if ((n[k] || 0) >= w.n * UNIT && lack > 0) gain(s, r, t.id, lack, w.by, k); });
  }
}

// ---- old holds ---------------------------------------------------------------------------------------------------------------
/**
 * Once, on the first tick of v0.10.0: known technologies stay known; the old discoveries, the counted deeds and the
 * research under way become understanding (never quite all of it); the banked lore goes to the open technologies, closest
 * first: up to KNOW.bankDone are finished, the others get at most KNOW.bankPart. Then the lore is 0.
 */
// The old "discovered when" deeds, in the order their counts were saved (s.colony.byDoing.n). Read only here.
const WHEN = Object.freeze([
  { tech: 'glassblowing', mat: 'sand' }, { tech: 'sculpture', mat: 'marble' }, { tech: 'smithing', k: 'ingot', mat: 'iron' }, { tech: 'steel', mat: 'iron' },
  { tech: 'masonry2', k: 'block' }, { tech: 'lanterns', k: 'glass' }, { tech: 'tailoring', k: 'cloth' },
]);
function convertOld(s) {
  const c = s.colony, r = c.know2, old = c.research || {}, today = dayNo(s), L = old.lore || {}, LABEL = 'What the hold had studied';
  for (const t of all('tech')) if (legacyKnown(s, t)) grantTech(s, t.id);
  const add = (id, amount, cap) => { const t = def('tech', id), u = r.u[id] || 0, n = Math.min(cap - u, Math.floor(amount)); if (t && !hasTech(s, id) && n > 0) gain(s, r, id, n, 'document', LABEL); };
  const PART = FULL - 100;   // found but never learned: nearly there
  for (const id of old.disc || []) { const t = def('tech', id); if (t && t.discover) add(id, t.discover.effect === 'free' ? PART : FULL / 2, PART); }
  for (const id of L.half || []) add(id, FULL / 2, PART);
  for (const id of L.ms || []) add(id, FULL / 4, PART);
  for (const id of (c.byDoing && c.byDoing.found) || []) add(id, PART, PART);
  const nWhen = (c.byDoing && c.byDoing.n) || [];
  WHEN.forEach((w, j) => {   // deeds counted before: the same learn row carries on
    const t = def('tech', w.tech), k = ((t && t.learn) || []).findIndex((x) => x.by === 'do' && x.k === w.k && x.mat === w.mat);
    if (k < 0 || !(nWhen[j] > 0) || hasTech(s, w.tech)) return;
    const x = t.learn[k], cnt = Math.min(nWhen[j], x.n - 1);
    (r.n[t.id] || (r.n[t.id] = t.learn.map(() => 0)))[k] = cnt * UNIT;
    add(t.id, (cnt * giveOf(x)) / x.n, PART);
  });
  let bank = Math.max(0, c.lore | 0);
  if (old.cur && old.pts > 0) { const t = def('tech', old.cur); if (t && !hasTech(s, t.id)) add(t.id, (old.pts * FULL) / Math.max(1, t.cost), PART); else bank += old.pts; }
  if (bank > 0) {
    const done = [], part = [], had = bank;
    for (const id of frontier(s)) {
      if (bank <= 0) break;
      const cost = Math.max(1, def('tech', id).cost), need = Math.ceil((cost * (FULL - (r.u[id] || 0))) / FULL);
      if (done.length < KNOW.bankDone && bank >= need) { bank -= need; gain(s, r, id, FULL, 'document', LABEL); done.push(id); continue; }
      const u = r.u[id] || 0, n = Math.min(KNOW.bankPart - u, Math.floor((bank * FULL) / cost));
      if (n <= 0) continue;
      bank -= Math.ceil((n * cost) / FULL);
      gain(s, r, id, n, 'document', LABEL); part.push(id);
    }
    r.bank = { day: today, lore: had, done, part };
    // the owner of an old hold is told once what the lore became
    const names = (ids) => ids.map((id) => def('tech', id).name).join(', '), WD = KSRC_WORDS.old;
    sendLetter(s, 'minor', { title: WD.title, text: [WD.lore.replace('{n}', String(had).replace(/\B(?=(\d{3})+$)/g, ',')), done.length ? WD.done.replace('{x}', names(done)) : '', part.length ? WD.part.replace('{x}', names(part)) : '', WD.now].filter(Boolean).join(' ') });
  }
  c.lore = 0;
  if (c.research) { c.research.cur = null; c.research.pts = 0; }
  learnReady(s);
}
// The loader converts an old hold at once (main.js runSubMigrations), so a hold opened while paused already shows what its
// lore became; without a loader the first tick does the same. A hold that has not played yet (nothing known, no lore) waits.
registerSubMigration('know2', (s) => { if (!s.colony || s.colony.know2 || !(s.colony.lore > 0 || s.colony.techs.some((b) => b))) return false; ensureKnow2(s); return true; }, { flag: 'KNOW2', order: 90 });
