// Trees and plants with seasons and sway (owner D; EMBERCROWN-WORLD.md 7.2 item 9, 7.1, W7.1). A part-based
// painter: a trunk with a root flare and branch stubs, a canopy made of seeded round clumps in three clean
// tones lit from the top left, with a dark gap under each clump, conifer tiers, bare branches with lying snow.
// Every species has 4 season looks and 2 baked sway frames (sub-pixel: the upper canopy, the tier tips or the
// branch tips move 1 art px). Also the stump, the fallen log and grass tufts with flowers by region biome.
// Render only, palette colours only, nothing per frame: every look is baked once into the sprites.js cache
// (pixel.js bake). Nothing runs at import (keys.js imports TREE_ARTS in Node).
//
//   TREE_SPECIES                 the 8 painted species of 7.2 item 9 (succulent and cavefungus included)
//   TREE_LOOKS                   TREE_SPECIES plus 'alder' (a W6.1 data tree)
//   TREE_SEASONS                 'blossom' | 'full' | 'ember' | 'bare' (index = time.js seasonOf: Thaw, Highsun,
//                                Ashfall, Deepcold)
//   speciesOf(plantId)           a plant row id ('oak', 'bellcap', 'greyshank', ...) -> its look (unknown: 'oak')
//   treeArt(look, v, stage, season, sway)   cached sprite { c, w, h, ax, ay } (world units): v 0-2 shape,
//                                stage 0 sapling, 1 young, 2 grown; season 0-3; sway 0 | 1. The trunk base sits
//                                at the anchor, like beings.js treeSprite.
//   stumpArt(look, season), logArt(look, v, season), tuftArt(biome, v, season)
//   TUFT_BIOMES                  the region biome ids with their own tufts (others: greenvale)
//   TREE_ARTS                    [key, label] rows that keys.js registers (kind 'tree')
//   treeVariantCount()           how many sprites the full set bakes (the 40 MB budget check)
//   treeArtSamples(doc)          contact-sheet figures { figures, keys }

import { PAL, RAMP, KIN } from './palette.js';
import { bake, skey, peek } from './pixel.js';

const P = PAL;
export const TREE_SPECIES = Object.freeze(['birch', 'willow', 'cedar', 'pine', 'oak', 'yew', 'succulent', 'cavefungus']);
export const TREE_LOOKS = Object.freeze([...TREE_SPECIES, 'alder']);
export const TREE_SEASONS = Object.freeze(['blossom', 'full', 'ember', 'bare']);
const ALIAS = Object.freeze({ bellcap: 'cavefungus', greyshank: 'cavefungus', fungus: 'cavefungus', cactus: 'succulent' });
export function speciesOf(id) { return TREE_LOOKS.includes(id) ? id : ALIAS[id] || 'oak'; }

// ---- the colour buffer -----------------------------------------------------------------------------------
const TW = 32, TH = 40, AX = 16, BASE = 36; // the trunk base row; the anchor row is BASE + 1
/** A small colour buffer (palette strings) the painters write; flushed into the bake at the end. */
class Buf {
  constructor(w, h) { this.w = w; this.h = h; this.b = new Array(w * h).fill(null); }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.in(x, y) ? this.b[y * this.w + x] : null; }
  put(x, y, c) { x |= 0; y |= 0; if (this.in(x, y)) this.b[y * this.w + x] = c; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c); }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 128; n++) {
      this.put(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  flush(p) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = this.b[y * this.w + x]; if (c) p.px(x, y, c); } }
}
/** A deterministic integer hash of a few small integers (render only; never the sim's rng). */
function hh(a, b = 0, c = 0) { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; s ^= s >>> 13; return (s >>> 0) / 4294967296; }; }

// ---- species -----------------------------------------------------------------------------------------
// th trunk height, tw trunk width, bark ramp (dark .. light), form, leaf ramps by season (dark .. light), bloom
// colours (Thaw), crown spread (rx, ry) and blob radius.
const DARK = RAMP.darkwood, WOOD = RAMP.wood;
const BIRCH_BARK = [P.slate2, P.mist, P.bone, P.bone];
const CEDAR_BARK = [P.umber1, P.umber2, P.umber3, P.tan];
const SUCC_BARK = [P.stone0, P.stone1, P.tan, P.sand];
const DECID = { blossom: KIN.leafSpring, full: KIN.leaf };
const INK = { ink: '#1a1d2b' };   // one soft dark line round every tree
const SPEC = {
  oak: { th: 9, tw: 4, bark: DARK, form: 'crown', rx: 10, ry: 7, br: 6.5, n: 6, bloom: [P.sand, P.moss3], ember: KIN.leafAutumn },
  birch: { th: 15, tw: 2, bark: BIRCH_BARK, form: 'crown', rx: 6, ry: 8, br: 4.8, n: 5, bloom: [P.sand, P.bone], ember: KIN.leafGold, marks: true },
  alder: { th: 10, tw: 3, bark: [P.umber0, P.umber0, P.umber1, P.umber2], form: 'crown', rx: 5, ry: 9, br: 5, n: 5, bloom: [P.umber2, P.umber3], ember: KIN.leafAutumn },
  willow: { th: 9, tw: 3, bark: DARK, form: 'willow', rx: 9, ry: 5, br: 6, n: 5, bloom: [P.gold, P.sand], ember: KIN.leafGold, lean: 1 },
  yew: { th: 5, tw: 4, bark: DARK, form: 'crown', rx: 9, ry: 8, br: 7, n: 6, ever: true, leaf: KIN.yew, tip: '#6f9a58', berry: P.danger },
  pine: { th: 7, tw: 3, bark: DARK, form: 'cone', tiers: 4, ever: true, leaf: KIN.conifer, tip: '#86b060', cone: P.umber2 },
  cedar: { th: 9, tw: 3, bark: CEDAR_BARK, form: 'slab', tiers: 4, ever: true, leaf: KIN.conifer, tip: '#7fae8a', cone: P.umber3 },
  succulent: { th: 10, tw: 4, bark: SUCC_BARK, form: 'rosette', ever: true, leaf: KIN.leaf, bloom: [P.rose, P.peach], tip: P.ember1 },
  cavefungus: { th: 13, tw: 3, bark: [P.slate2, P.mist, P.bone, P.bone], form: 'cap', ever: true },
};
const LEAF_OF = (sp, se) => (sp.ever ? sp.leaf : se === 0 ? DECID.blossom : se === 2 ? sp.ember : DECID.full);

// ---- parts ---------------------------------------------------------------------------------------------
/** Weathered bark of the leafless trees: lighter than the summer's, so a winter wood is not a black lattice. */
const BARE = ['#553e3a', '#75574b', '#97755f'];
/** The trunk: root flare, bark lit from the left, branch stubs. Returns { top, cx } (the crown seat). */
function trunk(B, sp, s, st, R, sway, bare) {
  const th = Math.max(3, Math.round(sp.th * s) + 2), tw = st === 0 ? 2 : sp.tw, r = bare && !sp.marks ? [BARE[0], BARE[0], BARE[1], BARE[2]] : sp.bark, top = BASE - th + 1;
  const x0 = AX - (tw >> 1);
  for (let y = top; y <= BASE; y++) {
    const lean = sp.lean && y < top + (th >> 1) ? sp.lean : 0;
    for (let i = 0; i < tw; i++) B.put(x0 + i + lean, y, i === 0 ? r[2] : i === tw - 1 && tw > 2 ? r[0] : r[1]);
  }
  if (sp.marks) for (let y = top + 1; y < BASE; y += 3) B.put(x0 + ((y >> 1) & 1), y, P.ink);
  if (st > 0) { // root flare
    const f = st === 2 ? 2 : 1;
    for (let k = 1; k <= f; k++) { B.put(x0 - k, BASE - (f - k), r[k === f ? 1 : 2]); B.put(x0 + tw - 1 + k, BASE - (f - k), r[0]); }
    if (st === 2) { B.put(x0 - 1, BASE - 1, r[1]); B.put(x0 + tw, BASE - 1, r[0]); }
  }
  if (st === 2 && sp.form !== 'cap' && sp.form !== 'rosette') { // branch stubs
    const y1 = top + Math.round(th * 0.35) + Math.floor(R() * 2), y2 = top + Math.round(th * 0.6);
    B.put(x0 - 1, y1, r[1]); B.put(x0 - 2, y1 - 1, r[1]);
    B.put(x0 + tw, y2, r[0]); B.put(x0 + tw + 1, y2 - 1, r[0]);
  }
  return { top, cx: AX + (sp.lean || 0), th };
}
/** Canopy of seeded blobs [cx, cy, rx, ry]: each a round clump in three clean tones, lit from the top left, with a dark
 *  gap under it where it hangs over the clump behind. Returns the canopy mask. */
function crown(B, blobs, r) {
  const m = new Uint8Array(B.w * B.h);
  for (const [cx, cy, rx, ry] of blobs) {
    const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 2), x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 2);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {   // the gap: the clump's own shape a step down and right, on leaf only
      const dx = (x - 0.3 - cx) / rx, dy = (y - 0.7 - cy) / ry;
      if (dx * dx + dy * dy <= 1.02 && B.in(x, y) && m[y * B.w + x]) B.put(x, y, r[0]);
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = dx * dx + dy * dy;
      if (d > 1 || !B.in(x, y)) continue;
      const hx = dx + 0.34, hy = dy + 0.42, hl2 = hx * hx + hy * hy, sx = dx + 0.3, sy = dy + 0.36;
      m[y * B.w + x] = 1;
      B.put(x, y, hl2 < 0.2 ? r[3] : sx * sx + sy * sy < 0.95 ? r[2] : r[1]);
    }
  }
  return m;
}
/** Seeded crown blobs around (cx, cy) with spread rx, ry; the upper ones move with the sway. */
function blobsOf(sp, cx, cy, s, R, sway) {
  const out = [], br = Math.max(2, sp.br * s), n = sp.n;
  out.push([cx, cy + sp.ry * s * 0.25, br * 1.15, br * 0.95]);
  for (let k = 1; k < n; k++) {
    const a = (k / (n - 1)) * Math.PI * 1.6 + Math.PI * 0.7 + (R() - 0.5) * 0.6;
    const bx = cx + Math.cos(a) * sp.rx * s * (0.55 + R() * 0.3), by = cy + Math.sin(a) * sp.ry * s * (0.6 + R() * 0.3) - sp.ry * s * 0.15;
    const r = br * (0.7 + R() * 0.35);
    out.push([bx, by, r, r * 0.92]);
  }
  out.push([cx + (sway ? 1 : 0), cy - sp.ry * s * 0.7, br * 0.85, br * 0.8]); // the crown top
  return out;
}
/** Bare boughs (Deepcold): a few stout ones fanned from the trunk top, each forked once, with a line of snow along them;
 *  the tips move with the sway. */
function branches(B, sp, t, s, R, sway) {
  const pale = sp.marks, r = pale ? [P.slate2, P.slate3, P.mist] : BARE, len = Math.max(3, (sp.ry + 3) * s), tw = sp.tw > 2 && s > 0.6 ? 2 : 1;
  const bough = (x0, y0, x1, y1, w, snowy) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n);
      if (snowy && k > 1) B.put(x, y - 1, KIN.snow[2]);
      B.put(x, y, r[w > 1 ? 2 : 1]); if (w > 1) B.put(x + 1, y, r[1]);
    }
  };
  const fan = [[-1.15, 0.8], [1.1, 0.78], [-0.5, 1], [0.46, 1.04]];
  for (const [a0, l] of fan) {
    const a = a0 + (R() - 0.5) * 0.2, mx = t.cx + Math.sin(a) * len * 0.62 * l, my = t.top + 1 - Math.cos(a) * len * 0.62 * l;
    for (const da of [-0.42, 0.5]) { const tl = len * (0.44 + R() * 0.14) * l, tx = mx + Math.sin(a + da) * tl + (sway ? 1 : 0), ty = my - Math.cos(a + da) * tl; if (Math.abs(a0) > 0.7 ? s > 0.6 || da < 0 : da * a0 > 0) bough(mx, my, tx, ty, 1, false); }
    bough(t.cx - (tw > 1 ? 1 : 0), t.top + 1, mx, my, tw, Math.abs(a) > 0.7);
  }
}
/** Snow lying on the tops of an evergreen: every top edge white, with a soft shade under it. */
function snow(B, seed) {
  const add = [];
  for (let y = 1; y < BASE - 1; y++) for (let x = 0; x < B.w; x++) {
    if (!B.get(x, y) || B.get(x, y - 1)) continue;
    add.push([x, y, KIN.snow[2]]); if (B.get(x, y + 1) && hh(x >> 1, y >> 1, seed) % 3) add.push([x, y + 1, KIN.snow[0]]);
  }
  for (const [x, y, c] of add) B.put(x, y, c);
}
/** Blossom or tip dots over a canopy mask (hashed, on lit pixels). */
function dots(B, m, cols, every, seed) {
  // small clusters, one at most in a 4 x 4 cell, so blossom reads as blossom and not as noise
  for (let cy = 0; cy < B.h; cy += 4) for (let cx = 0; cx < B.w; cx += 4) {
    const h = hh(cx, cy, seed);
    if (h % every > 2) continue;
    const x = cx + ((h >>> 8) & 1), y = cy + ((h >>> 10) & 1), c = cols[(h >>> 12) & 1] || cols[0];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) if (B.in(x + dx, y + dy) && m[(y + dy) * B.w + x + dx]) B.put(x + dx, y + dy, c);
  }
}
/** Conifer tiers (pine: triangles; cedar: flat slabs); the upper half moves with the sway. */
function tiers(B, sp, t, s, st, se, sway, seed) {
  const r = sp.leaf, n = st === 2 ? sp.tiers : st === 1 ? 3 : 2, m = new Uint8Array(B.w * B.h);
  const put = (x, y, c) => { B.put(x, y, c); if (B.in(x, y)) m[y * B.w + x] = 1; };
  if (sp.form === 'cone') {
    for (let k = 0; k < n; k++) {
      const w = Math.round((11 - k * 2.2) * s + 2), hgt = Math.round(6 * s + 2), yb = t.top + 1 - k * Math.round(5 * s + 1), dx = sway && k >= n / 2 ? 1 : 0;
      if (k) for (let x = AX - w; x < AX + w; x++) if (B.in(x + dx, yb) && m[yb * B.w + x + dx]) { put(x + dx, yb, r[0]); if (Math.abs(x - AX) < w - 2) put(x + dx, yb + 1, r[1]); }   // the shade it throws on the tier below
      for (let j = 0; j < hgt; j++) {
        const hw = Math.max(1, Math.round((w * (j + 1)) / hgt)), y = yb - hgt + j;
        for (let x = AX - hw; x < AX + hw; x++) {
          if (j === hgt - 1 && ((x + k) % 3 + 3) % 3 === 0 && hw > 2) continue;                       // a ragged hem of boughs
          const u = (x + 0.5 - AX) / hw, q = j / hgt;
          put(x + dx, y, u > 0.3 + q * 0.25 ? r[1] : u < -0.3 && q > 0.25 && q < 0.8 ? r[3] : r[2]);
        }
      }
    }
    put(AX + (sway ? 1 : 0), t.top + 1 - n * Math.round(5 * s + 1) - Math.round(6 * s + 2) + 1, r[3]);
  } else {
    for (let k = 0; k < n + 1; k++) {
      const y = t.top + 1 - k * Math.round(4 * s + 1), w = Math.max(2, Math.round((12 - k * 2.6) * s) + 2), dx = sway && k >= n / 2 ? 1 : 0;
      for (let x = AX - w; x < AX + w; x++) { const u = (x - AX) / w; put(x + dx, y - 2, u < 0.1 ? r[3] : r[2]); put(x + dx, y - 1, u < 0.45 ? r[2] : r[1]); }
      for (let x = AX - w + 1; x < AX + w - 1; x++) put(x + dx, y, x - AX < 0 ? r[1] : r[0]);
      put(AX - w - 1 + dx, y - 1, r[2]); put(AX + w + dx, y - 1, r[1]);
    }
  }
  if (se === 0) dots(B, m, [sp.tip], 9, seed);
  if (se === 2) dots(B, m, [sp.cone, P.umber3], 13, seed);
  return m;
}
/** The succulent: a fleshy forked trunk, each arm topped by a spiky rosette. */
function rosettes(B, sp, t, s, st, se, R, sway) {
  const r = sp.bark, arms = st === 0 ? 1 : st === 1 ? 2 : 3, tips = [];
  for (let k = 0; k < arms; k++) {
    const dx = arms === 1 ? 0 : Math.round((k - (arms - 1) / 2) * 7 * s + (R() - 0.5) * 2), up = Math.round((4 + R() * 3) * s) + (k === 1 ? 2 : 0);
    const x1 = t.cx + dx, y1 = t.top - up;
    B.line(t.cx, t.top + 1, x1, y1, r[1]); B.line(t.cx - 1, t.top + 1, x1 - 1, y1, r[2]);
    tips.push([x1 + (sway && k !== 0 ? 1 : 0), y1]);
  }
  const L = sp.leaf, rad = Math.max(2, Math.round(4 * s));
  for (const [x, y] of tips) {
    for (let a = 0; a < 9; a++) {
      const ang = Math.PI + (a / 8) * Math.PI, len = rad + (a & 1);
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len * 0.8;
      B.line(x, y, ex, ey, a < 3 ? L[3] : a < 6 ? L[2] : L[1]);
      if (se === 2 && a & 1) B.put(ex, ey, sp.tip);
      if (se === 0 && a === 4) { B.put(ex, ey - 1, sp.bloom[0]); B.put(ex, ey - 2, sp.bloom[1]); B.put(ex + 1, ey - 1, sp.bloom[0]); }
    }
    B.put(x, y, L[0]); B.put(x - 1, y + 1, L[0]); B.put(x + 1, y + 1, L[0]);
  }
}
/** The giant cave fungus: a pale stalk under a domed cap with gills; its looks follow the cavern year. */
function cap(B, sp, t, s, st, se, v, sway) {
  const w = Math.round(9 * s) + 2, h = Math.round(6 * s) + 2;
  const C = [[P.plum0, P.plum1, P.violet, P.teal], [P.plum0, P.plum1, P.rose, P.violet], [P.ember0, P.plum1, P.orange, P.gold], [P.slate0, P.slate1, P.slate2, P.mist]][se];
  for (let j = 0; j < h; j++) {
    const hw = Math.max(2, Math.round(w * Math.sqrt(1 - ((h - 1 - j) / h) ** 2)));
    for (let x = AX - hw; x < AX + hw; x++) {
      const y = t.top - h + 1 + j, lft = x < AX - hw / 3;
      B.put(x, y, j === 0 ? C[2] : lft && j < h * 0.6 ? C[2] : x > AX + hw * 0.55 ? C[0] : C[1]);
    }
  }
  for (let x = AX - w + 1; x < AX + w - 1; x += 2) B.put(x, t.top + 1, P.slate1); // gills
  const hx = AX - Math.round(w / 2) + (sway ? 1 : 0); // the lit glint: a sub-pixel shift on the sway frame
  B.put(hx, t.top - h + 2, C[3]); B.put(hx + 1, t.top - h + 2, C[3]);
  for (const [dx, dy] of [[-3, 3], [2, 2], [4, 4], [-1, 5]]) if (dy < h) B.put(AX + Math.round(dx * s) + (v & 1), t.top - h + dy, C[3]);
  if (se === 0) for (const [dx, dy] of [[-5, -3], [3, -5], [6, -2]]) B.put(AX + dx + (sway ? 1 : 0), t.top - h + dy, P.teal); // spores
  if (se === 3) for (let x = AX - w + 2; x < AX + w - 2; x += 3) B.put(x, t.top + 2, P.mist); // rime drips
}

// ---- trees ---------------------------------------------------------------------------------------------
const TREE_N = TREE_LOOKS.length;
/** A tree look (cached): look, shape v 0-2, stage 0-2, season 0-3, sway frame 0-1. */
export function treeArt(look = 'oak', v = 0, stage = 2, season = 1, sway = 0) {
  const li = TREE_LOOKS.indexOf(speciesOf(look)), vv = ((v | 0) % 3 + 3) % 3, st = Math.max(0, Math.min(2, stage | 0)), se = (season | 0) & 3, sw = sway ? 1 : 0;
  const key = skey('tree8', ((((li * 3 + vv) * 3 + st) * 4 + se) << 1) | sw), hit = peek(key);
  if (hit) return hit;
  return bake(key, TW, TH, AX, BASE + 1, (p) => { const B = paintTree(TREE_LOOKS[li], vv, st, se, sw); B.flush(p); }, INK);
}
/** The tree painted into a colour buffer (exported for the headless checks through treeBuffer). */
function paintTree(look, v, st, se, sw) {
  const sp = SPEC[look], s = [0.45, 0.72, 1][st], seed = hh(TREE_LOOKS.indexOf(look) + 1, v + 1, st + 1);
  const R = rng(seed), B = new Buf(TW, TH), t = trunk(B, sp, s, st, R, sw, se === 3 && !sp.ever);
  switch (sp.form) {
    case 'crown': case 'willow': {
      if (se === 3 && !sp.ever) { branches(B, sp, t, s, R, sw); if (sp.form === 'willow') willowStrands(B, sp, t, s, st, se, v, sw); break; }
      const cy = t.top - Math.round(sp.ry * s * 0.6);
      const m = crown(B, blobsOf(sp, t.cx, cy, s, R, sw), LEAF_OF(sp, se));
      if (sp.form === 'willow') willowStrands(B, sp, t, s, st, se, v, sw);
      if (se === 0) dots(B, m, sp.ever ? [sp.tip] : sp.bloom, 7, seed);
      if (sp.berry && se === 2) dots(B, m, [sp.berry], 11, seed);
      if (sp.ever && se === 3) snow(B, seed);
      break;
    }
    case 'cone': case 'slab': tiers(B, sp, t, s, st, se, sw, seed); if (se === 3) snow(B, seed); break;
    case 'rosette': rosettes(B, sp, t, s, st, se, R, sw); if (se === 3) snow(B, seed); break;
    case 'cap': cap(B, sp, t, s, st, se, v, sw); break;
  }
  return B;
}
/** Willow strands: long drooping withies, leafy in the green seasons, bare and thin in Deepcold. */
function willowStrands(B, sp, t, s, st, se, v, sw) {
  const n = st === 2 ? 9 : st === 1 ? 6 : 3, w = Math.round(sp.rx * s), L = LEAF_OF(sp, se);
  for (let k = 0; k < n; k++) {
    const x = AX - w + Math.round((k * 2 * w) / Math.max(1, n - 1)), y0 = t.top - Math.round(3 * s), len = Math.round((8 + ((k + v) % 3) * 2) * s);
    for (let j = 0; j < len; j++) {
      const dx = sw && j >= len - 3 ? 1 : 0;
      B.put(x + dx, y0 + j, se === 3 ? sp.bark[1] : j === len - 1 ? L[3] : k & 1 ? L[2] : L[3]);
    }
  }
}
/** The painted buffer of a look (no canvas: the headless checks count its pixels and colours). */
export function treeBuffer(look, v = 0, stage = 2, season = 1, sway = 0) { return paintTree(speciesOf(look), ((v | 0) % 3 + 3) % 3, Math.max(0, Math.min(2, stage | 0)), (season | 0) & 3, sway ? 1 : 0).b; }

// ---- stump, log, tufts ---------------------------------------------------------------------------------
const RINGS = [P.tan, P.umber3, P.sand];
/** A felled tree's stump (cached): bark sides, rings on the cut, snow on it in Deepcold. */
export function stumpArt(look = 'oak', season = 1) {
  const li = TREE_LOOKS.indexOf(speciesOf(look)), se = (season | 0) & 3, key = skey('stump7', li * 4 + se), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 12, 8, 10, (p) => {
    const r = SPEC[TREE_LOOKS[li]].bark, B = new Buf(16, 12);
    B.rect(5, 5, 6, 5, r[1]); for (let y = 5; y < 10; y++) { B.put(5, y, r[2]); B.put(10, y, r[0]); }
    B.put(4, 9, r[2]); B.put(3, 9, r[1]); B.put(11, 9, r[0]); B.put(12, 9, r[0]); // roots
    B.rect(5, 4, 6, 2, RINGS[0]); B.put(7, 4, RINGS[1]); B.put(8, 5, RINGS[1]); B.put(6, 4, RINGS[2]);
    if (se === 3) { B.rect(5, 3, 6, 1, P.bone); B.put(6, 4, P.frost); B.put(9, 4, P.frost); }
    if (se === 0 || se === 1) { B.put(10, 6, P.moss2); B.put(10, 7, P.moss1); } // moss on the shaded side
    B.flush(p);
  });
}
/** A fallen log (cached): a bark cylinder lit from above with the cut end showing rings. */
export function logArt(look = 'oak', v = 0, season = 1) {
  const li = TREE_LOOKS.indexOf(speciesOf(look)), vv = (v | 0) % 3, se = (season | 0) & 3, key = skey('log7', (li * 3 + vv) * 4 + se), hit = peek(key);
  if (hit) return hit;
  return bake(key, 24, 10, 12, 8, (p) => {
    const r = SPEC[TREE_LOOKS[li]].bark, B = new Buf(24, 10), x0 = 3, x1 = 19 - vv;
    for (let x = x0; x < x1; x++) { B.put(x, 3, r[2]); B.put(x, 4, r[1]); B.put(x, 5, r[1]); B.put(x, 6, r[0]); }
    for (let x = x0 + 2; x < x1 - 1; x += 4) B.put(x + (vv & 1), 5, r[0]); // bark seams
    B.rect(x1, 3, 2, 4, RINGS[0]); B.put(x1, 4, RINGS[1]); B.put(x1 + 1, 5, RINGS[2]);
    B.put(x0 + 3 + vv, 2, r[1]); B.put(x0 + 3 + vv, 1, r[1]); // a broken branch
    if (se === 3) for (let x = x0; x < x1 + 2; x++) if (hh(x, vv, 3) % 4) B.put(x, 2, P.bone);
    else if (se !== 2) { B.put(x0 + 6, 3, P.moss2); B.put(x0 + 7, 3, P.moss3); B.put(x0 + 8, 4, P.moss1); }
    else { B.put(x0 + 5, 3, P.orange); B.put(x0 + 9, 2, P.gold); } // fallen ember leaves
    B.flush(p);
  });
}
/** Region biome tufts: blade ramp (dark .. light) and flower colours. */
const TUFT = Object.freeze({
  greenvale: { g: [KIN.grass[0], KIN.grass[2], KIN.grass[3]], f: [P.bone, P.gold] },
  elderwood: { g: [P.moss0, P.moss1, P.moss2], f: [P.violet, P.bone] },
  ruins: { g: [P.moss1, P.stone1, P.moss2], f: [P.rose, P.bone] },
  ashlands: { g: [P.umber1, P.stone0, P.umber3], f: [P.orange, P.ember1] },
  fen: { g: [P.moss1, P.umber2, P.moss2], f: [P.umber1, P.sand], tall: true },
  moor: { g: [P.moss1, P.plum1, P.rose], f: [P.rose, P.peach] },
  taiga: { g: [P.moss0, P.leaf, P.moss2], f: [P.bone, P.bone] },
  tundra: { g: [P.slate2, P.moss1, P.frost], f: [P.bone, P.danger] },
  saltflat: { g: [P.tan, P.sand, P.moss3], f: [P.bone, P.bone] },
  redscar: { g: [P.ember0, P.umber2, P.tan], f: [P.gold, P.gold] },
  shore: { g: [P.moss2, P.sand, P.moss3], f: [P.rose, P.bone], tall: true },
  highcrag: { g: [P.moss1, P.moss2, P.moss3], f: [P.shallow, P.bone] },
});
export const TUFT_BIOMES = Object.freeze(Object.keys(TUFT));
/** A grass tuft with flowers (cached) by region biome; flowers in Thaw and Highsun, gold in Ashfall, snow in Deepcold. */
export function tuftArt(biome = 'greenvale', v = 0, season = 1) {
  const bi = Math.max(0, TUFT_BIOMES.indexOf(biome)), vv = (v | 0) % 3, se = (season | 0) & 3, key = skey('tuft7', (bi * 3 + vv) * 4 + se), hit = peek(key);
  if (hit) return hit;
  return bake(key, 12, 11, 6, 9, (p) => {
    const T = TUFT[TUFT_BIOMES[bi]], B = new Buf(12, 11), n = 5 + vv, tall = T.tall ? 2 : 0;
    const g = se === 2 ? [P.umber2, P.tan, P.gold] : se === 3 ? [P.umber1, P.slate2, P.stone1] : T.g;
    for (let k = 0; k < n; k++) {
      const x = 2 + Math.round((k * 7) / (n - 1)), h = 3 + ((k * 5 + vv * 3) % 4) + tall, lean = k < n / 2 ? -1 : 1;
      B.line(x, 9, x + (h > 4 ? lean : 0), 9 - h, g[k % 3]);
      if (se === 3 && hh(k, vv, bi) % 2) B.put(x + (h > 4 ? lean : 0), 8 - h, P.bone);
    }
    if (se < 2) for (let k = 0; k < 2 + (vv & 1); k++) { const x = 3 + ((k * 4 + vv) % 7), y = 3 + ((k * 3 + vv) % 3) - tall; B.put(x, y, T.f[k & 1]); if (se === 0) B.put(x + 1, y, T.f[(k + 1) & 1]); }
    B.flush(p);
  });
}

// ---- registry and checks ---------------------------------------------------------------------------------
const LABEL = { birch: 'Birch', willow: 'Willow', cedar: 'Cedar', pine: 'Pine', oak: 'Oak', yew: 'Yew', succulent: 'Succulent tree', cavefungus: 'Giant cave fungus', alder: 'Alder' };
/** The art keys keys.js registers (kind 'tree'; drawn by this module, not by a kit part). */
export const TREE_ARTS = Object.freeze([...TREE_LOOKS.map((l) => [`tree.${l}`, LABEL[l]]), ['tree.stump', 'Stump'], ['tree.log', 'Fallen log'], ['tree.tuft', 'Grass tuft and flowers']]);
/** Sprites the whole set bakes: trees (looks x 3 shapes x 3 stages x 4 seasons x 2 sway), stumps, logs, tufts. */
export function treeVariantCount() { return TREE_N * 3 * 3 * 4 * 2 + TREE_N * 4 + TREE_N * 3 * 4 + TUFT_BIOMES.length * 3 * 4; }
/** Bake every variant (the budget check); returns the count. */
export function bakeAllTrees() {
  let n = 0;
  for (const l of TREE_LOOKS) {
    for (let v = 0; v < 3; v++) for (let st = 0; st < 3; st++) for (let se = 0; se < 4; se++) for (let sw = 0; sw < 2; sw++) { treeArt(l, v, st, se, sw); n++; }
    for (let se = 0; se < 4; se++) { stumpArt(l, se); n++; for (let v = 0; v < 3; v++) { logArt(l, v, se); n++; } }
  }
  for (const b of TUFT_BIOMES) for (let v = 0; v < 3; v++) for (let se = 0; se < 4; se++) { tuftArt(b, v, se); n++; }
  return n;
}

/** Contact-sheet figures: each look in 4 seasons x 2 sway frames (grown) and its 3 stages; stumps, logs, tufts. */
export function treeArtSamples(doc = document) {
  const figures = [], keys = [], S = 3;
  const fig = (w, h, bg, paint, cap, key) => {
    const c = doc.createElement('canvas'); c.width = w * S; c.height = h * S;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.scale(S / 2, S / 2); paint(g); // sprites are in world units (2 per art px)
    c.style.width = `${w * 2}px`; c.style.imageRendering = 'pixelated';
    const f = doc.createElement('figure'); f.appendChild(c);
    const fc = doc.createElement('figcaption'); fc.innerHTML = cap; f.appendChild(fc);
    figures.push(f); if (key) keys.push(key);
  };
  const at = (g, sp, x, y) => g.drawImage(sp.c, x * 2 - sp.ax, y * 2 - sp.ay, sp.w, sp.h);
  for (const l of TREE_LOOKS) {
    const bg = l === 'cavefungus' ? P.night : RAMP.grass[1];
    fig(8 * 30 + 3 * 30 + 8, 44, bg, (g) => {
      for (let se = 0; se < 4; se++) for (let sw = 0; sw < 2; sw++) at(g, treeArt(l, 0, 2, se, sw), 16 + (se * 2 + sw) * 30, BASE + 4);
      for (let st = 0; st < 3; st++) at(g, treeArt(l, st, st, 1, 0), 8 + 8 * 30 + 16 + st * 30, BASE + 4);
    }, `<b>tree.${l}</b> ${LABEL[l]}: ${TREE_SEASONS.join(', ')} (rest, sway); stages 0-2`, `tree.${l}`);
  }
  fig(TREE_LOOKS.length * 18 + 4, 30, RAMP.grass[1], (g) => {
    TREE_LOOKS.forEach((l, i) => { at(g, stumpArt(l, i & 3), 10 + i * 18, 12); at(g, logArt(l, i % 3, i & 3), 10 + i * 18, 26); });
  }, '<b>tree.stump</b>, <b>tree.log</b> by look (seasons cycle)', 'tree.stump');
  keys.push('tree.log');
  fig(TUFT_BIOMES.length * 14 + 4, 4 * 12 + 4, RAMP.grass[0], (g) => {
    TUFT_BIOMES.forEach((b, i) => { for (let se = 0; se < 4; se++) at(g, tuftArt(b, i % 3, se), 8 + i * 14, 11 + se * 12); });
  }, `<b>tree.tuft</b> ${TUFT_BIOMES.join(', ')}; rows ${TREE_SEASONS.join(', ')}`, 'tree.tuft');
  return { figures, keys };
}
