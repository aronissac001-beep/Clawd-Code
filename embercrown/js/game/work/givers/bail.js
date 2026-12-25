// v0.9.8: the Bail work giver (Haul; FLUIDS2 Drain orders, world/fluids2.js). Before v0.9.8 a Drain mark bailed itself
// one step every FLU2.drain.every ticks while anyone in the hold was alive; now a person does it. Targets: the Drain
// marks with water left (one worker per mark, claimed by the mark's first voxel). The bailer walks to the deepest water
// voxel of the mark (onto it when it can be stood in, else beside it) and carries buckets for up to BAIL.shift ticks:
// one step of water out of the mark (its deepest voxel, world/fluids2.js bailMark) every FLU2.drain.every ticks, the
// old pace. The shift ends early when the mark runs dry (fluids2System then drops it) or the bailer is moved off.
// Quiet in any hold with no Drain mark, so such holds play and hash as before.

import { W, PLANE, tz, tx, ty } from '../../core/grid.js';
import { RUN, NEXT, T, makeJob, registerToil, keyTile, myClaim } from '../jobs.js';
import { colTile } from '../reserve.js';
import { openTarget, standSpot } from '../windex.js';
import { flu2Rec, bailMark, deepestIn } from '../../world/fluids2.js';
import { fluids2On } from '../../world/fluids.js';
import { FLU2 } from '../../../data/fluids2.js';

export const BAIL = Object.freeze({ shift: 600 });
const anchor = (m) => m[0] * PLANE + m[2] * W + m[1];
const sameMark = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4];
/** The live mark equal to m, or null. */
export function liveMark(s, m) { const r = flu2Rec(s); return r && r.drain ? r.drain.find((x) => sameMark(x, m)) || null : null; }

const target = (s, col, m) => {
  const key = keyTile(anchor(m));
  if (!openTarget(s, col, key)) return null;
  const i = deepestIn(s, m);
  if (i < 0) return null;
  const st = standSpot(s, col, [i], { onTarget: true });
  return st.i < 0 || st.d === Infinity ? null : { key, m: m.slice(), stand: st.i, d: st.d };
};

export const BAIL_GIVER = Object.freeze({
  id: 'bail', work: 'haul', order: 11,
  board: (s) => { const r = flu2Rec(s); return !!(r && r.drain && r.drain.length); },
  candidates(s, col, k) {
    const r = flu2Rec(s);
    if (!fluids2On() || !r || !r.drain || !r.drain.length) return [];
    const out = [];
    for (const m of r.drain) { const t = target(s, col, m); if (t) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out.slice(0, k);
  },
  valid(s, col, t) { const m = liveMark(s, t.m); return !!m && !!target(s, col, m); },
  make(s, col, t) { return { job: makeJob('bail', t.key, [T.goto(t.stand), { t: 'bail', m: t.m.slice() }]), claims: [[t.key, 0]] }; },
  keyOf: (t) => t.key,
  fromTarget() { return null; },
});

registerToil('bail', (s, col, job, toil) => {
  const m = liveMark(s, toil.m);
  if (!m) return NEXT;
  if (myClaim(s, keyTile(anchor(m)), col.id) < 0) return 'lostClaim';
  // the bailer stays in the mark or right beside it, on its level
  const ci = colTile(col), x = tx(ci), y = ty(ci);
  if (tz(ci) !== m[0] || x < m[1] - 1 || x > m[3] + 1 || y < m[2] - 1 || y > m[4] + 1) return 'notThere';
  job.work++;
  if (job.work % FLU2.drain.every === 0 && bailMark(s, m) < 0) return NEXT;
  return job.work >= BAIL.shift ? NEXT : RUN;
});

export const GIVER = BAIL_GIVER;
