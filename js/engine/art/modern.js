// v0.11.0 MART: the modern age in brass, copper and glass (owner MART; docs/SYSTEMS-V10.md, the modern age). Render only: it
// reads saved state, the read functions of js/game/world/current.js, climate.js and control.js and js/game/colony/chemistry.js,
// and render time; it never writes the sim. js/engine/render/modernfx.js draws what lies over and under the machines.
//
//   MODERN_ART      { look: (p, o) } drawers in native px: dynamo, accumulator, heater, chiller, growlamp, compressor, controldesk, sprayer, arctower
//   modernLook(id)  the look of a structure row, or null (gascanister and shaft parts are not ours)
//   modernSprite(look, W, H, o) / motorSprite(v, n, rot) / wireSprite(mask, knob, live)    the baked sprites
//   MODERN_STRUCTS, MODERN_PARTS, MODERN_TOP                                              keys.js and index.js registration
//   installModern(...)       wraps the kit's entries: the nine rows, a motor on any machine that carries one, wire on a wall
//   modernClock(ctx, s)      the one render clock: it runs only while the sim's tick moves and never under Reduce motion
//   stateOf(s, b)            what a machine shows { v, on, hurt, col }, re-read five times a second (tests read it too)
//   SHOWN                    the machines drawn this frame (modernfx.js takes the glows, sparks and mist from it)
//   bindModern({ power, current, climate, control, chem })   tests: other sim modules in their place
//
// The picture's code: o.v the strength shown (0 still and dark), o.n the frame, o.rot the turn, o.hurt damaged. Every look is told
// apart from its unpowered self by shape as well as by light: a dead coil has no halo, an empty jar no level, a dark bulb no rays.

import { PAL as P, RAMP } from './palette.js';
import { board, WHP } from './kit.js';
import { bake, peek } from './pixel.js';
import * as SP from '../sprites.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import * as CONTENT from '../../game/core/content.js';
import { TILE as T, W as GW, PLANE } from '../../game/core/grid.js';
import * as POWERS from '../../game/world/power.js';
import * as CURRENT from '../../game/world/current.js';
import * as CLIMATES from '../../game/world/climate.js';
import * as CONTROL from '../../game/world/control.js';
import * as CHEMISTRY from '../../game/colony/chemistry.js';
import { MOTORED } from './machines2.js';
import { aspectArt, mixLook } from './alchemy2.js';
import { ELECTRIC } from '../../data/modern.js';

const WD = RAMP.wood, DW = RAMP.darkwood, IR = RAMP.iron, ST = RAMP.steel, GD = RAMP.gold, CU = RAMP.copper;
const DEADCU = Object.freeze([P.umber0, P.umber1, P.umber3, P.tan]);     // copper with no current in it
const HOT = Object.freeze([P.ember1, P.orange, P.flame, P.bone]);
const TAU = Math.PI * 2;
const N = 1, E = 2, S = 4, WW = 8;

// ---- shapes ----------------------------------------------------------------------------------------------------------
/** A brass ring seen face on, w px thick, lit from the top left. */
function hoop(p, cx, cy, r, w, ramp = GD) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d > r + 0.3 || d < r - w + 0.3) continue;
    const l = (-x - y) / (r * 1.42), rim = d > r - 0.7 || d < r - w + 1;
    p.px(cx + x, cy + y, ramp[l > 0.62 ? 3 : l > 0.05 ? (rim ? 1 : 2) : l > -0.6 ? 1 : 0]);
  }
}
/** A wound coil inside a circle: an oblong of copper turned by angle a, its windings across it. */
function armature(p, cx, cy, r, half, a, c, iron) {
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (x * x + y * y > r * r + 1) continue;
    const u = x * ca + y * sa, v = -x * sa + y * ca;
    if (Math.abs(v) > half) continue;
    const end = Math.abs(u) > r - 2.2, k = Math.floor((u + 40) / 1.6) & 1, lit = (-x - y) > 0;
    p.px(cx + x, cy + y, end ? iron[lit ? 3 : 2] : c[k ? (lit ? 3 : 2) : (Math.abs(v) > half - 1 ? 0 : 1)]);
  }
}
/** A small glass knob that carries a wire, 3 px. */
function knob(p, x, y) { p.rect(x, y, 3, 3, P.shallow); p.hl(x, y, 2, P.bone); p.px(x, y + 1, P.mist); p.px(x + 2, y + 2, P.water); }
/** A dial, 2r + 1 px across, with its needle at a (radians). */
function dial(p, cx, cy, r, a, face = P.bone) {
  p.disc(cx + 0.5, cy + 0.5, r + 0.6, GD[1]); p.px(cx - r + 1, cy - r + 1, GD[3]); p.disc(cx + 0.5, cy + 0.5, r - 0.4, face);
  p.line(cx, cy, Math.round(cx + Math.cos(a) * (r - 0.6)), Math.round(cy + Math.sin(a) * (r - 0.6)), P.ink);
}
/** A lying drum from x0, n px long, y0 h px high, lit from above; stripes shift with f. */
function drumH(p, x0, y0, n, h, r, f = -1, gap = 3) {
  for (let y = 0; y < h; y++) {
    const t = (y + 0.5) / h, c = t < 0.12 ? r[1] : t < 0.3 ? r[3] : t < 0.6 ? r[2] : t < 0.85 ? r[1] : r[0];
    p.hl(x0, y0 + y, n, c);
  }
  if (f >= 0) for (let x = 0; x < n; x++) if (((x + f) % gap) === 0) { p.vl(x0 + x, y0 + 1, h - 2, r[0]); }
}
/** Damage, over whatever was drawn: a crack, soot and a dent. Only touches pixels already there. */
function wound(p, W, H, top) {
  const g = p.g, was = g.globalCompositeOperation;
  g.globalCompositeOperation = 'source-atop';
  const cx = W >> 1, y0 = H - 2;
  p.dither(0, H >> 1, W, H >> 1, P.ink, 5); p.dither(W >> 1, -top, W >> 1, H, P.night, 4);
  let x = cx + 2, y = -top + 4;
  for (let i = 0; y < y0; i++) { const dx = [2, -3, 3, -2, 1][i % 5]; p.line(x, y, x + dx, y + 4, P.ink); p.line(x + 1, y, x + dx + 1, y + 4, P.umber0); x += dx; y += 4; }
  p.rect(cx - 6, y0 - 6, 3, 2, P.ink); p.px(cx - 5, y0 - 7, P.ink);
  g.globalCompositeOperation = was;
}

// ---- the machines ----------------------------------------------------------------------------------------------------
/** The copper coil's own colours by whether current is made. */
const wind = (v) => (v ? CU : DEADCU);
export const MODERN_ART = {
  // A copper coil turning inside brass rings on an iron bed. rot 0 its face, 2 its back plate, 1 and 3 its side.
  dynamo(p, o) {
    const { n, v, rot } = o, c = wind(v), side = rot & 1;
    p.shadow(16, 29, 15, 3, 7);
    p.rect(2, 26, 28, 4, DW[1]); p.hl(2, 26, 28, DW[3]); p.hl(2, 29, 28, DW[0]);
    if (!side) {
      hoop(p, 19, 8, 13, 3, [GD[0], GD[0], GD[1], GD[2]]);           // the far ring
      p.disc(17.5, 10.5, 11, P.night);
      p.rect(3, 21, 26, 5, IR[1]); p.hl(3, 21, 26, IR[3]); p.hl(3, 25, 26, IR[0]);
      if (rot === 0) {
        for (const s of [-1, 1]) { const x = s < 0 ? 5 : 25; p.rect(x, 7, 3, 9, IR[1]); p.vl(x, 7, 9, IR[2]); for (let y = 8; y < 15; y += 2) p.hl(x, y, 3, c[y & 2 ? 2 : 1]); }   // the two still poles
        armature(p, 16, 11, 9, 4, (n * TAU) / 8 + 0.4, c, GD);
        p.disc(16.5, 11.5, 2, GD[1]); p.px(15, 10, GD[3]); p.px(16, 11, IR[0]);
        hoop(p, 16, 11, 14, 3);
        if (v) { p.px(12, 11, P.bone); p.px(21, 12, P.frost); p.px(n & 1 ? 11 : 22, n & 1 ? 12 : 11, P.violet); }
      } else {
        armature(p, 16, 11, 9, 3, (n * TAU) / 8 + 0.4, [c[0], c[0], c[1], c[2]], DW);
        for (const a of [0.25, 0.75, 1.25, 1.75]) { const x = Math.cos(a * Math.PI) * 11, y = Math.sin(a * Math.PI) * 11; p.line(16, 11, Math.round(16 + x), Math.round(11 + y), GD[2]); p.line(17, 11, Math.round(17 + x), Math.round(11 + y), GD[0]); }
        hoop(p, 16, 11, 14, 3);
        p.disc(16.5, 11.5, 4, IR[1]); p.ring(16, 11, 4, IR[3]); const a = (n * TAU) / 8; p.line(16, 11, Math.round(16 + Math.cos(a) * 3), Math.round(11 + Math.sin(a) * 3), ST[3]);
      }
      p.rect(8, 23, 5, 3, GD[1]); p.hl(8, 23, 5, GD[3]); p.rect(19, 23, 5, 3, GD[1]); p.hl(19, 23, 5, GD[3]);   // the ring's feet
      const x = rot === 0 ? 26 : 3; knob(p, x, 17); knob(p, x, 21); p.vl(x + 1, 20, 1, c[2]);
    } else {
      p.rect(3, 21, 26, 5, IR[1]); p.hl(3, 21, 26, IR[3]); p.hl(3, 25, 26, IR[0]);
      const l = rot === 1;
      p.rect(l ? 0 : 27, 9, 5, 3, IR[2]); p.hl(l ? 0 : 27, 9, 5, ST[3]); p.px((l ? 1 : 29) + (n & 1), 11, IR[0]);   // the shaft
      drumH(p, 7, 1, 18, 20, c, n, 4);
      for (let k = 0; k < 3; k++) { const y = 3 + ((k * 6 + n * 2) % 17); p.hl(7, y, 18, c[0]); }
      for (const x of [4, 14, 24]) {                                   // the rings, edge on
        p.rect(x, -2, 4, 24, GD[1]); p.vl(x, -1, 22, GD[3]); p.vl(x + 1, -2, 24, GD[2]); p.vl(x + 3, -1, 22, GD[0]); p.hl(x, -3, 4, GD[2]); p.px(x + 1, 6, GD[0]); p.px(x + 1, 15, GD[0]);
      }
      const x = l ? 27 : 2; p.rect(l ? 28 : 0, 5, 3, 11, GD[1]); p.vl(l ? 28 : 0, 5, 11, GD[2]);
      if (v) { p.px(l ? 29 : 1, 7 + n * 2, P.bone); p.px(l ? 30 : 0, 8 + n * 2, P.violet); }
      knob(p, x, 18);
    }
    p.rect(14, -7, 5, 4, v ? P.flame : P.slate1); p.px(15, -6, v ? P.bone : P.slate2); p.hl(14, -4, 5, GD[1]);      // the pilot bulb
    if (v) { p.px(16, -9, P.gold); p.px(12, -8, P.gold); p.px(20, -8, P.gold); }
  },
  // Glass jars in a row on a tray, joined by copper; the glow in them stands higher the more they hold (o.v 0-6).
  accumulator(p, o) {
    const { v, rot } = o, side = rot & 1, fill = Math.round((v * 10) / 6);
    p.shadow(8, 14, 8, 2, 7);
    const jar = (x, y) => {
      p.rect(x, y, 5, 13, P.slate0); p.vl(x, y + 1, 11, P.slate2); p.vl(x + 4, y + 1, 11, P.slate1);
      p.rect(x + 1, y + 1, 3, 11, P.deep); p.vl(x + 2, y + 1, 11, IR[2]);                                            // the plate in it
      if (fill) { p.rect(x + 1, y + 12 - fill, 3, fill, P.shallow); p.vl(x + 1, y + 12 - fill, fill, P.frost); p.vl(x + 2, y + 13 - fill, Math.max(0, fill - 1), P.mist); p.hl(x + 1, y + 12 - fill, 3, P.bone); }
      p.vl(x, y + 2, 4, P.mist);                                                                                      // the shine of the glass
      p.rect(x, y - 2, 5, 2, GD[1]); p.hl(x, y - 2, 5, GD[3]); p.px(x + 2, y - 3, CU[3]);
    };
    if (!side) {
      p.rect(0, 9, 16, 6, WD[1]); p.hl(0, 9, 16, WD[3]); p.hl(0, 14, 16, WD[0]);
      for (const x of [0, 5, 10]) jar(x, -3);
      p.rect(0, 10, 16, 5, WD[2]); p.hl(0, 10, 16, GD[2]); p.hl(0, 14, 16, WD[0]); p.px(0, 12, GD[3]); p.px(15, 12, GD[1]);
      p.hl(2, -7, 11, CU[2]); p.vl(2, -7, 2, CU[1]); p.vl(7, -7, 2, CU[1]); p.vl(12, -7, 2, CU[1]);
      knob(p, rot === 0 ? 13 : 0, -10); p.px(rot === 0 ? 13 : 2, -7, CU[3]);
    } else {
      const m = rot === 1 ? 0 : 1, at = (i) => (m ? 10 - i * 5 : i * 5);
      p.rect(0, 9, 16, 6, WD[1]); p.hl(0, 14, 16, WD[0]);
      for (let i = 0; i < 3; i++) jar(at(i), -9 + i * 4);
      p.rect(0, 12, 16, 3, WD[2]); p.hl(0, 12, 16, GD[2]); p.hl(0, 14, 16, WD[0]);
      p.line(at(0) + 2, -13, at(2) + 2, -5, CU[2]); p.line(at(0) + 2, -12, at(2) + 2, -4, CU[1]);
      knob(p, m ? 11 : 1, -16);
    }
  },
  // A coil in a brass cage: o.v 0 cold, 1 warm, 2 bright.
  heater(p, o) {
    const { v, rot, n } = o, c = v === 0 ? DEADCU : v === 1 ? [P.ember0, P.ember1, P.orange, P.gold] : [P.ember1, P.orange, P.flame, P.bone];
    p.shadow(8, 14, 7, 2, 7);
    if (rot & 1) {
      const l = rot === 1, x = l ? 3 : 4;                               // side on, its cage bellied out to the front
      p.rect(x, -5, 9, 17, GD[1]); p.rect(l ? 2 : 9, -3, 5, 13, P.night);
      for (let y = -2; y < 10; y += 3) { p.hl(l ? 3 : 9, y, 4, c[2]); p.hl(l ? 3 : 9, y + 1, 4, c[1]); p.px(l ? 3 : 12, y, c[3]); }
      for (let y = -4; y < 11; y += 4) p.hl(l ? 1 : 9, y, 6, GD[y < 0 ? 3 : 2]);
      p.vl(l ? 0 : 15, -3, 13, GD[2]);
      p.rect(l ? 8 : 4, -5, 4, 17, GD[1]); p.vl(l ? 8 : 4, -5, 17, GD[3]); p.vl(l ? 11 : 7, -5, 17, GD[0]);
      p.rect(3, -7, 10, 2, GD[2]); p.hl(3, -7, 10, GD[3]); p.rect(3, 12, 3, 3, IR[1]); p.rect(10, 12, 3, 3, IR[1]);
      return;
    }
    p.rect(1, -6, 14, 18, GD[1]); p.hl(1, -6, 14, GD[3]); p.vl(1, -6, 18, GD[2]); p.vl(14, -5, 17, GD[0]); p.hl(1, 11, 14, GD[0]);
    if (rot === 2) {                                                    // its back: a plate with slits
      for (let y = -3; y < 9; y += 3) { p.hl(4, y, 8, P.ink); if (v) p.hl(5, y, 6, v > 1 ? P.orange : P.ember1); p.hl(4, y + 1, 8, GD[2]); }
      p.px(3, -4, GD[3]); p.px(12, -4, GD[0]); p.px(3, 9, GD[0]); p.px(12, 9, GD[0]); knob(p, 7, 9);
    } else {
      p.rect(3, -4, 10, 14, P.ink); if (v) p.dither(3, -4, 10, 14, P.ember0, v > 1 ? 16 : 9);
      for (let k = 0; k < 3; k++) {                                     // one thick coil winds back and forth
        const y = -3 + k * 5;
        p.hl(4, y, 8, c[3]); p.hl(4, y + 1, 8, c[2]); p.hl(4, y + 2, 8, c[1]);
        if (k < 2) { const x = k & 1 ? 4 : 10; p.rect(x, y + 1, 2, 5, c[2]); p.px(x, y + 3, c[3]); }
        if (v > 1) { p.px(5 + ((k * 3 + n * 2) % 7), y, P.bone); p.px(6 + ((k * 3 + n * 2) % 6), y + 1, P.flame); }
      }
      p.vl(8, -5, 16, GD[2]); p.px(8, -5, GD[3]); p.vl(9, -4, 14, v ? P.ember0 : P.ink);                              // the cage: one bar down, two across
      for (const y of [0, 5]) { p.hl(2, y, 12, GD[y ? 1 : 2]); p.px(2, y, GD[3]); }
    }
    p.rect(3, -8, 10, 2, GD[2]); p.hl(3, -8, 10, GD[3]); p.rect(2, 12, 3, 3, IR[1]); p.rect(11, 12, 3, 3, IR[1]); p.px(2, 12, IR[3]); p.px(11, 12, IR[3]);
  },
  // Frosted copper coils on its cold face; ribs and a small wheel on the warm back. o.v 0 off, 1 cool, 2 thick with rime.
  chiller(p, o) {
    const { v, rot, n } = o, c = v ? CU : DEADCU;
    p.shadow(8, 14, 7, 2, 7);
    p.rect(1, 12, 3, 3, IR[1]); p.rect(12, 12, 3, 3, IR[1]);
    if (rot === 0) {
      p.rect(0, -8, 16, 20, IR[1]); p.hl(0, -8, 16, GD[3]); p.hl(0, -7, 16, GD[1]); p.vl(0, -6, 18, IR[3]); p.vl(15, -6, 18, IR[0]); p.hl(0, 11, 16, IR[0]);
      p.rect(2, -5, 12, 15, P.deep);
      for (let k = 0; k < 4; k++) { const y = -4 + k * 4; p.rect(3, y, 10, 2, c[2]); p.hl(3, y, 10, v ? P.frost : c[3]); p.rect(k & 1 ? 2 : 12, y, 2, 5, c[1]); }
      if (v) { for (const [x, y] of [[4, -2], [9, 2], [6, 6], [11, -2]]) p.vl(x, y, 1 + v, P.bone); for (const [x, y] of [[3, -5], [8, -1], [12, 3], [5, 7]]) p.px(x, y, P.bone); }
      if (v > 1) { p.dither(1, 8, 14, 4, P.frost, 9); p.dither(1, -7, 14, 3, P.frost, 6); for (const [x, h] of [[2, 3], [6, 2], [10, 4], [13, 2]]) p.vl(x, 11, h, P.frost); }
    } else if (rot === 2) {
      p.rect(0, -8, 16, 20, IR[1]); p.hl(0, -8, 16, GD[3]); p.hl(0, -7, 16, GD[1]);
      for (let x = 1; x < 15; x += 2) { p.vl(x, -5, 16, CU[1]); p.vl(x + 1, -5, 16, IR[0]); }
      p.disc(8.5, 2.5, 5.4, P.ink); hoop(p, 8, 2, 5, 1);
      const a = (n * TAU) / 16; for (let k = 0; k < 4; k++) { const t = a + (k * TAU) / 4; p.line(8, 2, Math.round(8 + Math.cos(t) * 3.4), Math.round(2 + Math.sin(t) * 3.4), v ? GD[2] : GD[0]); }
      p.px(8, 2, GD[3]);
      if (v) { p.px(2, -6, P.orange); p.px(13, -6, P.orange); }
    } else {
      const l = rot === 1;                                              // the cold face to the left (1) or right (3)
      p.rect(2, -8, 12, 20, IR[1]); p.hl(2, -8, 12, GD[3]); p.hl(2, -7, 12, GD[1]); p.vl(2, -6, 18, IR[3]); p.vl(13, -6, 18, IR[0]); p.hl(2, 11, 12, IR[0]);
      const x = l ? 0 : 13;
      for (let y = -5; y < 11; y += 3) { p.rect(x, y, 3, 2, c[2]); p.hl(x, y, 3, v ? P.frost : c[3]); }
      if (v > 1) { p.dither(l ? 0 : 11, -7, 5, 18, P.frost, 9); }
      const f = l ? 13 : 0; for (let y = -5; y < 11; y += 2) p.hl(f, y, 3, CU[y & 2 ? 1 : 0]);
      p.rect(5, -4, 6, 6, P.night); dial(p, 7, -2, 2, v ? 2.6 : -2.2, v ? P.frost : P.slate2); p.hl(4, 6, 8, IR[0]); p.hl(4, 8, 8, IR[0]);
    }
  },
  // A bulb of violet and gold under a brass shade, hung over the plants from the arm of a thin iron stand; the wire ends at its foot.
  growlamp(p, o) {
    const { v } = o;
    p.vl(14, -24, 34, IR[2]); p.px(14, -20, IR[3]); p.px(14, -4, IR[3]); p.hl(9, -25, 5, IR[2]); p.hl(9, -26, 4, IR[3]); p.vl(8, -25, 4, P.umber2); p.px(8, -22, CU[2]);   // the stand, its arm and the cord
    p.rect(12, 9, 4, 3, IR[1]); p.hl(12, 9, 4, IR[3]); p.hl(8, 8, 4, v ? P.orange : P.umber2); p.px(9, 8, v ? P.sand : P.umber3); p.vl(15, -12, 20, v ? CU[2] : DEADCU[1]);
    p.rect(6, -21, 5, 2, GD[2]); p.hl(6, -21, 5, GD[3]);
    for (let y = 0; y < 5; y++) { const hw = 3 + y; p.hl(8 - hw, -19 + y, hw * 2 + 1, GD[y < 2 ? 2 : 1]); p.px(8 - hw + 1, -19 + y, GD[3]); p.px(8 + hw, -19 + y, GD[0]); }
    p.hl(1, -14, 15, v ? P.flame : GD[0]);
    p.ellipse(8.5, -11.5, 4, 3.4, v ? P.violet : P.plum0); p.ellipse(8.5, -11.8, 2.6, 2.4, v ? P.gold : P.night); p.px(7, -13, v ? P.bone : P.slate2); p.px(8, -12, v ? P.flame : P.slate1); p.px(8, -11, v ? P.bone : P.plum1);
    if (v) for (const [x, y] of [[2, -11], [14, -11], [4, -8], [12, -8], [8, -7]]) p.px(x, y, P.violet);
  },
  // A piston that pumps into a round tank. The long side lies along the footprint.
  compressor(p, o) {
    const { v, n, rot, W, H } = o, long = H > W, up = [0, 2, 4, 2][n], c = v ? CU : DEADCU;
    const cyl = (x, y) => {                                             // the pump: a brass barrel, its rod and cross head
      p.vl(x + 4, y - 9 + up, 10, ST[2]); p.vl(x + 5, y - 9 + up, 10, ST[1]); p.rect(x + 1, y - 11 + up, 8, 3, IR[1]); p.hl(x + 1, y - 11 + up, 8, IR[3]);
      p.rect(x, y, 10, 12, GD[1]); p.vl(x, y, 12, GD[2]); p.vl(x + 1, y, 12, GD[3]); p.vl(x + 2, y, 12, GD[2]); p.vl(x + 9, y, 12, GD[0]); p.hl(x, y, 10, GD[2]);
      p.hl(x, y + 4, 10, c[2]); p.hl(x, y + 6, 10, c[1]); p.hl(x, y + 8, 10, c[2]); p.rect(x - 1, y + 11, 12, 2, IR[1]); p.hl(x - 1, y + 11, 12, IR[2]);
    };
    const pin = v ? -2.4 + 0.7 * o.v : 2.5;
    if (!long) {
      const l = rot !== 2, tx = l ? 12 : 0;
      p.shadow(16, 14, 15, 2, 7);
      p.rect(tx + 3, 9, 3, 5, IR[1]); p.rect(tx + 14, 9, 3, 5, IR[1]);
      p.rect(tx + 2, -5, 16, 16, IR[2]); p.ellipse(tx + 3.5, 3, 3.5, 7.5, IR[2]); p.ellipse(tx + 16.5, 3, 3.5, 7.5, IR[1]);
      for (const [y, k] of [[-5, 2], [-4, 3], [-3, 3], [-2, 2], [6, 1], [7, 1], [8, 0], [9, 0], [10, 0]]) p.hl(tx + 2, y, 16, IR[k]);
      for (const x of [tx + 4, tx + 15]) { p.vl(x, -5, 16, GD[1]); p.px(x, -4, GD[3]); p.px(x, 9, GD[0]); }
      dial(p, tx + 10, 2, 3, pin); p.rect(tx + 9, -8, 3, 3, GD[2]); p.hl(tx + 8, -8, 5, GD[3]);
      p.line(l ? 10 : 22, 1, l ? 14 : 18, 1, c[2]); p.line(l ? 10 : 22, 2, l ? 14 : 18, 2, c[1]);
      cyl(l ? 1 : 21, 1);
    } else {
      const f = rot === 1;                                              // the pump nearer the viewer (1) or behind the tank (3)
      p.shadow(8, 30, 7, 2, 7);
      const tank = (y) => { p.rect(2, y + 13, 3, 5, IR[1]); p.rect(11, y + 13, 3, 5, IR[1]); p.disc(8, y + 6, 7.6, IR[1]); p.disc(7.4, y + 5.4, 6.6, IR[2]); p.ellipse(6, y + 2.6, 3, 1.8, IR[3]); hoop(p, 8, y + 6, 7, 1); dial(p, 8, y + 7, 3, pin); };
      if (f) { tank(-4); p.vl(13, 8, 8, c[2]); p.vl(14, 8, 8, c[1]); cyl(3, 17); } else { cyl(3, -1); p.vl(13, 6, 10, c[2]); p.vl(14, 6, 10, c[1]); tank(13); }
    }
  },
  // A sloped desk of dials with a lever; its rules' small lamps are laid on it by the renderer (LAMPS).
  controldesk(p, o) {
    const { v, rot, n } = o;
    p.shadow(8, 14, 8, 2, 7);
    if (rot === 2) {                                                    // from behind: the panelled back, the lamps over its edge
      p.rect(0, -4, 16, 18, WD[1]); p.hl(0, -4, 16, WD[3]); p.vl(0, -4, 18, WD[2]); p.vl(15, -4, 18, WD[0]); p.hl(0, 13, 16, WD[0]);
      p.box(2, 0, 12, 10, [WD[0], WD[1], WD[2], WD[3]]); p.rect(6, 3, 4, 4, P.ink); p.hl(6, 3, 4, CU[1]); p.hl(6, 5, 4, CU[1]);
    } else {
      p.rect(1, 6, 14, 8, WD[1]); p.hl(1, 13, 14, WD[0]); p.vl(1, 6, 8, WD[2]); p.vl(14, 6, 8, WD[0]); p.rect(4, 8, 8, 4, WD[0]); p.hl(4, 8, 8, WD[2]); p.px(8, 10, GD[2]);
      p.rect(0, -4, 16, 11, GD[1]); p.hl(0, -4, 16, GD[3]); p.vl(0, -4, 11, GD[2]); p.hl(0, 6, 16, GD[0]); p.vl(15, -3, 10, GD[0]);
      const a = v ? -2.2 + (n & 3) * 0.3 : 2.6, fl = rot === 3, m = (x, w = 1) => (fl ? 16 - x - w : x);
      dial(p, fl ? 11 : 4, 1, 3, a, v ? P.bone : P.slate2);                                                          // one great dial, one small
      p.rect(m(9, 2), -2, 2, 2, v ? P.teal : P.slate1); p.px(m(9), -2, v ? P.bone : P.slate2); p.rect(m(9, 2), 2, 2, 3, P.ink); p.px(m(9), v ? 2 : 4, CU[2]);
      p.rect(m(12, 2), -2, 2, 8, P.ink); p.vl(m(12), v ? -4 : 2, 5, ST[3]); p.vl(m(13), v ? -4 : 2, 5, ST[1]); p.rect(m(11, 4), v ? -6 : 5, 4, 2, P.ember1); p.hl(m(11, 4), v ? -6 : 5, 4, P.orange);   // the lever, thrown up when it runs
      if (rot & 1) { p.rect(fl ? 0 : 12, 7, 4, 7, WD[0]); p.vl(fl ? 3 : 12, 7, 7, WD[2]); }
    }
    const lx = rot === 3 ? 6 : 0; p.rect(lx, -10, 10, 6, P.slate0); p.hl(lx, -10, 10, GD[3]); p.vl(lx, -9, 5, GD[1]); p.vl(lx + 9, -9, 5, GD[0]); p.hl(lx, -5, 10, GD[0]);   // the lamp board
  },
  // A brass rose on a bracket with a copper flask of mixture beside it. o.v 1 while it sprays.
  sprayer(p, o) {
    const { v, rot } = o, l = rot === 3 ? 1 : 0, back = rot === 2;
    if (back) {                                                         // fixed to the wall south of it: seen from behind and above
      p.rect(3, 4, 10, 7, CU[1]); p.hl(3, 4, 10, CU[3]); p.hl(3, 10, 10, CU[0]); p.rect(6, 0, 4, 5, GD[1]); p.vl(6, 0, 5, GD[3]);
      p.ellipse(8, -1, 5, 2, GD[2]); p.hl(4, -2, 7, GD[3]); p.px(3, 7, GD[2]); p.px(12, 7, GD[2]);
      return;
    }
    const m = (x, w = 1) => (l ? 16 - x - w : x);
    p.rect(m(1, 14), -9, 14, 2, IR[1]); p.hl(m(1, 14), -9, 14, IR[3]); p.px(m(2), -8, ST[3]); p.px(m(13), -8, ST[3]);   // the bracket
    p.rect(m(1, 6), -5, 6, 11, CU[1]); p.vl(m(1), -5, 11, CU[2]); p.vl(m(2), -5, 11, CU[3]); p.vl(m(6), -5, 11, CU[0]); p.hl(m(1, 6), -5, 6, CU[3]); p.hl(m(1, 6), 5, 6, CU[0]);   // the flask
    p.rect(m(3, 2), -3, 2, 7, P.ink); p.rect(m(2, 4), -7, 4, 2, GD[2]); p.hl(m(2, 4), -7, 4, GD[3]);                  // the window (its level is laid on by the renderer)
    p.hl(m(7, 5), -4, 5, GD[2]); p.hl(m(7, 5), -3, 5, GD[0]); p.vl(m(11), -4, 3, GD[2]); p.vl(m(12), -4, 3, GD[0]);     // the neck
    if (rot & 1) { p.rect(m(11, 4), -3, 4, 6, GD[1]); p.vl(m(14), -4, 8, GD[2]); p.vl(m(15), -4, 8, GD[3]); for (let y = -3; y < 4; y += 2) p.px(m(15), y, P.ink); }
    else { for (let y = 0; y < 3; y++) p.hl(10 - y, -1 + y, 4 + y * 2, GD[3 - y]); p.hl(8, 2, 8, GD[1]); p.hl(8, 3, 8, GD[0]); for (let x = 9; x < 16; x += 2) p.px(x, 3, P.ink); }
    if (v) p.px(m(8), -5, P.bone);
  },
  // A brass ball on a wound copper column. o.v 0 dead, 1 ready, 2 full: rings of light sit on the windings.
  arctower(p, o) {
    const { v, rot } = o, c = v ? CU : DEADCU, b = v ? GD : [P.umber1, P.umber2, P.umber3, P.tan];
    p.shadow(8, 14, 7, 2, 7);
    p.ellipse(8, 12, 7, 3, IR[1]); p.ellipse(8, 11, 7, 3, IR[2]); p.ellipse(8, 10.5, 5.5, 2, IR[0]);
    for (const [x, y] of [[1, 11], [14, 11], [4, 13], [11, 13]]) p.px(x, y, ST[3]);
    p.rect(6, -9, 4, 19, WD[1]);
    for (let y = -8; y < 11; y += 2) { const hw = 3 + ((y + 8) >> 3); p.hl(8 - hw, y, hw * 2, c[2]); p.px(8 - hw, y, c[3]); p.px(8 - hw + 1, y, c[3]); p.hl(8, y, hw - 1, c[1]); p.hl(8 - hw, y + 1, hw * 2, c[0]); }
    p.rect(5, -10, 6, 2, P.shallow); p.hl(5, -10, 4, P.bone);                                                          // the glass collar
    p.disc(8, -15, 5, b[1]); p.disc(7.4, -15.6, 4, b[2]); p.ellipse(6.4, -17, 1.8, 1.3, b[3]); p.hl(5, -11, 6, b[0]);
    if (v) { p.px(6, -18, P.bone); p.px(5, -17, P.bone); }
    if (v > 1) { p.hl(5, -4, 6, P.frost); p.hl(4, 2, 8, P.frost); p.px(11, -13, P.violet); p.px(4, -13, P.violet); }
    const k = [[12, 6], [0, 9], [1, 6], [12, 9]][rot]; knob(p, k[0], k[1]);
  },
};
const LOOKS = Object.freeze(Object.keys(MODERN_ART));

// ---- registration ----------------------------------------------------------------------------------------------------
/** Px above and beside the footprint a look may use. */
const TOP = 27, SIDE = 4;
export const MODERN_TOP = Object.freeze({ modern5: TOP });
export const modernLook = (id) => (Object.hasOwn(MODERN_ART, id) ? id : null);
/** [id, base, tint, w, h] as keys.js registers them (struct.<id>). */
export const MODERN_STRUCTS = Object.freeze([['dynamo', 2, 2], ['accumulator', 1, 1], ['heater', 1, 1], ['chiller', 1, 1], ['growlamp', 1, 1], ['compressor', 2, 1], ['controldesk', 1, 1], ['sprayer', 1, 1], ['arctower', 1, 1]]
  .map(([id, w, h]) => Object.freeze([id, 'modern5', 'stone', w, h])));
/** The strength a build card or ghost shows: whole and working. */
const CARD = Object.freeze({ dynamo: 1, accumulator: 4, heater: 2, chiller: 1, growlamp: 1, compressor: 1, controldesk: 1, sprayer: 0, arctower: 1 });
const partO = { W: 16, H: 16, v: 0, n: 0, rot: 0 };
export const MODERN_PARTS = Object.freeze({
  modern5(p, o) {
    const k = (o.key || '').replace(/^struct\./, ''), f = MODERN_ART[k];
    if (!f) return;
    partO.W = o.W; partO.H = o.H; partO.v = CARD[k]; partO.n = 0; partO.rot = (o.rot + (k === 'chiller' ? 2 : 0)) & 3; f(p, partO);
  },
});

const KEYS = new Map();
/** The baked sprite of a look. o: { v 0-6, n 0-3, rot 0-3, hurt }. */
export function modernSprite(look, W, H, o) {
  const code = (o.v & 7) | ((o.n & 3) << 3) | ((o.rot & 3) << 5) | (o.hurt ? 128 : 0) | (H > W ? 256 : 0);
  let a = KEYS.get(look); if (!a) KEYS.set(look, (a = new Map()));
  let k = a.get(code); if (!k) a.set(code, (k = `mod5:${look}:${code}`));
  const hit = peek(k);
  if (hit) return hit;
  const { v, n, rot, hurt } = o;
  const sp = bake(k, W + SIDE * 2, H + TOP + SIDE, SIDE, TOP, (p) => { p.ox = SIDE; p.oy = TOP; MODERN_ART[look](p, { W, H, v, n, rot: rot & 3 }); if (hurt) wound(p, W, H, TOP - 6); });
  sp.k = k;
  return sp;
}
/** A motor: a small brass drum with copper ends, 11 x 9 px. v 1 while current turns it; n its frame; left: shaft to the left. */
const MK = [];
export function motorSprite(v, n, left, hurt = false) {
  const i = (v ? 1 : 0) | ((n & 3) << 1) | (left ? 8 : 0) | (hurt ? 16 : 0), k = MK[i] || (MK[i] = `mod5:motor:${i}`);
  return peek(k) || bake(k, 15, 13, 7, 11, (p) => {
    p.ox = 1; p.oy = 1;
    const c = v ? CU : DEADCU, m = (x, w = 1) => (left ? 13 - x - w : x), f = n & 3;
    p.rect(m(1, 10), 9, 10, 2, IR[1]); p.hl(m(1, 10), 9, 10, IR[3]);
    drumH(p, m(2, 8), 1, 8, 8, GD);
    p.rect(m(1, 2), 1, 2, 8, c[1]); p.vl(m(1), 2, 6, c[2]); p.px(m(1), 2, c[3]); p.rect(m(9, 2), 1, 2, 8, c[1]); p.vl(m(10), 2, 6, c[0]); p.px(m(9), 2, c[3]);
    p.vl(m(5), 1, 8, GD[0]); p.vl(m(7), 1, 8, GD[0]);
    p.rect(m(11, 2), 4, 2, 2, ST[2]); p.px(m(12), 4 + (f & 1), v ? P.bone : ST[0]); p.px(m(11), 5 - (f >> 1), ST[3]);
    p.rect(m(5, 3), -1, 3, 2, v ? P.flame : P.slate1); p.px(m(6), -1, v ? P.bone : P.slate2);
    if (hurt) wound(p, 13, 11, 1);
  });
}

// ---- wire ------------------------------------------------------------------------------------------------------------
const WK = [];
/** One tile of wire: mask its arms (1 N, 2 E, 4 S, 8 W), knob: a glass knob stands here, live 0 dead 1 whole. Two px of ink at
 *  most lie beside the line, so what it crosses stays plain to see. */
export function wireSprite(mask, kn, live = 1) {
  const i = (mask & 15) | (kn ? 16 : 0) | (live ? 32 : 0), k = WK[i] || (WK[i] = `mod5:wire:${i}`);
  return peek(k) || bake(k, 16, 16, 0, 0, (p) => {
    const a = live ? P.orange : P.umber2, b = live ? P.tan : P.umber1, h = live ? P.sand : P.umber3;
    if (mask & WW) p.hl(0, 8, 8, a); if (mask & E) p.hl(8, 8, 8, a); if (mask & N) p.vl(8, 0, 8, a); if (mask & S) p.vl(8, 8, 8, a);
    for (let q = 1; q < 16; q += 4) { if (mask & (q < 8 ? WW : E)) { p.px(q, 8, h); p.px(q + 2, 8, b); } if (mask & (q < 8 ? N : S)) { p.px(8, q, h); p.px(8, q + 2, b); } }
    if (kn) { p.rect(6, 6, 5, 5, P.ink); knob(p, 7, 7); if (live) { if (mask & WW) p.px(6, 8, a); if (mask & E) p.px(10, 8, a); if (mask & N) p.px(8, 6, a); if (mask & S) p.px(8, 10, a); } }
  }, { outline: false });
}
/** The arms of tile k of a path of tiles (x, y): towards the tile before it and the one after. */
export function armsAt(path, k) {
  let m = 0;
  for (const o of [path[k - 1], path[k + 1]]) if (o) { const dx = o.x - path[k].x, dy = o.y - path[k].y; m |= dx > 0 ? E : dx < 0 ? WW : dy > 0 ? S : dy < 0 ? N : 0; }
  return m;
}

// ---- the clock -------------------------------------------------------------------------------------------------------
const STEPS = 4, FPS = 11;
const CK = { t: -1, tick: -1, moved: -9, run: false, still: false, now: 0, ph: new Float64Array(STEPS + 1), frame: 0 };
/** Advance the shared clock once a drawn frame. It stands while the sim's tick stands (paused) or motion is reduced. */
export function modernClock(ctx, s) {
  const t = ctx.time || 0;
  if (t === CK.t) return CK;
  const dt = CK.t < 0 || t < CK.t ? 0 : Math.min(0.1, t - CK.t);
  if (t < CK.t) CK.moved = -9;
  CK.t = t; CK.still = !!ctx.reduceMotion; CK.frame++;
  if (s && s.tick !== CK.tick) { CK.tick = s.tick; CK.moved = t; }
  CK.run = t - CK.moved < 0.35 && !CK.still;
  if (CK.run) { CK.now += dt; for (let k = 1; k <= STEPS; k++) CK.ph[k] = (CK.ph[k] + (dt * FPS * k) / STEPS) % 4096; }
  return CK;
}
/** The frame 0-3 of a part turning at sp (0-1); a stopped part rests at 0. */
export function turnOf(sp, id = 0) { const k = sp > 0 ? Math.max(1, Math.min(STEPS, Math.round(sp * STEPS))) : 0; return !k || CK.still ? 0 : ((CK.ph[k] | 0) + (id & 3)) & 3; }
const slow = (hz, id = 0) => (CK.still ? 0 : ((CK.now * hz + (id & 3)) | 0) & 3);

// ---- what a machine shows --------------------------------------------------------------------------------------------
const MODERN_SIM = { power: POWERS, current: CURRENT, climate: CLIMATES, control: CONTROL, chem: CHEMISTRY };   // the sim's read modules
let SIM = MODERN_SIM;
/** Tests: other sim modules in their place; with no argument the real ones again. */
export function bindModern(sim = MODERN_SIM) { SIM = sim; SEEN.clear(); FIT.s = null; WIRES.s = null; }
/** A sim read function's answer, or `none` when the module or the function is not there. */
export function ask(mod, fn, none, ...a) { const M = SIM[mod]; if (!M || typeof M[fn] !== 'function') return none; try { const r = M[fn](...a); return r === undefined ? none : r; } catch (_) { return none; } }

const maxHp = (b) => { const d = structDef(b.def); return (d && d.hp) || 100; };
export const isHurt = (b) => b.hp > 0 && b.hp < maxHp(b) * 0.5;
/** What b shows: { v the strength drawn, on 0-1, spin 0-1 how fast it turns, hurt, col the mixture's key or null, left the
 *  mixture's share 0-1, rules: a lamp each, trip: its breaker is out }. Pure. */
export function stateOf(s, b) {
  const look = modernLook(b.def), out = { v: 0, on: 0, spin: 0, hurt: isHurt(b), col: null, left: 0, rules: null, trip: false };
  if (!look || b.st !== 'done') return out;
  const pct = Math.max(0, Math.min(100, ask('current', 'currentOf', 0, s, b) | 0));
  out.on = pct / 100;
  if (look === 'dynamo') {                                             // it turns with its shaft; it glows while somebody takes what it makes
    const c = ask('current', 'circuitOf', null, s, b), n = ask('power', 'netOf', null, s, b);
    out.trip = !!(c && c.tripped); out.spin = n ? Math.max(0, Math.min(1, n.share / 100)) : 0;
    out.on = out.spin > 0 && c && c.make > 0 && !ask('current', 'dynamoIdle', false, s, b) ? out.spin : 0; out.v = out.on > 0 ? 1 : 0;
  } else if (look === 'accumulator') {
    const q = ask('current', 'storedIn', null, s, b), f = q && q.cap > 0 ? q.stored / q.cap : 0;
    out.on = f; out.v = f > 0 ? Math.max(1, Math.min(6, Math.round(f * 6))) : 0;
  } else if (look === 'heater' || look === 'chiller') {
    const c = ask('climate', 'climateState', null, s, b), work = c ? Math.min(pct, c.pct | 0) : 0;
    out.on = work / 100; out.v = work <= 0 ? 0 : work < 55 ? 1 : 2;
  } else if (look === 'growlamp' || look === 'compressor') {
    const work = Math.min(pct, ask('climate', 'needPct', 100, s, b) | 0); out.on = work / 100; out.v = work > 0 ? 1 : 0;
  } else if (look === 'controldesk') {
    out.v = ask('control', 'deskAwake', pct >= 50, s, b) ? 1 : 0;
    out.rules = (ask('control', 'rulesOf', null, s, b) || []).slice(0, 8).map((r) => { const q = ask('control', 'ruleState', null, s, r, b); return q && q.on ? 2 : 1; });
  } else if (look === 'sprayer') {
    const l = ask('chem', 'loadOf', null, s, b), q = ask('chem', 'sprayState', null, s, b);
    if (l && l.key) { out.col = l.key; out.left = Math.max(0, l.pct) / 100; }
    out.v = q && q.on ? 1 : 0;
  } else if (look === 'arctower') {                                    // dead, live, or with a strike stored on its wire
    const c = ask('current', 'circuitOf', null, s, b), full = !!c && c.stored >= SHOT; out.on = full ? 1 : pct / 100; out.v = full ? 2 : pct > 0 ? 1 : 0;
  } else out.v = pct > 0 ? 1 : 0;
  out.spin = out.spin || (look === 'dynamo' ? 0 : out.on);
  return out;
}
const SHOT = ELECTRIC.arctower.shot | 0;
const SEEN = new Map();   // building id -> { b, at, st }: read again five times a second, a few a frame
const LAG = 0.2;
function seen(s, b) {
  let e = SEEN.get(b.id);
  if (e && e.b === b && CK.t >= e.at && CK.t - e.at < LAG) return e.st;
  if (!e || e.b !== b) { if (SEEN.size > 2000) SEEN.clear(); SEEN.set(b.id, (e = { b, at: 0, st: null })); }
  e.st = stateOf(s, b); e.at = CK.t - ((b.id * 7) % 11) * 0.01;
  return e.st;
}

// ---- drawing ---------------------------------------------------------------------------------------------------------
/** The machines drawn this frame: { b, look, st, x, y, w, h } in `list`, `n` of them. modernfx.js starts a frame with n = 0. */
export const SHOWN = { list: [], n: 0 };
function show(b, look, st, w, h) {
  if (SHOWN.n > 999) return;   // drawn by something that starts no frame (a contact sheet)
  let r = SHOWN.list[SHOWN.n];
  if (!r) SHOWN.list[SHOWN.n] = r = { b: null, look: '', st: null, x: 0, y: 0, w: 0, h: 0 };
  r.b = b; r.look = look; r.st = st; r.x = b.x * T; r.y = b.y * T; r.w = w; r.h = h; SHOWN.n++;
}
/** Where a control desk's lamps lie on its board, native px from its tile's corner (up to eight rules, two rows of four). */
export const LAMPS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7].map((i) => Object.freeze([1 + (i & 3) * 2, i < 4 ? -8 : -6])));
function lamps(g, b, st) {
  const rs = st.rules; if (!rs) return;
  for (let i = 0; i < rs.length && i < 8; i++) {
    const [lx, ly] = LAMPS[i], x = b.x * T + (lx + ((b.rot & 3) === 3 ? 6 : 0)) * 2, y = b.y * T + ly * 2, on = rs[i] === 2 && st.on > 0;
    g.fillStyle = on ? P.flame : P.umber3; g.fillRect(x, on ? y - 2 : y, 2, on ? 4 : 2); if (on) { g.fillStyle = P.bone; g.fillRect(x, y - 2, 2, 2); }   // a rule that holds is a taller lamp, not only a brighter one
  }
}
/** The level in a sprayer's window, in its mixture's colour. */
function gauge(g, b, st) {
  const r = b.rot & 3; if (r === 2 || !st.col) return;
  const h = Math.max(1, Math.round(st.left * 7)), a = aspectArt(mixLook(st.col).a).r, x = b.x * T + (r === 3 ? 11 : 3) * 2, y = b.y * T + (4 - h) * 2;
  g.fillStyle = a[1]; g.fillRect(x, y, 4, h * 2); g.fillStyle = a[2]; g.fillRect(x, y, 4, 2); g.fillRect(x, y, 2, h * 2);
}
const DO = { v: 0, n: 0, rot: 0, hurt: false };
function drawMachine(g, s, b, look, w, h) {
  const st = seen(s, b), o = DO;
  o.v = st.v; o.rot = b.rot & 3; o.hurt = st.hurt; o.n = 0;
  if (look === 'chiller') o.rot = (o.rot + 2) & 3;   // its rot is the side it cools (world/climate.js sidesOf): 0 north, away from the viewer
  if (look === 'dynamo') o.n = turnOf(st.spin, b.id);
  else if (look === 'compressor') o.n = st.on > 0 ? turnOf(st.on * 0.75, b.id) : 0;
  else if (look === 'chiller') o.n = o.rot === 2 && st.v ? turnOf(st.on, b.id) : 0;
  else if (look === 'heater') o.n = st.v > 1 ? slow(3, b.id) : 0;
  else if (look === 'controldesk') o.n = st.v ? slow(1.2, b.id) : 0;
  put(g, b, modernSprite(look, w * 16, h * 16, o));
  if (look === 'controldesk') lamps(g, b, st); else if (look === 'sprayer') gauge(g, b, st);
  show(b, look, st, w, h);
}
function put(g, b, sp) {
  const x = b.x * T - sp.ax, y = b.y * T - sp.ay;
  g.drawImage(sp.c, x, y, sp.w, sp.h);
  if (b.hitT > 0) { const f = sp.flash || SP.flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, x, y, sp.w, sp.h); g.globalAlpha = 1; }
}

// ---- motors on machines ----------------------------------------------------------------------------------------------
const FIT = { s: null, at: -9, n: -1, of: MOTORED };   // machines2.js turns a machine by its motor's current
/** The machines that carry a motor, by id, listed again twice a second (modernfx.js asks once a frame). */
export function fitted(s) {
  if (FIT.s === s && CK.t >= FIT.at && CK.t - FIT.at < 0.5) return FIT.of;
  FIT.s = s; FIT.at = CK.t; FIT.of.clear();
  if (SIM.current && typeof SIM.current.hasMotor === 'function') for (const b of s.bld) if (b && b.st === 'done' && !modernLook(b.def) && ask('current', 'hasMotor', false, s, b)) FIT.of.set(b.id, (ask('current', 'currentOf', 0, s, b) | 0) / 100);
  return FIT.of;
}
function drawMotor(g, b, w, h, on) {
  const left = (b.rot & 3) === 1 || (b.rot & 3) === 2, sp = motorSprite(on > 0, turnOf(on, b.id), left, isHurt(b));
  const x = (left ? b.x + w : b.x) * T + (left ? -12 : 12), y = (b.y + h) * T - 2;
  g.drawImage(sp.c, Math.round(x / 2) * 2 - sp.ax, y - sp.ay, sp.w, sp.h);
  const st = MOTORST[on > 0 ? 1 : 0]; show(b, 'motor', st, w, h);
}
const MOTORST = [0, 1].map((v) => Object.freeze({ v, on: v, spin: v, hurt: false, col: null, left: 0, rules: null, trip: false }));

// ---- wires by tile ---------------------------------------------------------------------------------------------------
const WIRES = { s: null, z: -1, at: -9, list: [], by: new Map() };
const tileOf = (q) => (typeof q === 'number' ? { x: (q % PLANE) % GW, y: ((q % PLANE) / GW) | 0, z: (q / PLANE) | 0 } : Array.isArray(q) ? { x: q[0], y: q[1], z: q[2] } : q);
/** Which way the current runs in each wire of l: from the end that is fewer wires away from what makes it. 1 a to b, -1 b to a. */
function flows(s, l) {
  const d = new Map(), next = new Map(), q = [];
  for (const w of l) for (const [i, k] of [[w.a, w.b], [w.b, w.a]]) { let e = next.get(i); if (!e) next.set(i, (e = [])); e.push(k); }
  for (const def of ['dynamo', 'accumulator']) {                       // where no dynamo makes any, the accumulators give
    for (const i of next.keys()) { const b = s.bld[i]; if (b && b.def === def && !d.has(i) && stateOf(s, b).on > 0) { d.set(i, 0); q.push(i); } }
    while (q.length) { const i = q.shift(); for (const k of next.get(i)) if (!d.has(k)) { d.set(k, d.get(i) + 1); q.push(k); } }
  }
  for (const w of l) { const a = d.get(w.a), b = d.get(w.b); w.flow = !w.live || a === undefined || a === b ? 0 : a < b ? 1 : -1; }
}
/** The wires of level z: { list: [{ a, b, path: [{x, y, z}], live, flow }], by: tile -> its picture }, read twice a second. live: the
 *  circuit it belongs to has current. A tile of `by`: { x, y, mask, knob, live, wall }. */
export function wiresOf(s, z) {
  if (WIRES.s === s && WIRES.z === z && CK.t >= WIRES.at && CK.t - WIRES.at < 0.5) return WIRES;
  WIRES.s = s; WIRES.z = z; WIRES.at = CK.t; WIRES.list.length = 0; WIRES.by.clear();
  for (const w of ask('current', 'wires', null, s, z) || []) {
    const path = (w.path || []).map(tileOf);
    if (!path.length) continue;
    const live = w.on !== false;
    WIRES.list.push({ a: w.a, b: w.b, path, live, flow: 0 });
    for (let k = 0; k < path.length; k++) {
      const q = path[k];
      if (q.z !== undefined && (q.z | 0) !== z) continue;
      const at = q.y * GW + q.x, o = WIRES.by.get(at), m = armsAt(path, k), end = k === 0 || k === path.length - 1, bend = m !== 5 && m !== 10;
      if (o) { o.mask |= m; o.live = o.live || live; o.knob = o.knob || !o.end || !end; o.end = o.end && end; } else WIRES.by.set(at, { x: q.x, y: q.y, mask: m, knob: !end && (bend || k % 3 === 0), end, live, wall: false });
    }
  }
  const wallAt = (q) => { const id = s.rt && s.rt.occ ? s.rt.occ[z * PLANE + q.y * GW + q.x] : -1, o = id >= 0 ? s.bld[id] : null, d = o && o.st === 'done' && structDef(o.def); return !!d && hasFlag(d, 'wall'); };
  for (const q of WIRES.by.values()) q.wall = wallAt(q);
  flows(s, WIRES.list);
  return WIRES;
}
// ---- frost -----------------------------------------------------------------------------------------------------------
/** Rime in a room a chiller keeps cold. how: 0 on the face of the wall behind it (16 x 8 px), 1 2 3 on the floor along its east,
 *  south and west wall; lvl 1 a little, 2 hard frost; n 0-3 so no two stretches are the same. */
export function frostSprite(how, lvl, n) {
  const k = `mod5:frost:${how}:${lvl}:${n}`, hit = peek(k);
  if (hit) return hit;
  const q = (i) => (Math.imul(i * 7 + n * 13 + how * 5 + 3, 0x9e3779b1) >>> 7) % 97 / 97, lo = lvl < 2;
  if (how === 0) return bake(k, 16, 10, 0, 0, (p) => {
    for (let x = 0; x < 16; x++) { const h = (q(x) * (lo ? 2 : 4)) | 0; if (!lo || q(x + 40) < 0.7) p.px(x, 0, P.bone); p.vl(x, 1, h, P.frost); if ((x + n) % 5 === 1) { p.vl(x, 1, h + 2, P.frost); p.px(x, h + 3, P.mist); } }   // icicles from the cap
    for (let x = 0; x < 16; x++) if (q(x + 80) < (lo ? 0.35 : 0.7)) { p.px(x, 7, P.frost); if (!lo && q(x + 20) < 0.5) p.px(x, 6, P.bone); }
    if (!lo) for (const x of [(3 + n * 5) % 14, (10 + n * 3) % 14]) { p.px(x + 1, 3, P.bone); p.hl(x, 4, 3, P.bone); p.px(x + 1, 5, P.bone); }   // a flower of ice
  }, { outline: false });
  return bake(k, 16, 16, 0, 0, (p) => {
    const put1 = (a, d, c) => (how === 1 ? p.px(15 - d, a, c) : how === 3 ? p.px(d, a, c) : p.px(a, 15 - d, c));
    for (let a = 0; a < 16; a++) { const h = 1 + ((q(a) * (lo ? 2 : 4)) | 0); for (let d = 0; d < h; d++) if (d === 0 ? !lo || q(a + 30) < 0.75 : ((a + d) & 1) === 0) put1(a, d, d === 0 ? P.bone : P.frost); }
  }, { outline: false });
}
/** Walls with rime on their face, by tile (modernfx.js fills it): the wall draws it, so whoever stands before it hides it. */
export const FROST = { z: -1, by: new Map() };
function frostWall(g, b) {
  const v = FROST.z === (b.z | 0) ? FROST.by.get(b.y * GW + b.x) : 0;
  if (v) { const sp = frostSprite(0, v, (b.x * 3 + b.y) & 3); g.drawImage(sp.c, b.x * T, (b.y + 1) * T - WHP * 2, sp.w, sp.h); }
}
/** A wall stands over the lower half of the tile north of it, so it draws that half of that tile's wire again, then its own. */
function wallWire(g, b) {
  if (WIRES.z !== (b.z | 0)) return;
  const n = b.y > 0 ? WIRES.by.get((b.y - 1) * GW + b.x) : null, q = WIRES.by.get(b.y * GW + b.x);
  if (n) { const sp = wireSprite(n.mask, n.knob, n.live ? 1 : 0), k = sp.c.width / 16; g.drawImage(sp.c, 0, 6 * k, 16 * k, 10 * k, n.x * T, n.y * T + 12, 32, 20); }
  if (q) { const sp = wireSprite(q.mask, q.knob, q.live ? 1 : 0); g.drawImage(sp.c, q.x * T, q.y * T, sp.w, sp.h); }
}

// ---- the renderer entries --------------------------------------------------------------------------------------------
const CARRIES = (d) => !modernLook(d.id) && (hasFlag(d, 'machine') || !!d.workbench || !!d.power || /bellows|saw|drive|hammer|grinder|millrace|hoist|winch|pump|fan/.test(d.id));
/** Wrap the kit's entries, last of all: the nine rows, the walls (their wires) and the machines a motor can be fitted to. */
export function installModern(registerArt, entryFor, getState, artMeta, prior = null) {
  const out = [], mine = new Map(), under = new Map();   // under: what each key drew before this wrap (two walls share struct.wall: neither may wrap the other)
  for (const d of CONTENT.all('structure')) {
    const look = modernLook(d.id), wall = !look && hasFlag(d, 'wall'), carries = !look && !wall && CARRIES(d);
    if (!look && !wall && !carries) continue;
    const m = d.art && artMeta(d.art), key = m && m.kind === 'struct' ? d.art : `struct.${d.id}`, own = artMeta(key);
    if (!own || own.kind !== 'struct') continue;
    const reg = m && m.kind === 'struct' ? d.art : d.id;
    if (!under.has(reg)) under.set(reg, (prior && prior(reg)) || null);
    const base = (!look && under.get(reg)) || entryFor(d.id, key, getState), size = d.size || [1, 1];
    const draw = (g, b, ctx, st) => {
      const s = (getState && getState()) || st || ctx.state;
      if (!look) {
        base.draw(g, b, ctx, st);
        if (b.st !== 'done') return;
        if (wall) { if (FROST.by.size) frostWall(g, b); if (WIRES.by.size) wallWire(g, b); return; }
        if (FIT.of.size) { const on = FIT.of.get(b.id); if (on !== undefined) { const odd = b.rot & 1; drawMotor(g, b, odd ? size[1] : size[0], odd ? size[0] : size[1], on); } }
        return;
      }
      if (b.st !== 'done' || !s || !s.bld) { base.draw(g, b, ctx, st); return; }
      modernClock(ctx, s);
      const odd = b.rot & 1;
      drawMachine(g, s, b, look, odd ? size[1] : size[0], odd ? size[0] : size[1]);
    };
    const e = { ...base, own: base.own || !!look, draw(g, b, ctx, st) { const o = b.def !== d.id && mine.get(b.def); if (o) o.draw(g, b, ctx, st); else draw(g, b, ctx, st); } };
    mine.set(d.id, e);
    registerArt(reg, e);
    out.push(d.id);
  }
  return out;
}
export { LOOKS as MODERN_LOOKS };
