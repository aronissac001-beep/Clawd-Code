// Mechanisms: levers, pressure plates, locked gates and linked deadfalls (owner B; doc 7.8, 7.12
// research 'mechanisms', 9.5; data js/data/structures/utility.js lever + plate, walls.js gate,
// defence.js deadfall; tuning WORLD.mech; Stage 2).
//
//   Links: a gate, door or linkable trap names its lever or plate in Building.link (C2). A lever or
//   plate drives at most WORLD.mech.links (4) of them. When a lockable gate or a linkable trap is
//   finished it links itself to the nearest lever or plate within linkR (12) that has a free link;
//   when a lever or plate is finished it takes the nearest unlinked lockable gates and linkable traps
//   within linkR (doors only link by the `link` command). Removing either end clears the link.
//
//   Gate modes (saved in s.colony.world.mech as [bldId, mode], sorted by id; no entry = 0):
//     0 closed   a normal door: colonists pass, hostiles see a wall they must break (12.3)
//     1 open     held open: everyone passes, light and sight go through
//     2 locked   a wall to everyone until broken (sappers and breakers still smash it)
//   pass.js reads gateMode() for every door-flagged building, so walk costs, regions (both label
//   sets), rooms and light all follow, and every rebuild from saved state agrees (C13).
//   Levers keep their own entry [leverId, mode]: the mode they hold their gates in. pullLever cycles
//   closed > locked > open > closed; setLever sets one mode (the `lever` command, once A adds it).
//   Plates: when a hostile stands on a finished plate (checked every tick in the 'mechanisms' slot,
//   foes in id order), its linked gates lock and its linked deadfalls drop, then it rests
//   WORLD.mech.plateCooldown ticks (entry [plateId, readyTick]).
//   Deadfalls: a linked deadfall drops WORLD.mech.deadfall blunt on every hostile on its tile and the
//   8 around it (through onTrapFire listeners: H's damageFoe; without one, hp is reduced here and H's
//   systems see the result), then it is spent and removed (single use; rebuild it). A deadfall with no
//   link is H's own trap (9.5).
//
//   API: gateMode(s, b), isGate(b), linksOf(s, srcId), link(s, bId, srcId) -> null | reason,
//   pullLever(s, id), setLever(s, id, mode), firePlate(s, id), mechState(s, id), onTrapFire(fn).
//
//   C9.2 Linkage and timers (EMBERCROWN-CITY.md 8.5; rows and the LINK table in js/data/structures/utility.js, C9.1;
//   all of it gated GEARWORK through the rows and the Linkage tech, so old saves and the legacy hashes are untouched):
//     lever      drives maxLinks(s, lever) targets: LINK.lever.out (8) once Linkage is known, else WORLD.mech.links (4)
//     rod line   a relay: it links to a lever, plate, timer, counter or rod line like a gate does, and drives up to 8
//                targets of its own. It carries what its source sends (a lever's hold, a plate's or timer's pulse; no power).
//                Rod lines extend reach: a gate or trap finished near a rod line links to it. No cycles (link refuses one).
//     repeater   a timer: at every `every` game hours (default LINK.repeater.every 6; hour boundary, hour % every === 0)
//                it pulses: its held mode flips between closed and its set mode (default locked), its gates follow
//                and its traps drop. A water clock is the same with LINK.waterclock.every (12) and pulses only while
//                water (fluid water or a river, lake or marsh tile) lies within MECH_CLOCK_R of it on its level.
//     counter    a target of plates (and rod lines): each press counts; at its number (default LINK.counter.count 5)
//                it pulses like a timer and starts again.
//     murder hole a linkable trap that is not spent: each pulse or press drops SIEGE.murderhole.drop on every foe on
//                its tile, the 8 around it, on its level or the one below.
//   Saved state (world.mech, sorted by id): a timer [id, mode, every, set], a counter [id, mode, count, n, set], a rod line
//   [id, mode] (what it holds); `set` is the mode a pulse flips to (2 locked by default). Delays are 0 (LINK delay 0).
//   A pulse propagates depth first in id order within one tick (a seen-set guards against loops in old data).
//   API (C9.2): maxLinks(s, src), isRelay(b), isTimer(b), isCounter(b), isRodLine(b), clockWet(s, b), pulse(s, id),
//   setTimer(s, id, every), setCount(s, id, n), setPulseMode(s, id, mode), countOf(s, id), timerOf(s, id).
//
//   v0.10.1 (MECH2, off until ship; the rest of it is in sensors.js, whose API this file re-exports): sensors are sources too,
//   bells, fans and lamps are targets, a gate waits for the person standing in it, a link that goes away lets its part go, and
//   automatic links stay inside one space. Every branch below is behind mech2On().

import { W, H, PLANE, TER, getBit } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { WORLD } from '../../data/worldgen.js';
import { worldRec, ensureWorld, worldStage2, getKey, putKey, dropKey } from './worldrec.js';
import { structDef, hasFlag, allOf } from './defs.js';
import { doorMode, footprint } from './pass.js';
import { installFluids, activateBuilding } from './fluids.js';
import { installPumps } from './pumps.js';
import { removeBuilding } from '../core/apply.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { LINK, MECH2_BAL } from '../../data/structures/utility.js';
import { mech2On } from './mech2flag.js';
import { markLoadsStale } from './power.js';
import * as S2 from './sensors.js';
import { SIEGE } from '../../data/structures/defence.js';

export const MECH = WORLD.mech;
export const GATE = Object.freeze({ CLOSED: 0, OPEN: 1, LOCKED: 2 });
const GATE_NAMES = ['closed', 'open', 'locked'];
export const gateModeName = (m) => GATE_NAMES[m] || 'closed';

const flagOf = (b, f) => !!b && hasFlag(structDef(b.def), f);
export const isLever = (b) => flagOf(b, 'lever');
export const isPlate = (b) => flagOf(b, 'plate');
// Z3.4: floodgates (never pass creatures, pass fluid only when open) and raising bridges (raised = LOCKED) are
// worked like gates; a link is a building id pair, so a lever may sit on any level.
// Z4: a pump links like a gate (a lever holding it LOCKED stops it; pumps.js).
export const isGate = (b) => flagOf(b, 'door') || flagOf(b, 'floodgate') || flagOf(b, 'liftbridge') || flagOf(b, 'pump');
export const isLockable = (b) => flagOf(b, 'lockable');
export const isLinkableTrap = (b) => flagOf(b, 'linkable');
// C9.2: the Gearwork parts are known by their LINK row (the C9.1 rows carry no flags).
const linkRow = (b) => (b ? LINK[b.def] || null : null);
export const isRodLine = (b) => !!b && b.def === 'rodline' && !!LINK.rodline;
export const isTimer = (b) => { const r = linkRow(b); return !!r && r.in === 'hours' && b.def !== 'lever'; };
export const isCounter = (b) => { const r = linkRow(b); return !!r && r.in === 'plate'; };
export const isWaterClock = (b) => isTimer(b) && !!linkRow(b).water;
/** A relay is linked to a source and drives targets of its own: a rod line or a counter. */
export const isRelay = (b) => isRodLine(b) || isCounter(b);
const isTarget = (b) => isGate(b) || isLinkableTrap(b) || isRelay(b) || (mech2On() && (S2.isRunner(b) || S2.isBell(b)));
const isSource = (b) => isLever(b) || isPlate(b) || isRodLine(b) || isTimer(b) || isCounter(b) || (mech2On() && S2.isSensor(b));
export { isTarget as isMechTarget, isSource as isMechSource };
/** Does a source of this kind drop traps (a pulse or a press, not a lever's hold)? */
const firesTraps = (b) => isPlate(b) || isTimer(b) || isCounter(b) || isRodLine(b);
// Tech check without importing colony/research.js (an import cycle through work/construct.js): the tech's bit in
// s.colony.techs, or research.js hasTech when K binds it (bindTechCheck), which also counts free techs of open eras.
let techFn = null;
export function bindTechCheck(fn) { techFn = fn; }
export function knows(s, id) {
  if (techFn) return !!techFn(s, id);
  const techs = s.colony && s.colony.techs;
  if (!techs || !techs.length) return false;   // no tech bits (a bare world or a scene test): checked before the registry
  const i = allOf('tech').findIndex((t) => t.id === id);
  return i >= 0 && i < techs.length * 8 && getBit(techs, i) === 1;
}
/** How many targets source `src` may drive (8.5: a lever with Linkage drives 8; a plate keeps WORLD.mech.links). */
export function maxLinks(s, src) {
  if (mech2On() && isLever(src) && !knows(s, 'mechanisms')) return MECH2_BAL.leverLinks;
  if (isLever(src)) return LINK.lever && knows(s, LINK.lever.tech) ? LINK.lever.out : MECH.links;
  const r = linkRow(src);
  if (r) return r.out || (LINK.lever ? LINK.lever.out : MECH.links);
  return MECH.links;
}
export const MECH_CLOCK_R = 2;
const TIMER_MAX = 24, COUNT_MAX = 99;

/** The saved state of a mechanism building (0 when none). */
export function mechState(s, id) { const e = getKey(worldRec(s).mech, id); return e ? e[1] : 0; }
/** The mode a door-flagged building is in (GATE.*). Pure: reads only saved state. */
export const gateMode = (s, b) => (b && isGate(b) ? doorMode(s, b) : GATE.CLOSED);

let refreshFn = null;
/** terrain.js hands its refreshBuilding over (avoids an import cycle). */
export function bindMechTerrain(refresh) { refreshFn = refresh; }

const trapListeners = [];
/** fn(s, deadfall, foeIds, dmg) -> true when the listener applied the damage (H). Returns an unsubscribe. */
export function onTrapFire(fn) { trapListeners.push(fn); return () => { const k = trapListeners.indexOf(fn); if (k >= 0) trapListeners.splice(k, 1); }; }

/** Buildings linked to source id (finished or not), sorted by id. */
export function linksOf(s, srcId) {
  const out = [];
  for (const b of s.bld) if (b && b.link === srcId && b.id !== srcId && isTarget(b)) out.push(b);
  return out;
}
/** Drop b's link without a word (sensors.js). */
export { wouldLoop, springDeadfall as dropDeadfall, dropHole as dropMurderHole };
/** Would linking relay bId to source src close a loop (src is bId or is fed, through relays, by bId)? */
function wouldLoop(s, bId, src) {
  for (let k = src, n = 0; k && n <= s.bld.length; n++) {
    if (k.id === bId) return true;
    if (k.link === null || k.link === undefined) return false;
    k = s.bld[k.link];
  }
  return true;
}
/** Link building bId (a gate, door or linkable trap) to the lever or plate srcId; srcId null unlinks. */
export function link(s, bId, srcId) {
  const b = s.bld[bId];
  if (!b || !isTarget(b)) return 'only gates, doors, traps, rod lines and counters can be linked';
  if (srcId === null || srcId === undefined) { const was = b.link; b.link = null; if (mech2On()) S2.onUnlinked(s, b, was); return null; }
  const src = s.bld[srcId];
  if (!isSource(src) || srcId === bId) return 'link it to a lever or a pressure plate';
  if (isLever(src) && isLinkableTrap(b) && !isGate(b)) return 'a lever cannot drop a trap; use a pressure plate';
  if (isCounter(b) && (isLever(src) || isTimer(src))) return 'a counter counts presses; link it to a pressure plate';
  if (isRelay(b) && wouldLoop(s, bId, src)) return 'that would make a loop';
  const n = b.link !== srcId ? linksOf(s, srcId).length : 0;
  // A lever under the old cap needs no tech lookup (its cap is never below WORLD.mech.links).
  const cap = b.link === srcId || (isLever(src) && n < MECH.links && !mech2On()) ? Infinity : maxLinks(s, src);
  if (n >= cap) return `a ${(structDef(src.def) || { name: 'mechanism' }).name.toLowerCase()} drives at most ${cap} links`;
  b.link = srcId;
  if (mech2On()) { S2.onLinked(s, b, src); return null; }
  if (isLever(src) && isGate(b)) setGate(s, b, mechState(s, srcId));
  else if (isLever(src) && isRodLine(b)) hold(s, b, mechState(s, srcId), new Set([srcId]));
  return null;
}

export function setGate(s, b, mode) {
  if (mech2On()) return S2.holdPart(s, b, mode);
  const w = ensureWorld(s);
  const before = mechState(s, b.id);
  if (before === mode) return false;
  if (mode === GATE.CLOSED) dropKey(w.mech, b.id); else putKey(w.mech, [b.id, mode]);
  if (refreshFn && b.st === 'done') refreshFn(s, b);
  if (b.st === 'done') activateBuilding(s, b, footprint(s, b));   // a toggle wakes the fluid around it (2.8 Z3)
  return true;
}
/** Re-derive the map under b after its mode changed, and wake the water round it. */
export function partMoved(s, b) {
  if (b.st !== 'done') return;
  if (refreshFn) refreshFn(s, b);
  activateBuilding(s, b, footprint(s, b));
  markLoadsStale(s);
}
/** Hold every gate of lever `id` in `mode`. Returns the number of gates that changed. */
export function setLever(s, id, mode) {
  const lv = s.bld[id];
  if (!isLever(lv) || !(mode in GATE_NAMES)) return 0;
  const w = ensureWorld(s);
  if (mode === GATE.CLOSED) dropKey(w.mech, id); else putKey(w.mech, [id, mode]);
  let n = 0;
  for (const g of linksOf(s, id)) {
    if (isGate(g)) { if (setGate(s, g, mode)) n++; } else if (isRodLine(g)) n += hold(s, g, mode, new Set([id]));
    else if (mech2On() && S2.isRunner(g)) { if (S2.holdPart(s, g, mode)) n++; }
  }
  if (mech2On()) S2.bellCheck(s);
  return n;
}
/** A rod line takes a lever's hold and passes it on. Returns the number of gates that changed. */
function hold(s, r, mode, seen) {
  if (seen.has(r.id)) return 0;
  seen.add(r.id);
  const w = ensureWorld(s);
  if (mode === GATE.CLOSED) dropKey(w.mech, r.id); else putKey(w.mech, [r.id, mode]);
  let n = 0;
  for (const g of linksOf(s, r.id)) {
    if (isGate(g)) { if (setGate(s, g, mode)) n++; } else if (isRodLine(g)) n += hold(s, g, mode, seen);
    else if (mech2On() && S2.isRunner(g)) { if (S2.holdPart(s, g, mode)) n++; }
  }
  return n;
}
/** Pull a lever: closed > locked > open > closed. Returns the new mode. */
export function pullLever(s, id) {
  const next = [GATE.LOCKED, GATE.CLOSED, GATE.OPEN][mechState(s, id)];
  setLever(s, id, next);
  return next;
}

/** A plate fires: its gates lock, its deadfalls drop. Returns { gates, traps } changed. */
export function firePlate(s, id) {
  const p = s.bld[id];
  if (!isPlate(p)) return { gates: 0, traps: 0 };
  const w = ensureWorld(s);
  putKey(w.mech, [id, s.tick + MECH.plateCooldown]);
  const r = fireLinks(s, id, GATE.LOCKED, new Set([id]));
  if (mech2On()) S2.bellCheck(s);
  return r;
}
/** Send a pulse from source id: its finished gates go to `mode`, its traps drop, rod lines pass it on, counters count. */
function fireLinks(s, id, mode, seen, out = { gates: 0, traps: 0 }) {
  for (const b of linksOf(s, id)) {
    if (b.st !== 'done') continue;
    if (isGate(b)) { if (setGate(s, b, mode)) out.gates++; }
    else if (isRodLine(b)) { if (!seen.has(b.id)) { seen.add(b.id); fireLinks(s, b.id, mode, seen, out); } }
    else if (isCounter(b)) { if (!seen.has(b.id) && countPress(s, b)) { seen.add(b.id); pulseFrom(s, b, seen, out); } }
    else if (mech2On() && (S2.isRunner(b) || S2.isBell(b))) { if (S2.isRunner(b) && !isPlate(s.bld[id]) && S2.holdPart(s, b, mode)) out.gates++; }
    else if (isLinkableTrap(b)) { if (b.def === 'murderhole') dropHole(s, b); else springDeadfall(s, b); out.traps++; }
  }
  return out;
}

// ---- C9.2 timers and counters ------------------------------------------------------------------------------------
const entryOf = (s, b) => getKey(ensureWorld(s).mech, b.id);
/** A timer's or counter's saved entry, written in full (never dropped: it keeps the player's settings). */
function timerEntry(s, b) {
  const e = entryOf(s, b);
  if (isCounter(b)) return e && e.length >= 5 ? e : putKey(ensureWorld(s).mech, [b.id, e ? e[1] | 0 : 0, 0, LINK.counter.count, GATE.LOCKED]);
  return e && e.length >= 4 ? e : putKey(ensureWorld(s).mech, [b.id, e ? e[1] | 0 : 0, linkRow(b).every, GATE.LOCKED]);
}
/** Hours between a timer's pulses (its setting or the row default). */
export function timerOf(s, id) { const b = s.bld[id]; if (!isTimer(b)) return 0; const e = entryOf(s, b); return e && e.length >= 4 ? e[2] : linkRow(b).every; }
/** A counter's { count, n }. */
export function countOf(s, id) { const b = s.bld[id]; if (!isCounter(b)) return null; const e = entryOf(s, b); return e && e.length >= 5 ? { count: e[2], n: e[3] } : { count: 0, n: LINK.counter.count }; }
export function setTimer(s, id, every) {
  const b = s.bld[id]; if (!isTimer(b)) return 'that is not a timer';
  const h = every | 0; if (h < 1 || h > TIMER_MAX) return `set 1 to ${TIMER_MAX} hours`;
  timerEntry(s, b)[2] = h; return null;
}
export function setCount(s, id, n) {
  const b = s.bld[id]; if (!isCounter(b)) return 'that is not a counter';
  const k = n | 0; if (k < 1 || k > COUNT_MAX) return `set 1 to ${COUNT_MAX} presses`;
  const e = timerEntry(s, b); e[3] = k; if (e[2] >= k) e[2] = 0; return null;
}
/** The mode a pulse flips a timer's or counter's gates to (they flip back to closed on the next pulse). */
export function setPulseMode(s, id, mode) {
  const b = s.bld[id]; if (!(isTimer(b) || isCounter(b))) return 'that is not a timer or a counter';
  if (!(mode in GATE_NAMES) || mode === GATE.CLOSED) return 'a pulse opens or locks';
  const e = timerEntry(s, b); e[isCounter(b) ? 4 : 3] = mode; return null;
}
/** A sensor's signal reaches counter b: it counts, and pulses at its number (sensors.js). */
export function signalCounter(s, b, seen, out = { gates: 0, traps: 0 }) { if (!seen.has(b.id) && countPress(s, b)) { seen.add(b.id); pulseFrom(s, b, seen, out); } return out; }
/** A press reaches a counter: true when it reaches its number (it starts again). */
function countPress(s, b) {
  const e = timerEntry(s, b);
  e[2] = (e[2] | 0) + 1;
  if (e[2] < e[3]) return false;
  e[2] = 0; return true;
}
/** A timer or counter pulses: its held mode flips (closed <-> its set mode), its gates follow, its traps drop. */
function pulseFrom(s, b, seen, out) {
  const e = timerEntry(s, b);
  const set = e[isCounter(b) ? 4 : 3];
  e[1] = (e[1] | 0) === GATE.CLOSED ? set : GATE.CLOSED;
  return fireLinks(s, b.id, e[1], seen, out);
}
/** Pulse timer or counter id now (tests, the UI's test button). Returns { gates, traps } changed. */
export function pulse(s, id) {
  const b = s.bld[id];
  if (!(isTimer(b) || isCounter(b)) || b.st !== 'done') return { gates: 0, traps: 0 };
  return pulseFrom(s, b, new Set([id]), { gates: 0, traps: 0 });
}
const WET = new Set([TER.SHALLOW, TER.DEEP, TER.MARSH]);
/** Is there water within MECH_CLOCK_R of building b on its level (fluid water, or a river, lake or marsh tile)? */
export function clockWet(s, b) {
  const L = s.L, z = b.z | 0, [x0, y0, x1, y1] = rectOf(b), R = MECH_CLOCK_R;
  for (let y = Math.max(0, y0 - R); y <= Math.min(H - 1, y1 + R); y++) for (let x = Math.max(0, x0 - R); x <= Math.min(W - 1, x1 + R); x++) {
    const i = z * PLANE + y * W + x;
    if (L.fluid && (L.fluid[i] & 7) > 0 && !(L.fluid[i] & 8)) return true;
    if (L.terrain && WET.has(L.terrain[i])) return true;
  }
  return false;
}
function rectOf(b) {
  const d = structDef(b.def), sz = (d && d.size) || [1, 1], r = (b.rot | 0) & 1;
  const w = r ? sz[1] : sz[0], h = r ? sz[0] : sz[1];
  return [b.x, b.y, b.x + w - 1, b.y + h - 1];
}
/** Hourly: every finished timer whose hour has come pulses (a water clock only while wet), in id order. */
function timerTick(s) {
  const hour = (s.tick / TICKS_PER_HOUR) | 0;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !isTimer(b)) continue;
    const every = timerOf(s, b.id) || 1;
    if (hour % every !== 0) continue;
    if (isWaterClock(b) && !clockWet(s, b)) continue;
    pulseFrom(s, b, new Set([b.id]), { gates: 0, traps: 0 });
  }
}
/** A murder hole drops on every foe on its tile and the 8 around it, on its level or the one below; it stays. */
function dropHole(s, b) {
  const ids = [], z = b.z | 0, dmg = (SIEGE.murderhole && SIEGE.murderhole.drop) || MECH.deadfall;
  for (const f of s.foes) {
    if (!f || !f.hp || f.hp.hp <= 0) continue;
    const fz = f.z | 0;
    if (fz !== z && fz !== z - 1) continue;
    const i = foeTileOf(f);
    if (Math.max(Math.abs((i % W) - b.x), Math.abs(((i / W) | 0) - b.y)) <= 1) ids.push(f.id);
  }
  let done = false;
  for (const fn of trapListeners) if (fn(s, b, ids, dmg)) { done = true; break; }
  if (!done) for (const f of s.foes) if (ids.includes(f.id)) f.hp.hp = Math.max(0, f.hp.hp - dmg);
  return ids;
}
const foeTileOf = (f) => Math.min(H - 1, Math.max(0, Math.floor(f.y / 32))) * W + Math.min(W - 1, Math.max(0, Math.floor(f.x / 32)));
/** Drop a deadfall: every hostile on its tile or next to it takes WORLD.mech.deadfall; it is spent. */
export function springDeadfall(s, b) {
  const ids = [];
  for (const f of s.foes) {
    if (!f || !f.hp || f.hp.hp <= 0) continue;
    if (mech2On() && (f.z | 0) !== (b.z | 0)) continue;   // MECH2: rock falls on its own level
    const i = foeTileOf(f);
    if (Math.max(Math.abs((i % W) - b.x), Math.abs(((i / W) | 0) - b.y)) <= 1) ids.push(f.id);
  }
  let done = false;
  for (const fn of trapListeners) if (fn(s, b, ids, MECH.deadfall)) { done = true; break; }
  if (!done) for (const f of s.foes) if (ids.includes(f.id)) f.hp.hp = Math.max(0, f.hp.hp - MECH.deadfall);
  dropKey(ensureWorld(s).mech, b.id);
  removeBuilding(s, b, true);
  return ids;
}

/** Tick system (slot 'mechanisms'): hostiles on finished plates fire them; on the hour, timers pulse (C9.2). */
export function mechanismSystem(s) {
  if (!worldStage2()) return;
  if (s.tick % TICKS_PER_HOUR === 0) timerTick(s);
  if (!s.foes.length) return;
  for (const f of s.foes) {
    if (!f || !f.hp || f.hp.hp <= 0) continue;
    const id = s.rt.occ[foeTileOf(f) + (mech2On() ? (f.z | 0) * PLANE : 0)];   // MECH2: on its own level (before, plates only worked on the lowest)
    if (id < 0) continue;
    const p = s.bld[id];
    if (!isPlate(p) || p.st !== 'done') continue;
    if (s.tick < mechState(s, id)) continue;          // resting
    firePlate(s, id);
  }
}

// ---- Auto-linking and clean-up (BUS.built, BUS.removed) ------------------------------------------------
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
function onBuilt(s, b) {
  if (!worldStage2() || !b || b.st !== 'done') return;
  if (mech2On()) { S2.onBuilt2(s, b); return; }
  const unlinked = (o) => o.link === null || o.link === undefined;
  // A target (a gate, trap, rod line or counter) links itself to the nearest source with a free link.
  if ((isLockable(b) || isLinkableTrap(b) || isRelay(b)) && unlinked(b)) {
    let best = null, bd = MECH.linkR + 1;
    for (const o of s.bld) {
      if (!o || o === b || o.st !== 'done' || !isSource(o) || cheb(o, b) >= bd) continue;
      if (isLever(o) && !isGate(b) && !isRelay(b)) continue;
      if (isCounter(b) && !(isPlate(o) || isRodLine(o))) continue;
      if (linksOf(s, o.id).length >= maxLinks(s, o)) continue;
      if (isRelay(b) && wouldLoop(s, b.id, o)) continue;
      bd = cheb(o, b); best = o;
    }
    if (best) link(s, b.id, best.id);
    if (!isRelay(b)) return;
  }
  // A source (a lever, plate, timer, counter or rod line) takes the nearest unlinked lockable gates (and traps, if it drops them).
  if (isSource(b)) {
    const cands = [];
    for (const o of s.bld) {
      if (!o || o === b || o.st !== 'done' || !unlinked(o) || cheb(o, b) > MECH.linkR) continue;
      if (!(isLockable(o) || (firesTraps(b) && isLinkableTrap(o)))) continue;
      cands.push(o);
    }
    cands.sort((p, q) => cheb(p, b) - cheb(q, b) || p.id - q.id);
    const room = Math.max(0, maxLinks(s, b) - linksOf(s, b.id).length);
    for (const o of cands.slice(0, room)) link(s, o.id, b.id);
  }
}
function onRemoved(s, b) {
  const w = s.colony.world;
  if (w) dropKey(w.mech, b.id);
  if (mech2On()) S2.onRemoved2(s, b);
  if (isSource(b)) for (const o of s.bld) if (o && o.link === b.id && o.id !== b.id) { o.link = null; if (mech2On()) S2.onUnlinked(s, o, b.id, true); }
}

export function installMechanisms() {
  installFluids(footprint);
  installPumps();
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'plates')) registerSystem('mechanisms', 'plates', mechanismSystem, 10);
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  // Commands (A adds them to C3: `lever { bId, mode? }` and `link { bId, to }`); registered when present.
  if (COMMANDS.lever) registerApplier('lever', (s, c) => {
    if (!isLever(s.bld[c.bId])) return { ok: false, reason: 'that is not a lever' };
    const mode = c.mode === undefined || c.mode === null ? pullLever(s, c.bId) : (setLever(s, c.bId, c.mode), c.mode);
    return { ok: true, mode };
  });
  if (COMMANDS.link) registerApplier('link', (s, c) => { const r = link(s, c.bId, c.to); return r ? { ok: false, reason: r } : { ok: true }; });
  // C9.2: `mechset { bId, every?, count?, mode? }` (A adds it to commands.js; the Linkage UI, C9.6, sends it).
  if (COMMANDS.mechset) registerApplier('mechset', (s, c) => {
    const r = (c.every !== undefined && c.every !== null ? setTimer(s, c.bId, c.every) : null)
      || (c.count !== undefined && c.count !== null ? setCount(s, c.bId, c.count) : null)
      || (c.mode !== undefined && c.mode !== null ? setPulseMode(s, c.bId, c.mode) : null);
    return r ? { ok: false, reason: r } : { ok: true };
  });
  S2.installSensors();   // v0.10.1 MEC: sensors, waiting gates, bells, the shut-in check (quiet while MECH2 is off)
}
export * from './sensors.js';
export { mech2On, setMech2 } from './mech2flag.js';
