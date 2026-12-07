// The depot (owner E; EMBERCROWN-CITY.md 4.5, 4.2 "Crash safety"; step C7.4). The map side of the bridge between the
// live district and the city ledger; the record side is js/game/city/flows.js (M).
//
// A depot (js/data/structures/storage.js row 'depot', G) is one per district, built with its footprint within
// DEPOT.edge tiles of a map edge (the road leaves there), and only in a hold that belongs to a city (s.cityId).
// It is a storage building: haulers may store on it like a shelf.
//   OUT: every DEPOT.scanTicks a finished depot takes the whole stacks lying on its own tiles that it sends (their
//        kind is on its send list, or the depot stands in a stockpile zone whose filter takes them), unforbidden and
//        claimed by no job. Each leaves the map at once and becomes one log line [id, kind, +n] in the hold's own
//        state: the outbox of 4.2, saved with the hold (the pagehide quick-save keeps it). flows.js syncDepot applies
//        the lines whose id is above the record's ack to the live district's ledger stock, exactly once.
//   IN:  syncDepot moves goods that reached the live district's ledger (carts, orders) into `inn` with a log line
//        [id, kind, -n]. The depot unloads `inn` as stacks on ground tiles around it (never on its own tiles, so an
//        arrival is never sent back), as far as there is room; the rest waits in `inn`.
//
// Saved state (plain JSON on the colony record, made when a depot first scans; a hold without a depot has none):
//   s.colony.depot = { v: 1, b, seq, send: [kind], log: [[id, kind, n]], inn: [[kind, n]], mats: {kind: mat}, room }
//   b: the depot's building id (or -1); seq: the last log id; send: kinds it sends (sorted); log: lines the record has
//   not been told are committed (flows.js trimDepot drops them); inn: goods at the depot waiting for room; mats: the
//   material each kind last left with (the ledger counts kinds only, so arrivals take it back); room: free stack
//   slots around the depot at the last scan (flows.js pulls at most that many stacks).
// Determinism: no draws. Buildings in s.bld order, tiles in footprint then ring order, stacks in id order, kinds sorted.
//
// Hooks into other owners' code (requests in the C7.4 report): work/index.js installWork() calls installDepot();
// stockpiles.js ownRule asks depotRule for a depot off any stockpile; A adds the 'depotSend' command.

import { W, H, idx, inB } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { bldById, zoneById } from '../core/state.js';
import { structDef, sizeOf } from '../core/content.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { stacksOn, getItem, take, putAt, freeCount, countOn, capAt, stackLimit, makeBundle, storeBldAt } from './items.js';
import { zoneAccepts } from './stockpiles.js';

export const DEPOT = Object.freeze({
  edge: 3,          // the footprint must come within this many tiles of a map edge
  scanTicks: 20,    // a depot sends and unloads this often (1 s at 1x)
  ring: 4,          // arrivals are put on ground tiles up to this many tiles around the footprint
  logMax: 4096,     // log lines kept unacknowledged (a hold far from a save; the oldest go first)
});
export const isDepotDef = (d) => !!d && d.id === 'depot';
const isDepot = (b) => !!b && b.st === 'done' && isDepotDef(structDef(b.def));
const isDepotAny = (b) => !!b && isDepotDef(structDef(b.def));

/** The hold's finished depot (lowest id), or null. */
export function depotOf(s) {
  const r = s.colony && s.colony.depot;
  if (r && r.b >= 0) { const b = bldById(s, r.b); if (isDepot(b)) return b; }
  for (const b of s.bld) if (isDepot(b)) return b;
  return null;
}
/** The depot record, made on first use. */
export function depotRec(s) {
  if (!s.colony.depot) s.colony.depot = { v: 1, b: -1, seq: 0, send: [], log: [], inn: [], mats: {}, room: 0 };
  return s.colony.depot;
}

/** The footprint's corners [x0, y0, x1, y1] (inclusive). */
function rectOf(d, x, y, rot = 0) { const [w, h] = sizeOf(d, rot); return [x, y, x + w - 1, y + h - 1]; }

// ---- Placement --------------------------------------------------------------------------------------
/** Why depot def d cannot stand at (x, y, rot), or null. */
export function depotPlaceWhy(s, d, x, y, rot = 0) {
  if (!isDepotDef(d)) return null;
  if (s.cityId === undefined || s.cityId === null) return 'a depot needs a second district to send to';
  if (s.bld.some(isDepotAny)) return 'one depot per district';
  const [x0, y0, x1, y1] = rectOf(d, x, y, rot);
  const near = x0 < DEPOT.edge || y0 < DEPOT.edge || x1 >= W - DEPOT.edge || y1 >= H - DEPOT.edge;
  return near ? null : 'build a depot near the map edge, where the road leaves';
}
const placeHook = (s, d, x, y, rot) => { const why = depotPlaceWhy(s, d, x, y, rot); return why ? { ok: false, reason: why } : null; };

// ---- What the depot sends ----------------------------------------------------------------------------
/** The depot's tiles (voxels), footprint order. */
export function depotTiles(b) {
  const z = b.z | 0, [x0, y0, x1, y1] = rectOf(structDef(b.def), b.x, b.y, b.rot | 0), out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inB(x, y, z)) out.push(idx(x, y, z));
  return out;
}
/** Does the depot on tile i send stack `it`? Its send list, or the stockpile zone it stands in. */
export function depotSends(s, it, i) {
  if (!it || it.f || it.name) return false;
  const r = s.colony.depot;
  if (r && r.send.includes(it.k)) return true;
  const zid = s.L.zone[i];
  if (!zid) return false;
  const z = zoneById(s, zid);
  return zoneAccepts(z, it);
}
/** Does the hold's depot send kind k (its send list, or a stockpile zone over its tiles taking it)? */
export function depotSendsKind(s, k) {
  const r = s.colony && s.colony.depot;
  if (r && r.send.includes(k)) return true;
  const b = depotOf(s);
  if (!b) return false;
  const probe = { k, m: r && r.mats[k] !== undefined ? r.mats[k] : null, q: 0, n: 1, f: false, name: null };
  return depotTiles(b).some((i) => depotSends(s, probe, i));
}
/** stockpiles.js ownRule for a depot off any stockpile: only its send list, at Preferred (PRI.PREFERRED). */
export function depotRule(s, b, pri = 2) {
  return { pri, ok: (it) => !it.f && !it.name && !!(s.colony.depot && s.colony.depot.send.includes(it.k)) };
}
/** Set the send list (the 'depotSend' command and the Districts sheet). kinds: item kinds; replaces the list. */
export function setDepotSend(s, kinds) {
  const r = depotRec(s);
  r.send = [...new Set((kinds || []).filter((k) => typeof k === 'string' && k))].sort();
  return r.send;
}

// ---- The log (the outbox of 4.2) ---------------------------------------------------------------------
/** Append one log line; returns its id. n > 0: left the map; n < 0: came off the ledger. */
export function logLine(s, k, n) {
  const r = depotRec(s);
  const id = ++r.seq;
  r.log.push([id, k, n]);
  if (r.log.length > DEPOT.logMax) r.log.splice(0, r.log.length - DEPOT.logMax);
  return id;
}

function sendStacks(s, b) {
  const r = depotRec(s);
  let sent = 0;
  for (const i of depotTiles(b)) {
    for (const id of stacksOn(s, i).slice().sort((a, c) => a - c)) {
      const it = getItem(s, id);
      if (!depotSends(s, it, i) || freeCount(s, id) < it.n) continue;   // claimed by a hauler or a bill: not yet
      const k = it.k, m = it.m;
      const got = take(s, id, it.n);
      if (!got) continue;
      if (m !== null && m !== undefined) r.mats[k] = m;
      logLine(s, k, got.n);
      sent += got.n;
    }
  }
  return sent;
}

/** Ground tiles around the depot (rings out from the footprint, fixed order), never the depot's own tiles. */
function aroundTiles(s, b) {
  const own = new Set(depotTiles(b));
  const z = b.z | 0, [x0, y0, x1, y1] = rectOf(structDef(b.def), b.x, b.y, b.rot | 0);
  const out = [];
  for (let r = 1; r <= DEPOT.ring; r++) {
    for (let y = y0 - r; y <= y1 + r; y++) for (let x = x0 - r; x <= x1 + r; x++) {
      if (Math.max(x0 - x, x - x1, y0 - y, y - y1) !== r || !inB(x, y, z)) continue;
      const i = idx(x, y, z);
      if (!own.has(i) && !storeBldAt(s, i)) out.push(i);
    }
  }
  return out;
}
/** Units of kind k (material m) tile i can still take. */
function roomOn(s, i, k, m) {
  const cap = capAt(s, i);
  if (cap <= 0) return 0;
  const lim = stackLimit(k);
  let n = Math.max(0, cap - countOn(s, i)) * lim;
  for (const id of stacksOn(s, i)) { const it = getItem(s, id); if (it && it.k === k && it.m === m && !it.f && !it.name && it.q === 0) n += lim - it.n; }
  return n;
}

function unloadInn(s, b) {
  const r = depotRec(s);
  const tiles = aroundTiles(s, b);
  let w = 0;
  for (const e of r.inn) {
    const [k] = e;
    const m = r.mats[k] === undefined ? null : r.mats[k];
    for (const i of tiles) {
      if (e[1] <= 0) break;
      const can = Math.min(e[1], roomOn(s, i, k, m));
      if (can <= 0) continue;
      const bd = makeBundle(k, m, 0, can);
      putAt(s, bd, i);
      e[1] -= can - bd.n;
    }
    if (e[1] > 0) r.inn[w++] = e;
  }
  r.inn.length = w;
  let free = 0;
  for (const i of tiles) { const c = capAt(s, i); if (c > 0) free += Math.max(0, c - countOn(s, i)); }
  r.room = free;
}

/** One depot scan: send, then unload arrivals. Returns units sent. */
export function depotScan(s) {
  const b = depotOf(s);
  if (!b) { if (s.colony.depot) s.colony.depot.b = -1; return 0; }
  const r = depotRec(s);
  r.b = b.id;
  const sent = sendStacks(s, b);
  unloadInn(s, b);
  return sent;
}

/** Goods in `inn` waiting at the depot, by kind. */
export function waiting(s) {
  const out = {};
  const r = s.colony && s.colony.depot;
  if (r) for (const [k, n] of r.inn) out[k] = (out[k] || 0) + n;
  return out;
}

function depotTick(s) {
  if (s.tick % DEPOT.scanTicks !== 0) return;
  if (!s.colony.depot && !s.bld.some(isDepot)) return;   // no record in a hold that never had a depot
  depotScan(s);
}

/** Register the 'depot' tick system, the placement rule and the 'depotSend' applier (idempotent). */
export function installDepot() {
  if (!BUS.canPlace.includes(placeHook)) BUS.canPlace.push(placeHook);
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'depot')) registerSystem('colony', 'depot', depotTick);
  if ('depotSend' in COMMANDS) registerApplier('depotSend', (s, c) => { setDepotSend(s, c.kinds); return { ok: true }; });
}
