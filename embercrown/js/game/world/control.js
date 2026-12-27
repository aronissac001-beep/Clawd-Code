// The control desk: "when this, do that" (v0.11 AUTO; docs/SYSTEMS-V10.md "How the modern age works", Automatic control; owner AUTO).
// Data, words and the ready-made rules: js/data/control.js.
//
//   A desk holds a short list of rules. Every CTL.every ticks it asks each rule's one or two conditions; when the answer changes the
//   rule changes its mind, and only then is anything touched. So a hand on a lever or a button wins until the next change.
//
// A RULE   { id, on, when: [{ src, op, v, not }] (1 or 2), join: 'and' | 'or', then: { dst, act, v? }, hold }
//     src    'gauge:<bId>' 'tank:<bId>' 'store:<bId>' (an accumulator) | 'temp:<voxel>' 'air:<voxel>' 'ours:<voxel>' 'foes:<voxel>' (the room
//            that voxel is in) | 'stock:<item>' | 'hour' 'night' 'season' 'alert' 'raid'
//     op, v  'above' | 'below' a number; 'is' (v 1; a season: 0-3). hour: 'above' is from v o'clock on, 'below' before it
//     dst    a building id | 'gates' 'lamps' 'works' (every one in reach, built later too) | 'me' (act 'tell')
//     act    open close lock (gates, doors, bridges, floodgates) | run stop (whatever runs) | set (v: a heater's or chiller's number) |
//            spray | ring | tell
//     hold   the shortest time between two changes, game minutes
//   WHEN IT IS NOT TRUE: run and open (and a floodgate's close) do the opposite; lock, stop, set and a door's close put things back as
//   they were. With two rules that say opposite things (run and stop) the machine stays as it is while neither is true.
//   TWO RULES ON ONE MACHINE: the first true one from the top has it (an older desk comes before a newer one). A rule that bars something
//   when raiders, an alarm or a foe come goes to the top by itself when it is added.
//   ASLEEP: under CTL.wake percent of its current a desk asks nothing; everything stays as it was, but its bells fall silent.
//   GONE: a gauge or machine that is taken away leaves src 'gauge:-' or dst -1 and `gone` [def, x, y, z] behind, and the rule rests;
//   the same thing built again on the same spot is taken up again. A desk destroyed and rebuilt has its rules back.
//   SAFETY is mechanisms.js's: a gate waits for whoever stands in it, and people shut in are found and told of. A rule that bars a gate
//   against danger also waits CTL.comeIn minutes for people walking in through it; then a letter at once names who is still outside and
//   offers to open the gate for them, for CTL.letIn minutes.
//
// COMMAND  { t: 'rule', desk, id?, rule?, at? }   rule without id: add; id and rule: change; id and at: move to place at (0 the top);
//          id alone (rule null): take it away. Answers { ok, id }.
//
// READS (pure)
//   isDesk(b)                 rulesOf(s, desk) -> [rule] copies, the upper first
//   deskState(s, desk)        { awake, pct, n, max }
//   ruleWords(s, rule)        one sentence: 'When the storeroom is warmer than 4 C, turn on the chiller.'
//   ruleParts(s, rule)        the same sentence in pieces [{ text, part?, k?, at? }]: part 'not' | 'src' | 'op' | 'v' | 'join' | 'act' | 'dst' | 'set'
//                             (what a tap on it changes), k the condition 0 or 1, at { x, y, z, id? } the thing on the map
//   ruleElse(s, rule)         'Otherwise the chiller is off.' or ''
//   ruleState(s, rule, desk?) { on (it is true and at work), met (true now), why: null | { key, args, fix, text }, value, values, since }
//                             fix: 'wire' | 'src' | 'dst' (pick another) | 'up' (move it up) | 'aim' | 'load' | 'motor' | null
//   sourcesFor(s, desk)       [{ src, kind, group, name, what, where, ops, unit, min, max, step, def, values, now, at }]
//   targetsFor(s, desk)       [{ dst, name, where, group, acts: [act], at }]
//   actsFor(s, dst)           [{ act, words, v?: { min, max, step, def, unit } }]
//   PRESETS (js/data/control.js), presetFit(s, desk, id | preset) -> { ok, why, rule }: the rule filled in, ready to send
//   ruleHolds(s, b)           the rule that decides machine b now, { desk, rule, on } or null
//
// Saved, plain JSON, made with the first rule: s.colony.world.ctl { v, nx: next rule id, d: [[deskId, [rule]]], st: [[ruleId, on, since tick,
//   told tick, met 0/1, met 0/1, fit 0/1]], h: [[bId * 2 (+ 1 its number), ruleId, on, put to, was]], lost: [[voxel, [rule]]] } and, once a
// gate was barred against danger, g: [[gate id, 'in' (people are walking in) | 'shut' | 'let' (opened for them), since tick, who]].
// Everything else is worked out. No RNG. A hold without a rule does nothing here at all.

import { W, H, PLANE } from '../core/grid.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier, applyCommand } from '../core/commands.js';
import { bldById } from '../core/state.js';
import { TICKS_PER_HOUR, TICKS_PER_MIN, hourOf, phaseOf, seasonOf } from '../core/time.js';
import { CTL, SOURCES, CROWDS, WORDS, PRESETS, ruleShape } from '../../data/control.js';
import { SENSOR, POWER } from '../../data/structures/utility.js';
import { ELECTRIC } from '../../data/modern.js';
import { worldRec, ensureWorld, getKey, putKey, dropKey } from './worldrec.js';
import { structDef, itemDefOf, hasFlag, roomRoles, sizeOf } from './defs.js';
import { roomById, roomInfo } from './rooms.js';
import { roomTempOf } from './temperature.js';
import { oldAirRoom } from './gas.js';
import { netAt, isTank, isValve, isPipeRunner } from './pipes.js';
import { isPump } from './pumps.js';
import { skyOpen } from './weather.js';
import { sendLetter, onChoice } from '../threat/letters.js';
import { holdCentre, sideKey, whichOf } from '../colony/centre.js';
import * as M from './mechanisms.js';
import * as CURRENT from './current.js';
import * as CLIMATE from './climate.js';

export { PRESETS, CTL };

/** What other steps own: current.js (current), climate.js (climate), colony/chemistry.js (chem: bound by colony/index.js).
 *  Tests may put stand-ins here. */
const X = { current: CURRENT, climate: CLIMATE, chem: {} };
export function bindDesk(name, mod) { X[name] = mod || {}; }
const ask = (part, fn, d, ...a) => { const f = X[part][fn]; if (typeof f !== 'function') return d; const r = f(...a); return r === undefined ? d : r; };

const LOCKED = 2;
const idOf = (b) => (b && typeof b === 'object' ? b.id : b);
const bldOf = (s, b) => (b && typeof b === 'object' ? b : bldById(s, b));
const done = (b) => !!b && b.st === 'done';
const voxOf = (b) => (b.z | 0) * PLANE + b.y * W + b.x;
const xyz = (i) => ({ x: i % W, y: ((i % PLANE) / W) | 0, z: (i / PLANE) | 0 });
const nameOf = (b) => ((b && structDef(b.def)) || { name: 'machine' }).name.toLowerCase();
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));

export const isDesk = (b) => !!b && b.def === 'controldesk';

// ---- the saved record -----------------------------------------------------------------------------------------------------
const NONE = Object.freeze([]);
const rec = (s) => worldRec(s).ctl || null;
function ensure(s) { const w = ensureWorld(s); return w.ctl || (w.ctl = { v: 1, nx: 1, d: [], st: [], h: [], lost: [] }); }
const deskRules = (s, id) => { const r = rec(s), e = r && getKey(r.d, id); return e ? e[1] : NONE; };
/** [ruleId, on, since, told, met0, met1, fit]; since and told -1: never. */
const stOf = (r, id) => getKey(r.st, id) || [id, 0, -1, -1, 0, 0, 1];
const copy = (q) => JSON.parse(JSON.stringify(q));
/** Where a rule with this id lives: [deskId, rules, place] or null. */
function findRule(s, id) { const r = rec(s); if (r) for (const e of r.d) for (let k = 0; k < e[1].length; k++) if (e[1][k].id === id) return [e[0], e[1], k]; return null; }

// ---- reach ----------------------------------------------------------------------------------------------------------------
const circuitId = (s, b) => { const c = ask('current', 'circuitOf', null, s, b); return c ? c.id : -1; };
const near = (a, x, y) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y)) <= CTL.reach;
/** May this desk work b: within CTL.reach tiles on any level, or on its circuit? */
export function inReach(s, desk, b) {
  if (!desk || !b) return false;
  if (near(desk, b.x, b.y)) return true;
  const c = circuitId(s, desk);
  return c >= 0 && circuitId(s, b) === c;
}
/** How well desk b is fed (0-100), and whether that is enough to think. */
const currentPct = (s, b) => ask('current', 'currentOf', 0, s, b) | 0;
export const deskAwake = (s, b) => done(b) && currentPct(s, b) >= CTL.wake;
export function deskState(s, desk) { const b = bldOf(s, desk); return isDesk(b) ? { awake: deskAwake(s, b), pct: done(b) ? currentPct(s, b) : 0, n: deskRules(s, b.id).length, max: CTL.max } : null; }

// ---- what a rule may ask --------------------------------------------------------------------------------------------------
const kindOf = (src) => { const k = src.indexOf(':'); return k < 0 ? src : src.slice(0, k); };
const argOf = (src) => { const k = src.indexOf(':'); return k < 0 ? '' : src.slice(k + 1); };
const FAR_FOE = 99;
/** The building a source reads, or null. */
function srcBld(s, src) {
  const k = kindOf(src), row = SOURCES[k];
  if (!row || row.of !== 'bld') return null;
  const b = /^\d+$/.test(argOf(src)) ? bldById(s, Number(argOf(src))) : null;
  if (!b) return null;
  return (k === 'gauge' ? M.isSensor(b) : k === 'tank' ? isTank(b) : isStore(b)) ? b : null;
}
const isStore = (b) => !!b && !!ELECTRIC[b.def] && ELECTRIC[b.def].store > 0;
/** The room a source reads now (its id), 0 when its voxel is in none. */
const srcRoom = (s, src) => (SOURCES[kindOf(src)].of === 'room' && s.rt.room ? s.rt.room[Number(argOf(src))] | 0 : 0);
/** The range and unit of a source: a gauge's are its sensor's. */
function rowOf(s, src) {
  const k = kindOf(src), row = SOURCES[k];
  if (k !== 'gauge') return row;
  const b = srcBld(s, src), q = b && SENSOR[b.def];
  return q ? { ...row, ops: q.senses === 'foe' ? ['below'] : row.ops, unit: q.senses === 'foe' ? 'tiles' : q.unit, min: q.min, max: q.max, step: q.step, def: q.def, band: q.band, senses: q.senses } : row;
}
const tileOf = (e) => (e.z | 0) * PLANE + Math.min(H - 1, Math.max(0, Math.floor(e.y / 32))) * W + Math.min(W - 1, Math.max(0, Math.floor(e.x / 32)));
/** How many of ours stand in room id: people, guests and tame animals (those a harmful mist must not meet). */
function oursIn(s, id) {
  const a = s.rt.room; let n = 0;
  for (const c of s.col) if (c && !(c.hp && c.hp.dead) && a[tileOf(c)] === id) n++;
  for (const v of (Array.isArray(s.colony.visitors) ? s.colony.visitors : NONE)) if (v && a[v.at] === id) n++;
  for (const q of s.anim) if (q && q.tame && a[tileOf(q)] === id) n++;
  return n;
}
const upFoe = (f) => !!f && !!f.hp && f.hp.hp > 0 && !(f.st && f.st.down);
function foesIn(s, id) { const a = s.rt.room; let n = 0; for (const f of s.foes) if (upFoe(f) && a[tileOf(f)] === id) n++; return n; }
/** Raiders are on the hold's land (a raid still on its way is not known here: only what has come). */
const raidHere = (s) => s.raids.some((r) => r && (r.stage === 'active' || r.stage === 'retreat'));
const READ = {
  gauge(s, src) {
    const b = srcBld(s, src); if (!done(b)) return null;
    const v = M.sensorState(s, b).value;
    return v === null && SENSOR[b.def].senses === 'foe' ? FAR_FOE : v;
  },
  temp(s, src) { const id = srcRoom(s, src), t = id ? roomTempOf(s, id) : null; return t === null ? null : Math.floor(t); },
  air(s, src) { const id = srcRoom(s, src); if (!id) return null; const a = oldAirRoom(s, id); return Math.floor((Math.max(a.smoke, a.damp, a.foul, a.gas) * 100) / 255); },
  ours(s, src) { const id = srcRoom(s, src); return id ? oursIn(s, id) : null; },
  foes(s, src) { const id = srcRoom(s, src); return id ? foesIn(s, id) : null; },
  tank(s, src) { const b = srcBld(s, src), t = done(b) ? netAt(s, voxOf(b)) : null; return t && t.capacity > 0 ? Math.floor((t.amount * 100) / t.capacity) : null; },
  store(s, src) { const b = srcBld(s, src), c = done(b) ? ask('current', 'storedIn', null, s, b) : null; return c && c.cap > 0 ? Math.floor((c.stored * 100) / c.cap) : null; },
  stock: (s, src) => (s.rt.stock && s.rt.stock[argOf(src)]) | 0,
  hour: (s) => hourOf(s.tick),
  night: (s) => (phaseOf(s.tick) === 'night' ? 1 : 0),
  season: (s) => seasonOf(s.tick),
  alert: (s) => (s.colony.mil && s.colony.mil.alert && s.colony.mil.alert !== 'peace' ? 1 : 0),
  raid: (s) => (raidHere(s) ? 1 : 0),
};
/** What a source reads now, or null when there is nothing to read. */
export function readSource(s, src) { const f = READ[kindOf(src)]; return f ? f(s, src) : null; }
/** Is condition c true at reading v, before its `not`? was: it was (the dead band holds it). */
function metAt(s, c, v, was) {
  const k = kindOf(c.src), row = rowOf(s, c.src), at = c.v | 0;
  if (c.op === 'is') return k === 'season' ? v === at : v > 0;
  if (k === 'hour') return c.op === 'above' ? v >= at : v < at;
  const band = k === 'stock' ? Math.max(1, Math.floor(at / 10)) : row.band | 0;
  if (row.senses === 'foe') return v <= at || (was && v <= at + band);
  if (c.op === 'above') return v > at || (was && v > at - band);
  return v < at || (was && v < at + band);
}

// ---- what a rule may work -------------------------------------------------------------------------------------------------
const hasMotor = (s, b) => !!ask('current', 'hasMotor', false, s, b);
const isFloodgate = (b) => hasFlag(structDef(b.def), 'floodgate');
const isBridge = (b) => hasFlag(structDef(b.def), 'liftbridge');
const isAnyPump = (b) => hasFlag(structDef(b.def), 'pump');
const isClimate = (b) => b.def === 'heater' || b.def === 'chiller';
const isSprayer = (b) => b.def === 'sprayer';
/** The family a machine's words and acts come from, or null when a desk cannot work it. */
function famOf(s, b) {
  if (!done(b) || isDesk(b)) return null;
  if (isSprayer(b)) return 'sprayer';
  if (M.isBell(b)) return 'bell';
  if (M.isElectric(b)) return 'electric';
  if (M.isLamp(b)) return 'lamp';
  if (isPipeRunner(b) && b.def !== 'steamengine') return 'valve';   // valve, grille, radiator: open or shut
  if (isFloodgate(b)) return 'sluice';
  if (isBridge(b)) return 'bridge';
  if (isAnyPump(b) || M.isRunner(b)) return 'machine';
  if (M.isGate(b)) return 'gate';
  return POWER[b.def] && POWER[b.def].use > 0 && hasMotor(s, b) ? 'machine' : null;
}
const ACTS_OF = Object.freeze({ gate: ['lock', 'open', 'close'], sluice: ['open', 'close'], bridge: ['lock', 'open'], machine: ['run', 'stop'], electric: ['run', 'stop'], valve: ['run', 'stop'], lamp: ['run', 'stop'], sprayer: ['spray'], bell: ['ring'] });
const CROWD_FAM = Object.freeze({ gates: 'gate', lamps: 'lamp', works: 'electric' });
const CROWD_ACTS = Object.freeze({ gates: ['lock', 'open', 'close'], lamps: ['run', 'stop'], works: ['run', 'stop'] });
/** Is b one of crowd `who`: a gate or bridge a lever can bar; a lamp under the open sky; a machine that runs by a motor (never a pump)? */
function inCrowd(s, who, b) {
  if (!done(b)) return false;
  if (who === 'gates') return M.isLockable(b) && M.isGate(b) && !isAnyPump(b) && !isFloodgate(b);
  if (who === 'lamps') return M.isLamp(b) && !M.isElectric(b) && skyOpen(s, voxOf(b));
  return !isAnyPump(b) && !!POWER[b.def] && POWER[b.def].use > 0 && hasMotor(s, b);
}
const crowdOf = (s, desk, who, skip = -1) => s.bld.filter((b) => b && b.id !== skip && inCrowd(s, who, b) && inReach(s, desk, b));
/** The act ids for a target, by its kind now. */
function actIds(s, dst) {
  if (dst === 'me') return ['tell'];
  if (CROWDS[dst]) return CROWD_ACTS[dst];
  const b = bldById(s, dst), f = b && famOf(s, b);
  return f ? (isClimate(b) ? [...ACTS_OF[f], 'set'] : ACTS_OF[f]) : NONE;
}
/** The numbers a heater or chiller takes (climate.js says; else what the rows allow). */
function aimRange(s, b) {
  const r = ask('climate', 'aimRange', null, s, b);
  if (r) return { min: r.min, max: r.max, step: r.step || 1, def: r.def, unit: 'degrees' };
  return b.def === 'chiller' ? { min: -10, max: 20, step: 1, def: 2, unit: 'degrees' } : { min: 5, max: 30, step: 1, def: 18, unit: 'degrees' };
}
const familyOf = (s, dst) => (dst === 'me' ? 'me' : CROWDS[dst] ? CROWD_FAM[dst] : famOf(s, bldById(s, dst)));
const wordsOf = (s, dst, act) => { const f = act === 'set' ? 'climate' : familyOf(s, dst), w = f && WORDS.do[f]; return (w && w[act]) || null; };
export function actsFor(s, dst) {
  return actIds(s, dst).map((act) => {
    const w = wordsOf(s, dst, act), o = { act, words: act === 'set' ? 'set to' : w ? w[0] : act };
    if (act === 'set') o.v = aimRange(s, bldById(s, dst));
    return o;
  });
}

// ---- does a rule fit the hold as it is ------------------------------------------------------------------------------------
/** Why rule q can do nothing at desk b now: [why, args, fix] or null. skip: a building that is going away. */
function unfit(s, b, q, skip = -1) {
  for (const c of q.when) {
    const k = kindOf(c.src), row = SOURCES[k];
    if (row.of === 'bld') {
      const o = srcBld(s, c.src);
      if (!o || o.id === skip) return ['goneSrc', {}, 'src'];
      if (!inReach(s, b, o)) return ['far', { name: nameOf(o) }, 'wire'];
    } else if (row.of === 'room' && !srcRoom(s, c.src)) return ['noRoom', {}, 'src'];
    if (READ[k](s, c.src) === null) return ['noRead', { name: nameOf(srcBld(s, c.src)) }, null];
  }
  const d = q.then.dst;
  if (d === 'me' || CROWDS[d]) return null;
  const t = d >= 0 && d !== skip ? bldById(s, d) : null;
  if (!t) return ['goneDst', {}, 'dst'];
  if (!actIds(s, d).includes(q.then.act)) return POWER[t.def] ? ['noMotor', { name: nameOf(t) }, 'motor'] : ['goneDst', {}, 'dst'];
  return inReach(s, b, t) ? null : ['far', { name: nameOf(t) }, 'wire'];
}

// ---- who has a machine ----------------------------------------------------------------------------------------------------
/** The acts that do the opposite while their rule is not true; the rest put things back as they were. */
const drives = (b, act) => act === 'run' || act === 'open' || (act === 'close' && isFloodgate(b));
/** The mode act asks of machine b (GATE numbers), true or not. */
const modeOf = (b, act, on) => M.modeFor(b, act, on);
/** Two rules that say opposite things of b: between them it stays as it is. */
const paired = (b, list) => {
  const has = (a) => list.some((q) => q.act === a);
  return (has('run') && has('stop')) || (!isBridge(b) && has('open') && has('close'));
};
/** Every rule at work, by what it works: Map of key -> [{ q, desk, act, on, v }], the first in charge. key: bId * 2, + 1 for its number. */
function ledger(s, skip = -1) {
  const out = new Map(), r = rec(s);
  if (!r) return out;
  const add = (key, x) => { const l = out.get(key); if (l) l.push(x); else out.set(key, [x]); };
  for (const [deskId, rules] of r.d) {
    const b = bldById(s, deskId);
    if (!b || b.id === skip) continue;
    for (const q of rules) {
      const act = q.then.act, dst = q.then.dst;
      if (!q.on || dst === 'me' || dst === -1 || act === 'spray' || act === 'ring' || act === 'tell') continue;
      const e = stOf(r, q.id);
      if (!e[6]) continue;
      const x = { q, desk: deskId, act, on: !!e[1], v: q.then.v | 0 };
      if (CROWDS[dst]) { for (const t of crowdOf(s, b, dst, skip)) if (!(isBridge(t) && act === 'close')) add(t.id * 2, x); }
      else if (dst !== skip) add(dst * 2 + (act === 'set' ? 1 : 0), x);
    }
  }
  return out;
}
const KEEP = Object.freeze({ keep: true });
/** What the rules on machine b want of it: { x, on, val }, KEEP (leave it as it is) or null (let it go). */
function decide(b, list, num) {
  for (const x of list) if (x.on) return { x, on: 1, val: num ? x.v : modeOf(b, x.act, true) };
  if (num) return null;
  if (paired(b, list)) return KEEP;
  const x = list.find((q) => drives(b, q.act));
  return x ? { x, on: 0, val: modeOf(b, x.act, false) } : null;
}
/** The mode b is in, or is waiting to go to. */
const wantNow = (s, b) => { const e = getKey(worldRec(s).mech, b.id); return e ? (e.length === 3 ? e[2] : e[1]) | 0 : 0; };
const nowOf = (s, b, num) => (num ? ask('climate', 'aimOf', 0, s, b) | 0 : wantNow(s, b));
function put(s, b, num, val) {
  if (nowOf(s, b, num) === val) return;
  if (num) ask('climate', 'setAim', null, s, b, val); else M.setGate(s, b, val);
}
// ---- a gate barred against danger, and our own people ---------------------------------------------------------------------
const gateOf = (r, id) => (r.g ? getKey(r.g, id) : null);
const letGo = (r, id) => { if (r.g) { dropKey(r.g, id); if (!r.g.length) delete r.g; } };
/** Who walks in through gate b now: the first tile of their way past it is nearer the hold's centre than the last before it. */
function comingIn(s, b) {
  const [hx, hy] = holdCentre(s), z = (b.z | 0) * PLANE, [w, h] = sizeOf(structDef(b.def), b.rot | 0), out = [];
  const inIt = (i) => { const c = i - z, x = c % W, y = (c / W) | 0; return c >= 0 && c < PLANE && x >= b.x && x < b.x + w && y >= b.y && y < b.y + h; };
  const away = (i) => { const c = i % PLANE; return Math.max(Math.abs((c % W) - hx), Math.abs(((c / W) | 0) - hy)); };
  for (const c of s.col) {
    const p = c && !(c.hp && c.hp.dead) ? c.path : null;
    if (!p || p.i < 0) continue;
    for (let k = p.i; k < p.tiles.length; k++) if (inIt(p.tiles[k])) {
      let e = k; while (e < p.tiles.length - 1 && inIt(p.tiles[e])) e++;
      if (away(p.tiles[e]) < away(k > p.i ? p.tiles[k - 1] : voxOfCol(c))) out.push(c.id);
      break;
    }
  }
  return out;
}
const voxOfCol = (c) => (c.z | 0) * PLANE + Math.floor(c.y / 32) * W + Math.floor(c.x / 32);
/** May the rule bar gate b now? It waits a little for people on their way in, and while the player has it open for them. */
function mayBar(s, r, b) {
  const e = gateOf(r, b.id);
  if (e && e[1] === 'let') { if (s.tick - e[2] < CTL.letIn * TICKS_PER_MIN) return false; e[1] = 'in'; e[2] = s.tick; }
  if (!e || e[1] !== 'shut') {
    const who = comingIn(s, b), from = e ? e[2] : s.tick;
    if (who.length && s.tick - from < CTL.comeIn * TICKS_PER_MIN) { putKey(r.g || (r.g = []), [b.id, 'in', from, who]); return false; }
    putKey(r.g || (r.g = []), [b.id, 'shut', s.tick, []]);
  }
  return true;
}
const whoWords = (s, ids) => {
  const l = ids.map((id) => colName(s, id)), few = l.length > 3 ? [...l.slice(0, 2), fill(WORDS.letter.more, { n: l.length - 2 })] : l;
  return few.length > 1 ? few.slice(0, -1).join(', ') + WORDS.letter.and + few[few.length - 1] : few[0] || '';
};
const colName = (s, id) => { const c = s.col.find((o) => o && o.id === id); return c ? String(c.name).split(' ')[0] : ''; };
/** After the gates are barred: one letter that names who is still outside (soldiers the player sent out are not asked for). */
function lookOut(s, r) {
  const fresh = r.g.filter((e) => e[1] === 'shut' && s.tick - e[2] >= CTL.every && s.tick - e[2] < CTL.lookOut * TICKS_PER_MIN && !e[3].length);
  if (!fresh.length) return;
  const cut = M.shutIn(s).filter(([b]) => fresh.some((e) => e[0] === b.id));
  let best = null;
  for (const [b, , ids] of cut) {
    const who = ids.filter((id) => { const c = s.col.find((o) => o && o.id === id); return c && !c.drafted; });
    if (!who.length) continue;
    const far1 = Math.min(...who.map((id) => { const c = s.col.find((o) => o && o.id === id); return Math.max(Math.abs((c.x >> 5) - b.x), Math.abs((c.y >> 5) - b.y)) + 4 * Math.abs((c.z | 0) - (b.z | 0)); }));
    if (!best || far1 < best.far1) best = { b, who, far1 };
  }
  if (!best) return;
  const { b, who } = best;
  for (const [o] of cut) { gateOf(r, o.id)[3] = who; M.shutTold(s, o); }
  sendLetter(s, 'choice', { inc: 'deskshut', title: WORDS.letter.out, text: fill(who.length === 1 ? WORDS.letter.outOne : WORDS.letter.outMany, { who: whoWords(s, who), gate: thing(s, b, true) }),
    choices: [WORDS.letter.open, WORDS.letter.leave], deflt: 1, hours: 2, data: { k: 'deskshut', bld: b.id, x: b.x, y: b.y, z: b.z | 0 } });
}
/** The letter's answer: the gate stands open for them, and the rule has it again after that. */
function letThemIn(s, l, choice) {
  const r = rec(s), b = bldById(s, l.data.bld), e = r && b && b.st === 'done' ? gateOf(r, b.id) : null;
  if (choice !== 0 || !e || e[1] !== 'shut') return;
  e[1] = 'let'; e[2] = s.tick;
  dropKey(r.h, b.id * 2);   // the rule takes it up again as if it were new
  M.setGate(s, b, 0);
}
/** The desk's look at them: every CTL.every ticks while a gate is barred, waited for or let open. */
function gatesTick(s, r) {
  if (s.tick % CTL.every !== 0) return;
  if (r.g.some((e) => e[1] !== 'shut')) settle(s);
  lookOut(s, r);
}

/** Let every rule have its say: only what changed since the last time is touched. skip: a building that is going away. */
function settle(s, skip = -1) {
  const r = rec(s); if (!r) return;
  const led = ledger(s, skip), keys = [...led.keys()];
  for (const h of r.h) if (!led.has(h[0])) keys.push(h[0]);
  keys.sort((p, q) => p - q);
  for (const key of keys) {
    const num = key % 2 === 1, b = bldById(s, (key - (num ? 1 : 0)) / 2), h = getKey(r.h, key);
    if (!b || b.id === skip) { dropKey(r.h, key); continue; }
    const list = led.get(key), d = list ? decide(b, list, num) : null;
    if (d === KEEP) continue;
    const now = nowOf(s, b, num);
    if (!d) { if (!num) letGo(r, b.id); if (h) { if (now === h[3]) put(s, b, num, h[4]); dropKey(r.h, key); } continue; }
    if (h && h[1] === d.x.q.id && h[2] === d.on && h[3] === d.val) continue;
    const barred = !num && d.on === 1 && d.val === LOCKED && d.x.act === 'lock' && urgent(s, d.x.q);
    if (barred) { if (!mayBar(s, r, b)) continue; } else if (!num) letGo(r, b.id);
    putKey(r.h, [key, d.x.q.id, d.on, d.val, h && now === h[3] ? h[4] : now]);
    put(s, b, num, d.val);
  }
  if (r.g) for (const e of r.g.slice()) if (!led.has(e[0] * 2)) letGo(r, e[0]);
}
/** The rule that decides machine b now (mechWhy asks), or null. */
export function ruleHolds(s, b) {
  const r = rec(s), h = r && b ? getKey(r.h, b.id * 2) : null;
  if (!h || wantNow(s, b) !== h[3]) return null;
  const f = findRule(s, h[1]);
  return f ? { desk: f[0], rule: f[1][f[2]], on: !!h[2] } : null;
}

// ---- asking ---------------------------------------------------------------------------------------------------------------
/** Ask rule q of desk b. True when it changed its mind, or began or stopped fitting. */
function askRule(s, b, r, q, fresh = false) {
  const e = stOf(r, q.id).slice(), was = e.slice(), bad = unfit(s, b, q);
  e[6] = bad ? 0 : 1;
  let on = 0;
  if (!bad) {
    const m = q.when.map((c, k) => { const v = metAt(s, c, READ[kindOf(c.src)](s, c.src), !!e[4 + k]); e[4 + k] = v ? 1 : 0; return !!c.not !== v; });
    on = (m.length < 2 ? m[0] : q.join === 'or' ? m[0] || m[1] : m[0] && m[1]) ? 1 : 0;
  } else { e[4] = 0; e[5] = 0; }
  if (on !== e[1] && (bad || fresh || e[2] < 0 || s.tick - e[2] >= (q.hold || CTL.hold) * TICKS_PER_MIN)) { e[1] = on; e[2] = s.tick; }
  if (!e.every((v, k) => v === was[k]) || !getKey(r.st, q.id)) putKey(r.st, e);
  const rose = !was[1] && !!e[1];
  if (e[1]) act1(s, b, r, q, e, rose);
  return was[1] !== e[1] || was[6] !== e[6];
}
/** What a rule does by itself, not by holding a machine: a word, a spray, the bell's letter. */
function act1(s, b, r, q, e, rose) {
  const act = q.then.act, due = (n) => e[3] < 0 || s.tick - e[3] >= n;
  const letter = (title, bell) => {
    const id = bell ? q.then.dst : b.id, o = bldById(s, id) || b;
    sendLetter(s, 'minor', { inc: 'desk', title, text: ruleNews(s, q), data: { k: 'desk', bld: id, desk: b.id, rule: q.id, x: o.x, y: o.y, z: o.z | 0 } });
    e[3] = s.tick; putKey(r.st, e);
  };
  if (act === 'tell') { if (rose && due(CTL.tellTicks)) letter(WORDS.letter.tell, false); }
  else if (act === 'ring') { if (rose && !harmful(s, q) && due(CTL.ringTicks)) letter(WORDS.letter.ring, true); }
  else if (act === 'spray' && (rose || due(CTL.sprayMin * TICKS_PER_MIN))) {
    // refused (one of ours is in the mist, nothing loaded, no current): it asks again at its next look
    if (COMMANDS.spray && applyCommand(s, { t: 'spray', id: q.then.dst }).ok) { e[3] = s.tick; putKey(r.st, e); }
    else if (rose && e[3] >= 0) { e[3] = -1; putKey(r.st, e); }
  }
}
/** The tick: each desk at its own beat. */
export function controlSystem(s) {
  const r = rec(s);
  if (!r || !r.d.length) return;
  if (r.g) gatesTick(s, r);
  let turn = s.tick % TICKS_PER_HOUR === 0, bell = false;
  for (const e of r.d) {
    if ((s.tick + e[0]) % CTL.every !== 0) continue;
    const b = bldById(s, e[0]);
    if (!deskAwake(s, b)) continue;
    for (const q of e[1]) if (q.on && askRule(s, b, r, q)) { turn = true; if (q.then.act === 'ring') bell = true; }
  }
  if (turn) settle(s);
  if (bell) M.bellCheck(s);
}

// ---- bells ----------------------------------------------------------------------------------------------------------------
/** A rule that speaks of danger: its bell sends people to shelter. One that asks for the alarm itself does not, or it would never end. */
const danger = (s, c) => { const k = kindOf(c.src); return !c.not && (k === 'raid' || k === 'foes' || (k === 'gauge' && rowOf(s, c.src).senses === 'foe')); };
const harmful = (s, q) => !q.when.some((c) => kindOf(c.src) === 'alert') && q.when.some((c) => danger(s, c));
/** sensors.js asks: does an awake desk ring bell b now? null | { harm }. */
export function deskRings(s, b) {
  const r = rec(s); let out = null;
  if (r) for (const [id, rules] of r.d) for (const q of rules) {
    if (!q.on || q.then.act !== 'ring' || q.then.dst !== b.id || !stOf(r, q.id)[1] || !deskAwake(s, bldById(s, id))) continue;
    out = { harm: !!(out && out.harm) || harmful(s, q) };
  }
  return out;
}

// ---- changing the rules ---------------------------------------------------------------------------------------------------
const no = (k, v = {}) => ({ ok: false, reason: fill(WORDS.refuse[k] || k, v) });
/** A clean copy of a rule from the player, or { ok: false, reason }. */
function cleanRule(s, b, raw, old) {
  const when = [];
  for (let k = 0; k < raw.when.length; k++) {
    const c = raw.when[k], kind = kindOf(c.src), row = rowOf(s, c.src), was = old && old.when.find((o) => o.src === c.src && o.gone);
    if (argOf(c.src) === '-') { if (!was) return no('src'); when.push(copy(was)); continue; }   // still gone: kept as it was
    if ((SOURCES[kind].of || '') === '' ? argOf(c.src) !== '' : argOf(c.src) === '') return no('src');
    if (row.of === 'bld') { const o = srcBld(s, c.src); if (!done(o)) return no('src'); if (!inReach(s, b, o)) return no('far'); }
    if (row.of === 'room') { const i = Number(argOf(c.src)); if (!(i >= 0 && i < s.rt.room.length)) return no('src'); }
    if (row.of === 'item' && !itemDefOf(argOf(c.src))) return no('src');
    if (!row.ops.includes(c.op)) return no('op');
    const isV = c.op === 'is', v = isV ? (row.values ? c.v | 0 : 1) : c.v === undefined || c.v === null ? row.def : c.v;
    if (isV ? row.values && (v < 0 || v >= row.values.length) : v < row.min || v > row.max) return no('v', { a: isV ? 0 : row.min, b: isV ? row.values.length - 1 : row.max });
    when.push({ src: c.src, op: c.op, v, not: !!c.not });
  }
  const t = raw.then, then = { dst: t.dst, act: t.act };
  if (t.dst === -1) { if (!old || old.then.dst !== -1) return no('dst'); then.act = old.then.act; if (old.then.v !== undefined) then.v = old.then.v; then.gone = copy(old.then.gone); }
  else {
    const acts = actIds(s, t.dst);
    if (!acts.length) return no('dst');
    if (!acts.includes(t.act)) return no('act');
    if (typeof t.dst === 'number' && !inReach(s, b, bldById(s, t.dst))) return no('far');
    if (t.act === 'set') { const g = aimRange(s, bldById(s, t.dst)), v = t.v === undefined || t.v === null ? g.def : t.v; if (v < g.min || v > g.max) return no('v', { a: g.min, b: g.max }); then.v = v; }
  }
  return { ok: true, rule: { on: raw.on !== false, when, join: raw.join === 'or' ? 'or' : 'and', then, hold: raw.hold || CTL.hold } };
}
/** A rule that shuts something against danger goes to the top when it is added. */
const urgent = (s, q) => q.then.act === 'lock' && q.when.some((c) => danger(s, c) || (kindOf(c.src) === 'alert' && !c.not));
/** The `rule` command. */
export function setRule(s, deskId, { id = null, rule = null, at = null } = {}) {
  const b = bldById(s, deskId);
  if (!isDesk(b)) return no('desk');
  if (!done(b)) return no('unbuilt');
  const list = deskRules(s, b.id), k = id === null || id === undefined ? -1 : list.findIndex((q) => q.id === id);
  if (id !== null && id !== undefined && k < 0) return no('none');
  if (k < 0 && !rule) return no('none');
  let q = k >= 0 ? list[k] : null;
  if (rule) {
    if (k < 0 && list.length >= CTL.max) return no('full', { n: CTL.max });
    const c = cleanRule(s, b, rule, q);
    if (!c.ok) return c;
    q = c.rule;
  }
  const r = ensure(s), e = getKey(r.d, b.id) || putKey(r.d, [b.id, []]), rules = e[1], move = at !== null && at !== undefined;
  const rid = k >= 0 ? id : r.nx++;
  if (!rule && !move) { rules.splice(k, 1); dropKey(r.st, rid); if (!rules.length) dropKey(r.d, b.id); }
  else {
    if (rule) q = { id: rid, ...q };
    if (k >= 0) rules.splice(k, 1);
    rules.splice(Math.min(rules.length, move ? at : k >= 0 ? k : urgent(s, q) ? 0 : rules.length), 0, q);
    if (rule) {   // it is asked at once, as if it had never been
      const o = getKey(r.st, rid);
      putKey(r.st, [rid, o ? o[1] : 0, o ? o[2] : -1, o ? o[3] : -1, 0, 0, 1]);
      if (!q.on) putKey(r.st, [rid, 0, -1, o ? o[3] : -1, 0, 0, 1]); else if (deskAwake(s, b)) askRule(s, b, r, q, true);
    }
  }
  settle(s);
  M.bellCheck(s);
  return { ok: true, id: rid };
}
export const rulesOf = (s, desk) => deskRules(s, idOf(desk)).map(copy);

// ---- what goes and what comes ----------------------------------------------------------------------------------------------
const LOST_MAX = 4;
function onRemoved(s, b, destroyed) {
  const r = rec(s);
  if (!r || !b || b.st !== 'done') return;
  const mark = [b.def, b.x, b.y, b.z | 0];
  if (isDesk(b)) {
    const e = getKey(r.d, b.id);
    if (e) {
      if (destroyed) { putKey(r.lost, [voxOf(b), e[1]]); if (r.lost.length > LOST_MAX) r.lost.shift(); }
      for (const q of e[1]) dropKey(r.st, q.id);
      dropKey(r.d, b.id);
    }
  }
  const each = (q) => {
    for (const c of q.when) if (SOURCES[kindOf(c.src)].of === 'bld' && argOf(c.src) === String(b.id)) { c.src = kindOf(c.src) + ':-'; c.gone = mark.slice(); }
    if (q.then.dst === b.id) { q.then.dst = -1; q.then.gone = mark.slice(); }
  };
  for (const e of r.d) e[1].forEach(each);
  for (const e of r.lost) e[1].forEach(each);
  dropKey(r.h, b.id * 2); dropKey(r.h, b.id * 2 + 1);
  letGo(r, b.id);
  for (const [id, rules] of r.d) { const o = bldById(s, id); for (const q of rules) { const x = getKey(r.st, q.id); if (x && x[6] && unfit(s, o, q, b.id)) { x[6] = 0; x[1] = 0; x[2] = s.tick; } } }
  settle(s, b.id);
  M.bellCheck(s);
}
function onBuilt(s, b) {
  const r = rec(s);
  if (!r || !b || b.st !== 'done') return;
  const same = (g) => !!g && g[0] === b.def && g[1] === b.x && g[2] === b.y && g[3] === (b.z | 0);
  const each = (q) => {
    for (const c of q.when) if (same(c.gone)) { c.src = `${kindOf(c.src)}:${b.id}`; delete c.gone; }
    if (same(q.then.gone)) { q.then.dst = b.id; delete q.then.gone; }
  };
  for (const e of r.d) e[1].forEach(each);
  for (const e of r.lost) e[1].forEach(each);
  if (isDesk(b)) {
    const e = getKey(r.lost, voxOf(b));
    if (e) { dropKey(r.lost, e[0]); putKey(r.d, [b.id, e[1]]); for (const q of e[1]) putKey(r.st, [q.id, 0, -1, -1, 0, 0, 1]); return; }   // it asks at its next look
  }
  settle(s);
}

// ---- the words ------------------------------------------------------------------------------------------------------------
const NAMES = new WeakMap();   // s -> { rooms, t, by: Map(room id -> { name, more, side, n }) }: which rooms share a name (the screen's reads only)
const roleName = (s, id) => { const i = roomInfo(s, id), r = i && roomRoles().find((q) => q.id === i.role); return (r ? r.name : 'Room').toLowerCase(); };
/** Room `id` among those of its name: more: there are others, side: where it lies, n: 0 alone on that side, else 1, 2 ... from the top level, north to south. */
function roomWhich(s, id, name) {
  let c = NAMES.get(s), e = c && c.by.get(id);
  if (c && c.rooms === s.rt.rooms && Math.abs(s.tick - c.t) <= TICKS_PER_HOUR && e && e.name === name) return e;
  const l = [];
  for (let k = 1; k < s.rt.rooms.length; k++) { const r = s.rt.rooms[k]; if (r) l.push([k, { name: roleName(s, k), more: false, side: sideKey(s, (r.x0 + r.x1) >> 1, (r.y0 + r.y1) >> 1), n: 0 }, r]); }
  l.sort((p, q) => (q[2].z | 0) - (p[2].z | 0) || p[2].y0 - q[2].y0 || p[2].x0 - q[2].x0 || p[0] - q[0]);
  const names = new Map(), sides = new Map();
  for (const [, r] of l) { names.set(r.name, (names.get(r.name) | 0) + 1); const k = r.side + r.name, m = sides.get(k); if (m) m.push(r); else sides.set(k, [r]); }
  for (const m of sides.values()) if (m.length > 1) m.forEach((r, k) => { r.n = k + 1; });
  c = { rooms: s.rt.rooms, t: s.tick, by: new Map(l.map(([k, r]) => { r.more = names.get(r.name) > 1; return [k, r]; })) };
  if (!(e = c.by.get(id)) || e.name !== name) c.by.set(id, (e = { name, more: false, side: 'mid', n: 0 }));
  NAMES.set(s, c);
  return e;
}
/** 'the north chiller 2': its side of the hold and, when that side has more than one, its number. */
const sided = (w, n) => `the ${WORDS.side[w.side]} ${n}${w.n ? ` ${w.n}` : ''}`;
/** 'the chiller', 'the north chiller' when there are more, as the machine cards name them. brief: never look round for more (letters, written inside a tick). */
function thing(s, b, brief = false) {
  const n = nameOf(b), w = brief ? null : whichOf(s, b);
  return w ? sided(w, n) : `the ${n}`;
}
function place(s, i, brief = false) {
  const id = s.rt.room ? s.rt.room[i] | 0 : 0;
  if (!id) return WORDS.outdoors;
  const n = roleName(s, id), w = brief ? null : roomWhich(s, id, n);
  return w && w.more ? sided(w, n) : `the ${n}`;
}
const goneName = (g) => { const d = g && structDef(g[0]); return d ? `the ${d.name.toLowerCase()} that is gone` : WORDS.gone; };
const crowdName = (who) => CROWDS[who];
const nodeAt = (b) => ({ x: b.x, y: b.y, z: b.z | 0, id: b.id });
/** What a number means in the words of its source. */
export function valueWords(s, src, v) {
  const k = kindOf(src), row = SOURCES[k] ? rowOf(s, src) : null, u = row && row.unit;
  if (v === null || v === undefined || !row) return '';
  if (k === 'season') return WORDS.seasons[row.values[v]] || '';
  if (k === 'hour') return `${v}:00`;
  if (k === 'air' || row.senses === 'air') return `${v} of 100`;
  if (u === 'degrees') return `${v} C`;
  if (u === 'percent') return `${v}%`;
  if (u === 'tiles') return v >= FAR_FOE ? WORDS.noFoe : v === 1 ? '1 tile' : `${v} tiles`;
  return String(v);
}
/** Condition c in pieces. first: the condition before it, whose room it need not name again. */
function condParts(s, c, k, first, brief) {
  const kind = kindOf(c.src), row = rowOf(s, c.src), i = Number(argOf(c.src)), b = srcBld(s, c.src), un = c.not ? 'not ' : '';
  const T = (text) => ({ text }), P = (part, text, at) => ({ text, part, k, ...(at ? { at } : {}) });
  const what = b ? P('src', thing(s, b, brief), nodeAt(b)) : row.of === 'room' ? P('src', place(s, i, brief), xyz(i)) : P('src', goneName(c.gone));
  const cmp = (unit) => { const w = WORDS.cmp[unit]; return P('op', un + (c.op === 'above' ? w[0] : w[1])); }, val = () => P('v', valueWords(s, c.src, c.v) || String(c.v));
  switch (kind) {
    case 'gauge':
      if (row.senses === 'foe') return [what, T(' '), P('not', c.not ? 'hears no foe' : 'hears a foe'), T(' within '), val()];
      return [what, T(' '), P('not', c.not ? 'does not read' : 'reads'), T(' '), P('op', WORDS.cmp[row.senses === 'air' ? 'air' : row.unit || 'percent'][c.op === 'above' ? 0 : 1]), T(' '), val()];
    case 'temp': return [what, T(' is '), cmp('degrees'), T(' '), val()];
    case 'air': return [T('the air in '), what, T(' is '), cmp('air'), T(' '), val()];
    case 'tank': case 'store': return [what, T(' is '), cmp('full'), T(' '), val(), T(' full')];
    case 'stock': { const d = itemDefOf(argOf(c.src)); return [T('the stock of '), P('src', d ? d.name.toLowerCase() : argOf(c.src)), T(' is '), cmp('count'), T(' '), val()]; }
    case 'ours': case 'foes': {
      const who = P('not', kind === 'ours' ? (c.not ? 'none of ours' : 'one of ours') : c.not ? 'no foe' : 'a foe');
      const same = first && SOURCES[kindOf(first.src)].of === 'room' && srcRoom(s, first.src) && srcRoom(s, first.src) === srcRoom(s, c.src);
      return same ? [who, T(' is '), P('src', 'there', xyz(i))] : [who, T(' is in '), what];
    }
    case 'hour': return [T('it is '), cmp('hour'), T(' '), val()];
    case 'night': return [T('it is '), P('not', c.not ? 'day' : 'night')];
    case 'season': return [T('it is '), ...(c.not ? [P('not', 'not'), T(' ')] : []), val()];
    case 'alert': return [P('not', c.not ? 'no alarm is raised' : 'the alarm is raised')];
    default: return [P('not', c.not ? 'no raiders are here' : 'raiders are here')];
  }
}
function whenParts(s, q, brief) {
  const out = condParts(s, q.when[0], 0, null, brief);
  if (q.when[1]) out.push({ text: ' ' }, { text: q.join === 'or' ? 'or' : 'and', part: 'join' }, { text: ' ' }, ...condParts(s, q.when[1], 1, q.when[0], brief));
  return out;
}
/** What the rule works, in words: 'the chiller', 'every gate'. */
function dstName(s, q, brief) {
  const d = q.then.dst, b = typeof d === 'number' && d >= 0 ? bldById(s, d) : null;
  return CROWDS[d] ? crowdName(d) : b ? thing(s, b, brief) : goneName(q.then.gone);
}
export function ruleParts(s, rule) {
  const out = [{ text: 'When ' }, ...whenParts(s, rule, false), { text: ', ' }], t = rule.then, b = typeof t.dst === 'number' && t.dst >= 0 ? bldById(s, t.dst) : null;
  const w = wordsOf(s, t.dst, t.act), fam = b || CROWDS[t.dst] || t.dst === 'me' ? null : (t.gone && Object.keys(WORDS.do).find((f) => WORDS.do[f][t.act] && f !== 'gate')) || null;
  out.push({ text: w ? w[0] : fam ? WORDS.do[fam][t.act][0] : t.act, part: 'act' });
  if (t.dst !== 'me') out.push({ text: ' ' }, { text: dstName(s, rule), part: 'dst', ...(b ? { at: nodeAt(b) } : {}) });
  if (t.act === 'set') out.push({ text: ' to ' }, { text: `${t.v} C`, part: 'set' });
  out.push({ text: '.' });
  return out;
}
export const ruleWords = (s, rule) => ruleParts(s, rule).map((p) => p.text).join('');
/** The letter a rule writes: what has come true, and what it reads. */
function ruleNews(s, q) {
  const t = whenParts(s, q, true).map((p) => p.text).join(''), v = q.when.map((c) => (c.op === 'is' || kindOf(c.src) === 'hour' ? '' : valueWords(s, c.src, readSource(s, c.src)))).filter(Boolean);
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}.${v.length ? ` ${fill(WORDS.letter.now, { v: v.join(', ') })}` : ''}`;
}
/** The rules (this one too) that hold the same machine as `rule`, as decide() reads them. */
const rivals = (s, key) => ledger(s).get(key) || NONE;
export function ruleElse(s, rule) {
  const t = rule.then, w = wordsOf(s, t.dst, t.act);
  if (!w || !w[1] || t.act === 'spray' || t.act === 'ring') return '';
  const b = typeof t.dst === 'number' ? bldById(s, t.dst) : null;
  if (b && t.act !== 'set') { const l = rivals(s, b.id * 2); if (paired(b, l.some((x) => x.q.id === rule.id) ? l : [...l, { act: t.act }])) return fill(WORDS.otherwise, { t: WORDS.stays }); }
  return fill(WORDS.otherwise, { t: `${dstName(s, rule)} ${w[1]}` });
}

// ---- how a rule stands ----------------------------------------------------------------------------------------------------
const reason = (k, args = {}, fix = null) => ({ key: `ctl.why.${k}`, args, fix, text: fill(WORDS.why[k], args) });
/** A rule of the desk (by its id), or a draft with the desk it is written for. */
export function ruleState(s, rule, desk = null) {
  const r = rec(s), f = rule && rule.id ? findRule(s, rule.id) : null, b = f ? bldById(s, f[0]) : bldOf(s, desk), e = f ? stOf(r, rule.id) : [0, 0, -1, -1, 0, 0, 1];
  const q = f ? f[1][f[2]] : rule, bad = b ? unfit(s, b, q) : null;
  const values = q.when.map((c) => (bad && /^(gone|noRoom)/.test(bad[0]) && srcGone(s, c) ? null : readSource(s, c.src)));
  const yes = q.when.map((c, k) => values[k] !== null && !!c.not !== metAt(s, c, values[k], !!e[4 + k]));
  const met = !bad && (q.when.length < 2 ? yes[0] : q.join === 'or' ? yes[0] || yes[1] : yes[0] && yes[1]);
  const on = !!(f && q.on && e[1] && e[6]);
  // held: on only because a rule lets go a little past its mark (the dead band), so a machine does not flicker
  const held = on && !!met && q.when.some((c, k) => yes[k] && !c.not && !metAt(s, c, values[k], false));
  return { on, met, held, why: b ? whyNot(s, b, q, e, on, met, bad, !!f) : reason('unbuilt'), value: values[0], values, since: f ? e[2] : -1 };
}
const srcGone = (s, c) => { const of = SOURCES[kindOf(c.src)].of; return of === 'bld' ? !srcBld(s, c.src) : of === 'room' ? !srcRoom(s, c.src) : false; };
function whyNot(s, b, q, e, on, met, bad, kept) {
  if (!done(b)) return reason('unbuilt');
  if (q.on === false) return reason('off', {}, 'on');
  if (kept && !deskAwake(s, b)) return reason('asleep', {}, 'wire');
  if (bad) return reason(...bad);
  if (!kept) return null;
  const t = q.then, d = t.dst, num = t.act === 'set', o = typeof d === 'number' ? bldById(s, d) : null;
  if (CROWDS[d] && !crowdOf(s, b, d).length) return reason('none', {}, null);
  if (on && (o || CROWDS[d]) && !['ring', 'spray'].includes(t.act)) {
    const led = ledger(s);
    for (const m of o ? [o] : crowdOf(s, b, d)) {
      const key = m.id * 2 + (num ? 1 : 0), dec = decide(m, led.get(key) || NONE, num);
      if (dec && dec.x && dec.x.q.id !== q.id && dec.val !== (num ? t.v : modeOf(m, t.act, true))) return reason('beaten', { name: nameOf(m), rule: ruleWords(s, dec.x.q) }, 'up');
      const w = num ? null : getKey(worldRec(s).mech, m.id), h = getKey(rec(s).h, key), g = num ? null : gateOf(rec(s), m.id);
      if (g && g[1] !== 'shut') return reason(g[1] === 'in' ? 'coming' : 'letIn', { name: nameOf(m), who: whoWords(s, g[3]) });
      if (w && w.length === 3) return reason('waits', { name: nameOf(m) });
      if (o && h && h[1] === q.id && nowOf(s, m, num) !== h[3]) return reason('hand', { name: nameOf(m) });
    }
    // a heater that is itself set lower than the rule asks stops before the rule does
    const c = o && t.act === 'run' && isClimate(o) && q.when.length === 1 && kindOf(q.when[0].src) === 'temp' && !q.when[0].not ? q.when[0] : null, a = c ? ask('climate', 'aimOf', null, s, o) : null;
    if (a !== null && (o.def === 'heater' ? c.op === 'below' && a < c.v : c.op === 'above' && a > c.v)) return reason('aim', { name: nameOf(o), n: a }, 'aim');
  }
  if (on && t.act === 'lock') { const cut = M.shutIn(s).find(([m]) => m.id === d || (CROWDS[d] && inCrowd(s, d, m) && inReach(s, b, m))); if (cut) return reason(cut[1] === 1 ? 'cutOne' : 'cutMany', { name: nameOf(cut[0]), n: cut[1] }, null); }
  if (on && t.act === 'spray') { const w = ask('chem', 'sprayState', null, s, o), y = w && w.why; if (y) return reason('spray', { why: typeof y === 'string' ? y : y.text || '' }, (y && y.fix) || 'load'); }
  return met !== on ? reason('holding') : null;
}

// ---- the lists the screen picks from --------------------------------------------------------------------------------------
/** 'here', '12 tiles north', '5 tiles east, 2 levels down' from the desk. */
function whereFrom(s, desk, p) {
  const dx = p.x - desk.x, dy = p.y - desk.y, n = Math.max(Math.abs(dx), Math.abs(dy)), dz = (p.z | 0) - (desk.z | 0), out = [];
  if (n > 1) { const v = Math.abs(dy) * 5 > Math.abs(dx) * 2 ? (dy < 0 ? 'n' : 's') : '', h = Math.abs(dx) * 5 > Math.abs(dy) * 2 ? (dx > 0 ? 'e' : 'w') : ''; out.push(fill(WORDS.tiles, { n, d: WORDS.side[v + h] })); }
  if (dz) out.push(fill(Math.abs(dz) === 1 ? WORDS.level : WORDS.levels, { n: Math.abs(dz), d: dz > 0 ? WORDS.up : WORDS.down }));
  return out.join(', ') || WORDS.here;
}
const far = (desk, p) => Math.max(Math.abs(p.x - desk.x), Math.abs(p.y - desk.y)) + 4 * Math.abs((p.z | 0) - (desk.z | 0));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** The voxel a room is known by: the free tile nearest its middle (a rule keeps this one). */
export function roomMark(s, id) {
  const r = roomById(s, id); if (!r) return -1;
  const b0 = (r.z | 0) * PLANE, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  let at = r.first, best = Infinity;
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    const i = b0 + y * W + x; if (s.rt.room[i] !== id) continue;
    const d = (Math.abs(x - cx) + Math.abs(y - cy)) * 2 + (s.rt.occ[i] >= 0 ? 1 : 0);
    if (d < best) { best = d; at = i; }
  }
  return at;
}
/** The rooms a desk can ask about, nearest first: [[room id, its voxel]]. A voxel its rules already use is kept. */
function roomsNear(s, desk) {
  const used = new Map(), out = [], seen = new Set();
  for (const q of deskRules(s, desk.id)) for (const c of q.when) if (SOURCES[kindOf(c.src)].of === 'room') { const id = srcRoom(s, c.src); if (id && !used.has(id)) used.set(id, Number(argOf(c.src))); }
  const take = (id) => { if (id && !seen.has(id) && roomById(s, id)) { seen.add(id); out.push([id, used.get(id) ?? roomMark(s, id)]); } };
  for (let id = 1; id < s.rt.rooms.length; id++) {
    const r = s.rt.rooms[id];
    if (r && Math.max(r.x0 - desk.x, desk.x - r.x1, r.y0 - desk.y, desk.y - r.y1) <= CTL.reach) take(id);
  }
  const c = ask('current', 'circuitOf', null, s, desk);
  if (c) for (const id of c.parts || NONE) { const b = bldById(s, id); if (b) take(roomBy(s, b)); }
  return out.sort((p, q) => far(desk, xyz(p[1])) - far(desk, xyz(q[1])) || p[0] - q[0]);
}
/** The room machine b serves: the one it stands in, else one beside it (a machine in a wall). */
function roomBy(s, b) {
  const a = s.rt.room, i = voxOf(b), sd = b.def === 'chiller' ? ask('climate', 'sidesOf', null, s, b) : null;
  if (sd && sd.front >= 0 && a[sd.front]) return a[sd.front];   // a chiller stands in a wall and cools the side it faces
  if (a[i]) return a[i];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const x = b.x + dx, y = b.y + dy; if (x >= 0 && y >= 0 && x < W && y < H && a[i + dy * W + dx]) return a[i + dy * W + dx]; }
  return 0;
}
const nearest = (desk, list) => list.sort((p, q) => far(desk, p) - far(desk, q) || p.id - q.id);
function srcRow(s, desk, src, name, at) {
  const kind = kindOf(src), row = rowOf(s, src);
  return { src, kind, group: row.group, name: cap(name), what: WORDS.what[kind === 'gauge' ? 'gauge_' + row.senses : kind], where: at ? whereFrom(s, desk, at) : '', ops: row.ops.slice(), unit: row.unit || null,
    min: row.min ?? 0, max: row.max ?? (row.values ? row.values.length - 1 : 1), step: row.step || 1, def: row.def ?? (row.values ? 0 : 1), values: row.values ? row.values.map((v) => WORDS.seasons[v]) : null, now: readSource(s, src), at: at || null };
}
export function sourcesFor(s, desk) {
  const d = bldOf(s, desk), out = [];
  if (!isDesk(d)) return out;
  for (const b of nearest(d, s.bld.filter((o) => done(o) && (M.isSensor(o) || isTank(o) || isStore(o)) && inReach(s, d, o)))) out.push(srcRow(s, d, `${M.isSensor(b) ? 'gauge' : isTank(b) ? 'tank' : 'store'}:${b.id}`, thing(s, b), nodeAt(b)));
  for (const [, i] of roomsNear(s, d)) for (const k of ['temp', 'air', 'foes', 'ours']) out.push(srcRow(s, d, `${k}:${i}`, place(s, i), xyz(i)));
  for (const k of ['night', 'hour', 'season', 'raid', 'alert']) out.push(srcRow(s, d, k, WORDS.what[k], null));
  const used = deskRules(s, d.id).flatMap((q) => q.when.map((c) => c.src)).filter((x) => kindOf(x) === 'stock').map(argOf);
  const items = Object.keys(s.rt.stock || {}).filter((k) => s.rt.stock[k] > 0 && itemDefOf(k)).map((k) => [itemDefOf(k).name, k]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : p[1] < q[1] ? -1 : 1)).map((x) => x[1]);
  for (const k of [...new Set([...used, ...items])].slice(0, CTL.stockItems)) out.push(srcRow(s, d, `stock:${k}`, itemDefOf(k) ? itemDefOf(k).name : k, null));
  return out;
}
export function targetsFor(s, desk) {
  const d = bldOf(s, desk), out = [];
  if (!isDesk(d)) return out;
  const row = (dst, name, at) => out.push({ dst, name: cap(name), group: CROWDS[dst] ? 'all' : dst === 'me' ? 'me' : familyOf(s, dst), where: at ? whereFrom(s, d, at) : '', acts: actIds(s, dst).slice(), at: at || null });
  for (const who of Object.keys(CROWDS)) if (crowdOf(s, d, who).length) row(who, crowdName(who), null);
  for (const b of nearest(d, s.bld.filter((o) => o && famOf(s, o) && inReach(s, d, o)))) row(b.id, thing(s, b), nodeAt(b));
  row('me', WORDS.what.me, null);
  return out;
}

// ---- the ready-made rules -------------------------------------------------------------------------------------------------
const FIT = {
  keeproom(s, d, all) {
    for (const b of all((o) => isClimate(o) || o.def === 'radiator')) {
      const id = roomBy(s, b); if (!id) continue;
      const cold = b.def === 'chiller', v = isClimate(b) ? ask('climate', 'aimOf', null, s, b) ?? aimRange(s, b).def : SOURCES.temp.def;
      return { when: [{ src: `temp:${roomMark(s, id)}`, op: cold ? 'above' : 'below', v, not: false }], then: { dst: b.id, act: 'run' } };
    }
    return null;
  },
  fulltank(s, d, all) {
    for (const t of all((o) => isTank(o))) {
      const n = netAt(s, voxOf(t)); if (n && n.holds && n.holds !== 'water') continue;
      const src = n ? n.sources.map((id) => bldById(s, id)).filter((b) => done(b) && isAnyPump(b) && inReach(s, d, b)) : NONE;
      const b = src[0] || all((o) => isPump(o))[0] || all((o) => isValve(o))[0];
      if (b) return { when: [{ src: `tank:${t.id}`, op: 'below', v: SOURCES.tank.def, not: false }], then: { dst: b.id, act: 'run' } };
    }
    return null;
  },
  clearsmoke(s, d, all) {
    for (const b of all((o) => M.isFan(o))) { const id = roomBy(s, b); if (id) return { when: [{ src: `air:${roomMark(s, id)}`, op: 'above', v: SOURCES.air.def, not: false }], then: { dst: b.id, act: 'run' } }; }
    return null;
  },
  raidgates(s, d) { return crowdOf(s, d, 'gates').length ? { when: [{ src: 'raid', op: 'is', v: 1, not: false }], then: { dst: 'gates', act: 'lock' } } : null; },
  gascorridor(s, d, all) {
    for (const b of all(isSprayer)) { const id = roomBy(s, b), i = id ? roomMark(s, id) : -1; if (id) return { when: [{ src: `foes:${i}`, op: 'is', v: 1, not: false }, { src: `ours:${i}`, op: 'is', v: 1, not: true }], then: { dst: b.id, act: 'spray' } }; }
    return null;
  },
  flood(s, d, all) {
    const g = all((o) => o.def === 'watergauge');
    let best = null;
    for (const p of all((o) => isAnyPump(o))) for (const o of g) { const n = far(p, o); if (n <= CTL.reach && (!best || n < best[0])) best = [n, o, p]; }
    return best ? { when: [{ src: `gauge:${best[1].id}`, op: 'above', v: 1, not: false }], then: { dst: best[2].id, act: 'run' } } : null;
  },
  nightlamps(s, d) { return crowdOf(s, d, 'lamps').length ? { when: [{ src: 'night', op: 'is', v: 1, not: false }], then: { dst: 'lamps', act: 'run' } } : null; },
  savetowers(s, d, all) {
    const a = all(isStore)[0];
    return a && all((o) => o.def === 'arctower').length && crowdOf(s, d, 'works').length ? { when: [{ src: `store:${a.id}`, op: 'below', v: SOURCES.store.def, not: false }], then: { dst: 'works', act: 'stop' } } : null;
  },
};
/** Fill ready-made rule `preset` (its id or row) with the machines this desk reaches. */
export function presetFit(s, desk, preset) {
  const d = bldOf(s, desk), p = PRESETS.find((x) => x.id === (preset && typeof preset === 'object' ? preset.id : preset));
  if (!p || !isDesk(d)) return { ok: false, why: WORDS.refuse.desk, rule: null };
  const reach = s.bld.filter((o) => done(o) && inReach(s, d, o)), all = (fn) => nearest(d, reach.filter(fn));
  const q = FIT[p.id](s, d, all);
  return q ? { ok: true, why: null, rule: { on: true, join: 'and', hold: CTL.hold, ...q } } : { ok: false, why: p.need, rule: null };
}

// ---- install --------------------------------------------------------------------------------------------------------------
/** mechWhy: why machine b stands still, when it is a desk's doing. */
function whyHeld(s, b) {
  const h = ruleHolds(s, b);
  return h ? { key: 'ctl.why.held', args: { desk: h.desk, rule: h.rule.id }, fix: 'desk', text: fill(WORDS.held, { rule: ruleWords(s, h.rule) }) } : null;
}
export function installControl() {
  M.bindDeskHooks({ ring: deskRings, held: whyHeld, spray: (s, b) => !!COMMANDS.spray && applyCommand(s, { t: 'spray', id: b.id }).ok === true });
  if (!tickSystems().some((x) => x.slot === 'mechanisms' && x.name === 'control')) registerSystem('mechanisms', 'control', controlSystem, 13);
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  onChoice('deskshut', letThemIn);
  if (COMMANDS.rule) registerApplier('rule', (s, c) => setRule(s, c.desk, c));
}
export { ruleShape };
