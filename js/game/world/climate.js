// Heat, cold, light and clean air from machines (v0.11 COLD; docs/SYSTEMS-V10.md "How the
// modern age works"). Numbers and words: js/data/climate.js; the four rows: js/data/structures/utility.js.
//
// Each has one clear job. They run on current (world/current.js): at half their current they do half as much, and once a machine is at
// its number it only holds on and takes a tenth (bindNeed).
//   HEATER      warms the closed room it stands in to its number. No smoke, no fuel, no flame.
//   CHILLER     stands in a wall like a door does. It cools the room on the side it faces (b.rot) to its number and gives the heat off on
//               its other side: the next room grows a little warmer, or the open air does. It needs a coolant mixture
//               (colony/chemistry.js chemPct). It finds its own right way round when it is built; aim { id, turn: true } turns it.
//   GROW LAMP   fields and planter boxes in reach and in the same space grow with no sky, in any season, at full pace, while it is warm
//               enough there (world/plants.js LAMP_HOOK). No other field changes, and it is no light to see by.
//   COMPRESSOR  changes the bad air of its own space, and of every space a grille on its air pipe opens on, for clean. Smoke and firedamp
//               go only when the space has a way out to the sky. Miners within reach of it, or of such a grille, dig a third faster.
//
// HOW WARM. temperature.js works out every room as before; the machines then bring it towards their numbers, as far as their power
// goes (climateHeat). power is in heat units like a fire's, spread over the room's tiles and cut by its leaks, so a big or an open room
// needs more. A machine comes up to its power bit by bit (`pull`), and what it did fades bit by bit when the current goes: a small
// closed store keeps its cold for hours. Everything comes from the saved record, so rt.roomTemp and rt.heat are always what a rebuild
// from the save gives (C13). A hold with none of the four has no record, and nothing here runs.
//
// Saved: s.colony.climate { v: 1, m: [[bId, number set, current percent at the last look, pull 0-100 (a lamp: its light), 0 at work |
// 1 at its number | 2 nothing to do or it cannot, 1 once its turn is settled]] } by bId (save/fields.js). No RNG; id order everywhere.
//
// READS (pure; the screen's too)
//   aimOf(s, b)            the number set (C) of a heater or chiller, planned ones too; null for anything else
//   aimRange(s, b)         { min, max, step, def } or null
//   climateState(s, b)     { aim, now (C; a compressor: percent of clean air), pct (how hard it works, 0-100), words (one plain line) } or null
//   climateWhy(s, b)       null | { key: 'climate.why.<x>', args, fix, text }; current.js currentWhy speaks first
//   compressorReach(s, b)  { x, y, z, r, on, miners, grilles: [bId], spots: [{ x, y, z, r }] } or null
//   lampTiles(s, b)        the field tiles in a lamp's reach          lampAt(s, i)  -1 no lamp reaches voxel i, else its light 0-100
//   sidesOf(s, b)          { front, back } voxels of a chiller (-1: off the map)     turnable(s, b)  a closed room on each side: it may cool either
// COMMAND  aim { id, to?: C, turn?: true }      setAim(s, b, n) the same from the sim (the control desk)

import { W, H, PLANE, DX4, DY4, TER_OPAQUE, tileOfW } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { CLIMATE as CL, CLIMATE_WORDS as WD } from '../../data/climate.js';
import { HEAT2 } from '../../data/heat2.js';
import { structDef, hasFlag, plantDef } from './defs.js';
import { getKey, putKey, dropKey, worldRec } from './worldrec.js';
import { tempAt } from './terrain.js';
import { tempLimits, tempFresh, CLIMATE_HOOK } from './temperature.js';
import { gasUnits, addGas, takeGas, gasAt, nodeOf, volumeOf, gasWayOut } from './gas.js';
import { AIR_HOOK, airPorts } from './pipes.js';
import { LAMP_HOOK } from './plants.js';
import { DRILL_HOOK, ensureAtm2Hook } from './atmos2.js';
import { bindNeed, currentOf, currentStale, currentWhy } from './current.js';
/** What a mixture does in a chiller: colony/index.js puts chemPct (colony/chemistry.js) here, so nothing is imported in a circle. Unset: no coolant. */
export const COOL_CHEM = { pct: null };

const DEFS = Object.freeze(['heater', 'chiller', 'growlamp', 'compressor']);
const LOCKED = 2;                          // world/mechanisms.js GATE.LOCKED: a lever, a sensor or a rule holds it still
const AIM = 1, CUR = 2, PULL = 3, REST = 4, SET = 5;   // the places of a line
const WORKS = 0, HOLDS = 1, IDLE = 2;
/** Tests: stand-ins for the current and the coolant (null: the real ones). */
const X = { current: null, coolant: null };
export function bindClimate({ current = null, coolant = null } = {}) { X.current = current; X.coolant = coolant; }
const curOf = (s, b) => Math.max(0, Math.min(100, (X.current ? X.current(s, b) : currentOf(s, b)) | 0));
const coolOf = (s, b) => Math.max(0, (X.coolant ? X.coolant(s, b) : COOL_CHEM.pct ? COOL_CHEM.pct(s, b, 'coolant') : 0) | 0);

const rec = (s) => (s && s.colony && s.colony.climate) || null;
export const isClimate = (b) => !!b && DEFS.includes(b.def);
const rowOf = (s, b) => { const r = rec(s); return r && b ? getKey(r.m, b.id) : null; };
const bldOf = (s, b) => (b && typeof b === 'object' ? b : Number.isInteger(b) && b >= 0 && b < s.bld.length ? s.bld[b] : null);
const done = (b) => !!b && b.st === 'done';
const held = (s, b) => { const e = getKey(worldRec(s).mech, b.id); return !!e && e.length < 3 && e[1] === LOCKED; };
const vox = (b) => (b.z | 0) * PLANE + b.y * W + b.x;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));
const many = (o, n) => fill(n === 1 ? o.one : o.other, { n });
const why = (k, args = {}, fix = null) => ({ key: `climate.why.${k}`, args, fix, text: fill(WD.why[k], args) });
const span = (b) => CL[b.def] && CL[b.def].max !== undefined ? CL[b.def] : null;   // a heater's or a chiller's numbers

// ---- the number ------------------------------------------------------------------------------------------------------------
export function aimRange(s, b) { const o = bldOf(s, b), q = o ? span(o) : null; return q ? { min: q.min, max: q.max, step: q.step, def: q.def } : null; }
export function aimOf(s, b) { const o = bldOf(s, b), q = o ? span(o) : null, e = q ? rowOf(s, o) : null; return q ? (e ? e[AIM] : q.def) : null; }
export function setAim(s, b, n) {
  const o = bldOf(s, b), q = o ? span(o) : null, e = q ? rowOf(s, o) : null;
  if (!q) return { ok: false, reason: 'aim: it has no number to set' };
  if (!e) return { ok: false, reason: 'aim: it is not built yet' };
  const v = Math.max(q.min, Math.min(q.max, Math.trunc(n)));
  if (v !== e[AIM]) { e[AIM] = v; s.rt.dirty.temperature = true; }
  return { ok: true, aim: v };
}
function aimCmd(s, c) {
  const b = bldOf(s, c.id);
  if (!b || !isClimate(b)) return { ok: false, reason: 'aim: not a heater or a chiller' };
  if (c.turn) {
    const e = rowOf(s, b);
    if (b.def !== 'chiller' || !e) return { ok: false, reason: 'aim: it does not turn' };
    b.rot = ((b.rot | 0) + 2) & 3; e[SET] = 1;
    s.rt.dirty.temperature = true;
  }
  return c.to === undefined || c.to === null ? { ok: true } : setAim(s, b, c.to);
}

// ---- the rooms' warmth -------------------------------------------------------------------------------------------------------
/** The voxel beside i on side d, or -1. */
function side(i, d) { const x = i % W + DX4[d], y = (((i % PLANE) / W) | 0) + DY4[d]; return x < 0 || y < 0 || x >= W || y >= H ? -1 : i + DY4[d] * W + DX4[d]; }
export function sidesOf(s, b) { const i = vox(b), k = (b.rot | 0) & 3; return { front: side(i, k), back: side(i, (k + 2) & 3) }; }
export function turnable(s, b) {
  const o = bldOf(s, b), r = s.rt.room;
  if (!done(o) || o.def !== 'chiller' || !r) return false;
  const { front, back } = sidesOf(s, o);
  return front >= 0 && back >= 0 && r[front] > 0 && r[back] > 0 && r[front] !== r[back];
}
/** A wall, rock, a window or a door fills voxel j: no room to cool, and nowhere for heat to go. */
function shut(s, j, occ) {
  if (j < 0 || TER_OPAQUE[s.L.terrain[j]]) return true;
  const o = occ[j] >= 0 ? s.bld[occ[j]] : null, d = done(o) ? structDef(o.def) : null;
  return !!d && (hasFlag(d, 'wall') || hasFlag(d, 'door') || hasFlag(d, 'window'));
}
/** What is wrong with where chiller b stands: a key of WD.why, or null. */
function stand(s, b, room, occ) {
  const { front, back } = sidesOf(s, b), a = front < 0 ? 0 : room[front], z = back < 0 ? 0 : room[back];
  if (!a) return shut(s, front, occ) ? 'front' : z ? 'turned' : 'noRoom';
  if (a === z) return 'sameRoom';
  return shut(s, back, occ) ? 'behind' : null;
}
const sizeOf = (rooms, id) => Math.max(rooms[id].n, 6);
/** Degrees `heat` units make in room id, after what leaks out. */
const degOf = (heat, rooms, id, leak) => Math.trunc((Math.trunc(Math.trunc((heat * HEAT2.gainPct) / 100) / sizeOf(rooms, id)) * (100 - (leak[id] | 0))) / 100);
/** What a machine that must bring `need` degrees and could bring `cap` does at pull p. */
const gotOf = (need, cap, p) => (need <= 0 ? 0 : Math.min(need, Math.trunc((cap * p) / 100)));

// What the last build of rt.roomTemp found, by that array (it is replaced, never changed): { m: bId -> line, r: roomId -> [{ def, n,
// heat, c }] }. line: { room, base (C without this machine), need, cap, got, why, back (the room behind, 0 the open), gives (C there) }.
const FACTS = new WeakMap();
const factsOf = (s) => {
  const T = s.rt && s.rt.roomTemp;
  if (!T) return null;
  let f = FACTS.get(T);
  if (!f && rec(s)) { const t = tempFresh(s); f = FACTS.get(t.roomTemp) || null; if (f) FACTS.set(T, f); }
  return f || null;
};
/**
 * The machines' part of a temperature build: T holds each room's temperature without them and becomes the true one; heat is the
 * open air's. A pure function of the saved record, the rooms and T.
 */
function climateHeat(s, room, rooms, T, leak, heat, occ) {
  const F = { m: new Map(), r: new Map() }, lim = tempLimits(), d = new Map(), cold = [], warm = [];
  FACTS.set(T, F);
  for (const e of rec(s).m) {
    const b = s.bld[e[0]];
    if (!done(b)) continue;
    if (b.def === 'chiller') {
      const w = stand(s, b, room, occ), q = sidesOf(s, b);
      if (w) { F.m.set(b.id, { room: 0, base: 0, need: 0, cap: 0, got: 0, why: w, back: 0, gives: 0 }); continue; }
      cold.push({ b, e, id: room[q.front], back: q.back, bid: room[q.back] });
    } else if (b.def === 'heater') {
      const id = room[vox(b)];
      if (!id || !rooms[id]) { F.m.set(b.id, { room: 0, base: 0, need: 0, cap: 0, got: 0, why: 'open', back: 0, gives: 0 }); continue; }
      warm.push({ b, e, id });
    }
  }
  if (!cold.length && !warm.length) return;
  const at = (id) => T[id] + (d.get(id) || 0), add = (id, c) => { if (c) d.set(id, (d.get(id) || 0) + c); };
  const note = (id, def, c, units) => { if (!c) return; let l = F.r.get(id); if (!l) F.r.set(id, l = []); let g = l.find((x) => x.def === def && x.c < 0 === c < 0); if (!g) l.push(g = { def, n: 0, heat: 0, c: 0 }); g.n++; g.c += c; g.heat += units; };
  // 1. what the chillers move warms the far side: worked out from the rooms as they are without machines
  const done1 = new Map();
  for (const m of cold) {
    const need = T[m.id] - (done1.get(m.id) || 0) - m.e[AIM], c = gotOf(need, degOf(CL.chiller.power, rooms, m.id, leak), m.e[PULL]);
    done1.set(m.id, (done1.get(m.id) || 0) + c);
    m.units = c ? Math.min(CL.chiller.power, Math.ceil((c * sizeOf(rooms, m.id) * 10000) / (HEAT2.gainPct * Math.max(1, 100 - (leak[m.id] | 0))))) : 0;
    m.gives = 0;
    if (!m.units) continue;
    if (m.bid && rooms[m.bid]) {
      m.gives = Math.max(0, Math.min(degOf(m.units, rooms, m.bid, leak), CL.chiller.hotMax, CL.chiller.hotTo - at(m.bid)));
      add(m.bid, m.gives); note(m.bid, 'chiller', m.gives, m.units);
    } else {
      const o = CL.chiller.out, c2 = Math.min(o.max, Math.trunc(m.units / o.per)), z = ((m.back / PLANE) | 0) * PLANE, x0 = m.back % W, y0 = ((m.back % PLANE) / W) | 0;
      m.gives = c2;
      if (c2) for (let y = Math.max(0, y0 - o.r); y <= Math.min(H - 1, y0 + o.r); y++) for (let x = Math.max(0, x0 - o.r); x <= Math.min(W - 1, x0 + o.r); x++) {
        const i = z + y * W + x;
        if (!room[i] && !TER_OPAQUE[s.L.terrain[i]]) heat[i] = Math.min(127, heat[i] + c2);
      }
    }
  }
  // 2. the heaters, 3. the chillers: each finds the room as those before it left it
  for (const [list, sg] of [[warm, 1], [cold, -1]]) for (const m of list) {
    const base = at(m.id), need = (m.e[AIM] - base) * sg, cap = degOf(CL[m.b.def].power, rooms, m.id, leak), got = gotOf(need, cap, m.e[PULL]);
    add(m.id, got * sg);
    F.m.set(m.b.id, { room: m.id, base, need, cap, got, why: null, back: m.bid | 0, gives: m.gives | 0 });
    note(m.id, m.b.def, got * sg, got ? Math.trunc((CL[m.b.def].power * m.e[PULL]) / 100) * sg : 0);
  }
  for (const [id, c] of d) { const v = T[id] + c; T[id] = v < lim.min ? lim.min : v > lim.max ? lim.max : v; }
}
/** roomTempInfo's room r with what the machines do in it: a source line each kind (a chiller's own room: below 0). */
function climateInfo(s, id, r) {
  const F = factsOf(s), l = F && F.r.get(id);
  if (!l) return;
  const lim = tempLimits();
  let c = 0;
  for (const g of l) { r.sources.push({ kind: 'machine', def: g.def, n: g.n, heat: g.heat, c: g.c }); c += g.c; }
  r.temp = Math.max(lim.min, Math.min(lim.max, r.temp + c));
}
/** The temperature of the machine-cooled room voxel i lies in, or null: water pipes there keep the frost rules (pipes.js). */
function chilledAt(s, i) {
  const F = rec(s) ? factsOf(s) : null, id = F && F.r.size ? s.rt.room[i] : 0, l = id ? F.r.get(id) : null;
  return l && l.some((g) => g.def === 'chiller' && g.c < 0) ? s.rt.roomTemp[id] : null;
}

// ---- grow lamps ------------------------------------------------------------------------------------------------------------
const sameSpace = (s, i, j) => (s.rt.room ? s.rt.room[i] === s.rt.room[j] : true);
/** The lamps whose reach touches the box on level z: [bId, x, y, voxel, light], or null when the hold has none. */
function lampsNear(s, x0, y0, x1, y1, z) {
  const r = rec(s);
  if (!r) return null;
  let out = null;
  for (const e of r.m) {
    const b = s.bld[e[0]];
    if (!b || b.def !== 'growlamp') continue;
    if (!out) out = [];
    if ((b.z | 0) !== z || !done(b) || b.x + CL.growlamp.r < x0 || b.x - CL.growlamp.r > x1 || b.y + CL.growlamp.r < y0 || b.y - CL.growlamp.r > y1) continue;
    out.push([b.id, b.x, b.y, vox(b), e[PULL]]);
  }
  return out;
}
/** The light lamps `l` give voxel i: -1 none reaches it, else 0-100. */
function lightOf(s, l, i) {
  let v = -1;
  if (l) { const x = i % W, y = ((i % PLANE) / W) | 0; for (const q of l) if (q[4] > v && Math.abs(q[1] - x) <= CL.growlamp.r && Math.abs(q[2] - y) <= CL.growlamp.r && sameSpace(s, q[3], i)) v = q[4]; }
  return v;
}
export function lampAt(s, i) { const x = i % W, y = ((i % PLANE) / W) | 0; return lightOf(s, lampsNear(s, x, y, x, y, (i / PLANE) | 0), i); }
/** The grow zone tiles in lamp b's reach (planned lamps too), and how many of them grow something now. */
function fieldOf(s, b) {
  const R = CL.growlamp.r, z = (b.z | 0) * PLANE, own = vox(b), out = [], grow = new Set();
  let busy = 0;
  for (const q of s.zones) if (q && q.type === 'grow') grow.add(q.id);
  for (let y = Math.max(0, b.y - R); y <= Math.min(H - 1, b.y + R); y++) for (let x = Math.max(0, b.x - R); x <= Math.min(W - 1, b.x + R); x++) {
    const i = z + y * W + x;
    if (!s.L.zone[i] || !grow.has(s.L.zone[i]) || !sameSpace(s, own, i)) continue;
    out.push(i);
    if (s.L.plant[i] && s.L.growth[i] < 255) busy++;
  }
  return { tiles: out, busy };
}
export const lampTiles = (s, b) => { const o = bldOf(s, b); return o && o.def === 'growlamp' ? fieldOf(s, o).tiles : []; };
/** The coldest number the crops in the lamp's field cannot do with: { now, tiles } when some cannot grow, or null. */
function tooCold(s, tiles) {
  for (const i of tiles) { const q = s.zones.find((o) => o && o.id === s.L.zone[i]), d = s.L.plant[i] ? plantDef(s.L.plant[i]) : q && q.crop ? LAMP_HOOK.crop(q.crop) : null; if (d && d.minTemp !== undefined && tempAt(s, i) < d.minTemp) return tempAt(s, i); }
  return null;
}

// ---- compressed air --------------------------------------------------------------------------------------------------------
/** Where compressor b's air comes out: its own middle, then the grilles on its pipe. */
function mouths(s, b) { const p = airPorts(s, b); return { own: vox(b), grilles: p.grilles, has: p.has }; }
const badOf = (s, i, way) => gasUnits(s, i, 'foul') + (way ? gasUnits(s, i, 'smoke') + gasUnits(s, i, 'firedamp') : 0);
/** Change up to `n` units of bad air at voxel i for clean. Returns what is left of n. */
function freshen(s, i, n) {
  const way = gasUnits(s, i, 'smoke') + gasUnits(s, i, 'firedamp') > 0 && gasWayOut(s, i);
  let got = 0;
  for (const g of way ? ['foul', 'smoke', 'firedamp'] : ['foul']) if (n > got) got += takeGas(s, i, g, Math.min(n - got, gasUnits(s, i, g)));
  if (got) addGas(s, i, 'air', got);
  n -= got;
  if (n > 0) {   // thin air is topped up
    const a = gasAt(s, i), id = nodeOf(s, i);
    if (a && a.pressure < 98 && id) { const q = Math.min(n, Math.trunc((volumeOf(s, id) * 10000 * (100 - a.pressure)) / 100)); if (q > 0) { addGas(s, i, 'air', q); n -= q; } }
  }
  return n;
}
/** Percent of the air at voxel i that is not clean. */
const badPct = (s, i) => { const a = gasAt(s, i); return a ? Math.min(100, (a.foul | 0) + (a.smoke | 0) + (a.firedamp | 0) + (a.steam | 0)) : 0; };
/** The compressors that run now: [b, percent], read once a tick by whoever digs. */
let RUN = { s: null, t: -1, l: null };
function running(s) {
  if (RUN.s === s && RUN.t === s.tick) return RUN.l;
  const l = [];
  for (const e of rec(s) ? rec(s).m : []) { const b = s.bld[e[0]]; if (done(b) && b.def === 'compressor' && e[CUR] > 0) l.push([b, e[CUR], spotsOf(s, b)]); }
  RUN = { s, t: s.tick, l };
  return l;
}
function spotsOf(s, b, m = mouths(s, b)) {
  const out = [{ x: b.x, y: b.y, z: b.z | 0, r: CL.compressor.r }];
  for (const id of m.grilles) { const g = s.bld[id]; if (g) out.push({ x: g.x, y: g.y, z: g.z | 0, r: CL.compressor.grilleR }); }
  return out;
}
const inSpot = (q, x, y, z) => q.z === z && Math.abs(q.x - x) <= q.r && Math.abs(q.y - y) <= q.r;
/** How much faster col digs now, percent (0 with no compressor in reach). */
function drillPct(s, col) {
  if (!rec(s)) return 0;
  const l = running(s);
  if (!l.length) return 0;
  const x = tileOfW(col.x), y = tileOfW(col.y), z = col.z | 0;
  let p = 0;
  for (const [, cur, spots] of l) if (cur > p && spots.some((q) => inSpot(q, x, y, z))) p = cur;
  return Math.trunc((CL.compressor.drill * p) / 100);
}
export function compressorReach(s, b) {
  const o = bldOf(s, b);
  if (!o || o.def !== 'compressor') return null;
  const m = mouths(s, o), spots = spotsOf(s, o, m), e = rowOf(s, o);
  let miners = 0;
  for (const c of s.col) {
    const j = c && !(c.hp && c.hp.dead) ? c.job : null, t = j && j.toils ? j.toils[j.i] : null;
    if (j && (j.toils || []).some((q) => q.sk === 'mining') && spots.some((q) => inSpot(q, tileOfW(c.x), tileOfW(c.y), c.z | 0)) && t) miners++;
  }
  return { x: o.x, y: o.y, z: o.z | 0, r: CL.compressor.r, on: !!e && e[CUR] > 0, miners, grilles: m.grilles, spots };
}

// ---- the tick ----------------------------------------------------------------------------------------------------------------
/** A chiller just built looks for its right way round: what it was given if that works, else the first turn that does. */
function settle(s, b, e) {
  const was = b.rot | 0;
  for (const k of [0, 2, 1, 3]) {
    b.rot = (was + k) & 3;
    if (stand(s, b, s.rt.room, s.rt.occ) === null) { e[SET] = 1; if (k) s.rt.dirty.temperature = true; return k > 0; }
  }
  b.rot = was;
  return false;
}
const rest = (s, e, v) => { if (e[REST] !== v) { e[REST] = v; if (!X.current) currentStale(s); } };
function lookHeat(s, b, e) {
  const f = factsOf(s), g = f && f.m.get(b.id);
  if (b.def === 'chiller' && !e[SET] && settle(s, b, e)) return;
  if (!g) { s.rt.dirty.temperature = true; return; }
  const cur = held(s, b) ? 0 : curOf(s, b), mix = b.def === 'chiller' ? coolOf(s, b) : 100, want = g.why ? 0 : Math.min(100, Math.trunc((cur * mix) / 100));
  e[CUR] = cur;
  e[PULL] = e[PULL] < want ? Math.min(want, e[PULL] + CL.up) : Math.max(want, e[PULL] - CL.down);
  const got = gotOf(g.need, g.cap, e[PULL]);
  if (got !== g.got) s.rt.dirty.temperature = true;
  rest(s, e, g.why || !mix ? IDLE : cur && got >= g.need ? HOLDS : WORKS);
}
function lookLamp(s, b, e) {
  e[CUR] = held(s, b) ? 0 : curOf(s, b);
  e[PULL] = e[CUR];
  rest(s, e, fieldOf(s, b).busy ? WORKS : HOLDS);
}
function lookAir(s, b, e) {
  e[CUR] = held(s, b) ? 0 : curOf(s, b);
  e[PULL] = e[CUR];
  if (!e[CUR]) { rest(s, e, WORKS); return; }
  const m = mouths(s, b), seen = new Set();
  let n = Math.trunc((CL.compressor.clean * CL.every * e[CUR]) / (TICKS_PER_HOUR * 100)), calm = true;
  for (const i of [m.own, ...m.grilles.map((id) => AIR_HOOK.tile(s, s.bld[id]))]) {
    const id = nodeOf(s, i);
    if (!id || seen.has(id)) continue;   // the sky needs none
    seen.add(id);
    if (n > 0) n = freshen(s, i, n);
    if (calm && badOf(s, i, true) * 1000 > CL.compressor.calm * volumeOf(s, id) * 10000) calm = false;
  }
  rest(s, e, calm ? HOLDS : WORKS);
}
/** Slot 'mechanisms': heaters, chillers and lamps look round together, compressors each in its turn. Nothing in a hold with none. */
export function climateSystem(s) {
  const r = rec(s);
  if (!r) return;
  const all = s.tick % CL.every === 0;
  for (const e of r.m) {
    const b = s.bld[e[0]];
    if (!done(b)) continue;
    if (b.def === 'compressor') { if ((s.tick + b.id * 7) % CL.every === 0) lookAir(s, b, e); } else if (all) { if (b.def === 'growlamp') lookLamp(s, b, e); else lookHeat(s, b, e); }
  }
}
/** What machine b asks of its current, percent of its need (current.js bindNeed). */
export const needPct = (s, b) => { const e = rowOf(s, b); return !e || e[REST] === WORKS ? 100 : e[REST] === HOLDS ? CL.quiet : 0; };

// ---- what it says -------------------------------------------------------------------------------------------------------------
/** Is machine b as good as it gets with the current it has (it has come all the way up)? */
const upNow = (s, b, e) => e[PULL] >= Math.min(100, Math.trunc((e[CUR] * (b.def === 'chiller' ? coolOf(s, b) : 100)) / 100));
export function climateState(s, b) {
  const o = bldOf(s, b);
  if (!isClimate(o)) return null;
  const e = done(o) ? rowOf(s, o) : null, aim = aimOf(s, o), N0 = WD.now;
  if (!e) return { aim, now: null, pct: 0, words: '' };
  const pct = !e[CUR] || e[REST] === IDLE ? 0 : e[REST] === HOLDS ? Math.min(CL.quiet, e[CUR]) : e[CUR];
  if (o.def === 'growlamp') {
    const f = fieldOf(s, o);
    return { aim, now: tempAt(s, vox(o)), pct, words: !e[CUR] ? N0.off : f.busy || !f.tiles.length ? many(N0.lamp, f.tiles.length) : N0.lampRest };
  }
  if (o.def === 'compressor') {
    const m = mouths(s, o);
    let bad = badPct(s, m.own);
    for (const id of m.grilles) bad = Math.max(bad, badPct(s, AIR_HOOK.tile(s, s.bld[id])));
    return { aim, now: 100 - bad, pct, words: !e[CUR] ? N0.off : bad > 2 ? fill(N0.airUp, { bad }) : m.grilles.length ? many(N0.airPipe, m.grilles.length) : N0.air };
  }
  const F = factsOf(s), g = F && F.m.get(o.id);
  if (!g || g.why) return { aim, now: null, pct: 0, words: N0.off };
  const now = s.rt.roomTemp[g.room], k = o.def === 'heater' ? 'heat' : 'cold';
  if (!pct) return { aim, now, pct, words: fill(N0.offAt, { now }) };
  return { aim, now, pct, words: fill(g.need <= 0 ? N0[k + 'Rest'] : g.got >= g.need && now === aim ? N0[k] : N0[k + 'Up'], { now, aim }) };
}
export function climateWhy(s, b) {
  const o = bldOf(s, b), e = done(o) && isClimate(o) ? rowOf(s, o) : null;
  if (!e) return null;
  if (held(s, o)) return why('held');
  if (o.def === 'heater' || o.def === 'chiller') {
    const F = factsOf(s), g = F && F.m.get(o.id);
    if (!g) return null;
    if (g.why) return why(g.why, {}, g.why === 'turned' ? 'turn' : null);
    if (o.def === 'chiller' && !coolOf(s, o)) return why('coolant', {}, 'coolant');
    if (!curOf(s, o)) return (!X.current && currentWhy(s, o)) || why('noCurrent');
    const now = s.rt.roomTemp[g.room];
    if (g.need > g.got && e[CUR] && upNow(s, o, e)) return g.need > g.cap ? why('weak', { now }) : why('power', { aim: e[AIM] });
    return g.got > 0 && g.got >= g.need && (o.def === 'heater' ? now < e[AIM] : now > e[AIM]) ? why('against') : null;
  }
  if (!curOf(s, o)) return (!X.current && currentWhy(s, o)) || why('noCurrent');
  if (o.def === 'growlamp') {
    const f = fieldOf(s, o);
    if (!f.tiles.length) return why('noField');
    const c = tooCold(s, f.tiles);
    return c === null ? null : why('cold', { now: c }, 'heater');
  }
  const m = mouths(s, o);
  if (m.has) return why('pipe', { has: m.has });
  for (const i of [m.own, ...m.grilles.map((id) => AIR_HOOK.tile(s, s.bld[id]))]) {
    const a = gasAt(s, i);
    if (!a || !a.node || gasWayOut(s, i)) continue;
    const gas = a.firedamp > 2 ? 'firedamp' : a.smoke > 2 ? 'smoke' : null;
    if (gas) return why('noWay', { gas: WD.gas[gas] });
  }
  return null;
}

// ---- built and removed ----------------------------------------------------------------------------------------------------------
function onBuilt(s, b) {
  if (!done(b) || !DEFS.includes(b.def)) return;
  const r = s.colony.climate || (s.colony.climate = { v: CL.v, m: [] });
  if (!getKey(r.m, b.id)) putKey(r.m, [b.id, span(b) ? span(b).def : 0, 0, 0, WORKS, 0]);
  if (span(b)) s.rt.dirty.temperature = true;
}
function onRemoved(s, b) {
  const r = rec(s);
  if (!r || !b || !getKey(r.m, b.id)) return;
  dropKey(r.m, b.id);
  if (!r.m.length) delete s.colony.climate;
  if (span(b)) s.rt.dirty.temperature = true;
}

export function installClimate() {
  Object.assign(CLIMATE_HOOK, { on: (s) => { const r = rec(s); return !!r && r.m.some((e) => { const b = s.bld[e[0]]; return !!b && !!span(b); }); }, heat: climateHeat, info: climateInfo });
  Object.assign(LAMP_HOOK, { near: lampsNear, light: lightOf, at: lampAt });
  Object.assign(AIR_HOOK, { pct: (s, b) => { const e = rec(s) ? rowOf(s, b) : null; return e ? e[CUR] : 0; }, chilled: chilledAt });
  DRILL_HOOK.pct = drillPct;
  for (const d of DEFS) bindNeed(d, needPct);
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!BUS.placed.includes(onBuilt)) BUS.placed.push(onBuilt);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'climate')) registerSystem('mechanisms', 'climate', climateSystem, 26);   // after the current's shares, before the pipes
  // the drill's hook is in before anyone digs, from the first tick after a load: a hold that goes on and one that is loaded dig alike
  if (!tickSystems().some((x) => x.slot === 'spatial' && x.name === 'climate-drill')) registerSystem('spatial', 'climate-drill', (s) => { if (rec(s)) ensureAtm2Hook(); }, 90);
  if (COMMANDS.aim) registerApplier('aim', aimCmd);
}
