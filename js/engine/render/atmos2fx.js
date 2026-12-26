// v0.9 ATM: the atmospherics effects of the renderer (owner ATM; flag ATMOS2). Render only: reads saved state, the
// atmosphere director's ctx.atmos (render/atmos.js) and render time; never writes state, never draws the sim RNG.
// WeatherLayer (render/weather.js) calls these while world/atmos2.js atmos2On() is true:
//   drawHaze(g, s, view, ctx)    in drawFire (before the darkness): a grey haze over every room on the viewed level whose
//                                 room air smoke is >= ATMOS2.haze (alpha by the smoke), drifting slowly (still under
//                                 Reduce motion); steam puffs rising where water met magma in the last few seconds
//                                 (FLUIDS2 steamEvents; at most STEAM_MAX)
//   drawMotes(g, s, view, ctx)   in drawSky: wind motes on the surface drifting with the wind (pollen in Thaw, seeds in
//                                 Highsun, leaves in Ashfall, flakes in Deepcold) so the wind's direction reads at a
//                                 glance; moteBudget caps them (ATMOS2.motes; half under Battery saver; none under
//                                 Reduce motion, underground, in the strategic view or in a calm)
//   fogBoost(s, A, season, m)    the Thaw morning fog bank: every other calm Thaw morning a thicker bank (0.45) until
//                                 09:30, burnt off by 10:00 (weather.js takes the larger of this and its own mist)
// Cost: no allocation once warm; one fillRect per hazy tile in view (smoky rooms are few and at most 600 tiles each).
import { TILE, W, H, PLANE, ROOF, D } from '../../game/core/grid.js';
import { hazeRooms } from '../../game/world/atmos2.js';
import { steamEvents } from '../../game/world/fluids.js';
import { ATMOS2 as A2 } from '../../data/atmos2.js';
import { seasonOf, TICKS_PER_DAY } from '../../game/core/time.js';
import { drawAir3 } from '../art/pipes3.js';   // v0.10.2 FART (moving air)

const T = TILE;
const STEAM_MAX = 24, STEAM_TICKS = 40;
const HZ = [];
const hash = (n) => { let x = (n | 0) * 0x45d9f3b; x = ((x >>> 16) ^ x) * 0x45d9f3b; x = (x >>> 16) ^ x; return x >>> 0; };
const MOTE_COL = ['rgba(232,240,200,0.85)', 'rgba(250,246,226,0.9)', 'rgba(214,132,58,0.9)', 'rgba(240,246,255,0.95)'];
const MOTE_TRAIL = ['rgba(232,240,200,0.35)', 'rgba(250,246,226,0.35)', 'rgba(214,132,58,0.35)', 'rgba(240,246,255,0.4)'];
export const st = { haze: 0, hazeTiles: 0, steam: 0, motes: 0 };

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
  st.haze = 0; st.hazeTiles = 0; st.steam = 0;
  const real = s.__src || s, lvl = s.__lvl !== undefined ? s.__lvl : 0, room = real.rt && real.rt.room, rooms = real.rt && real.rt.rooms;
  const t = ctx.time || 0, calm = !!ctx.reduceMotion;
  const tx0 = Math.max(0, Math.floor(view.x0 / T)), tx1 = Math.min(W - 1, Math.floor(view.x1 / T)), ty0 = Math.max(0, Math.floor(view.y0 / T)), ty1 = Math.min(H - 1, Math.floor(view.y1 / T));
  // v0.10.2 FART: with FLOW3 on, the air of gas.js: a thin tint and shapes that drift with it. A level view (levelview.js) is made
  // from the hold, so the hold is its prototype (its __src is the list of its slices, not the hold).
  if (drawAir3(g, s.__lvl !== undefined ? Object.getPrototypeOf(s) : s, view, ctx)) { /* drawn */ }
  else if (room && rooms) {
    hazeRooms(real, HZ);
    const b0 = D > 1 ? lvl * PLANE : 0;
    for (let k = 0; k < HZ.length; k++) {
      const id = HZ[k][0], rec = rooms[id];
      if (!rec || (D > 1 && (rec.z | 0) !== lvl)) continue;
      const x0 = Math.max(rec.x0, tx0), x1 = Math.min(rec.x1, tx1), y0 = Math.max(rec.y0, ty0), y1 = Math.min(rec.y1, ty1);
      if (x0 > x1 || y0 > y1) continue;
      const a = Math.min(0.6, 0.12 + (HZ[k][1] / 255) * 0.5);
      st.haze++;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (room[b0 + y * W + x] !== id) continue;
        // a slow drift: the haze thickens and thins in bands across the room (still under Reduce motion)
        const wave = calm ? 0 : 0.12 * Math.sin(t * 0.6 + (x + y) * 0.7);
        g.fillStyle = `rgba(112,106,102,${(a * (1 + wave)).toFixed(3)})`;
        g.fillRect(x * T, y * T, T, T);
        st.hazeTiles++;
      }
    }
  }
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
    if (tx < 0 || ty < 0 || tx >= W || ty >= H || (L.roof && L.roof[ty * W + tx] !== ROOF.OPEN)) continue;
    const qx = Math.round(px / 2) * 2, qy = Math.round(py / 2) * 2;
    g.fillStyle = MOTE_TRAIL[season]; g.fillRect(qx + tx6, qy + ty6, sz - 2, 2);   // a short trail: the wind's direction
    g.fillStyle = MOTE_COL[season]; g.fillRect(qx, qy, sz, season === 2 ? 4 : sz);
    st.motes++;
  }
}
