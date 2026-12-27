// The Works era's art (owner D; EMBERCROWN-CITY.md 8.2, 8.4; step C8.6). Baked pixel frames only (R4 G19): every
// drawer runs once per sprite bake, never per frame, and uses the 38-colour palette as it stands.
//
//   POWER_ARTS   [def id, base, tint, w, h] for the C8.1 structure rows (kit2.js carries them to keys.js through
//                CHAIN_ARTS, which registers struct.<id>); two bases: `powerwork` (low pieces) and `powerhall` (houses
//                and the clock tower, which rise higher above their footprint)
//   POWER_ITEMS  the C8.1 Works items drawn as item.<kind> (kit2.js `vessels` base dispatches here by key)
//   TURN_KEYS    the struct keys that turn: each bakes exactly 2 frames, o.n & 1 (0 the rest pose, 1 a half step on)
//   turnFrame(t, x, y, still)  the frame 0 / 1 at time t (seconds) for the part at tile (x, y): 0 when still (Reduce
//                motion, or a part that is not turning); a 4 Hz flip, offset per tile so a shaft line ripples
//   POWER_PARTS  { powerwork, powerhall, powerware } drawers, PARTS2 form (p, o): o.W, o.H footprint px, o.rot, o.n
//   GEAR_ARTS, GEAR_ITEMS, GEAR_KEYS  the same for the Gearwork era's C9.1 rows (step C9.5), drawn on the same three bases
//
// The axle follows world/power.js: rot 0/2 runs north-south, rot 1/3 east-west. Frames alternate the shaft's iron
// bands and the gear teeth by half a pitch, so a line of axles reads as turning with two baked sprites.

import { PAL, RAMP, dith } from './palette.js';
import { block, board } from './kit.js';
import { KIN } from './kindled.js';

const P = PAL, DW = RAMP.darkwood, WD = RAMP.wood, IR = RAMP.iron, ST = RAMP.steel, GR = RAMP.granite, WA = RAMP.water, GD = RAMP.gold;
const k_ = (o) => (o.key || '').replace(/^(struct|item)\./, '');
/** Shared house pieces from kit2.js (roof, frontWall); kit2 fills this at load so there is no import cycle. */
export const HOUSE = { roof: null, frontWall: null };

/** [def id, base, tint, w, h] as keys.js registers them (struct.<id>, stage 2). */
export const POWER_ARTS = Object.freeze([
  ['axle', 'powerwork', 'wood', 1, 1], ['gearbox', 'powerwork', 'wood', 1, 1], ['treadwheel', 'powerwork', 'wood', 2, 2],
  ['triphammer', 'powerwork', 'wood', 1, 1], ['poweredbellows', 'powerwork', 'wood', 1, 1], ['powersaw', 'powerwork', 'wood', 2, 1],
  ['millstonedrive', 'powerwork', 'stone', 2, 2], ['lensgrinder', 'powerwork', 'wood', 2, 1], ['alchemist', 'powerwork', 'wood', 2, 1],
  ['press', 'powerwork', 'wood', 2, 1], ['newsboard', 'powerwork', 'wood', 1, 1], ['lenslantern', 'powerwork', 'wood', 1, 1],
  ['millrace', 'powerwork', 'stone', 5, 2],
  ['school', 'powerhall', 'wood', 3, 3], ['clocktower', 'powerhall', 'stone', 2, 2], ['triphammermill', 'powerhall', 'stone', 4, 3],
  ['printinghouse', 'powerhall', 'stone', 4, 3],
]);
/** Height (px) each base may draw above its footprint (kit2.js copies these into TOP2). */
export const POWER_TOP = Object.freeze({ powerwork: 18, powerhall: 52, powerware: 0 });
export const POWER_ITEMS = Object.freeze(['spyglass', 'acid', 'saltpetre', 'blastcharge', 'brass']);
export const TURN_KEYS = Object.freeze(new Set(['axle', 'gearbox', 'treadwheel', 'triphammer', 'poweredbellows', 'powersaw', 'millstonedrive',
  'lensgrinder', 'millrace', 'triphammermill',
  'hoist', 'cartwinch', 'screwpump'].map((id) => 'struct.' + id))); // + C9.5 the Gearwork drive consumers
/** The turning frame (0 or 1) at time t for the part at (x, y); 0 when still. Allocation free. */
export function turnFrame(t, x = 0, y = 0, still = false) { return still ? 0 : (((t || 0) * 4 + ((x + y) & 1)) | 0) & 1; }

// ---- pieces ----------------------------------------------------------------------------------------------------
/** A gear of radius r at (cx, cy): square teeth round a flat face, a dark eye with the hub in it; f 1 turns the teeth half a pitch. */
function gear(p, cx, cy, r, f, rim = WD, hub = IR) {
  const n = r > 3 ? 8 : 6, d = r > 2 ? 1 : 0;
  for (let a = 0; a < n; a++) {
    const t = (a + f * 0.5) * (Math.PI * 2 / n), s = Math.sin(t);
    p.rect(Math.round(cx + Math.cos(t) * (r + 0.6)) - d, Math.round(cy + s * (r + 0.6)) - d, 2, 2, rim[s < 0 ? 3 : 1]);
  }
  p.disc(cx, cy, r, rim[2]); p.hl(cx - r + 2, cy + r - 2, r * 2 - 4, rim[1]); p.hl(cx - r + 2, cy - r + 1, r * 2 - 4, rim[3]);
  if (r > 3) { p.disc(cx, cy, r - 2, rim[0]); for (const [x, y] of f ? [[-1, -1], [0, 0], [-2, 1], [1, -2]] : [[-1, 0], [0, 0], [-1, -2], [-1, 1]]) p.rect(cx + x, cy + y, 1, 2, rim[2]); }
  p.rect(cx - 1, cy - 1, 2, 2, r > 3 ? hub[3] : rim[0]);
}
/** A spoked wheel of radius r (a water wheel, a treadwheel): two rims, 6 spokes, paddles or slats; f 1 a half step on. */
function wheel(p, cx, cy, r, f, paddles) {
  p.ring(cx, cy, r, DW[1]); p.ring(cx, cy, r - 1, DW[2]);
  for (let a = 0; a < 6; a++) {
    const t = (a + f * 0.5) * (Math.PI / 3), c = Math.cos(t), s = Math.sin(t);
    p.line(cx, cy, Math.round(cx + c * (r - 1)), Math.round(cy + s * (r - 1)), DW[0]);
    const x = Math.round(cx + c * r), y = Math.round(cy + s * r);
    if (paddles) p.rect(x - 1, y - 1, 3, 3, WD[2]); else p.px(x, y, WD[3]);
  }
  p.disc(cx, cy, 2, IR[1]); p.px(cx, cy, IR[3]);
}
/** A short shaft piece with iron bands; vertical when v (north-south), the bands a half pitch on when f. */
function shaft(p, x0, y0, len, v, f) {
  if (v) { p.rect(x0, y0, 4, len, DW[1]); p.vl(x0, y0, len, DW[3]); p.vl(x0 + 3, y0, len, DW[0]); for (let y = y0 + 1 + f * 2; y < y0 + len - 1; y += 4) p.hl(x0, y, 4, IR[2]); }
  else { p.rect(x0, y0, len, 4, DW[1]); p.hl(x0, y0, len, DW[3]); p.hl(x0, y0 + 3, len, DW[0]); for (let x = x0 + 1 + f * 2; x < x0 + len - 1; x += 4) p.vl(x, y0, 4, IR[2]); }
}
/** A water channel strip with ripples (f moves the ripples on). */
function race(p, x, y, w, h, f) {
  p.rect(x, y, w, h, WA[1]); p.hl(x, y, w, WA[0]);
  for (let yy = y + 2; yy < y + h; yy += 3) for (let xx = x + 1 + ((yy + f * 2) & 3); xx < x + w - 2; xx += 7) p.hl(xx, yy, 2, WA[2]);
}
/** A plain timber bench top (x, y, w) on two legs down to the base line. */
function bench(p, x, y, w, base) {
  p.rect(x + 1, y + 3, 2, base - y - 3, DW[1]); p.rect(x + w - 3, y + 3, 2, base - y - 3, DW[1]);
  board(p, x, y, w, 3, WD);
}

// ---- structures ---------------------------------------------------------------------------------------------------
const WORK = {
  axle(p, W, Hh, o, f) { // a shaft over the tile between two pillow blocks
    const v = !((o.rot | 0) & 1);
    p.shadow(W >> 1, Hh - 3, 6, 2, 6);
    if (v) { shaft(p, (W >> 1) - 2, -2, Hh + 2, true, f); block(p, (W >> 1) - 4, Hh - 7, 8, 4, GR); }
    else { shaft(p, 0, (Hh >> 1) - 4, W, false, f); block(p, (W >> 1) - 3, (Hh >> 1), 6, 5, GR); }
  },
  gearbox(p, W, Hh, o, f) { // an iron-bound timber frame, a crown gear meshed with a pinion
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    p.rect(1, -4, W - 2, Hh + 2, DW[0]); p.rect(2, -3, W - 4, Hh, DW[1]);
    for (const x of [1, W - 2]) p.vl(x, -4, Hh + 2, IR[1]);
    p.hl(1, -4, W - 2, IR[2]); p.hl(1, Hh - 3, W - 2, IR[1]);
    gear(p, 7, 4, 4, f); gear(p, 12, 9, 2, 1 - f, WD, ST);
  },
  treadwheel(p, W, Hh, o, f) { // a great slatted wheel in an A-frame on a timber sill
    const cx = W >> 1, cy = (Hh >> 1) - 4, r = Math.min(cx, Hh >> 1) - 1;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    p.line(cx - 10, Hh - 4, cx, cy, DW[0]); p.line(cx + 10, Hh - 4, cx, cy, DW[0]);
    p.ellipse(cx, cy, r, r, P.umber0);
    // the slats' shade, dithered inside the wheel only (a square dither left specks at its corners)
    for (let y = -r + 1; y < r; y++) for (let x = -r + 1; x < r; x++) if (x * x + y * y < (r - 1) * (r - 1) && dith(cx + x + p.ox, cy + y + p.oy, 4)) p.px(cx + x, cy + y, DW[1]);
    wheel(p, cx, cy, r, f, false);
    for (let a = 0; a < 12; a++) { const t = (a + f * 0.5) * (Math.PI / 6); p.px(Math.round(cx + Math.cos(t) * (r - 2)), Math.round(cy + Math.sin(t) * (r - 2)), WD[3]); }
    board(p, 2, Hh - 5, W - 4, 3, WD);
  },
  triphammer(p, W, Hh, o, f) { // a post, a helve with an iron head (raised, then down on the block) and the cam below
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    block(p, 9, Hh - 7, 6, 5, ST);
    p.rect(1, -10, 3, Hh + 7, DW[1]); p.vl(1, -10, Hh + 7, DW[3]);
    const hy = f ? Hh - 10 : -6;
    p.line(2, -2, 12, hy, DW[2]); p.line(2, -1, 12, hy + 1, DW[1]);
    p.rect(10, hy, 5, 5, IR[1]); p.hl(10, hy, 5, IR[3]); p.vl(14, hy, 5, IR[0]);
    gear(p, 4, Hh - 6, 3, f);
    if (f) { p.px(8, Hh - 9, P.flame); p.px(16, Hh - 8, P.gold); }
  },
  poweredbellows(p, W, Hh, o, f) { // a leather wedge on a board, squeezed by a crank rod (frame 1 closed)
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    const top = f ? 2 : -3;
    for (let x = 1; x < 13; x++) { const y = Math.round(top + ((x - 1) / 12) * ((Hh - 6) - top) * 0.4); p.vl(x, y, Hh - 4 - y, x & 1 ? P.umber2 : P.umber1); }
    board(p, 0, top - 1, 13, 2, WD); board(p, 0, Hh - 5, 13, 3, WD);
    p.rect(12, Hh - 7, 4, 2, IR[2]); p.px(15, Hh - 6, P.ink);
    p.line(7, top - 1, 14, -8, DW[2]); gear(p, 13, -9, 2, f, WD, ST);
  },
  powersaw(p, W, Hh, o, f) { // a sawing bench, a toothed round blade through the top, a plank on the feed
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 2, 6);
    bench(p, 1, 4, W - 2, Hh - 2);
    const bx = W >> 1, by = 3;
    p.disc(bx, by, 6, ST[2]); p.ring(bx, by, 6, ST[1]);
    for (let a = 0; a < 12; a++) { const t = (a + f * 0.5) * (Math.PI / 6); p.px(Math.round(bx + Math.cos(t) * 7), Math.round(by + Math.sin(t) * 7), ST[3]); }
    p.disc(bx, by, 1, IR[0]);
    board(p, 2, 2, 9, 2, RAMP.sandy);
    p.px(bx + 8, 7, P.sand); p.px(bx + 10, 8, P.tan); // sawdust
  },
  millstonedrive(p, W, Hh, o, f) { // a round stone on a dressed plinth, a hopper, a crown gear below
    const cx = W >> 1, cy = (Hh >> 1) - 2;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    block(p, 2, cy + 2, W - 4, Hh - cy - 4, GR);
    p.ellipse(cx, cy, 12, 7, GR[2]); p.ellipse(cx, cy - 1, 11, 6, P.mist);
    for (let a = 0; a < 6; a++) { const t = (a + f * 0.5) * (Math.PI / 3); p.line(cx, cy - 1, Math.round(cx + Math.cos(t) * 10), Math.round(cy - 1 + Math.sin(t) * 5), GR[1]); }
    p.disc(cx, cy - 1, 2, GR[0]);
    p.rect(cx - 4, cy - 12, 8, 6, WD[1]); p.hl(cx - 4, cy - 12, 8, WD[3]); p.rect(cx - 2, cy - 11, 4, 2, P.sand);
    gear(p, W - 6, Hh - 7, 3, f);
    p.px(5, Hh - 5, P.bone); p.px(7, Hh - 4, P.mist);
  },
  lensgrinder(p, W, Hh, o, f) { // a bench with a turning lap and lenses set out to cool
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 2, 6);
    bench(p, 1, 4, W - 2, Hh - 2);
    p.ellipse(9, 3, 6, 3, GR[2]); p.ellipse(9, 2, 5, 2, P.mist);
    p.px(f ? 6 : 12, 2, P.bone); p.px(f ? 12 : 6, 3, GR[1]);
    p.vl(9, 5, 6, DW[0]); gear(p, 9, Hh - 4, 2, f, WD, ST);
    for (const x of [19, 23, 27]) { p.px(x, 2, P.teal); p.px(x + 1, 2, P.frost); p.px(x, 3, P.shallow); }
  },
  alchemist(p, W, Hh) { // a bench with a small brick furnace, a retort over it and stoppered vials
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 2, 6);
    bench(p, 1, 4, W - 2, Hh - 2);
    p.rect(2, -4, 9, 8, P.ember1); p.hl(2, -4, 9, P.orange); p.rect(4, 0, 5, 3, P.ink); p.hl(5, 1, 3, P.flame);
    p.disc(7, -8, 3, P.frost); p.px(6, -9, P.bone); p.line(10, -9, 15, -4, P.mist); p.px(15, -3, P.teal);
    for (const [x, c] of [[18, P.teal], [21, P.violet], [24, P.moss3], [27, P.gold]]) { p.rect(x, -1, 2, 5, c); p.px(x, -2, P.umber3); p.px(x, 0, P.bone); }
  },
  press(p, W, Hh) { // a timber frame with a screw and platen over a bed, a stack of printed sheets beside it
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 2, 6);
    p.rect(2, -12, 3, Hh + 10, DW[1]); p.rect(15, -12, 3, Hh + 10, DW[1]); board(p, 1, -13, 18, 3, WD);
    p.vl(9, -10, 6, IR[2]); p.vl(10, -10, 6, IR[1]); p.hl(5, -8, 10, IR[3]);
    board(p, 5, -4, 10, 2, WD); board(p, 3, 4, 14, 3, WD); p.rect(6, 2, 8, 2, P.bone);
    for (let j = 0; j < 4; j++) { p.rect(21, 6 - j * 2, 9, 2, j & 1 ? P.bone : P.mist); p.hl(22, 6 - j * 2, 6, P.slate3); }
  },
  newsboard(p, W, Hh) { // a board on two posts under a little roof, pinned printed sheets
    p.shadow(W >> 1, Hh - 2, 6, 2, 6);
    p.rect(2, -6, 2, Hh + 4, DW[1]); p.rect(12, -6, 2, Hh + 4, DW[1]);
    p.rect(1, -9, 14, 12, WD[1]); p.hl(1, -9, 14, WD[3]); p.hl(0, -11, 16, RAMP.sandy[2]); p.hl(1, -12, 14, RAMP.sandy[3]);
    for (const [x, y] of [[2, -7], [8, -7], [3, -2]]) { p.rect(x, y, 5, 4, P.bone); p.hl(x + 1, y + 1, 3, P.slate2); p.hl(x + 1, y + 2, 2, P.slate2); p.px(x + 2, y, P.danger); }
  },
  lenslantern(p, W, Hh) { // an iron post, a lantern box with a lens in front of the flame
    p.shadow(W >> 1, Hh - 2, 4, 2, 6);
    block(p, 5, Hh - 4, 6, 3, GR);
    p.rect(7, -4, 2, Hh, IR[1]); p.vl(7, -4, Hh, IR[2]);
    p.rect(4, -12, 8, 8, IR[0]); p.rect(5, -11, 6, 6, P.gold); p.disc(8, -8, 2, P.flame); p.px(9, -9, P.bone);
    p.hl(3, -13, 10, IR[2]); p.px(8, -15, IR[1]); p.ring(8, -8, 3, P.teal);
  },
  millrace(p, W, Hh, o, f) { // a stone-lined race across the footprint with an undershot wheel turning in it
    if (Hh > W) { // turned: the water runs toward the viewer, the wheel edge on
      block(p, 4, 0, 5, Hh, GR); block(p, W - 9, 0, 5, Hh, GR); p.rect(9, 0, W - 18, Hh, WA[1]); p.vl(9, 0, Hh, WA[0]);
      for (let y = 2 + ((f * 3) & 7); y < Hh - 2; y += 8) { p.vl(12, y, 2, WA[2]); p.vl(18, y + 4 < Hh - 2 ? y + 4 : y, 2, WA[2]); p.px(15, y + 1, P.mist); }
      const cy = Hh - 26; p.rect(3, cy - 2, 26, 3, IR[1]); p.hl(3, cy - 2, 26, IR[3]); p.rect(12, cy - 13, 8, 24, DW[1]); p.vl(12, cy - 13, 24, DW[2]); for (let y = cy - 12 + (f & 1) * 2; y < cy + 10; y += 4) p.rect(11, y, 10, 2, WD[2]);
      return;
    }
    const vy = (Hh >> 1) - 2;
    block(p, 0, vy - 6, W, 4, GR); block(p, 0, vy + 8, W, 6, GR);
    race(p, 0, vy - 2, W, 10, f);
    const cx = W - 22, cy = vy - 4;
    p.rect(cx - 11, cy - 3, 3, 16, DW[1]); p.rect(cx + 9, cy - 3, 3, 16, DW[1]);
    wheel(p, cx, cy, 11, f, true);
    for (const x of [6, 18, 30]) { p.px(x + f * 2, vy + 1, P.mist); p.px(x + 3 + f * 2, vy + 4, WA[3]); }
  },
};
const HALL = {
  school(p, W, Hh) { // a timber hall with a bell gable, a board of letters by the door, slates on a bench
    const { roof, frontWall } = HOUSE;
    p.shadow(W >> 1, Hh - 3, (W >> 1) - 2, 3, 8);
    roof(p, 2, -12, W - 4, Hh - 8, 'wood', 0);
    frontWall(p, 2, Hh - 20, W - 4, 18, WD, 'wood', true);
    p.rect((W >> 1) - 3, -22, 6, 10, WD[1]); p.hl((W >> 1) - 4, -23, 8, RAMP.sandy[3]); p.rect((W >> 1) - 1, -19, 3, 3, GD[2]); p.px((W >> 1), -16, GD[1]);
    p.rect(5, Hh - 15, 8, 6, P.moss0); p.hl(6, Hh - 13, 5, P.bone); p.hl(6, Hh - 11, 3, P.bone);
    board(p, W - 14, Hh - 6, 10, 2, WD); p.rect(W - 13, Hh - 8, 3, 2, P.slate1); p.rect(W - 9, Hh - 8, 3, 2, P.slate1);
  },
  clocktower(p, W, Hh) { // a stone tower over the square: a clock face, a belfry with a brass bell, a slate cap
    const cx = W >> 1, x0 = 4, w = W - 8;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    block(p, x0, -30, w, Hh + 28, GR);
    for (let y = -26; y < Hh - 2; y += 4) p.hl(x0 + 1, y, w - 2, GR[0]);
    p.disc(cx, -16, 7, P.ink); p.disc(cx, -16, 6, P.bone);
    for (let a = 0; a < 12; a += 3) { const t = a * (Math.PI / 6); p.px(Math.round(cx + Math.cos(t) * 5), Math.round(-16 + Math.sin(t) * 5), P.slate1); }
    p.line(cx, -16, cx, -20, P.ink); p.line(cx, -16, cx + 3, -14, P.ink); p.px(cx, -16, GD[2]);
    p.rect(x0 + 2, -42, w - 4, 11, P.night); p.vl(x0 + 2, -42, 11, GR[2]); p.vl(x0 + w - 3, -42, 11, GR[0]);
    p.ellipse(cx, -35, 4, 4, GD[2]); p.hl(cx - 4, -32, 9, GD[1]); p.px(cx - 1, -37, GD[3]); p.px(cx, -31, GD[0]);
    for (let j = 0; j < 4; j++) p.hl(x0 - 1 + j * 2, -43 - j * 2, w + 2 - j * 4, j & 1 ? RAMP.slate[1] : RAMP.slate[2]);
    p.rect(cx - 3, Hh - 11, 6, 9, P.night); p.rect(cx - 2, Hh - 10, 4, 8, DW[1]);
  },
  triphammermill(p, W, Hh, o, f) { // a stone mill house, a wheel in its race on the east, a hammer at work in the open bay
    const { roof, frontWall } = HOUSE;
    p.shadow(W >> 1, Hh - 3, (W >> 1) - 2, 3, 8);
    const hw = W - 20;
    roof(p, 2, -14, hw, Hh - 8, 'stone', 0);
    frontWall(p, 2, Hh - 22, hw, 20, GR, 'stone', false);
    const bx = 10, by = Hh - 18;
    p.rect(bx, by, 22, 15, P.night);
    block(p, bx + 12, by + 9, 7, 5, ST);
    const hy = f ? by + 4 : by + 1;
    p.line(bx + 2, by + 6, bx + 15, hy, DW[2]); p.rect(bx + 13, hy, 5, 4, IR[1]); p.hl(bx + 13, hy, 5, IR[3]);
    if (f) { p.px(bx + 11, by + 8, P.flame); p.px(bx + 20, by + 9, P.gold); }
    p.rect(W - 18, 0, 16, Hh - 4, WA[0]); race(p, W - 18, Hh - 14, 16, 10, f);
    wheel(p, W - 10, Hh - 18, 9, f, true);
    p.rect(hw - 4, -6, 4, 10, GR[1]); p.px(hw - 3, -8, P.slate2); p.px(hw - 2, -11, P.slate3);
  },
  printinghouse(p, W, Hh) { // a stone house with a wide shop window: a press inside, sheets hung to dry, a book sign
    const { roof, frontWall } = HOUSE;
    p.shadow(W >> 1, Hh - 3, (W >> 1) - 2, 3, 8);
    roof(p, 2, -14, W - 4, Hh - 8, 'stone', 1);
    frontWall(p, 2, Hh - 22, W - 4, 20, GR, 'stone', true);
    const wx = 6, wy = Hh - 18;
    p.rect(wx, wy, 18, 10, P.night); p.rect(wx + 1, wy + 1, 16, 8, P.umber0);
    p.rect(wx + 3, wy + 2, 2, 7, DW[2]); p.rect(wx + 11, wy + 2, 2, 7, DW[2]); p.hl(wx + 3, wy + 2, 10, DW[3]); p.rect(wx + 6, wy + 5, 4, 2, P.bone);
    p.hl(wx, wy + 1, 18, P.slate2); for (const x of [wx + 1, wx + 6, wx + 13]) p.rect(x, wy + 2, 3, 3, P.bone);
    const sx = W - 16, sy = Hh - 30;
    p.vl(sx + 6, sy - 3, 4, IR[1]); p.rect(sx, sy, 12, 8, DW[1]); p.rect(sx + 1, sy + 1, 5, 6, P.ember1); p.rect(sx + 6, sy + 1, 5, 6, P.ember1);
    p.hl(sx + 2, sy + 3, 3, P.bone); p.hl(sx + 7, sy + 3, 3, P.bone); p.vl(sx + 6, sy + 1, 6, P.ink);
  },
};
/** Works items in a 16 x 16 item cell; o.n the stack bucket 0-3 (more pieces as it grows). */
const WARES = {
  spyglass(p, n) { for (let j = 0; j < n; j++) { const y = 11 - j * 3; p.rect(2 + j, y, 10, 2, GD[2]); p.hl(2 + j, y, 10, GD[3]); p.rect(11 + j, y - 1, 3, 4, GD[1]); p.px(13 + j, y, P.teal); p.vl(6 + j, y, 2, GD[0]); } },
  acid(p, n) { const xs = [3, 7, 11, 5]; for (let j = 0; j < n; j++) { const x = xs[j], y = j === 3 ? 4 : 7; p.rect(x, y, 3, 6, P.frost); p.rect(x, y + 2, 3, 4, P.teal); p.hl(x, y - 1, 3, P.umber2); p.px(x, y + 2, P.bone); } },
  saltpetre(p, n) { p.ellipse(8, 12, 4 + n, 2 + (n >> 1), P.mist); p.ellipse(8, 11, 3 + n, 1 + (n >> 1), P.bone); for (let j = 0; j < n + 2; j++) p.px(4 + j * 2, 10 + (j & 1), P.frost); },
  blastcharge(p, n) { const spots = [[3, 8], [8, 8], [5, 4], [10, 4]]; for (let j = 0; j < n; j++) { const [x, y] = spots[j]; p.rect(x, y, 4, 6, P.sand); p.vl(x, y, 6, P.bone); p.hl(x, y + 2, 4, P.ember1); p.line(x + 2, y - 1, x + 3, y - 3, P.umber1); p.px(x + 3, y - 3, P.orange); } },
  brass(p, n) { for (let j = 0; j < n; j++) { const y = 11 - j * 2, x = 3 + (j & 1); p.rect(x, y, 10, 3, GD[2]); p.hl(x + 1, y, 8, GD[3]); p.hl(x, y + 2, 10, GD[0]); } },
};
// ---- C9.5 (EMBERCROWN-CITY.md 8.2, 8.3, 8.5): the Gearwork era -----------------------------------------------------
// Linkage (rod line, repeater, counter, water clock), the hoist and the cart winch, steam (boiler), the screw pump, the
// ember furnace, the siege engines and their workshop, and the field works (earthwork, sally port, murder hole, Star Bastion).
// The hoist, the winch and the screw pump turn (TURN_KEYS); everything else is one still look.
/** [def id, base, tint, w, h] of the C9.1 structure rows (kit2.js CHAIN_ARTS carries them to keys.js). */
export const GEAR_ARTS = Object.freeze([
  ['rodline', 'powerwork', 'wood', 1, 1], ['repeater', 'powerwork', 'wood', 1, 1], ['counter', 'powerwork', 'wood', 1, 1],
  ['waterclock', 'powerwork', 'stone', 1, 2], ['hoist', 'powerhall', 'wood', 2, 2], ['cartwinch', 'powerwork', 'wood', 1, 1],
  ['boiler', 'powerhall', 'stone', 2, 2], ['screwpump', 'powerwork', 'wood', 1, 1], ['emberfurnace', 'powerhall', 'stone', 2, 2],
  ['siegeworkshop', 'powerhall', 'wood', 3, 2], ['stonethrower', 'powerhall', 'wood', 3, 3], ['boltbattery', 'powerwork', 'wood', 2, 2],
  ['earthwork', 'powerwork', 'stone', 1, 1], ['sallyport', 'powerwork', 'stone', 1, 1], ['murderhole', 'powerwork', 'stone', 1, 1],
  ['starbastion', 'powerhall', 'stone', 5, 5],
]);
export const GEAR_ITEMS = Object.freeze(['gears', 'siegebolt']);
/** The struct keys the Gearwork rows draw (the C9.5 render check reads it). */
export const GEAR_KEYS = Object.freeze(GEAR_ARTS.map((r) => 'struct.' + r[0]));
const EA = RAMP.earth, BR = RAMP.copper;
/** Brick courses (fired clay) on a face. */
function brick(p, x, y, w, h) {
  const c = KIN.clay;
  p.rect(x, y, w, h, c[1]); for (let yy = y + 3, i = 0; yy < y + h; yy += 4, i++) { p.hl(x, yy, w, c[0]); for (let xx = x + 3 + (i & 1) * 3; xx < x + w - 1; xx += 6) p.vl(xx, yy + 1, Math.min(3, y + h - yy - 1), c[0]); }
  p.hl(x, y, w, c[3]); p.vl(x, y, h, c[2]);
}
/** A chain from (x, y0) down len px; f shifts the links one step. */
function chain(p, x, y0, len, f) { for (let y = y0; y < y0 + len; y++) p.px(x, y, ((y + f) & 1) ? IR[3] : IR[1]); }
/** A stone block on the ground (a shot for the stonethrower). */
function stone(p, x, y) { p.rect(x, y, 3, 3, GR[2]); p.hl(x, y, 3, GR[3]); p.px(x + 2, y + 2, GR[0]); }
Object.assign(WORK, {
  rodline(p, W, Hh, o) { // iron rods on short pivot posts, along the line (rot as the axle)
    const v = !((o.rot | 0) & 1), c = W >> 1, m = Hh >> 1;
    p.shadow(c, Hh - 3, 5, 1, 5);
    for (const t of [3, 12]) { if (v) { p.rect(c - 1, t, 3, 4, DW[1]); p.px(c, t, IR[3]); } else { p.rect(t, m, 3, 4, DW[1]); p.px(t + 1, m, IR[3]); } }
    if (v) { p.vl(c, -2, Hh + 2, IR[1]); p.vl(c + 1, -2, Hh + 2, IR[2]); } else { p.hl(0, m - 1, W, IR[1]); p.hl(0, m, W, IR[2]); }
  },
  repeater(p, W, Hh) { // a timber box on a stone foot: the wound spring drum, a catch arm, a little hour dial
    p.shadow(W >> 1, Hh - 2, 6, 2, 6);
    block(p, 2, Hh - 5, 12, 4, GR);
    p.rect(2, -6, 12, Hh, DW[0]); p.rect(3, -5, 10, Hh - 2, DW[1]); p.hl(2, -6, 12, IR[2]);
    p.disc(8, 0, 4, IR[1]); p.ring(8, 0, 4, IR[0]);
    for (let a = 0; a < 3; a++) p.ring(8, 0, a + 1, a & 1 ? IR[2] : IR[3]);
    p.line(12, -3, 15, -9, IR[2]); p.px(15, -10, GD[2]);
    p.disc(5, 6, 2, P.bone); p.px(5, 5, P.ink); p.px(6, 6, P.ink);
  },
  counter(p, W, Hh) { // a post with a toothed wheel and a pawl; notches on a brass plate count the presses
    p.shadow(W >> 1, Hh - 2, 5, 2, 6);
    block(p, 3, Hh - 5, 10, 4, GR);
    p.rect(6, -8, 4, Hh + 4, DW[1]); p.vl(6, -8, Hh + 4, DW[3]);
    gear(p, 8, -4, 5, 0, GD, IR);
    p.line(13, -10, 11, -7, IR[2]); p.px(13, -11, IR[3]);
    p.rect(2, 4, 12, 4, GD[1]); p.hl(2, 4, 12, GD[3]);
    for (let x = 3; x < 13; x += 2) p.vl(x, 5, x < 9 ? 2 : 1, P.ink);
  },
  waterclock(p, W, Hh) { // a stone basin, a tipping vessel on a pivot under a dripping spout, and a scale of hours
    const cx = W >> 1;
    p.shadow(cx, Hh - 3, 7, 2, 6);
    block(p, 1, Hh - 10, W - 2, 8, GR); p.rect(3, Hh - 9, W - 6, 2, WA[1]); p.hl(3, Hh - 9, W - 6, WA[2]);
    p.rect(1, -14, 3, Hh - 4, GR[1]); p.vl(1, -14, Hh - 4, GR[3]);
    p.rect(3, -14, 9, 2, GR[2]); p.px(11, -12, WA[2]); p.px(11, -10, WA[3]); p.px(11, -7, WA[2]);
    p.rect(7, -2, 8, 6, BR[2]); p.hl(7, -2, 8, BR[3]); p.rect(8, -1, 6, 2, WA[1]); p.vl(14, -2, 6, BR[0]);
    p.px(10, 4, IR[2]); p.vl(10, 5, Hh - 14, IR[1]);
    for (let y = 6; y < Hh - 12; y += 4) { p.hl(2, y, 2, P.bone); p.px(4, y, P.ink); }
  },
  cartwinch(p, W, Hh, o, f) { // a cable drum between two cheeks, a gear on the drive side, the cable running out
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    board(p, 0, Hh - 5, W, 3, WD);
    p.rect(1, -4, 3, Hh, DW[1]); p.rect(12, -4, 3, Hh, DW[1]);
    p.rect(4, -2, 8, 8, DW[2]); for (let y = -2 + f; y < 6; y += 2) p.hl(4, y, 8, IR[2]);
    p.hl(4, -2, 8, IR[3]); p.hl(4, 5, 8, IR[0]);
    gear(p, 2, Hh - 9, 3, f, GD, IR);
    p.line(8, 6, 8, Hh + 2, IR[1]); p.px(8, Hh - 1 - f, IR[3]);
  },
  screwpump(p, W, Hh, o, f) { // a timber tube tilted up the slope, the screw's flights showing through its open side
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    p.ellipse(4, Hh - 4, 4, 2, WA[1]); p.hl(2, Hh - 5, 4, WA[2]);
    for (let j = 0; j < 13; j++) { const x = 1 + j, y = Hh - 6 - j; p.rect(x, y - 3, 4, 6, DW[1]); p.px(x, y - 3, DW[3]); p.px(x + 3, y + 2, DW[0]); }
    for (let j = f * 2; j < 13; j += 4) { const x = 2 + j, y = Hh - 6 - j; p.line(x, y + 1, x + 2, y - 2, IR[3]); p.px(x + 1, y, IR[2]); }
    p.rect(12, -13, 4, 3, WA[2]); p.px(15, -10, WA[3]); p.px(14, -8, WA[2]);
    gear(p, 3, Hh - 10, 2, f, GD, IR);
  },
  boltbattery(p, W, Hh) { // three bolts side by side on a wheeled frame, one broad steel bow to throw them all
    const cx = W >> 1, w = KIN.wood, d = KIN.walnut, s = KIN.steel;
    p.shadow(cx, Hh - 3, cx - 1, 2);
    for (const x of [1, W - 6]) { p.rect(x, 12, 5, 16, d[0]); p.vl(x, 12, 16, d[2]); p.rect(x + 1, 17, 3, 4, KIN.iron[2]); }   // the wheels, edge on
    p.rect(5, 2, W - 10, 24, d[1]); p.hl(5, 2, W - 10, d[3]); p.hl(5, 25, W - 10, d[0]); p.rect(4, 22, W - 8, 4, w[2]); p.hl(4, 22, W - 8, w[3]); p.hl(4, 25, W - 8, w[0]);
    for (const j of [0, 1, 2]) for (const q of [-1, 1]) p.line(cx, 0 + j, cx + q * 15, 8 + j, s[3 - j]);
    for (const q of [-1, 1]) p.line(cx + q * 14, 10, cx, 18, P.bone);
    for (const x of [8, 15, 22]) { p.rect(x - 1, -3, 4, 21, P.ink); p.rect(x, -3, 2, 20, w[3]); p.rect(x - 1, -8, 4, 5, s[2]); p.vl(x - 1, -8, 5, s[3]); p.rect(x, -10, 2, 2, s[3]); p.rect(x - 1, 14, 1, 4, P.danger); p.rect(x + 2, 14, 1, 4, P.danger); }
  },
  earthwork(p, W, Hh) { // a bank of packed earth faced with timber posts and a stone kerb
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    p.rect(0, -4, W, Hh + 1, EA[1]); p.dither(0, -4, W, 6, EA[2], 4); p.hl(0, -5, W, P.moss1); p.hl(1, -6, W - 2, P.moss2);
    for (let x = 1; x < W; x += 3) { p.vl(x, 0, Hh - 5, DW[1]); p.px(x, 0, DW[3]); }
    block(p, 0, Hh - 5, W, 4, GR);
  },
  sallyport(p, W, Hh) { // a narrow iron-bound door in a stone face, a lock plate and studs
    p.shadow(W >> 1, Hh - 2, 7, 2, 6);
    block(p, 0, -12, W, Hh + 10, GR);
    p.rect(4, -6, 8, Hh + 3, P.night); p.rect(5, -5, 6, Hh + 2, DW[1]);
    for (const y of [-3, 3, 8]) p.hl(5, y, 6, IR[1]);
    for (const [x, y] of [[6, -1], [9, -1], [6, 5], [9, 5]]) p.px(x, y, IR[3]);
    p.rect(9, 1, 2, 2, GD[2]); p.hl(3, -7, 10, GR[3]);
  },
  murderhole(p, W, Hh) { // a dressed floor slab with a dark slot, a lip of iron and a little scorched sand
    block(p, 0, 0, W, Hh, GR);
    p.rect(4, 4, 8, 8, P.ink); p.rect(5, 5, 6, 6, P.night);
    p.hl(4, 3, 8, IR[2]); p.hl(4, 12, 8, IR[0]); p.vl(3, 4, 8, IR[1]); p.vl(12, 4, 8, IR[1]);
    p.px(2, 13, P.sand); p.px(13, 2, P.tan); p.px(7, 7, P.ember0);
  },
});
Object.assign(HALL, {
  hoist(p, W, Hh, o, f) { // a timber gantry over a shaft, a drum and gear on top, a cage on two chains (f moves the cage)
    const cx = W >> 1;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    block(p, 4, 6, W - 8, Hh - 10, GR); p.rect(8, 9, W - 16, Hh - 18, P.ink);   // the shaft in its kerb
    p.rect(2, -30, 3, Hh + 28, DW[1]); p.rect(W - 5, -30, 3, Hh + 28, DW[1]); p.vl(2, -30, Hh + 28, DW[3]);
    board(p, 0, -32, W, 3, WD);
    p.rect(cx - 6, -38, 12, 6, DW[2]); for (let x = cx - 5 + f; x < cx + 6; x += 2) p.vl(x, -38, 6, IR[2]);
    gear(p, W - 6, -36, 4, f, GD, IR);
    const cy = f ? -14 : -18;
    chain(p, cx - 4, -31, cy + 31, f); chain(p, cx + 3, -31, cy + 31, f);
    p.rect(cx - 7, cy, 14, 14, P.ink); p.rect(cx - 7, cy, 14, 3, WD[2]); p.hl(cx - 7, cy, 14, WD[3]); p.rect(cx - 7, cy + 11, 14, 3, WD[2]); p.hl(cx - 7, cy + 11, 14, WD[3]);
    for (const x of [cx - 7, cx + 5]) { p.rect(x, cy + 3, 2, 8, IR[2]); p.vl(x, cy + 3, 8, IR[3]); }
    p.rect(cx - 4, cy + 5, 5, 6, RAMP.sandy[2]); p.hl(cx - 4, cy + 5, 5, RAMP.sandy[3]); p.rect(cx + 1, cy + 7, 4, 4, GR[2]); p.hl(cx + 1, cy + 7, 4, GR[3]);
    board(p, 3, Hh - 6, W - 6, 3, WD);
  },
  boiler(p, W, Hh) { // a riveted iron drum on a brick firebox, a glowing fire door, a gauge and a stack
    const cx = W >> 1;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    brick(p, 2, Hh - 14, W - 4, 12);
    p.rect(cx - 5, Hh - 10, 10, 6, P.ink); p.rect(cx - 4, Hh - 9, 8, 4, P.ember1); p.hl(cx - 3, Hh - 8, 6, P.orange); p.px(cx, Hh - 7, P.flame);
    p.rect(3, -8, W - 6, Hh - 5, IR[1]); p.hl(3, -8, W - 6, IR[3]); p.hl(3, -7, W - 6, IR[2]); p.hl(3, Hh - 14, W - 6, IR[0]);
    for (let x = 6; x < W - 4; x += 6) { p.vl(x, -7, Hh - 7, IR[0]); for (let y = -5; y < Hh - 15; y += 3) p.px(x + 1, y, IR[3]); }
    p.disc(W - 9, 0, 3, P.ink); p.disc(W - 9, 0, 2, P.bone); p.line(W - 9, 0, W - 8, -2, P.danger);
    p.rect(5, -30, 5, 22, IR[0]); p.vl(6, -30, 22, IR[2]); p.hl(4, -31, 7, IR[1]);
    p.line(W - 4, -6, W - 1, -10, BR[2]); p.rect(W - 3, -13, 3, 3, BR[3]);
  },
  emberfurnace(p, W, Hh) { // a squat furnace of dark stone keyed into the hot rock, a white-hot mouth, ember-iron bars cooling
    const cx = W >> 1;
    p.shadow(cx, Hh - 3, cx - 2, 3, 8);
    p.ellipse(cx, Hh - 4, cx - 1, 3, P.ember0); p.dither(2, Hh - 6, W - 4, 4, P.ember1, 4);
    block(p, 3, -14, W - 6, Hh + 8, RAMP.slate);
    for (let y = -10; y < Hh - 8; y += 5) p.hl(4, y, W - 8, P.slate0);
    p.rect(cx - 6, Hh - 16, 12, 9, P.ink); p.ellipse(cx, Hh - 10, 5, 3, P.ember1); p.ellipse(cx, Hh - 10, 3, 2, P.orange); p.hl(cx - 1, Hh - 10, 3, P.flame);
    p.rect(cx - 4, -24, 8, 11, RAMP.slate[1]); p.hl(cx - 4, -24, 8, RAMP.slate[3]); p.px(cx, -26, P.ember1);
    for (const [x, y] of [[cx - 10, 2], [cx + 6, 2]]) { p.hl(x, y, 5, P.ember1); p.hl(x, y + 1, 5, P.orange); p.px(x + 4, y, P.gold); }
    for (const x of [5, W - 7]) { p.px(x, -16, P.orange); p.px(x + 1, -18, P.ember1); }
  },
  siegeworkshop(p, W, Hh) { // a long open shed: a jig with a half-built arm, a great saw, gears and a bundle of bolts
    const { roof } = HOUSE;
    p.shadow(W >> 1, Hh - 3, (W >> 1) - 2, 3, 8);
    const w = KIN.wood, s = KIN.steel;
    p.rect(3, Hh - 24, W - 6, 21, KIN.walnut[0]); p.rect(3, Hh - 9, W - 6, 6, KIN.walnut[1]);
    roof(p, 2, -14, W - 4, Hh - 8, 'wood', 0);
    for (const x of [2, W - 5]) { p.rect(x, Hh - 23, 3, 21, w[1]); p.vl(x, Hh - 23, 21, w[3]); }
    p.rect(7, Hh - 8, 17, 4, w[2]); p.hl(7, Hh - 8, 17, w[3]); p.rect(8, Hh - 4, 3, 2, w[0]); p.rect(20, Hh - 4, 3, 2, w[0]);
    for (const q of [-1, 1]) for (let j = 0; j < 2; j++) p.line(15, Hh - 18 + j, 15 + q * 7, Hh - 13 + j, s[3 - j]); p.rect(14, Hh - 20, 3, 12, w[3]);   // a bow on the jig
    gear(p, W - 13, Hh - 12, 5, 0, GD, IR); for (let j = 0; j < 2; j++) { p.rect(W - 20, Hh - 5 + j * 2 - 1, 12, 1, w[3 - j * 2]); p.rect(W - 8, Hh - 6 + j, 3, 2, s[3 - j]); }
  },
  stonethrower(p, W, Hh) { // a heavy frame on a sill, the arm cocked back, a weighted box, a sling and a stack of blocks
    const cx = W >> 1;
    p.shadow(cx, Hh - 3, cx - 2, 4, 8);
    const w = KIN.wood, d = KIN.walnut, i = KIN.iron;
    const beam = (x0, y0, x1, y1, n, r) => { for (let k = 0; k < n; k++) p.line(x0 + k, y0, x1 + k, y1, k === 0 ? r[3] : k === n - 1 ? r[0] : r[2]); };
    p.rect(cx + 8, -30, 7, 12, P.ink); p.rect(cx + 9, -29, 5, 6, KIN.stone[2]); p.hl(cx + 9, -29, 5, KIN.stone[3]);   // the shot in its sling
    beam(cx - 13, 6, cx + 11, -23, 4, w);                                                                              // the arm
    beam(cx - 18, Hh - 8, cx - 3, -8, 4, d); beam(cx + 14, Hh - 8, cx, -8, 4, d); p.rect(cx - 11, 16, 22, 4, w[1]); p.hl(cx - 11, 16, 22, w[3]);
    p.disc(cx, -6, 4, i[1]); p.disc(cx, -6, 2, i[3]);
    p.rect(cx - 21, 2, 15, 14, P.ink); p.rect(cx - 20, 3, 13, 12, d[2]); p.hl(cx - 20, 3, 13, d[3]); for (const y of [5, 11]) { p.rect(cx - 20, y, 13, 2, i[2]); p.hl(cx - 20, y, 13, i[3]); }   // the weight box
    p.rect(1, Hh - 9, W - 2, 6, w[2]); p.hl(1, Hh - 9, W - 2, w[3]); p.hl(1, Hh - 4, W - 2, w[0]); gear(p, cx + 4, Hh - 13, 4, 0, GD, IR);
    for (const [x, y] of [[W - 15, Hh - 12], [W - 8, Hh - 12], [W - 11, Hh - 17]]) { p.rect(x - 1, y - 1, 8, 7, P.ink); p.rect(x, y, 6, 5, KIN.stone[2]); p.hl(x, y, 6, KIN.stone[3]); p.hl(x, y + 4, 6, KIN.stone[0]); }
  },
  starbastion(p, W, Hh) { // a star fort of earth and stone: a square curtain, an arrow-head bastion at each corner, a keep
    const cx = W >> 1, x0 = 12, x1 = W - 12, y0 = 2, y1 = Hh - 12;
    p.shadow(cx, Hh - 4, cx - 2, 4, 8);
    p.rect(x0, y0, x1 - x0, y1 - y0, EA[1]); p.dither(x0, y0, x1 - x0, y1 - y0, P.moss1, 4);
    for (const [ax, ay, sx, sy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]]) {
      const bx = ax + sx * 3, by = ay + sy * 3; // a diamond bastion on the corner, its point out along the diagonal
      for (const [n, c] of [[13, P.ink], [12, GR[2]], [8, GR[0]], [7, EA[2]]]) for (let dy = -n; dy <= n; dy++) p.hl(bx - n + Math.abs(dy), by + dy, (n - Math.abs(dy)) * 2 + 1, c);
      p.line(bx - 12, by, bx, by - 12, GR[3]); p.line(bx, by - 12, bx + 12, by, GR[3]); p.line(bx - 12, by, bx, by + 12, GR[1]); p.line(bx, by + 12, bx + 12, by, GR[1]); p.rect(bx - 2, by - 1, 5, 3, IR[1]); p.hl(bx - 2, by - 1, 5, IR[3]);
    }
    for (const y of [y0, y1 - 3]) { p.rect(x0, y, x1 - x0, 4, GR[2]); p.hl(x0, y, x1 - x0, GR[3]); }
    for (const x of [x0, x1 - 4]) { p.rect(x, y0, 4, y1 - y0, GR[1]); p.vl(x, y0, y1 - y0, GR[3]); }
    p.rect(cx - 3, y1 - 3, 6, 4, P.night);
    block(p, cx - 8, (y0 + y1 >> 1) - 14, 16, 16, GR);
    for (let x = cx - 8; x < cx + 8; x += 4) p.rect(x, (y0 + y1 >> 1) - 17, 2, 3, GR[2]);
    p.rect(cx - 2, (y0 + y1 >> 1) - 4, 4, 6, P.night);
    const fy = (y0 + y1 >> 1) - 28;
    p.vl(cx, fy, 12, WD[3]); p.rect(cx + 1, fy, 6, 4, P.danger); p.hl(cx + 1, fy + 2, 6, P.ember1);
  },
});
Object.assign(WARES, {
  gears(p, n) { const at = [[5, 10], [11, 10], [8, 6], [8, 2]]; for (let j = 0; j < n; j++) gear(p, at[j][0], at[j][1], 3, j & 1, GD, IR); },
  siegebolt(p, n) { for (let j = 0; j < n; j++) { const y = 12 - j * 3; p.hl(2, y, 10, DW[2]); p.hl(2, y + 1, 10, DW[0]); p.rect(12, y, 2, 2, ST[2]); p.px(14, y, ST[3]); p.px(1, y - 1, P.bone); p.px(1, y + 1, P.bone); } p.vl(6, 13 - n * 3, n * 3, RAMP.sandy[1]); },
});
export const POWER_PARTS = {
  powerwork(p, o) { const f = WORK[k_(o)]; if (f) f(p, o.W, o.H, o, (o.n | 0) & 1); },
  powerhall(p, o) { const f = HALL[k_(o)]; if (f) f(p, o.W, o.H, o, (o.n | 0) & 1); },
  powerware(p, o) { const f = WARES[k_(o)]; if (f) f(p, 1 + ((o.n | 0) & 3)); },
};
/** The struct keys each base draws (the C8.6 render check reads it). */
export const POWER_KEYS = Object.freeze(POWER_ARTS.map((r) => 'struct.' + r[0]));
export const hasPowerDrawer = (key) => !!(WORK[k_({ key })] || HALL[k_({ key })] || WARES[k_({ key })]);
