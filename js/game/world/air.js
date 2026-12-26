// The air sim (owner B; EMBERCROWN-WORLD.md 6.3, G16, Stage W5.2): smoke, foul air and firedamp on fixed cells.
//
//   Cells. One cell per 16 x 16 x 1 cluster (grid.clusterOf): CW * CH * D = 1,280 at 128 x 128 x 20 (576 Small).
//   Each cell holds three u8 values. They are saved in RUNTIME as s.rt.air (A's rtcontract key `air`, class saved;
//   null for a hold that has none, so a realm-less or pre-W5 hold hashes as before):
//     s.rt.air = { v: 1, smoke, foul, gas: Uint8Array(C), pk: [[voxel, until]], vent, acc: Uint8Array(C) }
//   vent is the sky-open walkable voxel count per cell the steps vent by (capped 255); acc is the rolling count of the
//   pass in progress (one row set y = tick % 20 (mod 20) per tick, so no tick scans the whole plane). pk lists the gas pockets that have been mined into, sorted by voxel; a pocket seeps +1 gas a step until `until`.
//   Gas pockets are the pristine meta's dormant rows ['gas', voxel, seed]: mapgen3 places them in GEN3 v2 worlds,
//   world amendment 1 (amend/1.js) adds them to older holds. A pocket opens the first step its voxel is not rock.
//
//   Links. Two cells exchange air when the colonist region graph (regions.js, doors passable) has a link between a
//   region of one and a region of the other: planar across the cluster border, or vertical at a stair or ramp. The
//   exchange weight is w = min(4, links), counting a link through a closed door (walkCost WALK_DOOR at either
//   crossing tile) as 0 and a held-open door as 1; doors are read live each step, because a door changes no
//   linkStamp. The cell pair list is a pure cache keyed by the link arrays' identity (= linkStamp; F25): a hit
//   equals a rebuild and nothing caps a miss (airCacheClear drops it; the air test checks that).
//
//   Step. Every AIR.every (20) ticks, integer maths only, from the saved buffers into a scratch buffer:
//     new = old + sources - decay                                   (per cell; decay = old * rate >> 10)
//     per pair (c, n), c < n, in index order: f = trunc((old[c] - old[n]) * w / 64); new[c] -= f; new[n] += f
//     per cell with k sky-open walkable voxels (the standing voxel at skyZ of each column): new -= ventRate(k, wind)
//     clamp to 0..255
//   The exchange moves the same integer from one cell to the other (trunc toward zero, so two cells never swap),
//   which conserves the total exactly; at most 6 links of weight 4 give away 24/64 of a difference, so a cell never
//   overshoots its neighbour and the step never oscillates.
//
//   Sources and sinks (AIR.src; G's rows when they land in balance.js WORLD.air):
//     smoke  a lit forge, kiln, smelter, bloomery, smokehouse, glassworks, stove or campfire (fuel.isBurning) in a cell
//            with no chimney (flag 'chimney') +3; a burning tile +20; a Great fire +1. Sinks: the sky vent, a vent
//            shaft (flag 'vent') -12 a step, a fan (flag 'fan') pushing its cell's air through its held-open doors.
//     foul   corpses and carcasses +2; refuse (E's filth) +1 per 4 units in the cell; a Hollow seep (dormant 'seep'
//            row) +4; a cell with more than 6 colonists asleep +1 per sleeper above 6. Sinks: vents, decay (+10 %
//            with a soapworks, flag 'soap', in the hold), cleaning (filth gone).
//            C4.3 sanitation (EMBERCROWN-CITY.md 8.2, the Crown tech `sanitation`): every cell within one cell (the
//            cell itself and its 4 planar neighbours on the same level) of a built sewer channel loses AIR.sewer.near
//            (1) foul a step, once per cell however many sewers are near; refuse in a cell with a built cesspit counts
//            at 1 per AIR.sewer.pitPer (8) units, not 4 (the pit is covered). Both rows are new ids gated by the
//            tech, so no older hold has one and its hashes stay identical.
//     gas    a mined pocket: 120-200 at once (its row seed), then +1 a step for a day. Sinks: vents only (no decay).
//   Firedamp blast (blastCheck): gas > 128 in a cell with a flame (a burning heat or light structure, a burning
//   tile): fire at the flame's voxel, AIR.blast.bldDmg to every structure within radius 3 on its level, a cave-in
//   check at the voxel (support.checkHanging), gas 0, the 'firedamp' event (A's EVENTS) and onBlast listeners (F:
//   wounds; K: the Annals). Effects of the values are read by their owners through airAt / smokeAt / foulAt / gasAt.
//
//   Entry (G31): the record is made by the first step of a fortress (D > 1) while AIR is on (A's flags.js; setAir is
//   the debug switch for tests and the bench). A hold that carries s.rt.air steps it whatever the flag says.

import { W, H, D, PLANE, CW, CH, TER, getBit } from '../core/grid.js';
import { TICKS_PER_DAY } from '../core/time.js';
import * as FLAGS from '../core/flags.js';
import { EVENTS, emit } from '../core/events.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { removeBuilding } from '../core/apply.js';
import { structDef, hasFlag, sizeOf } from './defs.js';
import { WALK_DOOR } from './pass.js';
import { isBurning } from './fuel.js';
import { weatherV2 } from './weather.js';
import { worldRec, findKey, putKey } from './worldrec.js';
import { ignite } from './fire.js';
import { checkHanging } from './support.js';
import { pristineOf } from '../save/pristine.js';
import { fanPct } from './power.js';   // v0.10.1 MEC
import { installAtmos2 } from './atmos2.js';   // v0.9 ATM: the room air model (inert while ATMOS2 is off)
import { gasRec, gasSystem, installGas, oldAirAt, oldAirView, onGasBlast } from './gas.js';   // v0.10.2 AIR: the one gas model (FLOW3); the reads below answer from it

export const AIR_V = 1;
// (G: rows for js/data/balance.js WORLD.air; they live here until that request lands.)
export const AIR = Object.freeze({
  every: 20,                                  // ticks per step (2 game minutes)
  maxW: 4,                                    // exchange weight cap per cell pair
  decay: Object.freeze({ smoke: 32, foul: 32, foulSoap: 35, gas: 0 }),   // per 1024 of the value, per step
  src: Object.freeze({ bench: 3, fire: 20, hearth: 1 /* a Great fire's ring: little smoke */, corpse: 2, filthPer: 4, seep: 4, crowd: 6 }),
  smokeDefs: Object.freeze(['forge', 'kiln', 'smelter', 'bloomery', 'smokehouse', 'glassworks', 'stove', 'campfire']),
  corpseKinds: Object.freeze(['corpse', 'carcass']),
  vent: Object.freeze({ shaft: 12, per: 16, wind: 64, max: 32 }),   // ventRate = 1 + open / per + speed / wind (cap max)
  fanPush: 8,                                 // a fan moves (value * fanPush) >> 6 through each held-open door link
  pocket: Object.freeze({ lo: 120, span: 81, seepDays: 1 }),
  levels: Object.freeze({ bad: 96, worse: 160, warn: 64, blast: 128 }),
  blast: Object.freeze({ r: 3, bldDmg: 120 }),
  sewer: Object.freeze({ near: 1, pitPer: 8 }),   // C4.3: foul -1 a step per cell near a sewer; refuse under a cesspit / 8
});

// ---- the switch (G31) -------------------------------------------------------------------------------------------------
let AIR_DEBUG = null;
/** Debug switch (?air=1, tests, the bench): true or false overrides the flag (tests of the legacy path set false since W5.9 turned AIR on); null returns to the flag. */
export function setAir(on) { AIR_DEBUG = on === null || on === undefined ? null : !!on; }
export const airOn = () => (AIR_DEBUG === null ? FLAGS.AIR === true : AIR_DEBUG);

// ---- the record ----------------------------------------------------------------------------------------------------
export const airCells = () => CW * CH * D;
/** A fresh air record for the current map size (all zero). */
export function newAir() {
  const C = airCells();
  return { v: AIR_V, smoke: new Uint8Array(C), foul: new Uint8Array(C), gas: new Uint8Array(C), pk: [], vent: new Uint8Array(C), acc: new Uint8Array(C) };
}
/** The hold's air record, or null (no air sim: D = 1, or never made). */
export const airOf = (s) => (s && s.rt && s.rt.air ? (s.rt.air.v === AIR_V ? s.rt.air : gasRec(s) ? oldAirView(s) : null) : null);   // v0.10.2: a FLOW3 hold gives a read-only copy in this shape
/** The cell of voxel i (the cluster index). */
export const cellOf = (i) => { const z = (i / PLANE) | 0, r = i - z * PLANE; return (z * CH + (((r / W) | 0) >> 4)) * CW + ((r % W) >> 4); };
/** [smoke, foul, gas] at voxel i ([0, 0, 0] with no record). F reads this for thoughts, illness and warnings. */
export function airAt(s, i) { if (gasRec(s)) { const o = oldAirAt(s, i); return [o.smoke, o.foul, o.gas]; } const a = airOf(s); if (!a) return [0, 0, 0]; const c = cellOf(i); return [a.smoke[c], a.foul[c], a.gas[c]]; }
export const smokeAt = (s, i) => { if (gasRec(s)) return oldAirAt(s, i).smoke; const a = airOf(s); return a ? a.smoke[cellOf(i)] : 0; };
export const foulAt = (s, i) => { if (gasRec(s)) return oldAirAt(s, i).foul; const a = airOf(s); return a ? a.foul[cellOf(i)] : 0; };
export const gasAt = (s, i) => { if (gasRec(s)) return oldAirAt(s, i).gas; const a = airOf(s); return a ? a.gas[cellOf(i)] : 0; };
/** The worst value at voxel i and which one ('smoke' | 'foul' | 'gas'), for the Air overlay and alerts. */
export function worstAt(s, i) {
  const [sm, fo, ga] = airAt(s, i);
  return ga >= sm && ga >= fo ? { k: 'gas', v: ga } : fo >= sm ? { k: 'foul', v: fo } : { k: 'smoke', v: sm };
}

// ---- the cell pair cache (pure, keyed by the link arrays: linkStamp) ------------------------------------------------
//   { P, pc, pn: Int32Array(P) the cells (pc < pn), start: Int32Array(P + 1), ta, tb: Int32Array the crossing
//     voxels of each pair's links, in link order }
let pairCache = new WeakMap();
export const airCacheStats = { builds: 0 };
/** Drop the cell pair cache (tests: a cold cache answers the same). */
export function airCacheClear() { pairCache = new WeakMap(); }
export function pairsOf(g) {
  let t = pairCache.get(g.links);
  if (t) return t;
  const L = g.links.length;
  const order = [];
  for (let l = 0; l < L; l++) { const a = cellOf(g.ta[l]), b = cellOf(g.tb[l]); if (a !== b) order.push([a < b ? a : b, a < b ? b : a, l]); }
  order.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  let P = 0;
  for (let k = 0; k < order.length; k++) if (k === 0 || order[k][0] !== order[k - 1][0] || order[k][1] !== order[k - 1][1]) P++;
  const pc = new Int32Array(P), pn = new Int32Array(P), start = new Int32Array(P + 1), ta = new Int32Array(order.length), tb = new Int32Array(order.length);
  let p = -1;
  for (let k = 0; k < order.length; k++) {
    const [a, b, l] = order[k];
    if (p < 0 || pc[p] !== a || pn[p] !== b) { p++; pc[p] = a; pn[p] = b; start[p] = k; }
    ta[k] = g.ta[l]; tb[k] = g.tb[l];
  }
  start[P] = order.length;
  t = { P, pc, pn, start, ta, tb };
  pairCache.set(g.links, t);
  airCacheStats.builds++;
  return t;
}

// ---- scratch (allocated on first use for the map size; never saved) ------------------------------------------------
//   nS, nF, nG: the new values; mark: per-cell bits (1 chimney, 2 vent shaft, 4 fan); flame: a flame's voxel (-1 none);
//   sleep, u: sleepers and filth units. Sparse arrays are reset through `touched`, so a step never sweeps them whole.
let SC = null;
function scratch(C) {
  if (SC && SC.C === C) return SC;
  SC = { C, nS: new Int32Array(C), nF: new Int32Array(C), nG: new Int32Array(C), mark: new Uint8Array(C), flame: new Int32Array(C).fill(-1),
    sleep: new Uint8Array(C), u: new Int32Array(C), touched: new Int32Array(C), nt: 0, seen: new Uint8Array(C), fl: new Int32Array(C), nfl: 0,
    bench: new Int32Array(256), nb: 0 };
  return SC;
}
const touch = (sc, c) => { if (!sc.seen[c]) { sc.seen[c] = 1; sc.touched[sc.nt++] = c; } };
function untouch(sc) {
  for (let k = 0; k < sc.nt; k++) { const c = sc.touched[k]; sc.seen[c] = 0; sc.mark[c] = 0; sc.flame[c] = -1; sc.sleep[c] = 0; sc.u[c] = 0; }
  sc.nt = 0; sc.nfl = 0; sc.nb = 0;
}

// ---- structure kinds (a pure memo of the content data and of each building record's fixed fields) ----------------
const K_NONE = 0, K_BENCH = 1, K_HEARTH = 2, K_CHIMNEY = 3, K_VENT = 4, K_FAN = 5, K_SOAP = 6, K_FLAME = 7, K_SEWER = 8, K_PIT = 9, K_FUEL = 16;
const K_MASK = 15;
// scratch mark bits per cell: 1 chimney, 2 vent shaft, 4 fan, 8 sewer, 16 cesspit, 32 near a sewer (C4.3)
const M_SEWER = 8, M_PIT = 16, M_NEAR = 32;
const kindMemo = new Map();
function kindOf(id) {
  let k = kindMemo.get(id);
  if (k !== undefined) return k;
  const d = structDef(id), base = id.includes(':') ? id.split(':')[0] : id;
  k = K_NONE;
  if (d) {
    if (base === 'hearth') k = K_HEARTH;
    else if (hasFlag(d, 'chimney')) k = K_CHIMNEY;
    else if (hasFlag(d, 'vent')) k = K_VENT;
    else if (hasFlag(d, 'fan')) k = K_FAN;
    else if (hasFlag(d, 'soap') || base === 'soapworks') k = K_SOAP;
    else if (base === 'sewer') k = K_SEWER;
    else if (base === 'cesspit') k = K_PIT;
    else if (AIR.smokeDefs.includes(base)) k = K_BENCH;
    else if ((d.heat > 0 && !hasFlag(d, 'noflame')) || (d.light && d.light.fuel)) k = K_FLAME;   // v0.10.2 PIPE: a radiator is no flame
    if (k !== K_NONE && d.light && d.light.fuel && d.light.fuel.perDay > 0) k |= K_FUEL;   // burns fuel: ask fuel.isBurning
  }
  kindMemo.set(id, k);
  return k;
}
// building record -> { def, k, v (the footprint's middle voxel), c, fuel } (def, x, y, z and rot never change on a record)
const bMemo = new WeakMap();
function bInfo(b) {
  let e = bMemo.get(b);
  if (e && e.def === b.def) return e;
  const k = kindOf(b.def) & K_MASK;
  let v = -1;
  if (k !== K_NONE) { const d = structDef(b.def), [w, h] = sizeOf(d, b.rot | 0), x = Math.min(W - 1, b.x + (w >> 1)), y = Math.min(H - 1, b.y + (h >> 1)); v = ((b.z | 0) * H + y) * W + x; }
  e = { def: b.def, k, v, c: v >= 0 ? cellOf(v) : -1 };
  bMemo.set(b, e);
  return e;
}

/** The gas pocket rows ([[voxel, amount]]) and seep voxels of the hold, from the pristine meta. Pure memo. */
const pocketMemo = new WeakMap();
const NO_ROWS = Object.freeze({ v: Object.freeze([]), seeps: Object.freeze([]) });
function rowsOf(s) {
  const p = pristineOf(s), rows = p && p.meta && p.meta.dormant;
  if (!rows) return NO_ROWS;
  let hit = pocketMemo.get(rows);
  if (hit && hit.n === rows.length) return hit;
  const v = [], seeps = [];
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    if (r[0] === 'gas') v.push([r[1] | 0, AIR.pocket.lo + ((r[2] >>> 0) % AIR.pocket.span)]);
    else if (r[0] === 'seep') seeps.push(r[1] | 0);
  }
  hit = { n: rows.length, v, seeps };
  pocketMemo.set(rows, hit);
  return hit;
}
export const pocketsOf = (s) => rowsOf(s).v;

// ---- the step ------------------------------------------------------------------------------------------------------
const NO_OPTS = Object.freeze({});

/** Mark the per-cell building flags (chimneys, vent shafts, fans, flames) and list the lit benches and Great fires. Returns true with a soapworks. */
// per state: building slot -> the record seen there, its kind and info (a slot reused by a new record is re-read)
const slotMemo = new WeakMap();
function scanBuildings(s, sc) {
  let soap = false;
  const bld = s.bld;
  let m = slotMemo.get(s);
  if (!m) { m = { b: [], k: [], e: [] }; slotMemo.set(s, m); }
  for (let k = 0; k < bld.length; k++) {
    const b = bld[k];
    if (!b || b.st !== 'done') continue;
    let kk, e;
    if (m.b[k] === b) { kk = m.k[k]; if (kk === K_NONE) continue; e = m.e[k]; }
    else { kk = kindOf(b.def); e = kk === K_NONE ? null : bInfo(b); m.b[k] = b; m.k[k] = kk; m.e[k] = e; if (!e) continue; }
    const c = e.c;
    if (e.k === K_SOAP) { soap = true; continue; }
    if (e.k === K_FAN && fanPct(s, b) <= 0) continue;   // v0.10.1 MEC: held still, or its shaft stands
    if (e.k === K_CHIMNEY || e.k === K_VENT || e.k === K_FAN) { touch(sc, c); sc.mark[c] |= e.k === K_CHIMNEY ? 1 : e.k === K_VENT ? 2 : 4; continue; }
    if (e.k === K_SEWER || e.k === K_PIT) { touch(sc, c); sc.mark[c] |= e.k === K_SEWER ? M_SEWER : M_PIT; continue; }
    if ((kk & K_FUEL) && !isBurning(s, b)) continue;   // a fuelled light or fire with no fuel is cold
    touch(sc, c);
    if (sc.flame[c] < 0) { sc.flame[c] = e.v; sc.fl[sc.nfl++] = c; }
    if (e.k === K_BENCH || e.k === K_HEARTH) { if (sc.nb === sc.bench.length) { const nb = new Int32Array(sc.nb * 2); nb.set(sc.bench); sc.bench = nb; } sc.bench[sc.nb++] = e.k === K_HEARTH ? -1 - c : c; }
  }
  return soap;
}
/** Add the sources of one step to sc.nS / nF / nG (already old - decay); scanBuildings ran first. */
function addSources(s, a, sc) {
  const S = AIR.src, nS = sc.nS, nF = sc.nF, nG = sc.nG;
  for (let k = 0; k < sc.nb; k++) { const c = sc.bench[k]; if (c < 0) nS[-1 - c] += S.hearth; else if (!(sc.mark[c] & 1)) nS[c] += S.bench; }
  const fire = worldRec(s).fire;
  for (let k = 0; k < fire.length; k++) {
    const i = fire[k][0], c = cellOf(i);
    nS[c] += S.fire;
    touch(sc, c);
    if (sc.flame[c] < 0) { sc.flame[c] = i; sc.fl[sc.nfl++] = c; }
  }
  const items = s.rt.idx && s.rt.idx.items;
  if (items) for (const kind of AIR.corpseKinds) {
    const ids = items[kind];
    if (ids) for (let k = 0; k < ids.length; k++) { const it = s.items[ids[k]]; if (it) nF[cellOf(((it.z | 0) * H + it.y) * W + it.x)] += S.corpse; }
  }
  const filth = s.colony.work && s.colony.work.filth;
  if (Array.isArray(filth) && filth.length) {
    for (let k = 0; k < filth.length; k++) { const c = cellOf(filth[k][0]); touch(sc, c); sc.u[c] += filth[k][1] | 0; }
    for (let k = 0; k < sc.nt; k++) { const c = sc.touched[k]; if (sc.u[c]) nF[c] += (sc.u[c] / (sc.mark[c] & M_PIT ? AIR.sewer.pitPer : S.filthPer)) | 0; }   // refuse: +1 per 4 units (8 under a cesspit)
  }
  const R = rowsOf(s);
  for (let k = 0; k < R.seeps.length; k++) nF[cellOf(R.seeps[k])] += S.seep;
  for (const col of s.col) {
    if (!col || (col.hp && col.hp.dead) || !col.job || col.job.type !== 'sleep') continue;
    const c = cellOf(((col.z | 0) * H + Math.floor(col.y / 32)) * W + Math.floor(col.x / 32));
    touch(sc, c);
    if (++sc.sleep[c] > S.crowd) nF[c] += 1;   // +1 per sleeper above 6
  }
  // gas pockets: open the ones mined into (all at once), then the open ones seep +1 a step until `until`
  const pk = a.pk, T = s.tick;
  for (const [v, amt] of R.v) {
    if (s.L.terrain[v] === TER.ROCK || findKey(pk, v) >= 0) continue;
    putKey(pk, [v, T + AIR.pocket.seepDays * TICKS_PER_DAY]);
    nG[cellOf(v)] += amt;
  }
  for (let k = 0; k < pk.length; k++) if (pk[k][1] > T) nG[cellOf(pk[k][0])] += 1;
}

/**
 * Add the sky-open walkable voxels (the standing voxel at skyZ, if walkable) of rows y = ph, ph + every, ... to
 * `acc` per cell (capped at 255). The air system scans one row set per tick, so a full pass is spread over the 20
 * ticks of a step; acc is saved, so a reload mid-pass continues identically.
 */
export function scanVents(s, acc, ph, every = AIR.every) {
  const walk = s.rt.walkCost, skyZ = s.rt.skyZ;
  if (!skyZ) return;
  for (let y = ph; y < H; y += every) {
    const row = y * W, cy = y >> 4;
    for (let x = 0; x < W; x++) {
      const c = row + x, z = skyZ[c];
      if (z >= D || walk[z * PLANE + c] === 0) continue;
      const k = (z * CH + cy) * CW + (x >> 4);
      if (acc[k] < 255) acc[k]++;
    }
  }
}
/** Every sky-open walkable voxel per cell, in one pass (a new record; tests). */
export function countVents(s, out) { out.fill(0); scanVents(s, out, 0, 1); return out; }
// ventRate by open count for one wind speed band (speed / AIR.vent.wind): 4 tables of 256, made on first use
const VTAB = [];
function ventTab(speed) {
  const b = Math.min(3, (speed / AIR.vent.wind) | 0);
  let t = VTAB[b];
  if (!t) { t = VTAB[b] = new Uint8Array(256); for (let k = 1; k < 256; k++) t[k] = ventRate(k, b * AIR.vent.wind); }
  return t;
}
/** Units vented to the sky per step from a cell with `open` sky-open walkable voxels at wind speed `speed` (0-255). */
export const ventRate = (open, speed = 0) => (open > 0 ? Math.min(AIR.vent.max, 1 + ((open / AIR.vent.per) | 0) + ((speed / AIR.vent.wind) | 0)) : 0);

/**
 * One air step (a pure function of the saved state; writes s.rt.air, plus a blast's effects). The vent counts are
 * a.vent (opts.vent overrides them). opts (tests): { sources: false } skips every source, sink and blast but the
 * exchange and the vents of opts.vent; { decay: false } skips the decay.
 */
export function stepAir(s, a = airOf(s), opts = NO_OPTS) {
  if (!a) return null;
  const C = a.smoke.length, sc = scratch(C), oS = a.smoke, oF = a.foul, oG = a.gas, nS = sc.nS, nF = sc.nF, nG = sc.nG;
  const wx = weatherV2(s), speed = wx && wx.wind ? wx.wind[1] | 0 : 0, src = opts.sources !== false;
  const soap = src ? scanBuildings(s, sc) : false;
  const dS = opts.decay === false ? 0 : AIR.decay.smoke, dF = opts.decay === false ? 0 : soap ? AIR.decay.foulSoap : AIR.decay.foul;
  nS.set(oS); nF.set(oF); nG.set(oG);   // new = old (+ sources + exchange - decay(old) - vent, below)
  if (src) addSources(s, a, sc);
  const g = s.rt.regionGraph && s.rt.regionGraph.col;
  if (g && g.links && g.links.length) {
    const t = pairsOf(g), walk = s.rt.walkCost, maxW = AIR.maxW, st = t.start, ta = t.ta, tb = t.tb, mark = sc.mark;
    for (let p = 0; p < t.P; p++) {
      const c = t.pc[p], n = t.pn[p];
      const sc0 = oS[c], sn0 = oS[n], fc0 = oF[c], fn0 = oF[n], gc0 = oG[c], gn0 = oG[n];
      const fan = src && ((mark[c] | mark[n]) & 4) !== 0;
      if ((sc0 | sn0 | fc0 | fn0 | gc0 | gn0) === 0) continue;   // nothing to move
      let w = 0;
      for (let k = st[p], e = st[p + 1]; k < e && w < maxW; k++) if (walk[ta[k]] !== WALK_DOOR && walk[tb[k]] !== WALK_DOOR) w++;
      if (w) {
        let d = sc0 - sn0, f;
        if (d) { f = d > 0 ? (d * w) >> 6 : -((-d * w) >> 6); nS[c] -= f; nS[n] += f; }
        d = fc0 - fn0;
        if (d) { f = d > 0 ? (d * w) >> 6 : -((-d * w) >> 6); nF[c] -= f; nF[n] += f; }
        d = gc0 - gn0;
        if (d) { f = d > 0 ? (d * w) >> 6 : -((-d * w) >> 6); nG[c] -= f; nG[n] += f; }
        if (fan) {   // a fan pushes its cell's air through the pair's open links (held-open doors and plain openings)
          const from = mark[c] & 4 ? c : n, to = from === c ? n : c, P = AIR.fanPush;
          const fs = (oS[from] * P) >> 6, ff = (oF[from] * P) >> 6, fg = (oG[from] * P) >> 6;
          nS[from] -= fs; nS[to] += fs; nF[from] -= ff; nF[to] += ff; nG[from] -= fg; nG[to] += fg;
        }
      }
    }
  }
  const vent = opts.vent || a.vent, tab = ventTab(speed);
  if (src) for (let k = 0; k < sc.nt; k++) { const c = sc.touched[k]; if (sc.mark[c] & 2) { const r = AIR.vent.shaft; nS[c] -= r; nF[c] -= r; nG[c] -= r; } }
  if (src) sewerSinks(sc, nF);
  for (let c = 0; c < C; c++) {
    const s1 = nS[c], f1 = nF[c], g1 = nG[c];
    if ((s1 | f1 | g1) === 0) { if (oS[c] | oF[c] | oG[c]) { oS[c] = 0; oF[c] = 0; oG[c] = 0; } continue; }   // still air
    const r = tab[vent[c]];
    const v1 = s1 - r - ((oS[c] * dS) >> 10), v2 = f1 - r - ((oF[c] * dF) >> 10), v3 = g1 - r;
    oS[c] = v1 < 0 ? 0 : v1 > 255 ? 255 : v1;
    oF[c] = v2 < 0 ? 0 : v2 > 255 ? 255 : v2;
    oG[c] = v3 < 0 ? 0 : v3 > 255 ? 255 : v3;
  }
  if (src) {
    const fl = sc.fl, nf = sc.nfl;   // the flame cells in cell order (insertion sort: a short list)
    for (let k = 1; k < nf; k++) { const v = fl[k]; let j = k - 1; while (j >= 0 && fl[j] > v) { fl[j + 1] = fl[j]; j--; } fl[j + 1] = v; }
    for (let k = 0; k < nf; k++) { const c = fl[k]; if (oG[c] > AIR.levels.blast) blast(s, a, c, sc.flame[c]); }
    untouch(sc);
  }
  return a;
}

/** C4.3: foul -AIR.sewer.near once in every cell within one planar cell of a sewer (sources only; marks via touch). */
function sewerSinks(sc, nF) {
  const nt = sc.nt;   // the cells touched so far; neighbours appended below are never sewers themselves
  for (let k = 0; k < nt; k++) {
    const c = sc.touched[k];
    if (!(sc.mark[c] & M_SEWER)) continue;
    const cx = c % CW, r = (c / CW) | 0, cy = r % CH;
    near(sc, nF, c);
    if (cx > 0) near(sc, nF, c - 1);
    if (cx < CW - 1) near(sc, nF, c + 1);
    if (cy > 0) near(sc, nF, c - CW);
    if (cy < CH - 1) near(sc, nF, c + CW);
  }
}
function near(sc, nF, c) { touch(sc, c); if (sc.mark[c] & M_NEAR) return; sc.mark[c] |= M_NEAR; nF[c] -= AIR.sewer.near; }
/** C4.3 (tests, the overlay): the cells a built sewer clears this step, sorted. */
export function sewerCells(s) {
  const out = new Set();
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (kindOf(b.def) & K_MASK) !== K_SEWER) continue;
    const c = bInfo(b).c, cx = c % CW, cy = ((c / CW) | 0) % CH;
    out.add(c);
    if (cx > 0) out.add(c - 1);
    if (cx < CW - 1) out.add(c + 1);
    if (cy > 0) out.add(c - CW);
    if (cy < CH - 1) out.add(c + CW);
  }
  return [...out].sort((a, b) => a - b);
}

// ---- the firedamp blast --------------------------------------------------------------------------------------------
const blastListeners = [];
/** Subscribe to blasts: fn(s, { i, cell, gas }) (F: wounds within AIR.blast.r; K: the Annals). Returns an unsubscribe. */
export function onBlast(fn) { blastListeners.push(fn); const off = onGasBlast(fn); return () => { off(); const k = blastListeners.indexOf(fn); if (k >= 0) blastListeners.splice(k, 1); }; }
/** The blast rule: every cell with gas > AIR.levels.blast and a flame (flame[cell] = its voxel, -1 none) blows, in cell order. */
export function blastCheck(s, a, flame) {
  const out = [];
  for (let c = 0; c < a.gas.length; c++) {
    if (a.gas[c] <= AIR.levels.blast || flame[c] < 0) continue;
    out.push(blast(s, a, c, flame[c]));
  }
  return out;
}
/** One firedamp blast in cell c from the flame at voxel i. */
export function blast(s, a, c, i) {
  const gas = a.gas[c], z = (i / PLANE) | 0, x = i % W, y = ((i % PLANE) / W) | 0, R = AIR.blast.r;
  a.gas[c] = 0;
  ignite(s, i, 100);
  const hit = [];
  for (const b of s.bld) {
    if (!b || (b.z | 0) !== z || b.st !== 'done') continue;
    if (Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) > R) continue;
    hit.push(b);
  }
  for (const b of hit) { b.hp -= AIR.blast.bldDmg; if (b.hp <= 0) removeBuilding(s, b, true); }
  checkHanging(s, i);
  const ev = { i, cell: c, gas };
  if ('firedamp' in EVENTS) emit(s, 'firedamp', ev);
  for (const fn of blastListeners) fn(s, ev);
  return ev;
}

// ---- the tick system -----------------------------------------------------------------------------------------------
/** Tick system (slot 'weather', after the weather): a vent row set every tick, one step every AIR.every ticks (D > 1). */
export function airSystem(s) {
  if (gasSystem(s)) return;   // v0.10.2 AIR: FLOW3 runs the hold's air; the cells rest
  if (D < 2) return;
  let a = airOf(s), fresh = false;
  if (!a) {
    if (!airOn() || s.tick % AIR.every !== 0) return;
    a = s.rt.air = newAir();
    countVents(s, a.vent);   // the first step vents from a full pass; later ones from the rolling scan
    fresh = true;
  }
  const ph = s.tick % AIR.every;
  scanVents(s, a.acc, ph);   // a pass is the row sets of ticks t - 19 .. t, t a step tick
  if (ph !== 0) return;
  if (!fresh) a.vent.set(a.acc);
  a.acc.fill(0);
  stepAir(s, a);
}
export function installAir() {
  if (!tickSystems().some((x) => x.slot === 'weather' && x.name === 'air')) registerSystem('weather', 'air', airSystem, 10);
  installAtmos2();   // v0.9 ATM
  installGas();      // v0.10.2 AIR
}

/** Sum of one value over all cells (tests and the bench). */
export function airSum(a, k = 'gas') { let n = 0; const v = a[k]; for (let c = 0; c < v.length; c++) n += v[c]; return n; }
/** Is any cell at voxel i's level over the "bad air" line? (I's hint; F's thought reads its own cells.) */
export const airBadAt = (s, i) => { const [sm, fo] = airAt(s, i); return sm > AIR.levels.bad || fo > AIR.levels.bad; };
/** A fog-known cell (for alerts: never name a cell no one has seen). */
export const cellSeen = (s, i) => !!(s.L.fog && getBit(s.L.fog, i));
