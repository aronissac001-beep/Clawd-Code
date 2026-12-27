// Glow layer (owner C; W5.6, EMBERCROWN-WORLD.md 6.5 rows "Chimney smoke", "Steam and breath", "Light shafts", "Lit
// windows", "Aurora", "Ember glow"; 6.7 matrix; 6.8 budget). Cosmetic only: it reads saved state, the level view, the
// fluid layer's hot spots and the atmosphere director (ctx.atmos) and never writes state (G15).
//
//   installGlow(renderer, fluidLayer)  (fluids.js installFluidRender calls it) renderer.glow = the layer; adds
//                       drawUnder to BUS.draw.world (after the fluid hook) and a fallback for drawOver to
//                       BUS.draw.overlay that draws only on a frame where render/index.js did not call drawOver
//   glow.drawUnder(g, real, view, time)   before the darkness: chimney smoke (data smokeAt anchors, 2-3 baked
//                       puffs per lit flue rising and bending downwind, at most FLUE_MAX flues in view), smoke curling
//                       out of the doorways of a cell with high smoke air (> 96), steam where water meets ember or
//                       magma (the fluid layer's list), breath puffs below 0 C outdoors every 2.5 s per visible
//                       colonist (hashed phase)
//   glow.drawOver(g, real, vs, view, ctx) after the darkness (render/index.js, right after light.drawEmissive):
//                       light shafts (below the surface by day: a baked diagonal beam on each sky-open
//                       standing tile, levelview.js __open; alpha 0.15-0.25 by daylight, slanted by the sun hour in 3
//                       steps; motes), lit windows (gold, emissive, at night, when a colonist is in the roofed room
//                       behind), aurora (cold clear Deepcold nights, chance from latitude; one teal and violet
//                       pattern, `lighter`, low alpha, stronger over snow), ember glow (a baked smooth bloom halo
//                       around magma edges and the lit Hearth, the warm band's slow pulse, rising sparks)
//   auroraNight(seed, day, chance)   pure: does night `day` carry an aurora (chance 0-255)
//   auroraChance(s)     0-255 from the embark latitude (north is likelier); 48 for a realm-less hold
// 6.7: strategic zoom (< 0.5): no smoke, steam, breath, shafts or sparks; Reduce motion: static puffs, no motes, no
// sparks, a still pulse and aurora; Battery saver: smoke only (no steam or breath), no motes, no sparks.
// Every frame is baked once at art size (2 world units an art pixel) in palette colours; the frame loop only picks
// frames and calls drawImage. Lists live in typed arrays rebuilt at REFRESH s or on a level or building change;
// nothing is allocated per frame. Counters: glow.st (the render-check reads them).

import { TILE, W, H, PLANE, ROOF } from '../../game/core/grid.js';
import { BUS } from '../../game/core/bus.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON } from '../../game/core/time.js';
import { outdoorTemp } from '../../game/world/temperature.js';
import { smokeAt as airSmokeAt } from '../../game/world/air.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import { hashString } from '../../game/core/rand.js';
import { PAL } from '../art/palette.js';
import { bandOfLevel } from '../art/vertical.js';

const T = TILE, AP = 2, TS = 31 - Math.clz32(TILE);   // TS: log2 of the tile size (32)                 // world units per art pixel
export const FLUE_MAX = 16, DOOR_MAX = 8, BREATH_MAX = 32, SHAFT_MAX = 64, MOTE_MAX = 48, SPARK_MAX = 48, WIN_MAX = 96;
const LIST_MAX = 256;                   // flues, doors and windows of a level the refresh keeps
const REFRESH = 0.5;                    // seconds between list refreshes
const SMOKY = 96;                       // air smoke above which a doorway curls (6.3 "smoky air")

// ---- hashing (integers; render only) ----------------------------------------------------------------------------
// int32 in, 30 bits out: a value past the small-integer range or a double crossing a call is boxed (an allocation), so callers pass ints,
// keep `h & 1023` and `(h >>> 10) & k`, and the hot loops inline frac (v - Math.floor(v)) and pass whole coordinates.
const hh = (a) => { a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); return (a ^ (a >>> 16)) & 0x3fffffff; };   // 30 bits: a small integer, never boxed
/** Does night `day` of the hold seeded `seed` carry an aurora (chance 0-255)? Pure. */
export const auroraNight = (seed, day, chance) => (hh(seed ^ Math.imul(day + 1, 0x9e3779b1 | 0)) & 255) < chance;
/** Aurora chance 0-255 from the embark latitude (row 0 is the far north); 48 without a realm. */
export function auroraChance(s) {
  const R = s && s.realm;
  if (!R || typeof R.ry !== 'number') return 48;
  const n = (s.rt && s.rt.realm && s.rt.realm.n) || (R.params && R.params.size) || 64;
  const north = 1 - Math.max(0, Math.min(1, R.ry / Math.max(1, n - 1)));
  return Math.round(24 + 200 * north * north);
}

// ---- baked frames -----------------------------------------------------------------------------------------------
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const FLAME_MAX = 48;   // flames that bloom in one frame
let FR = null;
function canvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (g) { g.imageSmoothingEnabled = false; paint((x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); }, w, h); }
  return c;
}
/** Bake every frame once (needs a document). */
function bakeFrames() {
  if (FR || typeof document === 'undefined') return FR;
  const puff = (r, core, edge, a) => canvas(2 * r + 1, 2 * r + 1, (px) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = x * x + y * y;
      if (d > r * r) continue;
      if (d <= (r - 1) * (r - 1)) px(x + r, y + r, rgba(x + y < 0 ? edge : core, a));
      else px(x + r, y + r, rgba(core, a * 0.45));
    }
  });
  const smoke = [puff(2, PAL.slate2, PAL.slate3, 0.85), puff(3, PAL.slate2, PAL.slate3, 0.62), puff(4, PAL.slate2, PAL.slate3, 0.36)];
  const steam = [puff(2, PAL.mist, PAL.bone, 0.8), puff(3, PAL.mist, PAL.bone, 0.55)];
  const breath = [canvas(3, 2, (px) => { px(0, 1, PAL.mist); px(1, 0, PAL.bone); px(1, 1, PAL.mist); px(2, 0, PAL.mist); }),
    canvas(4, 3, (px) => { px(1, 0, PAL.mist); px(2, 0, PAL.bone); px(0, 1, PAL.mist); px(1, 1, PAL.bone); px(2, 1, PAL.mist); px(3, 1, PAL.mist); px(2, 2, PAL.mist); })];
  // light shaft: a 16 x 28 beam, its foot on the tile (the bottom 16 rows), leaning by slant -1 / 0 / +1 per 4 rows
  const shaft = [-1, 0, 1].map((sl) => canvas(24, 28, (px, w, h) => {
    for (let y = 0; y < h; y++) {
      const lean = Math.round(((h - 1 - y) * sl) / 4), fade = (y < 8 ? 3 + y : 11) / 16;
      // the full tile width, so the beams of neighbouring open tiles join into one shaft
      for (let x = 0; x < 16; x++) px(x + 4 + lean, y, rgba((x + lean + 16) & 4 ? '#f6e2b4' : PAL.bone, fade));
    }
  }));
  const mote = canvas(1, 1, (px) => px(0, 0, PAL.bone));
  // the pane of a lit window as the kit draws it (kit2.js wallmark): on the face, or edge on along the cap of a north-south run
  const win = canvas(6, 4, (px) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) if (x !== 3) px(x, y, y === 0 || x === 5 ? PAL.gold : PAL.flame); });
  const winNS = canvas(2, 10, (px) => { for (let y = 0; y < 10; y++) if (y !== 5) { px(0, y, PAL.flame); px(1, y, PAL.gold); } });
  // aurora: 96 x 40 curtains, periodic in x (seamless when tiled); teal below, violet above, thinning upward
  const aurora = canvas(96, 40, (px, w, h) => {
    for (let x = 0; x < w; x++) {
      const a = (x / w) * Math.PI * 2, foot = 26 + Math.round(5 * Math.sin(a * 2) + 3 * Math.sin(a * 3 + 1));
      const hi = 10 + Math.round(4 * Math.sin(a * 5 + 2));
      for (let y = 0; y < h; y++) {
        if (y > foot + 3 || y < foot - hi - 10) continue;
        const u = (foot + 3 - y) / (hi + 13), lv = Math.round(7 * (1 - u)) / 8;
        if (lv > 0) px(x, y, rgba(u < 0.45 ? PAL.teal : u < 0.7 ? PAL.leaf : PAL.violet, lv));
      }
    }
  });
  // bloom halo: 48 x 48, one smooth fall of warm light (no rings, no dither)
  const halo = document.createElement('canvas'); halo.width = halo.height = 48;
  const hg = halo.getContext('2d'), fall = hg && hg.createRadialGradient && hg.createRadialGradient(24, 24, 1, 24, 24, 24);
  if (fall && fall.addColorStop) { for (const [k, c] of [[0, '255,182,96,0.85'], [0.35, '240,142,66,0.48'], [0.72, '190,92,46,0.15'], [1, '120,50,30,0']]) fall.addColorStop(k, `rgba(${c})`); hg.fillStyle = fall; hg.fillRect(0, 0, 48, 48); }
  const spark = canvas(1, 2, (px) => { px(0, 0, PAL.flame); px(0, 1, PAL.orange); });
  FR = { smoke, steam, breath, shaft, mote, win, winNS, aurora, halo, spark };
  return FR;
}
/** The pane of a window in its tile (x, y, w, h in world units): on the face, or edge on along the cap where the wall runs on to the south (kit2.js wallmark). */
export const PANE = Object.freeze([10, 18, 12, 8]), PANE_NS = Object.freeze([14, -10, 4, 20]);
/** Draw frame c centred at world (x, y), snapped to art pixels, k world units an art pixel. */
function put(g, c, x, y, k = AP) {
  const w = c.width * k, h = c.height * k;
  g.drawImage(c, Math.round((x - w / 2) / AP) * AP, Math.round((y - h / 2) / AP) * AP, w, h);
}

// ---- the layer --------------------------------------------------------------------------------------------------
export class GlowLayer {
  constructor(r = null, fluid = null) {
    this.r = r; this.fluid = fluid;
    // per-level lists (refresh): flues (x, y, hash, lit), smoky doors (x, y), windows (x, y, lit)
    // whole world units in Int32Arrays: the refresh runs 2 times a second, too rarely to reach the optimising tier, and
    // there a double read or computed is boxed (an allocation); integers stay small integers
    this.fx = new Int32Array(LIST_MAX); this.fy = new Int32Array(LIST_MAX); this.fh = new Int32Array(LIST_MAX); this.nf = 0;
    this.dx = new Int32Array(DOOR_MAX); this.dy = new Int32Array(DOOR_MAX); this.nd = 0;
    this.wb = []; this.wv = new Uint8Array(WIN_MAX); this.nw = 0;   // the windows, and which are seen edge on
    this.occ = new Uint8Array(256);
    this.mb = []; this.mx = new Int32Array(256); this.my = new Int32Array(256); this.mk = new Uint8Array(256);   // flue memo by building slot
    this.hx = -1; this.hy = -1;           // the lit Hearth's centre on this level (world), -1 none
    this.cold = false; this.aurora = false; this.hourK = -1;
    this.at = -1e9 | 0; this.lvl = -999; this.nb = -1; this.ss = null;
    this.anchor = new Float32Array(2);
    this.overAt = -1;
    this.st = { flues: 0, puffs: 0, doors: 0, steam: 0, breath: 0, shafts: 0, motes: 0, windows: 0, aurora: 0, halos: 0, sparks: 0, pulse: 0, refreshes: 0, fallback: 0, cold: 0, sig: 0 };
  }

  /** Rebuild the level's lists (REFRESH s apart, or on a level, state or building-count change). */
  refresh(real, vs, z, ms) {
    const st = this.st;
    const fresh = real !== this.ss;
    if (fresh) this.mb.length = 0;
    this.at = ms; this.lvl = z; this.ss = real; this.nb = real.bld.length; st.refreshes++;
    const bld = real.bld, d3 = !!(this.r && this.r.d3), a = this.anchor;
    const room = vs.rt && vs.rt.room && vs.rt.room.length === PLANE ? vs.rt.room : null, rooms = real.rt && real.rt.rooms;
    // rooms with a colonist in them (lit windows)
    const occ = rooms && rooms.length > this.occ.length ? (this.occ = new Uint8Array(rooms.length + 64)) : this.occ;
    occ.fill(0);
    const col = real.col;
    if (room) for (let k = 0; k < col.length; k++) {
      const c = col[k];
      if (!c || (c.hp && c.hp.dead) || (d3 && (c.z | 0) !== z)) continue;
      const tx = (c.x | 0) >> TS, ty = (c.y | 0) >> TS;   // integer maths only (see the arrays above)
      if (tx >= 0 && ty >= 0 && tx < W && ty < H) { const id = room[ty * W + tx]; if (id < occ.length) occ[id] = 1; }
    }
    const kit = this.r && this.r.ctx && this.r.ctx.kit;
    let nf = 0, nd = 0, nw = 0;
    this.hx = this.hy = -1;
    const hid = null;   // the Great fire (def 'hearth') gets the halo below
    for (let k = 0; k < bld.length; k++) {
      const b = bld[k];
      if (!b || b.st !== 'done' || (d3 && (b.z | 0) !== z)) continue;
      // the flue of a building record is looked up once (a record never moves or turns); its lit state every refresh
      if (kit && kit.smokeAt && this.mb[k] !== b) {
        if (k >= this.mx.length) { const n = Math.max(k + 1, this.mx.length * 2), x = new Int32Array(n), y = new Int32Array(n), f = new Uint8Array(n); x.set(this.mx); y.set(this.my); f.set(this.mk); this.mx = x; this.my = y; this.mk = f; }
        this.mb[k] = b; this.mk[k] = kit.smokeAt(b, a) ? 1 : 0; this.mx[k] = Math.round(a[0]); this.my[k] = Math.round(a[1]);
      }
      if (this.mk[k] && this.mb[k] === b && nf < LIST_MAX && kit.flueLit(real, b)) {
        this.fx[nf] = this.mx[k]; this.fy[nf] = this.my[k]; this.fh[nf] = hh((Math.imul(b.id | 0, 0x9e3779b1 | 0) + 7) | 0); nf++;
        if (b.id === hid || b.def === 'hearth') { const d = structDef(b.def), sz = (d && d.size) || null; this.hx = b.x * T + (((sz ? sz[0] : 3) * T) >> 1); this.hy = b.y * T + (((sz ? sz[1] : 3) * T) >> 1); }
      }
      const d = structDef(b.def);
      if (!d) continue;
      if (nd < DOOR_MAX && hasFlag(d, 'door') && airSmokeAt(real, (z * H + b.y) * W + b.x) > SMOKY) { this.dx[nd] = b.x * T + (T >> 1); this.dy[nd] = b.y * T + 8; nd++; }
      if (room && rooms && nw < WIN_MAX && hasFlag(d, 'window')) {
        const p = b.y * W + b.x;
        let lit = false;
        for (let q = 0; q < 4 && !lit; q++) {
          const j = q === 0 ? (b.x > 0 ? p - 1 : -1) : q === 1 ? (b.x < W - 1 ? p + 1 : -1) : q === 2 ? (b.y > 0 ? p - W : -1) : (b.y < H - 1 ? p + W : -1);
          if (j < 0) continue;
          const id = room[j], rm = id ? rooms[id] : null;
          if (rm && rm.roofed && id < occ.length && occ[id]) lit = true;
        }
        if (lit) { this.wb[nw] = b; this.wv[nw] = kit && kit.wallMask && kit.wallMask(vs, b) & 4 ? 1 : 0; nw++; }
      }
    }
    this.nf = nf; this.nd = nd; this.nw = nw;
    // the cold and the aurora change by the game hour: computed when the hour (or the state) changes
    const tick = real.tick | 0, hourK = (tick / TICKS_PER_HOUR) | 0;
    if (!fresh && hourK === this.hourK) return;
    this.hourK = hourK;
    this.cold = outdoorTemp(real.tick, real) < 0;
    const day = (tick / TICKS_PER_DAY) | 0, se = ((day / DAYS_PER_SEASON) | 0) & 3;
    // the night belongs to the evening's day: after midnight it is still yesterday's night
    const night = ((tick % TICKS_PER_DAY) / TICKS_PER_HOUR) < 12 ? day - 1 : day;
    const seed = typeof real.seed === 'number' ? real.seed | 0 : hashString(String(real.seed || real.id || 'hold'));
    this.aurora = se === 3 && auroraNight(seed, night, auroraChance(real));
    st.cold = this.cold ? 1 : 0;
  }

  /** Before the darkness (BUS.draw.world): smoke, doorway curls, steam, breath. */
  drawUnder(g, real, view, time) {
    const st = this.st, r = this.r, ctx = r && r.ctx, A = ctx && ctx.atmos;
    st.flues = st.puffs = st.doors = st.steam = st.breath = st.sig = 0;
    if (!A || !real || !bakeFrames()) return;
    const vs = (ctx.state) || real, z = r.d3 ? r.viewZ : 0;
    // the list refresh (REFRESH s apart, or on a level, state or building-count change); the check lives here, in the
    // hot path, so the refresh itself runs only when due (in whole milliseconds: a double in a field is boxed)
    const ms = (time * 1000) | 0;
    if (ms - this.at >= REFRESH * 1000 || ms < this.at || z !== this.lvl || real !== this.ss || real.bld.length !== this.nb) this.refresh(real, vs, z, ms);
    if (A.strategic) return;
    const F = FR, reduce = !!A.reduce, battery = !!A.battery, wx = A.windX, wy = A.windY, gust = A.gust;
    const x0 = view.x0 - 48, x1 = view.x1 + 48, y0 = view.y0 - 16, y1 = view.y1 + 96;
    // chimney smoke: 3 puffs a flue on one cycle, rising 40 and bending downwind
    let nf = 0, np = 0, sig = 0;   // sig: a sum of the puff positions (the render-check's "static under Reduce motion")
    for (let k = 0; k < this.nf && nf < FLUE_MAX; k++) {
      const ax = this.fx[k], ay = this.fy[k];
      if (ax < x0 || ax > x1 || ay < y0 || ay > y1) continue;
      nf++;
      const h = this.fh[k], ph = (h & 1023) / 1024;
      for (let j = 0; j < 3; j++) {
        const v = time * 0.32 + ph + j / 3, u = reduce ? 0.18 + j * 0.28 : v - Math.floor(v);
        const bend = (reduce ? 0.3 : gust) * 44 * u * u;
        const px = ax + wx * bend + (reduce ? 0 : Math.sin(time * 1.7 + ph * 6 + j) * 2 * u), py = ay - 40 * u + wy * bend * 0.5;
        g.globalAlpha = 0.6 * (1 - u) + 0.05;
        put(g, F.smoke[u < 0.3 ? 0 : u < 0.65 ? 1 : 2], px | 0, py | 0);
        sig += px + py * 3;
        np++;
      }
    }
    // smoke curling out of smoky doorways
    let nd = 0;
    for (let k = 0; k < this.nd; k++) {
      const ax = this.dx[k], ay = this.dy[k];
      if (ax < x0 || ax > x1 || ay < y0 || ay > y1) continue;
      nd++;
      for (let j = 0; j < 2; j++) {
        const v = time * 0.22 + k * 0.37 + j / 2, u = reduce ? 0.25 + j * 0.4 : v - Math.floor(v);
        g.globalAlpha = 0.45 * (1 - u);
        const qx = ax + (reduce ? 4 : Math.sin(time + u * 5 + k) * 6) * u + wx * 16 * u, qy = ay - 26 * u;
        put(g, F.smoke[u < 0.5 ? 0 : 1], qx | 0, qy | 0);
        sig += qx + qy * 3;
        np++;
      }
    }
    st.flues = nf; st.doors = nd; st.puffs = np;
    if (battery) { st.sig = sig; g.globalAlpha = 1; return; }   // 6.7: Battery saver keeps the smoke only
    // steam where water meets ember or magma (the fluid layer listed them this frame)
    const fl = this.fluid;
    let ns = 0;
    if (fl && fl.nSteam) for (let k = 0; k < fl.nSteam; k++) {
      const p = fl.steam[k], tx = p % W, ty = (p / W) | 0, h = hh(p + 11), ph = (h & 1023) / 1024;
      const cx = (tx + 0.5) * T + ((h >>> 10) & 15) - 8, cy = (ty + 0.5) * T;
      for (let j = 0; j < 2; j++) {
        const v = time * 0.5 + ph + j / 2, u = reduce ? 0.2 + j * 0.4 : v - Math.floor(v);
        g.globalAlpha = 0.55 * (1 - u);
        const qx = cx + (reduce ? 0 : Math.sin(time * 2 + ph * 9) * 3) + wx * 10 * u, qy = cy - 30 * u;
        put(g, F.steam[j], qx | 0, qy | 0);
        sig += qx + qy * 3;
      }
      ns++;
    }
    st.steam = ns;
    // breath: below 0 C, outdoors (the derived roof of the view level is open over the colonist), every 2.5 s
    let nb = 0;
    const roof = vs.L && vs.L.roof;
    if (this.cold && roof) {
      const col = real.col;
      for (let k = 0; k < col.length && nb < BREATH_MAX; k++) {
        const c = col[k];
        if (!c || (c.hp && (c.hp.dead || c.hp.down)) || (r.d3 && (c.z | 0) !== z)) continue;
        if (c.x < view.x0 || c.x > view.x1 || c.y < view.y0 || c.y > view.y1 + 32) continue;
        const tx = Math.floor(c.x / T), ty = Math.floor(c.y / T);
        if (tx < 0 || ty < 0 || tx >= W || ty >= H || roof[ty * W + tx] !== ROOF.OPEN) continue;
        // Reduce motion: a still puff at the mouth (no rise, no blink)
        const v = time / 2.5 + (hh((c.id | 0) + 101) & 1023) / 1024, ph = reduce ? 0.1 : v - Math.floor(v);
        if (ph > 0.3) continue;
        const u = ph / 0.3, bx = c.x + 7 + (reduce ? 0 : wx * 6 * u), by = c.y - 20 - (reduce ? 0 : 6 * u);
        g.globalAlpha = reduce ? 0.5 : 0.85 * (1 - u);
        put(g, F.breath[u < 0.5 ? 0 : 1], bx | 0, by | 0);
        sig += bx + by * 3;
        nb++;
      }
    }
    st.breath = nb; st.sig = sig;
    g.globalAlpha = 1;
  }

  /** After the darkness (render/index.js; or the BUS.draw.overlay fallback): shafts, windows, aurora, ember glow. */
  drawOver(g, real, vs, view, ctx) {
    const st = this.st, r = this.r, A = ctx && ctx.atmos;
    this.overAt = r ? r.frames : 0;
    st.shafts = st.motes = st.windows = st.aurora = st.halos = st.sparks = st.pulse = 0;
    if (!A || !real || !bakeFrames()) return;
    vs = vs || real;
    const F = FR, reduce = !!A.reduce, battery = !!A.battery, strategic = !!A.strategic, time = ctx.time;   // (a `||` on a double field boxes it: an allocation a call)
    const rel = A.rel | 0, x0 = view.x0 - T, x1 = view.x1 + T, y0 = view.y0 - T, y1 = view.y1 + 2 * T;
    g.globalCompositeOperation = 'lighter';
    // light shafts: below the surface, by day
    if (rel < 0 && !strategic && vs.__nOpen) {
      const day = 1 - A.night, a = day * (0.15 + 0.10 * (1 - A.cloud));
      if (a > 0.02) {
        const hr = ((real.tick | 0) % TICKS_PER_DAY) / TICKS_PER_HOUR, sl = hr < 11 ? 0 : hr < 15 ? 1 : 2, c = F.shaft[sl];
        const open = vs.__open;
        let n = 0, nm = 0;
        g.globalAlpha = a;
        for (let k = 0; k < vs.__nOpen && n < SHAFT_MAX; k++) {
          const p = open[k], tx = p % W, ty = (p / W) | 0, x = tx * T, y = ty * T;
          if (x < x0 || x > x1 || y < y0 || y > y1) continue;
          g.drawImage(c, x - 8, y + T - c.height * AP, c.width * AP, c.height * AP);
          n++;
        }
        if (!reduce && !battery) {
          g.globalAlpha = Math.min(1, a * 3);
          for (let k = 0; k < vs.__nOpen && nm < MOTE_MAX; k++) {
            const p = open[k], tx = p % W, ty = (p / W) | 0, x = tx * T, y = ty * T;
            if (x < x0 || x > x1 || y < y0 || y > y1) continue;
            const h = hh(p + 977), v = time * 0.07 + (h & 1023) / 1024, u = v - Math.floor(v);
            put(g, F.mote, (x + 4 + ((h >>> 10) & 23) + Math.sin(time * 0.8 + u * 7) * 2) | 0, (y - 24 + 52 * u) | 0);
            nm++;
          }
        }
        st.shafts = n; st.motes = nm;
      }
    }
    // lit windows: at night on the surface (and above)
    if (rel >= 0 && A.night > 0.1 && this.nw) {
      g.globalAlpha = Math.min(1, A.night * 0.95);
      g.globalCompositeOperation = 'source-over';   // the pane's own gold: added to a pane in lamplight it went white
      const O = ctx.depth;
      let n = 0;
      for (let k = 0; k < this.nw; k++) {
        const b = this.wb[k], ns = this.wv[k], P = ns ? PANE_NS : PANE, x = b.x * T + P[0], y = b.y * T + P[1];
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        const c = ns ? F.winNS : F.win, w = P[2], h = P[3], j = O ? O.placeOf(b) : -1;
        if (j >= 0) O.cut(g, c, x, y, w, h, j); else g.drawImage(c, x, y, w, h);   // behind whoever stands before it
        n++;
      }
      g.globalCompositeOperation = 'lighter';
      st.windows = n;
    }
    // aurora: cold clear Deepcold nights; over the land, stronger over snow
    if (rel >= 0 && this.aurora && A.night > 0.5 && A.cloud < 0.3) {
      const k4 = AP * 2, pw = F.aurora.width * k4, ph = F.aurora.height * k4;
      const shimmer = reduce ? 1 : 0.8 + 0.2 * Math.sin(time * 0.5);
      const a = 0.11 * (A.night - 0.5) * 2 * (1 - A.cloud / 0.3) * (0.6 + 0.4 * A.snowCover) * shimmer;
      if (a > 0.005) {
        g.globalAlpha = a;
        // whole world units only (a double handed to drawImage is boxed: an allocation a call)
        const drift = reduce || battery ? 0 : ((time * 6) | 0) % pw;
        const sx = Math.floor((view.x0 - drift) / pw) * pw + drift, sy = Math.floor(view.y0 / ph) * ph;
        let n = 0;
        for (let y = sy; y < view.y1; y += ph) for (let x = sx; x < view.x1; x += pw) { g.drawImage(F.aurora, x, y, pw, ph); n++; }
        st.aurora = n;
      }
    }
    // a soft bloom round every flame in view, under a roof or by night (rides on the light, never as large as its pool)
    // (whole numbers to drawImage, and the strength set only where it changes: a double handed over is an allocation a call)
    const fr = r && r.light ? r.light.pools : null, roof = vs.L ? vs.L.roof : null;
    if (fr && !strategic && !battery) for (let pass = 0, m = 0; pass < 2; pass++) {
      const a = pass ? 0.35 * A.night : 0.35;   // first what stands under a roof, then what stands in the open
      if (a < 0.02) break;
      g.globalAlpha = a;
      for (let k = 0; k < fr.length && m < FLAME_MAX; k += 3) {
        const x = fr[k] | 0, y = fr[k + 1] | 0, h = (20 + 4.5 * fr[k + 2]) | 0;
        if (x < x0 - T || x > x1 + T || y < y0 - T || y > y1 + T) continue;
        if ((roof && roof[((y / T) | 0) * W + ((x / T) | 0)] !== 0 ? 0 : 1) !== pass) continue;
        g.drawImage(F.halo, x - h, y - h, 2 * h, 2 * h); m++;
      }
    }
    // ember glow: magma edge halos (the fluid layer's list) and the lit Hearth; the warm band pulses
    const fl = this.fluid, surf = rel >= 0;
    let nh = 0, ns = 0;
    const nHalo = fl ? fl.nHalo : 0;
    if (nHalo || this.hx >= 0) {
      const dark = surf ? A.night : 1, pulse = reduce ? 1 : 0.85 + 0.15 * Math.sin(time * 1.3);
      g.globalAlpha = (0.10 + 0.16 * dark) * pulse;
      for (let k = 0; k < nHalo; k++) { const p = fl.halo[k]; put(g, F.halo, (p % W + 0.5) * T, (((p / W) | 0) + 0.5) * T); nh++; }
      if (this.hx >= 0 && this.hx > x0 - 48 && this.hx < x1 + 48 && this.hy > y0 - 48 && this.hy < y1 + 48) { g.globalAlpha = (0.06 + 0.16 * dark) * pulse; put(g, F.halo, this.hx, this.hy, AP * 1.5); nh++; }
      if (!reduce && !battery && !strategic) for (let k = 0; k < nHalo && ns < SPARK_MAX; k++) {
        const p = fl.halo[k], h = hh(p + 313), v = time * 0.55 + (h & 1023) / 1024, u = v - Math.floor(v);
        g.globalAlpha = 0.9 * (1 - u);
        put(g, F.spark, ((p % W + 0.5) * T + ((h >>> 10) & 31) - 16 + Math.sin(time * 3 + u * 9) * 3) | 0, ((((p / W) | 0) + 0.5) * T - 46 * u) | 0);
        ns++;
      }
    }
    if (!surf && bandOfLevel(rel).id === 'ember') {
      g.globalAlpha = 0.05 + (reduce ? 0 : 0.03 * Math.sin(time * 0.6)) + 0.03;
      g.fillStyle = PAL.ember1;
      const fx0 = Math.floor(view.x0), fy0 = Math.floor(view.y0);
      g.fillRect(fx0, fy0, Math.ceil(view.x1) - fx0, Math.ceil(view.y1) - fy0);
      st.pulse = 1;
    }
    st.halos = nh; st.sparks = ns;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

/** Install the glow layer on renderer r (fluids.js installFluidRender). Returns the layer. */
export function installGlow(r, fluid) {
  if (!r) return null;
  if (r.glow) return r.glow;
  const layer = new GlowLayer(r, fluid);
  r.glow = layer;
  const under = (g, s, view, time) => layer.drawUnder(g, s, view, time);
  // fallback until render/index.js calls glow.drawOver after the darkness (W5.6 request): drawn above the overlays
  const over = (g, s, view) => { if (layer.overAt !== r.frames) { layer.st.fallback = 1; layer.drawOver(g, s, r.ctx && r.ctx.state, view, r.ctx); } else layer.st.fallback = 0; };
  BUS.draw.world.push(under);
  BUS.draw.overlay.push(over);
  layer.unhook = () => {
    let k = BUS.draw.world.indexOf(under); if (k >= 0) BUS.draw.world.splice(k, 1);
    k = BUS.draw.overlay.indexOf(over); if (k >= 0) BUS.draw.overlay.splice(k, 1);
    if (r.glow === layer) r.glow = null;
  };
  return layer;
}
