// v0.10.2 FART: pipes, gauges, steam and moving air (owner FART; docs/SYSTEMS-V10.md stage 3, flag FLOW3). Render only:
// it reads saved state, the read functions of js/game/world/pipes.js and gas.js, and render time; it never writes the sim.
//
//   FLOW3_ART       { look: (p, o) } drawers in native px: pipe, buried, valve, tank, grille, radiator, engine, gauge
//   flowLook(id)    the look of a structure row ('valve', 'tank' ...), or null
//   pipeSprite(mat, code) / partSprite(look, W, H, o)   the baked sprites
//   FLOW3_STRUCTS, FLOW3_PARTS, FLOW3_TOP               keys.js and index.js registration (build cards and ghosts)
//   installPipes3(...)                 wraps the kit's entries: the parts, walls with a pipe in them, the boiler's gauge
//   drawPipes3 / drawFlowFx / drawAir3 (g, ...)         a frame of render/index.js and atmos2fx.js: the pipes of the level on
//                   the ground, the drips, jets and steam of what was just drawn, and the tint and drift of bad air
//   airPush(x, y)   where the air pushes dust and smoke (particles.js)
//   bindFlow3(gas, pipes)              tests: other sim modules in their place
//
// Time: one render clock (flowClock) that runs only while the sim's tick moves and never under Reduce motion, where states
// still show and nothing moves. What is off screen is not drawn, read or heard. Networks and air are read twice a second, the
// ways out of a room every two seconds and one room a frame. A new gas or liquid (stage 4) needs a colour in TINT and gasKind.
//
// The pipe picture: o.mask the pipe arms (1 N, 2 E, 4 S, 8 W), o.mach the arms that end at a machine (a bolted plate at the
// edge), o.up / o.dn a riser to the level above or below, o.st 0 sound 1 frozen 2 broken 3 leaking. Timber has iron hoops,
// copper and brass have soldered collars, iron has bolted flanges, so a material reads by shape as well as by colour.

import { PAL as P, RAMP, rampOf, rgba } from './palette.js';
import { block } from './kit.js';
import { bake, peek } from './pixel.js';
import * as SP from '../sprites.js';
import * as UT from '../../data/structures/utility.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import * as CONTENT from '../../game/core/content.js';
import { TILE as T, TER, TER_OPAQUE, W as GW, H as GH, CW, CH, PLANE, clusterOf } from '../../game/core/grid.js';
import { flow3On } from '../../game/core/flags.js';
import { mechState } from '../../game/world/mechanisms.js';
import { PIPE_MAT } from '../../data/flow3.js';
import * as PIPES from '../../game/world/pipes.js';
import * as GAS3 from '../../game/world/gas.js';
import { entryOf, shareOf } from './machines2.js';
import { cue, FV } from '../audio/machines.js';
import { setAirPush } from '../particles.js';

const WD = RAMP.wood, IR = RAMP.iron, ST = RAMP.steel, GR = RAMP.granite, WA = RAMP.water, GD = RAMP.gold, CU = RAMP.copper;
const TAU = Math.PI * 2;
const N = 1, E = 2, S = 4, WW = 8;

// ---- pipes -----------------------------------------------------------------------------------------------------------
/** The pipe ramps: brass has its own, every other metal its own palette ramp. */
const rampPipe = (m) => (m === 'wood' ? WD : m === 'brass' ? GD : m === 'copper' || !m ? CU : rampOf(m, 'metal'));
const isTimber = (m) => m === 'wood';
const isIron = (m) => PIPE_MAT.iron.of.includes(m);
/** A run of pipe, 6 px across, lit from the top left: h along x from x0 (n long), v along y from y0. */
function runH(p, x0, n, r) { p.rect(x0, 5, n, 6, r[1]); p.hl(x0, 5, n, r[2]); p.hl(x0, 6, n, r[3]); p.hl(x0, 7, n, r[2]); p.hl(x0, 10, n, r[0]); }
function runV(p, y0, n, r) { p.rect(5, y0, 6, n, r[1]); p.vl(5, y0, n, r[2]); p.vl(6, y0, n, r[3]); p.vl(7, y0, n, r[2]); p.vl(10, y0, n, r[0]); }
/** A collar across the pipe at position a along it: hoop (timber), soldered band, or a flange with bolts (iron). */
function collar(p, a, horiz, m) {
  if (isIron(m)) {
    if (horiz) { p.rect(a, 3, 2, 10, IR[1]); p.vl(a, 3, 10, IR[3]); p.px(a + 1, 4, ST[3]); p.px(a + 1, 11, ST[3]); }
    else { p.rect(3, a, 10, 2, IR[1]); p.hl(3, a, 10, IR[3]); p.px(4, a + 1, ST[3]); p.px(11, a + 1, ST[3]); }
  } else if (isTimber(m)) {
    if (horiz) { p.vl(a, 5, 6, IR[2]); p.px(a, 6, ST[3]); p.px(a, 10, IR[0]); } else { p.hl(5, a, 6, IR[2]); p.px(6, a, ST[3]); p.px(10, a, IR[0]); }
  } else {
    const r = rampPipe(m);
    if (horiz) { p.rect(a, 4, 2, 8, r[2]); p.vl(a, 4, 8, r[3]); p.hl(a, 11, 2, r[0]); } else { p.rect(4, a, 8, 2, r[2]); p.hl(4, a, 8, r[3]); p.vl(11, a, 2, r[0]); }
  }
}
/** A bolted plate where the arm meets a machine, on side d (one of the mask bits). */
function plate(p, d) {
  if (d === N) { p.rect(2, 0, 12, 2, IR[2]); p.hl(2, 0, 12, IR[3]); p.px(3, 1, ST[3]); p.px(12, 1, ST[3]); }
  else if (d === S) { p.rect(2, 14, 12, 2, IR[1]); p.hl(2, 14, 12, IR[3]); p.px(3, 15, ST[3]); p.px(12, 15, ST[3]); }
  else if (d === WW) { p.rect(0, 2, 2, 12, IR[2]); p.vl(0, 2, 12, IR[3]); p.px(1, 3, ST[3]); p.px(1, 12, ST[3]); }
  else { p.rect(14, 2, 2, 12, IR[1]); p.vl(14, 2, 12, IR[3]); p.px(15, 3, ST[3]); p.px(15, 12, ST[3]); }
}
const bits = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);

function pipe(p, o) {
  const m = o.mat || 'copper', r = rampPipe(m), k = (o.mask | o.mach) & 15, n = bits(k), broken = o.st === 2;
  const cut = broken ? 5 : 8;                       // a broken piece leaves its arms as torn stubs
  if (k & WW) runH(p, 0, cut, r);
  if (k & E) runH(p, 16 - cut, cut, r);
  if (k & N) runV(p, 0, cut, r);
  if (k & S) runV(p, 16 - cut, cut, r);
  if (isTimber(m)) {                                 // the grain
    if (k & WW) { p.hl(0, 8, 3, r[0]); p.px(4, 9, r[0]); } if (k & E) { p.hl(11, 9, 3, r[0]); p.px(10, 8, r[0]); }
    if (k & N) { p.vl(8, 0, 3, r[0]); p.px(9, 4, r[0]); } if (k & S) { p.vl(9, 11, 3, r[0]); p.px(8, 10, r[0]); }
  }
  // the joint between two tiles, on the west and north side only: a run has one joint a tile
  if (k & WW && !(o.mach & WW)) collar(p, isTimber(m) ? 1 : 0, true, m);
  if (k & N && !(o.mach & N)) collar(p, isTimber(m) ? 1 : 0, false, m);
  if (isTimber(m)) { if (k & E && !(o.mach & E)) collar(p, 14, true, m); if (k & S && !(o.mach & S)) collar(p, 14, false, m); }
  for (const d of [N, E, S, WW]) if (o.mach & d) plate(p, d);
  if (broken) {                                      // torn ends, a dark gap and pieces on the floor
    if (k & WW) { p.vl(5, 5, 2, r[3]); p.vl(5, 9, 2, r[1]); p.px(6, 4, r[3]); p.px(6, 11, r[0]); p.vl(4, 7, 2, P.ink); }
    if (k & E) { p.vl(10, 5, 2, r[2]); p.vl(10, 9, 1, r[1]); p.px(9, 4, r[3]); p.px(9, 10, r[0]); p.vl(11, 7, 2, P.ink); }
    if (k & N) { p.hl(5, 5, 2, r[3]); p.hl(9, 5, 2, r[1]); p.px(4, 6, r[3]); p.hl(7, 4, 2, P.ink); }
    if (k & S) { p.hl(5, 10, 2, r[2]); p.hl(9, 10, 1, r[1]); p.px(11, 9, r[0]); p.hl(7, 11, 2, P.ink); }
    if (n < 2) { p.px(7, 7, r[2]); p.px(9, 9, r[1]); }
    p.px(3, 13, r[2]); p.px(4, 13, r[0]); p.px(13, 3, r[1]); p.px(12, 13, r[1]);
    return;
  }
  const straight = k === (N | S) || k === (E | WW);
  if (o.up || o.dn) {                                // a riser: a bright open mouth going up, a dark well going down
    p.disc(8, 8, 6, r[0]); p.disc(7.5, 7.5, 5.5, r[2]); p.ring(7, 7, 5, r[3]);
    if (o.up) { p.disc(8, 8, 3.5, P.bone); p.disc(8, 8, 2.5, r[3]); p.rect(7, 5, 2, 6, P.ink); p.hl(6, 6, 4, P.ink); p.hl(5, 7, 6, P.ink); }
    if (o.dn && !o.up) { p.disc(8, 8, 3.5, P.ink); p.rect(7, 5, 2, 4, r[3]); p.hl(5, 8, 6, r[3]); p.hl(6, 9, 4, r[3]); p.hl(7, 10, 2, r[3]); }
    if (o.dn && o.up) { p.disc(8, 8, 1.5, P.bone); }
  } else if (n === 0) {                              // a lone piece: a capped stub
    p.disc(8, 8, 4.5, r[1]); p.disc(7.5, 7.5, 3.5, r[2]); p.ring(7, 7, 3, r[3]); p.rect(6, 6, 4, 4, IR[1]); p.px(6, 6, IR[3]); p.px(9, 9, IR[0]);
  } else if (n === 1) {                              // an open run ends in a screwed cap
    if (k & (E | WW)) { const x = k & WW ? 8 : 5; p.rect(x, 4, 3, 8, IR[1]); p.vl(x, 4, 8, IR[3]); p.vl(x + 2, 4, 8, IR[0]); p.px(x + 1, 6, ST[3]); }
    else { const y = k & N ? 8 : 5; p.rect(4, y, 8, 3, IR[1]); p.hl(4, y, 8, IR[3]); p.hl(4, y + 2, 8, IR[0]); p.px(6, y + 1, ST[3]); }
  } else if (!straight) {                            // elbows, tees and crosses: a cast fitting
    p.rect(4, 4, 8, 8, r[1]); p.hl(4, 4, 8, r[2]); p.vl(4, 4, 8, r[2]); p.hl(4, 11, 8, r[0]); p.vl(11, 4, 8, r[0]);
    p.px(4, 4, r[3]); p.hl(5, 5, 5, r[3]); p.vl(5, 5, 5, r[3]); p.rect(6, 6, 4, 4, r[2]); p.px(9, 9, r[0]); p.px(10, 10, r[0]);
    if (!isTimber(m)) p.px(7, 7, isIron(m) ? ST[3] : P.bone); else { p.px(7, 7, IR[2]); p.px(8, 8, IR[0]); }
  }
  if (o.lag) {                                       // lagging: cloth wound round it and tied
    if (k & (E | WW) && !(k & (N | S))) { p.rect(3, 4, 10, 8, P.tan); for (let x = 3; x < 13; x += 3) { p.vl(x, 4, 8, P.umber3); p.px(x + 1, 5, P.sand); } p.hl(3, 4, 10, P.sand); }
    else if (k & (N | S) && !(k & (E | WW))) { p.rect(4, 3, 8, 10, P.tan); for (let y = 3; y < 13; y += 3) { p.hl(4, y, 8, P.umber3); p.px(5, y + 1, P.sand); } p.vl(4, 3, 10, P.sand); }
    else { p.rect(3, 3, 10, 10, P.tan); for (let q = 3; q < 13; q += 3) p.line(3, q + 2, 12, q, P.umber3); p.hl(3, 3, 10, P.sand); }
  }
  if (o.st === 3) {                                  // a split seam, dark, with a bead of what is inside
    if (k & (N | S) && !(k & (E | WW))) { p.vl(8, 5, 6, P.ink); p.px(7, 6, P.ink); p.px(9, 9, P.ink); p.rect(9, 6, 2, 3, P.frost); p.px(9, 6, P.bone); p.rect(11, 8, 1, 3, P.shallow); }
    else { p.hl(5, 8, 6, P.ink); p.px(6, 7, P.ink); p.px(9, 9, P.ink); p.rect(6, 9, 3, 2, P.frost); p.px(6, 9, P.bone); p.rect(7, 11, 2, 2, P.shallow); }
  }
  if (o.st === 1) {                                  // a smooth crust of ice over the top, a cold sheen, icicles under it
    const ice = (x, y, w, h) => { p.rect(x, y, w, h, P.frost); p.hl(x, y, w, P.bone); p.hl(x, y + h - 1, w, P.shallow); };
    if (k & WW) ice(0, 4, 9, 7); if (k & E) ice(7, 4, 9, 7);
    if (k & N) { p.rect(4, 0, 8, 9, P.frost); p.vl(4, 0, 9, P.bone); p.vl(11, 0, 9, P.shallow); } if (k & S) { p.rect(4, 7, 8, 9, P.frost); p.vl(4, 7, 9, P.bone); p.vl(11, 7, 9, P.shallow); }
    if (!straight) { p.rect(3, 3, 10, 9, P.frost); p.hl(3, 3, 10, P.bone); p.vl(3, 3, 9, P.bone); }
    const c = r[1];                                  // the pipe shows through in a few places, so its run stays readable
    if (k & (E | WW)) { p.hl(3, 8, 3, c); p.hl(10, 8, 3, c); } if (k & (N | S)) { p.vl(8, 2, 3, c); p.vl(8, 11, 3, c); }
    for (const [x, y, h] of k & (E | WW) ? [[2, 11, 2], [5, 11, 4], [9, 11, 3], [13, 11, 2]] : [[3, 5, 3], [12, 8, 4]]) if ((x < 8 ? k & WW : k & E) || !(k & (E | WW))) { p.vl(x, y, h, P.frost); p.px(x, y + h - 1, P.bone); }
    p.rect(7, 5, 2, 2, P.bone);
  }
}
/** A pipe inside a wall or rock: a narrow channel let into the stone with iron straps; o.lift px up (a wall's cap), o.face
 *  the south arm runs down the wall's face through a round plate. */
function buried(p, o) {
  const r = rampPipe(o.mat || 'copper'), k = (o.mask | o.mach) & 15, y0 = -(o.lift | 0);
  const hz = (x, n) => { p.hl(x, y0 + 6, n, P.ink); p.hl(x, y0 + 7, n, r[3]); p.hl(x, y0 + 8, n, r[1]); p.hl(x, y0 + 9, n, P.ink); };
  const vt = (y, n) => { p.vl(6, y, n, P.ink); p.vl(7, y, n, r[3]); p.vl(8, y, n, r[1]); p.vl(9, y, n, P.ink); };
  if (k & WW) hz(0, 8); if (k & E) hz(8, 8);
  if (k & N) vt(y0, 8);
  if (k & S) { vt(y0 + 8, o.face ? 8 : 8); if (o.face) { vt(y0 + 16, 8); p.disc(8, y0 + 18.5, 3.5, P.ink); p.disc(8, y0 + 18.5, 2.5, IR[2]); p.rect(7, y0 + 17, 2, 7, r[3]); p.vl(8, y0 + 17, 7, r[1]); p.vl(6, y0 + 21, 3, P.ink); p.vl(9, y0 + 21, 3, P.ink); } }
  p.rect(5, y0 + 5, 6, 6, P.ink); p.rect(6, y0 + 6, 4, 4, IR[1]); p.hl(6, y0 + 6, 4, IR[3]); p.px(7, y0 + 8, ST[3]);
  if (o.st === 1) { p.px(6, y0 + 6, P.frost); p.px(8, y0 + 6, P.bone); p.px(5, y0 + 4, P.frost); p.px(10, y0 + 5, P.bone); }
}

// ---- the parts -------------------------------------------------------------------------------------------------------
/** The pressure dial, 11 px: o.v 0-8 the needle (8 past the limit). The last quarter of the face is red. */
function gauge(p, o) {
  const a = -Math.PI * 1.25 + (Math.min(8, o.v) / 8) * Math.PI * 1.5, hot = o.v >= 6;
  p.disc(5.5, 5.5, 5.5, hot && (o.n & 1) ? P.danger : GD[1]); p.ring(5, 5, 5, hot && (o.n & 1) ? P.flame : GD[3]);
  p.disc(5.5, 5.5, 4, P.bone);
  p.px(8, 3, P.danger); p.px(9, 4, P.danger); p.px(9, 5, P.danger); p.px(9, 6, P.danger); p.px(8, 7, P.danger); p.px(8, 4, P.danger);
  p.px(1, 5, P.slate2); p.px(5, 1, P.slate2); p.px(2, 2, P.slate2);
  p.line(5, 5, Math.round(5 + Math.cos(a) * 3.4), Math.round(5 + Math.sin(a) * 3.4), P.ink);
  p.rect(5, 5, 1, 1, P.ember1);
}
export const FLOW3_ART = {
  pipe, buried, gauge,
  /** v 0 open, 1 shut, 2 opens by itself over a limit (armed), 3 the same while it blows; o.ns the pipe runs north-south. */
  valve(p, o) {
    const m = o.mat || 'brass', r = rampPipe(m), ns = !!o.ns, relief = o.v >= 2, up = o.v === 3 ? 2 : 0;
    if (ns) { runV(p, 0, 16, r); p.rect(3, 2, 10, 2, IR[1]); p.hl(3, 2, 10, IR[3]); p.rect(3, 13, 10, 2, IR[1]); p.hl(3, 13, 10, IR[3]); }
    else { runH(p, 0, 16, r); p.rect(1, 3, 2, 10, IR[1]); p.vl(1, 3, 10, IR[3]); p.rect(13, 3, 2, 10, IR[1]); p.vl(13, 3, 10, IR[3]); }
    p.disc(8, 8.5, 5, GD[1]); p.ring(7, 8, 4, GD[2]); p.disc(8, 8.5, 3.5, relief ? P.gold : o.v === 1 ? P.danger : P.moss3);
    if (relief) {                                   // a coiled spring under a cap; it lifts when it blows
      p.rect(6, -9 - up, 4, 14 + up, IR[0]);
      for (let y = -8 - up; y < 4; y += up ? 4 : 3) { p.hl(5, y, 6, ST[2]); p.px(5, y, ST[3]); p.hl(5, y + 1, 6, IR[1]); }
      p.rect(4, -12 - up, 8, 3, o.v === 3 ? P.danger : P.gold); p.hl(4, -12 - up, 8, o.v === 3 ? P.peach : P.flame);
      p.rect(11, 1, 5, 3, GD[1]); p.hl(11, 1, 5, GD[3]); p.vl(15, 0, 5, GD[2]);   // the spout it blows from
      p.vl(8, 6, 4, P.ink); p.hl(7, 7, 3, P.ink);   // an arrow up
      return;
    }
    p.rect(7, -3, 2, 8, IR[2]); p.vl(8, -3, 8, IR[0]);
    // the handle lies along the pipe when open and straight across it when shut, as on any real valve
    const along = o.v === 0, wide = along !== ns, c = o.v === 1 ? P.danger : P.moss3, hi = o.v === 1 ? P.peach : P.bone;
    if (wide) { p.rect(0, -6, 16, 4, c); p.hl(0, -6, 16, hi); p.hl(0, -3, 16, o.v === 1 ? P.ember0 : P.moss1); p.rect(6, -7, 4, 6, IR[1]); p.px(7, -6, IR[3]); }
    else { p.rect(6, -12, 4, 15, c); p.vl(6, -12, 15, hi); p.vl(9, -12, 15, o.v === 1 ? P.ember0 : P.moss1); p.rect(5, -6, 6, 4, IR[1]); p.px(6, -5, IR[3]); }
    if (o.v === 1) { p.rect(5, 8, 6, 2, P.bone); } else { p.px(7, 8, P.bone); p.px(8, 8, P.bone); p.px(7, 9, P.bone); p.px(8, 9, P.bone); }
  },
  /** A standing vat with a glass front: o.v 0-8 the level, o.kind 'water' | 'steam' | 'air' | other, o.n the ripple. */
  tank(p, o) {
    const { W, H } = o, m = o.mat || 'wood', r = rampPipe(m), wood = isTimber(m), x0 = 1, w = W - 2, top = W > 16 ? -16 : -11, bot = H - 2, cx = W >> 1;
    p.shadow(cx, H - 2, cx - 1, 2, 7);
    p.rect(x0, top + 3, w, bot - top - 3, r[1]); p.ellipse(cx, top + 3, w / 2, 3, r[2]); p.ellipse(cx, top + 3, w / 2 - 2, 1.6, r[0]); p.ellipse(cx, bot, w / 2, 1.5, r[1]);
    p.vl(x0, top + 4, bot - top - 4, r[2]); p.vl(x0 + 1, top + 5, bot - top - 5, r[3]); p.vl(x0 + w - 1, top + 4, bot - top - 4, r[0]); p.vl(x0 + w - 2, top + 5, bot - top - 5, r[0]);
    if (wood) for (let x = x0 + 4; x < x0 + w - 2; x += 4) p.vl(x, top + 5, bot - top - 5, r[0]);
    for (const y of [top + 6, bot - 4]) { p.rect(x0, y, w, 2, wood ? IR[1] : r[2]); p.hl(x0, y, w, wood ? IR[3] : r[3]); if (!wood) for (let x = x0 + 2; x < x0 + w; x += 4) p.px(x, y + 1, r[0]); }
    // the sight glass, as wide as the vat allows, with marks at the quarters
    const gw = W > 16 ? 12 : 8, gx = cx - (gw >> 1), gy = top + 8, gh = bot - 6 - gy;
    p.rect(gx - 1, gy - 1, gw + 2, gh + 2, IR[1]); p.hl(gx - 1, gy - 1, gw + 2, IR[3]); p.rect(gx, gy, gw, gh, P.night);
    const lv = Math.round((gh * Math.min(8, o.v)) / 8), y = gy + gh - lv;
    if (lv > 0) {
      if (o.kind === 'steam' || o.kind === 'air') { p.rect(gx, y, gw, lv, o.kind === 'steam' ? P.slate3 : P.slate2); p.dither(gx, y, gw, lv, o.kind === 'steam' ? P.bone : P.mist, 7); for (let q = 0; q < 3; q++) p.hl(gx + ((q * 3 + o.n * 2) % (gw - 2)), y + 1 + ((q * 5 + 3 * o.n) % Math.max(1, lv - 1)), 2, P.bone); }
      else {
        p.rect(gx, y, gw, lv, o.st === 1 ? P.frost : WA[2]); if (o.st !== 1 && lv > 4) p.rect(gx, y + lv - (lv >> 1), gw, lv >> 1, WA[1]); if (o.st !== 1 && lv > 6) p.dither(gx, y + lv - (lv >> 1) - 2, gw, 2, WA[1], 8); p.hl(gx, y, gw, P.frost);
        if (o.st !== 1) { p.px(gx + ((o.n * 2 + 1) % gw), y, P.bone); p.px(gx + ((o.n * 2 + 5) % gw), y, P.bone); if (lv > 5) p.px(gx + 2 + (o.n & 1), y + lv - 2 - o.n, P.mist); }
      }
    }
    for (let q = 1; q < 4; q++) { const my = gy + Math.round((gh * q) / 4); p.hl(gx + gw - 2, my, 2, P.bone); }
    p.vl(gx + 1, gy + 1, Math.max(1, gh - 4), P.slate2);
    if (o.st === 1) { p.dither(x0, top + 1, w, 5, P.frost, 8); for (let x = x0 + 1; x < x0 + w; x += 3) p.vl(x, top + 6, 2 + (x % 3), P.frost); }
  },
  /** A slatted iron plate in the floor: o.v 0 still, 1 breathing out, 2 drawing in, 3 shut by a lever; o.kind what runs. */
  grille(p, o) {
    p.rect(0, 1, 16, 14, IR[1]); p.hl(0, 1, 16, IR[3]); p.vl(0, 1, 14, IR[2]); p.hl(0, 14, 16, IR[0]); p.vl(15, 1, 14, IR[0]);
    p.rect(2, 3, 12, 10, P.ink);
    if (o.v === 3) { for (let y = 3; y < 13; y += 3) { p.rect(2, y, 12, 3, IR[2]); p.hl(2, y, 12, IR[3]); p.hl(2, y + 2, 12, IR[0]); } p.rect(5, 6, 6, 4, P.danger); p.hl(5, 6, 6, P.orange); p.hl(6, 8, 4, P.bone); }
    else {
      const w = o.kind === 'water' && o.v === 1;
      if (w) { p.rect(2, 3, 12, 10, WA[1]); for (let y = 4; y < 13; y += 3) p.hl(3 + ((o.n * 3 + y) % 8), y, 3, WA[3]); }
      else if (o.v === 1) p.dither(2, 3, 12, 10, P.slate2, 5 + (o.n & 1));
      for (let y = 4; y < 13; y += 3) { p.hl(2, y, 12, IR[3]); p.hl(2, y + 1, 12, IR[1]); }
      p.vl(7, 3, 10, IR[1]); p.vl(8, 3, 10, IR[0]);
    }
    for (const [x, y] of [[1, 2], [14, 2], [1, 13], [14, 13]]) p.px(x, y, GD[3]);
    if (o.v === 1 || o.v === 2) {   // a brass arrow on the rim: up is out into the room, down is into the pipe
      const u = o.v === 1; p.rect(6, 5, 4, 6, GD[1]); p.hl(6, u ? 6 : 9, 4, GD[3]); p.hl(7, u ? 5 : 10, 2, GD[3]); p.vl(7, 6, 4, P.ink); p.vl(8, 6, 4, P.ink); p.hl(6, u ? 7 : 8, 4, P.ink);
    }
  },
  /** Cast columns between two headers: o.v 0 cold, 1 warm, 2 hot, 3 very hot; o.n the shimmer over it. */
  radiator(p, o) {
    const { W, H } = o, y = -9, h = H + 5, hot = o.v | 0;
    p.shadow(W >> 1, H - 2, (W >> 1) - 1, 2, 7);
    const base = hot === 0 ? IR : hot === 1 ? [P.umber0, P.umber2, P.umber3, P.tan] : hot === 2 ? [P.ember0, P.ember1, P.orange, P.gold] : [P.ember1, P.orange, P.gold, P.flame];
    for (let x = 1; x < W - 3; x += 4) { const c = hot > 1 && x % 8 > 4 ? base : base; p.rect(x, y, 3, h, c[1]); p.vl(x, y, h, c[3]); p.vl(x + 2, y, h, c[0]); p.px(x + 1, y - 1, c[2]); p.px(x + 1, y + 3, c[2]); }
    p.rect(0, y + 2, W - 1, 2, base[2]); p.hl(0, y + 2, W - 1, base[3]); p.rect(0, y + h - 5, W - 1, 2, base[1]); p.hl(0, y + h - 5, W - 1, base[2]);
    p.rect(2, y + h, 2, 2, IR[0]); p.rect(W - 5, y + h, 2, 2, IR[0]);
    p.rect(W - 3, y + h - 8, 3, 3, GD[1]); p.px(W - 3, y + h - 8, GD[3]); p.vl(W - 2, y + h - 10, 2, GD[2]);
    if (hot) for (let x = 3; x < W - 2; x += 6) { const d = (o.n + (x >> 1)) & 3; p.px(x, y - 4 - d, hot > 1 ? P.gold : P.tan); p.px(x + 1, y - 5 - d, hot > 1 ? P.gold : P.tan); }
  },
  /** A beamless engine: cylinder and valve chest, piston rod, crank and a spoked flywheel; o.n 0-7 the crank's eighth. */
  engine(p, o) {
    const { W, H } = o, R = Math.min(13, (H >> 1) - 3 + (W > 32 ? 2 : 0), Math.floor(W * 0.34)), wx = W - R - 3, wy = H - R - 5, a = (o.n / 8) * TAU, cr = Math.round(R * 0.5);
    const px = wx + Math.round(Math.cos(a) * cr), py = wy + Math.round(Math.sin(a) * cr);
    p.shadow(W >> 1, H - 2, (W >> 1) - 1, 3, 8);
    block(p, 0, H - 6, W, 5, GR); p.hl(0, H - 6, W, GR[3]);
    // the wheel: a heavy iron rim, six spokes, one of them brass so that the turning reads
    p.disc(wx + 0.5, wy + 0.5, R + 0.5, IR[1]); p.ring(wx, wy, R, IR[3]); p.disc(wx + 0.5, wy + 0.5, R - 2.5, P.umber0); p.ring(wx, wy, R - 2, IR[0]);
    for (let q = 0; q < 6; q++) { const t = a + (q / 6) * TAU; p.line(wx, wy, wx + Math.round(Math.cos(t) * (R - 2)), wy + Math.round(Math.sin(t) * (R - 2)), q === 0 ? GD[3] : q === 3 ? GD[1] : IR[2]); }
    { const t = a + Math.PI; for (let d = -2; d <= 2; d++) { const u = t + d * 0.16; p.px(wx + Math.round(Math.cos(u) * (R - 1)), wy + Math.round(Math.sin(u) * (R - 1)), GD[2]); } }
    // the cylinder: lagged in brass and timber, its rod out to the crank
    const cw = Math.max(9, wx - R + (W > 32 ? 3 : 1)), cy = wy - 4, xh = Math.round(cw + 3 + (Math.cos(a) + 1) * cr * 0.8);
    p.rect(1, H - 11, cw - 2, 6, IR[0]); p.vl(3, H - 11, 6, IR[2]); p.vl(cw - 4, H - 11, 6, IR[2]);
    p.rect(0, cy, cw, 10, CU[1]); p.hl(0, cy, cw, CU[3]); p.hl(0, cy + 1, cw, CU[2]); p.hl(0, cy + 9, cw, CU[0]); p.vl(0, cy, 10, GD[2]); p.rect(cw - 2, cy - 1, 2, 12, GD[1]); p.vl(cw - 2, cy - 1, 12, GD[3]);
    for (let x = 3; x < cw - 3; x += 3) p.vl(x, cy + 2, 7, CU[0]);
    p.rect(1, cy - 5, cw - 4, 4, IR[1]); p.hl(1, cy - 5, cw - 4, IR[3]); p.rect(2, cy - 9, 3, 5, CU[1]); p.vl(2, cy - 9, 5, CU[3]);   // the chest and its steam pipe
    p.rect(cw, cy + 4, Math.max(1, xh - cw), 2, ST[3]); p.hl(cw, cy + 5, Math.max(1, xh - cw), ST[1]);
    p.line(xh, cy + 4, px, py, ST[2]); p.line(xh, cy + 5, px, py + 1, ST[0]);
    p.rect(xh - 1, cy + 3, 3, 4, GD[2]); p.px(xh - 1, cy + 3, GD[3]); p.rect(px - 1, py - 1, 3, 3, GD[1]); p.px(px - 1, py - 1, GD[3]);
    p.rect(wx - 1, wy - 1, 3, 3, IR[3]); p.px(wx, wy, P.ink); p.rect(wx - 2, wy + 2, 5, H - wy - 7, IR[1]); p.vl(wx - 2, wy + 2, H - wy - 7, IR[3]);
  },
};

/** Px above the footprint a part may use. */
const TOP = 26, SIDE = 4;
export const FLOW3_TOP = Object.freeze({ flow3part: TOP });

// ---- which look ------------------------------------------------------------------------------------------------------
const LOOKS = new Map();
/** The look of structure id, or null. The rows are owned by js/data/structures/utility.js; ids are matched by their word. */
export function flowLook(id) {
  let k = LOOKS.get(id);
  if (k !== undefined) return k;
  k = /(^|_)(water)?pipe$|^pipe/.test(id) ? 'pipe' : /valve$/.test(id) ? 'valve' : /(^|water|steam|_)tank$/.test(id) ? 'tank' : /grille$/.test(id) ? 'grille' : /radiator$/.test(id) ? 'radiator' : /^steam_?engine$/.test(id) ? 'engine' : null;
  LOOKS.set(id, k);
  return k;
}
const FLOW_ROWS = (UT.DATA && UT.DATA.structure || []).filter((d) => flowLook(d.id));
/** Rows for keys.js: every pipe part, drawn on the `flow3part` base by its key. */
export const FLOW3_STRUCTS = Object.freeze(FLOW_ROWS.map((d) => [d.id, 'flow3part', flowLook(d.id) === 'pipe' || flowLook(d.id) === 'tank' ? 'mat' : 'stone', d.size[0], d.size[1]]));
const partO = { W: 16, H: 16, v: 0, n: 0, ns: false, mat: null, kind: '', st: 0, mask: 0, mach: 0, up: false, dn: false, lag: false, lift: 0, face: false };
const blank = () => { partO.v = partO.n = partO.st = partO.mask = partO.mach = partO.lift = 0; partO.ns = partO.up = partO.dn = partO.lag = partO.face = false; partO.kind = ''; partO.mat = null; return partO; };
/** The kit base for build cards and ghosts (index.js ALL_PARTS): a pipe as an elbow, a tank half full, an engine at rest. */
export const FLOW3_PARTS = Object.freeze({
  flow3part(p, o) {
    const id = (o.key || '').replace(/^struct\./, ''), look = flowLook(id) || 'pipe', q = blank();
    q.W = o.W; q.H = o.H; q.mat = o.mat; q.ns = !!(o.rot & 1);
    if (look === 'pipe') { q.mask = o.mask || 11; q.mat = o.mat || 'copper'; }
    if (look === 'tank') { q.v = 5; q.kind = 'water'; q.mat = o.mat || 'wood'; }
    FLOW3_ART[look](p, q);
  },
});

// ---- the baked sprites -----------------------------------------------------------------------------------------------
const PK = new Map(), SK = new Map();
const keyIn = (map, a, code, pre) => { let m = map.get(a); if (!m) map.set(a, (m = new Map())); let k = m.get(code); if (!k) m.set(code, (k = `${pre}:${a}:${code}`)); return k; };
/** The code of a pipe picture: mask | mach << 4 | st << 8 | up, dn, lag << 10. */
export const pipeCode = (mask, mach = 0, st = 0, up = false, dn = false, lag = false) => (mask & 15) | ((mach & 15) << 4) | ((st & 3) << 8) | (up ? 1024 : 0) | (dn ? 2048 : 0) | (lag ? 4096 : 0);
const PIPE_UP = 0, PIPE_LOW = 4;   // icicles and drips hang 4 px below the tile
export function pipeSprite(mat, code) {
  const k = keyIn(PK, mat || 'copper', code, 'pipe3'), hit = peek(k);
  if (hit) return hit;
  return bake(k, 16, 16 + PIPE_UP + PIPE_LOW, 0, PIPE_UP, (p) => {
    p.oy = PIPE_UP; const o = blank();
    o.mat = mat || 'copper'; o.mask = code & 15; o.mach = (code >> 4) & 15; o.st = (code >> 8) & 3; o.up = !!(code & 1024); o.dn = !!(code & 2048); o.lag = !!(code & 4096);
    pipe(p, o);
  }, { skip: (x, y) => y >= PIPE_UP + 15 && !!((code | (code >> 4)) & S) && x > 3 && x < 12 });
}
/** A pipe let into a wall (lift 8: its cap; face: down its front) or into rock (lift 0). */
/** n tiles of plain straight run as one picture (code 10 east-west, 5 north-south): one canvas call in place of n. */
export function runSprite(mat, code, n) {
  if (n <= 1) return pipeSprite(mat, code);
  const k = keyIn(PK, mat || 'copper', code | (n << 13), 'pipe3'), ew = code === 10, hit = peek(k);
  if (hit) return hit;
  return bake(k, ew ? 16 * n : 16, (ew ? 16 : 16 * n) + PIPE_UP + PIPE_LOW, 0, PIPE_UP, (p) => {
    for (let q = 0; q < n; q++) { p.ox = ew ? 16 * q : 0; p.oy = PIPE_UP + (ew ? 0 : 16 * q); const o = blank(); o.mat = mat || 'copper'; o.mask = code; pipe(p, o); }
  }, { skip: (x, y) => !ew && y >= PIPE_UP + 16 * n - 1 && x > 3 && x < 12 });
}
export function buriedSprite(mat, mask, lift, face, ice) {
  const code = (mask & 15) | (lift ? 16 : 0) | (face ? 32 : 0) | (ice ? 64 : 0), k = keyIn(SK, mat || 'copper', code, 'pipe3in'), hit = peek(k);
  if (hit) return hit;
  return bake(k, 16, 16 + lift, 0, lift, (p) => { p.oy = lift; const o = blank(); o.mat = mat || 'copper'; o.mask = mask; o.lift = lift; o.face = face; o.st = ice ? 1 : 0; buried(p, o); }, { outline: false });
}
const CODES = new Map();
/** The baked sprite of a part. o: { v 0-8, n 0-7, ns, mat, kind, st }. */
export function partSprite(look, w, h, o = {}) {
  const v = o.v | 0, n = o.n | 0, kd = o.kind === 'water' ? 1 : o.kind === 'steam' ? 2 : o.kind ? 3 : 0;
  const code = (v & 15) | ((n & 7) << 4) | (o.ns ? 128 : 0) | (kd << 8) | (o.st ? 1024 : 0) | ((w & 7) << 11) | ((h & 7) << 14);
  let a = CODES.get(look); if (!a) CODES.set(look, (a = new Map()));
  const k = keyIn(a, o.mat || '-', code, look), hit = peek(k);
  if (hit) return hit;
  const Wd = w * 16, Hd = h * 16, sp = bake(k, Wd + SIDE * 2, Hd + TOP + SIDE, SIDE, TOP, (p) => {
    p.ox = SIDE; p.oy = TOP; const q = blank(); q.W = Wd; q.H = Hd; q.v = v; q.n = n; q.ns = !!o.ns; q.mat = o.mat || null; q.kind = ['', 'water', 'steam', 'air'][kd]; q.st = o.st ? 1 : 0;
    FLOW3_ART[look](p, q);
  });
  sp.k = k;
  return sp;
}
const GKEY = Array.from({ length: 18 }, (_, i) => `gauge3:${i}`);
/** The dial at needle step v (0-8), lit when n. */
export function gaugeSprite(v, n) { const i = v * 2 + (n & 1); return peek(GKEY[i]) || bake(GKEY[i], 13, 13, 6, 6, (p) => { p.ox = 1; p.oy = 1; const o = blank(); o.v = v; o.n = n; gauge(p, o); }); }
/** The needle step of pressure p against its limit: 6 of 8 is the start of the red. */
export const needle = (p, limit) => (p > 0 && limit > 0 ? Math.max(1, Math.min(8, Math.round((p * 7) / limit))) : 0);

// ---- the clock -------------------------------------------------------------------------------------------------------
// One render clock for all of it. `now` runs only while the sim's tick moves, so a paused game holds every wheel, drip and
// puff where it is; with Reduce motion it never runs and each effect shows one still picture. What is off screen is never
// drawn, so it costs nothing and is not heard.
const STEPS = 6, FPS = 15;   // engine speeds, and eighths of a turn a second at the top one
const CK = { t: -1, tick: -1, moved: -9, run: false, still: false, now: 0, ph: new Float64Array(STEPS + 1), left: 0 };
export function flowClock(ctx, s) {
  const t = ctx.time || 0;
  if (t === CK.t) return CK;
  const dt = CK.t < 0 || t < CK.t ? 0 : Math.min(0.1, t - CK.t);
  if (t < CK.t) CK.moved = -9;
  CK.t = t; CK.still = !!ctx.reduceMotion; CK.left = 14;   // network reads a frame (the rest keep last time's answer)
  if (s && s.tick !== CK.tick) { CK.tick = s.tick; CK.moved = t; }
  CK.run = t - CK.moved < 0.35 && !CK.still;
  if (CK.run) { CK.now += dt; for (let k = 1; k <= STEPS; k++) CK.ph[k] = (CK.ph[k] + (dt * FPS * k) / STEPS) % 4096; }
  return CK;
}
/** The engine's eighth of a turn, 0-7, at speed sp (0-1). A stopped engine rests at 0. */
export function engineFrame(sp, id = 0) { const k = sp > 0 ? Math.max(1, Math.min(STEPS, Math.round(sp * STEPS))) : 0; return !k || CK.still ? 0 : ((CK.ph[k] | 0) + (id & 3) * 2) & 7; }
const loopN = (hz, id = 0) => (CK.still ? 0 : ((CK.now * hz + (id & 3)) | 0) & 3);
const hash = (n) => { let x = Math.imul(n | 0, 0x45d9f3b); x = Math.imul((x >>> 16) ^ x, 0x45d9f3b); return ((x >>> 16) ^ x) >>> 0; };

// ---- the moving bits: drips, sprays, steam ---------------------------------------------------------------------------
// Emitters are noted while the pipes and machines draw and drawn in one go over them (drawFlowFx), so a jet lies over what
// stands beside it. Each is worked out from the clock alone: nothing is stored from frame to frame.
const K = Object.freeze({ drip: 1, spray: 2, jet: 3, wisp: 4, out: 5, draw: 6, trickle: 7 });
const FXN = 8, FXMAX = 48, FX = new Float32Array(FXN * FXMAX);
let fxn = 0, sprites = 0;
const SPRITE_CAP = 150;   // most moving bits drawn in one frame
/** Note an emitter: kind, where (world units), which way (a unit step), how strong 0-1, what gas (0 steam 1 smoke 2 foul 3 firedamp 4 air). */
function emit(kind, x, y, dx, dy, a, seed, gas = 0) {
  if (fxn >= FXMAX) return;
  const o = fxn++ * FXN;
  FX[o] = kind; FX[o + 1] = x; FX[o + 2] = y; FX[o + 3] = dx; FX[o + 4] = dy; FX[o + 5] = a; FX[o + 6] = seed & 4095; FX[o + 7] = gas;
}
const heard = (v, x) => { FV.hiss += v; FV.hx += v * x; };
// the gases, each with its own shape as well as its own colour: steam and smoke in round puffs, foul air in low flat wisps,
// firedamp in small rising rings, plain air as short streaks
const GAS_COL = [[P.bone, P.frost, P.mist], [P.slate3, P.slate2, P.slate1], [P.moss3, P.moss2, P.moss1], [P.violet, P.violet, P.plum1], [P.mist, P.mist, P.slate3]];
const PUFFS = [0, 1, 2, 3, 4].map((k) => [0, 1, 2, 3, 4, 5].map((r) => `gas3:${k}:${r}`));
/** A baked puff of gas kind k at size r (1-5). */
export function gasPuff(k, r) {
  const hit = peek(PUFFS[k][r]);
  if (hit) return hit;
  const [hi, mid, lo] = GAS_COL[k], w = r * 2 + 5, c = w / 2;
  return bake(PUFFS[k][r], w, w, c, c, (p) => {
    if (k === 2) { p.ellipse(c, c, r + 2, Math.max(1, r * 0.45), mid); p.hl(c - r, c - 1, r + 1, hi); p.dither(c - r - 1, c + 1, r * 2 + 2, 1, lo, 7); return; }
    if (k === 3) { p.ring(c | 0, c | 0, r, mid); p.px((c | 0) - (r >> 1), (c | 0) - (r >> 1), P.bone); return; }
    if (k === 4) { p.hl(c - r, c | 0, r * 2, mid); p.hl(c - r + 1, (c | 0) + 1, r, lo); return; }
    p.disc(c, c, r + 0.5, mid); p.disc(c - 0.7, c - 0.7, Math.max(1, r - 0.6), hi);
    if (r > 2) { p.dither((c - r) | 0, c | 0, r * 2, r + 1, lo, 5); p.rect((c - r) | 0, (c + r) | 0, 1, 1, lo); }
  }, { outline: false });
}
function puffAt(g, k, r, x, y, a) {
  if (a <= 0.02 || sprites >= SPRITE_CAP) return;
  const sp = gasPuff(k, r < 1 ? 1 : r > 5 ? 5 : r | 0);
  sprites++; g.globalAlpha = a;
  g.drawImage(sp.c, Math.round(x / 2) * 2 - sp.ax, Math.round(y / 2) * 2 - sp.ay, sp.w, sp.h);
}
const dot = (g, x, y, w, h, c) => { if (sprites >= SPRITE_CAP) return; sprites++; g.fillStyle = c; g.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, w, h); };
const fr = (v) => v - Math.floor(v);
const DRAW = {
  1(g, x, y, dx, dy, a, sd) {                       // a drip: it swells on the pipe, falls and rings in the puddle it has made
    const f = CK.still ? 0.55 : fr(CK.now * (0.5 + a * 0.7) + sd / 97), by = y + 15;
    g.globalAlpha = 0.5; dot(g, x - 8, by, 16, 4, P.water); dot(g, x - 4, by - 2, 10, 2, P.water); g.globalAlpha = 1;
    if (f < 0.35) dot(g, x - 1, y, 2, f < 0.18 ? 2 : 4, P.frost);
    else if (f < 0.62) { const q = (f - 0.35) / 0.27; dot(g, x - 1, y + 2 + q * q * 11, 2, 6, P.frost); dot(g, x - 1, y + 6 + q * q * 11, 2, 2, P.shallow); }
    else { const q = (f - 0.62) / 0.38, r = 3 + q * 7; g.globalAlpha = 1 - q; dot(g, x - r, by, 4, 2, P.frost); dot(g, x + r - 4, by, 4, 2, P.frost); dot(g, x - 2, by + 2 + q * 2, 4, 2, P.mist); if (q < 0.3) dot(g, x, by - 4 - q * 8, 2, 2, P.bone); g.globalAlpha = 1; }
  },
  2(g, x, y, dx, dy, a, sd) {                       // water under pressure: beads thrown in a fan, falling as they go
    const n = 10 + ((a * 14) | 0), len = 20 + a * 34;
    g.globalAlpha = 0.45; dot(g, x + dx * len * 0.8 - 14, y + dy * len * 0.8 + 12, 28, 6, P.water); dot(g, x + dx * len * 0.8 - 8, y + dy * len * 0.8 + 10, 16, 2, P.water); g.globalAlpha = 1;
    for (let k = 0; k < n; k++) {
      const f = fr((CK.still ? 0.3 : CK.now * (1.6 + a)) + k / n), h = hash(sd * 31 + k), sp = ((h & 255) / 255 - 0.5) * 0.9, hi = 10 + a * 14 + ((h >> 8) & 7);
      const px = x + (dx - dy * sp) * len * f, py = y + (dy + dx * sp) * len * f * 0.8 - Math.sin(f * Math.PI) * hi + f * 10;
      dot(g, px, py, f < 0.6 ? 4 : 2, f < 0.75 ? 4 : 2, k % 3 === 0 ? P.shallow : k % 3 === 1 ? P.frost : P.mist);
    }
    dot(g, x - 2, y - 2, 6, 6, P.bone);
  },
  3(g, x, y, dx, dy, a, sd) {                       // steam under pressure: a hard white core, then puffs that widen and rise
    const len = 26 + a * 40, n = 7 + ((a * 5) | 0);
    g.globalAlpha = 0.9;
    for (let k = 0; k < 4; k++) dot(g, x + dx * (2 + k * 5) - 2, y + dy * (2 + k * 5) - 2, 4, 4, P.bone);
    for (let k = 0; k < n; k++) {
      const f = fr((CK.still ? 0.4 : CK.now * (1.1 + a * 0.9)) + k / n), h = hash(sd * 17 + k), sp = ((h & 255) / 255 - 0.5) * 0.7 * f;
      puffAt(g, 0, 1 + f * 4.4, x + (dx - dy * sp) * len * f, y + (dy + dx * sp) * len * f - f * f * 16, 0.8 * (1 - f));
    }
    g.globalAlpha = 1;
  },
  4(g, x, y, dx, dy, a, sd) {                       // steam finding its way out of a seam
    const n = CK.still ? 1 : 3;
    for (let k = 0; k < n; k++) { const f = CK.still ? 0.35 : fr(CK.now * 0.6 + k / 3 + sd / 131); puffAt(g, 0, 1 + f * 2.6, x + dx * f * 8 + Math.sin(f * 5 + sd) * 3, y + dy * f * 8 - f * 22, (0.4 + a * 0.35) * (1 - f)); }
    g.globalAlpha = 1;
  },
  5(g, x, y, dx, dy, a, sd, gas) {                  // out of a grille: rising, spreading, leaning with the room's air
    const n = CK.still ? 2 : 4;
    for (let k = 0; k < n; k++) { const f = CK.still ? 0.3 + k * 0.3 : fr(CK.now * (0.35 + a * 0.45) + k / 4 + sd / 131), h = hash(sd * 7 + k); puffAt(g, gas, gas === 4 ? 2 + (k & 1) : 1 + f * 3.4, x + ((h & 15) - 8) + dx * f * 26, y - f * 26 + dy * f * 18, (0.35 + a * 0.4) * (1 - f) * Math.min(1, f * 8)); }
    g.globalAlpha = 1;
  },
  6(g, x, y, dx, dy, a, sd, gas) {                  // into a grille: from the sides and down
    const n = CK.still ? 2 : 4;
    for (let k = 0; k < n; k++) { const f = CK.still ? 0.4 : fr(CK.now * (0.45 + a * 0.45) + k / 4 + sd / 131), an = (hash(sd * 5 + k) & 63) / 10, r = 24 * (1 - f); puffAt(g, gas, gas === 4 ? 1 + (k & 1) : 1 + (1 - f) * 2, x + Math.cos(an) * r, y + Math.sin(an) * r * 0.6 - (1 - f) * 8, (0.3 + a * 0.4) * Math.min(1, f * 3) * (f > 0.9 ? 0.4 : 1)); }
    g.globalAlpha = 1;
  },
  7(g, x, y, dx, dy, a, sd) {                       // water welling out of a grille
    g.globalAlpha = 0.45; dot(g, x - 16, y + 10, 32, 6, P.water); dot(g, x - 10, y + 16, 20, 2, P.water); g.globalAlpha = 1;
    for (let k = 0; k < 5; k++) { const f = CK.still ? 0.5 : fr(CK.now * 0.9 + k / 5), h = hash(sd + k * 3); dot(g, x + ((h & 7) - 3.5) * 4 * f, y + f * 14, 2, f < 0.4 ? 4 : 2, k & 1 ? P.frost : P.shallow); }
  },
};
/** Draw everything noted this frame, and forget it. */
export function drawFlowFx(g) {
  sprites = 0;
  for (let k = 0, o = 0; k < fxn; k++, o += FXN) DRAW[FX[o] | 0](g, FX[o + 1], FX[o + 2], FX[o + 3], FX[o + 4], FX[o + 5], FX[o + 6] | 0, FX[o + 7] | 0);
  fxn = 0;
  return sprites;
}

// ---- what the sim answers --------------------------------------------------------------------------------------------
// js/game/world/pipes.js and gas.js, each read guarded: a function that is not there says nothing, and nothing is drawn.
let G = GAS3, PI = PIPES;
/** Tests: other modules in their place; with no arguments the real ones again. */
export function bindFlow3(gas = GAS3, pipes = PIPES) { G = gas; PI = pipes; NC.clear(); WC.clear(); PV.s = null; AV.s = null; }
const ask = (M, fn, ...a) => { if (!M || typeof M[fn] !== 'function') return null; try { return M[fn](...a); } catch (_) { return null; } };

const NC = new Map();   // voxel -> { r, at }: a network's answer, re-read twice a second and at most CK.left a frame
function net(s, i) {
  let e = NC.get(i);
  if (e && (CK.t >= e.at && CK.t - e.at < 0.5 || CK.left <= 0)) return e.r;
  CK.left--;
  if (!e) { if (NC.size > 1500) NC.clear(); NC.set(i, (e = { r: null, at: 0 })); }
  e.r = ask(PI, 'netAt', s, i); e.at = CK.t + (i & 7) * 0.02;
  return e.r;
}
const vox = (b) => (b.z | 0) * PLANE + b.y * GW + b.x;

// ---- the pipes of a level --------------------------------------------------------------------------------------------
const PV = { s: null, z: -1, at: -9, list: [], by: new Map(), plan: new Map(), st: new Map() };
/** Read the level's pipes again twice a second (at once after a level change). */
function pipesOf(s, z) {
  if (PV.s === s && PV.z === z && CK.t >= PV.at && CK.t - PV.at < 0.5) return PV.list;
  const same = PV.s === s && PV.z === z;
  PV.s = s; PV.z = z; PV.at = CK.t;
  const raw = ask(PI, 'pipePieces', s, z) || [], old = PV.st;
  PV.list.length = 0; PV.by.clear(); PV.plan.clear(); PV.st = new Map();
  AT.clear();
  for (const q of raw) AT.add(q.y * GW + q.x);
  for (const q of raw) {
    const r = readPiece(s, q, z);
    if (q.plan) { PV.plan.set(r.y * GW + r.x, pipeCode(r.mask, r.mach)); continue; }
    PV.list.push(r); PV.by.set(r.y * GW + r.x, r); PV.st.set(r.i, r.st);
    if (same && CK.run && r.st === 2 && old.has(r.i) && old.get(r.i) !== 2) cue('pipeburst', (r.x + 0.5) * T);
  }
  for (const r of PV.list) if (r.st === 2 || r.valve) rejoin(r);
  for (const r of PV.list) r.code = pipeCode(r.mask, r.mach, r.st, r.up, r.dn, r.lag);
  for (const r of PV.list) {   // plain straight stretches are drawn by their first piece
    if (r.hid || !plain(r)) continue;
    const at = r.y * GW + r.x, d = r.code === 10 ? 1 : GW;
    for (let o; r.len < RUN_MAX && (o = PV.by.get(at + d * r.len)) && !o.hid && o.code === r.code && o.mat === r.mat && plain(o); r.len++) o.hid = true;
  }
  return PV.list;
}
/** The piece drawn at (x, y) of the level last drawn (tests). */
export const pieceAt = (x, y) => PV.by.get(y * GW + x) || null;
const OPP = [[N, S, 0, -1], [E, WW, 1, 0], [S, N, 0, 1], [WW, E, -1, 0]];   // side, the side across, dx, dy (the width of the map is live: never kept)
const stepOf = (o) => o[3] * GW + o[2];
/**
 * A torn piece, and the piece under a shut valve, are in no network, so the sim says that they join nothing. On the ground the
 * run still goes through them: join them to the pieces beside them again, straight through where there is one on both sides.
 */
function rejoin(r) {
  if (r.mask) return;
  const at = r.y * GW + r.x, by = OPP.map((o) => PV.by.get(at + stepOf(o)) || null), ns = by[0] && by[2], ew = by[1] && by[3];
  for (let k = 0; k < 4; k++) {
    const o = by[k];
    if (!o || (r.valve && (ns || ew) && !(ns ? k % 2 === 0 : k % 2 === 1))) continue;
    r.mask |= OPP[k][0]; r.mach &= ~OPP[k][0]; o.mask |= OPP[k][1]; o.mach &= ~OPP[k][1];
  }
}
const RUN_MAX = 8, plain = (r) => (r.code === 10 || r.code === 5) && !r.wall && !r.inset;
const AT = new Set();   // the tiles with a piece, laid or planned, while they are read
/** One piece as this file draws it. An arm that meets no other piece ends in a plate on a machine. */
function readPiece(s, q, z) {
  const i = q.i !== undefined ? q.i : z * PLANE + q.y * GW + q.x, at = q.y * GW + q.x, mask = q.m & 15;
  let mach = 0;
  for (const o of OPP) if (mask & o[0] && !AT.has(at + stepOf(o))) mach |= o[0];
  const p = q.st === undefined ? ask(PI, 'pipeAt', s, i) || q : q, st = q.plan ? 0 : p.br || p.st === 'broken' ? 2 : p.ice || p.st === 'frozen' ? 1 : p.leak || p.st === 'leak' ? 3 : 0;
  const id = s.rt.occ ? s.rt.occ[i] : -1, b = id >= 0 ? s.bld[id] : null, wall = !!b && b.st !== 'bp' && WALLS.test(b.def), rock = s.L.terrain[i] === TER.ROCK;
  return { i, x: q.x, y: q.y, mat: p.mat || q.mat || 'copper', mask: mask & ~mach, mach, st, up: !!q.up, dn: !!q.dn, lag: !!p.lag, wall, valve: !!b && b.def === 'valve', inset: rock || (!wall && !!s.L.floor[i]), rock,
    holds: q.holds || null, code: 0, len: 1, hid: false };
}
const WALLS = /wall|palisade|embrasure|window/;

/** The pipes of the view level, under everything that stands on the ground. Also the start of the frame for the emitters. */
export function drawPipes3(g, s, view, ctx) {
  fxn = 0;
  if (!flow3On() || !s || !s.L) return 0;
  flowClock(ctx, s);
  const z = ctx.lvl > 0 ? ctx.lvl : 0, list = pipesOf(s, z);
  let n = 0;
  for (let k = 0; k < list.length; k++) {
    const r = list[k], x = r.x * T, y = r.y * T;
    if (r.hid || x > view.x1 + T || y > view.y1 + T || x + (r.code === 10 ? r.len - 1 : 0) * T < view.x0 - T || y + (r.code === 5 ? r.len - 1 : 0) * T < view.y0 - T) continue;
    n += r.len;
    if (r.wall) continue;   // the wall draws it (its own entry, below), so it lies over the wall and under who stands before it
    const all = r.mask | r.mach;
    if (r.inset && r.st !== 2) { const sp = buriedSprite(r.mat, all, 0, false, r.st === 1); g.drawImage(sp.c, x, y, sp.w, sp.h); }
    else { const sp = runSprite(r.mat, r.code, r.len); g.drawImage(sp.c, x, y - sp.ay, sp.w, sp.h); }
    if (r.st >= 2) leakOf(s, r);
  }
  return n;
}
/** A leak or a burst: how hard it runs follows the network's real pressure, and an empty one only drips or is still. */
function leakOf(s, r) {
  const q = net(s, r.i), x = (r.x + 0.5) * T, y = (r.y + 0.5) * T, holds = (q && q.holds) || r.holds, all = r.mask | r.mach;
  if (!holds || (q && !(q.amount > 0))) return;
  const a = q && q.limit > 0 ? Math.max(0.1, Math.min(1, q.pressure / q.limit)) : 0.4, ns = !!(all & (N | S)) && !(all & (E | WW)), side = r.i & 1 ? 1 : -1;
  if (r.st === 2) {
    if (holds === 'water') emit(K.spray, x, y, ns ? side : side * 0.3, ns ? -0.1 : 0.9, a, r.i);
    else emit(K.jet, x, y, ns ? side : side * 0.4, ns ? -0.2 : -0.9, a, r.i);
    if (CK.run) heard(holds === 'water' ? 0.35 : 1, x);
  } else if (holds === 'water') { emit(K.drip, x + (ns ? 7 : 0), y + 7, 0, 0, a, r.i); dripSound(x, a); }
  else { emit(K.wisp, x + (ns ? 6 : 0), y - 2, side * 0.6, 0, a, r.i); if (CK.run) heard(0.25, x); }
}
let dripAt = -9, blowAt = -9;
function dripSound(x, a) { if (!CK.run || (CK.now - dripAt < 1.6 - a * 0.7 && CK.now >= dripAt)) return; dripAt = CK.now; cue('drip', x); }

// ---- the machines ----------------------------------------------------------------------------------------------------
const modeOf = (s, b) => { try { return mechState(s, b.id) | 0; } catch (_) { return 0; } };
/** What a part shows, from saved state and its network's answer q. Pure: { v, kind, p (needle 0-8), run (0-1), st, hot }. */
export function flowState(s, b, q, look = flowLook(b.def)) {
  const out = { v: 0, kind: (q && q.holds) || '', p: 0, run: 0, st: 0 }, amount = q ? q.amount : 0;
  if (q) out.p = needle(q.pressure, q.limit);
  if (b.st !== 'done') return out;
  if (look === 'tank') out.v = q && q.capacity > 0 && amount > 0 ? Math.max(1, Math.min(8, Math.round((amount * 8) / q.capacity))) : 0;
  else if (look === 'valve') { const v = ask(PI, 'valveState', s, b); out.v = v ? (v.over ? (v.blow ? 3 : 2) : v.shut ? 1 : 0) : modeOf(s, b) === 2 ? 1 : 0; }
  else if (look === 'radiator') out.v = q && q.holds === 'steam' && amount > 0 && modeOf(s, b) !== 2 && ask(PI, 'radiatorOn', s, b) !== false ? 1 + (out.p >= 2 ? 1 : 0) + (out.p >= 5 ? 1 : 0) : 0;
  else if (look === 'grille') { const v = ask(PI, 'grilleState', s, b); out.v = modeOf(s, b) === 2 ? 3 : v && v.way === 'out' ? 1 : v && v.way === 'in' ? 2 : 0; }
  return out;
}
/** Which way the pipe runs through the part on tile (x, y): north-south, or not. */
const runsNS = (s, i) => { const r = PV.by.get(i % PLANE), m = r ? r.mask | r.mach : 0; if (m) return !!(m & (N | S)) && !(m & (E | WW)); const at = (d) => !!ask(PI, 'pipeAt', s, i + d); return (at(-GW) || at(GW)) && !(at(-1) || at(1)); };
const VS = new Map();     // building id -> { b, v, at }: the last state seen, for the turn of a valve and the relief whistle
function seenValve(b, v, x) {
  const e = VS.get(b.id), fresh = !e || e.b !== b || CK.t - e.at > 1.5 || CK.t < e.at;
  if (!fresh && v !== e.v && CK.run) { if (v === 3) { cue('reliefwhistle', x); blowAt = CK.now; } else if (e.v !== 3) cue('valveturn', x); }
  if (e && e.b === b) { e.v = v; e.at = CK.t; } else { if (VS.size > 500) VS.clear(); VS.set(b.id, { b, v, at: CK.t }); }
}
function put(g, b, sp) {
  const x = b.x * T - sp.ax, y = b.y * T - sp.ay;
  g.drawImage(sp.c, x, y, sp.w, sp.h);
  if (b.hitT > 0) { const f = sp.flash || SP.flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, b.hitT / 0.14) * 0.7; g.drawImage(f.c, x, y, sp.w, sp.h); g.globalAlpha = 1; }
}
/** A dial at world (x, y); its rim blinks red from the start of the red part (and stays lit under Reduce motion). */
function dial(g, x, y, p) { const sp = gaugeSprite(p, p >= 6 && (CK.still || loopN(3) & 1) ? 1 : 0); g.drawImage(sp.c, x - sp.ax, y - sp.ay, sp.w, sp.h); }
const PO3 = { v: 0, n: 0, ns: false, mat: null, kind: '', st: 0 };
/** The gas a network holds as a puff kind: steam 0, smoke 1, foul 2, firedamp 3, anything else plain air 4. */
export const gasKind = (h) => (h === 'steam' ? 0 : h === 'smoke' ? 1 : h === 'foul' ? 2 : h === 'firedamp' ? 3 : 4);

function drawPart(g, s, b, look, w, h) {
  const i = vox(b), q = net(s, i), f = flowState(s, b, q, look), x = (b.x + w / 2) * T, o = PO3;
  o.v = f.v; o.n = 0; o.ns = false; o.mat = b.mat; o.kind = f.kind; o.st = 0;
  if (look === 'valve') { o.ns = runsNS(s, i); seenValve(b, f.v, x); }
  else if (look === 'tank') o.n = f.v ? loopN(2, b.id) : 0;
  else if (look === 'radiator') o.n = f.v ? loopN(4, b.id) : 0;
  else if (look === 'grille') o.n = f.v === 1 ? loopN(4, b.id) : 0;
  else if (look === 'engine') { const sp = engineSpeed(s, b, q); f.run = sp; o.n = engineFrame(sp, b.id); }
  put(g, b, partSprite(look, w, h, o));
  if (look === 'engine') {
    dial(g, b.x * T + 25, b.y * T + 5, f.p);   // on the steam chest, between the stack and the wheel
    if (f.run > 0) {   // a puff from the exhaust once a turn, and the chug
      if (CK.run) { FV.chug += f.run; FV.cx += f.run * x; if (f.run > FV.top) FV.top = f.run; }
      emit(K.wisp, b.x * T + 6, b.y * T - 18, 0.4, 0, f.run * 0.6, b.id);
    }
  } else if (look === 'tank') { if (f.kind && f.kind !== 'water') dial(g, x, b.y * T - (w > 1 ? 26 : 16), f.p); }
  else if (look === 'valve' && f.v === 3) {
    emit(K.jet, (b.x + 1) * T, b.y * T - 2, 0.8, -0.6, 0.5, b.id); if (CK.run) { heard(0.8, x); if (CK.now - blowAt > 2.6 || CK.now < blowAt) { blowAt = CK.now; cue('reliefwhistle', x); } }
  } else if (look === 'grille') {
    if (f.v === 1) { if (f.kind === 'water') emit(K.trickle, x, b.y * T + 12, 0, 0, 0.5, b.id); else { emit(K.out, x, b.y * T + 14, 0, 0, 0.6, b.id, gasKind(f.kind)); if (CK.run) heard(0.2, x); } }
    else if (f.v === 2) emit(K.draw, x, b.y * T + 14, 0, 0, 0.6, b.id, gasKind(f.kind));
  }
}
/** How fast an engine turns, 0-1: nothing while it makes no power, then by the real pressure behind it. */
export function engineSpeed(s, b, q) {
  if (b.st !== 'done' || modeOf(s, b) === 2 || !q || q.holds !== 'steam' || !(q.amount > 0) || !(q.limit > 0)) return 0;
  const e = ask(PI, 'engineState', s, b);
  return (e ? e.pct > 0 : shareOf(s, b) > 0) ? Math.max(1 / STEPS, Math.min(1, q.pressure / q.limit)) : 0;
}

/** Wrap the kit's entries: the new parts draw their state, a wall shows the pipe let into it, the boiler its true gauge. */
export function installPipes3(registerArt, entryFor, getState, artMeta, kit) {
  const out = [], mine = new Map();
  for (const d of CONTENT.all('structure')) {
    const look = flowLook(d.id), wall = hasFlag(d, 'wall'), boiler = d.id === 'boiler';
    if (!look && !wall && !boiler) continue;
    const m = d.art && artMeta(d.art), key = m && m.kind === 'struct' ? d.art : `struct.${d.id}`, own = artMeta(key);
    if (!own || own.kind !== 'struct') continue;
    const base = boiler ? entryOf(d.id, entryFor(d.id, key, getState), getState, kit) : entryFor(d.id, key, getState), size = d.size || [1, 1];
    const draw = (g, b, ctx, st) => {
      const s = (getState && getState()) || st || ctx.state;
      if (look === 'pipe' && flow3On() && s && s.bld) { planPipe(g, s, b, ctx); return; }
      if (b.st !== 'done' || !s || !s.bld || !flow3On()) { base.draw(g, b, ctx, st); return; }
      flowClock(ctx, s);
      const odd = (b.rot | 0) & 1, w = odd ? size[1] : size[0], h = odd ? size[0] : size[1];
      if (wall) { base.draw(g, b, ctx, st); const r = PV.z === (b.z | 0) ? PV.by.get(b.y * GW + b.x) : null; if (r && r.wall) wallPipe(g, s, r); return; }
      if (boiler) { base.draw(g, b, ctx, st); const q = net(s, vox(b)); dial(g, b.x * T + w * T - 16, b.y * T, q && q.limit > 0 ? needle(q.pressure, q.limit) : boilerNeedle(b)); return; }
      drawPart(g, s, b, look, w, h);
    };
    const e = { ...base, draw(g, b, ctx, st) { const o = b.def !== d.id && mine.get(b.def); if (o) o.draw(g, b, ctx, st); else draw(g, b, ctx, st); } };
    mine.set(d.id, e);
    registerArt(m && m.kind === 'struct' ? d.art : d.id, e);
    out.push(d.id);
  }
  return out;
}
/** A pipe (or its wrapping) not yet laid, joined as it will be; while it is worked on it fills in from below. */
function planPipe(g, s, b, ctx) {
  flowClock(ctx, s);
  const k = b.y * GW + b.x, here = PV.s === s && PV.z === (b.z | 0), r = here ? PV.by.get(k) : null, plan = here ? PV.plan.get(k) : undefined, code = b.def === 'pipelag' && r ? r.code | 4096 : plan ?? (r ? r.code : pipeCode(10)), sp = pipeSprite(b.def === 'pipelag' && r ? r.mat : b.mat || 'copper', code), x = b.x * T - sp.ax, y = b.y * T - sp.ay;
  if (b.st !== 'frame') { g.drawImage(sp.c, x, y, sp.w, sp.h); return; }
  const h = sp.c.height, n = Math.max(1, Math.min(h, Math.round((h * (b.work || 0)) / ((structDef(b.def) || {}).work || 12))));
  g.globalAlpha = 0.45; g.drawImage(sp.c, x, y, sp.w, sp.h); g.globalAlpha = 1;
  g.drawImage(sp.c, 0, h - n, sp.c.width, n, x, y + (h - n) * (sp.h / h), sp.w, n * (sp.h / h));
}
/** A boiler on no pipe: its own hours without a stoker, 12 to the burst (power.js BOILER), or a low steady needle while it is lit. */
const boilerNeedle = (b) => { const t = b.steam; return t ? Math.max(t.lit ? 2 : 0, Math.min(8, Math.round(((t.p | 0) * 7) / 12))) : 0; };
function wallPipe(g, s, r) {
  const below = PV.by.get((r.y + 1) * GW + r.x), face = !!((r.mask | r.mach) & S) && !(below && (below.wall || below.rock));
  const sp = buriedSprite(r.mat, r.mask | r.mach, 8, face, r.st === 1);
  g.drawImage(sp.c, r.x * T, r.y * T - sp.ay, sp.w, sp.h);
}

// ---- the air ---------------------------------------------------------------------------------------------------------
// Bad air shows as a thin tint over the floor and a few soft shapes that drift the way the sim says the air moves. The tint
// never goes above TINT_MAX, so people, things and marks always read through it.
export const TINT_MAX = 0.3;
const TINT = [P.frost, P.slate2, P.moss2, P.violet, P.stone1], TSTEP = 12;
const TCOL = TINT.map((c) => Array.from({ length: TSTEP + 1 }, (_, k) => rgba(c, ((k / TSTEP) * TINT_MAX).toFixed(3))));
/** Per air level: the least and the most of the tint, 0-1. */
const LEVEL = Object.freeze({ fresh: [0, 0], stale: [0.18, 0.3], damp: [0.12, 0.2], thin: [0, 0.1], smoky: [0.42, 0.7], choking: [0.75, 1], explosive: [0.45, 0.8], scalding: [0.7, 1] });
/** The kind (gasKind) and the strength 0-1 of the air a = gasAt(s, i). Pure. */
export function airLook(a) {
  if (!a) return { k: 4, a: 0 };
  const st = a.steam | 0, sm = a.smoke | 0, fo = a.foul | 0, fd = a.firedamp | 0, lv = LEVEL[a.level] || LEVEL.fresh;
  const k = a.level === 'scalding' ? 0 : a.level === 'explosive' ? 3 : a.level === 'smoky' ? 1 : a.level === 'choking' ? (fo > sm ? 2 : 1) : a.level === 'stale' ? 2 : st >= sm && st >= fo && st > 0 ? 0 : sm >= fo && sm > 0 ? 1 : fd > fo ? 3 : 2;
  const amount = k === 0 ? st : k === 1 ? sm : k === 2 ? fo : fd, all = Math.max(1, (a.air | 0) + st + sm + fo + fd), part = Math.min(1, (amount * 2.5) / all);
  return { k, a: a.level === 'fresh' || !lv[1] ? (part > 0.06 && k < 2 ? Math.min(0.3, part) : 0) : lv[0] + (lv[1] - lv[0]) * part };
}
const CELL = 16, MARG = 2;
const AV = { s: null, z: -1, at: -9, x0: 0, y0: 0, x1: -1, y1: -1, runs: [], areas: [], key: null, w: 0 };
const NODE = new Map();   // area key (a room id, or -1 - cell) -> its look and drift, for one reading
/** The area of tile (x, y), numbered as gas.js numbers its nodes: a room by its first voxel, a covered cell -1 - cluster; 0: rock, a wall, a door or the open sky. */
function areaKey(s, z, x, y) {
  const i = z * PLANE + y * GW + x, rt = s.rt, id = rt.room ? rt.room[i] | 0 : 0;
  if (id > 0) return rt.rooms && rt.rooms[id] ? rt.rooms[id].first : id;
  if (TER_OPAQUE[s.L.terrain[i]] || (rt.skyZ && z >= rt.skyZ[i % PLANE]) || tall(s, i)) return 0;
  return -1 - clusterOf(i);
}
function readArea(s, z, x, y, key) {
  let e = NODE.get(key);
  if (e) return e;
  const a = ask(G, 'gasAt', s, z * PLANE + y * GW + x), l = airLook(a);
  e = { key, id: a ? a.node : null, k: l.k, a: l.a, ways: null, n: 0, runs: [] };
  NODE.set(key, e);
  return e;
}
/** The ways the air of a node moves by: [{ x, y (tiles), here (on level z), rate (+ out, - in), up }], the greatest first. Read only. */
export function waysOf(s, id, z = 0) {
  const n = ask(G, 'gasNode', s, id), out = [];
  if (n && Array.isArray(n.openings)) for (const o of n.openings) {
    if (!o || !o.rate || !(o.at >= 0)) continue;
    const d = o.dir || [0, 0];
    out.push({ x: o.at % GW, y: ((o.at % PLANE) / GW) | 0, here: ((o.at / PLANE) | 0) === z, rate: o.rate, up: UPWARD.has(o.by) ? (o.by === 'stairs' || o.by === 'shaft') && d[1] > 0 ? -1 : 1 : 0 });
    if (out.length > 7) break;
  }
  return out;
}
const UPWARD = new Set(['sky', 'vent', 'chimney', 'stairs', 'shaft']);
const DR = { dx: 0, dy: 0, sp: 0 };
/**
 * Where the air at tile position (x, y) goes: toward each way out and from each way in, by their rates; over a shaft or a
 * chimney it rises. { dx, dy } a unit way, sp 0-1 (one object, reused). With no way at all it only hangs and stirs. Pure.
 */
export function driftAt(ways, x, y) {
  let dx = 0, dy = 0, w = 0;
  if (ways) for (const o of ways) {
    const ex = o.x + 0.5 - x, ey = o.y + 0.5 - y, d = Math.hypot(ex, ey), r = o.rate;
    w += Math.abs(r);
    if (o.up && (d < 0.8 || !o.here)) { if (r > 0) dy -= r * o.up; continue; }
    if (d > 0.01) { dx += (ex / d) * r; dy += (ey / d) * r; }
  }
  const d = Math.hypot(dx, dy);
  if (!w || d < 0.01) { DR.dx = 0; DR.dy = -1; DR.sp = 0.08; } else { DR.dx = dx / d; DR.dy = dy / d; DR.sp = Math.min(1, 0.25 + (d / w) * Math.min(1, w / 150) * 0.75); }
  return DR;
}
const WC = new Map();   // node id -> { at, l }: its ways, read again every 2 s, one node a frame (a reading walks the whole room)
let wayAt = -9;
function waysNow(s, id, z) {
  if (id === null) return null;
  let e = WC.get(id);
  if (e && (CK.t >= e.at && CK.t - e.at < 2)) return e.l;
  if (wayAt === CK.t) return e ? e.l : null;
  wayAt = CK.t;
  if (!e) { if (WC.size > 200) WC.clear(); WC.set(id, (e = { at: 0, l: null })); }
  e.l = waysOf(s, id, z); e.at = CK.t;
  return e.l;
}

/** Read the air of the tiles in view (twice a second, or when the view leaves the part last read). */
function readAir(s, view, z) {
  const x0 = Math.max(0, Math.floor(view.x0 / T)), x1 = Math.min(GW - 1, Math.floor(view.x1 / T)), y0 = Math.max(0, Math.floor(view.y0 / T)), y1 = Math.min(GH - 1, Math.floor(view.y1 / T));
  if (AV.s === s && AV.z === z && CK.t >= AV.at && CK.t - AV.at < 0.5 && x0 >= AV.x0 && x1 <= AV.x1 && y0 >= AV.y0 && y1 <= AV.y1) return;
  AV.s = s; AV.z = z; AV.at = CK.t;
  AV.x0 = Math.max(0, x0 - MARG); AV.x1 = Math.min(GW - 1, x1 + MARG); AV.y0 = Math.max(0, y0 - MARG); AV.y1 = Math.min(GH - 1, y1 + MARG);
  NODE.clear(); AV.runs.length = 0; AV.areas.length = 0;
  const L = s.L, b0 = z * PLANE, fog = L.fog, w = AV.x1 - AV.x0 + 1, h = AV.y1 - AV.y0 + 1;
  if (KEYS.length < w * h) KEYS = new Int32Array(w * h * 2);
  for (let y = AV.y0, q = 0; y <= AV.y1; y++) for (let x = AV.x0; x <= AV.x1; x++, q++) {
    const i = b0 + y * GW + x, key = fog && !((fog[i >> 3] >> (i & 7)) & 1) ? 0 : areaKey(s, z, x, y);
    KEYS[q] = key;
    if (key) readArea(s, z, x, y, key);
  }
  for (let y = AV.y0, q = 0; y <= AV.y1; y++) {
    let run = null;
    for (let x = AV.x0; x <= AV.x1; x++, q++) {
      const key = KEYS[q], e = key ? NODE.get(key) : null, lv = !e ? 0 : key > 0 ? Math.round(e.a * TSTEP) : cellLevel(x, y, e);
      if (!lv) { run = null; continue; }
      const low = y + 1 < GH && tall(s, b0 + (y + 1) * GW + x) ? T - 16 : T;   // the cap of a wall to the south stands over the foot of this tile
      if (run && run[3] === lv && run[4] === e && run[5] === low) run[2]++;
      else { AV.runs.push((run = [x, y, 1, lv, e, low])); if (!e.n) AV.areas.push(e); e.runs.push(run); }
      e.n++;
    }
  }
}
let KEYS = new Int32Array(2048);
const TALL = new Map();
/** A finished wall or door on voxel i. */
function tall(s, i) {
  const id = s.rt.occ ? s.rt.occ[i] : -1, b = id >= 0 ? s.bld[id] : null;
  if (!b || b.st !== 'done') return false;
  let v = TALL.get(b.def); if (v === undefined) TALL.set(b.def, (v = WALLS.test(b.def) || /door$|gate$/.test(b.def) || hasFlag(structDef(b.def), 'wall')));
  return v;
}
/** The tint of an open cell, eased into its neighbours so that no square shows. */
function cellLevel(x, y, e) {
  const fx = (x % CELL) + 0.5 - CELL / 2, fy = (y % CELL) + 0.5 - CELL / 2, sx = fx < 0 ? -1 : 1, sy = fy < 0 ? -1 : 1, wx = Math.abs(fx) / CELL, wy = Math.abs(fy) / CELL;
  const cx = (x / CELL) | 0, cy = (y / CELL) | 0, at = (qx, qy) => { if (qx < 0 || qy < 0 || qx >= CW || qy >= CH) return -1; const q = NODE.get(e.key - (qx - cx) - (qy - cy) * CW); return q ? (q.k === e.k ? q.a : 0) : -1; };
  let a = 0, w = 0;
  for (const [qx, qy, k] of [[cx, cy, (1 - wx) * (1 - wy)], [cx + sx, cy, wx * (1 - wy)], [cx, cy + sy, (1 - wx) * wy], [cx + sx, cy + sy, wx * wy]]) { const v = qx === cx && qy === cy ? e.a : at(qx, qy); if (v < 0) continue; a += v * k; w += k; }
  return w > 0 ? Math.round((a / w) * TSTEP) : 0;
}
/** The tint and the drift of the air in view, over the ground and what stands on it, under the darkness. True when it drew for FLOW3. */
export function drawAir3(g, s, view, ctx) {
  if (!flow3On()) return false;
  if (!G || !s || !s.rt) return true;
  flowClock(ctx, s);
  const z = ctx.lvl > 0 ? ctx.lvl : 0;
  readAir(s, view, z);
  if (!AV.runs.length) return true;
  let fs = null;
  for (let k = 0; k < AV.runs.length; k++) {
    const r = AV.runs[k], c = TCOL[r[4].k][r[3]];
    if (r[0] * T > view.x1 || (r[0] + r[2]) * T < view.x0 || r[1] * T > view.y1 || (r[1] + 1) * T < view.y0) continue;
    if (c !== fs) { g.fillStyle = c; fs = c; }
    g.fillRect(r[0] * T, r[1] * T, r[2] * T, r[5]);
  }
  if (ctx.lowDetail) return true;
  // the drifting shapes: a few in each area, each on its own way to an opening, never through a wall
  let left = 56;
  for (let q = 0; q < AV.areas.length && left > 0; q++) {
    const e = AV.areas[q], n = Math.min(left, 18, Math.max(2, Math.round(e.n * (0.05 + e.a * 0.16)))), runs = e.runs, ways = waysNow(s, e.id, z);
    left -= n;
    for (let k = 0; k < n; k++) {
      const f0 = CK.now / 4.5 + k / n + (hash(e.key * 31 + k) & 255) / 255, cyc = Math.floor(f0), f = CK.still ? 0.5 : f0 - cyc, h = hash(e.key * 97 + k * 13 + (CK.still ? 0 : cyc) * 7);
      const r = runs[h % runs.length], x0 = r[0] + (((h >>> 8) & 255) / 255) * r[2], y0 = r[1] + ((h >>> 16) & 255) / 255, d = driftAt(ways, x0, y0);
      const go = (14 + d.sp * 92) * f, rise = e.k === 3 ? 14 * f : e.k === 0 ? 10 * f : 0;
      const x = x0 * T + d.dx * go + Math.sin(f * 6 + k) * 4, y = y0 * T + d.dy * go - rise;
      const tx = Math.floor(x / T), ty = Math.floor((y + 14) / T);   // 14: a puff near a wall to the south would lie over its cap
      if (tx < 0 || ty < 0 || tx >= GW || ty >= GH) continue;
      const at = areaKey(s, z, tx, ty); if (at !== e.key && (at >= 0 || e.key >= 0)) continue;
      puffAt(g, e.k, e.k === 2 ? 3 + (h & 1) : e.k === 3 ? 1 + (h & 1) : 2 + f * 3, x, y, (0.2 + e.a * 0.34) * Math.sin(Math.PI * f));
    }
  }
  g.globalAlpha = 1;
  return true;
}

/** The push of the air at world (x, y) on a puff of dust or smoke (particles.js), or null. Kept for the areas in view only. */
export function airPush(x, y) {
  const s = AV.s;
  if (!s || !flow3On() || CK.t - AV.at > 1) return null;
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < AV.x0 || ty < AV.y0 || tx > AV.x1 || ty > AV.y1) return null;
  const e = NODE.get(areaKey(s, AV.z, tx, ty)), w = e && e.id !== null ? WC.get(e.id) : null;
  if (!e || !e.id) return null;
  if (!w) { waysNow(s, e.id, AV.z); return null; }
  return w.l && w.l.length ? driftAt(w.l, x / T, y / T) : null;
}
setAirPush(airPush);
