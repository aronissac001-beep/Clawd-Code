// v0.10.2: the one gas model (owner AIR; docs/SYSTEMS-V10.md stage 3; balance and gas rows: js/data/flow3.js). It took the
// place of the air cells (air.js) and the room lines (atmos2.js): both keep their read functions and answer from here in
// their old shapes.
//
//   NODES     a node is a space of air: an enclosed room (rooms.js), else the 16 x 16 cell of a level where a tile is under cover
//             (caverns, tunnels, a porch), else the sky. Its id is a number that survives everything but a change of its own
//             shape: the room's first voxel (> 0), -1 - cell for a cell, 0 for the sky. Walls, windows and doors hold no air.
//   AMOUNTS   every node holds whole units of each gas (GAS rows). fill = tiles x U x 285 / (273 + C): what it holds at normal
//             pressure. pressure = 100 x all its gas / fill. Shares are per mille of the fill, so hot air takes more room.
//   MOVES     each step, along every opening in one fixed order: gas runs from the higher pressure to the lower, and the two
//             airs mix. Light gases (rise > 1) gather above, heavy ones below. The sky is endless fresh air at pressure 100.
//   SAVED     s.rt.air = { v: 2, n: [[id, wet, air, steam, smoke, foul, firedamp]] sorted by id (only spaces whose air is not
//             plainly fresh), pk: [[voxel, until]] opened gas pockets, out: [building id] fires starved of air, sorted,
//             al: [[id, bits]] letters sent, pd: [[voxel, tick]] puddles left by steam, led: the books (below) }
//   THE BOOKS led.sky[g] is what came from the sky less what went to it, led.src[g] what machines put in less what they took,
//             led.cv[g] what turned into g less what turned out of it, led.w [condensed, dried, puddles x perDepth]. For every
//             gas: the sum over the nodes = sky + src + cv, always (gasBalance; tools/tests/gas.test.mjs).
//
//   READS (pure; they work on the main thread's mirror too)
//     gasAt(s, i)         { node, pressure, air, steam, smoke, foul, firedamp, temp, level }, the gases in percent of a normal fill
//                         (level: AIR_STEPS), or null inside rock
//     gasNode(s, id)      the same plus { volume (tiles), openings, made, why, fix }
//                           openings [{ to: node id | 'sky', by: 'doorshut' | 'open' | 'stairs' | 'shaft' | 'vent' | 'chimney' |
//                                    'grille' | 'sky', rate, at: voxel, dir: [ux, uy] }]   rate: percent of this node's air an
//                                    hour; above 0 the bad air (or the pressure) leaves by it, below 0 it comes in, 0 even
//                           made     [[structure id | 'people' | 'fire' | 'refuse' | 'corpse' | 'seep', how many]]
//                           why      { key: 'air.why.<level>', args } | null; fix 'chimney' | 'vent' | 'fan' | 'door' | null
//     gasUnits(s, i, kind)     whole units of kind in the node at i (a fresh node answers its fill of air)
//     gasBalance(s)       { sum, want } per gas id (tests)
//   WRITES
//     addGas(s, i, kind, amount)   put units in (a pipe's mouth, a leak, a puff of steam): returns the units taken in (all)
//     takeGas(s, i, kind, amount)  take units out: returns the units got (never more than are there; the sky gives any air)
//     addWet(s, i, water)          water let out as mist or drips: damp, then at most a puddle

import { W, H, D, N, PLANE, zS, CW, CH, TER, TER_OPAQUE, TER_FLOOR, ROOF } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { emit, EVENTS } from '../core/events.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { structDef, hasFlag, sizeOf } from './defs.js';
import { WALK_DOOR, doorMode, isOpaque, addDirtyLevels, FL, setFluid } from './pass.js';
import { windowAt } from './rooms.js';
import { upOK, downOK } from './vertical.js';
import { isBurning } from './fuel.js';
import { extinguish } from './fire.js';
import { fanPct } from './power.js';
import { checkHanging } from './support.js';
import { removeBuilding } from '../core/apply.js';
import { outdoorTemp, onTempPass } from './temperature.js';
import { worldRec, hash3 } from './worldrec.js';
import { bandOfRel } from '../../data/levels.js';
import { pristineOf } from '../save/pristine.js';
import { addThought, removeThought } from '../people/mood.js';
import { traitFlag } from '../people/defs.js';
import { damage } from '../people/health.js';
import { sendLetter } from '../threat/letters.js';
import { T as TOIL, END, makeJob } from '../work/jobs.js';
import { beginJob, endJob } from '../work/reserve.js';
import { GAS, LIQ, AIR3 as A, AIR_STEPS, AIR_LETTERS } from '../../data/flow3.js';
import { CHEM } from '../../data/alchemy.js';   // v0.11 CHEM

export const GAS_V = 2;

// ---- the gas rows ----------------------------------------------------------------------------------------------------
const K = GAS.length, G = Object.freeze(Object.fromEntries(GAS.map((r, k) => [r.id, k])));
export const gasIndex = (id) => (G[id] === undefined ? -1 : G[id]);
const AIR = G.air, SMOKE = G.smoke, FOUL = G.foul, STEAM = G.steam, DAMP = G.firedamp;
const UP = GAS.map((r) => (r.rise > 1 ? r.rise : 1)), DOWN = GAS.map((r) => (r.rise < 0 ? -r.rise : 1));
const STEP_RANK = Object.freeze(Object.fromEntries(AIR_STEPS.map((l, k) => [l, k])));
const HOT = GAS.map((r, k) => k).filter((k) => GAS[k].burns);        // the gases a flame sets off
const PER_DEPTH = LIQ[0].perDepth;
const STEPS_H = TICKS_PER_HOUR / A.every;                            // steps an hour
const ROW = 2;                                                       // a line is [id, wet, ...amounts]

export const gasRec = (s) => (s && s.rt && s.rt.air && s.rt.air.v === GAS_V ? s.rt.air : null);
const zeros = () => GAS.map(() => 0);
export const newGas = () => ({ v: GAS_V, n: [], pk: [], out: [], al: [], pd: [], led: { sky: zeros(), src: zeros(), cv: zeros(), w: [0, 0, 0] } });

/** The index of id in rows sorted by row[0], or -1 - (where it would go). */
function find(rows, id) {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0] < id) lo = m + 1; else hi = m; }
  return lo < rows.length && rows[lo][0] === id ? lo : -1 - lo;
}
const rowOf = (a, id) => { const k = a ? find(a.n, id) : -1; return k >= 0 ? a.n[k] : null; };

// ---- where a voxel's air is (live reads: the UI's mirror and the sim ask the same) ---------------------------------------
const NOAIR = -0x40000000;
const cellIx = (i) => { const z = (i / PLANE) | 0, r = i - z * PLANE; return (z * CH + (((r / W) | 0) >> 4)) * CW + ((r % W) >> 4); };
const solidAt = (s, i) => TER_OPAQUE[s.L.terrain[i]] === 1 || (s.rt.occ[i] >= 0 && (s.rt.walkCost[i] === WALK_DOOR || isOpaque(s, i) || windowAt(s, s.rt.occ, i)));
/** The node id of voxel i itself, or NOAIR in a wall, a door or rock. */
function selfKey(s, i) {
  const rt = s.rt, id = rt.room ? rt.room[i] : 0;
  if (id && rt.rooms && rt.rooms[id]) return rt.rooms[id].first;
  if (solidAt(s, i)) return NOAIR;
  return rt.skyZ && ((i / PLANE) | 0) >= rt.skyZ[i % PLANE] ? 0 : -1 - cellIx(i);
}
/** The node of voxel i, or for a door or a wall the first planar neighbour's (rooms before the open), or NOAIR. */
function nodeAt(s, i, self = selfKey) {
  if (!(i >= 0 && i < N)) return NOAIR;
  const k = self(s, i);
  if (k !== NOAIR) return k;
  const x = i % W, y = ((i % PLANE) / W) | 0;
  let best = NOAIR;
  for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
    if (j < 0) continue;
    const q = self(s, j);
    if (q > 0) return q;
    if (q !== NOAIR && (best === NOAIR || best === 0)) best = q;
  }
  return best;
}
export const nodeOf = (s, i) => { const k = nodeAt(s, i); return k === NOAIR ? null : k; };
/** The first voxel of cell `c` and its size. */
function cellBox(c) { const z = (c / (CW * CH)) | 0, r = c - z * CW * CH, x = (r % CW) << 4, y = ((r / CW) | 0) << 4; return { z, x0: x, y0: y, x1: Math.min(W, x + 16) - 1, y1: Math.min(H, y + 16) - 1 }; }
const boxOf = (s, id) => { if (id > 0) { const r = s.rt.rooms[s.rt.room[id]]; return r ? { z: r.z | 0, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 } : null; } return id < 0 ? cellBox(-1 - id) : null; };
const volMemo = new WeakMap();   // rt.rooms -> Map cell id -> tiles (a rooms pass replaces rt.rooms)
/** The tiles of air of node id (0 for the sky). */
export function volumeOf(s, id) {
  if (id > 0) { const r = s.rt.rooms && s.rt.rooms[s.rt.room[id]]; return r && r.first === id ? r.n : 0; }
  if (id === 0 || !s.rt.rooms) return 0;
  let m = volMemo.get(s.rt.rooms);
  if (!m) volMemo.set(s.rt.rooms, m = new Map());
  let n = m.get(id);
  if (n === undefined) {
    n = 0;
    const b = cellBox(-1 - id);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (selfKey(s, (b.z * H + y) * W + x) === id) n++;
    m.set(id, n);
  }
  return n;
}
/** The temperature of node id in whole C. */
export function tempOfNode(s, id) {
  if (id > 0) { const t = s.rt.roomTemp ? s.rt.roomTemp[s.rt.room[id]] : null; if (t !== null && t !== undefined) return t | 0; }
  else if (id < 0) { const z = ((-1 - id) / (CW * CH)) | 0; if (z < zS) return bandOfRel(z - zS).temp | 0; }
  return outdoorTemp(s.tick, s) | 0;
}
const fillOf = (vol, temp) => Math.max(1, Math.floor((vol * A.U * (273 + A.T0)) / Math.max(150, 273 + temp)));

// ---- the steps of bad air --------------------------------------------------------------------------------------------
/** The worst step the amounts at v[o..] make in a space of `fill` units: an index in AIR_STEPS. */
function rankOf(v, o, fill) {
  let r = v[o + AIR] * 1000 < A.thin * fill ? STEP_RANK.choking : 0;
  for (let k = 0; k < K; k++) {
    const st = GAS[k].steps;
    if (!st || !v[o + k]) continue;
    const pm = Math.floor((v[o + k] * 1000) / fill);
    for (const [at, level] of st) if (pm >= at && STEP_RANK[level] > r) r = STEP_RANK[level];
  }
  return r;
}
const pmOf = (x, fill) => Math.floor((x * 1000) / fill);

// ---- the map of spaces (runtime only: a pure function of the world at the end of a tick) -----------------------------------
//   lab: Int32Array(N) node id of every voxel; cvol: Int32Array tiles per cell; lv[z]: the openings that start on level z,
//   added up per pair { a, b, k, g } (k 0 on one level, 1 b stands above a); net: the arrays a step walks (assemble)
const MAPS = new WeakMap();   // s.rt -> map
const HOLE_T = new Uint8Array(32);
for (const t of [TER.AIR, TER.STAIR_D, TER.STAIR_UD, TER.RAMP_TOP]) HOLE_T[t] = 1;
export const gasStats = { labels: 0, edges: 0, nets: 0 };
let tmpLab = null;
/** Voxel i has no floor of its own (a hole, a stair or ramp top, with nothing built over it). */
function holeAt(s, i) {
  if (!HOLE_T[s.L.terrain[i]]) return false;
  const id = s.rt.occ[i];
  if (id < 0) return true;
  const b = s.bld[id];
  return !(b && b.st === 'done' && hasFlag(structDef(b.def), 'floor'));
}
/** Air passes between voxel i and the one under it. */
const openDown = (s, i) => i >= PLANE && holeAt(s, i) && s.L.roof[i - PLANE] !== ROOF.BUILT;

function labelLevel(s, z, out) {
  const rt = s.rt, room = rt.room, rooms = rt.rooms, sky = rt.skyZ, ter = s.L.terrain, occ = rt.occ, b0 = z * PLANE;
  gasStats.labels++;
  let last = 0, first = 0;   // the room of the tile before (a run of one room reads its record once)
  for (let y = 0, c = 0; y < H; y++) {
    const row = -1 - (z * CH + (y >> 4)) * CW;
    for (let x = 0; x < W; x++, c++) {
      const i = b0 + c;
      if (TER_OPAQUE[ter[i]] === 1) { out[c] = NOAIR; continue; }
      const id = room[i];
      if (id !== 0) { if (id !== last) { last = id; first = rooms[id].first; } out[c] = first; continue; }
      out[c] = occ[i] >= 0 && solidAt(s, i) ? NOAIR : z >= sky[c] ? 0 : row - (x >> 4);
    }
  }
}
const cellsPer = () => CW * CH;
function countCells(m, z) {
  const per = cellsPer(), b0 = z * PLANE, lab = m.lab;
  m.cvol.fill(0, z * per, (z + 1) * per);
  for (let c = 0; c < PLANE; c++) { const k = lab[b0 + c]; if (k < 0 && k !== NOAIR) m.cvol[-1 - k]++; }
}
/** The map of the hold, made whole when it is missing (after a load). */
function mapOf(s) {
  let m = MAPS.get(s.rt);
  if (m && m.lab.length === N) return m;
  if (!s.rt.room || !s.rt.rooms || !s.rt.skyZ) return null;
  m = { lab: new Int32Array(N), cvol: new Int32Array(cellsPer() * D), lv: new Array(D).fill(null), net: null, cold: 0 };
  if (!tmpLab || tmpLab.length !== PLANE) tmpLab = new Int32Array(PLANE);
  for (let z = 0; z < D; z++) { labelLevel(s, z, tmpLab); m.lab.set(tmpLab, z * PLANE); countCells(m, z); }
  MAPS.set(s.rt, m);
  const a = gasRec(s);
  if (a) adopt(s, m, a);
  return m;
}
/** Tests: forget the map (a cold one answers the same). */
export function gasMapClear(s) { if (s && s.rt) MAPS.delete(s.rt); }
/** Tests: is the kept map the one a fresh build gives? Returns '' or the first difference. */
export function gasMapCheck(s) {
  const m = MAPS.get(s.rt);
  if (!m) return '';
  const t = new Int32Array(PLANE);
  for (let z = 0; z < D; z++) {
    labelLevel(s, z, t);
    for (let c = 0; c < PLANE; c++) if (t[c] !== m.lab[z * PLANE + c]) return `voxel ${z * PLANE + c}: kept ${m.lab[z * PLANE + c]}, fresh ${t[c]}`;
    if (m.lv[z]) { const f = levelEdges(s, m, z); if (JSON.stringify(f) !== JSON.stringify(m.lv[z])) return `openings of level ${z}`; }
  }
  return '';
}
/** Lines whose node is not on the map (a world changed while the game was shut): to the node that now holds the voxel, else the sky. */
function adopt(s, m, a) {
  const lost = a.n.filter((r) => !isNode(s, m, r[0]));
  if (!lost.length) return;
  a.n = a.n.filter((r) => isNode(s, m, r[0]));
  for (const r of lost) {
    let id = r[0] > 0 && r[0] < N ? m.lab[r[0]] : 0;
    if (id === NOAIR) id = 0;
    for (let k = 0; k < K; k++) if (r[ROW + k]) { if (id === 0) a.led.sky[k] -= r[ROW + k]; else put(s, m, a, id, k, r[ROW + k]); }
    if (id === 0) a.led.w[1] += r[1]; else rowOf(a, id)[1] += r[1];
  }
}
const isNode = (s, m, id) => (id > 0 ? id < N && m.lab[id] === id : id < 0 && -1 - id < m.cvol.length && m.cvol[-1 - id] > 0);

// ---- the openings ------------------------------------------------------------------------------------------------------
const doorMemo = new Map();
function doorLeak(def) {
  let v = doorMemo.get(def);
  if (v === undefined) { const base = def.split(':')[0]; v = A.door[def] !== undefined ? A.door[def] : A.door[base] !== undefined ? A.door[base] : A.doorDefault; doorMemo.set(def, v); }
  return v;
}
/** A locked door is as leaky as a shut one (a raised bridge is a wall). */
function lockedDoor(s, b) { const d = b && b.st === 'done' ? structDef(b.def) : null; return !!d && hasFlag(d, 'door') && !hasFlag(d, 'liftbridge') && doorMode(s, b) === 2; }
const OFF = 4096, SPAN = 2097152;   // node ids fit: cells above -4096, voxels under 2^21 - 4096
/** Level z's openings: [[a, b, kind, units an hour]] sorted; every pair of nodes once per kind (a < b, or b above a). */
function levelEdges(s, m, z) {
  gasStats.edges++;
  const lab = m.lab, ter = s.L.terrain, occ = s.rt.occ, walk = s.rt.walkCost, b0 = z * PLANE, sum = new Map(), way = A.way;
  const add = (a, b, k, g) => { if (a === b) return; if (!k && a > b) { const t = a; a = b; b = t; } const q = ((a + OFF) * SPAN + b + OFF) * 2 + k; sum.set(q, (sum.get(q) || 0) + g); };
  const nb = [];
  for (let c = 0; c < PLANE; c++) {
    const i = b0 + c, k = lab[i];
    if (k === NOAIR) {
      if (occ[i] < 0 || (walk[i] !== WALK_DOOR && !lockedDoor(s, s.bld[occ[i]]))) continue;
      nb.length = 0;
      const x = c % W, note = (j) => { const q = lab[j]; if (q !== NOAIR && !nb.includes(q)) nb.push(q); };
      if (x > 0) note(i - 1);
      if (x < W - 1) note(i + 1);
      if (c >= W) note(i - W);
      if (c + W < PLANE) note(i + W);
      if (openDown(s, i)) note(i - PLANE);
      if (z + 1 < D && openDown(s, i + PLANE)) note(i + PLANE);
      if (nb.length > 1) { const g = doorLeak(s.bld[occ[i]].def); for (let p = 0; p < nb.length; p++) for (let q = p + 1; q < nb.length; q++) add(nb[p], nb[q], 0, g); }
      continue;
    }
    if (k <= 0) {   // open ground: two stretches of a cavern, or a cave mouth
      if (c % W < W - 1) { const q = lab[i + 1]; if (q <= 0 && q !== k && q !== NOAIR) add(k, q, 0, k && q ? way.tile : way.sky); }
      if (c + W < PLANE) { const q = lab[i + W]; if (q <= 0 && q !== k && q !== NOAIR) add(k, q, 0, k && q ? way.tile : way.sky); }
    }
    if (z > 0 && HOLE_T[ter[i]] === 1) {
      const j = i - PLANE, q = lab[j];
      if (q === NOAIR || q === k || (k === 0 && z - 1 >= s.rt.skyZ[c]) || !openDown(s, i)) continue;   // (a yard's open tiles are counted by the room)
      add(q, k, 1, way.stairs);
    }
  }
  return [...sum.entries()].sort((p, q) => p[0] - q[0]).map(([q, g]) => { const k = q % 2, r = (q - k) / 2, b = r % SPAN; return [(r - b) / SPAN - OFF, b - OFF, k, g]; });
}
/** The arrays a step walks: nodes 0 the sky, then the cells with tiles, then the rooms in room id order; the openings. */
function netOf(s, m) {
  if (m.net) return m.net;
  gasStats.nets++;
  const rooms = s.rt.rooms, cells = [];
  for (let c = 0; c < m.cvol.length; c++) if (m.cvol[c] > 0) cells.push(c);
  const base = 1 + cells.length, n = base + rooms.length - 1;
  const t = { n, base, id: new Int32Array(n), vol: new Int32Array(n), cellAt: new Int32Array(m.cvol.length), skyG: new Float64Array(n), skyUp: new Float64Array(n), E: 0, ea: null, eb: null, ek: null, eg: null };
  cells.forEach((c, k) => { t.id[1 + k] = -1 - c; t.vol[1 + k] = m.cvol[c]; t.cellAt[c] = 1 + k; });
  for (let r = 1; r < rooms.length; r++) { t.id[base + r - 1] = rooms[r].first; t.vol[base + r - 1] = rooms[r].n; t.skyG[base + r - 1] = (rooms[r].sky | 0) * A.way.sky; }
  const ix = (id) => (id === 0 ? 0 : id < 0 ? t.cellAt[-1 - id] : base + s.rt.room[id] - 1), all = [];
  for (let z = 0; z < D; z++) {
    if (!m.lv[z]) m.lv[z] = levelEdges(s, m, z);
    for (const [a, b, k, g] of m.lv[z]) {
      if (a === 0) t.skyG[ix(b)] += g;
      else if (b === 0) { if (k) t.skyUp[ix(a)] += g; else t.skyG[ix(a)] += g; }
      else all.push([ix(a), ix(b), k, g]);
    }
  }
  t.E = all.length;
  t.ea = Int32Array.from(all, (e) => e[0]); t.eb = Int32Array.from(all, (e) => e[1]); t.ek = Uint8Array.from(all, (e) => e[2]); t.eg = Float64Array.from(all, (e) => e[3]);
  return (m.net = t);
}
const slotOf = (s, t, id) => (id === 0 || id === NOAIR ? 0 : id < 0 ? t.cellAt[-1 - id] : t.base + s.rt.room[id] - 1);

// ---- when a space changes its shape (the end of a tick, after the rooms pass) ------------------------------------------------
/** Keep the map true to the world, and share the gas of every space that was split, joined, dug or walled. */
export function gasReshape(s) {
  const m = MAPS.get(s.rt), d = s.rt.dirty;
  if (!m || !s.rt.room) return;   // no map yet: the next use makes it whole
  if (!d.rooms && !d.tiles.length) return;
  const a = gasRec(s), levels = new Set();
  if (!d.tiles.length) for (let z = 0; z < D; z++) levels.add(z);
  else for (let k = 0; k < d.tiles.length; k++) addDirtyLevels(s, d.tiles[k], levels);
  if (!tmpLab || tmpLab.length !== PLANE) tmpLab = new Int32Array(PLANE);
  for (const z of [...levels].sort((p, q) => p - q)) {
    labelLevel(s, z, tmpLab);
    const lab = m.lab, b0 = z * PLANE, live = !!a && a.n.length > 0;
    let ch = false, moved = null;
    for (let c = 0; c < PLANE; c++) {
      const o = lab[b0 + c], n = tmpLab[c];
      if (o === n) continue;
      ch = true; lab[b0 + c] = n;
      if (live) { if (!moved) moved = new Map(); const q = (o === NOAIR ? 0 : o + OFF) * SPAN + (n === NOAIR ? 0 : n + OFF); moved.set(q, (moved.get(q) || 0) + 1); }
    }
    if (ch) countCells(m, z);
    m.lv[z] = null;
    if (z > 0) m.lv[z - 1] = null;
    if (z + 1 < D) m.lv[z + 1] = null;
    m.net = null;
    if (moved) share(s, m, a, moved);
  }
}
/** Split `amount` over integer weights: the parts sum to it (largest remainder, ties to the first). */
function split(amount, w, sum) {
  const out = w.map((x) => Math.floor((amount * x) / sum));
  let left = amount - out.reduce((p, q) => p + q, 0);
  const order = w.map((x, k) => [(amount * x) % sum, k]).sort((p, q) => q[0] - p[0] || p[1] - q[1]);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++;
  return out;
}
/** moved: (old id, new id) -> tiles. The gas of a space goes with its tiles; what loses its last tile goes to the sky. */
function share(s, m, a, moved) {
  const pairs = [...moved.entries()].map(([q, n]) => { const b = q % SPAN, o = (q - b) / SPAN; return [o === 0 ? NOAIR : o - OFF, b === 0 ? NOAIR : b - OFF, n]; }).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const into = new Map(), from = new Map();
  for (const p of pairs) { into.set(p[1], (into.get(p[1]) || 0) + p[2]); if (p[0] !== NOAIR && p[0] !== 0 && rowOf(a, p[0])) { if (!from.has(p[0])) from.set(p[0], []); from.get(p[0]).push(p); } }
  if (!from.size && ![...into.keys()].some((id) => id !== NOAIR && id !== 0 && rowOf(a, id))) return;
  // tiles of id that were its own before and still are
  const kept = (id) => (isNode(s, m, id) ? (id > 0 ? s.rt.rooms[s.rt.room[id]].n : m.cvol[-1 - id]) : 0) - (into.get(id) || 0);
  const got = new Map(), have = new Set(a.n.map((r) => r[0])), led = a.led;
  const take = (id) => { let r = got.get(id); if (!r) got.set(id, r = [id, 0, ...zeros()]); return r; };
  for (const [id, list] of from) {
    const row = rowOf(a, id), to = [], w = [], own = kept(id);
    if (own > 0) { to.push(id); w.push(own); }
    for (const [, n, c] of list) if (n !== NOAIR) { to.push(n); w.push(c); }
    const sum = w.reduce((p, q) => p + q, 0);
    if (!sum) { for (let k = 0; k < K; k++) led.sky[k] -= row[ROW + k]; led.w[1] += row[1]; continue; }   // filled in: squeezed out
    for (let k = -1; k < K; k++) {
      const parts = split(row[ROW + k], w, sum);
      for (let q = 0; q < to.length; q++) {
        if (!parts[q]) continue;
        if (to[q] === 0) { if (k < 0) led.w[1] += parts[q]; else led.sky[k] -= parts[q]; } else take(to[q])[ROW + k] += parts[q];
      }
    }
  }
  for (const id of into.keys()) if (id !== NOAIR && id !== 0 && have.has(id) && !from.has(id)) { const r = rowOf(a, id), g = take(id); for (let k = -1; k < K; k++) g[ROW + k] += r[ROW + k]; }
  for (const [id, r] of got) {
    let fresh = have.has(id) ? 0 : Math.max(0, kept(id));   // its own tiles, fresh until now
    for (const [o, n, c] of pairs) if (n === id && o !== NOAIR && (o === 0 || !have.has(o))) fresh += c;   // tiles of a fresh space, or of the open sky
    if (fresh) { r[ROW + AIR] += fresh * A.U; led.sky[AIR] += fresh * A.U; }
  }
  a.n = [...a.n.filter((r) => !from.has(r[0]) && !got.has(r[0])), ...got.values()].sort((p, q) => p[0] - q[0]);
}

// ---- writes from other code ----------------------------------------------------------------------------------------------
/** Put q units of gas k into node id's line, making the line (with its fill of fresh air) when the space was plainly fresh. */
function put(s, m, a, id, k, q) {
  let x = find(a.n, id);
  if (x < 0) {
    x = -1 - x;
    const vol = id > 0 ? s.rt.rooms[s.rt.room[id]].n : m.cvol[-1 - id], r = [id, 0, ...zeros()];
    r[ROW + AIR] = fillOf(vol, tempOfNode(s, id));
    a.led.sky[AIR] += r[ROW + AIR];
    a.n = a.n.slice(); a.n.splice(x, 0, r);
  }
  a.n[x][ROW + k] += q;
  return a.n[x];
}
const labKey = (m) => (s, i) => m.lab[i];
function ensure(s) { if (!gasRec(s)) convert(s); return s.rt.air; }
/** Put `amount` units of a gas into the air at voxel i. Returns the units taken in. */
export function addGas(s, i, kind, amount) {
  const k = gasIndex(kind), q = Math.floor(amount);
  if (k < 0 || !(q > 0)) return 0;
  const m = mapOf(s);
  if (!m) return 0;
  const a = ensure(s), id = nodeAt(s, i, labKey(m));
  a.led.src[k] += q;
  if (id === 0 || id === NOAIR) a.led.sky[k] -= q; else put(s, m, a, id, k, q);
  return q;
}
/** Take up to `amount` units of a gas from the air at voxel i. Returns the units got. */
export function takeGas(s, i, kind, amount) {
  const k = gasIndex(kind), q = Math.floor(amount);
  if (k < 0 || !(q > 0)) return 0;
  const m = mapOf(s);
  if (!m) return 0;
  const id = nodeAt(s, i, labKey(m));
  if (id === NOAIR) return 0;
  if (id === 0) { if (k !== AIR) return 0; const a = ensure(s); a.led.sky[k] += q; a.led.src[k] -= q; return q; }
  if (k !== AIR && !rowOf(gasRec(s), id)) return 0;
  const a = ensure(s), r = put(s, m, a, id, k, 0), n = Math.min(q, r[ROW + k]);
  r[ROW + k] -= n; a.led.src[k] -= n;
  return n;
}
// ---- v0.11 COLD: the way out (world/climate.js: a compressor blows smoke and firedamp out only when there is one) ----
/** Does the space at voxel i join the sky: by an opening, a door, a vent or a chimney, its own or another space's on the way? */
export function gasWayOut(s, i) {
  const m = mapOf(s);
  if (!m) return false;
  const t = netOf(s, m), from = slotOf(s, t, nodeAt(s, i, labKey(m)));
  if (!from) return nodeAt(s, i, labKey(m)) === 0;
  const free = new Uint8Array(t.n), seen = new Uint8Array(t.n);
  for (let k = 1; k < t.n; k++) if (t.skyG[k] > 0 || t.skyUp[k] > 0) free[k] = 1;
  for (const b of s.bld) if (b && b.st === 'done') { const e = bInfo(b); if (e.k === B_CHIM || e.k === B_VENT) free[slotOf(s, t, nodeAt(s, e.v, labKey(m)))] = 1; }
  const next = new Map(), q = [from];
  for (let e = 0; e < t.E; e++) for (const [a, b] of [[t.ea[e], t.eb[e]], [t.eb[e], t.ea[e]]]) { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); }
  seen[from] = 1;
  for (let k = 0; k < q.length; k++) { if (free[q[k]]) return true; for (const j of next.get(q[k]) || []) if (!seen[j]) { seen[j] = 1; q.push(j); } }
  return false;
}
/** Water let out as mist or drips at voxel i: the space turns damp, and enough of it makes a puddle. Returns the units taken in. */
export function addWet(s, i, water) {
  const q = Math.floor(water);
  if (!(q > 0)) return 0;
  const m = mapOf(s);
  if (!m) return 0;
  const a = ensure(s), id = nodeAt(s, i, labKey(m));
  a.led.w[0] += q;
  if (id === 0 || id === NOAIR) a.led.w[1] += q; else put(s, m, a, id, AIR, 0)[1] += q;
  return q;
}

// ---- an old hold's first step ----------------------------------------------------------------------------------------------
/** Room smoke and damp (atmos2.js) and the cells (air.js) become amounts, capped so nobody chokes because of the update. */
function convert(s) {
  const m = mapOf(s), old = s.rt.air, a = newGas(), C = A.convert, w = s.colony && s.colony.world, at2 = w && w.atm2 && Array.isArray(w.atm2.rm) ? w.atm2.rm : null;
  s.rt.air = a;
  if (old && Array.isArray(old.pk)) a.pk = old.pk;
  if (!m) return a;
  const give = (id, smoke, foul, fire) => {   // values 0-255 of the old records
    const sm = Math.min(C.smoke, Math.floor((smoke * 4) / 3)), fo = Math.min(C.foul, Math.floor((foul * 5) / 2)), fd = Math.min(C.firedamp, Math.floor((fire * 6) / 13));
    if (sm + fo + fd < 10) return;
    const r = put(s, m, a, id, AIR, 0), fill = r[ROW + AIR];
    for (const [k, pm] of [[SMOKE, sm], [FOUL, fo], [DAMP, fd]]) { const q = Math.floor((fill * pm) / 1000); r[ROW + k] += q; r[ROW + AIR] -= q; a.led.cv[k] += q; a.led.cv[AIR] -= q; }
  };
  if (at2) for (const [first, sm, dm] of at2) if (first > 0 && first < N && m.lab[first] === first) give(first, sm, dm, 0);
  if (old && old.v === 1 && old.smoke) for (let c = 0; c < m.cvol.length && c < old.smoke.length; c++) if (m.cvol[c] > 0 && (old.smoke[c] | old.foul[c] | old.gas[c])) give(-1 - c, old.smoke[c], old.foul[c], old.gas[c]);
  if (w && w.atm2) delete w.atm2;
  return a;
}

// ---- what a building does to the air ---------------------------------------------------------------------------------------
const B_NONE = 0, B_FIRE = 1, B_CHIM = 2, B_VENT = 3, B_FAN = 4, B_SEWER = 5, B_GRILLE = 6, B_LIGHT = 7, B_PIT = 8;
const kindMemo = new Map();
/** { k, smoke (units an hour), flame } of a structure id. */
function kindOf(id) {
  let e = kindMemo.get(id);
  if (e) return e;
  const d = structDef(id), base = id.split(':')[0];
  let k = B_NONE, smoke = 0;
  if (d) {
    if (hasFlag(d, 'chimney')) k = B_CHIM;
    else if (hasFlag(d, 'vent')) k = B_VENT;
    else if (hasFlag(d, 'fan')) k = B_FAN;
    else if (base === 'heat_vent') k = B_GRILLE;
    else if (base === 'sewer') k = B_SEWER;
    else if (base === 'cesspit') k = B_PIT;
    else if (A.quiet.includes(base) || hasFlag(d, 'noflame')) k = B_NONE;   // (a radiator is warm without a flame)
    else if ((d.heat | 0) > 0 || A.fire[base] > 0) { k = B_FIRE; smoke = A.fire[base] !== undefined ? A.fire[base] : d.workbench ? A.fireBench : A.fireHeat; }
    else if (d.light && d.light.fuel && !A.safeLights.includes(base)) k = B_LIGHT;   // a bare flame: it can set firedamp off
  }
  kindMemo.set(id, e = { k, smoke });
  return e;
}
const bMemo = new WeakMap();
/** { def, k, smoke, v (middle voxel) } of a building record (def, place and turn never change on a record). */
function bInfo(b) {
  let e = bMemo.get(b);
  if (e && e.def === b.def) return e;
  const q = kindOf(b.def);
  let v = -1;
  if (q.k !== B_NONE) { const d = structDef(b.def), [w, h] = sizeOf(d, b.rot | 0); v = ((b.z | 0) * H + Math.min(H - 1, b.y + (h >> 1))) * W + Math.min(W - 1, b.x + (w >> 1)); }
  e = { def: b.def, k: q.k, smoke: q.smoke, v };
  bMemo.set(b, e);
  return e;
}
/** The two spaces a wall grille joins ([id, id]) or null: the space it stands in, and the one behind the wall beside it. */
function grillePair(s, b, self) {
  const i = ((b.z | 0) * H + b.y) * W + b.x, a = self(s, i);
  if (a === NOAIR) return null;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const x = b.x + 2 * dx, y = b.y + 2 * dy;
    if (x < 0 || y < 0 || x >= W || y >= H || self(s, i + dy * W + dx) !== NOAIR) continue;
    const q = self(s, i + 2 * (dy * W + dx));
    if (q !== NOAIR && q !== a && (a > 0 || q > 0)) return [a, q, dx, dy];
  }
  return null;
}
/** Foul seeps and gas pockets of the rock, from the pristine map. */
const rockMemo = new WeakMap(), NO_ROCK = Object.freeze({ gas: [], seep: [] });
function rockOf(s) {
  let p = null;
  try { p = pristineOf(s); } catch (_) { p = null; }
  const rows = p && p.meta && p.meta.dormant;
  if (!rows) return NO_ROCK;
  let e = rockMemo.get(rows);
  if (!e || e.n !== rows.length) {
    e = { n: rows.length, gas: [], seep: [] };
    for (const r of rows) if (Array.isArray(r)) { if (r[0] === 'gas') e.gas.push([r[1] | 0, 120 + ((r[2] >>> 0) % 81)]); else if (r[0] === 'seep') e.seep.push(r[1] | 0); }
    rockMemo.set(rows, e);
  }
  return e;
}
const tileOfCol = (c) => { const x = Math.floor(c.x / 32), y = Math.floor(c.y / 32); return x < 0 || y < 0 || x >= W || y >= H ? -1 : ((c.z | 0) * H + y) * W + x; };
const alive = (c) => !!c && !(c.hp && c.hp.dead);

// ---- the step ------------------------------------------------------------------------------------------------------------
// scratch, by node slot: act 1 has a line (2: got one this step from next door), v amounts (K a node), fill, wet, src something
// makes bad air here, who people in it, mul fan percent, chim, flues, vents
let SC = null;
function scratch(n) {
  if (!SC || SC.cap < n) SC = { cap: n + 64, act: new Uint8Array(n + 64), v: new Float64Array((n + 64) * K), fill: new Float64Array(n + 64), wet: new Float64Array(n + 64), src: new Uint8Array(n + 64), who: new Uint16Array(n + 64), mul: new Uint16Array(n + 64), chim: new Uint8Array(n + 64), vent: new Uint8Array(n + 64), sew: new Uint8Array(n + 64), list: [], marks: [] };
  return SC;
}
let X = null;   // the step in hand { s, m, t, a, sc }
/** Slot n takes part: its line, or its fill of fresh air from the books. */
function wake(n, how = 1) {
  const sc = X.sc;
  if (sc.act[n]) return;
  sc.act[n] = how; sc.list.push(n);
  sc.fill[n] = fillOf(X.t.vol[n], tempOfNode(X.s, X.t.id[n]));
  for (let k = 0; k < K; k++) sc.v[n * K + k] = 0;
  sc.v[n * K + AIR] = sc.fill[n]; sc.wet[n] = 0;
  X.a.led.sky[AIR] += sc.fill[n];
}
/** Turn up to q units of gas f into gas g in slot n; returns what turned. */
function turn(n, f, g, q) {
  const v = X.sc.v, o = n * K, x = Math.min(q, v[o + f]);
  if (x <= 0) return 0;
  v[o + f] -= x; v[o + g] += x; X.a.led.cv[f] -= x; X.a.led.cv[g] += x;
  return x;
}
/** The slot of voxel i (its own node, or a wall fire's neighbour), 0 for the sky and rock. */
const slotAt = (i) => slotOf(X.s, X.t, nodeAt(X.s, i, X.key));
const sum = (v, o) => { let t = 0; for (let k = 0; k < K; k++) t += v[o + k]; return t; };

/** Slot n trades with the sky through `g` units an hour of even openings and `up` of openings above it. */
function withSky(n, g, up) {
  const sc = X.sc, v = sc.v, o = n * K, fill = sc.fill[n], led = X.a.led;
  const f = g / (STEPS_H * fill), u = up / (STEPS_H * fill);
  let t = sum(v, o);
  const over = t - fill;
  if (over !== 0) {
    const q = Math.min(Math.abs(over), Math.ceil(Math.abs(over) * Math.min(0.5, A.push * (f + u))));
    if (over < 0) { v[o + AIR] += q; led.sky[AIR] += q; }
    else for (let k = 0; k < K; k++) { const x = Math.floor((v[o + k] * q) / t); v[o + k] -= x; led.sky[k] -= x; }
  }
  let out = 0;
  for (let k = 0; k < K; k++) {
    if (k === AIR || !v[o + k]) continue;
    const x = Math.min(v[o + k], Math.ceil(v[o + k] * Math.min(0.95, f + (UP[k] * u) / DOWN[k])));
    v[o + k] -= x; led.sky[k] -= x; out += x;
  }
  if (out) { v[o + AIR] += out; led.sky[AIR] += out; }
}
/** Slots a and b trade through g units an hour (b stands above a when `vert`). */
function trade(a, b, g, vert) {
  const sc = X.sc, v = sc.v, oa = a * K, ob = b * K, ca = sc.fill[a], cb = sc.fill[b], q = g / STEPS_H;
  const ta = sum(v, oa), tb = sum(v, ob), d = ta * cb - tb * ca;
  if (d !== 0) {   // the higher pressure pushes its air through
    const x = Math.abs(d), f = Math.floor(Math.min(x / (2 * (ca + cb)), (A.push * q * x) / (ca * cb)));
    if (f > 0) { const p = d > 0 ? oa : ob, r = d > 0 ? ob : oa, t = d > 0 ? ta : tb; for (let k = 0; k < K; k++) { const y = Math.floor((v[p + k] * f) / t); v[p + k] -= y; v[r + k] += y; } }
  }
  const R = (ca * cb) / q;
  for (let k = 0; k < K; k++) {   // and the two airs mix
    const xa = v[oa + k], xb = v[ob + k];
    if (!xa && !xb) continue;
    const u = vert ? UP[k] : 1, w = vert ? DOWN[k] : 1;
    const f = Math.trunc((u * xa * cb - w * xb * ca) / Math.max(R, 1.25 * (u * cb + w * ca)));
    if (f) { v[oa + k] -= f; v[ob + k] += f; }
  }
}
/** One step (every A.every ticks): a pure function of the saved state. opts (tests): { sources: false } leaves out what makes bad air and what it does. */
export function gasStep(s, opts = {}) {
  const m = mapOf(s);
  if (!m) return null;
  const a = ensure(s), t = netOf(s, m), sc = scratch(t.n), src = opts.sources !== false;
  X = { s, m, t, a, sc, key: labKey(m) };
  const { act, v, fill } = sc;
  for (const r of a.n) {
    const n = slotOf(s, t, r[0]);
    if (act[n]) continue;
    act[n] = 1; sc.list.push(n);
    fill[n] = fillOf(t.vol[n], tempOfNode(s, t.id[n])); sc.wet[n] = r[1];
    for (let k = 0; k < K; k++) v[n * K + k] = r[ROW + k];
  }
  const grilles = scan(src);
  if (src) sources();
  // between the spaces: only where something is going on (a space woken by its neighbour passes it on next step)
  const { ea, eb, ek, eg } = t, mul = sc.mul;
  for (let e = 0; e < t.E; e++) {
    const p = ea[e], q = eb[e];
    if (act[p] !== 1 && act[q] !== 1) continue;
    if (!act[p]) wake(p, 2);
    if (!act[q]) wake(q, 2);
    trade(p, q, (eg[e] * (100 + Math.max(mul[p], mul[q]))) / 100, ek[e] === 1);
  }
  for (const [p, q] of grilles) {
    if (p === 0 || q === 0) { const n = p || q; if (act[n] === 1) withSky(n, A.way.grille, 0); continue; }
    if (act[p] !== 1 && act[q] !== 1) continue;
    if (!act[p]) wake(p, 2);
    if (!act[q]) wake(q, 2);
    trade(p, q, A.way.grille, false);
  }
  const list = sc.list.sort((p, q) => p - q);
  for (const n of list) {
    const x = 100 + mul[n];
    withSky(n, ((t.skyG[n] + sc.vent[n] * A.way.vent + sc.chim[n] * A.way.chimney) * x) / 100 + (A.crack * fill[n]) / 1000, (t.skyUp[n] * x) / 100);
    if (v[n * K + STEAM] || sc.wet[n]) cool(n);
  }
  if (src && AIR_CHEM.filters) filterAir(AIR_CHEM.filters(s));   // v0.11 CHEM
  if (src) { burnOff(); starve(); }
  // the lines: spaces that are plainly fresh again are let go
  const rows = [];
  for (const n of list) {
    const o = n * K, c = fill[n], tot = sum(v, o), bad = tot - v[o + AIR];
    if (!sc.src[n] && !sc.wet[n] && bad * 1000 <= A.drop * c && Math.abs(tot - c) * 200 <= c) { for (let k = 0; k < K; k++) a.led.sky[k] -= v[o + k]; continue; }
    const r = [t.id[n], sc.wet[n]];
    for (let k = 0; k < K; k++) r.push(v[o + k]);
    rows.push(r);
  }
  a.n = rows.sort((p, q) => p[0] - q[0]);
  if (src) { if ((s.tick / A.every) % 2 === 0) people(); letters(); dryPuddles(s, a); }
  for (const n of list) { act[n] = 0; }
  for (const n of sc.marks) { sc.src[n] = 0; sc.who[n] = 0; sc.mul[n] = 0; sc.chim[n] = 0; sc.vent[n] = 0; sc.sew[n] = 0; }
  sc.list = []; sc.marks = []; X = null;
  return a;
}
// ---- v0.11 CHEM (filters, colony/chemistry.js, which fills this in) ----
/** filters(s) -> null | [[building, voxel whose air it cleans]]. A heat vent cleans both spaces it joins. */
export const AIR_CHEM = { filters: null };
function filterAir(list) {
  if (!list) return;
  const { s, sc } = X;
  for (const [b, i] of list) {
    const p = bInfo(b).k === B_GRILLE ? grillePair(s, b, X.key) : null;
    for (const n of p ? [slotOf(s, X.t, p[0]), slotOf(s, X.t, p[1])] : [slotAt(i)]) {
      if (!n || !sc.act[n]) continue;
      let q = Math.floor((CHEM.filter * (100 + sc.mul[n])) / (100 * STEPS_H));   // a turning fan draws more through it
      for (const g of [SMOKE, FOUL, DAMP]) q -= turn(n, g, AIR, q);
    }
  }
}
/** Slot n is so open to the sky that nothing gathers there. */
const airy = (n) => { const t = X.t; return (t.skyG[n] + t.skyUp[n]) * 4 >= t.vol[n] * A.U * STEPS_H; };
const mark = (n) => { X.sc.marks.push(n); };
const FIRES = [];   // [building, slot, info] lit this step
/** The buildings: chimneys, vents, fans, sewers, grilles and lit fires. Returns the grille pairs. */
function scan(src) {
  const { s, sc } = X, out = [];
  FIRES.length = 0;
  for (let q = 0; q < s.bld.length; q++) {
    const b = s.bld[q];
    if (!b || b.st !== 'done') continue;
    const e = bInfo(b);
    if (e.k === B_NONE || e.k === B_LIGHT) continue;
    if (e.k === B_GRILLE) { const p = grillePair(s, b, X.key); if (p) out.push([slotOf(s, X.t, p[0]), slotOf(s, X.t, p[1])]); continue; }
    if (e.k === B_FIRE) { if (src) FIRES.push([b, 0, e]); continue; }
    const n = slotAt(e.v);
    if (!n) continue;
    mark(n);
    if (e.k === B_CHIM) sc.chim[n]++;
    else if (e.k === B_VENT) sc.vent[n]++;
    else if (e.k === B_SEWER) sc.sew[n] |= 1;
    else if (e.k === B_PIT) sc.sew[n] |= 2;
    else if (e.k === B_FAN) { const p = Math.floor((fanPct(s, b) * A.fan) / 100); if (p > sc.mul[n]) sc.mul[n] = p; }
  }
  return out;
}
/** What makes bad air this step. */
function sources() {
  const { s, t, a, sc } = X, per = (x) => Math.floor(x / STEPS_H);
  const at = (n) => { mark(n); sc.src[n] = 1; wake(n); };
  for (const f of FIRES) {
    const n = slotAt(f[2].v);
    f[1] = n;
    if (!n || airy(n) || !isBurning(s, f[0])) continue;
    at(n);
    turn(n, AIR, SMOKE, per(sc.chim[n] ? Math.floor((f[2].smoke * (100 - A.flued)) / 100) : f[2].smoke));
  }
  const w = worldRec(s), fire = w && w.fire ? w.fire : [];
  for (const f of fire) { const n = slotAt(f[0]); if (n && !airy(n)) { at(n); turn(n, AIR, SMOKE, per(A.burning)); } }
  const items = s.rt.idx && s.rt.idx.items;
  if (items) for (const kind of A.corpseKinds) for (const id of items[kind] || []) { const it = s.items[id]; if (!it) continue; const n = slotAt(((it.z | 0) * H + it.y) * W + it.x); if (n && !airy(n)) { at(n); turn(n, AIR, FOUL, per(A.corpse)); } }
  const filth = s.colony.work && s.colony.work.filth;
  if (Array.isArray(filth)) for (const f of filth) { const n = slotAt(f[0]); if (n && !airy(n)) { at(n); turn(n, AIR, FOUL, per(Math.floor((A.filth * (f[1] | 0) * (sc.sew[n] & 2 ? A.pit : 100)) / 100))); } }
  const rock = rockOf(s);
  for (const i of rock.seep) { const n = slotAt(i); if (n && !airy(n)) { at(n); const q = per(A.seep); sc.v[n * K + FOUL] += q; a.led.src[FOUL] += q; } }
  for (const c of s.col) {
    if (!alive(c)) continue;
    const i = tileOfCol(c), n = i < 0 ? 0 : slotAt(i);
    if (!n || airy(n)) continue;
    at(n); sc.who[n]++;
    turn(n, AIR, FOUL, per(A.person));
  }
  for (const n of sc.marks) if ((sc.sew[n] & 1) && sc.act[n]) { const q = Math.min(per(A.sewer), sc.v[n * K + FOUL]); sc.v[n * K + FOUL] -= q; a.led.sky[FOUL] -= q; }
  // gas pockets of the rock: mined into, they let go at once and then seep for a day
  const T = s.tick, blow = (i, q) => { const n = slotAt(i); a.led.src[DAMP] += q; if (!n) { a.led.sky[DAMP] -= q; return; } at(n); sc.v[n * K + DAMP] += q; };
  for (const [i, amt] of rock.gas) {
    if (s.L.terrain[i] === TER.ROCK || find(a.pk, i) >= 0) continue;
    a.pk.splice(-1 - find(a.pk, i), 0, [i, T + TICKS_PER_DAY]);
    blow(i, amt * A.pocket.per);
  }
  for (const p of a.pk) if (p[1] > T) blow(p[0], per(A.pocket.hour));
}
/** Steam turns to water, damp dries, and enough water makes a puddle. */
function cool(n) {
  const { s, t, a, sc } = X, o = n * K, temp = tempOfNode(s, t.id[n]), x = sc.v[o + STEAM], led = a.led;
  if (x > 0) {
    const row = GAS[STEAM].cools.find((r) => temp < r[0]), q = Math.min(x, Math.ceil((x * row[1]) / 1000));
    sc.v[o + STEAM] -= q; sc.wet[n] += q; led.cv[STEAM] -= q; led.w[0] += q;
  }
  const vol = t.vol[n];
  if (sc.wet[n] >= PER_DEPTH && sc.wet[n] >= A.wet.tile * vol && puddle(s, a, t.id[n], vol)) { sc.wet[n] -= PER_DEPTH; led.w[2] += PER_DEPTH; }
  if (sc.wet[n] > 0) { const q = Math.min(sc.wet[n], Math.ceil((sc.wet[n] * A.wet.dry) / (1000 * STEPS_H)) + vol); sc.wet[n] -= q; led.w[1] += q; }
}
/** One film of water on a dry floor tile of the node; false when it already has its share of puddles. */
function puddle(s, a, id, vol) {
  const fl = s.L.fluid, b = boxOf(s, id);
  if (!fl || !b) return false;
  let have = 0;
  for (const p of a.pd) if (X.m.lab[p[0]] === id) have++;
  if (have >= Math.max(1, Math.floor(vol / A.wet.puddleTiles))) return false;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    const i = (b.z * H + y) * W + x;
    if (X.m.lab[i] !== id || fl[i] !== 0 || s.rt.occ[i] >= 0 || TER_FLOOR[s.L.terrain[i]] !== 1 || HOLE_T[s.L.terrain[i]] || s.L.terrain[i] === TER.STAIR_U || s.L.terrain[i] === TER.RAMP) continue;
    setFluid(s, i, 1);
    const k = find(a.pd, i);
    if (k >= 0) a.pd[k][1] = s.tick; else a.pd.splice(-1 - k, 0, [i, s.tick]);
    return true;
  }
  return false;
}
/** A puddle steam left dries in a day. */
function dryPuddles(s, a) {
  if (!a.pd.length) return;
  a.pd = a.pd.filter(([i, at]) => {
    if (s.tick - at < A.wet.puddleHours * TICKS_PER_HOUR) return true;
    if (s.L.fluid && (s.L.fluid[i] & (FL.DEPTH | FL.EMBER | FL.SOURCE)) === 1) setFluid(s, i, 0);
    return false;
  });
}
/** Fires and flames in air too thin to burn go out (and burn again when air comes back). */
function starve() {
  const { s, a, sc } = X, S = A.starve, out = new Set(a.out), before = a.out.length ? a.out.join() : '';
  const airPm = (n) => pmOf(sc.v[n * K + AIR], sc.fill[n]);
  if (out.size) { const lit = new Set(FIRES.map((f) => f[0].id)); for (const id of a.out) if (!lit.has(id)) out.delete(id); }
  let fresh = null;
  for (const [b, , e] of FIRES) {
    const n = slotAt(e.v), low = n && sc.act[n] ? airPm(n) : 1000;
    if (out.has(b.id)) { if (low >= S.lit) out.delete(b.id); } else if (low < S.out && isBurning(s, b)) { out.add(b.id); if (!fresh) fresh = b; }
  }
  a.out = [...out].sort((p, q) => p - q);
  if (a.out.join() !== before) { s.rt.dirty.light = true; s.rt.dirty.temperature = true; }
  if (fresh) tell(s, a, X.t.id[slotAt(bInfo(fresh).v)], 'fire', 8, bInfo(fresh).v);
  const w = worldRec(s);
  if (w && w.fire) for (const i of w.fire.map((f) => f[0])) { const n = slotAt(i); if (n && sc.act[n] && airPm(n) < S.out) extinguish(s, i, S.douse); }
}
/** A flame in firedamp: it goes off, breaks what stands near and hurts who stands near, and lights nothing. */
const blastListeners = [];
/** Subscribe to blasts: fn(s, { i, cell, gas }). Returns an unsubscribe. */
export function onGasBlast(fn) { blastListeners.push(fn); return () => { const k = blastListeners.indexOf(fn); if (k >= 0) blastListeners.splice(k, 1); }; }
function burnOff() {
  const { s, t, a, sc } = X;
  for (const k of HOT) {
    const B = GAS[k].burns, other = G[B.with], makes = G[B.makes], ripe = sc.list.filter((n) => sc.v[n * K + k] * 1000 >= B.at * sc.fill[n] && sc.v[n * K + other] > 0);
    for (const n of ripe) {
      const i = flameIn(n);
      if (i < 0) continue;
      const q = Math.min(sc.v[n * K + k], sc.v[n * K + other]);
      turn(n, k, makes, q); turn(n, other, makes, q);
      blast(s, i, pmOf(q, sc.fill[n]), t.id[n]);
    }
  }
  void a;
}
/** The first open flame in slot n (a tile on fire, a lit fire, a bare light), or -1. */
function flameIn(n) {
  const { s } = X, w = worldRec(s);
  for (const f of (w && w.fire) || []) if (slotAt(f[0]) === n) return f[0];
  for (const b of s.bld) {
    if (!b || b.st !== 'done') continue;
    const e = bInfo(b);
    if ((e.k === B_FIRE || e.k === B_LIGHT) && slotAt(e.v) === n && isBurning(s, b)) return e.v;
  }
  return -1;
}
function blast(s, i, pm, node) {
  const z = (i / PLANE) | 0, x = i % W, y = ((i % PLANE) / W) | 0, R = A.blast.r, near = (bx, by) => Math.max(Math.abs(bx - x), Math.abs(by - y)) <= R;
  for (const b of s.bld.filter((q) => q && q.st === 'done' && (q.z | 0) === z && near(q.x, q.y))) { b.hp -= A.blast.bld; if (b.hp <= 0) removeBuilding(s, b, true); }
  checkHanging(s, i);
  for (const c of s.col) {
    if (!alive(c) || (c.z | 0) !== z || !near(Math.floor(c.x / 32), Math.floor(c.y / 32))) continue;
    const h = hash3(c.id, s.tick, 71);
    damage(s, c, 1 + (h % 5), 'blunt', A.blast.blunt);   // never the head
    if (alive(c)) damage(s, c, 1 + ((h >>> 8) % 5), 'burn', A.blast.burn);
  }
  const ev = { i, cell: cellIx(i), gas: Math.min(255, Math.floor((pm * 13) / 6)), node };
  if ('firedamp' in EVENTS) emit(s, 'firedamp', ev);
  for (const fn of blastListeners) fn(s, ev);
}

// ---- people ----------------------------------------------------------------------------------------------------------------
const stepAt = (k, l) => GAS[k].steps.find((r) => r[1] === l)[0];
const CHOKE_SM = stepAt(SMOKE, 'choking'), SMOKY_SM = stepAt(SMOKE, 'smoky'), CHOKE_FO = stepAt(FOUL, 'choking'), STALE_FO = stepAt(FOUL, 'stale');
const TH = Object.freeze(['damp_room', 'smoky_room', 'choking_smoke', 'foul_air']);
const setThought = (s, c, id, has, on) => { if (on === has) return false; if (on) addThought(s, c, id); else removeThought(c, id); return !on; };
/** The thoughts of bad air, the way out of it, and harm for those who stay (twice an hour's tenth: every second step). */
function people() {
  const { s, t, sc } = X;
  let routes = 3;
  for (const c of s.col) {
    if (!alive(c) || !c.thoughts) continue;
    const lungs = traitFlag(c, 'hp.smokeOk');   // v0.11.2: Iron Lungs
    const i = tileOfCol(c), n = i < 0 ? 0 : slotAt(i), o = n * K, on = n && sc.act[n];
    let had = 0;
    for (const e of c.thoughts) { const k = TH.indexOf(e[0]); if (k >= 0) had |= 1 << k; }
    const r = on ? rankOf(sc.v, o, sc.fill[n]) : 0, L = AIR_STEPS[r];
    if (!r && !had && !(c.hp.air > 0)) continue;
    const sm = on && !lungs ? pmOf(sc.v[o + SMOKE], sc.fill[n]) : 0, fo = on && !lungs ? pmOf(sc.v[o + FOUL], sc.fill[n]) : 0;
    const choke = sm >= CHOKE_SM || fo >= CHOKE_FO || (on && sc.v[o + AIR] * 1000 < A.thin * sc.fill[n]), bySmoke = choke && sm * 2 >= fo;
    setThought(s, c, 'damp_room', !!(had & 1), !choke && fo >= STALE_FO);
    setThought(s, c, 'smoky_room', !!(had & 2), !choke && sm >= SMOKY_SM);
    const left = setThought(s, c, 'choking_smoke', !!(had & 4), choke && bySmoke), left2 = setThought(s, c, 'foul_air', !!(had & 8), choke && !bySmoke);
    if ((left || left2) && !choke) addThought(s, c, 'fresh_air');
    // harm comes slowly to those who stay, and steam burns at once
    const H1 = A.harm, per = TICKS_PER_HOUR / (2 * A.every);
    if (choke) {
      c.hp.air = (c.hp.air | 0) + 1;
      if (c.hp.air > H1.after * per && c.hp.air % per === 0) damage(s, c, 'torso', 'blunt', H1.dmg);
    } else if (c.hp.air > 0) { c.hp.air -= 2; if (c.hp.air <= 0) delete c.hp.air; }
    if (!alive(c)) continue;
    if (L === 'scalding') { damage(s, c, 1 + (hash3(c.id, s.tick, 73) % 5), 'burn', H1.burn); if (!alive(c)) continue; }
    if (routes > 0 && (choke || L === 'scalding' || fo >= A.leave) && walkOut(s, c, i, choke || L === 'scalding')) routes--;
  }
  void t;
}
const STAY = Object.freeze(['leaveAir', 'fleeFire', 'rescue', 'tend', 'firefight', 'douse', 'fight', 'flee']);
/** Send colonist c out of bad air: an hour or so by the nearest good air. Returns true when a way was looked for. */
function walkOut(s, c, from, bad) {
  if (c.hp.down || c.drafted) return false;
  const j = c.job;
  if (j && (STAY.includes(j.type) || (j.type === 'sleep' && !bad))) return false;
  const to = nearestGood(s, from);
  if (to < 0) return true;
  if (c.job) endJob(s, c, END.INTERRUPT);
  beginJob(s, c, makeJob('leaveAir', -1, [TOIL.goto(to), TOIL.wait(A.harm.stay)], { need: true }));
  return true;
}
let seen = null, gen = 0, queue = null;
/** The nearest walkable voxel whose air is fresh or only smoky enough to stand in, or -1 (a bounded search from `from`). */
function nearestGood(s, from) {
  const walk = s.rt.walkCost, ter = s.L.terrain, { sc, key } = X, MAX = 2600;
  if (!seen || seen.length !== N) { seen = new Uint32Array(N); gen = 0; }
  if (!queue) queue = new Int32Array(MAX + 8);
  gen++;
  let h = 0, q = 0;
  const go = (j) => { if (q < MAX && seen[j] !== gen && walk[j] !== 0) { seen[j] = gen; queue[q++] = j; } };
  seen[from] = gen; queue[q++] = from;
  while (h < q) {
    const i = queue[h++];
    if (i !== from && walk[i] !== WALK_DOOR) {
      const id = key(s, i), n = id === NOAIR ? -1 : slotOf(s, X.t, id);
      if (n === 0 || (n > 0 && (!sc.act[n] || (rankOf(sc.v, n * K, sc.fill[n]) <= STEP_RANK.smoky && pmOf(sc.v[n * K + FOUL], sc.fill[n]) < A.leave - 50)))) return i;
    }
    const x = i % W, y = ((i % PLANE) / W) | 0;
    if (x > 0) go(i - 1);
    if (x < W - 1) go(i + 1);
    if (y > 0) go(i - W);
    if (y < H - 1) go(i + W);
    if (upOK(ter, i)) go(i + PLANE);
    if (downOK(ter, i)) go(i - PLANE);
  }
  return -1;
}

// ---- letters ---------------------------------------------------------------------------------------------------------------
const whereOf = (z) => (D <= 1 ? 'in the hold' : z === zS ? 'on the ground level' : z > zS ? 'upstairs' : zS - z === 1 ? 'one level down' : `${zS - z} levels down`);
/** Send a letter once for a node (bit), about voxel i. Firedamp waits as an alert until it is read; the rest is small news. */
function tell(s, a, id, k, bit, i) {
  let x = find(a.al, id);
  if (x < 0) { x = -1 - x; a.al.splice(x, 0, [id, 0]); }
  if (a.al[x][1] & bit) return;
  a.al[x][1] |= bit;
  const z = (i / PLANE) | 0, p = i % PLANE, [title, text] = AIR_LETTERS[k];
  sendLetter(s, k === 'gas' ? 'incident' : 'minor', { title, text: text.replace('{where}', whereOf(z)), data: { k: 'air', edge: { x: p % W, y: (p / W) | 0, z } } });
}
/** One letter a space when its air turns, while there are people or fires in it; a new one only after it cleared. */
function letters() {
  const { s, t, a, sc } = X, L = [[FOUL, 'stale', 1], [SMOKE, 'smoke', 2], [DAMP, 'gas', 4]];
  for (const n of sc.list) {
    if (!sc.act[n]) continue;
    const id = t.id[n];
    for (const [k, word, bit] of L) {
      const pm = pmOf(sc.v[n * K + k], sc.fill[n]), warn = GAS[k].warn;
      if (pm >= warn && (sc.who[n] > 0 || (k === DAMP && sc.src[n]))) {
        const b = boxOf(s, id);
        let i = id > 0 ? id : -1;
        if (i < 0) for (let y = b.y0; y <= b.y1 && i < 0; y++) for (let x = b.x0; x <= b.x1; x++) if (X.m.lab[(b.z * H + y) * W + x] === id) { i = (b.z * H + y) * W + x; break; }
        if (i >= 0) tell(s, a, id, word, bit, i);
      } else if (a.al.length && pm * 2 < warn) { const x = find(a.al, id); if (x >= 0) a.al[x][1] &= ~bit; }
    }
    if (a.al.length && !a.out.length) { const x = find(a.al, id); if (x >= 0) a.al[x][1] &= ~8; }
  }
  if (a.al.length) a.al = a.al.filter((r) => r[1] !== 0 && (find(a.n, r[0]) >= 0));
}

// ---- the tick --------------------------------------------------------------------------------------------------------------
/** Slot 'spatial': the map is whole before anything moves a wall this tick (after a load). */
/** After a load the map is made on the first tick and its openings a level a tick, ready before the first step (no hitch). */
function mapSystem(s) {
  const m = MAPS.get(s.rt) || mapOf(s);
  if (!m || m.cold >= D) return;
  const z = m.cold++;
  if (!m.lv[z]) m.lv[z] = levelEdges(s, m, z);
}
/** A new stair or a floor over a hole joins two spaces and changes no room, so no rooms or warmth pass calls gasReshape: the last word of the tick does. */
function lateSystem(s) { const d = s.rt.dirty; if (d.tiles.length && !d.rooms && !d.temperature) gasReshape(s); }
/** Called by air.js in its slot: true when this model runs the hold (and the old cells rest). */
export function gasSystem(s) {
  if (s.tick % A.every === 0) gasStep(s);
  return true;
}
export function installGas() {
  onTempPass(gasReshape);
  if (tickSystems().some((x) => x.name === 'gas-map')) return;
  registerSystem('spatial', 'gas-map', mapSystem, 90);
  registerSystem('colony', 'gas-late', lateSystem, 990);
}

// ---- the reads (UI, sensors, the old shapes) --------------------------------------------------------------------------------
const pct = (x, fill) => Math.floor((x * 100 + fill / 2) / fill);
/** The line of node id with its fill: { v: [amounts], fill, wet, temp }. A space with no line is fresh. */
function readNode(s, id) {
  const temp = tempOfNode(s, id);
  if (id === 0) return { v: null, fill: 1, wet: 0, temp };
  const fill = fillOf(Math.max(1, volumeOf(s, id)), temp), r = rowOf(gasRec(s), id);
  return { v: r ? r.slice(ROW) : null, fill, wet: r ? r[1] : 0, temp };
}
function summary(id, q) {
  const o = { node: id, pressure: 100 };
  for (let k = 0; k < K; k++) o[GAS[k].id] = q.v ? pct(q.v[k], q.fill) : k === AIR ? 100 : 0;
  if (q.v) o.pressure = pct(sum(q.v, 0), q.fill);
  o.temp = q.temp;
  o.level = q.v ? AIR_STEPS[rankOf(q.v, 0, q.fill)] : 'fresh';
  return o;
}
export function gasAt(s, i) {
  const id = nodeAt(s, i);
  return id === NOAIR ? null : summary(id, readNode(s, id));
}
export function gasUnits(s, i, kind) {
  const k = gasIndex(kind), id = nodeAt(s, i);
  if (k < 0 || id === NOAIR || id === 0) return 0;
  const q = readNode(s, id);
  return q.v ? q.v[k] : k === AIR ? q.fill : 0;
}
/** Which way the bad air goes between two nodes: 1 out of `p`, -1 into it, 0 even. */
function flowSign(p, q) {
  const bad = (x) => (x.v ? 1000 - pmOf(x.v[AIR], Math.max(x.fill, sum(x.v, 0))) : 0), pr = (x) => (x.v ? pmOf(sum(x.v, 0), x.fill) : 1000), d = pr(p) - pr(q), e = bad(p) - bad(q);
  return Math.abs(d) > 10 ? Math.sign(d) : Math.abs(e) > 5 ? Math.sign(e) : 0;
}
export function gasNode(s, id) {
  if (!Number.isInteger(id) || (id !== 0 && volumeOf(s, id) <= 0)) return null;
  const me = readNode(s, id), out = { ...summary(id, me), volume: volumeOf(s, id), openings: [], made: [], why: null, fix: null };
  if (id === 0) return out;
  const b = boxOf(s, id), ways = new Map(), other = new Map(), hour = (g) => Math.max(1, Math.round((g * 100) / me.fill));
  const read = (q) => { let r = other.get(q); if (!r) other.set(q, r = readNode(s, q)); return r; };
  const add = (to, by, g, at, dir) => { const key = by + ':' + to; let e = ways.get(key); if (!e) ways.set(key, e = { to, by, g: 0, at, dir }); e.g += g; };
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
    const i = (b.z * H + y) * W + x;
    if (selfKey(s, i) !== id) continue;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = i + dy * W + dx, q = selfKey(s, j);
      if (q === id) continue;
      if (q !== NOAIR) { if (id < 0) add(q, 'open', q ? A.way.tile : A.way.sky, j, [dx, dy]); continue; }
      if (s.rt.occ[j] < 0 || (s.rt.walkCost[j] !== WALK_DOOR && !lockedDoor(s, s.bld[s.rt.occ[j]]))) continue;
      const g = doorLeak(s.bld[s.rt.occ[j]].def);
      for (const [ex, ey] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const px = nx + ex, py = ny + ey; if (px < 0 || py < 0 || px >= W || py >= H) continue; const r = selfKey(s, (b.z * H + py) * W + px); if (r !== NOAIR && r !== id) add(r, 'doorshut', g, j, [dx, dy]); }
    }
    if (id > 0 && s.rt.skyZ && b.z >= s.rt.skyZ[y * W + x]) add(0, 'sky', A.way.sky, i, [0, -1]);
    const t = s.L.terrain, kind = (v) => (t[v] === TER.AIR ? 'shaft' : 'stairs');
    if (openDown(s, i)) { const q = selfKey(s, i - PLANE); if (q !== NOAIR && q !== id) add(q, kind(i), A.way.stairs, i, [0, 1]); }
    if (i + PLANE < N && openDown(s, i + PLANE) && !(b.z >= s.rt.skyZ[y * W + x])) { const q = selfKey(s, i + PLANE); if (q !== NOAIR && q !== id) add(q, kind(i + PLANE), A.way.stairs, i, [0, -1]); }
  }
  const made = new Map(), note = (k, n = 1) => made.set(k, (made.get(k) || 0) + n);
  let fan = 0, chim = false, vent = false;
  for (const q of s.bld) {
    if (!q || q.st !== 'done' || (q.z | 0) !== b.z || q.x < b.x0 - 3 || q.y < b.y0 - 3 || q.x > b.x1 + 3 || q.y > b.y1 + 3) continue;
    const e = bInfo(q);
    if (e.k === B_NONE || e.k === B_LIGHT || e.k === B_SEWER || e.k === B_PIT) continue;
    if (e.k === B_GRILLE) { const p = grillePair(s, q, selfKey); if (p && (p[0] === id || p[1] === id)) add(p[0] === id ? p[1] : p[0], 'grille', A.way.grille, e.v, p[0] === id ? [p[2], p[3]] : [-p[2], -p[3]]); continue; }
    if (nodeAt(s, e.v) !== id) continue;
    if (e.k === B_FIRE) { if (isBurning(s, q)) note(q.def); } else if (e.k === B_CHIM) { chim = true; add(0, 'chimney', A.way.chimney, e.v, [0, -1]); } else if (e.k === B_VENT) { vent = true; add(0, 'vent', A.way.vent, e.v, [0, -1]); } else fan = Math.max(fan, fanPct(s, q));
  }
  const inHere = (i) => nodeAt(s, i) === id, w = s.colony && s.colony.world;
  for (const c of s.col || []) if (alive(c)) { const i = tileOfCol(c); if (i >= 0 && inHere(i)) note('people'); }
  for (const f of (w && w.fire) || []) if (inHere(f[0])) note('fire');
  const filth = s.colony && s.colony.work && s.colony.work.filth;
  if (Array.isArray(filth)) for (const f of filth) if (inHere(f[0])) note('refuse', f[1] | 0);
  for (const it of s.items || []) if (it && A.corpseKinds.includes(it.k) && !it.holder && (it.z | 0) === b.z && inHere(((it.z | 0) * H + it.y) * W + it.x)) note('corpse');
  for (const i of rockOf(s).seep) if (inHere(i)) note('seep');
  const mul = 100 + Math.floor((fan * A.fan) / 100);
  out.fan = fan;
  out.openings = [...ways.values()].map((e) => ({ to: e.to === 0 ? 'sky' : e.to, by: e.by, rate: flowSign(me, e.to === 0 ? { v: null, fill: 1 } : read(e.to)) * hour((e.g * mul) / 100), at: e.at, dir: e.dir })).sort((p, q) => Math.abs(q.rate) - Math.abs(p.rate) || p.at - q.at);
  const say = out.level === 'smoky' || (out.level === 'choking' && out.smoke * 2 >= out.foul) ? 'fire' : 'people', first = (k) => (k === 'people' ? say === 'people' : k !== 'refuse' && k !== 'corpse' && k !== 'seep' ? say === 'fire' : say === 'people');
  out.made = [...made.entries()].sort((p, q) => (first(q[0]) ? 1 : 0) - (first(p[0]) ? 1 : 0) || q[1] - p[1] || (p[0] < q[0] ? -1 : 1));
  if (out.level !== 'fresh') {
    out.why = { key: 'air.why.' + out.level, args: { smoke: out.smoke, foul: out.foul, firedamp: out.firedamp, steam: out.steam, air: out.air } };
    out.fix = say === 'fire' && !chim ? 'chimney' : !out.openings.length ? 'door' : !vent ? 'vent' : !fan ? 'fan' : 'vent';
  }
  return out;
}
/** The books: { sum, want } per gas id, equal at every tick (nothing is lost or made up). */
export function gasBalance(s) {
  const a = gasRec(s), out = {};
  for (let k = 0; k < K; k++) {
    let t = 0;
    if (a) for (const r of a.n) t += r[ROW + k];
    out[GAS[k].id] = { sum: t, want: a ? a.led.sky[k] + a.led.src[k] + a.led.cv[k] : 0 };
  }
  if (a) out.water = { sum: a.n.reduce((t, r) => t + r[1], 0), want: a.led.w[0] - a.led.w[1] - a.led.w[2] };
  return out;
}

// ---- the old shapes (air.js cells 0-255, atmos2.js rooms) ---------------------------------------------------------------
const byte = (x) => (x > 255 ? 255 : x);
const OLD_NONE = Object.freeze({ smoke: 0, foul: 0, gas: 0, damp: 0, steam: 0 });
/** One line in the old 0-255 values: smoke 60 smoky and 150 choking, foul 60 stale 96 bad 160 choking, gas past 128 explosive. */
function oldOf(s, r) {
  const vol = Math.max(1, volumeOf(s, r[0])), fill = fillOf(vol, tempOfNode(s, r[0])), pm = (k) => pmOf(r[ROW + k], fill);
  const foul = byte(Math.floor((pm(FOUL) * 2) / 5));
  return { smoke: byte(Math.floor((pm(SMOKE) * 3) / 4)), foul, gas: byte(Math.floor((pm(DAMP) * 13) / 6)), damp: Math.max(foul, byte(Math.floor((r[1] * 60) / (vol * A.wet.damp)))), steam: byte(Math.floor((pm(STEAM) * 2) / 3)) };
}
export function oldAirAt(s, i) { const a = gasRec(s), id = a ? nodeAt(s, i) : 0, r = id === 0 || id === NOAIR ? null : rowOf(a, id); return r ? oldOf(s, r) : OLD_NONE; }
export function oldAirRoom(s, id) { const a = gasRec(s), rec = id > 0 && s.rt.rooms ? s.rt.rooms[id] : null, r = a && rec ? rowOf(a, rec.first) : null; return r ? oldOf(s, r) : OLD_NONE; }
const viewMemo = new WeakMap();
/** The record in the old cells' shape: every cell the worst of the spaces in it (rebuilt when the lines change). */
export function oldAirView(s) {
  const a = gasRec(s);
  if (!a) return null;
  let e = viewMemo.get(a);
  const T = Math.floor(s.tick / A.every);
  if (e && e.n === a.n && e.rooms === s.rt.rooms && e.T === T) return e.view;
  const C = CW * CH * D, view = { v: 1, smoke: new Uint8Array(C), foul: new Uint8Array(C), gas: new Uint8Array(C), pk: a.pk, vent: new Uint8Array(C), acc: new Uint8Array(C) };
  const lay = (c, o) => { if (o.smoke > view.smoke[c]) view.smoke[c] = o.smoke; if (o.foul > view.foul[c]) view.foul[c] = o.foul; if (o.gas > view.gas[c]) view.gas[c] = o.gas; };
  for (const r of a.n) {
    const o = oldOf(s, r);
    if (r[0] < 0) { lay(-1 - r[0], o); continue; }
    const b = boxOf(s, r[0]), id = s.rt.room[r[0]], done = new Set();
    if (!b) continue;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = (b.z * H + y) * W + x; if (s.rt.room[i] !== id) continue; const c = cellIx(i); if (!done.has(c)) { done.add(c); lay(c, o); } }
  }
  viewMemo.set(a, { n: a.n, rooms: s.rt.rooms, T, view });
  return view;
}
