// v0.10.3 AART: alchemy in the world (owner AART; docs/SYSTEMS-V10.md "Alchemy"). Render only: it reads what
// js/game/threat/alchfight.js wrote (what is in the air, the clouds, who has which effect) and never writes the sim.
//
//   drawAlchUnder(g, s, view, ctx)     before the entities: the ground part of every cloud, blast rings, throw shadows
//   drawAlchOver(g, s, view, ctx)      after them: a few small motes over a cloud, what is in flight, the pieces of a burst
//   drawAlchDark(g, view, ctx, levelOf)  after the darkness: what glows, and flasks in the air over unlit ground
//   drawChanged(layer, g, s, r, ctx, x, y, type)   a person, foe or animal who is a small animal for now: draws it and
//                                      returns true; else false, and the entity layer draws them as ever
//   drawAlchMarks(layer, g, s, e, m, sp, dx, dy, ctx, type)   haste, stoneskin, sleep, frost and the rest on who has them
//   alchInFlight(time)                 something is in the air in view (render/index.js wantsFast: 60 frames a second)
//   burstAt(x, y, how, key, r)         a burst here now (landings call it; tests and the contact sheet too)
//
// People stay readable and easy to tap: the body of a cloud lies UNDER everyone who stands in it, and only a few small motes
// pass over them. A flash and a ring lie on the ground as well. Time is one render clock (art/alchemy2.js alchClock): it
// stands while the game is paused; under Reduce motion clouds and marks stand still and a burst is one picture that fades.
// What is off screen or on another level is not drawn and not heard.
//
// A new effect (the second age) needs a row in ASPECT_ART and, if it should lie on the ground in its own way, one in GROUND.

import { PAL as P } from '../art/palette.js';
import { bake, peek } from '../art/pixel.js';
import * as SP from '../sprites.js';
import { TILE as T, W as GW, H as GH, PLANE, TER } from '../../game/core/grid.js';
import { FIX } from '../../game/core/schema.js';
import { structDef, hasFlag } from '../../game/world/defs.js';
import { ASPECT_ART, aspectArt, mixLook, mixSprite, ask, fightMod, mixMod, alchClock, effectsNow, beastKind, beastSprite, coatSprite } from '../art/alchemy2.js';
import { alchCue } from '../audio/alchemy.js';

const TAU = Math.PI * 2;
const snap = (v) => Math.round(v / 2) * 2;
const fr = (v) => v - Math.floor(v);
const lerp = (a, b, t) => a + (b - a) * t;
/** A small integer hash (positions of motes and pieces: the same cloud always looks the same). */
const hash = (a, b = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x51ed27, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };

// ---- small sprites ---------------------------------------------------------------------------------------------------
// The motes of each effect, two frames; a b c its ramp, w k r g f fixed.
const MOTE = Object.freeze({
  plus: [['.bwb.', 'bbwbb', 'wwwww', 'bbwbb', '.bwb.'], ['.w.', 'www', '.w.']],
  zed: [['wwww', '..w.', '.w..', 'wwww'], ['www', '.w.', 'www']],
  flake: [['.w.w.', '..b..', 'wbwbw', '..b..', '.w.w.'], ['.w.', 'wbw', '.w.']],
  curl: [['.ccc.', 'cbbbc', 'cbbbb', '.bba.'], ['.cc.', 'cbbb', '.ba.']],
  drip: [['.cc.', 'cw.b', 'c..b', '.bb.'], ['w.c', '...', 'c.b']],
  spark: [['..b..', '.bcb.', 'bcwcb', '.bcb.', '..b..'], ['.b.', 'bwb', '.b.']],
  dash: [['cccwww'], ['bbcc']],
  grit: [['.bc', 'abb', 'aa.'], ['bc', 'ab']],
  eyes: [['.aaaaa.', 'arabara', 'aaabaaa', '.aaaaa.'], ['.aaaaa.', 'aaabaaa', 'aaabaaa', '.aaaaa.']],
  star: [['..w..', '..c..', 'wccbw', '..b..', '..w..'], ['c.c', '.w.', 'c.c']],
  rubble: [['.sm.', 'ssss', 'dsdd', '.dd.'], ['sm', 'ds']],
  flame: [['..b..', '.bc..', '.bcb.', 'bcwcb', '.bcb.'], ['.b.', 'bcb', '.b.']],
  glass: [['..w', '.m.', 'm..'], ['wm', '.w']],
  clay: [['.t.', 'tuu', '.e.'], ['tu', 'ue']],
});
const FIXC = Object.freeze({ w: P.bone, r: P.danger, g: P.gold, f: P.flame, s: P.stone1, d: P.stone0, m: P.mist, t: P.tan, u: P.umber3, e: P.umber2 });
const HELD = new Map();
/** A sprite of this file, held once drawn: by what it is, its effect (or look) and a number. No string is built after the first. */
function held(what, asp, n, make) {
  let m = HELD.get(what); if (!m) HELD.set(what, (m = new Map()));
  let l = m.get(asp); if (!l) { if (m.size > 160) m.clear(); m.set(asp, (l = [])); }
  return l[n] || (l[n] = make(`afx:${what}:${asp}:${n}`));
}
function paintRows(p, rows, x, y, col) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = col[rows[j][i]]; if (c) p.px(x + i, y + j, c); } }
const colOf = (asp) => { const r = aspectArt(asp).r; return { ...FIXC, a: r[0], b: r[1], c: r[2] }; };
const DARK_EDGE = new Set(['plus', 'zed', 'star', 'rubble', 'glass', 'clay']);   // they keep a dark edge, so they read on snow and on grass
/** A mote sprite: kind of MOTE in the ramp of effect asp, frame 0 or 1. */
const mote = (kind, asp, f) => held(kind, asp, f, (k) => bakeMote(k, kind, asp, f));
function bakeMote(k, kind, asp, f) {
  const rows = MOTE[kind][f & 1], w = rows[0].length, h = rows.length;
  return bake(k, w + 2, h + 2, (w >> 1) + 1, (h >> 1) + 1, (p) => paintRows(p, rows, 1, 1, colOf(asp)), { outline: DARK_EDGE.has(kind) });
}
// What lies on the ground, by effect: a haze (even and thin, the ground shows through), pools, ice, or dust and chips.
const GROUND = Object.freeze({ acid: 'pool', glow: 'pool', frost: 'ice', blast: 'dust', stoneskin: 'dust', fire: 'burn' });
const HAZE_R = [9, 11, 13, 13, 15, 17], HAZE_A = 0.42;   // art px; the last three are for wide clouds. How much of the ground a haze covers
const ground = (asp, v) => held('ground', asp, v, (k) => bakeGround(k, asp, v));
function bakeGround(k, asp, v) {
  const how = GROUND[asp] || 'haze', r = aspectArt(asp).r;
  if (how === 'pool') return bake(k, 20, 12, 10, 6, (p) => {
    const w = [8, 6, 4][v];
    p.ellipse(10, 6, w + 1, w * 0.5 + 1, r[0]); p.ellipse(10, 5.5, w - 0.5, w * 0.5, r[1]); p.hl(8 - (w >> 2), 4 - (w > 5 ? 1 : 0), w >> 1, r[2]); p.px(10 + (w >> 1), 6, r[2]); p.px(10 - (w >> 1), 7, r[2]);
    if (v < 2) { p.rect(1 + v, 9, 3, 2, r[0]); p.px(2 + v, 9, r[1]); p.px(17, 2, r[0]); }
  }, { outline: false });
  if (how === 'ice') return bake(k, 20, 18, 10, 12, (p) => {
    p.ellipse(10, 13, [9, 7, 5][v], [3.4, 2.8, 2][v], P.frost); p.hl(6, 12, 5, P.bone); p.hl(9, 15 - (v > 1 ? 1 : 0), 4, P.mist);
    for (const [x, h] of v === 0 ? [[6, 8], [10, 12], [14, 6]] : v === 1 ? [[7, 7], [12, 9]] : [[10, 6]]) { p.vl(x, 14 - h, h, P.frost); p.vl(x + 1, 15 - h, h - 1, P.shallow); p.px(x, 13 - h + 1, P.bone); p.vl(x - 1, 14 - (h >> 1), h >> 1, P.bone); }
  }, { after: (p) => { p.fs = null; } });
  if (how === 'dust') return bake(k, 24, 16, 12, 8, (p) => {
    p.g.globalAlpha = 0.32; p.ellipse(11.5, 7.5, 11 - v, 6.6 - v, P.stone0); p.ellipse(11.5, 7, 7 - v, 4 - v * 0.6, P.stone1); p.g.globalAlpha = 1;
    for (const [x, y, w] of [[5, 6, 3], [13, 4, 2], [16, 9, 3], [9, 10, 2]].slice(0, 4 - v)) { p.rect(x, y, w, 2, P.stone1); p.hl(x, y, w, P.sand); p.hl(x, y + 2, w, P.ink); }
  }, { outline: false });
  if (how === 'burn') return bake(k, 20, 20, 10, 14, (p) => {   // scorched ground with small flames standing on it
    p.g.globalAlpha = 0.5; p.ellipse(9.5, 14.5, 9 - v, 4.4 - v * 0.5, P.umber0); p.g.globalAlpha = 1;
    for (const [x, h] of v === 0 ? [[5, 6], [10, 9], [14, 5]] : v === 1 ? [[7, 8], [12, 6]] : [[9, 6]]) { p.vl(x, 15 - h, h, r[1]); p.vl(x - 1, 17 - h, h - 2, r[0]); p.vl(x + 1, 16 - h + 1, h - 2, r[1]); p.vl(x, 15 - (h >> 1), h >> 1, r[2]); }
  }, { outline: false });
  const R = HAZE_R[v];                               // haze: one lumpy puff, light at the top left; bodyOf makes the whole cloud thin
  return bake(k, R * 2 + 2, R * 2 + 2, R + 1, R + 1, (p) => {
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const lump = 1 + 0.12 * Math.sin(Math.atan2(y, x) * (3 + v % 3) + v * 2), d = Math.sqrt(x * x + (y * 1.25) * (y * 1.25)) / (R * lump);
      if (d < 1) p.px(x + R + 1, y + R + 1, d > 0.8 && x + y < -R * 0.7 ? r[2] : r[1]);
    }
  }, { outline: false });
}
const RING_R = [4, 7, 11, 15, 20, 26, 33, 41, 50];
/** A ring on the ground, flattened, n of RING_R art px; asp its colour. It thins as it widens. */
const ring = (asp, n) => held('ring', asp, n, (k) => bakeRing(k, asp, n));
function bakeRing(k, asp, n) {
  const R = RING_R[n], r = aspectArt(asp).r, h = Math.ceil(R * 0.6);
  return bake(k, R * 2 + 4, h * 2 + 4, R + 2, h + 2, (p) => {
    const w = n < 3 ? 2 : n < 6 ? 3 : 4; p.g.globalAlpha = n > 5 ? 0.5 : 1;
    for (let y = -h - 1; y <= h + 1; y++) for (let x = -R - 1; x <= R + 1; x++) {
      const d = Math.sqrt(x * x + (y / 0.6) * (y / 0.6));
      if (d > R || d < R - w) continue;
      p.px(x + R + 2, y + h + 2, d > R - w * 0.45 ? r[1] : r[2]);
    }
    p.g.globalAlpha = 1;
  }, { outline: false });
}
function flash(asp) {
  return held('flash', asp, 0, (k) => bake(k, 34, 22, 17, 11, (p) => { p.ellipse(17, 11, 16, 9.6, aspectArt(asp).r[2]); p.ellipse(17, 11, 11, 6.6, P.bone); }, { outline: false }));
}
const HALO_R = 20;
/** The light round something that glows, in steps too small to see, added over the darkness. */
function halo(asp) {
  return held('halo', asp, 0, (k) => bake(k, HALO_R * 2, HALO_R * 2, HALO_R, HALO_R, (p) => { const c = aspectArt(asp).r[1]; p.g.globalAlpha = 0.032; for (let r = 19; r > 0; r -= 2) p.disc(HALO_R, HALO_R, r, c); p.g.globalAlpha = 1; }, { outline: false }));
}
function shadow() { const k = 'afx:shadow'; return peek(k) || bake(k, 10, 5, 5, 2, (p) => p.shadow(5, 2, 4.5, 1.8, 9), { outline: false }); }

/** A thrown flask or vessel, a quarter turn a step (0-3): the item's own picture, small, turned pixel for pixel. */
const thrown = (vessel, key, q) => { const L = mixLook(key); return held(vessel ? 'vessel' : 'flask', L.id, q, (k) => bakeThrown(k, vessel, L, q)); };
function bakeThrown(k, vessel, L, q) {
  const r = aspectArt(L.a).r, z = aspectArt(L.b || L.a).r;
  const rows = vessel ? ['..uttu..', '.uuuuuu.', 'uiiiiiie', 'uiccbbie', 'uixxzzie', 'uiiiiiie', '.uuuuee.', '..eeee..'] : ['..uu..', '..mm..', '.mcbm.', 'mcwbbm', 'mcbbbm', 'mxxxzm', '.mmmm.'];
  const col = { ...FIXC, a: r[0], b: r[1], c: r[2], x: z[1], z: z[0], i: P.slate2 }, h = rows.length, w = rows[0].length;
  return bake(k, 12, 12, 6, 6, (p) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = col[rows[j][i]]; if (!c) continue; let x = i - (w - 1) / 2, y = j - (h - 1) / 2; for (let n = 0; n < q; n++) [x, y] = [-y, x]; p.px(Math.round(5.5 + x), Math.round(5.5 + y), c); } });
}
/** A coated shot: a short shaft with a bright head and a tail in the colour of its mixture, in 16 directions. */
const streak = (key, dir) => { const L = mixLook(key); return held('streak', L.id, dir, (k) => bakeStreak(k, L, dir)); };
function bakeStreak(k, L, dir) {
  const r = aspectArt(L.a).r, z = aspectArt(L.b || L.a).r, a = (dir / 16) * TAU, c = Math.cos(a), s = Math.sin(a);
  return bake(k, 40, 40, 20, 20, (p) => {
    const at = (d, col, w = 0) => { p.px(Math.round(20 + c * d), Math.round(20 + s * d), col); if (w) p.px(Math.round(20 + c * d - s * w), Math.round(20 + s * d + c * w), col); };
    for (let d = 4; d < 18; d++) if (d < 9 || (d < 14 ? d & 1 : d % 3 === 0)) at(-d, d < 9 ? r[1] : z[1], d < 7 ? 1 : 0);
    for (let d = -3; d <= 3; d++) at(d, P.sand);
    at(-3, P.bone, 1); at(-3, P.bone, -1); at(4, r[2]); at(5, r[2]); at(3, r[1], 1); at(3, r[1], -1); at(4, r[1], 1); at(4, r[1], -1); at(6, P.bone);
  });
}

// ---- the frame -------------------------------------------------------------------------------------------------------
const FR = { s: null, z: 0, ck: null, flying: 0, st: { clouds: 0, motes: 0, bursts: 0, shots: 0, marks: 0, changed: 0 } };
export const alchStats = () => FR.st;
const put = (g, sp, x, y) => g.drawImage(sp.c, snap(x) - sp.ax, snap(y) - sp.ay, sp.w, sp.h);
const seen = (view, x, y, pad) => x > view.x0 - pad && x < view.x1 + pad && y > view.y0 - pad && y < view.y1 + pad;
/** Everything kept between frames goes when another hold, or an older tick, comes in. */
function reset(s) { FR.s = s; CLOUD.clear(); SHOT.clear(); WHO.clear(); for (const b of BURST) b.on = false; }

// ---- clouds ----------------------------------------------------------------------------------------------------------
const CLOUD = new Map();   // 'i:key:from' -> { pts, motes, look, x, y, seen, n }
const solid = (s, i) => { if (s.L.terrain[i] === TER.ROCK) return true; const id = s.rt && s.rt.occ ? s.rt.occ[i] : -1, b = id >= 0 ? s.bld[id] : null; if (!b || b.st !== 'done') return false; const d = structDef(b.def); return !!d && hasFlag(d, 'wall'); };
/** The open tiles of a cloud: from its middle out to r, never through a wall or rock. */
export function cloudTiles(s, i, r) {
  const base = i - (i % PLANE), p = i % PLANE, x0 = p % GW, y0 = (p / GW) | 0, out = [i], did = new Set(out);
  for (let k = 0; k < out.length; k++) {
    const q = out[k] % PLANE, x = q % GW, y = (q / GW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = y + dy, j = base + b * GW + a;
      if (a < 0 || b < 0 || a >= GW || b >= GH || did.has(j) || (a - x0) * (a - x0) + (b - y0) * (b - y0) > r * r + 0.5 || solid(s, j)) continue;
      did.add(j); out.push(j);
    }
  }
  return out;
}
/** The sim's own tiles of a cloud, its middle first, then as they come. */
const middleFirst = (t, i) => (t[0] === i ? t : [i, ...t.filter((q) => q !== i)]);
const PUFFS = 9, MOTES = 7;   // the most one cloud draws; a wide one has larger puffs, not more
function cloudOf(s, c, now) {
  const id = `${c.i}:${c.key}:${c.id ?? ''}`;
  let e = CLOUD.get(id);
  if (e && e.r === c.r) { e.n = FR.ck.t; return e; }
  const p = c.i % PLANE, r = Math.max(0, Math.min(6, c.r | 0)), L = mixLook(c.key), tiles = Array.isArray(c.t) && c.t.length ? middleFirst(c.t, c.i) : cloudTiles(s, c.i, r), n = tiles.length, pts = [], motes = [];
  const pick = (k, of) => { const h = hash(c.i, k), q = tiles[of ? Math.floor((k * n) / of) : h % n] % PLANE; return [((q % GW) + 0.5) * T + ((h >>> 8) % 17) - 8, (((q / GW) | 0) + 0.5) * T + ((h >>> 14) % 13) - 4, h]; };
  const m = Math.min(PUFFS, GROUND[L.a] ? Math.max(3, Math.ceil(n * 0.7)) : n), q = Math.min(MOTES, 3 + (n >> 1));
  for (let k = 0; k < m; k++) { const [x, y, h] = pick(k, m); const two = k % 3 === 2 && L.b ? 1 : 0; pts.push(x, y, (h >>> 3) % 3 + (r > 1 && !GROUND[two ? L.b : L.a] ? 3 : 0), two, (h & 255) / 255); }
  for (let k = 0; k < q; k++) { const [x, y, h] = pick(k + 40); motes.push(x, y, k & 1 && L.b ? 1 : 0, (h & 255) / 255, 0.7 + ((h >>> 9) & 127) / 200); }
  e = { r: c.r, look: L, body: bodyOf(pts, L), pts, motes, x: ((p % GW) + 0.5) * T, y: (((p / GW) | 0) + 0.5) * T, born: now, n: FR.ck.t };
  for (const [k, v] of CLOUD) if (v.n < FR.ck.t - 2) CLOUD.delete(k);
  CLOUD.set(id, e);
  return e;
}
const LIVE = [];   // this frame's clouds in view: [entry, fade] x n
function gather(s, view) {
  LIVE.length = 0;
  const l = ask(fightMod(), 'liveClouds', s);
  if (!Array.isArray(l)) return;
  for (const c of l) {
    if (!c || !(c.i >= 0) || Math.floor(c.i / PLANE) !== FR.z) continue;
    const p = c.i % PLANE, x = ((p % GW) + 0.5) * T, y = (((p / GW) | 0) + 0.5) * T;
    if (!seen(view, x, y, ((c.r | 0) + 1) * T)) continue;
    const e = cloudOf(s, c, FR.ck.now), left = (c.until - s.tick) / 24;   // over its last second or so it thins away
    LIVE.push(e, Math.max(0, Math.min(1, left)) * (FR.ck.still ? 1 : Math.min(1, 0.25 + (FR.ck.now - e.born) * 2.5)));
  }
}
/** The ground part of a cloud as one picture (one draw a frame, however wide it is): its puffs, pools or crystals in place. */
function bodyOf(pts, L) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const l = [];
  for (let o = 0; o < pts.length; o += 5) {
    const asp = pts[o + 3] ? L.b : L.a, sp = ground(asp, pts[o + 2]), x = Math.round(pts[o] / 2) * 2 - sp.ax, y = Math.round(pts[o + 1] / 2) * 2 - sp.ay;
    l.push([sp, x, y, !GROUND[asp]]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + sp.w); y1 = Math.max(y1, y + sp.h);
  }
  const c = document.createElement('canvas'), w = x1 - x0, h = y1 - y0; c.width = Math.max(1, w / 2); c.height = Math.max(1, h / 2);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const put = (thin) => { for (const [sp, x, y, h1] of l) if (h1 === thin) g.drawImage(sp.c, (x - x0) / 2, (y - y0) / 2, sp.w / 2, sp.h / 2); };
  // the puffs join to one cloud, which is made thin as a whole (no darker spots where two lie over each other); then what lies under it
  put(true); g.globalCompositeOperation = 'destination-in'; g.globalAlpha = HAZE_A; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 1; put(false); g.globalCompositeOperation = 'source-over';
  return { c, x: x0, y: y0, w, h };
}
function cloudUnder(g, e, a) {
  const b = e.body, now = FR.ck.now, drift = !GROUND[e.look.a] && !FR.ck.still;
  g.globalAlpha = a;
  g.drawImage(b.c, b.x + (drift ? Math.round(Math.sin(now * 0.7 + e.x) * 1.4) * 2 : 0), b.y + (drift ? Math.round(Math.cos(now * 0.5 + e.y)) * 2 : 0), b.w, b.h);
  FR.st.clouds++;
}
const RISE = Object.freeze({ plus: 26, zed: 30, spark: 20, star: 24, drip: 6, flame: 18, curl: 18, dash: 4, flake: -16, grit: -10, rubble: 0, eyes: 0 });
/** One mote of kind at (x, y), phase f 0-1 through its life. */
function moteAt(g, kind, asp, x, y, f, a) {
  let fr1 = f > 0.7 ? 1 : 0, dx = 0;
  if (kind === 'eyes') { a *= f > 0.15 && f < 0.85 ? 1 : 0.4; fr1 = f > 0.45 && f < 0.52 ? 1 : 0; }
  else if (kind === 'dash') { dx = (f - 0.5) * 34; a *= Math.sin(Math.PI * f); }
  else if (kind === 'drip') { fr1 = f > 0.75 ? 1 : 0; a *= f < 0.12 ? 0.4 : 1; }
  else a *= Math.min(1, 2.2 * Math.sin(Math.PI * f));
  if (a <= 0.03) return;
  g.globalAlpha = a > 1 ? 1 : a;
  put(g, mote(kind, asp, fr1), x + dx, y - f * (RISE[kind] ?? 20));
  FR.st.motes++;
}
function cloudOver(g, e, a) {
  const now = FR.ck.now, still = FR.ck.still;
  const step = LIVE.length > 12 ? 10 : 5;            // more than six clouds in view: every other mote
  for (let o = 0; o < e.motes.length; o += step) {
    const asp = (step > 5 ? (o / step) & 1 && e.look.b : e.motes[o + 2]) ? e.look.b : e.look.a, kind = aspectArt(asp).mote;
    if (kind === 'rubble') continue;               // it lies on the ground already
    moteAt(g, kind, asp, e.motes[o], e.motes[o + 1], still ? 0.3 + e.motes[o + 3] * 0.3 : fr(now * e.motes[o + 4] * (kind === 'eyes' ? 0.3 : 0.55) + e.motes[o + 3]), a * 0.9);
  }
}

// ---- bursts ----------------------------------------------------------------------------------------------------------
const BURSTS = 24, BURST = Array.from({ length: BURSTS }, () => ({ on: false, x: 0, y: 0, z: 0, t: 0, life: 1, how: '', a: '', b: null, r: 1, sd: 0 }));
const LIFE = Object.freeze({ throw: 0.8, siege: 1.1, shot: 0.45, drink: 0.7, poof: 0.6 });
let bn = 0;
/** A burst at world (x, y): how 'throw' (glass), 'siege' (clay), 'shot', 'drink' or 'poof'; r its radius in tiles. */
export function burstAt(x, y, how, key, r = 1, asp = null) {
  const L = key ? mixLook(key) : null, b = BURST[bn++ % BURSTS], A = asp || (L ? L.a : 'change');
  b.on = true; b.x = x; b.y = y; b.z = FR.z; b.t = FR.ck ? FR.ck.now : 0; b.how = how; b.a = A; b.b = L ? L.b : null; b.r = Math.max(0.5, Math.min(4, r)); b.sd = hash(x | 0, (y | 0) + bn);
  b.life = A === 'blast' && how !== 'drink' ? 1.5 : LIFE[how] || 0.8;
  if (!FR.ck || !FR.ck.run) return b;
  const v = how === 'shot' || how === 'drink' ? 0.6 : 1;
  if (how === 'throw' || how === 'siege') alchCue('mixglass', x, how === 'siege' ? 0.8 : 1);
  alchCue(aspectArt(A).sound, x, v);
  return b;
}
const ringStep = (R) => { let n = 0; while (n < RING_R.length - 1 && RING_R[n + 1] <= R) n++; return n; };
function burstUnder(g, b, u) {
  if (b.how === 'poof') return;
  const boom = b.a === 'blast' && b.how !== 'drink', R = (boom ? b.r + 0.7 : b.how === 'drink' || b.how === 'shot' ? 0.5 : b.r + 0.3) * (T / 2), age = u * b.life;
  if (boom && age < 0.09 && !FR.ck.still) { g.globalAlpha = 0.9; put(g, flash(b.a), b.x, b.y); }
  const f = FR.ck.still ? 0.8 : Math.min(1, (age / (boom ? 0.38 : 0.5)) || 0);
  if (boom) { g.globalAlpha = 1 - u * u; put(g, ground('blast', 0), b.x, b.y + 2); }
  if (f >= 1 && !FR.ck.still) return;
  g.globalAlpha = FR.ck.still ? 0.8 * (1 - u) : 1 - f * f * 0.75;
  put(g, ring(b.a, ringStep(R * (0.25 + 0.75 * Math.sqrt(f)))), b.x, b.y);
  if (b.b && R > 9) put(g, ring(b.b, ringStep(R * (0.1 + 0.6 * Math.sqrt(f)))), b.x, b.y);
}
/** One piece thrown from the middle of a burst: out along its angle, up and down again, then it lies there. Those of a drink rise over the head, not the body. */
function piece(g, b, sp, k, n, far, high, u) {
  const h = hash(b.sd, k), a = ((k + ((h >>> 5) & 63) / 90) / n) * TAU, q = Math.min(1, u * 1.7), d = far * (0.6 + ((h >>> 11) & 127) / 300) * (0.4 + 0.6 * (1 - (1 - q) * (1 - q)));   // it starts off the middle: whoever stands there is seen
  put(g, sp, b.x + Math.cos(a) * d, b.y - (b.how === 'drink' ? 20 : 0) + Math.sin(a) * d * 0.6 - Math.max(0, Math.sin(Math.PI * q)) * high * (0.6 + ((h >>> 18) & 127) / 200));
}
function burstOver(g, b, u) {
  const still = FR.ck.still, boom = b.a === 'blast' && b.how !== 'drink', v = still ? 0.45 : u, fade = u > 0.65 ? (1 - u) / 0.35 : 1, row = aspectArt(b.a), R = b.r * T;
  if (b.how === 'poof') {                          // five soft puffs that part and leave the middle clear, and a few stars
    g.globalAlpha = 0.85 * fade;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.4, d = 5 + v * 20; put(g, mote('curl', 'smoke', v > 0.5 ? 1 : 0), b.x + Math.cos(a) * d, b.y - 12 + Math.sin(a) * d * 0.75); }
    for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU + 1.1, d = 8 + v * 24; put(g, mote('star', 'change', v > 0.6 ? 1 : 0), b.x + Math.cos(a) * d, b.y - 14 + Math.sin(a) * d * 0.8); }
    return;
  }
  g.globalAlpha = fade;
  if (b.how === 'throw' || b.how === 'siege') { const c = b.how === 'siege', sh = c ? 'clay' : 'glass'; for (let k = 0; k < 5; k++) piece(g, b, mote(sh, 'other', k & 1), k, 5, c ? 40 : 32, c ? 24 : 16, v); }
  if (boom) { const n = b.how === 'shot' ? 4 : 9; for (let k = 0; k < n; k++) piece(g, b, mote('rubble', 'blast', k % 3 ? 1 : 0), k + 20, n, 24 + R * 0.9, 34, v); return; }
  const n = b.how === 'shot' ? 4 : b.how === 'drink' ? 4 : 6, far = b.how === 'drink' ? 18 : b.how === 'shot' ? 18 : 18 + R * 0.8;
  for (let k = 0; k < n; k++) { const asp = b.b && k & 1 ? b.b : b.a, kind = aspectArt(asp).mote; piece(g, b, mote(kind === 'eyes' ? 'curl' : kind, asp, v > 0.55 ? 1 : 0), k + 40, n, far, b.how === 'drink' ? 26 : 18, v); }
  if (row.mote === 'eyes' && b.how !== 'shot' && v < 0.7) put(g, mote('eyes', 'fear', 0), b.x, b.y - 16 - v * 12);
}

// ---- what is in the air ----------------------------------------------------------------------------------------------
const SHOT = new Map();   // id -> { x1, y1, z, how, key, r, at, done }: to know where one that is gone came down
const FLY = [];           // this frame's shots in view: [x, y (ground), height, key, how, direction, phase] x n
const num = (...a) => { for (const v of a) if (typeof v === 'number' && Number.isFinite(v)) return v; return null; };
/** One entry of shots(s) as this file draws it, whatever way it is written: world units, ticks. Null: not one it can draw. */
export function readShot(q) {
  if (!q) return null;
  const end = (p, x, y, i) => { if (p && typeof p === 'object') return [num(p.x), num(p.y)]; if (num(x) !== null && num(y) !== null) return [x, y]; const v = num(p, i); return v === null || v < 0 ? null : [((v % PLANE) % GW + 0.5) * T, (Math.floor((v % PLANE) / GW) + 0.5) * T]; };
  const a = end(q.from, q.x0, q.y0, q.i0), b = end(q.to, q.x1, q.y1, q.i1), t0 = num(q.t0, q.start), t1 = num(q.t1, q.land, q.until);
  if (!a || !b || t0 === null || t1 === null || a[0] === null || b[0] === null) return null;
  const z = num(q.z, typeof q.to === 'number' ? Math.floor(q.to / PLANE) : null, typeof q.i1 === 'number' ? Math.floor(q.i1 / PLANE) : null) || 0;
  return { id: q.id ?? `${t0}:${a[0]}:${a[1]}:${b[0]}:${b[1]}`, key: q.key || '', how: q.how || 'throw', x0: a[0], y0: a[1], x1: b[0], y1: b[1], z, t0, t1: Math.max(t0 + 1, t1), r: num(q.r) };
}
const radiusOf = (key) => { const inf = ask(mixMod(), 'mixInfo', key), e = inf && inf.effects ? inf.effects : []; let r = 0; for (const q of e) r = Math.max(r, q.radius | 0); return r || 1; };
function fly(s, view, alpha) {
  FLY.length = 0; FR.flying = 0;
  const l = ask(fightMod(), 'shots', s);
  if (Array.isArray(l)) for (const w of l) {
    const q = readShot(w);
    if (!q) continue;
    let e = SHOT.get(q.id);
    if (!e) SHOT.set(q.id, (e = { ...q, at: 0, done: false }));
    e.at = FR.ck.t;
    const f = (s.tick + alpha - q.t0) / (q.t1 - q.t0);
    if (f >= 1) { land(e, view); continue; }
    if (f < 0 || q.z !== FR.z) continue;
    const x = lerp(q.x0, q.x1, f), y = lerp(q.y0, q.y1, f), d = Math.hypot(q.x1 - q.x0, q.y1 - q.y0), top = q.how === 'shot' ? Math.min(18, d * 0.06) : q.how === 'siege' ? 24 + d * 0.32 : 18 + d * 0.26;
    const up = 4 * top * f * (1 - f) + 16 * (1 - f);   // it leaves a hand at chest height
    if (!seen(view, x, y - up, 40)) continue;
    const vy = q.y1 - q.y0 - (4 * top * (1 - 2 * f) - 16);
    FLY.push(x, y, up, q.key, q.how, ((Math.round((Math.atan2(vy, q.x1 - q.x0) / TAU) * 16) % 16) + 16) % 16, f * (d / 60));
    FR.flying++;
  }
  for (const [id, e] of SHOT) if (e.at !== FR.ck.t) { if (!e.done && FR.ck.run && FR.ck.t - e.at < 0.5) land(e, view); if (e.done || FR.ck.t - e.at > 0.5) SHOT.delete(id); }
}
function land(e, view) { if (e.done) return; e.done = true; if (e.z === FR.z && seen(view, e.x1, e.y1, T)) burstAt(e.x1, e.y1, e.how, e.key, e.how === 'shot' ? 0.5 : e.r || radiusOf(e.key)); }
function drawFly(g, a = 1) {
  g.globalAlpha = a;
  for (let o = 0; o < FLY.length; o += 7) {
    const x = FLY[o], y = FLY[o + 1] - FLY[o + 2], how = FLY[o + 4], key = FLY[o + 3];
    if (how === 'shot') { put(g, streak(key, FLY[o + 5]), x, y); continue; }
    put(g, thrown(how === 'siege', key, FR.ck.still ? 0 : (FLY[o + 6] * 4) & 3), x, y);
    FR.st.shots++;
  }
}
/** time: the renderer's. False while the game is paused, and once this layer is no longer drawn (zoomed far out). */
export const alchInFlight = (time = FR.ck ? FR.ck.t : 0) => FR.flying > 0 && FR.ck.run && time - FR.ck.t < 0.2;

// ---- a frame ---------------------------------------------------------------------------------------------------------
let on = false;
export function drawAlchUnder(g, s, view, ctx) {
  on = false; FR.flying = 0; HALO.length = 0;
  const st = FR.st; st.clouds = st.motes = st.bursts = st.shots = st.marks = st.changed = 0;
  if (!s || !s.L) return 0;
  on = true;
  if (FR.s !== s) reset(s);
  FR.ck = alchClock(ctx, s); FR.z = ctx.lvl > 0 ? ctx.lvl : 0;
  gather(s, view); fly(s, view, ctx.alpha || 0);
  for (let k = 0; k < LIVE.length; k += 2) cloudUnder(g, LIVE[k], LIVE[k + 1]);
  const now = FR.ck.now;
  for (const b of BURST) {
    if (!b.on) continue;
    const u = (now - b.t) / b.life;
    if (u >= 1 || u < 0 || b.z !== FR.z) { b.on = false; continue; }
    if (!seen(view, b.x, b.y, 3 * T)) continue;
    burstUnder(g, b, u); st.bursts++;
  }
  g.globalAlpha = 0.8;
  for (let o = 0; o < FLY.length; o += 7) put(g, shadow(), FLY[o], FLY[o + 1]);
  g.globalAlpha = 1;
  return LIVE.length / 2;
}
export function drawAlchOver(g, s, view, ctx) {
  if (!on) return 0;
  for (let k = 0; k < LIVE.length; k += 2) cloudOver(g, LIVE[k], LIVE[k + 1]);
  const now = FR.ck.now;
  for (const b of BURST) if (b.on && seen(view, b.x, b.y, 3 * T)) burstOver(g, b, Math.min(1, (now - b.t) / b.life));
  drawFly(g);
  g.globalAlpha = 1;
  return FR.st.motes;
}
const HALO = [];          // people who glow this frame: [x, y] x n
const SHINES = Object.freeze({ glow: 1, fire: 1 });   // the patches that shine in the dark
export function drawAlchDark(g, view, ctx, levelOf) {
  if (!on) return;
  const dim = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= GW || ty >= GH ? -1 : levelOf(ty * GW + tx); };
  let lit = false;
  const glow = (x, y, asp) => { const v = dim(x, y); if (v < 0 || v > 2.4) return; if (!lit) { g.globalCompositeOperation = 'lighter'; lit = true; } const sp = halo(asp); put(g, sp, x, y); };
  for (let k = 0; k < LIVE.length; k += 2) { const e = LIVE[k]; if (SHINES[e.look.a] || SHINES[e.look.b]) { g.globalAlpha = LIVE[k + 1]; for (let o = 0, n = 0; o < e.pts.length && n < 4; o += 5) { const asp = e.pts[o + 3] ? e.look.b : e.look.a; if (SHINES[asp] && e.pts[o + 2] !== 2) { glow(e.pts[o], e.pts[o + 1] - (asp === 'fire' ? 8 : 0), asp); n++; } } } }
  g.globalAlpha = 1;
  for (let k = 0; k < HALO.length; k += 2) glow(HALO[k], HALO[k + 1], 'glow');
  if (lit) g.globalCompositeOperation = 'source-over';
  for (let o = 0; o < FLY.length; o += 7) {        // a flask over dark ground is seen as faintly as the people there are
    const v = dim(FLY[o], FLY[o + 1]);
    if (v < 0 || v >= 1.5) continue;
    g.globalAlpha = 0.65 * (1 - v / 1.5);
    put(g, FLY[o + 4] === 'shot' ? streak(FLY[o + 3], FLY[o + 5]) : thrown(FLY[o + 4] === 'siege', FLY[o + 3], (FLY[o + 6] * 4) & 3), FLY[o], FLY[o + 1] - FLY[o + 2]);
  }
  g.globalAlpha = 1;
}

// ---- people ----------------------------------------------------------------------------------------------------------
const WHO = new Map();     // kind + id -> { at, beast, since, col, fx }: what they were like when last drawn
const whoKey = (type, id) => (type === 'husk' ? 1e8 : type === 'villager' ? 0 : 2e8) + (id | 0);
function who(type, e) {
  const k = whoKey(type, e.id), ck = FR.ck;
  let w = WHO.get(k);
  if (!w) { if (WHO.size > 600) WHO.clear(); WHO.set(k, (w = { at: -9, beast: false, since: -9, col: null, fx: 0 })); }
  w.fresh = ck.t - w.at > 1.5 || ck.t < w.at;      // back in view after a while: no puff and no sound for old news
  w.at = ck.t;
  return w;
}
const BIT = Object.freeze(Object.fromEntries(Object.keys(ASPECT_ART).map((k, i) => [k, 1 << i])));
/** The colour someone wears: the commonest colour of the middle of their own sprite, as [dark, colour]. */
export function wornColour(sp) {
  const w = sp.c.width, h = sp.c.height; let d = null;
  try { d = SP.readPixels(sp.c, w, h); } catch (_) { d = null; }
  if (!d) return [P.ember0, P.danger];
  const n = new Map(); let best = null, bc = 0;
  for (let y = Math.round(h * 0.42); y < Math.round(h * 0.72); y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; if (d[i + 3] < 200) continue;
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; if (lum < 34) continue;
    const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2], q = (n.get(c) || 0) + 1; n.set(c, q); if (q > bc) { bc = q; best = c; }
  }
  if (best === null) return [P.ember0, P.danger];
  const hex = (c) => '#' + c.toString(16).padStart(6, '0'), dark = (((best >> 16) * 0.55) << 16) | ((((best >> 8) & 255) * 0.55) << 8) | ((best & 255) * 0.55);
  return [hex(dark), hex(best)];
}
const has = (l, k) => { for (const q of l) if (q.aspect === k) return q; return null; };
function pop() { const k = 'afx:pop'; return peek(k) || bake(k, 15, 7, 7, 6, (p) => { p.vl(7, 0, 4, P.bone); p.px(7, 5, P.bone); p.line(2, 2, 4, 4, P.bone); p.line(12, 2, 10, 4, P.bone); }); }

/** Whoever changed shape: a puff, the small animal they are for now, and a puff when they are themselves again. */
export function drawChanged(layer, g, s, r, ctx, x, y, type) {
  if (!on) return false;
  const e = r.e, l = effectsNow(e, FR.ck.t), chg = l ? !!has(l, 'change') : false;
  if (!chg && !WHO.has(whoKey(type, e.id))) return false;
  const w = who(type, e), ck = FR.ck;
  if (chg !== w.beast) {
    if (!w.fresh && ck.run) { burstAt(x, y, 'poof', null, 1, 'change'); if (chg) alchCue('squeak', x); w.since = ck.now; } else w.since = -9;
    w.beast = chg;
  }
  if (!chg) return false;
  const K = ctx.kit, m = r.m, flip = m.face < 0;
  if (!w.col) { let sp = null; if (K) sp = type === 'villager' ? K.colonistSprite(e, 0, false, ctx.scale, '') : type === 'husk' ? K.foeSprite(e.kind, 0, false) : K.animalSprite(e.kind, 0, false); w.col = sp ? wornColour(sp) : [P.ember0, P.danger]; }
  const startled = ck.now - w.since < 1.3, f = m.walk ? ((m.anim / 1.6) | 0) & 1 : startled && !ck.still ? (ck.now * 7) & 1 : 0;
  const sp = beastSprite(beastKind(e.id), w.col, f, flip), dx = snap(x) - sp.ax, dy = snap(y) - sp.ay;
  const sel = ctx.select;
  if (type === 'villager' && sel && sel.kind === 'colonist' && sel.id === e.id && K && K.selectRing) { const rg = K.selectRing(!!e.drafted); g.drawImage(rg.c, snap(x) - rg.ax, snap(y) - rg.ay, rg.w, rg.h); }
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  layer.lit.push(sp, dx, dy, tx >= 0 && ty >= 0 && tx < GW && ty < GH ? ty * GW + tx : -1);
  g.drawImage(sp.c, dx, dy, sp.w, sp.h);
  if (startled) put(g, pop(), x + (flip ? -6 : 6), y - 26);
  if (type === 'husk' && e.hp && e.hp.max > 0 && e.hp.hp < e.hp.max) layer.bars.push(snap(x), snap(y) - 32, Math.max(0, e.hp.hp / e.hp.max), 0);
  if (type === 'villager' && e.hp && !e.hp.dead && (e.hp.down || e.hp.blood < 98 * FIX)) layer.bars.push(snap(x), snap(y) - 32, Math.max(0, Math.min(1, e.hp.blood / (100 * FIX))), 1);
  FR.st.changed++;
  return true;
}

/** The marks of whoever was just drawn as sprite sp at (dx, dy). */
export function drawAlchMarks(layer, g, s, e, m, sp, dx, dy, ctx, type) {
  if (!on) return;
  const l = effectsNow(e, FR.ck.t);
  if (!l && !WHO.has(whoKey(type, e.id))) return;
  const w = who(type, e), ck = FR.ck, x = dx + sp.ax, y = dy + sp.ay, now = ck.still ? 0 : ck.now, id = e.id | 0, back = m.face < 0 ? 1 : -1;
  let bits = 0;
  if (l) for (const q of l) bits |= BIT[q.aspect] | 0;
  const fresh = bits & ~w.fx;
  if (fresh && !w.fresh && ck.run) for (const q of l) if (fresh & BIT[q.aspect]) { burstAt(x, y - 16, 'drink', null, 1, q.aspect); break; }
  w.fx = bits;
  if (!bits) return;
  FR.st.marks++;
  const coat = bits & BIT.stoneskin ? 'stone' : bits & BIT.frost ? 'rime' : null;
  if (coat) {
    const c = coatSprite(sp, coat);
    g.drawImage(c.c, dx, dy, sp.w, sp.h);
    if (type !== 'hound' && layer.lit.length >= 4 && layer.lit[layer.lit.length - 4] === sp) layer.lit[layer.lit.length - 4] = c;
  }
  const f = (k, hz) => (ck.still ? 0.35 + k * 0.2 : fr(now * hz + k * 0.5 + (id & 7) * 0.13));
  if (bits & BIT.haste) for (let k = 0; k < 3; k++) { const q = f(k * 0.66, 1.8); g.globalAlpha = 0.95 * (1 - q); put(g, mote('dash', 'haste', q > 0.6 ? 1 : 0), x + back * (14 + q * 12), y - 6 - k * 9); }
  if (bits & BIT.sleep) for (let k = 0; k < 2; k++) moteAt(g, 'zed', 'sleep', x + 9 + f(k, 0.45) * 8, y - 34, f(k, 0.45), 1);
  if (bits & BIT.frost) { g.globalAlpha = 0.9; put(g, mote('flake', 'frost', ((now * 2 + id) | 0) & 1), x + (id & 1 ? 12 : -12), y - 30); }
  if (bits & BIT.heal) for (let k = 0; k < 2; k++) moteAt(g, 'plus', 'heal', x + (k ? 11 : -11), y - 12, f(k, 0.6), 1);
  if (bits & BIT.fear) { g.globalAlpha = 1; const q = ck.still ? 0 : (now * 9 + id) & 1; for (const d of [-1, 1]) { put(g, shiver(), x + d * (14 + q * 2), y - 24); } }
  if (bits & BIT.acid) for (let k = 0; k < 2; k++) moteAt(g, 'drip', 'acid', x + (k ? 6 : -7), y - 10 + k * 5, f(k, 0.8), 1);
  if (bits & BIT.glow) { HALO.push(x, y - 16); moteAt(g, 'spark', 'glow', x + 10, y - 20, f(0, 0.5), 1); }
  g.globalAlpha = 1;
}
function shiver() { const k = 'afx:shiver'; return peek(k) || bake(k, 4, 8, 2, 4, (p) => { p.px(1, 1, P.violet); p.px(2, 2, P.violet); p.px(1, 3, P.violet); p.px(2, 4, P.violet); p.px(1, 5, P.violet); }); }
