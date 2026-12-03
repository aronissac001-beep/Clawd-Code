// Hostility is a ladder with finite armies (EMBERCROWN-CITY.md 1.4 "Levy" and "Ladder stages", H3; step C1.3). Owner H.
//
// Per hostile civ: Watching (no rule met) -> Probing (thieves) -> Raiding (raid rule met) -> Besieging (siege rule met).
// The rules read the civ's REPORT of the hold (know.js), never the live hold. A civ climbs by thresholds and by its own
// raids (a siege needs `raidsBefore` raids first, so a civ never skips Raiding); its hosts come out of a LEVY: the sum
// over its living sites within reach of 20 x size^2, minus what it has lost (foes killed or captured), which heals each
// year. Two failed sieges send the civ back to Watching for 4 years.
//
// Saved state (plain JSON in s.st, created by the first write; writes only from the arrivals planner and the raid
// hooks, all behind st.v >= 2):
//   s.st.civ = { [civKey]: [stage, raids, lastSeason, levyLost, failedSieges, quietUntil] }
//     stage 0-3 (STAGES), raids: hosts it has sent, lastSeason: the season of its last host (-1 none), levyLost: armies
//     lost, failedSieges: since the last quiet, quietUntil: the absolute season index it stays Watching until (-1 none).
//   s.st.healYear = the last year whose levy healing has run.
// Thresholds, raidsBefore and the healing come from the difficulty row (1.6; G's js/data/arrivals.js DIFFICULTY lands
// in C1.4a and is passed in as `D`; DIFF_DEFAULT mirrors it until then). Pure integer arithmetic; no rng.

import { dayOf, DAYS_PER_YEAR } from '../core/time.js';
import { travelField } from '../colony/caravans.js';
import { REPORT, seasonIndex, knowLive } from './know.js';

export const STAGES = Object.freeze(['watching', 'probing', 'raiding', 'besieging']);
export const STAGE = Object.freeze({ watching: 0, probing: 1, raiding: 2, besieging: 3 });
export const CIV = Object.freeze({ stage: 0, raids: 1, last: 2, lost: 3, failed: 4, quiet: 5 });

/** The Steadfast rule rows of 1.4 (thresholds before the difficulty multiplier). */
export const LADDER = Object.freeze({
  thieves: { heads: 10, wealth: 8000 },
  raid: { heads: 20, wealth: 20000, exported: 30000 },
  siege: { heads: 40, wealth: 60000, levyPct: 40 },
  great: { heads: 80, wealth: 200000 },
  levyPer: 20,           // levy of a site = levyPer x size^2
  reach: 20,             // travel days a site's people march to the hold (the raid row)
  failedToQuiet: 2, quietYears: 4,
  legacyLevy: 360,       // a legacy role (no realm record): two abstract sites of size 3
});
/** 1.6 difficulty rows: threshold multiplier (percent), raids before the first siege, levy healing a year (percent). */
export const DIFF_DEFAULT = Object.freeze({
  hearthkeeper: { thrPct: 200, raidsBefore: 3, healPct: 40 },
  warden: { thrPct: 150, raidsBefore: 2, healPct: 30 },
  steadfast: { thrPct: 100, raidsBefore: 2, healPct: 25 },
  hard: { thrPct: 50, raidsBefore: 1, healPct: 20 },
});
export const diffOf = (s, D = DIFF_DEFAULT) => D[(s.colony && s.colony.difficulty) || 'steadfast'] || D.steadfast;
const keyOf = (civ) => String(civ);
const thr = (v, pct) => Math.floor((v * pct) / 100);

// ---- Levy -------------------------------------------------------------------------------------------------------
/** The full levy of realm civ `civ` seen from region (rx, ry): 20 x size^2 over its living sites within `reach` travel days. */
export function levyFull(R, sites, rx, ry, civ, reach = LADDER.reach) {
  const tf = travelField(R, rx, ry, reach);
  let n = 0;
  for (const x of sites) {
    if (x.civ !== civ) continue;
    const d = tf[x.y * R.n + x.x];
    if (d <= reach) n += LADDER.levyPer * (x.size | 0) * (x.size | 0);
  }
  return n;
}
/** civ's ladder row (a copy), or the default row. */
export function civRow(s, civ) {
  const r = s.st && s.st.civ ? s.st.civ[keyOf(civ)] : null;
  return Array.isArray(r) ? r.slice() : [0, 0, -1, 0, 0, -1];
}
function rowOf(s, civ) {
  if (!s.st.civ) s.st.civ = {};
  const k = keyOf(civ);
  if (!Array.isArray(s.st.civ[k])) s.st.civ[k] = [0, 0, -1, 0, 0, -1];
  return s.st.civ[k];
}
/** The levy civ can field now: its full levy minus what it has lost (never below 0). `full`: levyFull or legacyLevy. */
export const levyNow = (s, civ, full) => Math.max(0, full - civRow(s, civ)[CIV.lost]);

// ---- Rules and stages ---------------------------------------------------------------------------------------------
/**
 * Which rules of 1.4 a report meets (pure). `rep`: [wealth, exported, people, fame, day] (null: nothing known: no rule);
 * `o`: { thrPct, raids, raidsBefore, levy, full, bulwark, greatCity }.
 */
export function rulesMet(rep, o = {}) {
  const pct = o.thrPct === undefined ? 100 : o.thrPct, L = LADDER;
  if (!Array.isArray(rep)) return { thieves: false, raid: false, siege: false, great: false };
  const w = rep[REPORT.wealth] | 0, x = rep[REPORT.exported] | 0, h = rep[REPORT.people] | 0;
  const thieves = h >= thr(L.thieves.heads, pct) || w >= thr(L.thieves.wealth, pct);
  const raid = h >= thr(L.raid.heads, pct) || w >= thr(L.raid.wealth, pct) || x >= thr(L.raid.exported, pct);
  const levyOk = !(o.full > 0) || (o.levy | 0) * 100 >= L.siege.levyPct * o.full;
  const siegeThr = h >= thr(L.siege.heads, pct) || w >= thr(L.siege.wealth, pct);
  const raidsOk = (o.raids | 0) >= (o.raidsBefore === undefined ? 2 : o.raidsBefore);
  const siege = siegeThr && raidsOk && levyOk;
  const great = siege && (h >= thr(L.great.heads, pct) || w >= thr(L.great.wealth, pct) || !!o.bulwark || !!o.greatCity);
  return { thieves, raid, siege, great };
}
/** The ladder stage (0-3) a report sets, given the civ's raids and levy (pure; monotone in the report, anti-monotone in thrPct). */
export function stageFor(rep, o = {}) {
  const m = rulesMet(rep, o);
  return m.siege && m.raid ? STAGE.besieging : m.raid ? STAGE.raiding : m.thieves ? STAGE.probing : STAGE.watching;
}

/**
 * The season turn for one civ (the planner calls it for each hostile civ in id order, after knowSeason): sets its stage
 * from its report. `hostile`: false keeps it Watching. `full`: its full levy. Returns the stage.
 */
export function ladderStep(s, civ, rep, { hostile = true, full = 0, D = DIFF_DEFAULT, bulwark = false, greatCity = false } = {}) {
  if (!knowLive(s)) return civRow(s, civ)[CIV.stage];
  const r = rowOf(s, civ), d = diffOf(s, D), now = seasonIndex(s.tick);
  const quiet = r[CIV.quiet] >= 0 && now < r[CIV.quiet];
  r[CIV.stage] = !hostile || quiet ? STAGE.watching
    : stageFor(rep, { thrPct: d.thrPct, raids: r[CIV.raids], raidsBefore: d.raidsBefore, levy: Math.max(0, full - r[CIV.lost]), full, bulwark, greatCity });
  return r[CIV.stage];
}
/** Levy healing: once a year (the first season turn of a year), every civ's losses fall by the difficulty's percent. */
export function ladderHeal(s, D = DIFF_DEFAULT) {
  if (!knowLive(s) || !s.st.civ) return false;
  const y = Math.floor(dayOf(s.tick) / DAYS_PER_YEAR);
  if ((s.st.healYear === undefined ? -1 : s.st.healYear) >= y) return false;
  s.st.healYear = y;
  const pct = diffOf(s, D).healPct;
  for (const k of Object.keys(s.st.civ)) { const r = s.st.civ[k]; r[CIV.lost] = Math.max(0, r[CIV.lost] - Math.floor((r[CIV.lost] * pct) / 100)); }
  return true;
}

// ---- Hooks (the planner and the raid code) -----------------------------------------------------------------------
/** A host of civ's departs (thieves, raid or siege): counted as a raid, and its season stamped. */
export function noteHost(s, civ) { if (!knowLive(s)) return; const r = rowOf(s, civ); r[CIV.raids]++; r[CIV.last] = seasonIndex(s.tick); }
/** n of civ's foes were killed or captured: its levy shrinks. */
export function noteLoss(s, civ, n = 1) { if (!knowLive(s) || n <= 0) return; rowOf(s, civ)[CIV.lost] += n; }
/** One of civ's sieges failed (broken or routed): two in a row send it back to Watching for 4 years. */
export function noteSiegeFailed(s, civ) {
  if (!knowLive(s)) return;
  const r = rowOf(s, civ);
  if (++r[CIV.failed] >= LADDER.failedToQuiet) { r[CIV.failed] = 0; r[CIV.stage] = STAGE.watching; r[CIV.quiet] = seasonIndex(s.tick) + LADDER.quietYears * 4; }
}
/** Seed a civ's row (C1.6's migration): stage and raids from today's records, lastSeason = now. */
export function seedCiv(s, civ, stage, raids) {
  const r = rowOf(s, civ);
  r[CIV.stage] = Math.max(0, Math.min(3, stage | 0)); r[CIV.raids] = Math.max(0, raids | 0); r[CIV.last] = seasonIndex(s.tick);
}
/** The next threshold a civ would cross (for the Threats tab, 1.7): { stage, heads, wealth, exported? } or null at the top. */
export function nextThreshold(s, civ, D = DIFF_DEFAULT) {
  const st = civRow(s, civ)[CIV.stage], pct = diffOf(s, D).thrPct, L = LADDER;
  if (st >= STAGE.besieging) return null;
  const row = st === STAGE.watching ? L.thieves : st === STAGE.probing ? L.raid : L.siege;
  const out = { stage: st + 1, heads: thr(row.heads, pct), wealth: thr(row.wealth, pct) };
  if (row.exported) out.exported = thr(row.exported, pct);
  if (st === STAGE.raiding) out.raidsBefore = diffOf(s, D).raidsBefore;
  return out;
}
