// v0.8 ZON: allowed areas (owner ZON; flag AREAS2 in js/game/core/flags.js). RimWorld / DF style: the player paints
// named areas on any level (Home, Safe and Inside always exist; up to 5 custom areas more, 8 in all) and gives each
// colonist (col.area, an existing saved field) and each tame animal or pen group an area, or Anywhere (null).
//
//   Colonists take jobs, haul and idle only inside their area: a job is refused at job selection (work/think.js
//   tryGiver) when one of its walk goals (goto, carry, drop, the bench of useBench) lies outside it (a goal reached
//   from beside, adj, counts when the tile or one of its 8 neighbours on that level is inside). Needs (eat, sleep,
//   joy, breaks), the fire emergency, dressing, fleeing and every player order (drafted colonists, a prioritised
//   job) ignore areas. An idle colonist found outside its area walks back to the nearest reachable tile of it.
//   Tame animals with an area (their own, else their pen's) wander inside it instead of their pen.
//   "Everyone inside" (op 'inside') gives all colonists the Safe area and puts their old areas back when turned off or
//   when the raid is over. While nobody painted a Safe area it becomes every roofed room with a door (safeRooms).
//
// Saved state: s.colony.areas, plain JSON created by the first area2 command (absent = never used, so a hold that never
// uses areas saves and hashes as before):
//   { v: 1, ver, list: [{ id 1-8, kind 'home'|'safe'|'inside'|'custom', name, runs: [start, len, ...] }],
//     anim: { animalId: areaId }, pen: { zoneId: areaId }, safe: null | { colId: oldArea (0 Anywhere) } }
//   runs: the area's voxels as ascending [first, count] pairs. ver counts edits.
// Runtime: one Uint8Array(N) bitset (bit id-1 per area), a pure cache in a WeakMap on s, rebuilt from the runs when
// ver or the record changes (a hit equals a rebuild: never saved, nothing depends on whether it was warm). The check
// at job selection is one array read and a shift.
// With AREAS2 off every hook answers "allowed" without reading anything and area2 refuses, so play is unchanged.

import { N, W, H, PLANE, idx, tx, ty, tz, DX8, DY8 } from '../core/grid.js';
import { registerApplier } from '../core/commands.js';
import { colById, bldById } from '../core/state.js';
import { AREAS2 } from '../core/flags.js';
import { makeJob, T, END, KEY } from '../work/jobs.js';
import { endJob, colTile } from '../work/reserve.js';
import { reachableFrom } from '../work/windex.js';
import { passable } from './terrain.js';

let FORCE = null;
/** Is AREAS2 on (the flag, or a test or debug override)? */
export const areas2On = () => (FORCE === null ? AREAS2 : FORCE);
/** Tests and the debug URL ?areas2=1: force AREAS2 on or off (null: back to the flag). */
export function setAreas2(on) { FORCE = on === null || on === undefined ? null : !!on; }

export const AREA_MAX = 8;
export const AREA_KINDS = Object.freeze(['home', 'safe', 'inside', 'custom']);
export const SAFE_ID = 2;
const DEFAULTS = Object.freeze([{ id: 1, kind: 'home' }, { id: 2, kind: 'safe' }, { id: 3, kind: 'inside' }]);
/** Jobs that never answer to areas (the givers think.js names for needs, emergencies and orders). */
const EXEMPT = new Set(['forced', 'urgent', 'schedule', 'fallback', 'fire', 'dress', 'areaReturn']);

/** The saved record, or null. */
export const areasRec = (s) => (s.colony && s.colony.areas) || null;
function ensure(s) {
  if (!s.colony.areas) s.colony.areas = { v: 1, ver: 0, list: DEFAULTS.map((d) => ({ id: d.id, kind: d.kind, name: '', runs: [] })), anim: {}, pen: {}, safe: null };
  return s.colony.areas;
}
/** The areas, ascending id (the three defaults when none is saved yet; read only). */
export const areaList = (s) => (areasRec(s) ? areasRec(s).list : DEFAULTS.map((d) => ({ id: d.id, kind: d.kind, name: '', runs: [] })));
export const areaById = (s, id) => { const r = areasRec(s); return r && id ? r.list.find((a) => a.id === id) || null : null; };

// ---- The bitset cache ------------------------------------------------------------------------------------------
const cache = new WeakMap();   // s -> { rec, ver, n, mask: Uint8Array(N), count: Int32Array(9) }
export const cacheStats = { builds: 0 };
function maskOf(s) {
  const rec = areasRec(s);
  if (!rec) return null;
  let c = cache.get(s);
  if (c && c.rec === rec && c.ver === rec.ver && c.n === N) return c;
  cacheStats.builds++;
  const mask = new Uint8Array(N), count = new Int32Array(AREA_MAX + 1);
  for (const a of rec.list) {
    const bit = 1 << (a.id - 1), r = a.runs;
    for (let k = 0; k + 1 < r.length; k += 2) { const e = Math.min(N, r[k] + r[k + 1]); for (let i = r[k]; i < e; i++) mask[i] |= bit; count[a.id] += Math.max(0, e - r[k]); }
  }
  c = { rec, ver: rec.ver, n: N, mask, count };
  cache.set(s, c);
  return c;
}
/** Is voxel i inside area id? */
export function inArea(s, id, i) { const c = maskOf(s); return !!c && i >= 0 && i < N && ((c.mask[i] >> (id - 1)) & 1) === 1; }
/** Voxels in area id. */
export const areaCount = (s, id) => { const c = maskOf(s); return c && id >= 1 && id <= AREA_MAX ? c.count[id] : 0; };
/** The k-th voxel of area id (ascending), or -1. */
export function areaNth(s, id, k) {
  const a = areaById(s, id);
  if (!a) return -1;
  for (let j = 0; j + 1 < a.runs.length; j += 2) { if (k < a.runs[j + 1]) return a.runs[j] + k; k -= a.runs[j + 1]; }
  return -1;
}
/** The bitset for the renderer and the UI (read only), or null. */
export const areaMask = (s) => { const c = maskOf(s); return c ? c.mask : null; };
function encode(mask, bit) {
  const runs = [];
  let st = -1;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] & bit) { if (st < 0) st = i; }
    else if (st >= 0) { runs.push(st, i - st); st = -1; }
  }
  if (st >= 0) runs.push(st, mask.length - st);
  return runs;
}

// ---- Who answers to which area -----------------------------------------------------------------------------------
/** The colonist's area id (an existing area), or 0 for Anywhere (and always 0 with AREAS2 off). */
export function colArea(s, col) {
  if (!areas2On() || col.area === null || col.area === undefined) return 0;
  return areaById(s, col.area) ? col.area : 0;
}
/** A tame animal's area: its own, else its pen's; 0 Anywhere (always 0 with AREAS2 off). */
export function animArea(s, a) {
  if (!areas2On() || !a.tame) return 0;
  const r = areasRec(s);
  if (!r) return 0;
  const id = r.anim[String(a.id)] || (a.pen !== null && a.pen !== undefined ? r.pen[String(a.pen)] || 0 : 0);
  return id && areaById(s, id) ? id : 0;
}
function nearArea(s, id, i) {
  if (inArea(s, id, i)) return true;
  const x = tx(i), y = ty(i), z = tz(i);
  for (let k = 0; k < 8; k++) { const nx = x + DX8[k], ny = y + DY8[k]; if (nx >= 0 && ny >= 0 && nx < W && ny < H && inArea(s, id, idx(nx, ny, z))) return true; }
  return false;
}
/** May colonist col take this job (every walk goal inside its area)? Always true for Anywhere or with AREAS2 off. */
export function jobAllowed(s, col, job) {
  const id = colArea(s, col);
  if (!id || !job || EXEMPT.has(job.giver)) return true;
  for (const t of job.toils) {
    if (t.t === 'goto' || t.t === 'carry' || t.t === 'drop') {
      if (!Number.isInteger(t.i) || t.i < 0) continue;
      if (!(t.adj ? nearArea(s, id, t.i) : inArea(s, id, t.i))) return false;
    } else if (t.t === 'useBench') {
      const b = bldById(s, t.b);
      if (b && !nearArea(s, id, idx(b.x, b.y, b.z | 0))) return false;
    }
  }
  return true;
}
/** A cheap test before a giver plans a candidate: its target key (a tile, a stack, a building) near the area. */
export function keyAllowed(s, col, key) {
  const id = colArea(s, col);
  if (!id || key < 0) return true;
  if (key < KEY.ITEM) return nearArea(s, id, key);
  if (key < KEY.BLD) { const it = s.items[key - KEY.ITEM]; return !it || nearArea(s, id, idx(it.x, it.y, it.z | 0)); }
  if (key < KEY.COL) { const b = bldById(s, key - KEY.BLD); return !b || nearArea(s, id, idx(b.x, b.y, b.z | 0)); }
  return true;
}
/** Idle and outside its area: a walk to the nearest reachable voxel of it (rings on its level, then any level), or null. */
export function areaReturnJob(s, col) {
  const id = colArea(s, col);
  if (!id || !areaCount(s, id)) return null;
  const at = colTile(col);
  if (inArea(s, id, at)) return null;
  const ok = (i) => inArea(s, id, i) && passable(s, i) && reachableFrom(s, col, i);
  const x0 = tx(at), y0 = ty(at), z0 = tz(at);
  for (let r = 1; r <= 24; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = idx(x, y, z0);
      if (ok(i)) return makeJob('areaReturn', -1, [T.goto(i)], { giver: 'areaReturn' });
    }
  }
  const a = areaById(s, id);
  let tries = 0;
  for (let j = 0; j + 1 < a.runs.length && tries < 4096; j += 2) {
    for (let i = a.runs[j], e = a.runs[j] + a.runs[j + 1]; i < e && tries < 4096; i++, tries++) if (ok(i)) return makeJob('areaReturn', -1, [T.goto(i)], { giver: 'areaReturn' });
  }
  return null;
}
/** End a work job that now lies outside the colonist's area (it thinks again inside). */
function recheck(s, c) {
  if (c.job && !c.drafted && !c.job.forced && !jobAllowed(s, c, c.job)) endJob(s, c, END.INTERRUPT);
}

// ---- The area2 command ------------------------------------------------------------------------------------------
export const AREA_OPS = Object.freeze(['new', 'rename', 'delete', 'clear', 'paint', 'assign', 'animal', 'pen', 'inside']);
function apply(s, c) {
  if (!areas2On()) return { ok: false, reason: 'allowed areas are not available yet' };
  const op = c.op;
  if (op === 'inside') return inside(s, c.on !== false);
  const rec = ensure(s);
  if (op === 'new') {
    let id = 0;
    for (let k = 1; k <= AREA_MAX; k++) if (!rec.list.some((a) => a.id === k)) { id = k; break; }
    if (!id) return { ok: false, reason: 'at most 8 areas' };
    rec.list.push({ id, kind: 'custom', name: (c.name || '').trim(), runs: [] });
    rec.list.sort((a, b) => a.id - b.id);
    rec.ver++;
    return { ok: true, id };
  }
  const a = areaById(s, c.id | 0);
  if (op === 'assign') {
    const id = c.id | 0;
    if (id && !a) return { ok: false, reason: 'no such area' };
    for (const cid of c.colIds) { const col = colById(s, cid); col.area = id || null; if (rec.safe && id !== SAFE_ID) delete rec.safe[String(cid)]; recheck(s, col); }
    return { ok: true };
  }
  if (op === 'animal' || op === 'pen') {
    const id = c.id | 0;
    if (id && !a) return { ok: false, reason: 'no such area' };
    const map = op === 'animal' ? rec.anim : rec.pen, key = String(op === 'animal' ? c.animal : c.zoneId);
    if (op === 'animal' && !s.anim.some((x) => x.id === c.animal && x.tame)) return { ok: false, reason: 'no such tame animal' };
    if (op === 'pen' && !s.zones.some((z) => z.id === c.zoneId && z.type === 'pen')) return { ok: false, reason: 'no such pen' };
    if (id) map[key] = id; else delete map[key];
    return { ok: true };
  }
  if (!a) return { ok: false, reason: 'no such area' };
  if (op === 'rename') { a.name = (c.name || '').trim(); return { ok: true }; }
  if (op === 'delete') {
    if (a.kind !== 'custom') return { ok: false, reason: 'the three standing areas stay; clear it instead' };
    rec.list.splice(rec.list.indexOf(a), 1);
    for (const col of s.col) if (col.area === a.id) col.area = null;
    for (const m of [rec.anim, rec.pen]) for (const k of Object.keys(m).sort()) if (m[k] === a.id) delete m[k];
    rec.ver++;
    return { ok: true };
  }
  if (op === 'clear') { a.runs = []; rec.ver++; for (const col of s.col) if (col.area === a.id) recheck(s, col); return { ok: true }; }
  if (op === 'paint') {
    const r = c.rect, z = r.z | 0, on = c.on !== false;
    const cc = maskOf(s), bit = 1 << (a.id - 1), m = cc.mask;
    const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = z * PLANE + y * W + x, had = (m[i] & bit) !== 0;
      if (on && !had) { m[i] |= bit; n++; } else if (!on && had) { m[i] &= ~bit; n++; }
    }
    if (!n) return { ok: true, n: 0 };
    a.runs = encode(m, bit);
    rec.ver++;
    cc.ver = rec.ver; cc.count[a.id] += on ? n : -n;   // the cache was edited in step: still equal to a rebuild
    if (!on) for (const col of s.col) if (col.area === a.id) recheck(s, col);
    return { ok: true, n };
  }
  return { ok: false, reason: 'unknown area order' };
}
/** The tiles of every roofed room with a door, as an area's runs (the Safe area nobody painted). */
function safeRooms(s) {
  const room = s.rt.room, rooms = s.rt.rooms, bits = new Uint8Array(N);
  if (room && rooms) for (let i = 0; i < N; i++) { const r = room[i] ? rooms[room[i]] : null; if (r && r.roofed && r.doors) bits[i] = 1; }
  return encode(bits, 1);
}
/** Everyone inside: on gives every colonist the Safe area (old areas kept in rec.safe); off puts them back. */
function inside(s, on) {
  const rec = ensure(s);
  if (on) {
    if (rec.safe) return { ok: true };
    if (!areaCount(s, SAFE_ID)) {
      const runs = safeRooms(s);
      if (!runs.length) return { ok: false, reason: 'no room has a roof and a door yet' };
      areaById(s, SAFE_ID).runs = runs; rec.ver++;
    }
    rec.safe = {};
    for (const c of s.col) { if (c.hp && c.hp.dead) continue; rec.safe[String(c.id)] = c.area || 0; c.area = SAFE_ID; recheck(s, c); }
    return { ok: true, n: Object.keys(rec.safe).length };
  }
  letOut(s);
  return { ok: true };
}
/** Everyone gets their own area back (the button, or the raid's end). */
export function letOut(s) {
  const rec = areasRec(s);
  if (!rec || !rec.safe) return;
  for (const c of s.col) { const k = String(c.id); if (k in rec.safe) { c.area = rec.safe[k] && areaById(s, rec.safe[k]) ? rec.safe[k] : null; } }
  rec.safe = null;
}
/** Is "Everyone inside" on? */
export const insideOn = (s) => !!(areasRec(s) && areasRec(s).safe);

/** work/index.js: the area2 applier (quiet while AREAS2 is off). */
export function installAreas() { registerApplier('area2', apply); }
