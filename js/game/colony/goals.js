// v0.9 GOL: hold-wide goals (owner GOL). Every rule runs only while GOALS2 is on (js/game/core/flags.js; tests and the
// debug URL ?goals2=1 force it with setGoals2). With it off the system does nothing, the `gol2` command refuses and no
// record is made, so every hold plays and hashes as before. Data: js/data/goals.js (GOALS2 balance, GOALS, CRAFT_SKILLS).
//
// Goals are optional milestones (a great hall, a hundred souls, deep delvers, three generations...). None is required,
// none locks anything and none ends the game. The player browses them in Hold > Goals and may pin up to GOALS2.pinCap;
// the first pinned goal shows a small progress chip in the top bar (js/ui/goalsui.js).
//   - progress: MEASURES[row.m](s, row) reads records the hold already keeps (pure, never creates a record);
//   - the check: once per in-game hour (goalsSystem, slot 'colony'), the next goal not yet reached in list order is
//     measured (round robin), and the pinned ones too; a measure at or over row.n reaches the goal;
//   - well fed: the same hourly step notes whether anyone is Hungry, Ravenous or Starving; a season watched from its first
//     day with no one hungry counts one season of plenty;
//   - reaching: once only, the Goals list keeps the day; a Chronicle line (gol2_chron_reached), the hold-wide good
//     thought gol2_reached for every living colonist, renown in row.dom (row.rn points); a pinned goal is unpinned.
// Saved state (plain JSON, created lazily on the first hourly check with the flag on):
//   s.colony.goals2 = { v: 1, at: next list index, p: [progress by list index], done: [[id, day]], pin: [ids],
//                       wf: [season index, hungry seen 0|1, watched from the start 0|1], wfn: seasons of plenty }
// Determinism: no rng; lists in data order; scans in id or index order; integer arithmetic only.

import { GOALS2 as GOALS2_ON } from '../core/flags.js';
import { TICKS_PER_HOUR, DAYS_PER_SEASON, DAYS_PER_YEAR, dayOf } from '../core/time.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier, hasApplier } from '../core/commands.js';
import { addChron } from './chronicle.js';
import { addRenown } from './renown.js';
import { lifetime } from './ledger.js';
import { computeWealth } from './wealth.js';
import { goodwill, GOODWILL_IDS } from './factions.js';
import { warsOf } from './war.js';
import { structDef } from '../world/defs.js';
import { addThoughtAll } from '../people/mood.js';
import { headCount, familyRec } from '../people/family.js';
import { skillIndex } from '../people/skills.js';
import { totals } from '../work/items.js';
import { engrRec } from '../work/engrave.js';
import { roomInfo } from '../world/rooms.js';
import { depthOf } from '../threat/know.js';
import { GOALS2, GOALS, CRAFT_SKILLS } from '../../data/goals.js';
// ---- v0.9.4 W9-SHIP glue: battles won (CMB), named masterworks (WSH), the treasury (ECO) ----
import { battlesRec } from '../threat/battlelog.js';
import { wsh2Rec } from '../work/repair.js';
import { colonyCoins } from './trade.js';

let FORCE = null;
/** Is GOALS2 on (the flag, or a test or debug override)? */
export const goals2On = () => (FORCE === null ? GOALS2_ON : FORCE);
/** Tests and ?goals2=1: force on (true) or off (false); null follows the flag. */
export function setGoals2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { const q = new URLSearchParams(location.search); if (q.get('goals2') === '1') setGoals2(true); } catch (_) { /* no URL */ }
}

const INDEX = Object.freeze(Object.fromEntries(GOALS.map((g, k) => [g.id, k])));
/** The goal row of an id, or null. */
export const goalRow = (id) => (typeof id === 'string' && id in INDEX ? GOALS[INDEX[id]] : null);
const seasonIdx = (tick) => Math.floor(dayOf(tick) / DAYS_PER_SEASON);
const HUNGER = Object.freeze(['hungry', 'ravenous', 'starving']);

// ---- the record ------------------------------------------------------------------------------------------------
/** The record, or null (never created by a read). */
export const goalsRec = (s) => (s && s.colony && s.colony.goals2) || null;
function ensureRec(s) {
  let r = s.colony.goals2;
  if (!r || typeof r !== 'object') {
    const d = dayOf(s.tick);
    r = s.colony.goals2 = { v: 1, at: 0, p: GOALS.map(() => 0), done: [], pin: [], wf: [seasonIdx(s.tick), 0, d % DAYS_PER_SEASON === 0 ? 1 : 0], wfn: 0 };
  }
  if (!Array.isArray(r.p)) r.p = [];
  while (r.p.length < GOALS.length) r.p.push(0);   // goals added by a later version start at 0
  if (!Array.isArray(r.done)) r.done = [];
  if (!Array.isArray(r.pin)) r.pin = [];
  if (!Array.isArray(r.wf)) r.wf = [seasonIdx(s.tick), 0, 0];
  if (!Number.isInteger(r.wfn)) r.wfn = 0;
  if (!Number.isInteger(r.at)) r.at = 0;
  return r;
}
/** The day goal `id` was reached, or -1. */
export function reachedDay(s, id) {
  const r = goalsRec(s);
  if (!r) return -1;
  for (const e of r.done) if (e[0] === id) return e[1] | 0;
  return -1;
}
export const isPinned = (s, id) => { const r = goalsRec(s); return !!r && r.pin.includes(id); };

// ---- the measures (pure reads) ---------------------------------------------------------------------------------
const alive = (c) => c && !(c.hp && c.hp.dead);
function skilled(s, lvl) {
  const ix = CRAFT_SKILLS.map(skillIndex).filter((i) => i >= 0);
  let n = 0;
  for (const c of s.col) {
    if (!alive(c) || !c.sk) continue;
    if (ix.some((i) => c.sk[i] && (c.sk[i][0] | 0) >= lvl)) n++;
  }
  return n;
}
/** Rooms of role `role` at tier Fine or better (id order): their roomInfo rows. */
function fineRooms(s, role) {
  const out = [], rooms = (s.rt && s.rt.rooms) || [];
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    const info = roomInfo(s, id);
    if (info && info.role === role && info.tierIdx >= GOALS2.fineTier) out.push(info);
  }
  return out;
}
/** Seats in a room: finished furniture with the 'seat' flag (a bench seats its cap). */
function seatsIn(s, info) {
  let n = 0;
  for (const id of info.contents) {
    const b = s.bld[id];
    if (!b) continue;
    const d = structDef(b.def);
    if (d && Array.isArray(d.flags) && d.flags.includes('seat')) n += Math.max(1, d.cap | 0);
  }
  return n;
}
function generations(s) {
  const kids = familyRec(s).kids || [];
  const gen = new Map();
  // kids are sorted by colId and a child's id is always above its parents', so one pass in order settles each depth
  for (const k of kids) {
    let g = 1;
    for (const p of [k[2], k[3]]) if (Number.isInteger(p) && p >= 0) g = Math.max(g, gen.get(p) || 1);
    gen.set(k[0], g + 1);
  }
  let best = 1;
  for (const k of kids) best = Math.max(best, gen.get(k[0]) || 1);
  return s.col.some(alive) || kids.length ? best : 0;
}
function bridges(s) {
  let n = 0;
  for (const b of s.bld) if (b && b.st === 'done' && typeof b.def === 'string' && b.def.startsWith('bridge')) n++;
  return n;
}
function peace(s) {
  let wars = [];
  try { wars = warsOf(s) || []; } catch (_) { wars = []; }
  if (wars.length) return 0;
  let n = 0;
  for (const f of GOODWILL_IDS) if (goodwill(s, f) >= GOALS2.friendly) n++;
  return n;
}

/** Measure name -> fn(s, row) -> the current count. */
export const MEASURES = Object.freeze({
  years: (s) => Math.floor(dayOf(s.tick) / DAYS_PER_YEAR),
  pop: (s) => headCount(s),
  born: (s) => (familyRec(s).kids || []).length,   // children (the ledger's 'born' counts animals)
  wellfed: (s) => { const r = goalsRec(s); return r ? r.wfn | 0 : 0; },
  master: (s) => skilled(s, GOALS2.masterLvl),
  grand: (s) => skilled(s, GOALS2.grandLvl),
  masterworks: (s) => lifetime(s, 'masterworks'),
  artifacts: (s) => lifetime(s, 'artifacts'),
  bridges,
  raids: (s) => lifetime(s, 'raidsRepelled'),
  researched: (s) => lifetime(s, 'researched'),
  tamed: (s) => lifetime(s, 'tamed'),
  depth: (s) => depthOf(s).deepest,
  caverns: (s) => depthOf(s).caverns,
  dining: (s) => { let best = 0; for (const info of fineRooms(s, 'dining')) best = Math.max(best, seatsIn(s, info)); return best; },
  finebeds: (s) => fineRooms(s, 'bedroom').length,
  temple: (s) => (fineRooms(s, 'temple').length ? 1 : 0),
  cutgems: (s) => totals(s, 'cutgem'),
  books: (s) => totals(s, 'book'),
  engraved: (s) => { const r = engrRec(s); return r && Array.isArray(r.list) ? r.list.length : 0; },
  peace,
  wealth: (s) => computeWealth(s).total | 0,
  generations,
  tier: (s) => s.colony.tier | 0,
  // v0.9.4 W9-SHIP glue
  battles: (s) => { const b = battlesRec(s); return b ? b.won | 0 : 0; },
  namedmw: (s) => { const r = wsh2Rec(s); return r && Array.isArray(r.mw) ? r.mw.length : 0; },
  coins: (s) => colonyCoins(s) | 0,
});
/** The current count of goal row g (0 when its measure cannot be read). */
export function measure(s, g) {
  const fn = MEASURES[g.m];
  if (!fn) return 0;
  try { const v = fn(s, g); return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0; } catch (_) { return 0; }
}

// ---- reaching --------------------------------------------------------------------------------------------------
function reach(s, r, g) {
  if (r.done.some((e) => e[0] === g.id)) return false;
  const day = dayOf(s.tick);
  r.done.push([g.id, day]);
  const k = r.pin.indexOf(g.id);
  if (k >= 0) r.pin.splice(k, 1);
  addChron(s, 'goal', 'gol2_chron_reached', { id: g.id, goal: g.name });
  addThoughtAll(s, 'gol2_reached');
  addRenown(s, g.dom, g.rn | 0);
  return true;
}
/** Measure goal index k, store its progress; reach it when the count is there. True when reached now. */
function check(s, r, k) {
  const g = GOALS[k];
  if (!g || r.done.some((e) => e[0] === g.id)) return false;
  const v = measure(s, g);
  r.p[k] = Math.min(v, g.n);
  return v >= g.n ? reach(s, r, g) : false;
}
function wellFedStep(s, r) {
  const now = seasonIdx(s.tick);
  if (now !== r.wf[0]) {
    if (r.wf[2] === 1 && r.wf[1] === 0 && s.col.some(alive)) r.wfn = (r.wfn | 0) + 1;
    r.wf = [now, 0, 1];
  }
  if (r.wf[1]) return;
  for (const c of s.col) {
    if (!alive(c) || !Array.isArray(c.thoughts)) continue;
    if (c.thoughts.some((t) => HUNGER.includes(t[0]))) { r.wf[1] = 1; return; }
  }
}
/** Tick system (slot 'colony'): once an hour, the hunger watch, the next goal in turn and the pinned goals. */
export function goalsSystem(s) {
  if (!goals2On() || !s.colony || s.tick % TICKS_PER_HOUR !== 0) return [];
  const r = ensureRec(s), out = [];
  wellFedStep(s, r);
  const n = GOALS.length;
  for (let step = 0; step < n; step++) {
    const k = ((r.at | 0) + step) % n;
    if (r.done.some((e) => e[0] === GOALS[k].id)) continue;
    r.at = (k + 1) % n;
    if (check(s, r, k)) out.push(GOALS[k].id);
    break;
  }
  for (const id of r.pin.slice()) { const k = INDEX[id]; if (k !== undefined && check(s, r, k)) out.push(id); }
  return out;
}

// ---- pins (the gol2 command) -----------------------------------------------------------------------------------
/** Pin or unpin goal `id`: { ok } or { ok: false, reason }. */
export function pinGoal(s, id, on) {
  if (!goals2On()) return { ok: false, reason: 'goals are not on' };
  const k = INDEX[id];
  if (k === undefined) return { ok: false, reason: 'no such goal' };
  const r = ensureRec(s);
  const at = r.pin.indexOf(id);
  if (!on) { if (at >= 0) r.pin.splice(at, 1); return { ok: true }; }
  if (at >= 0) return { ok: true };
  if (r.done.some((e) => e[0] === id)) return { ok: false, reason: 'already reached' };
  if (r.pin.length >= GOALS2.pinCap) return { ok: false, reason: 'pinned enough' };
  r.pin.push(id);
  check(s, r, k);   // the chip shows a fresh count at once
  return { ok: true };
}
const goalCmd = (s, c) => pinGoal(s, c.id, c.op === 'pin');

// ---- views (read only) -----------------------------------------------------------------------------------------
/**
 * The Goals list: rows in data order { id, tier, name, text, icon, have, n, day (-1 not reached), pinned }.
 * live: measure each open goal now (the list sheet); else the stored progress (the chip).
 */
export function goalsView(s, live = true) {
  const r = goalsRec(s);
  return GOALS.map((g, k) => {
    const day = reachedDay(s, g.id);
    const have = day >= 0 ? g.n : Math.min(g.n, live ? measure(s, g) : (r && r.p[k]) | 0);
    return { id: g.id, tier: g.tier, name: g.name, text: g.text, icon: g.icon, have, n: g.n, day, pinned: !!r && r.pin.includes(g.id) };
  });
}
/** The top bar chip: the first pinned goal { id, name, icon, have, n }, or null. Reads the stored progress. */
export function pinnedChip(s) {
  const r = goalsRec(s);
  if (!goals2On() || !r || !r.pin.length) return null;
  const k = INDEX[r.pin[0]];
  if (k === undefined) return null;
  const g = GOALS[k];
  return { id: g.id, name: g.name, icon: g.icon, have: Math.min(g.n, r.p[k] | 0), n: g.n };
}
/** Goals reached so far (count). */
export const reachedCount = (s) => { const r = goalsRec(s); return r ? r.done.length : 0; };

// ---- install ---------------------------------------------------------------------------------------------------
/** Register the hourly system and the gol2 command (both inert while GOALS2 is off). */
export function installGoals2() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'goals2')) registerSystem('colony', 'goals2', goalsSystem, 147);
  if (!hasApplier('gol2')) registerApplier('gol2', goalCmd);
}
