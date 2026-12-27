// The hold centre (v0.6.2, the Hearth removal; owner A for the state).
//
// There is no special Hearth any more: a hold has a centre, the tile its systems anchor to (the camera start, the
// side a door opens to, where arrivals and visitors walk, where raiders aim, the forage and chop rings, claims, the
// Ruin view, trade drops and the offices). It is saved on the colony record as `centre: { x, y, z }`, written once
// at founding (the founding site's middle) and by the old-save migration below (the old Hearth's middle).
//
//   holdCentre(s)        -> [x, y, z]  the centre tile; a hold with no centre reads the map's middle on its surface
//   centrePlaza(s)       -> { x, y, z } the 3 x 3 founding plaza's corner (an old Hearth's x, y)
//   holdCentreBelow(s)   -> [x, y, z]  two tiles south of the centre (where the old code stood people "below the Hearth")
//   setHoldCentre(s, x, y, z)          write it (founding, the migration; a later meeting-point building may move it)
//   migrateHearth(s)     -> bool       the old-save sub-migration (every load path: save/colonysave.js finish)
//
// migrateHearth: an old hold's Hearth building stays where it stands as an ordinary Great fire (the same structure
// id 'hearth', now plain warmth and light that burns wood like a brazier), its fuel moves from colony.hearth.fuel onto
// the building (b.fuel), the centre is set to its middle, colony.hearth is deleted and the hearth_lit / hearth_cold
// thoughts are dropped. It never touches colonists' health or the fall clock, so it can never cause a fall.
// Idempotent: a hold with no colony.hearth is left alone. Deterministic: no draw.

import { W, H, zS } from '../core/grid.js';
import { markClaimsDirty } from '../world/claims.js';

/** The centre tile [x, y, z]. */
export function holdCentre(s) {
  const c = s && s.colony && s.colony.centre;
  if (c && Number.isInteger(c.x) && Number.isInteger(c.y)) return [c.x, c.y, c.z | 0];
  // an unmigrated record (tests that build a colony by hand): an old Hearth building still counts
  const h = s && s.colony && s.colony.hearth;
  const hb = h && Number.isInteger(h.id) && s.bld ? s.bld[h.id] : null;
  if (hb) return [hb.x + 1, hb.y + 1, hb.z | 0];
  return [(s && s.w ? s.w : W) >> 1, (s && s.h ? s.h : H) >> 1, s && (s.d || 1) > 1 ? (s.zS | 0) : zS];
}
/** The 3 x 3 founding plaza round the centre: { x, y, z } of its top-left corner (where an old Hearth stood). */
export function centrePlaza(s) { const [x, y, z] = holdCentre(s); return { x: x - 1, y: y - 1, z }; }
/** Two tiles south of the centre (the old "below the Hearth" spot: a gathering point clear of a fire there). */
export function holdCentreBelow(s) { const [x, y, z] = holdCentre(s); return [x, y + 2, z]; }
/** Which side of the hold a tile lies on: 'n', 'ne' ... 'nw', or 'mid' close by the centre. */
export function sideKey(s, x, y) {
  const [cx, cy] = holdCentre(s), dx = x - cx, dy = y - cy, ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < 4) return 'mid';
  return (ay * 5 > ax * 2 ? (dy < 0 ? 'n' : 's') : '') + (ax * 5 > ay * 2 ? (dx > 0 ? 'e' : 'w') : '');
}
/** Which of several of its kind building b is, for its name: { side, n }, n = 0 when it is the only one on that side, else 1, 2 ...
 *  in the order they were planned; null when the hold has no other. The cards and the control desk both name by this. */
export function whichOf(s, b) {
  let more = false, n = 0, before = 0, side = null;
  for (const o of s.bld) {
    if (!o || o === b || o.def !== b.def) continue;
    more = true;
    if (side === null) side = sideKey(s, b.x, b.y);
    if (sideKey(s, o.x, o.y) === side) { n++; if (o.id < b.id) before++; }
  }
  return more ? { side, n: n ? before + 1 : 0 } : null;
}
/** Write the centre. */
export function setHoldCentre(s, x, y, z = 0) {
  s.colony.centre = { x: x | 0, y: y | 0, z: z | 0 };
  if (s.rt) { markClaimsDirty(s); if (s.rt.dirty) s.rt.dirty.light = true; }
}

const OLD_THOUGHTS = new Set(['hearth_lit', 'hearth_cold']);

/** The old-save sub-migration (see the header). Returns true when it changed s. */
export function migrateHearth(s) {
  const c = s && s.colony;
  if (!c || !('hearth' in c)) return false;
  const h = c.hearth || {};
  const hb = Number.isInteger(h.id) && s.bld ? s.bld[h.id] : null;
  if (hb && hb.def === 'hearth') {
    if (!c.centre) setHoldCentre(s, hb.x + 1, hb.y + 1, hb.z | 0);
    if ((h.fuel | 0) > 0 && !(hb.fuel > 0)) hb.fuel = h.fuel | 0;
    if ((hb.lvl | 0) > 1) hb.lvl = 1;
    if (hb.need && Object.keys(hb.need).length) { hb.need = {}; hb.got = {}; hb.work = 0; }   // an upgrade under way: the Great fire has no levels
  } else if (!c.centre) {
    const [x, y, z] = holdCentre(s);
    setHoldCentre(s, x, y, z);
  }
  delete c.hearth;
  for (const col of s.col || []) {
    if (!col || !Array.isArray(col.thoughts)) continue;
    for (let k = col.thoughts.length - 1; k >= 0; k--) { const t = col.thoughts[k]; if (Array.isArray(t) && OLD_THOUGHTS.has(t[0])) col.thoughts.splice(k, 1); }
  }
  return true;
}
