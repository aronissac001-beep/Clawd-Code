// The toil runner (doc 5.3; owner E). Runs in the 'jobs' tick slot: for every colonist with a
// job, in s.col order, it runs the current toil's handler; instant toils (reserve, pickup, drop,
// an arrived goto) chain within the same tick up to WORK.maxToilSteps. A handler returns RUN, NEXT
// or a failure reason; a failure and the end of the list both go through endJob (reserve.js).
//
// Toil state lives in the saved job (job.i, job.work, job.ts), so a save mid-toil continues
// identically. Handlers are registered by name (jobs.registerToil) so specialisations and perks
// can add toils (8.1, 8.2) without touching this file.
//
// Movement goes through the Mover hook (jobs.setMover). B's pathing and movement provide the real
// one; until then `straightMover` + `stubMovementSystem` (Stage 0 stubs, straight 8-connected
// lines that ignore walls, one tile per tick) let jobs run in tests and the stub world.

import { idx, tx, ty, tz, cheb, ctrW, TER_PASSABLE } from '../core/grid.js';
import { newPath } from '../core/schema.js';
import { bldById } from '../core/state.js';
import {
  WORK, RUN, NEXT, END, registerToil, toilHandler, effectOf, getMover, workHooks, markUnreachable,
  keyItem, keyBld, myClaim,
} from './jobs.js';
import { getItem, take, put, addCarry, carried, drop } from './items.js';
import { claim, release, endJob, colTile } from './reserve.js';
import { cityMod } from '../city/citytype.js';
import { BILL_HOOKS } from './bills.js';
import { powerNets, benchPower } from '../world/power.js';
import { pipeWorkPct } from '../world/pipes.js';   // v0.10.2 PIPE

const atGoal = (col, goal, adj) => {
  const i = colTile(col);
  return adj ? tz(i) === tz(goal) && cheb(tx(i), ty(i), tx(goal), ty(goal)) <= 1 : i === goal;
};
const moverOf = () => getMover() || straightMover;

// ---- Core toils -----------------------------------------------------------------------------
/** A goal nobody can stand on (a rack, a granary: storage buildings that block) is reached from next to it. */
const blockedGoal = (s, i) => !!s.rt.walkCost && s.rt.walkCost[i] === 0 && s.rt.occ[i] >= 0;
function gotoToil(s, col, job, toil) {
  const adj = !!toil.adj || blockedGoal(s, toil.i), m = moverOf();
  if (atGoal(col, toil.i, adj)) { if (col.path) m.stop(s, col); return NEXT; }
  const st = m.status(s, col, toil.i, adj);
  if (st === 'pending' || st === 'moving') return RUN;
  if (st === 'failed') { markUnreachable(s, col, job.target); return END.UNREACHABLE; }
  const ts = job.ts || (job.ts = { r: 0 });
  if (ts.r >= WORK.gotoRetries) return 'stuck';
  ts.r++;
  if (!m.request(s, col, toil.i, adj)) { markUnreachable(s, col, job.target); return END.UNREACHABLE; }
  return RUN;
}
registerToil('goto', gotoToil);
registerToil('carry', (s, col, job, toil) => (carried(col) ? gotoToil(s, col, job, toil) : 'notCarrying'));

registerToil('reserve', (s, col, job, toil) => (claim(s, col, toil.key, toil.n || 0) ? NEXT : 'reserved'));

registerToil('pickup', (s, col, job, toil) => {
  const it = getItem(s, toil.id);
  if (!it) return END.TARGET_GONE;
  const ci = colTile(col), x = tx(ci), y = ty(ci);
  if ((it.z | 0) !== tz(ci)) return 'notThere';
  if ((it.x !== x || it.y !== y) && !(blockedGoal(s, idx(it.x, it.y, it.z | 0)) && cheb(x, y, it.x, it.y) <= 1)) return 'notThere';
  // Release our claim first: the stack may vanish when we empty it, and its id may be reused.
  release(s, col, keyItem(toil.id));
  const b = take(s, toil.id, toil.n, col.id);
  if (!b) return 'nothingToTake';
  if (!addCarry(col, b)) { put(s, b, it.x, it.y, { z: it.z | 0 }); return 'carryMismatch'; }
  return NEXT;
});

registerToil('drop', (s, col, job, toil) => {
  if (!carried(col)) return NEXT;
  const ci = colTile(col);
  let x = tx(ci), y = ty(ci);
  if (toil.i >= 0) {
    if (tz(toil.i) !== tz(ci) || cheb(x, y, tx(toil.i), ty(toil.i)) > 1) return 'notThere';
    x = tx(toil.i); y = ty(toil.i);
  }
  drop(s, col, x, y, tz(ci));
  return carried(col) ? 'noRoom' : NEXT;
});

// ---- City type work bonuses (EMBERCROWN-CITY.md 6.2, C5.3a) -------------------------------------------------
/** The cityMod key that speeds work of each skill: a Deephall mines, an Anvilseat works metal +15 %. */
export const CITY_WORK_MODS = Object.freeze({ mining: 'minePct', smithing: 'metalPct' });
/**
 * A work speed (x100) with the hold's city type bonus for the toil's skill (cityMod, M). Exactly `sp` in a hold with no
 * type or a skill without a mod, so the legacy hashes hold. Every work toil that reads workHooks().speed applies it.
 */
export function cityWorkSpeed(s, toil, sp) {
  const key = toil && toil.sk ? CITY_WORK_MODS[toil.sk] : undefined;
  if (!key || sp <= 0) return sp;
  const p = cityMod(s, key);
  return p ? Math.max(1, Math.floor(sp * (100 + p) / 100)) : sp;
}

// ---- Power consumers (EMBERCROWN-CITY.md 8.2, 8.4, C8.3) --------------------------------------------------------------
/** The toils that work a bench (toil.b): a bill's 'craft' and a workplace's 'shift'. */
const BENCH_TOILS = new Set(['craft', 'shift']);
/**
 * The power bonus (percent) on a bench toil: the trip hammer (+30), powered bellows (+20), millstone drive (+100: itself)
 * and powered saw (+100: the carpenter beside it), each x its network's share (world/power.js benchPower: floor(row pct x
 * share / 100), summed over the consumers serving the bench). 0 for any bench outside a network ("unpowered = base"):
 * the old 25 % water-wheel row was never applied to work speed, so a bench outside a network keeps exactly its old speed
 * and the legacy hashes hold (no network exists before the Works era: carriers are gated on POWER).
 */
export function powerWorkPct(s, toil) {
  if (!toil || !BENCH_TOILS.has(toil.t) || !(toil.b >= 0) || !s || !s.bld || !s.bld.length) return 0;
  if (!powerNets(s).nets.length) return 0;
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done') return 0;
  const r = benchPower(s, b);
  return r.net ? r.pct | 0 : 0;
}
/** A work speed (x100) with the city type bonus (cityWorkSpeed) and then the power drive's (powerWorkPct). */
export function benchWorkSpeed(s, toil, sp) {
  const v = cityWorkSpeed(s, toil, sp);
  if (v <= 0) return v;
  const p = powerWorkPct(s, toil) + pipeWorkPct(s, toil);   // v0.10.2 PIPE: running water by the bench
  return p > 0 ? Math.max(1, Math.floor(v * (100 + p) / 100)) : v;
}
BILL_HOOKS.speed = benchWorkSpeed;   // bills.js 'craft' and givers/craft.js 'shift' read it

function doWork(s, col, job, toil) {
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  if (job.work < toil.n * 100) return RUN;
  if (toil.fx) {
    const fx = effectOf(toil.fx);
    if (!fx) return `noEffect:${toil.fx}`;
    const r = fx(s, col, job, toil);
    if (typeof r === 'string') return r;
  }
  return NEXT;
}
registerToil('work', (s, col, job, toil) => {
  if (toil.key >= 0 && myClaim(s, toil.key, col.id) < 0) return 'lostClaim';
  return doWork(s, col, job, toil);
});
registerToil('useBench', (s, col, job, toil) => {
  if (!bldById(s, toil.b)) return END.TARGET_GONE;
  if (myClaim(s, keyBld(toil.b), col.id) < 0) return 'lostClaim';
  return doWork(s, col, job, toil);
});
registerToil('wait', (s, col, job, toil) => (++job.work >= toil.n ? NEXT : RUN));

// ---- The runner -------------------------------------------------------------------------------
/** Advance one colonist's job by one tick. */
export function stepJob(s, col) {
  for (let step = 0; step < WORK.maxToilSteps; step++) {
    const job = col.job;
    if (!job) return;
    if (job.i >= job.toils.length) { endJob(s, col, END.DONE); return; }
    const toil = job.toils[job.i];
    const h = toilHandler(toil && toil.t);
    if (!h) { endJob(s, col, END.BAD_TOIL); return; }
    const r = h(s, col, job, toil);
    if (col.job !== job) return;                 // the handler or an effect ended the job itself
    if (r === RUN) return;
    if (r === NEXT) {
      job.i++; job.work = 0; job.ts = null;
      if (job.i >= job.toils.length) { endJob(s, col, END.DONE); return; }
      continue;
    }
    endJob(s, col, typeof r === 'string' ? r : END.FAIL);
    return;
  }
}
/** The 'jobs' tick system: every colonist with a job, in s.col order. */
export function runJobs(s) {
  const cs = s.col;
  for (let i = 0; i < cs.length; i++) if (cs[i].job) stepJob(s, cs[i]);
}

// ---- Stage 0 movement stubs (replaced by B's requestPath / movement) ---------------------------
/** Straight 8-connected tile line from (x0, y0) to (x1, y1), excluding the start. */
function line(x0, y0, x1, y1) {
  const out = [];
  let x = x0, y = y0;
  while (x !== x1 || y !== y1) { x += Math.sign(x1 - x); y += Math.sign(y1 - y); out.push(idx(x, y)); }
  return out;
}
/** Stage 0 Mover: straight lines, ignoring walls; a goal on impassable terrain is unreachable unless adj. */
export const straightMover = Object.freeze({
  request(s, col, goal, adj) {
    if (!adj && TER_PASSABLE[s.L.terrain[goal]] !== 1) return false;
    const ci = colTile(col);
    const tiles = line(tx(ci), ty(ci), tx(goal), ty(goal));
    if (adj && tiles.length) tiles.pop();
    col.path = tiles.length ? newPath(tiles) : null;
    return true;
  },
  status(s, col) { return col.path && col.path.i < col.path.tiles.length ? 'moving' : 'none'; },
  stop(s, col) { col.path = null; },
});
/** Stage 0 movement system ('movement' slot): one path tile per tick, colonists at tile centres. */
export function stubMovementSystem(s) {
  for (const col of s.col) {
    const p = col.path;
    if (!p) continue;
    const t = p.tiles[p.i++];
    col.x = ctrW(tx(t)); col.y = ctrW(ty(t));
    if (p.i >= p.tiles.length) col.path = null;
  }
}
