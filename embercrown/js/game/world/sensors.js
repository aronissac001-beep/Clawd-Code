// Sensors, and what v0.10.1 adds to the machines (MEC; docs/SYSTEMS-V10.md stage 2; owner MEC). mechanisms.js holds the
// links, gates, plates and timers and re-exports this file; the data is js/data/structures/utility.js SENSOR.
//
//   A sensor is a source like a plate. It reads one thing (READ below) every MECH2_BAL.every ticks and is on while the reading
//   is past its threshold on its side (dir), with a dead band before it lets go. While it is on its targets do `act`; when it
//   goes off they do the opposite; bells ring and traps drop as it turns on.
//     act      gate, door              floodgate       raising bridge     pump, fan, lamp
//     open     held open | shut        open | shut     down | up          run | still
//     close    shut | held open        shut | open     up | down          still | run
//     lock     barred | shut           shut | open     up | down          still | run
//     run      as open                                                    run | still
//     stop     as close                                                   still | run
//     ring     left alone
//   Saved: world.mech and world.mech2 (js/game/save/fields.js MECH2_JSON_FIELDS). Everything is a pure function of saved
//   state and the end-of-tick caches; no RNG.
//
//   sensorState(s, b) -> { on, value, unit, at, dir, act, key } | null      setSensor(s, id, { at?, dir?, act? }) -> null | reason
//   sensorActs(s, b)  -> the acts that mean something to what it works
//   mechGraph(s, z?)  -> { nodes: [{ id, kind, on, why }], wires: [{ from, to, on, auto }] }  (z: only what touches that level)
//   mechWhy(s, b)     -> null | { key: 'mech2.why.<x>', args, fix }  why a part does nothing now; fix: an id the peek has a button for
//   linkWhy(s, b, src) -> null | 'no' | 'trap' | 'counter' | 'loop' | 'full'   may src work b?
//   linkInfo(s, b)    -> null | { src, auto }     bellRinging(s, b)
//
//   Automatic links (onBuilt2): a new gate, trap, rod line or counter takes the nearest source with a free link, and a new
//   source the nearest free parts, within WORLD.mech.linkR, on one level and in one space (sameSpace: no wall, door or rock
//   between). A sensor takes only its natural partner (AUTO), a lever never takes a pump. A link the player made or removed is
//   never touched. The first one sends a letter; linkInfo marks them all.
//
//   Safety: a gate or bridge does not close on a person: it waits (saved [id, mode, wanted]) and tries again. Once an hour the
//   hold looks for people shut behind a barred gate; after MECH2_BAL.shutHours a letter offers to open it, and mechWhy says so.
//
//   A new kind of sensor is a SENSOR row and a READ function. A valve is a runner (isRunner): mode 2 holds it shut, anything
//   else lets it run.

import { W, H, PLANE, TER_OPAQUE, setBit } from '../core/grid.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { registerSubMigration } from '../core/state.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { SENSOR, SENSOR_ACTS, MECH2_BAL, POWER } from '../../data/structures/utility.js';
import { ELECTRIC } from '../../data/modern.js';   // v0.11 AUTO
import { worldRec, ensureWorld, worldStage2, getKey, putKey, dropKey } from './worldrec.js';
import { structDef, hasFlag, allOf } from './defs.js';
import { footprint } from './pass.js';
import { tempAt } from './terrain.js';
import { airAt } from './atmos2.js';
import { compOf } from './regions.js';
import { lightOnly } from './fuel.js';
import { pumpState, isPump, pumpWanted } from './pumps.js';
import { isPipeRunner, pipeWhy, pressureNear } from './pipes.js';   // v0.10.2 PIPE
import { isPowerPart, isCarrier, netOf, treadWalked, markLoadsStale, bindPowerTech, useNow, sourceMake, serves, shaftCap } from './power.js';
import { holdCentre } from '../colony/centre.js';
import { sendLetter, onChoice } from '../threat/letters.js';
import { bldById } from '../core/state.js';
import * as M from './mechanisms.js';

// the alert (people/draft.js), handed over by work/givers/tread.js: importing it here would load the people before the world
let setAlert = () => null, alertLevel = () => 'peace';
export function bindBellAlert(set, level) { setAlert = set; alertLevel = level; }
// v0.10.2: why nobody works a pump or a treadwheel that calls (work/givers/duty.js), handed over the same way
let crew = () => null;
export function bindCrew(fn) { crew = fn; }

// ---- v0.11 AUTO (the control desk, world/control.js; bound by its install, so nothing loads in a circle) ----
//   ring(s, b) -> null | { harm }: a desk rings bell b      held(s, b) -> null | a mechWhy: a desk holds b still      spray(s, b): set it off
//   A machine that uses current (js/data/modern.js) runs or stands still like a fan: a lever, a sensor and the desk hold it still with
//   mode 2, which its owner reads as "no need". A machine on a shaft or a motor (POWER) is held still by the desk the same way.
//   A sprayer goes off when its lever is thrown, its plate is stepped on or its sensor turns on.
const DESK = { ring: () => null, held: () => null, spray: () => false };
export function bindDeskHooks(h) { Object.assign(DESK, h); }
export const isSprayer = (b) => !!b && b.def === 'sprayer';
export const isElectric = (b) => !!b && !!ELECTRIC[b.def] && ELECTRIC[b.def].use > 0 && b.def !== 'controldesk' && !isSprayer(b);
export const setOff = (s, b) => (b.st === 'done' ? DESK.spray(s, b) : false);
const isDriven = (b) => !!POWER[b.def] && POWER[b.def].use > 0;

const LOCKED = 2;
const BAL = MECH2_BAL;
const nameOf = (b) => ((b && structDef(b.def)) || { name: 'part' }).name;
const low = (b) => nameOf(b).toLowerCase();
const linkedTo = (b) => (b && b.link !== null && b.link !== undefined ? b.link : -1);
const srcOf = (s, b) => { const k = linkedTo(b); return k >= 0 ? bldById(s, k) : null; };

// ---- what a part is ------------------------------------------------------------------------------------------------------
export const isSensor = (b) => !!b && !!SENSOR[b.def];
export const isBell = (b) => !!b && b.def === 'alarmbell';
export const isFan = (b) => !!b && hasFlag(structDef(b.def), 'fan');
/** A lamp: a light that gives no heat (a fire is not one; nor is an ember pit). */
export const isLamp = (b) => !!b && lightOnly(b) && !hasFlag(structDef(b.def), 'trap');
/** A machine that runs or stands still (mode 2 holds it still) and is not a gate to mechanisms.js: a fan or a lamp. */
export const isRunner = (b) => isFan(b) || isLamp(b) || isPipeRunner(b) || isElectric(b);   // v0.10.2 PIPE: valve, grille, radiator, steam engine; v0.11 AUTO: electric
const isBridge = (b) => hasFlag(structDef(b.def), 'liftbridge');
const isFloodgate = (b) => hasFlag(structDef(b.def), 'floodgate');
const isAnyPump = (b) => hasFlag(structDef(b.def), 'pump');
const runs = (b) => isRunner(b) || isAnyPump(b) || isDriven(b);   // v0.11 AUTO: a driven bench is never a link's target, only a desk's
const isTread = (b) => !!b && b.def === 'treadwheel';

// ---- the saved record ----------------------------------------------------------------------------------------------------
const EMPTY2 = Object.freeze({ v: 1, a: Object.freeze([]), x: Object.freeze([]), sh: Object.freeze([]), rg: Object.freeze([]), bell: 0, told: 0 });
const rec2 = (s) => worldRec(s).mech2 || EMPTY2;
function ensure2(s) { const w = ensureWorld(s); return w.mech2 || (w.mech2 = { v: 1, a: [], x: [], sh: [], rg: [], bell: 0, told: 0 }); }
const modeOf = (s, id) => { const e = getKey(worldRec(s).mech, id); return e ? e[1] | 0 : 0; };
/** A sensor's saved entry [id, on, at, dir, act], made with the row's defaults when it has none. */
function sensorEntry(s, b) {
  const w = ensureWorld(s), e = getKey(w.mech, b.id), r = SENSOR[b.def];
  return e && e.length >= 5 ? e : putKey(w.mech, [b.id, 0, r.def, r.dir === 'below' ? 0 : 1, SENSOR_ACTS.indexOf(r.act)]);
}

// ---- reading the world ---------------------------------------------------------------------------------------------------
const ring = (b) => { const o = [[b.x, b.y]]; if (b.x > 0) o.push([b.x - 1, b.y]); if (b.x < W - 1) o.push([b.x + 1, b.y]); if (b.y > 0) o.push([b.x, b.y - 1]); if (b.y < H - 1) o.push([b.x, b.y + 1]); return o; };
const FAR = 99;
const READ = {
  /** The deepest water on its tile or beside it (0-7; magma is not water). */
  water(s, b) {
    const fl = s.L.fluid; let m = 0;
    if (fl) for (const [x, y] of ring(b)) { const v = fl[(b.z | 0) * PLANE + y * W + x]; if (!(v & 8) && (v & 7) > m) m = v & 7; }
    return m;
  },
  /** Degrees on its tile, or on the warmest open tile beside it. */
  heat(s, b) {
    let m = -999;
    for (const [x, y] of ring(b)) { const i = (b.z | 0) * PLANE + y * W + x; if (TER_OPAQUE[s.L.terrain[i]] && !(x === b.x && y === b.y)) continue; const t = Math.floor(tempAt(s, i)); if (t > m) m = t; }
    return m;
  },
  /** The worst of smoke, damp, foul air and gas on its tile or beside it, 0-100. */
  air(s, b) {
    let m = 0;
    for (const [x, y] of ring(b)) { const a = airAt(s, (b.z | 0) * PLANE + y * W + x), v = Math.max(a.smoke, a.damp, a.foul, a.gas); if (v > m) m = v; }
    return Math.floor((m * 100) / 255);
  },
  /** Tiles to the nearest living foe on its level (FAR: none). */
  foe(s, b) {
    let m = FAR;
    for (const f of s.foes) {
      if (!f || !f.hp || f.hp.hp <= 0 || (f.z | 0) !== (b.z | 0) || (f.st && f.st.down)) continue;
      const d = Math.max(Math.abs(Math.floor(f.x / 32) - b.x), Math.abs(Math.floor(f.y / 32) - b.y));
      if (d < m) m = d;
    }
    return m;
  },
  /** Percent of what the pipe on its tile or beside it can stand (0: no pipe). */
  pressure: (s, b) => Math.max(0, pressureNear(s, b)),
};
export function senseNow(s, b) { const r = b && SENSOR[b.def]; return r ? READ[r.senses](s, b) : 0; }
/** Is a sensor with this row on at reading v (was: it was on; the dead band holds it)? */
export function senseOn(r, v, at, above, was) {
  // a foe is near when the distance is small, so its two sides are the other way round, and `at` itself counts as near
  if (r.senses === 'foe') { const near = v <= at, held = v <= at + r.band; return above ? near || (was && held) : was ? v > at : v > at + r.band; }
  if (above) return v > at || (was && v > Math.max(r.lo, at - r.band));
  return v < at || (was && v < Math.min(r.hi, at + r.band));
}

export function sensorState(s, b) {
  if (!isSensor(b)) return null;
  const r = SENSOR[b.def], e = getKey(worldRec(s).mech, b.id), full = e && e.length >= 5 && b.st === 'done';
  let value = null;
  if (b.st === 'done') { value = senseNow(s, b); if ((r.senses === 'foe' && value === FAR) || (r.senses === 'pressure' && pressureNear(s, b) < 0)) value = null; }
  const on = !!(full && e[1]);
  const o = e && e.length >= 5 ? e : [0, 0, r.def, r.dir === 'below' ? 0 : 1, SENSOR_ACTS.indexOf(r.act)];
  return { on, value, unit: r.unit, at: o[2], dir: o[3] ? 'above' : 'below', act: SENSOR_ACTS[o[4]], key: `mech2.sensor.${r.senses}.${on ? 'on' : 'off'}` };
}
export function setSensor(s, id, { at = null, dir = null, act = null } = {}) {
  const b = bldById(s, id);
  if (!isSensor(b)) return 'that is not a sensor';
  const r = SENSOR[b.def];
  if (at !== null && at !== undefined && (!Number.isInteger(at) || at < r.min || at > r.max)) return `set ${r.min} to ${r.max}`;
  if (dir && dir !== 'above' && dir !== 'below') return 'above or below';
  if (act && !SENSOR_ACTS.includes(act)) return 'it cannot do that';
  const e = sensorEntry(s, b);
  if (at !== null && at !== undefined) e[2] = at;
  if (dir) e[3] = dir === 'above' ? 1 : 0;
  if (act) e[4] = SENSOR_ACTS.indexOf(act);
  if (b.st !== 'done') return null;
  const was = e[1];
  e[1] = senseOn(r, senseNow(s, b), e[2], !!e[3], false) ? 1 : 0;
  drive(s, b, !was && !!e[1]);
  return null;
}
/** The acts that change something for the parts this sensor works (all of them while it works nothing). */
export function sensorActs(s, b) {
  const out = new Set();
  for (const t of reached(s, b)) for (const a of actsOf(t)) out.add(a);
  return out.size ? SENSOR_ACTS.filter((a) => out.has(a)) : SENSOR_ACTS.slice();
}
const actsOf = (t) => (isBell(t) || isSprayer(t) || M.isCounter(t) || (M.isLinkableTrap(t) && !M.isGate(t)) ? ['ring'] : runs(t) ? ['run', 'stop'] : isFloodgate(t) ? ['open', 'close'] : isBridge(t) ? ['lock', 'open'] : ['lock', 'open', 'close']);
/** Every target of source b, through rod lines, in id order of each step. */
function reached(s, b, seen = new Set(), out = []) {
  if (seen.has(b.id)) return out;
  seen.add(b.id);
  for (const t of M.linksOf(s, b.id)) if (M.isRodLine(t)) reached(s, t, seen, out); else out.push(t);
  return out;
}

// ---- working the targets -------------------------------------------------------------------------------------------------
/** The mode act gives part b while its sensor is on or off (null: leave it alone). */
export function modeFor(b, act, on) {
  if (act === 'ring') return null;
  if (runs(b)) return (act === 'run' || act === 'open') === on ? 0 : LOCKED;
  const opens = act === 'open' || act === 'run';
  if (isBridge(b)) return opens === on ? 0 : LOCKED;
  if (isFloodgate(b)) return opens === on ? 1 : 0;
  if (act === 'lock') return on ? LOCKED : 0;
  return opens === on ? 1 : 0;
}
/** The first source up the rod lines from b, or null. */
function rootOf(s, b) {
  let k = srcOf(s, b);
  for (let n = 0; k && M.isRodLine(k) && linkedTo(k) >= 0 && n <= s.bld.length; n++) k = srcOf(s, k);
  return k && !M.isRodLine(k) && k.st === 'done' ? k : null;
}
/** What b's source wants of it now, or null (no source, a plate at rest, a bell). */
function wanted(s, b) {
  const src = rootOf(s, b);
  if (!src || isBell(b)) return null;
  if (isSensor(src)) { const e = getKey(worldRec(s).mech, src.id); return e && e.length >= 5 ? modeFor(b, SENSOR_ACTS[e[4]], !!e[1]) : null; }
  if (M.isPlate(src)) return null;
  const m = modeOf(s, src.id);
  return isRunner(b) ? (m === LOCKED ? LOCKED : 0) : m;
}
/** Send sensor b's state to everything it works; rising: it has just turned on. */
function drive(s, b, rising) {
  const e = sensorEntry(s, b), act = SENSOR_ACTS[e[4]], on = !!e[1], seen = new Set([b.id]);
  const go = (id) => {
    for (const t of M.linksOf(s, id)) {
      if (t.st !== 'done') continue;
      if (M.isRodLine(t)) { if (!seen.has(t.id)) { seen.add(t.id); setMode(s, t, on ? 1 : 0); go(t.id); } }
      else if (M.isCounter(t)) { if (rising) M.signalCounter(s, t, seen); }
      else if (M.isGate(t) || isRunner(t)) { const m = modeFor(t, act, on); if (m !== null) holdPart(s, t, m); }
      else if (isSprayer(t)) { if (rising) setOff(s, t); }   // v0.11 AUTO
      else if (M.isLinkableTrap(t) && rising) { if (t.def === 'murderhole') M.dropMurderHole(s, t); else M.dropDeadfall(s, t); }
    }
  };
  go(b.id);
  bellCheck(s, rising ? b : null);
}
function setMode(s, b, mode) { const w = ensureWorld(s); if (mode) putKey(w.mech, [b.id, mode]); else dropKey(w.mech, b.id); }

// ---- gates that wait -----------------------------------------------------------------------------------------------------
/** A living person stands in the footprint of b. */
export function bodyIn(s, b) {
  const fp = footprint(s, b), z = b.z | 0;
  for (const c of s.col) {
    if (!c || (c.hp && c.hp.dead) || (c.z | 0) !== z) continue;
    if (fp.includes(z * PLANE + Math.floor(c.y / 32) * W + Math.floor(c.x / 32))) return true;
  }
  return false;
}
/** Put part b (a gate, bridge, pump, fan or lamp) in `mode`. A gate or bridge that would close on someone waits. True when it moved. */
export function holdPart(s, b, mode) {
  const w = ensureWorld(s), e = getKey(w.mech, b.id), cur = e ? e[1] | 0 : 0, want = e && e.length === 3 ? e[2] : cur;
  if (isRunner(b)) mode = mode === LOCKED ? LOCKED : 0;
  if (want === mode) return false;
  if (mode === LOCKED && b.st === 'done' && !runs(b) && bodyIn(s, b)) { putKey(w.mech, [b.id, cur, mode]); return false; }
  setMode(s, b, mode);
  if (cur === mode) return false;
  M.partMoved(s, b);
  return true;
}

// ---- bells ---------------------------------------------------------------------------------------------------------------
/** Its source is on now: a sensor or a rod line that is on, a lever off its rest, a plate just stepped on. */
export function bellRinging(s, b) {
  if (!isBell(b) || b.st !== 'done') return false;
  if (DESK.ring(s, b)) return true;   // v0.11 AUTO
  const src = rootOf(s, b);
  if (!src) return false;
  if (M.isPlate(src)) return modeOf(s, src.id) > s.tick;
  return modeOf(s, src.id) !== 0;
}
const HARM = (src) => M.isLever(src) || M.isPlate(src) || (isSensor(src) && SENSOR[src.def].senses === 'foe');
const RING_WORDS = Object.freeze({
  water: ['Water is rising', 'The bell rings: the water gauge feels water {v} deep.'],
  heat: ['It is getting hot', 'The bell rings: the heat gauge reads {v} degrees.'],
  air: ['Bad air', 'The bell rings: the air gauge reads {v} of 100.'],
  pressure: ['Pressure is high', 'The bell rings: the pressure gauge reads {v} percent of what the pipe can stand.'],
  low: ['The bell rings', 'The {n} has fallen to {v}.'],
});
/** Raise or lower the alert for the bells, and write the letter of a gauge that has just turned on (`from`). */
export function bellCheck(s, from = null) {
  if (!worldStage2()) return;
  const r = rec2(s);
  let harm = false;
  for (const b of s.bld) {
    if (!isBell(b) || !bellRinging(s, b)) continue;
    const dk = DESK.ring(s, b);   // v0.11 AUTO: a desk rings it (and writes its own letter)
    if (dk) { if (dk.harm) harm = true; continue; }
    const src = rootOf(s, b);
    if (HARM(src)) { harm = true; continue; }
    if (src !== from || !isSensor(src)) continue;
    const R = ensure2(s), last = getKey(R.rg, b.id);
    if (last && s.tick - last[1] < BAL.ringHours * TICKS_PER_HOUR) continue;
    putKey(R.rg, [b.id, s.tick]);
    const st = sensorState(s, src), wd = st.dir === 'below' ? RING_WORDS.low : RING_WORDS[SENSOR[src.def].senses] || RING_WORDS.low;
    sendLetter(s, 'minor', { inc: 'mechring', title: wd[0], text: wd[1].replace('{v}', String(st.value)).replace('{n}', low(src)), data: { k: 'mechring', bld: b.id, x: b.x, y: b.y, z: b.z | 0 } });
  }
  if (harm && !r.bell && alertLevel(s) === 'peace') { setAlert(s, 'shelter'); ensure2(s).bell = 1; }
  else if (!harm && r.bell) { ensure2(s).bell = 0; if (alertLevel(s) === 'shelter') setAlert(s, 'peace'); }
}

// ---- links ---------------------------------------------------------------------------------------------------------------
/** Why source src may not work part b: null when it may. */
export function linkWhy(s, b, src) {
  if (!M.isMechTarget(b) || !M.isMechSource(src) || b.id === src.id) return 'no';
  if (M.isLever(src) && M.isLinkableTrap(b) && !M.isGate(b)) return 'trap';
  if (M.isCounter(b) && (M.isLever(src) || M.isTimer(src))) return 'counter';
  if (M.isRelay(b) && M.wouldLoop(s, b.id, src)) return 'loop';
  if (b.link !== src.id && M.linksOf(s, src.id).length >= M.maxLinks(s, src)) return 'full';
  return null;
}
/** Is b's link one the hold made by itself? null when it has none. */
export function linkInfo(s, b) { const k = linkedTo(b); if (k < 0) return null; const e = getKey(rec2(s).a, b.id); return { src: k, auto: !!e && e[1] === k }; }
let making = false;   // an automatic link is being made
/** mechanisms.link has linked b to src: note who made it, and let b do what src holds now. */
export function onLinked(s, b, src) {
  if (!making && worldRec(s).mech2) { const r = ensure2(s); dropKey(r.a, b.id); const k = r.x.indexOf(b.id); if (k >= 0) r.x.splice(k, 1); }
  const root = isSensor(src) ? src : M.isRodLine(src) ? rootOf(s, b) : null;
  // the first thing a sensor works sets what it does, unless the player has picked something that fits; and a gate or machine
  // joining one that only rings gives it something to do as well (bells ring whatever the act)
  if (root && isSensor(root) && !M.isRodLine(b)) {
    const e = sensorEntry(s, root), fits = actsOf(b), others = reached(s, root).filter((t) => t.id !== b.id), act = SENSOR_ACTS[e[4]];
    if ((!others.length || act === 'ring') && !fits.includes(SENSOR_ACTS[e[4]])) e[4] = SENSOR_ACTS.indexOf(SENSOR[root.def].senses === 'pressure' && isAnyPump(b) ? 'stop' : fits[0]);   // high pressure stops a pump and opens a valve
  }
  settle(s, b);
}
/** Put b, and what a relay b works, in the state its source wants now. */
function settle(s, b, seen = new Set()) {
  if (b.st !== 'done' || seen.has(b.id)) return;
  seen.add(b.id);
  if (M.isRodLine(b)) {
    const src = rootOf(s, b);
    setMode(s, b, !src || M.isPlate(src) ? 0 : modeOf(s, src.id));
    for (const t of M.linksOf(s, b.id)) settle(s, t, seen);
    return;
  }
  if (isBell(b)) { bellCheck(s); return; }
  const m = wanted(s, b);
  if (m !== null && (M.isGate(b) || isRunner(b))) holdPart(s, b, m);
}
/** b has lost its source: it goes back to rest (a gate shut, a bridge down, a machine free to run). gone: the source was removed. */
export function onUnlinked(s, b, was, gone = false) {
  const has = was !== null && was !== undefined && was !== -1;
  if (has || worldRec(s).mech2) {
    const r = ensure2(s);
    dropKey(r.a, b.id);
    if (has && !gone && !r.x.includes(b.id)) { r.x.push(b.id); r.x.sort((p, q) => p - q); }
  }
  if (!has) return;
  if (M.isRodLine(b)) settle(s, b);
  else if (isBell(b)) bellCheck(s);
  else if (M.isGate(b) || isRunner(b)) holdPart(s, b, 0);
}

const barrier = (s, i) => {
  if (TER_OPAQUE[s.L.terrain[i]]) return true;
  const o = s.rt.occ[i];
  if (o < 0) return false;
  const b = s.bld[o];
  if (!b || b.st !== 'done') return false;
  const d = structDef(b.def);
  return hasFlag(d, 'wall') || hasFlag(d, 'door') || hasFlag(d, 'window');
};
/** Can a rope run from a to b: one level, within linkR, and no wall, door or rock in the way (however winding)? */
export function sameSpace(s, a, b, R = M.MECH.linkR + 2) {
  if ((a.z | 0) !== (b.z | 0)) return false;
  const goal = new Set(footprint(s, b)), q = footprint(s, a).slice(), seen = new Set(q), b0 = (a.z | 0) * PLANE;
  for (let h = 0; h < q.length; h++) {
    const c = q[h] - b0, x = c % W, y = (c / W) | 0;
    for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || Math.max(Math.abs(nx - a.x), Math.abs(ny - a.y)) > R) continue;
      const j = b0 + ny * W + nx;
      if (goal.has(j)) return true;
      if (seen.has(j) || barrier(s, j)) continue;
      seen.add(j); q.push(j);
    }
  }
  return false;
}
/** The parts a sensor takes by itself. */
const AUTO = Object.freeze({ water: (b) => isBell(b) || isPump(b), foe: isBell, heat: isBell, air: isFan, pressure: isBell });
/** Would source src take part b by itself (kinds only)? */
function autoPair(src, b) {
  if (isSensor(src)) return AUTO[SENSOR[src.def].senses] ? AUTO[SENSOR[src.def].senses](b) : false;
  const gate = M.isLockable(b) && !isAnyPump(b), trap = M.isLinkableTrap(b);
  if (M.isLever(src)) return gate || M.isRodLine(b);
  if (M.isCounter(b)) return M.isPlate(src) || M.isRodLine(src);
  return gate || trap || M.isRodLine(b);
}
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const fresh = (s, b) => linkedTo(b) < 0 && !rec2(s).x.includes(b.id);
function autoLink(s, b, src) {
  if (!autoPair(src, b) || cheb(b, src) > M.MECH.linkR || linkWhy(s, b, src) || !sameSpace(s, src, b)) return false;
  making = true;
  let r;
  try { r = M.link(s, b.id, src.id); } finally { making = false; }
  if (r) return false;
  const R = ensure2(s);
  putKey(R.a, [b.id, src.id]);
  if (!R.told) {
    R.told = 1;
    sendLetter(s, 'minor', { inc: 'mechlink', title: 'Linked by itself', text: `The ${low(src)} now works the ${low(b)} near it. Tap either one to change that, or link it to something else.`, data: { k: 'mechlink', bld: src.id, to: b.id, x: src.x, y: src.y, z: src.z | 0 } });
  }
  return true;
}
/** BUS.built (mechanisms.js): a new part finds its partner. */
export function onBuilt2(s, b) {
  if (isSensor(b)) sensorEntry(s, b);
  if (M.isMechTarget(b)) {
    if (linkedTo(b) >= 0) settle(s, b);
    else if (fresh(s, b)) {
      const near = s.bld.filter((o) => o && o !== b && o.st === 'done' && (o.z | 0) === (b.z | 0) && M.isMechSource(o) && cheb(o, b) <= M.MECH.linkR);
      near.sort((p, q) => cheb(p, b) - cheb(q, b) || p.id - q.id);
      for (const o of near) if (autoLink(s, b, o)) break;
    }
  }
  if (!M.isMechSource(b)) return;
  const mine = M.linksOf(s, b.id);
  if (mine.length) { for (const t of mine) settle(s, t); return; }   // the player has said what it works
  const near = s.bld.filter((o) => o && o !== b && o.st === 'done' && (o.z | 0) === (b.z | 0) && M.isMechTarget(o) && fresh(s, o) && cheb(o, b) <= M.MECH.linkR);
  near.sort((p, q) => cheb(p, b) - cheb(q, b) || p.id - q.id);
  let room = M.maxLinks(s, b);
  for (const o of near) { if (room <= 0) break; if (autoLink(s, o, b)) room--; }
}
export function onRemoved2(s, b) {
  const w = worldRec(s);
  if (!w.mech2) return;
  const r = ensure2(s), k = r.x.indexOf(b.id);
  dropKey(r.a, b.id); dropKey(r.rg, b.id); dropKey(r.sh, b.id);
  if (k >= 0) r.x.splice(k, 1);
  if (isBell(b)) bellCheck(s);
}

// ---- people shut behind a gate -------------------------------------------------------------------------------------------
/** Barred gates and raised bridges with people behind them: [[gate, how many, their ids]] by gate id. */
export function shutIn(s) {
  const bars = [];
  for (const e of worldRec(s).mech) if (e[1] === LOCKED && e.length === 2) { const b = bldById(s, e[0]); if (b && b.st === 'done' && M.isGate(b) && !runs(b) && !isFloodgate(b)) bars.push(b); }
  if (!bars.length) return [];
  const at = new Map();
  for (const c of s.col) if (c && !(c.hp && c.hp.dead)) { const k = compOf(s, (c.z | 0) * PLANE + Math.floor(c.y / 32) * W + Math.floor(c.x / 32)), l = k ? at.get(k) : null; if (l) l.push(c.id); else if (k) at.set(k, [c.id]); }
  const [hx, hy, hz] = holdCentre(s);
  let home = compOf(s, hz * PLANE + hy * W + hx);
  for (let q = 1; q <= 4 && !home; q++) for (let y = Math.max(0, hy - q); y <= Math.min(H - 1, hy + q) && !home; y++) for (let x = Math.max(0, hx - q); x <= Math.min(W - 1, hx + q) && !home; x++) home = compOf(s, hz * PLANE + y * W + x);   // something stands on the middle itself
  if (!home) for (const [k] of [...at].sort((p, q) => q[1].length - p[1].length || p[0] - q[0])) { home = k; break; }
  const out = [];
  for (const b of bars) {
    const sides = new Set(), z = (b.z | 0) * PLANE;
    for (const i of footprint(s, b)) { const c = i - z, x = c % W, y = (c / W) | 0; if (x > 0) sides.add(compOf(s, i - 1)); if (x < W - 1) sides.add(compOf(s, i + 1)); if (y > 0) sides.add(compOf(s, i - W)); if (y < H - 1) sides.add(compOf(s, i + W)); }
    const who = [];
    for (const k of sides) if (k && k !== home && at.has(k)) who.push(...at.get(k));
    if (who.length) out.push([b, who.length, who.sort((p, q) => p - q)]);
  }
  return out;
}
/** The hold has been told who is behind gate b (a desk's own letter, world/control.js): the letter after some hours is not needed. */
export function shutTold(s, b) { putKey(ensure2(s).sh, [b.id, s.tick, 1]); }
function shutCheck(s) {
  const now = shutIn(s);
  if (!now.length) { if (worldRec(s).mech2 && rec2(s).sh.length) ensure2(s).sh = []; return; }
  const r = ensure2(s), sh = [];
  for (const [b, n] of now) {
    const e = getKey(r.sh, b.id) || [b.id, s.tick, 0];
    if (!e[2] && s.tick - e[1] >= BAL.shutHours * TICKS_PER_HOUR) {
      e[2] = 1;
      sendLetter(s, 'choice', { inc: 'mechshut', title: 'Shut out', text: `The ${low(b)} is barred, and ${n === 1 ? 'one of your people is' : `${n} of your people are`} cut off behind it. Open it?`,
        choices: ['Open it', 'Leave it shut'], deflt: 1, hours: 12, data: { k: 'mechshut', bld: b.id, x: b.x, y: b.y, z: b.z | 0 } });
    }
    sh.push(e);
  }
  r.sh = sh.sort((p, q) => p[0] - q[0]);
}
const answerShut = (s, l, choice) => {
  const b = bldById(s, l.data.bld);
  if (choice !== 0 || !b || !M.isGate(b)) return;
  const src = rootOf(s, b);
  if (src && M.isLever(src)) M.setLever(s, src.id, 0);
  holdPart(s, b, 0);
};

// ---- the tick ------------------------------------------------------------------------------------------------------------
export function sensorSystem(s) {
  if (!worldStage2()) return;
  const t = s.tick;
  if (t % TICKS_PER_HOUR === 0) {
    for (const b of s.bld) if (b && b.st === 'done' && isSensor(b)) sensorEntry(s, b);
    shutCheck(s);
  }
  if (t % BAL.every === 0) {
    if (rec2(s).bell) bellCheck(s);
    for (const b of s.bld) {   // treadwheels: walked or not, as a saved mark
      if (!isTread(b) || b.st !== 'done') continue;
      const on = treadWalked(s, b) ? 1 : 0;
      if (modeOf(s, b.id) !== on) { setMode(s, b, on); markLoadsStale(s); }
    }
  }
  const list = worldRec(s).mech;
  let due = null;
  for (let k = 0; k < list.length; k++) { const e = list[k]; if (e.length > 2 && (t + e[0]) % BAL.every === 0) (due || (due = [])).push(e[0]); }
  if (!due) return;
  for (const id of due) {
    const b = bldById(s, id), e = getKey(ensureWorld(s).mech, id);
    if (!b || !e || b.st !== 'done') continue;
    if (e.length === 3) { if (!bodyIn(s, b)) { const m = e[2]; setMode(s, b, m); if (m !== e[1]) M.partMoved(s, b); } continue; }
    if (!isSensor(b)) continue;
    const on = senseOn(SENSOR[b.def], senseNow(s, b), e[2], !!e[3], !!e[1]);
    if (on === !!e[1]) continue;
    e[1] = on ? 1 : 0;
    drive(s, b, on);
  }
}

// ---- the treadwheel's walker (work/givers/tread.js asks) -----------------------------------------------------------------
/** Does something on treadwheel b's shaft want more turn than the rest of its sources give? */
export function treadWanted(s, b) {
  if (!isTread(b) || b.st !== 'done') return false;
  const n = netOf(s, b);
  if (!n) return false;
  let use = 0;
  for (const id of n.consumers) { const c = bldById(s, id); if (c && wantsTurn(s, c)) use += useNow(s, c); }
  if (!use) return false;
  let make = 0;
  for (const id of n.sources) if (id !== b.id) make += sourceMake(s, bldById(s, id));
  return make < Math.min(use, shaftCap(s));
}
function wantsTurn(s, c) {
  if (isPump(c)) return pumpWanted(s, c);
  if (isFan(c)) return READ.air(s, c) >= 8;
  const d = structDef(c.def);
  if (d && d.workbench) return benchBusy(s, c);
  for (const o of s.bld) if (o && o !== c && o.st === 'done' && serves(c, o) && benchBusy(s, o)) return true;
  return !['triphammer', 'poweredbellows', 'powersaw'].includes(c.def);
}
/** Someone works at bench b now. */
function benchBusy(s, b) {
  for (const c of s.col) { const j = c && c.job, t = j && j.toils && j.toils[j.i]; if (t && t.b === b.id && !(c.hp && c.hp.dead)) return true; }
  return false;
}

// ---- reads for the screen ------------------------------------------------------------------------------------------------
const kindOf = (b) => (isSensor(b) ? 'sensor' : M.isLever(b) ? 'lever' : M.isPlate(b) ? 'plate' : M.isTimer(b) ? 'timer' : M.isCounter(b) ? 'counter' : M.isRodLine(b) ? 'rodline' : isBell(b) ? 'bell' : isAnyPump(b) ? 'pump'
  : isFan(b) ? 'fan' : isElectric(b) || isSprayer(b) ? 'machine' : M.isGate(b) ? 'gate' : M.isLinkableTrap(b) ? 'trap' : isLamp(b) ? 'lamp' : isPipeRunner(b) ? 'valve' : isPowerPart(b) ? 'power' : null);
/** Is source or part b on: a source that works its links, a gate off its rest, a machine that runs, a shaft that turns. */
function partOn(s, b, kind) {
  if (b.st !== 'done') return false;
  const m = modeOf(s, b.id);
  if (kind === 'plate') return m > s.tick;
  if (kind === 'bell') return bellRinging(s, b);
  if (kind === 'lamp' || kind === 'valve' || kind === 'machine') return m !== LOCKED;
  if (kind === 'pump' || kind === 'fan') { if (m === LOCKED) return false; const n = netOf(s, b); return (!n || n.share > 0) && (kind === 'fan' || !isPump(b) || pumpState(s, b) === 'ok'); }
  if (kind === 'power') { const n = netOf(s, b); return !!n && n.share > 0; }
  return m !== 0;
}
export function mechGraph(s, z = null) {
  const nodes = [], wires = [], used = new Set(), feeds = new Set(), at = (b) => z === null || (b.z | 0) === z;
  const autos = rec2(s).a;
  for (const b of s.bld) {
    if (!b || linkedTo(b) < 0 || !M.isMechTarget(b)) continue;
    const src = srcOf(s, b);
    if (src) feeds.add(src.id);
    if (!src || src === b || !(at(b) || at(src))) continue;
    const a = getKey(autos, b.id);
    wires.push({ from: src.id, to: b.id, on: partOn(s, src, kindOf(src)), auto: !!a && a[1] === src.id });
    used.add(b.id); used.add(src.id);
  }
  for (const b of s.bld) {
    if (!b || !(used.has(b.id) || at(b))) continue;
    const kind = kindOf(b);
    if (!kind || (!used.has(b.id) && (kind === 'lamp' || kind === 'valve' || kind === 'machine' || kind === 'bell' || (kind === 'gate' && !isFloodgate(b) && !isBridge(b) && modeOf(s, b.id) === 0)))) continue;   // a plain door or lamp is no machine
    const w = b.st === 'done' ? mechWhy(s, b, feeds) : null;
    nodes.push({ id: b.id, kind, on: partOn(s, b, kind), why: w ? w.key : null });
  }
  return { nodes, wires };
}
const why = (x, fix = null, args = {}) => ({ key: 'mech2.why.' + x, args, fix });
const hands = (s, b) => { const q = crew(s, b); return q ? why(q.x, q.fix || null) : null; };
/** feeds: the ids with something linked to them, when the caller has counted them already (mechGraph). */
export function mechWhy(s, b, feeds = null) {
  if (!b || b.st !== 'done') return null;
  const e = getKey(worldRec(s).mech, b.id), src = srcOf(s, b);
  if (M.isGate(b) && e && e.length === 3) return why('jammed', 'body');
  if (getKey(rec2(s).sh, b.id)) return why('shutIn', src ? 'on' : null);
  if (M.isMechSource(b) && !(feeds ? feeds.has(b.id) : M.linksOf(s, b.id).length)) return why('noTarget', 'link');
  if (M.isRelay(b) && !src) return why('noSource', 'control');
  if (src && src.st !== 'done') return why('sourceUnbuilt', 'source', { src: src.id });
  if (M.isWaterClock(b) && !M.clockWet(s, b)) return why('dry', 'water');
  if ((isFloodgate(b) || isBridge(b) || b.def === 'murderhole') && !src) return why('noSource', 'control');
  const n = netOf(s, b), pw = e && e[1] === LOCKED ? null : pipeWhy(s, b);
  if (pw) return pw;   // v0.10.2 PIPE: what the pipes say comes first
  if (runs(b)) {
    if (e && e[1] === LOCKED) { const h = DESK.held(s, b); if (h) return h; }   // v0.11 AUTO
    if (e && e[1] === LOCKED) return why('sourceOff', src ? (M.isLever(src) ? 'on' : 'source') : null, src ? { src: src.id } : {});
    if (isPump(b)) { const p = pumpState(s, b); if (p === 'dry') return why('dry', 'water'); if (p === 'blocked' || p === 'full') return why(p === 'full' ? 'full' : 'blocked', 'body'); }
    else if (isAnyPump(b) && !n) return why('noPower', 'wheel');
    if (isPump(b) && !n) return hands(s, b);
  }
  if (!isPowerPart(b) || ((isLamp(b) || b.def === 'steamengine') && !n)) return null;
  if (isCarrier(b)) return n && n.sources.length ? null : why(n ? 'noWheel' : 'loose', n ? 'wheel' : 'axle');
  if (isTread(b)) return !n ? why('loose', 'axle') : !modeOf(s, b.id) ? hands(s, b) : null;
  const use = useNow(s, b);
  if (!use) return null;
  if (!n) return isPump(b) || isFan(b) || structDef(b.def).workbench ? null : why('noPower', 'wheel');
  if (n.share <= 0) { const tr = n.sources.map((id) => bldById(s, id)).find((x) => isTread(x) && treadWanted(s, x)); return tr ? hands(s, tr) : n.sources.some((id) => isTread(bldById(s, id))) ? null : why('noPower', 'wheel'); }
  if (n.share < 60) return (n.made | 0) > n.make ? why('shaftFull', null, { n: shaftCap(s) }) : why('overloaded', 'wheel', { n: n.share });
  return null;
}

// ---- old holds, install --------------------------------------------------------------------------------------------------
/** A hold that knows Mechanisms, Axles, Treadwheels or Linkage knows Simple machines too. */
export function knowSimple(s) {
  const T = allOf('tech'), at = (id) => T.findIndex((t) => t.id === id), i = at('simplemachines');
  if (i < 0 || !s.colony || !s.colony.techs) return false;
  const bit = (k) => k >= 0 && ((s.colony.techs[k >> 3] >> (k & 7)) & 1) === 1;
  if (bit(i) || !['mechanisms', 'axles', 'treadwheel', 'linkage'].some((id) => bit(at(id)))) return false;
  setBit(s.colony.techs, i, 1);
  return true;
}
// before 'know2' (90): a hold from before v0.10.0 must not spend its old lore on what it is given here
registerSubMigration('mech2', knowSimple, { flag: 'MECH2', order: 85 });

export function installSensors() {
  bindPowerTech(M.knows);
  onChoice('mechshut', answerShut);
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'sensors')) registerSystem('mechanisms', 'sensors', sensorSystem, 12);
  if (COMMANDS.setSensor) registerApplier('setSensor', (s, c) => {
    const r = setSensor(s, c.bId, c);
    return r ? { ok: false, reason: r } : { ok: true };
  });
}
