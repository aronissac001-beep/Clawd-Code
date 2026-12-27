// Structure, furniture and item kit (owner D; doc 14.6 row D, docs/ART-STYLE.md). The parts named
// by keys.js, drawn as crisp pixel art at the native 16 px per tile: a base (wall block, door frame,
// furniture frames in the wood and stone families, the bench base, posts, the hearth ring, the
// campfire and brazier, item piles) plus props drawn over it (pillow, blanket, cloth, tool props,
// beam, capital, door leaf, kettle, packing tags), in the material's palette ramp (palette.js rampOf).
// The 1 px dark outline is added by the bake (pixel.js bake), light comes from the top-left, and
// walls and furniture stand in the same 3/4 view as the rock faces (a wall's cap is WHP px above it).
//
// Every part is PARTS[name](p, o) in footprint-local NATIVE px: (0, 0) is the top-left corner of
// the footprint; it may draw up to TOP[base] px above it and up to 2 px around it.
// o: { W, H (footprint after rotation, px: 16 per tile), rot, fam ('wood' | 'stone' | 'metal'),
//      r (the material ramp, dark to light), mat (material id or null), v (variant), mask (wall
//      neighbours N 1, E 2, S 4, W 8), open (door), n (stack bucket 0-3) }.
// Flames are not baked: flameSprite(size, frame) is a cached 4-frame pixel flame drawn live.
// Nothing here allocates canvases or runs at import; index.js bakes and caches the sprites.

import { PAL, RAMP } from './palette.js';
import { bake, skey, peek } from './pixel.js';
import { KIN, KPAL, lump } from './kindled.js';
import { wallBlock } from './walls.js';

const P = PAL;
/** Height (px) each base draws above the top of its footprint. */
export const TOP = {
  wallblock: 13, doorframe: 10, 'frame.bed': 5, 'frame.table': 4, 'frame.chair': 8, bench: 6, bracket: 10,
  'post.wood': 18, 'post.stone': 18, hearthring: 8, placeholder: 44, campfire: 2, brazier: 6, bloomery: 15, forgebed: 16,
  furnish: 16, airwork: 24,   // W6.3 (one base each, drawn by key: W6_ARTS)
  logs: 2, stonepile: 2, blocks: 3, orepile: 2, coalpile: 2, ingots: 2, crate: 3, timber: 2, drum: 2, roots: 3, meat: 2, eggs: 2, meal: 2, berries: 2, pickhead: 2, spearshaft: 2,
};
/** Wall height in the 3/4 view in WORLD units (the cap is drawn WH units above the tile); WHP in px. */
export const WH = 16;
export const WHP = 8;

const ramp = (o, fb = RAMP.wood) => o.r || fb;
const vertical = (o) => o.H > o.W;
/** A bed runs north and south: by its shape, and a double bed, which is square, by the way it is turned (its sleepers lie so). */
const alongBed = (o) => (o.W === o.H && o.W > 16 ? !(o.rot & 1) : vertical(o));

// ---- Flames ----------------------------------------------------------------------------------------
const FLAME_SIZE = { s: [5, 7], m: [8, 10], l: [12, 14] };
/**
 * A cached pixel flame: size 's' (sconce), 'm' (campfire, brazier), 'l' (the Hearth); frame 0-3.
 * The record's anchor is the flame's base centre (world units).
 */
export function flameSprite(size, frame) {
  const key = skey('flame', (size === 's' ? 0 : size === 'l' ? 2 : 1) * 4 + (frame & 3)), hit = peek(key);
  if (hit) return hit;
  const [w, h] = FLAME_SIZE[size] || FLAME_SIZE.m;
  return bake(key, w + 2, h + 2, (w + 2) / 2, h + 1, (p) => {
    const cx = (w + 2) / 2, base = h + 1;
    const sway = [0, 1, 0, -1][frame & 3], lick = [0, 1, 2, 1][frame & 3];
    // outer tongue (ember red), body (orange), core (gold), heart (flame yellow)
    const tongue = (rx, ry, c, dx) => {
      for (let y = 0; y < ry; y++) {
        const k = y / ry, hw = Math.max(0, Math.round(rx * (1 - k * k * 0.9) - (y > ry * 0.6 ? 0.5 : 0)));
        const x0 = Math.round(cx - hw + dx * k), x1 = Math.round(cx + hw + dx * k);
        if (x1 > x0) p.rect(x0, base - 1 - y, x1 - x0, 1, c);
      }
    };
    tongue(w / 2, h - lick, P.ember1, sway);
    tongue(w / 2 - 1, h - 2 - lick, P.orange, sway);
    tongue(Math.max(1, w / 2 - 2), Math.max(2, h - 4 - lick), P.gold, sway * 0.5);
    tongue(Math.max(1, w / 4), Math.max(1, h / 3), P.flame, 0);
    if (frame & 1) p.px(Math.round(cx + sway * 2), Math.max(0, base - h - 1), P.gold); // a spark
  }, { outline: false });
}
/** Draw the live flame at world (x, y) = its base centre; r: world radius (picks the size); t: seconds. */
export function flame(g, x, y, r, t = 0, calm = false) {
  const size = r >= 11 ? 'l' : r >= 6 ? 'm' : 's';
  const fr = calm ? 0 : ((t * 8 + x * 0.13) | 0) & 3;
  const sp = flameSprite(size, fr);
  g.drawImage(sp.c, Math.round((x - sp.ax) / 2) * 2, Math.round((y - sp.ay) / 2) * 2, sp.w, sp.h);
}

// ---- Shared pieces ----------------------------------------------------------------------------------
/** A wooden board (horizontal) with grain, lit from the top-left. */
export function board(p, x, y, w, h, r) {
  p.rect(x, y, w, h, r[2]);
  p.hl(x, y, w, r[3]);
  p.hl(x, y + h - 1, w, r[0]);
  for (let i = x + 2; i < x + w - 1; i += 4) p.px(i, y + 1 + ((i >> 2) % Math.max(1, h - 2)), r[1]);
}
/** A stone block with a lit top-left edge. */
export function block(p, x, y, w, h, r) {
  p.rect(x, y, w, h, r[1]);
  p.hl(x, y, w, r[2]); p.vl(x, y, h, r[2]); p.px(x, y, r[3]);
  p.hl(x, y + h - 1, w, r[0]); p.vl(x + w - 1, y, h, r[0]);
}
// ---- W7.3 weathering (EMBERCROWN-WORLD.md 7.2 item 11): wall variant bits 1-2 (o.v >> 1): 1 stained, 2 mossy, 3 both ----
/**
 * The weathering of a wall piece from its tile alone (cosmetic, no sim state): 0 clean, 1 stained, 2 mossy, 3 both.
 * About 1 in 4 walls is stained and 1 in 16 mossy; a wall the world placed (ruins, cairns, the Old Crown: it carries a
 * name) is old, and 3 in 4 of those grow moss. index.js packs it as o.v = parity | weatherOf(b) << 1.
 */
export function weatherOf(b) {
  let h = Math.imul(((b.x | 0) * 73856093) ^ ((b.y | 0) * 19349663) ^ ((b.z | 0) * 83492791), 0x9e3779b1) >>> 0;
  h ^= h >>> 15;
  const stain = (h & 3) === 0, moss = b.name ? ((h >>> 4) & 3) !== 0 : ((h >>> 4) & 15) === 0;
  return (stain ? 1 : 0) | (moss ? 2 : 0);
}
/** Stains (any wall) run down the face from the cap; moss (stone only) creeps along the foot and a cap corner. */
function weather(p, o, wood, S) {
  const w = ((o.v | 0) >> 1) & 3;
  if (!w) return;
  const sx = 3 + (((o.v | 0) & 1) * 6) + (w & 2 ? 2 : 0), fy = 16 - WHP, cy = -WHP;
  if (w & 1) {
    p.px(sx, cy + 11, PAL.slate1); p.px(sx + 4, cy + 4, PAL.slate1);
    if (!S) { p.vl(sx, fy, 4, wood ? PAL.umber0 : PAL.stone0); p.vl(sx + 1, fy + 1, 2, wood ? PAL.umber1 : PAL.slate1); p.px(sx, fy + 5, PAL.stone0); }
  }
  if ((w & 2) && !wood) {
    const mx = 15 - sx;
    p.hl(mx - 2, cy + 1, 4, PAL.moss1); p.px(mx - 1, cy + 2, PAL.moss2); p.px(mx + 1, cy, PAL.moss2); p.px(0 + ((o.v | 0) & 1) * 13, cy + 14, PAL.moss1);
    if (!S) {
      p.hl(0, fy + WHP - 1, 16, PAL.moss1); p.hl(mx - 3, fy + WHP - 2, 7, PAL.moss1); p.px(mx - 1, fy + WHP - 3, PAL.moss2);
      p.px(mx + 1, fy + WHP - 2, PAL.moss3); p.px(2, fy + WHP - 2, PAL.moss2); p.px(13, fy + WHP - 2, PAL.moss2);
    }
  }
}
/** Iron ore: rust red, so it never reads as copper. */
const RUST = Object.freeze(['#4d1b2b', '#7d2a34', '#a83a38', '#cf5a4a']);
/** Where the lumps of a heap of 1 to 4 lie, back to front. */
const HEAP = Object.freeze([[[5, 8]], [[2, 8], [8, 9]], [[5, 5], [2, 9], [8, 9]], [[8, 5], [3, 5], [1, 9], [9, 9]]]);
export const boxOf = (o) => (o.fam === 'stone' || o.fam === 'metal' ? block : board);

export const PARTS = {
  // ---- Walls and doors ------------------------------------------------------------------------------
  wallblock(p, o) { wallBlock(p, o); weather(p, o, o.fam === 'wood', o.mask & 4); },
  doorframe(p, o) {
    // horizontal: a door in an E-W run (faces the viewer); vertical: in a N-S run (edge on)
    const m = o.mask | 0, horiz = (m & 10) !== 0 || !(m & 5), r = ramp(o);
    if (horiz) { // two posts and a lintel as deep as the wall's cap: the top runs on in line with the wall
      p.rect(0, -WHP, 16, 5, r[1]); p.hl(0, -WHP, 16, r[3]); p.hl(0, -WHP + 1, 16, r[2]); p.hl(0, -WHP + 4, 16, r[0]);
      p.rect(0, -WHP + 5, 3, 19, r[1]); p.vl(0, -WHP + 5, 19, r[2]); p.vl(2, -WHP + 5, 19, r[0]);
      p.rect(13, -WHP + 5, 3, 19, r[1]); p.vl(13, -WHP + 5, 19, r[2]); p.vl(15, -WHP + 5, 19, r[0]);
    } else { // a N-S run: a jamb at each end, as wide as the wall and level with its cap
      p.rect(0, -WHP, 16, 4, r[1]); p.hl(0, -WHP, 16, r[3]); p.hl(0, -WHP + 1, 16, r[2]); p.hl(0, -WHP + 3, 16, r[0]);
      p.rect(0, 13, 16, 3, r[1]); p.hl(0, 13, 16, r[3]); p.hl(0, 15, 16, r[0]);
    }
  },
  doorleaf(p, o) {
    const m = o.mask | 0, horiz = (m & 10) !== 0 || !(m & 5), k = o.key, curtain = k === 'struct.draft_curtain', felt = k === 'struct.padded_door';
    const r = curtain ? KIN.sandstone : felt ? [KPAL.ember0, KPAL.ember1, KPAL.danger, KPAL.orange] : ramp(o), top = -WHP + 5;
    if (curtain) { // hides on a rail: folds and a ragged hem; someone passing pushes them aside
      const x0 = horiz ? 3 : 4, wd = horiz ? 10 : 8;
      if (horiz) p.rect(3, top, 10, 19, P.ink);
      for (let x = 0; x < (o.open ? wd >> 1 : wd); x++) p.vl(x0 + x, horiz ? top : top - 1, (horiz ? 18 : 17) - (x % 3 === 2 ? 1 : 0), r[x % 3 === 2 ? 0 : x % 3 === 0 ? 3 : 2]);
      return;
    }
    if (horiz) {
      p.rect(3, top, 10, 19, P.ink);
      if (o.open) { // swung inward: a dark doorway, the leaf edge on against the west post, the floor going on inside
        p.rect(3, 10, 10, 6, P.night); p.rect(3, top + 1, 3, 17, r[1]); p.vl(3, top + 1, 17, r[3]); p.hl(3, top + 4, 3, P.slate2); p.hl(3, 10, 3, P.slate2);
      } else {
        p.rect(3, top + 1, 10, 17, r[2]); p.hl(3, top + 1, 10, r[3]); p.vl(6, top + 1, 17, r[1]); p.vl(9, top + 1, 17, r[1]); p.vl(12, top + 1, 17, r[1]); p.hl(3, 15, 10, P.ink);
        if (felt) for (let y = top + 3; y < 14; y += 4) { p.px(4, y, P.gold); p.px(11, y, P.gold); }
        else for (const y of [top + 4, 10]) { p.hl(3, y, 8, P.slate2); p.hl(3, y + 1, 8, P.slate0); }
        p.rect(10, 4, 2, 2, P.gold); p.px(11, 5, P.umber2);
      }
    } else if (o.open) { // swung back flat on the north jamb: its face shows, the way through is clear
      p.rect(1, -4, 14, 7, r[2]); p.hl(1, 2, 14, r[0]); for (const x of [5, 10]) p.vl(x, -4, 6, r[1]); p.hl(1, -3, 14, P.slate2); p.rect(12, -1, 2, 2, P.gold);
    } else { // shut: a leaf of three boards, two iron straps across it and a brass ring
      p.rect(1, -4, 14, 17, P.ink); p.rect(2, -4, 12, 17, r[2]); p.vl(2, -4, 17, r[3]); for (const x of [6, 10]) p.vl(x, -4, 17, r[1]); p.vl(13, -4, 17, r[1]); p.hl(2, -4, 12, r[1]);
      for (const y of [-2, 9]) { p.hl(2, y, 12, P.slate2); p.hl(2, y + 1, 12, P.slate0); }
      p.rect(11, 3, 2, 3, P.gold); p.px(11, 5, P.umber2);
    }
  },

  // ---- Furniture frames (wood and stone families) ---------------------------------------------------
  'frame.bed'(p, o) {
    const r = ramp(o), W = o.W, Hh = o.H, rot = o.rot & 3;
    p.shadow(W / 2, Hh - 1, W / 2, 1.4);
    // the frame, its foot board, and the head board standing up at the head end (rot 0 north, 1 east, 2 south, 3 west)
    p.rect(1, 1, W - 2, Hh - 2, r[1]); p.hl(1, Hh - 2, W - 2, r[0]);
    const post = (x, y, h) => { p.rect(x, y, 2, h, r[2]); p.hl(x, y, 2, r[3]); p.hl(x, y + h - 1, 2, r[0]); };
    if (alongBed(o)) {
      const up = rot === 2 ? Hh - 6 : -4, dn = rot === 2 ? 0 : Hh - 4;
      p.rect(1, up, W - 2, 6, r[2]); p.hl(1, up, W - 2, r[3]); p.hl(1, up + 5, W - 2, r[0]); post(0, up - 1, 8); post(W - 2, up - 1, 8);
      p.rect(1, dn, W - 2, 3, r[2]); p.hl(1, dn, W - 2, r[3]); p.hl(1, dn + 2, W - 2, r[0]); post(0, dn - 1, 5); post(W - 2, dn - 1, 5);
      p.rect(2, rot === 2 ? 3 : 2, W - 4, Hh - 8 + (rot === 2 ? 1 : 2), P.bone); p.vl(W - 3, 2, Hh - 6, P.mist);
    } else {
      const x = rot === 1 ? W - 3 : 0, x2 = rot === 1 ? 0 : W - 3;
      p.rect(2, 1, W - 4, Hh - 5, P.bone); p.hl(2, Hh - 5, W - 4, P.mist);
      for (const [a, y0] of [[x, -4], [x2, -1]]) { p.rect(a, y0, 3, Hh - 1 - y0, r[2]); p.hl(a, y0, 3, r[3]); p.vl(a + 2, y0 + 1, Hh - 2 - y0, r[1]); p.hl(a, Hh - 2, 3, r[0]); }
    }
  },
  pillow(p, o) {
    const W = o.W, Hh = o.H, rot = o.rot & 3, c = '#fffaf0', s = '#cfc8da';
    if (alongBed(o)) { const y = rot === 2 ? Hh - 12 : 3; for (let x = 3; x < W - 4; x += W > 16 ? 15 : 16) { const w = Math.min(11, W - 6); p.rect(x, y, w, 5, c); p.hl(x, y + 4, w, s); p.px(x, y, s); p.px(x + w - 1, y, s); } }
    else { const x = rot === 1 ? W - 9 : 4; p.rect(x, 2, 5, Hh - 8, c); p.vl(x + 4, 2, Hh - 8, s); }
  },
  blanket(p, o) { // one plain colour with a turned-down edge and a stitched line
    const W = o.W, Hh = o.H, rot = o.rot & 3, r = [KIN.cloth, KIN.blue, KIN.green, KIN.violet][(o.v | 0) & 3];
    if (alongBed(o)) {
      const h = Math.round(Hh * 0.55), y = rot === 2 ? 3 : Hh - 4 - h;
      p.rect(2, y, W - 4, h, r[1]); p.vl(2, y, h, r[2]); p.vl(W - 3, y, h, r[0]);
      if (h > 6) { if (rot === 2) { p.rect(2, y + h - 3, W - 4, 3, r[3]); p.hl(2, y + h - 1, W - 4, r[2]); } else { p.rect(2, y, W - 4, 3, r[3]); p.hl(2, y + 2, W - 4, r[2]); } p.hl(4, rot === 2 ? y + 3 : y + h - 4, W - 8, r[2]); }
    } else {
      const w = Math.round(W * 0.52), x = rot === 1 ? 3 : W - 3 - w;
      p.rect(x, 1, w, Hh - 5, r[1]); p.hl(x, 1, w, r[2]); p.hl(x, Hh - 5, w, r[0]);
      p.rect(rot === 1 ? x + w - 3 : x, 1, 3, Hh - 5, r[3]); p.vl(rot === 1 ? x + 3 : x + w - 4, 3, Hh - 9, r[2]);
    }
  },
  'frame.table'(p, o) {
    const r = ramp(o), W = o.W, Hh = o.H, k = kOf(o);
    p.shadow(W / 2, Hh - 1, W / 2, 1.4);
    if (k === 'endtable') { // a bedside chest: a small top, one drawer, a brass knob
      p.rect(2, 3, 12, 11, r[1]); p.vl(2, 3, 11, r[2]); p.vl(13, 3, 11, r[0]); p.hl(2, 13, 12, r[0]); p.rect(3, 14, 2, 1, r[0]); p.rect(11, 14, 2, 1, r[0]);
      p.rect(1, -1, 14, 4, r[2]); p.hl(1, -1, 14, r[3]); p.hl(1, 3, 14, r[0]);
      p.rect(4, 6, 8, 5, r[2]); p.hl(4, 6, 8, r[3]); p.hl(4, 10, 8, r[0]); p.rect(7, 8, 2, 1, P.gold); return;
    }
    if (k === 'dicetable') { // a round green cloth on a stout foot, a leather cup and two dice on it
      p.rect(6, 7, 4, 6, r[1]); p.vl(6, 7, 6, r[2]); p.rect(3, 13, 10, 2, r[1]); p.hl(3, 13, 10, r[2]);
      p.ellipse(8, 4, 8, 5.6, r[1]); p.ellipse(8, 3, 8, 5.4, r[3]); p.ellipse(8, 3, 6.6, 4.2, KIN.green[1]); p.ellipse(8, 3.6, 6, 3.4, KIN.green[2]);
      p.rect(3, -2, 5, 7, KIN.green[0]); p.rect(3, -3, 4, 6, KIN.walnut[2]); p.vl(3, -3, 6, KIN.walnut[3]); p.vl(6, -2, 5, KIN.walnut[1]); p.hl(3, -3, 4, KIN.wood[3]); p.rect(4, -3, 2, 1, KIN.walnut[0]);
      for (const [x, y] of [[8, 4], [11, 2]]) { p.rect(x, y, 3, 3, KIN.green[0]); p.rect(x - 1, y - 1, 3, 3, P.bone); p.px(x, y, P.ink); } return;
    }
    // legs, the front apron, then a clean top 3 px up with one seam between its boards
    for (const x of [1, W - 4]) { p.rect(x, Hh - 6, 3, 5, r[1]); p.vl(x, Hh - 6, 5, r[2]); p.vl(x + 2, Hh - 6, 5, r[0]); }
    p.rect(0, Hh - 9, W, 3, r[1]); p.hl(0, Hh - 7, W, r[0]);
    p.rect(0, -3, W, Hh - 6, r[2]); p.hl(0, -3, W, r[3]); p.vl(0, -3, Hh - 6, r[3]); p.hl(1, Hh - 10, W - 2, r[3]);
    if (W >= Hh) { for (let y = 1; y < Hh - 11; y += 5) p.hl(2, y, W - 4, r[1]); } else p.vl(W >> 1, -1, Hh - 10, r[1]);
    if (k === 'surgery') { // a clean sheet with a stain on it, a saw, a knife and a bowl laid out at its end
      const l = KIN.linen, s = KIN.steel, v = Hh > W, at = (x, y, w, h, c) => (v ? p.rect(y + 3, x - 3, h, w, c) : p.rect(x, y, w, h, c));
      at(1, -2, 20, 9, l[3]); at(1, 6, 20, 2, l[1]); at(2, 0, 5, 5, P.bone); at(2, 4, 5, 1, l[0]); at(11, 2, 4, 2, KIN.cloth[2]);
      at(23, -1, 6, 2, s[2]); at(23, -1, 6, 1, s[3]); at(29, -1, 2, 2, KIN.walnut[2]); at(24, 3, 5, 3, KIN.brass[2]); at(25, 4, 3, 1, KIN.cloth[1]);
    }
  },
  cloth(p, o) { // a red runner with a gold edge, plates beside it, a candle on it
    const W = o.W, Hh = o.H, r = KIN.cloth, cx = W >> 1;
    const plate = (x, y, c) => { p.rect(x + 1, y, 4, 4, P.mist); p.rect(x, y + 1, 6, 2, P.mist); p.rect(x + 1, y + 1, 4, 2, P.bone); p.rect(x + 2, y + 1, 2, 1, c); };
    let cy = -1;
    if (W > 32) { // the long table: the runner goes its whole length
      const y = (Hh >> 1) - 8; p.rect(0, y, W, 8, r[1]); p.hl(0, y, W, KIN.brass[2]); p.hl(0, y + 7, W, KIN.brass[2]); p.hl(0, y + 6, W, r[0]); cy = y + 1;
      for (let x = 6; x < W - 6; x += 14) { plate(x, -2, x % 4 ? P.orange : P.moss3); plate(x + 2, Hh - 15, x % 4 ? P.moss3 : P.orange); }
    } else if (W >= Hh) {
      p.rect(cx - 5, -3, 10, Hh - 4, r[1]); p.vl(cx - 5, -3, Hh - 4, KIN.brass[2]); p.vl(cx + 4, -3, Hh - 4, KIN.brass[2]); p.hl(cx - 4, -3, 8, r[2]);
      p.rect(cx - 5, Hh - 9, 10, 2, r[0]); p.hl(cx - 5, Hh - 7, 10, KIN.brass[2]);
      plate(3, 0, P.orange); plate(W - 9, 0, P.moss3);
    } else {
      p.rect(4, -3, 8, Hh - 4, r[1]); p.vl(4, -3, Hh - 4, KIN.brass[2]); p.vl(11, -3, Hh - 4, KIN.brass[2]); p.hl(5, -3, 6, r[2]);
      p.rect(4, Hh - 9, 8, 2, r[0]); p.hl(4, Hh - 7, 8, KIN.brass[2]); cy = (Hh >> 1) - 7;
    }
    p.rect(cx - 2, cy + 4, 4, 1, KIN.brass[2]); p.rect(cx - 1, cy, 2, 4, P.bone); p.vl(cx, cy, 4, P.mist); p.rect(cx - 1, cy - 2, 2, 2, P.gold); p.px(cx - 1, cy - 3, P.flame);
  },
  'frame.chair'(p, o) { // a plain chair: a solid back, a pale seat, square legs
    const r = ramp(o), rot = o.rot & 3;
    p.shadow(8, 14, 5.5, 1.4);
    const leg = (x, y, h) => { p.rect(x, y, 2, h, r[1]); p.vl(x + 1, y, h, r[0]); };
    const back = (x, y, w, h) => { p.rect(x, y, w, h, r[1]); p.rect(x, y, w, 2, r[2]); p.hl(x, y, w, r[3]); p.vl(x, y, h, r[2]); p.vl(x + w - 1, y + 2, h - 2, r[0]); };
    if (rot === 0) back(3, -6, 10, 12);
    leg(3, 9, 5); leg(11, 9, 5);
    if (rot === 1) back(11, -6, 3, 17); if (rot === 3) back(2, -6, 3, 17);
    p.rect(3, 4, 10, 5, r[2]); p.hl(3, 4, 10, r[3]); p.hl(3, 8, 10, r[1]);
    if (rot === 1) p.vl(11, -5, 14, r[1]); if (rot === 3) p.vl(4, -5, 14, r[0]);
    if (rot === 2) back(3, 0, 10, 10);
  },
  bench(p, o) { // a work bench: a thick pale top, a drawer with a brass pull, square legs, a low shelf between them
    const r = ramp(o), W = o.W, Hh = o.H;
    p.shadow(W / 2, Hh - 1, W / 2, 1.4);
    p.rect(2, Hh - 4, W - 4, 2, r[0]);
    for (const x of [1, W - 4]) { p.rect(x, Hh - 8, 3, 7, r[1]); p.vl(x, Hh - 8, 7, r[2]); p.vl(x + 2, Hh - 8, 7, r[0]); }
    p.rect(0, Hh - 10, W, 4, r[1]); p.hl(0, Hh - 7, W, r[0]);
    if (W >= Hh) { p.rect(W / 2 - 5, Hh - 9, 10, 3, r[2]); p.hl(W / 2 - 5, Hh - 7, 10, r[0]); p.rect(W / 2 - 1, Hh - 8, 2, 1, P.gold); }
    p.rect(0, -3, W, Hh - 7, r[2]); p.hl(0, -3, W, r[3]); p.vl(0, -3, Hh - 7, r[3]); p.hl(0, Hh - 11, W, r[3]);
    if (W >= Hh) p.hl(2, 0, W - 4, r[1]); else p.vl(W >> 1, -1, Hh - 11, r[1]);
  },
  'tool.saw'(p, o) { // a hand saw lying on the top
    const x = 3, y = o.W >= o.H ? -1 : 1, wd = o.W >= o.H ? 9 : 6, s = KIN.steel;
    p.rect(x + 3, y + 1, wd, 2, s[2]); p.hl(x + 3, y + 1, wd, s[3]); p.hl(x + 3, y + 3, wd - 2, s[0]);
    p.rect(x - 1, y, 4, 4, KIN.walnut[1]); p.hl(x - 1, y, 4, KIN.walnut[2]); p.px(x + 1, y + 2, KIN.walnut[0]);
  },
  'tool.plane'(p, o) { const x = o.W >= o.H ? o.W - 13 : 4, y = o.W >= o.H ? 0 : 16; p.rect(x, y, 7, 3, KIN.walnut[1]); p.hl(x, y, 7, KIN.walnut[3]); p.rect(x + 3, y - 2, 2, 2, KIN.steel[2]); p.px(x + 1, y - 1, KIN.walnut[2]); p.rect(x + 8, y + 1, 3, 2, KIN.wood[3]); },
  'planks.offcut'(p, o) { if (o.W < o.H) return; for (let k = 0; k < 2; k++) { p.rect(o.W - 13, o.H - 4 - k * 2, 8, 2, KIN.wood[2]); p.hl(o.W - 13, o.H - 4 - k * 2, 8, KIN.wood[3]); } },
  'tool.mallet'(p, o) { const x = 3, y = 0; p.rect(x + 4, y + 1, 6, 2, KIN.wood[2]); p.hl(x + 4, y + 2, 6, KIN.wood[0]); p.rect(x, y - 1, 4, 5, KIN.wood[1]); p.hl(x, y - 1, 4, KIN.wood[3]); p.vl(x + 3, y, 4, KIN.wood[0]); },
  'tool.chisel'(p, o) { if (o.W < o.H) { p.rect(6, 15, 4, 1, KIN.steel[3]); p.rect(4, 15, 2, 1, KIN.walnut[1]); return; } p.rect(3, 5, 3, 1, KIN.walnut[1]); p.rect(6, 5, 4, 1, KIN.steel[3]); },
  'block.offcut'(p, o) { // the block being cut, half dressed, on the bench
    if (o.W < o.H) return; const r = o.fam === 'stone' ? o.r : KIN.stone, x = o.W - 15;
    p.rect(x - 1, -5, 13, 10, P.ink); p.rect(x, -4, 11, 4, r[3]); p.hl(x, -4, 11, '#ffffff'); p.rect(x, 0, 11, 4, r[2]); p.hl(x, 3, 11, r[1]); p.vl(x + 5, 0, 3, r[1]); p.vl(x + 10, -4, 8, r[1]);
  },
  bracket(p, o) { // a candle stand: an iron foot, a stem and three candles; the middle flame is live (FLAME_AT)
    const c = KIN.iron;
    p.shadow(8, 14, 5, 1.4);
    p.rect(5, 12, 6, 2, c[1]); p.hl(5, 12, 6, c[3]); p.rect(4, 13, 8, 1, c[0]); p.rect(7, -3, 2, 15, c[2]); p.vl(8, -3, 15, c[0]); p.rect(6, 4, 4, 2, c[2]); p.hl(6, 4, 4, c[3]);
    p.rect(2, 0, 12, 2, c[2]); p.hl(2, 0, 12, c[3]); p.hl(3, 1, 10, c[1]);
    for (const x of [2, 12]) { p.rect(x - 1, -2, 4, 2, c[2]); p.hl(x - 1, -2, 4, c[3]); p.rect(x, -6, 2, 4, P.bone); p.vl(x + 1, -6, 4, P.mist); if (!o.cold) { p.rect(x, -8, 2, 2, P.gold); p.px(x, -9, P.flame); } }
    p.rect(6, -4, 4, 2, c[2]); p.hl(6, -4, 4, c[3]); p.rect(7, -9, 2, 5, P.bone); p.vl(8, -9, 5, P.mist);
  },
  flame() {}, // live, drawn per frame (flameSprite)
  'post.wood'(p, o) {
    const r = ramp(o);
    if (kOf(o) === 'lantern') { // a post with an arm, an iron lantern with a warm pane hung from it (the flame in it is live)
      const i = KIN.iron; p.shadow(6, 14, 6, 1.4);
      p.rect(3, -17, 4, 31, r[1]); p.vl(3, -17, 31, r[3]); p.vl(6, -17, 31, r[0]); p.rect(1, 11, 8, 4, r[1]); p.hl(1, 11, 8, r[3]);
      p.rect(3, -18, 12, 2, r[2]); p.hl(3, -18, 12, r[3]); p.rect(11, -16, 2, 2, i[1]);
      p.rect(8, -14, 8, 10, P.ink); p.rect(9, -14, 6, 9, KIN.walnut[2]); p.rect(9, -10, 6, 4, KIN.ember[2]); p.hl(8, -14, 8, i[3]); p.hl(8, -5, 8, i[2]); p.vl(8, -13, 8, i[2]); p.vl(15, -13, 8, i[1]);
      return;
    }
    p.shadow(8, 15, 5, 1.5, 8);
    p.rect(6, -14, 4, 29, r[1]); p.vl(6, -14, 29, r[2]); p.vl(9, -14, 29, r[0]);
    p.px(7, -6, r[0]); p.px(8, 3, r[0]);
    p.rect(3, -12, 2, 4, r[0]); p.rect(11, -12, 2, 4, r[0]); // braces
  },
  beam(p, o) { const r = ramp(o); board(p, 0, -17, 16, 4, r); p.px(7, -16, P.slate1); },
  'post.stone'(p, o) {
    const r = ramp(o, RAMP.granite);
    p.shadow(8, 15, 6, 1.6, 8);
    p.rect(4, -12, 8, 26, r[1]); p.rect(4, -12, 2, 26, r[2]); p.rect(10, -12, 2, 26, r[0]);
    p.hl(5, -4, 6, r[0]); p.hl(5, 5, 6, r[0]);
    block(p, 3, 12, 10, 3, r);
  },
  capital(p, o) { const r = ramp(o, RAMP.granite); block(p, 2, -16, 12, 4, r); p.hl(3, -12, 10, r[0]); },
  hearthring(p, o) { // the Hearth: a ring of dressed stones round a bed of coals, two logs on it
    const W = o.W, Hh = o.H, cx = W / 2, cy = Hh / 2 + 2, r = KIN.stone;
    p.shadow(cx, cy + 4, W / 2 - 1, Hh / 2 - 5);
    p.ellipse(cx, cy, W / 2 - 3, Hh / 2 - 6, P.ink);
    p.ellipse(cx, cy, W / 2 - 6, Hh / 2 - 9, o.cold ? P.slate1 : P.ember0); p.ellipse(cx, cy, W / 2 - 10, Hh / 2 - 12, o.cold ? P.slate2 : P.ember1);
    if (!o.cold) p.ellipse(cx, cy + 1, W / 2 - 14, Hh / 2 - 15, P.orange);
    const n = 16;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, x = Math.round(cx + Math.cos(a) * (W / 2 - 5)) - 3, y = Math.round(cy + Math.sin(a) * (Hh / 2 - 8)) - 3;
      p.rect(x - 1, y, 8, 6, P.ink); p.rect(x, y, 6, 5, r[2]); p.hl(x, y, 6, r[3]); p.hl(x, y + 4, 6, r[0]); p.hl(x, y + 3, 6, r[1]);
    }
    for (const [x, y, w] of [[cx - 9, cy + 1, 18], [cx - 6, cy - 3, 13]]) { p.rect(x, y, w, 3, KIN.walnut[1]); p.hl(x, y, w, KIN.walnut[2]); p.hl(x, y + 2, w, KIN.walnut[0]); p.rect(x + w - 1, y, 2, 3, KIN.wood[3]); }
  },
  kettle(p, o) { // a tripod and kettle on the east side of the ring
    const x = o.W - 12, y = 4;
    p.line(x, y + 12, x + 4, y - 4, P.slate1); p.line(x + 8, y + 12, x + 4, y - 4, P.slate1);
    p.ellipse(x + 4, y + 4, 4, 3, P.slate1); p.hl(x + 1, y + 2, 6, P.slate2); p.px(x + 2, y + 2, P.slate3);
    p.rect(x + 3, y - 1, 2, 1, P.slate2);
  },
  campfire(p, o) { // a ring of stones around crossed logs; the flame is live (FLAME_AT)
    const r = KIN.stone;
    p.shadow(8, 11, 8, 4.5);
    p.ellipse(8, 10, 6, 4, P.ink); p.ellipse(8, 10, 4.5, 2.6, o.cold ? P.slate1 : P.ember1); if (!o.cold) p.ellipse(8, 10.5, 3, 1.4, P.orange);
    for (const [x, y] of [[1, 8], [3, 5], [7, 4], [11, 5], [13, 8]]) { p.rect(x - 1, y, 4, 3, r[2]); p.hl(x - 1, y, 4, r[3]); p.hl(x - 1, y + 2, 4, r[0]); }
    p.line(3, 11, 12, 8, KIN.walnut[1]); p.line(3, 10, 12, 7, KIN.walnut[2]); p.line(4, 7, 13, 11, KIN.walnut[2]); p.line(4, 6, 13, 10, KIN.wood[2]);
    for (const [x, y] of [[1, 11], [4, 13], [8, 13], [12, 12]]) { p.rect(x - 1, y, 4, 3, r[2]); p.hl(x - 1, y, 4, r[3]); p.hl(x - 1, y + 2, 4, r[0]); }
  },
  brazier(p, o) { // an iron bowl of coals on three legs; the flame is live (FLAME_AT)
    const c = KIN.iron;
    p.shadow(8, 14, 5.5, 1.4);
    p.line(4, 14, 6, 8, c[1]); p.line(5, 14, 7, 8, c[2]); p.line(11, 14, 9, 8, c[1]); p.line(12, 14, 10, 8, c[0]); p.rect(7, 9, 2, 5, c[1]);
    p.rect(2, 3, 12, 4, c[1]); p.rect(3, 7, 10, 2, c[1]); p.hl(4, 8, 8, c[0]); p.vl(2, 4, 3, c[2]); p.vl(3, 5, 3, c[2]);
    p.ellipse(8, 3, 7, 2.6, c[3]); p.ellipse(8, 3, 5.6, 1.6, o.cold ? P.slate1 : P.ember1); if (!o.cold) { p.hl(5, 3, 6, P.orange); p.hl(6, 2, 3, P.gold); }
  },
  bloomery(p, o) { // a squat shaft furnace of stone and clay on a plinth: the glowing mouth at the front,
    // leather bellows on the west side, a slag lump and a few coals; a small live flame licks the top
    const r = ramp(o, RAMP.granite), cl = RAMP.wood;
    p.shadow(16, 29, 14, 2.5, 8);
    // the plinth: top surface and front face with mortar joints
    p.rect(2, 16, 28, 8, r[1]); p.hl(2, 16, 28, r[2]); p.vl(2, 16, 8, r[2]); p.px(2, 16, r[3]);
    p.rect(2, 24, 28, 5, r[0]); p.hl(2, 24, 28, r[1]);
    for (const x of [8, 15, 22]) p.vl(x, 25, 4, P.ink);
    // the shaft: tapered rows (wide at the base), lit on the west, clay daub bands
    for (let y = -12; y <= 21; y++) {
      const k = (y + 12) / 33, hw = Math.round(5 + k * 4), x0 = 16 - hw, x1 = 16 + hw;
      p.rect(x0, y, x1 - x0, 1, r[1]);
      p.px(x0, y, r[2]); p.px(x0 + 1, y, r[2]); p.px(x1 - 1, y, r[0]); p.px(x1 - 2, y, r[0]);
      if (((y + 12) & 3) === 3) for (let x = x0 + 2; x < x1 - 2; x += 3) p.px(x + (((y + 12) >> 2) & 1), y, r[0]);
    }
    for (const by of [-4, 6]) { const hw = Math.round(5 + ((by + 12) / 33) * 4); p.rect(16 - hw, by, hw * 2, 2, cl[1]); p.hl(16 - hw, by, hw * 2, cl[2]); p.px(16 - hw, by, cl[3]); }
    // the throat at the top: a dark ring with embers
    p.rect(12, -13, 8, 2, P.ink); p.hl(13, -13, 6, P.ember0); p.px(15, -13, P.orange); p.px(17, -13, P.gold);
    // the mouth: an arch, coals glowing inside
    p.rect(13, 14, 6, 8, P.ink); p.hl(14, 13, 4, P.ink);
    p.rect(14, 16, 4, 6, P.ember0); p.rect(14, 19, 4, 3, P.ember1); p.px(15, 20, P.orange); p.px(16, 21, P.gold); p.px(14, 17, P.orange); p.px(17, 18, P.flame);
    // bellows on the west: a leather wedge with boards and a nozzle into the mouth
    p.rect(1, 18, 7, 5, P.umber2); p.hl(1, 18, 7, P.umber3); p.hl(1, 22, 7, P.umber1);
    p.px(3, 20, P.umber1); p.px(5, 20, P.umber1);
    p.rect(0, 17, 2, 7, cl[1]); p.vl(0, 17, 7, cl[2]);
    p.hl(8, 20, 5, P.slate1); p.px(12, 20, P.slate2);
    // a slag lump and coals at the east foot
    p.rect(23, 20, 4, 3, P.slate0); p.px(23, 20, P.slate2); p.px(25, 21, P.ember1);
    for (const [x, y] of [[26, 17], [28, 18], [27, 19]]) { p.rect(x, y, 2, 1, P.night); p.px(x, y, P.slate2); }
  },
  forgebed(p, o) { // a smith's forge: a hooded stone hearth with a wide mouth of coals (west), an anvil on a stump before it
    // (south-east) and a quench tub (north-east); the coals' flame is live
    const r = o.fam === 'stone' ? ramp(o, KIN.stone) : KIN.stone, i = KIN.iron, w = KIN.walnut;
    p.shadow(10, 25, 11, 2); p.shadow(25, 29, 7, 1.6);
    // the hood: an iron cap, then a stone flue widening to the hearth
    for (let y = -13; y < 1; y++) { const hw = Math.round(5 + ((y + 13) / 13) * 4), x0 = 9 - hw; p.hl(x0, y, hw * 2, r[1]); p.rect(x0, y, 2, 1, r[2]); p.rect(9 + hw - 2, y, 2, 1, r[0]); }
    p.rect(3, -15, 12, 3, r[2]); p.hl(3, -15, 12, r[3]); p.hl(3, -13, 12, r[0]);
    p.rect(-1, 0, 20, 2, i[2]); p.hl(-1, 0, 20, i[3]);
    // the mouth and its coals, between two cheeks
    p.rect(0, 2, 18, 8, r[1]); p.vl(0, 2, 8, r[2]); p.vl(17, 2, 8, r[0]); p.rect(3, 2, 12, 8, P.ink); p.rect(3, 7, 12, 3, P.ember1); p.rect(4, 7, 10, 2, P.orange); p.hl(5, 7, 3, P.flame); p.hl(10, 7, 2, P.gold);
    // the hearth's lip and its dressed front
    p.rect(-1, 10, 20, 3, r[3]); p.hl(-1, 12, 20, r[1]); p.rect(0, 13, 18, 12, r[1]); p.vl(0, 13, 12, r[2]); p.vl(17, 13, 12, r[0]); p.hl(0, 24, 18, r[0]);
    p.hl(1, 17, 16, r[0]); p.hl(1, 21, 16, r[0]); for (const [x, y] of [[6, 14], [13, 14], [3, 18], [9, 18], [15, 18], [6, 22], [13, 22]]) p.vl(x, y, y === 22 ? 2 : 3, r[0]);
    // the quench tub
    p.rect(22, 2, 9, 9, w[2]); p.vl(22, 2, 9, w[3]); p.vl(30, 2, 9, w[0]); p.hl(22, 5, 9, i[2]); p.hl(22, 9, 9, i[1]); p.ellipse(26.5, 2, 4.5, 2, w[3]); p.ellipse(26.5, 2, 3.4, 1.2, P.water); p.hl(25, 1, 3, P.shallow);
    // the anvil on its stump
    p.rect(21, 22, 9, 7, w[2]); p.vl(21, 22, 7, w[3]); p.vl(29, 22, 7, w[0]); p.hl(21, 25, 9, i[1]); p.rect(21, 21, 9, 1, KIN.wood[3]);
    p.rect(23, 18, 5, 3, i[1]); p.rect(20, 14, 11, 4, i[2]); p.hl(18, 14, 13, i[3]); p.hl(19, 15, 2, i[2]); p.hl(20, 17, 11, i[0]); p.rect(25, 13, 4, 1, P.orange); p.px(26, 13, P.flame);
  },
  placeholder(p, o) { // a later structure: a staked plot with a sign (its art arrives in its stage)
    const W = o.W, Hh = o.H;
    p.dither(1, 1, W - 2, Hh - 2, P.umber2, 4);
    for (const [x, y] of [[0, 0], [W - 2, 0], [0, Hh - 2], [W - 2, Hh - 2]]) { p.rect(x, y - 3, 2, 5, P.umber2); p.px(x, y - 3, P.tan); }
    p.hl(2, 0, W - 4, P.tan); p.hl(2, Hh - 1, W - 4, P.tan); p.vl(0, 2, Hh - 4, P.tan); p.vl(W - 1, 2, Hh - 4, P.tan);
    const sx = (W >> 1) - 5, sy = (Hh >> 1) - 10;
    p.rect(sx + 4, sy + 6, 2, 10, P.umber1);
    board(p, sx, sy, 10, 7, RAMP.wood);
    p.rect(sx + 3, sy + 2, 4, 1, P.umber0); p.px(sx + 6, sy + 3, P.umber0); p.px(sx + 5, sy + 4, P.umber0); p.px(sx + 5, sy + 6, P.umber0);
  },

  // ---- Items (stacks on the ground; n = stack bucket 0-3) -------------------------------------------
  logs(p, o) { // logs in a stack, their cut ends to the east
    const r = ramp(o), k = [1, 2, 3, 3][o.n | 0];
    p.shadow(8, 13, 7, 1.4);
    for (const [x, y] of [[1, 9], [2, 5], [3, 1]].slice(0, k)) {
      p.rect(x, y + 4, 12, 1, P.ink); p.rect(x, y, 10, 4, r[1]); p.hl(x, y, 10, r[2]); p.hl(x, y + 3, 10, r[0]); p.px(x + 3, y + 1, r[0]); p.px(x + 4, y + 1, r[0]);
      p.rect(x + 9, y, 4, 4, r[3]); p.rect(x + 10, y + 1, 2, 2, r[2]);
    }
  },
  stonepile(p, o) { // rounded stones: one, two, then a small heap
    const r = ramp(o, KIN.stone), k = [1, 2, 3, 4][o.n | 0];
    p.shadow(8, 13, 7, 1.4);
    const at = HEAP[k - 1];
    for (const [x, y] of at) lump(p, x, y, r);
  },
  blocks(p, o) { // dressed blocks, square and pale on top
    const r = ramp(o, KIN.stone), k = [1, 2, 3, 3][o.n | 0];
    p.shadow(8, 13, 7.5, 1.4);
    for (const [x, y] of (k === 1 ? [[4, 7]] : [[0, 7], [8, 7], [4, 0]]).slice(0, k)) {
      p.rect(x - (y ? 0 : 1), y - 1, y ? 8 : 10, 9, P.ink); p.rect(x, y, 8, 3, r[3]); p.rect(x, y + 3, 8, 4, r[2]); p.hl(x, y + 6, 8, r[1]); p.vl(x + 7, y + 3, 4, r[1]);
    }
  },
  orepile(p, o) { // dark host stones with the metal showing in them (iron ore is rust red)
    const r = o.mat === 'iron' ? RUST : ramp(o, KIN.copper), k = [1, 2, 3, 4][o.n | 0];
    p.shadow(8, 13, 7, 1.4);
    const at = HEAP[k - 1];
    for (const [x, y] of at) { lump(p, x, y, KIN.iron); p.rect(x + 1, y + 1, 2, 2, r[2]); p.px(x + 1, y + 1, r[3]); p.px(x + 4, y + 2, o.mat === 'copper' ? KPAL.teal : r[2]); }
  },
  coalpile(p, o) { // black lumps with a cold sheen
    const k = [1, 2, 3, 4][o.n | 0], r = ['#1a1024', '#2c2540', '#474464', '#9a9cc0'];
    p.shadow(8, 13, 7, 1.4);
    const at = HEAP[k - 1];
    for (const [x, y] of at) { p.rect(x - 1, y - 1, 8, 6, r[0]); p.rect(x, y + 1, 6, 3, r[1]); p.rect(x + 1, y, 3, 4, r[1]); p.rect(x + 1, y + 1, 2, 2, r[2]); p.hl(x + 1, y, 2, r[3]); p.px(x + 4, y + 2, o.mat === 'copper' ? KPAL.teal : r[2]); }
  },
  ingots(p, o) { // cast bars, stacked
    const r = ramp(o, KIN.iron), k = [1, 2, 3, 3][o.n | 0];
    p.shadow(8, 13, 7.5, 1.4);
    for (const [x, y] of (k === 1 ? [[4, 8]] : [[0, 9], [8, 9], [4, 4]]).slice(0, k)) {
      p.rect(x + 1, y - 1, 6, 1, P.ink); p.rect(x + 1, y, 6, 2, r[3]); p.rect(x, y + 2, 8, 3, r[2]); p.hl(x, y + 4, 8, r[1]); p.vl(x + 7, y + 2, 3, r[1]); p.hl(x, y + 5, 8, r[0]);
    }
  },
  crate(p, o) { // installable furniture travels packed: a lashed crate in its material
    const r = ramp(o);
    p.shadow(8, 13, 7, 1.4);
    p.rect(2, 2, 12, 11, r[2]); p.hl(2, 2, 12, r[3]); p.vl(2, 2, 11, r[3]); p.vl(13, 2, 11, r[0]); p.hl(2, 12, 12, r[0]); p.rect(4, 4, 8, 7, r[1]); p.line(4, 10, 11, 4, r[2]); p.hl(2, 7, 12, P.umber0);
  },
  'tag.bed'(p) { p.rect(8, 9, 4, 2, P.bone); p.px(8, 8, P.bone); },
  'tag.table'(p) { p.hl(7, 8, 5, P.bone); p.px(8, 9, P.bone); p.px(11, 9, P.bone); },
  'tag.chair'(p) { p.vl(8, 7, 4, P.bone); p.hl(8, 9, 3, P.bone); p.px(10, 10, P.bone); },
  timber(p, o) { // sawn boards, two and one across them
    const r = ramp(o); p.shadow(8, 13, 7.5, 1.4);
    for (const [x, y, w] of [[1, 9, 14], [2, 5, 12]]) { p.rect(x, y, w, 4, r[2]); p.hl(x, y, w, r[3]); p.hl(x, y + 3, w, r[0]); p.hl(x + 2, y + 2, w - 5, r[1]); }
  },
  drum(p, o) { // a column section lying on its side
    const r = ramp(o, RAMP.granite);
    p.shadow(8, 13, 7, 1.5, 8);
    p.rect(3, 6, 9, 6, r[1]); p.hl(3, 6, 9, r[2]); p.hl(3, 11, 9, r[0]);
    p.ellipse(12.5, 9, 2, 3, r[2]); p.px(12, 8, r[3]);
  },
  roots(p, o) { // hearthroot: orange tubers with green tops
    const k = [1, 2, 3, 3][o.n | 0];
    p.shadow(8, 13, 6, 1.4);
    for (const [x, y] of (k === 1 ? [[5, 8]] : [[2, 8], [8, 8], [5, 4]]).slice(0, k)) { p.rect(x + 1, y - 3, 1, 3, P.moss2); p.rect(x + 3, y - 3, 1, 3, P.moss3); p.rect(x - 1, y - 1, 7, 7, P.ink); p.rect(x, y, 5, 4, P.orange); p.hl(x + 1, y + 4, 3, P.ember1); p.hl(x, y, 3, P.gold); p.vl(x + 4, y + 1, 3, P.ember1); p.vl(x + 1, y - 2, 2, P.moss2); p.vl(x + 3, y - 2, 2, P.moss3); }
  },
  berries(p, o) { // a wooden bowl of red berries
    const k = o.n | 0, w = KIN.wood;
    p.shadow(8, 13, 6, 1.4);
    p.ellipse(8, 7, 5.6, k > 1 ? 4 : 2.6, KPAL.ember1); for (const [x, y] of [[4, 6], [7, 5], [10, 6], [6, 3], [9, 3]].slice(0, k > 1 ? 5 : 3)) { p.rect(x, y, 2, 2, P.danger); p.px(x, y, P.peach); }
    p.rect(2, 8, 12, 2, w[3]); p.rect(3, 10, 10, 2, w[2]); p.rect(4, 12, 8, 1, w[0]); p.px(11, 2, P.moss3); p.px(12, 3, P.moss2);
  },
  pickhead(p) { // a pick lying on the ground: an ash haft and an iron head
    p.shadow(8, 13, 7, 1.4, 8);
    p.line(2, 12, 12, 7, P.umber2); p.line(3, 12, 12, 8, P.umber3);
    p.line(9, 3, 15, 10, P.slate2); p.px(9, 3, P.mist); p.px(15, 10, P.slate3); p.px(12, 6, P.slate1);
  },
  spearshaft(p) { // a spear lying on the ground: a long haft, a binding and a leaf-shaped iron head
    p.shadow(8, 13, 7.5, 1.3, 8);
    p.line(0, 13, 11, 6, P.umber2); p.line(1, 13, 11, 7, P.umber3);
    p.px(10, 6, P.tan); p.px(11, 6, P.tan);
    p.rect(12, 4, 2, 2, P.slate2); p.px(14, 3, P.slate3); p.px(15, 2, P.mist); p.px(12, 4, P.mist); p.px(13, 5, P.slate1);
  },
  meat(p) { // a joint with its bone
    p.shadow(8, 13, 6, 1.4);
    p.ellipse(7, 8.5, 5.6, 4.2, KPAL.ember1); p.ellipse(6.5, 8, 4.4, 3, P.danger); p.ellipse(5, 7.5, 1.6, 1.4, P.peach); p.hl(4, 12, 7, P.ember0);
    p.rect(11, 6, 3, 2, P.bone); p.rect(13, 4, 2, 2, P.bone); p.rect(14, 7, 2, 2, P.bone);
  },
  eggs(p) { p.shadow(8, 13, 6, 1.5, 8); for (const [x, y] of [[4, 9], [8, 10], [10, 8], [6, 7]]) { p.rect(x, y, 3, 3, P.bone); p.px(x + 2, y + 2, P.mist); p.px(x, y, P.flame); } },
  meal(p) { // a plate of food
    p.shadow(8, 13, 6.5, 1.4);
    p.ellipse(8, 9.5, 7, 3.8, P.mist); p.ellipse(8, 9, 6.6, 3.2, P.bone); p.ellipse(8, 9, 4.6, 2.2, P.umber3); p.rect(5, 7, 3, 2, P.orange); p.rect(9, 7, 3, 2, P.moss3); p.hl(6, 9, 5, P.gold);
  },
};

// ---- W6.3: furniture, altars and air structures (EMBERCROWN-WORLD.md 5 rows 14-15). Two bases drawn by key, as
// kit2.js `addon`: `furnish` (furniture and the creed altars) and `airwork` (chimney, vent shaft, bellows fan, damp lamp,
// lightning rod). W6_ARTS lists [def id, base, tint, w, h] for keys.js to register as struct.<id>. ----
export const W6_ARTS = Object.freeze([
  ['bathpool', 'furnish', 'stone', 2, 2], ['hammock', 'furnish', 'wood', 1, 2], ['nookbed', 'furnish', 'stone', 1, 2], ['hearthniche', 'furnish', 'stone', 1, 1],
  ['feltrug', 'furnish', 'wood', 2, 1], ['reedscreen', 'furnish', 'wood', 1, 1], ['shellbasin', 'furnish', 'stone', 1, 1], ['lanternshrine', 'furnish', 'stone', 1, 1],
  ['loomtapestry', 'furnish', 'wood', 2, 1], ['musicstand', 'furnish', 'wood', 1, 1], ['candlerack', 'furnish', 'wood', 1, 1], ['prayermat', 'furnish', 'wood', 1, 1],
  ['totem', 'furnish', 'wood', 1, 1], ['standingstone', 'furnish', 'stone', 1, 1],
  ['altar_hearth', 'furnish', 'stone', 2, 1], ['altar_delving', 'furnish', 'stone', 2, 1], ['altar_green', 'furnish', 'wood', 2, 1], ['altar_tide', 'furnish', 'stone', 2, 1],
  ['altar_stones', 'furnish', 'stone', 2, 1], ['altar_grey', 'furnish', 'stone', 2, 1], ['altar_road', 'furnish', 'wood', 2, 1],
  ['chimney', 'airwork', 'stone', 1, 1], ['ventshaft', 'airwork', 'stone', 1, 1], ['bellowsfan', 'airwork', 'wood', 1, 1], ['damplamp', 'airwork', 'metal', 1, 1],
  ['lightningrod', 'airwork', 'metal', 1, 1],
  ['heat_vent', 'airwork', 'metal', 1, 1],   // v0.9.8: its own look (it borrowed the chimney's)
]);
const kOf = (o) => (o.key || '').replace(/^struct\./, '');
const G = () => RAMP.granite, Wd = () => RAMP.wood;
/** A stone altar table (2 x 1, or turned 1 x 2) with a lit top: the shared body of the creed altars. */
function altarBody(p, r, W = 32, Hh = 16) { p.shadow(W >> 1, Hh - 2, (W >> 1) - 1, 1.6); p.rect(3, 6, W - 6, Hh - 8, r[1]); p.vl(3, 6, Hh - 8, r[2]); p.vl(W - 4, 6, Hh - 8, r[0]); p.hl(3, Hh - 3, W - 6, r[0]); p.rect(1, 2, W - 2, 5, r[2]); p.hl(1, 2, W - 2, r[3]); p.hl(1, 6, W - 2, r[0]); }
/** A painter at half the width: what lies on a 2 x 1 top, on the same top turned 1 x 2. */
const narrow = (p, dy) => ({ px: (x, y, c) => p.px(x >> 1, y + dy, c), rect: (x, y, w, h, c) => p.rect(x >> 1, y + dy, Math.max(1, w >> 1), h, c), hl: (x, y, w, c) => p.hl(x >> 1, y + dy, Math.max(1, w >> 1), c), vl: (x, y, h, c) => p.vl(x >> 1, y + dy, h, c),
  line: (x0, y0, x1, y1, c) => p.line(x0 >> 1, y0 + dy, x1 >> 1, y1 + dy, c), ellipse: (cx, cy, rx, ry, c) => p.ellipse(cx / 2, cy + dy, rx / 2, ry, c) });
PARTS.furnish = (p, o) => {
  const k = kOf(o), g = G(), w = Wd(), r = ramp(o, o.fam === 'stone' ? g : w), wide = o.W > o.H;
  if (k === 'bathpool') { // a stone rim round warm water, steps at one corner
    p.shadow(16, 30, 15, 2, 8); block(p, 0, 0, 32, 32, g);
    p.rect(3, 3, 26, 26, P.deep); p.rect(4, 4, 24, 23, P.water); p.hl(5, 5, 14, P.shallow); p.hl(8, 12, 10, P.shallow); p.hl(14, 19, 9, P.shallow);
    p.rect(24, 22, 4, 5, g[1]); p.hl(24, 22, 4, g[3]); p.hl(24, 25, 4, g[2]); p.px(10, 8, P.frost); p.px(20, 15, P.frost); return;
  }
  if (k === 'hammock' && wide) { // slung east to west
    for (const x of [1, 29]) { p.vl(x, -6, 19, w[0]); p.vl(x + 1, -6, 19, w[1]); }
    p.line(3, -3, 6, 2, P.umber1); p.line(28, -3, 25, 2, P.umber1);
    for (let x = 5; x < 27; x++) { const sag = x > 9 && x < 22 ? 1 : 0; p.vl(x, 1 + sag, 9 + sag, x & 4 ? P.sand : P.tan); }
    p.vl(o.rot === 1 ? 22 : 9, 3, 7, P.peach); return;
  }
  if (k === 'hammock') { // two posts and a sagging cloth
    p.vl(7, -6, 8, w[0]); p.vl(8, -6, 8, w[1]); p.vl(7, 24, 8, w[0]); p.vl(8, 24, 8, w[1]);
    for (let y = 2; y < 24; y++) { const sag = y > 6 && y < 20 ? 1 : 0; p.hl(3 - sag, y, 10 + sag * 2, y & 4 ? P.sand : P.tan); }
    p.hl(4, 12, 8, P.peach); p.line(8, 2, 8, -4, P.umber1); p.line(8, 24, 8, 28, P.umber1); return;
  }
  if (k === 'nookbed' && wide) { // the same recess along the wall, the pillow at one end
    block(p, 0, -5, 32, 21, g); p.rect(2, -2, 28, 16, P.umber0); p.rect(3, 3, 26, 9, P.plum1); p.rect(o.rot === 1 ? 25 : 3, 4, 4, 7, P.bone); p.vl(o.rot === 1 ? 21 : 10, 3, 9, P.plum0);
    p.rect(2, -2, 28, 4, P.rose); p.hl(2, 1, 28, P.plum1); return;
  }
  if (k === 'nookbed') { // a recess in a stone face, a pillow, a curtain drawn half across
    block(p, 0, -5, 16, 37, g); p.rect(2, -2, 12, 32, P.umber0); p.rect(3, 2, 10, 26, P.plum1); p.rect(4, 2, 8, 4, P.bone); p.hl(3, 10, 10, P.plum0);
    p.rect(2, -2, 4, 32, P.rose); p.vl(3, -2, 32, P.plum1); return;
  }
  if (k === 'hearthniche') { // a small stone hearth: an arched mouth, a log and its fire
    const t = o.fam === 'stone' && o.r ? o.r : KIN.stone;
    p.shadow(8, 14, 8, 1.4); p.rect(0, -8, 16, 23, t[2]); p.vl(0, -8, 23, t[3]); p.vl(15, -8, 23, t[0]); p.hl(0, 14, 16, t[0]);
    p.rect(-1, -11, 18, 4, t[3]); p.hl(-1, -8, 18, t[1]); p.hl(1, -3, 3, t[1]); p.hl(12, -3, 3, t[1]); p.hl(1, 4, 2, t[1]); p.hl(13, 4, 2, t[1]);
    p.rect(3, -1, 10, 12, P.ink); p.rect(4, -2, 8, 1, P.ink); p.rect(5, -3, 6, 1, P.ink);
    if (o.cold) p.rect(4, 9, 8, 2, P.slate1); else { p.rect(4, 7, 8, 4, P.ember1); p.rect(5, 4, 6, 6, P.orange); p.rect(6, 1, 2, 5, P.orange); p.rect(7, 4, 3, 5, P.gold); p.rect(7, 7, 2, 2, P.flame); }
    p.rect(4, 9, 8, 2, KIN.walnut[2]); p.hl(4, 9, 8, KIN.wood[2]); p.rect(2, 11, 12, 2, t[3]); p.hl(2, 13, 12, t[1]); return;
  }
  if (k === 'feltrug' && !wide) { // laid north to south
    p.rect(3, 1, 10, 30, P.ember1); p.rect(5, 3, 6, 26, P.sand); p.hl(3, 1, 10, P.orange); p.hl(3, 30, 10, P.ember0);
    for (let i = 0; i < 4; i++) { p.hl(8 - (i >> 1), 12 + i, 1 + (i & ~1), P.plum1); p.hl(8 - (i >> 1), 19 - i, 1 + (i & ~1), P.plum1); } return;
  }
  if (k === 'feltrug') { // a felt rug with a border and a diamond
    p.rect(1, 3, 30, 10, P.ember1); p.rect(3, 5, 26, 6, P.sand); p.hl(1, 3, 30, P.orange); p.hl(1, 12, 30, P.ember0);
    for (let i = 0; i < 4; i++) { p.hl(16 - i, 6 + i, 1 + i * 2, P.plum1); p.hl(16 - i, 10 - i, 1 + i * 2, P.plum1); } return;
  }
  if (k === 'reedscreen') { // upright reeds bound by two cords
    p.shadow(8, 14, 7, 1.4, 8); for (let x = 2; x < 14; x += 2) { p.vl(x, -8, 21, x & 2 ? P.sand : P.tan); p.vl(x + 1, -8, 21, P.umber3); }
    p.hl(2, -4, 12, P.umber1); p.hl(2, 8, 12, P.umber1); return;
  }
  if (k === 'shellbasin') { // a stone foot under a wide ribbed shell with clear water in it
    const s = KIN.linen, b = KIN.blue; p.shadow(8, 14, 6, 1.4); p.rect(6, 5, 4, 7, g[2]); p.vl(6, 5, 7, g[3]); p.vl(9, 5, 7, g[0]); p.rect(4, 11, 8, 3, g[1]); p.hl(4, 11, 8, g[3]);
    p.ellipse(8, 1, 8, 6, s[1]); p.ellipse(8, 0, 8, 5, s[3]); for (const x of [1, 4, 8, 12, 14]) p.vl(x, 3, 3, s[0]); p.ellipse(8, 0, 6, 3, b[1]); p.ellipse(8, 0.6, 5, 2, b[2]); p.hl(5, -1, 4, b[3]); return;
  }
  if (k === 'lanternshrine') { // a stone pillar with a lit lantern window and a roof cap
    p.shadow(8, 14, 6, 1.4, 8); block(p, 4, -4, 8, 18, g); p.rect(6, -1, 4, 5, P.gold); p.px(7, 0, P.flame); p.px(8, 2, P.flame);
    p.hl(2, -6, 12, g[2]); p.hl(3, -7, 10, g[3]); p.hl(5, -8, 6, g[1]); return;
  }
  if (k === 'loomtapestry' && !wide) { // seen along the wall it hangs on: the rod edge on and the cloth's folds
    const f = (o.n | 0) % 3; p.vl(8, -10, 40, w[1]); p.px(8, -11, w[2]);
    for (let y = -8; y < 28; y++) { const e = ((y >> 3) + f) & 1; p.hl(5 + e, y, 6, y % 12 < 4 ? P.plum1 : y % 12 < 8 ? P.ember1 : P.plum0); if (y % 12 === 4) p.hl(5 + e, y, 6, P.gold); }
    for (let x = 5; x < 11; x += 2) p.px(x, 28, P.gold); return;
  }
  if (k === 'loomtapestry') { // a long hanging on a rod: stripes and a hold sign
    p.hl(0, -8, 32, w[1]); p.px(0, -9, w[2]); p.px(31, -9, w[2]);
    for (let y = -7; y < 9; y++) p.hl(2, y, 28, y < -3 ? P.plum1 : y < 4 ? P.ember1 : P.plum0);
    p.hl(2, -3, 28, P.gold); p.hl(2, 4, 28, P.gold); for (let i = 0; i < 4; i++) p.hl(15 - i, -1 + i, 2 + i * 2, P.sand);
    const f = (o.n | 0) % 3;   // W7.3 sway frame: the fringe and the lower hem stir
    for (let x = 3; x < 30; x += 3) p.px(x + (f === 1 ? 1 : 0), 9 + (f === 2 && x > 15 ? 1 : 0), P.gold);
    if (f) { p.px(f === 1 ? 30 : 1, 8, P.plum0); p.px(f === 1 ? 2 : 29, 8, P.ink); }
    return;
  }
  if (k === 'musicstand') { // a slanted desk on a post with an open sheet on it, a drum at its foot
    const t = KIN.wood; p.shadow(8, 14, 6, 1.4); p.rect(6, 0, 2, 12, t[1]); p.vl(6, 0, 12, t[2]); p.rect(3, 12, 8, 2, t[1]); p.hl(3, 12, 8, t[3]);
    p.rect(0, -8, 14, 9, t[1]); p.hl(0, 0, 14, t[3]); p.rect(1, -8, 12, 7, P.bone); p.vl(7, -8, 7, P.mist); p.hl(2, -6, 4, P.slate2); p.hl(9, -6, 3, P.slate2); p.hl(2, -4, 4, P.slate2); p.hl(9, -4, 3, P.slate2);
    p.rect(9, 6, 7, 8, P.ink); p.rect(10, 8, 6, 5, KIN.cloth[1]); p.hl(10, 7, 6, KIN.linen[3]); p.hl(10, 8, 6, KIN.linen[2]); p.hl(10, 12, 6, KIN.brass[2]); return;
  }
  if (k === 'candlerack') { // an iron frame with two rows of candles
    p.shadow(8, 14, 6, 1.4, 8); p.vl(2, -4, 18, P.slate1); p.vl(13, -4, 18, P.slate1); p.hl(2, 0, 12, P.slate2); p.hl(2, 7, 12, P.slate2);
    for (const [y, n] of [[0, 4], [7, 5]]) for (let i = 0; i < n; i++) { const x = 3 + i * (10 / n) | 0; p.vl(x + 1, y - 3, 3, P.bone); p.px(x + 1, y - 4, P.flame); }
    return;
  }
  if (k === 'prayermat') { // a small woven mat with a fringe
    p.rect(2, 3, 12, 11, P.plum1); p.rect(4, 5, 8, 7, P.rose); for (let i = 0; i < 3; i++) { p.hl(8 - i, 6 + i, 1 + i * 2, P.gold); p.hl(8 - i, 10 - i, 1 + i * 2, P.gold); } p.px(8, 8, P.plum1);
    for (let x = 2; x < 14; x += 2) { p.px(x, 2, P.sand); p.px(x, 14, P.sand); } return;
  }
  if (k === 'totem') { // a carved post: three faces stacked, a beak on top
    p.shadow(8, 14, 4, 1.2, 8); board(p, 5, -12, 6, 26, w);
    for (const y of [-9, -2, 5]) { p.px(6, y, P.ink); p.px(9, y, P.ink); p.hl(6, y + 3, 4, w[0]); p.px(7, y + 1, P.ember1); }
    p.rect(4, -14, 8, 2, P.ember1); p.px(11, -13, P.gold); return;
  }
  if (k === 'standingstone') { // a tall grey stone with lichen
    p.shadow(8, 14, 5, 1.4, 8); p.rect(4, -14, 8, 28, g[1]); p.vl(4, -14, 28, g[2]); p.vl(11, -12, 26, g[0]); p.hl(5, -15, 6, g[2]);
    p.px(6, -6, P.moss3); p.px(7, -5, P.moss2); p.px(9, 4, P.moss3); p.px(8, 8, P.moss2); return;
  }
  if (k.startsWith('altar_')) {
    altarBody(p, k === 'altar_green' || k === 'altar_road' ? KIN.wood : o.mat && o.fam === 'stone' ? o.r : KIN.stone, o.W, o.H);
    if (!wide) p = narrow(p, 8);
    if (k === 'altar_hearth') { p.rect(9, -1, 14, 3, KIN.brass[2]); p.hl(9, -1, 14, KIN.brass[3]); p.rect(11, 2, 10, 2, KIN.brass[1]); p.rect(11, -3, 10, 2, P.ember1); p.rect(12, -5, 8, 3, P.orange); p.rect(14, -7, 4, 5, P.gold); p.rect(15, -4, 2, 2, P.flame); }
    else if (k === 'altar_delving') { p.rect(6, 0, 6, 4, P.slate2); p.px(7, 1, P.gold); p.px(10, 2, P.orange); p.line(14, 3, 26, -3, P.umber2); p.line(23, -5, 27, -1, P.slate3); }
    else if (k === 'altar_green') { p.ellipse(16, 2, 7, 3, P.moss1); p.vl(12, -6, 7, P.moss2); p.vl(19, -8, 9, P.moss3); p.px(11, -7, P.moss3); p.px(20, -9, P.leaf); p.px(16, -3, P.moss3); }
    else if (k === 'altar_tide') { p.ellipse(16, 3, 9, 2.5, P.deep); p.hl(9, 3, 14, P.water); p.hl(11, 2, 6, P.shallow); for (let x = 7; x < 26; x += 3) p.px(x, 6, P.bone); }
    else if (k === 'altar_stones') { for (const [x, y, c] of [[6, 0, g[2]], [11, -3, g[1]], [16, -1, g[2]], [21, -4, g[1]], [24, 0, g[2]]]) { p.rect(x, y, 4, 4, c); p.px(x + 1, y + 1, g[3]); } }
    else if (k === 'altar_grey') { p.rect(8, -1, 16, 4, P.mist); p.hl(8, -1, 16, P.bone); p.hl(10, 2, 12, P.slate2); p.px(15, 0, P.violet); }
    else if (k === 'altar_road') { p.vl(24, -12, 16, w[0]); p.rect(21, -12, 9, 4, w[2]); p.px(28, -10, P.ink); p.ellipse(10, 2, 5, 2, P.umber1); p.ellipse(10, 1, 3, 1.2, P.sand); p.px(13, 0, P.bone); }
    return;
  }
  board(p, 2, 4, 12, 9, r);   // an unknown key: a plain crate-like body
};
PARTS.airwork = (p, o) => {
  const k = kOf(o), g = G(), w = Wd();
  if (k === 'chimney') { // a tall brick stack with a cap and a sooty mouth
    p.shadow(8, 14, 5, 1.4, 8); block(p, 3, -20, 10, 34, g);
    for (let y = -16; y < 12; y += 4) { p.hl(4, y, 8, g[0]); p.px(y & 4 ? 7 : 9, y + 2, g[0]); }
    p.rect(2, -23, 12, 4, g[2]); p.hl(2, -23, 12, g[3]); p.rect(5, -22, 6, 2, P.ink); return;
  }
  if (k === 'ventshaft') { // a stone collar round a dark shaft, with a grating
    p.shadow(8, 14, 6, 1.6, 8); block(p, 1, 1, 14, 13, g); p.rect(3, 3, 10, 9, P.ink); for (let x = 4; x < 13; x += 3) p.vl(x, 3, 9, P.slate1); p.hl(3, 7, 10, P.slate1);
    p.px(6, 1, P.mist); p.px(10, 0, P.mist); return;
  }
  if (k === 'bellowsfan') { // a big leather bellows on a frame with a crank wheel
    p.shadow(8, 14, 7, 1.4, 8); p.vl(2, -2, 15, w[0]); p.vl(13, -2, 15, w[0]); p.hl(2, 12, 12, w[1]);
    p.rect(3, 0, 8, 9, P.umber2); p.hl(3, 2, 8, P.umber1); p.hl(3, 5, 8, P.umber1); p.line(11, 4, 14, 4, P.slate2);
    p.ellipse(8, -5, 4, 4, P.slate1); p.ellipse(8, -5, 2, 2, w[2]); p.px(8, -5, P.slate3); p.line(8, -5, 11, -8, w[1]); return;
  }
  if (k === 'damplamp') { // a miner's lamp: an iron foot and hood, a ring to carry it, a caged glass with a small sealed flame
    const i = KIN.iron, b = KIN.brass; p.shadow(8, 14, 6, 1.4);
    p.ring(8, -10, 3, i[3]); p.rect(4, -7, 8, 4, i[2]); p.hl(4, -7, 8, i[3]); p.rect(2, -3, 12, 2, i[1]); p.hl(2, -3, 12, i[2]);
    p.rect(3, -1, 10, 10, KIN.blue[1]); p.vl(4, -1, 10, KIN.blue[3]); p.rect(6, 1, 4, 7, KIN.ember[2]); p.rect(7, 0, 2, 7, P.gold); p.rect(7, 4, 2, 3, P.bone); for (const x of [2, 13]) p.vl(x, -1, 10, i[2]);
    p.rect(2, 9, 12, 5, b[1]); p.hl(2, 9, 12, b[3]); p.hl(2, 10, 12, b[2]); p.hl(2, 13, 12, b[0]); return;
  }
  if (k === 'lightningrod') { // a thin iron mast on a stone foot, a point and a ground wire
    p.shadow(8, 14, 4, 1.2, 8); block(p, 5, 9, 6, 5, g); p.vl(8, -22, 31, P.slate2); p.vl(7, -22, 31, P.slate3);
    p.px(7, -23, P.mist); p.px(8, -24, P.bone); p.hl(6, -14, 4, P.slate1); p.line(9, 12, 14, 14, P.orange); return;
  }
  if (k === 'heat_vent') { // v0.9.8: a squat iron grate box against the wall, glowing slats and a wavering heat haze over it
    p.shadow(8, 14, 6, 1.4, 8);
    p.rect(1, 1, 14, 13, P.ink); p.rect(2, 2, 12, 11, P.slate1); p.hl(2, 2, 12, P.slate3); p.vl(2, 2, 11, P.slate2);
    p.rect(3, 4, 10, 7, P.night);
    for (let y = 5; y < 11; y += 2) { p.hl(4, y, 8, P.ember1); p.px(6, y, P.orange); p.px(10, y, P.gold); }
    p.rect(1, 12, 14, 2, P.slate0); p.px(3, 13, P.slate2); p.px(12, 13, P.slate2);
    for (const x of [4, 8, 12]) { p.px(x, -1, P.peach); p.px(x - 1, -3, P.peach); p.px(x, -5, P.mist); }
    return;
  }
  board(p, 2, 4, 12, 9, w);
};

/** Where the live flame of a lit structure sits (footprint-local WORLD units, base centre), and its world radius. */
export const FLAME_AT = {
  'struct.sconce': (o) => [16, -18, 4],
  'struct.hearth': (o) => [o.W / 2, o.H / 2 + 2, 13],
  'struct.campfire': (o) => [16, 20, 8],
  'struct.brazier': (o) => [16, 8, 7],
  'struct.bloomery': (o) => [32, -24, 4],
  'struct.forge': (o) => [18, 16, 4],
};

/** Stack bucket 0-3 from a count and the item's stack limit. */
export function bucketOf(n, stack = 75) {
  if (stack <= 1 || n <= 1) return 0;
  const f = n / stack;
  return f < 0.25 ? 1 : f < 0.75 ? 2 : 3;
}
