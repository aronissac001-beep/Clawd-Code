// Mood and thoughts (doc 4.5). Owner F. Provisional API; off in Stage 1a, on from 1b.
//
// col.thoughts = [[id, ticksLeft, stack]] (C2). ticksLeft -1 = a condition thought that lasts while
// its cause holds (the caller removes it); otherwise it counts down and expires at 0.
// col.mood is fixed point 0..100 x FIX. Target = moodBase + 'mood.base' trait points + the sum of
// active thought values (a stacked thought counts value x (1 + (stack - 1) x decay%)).
// Every NEEDS.moodSmoothEvery ticks mood moves a quarter of the gap toward the target, rounded
// away from zero and at least 1 (a -20 shock lands three-quarters of the way in about 30 game minutes).
//
// W4.2 (EMBERCROWN-WORLD.md 4.2, 4.3): the ten peoples. Every rule reads the ancestry through needs.js ancOf / p2Of
// (the new peoples always, the four old ones while PEOPLES2 is on), so a legacy colonist feels none of them.
//   Mood scale    the sum of thought values x the 'mood.scale' modifier (Greyborn x0.5), before the base.
//   Extra needs   the sky, damp and heat need thoughts (js/data/needs.js extraNeed thresholds) as conditions.
//   peopleHour    (hourly with the surroundings) the comfort and quirk thoughts of a people:
//                 close ceilings (Murrow: a room of 9 tiles or fewer +3, a Grand hall -3), sun glare (Lamplost:
//                 open sky by day, -4 and -20 % work), surface work in the rain (Deepforge), the preferred depth
//                 band (+2 while bedded in it, -2 four or more bands away), the build style (the bedroom, else
//                 the room they stand in, matches build.roomTag or is walled mostly in build.mats) and
//                 "Uneasy around the grey" near a Greyborn (unless Reverence <= -1).
//   ancWorkPct    the work percent of a people (glare, work.dark in the dark, their own lantern): skills.js
//                 workSpeed multiplies it in (on request).

import { FIX } from '../core/schema.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { bldById } from '../core/state.js';
import { isBurning, fuelEnabled } from '../world/fuel.js';
import { bal, def, all, traitPct } from './defs.js';
import { NEED, activeNeeds } from './needs.js';
import { pain } from './health.js';
import { surroundings } from './surround.js';
import { stage2 } from './defs.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { tempAt } from '../world/terrain.js';
import { colTile } from '../work/reserve.js';
import { psyOf, thoughtPct, onThought, personalityHour, personalityDay, heatConditions, facetOf } from './personality.js';
import { p2Of, ancOf, ancPct, mods2Pct, extraNeeds, xneedOf, heatNear, HEAT_DEFS } from './needs.js';
import { traitFlag } from './defs.js';
import { skyOpen, raining } from '../world/weather.js';
import { roomInfoAt, roomTiles } from '../world/rooms.js';
import { stoneName } from '../world/defs.js';
import { phaseOf } from '../core/time.js';
import { W, PLANE, TER, TER_WATER, idx, zS } from '../core/grid.js';
import { curToil } from '../work/jobs.js';
import { LEVELS, bandOfRel } from '../../data/levels.js';
import { registerSubMigration } from '../core/state.js';
import { BUS } from '../core/bus.js';
import { structDef, sizeOf } from '../world/defs.js';
import { getKey } from './peoplerec.js';
import { lawEffect } from '../city/citymod.js';
import { TALK2 } from '../core/flags.js';   // v0.8 SOC

export const MOOD_MAX = 100 * FIX;
const clampMood = (v) => (v < 0 ? 0 : v > MOOD_MAX ? MOOD_MAX : v);

// ---- v0.8 SOC (talk and thoughts): a thought's cause ----
// While TALK2 is on a caller may pass a cause, kept as the entry's 4th field: [talkKind, otherColId, topic] (people/talk.js
// indexes into js/data/talk.js TALK_KINDS and TOPICS; js/ui/thoughtsui.js words it). A refresh with no cause keeps the
// old one. With TALK2 off the cause is never stored, so entries stay [id, ticksLeft, stack] and hash as before.
let CAUSE_FORCE = null;
const causesOn = () => (CAUSE_FORCE === null ? TALK2 : CAUSE_FORCE);
/** people/talk.js setTalk2: store causes (true / false), or null for the flag. */
export function setThoughtCauses(on) { CAUSE_FORCE = on === null || on === undefined ? null : !!on; }
/** The cause of a thought entry, or null. */
export const causeOf = (entry) => (entry && Array.isArray(entry[3]) ? entry[3] : null);

/** Add (or refresh, or stack) a thought by id. Unknown ids are ignored (returns false). cause: v0.8 SOC, see above. */
export function addThought(s, col, id, cause = null) {
  const d = def('thought', id);
  if (!d) return false;
  const ticks = d.durationH > 0 ? d.durationH * TICKS_PER_HOUR : -1;
  const keep = cause && causesOn() ? cause : null;
  for (const t of col.thoughts) {
    if (t[0] !== id) continue;
    t[1] = ticks;
    if (d.stack) t[2] = Math.min(d.stack.max, t[2] + 1);
    if (keep) t[3] = keep;
    onThought(s, col, id, d);
    return true;
  }
  col.thoughts.push(keep ? [id, ticks, 1, keep] : [id, ticks, 1]);
  onThought(s, col, id, d);
  return true;
}
export function removeThought(col, id) {
  const i = col.thoughts.findIndex((t) => t[0] === id);
  if (i >= 0) col.thoughts.splice(i, 1);
  return i >= 0;
}
export const hasThought = (col, id) => col.thoughts.some((t) => t[0] === id);

/** Mood points (x FIX) of one thought entry. */
export function thoughtValue(entry) {
  const d = def('thought', entry[0]);
  if (!d) return 0;
  const k = entry[2] | 0;
  const pct = d.stack && k > 1 ? 100 + (k - 1) * d.stack.decay : 100;
  return Math.trunc((d.value * FIX * pct) / 100);
}
/**
 * Mood points (x FIX) of one thought entry for this colonist (Z2, 3.2): the entry's value x the personality
 * percent (Fancy on room and beauty thoughts, Reverence, the values on v_* tags; personality.js thoughtPct).
 */
export function thoughtValueFor(s, col, entry, psy = stage2() ? psyOf(s, col) : null) {
  const v = thoughtValue(entry);
  if (!psy || !v) return v;
  const pct = thoughtPct(psy, def('thought', entry[0]));
  return pct === 100 ? v : Math.trunc((v * pct) / 100);
}
/** The mood the colonist is heading for (x FIX). */
export function moodTarget(s, col) {
  let v = (bal('needs').moodBase || 50) * FIX + (traitPct(col, 'mood.base') - 100) * FIX;
  const psy = stage2() ? psyOf(s, col) : null;
  let sum = 0;
  for (const t of col.thoughts) sum += thoughtValueFor(s, col, t, psy);
  const sc = traitPct(col, 'mood.scale');   // W4.2: Greyborn feel every thought at half
  return clampMood(v + (sc === 100 ? sum : Math.trunc((sum * sc) / 100)));
}
/** One smoothing step: a quarter of the gap, rounded away from zero, at least 1. */
export function smoothStep(mood, target) {
  const gap = target - mood;
  if (gap === 0) return mood;
  const q = gap > 0 ? Math.ceil(gap / 4) : Math.floor(gap / 4);
  return clampMood(mood + q);
}

/** Give every living colonist a thought (colony events: a raid repelled, a death). */
export function addThoughtAll(s, id, exceptId = -1) {
  let n = 0;
  for (const c of s.col) if (!c.hp.dead && c.id !== exceptId && addThought(s, c, id)) n++;
  return n;
}
/** Make condition thought `id` present (on) or absent (off). */
function setCondition(s, col, id, on) {
  const has = hasThought(col, id);
  if (on && !has) addThought(s, col, id);
  else if (!on && has) removeThought(col, id);
}

/**
 * Condition thoughts (durationH 0) follow the state (Stage 1b): per active need the thought of the
 * lowest threshold that holds (Hungry < 25, Ravenous < 10, Starving at 0; Tired, Exhausted; Uneasy,
 * Dread, Terror); in pain (untended damage >= NEEDS.painThought). (v0.6.2: no Hearth burning or cold.)
 */
export function refreshConditions(s, col) {
  for (const id of activeNeeds()) {
    const d = def('need', id);
    if (!d || !d.thoughts || !d.thoughts.length) continue;
    const v = col.need[NEED[id]];
    let pick = null, lo = Infinity;
    for (const r of d.thoughts) if (v < r.below * FIX && r.below < lo) { lo = r.below; pick = r.thought; }
    for (const r of d.thoughts) setCondition(s, col, r.thought, r.thought === pick);
  }
  if (p2Of(col)) for (const id of extraNeeds(col)) {   // W4.2: sky, damp, heat
    const d = def('extraNeed', id), v = xneedOf(col, id);
    if (!d || v === null) continue;
    let pick = null, lo = Infinity;
    for (const r of d.thoughts) if (v < r.below * FIX && r.below < lo) { lo = r.below; pick = r.thought; }
    for (const r of d.thoughts) setCondition(s, col, r.thought, r.thought === pick);
  }
  if (def('thought', 'in_pain')) setCondition(s, col, 'in_pain', pain(col) >= (bal('needs').painThought || 15));
  lawMood(s, col);
  // Z2 (2.6): Sweltering and Heatstroke from the temperature where they stand
  if (stage2() && s.rt && s.rt.heat) heatConditions(s, col, tempAt(s, colTile(col)), bal('needs').moodSmoothEvery || 60);
}
/** What the laws in force do to everyone's mood (moodAdd), as one thought that says so: a stack of single points. */
function lawMood(s, col) {
  const v = lawEffect(s, 'moodAdd'), id = v > 0 ? 'laws_kind' : v < 0 ? 'laws_hard' : null, th = col.thoughts;
  for (let i = th.length - 1; i >= 0; i--) if ((th[i][0] === 'laws_kind' || th[i][0] === 'laws_hard') && th[i][0] !== id) th.splice(i, 1);
  if (!id || !def('thought', id)) return;
  const e = th.find((x) => x[0] === id), k = Math.abs(v);
  if (e) { e[1] = -1; e[2] = k; } else th.push([id, -1, k]);
}
let conditionsOn = false;
/** Turn condition-thought upkeep on (installPeople with needs and mood, Stage 1b). */
export function setConditionThoughts(on) { conditionsOn = !!on; }

// ---- Amortised mood (City C2.4, EMBERCROWN-CITY.md 3.3 #5; only at s.rules >= 2) -------------------------------
// At rules 1 every colonist ages thoughts and smooths mood together every moodSmoothEvery (60) ticks, and the
// personality day runs on the midnight tick. At rules 2 the system runs every 60 / MOOD_SLOTS (1) ticks and takes a
// 1/60 of the hold each time (the colonists with id % MOOD_SLOTS == the slot), so each colonist still steps every 60 ticks,
// at its own phase; its hourly step (surroundings, personality, people) keeps the same id stagger within its phase;
// the personality day moves to hour 4, off the midnight tick (the C2.1 daily stagger: hours 1-3 are taken).
export const MOOD_SLOTS = 60, PSY_DAY_HOUR = 4;
const amortised = (s) => (s.rules | 0) >= 2;
/** One colonist's mood step (every: the ticks since its last step; ph: its phase within the cycle). */
function moodStepCol(s, col, every, ph) {
  if (conditionsOn) refreshConditions(s, col);
  let w = 0;
  for (let r = 0; r < col.thoughts.length; r++) {
    const t = col.thoughts[r];
    if (t[1] > 0) { t[1] -= every; if (t[1] <= 0) continue; }
    col.thoughts[w++] = t;
  }
  col.thoughts.length = w;
  // Stage 2: rooms, surroundings, traits, people and the body, once a game hour (staggered by id)
  if (conditionsOn && stage2() && (s.tick - ph + col.id * every) % (10 * every) === 0) { surroundings(s, col); personalityHour(s, col); peopleHour(s, col); if (reachOn(s)) reachHour(s, col); }
  col.mood = smoothStep(col.mood, moodTarget(s, col));
}

/** Tick system (slot 'mood'): every moodSmoothEvery ticks, age thoughts and smooth mood. */
export function moodSystem(s) {
  const every = bal('needs').moodSmoothEvery || 60;
  if (amortised(s)) {
    const sub = Math.max(1, Math.floor(every / MOOD_SLOTS));
    if (s.tick % sub !== 0) return;
    if (conditionsOn && stage2() && s.tick % TICKS_PER_DAY === PSY_DAY_HOUR * TICKS_PER_HOUR) personalityDay(s);
    const slot = Math.floor((s.tick % every) / sub);
    if (slot >= MOOD_SLOTS) return;
    const ph = slot * sub;
    for (const col of s.col) if (!col.hp.dead && col.id % MOOD_SLOTS === slot) moodStepCol(s, col, every, ph);
    return;
  }
  if (s.tick % every !== 0) return;
  // Z2 (3.2): personality records, life goals and the seasonal memories, once a game day
  if (conditionsOn && stage2() && s.tick % TICKS_PER_DAY < every) personalityDay(s);
  for (const col of s.col) if (!col.hp.dead) moodStepCol(s, col, every, 0);
}

// ---- The ten peoples (W4.2) ------------------------------------------------------------------------------------
/** A room of `n` tiles or fewer is snug (Murrow); one of GRAND_TILES or more, or of Grand tier or better, is a grand hall. */
export const SNUG_TILES = 9, GRAND_TILES = 30, GREY_R = 5, FAR_BANDS = 4;
const GRAND_TIERS = Object.freeze(['grand', 'majestic']);
const bandIdx = (z) => LEVELS.indexOf(bandOfRel((z | 0) - zS));
const waterAt = (s, i) => TER_WATER[s.L.terrain[i]] === 1 || (!!s.L.fluid && s.L.fluid[i] > 0);
/** Share (0-100) of the room's bounding walls (built walls and bare rock) made of one of `mats`; -1 with fewer than 4. */
export function wallShare(s, roomId, mats) {
  const a = s.rt.room, occ = s.rt.occ, L = s.L, seen = new Set();
  let n = 0, hit = 0;
  for (const i of roomTiles(s, roomId)) {
    const x = i % W;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (j < 0 || j >= a.length || a[j] === roomId || seen.has(j)) continue;
      seen.add(j);
      let m = null;
      if (occ && occ[j] >= 0) { const b = s.bld[occ[j]]; if (b && b.st === 'done' && b.mat) m = b.mat; }
      else if (L.terrain[j] === TER.ROCK) m = stoneName(L.mat[j]);
      if (!m) continue;
      n++;
      if (mats.includes(m)) hit++;
    }
  }
  return n < 4 ? -1 : Math.floor((hit * 100) / n);
}
/** Room tags a people's build style can name (4.3; B's rooms.js may add `tags` to roomInfo, read first). */
const ROOM_TAGS = {
  dining_decent: (s, info) => info.role === 'dining' && info.tierIdx >= 2,
  forge_near: (s, info) => info.contents.some((id) => { const b = bldById(s, id); return !!b && b.def !== 'hearth' && HEAT_DEFS.includes(b.def) && isBurning(s, b); }),
  burrow: (s, info, rec) => rec.n <= SNUG_TILES && !!rec.roofed,
  bath: (s, info) => roomTiles(s, info.id).some((i) => waterAt(s, i)),
  long_hall: (s, info, rec) => { const w = rec.x1 - rec.x0 + 1, h = rec.y1 - rec.y0 + 1; return rec.n >= 20 && Math.max(w, h) >= 2 * Math.min(w, h); },
  lit_gallery: (s, info, rec) => !!rec.under && info.stats.light >= 50,
  hearth_niche: (s, info, rec, col) => { const b = col.bed !== null ? bldById(s, col.bed) : null; return !!b && !!heatNear(s, idx(b.x, b.y, b.z | 0), 3); },
};
/** Does the room match the people's build style (roomTag, or walls mostly of build.mats)? */
export function buildMatch(s, col, info, build) {
  if (!info || !build) return false;
  const rec = s.rt.rooms[info.id];
  if (!rec) return false;
  if (build.roomTag && ((info.tags && info.tags.includes(build.roomTag)) || (ROOM_TAGS[build.roomTag] && ROOM_TAGS[build.roomTag](s, info, rec, col)))) return true;
  return !!(build.mats && build.mats.length) && wallShare(s, info.id, build.mats) >= 50;
}
/** Is the colonist dazzled (a glare people under the open sky by day)? */
export const glared = (s, col) => ancPct(col, 'glare.sun') < 100 && phaseOf(s.tick) === 'day' && skyOpen(s, colTile(col));
/** The hourly thoughts of the ten peoples (4.2, 4.3). */
export function peopleHour(s, col) {
  // Uneasy around the grey (Greyborn, 4.3): anyone not Greyborn near one, unless they scorn the old powers
  const greyT = 'uneasy_grey';
  if (def('thought', greyT)) {
    const R = GREY_R * 32;
    const near = col.anc !== 'greyborn' && s.col.some((o) => o !== col && o.anc === 'greyborn' && !o.hp.dead && (o.z | 0) === (col.z | 0) && Math.abs(o.x - col.x) <= R && Math.abs(o.y - col.y) <= R && p2Of(o));
    setCondition(s, col, greyT, near && (!stage2() || facetOf(s, col, 'reverence') > -1));
  }
  if (!p2Of(col)) return;
  const i = colTile(col), info = roomInfoAt(s, i), rec = info ? s.rt.rooms[info.id] : null, th = ancOf(col, 'thoughts');
  // close ceilings (Murrow)
  if (th.small) setCondition(s, col, th.small, !!rec && rec.n <= SNUG_TILES);
  if (th.grand) setCondition(s, col, th.grand, !!rec && (rec.n >= GRAND_TILES || GRAND_TIERS.includes(info.tier)));
  // sun glare (Lamplost)
  if (th.glare) setCondition(s, col, th.glare, glared(s, col));
  // surface work in the rain (Deepforge)
  if (th.rain_work) { const t = curToil(col.job); setCondition(s, col, th.rain_work, !!t && (t.t === 'work' || t.t === 'useBench') && raining(s) && skyOpen(s, i)); }
  // the preferred depth band: bedded in it +2, far from it -2
  const band = ancOf(col, 'band'), bed = col.bed !== null ? bldById(s, col.bed) : null;
  if (band) {
    const want = LEVELS.findIndex((b) => b.id === band), at = bed ? bandIdx(bed.z) : -1;
    setCondition(s, col, 'band_home', at >= 0 && at === want);
    setCondition(s, col, 'band_wrong', at >= 0 && want >= 0 && Math.abs(at - want) >= FAR_BANDS);
  }
  // the build style: the bedroom, else the room they stand in
  const build = ancOf(col, 'build');
  if (build && build.thought) {
    const bi = bed ? roomInfoAt(s, idx(bed.x, bed.y, bed.z | 0)) : null;
    setCondition(s, col, build.thought, buildMatch(s, col, bi || info, build));
  }
}
/** Work percent (100 = x1) of the colonist's people now (skills.js workSpeed multiplies it in, on request). */
export function ancWorkPct(s, col) {
  if (!p2Of(col)) return 100;
  let p = 100;
  if (glared(s, col)) p = Math.floor((p * ancPct(col, 'glare.sun')) / 100);
  const lvl = s.rt.light ? s.rt.light[colTile(col)] : 3;
  if (lvl === 0) {
    const wd = mods2Pct(col, 'work.dark');
    if (wd !== 100) p = Math.floor((p * wd) / 100);
    // their own lantern (Lamplost): the dark costs them nothing (skills.js took darkWorkPct off)
    if (ancOf(col, 'light') > 0 && !traitFlag(col, 'work.dark')) p = Math.floor((p * 100) / ((bal('skill').darkWorkPct) || 80));
  }
  return p;
}

// ---- Service reach (City C4.6b, EMBERCROWN-CITY.md 8.6) -------------------------------------------------------------
// Wells, shrines and temples (and a creed's altar), watch posts and news boards carry `reach: { svc, r }` (G's
// structures/*.js rows). A home is the room of a colonist's bed (the bed's own tile when it stands outdoors). A home is
// within a building's reach when the Chebyshev gap between the room's bounds and the building's footprint, plus
// REACH_LEVEL tiles per level apart, is at most r. Outside every well: "No well near home"; outside every faith building
// that serves their creed (a shrine or temple serves every creed, an altar only its own; no creed: any): "No shrine near
// home"; outside every watch post: "No watch near home" (and colony/justice.js pettyCrime reads the same). Small
// condition thoughts, set in the hourly step.
// Cost: the services of a room are worked out once per room and kept until the rooms change (B's rooms pass makes a new
// rt.rooms) or a reach building is finished or removed (BUS.built / BUS.removed) or s.bld grows: no per-tick cost.
// Gate (the legacy-hash rule): only a hold with s.colony.reach = { v } (the 'reach' sub-migration once ERAS2 is on, a new
// hold under ERAS2 from js/main.js ensureReach, tests). Nothing else is saved: the cache lives in a WeakMap, never in s.
export const REACH_V = 1, REACH_LEVEL = 4;
export const REACH_SVCS = Object.freeze(['water', 'faith', 'watch', 'news']);
export const REACH_THOUGHT = Object.freeze({ water: 'home_no_well', faith: 'home_no_shrine', watch: 'home_no_watch' });
export const reachOn = (s) => !!(s && s.colony && s.colony.reach);
/** The reach record (created once; tests and a new hold under ERAS2). */
export function ensureReach(s) {
  if (!s || !s.colony) return null;
  if (!s.colony.reach || typeof s.colony.reach !== 'object') s.colony.reach = { v: REACH_V };
  return s.colony.reach;
}
// C4.6b: an old hold keeps services in reach on load once ERAS2 is on (core/state.js runSubMigrations; dark until C4.7)
registerSubMigration('reach', (s) => { if (!s.colony || s.colony.reach) return false; ensureReach(s); return true; }, { flag: 'ERAS2', order: 70 });

const REACH_GEN = new WeakMap(), REACH_CACHE = new WeakMap();
const reachDef = (b) => { if (!b) return null; const d = structDef(b.def); return d && d.reach && REACH_SVCS.includes(d.reach.svc) && d.reach.r > 0 ? d : null; };
function onReachChange(s, b) { if (reachDef(b)) REACH_GEN.set(s, (REACH_GEN.get(s) | 0) + 1); }
if (!BUS.built.includes(onReachChange)) BUS.built.push(onReachChange);
if (!BUS.removed.includes(onReachChange)) BUS.removed.push(onReachChange);
/** The creed altar def ids (a creed row's `shrine`), read once. */
let ALTARS = null;
function altarIds() {
  if (ALTARS) return ALTARS;
  const o = new Set();
  try { for (const c of all('creed')) if (c && c.shrine) o.add(c.shrine); } catch (_) { /* no creed data */ }
  return (ALTARS = o);
}
/** Finished reach buildings: [{ key ('water', 'faith', 'faith:<altar>', 'watch', 'news'), r, x0, y0, x1, y1, z }] by id. */
export function reachSources(s) {
  const out = [], alt = altarIds();
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const d = reachDef(b);
    if (!d) continue;
    const [w, h] = sizeOf(d, b.rot | 0);
    const key = d.reach.svc === 'faith' && alt.has(d.id) ? 'faith:' + d.id : d.reach.svc;
    out.push({ key, r: d.reach.r, x0: b.x, y0: b.y, x1: b.x + w - 1, y1: b.y + h - 1, z: b.z | 0 });
  }
  return out;
}
function reachCache(s) {
  const rooms = s.rt && s.rt.rooms, gen = REACH_GEN.get(s) | 0, n = s.bld.length;
  let c = REACH_CACHE.get(s);
  if (!c || c.rooms !== rooms || c.gen !== gen || c.n !== n) { c = { rooms, gen, n, src: null, by: new Map(), fills: 0 }; REACH_CACHE.set(s, c); }
  return c;
}
/** Test probe: how many room services were worked out since the cache was last made. */
export const reachFills = (s) => { const c = REACH_CACHE.get(s); return c ? c.fills : 0; };
/** Gap in tiles between a box and a source (Chebyshev, plus REACH_LEVEL per level apart). */
export function reachGap(x0, y0, x1, y1, z, src) {
  const dx = Math.max(0, src.x0 - x1, x0 - src.x1), dy = Math.max(0, src.y0 - y1, y0 - src.y1);
  return Math.max(dx, dy) + REACH_LEVEL * Math.abs((z | 0) - src.z);
}
/** The service keys (a frozen array) that reach room `id` (> 0), or the tile `i` itself when id is 0 (outdoors). */
export function servicesAt(s, id, i = -1) {
  const c = reachCache(s), k = id > 0 ? id : -1 - i;
  let v = c.by.get(k);
  if (v) return v;
  if (!c.src) c.src = reachSources(s);
  let x0, y0, x1, y1, z;
  const rec = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null;
  if (rec) { x0 = rec.x0; y0 = rec.y0; x1 = rec.x1; y1 = rec.y1; z = rec.z | 0; }
  else { x0 = x1 = i % W; y0 = y1 = Math.floor((i % PLANE) / W); z = Math.floor(i / PLANE); }
  const set = new Set();
  for (const src of c.src) if (!set.has(src.key) && reachGap(x0, y0, x1, y1, z, src) <= src.r) set.add(src.key);
  v = Object.freeze([...set].sort());
  c.by.set(k, v); c.fills++;
  return v;
}
/** Does a service list hold faith for creed row `creed` (null: no creed, any faith building serves)? */
export function faithServes(list, creed) {
  if (list.includes('faith')) return true;
  if (!creed || !creed.shrine) return list.some((k) => k.startsWith('faith:'));
  return list.includes('faith:' + creed.shrine);
}
/** The colonist's home services: { water, faith, watch, news } booleans, or null with no bed. */
export function homeServices(s, col) {
  if (!col || col.bed === null || col.bed === undefined) return null;
  const b = bldById(s, col.bed);
  if (!b) return null;
  const i = idx(b.x, b.y, b.z | 0), id = s.rt.room ? s.rt.room[i] | 0 : 0;
  const list = servicesAt(s, id, i);
  const cr = s.colony && s.colony.creed, e = cr && Array.isArray(cr.of) ? getKey(cr.of, col.id) : null, creed = e && e[1] ? def('creed', e[1]) : null;
  return { water: list.includes('water'), faith: faithServes(list, creed), watch: list.includes('watch'), news: list.includes('news') };
}
/** The hourly reach thoughts (only in a hold with a reach record). */
export function reachHour(s, col) {
  const h = homeServices(s, col);
  for (const k of Object.keys(REACH_THOUGHT)) { const id = REACH_THOUGHT[k]; if (def('thought', id)) setCondition(s, col, id, !!h && !h[k]); }
}
