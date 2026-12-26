// The stoker (v0.10.2 PIPE; world/power.js, the boiler). A hauler carries fuel to a finished boiler that sends its steam or
// its turn somewhere (wood, else charcoal or coal), and looks in on it: a visit keeps the boiler from being called untended,
// and lets it bank its fire before its pipe is overfull. Quiet while FLOW3 is off (nobody stoked a boiler before) and in any
// hold with no boiler. Claims: the boiler's fuel slot and the units of the stack, or the boiler for a visit.
import { BUS } from '../../core/bus.js';
import { idx, tz, tx, ty } from '../../core/grid.js';
import { bldById } from '../../core/state.js';
import { flow3On } from '../../core/flags.js';
import { TICKS_PER_HOUR } from '../../core/time.js';
import { NEXT, RUN, T, makeJob, registerToil, keyItem, keyFuel, keyBld, myClaim, WORK } from '../jobs.js';
import { candidates as itemCandidates, freeCount, carried } from '../items.js';
import { colTile } from '../reserve.js';
import { openTarget, standSpot, reachableFrom, distTo } from '../windex.js';
import { footprint, capUnits } from '../construct.js';
import { BOILER, isBoiler, boilerFuelWanted, boilerFeed, boilerState, netOf } from '../../world/power.js';
import { boilerPiped } from '../../world/pipes.js';
import { PIPE } from '../../../data/flow3.js';

const FUELS = Object.freeze(Object.keys(BOILER.value));
const VISIT = 60;   // ticks
const useful = (s, b) => boilerPiped(s, b) || !!netOf(s, b);
/** Does boiler b want someone to look in? A piped one some hours after the last visit, any other when its pressure climbs. */
export function visitWanted(s, b) {
  const t = boilerState(b);
  if (!t.lit) return false;
  if (!boilerPiped(s, b)) return t.p >= BOILER.warnAt >> 1;
  return t.p > 0 || b.steam.k === undefined || s.tick - b.steam.k >= PIPE.callH * TICKS_PER_HOUR;
}
function fuelPlan(s, col, b, stand) {
  const from = colTile(col);
  for (const k of FUELS) {
    const want = boilerFuelWanted(s, b, k);
    if (!want) continue;
    let it = null, bd = Infinity;
    for (const c of itemCandidates(s, { k, holder: col.id, minN: 1 }, from, (i) => reachableFrom(s, col, i), WORK.candidatesK)) { const d = distTo(s, col, idx(c.x, c.y, c.z | 0)); if (d < bd) { bd = d; it = c; } }
    const n = it ? Math.min(want, capUnits(col, it.k), freeCount(s, it.id, col.id)) : 0;
    if (n > 0) return { job: makeJob('stokefuel', keyFuel(b.id), [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n), T.carry(stand), { t: 'stokefuel', b: b.id }]), claims: [[keyItem(it.id), n], [keyFuel(b.id), 0]] };
  }
  return null;
}
function target(s, col, b) {
  if (!isBoiler(b) || b.st !== 'done' || !useful(s, b)) return null;
  const fuel = boilerFuelWanted(s, b) > 0 && openTarget(s, col, keyFuel(b.id));
  if (!fuel && !(visitWanted(s, b) && openTarget(s, col, keyBld(b.id)))) return null;
  const st = standSpot(s, col, footprint(s, b));
  if (st.i < 0 || st.d === Infinity) return null;
  if (fuel) { const plan = fuelPlan(s, col, b, st.i); if (plan) return { key: keyFuel(b.id), id: b.id, stand: st.i, d: st.d, plan }; }
  if (!visitWanted(s, b) || !openTarget(s, col, keyBld(b.id))) return null;
  return { key: keyBld(b.id), id: b.id, stand: st.i, d: st.d, plan: { job: makeJob('stoke', keyBld(b.id), [T.goto(st.i), { t: 'stoke', b: b.id }]), claims: [[keyBld(b.id), 0]] } };
}

export const STOKE_GIVER = Object.freeze({
  id: 'stoke', work: 'haul', order: 4,
  candidates(s, col, k) {
    if (!flow3On()) return [];
    const out = [];
    for (const b of s.bld) { if (!isBoiler(b)) continue; const t = target(s, col, b); if (t) out.push(t); }
    out.sort((p, q) => p.d - q.d || p.key - q.key);
    return out.slice(0, k);
  },
  valid(s, col, t) { const q = target(s, col, bldById(s, t.id)); if (!q) return false; t.plan = q.plan; t.key = q.key; return true; },
  make(s, col, t) { return t.plan; },
  keyOf: (t) => t.key,
  fromTarget(s, col, tg) { return !flow3On() || !tg || tg.kind !== 'bld' ? null : target(s, col, bldById(s, tg.id)); },
});
registerToil('stokefuel', (s, col, job, toil) => {
  const b = bldById(s, toil.b), c = carried(col);
  if (!b || !c) return NEXT;
  c.n -= boilerFeed(s, b, c.k, c.n);
  if (c.n <= 0) job.carry = null;
  return NEXT;
});
registerToil('stoke', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!isBoiler(b) || b.st !== 'done') return NEXT;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  const i = colTile(col);
  if (tz(i) !== (b.z | 0) || !footprint(s, b).some((j) => Math.max(Math.abs(tx(j) - tx(i)), Math.abs(ty(j) - ty(i))) <= 1)) return 'notThere';
  if (++job.work < VISIT) return RUN;
  if (b.steam) { b.steam.p = 0; b.steam.warn = -1; b.steam.k = s.tick; }
  return NEXT;
});
export function installSteam({ giver = true } = {}) { if (giver && !BUS.workGivers.includes(STOKE_GIVER)) BUS.workGivers.push(STOKE_GIVER); }
