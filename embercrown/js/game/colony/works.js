// Named works: songs, poems, dances and tales the hold's people compose (docs/TAVERN.md 2.4, 5; step T.3). Owner K.
// Data: js/data/tavern.js (TAV.works, TAV.compose, FORMS, WORK_NAMES, WORK_SUBJECTS). Callers: F js/game/people/perform.js
// (composeWork, onPerformed), K colony/festivals.js (onFestival), K colony/visitors.js (onGuestLeft), the season step
// (worksSeason: the tavern system of K colony/tavern.js or the colony slot), I's tavern sheet and Annals (workLine).
//
// Saved state, inside the tavern record (s.colony.tav, created lazily: tavRec):
//   tav.works [{ id, form, by, day, q, name, subj, inst, fame, perf, heard: [siteId], ld }]   (<= TAV.works.cap)
//     by    the composer's colonist id;  day: the day composed;  q: the work's own quality 0-100
//     subj  the subject: 'hold' or '<type>' or '<type>.<legend key>' (type from WORK_SUBJECTS)
//     inst  the instrument kind a song was composed for (items.js INSTRUMENT_KINDS) or null
//     fame  0-100;  perf: performances;  heard: home sites of departed guests who heard it (<= heardAtMax)
//     ld    the day it was last performed (its composing day until then): the season decay reads it
// Every work is written in the Annals as a named record with the key 'wk<id36>' (legends.js addLegend, links: the
// composer and the subject's figure), text the work's name.
// Determinism: names and subjects come from hash32(seed, 'tav', ...) only; no s.rng. Holds with no tavern record are
// never touched (nothing here runs until a tavern location exists or a work is composed: the legacy-hash rule).

import { hash32 } from '../core/rand.js';
import { SKILL_IDS } from '../core/schema.js';
import { dayOf, DAYS_PER_YEAR, DAYS_PER_SEASON } from '../core/time.js';
import { TAV, FORM_IDS, WORK_NAMES, WORK_SUBJECTS } from '../../data/tavern.js';
import { INSTRUMENT_KINDS } from '../../data/items.js';
import { addLegend, legendRecords, parseLegend, recordName } from './legends.js';

const W = TAV.works;
const seedOf = (s) => (s.seed >>> 0);

/** The tavern record, created on first need (the shape of docs/TAVERN.md 5; K colony/tavern.js creates the same). */
export function tavRec(s) {
  const c = s.colony;
  if (!c.tav || typeof c.tav !== 'object') c.tav = { v: TAV.v, seq: 1, locs: [], works: [], stat: [0, 0, 0, 0] };
  if (!Array.isArray(c.tav.works)) c.tav.works = [];
  if (!(c.tav.seq >= 0)) c.tav.seq = 0;
  return c.tav;
}
/** The works list (empty when the hold has no tavern record; does not create one). */
export const worksOf = (s) => (s.colony && s.colony.tav && s.colony.tav.works) || [];
export const workById = (s, id) => worksOf(s).find((w) => w.id === id) || null;
export const isKnown = (w) => (w.fame | 0) >= W.knownAt;
/** Works known in the vale (fame >= knownAt): the Hall of Song tier need and the FAME term `works`. */
export const knownCount = (s) => { let n = 0; for (const w of worksOf(s)) if (isKnown(w)) n++; return n; };

// ---- subjects (2.4): the hold's Annals of the last 2 years ---------------------------------------------------
/** Annals event types -> WORK_SUBJECTS ids. A raid thrown back counts as a siege broken. */
const SUBJECT_OF_EVENT = Object.freeze({ siege: 'siege', raid: 'siege', slain: 'beast', beast: 'beast', founded: 'founding',
  death: 'death', artifact: 'artifact', festival: 'festival' });
/** The {event} words of each subject (original; a subject with a figure names it instead where a pattern asks {who}). */
export const SUBJECT_EVENT = Object.freeze({ siege: 'the Broken Siege', beast: 'the Beast Brought Down', founding: 'the Founding',
  death: 'the Last Watch', artifact: 'the Making', festival: 'the Feast Days', hold: 'the Hold' });

/** The subjects an Annals search finds for a work composed on `day`: [{ t, k, day }] (oldest first). Pure. */
export function subjectsOf(s, day = dayOf(s.tick)) {
  const from = day - TAV.compose.subjectYears * DAYS_PER_YEAR, out = [];
  for (const str of legendRecords(s)) {
    const r = parseLegend(str);
    if (r.kind !== 'e' || r.day < from || r.day > day) continue;
    const t = SUBJECT_OF_EVENT[r.event];
    if (!t || !WORK_SUBJECTS.includes(t)) continue;
    // the figure of the event: a death's colonist, a slain nemesis, an artifact's maker or the beast
    const k = r.links.find((l) => l && /^[cvmb]/.test(l)) || null;
    out.push({ t, k, day: r.day });
  }
  return out;
}
/** Pick a subject by hash; 'hold' when the Annals hold none. */
export function pickSubject(s, h, day = dayOf(s.tick)) {
  const all = subjectsOf(s, day);
  if (!all.length) return { t: 'hold', k: null, day };
  return all[(h >>> 0) % all.length];
}
export const subjText = (subj) => (subj.t === 'hold' ? 'hold' : subj.k ? `${subj.t}.${subj.k}` : subj.t);
export function parseSubj(str) {
  if (!str || str === 'hold') return { t: 'hold', k: null };
  const d = str.indexOf('.');
  return d < 0 ? { t: str, k: null } : { t: str.slice(0, d), k: str.slice(d + 1) };
}

// ---- names (WORK_NAMES grammar only) -------------------------------------------------------------------------
/** The hold's place name for {place}: its name, else the plain word. */
const placeOf = (s) => (s.colony && s.colony.name) || (s.name) || 'the Hold';
/**
 * A work's name from its form, subject and a hash. Patterns whose slot the subject cannot fill are skipped; the
 * {word} pattern always fits. who: the subject figure's name (or null); place: the hold's name.
 */
export function workName(form, h, { who = null, event = null, place = null } = {}) {
  const pats = WORK_NAMES[form] || WORK_NAMES.song, words = WORK_NAMES.word, u = h >>> 0;
  const fits = (p) => (!p.includes('{who}') || who) && (!p.includes('{event}') || event) && (!p.includes('{place}') || place);
  let p = pats[u % pats.length];
  for (let k = 0; k < pats.length && !fits(p); k++) p = pats[(u + k + 1) % pats.length];
  if (!fits(p)) p = pats.find((x) => x.includes('{word}'));
  return p.replace('{who}', who || '').replace('{event}', event || '').replace('{place}', place || '')
    .replace('{word}', words[(u >>> 8) % words.length]);
}

// ---- composing (2.4) -----------------------------------------------------------------------------------------
/** The quality of a new work from the composer's Art level (0-20) and a hash: Art x 5 within +-10, 0-100. */
export function composeQuality(art, h) {
  const v = (art | 0) * 5 + ((h >>> 0) % 21) - 10;
  return v < 0 ? 0 : v > 100 ? 100 : v;
}

/**
 * Record a new named work by colonist `col` (the compose toil's end; tests call it). opts: { form, inst, art }.
 * form defaults to a hash pick; a song's inst defaults to a hash pick of INSTRUMENT_KINDS. Returns the work, or the
 * work unkept (fame 0 at a full list of famous works: its Annals line stays) with kept: false.
 */
export function composeWork(s, col, opts = {}) {
  const tav = tavRec(s), day = dayOf(s.tick), id = ++tav.seq;
  const h = hash32(seedOf(s), 'tav', 'work', col.id, id, day);
  const form = FORM_IDS.includes(opts.form) ? opts.form : FORM_IDS[h % FORM_IDS.length];
  const inst = form === 'song' ? (INSTRUMENT_KINDS.includes(opts.inst) ? opts.inst : INSTRUMENT_KINDS[(h >>> 4) % INSTRUMENT_KINDS.length]) : null;
  const subj = pickSubject(s, hash32(seedOf(s), 'tav', 'subj', id, day), day);
  const who = subj.k ? recordName(s, subj.k) || null : null;
  const name = workName(form, hash32(seedOf(s), 'tav', 'wname', id), { who, event: SUBJECT_EVENT[subj.t] || null, place: placeOf(s) });
  const art = opts.art !== undefined ? opts.art : (col.sk && col.sk[SKILL_ART] ? col.sk[SKILL_ART][0] : 0);
  const w = { id, form, by: col.id, day, q: composeQuality(art, h >>> 12), name, subj: subjText(subj), inst, fame: 0, perf: 0, heard: [], ld: day };
  addLegend(s, 'wk', id, { links: ['c' + (col.id >>> 0).toString(36), subj.k], text: name });
  const kept = keepWork(tav, w);
  return kept ? w : Object.assign(w, { kept: false });
}
const SKILL_ART = SKILL_IDS.indexOf('art');

/** Add w under the cap (2.4): at the cap the lowest-fame work among those at fame 0 (the oldest on a tie) is
 *  forgotten; with none at fame 0 the new work (fame 0) is the one forgotten. True when w is kept. */
export function keepWork(tav, w) {
  const L = tav.works;
  if (L.length >= W.cap) {
    let k = -1;
    for (let j = 0; j < L.length; j++) if ((L[j].fame | 0) === 0 && (k < 0 || L[j].day < L[k].day || (L[j].day === L[k].day && L[j].id < L[k].id))) k = j;
    if (k < 0) return false;
    L.splice(k, 1);
  }
  L.push(w);
  return true;
}

// ---- fame (2.4) ----------------------------------------------------------------------------------------------
const addFame = (w, n) => { w.fame = Math.max(0, Math.min(W.fameMax, (w.fame | 0) + n)); };
/** A performance of work `id` at quality q to `listeners` (perform.js). Returns the fame added. */
export function onPerformed(s, id, q, listeners) {
  const w = workById(s, id);
  if (!w) return 0;
  w.perf = (w.perf | 0) + 1;
  w.ld = dayOf(s.tick);
  const before = w.fame | 0;
  if (listeners >= W.perfMinListeners) addFame(w, Math.floor((q | 0) / W.perfQDiv));
  return (w.fame | 0) - before;
}
/** A festival performance of work `id` (K festivals.js). */
export function onFestival(s, id) {
  const w = workById(s, id);
  if (!w) return 0;
  w.perf = (w.perf | 0) + 1;
  w.ld = dayOf(s.tick);
  const before = w.fame | 0;
  addFame(w, W.festival);
  return (w.fame | 0) - before;
}
/** A guest who heard works `ids` leaves for home site `siteId` (K visitors.js; ids: the visitor's `heard`). */
export function onGuestLeft(s, ids, siteId) {
  let n = 0;
  for (const id of ids || []) {
    const w = workById(s, id);
    if (!w) continue;
    addFame(w, W.guestHeard);
    n++;
    if (siteId !== null && siteId !== undefined && !w.heard.includes(siteId) && w.heard.length < W.heardAtMax) w.heard.push(siteId);
  }
  return n;
}
/**
 * The season step (call on the first day of a season, once): a work not performed during the season that just
 * ended (and composed before it began) loses 1 fame. Returns the number of works that faded.
 */
export function worksSeason(s, day = dayOf(s.tick)) {
  const from = day - DAYS_PER_SEASON;
  let n = 0;
  for (const w of worksOf(s)) if (w.day < from && (w.ld | 0) < from && (w.fame | 0) > 0) { addFame(w, W.idleSeason); n++; }
  return n;
}

// ---- reading -------------------------------------------------------------------------------------------------
/** The {subject} words of a work for the Annals line (tavern.js DATA.text tav_annals_work, filled by I's Annals). */
export function workSubjectName(s, w) {
  const sj = parseSubj(w.subj);
  if (sj.t === 'hold') return 'the hold itself';
  const who = sj.k ? recordName(s, sj.k) : '';
  return who ? `${SUBJECT_EVENT[sj.t] || 'the hold'} (${who})` : SUBJECT_EVENT[sj.t] || 'the hold itself';
}
export const workKey = (w) => 'wk' + (w.id >>> 0).toString(36);
