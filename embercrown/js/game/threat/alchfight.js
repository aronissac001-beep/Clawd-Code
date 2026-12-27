// v0.10.3 THROW: mixtures in the world (owner THROW; docs/SYSTEMS-V10.md "Alchemy").
//
// THE API (UI, art, bench, tests)
//   useMix(s, key, { how, by, at, target, pct, r, ord })   the ONE way an effect of a mixture reaches the world.
//        how  'drink' on target (or by) at once | 'throw', 'siege' a flight that bursts where it lands | 'shot' on target at once
//        by   who: a colonist, foe, building or guest, { kind: 'col'|'foe'|'bld'|'anim'|'guest', id }, or a colonist's id
//        ord  true when the player told them to (it then catches our own too, and harm done to them is an assault)
//             | 'spray' (v0.11 CHEM) from a sprayer into `area` [[voxel, squared distance]] at once: what helps is a step weaker and lasts
//             longer, no door is eaten, and only `sure` (a person held the button) lights a fire
//        at   a voxel or { x, y, z } (throw, siege; else the target's tile); target as `by`
//        -> { ok: true, hit: n } | { ok: true, id: flight } | { ok: false, code, why: plain words }
//   effectsOn(e)       [{ aspect, until, strength, held, key }] on a colonist, foe, animal or guest
//   liveClouds(s)      [{ id, i, r, key, until, t: [voxels] }];  cloudsAt(s, i)
//   shots(s)           what is in the air, for drawing: [{ id, key, how, x0, y0, x1, y1, z, t0, t1, r }]
//   formOf(e)          'hare' | 'hen' | 'frog' | 'piglet' while e is changed, else null
//   registerMixEffect(aspect, { on, off, ground })     the second age adds effects here (and a row to FX in js/data/alchfight.js)
//   who uses them, and when: js/game/threat/mixuse.js (squads, engines, raiders, orders, carers), re-exported here
// COMMANDS (mixuse.js): mixUse { how: 'drink'|'throw', colId, key, at?, to? }, engineLoad { bId, mix: key|null }, mixRule { on };
//   squad { id, uniform: { flask: key|null, coat: key|null } }
//
// SAVED: entity.hp.mx and s.colony.alchw (mixstate.js). RULES
//   - One effect twice does not add up: the stronger stays, and of two alike the longer. Opposites (frost and fire, frost
//     and haste, sleep and haste) undo each other: both are gone. Everything else works side by side.
//   - A flask works on everyone near where it lands, friend or foe. But our own call out before they throw unasked, so ours keep
//     clear of that; and of what lingers, those who threw it keep out of harm
//     and breathe in what helps, while the other side does neither. Only harm thrown on an order (ord) catches our own.
//   - The great (elites, leaders, great beasts) shake off sleep, frost and a change in a quarter of the time.
//   - Every roll is hash32 of the tick and the ids: no stream is drawn, so a hold without mixtures never notices.
//   - A blast lights nothing. Only a mixture made to burn sets something alight, only where it lands, only when one of ours
//     threw or shot it from an engine.

import { W, H, PLANE, TER, idx, tileOfW, ctrW, inB, DX8, DY8 } from '../core/grid.js';
import { colById, bldById } from '../core/state.js';
import { FIX } from '../core/schema.js';
import { hash32 } from '../core/rand.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { removeBuilding } from '../core/apply.js';
import { SIDE, isOpaque, stepCost } from '../world/pass.js';
import { structDef, hasFlag } from '../world/defs.js';
import { setTerrain, mineTile } from '../world/terrain.js';
import { canBurn, ignite, extinguish, burning } from '../world/fire.js';
import { addGas, nodeOf } from '../world/gas.js';
import { worldRec } from '../world/worldrec.js';
import { followPath, cancelPath } from '../systems/pathing.js';
import { END, RUN, NEXT, makeJob, keyCol, registerToil, workHooks, setWorkHooks } from '../work/jobs.js';
import { beginJob, endJob } from '../work/reserve.js';
import { damage as damageCol, checkDowned, bleedRate } from '../people/health.js';
import { satisfy } from '../people/needs.js';
import { endBreak } from '../people/breaks.js';
import { addThought } from '../people/mood.js';
import { reportCrime } from '../colony/justice.js';
import { fleeFrom } from '../animals/wild.js';
import { animalById, hurtAnimal } from '../animals/spawn.js';
import { damageFoe, foeById, steer } from './raiders.js';
import { foeStats } from './stats.js';
import { def } from './defs.js';
import { addWear, combat2On } from './wear.js';
import { noteMix } from './battlelog.js';
import { FX, FX_UNDO, ALCHF, ALCHF_WORDS as WD } from '../../data/alchfight.js';
import { bodyOf, fxOf, heldMix, isChanged, speedMix, shapeOf, wakeMix, isGreat, mixRec } from './mixstate.js';
import { foesThrow } from './mixuse.js';
import * as MIX from '../colony/alchemy.js';
import { CHEM } from '../../data/alchemy.js';   // v0.11 CHEM

export * from './mixstate.js';
export * from './mixuse.js';

// ---- the rules of mixtures (js/game/colony/alchemy.js), bound so that a test may put its own in place ---------------------------
let M = MIX;
const INFO = new Map();
/** Bind the rules module (mixInfo, mixOf, mixName, bookOf ...). */
export function bindMix(mod) { M = mod || MIX; INFO.clear(); }
/** Ask the rules: M[fn](...args), or `d` when there is no such answer. */
export const askMix = (fn, d, ...a) => { if (!M || typeof M[fn] !== 'function') return d; const r = M[fn](...a); return r === undefined ? d : r; };
/** mixInfo(key), kept (it depends on the key alone). null: no such mixture. */
export function infoOf(key) {
  if (typeof key !== 'string' || !key) return null;
  let r = INFO.get(key);
  if (r === undefined) { r = askMix('mixInfo', null, key) || null; if (INFO.size > 400) INFO.clear(); INFO.set(key, r); }
  return r;
}
export const nameOf = (key) => { const i = infoOf(key); return String((i && i.name) || askMix('mixName', '', key) || 'a mixture').toLowerCase(); };

// ---- the record ------------------------------------------------------------------------------------------------------------------
export function ensureMix(s) {
  if (!s.colony.alchw) s.colony.alchw = { v: 1, seq: 0, on: [], fl: [], cl: [], li: [], ch: [], ice: [], load: [], mag: [] };
  return s.colony.alchw;
}
const NONE = Object.freeze([]);
export const liveClouds = (s) => { const r = mixRec(s); return r ? r.cl : NONE; };
export const cloudsAt = (s, i) => liveClouds(s).filter((c) => c.t.includes(i));
export const shots = (s) => { const r = mixRec(s); return r ? r.fl : NONE; };
export const formOf = (e) => (isChanged(e) ? shapeOf(e) : null);

// ---- who: a ref is { k: 'c' colonist | 'f' foe | 'a' animal | 'g' guest | 'b' building, e } -----------------------------------------
const KINDS = Object.freeze({ col: 'c', foe: 'f', anim: 'a', guest: 'g', bld: 'b' });
export const guestsHere = (s) => (Array.isArray(s.colony.visitors) ? s.colony.visitors : NONE);
export function byId(s, k, id) {
  const e = k === 'c' ? colById(s, id) : k === 'f' ? foeById(s, id) : k === 'a' ? animalById(s, id) : k === 'b' ? bldById(s, id) : guestsHere(s).find((v) => v.id === id);
  return e ? { k, e } : null;
}
export function refOf(s, o) {
  if (o === null || o === undefined) return null;
  if (typeof o === 'number') return byId(s, 'c', o);
  if (o.k && o.e) return o;
  if (Array.isArray(o)) return byId(s, o[0], o[1]);
  if (KINDS[o.kind] && !o.hp && o.def === undefined) return byId(s, KINDS[o.kind], o.id);
  if (Array.isArray(o.sk)) return { k: 'c', e: o };
  if (o.plain) return { k: 'g', e: o };
  if (o.def !== undefined) return { k: 'b', e: o };
  if ('raid' in o) return { k: 'f', e: o };
  return 'tame' in o ? { k: 'a', e: o } : null;
}
export const deadRef = (t) => { const h = t.k === 'b' ? null : bodyOf(t.e); return !h || (t.k === 'c' ? !!h.dead : t.k === 'g' ? !!h.dead : (h.hp | 0) <= 0); };
export const downRef = (t) => (t.k === 'c' ? !!t.e.hp.down : t.k === 'f' ? !!(t.e.st && t.e.st.down) : false);
/** World units and level of a ref. */
export function posOf(t) {
  const e = t.e;
  if (t.k === 'g') return { x: ctrW(e.at % W), y: ctrW(((e.at % PLANE) / W) | 0), z: (e.at / PLANE) | 0 };
  if (t.k !== 'b') return { x: e.x, y: e.y, z: e.z | 0 };
  const d = structDef(e.def), z = (d && d.size) || [1, 1], r = e.rot | 0;
  return { x: ctrW(e.x + ((r & 1 ? z[1] : z[0]) >> 1)), y: ctrW(e.y + ((r & 1 ? z[0] : z[1]) >> 1)), z: e.z | 0 };
}
export const voxOfPos = (p) => (p.z | 0) * PLANE + Math.max(0, Math.min(H - 1, tileOfW(p.y))) * W + Math.max(0, Math.min(W - 1, tileOfW(p.x)));
export const voxOfRef = (t) => (t.k === 'g' ? t.e.at : voxOfPos(posOf(t)));
const toVox = (a) => (typeof a === 'number' ? a : a && inB(a.x, a.y, a.z | 0) ? idx(a.x, a.y, a.z | 0) : -1);
const xy = (i) => [(i % PLANE) % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];
export const no = (code) => ({ ok: false, code, why: WD.no[code] || WD.no.key });

// ---- on someone -------------------------------------------------------------------------------------------------------------------
const roll = (s, id, salt, n) => hash32(s.tick, id, salt) % n;
/** Ticks an effect lasts: what the mixture says, else the row's, a quarter more or less for each point of strength off three. */
function ticksOf(e, F, st, pct = 100) {
  if (!F.ticks) return 0;
  const n = (e.ticks | 0) || Math.floor((e.hours || 0) * 600) || Math.floor((F.ticks * (100 + 25 * (st - 3))) / 100);
  return Math.max(20, Math.floor((n * pct) / 100));
}
function listOn(s, t) { const r = ensureMix(s); if (!r.on.some((o) => o[0] === t.k && o[1] === t.e.id)) r.on.push([t.k, t.e.id]); }
/** Hurt a ref; `by` a ref or null. */
export function hurtMix(s, t, dmg, kind, by = null) {
  if (deadRef(t) || dmg <= 0) return;
  const src = by && by.k !== 'b' ? by.e : null, id = t.e.id;
  if (t.k === 'c') { damageCol(s, t.e, roll(s, id, 'mixpart', 6), kind, dmg, src); return; }
  if (t.k === 'f') { if (downRef(t)) { t.e.hp.hp = Math.max(1, t.e.hp.hp - dmg); return; } damageFoe(s, t.e, dmg, kind, src && by.k === 'c' ? src : null); return; }
  if (t.k === 'a') { hurtAnimal(s, t.e, dmg, src && by.k === 'c' ? src.id : null); return; }
  const h = bodyOf(t.e);   // a guest: hurt, but it is not here that they die
  h.blood = Math.max(10 * FIX, (h.blood | 0) - dmg * FIX);
  wakeMix(t.e);
}
/** One or several of the effects by name: on(s, t, st, c) when it takes hold, off(s, t) when it ends, ground(s, area, st, c). */
const DO = {
  heal: {
    on(s, t, st) {
      const h = bodyOf(t.e);
      if (t.k === 'f' || t.k === 'a') { h.hp = Math.min(h.max | 0, (h.hp | 0) + Math.max(1, Math.floor(((h.max | 0) * FX.heal.foeHp * st) / 100))); return; }
      const bad = t.k === 'c' && !h.dead && (h.down || (bleedRate(t.e) > 0 && h.blood < ALCHF.hurtBlood * FIX));
      for (const w of h.wounds || NONE) if (w.tended === 0) w.bleed = 0;
      h.blood = Math.min(100 * FIX, (h.blood | 0) + FX.heal.blood * st * FIX);
      if (t.k === 'c') { checkDowned(s, t.e); if (bad) addThought(s, t.e, 'mix_saved'); }
    },
  },
  acid: {
    on(s, t, st, c) {
      if (t.k === 'c') { const sl = t.e.gear && t.e.gear.slots; if (sl && combat2On()) for (const k of ['head', 'body', 'outer', 'hands']) { const b = sl[k]; if (b && typeof b === 'object' && armoured(b)) addWear(b, FX.acid.wear * st); } }
      hurtMix(s, t, Math.max(1, Math.floor((FX.acid.dmg * st * c.hurt) / 100)), 'burn', c.by);
    },
    ground(s, area, st, c) { if (c.how !== 'spray') for (const b of bldsBy(s, area)) if (hasFlag(structDef(b.def), 'door')) hitBld(s, b, FX.acid.door * st, c); },
  },
  fire: {
    on(s, t, st, c) { hurtMix(s, t, Math.max(1, Math.floor((FX.fire.dmg * st * c.hurt) / 100)), 'burn', c.by); },
    ground(s, area, st, c) {
      if (c.how === 'spray') { const q = c.sure && area.find((p) => canBurn(s, p[0])); if (q) ignite(s, q[0]); return; }   // v0.11 CHEM: the nearest thing that burns
      const i = area[0][0]; if ((c.how === 'throw' || c.how === 'siege') && !(c.by && c.by.k === 'f') && canBurn(s, i)) ignite(s, i);
    },
  },
  frost: {
    ground(s, area, st) {
      const r = ensureMix(s), until = s.tick + ALCHF.ice, i0 = area[0][0];
      for (const [i] of area) {
        if (burning(s, i)) extinguish(s, i, 1 << 20);
        if (s.L.terrain[i] === TER.SHALLOW) { setTerrain(s, i, TER.ICE); r.ice.push([i, until]); }
      }
      if (s.rt.room && s.rt.room[i0] > 0) { r.ch.push([i0, -FX.frost.chill * st, until]); if (r.ch.length > ALCHF.clouds) r.ch.shift(); s.rt.dirty.temperature = true; }
    },
  },
  smoke: { ground(s, area, st) { const i = area[0][0], n = nodeOf(s, i); if (n !== null && n > 0) addGas(s, i, 'smoke', FX.smoke.gas * st); } },
  glow: {
    on(s, t, st, c) { if (t.k === 'c' && c.how === 'drink') light(s, voxOfRef(t), st, fxOf(t.e, 'glow')[1], t.e.id); },
    ground(s, area, st, c) { light(s, area[0][0], st, s.tick + c.ticks, -1); },
  },
  blast: {
    ground(s, area, st, c) {
      for (const b of bldsBy(s, area)) hitBld(s, b, Math.floor((FX.blast.bld * st * c.hurt) / 100), c);
      if (st >= 2) for (const i of around(area)) if (s.L.terrain[i] === TER.RUBBLE) mineTile(s, i);
    },
  },
  haste: { on(s, t, st, c) { if (t.k === 'c' && c.how === 'drink') addThought(s, t.e, 'mix_brisk'); } },
  fear: { on(s, t) { if (t.k === 'a') { restoreAnim(t.e); fleeFrom(s, t.e, voxOfRef(t)); } } },
  sleep: { on(s, t) { if (t.k === 'c' && t.e.breakState) endBreak(s, t.e); } },
  change: {
    on(s, t) { if (t.k === 'c' && t.e.breakState) endBreak(s, t.e); },
    off(s, t) { standSafe(s, t); if (t.k === 'c' && !deadRef(t)) addThought(s, t.e, 'mix_' + shapeOf(t.e)); },
  },
  stoneskin: {},
};
/** Another effect (the second age): a row in FX, and what it does here. */
export function registerMixEffect(aspect, fns) { DO[aspect] = fns || {}; }

const armoured = (b) => { const d = def('item', b.k); return !!(d && d.wear && d.wear.armour); };
function light(s, i, st, until, id) {
  const r = ensureMix(s), old = id >= 0 ? r.li.findIndex((l) => l[4] === id) : -1;
  if (old >= 0) r.li.splice(old, 1);
  r.li.push([i, FX.glow.lvl, FX.glow.r + (st > 3 ? 1 : 0), until, id]);
  if (r.li.length > ALCHF.clouds) r.li.shift();
  s.rt.dirty.light = true;
}

/** Give one effect to a ref. c: { key, by: ref | null, how, pct, hurt }. Returns true when it took (or undid something). */
function give(s, t, e, c) {
  const a = e.aspect, F = FX[a], st = Math.max(1, Math.min(5, e.strength | 0));
  if (!F || deadRef(t)) return false;
  const h = bodyOf(t.e);
  let ticks = ticksOf(e, F, st, c.pct);
  if (!ticks) return false;
  if ((F.held || a === 'frost') && (t.k === 'f' ? isGreat(t.e, !!foeStats(t.e.kind).elite) : t.k === 'a' && isGreat(t.e))) ticks = Math.max(20, Math.floor((ticks * ALCHF.beastPct) / 100));
  const until = s.tick + ticks;
  if (h.mx) for (const u of FX_UNDO[a] || NONE) { const k = h.mx.findIndex((x) => x[0] === u); if (k >= 0) { const [x] = h.mx.splice(k, 1); ended(s, t, x); tidy(t); return true; } }
  let x = fxOf(t.e, a), fresh = !x;
  if (x) {
    const dose = a === 'heal' && s.tick - x[6] >= 200;   // healed a while ago and hurt again
    if (st > x[2] || dose) { x[1] = Math.max(x[1], until); if (st >= x[2]) { x[2] = st; x[4] = c.key; } x[6] = s.tick; fresh = true; } else if (st === x[2] && until > x[1]) { x[1] = until; return true; } else return false;
  } else {
    x = [a, until, st, F.held ? 1 : 0, c.key, c.by && c.by.k === 'c' ? c.by.e.id : -1, s.tick];
    if (a === 'change') x.push(-1, -1);
    (h.mx || (h.mx = [])).push(x);
    listOn(s, t);
    if (x[3]) hold(s, t);
  }
  const fn = DO[a] && DO[a].on;
  if (fresh && fn) fn(s, t, st, c);
  return true;
}
/** It cannot act from now on. */
function hold(s, t) {
  const e = t.e;
  if (t.k === 'f') { e.target = null; if (e.st) { e.st.bt = null; e.st.dig = null; if (e.st.net) e.st.net = null; } return; }
  if (t.k === 'g') return;
  e.path = null;
  if (t.k === 'a') { cancelPath(s, 'a', e.id); if (!e.st || e.st.mode !== 'held' || !e.st.mix) { if (!e.hp.mxSt) e.hp.mxSt = e.st || { mode: 'graze', until: 0, target: null }; e.st = { mode: 'held', until: s.tick + 100, target: null, mix: 1 }; } return; }
  if (e.hp.down || e.hp.dead || (e.job && e.job.type === 'mixHeld')) return;
  if (e.breakState && !e.breakState.arrested) endBreak(s, e);
  if (e.job) endJob(s, e, END.INTERRUPT);
  beginJob(s, e, makeJob('mixHeld', keyCol(e.id), [{ t: 'mixHeld' }], { forced: true }), []);
}
function restoreAnim(a) { if (!a.hp.mxSt) return; if (!a.st || a.st.mix) a.st = a.hp.mxSt; delete a.hp.mxSt; }
/** x ended on t (already taken off the list). */
function ended(s, t, x) {
  const fn = DO[x[0]] && DO[x[0]].off;
  if (fn) fn(s, t, x);
  if (x[0] === 'glow') { const r = mixRec(s), k = r && t.k === 'c' ? r.li.findIndex((l) => l[4] === t.e.id) : -1; if (k >= 0) { r.li.splice(k, 1); s.rt.dirty.light = true; } }
  if (heldMix(t.e) || !x[3]) return;
  if (t.k === 'a') restoreAnim(t.e);
  else if (t.k === 'c' && t.e.job && t.e.job.type === 'mixHeld') endJob(s, t.e, END.DONE);
}
function tidy(t) { const h = bodyOf(t.e); if (h && h.mx && !h.mx.length) delete h.mx; }
/** Everything off at once: they died, were taken or left the map (raiders.js downFoe, people/draft.js leaveMap, BUS.kill). */
export function clearMix(s, o) {
  const t = refOf(s, o), h = t && bodyOf(t.e);
  if (!h || (!h.mx && h.mxT === undefined)) return;
  if (h.mx) for (const x of h.mx.splice(0)) if (x[0] !== 'change') ended(s, t, x); else { standSafe(s, t); if (t.k === 'a') restoreAnim(t.e); }
  delete h.mx; delete h.mxT;
  const r = mixRec(s);
  if (r) r.on = r.on.filter((q) => !(q[0] === t.k && q[1] === t.e.id));
}
/** Itself again where it stands; if a wall or a closed door stands there now, on the nearest open tile. */
function standSafe(s, t) {
  if (t.k === 'g') return;
  const e = t.e, i = voxOfRef(t), z = e.z | 0;
  if (stepCost(s.rt.walkCost[i], SIDE.COL) !== 0) return;
  const [x, y] = xy(i);
  for (let r = 1; r <= 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !inB(x + dx, y + dy, z) || stepCost(s.rt.walkCost[idx(x + dx, y + dy, z)], SIDE.COL) === 0) continue;
    e.x = ctrW(x + dx); e.y = ctrW(y + dy); e.path = null;
    return;
  }
}
/** A small animal hops about: never through a wall or a closed door (raiders.js steer). */
function hop(s, t, x) {
  const e = t.e;
  if (t.k === 'g' || downRef(t)) return;
  if (x[7] >= 0) {
    const tx = ctrW(x[7]), ty = ctrW(x[8]);
    if ((Math.abs(tx - e.x) < 2 && Math.abs(ty - e.y) < 2) || !steer(s, e, tx, ty, 1.5, SIDE.COL)) x[7] = -1;
    return;
  }
  if ((s.tick + e.id) % FX.change.hop) return;
  const h = hash32(s.tick, e.id, 'hop') % 16;
  if (h > 7) return;
  const nx = tileOfW(e.x) + DX8[h], ny = tileOfW(e.y) + DY8[h];
  if (inB(nx, ny, e.z | 0) && s.L.terrain[idx(nx, ny, e.z | 0)] !== TER.DEEP && stepCost(s.rt.walkCost[idx(nx, ny, e.z | 0)], SIDE.COL) !== 0) { x[7] = nx; x[8] = ny; }
}

// ---- where it bursts -------------------------------------------------------------------------------------------------------------------
const within = (d, r) => d <= r * r + r;
/** The voxels a burst at i reaches within r tiles, nearest first: [[voxel, squared distance]]. Walls and closed doors stop it. */
export function areaOf(s, i, r) {
  const [x0, y0, z] = xy(i), out = [[i, 0]], seen = new Set([i]);
  for (let k = 0; k < out.length; k++) {
    const c = out[k][0], cx = (c % PLANE) % W, cy = ((c % PLANE) / W) | 0;
    if (k > 0 && isOpaque(s, c)) continue;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX8[d], ny = cy + DY8[d];
      if (!inB(nx, ny, z)) continue;
      const j = idx(nx, ny, z), q = (nx - x0) * (nx - x0) + (ny - y0) * (ny - y0);
      if (seen.has(j) || !within(q, r)) continue;
      seen.add(j);
      if (!isOpaque(s, j)) out.push([j, q]);
    }
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
/** The voxels of an area and those touching it (the walls around a blast). */
function around(area) {
  const set = new Set();
  for (const [i] of area) { const [x, y, z] = xy(i); set.add(i); for (let d = 0; d < 4; d++) if (inB(x + DX8[d], y + DY8[d], z)) set.add(idx(x + DX8[d], y + DY8[d], z)); }
  return [...set].sort((a, b) => a - b);
}
function bldsBy(s, area) {
  const out = [];
  for (const i of around(area)) { const b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null; if (b && !out.includes(b)) out.push(b); }
  return out.sort((a, b) => a.id - b.id);
}
function hitBld(s, b, dmg) { if (dmg <= 0 || s.bld[b.id] !== b) return; b.hp -= dmg; if (b.hp <= 0) removeBuilding(s, b, true); }
/** Everyone on the voxels of `set` (Map voxel -> squared distance): [ref, d]. Colonists, foes, animals, guests, each in id order. */
export function peopleIn(s, set) {
  const out = [], look = (k, e, i) => { const d = set.get(i); if (d !== undefined) out.push([{ k, e }, d]); };
  for (const c of s.col) if (!c.hp.dead) look('c', c, voxOfPos(c));
  for (const f of s.foes) look('f', f, voxOfPos(f));
  for (const a of s.anim) if (a.hp) look('a', a, voxOfPos(a));
  for (const v of guestsHere(s)) if (v.plain && v.plain.hp) look('g', v, v.at);
  return out;
}
export const radiusOf = (e, how) => { const r = e.radius === undefined || e.radius === null ? ALCHF.radius : e.radius | 0; return how === 'siege' ? r + ALCHF.siegeRadius : how === 'shot' ? Math.min(1, r) : r; };
export const reachOf = (key, how) => { const i = infoOf(key); let r = 0; if (i) for (const e of i.effects) r = Math.max(r, radiusOf(e, how)); return r; };
const own = (t) => t.k === 'c' || t.k === 'g' || (t.k === 'a' && t.e.tame);
const harms = (a) => !!(FX[a] && FX[a].harm);

function openBy(s, i, from) {
  if (!isOpaque(s, i)) return i;
  const [x, y, z] = xy(i);
  let best = i, bd = Infinity;
  for (let d = 0; d < 8; d++) {
    const nx = x + DX8[d], ny = y + DY8[d];
    if (!inB(nx, ny, z) || isOpaque(s, idx(nx, ny, z))) continue;
    const q = from ? (ctrW(nx) - from.x) ** 2 + (ctrW(ny) - from.y) ** 2 : d;
    if (q < bd) { bd = q; best = idx(nx, ny, z); }
  }
  return best;
}
// ---- v0.11 CHEM: a sprayer's mist ----
const MILD = new WeakMap();
/** An effect as a sprayer gives it: what helps a step weaker and for longer, what harms as it is. */
function mildOf(e) {
  if (harms(e.aspect)) return e;
  let m = MILD.get(e);
  if (!m) MILD.set(e, (m = { ...e, strength: Math.max(1, (e.strength | 0) - CHEM.mild), ticks: Math.floor(((e.ticks | 0) * CHEM.time) / 100) }));
  return m;
}
/** Who stands in `area` for a mist of `key`: { ours: whom harm would catch, need: ours whom it would help and who have it not }. */
export function lookIn(s, key, area) {
  const l = infoOf(key).effects.filter((e) => FX[e.aspect]), out = { ours: 0, need: 0 };
  for (const [t] of peopleIn(s, new Map(area))) if (own(t) && !deadRef(t)) { out.ours++; if (l.some((e) => !harms(e.aspect) && !fxOf(t.e, e.aspect))) out.need++; }
  return out;
}
/** It breaks at voxel i0: every effect on everyone in reach and on the ground, and a cloud for as long as it hangs there. */
function burst(s, key, i0, o) {
  const info = infoOf(key), how = o.how, mist = how === 'spray', i = mist ? i0 : openBy(s, i0, o.from), r = mist ? CHEM.reach : o.r === undefined ? reachOf(key, how) : o.r;
  const area = mist ? o.area : areaOf(s, i, r), set = new Map(area), hit = peopleIn(s, set), by = o.by;
  const raves = new Set(hit.filter(([t]) => t.e.breakState).map(([t]) => t.e));   // before it takes hold: sleep ends a break
  const c = { key, by, how, pct: o.pct || 100, hurt: o.hurt || 100, ticks: 0, sure: o.sure === true };
  let linger = 15, smoke = 0, n = 0, hurtOwn = null;
  if (o.dm > 0) for (const [t, d] of hit) if (t.k === 'f' && d <= 2) hurtMix(s, t, o.dm, 'blunt', by);
  for (const e0 of info.effects) {
    const e = mist ? mildOf(e0) : e0, F = FX[e.aspect];
    if (!F) continue;
    const st = Math.max(1, Math.min(5, e.strength | 0)), re = mist ? W : o.r === undefined ? radiusOf(e, how) : o.r, on = area.filter((q) => within(q[1], re));
    const world = e.aspect === 'smoke' || e.aspect === 'glow' ? (e.ticks | 0) || Math.floor((e.hours || 0) * 600) || F.linger : F.linger;
    c.ticks = Math.floor((world * c.pct) / 100);
    linger = Math.max(linger, c.ticks);
    if (e.aspect === 'smoke') smoke = 1;
    if (DO[e.aspect] && DO[e.aspect].ground) DO[e.aspect].ground(s, on, st, c);
    for (const [t, d] of hit) {
      if (!within(d, re) || deadRef(t)) continue;
      const mine = own(t);
      if (mine && harms(e.aspect) && by && by.k === 'c' && !o.ord) continue;   // they ran in while it flew: they were warned
      if (e.aspect === 'blast') hurtMix(s, t, Math.max(1, Math.floor((FX.blast.dmg * st * c.hurt * (d <= 1 ? 100 : 60)) / 10000)), 'blunt', by);
      else if (!give(s, t, e, c)) continue;
      n++;
      if (mist && t.k === 'c' && harms(e.aspect) && !t.e.hp.dead) addThought(s, t.e, 'mix_hurt');
      if (mine && harms(e.aspect) && by && by.k === 'c' && by.e !== t.e && !raves.has(t.e)) hurtOwn = hurtOwn || t;
    }
  }
  if (hurtOwn) blame(s, key, by, hurtOwn, o.ord);
  const rec = ensureMix(s);
  rec.cl.push({ id: ++rec.seq, i, r, key, until: s.tick + linger, t: area.map((q) => q[0]).sort((a, b) => a - b), pct: c.pct, by: by ? [by.k, by.e.id] : null, ...(smoke ? { sm: 1 } : {}), ...(mist ? { sp: 1 } : {}) });
  if (rec.cl.length > ALCHF.clouds) rec.cl.shift();
  noteUse(s, key, by, hit.map((q) => q[0]));
  return n;
}
/** Harm done to our own: they remember it, and ordered harm is an attack in the eyes of the law. */
function blame(s, key, by, t, ord) {
  if (t.k === 'c' && !t.e.hp.dead) addThought(s, t.e, 'mix_hurt');
  if (!ord || t.k === 'a') return;
  const [x, y, z] = xy(voxOfRef(t)), who = by.e.name || '', whom = t.e.name || '';
  reportCrime(s, 'assault', by.e, { victim: t.e.id, what: WD.hitOwn.replace('{who}', who).replace('{whom}', whom).replace('{name}', nameOf(key)), worse: deadRef(t) || downRef(t), at: [x, y, z], key: s.tick });
}
function noteUse(s, key, by, hit) {
  let raid = null;
  if (by && by.k === 'f') raid = by.e.raid;
  for (const t of hit) if (raid === null && t.k === 'f') raid = t.e.raid;
  if (raid !== null && raid !== undefined) noteMix(s, raid, nameOf(key));
}

/** Smoke about someone who drank one that smokes: a small cloud and nothing else. */
function puff(s, key, by, i, pct) {
  const rec = ensureMix(s), e = infoOf(key).effects.find((q) => q.aspect === 'smoke'), area = areaOf(s, i, 1);
  DO.smoke.ground(s, area, 1);
  rec.cl.push({ id: ++rec.seq, i, r: 1, key, until: s.tick + Math.max(60, Math.floor(((e.ticks | 0) * pct) / 200)), t: area.map((q) => q[0]).sort((a, b) => a - b), pct, by: [by.k, by.e.id], sm: 1 });
  if (rec.cl.length > ALCHF.clouds) rec.cl.shift();
}
const DELIVERED = Object.freeze({ drink: 'potion', throw: 'flask', shot: 'coated', siege: 'vessel', spray: 'canister' });

// ---- the one way in --------------------------------------------------------------------------------------------------------------------------
export function useMix(s, key, o = {}) {
  const info = infoOf(key), how = o.how;
  if (!info || !DELIVERED[how]) return no('key');
  const why = askMix('whyNot', null, DELIVERED[how], key, how === 'spray' ? 'sprayer' : null);   // it spoils, or makes no sense this way (js/game/colony/alchemy.js)
  if (why || !info.effects.length) return { ok: false, code: 'way', why: why || WD.no.key };
  const by = refOf(s, o.by), tg = refOf(s, o.target), pct = o.pct || 100;
  if (how === 'drink') {
    const t = tg || by;
    if (!t || t.k === 'b') return no('target');
    if (deadRef(t)) return no('dead');
    const raves = !!t.e.breakState;
    let n = 0, bad = false;
    for (const e of info.effects) if (e.aspect !== 'smoke' && give(s, t, e, { key, by, how, pct, hurt: 100, ticks: 0 })) { n++; if (harms(e.aspect)) bad = true; }
    if (info.effects.some((e) => e.aspect === 'smoke')) puff(s, key, by || t, voxOfRef(t), pct);   // the few that smoke and may be drunk: it hangs about them
    if (bad && by && by.k === 'c' && by.e !== t.e && own(t) && !raves) blame(s, key, by, t, true);
    if (by && by.k !== 'f') ensureMix(s).own = 1;
    return { ok: true, hit: n };
  }
  if (how === 'shot') {
    if (!tg) return no('target');
    if (tg.k !== 'b' && deadRef(tg)) return no('dead');
    if (!by || by.k !== 'f') ensureMix(s).own = 1;
    const i = voxOfRef(tg), from = o.from || (by ? posOf(by) : null), to = posOf(tg);
    if (from) fly(s, { key, how, from, to, i, by, t: ALCHF.flight.shot, draw: 1 });
    if (tg.k === 'b') return { ok: true, hit: burst(s, key, i, { how, by, from, pct: Math.floor((pct * ALCHF.shotPct) / 100), hurt: 60, ord: o.ord }) };
    let n = 0;
    const spread = info.effects.some((e) => e.aspect === 'blast' || e.aspect === 'smoke' || e.aspect === 'glow');
    if (spread) n = burst(s, key, i, { how, by, from, pct: Math.floor((pct * ALCHF.shotPct) / 100), hurt: 60, ord: o.ord });
    else {
      const c = { key, by, how, pct: Math.floor((pct * ALCHF.shotPct) / 100), hurt: 60, ticks: 0 };
      for (const e of info.effects) if (!deadRef(tg) && give(s, tg, e, c)) { n++; if (harms(e.aspect) && by && by.k === 'c' && by.e !== tg.e && own(tg)) blame(s, key, by, tg, o.ord); }
      noteUse(s, key, by, [tg]);
    }
    return { ok: true, hit: n };
  }
  if (how === 'spray') {   // v0.11 CHEM (colony/chemistry.js sprayNow)
    if (!o.area || !o.area.length) return no('target');
    ensureMix(s).own = 1;
    return { ok: true, hit: burst(s, key, o.area[0][0], { how, by, pct, area: o.area, sure: o.sure === true }) };
  }
  const i = o.at !== undefined && o.at !== null ? toVox(o.at) : tg ? voxOfRef(tg) : -1;
  if (i < 0) return no('target');
  const r = ensureMix(s);
  if (r.fl.length >= ALCHF.flights) return no('flight');
  if (!by || by.k !== 'f') r.own = 1;
  const [x, y, z] = xy(i), to = { x: ctrW(x), y: ctrW(y), z }, from = o.from || (by ? posOf(by) : to);
  const dist = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) >> 5;
  return { ok: true, id: fly(s, { key, how, from, to, i, by, t: ALCHF.flight.base + dist * ALCHF.flight[how], pct, dm: o.dm | 0, ord: o.ord }) };
}
function fly(s, f) {
  const r = ensureMix(s);
  if (r.fl.length >= ALCHF.flights) { if (f.draw) return -1; r.fl.shift(); }
  const e = { id: ++r.seq, key: f.key, how: f.how, x0: f.from.x | 0, y0: f.from.y | 0, x1: f.to.x | 0, y1: f.to.y | 0, z: f.to.z | 0, i: f.i, t0: s.tick, t1: s.tick + f.t, r: f.draw ? 0 : reachOf(f.key, f.how), by: f.by ? [f.by.k, f.by.e.id] : null };
  if (f.draw) e.draw = 1;
  if (f.pct && f.pct !== 100) e.pct = f.pct;
  if (f.dm) e.dm = f.dm;
  if (f.ord) e.ord = 1;
  r.fl.push(e);
  return e.id;
}

// ---- the tick ------------------------------------------------------------------------------------------------------------------------------------
function landStep(s, r) {
  let any = false;
  for (const f of r.fl) if (s.tick >= f.t1) { any = true; break; }
  if (!any) return;
  const down = r.fl.filter((f) => s.tick >= f.t1);
  r.fl = r.fl.filter((f) => s.tick < f.t1);
  for (const f of down) if (!f.draw && infoOf(f.key)) burst(s, f.key, f.i, { how: f.how, by: refOf(s, f.by), from: { x: f.x0, y: f.y0 }, pct: f.pct || 100, hurt: f.how === 'siege' ? 150 : 100, dm: f.dm | 0, ord: f.ord });
}
function cloudStep(s, r) {
  let gone = false;
  for (const c of r.cl) {
    if (s.tick >= c.until) { gone = true; continue; }
    const info = infoOf(c.key);
    if (!info) continue;
    let set = null;
    for (const e0 of info.effects) {
      const e = c.sp ? mildOf(e0) : e0, F = FX[e.aspect];
      if (!F || !F.every || (s.tick + c.id) % F.every || s.tick + F.every > c.until) continue;
      if (!set) set = peopleIn(s, new Map(c.t.map((i) => [i, 0])));
      const side = c.by ? c.by[0] === 'f' : null, mine = (t) => (side ? t.k === 'f' : own(t));   // null: nobody threw it
      for (const [t] of set) if (!deadRef(t) && !(fxOf(t.e, e.aspect)) && (side === null || (F.harm ? !mine(t) : mine(t)))) give(s, t, e, { key: c.key, by: refOf(s, c.by), how: 'cloud', pct: c.pct, hurt: 100, ticks: 0 });
    }
  }
  if (gone) r.cl = r.cl.filter((c) => s.tick < c.until);
}
function bodyStep(s, r) {
  let gone = false;
  for (const o of r.on.slice()) {   // a copy: a death on the way takes its entry off the list (clearMix)
    const t = byId(s, o[0], o[1]), h = t && bodyOf(t.e);
    if (!t || deadRef(t) || !h.mx) { if (h && h.mx) delete h.mx; gone = true; continue; }
    for (const x of h.mx.slice()) {
      if (!h.mx || !h.mx.includes(x)) continue;
      if (s.tick >= x[1]) { h.mx.splice(h.mx.indexOf(x), 1); ended(s, t, x); continue; }
      const n = s.tick - x[6];
      if (x[0] === 'fire') { if (n > 0 && n % FX.fire.burnEvery === 0) hurtMix(s, t, FX.fire.dmg * x[2], 'burn', x[5] >= 0 ? byId(s, 'c', x[5]) : null); }
      else if (x[0] === 'frost') { if (!x[3] && x[2] >= FX.frost.holdFrom && n >= FX.frost.freezeAfter) { x[3] = 1; hold(s, t); } }
      else if (x[0] === 'change') hop(s, t, x);
      else if (x[0] === 'sleep' && x[3] && t.k === 'c') satisfy(t.e, 'rest', FX.sleep.rest);
      if (deadRef(t)) break;
    }
    if (deadRef(t) || !h.mx) { gone = true; continue; }
    if (!h.mx.length) { delete h.mx; gone = true; continue; }
    if (t.k !== 'f' && heldMix(t.e)) { hold(s, t); if (t.k === 'a') t.e.st.until = s.tick + 100; }
  }
  if (gone) r.on = r.on.filter((o) => { const t = byId(s, o[0], o[1]), h = t && bodyOf(t.e); return !!h && !!h.mx && !deadRef(t); });
}
function groundStep(s, r) {
  const walk = s.tick % ALCHF.lightEvery === 0;   // carried lights move together: one pass of the light map for all of them
  for (let k = r.li.length - 1; k >= 0; k--) {
    const l = r.li[k];
    if (s.tick >= l[3]) { r.li.splice(k, 1); s.rt.dirty.light = true; continue; }
    const c = walk && l[4] >= 0 ? colById(s, l[4]) : null, i = c ? voxOfPos(c) : l[0];
    if (i !== l[0]) { l[0] = i; s.rt.dirty.light = true; }
  }
  for (let k = r.ch.length - 1; k >= 0; k--) if (s.tick >= r.ch[k][2]) { r.ch.splice(k, 1); s.rt.dirty.temperature = true; }
  if (!r.ice.length) return;
  const winter = worldRec(s).frozen >= 0;
  for (let k = 0; k < r.ice.length; k++) if (s.tick >= r.ice[k][1]) { const i = r.ice[k][0]; r.ice.splice(k--, 1); if (!winter && s.L.terrain[i] === TER.ICE && !r.ice.some((q) => q[0] === i)) setTerrain(s, i, TER.SHALLOW); }
}
/** Tick system (slot 'combat'): what flew lands, clouds work, effects end. Nothing at all in a hold that never used a mixture. */
export function mixSystem(s) {
  const r = mixRec(s);
  if (!r) { if (s.tick % 20 === 0 && s.foes.length) foesThrow(s); return; }
  if (!workHooks().speed.mix) hurryHands();
  if (r.fl.length) landStep(s, r);
  if (r.cl.length) cloudStep(s, r);
  if (r.on.length) bodyStep(s, r);
  if (r.li.length || r.ch.length || r.ice.length) groundStep(s, r);
  if (s.tick % 20 === 0 && s.foes.length) foesThrow(s);
  if (s.tick % 200 === 0) {   // someone back from the road with something still on them
    for (const c of s.col) if (c.hp.mx && !c.hp.dead) listOn(s, { k: 'c', e: c });
    for (const a of s.anim) if (a.hp && a.hp.mx) listOn(s, { k: 'a', e: a });
  }
}
// Slowed and hurried walkers: a slowed one's path is lifted off it for every other step, a hurried one takes one more.
const STASH = [];
function beforeWalk(s) {
  const r = mixRec(s);
  if (!r || !r.on.length) return;
  for (const o of r.on) {
    if (o[0] !== 'c' && o[0] !== 'a') continue;
    const t = byId(s, o[0], o[1]);
    if (!t || !t.e.path) continue;
    if (heldMix(t.e)) { t.e.path = null; continue; }
    if (speedMix(t.e) < 100 && (s.tick & 1)) { STASH.push([t.e, t.e.path]); t.e.path = null; }
  }
}
function afterWalk(s) {
  while (STASH.length) { const [e, p] = STASH.pop(); if (!e.path) e.path = p; }
  const r = mixRec(s);
  if (!r || !r.on.length || !(s.tick & 1)) return;
  for (const o of r.on) {
    if (o[0] !== 'c' && o[0] !== 'a') continue;
    const t = byId(s, o[0], o[1]);
    if (t && t.e.path && t.e.path.i >= 0 && speedMix(t.e) > 100) followPath(s, t.e, SIDE.COL);
  }
}

let hooksOn = false;
/** Tick systems, toils and the haste of hands (idempotent; js/game/threat/index.js calls it). */
export function installMixWorld() {
  const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
  if (!has('combat', 'mix')) registerSystem('combat', 'mix', mixSystem, 40);
  if (!has('movement', 'mix-pre')) registerSystem('movement', 'mix-pre', beforeWalk, -20);
  if (!has('movement', 'mix-post')) registerSystem('movement', 'mix-post', afterWalk, 5);
  if (hooksOn) return;
  hooksOn = true;
  registerToil('mixHeld', (s, col) => (heldMix(col) ? RUN : NEXT));
}
// Quick hands under haste. Others wrap the same hook (disease.js), so this one may sit twice in the chain: it counts once.
let inside = false;
function hurryHands() {
  const base = workHooks().speed;
  if (base.mix) return;
  const speed = (s, col, toil) => {
    if (inside || !col.hp.mx || !fxOf(col, 'haste')) return base(s, col, toil);
    inside = true;
    try { return Math.floor((base(s, col, toil) * FX.haste.workPct) / 100); } finally { inside = false; }
  };
  setWorkHooks({ speed: Object.assign(speed, base, { mix: true }) });
}
