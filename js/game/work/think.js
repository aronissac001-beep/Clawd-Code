// Job selection (doc 5.3; owner E): the saved think FIFO (s.rt.thinkQ, at most
// WORK.thinksPerTick per tick), the work loop over priorities 1..4 and work types in fixed order,
// givers from BUS.workGivers in a registration-independent order, unreachable memory, atomic
// claims through beginJob, and an idle fallback (idle jobs are interruptible: a wait of
// WORK.rethinkTicks, then a new think). Inside a giver, candidates are collected nearest-first by
// cluster and ranked by region-graph distance (windex.collect); a target outside the colonist's
// component is dropped there, before any A* call. Stage 1b adds the forced / urgent-need /
// schedule steps (F's hooks, jobs.setThinkHooks; Stage 1b) and the fallback before the idle wait;
// interruptible jobs end early when F's interrupt hook says an urgent need calls.
// The `prioritise` command (BUS.prioritise) forces one target through its work type's givers.
// Stage 2 adds two self-care steps between the urgent needs / schedule (F) and the work loop: the
// fire emergency (givers/fire.js: a home fire within 25 tiles, or any for haulers) and dressing
// (outfit.js: the best allowed gear, at most every DRESS_EVERY ticks), then a stack that has waited
// URGENT_H hours for a haul (anyone with Haul enabled),
// after the emergencies of care.js (a downed colonist out of bed, a patient still bleeding: anyone). The fire emergency also ends ordinary jobs at
// the staggered rethink.

import { WORK_IDS } from '../core/schema.js';
import { colById } from '../core/state.js';
import { BUS } from '../core/bus.js';
import { WORK, T, END, HOLD, RUN, makeJob, giversFor, isUnreachable, pruneUnreachable, requestThink, thinkHooks, registerToil } from './jobs.js';
import { beginJob, endJob, canClaim } from './reserve.js';
import { fireDuty, fireInterrupts } from './givers/fire.js';
import { dressJob } from './outfit.js';
import { URGENT_HAUL_GIVER } from './givers/haul.js';
import { DUTY_GIVER } from './givers/duty.js';   // v0.10.2: a pump or a treadwheel that calls
import { URGENT_RESCUE_GIVER, URGENT_TEND_GIVER, careEmergency } from './givers/care.js';
import { able } from '../people/health.js';
import { needsBed } from '../people/needjobs.js';
import { idleSpot } from '../people/joy.js';
import { worldStage2 } from '../world/worldrec.js';
import { beginSpotScope, endSpotScope, beginBoardScope, endBoardScope, setWorkPostedHook, setWakeHook } from './windex.js';
// ---- v0.8 ZON (allowed areas): a job with a walk goal outside the colonist's area is refused; idle outside it, walk back ----
import { jobAllowed, keyAllowed, areaReturnJob, colArea } from '../world/areas.js';

// ---- v0.10.3 SAFE (nobody shut in): cut off people get themselves out; an idle one steps out of a piece's way ----
import { escapeJob, escapeWatch, escapeCalls } from './escape.js';
import { stepOutTile, shutMemo } from './shutin.js';
import { wantsMemo } from './needfirst.js';
import { supplied } from './construct.js';
import { tidyJob } from './tidy.js';   // v0.12.2
import { postedIn } from './windex.js';

/** Counters for the bench and tests (never read by the sim). */
export const thinkStats = { thinks: 0, tries: 0, skips: 0 };
let BOARD_ON = true;
/** Tests only: turn the job board's skip off (the answers must be the same either way). */
export function setJobBoard(on) { BOARD_ON = !!on; }

// ---- Idle backoff (City C2.2, EMBERCROWN-CITY.md 3.3 #3; only at s.rules >= 2) -----------------------------
// A think that finds nothing starts an idle job whose one toil is 'idlewait' { n, bo }: it waits n ticks, then asks
// for a think and keeps standing (the job is held, so the step bo survives in the saved job). The queued think ends
// the expired idle job and thinks with the next step: 60, 120, 240, 480, then 600 ticks (BACKOFF, the cap). A job
// ended any other way (an interrupt, a draft) thinks from the first step. Posting work (windex.workPosted: a
// designation, a blueprint, a bill, a zone, a building finished, an item allowed) cuts every backed-off wait to at
// most WORK.idleWaitTicks (staggered by id) and the next step to the first; a downed or bleeding colonist does the
// same at the interrupt pass (care emergencies come before work). At the cap, every other hour or so, they stroll to a
// spot by the fire first (joy.js idleSpot): people with nothing to do stood on one tile for days.
export const BACKOFF = Object.freeze([1, 2, 4, 8, 10]);   // x WORK.idleWaitTicks (60): 60, 120, 240, 480, 600
export const backoffOn = (s) => (s.rules | 0) >= 2;
const waitOf = (bo) => WORK.idleWaitTicks * BACKOFF[Math.min(bo, BACKOFF.length - 1)];
registerToil('idlewait', (s, col, job, toil) => {
  if (++job.work === toil.n) requestThink(s, col.id);
  return RUN;
});
/** The idle wait of an idle job (its last toil: a stroll may come first), or null. */
const idleWait = (job) => { const tl = job && job.type === 'idle' ? job.toils[job.toils.length - 1] : null; return tl && tl.t === 'idlewait' ? tl : null; };
/** Cut a backed-off idle wait: it ends within WORK.idleWaitTicks (staggered by id), and the step starts again. */
function wake(col, job) {
  const k = job.toils.length - 1, tl = job.toils[k], w = { ...tl, bo: -1 };   // the think after it is at the first step
  if (job.work < tl.n) w.n = Math.max(job.work + 1, Math.min(tl.n, job.work + 1 + (col.id % WORK.idleWaitTicks)));
  job.toils[k] = w;
}
setWorkPostedHook((s) => {
  for (const c of s.col) { const w = idleWait(c.job); if (w && (w.bo | 0) > 0) wake(c, c.job); }
});
setWakeHook((s, id) => {
  const c = colById(s, id), w = c && idleWait(c.job);
  if (w && (w.bo | 0) > 0) wake(c, c.job);
});

/** The 'think' tick system. */
export function thinkTick(s) {
  const q = s.rt.thinkQ;
  const H = thinkHooks(), R = WORK.rethinkTicks;
  const bo2 = backoffOn(s);
  // New or freed colonists that nobody queued (spawned by another system): cheap, id order.
  if (s.tick % R === 0) for (const c of s.col) if (!c.job && !c.drafted && !c.hp.dead) requestThink(s, c.id);
  if (s.tick % R === 0) escapeWatch(s);   // v0.10.3 SAFE: who is cut off, and since when
  // Interruptible jobs re-think every R ticks (staggered by id) when an urgent need calls (F's hook).
  const st2 = worldStage2();
  let emerg = null;
  if (H.interrupt || st2 || bo2) {
    for (const c of s.col) {
      const j = c.job;
      if (!j || j.forced || c.drafted || c.id % R !== s.tick % R) continue;
      if (escapeCalls(s, c)) { endJob(s, c, END.RETHINK); continue; }   // v0.10.3 SAFE
      if (H.interrupt && H.interrupt(s, c)) endJob(s, c, END.RETHINK);
      else if (st2 && fireInterrupts(s, c)) endJob(s, c, END.RETHINK);
      else if (bo2 && idleWait(j) && (idleWait(j).bo | 0) > 0) {
        if (emerg === null) emerg = careEmergency(s);
        if (emerg) wake(c, j);
      }
    }
  }
  let n = 0;
  const prev = beginBoardScope();
  shutMemo(true); wantsMemo(true);   // v0.10.3 SAFE
  try {
    while (n < WORK.thinksPerTick && q.length) {
      const c = colById(s, q.shift());
      if (!c) continue;
      let bo = 0;
      if (c.job) {
        // (rules 2) an idle wait that ran out: end it and think one step further on
        const w = bo2 ? idleWait(c.job) : null;
        if (!w || c.job.i < c.job.toils.length - 1 || c.job.work < w.n) continue;
        bo = Math.max(0, Math.min((w.bo | 0) + 1, BACKOFF.length - 1));
        endJob(s, c, END.DONE);
        if (q.length && q[q.length - 1] === c.id) q.pop();   // endJob queued it again: this think is that one
      }
      n++;
      think(s, c, bo);
    }
  } finally { endBoardScope(prev); shutMemo(false); wantsMemo(false); }
}

/** Try one giver: its candidates nearest-first; the first valid one whose claims are free starts. */
export function tryGiver(s, col, g) {
  // the job board (3.3 #2): a giver with nothing posted for anyone is skipped without a scan (same answer: false)
  if (BOARD_ON && g.board && !g.board(s)) { thinkStats.skips++; return false; }
  thinkStats.tries++;
  const prev = beginSpotScope();
  try { return tryGiverNow(s, col, g); } finally { endSpotScope(prev); }
}
function tryGiverNow(s, col, g) {
  const cands = g.candidates(s, col, WORK.candidatesK) || [];
  for (const t of cands) {
    const key = g.keyOf ? g.keyOf(t) : typeof t === 'number' ? t : -1;
    if (key >= 0 && isUnreachable(s, col, key)) continue;
    if (key >= 0 && !keyAllowed(s, col, key)) continue;   // v0.8 ZON: the target lies outside the colonist's area
    if (!g.valid(s, col, t)) continue;
    const made = g.make(s, col, t);
    if (!made) continue;
    const job = made.toils ? made : made.job;
    const claims = made.toils ? [] : made.claims || [];
    if (!job.giver) job.giver = g.id;
    if (!jobAllowed(s, col, job)) continue;   // v0.8 ZON: outside the colonist's allowed area
    if (beginJob(s, col, job, claims)) return true;
  }
  return false;
}

/** Start a hook's job (a Job or { job, claims }). */
function startMade(s, col, made, id) {
  const job = made.toils ? made : made.job;
  const claims = made.toils ? [] : made.claims || [];
  if (!job) return false;
  if (!job.giver) job.giver = id;
  return beginJob(s, col, job, claims);
}
const STEPS = Object.freeze(['forced', 'urgent', 'schedule']);
const HAUL_W = WORK_IDS.indexOf('haul');

/** Choose a job for an idle colonist (bo: the idle backoff step at s.rules >= 2). @returns {boolean} true when a job started */
export function think(s, col, bo = 0) {
  thinkStats.thinks++;
  pruneUnreachable(s, col);
  if (col.drafted) return false;            // drafted colonists follow orders (F/H)
  const H = thinkHooks();
  // 1-3: forced (breaks, downed), urgent needs and the schedule come first (F's hooks, Stage 1b).
  for (const step of STEPS) {
    const f = H[step];
    if (step === 'urgent') { const e = escapeJob(s, col); if (e && startMade(s, col, e, 'escape')) return true; }   // v0.10.3 SAFE: out first
    if (!f) continue;
    const r = f(s, col);
    if (r === HOLD) return false;
    if (r && startMade(s, col, r, step)) return true;
  }
  if (worldStage2()) {
    const f = fireDuty(s, col);
    if (f && startMade(s, col, f, 'fire')) return true;
    const d = dressJob(s, col);
    if (d && startMade(s, col, d, 'dress')) return true;
    if (able(col) && !needsBed(col) && (tryGiver(s, col, URGENT_RESCUE_GIVER) || tryGiver(s, col, URGENT_TEND_GIVER))) return true;
    if (col.prio[HAUL_W] > 0 && (tryGiver(s, col, DUTY_GIVER) || tryGiver(s, col, URGENT_HAUL_GIVER))) return true;
  }
  for (let p = 1; p <= 4; p++) {
    for (let w = 0; w < WORK_IDS.length; w++) {
      if (col.prio[w] !== p) continue;
      for (const g of giversFor(BUS.workGivers, WORK_IDS[w])) if (tryGiver(s, col, g)) return true;
    }
  }
  // 5: any need below the fallback line, then the idle wait
  if (H.fallback) { const r = H.fallback(s, col); if (r && r !== HOLD && startMade(s, col, r, 'fallback')) return true; }
  if (colArea(s, col)) { const r = areaReturnJob(s, col); if (r && startMade(s, col, r, 'areaReturn')) return true; }   // v0.8 ZON
  if (postedIn(s.rt.idx.frames) > 0) {   // v0.10.3 SAFE: a piece waits because this one stands behind it
    const i = stepOutTile(s, col, s.bld.filter((b) => !!b && b.st !== 'done'), supplied);
    if (i >= 0 && beginJob(s, col, makeJob('stepout', -1, [T.goto(i)]), [])) return true;
  }
  { const r = tidyJob(s, col); if (r && startMade(s, col, r, 'tidy')) return true; }   // v0.12.2: nothing better to do: rough stone to the dump
  if (backoffOn(s)) {
    const i = bo === BACKOFF.length - 1 ? idleSpot(s, col) : -1, wait = { t: 'idlewait', n: waitOf(bo), bo }, stroll = i >= 0 ? makeJob('idle', -1, [T.goto(i), wait]) : null;
    beginJob(s, col, stroll && jobAllowed(s, col, stroll) ? stroll : makeJob('idle', -1, [wait]));
  }
  else beginJob(s, col, makeJob('idle', -1, [T.wait(WORK.idleWaitTicks)]));
  return false;
}

/**
 * BUS.prioritise: the player taps a target and picks a work type for a colonist. The first giver of
 * that work type that can make a job of the target (giver.fromTarget) takes over: the current job
 * ends (interrupt) and the forced job starts. Returns true when it started.
 */
export function prioritiseHook(s, col, target, work) {
  for (const g of giversFor(BUS.workGivers, work)) {
    if (!g.fromTarget) continue;
    const t = g.fromTarget(s, col, target);
    if (!t || !g.valid(s, col, t)) continue;
    const made = g.make(s, col, t);
    if (!made) continue;
    const job = made.toils ? made : made.job;
    const claims = made.toils ? [] : made.claims || [];
    // claims held by the current job are released by the interrupt; others must be free now
    const mine = new Set(((col.job && col.job.claims) || []).map((c) => c[0]));
    if (!claims.every(([key, n]) => mine.has(key) || canClaim(s, col, key, n))) continue;
    if (!job.giver) job.giver = g.id;
    job.forced = true;
    if (col.job) endJob(s, col, END.INTERRUPT);
    if (beginJob(s, col, job, claims)) return true;
  }
  return null;
}
