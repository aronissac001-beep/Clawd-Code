// v0.9 ATM: the atmospherics effects of the renderer (owner ATM). Render only: reads saved state, the
// atmosphere director's ctx.atmos (render/atmos.js) and render time; never writes state, never draws the sim RNG.
// WeatherLayer (render/weather.js) calls these:
//   drawHaze(g, s, view, ctx)    in drawFire (before the darkness): the bad air of the viewed level (art/pipes3.js drawAir3);
//                                 steam puffs rising where water met magma in the last few seconds (fluids.js steamEvents;
//                                 at most STEAM_MAX)
//   drawMotes(g, s, view, ctx)   in drawSky: wind motes on the surface drifting with the wind (pollen in Thaw, seeds in
//                                 Highsun, leaves in Ashfall, flakes in Deepcold) so the wind's direction reads at a
//                                 glance; moteBudget caps them (ATMOS2.motes; half under Battery saver; none under
//                                 Reduce motion, underground, in the strategic view or in a calm)
//   fogBoost(s, A, season, m)    the Thaw morning fog bank: every other calm Thaw morning a thicker bank (0.45) until
//                                 09:30, burnt off by 10:00 (weather.js takes the larger of this and its own mist)
import { TILE, W, H, PLANE, TER, ROOF, D, getBit } from '../../game/core/grid.js';
import { steamEvents } from '../../game/world/fluids.js';
import { ATMOS2 as A2 } from '../../data/atmos2.js';
import { seasonOf, TICKS_PER_DAY } from '../../game/core/time.js';
import { drawAir3 } from '../art/pipes3.js';   // v0.10.2 FART (moving air)

const T = TILE;
const STEAM_MAX = 24, STEAM_TICKS = 40;
const hash = (n) => { let x = (n | 0) * 0x45d9f3b; x = ((x >>> 16) ^ x) * 0x45d9f3b; x = (x >>> 16) ^ x; return x >>> 0; };
const MOTE_COL = ['rgba(232,240,200,0.85)', 'rgba(250,246,226,0.9)', 'rgba(214,132,58,0.9)', 'rgba(240,246,255,0.95)'];
const MOTE_TRAIL = ['rgba(232,240,200,0.35)', 'rgba(250,246,226,0.35)', 'rgba(214,132,58,0.35)', 'rgba(240,246,255,0.4)'];
export const st = { steam: 0, motes: 0 };

/** Tile i is open to the sky and somebody has seen it: weather over unseen ground would draw its shape in the dark. */
export const underSky = (L, i) => L.roof[i] === ROOF.OPEN && L.terrain[i] !== TER.ROCK && !(L.fog && !getBit(L.fog, i));

/** How many wind motes a view of view.w x view.h world units shows (see the header). */
export function moteBudget(view, A) {
  if (!A || A.reduce || !A.surface || A.strategic || A.wind < 0.15) return 0;
  const w = view.w !== undefined ? view.w : view.x1 - view.x0, h = view.h !== undefined ? view.h : view.y1 - view.y0;
  let n = Math.min(A2.motes, Math.ceil((w * h) / (T * T * 8)));
  n = Math.round(n * Math.min(1, A.wind * 1.5));
  return A.battery ? n >> 1 : n;
}

/** The Thaw morning fog bank (0 when none); m = the minute of the day. */
export function fogBoost(s, A, season, m) {
  if (season !== 0 || A.wind >= 0.35 || A.rain >= 0.1 || m < 240 || m >= 600) return 0;
  const day = (s.tick / TICKS_PER_DAY) | 0;
  if (hash(day * 13 + 5) & 1) return 0;
  return m < 570 ? 0.45 : (0.45 * (600 - m)) / 30;
}

export function drawHaze(g, s, view, ctx) {
  st.steam = 0;
  // a level view (levelview.js) is made from the hold, so the hold is its prototype (its __src is the list of its slices)
  const real = s.__lvl !== undefined ? Object.getPrototypeOf(s) : s, lvl = s.__lvl !== undefined ? s.__lvl : 0, calm = !!ctx.reduceMotion;
  const tx0 = Math.max(0, Math.floor(view.x0 / T)), tx1 = Math.min(W - 1, Math.floor(view.x1 / T)), ty0 = Math.max(0, Math.floor(view.y0 / T)), ty1 = Math.min(H - 1, Math.floor(view.y1 / T));
  drawAir3(g, real, view, ctx);   // v0.10.2: the air of gas.js, a thin tint and shapes that drift with it
  // steam where water met magma (FLUIDS2 puffs, runtime only)
  let ev = null;
  try { ev = steamEvents(real, (real.tick | 0) - STEAM_TICKS); } catch (_) { ev = null; }
  if (ev && ev.length) {
    for (let k = Math.max(0, ev.length - STEAM_MAX); k < ev.length; k++) {
      const v = ev[k].i;
      if (D > 1 && ((v / PLANE) | 0) !== lvl) continue;
      const p = v % PLANE, x = p % W, y = (p / W) | 0;
      if (x < tx0 || x > tx1 || y < ty0 || y > ty1) continue;
      const age = Math.min(1, ((real.tick | 0) - ev[k].tick) / STEAM_TICKS), hv = hash(v);
      const rise = calm ? 8 : 6 + age * 30, r = 6 + age * 10;
      g.fillStyle = `rgba(236,240,244,${(0.7 * (1 - age)).toFixed(3)})`;
      g.beginPath(); g.arc(x * T + 16 + ((hv & 7) - 3), y * T + 16 - rise, r, 0, Math.PI * 2); g.fill();
      st.steam++;
    }
  }
}

export function drawMotes(g, s, view, ctx) {
  st.motes = 0;
  const A = ctx.atmos;
  const n = moteBudget(view, A);
  if (!n) return;
  const L = s.L, t = ctx.time || 0, season = seasonOf(s.tick) & 3;
  const vw = view.x1 - view.x0, vh = view.y1 - view.y0;
  const sp = 20 + 90 * A.wind, dx = A.windX * sp, dy = A.windY * sp;
  const sz = season === 2 ? 6 : 4, tx6 = Math.round(-A.windX * 8), ty6 = Math.round(-A.windY * 8);
  for (let k = 0; k < n; k++) {
    const h1 = hash(k * 7 + 1), h2 = hash(k * 11 + 3);
    const px = view.x0 + ((((h1 & 0xffff) / 65536) * vw + t * dx * (0.7 + (h2 & 7) / 16)) % vw + vw) % vw;
    const py = view.y0 + (((((h1 >>> 16) / 65536) * vh + t * (dy + 6) * (0.7 + (h2 & 7) / 16)) % vh + vh) % vh) + Math.sin(t * 1.7 + k) * 3;
    const tx = (px / T) | 0, ty = (py / T) | 0;
    if (tx < 0 || ty < 0 || tx >= W || ty >= H || !underSky(L, ty * W + tx)) continue;
    const qx = Math.round(px / 2) * 2, qy = Math.round(py / 2) * 2;
    g.fillStyle = MOTE_TRAIL[season]; g.fillRect(qx + tx6, qy + ty6, sz - 2, 2);   // a short trail: the wind's direction
    g.fillStyle = MOTE_COL[season]; g.fillRect(qx, qy, sz, season === 2 ? 4 : sz);
    st.motes++;
  }
}
