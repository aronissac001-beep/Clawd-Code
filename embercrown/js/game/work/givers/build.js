// The Build work giver (doc 5.1, 7.1; owner E): deliver materials to blueprints, construct
// supplied frames, deconstruct finished buildings marked for it. Candidates come from the frames
// index (by cluster, nearest-first) plus the buildings marked dcon, ranked by the region-graph
// distance to their standing spot.

import { idx, inB } from '../../core/grid.js';
import { bldById } from '../../core/state.js';
import { keyBld } from '../jobs.js';
import { collect, standSpot, openTarget, postedIn } from '../windex.js';
import { footprint, supplied, canGoOn, deliveryJob, constructJob, deconstructJob, upgrading, buildGateOk } from '../construct.js';
import { anyShort, rankOf, pieceHeld } from '../needfirst.js';   // v0.10.3 SAFE

const target = (s, col, b) => {
  if (!b || (b.st === 'done' && !b.dcon && !upgrading(b))) return null;
  if (!buildGateOk(s, b)) return null;   // v0.8 BRG: a bridge deck is laid from its banks outward (work/bridges.js)
  if (!openTarget(s, col, keyBld(b.id))) return null;
  const st = standSpot(s, col, footprint(s, b));
  return st.i < 0 ? null : { key: keyBld(b.id), id: b.id, d: st.d, plan: null };
};

export const BUILD_GIVER = Object.freeze({
  id: 'build', work: 'build', order: 0,
  // the job board (City C2.2): no frame and no building marked for deconstruction or being upgraded, no scan
  board: (s) => postedIn(s.rt.idx.frames) > 0 || s.bld.some((b) => !!b && b.st === 'done' && (b.dcon || upgrading(b))),
  candidates(s, col, k) {
    const fr = s.rt.idx.frames;
    // v0.10.3 SAFE: with a material short, look wider and bring it to what people need first (needfirst.js); else nearest first
    const short = anyShort(s), memo = new Map();
    const out = collect(s, col, fr, (id) => { const b = bldById(s, id); return b && b.st !== 'done' && !canGoOn(s, b, memo) ? null : target(s, col, b); }, short ? k * 4 : k);
    // deconstruction: finished buildings marked dcon (few; scanned in id order)
    // and finished buildings being upgraded (Stage 2)
    for (const b of s.bld) if (b && b.st === 'done' && (b.dcon || upgrading(b))) { const t = target(s, col, b); if (t && t.d !== Infinity) out.push(t); }
    if (short) { for (const t of out) t.r = rankOf(bldById(s, t.id)); out.sort((p, q) => p.r - q.r || p.d - q.d || p.key - q.key); }
    else out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out.slice(0, k);
  },
  valid(s, col, t) {
    const b = bldById(s, t.id);
    if (!b || !target(s, col, b)) return false;
    t.plan = b.st === 'done' && b.dcon ? deconstructJob(s, col, b) : supplied(b) ? constructJob(s, col, b) : !t.said && pieceHeld(s, b) ? null : deliveryJob(s, col, b);
    return !!t.plan;
  },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) {
    if (!tg) return null;
    let b = null;
    if (tg.kind === 'bld') b = bldById(s, tg.id);
    else if (tg.x !== undefined && inB(tg.x, tg.y)) { const o = s.rt.occ[idx(tg.x, tg.y, tg.z | 0)]; b = o >= 0 ? bldById(s, o) : null; }
    const t = target(s, col, b);
    if (t) t.said = true;   // v0.10.3 SAFE: the player sent someone to this piece: it is never held back
    return t;
  },
});
