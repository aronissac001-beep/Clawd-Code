// Research and discovery (doc 7.12). Owner K. Provisional API; Stage 2 feature.
//
// s.colony.techs is a bitset (TECH_BYTES); a tech's bit is its index in js/data/research.js `tech`
// order (append only, like every positional list). s.colony.research = { cur, pts }: E's Lore
// giver adds points with addLore(); reaching the cost grants the tech. Techs of cost 0 are free once
// their era's tier is reached (granted by the hourly system). Discoveries (an event halves or
// zeroes a cost) need a sim-side call: discover(s, eventName) from the system that causes it
// (B's terrain for oreFound), since the sim never reads the event queue.
// Stage 2:
//   - Lore banks: points earned with nothing to research go to s.colony.lore and are spent first by
//     the next research (the `research` command), so a scholar's shift is never wasted.
//   - A finished tech emits 'researched' (C8), bumps the ledger and gets a Chronicle line (the tap).
//   - Discoveries come from the ledger's events tap (same tick, read only: see ledger.js), matching
//     tech.discover { event, k } against the event and its kind (an ore's material, a harvest's item).
//   - Free techs (cost 0 after discoveries) of open eras count as known at once (hasTech), and the
//     hourly system writes their bits.
//   - Gates (installResearchGates, Stage 2): a structure with `tech` or a later `tier` cannot be
//     placed (BUS.canPlace), a recipe with `tech` is not worked (E's bill gate), and an upgrade
//     level's tier and tech must be reached (E's upgrade gate).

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
import { cityMod } from '../city/citytype.js';
import { hash32 } from '../core/rand.js';
import { scaleIdx, SCALE_IDS } from '../city/scale.js';
import { hallsOf } from './visitors.js';
import { roomTiers } from '../world/defs.js';
import { lifeStage } from '../people/family.js';
import { awardXp, bindClockHook } from '../people/skills.js';
import { forEachItem } from '../work/items.js';
import { bindTechCheck } from '../world/mechanisms.js';
import { know2On, know2Rec, missingPre, learnReady, forgetProgress, waitFor, knowSystem, knowTap } from './knowledge.js';   // v0.9.9 TREE (KNOW2)

export const techIndex = (id) => all('tech').findIndex((t) => t.id === id);
const bitOf = (s, id) => { const i = techIndex(id); return i >= 0 && i < TECH_BYTES * 8 && getBit(s.colony.techs, i) === 1; };
/** Known: its bit is set, or it is free (cost 0 after discoveries) in an open era. */
export function hasTech(s, id) {
  if (bitOf(s, id)) return true;
  const t = def('tech', id);
  if (know2On()) return !!t && t.cost === 0;   // v0.9.9 TREE: known from the start, whatever the tier
  return !!t && costOf(s, t) === 0 && eraOpen(s, t.era);
}
/** v0.9.9 TREE: known by the rules before KNOW2 (an old hold's conversion, knowledge.js). */
export const legacyKnown = (s, t) => bitOf(s, t.id) || (legacyCost(s, t) === 0 && legacyOpen(s, t.era));
export function grantTech(s, id) { const i = techIndex(id); if (i < 0 || i >= TECH_BYTES * 8) return false; setBit(s.colony.techs, i, 1); return true; }
// 8.1: an era opens at its tier OR its scale (city/scale.js: adults across the city). C8.1: an era whose row is gated (Works
// on POWER, Gearwork on GEARWORK) is closed while its flag is off, so a dark era is never researched, discovered or read
// from a tablet, whatever the tier (the legacy-hash rule); the Crown era has no gate and no scale, so it is unchanged.
const scaleAtLeast = (s, id) => { const k = SCALE_IDS.indexOf(id); return k >= 0 && scaleIdx(s) >= k; };
const eraDark = (eraId) => { const r = registry(); return !!(r && r.gated && r.gated('era', eraId)); };
export function eraOpen(s, eraId) {
  if (know2On()) return !!def('era', eraId) && !eraDark(eraId);   // v0.9.9 TREE: eras are only a label
  return legacyOpen(s, eraId);
}
function legacyOpen(s, eraId) {
  const e = def('era', eraId);
  return !!e && !eraDark(eraId) && (atLeast(s, e.tier) || (!!e.scale && scaleAtLeast(s, e.scale)));
}
/** Cost now, after discoveries ('free' 0, 'half' 50%) and lore trade (C6.6: the cheapest of them; none stack). */
export const costOf = (s, t) => (know2On() ? t.cost : legacyCost(s, t));   // v0.9.9 TREE: nothing is bought; the plain number
function legacyCost(s, t) {
  const r = s.colony.research;
  const d = (r.disc || []).includes(t.id) && t.discover ? t.discover.effect : null;
  const c = d === 'free' ? 0 : d === 'half' ? Math.floor(t.cost / 2) : t.cost;
  return r.lore && c > 0 ? Math.min(c, loreCost(r.lore, t)) : c;
}

// ---- C6.6 lore trade (EMBERCROWN-CITY.md 7.3) ------------------------------------------------------------------------
// s.colony.research.lore (created lazily by ensureLore, only where the pact record exists: visitors.js loreDay) =
//   { v: 1, half: [techId] a scholar halved, ms: [techId] a manuscript bought, kin: [techId] the sheltered peoples know,
//     last: [[civ, year]] the last year each allied civ sent a scholar }
// A hold without it costs every tech as before (no draw, no field), so the legacy hashes hold.
/** Lore trade: a manuscript takes msPct % off for msCoins coins; a scholar or a sheltered people halves. */
export const LORE = Object.freeze({ v: 1, msPct: 25, msCoins: 60 });
export const loreRec = (s) => (s && s.colony && s.colony.research && s.colony.research.lore) || null;
export function ensureLore(s) {
  const r = s.colony.research;
  if (!r.lore) r.lore = { v: LORE.v, half: [], ms: [], kin: [], last: [] };
  return r.lore;
}
function loreCost(L, t) {
  if ((L.half || []).includes(t.id) || (L.kin || []).includes(t.id)) return Math.floor(t.cost / 2);
  if ((L.ms || []).includes(t.id)) return t.cost - Math.floor((t.cost * LORE.msPct) / 100);
  return t.cost;
}
/** Is a tech already made cheaper (a discovery, a scholar, a manuscript or kin)? */
export function discounted(s, id) {
  const r = s.colony.research, L = r.lore, t = def('tech', id);
  if (t && t.discover && (r.disc || []).includes(id)) return true;
  return !!L && ((L.half || []).includes(id) || (L.ms || []).includes(id) || (L.kin || []).includes(id));
}
/** The techs of `knows` (ancestries.js ancKnows) the hold could still be taught: known to data, not known, not discounted. */
export const loreCandidates = (s, knows) => (knows || []).filter((id) => { const t = def('tech', id); return !!t && t.cost > 0 && !hasTech(s, id) && !discounted(s, id); });
/** A scholar halves exactly one tech's cost (picked by u32 among the candidates). Returns the tech id or null. */
export function scholarHalves(s, knows, u32) {
  const c = loreCandidates(s, knows);
  if (!c.length) return null;
  const id = c[(u32 >>> 0) % c.length];
  ensureLore(s).half.push(id);
  return id;
}
/** A manuscript bought: msPct % off one tech. False when it is already cheaper or known. */
export function addManuscript(s, id) {
  if (!loreCandidates(s, [id]).length) return false;
  ensureLore(s).ms.push(id);
  return true;
}
/** The sheltered peoples' knowledge (daily, loreDay): kin = the techs the hold's non-founding peoples know. */
export function setKinLore(s, ids) {
  const L = ensureLore(s);
  L.kin = [...new Set(ids)].filter((id) => !!def('tech', id)).sort();
  return L.kin;
}
/** null when research of `id` can start, else the reason. */
export function canResearch(s, id) {
  const t = def('tech', id);
  if (!t) return 'no such tech';
  if (hasTech(s, id)) return 'already known';
  if (know2On()) return 'technologies are learned by doing now, not bought';   // v0.9.9 TREE
  if (!eraOpen(s, t.era)) return 'that era is not open yet';
  return null;
}
/** Learn a tech now (research done, a lore tablet, a discovery that makes it free). */
export function learn(s, id) {
  if (bitOf(s, id)) return false;
  const k2 = know2On();
  if (k2 && missingPre(s, id).length) { waitFor(s, id); return false; }   // v0.9.9 TREE: understood; learned when they are known
  if (!grantTech(s, id)) return false;
  emit(s, 'researched', { tech: id });
  if (k2 && know2Rec(s)) { forgetProgress(s, id); learnReady(s); }
  return true;
}
/**
 * C5.3a (EMBERCROWN-CITY.md 6.2): lore points with the city type's research bonus (cityMod 'researchPct', a Lanternhold
 * +20 %). The fraction is a hash roll on (seed, tick, pts), so it averages exactly; `pts` unchanged with no type.
 */
export function cityLore(s, pts) {
  const p = pts > 0 ? cityMod(s, 'researchPct') + libraryPct(s) : 0;
  if (!p) return pts;
  const t100 = pts * p;
  return pts + Math.floor(t100 / 100) + ((hash32(s.seed >>> 0, s.tick, pts, 'lore') % 100) < (t100 % 100) ? 1 : 0);
}
/** Add lore points to the current research; grants it at its cost. Returns the granted id or null. */
export function addLore(s, pts) {
  if (know2On()) return null;   // v0.9.9 TREE: there is no lore to bank; a Study desk makes practice count more (knowledge.js)
  pts = cityLore(s, pts);
  const r = s.colony.research;
  if (r.cur && hasTech(s, r.cur)) { s.colony.lore += r.pts; r.cur = null; r.pts = 0; }
  if (!r.cur) { s.colony.lore += pts; return null; }
  const t = def('tech', r.cur);
  r.pts += pts;
  if (!t || r.pts < costOf(s, t)) return null;
  const done = r.cur;
  s.colony.lore += r.pts - costOf(s, t);   // the rest banks for the next research
  r.cur = null; r.pts = 0;
  learn(s, done);
  return done;
}
/** Start researching a tech: banked lore is spent first. null or the reason. */
export function startResearch(s, id) {
  const why = canResearch(s, id);
  if (why) return why;
  const r = s.colony.research;
  if (r.cur && r.cur !== id) s.colony.lore += r.pts;     // switching keeps what was put in
  else if (r.cur === id) return null;
  r.cur = id; r.pts = 0;
  const bank = s.colony.lore | 0;
  if (bank > 0) { s.colony.lore = 0; addLore(s, bank); }
  return null;
}
/** An event that may discover techs (sim-side call; kind narrows tech.discover.k). */
export function discover(s, eventName, kind = null) {
  if (know2On()) return;   // v0.9.9 TREE: the discoveries are learn rows (knowTap)
  const r = s.colony.research;
  for (const t of all('tech')) {
    if (!t.discover || t.discover.event !== eventName || bitOf(s, t.id)) continue;
    if (eraDark(t.era)) continue;   // C8.1: a dark era's discoveries wait for its flag (nothing written: legacy hashes hold)
    if (t.discover.k && t.discover.k !== kind) continue;
    if (!r.disc) r.disc = [];
    if (!r.disc.includes(t.id)) r.disc.push(t.id);
    // a discovery that makes the current research free finishes it
    if (r.cur === t.id && costOf(s, t) <= r.pts) addLore(s, 0);
  }
}

/** Tick system (slot 'colony'): free techs of open eras, hourly. */
export function researchSystem(s) {
  const k2 = know2On(), hour = s.tick % TICKS_PER_HOUR === 0;
  if (k2) knowSystem(s, hour);
  if (!hour) return;
  if (!k2) for (const t of all('tech')) if (costOf(s, t) === 0 && !bitOf(s, t.id) && eraOpen(s, t.era)) learn(s, t.id);
  if (s.tick % TICKS_PER_DAY === WORKS_FX.schoolHour * TICKS_PER_HOUR) schoolDay(s);
}

// ---- C8.5 (EMBERCROWN-CITY.md 8.2): the Works effects of Lenses, Printing, Broadsheets and Brass ----------------------
// Every effect reads hasTech, and a Works tech is never known while POWER is dark (eraOpen), so with the flag off nothing
// here changes a hash (the legacy-hash rule). The numbers are the rows' own text (js/data/research.js, structures):
//   Printing     research +10 % per library tier: each library hall (visitors.js hallsOf) counts its room tier from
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
  registerApplier('research', (s, c) => {
    const r = startResearch(s, c.tech);
    return r ? { ok: false, reason: r } : { ok: true };
  });
}

// ---- Stage 2 gates and discoveries ---------------------------------------------------------------------
const tierName = (id) => { const t = def('tier', id); return t ? t.name : id; };
const techName = (id) => { const t = def('tech', id); return t ? t.name : id; };
/** Why a structure def cannot be placed yet (tier, then tech), or null. */
export function lockedWhy(s, d) {
  if (!d) return null;
  if (d.tier && !atLeast(s, d.tier)) return `needs the ${tierName(d.tier)} tier`;
  if (d.tech && !hasTech(s, d.tech)) return know2On() ? `needs ${techName(d.tech)}` : `needs ${techName(d.tech)} (research)`;
  return null;
}
const canPlaceGate = (s, d) => { const why = lockedWhy(s, d); return why ? { ok: false, reason: why } : null; };
// C8.1: a crafted item's kind (the ledger counts crafted events without one) so Alchemy is found from blown vials
const discTap = (s, e, kind) => discover(s, e.name, kind !== null && kind !== undefined ? kind : (e.name === 'crafted' && e.data ? e.data.k || null : null));
let gatesOn = false;
/** Turn on the Stage 2 gates and the discovery tap (idempotent; installColony with research). */
export function installResearchGates() {
  if (!BUS.canPlace.includes(canPlaceGate)) BUS.canPlace.push(canPlaceGate);
  onTap(discTap); onTap(knowTap);
  setUpgradeGate((s, lv) => lockedWhy(s, lv));
  setRecipeGate((s, r) => !r.tech || hasTech(s, r.tech));
  gatesOn = true;
}
/** Turn them off (a Stage 1 install after a Stage 2 one in the same process). */
export function uninstallResearchGates() {
  offTap(discTap); offTap(knowTap); setUpgradeGate(null); setRecipeGate(null); gatesOn = false;
}
export const researchGatesOn = () => gatesOn;

// City C8.5: the clock tower's schedule bonus reaches workSpeed through a hook (people/skills.js).
bindClockHook((s) => clockTower(s).schedulePct);

// City C9.2: a Linkage tech free in an open era counts for the lever's link cap (world/mechanisms.js).
bindTechCheck(hasTech);
