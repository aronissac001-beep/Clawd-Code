// Overlays, the sky chip and the air and storm letters (owner I; EMBERCROWN-WORLD.md 8.4, 8.6, G17, G24, 6.2, 6.3;
// Stage W5.8). UI only: everything here reads the colony and writes nothing to it.
//   The overlay picker: a button beside the sky chip opens one row of chips over the map: Heat, Air, Light, Water,
//     Rooms, Beauty, Danger and Off. ONE overlay is on at a time (G24): picking one replaces the last.
//   Reach (City C4.6b, EMBERCROWN-CITY.md 8.6): in a hold with a reach record (ERAS2) the row adds Reach: each room
//     tinted by how many of a well, a shrine and a watch post reach it (people/mood.js servicesAt; red none to gold all).
//   Power (City C8.7, EMBERCROWN-CITY.md 8.4): once the hold has a finished axle or gearbox the row adds Power: each drive
//     part tinted by its network's load (B's world/power.js topology, its own copy of the loads: the UI never fills B's
//     hourly cache, so the sim reads it exactly as headless): not linked, light, near full, overloaded, no drive.
//   The legend strip (above the bar): the overlay's name, one swatch per class (the very colours the map uses:
//     C's FIELD_RGBA and ROOM_COLOUR) and a one-line reading of the view level ("Worst on -2: smoke 172 (forge)").
//     Text is 14 px or more (var(--fs-1)) and its close button is 44 pt.
//   The fields: fillField(kind, s, z, out) writes one class per tile of level z (C's render overlays.js 'field'
//     bakes and draws them). Rooms is C's existing 'rooms' outline overlay. Each fill also leaves the level's
//     reading in FIELD_STAT, so the legend never scans the map a second time.
//   The sky chip (G17): on a v2 weather record, the next front once it is forecast ("Storm by dusk", 24 h ahead),
//     the front in force ("Storm, 3 h left"), else the weather now. Tapping it opens the Sky sheet: now, next, advice.
//     A v1 record (CLIMATE2 off, an old hold) shows no chip: the HUD is as before.
//   Letters (text G: strings-en.js rows): a storm or blizzard front sends a letter when it is forecast (weather.js's 'forecast'
//     event; it faces the side the front comes from); a firedamp blast ('firedamp') sends one that faces the blast;
//     foul air or firedamp past the bad lines in a seen cell (air.js AIR.levels) sends one per level, once a
//     session, on the rising edge (what is already bad when the hold opens sends nothing).
// Strings: rows in strings-en.js (the overlays.js group), read through t().

import { h, clear, onTap, icon } from './kit.js';
import { t, has } from './strings.js';
import { FIELD_RGBA, ROOM_COLOUR } from '../engine/render/overlays.js';
import { W, H, D, PLANE, CW, CH, zS, TER_FLOOR, getBit } from '../game/core/grid.js';
import { TICKS_PER_HOUR, dayOf, hourOf } from '../game/core/time.js';
import { on } from '../game/core/events.js';
import { def } from '../game/core/content.js';
import { levelText } from '../game/tools/levels.js';
import { tempAt } from '../game/world/terrain.js';
import { FL } from '../game/world/pass.js';
import { fireTiles } from '../game/world/fire.js';
import { roomInfo } from '../game/world/rooms.js';
import { structDef } from '../game/world/defs.js';
import { airOf, AIR } from '../game/world/air.js';
import { reachOn, servicesAt } from '../game/people/mood.js';
import { buildTopology, sourceMake, isCarrier, footprint, POWER } from '../game/world/power.js';
import { ICON_NAMES } from './icons.js';
import { weatherV2, forecast, weatherKind, weatherHoursLeft, WEATHER_NAMES } from '../game/world/weather.js';
// ---- v0.9.7 UX (UX2) imports ----
import { ux2On, explainLine } from './explain.js';
import { floodWarningText, floodLines, drainLine } from './fluids2text.js';
import { roomTempLine } from './heat2text.js';
import { roomAirLine } from './atmos2text.js';
import { roomTempInfo } from '../game/world/temperature.js';
import { roomAirInfo } from '../game/world/atmos2.js';
import { flowDirAt, drainInfo } from '../game/world/fluids2.js';
import { BUS } from '../game/core/bus.js';
import { TILE } from '../game/core/grid.js';
import { HEAT2 as HEAT2_DATA } from '../data/heat2.js';
// ---- v0.9.8 ORE ----
import { fillOres, oreLevels, oreTitle, oreColour, ORE_PLAIN, openMinerals } from './ores.js';
import { DEPOSITS } from '../data/worldgen.js';
// ---- v0.10.1 MUI ----
import { wiresOffered, wiresSummary, wiresLegend, wiresDetails } from './mechui.js';
// ---- v0.10.2 FUI ----
import { flowOn, pipesOffered, pipesSummary, pipesLegend, pipesDetails, fillAir, airSummary, airLegend, airDetails } from './flowui.js';

// ---- words (G's text rows, in strings-en.js form) -------------------------------------------------------------------------
// t-keys: ov.* sky.* letter.* uiart.heatEven ux2.ov.* ux2.ex.*
/** A string row with its {name} vars filled (strings-en.js rows, 'overlays.js' group). */
export const say = (key, v) => t(key, v);
/** The overlay words: every row is in strings-en.js now (C10.3 folded the C4.6b/C8 fallbacks in). */
const word = (key, v) => say(key, v);
/** The picker icon of an overlay ('ov.<kind>'; Power borrows the gear). */
const ovIcon = (k) => icon(ICON_NAMES.includes('ov.' + k) ? 'ov.' + k : k === 'reach' ? 'ov.rooms' : k === 'power' ? 'wheel' : k === 'wires' ? 'mach.wire' : k === 'pipes' ? 'mach.pipe' : k === 'zones' ? 'zones' : k === 'ores' ? 'pick' : 'ov.' + k);

// ---- the overlays ------------------------------------------------------------------------------------------------
export const OVERLAYS = Object.freeze(['heat', 'air', 'light', 'water', 'rooms', 'beauty', 'danger', 'reach', 'power', 'ores']);
/** C8.7: the hold has a drive to show (a finished axle or gearbox: no network can exist without one). */
export const powerOn = (s) => { for (const b of (s && s.bld) || []) if (isCarrier(b)) return true; return false; };
/** v0.10.2 FUI: what has moved into another row of the picker (FLOW3): Beauty is Rooms by quality, Power shows under Wires. */
const FOLDED = Object.freeze({ beauty: 'rooms', power: 'wires' });
/** The overlays a hold offers: Reach only in a hold with a reach record (C4.6b, ERAS2), Power only with a carrier (C8.7),
 *  so an old hold's picker is as before. */
export const overlaysFor = (s) => {
  const list = OVERLAYS.filter((k) => (k !== 'reach' || reachOn(s)) && (k !== 'power' || powerOn(s)) && !(flowOn() && FOLDED[k]));
  if (wiresOffered(s) || (flowOn() && powerOn(s))) list.push('wires');   // v0.10.1 MUI
  if (pipesOffered(s)) list.push('pipes');   // v0.10.2 FUI
  if (!ux2On()) return list;
  // UX2: the six everyday views first (Temperature, Water, Air, Light, Rooms, Areas), then the rest; Beauty folds into
  // Rooms (By quality) but stays reachable on its own
  const main = UX2_MAIN.filter((k) => k === 'zones' || list.includes(k));
  return [...main, ...list.filter((k) => !main.includes(k))];
};
/** UX2: the everyday overlays, in picker order ('zones' is the Areas view: zones and areas outlined). */
export const UX2_MAIN = Object.freeze(['heat', 'water', 'air', 'light', 'rooms', 'zones', 'ores']);
/** UX2: an overlay's picker and legend name. */
export const ovName = (k) => (k === 'wires' ? t(flowOn() ? 'flow3.ov.wires' : 'mech2.ov.name') : k === 'pipes' ? t('flow3.ov.name') : ux2On() && has('ux2.ov.name.' + k) ? t('ux2.ov.name.' + k) : t('ov.name.' + k));
/** UX2: the heat classes in degrees (the very cuts fillField uses). */
export const heatRangeWord = (c) => t('ux2.ov.heat.' + c);
/** C's tint table of a field: Reach uses its own row once C adds FIELD_RGBA.reach, else Beauty's four (red to gold). */
const paletteOf = (kind) => (FIELD_RGBA[kind] ? kind : kind === 'reach' ? 'beauty' : kind);
/** Legend classes of each field (the air legend shows the base shade of each kind; heavy shades share its word). */
const LEGEND = Object.freeze({ heat: [1, 2, 3, 4, 5], air: [1, 2, 4, 6], light: [1, 2, 3, 4], water: [1, 2, 3, 4], beauty: [1, 2, 3, 4], danger: [1, 2, 3], reach: [1, 2, 3, 4], power: [1, 2, 3, 4, 5], ores: [] });
/** Seconds between re-fills (C's layer re-fills only when the tick moved, too). */
const EVERY = Object.freeze({ heat: 0.5, air: 0.25, light: 0.25, water: 0.25, beauty: 1, danger: 0.5, reach: 1, power: 1, ores: 1 });
const ROOM_ROLES = Object.freeze(['bedroom', 'dining', 'kitchen', 'workshop', 'storeroom', 'infirmary', 'temple', 'tavern', 'tomb']);
// thresholds (heat in C; air and water from B's lines)
const HEAT = Object.freeze([0, 10, 22, 33]);
const BEAUTY = Object.freeze([0, 1, 3]);
const AIR_CLEAN = 32;

/** The reading of the last fill (one object, reused): the legend's second line. */
export const FIELD_STAT = { kind: null, z: -1, tick: -1, floor: 0, n: new Int32Array(16), lo: 0, hi: 0, worst: 0, worstK: '', worstI: -1, deep: 0, room: 0, roomB: 0, rooms: 0,
  nets: 0, make: 0, use: 0, over: 0 };
const roomMemo = new Map();

function reset(kind, z, s) {
  const st = FIELD_STAT;
  st.kind = kind; st.z = z; st.tick = s.tick; st.floor = 0; st.n.fill(0); st.lo = 1e9; st.hi = -1e9;
  st.worst = 0; st.worstK = ''; st.worstI = -1; st.deep = 0; st.room = 0; st.roomB = -1e9; st.rooms = 0;
  st.nets = 0; st.make = 0; st.use = 0; st.over = 0;
  return st;
}

/**
 * C8.7: the drive networks with their loads now (B's topology; the same make, use and load formulas as power.js, worked
 * out here so the UI never fills B's hourly cache). [{ parts, make, use, load }].
 */
export function powerLoads(s) {
  const nets = buildTopology(s), byId = new Map();
  for (const b of s.bld) if (b) byId.set(b.id, b);
  for (const n of nets) {
    let make = 0, use = 0;
    for (const id of n.sources) make += sourceMake(s, byId.get(id));
    for (const id of n.consumers) { const b = byId.get(id); use += b ? POWER[b.def].use | 0 : 0; }
    n.make = make; n.use = use;
    n.load = make > 0 ? Math.min(999, Math.floor((use * 100) / make)) : use > 0 ? 999 : 0;
  }
  return nets;
}
/** A network's class: 2 light (load <= 50 %), 3 near full (<= 100 %), 4 overloaded, 5 no drive (nothing turning). */
export const powerClass = (n) => (!n ? 1 : n.make <= 0 ? 5 : n.load <= 50 ? 2 : n.load <= 100 ? 3 : 4);

/** C8.7: every drive part on level z in its network's class (1 for a part in no network); the reading into FIELD_STAT. */
function fillPower(s, z, out, st) {
  const L = s.L, nets = powerLoads(s), of = new Map(), n = st.n;
  for (const net of nets) for (const id of net.parts) of.set(id, net);
  const here = new Set();
  for (const b of s.bld) {
    if (!b || (b.z | 0) !== z || !POWER[b.def] || b.st !== 'done') continue;
    const net = of.get(b.id) || null, c = powerClass(net), [x0, y0, x1, y1] = footprint(b);
    if (net) here.add(net);
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
      const p = y * W + x;
      if (!known(L, z * PLANE + p)) continue;
      if (!out[p]) n[c]++;
      out[p] = c;
    }
  }
  for (const net of here) { st.nets++; st.make += net.make; st.use += net.use; if (powerClass(net) === 4) st.over++; }
  return st;
}
/** An explored voxel (B's fog bitset: explored; `known` is the exposed-rock bitset). */
const known = (L, i) => !L.fog || getBit(L.fog, i) === 1;
/** Air class of three values (0 none): firedamp past the warn line first, then the worse of smoke and foul. */
function airClass(sm, fo, ga) {
  if (ga > AIR.levels.warn) return ga > AIR.levels.blast ? 7 : 6;
  const v = sm > fo ? sm : fo;
  if (v <= AIR_CLEAN) return 1;
  return sm >= fo ? (v > AIR.levels.worse ? 3 : 2) : (v > AIR.levels.worse ? 5 : 4);
}

/**
 * One class per tile of level z of the colony s into out (Uint8Array(PLANE), zeroed by the caller), and the level's
 * reading into FIELD_STAT. Pure reads; C's overlay layer calls it at most every EVERY[kind] seconds of a moving game.
 */
export function fillField(kind, s, z, out) {
  const st = reset(kind, z, s), L = s.L, rt = s.rt, base = z * PLANE, ter = L.terrain;
  const a = kind === 'air' || kind === 'danger' ? airOf(s) : null;
  const fl = L.fluid || null, n = st.n;
  if (kind === 'power') return fillPower(s, z, out, st);
  if (kind === 'air' && flowOn()) return fillAir(s, z, out, st);   // v0.10.2 FUI
  if (kind === 'ores') return fillOres(s, z, out, st);   // v0.9.8 ORE
  if (kind === 'beauty' || kind === 'reach') roomMemo.clear();
  if (kind === 'reach') { st.lo = 0; st.hi = 0; }   // rooms fully served, rooms lacking one or more
  for (let p = 0; p < PLANE; p++) {
    const i = base + p;
    if (!known(L, i)) continue;
    if (kind === 'water') {
      const f = fl ? fl[i] : 0, d = f & FL.DEPTH;
      if (!d) continue;
      const c = f & FL.EMBER ? 4 : d >= 4 ? 3 : d === 3 ? 2 : 1;
      out[p] = c; n[c]++; if (d > st.deep) st.deep = d;
      continue;
    }
    if (TER_FLOOR[ter[i]] !== 1) continue;
    st.floor++;
    let c = 0;
    if (kind === 'heat') {
      const v = tempAt(s, i);
      c = v < HEAT[0] ? 1 : v < HEAT[1] ? 2 : v < HEAT[2] ? 3 : v < HEAT[3] ? 4 : 5;
      if (v < st.lo) st.lo = v; if (v > st.hi) st.hi = v;
    } else if (kind === 'light') {
      c = (rt.light ? rt.light[i] : 0) + 1;
    } else if (kind === 'air') {
      if (!a) continue;
      const y = (p / W) | 0, cell = (z * CH + (y >> 4)) * CW + ((p % W) >> 4);
      const sm = a.smoke[cell], fo = a.foul[cell], ga = a.gas[cell];
      c = airClass(sm, fo, ga);
      const wk = ga > AIR.levels.warn ? ga + 256 : sm > fo ? sm : fo;   // firedamp past the warn line outranks the rest
      if (wk > st.worst) { st.worst = wk; st.worstK = ga > AIR.levels.warn ? 'gas' : sm >= fo ? 'smoke' : 'foul'; st.worstI = i; }
    } else if (kind === 'beauty') {
      const id = rt.room ? rt.room[i] : 0;
      if (!id) continue;
      let b = roomMemo.get(id);
      if (b === undefined) {
        let inf = null;
        try { inf = roomInfo(s, id); } catch (_) { inf = null; }
        b = inf ? inf.beautyAvg : null;
        roomMemo.set(id, b);
        if (b !== null) { st.rooms++; if (b > st.roomB) { st.roomB = b; st.room = id; } }
      }
      if (b === null) continue;
      c = b < BEAUTY[0] ? 1 : b < BEAUTY[1] ? 2 : b < BEAUTY[2] ? 3 : 4;
    } else if (kind === 'reach') {
      // C4.6b: the services in reach of the room (people/mood.js servicesAt: worked out once per room until it changes)
      const id = rt.room ? rt.room[i] : 0;
      if (!id) continue;
      let b = roomMemo.get(id);
      if (b === undefined) {
        let list = [];
        try { list = servicesAt(s, id); } catch (_) { list = []; }
        b = (list.includes('water') ? 1 : 0) + (list.some((k) => k === 'faith' || k.startsWith('faith:')) ? 1 : 0) + (list.includes('watch') ? 1 : 0);
        roomMemo.set(id, b);
        st.rooms++; if (b === 3) st.lo++; else st.hi++;
      }
      c = b + 1;
    } else if (kind === 'danger') {
      let d = 0;
      if (a) {
        const y = (p / W) | 0, cell = (z * CH + (y >> 4)) * CW + ((p % W) >> 4);
        const sm = a.smoke[cell], fo = a.foul[cell], ga = a.gas[cell];
        if (ga > AIR.levels.blast) d = 3;
        else if (sm > AIR.levels.worse || fo > AIR.levels.worse) d = 2;
        else if (sm > AIR.levels.bad || fo > AIR.levels.bad || ga > AIR.levels.warn) d = 1;
      }
      if (d < 3 && fl) { const f = fl[i]; if (f & FL.EMBER && f & FL.DEPTH) d = 3; else if ((f & FL.DEPTH) >= 4 && d < 2) d = 2; else if ((f & FL.DEPTH) >= 2 && d < 1) d = 1; }
      if (d < 2) { const v = tempAt(s, i); if (v <= -10 || v >= 45) d = 2; else if (v < 0 && d < 1) d = 1; }
      c = d;
    }
    if (c) { out[p] = c; n[c]++; }
  }
  if (kind === 'danger') {
    let fires = [];
    try { fires = fireTiles(s); } catch (_) { fires = []; }
    for (const i of fires) { const p = i - base; if (p < 0 || p >= PLANE) continue; if (out[p]) n[out[p]]--; out[p] = 3; n[3]++; }
  }
  return st;
}

/** The field spec handed to C's renderer (r.setOverlay('field', spec)); one per kind, made once. */
const SPECS = {};
export function fieldSpec(kind) {
  if (!LEGEND[kind]) return null;
  return SPECS[kind] || (SPECS[kind] = Object.freeze({ kind: paletteOf(kind), name: kind, every: EVERY[kind], fill: (s, z, out) => fillField(kind, s, z, out) }));
}

/** "the surface", "-3" or "the map" (D = 1). */
export function levelPhrase(z) {
  if (D <= 1) return say('ov.lv.map');
  return z === zS ? say('ov.lv.surface') : levelText(z);
}

/** Air source words for a cell: a smoky bench in it, else its room's use (" (forge)"); '' when nothing is named. */
function airSource(s, i, k) {
  if (i < 0) return '';
  const z = (i / PLANE) | 0, p = i - z * PLANE, x0 = ((p % W) >> 4) << 4, y0 = (((p / W) | 0) >> 4) << 4;
  if (k === 'smoke') {
    for (const b of s.bld) {
      if (!b || (b.z | 0) !== z || b.x < x0 || b.x >= x0 + 16 || b.y < y0 || b.y >= y0 + 16) continue;
      const base = String(b.def).split(':')[0];
      if (!AIR.smokeDefs.includes(base)) continue;
      const d = structDef(b.def);
      return ` (${(d && d.name ? d.name : base).toLowerCase()})`;
    }
  }
  if (k === 'gas') return '';
  const id = s.rt.room ? s.rt.room[i] : 0;
  if (id) { try { const inf = roomInfo(s, id); const r = inf && def('room', inf.role); if (r && r.name) return ` (${r.name.toLowerCase()})`; } catch (_) { /* no room data */ } }
  return '';
}

/** The legend's second line for kind on level z (from the last fill, else a fresh one for rooms). */
export function summaryLine(s, kind, z) {
  const lv = levelPhrase(z), st = FIELD_STAT;
  if (kind === 'wires' && flowOn() && powerOn(s)) {   // v0.10.2 FUI: the shafts' load is read here too
    const pw = st.kind === 'power' && st.z === z ? (st.nets ? word('ov.sum.power', { lv, n: st.nets, m: st.make, u: st.use, o: st.over }) : word('ov.sum.power.none', { lv })) : '';
    return wiresOffered(s) ? `${wiresSummary(s, z)} ${pw}`.trim() : pw;
  }
  if (kind === 'wires') return wiresSummary(s, z);   // v0.10.1 MUI
  if (kind === 'pipes') return pipesSummary(s);   // v0.10.2 FUI
  if (kind === 'rooms') {
    const R = s.rt.room, seen = new Set();
    if (R) for (let p = 0, b = z * PLANE; p < PLANE; p++) { const id = R[b + p]; if (id) seen.add(id); }
    return seen.size ? say('ov.sum.rooms', { n: seen.size, lv }) : say('ov.sum.rooms.none', { lv });
  }
  if (st.kind !== kind || st.z !== z) return '';
  const n = st.n;
  if (kind === 'air' && flowOn()) return airSummary(s, z, st, lv);   // v0.10.2 FUI
  if (kind === 'heat') return !st.floor ? say('ov.sum.none', { lv }) : st.lo === st.hi ? say('uiart.heatEven', { lv, t: st.lo }) : say('ov.sum.heat', { lv, lo: st.lo, hi: st.hi });
  if (kind === 'air') {
    if (!airOf(s)) return say('ov.sum.air.none');
    if (!st.floor || st.worstK === '' || (st.worstK !== 'gas' && st.worst <= AIR_CLEAN)) return say('ov.sum.air.clean', { lv });
    // v0.9.8: plain words, not the raw smoke number
    const v = st.worstK === 'gas' ? st.worst - 256 : st.worst;
    const how = st.worstK === 'gas' ? say('ov.air.how.gas') : say('ov.air.how.' + (v > AIR.levels.worse ? 3 : v > AIR.levels.bad ? 2 : 1));
    return say('ov.sum.air', { lv, how, what: say('ov.air.' + st.worstK), src: airSource(s, st.worstI, st.worstK) });
  }
  if (kind === 'light') return st.floor ? say('ov.sum.light', { lv, p: Math.round((n[1] * 100) / st.floor) }) : say('ov.sum.none', { lv });
  if (kind === 'water') {
    const wet = n[1] + n[2] + n[3] + n[4];
    if (!wet) return say('ov.sum.water.none', { lv });
    return n[4] ? say('ov.sum.water.ember', { lv, n: wet, e: n[4] }) : say('ov.sum.water', { lv, n: wet, d: st.deep });
  }
  if (kind === 'beauty') {
    if (!st.rooms || !st.room) return say('ov.sum.beauty.none', { lv });
    let role = '';
    try { const inf = roomInfo(s, st.room); const r = inf && def('room', inf.role); role = r && r.name ? r.name.toLowerCase() : inf ? inf.role : ''; } catch (_) { role = ''; }
    return say('ov.sum.beauty', { lv, role: role || say('ov.room.other').toLowerCase(), b: (Math.round(st.roomB * 10) / 10).toFixed(1) });
  }
  if (kind === 'reach') return st.rooms ? word('ov.sum.reach', { lv, a: st.lo, b: st.hi }) : word('ov.sum.reach.none', { lv });
  if (kind === 'power') return st.nets ? word('ov.sum.power', { lv, n: st.nets, m: st.make, u: st.use, o: st.over }) : word('ov.sum.power.none', { lv });
  if (kind === 'ores') {
    // v0.9.8 ORE: the known ore here, else the levels that have some
    let k = 0;
    for (let c = 1; c < ORE_PLAIN; c++) k += n[c];
    if (k) return t('ore.ov.sum', { n: k, lv });
    const zs = oreLevels(s);
    return t('ore.ov.none', { lv, where: zs.length ? t('ore.ov.elsewhere', { list: zs.slice(0, 5).map((x) => levelPhrase(x)).join(', ') }) : t('ore.ov.nowhere') });
  }
  if (kind === 'danger') return n[1] + n[2] + n[3] ? say('ov.sum.danger', { lv, d: n[3], x: n[2], r: n[1] }) : say('ov.sum.danger.none', { lv });
  return '';
}

/** The room uses on level z (in ROOM_ROLES order; 'hall' for any other), for the Rooms legend. */
function rolesOn(s, z) {
  const R = s.rt.room, ids = new Set(), roles = new Set();
  if (R) for (let p = 0, b = z * PLANE; p < PLANE; p++) { const id = R[b + p]; if (id) ids.add(id); }
  for (const id of ids) { let role = 'hall'; try { const inf = roomInfo(s, id); if (inf && ROOM_COLOUR[inf.role]) role = inf.role; } catch (_) { /* no room data */ } roles.add(ROOM_ROLES.includes(role) ? role : 'hall'); }
  return roles;
}
const ROOMS_FIRST = Object.freeze(['bedroom', 'dining', 'workshop', 'storeroom']);
/** The legend swatches of kind: [{ word, css }]. Rooms: the uses on level z of s (the four commonest when it has
 *  none), then Other, in C's outline colours. */
export function legendOf(kind, s = null, z = 0) {
  if (kind === 'rooms') {
    const on = s ? rolesOn(s, z) : new Set();
    const pick = on.size ? ROOM_ROLES.filter((r) => on.has(r)) : ROOMS_FIRST;
    const out = pick.map((r) => ({ word: (def('room', r) || {}).name || r, css: ROOM_COLOUR[r] }));
    if (!on.size || on.has('hall')) out.push({ word: say('ov.room.other'), css: ROOM_COLOUR.hall });
    return out;
  }
  if (kind === 'zones') return [];
  if (kind === 'wires') return flowOn() && s && powerOn(s) ? [...wiresLegend(), ...legendOf('power').filter((_, q) => q === 1 || q === 3 || q === 4)] : wiresLegend();   // v0.10.1 MUI; v0.10.2 FUI: the shafts' load under them
  if (kind === 'pipes') return pipesLegend();   // v0.10.2 FUI
  if (kind === 'air' && flowOn()) return airLegend().map((e) => ({ word: e.word, css: `rgb(${FIELD_RGBA.air[e.cls].slice(0, 3).join(', ')})` }));
  if (kind === 'ores') {
    // v0.9.8 ORE: the ores present on the view level (from the last fill), then plain rock
    const st = FIELD_STAT, out = [];
    if (st.kind === 'ores' && st.z === z) for (let c = 1; c < ORE_PLAIN; c++) if (st.n[c] && DEPOSITS[c]) out.push({ word: oreTitle(DEPOSITS[c]), css: oreColour(DEPOSITS[c]) });
    out.push({ word: t('ore.ov.plain'), css: 'rgb(40, 36, 50)' });
    return out;
  }
  const rgba = FIELD_RGBA[paletteOf(kind)];
  return (LEGEND[kind] || []).map((c) => ({ word: kind === 'heat' && ux2On() ? heatRangeWord(c) : word(`ov.c.${kind}.${c}`), css: `rgb(${rgba[c][0]}, ${rgba[c][1]}, ${rgba[c][2]})` }));
}

// ---- the sky chip ----------------------------------------------------------------------------------------------
const kindName = (k) => WEATHER_NAMES[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : '');
const fromWord = (f) => say('sky.from.' + (((f | 0) % 8) + 8) % 8);
const SIDE = Object.freeze(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']);
const WX_ICON = Object.freeze({ clear: 'wx.clear', rain: 'wx.rain', snow: 'wx.snow', storm: 'wx.storm', blizzard: 'wx.blizzard', fog: 'wx.fog', coldsnap: 'wx.coldsnap', drought: 'wx.drought', heatwave: 'wx.heatwave', ashfall: 'wx.ashfall' });
/** When a front arrives, in words: soon, by dawn, by midday, by afternoon, by dusk, tonight, tomorrow. */
export function whenWord(now, arrive) {
  const hrs = Math.ceil((arrive - now) / TICKS_PER_HOUR);
  if (hrs <= 1) return say('sky.when.soon');
  const hr = hourOf(arrive), today = dayOf(now), day = dayOf(arrive);
  const night = hr >= 21 || hr <= 4;
  if (day > today && !(day === today + 1 && hr <= 4)) return say('sky.when.tomorrow');
  return say('sky.when.' + (night ? 'tonight' : hr <= 8 ? 'dawn' : hr <= 12 ? 'midday' : hr <= 16 ? 'afternoon' : 'dusk'));
}
/** The chip: null on a v1 record (no chip), else { text, label, icon, tone, k, stage ('next' | 'now' | 'calm') }. */
export function skyView(s) {
  const w = weatherV2(s);
  if (!w) return null;
  const f = forecast(s);
  if (f && !f.now) {
    const k = kindName(f.k);
    return { stage: 'next', k: f.k, icon: WX_ICON[f.k] || 'forecast', tone: f.k === 'storm' || f.k === 'blizzard' ? 'warn' : '', text: say('sky.chip.next', { k, when: whenWord(s.tick, f.arrive) }), short: say('sky.chip.short', { k, n: f.hours }), label: say('sky.label.next', { k, from: fromWord(f.from), n: f.hours }) };
  }
  const k = weatherKind(s), left = f && f.now ? Math.max(1, Math.ceil((f.leave - s.tick) / TICKS_PER_HOUR)) : 0;
  const name = kindName(k), icn = w.cloud > 160 && k === 'clear' ? 'wx.cloud' : WX_ICON[k] || 'wx.clear';
  if (left && f.k === k) return { stage: 'now', k, icon: icn, tone: k === 'storm' || k === 'blizzard' ? 'warn' : '', text: say('sky.chip.now', { k: name, n: left }), short: say('sky.chip.short', { k: name, n: left }), label: say('sky.label.now', { k: name, n: left }) };
  return { stage: 'calm', k, icon: icn, tone: '', text: say('sky.chip.calm', { k: name }), label: say('sky.label.calm', { k: name }) };
}
const band = (v, cuts) => { let b = 0; for (const c of cuts) if (v > c) b++; return b; };
/** The Sky sheet's lines: [now, ground, next, advice]. */
export function skyLines(s) {
  const w = weatherV2(s);
  if (!w) return [];
  const k = weatherKind(s), f = forecast(s);
  const left = weatherHoursLeft(s);
  const out = [say('sky.now', { k: kindName(k), left: left > 0 ? say('sky.now.left', { n: left }) : '', wind: w.wind[1] < 30 ? say('sky.wind.0') : t('overlays.fromThe', { v1: say('sky.wind.' + band(w.wind[1], [30, 110, 175])), v2: fromWord(w.wind[0]) }) }),
    say('sky.ground', { snow: say('sky.snow.' + band(w.snow, [16, 96, 192])), wet: say('sky.wet.' + band(w.wet, [40, 96, 128])) })];
  if (f && f.now) out.push(say('sky.next.now', { k: kindName(f.k).toLowerCase(), from: fromWord(f.from), n: Math.max(1, Math.ceil((f.leave - s.tick) / TICKS_PER_HOUR)) }));
  else if (f) out.push(say('sky.next', { k: kindName(f.k), from: fromWord(f.from), n: f.hours, when: whenWord(s.tick, f.arrive), d: Math.max(1, Math.round((f.leave - f.arrive) / TICKS_PER_HOUR)) }));
  else out.push(say('sky.next.none'));
  const tipK = f ? f.k : k;
  if (has('sky.tip.' + tipK)) out.push(say('sky.tip.' + tipK));
  return out;
}

// ---- letters (text G) --------------------------------------------------------------------------------------------
/** A storm or blizzard letter from the 'forecast' event's data; null for other kinds. */
export function stormLetter(s, d, tick) {
  if (!d || (d.k !== 'storm' && d.k !== 'blizzard')) return null;
  const n = Math.max(1, Math.ceil((d.arrive - tick) / TICKS_PER_HOUR)), hrs = Math.max(1, Math.round((d.leave - d.arrive) / TICKS_PER_HOUR));
  const v = { from: fromWord(d.from), when: whenWord(tick, d.arrive), n, d: t('overlays.hour', { hrs, v1: hrs === 1 ? '' : 's' }) };
  return { id: `sky-${d.arrive}`, kind: 'incident', title: say(`letter.${d.k}.title`, v), text: say(`letter.${d.k}.text`, v), tick, read: false, data: { kind: 'incident', side: SIDE[((d.from | 0) % 8 + 8) % 8], front: d.k } };
}
const pointOf = (i) => { const z = (i / PLANE) | 0, p = i - z * PLANE; return { x: p % W, y: (p / W) | 0, z }; };
/** The blast letter from the 'firedamp' event's data. */
export function blastLetter(s, d, tick) {
  if (!d || !Number.isInteger(d.i)) return null;
  const pt = pointOf(d.i), lv = levelPhrase(pt.z);
  return { id: `blast-${tick}-${d.i}`, kind: 'incident', title: say('letter.blast.title', { lv }), text: say('letter.blast.text', { lv }), tick, read: false, data: { kind: 'incident', edge: pt } };
}
/** Air letters due now: foul air or firedamp past the bad line in a seen cell, once per level and kind (seen: Set). */
export function airLetters(s, seen, tick, quiet = false) {
  const a = airOf(s), out = [];
  if (!a) return out;
  const per = CW * CH, L = s.L;
  for (let c = 0; c < a.gas.length; c++) {
    const ga = a.gas[c], fo = a.foul[c];
    const k = ga > AIR.levels.blast ? 'gas' : fo > AIR.levels.worse ? 'foul' : null;
    if (!k) continue;
    const z = (c / per) | 0, key = k + z;
    if (seen.has(key)) continue;
    const r = c - z * per, x0 = (r % CW) << 4, y0 = ((r / CW) | 0) << 4;
    // a cell someone has seen: any known standing voxel in it (a 4 x 4 sample)
    let at = -1;
    for (let dy = 2; dy < 16 && at < 0; dy += 4) for (let dx = 2; dx < 16; dx += 4) { const x = x0 + dx, y = y0 + dy; if (x >= W || y >= H) continue; const i = z * PLANE + y * W + x; if (known(L, i) && TER_FLOOR[L.terrain[i]] === 1) { at = i; break; } }
    if (at < 0) continue;
    seen.add(key);
    if (quiet) continue;
    const lv = levelPhrase(z), v = k === 'gas' ? ga : fo;
    out.push({ id: `air-${k}-${z}-${tick}`, kind: 'incident', title: say(`letter.${k}.title`, { lv }), text: say(`letter.${k}.text`, { lv, v, src: k === 'foul' ? airSource(s, at, 'foul') : '' }), tick, read: false, data: { kind: 'incident', edge: pointOf(at) } });
  }
  return out;
}
/** Put a letter in the session's list (letters.js keeps it; the envelope alert reads unread()). */
export function postLetter(letters, rec, toast) {
  if (!letters || !rec) return false;
  const list = letters.list();
  if (list.some((x) => x.id === rec.id && x.kind === rec.kind)) return false;
  list.unshift(rec);
  while (list.length > 40) list.pop();
  if (toast) toast(say('letter.toast', { title: rec.title }));
  return true;
}

// ---- v0.9.7 UX (UX2): the legend's lines and the details sheet ----------------------------------------------------
/** The ids of the rooms on level z (id order). */
function roomsOnLevel(s, z) {
  const R = s.rt.room, ids = new Set();
  if (R) for (let p = 0, b = z * PLANE; p < PLANE; p++) { const id = R[b + p]; if (id) ids.add(id); }
  return [...ids].sort((a, b) => a - b);
}
/** UX2: the legend's plain lines for kind: [how it works, the comfort line or the flood line ...]. */
export function ux2LegendLines(s, kind) {
  if (kind === 'wires') return [t('mech2.ov.how')];   // v0.10.1 MUI
  if (kind === 'pipes') return [t('flow3.ov.how')];   // v0.10.2 FUI
  if (kind === 'air' && flowOn()) return [t('flow3.air.how')];
  const out = [explainLine('ov.' + kind)];
  if (kind === 'heat') out.push(t('ux2.ov.comfort', { c: (HEAT2_DATA && HEAT2_DATA.comfort) || 14 }));
  if (kind === 'water') { let w = null; try { w = floodWarningText(s); } catch (_) { w = null; } if (w) out.push(w.text); }
  return out;
}
/** UX2: the details sheet's lines for kind on level z (tap the legend): the reading, then room by room where it helps. */
export function overlayDetails(s, kind, z) {
  const out = [explainLine('ov.' + kind + '.more')];
  const sum = summaryLine(s, kind, z);
  if (sum) out.push(sum);
  const rooms = roomsOnLevel(s, z);
  if (kind === 'heat') {
    const rows = [];
    for (const id of rooms) { let inf = null; try { inf = roomTempInfo(s, id); } catch (_) { inf = null; } if (inf) rows.push([inf.temp, id]); }
    rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, id] of rows.slice(0, 6)) { let ln = ''; try { ln = roomTempLine(s, id); } catch (_) { ln = ''; } if (ln) out.push(ln); }
  } else if (kind === 'air') {
    const rows = [];
    for (const id of rooms) { let inf = null; try { inf = roomAirInfo(s, id); } catch (_) { inf = null; } if (inf && (inf.level !== 'clear' || inf.damp >= 60)) rows.push([-(inf.smoke + inf.damp), id]); }
    rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, id] of rows.slice(0, 6)) { let ln = ''; try { ln = roomAirLine(s, id); } catch (_) { ln = ''; } if (ln) out.push(ln); }
    if (!rows.length) out.push(t('ux2.ov.air.allClear'));
  } else if (kind === 'water') {
    let fl = [];
    try { fl = floodLines(s); } catch (_) { fl = []; }
    for (const f of fl.slice(0, 6)) out.push(f.text);
    if (!fl.length) out.push(t('ux2.ov.water.noFlood'));
    // v0.9.8: the Drain marks and who is bailing them
    let dr = [];
    try { dr = drainInfo(s); } catch (_) { dr = []; }
    for (const m of dr.slice(0, 4)) { try { out.push(drainLine(m)); } catch (_) { /* no line */ } }
  }
  return out;
}

/** UX2: flow arrows over the water on the view level while the Water overlay is on (a draw hook; UI only). */
function waterArrows(s, getZ) {
  return (g, st, view) => {
    const z = getZ(), fl = s.L.fluid;
    if (!fl || view.z < 0.6) return;
    const x0 = Math.max(0, Math.floor(view.x0 / TILE)), x1 = Math.min(W - 1, Math.ceil(view.x1 / TILE));
    const y0 = Math.max(0, Math.floor(view.y0 / TILE)), y1 = Math.min(H - 1, Math.ceil(view.y1 / TILE));
    g.save();
    g.strokeStyle = 'rgba(232, 246, 255, 0.85)'; g.lineWidth = 2; g.lineCap = 'round';
    let n = 0;
    for (let y = y0; y <= y1 && n < 600; y++) for (let x = x0; x <= x1 && n < 600; x++) {
      const i = z * PLANE + y * W + x;
      if (!(fl[i] & FL.DEPTH) || fl[i] & FL.EMBER) continue;
      let d = -1;
      try { d = flowDirAt(s, i); } catch (_) { d = -1; }
      if (d < 0 || d > 3) continue;
      n++;
      const cx = (x + 0.5) * TILE, cy = (y + 0.5) * TILE, dx = [0, 1, 0, -1][d], dy = [-1, 0, 1, 0][d], k = TILE * 0.28;
      g.beginPath();
      g.moveTo(cx - dx * k, cy - dy * k); g.lineTo(cx + dx * k, cy + dy * k);
      g.moveTo(cx + dx * k - (dx + dy) * k * 0.5, cy + dy * k - (dy - dx) * k * 0.5); g.lineTo(cx + dx * k, cy + dy * k);
      g.lineTo(cx + dx * k - (dx - dy) * k * 0.5, cy + dy * k - (dy + dx) * k * 0.5);
      g.stroke();
    }
    g.restore();
  };
}

// ---- the mount -------------------------------------------------------------------------------------------------
let last = null;
/** Tests: the mounted handle (UI memory only). */
export const overlaysDebug = () => last;

/**
 * Mount the sky chip, the overlay picker and the legend. hooks: { root, top, rail, ctx (openSheet, toast, z(),
 * letters), setOverlay(name, v), roomsBusy() (the shell's own rooms outline), poke() }.
 * Returns { box, sky, btn, pick, legend, frame(), layout(landscape), set(kind|null), current(), destroy() }.
 */
export function mountOverlays(hooks) {
  const { ctx } = hooks, s = ctx.s;
  const sky = h('button.ec-chip.ec-sky', { type: 'button', 'data-act': 'sky', hidden: true });
  const btn = h('button.ec-ov-btn', { type: 'button', 'data-act': 'overlay', 'aria-label': say('ov.button'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', html: icon('ov.heat') });
  const box = h('div.ec-sky-box', null, sky, btn);
  const pick = h('div.ec-ov-pick', { hidden: true, role: 'menu', 'aria-label': say('ov.button') });
  const legend = h('div.ec-ov-legend', { hidden: true, role: 'status', 'aria-live': 'polite' });
  hooks.root.append(box, pick, legend);
  const st = { kind: null, open: false, skyKey: '', minute: -1, hour: -1, z: -1, sumKey: '', land: false, seen: new Set(), roomMode: 'use', lastKind: 'heat' };
  let arrowHook = null;   // UX2: the water arrows' draw hook while Water is on
  /** UX2: the details sheet of the overlay on show. */
  function openDetails() {
    if (!st.kind) return;
    if (st.kind === 'ores') { openMinerals(ctx); return; }   // v0.9.8 ORE: the Minerals list is the details
    if (st.kind === 'wires') { wiresDetails(ctx); return; }   // v0.10.1 MUI
    if (st.kind === 'pipes') { pipesDetails(ctx); return; }   // v0.10.2 FUI
    if (st.kind === 'air' && flowOn()) { airDetails(ctx); return; }
    const z = ctx.z ? ctx.z() : 0, k = st.kind === 'rooms' && st.roomMode === 'quality' ? 'beauty' : st.kind;
    ctx.openSheet(ovName(st.kind), (el) => {
      el.classList.add('ec-ux2-ovsheet');
      for (const ln of overlayDetails(s, k, z)) el.append(h('p', { text: ln }));
    }, { detent: 'medium' });
  }

  function renderSky() {
    const v = skyView(s);
    const key = v ? `${v.text}|${v.label}|${v.tone}|${v.icon}` : '';
    if (key === st.skyKey) return false;
    st.skyKey = key;
    sky.hidden = !v;
    if (v) {
      sky.className = 'ec-chip ec-sky' + (v.tone ? ' ' + v.tone : '');
      sky.dataset.stage = v.stage; sky.dataset.k = v.k;
      sky.innerHTML = `${icon(v.icon)}<span class="ec-chip-t"></span>`;
      sky.querySelector('.ec-chip-t').textContent = v.text;
      sky.setAttribute('aria-label', v.label);
      // portrait: when the words would squeeze a colonist off the rail, the chip says "Storm 10h" (the label keeps all)
      if (!st.land && v.short && typeof innerWidth === 'number') {
        const room = innerWidth - box.getBoundingClientRect().width - 28;
        if (room < s.col.length * 48) sky.querySelector('.ec-chip-t').textContent = v.short;
      }
    }
    fitRail();
    return true;
  }
  /** Portrait: the colonist rail leaves room for the box at its right end (the rail collapses to +N, 11 item 27). */
  function fitRail() {
    if (!hooks.rail) return;
    if (st.land) { hooks.rail.style.paddingRight = ''; return; }
    const w = box.getBoundingClientRect().width;
    hooks.rail.style.paddingRight = w > 0 ? `${Math.ceil(w) + 12}px` : '';
  }
  function openSky() {
    ctx.openSheet(say('sky.title'), (el) => {
      el.classList.add('ec-sky-sheet');
      const lines = skyLines(s);
      lines.forEach((ln, k) => el.append(h('p' + (k === lines.length - 1 && k >= 3 ? '.ec-sky-tip' : ''), { text: ln })));
    }, { detent: 'medium' });
  }
  onTap(sky, () => { closePick(); openSky(); });

  function renderPick() {
    clear(pick);
    for (const k of [...overlaysFor(s), 'off']) {
      const on = k === 'off' ? st.kind === null : st.kind === k;
      const b = h('button' + (on ? '.on' : ''), { type: 'button', role: 'menuitemradio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'ov', 'data-ov': k },
        k === 'off' ? null : h('span', { html: ovIcon(k), 'aria-hidden': 'true' }), h('span', { text: k === 'off' ? word('ov.off') : ovName(k) }));
      onTap(b, () => { set(k === 'off' ? null : k); closePick(); });
      pick.append(b);
    }
  }
  function openPick() { st.open = true; renderPick(); pick.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
  function closePick() { if (!st.open) return; st.open = false; pick.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  // UX2: a long-press on the button turns the last overlay on or off at once (no picker)
  onTap(btn, () => { if (st.open) closePick(); else openPick(); }, ux2On() ? { longpress: () => { closePick(); set(st.kind ? null : st.lastKind); } } : undefined);
  // a touch anywhere else closes the picker (the touch still does what it does)
  const outside = (e) => { if (st.open && !pick.contains(e.target) && !btn.contains(e.target)) closePick(); };
  document.addEventListener('pointerdown', outside, true);

  function renderLegend(force = false) {
    if (!st.kind) { legend.hidden = true; st.sumKey = ''; document.body.classList.remove('ec-ovlg'); return; }
    const z = ctx.z ? ctx.z() : 0, sum = summaryLine(s, st.kind, z);
    const key = `${st.kind}|${z}|${sum}`;
    if (!force && key === st.sumKey) return;
    st.sumKey = key;
    clear(legend);
    const row = h('div.ec-ov-lg-row', null, h('span.ec-ov-lg-t', { text: ovName(st.kind) }),
      legendOf(st.kind === 'rooms' && st.roomMode === 'quality' ? 'beauty' : st.kind, s, z).map((e) => h('span.ec-ov-sw', null, h('i', { style: { background: e.css }, 'aria-hidden': 'true' }), h('span', { text: e.word }))));
    const x = h('button.ec-ov-x', { type: 'button', 'data-act': 'ov-off', 'aria-label': say('ov.close'), html: icon('x') });
    onTap(x, () => set(null));
    if (ux2On()) {
      // UX2: one plain line on how it works (and the comfort or flood line), a Rooms By use / By quality switch, and a
      // tap anywhere on the strip opens the details
      const lines = ux2LegendLines(s, st.kind);
      const body = h('div.ec-ov-lg-body.ec-ux2-lg', { role: 'button', tabindex: '0', 'data-act': 'ov-details', 'aria-label': t('ux2.ov.details', { name: ovName(st.kind) }) }, row,
        h('p.ec-ov-lg-sum.ec-ux2-how', { text: lines.join(' ') }), sum ? h('p.ec-ov-lg-sum', { text: sum }) : null);
      onTap(body, () => openDetails());
      const extra = [];
      if (st.kind === 'rooms') {
        const seg = h('div.ec-ux2-seg', { role: 'radiogroup', 'aria-label': ovName('rooms') });
        for (const m of ['use', 'quality']) {
          const b = h('button' + (st.roomMode === m ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': st.roomMode === m ? 'true' : 'false', 'data-act': 'ov-rooms-' + m, text: t('ux2.ov.rooms.' + m) });
          onTap(b, () => { st.roomMode = m; set('rooms'); });
          seg.append(b);
        }
        extra.push(seg);
      }
      if (st.kind === 'ores') {
        // v0.9.8 ORE: the other levels with known ore (a tap goes there), and the Minerals list
        const seg = h('div.ec-ux2-seg.ec-ore-lv', { role: 'group', 'aria-label': t('ore.ov.levels') });
        let zs = [];
        try { zs = oreLevels(s).filter((x) => x !== z); } catch (_) { zs = []; }
        for (const x of zs.slice(0, 4)) {
          const lb = h('button', { type: 'button', 'data-act': 'ov-ore-level', 'data-z': String(x), 'aria-label': t('ore.ov.tick', { v1: levelPhrase(x) }), text: x === zS ? t('levels.surface') : levelText(x) });
          onTap(lb, () => { if (ctx.setLevel) ctx.setLevel(x); });
          seg.append(lb);
        }
        const b = h('button', { type: 'button', 'data-act': 'ov-minerals', text: t('ore.min.open') });
        onTap(b, () => openMinerals(ctx));
        seg.append(b);
        extra.push(seg);
      }
      legend.append(body, ...extra, x);
    } else legend.append(h('div.ec-ov-lg-body', null, row, sum ? h('p.ec-ov-lg-sum', { text: sum }) : null), x);
    legend.dataset.ov = st.kind;
    legend.hidden = false;
    document.body.classList.add('ec-ovlg');
  }
  /** One overlay at a time (G24): the field or the rooms outline, never both. */
  function set(kind) {
    if (flowOn() && FOLDED[kind]) { if (kind === 'beauty') st.roomMode = 'quality'; kind = FOLDED[kind]; }   // v0.10.2 FUI: the old names still open
    const k = kind && overlaysFor(s).includes(kind) ? kind : null;
    st.kind = k;
    if (k) st.lastKind = k;
    const quality = k === 'rooms' && ux2On() && st.roomMode === 'quality';
    hooks.setOverlay('field', quality ? fieldSpec('beauty') : k === 'wires' && flowOn() && powerOn(s) ? fieldSpec('power') : k && k !== 'rooms' && k !== 'zones' ? fieldSpec(k) : null);
    if (!hooks.roomsBusy || !hooks.roomsBusy()) hooks.setOverlay('rooms', k === 'rooms');
    if (ux2On() && (!hooks.zonesBusy || !hooks.zonesBusy())) hooks.setOverlay('zones', k === 'zones');
    // UX2: flow arrows on the water
    if (arrowHook) { const j = BUS.draw.overlay.indexOf(arrowHook); if (j >= 0) BUS.draw.overlay.splice(j, 1); arrowHook = null; }
    if (k === 'water' && ux2On()) { arrowHook = waterArrows(s, () => (ctx.z ? ctx.z() : 0)); BUS.draw.overlay.push(arrowHook); }
    btn.classList.toggle('on', !!k);
    btn.innerHTML = ovIcon(k || 'heat');
    btn.setAttribute('aria-label', k ? `${say('ov.button')}: ${ovName(k)}` : say('ov.button'));
    if (st.open) renderPick();
    st.sumKey = '';
    renderLegend(true);
    if (hooks.poke) hooks.poke();
    // the legend's reading comes from the first fill: refresh once it has drawn
    setTimeout(() => renderLegend(), 120);
  }

  // letters: storm and blizzard fronts, blasts, foul air and firedamp
  const post = (rec) => postLetter(ctx.letters, rec, ctx.toast);
  const offs = [
    on('forecast', (e) => post(stormLetter(s, e.data, e.tick))),
    on('firedamp', (e) => post(blastLetter(s, e.data, e.tick))),
  ];
  airLetters(s, st.seen, s.tick, true);   // what is bad already sends nothing (the rising edge only)

  const api = {
    box, sky, btn, pick, legend,
    /** Per frame: cheap checks; the chip and the legend's reading move once a game minute or on a level change. */
    frame() {
      const m = Math.floor(s.tick / 10), z = ctx.z ? ctx.z() : 0;
      if (m !== st.minute || z !== st.z) {
        st.minute = m; st.z = z;
        renderSky();
        if (st.kind) renderLegend();
      }
      const hr = Math.floor(s.tick / TICKS_PER_HOUR);
      if (hr !== st.hour) { const first = st.hour < 0; st.hour = hr; for (const rec of airLetters(s, st.seen, s.tick, first)) post(rec); }
    },
    layout(land) {
      st.land = !!land;
      if (st.land && hooks.top) { const anchor = hooks.rail && hooks.rail.parentElement === hooks.top ? hooks.rail.nextSibling : null; hooks.top.insertBefore(box, anchor); }
      else if (box.parentElement !== hooks.root) hooks.root.insertBefore(box, pick);
      st.skyKey = ''; renderSky(); fitRail();
    },
    set, current: () => st.kind, isOpen: () => st.open, closePick, openSky,
    /** The rooms outline the shell should show when nothing of its own needs it. */
    roomsOn: () => st.kind === 'rooms',
    /** UX2: the Areas view wants the zones outline. */
    zonesOn: () => st.kind === 'zones',
    openDetails,
    destroy() { if (arrowHook) { const j = BUS.draw.overlay.indexOf(arrowHook); if (j >= 0) BUS.draw.overlay.splice(j, 1); arrowHook = null; } for (const f of offs) f(); document.removeEventListener('pointerdown', outside, true); box.remove(); pick.remove(); legend.remove(); document.body.classList.remove('ec-ovlg'); if (hooks.rail) hooks.rail.style.paddingRight = ''; if (last === api) last = null; },
  };
  last = api;
  renderSky();
  return api;
}
