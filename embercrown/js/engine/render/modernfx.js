// v0.11.0 MART: the modern age in the world (owner MART; js/engine/art/modern.js draws the machines themselves). Render only: it
// reads the sim and render time and never writes the sim.
//
//   drawModernUnder(g, s, view, ctx)     before the entities: starts the frame, then the light under the grow lamps, rime along the
//                                        walls of a cold room, and the wires on the floor (a wall draws its own wire and frost)
//   drawModernOver(g, s, view, ctx)      after them: warm breath behind a chiller, the mist of a sprayer; asks for the sounds
//   drawModernDark(g, s, view, ctx, levelOf)   after the darkness: what glows, and the arcs from a tower to whom it strikes
//   drawCurrent(g, view, tags)            beads of current that run along the wires, away from what makes it: the Power view alone calls
//                                        it, after its own lines (js/ui/modernui.js)
//   arcAt(b, pts)                        an arc now, from tower b through pts [[x, y, z]] (the sim's event 'arc' calls it; tests too)
//   modernStats()                        what the last frame drew
//
// The current itself is seen only in the Power view: a wire in the world is plain copper, brighter when its
// circuit has current. Time is modernClock: it stands while the game is paused and under Reduce motion, and what is off screen or
// on another level is neither drawn nor heard. No arc or spark lights anything: the light here is paint.

import { PAL as P } from '../art/palette.js';
import { bake, peek } from '../art/pixel.js';
import { TILE as T, W as GW, H as GH, PLANE, TER_OPAQUE } from '../../game/core/grid.js';
import { on as onEvent } from '../../game/core/events.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import { CLIMATE } from '../../data/climate.js';
import { aspectArt, mixLook } from '../art/alchemy2.js';
import { SHOWN, FROST, LAMPS, ask, modernClock, fitted, wiresOf, wireSprite, frostSprite } from '../art/modern.js';
import { DV, cue } from '../audio/machines.js';

const fr = (v) => v - Math.floor(v);
const snap = (v) => Math.round(v / 2) * 2;
const hash = (a, b = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x51ed27, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const put = (g, sp, x, y) => g.drawImage(sp.c, snap(x) - sp.ax, snap(y) - sp.ay, sp.w, sp.h);
const FR = { on: false, s: null, z: 0, ck: null, st: { wires: 0, lamps: 0, frost: 0, puffs: 0, mist: 0, glows: 0, arcs: 0, beads: 0 } };
export const modernStats = () => FR.st;

// ---- small sprites ---------------------------------------------------------------------------------------------------
const held = (k, make) => peek(k) || make(k);
/** A small cloud, n 0 small to 3 wide and thin, in the colours [dark, middle, light]. */
const puff = (name, r, n) => held(`mfx:puff:${name}:${n}`, (k) => bake(k, 16, 14, 8, 7, (p) => {
  const R = [2.4, 3.6, 4.8, 6][n];
  for (let y = -6; y <= 6; y++) for (let x = -7; x <= 7; x++) { const d = Math.sqrt(x * x + y * y * 1.5) / R; if (d < 1 && (n < 1 || ((x + y) & 1) === 0) && (n < 3 || d < 0.6 || (x & 1))) p.px(x + 8, y + 7, x + y < -R * 0.5 ? r[2] : d > 0.7 && x + y > 0 ? r[0] : r[1]); }
}, { outline: false }));
/** The light round something that glows, three flat steps, R native px. */
const halo = (name, col, R) => held(`mfx:halo:${name}`, (k) => bake(k, R * 2, R * 2, R, R, (p) => { p.g.globalAlpha = 0.13; for (const q of [1, 0.66, 0.36]) p.disc(R, R, R * q - 0.5, col); p.g.globalAlpha = 1; }, { outline: false }));
/** The fields a grow lamp lights: 7 x 7 tiles, bits by row from its north-west corner. Three flat steps, gold in the middle, violet outward. */
const patch = (key, bits) => held(`mfx:lamp:${key}`, (k) => bake(k, 112, 112, 56, 56, (p) => {
  for (let i = 0; i < 49; i++) {
    if (!bits[i]) continue;
    const x0 = (i % 7) * 16, y0 = ((i / 7) | 0) * 16;
    for (let y = y0; y < y0 + 16; y++) for (let x = x0; x < x0 + 16; x++) { const d = Math.hypot(x - 55.5, y - 55.5) / 56; p.g.globalAlpha = d < 0.42 ? 0.8 : d < 0.78 ? 0.6 : 0.36; p.px(x, y, d < 0.42 ? P.flame : P.violet); }
  }
  p.g.globalAlpha = 1;
}, { outline: false }));
/** A spark, n 0-3. */
const spark = (n) => held(`mfx:spark:${n}`, (k) => bake(k, 9, 9, 4, 4, (p) => {
  const L = [[[0, 0], [1, -1], [1, -2], [3, -3]], [[0, 0], [-1, -1], [-3, -1], [-3, -2]], [[0, 0], [1, 1], [3, 1], [3, 2]], [[0, 0], [0, 2], [-1, 2], [-2, 3]]][n & 3];
  for (const [x, y] of L) p.px(x + 4, y + 4, P.bone); p.px(L[3][0] + 4, L[3][1] + 4, P.violet); p.px(L[1][0] + 4, L[1][1] + 5, P.frost);
}, { outline: false }));

// ---- the frame's lists: read twice a second --------------------------------------------------------------------------
const NEAR = { s: null, z: -1, at: -9, lamps: [], floor: [] };
const RIME = CLIMATE.rot.cold;   // C: at and under this food keeps for months, and the walls whiten; under -3 it is hard frost
const wallAt = (s, i) => { if (i < 0) return 2; if (TER_OPAQUE[s.L.terrain[i]]) return 2; const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null, d = b && b.st === 'done' && structDef(b.def); return d && hasFlag(d, 'wall') ? 1 : 0; };
function chill(s, z, id, lvl) {
  const r = s.rt.rooms && s.rt.rooms[id], R = s.rt.room, b0 = z * PLANE;
  if (!r || r.n > 600) return;
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
    const i = b0 + y * GW + x;
    if (R[i] !== id) continue;
    const n = y > 0 ? wallAt(s, i - GW) : 0;
    if (n === 1) FROST.by.set((y - 1) * GW + x, lvl); else if (n === 2) NEAR.floor.push(x * T, y * T - 16, 0, lvl, (x * 3 + y) & 3);
    if (x < GW - 1 && wallAt(s, i + 1)) NEAR.floor.push(x * T, y * T, 1, lvl, (x + y) & 3);
    if (y < GH - 1 && wallAt(s, i + GW)) NEAR.floor.push(x * T, y * T - 16, 2, lvl, (x + y * 3) & 3);   // that wall's cap stands over the tile's lower half
    if (x > 0 && wallAt(s, i - 1)) NEAR.floor.push(x * T, y * T, 3, lvl, (x + y + 1) & 3);
  }
}
/** The grow lamps and the cold rooms of level z. */
function gather(s, z) {
  const t = FR.ck.t;
  if (NEAR.s === s && NEAR.z === z && t >= NEAR.at && t - NEAR.at < 0.5) return;
  NEAR.s = s; NEAR.z = z; NEAR.at = t; NEAR.lamps.length = NEAR.floor.length = 0; FROST.by.clear(); FROST.z = z;
  const cold = new Set();
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z) continue;
    if (b.def === 'growlamp') {
      if (!(ask('current', 'currentOf', 0, s, b) > 0)) continue;
      const bits = new Uint8Array(49); let n = 0, key = 1 << 24, key2 = 0;
      bits[24] = 1;                                          // its own tile
      for (const i of ask('climate', 'lampTiles', [], s, b)) { const x = (i % GW) - b.x + 3, y = (((i % PLANE) / GW) | 0) - b.y + 3; if (x < 0 || y < 0 || x > 6 || y > 6) continue; const k = y * 7 + x; bits[k] = 1; n++; if (k < 25) key |= 1 << k; else key2 |= 1 << (k - 25); }
      if (n) NEAR.lamps.push({ b, bits, key: key.toString(36) + '.' + key2.toString(36) });
    } else if (b.def === 'chiller') {
      const q = ask('climate', 'sidesOf', null, s, b), id = q && q.front >= 0 && s.rt.room ? s.rt.room[q.front] : 0, C = id && s.rt.roomTemp ? s.rt.roomTemp[id] : 99;
      if (id && C <= RIME && !cold.has(id)) { cold.add(id); chill(s, z, id, C < -3 ? 2 : 1); }
    }
  }
}

// ---- arcs ------------------------------------------------------------------------------------------------------------
const ARCS = [], ARC_S = 0.42;
let off = null;
/** Show one strike: from the ball of tower b to the first of pts, on to the next, each a little later and thinner. */
export function arcAt(b, pts) {
  if (!b || !pts || !pts.length || !FR.ck) return;
  if (ARCS.length >= 12) ARCS.shift();
  ARCS.push({ t: FR.ck.now, z: b.z | 0, id: b.id, x: b.x * T + 16, y: b.y * T - 32, pts, heard: false });
}
function listen() { if (!off) off = onEvent('arc', (e) => { const d = e && e.data, s = FR.s, b = d && s && s.bld ? s.bld[d.b] : null; if (b) arcAt(b, d.pts); }); }
/** One jagged stroke of light from a to b, in square steps; w its width; seed changes its bends. */
function bolt(g, x0, y0, x1, y1, seed, w) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.min(12, Math.round(len / 18))), nx = -dy / len, ny = dx / len;
  const at = [snap(x0), snap(y0)];
  for (let k = 1; k <= n; k++) { const u = k / n, j = k === n ? 0 : (k & 1 ? 1 : -1) * (3 + (hash(seed, k) % 9)) * Math.min(1, len / 90); at.push(snap(x0 + dx * u + nx * j), snap(y0 + dy * u + ny * j)); }
  for (const [c, q] of [[P.violet, w + 4], [P.bone, w]]) {
    g.fillStyle = c;
    for (let k = 0; k + 3 < at.length; k += 2) {
      const ax = at[k], ay = at[k + 1], bx = at[k + 2], by = at[k + 3], m = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 2));
      for (let i = 0; i <= m; i++) g.fillRect(snap(ax + ((bx - ax) * i) / m - q / 2), snap(ay + ((by - ay) * i) / m - q / 2), q, q);
    }
  }
}
function drawArcs(g, view) {
  const now = FR.ck.now, still = FR.ck.still;
  for (let i = ARCS.length - 1; i >= 0; i--) {
    const a = ARCS[i], age = still ? 0 : now - a.t;
    if (still && (a.seen = (a.seen || 0) + 1) > 12) { ARCS.splice(i, 1); continue; }      // no motion: one picture for a moment
    if (age > ARC_S || age < 0) { ARCS.splice(i, 1); continue; }
    if (a.z !== FR.z) continue;
    let x = a.x, y = a.y, drawn = false;
    for (let k = 0; k < a.pts.length; k++) {
      const p = a.pts[k], px = p[0], py = p[1] - 14, born = still ? 0 : k * 0.05, u = (age - born) / (ARC_S - 0.12);
      if ((p[2] | 0) === FR.z && u >= 0 && u < 1 && Math.max(x, px) > view.x0 && Math.min(x, px) < view.x1 && Math.max(y, py) > view.y0 && Math.min(y, py) < view.y1) {
        g.globalAlpha = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55;
        bolt(g, x, y, px, py, hash(a.id, k * 31 + ((age * 18) | 0)), k ? 2 : u < 0.4 ? 4 : 2);
        put(g, spark((age * 24 + k) & 3), px + 4, py); put(g, spark(((age * 24) | 0) + k + 2 & 3), px - 4, py + 8);
        drawn = true;
      }
      x = px; y = py;
    }
    if (drawn) { FR.st.arcs++; if (!a.heard) { a.heard = true; cue('arcspark', a.pts[0][0]); } }
  }
  g.globalAlpha = 1;
}

// ---- the three passes ------------------------------------------------------------------------------------------------
const seen = (v, x, y, m) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
export function drawModernUnder(g, s, view, ctx) {
  FR.on = false; SHOWN.n = 0;
  if (!s || !s.L || !s.rt) { if (FROST.by.size) FROST.by.clear(); return 0; }
  const st = FR.st, z = ctx.lvl > 0 ? ctx.lvl : 0;
  st.wires = st.lamps = st.frost = st.puffs = st.mist = st.glows = st.arcs = st.beads = 0;
  if (FR.s !== s) { FR.s = s; ARCS.length = 0; TOLD.clear(); listen(); }
  FR.on = true; FR.z = z; FR.ck = modernClock(ctx, s);
  fitted(s); gather(s, z);
  const W = wiresOf(s, z), F = NEAR.floor;
  for (const e of NEAR.lamps) {
    const x = (e.b.x + 0.5) * T, y = (e.b.y + 0.5) * T;
    if (!seen(view, x, y, 112)) continue;
    g.globalAlpha = 0.3; put(g, patch(e.key, e.bits), x, y); st.lamps++;
  }
  g.globalAlpha = 0.85;
  for (let k = 0; k < F.length; k += 5) if (seen(view, F[k], F[k + 1], T)) { const sp = frostSprite(F[k + 2], F[k + 3], F[k + 4]); g.drawImage(sp.c, F[k], F[k + 1], sp.w, sp.h); st.frost++; }
  g.globalAlpha = 1;
  for (const q of W.by.values()) {
    if (q.wall || !seen(view, q.x * T, q.y * T, T)) continue;
    const sp = wireSprite(q.mask, q.knob, q.live ? 1 : 0); g.drawImage(sp.c, q.x * T, q.y * T, sp.w, sp.h); st.wires++;
  }
  return st.wires;
}
const WARM = [P.umber3, P.tan, P.peach], LASTMIX = new Map(), TOLD = new Map();   // building id -> what was last heard of it
const SIDE_X = [0, 1, 0, -1], SIDE_Y = [-1, 0, 1, 0];
export function drawModernOver(g, s, view, ctx) {
  if (!FR.on) return 0;
  const ck = FR.ck, st = FR.st;
  for (let k = 0; k < SHOWN.n; k++) {
    const m = SHOWN.list[k], b = m.b, q = m.st, cx = m.x + m.w * 16, cy = m.y + m.h * 16;
    if (m.look === 'dynamo') {
      if (ck.run && q.on > 0) { DV.hum += q.on; DV.hx += cx * q.on; }
      const was = TOLD.get(b.id); if (was !== q.trip) { TOLD.set(b.id, q.trip); if (was !== undefined && ck.run) cue('breaker', cx); }
    } else if (m.look === 'compressor') { if (ck.run && q.on > 0) { DV.chuff += q.on; DV.cx += cx * q.on; DV.top = Math.max(DV.top, q.on); }
    } else if (m.look === 'chiller') {                       // its heat goes out at the back
      if (!(q.v > 0)) continue;
      const d = ((b.rot | 0) + 2) & 3, bx = cx + SIDE_X[d] * 20, by = cy + SIDE_Y[d] * (d === 0 ? 22 : 16) - 4;
      for (let j = 0; j < 2 + (q.v > 1 ? 1 : 0); j++) {
        const u = fr(ck.now * 0.42 + j / 3 + (b.id % 7) * 0.13);
        g.globalAlpha = 0.6 * (u < 0.2 ? u * 5 : 1 - (u - 0.2) * 1.1); put(g, puff('warm', WARM, Math.min(3, (u * 4) | 0)), bx + SIDE_X[d] * u * 14 + Math.sin(u * 6 + j * 2) * 4, by + (d === 2 ? u * 10 : 0) - u * 26 + 6); st.puffs++;
      }
      g.globalAlpha = 1;
    } else if (m.look === 'sprayer') {
      const was = TOLD.get(b.id), now = q.v > 0; if (was !== now) { TOLD.set(b.id, now); if (now && ck.run) cue('sprayhiss', cx); }
      if (q.col) LASTMIX.set(b.id, q.col);                    // the last spray of a canister is still of its colour
      if (!now) continue;
      const r = b.rot & 3, key = q.col || LASTMIX.get(b.id), L = key ? mixLook(key) : null, col = L ? aspectArt(L.a) : null, c2 = L && L.b ? aspectArt(L.b) : null;
      const ox = r === 1 ? m.x + 32 : r === 3 ? m.x : r === 2 ? cx : m.x + 24, oy = r === 2 ? m.y - 2 : m.y + (r ? 2 : 8);
      for (let j = 0; j < 14; j++) {
        const u = fr(ck.now * 0.7 + j / 14), sp = ((hash(b.id, j) % 100) / 50 - 1), far = 12 + u * 84, a = r === 1 ? 0 : r === 3 ? Math.PI : r === 2 ? -Math.PI / 2 : Math.PI / 2, w = a + sp * 0.55;
        const c = j % 3 === 2 && c2 ? c2.r : col ? col.r : [P.slate3, P.mist, P.bone];
        const mx = ox + Math.cos(w) * far, my = oy + Math.sin(w) * far * 0.8 + u * u * 8, home = s.rt.room && s.rt.room[FR.z * PLANE + b.y * GW + b.x];
        if (home && s.rt.room[FR.z * PLANE + Math.max(0, Math.min(GH - 1, Math.floor(my / T))) * GW + Math.max(0, Math.min(GW - 1, Math.floor(mx / T)))] !== home) continue;   // it stays in its room
        g.globalAlpha = 0.8 * (1 - u * 0.8); put(g, puff((j % 3 === 2 && c2 ? L.b : L ? L.a : 'mist'), c, Math.min(3, (u * 4) | 0)), mx, my); st.mist++;
      }
      g.globalAlpha = 1;
    }
  }
  if (TOLD.size > 400) TOLD.clear();
  if (LASTMIX.size > 100) LASTMIX.clear();
  return st.puffs + st.mist;
}
/** What each look shows in the dark: [halo, its colour, its size, x, y of its middle in native px]. */
const GLOW = Object.freeze({
  dynamo: ['pilot', P.gold, 11, 16, -5], heater: ['coil', P.orange, 20, 8, 3], growlamp: ['bulb', P.violet, 15, 8, -11],
  controldesk: ['desk', P.gold, 9, 5, -7], arctower: ['ball', P.violet, 15, 8, -15], accumulator: ['jars', P.frost, 13, 8, 2], motor: null, compressor: null, chiller: null, sprayer: null,
});
export function drawModernDark(g, s, view, ctx, levelOf) {
  if (!FR.on) return;
  const st = FR.st, ck = FR.ck;
  let lit = false;
  const lv = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= GW || ty >= GH ? -1 : levelOf(ty * GW + tx); };
  for (const e of NEAR.lamps) {                              // the plants under a lamp stand in its light (it is no light to see by)
    const x = (e.b.x + 0.5) * T, y = (e.b.y + 0.5) * T, v = lv(x, y);
    if (v < 0 || v > 2.4 || !seen(view, x, y, 112)) continue;
    if (!lit) { g.globalCompositeOperation = 'lighter'; lit = true; }
    g.globalAlpha = 0.16; put(g, patch(e.key, e.bits), x, y);
  }
  for (let k = 0; k < SHOWN.n; k++) {
    const m = SHOWN.list[k], q = m.st, L = GLOW[m.look];
    if (!L || !(q.v > 0)) continue;
    const v = lv(m.x + m.w * 16, m.y + m.h * 16);
    if (v < 0 || v > 2.4) continue;
    const rot = m.b.rot & 3; if (m.look === 'heater' && rot === 2) continue;
    if (!lit) { g.globalCompositeOperation = 'lighter'; lit = true; }
    g.globalAlpha = Math.min(1, 0.45 + 0.55 * (1 - v / 2.4)) * (m.look === 'heater' && q.v < 2 ? 0.55 : m.look === 'accumulator' ? 0.25 + q.on * 0.75 : 1);
    put(g, halo(L[0], L[1], L[2]), m.x + L[3] * 2, m.y + L[4] * 2); st.glows++;
  }
  g.globalAlpha = 1;
  if (lit) g.globalCompositeOperation = 'source-over';
  for (let k = 0; k < SHOWN.n; k++) {                        // the lit parts themselves stay plain to see in the dark
    const m = SHOWN.list[k], q = m.st, r = m.b.rot & 3;
    if (!(q.v > 0) || (!CORE[m.look] && m.look !== 'arctower')) continue;
    const v = lv(m.x + m.w * 16, m.y + m.h * 16);
    if (v >= 0 && v < 1.5 && CORE[m.look]) {                 // behind whoever stands in front of it (entities.js cut)
      const O = ctx.depth, x = m.x - 8, y = m.y - 40, w = m.w * T + 16, h = m.h * T + 48, k0 = O ? O.covered(O.placeOf(m.b), x, y, w, h) : -1;
      g.globalAlpha = 0.8 * (1 - v / 1.5);
      if (k0 < 0) CORE[m.look](g, m.x, m.y, q, r); else { CORE[m.look](O.open(x, y, w, h), m.x, m.y, q, r); O.close(g, k0); }
      g.globalAlpha = 1;
    }
    if (m.look === 'arctower' && q.v > 1 && v >= 0) {        // charged: a small spark now and then
      const n = (ck.now * 9) | 0, h = hash(m.b.id, n); if (ck.run && h % 6 === 0) put(g, spark(h >>> 5), m.x + 16 + ((h >>> 8) % 20) - 10, m.y - 32 + ((h >>> 13) % 16) - 8);
    }
  }
  if (ARCS.length) drawArcs(g, view);
}
const STEP = 56, RUN = 72;   // world units between two beads, and a second
/** tags: [{ x, y }] the view's labels; no bead passes over one. */
export function drawCurrent(g, view, tags = null) {
  if (!FR.on) return 0;
  const k = 1 / Math.max(0.05, view.z || 1), w = Math.max(4, 3.6 * k), W = wiresOf(FR.s, FR.z); let n = 0;
  for (const e of W.list) {
    if (!e.flow) continue;
    const L = (e.path.length - 1) * T;
    for (let d = fr((FR.ck.now * RUN) / STEP) * STEP; d < L; d += STEP) {
      const at = e.flow > 0 ? d : L - d, i = Math.min(e.path.length - 2, Math.floor(at / T)), u = at / T - i, p = e.path[i], q = e.path[i + 1];
      if (p.z !== undefined && ((p.z | 0) !== FR.z || (q.z | 0) !== FR.z)) continue;
      const x = (p.x + (q.x - p.x) * u + 0.5) * T, y = (p.y + (q.y - p.y) * u + 0.5) * T;
      if (!seen(view, x, y, 8) || (tags && tags.some((t) => Math.abs(x - t.x) < 36 * k && y > t.y - 46 * k && y < t.y + 5 * k))) continue;
      g.fillStyle = P.ink; g.fillRect(x - w * 0.9, y - w * 0.9, w * 1.8, w * 1.8); g.fillStyle = P.bone; g.fillRect(x - w * 0.55, y - w * 0.55, w * 1.1, w * 1.1); n++;
    }
  }
  return (FR.st.beads = n);
}
const bar = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const CORE = {
  dynamo(g, x, y) { bar(g, P.flame, x + 28, y - 14, 10, 6); bar(g, P.bone, x + 30, y - 12, 2, 2); },
  growlamp(g, x, y) { bar(g, P.violet, x + 10, y - 28, 14, 8); bar(g, P.gold, x + 12, y - 26, 10, 6); bar(g, P.bone, x + 14, y - 26, 4, 2); },
  heater(g, x, y, q, r) { if (r === 2) return; const c = q.v > 1 ? P.flame : P.orange; if (r & 1) { for (let k = 0; k < 4; k++) bar(g, c, x + (r === 1 ? 6 : 18), y - 4 + k * 6, 8, 2); return; } for (let k = 0; k < 3; k++) bar(g, c, x + 8, y - 6 + k * 10, 16, 4); },
  accumulator(g, x, y, q, r) { const h = Math.max(2, Math.round((q.v * 10) / 6) * 2); for (let k = 0; k < 3; k++) { const a = r === 3 ? 10 - k * 5 : k * 5, top = r & 1 ? -9 + k * 4 : -3; if (r & 1) { if (k === 2) bar(g, P.frost, x + (a + 1) * 2, y + (top + 12) * 2 - h, 6, h); else bar(g, P.frost, x + (a + 1) * 2, y + (top + 12) * 2 - h, 4, h); } else bar(g, P.frost, x + (a + 1) * 2, y + (top + 12) * 2 - h, 6, h); } },
  controldesk(g, x, y, q, r) { if (q.rules) for (let i = 0; i < q.rules.length; i++) if (q.rules[i] === 2) bar(g, P.flame, x + (LAMPS[i][0] + (r === 3 ? 6 : 0)) * 2, y + LAMPS[i][1] * 2 - 2, 2, 4); },
  arctower(g, x, y, q) { if (q.v > 1) { bar(g, P.frost, x + 10, y - 8, 12, 2); bar(g, P.frost, x + 8, y + 4, 16, 2); } bar(g, P.flame, x + 10, y - 36, 4, 4); },
};
