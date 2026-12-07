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
import { TECH_BYTES } from '../core/schema.js';
import { TICKS_PER_HOUR } from '../core/time.js';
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

export const techIndex = (id) => all('tech').findIndex((t) => t.id === id);
const bitOf = (s, id) => { const i = techIndex(id); return i >= 0 && i < TECH_BYTES * 8 && getBit(s.colony.techs, i) === 1; };
/** Known: its bit is set, or it is free (cost 0 after discoveries) in an open era. */
export function hasTech(s, id) {
  if (bitOf(s, id)) return true;
  const t = def('tech', id);
  return !!t && costOf(s, t) === 0 && eraOpen(s, t.era);
}
export function grantTech(s, id) { const i = techIndex(id); if (i < 0 || i >= TECH_BYTES * 8) return false; setBit(s.colony.techs, i, 1); return true; }
// 8.1: an era opens at its tier OR its scale (city/scale.js: adults across the city). C8.1: an era whose row is gated (Works
// on POWER, Gearwork on GEARWORK) is closed while its flag is off, so a dark era is never researched, discovered or read
// from a tablet, whatever the tier (the legacy-hash rule); the Crown era has no gate and no scale, so it is unchanged.
const scaleAtLeast = (s, id) => { const k = SCALE_IDS.indexOf(id); return k >= 0 && scaleIdx(s) >= k; };
const eraDark = (eraId) => { const r = registry(); return !!(r && r.gated && r.gated('era', eraId)); };
export function eraOpen(s, eraId) {
  const e = def('era', eraId);
  return !!e && !eraDark(eraId) && (atLeast(s, e.tier) || (!!e.scale && scaleAtLeast(s, e.scale)));
}
/** Cost now, after discoveries ('free' 0, 'half' 50%) and lore trade (C6.6: the cheapest of them; none stack). */
export function costOf(s, t) {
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
  if (!eraOpen(s, t.era)) return 'that era is not open yet';
  return null;
}
/** Learn a tech now (research done, a lore tablet, a discovery that makes it free). */
export function learn(s, id) {
  if (bitOf(s, id) || !grantTech(s, id)) return false;
  emit(s, 'researched', { tech: id });
  return true;
}
/**
 * C5.3a (EMBERCROWN-CITY.md 6.2): lore points with the city type's research bonus (cityMod 'researchPct', a Lanternhold
 * +20 %). The fraction is a hash roll on (seed, tick, pts), so it averages exactly; `pts` unchanged with no type.
 */
export function cityLore(s, pts) {
  const p = pts > 0 ? cityMod(s, 'researchPct') : 0;
  if (!p) return pts;
  const t100 = pts * p;
  return pts + Math.floor(t100 / 100) + ((hash32(s.seed >>> 0, s.tick, pts, 'lore') % 100) < (t100 % 100) ? 1 : 0);
}
/** Add lore points to the current research; grants it at its cost. Returns the granted id or null. */
export function addLore(s, pts) {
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
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  for (const t of all('tech')) if (costOf(s, t) === 0 && !bitOf(s, t.id) && eraOpen(s, t.era)) learn(s, t.id);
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
  if (d.tech && !hasTech(s, d.tech)) return `needs ${techName(d.tech)} (research)`;
  return null;
}
const canPlaceGate = (s, d) => { const why = lockedWhy(s, d); return why ? { ok: false, reason: why } : null; };
// C8.1: a crafted item's kind (the ledger counts crafted events without one) so Alchemy is found from blown vials
const discTap = (s, e, kind) => discover(s, e.name, kind !== null && kind !== undefined ? kind : (e.name === 'crafted' && e.data ? e.data.k || null : null));
let gatesOn = false;
/** Turn on the Stage 2 gates and the discovery tap (idempotent; installColony with research). */
export function installResearchGates() {
  if (!BUS.canPlace.includes(canPlaceGate)) BUS.canPlace.push(canPlaceGate);
  onTap(discTap);
  setUpgradeGate((s, lv) => lockedWhy(s, lv));
  setRecipeGate((s, r) => !r.tech || hasTech(s, r.tech));
  gatesOn = true;
}
/** Turn them off (a Stage 1 install after a Stage 2 one in the same process). */
export function uninstallResearchGates() {
  offTap(discTap); setUpgradeGate(null); setRecipeGate(null); gatesOn = false;
}
export const researchGatesOn = () => gatesOn;
