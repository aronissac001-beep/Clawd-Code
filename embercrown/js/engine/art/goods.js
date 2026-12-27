// v0.11.0 MART: a picture of its own for every item kind that still showed the plain heap of stones (owner MART). Keys
// item.<id> on the base 'good5', drawn by key; keys.js registers them from GOOD_ITEM_KEYS and index.js merges GOOD_PARTS.
//
// Pure (no DOM at import). Colours come only from palette.js; bake() adds the 1 px ink outline. A piece made of a material takes
// the stack's ramp (o.r, o.mat), loose goods grow with the stack (o.n, 0 a few to 3 full), and a gem has a shape and a colour of
// its own for each of the six kinds, rough and cut. Every kind reads apart by outline first (tools/tests/modern-art.test.mjs).

import { PAL as P, RAMP, ORE_KEY } from './palette.js';
import { KIN, pic } from './kindled.js';   // the Kindled look
import { matR, shadow, blade, hilt, haft, helmShape, coat, bottle, jug, plate, book, bricks, sack, ringShape } from './items2.js';

const IRON = RAMP.iron, STEEL = RAMP.steel, WOOD = RAMP.wood, DARK = RAMP.darkwood, GOLD = RAMP.gold;
const LEATHER = Object.freeze([P.umber0, P.umber1, P.umber2, P.umber3]);
const CLOTH = Object.freeze([P.stone0, P.stone1, P.sand, P.bone]);
const FUR = Object.freeze([P.umber1, P.umber2, P.umber3, P.sand]);
const BONE = Object.freeze([P.stone1, P.sand, P.bone, P.bone]);
const CLAY = Object.freeze([P.umber1, P.umber3, P.tan, P.sand]);
const GLASS = Object.freeze([P.water, P.shallow, P.mist, P.bone]);
const STONE = RAMP.granite;
const GREEN = RAMP.grass;
const COAT2 = Object.freeze([P.deep, P.water, P.shallow, P.mist]);

// ---- shapes ----------------------------------------------------------------------------------------------------------
/** The first k of a list of places, k growing with the stack: 3, then up to all of them. */
const some = (o, list) => list.slice(0, Math.max(3, Math.ceil((list.length * ((o.n | 0) + 1)) / 4)));
/** A low heap, 2w px across and h high, with the light on its left shoulder. */
function heap(p, r, w = 6, h = 6, y = 13) {
  for (let i = 0; i < h; i++) { const hw = Math.round(w * Math.sqrt(1 - (i / h) * (i / h))); p.hl(8 - hw, y - i, hw * 2, i === 0 ? r[0] : r[1]); p.hl(8 - hw + 1, y - i, Math.max(1, hw - 2), i === 0 ? r[1] : r[2]); }
  p.px(6, y - h + 2, r[3]); p.px(5, y - h + 3, r[3]);
}
/** A lying bundle of stalks tied in the middle. */
function sheaf(p, r, tie = P.umber1, head = null) {
  for (let i = 0; i < 6; i++) { p.line(3 + i, 13 - (i & 1), 6 + i, 4 + ((i * 2) % 3), r[i % 3 + 1]); if (head) { p.px(6 + i, 3 + ((i * 2) % 3), head); p.px(7 + i, 4 + ((i * 2) % 3), head); } }
  p.hl(4, 9, 8, tie); p.hl(4, 10, 8, tie);
}
/** A folded pile of cloth or skins: n folds. */
function folds(p, r, n = 3, x = 2, w = 12) { for (let i = 0; i < n; i++) { const y = 11 - i * 3; p.rect(x + (i & 1), y, w - (i & 1), 3, r[1]); p.hl(x + (i & 1), y, w - (i & 1), r[3]); p.hl(x + (i & 1), y + 2, w - (i & 1), r[0]); p.px(x + w - 1, y + 1, r[2]); } }
/** A roll seen from its end. */
function roll(p, r, x = 2, w = 12) { p.rect(x, 7, w, 6, r[1]); p.hl(x, 7, w, r[3]); p.hl(x, 8, w, r[2]); p.hl(x, 12, w, r[0]); p.disc(x + w - 1, 10, 3, r[2]); p.ring(x + w - 2, 9, 2, r[0]); p.px(x + w - 2, 9, r[0]); }
/** A lidded barrel, standing. */
function cask(p, r = WOOD, hoop = IRON, x = 3, y = 3, w = 10, h = 11) {
  p.rect(x, y, w, h, r[1]); p.rect(x - 1, y + 3, w + 2, h - 6, r[1]); p.vl(x + 1, y, h, r[2]); p.vl(x + 2, y + 1, h - 2, r[3]); p.vl(x + w - 2, y + 1, h - 1, r[0]);
  p.hl(x, y + 2, w, hoop[2]); p.hl(x, y + h - 3, w, hoop[1]); p.ellipse(x + w / 2, y, w / 2, 1.5, r[2]);
}
/** A round-bellied pot. */
function pot(p, r, lid = null) { p.ellipse(8, 9.5, 5.5, 4.5, r[1]); p.ellipse(6.5, 8.5, 3, 3, r[2]); p.px(5, 7, r[3]); p.rect(5, 3, 6, 3, r[1]); p.hl(4, 3, 8, r[2]); p.hl(5, 13, 6, r[0]); if (lid) { p.hl(4, 2, 8, lid); p.hl(6, 1, 4, lid); } }
/** A fish: length l, belly h, colours [back, side, belly], tail size t; spots or bars; a long snout. */
function fishShape(p, c, l, h, t = 2, o = {}) {
  const x0 = 8 - (l >> 1), cy = 9;
  for (let i = 0; i < l; i++) { const f = Math.sin(((i + 0.8) / (l + 0.6)) * Math.PI), hh = Math.max(1, Math.round(h * f)); p.vl(x0 + i, cy - (hh >> 1), hh, c[1]); p.px(x0 + i, cy - (hh >> 1), c[0]); if (hh > 2) p.px(x0 + i, cy + ((hh - 1) >> 1), c[2]); }
  for (let i = 0; i <= t; i++) { p.vl(x0 + l + i, cy - i, i * 2 + 1, i === t ? c[0] : c[1]); } if (t > 1) p.px(x0 + l + t, cy, c[1]);
  if (o.fin) { p.hl(x0 + (l >> 1) - 1, cy - (h >> 1) - 1, 3, o.fin); p.px(x0 + (l >> 1) + 1, cy - (h >> 1) - 2, o.fin); p.px(x0 + (l >> 1), cy + (h >> 1) + 1, o.fin); }
  if (o.bars) for (let i = 3; i < l - 1; i += 2) p.vl(x0 + i, cy - (h >> 1) + 1, Math.max(1, h - 2), o.bars);
  if (o.dots) for (let i = 3; i < l - 1; i += 2) p.px(x0 + i, cy - 1 + (i & 2 ? 1 : 0), o.dots);
  if (o.eye !== false) p.px(x0 + 1, cy - 1, P.ink);
  if (o.eye) p.px(x0 + 1, cy - 1, o.eye);
}
/** A long body in waves, w px thick. */
function wave(p, c, w = 2, n = 13, dots = null) { for (let i = 0; i < n; i++) { const y = 9 + Math.round(Math.sin(i * 0.75) * 2.4), x = 8 - (n >> 1) + i; p.vl(x, y, i > n - 3 ? 1 : w, c[1]); p.px(x, y, c[0]); if (w > 2) p.px(x, y + w - 1, c[2]); if (dots && i % 3 === 1) p.px(x, y + 1, dots); } p.px(8 - (n >> 1), 9, P.ink); }
/** A chair or bed frame packed for hauling keeps its own outline: legs under a top. */
const legs = (p, xs, y, h, r) => { for (const x of xs) p.vl(x, y, h, r[0]); };
function top(p, x, y, w, h, r) { p.rect(x, y, w, h, r[1]); p.hl(x, y, w, r[3]); p.hl(x, y + h - 1, w, r[0]); }
/** A bed: head at the top; w wide. */
function bed(p, r, w, blanket, y0 = 2) { const x = 8 - (w >> 1); p.rect(x, y0, w, 13 - y0, r[1]); p.hl(x, y0, w, r[3]); p.hl(x, y0 + 1, w, r[2]); p.rect(x + 1, y0 + 2, w - 2, 9 - y0 + 1, P.bone); p.rect(x + 1, y0 + 5, w - 2, 7 - y0 + 1, blanket[1]); p.hl(x + 1, y0 + 5, w - 2, blanket[3]); p.vl(x, y0 + 2, 11 - y0, r[2]); p.vl(x + w - 1, y0 + 2, 11 - y0, r[0]); }
/** Gem looks: rough and cut, by kind. c = ORE_KEY row (x outline, b body, h light, t accent). */
const gemC = (o) => ORE_KEY[o && o.mat] || ORE_KEY.amber;
const poly = (p, rows, x, y, c) => { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const k = rows[j][i]; if (k !== '.') p.px(x + i, y + j, c[k]); } };
const ROUGH = Object.freeze({
  amber: ['..bhb...', '.bhhbb..', 'bhtbbbb.', 'bhbbbtbb', 'bbbttbbb', '.bbbbbbx', '..xbbbx.'],
  garnet: ['...hh...', '.hhbbhb.', 'hhbbbbbb', 'hbbtbbbx', 'bbbbbbbx', '.bbbbxx.', '..xxxx..'],
  sapphire: ['..h.....', '.hhb..h.', '.hbb.hhb', '.hbbxhbb', 'thbbxhbb', 'thbbxhbx', 'bbbbbbbx'],
  emerald: ['.hhhhhh.', 'hhbbbbbx', 'hbbbbtbx', 'hbtbbbbx', 'hbbbbbbx', 'bbbbbbxx', '.xxxxxx.'],
  ruby: ['...h....', '..hhb.h.', '..hbbhhb', 'h.hbbhbb', 'hbhbbxbb', 'hbbtbbbx', 'xbbbbxxx'],
  heartstone: ['.hh..hh.', 'hhbbhbbb', 'hbbbbtbb', 'hbbtbbbx', '.bbbbbx.', '..bbbx..', '...xx...'],
});
const CUT = Object.freeze({
  amber: ['..hhhh..', '.hhttbb.', 'hhtbbbbx', 'htbbbbbx', 'hbbbbbbx', '.bbbbbx.', '..xxxx..'],
  garnet: ['..hhhh..', '.hbtbbb.', 'hbthtbbx', 'btbtbtbx', 'hbtbtbbx', '.bbtbbx.', '..xxxx..'],
  sapphire: ['...hh...', '...hb...', '..htbb..', '.htbbbx.', '.hbtbbx.', '.bbbtbx.', '..xxxx..'],
  emerald: ['.hhhhhh.', 'hhttttbb', 'htbbbbtx', 'htbbbbtx', 'htbbbbtx', 'bbttttxx', '.xxxxxx.'],
  ruby: ['.hhhhhh.', 'hhtbbtbb', 'hbbttbbx', '.hbttbx.', '..hbbx..', '...bx...', '...x....'],
  heartstone: ['.hh..hh.', 'htthhttb', 'htbttbtb', '.htbbtx.', '..htbx..', '...bx...', '...x....'],
});
/** A cut or rough stone with a little setting under it, so a stack of one is still seen. */
function gemPic(p, o, set, chips) {
  const c = gemC(o), rows = set[o && o.mat] || set.amber, n = o.n | 0;
  shadow(p); poly(p, rows, 4, 5, c);
  for (const [x, y] of [[1, 11], [12, 11], [11, 3]].slice(0, n)) { p.rect(x, y, chips ? 3 : 2, 2, c.b); p.px(x, y, c.h); p.px(x + 1, y + 1, c.x); }
}

// ---- painters by item id ---------------------------------------------------------------------------------------------
export const GOOD_ART = {
  // Raw goods
  charcoal: (p, o) => { shadow(p, 8, 6); for (const [x, y, w] of some(o, [[3, 11, 5], [8, 10, 5], [5, 8, 5], [2, 9, 4], [9, 7, 4], [6, 5, 4]])) { p.rect(x, y, w, 3, P.slate0); p.hl(x, y, w, P.slate2); p.rect(x + w - 1, y, 1, 3, P.slate1); p.px(x + w - 1, y + 1, P.ember1); } },
  clay: (p, o) => { shadow(p, 8, 6); const r = [P.umber2, P.umber3, P.tan, P.sand]; for (const [x, y] of some(o, [[2, 10], [8, 10], [5, 6], [1, 7]])) { p.rect(x, y, 6, 4, r[1]); p.hl(x, y, 6, r[3]); p.vl(x, y, 4, r[2]); p.hl(x, y + 3, 6, r[0]); p.px(x + 2, y + 2, r[0]); p.px(x + 4, y + 1, r[2]); } },
  sand: (p, o) => { shadow(p, 8, 6); heap(p, [P.umber3, P.tan, P.sand, P.bone], 5 + ((o.n | 0) > 1 ? 1 : 0), 4 + (o.n | 0)); for (const [x, y] of [[5, 12], [9, 11], [11, 12], [7, 10]]) p.px(x, y, P.umber3); },
  gem: (p, o) => gemPic(p, o, ROUGH, true),
  cutgem: (p, o) => gemPic(p, o, CUT, false),
  hide: (p) => { shadow(p, 8, 6); const r = LEATHER; p.rect(4, 4, 8, 8, r[2]); p.rect(3, 6, 10, 4, r[2]); for (const [x, y] of [[2, 3], [11, 3], [2, 11], [11, 11]]) p.rect(x, y, 3, 2, r[2]); p.rect(7, 2, 2, 2, r[2]); p.vl(8, 5, 6, r[1]); p.dither(5, 5, 6, 6, r[3], 5); p.hl(4, 4, 7, r[3]); },
  pelt: (p) => { shadow(p, 8, 6); const r = FUR; p.ellipse(8, 8, 5, 5, r[1]); for (const [x, y] of [[2, 4], [12, 4], [2, 11], [12, 11]]) p.rect(x, y, 3, 2, r[1]); p.ellipse(8, 7.5, 3.4, 3.8, r[2]); p.vl(8, 3, 9, r[0]); p.rect(7, 12, 2, 3, r[2]); p.px(7, 14, P.bone); for (let y = 4; y < 12; y += 2) { p.px(3 + (y & 2), y, r[3]); p.px(11, y + 1, r[3]); } },
  bone: (p, o) => { shadow(p, 8, 6); for (const [x, y, d] of some(o, [[2, 9, 0], [5, 4, 1], [8, 9, 0], [3, 6, 1]])) { if (d) { p.line(x, y, x + 6, y + 4, BONE[2]); p.line(x, y + 1, x + 6, y + 5, BONE[1]); p.px(x - 1, y, BONE[3]); p.px(x, y - 1, BONE[3]); p.px(x + 7, y + 4, BONE[3]); p.px(x + 6, y + 6, BONE[1]); } else { p.rect(x, y + 1, 7, 2, BONE[2]); p.hl(x, y + 2, 7, BONE[0]); p.rect(x - 1, y, 2, 2, BONE[3]); p.rect(x - 1, y + 2, 2, 2, BONE[1]); p.rect(x + 6, y, 2, 2, BONE[3]); p.rect(x + 6, y + 2, 2, 2, BONE[1]); } } },
  tallow: (p) => { shadow(p, 8, 6); p.rect(2, 7, 12, 6, P.bone); p.hl(2, 12, 12, P.sand); p.hl(3, 6, 10, P.bone); p.vl(8, 7, 6, P.sand); p.hl(2, 9, 12, P.sand); p.ellipse(8, 5, 3, 1.5, P.sand); p.px(6, 5, P.bone); p.px(4, 8, P.bone); },
  beeswax: (p) => { shadow(p, 8, 6); for (const [x, y] of [[2, 9], [8, 9], [5, 5]]) { p.rect(x + 1, y, 5, 5, P.gold); p.rect(x, y + 1, 7, 3, P.gold); p.hl(x + 1, y, 5, P.flame); p.hl(x + 1, y + 4, 5, P.tan); p.px(x + 3, y + 2, P.orange); } },
  hay: (p) => { shadow(p, 8, 6); heap(p, [P.umber3, P.tan, P.gold, P.flame], 7, 8); for (const [a, b, c, d] of [[2, 10, 6, 6], [5, 12, 10, 9], [9, 6, 13, 11], [7, 4, 10, 3], [3, 7, 1, 8], [12, 8, 15, 7]]) p.line(a, b, c, d, P.flame); p.line(4, 12, 9, 6, P.umber3); },
  wool: (p, o) => { shadow(p, 8, 6); for (const [x, y] of some(o, [[5, 10], [11, 10], [8, 6], [4, 7], [12, 7]])) { p.disc(x, y, 3, P.bone); p.px(x + 1, y + 2, P.mist); p.px(x + 2, y + 1, P.mist); p.ring(x, y, 1, P.mist); } },
  flax: (p) => { shadow(p); sheaf(p, [P.moss1, P.moss2, P.moss3, P.tan], P.umber1, P.shallow); },
  herbs: (p) => { shadow(p); for (const [x, t] of [[4, 3], [7, 2], [10, 4]]) { p.line(8, 12, x + 1, t, P.moss1); for (let k = 0; k < 4; k++) { const yy = t + k * 2, xx = Math.round(x + 1 + ((8 - x - 1) * (yy - t)) / (12 - t)); p.px(xx - 1, yy, P.moss3); p.px(xx + 1, yy + 1, P.moss2); p.px(xx - 2, yy + 1, P.moss2); } } for (const [x, y] of [[5, 2], [8, 1], [11, 3]]) p.px(x, y, P.violet); p.rect(6, 11, 5, 2, P.danger); p.px(5, 13, P.danger); p.px(11, 13, P.danger); p.vl(8, 13, 2, P.moss1); },
  grain: (p) => { shadow(p); sheaf(p, [P.umber3, P.tan, P.gold, P.sand], P.umber1, P.flame); for (const [x, y] of [[5, 3], [8, 2], [11, 3], [12, 5]]) { p.rect(x, y, 2, 3, P.gold); p.px(x, y, P.flame); } },
  greens: (p) => { shadow(p); p.ellipse(8, 9, 6, 4.5, P.moss2); p.ellipse(8, 8, 4.2, 3.4, P.moss3); p.ellipse(8, 8, 2, 1.8, P.sand); for (const [a, b, c, d] of [[8, 9, 3, 11], [8, 9, 13, 11], [8, 7, 4, 5], [8, 7, 12, 5]]) p.line(a, b, c, d, P.moss1); p.px(2, 7, P.moss3); p.px(13, 8, P.moss3); },
  apple: (p, o) => { shadow(p); for (const [x, y] of some(o, [[5, 10], [11, 10], [8, 6]])) { p.disc(x, y, 3, P.danger); p.px(x - 1, y - 2, P.peach); p.px(x - 2, y - 1, P.orange); p.vl(x, y - 4, 2, P.umber2); p.px(x + 1, y - 4, P.moss3); p.hl(x - 1, y + 2, 3, P.ember1); } },
  glowcap: (p) => { shadow(p); for (const [x, y, s] of [[8, 5, 4], [3, 9, 2], [13, 9, 2]]) { p.rect(x - 1, y + 1, 2, 13 - y, P.mist); p.ellipse(x, y, s, s * 0.7, P.teal); p.px(x - 1, y - 1, P.bone); p.px(x + 1, y, P.bone); p.hl(x - s + 1, y + 1, s * 2 - 2, P.water); } },
  dimroot: (p) => { shadow(p); const c = [P.plum0, P.plum1, P.rose]; p.ellipse(8, 9, 4, 3.4, c[1]); p.ellipse(7, 8, 2.2, 1.8, c[2]); p.line(8, 12, 6, 15, c[1]); p.line(10, 12, 12, 14, c[0]); p.line(4, 10, 2, 12, c[0]); p.hl(5, 10, 6, c[0]); for (const [a, b] of [[4, 2], [8, 1], [12, 3]]) { p.line(8, 6, a, b, P.slate2); p.px(a, b, P.mist); p.px(a + 1, b, P.mist); } },
  fish: (p) => { shadow(p, 8, 6); fishShape(p, [P.water, P.shallow, P.bone], 10, 6, 3, { fin: P.water }); },
  milk: (p) => { shadow(p); p.rect(4, 5, 8, 9, STEEL[1]); p.vl(5, 5, 9, STEEL[2]); p.vl(6, 6, 7, STEEL[3]); p.vl(11, 6, 8, STEEL[0]); p.rect(6, 2, 4, 3, STEEL[1]); p.hl(5, 2, 6, STEEL[3]); p.hl(6, 3, 4, P.bone); p.ring(12, 6, 2, STEEL[0]); p.hl(4, 10, 8, STEEL[0]); p.px(7, 4, P.bone); p.px(6, 13, P.bone); p.hl(2, 14, 4, P.bone); },
  honey: (p) => { shadow(p); p.rect(3, 6, 10, 8, P.gold); p.rect(4, 5, 8, 1, P.orange); p.vl(3, 6, 8, P.flame); p.px(5, 8, P.bone); p.px(5, 9, P.bone); p.vl(12, 7, 7, P.tan); p.rect(4, 2, 8, 3, CLOTH[2]); p.hl(3, 4, 10, P.umber2); p.hl(5, 1, 6, CLOTH[3]); p.rect(6, 9, 4, 3, P.bone); p.px(7, 10, P.umber2); p.px(8, 10, P.gold); p.px(9, 10, P.umber2); },
  honeycomb: (p) => { shadow(p, 8, 6); for (const [x, y] of [[2, 3], [6, 3], [10, 3], [4, 6], [8, 6], [2, 9], [6, 9], [10, 9]]) { p.rect(x, y, 4, 4, P.gold); p.rect(x + 1, y + 1, 2, 2, (x + y) & 2 ? P.umber3 : P.orange); p.px(x, y, P.flame); } p.vl(7, 13, 2, P.gold); p.px(7, 15, P.flame); },
  silk: (p) => { shadow(p); p.rect(4, 3, 8, 2, WOOD[2]); p.rect(4, 12, 8, 2, WOOD[1]); p.rect(5, 5, 6, 7, P.mist); for (let y = 5; y < 12; y += 2) { p.hl(5, y, 6, P.bone); p.px(10, y + 1, P.violet); } p.line(11, 8, 15, 12, P.bone); },
  shell: (p, o) => { shadow(p, 8, 6); const r = [P.umber1, P.moss1, P.moss2, P.sand]; for (const [x, y] of some(o, [[5, 9], [11, 10], [8, 5]])) { p.ellipse(x, y, 4, 3, r[1]); p.ellipse(x - 0.5, y - 0.6, 2.8, 1.8, r[2]); p.hl(x - 3, y + 2, 6, r[0]); p.vl(x, y - 2, 4, r[0]); p.px(x - 2, y - 1, r[3]); } },
  woad: (p) => { shadow(p); sheaf(p, [P.moss0, P.leaf, P.moss2, P.water], P.umber1); for (const [x, y] of [[4, 4], [7, 2], [10, 4], [12, 3]]) { p.ellipse(x, y, 1.6, 2.4, P.water); p.px(x - 1, y - 1, P.shallow); } },
  madder: (p) => { shadow(p); for (const [a, b] of [[3, 13], [6, 14], [10, 14], [13, 12]]) { p.line(8, 6, a, b, P.ember1); p.line(9, 6, a + 1, b, P.danger); } p.rect(6, 4, 5, 3, P.ember1); p.hl(6, 4, 5, P.orange); for (const [x, y] of [[5, 2], [8, 1], [11, 2]]) { p.vl(x, y, 3, P.moss2); p.px(x - 1, y, P.moss3); p.px(x + 1, y + 1, P.moss3); } },
  ash: (p) => { shadow(p, 8, 6); heap(p, [P.slate1, P.slate2, P.slate3, P.mist], 7, 4); for (const [x, y] of [[4, 12], [10, 11], [7, 10]]) p.px(x, y, P.ink); p.px(9, 12, P.ember1); p.px(12, 8, P.slate3); p.px(3, 7, P.slate3); },
  embersalts: (p) => { shadow(p, 8, 6); for (const [x, y, h] of [[3, 7, 6], [6, 4, 9], [10, 6, 7], [13, 9, 4]]) { p.rect(x - 1, y + 1, 3, h, P.ember1); p.vl(x - 1, y + 1, h, P.orange); p.px(x, y, P.gold); p.px(x, y + 1, P.flame); } p.hl(2, 13, 12, P.ember0); },
  salt: (p, o) => { shadow(p, 8, 6); heap(p, [P.slate3, P.mist, P.bone, P.bone], 5 + ((o.n | 0) > 1 ? 1 : 0), 4 + (o.n | 0)); p.rect(3, 9, 3, 3, P.bone); p.px(5, 11, P.slate3); p.rect(9, 10, 3, 3, P.bone); p.px(11, 12, P.slate3); p.px(9, 10, P.frost); p.px(6, 7, P.shallow); p.px(10, 8, P.shallow); p.rect(13, 12, 2, 2, P.bone); p.rect(1, 12, 2, 2, P.bone); },
  // Building goods and parts
  brick: (p) => { shadow(p); bricks(p, [P.ember0, P.umber3, P.tan, P.sand]); p.rect(6, 1, 6, 3, P.ember1); p.hl(6, 1, 6, P.orange); p.hl(6, 3, 6, P.ember0); },
  cloth: (p) => { // two folded bolts
    const a = KIN.linen; shadow(p, 8, 6); for (const [y, r] of [[9, KIN.blue], [5, a]]) { p.rect(2, y - 1, 12, 6, P.ink); p.rect(3, y, 10, 4, r[2]); p.hl(3, y, 10, r[3]); p.hl(3, y + 3, 10, r[1]); p.vl(12, y, 4, r[1]); }
  },
  leather: (p, o) => { const r = matR(o, LEATHER); shadow(p, 8, 6); folds(p, r, 3); p.vl(5, 5, 9, P.umber0); p.px(5, 5, P.gold); },
  glass: (p) => { shadow(p); for (const [x, y] of [[2, 4], [5, 3], [8, 2]]) { p.rect(x, y, 6, 10, P.shallow); p.vl(x, y, 10, P.mist); p.hl(x, y, 6, P.bone); p.line(x + 1, y + 6, x + 4, y + 2, P.bone); p.vl(x + 5, y + 1, 9, P.water); } },
  ironbands: (p) => { shadow(p, 8, 6); p.ellipse(8, 6, 6, 3, IRON[2]); p.ellipse(8, 6, 4.5, 1.8, P.ink); p.rect(2, 6, 2, 5, IRON[2]); p.rect(12, 6, 2, 5, IRON[1]); p.ellipse(8, 11, 6, 3, IRON[1]); p.ellipse(8, 10, 4.5, 2, P.ink); p.hl(4, 13, 8, IRON[3]); p.px(3, 8, IRON[3]); p.px(12, 8, P.mist); },
  jar: (p) => { shadow(p); p.rect(4, 5, 8, 9, CLAY[1]); p.vl(4, 5, 9, CLAY[2]); p.vl(5, 6, 7, CLAY[3]); p.vl(11, 6, 8, CLAY[0]); p.rect(5, 2, 6, 3, CLAY[2]); p.hl(4, 2, 8, CLAY[3]); p.hl(4, 9, 8, P.umber1); p.hl(4, 13, 8, CLAY[0]); p.rect(6, 3, 4, 1, P.umber0); },
  candle: (p) => { shadow(p); for (const [x, h] of [[4, 7], [8, 10], [12, 6]]) { p.rect(x - 1, 14 - h, 3, h, P.bone); p.vl(x + 1, 15 - h, h - 1, P.sand); p.px(x, 13 - h, P.ink); p.px(x, 12 - h, P.gold); } p.hl(3, 9, 11, P.danger); },
  millstone: (p, o) => { const r = matR(o, STONE); shadow(p, 8, 6); p.disc(8, 8, 6.4, r[1]); p.disc(7.4, 7.4, 5.2, r[2]); for (const a of [0, 1, 2, 3, 4, 5]) p.line(8, 8, Math.round(8 + Math.cos(a * 1.047) * 5), Math.round(8 + Math.sin(a * 1.047) * 5), r[0]); p.disc(8.5, 8.5, 1.8, P.ink); p.hl(5, 3, 4, r[3]); },
  carpetkit: (p, o) => { const r = matR(o, RAMP.red); shadow(p, 8, 6); roll(p, r, 1, 12); for (let x = 2; x < 11; x += 3) { p.px(x, 9, P.gold); p.px(x + 1, 10, P.gold); p.px(x, 11, P.gold); } p.hl(1, 6, 10, P.umber1); },
  stave: (p) => { // five barrel staves standing in a bundle, two hoops of cord round them
    const w = KIN.wood; shadow(p, 8, 5);
    for (const [x, y] of [[2, 4], [5, 2], [8, 3], [11, 5]]) { p.rect(x, y, 3, 13 - y, w[2]); p.vl(x, y, 13 - y, w[3]); p.vl(x + 2, y, 13 - y, w[1]); p.hl(x, y, 3, w[3]); }
    for (const y of [7, 11]) p.hl(2, y, 12, KIN.walnut[0]);
  },
  hoop: (p) => { shadow(p, 8, 6); for (const [x, y, r] of [[6, 7, 4], [9, 9, 4]]) { p.ring(x, y, r, IRON[3]); p.ring(x, y, r - 1, IRON[1]); } p.rect(9, 12, 2, 2, IRON[3]); },
  barrel: (p) => { shadow(p, 8, 6); p.rect(3, 3, 10, 11, KIN.wood[1]); p.rect(4, 3, 3, 11, KIN.wood[2]); p.vl(4, 4, 9, KIN.wood[3]); p.vl(12, 3, 11, KIN.wood[0]); p.rect(3, 2, 10, 2, KIN.wood[3]); for (const y of [5, 10]) { p.hl(3, y, 10, IRON[3]); p.hl(3, y + 1, 10, IRON[1]); } },
  strings: (p) => { shadow(p, 8, 6); for (const [x, y] of [[5, 8], [10, 9]]) { p.ring(x, y, 4, P.bone); p.ring(x, y, 3, P.sand); p.ring(x, y, 2, P.bone); p.hl(x - 1, y - 4, 3, P.danger); } p.line(13, 12, 15, 14, P.bone); },
  lens: (p) => { shadow(p); p.disc(8, 7, 5.4, GOLD[1]); p.disc(8, 7, 4.2, P.shallow); p.disc(7, 6, 2.4, P.mist); p.px(6, 5, P.bone); p.px(7, 4, P.bone); p.line(5, 3, 4, 4, GOLD[3]); p.line(12, 11, 14, 14, WOOD[2]); p.line(11, 11, 13, 14, WOOD[1]); },
  keystone: (p, o) => { const r = matR(o, STONE); shadow(p, 8, 6); for (let y = 3; y < 13; y++) { const hw = 6 - ((y - 3) >> 2); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[2]); p.px(7 + hw, y, r[0]); } p.hl(2, 3, 12, r[3]); p.hl(5, 13, 6, r[0]); p.disc(8, 8, 1.6, r[0]); p.px(7, 7, r[3]); },
  lime: (p) => { shadow(p, 8, 6); sack(p, [P.stone1, P.mist, P.bone, P.bone], P.umber2); p.rect(6, 2, 4, 2, P.bone); p.rect(2, 11, 3, 3, P.bone); p.px(4, 13, P.slate3); p.px(12, 13, P.bone); p.px(13, 12, P.bone); p.px(7, 10, P.slate3); },
  potash: (p) => { shadow(p, 8, 6); p.rect(3, 6, 10, 8, IRON[1]); p.hl(2, 6, 12, IRON[3]); p.vl(3, 7, 6, IRON[2]); p.ellipse(8, 5.5, 5, 2, P.bone); p.ellipse(8, 4.5, 3, 1.4, P.bone); p.px(10, 6, P.slate3); p.rect(4, 14, 2, 1, IRON[0]); p.rect(10, 14, 2, 1, IRON[0]); },
  pulp: (p) => { shadow(p, 8, 6); p.rect(1, 7, 14, 6, WOOD[1]); p.hl(1, 7, 14, WOOD[3]); p.hl(1, 12, 14, WOOD[0]); p.rect(2, 5, 12, 3, P.mist); for (const [x, y] of [[3, 5], [6, 6], [9, 5], [12, 6]]) p.px(x, y, P.bone); p.hl(3, 4, 5, P.mist); p.line(10, 1, 13, 6, WOOD[2]); p.px(4, 9, P.mist); p.px(4, 10, P.mist); },
  paper: (p) => { shadow(p, 8, 6); for (let i = 3; i >= 0; i--) { p.rect(2 + i, 9 - i * 2, 10, 5, P.bone); p.hl(2 + i, 13 - i * 2, 10, P.mist); p.vl(11 + i, 9 - i * 2, 5, P.slate3); } p.px(3, 9, P.bone); },
  ink: (p) => { shadow(p); p.rect(3, 8, 8, 6, P.slate0); p.hl(3, 8, 8, P.slate2); p.vl(3, 8, 6, P.slate1); p.rect(5, 6, 4, 2, P.slate1); p.hl(5, 6, 4, P.slate3); p.line(8, 6, 14, 0, P.bone); p.line(9, 6, 15, 1, P.mist); p.px(12, 3, P.slate3); p.px(5, 11, P.shallow); },
  bolt: (p) => { shadow(p, 8, 5); for (const [x, y] of [[3, 12], [5, 13], [7, 14]]) { p.line(x, y, x + 6, y - 9, WOOD[2]); p.px(x + 6, y - 10, P.mist); p.px(x + 7, y - 10, P.slate3); p.px(x + 7, y - 9, P.slate3); p.px(x - 1, y - 1, P.danger); p.px(x + 1, y, P.danger); } p.line(3, 8, 11, 10, LEATHER[1]); },
  rushlight: (p) => { shadow(p); p.rect(6, 9, 4, 5, IRON[1]); p.hl(4, 13, 8, IRON[2]); p.hl(6, 9, 4, IRON[3]); p.line(7, 9, 12, 2, P.tan); p.line(8, 9, 13, 2, P.umber3); p.px(13, 1, P.flame); p.px(13, 0, P.gold); p.line(5, 9, 3, 4, P.tan); },
  hiveframe: (p) => { shadow(p, 8, 6); p.rect(1, 3, 14, 2, WOOD[3]); p.hl(1, 4, 14, WOOD[1]); p.rect(2, 5, 2, 9, WOOD[2]); p.rect(12, 5, 2, 9, WOOD[1]); p.hl(2, 13, 12, WOOD[1]); p.rect(4, 5, 8, 8, P.gold); for (let y = 6; y < 13; y += 2) for (let x = 4 + ((y >> 1) & 1); x < 12; x += 2) p.px(x, y, P.umber3); },
  fertiliser: (p) => { shadow(p, 8, 6); sack(p, [P.umber0, P.umber2, P.umber3, P.tan], P.moss2); p.rect(6, 3, 4, 2, P.umber0); p.vl(8, 7, 5, P.moss3); p.px(7, 8, P.moss3); p.px(9, 7, P.moss3); p.px(6, 7, P.moss3); p.px(10, 8, P.moss3); },
  provisions: (p) => { // an open box with a loaf and a sack in it
    shadow(p, 8, 6); p.rect(3, 4, 5, 5, KIN.linen[2]); p.hl(4, 3, 3, KIN.linen[3]); p.vl(7, 4, 5, KIN.linen[1]); p.rect(8, 5, 6, 4, KIN.wood[2]); p.hl(9, 4, 4, KIN.wood[3]); p.rect(1, 8, 14, 6, KIN.walnut[2]); p.hl(1, 8, 14, KIN.wood[3]); p.hl(1, 11, 14, KIN.walnut[1]); p.hl(1, 13, 14, KIN.walnut[0]);
  },
  lye: (p) => { shadow(p); bottle(p, P.slate2, [P.slate1, P.slate3, P.mist, P.bone], IRON); p.rect(6, 9, 4, 3, P.bone); p.px(7, 10, P.ink); p.px(8, 10, P.ink); p.px(7, 11, P.ink); p.hl(12, 12, 2, P.slate3); p.hl(1, 13, 3, P.slate3); },
  soap: (p) => { shadow(p, 8, 6); p.rect(2, 8, 9, 5, P.sand); p.hl(2, 8, 9, P.bone); p.hl(2, 12, 9, P.tan); p.px(5, 10, P.tan); p.px(7, 10, P.tan); for (const [x, y, r] of [[11, 5, 2], [8, 4, 1], [13, 8, 1]]) { p.ring(x, y, r, P.mist); p.px(x - 1, y - 1, P.bone); } },
  vials: (p) => { shadow(p, 8, 6); p.rect(1, 9, 14, 4, WOOD[1]); p.hl(1, 9, 14, WOOD[3]); p.hl(1, 12, 14, WOOD[0]); for (const [x, c] of [[3, P.shallow], [7, P.mist], [11, P.shallow]]) { p.rect(x, 3, 3, 7, c); p.vl(x, 3, 7, P.bone); p.hl(x - 0, 2, 3, WOOD[2]); } },
  // Food
  flour: (p) => { shadow(p, 8, 6); sack(p, CLOTH, P.umber2); p.rect(6, 2, 4, 3, CLOTH[3]); p.ellipse(8, 3, 2.4, 1.2, P.bone); p.vl(8, 8, 4, P.tan); p.px(7, 9, P.tan); p.px(9, 9, P.tan); p.px(7, 11, P.tan); p.px(9, 11, P.tan); p.hl(2, 14, 4, P.bone); },
  bread: (p) => { shadow(p, 8, 6); p.ellipse(8, 9, 6.6, 3.8, P.umber3); p.ellipse(7.6, 8.2, 5.4, 2.6, P.tan); for (const x of [4, 7, 10]) p.line(x, 9, x + 2, 6, P.sand); p.hl(3, 12, 10, P.umber2); },
  ration: (p) => { shadow(p, 8, 6); p.rect(2, 5, 12, 8, P.umber3); p.hl(2, 5, 12, P.tan); p.hl(2, 12, 12, P.umber1); p.vl(8, 5, 8, P.bone); p.hl(2, 9, 12, P.bone); p.rect(7, 8, 3, 3, P.bone); p.px(6, 7, P.bone); p.px(10, 7, P.bone); p.px(8, 9, P.sand); p.rect(3, 6, 3, 2, P.ember1); },
  smokedfish: (p) => { shadow(p, 8, 6); p.hl(1, 2, 14, WOOD[2]); for (const x of [3, 8, 12]) { p.vl(x, 3, 1, P.bone); p.rect(x - 1, 4, 3, 7, P.umber3); p.vl(x - 1, 4, 7, P.tan); p.px(x, 6, P.orange); p.px(x - 1, 11, P.umber2); p.px(x + 1, 11, P.umber2); p.px(x - 1, 12, P.umber2); p.px(x + 1, 12, P.umber2); } },
  smokedmeat: (p) => { shadow(p, 8, 6); p.hl(2, 1, 12, WOOD[2]); p.vl(8, 2, 2, P.bone); p.ellipse(8, 8.5, 4.4, 5, P.ember0); p.ellipse(7, 7.5, 2.6, 3.2, P.umber2); for (const y of [6, 9, 12]) p.hl(4, y, 8, P.sand); p.px(6, 7, P.umber3); },
  saltmeat: (p) => { shadow(p, 8, 6); cask(p, WOOD, IRON, 3, 6, 10, 8); p.ellipse(8, 5.5, 5, 2, P.bone); p.rect(5, 3, 3, 3, P.ember1); p.rect(9, 3, 3, 2, P.danger); p.px(5, 3, P.peach); p.px(10, 5, P.bone); p.px(7, 6, P.bone); },
  saltfish: (p) => { shadow(p, 8, 6); for (const y of [4, 7, 10]) { p.rect(2, y, 9, 3, P.mist); p.hl(2, y, 9, P.bone); p.px(3, y + 1, P.ink); p.rect(11, y, 2, 1, P.slate3); p.rect(11, y + 2, 2, 1, P.slate3); p.px(10, y + 1, P.slate3); } for (const [x, y] of [[4, 13], [9, 13], [6, 3], [13, 9]]) p.px(x, y, P.bone); p.vl(6, 4, 9, P.umber2); },
  pickles: (p) => { shadow(p); p.rect(3, 4, 10, 10, P.leaf); p.vl(3, 4, 10, P.mist); p.vl(12, 5, 9, P.moss0); for (const [x, y] of [[5, 6], [8, 5], [10, 8], [6, 10], [9, 11]]) { p.rect(x, y, 2, 3, P.moss3); p.px(x, y, P.sand); } p.hl(3, 3, 10, CLOTH[3]); p.hl(4, 2, 8, CLOTH[2]); p.hl(3, 4, 10, P.umber2); },
  cheese: (p) => { shadow(p, 8, 6); for (let y = 0; y < 5; y++) p.hl(2 + y, 8 - y, 12 - y * 2 + y, P.flame); p.rect(2, 8, 12, 5, P.gold); p.hl(2, 8, 12, P.flame); p.hl(2, 12, 12, P.tan); p.px(5, 10, P.umber3); p.rect(9, 9, 2, 2, P.umber3); p.px(12, 11, P.umber3); p.px(8, 6, P.tan); },
  finemeal: (p) => { shadow(p, 8, 6); plate(p); p.ellipse(6, 9, 3, 2, P.umber2); p.px(5, 8, P.orange); p.px(6, 8, P.sand); p.ellipse(11, 10, 2.2, 1.6, P.moss3); p.px(10, 9, P.leaf); p.disc(9, 7, 1.2, P.danger); p.px(6, 5, P.mist); p.px(7, 4, P.mist); p.px(9, 4, P.mist); },
  feast: (p) => { shadow(p, 8, 7); p.ellipse(8, 11.5, 7.6, 3, GOLD[1]); p.ellipse(8, 11, 6.6, 2.2, GOLD[2]); p.ellipse(8, 7, 4.4, 3.6, P.umber3); p.ellipse(7, 6, 2.6, 2, P.tan); p.rect(12, 6, 2, 2, P.bone); p.line(11, 8, 13, 6, P.umber3); p.rect(3, 9, 2, 2, P.danger); p.disc(12, 10.5, 1.2, P.moss3); p.px(6, 10, P.plum1); p.px(8, 11, P.plum1); p.px(10, 11, P.rose); p.px(6, 4, P.flame); },
  honeycake: (p) => { shadow(p, 8, 6); p.rect(3, 7, 10, 6, P.umber3); p.hl(3, 12, 10, P.umber2); p.rect(3, 5, 10, 3, P.gold); p.hl(3, 5, 10, P.flame); for (const [x, h] of [[4, 3], [7, 5], [11, 4]]) p.vl(x, 7, h, P.gold); p.disc(8, 4, 1, P.danger); },
  calmingtea: (p) => { shadow(p, 8, 6); p.ellipse(7, 9.5, 5, 4, COAT2[1]); p.ellipse(6, 8.5, 2.6, 2.2, COAT2[2]); p.px(4, 7, COAT2[3]); p.rect(5, 4, 5, 2, COAT2[2]); p.px(7, 3, GOLD[2]); p.line(12, 9, 15, 6, COAT2[2]); p.ring(2, 9, 2, COAT2[0]); p.px(14, 3, P.mist); p.px(13, 1, P.mist); p.px(15, 2, P.mist); p.hl(5, 13, 5, COAT2[0]); },
  // Drinks
  alewort: (p) => { shadow(p, 8, 6); p.rect(2, 5, 12, 9, WOOD[1]); p.vl(3, 5, 9, WOOD[3]); p.vl(12, 6, 8, WOOD[0]); p.hl(2, 7, 12, IRON[2]); p.hl(2, 12, 12, IRON[1]); p.ellipse(8, 5, 6, 2, P.tan); for (const [x, y] of [[5, 5], [8, 4], [10, 5]]) p.px(x, y, P.bone); p.line(11, 5, 14, 0, WOOD[2]); },
  meadwort: (p) => { shadow(p, 8, 6); pot(p, CLAY); p.ellipse(8, 3.5, 3.4, 1.4, P.gold); p.px(7, 3, P.flame); p.px(5, 9, P.gold); p.px(5, 10, P.gold); p.rect(9, 8, 2, 2, P.gold); },
  winewort: (p) => { shadow(p, 8, 6); p.rect(1, 8, 14, 5, WOOD[1]); p.hl(1, 8, 14, WOOD[3]); p.hl(1, 12, 14, WOOD[0]); for (const [x, y] of [[4, 6], [7, 5], [10, 6], [5, 4], [8, 3], [12, 7], [3, 7]]) { p.disc(x, y, 1.4, P.plum1); p.px(x - 1, y - 1, P.rose); } p.px(9, 1, P.moss3); p.px(8, 1, P.moss2); },
  ale: (p) => { shadow(p); p.rect(3, 5, 8, 9, WOOD[1]); p.vl(4, 5, 9, WOOD[3]); p.vl(10, 6, 8, WOOD[0]); p.hl(3, 7, 8, IRON[2]); p.hl(3, 12, 8, IRON[2]); p.rect(3, 3, 8, 3, P.bone); p.px(5, 2, P.bone); p.px(8, 2, P.bone); p.px(10, 6, P.bone); p.rect(11, 7, 3, 1, WOOD[2]); p.vl(13, 7, 5, WOOD[1]); p.rect(11, 11, 3, 1, WOOD[1]); },
  mead: (p) => { shadow(p); jug(p, [P.umber1, P.tan, P.gold, P.flame]); p.hl(4, 10, 8, P.umber2); p.px(6, 2, P.bone); p.hl(6, 2, 4, P.sand); },
  wine: (p) => { shadow(p); bottle(p, P.plum1, [P.moss0, P.leaf, P.moss2, P.mist], DARK, 3); p.rect(10, 5, 4, 4, P.ember0); p.hl(10, 5, 4, P.mist); p.vl(12, 9, 4, P.mist); p.hl(10, 13, 4, P.mist); },
  glowspirit: (p) => { shadow(p); bottle(p, P.teal, [P.deep, P.water, P.shallow, P.bone]); p.px(7, 10, P.bone); for (const [x, y] of [[3, 5], [12, 6], [2, 10], [13, 11]]) p.px(x, y, P.teal); p.ellipse(8, 3, 2.6, 1.6, P.teal); p.px(7, 2, P.bone); },
  // Medicine
  bandage: (p) => { shadow(p, 8, 6); p.disc(6, 9, 4.4, P.bone); p.ring(6, 9, 4, P.mist); p.ring(6, 9, 2, P.mist); p.px(6, 9, P.slate3); p.rect(9, 10, 6, 3, P.bone); p.hl(9, 12, 6, P.mist); p.px(14, 11, P.slate3); p.px(12, 10, P.danger); },
  poultice: (p) => { shadow(p, 8, 6); p.rect(2, 5, 12, 8, P.bone); p.hl(2, 12, 12, P.sand); p.ellipse(8, 9, 4, 2.6, P.moss2); p.px(6, 8, P.moss3); p.px(9, 9, P.moss3); p.px(8, 10, P.leaf); p.line(1, 3, 4, 6, P.sand); p.line(14, 3, 11, 6, P.sand); p.line(1, 14, 4, 11, P.sand); p.line(14, 14, 11, 11, P.sand); },
  salve: (p) => { shadow(p, 8, 6); p.rect(3, 8, 10, 6, CLAY[1]); p.vl(3, 8, 6, CLAY[3]); p.hl(3, 13, 10, CLAY[0]); p.ellipse(8, 7.5, 5, 2, P.moss3); p.px(6, 7, P.sand); p.px(8, 6, P.sand); p.ellipse(11, 3, 3, 1.5, CLAY[2]); p.px(11, 2, CLAY[3]); p.px(8, 10, P.bone); p.px(8, 11, P.bone); p.px(7, 11, P.bone); p.px(9, 11, P.bone); },
  draught: (p) => { shadow(p); p.disc(8, 10, 4.2, GLASS[1]); p.disc(8, 11, 3.2, P.violet); p.px(6, 9, P.bone); p.rect(7, 3, 3, 4, GLASS[1]); p.vl(7, 3, 4, GLASS[3]); p.rect(7, 2, 3, 1, WOOD[2]); p.px(13, 5, P.bone); p.px(12, 3, P.bone); p.px(13, 3, P.bone); p.px(13, 2, P.bone); },
  // Clothes and armour
  tunic: (p, o) => { const r = matR(o, CLOTH); shadow(p); coat(p, r, true, 1); p.hl(4, 9, 8, LEATHER[1]); p.px(8, 9, GOLD[2]); p.vl(8, 4, 3, r[0]); },
  robe: (p, o) => { const r = matR(o, RAMP.heather); shadow(p); for (let y = 2; y < 15; y++) { const hw = 3 + (y >> 2); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[2]); p.px(7 + hw, y, r[0]); } p.rect(2, 5, 3, 6, r[1]); p.rect(11, 5, 3, 6, r[0]); p.vl(8, 3, 11, r[3]); p.hl(5, 9, 6, GOLD[2]); p.hl(6, 2, 4, P.ink); },
  jerkin: (p, o) => { const r = matR(o, LEATHER); shadow(p); coat(p, r, false, 0); p.vl(8, 4, 9, P.ink); for (let y = 5; y < 12; y += 2) { p.px(7, y, P.sand); p.px(9, y + 1, P.sand); } p.hl(3, 3, 2, r[2]); p.hl(11, 3, 2, r[2]); },
  gambeson: (p, o) => { const r = matR(o, CLOTH); shadow(p); coat(p, r, true, 1); for (let x = 5; x < 12; x += 2) p.vl(x, 5, 9, r[0]); p.hl(4, 9, 8, r[0]); p.rect(2, 9, 2, 2, r[3]); p.rect(12, 9, 2, 2, r[3]); },
  cloak: (p, o) => { const r = matR(o, GREEN); shadow(p); for (let y = 3; y < 15; y++) { const hw = Math.min(7, 2 + (y >> 1)); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[2]); p.px(7 + hw, y, r[0]); } p.ellipse(8, 3, 3, 2, r[2]); p.ellipse(8, 3, 2, 1, P.ink); p.rect(7, 5, 2, 2, GOLD[2]); for (const x of [4, 7, 10]) p.vl(x, 8, 6, r[0]); },
  furmantle: (p, o) => { const r = matR(o, FUR); shadow(p, 8, 6); for (let y = 4; y < 12; y++) { const hw = Math.min(7, 3 + y - 4); p.hl(8 - hw, y, hw * 2, r[1]); } p.ellipse(8, 5, 5.5, 2.6, r[3]); p.ellipse(8, 5, 2.4, 1.1, P.ink); for (let x = 1; x < 15; x += 2) { p.px(x, 12, r[1]); p.px(x + 1, 11, r[3]); } p.dither(3, 7, 10, 4, r[2], 7); },
  hood: (p, o) => { const r = matR(o, GREEN); shadow(p); p.ellipse(8, 7, 5.4, 5.4, r[1]); p.px(8, 1, r[2]); p.hl(6, 2, 4, r[2]); p.ellipse(8, 8, 3, 3.6, P.ink); p.rect(3, 9, 10, 4, r[1]); p.rect(6, 9, 4, 2, P.ink); p.hl(3, 13, 10, r[0]); p.vl(3, 5, 7, r[3]); },
  boots: (p, o) => { const r = matR(o, LEATHER); shadow(p, 8, 6); for (const x of [3, 9]) { p.rect(x, 2, 4, 10, r[1]); p.vl(x, 2, 10, r[2]); p.rect(x - 1, 10, 6, 3, r[1]); p.hl(x - 1, 12, 6, P.ink); p.hl(x, 2, 4, r[3]); p.hl(x, 6, 4, r[0]); p.px(x + 2, 6, GOLD[2]); } },
  leathercap: (p, o) => { const r = matR(o, LEATHER); shadow(p); p.ellipse(8, 7, 5, 4.4, r[1]); p.rect(3, 7, 10, 3, r[1]); p.hl(5, 3, 5, r[3]); p.vl(8, 3, 7, r[0]); p.rect(2, 9, 3, 5, r[1]); p.rect(11, 9, 3, 5, r[0]); p.px(3, 14, r[2]); p.px(12, 14, r[2]); },
  ironhelm: (p, o) => { const r = matR(o, IRON); shadow(p); helmShape(p, r, 3, 4, 10, 6); p.hl(1, 11, 14, r[2]); p.hl(1, 12, 14, r[0]); p.vl(8, 3, 8, r[3]); p.px(5, 10, r[3]); p.px(11, 10, r[3]); },
  steelhelm: (p, o) => { const r = matR(o, STEEL); shadow(p); helmShape(p, r, 3, 4, 10, 8); p.vl(8, 1, 6, r[3]); p.px(8, 0, P.danger); p.px(9, 1, P.danger); p.px(9, 0, P.danger); p.hl(4, 8, 8, P.ink); p.rect(7, 8, 2, 5, r[2]); p.rect(3, 9, 3, 5, r[1]); p.rect(10, 9, 3, 5, r[0]); p.rect(6, 10, 4, 4, P.ink); p.vl(8, 8, 5, r[2]); },
  mailshirt: (p, o) => { const r = matR(o, IRON); shadow(p); coat(p, r, true, 1); for (let y = 4; y < 14; y++) for (let x = 4 + (y & 1); x < 12; x += 2) p.px(x, y, r[3]); for (let x = 4; x < 12; x += 2) { p.vl(x, 14, 2, r[1]); p.px(x, 14, r[2]); } },
  lamellar: (p, o) => { const r = matR(o, LEATHER); shadow(p); p.rect(3, 3, 10, 10, r[1]); for (let y = 3; y < 13; y += 3) for (let x = 3 + ((y / 3) & 1); x < 13; x += 3) { p.rect(x, y, 2, 2, r[2]); p.px(x, y, r[3]); } for (const x of [5, 10]) p.vl(x, 3, 10, P.danger); p.hl(6, 3, 4, P.ink); p.rect(1, 4, 3, 5, r[2]); p.rect(12, 4, 3, 5, r[0]); },
  brigandine: (p, o) => { const r = matR(o, IRON); shadow(p); coat(p, [P.plum0, P.ember0, P.ember1, P.danger], false, 1); for (let y = 5; y < 13; y += 3) for (let x = 5; x < 12; x += 2) p.px(x, y, r[3]); p.vl(8, 4, 10, P.ink); p.rect(2, 3, 3, 4, r[1]); p.hl(2, 3, 3, r[3]); p.rect(11, 3, 3, 4, r[1]); p.hl(11, 3, 3, r[3]); },
  emberward: (p, o) => { const r = matR(o, LEATHER); shadow(p); coat(p, r, true, 2); for (const [x, y] of [[5, 5], [9, 6], [6, 9], [10, 10], [5, 12]]) { p.rect(x, y, 2, 2, P.ember1); p.px(x, y, P.gold); } p.vl(8, 4, 11, P.orange); p.hl(4, 14, 8, P.gold); },
  emberhood: (p, o) => { const r = matR(o, LEATHER); shadow(p); p.ellipse(8, 7, 5.6, 6, r[1]); p.vl(3, 4, 6, r[3]); p.rect(4, 7, 8, 3, P.night); p.hl(5, 8, 2, P.orange); p.hl(9, 8, 2, P.orange); p.rect(2, 11, 12, 3, r[1]); p.hl(2, 13, 12, P.ember1); p.hl(5, 2, 5, P.orange); },
  woodshield: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); p.disc(8, 8, 6, r[1]); p.vl(6, 3, 10, r[0]); p.vl(10, 3, 10, r[0]); p.ring(8, 8, 6, IRON[2]); p.disc(8.5, 8.5, 2, IRON[2]); p.px(7, 7, IRON[3]); p.vl(4, 5, 6, r[3]); },
  ironshield: (p, o) => { const r = matR(o, IRON); shadow(p); for (let y = 2; y < 15; y++) { const hw = y < 9 ? 5 : 5 - Math.round((y - 8) * 0.8); if (hw > 0) { p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[2]); p.px(7 + hw, y, r[0]); } } p.hl(3, 2, 10, r[3]); p.vl(8, 3, 10, r[3]); p.hl(4, 7, 8, r[3]); p.px(4, 4, GOLD[2]); p.px(11, 4, GOLD[2]); },
  towershield: (p, o) => { const r = matR(o, WOOD); shadow(p); p.rect(3, 1, 10, 13, r[1]); p.hl(4, 0, 8, r[2]); p.vl(3, 1, 13, r[2]); p.vl(12, 1, 13, r[0]); p.hl(3, 3, 10, IRON[2]); p.hl(3, 11, 10, IRON[2]); p.rect(6, 5, 4, 4, IRON[2]); p.px(6, 5, IRON[3]); p.vl(8, 1, 13, r[0]); },
  // Weapons and tools
  club: (p, o) => { const r = matR(o, WOOD); shadow(p); p.line(3, 13, 8, 8, r[1]); p.line(4, 13, 9, 8, r[2]); p.ellipse(10.5, 5.5, 3, 3.4, r[1]); p.ellipse(10, 4.6, 1.8, 2, r[2]); p.px(12, 7, r[0]); p.px(9, 7, r[0]); p.px(3, 13, LEATHER[1]); p.px(4, 12, LEATHER[1]); },
  dagger: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 4); blade(p, 7, 8, 4, r); hilt(p, 6, 9, r, LEATHER, 3, 2); p.px(2, 13, GOLD[2]); },
  axe: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 3, 13, 9, 3); p.rect(9, 1, 3, 5, r[1]); p.rect(11, 0, 3, 7, r[2]); p.vl(13, 0, 7, r[3]); p.rect(6, 2, 3, 3, r[1]); p.px(6, 2, r[3]); },
  sword: (p, o) => { const r = matR(o, STEEL); shadow(p); blade(p, 5, 10, 8, r); hilt(p, 5, 10, GOLD, LEATHER, 2, 2); },
  maul: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 3, 14, 9, 5); p.rect(5, 1, 9, 6, r[1]); p.hl(5, 1, 9, r[3]); p.vl(5, 1, 6, r[2]); p.vl(13, 1, 6, r[0]); p.hl(5, 6, 9, r[0]); p.vl(9, 1, 6, r[0]); },
  halberd: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 4); p.vl(7, 3, 12, WOOD[1]); p.vl(8, 3, 12, WOOD[2]); p.vl(7, 0, 4, r[3]); p.vl(8, 1, 3, r[1]); p.rect(9, 3, 4, 5, r[2]); p.vl(13, 2, 7, r[3]); p.hl(4, 5, 3, r[2]); p.px(3, 4, r[3]); p.px(3, 6, r[1]); },
  warpick: (p, o) => { const r = matR(o, STEEL); shadow(p); haft(p, 5, 14, 9, 4); p.rect(7, 2, 5, 3, r[1]); p.hl(7, 2, 5, r[3]); p.line(6, 3, 1, 6, r[2]); p.line(6, 4, 2, 7, r[0]); p.rect(12, 1, 2, 4, r[2]); p.px(9, 1, r[3]); },
  glaive: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 4); p.line(3, 14, 8, 7, WOOD[2]); p.line(4, 14, 9, 7, WOOD[1]); for (let i = 0; i < 7; i++) { const w = i < 2 ? 2 : i < 5 ? 3 : 7 - i; p.rect(8 + (i * 0.7 | 0), 7 - i, w + 1, 1, r[2]); p.px(8 + (i * 0.7 | 0) + w, 7 - i, r[3]); p.px(8 + (i * 0.7 | 0), 7 - i, r[0]); } p.px(7, 8, P.danger); p.px(9, 9, P.danger); },
  shortbow: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 4); for (let y = 3; y < 14; y++) { const x = 5 + Math.round(Math.sin(((y - 3) / 10) * Math.PI) * 4); p.px(x, y, r[2]); p.px(x + 1, y, r[1]); } p.vl(5, 3, 11, P.bone); p.rect(9, 7, 2, 3, LEATHER[1]); },
  longbow: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 5); for (let i = 0; i < 15; i++) { const b = Math.round(Math.sin((i / 14) * Math.PI) * 3); p.px(1 + i - (b >> 1) + 1, 14 - i - b, r[2]); p.px(2 + i - (b >> 1) + 1, 14 - i - b, r[1]); } p.line(2, 14, 15, 1, P.bone); p.px(6, 6, LEATHER[1]); p.px(7, 6, LEATHER[1]); p.px(6, 7, LEATHER[1]); },
  crossbow: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 5); p.rect(7, 4, 3, 10, r[1]); p.vl(7, 4, 10, r[3]); for (let x = 1; x < 16; x++) { const y = 4 - Math.round(Math.cos(((x - 8) / 8) * 1.4) * 2) + 1; p.px(x, y, IRON[2]); p.px(x, y + 1, IRON[1]); } p.line(1, 5, 8, 8, P.bone); p.line(15, 5, 8, 8, P.bone); p.px(8, 2, P.mist); p.vl(8, 3, 5, P.sand); p.rect(9, 10, 2, 2, IRON[2]); },
  fellingaxe: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 2, 14, 11, 2); p.rect(10, 2, 3, 3, r[1]); for (let y = 1; y < 8; y++) p.hl(12, y, y < 2 || y > 6 ? 2 : 3, r[2]); p.vl(14, 2, 5, r[3]); p.px(2, 14, P.danger); p.px(3, 13, P.danger); },
  hammer: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 4, 14, 8, 5); p.rect(5, 2, 7, 4, r[1]); p.hl(5, 2, 7, r[3]); p.hl(5, 5, 7, r[0]); p.rect(12, 3, 2, 2, r[2]); p.px(4, 3, r[2]); p.px(4, 4, r[1]); },
  sickle: (p, o) => { const r = matR(o, IRON); shadow(p); for (let a = 0; a < 13; a++) { const t = -0.4 + a * 0.32, x = Math.round(8 + Math.cos(t - 2.2) * 5), y = Math.round(6.5 + Math.sin(t - 2.2) * 5); p.px(x, y, r[3]); p.px(Math.round(8 + Math.cos(t - 2.2) * 4), Math.round(6.5 + Math.sin(t - 2.2) * 4), r[1]); } p.line(5, 11, 3, 14, WOOD[2]); p.line(6, 11, 4, 14, WOOD[1]); },
  tongs: (p, o) => { const r = matR(o, IRON); shadow(p, 8, 4); p.line(5, 14, 10, 5, r[2]); p.line(11, 14, 6, 5, r[1]); p.disc(8.5, 9, 1.2, r[3]); p.vl(5, 2, 4, r[2]); p.vl(11, 2, 4, r[1]); p.px(6, 1, r[2]); p.px(7, 1, r[2]); p.px(10, 1, r[1]); p.px(9, 1, r[1]); p.rect(7, 0, 3, 2, P.orange); },
  needles: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 5); p.rect(3, 9, 10, 4, P.danger); p.hl(3, 9, 10, P.orange); p.hl(3, 12, 10, P.ember0); for (const [x, y] of [[4, 2], [7, 1], [10, 3]]) { p.vl(x + 1, y, 9 - y + 1, r[2]); p.px(x + 1, y, P.ink); p.px(x, y, r[3]); p.px(x + 2, y, r[3]); } p.line(12, 5, 15, 9, P.bone); p.line(11, 4, 12, 5, P.bone); },
  surgeonkit: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 6); p.rect(1, 5, 14, 9, LEATHER[2]); p.hl(1, 5, 14, LEATHER[3]); p.hl(1, 13, 14, LEATHER[0]); p.rect(6, 3, 4, 2, LEATHER[1]); p.vl(4, 7, 5, r[2]); p.px(4, 7, r[3]); p.vl(6, 7, 5, r[3]); p.px(7, 8, r[2]); p.rect(10, 7, 3, 1, P.danger); p.rect(11, 6, 1, 3, P.danger); p.line(9, 11, 13, 11, r[2]); },
  // Furniture, packed for hauling
  bedroll: (p) => { shadow(p, 8, 6); roll(p, [P.umber1, P.umber2, P.tan, P.sand], 2, 11); p.vl(4, 7, 6, LEATHER[0]); p.vl(8, 7, 6, LEATHER[0]); p.rect(4, 5, 5, 2, P.bone); },
  cot: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 7); p.rect(1, 7, 14, 4, CLOTH[2]); p.hl(1, 7, 14, CLOTH[3]); p.rect(1, 5, 4, 3, P.bone); p.hl(1, 11, 14, r[1]); p.line(3, 11, 6, 14, r[2]); p.line(6, 11, 3, 14, r[0]); p.line(10, 11, 13, 14, r[2]); p.line(13, 11, 10, 14, r[0]); },
  doublebed: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 7); bed(p, r, 14, RAMP.red, 1); p.vl(8, 3, 3, P.mist); p.vl(8, 6, 6, P.ember0); },
  bunk: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); for (const y of [4, 10]) { p.rect(2, y, 12, 2, CLOTH[2]); p.rect(2, y - 1, 3, 1, P.bone); p.hl(2, y, 12, P.shallow); p.hl(2, y + 2, 12, r[2]); } p.vl(1, 1, 14, r[3]); p.vl(14, 1, 14, r[1]); for (let y = 3; y < 13; y += 3) p.hl(11, y, 3, r[3]); },
  wardrobe: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); p.rect(3, 1, 10, 13, r[1]); p.hl(2, 0, 12, r[3]); p.hl(2, 1, 12, r[2]); p.vl(3, 2, 11, r[2]); p.vl(8, 2, 11, P.ink); p.vl(12, 2, 12, r[0]); p.px(7, 7, GOLD[2]); p.px(9, 7, GOLD[2]); p.rect(3, 14, 2, 1, r[0]); p.rect(11, 14, 2, 1, r[0]); p.rect(5, 3, 2, 3, r[0]); p.rect(10, 3, 2, 3, r[0]); },
  endtable: (p, o) => { const r = matR(o, KIN.wood); shadow(p, 8, 5); p.rect(4, 5, 8, 9, r[1]); p.vl(4, 5, 9, r[2]); p.vl(11, 5, 9, r[0]); p.rect(3, 3, 10, 3, r[2]); p.hl(3, 3, 10, r[3]); p.hl(3, 6, 10, r[0]); p.rect(5, 8, 6, 3, r[2]); p.rect(7, 9, 2, 1, P.gold); },
  shelf: (p, o) => { const r = matR(o, KIN.wood); shadow(p, 8, 6); p.rect(2, 1, 12, 13, r[0]); p.rect(4, 4, 3, 3, KIN.clay[2]); p.rect(9, 4, 3, 3, KIN.blue[2]); p.rect(4, 9, 6, 3, KIN.linen[2]); p.vl(2, 1, 13, r[2]); p.vl(13, 1, 13, r[1]); for (const y of [1, 7, 12]) { p.rect(2, y, 12, 2, r[2]); p.hl(2, y, 12, r[3]); } },
  longtable: (p, o) => { const r = matR(o, KIN.wood); shadow(p, 8, 7); for (const x of [1, 12]) p.rect(x, 9, 3, 5, r[1]); p.rect(0, 4, 16, 5, r[2]); p.hl(0, 4, 16, r[3]); p.hl(0, 9, 16, r[0]); p.rect(6, 4, 4, 6, KIN.cloth[1]); },
  stool: (p, o) => { const r = matR(o, KIN.wood); shadow(p, 8, 5); pic(p, 3, 5, ['..333333..', '3322222233', '3222222221', '1222222211', '.11111111.', '..11..11..', '..10..10..', '..10..10..'], r); },
  bench: (p, o) => { const r = matR(o, KIN.wood); shadow(p, 8, 7); p.rect(1, 9, 3, 5, r[1]); p.rect(12, 9, 3, 5, r[1]); p.rect(0, 7, 16, 3, r[2]); p.hl(0, 7, 16, r[3]); p.hl(0, 10, 16, r[0]); },
  cradle: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); p.rect(2, 7, 12, 5, r[1]); p.hl(2, 7, 12, r[3]); p.vl(2, 4, 8, r[2]); p.vl(13, 5, 7, r[0]); p.rect(3, 5, 9, 2, P.bone); p.disc(5, 5, 1.4, P.peach); p.rect(7, 5, 6, 3, P.shallow); for (let x = 0; x < 16; x++) p.px(x, 14 - Math.round(Math.pow(Math.abs(x - 7.5) / 7.5, 2) * 2), r[0]); p.rect(2, 2, 2, 5, r[2]); },
  medbed: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); bed(p, r, 10, [P.slate3, P.mist, P.bone, P.bone], 1); p.rect(7, 8, 2, 4, P.danger); p.rect(6, 9, 4, 2, P.danger); },
  sarcophagus: (p, o) => { const r = matR(o, STONE); shadow(p, 8, 7); p.rect(1, 7, 14, 7, r[1]); p.hl(1, 13, 14, r[0]); p.rect(1, 4, 14, 4, r[2]); p.hl(1, 4, 14, r[3]); p.hl(1, 7, 14, r[0]); p.disc(4, 5.5, 1.2, r[0]); p.rect(6, 5, 7, 1, r[0]); for (const x of [3, 7, 11]) p.rect(x, 9, 2, 3, r[0]); },
  waystone: (p, o) => { const r = matR(o, STONE); shadow(p); for (let y = 1; y < 14; y++) { const hw = 2 + Math.min(3, y >> 1); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[3]); p.px(7 + hw, y, r[0]); } p.disc(8, 5, 1.8, P.teal); p.px(7, 4, P.bone); p.vl(8, 8, 4, P.teal); p.px(7, 9, P.teal); p.px(9, 10, P.teal); p.hl(2, 14, 12, r[0]); },
  burialurn: (p) => { shadow(p); pot(p, [P.deep, P.water, P.shallow, P.mist], P.shallow); p.hl(4, 9, 9, GOLD[2]); p.hl(4, 11, 8, GOLD[1]); p.px(8, 0, GOLD[2]); p.px(2, 6, P.shallow); p.px(13, 6, P.water); },
  // Art and jewellery
  statue: (p, o) => { const r = matR(o, STONE); shadow(p); p.rect(4, 12, 8, 3, r[0]); p.hl(4, 12, 8, r[2]); p.disc(8, 3, 1.8, r[2]); p.rect(6, 5, 4, 7, r[1]); p.vl(6, 5, 7, r[2]); p.line(10, 6, 13, 2, r[2]); p.px(13, 1, r[3]); p.line(5, 6, 4, 9, r[1]); p.px(7, 2, r[3]); },
  bigstatue: (p, o) => { const r = matR(o, STONE); shadow(p, 8, 7); p.rect(1, 11, 14, 4, r[0]); p.hl(1, 11, 14, r[2]); p.hl(2, 13, 12, r[1]); p.ellipse(8, 8, 5, 3.4, r[1]); p.rect(4, 6, 2, 6, r[1]); p.rect(11, 7, 2, 5, r[0]); p.line(5, 6, 3, 1, r[2]); p.rect(2, 0, 4, 3, r[2]); p.px(1, 2, r[1]); p.line(12, 7, 14, 4, r[1]); p.vl(8, 2, 5, r[2]); p.disc(8, 2, 1.4, r[3]); p.hl(5, 5, 6, r[3]); },
  figurine: (p, o) => { const r = matR(o, BONE); shadow(p, 8, 4); p.rect(6, 12, 5, 2, r[0]); p.ellipse(8, 9, 2.6, 3.4, r[1]); p.disc(9, 5, 1.8, r[2]); p.px(8, 2, r[1]); p.px(11, 2, r[1]); p.vl(8, 3, 2, r[1]); p.vl(11, 3, 2, r[1]); p.px(10, 5, P.ink); p.px(7, 8, r[3]); p.line(5, 11, 4, 8, r[1]); },
  tapestry: (p, o) => { const r = matR(o, RAMP.red); shadow(p); p.hl(1, 1, 14, WOOD[2]); p.px(0, 1, GOLD[2]); p.px(15, 1, GOLD[2]); p.rect(2, 2, 12, 11, r[1]); p.vl(2, 2, 11, r[2]); p.vl(13, 2, 11, r[0]); p.disc(8, 6, 2.4, GOLD[2]); p.disc(8, 6, 1.2, r[0]); p.line(4, 11, 8, 8, P.bone); p.line(8, 8, 12, 11, P.bone); for (let x = 2; x < 14; x += 2) p.px(x, 13, P.gold); },
  banner: (p, o) => { const r = matR(o, RAMP.red); shadow(p, 8, 3); p.vl(3, 0, 15, WOOD[2]); p.vl(4, 1, 14, WOOD[1]); p.px(3, 0, GOLD[3]); for (let y = 2; y < 12; y++) p.hl(5, y, y < 9 ? 9 : 9 - (y - 8), r[y === 2 ? 2 : 1]); p.rect(8, 9, 2, 3, P.ink); p.disc(9, 5.5, 1.8, GOLD[2]); p.vl(13, 3, 6, r[0]); },
  ring: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 4); ringShape(p, r, null); p.rect(6, 2, 5, 3, r[3]); p.rect(7, 2, 3, 2, P.danger); p.px(7, 2, P.peach); },
  amulet: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 4); for (let i = 0; i < 7; i++) { const x = Math.round(Math.sin((i / 6) * 1.57) * 5); p.px(8 - x, 1 + i, r[i & 1 ? 3 : 1]); p.px(8 + x, 1 + i, r[i & 1 ? 3 : 1]); } p.line(3, 7, 7, 10, r[2]); p.line(13, 7, 9, 10, r[1]); p.rect(6, 9, 5, 5, r[1]); p.hl(6, 9, 5, r[3]); p.rect(7, 10, 3, 3, P.teal); p.px(7, 10, P.bone); },
  circlet: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 5); p.ellipse(8, 9, 6.4, 3.6, r[1]); p.ellipse(8, 9, 5, 2.4, P.ink); p.hl(3, 11, 10, r[2]); p.hl(4, 12, 8, r[3]); p.rect(7, 9, 3, 3, r[2]); p.rect(7, 10, 2, 2, P.water); p.px(7, 10, P.mist); p.px(8, 8, r[3]); },
  coins: (p, o) => { // a low stack or two of coins and one lying before them
    const r = o.mat ? o.r : KIN.brass, st = (x, y, h) => { p.rect(x - 1, y - h * 2 + 1, 8, h * 2 + 1, P.ink); for (let i = 0; i < h; i++) { const yy = y - i * 2; p.rect(x, yy - 1, 6, 2, r[1]); p.hl(x, yy - 1, 4, r[2]); } p.hl(x, y - h * 2 + 1, 6, r[2]); p.hl(x + 1, y - h * 2 + 1, 2, r[3]); };
    shadow(p, 8, 6); st(3, 11, 1 + (o.n | 0 ? 1 : 0)); if ((o.n | 0) > 1) st(9, 11, 2); p.rect(6, 11, 6, 3, P.ink); p.rect(7, 11, 4, 2, r[2]); p.hl(7, 11, 3, r[3]);
  },
  finepottery: (p) => { shadow(p); pot(p, [P.ember0, P.ember1, P.orange, P.gold]); for (let x = 3; x < 13; x += 2) p.px(x, 9, P.bone); p.hl(4, 7, 8, P.ink); p.hl(4, 11, 8, P.ink); p.ring(13, 6, 1, P.ember1); p.ring(2, 6, 1, P.orange); },
  book: (p) => { shadow(p); book(p, [P.ember0, P.ember1, P.danger]); p.box(5, 5, 5, 5, [GOLD[1], P.ember1, GOLD[2], GOLD[3]]); },
  bonecraft: (p) => { shadow(p, 8, 6); p.rect(2, 3, 7, 2, BONE[2]); for (let x = 2; x < 9; x += 2) p.vl(x, 5, 4, BONE[1]); p.ellipse(11, 10, 3.4, 3, P.peach); p.line(11, 13, 9, 8, P.rose); p.line(11, 13, 13, 8, P.rose); p.px(10, 8, P.bone); for (const [x, y] of [[3, 12], [5, 13], [7, 12]]) p.disc(x, y, 1, BONE[2]); },
  // Instruments
  handdrum: (p) => { shadow(p, 8, 6); p.disc(8, 8, 6, WOOD[1]); p.disc(8, 7.6, 4.8, P.bone); p.disc(7, 6.6, 2.6, P.sand); for (const [x, y] of [[2, 8], [14, 8], [8, 14], [4, 13], [12, 13]]) p.px(x, y, GOLD[2]); p.line(11, 5, 14, 1, WOOD[2]); p.px(10, 6, P.bone); },
  boneflute: (p) => { shadow(p, 8, 6); p.line(2, 13, 13, 2, BONE[2]); p.line(3, 13, 14, 2, BONE[2]); p.line(3, 14, 14, 3, BONE[0]); for (const i of [3, 5, 7]) p.px(3 + i, 13 - i, P.ink); p.px(12, 4, P.ink); p.hl(2, 14, 3, LEATHER[1]); p.px(13, 1, BONE[3]); },
  reedpipes: (p) => { shadow(p, 8, 5); for (let i = 0; i < 5; i++) { p.rect(2 + i * 2 + (i >> 1) * 0, 3, 2, 11 - i * 2, i & 1 ? P.tan : P.sand); p.px(2 + i * 2, 3, P.ink); p.vl(3 + i * 2, 4, 10 - i * 2, P.umber3); } p.rect(1, 5, 12, 2, LEATHER[1]); p.hl(1, 5, 12, P.danger); },
  lapharp: (p) => { shadow(p, 8, 5); p.line(3, 13, 3, 3, WOOD[2]); p.line(4, 13, 4, 3, WOOD[1]); for (let i = 0; i < 10; i++) { p.px(4 + i, 2 + Math.round(Math.sin(i / 3) * -1 + i * 0.12), GOLD[2]); p.px(4 + i, 3 + Math.round(Math.sin(i / 3) * -1 + i * 0.12), WOOD[1]); } p.line(13, 4, 5, 13, WOOD[3]); p.line(14, 4, 6, 13, WOOD[1]); for (const [x, y] of [[6, 11], [8, 9], [10, 6]]) p.vl(x, 4, y - 4, P.bone); },
  fiddle: (p) => { shadow(p, 8, 5); p.disc(5, 11, 3, P.umber3); p.disc(8, 8, 2.4, P.umber3); p.px(5, 8, P.ink); p.px(9, 11, P.ink); p.disc(4.4, 10.4, 1.6, P.tan); p.line(9, 7, 13, 2, P.ink); p.line(10, 7, 14, 2, DARK[2]); p.rect(13, 1, 2, 2, DARK[2]); p.line(5, 10, 12, 3, P.bone); p.line(9, 14, 15, 7, P.bone); p.line(10, 14, 15, 8, WOOD[2]); },
  brasshorn: (p) => { shadow(p, 8, 5); p.ring(8, 8, 4, GOLD[2]); p.ring(8, 8, 3, GOLD[1]); p.line(8, 4, 3, 3, GOLD[2]); p.px(2, 3, GOLD[3]); for (let i = 0; i < 5; i++) p.vl(10 + i, 11 - (i >> 1) - 0, 1 + i, GOLD[i === 4 ? 3 : 2]); p.vl(14, 8, 6, GOLD[3]); p.px(5, 6, GOLD[3]); },
  // Dyes
  bluedye: (p) => dye(p, P.water, P.shallow, 0), reddye: (p) => dye(p, P.danger, P.peach, 1), yellowdye: (p) => dye(p, P.gold, P.flame, 2), browndye: (p) => dye(p, P.umber2, P.tan, 3),
  // The dead
  carcass: (p) => { shadow(p, 8, 7); p.ellipse(8, 10, 6, 3, P.umber2); p.ellipse(7, 9, 4, 1.6, P.umber3); p.ellipse(2.5, 10, 2, 1.6, P.umber2); p.px(1, 9, P.ink); p.px(2, 7, P.umber1); p.line(5, 7, 4, 3, P.umber1); p.line(8, 7, 9, 3, P.umber1); p.line(11, 8, 13, 4, P.umber1); p.px(4, 2, P.ink); p.px(9, 2, P.ink); p.px(13, 3, P.ink); p.line(14, 10, 15, 12, P.umber1); p.hl(6, 12, 5, P.sand); },
  corpse: (p) => { shadow(p, 8, 7); p.ellipse(8, 10, 7, 2.8, P.mist); p.ellipse(3, 9.4, 2.4, 2.2, P.bone); p.hl(5, 9, 9, P.bone); for (const x of [6, 9, 12]) p.line(x, 8, x - 1, 12, P.slate3); p.hl(2, 12, 11, P.slate3); p.vl(8, 8, 5, P.umber2); p.vl(11, 8, 4, P.umber2); },
  // The day's catch, by kind
  catch_trout: (p) => { shadow(p, 8, 6); fishShape(p, [P.moss2, P.tan, P.bone], 11, 5, 3, { fin: P.moss2, dots: P.danger }); },
  catch_perch: (p) => { shadow(p, 8, 5); fishShape(p, [P.moss1, P.moss3, P.sand], 8, 8, 3, { fin: P.orange, bars: P.moss1 }); p.hl(5, 3, 5, P.moss1); },
  catch_carp: (p) => { shadow(p, 8, 6); fishShape(p, [P.umber2, P.umber3, P.sand], 10, 9, 3, { fin: P.umber2 }); p.dither(5, 6, 6, 5, P.tan, 8); p.px(2, 11, P.umber1); p.px(1, 12, P.umber1); },
  catch_eel: (p) => { shadow(p, 8, 7); wave(p, [P.slate2, P.mist, P.bone], 3, 15); },
  catch_crayfish: (p) => { shadow(p, 8, 5); const c = [P.ember0, P.ember1, P.orange]; p.ellipse(8, 9, 2.4, 4, c[1]); p.px(8, 6, c[2]); for (const y of [8, 10, 12]) p.hl(6, y, 5, c[0]); for (const s of [-1, 1]) { p.line(8 + s * 2, 7, 8 + s * 5, 4, c[1]); p.rect(s < 0 ? 1 : 12, 1, 3, 3, c[1]); p.px(s < 0 ? 2 : 13, 1, P.night); for (const y of [9, 11]) p.px(8 + s * 4, y, c[0]); } p.hl(6, 13, 5, c[1]); p.hl(5, 14, 7, c[2]); p.px(7, 5, P.ink); p.px(9, 5, P.ink); },
  catch_pike: (p) => { shadow(p, 8, 7); fishShape(p, [P.shallow, P.frost, P.bone], 13, 4, 1, { bars: P.shallow }); p.hl(0, 9, 3, P.shallow); p.hl(0, 10, 3, P.bone); p.hl(10, 6, 3, P.water); p.hl(10, 12, 2, P.water); },
  catch_herring: (p) => { shadow(p, 8, 6); for (const [dx, dy] of [[-2, -3], [1, 1]]) { p.ox += dx; p.oy += dy; fishShape(p, [P.water, P.mist, P.bone], 8, 4, 2, {}); p.ox -= dx; p.oy -= dy; } },
  catch_loach: (p) => { shadow(p, 8, 6); fishShape(p, [P.night, P.slate0, P.ember1], 12, 3, 2, { dots: P.orange }); for (const y of [10, 12]) p.px(1, y, P.slate1); p.px(0, 11, P.slate1); },
  catch_char: (p) => { shadow(p, 8, 6); fishShape(p, [P.leaf, P.frost, P.danger], 11, 6, 3, { fin: P.danger, dots: P.bone }); },
  catch_blindfish: (p) => { shadow(p, 8, 6); fishShape(p, [P.peach, P.bone, P.peach], 9, 5, 4, { eye: P.peach }); p.hl(1, 8, 2, P.peach); p.hl(1, 11, 3, P.peach); p.hl(8, 5, 3, P.peach); },
  catch_mereeel: (p) => { shadow(p, 8, 7); for (let a = 0; a < 26; a++) { const t = a * 0.3, r = 6 - a * 0.16, x = Math.round(8 + Math.cos(t) * r), y = Math.round(9 + Math.sin(t) * r * 0.75); p.rect(x, y, 2, 2, a & 3 ? P.leaf : P.moss3); p.px(x, y, P.moss2); } p.px(14, 9, P.ink); p.px(15, 10, P.bone); },
  catch_glowfin: (p) => { shadow(p, 8, 5); fishShape(p, [P.deep, P.water, P.teal], 9, 6, 2, { eye: P.bone }); p.line(5, 6, 9, 1, P.teal); p.line(9, 1, 11, 6, P.teal); p.dither(6, 3, 5, 4, P.teal, 8); p.line(8, 12, 11, 15, P.teal); p.vl(14, 6, 7, P.teal); p.px(4, 10, P.bone); p.px(7, 10, P.bone); p.px(10, 10, P.bone); },
};
/** A dye: a pot of colour with a skein hung over its lip, whose sign differs by colour (round, bars, zigzag, square). */
function dye(p, c, h, k) {
  shadow(p, 8, 6);
  p.rect(2, 7, 9, 7, IRON[1]); p.hl(1, 7, 11, IRON[3]); p.vl(2, 8, 5, IRON[2]); p.ellipse(6.5, 6.6, 4.4, 1.6, c); p.px(5, 6, h);
  if (k === 0) { p.ellipse(13, 6, 2.4, 3, c); p.ellipse(13, 6, 1, 1.6, h); }
  else if (k === 1) { for (const x of [11, 13, 15]) p.vl(x, 2, 8, x === 13 ? h : c); p.hl(11, 1, 5, WOOD[2]); }
  else if (k === 2) { for (let y = 1; y < 11; y++) p.hl(11 + ((y >> 1) & 1) * 2, y, 3, y & 1 ? c : h); }
  else { p.rect(11, 2, 5, 5, c); p.hl(11, 2, 5, h); p.rect(12, 8, 3, 3, c); p.px(12, 8, h); }
  p.rect(5, 10, 3, 2, c);
}
/** Every item kind drawn here (keys.js registers item.<id> for each). Kinds whose data art is another item's picture draw their own too. */
export const GOOD_ITEM_KEYS = Object.freeze(Object.keys(GOOD_ART));
export const GOOD_OWN = new Set(GOOD_ITEM_KEYS);
export const GOOD_PARTS = Object.freeze({ good5(p, o) { const f = GOOD_ART[(o.key || '').replace(/^item\./, '')]; if (f) f(p, o); } });
