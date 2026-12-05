// The tavern work givers (docs/TAVERN.md 2.2, 2.3, 4.2; step T.2). Owner E. Data: js/data/tavern.js TAV.
//
//   tavkeep  the Tavern Keeper's post: in the location's open hours the keeper walks into the room and keeps the bar
//            for the rest of the hour (toil 'tavkeep'). K's tavern.js pours at the top of each hour while the keeper
//            is in the room (keeperHere), and the keeper washes the cups there between hours.
//   tavkeg   refill a tap keg below TAV.keg.refillBelowPct: fetch drink of the keg's kind (an empty keg takes any
//            kind) from the nearest free stack and pour it in (K's fillKeg, never past TAV.keg.units). The keeper
//            does it when the location has one; with no keeper any hauler may.
// Both are quiet in a hold with no tavern location (no record: no target), so their registration changes nothing.
// Work type: 'tavern' once A appends it to schema WORK_IDS (request); until then the Haul list, ordered first.

import { idx } from '../../core/grid.js';
import { TICKS_PER_HOUR } from '../../core/time.js';
import { WORK_IDS } from '../../core/schema.js';
import { RUN, NEXT, T, makeJob, registerToil, keyItem, keyBld, WORK } from '../jobs.js';
import { candidates as itemCandidates, freeCount, carried } from '../items.js';
import { def } from '../../core/content.js';
import { colTile } from '../reserve.js';
import { openTarget, standSpot, reachableFrom, distTo } from '../windex.js';
import { footprint, capUnits } from '../construct.js';
import { locsOf, locById, locRoom, isOpen, kegLive, kegLow, kegRoom, fillKeg } from '../../colony/tavern.js';
import { performJob, composeJob } from '../../people/perform.js';

export const TAVERN_WORK = WORK_IDS.includes('tavern') ? 'tavern' : 'haul';
// The C2 job board (think.js tryGiver): a hold with no tavern location posts nothing here (the same answer as candidates)
const anyLoc = (s) => !!(s.colony && s.colony.tav && s.colony.tav.locs && s.colony.tav.locs.length);
const isDrink = (k) => { const d = def('item', k); return !!(d && d.food && d.food.kind === 'drink'); };

// ---- the keeper at the bar ---------------------------------------------------------------------------------------
/** A standing tile in the location's room for its keeper: the anchor if free, else the first free room tile near it. */
function barTile(s, loc) {
  const r = locRoom(s, loc);
  if (!r) return -1;
  const rec = s.rt.rooms[r];
  if (!rec) return -1;
  const z = rec.z | 0, W0 = s.w, P = s.w * s.h, ax = loc.at % W0, ay = ((loc.at % P) / W0) | 0;
  let best = -1, bd = Infinity;
  for (let y = rec.y0; y <= rec.y1; y++) for (let x = rec.x0; x <= rec.x1; x++) {
    const i = idx(x, y, z);
    if ((s.rt.room[i] | 0) !== r || s.rt.occ[i] >= 0) continue;
    const d = Math.max(Math.abs(x - ax), Math.abs(y - ay));
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const keepTarget = (s, col) => {
  for (const loc of locsOf(s)) {
    if (loc.keeper !== col.id || !isOpen(s, loc)) continue;
    const i = barTile(s, loc);
    if (i < 0 || !reachableFrom(s, col, i)) return null;
    return { key: -1, loc: loc.id, i, d: distTo(s, col, i) };
  }
  return null;
};
export const KEEP_GIVER = Object.freeze({
  id: 'tavkeep', work: TAVERN_WORK, order: -20,
  board: anyLoc,
  candidates(s, col) {
    if (!(s.colony && s.colony.tav)) return [];
    const t = keepTarget(s, col);
    return t && t.d !== Infinity ? [t] : [];
  },
  valid(s, col, t) { const loc = locById(s, t.loc); return !!loc && loc.keeper === col.id && isOpen(s, loc); },
  make(s, col, t) {
    const left = TICKS_PER_HOUR - (s.tick % TICKS_PER_HOUR);
    return makeJob('tavkeep', -1, [T.goto(t.i), { t: 'tavkeep', loc: t.loc, n: Math.max(1, left) }]);
  },
  keyOf: () => -1,
});
registerToil('tavkeep', (s, col, job, toil) => {
  const loc = locById(s, toil.loc);
  if (!loc || loc.keeper !== col.id || !isOpen(s, loc)) return NEXT;
  return ++job.work < toil.n ? RUN : NEXT;
});

// ---- keg refills ---------------------------------------------------------------------------------------------------
function kegTargets(s, col) {
  const out = [];
  for (const loc of locsOf(s)) {
    if (loc.closed) continue;
    if (loc.keeper !== null && loc.keeper !== col.id) continue;     // the keeper refills; with none, any hauler
    for (const k of loc.kegs) {
      if (!kegLow(k) || !kegLive(s, loc, k)) continue;
      const b = s.bld[k[0]];
      if (!openTarget(s, col, keyBld(b.id))) continue;
      const st = standSpot(s, col, footprint(s, b));
      if (st.i < 0 || st.d === Infinity) continue;
      out.push({ key: keyBld(b.id), loc: loc.id, id: b.id, stand: st.i, d: st.d, plan: null });
    }
  }
  return out.sort((p, q) => p.d - q.d || p.key - q.key);
}
/** The refill job for keg target t, or null when no drink of the right kind can be fetched. */
export function kegJob(s, col, t) {
  const loc = locById(s, t.loc), k = loc && loc.kegs.find((x) => x[0] === t.id);
  if (!k) return null;
  const want = kegRoom(k);
  if (want <= 0) return null;
  const filter = (k[2] | 0) > 0 && k[1] ? { k: k[1], holder: col.id, minN: 1 } : { cat: 'drink', holder: col.id, minN: 1 };
  const src = itemCandidates(s, filter, colTile(col), (i) => reachableFrom(s, col, i), WORK.candidatesK).filter((it) => isDrink(it.k));
  let it = null, bd = Infinity;
  for (const c of src) { const d = distTo(s, col, idx(c.x, c.y, c.z | 0)); if (d < bd || (d === bd && it && c.id < it.id)) { bd = d; it = c; } }
  if (!it) return null;
  const n = Math.min(want, capUnits(col, it.k), freeCount(s, it.id, col.id));
  if (n <= 0) return null;
  const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n), T.carry(t.stand), { t: 'tavfill', loc: t.loc, b: t.id }];
  return { job: makeJob('tavkeg', t.key, toils), claims: [[keyItem(it.id), n], [t.key, 0]] };
}
export const KEG_GIVER = Object.freeze({
  id: 'tavkeg', work: TAVERN_WORK, order: -19,
  board: anyLoc,
  candidates(s, col, k) { return s.colony && s.colony.tav ? kegTargets(s, col).slice(0, k) : []; },
  valid(s, col, t) {
    if (!kegTargets(s, col).some((x) => x.key === t.key)) return false;
    t.plan = kegJob(s, col, t);
    return !!t.plan;
  },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
});
registerToil('tavfill', (s, col, job, toil) => {
  const loc = locById(s, toil.loc), c = carried(col);
  const k = loc && loc.kegs.find((x) => x[0] === toil.b);
  if (!k || !c || !kegLive(s, loc, k)) return NEXT;
  const got = fillKeg(k, c.k, c.n);
  c.n -= got;
  if (c.n <= 0) job.carry = null;
  return NEXT;
});

// ---- performers on the stage, and composing (2.4) -------------------------------------------------------------------
// tavperf  a posted performer stands on the stage (or in the room) for the hour in open hours (perform.js performJob);
//          perform.js performSystem plays the hour while they are in the room.
// compose  a colonist with Art >= TAV.compose.minArt and the Art work on composes at a free music stand for 16 work
//          hours (perform.js composeJob), after every other Art job; the stand is claimed while they work.
const perfLoc = (s, col) => { for (const loc of locsOf(s)) if (loc.perf.includes(col.id) && isOpen(s, loc)) return loc; return null; };
export const PERF_GIVER = Object.freeze({
  id: 'tavperf', work: TAVERN_WORK, order: -18,
  board: anyLoc,
  candidates(s, col) { if (!(s.colony && s.colony.tav)) return []; const loc = perfLoc(s, col); return loc ? [{ key: -1, loc: loc.id }] : []; },
  valid(s, col, t) { const loc = locById(s, t.loc); return !!loc && loc.perf.includes(col.id) && isOpen(s, loc); },
  make(s, col, t) { return performJob(s, col, locById(s, t.loc)); },
  keyOf: () => -1,
});
export const COMPOSE_GIVER = Object.freeze({
  id: 'compose', work: WORK_IDS.includes('art') ? 'art' : TAVERN_WORK, order: 50,
  board: (s) => !!(s.colony && s.colony.tav),
  candidates(s, col) { return s.colony && s.colony.tav ? [{ key: -1 }] : []; },
  valid: () => true,
  make(s, col) { const job = composeJob(s, col); return job ? { job, claims: [[job.target, 0]] } : null; },
  keyOf: () => -1,
});

export const TAVERN_GIVERS = Object.freeze([KEEP_GIVER, KEG_GIVER, PERF_GIVER, COMPOSE_GIVER]);
export const GIVER = KEG_GIVER;
