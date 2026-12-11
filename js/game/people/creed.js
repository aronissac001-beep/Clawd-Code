// Creeds (EMBERCROWN-WORLD.md 5 row 16; step W6.4a; owner F). Data: js/data/creeds.js (G).
//
// Who keeps which creed. Each colonist of a realm hold keeps one creed or none. On first sight (hourly) a colonist
// takes a home creed at HOME_PCT (70 %): their people's creed (the row listing their ancestry) or their liege's
// (the row listing the liege civ's kind); with both, a hash picks one. Otherwise they take one of the other creeds.
// The draw is seeded: hash3(colId, s.seed, SALT_PICK), never s.rng, so no other draw moves. A child takes a
// parent's creed. The liege's creed is fixed in the record the first time it is read (rec.liege), so a later load
// that has or lacks the realm record cannot change it; while the hold has a liege but its record is not loaded yet,
// the pick waits up to the end of the first game day.
//
// What the faithful feel (the creed rows' tenets): ACTS names every act. Condition acts are checked every game hour
// for each of the faithful and refresh a timed thought while they hold (a fire burns, rain, guests in the hold,
// the dead unburied, ...). Event acts come from sim hooks: B's onMined (dig: the miner) and onCaveIn, BUS.designated
// (fell: a Chop designation cleared with no tree left), and K's ledger tap of this tick's events (harvested: the
// grower; fuelOut of a fire; emberTouched). A built shrine (the creed's altar, W6.3) gives its faithful
// "A shrine of my creed". On the creed's day at RITE_HOUR the faithful keep the rite: "Kept the yearly rite" with a
// built shrine, else "A rite with no altar".
//
// Mixed creeds: conversion talks, once a day at TALK_HOUR while the living hold keeps two or more creeds (or a creed
// and none). The hold earns one credit per living colonist per day (capped at CREDIT_CAP); a talk costs TALK_COST
// (20), so talks never pass 1 per 20 colonist-days (the W6.4a oracle). A talk happens at TALK_PCT (hashed): a
// speaker of one creed and a listener of another (adults, hashed picks). The listener converts at
// convertPct (25 % + opinion / 5, +20 with no creed, 5-60): "Took up a new creed" and "Won someone to my creed";
// else both take "A quarrel over creeds" and their opinion falls QUARREL_OP.
//
// Saved: s.colony.creed (plain JSON on the colony record, so colonyToPlain saves it and the state hash covers it),
// created on the first hour of a realm hold at people Stage 2. Realm-less holds never get one and nothing here runs
// for them (the legacy-hash rule, 12.1):
//   { v: 1, liege: creedId | null | undefined (not read yet), of: [[colId, creedId | null]] by colId,
//     credit, talks, conv, last (tick of the last talk, -1 none) }
// Hooks: installCreeds() registers the system and the hooks (idempotent; code registries, never state).

import { isBurning } from '../world/fuel.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { TICKS_PER_HOUR, hourOf, dayOf, seasonOf, dayOfSeason, SEASONS, SEASON_NAMES } from '../core/time.js';
import { D, zS, DESIG } from '../core/grid.js';
import { raidLive } from '../core/state.js';
import { def, all, stage2 } from './defs.js';
import { addThought, hasThought } from './mood.js';
import { peopleRec, findKey, getKey, putKey, hash3, emitIf } from './peoplerec.js';
import { opinion, addOpinion } from './social.js';
import { isChild, parentsOf } from './family.js';
import { onMined } from '../world/terrain.js';
import { onCaveIn } from '../world/support.js';
import { isTreeCode } from '../world/defs.js';
import { raining, weatherKind } from '../world/weather.js';
import { onTap } from '../colony/ledger.js';
import { realmRec, liegeCiv } from '../colony/factions.js';

export const CREED_V = 1;
export const HOME_PCT = 70, RITE_HOUR = 18, TALK_HOUR = 14;
export const TALK_COST = 20, CREDIT_CAP = 40, TALK_PCT = 60, QUARREL_OP = -6;
/** Levels below the surface that count as the deep (the Grey Path's 'deep'). */
export const DEEP_LEVELS = 4;
const SALT_PICK = 0xc4eed, SALT_TALK = 0x7a1c, SALT_SIDE = 0x51de;

// ---- the record ------------------------------------------------------------------------------------------------
/** Does this hold keep creeds? A realm hold at people Stage 2 (realm-less holds never do: the legacy-hash rule). */
export const creedsOn = (s) => !!(s && s.realm && s.colony) && stage2();
export const creedRec = (s) => (s && s.colony && s.colony.creed) || null;
export function ensureCreeds(s) {
  let r = s.colony.creed;
  if (!r || typeof r !== 'object') r = s.colony.creed = { v: CREED_V, of: [], credit: 0, talks: 0, conv: 0, last: -1 };
  if (!Array.isArray(r.of)) r.of = [];
  for (const k of ['credit', 'talks', 'conv']) if (!Number.isInteger(r[k])) r[k] = 0;
  if (!Number.isInteger(r.last)) r.last = -1;
  return r;
}
/** The creed id colonist `colId` keeps (null: none, or not chosen yet). */
export function creedIdOf(s, colId) { const r = creedRec(s), e = r ? getKey(r.of, colId) : null; return e ? e[1] : null; }
/** The creed row colonist `col` keeps, or null. */
export const creedOf = (s, col) => (col ? def('creed', creedIdOf(s, col.id)) : null);

// ---- the pick (70 % home) ----------------------------------------------------------------------------------------
/** The creed row of a people (ancestry id), or null. */
export const peopleCreed = (anc) => all('creed').find((c) => (c.peoples || []).includes(anc)) || null;
/** The creed row of a civ kind id, or null. */
export const civCreed = (kind) => all('creed').find((c) => (c.civs || []).includes(kind)) || null;
/** The liege's creed id: null with no liege; undefined while the liege's record is not loaded (wait). */
export function liegeCreedNow(s) {
  const L = liegeCiv(s);
  if (L === null) return null;
  const R = realmRec(s);
  if (!R) return undefined;
  const c = R.tables.civs[L], k = c ? civCreed(c.kind) : null;
  return k ? k.id : null;
}
/** The home creeds of colonist `col` (people's first, then the liege's; unique ids). */
export function homeCreeds(col, liege) {
  const out = [], p = peopleCreed(col.anc);
  if (p) out.push(p.id);
  if (liege && !out.includes(liege) && def('creed', liege)) out.push(liege);
  return out;
}
/**
 * The seeded pick (pure): a home creed at HOME_PCT, else another creed. h = hash3(colId, seed, SALT_PICK).
 * Returns { id, home } (id null only when there are no creeds at all).
 */
export function pickCreed(col, seed, liege) {
  const rows = all('creed');
  if (!rows.length) return { id: null, home: false };
  const h = hash3(col.id, seed | 0, SALT_PICK), home = homeCreeds(col, liege);
  if (home.length && h % 100 < HOME_PCT) return { id: home[(h >>> 8) % home.length], home: true };
  const other = rows.filter((c) => !home.includes(c.id));
  if (!other.length) return { id: home[0], home: true };
  return { id: other[(h >>> 16) % other.length].id, home: false };
}
/** Give every living colonist without an entry their creed (hourly). */
function assign(s, rec) {
  const missing = s.col.filter((c) => !c.hp.dead && findKey(rec.of, c.id) < 0);
  if (!missing.length) return;
  if (rec.liege === undefined) {
    const l = liegeCreedNow(s);
    if (l === undefined && dayOf(s.tick) < 1) return;   // the record is not loaded yet: wait (first day only)
    rec.liege = l === undefined ? null : l;
  }
  for (const c of missing) {
    let id;
    const par = isChild(c) ? parentsOf(s, c.id).map((p) => creedIdOf(s, p)).find((x) => x) : null;
    id = par || pickCreed(c, s.seed, rec.liege).id;
    putKey(rec.of, [c.id, id]);
  }
}
/** Drop the entries of colonists no longer on the roll (daily). */
function prune(s, rec) {
  const ids = new Set(s.col.map((c) => c.id));
  rec.of = rec.of.filter((e) => ids.has(e[0]));
}

const FIRES = Object.freeze(['hearth', 'campfire', 'hearthfire']);
/** Does any fire burn in the hold (a Great fire, a campfire or a fireplace, lit)? */
const litFire = (s) => s.bld.some((b) => !!b && b.st === 'done' && FIRES.includes(b.def) && isBurning(s, b));
// ---- acts ------------------------------------------------------------------------------------------------------
const graveCount = (s) => { let n = 0; for (const g of peopleRec(s).graves || []) n += (g[1] || []).length; return n; };
/** Condition acts: checked hourly for each of the faithful. */
const COND = Object.freeze({
  hearth_lit: (s) => litFire(s),   // v0.6.2: a fire the hold keeps (no Hearth)
  graves: (s) => graveCount(s) > 0,
  unburied: (s) => (peopleRec(s).corpses || []).length > 0,
  rain: (s) => raining(s),
  drought: (s) => weatherKind(s) === 'drought',
  deep: (s, col) => D > 1 && zS - (col.z | 0) >= DEEP_LEVELS,
  guests: (s) => Array.isArray(s.colony.visitors) && s.colony.visitors.length > 0,
  raid: (s) => raidLive(s),
});
/** Event acts: fired by the sim hooks (installCreeds). */
export const EVENT_ACTS = Object.freeze(['dig', 'cave_in', 'fell', 'harvest', 'flame_out', 'ember']);
/** Every act a creed tenet may name. */
export const ACTS = Object.freeze([...Object.keys(COND), ...EVENT_ACTS]);

let tenetCache = null, cacheRows = null;
/** act -> [[creedId, thoughtId]] (rebuilt when the registry's rows change). */
function tenetsByAct() {
  const rows = all('creed');
  if (tenetCache && cacheRows === rows) return tenetCache;
  const m = new Map();
  for (const c of rows) for (const t of c.tenets) { if (!m.has(t.act)) m.set(t.act, []); m.get(t.act).push([c.id, t.thought]); }
  tenetCache = m; cacheRows = rows;
  return m;
}
/**
 * An act happened: the faithful of every creed with a tenet on it take its thought. With actorId only that
 * colonist reacts (dig, harvest). Returns how many took a thought. No-op on holds without creeds.
 */
export function creedAct(s, act, actorId = null) {
  const rec = creedsOn(s) ? creedRec(s) : null;
  if (!rec) return 0;
  const list = tenetsByAct().get(act);
  if (!list) return 0;
  let n = 0;
  for (const c of s.col) {
    if (c.hp.dead || (actorId !== null && c.id !== actorId)) continue;
    const mine = creedIdOf(s, c.id);
    if (!mine) continue;
    for (const [k, th] of list) if (k === mine && addThought(s, c, th)) n++;
  }
  return n;
}
/** Creed ids whose shrine (altar) stands built in the hold. */
export function shrinesBuilt(s) {
  const want = new Map(all('creed').map((c) => [c.shrine, c.id])), out = new Set();
  for (const b of s.bld) if (b && b.st === 'done' && want.has(b.def)) out.add(want.get(b.def));
  return out;
}

// ---- the rite and the talks --------------------------------------------------------------------------------------
/** Is today the creed's day? */
export const riteToday = (c, tick) => SEASONS[seasonOf(tick)] === c.day.season && dayOfSeason(tick) + 1 === c.day.day;
function rites(s, shrines) {
  for (const c of all('creed')) {
    if (!riteToday(c, s.tick)) continue;
    const kept = shrines.has(c.id);
    let n = 0;
    for (const col of s.col) if (!col.hp.dead && creedIdOf(s, col.id) === c.id) { addThought(s, col, kept ? 'creed_rite' : 'creed_rite_unkept'); n++; }
    if (n) emitIf(s, 'rite', { creed: c.id, n, kept });
  }
}
/** The listener's chance (percent) to take the speaker's creed. */
export function convertPct(s, a, b) {
  const p = 25 + Math.trunc(opinion(s, a.id, b.id) / 5) + (creedIdOf(s, b.id) ? 0 : 20);
  return p < 5 ? 5 : p > 60 ? 60 : p;
}
/** Once a day: earn credit, and maybe hold one conversion talk. Returns the talk { a, b, converted } or null. */
export function talks(s, rec) {
  const living = s.col.filter((c) => !c.hp.dead);
  rec.credit = Math.min(CREDIT_CAP, rec.credit + living.length);
  const adults = living.filter((c) => !isChild(c));
  const kinds = new Set(adults.map((c) => creedIdOf(s, c.id)));
  if (kinds.size < 2 || rec.credit < TALK_COST) return null;
  if (hash3(dayOf(s.tick), s.seed | 0, SALT_TALK) % 100 >= TALK_PCT) return null;
  const speakers = adults.filter((c) => creedIdOf(s, c.id));
  if (!speakers.length) return null;
  const a = speakers[hash3(dayOf(s.tick), s.seed | 0, SALT_SIDE) % speakers.length], ka = creedIdOf(s, a.id);
  const ears = adults.filter((c) => creedIdOf(s, c.id) !== ka);
  if (!ears.length) return null;
  const b = ears[hash3(a.id, dayOf(s.tick), SALT_SIDE) % ears.length];
  rec.credit -= TALK_COST; rec.talks++; rec.last = s.tick;
  const converted = hash3(a.id, b.id, s.tick ^ SALT_TALK) % 100 < convertPct(s, a, b);
  if (converted) {
    putKey(rec.of, [b.id, ka]); rec.conv++;
    addThought(s, b, 'creed_converted'); addThought(s, a, 'creed_won_over');
  } else {
    addOpinion(s, a.id, b.id, QUARREL_OP);
    addThought(s, a, 'creed_quarrel'); addThought(s, b, 'creed_quarrel');
  }
  emitIf(s, 'creedTalk', { a: a.id, b: b.id, creed: ka, converted });
  return { a: a.id, b: b.id, converted };
}

// ---- the tick system -----------------------------------------------------------------------------------------------
/** Tick system (slot 'social'): hourly picks, condition tenets and shrines; the rite and the talks once a day. */
export function creedSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0 || !creedsOn(s) || !all('creed').length) return;
  const rec = ensureCreeds(s);
  assign(s, rec);
  const shrines = shrinesBuilt(s), by = tenetsByAct();
  const conds = [];
  for (const act of Object.keys(COND)) { const l = by.get(act); if (l) conds.push([COND[act], l]); }
  const memo = new Map();   // hold-wide conditions once per hour
  for (const col of s.col) {
    if (col.hp.dead) continue;
    const mine = creedIdOf(s, col.id);
    if (!mine) continue;
    for (const [fn, l] of conds) for (const [k, th] of l) {
      if (k !== mine) continue;
      const hold = fn.length < 2;
      let v = hold ? memo.get(fn) : undefined;
      if (v === undefined) { v = !!fn(s, col); if (hold) memo.set(fn, v); }
      if (v) addThought(s, col, th);
    }
    if (shrines.has(mine)) addThought(s, col, 'creed_shrine');
  }
  const hr = hourOf(s.tick);
  if (hr === RITE_HOUR) rites(s, shrines);
  if (hr === TALK_HOUR) { talks(s, rec); prune(s, rec); }
}

// ---- hooks ---------------------------------------------------------------------------------------------------------
let installed = false;
function onTapEvent(s, e) {
  if (!e || !creedsOn(s) || !creedRec(s)) return;
  const d = e.data || {};
  if (e.name === 'harvested' && Number.isInteger(d.colId)) creedAct(s, 'harvest', d.colId);
  else if (e.name === 'fuelOut' && FIRES.includes(d.def)) creedAct(s, 'flame_out');
  else if (e.name === 'emberTouched') creedAct(s, 'ember');
}
function onDesig(s, i, before, after) {
  if (!(before & DESIG.CHOP) || (after & DESIG.CHOP) || !creedRec(s)) return;
  if (!isTreeCode(s.L.plant[i])) creedAct(s, 'fell');
}
/** Register the creed system and its hooks (idempotent). installPeople calls it with social (request to F). */
export function installCreeds() {
  if (!tickSystems().some((x) => x.slot === 'social' && x.name === 'creeds')) registerSystem('social', 'creeds', creedSystem, 40);
  if (installed) return;
  installed = true;
  onMined((s, i, colId) => { if (creedRec(s) && Number.isInteger(colId)) creedAct(s, 'dig', colId); });
  onCaveIn((s, done) => { if (creedRec(s) && done && (done.length === undefined || done.length > 0)) creedAct(s, 'cave_in'); });
  if (!BUS.designated.includes(onDesig)) BUS.designated.push(onDesig);
  onTap(onTapEvent);
}

// ---- the view (the Hold sheet's Creeds tab; render-side, read-only) ------------------------------------------------
/** The creed's day as words ("Deepcold, day 2"). */
export const creedDayText = (c) => `${SEASON_NAMES[SEASONS.indexOf(c.day.season)] || c.day.season}, day ${c.day.day}`;
/**
 * The Creeds tab: { on, liege, talks, conv, none, rows: [{ id, name, text, faithful: [names], shrine, shrineName,
 * rite, day, liege, tenets: [{ text, label, value }] }] } (rows with faithful first, then by data order).
 */
export function creedsView(s) {
  const rec = creedRec(s);
  const rows = all('creed'), shrines = s && s.bld ? shrinesBuilt(s) : new Set();
  const living = s && s.col ? s.col.filter((c) => !c.hp.dead) : [];
  const out = rows.map((c, k) => {
    const sd = def('structure', c.shrine);
    return { id: c.id, name: c.name, text: c.text, k,
      faithful: living.filter((col) => creedIdOf(s, col.id) === c.id).map((col) => col.name),
      shrine: shrines.has(c.id), shrineName: (sd && sd.name) || c.shrine, rite: c.rite, day: creedDayText(c), liege: !!rec && rec.liege === c.id,
      tenets: c.tenets.map((t) => { const d = def('thought', t.thought) || {}; return { text: t.text || d.label || t.act, label: d.label || t.thought, value: d.value | 0 }; }) };
  });
  out.sort((x, y) => (y.faithful.length > 0) - (x.faithful.length > 0) || x.k - y.k);
  return { on: !!rec, liege: rec ? rec.liege || null : null, talks: rec ? rec.talks : 0, conv: rec ? rec.conv : 0,
    none: rec ? living.filter((c) => !creedIdOf(s, c.id)).length : 0, rows: out };
}
