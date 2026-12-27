// What grows (owner D; docs/ART-STYLE.md): trees, bushes and crops, native pixel sprites with the same outline, palette and
// top-left light as everything else. The animals are in animals.js, the foes in foes.js (their names are passed on here).
//
//   treeSprite(kind, v, stage)        TREE_KINDS: 'oak' | 'pine' | W6.1 'birch' | 'yew' | 'willow' | 'cedar' | 'alder' |
//                                     'bellcap' (others: oak); v 0-2 (shape variant); stage 0 sapling, 1 young, 2 grown
//   bushSprite(v, ripe)               a berry bush (berries when ripe)
//   cropSprite(kind, stage)           'hearthroot' (others: a generic leafy crop); stage 0-2
//   stageOf(growth)                   growth (0-255) -> stage 0-2
// Every record is the sprites.js shape in world units (pixel.js bake).

import { PAL, RAMP, dith } from './palette.js';
import { bake, skey, peek } from './pixel.js';
import { cavePlantSprite } from './caverns.js'; // v0.8 W4 gate: the Reach's plants
export { foeSprite, foeDrawn } from './foes.js';
export { animalSprite, animalDrawn } from './animals.js';

const P = PAL;
const CAVE2_PLANTS = new Set(['puffball', 'mirebloom']);

// ---- Plants -------------------------------------------------------------------------------------------
/** Growth (0-255) to a stage: 0 sown or sapling, 1 young, 2 grown, 3 ripe (255: ready to harvest).
 *  Trees have three looks (3 draws as 2). */
export const stageOf = (gr) => (gr < 90 ? 0 : gr < 190 ? 1 : gr < 255 ? 2 : 3);

/** Canopy clusters shaded from the top-left with a dither between the tones (r: dark .. light ramp). */
function clusters(p, list, r) {
  // list: [cx, cy, radius] discs; every pixel takes the light of the nearest-front disc
  let x0 = 99, y0 = 99, x1 = -99, y1 = -99;
  for (const [cx, cy, rr] of list) { x0 = Math.min(x0, cx - rr); y0 = Math.min(y0, cy - rr); x1 = Math.max(x1, cx + rr); y1 = Math.max(y1, cy + rr); }
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
    let best = -1, lit = 0;
    for (let k = 0; k < list.length; k++) {
      const [cx, cy, rr] = list[k], dx = (x + 0.5 - cx) / rr, dy = (y + 0.5 - cy) / rr, d = dx * dx + dy * dy;
      if (d > 1) continue;
      best = k; lit = -(dx * 0.62 + dy * 0.78) * 0.9 + (1 - d) * 0.35; // later discs sit in front
    }
    if (best < 0) continue;
    const t = (lit + 0.6) * 2.2; // ~0..3.5
    const lv = Math.max(0, Math.min(3, Math.floor(t))), f = t - Math.floor(t);
    const c = lv < 3 && f > 0.55 && dith(x, y, 8) ? r[lv + 1] : r[lv];
    p.px(x, y, c);
  }
}
const LEAF = [P.moss0, P.moss1, P.moss2, P.moss3];
const NEEDLE = [P.moss0, P.moss0, P.moss1, P.moss2];
/** A tree (cached). Grown oak: 28 x 32 px, the trunk base at the anchor (the tile centre, a little low). */
/** The tree looks, in cache-slot order (oak and pine keep their slots). */
export const TREE_KINDS = Object.freeze(['oak', 'pine', 'birch', 'yew', 'willow', 'cedar', 'alder', 'bellcap']);
const YEW = [P.night, P.moss0, P.leaf, P.moss1];
const ALDER = [P.moss0, P.moss1, P.leaf, P.moss2];
const BIRCH = [P.moss1, P.moss2, P.moss3, P.moss3];
export function treeSprite(kind = 'oak', v = 0, stage = 2) {
  const ki = Math.max(0, TREE_KINDS.indexOf(kind)), pine = ki === 1, vv = v % 3, st = Math.max(0, Math.min(2, stage | 0));
  const key = skey('tree', ki * 9 + vv * 3 + st), hit = peek(key);
  if (hit) return hit;
  if (ki >= 2) return bake(key, 28, 34, 14, 31, (p) => TREES2[TREE_KINDS[ki]](p, vv, st, [0.45, 0.72, 1][st]));
  return bake(key, 28, 34, 14, 31, (p) => {
    const s = [0.45, 0.72, 1][st];
    const tr = RAMP.darkwood;
    const th = Math.round(7 * s) + 2, tw = st ? 4 : 2, base = 31;
    p.rect(14 - (tw >> 1), base - th, tw, th, tr[1]); p.vl(14 - (tw >> 1), base - th, th, tr[2]); if (tw > 2) p.vl(14 + (tw >> 1) - 1, base - th, th, tr[0]);
    if (st === 2) { p.px(12, base - 1, tr[1]); p.px(17, base - 1, tr[1]); }
    const top = base - th;
    if (pine) {
      const tiers = st === 2 ? 4 : st === 1 ? 3 : 2;
      for (let k = 0; k < tiers; k++) {
        const w = Math.round((11 - k * 2.2) * s + 2), y = top - k * Math.round(5 * s + 1) + 1, hgt = Math.round(6 * s + 2);
        for (let j = 0; j < hgt; j++) {
          const hw = Math.max(1, Math.round((w * (j + 1)) / hgt));
          for (let x = 14 - hw; x < 14 + hw; x++) {
            const right = x >= 14 + (vv - 1), c = j === 0 ? NEEDLE[3] : right ? (dith(x, y + j - hgt, 6) ? NEEDLE[0] : NEEDLE[1]) : x < 14 - hw + 2 ? NEEDLE[3] : NEEDLE[2];
            p.px(x, y - hgt + j, c);
          }
        }
      }
      p.px(14, top - tiers * Math.round(5 * s + 1) - Math.round(6 * s + 2) + 2, NEEDLE[3]);
      return;
    }
    const R = (a) => a * s;
    const shapes = [
      [[14, top - R(5), R(8)], [8, top - R(8), R(6)], [20, top - R(8), R(6)], [11, top - R(13), R(6.5)], [17, top - R(14), R(6)]],
      [[14, top - R(6), R(8.5)], [9, top - R(10), R(6)], [19, top - R(10), R(7)], [14, top - R(15), R(6)]],
      [[13, top - R(5), R(7)], [19, top - R(6), R(6)], [10, top - R(11), R(6)], [17, top - R(12), R(7)], [13, top - R(16), R(4.5)]],
    ];
    clusters(p, shapes[vv].map(([x, y, r]) => [x, y, Math.max(2, r)]), LEAF);
  });
}
/** W6.1 tree looks (EMBERCROWN-WORLD.md 5 P2 row 10): (p, v, stage, scale); the trunk base at (14, 31). */
const TREES2 = {
  birch(p, vv, st, s) { // a slender white trunk with dark marks, a light airy crown
    const th = Math.round(12 * s) + 3, top = 31 - th;
    p.rect(13, top, 2, th, P.mist); p.vl(13, top, th, P.bone);
    for (let y = top + 2; y < 31; y += 3) p.px(13 + ((y >> 1) & 1), y, P.ink);
    const R = (a) => Math.max(2, a * s);
    clusters(p, [[14, top - R(3), R(5)], [10 - vv, top - R(6), R(4)], [18 + (vv & 1), top - R(7), R(4)], [14, top - R(10), R(4)]], BIRCH);
  },
  yew(p, vv, st, s) { // a short thick trunk under a dense, dark, rounded crown
    const tr = RAMP.darkwood, th = Math.round(5 * s) + 2, top = 31 - th;
    p.rect(12, top, 4, th, tr[1]); p.vl(12, top, th, tr[2]); p.vl(15, top, th, tr[0]);
    const R = (a) => Math.max(2, a * s);
    clusters(p, [[14, top - R(5), R(9)], [9 + vv, top - R(9), R(6)], [19 - vv, top - R(9), R(6)], [14, top - R(13), R(6)]], YEW);
    if (st === 2) for (const [x, y] of [[9, top - 6], [17, top - 4], [13, top - 11]]) p.px(x + vv, y, P.danger);   // red arils
  },
  willow(p, vv, st, s) { // a leaning trunk and long drooping strands to the ground
    const tr = RAMP.darkwood, th = Math.round(8 * s) + 2, top = 31 - th;
    p.rect(13, top, 3, th, tr[1]); p.vl(13, top, th, tr[2]);
    const R = (a) => Math.max(2, a * s);
    clusters(p, [[14, top - R(5), R(8)], [9, top - R(4), R(5)], [19, top - R(4), R(5)]], LEAF);
    const n = st === 2 ? 9 : st === 1 ? 6 : 3, w = Math.round(9 * s);
    for (let k = 0; k < n; k++) { const x = 14 - w + Math.round((k * 2 * w) / Math.max(1, n - 1)), y0 = top - Math.round(6 * s), len = Math.round((8 + ((k + vv) % 3) * 2) * s); p.vl(x, y0, len, k & 1 ? P.moss2 : P.moss3); }
  },
  cedar(p, vv, st, s) { // a tall reddish trunk with flat layered tiers of blue-green
    const th = Math.round(8 * s) + 3, top = 31 - th;
    p.rect(13, top, 3, th, P.umber2); p.vl(13, top, th, P.umber3); p.vl(15, top, th, P.umber1);
    const tiers = st + 2;
    for (let k = 0; k < tiers; k++) {
      const y = top - k * Math.round(5 * s + 1), w = Math.round((12 - k * 2.5) * s) + 2 + (k === 1 ? vv - 1 : 0);
      p.rect(14 - w, y - 2, w * 2, 3, P.leaf); p.hl(14 - w, y - 2, w * 2, P.moss2); p.hl(14 - w + 1, y, w * 2 - 2, P.moss0);
      p.px(14 - w - 1, y - 1, P.leaf); p.px(14 + w, y - 1, P.moss0);
    }
  },
  alder(p, vv, st, s) { // a dark-barked tree with a narrow, dark green oval crown
    const tr = RAMP.darkwood, th = Math.round(8 * s) + 2, top = 31 - th;
    p.rect(13, top, 3, th, tr[0]); p.vl(13, top, th, tr[1]);
    const R = (a) => Math.max(2, a * s);
    clusters(p, [[14, top - R(5), R(6)], [11 + vv, top - R(10), R(5)], [17 - (vv & 1), top - R(11), R(5)], [14, top - R(15), R(4)]], ALDER);
    if (st === 2) for (const [x, y] of [[10, top - 5], [18, top - 8]]) { p.px(x, y, P.umber1); p.px(x, y + 1, P.umber0); }   // catkins
  },
  bellcap(p, vv, st, s) { // a giant cavern fungus: a pale ribbed stalk under a wide bell of a cap
    const th = Math.round(12 * s) + 3, top = 31 - th, w = Math.round(9 * s) + 2;
    p.rect(13, top, 3, th, P.mist); p.vl(13, top, th, P.bone); p.vl(15, top, th, P.slate2); p.hl(12, 30, 5, P.slate3);
    for (let j = 0; j < Math.round(6 * s) + 2; j++) { const hw = Math.max(2, w - Math.round(((Math.round(6 * s) + 1 - j) * w) / (Math.round(6 * s) + 3))); p.hl(14 - hw, top - j, hw * 2, j === 0 ? P.slate1 : j & 1 ? P.plum1 : P.plum0); }
    p.hl(14 - w, top, w * 2, P.slate1); for (let x = 14 - w + 1; x < 14 + w; x += 2) p.px(x, top + 1, P.teal);
    p.px(11 + vv, top - 3, P.violet); p.px(16, top - 2, P.violet);
  },
};
/** A berry bush (cached): a low cluster with red berries when ripe. */
export function bushSprite(v = 0, ripe = true) {
  const key = skey('bush', (v % 3) * 2 + (ripe ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 14, 8, 12, (p) => {
    clusters(p, [[5, 8, 4], [11, 8, 4], [8, 5, 4.5]], LEAF);
    if (ripe) for (const [x, y] of [[3, 7], [7, 4], [10, 6], [11, 9], [5, 10], [8, 8]].slice(0, 4 + (v % 3))) { p.rect(x, y, 2, 2, P.danger); p.px(x, y, P.peach); p.px(x + 1, y + 1, P.ember1); }
  });
}
/**
 * A crop at its stage (cached), 16 x 16 px with its base on a soil mound: stage 0 sown (sprouts),
 * 1 young, 2 grown, 3 ripe (ready to harvest). Eight looks (doc 6.5): hearthroot (orange crowns at the
 * soil), grain (stalks that turn gold), greens (a leafy rosette), flax (thin stems, blue flowers),
 * herb (a bushy clump, white flowers), glowcap (teal caps that glow, on cave moss), berry (a bush
 * with red berries), apple (a young fruit tree with red apples); other ids: a generic leafy crop.
 */
export const CROP_KINDS = Object.freeze(['hearthroot', 'grain', 'greens', 'flax', 'herb', 'glowcap', 'berry', 'apple',
  // W6.1 (append only): the biome plants and the five new crops
  'thornbush', 'saltgrass', 'sedge', 'heather', 'reedmace', 'cloudberry', 'seakale', 'cinderweed', 'emberbloom', 'barley', 'turnip', 'woad', 'madder', 'hops',
  // ---- v0.8 FARM (append only): the five FARM crops (js/data/plants.js; looks in CROPS2 below) ----
  'sunbarley', 'frostkale', 'marsh_rice', 'stonebean', 'emberpepper',
  // ---- v0.8 CAV (append only): cavern plants drawn by cavePlantSprite ----
  'puffball', 'mirebloom']);
export function cropSprite(kind = 'hearthroot', stage = 2) {
  if (CAVE2_PLANTS.has(kind)) return cavePlantSprite(kind, stage);
  const st = Math.max(0, Math.min(3, stage | 0));
  const kn = CROP_KINDS.includes(kind) ? kind : 'generic';
  const key = skey(kind === 'hearthroot' ? 'crop' : `crop:${kn}`, st), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 20, 8, 17, (p) => {
    const Y = 4; // the art sits 4 px lower in the 20 px canvas (tall crops reach up)
    const leaf = (x, y, dx, hgt, c, tip) => { for (let k = 0; k < hgt; k++) p.px(x + Math.round((dx * k) / hgt), y - k, k === hgt - 1 && tip ? tip : c); };
    // the mound (cave moss for glowcaps)
    if (kn === 'glowcap') { p.rect(3, 12 + Y, 10, 2, P.moss0); p.hl(4, 11 + Y, 8, P.moss1); }
    else if (kn === 'emberbloom' || kn === 'cinderweed') { p.rect(3, 12 + Y, 10, 2, P.slate0); p.hl(4, 11 + Y, 8, P.slate1); p.px(6, 12 + Y, P.ember0); }
    else { p.rect(3, 12 + Y, 10, 2, P.umber1); p.hl(4, 11 + Y, 8, P.umber2); p.px(5, 11 + Y, P.umber3); p.px(10, 13 + Y, P.umber0); }
    const b = 11 + Y;
    if (st === 0) { // sprouts (glowcap: pinhead caps)
      if (kn === 'glowcap') { p.px(6, b - 1, P.bone); p.px(9, b - 1, P.teal); p.px(11, b - 1, P.bone); return; }
      leaf(7, b, -1, 3, P.moss3); leaf(9, b, 1, 3, P.moss2); p.px(6, b - 2, P.moss3); p.px(10, b - 2, P.moss3); return;
    }
    const h = st === 1 ? 5 : 8, ripe = st === 3;
    switch (kn) {
      case 'grain': {
        const c = ripe ? P.gold : st === 2 ? P.moss3 : P.moss2;
        for (const x of [4, 6, 8, 10, 12]) { p.vl(x, b - h - (x & 2 ? 1 : 0), h + (x & 2 ? 1 : 0), ripe ? P.tan : P.moss2); if (st >= 2) { p.rect(x - (x === 12 ? 1 : 0), b - h - 3 - (x & 2 ? 1 : 0), 2, 3, c); p.px(x, b - h - 4 - (x & 2 ? 1 : 0), ripe ? P.sand : P.moss3); } }
        return;
      }
      case 'greens': {
        const w = st === 1 ? 3 : st === 2 ? 5 : 6;
        p.ellipse(8, b - 2, w, Math.max(2, w - 2), P.moss2); p.ellipse(8, b - 3, w - 1, Math.max(1, w - 3), P.moss3); p.vl(8, b - 4, 3, P.moss1);
        if (ripe) { p.px(5, b - 4, P.bone); p.px(11, b - 3, P.moss1); p.ellipse(8, b - 4, 2, 1.5, P.moss3); }
        return;
      }
      case 'flax': {
        for (const x of [5, 7, 9, 11]) leaf(x, b, (x - 8) >> 1, h + 1, P.moss2);
        if (st >= 2) for (const [x, y] of [[4, b - h - 1], [7, b - h - 2], [10, b - h - 1], [12, b - h]]) { p.px(x, y, ripe ? P.water : P.shallow); if (ripe) { p.px(x + 1, y, P.shallow); p.px(x, y - 1, P.mist); } }
        return;
      }
      case 'herb': {
        p.ellipse(8, b - 2, st === 1 ? 3 : 5, st === 1 ? 2 : 4, P.moss1); p.dither(4, b - 6, 9, 5, P.moss2, 8); p.px(6, b - 4, P.moss3); p.px(10, b - 5, P.moss3);
        if (st >= 2) for (const [x, y] of [[5, b - 6], [9, b - 7], [12, b - 4]]) p.px(x, y, ripe ? P.bone : P.mist);
        return;
      }
      case 'glowcap': {
        const caps = st === 1 ? [[7, 3]] : st === 2 ? [[6, 4], [10, 3]] : [[5, 5], [9, 6], [12, 3]];
        for (const [x, hh] of caps) { p.vl(x, b - hh, hh, P.bone); p.rect(x - 2, b - hh - 2, 5, 2, ripe ? P.teal : P.shallow); p.hl(x - 1, b - hh - 3, 3, ripe ? P.mist : P.teal); p.px(x - 2, b - hh - 1, P.slate1); }
        return;
      }
      case 'berry': {
        const r = st === 1 ? 3 : st === 2 ? 4.5 : 5;
        p.ellipse(8, b - r, r + 1, r, P.moss1); p.ellipse(7, b - r - 1, r, r - 1, P.moss2); p.px(6, b - r - 2, P.moss3); p.px(9, b - r - 3, P.moss3);
        if (st >= 2) for (const [x, y] of [[5, b - 4], [9, b - 6], [11, b - 3], [7, b - 2]]) { p.px(x, y, ripe ? P.danger : P.moss3); if (ripe) p.px(x + 1, y + 1, P.ember1); }
        return;
      }
      case 'apple': {
        const tr = RAMP.darkwood, th = st === 1 ? 4 : 6;
        p.rect(7, b - th, 2, th, tr[1]); p.vl(7, b - th, th, tr[2]);
        const r = st === 1 ? 3 : 5;
        p.ellipse(8, b - th - r + 1, r + 1, r, P.moss1); p.ellipse(7, b - th - r, r, r - 1, P.moss2); p.px(6, b - th - r - 1, P.moss3);
        if (st >= 2) for (const [x, y] of [[5, b - th - 2], [10, b - th - 4], [8, b - th - 1], [11, b - th - 1]]) p.px(x, y, ripe ? P.danger : P.moss3);
        if (ripe) { p.px(6, b - 1, P.danger); }
        return;
      }
      default: if (CROPS2[kn]) { CROPS2[kn](p, st, b, h, ripe, leaf); return; } break;
    }
    // hearthroot and the generic leafy crop
    const ember = kind === 'hearthroot' && st >= 2 ? P.orange : null;
    leaf(6, b, -4, h - 1, P.moss1, ember); leaf(10, b, 4, h - 1, P.moss1, ember);
    leaf(7, b, -2, h, P.moss2, ember); leaf(9, b, 2, h, P.moss2, ember);
    leaf(8, b, 0, h + 1, P.moss3, ember);
    if (kind === 'hearthroot' && ripe) { // the crowns of the roots breaking the soil
      p.rect(5, b, 2, 2, P.orange); p.px(5, b, P.gold); p.rect(9, b, 3, 2, P.orange); p.px(9, b, P.gold); p.px(11, b + 1, P.ember1);
    }
    if (kn === 'generic' && st >= 2) { p.px(4, b - 7, ripe ? P.gold : P.moss3); p.px(12, b - 7, ripe ? P.gold : P.moss3); p.px(8, b - 9, ripe ? P.gold : P.moss3); }
  });
}

/** W6.1 crop and wild-plant looks: (p, stage 1-3, base y, height, ripe, leaf(x, y, dx, h, c, tip)). */
const CROPS2 = {
  thornbush(p, st, b, h, ripe) { // a tangle of dark thorny stems, blue-black sloes when ripe
    const r = st === 1 ? 3 : 5;
    p.ellipse(8, b - r, r + 1, r, P.moss0); p.dither(8 - r, b - 2 * r, 2 * r + 1, 2 * r, P.moss1, 7);
    for (const [x, y] of [[4, b - 3], [11, b - 5], [7, b - 2 * r + 1], [12, b - 2]]) p.px(x, y, P.umber2);
    if (st >= 2) for (const [x, y] of [[5, b - 5], [9, b - 7], [11, b - 3]]) { p.px(x, y, ripe ? P.deep : P.moss3); if (ripe) p.px(x, y - 1, P.slate2); }
  },
  saltgrass(p, st, b, h, ripe) { // stiff grey-green blades, pale salt-tipped
    for (const x of [4, 6, 8, 10, 12]) { const hh = h - (x % 4); p.vl(x, b - hh, hh, P.moss2); p.px(x, b - hh, ripe ? P.frost : P.moss3); }
  },
  sedge(p, st, b, h, ripe, leaf) { // arching dark blades, brown seed heads
    for (const [x, dx] of [[5, -2], [7, -1], [9, 1], [11, 2]]) leaf(x, b, dx, h, P.moss1, P.moss2);
    if (st >= 2) for (const x of [6, 10]) { p.vl(x, b - h - 2, 2, ripe ? P.umber2 : P.moss2); }
  },
  heather(p, st, b, h, ripe) { // a low rounded mound of purple bloom
    const r = st === 1 ? 3 : 5;
    p.ellipse(8, b - r + 1, r + 1, r - 1, P.moss1); p.dither(8 - r, b - 2 * r + 1, 2 * r + 2, 2 * r - 1, ripe ? P.rose : P.plum1, ripe ? 10 : 6);
    if (st >= 2) { p.px(6, b - r, P.rose); p.px(10, b - r - 1, P.rose); }
  },
  reedmace(p, st, b, h, ripe, leaf) { // tall reeds with a brown velvet head
    for (const [x, dx] of [[5, -1], [10, 1], [12, 2]]) leaf(x, b, dx, h + 2, P.moss2);
    p.vl(8, b - h - 3, h + 3, P.moss2);
    if (st >= 2) { p.rect(7, b - h - 6, 3, 4, ripe ? P.umber1 : P.moss1); p.px(7, b - h - 6, ripe ? P.umber2 : P.moss2); p.px(8, b - h - 7, P.moss3); }
  },
  cloudberry(p, st, b, h, ripe) { // a few broad leaves, amber berries when ripe
    p.ellipse(6, b - 2, 3, 2, P.moss2); p.ellipse(11, b - 2, 3, 2, P.moss2); p.px(6, b - 3, P.moss3); p.px(11, b - 3, P.moss3);
    if (st >= 2) { p.vl(8, b - 5, 4, P.moss1); p.rect(7, b - 7, 3, 2, ripe ? P.orange : P.bone); if (ripe) p.px(7, b - 7, P.gold); }
  },
  seakale(p, st, b, h, ripe) { // a sea-grey cabbage of crinkled leaves, white flowers
    const w = st === 1 ? 3 : 5;
    p.ellipse(8, b - 2, w, Math.max(2, w - 2), P.slate2); p.ellipse(8, b - 3, w - 1, Math.max(1, w - 3), P.slate3); p.px(6, b - 3, P.mist);
    if (ripe) for (const [x, y] of [[6, b - 6], [9, b - 7], [11, b - 5]]) p.px(x, y, P.bone);
  },
  cinderweed(p, st, b, h, ripe, leaf) { // wiry grey stems with ember-orange tips
    for (const [x, dx] of [[5, -2], [7, 0], [9, 1], [11, 3]]) leaf(x, b, dx, h, P.slate2, st >= 2 ? (ripe ? P.orange : P.ember1) : null);
  },
  emberbloom(p, st, b, h, ripe) { // a dark rosette lifting a glowing ember-red cup
    p.ellipse(8, b - 1, 4, 2, P.moss0); p.vl(8, b - h, h, P.moss1);
    if (st >= 2) { p.rect(6, b - h - 2, 5, 3, ripe ? P.ember1 : P.ember0); p.hl(7, b - h - 3, 3, ripe ? P.orange : P.ember1); if (ripe) p.px(8, b - h - 2, P.flame); }
  },
  barley(p, st, b, h, ripe) { // bearded ears that nod as they ripen
    const c = ripe ? P.sand : st === 2 ? P.moss3 : P.moss2;
    for (const x of [4, 7, 10, 13]) { p.vl(x, b - h, h, ripe ? P.tan : P.moss2); if (st >= 2) { p.rect(x, b - h - 3, 2, 3, c); p.line(x + 2, b - h - 3, x + 3, b - h - 5, ripe ? P.bone : P.moss3); } }
  },
  turnip(p, st, b, h, ripe, leaf) { // a leafy top over a white and purple root
    leaf(7, b, -2, h - 1, P.moss2); leaf(9, b, 2, h - 1, P.moss2); leaf(8, b, 0, h, P.moss3);
    if (st >= 2) { p.rect(6, b - 1, 5, 3, P.bone); p.hl(6, b - 1, 5, P.plum1); if (ripe) p.px(7, b, P.mist); }
  },
  woad(p, st, b, h, ripe, leaf) { // blue-green leaves under a spray of small yellow flowers
    for (const [x, dx] of [[6, -2], [8, 0], [10, 2]]) leaf(x, b, dx, h, P.leaf, P.moss2);
    if (st >= 2) for (const [x, y] of [[5, b - h - 1], [8, b - h - 2], [11, b - h - 1], [7, b - h]]) p.px(x, y, ripe ? P.gold : P.moss3);
  },
  madder(p, st, b, h, ripe, leaf) { // whorled scrambling stems; the red root shows at the soil when ripe
    for (const [x, dx] of [[5, -3], [8, 0], [11, 3]]) leaf(x, b, dx, h, P.moss1, P.moss3);
    p.hl(5, b - 3, 7, P.moss2);
    if (ripe) { p.hl(5, b + 1, 4, P.ember1); p.px(9, b, P.danger); }
  },
  hops(p, st, b, h, ripe) { // a bine up a pole with pale green cones
    p.vl(8, b - h - 3, h + 3, P.umber2); p.line(6, b, 9, b - h - 2, P.moss1); p.line(10, b, 7, b - h, P.moss1);
    if (st >= 2) for (const [x, y] of [[6, b - 4], [10, b - 6], [7, b - h + 1]]) { p.rect(x, y, 2, 2, ripe ? P.moss3 : P.moss2); if (ripe) p.px(x, y, P.sand); }
  },
};

// ---- v0.8 FARM (animals and farming): the looks of the five FARM crops ----
Object.assign(CROPS2, {
  sunbarley(p, st, b, h, ripe) { // tall pale stalks under heavy golden ears
    for (const x of [4, 6, 9, 11, 13]) { p.vl(x, b - h - 1, h + 1, ripe ? P.sand : P.moss2); if (st >= 2) { p.rect(x - 1, b - h - 4, 2, 3, ripe ? P.gold : P.moss3); if (ripe) p.px(x, b - h - 5, P.bone); } }
  },
  frostkale(p, st, b, h, ripe, leaf) { // a crinkled blue-green rosette, rimed white when ripe
    p.ellipse(8, b - 2, st === 1 ? 3 : 5, st === 1 ? 2 : 3, P.teal);
    for (const [x, dx] of [[5, -2], [8, 0], [11, 2]]) leaf(x, b, dx, h - 1, P.shallow, P.teal);
    if (st >= 2) for (const [x, y] of [[5, b - 4], [8, b - h], [11, b - 3], [7, b - 2]]) p.px(x, y, ripe ? P.mist : P.teal);
  },
  marsh_rice(p, st, b, h, ripe, leaf) { // thin stalks standing in a sheet of water, nodding ears
    p.rect(2, b - 1, 12, 2, P.water); p.hl(3, b - 1, 10, P.shallow);
    for (const [x, dx] of [[4, -1], [7, 0], [10, 1], [12, 2]]) leaf(x, b - 1, dx, h, P.moss2, st >= 2 ? (ripe ? P.sand : P.moss3) : null);
    if (ripe) for (const x of [3, 7, 11, 13]) p.px(x, b - h - 1, P.tan);
  },
  stonebean(p, st, b, h, ripe) { // a low grey-green bush on cave loam with pale pods
    p.ellipse(8, b - 2, st === 1 ? 3 : 5, st === 1 ? 2 : 3, P.moss0); p.dither(4, b - 5, 9, 4, P.slate2, 7);
    if (st >= 2) for (const [x, y] of [[5, b - 3], [9, b - 4], [11, b - 2]]) { p.rect(x, y, 2, 1, ripe ? P.bone : P.moss2); if (ripe) p.px(x, y + 1, P.slate1); }
  },
  emberpepper(p, st, b, h, ripe, leaf) { // dark leaves on warm slate, hanging red pods
    p.px(6, b + 1, P.ember0);
    for (const [x, dx] of [[6, -2], [8, 0], [10, 2]]) leaf(x, b, dx, h - 1, P.moss1, P.moss2);
    if (st >= 2) for (const [x, y] of [[5, b - 3], [9, b - 5], [11, b - 3]]) { p.vl(x, y, 3, ripe ? P.danger : P.moss3); if (ripe) p.px(x, y, P.ember1); }
  },
});

