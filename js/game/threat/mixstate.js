// v0.10.3 THROW: what a mixture is doing to someone, as small reads (owner THROW; behind ALCH2, js/game/core/flags.js).
// A leaf: it imports only the grid and the numbers, so health, movement, blows, morale, light and temperature can ask
// without an import cycle. js/game/threat/alchfight.js is the only writer.
//
// Saved state (json that travels whole; nothing is made until a mixture is first used, so an untouched hold hashes as before)
//   entity.hp.mx  [[aspect, until, strength, held 0/1, key, by, from, gx, gy]] on a colonist, a foe or an animal (hp is json on
//                 all three), and on a guest's plain.hp. held: it cannot act (asleep, frozen fast, changed). by: a colonist's
//                 id or -1. from: the tick it began. gx, gy: the tile a changed one hops to (-1: none).
//   entity.hp.mxT the tick before which a thrower does not throw again
//   s.colony.alchw  (alchfight.js) { v, seq, on [[kind, id]], fl [flight], cl [cloud], li [[voxel, level, r, until]],
//                 ch [[voxel, heat, until]], ice [[voxel, until]], load [[bldId, key]], mag [[bldId, bundle]], ... }
// Presence is enough: alchfight.js drops an entry on the tick it ends, so a read needs no clock.

import { W, H, PLANE, tileOfW } from '../core/grid.js';
import { FX, SHAPES, ALCHF } from '../../data/alchfight.js';

/** The hp record that holds an entity's effects (a guest is a plain record with the colonist in `plain`). */
export const bodyOf = (e) => (!e ? null : (e.plain ? e.plain.hp : e.hp) || null);
const mxOf = (e) => { const b = bodyOf(e); return b && b.mx && b.mx.length ? b.mx : null; };
/** The entry of one effect on e, or null. */
export function fxOf(e, aspect) { const m = mxOf(e); if (m) for (const x of m) if (x[0] === aspect) return x; return null; }
/** What is working on a colonist, foe, animal or guest now: [{ aspect, until, strength, held, key }]. */
export function effectsOn(e) {
  const m = mxOf(e);
  return m ? m.map((x) => ({ aspect: x[0], until: x[1], strength: x[2], held: x[3] === 1, key: x[4] || null })) : [];
}
/** Asleep, frozen fast or changed: it does nothing. */
export function heldMix(e) { const m = mxOf(e); if (m) for (const x of m) if (x[3] === 1) return true; return false; }
export const isChanged = (e) => !!fxOf(e, 'change');
/** What e looks like while it is changed: 'hare' | 'hen' | 'frog' | 'piglet' (by its id). */
export const shapeOf = (e) => SHAPES[(((e.id | 0) % SHAPES.length) + SHAPES.length) % SHAPES.length];
/** Pain a healing mixture holds back, in wound points. */
export function easeOf(e) { const x = fxOf(e, 'heal'); return x ? x[2] * FX.heal.ease : 0; }
/** The percent of a blow that gets through: less with stoneskin, more where acid ate the armour (100 with neither). */
export function guardMix(e) {
  const m = mxOf(e);
  if (!m) return 100;
  let p = 100;
  for (const x of m) {
    if (x[0] === 'stoneskin') p = Math.floor((p * (100 - Math.min(FX.stoneskin.guardMax, FX.stoneskin.guardPct * x[2]))) / 100);
    else if (x[0] === 'acid') p = Math.floor((p * (100 + FX.acid.softPct * x[2])) / 100);
  }
  return p;
}
/** Movement percent: haste, or the slow of frost (100 with neither). A held one does not walk at all. */
export function speedMix(e) {
  const m = mxOf(e);
  if (!m) return 100;
  for (const x of m) { if (x[0] === 'haste') return FX.haste.movePct; if (x[0] === 'frost') return FX.frost.slowPct; }
  return 100;
}
/** Ticks between blows after haste or frost. */
export function everyMix(e, every) { const p = speedMix(e); return p === 100 ? every : Math.max(4, Math.floor((every * 100) / p)); }
/** Morale a fear mixture takes away. */
export function dreadMix(e) { const x = fxOf(e, 'fear'); return x ? x[2] * FX.fear.morale : 0; }
/** Someone struck wakes up, whoever struck them. */
export function wakeMix(e) { const m = mxOf(e); if (m) for (const x of m) if (x[0] === 'sleep') { x[1] = 0; x[3] = 0; } }

// ---- the world record -------------------------------------------------------------------------------------------------------
/** The record of mixtures in the world, or null while none was ever used. */
export const mixRec = (s) => (s && s.colony && s.colony.alchw) || null;
const voxOf = (e) => (e.plain ? e.at : (e.z | 0) * PLANE + Math.max(0, Math.min(H - 1, tileOfW(e.y))) * W + Math.max(0, Math.min(W - 1, tileOfW(e.x))));
/** Is e standing in smoke from a mixture? */
export function inSmoke(s, e) {
  const r = mixRec(s);
  if (!r || !r.cl.length) return false;
  let i = -1;
  for (const c of r.cl) {
    if (!c.sm) continue;
    if (i < 0) i = voxOf(e);
    if (c.t.includes(i)) return true;
  }
  return false;
}
/** Smoke hides b from a unless they are nearly touching, or b glows. Walls are the line of sight's business. */
export function hiddenMix(s, a, b) {
  const r = mixRec(s);
  if (!r || !r.cl.length) return false;
  const near = FX.smoke.seeTiles * 32, dx = a.x - b.x, dy = a.y - b.y;
  if (dx * dx + dy * dy <= near * near || fxOf(b, 'glow')) return false;
  return inSmoke(s, b) || inSmoke(s, a);
}
/** What smoke, frost and glow leave of a shot's chance to land, in percent points to multiply (100: nothing changes). */
export function aimMix(s, a, b) {
  const lit = fxOf(b, 'glow') ? 100 + FX.glow.aim : 100;
  const r = mixRec(s);
  if (!r || !r.cl.length || lit > 100) return lit;
  return inSmoke(s, b) || inSmoke(s, a) ? FX.smoke.aimPct : 100;
}
/** Lights that mixtures left: [[voxel, level, radius, until]] (js/game/world/light.js). */
const NONE = Object.freeze([]);
export function mixLights(s) { const r = mixRec(s); return r && r.li ? r.li : NONE; }
/** Cold that frost left indoors: [[voxel, heat, until]] (js/game/world/temperature.js). */
export function mixChills(s) { const r = mixRec(s); return r && r.ch ? r.ch : NONE; }
/** Is f too great for a change, a sleep or a freeze to hold it long? */
export const isGreat = (f, elite = false) => !!f && (elite || !!(f.st && f.st.lead) || (f.nem !== null && f.nem !== undefined) || (!!f.hp && (f.hp.max | 0) >= ALCHF.beastHp));
