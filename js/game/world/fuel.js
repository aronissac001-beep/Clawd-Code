// Fuel for lights and fires (owner B; doc 7.7, 8.4, 3.6, 12.3; Stage 1b; v0.6.2: no Hearth).
//
//   A finished building whose def has `light.fuel: { k, perDay }` burns fuel while lit: the Great
//   fire (8 wood a day), braziers (6), campfires (4) and torch sconces (2). Fuel is stored in TICKS OF
//   BURN left (an integer) on the building (b.fuel); an old save's Hearth fuel moved there on load
//   (colony/centre.js migrateHearth). One unit of fuel item k gives
//   TICKS_PER_DAY * FUEL.value[k] / perDay ticks (wood = 1; charcoal = 2, so "10 wood or 5 charcoal").
//   A building with no fuel left is cold: no light (lightOf), no heat (temperature.js). Buildings with a light but no `fuel` field (lumen lamps) always shine.
//
//   Rules are ON from Stage 1b (installSim passes installWorld({ fuel: true })). With them off (the
//   Stage 1a sandbox) every light shines and nothing burns, exactly as in 1a.
//
//   Burn: fuelSystem (tick slot 'fire') runs every FUEL.every ticks and takes FUEL.every ticks of burn
//   from every fuelled building in id order. A building that
//   goes cold, and one refuelled from cold, sets the light and temperature flags (C13: rt.light and
//   rt.heat are pure functions of the saved fuel fields) and emits 'fuelOut' / nothing.
//   New buildings: BUS.built gives a finished fuelled light its first load (FUEL.builtDays).
//
//   API for E's Refuel giver (Haul work type, 5.1) and I's cards / alerts:
//     fuelEnabled()                 rules on?
//     usesFuel(s, b)                does b burn fuel (rules on, a fuelled light)?
//     fuelTicks(s, b), fuelCap(s, b)  burn left and the most it holds (FUEL.capDays)
//     fuelDays(s, b)                burn left in game days (a float, for display)
//     isBurning(s, b)               finished and (no fuel needed or fuel left)
//     acceptsFuel(s, b, k)          item kind k can fuel b (b's own kind, charcoal or coal)
//     fuelKinds(b)                  kinds a refueller fetches, in order (own kind, then FUEL.fallback)
//     needsRefuel(s, b)             below FUEL.refuelBelowDays (the giver's trigger, 8.4)
//     fuelWanted(s, b, k?)          { k, n } units to fill it to the cap, or null
//     addFuel(s, b, k, n)           puts up to n units in (never past the cap); returns the units used
//     refuelTargets(s)              ids of buildings that need refuel, in id order (the giver's candidates)
//     fuelStockDays(s)              days the stored fuel and the fuel in place keep every fuelled light burning
//                                   (99 with none): the Hold card's supplies line

import { TICKS_PER_DAY } from '../core/time.js';
import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { emit } from '../core/events.js';
import { structDef, itemDefOf } from './defs.js';
import { LIGHTS2 } from '../core/flags.js';

// ---- v0.8 LIT: no light needs fuel (LIGHTS2) ----
// While LIGHTS2 is on, a light that is not also a heat source (no `heat` in its row) has no fuel spec: it burns
// nothing, is never refuelled, gets no first load, and shines while finished (isBurning). Its stored b.fuel is left as
// it is (ignored, not deleted), so turning the flag off again gives back exactly the old state. A light that is also a
// heat source keeps its fuel rules for its heat; light.js lightOf lets its light shine without fuel. Traps keep their
// own use of b.fuel (defence/traps.js): with LIGHTS2 the burn no longer touches it, and an ember pit glows while it flares.
let lights2Forced = null;
/** Force LIGHTS2 on or off (tests, ?lights2=1); null goes back to the flags.js value. */
export function setLights2(v) { lights2Forced = v === null || v === undefined ? null : !!v; }
/** Is LIGHTS2 on? */
export const lights2On = () => (lights2Forced === null ? LIGHTS2 === true : lights2Forced);
/** LIGHTS2: does b's def give light only (a light row with no heat)? Such a light needs no fuel. */
export function lightOnly(b) {
  const d = b && structDef(b.def);
  return !!d && !!d.light && !(d.heat > 0);
}

/** Tuning (moves to balance.js WORLD with G). */
export const FUEL = Object.freeze({
  every: 60,            // burn cadence in ticks
  capDays: 3,           // days of burn a light holds
  refuelBelowDays: 2,   // haulers refuel below this (8.4)
  builtDays: 1,         // a newly finished light comes with one day of fuel
  value: Object.freeze({ wood: 1, charcoal: 2, coal: 2 }), // units of the def's fuel kind per item
  // F-sim (H-play 2): what a refueller fetches when the def's own kind (wood) has no reachable stack, in order.
  // Wood stays first, so a hold with wood burns exactly what it did; coal is last (the smelters want it).
  fallback: Object.freeze(['charcoal', 'coal']),
});
/** The kinds a refueller may fetch for b, in order: the def's own kind, then FUEL.fallback. */
export function fuelKinds(b) {
  const f = fuelSpec(b);
  if (!f) return [];
  const out = [f.k];
  for (const k of FUEL.fallback) if (k !== f.k && ticksPerUnit(b, k) > 0) out.push(k);
  return out;
}

let rulesOn = false;
/** Turn the fuel rules on or off (installWorld({ fuel })). */
export function setFuelRules(on) { rulesOn = !!on; }
export const fuelEnabled = () => rulesOn;

/** The def's fuel spec { k, perDay } or null. */
export function fuelSpec(b) {
  const d = b && structDef(b.def);
  if (!(d && d.light && d.light.fuel && d.light.fuel.perDay > 0)) return null;
  if (lights2On() && !(d.heat > 0)) return null;   // v0.8 LIT: a light-only row burns nothing
  return d.light.fuel;
}
export const usesFuel = (s, b) => rulesOn && !!b && b.st === 'done' && !!fuelSpec(b);
export const fuelTicks = (s, b) => b.fuel | 0;
function setTicks(s, b, v) { b.fuel = v; }
export const fuelCap = () => FUEL.capDays * TICKS_PER_DAY;
export const fuelDays = (s, b) => fuelTicks(s, b) / TICKS_PER_DAY;
export const isBurning = (s, b) => !!b && b.st === 'done' && (!usesFuel(s, b) || fuelTicks(s, b) > 0);

/** Ticks of burn one unit of item k gives building b (0 when k cannot fuel it). */
export function ticksPerUnit(b, k) {
  const f = fuelSpec(b);
  if (!f || !k) return 0;
  const v = k === f.k ? (FUEL.value[k] || 1) : (FUEL.value[k] || 0);
  if (!v || !itemDefOf(k)) return 0;
  return Math.floor((TICKS_PER_DAY * v) / f.perDay);
}
export const acceptsFuel = (s, b, k) => usesFuel(s, b) && ticksPerUnit(b, k) > 0;
export const needsRefuel = (s, b) => usesFuel(s, b) && fuelTicks(s, b) < FUEL.refuelBelowDays * TICKS_PER_DAY;

/** Units of k (default: the def's own fuel kind) that fill b to its cap, or null when not needed. */
export function fuelWanted(s, b, k = null) {
  if (!needsRefuel(s, b)) return null;
  const kind = k || fuelSpec(b).k, per = ticksPerUnit(b, kind);
  if (!per) return null;
  const n = Math.floor((fuelCap() - fuelTicks(s, b)) / per);
  return n > 0 ? { k: kind, n } : null;
}

const coldChanged = (s) => { s.rt.dirty.light = true; s.rt.dirty.temperature = true; };

/** Put up to n units of k into b (never past the cap). Returns the units used (0 when it cannot take any). */
export function addFuel(s, b, k, n) {
  if (!usesFuel(s, b)) return 0;
  const per = ticksPerUnit(b, k);
  if (!per || n <= 0) return 0;
  const have = fuelTicks(s, b), room = Math.floor((fuelCap() - have) / per);
  const used = Math.min(n | 0, room);
  if (used <= 0) return 0;
  setTicks(s, b, have + used * per);
  if (have <= 0) coldChanged(s);
  return used;
}

/** Ids of finished buildings below the refuel threshold, in id order. */
export function refuelTargets(s) {
  const out = [];
  if (!rulesOn) return out;
  for (const b of s.bld) if (b && needsRefuel(s, b)) out.push(b.id);
  return out;
}
/** Days the free stored fuel and the fuel already in place keep every finished fuelled light burning (99 with none). */
export function fuelStockDays(s) {
  let per = 0, have = 0;
  for (const b of s.bld) {
    const f = b && b.st === 'done' ? fuelSpec(b) : null;
    if (!f) continue;
    per += f.perDay; have += (fuelTicks(s, b) / TICKS_PER_DAY) * f.perDay;
  }
  if (per <= 0) return 99;
  for (const it of s.items) if (it && !it.f && (it.holder === null || it.holder === undefined) && FUEL.value[it.k]) have += it.n * FUEL.value[it.k];
  return Math.min(99, have / per);
}
/** @deprecated v0.6.2 (no Hearth): the Hold card's old name for fuelStockDays (the UI text pass moves it). */
export const hearthFuelDays = fuelStockDays;

/** The burn (tick slot 'fire'). */
export function fuelSystem(s) {
  if (!rulesOn || s.tick % FUEL.every !== 0) return;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || !fuelSpec(b)) continue;
    const t = fuelTicks(s, b);
    if (t <= 0) continue;
    const nt = t > FUEL.every ? t - FUEL.every : 0;
    setTicks(s, b, nt);
    if (nt === 0) { coldChanged(s); emit(s, 'fuelOut', { bId: b.id, def: b.def }); }
  }
}

/** BUS.built: a newly finished fuelled light comes with its first load. */
function onBuilt(s, b) {
  if (!usesFuel(s, b) || fuelTicks(s, b) > 0) return;
  setTicks(s, b, Math.min(fuelCap(), FUEL.builtDays * TICKS_PER_DAY));
  coldChanged(s);
}

export function installFuel() {
  if (!BUS.built.includes(onBuilt)) BUS.built.push(onBuilt);
  if (!tickSystems().some((x) => x.slot === 'fire' && x.name === 'fuel')) registerSystem('fire', 'fuel', fuelSystem, 0);
}
