// Joy (doc 4.4, 5.2; owner F; Stage 2). Joy falls 30 a day (needs.js); these jobs restore it.
//
//   A colonist goes for joy in their Joy hours (schedule) while Joy < PEOPLE.joy.until, or any time
//   it drops under seekBelow. The activity is picked from what the hold offers, in a fixed order,
//   with a hash of (colonist, day, hour) for variety:
//     drink    an ale, mead or wine from the stores (the item's food.joy x 4 points, its nutrition too)
//     shrine   pray at a shrine or temple (Devout: twice the joy)
//     games    a dice board or a tavern
//     spar     soldiers train at a training yard (Melee XP as well)
//     hearth   sit within PEOPLE.joy.hearthR of the nearest lit fire (a Great fire, campfire, brazier or fireplace);
//              with no lit fire, wander about the hold centre instead (kind 'wander', the wander rate, no thought):
//              always there, the fallback (v0.6.2: there is no Hearth)
//     listen   (T.3, only in a hold with a tavern record) go and hear the performers at an open tavern location;
//              the hour's performance (perform.js) gives the thought, the toil the games rate of joy
//   An activity job is [goto spot, joy(kind, up to maxH hours)]; the joy toil adds the kind's points per
//   game hour as exact integers per tick and ends when Joy reaches `until`. Chats (social.js) happen
//   between colonists who are both at joy or eating within 3 tiles.
// Jobs carry need: true, so the interrupt hook leaves them alone; they are plain saved data.

import { FIX, SCHED } from '../core/schema.js';
import { idx, tx, ty, inB, TER_PASSABLE, TER_WATER } from '../core/grid.js';
import { TICKS_PER_HOUR, hourOf, dayOf } from '../core/time.js';
import { bldById } from '../core/state.js';
import { emit } from '../core/events.js';
import { RUN, NEXT, T, makeJob, registerToil, keyItem, isReserved, keyBld } from '../work/jobs.js';
import { candidates as itemCandidates, freeCount } from '../work/items.js';
import { colTile } from '../work/reserve.js';
import { reachableFrom, standSpot } from '../work/windex.js';
import { footprint } from '../work/construct.js';
import { def, traitFlag, PEOPLE, stage2 } from './defs.js';
import { structDef } from '../core/content.js';
import { NEED, NEED_MAX, satisfy, warmBelow } from './needs.js';
import { awardXp } from './skills.js';
import { addThought } from './mood.js';
import { hash3 } from './peoplerec.js';
import { listenLocs } from './perform.js';
import { roomTiles } from '../world/rooms.js';
import { tempAt } from '../world/terrain.js';
import { isBurning } from '../world/fuel.js';
import { holdCentre } from '../colony/centre.js';

const J = PEOPLE.joy;
/** City C2.4 (EMBERCROWN-CITY.md 3.3 #5): at s.rules >= 2 the joy toil adds its exact integer gain every 4 ticks. */
export const JOY_STRIDE = 4;
export const JOY_KINDS = Object.freeze(['drink', 'shrine', 'games', 'spar', 'hearth']);
const JOY_THOUGHT = Object.freeze({ shrine: 'prayed', games: 'played_games', spar: 'sparred', hearth: 'by_the_hearth' });
const BLD_KINDS = Object.freeze({ shrine: ['shrine', 'temple', 'lanternshrine', 'prayermat', 'altar_hearth', 'altar_delving', 'altar_green', 'altar_tide', 'altar_stones', 'altar_grey', 'altar_road'], games: ['dicetable', 'tavern'], spar: ['trainingyard', 'arena'] });
/** v0.11.2: joy an hour at this building: the kind's own, and what its row adds (`need.joy.<kind>` points, `need.joy.rate` percent). */
function joyAt(col, kind, d) {
  let v = joyPerHour(col, kind), pct = 100;
  for (const m of (d && d.mods) || []) { if (m.key === 'need.joy.rate') pct += m.value; else if (m.op === 'add' && m.key.startsWith('need.joy.')) v += m.value; }
  return Math.floor((v * pct) / 100);
}

/** Joy points an hour of `kind` gives this colonist. */
export function joyPerHour(col, kind) {
  const base = J[kind] | 0;
  if (kind === 'listen') return J.games | 0;   // T.3: listening at a tavern's performance takes the games rate
  return kind === 'shrine' && traitFlag(col, 'mood.devout') ? Math.floor((base * J.devoutPct) / 100) : base;
}
export const wantsJoy = (s, col) => col.need[NEED.joy] < J.until * FIX && col.sched[hourOf(s.tick)] === SCHED.JOY;
export const lowJoy = (col) => col.need[NEED.joy] < J.seekBelow * FIX;

/** The nearest finished building of the given defs the colonist can stand by: { b, stand } or null. */
function nearestBld(s, col, defs) {
  const c = colTile(col), cx = tx(c), cy = ty(c);
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !defs.includes(b.def)) continue;
    const d = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy));
    if (d >= bd || d > 60) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i < 0) continue;
    bd = d; best = { b, stand: st.i };
  }
  return best;
}
const FIRE_DEFS = Object.freeze(['hearth', 'campfire', 'brazier', 'hearthfire']);
/** The nearest lit fire within 60 tiles on the colonist's level (a Great fire, campfire, brazier or fireplace), or null. */
function nearestFire(s, col) {
  const c = colTile(col), cx = tx(c), cy = ty(c), z = col.z | 0;
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !FIRE_DEFS.includes(b.def)) continue;
    const d = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy));
    if (d >= bd || d > 60 || !isBurning(s, b)) continue;
    bd = d; best = b;
  }
  return best;
}
/** A free tile within hearthR of the nearest lit fire (hash-picked for spread), or -1. Joy kind 'hearth': by the fire. */
function hearthSpot(s, col, centre = false) {
  const hb = centre ? null : nearestFire(s, col);
  if (!hb && !centre) return -1;
  const big = hb && hb.def === 'hearth' ? 1 : 0, [ccx, ccy, ccz] = holdCentre(s);
  const R = J.hearthR, cx = hb ? hb.x + big : ccx, cy = hb ? hb.y + big : ccy, z = hb ? hb.z | 0 : ccz;
  for (let k = 0; k < 16; k++) {
    const r = hash3(col.id, s.tick, k);
    const x = cx + (r % (2 * R + 1)) - R, y = cy + ((r >>> 8) % (2 * R + 1)) - R;
    if (!inB(x, y)) continue;
    const i = idx(x, y, z);
    if (TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]] && s.rt.occ[i] < 0 && reachableFrom(s, col, i)) return i;
  }
  return -1;
}
/** Where someone with nothing to do strolls to: by the nearest lit fire, else about the hold centre; -1 to stay put (half the
 *  time, with enemies about, or when it is colder there than where they stand and too cold for them). */
export function idleSpot(s, col) {
  if (s.foes.length || hash3(col.id, s.tick, 0x1d1e) % 2) return -1;
  const a = hearthSpot(s, col), i = a >= 0 ? a : hearthSpot(s, col, true);
  if (i < 0) return -1;
  const t = tempAt(s, i);
  return t >= warmBelow(col) || t >= tempAt(s, colTile(col)) ? i : -1;
}
/** A drink in the stores the colonist can reach: the stack, or null. */
function drinkFor(s, col) {
  const cs = itemCandidates(s, { cat: 'drink', holder: col.id, minN: 1 }, colTile(col), (i) => reachableFrom(s, col, i));
  for (const it of cs) { const d = def('item', it.k); if (d && d.food && d.food.kind === 'drink') return it; }
  return null;
}

/**
 * T.3 (docs/TAVERN.md 2.4): a free tile in the room of an open tavern location with a performer posted (perform.js
 * listenLocs), hash-picked, or -1. Only a hold with a tavern record has any, so other holds keep their picks.
 */
function listenSpot(s, col) {
  const locs = listenLocs(s);
  if (!locs.length) return -1;
  const loc = locs[hash3(col.id, dayOf(s.tick), 0x715) % locs.length];
  const tiles = roomTiles(s, s.rt.room[loc.at]);
  for (let k = 0; tiles.length && k < 12; k++) {
    const i = tiles[hash3(col.id, s.tick, 0x7150 + k) % tiles.length];
    if (TER_PASSABLE[s.L.terrain[i]] === 1 && !TER_WATER[s.L.terrain[i]] && s.rt.occ[i] < 0 && reachableFrom(s, col, i)) return i;
  }
  return -1;
}

/** The joy job for a colonist now, or null (nothing reachable, not even a fire). */
export function joyJob(s, col) {
  const maxN = J.maxH * TICKS_PER_HOUR;
  const avail = [];
  for (const kind of JOY_KINDS) {
    if (kind === 'drink') { const it = drinkFor(s, col); if (it && freeCount(s, it.id, col.id) > 0) avail.push({ kind, it }); continue; }
    if (kind === 'spar' && !col.soldier) continue;
    if (kind === 'hearth') {
      const i = hearthSpot(s, col);
      if (i >= 0) avail.push({ kind, i });
      else { const j = hearthSpot(s, col, true); if (j >= 0) avail.push({ kind: 'wander', i: j }); }
      continue;
    }
    const nb = nearestBld(s, col, BLD_KINDS[kind]);
    if (nb && !isReserved(s, keyBld(nb.b.id), col.id)) avail.push({ kind, i: nb.stand, b: nb.b.id, r: joyAt(col, kind, structDef(nb.b.def)) });
  }
  if (s.colony && s.colony.tav) { const i = listenSpot(s, col); if (i >= 0) avail.push({ kind: 'listen', i }); }
  if (!avail.length) return null;
  const pick = avail[hash3(col.id, dayOf(s.tick), hourOf(s.tick)) % avail.length];
  if (pick.kind === 'drink') {
    const it = pick.it;
    const toils = [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, 1), { t: 'drink', n: 10 * 10 }];
    return { job: makeJob('joy', keyItem(it.id), toils, { need: true, joy: 'drink' }), claims: [[keyItem(it.id), 1]] };
  }
  const toils = [T.goto(pick.i), pick.r === undefined ? { t: 'joy', kind: pick.kind, n: maxN } : { t: 'joy', kind: pick.kind, n: maxN, r: pick.r }];
  return makeJob('joy', pick.b !== undefined ? keyBld(pick.b) : -1, toils, { need: true, joy: pick.kind });
}

/** v0.11.2: one who carries a bow shoots at the butts; the rest spar. */
function archer(col) { const w = col.gear && col.gear.slots ? col.gear.slots.weapon : null, d = w ? def('item', typeof w === 'object' ? w.k : w) : null; return !!d && !!d.weapon && d.weapon.reach >= 30; }
registerToil('joy', (s, col, job, toil) => {
  const rate = (toil.r === undefined ? joyPerHour(col, toil.kind) : toil.r) * FIX;
  const w = job.work++;
  if ((s.rules | 0) >= 2) {   // C2.4 (3.3 #5): at rules 2 the gain lands every JOY_STRIDE ticks (and on the last), same sum
    const e = w + 1, k = JOY_STRIDE;
    if (e % k === 0 || e >= toil.n) { const f = e % k === 0 ? e - k : e - (e % k); satisfy(col, 'joy', Math.floor((rate * e) / TICKS_PER_HOUR) - Math.floor((rate * f) / TICKS_PER_HOUR)); }
  } else satisfy(col, 'joy', Math.floor((rate * (w + 1)) / TICKS_PER_HOUR) - Math.floor((rate * w) / TICKS_PER_HOUR));
  if (toil.kind === 'spar' && w % 10 === 0) awardXp(s, col, archer(col) ? 'archery' : 'melee', 10);
  if (job.work < toil.n && col.need[NEED.joy] < NEED_MAX) return RUN;
  if (job.work >= TICKS_PER_HOUR / 2 && JOY_THOUGHT[toil.kind]) addThought(s, col, JOY_THOUGHT[toil.kind]);
  return NEXT;
});
/** v0.12.3: is anyone else of the hold within COMPANY_R tiles? */
const COMPANY_R = 5;
const companyNear = (s, col) => s.col.some((o) => o !== col && !o.hp.dead && (o.z | 0) === (col.z | 0) && Math.max(Math.abs(o.x - col.x), Math.abs(o.y - col.y)) <= COMPANY_R * 32);
registerToil('drink', (s, col, job, toil) => {
  if (++job.work < toil.n) return RUN;
  const b = job.carry;
  if (!b || !b.n) return 'noDrink';
  const d = def('item', b.k), f = d && d.food;
  if (f) { satisfy(col, 'joy', ((f.joy | 0) * 4) * FIX * b.n); satisfy(col, 'food', (f.nutr | 0) * FIX * b.n); addThought(s, col, 'drank'); if (stage2() && !traitFlag(col, 'mood.loner') && !companyNear(s, col)) addThought(s, col, 'drank_alone'); }
  job.carry = null;
  emit(s, 'ate', { colId: col.id, k: b.k });
  return NEXT;
});
