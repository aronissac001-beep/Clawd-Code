// Ground kit (owner D; doc 12.4 "baked into chunks", docs/ART-STYLE.md): pixel autotiles at the
// native 16 x 16 px per tile. Natural rock faces for every stone with 4-neighbour edges (16 masks,
// 4 variants, the stone's own motif and cracks), unknown rock, the natural pillar, mined (rough)
// floor and rubble, ore glints (1-2 px sparkles), plank, flagstone and smoothed floors, the stone
// pile mark, and the surface: grass with sparse tufts, meadow flowers, soil, sand, marsh, moss,
// tilled rows, ice, lava, and water (a bank, broken foam and a few glints that move, drawn per frame).
// Kindled: every ground takes three close tones from one quiet noise that runs on across tiles (field), nothing is
// dithered, and soft terrains creep over their lower neighbours in a wavy fringe with rounded corners. Wet ground is a
// step darker, and Thaw has mud on soil (paintSurfaceTile look bits).
//
// Every tile is a cached 16 x 16 canvas (pixel.js tileCanvas) drawn with one drawImage per layer,
// strictly inside its own square (a clipped 3 x 3 patch repaint matches a full bake). Variants come
// from hash2(tile x, tile y): no Math.random, no time. g is in world units (1 tile = 32), already
// scaled and translated by the caller (C's chunk bake at 0.5 px per unit = native size).
//
//   paintRockTile(g, tx, ty, mask, mat, known, detail)   mask: open sides N 1, E 2, S 4, W 8; open corners NE 16, SE 32, SW 64, NW 128
//   paintOreGlint(g, tx, ty, ore, detail, mask?)         ore: L.ore value (1 coal, 2 copper, 3 tin, 4 iron, ...)
//   paintMinedFloor(g, tx, ty, mat, detail, rubble?)     TER.ROUGH / TER.RUBBLE, by the stone it was cut from
//   paintFloorTile(g, key, tx, ty, mat, detail)          'struct.f_planks' | 'struct.f_flag' | 'floor.smooth'
//   paintPileMark(g, tx, ty, mat)                        the scuffed ground under a stone pile
//   paintSurfaceTile(g, s, tx, ty, detail, look?, lies?) any non-rock, non-mined terrain tile with its fringes
//                                                         (look: 1 wet, 2 Thaw mud, + 4 x season; W7.2 ground transitions)
//   paintCreep(g, s, tx, ty, look, lies)                 only what creeps onto a tile painted elsewhere (snow on a dug hill)
//   SNOW, LEAVES                                         what may lie over the ground: grounds of the painter's own, with
//                                                         their own fringes; lies(x, y) tells which lies on a tile (0: none)
//   paintShadowN(g, tx, ty) / paintBlight(g, tx, ty, v)  overlays (rock to the north; blight)
//   paintShimmer(g, tx, ty, frame)                       water shimmer (per frame, frame 0 | 1)
//   paintRipple / paintFoam / paintDeeper / paintMagma / paintCrust    the fluid layer's water and magma tiles (render/fluids.js, per frame)
//   paintGround(g, key, tx, ty, opt)                     any ground / floor key by name (the contact sheet)
//   rockColour(mat, known) / floorColour(key, mat) / terrainColour(t, set?, season?)   flat colours (tile-colour texture, minimap)
//   groundSetOf(s) / GROUND_SET_IDS / groundSetTerrains(set)   W2.5 biome ground sets (fen, moor, taiga, tundra,
//                                                         saltflat, redscar, shore, highcrag; 'default' for the rest)

import { TILE, W, H, TER, ROOF } from '../../game/core/grid.js';
import { hash2 } from '../rng.js';
import { PAL, RAMP, STONE_RAMP, KIN, ORE_KEY, rampOf, rgbOf } from './palette.js';
import { tileCanvas, tilePeek, skey } from './pixel.js';
import { STONE_IDS, ORE_IDS } from './keys.js';
import { mix, FACE, stoneFace } from './walls.js';
export { mix };
/** Stage 2 floor keys and the kit2 drawer that paints each. */

const T = TILE;
const stoneName = (mat) => STONE_IDS[mat & 15] || 'granite';
const variant = (tx, ty, k = 0) => (hash2(tx, ty, 211 + k) * 4) | 0;

/** A tiny deterministic generator for one cached tile (seeded by its cache key parts). */
function rng(a, b = 0, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041 + 12345) | 0;
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const ri = (r, n) => (r() * n) | 0;
const strId = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };

/** Draw a cached 16 x 16 tile canvas at tile (tx, ty) in world units. */
const put = (g, c, tx, ty) => g.drawImage(c, tx * T, ty * T, T, T);

// ---- Flat colours ------------------------------------------------------------------------------------
/** Flat colour of a rock tile (tile-colour texture and minimap). */
export function rockColour(mat, known = true) { return rockLook(known ? stoneName(mat) : 'unknown').top[1]; }
/** Flat colour of a floor key (or mined floor of stone mat). */
export function floorColour(key, mat = 3) {
  if (key === 'struct.f_planks' || key === 'struct.bridge') return KIN.plank[2];
  if (key === 'struct.f_brick') return KIN.brickfloor[2];
  if (key === 'struct.f_carpet') return '#5a2b40';
  const n = typeof mat === 'number' ? stoneName(mat) : mat || 'granite';
  if (key === 'struct.road') return roadLook(n)[2];
  if (key === 'struct.f_flag') return slabLook(n)[2];
  if (key === 'floor.smooth') return smoothLook(n)[2];
  return earthLook(n)[1];
}
/** Flat colour of a surface terrain id (the tile-colour texture); set: a biome ground set id (groundSetOf(s)); season 0-3. */
export function terrainColour(t, set = 'default', season = 0) {
  const { row } = groundLook(t, seasonSet(set, season));
  return row ? row[1] : (SURF[t] || SURF[TER.VOID]).base;
}

// ---- Kindled: soft tones without a grid -----------------------------------------------------------------
// The ground takes its tone from one quiet noise that runs on from tile to tile, so no tile shows its edge. It repeats
// every 8 tiles (128 px), and a tile is a slice of it: cell = its place in that square.
const SPAN = 8, PX = SPAN * 16;
const cellOf = (tx, ty) => (tx & 7) | ((ty & 7) << 3);
const lat = (x, y, seed) => { let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (f) => f * f * (3 - 2 * f);
/** Value noise 0-1 at (x, y) on a lattice of sx by sy px, repeating every PX px. */
function vn(x, y, sx, sy, seed) {
  const nx = PX / sx, ny = PX / sy, u = Math.floor(x / sx), v = Math.floor(y / sy), fx = ease(x / sx - u), fy = ease(y / sy - v);
  const u0 = ((u % nx) + nx) % nx, u1 = (u0 + 1) % nx, v0 = ((v % ny) + ny) % ny, v1 = (v0 + 1) % ny;
  const a = lat(u0, v0, seed), b = lat(u1, v0, seed), c = lat(u0, v1, seed), d = lat(u1, v1, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
const NOISE = new Map();
/** The whole square of one ground's noise (built once per seed): PX by PX values 0-1. */
function noiseOf(seed, flat) {
  const k = flat ? -seed : seed; let n = NOISE.get(k);
  if (!n) {
    n = new Float32Array(PX * PX);
    for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) n[y * PX + x] = flat ? vn(x, y, 16, 4, seed) * 0.7 + vn(x, y, 8, 4, seed + 9) * 0.3 : vn(x, y, 16, 16, seed) * 0.62 + vn(x, y, 8, 8, seed + 9) * 0.38;
    NOISE.set(k, n);
  }
  return n;
}
/** Fill rows y0..y1 of a tile with three close tones [shade, body, light] of the noise. flat: long low patches (water). */
function field(p, cell, tones, seed, flat = false, y0 = 0, y1 = 16, lo = 0.37, hi = 0.64) {
  const ox = (cell & 7) * 16, oy = (cell >> 3) * 16, N = noiseOf(seed, flat);
  p.rect(0, y0, 16, y1 - y0, tones[1]);
  for (let y = y0; y < y1; y++) for (let x = 0; x < 16; x++) {
    const n = N[(y + oy) * PX + x + ox];
    if (n < lo) p.px(x, y, tones[0]); else if (n > hi) p.px(x, y, tones[2]);
  }
}

// ---- Rock ---------------------------------------------------------------------------------------------
// Solid rock is near-black violet from above. Its open sides carry one lit line and a soft bevel, and the side toward the
// viewer is a face of coursed stone 8 px high (the same height as a built wall's, so the two join).
// mask: open sides N 1, E 2, S 4, W 8, and the open corners between two rock sides NE 16, SE 32, SW 64, NW 128.
// The tops of all stones lie close together (their rim, face and marks tell them apart), so a seam between two stones does not cut the dark mass into squares.
const ROCK_TOP = ['#2d2a3e', '#3a3447', '#433c4e'], RL = new Map();
const rockLook = (name) => { let r = RL.get(name); if (!r) { const s = KIN.rock[name] || KIN.rock.granite; RL.set(name, (r = { top: name === 'unknown' ? s.top : s.top.map((c, k) => mix(c, ROCK_TOP[k], 0.65)), face: s.face, rim: s.rim })); } return r; };
function rockCanvas(name, mask, cell, v) { return tileCanvas(`r:${name}:${mask}:${cell}:${v}`, (p) => drawRock(p, name, mask, cell, v)); }
function drawRock(p, name, mask, cell, v) {
  const S = rockLook(name), T3 = S.top, rim = S.rim, dim = mix(rim, T3[1], 0.4), b1 = mix(T3[1], rim, 0.3), b2 = mix(T3[1], rim, 0.12);
  const n = mask & 1, e = mask & 2, s = mask & 4, w = mask & 8, fy = s ? 16 - FACE : 16;
  field(p, cell, T3, 401, false, 0, fy);
  if (v === 0 && !(mask & 15)) rockMark(p, name, S, cell);
  // the bevel: distance to the nearest open side or corner
  if (mask) for (let y = 0; y < fy; y++) for (let x = 0; x < 16; x++) {
    let d = 9, lit = true;
    const near = (k, l) => { if (k < d) { d = k; lit = l; } };
    if (n) near(y, true); if (w) near(x, true); if (e) near(15 - x, false);
    if (mask & 16) near(Math.max(15 - x, y), true); if (mask & 128) near(Math.max(x, y), true);
    if (mask & 64) near(y >= FACE ? x : Math.max(x, FACE - y), true);          // beside the neighbour's face
    if (mask & 32) near(y >= FACE ? 15 - x : Math.max(15 - x, FACE - y), false);
    if (d === 0) p.px(x, y, lit ? rim : dim); else if (d === 1) p.px(x, y, b1); else if (d === 2) p.px(x, y, b2);
  }
  if (n && w) p.px(0, 0, dim); if (n && e) p.px(15, 0, mix(dim, T3[1], 0.4));
  if (s) stoneFace(p, name, S.face, fy, !!w, !!e, 0);
}
// Rock nobody has seen: the darkest rock of all, with a breath of its depth's own colour and no marks.
const UNK = new Map();
const unknownTones = (band) => { let r = UNK.get(band.id); if (!r) UNK.set(band.id, (r = KIN.rock.unknown.top.map((c) => mix(c, band.tint, 0.08)))); return r; };
export function unknownColour(band) { return unknownTones(band)[1]; }
export function paintUnknown(g, tx, ty, band) { const cell = cellOf(tx, ty); put(g, tileCanvas(`unk:${band.id}:${cell}`, (p) => field(p, cell, unknownTones(band), 401)), tx, ty); }
/** The same as a pattern of 8 x 8 tiles for the parts of a level nobody has seen at all. */
export function unknownPattern(g, band) {
  const k = 'p' + band.id; let v = UNK.get(k);
  if (!v) {
    const c = document.createElement('canvas'); c.width = c.height = T * SPAN;
    const cg = c.getContext('2d'); cg.imageSmoothingEnabled = false;
    for (let y = 0; y < SPAN; y++) for (let x = 0; x < SPAN; x++) paintUnknown(cg, x, y, band);
    UNK.set(k, (v = g.createPattern(c, 'repeat')));
  }
  return v;
}
/** The known edge of the dark: rock beside rock nobody has seen fades into it. mask: those sides and corners, as the rock's own. */
export function paintFade(g, tx, ty, mask, band, face = false) {   // face: its lit face (rows 8-15) stays clear
  put(g, tileCanvas(`fade:${band.id}:${mask}${face ? 'f' : ''}`, (p) => {
    const [r, gg, b] = rgbOf(unknownTones(band)[1]);
    for (let y = 0; y < (face ? 16 - FACE : 16); y++) for (let x = 0; x < 16; x++) {
      let k = 16;
      if (mask & 1) k = Math.min(k, y); if (mask & 2) k = Math.min(k, 15 - x); if (mask & 4) k = Math.min(k, 15 - y); if (mask & 8) k = Math.min(k, x);
      if (mask & 16) k = Math.min(k, Math.max(15 - x, y)); if (mask & 32) k = Math.min(k, Math.max(15 - x, 15 - y)); if (mask & 64) k = Math.min(k, Math.max(x, 15 - y)); if (mask & 128) k = Math.min(k, Math.max(x, y));
      if (k < 9) p.px(x, y, `rgba(${r},${gg},${b},${(((9 - k) / 9) ** 1.3 * 0.9).toFixed(2)})`);
    }
  }), tx, ty);
}
/** One quiet mark of the stone on its top, so its kind can still be read close by. */
function rockMark(p, name, S, cell) {
  const c = mix(S.top[2], S.rim, 0.22), x = 3 + (cell * 5) % 7, y = 4 + (cell * 3) % 7;
  switch (STONE_RAMP[name] ? STONE_RAMP[name].motif : 'none') {
    case 'strata': p.hl(x, y, 6, c); p.hl(x + 2, y + 2, 4, c); break;
    case 'fossil': p.px(x, y + 1, c); p.hl(x + 1, y, 2, c); p.px(x + 3, y + 1, c); p.hl(x + 1, y + 2, 2, c); break;
    case 'speckle': p.rect(x, y, 2, 1, c); p.px(x + 4, y + 3, c); p.px(x + 1, y + 4, c); break;
    case 'cleave': for (let k = 0; k < 4; k++) p.px(x + k, y + 4 - k, c); for (let k = 0; k < 3; k++) p.px(x + 4 + k, y + 5 - k, c); break;
    case 'column': p.vl(x, y, 5, c); p.vl(x + 4, y + 1, 4, c); break;
    case 'vein': for (let k = 0; k < 8; k++) p.px(x + k, y + ((k * 3) >> 2), c); break;
    case 'glint': p.px(x, y, mix(S.rim, PAL.violet, 0.5)); p.px(x + 4, y + 3, c); break;
    default: break;
  }
}
// ---- Ore glints ----------------------------------------------------------------------------------------
// v0.9.8 (ores you can find and recognise): every deposit has its own SHAPE as well as its own colours, so it reads at
// phone zoom and without hue (colour-blind safe): coal black lumps, copper nuggets with green patina, tin pale diamonds,
// iron rust bands, silver wires, gold dust and flakes, lumenite glow stars, clay a wavy seam; the gems as cut stones:
// amber drops, garnet berry clusters, a sapphire brilliant, emerald prisms, ruby triangles and a heartstone heart.
// Sprites: x outline, b body, h highlight, t accent ('.' clear). ORE_ART[name] = { sp, n } (n copies; 'band' and 'seam'
// are drawn by hand).
const ORE_ART = Object.freeze({
  coal: { n: 3, sp: ['.xxx.', 'xbbhx', 'xbbbx', '.xxx.'] },
  copper: { n: 3, sp: ['.xx..', 'xhbx.', 'xbbxt', '.xx.t'] },
  tin: { n: 3, sp: ['..x..', '.xhx.', 'xhbbx', '.xbx.', '..x..'] },
  iron: { n: 2, band: true },
  silver: { n: 2, sp: ['h.....', 'xh...h', '.xh.hx', '..xhx.', '...x..'] },
  gold: { n: 2, dust: true, sp: ['.xx.', 'xhbx', 'xbbx', '.xx.'] },
  lumenite: { n: 2, sp: ['t...t', '.tht.', '..h..', '.tht.', 't...t'] },
  clay: { n: 1, seam: true },
  amber: { n: 2, sp: ['..x..', '.xhx.', 'xhbbx', 'xbbbx', '.xxx.'] },
  garnet: { n: 2, sp: ['.xx.xx.', 'xhbxhbx', 'xbbxbbx', '.xhbxx.', '.xbbx..', '..xx...'] },
  sapphire: { n: 1, sp: ['.xxxxx.', 'xhhbbbx', 'xbbbbbx', '.xbbbx.', '..xbx..', '...x...'] },
  emerald: { n: 2, sp: ['.xx.', 'xhbx', 'xhbx', 'xhbx', 'xbbx', '.xx.'] },
  ruby: { n: 2, sp: ['..x..', '.xhx.', '.xbx.', 'xhbbx', 'xxxxx'] },
  heartstone: { n: 1, sp: ['.xx.xx.', 'xhbxbbx', 'xbbbbbx', '.xbbbx.', '..xbx..', '...x...'] },
});
/** Where the copies of a motif go (top-left corners), by count and variant: spread over the rock's top. */
function oreSlots(n, w, h, yMax, R) {
  const xs = n === 1 ? [((16 - w) / 2) | 0] : n === 2 ? [2, 15 - w - 2] : [1, ((16 - w) / 2) | 0, 15 - w];
  const ys = n === 1 ? [Math.max(2, ((yMax - h) / 2) | 0)] : n === 2 ? [2, Math.max(2, yMax - h - 1)] : [2, Math.max(2, yMax - h - 1), Math.max(2, ((yMax - h) / 2) | 0)];
  return xs.map((x, k) => [Math.max(0, Math.min(16 - w, x + ri(R, 3) - 1)), Math.max(1, Math.min(yMax - h, ys[k] + ri(R, 2)))]);
}
function oreCanvas(ore, v, low) {
  return tileCanvas(`o:${ore}:${v}:${low}`, (p) => {
    const c = ORE_KEY[ore] || ORE_KEY.tin, a = ORE_ART[ore] || ORE_ART.tin;
    const R = rng(strId(ore), v, 7);
    const yMax = low ? 8 : 14, bed = '#4a4061';   // the vein lies in a paler bed of rock, so dark ores read on dark stone
    const col = (ch) => (ch === 'x' ? c.x : ch === 'b' ? c.b : ch === 'h' ? c.h : ch === 't' ? c.t : null);
    if (a.band) {
      // banded iron: two rust stripes running up to the right, a dark edge under each and pale flecks
      for (let k = 0; k < a.n; k++) {
        const y0 = 4 + k * 5 + ri(R, 2);
        for (let x = 0; x < 16; x++) {
          const y = y0 + ((12 - x) >> 2);
          if (y < 1 || y + 2 >= yMax) continue;
          p.px(x, y - 1, bed); p.px(x, y, c.b); p.px(x, y + 1, c.b); p.px(x, y + 2, c.x); p.px(x, y + 3, bed);
          if (((x + k * 3) & 3) === 0) p.px(x, y, c.h);
        }
      }
      return;
    }
    if (a.seam) {
      // clay: one soft wavy seam across the rock
      let y = 3 + ri(R, Math.max(1, yMax - 8));
      for (let x = 0; x < 16; x++) { p.px(x, y - 1, c.x); p.px(x, y, c.b); p.px(x, y + 1, c.b); p.px(x, y + 2, c.x); if (x % 4 === 1) p.px(x, y, c.h); if (x % 5 === 4) y += R() < 0.5 ? -1 : 1; y = Math.max(2, Math.min(yMax - 4, y)); }
      return;
    }
    if (a.dust) {
      // gold: a scatter of bright flakes round the nuggets
      for (let k = 0; k < 9; k++) { const x = ri(R, 16), y = 1 + ri(R, yMax - 2); p.px(x, y, k % 3 ? c.b : c.h); }
    }
    const sp = a.sp, h = sp.length, w = sp[0].length;
    for (const [x0, y0] of oreSlots(a.n, w, h, yMax, R)) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sp[y][x] !== '.') { p.rect(x0 + x - 1, y0 + y, 3, 1, bed); p.vl(x0 + x, y0 + y - 1, 3, bed); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const cc = col(sp[y][x]); if (cc) p.px(x0 + x, y0 + y, cc); }
    }
  });
}

// ---- Mined floor, rubble, built floors ---------------------------------------------------------------------
const LOOKS = new Map(), look = (k, f) => LOOKS.get(k) || (LOOKS.set(k, f()), LOOKS.get(k));
/** Soft brown earth, tinted by the stone it was cut from: [shade, body, light, pebble]. */
const earthLook = (name) => look('e' + name, () => KIN.earth.map((c, k) => mix(c, rockLook(name).face[1], k === 3 ? 0.4 : 0.2)));
/** Large slabs in cool grey-violet with a little of their own stone: [joint, dark, body, light, edge]. */
const slabLook = (name) => look('s' + name, () => KIN.slab.map((c, k) => mix(c, rockLook(name).face[k ? 2 : 0], 0.2)));
const smoothLook = (name) => look('m' + name, () => KIN.slab.map((c, k) => mix(c, rockLook(name).face[k ? 2 : 1], 0.48)));
const roadLook = (name) => look('r' + name, () => KIN.slab.map((c, k) => mix(mix(c, KIN.sand[1], k ? 0.38 : 0.2), rockLook(name).face[2], 0.2)));
function floorCanvas(name, cell, rubble, v) {
  return tileCanvas(`f:${name}:${cell}:${rubble ? 1 : 0}:${v}`, (p) => {
    const r = earthLook(name), R = rng(strId(name), v, cell);
    field(p, cell, r, 211);
    if (!rubble) {
      if (v === 0) { const x = 2 + ri(R, 10), y = 3 + ri(R, 9); p.hl(x, y + 1, 3, r[0]); p.hl(x, y, 2, r[3]); }   // one pebble in four tiles
      return;
    }
    const f = rockLook(name).face;
    for (const [x, y, w] of [[2 + ri(R, 3), 2 + ri(R, 2), 5], [9 + ri(R, 2), 5 + ri(R, 3), 4], [4 + ri(R, 3), 10 + ri(R, 2), 4]]) {
      p.rect(x, y, w, 3, f[1]); p.hl(x + 1, y - 1, w - 2, f[2]); p.hl(x, y, w - 1, f[2]); p.hl(x, y + 3, w, KIN.shade); p.vl(x + w - 1, y + 1, 2, f[0]);
    }
  });
}

/**
 * Courses of boards, slabs or cobbles that run on across tiles: row (a world row number) is cut into pieces about per
 * px long, at cuts moved by up to jit px. Calls draw(cut, left, right) for the stretch of tile tx: cut = the px of the
 * joint inside the tile (0-15; -1 none), left and right = the pieces' tones 0-2. Pieces are never under 16 px (per - jit), so a
 * tile holds one joint at most.
 */
function course(tx, row, per, jit, seed, draw) {
  const x0 = tx * 16, at = (k) => k * per + ((hash2(k, row, seed) * jit) | 0), tone = (k) => (hash2(k, row, seed + 1) * 3) | 0;
  let k = Math.floor(x0 / per);
  while (at(k + 1) < x0) k++;
  while (at(k) >= x0) k--;
  const c = at(k + 1) - x0;
  if (c >= 16) draw(-1, tone(k), 0); else draw(c, tone(k), tone(k + 1));
}
const strip = (g, c, tx, ty, y, h) => g.drawImage(c, tx * T, ty * T + y * 2, T, h * 2);
/** Long warm boards, four to a tile, one joint every two or three tiles, a few specks of grain. */
function paintPlanks(g, tx, ty) {
  const r = KIN.plank;
  const h = 4;
  for (let b = 0; b < 4; b++) course(tx, ty * 4 + b, 38, 18, 71, (cut, a, z) => {
    const gr = (hash2(tx, ty * 4 + b, 73) * 4) | 0;
    strip(g, tileCanvas(`pl:${h}:${cut}:${a}:${z}:${gr}`, (p) => {
      const part = (x, w, t) => { const c = r[1 + t]; p.rect(x, 0, w, h - 1, c); p.hl(x, 0, w, mix(c, r[4], 0.5)); };
      if (cut < 0) part(0, 16, a); else { part(0, cut, a); part(cut, 16 - cut, z); p.vl(cut, 0, h - 1, r[0]); if (cut > 2) p.px(cut - 2, 2, mix(r[0], r[1], 0.4)); if (cut < 13) p.px(cut + 2, 2, mix(r[0], r[1], 0.4)); }
      const R = rng(31, gr + 2, cut + 2);
      for (let x = 0; x < 16; x++) if (x !== cut && R() < 0.268) p.px(x, 1 + ri(R, h - 2), mix(r[1], r[0], 0.3));
      p.hl(0, h - 1, 16, mix(r[0], r[1], 0.25));
    }, 16, h), tx, ty, b * h, h);
  });
}
/** Slabs a tile high: joints staggered by row. */
function paintSlabs(g, tx, ty, r, rk, per, jit, sheen) {
  course(tx, ty, per, jit, 81, (cut, a, z) => put(g, tileCanvas(`sl:${rk}:${cut}:${a}:${z}`, (p) => {
    const part = (x, w, t) => { const c = r[1 + t]; p.rect(x, 0, w, 15, c); p.hl(x, 0, w, mix(c, r[4], 0.8)); p.hl(x, 14, w, mix(c, r[0], 0.3)); if (sheen && w > 7) for (let k = 0; k < 4; k++) p.px(x + 5 - k, 4 + k, mix(c, r[4], 0.9)); };
    if (cut < 0) part(0, 16, a); else { part(0, cut, a); part(cut, 16 - cut, z); if (cut > 0) p.vl(cut - 1, 0, 15, mix(r[1 + a], r[0], 0.3)); p.vl(cut, 0, 15, r[0]); if (cut < 15) p.vl(cut + 1, 1, 13, mix(r[1 + z], r[4], 0.5)); }
    p.hl(0, 15, 16, r[0]);
  }), tx, ty));
}
/** Rounded cobbles, two courses to a tile; the stone that crosses the tile's edge always has the middle tone. */
function cobbleCanvas(r, rk, v) {
  return tileCanvas(`co:${rk}:${v}`, (p) => {
    const R = rng(91, v);
    p.rect(0, 0, 16, 16, mix(r[0], r[1], 0.25));
    const stone = (x, y, w, t) => { const c = r[1 + t]; p.rect(x, y, w, 7, c); p.hl(x, y, w, mix(c, r[4], 0.7)); p.hl(x, y + 6, w, mix(c, r[0], 0.3)); };
    stone(0, 0, 4, 1); stone(5, 0, 7, ri(R, 3)); stone(13, 0, 3, 1); stone(0, 8, 8, ri(R, 3)); stone(9, 8, 7, ri(R, 3));
  });
}
/** Brick laid flat: quiet courses, two tones. */
function brickCanvas(v) {
  return tileCanvas(`bk:${v}`, (p) => {
    const r = KIN.brickfloor, R = rng(41, v);
    p.rect(0, 0, 16, 16, r[0]);
    for (let y = 0; y < 16; y += 4) for (let x = (y & 4) ? -4 : 0; x < 16; x += 8) { const c = r[1 + ri(R, 3)], x0 = Math.max(0, x), w = Math.min(16, x + 7) - x0; p.rect(x0, y, w, 3, x < 0 || x > 8 ? r[2] : c); p.hl(x0, y, w, mix(r[2], r[4], 0.5)); }
  });
}

/** A bridge deck: cross boards with the dark water in the gaps. */
function deckCanvas() {
  return tileCanvas('dk', (p) => {
    const r = KIN.plank, b = [mix(r[2], '#a87850', 0.35), mix(r[3], '#a87850', 0.35)];
    p.rect(0, 0, 16, 16, KIN.bank[3]);
    for (let x = 0; x < 16; x += 4) { p.rect(x, 0, 3, 16, b[(x >> 2) & 1]); p.vl(x, 0, 16, mix(b[1], '#d8a468', 0.35)); p.px(x + 1, 2, r[0]); p.px(x + 1, 13, r[0]); }
  });
}
/** Carpet: one deep wine red with a faint woven figure, no border (it lies in any shape). */
function carpetCanvas() {
  return tileCanvas('cp', (p) => {
    const b = '#5a2b40', l = '#6b374a', d = '#50253a';
    p.rect(0, 0, 16, 16, b);
    for (let k = 0; k < 4; k++) { p.px(7 - k, 4 + k, l); p.px(8 + k, 4 + k, l); p.px(7 - k, 11 - k, l); p.px(8 + k, 11 - k, l); }
    p.rect(7, 7, 2, 2, l);
    for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) p.px(x, y, l);
    p.hl(1, 0, 2, d); p.hl(13, 0, 2, d); p.hl(1, 15, 2, d); p.hl(13, 15, 2, d);
  });
}

// ---- Surface ------------------------------------------------------------------------------------------------
// base colour and the fringe priority (a higher terrain creeps over a lower neighbour; 0 = none)
const SURF = [];
const sf = (t, base, pri) => { SURF[t] = { base, pri }; };
sf(TER.VOID, KIN.rock.unknown.top[1], 0); sf(TER.GRASS, KIN.grass[1], 8); sf(TER.MEADOW, KIN.meadow[1], 7); sf(TER.DIRT, KIN.dirt[1], 5);
sf(TER.SAND, KIN.sand[1], 3); sf(TER.RICH, KIN.rich[1], 6); sf(TER.MARSH, KIN.marsh[1], 4); sf(TER.SHALLOW, KIN.shallow[1], 2);
sf(TER.DEEP, KIN.deep[1], 1); sf(TER.ROCK, KIN.rock.granite.top[1], 0); sf(TER.ROUGH, KIN.earth[1], 0); sf(TER.RUBBLE, KIN.earth[1], 0);
sf(TER.MOSS, KIN.moss[1], 7); sf(TER.TILLED, KIN.tilled[1], 0); sf(TER.ICE, KIN.ice[1], 2); sf(TER.LAVA, PAL.ember1, 0);
// what may lie over the natural ground: grounds of the painter's own (no terrain id of the world), so a snowfield or the
// leaves under a wood end in the same wavy edge as any other ground
export const LEAVES = 29, SNOW = 30;
sf(LEAVES, KIN.litter[1], 9); sf(SNOW, KIN.snow[1], 10);
const isWater = (t) => t === TER.SHALLOW || t === TER.DEEP;

const TONES = [];
for (const [t, r] of [[TER.GRASS, KIN.grass], [TER.MEADOW, KIN.meadow], [TER.DIRT, KIN.dirt], [TER.SAND, KIN.sand], [TER.RICH, KIN.rich], [TER.MARSH, KIN.marsh], [TER.MOSS, KIN.moss], [TER.TILLED, KIN.tilled], [TER.ICE, KIN.ice], [TER.SHALLOW, KIN.shallow], [TER.DEEP, KIN.deep], [LEAVES, KIN.litter], [SNOW, KIN.snow]]) TONES[t] = r;
/** The quiet ground itself: slice v (0-63) of the noise in three close tones r. */
function drawSurface(p, t, v, r = TONES[t]) {
  if (t === TER.LAVA) { field(p, v, [PAL.ember0, PAL.ember1, PAL.orange], 77, false, 0, 16, 0.42, 0.6); return; }
  if (!r) { p.rect(0, 0, 16, 16, KIN.rock.unknown.top[1]); return; }
  field(p, v, r, t * 31, isWater(t));
  if (t !== TER.ICE && t !== SNOW) { const R = rng(t, v, 91), n = isWater(t) ? 8 : 20; for (let k = 0; k < n; k++) p.px(ri(R, 16), ri(R, 16), k % 4 ? mix(r[1], r[0], isWater(t) ? 0.6 : 0.9) : mix(r[1], r[3], isWater(t) ? 0.3 : 0.45)); }
  if (t === TER.TILLED) for (let k = 0; k < 4; k++) { p.hl(0, k * 4, 16, r[2]); p.hl(0, k * 4 + 3, 16, r[0]); }
}
// What grows or lies on it: a small mark on some tiles only (share of the tiles, painter), so open ground stays calm.
const blades = (p, x, y, r) => { p.px(x, y, r[3]); p.px(x + 2, y - 1, r[3]); p.px(x + 4, y, r[3]); p.hl(x, y + 1, 5, r[2]); p.hl(x + 1, y + 2, 3, r[0]); };
const DECO = [];
DECO[TER.GRASS] = [0.2, (p, R, r) => blades(p, 2 + ri(R, 8), 4 + ri(R, 8), r)];
DECO[TER.MOSS] = [0.22, (p, R, r) => blades(p, 2 + ri(R, 8), 4 + ri(R, 8), r)];
DECO[TER.MEADOW] = [0.42, (p, R, r, k) => { const c = ['#e8c766', '#efe6d8', '#d8808c', '#a99ae0'][k & 3], x = 2 + ri(R, 6), y = 3 + ri(R, 5); for (const [dx, dy] of [[0, 0], [5, 2], [2, 5]]) { p.px(x + dx, y + dy, c); p.px(x + dx + 1, y + dy, c); p.px(x + dx, y + dy + 1, r[0]); } }];
DECO[TER.DIRT] = [0.16, (p, R, r) => { const x = 3 + ri(R, 8), y = 4 + ri(R, 8); p.hl(x, y, 3, r[3]); p.hl(x, y + 1, 4, r[0]); }];
DECO[TER.RICH] = [0.14, (p, R, r) => { const x = 3 + ri(R, 8), y = 4 + ri(R, 8); p.hl(x, y, 2, r[3]); p.hl(x, y + 1, 3, r[0]); }];
DECO[TER.SAND] = [0.16, (p, R, r) => { const x = 2 + ri(R, 5), y = 3 + ri(R, 9); p.hl(x, y, 6, r[3]); p.hl(x + 2, y + 1, 6, r[0]); }];
DECO[TER.MARSH] = [0.4, (p, R, r) => { const x = 2 + ri(R, 5), y = 6 + ri(R, 6); p.hl(x + 1, y, 5, KIN.shallow[1]); p.hl(x, y + 1, 7, KIN.shallow[0]); p.vl(x + 5, y - 4, 4, r[3]); p.vl(x + 7, y - 3, 4, r[3]); p.px(x + 5, y - 5, KIN.dirt[3]); }];
DECO[TER.SHALLOW] = [0.2, (p, R, r) => { const x = 1 + ri(R, 6), y = 3 + ri(R, 10); p.hl(x, y, 6, mix(r[2], r[3], 0.3)); p.hl(x + 3, y + 1, 4, r[0]); }];
DECO[TER.DEEP] = [0.16, (p, R, r) => { const x = 1 + ri(R, 6), y = 3 + ri(R, 10); p.hl(x, y, 6, mix(r[2], r[3], 0.35)); }];
DECO[TER.ICE] = [0.3, (p, R, r) => { const x = 2 + ri(R, 4), y = 4 + ri(R, 5); p.hl(x, y, 5, r[3]); p.px(x + 5, y + 1, r[3]); p.hl(x + 6, y + 2, 3, r[3]); }];
DECO[TER.LAVA] = [0.4, (p, R) => { const x = 2 + ri(R, 8), y = 3 + ri(R, 9); p.hl(x, y, 4, PAL.gold); p.hl(x + 1, y + 1, 2, PAL.flame); }];
// snow: tips of the dry grass under it here and there, else a low drift
DECO[SNOW] = [0.2, (p, R, r, k) => { const x = 2 + ri(R, 7), y = 4 + ri(R, 8); if (k & 1) { p.hl(x + 1, y, 6, r[3]); p.hl(x, y + 1, 8, r[0]); } else { for (const [dx, h] of [[0, 2], [2, 3], [4, 2]]) p.vl(x + dx, y - h, h, '#8b8a63'); p.hl(x, y, 5, r[0]); } }];
const leaf = (p, x, y, c, d) => { p.hl(x, y, 2, c); p.px(x + 1, y + 1, d); };
DECO[LEAVES] = [0.75, (p, R, r) => { for (const [dx, dy] of [[1, 2], [9, 5], [4, 11]]) leaf(p, dx + ri(R, 4), dy + ri(R, 3), ri(R, 3) ? r[3] : '#b5613a', r[0]); }];
const decoCanvas = (t, k, set) => tileCanvas(`d:${groundLook(t, set).key}${t}:${k}`, (p) => DECO[t][1](p, rng(t, k, 17), tonesOf(t, set), k));
/** One or two leaves blown out over the open green (Ashfall). */
const strayCanvas = (k) => tileCanvas(`d:stray:${k}`, (p) => { const R = rng(k, 5, 23); for (let n = 0; n < 1 + (k & 1); n++) leaf(p, 1 + ri(R, 12), 2 + ri(R, 11), k & 2 ? KIN.litter[3] : '#b5613a', KIN.litter[0]); });
// ---- Biome ground sets (W2.5, EMBERCROWN-WORLD.md 7.2 item 4) ---------------------------------------------
// A hold founded in a world region paints its surface with the region biome's set: the palette id of
// js/data/realm/biomes.js read from s.realm.embark.biome (3.6). The 4 biomes of today (greenvale, elderwood,
// ruins, ashlands) and every hold with no world keep the default set: their tiles and cache keys are unchanged.
// A set gives a few soft terrains its own tones; the rest keep the default's, and the
// fringe priorities stay the same (only the texture changes, never what creeps over what).
/** set id -> { terrain id -> its four tones [shade, body, light, mark] }: the same quiet ground in the region's own colours. */
const SETS = {
  fen: {
    [TER.GRASS]: ['#3d5238', '#45593b', '#4e6340', '#7f8f4c'], [TER.MEADOW]: ['#566438', '#62703d', '#6d7a44', '#a08a55'],
    [TER.DIRT]: ['#3e2e33', '#493639', '#54403f', '#6d554a'], [TER.RICH]: ['#382a30', '#423136', '#4c393b', '#65503f'], [TER.MARSH]: ['#33493a', '#3a503d', '#425841', '#8a9150'],
  },
  moor: { [TER.GRASS]: ['#454f3c', '#4d573f', '#575f45', '#8a5a76'], [TER.MEADOW]: ['#5b3f55', '#66475d', '#714f66', '#b0748f'], [TER.DIRT]: ['#4a3a3a', '#544241', '#5f4b48', '#7d6a66'] },
  taiga: { [TER.GRASS]: ['#2f5049', '#36584d', '#3f6152', '#6f8a5c'], [TER.MEADOW]: ['#41604a', '#4a6a4d', '#547351', '#93809e'], [TER.DIRT]: ['#51403a', '#5b4940', '#665248', '#8d7256'] },
  tundra: {
    [TER.GRASS]: ['#66707f', '#717c89', '#7d8893', '#8f9a63'], [TER.MEADOW]: ['#7d8795', '#89939f', '#959fa9', '#cfd9dd'],
    [TER.DIRT]: ['#554a50', '#605359', '#6b5d62', '#a5b0ba'], [TER.SAND]: ['#868f9c', '#929ba6', '#9ea7b0', '#cdd7db'],
  },
  saltflat: { [TER.SAND]: ['#b5b4b4', '#c2c0bd', '#cecbc5', '#e6e2d6'], [TER.DIRT]: ['#98775c', '#a58264', '#b18e6d', '#c9a981'], [TER.GRASS]: ['#957a58', '#a28561', '#ae916a', '#8a9550'] },
  redscar: { [TER.DIRT]: ['#74433a', '#804b3e', '#8b5443', '#a56c50'], [TER.SAND]: ['#a06a4c', '#ad7553', '#b9805b', '#d29a6c'], [TER.GRASS]: ['#7a5240', '#865b45', '#91654b', '#7f8a4c'] },
  shore: { [TER.SAND]: ['#c09e78', '#cdab82', '#d8b78d', '#ead3a9'], [TER.GRASS]: ['#a99263', '#b59e6b', '#c0a974', '#74924f'], [TER.MARSH]: ['#3e5a48', '#45624c', '#4e6b50', '#9aa468'] },
  highcrag: { [TER.GRASS]: ['#5f7f4b', '#698a4f', '#749455', '#a3ad66'], [TER.MEADOW]: ['#6a8a50', '#759555', '#80a05b', '#b49ccb'], [TER.DIRT]: ['#62606d', '#6d6b77', '#787682', '#918f99'] },
};
// The seasons move the greens of whatever set the hold has a little: Highsun dries them, Ashfall turns them tawny, and
// Deepcold before the snow leaves them dull. season -> { terrain id -> [colour, share] }; Thaw is the plain look.
const DRY = '#a8964a', TAWNY = '#96713a', DULL = '#75705c';
const SEASON_TINT = [null,
  { [TER.GRASS]: [DRY, 0.2], [TER.MEADOW]: [DRY, 0.24], [TER.MOSS]: [DRY, 0.08], [TER.MARSH]: [DRY, 0.1] },
  { [TER.GRASS]: [TAWNY, 0.34], [TER.MEADOW]: [TAWNY, 0.42], [TER.MOSS]: [TAWNY, 0.18], [TER.MARSH]: [TAWNY, 0.24] },
  { [TER.GRASS]: [DULL, 0.46], [TER.MEADOW]: [DULL, 0.5], [TER.MOSS]: [DULL, 0.3], [TER.MARSH]: [DULL, 0.36], [TER.DIRT]: [DULL, 0.16], [TER.RICH]: [DULL, 0.14], [TER.SAND]: [DULL, 0.16] },
];
/** A ground set as it looks in a season: 'fen' in Ashfall is 'fen~2'. */
const seasonSet = (set, season) => (season ? `${set}~${season}` : set);
const LOOK0 = { key: '', row: null }, GLOOK = new Map();
/** How terrain t looks in a (season's) set: the part of its cache key, and its own tones where it does not keep the default's. */
function groundLook(t, set) {
  if (set === 'default') return LOOK0;
  const id = set + ':' + t; let r = GLOOK.get(id);
  if (r) return r;
  const [base, se] = set.split('~'), own = SETS[base] && SETS[base][t], tint = se && SEASON_TINT[se][t];
  if (tint && TONES[t]) r = { key: set + ':', row: (own || TONES[t]).map((c) => mix(c, tint[0], tint[1])) };
  else r = own ? { key: base + ':', row: own } : LOOK0;
  GLOOK.set(id, r);
  return r;
}
/** The four tones of terrain t in a ground set. */
const tonesOf = (t, set) => groundLook(t, set).row || TONES[t] || KIN.earth;
/** The ground set ids (the default first): the contact sheet and render-check --scene=biomes draw them all. */
export const GROUND_SET_IDS = Object.freeze(['default', ...Object.keys(SETS)]);
/** The terrains a set repaints (in TER order). */
export const groundSetTerrains = (set) => (SETS[set] ? Object.keys(SETS[set]).map(Number) : []);
let BIOME_PAL = null; // realm biome index -> palette id (built on first use from js/data/realm/biomes.js)
/** The ground set of a hold: s.realm.embark.biome (an id or a realm biome index; 3.6), else 'default'. */
export function groundSetOf(s) {
  const e = s && s.realm && s.realm.embark, b = e ? e.biome : undefined;
  if (b === undefined || b === null) return 'default';
  if (typeof b === 'number') { const row = BIOME_PAL && BIOME_PAL[b]; return row && SETS[row] ? row : 'default'; }
  return SETS[b] ? b : 'default';
}
/** Install the realm biome table (index -> palette id) so a numeric s.realm.embark.biome resolves; art/atlas.js calls it. */
export function setBiomePalettes(list) { BIOME_PAL = list ? list.map((r) => r.palette) : null; }
const surfCanvas = (t, v, set = 'default', wet = false, mud = 0) => {
  const { key, row } = groundLook(t, set);
  // W7.2: Thaw mud is baked into its own surface variant (one drawImage per tile, as a dry tile)
  if (mud) return tileCanvas(`${key}m${mud}:${wet ? 1 : 0}:${t}:${v}`, (p, g) => { g.drawImage(surfCanvas(t, v, set, wet), 0, 0); g.drawImage(mudCanvas(mud - 1), 0, 0); });
  if (wet) return tileCanvas(`${key}w:${t}:${v}`, (p, g) => wetten(g, surfCanvas(t, v, set)));
  return tileCanvas(`${key}s:${t}:${v}`, (p) => drawSurface(p, t, v, row || undefined));
};

// ---- Ground transitions (W7.2, EMBERCROWN-WORLD.md 7.2 item 10) -----------------------------------------------
// Every soft ground creeps over a lower neighbour to a wavy depth of 2-7 px that runs on from tile to tile, with one
// darker line at its edge (over water: a bank of earth and broken foam); two fringes that meet round their corner off, and
// a diagonal neighbour that no edge fringe reaches creeps in at the corner. Equal priorities break by terrain id (moss
// and meadow, ground-set twins), so two unlike grounds always have one side that blends. Wet ground (look bit 1: rain, a storm, a fog
// front) paints every pixel a step darker; in Thaw (look bit 2) soil carries hashed mud patches.
/** Fringe order of terrain t (0: never creeps); higher creeps over lower, ties broken by the terrain id. */
const EPT = new Uint16Array(256);
for (let t = 0; t < SURF.length; t++) if (SURF[t] && SURF[t].pri) EPT[t] = SURF[t].pri * 32 + t;
const EP = (t) => EPT[t];
const WET_GROUND = new Uint8Array(32);
for (const t of [TER.GRASS, TER.MEADOW, TER.DIRT, TER.RICH, TER.MARSH, TER.MOSS, TER.SAND, TER.TILLED, LEAVES]) WET_GROUND[t] = 1;
const MUD_SOIL = new Uint8Array(32);
MUD_SOIL[TER.DIRT] = 4; MUD_SOIL[TER.RICH] = 4; MUD_SOIL[TER.TILLED] = 3; MUD_SOIL[TER.GRASS] = 1; MUD_SOIL[TER.MEADOW] = 1; MUD_SOIL[TER.MARSH] = 3;
/** Paint src into g as wet ground: every pixel a step darker and cooler (baked once per tile canvas). */
function wetten(g, src) {
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, 16, 16), d = img.data;
  for (let o = 0; o < d.length; o += 4) { d[o] = d[o] * 0.78; d[o + 1] = d[o + 1] * 0.82; d[o + 2] = d[o + 2] * 0.92; }
  g.putImageData(img, 0, 0);
}
// How deep a fringe reaches at px c along the world edge: a slow wave that repeats with the noise, so it runs on from tile
// to tile. kind 0: land over land, 1: land over water, 2: shallow water over deep, 3: ice over water.
const REACH = [[2, 5.6], [2, 5.2], [3, 6.5], [2, 5.2]];
const depthAt = (c, seed, kind) => REACH[kind][0] + ((vn(((c % PX) + PX) % PX, 3, 8, 8, seed + 600) * REACH[kind][1]) | 0);
const kindOf = (t, water) => (water ? (t === TER.ICE ? 3 : 1) : isWater(t) ? 2 : 0);
const SHADES = [0.4, 0.28, 0.17, 0.09, 0.04].map((a) => shadeOf(a));
function shadeOf(a) { const [r, g, b] = rgbOf(KIN.shade); return `rgba(${r},${g},${b},${a})`; }

/**
 * Terrain `t` creeping in from side `side` (0 N, 1 E, 2 S, 3 W): its own ground to a wavy depth with one darker line at its
 * edge; over water the line is a bank of earth (two px high where we see its face, one elsewhere) with broken foam.
 */
function fringeCanvas(t, side, cell, water, set = 'default', wet = false) {
  const sk = groundLook(t, set).key, kind = kindOf(t, water);
  return tileCanvas(`fr:${sk}${t}:${side}:${cell}:${kind}${wet ? ':w' : ''}`, (p, g) => {
    const along = side & 1 ? (cell >> 3) * 16 : (cell & 7) * 16, depth = [];
    for (let i = 0; i < 16; i++) depth.push(depthAt(along + i, side, kind));
    const dot = (i, k, c) => { if (k > 15) return; if (side === 0) p.px(i, k, c); else if (side === 2) p.px(i, 15 - k, c); else if (side === 3) p.px(k, i, c); else p.px(15 - k, i, c); };
    for (let i = 0; i < 16; i++) for (let k = 0; k < depth[i]; k++) dot(i, k, '#000000');
    g.globalCompositeOperation = 'source-in';
    g.drawImage(surfCanvas(t, cell, set, wet), 0, 0);
    g.globalCompositeOperation = 'source-over';
    p.fs = null;
    for (let i = 0; i < 16; i++) edgeOf(t, kind, side === 0, along + i, depth[i], (k, c) => dot(i, k, c), set);
  });
}
/** What lies past the end of a fringe of depth d (k counts px in from the tile's edge). */
function edgeOf(t, kind, face, c, d, put1, set) {
  if (kind === 2) return;
  if (kind === 0) { put1(d - 1, tonesOf(t, set)[0]); put1(d, SHADES[2]); return; }
  if (kind === 3) { put1(d - 1, KIN.ice[3]); put1(d, KIN.ice[0]); put1(d + 1, KIN.deep[0]); return; }   // a pale rim, and the dark water under it
  const b = KIN.bank, foam = vn(c % PX, 9, 4, 8, 650) > 0.42;
  if (face) { put1(d, b[1]); put1(d + 1, b[0]); put1(d + 2, b[3]); put1(d + 3, foam ? b[2] : b[3]); } else { put1(d, b[0]); put1(d + 1, foam ? b[2] : b[3]); }
}
/** Terrain `t` creeping in at corner c (0 NE, 1 SE, 2 SW, 3 NW) from a diagonal neighbour: a quarter round that meets the two fringes beside it (rx, ry). */
function cornerCanvas(t, c, cell, rx, ry, water, set = 'default', wet = false) {
  const sk = groundLook(t, set).key, kind = kindOf(t, water);
  return tileCanvas(`frc:${sk}${t}:${c}:${cell}:${rx}:${ry}:${kind}${wet ? ':w' : ''}`, (p, g) => {
    const east = c < 2, south = c === 1 || c === 2, X = (dx) => (east ? 15 - dx : dx), Y = (dy) => (south ? 15 - dy : dy);
    const inside = (dx, dy, m) => ((dx + 0.5) / (rx + m)) ** 2 + ((dy + 0.5) / (ry + m)) ** 2 <= 1;
    for (let dy = 0; dy < 14; dy++) for (let dx = 0; dx < 14; dx++) if (inside(dx, dy, 0.3)) p.px(X(dx), Y(dy), '#000000');
    g.globalCompositeOperation = 'source-in';
    g.drawImage(surfCanvas(t, cell, set, wet), 0, 0);
    g.globalCompositeOperation = 'source-over';
    p.fs = null;
    if (kind === 2) return;
    for (let dy = 0; dy < 14; dy++) for (let dx = 0; dx < 14; dx++) {
      if (inside(dx, dy, 0.3)) { if (kind === 0 && !inside(dx, dy, -0.7)) p.px(X(dx), Y(dy), tonesOf(t, set)[0]); continue; }
      if (kind === 0) { if (inside(dx, dy, 1.3)) p.px(X(dx), Y(dy), SHADES[2]); } else if (kind === 3) { if (inside(dx, dy, 1.3)) p.px(X(dx), Y(dy), KIN.ice[0]); else if (inside(dx, dy, 2.3)) p.px(X(dx), Y(dy), KIN.deep[0]); } else if (inside(dx, dy, 1.3)) p.px(X(dx), Y(dy), KIN.bank[south ? 0 : 1]); else if (inside(dx, dy, 2.3)) p.px(X(dx), Y(dy), KIN.bank[south ? 2 : 0]); else if (!south && inside(dx, dy, 3.3)) p.px(X(dx), Y(dy), KIN.bank[2]);
    }
  });
}
/** Where two fringes of land meet at corner c (depths rx from the side, ry from top or bottom): the land rounds the corner off instead of leaving a square one. */
const ROUND = [6, 7, 9, 7];
function bayCanvas(t, c, cell, rx, ry, water, set = 'default', wet = false) {
  const sk = groundLook(t, set).key, kind = kindOf(t, water);
  return tileCanvas(`bay:${sk}${t}:${c}:${cell}:${rx}:${ry}:${kind}${wet ? ':w' : ''}`, (p, g) => {
    const east = c < 2, south = c === 1 || c === 2, X = (dx) => (east ? 15 - dx : dx), Y = (dy) => (south ? 15 - dy : dy), R = ROUND[kind], MX = Math.min(16, rx + R), MY = Math.min(16, ry + R);
    // how far a px lies past the shore: > 0 land, else open
    const past = (dx, dy) => (dx < rx || dy < ry ? 9 : Math.sqrt((rx + R - dx - 0.5) ** 2 + (ry + R - dy - 0.5) ** 2) - R);
    for (let dy = 0; dy < MY; dy++) for (let dx = 0; dx < MX; dx++) if (past(dx, dy) > 0) p.px(X(dx), Y(dy), '#000000');
    g.globalCompositeOperation = 'source-in';
    g.drawImage(surfCanvas(t, cell, set, wet), 0, 0);
    g.globalCompositeOperation = 'source-over';
    p.fs = null;
    if (kind === 2) return;
    for (let dy = ry; dy < MY; dy++) for (let dx = rx; dx < MX; dx++) {
      const d = past(dx, dy);
      if (kind === 0) { if (d > 0 && d <= 1) p.px(X(dx), Y(dy), tonesOf(t, set)[0]); else if (d <= 0 && d > -1) p.px(X(dx), Y(dy), SHADES[2]); continue; }
      const b = KIN.bank, k = kind === 3 ? [KIN.ice[0], KIN.deep[0]] : south ? [b[0], b[2]] : [b[1], b[0], b[3], b[2]], n = d > 0 ? -1 : Math.floor(-d);
      if (n >= 0 && n < k.length) p.px(X(dx), Y(dy), k[n]);
    }
  });
}
/** The bank where water meets a floor, rock or dug ground (side as the fringe; those never creep). */
function bankCanvas(side, cell) {
  return tileCanvas(`bnk:${side}:${cell}`, (p) => {
    const along = side & 1 ? (cell >> 3) * 16 : (cell & 7) * 16;
    for (let i = 0; i < 16; i++) edgeOf(0, 1, side === 0, along + i, 0, (k, c) => { if (side === 0) p.px(i, k, c); else if (side === 2) p.px(i, 15 - k, c); else if (side === 3) p.px(k, i, c); else p.px(15 - k, i, c); });
  });
}
/** Thaw mud on soil: the ground goes soft and dark in a low patch, with a wet gleam (4 shapes). */
function mudCanvas(k) {
  return tileCanvas(`mud:${k}`, (p) => {
    const R = rng(k, 0, 311), cx = 6 + ri(R, 4), cy = 6 + ri(R, 4), rx = 4 + R() * 1.6, ry = 2.2 + R() * 1.2;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const e = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
      if (e <= 1) p.px(x, y, 'rgba(66,46,40,0.5)'); else if (e <= 1.5) p.px(x, y, 'rgba(66,46,40,0.24)');
    }
    p.hl(cx - 2, cy - 1, 3, 'rgba(178,205,209,0.3)');
  });
}
/**
 * Paint one surface tile (any terrain but natural rock and mined floor) with the fringes of its
 * higher neighbours (edges, then uncovered corners). s: the colony (reads s.L.terrain only).
 * look: bit 1 wet ground (one ramp step darker), bit 2 Thaw mud on soil, + 4 x season (0-3); 0 (the default) is dry Thaw.
 * lies(x, y): SNOW or LEAVES where one lies over the ground of that tile, else 0; null: nothing lies anywhere.
 */
export function paintSurfaceTile(g, s, tx, ty, detail = true, look = 0, lies = null) {
  const over = lies ? lies(tx, ty) : 0, t = over || s.L.terrain[ty * W + tx], se = look >> 2;
  const cell = cellOf(tx, ty), set = seasonSet(groundSetOf(s), se), wet = (look & 1) === 1 && WET_GROUND[t] === 1;
  let mud = 0;
  if ((look & 2) && MUD_SOIL[t]) { const h = hash2(tx, ty, 307); if (h * 24 < MUD_SOIL[t]) mud = 1 + ((h * 256) & 3); }
  put(g, surfCanvas(SURF[t] ? t : TER.VOID, cell, set, wet, mud), tx, ty);
  if (!detail) return;
  if (DECO[t]) { const h = hash2(tx, ty, 333); if (h < DECO[t][0]) put(g, decoCanvas(t, ((h * 4096) | 0) & 7, set), tx, ty); }
  if (se === 2 && (t === TER.GRASS || t === TER.MEADOW || t === TER.MOSS)) { const h = hash2(tx, ty, 371); if (h < 0.14) put(g, strayCanvas(((h * 4096) | 0) & 7), tx, ty); }
  creep(g, s, tx, ty, t, cell, set, look, lies);
}
/** What creeps onto a tile that is painted elsewhere (dug ground under the open sky): only what lies over the ground does. */
export function paintCreep(g, s, tx, ty, look, lies) { creep(g, s, tx, ty, s.L.terrain[ty * W + tx], cellOf(tx, ty), seasonSet(groundSetOf(s), look >> 2), look, lies); }
/** The fringes of the higher neighbours of a tile of ground t. */
function creep(g, s, tx, ty, t, cell, set, look, lies) {
  const me = EP(t) || (lies ? EP(LEAVES) : 0);   // tilled rows, dug ground and lava take no fringe but the snow's
  if (!me) return;
  const wat = isWater(t), T0 = s.L.terrain, wl = look & 1;
  const at = (x, y) => (lies && lies(x, y)) || T0[y * W + x];
  const n = ty > 0 ? at(tx, ty - 1) : -1, e = tx < W - 1 ? at(tx + 1, ty) : -1, so = ty < H - 1 ? at(tx, ty + 1) : -1, w = tx > 0 ? at(tx - 1, ty) : -1;
  const pn = n < 0 ? 0 : EP(n), pe = e < 0 ? 0 : EP(e), ps = so < 0 ? 0 : EP(so), pw = w < 0 ? 0 : EP(w);
  const side = (u, pu, d) => {
    if (pu > me) put(g, fringeCanvas(u, d, cell, wat && !isWater(u), set, wl && WET_GROUND[u] === 1), tx, ty);
    else if (wat && u >= 0 && !pu && u !== TER.ICE && u !== TER.LAVA && u !== TER.AIR) put(g, bankCanvas(d, cell), tx, ty);
  };
  side(e, pe, 1); side(w, pw, 3); side(so, ps, 2); side(n, pn, 0);
  // where two of them meet the corner is rounded off
  for (let c = 0; c < 4; c++) {
    const u1 = c < 2 ? e : w, p1 = c < 2 ? pe : pw, south = c === 1 || c === 2, u2 = south ? so : n, p2 = south ? ps : pn;
    if (p1 <= me || p2 <= me || isWater(u1) !== isWater(u2)) continue;
    const u = p1 >= p2 ? u1 : u2, water = wat && !isWater(u), k = kindOf(u, water);
    const rx = depthAt(south ? ty * 16 + 15 : ty * 16, c < 2 ? 1 : 3, k), ry = depthAt(c < 2 ? tx * 16 + 15 : tx * 16, south ? 2 : 0, k);
    put(g, bayCanvas(u, c, cell, rx, ry, water, set, wl && WET_GROUND[u] === 1), tx, ty);
  }
  // corners: a higher diagonal neighbour that neither edge neighbour reaches as high
  for (let c = 0; c < 4; c++) {
    const dx = c < 2 ? 1 : -1, dy = c === 1 || c === 2 ? 1 : -1, nx = tx + dx, ny = ty + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const u = at(nx, ny), pu = EP(u);
    if (pu <= me || (dy < 0 ? pn : ps) >= pu || (dx > 0 ? pe : pw) >= pu) continue;
    if (wat && !isWater(u) && ((dy < 0 ? pn : ps) > me || (dx > 0 ? pe : pw) > me)) continue;   // a shore stands between
    const water = wat && !isWater(u), k = kindOf(u, water);
    const rx = depthAt(dy < 0 ? ty * 16 - 1 : ty * 16 + 16, dx > 0 ? 1 : 3, k), ry = depthAt(dx > 0 ? tx * 16 + 16 : tx * 16 - 1, dy < 0 ? 0 : 2, k);
    put(g, cornerCanvas(u, c, cell, rx, ry, water, set, wl && WET_GROUND[u] === 1), tx, ty);
  }
}
/** The soft shade rock casts on the open tile beside it. mask: rock to the N 1, E 2, W 8 (north: the foot of its face). */
export function paintShadowN(g, tx, ty, mask = 1) {
  put(g, tileCanvas(`sh:${mask}`, (p) => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let k = 9;
      if (mask & 1) k = Math.min(k, y); if (mask & 8) k = Math.min(k, x + 2); if (mask & 2) k = Math.min(k, 17 - x);
      if (k < 5) p.px(x, y, SHADES[k]);
    }
  }), tx, ty);
}
/** Blight: a violet veil (v = the blight layer value, 0-255). edge: sides and corners whose neighbour is clean (N 1, E 2, S 4,
 *  W 8, NE 16, SE 32, SW 64, NW 128): there the veil ends in a wavy, softening edge. */
export function paintBlight(g, tx, ty, v, edge = 0) {
  const lv = v > 300 ? 3 : v > 120 ? 2 : 1, cell = cellOf(tx, ty);
  put(g, tileCanvas(`bl:${lv}:${cell}:${edge}`, (p) => {
    const a = 0.14 + lv * 0.09, ox = (cell & 7) * 16, oy = (cell >> 3) * 16, N = noiseOf(501, false);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      let d = 16;
      const w = depthAt(ox + x, 5, 0), h = depthAt(oy + y, 6, 0);
      if (edge & 1) d = Math.min(d, y - w); if (edge & 4) d = Math.min(d, 15 - y - w); if (edge & 8) d = Math.min(d, x - h); if (edge & 2) d = Math.min(d, 15 - x - h);
      if (edge & 16) d = Math.min(d, Math.hypot(15 - x, y) - 5); if (edge & 32) d = Math.min(d, Math.hypot(15 - x, 15 - y) - 5); if (edge & 64) d = Math.min(d, Math.hypot(x, 15 - y) - 5); if (edge & 128) d = Math.min(d, Math.hypot(x, y) - 5);
      if (d < 0) continue;
      const n = N[(y + oy) * PX + x + ox], k = (d < 1 ? 0.35 : d < 3 ? 0.7 : 1) * (n < 0.37 ? a + 0.05 : a);
      p.px(x, y, `rgba(66,34,86,${k.toFixed(3)})`);
    }
  }), tx, ty);
}
/** Water shimmer (drawn per frame over visible water): frame 0 or 1. */
export function paintShimmer(g, tx, ty, frame) {
  const h = hash2(tx, ty, 905);
  if (h > 0.22) return;                                  // about one tile in five glints
  const k = (frame + ((h * 997) | 0)) & 7;               // each in its own time: grows, slides on, fades
  if (k > 2) return;
  const v = ((h * 4096) | 0) & 3, key = skey('wv', v * 3 + k), hit = tilePeek(key);
  if (hit) { put(g, hit, tx, ty); return; }
  put(g, tileCanvas(key, (p) => { const x = 2 + v * 2, y = 4 + ((v * 5) % 9), c = KIN.shallow[3]; if (k === 1) { p.hl(x, y, 6, c); p.hl(x + 3, y + 1, 5, mix(c, KIN.shallow[1], 0.5)); } else p.hl(x + (k ? 5 : 0), y, 3, mix(c, KIN.shallow[1], 0.35)); }), tx, ty);
}

// ---- Water and magma of the fluid layer (render/fluids.js draws them every frame, from baked slices of the same quiet noise) ---
// The bakes are functions of their own, so a frame that finds its tile makes no closure.
const have = (g, key, tx, ty) => { const c = tilePeek(key); if (c) put(g, c, tx, ty); return !!c; };
/** Px k in from side d of a tile (0 N, 1 E, 2 S, 3 W), i along it. */
const rimPx = (p, d, i, k, c) => { if (d === 0) p.px(i, k, c); else if (d === 2) p.px(i, 15 - k, c); else if (d === 3) p.px(k, i, c); else p.px(15 - k, i, c); };
const bakeRipple = (key, cell) => tileCanvas(key, (p) => {
  const N = noiseOf(TER.DEEP * 31, true);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const n = N[(y + (cell >> 3) * 16) * PX + x + (cell & 7) * 16]; if (n < 0.37) p.px(x, y, 'rgba(16,32,54,0.22)'); else if (n > 0.66) p.px(x, y, 'rgba(120,176,190,0.16)'); }
});
const bakeFoam = (key, d, along) => tileCanvas(key, (p) => {
  for (let i = 0; i < 16; i++) { const c = along * 16 + i; rimPx(p, d, i, depthAt(c, 7 + d, 0) >> 1, vn(c, 9, 4, 8, 650) > 0.4 ? 'rgba(188,209,211,0.6)' : 'rgba(188,209,211,0.2)'); }
});
const bakeDeeper = (key, d, along, colour) => tileCanvas(key, (p) => {
  for (let i = 0; i < 16; i++) for (let k = 0, w = depthAt(along * 16 + i, 5 + d, 2) - 2; k < w; k++) rimPx(p, d, i, k, colour);
});
const MAGMA = [['#8f3420', '#b8481f', '#dc6a26'], ['#b8461e', '#de6c25', '#f39a3a'], ['#d4601f', '#f08a30', '#fbb950']];
const bakeMagma = (key, cell, band, pulse) => tileCanvas(key, (p) => field(p, cell, MAGMA[band], 77, false, 0, 16, 0.4 - pulse * 0.02, 0.6 - pulse * 0.03));
const bakeCrust = (key, d, along) => tileCanvas(key, (p) => {
  for (let i = 0; i < 16; i++) { const w = 1 + (depthAt(along * 16 + i, 11 + d, 0) >> 1); for (let k = 0; k <= w; k++) rimPx(p, d, i, k, k === w ? '#8f3420' : '#4a2224'); }
});
/** Low light and dark ripples over a water tile (the colour and depth are the caller's fill). */
export function paintRipple(g, tx, ty) { const c = cellOf(tx, ty), key = skey('fl:rip', c); if (!have(g, key, tx, ty)) put(g, bakeRipple(key, c), tx, ty); }
/** The broken line of foam where the water of a tile ends at dry ground on side d (0 N, 1 E, 2 S, 3 W). */
export function paintFoam(g, tx, ty, d) { const a = d & 1 ? ty & 7 : tx & 7, key = skey('fl:foam', d * 8 + a); if (!have(g, key, tx, ty)) put(g, bakeFoam(key, d, a), tx, ty); }
/** Where the water on side d is deeper: it reaches a little way into this tile, in a slow wave, so the edge of the deep is
 *  no row of squares. step: a number for the pair of depths, colour: what turns the one into the other. */
export function paintDeeper(g, tx, ty, d, step, colour) { const a = d & 1 ? ty & 7 : tx & 7, key = skey('fl:deep', (step * 4 + d) * 8 + a); if (!have(g, key, tx, ty)) put(g, bakeDeeper(key, d, a, colour), tx, ty); }
/** Magma: slow bright veins in a darker skin. band 0-2 (shallow .. deep), pulse 0-2 (the veins breathe). */
export function paintMagma(g, tx, ty, band, pulse) { const c = cellOf(tx, ty), key = skey('fl:mag', (band * 3 + pulse) * 64 + c); if (!have(g, key, tx, ty)) put(g, bakeMagma(key, c, band, pulse), tx, ty); }
/** The cooled crust where the magma of a tile ends on side d. */
export function paintCrust(g, tx, ty, d) { const a = d & 1 ? ty & 7 : tx & 7, key = skey('fl:cru', d * 8 + a); if (!have(g, key, tx, ty)) put(g, bakeCrust(key, d, a), tx, ty); }

// ---- The painters C's terrain layer calls ---------------------------------------------------------------------
/** Natural rock, seen from the south (3/4 view). mask: open sides (N 1, E 2, S 4, W 8). */
export function paintRockTile(g, tx, ty, mask, mat, known, detail = true) {
  const name = known ? stoneName(mat) : 'unknown';
  put(g, rockCanvas(name, mask & 255, cellOf(tx, ty), detail ? Math.min(1, variant(tx, ty)) : 1), tx, ty);
}
/** Ore glints on a known rock tile (L.ore value). mask: the rock's open sides (glints stay off its face). */
export function paintOreGlint(g, tx, ty, ore, detail = true, mask = 0) {
  const name = typeof ore === 'number' ? ORE_IDS[ore] : ore;
  if (!name) return;
  put(g, oreCanvas(name, detail ? variant(tx, ty, 1) : 0, mask & 4 ? 1 : 0), tx, ty);
}
/** Mined rough floor and rubble, by the stone it was cut from (L.mat). */
export function paintMinedFloor(g, tx, ty, mat, detail = true, rubble = false) {
  put(g, floorCanvas(stoneName(mat || 3), cellOf(tx, ty), rubble, detail ? (rubble ? variant(tx, ty) : Math.min(1, variant(tx, ty))) : 1), tx, ty);
}
/** A built floor tile ('struct.f_planks' | 'struct.f_flag' | 'floor.smooth'); mat: material id or L.mat value. */
export function paintFloorTile(g, key, tx, ty, mat, detail = true) {
  const v = detail ? variant(tx, ty, 2) : 0;
  const m = typeof mat === 'number' ? stoneName(mat) : mat;
  if (key === 'struct.bridge') { put(g, deckCanvas(), tx, ty); return; }
  if (key === 'struct.f_carpet') { put(g, carpetCanvas(), tx, ty); return; }
  if (key === 'struct.f_planks') { paintPlanks(g, tx, ty); return; }
  if (key === 'struct.f_brick') { put(g, brickCanvas(v), tx, ty); return; }
  const n = m && KIN.rock[m] ? m : 'granite';
  if (key === 'struct.road') { put(g, cobbleCanvas(roadLook(n), n, v), tx, ty); return; }
  if (key === 'floor.smooth') { paintSlabs(g, tx, ty, smoothLook(n), 'm' + n, 32, 6, true); return; }
  paintSlabs(g, tx, ty, slabLook(n), 's' + n, 24, 9, false);
}
/** The scuffed ground mark under a stone pile. */
export function paintPileMark(g, tx, ty, mat) {
  put(g, tileCanvas('pm', (p) => { p.ellipse(8, 11, 6.5, 3, SHADES[2]); p.ellipse(8, 11, 4.5, 2, SHADES[3]); }), tx, ty);
}

/** Any ground or floor key by name (contact sheet, drawArt): opt { mask, mat, detail }. */
export function paintGround(g, key, tx, ty, opt = {}) {
  const detail = opt.detail !== false;
  const matOf = (m, d) => (typeof m === 'number' ? m : m ? Math.max(1, STONE_IDS.indexOf(m)) : d);
  if (key.startsWith('rock.')) {
    const st = key.slice(5);
    paintRockTile(g, tx, ty, opt.mask ?? 4, st === 'unknown' ? 0 : Math.max(1, STONE_IDS.indexOf(st)), st !== 'unknown', detail);
    return true;
  }
  if (key.startsWith('ore.')) {
    const mask = opt.mask ?? 4;
    paintRockTile(g, tx, ty, mask, matOf(opt.mat, 3), true, detail);
    paintOreGlint(g, tx, ty, Math.max(1, ORE_IDS.indexOf(key.slice(4))), detail, mask);
    return true;
  }
  switch (key) {
    case 'floor.mined': paintMinedFloor(g, tx, ty, matOf(opt.mat, 3), detail, false); return true;
    case 'floor.rubble': paintMinedFloor(g, tx, ty, matOf(opt.mat, 3), detail, true); return true;
    case 'floor.smooth': paintFloorTile(g, key, tx, ty, typeof opt.mat === 'string' ? opt.mat : 'marble', detail); return true;
    case 'ground.pile': paintMinedFloor(g, tx, ty, matOf(opt.mat, 3), detail, false); paintPileMark(g, tx, ty, matOf(opt.mat, 3)); return true;
    case 'struct.f_planks': case 'struct.f_flag': paintFloorTile(g, key, tx, ty, opt.mat ?? 'granite', detail); return true;
    case 'struct.road': case 'struct.bridge': case 'struct.f_brick': case 'struct.f_carpet': paintFloorTile(g, key, tx, ty, typeof opt.mat === 'string' ? opt.mat : null, detail); return true;
    default: return false;
  }
}
export { ROOF };
