// v0.9 WSH: the one wear helper for the work side (owner WSH). The item helper is CMB's js/game/threat/wear.js (the single
// source: an item's wear is 100 - hp, absent hp = like new); this module re-exports it and adds what the workshops need:
// wear bands and how well a piece works at its wear, and furniture wear (finished buildings carry no item hp, so their
// wear lives in the WORKSHOP2 record: s.colony.wsh2.bw { <buildingId>: [wear, defId] }, created lazily; a row whose
// def no longer matches the building is stale and reads as 0).
//   wearBand(w)          0 sound (< 25), 1 used (< wearAt), 2 worn (< badAt), 3 badly worn (< breakAt), 4 broken
//   workPct(w)           how well a piece works at wear w (WORKSHOP2.workPct by band: 100, 100, 90, 70, 0)
//   furnWear(s, b)       0-100 for a finished building (0 when it has no row)
//   setFurnWear(s, b, w) sets it (0 removes the row); returns the new wear
// Pure helpers: nothing here runs on its own.

import { wearOf, setWear, addWear, needsRepair } from '../threat/wear.js';
import { WORKSHOP2 } from '../../data/workshops2.js';

export { wearOf, setWear, addWear, needsRepair };

const clamp = (v) => Math.max(0, Math.min(100, v | 0));
/** Wear band 0-4: sound, used, worn, badly worn, broken. */
export function wearBand(w) {
  w = clamp(w);
  if (w >= WORKSHOP2.breakAt) return 4;
  if (w >= WORKSHOP2.badAt) return 3;
  if (w >= WORKSHOP2.wearAt) return 2;
  return w >= 25 ? 1 : 0;
}
/** Percent a piece works at its wear (a broken piece: 0). */
export const workPct = (w) => WORKSHOP2.workPct[wearBand(w)];
/** Is wear w broken? */
export const isBroken = (w) => clamp(w) >= WORKSHOP2.breakAt;

/** The furniture wear table, or null (never created by a read). */
const table = (s) => (s && s.colony && s.colony.wsh2 && s.colony.wsh2.bw) || null;
/** Wear 0-100 of a finished building (furniture). */
export function furnWear(s, b) {
  const t = table(s);
  if (!t || !b) return 0;
  const r = t[b.id];
  return r && r[1] === b.def ? clamp(r[0]) : 0;
}
/** Set a building's wear (needs the WORKSHOP2 record: repair.js ensureRec). Returns the new wear. */
export function setFurnWear(s, b, w) {
  const rec = s.colony.wsh2;
  if (!rec || !b) return 0;
  if (!rec.bw) rec.bw = {};
  w = clamp(w);
  if (w <= 0) delete rec.bw[b.id];
  else rec.bw[b.id] = [w, b.def];
  return w;
}
