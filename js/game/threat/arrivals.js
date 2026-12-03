// Arrivals: the seasonal planner and the civ hosts (EMBERCROWN-CITY.md 1.3, 1.4, 1.6; H1; step C1.4a). Owner H.
//
// The storyteller is retired for holds with s.st.v >= 2 (storyteller.js runs only for st.v < 2). Every hostile host
// is an actor with a HOME on the world map (a civ's living site, or a legacy role in a hold with no realm record),
// a PATH (region indices from home to the hold, travelField's descent) and a RULE that fired (1.4, read from the
// civ's REPORT of the hold, know.js, never the live hold). No timer, quota or tension picks a day.
//
// OWNER DECISION (overrides the design doc): there are no Hollow night hordes, husks rising or Rift, and no omens.
// A host is known only once someone SEES it: when it enters the hold's watch radius (1 region, +1 per manned tower
// facing it, +2 for a beacon, +1 per allied civ on its road; data WATCH). Until then its queue entry stays 'queued'
// and nothing shows; from then it is 'sighted' (On the roads, the World map, the threat chip), then 'imminent'.
//
// The planner runs on the first story hour of each season (s.st.planS = the season planned), after the realm tick:
//   1. knowSeason (rumours), ladderHeal (levy healing once a year);
//   2. every source in id order (civs by id; legacy roles in data order) steps its ladder and picks the heaviest host
//      its stage, its rule, its reach, the land and the season allow (hostFor, pure);
//   3. the seasonal ceiling (CEILING: 1 siege-class, 2 small, 1 per civ) keeps the oldest-qualifying civs (longest
//      since their last host, then id);
//   4. each kept host draws its departure day from the 'story' stream (the only draws), is queued with
//      scheduleIncident at depart + travel days, and counts as a raid of its civ (ladder noteHost).
// Queue entries carry src = [civKey, siteId, rx, ry], path, depart (tick), host (row id), rules (rule ids), why (the
// letter line), pts (the budget raidplan uses as is), side (the edge the path enters by) and seen (the tick it is seen).
// Determinism: integer arithmetic except travel days (halves, from travelField); no rt key; no Math.random.

import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, seasonOf } from '../core/time.js';
import { nextU32 } from '../core/rand.js';
import { W, H } from '../core/grid.js';
import { travelField } from '../colony/caravans.js';
import { band } from '../realm/query.js';
import { BAND } from '../realm/biomes.js';
import { CIVKINDS } from '../../data/realm/civkinds.js';
import { DATA as FACTIONS } from '../../data/factions.js';
import { ARRIVAL, CEILING, WATCH, DIFFICULTY, CALENDAR, LEGACY_SOURCES, arrivalRow } from '../../data/arrivals.js';
import { knowLive, knowSeason, reportOf, seasonIndex, alliesOf, REPORT } from './know.js';
import { ladderStep, ladderHeal, rulesMet, civRow, noteHost, levyFull, CIV, LADDER } from './ladder.js';
import { realmRecord } from './nemesis.js';
import { realmSites, hostileCivs, holdRel, liegeOf, arrivalLine } from './causes.js';
import { threatPoints } from './raidplan.js';
import { structDef } from '../world/defs.js';
import { TOWER_DEFS } from '../defence/towers.js';

const KIND_ID = CIVKINDS.map((k) => k.id);
const kindOf = (c) => (typeof c.kind === 'number' ? KIND_ID[c.kind] : c.kind);
const FACTION_ROW = Object.fromEntries((FACTIONS.faction || []).map((f) => [f.id, f]));
const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const ORDER = ['great_siege', 'siege', 'raid', 'thieves'];

/** The difficulty row (1.6) of the hold. */
export const difficultyOf = (s) => DIFFICULTY[(s.colony && s.colony.difficulty) || 'steadfast'] || DIFFICULTY.steadfast;

// ---- the rule (pure) ---------------------------------------------------------------------------------------------
/**
 * The host a source sends this season, or null (pure; the property test restates it).
 * o: { stage 0-3, met: rulesMet(...), kind (civ kind id), hostile (war, siege cause or rel <= -40), thiefOk (rel < 0),
 *      days (travel days, Infinity: no path), land (a land path), citySite (a site of size >= 4 in reach),
 *      season (index 0-3), levy (levy now), sentThisSeason }
 */
export function hostFor(o) {
  if (o.sentThisSeason || !(o.levy > 0) || !Number.isFinite(o.days)) return null;
  const cal = CALENDAR[o.season | 0];
  for (const id of ORDER) {
    const r = arrivalRow(id);
    if (!cal.hosts.includes(id) || (o.stage | 0) < r.stage || o.days > r.reach) continue;
    if (r.land && !o.land) continue;
    if (r.kinds && !r.kinds.includes(o.kind)) continue;
    if (id === 'thieves' ? !(o.thiefOk || o.hostile) || !o.met.thieves : !o.hostile) continue;
    if (id === 'raid' && !o.met.raid) continue;
    if (id === 'siege' && !(o.met.siege && o.met.raid)) continue;
    if (id === 'great_siege' && !(o.met.great && o.met.raid && o.citySite)) continue;
    return id;
  }
  return null;
}
/** The rule ids that drew a host of row `id` from report `rep` (thresholds at thrPct): 'wealth', 'people', 'exported'. */
export function drawnBy(id, rep, thrPct = 100) {
  const L = LADDER, row = id === 'thieves' ? L.thieves : id === 'raid' ? L.raid : id === 'siege' ? L.siege : L.great;
  const t = (v) => Math.floor((v * thrPct) / 100), out = [];
  if (!Array.isArray(rep)) return out;
  if (rep[REPORT.wealth] >= t(row.wealth)) out.push('wealth');
  if (rep[REPORT.people] >= t(row.heads)) out.push('people');
  if (row.exported && rep[REPORT.exported] >= t(row.exported)) out.push('exported');
  return out;
}

// ---- paths -------------------------------------------------------------------------------------------------------
/** The path from region `from` to the hold (rx, ry) down travel field tf: region indices, home first, hold last. */
export function pathTo(R, tf, from, rx, ry) {
  const n = R.n, goal = ry * n + rx, out = [from];
  let i = from;
  for (let guard = 0; i !== goal && guard < n * n; guard++) {
    const x = i % n, y = (i - x) / n;
    let best = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
      const j = yy * n + xx;
      if (tf[j] < tf[i] && (best < 0 || tf[j] < tf[best] || (tf[j] === tf[best] && j < best))) best = j;
    }
    if (best < 0) break;
    out.push(best); i = best;
  }
  return out;
}
/** Days of each step of a path (step k: path[k] -> path[k+1]); a highland step costs highPct percent (Deepcold x3). */
export function stepDays(R, tf, path, highPct = 100) {
  const out = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const d = tf[path[k]] - tf[path[k + 1]];
    out.push(band(R, path[k]) >= BAND.HIGH ? (d * highPct) / 100 : d);
  }
  return out;
}
/** The side of the hold region a path enters by ('n' | 'e' | 's' | 'w'), or null for a path inside the region. */
export function entrySide(R, path) {
  if (path.length < 2) return null;
  const n = R.n, a = path[path.length - 2], b = path[path.length - 1];
  const dx = (a % n) - (b % n), dy = ((a / n) | 0) - ((b / n) | 0);
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'e' : 'w';
  return dy > 0 ? 's' : 'n';
}

// ---- the watch (owner decision: a threat is known only when seen) -------------------------------------------------
/** Manned towers facing `side` (a soldier keeps the watch) and whether a beacon stands. */
function watchPosts(s, side) {
  const soldier = s.col.some((c) => c && c.soldier && !c.hp.dead);
  let towers = 0, beacon = false;
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    if (b.def === 'beacon') { beacon = true; continue; }
    if (!soldier || !TOWER_DEFS.includes(b.def)) continue;
    const d = structDef(b.def), sz = (d && d.size) || [1, 1], cx = b.x + sz[0] / 2, cy = b.y + sz[1] / 2;
    if (side === 'n' ? cy < H / 2 : side === 's' ? cy >= H / 2 : side === 'w' ? cx < W / 2 : side === 'e' ? cx >= W / 2 : false) towers++;
  }
  return { towers, beacon };
}
/** The watch radius in regions for a host from `side` whose road passes `allies` allied civs (WATCH). */
export function watchRadius(s, side, allies = 0, o = {}) {
  const p = watchPosts(s, side);
  const r = WATCH.base + WATCH.perTower * p.towers + (p.beacon ? WATCH.beacon : 0) + WATCH.perAlly * allies
    + (o.stronghold ? WATCH.stronghold : 0) + (o.bulwark ? WATCH.bulwark : 0);
  return Math.min(WATCH.max, r);
}

// ---- sources -----------------------------------------------------------------------------------------------------
/** The hostile sources now, in id order: realm civs (hostile, or bands that wish the hold ill), else legacy roles. */
export function civSources(s, R = realmRecord(s)) {
  if (!R) return legacySources(s);
  const out = [], sites = realmSites(s, R), hostile = new Map(hostileCivs(s, R).map((h) => [h.id, h]));
  const L = liegeOf(s, R, sites), friends = new Set(L !== null ? [L, ...alliesOf(R, L)] : []);
  const rx = s.realm.rx, ry = s.realm.ry, tf = travelField(R, rx, ry, Math.max(...ARRIVAL.map((r) => r.reach)));
  for (const c of R.tables.civs) {
    if (!c || c.fell !== null || c.id === L) continue;
    const kind = kindOf(c), h = hostile.get(c.id);
    const thiefOk = !h && arrivalRow('thieves').kinds.includes(kind) && holdRel(s, R, c.id, sites) < 0;
    if (!h && !thiefOk) continue;
    let home = null, citySite = false;
    for (const x of sites) {
      if (x.civ !== c.id) continue;
      const d = tf[x.y * R.n + x.x];
      if (!Number.isFinite(d)) continue;
      if (x.size >= (arrivalRow('great_siege').citySize | 0)) citySite = true;
      if (!home || d < home.d || (d === home.d && x.id < home.site.id)) home = { d, site: x };
    }
    const full = levyFull(R, sites, rx, ry, c.id);
    const src = { key: String(c.id), civ: c.id, kind, hostile: !!h, war: !!(h && h.war), thiefOk, citySite, full, legacy: false,
      days: home ? home.d : Infinity, land: !!home, site: home ? home.site : null, path: null, tf, R, friends, sites };
    out.push(src);
  }
  return out;
}
/** (R4 9.2) No realm record: the hostile legacy roles at a fixed travel time on a side of their own. */
export function legacySources(s) {
  const out = [];
  for (const L of LEGACY_SOURCES) {
    const f = FACTION_ROW[L.role];
    if (!f) continue;
    const rel = f.goodwill ? ((s.colony.factions && s.colony.factions[L.role]) | 0) : f.start | 0;
    if (rel >= L.hostileBelow) continue;
    const side = ['n', 'e', 's', 'w'][(L.role.length + L.role.charCodeAt(0)) % 4];
    out.push({ key: L.role, civ: L.role, kind: L.kind, hostile: L.kind !== 'band', war: false, thiefOk: L.kind === 'band', citySite: false,
      full: LADDER.legacyLevy, legacy: true, days: L.days, land: true, site: null, side });
  }
  return out;
}

// ---- the planner -------------------------------------------------------------------------------------------------
/** What each source would send now (no state written but the ladder rows): [{ src, id, rep, stage }] in source order. */
export function seasonCandidates(s, D = DIFFICULTY) {
  const now = seasonIndex(s.tick), d = difficultyOf(s), out = [];
  for (const src of civSources(s)) {
    const rep = reportOf(s, src.key);
    const stage = ladderStep(s, src.key, rep, { hostile: src.hostile || src.thiefOk, full: src.full, D });
    const row = civRow(s, src.key);
    const levy = Math.max(0, src.full - row[CIV.lost]);
    const met = rulesMet(rep, { thrPct: d.thrPct, raids: row[CIV.raids], raidsBefore: d.raidsBefore, levy, full: src.full });
    const id = hostFor({ stage, met, kind: src.kind, hostile: src.hostile, thiefOk: src.thiefOk, days: src.days, land: src.land,
      citySite: src.citySite, season: seasonOf(s.tick), levy, sentThisSeason: row[CIV.last] === now });
    if (id) out.push({ src, id, rep, stage, levy, last: row[CIV.last] });
  }
  return out;
}
/** The seasonal ceiling (1.3): at most CEILING.siege siege-class and CEILING.small small hosts, oldest-qualifying first. */
export function applyCeiling(cands) {
  const order = cands.slice().sort((a, b) => a.last - b.last || (a.src.legacy === b.src.legacy ? 0 : a.src.legacy ? 1 : -1)
    || (a.src.legacy ? 0 : a.src.civ - b.src.civ));
  const n = { siege: 0, small: 0 }, kept = new Set();
  for (const c of order) {
    const cls = arrivalRow(c.id).cls;
    if (n[cls] >= CEILING[cls]) continue;
    n[cls]++; kept.add(c);
  }
  return cands.filter((c) => kept.has(c));
}

/** The leader of a great siege: a living hero of the civ, else its ruler (figure id), or null. */
function greatLeader(s, R, civ) {
  const dead = (s.realm && s.realm.dead) || [], gone = (f) => f.died !== null || ((dead[f.id >> 5] | 0) >>> (f.id & 31)) & 1;
  for (const role of arrivalRow('great_siege').lead) {
    const f = (R.tables.figures || []).find((x) => x && x.civ === civ && x.role === role && !gone(x));
    if (f) return f.id;
  }
  return null;
}

/** Queue one host (draws its departure day from 'story'). `schedule`: storyteller.js scheduleIncident. Returns the entry. */
export function launchHost(s, c, schedule) {
  const { src, id, rep } = c, row = arrivalRow(id), d = difficultyOf(s);
  const cal = CALENDAR[seasonOf(s.tick)];
  const day0 = seasonIndex(s.tick) * DAYS_PER_SEASON;
  const day = day0 + cal.departDay[0] + (nextU32(s, 'story') % (cal.departDay[1] - cal.departDay[0] + 1));
  const depart = Math.max(s.tick, day * TICKS_PER_DAY + cal.hour * TICKS_PER_HOUR);
  let path, steps, side, allies = 0, src4;
  if (src.legacy) {
    side = src.side; path = [side]; steps = [src.days]; src4 = [src.key, null, -1, -1];
  } else {
    const R = src.R, rx = s.realm.rx, ry = s.realm.ry;
    path = pathTo(R, src.tf, src.site.y * R.n + src.site.x, rx, ry);
    steps = stepDays(R, src.tf, path, cal.highPct);
    side = entrySide(R, path) || 'n';
    const onRoad = new Set();
    for (const x of src.sites) if (x.civ !== null && src.friends.has(x.civ) && path.includes(x.y * R.n + x.x)) onRoad.add(x.civ);
    allies = onRoad.size;
    src4 = [src.key, src.site.id, src.site.x, src.site.y];
  }
  const travel = steps.reduce((a, b) => a + b, 0);
  const arrive = depart + Math.max(TICKS_PER_HOUR, Math.ceil(travel * TICKS_PER_DAY));
  // seen: the first region of the path within the watch radius (legacy: the radius in days of the last step)
  const rad = watchRadius(s, side, allies);
  let seenAfter = travel;
  if (src.legacy) seenAfter = Math.max(0, travel - rad);
  else {
    const R = src.R, n = R.n;
    let acc = 0;
    for (let k = 0; k < path.length; k++) {
      if (cheb(path[k] % n, (path[k] / n) | 0, s.realm.rx, s.realm.ry) <= rad) { seenAfter = acc; break; }
      acc += steps[k] || 0;
    }
  }
  const seen = Math.min(arrive, depart + Math.floor(seenAfter * TICKS_PER_DAY));
  // the budget: what the civ knows of the hold, capped by its levy (1.4 size column), at the difficulty's host size
  const tp = threatPoints(s, { wealth: rep ? rep[REPORT.wealth] : 0, able: rep ? rep[REPORT.people] : 0, difficultyPct: d.hostPct });
  const pts = Math.max(1, Math.min(c.levy, Math.floor((tp * row.sizePct) / 100)));
  const inc = row.incSmall && pts < row.smallBelow ? row.incSmall : row.inc;
  const subject = src.legacy ? src.key : `c${src.civ}${id === 'thieves' ? 't' : ''}`;
  const cause = ['grievance', subject];
  const rules = [id, ...(src.war ? ['war'] : src.hostile ? ['hostile'] : ['ill_will']), ...drawnBy(id, rep, d.thrPct)];
  const init = { src: src4, path, depart, host: id, rules, pts, side, seen, cause, why: arrivalLine(s, cause, rules, rep) };
  if (id === 'great_siege' && !src.legacy) { const f = greatLeader(s, src.R, src.civ); if (f !== null) init.fig = f; }
  const e = schedule(s, inc, seen, arrive, init);
  noteHost(s, src.key);
  return e;
}

/** The season turn (1.3). Returns the entries queued. */
export function planSeason(s, schedule) {
  s.st.planS = seasonIndex(s.tick);
  knowSeason(s);
  ladderHeal(s, DIFFICULTY);
  const kept = applyCeiling(seasonCandidates(s));
  return kept.map((c) => launchHost(s, c, schedule));
}
/** The hourly hook (storyteller.js, st.v >= 2): plans once a season. */
export function arrivalsHour(s, schedule) {
  if (!knowLive(s) || s.st.planS === seasonIndex(s.tick)) return [];
  return planSeason(s, schedule);
}

// ---- views (C1.7 reads these; pure) --------------------------------------------------------------------------------
/** Hosts on the road that someone has seen (stage past 'queued'), soonest first:
 *  [{ id, inc, host, src, days (whole days left, rounded up), why, side, pos: region index | null }]. */
export function roadsView(s) {
  const out = [];
  for (const e of (s.st && s.st.queue) || []) {
    if (!e.src || e.stage === 'queued') continue;
    let pos = null;
    if (Array.isArray(e.path) && Number.isInteger(e.path[0]) && e.arriveTick > e.depart) {
      const f = Math.max(0, Math.min(1, (s.tick - e.depart) / (e.arriveTick - e.depart)));
      pos = e.path[Math.min(e.path.length - 1, Math.floor(f * (e.path.length - 1) + 1e-9))];
    }
    out.push({ id: e.id, inc: e.inc, host: e.host, src: e.src, days: Math.max(0, Math.ceil((e.arriveTick - s.tick) / TICKS_PER_DAY)), why: e.why, side: e.side, pos });
  }
  return out;
}
