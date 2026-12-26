// v0.8 LIT: the wall-mounted lights' art (js/data/lights2.js; flag LIGHTS2). Owner LIT.
// Each is drawn on its wall voxel, on the face it hangs on (b.rot: 0 north, 1 east, 2 south, 3 west; the lit side): a
// small bracket against the wall edge with its flame or glow leaning out over the open tile. The flame flickers by
// ctx.time (a per-light phase from its position); with Reduce motion it holds still. Registered with the renderer's
// art lookup (render/index.js registerArt) under each row's art key, so entities.js draws it like any structure.
// Pure Canvas 2D rectangles (pixel art), no sprites to load.

import { registerArt } from '../render/index.js';
import { lampOut } from './machines2.js';   // v0.10.1 MART

const T = 32;
const PX = 2;   // world units per art pixel (pixel.js NPX: every kit sprite's pixel)
/** Palette: iron, wood, stone, glass, the flame and the crystal's glow. */
const C = Object.freeze({
  iron: '#3a3630', ironHi: '#6b645a', wood: '#6e4a2a', woodHi: '#93653a', stone: '#8a8478', stoneHi: '#b3ad9f', stoneLo: '#5e594f',
  glass: 'rgba(214,236,240,0.55)', frame: '#2c2a27',
  f0: '#fff3c4', f1: '#ffc94a', f2: '#f07a1c', f3: '#b23a12',
  c0: '#e8fbff', c1: '#8fe3ff', c2: '#3aa8e8', c3: '#1d5d9c',
});
/** The lights' looks by art key. */
const LOOK = Object.freeze({
  'lit2.wall_torch': { base: 'wood', flame: 'fire', size: 1 },
  'lit2.wall_sconce': { base: 'stone', flame: 'fire', size: 1 },
  'lit2.wall_lantern': { base: 'iron', flame: 'lantern', size: 1 },
  'lit2.crystal_sconce': { base: 'stone', flame: 'crystal', size: 1 },
});

const phaseOf = (b) => (((b.x * 73856093) ^ (b.y * 19349663) ^ ((b.z | 0) * 83492791)) >>> 0) % 997 / 997;
/** The flicker step 0-3 at time t (seconds) for light b; 0 with Reduce motion. */
export function flickerStep(b, t, still) {
  if (still) return 0;
  const p = phaseOf(b) * 6.283;
  const v = Math.sin(t * 9.1 + p) + Math.sin(t * 14.3 + p * 2.1) * 0.6;
  return v > 0.9 ? 3 : v > 0.1 ? 2 : v > -0.7 ? 1 : 0;
}

function rect(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(x, y, w, h); }

/**
 * Draw in local space, in art pixels (the caller scales by PX world units, the kit's own pixel size: pixel.js NPX):
 * the bracket against the wall edge at y = 0 (the face), the flame rising in -y over the open tile. v0.8.7: drawn
 * on the kit's 2-unit grid (it was drawn in 1-unit pixels, half the size of every other sprite's pixels).
 */
function drawLocal(g, look, step, cold, done) {
  // bracket
  if (look.base === 'wood') { rect(g, C.iron, -2, -1, 4, 1); rect(g, C.wood, -1, -5, 2, 4); rect(g, C.woodHi, -1, -5, 1, 4); rect(g, C.iron, -2, -5, 4, 1); }
  else if (look.base === 'stone') { rect(g, C.stoneLo, -2, -1, 4, 1); rect(g, C.stone, -2, -3, 4, 2); rect(g, C.stoneHi, -2, -3, 4, 1); }
  else { rect(g, C.iron, 0, -1, 1, 1); rect(g, C.iron, 0, -2, 3, 1); }
  if (!done) return;
  const lean = step === 3 ? 1 : step === 0 ? -1 : 0, tall = step >= 2 ? 1 : 0;
  if (look.flame === 'fire') {
    const y0 = look.base === 'wood' ? -5 : -3;
    if (cold) { rect(g, '#3b3530', -1, y0 - 1, 2, 1); return; }
    rect(g, C.f3, -2, y0 - 1, 4, 1);
    rect(g, C.f2, -1 + (lean < 0 ? -1 : 0), y0 - 3 - tall, 3, 2 + tall);
    rect(g, C.f1, -1 + (lean > 0 ? 1 : 0), y0 - 4 - tall, 2, 2);
    rect(g, C.f0, 0 + (lean > 0 ? 1 : lean < 0 ? -1 : 0), y0 - 4 - tall, 1, 1);
  } else if (look.flame === 'lantern') {
    rect(g, C.ironHi, 2, -8, 2, 1);
    rect(g, C.frame, 1, -7, 4, 1); rect(g, C.frame, 1, -3, 4, 1); rect(g, C.frame, 1, -7, 1, 5); rect(g, C.frame, 4, -7, 1, 5);
    rect(g, C.glass, 2, -6, 2, 3);
    if (!cold) { rect(g, C.f1, 2, -5 - (tall ? 1 : 0), 2, 2); rect(g, C.f0, 2 + (lean > 0 ? 1 : 0), -5, 1, 1); }
  } else if (cold) { rect(g, C.c3, -2, -3, 4, 2); rect(g, C.c3, -1, -6, 2, 5); rect(g, C.frame, 0, -7, 1, 5); } else {
    // the crystal: a faceted shard with a slow pulse in its core
    rect(g, C.c3, -2, -3, 4, 2); rect(g, C.c2, -1, -6, 2, 5); rect(g, C.c1, 0, -7, 1, 5);
    rect(g, step >= 2 ? C.c0 : C.c1, 0, -5 + (step === 3 ? -1 : 0), 1, 2);
  }
}

/** The renderer entry for one art key. */
function entry(key) {
  const look = LOOK[key];
  return {
    key, size: 1, w: 1, h: 1, sprite: null,
    draw(g, b, ctx) {
      const f = (b.rot | 0) & 3;
      const cx = b.x * T + T / 2, cy = b.y * T + T / 2;
      // the face edge of the wall voxel, and the angle that turns local -y toward the open side
      const ex = cx + (f === 1 ? T / 2 : f === 3 ? -T / 2 : 0), ey = cy + (f === 2 ? T / 2 : f === 0 ? -T / 2 : 0);
      const step = flickerStep(b, (ctx && ctx.time) || 0, !!(ctx && ctx.reduceMotion));
      g.save();
      g.translate(Math.round(ex), Math.round(ey));
      // south face: the light stands up the wall's front (local -y is up); north: drawn on the far edge, upright too;
      // east and west: a side view leaning out over the floor
      if (f === 3) g.scale(-1, 1);   // west: the arm leans out to -x
      if (f === 2) g.translate(0, -2);
      if (f === 0) g.translate(0, 10);
      if (f === 1 || f === 3) g.translate(0, 6);
      g.scale(PX, PX);
      drawLocal(g, look, step, lampOut((ctx && ctx.state) || null, b), b.st === 'done');   // v0.10.1 MART: out while a lever or sensor holds it
      g.scale(1 / PX, 1 / PX);
      if (b.dcon && ctx && ctx.kit && ctx.kit.markSprite) { const mk = ctx.kit.markSprite('cancel'); g.drawImage(mk.c, -mk.w / 2, -mk.h, mk.w, mk.h); }
      g.restore();
    },
  };
}

/**
 * v0.8.7: a build card's picture of one wall light (size x size css px, drawn into g already scaled to css px): a
 * course of dressed stone with the light hung on its face, lit, with a soft glow behind the flame. Pixel rects only.
 */
export function paintWallLightThumb(g, key, size) {
  const look = LOOK[key];
  if (!look) return false;
  // css px per art px: a whole number of device px (the surface is scaled by the device pixel ratio), so it stays crisp
  const dpr = Math.max(1, (g.getTransform ? g.getTransform().a : 1) || 1);
  const u = Math.max(1, Math.floor((size * 0.78 / 10) * dpr)) / dpr;
  // the wall: three courses of blocks with dark joints, offset each course
  rect(g, '#4a463f', 0, 0, size, size);
  const bh = Math.round(size / 4), bw = bh * 2;
  for (let r = 0; r * bh < size; r++) {
    const y = r * bh, off = (r & 1) ? bw / 2 : 0;
    rect(g, '#2e2b27', 0, y, size, 1);
    for (let x = -off; x < size; x += bw) { rect(g, '#2e2b27', x, y, 1, bh); rect(g, '#5a554c', x + 1, y + 1, bw - 1, 1); }
  }
  // the glow the light throws on the wall
  const cx = Math.round(size / 2 / u) * u, cy = Math.round(size * 0.45);
  const warm = look.flame === 'crystal' ? '143,227,255' : '255,201,74';
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, size * 0.55);
  grd.addColorStop(0, `rgba(${warm},0.45)`); grd.addColorStop(1, `rgba(${warm},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  // the light itself, upright on the face (the south-face pose), its foot low in the box
  g.save();
  g.translate(cx - (look.flame === 'lantern' ? 3 * u : 0), Math.round(size * 0.84 / u) * u);
  g.scale(u, u);
  drawLocal(g, look, 2, false, true);
  g.restore();
  return true;
}

/** Art keys this module draws. */
export const LIGHT2_ART = Object.freeze(Object.keys(LOOK));
/** Register the drawers (idempotent; called at import). */
export function installLights2Art() { for (const k of LIGHT2_ART) registerArt(k, entry(k)); }
installLights2Art();
