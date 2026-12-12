// Cavern flora and fauna (owner D; EMBERCROWN-FORTRESS.md 2.10, 7.6, step Z2.7). Pixel sprites in the beings.js style:
// the same palette, the same canvases (animals 24 x 24 anchored at the feet 12, 20; plants 16 x 20 anchored at 8, 17)
// and the same bake cache, so the renderer can draw them exactly as it draws animalSprite and cropSprite. Pure render
// code: no sim state, no randomness.
//
//   caveAnimalSprite(kind, frame, flip)  great_spider | blindfish | mire_leech | shellback | gloom_hound | grey_bat; frame 0-3
//   cavePlantSprite(kind, stage)         greyshank | merereed | lichen | dimroot | puffball | mirebloom; stage 0-3
//   ruinSprite(kind, variant)            v0.8 CAV: a lost ruin's marker tile (16 x 20, anchor 8, 17) by ruin kind
//   CAVE_ANIMAL_KINDS, CAVE_PLANT_KINDS  the kinds drawn here (art index routes animal.<kind> / plant.<kind> to them)
//   caveGlow(kind)                       [radius px, colour] of a faint light pool for glowing kinds, or null
// Original designs: a pale long-legged spider, an eyeless white fish, a banded leech, a domed armoured crab, a giant
// grey fungus with a ribbed stalk, pale reeds, glowing lichen crusts and a tuber's leaf rosette.
import { PAL } from './palette.js';
import { bake, skey, peek } from './pixel.js';
import { readPixels } from '../sprites.js';

const P = PAL;
export const CAVE_ANIMAL_KINDS = Object.freeze(['great_spider', 'blindfish', 'mire_leech', 'shellback', 'gloom_hound', 'grey_bat']);
export const CAVE_PLANT_KINDS = Object.freeze(['greyshank', 'merereed', 'lichen', 'dimroot', 'puffball', 'mirebloom']);

const ANIMALS = {
  great_spider(p, f) {
    // eight legs in two fans, the gait alternating; a pale abdomen with a plum mark
    const a = f & 1 ? 1 : -1;
    for (const [x0, y0, x1, y1] of [[9, 13, 3, 9 + a], [9, 14, 2, 14 - a], [9, 15, 3, 19 + a], [10, 16, 5, 21 - a],
      [15, 13, 21, 9 - a], [15, 14, 22, 14 + a], [15, 15, 21, 19 - a], [14, 16, 19, 21 + a]]) p.line(x0, y0, x1, y1, P.slate1);
    p.ellipse(12, 16, 5, 4, P.slate3); p.ellipse(12, 15, 4, 3, P.mist); p.rect(11, 15, 3, 2, P.plum1);
    p.ellipse(12, 11, 3, 2, P.slate2); p.px(11, 10, P.danger); p.px(13, 10, P.danger); p.px(12, 9, P.ink);
  },
  blindfish(p, f) {
    // seen from above in the water: a pale body that flexes, no eyes, a faint ripple
    const b = f === 1 ? 1 : f === 3 ? -1 : 0;
    p.hl(6, 19, 12, P.shallow);
    p.ellipse(12, 15, 5, 2, P.bone); p.hl(8, 15, 8, P.mist);
    p.px(17 + b, 14, P.mist); p.px(18 + b, 15, P.mist); p.px(17 + b, 16, P.mist);   // tail
    p.px(6, 15, P.peach); p.px(10, 13, P.slate3); p.px(10, 17, P.slate3);
  },
  mire_leech(p, f) {
    // a banded worm that inches along: its body bunches on frames 1 and 3
    const k = f & 1 ? 2 : 0;
    for (let x = 6 + k; x <= 17 - k; x++) { const y = 16 - (k && x > 9 && x < 14 ? 1 : 0); p.px(x, y, (x & 1) ? P.plum0 : P.umber1); p.px(x, y + 1, P.ink); }
    p.px(17 - k, 15, P.danger); p.px(18 - k, 16, P.umber2);
  },
  shellback(p, f) {
    // a domed armoured cave crab: six short legs, two claws, the shell plates in ridges
    const st = f & 1 ? 1 : 0;
    for (const x of [7, 10, 14, 17]) p.vl(x + (x < 12 ? -st : st), 18, 2, P.stone0);
    p.ellipse(12, 15, 7, 4, P.stone1); p.ellipse(12, 14, 6, 3, P.slate3);
    p.hl(7, 14, 10, P.slate2); p.hl(8, 12, 8, P.mist); p.px(12, 13, P.slate1); p.px(9, 13, P.slate1); p.px(15, 13, P.slate1);
    p.rect(3, 13 - st, 3, 2, P.stone1); p.rect(18, 13 + st, 3, 2, P.stone1); p.px(4, 12 - st, P.mist); p.px(19, 12 + st, P.mist);
    p.px(11, 11, P.ink); p.px(13, 11, P.ink);
  },
  // ---- v0.8 CAV: the Reach's life (original designs: a lean grey hound with wide ears and milky eyes; a small ash bat)
  gloom_hound(p, f) {
    // low and lean, head forward, the legs in a trot; tall cupped ears; pale blind eyes
    const a = f & 1 ? 1 : 0, b = f === 2 ? 1 : 0;
    p.vl(7 + a, 17, 3, P.slate1); p.vl(9 - a, 17, 3, P.slate1); p.vl(15 + b, 17, 3, P.slate1); p.vl(17 - b, 17, 3, P.slate1);
    p.rect(6, 13, 13, 4, P.slate2); p.hl(7, 12, 11, P.slate3); p.hl(6, 16, 13, P.slate1);
    p.line(5, 13, 2, 10 + a, P.slate2);   // the tail
    p.rect(17, 10, 5, 4, P.slate2); p.hl(18, 9, 4, P.slate3); p.rect(21, 12, 2, 2, P.slate1);   // the head and muzzle
    p.vl(18, 6, 3, P.slate3); p.vl(20, 6, 3, P.slate3); p.px(18, 7, P.rose); p.px(20, 7, P.rose);   // the ears
    p.px(19, 11, P.frost); p.px(22, 12, P.ink);
    for (let x = 8; x <= 16; x += 2) p.px(x, 13, P.slate1);   // ribs in the coat
  },
  grey_bat(p, f) {
    // a small bat in flight, the wings up, level and down; lifted off the ground (its shadow is far below)
    const w = [0, -2, 0, 2][f & 3];
    p.ellipse(12, 10, 2, 2, P.slate2); p.px(11, 8, P.slate3); p.px(13, 8, P.slate3); p.px(11, 10, P.frost); p.px(13, 10, P.frost);
    p.line(10, 10, 4, 8 + w, P.slate1); p.line(4, 8 + w, 6, 11, P.slate1); p.line(6, 11, 10, 11, P.slate1);
    p.line(14, 10, 20, 8 + w, P.slate1); p.line(20, 8 + w, 18, 11, P.slate1); p.line(18, 11, 14, 11, P.slate1);
    p.px(7, 9 + (w >> 1), P.slate2); p.px(17, 9 + (w >> 1), P.slate2);
  },
};

/** A cavern animal sprite (24 x 24, anchor 12, 20). Unknown kinds draw as the great spider. */
export function caveAnimalSprite(kind, frame = 0, flip = false) {
  const k = ANIMALS[kind] ? kind : 'great_spider', f = frame & 3;
  const key = skey(`cave:${k}`, f * 2 + (flip ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  return bake(key, 24, 24, 12, 20, (p) => {
    if (flip) { p.g.translate(24, 0); p.g.scale(-1, 1); }
    ANIMALS[k](p, f);
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => { if (k !== 'blindfish') p.shadow(12, 21, k === 'mire_leech' ? 4 : k === 'shellback' ? 7 : 8, 1.2, 8); } });
}

const PLANTS = {
  greyshank(p, st, b) {
    // a giant grey fungus: a ribbed stalk and a wide cap with gills; a sapling is a button
    if (st === 0) { p.ellipse(8, b - 1, 2, 1, P.slate3); p.px(8, b - 2, P.mist); return; }
    const h = st === 1 ? 6 : st === 2 ? 10 : 13, w = st === 1 ? 4 : st === 2 ? 6 : 7;
    p.rect(7, b - h, 3, h, P.slate2); p.vl(7, b - h, h, P.slate3); p.vl(9, b - h + 1, h - 1, P.slate1);
    p.ellipse(8, b - h, w, 2, P.slate3); p.hl(8 - w + 1, b - h - 1, 2 * w - 1, P.mist); p.hl(8 - w + 1, b - h + 1, 2 * w - 1, P.slate1);
    if (st === 3) { p.px(3, b - h, P.slate1); p.px(13, b - h, P.slate1); p.px(5, b - h - 1, P.bone); p.px(11, b - h - 1, P.bone); }
  },
  merereed(p, st, b) {
    // pale reeds in a clump on the shore; seed heads when ripe
    const h = [3, 6, 9, 11][st];
    for (const [x, dh, c] of [[5, -2, P.slate3], [7, 0, P.mist], [9, -1, P.slate3], [11, -3, P.mist]]) p.vl(x, b - h - dh + 1, Math.max(1, h + dh), c);
    if (st === 3) for (const x of [7, 9]) { p.rect(x, b - h - 2, 1, 2, P.tan); }
    p.hl(4, b, 9, P.shallow);
  },
  lichen(p, st, b) {
    // a crust of faint teal light on the ground, growing in rings
    const r = [1, 2, 3, 4][st];
    p.ellipse(8, b - 1, r + 1, Math.max(1, r - 1), P.slate1);
    p.ellipse(8, b - 1, r, Math.max(1, r - 2), P.teal);
    if (st >= 2) { p.px(8 - r, b - 1, P.mist); p.px(8 + r, b - 2, P.mist); p.px(8, b - 2, P.bone); }
  },
  dimroot(p, st, b) {
    // a low rosette of grey-violet leaves over a pale tuber that shows when ripe
    const w = [1, 3, 4, 5][st];
    p.ellipse(8, b - 2, w, Math.max(1, w - 2), P.plum0); p.ellipse(8, b - 3, Math.max(1, w - 1), Math.max(1, w - 3), P.plum1);
    p.vl(8, b - 3 - st, st + 1, P.slate3);
    if (st === 3) { p.ellipse(8, b, 3, 1, P.peach); p.px(7, b, P.bone); }
  },
  // ---- v0.8 CAV: puffballs of the Hollows and mirebloom of the Mere's shores
  puffball(p, st, b) {
    // a cluster of grey puffballs; the ripe ones swell, with a dark pore on top
    const r = [1, 2, 3, 4][st];
    p.ellipse(8, b - r, r, r, P.slate2); p.ellipse(7, b - r - 1, Math.max(1, r - 1), Math.max(1, r - 1), P.slate3);
    if (st >= 1) { p.ellipse(12, b - 1, 1 + (st >> 1), 1 + (st >> 1), P.slate2); p.px(12, b - 2 - (st >> 1), P.mist); }
    if (st >= 2) { p.ellipse(4, b - 1, 1, 1, P.slate2); p.px(7, b - 2 * r + 1, P.slate0); }
    if (st === 3) { p.px(6, b - 2 * r, P.mist); p.px(10, b - 2 * r + 1, P.mist); p.px(9, b - 2 * r - 1, P.slate1); }
  },
  mirebloom(p, st, b) {
    // a slender stem from the wet shore with a pale blue five-petalled flower; buds before it opens
    const hgt = [2, 5, 8, 9][st];
    p.hl(3, b, 10, P.shallow);
    p.vl(8, b - hgt, hgt, P.leaf); p.px(7, b - 2, P.moss2); p.px(9, b - 3, P.moss2);
    if (st < 2) { p.px(8, b - hgt - 1, P.water); return; }
    const y = b - hgt - 1;
    for (const [dx, dy] of [[0, -2], [-2, 0], [2, 0], [-1, 2], [1, 2]]) p.px(8 + dx, y + dy, P.shallow);
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]) p.px(8 + dx, y + dy, P.mist);
    p.px(8, y, st === 3 ? P.gold : P.tan);
  },
};

/** A cavern plant sprite (16 x 20, anchor 8, 17): stage 0 sprout .. 3 mature. Unknown kinds draw as greyshank. */
export function cavePlantSprite(kind, stage = 2) {
  const st = Math.max(0, Math.min(3, stage | 0)), k = PLANTS[kind] ? kind : 'greyshank';
  const key = skey(`cave:${k}`, st), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 20, 8, 17, (p) => {
    const b = 15;
    if (k !== 'merereed') { p.rect(3, b + 1, 10, 2, P.moss0); p.hl(4, b, 8, P.slate0); }   // cave floor under it
    PLANTS[k](p, st, b);
  });
}

// ---- v0.8 CAV: lost ruins (docs/FEATURES-v08.md F8) -------------------------------------------------------------
// A found ruin's marker tile, drawn over its voxel by render/critters.js on the view level: worn worked stone in the
// palette's greys with a kind mark (a shrine's niche, a vault's lintel, a barrow's capstone, a camp's cold lantern, a
// drowned hall's broken column in water). variant 0-2 shifts the wear; a looted ruin (variant + 3) shows it emptied.
export const RUIN_KINDS_ART = Object.freeze(['shrine', 'vault', 'barrow', 'camp', 'drowned']);
const RUIN_OF = Object.freeze({ ruin_shrine: 'shrine', ruin_vault: 'vault', vault: 'vault', sealed_barrow: 'barrow', husk_barrow: 'barrow', ruin_camp: 'camp', ruin_drowned: 'drowned' });
const RUINS = {
  shrine(p, b, v) {
    p.rect(3, b - 10, 10, 11, P.stone0); p.rect(4, b - 9, 8, 9, P.stone1); p.rect(6, b - 7, 4, 6, P.slate0);   // a niche
    p.hl(3, b - 11, 10, P.mist); p.px(8, b - 5, v === 1 ? P.teal : P.gold);
  },
  vault(p, b, v) {
    p.vl(3, b - 10, 11, P.stone1); p.vl(12, b - 10, 11, P.stone1); p.rect(2, b - 12, 12, 2, P.mist);   // posts, a lintel
    p.rect(4, b - 9, 8, 10, P.ink); p.hl(4, b - 9, 8, P.slate0); p.px(5 + v, b - 12, P.slate2);
  },
  barrow(p, b, v) {
    p.ellipse(8, b - 2, 7, 3, P.moss0); p.ellipse(8, b - 3, 6, 2, P.stone0);
    p.rect(4, b - 7, 8, 3, P.slate2); p.hl(4, b - 8, 8, P.slate3); p.px(6 + v, b - 6, P.slate0);   // the capstone, sealed
  },
  camp(p, b, v) {
    p.line(3, b, 8, b - 9, P.umber1); p.line(13, b, 8, b - 9, P.umber1); p.line(5, b - 4, 11, b - 4, P.umber2);   // a fallen frame
    p.rect(10 - v, b - 3, 3, 3, P.slate1); p.px(11 - v, b - 2, P.ink);   // a cold lantern
  },
  drowned(p, b, v) {
    p.ellipse(8, b - 1, 7, 2, P.water); p.hl(3, b - 1, 10, P.shallow);
    p.rect(6, b - 11 + v, 3, 10 - v, P.stone1); p.vl(6, b - 11 + v, 10 - v, P.mist); p.hl(5, b - 12 + v, 5, P.slate3);   // a broken column
  },
};
/** The marker of a ruin kind (a dormant row kind or an art kind); variant 0-2, +3 for a looted ruin. */
export function ruinSprite(kind, variant = 0) {
  const k = RUINS[kind] ? kind : RUIN_OF[kind] || 'shrine', v = Math.max(0, Math.min(5, variant | 0));
  const key = skey(`ruin:${k}`, v), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 20, 8, 17, (p) => {
    const b = 16;
    p.rect(2, b, 12, 2, P.slate0);
    RUINS[k](p, b, v % 3);
    if (v >= 3) { p.px(4, b - 1, P.tan); p.px(11, b - 1, P.tan); }   // looted: the dust of things dragged away
  });
}

/** [radius px, colour] of the faint light pool a glowing cavern kind casts (drawn by the light layer), or null. */
export function caveGlow(kind) {
  if (kind === 'lichen') return [14, P.teal];
  return null;
}

// ---- W7.4 underground dressing (EMBERCROWN-WORLD.md 7.2 item 12) ------------------------------------------------
// Cosmetic props on natural cavern floor, placed by hash in render/levelview.js (no sim state). Every prop is a
// 16 x 24 sprite anchored at (8, 21), drawn with its anchor 4 art px below the tile centre, so a stalactite's root
// row (8) meets the tile's top edge (the wall face to its north). Animation is palette cycling only (7.1): the shape
// never moves; frame 0 is the still frame Reduce motion uses.
//   caveDressSprite(kind, variant, frame)  the prop (kind 0-6 as CAVE_DRESS_KINDS, variant 0-2, frame 0..frames-1)
//   caveDressGlow(kind, variant, frame)    the emissive mask of a glowing kind (crystal, glowmoss, ember crust,
//                                          magma bloom): only its lit pixels, outline-free,
//                                          for the light layer's additive emissive pass; null for the dark kinds
//   CAVE_DRESS_KINDS, CAVE_DRESS_FRAMES, CAVE_DRESS_EMISSIVE   ids, frame counts and the glowing flag by kind
// Original designs: rippled flowstone cones, a dripping fringe on the wall lip, violet spar clusters whose facets
// brighten in turn, teal moss pads with pin-head lights, a drip source over a ringed puddle, a cracked ember crust
// whose seams pulse, and a magma bloom (a molten blister with a petal-shaped skin).
export const CAVE_DRESS_KINDS = Object.freeze(['stalagmite', 'stalactite', 'crystal', 'glowmoss', 'drip', 'embercrust', 'magmabloom']);
export const CAVE_DRESS_FRAMES = Object.freeze([1, 1, 4, 2, 4, 3, 3]);
export const CAVE_DRESS_EMISSIVE = Object.freeze([0, 0, 1, 1, 0, 1, 1]);
export const CAVE_DRESS_VARIANTS = 3;

const B = 21; // the anchor row: the prop's foot
const DRESS = [
  // 0 stalagmite: a stepped cone of flowstone, lit from the top left, a wet ring at its foot
  (p, v) => {
    const h = [9, 13, 6][v], w = [3, 3, 2][v], x = [8, 7, 9][v];
    p.ellipse(x, B, w + 1, 1, P.slate0);
    for (let r = 0; r < h; r++) {
      const k = Math.max(0, Math.round(w * (1 - r / h)));
      p.hl(x - k, B - 1 - r, 2 * k + 1, P.stone0);
      p.px(x - k, B - 1 - r, P.stone1);
      if (k > 0) p.px(x + k, B - 1 - r, P.slate0);
      if (r % 3 === 1 && k > 0) p.px(x - k + 1, B - 1 - r, P.slate2);   // a flowstone ripple
    }
    p.px(x, B - h, P.mist);
    if (v === 1) { const x2 = x + 4, h2 = 5; for (let r = 0; r < h2; r++) { const k = r < 2 ? 1 : 0; p.hl(x2 - k, B - r, 2 * k + 1, P.stone0); p.px(x2 - k, B - r, P.stone1); } p.px(x2, B - h2, P.slate3); }
  },
  // 1 stalactite: a fringe of icicle stone hanging off the wall lip (row 8 = the tile's top edge), a drop on the longest
  (p, v) => {
    const spikes = [[[4, 5], [7, 8], [10, 4], [12, 6]], [[5, 7], [9, 10]], [[3, 3], [6, 6], [8, 4], [11, 7], [13, 3]]][v];
    p.hl(2, 8, 13, P.stone0); p.hl(3, 9, 11, P.slate0);
    for (const [x, len] of spikes) {
      for (let r = 0; r < len; r++) { const k = r < len / 3 ? 1 : 0; p.hl(x - k, 9 + r, 2 * k + 1, P.stone0); p.px(x - k, 9 + r, P.stone1); }
      p.px(x, 9 + len, P.slate2);
    }
    const [lx, ll] = spikes.reduce((a, b) => (b[1] > a[1] ? b : a));
    p.px(lx, 11 + ll, P.shallow);
  },
  // 2 crystal: a cluster of violet spar, 3-4 prisms; one facet brightens per frame (palette cycling)
  (p, v, f) => {
    const prisms = [[[8, 10, 0], [5, 6, -1], [11, 7, 1]], [[7, 12, -1], [10, 8, 1], [4, 5, -1], [12, 4, 1]], [[8, 7, 0], [6, 5, -1], [10, 5, 1]]][v];
    p.ellipse(8, B, 6, 1, P.slate0);
    prisms.forEach(([x, h, lean], n) => {
      for (let r = 0; r < h; r++) {
        const xx = x + (lean && r > h / 2 ? lean : 0);
        const lit = (n + f) % 4 === 0;
        p.px(xx - 1, B - 1 - r, r === h - 1 ? P.mist : lit ? P.violet : P.plum1);
        p.px(xx, B - 1 - r, lit ? P.mist : P.violet);
        if (r < h - 2) p.px(xx + 1, B - 1 - r, P.plum0);
      }
      const tx = x + (lean ? lean : 0);
      p.px(tx, B - h, (n + f) % 4 === 0 ? P.bone : P.mist);
    });
  },
  // 3 glowmoss: low teal pads on the floor and up a stone, pin-head lights that swap on the second frame
  (p, v, f) => {
    const pads = [[[6, 19, 4, 2], [11, 20, 3, 1]], [[8, 19, 5, 2]], [[5, 20, 3, 1], [10, 19, 3, 2], [8, 17, 2, 1]]][v];
    for (const [x, y, rx, ry] of pads) { p.ellipse(x, y, rx, ry, P.leaf); p.ellipse(x, y, Math.max(1, rx - 1), Math.max(1, ry - 1), P.moss1); }
    pads.forEach(([x, y, rx], n) => {
      for (let k = -rx + 1; k < rx; k += 2) p.px(x + k, y - (((k + n + f) & 1) ? 1 : 0), ((k + n + f) & 3) === 0 ? P.mist : P.teal);
    });
  },
  // 4 drip: a wet stain on the wall lip, a drop that falls over four frames, and a ringed puddle
  (p, v, f) => {
    const x = [8, 6, 10][v];
    p.hl(x - 1, 8, 3, P.slate1); p.px(x, 9, P.slate2);
    p.ellipse(x, B - 1, 3, 1, P.water); p.hl(x - 2, B - 1, 5, P.shallow); p.px(x - 1, B - 2, P.mist);
    if (f === 0) p.px(x, 10, P.shallow);
    else if (f === 1) { p.px(x, 13, P.shallow); p.px(x, 12, P.mist); }
    else if (f === 2) { p.px(x, 17, P.shallow); p.px(x, 16, P.mist); }
    else { p.px(x - 3, B - 2, P.mist); p.px(x + 3, B - 2, P.mist); p.px(x, B - 2, P.frost); }
  },
  // 5 ember crust: cracked dark crust with seams that pulse in three steps
  (p, v, f) => {
    const seam = [P.ember0, P.ember1, P.orange][f % 3], hot = [P.ember1, P.orange, P.gold][f % 3];
    const w = [6, 5, 4][v];
    p.ellipse(8, B - 1, w, 2, P.umber0); p.ellipse(8, B - 2, w - 1, 1, P.stone0);
    for (const [x0, y0, x1, y1] of [[8 - w + 1, B - 1, 8, B - 2], [8, B - 2, 8 + w - 2, B - 1], [8, B - 2, 9, B]]) p.line(x0, y0, x1, y1, seam);
    p.px(8, B - 2, hot);
    if (v !== 2) p.px(8 + w - 2, B - 1, hot);
  },
  // 6 magma bloom: a molten blister ringed by a petal skin of cooling rock; the core cycles gold, flame, orange
  (p, v, f) => {
    const core = [P.gold, P.flame, P.orange][f % 3], r = [3, 4, 2][v];
    for (let a = 0; a < 6; a++) { const dx = Math.round(Math.cos(a * Math.PI / 3) * (r + 1)), dy = Math.round(Math.sin(a * Math.PI / 3) * (r - 1)); p.ellipse(8 + dx, B - 2 + dy, 1, 1, P.umber0); }
    p.ellipse(8, B - 2, r, Math.max(1, r - 1), P.ember0);
    p.ellipse(8, B - 2, Math.max(1, r - 1), Math.max(1, r - 2), P.ember1);
    p.ellipse(8, B - 3, Math.max(1, r - 2), 1, core);
    p.px(7, B - 3, f === 1 ? P.bone : P.flame);
  },
];

const dressKind = (k) => (k >= 0 && k < DRESS.length ? k | 0 : 0);
const dressFrame = (k, f) => ((f | 0) % CAVE_DRESS_FRAMES[k] + CAVE_DRESS_FRAMES[k]) % CAVE_DRESS_FRAMES[k];

/** A cavern dressing prop (16 x 24, anchor 8, 21). */
export function caveDressSprite(kind, variant = 0, frame = 0) {
  const k = dressKind(kind), v = Math.abs(variant | 0) % CAVE_DRESS_VARIANTS, f = dressFrame(k, frame);
  const key = skey('cave:dress', (k * 4 + v) * 4 + f), hit = peek(key);
  if (hit) return hit;
  return bakeDress(key, k, v, f);
}
// The bakes live in their own functions: a closure in the per-frame getter makes its captured locals context
// variables, and below the optimising tier that context is allocated on every call, hit or miss (W7 gate,
// render-check atmos-total: 44 B a prop a frame).
function bakeDress(key, k, v, f) { return bake(key, 16, 24, 8, B, (p) => DRESS[k](p, v, f), { outline: k !== 3 && k !== 4 }); }

// the colour that a glowing kind's lit pixels show in the emissive pass, by kind
const GLOW_COL = [null, null, P.violet, P.teal, null, P.orange, P.gold];
/** The emissive mask of a glowing prop (same size and anchor), or null for the dark kinds. */
export function caveDressGlow(kind, variant = 0, frame = 0) {
  const k = dressKind(kind);
  if (!CAVE_DRESS_EMISSIVE[k]) return null;
  const v = Math.abs(variant | 0) % CAVE_DRESS_VARIANTS, f = dressFrame(k, frame);
  const key = skey('cave:dressglow', (k * 4 + v) * 4 + f), hit = peek(key);
  if (hit) return hit;
  return bakeDressGlow(key, k, v, f);
}
/** The emissive bake of caveDressGlow (see bakeDress). */
function bakeDressGlow(key, k, v, f) {
  const src = caveDressSprite(k, v, f), c = GLOW_COL[k];
  const sp = bake(key, 16, 24, 8, B, (p) => {
    let d = null;
    try { d = readPixels(src.c); } catch (_) { d = null; }   // v0.8.8: through the willReadFrequently canvas
    if (!d) return;
    const w = src.c.width, h = src.c.height, lit = new Uint8Array(w * h);
    // lit pixels only (no halo: a dithered rim read as a flat silhouette in the dark): crystals their pale facets and
    // tips, glowmoss its teal and white pin-heads, ember and magma their hot seams and cores
    for (let i = 0; i < w * h; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3];
      if (a < 128) continue;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (k === 2 ? mn >= 180 : k === 3 ? mx >= 180 && g >= r : r >= 170 && r - b >= 100) lit[i] = 1;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (lit[y * w + x]) p.px(x, y, c);
  }, { outline: false });
  sp.m = 0;   // the light layer's pixel-rim contract (sprites.js pushEmissive; light.js drawEmissive): no margin
  return sp;
}
