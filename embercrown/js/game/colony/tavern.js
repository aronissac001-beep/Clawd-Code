// The tavern location (docs/TAVERN.md 2.1-2.3, 2.5, 2.6, 2.9; step T.2). Owner K. Data: js/data/tavern.js.
//
// Saved state (plain JSON on the colony record; created by the first tavDefine, so a hold with no location has no
// record and its hash is unchanged; covered by the state hash):
//   s.colony.tav = { v: 1, seq, locs: [Loc], works: [] (T.3), stat: [served, brawls, dry, nights], ine? (F drink.js) }
//   Loc = { id, kind: 'tav', name, at (the room's first voxel: the anchor), closed, rules: [open, perform, drunk, rent,
//           hours] (indices into TAV.rules), keeper (colId | null), perf: [colId], rooms: [firstVoxel], renown, tier
//           (TIERS index), night (T.4), kegs: [[bldId, itemKey | null, n]], sv (drinks toward the next renown point),
//           bd (the day of the last brawl, -1), dry (the last dry day, -1) }
//
// Rules:
//   - define (defineLoc): a room whose role is Tavern, Dining or Hall at tier Plain or better; at most TAV.maxLocs.
//     The name comes from the grammar (hash32(seed, 'tav', 'name', id)); the player may rename it (24 chars).
//   - the anchor: each hour the anchor voxel's room is looked up (s.rt.room). No room there: the location is
//     closed (no service, renown -2 a closed day) and a letter says so; a room over the anchor again reopens it
//     with the same id. A location is never deleted by the sim.
//   - posts (setPost): one keeper and 1 + tier performers (TAV.posts); one colonist holds one post in the hold.
//   - service (hourly in open hours): drinkers are the colonists in the room at joy, sorted by inebriation then id.
//     Serving rate = min(clean vessels in the room, keeper rate); keeper rate = 6 + Social / 2, x1.5 with a tap
//     stand at a brewery (rule tavernService), x0.5 with no keg holding drink. No keeper (or not in the room):
//     drinkers fetch their own (rate = vessels) with joy x0.7. Kegs pour first, then the stores. Vessels are not
//     used up: the keeper washes them at the cup rack between hours. "Serve the drunk" off: no pour at Drunk.
//     No drink anywhere: the location runs dry (once a day: "The tavern ran dry", renown -5).
//   - kegs: the tap kegs standing in the room (synced daily and on define); E's keg giver refills one below 25 %.
//   - rented rooms (setRoom): bedrooms (one guest) and barracks / guest bunk rooms (one per bunk) assigned on the
//     sheet; guest capacity = min(tier guests, rented beds + 2 benches). Guests rent them in T.4.
//   - renown 0-1000: +1 per 10 drinks; -10 a brawl; -5 a dry day; -2 a closed day; +2 per drink kind on tap a
//     season; it drifts 5 % a season toward the tier floor. Performances and works add theirs in T.3, guests in T.4.
//   - tiers (daily): the highest tier whose renown floor is reached and whose needs (and every lower tier's) are met.
//   - brawls (hourly per open location, at most one a day): pairs in the room with opinion <= -20 where one is Drunk;
//     40 per mille, +20 when both are, halved when the keeper or a soldier looks on. 3-6 unarmed blows (bruises);
//     witnesses "Brawl in the tavern"; a Disorder case for each fighter, Assault for one who downed the other.
//
// Determinism: rolls are hash32(seed, 'tav', ...) only; no stream draws. Iteration is in id order.
//
// Hooks into other owners' code (requests in the T.2 report):
//   colony/index.js (K)   installTavern() (today called from installJustice, which runs under z2)
//   commands.js (A)       tavDefine, tavRule, tavPost, tavRoom, tavName; installTavern registers the appliers once
//                         the specs exist
//   offices.js (K)        guest rooms are not colonists' bedrooms: isGuestRoom(s, roomId)

import { TICKS_PER_HOUR, DAYS_PER_SEASON, dayOf, hourOf } from '../core/time.js';
import { idx } from '../core/grid.js';
import { hash32 } from '../core/rand.js';
import { colById } from '../core/state.js';
import { hasFlag, structDef } from '../core/content.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { registerSystem, tickSystems, BUS } from '../core/bus.js';
import { roomInfo, roomById } from '../world/rooms.js';
import { forEachItem, itemDef, take } from '../work/items.js';
import { colTile } from '../work/reserve.js';
import { benchHasRule } from '../work/addons.js';
import { level } from '../people/skills.js';
import { addThought } from '../people/mood.js';
import { NEED, NEED_MAX } from '../people/needs.js';
import { opinion } from '../people/social.js';
import { damage } from '../people/health.js';
import { ineOf, isDrunk, drinkAt, decayIne, installDrink, abstains } from '../people/drink.js';
import { addChron } from './chronicle.js';
import { sendLetter, fillText } from '../threat/letters.js';
import { def } from './defs.js';
import { reportCrime } from './justice.js';
import { TAV, TIERS, tavernName } from '../../data/tavern.js';
import { TAVERN_GIVERS } from '../work/givers/tavern.js';
import { wakeIdle, workPosted } from '../work/windex.js';
import { bindPerformHook } from '../people/perform.js';

export { TAV, TIERS };
const TIER_ORDER = ['squalid', 'plain', 'decent', 'fine', 'grand', 'majestic'];
const BEDS = Object.freeze({ bed: 1, doublebed: 1, cot: 1, bedroll: 1, bunk: 1 });
const RENTABLE = Object.freeze(['bedroom', 'barracks']);
const RULE_KEYS = Object.freeze(['open', 'perform', 'drunk', 'rent', 'hours']);
const seedOf = (s) => (s.seed >>> 0) || 1;
const alive = (c) => !!c && !c.hp.dead && !c.gone;
const able = (c) => alive(c) && !c.hp.down;
const textRow = (id) => { const d = def('text', id); return d ? d.text : ''; };

// ---- the record ------------------------------------------------------------------------------------------------
export const tavRec = (s) => (s && s.colony && s.colony.tav) || null;
export const locsOf = (s) => (tavRec(s) ? tavRec(s).locs : []);
export const locById = (s, id) => locsOf(s).find((l) => l.id === id) || null;
export function ensureTav(s) {
  const c = s.colony;
  if (!c.tav || typeof c.tav !== 'object') c.tav = { v: TAV.v, seq: 1, locs: [], works: [], stat: [0, 0, 0, 0] };
  return c.tav;
}
/** Default rules: [open: Everyone, perform: on, drunk: off, rent: on, hours: Evening]. */
export const defaultRules = () => [0, TAV.rules.perform ? 1 : 0, TAV.rules.drunk ? 1 : 0, TAV.rules.rent ? 1 : 0, 0];

// ---- the room --------------------------------------------------------------------------------------------------
/** The room id over the location's anchor now (0: none). */
export const locRoom = (s, loc) => (s.rt && s.rt.room ? s.rt.room[loc.at] | 0 : 0);
/** Why room `roomId` cannot become a location (a word), or null. */
export function defineWhy(s, roomId) {
  if (locsOf(s).length >= TAV.maxLocs) return 'max';
  const info = roomId > 0 ? roomInfo(s, roomId) : null;
  if (!info) return 'room';
  if (!TAV.roles.includes(info.role)) return 'role';
  if (info.tierIdx < TIER_ORDER.indexOf(TAV.minRoomTier)) return 'tier';
  if (locsOf(s).some((l) => locRoom(s, l) === roomId)) return 'taken';
  if (locsOf(s).some((l) => l.rooms.some((v) => (s.rt.room[v] | 0) === roomId))) return 'rented';
  return null;
}
const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, TAV.nameMax);
/** Define a tavern location from room `roomId` (by any of its voxels: `at`). Returns the location or null. */
export function defineLoc(s, at, name = null) {
  const roomId = s.rt.room[at] | 0;
  if (defineWhy(s, roomId)) return null;
  const t = ensureTav(s), rec = roomById(s, roomId);
  const id = t.seq++;
  const loc = { id, kind: 'tav', name: cleanName(name) || tavernName(hash32(seedOf(s), 'tav', 'name', id)), at: rec.first, closed: false,
    rules: defaultRules(), keeper: null, perf: [], rooms: [], renown: 0, tier: 0, night: -1, kegs: [], sv: 0, bd: -1, dry: -1 };
  t.locs.push(loc);
  syncKegs(s, loc);
  addChron(s, 'tavern', 'tav_chron_defined', { tavern: loc.name });
  return loc;
}
export function renameLoc(s, locId, name) {
  const loc = locById(s, locId), n = cleanName(name);
  if (!loc || !n) return false;
  loc.name = n;
  return true;
}
/** Set rule `key` ('open' | 'perform' | 'drunk' | 'rent' | 'hours') to value (an index or 0/1). */
export function setRule(s, locId, key, value) {
  const loc = locById(s, locId), k = RULE_KEYS.indexOf(key);
  if (!loc || k < 0) return false;
  const max = key === 'open' ? TAV.rules.open.length - 1 : key === 'hours' ? TAV.rules.hours.length - 1 : 1;
  const v = value === true ? 1 : value === false ? 0 : value | 0;
  if (v < 0 || v > max) return false;
  loc.rules[k] = v;
  return true;
}
export const ruleOf = (loc, key) => loc.rules[RULE_KEYS.indexOf(key)] | 0;
/** Is the location open at hour h (not closed, within its hours)? */
export function isOpen(s, loc, h = hourOf(s.tick)) {
  if (loc.closed) return false;
  const [a, b] = TAV.hours[TAV.rules.hours[ruleOf(loc, 'hours')]];
  return h >= a && h <= b;
}

// ---- posts -----------------------------------------------------------------------------------------------------
export const perfCap = (loc) => Math.min(TAV.posts.perfMax, TAV.posts.perfBase + (loc.tier | 0) + 1);
/** The post a colonist holds: { loc, post: 'keeper' | 'perf' } or null. */
export function postOf(s, colId) {
  for (const loc of locsOf(s)) {
    if (loc.keeper === colId) return { loc, post: 'keeper' };
    if (loc.perf.includes(colId)) return { loc, post: 'perf' };
  }
  return null;
}
function dropPost(s, colId) {
  for (const loc of locsOf(s)) {
    if (loc.keeper === colId) loc.keeper = null;
    const k = loc.perf.indexOf(colId);
    if (k >= 0) loc.perf.splice(k, 1);
  }
}
/** Assign (on) or clear a post. A colonist holds one post: assigning moves them. Returns true when changed. */
export function setPost(s, locId, post, colId, on = true) {
  const loc = locById(s, locId);
  if (!loc || (post !== 'keeper' && post !== 'perf')) return false;
  if (!on) {
    if (post === 'keeper' && (colId === null || colId === undefined || loc.keeper === colId)) { loc.keeper = null; return true; }
    const k = loc.perf.indexOf(colId);
    if (post === 'perf' && k >= 0) { loc.perf.splice(k, 1); return true; }
    return false;
  }
  const col = colById(s, colId);
  if (!alive(col) || (col.age !== undefined && col.age < 18)) return false;
  if (post === 'perf' && !loc.perf.includes(colId) && loc.perf.length >= perfCap(loc)) return false;
  dropPost(s, colId);
  if (post === 'keeper') { loc.keeper = colId; addChron(s, 'tavern', 'tav_chron_keeper', { name: col.name, tavern: loc.name }); }
  else { loc.perf.push(colId); loc.perf.sort((a, b) => a - b); }
  return true;
}

// ---- rented rooms ----------------------------------------------------------------------------------------------
function bedsIn(s, roomId, info = roomInfo(s, roomId)) {
  let n = 0;
  if (!info) return 0;
  for (const id of info.contents) { const b = s.bld[id]; if (b && b.st === 'done' && BEDS[b.def]) n += BEDS[b.def]; }
  return info.role === 'bedroom' ? Math.min(1, n) : n;
}
/** Why a room cannot be rented out by the location (a word), or null. */
export function roomWhy(s, loc, roomId) {
  const info = roomId > 0 ? roomInfo(s, roomId) : null;
  if (!info) return 'room';
  if (!RENTABLE.includes(info.role)) return 'role';
  if (locsOf(s).some((l) => locRoom(s, l) === roomId)) return 'tavern';
  if (locsOf(s).some((l) => l.rooms.some((v) => (s.rt.room[v] | 0) === roomId))) return 'taken';
  for (const id of info.contents) { const b = s.bld[id]; if (b && BEDS[b.def] && b.owner !== null && b.owner !== undefined) return 'owned'; }
  return bedsIn(s, roomId, info) > 0 ? null : 'beds';
}
/** Assign (on) or release a rented room, by any voxel `at` of it. */
export function setRoom(s, locId, at, on = true) {
  const loc = locById(s, locId), roomId = s.rt.room[at] | 0;
  if (!loc) return false;
  if (!on) {
    const k = loc.rooms.findIndex((v) => v === at || ((s.rt.room[v] | 0) === roomId && roomId > 0));
    if (k < 0) return false;
    loc.rooms.splice(k, 1);
    return true;
  }
  if (roomWhy(s, loc, roomId)) return false;
  loc.rooms.push(roomById(s, roomId).first);
  return true;
}
/** Rented rooms that stand now: [{ at, room, beds, tierIdx }]. */
export function rentedRooms(s, loc) {
  const out = [];
  for (const v of loc.rooms) {
    const r = s.rt.room[v] | 0, info = r ? roomInfo(s, r) : null;
    if (info) out.push({ at: v, room: r, beds: bedsIn(s, r, info), tierIdx: info.tierIdx });
  }
  return out;
}
export const rentedBeds = (s, loc) => rentedRooms(s, loc).reduce((a, r) => a + r.beds, 0);
/** Guests the location houses at once: min(tier guests, rented beds + the benches). */
export const guestCap = (s, loc) => Math.min(TIERS[loc.tier | 0].guests, rentedBeds(s, loc) + TAV.rent.benchGuests);
/** Coins a night for a rented room of room tier tierIdx. */
export const rentPrice = (tierIdx) => TAV.rent.base + (tierIdx | 0);
/** Is room `roomId` rented out by a location (offices.js bed needs and migrant beds skip it)? */
export const isGuestRoom = (s, roomId) => roomId > 0 && locsOf(s).some((l) => l.rooms.some((v) => (s.rt.room[v] | 0) === roomId));

// ---- kegs, vessels and seats -----------------------------------------------------------------------------------
const inRoom = (s, b, roomId) => !!b && (s.rt.room[idx(b.x, b.y, b.z | 0)] | 0) === roomId;
/** Match loc.kegs to the finished tap kegs in the room: kept ones keep their drink, new ones start empty. */
export function syncKegs(s, loc) {
  const roomId = locRoom(s, loc), info = roomId ? roomInfo(s, roomId) : null;
  const ids = info ? info.contents.filter((id) => { const b = s.bld[id]; return b && b.st === 'done' && b.def === 'tapkeg'; }).sort((a, b) => a - b) : [];
  const old = new Map(loc.kegs.map((k) => [k[0], k]));
  loc.kegs = ids.map((id) => old.get(id) || [id, null, 0]);
  return loc.kegs;
}
/** A keg entry still stands in the room? */
export const kegLive = (s, loc, k) => { const b = s.bld[k[0]]; return !!b && b.def === 'tapkeg' && b.st === 'done' && inRoom(s, b, locRoom(s, loc)); };
/** Does keg entry k want a refill (below TAV.keg.refillBelowPct of its units)? */
export const kegLow = (k) => (k[2] | 0) * 100 < TAV.keg.units * TAV.keg.refillBelowPct;
/** Units room left in a keg. */
export const kegRoom = (k) => Math.max(0, TAV.keg.units - (k[2] | 0));
/** Put n units of drink `key` into keg entry k (an empty keg takes any kind). Returns the units taken. */
export function fillKeg(k, key, n) {
  if ((k[2] | 0) > 0 && k[1] !== key) return 0;
  const got = Math.min(kegRoom(k), n | 0);
  if (got > 0) { k[1] = key; k[2] = (k[2] | 0) + got; }
  return got;
}
/** Clean vessels in the room: { n, fine (Fine+ goblets) }. */
export function vesselsIn(s, roomId) {
  let n = 0, fine = 0;
  if (!roomId) return { n, fine };
  for (const it of bucket(s, TAV.vessels)) {
    if ((s.rt.room[idx(it.x, it.y, it.z | 0)] | 0) !== roomId) continue;
    n += it.n;
    if (it.k === 'goblet' && (it.q | 0) >= TAV.fineVesselQ) fine += it.n;
  }
  return { n, fine };
}
/** Seats in the room (furniture with the 'seat' flag, by its cap). */
export function seatsIn(s, roomId, info = roomId ? roomInfo(s, roomId) : null) {
  let n = 0;
  if (!info) return 0;
  for (const id of info.contents) { const b = s.bld[id]; const d = b && b.st === 'done' ? structDef(b.def) : null; if (hasFlag(d, 'seat')) n += Math.max(1, d.cap | 0); }
  return n;
}
/** "Short of cups": fewer than one vessel per TAV.cupsPerSeats seats. */
export function shortOfCups(s, loc) {
  const r = locRoom(s, loc);
  const seats = seatsIn(s, r);
  return vesselsIn(s, r).n * TAV.cupsPerSeats < seats;
}

// ---- the keeper and service ------------------------------------------------------------------------------------
/** The keeper if they are able and in the room now, else null. */
export function keeperHere(s, loc) {
  const c = loc.keeper === null ? null : colById(s, loc.keeper);
  if (!able(c) || c.breakState) return null;
  const r = locRoom(s, loc);
  return r && (s.rt.room[colTile(c)] | 0) === r ? c : null;
}
const tapStand = (s) => s.bld.some((b) => b && b.st === 'done' && b.def === 'brewery' && benchHasRule(s, b, 'tavernService'));
const kegStock = (s, loc) => loc.kegs.some((k) => (k[2] | 0) > 0 && kegLive(s, loc, k));
/** Drinks a keeper pours an hour: 6 + Social / 2, x1.5 with a tap stand, x0.5 with no keg holding drink. */
export function keeperRate(s, loc, keeper = keeperHere(s, loc)) {
  if (!keeper) return 0;
  let r = TAV.keeper.base + Math.floor(level(keeper, 'social') / TAV.keeper.socialDiv);
  if (tapStand(s)) r = Math.floor((r * TAV.keeper.tapStandPct) / 100);
  if (!kegStock(s, loc)) r = Math.floor((r * TAV.keeper.noKegPct) / 100);
  return r;
}
/** Serving rate this hour: min(clean vessels, keeper rate); with no keeper drinkers fetch their own (vessels). */
export function serveRate(s, loc) {
  const keeper = keeperHere(s, loc), v = vesselsIn(s, locRoom(s, loc)).n;
  return keeper ? Math.min(v, keeperRate(s, loc, keeper)) : v;
}
/** Colonists in the location's room now (id order). */
export function inRoomCols(s, loc) {
  const r = locRoom(s, loc), out = [];
  if (!r) return out;
  for (const c of s.col) if (able(c) && (s.rt.room[colTile(c)] | 0) === r) out.push(c);
  return out.sort((a, b) => a.id - b.id);
}
const atJoy = (c) => !!(c.job && c.job.joy) && !c.drafted && !c.breakState;
/** Who wants a drink this hour (colonists at joy in the room, under full joy; the rules apply), ordered. */
export function drinkers(s, loc, keeper = keeperHere(s, loc)) {
  if (TAV.rules.open[ruleOf(loc, 'open')] === 'guests') return [];
  const serveDrunk = ruleOf(loc, 'drunk') === 1;
  return inRoomCols(s, loc).filter((c) => c !== keeper && atJoy(c) && c.need[NEED.joy] < NEED_MAX && (serveDrunk || !keeper || !isDrunk(s, c)))
    .sort((a, b) => ineOf(s, a) - ineOf(s, b) || a.id - b.id);
}
const isDrink = (it) => { const d = def('item', it.k); return !!(d && d.food && d.food.kind === 'drink'); };
/** Stacks of the given item keys (or '@cat' buckets) from E's item index (no full item scan). */
function bucket(s, keys) {
  const b = s.rt && s.rt.idx && s.rt.idx.items, out = [];
  if (!b) { forEachItem(s, (it) => { if (keys.includes(it.k) || keys.includes('@' + itemDef(it.k).cat)) out.push(it); }); return out; }
  for (const k of keys) for (const id of b[k] || []) { const it = s.items[id]; if (it) out.push(it); }
  return out;
}
/** The stores' drink stack with the lowest id (not forbidden), or null. */
function storeDrink(s) {
  let best = null;
  for (const it of bucket(s, ['@drink'])) if (!it.f && isDrink(it) && (!best || it.id < best.id)) best = it;
  return best;
}
/** Pour one drink: from a keg (round robin by the hour's count), else the stores. Returns the item key or null. */
function pour(s, loc, nth) {
  const live = loc.kegs.filter((k) => (k[2] | 0) > 0 && kegLive(s, loc, k));
  if (live.length) { const k = live[nth % live.length]; k[2]--; return k[1]; }
  const it = storeDrink(s);
  if (!it) return null;
  const got = take(s, it.id, 1, -1);
  return got ? got.k : null;
}
/** One hour of service at an open location. Returns the drinks poured. */
export function serveHour(s, loc) {
  const t = ensureTav(s), keeper = keeperHere(s, loc);
  const want = drinkers(s, loc, keeper);
  if (!want.length) return 0;
  const rate = serveRate(s, loc), joyPct = keeper ? 100 : TAV.noKeeper.joyPct;
  let fine = vesselsIn(s, locRoom(s, loc)).fine, served = 0, dry = false;
  for (let i = 0; i < want.length && served < rate; i++) {
    const c = want[i];
    if (abstains(c)) { drinkAt(s, c, null, { joyPct }); served++; continue; }
    const k = pour(s, loc, served);
    if (!k) { dry = true; break; }
    drinkAt(s, c, k, { joyPct, fineVessel: fine-- > 0 });
    served++;
  }
  t.stat[0] += served;
  loc.sv = (loc.sv | 0) + served;
  if (loc.sv >= TAV.renown.drinksPer) { addRenown(loc, Math.floor(loc.sv / TAV.renown.drinksPer)); loc.sv %= TAV.renown.drinksPer; }
  if (dry) runDry(s, loc, want);
  return served;
}
function runDry(s, loc, want) {
  const day = dayOf(s.tick);
  if (loc.dry === day) return;
  loc.dry = day;
  ensureTav(s).stat[2]++;
  addRenown(loc, TAV.renown.dryDay);
  for (const c of want) addThought(s, c, 'tav_dry');
  addChron(s, 'tavern', 'tav_chron_dry', { tavern: loc.name });
}

// ---- renown and tiers ------------------------------------------------------------------------------------------
export function addRenown(loc, d) { loc.renown = Math.max(0, Math.min(TAV.renown.max, (loc.renown | 0) + (d | 0))); return loc.renown; }
const hasStage = (s, info) => info.contents.some((id) => { const b = s.bld[id]; return b && b.st === 'done' && b.def === 'stage'; });
/** Works known in the vale (T.3 fills tav.works). */
export const worksKnown = (s) => ((tavRec(s) && tavRec(s).works) || []).filter((w) => (w.fame | 0) >= TAV.works.knownAt).length;
/** The first unmet need of tier t (a word), or null. Lower tiers' needs are checked too. */
export function tierNeed(s, loc, t) {
  const r = locRoom(s, loc), info = r ? roomInfo(s, r) : null;
  if (!info || loc.closed) return 'room';
  for (let k = 1; k <= t; k++) {
    const n = TIERS[k].needs;
    if (n.keeper && !(loc.keeper !== null && alive(colById(s, loc.keeper)))) return 'keeper';
    if (n.rooms && rentedRooms(s, loc).length < n.rooms) return 'rooms';
    if (n.kegs && loc.kegs.filter((x) => kegLive(s, loc, x)).length < n.kegs) return 'kegs';
    if (n.room && info.tierIdx < TIER_ORDER.indexOf(n.room)) return 'roomTier';
    if (n.stage && !hasStage(s, info)) return 'stage';
    if (n.perf && loc.perf.filter((id) => alive(colById(s, id))).length < n.perf) return 'perf';
    if (n.known && worksKnown(s) < n.known) return 'known';
  }
  return null;
}
/** The tier the location stands at now: the highest whose renown floor is reached and whose needs are met. */
export function tierFor(s, loc) {
  let t = 0;
  for (let k = 1; k < TIERS.length; k++) { if ((loc.renown | 0) >= TIERS[k].renown && !tierNeed(s, loc, k)) t = k; else break; }
  return t;
}
function updateTier(s, loc) {
  const t = tierFor(s, loc);
  if (t > (loc.tier | 0)) sendLetter(s, 'tavern', { text: fillText(textRow('tav_tier_up'), { tavern: loc.name, tier: TIERS[t].name }), data: { loc: loc.id } });
  loc.tier = t;
  while (loc.perf.length > perfCap(loc)) loc.perf.pop();
}
function season(s, loc) {
  const kinds = new Set(loc.kegs.filter((k) => (k[2] | 0) > 0 && kegLive(s, loc, k)).map((k) => k[1]));
  addRenown(loc, kinds.size * TAV.renown.kindPerSeason);
  const floor = TIERS[loc.tier | 0].renown, over = (loc.renown | 0) - floor;
  if (over > 0) addRenown(loc, -Math.floor((over * TAV.renown.driftPct) / 100));
}

// ---- the anchor ------------------------------------------------------------------------------------------------
/** Close or reopen by the anchor (hourly). Returns true when the state changed. */
export function rebind(s, loc) {
  const r = locRoom(s, loc), was = !!loc.closed;
  loc.closed = !r;
  if (was === loc.closed) return false;
  sendLetter(s, 'tavern', { text: fillText(textRow(loc.closed ? 'tav_closed' : 'tav_reopened'), { tavern: loc.name }), data: { loc: loc.id } });
  if (!loc.closed) syncKegs(s, loc);
  return true;
}
function dailyLoc(s, loc) {
  if (loc.closed) { addRenown(loc, TAV.renown.closedDay); return; }
  syncKegs(s, loc);
  if (dayOf(s.tick) % DAYS_PER_SEASON === 0) season(s, loc);
  updateTier(s, loc);
}

// ---- brawls ----------------------------------------------------------------------------------------------------
const LIMBS = Object.freeze([2, 3, 4, 5]);   // larm, rarm, lleg, rleg: an unarmed brawl bruises, it never kills
/** The brawl chance (per mille) of a pair, or 0 when they cannot brawl. */
export function brawlChance(s, a, b, watched) {
  const da = isDrunk(s, a), db = isDrunk(s, b);
  if (!(da || db) || opinion(s, a.id, b.id) > TAV.brawl.opinionMax) return 0;
  let p = TAV.brawl.basePermille + (da && db ? TAV.brawl.bothDrunk : 0);
  if (watched) p = Math.floor((p * TAV.brawl.watchedPct) / 100);
  return p;
}
/** The hourly brawl check of an open location. Returns [a, b] when a brawl broke out, else null. */
export function brawlCheck(s, loc) {
  const day = dayOf(s.tick);
  if (loc.bd === day) return null;
  const cols = inRoomCols(s, loc).filter((c) => !c.drafted && !c.breakState);
  const drunk = cols.filter((c) => isDrunk(s, c));
  if (!drunk.length) return null;
  const keeper = keeperHere(s, loc), hr = Math.floor(s.tick / TICKS_PER_HOUR);
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
    const a = cols[i], b = cols[j];
    if (a === keeper || b === keeper) continue;
    const watched = !!keeper || cols.some((c) => c !== a && c !== b && c.soldier);
    const p = brawlChance(s, a, b, watched);
    if (!p || hash32(seedOf(s), 'tav', 'brawl', loc.id, hr, a.id, b.id) % 1000 >= p) continue;
    brawl(s, loc, a, b, cols);
    return [a, b];
  }
  return null;
}
/** A brawl between a and b (3-6 unarmed blows), its witnesses and its cases. */
export function brawl(s, loc, a, b, cols = inRoomCols(s, loc)) {
  const t = ensureTav(s), h = hash32(seedOf(s), 'tav', 'blows', loc.id, s.tick, a.id, b.id);
  const [lo, hi] = TAV.brawl.blows, n = lo + (h % (hi - lo + 1));
  for (let k = 0; k < n; k++) {
    const hit = k % 2 === 0 ? b : a;
    if (hit.hp.down || hit.hp.dead) break;
    damage(s, hit, LIMBS[(h >>> (4 + k * 2)) & 3], 'blunt', 2, null);
  }
  loc.bd = dayOf(s.tick);
  t.stat[1]++;
  addRenown(loc, TAV.renown.brawl);
  for (const c of cols) if (c !== a && c !== b && alive(c)) addThought(s, c, 'tav_brawl_seen');
  for (const [x, y] of [[a, b], [b, a]]) reportCrime(s, 'disorder', x, { victim: y.id, what: loc.name, worse: !!y.hp.down, key: s.tick });
  addChron(s, 'tavern', 'tav_chron_brawl', { a: a.name, b: b.name, tavern: loc.name });
  return n;
}

// ---- the system ------------------------------------------------------------------------------------------------
/** Hourly: inebriation falls; each location rebinds its anchor; at hour 8 the daily step; in open hours service
 *  and the brawl check. Nothing runs in a hold with no location. */
export function tavernSystem(s) {
  const t = tavRec(s);
  if (!t || s.tick % TICKS_PER_HOUR !== 0) return;
  decayIne(s);
  const h = hourOf(s.tick);
  for (const loc of t.locs) {
    rebind(s, loc);
    if (h === 8) dailyLoc(s, loc);
    if (!isOpen(s, loc, h)) continue;
    // rules 2 (the C2 idle backoff): the keeper and the performers on post are woken for each open hour, so a backed-off
    // idle wait (up to 600 ticks) never eats the hour; a keg that runs low this hour wakes its keeper, or, with none,
    // every hauler once (windex.workPosted). Only saved job fields change (think.js wake), and nothing at rules 1.
    if (loc.keeper !== null) wakeIdle(s, loc.keeper);
    for (const id of loc.perf) wakeIdle(s, id);
    const low0 = loc.kegs.filter(kegLow).length;
    serveHour(s, loc);
    if (loc.kegs.filter(kegLow).length > low0) { if (loc.keeper !== null) wakeIdle(s, loc.keeper); else workPosted(s); }
    brawlCheck(s, loc);
  }
}

// ---- commands (A specs: tavDefine { at }, tavName { loc, name }, tavRule { loc, rule, value },
//      tavPost { loc, post, colId, on }, tavRoom { loc, at, on }) ---------------------------------------------------
const okOr = (v, reason) => (v ? { ok: true } : { ok: false, reason });
export const tavDefineCmd = (s, c) => { const l = defineLoc(s, c.at | 0, c.name || null); return l ? { ok: true, id: l.id } : { ok: false, reason: defineWhy(s, s.rt.room[c.at | 0] | 0) || 'room' }; };
export const tavNameCmd = (s, c) => okOr(renameLoc(s, c.loc, c.name), 'name');
export const tavRuleCmd = (s, c) => okOr(setRule(s, c.loc, c.rule, c.value), 'rule');
export const tavPostCmd = (s, c) => okOr(setPost(s, c.loc, c.post, c.colId, c.on !== false), 'post');
export const tavRoomCmd = (s, c) => okOr(setRoom(s, c.loc, c.at | 0, c.on !== false), 'room');

/** Register the tavern system, drink's think hook, E's givers and the appliers (idempotent). */
export function installTavern() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'tavern')) registerSystem('colony', 'tavern', tavernSystem, 138);
  installDrink();
  bindPerformHook((s, loc, r) => { addRenown(loc, Math.floor(r.q / TAV.renown.perfQDiv)); loc.last = [r.work ?? -1, r.form, r.by, r.q, r.listeners, dayOf(s.tick)]; }); // T.3: performance renown (2.6)
  for (const g of TAVERN_GIVERS) if (!BUS.workGivers.includes(g)) BUS.workGivers.push(g);
  const cmds = { tavDefine: tavDefineCmd, tavName: tavNameCmd, tavRule: tavRuleCmd, tavPost: tavPostCmd, tavRoom: tavRoomCmd };
  for (const [k, fn] of Object.entries(cmds)) if (k in COMMANDS) registerApplier(k, fn);
}

// ---- the sheet (pure) ------------------------------------------------------------------------------------------
/** What the tavern sheet shows of a location. */
export function locView(s, loc) {
  const r = locRoom(s, loc), v = vesselsIn(s, r), seats = seatsIn(s, r);
  const kegUnits = loc.kegs.reduce((a, k) => a + (kegLive(s, loc, k) ? k[2] | 0 : 0), 0);
  let store = 0;
  for (const it of bucket(s, ['@drink'])) if (isDrink(it)) store += it.n;
  const perDay = Math.max(1, inRoomCols(s, loc).length);
  return { id: loc.id, name: loc.name, closed: !!loc.closed, open: isOpen(s, loc), tier: TIERS[loc.tier | 0].name, renown: loc.renown | 0,
    keeper: loc.keeper, perf: loc.perf.slice(), perfCap: perfCap(loc), vessels: v.n, seats, shortOfCups: v.n * TAV.cupsPerSeats < seats,
    kegs: loc.kegs.map((k) => ({ id: k[0], drink: k[1], n: k[2] | 0, low: kegLow(k) })), drinkDays: Math.floor((kegUnits + store) / perDay),
    rooms: rentedRooms(s, loc).length, beds: rentedBeds(s, loc), guestCap: guestCap(s, loc), next: (loc.tier | 0) + 1 < TIERS.length ? tierNeed(s, loc, (loc.tier | 0) + 1) : null };
}
