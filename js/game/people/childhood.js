// v0.9 KID: children's lives (owner KID). Every rule runs only while CHILD2 is on (js/game/core/flags.js; tests and the
// debug URL ?child2=1 force it with setChild2). With it off no job, toil, hook branch or record of this file does
// anything, so every hold plays and hashes as before. Data: js/data/childhood.js. Hooks into js/game/people/family.js
// (the daily step, the teen's work, coming of age) and the think and work hooks (installChildhood).
//
// Children (FAMILY.childTo) have every work priority off, so a think reaches the fallback; there (after the needs) a
// child plays, or in lesson hours goes to lessons:
//   - lessons: the nearest Lesson bench (or School, or study desk; SCHOOL_DEFS) on the child's level while some adult
//     could teach (Lore >= teachLore, or an elder of elderAge with a craft skill >= elderSkill). The lesson toil lasts
//     lessonMin; every hour it looks for a teacher on a 'teach2' job at that bench, and a lesson that saw one gives
//     lessonXp in the teacher's subject (their best teachable skill) and the "learned something" thought.
//   - the teacher: in lesson hours the schedule hook (after its own rules) sends a qualifying adult to a bench where
//     children wait and no one teaches yet (one teacher a bench).
//   - play (an hour; kinds tried in an order rotated by hash3(id, day, hour)): with the nearest other child, with the
//     nearest toy (TOYS) on the ground, exploring a tile near a parent or the hold centre, or copying the nearest adult
//     at work (mimicXp in that skill). Each gives joy and its play thought.
// Teens (to FAMILY.teenTo): at 12 their roles come back limited to TEEN_WORK (custom); every day a teen without a master
// is apprenticed to the best free adult with a teachable skill >= masterMin (a parent first, then the teen's passion,
// then the level; one apprentice a master) and gets that work at priority 1. While the two work within apprenticeR
// tiles on one level, the teen gains apprenticePct of every XP the master earns in that skill (the work XP hook).
// Upbringing: once a day each child and teen's home tier (the room of their bed or a parent's) and the days raiders
// were active are counted; a parent's death marks them. At teenTo comeOfAge picks the first MARKS row that fits, grants
// its trait (when it can), gives a skill head start (the master's skill +1, +2 after apprMark days; else the most taught
// subject +1; else the most copied skill +1), writes the "Grew up..." line to the record and the Chronicle, and gives
// the grown their full roles back.
//
// Saved state (lazy: absent until CHILD2 is on and a child or teen is counted):
//   s.colony.child2 = { v: 1, k: [[colId, play, toy, school, tId, tN, mId, mSk, apprDays, lost, homeSum, homeDays, siege,
//                       mimSk, mimN, lSk, lN]], g: [[colId, markIdx, trait|null, skIdx, bias, line]] }  both sorted by colId.
//   tId/tN, mimSk/mimN and lSk/lN are running majority votes (one pair, no lists); skills are SKILL_IDS indices, -1 none.
// Determinism: hash3 of ids and the clock; scans in s.col / s.bld / s.items order; no RNG draw.

import { CHILD2 as CHILD2_ON } from '../core/flags.js';
import { TICKS_PER_HOUR, TICKS_PER_MIN, hourOf, dayOf } from '../core/time.js';
import { BUS } from '../core/bus.js';
import { idx, tx, ty, inB } from '../core/grid.js';
import { WORK_IDS, SKILL_IDS, FIX } from '../core/schema.js';
import { RUN, NEXT, T, makeJob, registerToil, keyItem, keyBld, isReserved, workHooks, setWorkHooks, thinkHooks, setThinkHooks } from '../work/jobs.js';
import { colTile } from '../work/reserve.js';
import { standSpot } from '../work/windex.js';
import { footprint } from '../work/construct.js';
import { walkOf } from '../world/pass.js';
import { roomInfo, roomTiles } from '../world/rooms.js';
import { holdCentre } from '../colony/centre.js';
import { addChron } from '../colony/chronicle.js';
import { bldById } from '../core/state.js';
import { def } from './defs.js';
import { satisfy } from './needs.js';
import { grantTrait } from './colonists.js';
import { addThought } from './mood.js';
import { applyRoles } from './roles.js';
import { getKey, putKey, dropKey, hash3 } from './peoplerec.js';
import { lawIs, lawScale } from '../city/citymod.js';
import { FAMILY } from '../../data/visitors.js';
import { packOf, skyOpen } from '../world/weather.js';   // v0.9.3 ship glue: snow play
import { showLocs } from './perform.js';                 // v0.9.3 ship glue: watching a show
import { CHILD2, SCHOOL_DEFS, TOYS, TEEN_WORK, APPRENTICE_SKILLS, PLAY_KINDS, PLAY_THOUGHT, MARKS } from '../../data/childhood.js';

let FORCE = null;
/** Is CHILD2 on (the flag, or a test or debug override)? */
export const child2On = () => (FORCE === null ? CHILD2_ON : FORCE);
/** Tests and ?child2=1: force on (true) or off (false); null follows the flag. */
export function setChild2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { const q = new URLSearchParams(location.search); if (q.get('child2') === '1') setChild2(true); } catch (_) { /* no URL */ }
}

// ---- the record ------------------------------------------------------------------------------------------------
export const K = Object.freeze({ PLAY: 1, TOY: 2, SCHOOL: 3, TID: 4, TN: 5, MID: 6, MSK: 7, APPR: 8, LOST: 9, HOME: 10, HOMED: 11,
  SIEGE: 12, MIMSK: 13, MIMN: 14, LSK: 15, LN: 16 });
const newEntry = (id) => [id, 0, 0, 0, -1, 0, -1, -1, 0, 0, 0, 0, 0, -1, 0, -1, 0];
/** The record, or null (a read never creates it). */
export const childRec = (s) => (s && s.colony && s.colony.child2) || null;
function ensureRec(s) {
  if (!s.colony.child2) s.colony.child2 = { v: 1, k: [], g: [] };
  return s.colony.child2;
}
/** The upbringing entry of a child or teen (null when none yet). */
export const kidEntry = (s, colId) => { const r = childRec(s); return r ? getKey(r.k, colId) : null; };
function entryOf(s, colId) { const r = ensureRec(s); return getKey(r.k, colId) || putKey(r.k, newEntry(colId)); }
/** The coming-of-age mark of a grown colonist: [colId, markIdx, trait|null, skIdx, bias, line], or null. */
export const grewUpOf = (s, colId) => { const r = childRec(s); return r ? getKey(r.g, colId) : null; };
/** A running majority vote on the pair at e[a], e[a + 1]. */
function vote(e, a, v) {
  if (e[a] === v) e[a + 1]++;
  else if (e[a + 1] <= 0) { e[a] = v; e[a + 1] = 1; } else e[a + 1]--;
}

// ---- who is who --------------------------------------------------------------------------------------------------
/** 'child' | 'teen' | 'adult' by age (the same rule as family.js lifeStage). */
export function stageOf(col) {
  const a = col && col.age !== undefined ? col.age | 0 : 30;
  return a < FAMILY.childTo ? 'child' : a < FAMILY.teenTo ? 'teen' : 'adult';
}
const alive = (c) => !!c && !c.hp.dead;
/** Who may have a master: every teen, and under the law of Child apprentices a child from LAW_APPRENTICE_AGE. */
export const LAW_APPRENTICE_AGE = 10;
const mayLearnTrade = (s, c) => stageOf(c) === 'teen' || (stageOf(c) === 'child' && (c.age | 0) >= LAW_APPRENTICE_AGE && lawIs(s, 'apprentices', 'on'));
const colById = (s, id) => { if (id === null || id === undefined || id < 0) return null; for (const c of s.col) if (c && c.id === id) return c; return null; };
const parentIds = (s, colId) => {
  const f = s.colony && s.colony.family, k = f && Array.isArray(f.kids) ? getKey(f.kids, colId) : null;
  return k ? [k[2], k[3]].filter((x) => x !== null && x >= 0) : [];
};
const SKI = (id) => SKILL_IDS.indexOf(id);
const lvl = (c, i) => (i >= 0 && c.sk[i] ? c.sk[i][0] | 0 : 0);
const cheb = (a, b) => Math.max(Math.abs(tx(a) - tx(b)), Math.abs(ty(a) - ty(b)));
const sameZ = (a, b) => (a.z | 0) === (b.z | 0);
const able = (c) => alive(c) && !c.hp.down && !c.drafted;
/** The best teachable skill index of an adult (ties: the lower index). */
function topSkill(c) {
  let best = -1, bl = -1;
  for (const id of APPRENTICE_SKILLS) { const i = SKI(id), l = lvl(c, i); if (l > bl) { bl = l; best = i; } }
  return best;
}
/** May this adult teach lessons? Lore >= teachLore, or an elder with a craft skill >= elderSkill. */
export function canTeach(c) {
  if (!able(c) || stageOf(c) !== 'adult') return false;
  if (lvl(c, SKI('lore')) >= CHILD2.teachLore) return true;
  return (c.age | 0) >= CHILD2.elderAge && lvl(c, topSkill(c)) >= CHILD2.elderSkill;
}
/** What a teacher teaches: Lore when they can teach it, else their best teachable skill. */
export function subjectOf(c) { const L = SKI('lore'); return lvl(c, L) >= CHILD2.teachLore ? L : topSkill(c); }
export const lessonHour = (s) => { const h = hourOf(s.tick); return h >= CHILD2.schoolFrom && h < CHILD2.schoolTo; };

// ---- a per-tick view of the lessons (one scan of s.col per tick, only in lesson hours) ---------------------------
let view = null;
function lessonView(s) {
  if (view && view.s === s && view.t === s.tick) return view;
  const v = { s, t: s.tick, wait: new Map(), taught: new Map(), any: false };
  for (const c of s.col) {
    if (!alive(c)) continue;
    const j = c.job;
    if (j && j.type === 'lesson2') v.wait.set(j.bench, (v.wait.get(j.bench) || 0) + 1);
    else if (j && j.type === 'teach2') v.taught.set(j.bench, c.id);
    if (!v.any && canTeach(c)) v.any = true;
  }
  view = v;
  return v;
}
/** The nearest bench of lessons on the colonist's level that they can stand by: { b, stand } or null. */
function nearestBench(s, col) {
  const c = colTile(col);
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== (col.z | 0) || !SCHOOL_DEFS.includes(b.def)) continue;
    const d = Math.max(Math.abs(b.x - tx(c)), Math.abs(b.y - ty(c)));
    if (d >= bd || d > 60) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i < 0) continue;
    bd = d; best = { b, stand: st.i };
  }
  return best;
}

// ---- play ----------------------------------------------------------------------------------------------------------
const PLAY_N = () => CHILD2.playMin * TICKS_PER_MIN;
function playJob(s, col, kind, i, extra = {}) {
  return makeJob('play2', -1, [T.goto(i), { t: 'play2', kind, n: PLAY_N(), ...extra }], { play: kind });
}
function nearestCol(s, col, ok) {
  const me = colTile(col);
  let best = null, bd = Infinity;
  for (const o of s.col) {
    if (!alive(o) || o === col || !sameZ(o, col) || !ok(o)) continue;
    const d = cheb(me, colTile(o));
    if (d < bd && d <= CHILD2.playR) { bd = d; best = o; }
  }
  return best;
}
const workSkill = (o) => {
  const j = o.job, tl = j && j.i < j.toils.length ? j.toils[j.i] : null;
  return tl && (tl.t === 'work' || tl.t === 'useBench') && tl.sk ? SKI(tl.sk) : -1;
};
const TRIES = {
  friends(s, col) {
    const o = nearestCol(s, col, (x) => stageOf(x) === 'child' && !x.hp.down);
    if (!o) return null;
    const st = standSpot(s, col, [colTile(o)]);
    return st.i >= 0 ? playJob(s, col, 'friends', st.i) : null;
  },
  toy(s, col) {
    const me = colTile(col);
    let best = null, bd = Infinity;
    for (const it of s.items) {
      if (!it || !TOYS.includes(it.k) || (it.z | 0) !== (col.z | 0) || !inB(it.x, it.y, it.z | 0)) continue;
      const i = idx(it.x, it.y, it.z | 0), d = cheb(me, i);
      if (d >= bd || d > CHILD2.playR || isReserved(s, keyItem(it.id), col.id)) continue;
      bd = d; best = i;
    }
    if (best === null) return null;
    const st = standSpot(s, col, [best], { onTarget: true });
    return st.i >= 0 ? playJob(s, col, 'toy', st.i) : null;
  },
  explore(s, col) {
    let anchor = null;
    const me = colTile(col);
    for (const pid of parentIds(s, col.id)) {
      const p = colById(s, pid);
      if (alive(p) && sameZ(p, col)) { const t = colTile(p); if (anchor === null || cheb(me, t) < cheb(me, anchor)) anchor = t; }
    }
    if (anchor === null) { const [x, y, z] = holdCentre(s); if ((z | 0) !== (col.z | 0)) return null; anchor = idx(x, y, z | 0); }
    const R = CHILD2.exploreR, z = col.z | 0;
    for (let k = 0; k < 6; k++) {
      const h = hash3(col.id, s.tick, 0x3e0 + k), x = tx(anchor) + (h % (2 * R + 1)) - R, y = ty(anchor) + ((h >>> 8) % (2 * R + 1)) - R;
      if (!inB(x, y, z)) continue;
      const i = idx(x, y, z);
      if (i === me || walkOf(s, i) === 0) continue;
      const st = standSpot(s, col, [i], { onTarget: true });
      if (st.i >= 0) return playJob(s, col, 'explore', st.i);
    }
    return null;
  },
  mimic(s, col) {
    const par = parentIds(s, col.id);
    let o = null;
    for (const pid of par) { const p = colById(s, pid); if (alive(p) && sameZ(p, col) && workSkill(p) >= 0 && cheb(colTile(col), colTile(p)) <= CHILD2.playR) { o = p; break; } }
    if (!o) o = nearestCol(s, col, (x) => stageOf(x) === 'adult' && workSkill(x) >= 0);
    if (!o) return null;
    const st = standSpot(s, col, [colTile(o)]);
    return st.i >= 0 ? playJob(s, col, 'mimic', st.i, { sk: workSkill(o) }) : null;
  },
  // ---- v0.9.3 ship glue: snow play (SEASONS2 snow on the ground) and watching a show (perform.js showLocs) ----
  snow(s, col) {
    if (packOf(s) < CHILD2.snowPack) return null;
    let anchor = null;
    const me = colTile(col);
    for (const pid of parentIds(s, col.id)) {
      const p = colById(s, pid);
      if (alive(p) && sameZ(p, col)) { const t = colTile(p); if (anchor === null || cheb(me, t) < cheb(me, anchor)) anchor = t; }
    }
    if (anchor === null) { const [x, y, z] = holdCentre(s); if ((z | 0) !== (col.z | 0)) anchor = me; else anchor = idx(x, y, z | 0); }
    const R = CHILD2.snowR, z = col.z | 0;
    for (let k = 0; k < 8; k++) {
      const h = hash3(col.id, s.tick, 0x5e0 + k), x = tx(anchor) + (h % (2 * R + 1)) - R, y = ty(anchor) + ((h >>> 8) % (2 * R + 1)) - R;
      if (!inB(x, y, z)) continue;
      const i = idx(x, y, z);
      if (i === me || walkOf(s, i) === 0 || !skyOpen(s, i)) continue;
      const st = standSpot(s, col, [i], { onTarget: true });
      if (st.i >= 0) return playJob(s, col, 'snow', st.i);
    }
    return null;
  },
  watch(s, col) {
    const locs = showLocs(s);
    if (!locs.length) return null;
    const loc = locs[hash3(col.id, dayOf(s.tick), 0x7a7c) % locs.length];
    const tiles = roomTiles(s, s.rt.room[loc.at]);
    for (let k = 0; tiles.length && k < 12; k++) {
      const i = tiles[hash3(col.id, s.tick, 0x7a70 + k) % tiles.length];
      if (walkOf(s, i) === 0 || s.rt.occ[i] >= 0) continue;
      const st = standSpot(s, col, [i], { onTarget: true });
      if (st.i >= 0) return playJob(s, col, 'watch', st.i);
    }
    return null;
  },
};
/** An apprenticed child goes to where their master works, and copies them. */
function besideMaster(s, col) {
  const e = kidEntry(s, col.id), m = e && e[K.MID] >= 0 ? colById(s, e[K.MID]) : null;
  if (!alive(m) || !sameZ(m, col) || workSkill(m) < 0) return null;
  const st = standSpot(s, col, [colTile(m)]);
  return st.i >= 0 ? playJob(s, col, 'mimic', st.i, { sk: workSkill(m) }) : null;
}
/** The lesson or play job for a child now, or null (CHILD2 off, not a child, nothing to do). */
export function childJob(s, col) {
  if (!child2On() || stageOf(col) !== 'child' || col.hp.down) return null;
  if (lessonHour(s) && lessonView(s).any) {
    const nb = nearestBench(s, col);
    if (nb) return makeJob('lesson2', keyBld(nb.b.id), [T.goto(nb.stand), { t: 'lesson2', n: CHILD2.lessonMin * TICKS_PER_MIN }], { bench: nb.b.id });
  }
  if (mayLearnTrade(s, col)) { const j = besideMaster(s, col); if (j) return j; }   // the law of Child apprentices
  const h = hash3(col.id, dayOf(s.tick), hourOf(s.tick) + 0x6b1d), n = PLAY_KINDS.length;
  // v0.9.3 ship glue: a show on now comes first; snow on the ground is played in on about half the hours
  const w = TRIES.watch(s, col);
  if (w) return w;
  if ((h & 1) === 0) { const j = TRIES.snow(s, col); if (j) return j; }
  for (let k = 0; k < n; k++) {
    const j = TRIES[PLAY_KINDS[(h + k) % n]](s, col);
    if (j) return j;
  }
  return null;
}
/** The teaching job for an adult now, or null: a bench where children wait and no one teaches. */
export function teachJob(s, col) {
  if (!child2On() || !lessonHour(s) || !canTeach(col)) return null;
  const v = lessonView(s);
  if (!v.wait.size) return null;
  for (const [bid] of [...v.wait.entries()].sort((a, b) => a[0] - b[0])) {
    if (v.taught.has(bid)) continue;
    const b = bldById(s, bid);
    if (!b || b.st !== 'done' || (b.z | 0) !== (col.z | 0)) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i < 0) continue;
    v.taught.set(bid, col.id);
    return makeJob('teach2', keyBld(bid), [T.goto(st.i), { t: 'teach2', n: CHILD2.lessonMin * TICKS_PER_MIN }], { bench: bid });
  }
  return null;
}

registerToil('play2', (s, col, job, toil) => {
  if (++job.work < toil.n) return RUN;
  if (!child2On()) return NEXT;
  satisfy(col, 'joy', CHILD2.joyPerPlay * FIX);
  addThought(s, col, PLAY_THOUGHT[toil.kind] || 'kid2_explored');
  const e = entryOf(s, col.id);
  e[K.PLAY]++;
  if (toil.kind === 'toy') e[K.TOY]++;
  if (toil.kind === 'mimic' && toil.sk >= 0) {
    vote(e, K.MIMSK, toil.sk);
    const xp = workHooks().xp;
    if (xp) xp(s, col, SKILL_IDS[toil.sk], CHILD2.mimicXp);
  }
  return NEXT;
});
/** The teacher on a 'teach2' job at bench bid within teachR of it, or null. */
function teacherAt(s, bid) {
  const b = bldById(s, bid);
  if (!b) return null;
  const bi = idx(b.x, b.y, b.z | 0);
  for (const c of s.col) {
    const j = c && c.job;
    if (!j || j.type !== 'teach2' || j.bench !== bid || !alive(c) || (c.z | 0) !== (b.z | 0)) continue;
    if (cheb(colTile(c), bi) <= CHILD2.teachR + 2) return c;
  }
  return null;
}
registerToil('lesson2', (s, col, job, toil) => {
  const w = job.work++;
  if (w % TICKS_PER_HOUR === TICKS_PER_HOUR / 2 || w + 1 >= toil.n) { const t = teacherAt(s, job.bench); if (t) job.tch = t.id; }
  if (job.work < toil.n) return RUN;
  if (!child2On()) return NEXT;
  const t = colById(s, job.tch);
  if (!alive(t)) return NEXT;
  const sub = subjectOf(t), e = entryOf(s, col.id);
  e[K.SCHOOL]++;
  vote(e, K.TID, t.id);
  if (sub >= 0) {
    vote(e, K.LSK, sub);
    const xp = workHooks().xp;
    if (xp) xp(s, col, SKILL_IDS[sub], CHILD2.lessonXp);
  }
  addThought(s, col, 'kid2_lesson');
  return NEXT;
});
registerToil('teach2', (s, col, job, toil) => {
  if (++job.work < toil.n) return RUN;
  if (child2On()) addThought(s, col, 'kid2_taught');
  return NEXT;
});

// ---- teens and masters -----------------------------------------------------------------------------------------------
const workOfSkill = (si) => {
  const id = SKILL_IDS[si];
  for (let w = 0; w < WORK_IDS.length; w++) { const d = def('worktype', WORK_IDS[w]); if (d && Array.isArray(d.skills) && d.skills[0] === id) return w; }
  for (let w = 0; w < WORK_IDS.length; w++) { const d = def('worktype', WORK_IDS[w]); if (d && Array.isArray(d.skills) && d.skills.includes(id)) return w; }
  return -1;
};
/** A new teen's work: their roles, limited to TEEN_WORK (each on at least priority 3), custom. */
export function teenWork(s, c) {
  for (let w = 0; w < WORK_IDS.length; w++) {
    if (!TEEN_WORK.includes(WORK_IDS[w])) c.prio[w] = 0;
    else if (!c.prio[w]) c.prio[w] = 3;
  }
  c.custom = true;
  const e = kidEntry(s, c.id);
  if (e && e[K.MSK] >= 0) { const w = workOfSkill(e[K.MSK]); if (w >= 0) c.prio[w] = 1; }
}
function masterOk(s, e) {
  const m = colById(s, e[K.MID]);
  return alive(m) && stageOf(m) === 'adult' && lvl(m, e[K.MSK]) >= CHILD2.masterMin;
}
/** Apprentice teen to the best free master (a parent, then the teen's passion, then the level). Returns the master. */
export function pickMaster(s, teen) {
  const r = ensureRec(s), taken = new Set();
  for (const e of r.k) if (e[0] !== teen.id && e[K.MID] >= 0) taken.add(e[K.MID]);
  const par = parentIds(s, teen.id);
  let best = null, bs = -1, bsk = -1;
  for (const c of s.col) {
    if (!alive(c) || stageOf(c) !== 'adult' || taken.has(c.id)) continue;
    for (const id of APPRENTICE_SKILLS) {
      const i = SKI(id), l = lvl(c, i);
      if (l < CHILD2.masterMin) continue;
      const sc = l + (par.includes(c.id) ? 10 : 0) + (teen.sk[i] && teen.sk[i][2] > 0 ? 5 : 0);
      if (sc > bs) { bs = sc; best = c; bsk = i; }
    }
  }
  const e = entryOf(s, teen.id);
  if (!best) { e[K.MID] = -1; e[K.MSK] = -1; return null; }
  e[K.MID] = best.id; e[K.MSK] = bsk;
  const w = workOfSkill(bsk);
  if (w >= 0 && stageOf(teen) === 'teen') { teen.prio[w] = 1; teen.custom = true; }   // a child stands beside the master and does no work
  addThought(s, best, 'kid2_apprentice');
  return best;
}

// ---- the daily step (from family.js familyDay) ---------------------------------------------------------------------
function homeTier(s, c) {
  const beds = [c.bed];
  for (const pid of parentIds(s, c.id)) { const p = colById(s, pid); if (alive(p)) beds.push(p.bed); }
  for (const id of beds) {
    if (id === null || id === undefined) continue;
    const b = bldById(s, id);
    if (!b || b.st !== 'done') continue;
    const r = s.rt.room[idx(b.x, b.y, b.z | 0)], info = r ? roomInfo(s, r) : null;
    if (info) return info.tierIdx | 0;
  }
  return 0;
}
const raidersActive = (s) => { const q = (s.st && s.st.queue) || []; for (const e of q) if (e && e.stage === 'active') return true; return false; };
/** Daily (sim, CHILD2): each child and teen's home, the raids they saw and the teens' masters. */
export function childDay(s) {
  if (!child2On()) return;
  let siege = null;
  for (const c of s.col) {
    if (!alive(c)) continue;
    const st = stageOf(c);
    if (st === 'adult') continue;
    const e = entryOf(s, c.id);
    e[K.HOME] += homeTier(s, c); e[K.HOMED]++;
    if (siege === null) siege = raidersActive(s);
    if (siege) e[K.SIEGE]++;
    if (!mayLearnTrade(s, c)) continue;
    if (e[K.MID] < 0 || !masterOk(s, e)) pickMaster(s, c);
    if (e[K.MID] >= 0) e[K.APPR]++;
  }
}

// ---- coming of age ---------------------------------------------------------------------------------------------------
const firstName = (c) => (c ? String(c.name).split(' ')[0] : 'someone');
/** The MARKS index that fits a childhood entry (null entry: 'quiet'). Pure: the tests compare two runs. */
export function markOf(e) {
  const ids = MARKS.map((m) => m.id), at = (id) => ids.indexOf(id);
  if (!e) return at('quiet');
  const C = CHILD2, avg = e[K.HOMED] ? Math.floor(e[K.HOME] / e[K.HOMED]) : -1;
  if (e[K.LOST] > 0) return at('lost');
  if (e[K.SIEGE] >= C.siegeMark) return at('siege');
  if (e[K.MID] >= 0 && e[K.APPR] >= C.apprMark) return at('apprentice');
  if (e[K.SCHOOL] >= C.schoolMark) return at('school');
  if (e[K.PLAY] >= C.playMark) return at('play');
  if (avg >= C.fineTier) return at('fine');
  if (avg === 0 && e[K.HOMED] >= 10) return at('poor');
  return at('quiet');
}
/** The skill head start of a childhood entry: [skIdx, bias] or [-1, 0]. */
export function biasOf(e) {
  if (!e) return [-1, 0];
  if (e[K.MSK] >= 0 && e[K.APPR] > 0) return [e[K.MSK], e[K.APPR] >= CHILD2.apprMark ? 2 : 1];
  if (e[K.LSK] >= 0 && e[K.SCHOOL] > 0) return [e[K.LSK], 1];
  if (e[K.MIMSK] >= 0) return [e[K.MIMSK], 1];
  return [-1, 0];
}
/** A colonist came of age (CHILD2): the mark, the trait, the skill head start, the line and the Chronicle. */
export function comeOfAge(s, c) {
  const r = ensureRec(s), e = getKey(r.k, c.id);
  const mi = markOf(e), m = MARKS[mi];
  const vars = { teacher: firstName(colById(s, e ? e[K.TID] : -1)), master: firstName(colById(s, e ? e[K.MID] : -1)) };
  const line = m.line.replace(/\{(\w+)\}/g, (_, k) => vars[k] || '');
  let trait = null;
  if (m.trait && Array.isArray(c.traits) && grantTrait(c.traits, m.trait)) trait = m.trait;
  const [sk, bias] = biasOf(e);
  if (sk >= 0 && bias > 0 && c.sk[sk]) c.sk[sk][0] = Math.min(20, (c.sk[sk][0] | 0) + bias);
  putKey(r.g, [c.id, mi, trait, sk, sk >= 0 ? bias : 0, line]);
  dropKey(r.k, c.id);
  c.custom = false;
  applyRoles(s, c);
  addChron(s, 'people', 'chron_grew_up', { name: c.name, line, colId: c.id });
  return line;
}

// ---- hooks -------------------------------------------------------------------------------------------------------------
/** BUS.kill: a child or teen who loses a parent; a teen whose master dies looks for another. */
export function childKill(s, victim) {
  if (!child2On() || !victim || !Array.isArray(victim.sk)) return;
  const r = childRec(s), f = s.colony && s.colony.family;
  if (f && Array.isArray(f.kids)) {
    for (const k of f.kids) {
      if (k[2] !== victim.id && k[3] !== victim.id) continue;
      const c = colById(s, k[0]);
      if (alive(c) && stageOf(c) !== 'adult') entryOf(s, c.id)[K.LOST]++;
    }
  }
  if (r) for (const e of r.k) if (e[K.MID] === victim.id) { e[K.MID] = -1; e[K.MSK] = -1; }
}
/** The work XP hook around base: an apprentice beside their master gains apprenticePct of the master's XP in that skill. */
export const childXp = (base) => (s, col, skillId, ticks = 1) => {
  const res = base ? base(s, col, skillId, ticks) : 0;
  if (!base || !child2On()) return res;
  const r = childRec(s);
  if (!r || !r.k.length) return res;
  const si = SKI(skillId);
  for (const e of r.k) {
    if (e[K.MID] !== col.id || e[K.MSK] !== si) continue;
    const t = colById(s, e[0]);
    if (!alive(t) || !sameZ(t, col) || !mayLearnTrade(s, t) || cheb(colTile(t), colTile(col)) > CHILD2.apprenticeR) continue;
    const t100 = lawScale(s, 'learnPct', ticks * CHILD2.apprenticePct), share = Math.floor(t100 / 100) + (hash3(t.id, s.tick, ticks + 0xa9) % 100 < t100 % 100 ? 1 : 0);
    if (share > 0) base(s, t, skillId, share);
  }
  return res;
};
const wrapFallback = (base) => (s, col) => {
  const r = base ? base(s, col) : null;
  if (r || !child2On()) return r;
  return childJob(s, col);
};
const wrapSchedule = (base) => (s, col) => {
  const r = base ? base(s, col) : null;
  if (r || !child2On()) return r;
  return teachJob(s, col);
};
/** Install (idempotent; after installNeedJobs and installFamily, whose hooks it wraps). */
export function installChildhood() {
  const h = workHooks();
  if (!h.xp || !h.xp.child2) { const xp = childXp(h.xp); xp.child2 = true; xp.base = h.xp; setWorkHooks({ xp }); }
  const th = thinkHooks();
  const up = {};
  if (!th.fallback || !th.fallback.child2) { const f = wrapFallback(th.fallback); f.child2 = true; f.base = th.fallback; up.fallback = f; }
  if (!th.schedule || !th.schedule.child2) { const f = wrapSchedule(th.schedule); f.child2 = true; f.base = th.schedule; up.schedule = f; }
  if (Object.keys(up).length) setThinkHooks(up);
  if (!BUS.kill.includes(childKill)) BUS.kill.push(childKill);
}
