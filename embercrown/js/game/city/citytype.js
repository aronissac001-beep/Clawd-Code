// City types: scoring, hysteresis and cityMod (EMBERCROWN-CITY.md 6.1, 6.2, H19, H20; step C5.2). Owner M. Data (G):
// js/data/city/citytypes.js (the nine `citytype` rows, RULES, CITY_MOD_KEYS, WORLD_EFFECTS); ancestries.js typeLean.
//
// A type is never chosen and never gates a structure (H20, F27). Once a season M gathers five inputs, scores every type
// row 0-100 and lets a type hold by hysteresis:
//   built   tagged structures' value (signature structures count RULES.sigWeight x) and room roles at grand quality;
//           the 'sig' key is how many of this type's own two signature structures stand (50 each)
//   people  shares by people ('mixed': peoples above PEOPLE_MIN_PCT), circle power (circle row id or family), one creed's
//           share (creedPct); plus each people's typeLean, weighted by its share (LEAN_PTS a lean step at 100 %)
//   law     'law:option' in force (a default option counts half: only a chosen law marks a city); negative weights count against
//   renown  a known domain 100; an unknown one its points toward the threshold, at most RENOWN_PART
//   place   region facts from the embark record (river, coast, massif, ember, roads, remote, farmland, tainted), the levels
//           dug (distinct z of finished structures) and the district role (stronghold: C7, 0 until then)
// Each input is 0-100 (key weights within the input, data), the type's score is the input weights' sum (they sum to 100).
//
// Hysteresis (6.1, RULES): the candidate is the top type above its threshold and >= leadPct % of the next type. After
// becomingSeasons as candidate the hold is "becoming" it; after holdSeasons it holds (primary). A held primary is lost after
// dropSeasons below its threshold; another type takes it only by being the candidate for holdSeasons, so a type never
// flips back and forth within 2 seasons. The secondary: the best other type at >= secondaryPct % of its threshold, held and
// lost by the same season counts. Only with a primary.
//
// Saved state (plain JSON on the colony record, created lazily by ensureCity: the CITYTYPE sub-migration on load, a new
// hold at C5.6, tests and the debug URL; a hold without it runs nothing here, so the legacy hashes hold):
//   s.colony.city = { v: 1, season,              absolute season index last rolled (dayOf / DAYS_PER_SEASON)
//     type, second,                              held primary and secondary type ids, or null
//     cand, candN, low,                          the primary candidate, its seasons as candidate, seasons the primary is below
//     sc, scN, slow,                             the same for the secondary
//     scores: [9],                               last scores in data order (0-100)
//     scale,                                     last scale id seen (scale.js; display only)
//     hist: [[day, kind, typeId]] }              last HIST_CAP changes: kind 'becoming' | 'type' | 'lost' | 'second' | 'second-lost' | 'scale'
// C7 (districts) adds a per-district secondary; a city's primary is then scored over all districts.
//
// Determinism: integer arithmetic, data order, no draws.

import { TICKS_PER_HOUR, DAYS_PER_SEASON, dayOf } from '../core/time.js';
import { def } from '../core/content.js';
import { registerSubMigration } from '../core/state.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { DATA, RULES, INPUTS, PEOPLE_MIN_PCT, CITY_MOD_KEYS, WORLD_EFFECTS } from '../../data/city/citytypes.js';
import { DATA as RENOWN_DATA } from '../../data/renown.js';
import { buildingValue } from '../colony/wealth.js';
import { realmRec, sitesNow } from '../colony/factions.js';
import { roomInfo } from '../world/rooms.js';
import { creedIdOf } from '../people/creed.js';
import { lifeStage } from '../people/family.js';
import { polityRec } from './circles.js';
import { lawOf, lawRow } from './laws.js';
import { scaleOf } from './scale.js';

export const CITY_V = 1;
export const HIST_CAP = 12;
export const HOUR = 3;                 // the hourly check runs at this hour of the day (after renown's turn at order 145)
/** Tuning of the inputs (6.1). Built: value in tenths of a coin at which a tag reads 50. */
export const TUNE = Object.freeze({
  builtHalf: 4000,     // 400 coins of one tag's structures -> 50 %
  sigEach: 50,         // each of a type's own signatures standing
  roomPts: Object.freeze([0, 0, 5, 20, 50, 75]),   // by room tier index (squalid .. majestic): grand 50, majestic 75
  ancFull: 50,         // a people at 50 % of the hold reads 100
  mixedPts: Object.freeze([0, 0, 40, 80, 100]),    // by peoples at or above PEOPLE_MIN_PCT
  circleFull: 25,      // a circle family at 25 % power reads 100
  creedWeight: 5,      // the creedPct key's weight within the people input
  defaultLawPct: 50,   // a law at its default option counts half
  renownPart: 60,      // an unknown domain reads at most this
  leanPts: 3,          // one typeLean step at 100 % of the hold adds this to the score
  levelPts: 15,        // place 'levels': per level dug below the first
});

const ROWS = Object.freeze(DATA.citytype.slice().sort((a, b) => a.order - b.order));
export const TYPE_IDS = Object.freeze(ROWS.map((r) => r.id));
const BY_ID = new Map(ROWS.map((r) => [r.id, r]));
export const typeRows = () => ROWS;
export const typeRow = (id) => BY_ID.get(id) || null;
const SIG_OF = new Map();   // structure id -> type id
for (const r of ROWS) for (const id of r.signature || []) SIG_OF.set(id, r.id);
const REN = new Map(RENOWN_DATA.renown.map((d, k) => [d.id, { k, threshold: d.threshold | 0 }]));
const clamp100 = (v) => (v < 0 ? 0 : v > 100 ? 100 : v | 0);
const seasonIdx = (tick) => Math.floor(dayOf(tick) / DAYS_PER_SEASON);
const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;

// ---- the record ------------------------------------------------------------------------------------------------
export const cityRec = (s) => (s && s.colony && s.colony.city && s.colony.city.v ? s.colony.city : null);
export const cityOn = (s) => !!cityRec(s);
/** Create the record if absent (idempotent). Scoring starts at the next season's turn (10.3). */
export function ensureCity(s) {
  const c = s.colony;
  if (!c.city || typeof c.city !== 'object' || !c.city.v) {
    c.city = { v: CITY_V, season: seasonIdx(s.tick), type: null, second: null, cand: null, candN: 0, low: 0, sc: null, scN: 0, slow: 0,
      scores: TYPE_IDS.map(() => 0), scale: scaleOf(s).id, hist: [] };
  }
  const r = c.city;
  if (!Array.isArray(r.scores) || r.scores.length !== TYPE_IDS.length) r.scores = TYPE_IDS.map((_, k) => (Array.isArray(r.scores) ? r.scores[k] | 0 : 0));
  if (!Array.isArray(r.hist)) r.hist = [];
  for (const k of ['type', 'second', 'cand', 'sc']) if (r[k] !== null && !BY_ID.has(r[k])) r[k] = null;
  for (const k of ['candN', 'low', 'scN', 'slow', 'season']) r[k] = r[k] | 0;
  return r;
}
// C5.6: an old hold gains its city record on load once CITYTYPE is on; its first type can hold after 2 seasons (10.3)
registerSubMigration('city', (s) => { if (!s.colony || cityRec(s)) return false; ensureCity(s); return true; }, { flag: 'CITYTYPE', order: 70 });

// ---- gathering the inputs ---------------------------------------------------------------------------------------
/** Room tier points by role (6.1: grand quality and better; fine counts a little). */
function roomFacts(s) {
  const out = {};
  const rooms = (s.rt && s.rt.rooms) || [];
  for (let id = 1; id < rooms.length; id++) {
    const rr = rooms[id];
    if (!rr || !rr.roofed || !(rr.doors > 0 || rr.built > 0)) continue;   // a cave pocket with no wall or door of ours is no room
    let info = null;
    try { info = roomInfo(s, id); } catch { info = null; }
    if (!info || !info.role) continue;
    const p = TUNE.roomPts[info.tierIdx | 0] | 0;
    if (p) out[info.role] = Math.min(100, (out[info.role] | 0) + p);
  }
  return out;
}
/** Region and hold facts (0-100) for the place input. */
function placeFacts(s, zs) {
  const P = {};
  const e = s.realm && s.realm.embark;
  if (e) {
    if (e.river) P.river = clamp100(40 + 20 * (e.river.cls | 0));   // class 1 brook 60, 2 river 80, 3 great 100
    if (e.lake) P.river = Math.max(P.river | 0, 40);
    if (e.sea) P.coast = 100;
    if (Number.isFinite(e.massifPct)) P.massif = clamp100(((e.massifPct | 0) - 29) * 100 / 15);
    if (e.ember && Array.isArray(e.ember.pools)) P.ember = clamp100(((e.ember.pools[1] | 0) - 4) * 34);
    let road = 0, land = 0;
    const cv = (e.edges && e.edges.caravan) || {};
    for (const k of Object.keys(cv).sort()) { if ((cv[k] | 0) >= 2) road++; if ((cv[k] | 0) >= 1) land++; }
    if (road) P.roads = clamp100(road * 34);
    const rain = e.climate ? e.climate.rain | 0 : 0, clay = e.soil ? e.soil.clay | 0 : 0;
    if (rain >= 40) P.farmland = clamp100((rain - 40) * 100 / 120 + clay);
    if ((e.blight | 0) >= 12) P.tainted = (e.blight | 0) >= 18 ? 100 : 60;
    if (!land) P.remote = 50;
  }
  const R = realmRec(s);
  if (R && s.realm) {
    let near = 99;
    try {
      for (const x of sitesNow(s, R)) {
        if (x.civ === null || x.civ === undefined) continue;
        const d = Math.max(Math.abs(x.x - s.realm.rx), Math.abs(x.y - s.realm.ry));
        if (d > 0 && d < near) near = d;
      }
    } catch { near = 99; }
    P.remote = Math.max(P.remote | 0, near >= 5 ? 100 : near === 4 ? 70 : near === 3 ? 35 : 0);
  }
  if (zs > 1) P.levels = clamp100((zs - 1) * TUNE.levelPts);
  if (s.districtRole === 'stronghold') P.stronghold = 100;   // C7: a stronghold district (4.8)
  return P;
}
/**
 * The season's facts, all integers: { tag: {tag: tenths}, sig: {typeId: n}, room: {role: 0-100}, anc: {id: %},
 * mixed: n peoples >= PEOPLE_MIN_PCT, circ: {rowOrFamily: power %}, creed: top creed %, law: {law: opt},
 * ren: {domain: 0-100}, place: {fact: 0-100}, adults }.
 */
export function gatherFacts(s) {
  const tag = {}, sigSeen = new Set(), zset = new Set();
  for (const b of s.bld || []) {
    if (!b || b.st !== 'done') continue;
    if (Number.isInteger(b.z)) zset.add(b.z);
    const sigT = SIG_OF.get(b.def);
    if (sigT) sigSeen.add(b.def);
    const d = def('structure', b.def);
    const tags = (d && d.tags) || null;
    if (!tags || !tags.length) continue;
    const v = buildingValue(b) * (sigT ? RULES.sigWeight | 0 || 3 : 1);
    for (const t of tags) if (t !== 'sig') tag[t] = (tag[t] | 0) + v;
  }
  const sig = {};
  for (const r of ROWS) { let n = 0; for (const id of r.signature || []) if (sigSeen.has(id)) n++; if (n) sig[r.id] = n; }
  // people and creeds
  const anc = {}, creeds = {};
  let n = 0;
  for (const c of s.col || []) {
    if (!alive(c) || lifeStage(c) === 'child') continue;
    n++;
    anc[c.anc] = (anc[c.anc] | 0) + 1;
    const cr = creedIdOf(s, c.id);
    if (cr) creeds[cr] = (creeds[cr] | 0) + 1;
  }
  let mixed = 0, creed = 0;
  for (const k of Object.keys(anc).sort()) { anc[k] = n ? Math.floor(anc[k] * 100 / n) : 0; if (anc[k] >= PEOPLE_MIN_PCT) mixed++; }
  for (const k of Object.keys(creeds).sort()) creed = Math.max(creed, n ? Math.floor(creeds[k] * 100 / n) : 0);
  // circles: power by row id and by family (dormant circles have none)
  const circ = {};
  const p = polityRec(s);
  for (const c of (p && p.circles) || []) {
    if (!c || c.low >= 0 || !(c.pw > 0)) continue;
    if (c.row) circ[c.row] = (circ[c.row] | 0) + (c.pw | 0);
    if (c.fam && c.fam !== c.row) circ[c.fam] = (circ[c.fam] | 0) + (c.pw | 0);
  }
  // laws: only those a type row names
  const law = {};
  for (const r of ROWS) for (const k of Object.keys(r.laws || {})) { const l = k.split(':')[0]; if (!(l in law) && lawRow(l)) law[l] = lawOf(s, l); }
  // renown
  const ren = {};
  const rr = s.colony && s.colony.renown;
  if (rr) {
    for (const [id, x] of REN) {
      if (Array.isArray(rr.known) && rr.known.includes(id)) ren[id] = 100;
      else if (Array.isArray(rr.pts) && x.threshold > 0) { const v = Math.min(TUNE.renownPart, Math.floor((rr.pts[x.k] | 0) * TUNE.renownPart / x.threshold)); if (v > 0) ren[id] = v; }
    }
  }
  return { tag, sig, room: roomFacts(s), anc, mixed, circ, creed, law, ren, place: placeFacts(s, zset.size), adults: n };
}

// ---- scoring (pure) ---------------------------------------------------------------------------------------------
const sat = (v) => (v > 0 ? Math.floor(v * 100 / (v + TUNE.builtHalf)) : 0);
/** Weighted mean of fn(key) (0-100) over a key -> weight map; [num, den]. */
function mean(map, fn, acc = [0, 0]) {
  for (const k of Object.keys(map || {})) { const w = map[k] | 0; if (w <= 0) continue; acc[0] += w * fn(k); acc[1] += w; }
  return acc;
}
const div = (a) => (a[1] ? Math.floor(a[0] / a[1]) : 0);
/** One input's 0-100 reading for type row r. */
export function inputScore(r, input, F) {
  switch (input) {
    case 'built': {
      const a = mean(r.built, (k) => (k === 'sig' ? Math.min(100, (F.sig[r.id] | 0) * TUNE.sigEach) : sat(F.tag[k] | 0)));
      mean(r.rooms, (k) => F.room[k] | 0, a);
      return clamp100(div(a));
    }
    case 'people': {
      const a = mean(r.people, (k) => (k === 'mixed' ? TUNE.mixedPts[Math.min(F.mixed | 0, TUNE.mixedPts.length - 1)] : clamp100((F.anc[k] | 0) * 100 / TUNE.ancFull)));
      mean(r.circles, (k) => clamp100((F.circ[k] | 0) * 100 / TUNE.circleFull), a);
      if (r.creedPct) { a[0] += TUNE.creedWeight * clamp100((F.creed | 0) * 100 / r.creedPct); a[1] += TUNE.creedWeight; }
      return clamp100(div(a));
    }
    case 'law': {
      let pos = 0, num = 0;
      for (const k of Object.keys(r.laws || {})) {
        const w = r.laws[k] | 0, [l, o] = k.split(':');
        if (w > 0) pos += w;
        if (F.law[l] !== o) continue;
        const row = lawRow(l), part = row && row.default === o ? TUNE.defaultLawPct : 100;
        num += w * part;
      }
      return pos ? clamp100(Math.floor(num / pos)) : 0;
    }
    case 'renown': return clamp100(div(mean(r.renown, (k) => F.ren[k] | 0)));
    case 'place': return clamp100(div(mean(r.place, (k) => F.place[k] | 0)));
    default: return 0;
  }
}
/** The people's lean on type row r (typeLean x share), in score points. */
export function leanOf(r, F) {
  let v = 0;
  for (const k of Object.keys(F.anc || {}).sort()) {
    const a = def('ancestry', k), l = a && a.typeLean ? a.typeLean[r.id] | 0 : 0;
    if (l) v += l * (F.anc[k] | 0);
  }
  return Math.trunc(v * TUNE.leanPts / 100);
}
/** Score of type row r (0-100) from facts F. */
export function scoreType(r, F) {
  let v = 0;
  for (const i of INPUTS) v += (r.weights[i] | 0) * inputScore(r, i, F);
  return clamp100(Math.floor(v / 100) + leanOf(r, F));
}
/** Scores of every type in data order. */
export const scoreAll = (F) => ROWS.map((r) => scoreType(r, F));

// ---- the season's turn ------------------------------------------------------------------------------------------
function log(rec, day, kind, id) { rec.hist.push([day, kind, id]); while (rec.hist.length > HIST_CAP) rec.hist.shift(); }
/** Ranked type indices (score desc, then data order). */
const ranked = (sc) => sc.map((v, k) => k).sort((a, b) => sc[b] - sc[a] || a - b);
/**
 * Apply one season's scores to the record (hysteresis, 6.1). Pure on rec except the hist day. Returns the changes
 * [[kind, typeId]].
 */
export function applyScores(rec, scores, day = 0) {
  rec.scores = scores.slice();
  const ch = [], ord = ranked(scores), top = ord[0], next = ord[1];
  const th = (k) => ROWS[k].threshold | 0;
  const lead = scores[top] >= th(top) && scores[top] * 100 >= (RULES.leadPct | 0) * (scores[next] | 0) && scores[top] > 0;
  const topId = lead ? ROWS[top].id : null;
  if (topId && topId === rec.cand) rec.candN++;
  else { rec.cand = topId; rec.candN = topId ? 1 : 0; }
  // the held primary below its threshold
  if (rec.type) {
    const k = TYPE_IDS.indexOf(rec.type);
    rec.low = scores[k] < th(k) ? rec.low + 1 : 0;
  }
  if (rec.cand && rec.cand !== rec.type) {
    if (rec.candN >= (RULES.holdSeasons | 0)) {
      if (rec.type) ch.push(['lost', rec.type]);
      rec.type = rec.cand; rec.low = 0; ch.push(['type', rec.type]);
      if (rec.second === rec.type) { rec.second = null; rec.slow = 0; }
      if (rec.sc === rec.type) { rec.sc = null; rec.scN = 0; }
    } else if (rec.candN === (RULES.becomingSeasons | 0)) ch.push(['becoming', rec.cand]);
  }
  if (rec.type && rec.low >= (RULES.dropSeasons | 0)) { ch.push(['lost', rec.type]); rec.type = null; rec.low = 0; }
  // the secondary (only with a primary)
  let sid = null;
  if (rec.type) for (const k of ord) { const id = ROWS[k].id; if (id === rec.type) continue; if (scores[k] * 100 >= (RULES.secondaryPct | 0) * th(k) && scores[k] > 0) sid = id; break; }
  if (sid && sid === rec.sc) rec.scN++; else { rec.sc = sid; rec.scN = sid ? 1 : 0; }
  if (rec.second) {
    const k = TYPE_IDS.indexOf(rec.second);
    rec.slow = !rec.type || scores[k] * 100 < (RULES.secondaryPct | 0) * th(k) ? rec.slow + 1 : 0;
  }
  if (rec.sc && rec.sc !== rec.second && rec.scN >= (RULES.holdSeasons | 0)) { rec.second = rec.sc; rec.slow = 0; ch.push(['second', rec.second]); }
  if (rec.second && (rec.slow >= (RULES.dropSeasons | 0) || !rec.type)) { ch.push(['second-lost', rec.second]); rec.second = null; rec.slow = 0; }
  for (const [kind, id] of ch) log(rec, day, kind, id);
  return ch;
}
/** The season's turn for the hold: gather, score, apply. Returns the changes. */
export function rollSeason(s) {
  const rec = ensureCity(s), F = gatherFacts(s), day = dayOf(s.tick);
  const ch = applyScores(rec, scoreAll(F), day);
  const sc = scaleOf(s).id;
  if (sc !== rec.scale) { log(rec, day, 'scale', sc); ch.push(['scale', sc]); rec.scale = sc; }
  return ch;
}
/** Tick system (slot 'colony'): once a day at HOUR, roll every season's turn that has passed. Only with the record. */
export function cityTypeSystem(s) {
  if (!s.colony || !s.colony.city) return;
  if (s.tick % (24 * TICKS_PER_HOUR) !== HOUR * TICKS_PER_HOUR) return;
  const rec = ensureCity(s), now = seasonIdx(s.tick);
  if (rec.season >= now) return;
  // a gap of many seasons (an import, a long abstract stretch) rolls the latest facts once per season passed
  while (rec.season < now) { rec.season++; rollSeason(s); }
}
/** Register the system (idempotent). Order 146: after renown's season turn (145). C5.2 request: city/index.js installCity calls this. */
export function installCityType() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'citytype')) registerSystem('colony', 'citytype', cityTypeSystem, 146);
}

// ---- reading (the only things a type does) ------------------------------------------------------------------------
/** The held primary type id, or null. */
export const typeOf = (s) => { const r = cityRec(s); return r ? r.type : null; };
/** The held secondary type id, or null. */
export const secondOf = (s) => { const r = cityRec(s); return r ? r.second : null; };
/** The type the hold is becoming (a candidate not yet held), or null. */
export const becomingOf = (s) => { const r = cityRec(s); return r && r.cand && r.cand !== r.type && r.candN >= (RULES.becomingSeasons | 0) ? r.cand : null; };
/** Seasons until the candidate holds (0 when held or none). */
export const holdsIn = (s) => { const r = cityRec(s); return r && r.cand && r.cand !== r.type ? Math.max(0, (RULES.holdSeasons | 0) - r.candN) : 0; };
/** Last scores, [{ id, name, score, threshold }] in data order ([] with no record). */
export const typeBars = (s) => { const r = cityRec(s); return r ? ROWS.map((row, k) => ({ id: row.id, name: row.name, score: r.scores[k] | 0, threshold: row.threshold | 0 })) : []; };
/**
 * A bonus (6.2, CITY_MOD_KEYS): the primary's value plus half the secondary's (integer; 0 with no record or type, so every
 * mod is neutral in a hold without a type). Percent keys end in Pct; cityMul turns one into a factor.
 */
export function cityMod(s, key) {
  const r = cityRec(s);
  if (!r || !r.type) return 0;
  const a = BY_ID.get(r.type), b = r.second ? BY_ID.get(r.second) : null;
  return ((a && a.mods && a.mods[key]) | 0) + Math.trunc(((b && b.mods && b.mods[key]) | 0) / 2);
}
/** A Pct mod as a factor: 1 + cityMod / 100 (1 with no type). */
export const cityMul = (s, key) => 1 + cityMod(s, key) / 100;
/** How the world treats the hold (6.2, WORLD_EFFECTS): true when the primary type carries `token`. */
export function worldEffect(s, token) {
  const r = cityRec(s), a = r && r.type ? BY_ID.get(r.type) : null;
  return !!a && Array.isArray(a.world) && a.world.includes(token);
}
/** H20: the extra percent a signature structure's effects get while its type is held (primary or secondary); else 0. */
export function sigBoostPct(s, structId) {
  const r = cityRec(s), t = SIG_OF.get(structId);
  return r && t && (t === r.type || t === r.second) ? RULES.sigBoostPct | 0 : 0;
}
/** The type a structure is a signature of, or null. */
export const signatureOf = (structId) => SIG_OF.get(structId) || null;
export { CITY_MOD_KEYS, WORLD_EFFECTS };
