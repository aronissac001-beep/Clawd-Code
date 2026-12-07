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
//
// The axle follows world/power.js: rot 0/2 runs north-south, rot 1/3 east-west. Frames alternate the shaft's iron
// bands and the gear teeth by half a pitch, so a line of axles reads as turning with two baked sprites.

import { PAL, RAMP } from './palette.js';
import { block, board } from './kit.js';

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
  'lensgrinder', 'millrace', 'triphammermill'].map((id) => 'struct.' + id)));
/** The turning frame (0 or 1) at time t for the part at (x, y); 0 when still. Allocation free. */
export function turnFrame(t, x = 0, y = 0, still = false) { return still ? 0 : (((t || 0) * 4 + ((x + y) & 1)) | 0) & 1; }

// ---- pieces ----------------------------------------------------------------------------------------------------
/** A gear of radius r at (cx, cy): rim, hub and 8 teeth; f 1 turns the teeth half a pitch. */
function gear(p, cx, cy, r, f, rim = WD, hub = IR) {
  p.disc(cx, cy, r, rim[1]); p.ring(cx, cy, r, rim[0]);
  for (let a = 0; a < 8; a++) {
    const t = (a + f * 0.5) * (Math.PI / 4);
    const x = Math.round(cx + Math.cos(t) * (r + 1)), y = Math.round(cy + Math.sin(t) * (r + 1));
    p.px(x, y, rim[2]);
    if (r > 3) p.line(cx, cy, Math.round(cx + Math.cos(t) * (r - 1)), Math.round(cy + Math.sin(t) * (r - 1)), rim[0]);
  }
  p.disc(cx, cy, Math.max(1, r >> 2), hub[2]); p.px(cx - 1, cy - 1, hub[3]);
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
    p.ellipse(cx, cy, r, r, P.umber0); p.dither(cx - r, cy - r, r * 2, r * 2, DW[1], 4);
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
export const POWER_PARTS = {
  powerwork(p, o) { const f = WORK[k_(o)]; if (f) f(p, o.W, o.H, o, (o.n | 0) & 1); },
  powerhall(p, o) { const f = HALL[k_(o)]; if (f) f(p, o.W, o.H, o, (o.n | 0) & 1); },
  powerware(p, o) { const f = WARES[k_(o)]; if (f) f(p, 1 + ((o.n | 0) & 3)); },
};
/** The struct keys each base draws (the C8.6 render check reads it). */
export const POWER_KEYS = Object.freeze(POWER_ARTS.map((r) => 'struct.' + r[0]));
export const hasPowerDrawer = (key) => !!(WORK[k_({ key })] || HALL[k_({ key })] || WARES[k_({ key })]);
