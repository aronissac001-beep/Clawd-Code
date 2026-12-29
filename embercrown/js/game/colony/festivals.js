// Festivals (EMBERCROWN-WORLD.md 5 row 17; step W6.4b; owner K). Data: js/data/festivals.js (G).
//
// When. A festival row falls on a fixed date (`on: 'date'`, a season and day), on the hold's founding day (`on:
// 'founding'`: the day of year of the Annals' founding line, else day 0; from the first anniversary on), or on its
// creed's day (`on: 'creed'`). On that day the festival is held at the first hour from FEST_HOUR to FEST_LAST with no
// live raid; a raid that lasts the whole window cancels it for the year. Each festival is held at most once per game
// year: the record keeps the last year each was held, so a reload, a replayed hour or a second call cannot repeat it.
//
// Who. Every living colonist for date and founding festivals; for a creed festival, the living faithful of that creed
// (js/game/people/creed.js). A creed festival with no faithful is not held.
//
// Quality (0-100) = the row's weights (percent, sum 100) times four input scores (each 0-100), rounded down. Each
// score is a non-decreasing function of its raw input alone, so quality follows every input monotonically (the
// W6.4b oracle). The hold's stock is read, not eaten.
//   food:  meal points per head: a cooked meal is 2 + its joy (a feast 10), a preserved stack unit 1; FOOD_HEAD a head.
//   drink: units of finished drink (worts do not count) per head; DRINK_HEAD a head.
//   music: each instrument in stock (js/data/items.js INSTRUMENT_KINDS, not forbidden) MUSIC_EACH plus MUSIC_Q per
//          quality point; a music hall (room role 'music') adds MUSIC_HALL.
//   room:  the best impressiveness of a venue room (VENUE_ROLES) against ROOM_FULL (a Majestic room).
// Effect: each participant takes the tier thought (the row's `thoughts`, highest `min` reached), and the row's renown
// points (times quality / 100) go to the domain whose measures list the row's measure (js/data/renown.js).
//
// Saved: s.colony.fest (plain JSON on the colony record, so it saves and the state hash covers it), created the first
// time a festival is held. Only realm holds at people Stage 2 hold festivals (the legacy-hash rule, 12.1):
//   { v: 1, last: [[festId, year]] sorted by id, held: n, hist: [[tick, festId, q, n]] (newest last, HIST_CAP) }
// installFestivals() registers the tick system (slot 'colony', order 148; idempotent).
//
// T.4 (docs/TAVERN.md 2.10), only in a hold with a tavern record (s.colony.tav), so a hold with none scores as before:
//   - venue: an open tavern location of tier >= TAV.venue.minTier (Wayhouse) is the preferred venue of date and founding
//     festivals (the highest tier, then renown, then id): the room score is its room's, and music adds its live
//     performers (+15 each), a stage in the room (+10) and the best known work's fame / 4. The festival opens with
//     the most famous work, which gains TAV.venue.openFame (works.js onFestival).
//   - Tavern Night: a player verb (tavNight { loc }), once a season per location; held the next day at NIGHT_HOUR with
//     every living, undrafted colonist and the location's guests. Quality: the festival formula with TAV.night.w;
//     renown + q / TAV.night.renownDiv; each participant takes the first date festival's tier thought. Not during a
//     live raid (then it is lost for the season). loc.night = the day it is (or was) held.

import { registerSystem, tickSystems } from '../core/bus.js';
import { TICKS_PER_HOUR, DAYS_PER_SEASON, DAYS_PER_YEAR, SEASONS, SEASON_NAMES, hourOf, dayOf, yearOf } from '../core/time.js';
import { raidLive } from '../core/state.js';
import { def, all } from './defs.js';
import { stage2 } from '../people/defs.js';
import { addThought } from '../people/mood.js';
import { emitIf } from '../people/peoplerec.js';
import { creedIdOf } from '../people/creed.js';
import { totals } from '../work/items.js';
import { roomsWithRole, roomInfo } from '../world/rooms.js';
import { addRenown, renownInstalled } from './renown.js';
import { INSTRUMENT_KINDS } from '../../data/items.js';
import { TAV } from '../../data/tavern.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { colById } from '../core/state.js';
import { addChron } from './chronicle.js';
import { worksOf, onFestival } from './works.js';
import { addRenown as addTavRenown } from './tavern.js';
import { cityMod } from '../city/citytype.js';
import { fairToday, storesGood } from '../world/seasons2.js';   // v0.9 SEA

export const FEST_V = 1;
// ---- v0.9.3 ship glue: guests at the harvest festivals (colony/guests.js binds festGuests; it checks GUESTS2) ----
export const HARVEST_FESTS = Object.freeze(['harvest_home', 'leaf_fall_fair']);
const GUEST_PERFORMERS = Object.freeze(['bard', 'world_bard', 'facet_singer', 'poet', 'dancer']);
let festGuests = null;
/** colony/guests.js binds fn(s, f, note) -> [staying guest visitors] (it notes the festival in each guest's deeds). */
export function bindFestGuests(fn) { festGuests = typeof fn === 'function' ? fn : null; }
export const FEST_HOUR = 12, FEST_LAST = 20;
export const FOOD_HEAD = 12, DRINK_HEAD = 3;
export const MUSIC_EACH = 15, MUSIC_Q = 1, MUSIC_HALL = 25;
export const ROOM_FULL = 130;
export const VENUE_ROLES = Object.freeze(['music', 'tavern', 'dining', 'temple']);
export const INPUTS = Object.freeze(['food', 'drink', 'music', 'room']);
export const HIST_CAP = 12;

// ---- the record --------------------------------------------------------------------------------------------------
/** Does this hold keep festivals? A realm hold at people Stage 2 (realm-less holds never do: the legacy-hash rule). */
export const festivalsOn = (s) => !!(s && s.realm && s.colony) && stage2();
export const festRec = (s) => (s && s.colony && s.colony.fest) || null;
export function ensureFest(s) {
  let r = s.colony.fest;
  if (!r || typeof r !== 'object') r = s.colony.fest = { v: FEST_V, last: [], held: 0, hist: [] };
  if (!Array.isArray(r.last)) r.last = [];
  if (!Array.isArray(r.hist)) r.hist = [];
  if (!Number.isInteger(r.held)) r.held = 0;
  return r;
}
/** The year festival `id` was last held, or -1. */
export function lastYear(s, id) {
  const r = festRec(s);
  if (!r) return -1;
  for (const e of r.last) if (e[0] === id) return e[1];
  return -1;
}
function setLast(r, id, year) {
  for (const e of r.last) if (e[0] === id) { e[1] = year; return; }
  r.last.push([id, year]);
  r.last.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

// ---- when ----------------------------------------------------------------------------------------------------------
const dayOfYear = (day) => ((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
/** The day of year of a { season, day } record (day 1-based), or -1. */
export const dateDay = (d) => (d && SEASONS.includes(d.season) ? SEASONS.indexOf(d.season) * DAYS_PER_SEASON + (d.day | 0) - 1 : -1);
/** The hold's founding day of year: the Annals' founding line, else day 0 (every hold starts on day 0). */
export function foundingDay(s) {
  for (const e of (s && s.chron) || []) if (e && e[1] === 'founded') return dayOfYear(dayOf(e[0]));
  return 0;
}
/** The day of year festival row `f` falls on (-1: none; a creed festival without its creed row). */
export function festivalDay(f, foundDay = 0) {
  if (!f) return -1;
  if (f.on === 'date') return dateDay(f.day);
  if (f.on === 'founding') return dayOfYear(foundDay | 0);
  if (f.on === 'creed') { const c = def('creed', f.creed); return c ? dateDay(c.day) : -1; }
  return -1;
}
/** Does festival row `f` fall on the day of `tick`? Founding day waits for its first anniversary. */
export function festivalToday(f, tick, foundDay = 0) {
  const d = festivalDay(f, foundDay), day = dayOf(tick);
  if (d < 0 || dayOfYear(day) !== d) return false;
  return !(f.on === 'founding' && day < DAYS_PER_YEAR);
}
/** The day of year as words ("Thaw, day 3"). */
export function dayText(doy) {
  if (doy < 0) return '';
  return `${SEASON_NAMES[Math.floor(doy / DAYS_PER_SEASON)]}, day ${(doy % DAYS_PER_SEASON) + 1}`;
}

// ---- quality -------------------------------------------------------------------------------------------------------
const clamp100 = (v) => (v < 0 ? 0 : v > 100 ? 100 : Math.floor(v));
let kindCache = null, kindRows = null;
/** Item kinds by festival use: { meals: [[k, pts]], preserved: [k], drink: [k] } (rebuilt when item rows change). */
function kinds() {
  const rows = all('item');
  if (kindCache && kindRows === rows) return kindCache;
  const meals = [], preserved = [], drink = [];
  for (const d of rows) {
    const f = d.food;
    if (!f) continue;
    if (d.cat === 'meals') meals.push([d.id, 2 + Math.max(0, f.joy | 0)]);
    else if (d.cat === 'preserved') preserved.push(d.id);
    else if (d.cat === 'drink' && f.kind === 'drink') drink.push(d.id);
  }
  kindCache = { meals, preserved, drink }; kindRows = rows;
  return kindCache;
}
/** Instruments in stock (not forbidden): [count, quality points] (quality below 0 counts 0). */
function instruments(s) {
  let n = 0, q = 0;
  const idx = s.rt && s.rt.idx && s.rt.idx.items;
  for (const k of INSTRUMENT_KINDS) {
    const a = idx && idx[k];
    if (!a) continue;
    for (let j = 0; j < a.length; j++) {
      const it = s.items[a[j]];
      if (!it || it.f) continue;
      n += it.n | 0; q += Math.max(0, it.q | 0) * (it.n | 0);
    }
  }
  return [n, q];
}
/** The raw festival inputs of a hold: { heads, foodPts, drink, instr, instrQ, hall, imp } (read-only). */
export function rawInputs(s, heads) {
  const K = kinds();
  let foodPts = 0, drink = 0;
  for (const [k, p] of K.meals) foodPts += totals(s, k) * p;
  for (const k of K.preserved) foodPts += totals(s, k);
  for (const k of K.drink) drink += totals(s, k);
  const [instr, instrQ] = instruments(s);
  let hall = false, imp = 0;
  if (s.rt && s.rt.rooms) {
    for (const role of VENUE_ROLES) for (const id of roomsWithRole(s, role)) {
      if (role === 'music') hall = true;
      const info = roomInfo(s, id);
      if (info && info.imp > imp) imp = info.imp;
    }
  }
  const out = { heads: Math.max(1, heads | 0), foodPts, drink, instr, instrQ, hall, imp };
  const v = venueOf(s);
  if (v) { out.imp = v.imp; out.venueMusic = v.music; out.venue = v.loc.id; }
  return out;
}

// ---- the tavern venue (T.4) ----------------------------------------------------------------------------------------
const tavLocs = (s) => (s && s.colony && s.colony.tav && Array.isArray(s.colony.tav.locs) ? s.colony.tav.locs : []);
const live = (s, id) => { const c = colById(s, id); return !!c && !c.hp.dead && !c.gone; };
/** The most famous work (fame, then the lower id), or null. */
export function bestWork(s) {
  let b = null;
  for (const w of worksOf(s)) if (!b || (w.fame | 0) > (b.fame | 0)) b = w;
  return b;
}
/** The tavern location that hosts festivals now, with its room score and music: { loc, imp, music } or null. */
export function venueOf(s) {
  let best = null;
  for (const l of tavLocs(s)) {
    if (l.closed || (l.tier | 0) < TAV.venue.minTier) continue;
    if (!best || (l.tier | 0) > (best.tier | 0) || ((l.tier | 0) === (best.tier | 0) && (l.renown | 0) > (best.renown | 0))) best = l;
  }
  if (!best || !s.rt || !s.rt.room) return null;
  const r = s.rt.room[best.at] | 0, info = r ? roomInfo(s, r) : null;
  if (!info) return null;
  const stage = info.contents.some((id) => { const b = s.bld[id]; return b && b.st === 'done' && b.def === 'stage'; });
  const w = bestWork(s), perf = best.perf.filter((id) => live(s, id)).length;
  return { loc: best, imp: info.imp, music: perf * TAV.venue.perPerformer + (stage ? TAV.venue.stage : 0) + (w ? Math.floor((w.fame | 0) / TAV.venue.fameDiv) : 0) };
}
/** Input scores (each 0-100, each non-decreasing in its raw input) from rawInputs. Pure. */
export function scores(raw) {
  const h = Math.max(1, raw.heads | 0);
  return {
    food: clamp100((raw.foodPts * 100) / (FOOD_HEAD * h)),
    drink: clamp100((raw.drink * 100) / (DRINK_HEAD * h)),
    music: clamp100(raw.instr * MUSIC_EACH + raw.instrQ * MUSIC_Q + (raw.hall ? MUSIC_HALL : 0) + (raw.venueMusic | 0)),
    room: clamp100((raw.imp * 100) / ROOM_FULL),
  };
}
/** A festival's quality (0-100) from input scores: the weighted sum, rounded down. Pure and monotone. */
export function festivalQuality(f, sc) {
  const w = (f && f.weights) || {};
  let v = 0;
  for (const k of INPUTS) v += (w[k] | 0) * clamp100(sc[k] | 0);
  return clamp100(v / 100);
}
/** C5.3b (6.2): a Shrinehold's festivals are better: quality x (100 + cityMod festivalPct) / 100, at most 100 (no type: q). */
export function cityQuality(s, q) {
  const m = cityMod(s, 'festivalPct');
  return m ? clamp100(Math.floor((q * (100 + m)) / 100)) : q;
}
/** The tier thought id of quality q for row f (the highest `min` reached), or null. */
export function tierThought(f, q) {
  let th = null;
  for (const t of (f && f.thoughts) || []) if (q >= t.min) th = t.thought;
  return th;
}
/** The renown domain whose measures list `measure` (js/data/renown.js), or null. */
export function measureDomain(measure) {
  for (const r of all('renown')) if ((r.measures || []).includes(measure)) return r.id;
  return null;
}

// ---- holding one -------------------------------------------------------------------------------------------------
/** The living participants of festival row f. */
export function participants(s, f) {
  const live = s.col.filter((c) => !c.hp.dead);
  return f.on === 'creed' ? live.filter((c) => creedIdOf(s, c.id) === f.creed) : live;
}
/**
 * Hold festival row f now (no checks of day or year beyond the record): quality from the hold, thoughts to the
 * participants, renown, the record. Returns { id, q, n, thought, renown } or null when no one takes part.
 */
export function holdFestival(s, f) {
  const who = participants(s, f);
  if (!who.length) return null;
  // v0.9.3 ship glue: staying guests (GUESTS2) join the harvest festivals: they eat at it (heads), and each performer
  // among them adds TAV.venue.perPerformer to the music
  const gs = festGuests && HARVEST_FESTS.includes(f.id) ? festGuests(s, f, true) : [];
  const raw = rawInputs(s, who.length + gs.length);
  if (gs.length) { const perf = gs.filter((v) => GUEST_PERFORMERS.includes(v.kind)).length; if (perf) raw.venueMusic = (raw.venueMusic | 0) + perf * TAV.venue.perPerformer; }
  const sc = scores(raw), q = cityQuality(s, festivalQuality(f, sc)), th = tierThought(f, q);
  let opened = null;
  if (raw.venue !== undefined && f.on !== 'creed') { const w = bestWork(s); if (w) { onFestival(s, w.id); opened = w.id; } }
  if (th) for (const c of who) addThought(s, c, th);
  if (f.on === 'founding') for (const c of who) addThought(s, c, 'our_history');   // v0.12.3: the founders' names are read
  let pts = 0;
  if (f.renown && renownInstalled()) {
    const dom = measureDomain(f.renown.measure);
    pts = Math.floor((f.renown.pts * q) / 100);
    if (dom && pts > 0) addRenown(s, dom, pts); else pts = 0;
  }
  const r = ensureFest(s);
  setLast(r, f.id, yearOf(s.tick));
  r.held++;
  r.hist.push([s.tick, f.id, q, who.length]);
  while (r.hist.length > HIST_CAP) r.hist.shift();
  emitIf(s, 'festival', { fest: f.id, q, n: who.length });
  const res = { id: f.id, q, n: who.length, thought: th, renown: pts, scores: sc };
  if (gs.length) res.guests = gs.length;
  if (raw.venue !== undefined) { res.venue = raw.venue; res.work = opened; }
  return res;
}

// ---- the tick system -----------------------------------------------------------------------------------------------
/** Tick system (slot 'colony'): on the hour from FEST_HOUR to FEST_LAST, hold each festival due today, once a year. */
export function festivalSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  const hr = hourOf(s.tick);
  if (hr === NIGHT_HOUR && tavLocs(s).length) nightsDue(s);
  if (hr < FEST_HOUR || hr > FEST_LAST || !festivalsOn(s)) return;
  const rows = all('festival');
  if (!rows.length || raidLive(s)) return;
  const year = yearOf(s.tick);
  let found = -1;
  for (const f of rows) {
    if (f.on === 'founding' && found < 0) found = foundingDay(s);
    if (!festivalToday(f, s.tick, found < 0 ? 0 : found) || lastYear(s, f.id) >= year) continue;
    holdFestival(s, f);
  }
  seasonFair(s, year);
}
/**
 * v0.9 SEA: the Leaf-Fall Fair (js/data/seasons2.js FAIR, not a registry row) on its Ashfall day while SEASONS2 is on,
 * once a year, only when the stores' food score reaches SEA2.fair.minFood (else it waits for the next hour of the day,
 * so food cooked by evening still counts). Returns the holdFestival result or null.
 */
export function seasonFair(s, year = yearOf(s.tick)) {
  const f = fairToday(s);
  if (!f || lastYear(s, f.id) >= year) return null;
  const who = participants(s, f);
  if (!who.length || !storesGood(scores(rawInputs(s, who.length)).food)) return null;
  return holdFestival(s, f);
}
/** Register the festival system (idempotent). installColony calls it with the Z2 systems (request to K's index). */
export function installFestivals() {
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'festivals')) registerSystem('colony', 'festivals', festivalSystem, 148);
  if ('tavNight' in COMMANDS) registerApplier('tavNight', tavNightCmd);
}

// ---- Tavern Night (T.4) --------------------------------------------------------------------------------------------
export const NIGHT_HOUR = 19;
const seasonOfDay = (d) => Math.floor(d / DAYS_PER_SEASON);
/** Why location `locId` cannot call a Tavern Night now (a word), or null. */
export function nightWhy(s, locId) {
  const l = tavLocs(s).find((x) => x.id === locId);
  if (!l) return 'loc';
  if (l.closed) return 'closed';
  if ((l.night | 0) >= 0 && l.night !== -1 && seasonOfDay(l.night) === seasonOfDay(dayOf(s.tick) + 1)) return 'season';
  return null;
}
/** Call a Tavern Night at location `locId` (held the next evening). True when called. */
export function callNight(s, locId) {
  if (nightWhy(s, locId)) return false;
  tavLocs(s).find((x) => x.id === locId).night = dayOf(s.tick) + 1;
  return true;
}
export const tavNightCmd = (s, c) => (callNight(s, c.loc) ? { ok: true } : { ok: false, reason: nightWhy(s, c.loc) || 'loc' });
/** The Tavern Night row: the festival formula with TAV.night.w, and the first date festival's thoughts. */
function nightRow() {
  const d = all('festival').find((f) => f.on === 'date' && Array.isArray(f.thoughts));
  return { id: 'tavern_night', weights: TAV.night.w, thoughts: d ? d.thoughts : [{ min: 0, thought: 'tav_merry' }] };
}
/** Hold a Tavern Night at `loc` now. Returns { q, n, renown } or null (nobody came). */
export function holdNight(s, loc) {
  const who = s.col.filter((c) => c && !c.hp.dead && !c.gone && !c.drafted);
  const guests = ((s.colony && s.colony.visitors) || []).filter((v) => v.loc === loc.id).length;
  if (!who.length) return null;
  const f = nightRow(), raw = rawInputs(s, who.length + guests), r = s.rt.room[loc.at] | 0, info = r ? roomInfo(s, r) : null;
  if (info) raw.imp = info.imp;
  const sc = scores(raw), q = cityQuality(s, festivalQuality(f, sc)), th = tierThought(f, q);
  if (th) for (const c of who) addThought(s, c, th);
  const gain = Math.floor(q / TAV.night.renownDiv);
  addTavRenown(loc, gain);
  const t = s.colony.tav;
  if (Array.isArray(t.stat)) t.stat[3] = (t.stat[3] | 0) + 1;
  addChron(s, 'tavern', 'tav_chron_night', { tavern: loc.name });
  return { q, n: who.length + guests, renown: gain, scores: sc };
}
function nightsDue(s) {
  const day = dayOf(s.tick);
  for (const l of tavLocs(s)) if (l.night === day && !l.closed && !raidLive(s)) holdNight(s, l);
}

// ---- the view (render-side, read-only) ------------------------------------------------------------------------------
/**
 * Festivals for a Hold sheet tab: { on, held, rows: [{ id, name, text, day, dayText, inDays, creed, lastQ, lastYear }] }
 * sorted by days until the next one. lastQ: the quality the last time it was held (null: never).
 */
export function festivalsView(s) {
  const r = festRec(s), found = foundingDay(s), today = s ? dayOf(s.tick) : 0, doyNow = dayOfYear(today);
  const out = [];
  for (const f of all('festival')) {
    const d = festivalDay(f, found);
    if (d < 0) continue;
    let inDays = (d - doyNow + DAYS_PER_YEAR) % DAYS_PER_YEAR;
    if (f.on === 'founding' && today + inDays < DAYS_PER_YEAR) inDays += DAYS_PER_YEAR;
    let lastQ = null;
    if (r) for (const h of r.hist) if (h[1] === f.id) lastQ = h[2];
    const c = f.creed ? def('creed', f.creed) : null;
    out.push({ id: f.id, name: f.name, text: f.text, day: d, dayText: dayText(d), inDays, creed: c ? c.name : null, lastQ, lastYear: lastYear(s, f.id) });
  }
  out.sort((a, b) => a.inDays - b.inDays || a.day - b.day);
  return { on: festivalsOn(s), held: r ? r.held : 0, rows: out };
}
