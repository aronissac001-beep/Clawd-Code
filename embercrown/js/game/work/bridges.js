// v0.8 BRG: bridges over water (owner BRG; js/data/bridges2.js rows and balance). Every rule here runs only while BRIDGES2
// is on (js/game/core/flags.js; tests and the debug URL ?bridges2=1 force it with setBridges2). With it off the commands
// refuse, no record is made and no tick runs, so every hold plays and hashes as before.
//
// The span rule (planSpan, pure; the tool's preview and the bridgePlan applier share it): a straight line (a row or a
// column) on one level from tile a to tile b. Both end tiles are walkable dry banks (the anchors); every tile between them
// is water: shallow or deep terrain, ice, or a floor voxel holding water (a cavern pool, the Mere's lake), never ember.
// Between them lie 1..BRIDGE2.maxLen deck tiles, free of buildings and explored. A deck tile over shallow water (shallow
// terrain, ice, or fluid depth <= BRIDGE2.pierDepth) stands on a pier; the longest run of deck over deep water between two
// supports (a bank or a pier) is at most BRIDGE2.span[material] (wood 8, stone 14, metal 20).
//
// The record (plain JSON, made on the first bridge): s.colony.bridges2 = { v: 1, next, list: [{ id, m, z, t: [voxels in
// order from a], a, b, dir }] }. Each deck tile is a building of the material's row (rot 0 east-west, 1 north-south);
// rt.occ finds it, so no building carries a new field.
//
// Building (the Build giver, work/givers/build.js, asks buildGate): a deck blueprint is worked or supplied only when the tile
// before it along the span is its bank or a finished deck (from either end), so builders lay it from the banks outward,
// standing on the bank or the finished deck (deep water has no standing spot: they never swim). Finished decks walk at
// BRIDGE2.walk10 for everyone (world/pass.js DECK_DEFS); fluids, fish and mist read the water underneath as before; carts
// ride a finished deck as a line piece (work/carts.js).
//
// Taking down: Deconstruct on any finished deck (or the bridgeTake command) marks the whole bridge; so does a deck that went
// missing (cancelled, burnt). The bridge tick removes its unfinished decks and marks the finished ones. One builder takes
// the whole bridge down from a bank (deconHook: walk to the nearer bank, work BRIDGE2.takePct of the decks' build work);
// then every deck goes at once, everyone standing on it steps to the nearer bank and BRIDGE2.refundPct of the finished
// decks' cost lands on that bank.
// Determinism: the record's list order, tile order along a span, buildings in id order; no stream draws.

import { W, H, D, PLANE, TER, TER_FLOOR, idx, tx, ty, tz, getBit } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { registerApplier } from '../core/commands.js';
import { bldById } from '../core/state.js';
import { structDef } from '../core/content.js';
import { addBuilding, removeBuilding, needOf } from '../core/apply.js';
import { BRIDGES2 } from '../core/flags.js';
import { FL, DECK_DEFS } from '../world/pass.js';
import { TICKS_PER_MIN } from '../core/time.js';
import { T, makeJob, registerEffect, keyBld, keyId } from './jobs.js';
import { spawn } from './items.js';
import { release, colTile } from './reserve.js';
import { reachableFrom, distTo } from './windex.js';
import { setBuildGate, setDeconHook, buildWork } from './construct.js';
import { BRIDGE2 } from '../../data/bridges2.js';

let FORCE = null;
/** Is BRIDGES2 on (the flag, or a test or debug override)? */
export const bridges2On = () => (FORCE === null ? BRIDGES2 : FORCE);
/** Tests and ?bridges2=1: force the rules on or off (null: back to the flag). */
export function setBridges2(on) { FORCE = on === null || on === undefined ? null : !!on; }

export const isDeckDef = (id) => DECK_DEFS.has(id);
export const deckDefOf = (mat) => BRIDGE2.defs[mat] || null;
/** The bridge material of a deck def id ('wood', 'stone', 'metal'), or null. */
export const matOfDeck = (id) => BRIDGE2.mats.find((m) => BRIDGE2.defs[m] === id) || null;

// ---- Water and banks ------------------------------------------------------------------------------
const NO_PIER = new Uint8Array(32);
NO_PIER[TER.STAIR_U] = 1; NO_PIER[TER.STAIR_D] = 1; NO_PIER[TER.STAIR_UD] = 1; NO_PIER[TER.RAMP] = 1; NO_PIER[TER.RAMP_TOP] = 1;
/** Water at voxel i: 0 none, 1 shallow (a pier stands here), 2 deep. Ember is never water. */
export function waterAt(s, i) {
  const t = s.L.terrain[i];
  if (t === TER.DEEP) return 2;
  if (t === TER.SHALLOW || t === TER.ICE) return 1;
  const fl = s.L.fluid;
  const v = fl ? fl[i] : 0;
  if (!v || (v & FL.EMBER) || !(v & FL.DEPTH) || !TER_FLOOR[t] || NO_PIER[t]) return 0;
  return (v & FL.DEPTH) <= BRIDGE2.pierDepth ? 1 : 2;
}
/** A bank: walkable, dry, and not itself a bridge deck. */
export const bankAt = (s, i) => s.rt.walkCost[i] !== 0 && !waterAt(s, i) && !deckOn(s, i);
function deckOn(s, i) { const id = s.rt.occ[i]; const b = id >= 0 ? s.bld[id] : null; return !!b && DECK_DEFS.has(b.def); }
function explorer(s) {
  const f = s.L.fog;
  let any = false;
  for (let k = 0; k < f.length; k++) if (f[k]) { any = true; break; }
  return (i) => !any || getBit(f, i) === 1;
}

/**
 * The span from tile a to tile b on level z for material mat (pure). The drag snaps to its longer axis.
 * @returns {{ ok, why, vars, tiles: number[], piers: number[], a, b, dir, len, run, cost: object }}
 *   why: a brg2.why.* string key (vars for it) or null; tiles: the deck voxels in order from a; piers: their indexes.
 */
export function planSpan(s, a, b, z = 0, mat = 'wood') {
  const out = { ok: false, why: null, vars: null, tiles: [], piers: [], a: -1, b: -1, dir: 0, len: 0, run: 0, cost: {} };
  const zz = D > 1 ? z | 0 : 0;
  const dx = b.x - a.x, dy = b.y - a.y;
  const horiz = Math.abs(dx) >= Math.abs(dy);
  const n = horiz ? Math.abs(dx) : Math.abs(dy);
  const sx = horiz ? Math.sign(dx) : 0, sy = horiz ? 0 : Math.sign(dy);
  out.dir = horiz ? 0 : 1;
  const span = BRIDGE2.span[mat];
  if (!span) { out.why = 'brg2.why.mat'; return out; }
  const line = [];
  for (let k = 0; k <= n; k++) {
    const x = a.x + sx * k, y = a.y + sy * k;
    if (x < 0 || y < 0 || x >= W || y >= H) { out.why = 'brg2.why.edge'; return out; }
    line.push(idx(x, y, zz));
  }
  out.a = line[0]; out.b = line[line.length - 1];
  out.tiles = line.slice(1, -1);
  out.len = out.tiles.length;
  if (n < 2) { out.why = 'brg2.why.short'; return out; }
  if (!bankAt(s, out.a)) { out.why = waterAt(s, out.a) ? 'brg2.why.startWater' : 'brg2.why.startBank'; return out; }
  // the deck runs until the first dry tile: the far bank must be that tile, at the end of the drag
  const seen = explorer(s);
  let run = 0;
  for (let k = 0; k < out.tiles.length; k++) {
    const i = out.tiles[k], w = waterAt(s, i);
    if (!w) { out.why = s.rt.walkCost[i] !== 0 ? 'brg2.why.landMid' : 'brg2.why.blocked'; out.vars = { n: k + 1 }; return out; }
    if (s.rt.occ[i] >= 0) { out.why = 'brg2.why.busy'; return out; }
    if (!seen(i)) { out.why = 'brg2.why.fog'; return out; }
    if (w === 1) { out.piers.push(k); run = 0; } else { run++; out.run = Math.max(out.run, run); }
  }
  if (!bankAt(s, out.b)) { out.why = waterAt(s, out.b) ? 'brg2.why.endWater' : 'brg2.why.endBank'; return out; }
  if (out.len > BRIDGE2.maxLen) { out.why = 'brg2.why.long'; out.vars = { n: BRIDGE2.maxLen }; return out; }
  if (out.run > span) { out.why = 'brg2.why.span'; out.vars = { n: out.run, max: span }; return out; }
  const per = needOf(structDef(deckDefOf(mat)), null);
  for (const k of Object.keys(per).sort()) out.cost[k] = per[k] * out.len;
  out.ok = true;
  return out;
}

// ---- The record ---------------------------------------------------------------------------------------
/** The bridge record (null when no bridge was ever planned). */
export const bridgesRec = (s) => (s.colony && s.colony.bridges2) || null;
function liveRec(s) {
  if (!s.colony.bridges2) s.colony.bridges2 = { v: 1, next: 1, list: [] };
  return s.colony.bridges2;
}
/** The bridges, in record order ([] when none). */
export const bridgesOf = (s) => { const r = bridgesRec(s); return r ? r.list : []; };
/** The bridge whose deck covers voxel i, or null. */
export function bridgeAt(s, i) { for (const g of bridgesOf(s)) if (g.z === tz(i) && g.t.includes(i)) return g; return null; }
/** The deck building on span tile k of bridge g (any state), or null. */
export function deckOf(s, g, k) {
  const id = s.rt.occ[g.t[k]];
  const b = id >= 0 ? s.bld[id] : null;
  return b && DECK_DEFS.has(b.def) ? b : null;
}
const doneAt = (s, g, k) => { const b = deckOf(s, g, k); return !!b && b.st === 'done'; };
/** Is bridge g finished (every deck done)? */
export const bridgeDone = (s, g) => g.t.every((_, k) => doneAt(s, g, k));
/** Is bridge g being taken down? */
export const bridgeTaking = (g) => !!g.x;

/** bridgePlan applier: { x0, y0, x1, y1, z?, mat }. */
function planCmd(s, c) {
  if (!bridges2On()) return { ok: false, reason: 'bridges are not available yet' };
  const z = D > 1 ? c.z | 0 : 0;
  const p = planSpan(s, { x: c.x0, y: c.y0 }, { x: c.x1, y: c.y1 }, z, c.mat);
  if (!p.ok) return { ok: false, reason: whyText(p) };
  const r = liveRec(s), id = r.next++;
  const g = { id, m: c.mat, z, t: p.tiles.slice(), a: p.a, b: p.b, dir: p.dir };
  r.list.push(g);
  const ids = [];
  for (const i of g.t) {
    const b = addBuilding(s, deckDefOf(c.mat), tx(i), ty(i), p.dir, null, z ? { z } : {});
    ids.push(b.id);
  }
  return { ok: true, id, ids, n: ids.length };
}
/** bridgeTake applier: { id } (a bridge id) or { bId } (one of its decks): the whole bridge comes down. */
function takeCmd(s, c) {
  if (!bridges2On()) return { ok: false, reason: 'bridges are not available yet' };
  let g = null;
  if (Number.isInteger(c.id)) g = bridgesOf(s).find((x) => x.id === c.id) || null;
  else if (Number.isInteger(c.bId)) { const b = bldById(s, c.bId); g = b ? bridgeAt(s, (b.z | 0) * PLANE + b.y * W + b.x) : null; }
  if (!g) return { ok: false, reason: 'no such bridge' };
  if (g.x) return { ok: false, reason: 'already being taken down' };
  g.x = 1;
  settle(s, g);
  return { ok: true, id: g.id };
}

// English reasons for a refused command (the UI shows its own translated line from the same key).
const WHY_EN = {
  'brg2.why.mat': 'unknown bridge material', 'brg2.why.edge': 'off the map', 'brg2.why.short': 'drag from one bank across the water to the other',
  'brg2.why.startWater': 'start on dry land, not in the water', 'brg2.why.startBank': 'start on a walkable bank',
  'brg2.why.endWater': 'end on the far bank, not in the water', 'brg2.why.endBank': 'end on a walkable bank',
  'brg2.why.landMid': 'land in the way: end the bridge there', 'brg2.why.blocked': 'something solid is in the way',
  'brg2.why.busy': 'something is already built there', 'brg2.why.fog': 'unexplored water', 'brg2.why.long': 'too long',
  'brg2.why.span': 'too far over deep water without a pier',
};
const whyText = (p) => WHY_EN[p.why] || 'cannot bridge there';

// ---- Building and taking down -------------------------------------------------------------------------
/**
 * Build giver gate (construct.js setBuildGate): may the Build giver offer deck b now? Building: only a deck whose
 * neighbour along the span is a bank or a finished deck. Taking down: only the bridge's first finished deck (the
 * whole bridge is one job).
 */
export function buildGate(s, b) {
  if (!b || !DECK_DEFS.has(b.def)) return true;
  const g = bridgeAt(s, (b.z | 0) * PLANE + b.y * W + b.x);
  if (!g) return true;
  const k = g.t.indexOf((b.z | 0) * PLANE + b.y * W + b.x);
  if (g.x) {
    if (b.st !== 'done') return false;
    for (let j = 0; j < g.t.length; j++) { const o = deckOf(s, g, j); if (o && o.st === 'done') return o === b; }
    return false;
  }
  if (b.st === 'done') return true;   // an upgrade or a single deconstruct mark (the tick turns it into a take-down)
  return k === 0 || k === g.t.length - 1 || doneAt(s, g, k - 1) || doneAt(s, g, k + 1);
}
/** The take-down job for the bridge of deck b (construct.js setDeconHook), or undefined for any other building. */
export function deconHook(s, col, b) {
  if (!b || !DECK_DEFS.has(b.def)) return undefined;
  const g = bridgeAt(s, (b.z | 0) * PLANE + b.y * W + b.x);
  if (!g) return undefined;
  let end = -1, bd = Infinity;
  for (const e of [g.a, g.b]) {
    if (s.rt.walkCost[e] === 0 || !reachableFrom(s, col, e)) continue;
    const d = distTo(s, col, e);
    if (d < bd) { bd = d; end = e; }
  }
  if (end < 0) return null;
  let work = 0;
  for (let k = 0; k < g.t.length; k++) { const o = deckOf(s, g, k); if (o && o.st === 'done') work += buildWork(o); }
  const n = Math.max(1, Math.min(BRIDGE2.takeMaxMin * TICKS_PER_MIN, Math.floor((work * BRIDGE2.takePct) / 10000)));
  return { job: makeJob('deconstruct', keyBld(b.id), [T.goto(end), T.work(n, { sk: 'construction', fx: 'bridgeTake', key: keyBld(b.id) })]), claims: [[keyBld(b.id), 0]] };
}

let taking = false;
/** Take bridge g down at once: refunds on the bank voxel `at`, movers on the deck step to the nearer bank. */
export function takeDown(s, g, at = g.a) {
  const back = new Map();
  const decks = [];
  for (let k = 0; k < g.t.length; k++) { const o = deckOf(s, g, k); if (o) decks.push([k, o]); }
  for (const [, o] of decks) {
    if (o.st !== 'done') continue;
    const cost = needOf(structDef(o.def), null);
    for (const key of Object.keys(cost)) back.set(key, (back.get(key) || 0) + (cost[key] | 0));
  }
  stepOff(s, g, g.t);
  taking = true;
  try { for (const [, o] of decks) removeBuilding(s, o); } finally { taking = false; }
  dropRecord(s, g);
  const x = tx(at), y = ty(at), z = tz(at);
  for (const key of [...back.keys()].sort()) {
    const n = Math.floor((back.get(key) * BRIDGE2.refundPct) / 100);
    if (n > 0) spawn(s, key, null, 0, n, x, y, { z });
  }
  return decks.length;
}
function dropRecord(s, g) {
  const r = bridgesRec(s);
  if (!r) return;
  const k = r.list.indexOf(g);
  if (k >= 0) r.list.splice(k, 1);
}
/** Colonists, animals and foes standing on the given deck voxels of bridge g step to the nearer bank. */
function stepOff(s, g, tiles) {
  const set = new Set(tiles);
  for (const list of [s.col, s.anim, s.foes]) {
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      if (!e || typeof e.x !== 'number') continue;
      const ex = Math.min(W - 1, Math.max(0, Math.floor(e.x / 32))), ey = Math.min(H - 1, Math.max(0, Math.floor(e.y / 32)));
      const i = (D > 1 ? Math.max(0, Math.min(D - 1, e.z | 0)) * PLANE : 0) + ey * W + ex;
      if (!set.has(i)) continue;
      const k = g.t.indexOf(i);
      const to = k < g.t.length - 1 - k ? g.a : g.b;
      e.x = tx(to) * 32 + 16; e.y = ty(to) * 32 + 16;
      if (e.path) e.path = null;
    }
  }
}
registerEffect('bridgeTake', (s, col, job) => {
  const b = bldById(s, keyId(job.target));
  if (!b || !DECK_DEFS.has(b.def)) return 'targetGone';
  const g = bridgeAt(s, (b.z | 0) * PLANE + b.y * W + b.x);
  if (!g) return 'targetGone';
  release(s, col, keyBld(b.id));
  const ci = colTile(col);
  takeDown(s, g, ci === g.b || (ci !== g.a && distTo(s, col, g.b) < distTo(s, col, g.a)) ? g.b : g.a);
  return undefined;
});

/** A deck went missing or got a deconstruct mark: the bridge comes down (unfinished decks go now, finished ones are marked). */
function settle(s, g) {
  if (!g.x) {
    let cut = false;
    for (let k = 0; k < g.t.length && !cut; k++) { const o = deckOf(s, g, k); if (!o || (o.st === 'done' && o.dcon)) cut = true; }
    if (!cut) return;
    g.x = 1;
  }
  for (let k = 0; k < g.t.length; k++) {
    const o = deckOf(s, g, k);
    if (!o) continue;
    if (o.st !== 'done') { removeBuilding(s, o); continue; }
    if (!o.dcon) { o.dcon = true; for (const fn of BUS.placed) fn(s, o); }
  }
  let any = false;
  for (let k = 0; k < g.t.length; k++) if (deckOf(s, g, k)) { any = true; break; }
  if (!any) dropRecord(s, g);
}
/** The bridge tick (slot 'colony', every BRIDGE2.every ticks; quiet with no record). */
export function bridgeTick(s) {
  const r = bridgesRec(s);
  if (!r || !r.list.length || s.tick % BRIDGE2.every !== 0) return;
  for (const g of r.list.slice()) settle(s, g);
}
/** A deck removed by anyone but takeDown: the people on a finished one step to the bank first. */
function onRemoved(s, b) {
  if (taking || !b || !DECK_DEFS.has(b.def) || b.st !== 'done') return;
  const i = (b.z | 0) * PLANE + b.y * W + b.x;
  const g = bridgeAt(s, i);
  if (g) stepOff(s, g, [i]);
}

let hooked = false;
/** Install (work/index.js installWork): the commands, the Build gate, the take-down job, the tick and the removal hook. */
export function installBridges() {
  registerApplier('bridgePlan', planCmd);
  registerApplier('bridgeTake', takeCmd);
  setBuildGate(buildGate);
  setDeconHook(deconHook);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'bridges2')) registerSystem('colony', 'bridges2', bridgeTick);
  if (!hooked || !BUS.removed.includes(onRemoved)) { hooked = true; if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved); }
}
