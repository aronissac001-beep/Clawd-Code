// v0.8 LIT: the wall-mounted lights' art (js/data/lights2.js; flag LIGHTS2). Owner LIT.
// Each is drawn on its wall voxel, on the face it hangs on (b.rot: 0 north, 1 east, 2 south, 3 west; the lit side): a
// small bracket against the wall edge with its flame or glow leaning out over the open tile. The flame flickers by
// ctx.time (a per-light phase from its position); with Reduce motion it holds still. Registered with the renderer's
// art lookup (render/index.js registerArt) under each row's art key, so entities.js draws it like any structure.
// Pure Canvas 2D rectangles (pixel art), no sprites to load.

import { registerArt } from '../render/index.js';
import { KIN, KPAL } from './kindled.js';
import { lampOut } from './machines2.js';   // v0.10.1 MART

const T = 32;
const PX = 2;   // world units per art pixel (pixel.js NPX: every kit sprite's pixel)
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
  const I = KIN.iron, W = KIN.wood, S = KIN.stone, K = KPAL;
  const lean = step === 3 ? 1 : step === 0 ? -1 : 0, tall = step >= 2 ? 1 : 0;
  if (look.flame === 'lantern') { // an iron arm, a lantern with a pale pane hung from it
    rect(g, K.ink, -1, -9, 7, 3); rect(g, I[2], 0, -8, 5, 1); rect(g, K.ink, 1, -7, 6, 8); rect(g, I[3], 2, -6, 4, 1); rect(g, I[1], 2, -1, 4, 1); rect(g, I[1], 2, -5, 4, 4);
    rect(g, cold || !done ? K.slate1 : K.gold, 3, -5, 2, 4); if (done && !cold) rect(g, K.flame, 3 + (lean > 0 ? 1 : 0), -4 - tall, 1, 2 + tall);
    return;
  }
  if (look.flame === 'crystal') {
    rect(g, K.ink, -3, -4, 6, 5); rect(g, S[2], -2, -3, 4, 3); rect(g, S[3], -2, -3, 4, 1);
    rect(g, K.ink, -2, -9, 4, 6); const c = KIN.blue; rect(g, c[cold ? 0 : 1], -1, -8, 2, 5); if (!cold && done) { rect(g, c[2], -1, -8, 1, 5); rect(g, step >= 2 ? '#ffffff' : c[3], -1, -6 - (step === 3 ? 1 : 0), 1, 2); }
    return;
  }
  // a torch in an iron ring (or a stone cup): the stave, then the flame over it
  const y0 = look.base === 'wood' ? -7 : -4;
  if (look.base === 'wood') { rect(g, K.ink, -2, -7, 4, 9); rect(g, W[1], -1, -6, 2, 7); rect(g, W[3], -1, -6, 1, 7); rect(g, K.ink, -3, -4, 6, 3); rect(g, I[2], -2, -3, 4, 1); rect(g, K.ink, -3, -8, 6, 3); rect(g, I[1], -2, -7, 4, 2); rect(g, I[3], -2, -7, 4, 1); }
  else { rect(g, K.ink, -4, -5, 8, 6); rect(g, S[1], -3, -4, 6, 4); rect(g, S[3], -3, -4, 6, 1); rect(g, S[2], -3, -3, 5, 1); }
  if (!done) return;
  if (cold) { rect(g, K.slate1, -2, y0 - 1, 4, 1); return; }
  const l = lean, t = tall;
  rect(g, K.ember1, -3, y0 - 4, 6, 4); rect(g, K.ember1, -2 + l, y0 - 7 - t, 3, 3 + t); rect(g, K.ember1, l, y0 - 9 - t, 1, 2);
  rect(g, K.orange, -2, y0 - 4, 4, 4); rect(g, K.orange, -1 + l, y0 - 6 - t, 2, 2 + t);
  rect(g, K.gold, -1, y0 - 4, 2, 4); rect(g, K.gold, l < 0 ? -1 : 0, y0 - 5 - t, 1, 2); rect(g, K.flame, -1, y0 - 2, 2, 2);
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
  const u = Math.max(1, Math.floor((size * 0.78 / 15) * dpr)) / dpr;
  // the wall: three courses of blocks with dark joints, offset each course
  rect(g, KIN.stone[1], 0, 0, size, size);
  const bh = Math.round(size / 4), bw = bh * 2;
  for (let r = 0; r * bh < size; r++) {
    const y = r * bh, off = (r & 1) ? bw / 2 : 0;
    rect(g, KIN.stone[0], 0, y, size, 1);
    for (let x = -off; x < size; x += bw) { rect(g, KIN.stone[0], x, y, 1, bh); rect(g, KIN.stone[2], x + 1, y + 1, bw - 1, 1); }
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
