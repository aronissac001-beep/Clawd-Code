// Old saves under the arrivals rules: sub-record migration st.v 1 -> 2 (EMBERCROWN-CITY.md 1.6 "Old saves", 10.2, 10.3;
// step C1.6). Owner H. Registered in core/state.js's sub-record migration list (flag ARRIVALS, C1.9); idempotent.
//
// OWNER DECISION (newer than the design doc): there are no Hollow night hordes, husks rising or Rift, and no omens. A
// threat is known only once someone SEES it. So the migration, besides 1.6's list, clears what the old storyteller left:
//   - a queued or foretold horde, husk drift or Rift (causes.js HORDE_INCIDENTS) is dropped, with its warned raid record
//     and its omen letter; a live one (members on the map) leaves the map at once: its foes are removed (no loot, no
//     aftermath roll, no nemesis), and the Dawn Ledger history keeps one line ('fled');
//   - every other queued hostile entry finishes under the old rules (inc, arrival tick, cause, plan kept) but is no
//     longer foretold: it becomes a seen-not-foretold entry (src, side, why) that is sighted when it enters the watch
//     radius (arrivals.js watchRadius, in days, as the legacy roles; a deep or edgeless one SIGHTED_H hours before it
//     comes), never earlier than now. A warned raid record made by its omen is dropped (ensureRaid rebuilds it from the
//     saved plan when it is seen: same id, same plan, no draw);
//   - a non-hostile entry (a disaster or visitor the storyteller foretold, at any stage) keeps its arrival and loses
//     its warning (stage 'queued', warnTick = arriveTick: no omen letter, nothing shown before it comes);
//   - every omen letter is withdrawn (the countdown chip reads the queue, which no longer holds an omen stage).
// Then 1.6's list:
//   - know[civ] is seeded from the hold now (know.js measure) for the liege, every civ whose traders visited this year
//     (s.st.rumour, the current visits) and every hostile source that has raided the hold (its escaped raiders carried
//     word home, 1.2);
//   - each hostile source's ladder row: raids from the Dawn Ledger and the nemesis records (below), stage from today's
//     thresholds (ladder.js stageFor on its report, else on the hold now), lastSeason = now;
//   - s.st.planS = this season: the planner first runs next season, so no new host departs in the migration season;
//   - cooldowns.majorDay, small and tension stay in the save, unused;
//   - s.colony.storyteller: steady and wandering map to nothing; long_night maps to Hard thresholds with the hold's
//     current host size: s.st.diff = [thresholds difficulty id, host size difficulty id] (difficultyRow reads it);
//   - a hold with no realm record uses the legacy roles (arrivals.js legacySources) under the same rules.
// Raids of a source (the Dawn Ledger and the nemesis records): nemeses tied to the civ (s.st.nemFig) plus the grievance
// causes naming it (its role key, 'c<id>', 'c<id>t', or a nemesis of it), at most the Dawn Ledger's raidsRepelled total.
// Determinism: no rng draw, integer arithmetic, sources in id order; the same state in gives the same state out.

import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../core/time.js';
import { registerSubMigration } from '../core/state.js';
import { def } from './defs.js';
import { DIFFICULTY } from '../../data/arrivals.js';
import { DATA as FACTIONS } from '../../data/factions.js';
import { incidentDef, isHostile, SIGHTED_H } from './incidents.js';
import { HORDE_INCIDENTS, liegeOf, realmSites } from './causes.js';
import { realmRecord } from './nemesis.js';
import { civSources, watchRadius } from './arrivals.js';
import { measure, seedReport, reportOf, seasonIndex, carrierKey } from './know.js';
import { seedCiv, stageFor, civRow, CIV } from './ladder.js';
import { foeById, removeFoe } from './raiders.js';
import { upgradeRealmTv } from '../realm/tick.js';

export const ST_V = 2;
const FACTION_ROW = Object.fromEntries((FACTIONS.faction || []).map((f) => [f.id, f]));
const HORDE = new Set(HORDE_INCIDENTS);
const SURFACE = new Set(['n', 'e', 's', 'w']);

/** The storyteller mapping of 1.6: the difficulty whose thresholds a hold uses, or null (its own). */
export const STORYTELLER_THR = Object.freeze({ steady: null, wandering: null, long_night: 'hard' });

/**
 * The difficulty row a hold plays by (1.6): its own row, except a migrated Long Night hold (s.st.diff = [thr, host]):
 * the thresholds, raids before a siege, beast period and healing of `thr`, the host size of `host`. Pure.
 */
export function difficultyRow(s, D = DIFFICULTY) {
  const own = D[(s && s.colony && s.colony.difficulty) || 'steadfast'] || D.steadfast;
  const o = s && s.st && Array.isArray(s.st.diff) ? s.st.diff : null;
  if (!o || !D[o[0]]) return own;
  return { ...D[o[0]], hostPct: (D[o[1]] || own).hostPct };
}

// ---- the queue ------------------------------------------------------------------------------------------------------
const dropLetters = (s, pred) => { if (Array.isArray(s.st.letters)) s.st.letters = s.st.letters.filter((l) => !pred(l)); };
function dropRaidRecord(s, id) {
  const k = s.raids.findIndex((r) => r.id === id);
  if (k < 0) return;
  const r = s.raids[k];
  for (const fid of r.members.slice()) { const f = foeById(s, fid); if (f) removeFoe(s, f); }
  s.raids.splice(k, 1);
  if (s.st.live) delete s.st.live[String(id)];
}
const subjectOf = (e) => (Array.isArray(e.cause) && e.cause[0] === 'grievance' && typeof e.cause[1] === 'string' ? e.cause[1] : 'road');
/** The tick an old hostile entry is first seen (never before now). */
export function legacySeen(s, e) {
  const side = e.plan && e.plan.edge ? e.plan.edge.side : e.side;
  const lead = SURFACE.has(side) ? watchRadius(s, side) * TICKS_PER_DAY : SIGHTED_H * TICKS_PER_HOUR;
  return Math.min(e.arriveTick, Math.max(s.tick, e.arriveTick - lead));
}
/** Drop the hordes and the omens from the queue and the raids; convert the rest (see the head). Returns counts. */
export function migrateQueue(s) {
  const st = s.st, n = { dropped: 0, converted: 0, unwarned: 0, live: 0, letters: 0 };
  const keep = [], dropped = new Set();
  for (const e of st.queue || []) {
    const inc = incidentDef(e.inc);
    if (HORDE.has(e.inc)) { dropped.add(e.id); dropRaidRecord(s, e.id); n.dropped++; continue; }
    if (e.src) { keep.push(e); continue; }   // a planner entry: already seen-not-foretold
    if (!isHostile(inc)) { e.stage = 'queued'; e.warnTick = e.arriveTick; n.unwarned++; keep.push(e); continue; }
    if (e.stage === 'sighted' || e.stage === 'imminent') { keep.push(e); continue; }   // a host already seen at the edge
    const r = s.raids.find((x) => x.id === e.id);
    if (r && r.stage === 'warned') { s.raids.splice(s.raids.indexOf(r), 1); e.raid = null; }
    const side = e.plan && e.plan.edge ? e.plan.edge.side : e.side || null;
    e.stage = 'queued';
    e.warnTick = legacySeen(s, e);
    e.src = [subjectOf(e), null, -1, -1];
    if (side) { e.side = side; e.path = [side]; }
    if (e.depart === undefined) e.depart = Math.min(s.tick, e.warnTick);
    n.converted++;
    keep.push(e);
  }
  st.queue = keep;
  // live hordes (members on the map): they leave at once; one history line each
  for (const r of s.raids.slice()) {
    if (!HORDE.has(r.inc)) continue;
    const live = (st.live && st.live[String(r.id)]) || { deaths: 0, downed: 0 };
    const was = r.stage === 'active' || r.stage === 'retreat';
    dropRaidRecord(s, r.id);
    if (was) {
      const inc = incidentDef(r.inc);
      st.history.push({ inc: r.inc, cat: inc ? inc.cat : 'major', day: Math.floor(s.tick / TICKS_PER_DAY), result: 'fled', deaths: live.deaths | 0, downed: (live.downed | 0) > 0, after: [] });
      if (st.history.length > 40) st.history.splice(0, st.history.length - 40);
      n.live++;
    }
  }
  const before = Array.isArray(st.letters) ? st.letters.length : 0;
  dropLetters(s, (l) => l.kind === 'omen' || (l.data && dropped.has(l.data.entry)));
  n.letters = before - (Array.isArray(st.letters) ? st.letters.length : 0);
  return n;
}

// ---- reports and the ladder -----------------------------------------------------------------------------------------
/** The civ keys whose traders visited this year (s.st.rumour, then the current visits), in first-seen order. */
export function tradersThisYear(s) {
  const out = [], add = (k) => { if (k !== null && k !== undefined && !out.some((x) => String(x) === String(k))) out.push(k); };
  const facOf = (tr) => { const t = def('trader', tr); return t ? t.faction : (typeof tr === 'string' ? tr : null); };
  for (const r of (s.st && s.st.rumour) || []) if (Array.isArray(r)) add(carrierKey(s, facOf(r[1])));
  const tr = s.colony && s.colony.trade;
  for (const v of (tr && tr.visits) || []) add(carrierKey(s, typeof v.fac === 'string' ? v.fac : facOf(v.trader)));
  return out;
}
/** The raids a source has sent, from the nemesis records and the grievance causes, at most the Dawn Ledger's total. */
export function raidsOf(s, src) {
  const civ = src.civ;
  let n = 0;
  for (const r of (s.st && s.st.nemFig) || []) if (r[2] === civ) n++;
  const bind = (s.realm && s.realm.bind) || {};
  for (const c of (s.st && s.st.causes) || []) {
    if (!Array.isArray(c) || c[0] !== 'grievance' || typeof c[1] !== 'string') continue;
    const k = c[1], m = /^c(\d+)t?$/.exec(k);
    if (/^m\d+$/.test(k)) continue;   // a nemesis: counted from nemFig above
    if (k === src.key || (m && +m[1] === civ) || (!src.legacy && bind[k] === civ)) n++;
  }
  const L = s.colony && s.colony.ledger && s.colony.ledger.total ? s.colony.ledger.total.raidsRepelled | 0 : 0;
  return Math.min(n, L);
}
/** Seed reports and ladder rows (1.6). Returns { knew: [keys], civs: [[key, stage, raids]] }. */
export function seedWorld(s) {
  const R = realmRecord(s), now = measure(s), knew = [];
  const know = (k) => { if (k === null || k === undefined || knew.includes(String(k))) return; seedReport(s, k, now); knew.push(String(k)); };
  if (R) { const L = liegeOf(s, R, realmSites(s, R)); if (Number.isInteger(L)) know(L); }
  else if (FACTION_ROW.hearthwatch) know('hearthwatch');
  for (const k of tradersThisYear(s)) {
    if (R ? Number.isInteger(k) && R.tables.civs[k] : FACTION_ROW[k]) know(k);
  }
  const d = difficultyRow(s), civs = [];
  for (const src of civSources(s, R)) {
    const raids = raidsOf(s, src);
    if (raids > 0) know(src.key);
    const rep = reportOf(s, src.key) || now;
    const stage = src.hostile || src.thiefOk ? Math.min(stageFor(rep, { thrPct: d.thrPct, raids, raidsBefore: d.raidsBefore, levy: src.full, full: src.full }), src.hostile ? 3 : 1) : 0;
    seedCiv(s, src.key, stage, raids);
    civs.push([src.key, civRow(s, src.key)[CIV.stage], raids]);
  }
  return { knew, civs };
}

// ---- the migration --------------------------------------------------------------------------------------------------
/** st.v 1 -> 2 (idempotent). Returns true when it changed s. */
export function migrateSt(s) {
  if (!s || !s.st || (s.st.v | 0) >= ST_V) return false;
  migrateQueue(s);
  const thr = STORYTELLER_THR[s.colony && s.colony.storyteller];
  if (thr) s.st.diff = [thr, (s.colony && s.colony.difficulty) || 'steadfast'];
  s.st.v = ST_V;   // reports and ladder rows are written only once the rules run (know.js knowLive)
  seedWorld(s);
  s.st.planS = seasonIndex(s.tick);
  return true;
}

registerSubMigration('realm.tv', (s) => upgradeRealmTv(s), { flag: 'ARRIVALS', order: 20 });
registerSubMigration('st.v', migrateSt, { flag: 'ARRIVALS', order: 30 });
