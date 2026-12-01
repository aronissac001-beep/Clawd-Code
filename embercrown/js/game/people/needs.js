// Needs (doc 4.4). Owner F. Off in Stage 1a (colonists do not eat, sleep or mope); from Stage 1b
// installPeople({ needs: true }) runs Food, Rest and Light (dread); Joy and Warmth join in Stage 2
// (each need def's `stage`, js/data/needs.js).
//
// col.need = [food, rest, joy, warmth, light] in NEED_IDS order, fixed point 0..100 x FIX (C2).
// Each colonist updates every NEEDS.every ticks, when tick % every == id % every (12.3).
// Falls are exact integers over a day: the drop between ticks t0 and t1 is
//   floor(rate x t1 / DAY) - floor(rate x t0 / DAY), rate = fallPerDay x FIX x traits / 100,
// so a day always removes exactly `rate`, whatever the cadence (1x and 5x identical).
//   Food falls always (Glutton: 'need.food' trait modifier). Rest falls while awake; sleep restores
//   it in the sleep toil (needjobs.js). Light ("dread", high is good) falls at fallPerDay in darkness
//   (rt.light 0; Dark-sighted colonists are spared), at NEEDS.light.dimPct of that in dim light, and
//   rises at NEEDS.light.litPerDay on lit tiles (level >= 2); within NEEDS.light.hollowR tiles of a
//   hostile it falls an extra hollowPerDay. A sleeper's light need does not change.
// Starvation (food 0) is health's (health.js: blood loss), and the thoughts are mood's.
// Stage 2: Joy falls always (joy.js restores it); Warmth falls only below PEOPLE.warmth.below C at the
// colonist's tile (B's tempAt: rooms, heat, weather), by perDegree a day for each degree under it,
// times the 'cold.rate' modifier (Emberkin x1.5) and less apparel insulation (wear.insul, 3% a point,
// at most 80%); at or above it Warmth returns warmPerDay. The bar hides while the tile is warm.
//
// W4.2 (EMBERCROWN-WORLD.md 4.1, 4.2): the ten peoples. ancOf(col, field) reads an ancestry field of 4.1: on the
// six new (gated) rows always, on the four rows that predate W4 only while PEOPLES2 is on (peoples2()); otherwise
// it is the neutral default of js/data/schema.js ANCESTRY_DEFAULTS, so a legacy hold plays (and hashes) exactly as
// before. Here: Food falls x `hunger` (and the need.hunger modifier); the lantern of a people with `light` keeps
// their own tile lit (no dread); Warmth falls below comfortC[0] instead of 10 C. The per-ancestry needs (sky, damp,
// heat; js/data/needs.js extraNeed) are kept after the positional NEED_IDS entries of col.need, in the order of
// the ancestry's `needs` list (col.need[NEED_IDS.length + k]); a colonist whose people have none keeps the
// 5-entry array (nothing is written). A colonist generated with them starts at 80 (colonists.js); one who gains
// them later (an old hold when PEOPLES2 turns on, 9.4) starts full. Each falls fallPerDay (2 an hour; damp twice
// as fast above ground in Highsun) and refills refillPerH while a source is at hand (sourceOf).

import { NEED_IDS, FIX } from '../core/schema.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { TILE } from '../core/grid.js';
import { curToil } from '../work/jobs.js';
import { colTile } from '../work/reserve.js';
import { bal, def, all, inStage, traitPct, traitFlag, PEOPLE } from './defs.js';
import { tempAt } from '../world/terrain.js';
import { bathAt } from '../world/rooms.js';
import { gateOpen, ancField, ANCESTRY_DEFAULTS } from '../../data/schema.js';
import { bandOfRel } from '../../data/levels.js';
import { skyOpen, raining } from '../world/weather.js';
import { isBurning } from '../world/fuel.js';
import { structDef } from '../core/content.js';
import { D, W, H, TER_WATER, tx, ty, tz, zS } from '../core/grid.js';
import { seasonOf } from '../core/time.js';

// ---- The ten peoples (W4.2) ------------------------------------------------------------------------------------
let P2 = null;
/** Is PEOPLES2 open (js/game/core/flags.js, or ?peoples=1)? Read once; tests set it with setPeoples2. */
export const peoples2 = () => (P2 === null ? (P2 = gateOpen('PEOPLES2')) : P2);
/** Tests and the bench: force PEOPLES2 on or off (null: read the flag again). Never sim state. */
export function setPeoples2(on = null) { P2 = on === null ? null : !!on; }
/** Is the colonist's people's W4 data in play (a new people always; the four old ones while PEOPLES2 is on)? */
export function p2Of(col) { const a = col ? def('ancestry', col.anc) : null; return !!a && (!!a.gate || peoples2()); }
/** An ancestry field of 4.1 for the colonist (the neutral default while their people's W4 data is not in play). */
export function ancOf(col, k) {
  const a = col ? def('ancestry', col.anc) : null;
  return a && (a.gate || peoples2()) ? ancField(a, k) : ANCESTRY_DEFAULTS[k];
}
/** Percent (100 = x1) from the ancestry's mods2 on `key` (the modifiers the old rows gain with PEOPLES2). */
export function mods2Pct(col, key) {
  const m = ancOf(col, 'mods2');
  let p = 100;
  for (const x of m) if (x.key === key && (x.op === 'pct' || x.op === 'add')) p += x.value | 0;
  return p;
}
/** traitPct plus the ancestry's mods2 (every W4 modifier key reads through this). */
export const ancPct = (col, key) => Math.max(0, traitPct(col, key) + mods2Pct(col, key) - 100);
/** Hauling capacity percent (carry x carry.pct; E's haul code, on request). */
export const carryPct = (col) => Math.floor((ancOf(col, 'carry') * ancPct(col, 'carry.pct')) / 100);
/** The comfort band [lo, hi] C (temperature thoughts, warmth). */
export const comfortOf = (col) => ancOf(col, 'comfortC');
/** A mineral eater (Kilnfolk): coal or charcoal, never meals. */
export const mineralEater = (col) => ancOf(col, 'diet') === 'mineral';
/** Mineral food items, in the order the eat job looks for them; one unit feeds as one simple meal. */
export const MINERAL_FOOD = Object.freeze(['coal', 'charcoal']);
/** Colonists alive who eat meals, and those who eat coal (I's stock chip: meals exclude mineral eaters). */
export function eaters(s) {
  let meals = 0, coal = 0;
  for (const c of s.col) if (!c.hp.dead) { if (mineralEater(c)) coal++; else meals++; }
  return { meals, coal };
}
/** Days of coal and charcoal for the mineral eaters ("Coal for the Kilnfolk: 6 days"), or null with none. */
export function coalDays(s) {
  const n = eaters(s).coal;
  if (!n) return null;
  let units = 0;
  for (const it of s.items) if (it && !it.f && MINERAL_FOOD.includes(it.k)) units += it.n | 0;
  const perDay = (n * (def('need', 'food') || { fallPerDay: 33 }).fallPerDay) / ((def('item', 'meal') || { food: { nutr: 20 } }).food.nutr || 20);
  return Math.floor(units / perDay);
}

// The per-ancestry needs (sky, damp, heat)
export const XNEED_BASE = NEED_IDS.length;
/** The extra need ids of the colonist (their people's `needs`), [] for most. */
export const extraNeeds = (col) => ancOf(col, 'needs');
/** col.need index of an extra need, or -1. */
export function xneedIdx(col, id) { const k = extraNeeds(col).indexOf(id); return k < 0 ? -1 : XNEED_BASE + k; }
/** An extra need's value (x FIX), or null when the colonist does not have it. */
export function xneedOf(col, id) { const i = xneedIdx(col, id); return i < 0 || col.need[i] === undefined ? null : col.need[i]; }
/** Give the colonist their people's extra needs at v (x FIX) where missing; returns how many were added. */
export function ensureXNeeds(col, v = NEED_MAX) {
  const ids = extraNeeds(col);
  let n = 0;
  for (let k = 0; k < ids.length; k++) if (col.need[XNEED_BASE + k] === undefined || col.need[XNEED_BASE + k] === null) { col.need[XNEED_BASE + k] = v; n++; }
  return n;
}
/** Structures that warm a heat-needing people when lit (4.2: a forge, furnace, kiln or the Hearth). */
export const HEAT_DEFS = Object.freeze(['hearth', 'forge', 'bloomery', 'blastfurnace', 'kiln']);
/** Chebyshev distance from tile (x, y) to building b's footprint rectangle. */
function bldDist(b, x, y) {
  const d = structDef(b.def), sz = (d && d.size) || [1, 1], odd = (b.rot | 0) % 2 === 1;
  const w = odd ? sz[1] : sz[0], h = odd ? sz[0] : sz[1];
  const dx = x < b.x ? b.x - x : x > b.x + w - 1 ? x - (b.x + w - 1) : 0;
  const dy = y < b.y ? b.y - y : y > b.y + h - 1 ? y - (b.y + h - 1) : 0;
  return Math.max(dx, dy);
}
/** The nearest lit heat structure within r tiles of voxel i on its level (lowest id on ties), or null. */
export function heatNear(s, i, r) {
  const x = tx(i), y = ty(i), z = tz(i);
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !HEAT_DEFS.includes(b.def)) continue;
    const d = bldDist(b, x, y);
    if (d <= r && d < bd && isBurning(s, b)) { bd = d; best = b; }
  }
  return best;
}
const waterAt = (s, i) => TER_WATER[s.L.terrain[i]] === 1 || (!!s.L.fluid && s.L.fluid[i] > 0);
/** Standing in or beside water (a pool, a bathing room's basin)? */
function inPool(s, i) {
  if (waterAt(s, i)) return true;
  const x = tx(i), y = ty(i);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H && waterAt(s, i + dy * W + dx)) return true;
  }
  return false;
}
/** On the ember layer (the band of that name)? */
const onEmber = (i) => D > 1 && bandOfRel(tz(i) - zS).id === 'ember';
/** Is a source of extra need `id` at hand for the colonist now (4.2)? */
export function sourceOf(s, col, id) {
  const i = colTile(col);
  if (id === 'sky') return skyOpen(s, i);
  if (id === 'damp') return inPool(s, i) || bathAt(s, i) || (raining(s) && skyOpen(s, i));
  if (id === 'heat') { const d = def('extraNeed', 'heat'); return onEmber(i) || !!heatNear(s, i, (d && d.r) || 3); }
  return false;
}
/** Is the colonist above ground (the surface or higher; always at D = 1)? */
const aboveGround = (col) => D <= 1 || ((col.z | 0) >= zS);
/** Rate (x FIX a day, negative when it falls) of extra need `id` for the colonist now. */
export function xneedRate(s, col, id) {
  const d = def('extraNeed', id);
  if (!d) return 0;
  if (sourceOf(s, col, id)) return d.refillPerH * 24 * FIX;
  let f = d.fallPerDay * FIX;
  if (d.outsidePct && seasonOf(s.tick) === 1 && aboveGround(col)) f = Math.floor((f * d.outsidePct) / 100);   // Highsun, above ground
  return -f;
}
/** Run the colonist's extra needs over ticks t0..t1 (needsSystem). */
function extraNeedsStep(s, col, t0, t1) {
  const ids = extraNeeds(col);
  if (!ids.length) return;
  ensureXNeeds(col);
  for (let k = 0; k < ids.length; k++) {
    const r = xneedRate(s, col, ids[k]);
    const d = r >= 0 ? fallBetween(r, t0, t1) : -fallBetween(-r, t0, t1);
    if (!d) continue;
    const v = col.need[XNEED_BASE + k] + d;
    col.need[XNEED_BASE + k] = v < 0 ? 0 : v > NEED_MAX ? NEED_MAX : v;
  }
}

export const NEED = Object.freeze(Object.fromEntries(NEED_IDS.map((n, i) => [n, i])));
export const NEED_MAX = 100 * FIX;
/** Needs whose fall the needs system runs at the people stage (data order = NEED_IDS order). */
export function activeNeeds() {
  const out = [];
  for (const d of all('need')) if (inStage(d)) out.push(d.id);
  return out;
}
export const needActive = (id) => activeNeeds().includes(id);

/** Fall per day (x FIX) of a need for a colonist, after the 'need.<id>' trait modifier (Glutton). */
export function fallPerDay(col, needId) {
  const d = def('need', needId);
  const base = d ? d.fallPerDay : (bal('needs').fallPerDay || {})[needId] || 0;
  let r = Math.floor((base * FIX * traitPct(col, 'need.' + needId)) / 100);
  if (needId === 'food') {   // W4.2 metabolism: the people's hunger and the need.hunger modifier
    const h = ancOf(col, 'hunger'), m = ancPct(col, 'need.hunger');
    if (h !== 100) r = Math.floor((r * h) / 100);
    if (m !== 100) r = Math.floor((r * m) / 100);
  }
  return r;
}
/** Exact integer fall between ticks t0 < t1. */
export const fallBetween = (rate, t0, t1) => Math.floor((rate * t1) / TICKS_PER_DAY) - Math.floor((rate * t0) / TICKS_PER_DAY);

/** Need value (x FIX). */
export const needOf = (col, needId) => col.need[NEED[needId]];
/** True when a need is below its urgent threshold (think puts it before work, 5.3). */
export function urgent(col, needId) {
  const u = bal('needs').urgent || {};
  return needId in u && col.need[NEED[needId]] < u[needId] * FIX;
}
/** Add (or remove, with a negative amount) to a need, clamped to 0..100 x FIX. */
export function satisfy(col, needId, amount) {
  const i = NEED[needId];
  const v = col.need[i] + amount;
  col.need[i] = v < 0 ? 0 : v > NEED_MAX ? NEED_MAX : v;
  return col.need[i];
}

/** Is the colonist asleep (in the sleep toil of a sleep job, needjobs.js)? Sleepers do not tire. */
export function asleep(col) {
  const j = col.job;
  if (!j || j.type !== 'sleep') return false;
  const t = curToil(j);
  return !!t && t.t === 'sleep';
}

/** Is the colonist lying in bed rest (the bedrest toil)? Patients doze: their dread does not grow and
 * Joy falls at a third of the rate (X 2.7: a tainted patient in a dark dorm fell into Terror and a break). */
export function inBedrest(col) {
  const j = col.job;
  if (!j || j.type !== 'bedrest') return false;
  const t = curToil(j);
  return !!t && t.t === 'bedrest';
}

/** A hostile within r tiles of the colonist? (s.foes in id order; few on the map.) */
export function hostileNear(s, col, r) {
  const R = r * TILE, R2 = R * R;
  for (const f of s.foes) {
    if (!f || (f.hp && f.hp.hp <= 0)) continue;
    const dx = f.x - col.x, dy = f.y - col.y;
    if (dx * dx + dy * dy <= R2) return true;
  }
  return false;
}

/**
 * Light-need rate for the colonist now: x FIX per day, negative when it falls.
 * @returns {number}
 */
export function lightRate(s, col) {
  const L = bal('needs').light || {};
  let lvl = s.rt.light ? s.rt.light[colTile(col)] : 3;
  if (lvl < 2 && ancOf(col, 'light') > 0) lvl = 2;   // W4.2: their own lantern (Lamplost)
  let rate;
  if (lvl >= 2) rate = (L.litPerDay || 600) * FIX;
  else {
    const dark = fallPerDay(col, 'light');
    rate = traitFlag(col, 'work.dark') ? 0 : -(lvl === 1 ? Math.floor((dark * (L.dimPct || 40)) / 100) : dark);
  }
  if (s.foes.length && hostileNear(s, col, L.hollowR || 8)) rate -= (L.hollowPerDay || 0) * FIX;
  return rate;
}

/** Apparel insulation points (sum of wear.insul of the items in col.gear.slots). */
export function insulation(col) {
  const g = col.gear && col.gear.slots;
  if (!g) return 0;
  let n = 0;
  for (const k of Object.keys(g).sort()) { const it = g[k]; const d = it && it.k ? def('item', it.k) : null; if (d && d.wear && d.wear.insul) n += d.wear.insul | 0; }
  return n;
}
/** Warmth rate for the colonist now: x FIX per day, negative when it falls (Stage 2). */
export function warmthRate(s, col) {
  const Wm = PEOPLE.warmth, t = tempAt(s, colTile(col)), below = warmBelow(col);
  if (t >= below) return Wm.warmPerDay * FIX;
  const cut = Math.min(Wm.maxInsulPct, insulation(col) * Wm.insulPct);
  const fall = Math.floor((((below - t) * Wm.perDegree * FIX * traitPct(col, 'cold.rate')) / 100) * (100 - cut) / 100);
  return -fall;
}
/** The temperature (C) below which Warmth falls: 10 C, moved with the people's comfort band (4.2). */
export const warmBelow = (col) => PEOPLE.warmth.below + (comfortOf(col)[0] - ANCESTRY_DEFAULTS.comfortC[0]);
/** Is the warmth bar relevant (the colonist's tile is below the warm line, or warmth is not full)? */
export const warmthShown = (s, col) => tempAt(s, colTile(col)) < warmBelow(col) || col.need[NEED.warmth] < NEED_MAX;

/** Tick system (slot 'needs'). */
export function needsSystem(s) {
  const every = bal('needs').every || 20;
  const t1 = s.tick, t0 = Math.max(0, t1 - every), slot = t1 % every;
  const act = activeNeeds();
  for (const col of s.col) {
    if (col.id % every !== slot || col.hp.dead) continue;
    const sleeping = asleep(col), resting = !sleeping && inBedrest(col);
    for (const id of act) {
      if (id === 'light') {
        if (sleeping || resting) continue;
        const r = lightRate(s, col);
        const d = r >= 0 ? fallBetween(r, t0, t1) : -fallBetween(-r, t0, t1);
        if (d) satisfy(col, 'light', d);
        continue;
      }
      if (id === 'warmth') {
        const r = warmthRate(s, col);
        const d = r >= 0 ? fallBetween(r, t0, t1) : -fallBetween(-r, t0, t1);
        if (d) satisfy(col, 'warmth', d);
        continue;
      }
      if (id === 'rest' && sleeping) continue;
      const drop = fallBetween(resting && id === 'joy' ? Math.floor(fallPerDay(col, id) / 3) : fallPerDay(col, id), t0, t1);
      if (drop) satisfy(col, id, -drop);
    }
    if (p2Of(col)) extraNeedsStep(s, col, t0, t1);
  }
}
