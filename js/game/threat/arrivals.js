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
import { hash32 } from '../core/rand.js';
import { dayOf, yearOf, SEASONS } from '../core/time.js';
import { incidentDef, isHostile, logicOf, registerIncidentLogic } from './incidents.js';
import { sendLetter, textOf, onChoice } from './letters.js';   // v0.9.3 MIG
import { spawnColonist } from '../people/colonists.js';   // v0.9.3 ship: the wave's own join
import { addThought } from '../people/mood.js';
import { fromPlain } from '../core/schema.js';
import { spawn as spawnItem } from '../work/items.js';
import { holdCentre } from '../colony/centre.js';
import { NEEDS } from '../../data/balance.js';
import { generateColonist } from '../people/colonists.js';
import { toPlain } from '../core/schema.js';
import { nearNamedPeoples, callOf } from './events2.js';
import { caravanSources } from '../colony/caravans.js';
import { measure, adultsOf, knowers, LOCAL } from './know.js';
import { headCount, popCapOf as famPopCap, softCapOf } from '../people/family.js';
import { liveCauses } from './causes.js';
import { foodDays } from '../../data/advice.js';
import { EVENT_INDEX } from '../../data/realm/events.js';
import { ancSeason } from '../../data/ancestries.js';
import { planBeasts } from './beasts/index.js';
import { GUEST } from '../../data/arrivals.js';
import { TIERS } from '../../data/tavern.js';
import { reportedTier } from './know.js';
import { spyglassRegions } from '../colony/research.js';
import { PACT_INDEX } from '../../data/realm/pacts.js';
import { COMMANDS, registerApplier, ARRIVAL_SWITCHES } from '../core/commands.js';
import { def as defRow } from '../colony/defs.js';
import { reachOn, SNUG_TILES } from '../people/mood.js';
import { roomInfo } from '../world/rooms.js';
import { cityMod, cityOn, typeOf, worldEffect } from '../city/citytype.js';
import { lawScale } from '../city/citymod.js';
import { scaleOf } from '../city/scale.js';
import { creedIdOf, civCreed, peopleCreed } from '../people/creed.js';
import { newcomersLine, settlerJoins, placeOf } from '../colony/knowsources.js';   // v0.9.9 SRC

const KIND_ID = CIVKINDS.map((k) => k.id);
const kindOf = (c) => (typeof c.kind === 'number' ? KIND_ID[c.kind] : c.kind);
const FACTION_ROW = Object.fromEntries((FACTIONS.faction || []).map((f) => [f.id, f]));
const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const ORDER = ['great_siege', 'siege', 'raid', 'thieves'];

// ---- C7.6: arrivals in a city (EMBERCROWN-CITY.md 4.7, 4.8). The hooks are city/inbound.js's (installInbound); with
// none installed, or a hold that is no district of the live city, every function below takes its single-hold path, so
// the legacy hashes hold.
//   city(s)                    -> the live city's record or null
//   inbound(s, rec, dist, e)   -> put host e on an abstract district's inbound list
//   hour(s, schedule)          -> each live hour: pending levy notes, the live district's inbound into the queue
//   roads(s)                   -> seen hosts bound for abstract districts (On the roads)
let cityHook = null;
/** Install (or clear, with null) the city hooks. */
export function setCityArrivals(h) { cityHook = h && typeof h === 'object' ? h : null; }
const cityOf = (s) => (cityHook && cityHook.city ? cityHook.city(s) || null : null);
/** The region the planner measures a city from: its capital (so its draws do not depend on the live district). */
function cityAnchor(rec) {
  const c = rec.districts.find((d) => d.id === rec.capital) || rec.districts[0];
  return c ? { rx: c.rx, ry: c.ry } : null;
}
/** Districts a host may aim at: all but strongholds (unless the city is only strongholds). */
const targetable = (rec) => { const t = rec.districts.filter((d) => d.role !== 'stronghold'); return t.length ? t : rec.districts.slice(); };
/** C7.6 (4.7): a host's target district: the richest, the capital's fame weighing for it, the nearer side winning
 *  ties; sieges lean to the capital. Pure: [{ d, days }] in id order, fame, host row id. Returns the chosen entry. */
export function chooseTarget(opts, fame = 0, hostId = 'raid', capital = 0) {
  let best = null, bestScore = -Infinity;
  const siege = hostId === 'siege' || hostId === 'great_siege';
  for (const o of opts) {
    if (!Number.isFinite(o.days)) continue;
    const cap = o.d.id === capital ? Math.floor(Math.max(0, fame | 0) / 2) + (siege ? 200 : 0) : 0;
    const score = Math.floor(Math.max(0, o.d.wealth | 0) / 100) + cap - Math.round(o.days * 10);
    if (score > bestScore || (score === bestScore && o.d.id < best.d.id)) { best = o; bestScore = score; }
  }
  return best;
}
/** C7.6 (4.8): the first stronghold district (not `target`) whose region lies on `path` after its home. */
export function interceptOf(rec, R, path, target) {
  const n = R.n;
  for (let k = 1; k < path.length; k++) {
    const x = path[k] % n, y = (path[k] - x) / n;
    const d = rec.districts.find((q) => q.role === 'stronghold' && q.id !== target.id && q.rx === x && q.ry === y);
    if (d) return { d, k };
  }
  return null;
}
/** The city's watch radius on a host's road: the base, allies on the road, a stronghold within 1 region of the road,
 *  the Bulwark's warning (no towers: they belong to one district's map). */
function cityWatch(s, rec, R, path, allies) {
  const n = R.n;
  let near = false;
  for (const p of path) {
    const x = p % n, y = (p - x) / n;
    if (rec.districts.some((d) => d.role === 'stronghold' && cheb(x, y, d.rx, d.ry) <= 1)) { near = true; break; }
  }
  return Math.min(WATCH.max, WATCH.base + WATCH.perAlly * allies + (near ? WATCH.stronghold : 0) + cityMod(s, 'warnRegions'));
}

/** The difficulty row (1.6) of the hold. */
export const difficultyOf = (s) => {
  const own = DIFFICULTY[(s.colony && s.colony.difficulty) || 'steadfast'] || DIFFICULTY.steadfast;
  const o = s.st && Array.isArray(s.st.diff) ? s.st.diff : null;   // a migrated Long Night hold (migrate-st.js)
  return o && DIFFICULTY[o[0]] ? { ...DIFFICULTY[o[0]], hostPct: (DIFFICULTY[o[1]] || own).hostPct } : own;
};

// ---- the rule (pure) ---------------------------------------------------------------------------------------------
/**
 * The host a source sends this season, or null (pure; the property test restates it).
 * o: { stage 0-3, met: rulesMet(...), kind (civ kind id), hostile (war, siege cause or rel <= -40), thiefOk (rel < 0),
 *      days (travel days, Infinity: no path), land (a land path), citySite (a site of size >= 4 in reach),
 *      season (index 0-3), levy (levy now), sentThisSeason,
 *      siegeFirst (C5.3b: the hold is a Bulwark, WORLD_EFFECTS siegeNotRaid), levyOk (the levy is >= the siege share) }
 */
export function hostFor(o) {
  if (o.sentThisSeason || !(o.levy > 0) || !Number.isFinite(o.days)) return null;
  const cal = CALENDAR[o.season | 0];
  for (const id of ORDER) {
    const r = arrivalRow(id);
    // C5.3b: a Bulwark (siegeFirst) is besieged at the raid thresholds: a civ that would raid it sends a siege instead
    const conv = id === 'siege' && !!o.siegeFirst && o.levyOk !== false && !!o.met.raid;
    if (!cal.hosts.includes(id) || (o.stage | 0) < (conv ? arrivalRow('raid').stage : r.stage) || o.days > r.reach) continue;
    if (r.land && !o.land) continue;
    if (r.kinds && !r.kinds.includes(o.kind)) continue;
    if (id === 'thieves' ? !(o.thiefOk || o.hostile) || !o.met.thieves : !o.hostile) continue;
    if (id === 'raid' && !o.met.raid) continue;
    if (id === 'siege' && !conv && !(o.met.siege && o.met.raid)) continue;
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
  const r = WATCH.base + WATCH.perTower * p.towers + (p.towers > 0 ? spyglassRegions(s) : 0) + (p.beacon ? WATCH.beacon : 0) + WATCH.perAlly * allies
    + (o.stronghold ? WATCH.stronghold : 0) + Math.max(o.bulwark ? WATCH.bulwark : 0, cityMod(s, 'warnRegions'));   // C5.3b: a Bulwark +1
  return Math.min(WATCH.max, r);
}

// ---- sources -----------------------------------------------------------------------------------------------------
/** The hostile sources now, in id order: realm civs (hostile, or bands that wish the hold ill), else legacy roles. */
export function civSources(s, R = realmRecord(s)) {
  if (!R) return legacySources(s);
  const out = [], sites = realmSites(s, R), hostile = new Map(hostileCivs(s, R).map((h) => [h.id, h]));
  const L = liegeOf(s, R, sites), friends = new Set(L !== null ? [L, ...alliesOf(R, L)] : []);
  const city = cityOf(s), anc = city && cityAnchor(city);   // C7.6: a city is measured from its capital
  const rx = anc ? anc.rx : s.realm.rx, ry = anc ? anc.ry : s.realm.ry, tf = travelField(R, rx, ry, Math.max(...ARRIVAL.map((r) => r.reach)));
  for (const c of R.tables.civs) {
    if (!c || c.fell !== null || c.id === L) continue;
    const kind = kindOf(c), pi = pactWith(s, c.id);
    if (pi === PACT_INDEX.truce || pi === PACT_INDEX.vassal) continue;   // C6.3 (7.1): a truce stops hosts; a vassal's raids stop
    const h = hostile.get(c.id) || (pi === PACT_INDEX.war ? { id: c.id, war: true } : undefined);   // at war with the hold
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

// ---- the switches (Settings > Threats; v0.5.3: C2.10 found them unwired) ------------------------------------------
// s.st.sw = { off: [switch ids, sorted], pop?, strict? } (absent: all on, the default caps). The command arrivalSet sets
// it; the planner reads it: civ hosts here (seasonCandidates: thieves and raids under 'raids', sieges and great sieges
// under 'sieges'), the Lamplost thieves under 'raids' and the cavern pack under 'deepBeasts' (planCavern), the wild
// (planWild) and the lairs (beasts/index.js planBeasts: 'worldBeasts', 'deepBeasts'). A switch stops new plans from the
// next season turn; hosts already on the road come on. The caps are read by people/family.js (popCapOf, strictCapOf).
const HOST_SWITCH = Object.freeze({ thieves: 'raids', raid: 'raids', siege: 'sieges', great_siege: 'sieges' });
/** Apply a switch (on: boolean) or a cap (n: 20-200) to s.st.sw; an all-default record is removed (the legacy hash). */
export function setArrival(s, key, { on, n } = {}) {
  const r = s.st.sw && typeof s.st.sw === 'object' ? s.st.sw : {};
  if (ARRIVAL_SWITCHES.includes(key)) {
    const off = new Set(Array.isArray(r.off) ? r.off.filter((k) => ARRIVAL_SWITCHES.includes(k)) : []);
    if (on) off.delete(key); else off.add(key);
    r.off = ARRIVAL_SWITCHES.filter((k) => off.has(k));
    if (!r.off.length) delete r.off;
  } else if (key === 'pop' || key === 'strict') {
    if (!Number.isInteger(n) || n < 20 || n > 200) return false;
    r[key] = n;
  } else return false;
  if (Object.keys(r).length) s.st.sw = r; else delete s.st.sw;
  return true;
}
/** Register the arrivalSet applier (idempotent). */
export function installArrivalCommand() {
  installMigrantWaves();   // v0.9.3 MIG: after installEvents2 (installThreat registers the incidents first)
  if ('arrivalSet' in COMMANDS) registerApplier('arrivalSet', (s, c) => (setArrival(s, c.key, c) ? { ok: true } : { ok: false, reason: 'arrivalSet' }));
}

// ---- the planner -------------------------------------------------------------------------------------------------
/** What each source would send now (no state written but the ladder rows): [{ src, id, rep, stage }] in source order. */
export function seasonCandidates(s, D = DIFFICULTY) {
  const now = seasonIndex(s.tick), d = difficultyOf(s), out = [];
  // C5.3b (6.2, 1.4): a Bulwark or a Great City draws great sieges; a Bulwark is besieged rather than raided. With no
  // city record every flag is false, so the legacy hashes hold.
  const city = cityOn(s), bulwark = city && typeOf(s) === 'bulwark', greatCity = city && scaleOf(s).id === 'great';
  const siegeFirst = city && worldEffect(s, 'siegeNotRaid');
  for (const src of civSources(s)) {
    const rep = reportOf(s, src.key);
    const stage = ladderStep(s, src.key, rep, { hostile: src.hostile || src.thiefOk, full: src.full, D, bulwark, greatCity });
    const row = civRow(s, src.key);
    const levy = Math.max(0, src.full - row[CIV.lost]);
    const met = rulesMet(rep, { thrPct: d.thrPct, raids: row[CIV.raids], raidsBefore: d.raidsBefore, levy, full: src.full, bulwark, greatCity });
    const levyOk = !(src.full > 0) || levy * 100 >= LADDER.siege.levyPct * src.full;
    const id = hostFor({ stage, met, kind: src.kind, hostile: src.hostile, thiefOk: src.thiefOk, days: src.days, land: src.land,
      citySite: src.citySite, season: seasonOf(s.tick), levy, sentThisSeason: row[CIV.last] === now, siegeFirst, levyOk });
    const conv = id === 'siege' && siegeFirst && !(met.siege && met.raid);
    if (id && !swOff(s, HOST_SWITCH[id])) out.push({ src, id, rep, stage, levy, last: row[CIV.last], ...(conv ? { conv: true } : {}) });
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
  let path, steps, side, allies = 0, src4, city = null, target = null, stop = null;
  if (src.legacy) {
    side = src.side; path = [side]; steps = [src.days]; src4 = [src.key, null, -1, -1];
  } else {
    const R = src.R, home = src.site.y * R.n + src.site.x;
    let rx = s.realm.rx, ry = s.realm.ry, tf = src.tf;
    city = cityOf(s);
    if (city) {   // C7.6 (4.7): aim at a district; (4.8) a stronghold on the road stops it first
      const reach = Math.max(...ARRIVAL.map((r) => r.reach));
      const opts = targetable(city).map((d) => { const f = travelField(R, d.rx, d.ry, reach); return { d, days: f[home], tf: f }; });
      target = chooseTarget(opts, rep ? rep[REPORT.fame] : 0, id, city.capital);
      if (target) { tf = target.tf; rx = target.d.rx; ry = target.d.ry; } else city = null;
    }
    path = pathTo(R, tf, home, rx, ry);
    if (city) { const ic = interceptOf(city, R, path, target.d); stop = ic ? ic.d : target.d; if (ic) path = path.slice(0, ic.k + 1); }
    steps = stepDays(R, tf, path, cal.highPct);
    side = entrySide(R, path) || 'n';
    const onRoad = new Set();
    for (const x of src.sites) if (x.civ !== null && src.friends.has(x.civ) && path.includes(x.y * R.n + x.x)) onRoad.add(x.civ);
    allies = onRoad.size;
    src4 = [src.key, src.site.id, src.site.x, src.site.y];
  }
  const travel = steps.reduce((a, b) => a + b, 0);
  const arrive = depart + Math.max(TICKS_PER_HOUR, Math.ceil(travel * TICKS_PER_DAY));
  // seen: the first region of the path within the watch radius (legacy: the radius in days of the last step)
  const rad = city ? cityWatch(s, city, src.R, path, allies) : watchRadius(s, side, allies);
  let seenAfter = travel;
  if (src.legacy) seenAfter = Math.max(0, travel - rad);
  else {
    const R = src.R, n = R.n;
    const far = city ? (x, y) => Math.min(...city.districts.map((d) => cheb(x, y, d.rx, d.ry))) : (x, y) => cheb(x, y, s.realm.rx, s.realm.ry);
    let acc = 0;
    for (let k = 0; k < path.length; k++) {
      if (far(path[k] % n, (path[k] / n) | 0) <= rad) { seenAfter = acc; break; }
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
  const rules = [id, ...(src.war ? ['war'] : src.hostile ? ['hostile'] : ['ill_will']), ...(c.conv ? ['bulwark'] : []), ...drawnBy(c.conv ? 'raid' : id, rep, d.thrPct)];
  const init = { src: src4, path, depart, host: id, rules, pts, side, seen, cause, why: arrivalLine(s, cause, rules, rep) };
  if (id === 'great_siege' && !src.legacy) { const f = greatLeader(s, src.R, src.civ); if (f !== null) init.fig = f; }
  if (city) {
    init.dist = stop.id;
    if (stop !== target.d) init.then = target.d.id;
    if (stop.id !== city.live && cityHook.inbound) {   // an abstract district: its inbound list (city/inbound.js)
      const x = cityHook.inbound(s, city, stop.id, { ...init, inc, civ: src.key, due: Math.ceil(arrive / TICKS_PER_HOUR) });
      noteHost(s, src.key);
      return x;
    }
  }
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
  const out = kept.map((c) => launchHost(s, c, schedule));
  planSources(s, schedule);   // C1.4b: peaceful civ parties, then lairs, the cavern, the wild (not in the return: civ hosts only)
  return out;
}
/** The hourly hook (storyteller.js, st.v >= 2): plans once a season. */
export function arrivalsHour(s, schedule) {
  if (cityHook && cityHook.hour && cityOf(s)) cityHook.hour(s, schedule);   // C7.6: the city's inbound and levy notes
  if (!knowLive(s) || s.st.planS === seasonIndex(s.tick)) return [];
  return planSeason(s, schedule);
}

// ---- views (C1.7 reads these; pure) --------------------------------------------------------------------------------
/** Hosts on the road that someone has seen (stage past 'queued'), soonest first:
 *  [{ id, inc, host, src, days (whole days left, rounded up), why, side, pos: region index | null }]. */
export function roadsView(s) {
  const out = [];
  for (const e of (s.st && s.st.queue) || []) {
    if (!e.src || e.stage === 'queued') continue;   // C1.4b: every seen party with an incident (hosts, beasts, migrants, herds)
    let pos = null;
    if (Array.isArray(e.path) && Number.isInteger(e.path[0]) && e.arriveTick > e.depart) {
      const f = Math.max(0, Math.min(1, (s.tick - e.depart) / (e.arriveTick - e.depart)));
      pos = e.path[Math.min(e.path.length - 1, Math.floor(f * (e.path.length - 1) + 1e-9))];
    }
    out.push({ id: e.id, inc: e.inc, host: e.host, src: e.src, days: Math.max(0, Math.ceil((e.arriveTick - s.tick) / TICKS_PER_DAY)), why: e.why, side: e.side, pos });
  }
  // C7.6: seen hosts bound for the city's other districts (each with dist, name, stronghold; sorted after the live ones)
  if (cityHook && cityHook.roads && cityOf(s)) for (const x of cityHook.roads(s)) out.push({ ...x, id: -x.id, city: true });
  return out;
}

// =====================================================================================================================
// C1.4b: peaceful, beast and wild sources (EMBERCROWN-CITY.md 1.4 migrant, refugee, caravan, envoy, world-beast,
// deep-beast, cavern, hollow, wildlife, relief and pilgrim rows). Owner H.
//
// Order of a season turn after the civ hosts (1.3 "civs by id, then lairs, cavern, taint, wild"): migrant wave,
// refugees, caravans and envoys (civs by id), then the lairs (world beasts, deep beasts: beasts/index.js planBeasts),
// the cavern (packs, the Lamplost), the taint (retired: no Hollow host, owner decision) and the wild (herds, packs).
// Draws: hash32(seed, season, tag) only, never a stream, so the civ hosts' 'story' draws are untouched.
// What is read: waves size from REPORTS (what the world knows), never the live hold; beasts, the deep and the wild
// notice for themselves (live wealth and fame, last season's deep noise and wild anger: know.js s.st.loc).
// Nothing is foretold: a party from a site is seen on entering the watch radius, like a host; a deep or wild party
// (it comes from inside the hold's own region) is seen when it arrives.
// Saved state (lazy, plain JSON in s.st; only written while knowLive):
//   s.st.waves = migrant waves sent;  s.st.refD = the last realm event day refugees were drawn from
//   s.st.cy    = { [civKey]: [year, caravans planned that year] }
//   s.st.bs    = [last world-beast season, last deep-beast season, last Lamplost trade season] (-1: never)
//   s.st.road  = [{ id (negative int), k: 'caravan' | 'envoy' | 'guest', civ, site, src, path, depart, arrive, seen, why, n,
//                  people, reason, tier (guests: the reported tier that drew them) }] parties that are not incidents; K's
//                  trade.js and visitors.js take them (dueParties, takeParty)
//   s.st.roadN = the last party id handed out (ids -1, -2, ...)

/**
 * The source rows (Steadfast; the difficulty's thrPct scales every threshold). G moves them to js/data/arrivals.js
 * SOURCE (request); the planner reads them only through this object.
 */
export const SOURCE = Object.freeze({
  migrants: Object.freeze({ reach: 12, fixedWaves: 2, fixedSeasons: 2, fixed: Object.freeze([3, 5]), wealthPer: 2000, fame: 20,
    base: 2, wealthDiv: 6000, fameDiv: 20, cap: Object.freeze([[90, 20], [40, 16], [0, 12]]), seasons: Object.freeze([0, 1]),
    crisisFoodDays: 3, peoples: 3 }),
  refugees: Object.freeze({ reach: 8, base: 2, perSize: 1, max: 8 }),
  caravan: Object.freeze({ perYear: 1, pact: 1, fairstead: 1 }),
  envoy: Object.freeze({ season: 2, size: Object.freeze([1, 3]) }),
  world_beast: Object.freeze({ regions: 6, heads: 30, wealth: 50000, fame: 60, daysPerRegion: 2, wyrmDays: 3 }),
  deep_beast: Object.freeze({ wealth: 30000, noiseDiv: 128, periodLess: 2, periodMin: 2 }),
  cavern: Object.freeze({ packFloor: 32, lampFloor: 96, tradeSeasons: 4, ptsPerNoise: 4 }),
  hollow: Object.freeze({ retired: true }),   // owner decision: no Hollow incursion; taint stays on the map, no host
  wildlife: Object.freeze({ herdSeasons: Object.freeze([0, 1]), legacyWild: 128, ptsPerAnger: 4 }),
  relief: Object.freeze({ dormant: 'C6' }),    // an ally's host when the hold is besieged and asks (a letter verb)
  // same-creed civs to a Shrinehold or after a creed festival (live since C5.3b; `dormant` keeps the stage it woke in)
  pilgrims: Object.freeze({ dormant: 'C5', size: Object.freeze([2, 6]), reach: 12 }),
});
export const SOURCE_IDS = Object.freeze(Object.keys(SOURCE));

const sh = (s, ...p) => hash32('arr4b', (s.seed >>> 0) || 0, ...p) >>> 0;
const thrOf = (s, v) => Math.floor((v * difficultyOf(s).thrPct) / 100);
const swOff = (s, k) => !!(s.st && s.st.sw && Array.isArray(s.st.sw.off) && s.st.sw.off.includes(k));
/** The population cap (1.6, 3.2; C2.8): family.js popCapOf (rules 1: the player's cap under 30; rules 2: the player's
 *  cap 20-200, default CAPS2.soft 150). Waves, refugees and joiners stop here. */
export const popCapOf = (s) => famPopCap(s);
/** Last season's local measures (the planner runs on a season's first hour): { noise, anger } 0-255. */
export function lastLocal(s) {
  const l = s.st && s.st.loc, now = seasonIndex(s.tick);
  if (!Array.isArray(l) || l[0] !== now - 1) return { noise: 0, anger: 0 };
  return { noise: Math.min(LOCAL.cap, Math.floor((l[1] + l[2] * LOCAL.blastPer) / LOCAL.deepDiv)), anger: Math.min(LOCAL.cap, l[3] + l[4] * LOCAL.huntPer) };
}
/** The departure tick of a party (the season's calendar window, by hash) and its arrival after `travel` days. */
function departOf(s, tag, travel) {
  const cal = CALENDAR[seasonOf(s.tick)], day0 = seasonIndex(s.tick) * DAYS_PER_SEASON;
  const day = day0 + cal.departDay[0] + (sh(s, seasonIndex(s.tick), tag) % (cal.departDay[1] - cal.departDay[0] + 1));
  const depart = Math.max(s.tick, day * TICKS_PER_DAY + cal.hour * TICKS_PER_HOUR);
  return { depart, arrive: depart + Math.max(TICKS_PER_HOUR, Math.ceil(travel * TICKS_PER_DAY)) };
}
/** A road from a site (region index `from`) to the hold: path, step days, side, total days and the seen tick. */
export function roadFrom(s, R, tf, from, friends, sites, depart, arrive0 = null) {
  const cal = CALENDAR[seasonOf(s.tick)];
  const path = pathTo(R, tf, from, s.realm.rx, s.realm.ry), steps = stepDays(R, tf, path, cal.highPct);
  const side = entrySide(R, path) || 'n', travel = steps.reduce((a, b) => a + b, 0);
  const onRoad = new Set();
  for (const x of sites || []) if (x.civ !== null && friends && friends.has(x.civ) && path.includes(x.y * R.n + x.x)) onRoad.add(x.civ);
  const arrive = arrive0 !== null ? arrive0 : depart + Math.max(TICKS_PER_HOUR, Math.ceil(travel * TICKS_PER_DAY));
  return { path, steps, side, travel, arrive, seen: seenTick(s, R, path, steps, side, onRoad.size, depart, arrive) };
}
/** The tick a party on `path` (steps in days) is seen: when it enters the watch radius. */
export function seenTick(s, R, path, steps, side, allies, depart, arrive) {
  const rad = watchRadius(s, side, allies), n = R.n;
  let acc = 0, seenAfter = null;
  for (let k = 0; k < path.length; k++) {
    if (cheb(path[k] % n, (path[k] / n) | 0, s.realm.rx, s.realm.ry) <= rad) { seenAfter = acc; break; }
    acc += steps[k] || 0;
  }
  return seenAfter === null ? arrive : Math.min(arrive, depart + Math.floor(seenAfter * TICKS_PER_DAY));
}

// ---- migrant waves (pure rule) -------------------------------------------------------------------------------------
/**
 * The size of the next migrant wave, or 0 (pure; the test restates it).
 * o: { wave (1-based number of this wave), season (hold season index), rep (the best report of the source civs, or
 *      null), heads, cap (population cap), soft (rules 2: the soft cap, else 0), adults, crisis (food or beds),
 *      fixedRoll (0..), thrPct }
 */
export function waveSize(o, M = SOURCE.migrants) {
  const room = Math.max(0, o.cap - o.heads);
  if (room <= 0) return 0;
  let n;
  if (o.wave <= M.fixedWaves && o.season < M.fixedSeasons) n = M.fixed[0] + ((o.fixedRoll >>> 0) % (M.fixed[1] - M.fixed[0] + 1));
  else {
    if (!Array.isArray(o.rep) || !M.seasons.includes(o.season % 4)) return 0;
    const t = (v) => Math.floor((v * (o.thrPct || 100)) / 100);
    const w = o.rep[REPORT.wealth] | 0, f = o.rep[REPORT.fame] | 0;
    if (!(w >= t(M.wealthPer * o.wave) || f >= t(M.fame))) return 0;
    let cap = 12;
    for (const [a, c] of M.cap) if ((o.adults | 0) >= a) { cap = c; break; }
    n = Math.min(cap, M.base + Math.floor(w / M.wealthDiv) + Math.floor(f / M.fameDiv));
  }
  if (o.crisis) n = Math.max(1, Math.floor(n / 2));
  // rules 2 (3.2): from the soft cap a wave comes at half size (o.soft is passed only at rules 2)
  if (o.soft > 0 && o.heads >= o.soft) n = Math.max(1, Math.floor(n / 2));
  return Math.min(n, room);
}
// ---- housing bands (City C4.6b, EMBERCROWN-CITY.md 8.6) ----------------------------------------------------------------
// In a hold with a reach record (people/mood.js reachOn; ERAS2), a wave is sized partly by the free beds of a quality its
// peoples accept: a people with a snug-room thought (Murrow) wants a bed in a room of SNUG_TILES or fewer, a people that
// leans to the House circle (circleBias.house) wants a room of Fine tier or better (BED_FINE_TIER), any other people any
// bed. A bed counts when any of the wave's peoples accepts it (no peoples, a world-less hold: every bed). The part of the
// wave with no such bed comes at half size (bedBand), so housing that suits them draws the whole wave.
export const BED_DEFS = Object.freeze(['bed', 'doublebed', 'cot', 'bedroll', 'bunk']);
export const BED_FINE_TIER = 3;
const bedCap = (base) => (base === 'doublebed' ? 2 : 1);
/** What a people wants of a bed: 'snug', 'fine' or 'any' (from its ancestry row). */
export function bedWant(anc) {
  const a = anc ? defRow('ancestry', anc) : null;
  if (!a) return 'any';
  if (a.thoughts && a.thoughts.small) return 'snug';
  if (a.circleBias && (a.circleBias.house | 0) > 0) return 'fine';
  return 'any';
}
/** Does a bed's room suit `want`? */
function bedSuits(s, b, want) {
  if (want === 'any') return true;
  const id = s.rt && s.rt.room ? s.rt.room[(((b.z | 0) * H) + b.y) * W + b.x] | 0 : 0;
  if (!id) return false;
  const rec = s.rt.rooms && s.rt.rooms[id];
  if (want === 'snug') return !!rec && rec.n <= SNUG_TILES;
  let inf = null;
  try { inf = roomInfo(s, id); } catch (_) { inf = null; }
  return !!inf && (inf.tierIdx | 0) >= BED_FINE_TIER;
}
/** Free bed places (finished beds less their living sleepers) that any of `peoples` accepts. */
export function bedsAccepted(s, peoples = []) {
  const wants = peoples && peoples.length ? [...new Set(peoples.map(bedWant))] : ['any'];
  const used = new Map();
  for (const c of s.col) if (c && !c.hp.dead && !c.gone && c.bed !== null && c.bed !== undefined) used.set(c.bed, (used.get(c.bed) | 0) + 1);
  let n = 0;
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const base = String(b.def).split(':')[0];
    if (!BED_DEFS.includes(base)) continue;
    const free = bedCap(base) - (used.get(b.id) | 0);
    if (free > 0 && wants.some((w) => bedSuits(s, b, w))) n += free;
  }
  return n;
}
/** The wave after its beds: the housed part whole, the rest at half (at least 1). Pure. */
export const bedBand = (n, ok) => (n <= 0 ? 0 : ok >= n ? n : Math.max(1, ok + Math.ceil((n - ok) / 2)));

/** Food or beds in crisis (1.4: the wave comes at half size). v0.9.3 MIG: beds are the finished bed places of every
 *  BED_DEFS kind (a hold sleeping on bedrolls was always "in crisis"); in a hold with a reach record the beds are left to
 *  the housing bands (bedBand), so a hold with no beds is not halved twice (a fixed wave of 3 came as 1). */
export function inCrisis(s) {
  if (foodDays(s) < SOURCE.migrants.crisisFoodDays) return true;
  if (reachOn(s)) return false;
  const alive = s.col.filter((c) => c && !c.hp.dead && !c.gone).length;
  let beds = 0;
  for (const b of s.bld) if (b && b.st === 'done') { const base = String(b.def).split(':')[0]; if (BED_DEFS.includes(base)) beds += bedCap(base); }
  return beds < alive;
}

/** The friendly civs within `reach` travel days (the liege first): [{ civ, site, days, people }] by civ id, liege kept. */
function friendlySites(s, R, tf, reach, sites) {
  const L = liegeOf(s, R, sites), best = new Map();
  const ok = new Set(caravanSources(s, R).map((c) => c.civ));
  if (L !== null) ok.add(L);
  for (const x of sites) {
    if (x.civ === null || !ok.has(x.civ)) continue;
    const d = tf[x.y * R.n + x.x];
    if (!(d <= reach)) continue;
    const o = best.get(x.civ);
    if (!o || d < o.days || (d === o.days && x.id < o.site.id)) best.set(x.civ, { civ: x.civ, site: x, days: d, people: (R.tables.civs[x.civ] || {}).people || null });
  }
  return { L, rows: [...best.values()].sort((a, b) => (a.civ === L ? -1 : b.civ === L ? 1 : a.civ - b.civ)) };
}
/** The best report (most wealth, then most recent) among civ keys. */
function bestReport(s, keys) {
  let best = null;
  for (const k of keys) {
    const r = reportOf(s, k);
    if (r && (!best || r[REPORT.wealth] > best[REPORT.wealth] || (r[REPORT.wealth] === best[REPORT.wealth] && r[REPORT.day] > best[REPORT.day]))) best = r;
  }
  return best;
}

function planMigrants(s, schedule, R, ctx) {
  if (!incidentDef('migrants')) return null;
  const wave = ((s.st.waves | 0) + 1), season = seasonIndex(s.tick);
  let src = null, keys = [], peoples = [];
  if (R) {
    const f = friendlySites(s, R, ctx.tf, SOURCE.migrants.reach, ctx.sites);
    if (!f.rows.length) return null;
    src = f.rows[0]; keys = f.rows.map((r) => String(r.civ));
    for (const r of f.rows) if (r.people && !peoples.includes(r.people) && peoples.length < SOURCE.migrants.peoples) peoples.push(r.people);
  } else keys = knowers(s);
  const rep = bestReport(s, keys);
  const m = measure(s);
  let n = waveSize({ wave, season, rep, heads: m[REPORT.people], cap: popCapOf(s), soft: (s.rules | 0) >= 2 ? softCapOf(s) : 0, adults: adultsOf(s), crisis: inCrisis(s),
    fixedRoll: sh(s, season, 'wave'), thrPct: difficultyOf(s).thrPct });
  if (!n) return null;
  if (reachOn(s)) n = bedBand(n, bedsAccepted(s, peoples));   // C4.6b housing bands (a hold with a reach record)
  if (!n) return null;
  const fixed = wave <= SOURCE.migrants.fixedWaves && season < SOURCE.migrants.fixedSeasons;
  const why = fixed ? 'Settlers follow the founders down the road, as was agreed.'
    : `Drawn by word of the hold: ${rep[REPORT.wealth] >= thrOf(s, SOURCE.migrants.wealthPer * wave) ? 'its wealth' : 'its fame'} was told abroad.`;
  let e;
  if (R) {
    const { depart } = departOf(s, 'migrants', src.days);
    const rd = roadFrom(s, R, ctx.tf, src.site.y * R.n + src.site.x, ctx.friends, ctx.sites, depart);
    e = schedule(s, 'migrants', rd.seen, rd.arrive, { src: [String(src.civ), src.site.id, src.site.x, src.site.y], path: rd.path, depart, host: 'migrants',
      rules: ['migrants', fixed ? 'fixed' : 'report'], why, side: rd.side, seen: rd.seen, n, peoples, wave });
  } else {
    const side = EDGES4[sh(s, season, 'mside') % 4], { depart, arrive } = departOf(s, 'migrants', LEGACY_DAYS);
    e = schedule(s, 'migrants', arrive, arrive, { src: ['road', null, -1, -1], path: [side], depart, host: 'migrants', rules: ['migrants', fixed ? 'fixed' : 'report'],
      why, side, seen: arrive, n, peoples: [], wave });
  }
  s.st.waves = wave;
  return e;
}
const EDGES4 = Object.freeze(['n', 'e', 's', 'w']);
const LEGACY_DAYS = 8;

// ---- v0.9.3 MIG: a wave that reaches the hold -----------------------------------------------------------------------
// Bug (seed-7 Quick start, untended): every planned wave reached the hold, but events2's tier-up migrants logic took it:
// it rolled 2-4 people (not the wave's n) and sent a choice letter whose default, taken after 24 hours, was Refuse. An
// untended hold turned every wave away, so it stayed at its founders while 'migrants' entries kept appearing in the
// queue (each season planned the next wave). Now a planner wave (src and n set) brings its n people and its letter
// defaults to Accept: they came down the road to settle (1.4); the player may still refuse. The legacy tier-up group
// (no src, the old storyteller) keeps its roll and its Refuse default, draw for draw. events2's 'join' answer spawns them.
export const WAVE_DEFAULT = 0;   // the choice index taken when the letter expires: 0 Accept
/** The terms of a planner wave entry ({ n, deflt, wave }), or null for any other migrants entry. Pure. */
export function waveTerms(e) {
  if (!e || !Array.isArray(e.src) || !Number.isInteger(e.n) || e.n <= 0) return null;
  return { n: e.n, deflt: WAVE_DEFAULT, wave: (e.wave | 0) || null };
}
const cardOfCol = (c) => ({ id: c.id, name: c.name, anc: c.anc, age: c.age, traits: c.traits.slice(), bs: c.bs });
/** The wave's people (events2 newcomers, the same kin rule and draws per head). */
function waveNewcomers(s, n) {
  const out = [], K = nearNamedPeoples(s);
  for (let k = 0; k < n; k++) out.push(generateColonist(s, { ...callOf(s, K, k), not: out.map((c) => c.name) }));
  return out.map((c) => ({ card: cardOfCol(c), plain: toPlain('col', c), hurt: false }));
}
/** The arrival of a planner wave: its n people ask to join; the letter's default is Accept. */
export function waveArrive(s, e) {
  const w = waveTerms(e);
  if (!w) return null;
  const p = waveNewcomers(s, Math.min(Math.max(1, lawScale(s, 'migrantsPct', w.n)) + Math.max(0, cityMod(s, 'migrants')), Math.max(1, popCapOf(s) - headCount(s))));   // v0.11.2: one more to a Breadhold's full table
  const inc = incidentDef('migrants');
  const know = newcomersLine(s, p, placeOf(s, e.src));   // v0.9.9 SRC: what each brings 
  sendLetter(s, 'choice', { inc: 'migrants', text: textOf(inc ? inc.letter : '', { n: p.length }) + know, choices: ['Accept', 'Refuse'], deflt: w.deflt, data: { k: 'joinw', people: p, wave: w.wave } });
  return null;
}
// v0.9.3 ship (the year-long Chromium play): an untended Quick start took two waves of 3 by day 23 on 40 days of
// founding stores for 3, and starved in Deepcold (day 35). Settlers now come with their own stores: a planner wave that
// joins ('joinw', answered as events2's 'join') sets down WAVE_STORE_DAYS days of the founding provisions a head by the
// hold centre (NEEDS.forage.prov's item and perDay). Old saves' pending 'join' letters answer as before.
export const WAVE_STORE_DAYS = 20;
export function waveStores(s, n) {
  const F = NEEDS.forage || {}, prov = F.prov, pd = prov && defRow('item', prov[0]), fd = pd && pd.food;
  if (!fd || !(fd.nutr > 0) || !(n > 0)) return 0;
  const k = Math.ceil((WAVE_STORE_DAYS * (F.perDay | 0) * n) / fd.nutr), [x, y, z] = holdCentre(s);
  if (k > 0) spawnItem(s, prov[0], null, 1, k, x + 3, y + 1, { z });
  return k;
}
onChoice('joinw', (s, l, choice) => {
  if (choice !== 0) return;
  const [x, y] = holdCentre(s);
  let n = 0;
  for (const p of l.data.people) {
    const c = fromPlain('col', p.plain);
    spawnColonist(s, c, x, y + 3);
    addThought(s, c, 'new_arrival');
    settlerJoins(s, c, p.know);   // v0.9.9 SRC
    n++;
  }
  waveStores(s, n);
});
/** Wrap the 'migrants' incident logic (idempotent; installThreat calls it after events2 registers the base). */
export function installMigrantWaves() {
  const base = logicOf('migrants');
  if (!base || base.wave) return;
  registerIncidentLogic('migrants', Object.freeze({ ...base, wave: true, start(s, e) { return waveTerms(e) ? waveArrive(s, e) : base.start(s, e); } }));
}

// ---- v0.9.3 MIG: why no one comes (the On the roads line; pure) --------------------------------------------------------
/**
 * What the hold can expect of migrants now, for the player: { key, vars, crisis } or null (arrivals rules off).
 * key: 'onRoad' (a wave is seen on the road), 'expected' (a wave set out, not yet seen), 'founders' (the fixed waves are
 * still due), 'full' (the population cap), 'noFriends' (no liege or friendly civ within reach), 'unknown' (no
 * neighbour has word of the hold), 'word' (word of the hold is below the wave rule: vars need, fame, wealth, fameNow),
 * 'season' (the rule is met; waves leave in Thaw and Highsun). crisis: food (or, with no housing bands, beds) is short,
 * so a wave would come at half size. Mirrors planMigrants; reads only (no draw, no write).
 */
export function migrantOutlook(s) {
  if (!s || !s.st || !knowLive(s) || !incidentDef('migrants')) return null;
  const M = SOURCE.migrants, crisis = inCrisis(s);
  const q = (s.st.queue || []).filter((e) => e.inc === 'migrants' && waveTerms(e));
  const seen = q.find((e) => e.stage !== 'queued');
  if (seen) return { key: 'onRoad', vars: { n: seen.n }, crisis };
  if (q.length) return { key: 'expected', vars: { n: q[0].n }, crisis };
  if (headCount(s) >= popCapOf(s)) return { key: 'full', vars: { cap: popCapOf(s) }, crisis };
  const R = realmRecord(s), wave = (s.st.waves | 0) + 1, season = seasonIndex(s.tick);
  let keys;
  if (R && s.realm) {
    const sites = realmSites(s, R), tf = travelField(R, s.realm.rx, s.realm.ry, M.reach);
    const f = friendlySites(s, R, tf, M.reach, sites);
    if (!f.rows.length) return { key: 'noFriends', vars: { days: M.reach }, crisis };
    keys = f.rows.map((r) => String(r.civ));
  } else keys = knowers(s);
  if (wave <= M.fixedWaves && season < M.fixedSeasons) return { key: 'founders', vars: {}, crisis };
  const rep = bestReport(s, keys);
  if (!rep) return { key: 'unknown', vars: {}, crisis };
  const need = thrOf(s, M.wealthPer * wave), fame = thrOf(s, M.fame);
  const w = rep[REPORT.wealth] | 0, f = rep[REPORT.fame] | 0;
  if (!(w >= need || f >= fame)) return { key: 'word', vars: { need, fame, wealth: w, fameNow: f }, crisis };
  return { key: 'season', vars: {}, crisis };
}

// ---- refugees ------------------------------------------------------------------------------------------------------
/** Sites razed or taken this season within reach, not by a civ at war with the hold or its liege: [{ ev, site, days }]. */
export function refugeeEvents(s, R, tf, sites) {
  const T = new Set([EV.siteTaken, EV.siteRazed, EV.beastRazed]), dayNow = dayOf(s.tick), from = seasonIndex(s.tick) * DAYS_PER_SEASON - DAYS_PER_SEASON;
  const done = s.st.refD === undefined ? -1 : s.st.refD, wars = new Set(hostileCivs(s, R).filter((h) => h.war).map((h) => h.id)), out = [];
  for (const ev of (s.realm && s.realm.ev) || []) {
    if (!Array.isArray(ev) || !T.has(ev[1]) || ev[0] <= done || ev[0] < from || ev[0] > dayNow) continue;
    const site = sites[ev[4]];
    if (!site) continue;
    const days = tf[site.y * R.n + site.x];
    if (!(days <= SOURCE.refugees.reach)) continue;
    if (ev[1] !== EV.beastRazed && wars.has(ev[2])) continue;
    out.push({ ev, site, days });
  }
  return out;
}
function planRefugees(s, schedule, R, ctx) {
  if (!R || !incidentDef('refugees')) return null;
  const evs = refugeeEvents(s, R, ctx.tf, ctx.sites);
  for (const r of evs) s.st.refD = Math.max(s.st.refD === undefined ? -1 : s.st.refD, r.ev[0]);
  if (!evs.length) return null;
  const r = evs[0], RF = SOURCE.refugees, lost = r.ev[3];
  const n = Math.min(RF.max, RF.base + RF.perSize * (r.site.size | 0), Math.max(0, popCapOf(s) - headCount(s)));
  if (n <= 0) return null;
  const people = Number.isInteger(lost) && R.tables.civs[lost] ? R.tables.civs[lost].people : null;
  const { depart } = departOf(s, 'refugees', r.days);
  const rd = roadFrom(s, R, ctx.tf, r.site.y * R.n + r.site.x, ctx.friends, ctx.sites, depart);
  const why = r.ev[1] === EV.siteTaken ? 'Their home was taken in war, and they have nowhere else to go.' : 'Their home was burned to the ground, and they have nowhere else to go.';
  return schedule(s, 'refugees', rd.seen, rd.arrive, { src: [Number.isInteger(lost) ? String(lost) : 'road', r.site.id, r.site.x, r.site.y], path: rd.path, depart,
    host: 'refugees', rules: ['refugees', r.ev[1] === EV.siteTaken ? 'taken' : 'razed'], why, side: rd.side, seen: rd.seen, n, peoples: people ? [people] : [] });
}
const EV = Object.freeze({ siteTaken: EVENT_INDEX['site.taken'], siteRazed: EVENT_INDEX['site.razed'], beastRazed: EVENT_INDEX['beast.razed'] });

// ---- caravans and envoys (parties K's trade.js and visitors.js take) ------------------------------------------------
const SEASON_IX = Object.freeze(Object.fromEntries(SEASONS.map((x, i) => [x, i])));
/** The pact of the hold with civ (C6 `dip.pacts` rows [civ, state, since, terms]), or null until it exists. */
export function pactWith(s, civ) {
  const p = s.colony && s.colony.trade && s.colony.trade.dip && s.colony.trade.dip.pacts;
  if (!Array.isArray(p)) return null;
  const r = p.find((x) => Array.isArray(x) && x[0] === civ);
  return r ? r[1] : null;
}
/** Caravans a civ may send a year (1.4): one, +1 with a trade pact (a Fairstead's +1: trade.js, C5.3a). */
export function caravansPerYear(s, civ) {
  const C = SOURCE.caravan, pact = pactWith(s, civ);
  // C5.3a gives the Fairstead's extra caravan in K's trade.js (extraCaravanDays), so the planner adds none (the old read
  // here compared city.type[0], never true; dropping it changes nothing).
  return C.perYear + (pact === 'trade' || pact === 'defence' || pact === 'alliance' ? C.pact : 0);
}
/** Is season index `season` (0-3) a caravan season of a people? The k-th caravan of a year comes k seasons after the first. */
export function caravanDue(people, season, sentThisYear, perYear) {
  if (sentThisYear >= perYear) return false;
  const first = SEASON_IX[ancSeason(people, 'tradeSeason')] | 0;
  return (season % 4) === (first + sentThisYear) % 4;
}
function addParty(s, p) {
  if (!Array.isArray(s.st.road)) s.st.road = [];
  s.st.roadN = (s.st.roadN | 0) - 1;
  const e = { id: s.st.roadN, ...p };
  s.st.road.push(e);
  s.st.road.sort((a, b) => a.arrive - b.arrive || b.id - a.id);
  return e;
}
function planCaravans(s, R, ctx) {
  if (!R) return [];
  const out = [], season = seasonOf(s.tick), year = yearOf(s.tick);
  if (!s.st.cy) s.st.cy = {};
  for (const c of caravanSources(s, R)) {
    const key = String(c.civ), row = s.st.cy[key] && s.st.cy[key][0] === year ? s.st.cy[key] : [year, 0];
    if (!caravanDue(c.people, season, row[1], caravansPerYear(s, c.civ))) continue;
    const site = ctx.sites[c.site];
    if (!site) continue;
    const { depart } = departOf(s, 'caravan:' + key, c.days);
    const rd = roadFrom(s, R, ctx.tf, site.y * R.n + site.x, ctx.friends, ctx.sites, depart);
    row[1]++; s.st.cy[key] = row;
    out.push(addParty(s, { k: 'caravan', civ: c.civ, site: c.site, src: [key, site.id, site.x, site.y], path: rd.path, depart, arrive: rd.arrive, seen: rd.seen,
      why: 'Their traders set out in their trading season.', n: 0, people: c.people, reason: 'trade' }));
  }
  return out;
}
/** Plan an envoy of civ to the hold (C6 calls it on a pact offer, demand or war declaration). Returns the party or null. */
export function planEnvoy(s, civ, reason = 'factor', R = realmRecord(s)) {
  if (!knowLive(s) || !R || !s.realm) return null;
  const sites = realmSites(s, R), tf = travelField(R, s.realm.rx, s.realm.ry, Math.max(...ARRIVAL.map((r) => r.reach)));
  let home = null;
  for (const x of sites) if (x.civ === civ) { const d = tf[x.y * R.n + x.x]; if (Number.isFinite(d) && (!home || d < home.d || (d === home.d && x.id < home.x.id))) home = { d, x }; }
  if (!home) return null;
  const L = liegeOf(s, R, sites), friends = new Set(L !== null ? [L, ...alliesOf(R, L)] : []);
  const { depart } = departOf(s, 'envoy:' + civ + ':' + reason, home.d);
  const rd = roadFrom(s, R, tf, home.x.y * R.n + home.x.x, friends, sites, depart);
  const E = SOURCE.envoy, n = E.size[0] + (sh(s, seasonIndex(s.tick), 'envoyN', civ) % (E.size[1] - E.size[0] + 1));
  const why = reason === 'factor' ? "The liege's factor comes for the year's reckoning, as every Ashfall." : reason === 'war' ? 'They come to declare war.'
    : reason === 'demand' ? 'They come with a demand.' : 'They come with an offer of terms.';
  return addParty(s, { k: 'envoy', civ, site: home.x.id, src: [String(civ), home.x.id, home.x.x, home.x.y], path: rd.path, depart, arrive: rd.arrive, seen: rd.seen,
    why, n, people: (R.tables.civs[civ] || {}).people || null, reason });
}
/** Parties of kind k ('caravan' | 'envoy') due now (arrived), soonest first. K takes each with takeParty. */
export const dueParties = (s, k) => ((s.st && s.st.road) || []).filter((e) => e.k === k && e.arrive <= s.tick);
/** Remove party `id` from the road (K: the caravan or envoy has arrived). Returns it or null. */
export function takeParty(s, id) {
  const r = s.st && s.st.road, i = Array.isArray(r) ? r.findIndex((e) => e.id === id) : -1;
  return i < 0 ? null : r.splice(i, 1)[0];
}
/** Parties that nobody took a season after arriving are dropped (the consumer was off). */
function pruneRoad(s) {
  if (Array.isArray(s.st.road)) s.st.road = s.st.road.filter((e) => e.arrive + DAYS_PER_SEASON * TICKS_PER_DAY > s.tick);
}

// ---- guests (docs/TAVERN.md 2.7, the guest source; step T.4) -------------------------------------------------------
// Only while the hold has an open tavern location (s.colony.tav). Each season every living site whose civ holds a report
// of the hold, is not hostile (at war with the hold's liege, or rel < -40: causes.js hostileCivs) and lies within the
// REACH OF THE TIER ITS CIV WAS TOLD OF (know.js reportedTier; untold = Taproom) sends guestCount guests as one party.
// Nearest sites first; at most TIERS[best told tier].guests a season in all. A hold with no realm uses the friendly
// legacy roles (factions.js rows at goodwill >= 0) at LEGACY_DAYS on a side of their own. The kinds are K's choice at
// arrival (visitors.js arriveGuests), from the party's tier. Rolls: hash32(seed, 'guest', site, season) only.
/** Is a tavern location open (the guest source runs)? Pure read of s.colony.tav. */
export const tavernLive = (s) => { const t = s && s.colony && s.colony.tav; return !!t && Array.isArray(t.locs) && t.locs.some((l) => l && !l.closed); };
/** Guests a site sends (pure): size x ratePct / 100 / sizeDiv, rounded by the hash, at most perSite. */
export function guestCount(size, ratePct, h, G = GUEST) {
  const per = 100 * G.sizeDiv;
  return Math.max(0, Math.min(G.perSite, Math.floor(((size | 0) * (ratePct | 0) + ((h >>> 0) % per)) / per)));
}
const guestWhy = (tier, site) => {
  const row = defRow('text', GUEST.why), tpl = row && row.text ? row.text : 'Why: your {tier}, as told in {site}.';
  return tpl.replace('{tier}', TIERS[tier].name).replace('{site}', site);
};
/** The guest sources this season (pure; no state written): [{ key, civ, site, days, tier, n, people, legacy }] nearest first. */
export function guestSources(s, R, ctx) {
  if (!tavernLive(s)) return [];
  const season = seasonIndex(s.tick), seed = (s.seed >>> 0) || 0, out = [];
  const tierOf = (key) => Math.max(0, Math.min(TIERS.length - 1, reportedTier(s, key)));
  if (R && ctx) {
    const hostile = new Set(hostileCivs(s, R).map((h) => h.id));
    for (const x of ctx.sites) {
      if (x.civ === null || hostile.has(x.civ) || x.civ === undefined) continue;
      const c = R.tables.civs[x.civ];
      if (!c || c.fell !== null || !reportOf(s, x.civ)) continue;
      const tier = tierOf(x.civ), days = ctx.tf[x.y * R.n + x.x];
      if (!(days <= TIERS[tier].reach)) continue;
      const n = guestCount(x.size, TIERS[tier].ratePct, hash32(seed, 'guest', x.id, season));
      if (n > 0) out.push({ key: String(x.civ), civ: x.civ, site: x, days, tier, n, people: c.people || null, legacy: false });
    }
  } else if (!R) {
    for (const f of FACTIONS.faction || []) {
      const rel = f.goodwill ? ((s.colony.factions && s.colony.factions[f.id]) | 0) : f.start | 0;
      if (rel < 0 || !reportOf(s, f.id)) continue;
      const tier = tierOf(f.id);
      if (!(LEGACY_DAYS <= TIERS[tier].reach)) continue;
      const n = guestCount(GUEST.legacySize || 2, TIERS[tier].ratePct, hash32(seed, 'guest', f.id, season));
      if (n > 0) out.push({ key: f.id, civ: f.id, site: null, days: LEGACY_DAYS, tier, n, people: null, legacy: true, name: f.name });
    }
  }
  out.sort((a, b) => a.days - b.days || (a.site && b.site ? a.site.id - b.site.id : String(a.key) < String(b.key) ? -1 : 1));
  let room = out.reduce((m, o) => Math.max(m, TIERS[o.tier].guests), 0);
  const kept = [];
  for (const o of out) { if (room <= 0) break; o.n = Math.min(o.n, room); room -= o.n; kept.push(o); }
  return kept;
}
function planGuests(s, R, ctx) {
  const out = [];
  for (const g of guestSources(s, R, ctx)) {
    const tag = 'guest:' + (g.site ? g.site.id : g.key);
    if (g.legacy) {
      const { depart, arrive } = departOf(s, tag, g.days), side = EDGES4[(g.key.length + g.key.charCodeAt(0)) % 4];
      out.push(addParty(s, { k: 'guest', civ: g.key, site: null, src: [g.key, null, -1, -1], path: [side], depart, arrive, seen: Math.max(depart, arrive - TICKS_PER_DAY),
        why: guestWhy(g.tier, g.name), n: g.n, people: null, reason: 'tavern', tier: g.tier }));
      continue;
    }
    const { depart } = departOf(s, tag, g.days);
    const rd = roadFrom(s, R, ctx.tf, g.site.y * R.n + g.site.x, ctx.friends, ctx.sites, depart);
    const nm = (R.tables.sites[g.site.id] || {}).name || 'the far roads';
    out.push(addParty(s, { k: 'guest', civ: g.civ, site: g.site.id, src: [g.key, g.site.id, g.site.x, g.site.y], path: rd.path, depart, arrive: rd.arrive, seen: rd.seen,
      why: guestWhy(g.tier, nm), n: g.n, people: g.people, reason: 'tavern', tier: g.tier }));
  }
  return out;
}

// ---- pilgrims (1.4 pilgrim row; C5.3b) -------------------------------------------------------------------------------
// A Shrinehold (cityMod 'pilgrims') draws pilgrims of its leading creed each season; any hold that held a creed festival
// last season draws pilgrims of that creed the season after. The nearest living, non-hostile site within reach whose
// civ keeps the creed (its kind's creed, else its people's) sends one party k 'pilgrim' of 2-6 (hash). K's visitors.js
// takes due parties (dueParties(s, 'pilgrim')) to the temple. Only in a hold with a city record (C5.2 ensureCity).
/** The leading creed of the living colonists (most faithful, then id), or null. */
export function leadCreed(s) {
  const n = new Map();
  for (const c of s.col) { if (!c || c.hp.dead) continue; const k = creedIdOf(s, c.id); if (k) n.set(k, (n.get(k) || 0) + 1); }
  let best = null;
  for (const [k, v] of n) if (best === null || v > n.get(best) || (v === n.get(best) && k < best)) best = k;
  return best;
}
/** The creed whose festival was held last season (newest first), or null. */
function festCreedLast(s) {
  const h = s.colony && s.colony.fest && s.colony.fest.hist;
  if (!Array.isArray(h)) return null;
  const prev = seasonIndex(s.tick) - 1;
  for (let k = h.length - 1; k >= 0; k--) {
    const e = h[k];
    if (!Array.isArray(e) || Math.floor(dayOf(e[0]) / DAYS_PER_SEASON) !== prev) continue;
    const f = defRow('festival', e[1]);
    if (f && f.on === 'creed' && f.creed) return f.creed;
  }
  return null;
}
/** The creed a civ keeps: its kind's creed, else its people's (creeds.js rows), or null. */
export function civCreedOf(c) {
  const kc = civCreed(kindOf(c));
  if (kc) return kc.id;
  const pc = c.people ? peopleCreed(c.people) : null;
  return pc ? pc.id : null;
}
/** Why pilgrims come this season: { creed, why: 'shrine' | 'festival' } or null (pure read). */
export function pilgrimCause(s) {
  if (!cityOn(s)) return null;   // the city record (CITYTYPE) wakes the row: a hold without one plans as before (legacy hash)
  if (cityMod(s, 'pilgrims') > 0) { const k = leadCreed(s); if (k) return { creed: k, why: 'shrine' }; }
  const f = festCreedLast(s);
  return f ? { creed: f, why: 'festival' } : null;
}
function planPilgrims(s, R, ctx) {
  if (!R || !ctx) return null;
  const why = pilgrimCause(s);
  if (!why) return null;
  const P = SOURCE.pilgrims, hostile = new Set(hostileCivs(s, R).map((h) => h.id));
  let home = null;
  for (const x of ctx.sites) {
    if (x.civ === null || x.civ === undefined || hostile.has(x.civ)) continue;
    const c = R.tables.civs[x.civ];
    if (!c || c.fell !== null || civCreedOf(c) !== why.creed) continue;
    const d = ctx.tf[x.y * R.n + x.x];
    if (!(d <= P.reach)) continue;
    if (!home || d < home.d || (d === home.d && x.id < home.x.id)) home = { d, x, c };
  }
  if (!home) return null;
  const season = seasonIndex(s.tick), n = P.size[0] + (sh(s, season, 'pilgrimN', home.x.id) % (P.size[1] - P.size[0] + 1));
  const { depart } = departOf(s, 'pilgrim:' + home.x.id, home.d);
  const rd = roadFrom(s, R, ctx.tf, home.x.y * R.n + home.x.x, ctx.friends, ctx.sites, depart);
  return addParty(s, { k: 'pilgrim', civ: home.x.civ, site: home.x.id, src: [String(home.x.civ), home.x.id, home.x.x, home.x.y], path: rd.path, depart,
    arrive: rd.arrive, seen: rd.seen, why: why.why === 'shrine' ? 'They walk to the temples of your hold.' : 'Word of your festival reached their shrines.',
    n, people: home.c.people || null, reason: why.why, creed: why.creed });
}

// ---- the cavern and the wild ---------------------------------------------------------------------------------------
/** The cavern party this season (pure in its inputs): 'cavern_pack' | 'lamplost_thieves' | 'lamplost_trade' | null. */
export function cavernFor(o, C = SOURCE.cavern) {
  if (o.noise >= C.lampFloor && o.lampOk) return 'lamplost_thieves';
  if (o.noise >= C.packFloor && o.packOk) return 'cavern_pack';
  if (o.tradeOk && o.noise < C.lampFloor && o.sinceTrade >= C.tradeSeasons) return 'lamplost_trade';
  return null;
}
/** The wild party this season (pure): 'wolf_pair' (wild anger above the region's wild, or carrion out), 'herd_passing' or null. */
export function wildFor(o, Wd = SOURCE.wildlife) {
  if (o.packOn && (o.anger > o.wild || o.carrion)) return 'wolf_pair';
  if (Wd.herdSeasons.includes(o.season % 4)) return 'herd_passing';
  return null;
}
const req = (id, s) => { const lg = logicOf(id); return !!incidentDef(id) && (!lg || !lg.requires || !!lg.requires(s)); };
function localParty(s, schedule, inc, tag, extra) {
  const { depart, arrive } = departOf(s, tag, 0.5);
  const d = incidentDef(inc), init = { depart, seen: arrive, why: extra.why, rules: extra.rules, host: extra.host, src: extra.src, path: extra.path, side: extra.side };
  if (isHostile(d)) init.pts = Math.max(1, extra.pts | 0);
  return schedule(s, inc, arrive, arrive, init);
}
function planCavern(s, schedule) {
  if (swOff(s, 'deepBeasts') && swOff(s, 'raids')) return null;
  const { noise } = lastLocal(s), bs = beastSeasons(s), now = seasonIndex(s.tick);
  const id = cavernFor({ noise, packOk: !swOff(s, 'deepBeasts') && req('cavern_pack', s), lampOk: !swOff(s, 'raids') && req('lamplost_thieves', s),
    tradeOk: req('lamplost_trade', s), sinceTrade: bs[2] < 0 ? 99 : now - bs[2] });
  if (!id) return null;
  if (id === 'lamplost_trade') bs[2] = now;
  const d = incidentDef(id), pts = d && d.pts ? d.pts.min + Math.floor(noise / SOURCE.cavern.ptsPerNoise) : 0;
  const why = id === 'lamplost_trade' ? 'The Lamplost have heard the hold below the mere and come to barter.'
    : 'The noise of our digging carried through the deep ways.';
  return localParty(s, schedule, id, 'cavern', { why, rules: ['cavern', id === 'lamplost_trade' ? 'mere' : 'noise'], host: id, src: ['deep', null, -1, -1], path: ['deep'], side: 'deep', pts });
}
/** The region's `wild` (0-255): the realm field, else a calm-to-some default for holds with no realm record. */
export function regionWild(s, R = realmRecord(s)) {
  if (R && R.fields && R.fields.wild && s.realm) return R.fields.wild[s.realm.ry * R.n + s.realm.rx] | 0;
  return SOURCE.wildlife.legacyWild;
}
function planWild(s, schedule, R) {
  const { anger } = lastLocal(s), now = seasonIndex(s.tick);
  const carrion = liveCauses(s).some((c) => c[0] === 'carrion');
  const id = wildFor({ packOn: !swOff(s, 'wildlife') && !!incidentDef('wolf_pair'), anger, wild: regionWild(s, R), carrion, season: now });
  if (!id || !incidentDef(id)) return null;
  const side = EDGES4[sh(s, now, 'wside') % 4], d = incidentDef(id);
  const pts = d.pts ? d.pts.min + Math.floor(anger / SOURCE.wildlife.ptsPerAnger) : 0;
  const why = id === 'herd_passing' ? 'The herds are moving through the valley, as every year.'
    : anger > regionWild(s, R) ? 'The woods are angry: too many trees felled, too many beasts hunted.' : 'The smell of carrion carried on the wind.';
  return localParty(s, schedule, id, 'wild', { why, rules: ['wild', id === 'herd_passing' ? 'season' : anger > regionWild(s, R) ? 'anger' : 'carrion'], host: id,
    src: ['wild', null, -1, -1], path: [side], side, pts });
}

// ---- beasts (the lairs: beasts/index.js planBeasts reads these) -----------------------------------------------------
/** s.st.bs = [last world-beast season, last deep-beast season, last Lamplost trade season]. */
export function beastSeasons(s) {
  if (!Array.isArray(s.st.bs) || s.st.bs.length !== 3) s.st.bs = [-1, -1, -1];
  return s.st.bs;
}
/** The world-beast rule (1.4): (heads >= 30 and wealth >= 50,000) or fame >= 60, and the period past. Pure. */
export function worldBeastRule(o, B = SOURCE.world_beast) {
  const t = (v) => Math.floor((v * (o.thrPct || 100)) / 100);
  if (o.since < o.period) return false;
  return (o.heads >= t(B.heads) && o.wealth >= t(B.wealth)) || o.fame >= t(B.fame);
}
/** The deep-beast rule (1.4): a cavern opened, wealth >= 30,000, the period past, and the season's roll under noise / divisor. */
export function deepBeastRule(o, B = SOURCE.deep_beast) {
  const t = (v) => Math.floor((v * (o.thrPct || 100)) / 100);
  if (o.since < o.period || !o.caverns || o.wealth < t(B.wealth)) return false;
  return (o.roll >>> 0) % 1000 < Math.floor((o.noise * 1000) / B.noiseDiv);
}
/** The periods in seasons (1.6 beastSeasons: world; the deep two fewer, at least 2). */
export function beastPeriods(s) {
  const p = difficultyOf(s).beastSeasons, B = SOURCE.deep_beast;
  return { world: p, deep: Math.max(B.periodMin, p - B.periodLess) };
}

// ---- the turn --------------------------------------------------------------------------------------------------------
/** C1.4b's part of the season turn (after the civ hosts). Returns the queue entries and parties planned. */
export function planSources(s, schedule) {
  if (!knowLive(s)) return [];
  pruneRoad(s);
  const R = realmRecord(s), out = [];
  const push = (e) => { if (Array.isArray(e)) out.push(...e); else if (e) out.push(e); };
  let ctx = null;
  if (R && s.realm) {
    const sites = realmSites(s, R), L = liegeOf(s, R, sites);
    ctx = { sites, tf: travelField(R, s.realm.rx, s.realm.ry, Math.max(...ARRIVAL.map((r) => r.reach))), friends: new Set(L !== null ? [L, ...alliesOf(R, L)] : []), L };
  }
  push(planMigrants(s, schedule, R, ctx));
  push(planRefugees(s, schedule, R, ctx));
  push(planCaravans(s, R, ctx));
  push(planGuests(s, R, ctx));
  push(planPilgrims(s, R, ctx));
  if (ctx && ctx.L !== null && seasonOf(s.tick) === SOURCE.envoy.season) push(planEnvoy(s, ctx.L, 'factor', R));
  push(planBeasts(s, schedule, R, ctx));
  push(planCavern(s, schedule));
  // the taint (SOURCE.hollow): retired by the owner; the Hollowing stays on the World map and sends no host
  push(planWild(s, schedule, R));
  return out;
}

// ---- views (C1.7) --------------------------------------------------------------------------------------------------
/** The parties on the road that are not incidents (caravans, envoys) and that someone has seen, soonest first:
 *  [{ id (negative), k, inc: null, src, days, why, side: null, n, path }]. roadsView has every seen incident party. */
export function partiesView(s) {
  const out = [];
  for (const e of (s.st && s.st.road) || []) {
    if (s.tick < e.seen || e.arrive <= s.tick) continue;
    out.push({ id: e.id, k: e.k, inc: null, src: e.src, days: Math.max(0, Math.ceil((e.arrive - s.tick) / TICKS_PER_DAY)), why: e.why, side: null, n: e.n | 0, path: e.path });
  }
  return out.sort((a, b) => a.days - b.days || a.id - b.id);
}
