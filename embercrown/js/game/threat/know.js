// The report: what the world knows of the hold (EMBERCROWN-CITY.md 1.2, H2; step C1.3). Owner H.
//
// Each civ keeps a report of the hold, written only when one of its people LEAVES the map (a caravan, an envoy, a
// visitor, a released prisoner, an escaped raider; the liege's factor every Ashfall). Growth nobody reported draws
// nobody: the arrivals planner (arrivals.js, C1.4a) reads reports, never the live hold.
//
// Saved state (plain JSON in s.st, cloned by schema.js storyToPlain; created lazily by the first write, so a hold
// that never writes one hashes as before):
//   s.st.know  = { [civKey]: [wealth, exported, people, fame, day, tav?] }   civKey: a realm civ id as a string, or a
//                legacy role key ('gutterkin', ...) in a hold with no realm record (R4 9.2)
//   s.st.knowQ = [[dueSeason, civKey, report]]   rumours: an ally copies a report one season later (insertion order)
//   s.st.loc   = [season, deepDug, blasts, felled, hunted]   this season's local counters (the caverns and the woods
//                notice for themselves; no carrier). Read as zeros once the season has turned.
// Writes are gated by knowLive(s) (s.st.v >= 2, set by C1.6's migration and by new holds once ARRIVALS is on), so a
// hook that lands before the switch never changes a legacy hash (12.1).
// Determinism: integer arithmetic, civ keys in insertion order of writes, no rng, no rt key.
//
// T.4 (docs/TAVERN.md 2.6 reporting; the `tav` slot): a report may carry a sixth value, the tavern tier (a TIERS index)
// a departing GUEST told of (carrierLeft's `tav`). Only a guest writes it; any later carrier of that civ keeps it, and
// the rumour copy to an ally carries it. A hold with no tavern never writes the slot, so its reports stay 5 long and
// its hash is unchanged. reportedTier(s, civ) reads it (absent = 0, the Taproom). fameOf adds FAME.tavTierPer and
// FAME.worksPer terms only while the hold has a tavern record (s.colony.tav).

import { dayOf, DAYS_PER_SEASON } from '../core/time.js';
import { computeWealth } from '../colony/wealth.js';
import { headCount, lifeStage } from '../people/family.js';
import { lifetime } from '../colony/ledger.js';
import { DATA as RENOWN } from '../../data/renown.js';
import * as TRADE from '../colony/trade.js';
import { deepestOf } from '../save/slots.js';
import { openedCaverns } from './causes.js';
import { FAME as FAME_DATA } from '../../data/arrivals.js';
import { TAV } from '../../data/tavern.js';
import { setBlastNote } from '../work/vdig.js';

/** The fame formula (1.2). G moves it to js/data/arrivals.js FAME in C1.4a; fameOf takes any row of this shape. */
export const FAME_DEFAULT = Object.freeze({
  renownPer: 4, renownLvlCap: 3,        // per renown level of each domain (points / threshold, at most 3 a domain)
  deedPer: 2, deedCap: 30,              // Dawn Ledger deeds earned
  artifactPer: 3, artifactCap: 15,      // named artifacts
  scale: [[180, 20], [90, 10], [40, 5]], // adults across the hold -> points (Great City, City, Town)
  max: 100,
});
/** Local measures (1.2): deep noise and wild anger are clamped to 0-255. */
export const LOCAL = Object.freeze({ blastPer: 20, deepDiv: 2, huntPer: 3, cap: 255 });
export const REPORT = Object.freeze({ wealth: 0, exported: 1, people: 2, fame: 3, day: 4, tav: 5 });

export const seasonIndex = (tick) => Math.floor(dayOf(tick) / DAYS_PER_SEASON);
/** Reports are written only once the arrivals rules run (st.v >= 2). */
export const knowLive = (s) => !!s && !!s.st && (s.st.v | 0) >= 2;
const keyOf = (civ) => String(civ);

/** Adults living in the hold. */
export function adultsOf(s) { let n = 0; for (const c of s.col) if (c && !c.hp.dead && lifeStage(c) === 'adult') n++; return n; }
/** The trade ledger's exported value over the last 4 seasons (K's getter, request C1.3a); 0 until it lands. */
export function exportedOf(s) {
  const f = TRADE.exportedValue;
  return typeof f === 'function' ? Math.max(0, f(s) | 0) : 0;
}
/** Fame 0-100 (1.2): renown levels, deeds, named artifacts and scale. */
export function fameOf(s, F = FAME_DEFAULT) {
  let ren = 0;
  const r = s.colony && s.colony.renown;
  if (r && Array.isArray(r.pts)) {
    RENOWN.renown.forEach((d, k) => { ren += Math.min(F.renownLvlCap, Math.floor((r.pts[k] | 0) / Math.max(1, d.threshold))); });
  }
  const deeds = Array.isArray(s.colony && s.colony.deeds) ? s.colony.deeds.length : 0;
  const arts = lifetime(s, 'artifacts');
  const adults = adultsOf(s);
  let sc = 0;
  for (const [n, p] of F.scale) if (adults >= n) { sc = p; break; }
  let v = ren * F.renownPer + Math.min(F.deedCap, deeds * F.deedPer) + Math.min(F.artifactCap, arts * F.artifactPer) + sc;
  const tav = s.colony && s.colony.tav;
  if (tav && typeof tav === 'object') {
    const G = F.tavTierPer !== undefined ? F : FAME_DATA;
    let tier = 0, known = 0;
    for (const l of tav.locs || []) if (l && !l.closed && (l.tier | 0) > tier) tier = l.tier | 0;
    for (const w of tav.works || []) if (w && (w.fame | 0) >= TAV.works.knownAt) known++;
    v += Math.min(G.tavTierCap, tier * G.tavTierPer) + Math.min(G.worksCap, known * G.worksPer);
  }
  return Math.max(0, Math.min(F.max, v));
}
/** What a carrier would carry home now: [wealth, exported, people, fame, day]. Pure. */
export function measure(s) {
  return [computeWealth(s).total | 0, exportedOf(s), headCount(s), fameOf(s), dayOf(s.tick)];
}

/** The tavern tier civ was told of by a departing guest (REPORT.tav; 0 when none was). */
export function reportedTier(s, civ) {
  const k = s.st && s.st.know ? s.st.know[keyOf(civ)] : null;
  return Array.isArray(k) ? k[REPORT.tav] | 0 : 0;
}
/** civ's report of the hold (a copy), or null when it has none. */
export function reportOf(s, civ) {
  const k = s.st && s.st.know ? s.st.know[keyOf(civ)] : null;
  return Array.isArray(k) ? k.slice() : null;
}
/** The civ keys holding a report (write order). */
export const knowers = (s) => (s.st && s.st.know ? Object.keys(s.st.know) : []);

/** The civ key for a trade faction: 'c<n>' -> n; a bound role -> its civ; else the role key itself (legacy). */
export function carrierKey(s, fac) {
  if (Number.isInteger(fac)) return fac;
  if (typeof fac !== 'string') return null;
  const m = /^c(\d+)$/.exec(fac);
  if (m) return +m[1];
  const b = s.realm && s.realm.bind ? s.realm.bind[fac] : undefined;
  return Number.isInteger(b) ? b : fac;
}
/** The ids of civ's allies in the realm record (its `pacts`, either way round), ascending. */
export function alliesOf(R, civ) {
  if (!R || !R.tables || !Array.isArray(R.tables.civs) || !Number.isInteger(civ)) return [];
  const out = new Set();
  const me = R.tables.civs[civ];
  for (const a of (me && me.pacts) || []) if (Number.isInteger(a) && a !== civ) out.add(a);
  for (const c of R.tables.civs) if (c && c.id !== civ && (c.pacts || []).includes(civ) && c.fell === null) out.add(c.id);
  return [...out].sort((a, b) => a - b);
}

/**
 * One of civ's people leaves the map (kind: 'caravan' | 'envoy' | 'visitor' | 'prisoner' | 'raider' | 'factor'):
 * its report becomes what the hold is now, and its allies hear of it one season later. `R`: the realm record (allies),
 * or null. Returns the report written, or null (not live, or no civ).
 */
export function carrierLeft(s, civ, kind = 'caravan', R = null, tav = null) {
  if (!knowLive(s) || civ === null || civ === undefined) return null;
  void kind;
  const rep = measure(s);
  if (!s.st.know) s.st.know = {};
  const old = s.st.know[keyOf(civ)];
  if (tav !== null && tav !== undefined) rep[REPORT.tav] = Math.max(0, tav | 0);   // a guest tells of the tavern (T.4)
  else if (Array.isArray(old) && old.length > REPORT.tav) rep[REPORT.tav] = old[REPORT.tav] | 0;
  s.st.know[keyOf(civ)] = rep;
  const allies = alliesOf(R, civ);
  if (allies.length) {
    if (!Array.isArray(s.st.knowQ)) s.st.knowQ = [];
    const due = seasonIndex(s.tick) + 1;
    for (const a of allies) s.st.knowQ.push([due, keyOf(a), rep.slice()]);
  }
  return rep.slice();
}
/** Seed a report directly (C1.6's migration of old saves). */
export function seedReport(s, civ, rep = measure(s)) {
  if (!s.st.know) s.st.know = {};
  s.st.know[keyOf(civ)] = rep.slice(0, 5);
}
/** Season turn (the planner calls it first): due rumours are copied when newer than what the ally has. */
export function knowSeason(s) {
  const q = s.st && s.st.knowQ;
  if (!Array.isArray(q) || !q.length) return 0;
  const now = seasonIndex(s.tick);
  let n = 0;
  const keep = [];
  for (const e of q) {
    if (e[0] > now) { keep.push(e); continue; }
    const old = s.st.know ? s.st.know[e[1]] : null;
    if (!Array.isArray(old) || old[REPORT.day] < e[2][REPORT.day]) {
      if (!s.st.know) s.st.know = {};
      const nr = e[2].slice();
      if (nr.length <= REPORT.tav && Array.isArray(old) && old.length > REPORT.tav) nr[REPORT.tav] = old[REPORT.tav] | 0;   // keep a told tier (T.4)
      s.st.know[e[1]] = nr; n++;
    }
  }
  s.st.knowQ = keep;
  return n;
}

// ---- Local measures (no carrier) ----------------------------------------------------------------------------
/** Depth (1.2): the deepest dug level below the surface (0 at the surface, positive down) and caverns opened. */
export function depthOf(s) { return { deepest: Math.max(0, -deepestOf(s)), caverns: openedCaverns(s).length }; }
function locRow(s) {
  const now = seasonIndex(s.tick);
  if (!Array.isArray(s.st.loc) || s.st.loc[0] !== now) s.st.loc = [now, 0, 0, 0, 0];
  return s.st.loc;
}
const locNow = (s) => (s.st && Array.isArray(s.st.loc) && s.st.loc[0] === seasonIndex(s.tick) ? s.st.loc : null);
/** Hooks (B/E requests): a voxel dug on a cavern level, a blast (C8), a tree felled, an animal hunted. */
export function noteDeepDug(s, n = 1) { if (knowLive(s)) locRow(s)[1] += n; }
export function noteBlast(s, n = 1) { if (knowLive(s)) locRow(s)[2] += n; }
setBlastNote(noteBlast);   // C8.4: a blast (work/vdig.js) is heard by the deep
export function noteFelled(s, n = 1) { if (knowLive(s)) locRow(s)[3] += n; }
export function noteHunted(s, n = 1) { if (knowLive(s)) locRow(s)[4] += n; }
/** Deep noise this season, 0-255. */
export function deepNoise(s) {
  const l = locNow(s);
  return l ? Math.min(LOCAL.cap, Math.floor((l[1] + l[2] * LOCAL.blastPer) / LOCAL.deepDiv)) : 0;
}
/** Wild anger this season, 0-255 (compared with the region's `wild` by the wildlife source). */
export function wildAnger(s) {
  const l = locNow(s);
  return l ? Math.min(LOCAL.cap, l[3] + l[4] * LOCAL.huntPer) : 0;
}
