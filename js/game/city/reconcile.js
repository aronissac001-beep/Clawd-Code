// Reconcile: a district comes back to life (EMBERCROWN-CITY.md 4.4 step 3, 4.6; step C7.3). Owner M.
//
// While a district was abstract only its ledger moved (abstract.js). When it becomes the live district again,
// reconcile(rec, s) brings its full state `s` (just loaded) up to the record:
//   - the clock: s.tick becomes the city tick (switching takes no game time, 4.2 "One clock");
//   - the shared fields come from the record: s.st.know, s.st.civ, s.rng.story, s.colony.polity (4.2 sync rule);
//   - people in transit to this district (rec.people) arrive at the road edge; the district's counted people
//     (d.pop, moved by the growth step) are met by generated colonists of its peoples (ids from rec.next.col) or by
//     the newest people leaving (4.6: the abstract step never takes a district below its named people, so this
//     only happens when a later step's raid outcome says so);
//   - stock deltas become stacks spawned in its stockpiles, or are removed oldest-first, so that the counted stock
//     equals the record's d.stock exactly (the ledger invariant); what finds no stockpile room is put down loose by
//     the road edge and reported (`loose`);
//   - needs and moods advance by a closed-form decay toward a resting level, clamped: halfway per day away.
//
// Determinism: the only draws are generateColonist's (s.rng main/names of this district), inside the goDistrict
// command, so the same commands give the same city hash. Everything else walks sorted kinds and ascending ids.

import { W, H, N, idx } from '../core/grid.js';
import { FIX, fromPlain } from '../core/schema.js';
import { dayOf } from '../core/time.js';
import { NEED_MAX } from '../people/needs.js';
import { MOOD_MAX } from '../people/mood.js';
import { generateColonist, spawnColonist } from '../people/colonists.js';
import { forget } from '../people/social.js';
import { leaveSquad } from '../people/draft.js';
import { endJob } from '../work/reserve.js';
import { END } from '../work/jobs.js';
import { bldById } from '../core/state.js';
import { forEachItem, inStockpile, stackTile, capAt, stacksOn, countOn, stackLimit, take, makeBundle, putAt, rebuildStock } from '../work/items.js';
import { districtOf, hourOf, ledgerLine } from './record.js';

export const NEED_REST = 60 * FIX;   // the level needs drift to while a district is abstract
export const MAX_HALVINGS = 16;

const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;
const clone = (v) => (v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)));

/** Copy the shared fields from the record into a district state (skips fields the record does not hold yet). */
export function syncFromRecord(rec, s) {
  const t = rec.threat || {};
  if (t.know) s.st.know = clone(t.know);
  if (t.civ) s.st.civ = clone(t.civ);
  if (Number.isInteger(rec.rngStory)) s.rng.story = rec.rngStory >>> 0;
  if (rec.polity) s.colony.polity = clone(rec.polity);
  if (rec.next && rec.next.col > (s.next.col | 0)) s.next.col = rec.next.col;
}
/** Copy the live district's shared fields into the record. */
export function syncToRecord(rec, s) {
  rec.threat = { know: clone(s.st.know || null), civ: clone(s.st.civ || null) };
  rec.rngStory = s.rng.story >>> 0;
  rec.polity = clone(s.colony.polity || null);
  rec.next.col = Math.max(rec.next.col | 0, s.next.col | 0);
}

/** Where arrivals come in: by the Hearth (C7.4's depot takes over when it exists), else the middle of the surface. */
let edgeHook = null;
export function setArrivalTile(fn) { edgeHook = typeof fn === 'function' ? fn : null; }
export function arrivalTile(s) {
  const e = edgeHook ? edgeHook(s) : null;
  if (e) return e;
  const h = s.colony.hearth, hb = h && h.id !== null ? bldById(s, h.id) : null;
  return hb ? [Math.min(W - 1, hb.x + 1), Math.min(H - 1, hb.y + 3), hb.z | 0] : [W >> 1, H >> 1, (s.zS | 0)];
}

// ---- Stock --------------------------------------------------------------------------------------
/** Stockpile tiles that can hold stacks, ascending. */
function storeTiles(s) {
  const out = [], zl = s.L.zone, occ = s.rt.occ;
  for (let i = 0; i < N; i++) if ((zl[i] || occ[i] >= 0) && inStockpile(s, i) && capAt(s, i) > 0) out.push(i);
  return out;
}
/** The material a new stack of kind k takes: the one most units of k have now (ties: name), else null. */
function matOf(s, k) {
  const by = new Map();
  forEachItem(s, (it) => { if (it.k === k) by.set(it.m, (by.get(it.m) || 0) + it.n); });
  let best = null, bn = 0;
  for (const [m, n] of [...by].sort((a, b) => String(a[0]).localeCompare(String(b[0])))) if (n > bn) { best = m; bn = n; }
  return best;
}
/** Units of (k, m, q 0) tile i takes without spilling. */
function roomAt(s, i, k, m) {
  const lim = stackLimit(k);
  let room = Math.max(0, capAt(s, i) - countOn(s, i)) * lim;
  for (const id of stacksOn(s, i)) { const it = s.items[id]; if (it && it.k === k && it.m === m && it.q === 0 && !it.f && !it.name) room += Math.max(0, lim - it.n); }
  return room;
}
function addStock(s, tiles, k, n) {
  const m = matOf(s, k);
  let left = n;
  for (const i of tiles) {
    if (left <= 0) break;
    const r = Math.min(left, roomAt(s, i, k, m));
    if (r <= 0) continue;
    const b = makeBundle(k, m, 0, r);
    putAt(s, b, i);
    left -= r - b.n;
  }
  if (left > 0) { const [x, y, z] = arrivalTile(s); const b = makeBundle(k, m, 0, left); putAt(s, b, idx(x, y, z)); return left; }
  return 0;
}
function removeStock(s, k, n) {
  const ids = [];
  forEachItem(s, (it) => { if (it.k === k && !it.f && inStockpile(s, stackTile(it))) ids.push(it); });
  ids.sort((a, b) => (b.age | 0) - (a.age | 0) || a.id - b.id);   // oldest first
  let left = n;
  for (const it of ids) { if (left <= 0) break; const b = take(s, it.id, left); if (b) left -= b.n; }
  return n - left;
}

// ---- People -------------------------------------------------------------------------------------
/** A colonist leaves this district's map (job, bed, squad, relations), as justice's exile does. */
export function leaveMap(s, col) {
  if (col.job) endJob(s, col, END.INTERRUPT);
  if (col.bed !== null && col.bed !== undefined) { const b = bldById(s, col.bed); if (b && b.owner === col.id) b.owner = null; col.bed = null; }
  for (const b of s.bld) if (b && b.owner === col.id) b.owner = null;
  if (col.squad !== null && col.squad !== undefined) leaveSquad(s, col);
  forget(s, col.id);
  const k = s.col.indexOf(col);
  if (k >= 0) s.col.splice(k, 1);
}
/** The people most of this district are (generated colonists take it). */
function mainPeople(s) {
  const by = new Map();
  for (const c of s.col) if (alive(c)) by.set(c.anc, (by.get(c.anc) || 0) + 1);
  let best = undefined, bn = 0;
  for (const [a, n] of [...by].sort((x, y) => String(x[0]).localeCompare(String(y[0])))) if (n > bn) { best = a; bn = n; }
  return best;
}

/** Halve the distance to `to`, `days` times (integers only: the same in every engine). */
function settle(v, to, days) {
  for (let k = 0; k < days && v !== to; k++) { const d = v - to; v = to + (d > 0 ? d >> 1 : -((-d) >> 1)); }
  return v;
}

/**
 * Bring the live district's state `s` up to the record (rec.live must be its district). Returns the summary the
 * travel card shows: { dist, hours, gained: {k: n}, lost: {k: n}, arrived, born, left, loose }.
 */
export function reconcile(rec, s) {
  const d = districtOf(rec, rec.live);
  if (!d) throw new Error('city: the live district is not in the record');
  const from = d.lastLive >= 0 ? d.lastLive : (s.tick | 0);
  if ((rec.tick | 0) > (s.tick | 0)) s.tick = rec.tick | 0;
  const hours = Math.max(0, hourOf(s.tick) - hourOf(from)), days = Math.min(MAX_HALVINGS, Math.floor(hours / 24));
  syncFromRecord(rec, s);
  const out = { dist: d.id, hours, gained: {}, lost: {}, arrived: 0, born: 0, left: 0, loose: 0 };

  // people: travellers first, then the counted people
  const [ax, ay, az] = arrivalTile(s);
  const keep = [];
  for (const p of rec.people) {
    if (p[1] !== d.id) { keep.push(p); continue; }
    const blob = p[2] && p[2].c ? p[2].c : p[2];
    if (!blob || s.col.some((c) => c.id === p[0])) continue;
    const c = fromPlain('col', blob);
    c.id = p[0];
    spawnColonist(s, c, ax, ay, az);
    out.arrived++;
  }
  rec.people = keep;
  let living = s.col.filter(alive).length;
  const want = Math.max(0, (d.pop | 0) + out.arrived);
  if (living < want) {
    const anc = mainPeople(s);
    for (; living < want; living++) {
      const c = generateColonist(s, { id: Math.max(rec.next.col | 0, s.next.col | 0), ...(anc ? { anc } : {}) });
      rec.next.col = c.id + 1; s.next.col = Math.max(s.next.col | 0, c.id + 1);
      spawnColonist(s, c, ax, ay, az);
      out.born++;
    }
  } else if (living > want && d.lastLive >= 0) {
    const order = s.col.filter(alive).sort((a, b) => b.id - a.id);
    for (const c of order) { if (living <= want) break; leaveMap(s, c); living--; out.left++; }
  }
  rec.next.col = Math.max(rec.next.col | 0, s.next.col | 0);

  // stock: the counted stock becomes the record's exactly
  const have = rebuildStock(s), want2 = d.stock || {};
  const kinds = [...new Set([...Object.keys(have), ...Object.keys(want2)])].sort();
  let tiles = null;
  for (const k of kinds) {
    const diff = (want2[k] || 0) - (have[k] || 0);
    if (diff > 0) { tiles = tiles || storeTiles(s); out.loose += addStock(s, tiles, k, diff); out.gained[k] = diff; }
    else if (diff < 0) { const n = removeStock(s, k, -diff); if (n) out.lost[k] = n; }
  }
  s.rt.stock = rebuildStock(s);

  // needs and moods: halfway to rest per abstract day, toward the district's morale for mood
  if (days > 0) {
    const mood = Math.max(0, Math.min(MOOD_MAX, (d.morale | 0) * FIX));
    for (const c of s.col) {
      if (!alive(c)) continue;
      if (c.need) for (let i = 0; i < c.need.length; i++) c.need[i] = Math.max(0, Math.min(NEED_MAX, settle(c.need[i] | 0, NEED_REST, days)));
      c.mood = Math.max(0, Math.min(MOOD_MAX, settle(c.mood | 0, mood, days)));
    }
  }
  // rules 2 steps needs from s.colony.needs2.at (people/needs.js); the abstract days are settled above
  if (hours > 0 && s.colony.needs2 && s.colony.needs2.at) s.colony.needs2.at = {};

  d.lastLive = s.tick | 0;
  d.snap = { ...s.rt.stock };   // the next live dawn counts from here, not from the spawned stacks
  ledgerLine(rec, hourOf(s.tick), d.id, 'live', null, hours);
  out.day = dayOf(s.tick);
  return out;
}
