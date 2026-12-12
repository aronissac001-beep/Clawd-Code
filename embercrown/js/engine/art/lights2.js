// v0.8 LIT: the wall-mounted lights' art (js/data/lights2.js; flag LIGHTS2). Owner LIT.
// Each is drawn on its wall voxel, on the face it hangs on (b.rot: 0 north, 1 east, 2 south, 3 west; the lit side): a
// small bracket against the wall edge with its flame or glow leaning out over the open tile. The flame flickers by
// ctx.time (a per-light phase from its position); with Reduce motion it holds still. Registered with the renderer's
// art lookup (render/index.js registerArt) under each row's art key, so entities.js draws it like any structure.
// Pure Canvas 2D rectangles (pixel art), no sprites to load.

import { registerArt } from '../render/index.js';

const T = 32;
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

/** Draw in local space: the bracket against the wall edge at y = 0 (the face), the flame rising in -y over the open tile. */
function drawLocal(g, look, step, cold, done) {
  // bracket
  if (look.base === 'wood') { rect(g, C.iron, -3, -2, 6, 3); rect(g, C.wood, -2, -9, 4, 8); rect(g, C.woodHi, -2, -9, 1, 8); rect(g, C.iron, -3, -8, 6, 2); }
  else if (look.base === 'stone') { rect(g, C.stoneLo, -5, -2, 10, 3); rect(g, C.stone, -4, -6, 8, 5); rect(g, C.stoneHi, -4, -6, 8, 1); }
  else { rect(g, C.iron, -1, -2, 2, 3); rect(g, C.iron, -1, -4, 7, 2); rect(g, C.ironHi, 4, -6, 2, 3); }
  if (!done) return;
  const lean = step === 3 ? 1 : step === 0 ? -1 : 0, tall = step >= 2 ? 1 : 0;
  if (look.flame === 'fire') {
    const y0 = look.base === 'wood' ? -9 : -6;
    if (cold) { rect(g, '#3b3530', -2, y0 - 2, 4, 2); return; }
    rect(g, C.f3, -3, y0 - 3, 6, 3);
    rect(g, C.f2, -2 + lean, y0 - 6 - tall, 4, 4 + tall);
    rect(g, C.f1, -1 + lean, y0 - 8 - tall, 3, 4);
    rect(g, C.f0, 0 + lean, y0 - 9 - tall, 1, 3);
  } else if (look.flame === 'lantern') {
    rect(g, C.frame, 2, -15, 8, 1); rect(g, C.frame, 2, -6, 8, 1); rect(g, C.frame, 2, -15, 1, 10); rect(g, C.frame, 9, -15, 1, 10);
    rect(g, C.glass, 3, -14, 6, 8);
    if (!cold) { rect(g, C.f2, 5, -10 - tall, 2, 3 + tall); rect(g, C.f0, 5 + (lean > 0 ? 1 : 0), -11 - tall, 1, 2); }
    rect(g, C.ironHi, 4, -17, 4, 2);
  } else {
    // the crystal: a faceted shard with a slow pulse in its core
    rect(g, C.c3, -3, -11, 6, 6); rect(g, C.c2, -2, -14, 4, 10); rect(g, C.c1, -1, -16, 2, 11);
    rect(g, step >= 2 ? C.c0 : C.c1, 0, -13 + (step === 3 ? -1 : 0), 1, 4);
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
      drawLocal(g, look, step, false, b.st === 'done');
      if (b.dcon && ctx && ctx.kit && ctx.kit.markSprite) { const mk = ctx.kit.markSprite('cancel'); g.drawImage(mk.c, -mk.w / 2, -mk.h, mk.w, mk.h); }
      g.restore();
    },
  };
}

/** Art keys this module draws. */
export const LIGHT2_ART = Object.freeze(Object.keys(LOOK));
/** Register the drawers (idempotent; called at import). */
export function installLights2Art() { for (const k of LIGHT2_ART) registerArt(k, entry(k)); }
installLights2Art();
