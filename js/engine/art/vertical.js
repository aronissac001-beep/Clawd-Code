// Vertical art (owner D; EMBERCROWN-FORTRESS.md 4.1, 4.2, 6.3; Stage Z1 E6): stairs and ramps with their
// chevrons, the dim over the level seen below through open air, the 2 px cliff lip, the ceiling hatch,
// the band void tints and the pattern fill of uniform (unknown rock) chunks.
//
//   BANDS                     the bands of the world by relative level (2.2), each { id, name (<= 10
//                             chars), glyph, tint, tint2 }: a fallback table until js/data/levels.js
//                             (B, G) lands; bandOfLevel reads that table when it is installed
//   bandOfLevel(rel)          the band at relative level rel (0 = the surface, -1.. the depths)
//   setLevelTable(rows)       install js/data/levels.js rows ({ id, name, glyph, tint, rel: [lo, hi] })
//   paintStair(g, tx, ty, kind)      steps and the chevrons: up ▲, down ▼, both for UD (TER ids 17-19)
//   paintRamp(g, tx, ty, top)        a ramp (TER 20) with an up chevron, or a ramp top (21) with a down one
//   paintDim(g, tx, ty)              the 55% dark overlay on a tile that shows the level below
//   paintLip(g, tx, ty, mask)        the 2 px cliff lip on the open-air sides that meet standing ground
//                                    (mask: N 1, E 2, S 4, W 8)
//   paintHatch(g, tx, ty, mask)      a floor with no ceiling on an underground level: a breath of light from above, and a
//                                    line where the ceiling begins again (mask: N 1, E 2, S 4, W 8)
//   paintVoid(g, tx, ty, band, air)  one unknown-rock tile in the band's void tint (air: seen through open air)
//   voidPattern(g, band, air)        a repeat pattern of paintVoid in world units (32 per tile), for uniform chunks
//   voidColour(band, air)            the flat colour of the tint (placeholder, minimap)
//
// Contrast (4.1): every tint is dark (relative luminance under 0.05) and the chevrons (bone, gold) and
// the lip (slate3) are light, so each tint keeps at least 3:1 against both (tools/tests/render-levels.test.mjs).
// Everything draws inside its own tile square (tx * 32 .. + 32), so a clipped patch repaints exactly.
// Nothing runs at import; canvases are created on first use (browser only).

import { TILE } from '../../game/core/grid.js';
import { PAL } from './palette.js';
import { tileCanvas } from './pixel.js';

const T = TILE;
const put = (g, c, tx, ty) => g.drawImage(c, tx * T, ty * T, T, T);

// ---- bands (2.2) -----------------------------------------------------------------------------------
// tint: the void behind unknown rock; tint2: its flecks. rel: the relative levels the band covers.
export const BANDS = Object.freeze([
  Object.freeze({ id: 'heights', name: 'Heights', glyph: 'peak', tint: '#24283a', tint2: '#2e3448', rel: [1, 99] }),
  Object.freeze({ id: 'surface', name: 'Surface', glyph: 'sun', tint: '#22202e', tint2: '#2e2e40', rel: [0, 0] }),
  Object.freeze({ id: 'topsoil', name: 'Topsoil', glyph: 'root', tint: '#33221a', tint2: '#402c20', rel: [-1, -1] }),
  Object.freeze({ id: 'subsoil', name: 'Subsoil', glyph: 'clay', tint: '#2e1f18', tint2: '#3c291e', rel: [-2, -2] }),
  Object.freeze({ id: 'outer', name: 'Sandstone', glyph: 'strata', tint: '#1e2538', tint2: '#273047', rel: [-4, -3] }),
  Object.freeze({ id: 'middle', name: 'Granite', glyph: 'speckle', tint: '#1b2236', tint2: '#252d44', rel: [-5, -5] }),
  Object.freeze({ id: 'cavern1', name: 'Glowcaps', glyph: 'cap', tint: '#102c2c', tint2: '#173a38', rel: [-7, -6] }),
  Object.freeze({ id: 'deep', name: 'Deep stone', glyph: 'column', tint: '#27223a', tint2: '#322c47', rel: [-8, -8] }),
  Object.freeze({ id: 'cavern2', name: 'Mere', glyph: 'wave', tint: '#0f2a30', tint2: '#16373d', rel: [-10, -9] }),
  Object.freeze({ id: 'underdeep', name: 'Duskstone', glyph: 'glint', tint: '#251a30', tint2: '#30223d', rel: [-11, -11] }),
  Object.freeze({ id: 'ember', name: 'Ember', glyph: 'flame', tint: '#341210', tint2: '#451a15', rel: [-12, -12] }),
  Object.freeze({ id: 'cavern3', name: 'Reach', glyph: 'hound', tint: '#132628', tint2: '#1b3133', rel: [-13, -13] }),
  Object.freeze({ id: 'hollow', name: 'Hollow', glyph: 'seal', tint: '#262628', tint2: '#313133', rel: [-99, -14] }),
]);
let TABLE = BANDS;
/** Install js/data/levels.js rows (same shape as BANDS); null returns to the fallback table. */
export function setLevelTable(rows) { TABLE = rows && rows.length ? rows : BANDS; VOIDC.clear(); }
/** The band at relative level rel (the first row whose rel range holds it; the ends extend outward). */
export function bandOfLevel(rel) {
  for (let k = 0; k < TABLE.length; k++) { const r = TABLE[k].rel; if (rel >= r[0] && rel <= r[1]) return TABLE[k]; }
  return rel > 0 ? TABLE[0] : TABLE[TABLE.length - 1];
}

// ---- colour helpers ----------------------------------------------------------------------------------
const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
/** The dim of the level below: 55% of ink over the colour. */
export const DIM = 0.55;
const DIM_RGB = hex(PAL.ink);
/** c darkened as the below-level dim does (the placeholder and the minimap use it). */
export function dimmed(c) { const v = hex(c); return toHex(...v.map((x, k) => Math.round(x * (1 - DIM) + DIM_RGB[k] * DIM))); }
const VOIDC = new Map();
/** The flat colour of a band's void tint; air: seen through open air (dimmed once more). */
export function voidColour(band, air = false) {
  const k = band.id + (air ? '|a' : '');
  let c = VOIDC.get(k);
  if (!c) { c = air ? dimmed(band.tint) : band.tint; VOIDC.set(k, c); }
  return c;
}
/** WCAG relative luminance of '#rrggbb' (tests). */
export function luminance(c) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const [r, g, b] = hex(c);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** The light colours drawn over the tints (chevrons, lip): the contrast test reads them. */
export const MARKS = Object.freeze({ chevron: PAL.bone, chevron2: PAL.gold, lip: PAL.slate3 });

// ---- tile painters -----------------------------------------------------------------------------------
const STAIR_KEY = ['v:st:u', 'v:st:d', 'v:st:ud'];
// treads of cut stone, and a ramp of trodden earth: quieter than the arrow on them, which is what the eye should find
const INK2 = '#1d1226', UP5 = ['#4b4550', '#5f5760', '#746a6e', '#897d7d', '#9f918b'], DOWN5 = ['#8f8380', '#726868', '#544d55', '#393441', '#231c30'];
const UPR = ['#4c3b39', '#5e4a45', '#705a50', '#816a5c', '#927a69'], DOWNR = ['#84705f', '#6b5850', '#504142', '#372d35', '#231c2a'];
/** A flight of five treads in a stone frame: they climb into the light, or sink into the dark. */
function flight(p, x, w, shades) {
  p.rect(x, 1, w, 15, INK2);
  for (let s = 0; s < 5; s++) { const y = 13 - s * 3, c = shades[s]; p.rect(x + 1, y, w - 2, 2, c); p.hl(x + 1, y, w - 2, s < 4 && shades === UP5 ? UP5[s + 1] : c); }
}
/** A small gold (down) or pale (up) arrow on a dark plate, the same on every kind of stair and ramp. */
function arrow(p, cx, cy, up) {
  const c = up ? '#fff3d2' : '#fbbf45', rows = up ? [0, 1, 2, 3, 1, 1] : [1, 1, 3, 2, 1, 0]; // half widths, top to bottom
  rows.forEach((h, r) => { p.rect(cx - h - 1, cy + r, h * 2 + 3, 1, INK2); p.rect(cx - h, cy + r - 1, h * 2 + 1, 3, INK2); });
  rows.forEach((h, r) => p.hl(cx - (r > 3 && up || r < 2 && !up ? 1 : h), cy + r, (r > 3 && up || r < 2 && !up ? 1 : h) * 2 + 1, c));
}
/** Steps and an arrow of a stair voxel. kind: TER.STAIR_U 17, STAIR_D 18, STAIR_UD 19. */
export function paintStair(g, tx, ty, kind) {
  const k = kind - 17;
  put(g, tileCanvas(STAIR_KEY[k] || STAIR_KEY[2], (p) => {
    if (k === 0) { flight(p, 1, 14, UP5); arrow(p, 7, 5, true); }
    else if (k === 1) { flight(p, 1, 14, DOWN5); arrow(p, 7, 5, false); }
    else { flight(p, 0, 8, UP5); flight(p, 8, 8, DOWN5); arrow(p, 3, 1, true); arrow(p, 11, 9, false); }
  }), tx, ty);
}
/** A ramp (top false: TER.RAMP, climbing north) or a ramp top (top true: TER.RAMP_TOP, falling away). */
export function paintRamp(g, tx, ty, top) {
  put(g, tileCanvas(top ? 'v:rp:t' : 'v:rp:b', (p) => {
    const sh = top ? DOWNR : UPR;
    for (let s = 0; s < 5; s++) p.rect(1, 13 - s * 3, 14, 3, sh[s]);
    p.vl(0, 1, 15, INK2); p.vl(15, 1, 15, INK2);
    arrow(p, 7, 5, !top);
  }), tx, ty);
}
let DIM_STYLE = null;
/** The 55% dark overlay of the level below (inside the tile). */
export function paintDim(g, tx, ty) {
  if (!DIM_STYLE) DIM_STYLE = `rgba(${DIM_RGB[0]},${DIM_RGB[1]},${DIM_RGB[2]},${DIM})`;
  g.fillStyle = DIM_STYLE; g.fillRect(tx * T, ty * T, T, T);
}
/** The 2 px (native) cliff lip on the sides of an open-air tile that meet standing ground on its level. */
export function paintLip(g, tx, ty, mask) {
  if (!mask) return;
  put(g, tileCanvas('v:lip:' + mask, (p) => {
    if (mask & 1) { p.hl(0, 0, 16, MARKS.lip); p.hl(0, 1, 16, PAL.slate1); }
    if (mask & 4) { p.hl(0, 15, 16, MARKS.lip); p.hl(0, 14, 16, PAL.slate1); }
    if (mask & 8) { p.vl(0, 0, 16, MARKS.lip); p.vl(1, 0, 16, PAL.slate1); }
    if (mask & 2) { p.vl(15, 0, 16, MARKS.lip); p.vl(14, 0, 16, PAL.slate1); }
  }), tx, ty);
}
/** This floor has no ceiling (open to the sky or a shaft) on an underground level: a little light falls in, and a thin line
 *  runs where the ceiling begins again (mask: those sides). */
export function paintHatch(g, tx, ty, mask = 0) {
  put(g, tileCanvas('v:hatch:' + mask, (p) => {
    const c = 'rgba(201,203,212,0.2)';
    p.rect(0, 0, 16, 16, 'rgba(201,203,212,0.055)');
    if (mask & 1) p.hl(0, 0, 16, c); if (mask & 4) p.hl(0, 15, 16, c); if (mask & 8) p.vl(0, 0, 16, c); if (mask & 2) p.vl(15, 0, 16, c);
  }), tx, ty);
}
function voidTile(band, air) {
  return tileCanvas('v:void:' + band.id + (air ? ':a' : ''), (p) => {
    const a = air ? dimmed(band.tint) : band.tint, b = air ? dimmed(band.tint2) : band.tint2;
    p.rect(0, 0, 16, 16, a);
    // a sparse, stable fleck so a deep level still reads as rock of its band
    for (const [x, y] of [[2, 3], [9, 1], [13, 6], [5, 10], [11, 12], [1, 14], [7, 6]]) { p.px(x, y, b); p.px(x + 1, y, b); }
  });
}
/** One unknown-rock tile in its band's void tint. */
export function paintVoid(g, tx, ty, band, air = false) { put(g, voidTile(band, air), tx, ty); }
const PATS = new Map();
/** A repeating pattern of the void tile at world scale (32 units per tile), anchored at the world origin. */
export function voidPattern(g, band, air = false) {
  const k = band.id + (air ? '|a' : '');
  let p = PATS.get(k);
  if (p) return p;
  const c = document.createElement('canvas'); c.width = c.height = T;
  const cg = c.getContext('2d'); cg.imageSmoothingEnabled = false; cg.drawImage(voidTile(band, air), 0, 0, T, T);
  p = g.createPattern(c, 'repeat');
  PATS.set(k, p);
  return p;
}

// ---- Mine-cart lines (W6.6; EMBERCROWN-WORLD.md 5 P2 row 18): rails, the ramp track, the stop and the cart ----
// Kit part drawers in native 16 px (p: pixel.js Px; o.mask: N 1, E 2, S 4, W 8 of the line pieces beside it, from
// js/game/work/carts.js trackMask; o.n > 0: the cart is loaded). Rails run from the middle to each joined side;
// a lone piece lies north-south. Two iron rails on wooden sleepers; the stop adds a bumper post with a gold
// plate; the cart is an iron-banded tub on four wheels. Our own art (no reference sprite).
const RAIL = PAL.slate3, RAIL_D = PAL.slate1, TIE = PAL.umber2, TIE_D = PAL.umber1;
function rails(p, mask) {
  const m = mask & 15, ns = m & 5, ew = m & 10;
  const vRail = (x, y0, y1) => { p.vl(x, y0, y1 - y0, RAIL); p.vl(x + 1, y0, y1 - y0, RAIL_D); };
  const hRail = (y, x0, x1) => { p.hl(x0, y, x1 - x0, RAIL); p.hl(x0, y + 1, x1 - x0, RAIL_D); };
  const vTies = (y0, y1) => { for (let y = y0; y < y1; y += 3) { p.hl(2, y, 12, TIE); p.hl(2, y + 1, 12, TIE_D); } };
  const hTies = (x0, x1) => { for (let x = x0; x < x1; x += 3) { p.vl(x, 2, 12, TIE); p.vl(x + 1, 2, 12, TIE_D); } };
  const bits = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
  if (bits === 2 && ns && ew) {
    // a turn: two concentric L rails from the vertical side to the horizontal side
    const n = !!(m & 1), e = !!(m & 2);
    const yE = n ? 0 : 8, yE1 = n ? 8 : 16, xE = e ? 8 : 0, xE1 = e ? 16 : 8;
    vTies(yE, yE1); hTies(xE, xE1);
    const xa = e ? 4 : 10, xb = e ? 10 : 4, yFar = n ? 10 : 4, yNear = n ? 4 : 10;
    vRail(xa, n ? 0 : yFar, n ? yFar + 2 : 16); hRail(yFar, e ? xa : 0, e ? 16 : xa + 2);
    vRail(xb, n ? 0 : yNear, n ? yNear + 2 : 16); hRail(yNear, e ? xb : 0, e ? 16 : xb + 2);
    return;
  }
  const doNS = ns || !ew, doEW = !!ew;
  if (doNS) { vTies(0, 16); }
  if (doEW) { hTies(0, 16); }
  if (doNS) { vRail(4, 0, 16); vRail(10, 0, 16); }
  if (doEW) { hRail(4, 0, 16); hRail(10, 0, 16); }
  if (doNS && doEW) p.rect(6, 6, 4, 4, TIE_D);   // a junction plate
}
export const TRACK_PARTS = Object.freeze({
  track(p, o) { rails(p, o.mask | 0); },
  ramptrack(p, o) { rails(p, o.mask | 0); arrow(p, 7, 5, true); },
  cartstop(p, o) {
    rails(p, o.mask | 0);
    p.rect(5, 1, 6, 5, PAL.ink); p.rect(6, 2, 4, 3, PAL.umber3); p.hl(6, 2, 4, PAL.tan);   // the bumper post
    p.rect(6, 7, 4, 2, PAL.gold); p.px(6, 7, PAL.flame);                                   // its plate
  },
  minecart(p, o) {
    rails(p, o.mask | 0);
    cartBody(p, (o.n | 0) > 0);
  },
});
function cartBody(p, full) {
  p.rect(2, 3, 12, 10, PAL.ink);                       // outline
  p.rect(3, 4, 10, 8, PAL.slate1); p.hl(3, 4, 10, PAL.slate2);
  p.hl(3, 7, 10, PAL.slate0); p.hl(3, 10, 10, PAL.slate0); // iron bands
  if (full) { p.rect(4, 4, 8, 3, PAL.stone1); p.px(5, 4, PAL.slate3); p.px(9, 5, PAL.gold); }
  for (const [x, y] of [[1, 4], [13, 4], [1, 10], [13, 10]]) { p.rect(x, y, 2, 2, PAL.ink); p.px(x, y, RAIL); }   // wheels
}
/** The rows D's keys.js registers for the line (id, part, tint, w, h), as its Stage 2 table does. */
export const TRACK_ARTS = Object.freeze([['track', 'track', 'wood', 1, 1], ['ramptrack', 'ramptrack', 'wood', 1, 1],
  ['cartstop', 'cartstop', 'wood', 1, 1], ['minecart', 'minecart', 'iron', 1, 1]]);
/** A cart running on its line (render: between tiles, from carts.js cartAt), drawn at world position (x, y). */
export function paintCart(g, x, y, full) {
  const c = tileCanvas(full ? 'v:cart:1' : 'v:cart:0', (p) => cartBody(p, full));
  g.drawImage(c, Math.round(x), Math.round(y), T, T);
}
