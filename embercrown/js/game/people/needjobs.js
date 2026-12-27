// Need, break and rest jobs, and the think hooks that pick them (doc 4.4-4.6, 5.3; owner F).
// Stage 1b: installPeople({ needs: true, ... }) registers these hooks with E's think step
// (work/jobs.js setThinkHooks); with them unset (Stage 1a) colonists only work.
//
// Think order (5.3):
//   1. forced    dead or downed: hold (no job; the Care giver rescues the downed); a break's behaviour
//                (Sulk: wander near the hold centre; Comfort binge: eat two meals, then sulk); Rest 0:
//                collapse asleep where they stand.
//   2. urgent    Food < 25: eat; Rest < 15: sleep; Light < 15: walk to a lit tile; a bleeding wound:
//                bed rest.
//   3. schedule  Sleep hours and Rest < 90: sleep. (Joy hours: Stage 2.)
//   5. fallback  Food < 60: eat; standing in the dark with Light < 60: seek light.
//   interrupt    every 60 ticks a working colonist whose urgent need has a job waiting stops work.
//
// Jobs (E's C7 toil lists; plain saved data, so a save mid-meal or mid-sleep continues identically):
//   eat       goto food, pickup n, [goto a table], eat(n ticks): need += nutr x n; Ate raw food /
//             A hot meal / Ate without a table; emits 'ate'. The amount brings Food to about eatTo.
//   sleep     [goto bed], sleep: Rest += perHour (x groundPct on the ground) each game hour; wakes when
//             full, or rested (>= wakeAt) outside Sleep hours, or hungry (urgent food, Rest >= urgent);
//             claims the bed (keyBld) and takes ownership of a free unowned one; emits 'slept'.
//   seekLight goto the nearest lit tile (rt.light >= 2), bask until Light >= seekTo (at most 2 h).
//   bedrest   [goto bed], bedrest: lie in bed while downed or a wound is untended (health.js tends
//             wounds after an hour in bed and heals parts). The Care giver starts it for a rescued patient.
//   sulk      goto a random tile within sulkR of the hold centre, wait sulkWaitMin (repeats while the break lasts).
// Stage 2 (people stage '2'):
//   joy        joy.js: in Joy hours while Joy < 85 (schedule), and whenever Joy < 35 (fallback).
//   seekWarmth Warmth < 25 (urgent): the nearest reachable tile at 14 C or warmer (a heated room, a
//              fire's radius); bask until Warmth >= 70 (at most 2 h).
//   seekNeed   (4.2) a people's own need (sky, damp, heat) under 30: before work, to the nearest open sky, water's edge
//              or lit forge in reach; under 60 when there is nothing to do. They stay until 85 (at most 3 h).
//   breaks     hide (their own room), tantrum (smash 1-3 furniture or items), dark wander (into unlit
//              tunnels), insult spree (cruel words to 1-3 colonists), Hollow-whispered (walk to the Grey
//              Edge: taint when they reach it), catatonic (lie in bed), firestarter (Pyromaniacs set
//              1-3 fires). Each is a plain saved job; the break state counts what is done.
// W4.2 (EMBERCROWN-WORLD.md 4.2): a mineral eater (Kilnfolk, diet 'mineral') eats coal or charcoal, one unit for a
// simple meal's food (v0.10.4: with none in reach plain logs at a quarter of it, and with no logs cooked food at half its
// worth), never raw food, with no table and no meal thoughts. A people with dormantH (Kilnfolk:
// sleepH 0) never sleeps: the sleep job goes dormant beside the nearest lit forge, furnace, kiln or Great fire (the
// hearth-niche), restoring Rest in dormantH hours instead of 8 (where they stand when no fire is in reach).
// Every job here carries `need: true` (or `brk: true` for break behaviour) so the interrupt hook
// leaves it alone. The makers are pure: nothing changes until beginJob claims and the toils run.

import { FIX, SCHED } from '../core/schema.js';
import { W, H, zS, idx, tx, ty, inB, TER_PASSABLE, TER_WATER } from '../core/grid.js';
import { TICKS_PER_MIN, TICKS_PER_HOUR, hourOf } from '../core/time.js';
import { bldById } from '../core/state.js';
import { structDef, hasFlag } from '../core/content.js';
import { emit } from '../core/events.js';
import { rnd } from '../core/rand.js';
import { RUN, NEXT, HOLD, T, END, makeJob, registerToil, keyItem, keyBld, isReserved, myClaim, setThinkHooks, clearThinkHooks } from '../work/jobs.js';
import { cheb } from '../core/grid.js';
import { damage, PART } from './health.js';
import { temperBreak } from './personality.js';
import { hash3 } from './peoplerec.js';
import { candidates as itemCandidates, freeCount } from '../work/items.js';
import { colTile, beginJob, endJob } from '../work/reserve.js';
import { reachableFrom, standSpot } from '../work/windex.js';
import { footprint } from '../work/construct.js';
import { bal, def, traitFlag, traitPct, PEOPLE, stage2 } from './defs.js';
import { NEED, NEED_MAX, needActive, satisfy, urgent, ancOf, mineralEater, FUEL_FOOD, poorFuel, fuelNutr, hotDef, warmBelow, p2Of, extraNeeds, xneedOf, sourceAt, sourceOf } from './needs.js';
import { isBurning, heat2On } from '../world/fuel.js';
import { dressJob } from '../work/outfit.js';   // v0.9 HEAT: dress warmly when cold
import { insulation } from './needs.js';
import { addThought } from './mood.js';
import { hurt } from './health.js';
import { restPct } from './effects.js';   // v0.11.2
import { joyJob, wantsJoy, lowJoy } from './joy.js';
import { roomThoughtsAfterSleep, roomThoughtsAfterMeal } from './surround.js';
import { emberJob } from './embertouch.js';
import { tempAt, compOf, outdoorTemp } from '../world/terrain.js';
import { canBurn, ignite, burning } from '../world/fire.js';
import { removeBuilding } from '../core/apply.js';
import { addOpinion } from './social.js';
import { holdCentre } from '../colony/centre.js';
import { lawEffect } from '../city/citymod.js';

const N_ = () => bal('needs');
const E_ = () => N_().eat || {};
const S_ = () => N_().sleep || {};
const L_ = () => N_().light || {};
const below = (col, id, pts) => col.need[NEED[id]] < pts * FIX;
/** Job types made here (the interrupt hook never cuts them short). */
export const NEED_JOBS = Object.freeze(['eat', 'sleep', 'seekLight', 'bedrest', 'sulk', 'joy', 'seekWarmth', 'seekNeed', 'ember']);
const isNeedJob = (j) => !!j && (j.need || j.brk || NEED_JOBS.includes(j.type));

// ---- Food -------------------------------------------------------------------------------------------
/** The full item def (food values live there; work/items.js keeps only stack, category and mass). */
const itemDef = (k) => def('item', k);
const nutrOf = (k) => { const d = itemDef(k); return d && d.food ? d.food.nutr | 0 : 0; };
/** The food stack col would eat now: the nearest reachable meal, else the nearest raw food. */
export function foodFor(s, col) {
  const from = colTile(col);
  if (mineralEater(col)) {
    for (const f of FUEL_FOOD) { const cs = itemCandidates(s, { ...f, holder: col.id, minN: 1 }, from, (i) => reachableFrom(s, col, i)); if (cs.length && fuelNutr(cs[0].k) > 0) return cs[0]; }
    return null;
  }
  // v0.7.1: preserved food (rations, smoked meat, cheese, jerky, the Founding stores) is eaten too, after meals and
  // raw food: before, nobody ate it and a band starved beside sacks of it. Last in the order, so a hold with meals or
  // raw food in reach eats exactly as before.
  for (const cat of ['meals', 'rawfood', 'preserved']) {
    const cs = itemCandidates(s, { cat, holder: col.id, minN: 1 }, from, (i) => reachableFrom(s, col, i));
    for (const it of cs) if (nutrOf(it.k) > 0) return it;
  }
  return null;
}
/** A finished table within tableR tiles of tile (x, y) the colonist can stand by: its stand tile, or -1. */
function tableSpot(s, col, x, y) {
  const R = E_().tableR || 12;
  let best = -1, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) > R) continue;
    if (!hasFlag(structDef(b.def), 'table')) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i >= 0 && st.d < bd) { bd = st.d; best = st.i; }
  }
  return best;
}
/** The eat job (binge: eat bingeMeals whatever the need). */
export function eatJob(s, col, { binge = false } = {}) {
  const it = foodFor(s, col);
  if (!it) return null;
  const e = E_(), min = mineralEater(col), nutr = min ? fuelNutr(it.k) : nutrOf(it.k);
  const want = binge ? (e.bingeMeals || 2) : Math.max(1, Math.round(((e.eatTo || 90) * FIX - col.need[NEED.food]) / (nutr * FIX)));
  const n = Math.min(want, freeCount(s, it.id, col.id));
  if (n <= 0) return null;
  const meal = min || itemDef(it.k).food.kind !== 'raw';
  const work = n * (meal ? e.eatMinMeal || 10 : e.eatMinRaw || 2) * TICKS_PER_MIN;
  const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, n)];
  const table = min ? -1 : tableSpot(s, col, it.x, it.y);
  if (table >= 0) toils.push(T.goto(table));
  toils.push(min ? { t: 'eat', n: work, table: 0, min: 1 } : { t: 'eat', n: work, table: table >= 0 ? 1 : 0 });
  const job = makeJob('eat', keyItem(it.id), toils, { need: true, ...(binge ? { brk: true } : {}) });
  return { job, claims: [[keyItem(it.id), n]] };
}
registerToil('eat', (s, col, job, toil) => {
  if (++job.work < toil.n) return RUN;
  const b = job.carry;
  if (!b || !b.n) return 'noFood';
  if (toil.min) {   // W4.2: coal for the Kilnfolk
    satisfy(col, 'food', fuelNutr(b.k) * FIX * b.n);
    if (poorFuel(b.k)) addThought(s, col, 'ate_logs');
    job.carry = null;
    emit(s, 'ate', { colId: col.id, k: b.k });
    return NEXT;
  }
  const d = itemDef(b.k), nutr = d && d.food ? d.food.nutr | 0 : 0;
  satisfy(col, 'food', nutr * FIX * b.n);
  const raw = d && d.food && d.food.kind === 'raw';
  if (raw) { if (!traitFlag(col, 'need.rawOk')) addThought(s, col, 'ate_raw'); }
  else addThought(s, col, b.k === 'finemeal' ? 'ate_fine_meal' : b.k === 'feast' ? 'ate_feast' : 'ate_meal');
  if (!toil.table) addThought(s, col, 'ate_floor');
  else roomThoughtsAfterMeal(s, col, colTile(col));
  job.carry = null;
  if (job.brk && col.breakState) col.breakState.ate = 1;
  emit(s, 'ate', { colId: col.id, k: b.k });
  return NEXT;
});

// ---- Sleep and beds ---------------------------------------------------------------------------------------
const isBed = (b) => !!b && b.st === 'done' && hasFlag(structDef(b.def), 'bed');
/** Rooms a tavern location lets to guests (docs/TAVERN.md 2.3; colony/tavern.js isGuestRoom): no colonist claims a
 * bed there. Null in a hold with no tavern record (no change there). */
function guestRooms(s) {
  const tav = s.colony && s.colony.tav;
  if (!tav || !tav.locs || !tav.locs.length) return null;
  const out = new Set();
  for (const l of tav.locs) for (const v of l.rooms || []) { const r = s.rt.room[v] | 0; if (r > 0) out.add(r); }
  return out.size ? out : null;
}
/** A bed col may lie in now: its own (if not taken), else the nearest free unowned one in reach. */
export function bedFor(s, col, from = colTile(col)) {
  const own = col.bed !== null ? bldById(s, col.bed) : null;
  if (isBed(own) && own.owner === col.id && !isReserved(s, keyBld(own.id), col.id) && reachableFrom(s, col, idx(own.x, own.y, own.z | 0))) return own;
  const R = S_().bedSearchR || 60, fx = tx(from), fy = ty(from);
  let best = null, bd = Infinity;
  const guest = guestRooms(s);
  for (const b of s.bld) {
    if (!isBed(b) || (b.owner !== null && b.owner !== col.id) || isReserved(s, keyBld(b.id), col.id)) continue;
    if (guest && b.owner !== col.id && guest.has(s.rt.room[idx(b.x, b.y, b.z | 0)] | 0)) continue;
    const d = Math.max(Math.abs(b.x - fx), Math.abs(b.y - fy));
    if (d > R || d >= bd || !reachableFrom(s, col, idx(b.x, b.y, b.z | 0))) continue;
    bd = d; best = b;
  }
  return best;
}
/** Make b col's bed (the assign command's rule: one owner, one bed). */
export function ownBed(s, col, b) {
  if (b.owner === col.id && col.bed === b.id) return;
  if (b.owner !== null && b.owner !== col.id) return;
  if (col.bed !== null && col.bed !== b.id) { const old = bldById(s, col.bed); if (old && old.owner === col.id) old.owner = null; }
  b.owner = col.id; col.bed = b.id;
}
/** The sleep job: to a bed when one is free, else on the ground where they stand (collapse: always there). */
export function sleepJob(s, col, { collapse = false } = {}) {
  if (ancOf(col, 'dormantH') > 0) return dormantJob(s, col, collapse);
  const b = collapse ? null : bedFor(s, col);
  if (b) return { job: makeJob('sleep', keyBld(b.id), [T.goto(idx(b.x, b.y, b.z | 0)), { t: 'sleep', g: 0 }], { need: true, bed: b.id }), claims: [[keyBld(b.id), 0]] };
  return makeJob('sleep', -1, [{ t: 'sleep', g: 1 }], { need: true, bed: -1, ...(collapse ? { collapse: 1 } : {}) });
}
/** The nearest lit heat structure col can stand beside (the hearth-niche; lowest distance, then id), or null. */
export function heatSpot(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), z = col.z | 0, R = S_().bedSearchR || 60;
  const list = [];
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !hotDef(b.def) || !isBurning(s, b)) continue;
    const d = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) + 10 * Math.abs((b.z | 0) - z);   // a level is a walk to the stairs
    if (d <= R) list.push([d, b.id, b]);
  }
  list.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (const [, , b] of list) { const st = standSpot(s, col, footprint(s, b)); if (st.i >= 0) return st.i; }
  return -1;
}
/** Dormancy (Kilnfolk, 4.2): beside a fire when one is in reach, else where they stand. */
export function dormantJob(s, col, here = false) {
  const i = here ? -1 : heatSpot(s, col);
  return makeJob('sleep', -1, i >= 0 ? [T.goto(i), { t: 'sleep', g: 0, dorm: 1 }] : [{ t: 'sleep', g: 1, dorm: 1 }], { need: true, bed: -1, dorm: 1 });
}
export const sleepHour = (s, col) => {
  const h = hourOf(s.tick);
  if (col.sched[h] !== SCHED.SLEEP) return false;
  const cut = -lawEffect(s, 'restHours');   // Long shifts: the last hours of the night are working hours
  return !(cut > 0 && col.sched[(h + cut) % 24] !== SCHED.SLEEP);
};
registerToil('sleep', (s, col, job, toil) => {
  if (job.work === 0 && job.bed >= 0) {
    const b = bldById(s, job.bed);
    if (!isBed(b) || myClaim(s, keyBld(b.id), col.id) < 0) return 'lostBed';
    ownBed(s, col, b);
  }
  const sp = S_();
  let rate = Math.floor(((sp.perHour || 13) * FIX * (toil.g ? sp.groundPct || 60 : 100)) / 100);   // per game hour
  if (!toil.g && job.bed >= 0) { if (toil.p === undefined) toil.p = restPct(s, bldById(s, job.bed)); if (toil.p !== 100) rate = Math.floor((rate * toil.p) / 100); }   // v0.11.2: a bedroll, a cot, an end table
  { const lp = traitPct(col, 'need.rest.restore'); if (lp !== 100) rate = Math.floor((rate * lp) / 100); }
  if (toil.dorm) rate = Math.floor((rate * 8) / Math.max(1, ancOf(col, 'dormantH') || 8));   // dormancy: dormantH hours, not 8
  const w = job.work++;
  satisfy(col, 'rest', Math.floor((rate * (w + 1)) / TICKS_PER_HOUR) - Math.floor((rate * w) / TICKS_PER_HOUR));
  const rest = col.need[NEED.rest];
  const u = N_().urgent || {};
  const wake = rest >= NEED_MAX
    || (rest >= (sp.wakeAt || 90) * FIX && !sleepHour(s, col))
    || (needActive('food') && urgent(col, 'food') && rest >= (u.rest || 15) * FIX && !!foodFor(s, col));
  if (!wake) return RUN;
  if (job.work >= TICKS_PER_HOUR && !toil.dorm) { addThought(s, col, toil.g ? 'slept_ground' : 'slept_bed'); if (!toil.g && job.bed >= 0) roomThoughtsAfterSleep(s, col, job.bed); }
  emit(s, 'slept', { colId: col.id, bed: job.bed });
  return NEXT;
});

// ---- Light -----------------------------------------------------------------------------------------------
const litTile = (s, i) => s.rt.light[i] >= 2 && TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]];
/** The nearest lit tile col can reach (ring scan up to seekR tiles), or -1. */
export function nearestLit(s, col) {
  if (!s.rt.light) return -1;
  const c = colTile(col), cx = tx(c), cy = ty(c), R = L_().seekR || 40;
  // the ring of radius r in row order (dy, then dx), as the full square filtered to the ring visited it (PERF2)
  const z = col.z | 0, comp = compOf(s, c, 0);
  if (comp === 0) return -1;
  const ok = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return -1; const i = idx(x, y, z); return litTile(s, i) && compOf(s, i, 0) === comp ? i : -1; };
  for (let r = 0; r <= R; r++) {
    for (let dy = -r; dy <= r; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      if (dy === -r || dy === r) { for (let dx = -r; dx <= r; dx++) { const i = ok(cx + dx, y); if (i >= 0) return i; } }
      else { let i = ok(cx - r, y); if (i >= 0) return i; if (r > 0) { i = ok(cx + r, y); if (i >= 0) return i; } }
    }
  }
  return -1;
}
export function seekLightJob(s, col) {
  const i = nearestLit(s, col);
  if (i < 0) return null;
  return makeJob('seekLight', i, [T.goto(i), { t: 'bask', n: 2 * TICKS_PER_HOUR }], { need: true });
}
registerToil('bask', (s, col, job, toil) => (++job.work >= toil.n || col.need[NEED.light] >= (L_().seekTo || 60) * FIX ? NEXT : RUN));

// ---- Bed rest ----------------------------------------------------------------------------------------------
/** The bed rest job for a hurt colonist who can walk. */
export function bedrestJob(s, col) {
  const b = bedFor(s, col);
  if (!b) return null;
  return { job: makeJob('bedrest', keyBld(b.id), [T.goto(idx(b.x, b.y, b.z | 0)), { t: 'bedrest' }], { need: true, bed: b.id }), claims: [[keyBld(b.id), 0]] };
}
/** Put a (downed) patient who lies on bed b into bed rest (the Care giver's rescue). */
export function startBedrest(s, patient, b) {
  if (patient.job) return false;
  const job = makeJob('bedrest', keyBld(b.id), [{ t: 'bedrest' }], { need: true, bed: b.id });
  if (!beginJob(s, patient, job, [[keyBld(b.id), 0]])) return false;
  ownBed(s, patient, b);
  return true;
}
/**
 * Z3b: ground rest, the bed rest of a colonist who needs it (the Grey Taint, an infected wound, a bad illness) when no
 * bed is free. They lie down on a free floor tile by the hold centre (else where they stand), a doctor tends
 * them there and the infection is held back as in a bed; the taint falls at half the bed rate (health.js). Before
 * this, an infected colonist with no free bed kept working until the infection killed them (v4 soak seed 1: three
 * joiners on day 104, with 6 beds for 15 colonists).
 */
export function groundRestJob(s, col) {
  let goal = -1;
  {
    const [cx, cy, z] = holdCentre(s), R = 6;
    for (let r = 2; r <= R && goal < 0; r++) for (let dy = -r; dy <= r && goal < 0; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !inB(cx + dx, cy + dy)) continue;
      const i = idx(cx + dx, cy + dy, z);
      if (TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]] && s.rt.occ[i] < 0 && !s.col.some((c) => c !== col && !c.hp.dead && c.job && c.job.ground && c.job.toils[0].i === i) && reachableFrom(s, col, i)) { goal = i; break; }
    }
  }
  return makeJob('bedrest', -1, goal >= 0 ? [T.goto(goal), { t: 'bedrest' }] : [{ t: 'bedrest' }], { need: true, bed: -1, ground: 1 });
}
registerToil('bedrest', (s, col, job) => {
  const b = job.ground ? null : bldById(s, job.bed);
  if (!job.ground && (!isBed(b) || myClaim(s, keyBld(b.id), col.id) < 0)) return 'lostBed';
  job.work++;
  // a patient who can walk gets up to eat (and to sleep in the night: the sleep job lies in the
  // same bed) and comes back after (the urgent hook); the downed are fed in bed (Care)
  if (stage2() && !col.hp.down && ((needActive('food') && below(col, 'food', U('food'))) || (needActive('rest') && below(col, 'rest', U('rest'))))) return NEXT;
  return hurt(col) ? RUN : NEXT;
});
const bleeding = (col) => col.hp.wounds.some((w) => w.bleed > 0 && w.tended === 0);
/** Stage 2 bed rest for a walking colonist: the Grey Taint, an infected wound or a serious illness. */
export const needsBed = (col) => (col.hp.taint | 0) > 0 || col.hp.wounds.some((w) => (w.infected | 0) > 0)
  || (!!col.hp.illness && (col.hp.illness.sev | 0) >= 40 * FIX);

// ---- Breaks ------------------------------------------------------------------------------------------------
/** A sulk walk: a random open tile within sulkR of the hold centre, then a wait. */
export function sulkJob(s, col) {
  const [cx, cy] = holdCentre(s), R = N_().sulkR || 8;
  let goal = -1;
  for (let k = 0; k < 12 && goal < 0; k++) {
    const x = cx + Math.floor(rnd(s, 'main') * (2 * R + 1)) - R, y = cy + Math.floor(rnd(s, 'main') * (2 * R + 1)) - R;
    if (!inB(x, y)) continue;
    const i = idx(x, y, col.z | 0);
    if (TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]] && s.rt.occ[i] < 0 && reachableFrom(s, col, i)) goal = i;
  }
  const wait = T.wait((N_().sulkWaitMin || 45) * TICKS_PER_MIN);
  return makeJob('sulk', -1, goal >= 0 ? [T.goto(goal), wait] : [wait], { brk: true });
}
// ---- Fire (Z2b): step out of the flames ----------------------------------------------------------------------------
// A colonist standing on a burning tile (asleep, at a bench, beating the fire from a tile that caught) used to stay
// there and burn: 4 a fire step until dead. In the 300-day soak (seed 1) a drought wildfire of 250 flames on day 298
// took 7 of the 11 dead: the fire emergency walked every hauler into it and nobody stepped out. Now the first burn
// ends what they were doing; they walk to the nearest tile clear of the flames and keep back for an hour. Passing through (a walk whose goal is not alight) is left alone: one burn, and on.
// Drafted colonists stay under the player's orders; the downed cannot move (a rescuer carries them).
const MOVE_TOILS = new Set(['goto', 'carry']);
const FLEE_R = 8;
const FLEE_GAP = 2;   // v0.10.4: tiles kept between them and the nearest flame (one was too few: the fire caught them up)
const flameNear = (s, x, y, z, R) => { for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (inB(x + dx, y + dy) && burning(s, idx(x + dx, y + dy, z))) return true; return false; };
/** The nearest reachable tile out of the fire (ring scan to FLEE_R): best a tile that cannot burn with no flame within FLEE_GAP
 *  of it, then one that could burn, then one with no flame beside it, then any tile not alight; -1 when there is none. */
export function fleeTileOf(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), z = col.z | 0;
  let clear = -1, near = -1, open = -1;
  for (let r = 1; r <= FLEE_R; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (!inB(x, y)) continue;
      const i = idx(x, y, z);
      if (!passTile(s, i) || burning(s, i)) continue;
      const beside = flameNear(s, x, y, z, 1);
      if (beside && open >= 0) continue;
      const far = !beside && !flameNear(s, x, y, z, FLEE_GAP);
      if (!beside && !far && near >= 0) continue;
      if (!reachableFrom(s, col, i)) continue;
      if (far && !canBurn(s, i)) return i;
      if (far && clear < 0) clear = i;
      if (!beside && near < 0) near = i;
      if (open < 0) open = i;
    }
    if (clear >= 0) return clear;
  }
  return near >= 0 ? near : open;
}
export function fleeFlames(s, tile, ids) {
  if (!stage2()) return;
  for (const id of ids) {
    const col = s.col.find((x) => x.id === id);
    if (!col || col.hp.dead || col.hp.down || col.drafted) continue;
    const j = col.job, t0 = j && j.toils && j.toils[j.i];
    // Walking through, or on the way out: one burn, and on. (v0.10.4: whoever had fled was never looked at again, so when the
    // fire reached the tile they waited on they stood there and burned: four at once in a 120-day world.)
    if (t0 && MOVE_TOILS.has(t0.t) && t0.i >= 0 && !burning(s, t0.i)) continue;
    const to = fleeTileOf(s, col);
    if (to < 0) continue;
    if (col.job) endJob(s, col, END.INTERRUPT);
    // a burnt colonist keeps back for an hour (a need job: the fire emergency does not call them back meanwhile)
    beginJob(s, col, makeJob('fleeFire', -1, [T.goto(to), T.wait(TICKS_PER_HOUR)], { need: true }));
  }
}

// ---- Crimes in a break (3.9; Z2b): theft and assault. Justice (colony/justice.js) sets the hook; without it (laws
// off, or justice not installed) the acts still happen as break behaviour, without cases.
let crimeHook = null;
/** colony/justice.js hands over reportCrime(s, kind, offender, o). */
export function setCrimeHook(fn) { crimeHook = fn; }
const crime = (s, kind, col, o) => (crimeHook ? crimeHook(s, kind, col, o) : null);
const ARTIFACT_Q = 5;   // legendary quality: an artifact
/** Theft: a Greedy colonist in a break takes the nearest named item (an artifact, a memorial) to their bedroom. */
export function theftJob(s, col) {
  if (!traitFlag(col, 'thought.greedy') || col.bed === null || col.bed === undefined) return null;
  const bed = bldById(s, col.bed);
  if (!bed || bed.st !== 'done' || (bed.z | 0) !== (col.z | 0)) return null;
  const bi = idx(bed.x, bed.y, bed.z | 0);
  if (!reachableFrom(s, col, bi)) return null;
  const c = colTile(col), cx = tx(c), cy = ty(c), R = PEOPLE.breaks.theftR || 30;
  let best = null, bd = Infinity;
  for (const it of s.items) {
    if (!it || !it.name || it.f || (it.z | 0) !== (col.z | 0)) continue;
    if (Math.max(Math.abs(it.x - bed.x), Math.abs(it.y - bed.y)) <= 2) continue;          // already in a bedroom by theirs
    const d = Math.max(Math.abs(it.x - cx), Math.abs(it.y - cy));
    if (d > R || d >= bd || isReserved(s, keyItem(it.id), col.id)) continue;
    const i = idx(it.x, it.y, it.z | 0);
    if (!reachableFrom(s, col, i)) continue;
    bd = d; best = it;
  }
  if (!best) return null;
  const i = idx(best.x, best.y, best.z | 0);
  return makeJob('theft', keyItem(best.id), [T.reserve(keyItem(best.id), best.n), T.goto(i), T.pickup(best.id, best.n), T.carry(bi, true), T.drop(-1),
    { t: 'stole', what: best.name, art: (best.q | 0) >= ARTIFACT_Q ? 1 : 0 }], { brk: true });
}
registerToil('stole', (s, col, job, toil) => {
  if (col.breakState) col.breakState.stole = 1;
  crime(s, 'theft', col, { what: toil.what, worse: !!toil.art });
  return NEXT;
});
/** Assault: a Quick to anger colonist (temper 2+) in an insult spree or a Tantrum strikes the one they confront. */
const ASSAULT_PARTS = ['torso', 'larm', 'rarm', 'lleg', 'rleg'];
function assault(s, col, o) {
  if (!o || o.hp.dead || o.hp.down || (temperBreak(s, col) | 0) < (PEOPLE.breaks.assaultTemper || 2)) return false;
  const h = hash3(col.id, o.id, s.tick);
  const [lo, hi] = PEOPLE.breaks.assaultDmg || [3, 6];
  damage(s, o, PART[ASSAULT_PARTS[h % ASSAULT_PARTS.length]], 'blunt', lo + ((h >>> 4) % (hi - lo + 1)));
  addOpinion(s, o.id, col.id, -(PEOPLE.breaks.assaultOp || 15));
  crime(s, 'assault', col, { victim: o.id, worse: !!(o.hp.down || o.hp.dead) });
  return true;
}
function breakJob(s, col) {
  const bs = col.breakState, d = def('break', bs.id);
  if (stage2() && !bs.stole) { const j = theftJob(s, col); if (j) return j; }
  if (d && d.job === 'binge' && !bs.ate) { const j = eatJob(s, col, { binge: true }); if (j) return j; }
  const kind = d && d.job;
  const BR = PEOPLE.breaks;
  if (kind === 'hide') { const j = hideJob(s, col); if (j) return j; }
  if (kind === 'tantrum' && (bs.done | 0) < (bs.goal || BR.tantrumHits[1])) { const j = smashJob(s, col); if (j) return j; }
  if (kind === 'darkwander') { const j = darkJob(s, col); if (j) return j; }
  if (kind === 'insult' && (bs.done | 0) < 3) { const j = insultJob(s, col); if (j) return j; }
  if (kind === 'whispered') { const j = edgeJob(s, col); if (j) return j; }
  if (kind === 'catatonic') { const j = catatonicJob(s, col); if (j) return j; }
  if (kind === 'firestarter' && (bs.done | 0) < 3) { const j = fireJob(s, col); if (j) return j; }
  return sulkJob(s, col);
}

// ---- Stage 2 break behaviours ------------------------------------------------------------------------------
const passTile = (s, i) => TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]];
const waitT = () => T.wait((N_().sulkWaitMin || 45) * TICKS_PER_MIN);
/** Hide: their own bed's room (or where they stand), and wait. */
function hideJob(s, col) {
  const b = col.bed !== null ? bldById(s, col.bed) : null;
  if (b && reachableFrom(s, col, idx(b.x, b.y, b.z | 0))) return makeJob('hide', -1, [T.goto(idx(b.x, b.y, b.z | 0)), waitT()], { brk: true });
  return null;
}
/** Things a tantrum can smash within 15 tiles: furniture and benches (not walls, doors, fire rings), nearest first. */
function smashJob(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c);
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || b.def === 'hearth') continue;
    const d0 = structDef(b.def);
    if (!d0 || hasFlag(d0, 'wall') || hasFlag(d0, 'door') || hasFlag(d0, 'floor') || d0.kind === 'zone') continue;
    const d = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy));
    if (d > 15 || d >= bd) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i < 0) continue;
    bd = d; best = { b, st: st.i };
  }
  if (!best) return null;
  return makeJob('tantrum', -1, [T.goto(best.st), { t: 'smash', b: best.b.id, n: 3 * TICKS_PER_MIN }], { brk: true });
}
registerToil('smash', (s, col, job, toil) => {
  if (++job.work < toil.n) return RUN;
  const b = bldById(s, toil.b);
  if (b && b.st === 'done') {
    b.hp -= PEOPLE.breaks.tantrumDmg;
    if (b.hp <= 0) removeBuilding(s, b, true);
  }
  if (col.breakState) col.breakState.done = (col.breakState.done | 0) + 1;
  return NEXT;
});
/** Dark wander: a reachable unlit tile within darkR (ring scan), then a wait there. */
function darkJob(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), R = PEOPLE.breaks.darkR;
  for (let r = 6; r <= R; r += 3) {
    for (let k = 0; k < 8; k++) {
      const a = (rnd(s, 'main') * 8) | 0, x = cx + [r, -r, 0, 0, r, -r, r, -r][a], y = cy + [0, 0, r, -r, r, r, -r, -r][a];
      if (!inB(x, y)) continue;
      const i = idx(x, y, col.z | 0);
      if (s.rt.light[i] === 0 && passTile(s, i) && s.rt.occ[i] < 0 && reachableFrom(s, col, i)) return makeJob('darkwander', -1, [T.goto(i), waitT()], { brk: true });
    }
  }
  return null;
}
/** Insult spree: walk up to another able colonist and say something cruel. */
function insultJob(s, col) {
  const others = s.col.filter((o) => o !== col && !o.hp.dead && !o.hp.down && reachableFrom(s, col, colTile(o)));
  if (!others.length) return null;
  const o = others[Math.floor(rnd(s, 'main') * others.length)];
  return makeJob('insult', -1, [T.goto(colTile(o), true), { t: 'insult', c: o.id }], { brk: true });
}
registerToil('insult', (s, col, job, toil) => {
  const o = s.col.find((x) => x.id === toil.c);
  if (o && !o.hp.dead) {
    const [lo, hi] = PEOPLE.breaks.insultOp;
    addOpinion(s, o.id, col.id, -(lo + Math.floor(rnd(s, 'main') * (hi - lo + 1))));
    addThought(s, o, 'insulted');
    if (stage2() && cheb(tx(colTile(col)), ty(colTile(col)), tx(colTile(o)), ty(colTile(o))) <= 1 && (col.z | 0) === (o.z | 0)) assault(s, col, o);
  }
  if (col.breakState) col.breakState.done = (col.breakState.done | 0) + 1;
  return NEXT;
});
/** Hollow-whispered: toward the nearest reachable map-edge tile. */
function edgeJob(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c);
  const cands = [[0, cy], [W - 1, cy], [cx, 0], [cx, H - 1]].sort((a, b) => Math.abs(a[0] - cx) + Math.abs(a[1] - cy) - (Math.abs(b[0] - cx) + Math.abs(b[1] - cy)));
  for (const [x0, y0] of cands) {
    for (let d = 0; d < 20; d++) for (const sg of [1, -1]) {
      const x = x0 === 0 || x0 === W - 1 ? x0 : Math.max(0, Math.min(W - 1, x0 + sg * d)), y = y0 === 0 || y0 === H - 1 ? y0 : Math.max(0, Math.min(H - 1, y0 + sg * d));
      const i = idx(x, y, col.z | 0);
      if (passTile(s, i) && reachableFrom(s, col, i)) return makeJob('whispered', -1, [T.goto(i), { t: 'whispered' }], { brk: true });
    }
  }
  return null;
}
registerToil('whispered', (s, col) => {
  col.hp.taint = Math.min(100 * FIX, (col.hp.taint | 0) + PEOPLE.breaks.whisperTaint * FIX);
  if (col.breakState) col.breakState.until = s.tick;   // the Edge has had its say: the break ends
  return NEXT;
});
/** Catatonic: lie in their bed (or where they are). */
function catatonicJob(s, col) {
  const b = bedFor(s, col);
  const lie = { t: 'wait', n: 4 * TICKS_PER_HOUR };
  if (b) return { job: makeJob('catatonic', keyBld(b.id), [T.goto(idx(b.x, b.y, b.z | 0)), lie], { brk: true, bed: b.id }), claims: [[keyBld(b.id), 0]] };
  return makeJob('catatonic', -1, [lie], { brk: true });
}
/** Firestarter: a flammable tile within firestarterR, then set it alight. */
function fireJob(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), R = PEOPLE.breaks.firestarterR;
  for (let r = 2; r <= R; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (!inB(x, y)) continue;
      const i = idx(x, y, col.z | 0);
      if (!canBurn(s, i)) continue;
      const stand = [i - 1, i + 1, i - W, i + W].find((j) => j >= 0 && j < W * H && passTile(s, j) && s.rt.occ[j] < 0 && reachableFrom(s, col, j));
      if (stand === undefined) continue;
      return makeJob('firestarter', -1, [T.goto(stand), { t: 'setFire', i }], { brk: true });
    }
  }
  return null;
}
registerToil('setFire', (s, col, job, toil) => {
  if (!traitFlag(col, 'mood.firekeeper')) ignite(s, toil.i, 60);
  if (col.breakState) col.breakState.done = (col.breakState.done | 0) + 1;
  return NEXT;
});

// ---- Warmth (Stage 2) ----------------------------------------------------------------------------------------
/** The nearest reachable tile at seekTemp or warmer (ring scan up to seekR), or -1. */
/** The temperature a cold colonist looks for: seekTemp (14 C), moved with the people's comfort band (4.2). */
export const seekTempOf = (col) => PEOPLE.warmth.seekTemp + (warmBelow(col) - PEOPLE.warmth.below);
// v0.9.4 W9-SHIP (performance): in a cold, unsheltered hold most warmth scans find nothing, and each read up to 81 x 81
// tiles (about 1 ms a tick at 200 people in Deepcold). A block of WARM_BLOCK x WARM_BLOCK tiles remembers when no tile
// of its colonists' component within seekR of any tile of the block is warm enough (a scan of the block grown by seekR,
// ignoring who stands where): every scan from that block then fails, so it is skipped. The memo lives for one set of
// temperatures and one region graph (both caches are replaced, never mutated, when they change: temperature.js
// temperaturePass, regions.js), and for one outdoor temperature and seek temperature. It changes speed, never results,
// so a reload (an empty memo) plays on to the same hash.
const WARM_BLOCK = 8;
const warmMemo = new WeakMap();   // rt.heat -> { g: rt.regionGraph, m: Map(key -> 1 provably cold | 0 not provable) }
let WARM_MEMO = true;
/** Benches and tests: turn the memo off (false) or on (true). */
export function setWarmMemo(on) { WARM_MEMO = on !== false; }
function provablyCold(s, z, comp, T, out, cx, cy) {
  const heat = s.rt.heat;
  if (!WARM_MEMO || !heat || typeof heat !== 'object') return false;
  const g = s.rt.regionGraph;
  let e = warmMemo.get(heat);
  if (!e || e.g !== g) { e = { g, m: new Map() }; warmMemo.set(heat, e); }
  const bx = Math.floor(cx / WARM_BLOCK), by = Math.floor(cy / WARM_BLOCK), key = `${z},${bx},${by},${comp},${T},${out}`;
  let v = e.m.get(key);
  if (v === undefined) {
    v = 1;
    const R = PEOPLE.warmth.seekR, x0 = Math.max(0, bx * WARM_BLOCK - R), x1 = Math.min(W - 1, bx * WARM_BLOCK + WARM_BLOCK - 1 + R);
    const y0 = Math.max(0, by * WARM_BLOCK - R), y1 = Math.min(H - 1, by * WARM_BLOCK + WARM_BLOCK - 1 + R);
    scan: for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = idx(x, y, z); if (compOf(s, i, 0) === comp && tempAt(s, i, out) >= T) { v = 0; break scan; } }
    e.m.set(key, v);
  }
  return v === 1;
}
export function nearestWarm(s, col, T = seekTempOf(col)) {
  const Wm = PEOPLE.warmth, c = colTile(col), cx = tx(c), cy = ty(c);
  // the ring of radius r in row order (dy, then dx), as the full square filtered to the ring visited it; the
  // component test (cheap) before the temperature (PERF2: the same tile is found)
  const z = col.z | 0, comp = compOf(s, c, 0);
  if (comp === 0) return -1;
  const out = outdoorTemp(s.tick, s);   // v0.9.2: once per scan, not per tile (the scan reads up to 81 x 81 tiles)
  if (provablyCold(s, z, comp, T, out, cx, cy)) return -1;   // v0.9.4: nothing warm within reach of this block
  const ok = (x, y) => { if (!inB(x, y)) return -1; const i = idx(x, y, z); return passTile(s, i) && s.rt.occ[i] < 0 && compOf(s, i, 0) === comp && tempAt(s, i, out) >= T ? i : -1; };
  for (let r = 0; r <= Wm.seekR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= H) continue;
      if (dy === -r || dy === r) { for (let dx = -r; dx <= r; dx++) { const i = ok(cx + dx, y); if (i >= 0) return i; } }
      else { let i = ok(cx - r, y); if (i >= 0) return i; if (r > 0) { i = ok(cx + r, y); if (i >= 0) return i; } }
    }
  }
  return -1;
}
/**
 * Where a cold colonist goes: a warm tile (v0.9 HEAT: or a heated room out of the ring); else, standing in the cold, the
 * nearest place that at least stops it (a small room with one fire in a frost: 10 to 13 C), where they stay longer.
 */
function warmPlace(s, col) {
  let i = nearestWarm(s, col);
  if (i < 0 && heat2On()) i = nearestWarmRoom(s, col);
  if (i >= 0) return { i, h: 2 };
  const T = warmBelow(col);
  return tempAt(s, colTile(col)) < T && (i = nearestWarm(s, col, T)) >= 0 ? { i, h: 8 } : null;
}
export function seekWarmthJob(s, col) {
  const p = warmPlace(s, col);
  return p && makeJob('seekWarmth', p.i, [T.goto(p.i), { t: 'warm', n: p.h * TICKS_PER_HOUR }], { need: true });
}
registerToil('warm', (s, col, job, toil) => {
  if (++job.work < toil.n && col.need[NEED.warmth] < PEOPLE.warmth.seekTo * FIX) return RUN;
  addThought(s, col, 'warmed_up');
  return NEXT;
});

// ---- A people's own need (sky, damp, heat; 4.2) ----------------------------------------------------------------
/** The nearest reachable free tile with a source of extra need `id` (ring scan on their level, then on the ground), or -1. */
export function nearestSource(s, col, id) {
  if (id === 'heat') return heatSpot(s, col);
  const c = colTile(col), cx = tx(c), cy = ty(c), comp = compOf(s, c, 0), R = PEOPLE.xneed.seekR;
  if (comp === 0) return -1;
  for (const z of new Set([col.z | 0, zS])) for (let r = 0; r <= R; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += dy === -r || dy === r ? 1 : 2 * r) {
    if (!inB(cx + dx, cy + dy)) continue;
    const i = idx(cx + dx, cy + dy, z);
    if (passTile(s, i) && (i === c || s.rt.occ[i] < 0) && sourceAt(s, i, id) && compOf(s, i, 0) === comp) return i;
  }
  return -1;
}
export function seekNeedJob(s, col, below) {
  if (!p2Of(col)) return null;
  const X = PEOPLE.xneed;
  for (const id of extraNeeds(col)) {
    const v = xneedOf(col, id);
    if (v === null || v >= below * FIX) continue;
    const i = nearestSource(s, col, id);
    if (i >= 0) return makeJob('seekNeed', -1, [T.goto(i), { t: 'refill', id, n: X.maxH * TICKS_PER_HOUR }], { need: true, k: id });
  }
  return null;
}
registerToil('refill', (s, col, job, toil) => (++job.work >= toil.n || xneedOf(col, toil.id) >= PEOPLE.xneed.seekTo * FIX || !sourceOf(s, col, toil.id) ? NEXT : RUN));

// ---- The hooks ------------------------------------------------------------------------------------------------
const U = (id) => ((N_().urgent || {})[id] | 0);
export function forcedHook(s, col) {
  if (col.hp.dead || col.hp.down) return HOLD;
  if (col.breakState) {
    // STARVE (people/forage.js): on a hold with the starter aid, one starving in a break still eats (below the
    // urgent food line): a band whose mood has sunk into back-to-back breaks does not starve beside full stores
    if (s.colony.aid && s.colony.aid.v >= 1 && needActive('food') && below(col, 'food', U('food')) && col.breakState.id !== 'binge') { const j = eatJob(s, col); if (j) return j; }
    return breakJob(s, col);
  }
  if (needActive('rest') && col.need[NEED.rest] === 0) return sleepJob(s, col, { collapse: true });
  return null;
}
export function urgentHook(s, col) {
  if (needActive('food') && below(col, 'food', U('food'))) { const j = eatJob(s, col); if (j) return j; }
  if (needActive('rest') && below(col, 'rest', U('rest'))) return sleepJob(s, col);
  if (needActive('light') && below(col, 'light', U('light')) && s.rt.light && s.rt.light[colTile(col)] < 2) { const j = seekLightJob(s, col); if (j) return j; }
  if (bleeding(col)) { const j = bedrestJob(s, col); if (j) return j; }
  // Stage 2: the tainted, the infected and the badly ill rest in bed too (taint falls only in bed,
  // infection is held back by bed rest; X 2.7: before this nothing sent them, and the Grey Taint
  // turned most colonists hit by a horde)
  // Not for a plain untended cut: a walking colonist with a scratch keeps working (and rescuing) and
  // is tended where they stand; X 2.7 soak: sending every scratched survivor to bed after a beast
  // fight left the downed to bleed out with nobody up to carry them.
  if (stage2() && needsBed(col) && !col.drafted) { const j = bedrestJob(s, col); return j || groundRestJob(s, col); }
  if (needActive('warmth') && below(col, 'warmth', PEOPLE.warmth.seekBelow) && tempAt(s, colTile(col)) < seekTempOf(col)) {
    const j = seekWarmthJob(s, col); if (j) return j;
    if (heat2On()) { const d = dressWarmJob(s, col); if (d) return d; }   // v0.9 HEAT: no warm place: put on warmer clothes
  }
  return null;
}
export function scheduleHook(s, col) {
  if (needActive('rest') && sleepHour(s, col) && below(col, 'rest', (N_().schedule || {}).rest || 90)) return sleepJob(s, col);
  if (stage2() && s.colony.ember && s.colony.ember.colId === col.id && col.sched[hourOf(s.tick)] !== SCHED.JOY) { const j = emberJob(s, col); if (j) return j; }
  if (!sleepHour(s, col)) { const j = seekNeedJob(s, col, PEOPLE.xneed.seekBelow); if (j) return j; }
  if (needActive('joy') && wantsJoy(s, col)) { const j = joyJob(s, col); if (j) return j; }
  return null;
}
export function fallbackHook(s, col) {
  const fb = N_().fallback || 60;
  if (needActive('food') && below(col, 'food', fb)) { const j = eatJob(s, col); if (j) return j; }
  if (needActive('joy') && lowJoy(col)) { const j = joyJob(s, col); if (j) return j; }
  if (needActive('light') && below(col, 'light', fb) && s.rt.light && s.rt.light[colTile(col)] === 0) { const j = seekLightJob(s, col); if (j) return j; }
  return seekNeedJob(s, col, PEOPLE.xneed.idleBelow);
}
/** Stop work when an urgent need has a job waiting (never cuts need or break jobs short). */
export function interruptHook(s, col) {
  if (col.breakState || col.hp.down || isNeedJob(col.job)) return false;
  if (col.job && col.job.type === 'order') return false;
  return !!urgentHook(s, col);
}

/** Register (on) or clear (off) the think hooks. */
export function installNeedJobs(on = true) {
  if (!on) { clearThinkHooks(); return; }
  setThinkHooks({ forced: forcedHook, urgent: urgentHook, schedule: scheduleHook, fallback: fallbackHook, interrupt: interruptHook });
}

// ---- v0.9 HEAT (seekWarmth: the nearest warm room, warm clothes; coldPeople) -------------------------------------
// HEAT2 only. When the ring scan (nearestWarm, seekR tiles) finds no warm tile, a cold colonist walks to the nearest
// room at their seek temperature in their walk component, however far: the warm rooms are listed once per set of room
// temperatures (rt.roomTemp is replaced, never mutated, when temperatures change), the closest few by their bounds are
// tried, and the free tile nearest the colonist in the first that has one is the goal. With no warm place at all a
// freezing colonist dresses (work/outfit.js dressJob, which weighs warmth with armour) at most once in WARM_DRESS ticks.
const WARM_ROOMS_TRY = 8, WARM_DRESS = 2 * TICKS_PER_HOUR;
const warmRoomMemo = new WeakMap();   // rt.roomTemp -> Map(T -> [room ids at T or warmer])
function warmRoomIds(s, T) {
  const rt = s.rt.roomTemp, rooms = s.rt.rooms;
  if (!rt || !rooms) return [];
  let e = warmRoomMemo.get(rt);
  if (!e) { e = new Map(); warmRoomMemo.set(rt, e); }
  let list = e.get(T);
  if (!list) {
    list = [];
    for (let id = 1; id < rooms.length && id < rt.length; id++) if (rooms[id] && rt[id] !== null && rt[id] !== undefined && rt[id] >= T) list.push(id);
    e.set(T, list);
  }
  return list;
}
/** HEAT2: a free tile in the nearest room at the colonist's seek temperature in their component, or -1. */
export function nearestWarmRoom(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), z = col.z | 0, comp = compOf(s, c, 0);
  if (comp === 0) return -1;
  const ids = warmRoomIds(s, seekTempOf(col));
  if (!ids.length) return -1;
  const dist = (r) => Math.max(Math.max(r.x0 - cx, 0, cx - r.x1), Math.max(r.y0 - cy, 0, cy - r.y1)) + Math.abs((r.z | 0) - z) * 8;
  const near = ids.map((id) => [dist(s.rt.rooms[id]), id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, WARM_ROOMS_TRY);
  const room = s.rt.room;
  for (const [, id] of near) {
    const r = s.rt.rooms[id], rz = r.z | 0;
    let best = -1, bd = Infinity;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const i = idx(x, y, rz);
      if (room[i] !== id || !passTile(s, i) || s.rt.occ[i] >= 0 || compOf(s, i, 0) !== comp) continue;
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
/** HEAT2: a dressing job now (warmer clothes), at most once in WARM_DRESS ticks; null when nothing better is at hand. */
export function dressWarmJob(s, col) {
  const g = col.gear || (col.gear = { slots: {}, outfit: null });
  if ((g.wc | 0) > s.tick) return null;
  g.wc = s.tick + WARM_DRESS;
  const chk = g.chk;
  g.chk = 0;
  const j = dressJob(s, col);
  if (!j) g.chk = chk;
  return j;
}
/**
 * UI read: who is cold and why. [{ id, temp, warmth (0-100), insul (clothes points), room (room id or 0), reason }],
 * reasons: 'seeking' (on the way to warmth), 'noWarmPlace' (nothing warm they can reach: build a fire in a closed room),
 * 'working' (cold, not yet low: they work on), 'drafted', 'down', 'warming' (warm now, warmth coming back), in id order.
 */
export function coldPeople(s) {
  const out = [];
  for (const col of s.col) {
    if (!col || !col.hp || col.hp.dead) continue;
    const i = colTile(col), t = tempAt(s, i), w = Math.floor(col.need[NEED.warmth] / FIX), low = w < PEOPLE.warmth.seekBelow;
    if (t >= warmBelow(col) && !low) continue;
    let reason;
    if (col.job && col.job.type === 'seekWarmth') reason = 'seeking';
    else if (col.hp.down) reason = 'down';
    else if (col.drafted) reason = 'drafted';
    else if (t >= seekTempOf(col)) reason = 'warming';
    else if (!low) reason = 'working';
    else reason = warmPlace(s, col) ? 'seeking' : 'noWarmPlace';
    out.push({ id: col.id, temp: t, warmth: w, insul: insulation(col), room: s.rt.room[i] | 0, reason });
  }
  return out;
}
