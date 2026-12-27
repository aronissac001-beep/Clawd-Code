// v0.9 ATM: atmospherics you can read and fix (owner ATM; balance js/data/atmos2.js). Since v0.10.2 the one gas model runs the
// air (gas.js, which also gives the thoughts); this module keeps the reads the UI and the sensors ask, in their old shapes,
// the weather in words, and the hook that makes work slower in bad air.
//
//   The work hook (jobs.setWorkHooks, wrapped once like people/disease.js) multiplies the work speed by AIR3.work while a
//   colonist has an air thought: thoughts are saved, so a reload works at the same speed.
//
//   Read API for the UI (pure reads; never make a record):
//     airAt(s, i)          -> { smoke, damp, foul, gas, fresh, steam, room }   0-255 each (fresh = 255 - the worst); steam counts
//                             the puffs where water met magma in the last game hour within 3 tiles, and steam in the air
//     roomAirInfo(s, id)   -> { id, smoke, damp, level 'clear'|'smoky'|'choking', stale: bool, made, clear,
//                               fires: [[def, n]], chimney, vent, fan, doors, sky, reason, fix }   or null
//                             reason / fix are t-keys (atm2.reason.* / atm2.fix.*; js/ui/atmos2text.js words them):
//                             'nochimney' "No chimney: build one or open a vent", 'toomany', 'damp', or null
//     weatherNow(s)        -> { kind, name, wind: { from 0-7, speed 0-255 }, temp C, hoursLeft, next: { kind, name,
//                               hours } | null }

import { W, PLANE } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { structDef } from './defs.js';
import { weatherKind, weatherV2, forecast, weatherHoursLeft, WEATHER_NAMES } from './weather.js';
import { outdoorTemp } from './temperature.js';
import { steamEvents } from './fluids.js';
import { workHooks, setWorkHooks } from '../work/jobs.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { ATMOS2 as A2 } from '../../data/atmos2.js';
import { gasNode, oldAirAt, oldAirRoom } from './gas.js';
import { AIR3 } from '../../data/flow3.js';

/** [smoke, damp] of room id (0, 0 when none). */
export function roomAir(s, id) { const o = oldAirRoom(s, id); return [o.smoke, o.damp]; }

/** Work percent of a colonist from the air thoughts (100 with none). */
export function airWorkPct(col) {
  if (!col || !Array.isArray(col.thoughts)) return 100;
  let p = 100;
  for (const t of col.thoughts) { const q = t[0] === 'choking_smoke' || t[0] === 'foul_air' ? AIR3.work.choking : t[0] === 'smoky_room' ? AIR3.work.smoky : t[0] === 'damp_room' ? AIR3.work.stale : 100; if (q < p) p = q; }
  return p;
}
// ---- v0.11 COLD: compressed air (world/climate.js fills this in): pct(s, col) how much faster col digs now; unset: as before ----
export const DRILL_HOOK = { pct: null };
const drill = (s, col, toil, v) => { const p = DRILL_HOOK.pct !== null && toil && toil.t === 'work' && toil.sk === 'mining' ? DRILL_HOOK.pct(s, col) : 0; return p > 0 ? Math.floor((v * (100 + p)) / 100) : v; };
let inWrap = false;
/** Wrap the work speed hook once (each marker of the wrapped hook is copied, so no other wrapper wraps twice). */
export function ensureAtm2Hook() {
  const h = workHooks();
  if (!h.speed || h.speed.atm2) return;
  const base = h.speed;
  // v0.11 COLD: a wrapper put on between two of these (people/disease.js keeps no mark of it) must not make either rule count twice
  const sp = (s, col, toil) => {
    if (inWrap) return base(s, col, toil);
    let v;
    inWrap = true;
    try { v = base(s, col, toil); } finally { inWrap = false; }
    v = drill(s, col, toil, v);
    const p = airWorkPct(col);
    return p === 100 ? v : Math.max(1, Math.floor((v * p) / 100));
  };
  for (const k of Object.keys(base)) sp[k] = base[k];
  sp.atm2 = true;
  setWorkHooks({ speed: sp, xp: h.xp });
}
const atmos2System = (s) => { if (s.tick % A2.every === 0) ensureAtm2Hook(); };
export function installAtmos2() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'atmos2')) registerSystem('weather', 'atmos2', atmos2System, 20);
}

// ---- the read API (UX) ---------------------------------------------------------------------------------------------
/** Room id's air explained (gas.js gasNode in the room card's shape; null when id is not a room). */
export function roomAirInfo(s, id) {
  const rec = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null, g = rec ? gasNode(s, rec.first) : null;
  if (!g) return null;
  const [smoke, damp] = roomAir(s, id), level = smoke >= A2.choking ? 'choking' : smoke >= A2.smoky ? 'smoky' : 'clear', has = (by) => g.openings.some((o) => o.by === by);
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
  const g = oldAirAt(s, i);
  out.smoke = g.smoke; out.damp = g.damp; out.foul = g.foul; out.gas = g.gas; out.steam = g.steam > 20 ? Math.ceil(g.steam / 40) : 0;
  out.room = s.rt.room ? s.rt.room[i] | 0 : 0;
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
