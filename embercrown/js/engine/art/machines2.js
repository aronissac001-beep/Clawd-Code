// v0.10.1 MART: the machines at work (owner MART; docs/SYSTEMS-V10.md stage 2). What a lever holds, what a gate does,
// what a sensor feels and which shafts turn, all readable at phone size. Baked pixel frames from the shared palette;
// timber first, then iron, then brass and copper, so a machine shows its age.
//
//   MACH            { look: (p, o) } drawers; o.W, o.H footprint px, o.v the state, o.n the frame 0-3, o.ns a gate in a
//                   north-south run, o.rot. lookOf(defId) names the look of a structure (data flags and rows, then id).
//   machState(s, b) the look's state number (below); reads saved state only
//   entryOf(...)    the renderer entry; installMachines2(registerArt, entryFor, getState) wraps the kit's entries
//   shareOf(s, b)   how fast a drive part turns, 0-1: its network's power share; 0 with no drive
//   MACH_STRUCTS    [id, base, tint, w, h] for keys.js: the sensor rows of js/data/structures/utility.js (SENSOR) and the
//                   wooden gate, so build cards draw them too
//
// States: lever 0 closed (upright) 1 open (thrown left, green) 2 locked (thrown right, red). Gates and sluices 0 shut
// 1 open 2 locked. Plate 0 up 1 down. Sensors 0 off 1 on. Bell 0 still 1 ringing. Drive parts turn on o.n.
//
// Time: one render clock for all of them (tickClock). It runs only while the sim's tick moves, so a paused game holds
// every wheel where it is; with Reduce motion every part rests on frame 0 and only its state changes. A part off screen
// is never drawn, so it costs nothing. The networks are worked out here (as js/ui/overlays.js does) and re-read twice a
// second, never through power.js's own hourly cache. Nothing here writes sim state.

import { PAL as P, RAMP } from './palette.js';
import { board, block } from './kit.js';
import { bake, peek, NPX } from './pixel.js';
import * as SP from '../sprites.js';
import * as UT from '../../data/structures/utility.js';
import * as ME from '../../game/world/mechanisms.js';
import { buildTopology, sourceMake, isPowerPart, useNow, shaftCap } from '../../game/world/power.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import * as CONTENT from '../../game/core/content.js';
import { TILE as T, TER, W as GW, H as GH, PLANE } from '../../game/core/grid.js';
import { MV, cue } from '../audio/machines.js';

const DW = RAMP.darkwood, WD = RAMP.wood, IR = RAMP.iron, ST = RAMP.steel, GR = RAMP.granite, WA = RAMP.water, GD = RAMP.gold, CU = RAMP.copper;
const POWER = UT.POWER || {};
const SENSOR = UT.SENSOR || {};
const TAU = Math.PI * 2;

// ---- pieces ----------------------------------------------------------------------------------------------------------
/** A toothed gear at (cx, cy): f in quarter steps of a tooth; ramp r, hub colour h. */
function gear(p, cx, cy, r, f, rim, hub, teeth = 8) {
  p.disc(cx + 0.5, cy + 0.5, r + 0.5, rim[1]); p.ring(cx, cy, r, rim[0]);
  const spokes = r > 3 ? 4 : 0;
  for (let a = 0; a < teeth; a++) {
    const t = ((a + f / 4) / teeth) * TAU, c = Math.cos(t), s = Math.sin(t);
    p.px(Math.round(cx + c * (r + 1)), Math.round(cy + s * (r + 1)), rim[s < 0 ? 3 : 2]);
  }
  for (let a = 0; a < spokes; a++) { const t = ((a + (f / 4) * (spokes / teeth)) / spokes) * TAU; p.line(cx, cy, Math.round(cx + Math.cos(t) * (r - 1)), Math.round(cy + Math.sin(t) * (r - 1)), rim[3]); }
  p.rect(cx - (r > 3 ? 1 : 0), cy - (r > 3 ? 1 : 0), r > 3 ? 3 : 1, r > 3 ? 3 : 1, hub[2]); p.px(cx, cy, hub[3]);
}
/** A spoked wheel: two rims, n spokes and a paddle or slat at each. One spoke is pale, so a turn can be followed. */
function wheel(p, cx, cy, r, f, n, paddle) {
  p.ring(cx, cy, r, DW[1]); p.ring(cx, cy, r - 1, WD[1]); p.ring(cx, cy, r - 2, DW[0]);
  for (let a = 0; a < n; a++) {
    const t = ((a + f / 4) / n) * TAU, c = Math.cos(t), s = Math.sin(t);
    p.line(cx, cy, Math.round(cx + c * (r - 1)), Math.round(cy + s * (r - 1)), a % 2 ? DW[2] : WD[2]);
    const x = Math.round(cx + c * r), y = Math.round(cy + s * r);
    if (paddle) { p.rect(x - 1, y - 1, 3, 3, WD[1]); p.hl(x - 1, y - 1, 3, WD[3]); } else p.px(x, y, WD[3]);
  }
  p.rect(cx - 1, cy - 1, 3, 3, IR[1]); p.px(cx - 1, cy - 1, IR[3]);
}
/** A sensor's telltale: a small lamp that is bright when it is on. */
function telltale(p, x, y, on) { p.rect(x, y, 4, 4, IR[0]); p.rect(x + 1, y + 1, 2, 2, on ? P.flame : P.umber0); if (on) p.px(x + 1, y + 1, P.bone); }
/** A padlock, 6 x 7. */
function lock(p, x, y) { p.rect(x + 1, y, 4, 4, IR[3]); p.rect(x + 2, y + 1, 2, 3, P.night); p.rect(x, y + 3, 6, 4, P.danger); p.hl(x, y + 3, 6, P.orange); p.px(x + 2, y + 5, P.night); p.px(x + 3, y + 5, P.night); }

// ---- gates -----------------------------------------------------------------------------------------------------------
/** A gate leaf's face (x, y, w, h): timber planks on two ledges, or an iron grille with rivets. */
function leaf(p, x, y, w, h, iron) {
  if (iron) {
    p.rect(x, y, w, h, IR[0]);
    for (let i = x + 1; i < x + w - 1; i += 3) { p.vl(i, y, h, IR[2]); p.vl(i + 1, y, h, IR[1]); }
    for (let j = y + 3; j < y + h; j += 7) { p.hl(x, j, w, IR[2]); p.hl(x, j + 1, w, IR[1]); for (let i = x + 1; i < x + w; i += 6) p.px(i, j, ST[3]); }
  } else {
    p.rect(x, y, w, h, WD[1]);
    for (let i = x; i < x + w; i += 3) { p.vl(i, y, h, WD[0]); p.px(i + 1, y + 2 + (i % 5), WD[2]); }
    p.hl(x, y, w, WD[3]);
    for (const j of [y + 4, y + h - 6]) { p.rect(x, j, w, 2, DW[2]); p.hl(x, j, w, WD[2]); }
  }
}
function gate(p, o, iron) {
  const { W, H } = o, post = iron ? GR : DW, pw = W > 16 ? 4 : 3;
  if (o.ns) {   // a run going north to south: seen edge on, posts at each end
    const cx = W >> 1, dark = 5;
    p.rect(cx - 3, 2, 6, H - 4, P.night);
    block(p, cx - 4, -9, 8, 9, post); block(p, cx - 4, H - 10, 8, 10, post);
    if (o.v === 1) { p.rect(cx + 3, 0, 4, H - 10, iron ? IR[2] : WD[2]); p.vl(cx + 6, 0, H - 10, iron ? IR[0] : WD[0]); p.dither(cx - 3, dark, 6, H - 16, P.slate0, 6); return; }
    p.rect(cx - 2, -7, 4, H - 2, iron ? IR[1] : WD[1]); p.vl(cx - 2, -7, H - 2, iron ? IR[3] : WD[3]); p.vl(cx + 1, -7, H - 2, iron ? IR[0] : WD[0]);
    for (let y = -4; y < H - 11; y += 5) p.hl(cx - 2, y, 4, iron ? ST[2] : DW[1]);
    if (o.v === 2) { p.rect(cx - 6, (H >> 1) - 5, 12, 3, iron ? IR[2] : DW[2]); p.hl(cx - 6, (H >> 1) - 5, 12, iron ? ST[3] : WD[3]); lock(p, cx - 3, (H >> 1) - 3); }
    return;
  }
  const x = pw, w = W - pw * 2, y = -10, h = H + 10;
  if (o.v === 1) {   // raised (iron) or swung back (timber): the way through is dark and wide
    p.rect(x, y, w, h, P.night); p.dither(x, H - 7, w, 7, P.slate0, 6);
    if (iron) { leaf(p, x, y, w, 6, true); for (let i = x + 1; i < x + w - 1; i += 3) p.vl(i, y + 6, 2, ST[2]); }
    else { p.rect(x, y + 2, 3, h - 2, WD[2]); p.vl(x + 2, y + 2, h - 2, WD[0]); p.hl(x, y + 6, 3, IR[2]); if (W > 16) { p.rect(x + w - 3, y + 2, 3, h - 2, WD[2]); p.vl(x + w - 3, y + 2, h - 2, WD[0]); p.hl(x + w - 3, y + 6, 3, IR[2]); } }
  } else {
    leaf(p, x, y, w, h, iron);
    if (W > 16) p.vl((W >> 1) - 1, y, h, iron ? P.night : DW[0]);
    if (o.v === 2) {   // a drop bar across, and a red padlock
      const by = y + 11;
      p.rect(x - 1, by, w + 2, 4, iron ? IR[2] : DW[2]); p.hl(x - 1, by, w + 2, iron ? ST[3] : WD[3]); p.hl(x - 1, by + 3, w + 2, P.ink);
      lock(p, (W >> 1) - 3, by + 1);
    } else p.rect((W >> 1) + (W > 16 ? 1 : 2), y + 14, 1, 2, P.gold);
  }
  block(p, 0, -12, pw, H + 12, post); block(p, W - pw, -12, pw, H + 12, post);
  if (iron) block(p, 0, -14, W, 4, GR); else board(p, -1, -13, W + 2, 3, WD);
}
/** A sluice: a board in a frame that rises on a rack; water runs under it when it is up. */
function sluice(p, o, iron) {
  const f = iron ? GR : DW, up = o.v === 1;
  p.rect(3, 3, 10, 13, up ? WA[1] : P.night);
  if (up) { for (let y = 6; y < 15; y += 3) p.hl(4 + ((y + o.n * 2) % 5), y, 4, WA[3]); p.hl(3, 15, 10, WA[2]); } else p.hl(3, 15, 10, WA[2]);
  const y = up ? -8 : 2, h = up ? 8 : 12;
  leaf(p, 3, y, 10, h, iron);
  p.vl(7, -12, 12, IR[2]); p.vl(8, -12, 12, IR[0]); for (let j = -11; j < 0; j += 2) p.px(9, j, IR[3]);
  block(p, 0, -6, 3, 22, f); block(p, 13, -6, 3, 22, f);
  if (up) { p.rect(0, -8, 3, 2, P.moss3); p.rect(13, -8, 3, 2, P.moss3); }
  if (o.v === 2) lock(p, 5, 5);
}

// ---- the looks -------------------------------------------------------------------------------------------------------
export const MACH = {
  lever(p, o) {   // a timber stock with an iron quadrant; the arm stands, lies left or lies right, its grip coloured
    p.shadow(8, 14, 7, 2, 6);
    block(p, 1, 10, 14, 5, GR); p.rect(3, 6, 10, 5, DW[1]); p.hl(3, 6, 10, WD[3]); p.hl(3, 10, 10, DW[0]);
    p.hl(4, 7, 8, IR[1]); for (const x of [4, 8, 11]) p.px(x, 7, IR[3]);
    const [tx, ty, c, hi] = o.v === 1 ? [0, -4, P.moss3, P.bone] : o.v === 2 ? [15, -4, P.danger, P.peach] : [8, -9, P.gold, P.flame];
    for (const d of [0, 1]) p.line(7 + d, 8, tx + d - (tx > 8 ? 1 : 0), ty, d ? DW[1] : WD[3]);
    p.rect(tx - 2, ty - 3, 5, 5, c); p.hl(tx - 2, ty - 3, 5, hi); p.hl(tx - 2, ty + 1, 5, DW[0]);
    if (o.v === 1) { p.px(3, 12, P.moss3); p.px(4, 12, P.moss3); } else if (o.v === 2) { p.px(11, 12, P.danger); p.px(12, 12, P.danger); } else { p.px(7, 12, P.gold); p.px(8, 12, P.gold); }
  },
  plate(p, o) {   // a flagstone in an iron rim: proud of it, or sunk with the catch showing
    const d = o.v ? 2 : 0;
    p.rect(1, 4, 14, 11, IR[0]); p.hl(1, 4, 14, IR[2]); p.vl(1, 4, 11, IR[2]);
    if (d) p.rect(2, 5, 12, 9, P.ink);
    block(p, 3, 4 + d, 10, 8, GR); p.dither(4, 5 + d, 8, 6, GR[0], 3);
    if (d) { p.rect(6, 7, 4, 3, P.danger); p.hl(6, 7, 4, P.orange); } else { p.hl(3, 12, 10, GR[0]); p.hl(3, 13, 10, P.ink); p.rect(7, 7, 2, 2, IR[1]); }
  },
  woodgate(p, o) { gate(p, o, false); },
  irongate(p, o) { gate(p, o, true); },
  woodsluice(p, o) { sluice(p, o, false); },
  ironsluice(p, o) { sluice(p, o, true); },

  water(p, o) {   // a float in a slatted timber well; it lifts a striped rod against the mark
    p.shadow(8, 14, 7, 2, 6);
    const on = o.v === 1, y = on ? 1 - (o.n & 1) : 8;
    p.rect(2, 1, 12, 14, DW[0]); p.rect(3, 2, 10, 12, P.night);
    const wl = on ? 5 : 11; p.rect(3, wl, 10, 14 - wl, WA[1]); p.hl(3, wl, 10, WA[3]); p.hl(4 + (o.n & 3) * 2, wl + 2, 2, WA[2]);
    p.rect(7, y - 13, 2, 14, WD[3]); for (let j = y - 12; j < y; j += 4) p.rect(7, j, 2, 2, P.danger);
    p.rect(4, y, 8, 4, P.orange); p.hl(4, y, 8, P.sand); p.hl(4, y + 3, 8, P.ember0);
    for (const x of [1, 13]) { p.rect(x, -8, 2, 23, WD[1]); p.vl(x, -8, 23, WD[3]); }
    board(p, 0, 12, 16, 3, WD); board(p, 1, -8, 5, 2, WD); board(p, 10, -8, 5, 2, WD);
    telltale(p, 11, -13, on);
  },
  heat(p, o) {    // a coil of two metals on an iron plate; hot, it unwinds and swings its pointer to the red mark
    p.shadow(8, 14, 6, 2, 6);
    const on = o.v === 1, g = on && (o.n & 1);
    p.rect(6, 6, 4, 9, IR[1]); p.vl(6, 6, 9, IR[3]); block(p, 3, 12, 10, 3, IR);
    p.disc(8, 0, 8, IR[0]); p.disc(8, 0, 7, on ? P.ember0 : DW[0]);
    let px = 7, py = 0;   // one clean spiral: two turns and a bit cold, let out to the rim when hot
    for (let a = 1; a <= 26; a++) { const t = a * 0.6 + (on ? 1.2 : 0), r = a * (on ? 0.25 : 0.2), x = Math.round(7 + Math.cos(t) * r), y = Math.round(Math.sin(t) * r); p.line(px, py, x, y, on ? (a % 6 < 2 + g ? P.flame : P.orange) : CU[3]); px = x; py = y; }
    p.rect(13, -8, 2, 3, P.danger); p.rect(1, -8, 2, 3, P.slate3);
    if (on) p.line(8, -1, 13, -7, P.bone); else p.line(8, -1, 3, -7, P.bone);
    p.hl(3, -11, 10, IR[2]); if (on) { p.px(5 + g, -13, P.orange); p.px(10 - g, -14, P.gold); }
  },
  air(p, o) {     // a brass lamp with a moth round it: a tall flame in good air; in bad air a blue bead, the moth fallen
    p.shadow(8, 14, 6, 2, 6);
    const on = o.v === 1, n = o.n & 3;
    p.rect(2, 12, 12, 3, GD[1]); p.hl(2, 12, 12, GD[3]); p.rect(3, -5, 10, 17, on ? P.slate0 : P.umber0);
    if (on) { p.dither(3, -5, 10, 10, P.plum1, 6); p.rect(7, 8, 2, 3, P.shallow); p.px(7, 8, P.frost); p.rect(4, 10, 2, 1, P.slate3); p.rect(10, 11, 3, 1, P.slate3); p.px(11, 10, P.mist); }
    else {
      p.dither(4, -4, 8, 14, P.umber2, 7);
      p.rect(6, 3, 4, 7, P.orange); p.rect(6 + (n >> 1 & 1), 0, 3, 8, P.gold); p.rect(7, 1 - (n & 1), 2, 8, P.flame); p.rect(7, 6, 2, 3, P.bone);
      const [mx, my] = [[4, -3], [9, -4], [10, -1], [5, -2]][n]; p.rect(mx, my + (n & 1), 1, 2, P.bone); p.rect(mx + 2, my + (n & 1), 1, 2, P.bone); p.px(mx + 1, my + 1, P.sand);
    }
    p.rect(7, 10, 2, 2, IR[2]);
    for (const x of [2, 13]) p.vl(x, -6, 18, GD[x === 2 ? 3 : 1]);
    p.hl(2, -6, 12, GD[2]); p.hl(3, -7, 10, GD[1]); p.hl(5, -8, 6, GD[2]); p.rect(7, -11, 2, 3, IR[2]); p.hl(6, -12, 4, IR[3]);
    telltale(p, 12, -14, on);
  },
  foe(p, o) {     // a great listening horn on a timber post; a carved eye in its mouth is lidded, or wide and red
    p.shadow(8, 14, 6, 2, 6);
    const on = o.v === 1, r = on ? P.danger : null;
    p.rect(6, 4, 4, 11, DW[1]); p.vl(6, 4, 11, WD[2]); p.line(3, 14, 6, 9, DW[2]); p.line(12, 14, 9, 9, DW[2]); board(p, 3, 13, 10, 2, WD);
    p.rect(0, 1, 4, 3, CU[1]); p.hl(0, 1, 4, CU[3]); p.rect(3, 0, 5, 5, CU[1]); p.hl(3, 0, 5, CU[3]);   // the ear piece
    p.ellipse(8, -4, 8, 8, CU[1]); p.ring(8, -4, 7, CU[3]); p.ellipse(8.5, -3.5, 6, 6, P.umber0);
    if (on) { const lx = [0, 1, 0, -1][o.n & 3]; p.ellipse(8.5, -3.5, 5.5, 4, P.bone); p.rect(7 + lx, -6, 4, 5, r); p.rect(8 + lx, -5, 2, 3, P.ink); p.px(7 + lx, -6, P.flame); for (const y of [-12, 4]) { p.px(1, y, P.danger); p.px(15, y, P.danger); } }
    else { p.ellipse(8.5, -3.5, 5.5, 3, WD[1]); p.hl(4, -4, 9, P.ink); for (const x of [5, 8, 11]) p.px(x, -3, P.ink); }
  },
  pressure(p, o) {   // a brass dial on a copper stub: the needle lies left, or stands hard over in the red with steam at the valve
    p.shadow(8, 14, 6, 2, 6);
    const on = o.v === 1, n = on ? o.n & 1 : 0;
    p.rect(2, 11, 12, 4, CU[1]); p.hl(2, 11, 12, CU[3]); p.hl(2, 14, 12, CU[0]); for (const x of [2, 12]) { p.rect(x, 10, 2, 6, CU[2]); p.vl(x, 10, 6, CU[3]); }
    p.rect(7, 6, 3, 6, GD[1]); p.vl(7, 6, 6, GD[3]);
    p.disc(8, -1, 8, GD[0]); p.disc(8, -1, 7, GD[2]); p.disc(8.5, -0.5, 6, P.bone);
    p.rect(3, -2, 2, 3, P.moss3); p.rect(4, -4, 2, 2, P.moss3); p.rect(7, -6, 3, 2, P.gold); p.rect(11, -4, 2, 2, P.danger); p.rect(12, -2, 2, 3, P.danger);
    if (on) p.line(8, 0, 12, -3 + n, P.ink); else p.line(8, 0, 5, -2, P.ink);
    p.rect(8, 0, 1, 1, P.danger); p.hl(6, 3, 5, IR[2]);
    if (on) { p.px(13 + n, -9, P.mist); p.px(14, -11 + n, P.bone); }
  },
  bell(p, o) {    // a bronze bell on a gallows post; ringing, it swings with its clapper and throws sound marks
    p.shadow(6, 14, 5, 2, 6);
    p.rect(2, -16, 3, 31, DW[1]); p.vl(2, -16, 31, WD[2]); board(p, 1, -17, 14, 3, WD); p.line(5, -9, 9, -14, DW[2]); block(p, 0, 12, 7, 3, GR);
    const s = o.v === 1 ? [-2, 0, 2, 0][o.n & 3] : 0, x = 10;
    p.rect(x, -14, 1, 2, IR[3]);
    for (let j = 0; j < 9; j++) { const w = j < 2 ? 1 : j < 6 ? 2 : j < 8 ? 3 : 4, cx = x + Math.round((s * j) / 8); p.hl(cx - w, -12 + j, w * 2 + 1, CU[1]); p.px(cx - w, -12 + j, CU[3]); p.px(cx - w + 1, -12 + j, CU[2]); p.px(cx + w, -12 + j, CU[0]); }
    p.rect(x + Math.round(s * 1.4), -3, 2, 3, IR[1]);
    if (o.v === 1 && (o.n & 1) === 0) { const d = s < 0 ? -1 : 1, ex = d < 0 ? 4 : 15; p.px(ex, -9, P.flame); p.px(ex, -5, P.flame); p.px(ex + d, -11, P.gold); p.px(ex + d, -3, P.gold); p.px(ex + d, -7, P.flame); }
  },

  axle(p, o) {    // a banded shaft between bearings; an iron key on it goes round, so a still shaft is plainly still
    const { W, H, n } = o, v = !(o.rot & 1), key = [0, 1, 2, 9][n];
    p.shadow(W >> 1, H - 3, 6, 2, 6);
    if (v) {
      const x = (W >> 1) - 2; p.rect(x, -2, 5, H + 2, WD[1]); p.vl(x, -2, H + 2, WD[3]); p.vl(x + 4, -2, H + 2, DW[0]);
      for (const y of [1, 9]) { p.hl(x, y, 5, IR[2]); p.hl(x, y + 1, 5, IR[1]); if (key < 5) p.rect(x + key + 1, y, 1, 2, ST[3]); }
      if (key < 5) p.vl(x + 1 + key, 3, 5, P.sand);
      block(p, x - 2, H - 6, 9, 4, GR);
    } else {
      const y = (H >> 1) - 4; p.rect(0, y, W, 5, WD[1]); p.hl(0, y, W, WD[3]); p.hl(0, y + 4, W, DW[0]);
      for (const x of [1, 12]) { p.vl(x, y, 5, IR[2]); p.vl(x + 1, y, 5, IR[1]); if (key < 5) p.rect(x, y + key + 1, 2, 1, ST[3]); }
      if (key < 5) p.hl(4, y + 1 + key, 7, P.sand);
      block(p, (W >> 1) - 3, y + 5, 6, 5, GR);
    }
  },
  gearbox(p, o) { // an iron-bound frame with a big timber gear driving a small brass one
    const { W, H, n } = o;
    p.shadow(W >> 1, H - 2, 7, 2, 6);
    p.rect(1, -6, W - 2, H + 4, DW[0]); p.rect(2, -5, W - 4, H + 2, P.night);
    gear(p, 6, 2, 5, n, WD, IR); gear(p, 12, 9, 2, 3 - n, GD, IR, 6);
    p.hl(1, -6, W - 2, IR[3]); p.hl(1, H - 3, W - 2, IR[1]); for (const x of [1, W - 2]) p.vl(x, -6, H + 4, IR[2]);
    for (const [x, y] of [[1, -6], [W - 2, -6], [1, H - 3], [W - 2, H - 3]]) p.px(x, y, GD[2]);
  },
  treadwheel(p, o) { // a slatted wheel in an A-frame; the slats and one pale spoke pair show the turn
    const { W, H, n } = o, cx = W >> 1, cy = (H >> 1) - 5, r = 15;
    p.shadow(cx, H - 3, cx - 2, 3, 8);
    p.disc(cx + 0.5, cy + 0.5, r, P.umber0); p.dither(cx - 9, cy + 4, 19, 9, DW[1], 7);
    wheel(p, cx, cy, r, n, 8, false);
    for (let a = 0; a < 16; a++) { const t = ((a + n / 4) / 16) * TAU; p.px(Math.round(cx + Math.cos(t) * (r - 3)), Math.round(cy + Math.sin(t) * (r - 3)), a % 4 ? WD[2] : P.sand); }
    p.line(cx - 12, H - 5, cx - 1, cy, WD[1]); p.line(cx + 12, H - 5, cx + 1, cy, WD[0]); p.rect(cx - 1, cy - 1, 3, 3, IR[2]); p.px(cx, cy, IR[3]);
    board(p, 1, H - 6, W - 2, 4, WD);
  },
  waterwheel(p, o) { // paddles in a race of moving water; the foam runs only while the wheel does
    const { W, H, n } = o, cx = W >> 1, cy = (H >> 1) - 5, r = Math.min(10, (W >> 1) - 3);
    p.rect(1, H - 7, W - 2, 7, WA[1]); p.hl(1, H - 7, W - 2, WA[2]);
    p.rect(cx - 13, cy - 1, 3, H - cy - 1, DW[1]); p.rect(cx + 11, cy - 1, 3, H - cy - 1, DW[1]); board(p, cx - 14, cy - 2, 5, 2, WD); board(p, cx + 10, cy - 2, 5, 2, WD);
    wheel(p, cx, cy, r, n, 8, true);
    p.rect(1, H - 4, W - 2, 4, WA[1]);
    for (let x = 2; x < W - 4; x += 8) { p.hl(x + n * 2 - (x + n * 2 > W - 4 ? 8 : 0), H - 3, 3, WA[3]); p.hl(x + ((n * 2 + 4) & 7), H - 5, 2, WA[2]); }
    p.px(cx - 4 + n, H - 6, P.frost); p.px(cx + 3 + n, H - 5, P.bone);
  },
  windmill(p, o) { // a timber tower, four cloth sails a quarter turn apart
    const { W, H, n } = o, cx = W >> 1, hy = -6;
    p.shadow(cx, H - 2, cx - 3, 2, 8);
    for (let y = -10; y < H - 1; y++) { const hw = Math.round(4 + ((y + 10) / (H + 10)) * (W / 2 - 6)); p.hl(cx - hw, y, hw * 2, y & 3 ? WD[1] : WD[0]); p.px(cx - hw, y, WD[3]); p.px(cx + hw - 1, y, WD[0]); }
    p.rect(cx - 3, H - 10, 6, 9, P.night); p.hl(cx - 4, H - 11, 8, WD[3]); p.rect(cx - 2, 7, 4, 4, P.umber0);
    for (let a = 0; a < 4; a++) {
      const t = (a + n / 4) * (Math.PI / 2) + 0.4, c = Math.cos(t), s = Math.sin(t);
      for (let k = 3; k <= 14; k++) for (let q = 1; q <= 3; q++) p.px(Math.round(cx + c * k - s * q), Math.round(hy + s * k + c * q), q === 3 || k % 4 === 0 ? P.slate3 : s < 0 ? P.bone : P.mist);
      p.line(cx, hy, Math.round(cx + c * 15), Math.round(hy + s * 15), DW[2]);
    }
    p.disc(cx + 0.5, hy + 0.5, 2, IR[1]); p.px(cx, hy, IR[3]);
  },
  fan(p, o) {     // a leather bellows on a frame, worked by a brass crank; it breathes while it runs
    const n = o.n, sq = [0, 2, 4, 2][n], t = (n / 4) * TAU - 0.8;
    p.shadow(8, 14, 7, 2, 6);
    p.vl(2, -2, 16, DW[2]); p.vl(13, -2, 16, DW[2]); p.hl(2, 12, 12, WD[2]);
    for (let y = sq - 1; y < 11; y++) p.hl(4 - (y & 1), y, 8 + (y & 1) * 2, y & 1 ? P.umber3 : P.umber1);
    board(p, 2, sq - 3, 11, 3, WD); board(p, 2, 10, 11, 3, WD); p.rect(0, 8, 3, 2, GD[1]);
    gear(p, 9, -8, 4, n, GD, IR); p.line(9, -8, Math.round(9 + Math.cos(t) * 4), Math.round(-8 + Math.sin(t) * 4), IR[0]);
    p.vl(8, -4, sq + 2, IR[3]);
  },
};
/** Px above the footprint a look may use. */
const TOP = 26, SIDE = 4;
export const MACH_TOP = Object.freeze({ machine2: TOP });

// ---- which look ------------------------------------------------------------------------------------------------------
const LOOKS = new Map();
const BY_ID = Object.freeze({ lever: 'lever', plate: 'plate', gate: 'irongate', floodgate: 'ironsluice', sluice: 'woodsluice', channelgate: 'ironsluice', alarmbell: 'bell', axle: 'axle', gearbox: 'gearbox',
  treadwheel: 'treadwheel', waterwheel: 'waterwheel', windmill: 'windmill', bellowsfan: 'fan' });
const senses = (id) => (SENSOR[id] ? SENSOR[id].senses : null);
/** The look of structure id: 'lever', 'water', 'irongate' ..., or null (the kit draws it as before). */
export function lookOf(id) {
  let k = LOOKS.get(id);
  if (k !== undefined) return k;
  k = BY_ID[id] || (MACH[senses(id)] ? senses(id) : null) || (/^(wood|timber)_?gate$/.test(id) ? 'woodgate' : null);
  LOOKS.set(id, k);
  return k;
}
const isGateLook = (k) => k === 'woodgate' || k === 'irongate';
/** Drive parts the kit bakes in two frames: they keep their art and take their speed from the drive. */
const TWO = Object.freeze(['triphammer', 'poweredbellows', 'powersaw', 'millstonedrive', 'lensgrinder', 'millrace', 'triphammermill', 'hoist', 'cartwinch', 'screwpump']);
const TURNS = new Set(['axle', 'gearbox', 'treadwheel', 'waterwheel', 'windmill', 'fan']);

/** Rows for keys.js: every sensor and the timber gate (drawn on the `machine2` base by key). */
export const MACH_STRUCTS = Object.freeze([
  ...Object.keys(SENSOR).filter((id) => MACH[senses(id)]).map((id) => [id, 'machine2', 'wood', 1, 1]),
  ...(UT.DATA && UT.DATA.structure || []).filter((d) => lookOf(d.id) === 'woodgate').map((d) => [d.id, 'machine2', 'wood', d.size[0], d.size[1]]),
]);
const partO = { W: 16, H: 16, v: 0, n: 0, rot: 0, ns: false };
/** The kit base for build cards and ghosts (index.js ALL_PARTS). */
export const MACH_PARTS = Object.freeze({
  machine2(p, o) { const f = MACH[lookOf((o.key || '').replace(/^struct\./, ''))]; if (!f) return; partO.W = o.W; partO.H = o.H; partO.v = 0; partO.n = 0; partO.rot = o.rot | 0; partO.ns = o.H > o.W; f(p, partO); },
});

const KEYS = new Map();
/** The baked sprite of a look (world units: { c, w, h, ax, ay }). */
export function machSprite(look, W, H, v = 0, n = 0, rot = 0, ns = false) {
  const code = (v & 3) | ((n & 3) << 2) | ((rot & 1) << 4) | (ns ? 32 : 0) | ((W >> 4) << 6) | ((H >> 4) << 9);
  let a = KEYS.get(look); if (!a) KEYS.set(look, (a = new Map()));
  let k = a.get(code); if (!k) a.set(code, (k = `mach:${look}:${code}`));
  const hit = peek(k);
  if (hit) return hit;
  const sp = bake(k, W + SIDE * 2, H + TOP + SIDE, SIDE, TOP, (p) => { p.ox = SIDE; p.oy = TOP; MACH[look](p, { W, H, v, n, rot, ns }); });
  sp.k = k;
  return sp;
}

// ---- the clock and the drive -----------------------------------------------------------------------------------------
const FPS = 9, STEPS = 4;          // quarter-tooth steps a second at full share; speeds come in 4 steps above stopped
const CK = { t: -1, tick: -1, moved: -9, run: 0, phase: new Float64Array(STEPS + 1), slow: 0, still: false };
/** Advance the shared clock once a drawn frame. It stands while the sim's tick stands (paused) or motion is reduced. */
export function tickClock(ctx, s) {
  const t = ctx.time || 0;
  if (t === CK.t) return;
  const dt = CK.t < 0 || t < CK.t ? 0 : Math.min(0.1, t - CK.t);
  if (t < CK.t) CK.moved = -9;
  CK.t = t; CK.still = !!ctx.reduceMotion;
  if (s && s.tick !== CK.tick) { CK.tick = s.tick; CK.moved = t; }
  CK.run = t - CK.moved < 0.35 ? 1 : 0;
  if (!CK.run || CK.still) return;
  for (let k = 1; k <= STEPS; k++) CK.phase[k] = (CK.phase[k] + (dt * FPS * k) / STEPS) % 4096;
  CK.slow += dt;
}
/** The frame 0-3 of a part turning at share sh (0-1); a stopped part rests on frame 0. */
export function frameOf(sh, x = 0, y = 0) { const k = Math.min(STEPS, Math.ceil(sh * STEPS)); return k <= 0 || CK.still ? 0 : ((CK.phase[k] | 0) + ((x + y) & 1) * 2) & 3; }
const slowFrame = (b, hz) => (CK.still ? 0 : ((CK.slow * hz + (b.id & 3)) | 0) & 3);

let NET = { s: null, at: -9, sig: -1, nets: [], of: new Map() };
/** Work out the drive networks again when the parts changed, and their shares twice a second. */
function refreshDrive(s) {
  if (NET.s === s && CK.t >= NET.at && CK.t - NET.at < 0.5) return;
  let sig = s.bld.length;
  for (const b of s.bld) if (b && isPowerPart(b)) sig = (Math.imul(sig, 31) + b.id * 7 + (b.rot | 0)) | 0;
  if (NET.s !== s || NET.sig !== sig) { NET.nets = buildTopology(s); NET.of = new Map(); for (const n of NET.nets) for (const id of n.parts) NET.of.set(id, n); }
  NET.s = s; NET.sig = sig; NET.at = CK.t;
  for (const n of NET.nets) {
    let make = 0, use = 0;
    for (const id of n.sources) make += sourceMake(s, s.bld[id]);
    for (const id of n.consumers) use += s.bld[id] ? useNow(s, s.bld[id]) : 0;
    make = Math.min(make, shaftCap(s));
    n.share = make <= 0 ? 0 : use > 0 ? Math.min(100, Math.floor((make * 100) / use)) : 100;
  }
}
export const MOTORED = new Map();   // v0.11.0 MART: machines with a motor, by id: its current 0-1 (js/engine/art/modern.js fills it)
const SOLO = new Map();   // a source outside any network, by id: [share, read at]
/** How fast part b turns, 0-1: its network's share; a lone source by what it makes; a lone consumer or shaft stands. */
export function shareOf(s, b) {
  const r = POWER[b.def], fan = lookOf(b.def) === 'fan';
  if (!(r || fan) || b.st !== 'done') return 0;
  refreshDrive(s);
  const n = NET.of.get(b.id);
  if ((fan || (r.use | 0) > 0) && modeOf(s, b) === 2) return 0;   // a lever or sensor holds it still
  if (MOTORED.size) { const mo = MOTORED.get(b.id); if (mo > 0) return mo; }   // v0.11.0 MART: a motor turns it, whatever its shaft does
  if (n) return n.share / 100;
  if (fan) return 0.5;                                            // on no shaft: cranked by hand
  if (!(r.make > 0)) return 0;
  let e = SOLO.get(b.id);
  if (!e || CK.t - e[1] > 0.5 || CK.t < e[1]) SOLO.set(b.id, (e = [Math.min(1, sourceMake(s, b) / r.make), CK.t]));
  return e[0];
}

// ---- state -----------------------------------------------------------------------------------------------------------
const modeOf = (s, b) => { try { return (ME.isGate(b) ? ME.gateMode(s, b) : ME.mechState(s, b.id)) | 0; } catch (_) { return 0; } };
/** Anyone on gate b's tiles (a shut gate swings for the hold's own folk). */
function crossed(s, b, w, h) {
  const z = b.z | 0, on = (c) => { const x = Math.floor(c.x / T), y = Math.floor(c.y / T); return x >= b.x && x < b.x + w && y >= b.y && y < b.y + h && (c.z | 0) === z; };
  for (const c of s.col || []) if (on(c)) return true;
  return false;
}
/** The lamp b is held out by a lever or a sensor (render/kit.js fireCold asks: no flame, no glow). */
export function lampOut(s, b) { try { return !!s && !!s.colony && b.st === 'done' && ME.mechState(s, b.id) === 2 && ME.isLamp(b); } catch (_) { return false; } }
/** The state number of b's look (see the header). s: the bound colony. */
export function machState(s, b, look = lookOf(b.def), w = 1, h = 1) {
  if (!s || b.st !== 'done') return 0;
  if (look === 'plate') return modeOf(s, b) > (s.tick | 0) ? 1 : 0;
  if (senses(b.def)) return modeOf(s, b) ? 1 : 0;   // its saved mark (sensors.js), so a frame never takes a reading
  if (look === 'bell') return ME.bellRinging(s, b) ? 1 : 0;
  const m = Math.min(2, Math.max(0, modeOf(s, b)));
  if (isGateLook(look) && m === 0 && crossed(s, b, w, h)) return 1;
  return m;
}
const SEEN = new Map();   // id -> { v, at, m }: a machine's state, re-read 5 times a second, and the last mode heard
function seen(s, b, look, w, h) {
  let e = SEEN.get(b.id);
  if (e && e.b === b && CK.t >= e.at && CK.t - e.at < 0.2 && e.tick0 <= s.tick) return e.v;
  const v = machState(s, b, look, w, h), fresh = !e || e.b !== b || CK.t - e.at > 1.5 || CK.t < e.at;   // back in view: no sound for old news
  if (!fresh && v !== e.v && CK.run) { const x = (b.x + w / 2) * T; if (look === 'bell') { /* rings below */ } else if (look === 'woodgate' || look === 'irongate' || look === 'woodsluice' || look === 'ironsluice') { if (modeOf(s, b) !== e.m) cue('gateshut', x); } else cue('clunk', x); }
  if (!e || e.b !== b) { if (SEEN.size > 2000) SEEN.clear(); SEEN.set(b.id, (e = { b, v, at: 0, m: 0, tick0: 0 })); }
  e.v = v; e.at = CK.t; e.m = modeOf(s, b); e.tick0 = s.tick;
  return v;
}

// ---- drawing ---------------------------------------------------------------------------------------------------------
function puffSprite(r) { return bake(skeyOf(r), 9, 9, 4, 4, (p) => { p.disc(4.5, 4.5, r, P.mist); p.disc(4, 4, Math.max(1, r - 1), P.bone); if (r > 2) p.dither(1, 5, 7, 3, P.slate3, 5); }, { outline: false }); }
const PKEY = ['', 'mach:puff:1', 'mach:puff:2', 'mach:puff:3', 'mach:puff:4'], skeyOf = (r) => PKEY[r];
/** Steam at (x, y): three puffs that rise, widen and thin; one still puff with Reduce motion. */
export function drawSteam(g, x, y, seed = 0) {
  const n = CK.still ? 1 : 3;
  for (let k = 0; k < n; k++) {
    const f = CK.still ? 0.35 : (CK.slow * 0.55 + k / 3 + (seed % 7) / 7) % 1, r = 1 + ((f * 3.9) | 0), sp = peek(PKEY[r]) || puffSprite(r);
    g.globalAlpha = 0.75 * (1 - f);
    g.drawImage(sp.c, Math.round((x + Math.sin(f * 4 + seed) * 4 + f * 8) / 2) * 2 - sp.ax, Math.round((y - f * 30) / 2) * 2 - sp.ay, sp.w, sp.h);
  }
  g.globalAlpha = 1;
}
function heard(sh, b, w) { MV.n += sh; MV.x += sh * (b.x + w / 2) * T; }
function badge(g, b, w, h, v) {   // a linked door, pump or bridge held by a lever: a small green or red mark on its sill
  const x = (b.x + w / 2) * T - 6, y = (b.y + h) * T - 10;
  g.fillStyle = P.ink; g.fillRect(x - 2, y - 2, 16, 10);
  g.fillStyle = v === 2 ? P.danger : P.moss3; g.fillRect(x, y, 12, 6);
  g.fillStyle = P.bone; if (v === 2) g.fillRect(x + 2, y + 2, 8, 2); else { g.fillRect(x + 4, y + 2, 4, 2); }
}

const AJAR = new WeakMap();
/** Door b seen held open (the kit's door reads b.open); a view on b, never a change to it. */
function ajar(b) { let v = AJAR.get(b); if (!v) AJAR.set(b, (v = Object.create(b, { open: { value: true } }))); return v; }
/** The renderer entry of structure def id: `base` is the kit's own entry (drawn while it is being built). */
export function entryOf(id, base, getState, kit) {
  const look = lookOf(id), two = TWO.includes(id), boiler = id === 'boiler', d0 = structDef(id), size = (d0 && d0.size) || [1, 1];
  const bo = { rot: 0, n: 0, mat: null }, door = !!d0 && hasFlag(d0, 'door');
  return {
    ...base, own: !!look || two,   // own: drawn here, not by the kit (a card's picture asks the map's drawer: thumbs.js)
    draw(g, b, ctx, st) {
      if (b.def !== id) { const o = MINE.get(b.def); if (o) { o.draw(g, b, ctx, st); return; } }   // a row whose stand-in art is this id ('gate')
      const s = (getState && getState()) || st || ctx.state;
      if (b.st !== 'done' || !s || !s.bld) { base.draw(g, b, ctx, st); return; }
      tickClock(ctx, s);
      MV.w++;
      const odd = (b.rot | 0) & 1, w = odd ? size[1] : size[0], h = odd ? size[0] : size[1];
      if (two) {
        const sh = shareOf(s, b); bo.rot = b.rot | 0; bo.mat = b.mat; bo.n = frameOf(sh, b.x, b.y) & 1;
        if (sh > 0 && CK.run) heard(sh, b, w);
        put(g, b, kit(`struct.${id}`, ctx.scale, bo));
        return;
      }
      if (boiler) { base.draw(g, b, ctx, st); if (b.steam && b.steam.lit) { drawSteam(g, b.x * T + 16, b.y * T - 62, b.id); if (CK.run) heard(0.6, b, w); } return; }
      if (!look) {   // a door, bridge or pump: its own art, and a mark while a lever holds it
        const m = modeOf(s, b);
        base.draw(g, m === 1 && door ? ajar(b) : b, ctx, st);
        if (m && b.link !== null && b.link !== undefined) badge(g, b, w, h, m);
        return;
      }
      let v = 0, n = 0, ns = false;
      if (TURNS.has(look)) {
        const sh = shareOf(s, b);
        n = frameOf(sh, b.x, b.y);
        if (sh > 0 && CK.run) heard(sh, b, w);
      } else {
        v = seen(s, b, look, w, h);
        if (isGateLook(look)) ns = h > w || (w === 1 && h === 1 && joinsNS(s, b));
        else if (look === 'bell') { if (v) { n = slowFrame(b, 8); if (CK.run) ring(b, w); } }
        else if (look === 'water' || look === 'heat' || look === 'foe' || look === 'pressure') n = v ? slowFrame(b, 3) : 0;
        else if (look === 'air') n = v ? 0 : slowFrame(b, 7);
        else if (v === 1 && (look === 'woodsluice' || look === 'ironsluice')) n = slowFrame(b, 5);
      }
      put(g, b, machSprite(look, w * 16, h * 16, v, n, look === 'axle' ? odd : 0, ns));
    },
  };
}
let rungAt = -9;
function ring(b, w) { if (CK.slow - rungAt < 0.9 && CK.slow >= rungAt) return; rungAt = CK.slow; cue('machbell', (b.x + w / 2) * T); }
function put(g, b, sp) {
  if (!sp) return;
  const x = b.x * T - sp.ax, y = b.y * T - sp.ay;
  g.drawImage(sp.c, x, y, sp.w, sp.h);
  if (b.hitT > 0) { const f = sp.flash || SP.flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, x, y, sp.w, sp.h); g.globalAlpha = 1; }
}
/** A one-tile gate between a wall to its north or south and none to its sides stands in a north-south run. */
function joinsNS(s, b) {
  const at = (dx, dy) => { const o = near(s, b.x + dx, b.y + dy, b.z | 0); return !!o; };
  return (at(0, -1) || at(0, 1)) && !(at(-1, 0) || at(1, 0));
}
function near(s, x, y, z) {
  const L = s.L, i = z * PLANE + y * GW + x;
  if (x < 0 || y < 0 || x >= GW || y >= GH || !L || !L.terrain) return false;
  if (L.terrain[i] === TER.ROCK) return true;
  const id = s.rt && s.rt.occ ? s.rt.occ[i] : -1, o = id >= 0 ? s.bld[id] : null;
  return !!o && o.st === 'done' && /wall|palisade|embrasure|window|gate|door/.test(o.def);
}

const MINE = new Map();   // id -> entry
/** Wrap the kit's entries with the machines' (index.js installKit calls it last). Returns the ids wrapped. */
export function installMachines2(registerArt, entryFor, getState, artMeta, kit) {
  const out = [];
  const rows = CONTENT.all('structure');
  for (const d of rows) {
    const held = ['lockable', 'liftbridge', 'pump'].some((f) => hasFlag(d, f)) || hasFlag(d, 'door');
    if (!lookOf(d.id) && !TWO.includes(d.id) && d.id !== 'boiler' && !held) continue;
    const m = d.art && artMeta(d.art), key = m && m.kind === 'struct' ? d.art : `struct.${d.id}`, own = artMeta(key);
    if (!own || own.kind !== 'struct') continue;
    const e = entryOf(d.id, entryFor(d.id, key, getState), getState, kit);
    MINE.set(d.id, e);
    registerArt(m && m.kind === 'struct' ? d.art : d.id, e);
    out.push(d.id);
  }
  return out;
}
