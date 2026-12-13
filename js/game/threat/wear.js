// v0.9 CMB: armour wear and the shared 'wear' helper (owner CMB; behind COMBAT2, js/game/core/flags.js).
//
// The shared helper (for the workshop step's repair and anyone else): every item already carries hp 0-100 (100 new,
// absent = 100; work/items.js deterioration lowers it). Its wear is 100 - hp:
//   wearOf(b)        0 (like new) .. 100 (broken) for a stack, a worn piece (col.gear.slots.*: a Bundle) or null (0)
//   needsRepair(b)   wear >= COMBAT2.wear.repairAt (40): the piece is flagged for repair
//   setWear(b, w)    sets the wear (clamped 0-100) on an object piece; returns the new wear (repair: setWear(b, 0))
//   addWear(b, n)    adds n wear; returns true when the piece is now broken (wear >= breakAt)
//   wornGear(s)      [{ colId, slot, k, wear }] every worn piece flagged for repair, colonists by id, slots in order
// A plain string slot (an item kind, older tests) has no hp and never wears.
//
// Armour (COMBAT2 on; js/game/threat/fight.js): a blocked blow (one whose damage worn armour cut) wears each piece that
// covered the struck part by perBlockPct of the damage it stopped (a shield x shieldPct). A piece protects
// floorPct + (100 - floorPct) x (100 - wear) / 100 percent of its armour, so worn gear guards less, and at wear 100 it
// breaks: it leaves the slot and is gone (the battle report names it). Flag off: nothing here runs.

import { COMBAT2 as COMBAT2_ON } from '../core/flags.js';
import { COMBAT2 } from '../../data/combat2.js';

let FORCE = null;
/** Is COMBAT2 on (the flag, or a test or debug override)? */
export const combat2On = () => (FORCE === null ? COMBAT2_ON : FORCE);
/** Tests and ?combat2=1: force on (true) or off (false); null follows the flag. */
export function setCombat2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { if (new URLSearchParams(location.search).get('combat2') === '1') setCombat2(true); } catch (_) { /* no URL */ }
}

const W2 = COMBAT2.wear;
const clamp = (v) => Math.max(0, Math.min(100, v | 0));
/** Wear 0-100 of an item, stack or worn piece (100 - hp; no hp = like new). */
export function wearOf(b) {
  if (!b || typeof b !== 'object') return 0;
  const hp = b.hp === undefined || b.hp === null ? 100 : b.hp;
  return clamp(100 - hp);
}
export const needsRepair = (b) => wearOf(b) >= W2.repairAt;
/** Set the wear of an object piece (clamped); returns the new wear. */
export function setWear(b, w) {
  if (!b || typeof b !== 'object') return 0;
  b.hp = 100 - clamp(w);
  return wearOf(b);
}
/** Add n wear; true when the piece is now broken. */
export function addWear(b, n) {
  if (!b || typeof b !== 'object' || n <= 0) return false;
  return setWear(b, wearOf(b) + n) >= W2.breakAt;
}
/** The share (percent) of its armour a piece still gives at its wear. */
export const wearArmourPct = (b) => W2.floorPct + Math.floor(((100 - W2.floorPct) * (100 - wearOf(b))) / 100);

const SLOTS = Object.freeze(['head', 'body', 'outer', 'feet', 'hands', 'weapon']);
/** Every worn piece flagged for repair (colonists in s.col order by id; slots in a fixed order). */
export function wornGear(s) {
  const out = [];
  const cols = s.col.slice().sort((a, b) => a.id - b.id);
  for (const c of cols) {
    const sl = c.gear && c.gear.slots;
    if (!sl || (c.hp && c.hp.dead)) continue;
    for (const slot of SLOTS) { const b = sl[slot]; if (b && typeof b === 'object' && needsRepair(b)) out.push({ colId: c.id, slot, k: b.k, wear: wearOf(b) }); }
  }
  return out;
}
