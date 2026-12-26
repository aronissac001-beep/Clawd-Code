// Technologies: what the hold knows, and what that opens (doc 7.12). Owner K.
//
// s.colony.techs is a bitset (TECH_BYTES); a tech's bit is its index in js/data/research.js `tech` order (append only,
// like every positional list). A technology is learned by understanding it (knowledge.js: by doing, from newcomers, from
// beaten foes, from documents); nothing is bought and no hold tier or era gates one, only its prerequisites (v0.10.0).
//   - learn() sets the bit and emits 'researched' (C8); the tap writes the ledger and the Chronicle line.
//   - Free techs (cost 0) are known from the start; the hourly system writes their bits.
//   - Gates (installResearchGates, Stage 2): a structure with `tech` or a later `tier` cannot be placed (BUS.canPlace), a
//     recipe with `tech` is not worked (E's bill gate), and an upgrade level's tier and tech must be reached.
//   - s.colony.research (cur, pts, disc, lore) and s.colony.lore are the old lore economy's fields. An old hold's are turned
//     into understanding once (knowledge.js convertOld, legacyKnown here); only research.lore.last (the year each ally last
//     sent a scholar) is still written.

import { getBit, setBit } from '../core/grid.js';
import { TECH_BYTES, SKILL_IDS } from '../core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { registerApplier } from '../core/commands.js';
import { BUS } from '../core/bus.js';
import { emit } from '../core/events.js';
import { def, all, registry } from './defs.js';
import { atLeast } from './tiers.js';
import { onTap, offTap } from './ledger.js';
import { setUpgradeGate } from '../work/construct.js';
import { setRecipeGate } from '../work/bills.js';
import { hash32 } from '../core/rand.js';
import { scaleIdx, SCALE_IDS } from '../city/scale.js';
import { hallsOf } from './visitors.js';
import { roomTiers } from '../world/defs.js';
import { lifeStage } from '../people/family.js';
import { awardXp, bindClockHook } from '../people/skills.js';
import { forEachItem } from '../work/items.js';
import { bindTechCheck } from '../world/mechanisms.js';
import { know2Rec, missingPre, learnReady, forgetProgress, waitFor, knowSystem, knowTap } from './knowledge.js';

export const techIndex = (id) => all('tech').findIndex((t) => t.id === id);
const bitOf = (s, id) => { const i = techIndex(id); return i >= 0 && i < TECH_BYTES * 8 && getBit(s.colony.techs, i) === 1; };
/** Known: its bit is set, or it is free (cost 0): known from the start, whatever the tier. */
export function hasTech(s, id) {
  if (bitOf(s, id)) return true;
  const t = def('tech', id);
  return !!t && t.cost === 0;
}
/** Known by the rules before v0.10.0 (an old hold's conversion, knowledge.js): its bit, or free by a discovery in an open era. */
export function legacyKnown(s, t) {
  if (bitOf(s, t.id)) return true;
  const disc = (s.colony.research || {}).disc || [];
  return (t.cost === 0 || (disc.includes(t.id) && !!t.discover && t.discover.effect === 'free')) && legacyOpen(s, t.era);
}
export function grantTech(s, id) { const i = techIndex(id); if (i < 0 || i >= TECH_BYTES * 8) return false; setBit(s.colony.techs, i, 1); return true; }
// The old era rule (8.1): an era opened at its tier or its scale; a gated era (Works on POWER, Gearwork on GEARWORK) is dark
// while its flag is off. Only the dark rule still holds a technology back.
const scaleAtLeast = (s, id) => { const k = SCALE_IDS.indexOf(id); return k >= 0 && scaleIdx(s) >= k; };
const eraDark = (eraId) => { const r = registry(); return !!(r && r.gated && r.gated('era', eraId)); };
/** An era is only a label: open unless its flag keeps it dark. */
export const eraOpen = (s, eraId) => !!def('era', eraId) && !eraDark(eraId);
function legacyOpen(s, eraId) {
  const e = def('era', eraId);
  return !!e && !eraDark(eraId) && (atLeast(s, e.tier) || (!!e.scale && scaleAtLeast(s, e.scale)));
}

// ---- the pact peoples' yearly scholar (EMBERCROWN-CITY.md 7.3) --------------------------------------------------------
// s.colony.research.lore (made only where the pact record exists: visitors.js loreSeason) = { v: 1, half, ms, kin (the old
// discounts, read once by the conversion), last: [[civ, year]] the last year each allied civ sent a scholar }
/** What a pact people asks for a book. */
export const LORE = Object.freeze({ v: 1, msCoins: 60 });
export const loreRec = (s) => (s && s.colony && s.colony.research && s.colony.research.lore) || null;
export function ensureLore(s) {
  const r = s.colony.research;
  if (!r.lore) r.lore = { v: LORE.v, half: [], ms: [], kin: [], last: [] };
  return r.lore;
}
/** Learn a tech now. False when it is known, or waits for a prerequisite (understood; learned when that is known). */
export function learn(s, id) {
  if (bitOf(s, id)) return false;
  if (missingPre(s, id).length) { waitFor(s, id); return false; }
  if (!grantTech(s, id)) return false;
  emit(s, 'researched', { tech: id });
  if (know2Rec(s)) { forgetProgress(s, id); learnReady(s); }
  return true;
}

/** Tick system (slot 'colony'): the knowledge record, the free techs' bits, the school. */
export function researchSystem(s) {
  const hour = s.tick % TICKS_PER_HOUR === 0;
  knowSystem(s, hour);
  if (!hour) return;
  if (s.tick % TICKS_PER_DAY === WORKS_FX.schoolHour * TICKS_PER_HOUR) schoolDay(s);
}

// ---- C8.5 (EMBERCROWN-CITY.md 8.2): the Works effects of Lenses, Printing, Broadsheets and Brass ----------------------
// Every effect reads hasTech, and a Works tech is never known while POWER is dark (eraOpen), so with the flag off nothing
// here changes a hash (the legacy-hash rule). The numbers are the rows' own text (js/data/research.js, structures):
//   Printing     practice counts +10 % more per library tier: each library hall (visitors.js hallsOf) counts its room tier from
//                Plain (Plain 1, Decent 2, Fine 3, ...), summed and capped at libMaxPct; the school: once a day every
//                child of the hold (up to schoolSeats a finished school, lowest id first) studies schoolTicks of work in
//                a skill drawn by hash32(seed, 'school', day, id).
//   Broadsheets  unrest -10 % in a news board's reach (city/unrest.js newsCalm); the hold's fame +famePct (newsFamePct,
//                read by renown.js).
//   Lenses       a spyglass in stock: every manned tower's watch one region further (spyglassRegions, read by
//                threat/arrivals.js watchRadius); the lens lantern's light is its row (world/light.js reads `light`).
//   Brass        a finished clock tower: work speed +schedulePct in the work hours (people/skills.js), and the alarm
//                (muster, shelter) carries alarmTiles further (people/draft.js) (clockTower).
// The hooks other owners read are pure functions of saved state; nothing new is saved.
export const WORKS_FX = Object.freeze({
  libPct: 10, libMaxPct: 50, schoolHour: 9, schoolSeats: 12, schoolTicks: 120,
  newsPct: 10, famePct: 25, spyglassRegions: 1, schedulePct: 5, alarmTiles: 16,
});
const LIB_MEMO = new WeakMap();
/** Printing: the research bonus (percent) of the hold's library halls, 0 without the tech. Memoised per tick. */
export function libraryPct(s) {
  if (!s || !s.colony || !hasTech(s, 'printing')) return 0;
  const m = LIB_MEMO.get(s);
  if (m && m.tick === s.tick) return m.pct;
  const tiers = roomTiers().map((t) => t.id), plain = Math.max(0, tiers.indexOf('plain'));
  let steps = 0;
  for (const h of hallsOf(s)) if (h.id === 'library') steps += Math.max(1, tiers.indexOf(h.tier) - plain + 1);
  const pct = Math.min(WORKS_FX.libMaxPct, steps * WORKS_FX.libPct);
  LIB_MEMO.set(s, { tick: s.tick, pct });
  return pct;
}
const doneOf = (s, id) => s.bld.filter((b) => b && b.def === id && b.st === 'done');
/** Printing: the children who study at a school today, lowest id first (none without the tech or a finished school). */
export function pupilsOf(s) {
  if (!hasTech(s, 'printing')) return [];
  const seats = doneOf(s, 'school').length * WORKS_FX.schoolSeats;
  if (!seats) return [];
  return s.col.filter((c) => c && !c.hp.dead && !c.gone && lifeStage(c) === 'child').sort((a, b) => a.id - b.id).slice(0, seats);
}
/** The school's daily lesson (researchSystem, once a day): returns how many children studied. */
export function schoolDay(s) {
  const kids = pupilsOf(s), day = Math.floor(s.tick / TICKS_PER_DAY);
  for (const c of kids) awardXp(s, c, SKILL_IDS[hash32(s.seed >>> 0, 'school', day, c.id) % SKILL_IDS.length], WORKS_FX.schoolTicks);
  return kids.length;
}
/** Broadsheets: fame gain percent bonus (0 without the tech or a finished news board). */
export const newsFamePct = (s) => (hasTech(s, 'broadsheets') && doneOf(s, 'newsboard').length ? WORKS_FX.famePct : 0);
/** Lenses: extra watch regions for manned towers (a spyglass kept in stock), else 0. */
export function spyglassRegions(s) {
  if (!hasTech(s, 'lenses')) return 0;
  let n = 0;
  forEachItem(s, (it) => { if (it.k === 'spyglass') n += it.n; });
  return n > 0 ? WORKS_FX.spyglassRegions : 0;
}
const CLOCK_OFF = Object.freeze({ schedulePct: 0, alarmTiles: 0 }), CLOCK_ON = Object.freeze({ schedulePct: WORKS_FX.schedulePct, alarmTiles: WORKS_FX.alarmTiles });
const CLOCK_MEMO = new WeakMap();
/** Brass: a finished clock tower's { schedulePct, alarmTiles }, or zeros. Memoised per tick (read per worker by skills.js). */
export function clockTower(s) {
  if (!hasTech(s, 'brass')) return CLOCK_OFF;
  const m = CLOCK_MEMO.get(s);
  if (m && m.tick === s.tick && m.n === s.bld.length) return m.v;
  const v = s.bld.some((b) => b && b.def === 'clocktower' && b.st === 'done') ? CLOCK_ON : CLOCK_OFF;
  CLOCK_MEMO.set(s, { tick: s.tick, n: s.bld.length, v });
  return v;
}

export function installResearchCommands() {
  // kept so an old command log still replays: nothing is bought any more
  registerApplier('research', () => ({ ok: false, reason: 'technologies are learned by doing now, not bought' }));
}

// ---- Stage 2 gates ---------------------------------------------------------------------
const tierName = (id) => { const t = def('tier', id); return t ? t.name : id; };
const techName = (id) => { const t = def('tech', id); return t ? t.name : id; };
/** Why a structure def cannot be placed yet (tier, then tech), or null. */
export function lockedWhy(s, d) {
  if (!d) return null;
  if (d.tier && !atLeast(s, d.tier)) return `needs the ${tierName(d.tier)} tier`;
  if (d.tech && !hasTech(s, d.tech)) return `needs ${techName(d.tech)}`;
  return null;
}
const canPlaceGate = (s, d) => { const why = lockedWhy(s, d); return why ? { ok: false, reason: why } : null; };
let gatesOn = false;
/** Turn on the Stage 2 gates and the learning tap (idempotent; installColony with research). */
export function installResearchGates() {
  if (!BUS.canPlace.includes(canPlaceGate)) BUS.canPlace.push(canPlaceGate);
  onTap(knowTap);
  setUpgradeGate((s, lv) => lockedWhy(s, lv));
  setRecipeGate((s, r) => !r.tech || hasTech(s, r.tech));
  gatesOn = true;
}
/** Turn them off (a Stage 1 install after a Stage 2 one in the same process). */
export function uninstallResearchGates() {
  offTap(knowTap); setUpgradeGate(null); setRecipeGate(null); gatesOn = false;
}
export const researchGatesOn = () => gatesOn;

// City C8.5: the clock tower's schedule bonus reaches workSpeed through a hook (people/skills.js).
bindClockHook((s) => clockTower(s).schedulePct);

// City C9.2: a Linkage tech free in an open era counts for the lever's link cap (world/mechanisms.js).
bindTechCheck(hasTech);
