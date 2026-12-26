// v0.9 ATM: atmospherics you can read and fix (owner ATM; flag ATMOS2; balance js/data/atmos2.js).
//
//   The room air model. One saved line per enclosed room with smoke or damp (rooms.js records; room 0 is outdoors and
//   has none), keyed by the room's first voxel (canonical: a rebuild from saved state gives the same rooms):
//     s.colony.world.atm2 = { v: 1, rm: [[first, smoke 0-255, damp 0-255]] }   sorted by first; made on the first step
//     that finds smoke or damp while ATMOS2 is on (absent = never used, so a hold that never had it hashes as before)
//   Every ATMOS2.every ticks (atmos2System, slot 'weather' after the air cells), per room, integers only:
//     smoke' = smoke + made - max(1, round(smoke x clear / 100)), damp' = damp +- dampUp / dampDown   (see js/data/atmos2.js)
//   Damp gathers only in a stale room someone is in (still air goes stale with people breathing it), so the many sealed
//   natural cavities of the rock never fill the record.
//   The cost is one pass over the buildings and the burning tiles plus one line per room: never per tile.
//   Then every living colonist standing in a room gets or loses the condition thoughts: 'smoky_room' (smoke >= smoky),
//   'choking_smoke' (>= choking; leaving it gives 'fresh_air'), 'damp_room' (damp >= dampAt). Work is slower in smoke:
//   the work speed hook (jobs.setWorkHooks, wrapped once like people/disease.js) multiplies by smokyPct / chokingPct
//   while the colonist has the thought (thoughts are saved, so a reload works at the same speed).
//
//   Read API for the UI (pure reads; never make a record):
//     airAt(s, i)          -> { smoke, damp, foul, gas, fresh, steam, room }   0-255 each (fresh = 255 - the worst);
//                             the room line where voxel i is in a room, else the air cell (air.js); steam is the count
//                             of FLUIDS2 steam puffs in the last game hour within 3 tiles (render-only data)
//     roomAirInfo(s, id)   -> { id, smoke, damp, level 'clear'|'smoky'|'choking', damp: n, stale: bool, made, clear,
//                               fires: [[def, n]], chimney, vent, fan, doors, sky, reason, fix }   or null
//                             reason / fix are t-keys (atm2.reason.* / atm2.fix.*; js/ui/atmos2text.js words them):
//                             'nochimney' "No chimney: build one or open a vent", 'toomany', 'damp', or null
//     weatherNow(s)        -> { kind, name, wind: { from 0-7, speed 0-255 }, temp C, hoursLeft, next: { kind, name,
//                               hours } | null }
//   Off (the flag false and no debug switch): the system returns at once, no hook is installed and the read API still
//   answers from the legacy air cells, so every hold plays and hashes as before.

import { W, H, PLANE, zS } from '../core/grid.js';
import * as FLAGS from '../core/flags.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { structDef, hasFlag, sizeOf } from './defs.js';
import { isBurning } from './fuel.js';
import { worldRec, ensureWorld } from './worldrec.js';
import { airOf, cellOf } from './air.js';
import { weatherKind, weatherV2, forecast, weatherHoursLeft, WEATHER_NAMES } from './weather.js';
import { outdoorTemp } from './temperature.js';
import { steamEvents } from './fluids.js';
import { addThought, removeThought, hasThought } from '../people/mood.js';
import { workHooks, setWorkHooks } from '../work/jobs.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { ATMOS2 as A2 } from '../../data/atmos2.js';
import { gasOn, gasRec, gasNode, oldAirAt, oldAirRoom } from './gas.js';   // v0.10.2 AIR: FLOW3 answers these reads from the one gas model
import { AIR3 } from '../../data/flow3.js';
import { fanPct } from './power.js';   // v0.10.1 MEC: a fan held still, or turned by a shaft

export const ATM2_V = 1;

// ---- the switch ----------------------------------------------------------------------------------------------------
let DEBUG = null;
/** Tests and ?atmos2=1: force on (true) or off (false); null follows the flag. */
export function setAtmos2(on) { DEBUG = on === null || on === undefined ? null : !!on; }
export const atmos2On = () => (DEBUG === null ? FLAGS.ATMOS2 === true : DEBUG);
try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('atmos2') === '1') DEBUG = true; } catch (_) { /* no URL */ }

// ---- the record ----------------------------------------------------------------------------------------------------
/** The ATMOS2 record, or null (never made by a read). */
export const atm2Rec = (s) => { const w = s && s.colony && s.colony.world; return w && w.atm2 && w.atm2.v === ATM2_V ? w.atm2 : null; };
/** Binary search of a sorted rm list by first voxel: the row or null. */
function rowOf(rm, first) {
  let lo = 0, hi = rm.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1, v = rm[m][0]; if (v === first) return rm[m]; if (v < first) lo = m + 1; else hi = m - 1; }
  return null;
}
/** [smoke, damp] of room id (0, 0 when none). */
export function roomAir(s, id) {
  if (gasRec(s)) { const o = oldAirRoom(s, id); return [o.smoke, o.damp]; }
  const r = atm2Rec(s), rec = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null;
  if (!r || !rec) return [0, 0];
  const row = rowOf(r.rm, rec.first);
  return row ? [row[1], row[2]] : [0, 0];
}

// ---- structure kinds (a pure memo of the content data) -------------------------------------------------------------
const K_NONE = 0, K_BENCH = 1, K_FIRE = 2, K_CHIMNEY = 3, K_VENT = 4, K_FAN = 5;
const kindMemo = new Map();
export function atm2Kind(id) {
  let k = kindMemo.get(id);
  if (k !== undefined) return k;
  const d = structDef(id), base = id.includes(':') ? id.split(':')[0] : id;
  k = K_NONE;
  if (d) {
    if (hasFlag(d, 'chimney')) k = K_CHIMNEY;
    else if (hasFlag(d, 'vent')) k = K_VENT;
    else if (hasFlag(d, 'fan')) k = K_FAN;
    else if (A2.quiet.includes(base)) k = K_NONE;
    else if (A2.extra.includes(base)) k = K_BENCH;
    else if ((d.heat | 0) > 0) k = d.workbench && !A2.fires.includes(base) ? K_BENCH : K_FIRE;
  }
  kindMemo.set(id, k);
  return k;
}
/** The middle voxel of building b's footprint. */
function midVoxel(b) {
  const d = structDef(b.def), [w, h] = d ? sizeOf(d, b.rot | 0) : [1, 1];
  const x = Math.min(W - 1, b.x + (w >> 1)), y = Math.min(H - 1, b.y + (h >> 1));
  return ((b.z | 0) * H + y) * W + x;
}
/** The room of voxel v, or of its first planar neighbour in a room (a flue built into the wall line), else 0. */
function roomNear(s, v) {
  const room = s.rt.room;
  if (room[v]) return room[v];
  const c = v % PLANE, x = c % W, y = (c / W) | 0;
  if (x > 0 && room[v - 1]) return room[v - 1];
  if (x < W - 1 && room[v + 1]) return room[v + 1];
  if (y > 0 && room[v - W]) return room[v - W];
  if (y < H - 1 && room[v + W]) return room[v + W];
  return 0;
}

// ---- the room survey (pure: what each room makes and how it clears) ------------------------------------------------
//   Map id -> { bench, fire, burning, chimney, vent, fan, defs: Map def -> n }  (rooms with any of these)
const B_CHIM = 1, B_VENT = 2, B_FAN = 4;
export function survey(s) {
  const out = new Map(), room = s.rt.room;
  if (!room || !s.rt.rooms) return out;
  const get = (id) => { let e = out.get(id); if (!e) { e = { bench: 0, fire: 0, burning: 0, bits: 0, defs: new Map() }; out.set(id, e); } return e; };
  for (let k = 0; k < s.bld.length; k++) {
    const b = s.bld[k];
    if (!b || b.st !== 'done') continue;
    const kk = atm2Kind(b.def);
    if (kk === K_NONE) continue;
    const id = roomNear(s, midVoxel(b));
    if (!id) continue;
    if (kk === K_CHIMNEY) { get(id).bits |= B_CHIM; continue; }
    if (kk === K_VENT) { get(id).bits |= B_VENT; continue; }
    if (kk === K_FAN) { const p = fanPct(s, b); if (p > 0) { const e = get(id); e.bits |= B_FAN; if (p > (e.fan | 0)) e.fan = p; } continue; }
    if (!isBurning(s, b)) continue;
    const e = get(id);
    if (kk === K_BENCH) e.bench++; else e.fire++;
    e.defs.set(b.def, (e.defs.get(b.def) | 0) + 1);
  }
  const fire = worldRec(s).fire;
  if (fire) for (let k = 0; k < fire.length; k++) { const id = room[fire[k][0]]; if (id) get(id).burning++; }
  return out;
}
/** Smoke made a step, the clear percent and whether damp can gather, for room record rec and its survey entry e. */
export function roomTerms(rec, e) {
  const S = A2.src, C = A2.clear, bits = e ? e.bits : 0;
  let made = 0;
  if (e) {
    const flue = e.bench * S.bench + e.fire * S.fire;
    made = (bits & B_CHIM ? Math.floor((flue * A2.flued) / 100) : flue) + e.burning * S.burning;
  }
  let clear = C.base + Math.min(C.doorMax, rec.doors | 0) * C.door + Math.min(C.skyMax, (rec.sky | 0) * C.sky);
  if (bits & B_VENT) clear += C.vent;
  if (bits & B_FAN) clear += Math.floor((C.fan * (e.fan || 100)) / 100);
  if (bits & B_CHIM) clear += C.chimney;
  if (clear > C.clearMax) clear = C.clearMax;
  const lit = !!e && e.bench + e.fire + e.burning > 0;
  const stale = !lit && !(bits & B_VENT) && (rec.sky | 0) === 0 && (rec.doors | 0) <= 1 && zS - (rec.z | 0) >= A2.depth;
  return { made, clear, stale, bits };
}

// ---- the step ------------------------------------------------------------------------------------------------------
/** One room air step (a pure function of the saved state; writes s.colony.world.atm2 and the thoughts). */
export function atm2Step(s) {
  const rooms = s.rt.rooms;
  if (!rooms || !s.rt.room) return null;
  const sv = survey(s), old = atm2Rec(s), rm = [], occ = occupied(s);
  for (let id = 1; id < rooms.length; id++) {
    const rec = rooms[id];
    if (!rec) continue;
    const e = sv.get(id) || null, row = old ? rowOf(old.rm, rec.first) : null;
    const t = roomTerms(rec, e);
    if (t.stale && !occ.has(id)) t.stale = false;   // still air goes stale only with people breathing it
    const sm0 = row ? row[1] : 0, dm0 = row ? row[2] : 0;
    if (!sm0 && !dm0 && !t.made && !t.stale) continue;
    let sm = sm0 + t.made - (sm0 > 0 ? Math.max(1, Math.round((sm0 * t.clear) / 100)) : 0);
    sm = sm < 0 ? 0 : sm > 255 ? 255 : sm;
    let dm = t.stale ? Math.min(A2.dampMax, dm0 + A2.dampUp) : Math.max(0, dm0 - A2.dampDown);
    if (sm || dm) rm.push([rec.first, sm, dm]);
  }
  rm.sort((a, b) => a[0] - b[0]);
  let r = old;
  if (!r && rm.length) { const w = ensureWorld(s); r = w.atm2 = { v: ATM2_V, rm }; }
  else if (r) r.rm = rm;
  if (r) thoughts(s, r);
  return r;
}
/** The rooms with a living colonist in them (a Set of ids). */
function occupied(s) {
  const out = new Set(), room = s.rt.room;
  for (const col of s.col) {
    if (!col || (col.hp && col.hp.dead)) continue;
    const x = Math.floor(col.x / 32), y = Math.floor(col.y / 32);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const id = room[((col.z | 0) * H + y) * W + x];
    if (id) out.add(id);
  }
  return out;
}
/** Give and take the air thoughts of every living colonist (s.col order). */
function thoughts(s, r) {
  const room = s.rt.room, rooms = s.rt.rooms;
  for (const col of s.col) {
    if (!col || !col.thoughts || (col.hp && col.hp.dead)) continue;
    const x = Math.floor(col.x / 32), y = Math.floor(col.y / 32);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const id = room[((col.z | 0) * H + y) * W + x], rec = id ? rooms[id] : null, row = rec ? rowOf(r.rm, rec.first) : null;
    const sm = row ? row[1] : 0, dm = row ? row[2] : 0;
    const choke = sm >= A2.choking, smoky = !choke && sm >= A2.smoky;
    if (choke) addThought(s, col, 'choking_smoke');
    else if (removeThought(col, 'choking_smoke')) addThought(s, col, 'fresh_air');
    if (smoky) addThought(s, col, 'smoky_room'); else removeThought(col, 'smoky_room');
    if (dm >= A2.dampAt) addThought(s, col, 'damp_room'); else removeThought(col, 'damp_room');
  }
}
/** Work percent of a colonist from the smoke thoughts (100 with none). */
export function smokeWorkPct(col) {
  if (!col || !Array.isArray(col.thoughts)) return 100;
  if (hasThought(col, 'choking_smoke')) return A2.chokingPct;
  if (hasThought(col, 'smoky_room')) return A2.smokyPct;
  return 100;
}
/** v0.10.2 AIR: the same with FLOW3 (stale air slows too, foul air as much as smoke). */
function gasWorkPct(col) {
  if (!col || !Array.isArray(col.thoughts)) return 100;
  let p = 100;
  for (const t of col.thoughts) { const q = t[0] === 'choking_smoke' || t[0] === 'foul_air' ? AIR3.work.choking : t[0] === 'smoky_room' ? AIR3.work.smoky : t[0] === 'damp_room' ? AIR3.work.stale : 100; if (q < p) p = q; }
  return p;
}
/** Wrap the work speed hook once (each marker of the wrapped hook is copied, so no other wrapper wraps twice). */
export function ensureAtm2Hook() {
  const h = workHooks();
  if (!h.speed || h.speed.atm2) return;
  const base = h.speed;
  const sp = (s, col, toil) => {
    const v = base(s, col, toil);
    const gas = gasOn(s);
    if (!gas && !atmos2On()) return v;
    const p = gas ? gasWorkPct(col) : smokeWorkPct(col);
    return p === 100 ? v : Math.max(1, Math.floor((v * p) / 100));
  };
  for (const k of Object.keys(base)) sp[k] = base[k];
  sp.atm2 = true;
  setWorkHooks({ speed: sp, xp: h.xp });
}
export function atmos2System(s) {
  if (gasOn(s)) { if (s.tick % A2.every === 0) ensureAtm2Hook(); return; }   // v0.10.2 AIR: gas.js runs the air and its thoughts
  if (!atmos2On() || s.tick % A2.every !== 0) return;
  ensureAtm2Hook();
  atm2Step(s);
}
export function installAtmos2() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'atmos2')) registerSystem('weather', 'atmos2', atmos2System, 20);
}

// ---- the read API (UX) ---------------------------------------------------------------------------------------------
const reasonOf = (level, t, damp) => {
  if (level !== 'clear') return t.bits & (B_CHIM | B_VENT) ? 'toomany' : 'nochimney';
  return damp >= A2.dampAt ? 'damp' : null;
};
/** Room id's air explained (null when id is not a room). */
export function roomAirInfo(s, id) {
  const rec = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null;
  if (!rec) return null;
  if (gasRec(s)) return gasRoomInfo(s, id, rec);
  const e = survey(s).get(id) || null, t = roomTerms(rec, e), [smoke, damp] = roomAir(s, id);
  const level = smoke >= A2.choking ? 'choking' : smoke >= A2.smoky ? 'smoky' : 'clear';
  const reason = reasonOf(level, t, damp);
  const fires = e ? [...e.defs.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) : [];
  return {
    id, smoke, damp, level, stale: t.stale, made: t.made, clear: t.clear, fires, burning: e ? e.burning : 0,
    chimney: !!(t.bits & B_CHIM), vent: !!(t.bits & B_VENT), fan: !!(t.bits & B_FAN), doors: rec.doors | 0, sky: rec.sky | 0,
    // the level the smoke settles at with nothing changed (made x 100 / clear)
    settles: t.clear > 0 ? Math.min(255, Math.floor((t.made * 100) / t.clear)) : 255,
    reason, fix: reason ? 'atm2.fix.' + reason : null, reasonKey: reason ? 'atm2.reason.' + reason : null,
  };
}
/** v0.10.2 AIR: roomAirInfo answered by the gas model (gas.js gasNode), in the old shape. */
function gasRoomInfo(s, id, rec) {
  const g = gasNode(s, rec.first), [smoke, damp] = roomAir(s, id);
  if (!g) return null;
  const level = smoke >= A2.choking ? 'choking' : smoke >= A2.smoky ? 'smoky' : 'clear', has = (by) => g.openings.some((o) => o.by === by);
  const chimney = has('chimney'), vent = has('vent'), stale = g.level === 'stale' || (g.level === 'choking' && level === 'clear');
  const reason = level !== 'clear' ? (chimney || vent ? 'toomany' : 'nochimney') : damp >= A2.dampAt ? 'damp' : null;
  const fires = g.made.filter(([k]) => structDef(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)), burning = (g.made.find(([k]) => k === 'fire') || [0, 0])[1];
  let made = burning * AIR3.burning;
  for (const [k, n] of fires) made += n * (AIR3.fire[k.split(':')[0]] || (structDef(k).workbench ? AIR3.fireBench : AIR3.fireHeat));
  const clear = Math.min(100, g.openings.reduce((t, o) => t + (o.by === 'doorshut' ? 10 : 25), 3));
  return {
    id, smoke, damp, level, stale, made: Math.ceil(made / 2000), clear, fires, burning, chimney, vent, fan: g.fan > 0,
    doors: rec.doors | 0, sky: rec.sky | 0, settles: smoke, reason, fix: reason ? 'atm2.fix.' + reason : null, reasonKey: reason ? 'atm2.reason.' + reason : null,
  };
}
/** The air at voxel i (see the header). */
export function airAt(s, i) {
  const out = { smoke: 0, damp: 0, foul: 0, gas: 0, fresh: 255, steam: 0, room: 0 };
  if (!s || !s.rt || i < 0) return out;
  const gas = gasRec(s) ? oldAirAt(s, i) : null, a = gas ? null : airOf(s);
  if (gas) { out.smoke = gas.smoke; out.damp = gas.damp; out.foul = gas.foul; out.gas = gas.gas; out.steam = gas.steam > 20 ? Math.ceil(gas.steam / 40) : 0; }   // v0.10.2 AIR
  if (a) { const c = cellOf(i); out.smoke = a.smoke[c]; out.foul = a.foul[c]; out.gas = a.gas[c]; }
  const id = s.rt.room ? s.rt.room[i] | 0 : 0;
  out.room = id;
  if (id && !gas) {
    const [sm, dm] = roomAir(s, id);
    if (atm2Rec(s)) out.smoke = sm;   // the room line replaces the coarse cell inside a room
    out.damp = dm;
  }
  try {
    const z = (i / PLANE) | 0, x = i % W, y = ((i % PLANE) / W) | 0;
    for (const ev of steamEvents(s, s.tick - TICKS_PER_HOUR)) {
      const j = ev.i;
      if (((j / PLANE) | 0) === z && Math.abs((j % W) - x) <= 3 && Math.abs((((j % PLANE) / W) | 0) - y) <= 3) out.steam++;
    }
  } catch (_) { /* no fluids */ }
  out.fresh = 255 - Math.max(out.smoke, out.damp, out.foul, out.gas);
  return out;
}
/** The weather now and next (see the header). */
export function weatherNow(s) {
  const kind = weatherKind(s), w = weatherV2(s), f = forecast(s);
  let temp = 0;
  try { temp = outdoorTemp(s.tick, s) | 0; } catch (_) { temp = 0; }
  return {
    kind, name: WEATHER_NAMES[kind] || kind,
    wind: { from: w ? w.wind[0] & 7 : 0, speed: w ? w.wind[1] | 0 : 0 },
    temp, hoursLeft: weatherHoursLeft(s),
    next: f && !f.now ? { kind: f.k, name: f.name, hours: f.hours } : null,
  };
}
/** Smoky rooms for the renderer: [[roomId, smoke]] with smoke >= ATMOS2.haze, in room id order (empty when off). */
export function hazeRooms(s, out = []) {
  out.length = 0;
  const r = atm2Rec(s), rooms = s && s.rt && s.rt.rooms, g = rooms ? gasRec(s) : null;
  if (g) {   // v0.10.2 AIR
    for (const row of g.n) if (row[0] > 0 && s.rt.room[row[0]]) { const id = s.rt.room[row[0]], sm = oldAirRoom(s, id).smoke; if (sm >= A2.haze) out.push([id, sm]); }
    return out.sort((x, y) => x[0] - y[0]);
  }
  if (!r || !rooms || !atmos2On()) return out;
  for (let id = 1; id < rooms.length; id++) {
    const rec = rooms[id];
    if (!rec) continue;
    const row = rowOf(r.rm, rec.first);
    if (row && row[1] >= A2.haze) out.push([id, row[1]]);
  }
  return out;
}
