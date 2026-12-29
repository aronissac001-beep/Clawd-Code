// Wares art (the ITEMS track): 16 px item art for every row of js/data/items.js WARE_ITEMS (keys item.<id>, base 'ware'),
// and the kit art of the wares structures (keys struct.<id>: the bone carver, the still, the toymaker's bench on base
// 'wareshop'; the fountain, display case, rug, gaming table, bust and obelisk on base 'waredecor').
//
// Pure (no DOM at import): keys.js registers the keys from WARE_ITEM_KEYS and WARE_STRUCTS; index.js merges WARE_PARTS
// into the kit and WARE_TOP into the tops. Colours come only from palette.js (PAL, RAMP): docs/ART-STYLE.md 2. bake()
// adds the 1 px ink outline. Material-tinted pieces (weapons, armour, tools, jewellery, decor) take the stack's
// material ramp (o.r, o.mat); with no material they fall back to the family a smith would use (iron, wood, leather).
//
// Each item is drawn by a small painter from a shared set of shapes (blades, hafted heads, helms, coats, vessels,
// dishes, books, instruments, toys ...) with its own colours and details, so every kind reads apart at 16 px.

import { PAL as P, RAMP } from './palette.js';
import { KIN } from './kindled.js';
// ---- v0.9.7 ITM: retired kinds (js/data/items.js RETIRED_ITEMS) lose their item.<id> key while flags.js RETIRE_ITEMS is on ----
import { RETIRE_ITEMS } from '../../game/core/flags.js';
import { RETIRED_ITEMS } from '../../data/items.js';

const IRON = RAMP.iron, STEEL = RAMP.steel, WOOD = RAMP.wood, DARK = RAMP.darkwood, GOLD = RAMP.gold, PALE = RAMP.pale;
const LEATHER = Object.freeze([P.umber0, P.umber1, P.umber2, P.umber3]);
const CLOTH = Object.freeze([P.stone0, P.stone1, P.sand, P.bone]);
const FUR = Object.freeze([P.umber1, P.umber2, P.umber3, P.sand]);
const BONE = Object.freeze([P.stone1, P.sand, P.bone, P.bone]);
const CLAY = Object.freeze([P.umber1, P.umber3, P.tan, P.sand]);
const GLASS = Object.freeze([P.water, P.shallow, P.mist, P.bone]);
const STONE = RAMP.granite;
const BRICK = KIN.clay;

/** The ramp a material-tinted piece draws with: the stack's material ramp, else the fallback family. */
const matR = (o, fb) => (o && o.mat ? o.r : fb);

// ---- shapes ----------------------------------------------------------------------------------------------------
function shadow(p, cx = 8, w = 5) { p.shadow(cx, 14, w, 1, 6); }
/** A blade running from the grip at (x, y) up-right for len px, w 1-3 wide; edge highlight on top. */
function blade(p, x, y, len, r, w = 2, curve = 0) {
  for (let i = 0; i < len; i++) {
    const bx = x + i, by = y - i - (curve && i > len / 2 ? 1 : 0);
    p.px(bx, by, r[2]);
    if (w > 1) p.px(bx + 1, by, r[1]);
    if (w > 2) p.px(bx + 1, by + 1, r[0]);
    if (i < len - 1) p.px(bx, by - 1, i & 1 ? r[3] : r[2]);
  }
}
/** A cross guard centred on (x, y) at 45 degrees, and a grip running down-left. */
function hilt(p, x, y, r, grip = LEATHER, glen = 3, guard = 2) {
  for (let i = -guard; i <= guard; i++) p.px(x + i, y + i, r[1]);
  p.px(x - guard, y - guard, r[2]);
  for (let i = 1; i <= glen; i++) p.px(x - i, y + i, grip[i & 1 ? 2 : 1]);
  p.px(x - glen - 1, y + glen + 1, r[2]);
}
/** A straight haft from (x0, y0) to (x1, y1). */
function haft(p, x0, y0, x1, y1, r = WOOD) { p.line(x0, y0, x1, y1, r[1]); p.line(x0 + 1, y0, x1 + 1, y1, r[2]); }
function helmShape(p, r, x = 3, y = 3, w = 10, h = 8) {
  p.ellipse(x + w / 2, y + h / 2 + 1, w / 2, h / 2 + 1, r[1]);
  p.rect(x, y + h / 2, w, h / 2 + 1, r[1]);
  p.hl(x + 2, y, w - 4, r[3]); p.vl(x + 1, y + 2, h - 2, r[2]); p.vl(x + w - 1, y + 3, h - 2, r[0]);
}
function coat(p, r, sleeves = true, long = 0) {
  p.rect(4, 3, 8, 10 + long, r[1]);
  if (sleeves) { p.rect(2, 4, 2, 6, r[1]); p.rect(12, 4, 2, 6, r[0]); p.vl(2, 4, 6, r[2]); }
  p.hl(5, 3, 6, r[2]); p.vl(4, 3, 10 + long, r[2]); p.vl(11, 4, 9 + long, r[0]); p.hl(6, 3, 4, P.ink);
}
function bottle(p, body, glass = GLASS, cork = WOOD, x = 5) {
  p.rect(x, 6, 6, 8, glass[1]); p.vl(x, 6, 8, glass[2]); p.vl(x + 5, 7, 7, glass[0]);
  p.rect(x + 1, 9, 4, 4, body); p.rect(x + 2, 3, 2, 3, glass[1]); p.rect(x + 2, 2, 2, 1, cork[2]); p.px(x + 1, 7, glass[3]);
}
function jug(p, r, x = 4) {
  p.ellipse(x + 4, 10, 4, 4, r[1]); p.rect(x + 2, 3, 4, 4, r[1]); p.hl(x + 2, 3, 4, r[2]);
  p.vl(x + 1, 8, 4, r[2]); p.ring(x + 8, 8, 2, r[0]); p.px(x + 3, 8, r[3]);
}
function cup(p, r, liquid, x = 4) {
  p.rect(x, 6, 7, 7, r[1]); p.vl(x, 6, 7, r[2]); p.vl(x + 6, 7, 6, r[0]); p.hl(x + 1, 6, 5, liquid); p.ring(x + 8, 9, 2, r[0]);
}
function bowl(p, food, top, r = DARK) {
  p.ellipse(8, 10, 6, 3, r[1]); p.rect(2, 8, 12, 2, r[2]); p.hl(3, 13, 10, r[0]);
  p.ellipse(8, 8, 5, 1.5, food); for (const [x, y] of [[6, 8], [9, 7], [11, 8]]) p.px(x, y, top);
}
function plate(p, rim = PALE) { p.ellipse(8, 11, 7, 3, rim[1]); p.ellipse(8, 10.5, 6, 2, rim[2]); }
function pie(p, crust, fill, lattice = false) {
  p.ellipse(8, 10, 6, 3.5, crust[1]); p.ellipse(8, 9, 5, 2.5, lattice ? fill : crust[2]);
  if (lattice) { for (let x = 4; x < 13; x += 3) p.vl(x, 7, 4, crust[3]); p.hl(4, 9, 9, crust[3]); }
  else { p.px(6, 8, crust[0]); p.px(9, 9, crust[0]); p.px(8, 7, crust[3]); }
  p.hl(3, 12, 10, crust[0]);
}
function book(p, cover, x = 3, y = 3, w = 10, h = 10, clasp = GOLD[2]) {
  p.rect(x, y, w, h, cover[1]); p.vl(x, y, h, cover[0]); p.hl(x + 1, y, w - 1, cover[2]);
  p.vl(x + w - 1, y + 1, h - 1, P.bone); p.vl(x + w - 2, y + 1, h - 1, P.mist); p.px(x + w - 3, y + h / 2, clasp);
}
function scrollShape(p, paper = PALE, tie = P.danger) {
  p.rect(3, 5, 10, 6, paper[2]); p.ellipse(3, 8, 1.5, 3, paper[1]); p.ellipse(13, 8, 1.5, 3, paper[1]);
  p.hl(5, 7, 6, P.slate2); p.hl(5, 9, 5, P.slate2); p.vl(8, 5, 6, tie);
}
function gemDot(p, x, y, c = P.danger, hi = P.peach) { p.px(x, y, c); p.px(x + 1, y, c); p.px(x, y + 1, c); p.px(x + 1, y + 1, hi); }
function bricks(p, r, glaze) {
  for (let row = 0; row < 3; row++) {
    const y = 4 + row * 3, off = row & 1 ? 2 : 0;
    p.rect(2, y, 12, 3, r[1]); p.hl(2, y, 12, glaze || r[2]);
    for (let x = 2 + off; x < 14; x += 4) p.vl(x, y, 3, r[0]);
  }
  p.hl(2, 13, 12, r[0]); if (glaze) { p.px(4, 5, P.bone); p.px(10, 8, P.bone); }
}
function blockStack(p, r, mark) {
  p.box(2, 6, 7, 7, r); p.box(8, 7, 6, 6, r); p.box(5, 2, 6, 5, r);
  if (mark) { p.px(4, 9, mark); p.px(6, 9, mark); p.px(10, 10, mark); p.px(7, 4, mark); p.px(9, 4, mark); }
}
function sack(p, r, tie = P.umber1) { p.ellipse(8, 10, 5, 4, r[1]); p.rect(6, 4, 4, 4, r[1]); p.hl(6, 5, 4, tie); p.vl(4, 9, 3, r[2]); p.hl(5, 13, 6, r[0]); }
function crate(p, r = WOOD) { p.box(3, 5, 10, 8, r); p.hl(3, 8, 10, r[0]); p.vl(8, 5, 8, r[0]); }
function strand(p, colours, y = 9) { for (let i = 0; i < 6; i++) p.disc(3 + i * 2, y + (i === 2 || i === 3 ? 1 : 0), 1, colours[i % colours.length]); p.line(2, y - 2, 3, y, P.umber1); p.line(13, y, 14, y - 2, P.umber1); }
function ringShape(p, r, gem, cx = 8, cy = 9, rad = 4) { p.ring(cx, cy, rad, r[1]); p.ring(cx, cy, rad - 1, r[2]); if (gem) gemDot(p, cx - 1, cy - rad - 1, gem, P.bone); }

// ---- painters by item id ---------------------------------------------------------------------------------------
/** id -> painter(p, o). o: the kit's per-draw object (o.r material ramp, o.mat, o.n stack bucket 0-3). */
const ITEM_ART = {
  // Weapons
  shortsword: (p, o) => { const r = matR(o, STEEL); shadow(p); blade(p, 6, 9, 6, r); hilt(p, 5, 10, r, LEATHER, 2, 1); },
  greatsword: (p, o) => { const r = matR(o, STEEL); shadow(p); blade(p, 5, 10, 9, r, 3); hilt(p, 4, 11, r, LEATHER, 2, 2); },
  crescentblade: (p, o) => { const r = matR(o, STEEL); shadow(p); for (let i = 0; i < 8; i++) { const y = 9 - i + (i > 4 ? (i - 4) >> 1 : 0) - (i < 3 ? 0 : 1); p.px(6 + i, y, r[2]); p.px(6 + i, y + 1, r[1]); p.px(6 + i, y - 1, r[3]); } hilt(p, 5, 10, GOLD, DARK, 2, 1); },
  handaxe: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 4, 13, 10, 4); p.rect(8, 2, 4, 4, r[1]); p.vl(11, 2, 5, r[3]); p.vl(12, 3, 3, r[2]); },
  beardedaxe: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 3, 13, 10, 3); p.rect(9, 2, 3, 4, r[1]); p.rect(11, 2, 2, 8, r[2]); p.vl(13, 3, 7, r[3]); p.px(12, 10, r[1]); },
  mace: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 4, 13, 9, 6); p.disc(10.5, 4.5, 3, r[1]); p.px(10, 1, r[2]); p.px(14, 4, r[2]); p.px(7, 5, r[2]); p.px(10, 8, r[0]); p.px(9, 3, r[3]); },
  flail: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 3, 13, 6, 8); for (let i = 0; i < 4; i++) p.px(7 + i, 7 - i, P.slate2); p.disc(11.5, 3.5, 2.5, r[1]); p.px(11, 0, r[2]); p.px(14, 3, r[2]); p.px(11, 2, r[3]); },
  warhammer: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 4, 13, 9, 4); p.rect(7, 1, 6, 3, r[1]); p.hl(7, 1, 6, r[3]); p.rect(12, 1, 2, 4, r[2]); p.px(6, 2, r[2]); p.px(5, 2, r[0]); },
  pike: (p, o) => { const r = matR(o, STEEL); shadow(p, 8, 6); haft(p, 1, 14, 12, 3); p.px(13, 2, r[2]); p.px(14, 1, r[3]); p.px(13, 1, r[1]); },
  barbedspear: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 2, 14, 10, 5); p.rect(11, 2, 2, 3, r[2]); p.px(13, 1, r[3]); p.px(10, 3, r[1]); p.px(13, 5, r[1]); p.px(9, 4, r[0]); },
  javelin: (p, o) => { const r = matR(o, IRON); shadow(p); p.line(2, 13, 11, 4, WOOD[2]); p.px(12, 3, r[2]); p.px(13, 2, r[3]); p.px(12, 2, r[1]); p.px(3, 13, P.danger); p.px(2, 12, P.danger); },
  spikedclub: (p, o) => { const r = matR(o, WOOD); shadow(p); p.line(4, 13, 9, 6, r[1]); p.ellipse(10.5, 4.5, 3, 3.5, r[2]); for (const [x, y] of [[8, 2], [13, 3], [12, 7], [9, 6]]) p.px(x, y, P.slate3); },
  quarterstaff: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); p.line(2, 14, 13, 2, r[2]); p.line(3, 14, 14, 2, r[1]); p.px(2, 14, P.slate2); p.px(13, 2, P.slate2); p.px(7, 8, LEATHER[1]); p.px(8, 8, LEATHER[1]); },
  hornbow: (p, o) => { const r = matR(o, WOOD); shadow(p); for (let y = 2; y <= 13; y++) { const x = y < 5 ? 10 - (5 - y) : y > 10 ? 10 - (y - 10) : 5 + Math.abs(y - 7) * 0 + 4 - (y > 6 && y < 9 ? 1 : 0); p.px(x, y, r[2]); p.px(x + 1, y, r[1]); } p.vl(12, 2, 12, P.bone); p.px(9, 7, LEATHER[2]); p.px(9, 8, LEATHER[2]); },
  sling: (p, o) => { const r = matR(o, LEATHER); shadow(p); p.line(3, 3, 7, 10, r[2]); p.line(13, 3, 9, 10, r[2]); p.ellipse(8, 11, 2.5, 1.5, r[1]); p.disc(8, 10, 1, P.stone1); p.ring(3, 2, 1, r[1]); },
  // Armour and shields
  mailcoif: (p, o) => { const r = matR(o, IRON); shadow(p); helmShape(p, r, 3, 2, 10, 10); p.rect(6, 6, 4, 4, P.ink); for (let y = 3; y < 13; y += 2) for (let x = 4 + (y & 2 ? 1 : 0); x < 13; x += 2) p.px(x, y, r[3]); },
  greathelm: (p, o) => { const r = matR(o, STEEL); shadow(p); p.rect(3, 2, 10, 11, r[1]); p.hl(4, 2, 8, r[3]); p.vl(3, 3, 9, r[2]); p.vl(12, 3, 10, r[0]); p.hl(4, 6, 8, P.ink); p.vl(8, 7, 5, r[2]); for (let x = 5; x < 12; x += 2) p.px(x, 9, P.ink); },
  bonehelm: (p) => { shadow(p); helmShape(p, LEATHER, 3, 4, 10, 8); for (const [x, y, w] of [[4, 4, 3], [8, 3, 3], [5, 7, 3], [9, 7, 3]]) { p.rect(x, y, w, 2, BONE[2]); p.px(x, y, BONE[3]); } },
  paddedcoif: (p, o) => { const r = matR(o, CLOTH); shadow(p); helmShape(p, r, 3, 2, 10, 10); p.rect(6, 6, 4, 4, P.ink); for (let x = 5; x < 12; x += 2) p.vl(x, 3, 2, r[0]); },
  gauntlets: (p, o) => { const r = matR(o, IRON); shadow(p); for (const x of [2, 8]) { p.rect(x, 6, 5, 6, r[1]); p.hl(x, 6, 5, r[3]); p.hl(x, 8, 5, r[0]); p.rect(x, 3, 4, 3, r[2]); p.vl(x + 4, 4, 3, r[1]); p.rect(x + 1, 12, 3, 1, LEATHER[1]); } },
  greaves: (p, o) => { const r = matR(o, IRON); shadow(p); for (const x of [3, 9]) { p.rect(x, 2, 4, 11, r[1]); p.vl(x, 2, 11, r[2]); p.vl(x + 3, 3, 10, r[0]); p.hl(x, 6, 4, LEATHER[1]); p.px(x + 1, 3, r[3]); } },
  breastplate: (p, o) => { const r = matR(o, STEEL); shadow(p); p.ellipse(8, 8, 5.5, 6, r[1]); p.rect(3, 2, 10, 4, r[1]); p.hl(5, 2, 6, P.ink); p.vl(8, 4, 9, r[3]); p.vl(4, 4, 7, r[2]); p.vl(12, 4, 7, r[0]); p.hl(4, 10, 8, r[0]); },
  scalecoat: (p, o) => { const r = matR(o, IRON); shadow(p); coat(p, r, true, 1); for (let y = 5; y < 14; y += 2) for (let x = 5 + (y & 2 ? 1 : 0); x < 11; x += 2) { p.px(x, y, r[3]); p.px(x, y + 1, r[0]); } },
  plateharness: (p, o) => { const r = matR(o, STEEL); shadow(p); coat(p, r, true, 1); p.rect(2, 3, 3, 3, r[2]); p.rect(11, 3, 3, 3, r[2]); p.vl(8, 4, 9, r[3]); for (const y of [7, 10, 12]) p.hl(5, y, 6, r[0]); p.px(8, 8, GOLD[2]); },
  studdedjerkin: (p, o) => { const r = matR(o, LEATHER); shadow(p); coat(p, r, false); for (let y = 5; y < 13; y += 3) for (let x = 5; x < 11; x += 3) p.px(x, y, P.slate3); },
  buckler: (p, o) => { const r = matR(o, IRON); shadow(p); p.disc(8, 8, 5, r[1]); p.ring(8, 8, 5, r[0]); p.disc(8, 8, 2, r[2]); p.px(7, 7, r[3]); p.px(5, 5, r[3]); },
  kiteshield: (p, o) => { const r = matR(o, WOOD); shadow(p); for (let y = 2; y < 14; y++) { const hw = y < 7 ? 5 : Math.max(0, 5 - ((y - 6) >> 0) * 0.8); p.hl(Math.round(8 - hw), y, Math.round(hw * 2), y < 3 ? r[3] : r[1]); } p.vl(8, 3, 9, P.danger); p.hl(4, 6, 8, P.danger); p.vl(3, 2, 5, r[2]); },
  hideshield: (p, o) => { shadow(p); p.ellipse(8, 8, 5, 6, LEATHER[2]); p.ring(8, 8, 5, WOOD[1]); for (const [x, y] of [[6, 5], [10, 7], [7, 10]]) p.px(x, y, LEATHER[1]); p.px(8, 8, BONE[2]); void o; },
  // Apparel
  gloves: (p, o) => { const r = matR(o, LEATHER); shadow(p); for (const x of [2, 8]) { p.rect(x, 5, 5, 7, r[1]); p.vl(x, 5, 7, r[2]); for (let f = 0; f < 4; f++) p.vl(x + f + (f > 2 ? 0 : 0), 2 + (f & 1), 3, r[f & 1 ? 1 : 2]); p.hl(x, 11, 5, r[0]); } },
  furmittens: (p) => { shadow(p); for (const x of [2, 8]) { p.ellipse(x + 2.5, 7, 3, 4, FUR[2]); p.px(x + 5, 6, FUR[2]); p.rect(x, 10, 6, 3, FUR[3]); p.dither(x, 4, 5, 6, FUR[1], 5); } },
  shoes: (p, o) => { const r = matR(o, LEATHER); shadow(p, 8, 6); for (const x of [2, 9]) { p.rect(x, 8, 5, 4, r[1]); p.rect(x - 1, 10, 6, 2, r[1]); p.hl(x, 8, 5, r[2]); p.hl(x - 1, 12, 6, r[0]); } },
  furboots: (p) => { shadow(p, 8, 6); for (const x of [3, 9]) { p.rect(x, 3, 4, 10, FUR[1]); p.rect(x - 1, 10, 6, 3, FUR[1]); p.rect(x - 1, 3, 6, 2, FUR[3]); p.vl(x, 5, 6, FUR[2]); } },
  dress: (p, o) => { const r = matR(o, Object.freeze([P.plum0, P.plum1, P.rose, P.peach])); shadow(p); for (let y = 3; y < 14; y++) { const hw = y < 7 ? 3 : 3 + ((y - 7) >> 1); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[2]); } p.hl(5, 7, 6, GOLD[2]); p.hl(6, 3, 4, P.ink); },
  vest: (p, o) => { const r = matR(o, CLOTH); shadow(p); coat(p, r, false); p.vl(8, 4, 9, P.ink); for (const y of [6, 9, 11]) p.px(9, y, GOLD[2]); },
  apron: (p, o) => { const r = matR(o, LEATHER); shadow(p); p.rect(4, 5, 8, 9, r[1]); p.rect(5, 2, 6, 3, r[1]); p.vl(4, 5, 9, r[2]); p.hl(2, 6, 12, r[0]); p.rect(6, 9, 4, 3, r[0]); },
  hat: (p, o) => { const r = matR(o, CLOTH); shadow(p, 8, 7); p.ellipse(8, 10, 7, 2, r[1]); p.rect(5, 5, 6, 5, r[1]); p.hl(5, 5, 6, r[2]); p.hl(5, 8, 6, P.danger); p.hl(2, 11, 12, r[0]); },
  woolcap: (p, o) => { const r = matR(o, Object.freeze([P.water, P.shallow, P.mist, P.bone])); shadow(p); p.ellipse(8, 8, 5, 5, r[1]); p.rect(3, 9, 10, 3, r[2]); for (let x = 4; x < 13; x += 2) p.vl(x, 9, 3, r[0]); p.disc(8, 3, 1.5, P.bone); },
  shawl: (p, o) => { const r = matR(o, RAMP.heather); shadow(p); p.rect(2, 3, 12, 3, r[1]); p.hl(2, 3, 12, r[3]); for (let y = 6; y < 12; y++) { const hw = 11 - y; p.hl(8 - hw, y, hw * 2, (y & 1) ? r[1] : r[2]); } for (const [x, y] of [[2, 6], [3, 7], [4, 8], [5, 9], [6, 10], [7, 11], [9, 11], [10, 10], [11, 9], [12, 8], [13, 7], [14, 6]]) p.px(x, y + 1, r[0]); p.vl(8, 6, 5, r[3]); },
  furcoat: (p) => { shadow(p); coat(p, FUR, true, 1); p.rect(4, 3, 8, 2, FUR[3]); p.rect(4, 12, 8, 2, FUR[3]); p.dither(5, 5, 6, 7, FUR[0], 4); },
  // Tools
  shovel: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 4, 2, 7, 9); p.hl(3, 2, 3, WOOD[1]); p.rect(6, 9, 5, 5, r[1]); p.hl(6, 9, 5, r[2]); p.px(8, 13, r[0]); },
  handsaw: (p, o) => { const r = matR(o, STEEL); shadow(p); for (let x = 5; x < 14; x++) { p.vl(x, 6 + ((x - 5) >> 2), 4 - ((x - 5) >> 2), r[2]); if (x & 1) p.px(x, 10, r[0]); } p.rect(1, 5, 4, 5, WOOD[2]); p.rect(2, 6, 2, 3, P.ink); },
  chisels: (p, o) => { const r = matR(o, STEEL); shadow(p); for (const x of [4, 7, 10]) { p.rect(x, 2, 2, 5, WOOD[x === 7 ? 1 : 2]); p.vl(x, 7, 6, r[2]); p.vl(x + 1, 7, 6, r[1]); p.px(x, 13, r[3]); } },
  hoe: (p, o) => { const r = matR(o, IRON); shadow(p); haft(p, 3, 13, 10, 3); p.rect(10, 2, 4, 2, r[1]); p.vl(13, 2, 5, r[2]); },
  fishingrod: (p, o) => { const r = matR(o, IRON); shadow(p); p.line(2, 13, 12, 2, WOOD[2]); p.vl(13, 3, 8, P.mist); p.px(13, 11, r[3]); p.px(12, 12, r[2]); p.px(4, 11, P.danger); p.ring(4, 12, 1, P.slate2); },
  shears: (p, o) => { const r = matR(o, IRON); shadow(p); p.line(4, 12, 12, 3, r[2]); p.line(5, 12, 13, 4, r[1]); p.line(12, 12, 6, 5, r[2]); p.ring(4, 12, 2, r[0]); p.ring(12, 12, 2, r[0]); },
  pestle: (p, o) => { const r = matR(o, STONE); shadow(p); p.ellipse(8, 10, 5, 3.5, r[1]); p.rect(3, 7, 10, 3, r[1]); p.ellipse(8, 7, 4, 1, r[0]); p.hl(3, 7, 10, r[2]); p.line(9, 7, 12, 2, WOOD[2]); p.px(12, 2, WOOD[3]); p.px(7, 7, P.moss3); },
  cookpot: (p, o) => { const r = matR(o, IRON); shadow(p, 8, 6); p.ellipse(8, 10, 6, 4, r[1]); p.rect(2, 6, 12, 4, r[1]); p.hl(2, 6, 12, r[3]); p.vl(2, 6, 5, r[2]); p.ellipse(8, 3, 5, 3, P.ink); p.ellipse(8, 3.5, 4, 2.5, null || P.night); p.hl(3, 6, 10, r[2]); },
  plumbline: (p, o) => { const r = matR(o, IRON); shadow(p); p.rect(2, 2, 12, 3, WOOD[2]); p.px(5, 3, P.water); p.px(6, 3, P.shallow); p.vl(8, 5, 6, P.mist); p.ellipse(8, 12, 1.5, 2, r[2]); p.px(8, 13, r[0]); },
  bellows: (p, o) => { const r = matR(o, IRON); shadow(p); p.ellipse(7, 8, 5, 4, LEATHER[2]); for (let x = 4; x < 11; x += 2) p.vl(x, 5, 7, LEATHER[1]); p.hl(2, 4, 9, WOOD[2]); p.hl(2, 12, 9, WOOD[2]); p.rect(11, 7, 3, 2, r[2]); p.px(14, 7, r[0]); },
  skinknife: (p, o) => { const r = matR(o, STEEL); shadow(p); for (let i = 0; i < 6; i++) { p.px(7 + i, 7 - (i >> 1) - (i > 3 ? 1 : 0), r[2]); p.px(7 + i, 8 - (i >> 1), r[1]); } p.rect(2, 8, 5, 2, BONE[2]); p.px(2, 8, BONE[1]); },
  quillset: (p, o) => { const r = matR(o, IRON); shadow(p); p.line(3, 13, 11, 2, P.bone); p.line(5, 12, 12, 3, P.mist); p.line(6, 10, 9, 4, P.slate3); p.rect(10, 10, 4, 4, r[1]); p.hl(10, 10, 4, P.ink); },
  spindle: (p, o) => { const r = matR(o, WOOD); shadow(p); p.vl(8, 1, 13, r[2]); p.ellipse(8, 11, 4, 1.5, r[1]); p.ellipse(8, 5, 2.5, 2.5, CLOTH[2]); p.line(8, 3, 12, 1, CLOTH[3]); },
  // Decor (packed for hauling: a crated piece with a sign of what is inside)
  fountain: (p, o) => { const r = matR(o, STONE); shadow(p, 8, 6); p.ellipse(8, 11, 6, 2.5, r[1]); p.rect(2, 9, 12, 2, r[2]); p.ellipse(8, 9, 5, 1.5, P.water); p.rect(7, 3, 2, 6, r[2]); p.px(7, 2, P.shallow); p.px(6, 4, P.mist); p.px(10, 4, P.mist); p.px(9, 3, P.shallow); },
  displaycase: (p, o) => { const r = matR(o, WOOD); shadow(p); p.box(3, 2, 10, 12, r); p.rect(4, 3, 8, 6, GLASS[1]); p.px(5, 4, GLASS[3]); p.disc(8, 7, 1.5, GOLD[2]); p.hl(4, 10, 8, r[0]); },
  rug: (p, o) => { const r = matR(o, RAMP.red); shadow(p, 8, 6); p.rect(1, 5, 14, 7, r[1]); p.rect(3, 6, 10, 5, r[2]); p.rect(6, 7, 4, 3, GOLD[2]); p.px(7, 8, r[0]); p.px(8, 8, r[0]); for (let x = 1; x < 15; x += 2) { p.px(x, 4, P.bone); p.px(x, 12, P.bone); } },
  gamingtable: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); p.rect(1, 5, 14, 5, r[1]); p.hl(1, 5, 14, r[3]); p.rect(4, 6, 8, 3, P.bone); for (let x = 5; x < 12; x += 2) p.px(x, 7, P.ink); p.px(6, 6, P.danger); p.px(9, 8, P.water); p.vl(2, 10, 4, r[0]); p.vl(13, 10, 4, r[0]); },
  bust: (p, o) => { const r = matR(o, PALE); shadow(p); p.rect(5, 11, 6, 3, r[1]); p.ellipse(8, 9, 4, 2, r[1]); p.ellipse(8, 5, 2.5, 3, r[2]); p.px(7, 5, r[0]); p.px(9, 5, r[0]); p.px(7, 3, r[3]); },
  obelisk: (p, o) => { const r = matR(o, STONE); shadow(p); for (let y = 2; y < 13; y++) { const hw = 1 + (y - 2) / 5; p.hl(Math.round(8 - hw), y, Math.round(hw * 2), r[1]); p.px(Math.round(8 - hw), y, r[2]); } p.px(8, 1, r[3]); p.rect(4, 12, 8, 2, r[0]); p.px(8, 6, GOLD[2]); p.px(8, 9, GOLD[2]); },
  // Art
  painting: (p) => { shadow(p); p.box(2, 3, 12, 10, GOLD); p.rect(3, 4, 10, 8, P.shallow); p.rect(3, 9, 10, 3, P.moss2); p.disc(11, 6, 1, P.flame); p.line(4, 9, 7, 6, P.slate1); p.line(7, 6, 10, 9, P.slate1); },
  carvedpanel: (p, o) => { const r = matR(o, WOOD); shadow(p); p.box(3, 2, 10, 12, r); p.ring(8, 6, 2, r[0]); p.line(5, 11, 8, 9, r[0]); p.line(8, 9, 11, 11, r[0]); p.px(8, 6, r[3]); },
  mosaic: (p) => { shadow(p); p.rect(2, 2, 12, 12, P.stone1); const c = [P.water, P.gold, P.danger, P.moss3, P.bone, P.shallow]; for (let y = 3; y < 13; y += 2) for (let x = 3; x < 13; x += 2) p.rect(x, y, 1, 1, c[(x * 3 + y * 5) % 6]); p.ring(8, 8, 3, P.gold); },
  // Jewellery and crafts
  brooch: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 3); p.disc(8, 8, 4, r[1]); p.ring(8, 8, 4, r[0]); gemDot(p, 7, 7, P.water, P.mist); p.line(3, 12, 13, 4, r[2]); },
  bracelet: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 4); p.ellipse(8, 9, 5, 3, r[1]); p.ellipse(8, 9, 3.5, 1.8, P.ink); for (let x = 4; x < 13; x += 2) p.px(x, 7, r[3]); },
  earrings: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 4); for (const x of [5, 11]) { p.ring(x, 6, 2, r[1]); p.vl(x, 9, 2, r[2]); gemDot(p, x - 1, 11, P.moss3, P.bone); } },
  pendant: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 3); for (let i = 0; i < 6; i++) { p.px(3 + i, 2 + i, r[2]); p.px(13 - i, 2 + i, r[2]); } p.disc(8, 10, 2.5, r[1]); gemDot(p, 7, 9, P.danger, P.peach); },
  crown: (p, o) => { const r = matR(o, GOLD); shadow(p, 8, 6); p.rect(2, 8, 12, 4, r[1]); p.hl(2, 8, 12, r[3]); for (const x of [2, 6, 10, 13]) p.vl(x, 4, 4, r[2]); p.px(2, 3, r[3]); p.px(13, 3, r[3]); p.vl(8, 3, 5, r[2]); gemDot(p, 4, 9, P.danger); gemDot(p, 7, 9, P.water, P.mist); gemDot(p, 10, 9, P.moss3, P.bone); },
  gemcharm: (p, o) => { const r = o && o.mat ? o.r : RAMP.teal; shadow(p, 8, 3); p.line(4, 2, 8, 7, P.umber2); p.line(12, 2, 8, 7, P.umber2); p.ellipse(8, 10, 3, 3.5, r[1]); p.px(7, 8, r[3]); p.px(9, 12, r[0]); },
  bonering: (p) => { shadow(p, 8, 4); ringShape(p, BONE, null); p.px(6, 6, BONE[3]); },
  shellbracelet: (p) => { shadow(p, 8, 5); p.ellipse(8, 9, 5.5, 3.5, P.umber1); p.ellipse(8, 9, 4, 2, null || P.ink); for (const [x, y] of [[3, 9], [5, 6], [8, 5], [11, 6], [13, 9], [11, 12], [5, 12]]) { p.px(x, y, P.bone); p.px(x + 1, y, P.peach); } },
  glassfigurine: (p) => { shadow(p); p.ellipse(8, 10, 4, 3, GLASS[1]); p.disc(11, 6, 2, GLASS[1]); p.px(12, 5, GLASS[3]); p.vl(6, 12, 2, GLASS[0]); p.vl(10, 12, 2, GLASS[0]); p.px(5, 9, GLASS[3]); p.px(3, 8, GLASS[2]); },
  bonebeads: (p) => { shadow(p); strand(p, [BONE[2], BONE[1], BONE[3]]); },
  glassbeads: (p) => { shadow(p); strand(p, [P.water, P.danger, P.gold, P.teal]); },
  bonecomb: (p) => { shadow(p); p.rect(3, 4, 10, 3, BONE[2]); p.hl(3, 4, 10, BONE[3]); for (let x = 3; x < 13; x++) if (!(x & 1)) p.vl(x, 7, 5, BONE[1]); p.px(8, 5, BONE[0]); },
  inlaybox: (p) => { shadow(p); p.box(2, 5, 12, 8, DARK); p.rect(3, 4, 10, 2, DARK[2]); for (const [x, y] of [[4, 8], [7, 9], [10, 8], [5, 11], [9, 11]]) p.px(x, y, BONE[3]); p.ring(7, 9, 1, BONE[2]); },
  cutglassbowl: (p) => { shadow(p, 8, 6); p.ellipse(8, 9, 6, 4, GLASS[1]); p.ellipse(8, 7, 5, 1.5, GLASS[0]); for (let x = 3; x < 14; x += 2) p.line(x, 8, x + 1, 12, GLASS[2]); p.px(5, 9, GLASS[3]); p.rect(6, 13, 4, 1, GLASS[0]); },
  // Dishes
  porridge: (p) => { shadow(p); bowl(p, P.sand, P.bone); },
  stew: (p) => { shadow(p); bowl(p, P.umber2, P.orange); p.px(8, 8, P.moss3); },
  meatpie: (p) => { shadow(p); pie(p, RAMP.sandy, P.ember1); },
  fishpie: (p) => { shadow(p); pie(p, RAMP.sandy, P.mist, true); },
  rootroast: (p) => { shadow(p); plate(p); for (const [x, y] of [[5, 9], [8, 10], [10, 8]]) { p.ellipse(x + 1, y, 2, 1.2, P.orange); p.px(x, y - 1, P.gold); } p.px(9, 9, P.moss3); },
  mushbroth: (p) => { shadow(p); bowl(p, P.umber1, P.teal); p.px(7, 7, P.mist); },
  appletart: (p) => { shadow(p); pie(p, RAMP.sandy, P.danger, true); },
  berrytart: (p) => { shadow(p); pie(p, RAMP.sandy, P.plum1, true); },
  flatbread: (p) => { shadow(p); p.ellipse(7, 10, 5, 2.5, P.tan); p.ellipse(9, 8, 5, 2.5, P.sand); for (const [x, y] of [[7, 8], [10, 7], [11, 9]]) p.px(x, y, P.umber3); },
  omelette: (p) => { shadow(p); plate(p); p.ellipse(8, 10, 4.5, 1.8, P.gold); p.px(6, 9, P.moss3); p.px(10, 10, P.moss3); p.hl(5, 11, 6, P.orange); },
  cheeseloaf: (p) => { shadow(p); p.ellipse(8, 9, 6, 4, P.tan); p.ellipse(8, 8, 5, 2.5, P.sand); p.rect(6, 7, 4, 3, P.gold); p.hl(3, 12, 10, P.umber3); },
  jerky: (p) => { shadow(p); for (const [x, y] of [[3, 5], [6, 8], [9, 4]]) { p.line(x, y, x + 3, y + 5, P.ember0); p.line(x + 1, y, x + 4, y + 5, P.umber2); } },
  driedfruit: (p) => { shadow(p); for (const [x, y, c] of [[4, 9, P.orange], [7, 10, P.plum1], [10, 9, P.ember1], [6, 7, P.gold], [9, 7, P.danger], [8, 12, P.orange]]) { p.disc(x, y, 1.2, c); p.px(x - 1, y - 1, P.peach); } },
  jam: (p) => { shadow(p); p.rect(4, 5, 8, 9, CLAY[2]); p.rect(5, 7, 6, 6, P.plum1); p.px(6, 8, P.rose); p.rect(3, 3, 10, 2, CLOTH[2]); p.hl(3, 5, 10, P.umber1); },
  sausage: (p) => { shadow(p); for (const [x, y] of [[3, 8], [7, 10], [8, 6]]) { p.ellipse(x + 2.5, y, 3, 1.5, P.ember1); p.px(x + 1, y - 1, P.orange); } p.line(3, 3, 13, 3, P.umber1); p.vl(5, 3, 4, P.umber1); },
  biscuit: (p) => { shadow(p); for (const [x, y] of [[3, 8], [8, 9], [5, 4]]) { p.box(x, y, 5, 4, RAMP.sandy); p.px(x + 2, y + 2, P.umber2); } },
  pickledfish: (p) => { shadow(p); p.rect(4, 4, 8, 10, GLASS[1]); p.vl(4, 4, 10, GLASS[2]); p.ellipse(8, 9, 3, 1.5, P.slate3); p.ellipse(7, 11, 3, 1.5, P.mist); p.rect(4, 3, 8, 1, WOOD[2]); p.px(10, 6, P.moss3); },
  smokedcheese: (p) => { shadow(p); p.ellipse(8, 10, 6, 3, P.umber2); p.rect(2, 7, 12, 3, P.umber2); p.ellipse(8, 7, 6, 2, P.tan); p.px(6, 7, P.umber1); p.px(10, 6, P.umber1); },
  // Drinks
  ciderwort: (p) => { shadow(p); p.box(3, 4, 10, 9, WOOD); p.hl(3, 6, 10, IRON[2]); p.hl(3, 10, 10, IRON[2]); p.disc(8, 8, 1.5, P.gold); },
  cider: (p) => { shadow(p); jug(p, CLAY); p.px(7, 3, P.gold); },
  cordial: (p) => { shadow(p); bottle(p, P.plum1); },
  herbtea: (p) => { shadow(p); cup(p, CLAY, P.moss2); p.px(6, 3, P.mist); p.px(7, 2, P.mist); p.px(8, 4, P.mist); },
  mulledwine: (p) => { shadow(p); cup(p, IRON, P.ember0); p.px(6, 3, P.mist); p.px(8, 2, P.mist); p.px(5, 6, P.orange); },
  brandy: (p) => { shadow(p); bottle(p, P.orange, GLASS, WOOD, 5); p.px(6, 10, P.gold); },
  grainspirit: (p) => { shadow(p); bottle(p, P.mist); },
  honeyspirit: (p) => { shadow(p); bottle(p, P.gold); p.px(7, 11, P.flame); },
  bitters: (p) => { shadow(p); bottle(p, P.moss1, Object.freeze([P.moss0, P.leaf, P.moss2, P.moss3])); },
  // Medicine
  splint: (p) => { shadow(p); p.rect(4, 2, 2, 12, WOOD[2]); p.rect(10, 2, 2, 12, WOOD[2]); for (const y of [4, 8, 12]) p.hl(3, y, 10, P.bone); },
  tincture: (p) => { shadow(p); bottle(p, P.moss2, Object.freeze([P.umber0, P.umber2, P.umber3, P.tan]), DARK, 5); p.rect(6, 8, 4, 2, P.bone); },
  spiritwash: (p) => { shadow(p); bottle(p, P.mist); p.rect(6, 8, 4, 3, P.bone); p.vl(8, 8, 3, P.danger); p.hl(6, 9, 4, P.danger); },
  tonic: (p) => { shadow(p); bottle(p, P.gold, CLAY, WOOD, 5); p.px(7, 10, P.moss3); },
  burnsalve: (p) => { shadow(p); p.ellipse(8, 10, 5, 3, IRON[2]); p.rect(3, 7, 10, 3, IRON[2]); p.ellipse(8, 7, 5, 2, P.teal); p.px(6, 6, P.mist); },
  suturekit: (p) => { shadow(p); p.box(2, 5, 12, 8, LEATHER); p.line(4, 7, 9, 7, P.bone); p.ring(11, 9, 2, P.slate3); p.vl(6, 9, 3, P.mist); p.px(6, 8, P.danger); },
  // Instruments
  lute: (p) => { shadow(p); p.ellipse(6, 10, 4, 3.5, WOOD[2]); p.disc(6, 10, 1, P.ink); p.line(8, 8, 13, 2, DARK[1]); p.line(9, 8, 14, 2, DARK[2]); p.rect(13, 1, 2, 2, DARK[1]); p.line(4, 11, 13, 3, P.bone); },
  handbells: (p) => { shadow(p); for (const [x, s] of [[4, 3], [9, 2], [12, 1]]) { p.ellipse(x, 10 - s, 2 + s * 0.4, 3, GOLD[2]); p.hl(x - 2 - (s >> 1), 12 - s, 5 + s, GOLD[1]); p.vl(x, 4 - s, 3, WOOD[2]); p.px(x - 1, 8 - s, GOLD[3]); } },
  zither: (p) => { shadow(p, 8, 6); p.box(1, 4, 14, 8, WOOD); for (let y = 5; y < 11; y++) p.hl(2, y, 12, (y & 1) ? P.bone : WOOD[1]); p.disc(9, 8, 1.5, P.ink); },
  ocarina: (p) => { shadow(p); p.ellipse(8, 9, 5, 3.5, CLAY[2]); p.rect(12, 7, 2, 2, CLAY[2]); for (const x of [5, 7, 9]) p.px(x, 8, P.ink); p.px(7, 11, P.ink); p.px(5, 7, CLAY[3]); },
  wardrum: (p) => { shadow(p, 8, 6); p.rect(2, 5, 12, 8, P.ember1); p.ellipse(8, 5, 6, 2, P.bone); p.ellipse(8, 13, 6, 1.5, P.ember0); for (let x = 3; x < 14; x += 3) p.line(x, 6, x + 1, 12, P.gold); p.line(9, 1, 13, 4, WOOD[2]); },
  glasschimes: (p) => { shadow(p); p.hl(2, 2, 12, WOOD[2]); for (const [x, h] of [[3, 7], [6, 10], [9, 8], [12, 6]]) { p.vl(x, 3, 1, P.slate2); p.vl(x, 4, h, GLASS[1]); p.px(x, 4, GLASS[3]); } },
  // Toys and games
  spintop: (p) => { shadow(p); p.ellipse(8, 7, 5, 3, P.danger); p.hl(3, 7, 10, P.gold); for (let y = 9; y < 13; y++) p.hl(8 - (13 - y), y, (13 - y) * 2, P.water); p.vl(8, 2, 3, WOOD[2]); p.px(8, 13, P.slate2); },
  ragdoll: (p) => { shadow(p); p.disc(8, 4, 2.5, P.peach); p.px(7, 4, P.ink); p.px(9, 4, P.ink); p.rect(5, 2, 6, 1, P.umber3); p.rect(5, 7, 6, 5, P.rose); p.hl(5, 9, 6, P.bone); p.rect(3, 7, 2, 4, P.peach); p.rect(11, 7, 2, 4, P.peach); p.rect(6, 12, 1, 2, P.peach); p.rect(9, 12, 1, 2, P.peach); },
  toycart: (p) => { shadow(p, 8, 6); p.box(2, 5, 12, 5, WOOD); p.disc(5, 11, 2, DARK[1]); p.disc(11, 11, 2, DARK[1]); p.px(5, 11, P.gold); p.px(11, 11, P.gold); p.line(14, 6, 15, 3, P.bone); },
  puzzlebox: (p) => { shadow(p); p.box(3, 3, 10, 10, DARK); for (const [x, y, w] of [[4, 5, 4], [8, 8, 4], [4, 10, 3]]) { p.hl(x, y, w, WOOD[3]); p.hl(x, y + 1, w, DARK[0]); } p.px(10, 5, GOLD[2]); },
  dice: (p) => { shadow(p); for (const [x, y, n] of [[2, 6, 3], [8, 4, 5]]) { p.box(x, y, 6, 6, BONE); const d = [[2, 2], [4, 4], [3, 3], [2, 4], [4, 2]].slice(0, n); for (const [dx, dy] of d) p.px(x + dx - 0.5, y + dy - 0.5, P.ink); } },
  cairnboard: (p) => { shadow(p, 8, 6); p.box(1, 4, 14, 9, WOOD); p.rect(3, 6, 10, 5, P.sand); p.hl(3, 8, 10, P.umber1); p.vl(8, 6, 5, P.umber1); for (const [x, y, c] of [[4, 7, P.slate2], [6, 9, P.slate2], [10, 7, P.bone], [11, 10, P.bone]]) p.px(x, y, c); },
  marbles: (p) => { shadow(p); for (const [x, y, c] of [[5, 9, P.water], [8, 11, P.danger], [10, 8, P.gold], [7, 6, P.teal], [11, 11, P.moss3]]) { p.disc(x, y, 1.5, c); p.px(x - 1, y - 1, P.bone); } },
  kite: (p) => { shadow(p); p.line(8, 1, 13, 6, P.gold); p.line(13, 6, 8, 11, P.gold); p.line(8, 11, 3, 6, P.danger); p.line(3, 6, 8, 1, P.danger); for (let y = 3; y < 10; y++) { const hw = 5 - Math.abs(6 - y); p.hl(8 - hw + 1, y, Math.max(1, hw * 2 - 1), y < 6 ? P.flame : P.orange); } p.line(8, 11, 6, 14, P.bone); p.px(5, 13, P.water); },
  toysoldiers: (p) => { shadow(p, 8, 6); for (const x of [3, 7, 11]) { p.disc(x, 4, 1, P.peach); p.rect(x - 1, 5, 3, 5, P.danger); p.rect(x - 1, 10, 3, 3, P.water); p.vl(x + 2, 2, 7, P.slate3); p.px(x - 1, 3, P.ink); p.px(x, 3, P.ink); } },
  whistle: (p) => { shadow(p); p.rect(3, 7, 10, 3, BONE[2]); p.hl(3, 7, 10, BONE[3]); p.rect(3, 7, 2, 3, BONE[1]); p.px(7, 8, P.ink); p.ring(13, 8, 1, P.umber1); },
  // Books and scrolls
  scroll: (p) => { shadow(p); scrollShape(p); },
  almanac: (p) => { shadow(p); book(p, Object.freeze([P.deep, P.water, P.shallow])); p.disc(7, 6, 1.5, P.gold); p.px(5, 10, P.bone); p.px(8, 9, P.bone); },
  herbal: (p) => { shadow(p); book(p, Object.freeze([P.moss0, P.moss1, P.moss2])); p.line(6, 10, 7, 5, P.moss3); p.px(5, 7, P.moss3); p.px(8, 6, P.moss3); },
  songbook: (p) => { shadow(p); book(p, Object.freeze([P.plum0, P.plum1, P.rose])); p.vl(7, 5, 5, P.bone); p.rect(5, 9, 2, 2, P.bone); p.px(8, 5, P.bone); },
  bestiary: (p) => { shadow(p); book(p, Object.freeze([P.umber0, P.umber2, P.umber3])); p.ellipse(7, 8, 2.5, 1.5, P.sand); p.px(9, 7, P.sand); p.px(5, 9, P.sand); p.px(9, 9, P.sand); },
  atlas: (p) => { shadow(p); book(p, Object.freeze([P.ember0, P.ember1, P.orange]), 2, 3, 12, 10); p.ring(7, 8, 2, P.gold); p.vl(7, 5, 6, P.gold); p.hl(4, 8, 6, P.gold); },
  treatise: (p) => { shadow(p); book(p, IRON); p.rect(5, 5, 4, 4, P.ember1); p.px(6, 6, P.flame); p.px(7, 7, P.orange); },
  primer: (p) => { shadow(p); book(p, Object.freeze([P.ember1, P.orange, P.gold]), 4, 4, 8, 9); p.px(6, 6, P.ink); p.px(7, 7, P.ink); p.px(6, 9, P.ink); },
  // A good per people
  paintedware: (p) => { shadow(p, 8, 6); p.ellipse(8, 9, 6, 3.5, PALE[2]); p.ellipse(8, 9, 4, 2, P.water); p.px(6, 8, P.gold); p.px(9, 9, P.danger); p.ellipse(8, 5, 4, 2, PALE[1]); p.ellipse(8, 5, 2.5, 1, P.water); },
  grovecharm: (p) => { shadow(p, 8, 3); p.ring(8, 7, 4, WOOD[1]); p.ring(8, 7, 3, P.moss2); p.px(8, 3, P.moss3); p.px(5, 9, P.moss3); p.px(11, 6, P.leaf); p.vl(8, 11, 3, P.umber2); },
  gravenbar: (p) => { shadow(p, 8, 6); p.rect(2, 6, 12, 5, IRON[2]); p.hl(3, 5, 10, IRON[3]); p.hl(2, 10, 12, IRON[0]); for (let x = 4; x < 12; x += 2) p.px(x, 8, IRON[0]); p.px(5, 7, P.gold); p.px(10, 7, P.gold); },
  firejar: (p) => { shadow(p); p.ellipse(8, 10, 4.5, 4, CLAY[1]); p.rect(6, 3, 4, 4, CLAY[1]); p.rect(5, 2, 6, 2, CLAY[2]); p.px(8, 1, P.flame); p.px(7, 1, P.orange); p.hl(4, 9, 9, P.ember1); },
  seedbundle: (p) => { shadow(p); sack(p, CLOTH); for (const [x, y] of [[6, 9], [9, 10], [7, 12], [10, 8]]) p.px(x, y, P.gold); p.px(8, 3, P.moss3); },
  pearlbox: (p) => { shadow(p); p.box(2, 5, 12, 8, Object.freeze([P.deep, P.water, P.shallow, P.mist])); p.rect(3, 4, 10, 2, P.shallow); for (const [x, y] of [[4, 8], [7, 10], [10, 8], [12, 11]]) { p.px(x, y, P.bone); p.px(x + 1, y, P.mist); } p.disc(8, 7, 1, P.bone); },
  saddlecloth: (p) => { shadow(p, 8, 6); p.rect(1, 4, 14, 9, P.danger); for (const [y, c] of [[5, P.gold], [7, P.water], [9, P.gold], [11, P.water]]) p.hl(1, y, 14, c); p.vl(1, 4, 9, P.ember0); for (let x = 1; x < 15; x += 2) p.px(x, 13, P.bone); },
  glowlantern: (p) => { shadow(p); p.rect(5, 4, 6, 8, P.moss2); p.rect(6, 5, 4, 6, P.teal); p.px(7, 7, P.bone); p.px(8, 8, P.mist); p.hl(4, 3, 8, IRON[1]); p.hl(4, 12, 8, IRON[1]); p.ring(8, 1, 1, IRON[2]); },
  cruciblepot: (p) => { shadow(p, 8, 6); for (const [x, y, s] of [[3, 8, 3], [8, 6, 4], [12, 9, 2]]) { p.rect(x - s, y - s, s * 2, s * 2 + 1, CLAY[1]); p.hl(x - s, y - s, s * 2, P.ink); p.vl(x - s, y - s + 1, s * 2, CLAY[2]); } p.px(8, 3, P.ember1); },
  mourncandle: (p) => { shadow(p); for (const [x, h] of [[5, 9], [8, 11], [11, 8]]) { p.rect(x - 1, 14 - h, 2, h, P.slate3); p.px(x - 1, 14 - h, P.mist); p.px(x - 1, 13 - h, P.flame); p.px(x - 1, 12 - h, P.gold); } },
  // Building materials
  glazegreen: (p) => { shadow(p); bricks(p, Object.freeze([P.moss0, P.moss1, P.moss2, P.moss3]), P.teal); },
  glazeblue: (p) => { shadow(p); bricks(p, Object.freeze([P.deep, P.deep, P.water, P.shallow]), P.shallow); },
  glazered: (p) => { shadow(p); bricks(p, RAMP.red, P.orange); },
  glazewhite: (p) => { shadow(p); bricks(p, PALE, P.bone); },
  whiteblock: (p, o) => { shadow(p); blockStack(p, PALE, o && o.mat ? o.r[1] : null); },
  carvedblock: (p, o) => { const r = matR(o, STONE); shadow(p); blockStack(p, r, r[0]); },
  mortar: (p) => { shadow(p); sack(p, Object.freeze([P.stone1, P.mist, P.bone, P.bone])); p.rect(6, 7, 4, 2, P.slate3); },
  beam: (p, o) => { const r = matR(o, WOOD); shadow(p, 8, 6); for (const y of [5, 9]) { p.box(1, y, 14, 3, r); p.px(14, y + 1, r[0]); p.px(4, y + 1, r[0]); } },
  nails: (p) => { shadow(p); for (const [x, y] of [[3, 4], [6, 6], [9, 3], [11, 7], [5, 10], [10, 11]]) { p.line(x, y, x + 2, y + 3, IRON[2]); p.px(x, y, IRON[3]); } },
  pigment: (p) => { shadow(p, 8, 6); for (const [x, c] of [[3, P.danger], [8, P.water], [13, P.gold]]) { p.ellipse(x, 10, 2.5, 2, CLAY[1]); p.ellipse(x, 9, 2, 1, c); } p.line(5, 4, 11, 7, WOOD[2]); },
  canvas: (p) => { shadow(p); p.box(2, 2, 12, 12, WOOD); p.rect(3, 3, 10, 10, P.bone); p.px(4, 4, P.mist); p.hl(3, 12, 10, P.sand); },
  bonesplinters: (p) => { shadow(p); for (const [x, y] of [[3, 6], [6, 9], [9, 5], [8, 11]]) { p.rect(x, y, 4, 2, BONE[2]); p.px(x, y, BONE[3]); p.px(x + 3, y + 1, BONE[1]); } },
};
/** Every item kind drawn here (keys.js registers item.<id> for each); v0.9.7 ITM: a retired kind's drawing stays for the
 *  ship step to delete, its key goes with the row. */
export const WARE_ITEM_KEYS = Object.freeze(Object.keys(ITEM_ART).filter((k) => !(RETIRE_ITEMS && Object.hasOwn(RETIRED_ITEMS, k))));

// ---- structures -------------------------------------------------------------------------------------------------
/** [id, base, tint, w, h] as keys.js registers them (struct.<id>). */
export const WARE_STRUCTS = Object.freeze([['bonecarver', 'wareshop', 'wood', 2, 1], ['distillery', 'wareshop', 'stone', 2, 2], ['toymaker', 'wareshop', 'wood', 2, 1],
  ['fountain', 'waredecor', 'stone', 2, 2], ['displaycase', 'waredecor', 'wood', 1, 1], ['rug', 'waredecor', 'wood', 1, 1], ['gamingtable', 'waredecor', 'wood', 2, 1],
  ['bust', 'waredecor', 'stone', 1, 1], ['burialurn', 'waredecor', 'stone', 1, 1], ['obelisk', 'waredecor', 'stone', 1, 1],
  ['fishery', 'wareshop', 'wood', 2, 2]]);   // v0.9.0 W7-SHIP: the Fishery's own picture (its data art 'farm' is an icon)
const kOf = (o) => (o.key || '').replace(/^(item|struct)\./, '');
/** A workbench top: a plank board w wide at y with legs, lit edge. */
function bench(p, x, y, w, r = WOOD) { p.rect(x, y, w, 3, r[1]); p.hl(x, y, w, r[3]); p.hl(x, y + 2, w, r[0]); p.vl(x + 1, y + 3, 4, r[0]); p.vl(x + w - 2, y + 3, 4, r[0]); }
export const WARE_PARTS = Object.freeze({
  // Items: o.key item.<kind>, o.n the stack bucket (a second copy peeks out behind a fuller stack of small goods)
  ware(p, o) {
    const f = ITEM_ART[kOf(o)];
    if (!f) return;
    f(p, o);
  },
  // The three benches: bone carver (a saw horse, bones and finished beads), still (copper pot, coil and fire), toymaker
  wareshop(p, o) {
    const k = kOf(o), W = o.W, Hh = o.H;
    if (k === 'distillery') {
      p.shadow(W / 2, Hh - 2, W / 2 - 2, 2, 6);
      p.rect(3, Hh - 12, 14, 10, BRICK[1]); for (let y = Hh - 12; y < Hh - 2; y += 3) p.hl(3, y, 14, BRICK[0]); p.rect(7, Hh - 7, 6, 4, P.night);
      p.px(8, Hh - 5, P.orange); p.px(10, Hh - 4, P.flame); p.px(9, Hh - 5, P.gold);
      p.ellipse(10, Hh - 18, 8, 7, RAMP.copper[2]); p.ellipse(10, Hh - 19, 6, 5, RAMP.copper[3]); p.px(7, Hh - 22, P.bone);
      p.rect(9, Hh - 29, 3, 5, RAMP.copper[1]); p.line(11, Hh - 29, 22, Hh - 24, RAMP.copper[2]); p.line(11, Hh - 28, 22, Hh - 23, RAMP.copper[1]);
      for (let y = Hh - 22; y < Hh - 8; y += 3) { p.ellipse(25, y, 4, 1.2, RAMP.copper[2]); p.px(28, y, RAMP.copper[0]); }
      p.rect(22, Hh - 6, 6, 5, WOOD[1]); p.hl(22, Hh - 6, 6, WOOD[3]); p.ellipse(25, Hh - 6, 2.5, 0.8, P.gold);
      return;
    }
    if (k === 'fishery') {
      // v0.9.0 W7-SHIP: a drying rack of split fish behind, a gutting table with a fish and a knife, a basket of catch
      const r = o.r || WOOD, FISH = [P.slate2, P.mist, P.shallow];
      p.shadow(W / 2, Hh - 2, W / 2 - 2, 2, 6);
      p.vl(3, Hh - 30, 22, r[1]); p.vl(4, Hh - 30, 22, r[0]); p.vl(W - 5, Hh - 30, 22, r[1]); p.vl(W - 4, Hh - 30, 22, r[0]);
      p.hl(2, Hh - 30, W - 4, r[2]); p.hl(2, Hh - 29, W - 4, r[0]);
      for (let x = 7; x < W - 6; x += 4) { p.vl(x, Hh - 28, 1, P.bone); p.rect(x - 1, Hh - 27, 3, 6, FISH[(x >> 2) % 3]); p.px(x, Hh - 26, P.orange); p.px(x - 1, Hh - 21, FISH[0]); p.px(x + 1, Hh - 21, FISH[0]); }
      bench(p, 2, Hh - 11, W - 12, r);
      p.ellipse(10, Hh - 13, 5, 1.6, FISH[1]); p.px(5, Hh - 13, FISH[0]); p.px(14, Hh - 14, P.ink); p.hl(7, Hh - 12, 6, FISH[2]);
      p.line(16, Hh - 13, 19, Hh - 14, IRON[2]); p.px(20, Hh - 14, WOOD[1]);
      p.ellipse(W - 6, Hh - 5, 4, 3, WOOD[2]); p.ellipse(W - 6, Hh - 7, 4, 1.4, WOOD[1]); p.hl(W - 9, Hh - 5, 6, WOOD[0]);
      p.px(W - 7, Hh - 8, FISH[1]); p.px(W - 5, Hh - 8, FISH[2]); p.px(W - 6, Hh - 9, FISH[1]);
      return;
    }
    const r = o.r || WOOD;
    bench(p, 1, Hh - 9, W - 2, r);
    if (k === 'bonecarver') {
      for (const [x, y] of [[3, Hh - 12], [7, Hh - 11], [5, Hh - 13]]) { p.rect(x, y, 4, 1, BONE[2]); p.px(x, y - 1, BONE[3]); p.px(x + 3, y - 1, BONE[3]); }
      p.ellipse(16, Hh - 12, 3, 2, P.stone1); p.px(15, Hh - 13, P.mist);
      for (let i = 0; i < 5; i++) p.disc(21 + i * 2, Hh - 11, 0.8, i & 1 ? BONE[1] : BONE[3]);
      p.vl(W - 4, -10, Hh, r[1]); p.hl(W - 10, -10, 7, r[2]);
      for (const [x, h] of [[W - 9, 6], [W - 7, 4]]) { p.vl(x, -9, 1, P.slate2); p.rect(x - 1, -8, 3, h, BONE[2]); }
      p.line(10, Hh - 14, 14, Hh - 18, IRON[2]); p.line(11, Hh - 14, 15, Hh - 18, IRON[1]);
      return;
    }
    // toymaker: a top, a cart and a doll on the bench, a kite pinned to the wall behind
    p.ellipse(5, Hh - 11, 3, 1.8, P.danger); p.vl(5, Hh - 15, 3, WOOD[3]);
    p.rect(10, Hh - 13, 6, 3, WOOD[2]); p.px(11, Hh - 10, P.ink); p.px(14, Hh - 10, P.ink);
    p.disc(21, Hh - 15, 1.5, P.peach); p.rect(20, Hh - 13, 3, 3, P.rose);
    p.line(W - 9, -12, W - 4, -7, P.gold); p.line(W - 4, -7, W - 9, -2, P.danger); p.line(W - 9, -2, W - 14, -7, P.gold); p.line(W - 14, -7, W - 9, -12, P.danger);
    for (let j = -4; j <= 4; j++) { const h = 4 - Math.abs(j); p.dither(W - 9 - h, j - 7, 2 * h + 1, 1, P.flame, 8); } p.line(W - 9, -2, W - 11, 3, P.bone);
    p.line(26, Hh - 13, 29, Hh - 17, IRON[2]);
  },
  // Placed decor: the stack's material tints stone and wood pieces
  waredecor(p, o) {
    const k = kOf(o), W = o.W, Hh = o.H, r = o.r || STONE;
    if (k === 'fountain') {
      p.shadow(W / 2, Hh - 3, W / 2 - 1, 3, 6);
      p.ellipse(W / 2, Hh - 9, 14, 7, r[1]); p.ellipse(W / 2, Hh - 11, 14, 6, r[2]); p.ellipse(W / 2, Hh - 11, 12, 4.5, P.water);
      p.ellipse(W / 2 - 3, Hh - 12, 4, 1, P.shallow); p.px(W / 2 + 5, Hh - 10, P.mist);
      p.rect(W / 2 - 2, Hh - 30, 4, 19, r[1]); p.vl(W / 2 - 2, Hh - 30, 19, r[3]); p.vl(W / 2 + 1, Hh - 29, 18, r[0]);
      p.ellipse(W / 2, Hh - 30, 5, 2, r[2]); p.ellipse(W / 2, Hh - 30, 3.5, 1, P.shallow);
      for (const [dx, dy] of [[-4, -28], [-6, -25], [-7, -21], [-8, -17], [4, -28], [6, -25], [7, -21], [8, -17]]) p.px(W / 2 + dx, Hh + dy, P.mist);
      p.px(W / 2, Hh - 33, P.shallow); p.px(W / 2, Hh - 34, P.mist);
      return;
    }
    if (k === 'displaycase') {
      const w = o.r || WOOD;
      p.shadow(8, Hh - 2, 7, 2, 6);
      p.box(1, -12, 14, Hh + 11, w); p.rect(2, -11, 12, 10, GLASS[1]); p.px(3, -10, GLASS[3]); p.px(4, -9, GLASS[3]);
      p.disc(6, -5, 1.5, GOLD[2]); p.rect(9, -7, 3, 4, P.danger); p.px(10, -8, P.gold); p.hl(2, -1, 12, w[0]); p.rect(3, 2, 10, Hh - 6, w[2]); p.hl(3, 6, 10, w[0]);
      return;
    }
    if (k === 'rug') {
      p.rect(0, 2, 16, 12, RAMP.red[1]); p.rect(2, 4, 12, 8, RAMP.red[2]); p.rect(5, 6, 6, 4, P.gold); p.rect(7, 7, 2, 2, RAMP.red[0]);
      for (let x = 0; x < 16; x += 2) { p.px(x, 1, P.bone); p.px(x, 14, P.bone); } p.hl(0, 13, 16, RAMP.red[0]);
      return;
    }
    if (k === 'gamingtable') {
      const w = o.r || WOOD;
      p.shadow(W / 2, Hh - 2, W / 2 - 2, 2, 6);
      p.rect(1, 1, W - 2, 8, w[1]); p.hl(1, 1, W - 2, w[3]); p.hl(1, 8, W - 2, w[0]);
      p.rect(9, 2, 14, 6, P.bone); for (let x = 10; x < 23; x += 2) { p.px(x, 3, P.umber1); p.px(x + 1, 6, P.umber1); } p.hl(9, 5, 14, P.umber2);
      for (const [x, y, c] of [[11, 3, P.slate2], [14, 6, P.slate2], [18, 3, P.bone], [20, 6, P.danger]]) p.disc(x, y, 0.8, c);
      p.rect(2, 9, 2, Hh - 9, w[0]); p.rect(W - 4, 9, 2, Hh - 9, w[0]);
      return;
    }
    if (k === 'bust') {
      p.shadow(8, Hh - 2, 6, 2, 6);
      p.rect(3, Hh - 10, 10, 9, r[1]); p.hl(3, Hh - 10, 10, r[3]); p.vl(12, Hh - 9, 8, r[0]);
      p.ellipse(8, Hh - 12, 5, 2.5, r[1]); p.rect(7, Hh - 16, 2, 4, r[1]);
      p.ellipse(8, Hh - 20, 3.5, 4.5, r[2]); p.px(7, Hh - 20, r[0]); p.px(9, Hh - 20, r[0]); p.px(8, Hh - 18, r[0]); p.hl(5, Hh - 24, 6, r[3]);
      return;
    }
    if (k === 'burialurn') {   // v0.12.3: a glazed urn with a gold band on a low stone
      p.shadow(8, Hh - 2, 6, 2, 6);
      p.rect(3, Hh - 5, 10, 4, r[1]); p.hl(3, Hh - 5, 10, r[3]); p.hl(3, Hh - 2, 10, r[0]);
      p.ellipse(8, Hh - 11, 5, 5.5, P.deep); p.ellipse(7, Hh - 12, 3.5, 4, P.water); p.vl(5, Hh - 14, 4, P.mist);
      p.hl(4, Hh - 11, 9, GOLD[2]); p.hl(4, Hh - 10, 9, GOLD[1]);
      p.rect(6, Hh - 18, 4, 2, P.deep); p.hl(5, Hh - 18, 6, GOLD[1]); p.hl(6, Hh - 19, 4, P.water); p.px(8, Hh - 20, GOLD[2]);
      return;
    }
    // obelisk
    p.shadow(8, Hh - 2, 6, 2, 6);
    p.rect(2, Hh - 5, 12, 4, r[0]); p.hl(2, Hh - 5, 12, r[2]);
    for (let y = -14; y < Hh - 5; y++) { const hw = 2 + Math.floor((y + 14) / 8); p.hl(8 - hw, y, hw * 2, r[1]); p.px(8 - hw, y, r[3]); p.px(7 + hw, y, r[0]); }
    p.px(7, -16, r[3]); p.px(8, -16, r[2]); p.hl(7, -15, 2, r[2]);
    for (let y = -8; y < Hh - 7; y += 4) { p.px(8, y, GOLD[2]); p.px(7, y + 1, r[0]); }
  },
});
/** Native px each base draws above its footprint (index.js topOf). */
export const WARE_TOP = Object.freeze({ ware: 0, wareshop: 18, waredecor: 18 });

// ---- v0.11.0 MART: the shapes goods.js draws the older goods with ----
export { matR, shadow, blade, hilt, haft, helmShape, coat, bottle, jug, plate, book, bricks, sack, ringShape };
