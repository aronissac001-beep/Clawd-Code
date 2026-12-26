// The Craft work giver (doc 5.1, 5.7; owner E) and the bench-giver factory it is made from: any
// work type whose jobs are bills at workbenches (Craft; Cook, Smith, Tailor and Art use the same
// factory when their stage comes). Candidates: finished benches of this work type with bills
// (rt.idx.bills), not in use, ranked by the region-graph distance to their standing spot.

import { idx, inB, tx, ty, tz } from '../../core/grid.js';
import { bldById } from '../../core/state.js';
import { structDef, def } from '../../core/content.js';
import { WORK, RUN, NEXT, END, T, keyBld, keyItem, makeJob, registerToil, myClaim, workHooks } from '../jobs.js';
import { TICKS_PER_MIN } from '../../core/time.js';
import { standSpot, openTarget, reachableFrom } from '../windex.js';
import { footprint } from '../construct.js';
import { workableBill, billMaybe, craftJob, batchLoaded, cityWorkSpeed, billWanted, billSkillOk } from '../bills.js';
import { needWaits } from '../needfirst.js';
import { BUS } from '../../core/bus.js';
import { put, freeCount } from '../items.js';
import { colTile } from '../reserve.js';
import { canSet, settingsOf, cutGemValue } from '../addons.js';
import { usesFuel, isBurning } from '../../world/fuel.js';

/** A bench-bill work giver for work type `work` (benches whose def has workbench.workType === work). */
export function benchGiver(work, id = work) {
  const open = (s, col, b) => {
    if (!b || b.st !== 'done' || !b.bills || !b.bills.length) return false;
    const d = structDef(b.def);
    if (!d || !d.workbench || (d.workbench.workType || 'craft') !== work) return false;
    if (usesFuel(s, b) && !isBurning(s, b)) return false;    // a cold campfire cooks nothing (Stage 1b fuel rules)
    if (batchLoaded(b)) return false;                         // a cask or kiln works its batch unattended (waitH)
    return openTarget(s, col, keyBld(b.id));
  };
  const spot = (s, col, b) => { const st = standSpot(s, col, footprint(s, b)); return st.i < 0 ? null : { key: keyBld(b.id), id: b.id, d: st.d, plan: null }; };
  const target = (s, col, b) => (open(s, col, b) ? spot(s, col, b) : null);
  return Object.freeze({
    id, work, order: 0,
    candidates(s, col, k = WORK.candidatesK) {
      const benches = [];
      for (const bid of s.rt.idx.bills) { const b = bldById(s, bid); if (open(s, col, b)) benches.push(b); }
      // (PERF2) when every open bench is a candidate (no more than k), a bench with no bill this colonist could take
      // up now (billMaybe: wanted, skill, add-on) can only fail valid (workableBill finds none), so its standing spot
      // is not looked for: the same job starts. With more than k, the nearest k are kept as before.
      const all = benches.length <= k, out = [];
      for (const b of benches) { if (all && !billMaybe(s, col, b)) continue; const t = spot(s, col, b); if (t) out.push(t); }
      for (const t of out) t.r = needWaits(s, col, bldById(s, t.id)) ? 0 : 1;   // v0.10.4: a planned bed before a nearer "keep so many"
      out.sort((p, q) => p.r - q.r || p.d - q.d || p.key - q.key);
      return out.slice(0, k);
    },
    valid(s, col, t) {
      const b = bldById(s, t.id);
      if (!target(s, col, b)) return false;
      const w = workableBill(s, col, b);
      const g = setGemWork(s, col, b);   // v0.8 GEM: a Set a gem bill above the first workable bill goes first
      if (g && (!w || g.bi < w.bi)) { t.plan = setGemJob(s, col, b, g); return !!t.plan; }
      t.plan = w ? craftJob(s, col, b, w.bi, w.picks) : null;
      return !!t.plan;
    },
    make(s, col, t) { return t.plan; },
    keyOf: (t) => t.key,
    fromTarget(s, col, tg) {
      if (!tg) return null;
      let b = null;
      if (tg.kind === 'bld') b = bldById(s, tg.id);
      else if (tg.x !== undefined && inB(tg.x, tg.y)) { const o = s.rt.occ[idx(tg.x, tg.y, tg.z | 0)]; b = o >= 0 ? bldById(s, o) : null; }
      return target(s, col, b);
    },
  });
}

export const CRAFT_GIVER = benchGiver('craft');

// ---- Workplaces (Stage 2): benches with no bills where a work type simply works (doc 7.6) ---------
/**
 * A workplace giver: finished workplaces of `defs` (rt.idx.places), one worker each, ranked by the
 * region-graph distance to their standing spot. The job is one shift ('shift' toil, shiftMin game
 * minutes at speed 1.0): every `perMin` minutes of work, yieldFn(s, col, b, n) is called with the
 * number of units earned since the last call (lore points, a fish, a rough stone). ok(s, col, b) may
 * refuse a workplace (nothing to research, the catch shared out).
 */
export function workplaceGiver({ id, work, defs, sk, shiftMin = 120, perMin = 1, yieldFn, ok = null, order = 5 }) {
  const target = (s, col, b) => {
    if (!b || b.st !== 'done' || !defs.includes(b.def)) return null;
    if (ok && !ok(s, col, b)) return null;
    if (!openTarget(s, col, keyBld(b.id))) return null;
    const st = standSpot(s, col, footprint(s, b));
    return st.i < 0 ? null : { key: keyBld(b.id), id: b.id, stand: st.i, d: st.d };
  };
  registerPlaceYield(id, yieldFn);
  return Object.freeze({
    id, work, order,
    candidates(s, col, k = WORK.candidatesK) {
      const out = [];
      for (const bid of s.rt.idx.places || []) { const t = target(s, col, bldById(s, bid)); if (t) out.push(t); }
      out.sort((p, q) => p.d - q.d || p.key - q.key);
      return out.slice(0, k);
    },
    valid(s, col, t) { return !!target(s, col, bldById(s, t.id)); },
    make(s, col, t) {
      const key = keyBld(t.id);
      return { job: makeJob(id, key, [T.goto(t.stand), { t: 'shift', b: t.id, n: shiftMin * TICKS_PER_MIN, per: perMin * TICKS_PER_MIN, sk, y: id }]), claims: [[key, 0]] };
    },
    keyOf: (t) => t.key,
    fromTarget(s, col, tg) { if (!tg || tg.kind !== 'bld') return null; return target(s, col, bldById(s, tg.id)); },
  });
}
const YIELDS = new Map();
function registerPlaceYield(id, fn) { YIELDS.set(id, fn); }
// 'shift': work at a workplace; units are paid out as the work passes each `per` (x100 fixed point).
registerToil('shift', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done') return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  if (b.def === 'treadwheel') b.wk = s.tick;   // v0.10.2: when someone last walked it (duty.js)
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  const before = job.work;
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  const per = Math.max(1, toil.per | 0) * 100;
  const n = Math.floor(job.work / per) - Math.floor(before / per);
  if (n > 0) { const fn = YIELDS.get(toil.y); if (fn) { const r = fn(s, col, b, n); if (typeof r === 'string') return r; } }
  return job.work >= toil.n * 100 ? NEXT : RUN;
});

// ---- v0.8 GEM (gems and magma; docs/FEATURES-v08.md F3) ---------------------------------------------------------
// Set a gem (recipe set_gem, js/data/gems.js) at the jeweller. Its bill keeps its choice in bill.ingredients:
// { of: item kind (null: any kind a gem may be set in), gem: gem material (null: the best cut gem) }. The job fetches one
// cut gem and the best item of that kind that can still take a gem (fewest settings, then the highest quality, then the
// lowest id), works at the bench and puts the item back at the jeweller's feet with the gem in its `set` list
// ([[gemMat, gemQuality], ...]; 1 setting, 3 for a crown or throne). Nothing is drawn from a stream; a bench with no
// set_gem bill never gets here, so every other bench works as before.
export const SET_GEM = 'set_gem';
const pos = (it) => idx(it.x, it.y, it.z | 0);
/** The bill's choice: { of, gem } (nulls: any kind, the best gem). */
export const setChoice = (bill) => ({ of: (bill.ingredients && bill.ingredients.of) || null, gem: (bill.ingredients && bill.ingredients.gem) || null });
/** The item a Set a gem bill would take now (best first), or null: free for col, not forbidden, reachable. */
export function setTarget(s, col, of) {
  let best = null, bk = null;
  const ids = of ? s.rt.idx.items[of] : null;
  const scan = (id) => {
    const it = s.items[id];
    if (!it || it.f || !canSet(it) || freeCount(s, id, col.id) <= 0 || !reachableFrom(s, col, pos(it))) return;
    const k = [settingsOf(it).length, -(it.q | 0), id];
    if (!bk || k[0] < bk[0] || (k[0] === bk[0] && (k[1] < bk[1] || (k[1] === bk[1] && k[2] < bk[2])))) { best = it; bk = k; }
  };
  if (of) { if (ids) for (const id of ids) scan(id); } else for (let id = 0; id < s.items.length; id++) scan(id);
  return best;
}
/** The cut gem a bill would take (the chosen material, or the most valuable; then the lowest id), or null. */
export function setGemPick(s, col, gem) {
  let best = null, bv = -1;
  for (const id of s.rt.idx.items.cutgem || []) {
    const it = s.items[id];
    if (!it || it.f || (gem && it.m !== gem) || freeCount(s, id, col.id) <= 0 || !reachableFrom(s, col, pos(it))) continue;
    const v = cutGemValue(it.m, it.q);
    if (v > bv || (v === bv && it.id < best.id)) { best = it; bv = v; }
  }
  return best;
}
/** The first Set a gem bill of bench b colonist col can work now: { bi, item, gem } or null. */
export function setGemWork(s, col, b) {
  if (!b.bills.some((bl) => bl.recipe === SET_GEM)) return null;
  for (let bi = 0; bi < b.bills.length; bi++) {
    const bill = b.bills[bi];
    if (bill.recipe !== SET_GEM || !billWanted(s, bill) || !billSkillOk(col, bill)) continue;
    const c = setChoice(bill);
    const gem = setGemPick(s, col, c.gem);
    if (!gem) continue;
    const item = setTarget(s, col, c.of);
    if (item) return { bi, item: item.id, gem: gem.id };
  }
  return null;
}
/** The job: fetch the gem, then the item, then work at the bench (toil 'setgem'). */
export function setGemJob(s, col, b, g) {
  const st = standSpot(s, col, footprint(s, b));
  if (st.i < 0) return null;
  const gem = s.items[g.gem], it = s.items[g.item];
  const r = def('recipe', SET_GEM);
  const work = Math.max(1, (r ? r.work : 90) | 0) * TICKS_PER_MIN;
  const toils = [T.goto(pos(gem)), T.pickup(gem.id, 1), { t: 'stow' }, T.goto(pos(it)), T.pickup(it.id, 1),
    T.goto(st.i), { t: 'setgem', b: b.id, n: work, sk: (r && r.skill) || 'art', ik: it.k, bi: g.bi }];
  return { job: makeJob('craft', keyBld(b.id), toils), claims: [[keyBld(b.id), 0], [keyItem(gem.id), 1], [keyItem(it.id), 1]] };
}
registerToil('setgem', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done') return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  if (job.work < toil.n * 100) return RUN;
  const bundles = [...(job.held || []), ...(job.carry ? [job.carry] : [])];
  const gem = bundles.find((x) => x.k === 'cutgem' && x.n > 0);
  const item = bundles.find((x) => x !== gem && x.k === toil.ik);
  if (!gem || !item || !canSet(item)) return 'missingIngredients';
  item.set = [...settingsOf(item), [gem.m || null, gem.q | 0]];
  gem.n -= 1;
  job.carry = null; job.held = null;
  const ci = colTile(col);
  put(s, item, tx(ci), ty(ci), { z: tz(ci) });
  for (const x of bundles) if (x !== item && x.n > 0) put(s, x, tx(ci), ty(ci), { z: tz(ci) });
  let bill = b.bills[toil.bi];
  if (!bill || bill.recipe !== SET_GEM) bill = b.bills.find((x) => x.recipe === SET_GEM) || null;
  if (bill && bill.mode === 'count') { bill.n = Math.max(0, (bill.n | 0) - 1); for (const fn of BUS.billsChanged) fn(s, b); }
  return NEXT;
});
