// Chemistry for machines: canisters and the sprayer (v0.11 CHEM; docs/SYSTEMS-V10.md
// "How the modern age works" and Alchemy, the second age). The mixtures themselves, what fits where (MACHINE) and every number
// (CHEM) are js/data/alchemy.js; what a mixture is, js/game/colony/alchemy.js.
//
// A machine is told once what goes in (`load`). A hauler brings a canister; it lasts about a season (its strength and its base say
// how long) and the machine keeps working without it, only worse. While it is kept loaded, which it is until somebody says no, the
// next canister is fetched out of the stock a day before the last one is through. The chiller alone stands still without its coolant.
//   seal     a tank, a valve or a pipe grille: the cracks of that network close and it no longer drips. A wall: the water that comes in
//            beside it, and beside the wall it is part of for CHEM.sealR tiles, dries up for good
//   filter   a vent shaft, a fan, a heat vent or a pipe grille: smoke, foul air and firedamp of its space turn into air
//   purify   a well, a cistern or a tank: nobody falls ill from water within CHEM.wellR tiles
//   clean    a boiler: a fifth less fuel, and a fifth more hours before untended pressure bursts it
//   cool     a chiller
//   blast    no machine: the Blast order (work/vdig.js) takes a canister that explodes, and it breaks a tile further
// THE SPRAYER puts its mixture into its room when it is told to: by hand, by a lever, a plate or a sensor (world/sensors.js setOff), by a
// control desk (the command `spray`). What it does there is useMix (threat/alchfight.js), as for a flask. Harm waits while one of ours is
// in the mist and fire waits at all times, unless a person holds the button (`sure`); nothing else can set either off.
// Without current it reaches CHEM.thin tiles instead of CHEM.reach. Beside a pipe grille it also blows out of the other grilles of that pipe.
//
// Saved: s.colony.chem (save/fields.js), made with the first `load`. Every loop is in building id order; no RNG.
//
// READS (b: the building; pure, the screen's too)
//   loadsFor(s, b)      [{ aspect, why }] what does something in there; [] for anything without a slot, or before Chemistry
//   loadOf(s, b)        { key, left (ticks, sprays, or -1: for good), pct, keep } or null      keepOf(s, b)
//   wantOf(s, b)        the mixture it still waits for, or null
//   chemPct(s, b, what) percent to apply: what is 'leak' | 'dirt' | 'taint' | 'fuel' | 'stand' | 'coolant'; 100 when nothing is loaded
//                       (0 for 'coolant'). Another use is a row in CHEM.what and a call where it matters
//   sprayState(s, b)    { on, key, left, reach, words, ours, danger: null | 'ours' | 'fire', why: null | { text, fix } }
//   refuse(s, b, key)   why this canister does nothing there, in a sentence, or null
//   beingLoaded(s, b)   is somebody bringing it a canister now; loadStuck(s, b, key?) why nobody does: 'way' | 'can' | 'kept' | 'who' | null
// COMMANDS  load { id, key | null, keep? }, spray { id, sure? }

import { W, H, PLANE, TER, idx, tileOfW, cheb } from '../core/grid.js';
import { bldById } from '../core/state.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { ASPECT, CHEM, CHEM_WORDS as WD, ALCH_WORDS } from '../../data/alchemy.js';
import { structDef, hasFlag } from '../world/defs.js';
import { getKey, putKey, dropKey } from '../world/worldrec.js';
import { isSeep, lineSeep } from '../world/pass.js';
import { PIPE_CHEM, sealNet, netAt, netIdAt, grilleTile } from '../world/pipes.js';
import { AIR_CHEM } from '../world/gas.js';
import { BOILER_CHEM } from '../world/power.js';
import { currentOf } from '../world/current.js';
import { WATER_CHEM } from '../people/disease.js';
import { CHARGE_CHEM } from '../work/vdig.js';
import { T, NEXT, makeJob, keyBld, keyItem, registerToil } from '../work/jobs.js';
import { colTile } from '../work/reserve.js';
import { candidates as itemCands, carried, spawn } from '../work/items.js';
import { boardOnce, openTarget, reachableFrom } from '../work/windex.js';
import { goalReachable, GOAL } from '../systems/pathing.js';
import { WORK_IDS } from '../core/schema.js';
import { sendLetter } from '../threat/letters.js';
import { useMix, areaOf, lookIn } from '../threat/alchfight.js';
import { hasTech } from './research.js';
import { mixInfo, mixName, mixOf, whyNot, knows, machineOf, itemOfDelivery } from './alchemy.js';

// an entry: [building id, mixture in it | null, loaded at tick, sprays left, mixture it waits for | null, kept loaded 0/1, last spray, told 0/1]
const KEY = 1, SINCE = 2, SPRAYS = 3, WANT = 4, KEEP = 5, LAST = 6, TOLD = 7;
const CAN = itemOfDelivery('canister');
const rec = (s) => (s && s.colony && s.colony.chem) || null;
const ensure = (s) => s.colony.chem || (s.colony.chem = { v: CHEM.v, l: [] });
const rowOf = (s, b) => { const r = rec(s); return r && b ? getKey(r.l, b.id) : null; };
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : String(v[k])));
const low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const vox = (b) => (b.z | 0) * PLANE + b.y * W + b.x;
const isSprayer = (b) => !!b && b.def === 'sprayer';
const isWall = (b) => { const m = machineOf(b); return !!m && m.flag === 'wall'; };
const takes = (b, a) => { const m = machineOf(b); return !!m && (m.takes === '*' ? ASPECT[a].side !== 'tool' && a !== 'blast' : m.takes.includes(a)); };

// ---- what is in a machine ------------------------------------------------------------------------------------------------------------
/** Ticks aspect a of mixture key works in a machine (0: it does nothing of the kind). */
const lifeOf = (key, a) => { const m = mixInfo(key), e = m && m.effects.find((x) => x.aspect === a); return e ? e.ticks : 0; };
const bestLife = (b, key) => { const m = mixInfo(key); return m ? m.effects.reduce((n, e) => (takes(b, e.aspect) ? Math.max(n, e.ticks) : n), 0) : 0; };
/** What is left: ticks, sprays, or -1 for a wall, which stays sealed. */
const leftOf = (s, b, e) => (!e || !e[KEY] ? 0 : isSprayer(b) ? e[SPRAYS] : isWall(b) ? -1 : Math.max(0, bestLife(b, e[KEY]) - (s.tick - e[SINCE])));
/** Does what is in b do `a` there now? */
const works = (s, b, e, a) => !!e && !!e[KEY] && takes(b, a) && (isWall(b) ? lifeOf(e[KEY], a) > 0 : lifeOf(e[KEY], a) > s.tick - e[SINCE]);

export function loadOf(s, b) {
  const e = rowOf(s, b), left = leftOf(s, b, e);
  if (!left) return null;
  const all = isSprayer(b) ? CHEM.sprays : bestLife(b, e[KEY]);
  return { key: e[KEY], left, pct: left < 0 ? 100 : Math.max(1, Math.min(100, Math.floor((left * 100) / all))), keep: e[KEEP] === 1 };
}
export const keepOf = (s, b) => { const e = rowOf(s, b); return !e || e[KEEP] === 1; };
/** Is a canister due: another mixture than what is in it, or the last of it? */
function due(s, b, e) {
  if (!e || !e[WANT] || !b || b.st !== 'done') return null;
  if (e[KEY] !== e[WANT]) return e[WANT];
  const left = leftOf(s, b, e);
  return left >= 0 && left <= (isSprayer(b) ? 1 : CHEM.soon) ? e[WANT] : null;
}
export const wantOf = (s, b) => { const e = rowOf(s, b); return e && e[WANT] && e[KEY] !== e[WANT] ? e[WANT] : null; };

export function chemPct(s, b, what) {
  const w = CHEM.what[what];
  if (!w) return 100;
  return rec(s) && works(s, b, rowOf(s, b), w[0]) ? w[2] : w[1];
}

const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Water that comes in on voxel i: a seep in the covered rock, with nothing built on it (a well there is the player's own). */
const leaky = (s, i) => isSeep(s, i) && s.rt.occ[i] < 0 && (!s.rt.skyZ || ((i / PLANE) | 0) < s.rt.skyZ[i % PLANE]) && ![TER.SHALLOW, TER.DEEP, TER.MARSH].includes(s.L.terrain[i]);
/** The seeps along wall b: beside it, and beside every wall joined to it within CHEM.sealR tiles. */
function seepsBy(s, b, most = Infinity) {
  if (!s.L.fluid) return [];
  const z = (b.z | 0) * PLANE, seen = new Set([b.y * W + b.x]), walls = [...seen], out = [];
  for (let k = 0; k < walls.length; k++) {
    const x = walls[k] % W, y = (walls[k] / W) | 0;
    for (const [dx, dy] of D4) {
      const nx = x + dx, ny = y + dy, p = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(p)) continue;
      seen.add(p);
      if (leaky(s, z + p)) { out.push(z + p); if (out.length >= most) return out; continue; }
      const o = s.rt.occ[z + p], w = o >= 0 ? s.bld[o] : null;
      if (w && w.st === 'done' && cheb(nx, ny, b.x, b.y) <= CHEM.sealR && hasFlag(structDef(w.def), 'wall')) walls.push(p);
    }
  }
  return out.sort((p, q) => p - q);
}

const open = (s) => hasTech(s, 'chemistry');
const EMPTY = Object.freeze([]);
/** Everything a sprayer may put into a room, in the order of the aspects. */
const SPRAYS_ALL = Object.freeze(Object.keys(ASPECT).filter((a) => ASPECT[a].side !== 'tool' && a !== 'blast').map((aspect) => Object.freeze({ aspect, why: fill(WD.why.spray, { n: CHEM.sprays }) })));
export function loadsFor(s, b) {
  const m = b && b.st === 'done' && open(s) ? machineOf(b) : null;
  if (!m) return EMPTY;
  if (m.takes === '*') return SPRAYS_ALL;
  if (m.flag === 'wall') return rowOf(s, b) || seepsBy(s, b, 1).length ? [{ aspect: 'seal', why: WD.why.wall }] : EMPTY;
  return m.takes.map((aspect) => ({ aspect, why: WD.why[aspect] }));
}
/** Why a canister of `key` does nothing in b, in a sentence; null when it does something. */
export function refuse(s, b, key) {
  if (!b || !machineOf(b)) return ALCH_WORDS.noMachine;
  if (b.st !== 'done') return WD.no.built;
  if (!open(s)) return ALCH_WORDS.noTech2;
  const m = mixInfo(key);
  if (!m || m.key !== key) return WD.no.key;
  const y = whyNot('canister', key, b);
  if (y) return y;
  return isWall(b) && !rowOf(s, b) && !seepsBy(s, b, 1).length ? WD.no.dryWall : null;
}

// ---- loading ------------------------------------------------------------------------------------------------------------------------------
const no = (reason) => ({ ok: false, reason });
/** A canister that was never used goes back to the stock, beside the machine. */
function giveBack(s, b, e) {
  const fresh = e[KEY] && !isWall(b) && (isSprayer(b) ? e[SPRAYS] >= CHEM.sprays : s.tick - e[SINCE] < TICKS_PER_HOUR);
  if (fresh) spawn(s, CAN, e[KEY], 0, 1, b.x, b.y, { z: b.z | 0 });
}
function cmdLoad(s, c) {
  const b = bldById(s, c.id), key = c.key || null;
  if (!b) return no(WD.no.gone);
  const old = rowOf(s, b);
  if (!key) { if (old) { giveBack(s, b, old); dropKey(rec(s).l, b.id); } return { ok: true }; }
  const y = refuse(s, b, key);
  if (y) return no(y);
  if (!knows(s, key) && !(s.rt.idx && (s.rt.idx.items[CAN] || EMPTY).some((id) => mixOf(s.items[id]) === key))) return no(WD.no.none);
  const e = old || putKey(ensure(s).l, [b.id, null, -1, 0, null, 1, -1, 0]);
  e[KEEP] = c.keep === false ? 0 : 1;
  e[WANT] = key === e[KEY] && !e[KEEP] ? null : key;
  e[TOLD] = 0;
  return { ok: true };
}
/** A canister of `key` goes into b (the hauler's last step). The rest of the same mixture is not lost. */
export function stow(s, b, key) {
  const e = rowOf(s, b) || putKey(ensure(s).l, [b.id, null, -1, 0, key, 1, -1, 0]), left = e[KEY] === key ? Math.max(0, leftOf(s, b, e)) : 0;
  if (e[KEY] !== key) giveBack(s, b, e);
  e[KEY] = key; e[TOLD] = 0;
  if (isSprayer(b)) { e[SPRAYS] = CHEM.sprays + left; e[SINCE] = s.tick; } else e[SINCE] = s.tick + left;   // what was left runs first
  if (!e[KEEP] || isWall(b)) e[WANT] = null;
  if (works(s, b, e, 'seal')) { if (isWall(b)) dryWall(s, b); else sealNet(s, vox(b)); }
}
function dryWall(s, b) { for (const i of seepsBy(s, b)) lineSeep(s, i); }

const stackFor = (s, col, key) => itemCands(s, { k: CAN, holder: col.id, minN: 1, pred: (q) => mixOf(q) === key }, colTile(col), (i) => reachableFrom(s, col, i), 1)[0] || null;
const inStock = (s) => { const l = s.rt.idx && s.rt.idx.items ? s.rt.idx.items[CAN] : null; return !!l && l.length > 0; };
const HAUL = WORK_IDS.indexOf('haul');
/** Is a hauler busy with b's canister (on the way to it, or carrying it)? */
export const beingLoaded = (s, b) => s.col.some((c) => c.job && c.job.type === 'chemload' && c.job.target === keyBld(b.id));
/** Why a canister of `key` that lies in the hold does not come to b, for the screen (it reads only): 'kept' every one is forbidden, 'who'
 *  nobody does hauling, 'way' no hauler can get beside b, 'can' nor to a canister; null: it comes, or there is none. */
export function loadStuck(s, b, key = wantOf(s, b)) {
  if (!key || !b || b.st !== 'done' || beingLoaded(s, b)) return null;
  const all = s.items.filter((it) => it && it.k === CAN && it.n > 0 && mixOf(it) === key), free = all.filter((it) => !it.f);
  if (!all.length) return null;
  if (!free.length) return 'kept';
  const who = s.col.filter((c) => !(c.hp && c.hp.dead) && c.prio && c.prio[HAUL] > 0);
  if (!who.length) return 'who';
  const near = who.filter((c) => goalReachable(s, colTile(c), vox(b), GOAL.ADJ4));
  if (!near.length) return 'way';
  return near.some((c) => free.some((it) => reachableFrom(s, c, idx(it.x, it.y, it.z | 0)))) ? null : 'can';
}
/** Haul: the machines that wait for a canister, one canister each. */
export const CHEM_GIVER = Object.freeze({
  id: 'chemload', work: 'haul', order: -1,
  board: (s) => !!rec(s) && inStock(s) && boardOnce(s, 'haul.chemload', (st) => rec(st).l.some((e) => due(st, bldById(st, e[0]), e))),
  candidates(s, col, k) {
    const r = rec(s), out = [];
    if (!r || !inStock(s)) return out;
    for (const e of r.l) { const b = bldById(s, e[0]); if (due(s, b, e) && openTarget(s, col, keyBld(b.id))) out.push({ key: keyBld(b.id), id: b.id, d: cheb(tileOfW(col.x), tileOfW(col.y), b.x, b.y) }); }
    return out.sort((a, b) => a.d - b.d || a.id - b.id).slice(0, k);
  },
  valid(s, col, t) {
    const b = bldById(s, t.id), key = due(s, b, rowOf(s, b)), it = key && goalReachable(s, colTile(col), vox(b), GOAL.ADJ4) && stackFor(s, col, key);   // nobody sets out for a machine they cannot get to
    if (!it) return false;
    t.plan = { job: makeJob('chemload', keyBld(b.id), [T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(it.id, 1), T.goto(vox(b), true), T.wait(CHEM.pour), { t: 'chemStow', b: b.id }]), claims: [[keyBld(b.id), 0], [keyItem(it.id), 1]] };
    return true;
  },
  make: (s, col, t) => t.plan,
  keyOf: (t) => t.key,
});
function stowToil(s, col, job, toil) {
  const b = bldById(s, toil.b), c = carried(col), key = c && mixOf(c);
  if (!key || due(s, b, rowOf(s, b)) !== key) return NEXT;   // told otherwise on the way: endJob lays it down
  stow(s, b, key);
  c.n -= 1;
  if (c.n <= 0) job.carry = null;
  return NEXT;
}

// ---- what a load does out there (hooks of the systems it helps; each is read only in a hold that has a load) ---------------------------
/** Every working load of aspect a: [building, entry]. */
function* withLoad(s, a) {
  const r = rec(s);
  if (r) for (const e of r.l) { const b = e[KEY] ? bldById(s, e[0]) : null; if (b && b.st === 'done' && works(s, b, e, a)) yield b; }
}
/** Is pipe network t sealed (world/pipes.js, one of its nets: id, ports, tanks)? */
function netSealed(s, t) {
  for (const b of withLoad(s, 'seal')) if (t.tanks.includes(b.id) || t.ports.includes(b.id) || (b.def === 'valve' && netIdAt(s, vox(b)) === t.id)) return true;
  return false;
}
/** The filters of the hold: [building, voxel whose air it cleans]. */
function filters(s) {
  let out = null;
  for (const b of withLoad(s, 'filter')) (out || (out = [])).push([b, b.def === 'grille' ? grilleTile(s, b) : vox(b)]);
  return out;
}
/** Does nobody fall ill from water at voxel i? */
function pureAt(s, i) {
  const z = (i / PLANE) | 0, x = (i % PLANE) % W, y = ((i % PLANE) / W) | 0;
  for (const b of withLoad(s, 'purify')) if ((b.z | 0) === z && cheb(b.x, b.y, x, y) <= CHEM.wellR) return true;
  return false;
}
/** Is this stack a charge for the Blast order? 2: it is good for nothing else, 1: it also fits a machine, 0: no. */
function chargeOf(it) {
  const key = it.k === CAN ? mixOf(it) : null, m = key && mixInfo(key);
  return !m || !m.effects.some((e) => e.aspect === 'blast') ? 0 : m.tools.length ? 1 : 2;
}

// ---- the sprayer --------------------------------------------------------------------------------------------------------------------------
const FULL = (s, b) => currentOf(s, b) > 0;
/** The tiles its mist reaches: [[voxel, squared distance]], its own first. Its room only; at a grille, where that pipe comes out too. */
function mistOf(s, b) {
  const i = vox(b), room = s.rt.room[i], full = FULL(s, b);
  const area = areaOf(s, i, !full ? CHEM.thin : room ? CHEM.reach : CHEM.open).filter((q) => !room || s.rt.room[q[0]] === room);
  let net = null;
  for (const [dx, dy] of D4) { const o = b.x + dx >= 0 && b.x + dx < W && b.y + dy >= 0 && b.y + dy < H ? s.rt.occ[i + dy * W + dx] : -1; if (o >= 0 && s.bld[o] && s.bld[o].def === 'grille' && !net) net = netAt(s, i + dy * W + dx); }
  if (!net || !full || net.holds === 'water') return area;
  const seen = new Set(area.map((q) => q[0]));
  let n = 0;
  for (const g of s.bld) {
    if (!g || g.def !== 'grille' || g.st !== 'done' || n >= CHEM.outlets) continue;
    const t = netAt(s, vox(g));
    if (!t || t.id !== net.id) continue;
    n++;
    for (const q of areaOf(s, grilleTile(s, g), CHEM.thin)) if (!seen.has(q[0])) { seen.add(q[0]); area.push(q); }
  }
  return area;
}
/** What stands in the way of a spray now: null, or { code, held: a person may do it all the same }. */
function stops(s, b, e, m, look) {
  if (!e || !e[KEY] || e[SPRAYS] <= 0) return { code: 'empty' };
  if (e[LAST] >= 0 && s.tick - e[LAST] < CHEM.gap) return { code: 'wait' };
  if (m.lights) return { code: 'fire', held: true };
  if (m.harms && look().ours) return { code: 'ours', held: true };
  return m.good && !m.effects.some((x) => x.aspect === 'glow' || x.aspect === 'smoke') && !look().need ? { code: 'nobody' } : null;
}
const MEMO = new WeakMap();   // state -> { tick, m: building id -> state }: the art asks every frame
export function sprayState(s, b) {
  if (!isSprayer(b)) return null;
  let c = MEMO.get(s);
  if (!c || c.tick !== s.tick) MEMO.set(s, (c = { tick: s.tick, m: new Map() }));
  const e = rowOf(s, b), sign = e ? `${e[KEY]} ${e[SPRAYS]} ${e[WANT]} ${e[LAST]}` : '', had = c.m.get(b.id);
  if (had && had.sign === sign) return had.v;
  const m = e && e[KEY] && e[SPRAYS] > 0 ? mixInfo(e[KEY]) : null, name = m ? low(m.name) : '', want = wantOf(s, b);
  let seen = null, stop;
  const look = () => seen || (seen = lookIn(s, m.key, mistOf(s, b))), halt = () => (stop === undefined ? (stop = stops(s, b, e, m, look)) : stop);
  const v = {
    on: !!e && e[LAST] >= 0 && s.tick - e[LAST] < CHEM.gap, key: m ? m.key : null, left: m ? e[SPRAYS] : 0, reach: FULL(s, b) ? CHEM.reach : CHEM.thin,
    words: m ? fill(FULL(s, b) ? WD.spray.ready : WD.spray.thin, { n: e[SPRAYS], name, r: CHEM.thin }) : want ? fill(beingLoaded(s, b) || (inStock(s) && s.rt.idx.items[CAN].some((id) => mixOf(s.items[id]) === want)) ? WD.spray[loadStuck(s, b, want) || 'coming'] : WD.spray.want, { name: low(mixName(want)) }) : WD.spray.empty,
    get ours() { return this.danger === 'ours'; },
    /** What a person has to hold the button for. */
    get danger() { return !m ? null : m.lights ? 'fire' : m.harms && look().ours ? 'ours' : null; },
    /** Why it would not spray now (the breath between two sprays is no reason). */
    get why() { const h = halt(); return h && h.code !== 'wait' ? { text: WD.no[h.code], fix: h.code === 'empty' ? 'load' : null } : null; },
  };
  c.m.set(b.id, { sign, v });
  return v;
}
/** One spray. sure: a person held the button. -> { ok, hit, left } or { ok: false, code, reason }. */
export function sprayNow(s, b, { sure = false } = {}) {
  const bad = (code) => ({ ok: false, code, reason: WD.no[code] });
  if (!isSprayer(b) || b.st !== 'done') return bad('sprayer');
  const e = rowOf(s, b), m = e && e[KEY] ? mixInfo(e[KEY]) : null, area = m ? mistOf(s, b) : [];
  let seen = null;
  const h = stops(s, b, e, m, () => seen || (seen = lookIn(s, m.key, area)));
  if (h && !(h.held && sure)) return bad(h.code);
  const r = useMix(s, e[KEY], { how: 'spray', by: b, area, sure });
  if (!r.ok) return { ok: false, code: r.code, reason: r.why };
  e[LAST] = s.tick; e[SPRAYS] -= 1;
  if (e[SPRAYS] <= 0) e[KEY] = null;
  return { ok: true, hit: r.hit, left: e[SPRAYS] };
}

// ---- the hour ------------------------------------------------------------------------------------------------------------------------------
/** Slot 'colony': what is used up goes, a chiller that stands still is told of, sealed walls keep dry. Nothing in a hold with no load. */
export function chemSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  const r = rec(s);
  if (!r || !r.l.length) return;
  for (const e of r.l.slice()) {
    const b = bldById(s, e[0]);
    if (!b || !machineOf(b)) { dropKey(r.l, e[0]); continue; }
    if (e[KEY] && leftOf(s, b, e) === 0) { e[KEY] = null; e[SPRAYS] = 0; }
    if (!e[KEY] && !e[WANT]) { dropKey(r.l, e[0]); continue; }
    if (e[KEY] && isWall(b)) dryWall(s, b);
    if (b.def === 'chiller' && !e[KEY] && e[SINCE] >= 0 && !e[TOLD] && !(s.rt.idx && (s.rt.idx.items[CAN] || EMPTY).some((id) => mixOf(s.items[id]) === e[WANT]))) {
      e[TOLD] = 1;
      sendLetter(s, 'minor', { inc: 'coolant', title: WD.outTitle, text: fill(WD.outText, { x: b.x, y: b.y, name: low(mixName(e[WANT])) }), data: { k: 'coolant', bld: b.id, x: b.x, y: b.y, z: b.z | 0 } });
    }
  }
}
function onRemoved(s, b) {
  const e = rowOf(s, b);
  if (!e) return;
  if (b.dcon) giveBack(s, b, e);
  dropKey(rec(s).l, b.id);
}
/** Commands, the hauler's job and the hooks (idempotent; js/game/colony/index.js). */
export function installChemistry({ givers = true } = {}) {
  if ('load' in COMMANDS) registerApplier('load', cmdLoad);
  if ('spray' in COMMANDS) registerApplier('spray', (s, c) => { const b = bldById(s, c.id); return b ? sprayNow(s, b, { sure: c.sure === true }) : no(WD.no.gone); });
  registerToil('chemStow', stowToil);
  if (givers && !BUS.workGivers.includes(CHEM_GIVER)) BUS.workGivers.push(CHEM_GIVER);
  if (!BUS.removed.includes(onRemoved)) BUS.removed.push(onRemoved);
  PIPE_CHEM.sealed = netSealed;
  AIR_CHEM.filters = filters;
  BOILER_CHEM.pct = chemPct;
  WATER_CHEM.pure = pureAt;
  CHARGE_CHEM.item = CAN; CHARGE_CHEM.of = chargeOf;
  if (!tickSystems().some((x) => x.slot === 'colony' && x.name === 'chemistry')) registerSystem('colony', 'chemistry', chemSystem, 122);
}
