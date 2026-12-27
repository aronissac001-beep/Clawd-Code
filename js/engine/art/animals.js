// Animals (owner D): farm animals, pets, the wild life of every land and what lives in the caves, as plain as the people
// beside them (folk2.js): one clear body, a lit back and a shaded belly, legs that part when they walk, a dot eye and one
// mark that says what it is. Side view, facing right, feet on row 20 of a 24 x 24 px cell.
//
//   animalSprite(kind, frame, flip)      the cached sprite of any animal (unknown kinds draw the wolf); frame 0 idle, 1-2 walk
//   caveAnimalSprite(kind, frame, flip)  the same for the cave's own (unknown kinds draw the great spider)
//   wagonSprite(frame, flip)             a trader's covered wagon with its ox in front, 48 x 24 px
//   animalDrawn(kind)                    true when a kind has its own sprite
//   paintAnimal(p, kind, frame, wild)    the painter; wild: a beast that attacks (foes.js): a darker coat, raised hackles, red eyes
//   quad(p, f, o), head(p, o)            a four-legged body and its head, shared with foes.js and beasts.js

import { bake, skey, peek, Px } from './pixel.js';

const INK = '#241a2c', RED = '#e8483c', BONE = '#f3e6c4', HORN = '#d8c8a4', PINK = '#e59a92';
// coats [shade, body, light]
const GREY = ['#5b6079', '#858ba3', '#b3b8c8'], DUSK = ['#33364c', '#545a75', '#7f86a0'], BROWN = ['#4b2f2a', '#7a4d37', '#a67246'], RUST = ['#6b2f27', '#a05236', '#cb7d4a'], TAN = ['#93613f', '#c58f58', '#e8c486'],
  WOOL = ['#a3978f', '#ddd3c2', '#f7efdc'], DARK = ['#2f2636', '#4e3e4a', '#745f66'], MULE = ['#5e524f', '#8c7c74', '#b6a698'], MOSS = ['#3c5134', '#648045', '#93ab5c'], PALE = ['#8e88a2', '#c2bccb', '#ece8ec'], PLUM = ['#4a3355', '#73507f', '#a07bab'],
  SHELL = ['#4d566b', '#7d8aa0', '#b4c0c8'], TEAL = ['#23494d', '#357873', '#6bb5a0'], ASH = ['#443c46', '#6c6069', '#968a8c'];
const shadeOf = (c) => ['#2b2236', c[0], c[1]];

/** A body on four legs. o: { x, y, w, h (the body box), c (coat), leg (coat of the legs), lw (leg width 2), hackles }. st: the stride of frame f. */
export function quad(p, f, o) {
  const { x, y, w, h, c } = o, l = o.leg || c, lw = o.lw || 2, top = y + h - 1, n = 20 - top, a = x + 1, b = x + w - 1 - lw, st = f === 1 ? 1 : f === 2 ? -1 : 0;
  const near = (i, up) => { p.rect(i, top, lw, n + 1 - up, l[1]); p.hl(i, 20 - up, lw, o.hoof || l[0]); }, far = (i, up, k = lw) => p.rect(i, top, k, n + 1 - up, l[0]);
  if (st === 0) { far(a + lw, 0, 1); far(b - 1, 0, 1); near(a, 0); near(b, 0); }
  else if (st > 0) { far(a + 2, 1); far(b - 2, 1); near(a - 1, 0); near(b + 1, 0); }     // the near pair reaches out ...
  else { far(a - 1, 0); far(b + 1, 0); near(a + 1, 1); near(b - 1, 1); }                 // ... and gathers under the body while the far pair reaches
  p.rect(x + 1, y, w - 2, h, c[1]); p.rect(x, y + 1, w, h - 2, c[1]); p.hl(x + 1, y, w - 2, c[2]); p.hl(x + 1, y + h - 1, w - 2, o.belly || c[0]);
  if (o.hackles) for (let i = x + 2; i < x + w - 2; i += 2) p.px(i, y - 1, o.hackles);
}
/** A head: a block with its corners off, a muzzle in front, a dot eye. o: { x, y, w, h, c, eye, muz: [width, height, colour], nose, bite } */
export function head(p, o) {
  const { x, y, w, h, c } = o;
  p.rect(x + 1, y, w - 2, h, c[1]); p.rect(x, y + 1, w, h - 2, c[1]); p.hl(x + 1, y, w - 2, c[2]);
  if (o.muz) { const [mw, mh, mc] = o.muz; p.rect(x + w - 1, y + h - mh, mw + 1, mh, mc || c[1]); if (o.nose) p.px(x + w + mw - 1, y + h - mh, o.nose); if (o.bite) { p.hl(x + w - 1, y + h, mw, RED); p.px(x + w + mw - 2, y + h, BONE); } }
  p.px(x + w - 2, y + (h > 4 ? 2 : 1), o.eye || INK);
}
const two = (p, x, y, n, c) => { p.vl(x, y, n, c); p.vl(x + 3, y, n, c); };
const legs2 = (p, f, a, b, y, c) => { const st = f === 1 ? 1 : f === 2 ? -1 : 0; p.vl(a - (st > 0 ? 1 : 0), y, 21 - y, c); p.vl(b + (st < 0 ? 1 : 0), y, 21 - y - (st ? 1 : 0), c); };
/** A spider's legs: three a side, each up to a knee and down to its foot, far enough apart to be counted. */
function spider(p, f, cx, cy, s, c) {
  const st = f & 1;
  [[9, 5, 4], [5.5, 3.5, 6], [2.5, 1, 6.5]].forEach(([fx, kx, up], i) => { for (const d of [-1, 1]) { const w = (st ^ (i & 1) ^ (d > 0 ? 1 : 0)) ? 1 : 0, X = (v) => Math.round(cx + d * v * s) - (d > 0 ? 0 : 1), ky = Math.round(cy - (i === 2 ? -2 : up - 2) * s * 0.7), foot = Math.round(cy + 6 * s) - w;
    p.line(X(2), Math.round(cy), X(kx + 1), ky, c[1]); p.line(X(kx + 1), ky, X(fx + 0.5), foot, c[0]); } });
}

const ANIMALS = {
  // ---- the farm ----
  hen(p, f) { legs2(p, f, 11, 13, 18, '#e0962f'); p.rect(9, 14, 6, 4, WOOL[1]); p.rect(8, 13, 2, 3, WOOL[1]); p.px(7, 12, WOOL[0]); p.hl(9, 17, 6, WOOL[0]); p.rect(13, 10, 3, 5, WOOL[2]); p.rect(13, 8, 3, 2, RED); p.px(15, 11, INK); p.rect(16, 11, 2, 1, '#f0b040'); p.px(15, 13, RED); },
  goat(p, f) { quad(p, f, { x: 5, y: 11, w: 12, h: 6, c: WOOL, hoof: INK }); p.rect(14, 9, 3, 4, WOOL[1]); head(p, { x: 15, y: 7, w: 5, h: 5, c: WOOL, muz: [1, 2] }); p.vl(16, 4, 3, HORN); p.px(15, 3, HORN); p.px(14, 3, HORN); p.vl(19, 12, 2, WOOL[0]); p.px(4, 11, WOOL[2]); },
  sheep(p, f) { quad(p, f, { x: 5, y: 9, w: 13, h: 8, c: WOOL, leg: DARK }); for (let x = 6; x < 17; x += 3) p.rect(x, 8, 2, 1, WOOL[2]); p.rect(4, 11, 1, 4, WOOL[1]); for (const [x, y] of [[8, 11], [12, 12], [9, 14], [14, 14]]) p.hl(x, y, 2, WOOL[0]); head(p, { x: 16, y: 9, w: 5, h: 5, c: DARK, eye: BONE }); p.rect(15, 8, 4, 2, WOOL[1]); },
  ox(p, f) { quad(p, f, { x: 2, y: 8, w: 16, h: 9, c: BROWN, lw: 3, hoof: INK }); p.hl(8, 7, 7, BROWN[2]); p.vl(14, 9, 7, BROWN[0]); head(p, { x: 15, y: 8, w: 7, h: 6, c: ['#5b3a2f', '#8d5c40', '#bb8253'], muz: [1, 3, PINK] }); p.hl(14, 7, 3, BONE); p.vl(13, 5, 2, BONE); p.hl(20, 7, 2, BONE); p.vl(22, 5, 2, BONE); p.vl(1, 10, 6, BROWN[0]); },
  longhorn(p, f) { quad(p, f, { x: 2, y: 9, w: 16, h: 8, c: RUST, hoof: INK }); p.rect(5, 10, 5, 4, WOOL[1]); p.vl(14, 10, 6, RUST[0]); head(p, { x: 15, y: 8, w: 7, h: 6, c: ['#7d382b', '#b5623f', '#dc905a'], muz: [1, 3, PINK] }); p.hl(12, 7, 5, BONE); p.vl(11, 5, 2, BONE); p.hl(21, 7, 2, BONE); p.px(23, 6, BONE); p.vl(1, 11, 6, RUST[0]); },
  mule(p, f) { quad(p, f, { x: 3, y: 10, w: 14, h: 6, c: MULE, hoof: INK }); p.rect(14, 6, 3, 6, MULE[1]); p.vl(13, 6, 4, DARK[1]); head(p, { x: 15, y: 5, w: 5, h: 5, c: MULE, muz: [2, 3, MULE[2]], nose: INK }); two(p, 15, 1, 4, MULE[1]); p.vl(2, 11, 6, DARK[1]); },
  steppe_pony(p, f) { quad(p, f, { x: 3, y: 10, w: 14, h: 7, c: TAN, hoof: INK }); p.rect(14, 6, 3, 6, TAN[1]); p.rect(12, 5, 2, 6, DARK[1]); head(p, { x: 15, y: 5, w: 5, h: 5, c: TAN, muz: [2, 3], nose: INK }); p.px(15, 4, DARK[1]); p.px(17, 4, TAN[1]); p.rect(1, 11, 2, 7, DARK[1]); },
  // ---- the hearth: a collar says whose they are ----
  dog(p, f) { quad(p, f, { x: 5, y: 13, w: 11, h: 4, c: TAN }); p.rect(8, 13, 5, 2, BROWN[1]); p.rect(3, 9, 2, 5, TAN[1]); p.rect(14, 11, 2, 4, RED); head(p, { x: 14, y: 8, w: 5, h: 4, c: TAN, muz: [2, 2], nose: INK }); p.rect(14, 8, 2, 4, BROWN[1]); },
  cat(p, f) { quad(p, f, { x: 6, y: 15, w: 9, h: 3, c: GREY, lw: 1 }); p.vl(5, 9, 7, GREY[1]); p.px(6, 9, GREY[1]); for (const x of [8, 10, 12]) p.vl(x, 15, 2, GREY[0]); p.hl(13, 14, 3, '#4f9bd0'); head(p, { x: 13, y: 10, w: 5, h: 4, c: GREY, eye: '#ffd35a' }); p.px(13, 9, GREY[1]); p.px(17, 9, GREY[1]); },
  beehive(p, f) { p.rect(6, 18, 12, 2, BROWN[1]); p.rect(7, 20, 2, 1, BROWN[0]); p.rect(15, 20, 2, 1, BROWN[0]); p.rect(9, 8, 6, 10, TAN[1]); p.rect(7, 11, 10, 7, TAN[1]); p.rect(8, 9, 8, 9, TAN[1]); p.hl(9, 8, 6, TAN[2]); for (const y of [11, 14]) p.hl(7, y, 10, TAN[0]); p.rect(11, 15, 2, 3, INK); const k = f & 1; p.rect(3 + k, 9, 2, 1, '#ffd35a'); p.rect(19 - k, 6 + k, 2, 1, '#ffd35a'); },
  // ---- the wild ----
  deer(p, f) { quad(p, f, { x: 4, y: 10, w: 12, h: 5, c: TAN, leg: [BROWN[0], BROWN[1]], belly: WOOL[1], hoof: INK }); p.rect(3, 9, 2, 3, WOOL[2]); p.rect(14, 6, 2, 6, TAN[1]); head(p, { x: 14, y: 5, w: 5, h: 4, c: TAN, muz: [1, 2], nose: INK }); p.vl(14, 1, 4, BROWN[1]); p.hl(12, 2, 2, BROWN[1]); p.vl(17, 1, 4, BROWN[1]); p.hl(18, 2, 2, BROWN[1]); },
  tundra_elk(p, f) { quad(p, f, { x: 2, y: 9, w: 15, h: 7, c: BROWN, hoof: INK }); p.rect(12, 8, 5, 7, TAN[1]); p.hl(12, 8, 4, TAN[2]); head(p, { x: 15, y: 6, w: 5, h: 5, c: BROWN, muz: [2, 3], nose: INK }); p.rect(11, 2, 4, 2, BONE); p.px(11, 1, BONE); p.px(13, 1, BONE); p.vl(15, 3, 3, BONE); p.vl(18, 3, 3, BONE); p.rect(19, 2, 4, 2, BONE); p.px(20, 1, BONE); p.px(22, 1, BONE); },
  hare(p, f) { const u = f === 1 ? 1 : 0; if (f === 2) { p.hl(5, 19, 4, TAN[0]); p.hl(14, 19, 3, TAN[0]); } else { p.rect(7, 19 - u, 4, 2, TAN[0]); p.vl(14, 18 - u, 3, TAN[0]); } p.rect(7, 14 - u, 8, 5, TAN[1]); p.rect(6, 15 - u, 10, 3, TAN[1]); p.hl(7, 14 - u, 7, TAN[2]); p.rect(5, 15 - u, 2, 2, WOOL[2]); head(p, { x: 13, y: 11 - u, w: 5, h: 5, c: TAN }); p.px(18, 14 - u, PINK); p.vl(13, 6 - u, 6, TAN[1]); p.vl(15, 6 - u, 5, TAN[2]); },
  heron(p, f) { legs2(p, f, 10, 13, 14, '#a98a4a'); p.rect(6, 10, 9, 4, GREY[1]); p.rect(5, 11, 3, 4, GREY[0]); p.hl(7, 10, 8, GREY[2]); p.rect(14, 4, 2, 8, GREY[2]); p.rect(14, 3, 4, 3, GREY[2]); p.hl(12, 3, 3, INK); p.px(16, 4, INK); p.hl(18, 5, 4, '#f0b040'); },
  moor_grouse(p, f) { legs2(p, f, 11, 13, 18, TAN[0]); p.rect(8, 13, 7, 5, RUST[1]); p.rect(9, 12, 5, 6, RUST[1]); p.rect(6, 11, 3, 4, BROWN[0]); p.hl(9, 12, 5, RUST[2]); p.hl(9, 15, 3, WOOL[1]); p.hl(11, 17, 3, RUST[0]); p.rect(14, 10, 3, 4, RUST[1]); p.hl(14, 9, 3, RED); p.px(16, 11, INK); p.px(17, 12, TAN[1]); },
  hawk(p, f) { // on the wing: the near wing up, or swept down
    const up = f === 1 || f === 3;
    p.rect(3, 12, 5, 2, BROWN[0]); p.rect(7, 11, 9, 3, BROWN[1]); p.hl(9, 13, 6, WOOL[1]); p.rect(15, 9, 4, 4, BROWN[2]); p.px(17, 10, INK); p.rect(19, 11, 1, 2, '#f0b040');
    const y = (k) => (up ? 10 - k : 12 + k); for (let k = 0; k < 6; k++) { p.hl(8 - (k >> 1), y(k), 6 - (k >> 1), k === 5 ? BROWN[0] : BROWN[2]); p.px(8 - (k >> 1), y(k), BROWN[0]); }
  },
  fen_toad(p, f) { const u = f === 1 ? 1 : 0; p.rect(6, 18, 4, 3, MOSS[0]); p.rect(14, 18, 4, 3, MOSS[0]); p.rect(7, 14 - u, 10, 6, MOSS[1]); p.rect(6, 16 - u, 12, 3, MOSS[1]); p.hl(8, 14 - u, 8, MOSS[2]); p.hl(8, 19 - u, 8, WOOL[1]); p.rect(8, 12 - u, 3, 3, MOSS[1]); p.rect(14, 12 - u, 3, 3, MOSS[1]); p.px(9, 13 - u, '#ffd35a'); p.px(15, 13 - u, '#ffd35a'); p.hl(11, 17 - u, 5, MOSS[0]); },
  salt_lizard(p, f) { const st = f & 1; for (const x of [9, 14]) { p.rect(x - st, 18, 2, 2, TAN[0]); p.px(x - st - 1, 20, TAN[0]); } p.rect(7, 15, 10, 3, WOOL[1]); p.hl(8, 14, 8, WOOL[2]); p.hl(8, 17, 8, TAN[1]); p.rect(4, 16, 4, 2, WOOL[1]); p.hl(1, 17, 4, TAN[1]); head(p, { x: 16, y: 13, w: 5, h: 3, c: WOOL }); p.hl(17, 16, 3, TAN[1]); },
  mere_eel(p, f) { const u = f & 1; for (const [x, y, w] of [[2, 18 - u, 4], [5, 16 + u, 5], [9, 17 - u, 5], [13, 15 + u, 5]]) { p.rect(x, y, w, 3, TEAL[1]); p.hl(x, y, w, TEAL[2]); } p.rect(17, 13 + u, 4, 4, TEAL[1]); p.hl(17, 13 + u, 3, TEAL[2]); p.px(19, 14 + u, '#ffd35a'); },
  rock_goat(p, f) { quad(p, f, { x: 4, y: 11, w: 13, h: 6, c: GREY, hoof: INK }); p.rect(14, 9, 3, 4, GREY[1]); head(p, { x: 15, y: 7, w: 5, h: 5, c: GREY, muz: [1, 2] }); p.rect(14, 4, 4, 2, HORN); p.rect(12, 5, 2, 4, HORN); p.px(14, 9, HORN); p.vl(19, 12, 3, WOOL[1]); },
  // ---- the ones with teeth ----
  wolf(p, f, w) { const c = w ? shadeOf(GREY) : GREY; quad(p, f, { x: 4, y: 11, w: 13, h: 6, c, belly: w ? c[0] : WOOL[1], hackles: w && c[0] }); p.rect(1, 11, 4, 2, c[1]); p.rect(0, 12, 2, 4, c[1]); const y = w ? 9 : 8; p.vl(14, 10, 5, c[0]); head(p, { x: 15, y, w: 5, h: 5, c, muz: [2, 2], nose: INK, eye: w ? RED : '#ffd35a', bite: f === 3 }); p.rect(15, y - 2, 1, 2, c[1]); p.rect(18, y - 2, 1, 2, c[1]); },
  pack_wolf(p, f, w) { quad(p, f, { x: 4, y: 11, w: 13, h: 6, c: DUSK, hackles: w && DUSK[0] }); p.rect(1, 12, 4, 2, DUSK[1]); p.rect(0, 13, 2, 4, DUSK[1]); p.px(0, 16, PALE[2]); p.rect(12, 10, 4, 7, PALE[1]); p.hl(12, 10, 4, PALE[2]); head(p, { x: 15, y: 9, w: 5, h: 5, c: DUSK, muz: [2, 2], nose: INK, eye: w ? RED : '#ffd35a', bite: f === 3 }); p.px(15, 8, DUSK[1]); p.px(18, 8, DUSK[1]); },
  boar(p, f, w) { const c = w ? DARK : BROWN; quad(p, f, { x: 3, y: 10, w: 13, h: 8, c, leg: c, hackles: c[0] }); p.rect(9, 9, 6, 2, c[1]); p.vl(13, 11, 6, c[0]); head(p, { x: 14, y: 11, w: 6, h: 6, c, muz: [2, 3, PINK], eye: w ? RED : INK }); p.vl(20, 14 - (f === 3 ? 1 : 0), 2, BONE); p.px(21, 13 - (f === 3 ? 1 : 0), BONE); p.rect(14, 9, 2, 2, c[0]); p.px(2, 12, c[0]); },
  marsh_boar(p, f, w) { quad(p, f, { x: 3, y: 10, w: 13, h: 8, c: DARK, leg: MULE, belly: MULE[1], hackles: MOSS[1] }); p.rect(4, 15, 11, 2, MULE[1]); p.rect(9, 9, 6, 2, DARK[1]); p.vl(13, 11, 4, DARK[0]); head(p, { x: 14, y: 11, w: 6, h: 6, c: DARK, muz: [2, 3, MULE[2]], eye: w ? RED : '#ffd35a' }); p.vl(20, 13, 3, BONE); p.px(21, 12, BONE); p.rect(14, 9, 2, 2, DARK[0]); },
  // ---- under the ground ----
  spider(p, f, w) { const c = w ? ['#3a2338', '#6a3350', '#9a5570'] : PLUM; spider(p, f, 12, 14, 1, c); p.rect(7, 11, 8, 6, c[1]); p.rect(6, 12, 10, 4, c[1]); p.hl(8, 11, 6, c[2]); p.hl(7, 16, 8, c[0]); p.rect(14, 13, 4, 4, c[1]); p.hl(14, 13, 4, c[2]); p.px(15, 14, w ? RED : BONE); p.px(17, 14, w ? RED : BONE); if (f === 3) { p.px(16, 17, BONE); p.px(18, 17, BONE); } },
  beetle(p, f) { const st = f & 1; for (const x of [8, 11, 14]) p.vl(x + ((x >> 1) + st & 1), 18, 3, INK); p.rect(8, 12, 7, 7, TEAL[0]); p.rect(6, 14, 11, 4, TEAL[0]); p.hl(9, 12, 5, TEAL[2]); p.rect(8, 13, 4, 2, TEAL[1]); p.vl(12, 13, 5, INK); p.rect(16, 15, 3, 3, DARK[1]); p.px(18, 16, BONE); p.px(19, 13, DARK[1]); p.px(18, 14, DARK[1]); },
  ash_beetle(p, f) { const st = f & 1; for (const x of [8, 11, 14]) p.vl(x + ((x >> 1) + st & 1), 18, 3, INK); p.rect(8, 12, 7, 7, ASH[1]); p.rect(6, 14, 11, 4, ASH[1]); p.hl(9, 12, 5, ASH[2]); p.vl(12, 12, 6, '#f08a3c'); p.hl(7, 16, 4, '#d9562e'); p.rect(16, 15, 3, 3, ASH[0]); p.px(18, 16, '#ffb84e'); },
  cave_cricket(p, f) { const u = f === 1 ? 1 : 0; p.line(6, 20, 9, 13, MULE[1]); p.line(9, 13, 12, 17, MULE[1]); p.vl(12, 18, 3, MULE[0]); p.vl(16, 18, 3, MULE[0]); p.rect(8, 15 - u, 9, 4, TAN[1]); p.hl(8, 15 - u, 8, TAN[2]); p.hl(9, 18 - u, 7, TAN[0]); p.rect(16, 13 - u, 4, 4, TAN[1]); p.px(18, 14 - u, INK); p.line(19, 12 - u, 22, 8, MULE[1]); },
};
/** The cave's own animals, with the 'cave:' keys. */
const CAVE = {
  great_spider(p, f, w) { const c = w ? ['#54465c', '#8f7f92', '#c6b8c2'] : PALE; spider(p, f, 11, 14, 1, c); p.rect(5, 9, 10, 8, c[1]); p.rect(4, 11, 12, 4, c[1]); p.hl(6, 9, 8, c[2]); p.hl(5, 16, 10, c[0]); p.rect(8, 11, 4, 3, PLUM[1]); p.rect(14, 12, 5, 4, c[1]); p.hl(14, 12, 5, c[2]); p.px(16, 13, RED); p.px(18, 13, RED); if (f === 3) { p.px(16, 16, BONE); p.px(18, 16, BONE); } },
  blindfish(p, f) { const b = f === 1 ? 1 : f === 3 ? -1 : 0; p.hl(5, 19, 14, '#5397b3'); p.rect(8, 13, 8, 4, PALE[2]); p.rect(7, 14, 11, 2, PALE[2]); p.hl(8, 16, 8, PALE[1]); p.rect(5, 13 + b, 2, 4, PALE[1]); p.px(4, 12 + b, PALE[1]); p.px(4, 17 + b, PALE[1]); p.rect(11, 12, 2, 1, PALE[1]); p.px(16, 15, PINK); },
  mire_leech(p, f) { const k = f & 1; p.rect(5 + k, 17, 13 - k * 2, 3, PLUM[1]); p.rect(9, 16 - k, 6, 2, PLUM[1]); p.hl(9, 16 - k, 5, PLUM[2]); for (const x of [8, 11, 14]) p.vl(x, 17, 3, PLUM[0]); p.rect(17 - k, 16, 3, 3, PLUM[1]); p.px(19 - k, 18, RED); },
  shellback(p, f) { const st = f & 1; for (const x of [7, 10, 14, 17]) p.rect(x + (((x >> 1) + st) & 1), 18, 1, 3, MULE[0]); p.rect(7, 10, 10, 8, SHELL[1]); p.rect(5, 12, 14, 6, SHELL[1]); p.hl(8, 10, 8, SHELL[2]); p.hl(5, 17, 14, SHELL[0]); p.vl(9, 12, 5, SHELL[0]); p.vl(14, 12, 5, SHELL[0]); p.rect(19, 13 + st, 3, 4, '#c98a6c'); p.px(21, 14 + st, SHELL[0]); p.rect(2, 14 - st, 3, 3, '#c98a6c'); p.rect(17, 9, 1, 3, MULE[1]); p.px(17, 9, INK); },
  gloom_hound(p, f, w) { const c = w ? ['#4a4562', '#7a7498', '#a29dbe'] : ['#4d5068', '#7a7e98', '#a4a8bc']; quad(p, f, { x: 4, y: 12, w: 12, h: 5, c }); p.rect(1, 13, 3, 1, c[1]); p.rect(0, 14, 2, 3, c[1]); head(p, { x: 14, y: 11, w: 5, h: 4, c, muz: [2, 2], nose: INK, eye: '#fff3d0', bite: f === 3 }); p.rect(12, 8, 3, 3, c[2]); p.rect(16, 8, 2, 3, c[2]); p.rect(13, 9, 1, 2, PINK); },
  grey_bat(p, f) { const u = [0, -2, 0, 2][f & 3]; for (const d of [-1, 1]) for (let i = 0; i < 7; i++) { const x = d < 0 ? 9 - i : 14 + i, y = 9 + Math.round((u * i) / 6); p.vl(x, y, i % 3 === 2 ? 2 : i > 4 ? 2 : 4, i < 2 ? GREY[1] : GREY[0]); } p.rect(10, 8, 4, 5, GREY[1]); p.px(10, 7, GREY[1]); p.px(13, 7, GREY[1]); p.px(11, 9, BONE); p.px(13, 9, BONE); },
};
/** Paint an animal into a 24 x 24 cell. wild: a hostile one. */
export function paintAnimal(p, kind, f, wild = false) { (ANIMALS[kind] || CAVE[kind] || ANIMALS.wolf)(p, f, wild); }
/** The spider's body and legs at scale s, for the big one (foes.js). */
export const spiderLegs = spider;

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const SMALL = new Set(['hen', 'hare', 'beetle', 'heron', 'ash_beetle', 'mere_eel', 'moor_grouse', 'fen_toad', 'cave_cricket', 'salt_lizard', 'hawk', 'cat', 'beehive', 'mire_leech', 'grey_bat']), LARGE = new Set(['ox', 'longhorn', 'tundra_elk', 'mule', 'steppe_pony', 'sheep', 'shellback', 'great_spider']);
/** The cave animals the map itself holds; the other names of CAVE only answer to caveAnimalSprite. */
const ON_MAP = new Set(['gloom_hound', 'grey_bat']);
function sprite(name, k, frame, flip) {
  const f = frame & 3, key = skey(name, f * 2 + (flip ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  return bake(key, 24, 24, 12, 20, (p) => {
    if (flip) { p.g.translate(24, 0); p.g.scale(-1, 1); }
    paintAnimal(p, k, f);
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => { if (k !== 'blindfish') p.shadow(12, 21, SMALL.has(k) ? 4 : LARGE.has(k) ? 8 : 6, 1.2, 8); } });
}
export function animalSprite(kind, frame = 0, flip = false) {
  if (ON_MAP.has(kind)) return caveAnimalSprite(kind, frame, flip);
  const k = own(ANIMALS, kind) ? kind : 'wolf';
  return sprite(k, k, frame, flip);
}
export function caveAnimalSprite(kind, frame = 0, flip = false) { const k = own(CAVE, kind) ? kind : 'great_spider'; return sprite(`cave:${k}`, k, frame, flip); }
export const animalDrawn = (kind) => own(ANIMALS, kind) || ON_MAP.has(kind);
/** A trader's wagon: a bed on two wheels, a pale hood with a gold band, the ox in the shafts. frame 0 standing, 1-2 on the road. */
export function wagonSprite(frame = 0, flip = false) {
  const f = frame % 3, key = skey('wagon', f * 2 + (flip ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  return bake(key, 48, 24, 24, 15, (p) => {
    if (flip) { p.g.translate(48, 0); p.g.scale(-1, 1); }
    ANIMALS.ox(new Px(p.g, 24, 0), f);
    p.rect(20, 14, 8, 1, BROWN[2]); p.rect(2, 13, 20, 3, BROWN[1]); p.hl(2, 13, 20, BROWN[2]); p.hl(2, 15, 20, BROWN[0]);
    p.rect(4, 3, 16, 10, WOOL[1]); p.rect(3, 5, 18, 8, WOOL[1]); p.hl(4, 3, 16, WOOL[2]); for (const x of [7, 16]) p.vl(x, 4, 9, WOOL[0]); p.rect(11, 3, 2, 10, '#f0b040'); p.vl(20, 6, 7, DARK[1]);
    for (const x of [4, 15]) { p.rect(x + 1, 15, 4, 6, BROWN[0]); p.rect(x, 16, 6, 4, BROWN[0]); p.rect(x + 1, 16, 4, 4, BROWN[2]); p.rect(x + 2 + (f === 1 ? 1 : 0), 16, 1, 4, BROWN[0]); p.hl(x + 1, 17 + (f === 2 ? 1 : 0), 4, BROWN[0]); }
    if (flip) p.g.setTransform(1, 0, 0, 1, 0, 0);
  }, { after: (p) => p.shadow(24, 21, 21, 1.4, 8) });
}
