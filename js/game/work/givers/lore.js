// The Lore work givers (doc 5.1; owner E; Stage 2).
//   DOC_GIVER     documents (v0.10.0): a book about a technology (colony/knowsources.js docOf) or an Old Crown tablet the
//                 hold has not read. A scholar fetches it, reads it at the nearest free Study desk for KSRC.doc.readMin game
//                 minutes and leaves it there, read; the hold understands more of that technology.
//   LORE_BENCH    bills at Lore workbenches (the scriptorium copies books), from the bench factory.
//   STUDY_GIVER, TABLET_GIVER   the shifts of before v0.10.0 (a study shift for lore points; a tablet read where it lay):
//                 nobody starts one, but a hold saved in the middle of one finishes it.
// The survey table (reveal veins around a chosen spot) waits for a target command (Stage 3).

import { benchGiver, workplaceGiver } from './craft.js';
import { all, def } from '../../colony/defs.js';
import { didDeed, studied } from '../../people/coldeeds.js';
import { DEED_RULES } from '../../../data/deeds-col.js';
import { hasGrant } from '../../people/perkrules.js';
import { idx } from '../../core/grid.js';
import { TICKS_PER_MIN } from '../../core/time.js';
import { T, makeJob, registerEffect, keyItem, keyId } from '../jobs.js';
import { openTarget, distTo, reachableFrom, standSpot } from '../windex.js';
// v0.9.9 SRC (documents)
import { keyBld } from '../jobs.js';
import { carried } from '../items.js';
import { bldById } from '../../core/state.js';
import { footprint } from '../../world/pass.js';
import { docTeaches, readDoc, readLine } from '../../colony/knowsources.js';
import { KSRC } from '../../../data/knowsources.js';

export const STUDY_SHIFT_MIN = 120;
/** The end of a study shift an old save was in the middle of: the hours count for the scholar's `study_hours` deed. */
export function studyYield(s, col, b, n) { studied(s, col, n); }
export const STUDY_GIVER = workplaceGiver({
  id: 'study', work: 'lore', defs: ['study'], sk: 'lore', shiftMin: STUDY_SHIFT_MIN, perMin: 1, order: 0, yieldFn: studyYield,
  ok: () => false,   // no lore points to earn: the desk is where documents are read (DOC_GIVER)
});
export const LORE_BENCH_GIVER = benchGiver('lore', 'lorebench');

// ---- Lore tablets ---------------------------------------------------------------------------------------
export const TABLET = Object.freeze({ k: 'book', suffix: 'tablet', read: ' (read)', readMin: 240 });
/** An unread lore tablet: a book whose name ends in "tablet" (mapgen's vault loot; read ones end in "(read)"). */
export const isTablet = (it) => !!it && it.k === TABLET.k && typeof it.name === 'string' && it.name.endsWith(TABLET.suffix);
/** Read a tablet: what it teaches, marked read, the deed counted. Returns the technologies it taught. */
export function readTablet(s, col, it) {
  if (!isTablet(it)) return [];
  const rows = readDoc(s, col, it);
  if (rows.length) didDeed(s, col, 'tablets_read');
  return rows.map((r) => r[0]);
}
const NO_IDS = Object.freeze([]);
export const TABLET_GIVER = Object.freeze({
  id: 'tablet', work: 'lore', order: -1,
  candidates: () => NO_IDS, valid: () => false, make: () => null, keyOf: (t) => t.key, fromTarget: () => null,
});
registerEffect('readTablet', (s, col, job) => {
  const it = s.items[keyId(job.target)];
  if (!isTablet(it)) return 'targetGone';
  const got = readTablet(s, col, it);
  if (Array.isArray(col.log)) {
    const names = got.map((id) => (all('tech').find((x) => x.id === id) || { name: id }).name);
    col.log.push({ tick: s.tick, text: `Read the ${it.name.slice(0, -TABLET.read.length)}${names.length ? ': the hold learned ' + names.join(' and ') : ''}.` });
    if (col.log.length > DEED_RULES.logCap) col.log.splice(0, col.log.length - DEED_RULES.logCap);
  }
  return undefined;
});

// ---- Documents ------------------------------------------------------------------------------------
let docMemo = { s: null, tick: -1, ids: [] };
/** The unread documents that would teach something now, lowest id first (derived). */
export function unreadDocs(s) {
  if (docMemo.s === s && docMemo.tick === s.tick) return docMemo.ids;
  const ids = [];
  for (const id of (s.rt.idx.items && s.rt.idx.items.book) || []) { const it = s.items[id]; if (it && !it.f && docTeaches(s, it)) ids.push(id); }
  docMemo = { s, tick: s.tick, ids };
  return ids;
}
function deskFor(s, col) {
  let best = null;
  for (const bid of s.rt.idx.places || []) {
    const b = bldById(s, bid);
    if (!b || b.st !== 'done' || b.def !== 'study' || !openTarget(s, col, keyBld(b.id))) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i >= 0 && st.d !== Infinity && (!best || st.d < best.d || (st.d === best.d && b.id < best.id))) best = { id: b.id, i: st.i, d: st.d };
  }
  return best;
}
const docTarget = (s, col, it, desk) => {
  if (!it || it.f || !desk || !docTeaches(s, it) || !openTarget(s, col, keyItem(it.id))) return null;
  const i = idx(it.x, it.y, it.z | 0);
  if (!reachableFrom(s, col, i)) return null;
  const d = distTo(s, col, i);
  return d === Infinity ? null : { key: keyItem(it.id), id: it.id, i, d, desk: desk.id, stand: desk.i };
};
export const DOC_GIVER = Object.freeze({
  id: 'readdoc', work: 'lore', order: -1,
  candidates(s, col, k) {
    const ids = unreadDocs(s);
    if (!ids.length) return [];
    const desk = deskFor(s, col), out = [];
    if (desk) for (const id of ids) { const t = docTarget(s, col, s.items[id], desk); if (t) out.push(t); }
    out.sort((a, b) => a.d - b.d || a.key - b.key);
    return out.slice(0, k);
  },
  valid(s, col, t) { const r = docTarget(s, col, s.items[t.id], deskFor(s, col)); return !!r && r.i === t.i && r.desk === t.desk; },
  make(s, col, t) {
    const key = keyItem(t.id), desk = keyBld(t.desk);
    return { job: makeJob('readdoc', key, [T.goto(t.i), T.pickup(t.id, 1), T.carry(t.stand), T.useBench(t.desk, KSRC.doc.readMin * TICKS_PER_MIN, { sk: 'lore', fx: 'readDoc' }), T.drop()]),
      claims: [[key, 1], [desk, 0]] };
  },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { return tg && tg.kind === 'item' ? docTarget(s, col, s.items[tg.id], deskFor(s, col)) : null; },
});
registerEffect('readDoc', (s, col) => {
  const b = carried(col);
  if (!b) return 'targetGone';
  const book = b.name, tablet = isTablet(b), rows = readDoc(s, col, b);
  if (!rows.length) return undefined;   // learned meanwhile: put it down unread
  if (tablet) didDeed(s, col, 'tablets_read');
  studied(s, col, KSRC.doc.readMin);
  if (Array.isArray(col.log)) {
    col.log.push({ tick: s.tick, text: readLine(book, rows) });
    if (col.log.length > DEED_RULES.logCap) col.log.splice(0, col.log.length - DEED_RULES.logCap);
  }
  return undefined;
});

export const GIVER = STUDY_GIVER;
