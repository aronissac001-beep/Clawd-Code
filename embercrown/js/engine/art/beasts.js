// The great beasts (Z3.3; owner D): two or three tiles of one plain creature, painted once as a pixel sprite in the same
// look as everyone else (a clear body with a lit top and a shaded foot, one dark outline, dot eyes) and then only copied.
// A beast's body plan gives the shape, its material the colour and one mark; the three legends have a shape of their own:
// the Gloomwyrm, the Bone Colossus and the Hollow King, a tall crowned figure in a long cloak.
//
//   beastSprite(b, frame, flip)   the cached sprite of a beast { plan, mat, size (tiles), legend?, attacks? }; frame 0-1;
//                                 anchored at its middle, as the game places it
//   drawBeast(g, b, x, y, time, opts)   draw it at a world point; opts: { hit, walk, flip, calm }. Returns { sp, dx, dy }
//   paintBeast(p, b, frame)       the painter (pure: tests count its strokes)

import { bake, peek } from './pixel.js';
import { flashOf } from '../sprites.js';

/** [shade, body, light] by material. */
const MAT = {
  stone: ['#5b535c', '#8d8484', '#b9b4b4'], ash: ['#453d4b', '#6d6470', '#9d949c'], glass: ['#3f7f94', '#79bccb', '#d2eef2'], bone: ['#a3937a', '#dccfae', '#f6ecd2'],
  ember: ['#742222', '#b93f2a', '#eb7b30'], fungus: ['#4c5a2c', '#7f9148', '#c4d27a'], salt: ['#9a9a98', '#d4d4cc', '#f6f6ee'], tar: ['#241f2c', '#403947', '#6f6675'],
};
const INK = '#181320', EYE = '#ffe483', RED = '#e8483c', GOLD = '#f7b740', PALE = ['#8f8bab', '#c3c0d6', '#e6e3f0'];

/** Shapes are laid out on a 16 x 16 field, whatever the size: one unit is 2 px on a two-tile beast, 3 px on a three-tile one. */
export function paintBeast(p, b, f = 0) {
  const s = (b.size || 2), C = b.legend === 'gloomwyrm' ? ['#33294a', '#5b4d7e', '#9484ba'] : MAT[b.mat] || MAT.stone, n = (v) => Math.round(v * s), st = f & 1;
  const R = (c, x, y, w, h) => { const X = n(x), Y = n(y); p.rect(X + 4, Y + 4, Math.max(1, n(x + w) - X), Math.max(1, n(y + h) - Y), c); };
  const box = (x, y, w, h, k = C) => { R(k[1], x + 0.5, y, w - 1, h); R(k[1], x, y + 0.5, w, h - 1); R(k[2], x + 0.5, y, w - 1, 0.5); R(k[0], x + 0.5, y + h - 0.5, w - 1, 0.5); };
  const eyes = (x, y, gap, c = b.attacks && b.attacks.includes('darkness') ? RED : EYE) => { R(c, x, y, 1, 1); R(c, x + gap, y, 1, 1); };
  if (b.legend === 'hollowking') { // tall and still: a long violet cloak, a pale face, a crown, a staff in the hand
    const V = ['#33244a', '#563768', '#88598f'];
    R('#7b4d35', 13, 2, 0.75, 12.5); R(GOLD, 12.5, 1, 1.75, 1.75);
    box(4, 7, 8, 7.5, V); box(3, 10 + st * 0.25, 10, 4.5, V); R(V[0], 7.5, 8, 1, 6.5); R('#efe2c8', 4, 6.5, 8, 1.5);
    box(5, 2, 6, 5, PALE); R(GOLD, 5, 1.5, 6, 1); for (const x of [5, 7.5, 10]) R('#ffeaa8', x, 0.5, 1, 1);
    R(INK, 6.75, 4, 0.75, 1.25); R(INK, 9.25, 4, 0.75, 1.25); box(11, 8, 2.5, 1.5, V); R(PALE[1], 12.5, 8.25, 1.25, 1.25); return;
  }
  switch (b.plan) {
    case 'serpent': // two banded coils, the head raised over them
      box(1, 10.5, 13, 3.75); box(0.5, 12, 3, 1.75); box(3, 7.75, 9, 3.25); for (const [x, y] of [[4, 11], [7, 11], [10, 11], [5.5, 8.25], [8.5, 8.25]]) R(C[0], x, y, 1, 2.25);
      box(5, 3.5 + st * 0.25, 3, 5.25); box(5, 1.75 + st * 0.25, 7.5, 3.5); eyes(8.5, 2.75 + st * 0.25, 2.25); if (st) R(RED, 12.5, 4, 1.5, 0.5); break;
    case 'eel': // long and low, one fin down the back
      box(0, 8 - st * 0.5, 2, 4); box(1, 10 + st * 0.5, 5, 3); R(C[0], 4.5, 8, 6, 2); R(C[2], 5, 7.5, 5, 0.5); box(4.5, 9 - st * 0.25, 5, 3.75); box(8, 9.5 + st * 0.25, 4, 3.75);
      box(10.5, 8, 5.25, 5); eyes(12, 9, 2.25); R(C[0], 12, 11.5, 3.75, 0.5); break;
    case 'manylegged': // a long back on many legs
      for (let k = 0; k < 4; k++) { const up = (k + st) & 1 ? 0.5 : 0; R(C[0], 2 + k * 2.75, 8, 1, 6 - up); R(C[0], 1.25 + k * 2.75, 13.5 - up, 1.25, 0.75); }
      box(1.5, 5, 10.5, 5); for (const x of [4, 6.5, 9]) R(C[0], x, 5.5, 0.5, 4); box(11, 5.5, 4, 4.5); eyes(12, 7, 1.75); R('#f3e6c4', 12.5, 10, 0.5, 1); R('#f3e6c4', 14, 10, 0.5, 1); break;
    case 'winged': { // a deep body, a long neck, wings that beat
      const up = st ? 1.5 : 0; R(C[0], 6, 10.5, 1, 4); R(C[0], 9, 10.5, 1, 4); R(C[0], 5.5, 14, 2, 0.75); R(C[0], 8.5, 14, 2, 0.75); R(C[1], 1.5, 10, 4, 1.25); R(C[1], 0.5, 11, 1.5, 1.25);
      box(4.5, 7, 7, 4.5); for (let k = 0; k < 5; k++) R(k & 1 ? C[0] : C[2], 0.5 + k * 0.75, 1 + up + k * 1.25, 7 - k * 0.75, 1.25); R(C[0], 0.5, 2.25 + up, 1, 2);
      box(9.5, 4, 2.5, 5); box(13, 4, 2.75, 1.75); box(9.75, 2.5, 4.25, 3.25); eyes(11, 3.5, 1.75); R('#e9dcbc', 8.75, 1.75, 2, 1); R('#e9dcbc', 8, 1, 1, 1); R('#f3e6c4', 14, 5.75, 0.75, 0.75); break; }
    case 'toad': // broad and low, eyes on top
      box(1.5, 6, 13, 7.5); R(C[2], 4, 10.5, 9, 2.5); box(3.5, 3.75, 3.5, 3); box(9, 3.75, 3.5, 3); eyes(5, 4.75, 5.5); R(C[0], 4, 8.5, 9, 0.5); box(0.5, 11.5, 3.5, 2.75); box(12, 11.5, 3.5, 2.75); if (st) R(C[2], 6, 9.5, 5, 1.5); break;
    case 'blob': // a mound that breathes
      box(4 - st * 0.25, 4 + st * 0.5, 8 + st * 0.5, 4); box(2, 7, 12, 7); box(1, 11, 14, 3.25); R(C[2], 5, 5 + st * 0.5, 2.5, 1.5); eyes(7.5, 8.5, 3); break;
    case 'crab': // a low dome, two big claws held up, eyes on stalks
      for (let k = 0; k < 3; k++) for (const x of [1.5 + k * 1.5, 13.5 - k * 1.5]) R(C[0], x, 10.5 - k * 0.25, 1, 3.75 - ((k + st) & 1) * 0.5);
      R(C[0], 1.5, 6, 1.5, 3); R(C[0], 13, 6, 1.5, 3); R(C[1], 6, 4, 0.75, 3); R(C[1], 9.25, 4, 0.75, 3); eyes(5.75, 3, 3.5);
      box(3, 6.5, 10, 6); R(C[0], 5, 9.5, 6, 0.5); box(0, 2.5 + st * 0.5, 4, 4.25); box(12, 3 - st * 0.5, 4, 4.25); R(INK, 1.5, 2.5 + st * 0.5, 1, 2); R(INK, 13.5, 3 - st * 0.5, 1, 2); break;
    default: // a giant: long arms, a small head between the shoulders
      R(C[0], 4.75, 10.5, 2.5, 4); R(C[0], 9, 10.5, 2.5, 4 - st * 0.5); box(1.25, 5.5, 2.75, 7 + st * 0.5); box(12, 5.5, 2.75, 7.5 - st * 0.5); box(3.5, 4.5, 9, 6.5); box(5, 1, 6, 4.5);
      if (b.legend === 'colossus') { for (const y of [6.25, 7.75, 9.25]) R(C[0], 4.75, y, 6.5, 0.5); R(INK, 6, 2.25, 1.75, 1.75); R(INK, 8.75, 2.25, 1.75, 1.75); R('#a690f2', 6.5, 2.75, 1, 1); R('#a690f2', 9.25, 2.75, 1, 1); } else eyes(7, 2.75, 2.5);
  }
  // one mark of the material
  if (b.legend) return;
  if (b.mat === 'glass') R('#ffffff', 5, 8, 0.75, 2); else if (b.mat === 'ember') { R('#ffd257', 5, 8.5, 2.5, 0.75); R('#ffd257', 7, 9.25, 1.5, 0.75); }
  else if (b.mat === 'fungus') { R('#d95f43', 4, 6.5, 1.75, 1); R('#d95f43', 7.5, 7.5, 1.25, 0.75); } else if (b.mat === 'stone' || b.mat === 'salt') R(C[0], 6, 7.5, 2, 0.5);
}

/** The cached sprite, painted once. */
export function beastSprite(b, frame = 0, flip = false) {
  const N = (b.size || 2) * 16, key = `gb:${b.legend || b.plan}:${b.mat}:${N}:${b.attacks && b.attacks.includes('darkness') ? 1 : 0}${frame & 1}${flip ? 1 : 0}`, hit = peek(key);
  if (hit) return hit;
  const W = N + 8, out = bake(key, W, W, W / 2, W / 2, (p) => {
    if (flip) { p.g.translate(W, 0); p.g.scale(-1, 1); }
    paintBeast(p, b, frame);
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => p.shadow(W / 2, 4 + N - 2, N * 0.42, 2, 8) });
  out.k = key; out.eyes = [EYE, RED, '#a690f2'];   // what shines in the dark (pixel.js pixelRim)
  return out;
}
/** Draw beast b (js/game/threat/beasts/gen.js) with its middle at (x, y). */
export function drawBeast(g, b, x, y, time = 0, opts = {}) {
  const f = opts.calm ? 0 : ((time * (opts.walk ? 4 : 1.2)) | 0) & 1, sp = beastSprite(b, f, !!opts.flip), dx = Math.round(x / 2) * 2 - sp.ax, dy = Math.round(y / 2) * 2 - sp.ay;
  g.drawImage(sp.c, dx, dy, sp.w, sp.h);
  if (opts.hit > 0) { const w = sp.flash || flashOf(sp, sp.k, 0.5); g.globalAlpha = Math.min(1, opts.hit / 0.08) * 0.95; g.drawImage(w.c, dx, dy, sp.w, sp.h); g.globalAlpha = 1; }
  return { sp, dx, dy };
}
