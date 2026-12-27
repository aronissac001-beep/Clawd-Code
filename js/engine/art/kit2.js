// Stage 2 structure kit (owner D; doc 7.2-7.9, 14.8 row D; docs/ART-STYLE.md). The Hamlet and Village
// buildables (and the Camp ones that were placeholders) as KIT PARTS: a few bases that read the key
// they draw (o.key) for their variant, plus four props, in the material's ramp (o.r) with the 1 px
// ink outline added by the bake. Stage 2 adds 40 structure parts (the 14.8 budget is 45):
//   bases   shell kiln stove mill vat rack chest bedroll fence bigdoor field tower ballista trap barricade
//           stele beacon bellpost well grave bellows switch yard statue hanging stall fireplace potwheel
//           desks plot headframe frame.seat
//   props   wares (the goods on a bench, by key) wallmark (stakes, bands, slit, pane) sign (a shop board
//           by key) bunkframe
//   floors  cobbles bricks carpet deck (ground.js paints them through paintGround; drawers here)
// Same contract as kit.js: PARTS2[name](p, o) in footprint-local native px, (0, 0) the footprint's
// top-left; it may draw up to TOP2[name] px above it. o.W, o.H: footprint px; o.fam: wood | stone |
// metal; o.r: the material ramp; o.key: the art key; o.v: variant; o.mask: wall neighbours.

import { PAL, RAMP, dith } from './palette.js';
import { KIN, pic } from './kindled.js';   // the Kindled look
import { mix } from './walls.js';
import { board, block, boxOf, PARTS } from './kit.js';
import { CITYSTYLE_PARTS, CITYSTYLE_TOP, CITYSTYLE_ARTS } from './citystyle.js';
import { POWER_ARTS, POWER_PARTS, POWER_TOP, POWER_ITEMS, TURN_KEYS, turnFrame, HOUSE, GEAR_ARTS, GEAR_ITEMS } from './power.js';

/** Structure keys that stand taller than their base (index.js topOf). */
export const KEY_TOP = Object.freeze({ 'struct.loom': 13, 'struct.sculptor': 13, 'struct.apothecary': 13, 'struct.bunk': 15, 'struct.dicetable': 6 });
const P = PAL;
const ramp = (o, fb = RAMP.wood) => o.r || fb;
const k_ = (o) => (o.key || '').replace(/^struct\./, '');

/** Height (px) each Stage 2 base draws above the top of its footprint. */
export const TOP2 = {
  shell: 14, kiln: 14, stove: 8, mill: 22, vat: 6, rack: 12, chest: 3, bedroll: 1, fence: 6, bigdoor: 12, field: 6, tower: 30,
  ballista: 8, trap: 3, barricade: 6, stele: 14, beacon: 10, bellpost: 18, well: 10, grave: 6, bellows: 4, switch: 10, yard: 10,
  statue: 18, hanging: 16, stall: 14, fireplace: 12, potwheel: 6, desks: 6, plot: 14, headframe: 26, 'frame.seat': 6,
  cobbles: 0, bricks: 0, carpet: 0, deck: 0,
  // Z2 (Z2_PARTS): the bench add-ons, the winch, the cell bed and the memorial slab
  addon: 12, winch: 16, cellbed: 6, slab: 14,
  // Z4 (Z4_PARTS): the hand pump and the floodgate sluice
  pump: 14, sluice: 6,
  // W0.3: the raising bridge (lowered deck; raised it stands 14 px)
  liftbridge: 14,
  // W6.2a: the chain workshops (CHAIN_ARTS)
  chainshop: 14,
  // W7.3: the Hold-tier monuments (MONUMENT_ARTS)
  monument: 44,
};

// ---- Shared pieces ----------------------------------------------------------------------------------
/** A pitched roof seen in 3/4: the ridge along the width, thatch (wood) or slates (stone), eaves overhang. */
function roof(p, x, y, w, h, fam, v = 0) {
  const r = fam === 'wood' ? KIN.walnut : fam === 'metal' ? KIN.iron : KIN.slate, d = r[0], b = fam === 'wood' ? r[2] : r[1], hi = fam === 'wood' ? r[3] : r[2], ln = fam === 'wood' ? r[1] : r[0];
  p.rect(x - 1, y, w + 2, h, b);
  for (let yy = y + 5, n = v & 1; yy < y + h - 1; yy += 4, n++) { // courses of shingles, their joints staggered
    p.hl(x - 1, yy, w + 2, ln);
    for (let xx = x + 5 + ((n * 5) % 13); xx < x + w - 2; xx += 13) p.vl(xx, yy + 1, 2, ln);
  }
  p.rect(x - 1, y, w + 2, 2, hi); p.hl(x - 1, y, w + 2, fam === 'wood' ? KIN.wood[3] : r[3]); p.hl(x - 1, y + 2, w + 2, d);
  p.vl(x - 1, y + 2, h - 2, hi); p.vl(x + w, y + 2, h - 2, d); p.hl(x - 1, y + h - 1, w + 2, d);
}
/** A front wall face with a door and windows (lit windows at night are the renderer's business). */
function frontWall(p, x, y, w, h, r, fam, door = true) {
  if (fam === 'wood') { p.rect(x, y, w, h, r[1]); for (let xx = x + 3; xx < x + w; xx += 4) p.vl(xx, y, h, r[0]); p.hl(x, y, w, r[2]); }
  else { p.rect(x, y, w, h, r[1]); for (let yy = y + 3; yy < y + h; yy += 3) p.hl(x, yy, w, r[0]); for (let yy = y; yy < y + h; yy += 6) for (let xx = x + ((yy >> 1) & 2) + 2; xx < x + w; xx += 6) p.vl(xx, yy, 3, r[0]); p.hl(x, y, w, r[2]); }
  p.vl(x, y, h, r[2]); p.vl(x + w - 1, y, h, r[0]);
  if (door) { const dx = x + (w >> 1) - 3; p.rect(dx, y + h - 9, 6, 9, P.night); p.rect(dx + 1, y + h - 8, 4, 8, RAMP.darkwood[1]); p.vl(dx + 3, y + h - 8, 8, RAMP.darkwood[0]); p.px(dx + 4, y + h - 4, P.gold); }
  for (let xx = x + 3; xx + 4 < x + w - 2; xx += 12) { if (door && Math.abs(xx + 2 - (x + (w >> 1))) < 6) continue; p.rect(xx, y + 3, 4, 4, P.night); p.px(xx + 1, y + 4, P.gold); p.hl(xx, y + 7, 4, r[0]); }
}
/** A standing barrel: a pale lid, lit staves, two iron hoops. */
function barrel(p, x, y, w, h) {
  const c = KIN.wood, i = KIN.iron;
  p.rect(x - 1, y, w + 2, h, P.ink); p.rect(x, y + 1, w, h - 2, c[1]); p.rect(x + 1, y + h - 1, w - 2, 1, c[0]);
  p.rect(x + 1, y + 2, 3, h - 3, c[2]); p.vl(x + 1, y + 3, h - 5, c[3]); p.vl(x + (w >> 1), y + 3, h - 4, c[0]); p.rect(x + w - 2, y + 2, 2, h - 3, c[0]);
  for (const yy of [y + 4, y + h - 4]) { p.rect(x, yy, w, 2, i[1]); p.hl(x + 1, yy, w - 4, i[3]); }
  p.rect(x, y, w, 2, c[2]); p.rect(x + 1, y - 1, w - 2, 1, c[3]); p.hl(x + 1, y, w - 2, c[3]); p.hl(x + 2, y + 1, w - 4, c[2]); p.hl(x, y + 2, w, c[0]);
}
/** What stands on one board of a shelf (its floor at y): two or three large, plain things. */
const SHELF_SETS = Object.freeze(['jar,cloth', 'books,loaf', 'box,bottle', 'cloth,jar2', 'sack,bottle', 'books,box', 'jar2,loaf', 'cloth,sack', 'box,books', 'loaf,jar', 'bottle,cloth', 'sack,box']);
const SHELF_GOODS = {
  jar: (p, x, y) => { p.rect(x, y - 5, 5, 5, KIN.clay[2]); p.vl(x, y - 5, 5, KIN.clay[3]); p.vl(x + 4, y - 5, 5, KIN.clay[1]); p.hl(x + 1, y - 6, 3, KIN.linen[3]); },
  jar2: (p, x, y) => { p.rect(x, y - 5, 5, 5, KIN.blue[2]); p.vl(x, y - 5, 5, KIN.blue[3]); p.vl(x + 4, y - 5, 5, KIN.blue[1]); p.hl(x + 1, y - 6, 3, KIN.linen[3]); },
  cloth: (p, x, y) => { p.rect(x, y - 2, 6, 2, KIN.cloth[1]); p.hl(x, y - 2, 6, KIN.cloth[2]); p.rect(x, y - 4, 6, 2, KIN.linen[1]); p.hl(x, y - 4, 6, KIN.linen[3]); },
  books: (p, x, y) => { p.rect(x, y - 5, 2, 5, KIN.cloth[2]); p.rect(x + 2, y - 6, 2, 6, KIN.green[1]); p.rect(x + 4, y - 5, 2, 5, KIN.brass[2]); },
  loaf: (p, x, y) => { p.rect(x, y - 3, 6, 3, KIN.wood[2]); p.hl(x + 1, y - 4, 4, KIN.wood[3]); p.hl(x, y - 1, 6, KIN.wood[1]); },
  box: (p, x, y) => { p.rect(x, y - 5, 6, 5, KIN.wood[2]); p.hl(x, y - 5, 6, KIN.wood[3]); p.hl(x, y - 3, 6, KIN.wood[0]); p.px(x + 3, y - 2, P.gold); },
  bottle: (p, x, y) => { p.rect(x, y - 4, 3, 4, KIN.green[2]); p.vl(x, y - 4, 4, KIN.green[3]); p.rect(x + 1, y - 6, 1, 2, KIN.green[1]); },
  sack: (p, x, y) => { p.rect(x, y - 4, 6, 4, KIN.linen[2]); p.hl(x + 1, y - 5, 4, KIN.linen[2]); p.vl(x, y - 4, 4, KIN.linen[3]); p.hl(x, y - 1, 6, KIN.linen[1]); p.hl(x + 2, y - 5, 2, KIN.linen[0]); },
};
function shelfGoods(p, y, set) { const [a, b] = set.split(','); SHELF_GOODS[a](p, 2, y); SHELF_GOODS[b](p, b === 'bottle' ? 10 : 8 + (b === 'jar' || b === 'jar2' ? 1 : 0), y); }
/** What a house is for: a plank plate hung over its door with one plain picture on it. */
const PLATES = Object.freeze({
  fisher: [KIN.tin, ['...333...33', '.33222222.3', '320222222.2', '.2222222222', '...111...11']],
  coop: [KIN.linen, ['......33.', '3....3303', '33..33333', '33333322.', '.3333222.', '..22222..', '...1.1...']],
  huntstand: [KIN.limestone, ['3.3...3.3', '3.3...3.3', '333...333', '.32...23.', '.322.223.', '..22222..', '...222...']],
  smokehouse: [KIN.cloth, ['..3333...', '.332222..', '33222221.', '32222221.', '.2222211.', '..111110.']],
  icehouse: [KIN.marble, ['...3...', '.3.3.3.', '..323..', '3322233', '..323..', '.3.3.3.', '...3...']],
  crypt: [KIN.limestone, ['.33333.', '3333332', '3003002', '3332322', '.33322.', '.20202.']],
  temple: [KIN.brass, ['...3...', '.3.3.3.', '..333..', '3332333', '..333..', '.3.3.3.', '...3...']],
});
function plate(p, cx, y, k) {
  const [r, rows] = PLATES[k], w = rows[0].length, h = rows.length, x = cx - (w >> 1), b = KIN.walnut;
  p.rect(x - 3, y - 3, w + 6, h + 6, P.ink); p.rect(x - 2, y - 2, w + 4, h + 4, b[1]); p.hl(x - 2, y - 2, w + 4, b[3]); p.hl(x - 2, y + h + 1, w + 4, b[0]);
  pic(p, x, y, rows, r);
  if (k === 'smokehouse') { p.rect(x + 7, y + 4, 2, 2, P.bone); p.px(x + 9, y + 6, P.bone); }
  if (k === 'coop') { p.px(x + 6, y - 1, P.danger); p.px(x + 7, y - 1, P.danger); p.px(x + 9, y + 1, P.gold); }
}
/** A timber w px thick from (x0, y0) to (x1, y1), lit on its left. */
function timber(p, x0, y0, x1, y1, w, r) { for (let k = 0; k < w; k++) p.line(x0 + k, y0, x1 + k, y1, k === 0 ? r[3] : k === w - 1 ? r[0] : r[2]); }
/** A cask lying down, seen from its end: r its half width. */
function caskEnd(p, cx, cy, r) {
  p.disc(cx, cy, r + 1, P.ink); p.disc(cx, cy, r, KIN.iron[2]); p.disc(cx, cy, r - 1, KIN.wood[2]); p.hl(cx - r + 3, cy - 2, r * 2 - 6, KIN.wood[3]); p.hl(cx - r + 2, cy + 1, r * 2 - 4, KIN.wood[1]);
}
const smoke = (p, x, y) => { p.px(x, y, P.slate2); p.px(x + 1, y - 2, P.slate3); p.px(x, y - 4, P.mist); };

// ---- Parts --------------------------------------------------------------------------------------------
export const PARTS2 = {
  // A walled and roofed building (cottage, longhouse, stone house, granary, coop, barn, tavern, barracks,
  // ice house, temple, crypt, smokehouse, hunter's lodge, fisher's hut): roof over the back two thirds,
  // the front wall with a door, and a key-specific touch (chimney, louvre, hay door, steeple, net).
  shell(p, o) {
    const r = ramp(o), W = o.W, Hh = o.H, k = k_(o), fam = o.fam;
    const wallH = Math.min(14, Math.max(10, Hh >> 1)), roofH = Hh - wallH + 10;
    if (k === 'observatory') { // a round stone drum under a slate dome, its shutter open and a brass telescope looking out
      const cx = W >> 1, s = KIN.slate, b = KIN.brass, y0 = Hh - 20;
      for (let y = -12; y < y0; y++) { const q = (y0 - y) / (y0 + 12), hw = Math.round((cx - 1) * Math.sqrt(Math.max(0, 1 - q * q))) || 2; p.hl(cx - hw, y, hw * 2, s[2]); p.hl(cx - hw, y, hw >> 1, s[3]); p.hl(cx + hw - (hw >> 1), y, hw >> 1, s[1]); }
      frontWall(p, 3, y0, W - 6, 20, r, fam, true); p.rect(1, y0 - 2, W - 2, 4, s[2]); p.hl(1, y0 - 2, W - 2, s[3]); p.hl(1, y0 + 1, W - 2, s[0]);
      p.rect(cx - 4, -9, 9, y0 + 4, P.ink); p.rect(cx - 3, -8, 7, y0 + 2, P.night);
      for (let i = 0; i < 5; i++) p.line(cx - 3 + i, y0 - 8, cx + 9 + i, -13, i === 0 ? b[3] : i === 4 ? b[1] : b[2]);
      p.line(cx + 8, -14, cx + 14, -11, b[3]); p.line(cx + 8, -13, cx + 13, -10, KIN.blue[3]);
      return;
    }
    roof(p, 1, -10, W - 2, roofH, k === 'icehouse' || k === 'crypt' || k === 'stonehouse' || k === 'temple' ? 'stone' : fam, o.v);
    frontWall(p, 1, Hh - wallH, W - 2, wallH, r, fam, k !== 'granary');
    p.dither(1, Hh, W - 2, 1, P.ink, 8);
    if (k === 'hut' || k === 'longhouse' || k === 'stonehouse' || k === 'tavern' || k === 'barracks' || k === 'smokehouse') { // chimney
      const cx = W - 10; block(p, cx, -14, 4, 8, RAMP.granite); smoke(p, cx + 1, -16);
    }
    if (k === 'granary') { p.rect((W >> 1) - 4, Hh - wallH + 2, 8, 6, RAMP.darkwood[1]); p.hl((W >> 1) - 4, Hh - wallH + 2, 8, RAMP.darkwood[2]); for (let x = 3; x < W - 3; x += 5) p.rect(x, Hh - 2, 2, 3, r[0]); }
    if (k === 'barn') { p.line((W >> 1) - 5, Hh - 9, (W >> 1) + 5, Hh - 1, r[2]); p.line((W >> 1) + 5, Hh - 9, (W >> 1) - 5, Hh - 1, r[2]); p.rect((W >> 1) - 3, -6, 6, 4, P.night); }
    if (PLATES[k]) plate(p, W >> 1, Hh - wallH - 8, k);
    if (k === 'temple') { p.rect((W >> 1) - 2, -22, 4, 12, RAMP.granite[2]); p.px(W >> 1, -24, P.gold); p.hl((W >> 1) - 1, -21, 3, P.gold); }
    if (k === 'icehouse') { p.dither(2, -9, W - 4, 4, P.mist, 6); p.hl(2, -10, W - 4, P.bone); }
    if (k === 'kennel') { p.rect((W >> 1) - 5, Hh - 11, 10, 11, P.ink); p.ellipse(W >> 1, Hh - 10, 5, 4, P.ink); p.rect((W >> 1) - 5, Hh - wallH - 3, 10, 4, RAMP.wood[1]); p.hl((W >> 1) - 3, Hh - wallH - 1, 6, P.bone); for (const x of [-4, 3]) { p.px((W >> 1) + x, Hh - wallH - 2, P.bone); p.px((W >> 1) + x, Hh - wallH, P.bone); } p.rect(W - 9, Hh - 3, 6, 2, P.slate2); p.hl(W - 8, Hh - 3, 4, P.ember1); }
  },
  // Furnaces and kilns: a domed clay or brick body with a glowing mouth (charcoal kiln, brick kiln,
  // smokehouse oven, glassworks, blast furnace: taller, banded).
  kiln(p, o) {
    const W = o.W, Hh = o.H, k = { magma_kiln: 'kiln', magma_glass: 'glassworks' }[k_(o)] || k_(o), r = k === 'charkiln' ? KIN.walnut : k === 'blastfurnace' ? KIN.iron : k === 'glassworks' ? KIN.sandstone : KIN.clay;
    const top = k === 'blastfurnace' ? -14 : -8, cx = W >> 1, i = KIN.iron;
    // the dome's half width at row y; a lit west side, a shaded east side, and a few plain courses
    const half = (y) => Math.round((W / 2 - 2) * Math.min(1, 0.45 + ((y - top) / (Hh - 1 - top)) * 0.9));
    p.shadow(cx, Hh - 1, W / 2 - 1, 1.8);
    for (let y = top; y < Hh - 1; y++) { const hw = half(y), s = Math.max(2, hw >> 2); p.hl(cx - hw, y, hw * 2, r[1]); p.hl(cx - hw, y, s, r[2]); p.hl(cx + hw - s, y, s, r[0]); }
    if (k !== 'charkiln') for (let y = top + 5, n = 0; y < Hh - 4; y += 5, n++) { const hw = half(y); p.hl(cx - hw + 1, y, hw * 2 - 2, k === 'blastfurnace' ? i[3] : r[0]); if (k === 'blastfurnace') p.hl(cx - hw + 1, y + 1, hw * 2 - 2, i[0]); else for (let x = cx - hw + 5 + (n & 1) * 4; x < cx + hw - 3; x += 8) p.vl(x, y - 4, 4, r[0]); }
    p.rect(cx - 3, top - 3, 6, 3, r[2]); p.hl(cx - 3, top - 3, 6, r[3]); p.hl(cx - 3, top - 1, 6, r[0]);
    // the arched mouth and its fire
    p.rect(cx - 6, Hh - 11, 12, 10, r[3]); p.rect(cx - 5, Hh - 12, 10, 1, r[3]); p.rect(cx - 4, Hh - 9, 8, 8, P.ink); p.rect(cx - 3, Hh - 10, 6, 1, P.ink);
    p.rect(cx - 4, Hh - 4, 8, 3, P.ember1); p.rect(cx - 3, Hh - 5, 6, 3, P.orange); p.rect(cx - 1, Hh - 6, 2, 4, P.gold); p.px(cx, Hh - 4, P.flame);
    if (k === 'glassworks') for (const [x, c] of [[cx + 7, KIN.green], [cx + 10, KIN.blue]]) { p.rect(x, Hh - 5, 3, 4, c[2]); p.px(x + 1, Hh - 6, c[3]); p.px(x, Hh - 5, c[3]); }
  },
  // The hearthstove kitchen: a stone range with two pots and a chimney hood.
  stove(p, o) {
    const W = o.W, Hh = o.H, r = o.fam === 'stone' && o.r ? o.r : KIN.stone, i = KIN.iron, c = KIN.copper;
    p.shadow(W / 2, Hh - 1, W / 2 + 1, 1.4);
    if (Hh > W) { // turned along the wall: the plate seen from above, its two pots, the front at the foot
      p.rect(0, -3, W, Hh - 6, i[1]); p.hl(0, -3, W, i[3]); p.vl(0, -3, Hh - 6, i[2]);
      for (const [y, q] of [[1, i], [11, c]]) { p.ellipse(8, y + 4, 6, 4.4, P.ink); p.ellipse(8, y + 3.6, 5, 3.6, q[2]); p.ellipse(8, y + 3.4, 3.4, 2.2, q[1]); p.hl(6, y + 1, 4, q[3]); }
      p.rect(0, Hh - 9, W, 8, r[2]); p.hl(0, Hh - 9, W, r[3]); p.hl(0, Hh - 2, W, r[0]); p.rect(4, Hh - 7, 8, 5, P.ink); p.rect(5, Hh - 4, 6, 2, P.orange); p.hl(6, Hh - 4, 3, P.flame); return;
    }
    p.rect(W - 6, -8, 4, 8, i[1]); p.vl(W - 6, -8, 8, i[3]); p.vl(W - 3, -8, 8, i[0]); p.hl(W - 7, -8, 6, i[2]);
    p.rect(0, 1, W, Hh - 3, r[2]); p.vl(0, 1, Hh - 3, r[3]); p.vl(W - 1, 1, Hh - 3, r[0]); p.rect(0, Hh - 4, W, 2, r[1]); p.hl(0, Hh - 3, W, r[0]); p.vl(18, 1, Hh - 5, r[1]);
    p.rect(-1, -1, W + 2, 3, i[2]); p.hl(-1, -1, W + 2, i[3]); p.hl(-1, 1, W + 2, i[0]);
    p.rect(4, 4, 11, 8, P.ink); p.hl(5, 3, 9, P.ink); p.rect(5, 9, 9, 3, P.ember1); p.rect(6, 8, 7, 3, P.orange); p.rect(8, 7, 3, 3, P.gold); p.px(9, 8, P.flame);
    p.rect(21, 4, 8, 7, i[1]); p.hl(21, 4, 8, i[3]); p.vl(28, 5, 6, i[0]); p.rect(23, 7, 4, 1, KIN.brass[2]);
    for (const [x, q] of [[2, i], [13, c]]) { p.rect(x - 1, -7, 10, 7, P.ink); p.rect(x, -5, 8, 5, q[2]); p.hl(x, -6, 8, q[3]); p.vl(x + 7, -5, 5, q[1]); p.hl(x + 1, -1, 6, q[1]); p.rect(x + 3, -7, 2, 1, q[3]); }
  },
  // Wind and water: a windmill (a timber tower with four sails), a watermill or a water wheel.
  mill(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), r = ramp(o), cx = W >> 1;
    if (k === 'windmill') {
      for (let y = -8; y < Hh - 1; y++) { const hw = Math.round(4 + ((y + 8) / (Hh + 8)) * (W / 2 - 6)); p.hl(cx - hw, y, hw * 2, y % 4 === 0 ? r[0] : r[1]); p.px(cx - hw, y, r[2]); }
      frontWall(p, cx - 5, Hh - 10, 10, 9, r, 'wood', true);
      const hy = -6;
      // four sails: a spar each with a lattice of cloth along it (light top-left, shaded bottom-right)
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        p.line(cx, hy, cx + dx * 12, hy + dy * 12, RAMP.darkwood[1]);
        for (let k = 3; k <= 11; k++) { const x = cx + dx * k, y = hy + dy * k; p.px(x + dy, y - dx, dx + dy < 0 ? P.bone : P.mist); p.px(x + 2 * dy, y - 2 * dx, k & 1 ? P.mist : P.slate3); }
      }
      p.disc(cx, hy, 2, RAMP.darkwood[0]);
      return;
    }
    // a wheel on the water side (east) and, for the mill, a little house
    if (k === 'watermill') { roof(p, 1, -8, W - 12, Hh - 4, 'wood', o.v); frontWall(p, 1, Hh - 11, W - 12, 11, r, 'wood', true); }
    const wx = k === 'watermill' ? W - 7 : cx, wy = Hh / 2;
    p.ring(wx, wy, 7, RAMP.darkwood[1]); p.ring(wx, wy, 6, RAMP.darkwood[2]);
    for (let a = 0; a < 8; a++) { const x = Math.round(wx + Math.cos(a * 0.785) * 6), y = Math.round(wy + Math.sin(a * 0.785) * 6); p.line(wx, wy, x, y, RAMP.darkwood[0]); p.rect(x - 1, y - 1, 2, 2, RAMP.wood[2]); }
    p.disc(wx, wy, 1, P.slate2);
    p.rect(wx - 8, Hh - 3, 16, 3, P.shallow); p.dither(wx - 8, Hh - 3, 16, 3, P.water, 8); p.hl(wx - 6, Hh - 3, 3, P.mist);
  },
  // Vats and casks: the fermenting cask, the brewery's vats, the tannery's pits, the feed trough.
  vat(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), w = KIN.wood, i = KIN.iron, c = KIN.copper;
    if (k === 'cask') { p.shadow(8, 14, 6.5, 1.4); barrel(p, 2, -1, 12, 15); p.rect(7, 9, 2, 2, P.gold); p.px(7, 11, P.umber0); return; }
    if (k === 'trough') { p.shadow(W / 2, Hh - 1, W / 2, 1.4); p.rect(1, 2, W - 2, Hh - 4, w[2]); p.hl(1, 2, W - 2, w[3]); p.rect(1, Hh - 6, W - 2, 4, w[1]); p.hl(1, Hh - 3, W - 2, w[0]); p.rect(3, 4, W - 6, Hh - 11, KIN.walnut[0]);
      const h = KIN.sandstone; p.ellipse(W / 2, 5, W / 2 - 4, 4, h[1]); p.ellipse(W / 2 - 1, 4, W / 2 - 6, 3.4, h[2]); for (let x = 5; x < W - 6; x += 4) p.line(x, 6 - (x & 4 ? 0 : 1), x + 3, 1 + (x & 4 ? 1 : 0), h[3]); // hay heaped over the rim
      for (const x of [2, W - 5]) p.rect(x, Hh - 2, 3, 2, w[0]); return; }
    if (k === 'tannery') {
      for (const x of [1, (W >> 1) + 1]) { const g = KIN.stone, w2 = (W >> 1) - 2; p.rect(x, 6, w2, Hh - 8, g[2]); p.hl(x, 6, w2, g[3]); p.rect(x, Hh - 7, w2, 5, g[1]); p.hl(x, Hh - 3, w2, g[0]); p.rect(x + 2, 8, w2 - 4, Hh - 16, x < 4 ? KIN.walnut[1] : KIN.clay[0]); p.hl(x + 2, 8, w2 - 4, P.ink); }
      p.hl(1, -6, W - 2, w[2]); p.hl(1, -5, W - 2, w[0]); p.vl(1, -6, 12, w[1]); p.vl(W - 2, -6, 12, w[1]); for (const [x, q] of [[4, KIN.sandstone], [17, KIN.wood]]) { p.rect(x, -5, 10, 9, q[2]); p.hl(x, -5, 10, q[3]); p.vl(x + 9, -5, 9, q[1]); p.rect(x + 2, 4, 6, 1, q[1]); }
      return;
    }
    // brewery: a tall vat, a smaller one before it, and a copper kettle on its fire
    p.shadow(W / 2, Hh - 2, W / 2, 1.8);
    barrel(p, 1, -3, 15, Hh + 1); barrel(p, 18, -2, 12, 16);
    p.rect(18, Hh - 6, 12, 5, KIN.stone[1]); p.hl(18, Hh - 6, 12, KIN.stone[3]); p.rect(21, Hh - 5, 6, 3, P.ink); p.hl(22, Hh - 3, 4, P.orange);
    p.ellipse(24, Hh - 10, 7, 5.4, P.ink); p.ellipse(24, Hh - 10, 6, 4.6, c[2]); p.ellipse(22, Hh - 11, 2.4, 2, c[3]); p.rect(19, Hh - 14, 10, 1, c[1]); p.rect(23, Hh - 16, 2, 2, c[3]);
  },
  // Racks and shelves: shelf, wardrobe, barrel rack, armoury rack (props `wares` fill them).
  rack(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), r = ramp(o), top = -12, H2 = Hh - 1 - top, w = KIN.wood, i = KIN.steel;
    p.shadow(W / 2, Hh - 1, W / 2, 1.4);
    if (k === 'wardrobe') { // two tall doors with panels and brass knobs under a cornice
      p.rect(1, top + 2, W - 2, H2 - 2, r[2]); p.vl(1, top + 2, H2 - 2, r[3]); p.vl(W - 2, top + 2, H2 - 2, r[0]); p.rect(0, top, W, 3, r[2]); p.hl(0, top, W, r[3]); p.hl(0, top + 2, W, r[0]); p.hl(1, Hh - 2, W - 2, r[0]);
      for (const x of [3, 9]) { p.rect(x, top + 5, 4, 9, r[1]); p.rect(x, top + 16, 4, 7, r[1]); p.vl(x + 3, top + 5, 9, r[3]); p.hl(x, top + 13, 4, r[3]); } p.vl(8, top + 3, H2 - 4, r[0]); p.rect(6, 3, 1, 2, P.gold); p.rect(9, 3, 1, 2, P.gold); return;
    }
    // the case: a dark back, two sides, boards; what stands on them is large and little
    p.rect(1, top, W - 2, H2, r[0]); p.dither(1, top, W - 2, H2, P.ink, 9);
    const boards = k === 'weaponrack' ? [top, Hh - 5] : [top, top + 9, top + 18, Hh - 3];
    if (k === 'barrelrack') for (let j = 0; j < 3; j++) for (let x = 3; x + 7 < W; x += 9) { const y = top + 2 + j * 9; p.rect(x + 1, y, 6, 7, i[0]); p.rect(x, y + 1, 8, 5, i[0]); p.rect(x + 2, y + 1, 4, 5, w[2]); p.rect(x + 1, y + 2, 6, 3, w[2]); p.hl(x + 2, y + 1, 4, w[3]); p.rect(x + 3, y + 3, 2, 2, w[0]); }
    if (k === 'weaponrack') for (let x = 4, n = 0; x < W - 3; x += 5, n++) { const y = top + 3; p.vl(x, y, 19, w[1]); p.vl(x + 1, y, 19, w[2]); if (n % 3 === 1) { p.rect(x - 2, y + 1, 3, 5, i[2]); p.vl(x - 2, y + 1, 5, i[3]); } else { p.rect(x, y - 1, 2, 5, i[2]); p.px(x, y - 2, i[3]); if (n % 3 === 2) p.hl(x - 2, y + 4, 6, i[1]); } }
    if (k === 'shelf') { const v = o.v & 3; for (let j = 0; j < 3; j++) shelfGoods(p, top + 8 + j * 9, SHELF_SETS[(v * 3 + j) % SHELF_SETS.length]); p.dither(2, top, W - 4, H2, P.ink, 5); }
    p.rect(0, top, 2, H2, r[1]); p.vl(0, top, H2, r[2]); p.rect(W - 2, top, 2, H2, r[1]); p.vl(W - 1, top, H2, r[0]);
    for (const y of boards) { p.rect(0, y, W, 2, r[2]); p.hl(0, y, W, r[3]); }
  },
  chest(p, o) { // the strongbox: an iron-bound chest with a lock; the medicine chest: pale, with a green leaf
    const W = o.W, Hh = o.H, med = k_(o) === 'medchest', r = med ? KIN.linen : KIN.wood, b = KIN.iron;
    p.shadow(8, Hh - 1, 7.5, 1.4);
    p.rect(1, 4, W - 2, 10, r[1]); p.vl(1, 4, 10, r[2]); p.vl(W - 2, 4, 10, r[0]); p.hl(1, 13, W - 2, r[0]);
    p.rect(1, -2, W - 2, 6, r[2]); p.hl(2, -3, W - 4, r[3]); p.hl(1, -2, W - 2, r[3]); p.hl(1, 3, W - 2, r[0]);
    if (med) { p.rect(5, 5, 6, 7, KIN.green[2]); p.vl(8, 5, 7, KIN.green[0]); p.px(5, 5, r[1]); p.px(10, 11, r[1]); p.px(7, 3, P.gold); p.px(8, 3, P.gold); return; }
    for (const x of [2, W - 5]) { p.rect(x, -2, 3, 16, b[2]); p.vl(x, -2, 16, b[3]); p.vl(x + 2, -2, 16, b[1]); }
    p.rect(5, 1, 6, 7, P.ink); p.rect(6, 2, 4, 5, KIN.brass[2]); p.hl(6, 2, 4, KIN.brass[3]); p.hl(6, 6, 4, KIN.brass[1]); p.px(7, 4, P.ink); p.px(7, 5, P.ink);
  },
  bedroll(p, o) { // a rolled mat and a blanket on the floor
    const W = o.W, Hh = o.H, b = [KIN.cloth, KIN.blue, KIN.green, KIN.violet][(o.v | 0) & 3], m = KIN.sandstone, l = KIN.linen;
    p.shadow(W / 2, Hh - 2, W / 2 - 1, 1.2);
    p.rect(2, 0, W - 4, Hh - 1, m[2]); p.hl(2, 0, W - 4, m[3]); p.hl(2, Hh - 2, W - 4, m[0]); p.vl(2, 0, Hh - 2, m[3]);
    p.rect(4, 1, W - 8, 5, l[2]); p.hl(4, 1, W - 8, l[3]); p.hl(4, 5, W - 8, l[0]);
    p.rect(1, 7, W - 2, 6, b[1]); p.hl(1, 7, W - 2, b[3]); p.hl(1, 8, W - 2, b[2]); p.hl(1, 12, W - 2, b[0]); p.vl(1, 7, 6, b[2]);
  },
  // Fences (rails between posts, joined by the wall mask) and the fence gate (a leaf of slats).
  fence(p, o) {
    const m = o.mask | 0, r = ramp(o), gate = k_(o) === 'fencegate';
    p.rect(7, -4, 2, 12, r[0]); p.px(7, -4, r[2]);
    const rail = (x0, x1, y) => { p.hl(x0, y, x1 - x0, r[2]); p.hl(x0, y + 1, x1 - x0, r[0]); };
    const W2 = m & 2 || !(m & 5) ? 16 : 9, W8 = m & 8 || !(m & 5) ? 0 : 7;
    if (gate) { board(p, 1, -1, 14, 3, r); board(p, 1, 4, 14, 3, r); p.line(2, 6, 13, -1, r[1]); return; }
    rail(W8, W2, -1); rail(W8, W2, 4);
    if (m & 4) p.vl(8, 6, 10, r[1]);
    if (m & 1) p.vl(8, -6, 4, r[1]);
  },
  // The iron-bound gate (2 x 1): two leaves with iron bands; locked: a bar across.
  bigdoor(p, o) {
    const W = o.W, r = ramp(o, RAMP.darkwood);
    block(p, 0, -12, 4, 28, RAMP.granite); block(p, W - 4, -12, 4, 28, RAMP.granite); block(p, 0, -14, W, 4, RAMP.granite);
    if (o.open) { p.rect(4, -10, W - 8, 26, P.night); p.dither(4, 8, W - 8, 8, P.slate0, 6); return; }
    p.rect(4, -10, W - 8, 26, r[2]); for (let x = 7; x < W - 4; x += 4) p.vl(x, -10, 26, r[1]);
    for (const y of [-6, 3, 11]) { p.hl(4, y, W - 8, P.slate1); p.hl(4, y + 1, W - 8, P.slate2); }
    p.vl(W >> 1, -10, 26, r[0]); p.px((W >> 1) - 2, 4, P.gold); p.px((W >> 1) + 1, 4, P.gold);
  },
  field(p, o) { // a tilled field: furrows and a scarecrow post in the corner
    const W = o.W, Hh = o.H;
    p.rect(0, 0, W, Hh, P.umber1);
    for (let y = 1; y < Hh; y += 4) { p.hl(1, y, W - 2, P.umber2); p.hl(1, y + 2, W - 2, P.umber0); for (let x = 2; x < W - 2; x += 5) p.px(x + (y & 3), y + 1, P.umber3); }
    p.vl(W - 5, -6, 10, RAMP.wood[1]); p.hl(W - 8, -4, 7, RAMP.wood[1]); p.rect(W - 6, -9, 3, 3, P.sand);
  },
  // Towers: a watchtower (timber legs and a roofed platform), an archer platform (open, railed),
  // a stone tower (round, crenellated); the ballista sits on its own base.
  tower(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), r = ramp(o);
    if (k === 'stonetower') {
      const g = RAMP.granite;
      block(p, 2, -18, W - 4, Hh + 16, g);
      for (let y = -14; y < Hh - 2; y += 5) p.hl(3, y, W - 6, g[0]);
      for (let x = 2; x < W - 2; x += 5) block(p, x, -24, 3, 6, g);
      p.rect((W >> 1) - 2, -8, 4, 6, P.night); p.rect((W >> 1) - 2, 6, 4, 6, P.night);
      return;
    }
    for (const x of [1, W - 4]) { p.rect(x, -10, 3, Hh + 9, r[0]); p.vl(x, -10, Hh + 9, r[1]); }
    p.line(3, Hh - 2, W - 4, 2, r[1]); p.line(W - 4, Hh - 2, 3, 2, r[1]);
    board(p, -1, -12, W + 2, 5, r);
    for (let x = 0; x < W; x += 4) p.vl(x, -18, 6, r[1]);
    p.hl(-1, -18, W + 2, r[2]);
    if (k === 'tower') { roof(p, 0, -30, W, 12, 'wood', o.v); }
    for (let x = 2; x < W - 2; x += 3) p.vl(x, -9, 6, r[0]); // the ladder side
  },
  ballista(p, o) { // a heavy crossbow on a turntable
    const W = o.W, Hh = o.H, cx = W >> 1, r = RAMP.darkwood;
    const g = KIN.stone, w = KIN.wood, s = KIN.steel;
    p.shadow(cx, Hh - 2, cx - 2, 2);
    p.ellipse(cx, 21, 13, 9, g[0]); p.ellipse(cx, 19, 13, 9, g[1]); p.ellipse(cx, 18, 11, 7, g[2]);
    p.rect(cx - 4, -3, 8, 31, r[1]); p.vl(cx - 4, -3, 31, r[3]); p.vl(cx + 3, -3, 31, r[0]); p.rect(cx - 6, 24, 12, 4, w[2]); p.hl(cx - 6, 24, 12, w[3]); p.hl(cx - 6, 27, 12, w[0]);
    for (const d of [-1, 1]) { for (let j = 0; j < 4; j++) p.line(cx + d * 3, -4 + j, cx + d * 15, 3 + j, j === 0 ? w[3] : j === 3 ? w[0] : w[2]); p.rect(cx + d * 14 - 1, 2, 3, 5, s[2]); p.line(cx + d * 14, 6, cx, 16, P.bone); }   // the bow and its string
    p.rect(cx - 1, -4, 2, 21, w[3]); p.rect(cx - 2, -8, 4, 5, s[2]); p.vl(cx - 2, -8, 5, s[3]); p.rect(cx - 1, -10, 2, 2, s[3]); p.rect(cx - 2, 13, 1, 4, P.danger); p.rect(cx + 1, 13, 1, 4, P.danger);
  },
  // Traps (1 x 1): spikes in a pit, the ember pit (coals; brighter when lit), the deadfall (a log
  // slung under the roof on a trip line).
  trap(p, o) {
    const k = k_(o);
    if (k === 'emberpit') { p.ellipse(8, 9, 6, 4, P.ink); p.ellipse(8, 9, 5, 3, P.ember0); for (let i = 0; i < 6; i++) p.px(4 + ((i * 5) % 9), 7 + ((i * 3) % 4), i & 1 ? P.ember1 : P.orange); return; }
    if (k === 'deadfall') { p.line(1, 15, 15, 15, P.mist); board(p, 1, -2, 14, 4, RAMP.darkwood); p.vl(3, -3, 3, P.tan); p.vl(12, -3, 3, P.tan); for (let x = 3; x < 14; x += 3) p.px(x, 3, RAMP.granite[1]); return; }
    p.rect(2, 4, 12, 9, P.umber0); p.dither(2, 4, 12, 9, P.umber1, 6);
    for (let x = 3; x < 14; x += 3) for (const y of [6, 10]) { p.vl(x + ((y >> 2) & 1), y - 2, 3, P.slate3); p.px(x + ((y >> 2) & 1), y - 3, P.mist); }
  },
  barricade(p, o) { // sharpened logs crossed on a sawhorse
    const r = RAMP.wood;
    p.line(1, 14, 7, 0, r[0]); p.line(9, 14, 15, 0, r[0]);
    for (const y of [2, 6, 10]) { board(p, 0, y, 16, 3, r); p.px(0, y + 1, P.tan); p.px(15, y + 1, P.tan); }
  },
  // Standing stones: the waystone (a rune and a soft glow), the ward stone (teal), the memorial
  // obelisk (names), the shrine (a niche with candles).
  stele(p, o) {
    const k = k_(o), g = k === 'wardstone' ? KIN.slate : k === 'memorial' ? KIN.marble : o.fam === 'stone' && o.mat ? o.r : KIN.stone, y0 = k === 'memorial' ? -10 : -7;
    p.shadow(8, 14, 7, 1.4);
    p.rect(1, 11, 14, 4, g[1]); p.hl(1, 11, 14, g[3]); p.hl(1, 14, 14, g[0]);
    p.rect(3, y0, 10, 11 - y0, g[2]); p.rect(4, y0 - 2, 8, 2, g[2]); p.hl(4, y0 - 2, 8, g[3]); p.vl(3, y0, 11 - y0, g[3]); p.vl(12, y0, 11 - y0, g[0]); p.vl(11, y0, 11 - y0, g[1]);
    if (k === 'waystone') { p.vl(7, 0, 7, P.gold); p.vl(8, 0, 7, P.gold); p.hl(5, 2, 6, P.gold); p.rect(7, -2, 2, 1, P.flame); }
    else if (k === 'wardstone') { p.rect(7, -4, 2, 10, P.teal); p.rect(5, -2, 2, 2, P.teal); p.rect(9, 1, 2, 2, P.teal); }
    else if (k === 'memorial') for (let y = -6; y < 8; y += 3) p.hl(5, y, 6, g[0]);
    else { // the shrine: a lit niche, a gold sun over it, two candles on the step
      p.rect(5, -1, 6, 10, P.ink); p.rect(6, -2, 4, 1, P.ink); p.rect(6, 5, 4, 4, P.ember1); p.rect(6, 3, 4, 5, P.orange); p.rect(7, 2, 2, 5, P.gold); p.rect(7, 4, 2, 2, P.flame);
      p.rect(7, -6, 2, 2, P.gold); for (const x of [2, 13]) { p.vl(x, 8, 3, P.bone); p.px(x, 7, P.gold); }
    }
  },
  beacon(p, o) { // the signal beacon: a stone drum and an iron basket of fire (the flame is live)
    const W = o.W, Hh = o.H, g = RAMP.granite;
    block(p, 4, 0, W - 8, Hh - 2, g); for (let y = 4; y < Hh - 3; y += 4) p.hl(5, y, W - 10, g[0]);
    p.rect(6, -6, W - 12, 6, P.slate1); for (let x = 7; x < W - 6; x += 3) p.vl(x, -8, 8, P.slate2);
    p.rect(8, -4, W - 16, 3, P.ember1); p.hl(9, -4, W - 18, P.orange);
  },
  bellpost(p, o) { // the alarm bell: a gallows post and a bronze bell
    const r = RAMP.darkwood;
    p.rect(3, -16, 2, 31, r[1]); p.vl(3, -16, 31, r[2]); board(p, 2, -16, 12, 2, r);
    p.line(5, -10, 9, -14, r[1]);
    p.rect(9, -13, 5, 6, RAMP.copper[1]); p.hl(8, -8, 7, RAMP.copper[0]); p.vl(9, -13, 5, RAMP.copper[2]); p.px(11, -6, P.slate1);
  },
  well(p, o) { // a round stone well under a little roof
    const g = o.fam === 'stone' && o.r ? o.r : KIN.stone, w = KIN.wood;
    p.shadow(8, 13, 8, 2);
    p.rect(1, 5, 14, 8, g[1]); p.vl(1, 5, 8, g[2]); p.vl(14, 5, 8, g[0]); p.hl(2, 13, 12, g[0]); p.hl(2, 9, 12, g[0]); p.vl(6, 6, 3, g[0]); p.vl(11, 6, 3, g[0]); p.vl(4, 10, 3, g[0]); p.vl(9, 10, 3, g[0]);
    p.ellipse(8, 5, 7.6, 3, g[3]); p.ellipse(8, 5, 5.6, 2, P.ink); p.ellipse(8, 5.6, 4.6, 1.3, P.water); p.hl(6, 5, 3, P.shallow);
    p.vl(2, -5, 10, w[1]); p.vl(13, -5, 10, w[1]); p.rect(7, -4, 2, 5, w[3]); p.rect(6, 0, 4, 3, w[1]); p.hl(6, 0, 4, w[3]);
    p.rect(0, -9, 16, 5, KIN.walnut[2]); p.hl(1, -10, 14, w[3]); p.hl(0, -9, 16, w[2]); p.hl(0, -5, 16, KIN.walnut[0]); p.hl(0, -7, 16, KIN.walnut[1]);
  },
  grave(p, o) { // a grave mound with a headstone; the sarcophagus: a carved stone lid
    const W = o.W, Hh = o.H, k = k_(o), g = RAMP.granite;
    if (k === 'sarcophagus') { block(p, 2, 1, W - 4, Hh - 3, g); block(p, 1, -2, W - 2, 5, RAMP.pale); p.vl(W >> 1, 4, Hh - 8, g[0]); p.hl(4, Hh / 2, W - 8, g[0]); return; }
    p.ellipse(W / 2, Hh / 2 + 3, W / 2 - 2, Hh / 2 - 4, P.umber1); p.ditherIn(W / 2, Hh / 2 + 3, W / 2 - 2, Hh / 2 - 4, Hh / 2, Hh / 2 - 2, P.umber2, 6);
    block(p, 4, -4, W - 8, 9, g); p.hl(6, -1, W - 12, g[0]); p.vl(W >> 1, -2, 5, g[0]);
  },
  bellows(p, o) { // a leather bellows on a frame, its nozzle toward the forge
    const r = RAMP.wood;
    board(p, 1, 9, 14, 3, r); p.rect(2, 2, 10, 7, RAMP.skin[1]); p.hl(2, 2, 10, RAMP.skin[2]); p.hl(2, 5, 10, RAMP.skin[0]);
    board(p, 1, -2, 12, 3, r); p.rect(12, 5, 4, 2, P.slate2); p.px(15, 5, P.slate3);
  },
  switch(p, o) { // a lever in a stone socket, or a pressure plate (a flagstone on a rim)
    const g = RAMP.granite;
    if (k_(o) === 'plate') { p.rect(2, 4, 12, 9, P.slate0); block(p, 3, 4, 10, 8, g); p.dither(3, 4, 10, 8, g[0], 3); p.px(4, 5, P.slate3); return; }
    block(p, 4, 8, 8, 6, g); p.line(8, 9, 12, -4, RAMP.darkwood[1]); p.rect(11, -7, 3, 3, P.danger); p.px(11, -7, P.peach);
  },
  // Yards and rings: the skald's stage (a plank dais with a banner), the sparring pit (sand in a post
  // ring), the training yard (a straw dummy and a target), the woodcutter's yard, the quarry.
  yard(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), r = KIN.wood;
    if (k === 'stage') { // a low platform of boards with a front step and a rug on it, a gold diamond woven in
      const c = KIN.violet, b = KIN.brass;
      p.shadow(W / 2, Hh - 1, W / 2 + 1, 1.4);
      p.rect(0, -1, W, Hh - 5, r[2]); p.hl(0, -1, W, r[3]); p.vl(0, -1, Hh - 5, r[3]); for (const y of [4, 9, 14, 19]) p.hl(1, y, W - 2, r[1]);
      p.rect(0, Hh - 6, W, 5, r[1]); p.hl(0, Hh - 6, W, r[3]); p.hl(0, Hh - 2, W, r[0]); for (let x = 7; x < W; x += 8) p.vl(x, Hh - 5, 3, r[0]);
      p.rect(5, 3, W - 10, Hh - 13, b[2]); p.rect(6, 4, W - 12, Hh - 15, c[0]); p.rect(7, 5, W - 14, Hh - 17, c[1]);
      const cx = W / 2, cy = 3 + (Hh - 13) / 2; for (let j = -5; j < 5; j++) { const hw = 5 - (j < 0 ? -j - 1 : j); p.hl(cx - hw, cy + j, hw * 2, b[2]); if (hw > 2) p.hl(cx - hw + 2, cy + j, hw * 2 - 4, c[2]); }
      return;
    }
    if (k === 'woodyard' || k === 'quarry') {
      const d = k === 'quarry' ? KIN.basalt : KIN.walnut; p.rect(0, 0, W, Hh, d[1]); p.hl(0, 0, W, d[2]); p.hl(0, Hh - 1, W, d[0]);
      if (k === 'woodyard') {
        for (let y = 4; y < Hh - 10; y += 10) for (const [dx, dy] of [[0, 4], [1, 0]]) { p.rect(3 + dx, y + dy - 1, W - 17, 6, P.ink); p.rect(4 + dx, y + dy, W - 19, 4, r[1]); p.hl(4 + dx, y + dy, W - 19, r[2]); p.hl(4 + dx, y + dy + 3, W - 19, r[0]); p.rect(W - 16 + dx, y + dy, 4, 4, r[3]); p.rect(W - 15 + dx, y + dy + 1, 2, 2, r[2]); }
        p.rect(W - 10, Hh - 11, 8, 8, P.ink); p.rect(W - 9, Hh - 10, 6, 6, r[1]); p.rect(W - 9, Hh - 10, 6, 2, r[3]); p.line(W - 7, Hh - 11, W - 3, Hh - 17, r[2]); p.rect(W - 9, Hh - 14, 4, 4, KIN.steel[2]); p.vl(W - 9, Hh - 14, 4, KIN.steel[3]);
      } else for (let x = 3, n = 0; x < W - 10; x += 14, n++) for (let y = 4 + (n & 1) * 4; y < Hh - 9; y += 13) { const g = KIN.stone; p.rect(x - 1, y - 1, 12, 9, P.ink); p.rect(x, y, 10, 3, g[3]); p.rect(x, y + 3, 10, 4, g[2]); p.hl(x, y + 6, 10, g[0]); p.vl(x + 9, y + 3, 4, g[1]); }
      return;
    }
    p.rect(1, 1, W - 2, Hh - 2, KIN.sandstone[2]); p.rect(3, 3, W - 6, Hh - 6, KIN.sandstone[3]); p.rect(5, 5, W - 10, Hh - 10, KIN.sandstone[2]);
    for (let x = 1; x < W; x += 8) { p.rect(x, -4, 2, 6, r[1]); p.px(x, -4, r[3]); p.rect(x, Hh - 6, 2, 6, r[1]); p.px(x, Hh - 6, r[3]); }
    p.hl(1, -2, W - 2, r[2]); p.hl(1, -1, W - 2, r[0]); p.hl(1, Hh - 4, W - 2, r[2]); p.hl(1, Hh - 3, W - 2, r[0]);
    if (k === 'trainingyard') { p.rect(9, 0, 2, 14, r[1]); p.rect(5, 3, 11, 2, r[2]); p.rect(7, -5, 7, 10, P.ink); p.rect(8, -4, 5, 8, KIN.sandstone[3]); p.hl(8, 0, 5, r[1]); p.disc(W - 12, Hh / 2, 6, P.ink); p.disc(W - 12, Hh / 2, 5, P.bone); p.disc(W - 12, Hh / 2, 3, P.danger); p.disc(W - 12, Hh / 2, 1, P.gold); }
  },
  statue(p, o) { // a robed figure with a sword held high, on a stepped plinth, in the material
    const W = o.W, Hh = o.H, r = ramp(o, KIN.marble), big = W > 16, s = big ? 2 : 1, y0 = Hh - (big ? 9 : 5);
    const FIG = ['.........3.', '.........3.', '...333...3.', '..33221..3.', '..32221..3.', '..32221.333', '...221..221', '.33222212..', '33222222...', '32.32221...', '32.32221...', '221322211..', '...322221..', '..3322211..', '..3222211..', '..3222211..', '.332222111.', '.322222111.'];
    p.shadow(W / 2, Hh - 1, W / 2, 1.6);
    p.rect(1, y0, W - 2, Hh - y0 - 1, r[1]); p.hl(1, y0, W - 2, r[3]); p.hl(1, Hh - 2, W - 2, r[0]); if (big) { p.rect(4, y0 - 3, W - 8, 3, r[1]); p.hl(4, y0 - 3, W - 8, r[3]); }
    const x = (W >> 1) - 5 * s, y = y0 - (big ? 3 : 0) - FIG.length * s;
    FIG.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') p.rect(x + i * s, y + j * s, s, s, r[+row[i]]); });
  },
  hanging(p, o) { // a tapestry on a rod, or a banner on a pole (squad colours); o.n: the sway frame 0-2 (W7.3)
    const k = k_(o), br = [RAMP.red, RAMP.water, RAMP.grass, RAMP.plum][(o.v | 0) & 3], f = (o.n | 0) % 3;
    if (k === 'banner') { // sub-pixel sway: the lower rows lean one px with the wind, the tail two in frame 2
      p.vl(3, -14, 29, RAMP.darkwood[1]); p.px(3, -15, P.gold);
      for (let i = 0; i < 11; i++) {
        const y = -12 + i, dx = f === 0 ? 0 : f === 1 ? (i >= 6 ? 1 : 0) : (i >= 3 ? 1 : 0) + (i >= 8 ? 1 : 0);
        if (dx) p.hl(4, y, dx, br[0]);   // the cloth stays tied to the pole: the fold shows its shaded side
        if (i < 10) { p.hl(4 + dx, y, 9, br[1]); p.px(4 + dx, y, br[2]); }
        else { p.hl(4 + dx, y, 3, br[1]); p.hl(10 + dx, y, 3, br[1]); }
      }
      const ex = f === 0 ? 0 : 1; p.px(8 + (f === 2 ? 1 : 0), -9, P.gold); p.px(7 + ex, -7, P.gold); p.px(9 + ex, -7, P.gold);
      return;
    }
    p.hl(0, -12, 16, RAMP.darkwood[1]); p.rect(2, -11, 12, 18, br[1]); p.dither(2, -11, 12, 18, br[0], 4);
    p.rect(4, -8, 8, 8, br[2]); p.px(7, -6, P.gold); p.px(8, -4, P.gold); p.px(6, -3, P.gold);
    for (let x = 2; x < 14; x += 2) p.px(x + (f === 1 ? 1 : 0), 7 + (f === 2 && x > 6 ? 1 : 0), br[2]);   // the fringe stirs
    if (f) p.px(f === 1 ? 13 : 2, 6, br[0]);
  },
  stall(p, o) { // the trade post: a counter under a striped awning, goods on display
    const W = o.W, Hh = o.H, w = KIN.wood, c = KIN.cloth;
    p.shadow(W / 2, Hh - 1, W / 2, 1.8);
    p.rect(3, -6, W - 6, Hh - 6, P.night); p.dither(3, -6, W - 6, Hh - 6, KIN.walnut[1], 10);
    for (const x of [1, W - 4]) { p.rect(x, -12, 3, Hh + 10, w[1]); p.vl(x, -12, Hh + 10, w[2]); p.vl(x + 2, -12, Hh + 10, w[0]); }
    for (let x = 0, n = 0; x < W; x += 6, n++) { const q = n & 1 ? [P.mist, P.bone] : [c[1], c[2]]; p.rect(x, -14, 6, 9, q[1]); p.rect(x, -8, 6, 3, q[0]); p.rect(x + 1, -5, 4, 1, q[0]); }
    p.hl(0, -14, W, KIN.brass[2]);
    const y = Hh - 16; p.rect(0, y, W, 5, w[2]); p.hl(0, y, W, w[3]); p.rect(1, y + 5, W - 2, 10, w[1]); p.hl(1, y + 5, W - 2, w[0]); for (let x = 8; x < W - 3; x += 8) p.vl(x, y + 6, 8, w[0]); p.hl(1, Hh - 2, W - 2, w[0]);
    p.rect(4, y - 6, 9, 7, P.ink); p.rect(5, y - 5, 7, 5, KIN.brass[2]); p.hl(5, y - 5, 7, KIN.brass[3]);
    p.rect(16, y - 8, 7, 9, P.ink); p.rect(17, y - 7, 5, 7, KIN.clay[2]); p.vl(17, y - 7, 7, KIN.clay[3]); p.rect(18, y - 8, 3, 1, KIN.clay[1]);
    p.rect(26, y - 5, 10, 6, P.ink); p.rect(27, y - 4, 8, 2, KIN.violet[2]); p.rect(27, y - 2, 8, 2, KIN.blue[2]);
    p.rect(39, y - 5, 5, 6, P.ink); p.rect(40, y - 4, 3, 4, KIN.green[2]); p.px(40, y - 4, KIN.green[3]);
  },
  fireplace(p, o) { // a stone fireplace against a wall: dressed cheeks, a wide mouth with logs, a wooden mantel (the flame is live)
    const W = o.W, Hh = o.H, g = o.fam === 'stone' && o.r ? o.r : KIN.stone, w = KIN.wood;
    p.shadow(W / 2, Hh - 1, W / 2 + 1, 1.4);
    if (Hh > W) { p.rect(0, -10, W, Hh + 9, g[2]); p.vl(0, -10, Hh + 9, g[3]); p.vl(W - 1, -10, Hh + 9, g[0]); p.rect(3, 4, W - 6, Hh - 10, P.ink); p.rect(4, Hh - 12, W - 8, 5, P.ember1); p.rect(5, Hh - 11, W - 10, 3, P.orange); p.rect(-1, -12, W + 2, 4, w[2]); p.hl(-1, -12, W + 2, w[3]); p.hl(-1, -9, W + 2, w[0]); p.hl(0, Hh - 3, W, g[0]); return; }
    p.rect(0, -8, W, Hh + 7, g[2]); p.vl(0, -8, Hh + 7, g[3]); p.vl(W - 1, -8, Hh + 7, g[0]); p.hl(0, Hh - 2, W, g[0]);
    for (const y of [-2, 4, 10]) { p.hl(0, y, 6, g[1]); p.hl(W - 6, y, 6, g[1]); } p.hl(6, -4, W - 12, g[1]); for (const x of [11, 16, 21]) p.vl(x, -7, 3, g[1]);
    p.rect(6, -1, W - 12, 13, P.ink); p.hl(7, -2, W - 14, P.ink); p.rect(7, 8, W - 14, 4, P.ember1); p.rect(9, 8, W - 18, 3, P.orange);
    p.rect(8, 9, W - 16, 2, KIN.walnut[1]); p.hl(8, 9, W - 16, KIN.walnut[3]); p.rect(3, 12, W - 6, 3, g[3]); p.hl(3, 14, W - 6, g[1]);
    p.rect(-1, -12, W + 2, 4, w[2]); p.hl(-1, -12, W + 2, w[3]); p.hl(-1, -9, W + 2, w[0]);
  },
  potwheel(p, o) { // the potter's wheel: a kick wheel, a head on its shaft, a pot in the making
    const w = KIN.wood, c = KIN.clay;
    p.shadow(8, 13, 7.5, 1.6);
    p.ellipse(8, 12, 7.4, 3, w[0]); p.ellipse(8, 11, 7.4, 3, w[1]); p.ellipse(8, 10.6, 6, 2, w[2]);
    p.rect(7, 5, 2, 6, KIN.iron[2]); p.ellipse(8, 5, 6, 2, w[1]); p.ellipse(8, 4, 6, 2, w[3]);
    p.rect(4, -3, 8, 7, P.ink); p.rect(5, -2, 6, 5, c[2]); p.vl(5, -2, 5, c[3]); p.vl(10, -2, 5, c[1]); p.rect(6, -4, 4, 2, c[1]); p.hl(5, -4, 6, c[3]);
  },
  desks(p, o) { // the scriptorium: rows of slanted desks with open books and a lamp
    const W = o.W, Hh = o.H, r = ramp(o);
    for (let y = 2; y < Hh - 6; y += 10) for (let x = 2; x < W - 10; x += 14) {
      board(p, x, y, 10, 5, r); p.rect(x + 2, y + 1, 6, 3, P.bone); p.vl(x + 5, y + 1, 3, P.mist); p.rect(x + 1, y + 5, 2, 4, r[0]); p.rect(x + 7, y + 5, 2, 4, r[0]);
    }
    p.px(W - 5, 0, P.flame); p.px(W - 5, 1, P.gold); p.rect(W - 6, 2, 3, 2, P.slate2);
  },
  // Garden plots and farm furniture by key: planter box, mushroom bed, compost heap, beehive skep, scarecrow.
  plot(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), r = ramp(o);
    if (k === 'archery_target') { // a straw butt on a trestle, ringed, with two arrows in it
      p.shadow(8, 14, 6, 1.4, 8); p.line(4, 4, 2, 14, RAMP.wood[0]); p.line(11, 4, 13, 14, RAMP.wood[0]); p.disc(8, 1, 7, P.tan); p.disc(8, 1, 6, P.bone); p.disc(8, 1, 4, P.danger); p.disc(8, 1, 2, P.bone); p.px(8, 1, P.danger);
      p.line(9, 0, 13, -4, P.umber2); p.px(14, -5, P.mist); p.line(6, 3, 1, 0, P.umber2); p.px(0, -1, P.mist); return;
    }
    if (k === 'scarecrow') { p.vl(8, -10, 25, RAMP.wood[0]); p.hl(2, -4, 13, RAMP.wood[1]); p.rect(5, -6, 7, 9, RAMP.plum[1]); p.disc(8, -11, 3, P.sand); p.hl(4, -14, 9, P.umber2); p.px(7, -11, P.ink); p.px(9, -11, P.ink); return; }
    if (k === 'beehive') { // a coiled straw skep on a stool, bees at its door
      const s = KIN.sandstone, w = KIN.wood; p.shadow(8, 14, 7, 1.4);
      p.rect(1, 9, 14, 3, w[2]); p.hl(1, 9, 14, w[3]); p.rect(2, 12, 3, 3, w[0]); p.rect(11, 12, 3, 3, w[0]);
      for (let y = -7; y < 9; y++) { const hw = y < -5 ? 2 : Math.min(6, 4 + ((y + 5) >> 1)), c = (y + 8) % 3 === 0 ? s[0] : s[2]; p.hl(8 - hw, y, hw * 2, c); if (c !== s[0]) { p.hl(8 - hw + 1, y, hw, s[3]); p.px(7 + hw, y, s[1]); } }
      p.rect(6, 5, 4, 4, P.ink); for (const [x, y] of [[1, -3], [13, -6], [14, 4]]) { p.px(x, y, P.gold); p.px(x + 1, y, P.ink); } return;
    }
    if (k === 'compost') { // a slatted bin, brown leavings and green tops heaped in it
      const w = KIN.wood, e = KIN.walnut, g = KIN.green; p.shadow(8, 14, 8, 1.4);
      p.ellipse(8, 5, 7, 6, e[1]); p.ellipse(7, 3, 5, 4, e[2]); p.rect(4, 1, 4, 2, g[2]); p.px(4, 1, g[3]); p.rect(10, 3, 3, 2, g[2]); p.hl(10, 3, 2, g[3]); p.rect(6, 4, 3, 2, KIN.ember[2]);
      for (const y of [6, 10]) { p.rect(0, y, 16, 3, w[2]); p.hl(0, y, 16, w[3]); p.hl(0, y + 3, 16, w[0]); } for (const x of [0, 13]) { p.rect(x, 3, 3, 12, w[1]); p.vl(x, 3, 12, w[3]); } return;
    }
    board(p, 0, 4, W, Hh - 5, r);
    p.rect(2, 4, W - 4, 4, P.umber1);
    if (k === 'mushbed') { for (let x = 3; x < W - 3; x += 5) for (let y = 6; y < Hh - 4; y += 7) { p.vl(x + 1, y, 2, P.bone); p.rect(x, y - 2, 3, 2, P.teal); p.px(x, y - 2, P.mist); } return; }
    for (let x = 2; x < W - 2; x += 3) { p.vl(x, -2, 6, P.moss2); p.px(x, -3, [P.danger, P.gold, P.violet, P.bone][(x >> 1) & 3]); }
  },
  headframe(p, o) { // the mine headframe: a timber A-frame with a sheave wheel over the shaft
    const W = o.W, Hh = o.H, r = RAMP.darkwood, cx = W >> 1;
    const s = KIN.stone, w = KIN.wood, b = KIN.brass; p.shadow(cx, Hh - 2, cx - 2, 2);
    p.rect(cx - 13, 12, 26, 20, s[1]); p.hl(cx - 13, 12, 26, s[3]); p.hl(cx - 13, 31, 26, s[0]); p.rect(cx - 9, 15, 18, 13, P.ink);   // the shaft in its kerb
    p.rect(cx - 1, -18, 2, 38, KIN.sandstone[2]); p.rect(cx - 5, 18, 10, 9, w[1]); p.hl(cx - 5, 18, 10, w[3]); p.vl(cx, 19, 8, w[0]);     // the rope and the tub on it
    for (const d of [0, 1]) timber(p, d ? W - 7 : 3, Hh - 3, d ? cx + 3 : cx - 7, -20, 4, r);
    p.rect(9, 6, W - 18, 3, w[2]); p.hl(9, 6, W - 18, w[3]); p.hl(9, 8, W - 18, w[0]);
    p.disc(cx, -17, 8, KIN.iron[0]); p.disc(cx, -17, 7, b[2]); p.disc(cx, -17, 5, KIN.walnut[0]); p.rect(cx - 5, -18, 10, 2, b[2]); p.rect(cx - 1, -22, 2, 10, b[2]); p.rect(cx - 1, -18, 2, 2, b[3]);
    p.rect(2, Hh - 5, 12, 4, w[2]); p.hl(2, Hh - 5, 12, w[3]); p.rect(W - 14, Hh - 5, 12, 4, w[2]); p.hl(W - 14, Hh - 5, 12, w[3]);
  },
  'frame.seat'(p, o) { // a stool, or a long bench seat (2 x 1)
    const W = o.W, Hh = o.H, r = ramp(o);
    if (Hh > W) { // a long seat going away from the viewer
      p.shadow(8, Hh - 1, 6, 1.4); for (const x of [3, 10]) { p.rect(x, Hh - 7, 3, 6, r[1]); p.vl(x + 2, Hh - 7, 6, r[0]); }
      p.rect(2, 1, 12, Hh - 9, r[2]); p.hl(2, 1, 12, r[3]); p.vl(2, 1, Hh - 9, r[3]); p.vl(8, 3, Hh - 13, r[1]); p.rect(2, Hh - 8, 12, 2, r[1]); return;
    }
    if (W <= 16) { // a round seat on three legs
      p.shadow(8, 13, 6, 1.4);
      pic(p, 2, 3, ['...333333...', '.3322222233.', '322222222222', '322222222221', '122222222221', '.1111111111.', '..11000011..', '..11....11..', '..10....10..', '..10....10..'], r); return;
    }
    p.shadow(W / 2, 13, W / 2, 1.4);
    for (const x of [3, W - 6]) { p.rect(x, 8, 3, 6, r[1]); p.vl(x + 2, 8, 6, r[0]); }
    p.rect(0, 3, W, 5, r[2]); p.hl(0, 3, W, r[3]); p.hl(0, 7, W, r[1]); p.hl(0, 8, W, r[0]);
  },

  // ---- Props ------------------------------------------------------------------------------------------
  // The goods on a bench top by key: bow and arrows (fletcher), cloth bolts (tailor, loom shuttle),
  // gems (jeweller), a book and quill (study), a map (survey table), a cleaver and a joint (butcher),
  // vials (apothecary), a rough figure (sculptor).
  wares(p, o) {
    const k = k_(o), W = o.W;
    if (k === 'fletcher') { p.line(3, 3, 14, -2, RAMP.wood[2]); p.line(3, 3, 14, -2, RAMP.wood[2]); p.line(4, 1, 13, -3, P.bone); for (let x = 17; x < W - 3; x += 3) { p.vl(x, -4, 7, RAMP.wood[3]); p.px(x, -5, P.slate3); p.px(x, 2, P.danger); } }
    else if (k === 'loom') { // an upright frame: pale warp above, the finished blue cloth on its beam below
      const w = KIN.wood, b = KIN.blue, c = KIN.linen;
      if (W < o.H) { p.rect(2, 0, 12, 14, c[2]); for (let x = 4; x < 14; x += 3) p.vl(x, 0, 14, c[1]); p.rect(2, 9, 12, 8, b[1]); p.hl(2, 9, 12, b[2]); p.rect(0, -2, 16, 3, w[2]); p.hl(0, -2, 16, w[3]); p.rect(1, 17, 14, 3, w[2]); p.hl(1, 17, 14, w[3]); return; }
      p.rect(3, -10, W - 6, 21, P.ink); p.rect(5, -9, W - 10, 9, c[2]); for (let x = 7; x < W - 6; x += 3) p.vl(x, -9, 9, c[1]);
      p.rect(5, 0, W - 10, 8, b[1]); p.hl(5, 0, W - 10, b[2]); for (let x = 8, n = 0; x < W - 7; x += 5, n++) { p.rect(x, 3, 2, 2, KIN.brass[2]); }
      p.rect(3, -3, W - 6, 2, w[1]); p.hl(3, -3, W - 6, w[3]); p.rect(13, -1, 6, 2, KIN.cloth[2]); p.hl(13, -1, 6, KIN.cloth[3]);
      for (const x of [1, W - 4]) { p.rect(x, -11, 3, 25, w[1]); p.vl(x, -11, 25, w[2]); p.vl(x + 2, -11, 25, w[0]); }
      p.rect(0, -12, W, 3, w[2]); p.hl(0, -12, W, w[3]); p.hl(0, -10, W, w[0]); p.rect(3, 8, W - 6, 3, w[2]); p.hl(3, 8, W - 6, w[3]); p.hl(3, 10, W - 6, w[0]);
    }
    else if (k === 'tailor') { for (const [x, c] of [[2, KIN.cloth], [10, KIN.blue], [18, KIN.linen]]) { p.rect(x, -3, 7, 5, c[1]); p.hl(x, -3, 7, c[3]); p.hl(x, -2, 7, c[2]); p.hl(x, 2, 7, P.ink); } p.rect(W - 6, -1, 4, 2, KIN.steel[2]); p.px(W - 3, 1, KIN.steel[1]); }
    else if (k === 'jeweller') { // three cut stones on a dark cloth, a lens on its stand
      p.rect(3, -2, 17, 5, P.ink); p.rect(4, -2, 15, 4, KIN.violet[0]); for (const [x, c] of [[5, KIN.cloth], [10, KIN.green], [15, KIN.blue]]) { p.rect(x, -1, 3, 2, c[2]); p.px(x, -1, c[3]); p.px(x + 1, 1, c[1]); }
      p.rect(W - 9, 1, 7, 2, KIN.iron[1]); p.rect(W - 6, -2, 2, 3, KIN.brass[1]); p.rect(W - 8, -5, 6, 3, KIN.brass[2]); p.rect(W - 7, -4, 4, 1, P.shallow);
    }
    else if (k === 'study' || k === 'surveytable') {
      if (k === 'surveytable') { p.rect(3, -3, W - 6, 6, P.sand); p.dither(3, -3, W - 6, 6, P.tan, 4); p.line(5, 1, W - 8, -2, P.water); p.px(W >> 1, -1, P.danger); }
      else { p.rect(4, -2, 8, 4, P.bone); p.vl(8, -2, 4, P.mist); p.line(W - 8, 1, W - 4, -4, P.bone); p.px(W - 9, 2, P.ink); }
    } else if (k === 'butcher') { // a joint of meat and a cleaver
      p.rect(3, -4, 13, 7, P.ink); p.rect(4, -3, 9, 5, KIN.cloth[2]); p.hl(5, -3, 7, KIN.cloth[3]); p.hl(4, 1, 9, KIN.cloth[1]); p.rect(12, -2, 3, 2, P.bone); p.rect(6, -1, 3, 1, P.bone);
      p.rect(W - 13, -3, 7, 5, KIN.steel[2]); p.hl(W - 13, -3, 7, KIN.steel[3]); p.hl(W - 13, 1, 7, KIN.steel[0]); p.rect(W - 6, -3, 4, 2, KIN.walnut[1]);
    } else if (k === 'apothecary') { // bottles on a rail at the back; a mortar, herbs and the recipe before them
      const c = [KIN.green, KIN.cloth, KIN.blue, KIN.brass, KIN.violet], w = KIN.wood;
      p.rect(1, -10, W - 2, 12, w[0]); for (let n = 0; n < 5; n++) { const x = 3 + n * 6; p.rect(x, -5, 4, 5, c[n][2]); p.vl(x, -5, 5, c[n][3]); p.rect(x + 1, -8, 2, 3, c[n][1]); p.hl(x + 1, -8, 2, P.bone); }
      p.rect(0, -11, W, 2, w[2]); p.hl(0, -11, W, w[3]); p.rect(0, 0, W, 2, w[2]); p.hl(0, 0, W, w[3]); p.vl(0, -10, 11, w[1]); p.vl(W - 1, -10, 11, w[1]); p.hl(0, 2, W, P.ink);
      p.rect(2, 7, 9, 10, P.ink); p.rect(3, 8, 7, 8, KIN.linen[3]); p.hl(4, 10, 5, KIN.linen[0]); p.hl(4, 12, 4, KIN.linen[0]);
      p.rect(12, 9, 9, 8, P.ink); p.rect(13, 10, 7, 6, KIN.stone[2]); p.hl(12, 10, 9, KIN.stone[3]); p.hl(13, 15, 7, KIN.stone[0]); p.line(17, 9, 19, 5, w[3]);
      p.rect(22, 9, 8, 7, P.ink); p.rect(23, 10, 6, 5, KIN.green[1]); p.rect(23, 9, 3, 3, KIN.green[2]); p.rect(26, 10, 3, 2, KIN.green[3]); p.rect(25, 14, 2, 2, w[2]);
    } else if (k === 'sculptor') { // a marble bust half out of its block, a mallet and a chisel beside it
      const m = KIN.marble; p.rect(11, 5, 15, 13, P.ink); p.rect(12, 6, 13, 11, m[2]); p.hl(12, 6, 13, m[3]); p.vl(24, 6, 11, m[0]); p.hl(12, 16, 13, m[0]); p.vl(18, 9, 5, m[1]);
      p.rect(11, -2, 15, 8, P.ink); p.rect(12, 1, 13, 5, m[2]); p.hl(12, 1, 13, m[3]); p.rect(23, 1, 2, 5, m[1]); p.rect(14, -11, 9, 12, P.ink); p.rect(15, -10, 7, 9, m[2]); p.vl(15, -9, 7, m[3]); p.hl(15, -10, 7, m[3]); p.vl(21, -9, 8, m[1]); p.rect(16, -1, 5, 2, m[1]); p.px(17, -6, m[0]); p.px(20, -6, m[0]); p.hl(18, -3, 2, m[0]);
      p.rect(2, 4, 6, 4, KIN.walnut[2]); p.hl(2, 4, 6, KIN.wood[3]); p.rect(4, 8, 2, 7, KIN.wood[1]); p.vl(8, 10, 6, KIN.steel[2]);
      p.rect(27, 15, 3, 2, m[1]);
    }
  },
  // Marks on a wall block by key: palisade stakes, the reinforced wall's iron bands, an arrow slit, a window pane.
  wallmark(p, o) {
    const k = k_(o), cy = -8, fy = 8, m = o.mask | 0;
    // stakes along the top end only (in a north-south run they poked into the cap of the piece above)
    if (k === 'palisade') { if (!(m & 1)) for (let x = 1; x < 16; x += 4) { p.rect(x, cy - 3, 3, 3, RAMP.wood[2]); p.px(x + 1, cy - 4, RAMP.wood[3]); } return; }
    // a piece with a wall to the south has no face (wallblock): the mark goes on the cap, seen from above. On the
    // face rows it floated loose under the cap, or hid behind the next piece (a window in a north-south run vanished)
    if (m & 4) {
      if (k === 'rwall') { p.hl(0, cy + 3, 16, P.slate1); p.hl(0, cy + 11, 16, P.slate1); p.px(3, cy + 3, P.slate3); p.px(12, cy + 11, P.slate3); }
      else if (k === 'embrasure') { p.rect(2, cy + 7, 12, 2, P.ink); p.rect(7, cy + 5, 2, 6, P.ink); }
      else if (k === 'panel_wall') { // boards run on along the wall, turning with it
        const c = RAMP.sandy, y = m & 1 ? cy : cy + 4;
        if (m & 10) { const x0 = m & 8 ? 0 : 5, x1 = m & 2 ? 16 : 11; p.rect(x0, cy + 4, x1 - x0, 6, c[2]); p.hl(x0, cy + 4, x1 - x0, c[3]); p.hl(x0, cy + 9, x1 - x0, c[0]); }
        p.rect(5, y, 6, 8 - y, c[2]); p.vl(5, m & 8 ? cy + 9 : y, 8 - (m & 8 ? cy + 9 : y), c[3]); p.vl(10, m & 2 ? cy + 9 : y, 8 - (m & 2 ? cy + 9 : y), c[0]); p.hl(6, cy + 13, 4, c[1]);
      }
      else if (k === 'window') { p.rect(6, cy + 2, 4, 12, P.night); p.rect(7, cy + 3, 2, 10, P.shallow); p.hl(7, cy + 8, 2, P.slate1); p.px(7, cy + 3, P.mist); }
      return;
    }
    if (k === 'panel_wall') { // planed boards laid along the cap and set upright on the face
      p.rect(0, cy + 4, 16, 6, RAMP.sandy[2]); p.hl(0, cy + 4, 16, RAMP.sandy[3]); p.hl(0, cy + 9, 16, RAMP.sandy[0]); p.vl(8, cy + 5, 4, RAMP.sandy[1]); if (m & 1) { p.rect(5, cy, 6, 5, RAMP.sandy[2]); p.vl(5, cy, 4, RAMP.sandy[3]); p.vl(10, cy, 4, RAMP.sandy[0]); }
      p.rect(0, fy + 1, 16, 6, RAMP.sandy[2]); for (let x = 3; x < 16; x += 4) p.vl(x, fy + 1, 6, RAMP.sandy[1]); p.hl(0, fy + 1, 16, RAMP.sandy[3]); return;
    }
    if (k === 'rwall') { p.hl(0, fy + 1, 16, P.slate1); p.hl(0, fy + 5, 16, P.slate1); p.px(3, fy + 1, P.slate3); p.px(12, fy + 5, P.slate3); return; }
    if (k === 'embrasure') { p.rect(7, fy, 2, 7, P.ink); p.hl(6, fy + 2, 4, P.ink); return; }
    if (k === 'window') { p.rect(4, fy, 8, 6, P.night); p.rect(5, fy + 1, 6, 4, P.shallow); p.vl(8, fy + 1, 4, P.slate1); p.px(5, fy + 1, P.mist); }
  },
  // A shop board over the door by key (tavern mug, apothecary leaf, smithy anvil...); 1-tile boards.
  sign(p, o) { // a board hung from an iron arm, one plain mark on it
    const k = k_(o), w = KIN.wood, c = k === 'tavern' ? P.gold : k === 'barracks' ? P.danger : k === 'granary' ? P.sand : k === 'temple' ? P.flame : P.bone;
    p.hl(0, -6, 11, P.ink); p.rect(0, -4, 11, 9, P.ink); p.vl(2, -5, 2, KIN.iron[2]); p.vl(8, -5, 2, KIN.iron[2]); p.rect(1, -3, 9, 7, w[1]); p.hl(1, -3, 9, w[3]);
    if (k === 'tavern') { p.rect(3, -1, 4, 4, c); p.hl(3, -2, 4, P.bone); p.px(7, 0, c); p.px(7, 1, c); return; }
    p.rect(3, 0, 5, 3, c); p.rect(4, -1, 3, 1, c);
  },
  magmarun(p, o) { // a magma machine: molten rock runs along its foot in place of a fire
    const W = o.W, Hh = o.H; p.rect(1, Hh - 4, W - 2, 4, P.ink); p.rect(2, Hh - 3, W - 4, 2, P.ember1); p.hl(3, Hh - 3, W - 8, P.orange); for (let x = 4; x < W - 4; x += 6) { p.px(x, Hh - 3, P.flame); p.px(x + 2, Hh - 2, P.gold); }
  },
  bunkframe(p, o) { // the upper bunk over a bed frame: four posts, a second mattress with its pillow and blanket, a ladder
    const W = o.W, r = ramp(o), c = KIN.green;
    p.rect(1, -11, W - 2, 13, r[1]); p.rect(3, -10, W - 6, 4, KIN.linen[3]); p.rect(3, -6, W - 6, 5, c[1]); p.hl(3, -6, W - 6, c[3]); p.rect(1, -1, W - 2, 3, r[2]); p.hl(1, -1, W - 2, r[3]); p.hl(1, 2, W - 2, P.ink);
    for (const x of [0, W - 3]) { p.rect(x, -13, 3, o.H + 11, r[1]); p.vl(x, -13, o.H + 11, r[2]); p.vl(x + 2, -12, o.H + 10, r[0]); p.hl(x, -13, 3, r[3]); }
  },

  // ---- Floors (painted by ground.js for the floor layer) ----------------------------------------------
  cobbles(p, o) { const r = ramp(o, RAMP.granite); p.rect(0, 0, 16, 16, r[0]); for (let y = 0; y < 16; y += 4) for (let x = (y & 4) ? 2 : 0; x < 16; x += 4) { p.rect(x, y, 3, 3, r[1]); p.px(x, y, r[2]); } },
  bricks(p, o) { const r = RAMP.red; p.rect(0, 0, 16, 16, r[0]); for (let y = 0; y < 16; y += 4) for (let x = (y & 4) ? -4 : 0; x < 16; x += 8) { p.rect(x + 1, y + 1, 7, 3, r[1]); p.hl(x + 1, y + 1, 7, r[2]); } },
  carpet(p, o) { const r = RAMP.plum; p.rect(0, 0, 16, 16, r[1]); p.dither(0, 0, 16, 16, r[0], 3); p.hl(0, 1, 16, P.gold); p.hl(0, 14, 16, P.gold); for (let x = 3; x < 16; x += 5) p.px(x, 8, P.ember1); },
  deck(p, o) { const r = RAMP.wood; p.rect(0, 0, 16, 16, P.deep); for (let x = 0; x < 16; x += 4) { p.rect(x, 0, 3, 16, r[2]); p.vl(x, 0, 16, r[3]); p.px(x + 1, 5, r[0]); p.px(x + 1, 12, r[0]); } },
  // ---- Stage Z2 (keys.js Z2_PARTS): the bench add-ons, the winch, the cell bed and the memorial slab ----------
  // One base for the add-ons, keyed by the add-on id: each is a small working fixture that reads as its verb at a
  // glance (blocks under a saw, water in a trough, a crucible on coals, silk on a frame), lit from the top-left.
  addon(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), w = RAMP.wood, dw = RAMP.darkwood, g = RAMP.granite;
    const coals = (x, y, n) => { p.rect(x, y, n, 2, P.ember0); for (let i = 0; i < n; i += 2) p.px(x + i, y, i & 2 ? P.orange : P.ember1); };
    if (k === 'cutting_yard') { // a great pale block on a trestle, a saw half way through it, a cut slab beside it
      const s = KIN.limestone, t = KIN.wood, b = KIN.steel; p.shadow(8, 14, 8, 1.4);
      p.rect(1, 9, 14, 3, t[2]); p.hl(1, 9, 14, t[3]); p.rect(2, 12, 3, 3, t[0]); p.rect(11, 12, 3, 3, t[0]);
      p.rect(1, -1, 14, 10, s[2]); p.hl(1, -1, 14, s[3]); p.vl(1, -1, 10, s[3]); p.rect(1, 4, 14, 5, s[1]); p.hl(1, 8, 14, s[0]);
      p.rect(9, 0, 2, 7, P.ink); p.rect(8, -9, 4, 12, b[2]); p.vl(8, -9, 12, b[3]); for (let y = -8; y < 3; y += 2) p.px(12, y, b[1]); p.rect(6, -11, 8, 3, t[2]); p.hl(6, -11, 8, t[3]); return;
    }
    if (k === 'cask_cellar') { // three casks racked, seen from their ends
      p.shadow(8, 14, 8, 1.4); p.rect(0, 12, 16, 3, KIN.walnut[1]); p.hl(0, 12, 16, KIN.walnut[3]);
      for (const [x, y] of [[4, 8], [12, 8], [8, 0]]) { caskEnd(p, x, y, 4); p.rect(x - 1, y, 2, 2, P.gold); }
      return;
    }
    if (k === 'quench_trough') { // a stone trough of dark water, a curl of steam
      block(p, 0, 4, 16, 10, g); p.rect(2, 6, 12, 5, P.deep); p.dither(2, 6, 12, 5, P.water, 5); p.hl(3, 6, 4, P.shallow);
      p.px(9, 3, P.mist); p.px(10, 1, P.slate3); p.px(9, -1, P.mist); p.line(11, 7, 15, -2, P.slate2); return;
    }
    if (k === 'armourer_stand') { // a cross-stand wearing a mail shirt and a helm
      p.vl(7, -10, 25, dw[1]); p.hl(2, -5, 12, dw[1]); p.rect(5, 13, 6, 2, dw[0]);
      p.rect(3, -4, 10, 11, RAMP.iron[1]); p.dither(3, -4, 10, 11, RAMP.iron[2], 6); p.hl(3, -4, 10, RAMP.iron[3]); p.vl(12, -4, 11, RAMP.iron[0]);
      p.rect(5, -12, 6, 4, RAMP.steel[2]); p.hl(5, -12, 6, RAMP.steel[3]); p.hl(5, -9, 6, RAMP.steel[0]); return;
    }
    if (k === 'slag_pit') { // a ring of stones round cooling slag, white hot at its heart
      const e = KIN.ember, s = KIN.stone; p.shadow(8, 14, 8, 1.4);
      p.ellipse(8, 8, 8, 7, s[0]); p.ellipse(8, 7, 8, 7, s[2]); p.ellipse(8, 7, 6, 5, P.ink); p.ellipse(8, 8, 6, 4.4, e[0]); p.ellipse(8, 8, 5, 3.4, e[1]); p.ellipse(8, 8, 3, 2, e[2]); p.rect(7, 7, 2, 2, P.flame);
      for (const [x, y] of [[2, 3], [7, 0], [12, 3], [1, 8], [13, 9], [4, 12], [9, 12]]) { p.rect(x, y, 3, 2, s[3]); p.hl(x, y + 2, 3, s[1]); }
      return;
    }
    if (k === 'alloy_crucible') { // a clay crucible on coals, two metals swirled in it
      p.rect(3, 12, 10, 2, g[0]); coals(4, 10, 8);
      for (let y = 1; y < 10; y++) { const hw = 3 + (y < 3 ? y : 3); p.hl(8 - hw, y, hw * 2, RAMP.red[0]); p.px(8 - hw, y, RAMP.red[1]); }
      p.ellipse(8, 1, 5, 2, RAMP.red[1]); p.hl(5, 1, 3, P.gold); p.hl(8, 1, 3, P.mist); p.px(8, 0, P.flame); return;
    }
    if (k === 'ember_forge') { // a low stone hearth open to the ember below: no chimney, the glow comes up from the pool
      block(p, 0, 0, W, Hh - 1, g); p.rect(3, 3, W - 6, Hh - 7, P.ink);
      p.dither(3, 3, W - 6, Hh - 7, P.ember0, 10); p.hl(4, Hh - 6, W - 8, P.ember1); for (let x = 5; x < W - 5; x += 4) p.px(x, Hh - 7, P.orange);
      p.px(W >> 1, 5, P.gold); p.px((W >> 1) + 3, 6, P.flame);
      p.rect(W - 9, -5, 7, 3, RAMP.iron[2]); p.hl(W - 9, -5, 7, RAMP.iron[3]); p.rect(W - 7, -2, 3, 3, RAMP.iron[1]); return;
    }
    if (k === 'tap_stand') { // a cask on a stand, a brass tap in its end and a mug under it
      const w3 = KIN.wood; p.shadow(8, 14, 7, 1.4); for (const x of [1, 12]) { p.rect(x, 5, 3, 10, w3[1]); p.vl(x, 5, 10, w3[2]); } p.rect(0, 5, 16, 3, w3[2]); p.hl(0, 5, 16, w3[3]);
      caskEnd(p, 8, 0, 6); p.rect(7, 2, 3, 5, KIN.brass[2]); p.hl(6, 3, 5, KIN.brass[3]); p.px(8, 7, KIN.brass[1]);
      p.rect(6, 10, 5, 5, KIN.linen[2]); p.hl(6, 10, 5, P.bone); p.vl(11, 11, 3, KIN.linen[1]); return;
    }
    if (k === 'hardening_vat') { // a hooped vat of dark wax, a hide hung over its rim
      const h = KIN.sandstone; p.shadow(8, 14, 7, 1.4); barrel(p, 1, 0, 14, 15); p.rect(2, 0, 12, 2, KIN.walnut[0]); p.hl(3, 0, 5, KIN.walnut[2]);
      p.rect(8, -2, 7, 11, P.ink); p.rect(9, -2, 6, 10, h[2]); p.hl(9, -2, 6, h[3]); p.vl(9, -2, 10, h[3]); p.vl(14, -1, 9, h[1]); p.rect(10, 8, 1, 2, h[2]); p.rect(13, 8, 1, 2, h[1]); return;
    }
    if (k === 'silk_frame') { // a square frame strung with pale silk in a web, a spool below
      p.rect(1, -8, 2, 22, w[1]); p.rect(13, -8, 2, 22, w[1]); p.hl(1, -8, 14, w[2]); p.hl(1, 6, 14, w[0]);
      for (let x = 4; x < 13; x += 2) p.vl(x, -6, 11, (x >> 1) & 1 ? P.bone : P.mist);
      p.line(3, -6, 12, 4, P.bone); p.line(12, -6, 3, 4, P.mist); p.ellipse(8, 11, 3, 2, P.bone); p.px(7, 10, P.slate3); return;
    }
    if (k === 'glazing_kiln') { // a squat round kiln with glazed pots cooling on its shoulder
      for (let y = -2; y < Hh - 1; y++) { const hw = Math.min(7, 4 + ((y + 2) >> 1)); p.hl(8 - hw, y, hw * 2, KIN.clay[1]); p.px(8 - hw, y, KIN.clay[2]); p.px(7 + hw, y, KIN.clay[0]); }
      p.rect(5, Hh - 7, 6, 5, P.ink); p.rect(6, Hh - 6, 4, 3, P.ember1); p.px(7, Hh - 5, P.gold);
      p.rect(2, -6, 3, 4, P.teal); p.px(2, -6, P.mist); p.rect(11, -6, 3, 4, P.shallow); p.px(11, -6, P.bone); return;
    }
    if (k === 'vault_kiln') { // a kiln of fired brick under a keystone arch
      block(p, 1, 2, 14, Hh - 3, KIN.clay); for (let y = 5; y < Hh - 2; y += 3) p.hl(2, y, 12, KIN.clay[0]);
      for (let a = 0; a < 7; a++) { const x = Math.round(8 - Math.cos(a * 0.52) * 7), y = Math.round(2 - Math.sin(a * 0.52) * 7); p.rect(x - 1, y - 1, 2, 2, a === 3 ? P.gold : KIN.clay[2]); }
      p.rect(5, Hh - 7, 6, 5, P.ink); p.rect(6, Hh - 6, 4, 3, P.ember1); return;
    }
    // (an add-on with no drawing of its own yet: a work trestle with a hammer)
    board(p, 1, 4, 14, 4, w); p.vl(2, 8, 6, dw[0]); p.vl(13, 8, 6, dw[0]); p.line(5, 2, 10, -3, dw[1]); p.rect(9, -5, 4, 3, P.slate2);
  },
  // The winch and shaft: a timber A-frame over a dark hatch, a rope drum with a crank, the rope and a hook going down.
  winch(p, o) {
    const w = RAMP.wood, dw = RAMP.darkwood;
    p.rect(2, 6, 12, 9, P.ink); p.dither(2, 6, 12, 9, P.night, 8); p.hl(2, 6, 12, dw[0]);
    for (const x of [1, 14]) { p.vl(x, 5, 10, w[1]); p.px(x, 5, w[3]); }
    p.line(1, -12, 4, 6, w[1]); p.line(14, -12, 11, 6, w[0]); p.hl(0, -12, 16, w[2]); p.hl(0, -11, 16, w[0]);
    p.rect(3, -9, 10, 4, dw[1]); p.hl(3, -9, 10, dw[3]); for (let x = 4; x < 13; x += 2) p.px(x, -7, P.tan);
    p.vl(13, -8, 4, P.slate2); p.hl(13, -5, 3, P.slate2); p.px(15, -5, P.slate3);
    p.vl(8, -5, 15, P.tan); p.rect(7, 10, 3, 2, P.slate3); p.px(9, 12, P.slate2);
  },
  // The cell bed: a stone bunk with a thin blanket and an iron grille across its foot.
  cellbed(p, o) {
    const W = o.W, Hh = o.H, g = RAMP.granite;
    block(p, 1, 1, W - 2, Hh - 2, g); block(p, 0, -3, W, 5, g);
    p.rect(3, 3, W - 6, Hh - 10, RAMP.cold[2]); p.dither(3, 3, W - 6, Hh - 10, RAMP.cold[1], 5); p.rect(3, 3, W - 6, 4, P.mist);
    p.hl(1, Hh - 6, W - 2, RAMP.iron[1]); for (let x = 2; x < W - 1; x += 3) p.vl(x, Hh - 9, 8, RAMP.iron[2]); p.hl(1, Hh - 9, W - 2, RAMP.iron[3]);
  },
  // The memorial slab: a broad upright stone carved with six name lines, a candle stub at its foot.
  slab(p, o) {
    const g = RAMP.pale;
    p.rect(0, 12, 16, 3, RAMP.granite[0]); p.hl(0, 12, 16, RAMP.granite[2]);
    block(p, 1, -9, 14, 21, g); p.hl(2, -9, 12, P.bone); p.px(1, -9, P.slate3); p.px(14, -9, P.slate3);
    for (let y = -6; y < 10; y += 3) { p.hl(3, y, 4 + ((y + 6) % 4), RAMP.granite[1]); p.hl(9, y, 4 - ((y + 6) % 3), RAMP.granite[1]); }
    p.rect(12, 13, 2, 2, P.bone); p.px(12, 12, P.flame);
  },
  // ---- Stage Z4 (keys.js Z4_PARTS): water engineering ----------------------------------------------
  // The hand pump: a stone collar over the shaft, an iron barrel with a long handle and a spout that pours
  // toward the facing side (o.rot; 0 north), a dark pool of water under the collar.
  pump(p, o) {
    const g = RAMP.granite, ir = RAMP.iron, w = RAMP.wood, r = (o.rot | 0) & 3;
    block(p, 2, 6, 12, 8, g); p.rect(4, 8, 8, 4, P.deep); p.hl(5, 9, 3, P.shallow);
    p.rect(6, -6, 4, 14, ir[1]); p.vl(6, -6, 14, ir[2]); p.hl(6, -6, 4, ir[3]); p.rect(5, -8, 6, 2, ir[0]);
    p.line(10, -7, 15, -12, w[1]); p.line(10, -6, 15, -11, w[0]); p.rect(14, -13, 2, 2, w[2]);
    const sx = r === 1 ? 11 : r === 3 ? 1 : 7, sy = r === 0 ? -4 : r === 2 ? 2 : -2;
    p.rect(sx, sy, 4, 2, ir[2]); p.px(r === 3 ? sx : sx + 3, sy + 2, P.shallow); p.px(r === 3 ? sx : sx + 3, sy + 3, P.water);
  },
  // The floodgate: an iron sluice board in a stone frame, bolted, with a lifting rack on top.
  sluice(p, o) {
    const g = RAMP.granite, ir = RAMP.iron;
    block(p, 0, 0, 3, 16, g); block(p, 13, 0, 3, 16, g);
    p.rect(3, 2, 10, 13, ir[1]); p.dither(3, 2, 10, 13, ir[0], 7);
    for (const y of [4, 8, 12]) { p.hl(3, y, 10, ir[2]); p.px(4, y, ir[3]); p.px(11, y, ir[3]); }
    p.rect(1, -5, 14, 3, RAMP.darkwood[1]); p.hl(1, -5, 14, RAMP.darkwood[3]); p.vl(7, -4, 6, ir[2]); p.vl(8, -4, 6, ir[0]);
    p.hl(3, 15, 10, P.shallow);
  },
  // ---- W0.3: the raising bridge (R3 2.8) ----------------------------------------------------------------
  // A 1 x 3 deck between two stone hinge blocks, its long axis the way folk cross (rot 0/2 north-south, 1/3
  // east-west). o.open is the RAISED state (the lever holds it locked): the deck stands up as a banded timber
  // wall on its hinges with taut chains, and the channel shows dark and wet beneath it. Lowered (o.open 0) it
  // is a plank deck on iron rails with a strip of water either side and the slack chains coiled at the ends.
  liftbridge(p, o) {
    const W = o.W || 16, Hh = o.H || 48, w = RAMP.wood, dw = RAMP.darkwood, ir = RAMP.iron, g = RAMP.granite;
    const ns = Hh >= W, L = ns ? Hh : W;
    // (u along the crossing, v across it, 0-15) -> footprint px
    const R = (u, v, lu, lv, c) => (ns ? p.rect(v, u, lv, lu, c) : p.rect(u, v, lu, lv, c));
    const D = (u, v, lu, lv, c, lvl) => (ns ? p.dither(v, u, lv, lu, c, lvl) : p.dither(u, v, lu, lv, c, lvl));
    const hinge = (u) => { if (ns) block(p, 0, u, 16, 4, g); else block(p, u, 0, 4, 16, g); };
    if (!o.open) {
      R(0, 0, L, 16, P.deep); R(0, 1, L, 1, P.shallow); R(0, 14, L, 1, P.water);
      R(4, 2, L - 8, 12, w[2]);
      for (let u = 6; u < L - 5; u += 3) R(u, 2, 1, 12, w[0]);
      for (let u = 5; u < L - 5; u += 6) R(u, 7, 1, 1, w[3]);
      R(4, 2, L - 8, 1, ir[2]); R(4, 13, L - 8, 1, ir[0]);
      for (let u = 6; u < L - 5; u += 8) { R(u, 2, 1, 1, ir[3]); R(u, 13, 1, 1, ir[3]); }
      hinge(0); hinge(L - 4);
      for (const u of [1, L - 3]) { R(u, 3, 2, 1, ir[1]); R(u, 12, 2, 1, ir[1]); R(u + 1, 4, 1, 1, ir[2]); R(u + 1, 11, 1, 1, ir[2]); }
      return;
    }
    // raised: the open channel under it, the deck on end as a wall
    R(0, 0, L, 16, P.night); D(0, 0, L, 16, P.deep, 8); R(0, 6, L, 1, P.shallow);
    hinge(0); hinge(L - 4);
    if (ns) {
      // seen from the south: the top edge runs north-south, the south end face is the planked front
      p.rect(4, -10, 8, Hh - 2, w[1]); p.vl(4, -10, Hh - 2, w[3]); p.vl(11, -10, Hh - 2, w[0]);
      for (let y = -7; y < Hh - 14; y += 3) p.hl(5, y, 6, w[0]);
      for (let y = -4; y < Hh - 14; y += 12) { p.hl(4, y, 8, ir[2]); p.px(5, y, ir[3]); p.px(10, y, ir[3]); }
      p.rect(4, Hh - 12, 8, 12, dw[1]); p.hl(4, Hh - 12, 8, dw[3]); p.vl(7, Hh - 11, 11, dw[0]); p.vl(9, Hh - 11, 11, dw[0]);
      for (const y of [Hh - 9, Hh - 4]) p.hl(4, y, 8, ir[2]);
      p.line(1, 1, 4, -6, ir[1]); p.line(14, 1, 11, -6, ir[1]);
      p.line(1, Hh - 3, 4, Hh - 11, ir[1]); p.line(14, Hh - 3, 11, Hh - 11, ir[1]);
    } else {
      // seen from the south: a long planked face with a lit top edge, iron bands and bolts
      p.rect(2, -6, W - 4, 2, w[3]); p.rect(2, -4, W - 4, 13, w[1]);
      for (let x = 4; x < W - 3; x += 3) p.vl(x, -4, 13, w[0]);
      for (const y of [-1, 5]) { p.hl(2, y, W - 4, ir[2]); for (let x = 5; x < W - 3; x += 8) p.px(x, y, ir[3]); }
      p.hl(2, 9, W - 4, dw[0]); p.vl(2, -6, 15, w[2]); p.vl(W - 3, -6, 15, w[0]);
      p.line(1, 2, 4, -6, ir[1]); p.line(W - 2, 2, W - 5, -6, ir[1]);
    }
  },
  // W6.2a: the four chain workshops, one base drawn by key (CHAIN_ARTS below). dyer: three dye vats (blue, red,
  // yellow) on a plank stand, wrung cloth over a pole; apiary: straw skeps on a bench, a frame rack and bees;
  // chandler: a dipping frame of hanging candles over a tallow pot; soapworks: a brick hearth with a copper, soap
  // cakes drying on a board and an ash tub.
  chainshop(p, o) {
    const W = o.W, Hh = o.H, k = k_(o), w = RAMP.wood, dw = RAMP.darkwood, cu = RAMP.copper;
    if (k === 'dyer') {
      board(p, 1, Hh - 6, W - 2, 4, w);
      const vat = (x, y, c, cd) => { p.ellipse(x + 4, y + 6, 5, 4, dw[1]); p.rect(x, y, 9, 6, dw[1]); p.vl(x, y, 6, dw[2]); p.vl(x + 8, y, 6, dw[0]); p.hl(x, y + 2, 9, P.slate1);
        p.ellipse(x + 4, y, 4, 2, c); p.px(x + 3, y - 1, cd); p.px(x + 5, y, cd); };
      vat(2, Hh - 16, P.water, P.deep); vat((W >> 1) - 4, Hh - 20, P.danger, P.plum0); vat(W - 11, Hh - 16, P.gold, P.orange);
      p.hl(1, -8, W - 2, w[0]); p.vl(1, -8, 10, w[1]); p.vl(W - 2, -8, 10, w[1]);
      p.rect(4, -7, 5, 8, P.water); p.vl(4, -7, 8, P.deep); p.rect(W - 9, -7, 5, 7, P.danger); p.vl(W - 5, -7, 7, P.plum0);
      p.px(6, 2, P.water); p.px(W - 7, 1, P.danger);
      return;
    }
    if (k === 'apiary') {
      board(p, 1, Hh - 10, W - 2, 3, w); p.vl(3, Hh - 7, 5, w[0]); p.vl(W - 4, Hh - 7, 5, w[0]);
      const skep = (x, y) => { p.ellipse(x + 4, y + 4, 5, 6, RAMP.sandy[1]); for (let r = 0; r < 4; r++) p.hl(x, y + 1 + r * 2, 9, RAMP.sandy[r & 1 ? 0 : 2]); p.px(x + 4, y + 8, P.ink); p.px(x + 4, y - 2, RAMP.sandy[3]); };
      skep(3, Hh - 21); skep(W - 13, Hh - 21);
      p.rect((W >> 1) - 3, -6, 6, Hh - 10, w[1]); for (let y = -4; y < Hh - 18; y += 3) p.hl((W >> 1) - 2, y, 4, P.gold);
      for (const [x, y] of [[6, -8], [W - 8, -10], [(W >> 1) + 5, -12], [9, -14]]) { p.px(x, y, P.ink); p.px(x + 1, y, P.gold); }
      return;
    }
    if (k === 'chandler') {
      board(p, 1, Hh - 6, W - 2, 4, w);
      p.ellipse(6, Hh - 8, 5, 3, RAMP.iron[1]); p.hl(2, Hh - 10, 9, RAMP.iron[2]); p.ellipse(6, Hh - 10, 4, 1, P.bone);
      p.hl(12, -10, W - 14, w[0]); p.vl(12, -10, Hh + 2, w[1]); p.vl(W - 3, -10, Hh + 2, w[1]);
      for (let x = 14; x < W - 4; x += 3) { p.vl(x, -9, 1, P.slate2); p.rect(x, -8, 2, 9 + ((x >> 1) & 3), P.bone); p.px(x, -8, P.mist); }
      p.vl(4, -6, 4, P.bone); p.px(4, -7, P.flame); p.px(4, -8, P.gold);
      return;
    }
    // W6.2b. papermill: a pulp vat with a mould screen, a screw press, sheets drying on a line; saltworks: a brick
    // hearth under a wide iron pan heaped white, a brine pump post, salt cones; cooper: hooped barrels on a bench,
    // staves leaning; luthier: a harp and a drum on the bench, a fiddle and pipes on wall pegs.
    if (k === 'papermill') {
      board(p, 1, Hh - 6, W - 2, 4, w);
      p.ellipse(8, Hh - 12, 7, 5, dw[1]); p.rect(1, Hh - 14, 15, 6, dw[1]); p.hl(1, Hh - 14, 15, dw[2]); p.hl(1, Hh - 11, 15, P.slate1);
      p.ellipse(8, Hh - 14, 6, 2, P.tan); p.px(6, Hh - 15, P.bone); p.px(10, Hh - 14, P.sand);
      p.rect(4, Hh - 21, 8, 5, w[0]); p.rect(5, Hh - 20, 6, 3, P.mist);
      const px0 = W - 14; p.vl(px0, Hh - 24, 18, w[1]); p.vl(px0 + 10, Hh - 24, 18, w[1]); p.hl(px0, Hh - 24, 11, w[2]);
      p.vl(px0 + 5, Hh - 23, 8, RAMP.iron[2]); p.hl(px0 + 2, Hh - 23, 7, RAMP.iron[1]); p.rect(px0 + 1, Hh - 14, 9, 6, P.bone); p.hl(px0 + 1, Hh - 11, 9, P.mist);
      p.hl(1, -8, W - 2, w[0]);
      for (let x = 3; x < W - 4; x += 6) { p.rect(x, -7, 4, 6, P.bone); p.hl(x, -7, 4, P.mist); p.px(x + 1, -7, P.slate2); }
      return;
    }
    if (k === 'saltworks') {
      block(p, 1, Hh - 12, W - 12, 10, RAMP.granite); p.rect(4, Hh - 6, 5, 3, P.night); p.px(6, Hh - 5, P.flame); p.px(13, Hh - 5, P.orange); p.rect(11, Hh - 6, 5, 3, P.night); p.px(13, Hh - 4, P.flame);
      p.rect(0, Hh - 15, W - 10, 3, RAMP.iron[1]); p.hl(0, Hh - 15, W - 10, RAMP.iron[2]);
      p.ellipse(8, Hh - 16, 5, 2, P.mist); p.ellipse(15, Hh - 16, 3, 1, P.bone); p.px(7, Hh - 18, P.bone); p.px(5, Hh - 21, P.slate3); p.px(12, Hh - 24, P.mist);
      const ux = W - 7; p.vl(ux, Hh - 26, 22, w[1]); p.vl(ux + 1, Hh - 26, 22, w[0]); p.line(ux - 4, Hh - 28, ux + 5, Hh - 24, RAMP.iron[2]);
      p.rect(ux - 2, Hh - 5, 6, 3, w[0]); p.hl(ux - 2, Hh - 5, 6, P.water);
      for (const [x, y] of [[3, Hh - 3], [W - 13, Hh - 3]]) { p.hl(x, y, 5, P.bone); p.hl(x + 1, y - 1, 3, P.mist); p.px(x + 2, y - 2, P.mist); }
      return;
    }
    if (k === 'cooper') {
      board(p, 1, Hh - 6, W - 2, 4, w);
      const s = KIN.wood, i = KIN.iron;
      barrel(p, 2, Hh - 19, 10, 14);
      p.rect(14, Hh - 8, 11, 3, P.ink); for (let n = 0; n < 4; n++) { const x = 14 + n * 3, y = Hh - 19 + (n & 1); p.rect(x - 1, y - 1, 4, 13, P.ink); p.rect(x, y, 2, 11, s[n & 1 ? 2 : 3]); p.vl(x + 1, y, 11, s[1]); } p.rect(14, Hh - 11, 11, 2, i[2]); p.hl(14, Hh - 11, 11, i[3]);   // a cask half raised: staves in one hoop
      p.disc(W - 4, -2, 4, P.ink); p.ring(W - 4, -2, 3, i[2]); p.ring(W - 4, -2, 2, i[3]); p.rect(W - 5, -10, 2, 5, s[1]);
      return;
    }
    if (k === 'luthier') {
      board(p, 1, Hh - 6, W - 2, 4, w);
      const s = KIN.wood, d = KIN.walnut, b = KIN.brass, y = Hh - 7;
      p.rect(2, -8, 11, y + 9, P.ink); p.rect(5, -5, 6, y + 2, d[0]); for (const x of [6, 8, 10]) p.vl(x, -5, y + 2, P.bone);   // the harp
      p.rect(2, -8, 3, y + 9, s[2]); p.vl(2, -8, y + 9, s[3]); for (let n = 0; n < 9; n++) p.rect(4 + n, -8 + (n > 5 ? n - 5 : 0), 1, 3, s[n & 1 ? 2 : 3]); p.rect(2, y - 1, 11, 2, s[2]); p.vl(12, -4, y + 3, s[1]);
      p.rect(15, y - 6, 9, 7, P.ink); p.rect(16, y - 5, 7, 6, KIN.cloth[2]); p.rect(16, y - 6, 7, 2, KIN.linen[3]); p.hl(16, y - 3, 7, b[2]); p.hl(16, y, 7, b[1]);                                             // the drum
      p.disc(W - 5, 3, 4, P.ink); p.disc(W - 5, -2, 3, P.ink); p.disc(W - 5, 3, 3, s[2]); p.disc(W - 5, -2, 2, s[2]); p.px(W - 7, 2, s[3]); p.rect(W - 6, -10, 2, 13, d[1]); p.vl(W - 6, -10, 13, P.bone);       // the fiddle on its peg
      return;
    }
    // soapworks: a brick hearth under a copper, soap cakes on a board, an ash tub
    block(p, 2, Hh - 16, 12, 14, RAMP.granite); p.rect(5, Hh - 7, 6, 4, P.night); p.px(7, Hh - 5, P.flame); p.px(8, Hh - 6, P.orange);
    p.ellipse(8, Hh - 17, 6, 3, cu[1]); p.hl(3, Hh - 18, 11, cu[2]); p.ellipse(8, Hh - 18, 5, 1, P.tan); p.px(6, Hh - 22, P.mist); p.px(9, Hh - 25, P.slate3);
    board(p, 16, Hh - 12, W - 18, 3, w); for (let x = 17; x < W - 3; x += 4) { p.rect(x, Hh - 15, 3, 3, P.bone); p.px(x, Hh - 15, P.mist); }
    p.ellipse(W - 6, Hh - 4, 4, 3, dw[1]); p.ellipse(W - 6, Hh - 6, 3, 1, P.slate2);
  },
};
// ---- Stage T (docs/TAVERN.md 4.2 art row; step T.5): the tap keg, the cup rack, the dance floor, the tavern sign,
// the vessels (wooden, unfired and fired mugs, the goblet) and the perform poses (play, recite, dance: 2 frames
// each, o.v = frame). Palette colours only (palette.js is unchanged).
const DWt = RAMP.darkwood, Wt = RAMP.wood, IRt = RAMP.iron;
/** A mug at (x, y) (its top-left), 4 x 5 px: body c (ramp [dark, mid, light]), a handle on the right. */
function mug(p, x, y, c, rim = null) {
  p.rect(x, y, 4, 5, c[1]); p.vl(x, y, 5, c[2]); p.vl(x + 3, y, 5, c[0]); p.hl(x, y, 4, rim || c[2]);
  p.px(x + 4, y + 1, c[0]); p.px(x + 5, y + 2, c[0]); p.px(x + 4, y + 3, c[0]);
}
function goblet(p, x, y, r) { // 5 px wide cup on a stem
  p.rect(x, y, 5, 3, r[2]); p.hl(x, y, 5, r[3]); p.px(x + 4, y + 1, r[1]); p.px(x + 1, y + 3, r[1]); p.px(x + 2, y + 3, r[2]); p.px(x + 3, y + 3, r[1]);
  p.vl(x + 2, y + 4, 2, r[1]); p.hl(x + 1, y + 6, 3, r[2]);
}
const MUG_RAMP = Object.freeze({ woodmug: Object.freeze([RAMP.wood[0], RAMP.wood[1], RAMP.wood[2]]), mugblank: Object.freeze([PAL.slate1, PAL.slate2, PAL.mist]),
  firedmug: Object.freeze([PAL.umber1, PAL.ember1, PAL.orange]) });
export const TAVERN_PARTS = {
  // A tap keg: a barrel on its side on a cross trestle, iron hoops, a brass tap over a drip tray.
  tapkeg(p, o) {
    const w = KIN.wood, i = KIN.iron;
    p.shadow(8, 14, 7.5, 1.4);
    for (const x of [1, 12]) { p.rect(x, 8, 3, 7, KIN.walnut[2]); p.vl(x, 8, 7, KIN.walnut[3]); }
    p.disc(8, 4, 8, P.ink); p.disc(8, 4, 7, i[2]); p.disc(8, 4, 6, w[0]); p.disc(8, 4, 5, w[1]); p.rect(5, 0, 6, 8, w[2]); p.rect(3, 2, 10, 4, w[2]); p.vl(5, -1, 9, w[1]); p.vl(10, -1, 9, w[1]); p.hl(6, -1, 4, w[3]);
    p.rect(5, 4, 6, 3, P.ink); p.rect(7, 4, 2, 7, P.ink); p.hl(6, 5, 4, KIN.steel[3]); p.rect(7, 6, 2, 4, KIN.steel[2]);
    p.rect(3, 12, 10, 2, w[2]); p.hl(3, 12, 10, w[3]);
  },
  // A cup rack: a plank shelf on two posts, mugs hung on pegs above, a wash tub below.
  cuprack(p, o) { // a case of two boards with clay cups and pale mugs on them
    const w = KIN.wood;
    p.shadow(8, 14, 7.5, 1.4);
    p.rect(1, -9, 14, 23, w[0]); p.dither(1, -9, 14, 23, P.ink, 9);
    const cup = (x, y, c) => { p.rect(x, y, 4, 4, c[2]); p.hl(x, y, 4, c[3]); p.vl(x + 3, y + 1, 3, c[1]); };
    for (const [y, a, b] of [[-5, KIN.clay, KIN.linen], [3, KIN.linen, KIN.blue]]) { cup(3, y, a); cup(9, y, b); }
    p.dither(2, -9, 12, 16, P.ink, 4);
    p.rect(3, 10, 10, 3, w[2]); p.hl(3, 10, 10, w[3]); p.rect(7, 11, 2, 1, P.gold);
    p.rect(0, -10, 2, 24, w[1]); p.vl(0, -10, 24, w[2]); p.rect(14, -10, 2, 24, w[1]); p.vl(15, -10, 24, w[0]);
    for (const y of [-10, -1, 7, 13]) { p.rect(0, y, 16, 2, w[2]); p.hl(0, y, 16, w[3]); }
  },
  // The dance floor: polished boards in a ring, a painted circle and a border of light planks (flat, TOP 0).
  dancefloor(p, o) {
    const W = o.W, Hh = o.H;
    p.rect(0, 0, W, Hh, Wt[1]);
    for (let y = 0; y < Hh; y += 4) for (let x = (y & 4) ? 0 : 4; x < W; x += 8) { p.rect(x, y, 4, 4, Wt[2]); p.px(x, y, Wt[3]); }
    p.hl(0, 0, W, Wt[3]); p.hl(0, Hh - 1, W, DWt[0]); p.vl(0, 0, Hh, Wt[3]); p.vl(W - 1, 0, Hh, DWt[0]);
    const cx = W >> 1, cy = Hh >> 1, r = Math.min(W, Hh) / 2 - 4;
    p.ring(cx, cy, r, PAL.gold); p.ring(cx, cy, Math.max(2, r - 5), PAL.danger);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; p.px(Math.round(cx + Math.cos(a) * (r - 2.5)), Math.round(cy + Math.sin(a) * (r - 2.5)), PAL.bone); }
  },
  // The tavern sign: a post with an arm and a hanging board that shows a foaming mug.
  tavsign(p, o) {
    const Hh = o.H;
    p.vl(3, -14, Hh + 12, DWt[1]); p.vl(4, -14, Hh + 12, DWt[0]); p.rect(2, Hh - 3, 4, 2, DWt[0]);
    p.hl(3, -14, 11, DWt[1]); p.px(6, -13, DWt[0]); p.px(7, -12, DWt[0]);
    p.vl(6, -13, 2, IRt[2]); p.vl(13, -13, 2, IRt[2]);
    p.rect(5, -11, 10, 9, Wt[1]); p.hl(5, -11, 10, Wt[3]); p.hl(5, -3, 10, DWt[0]); p.vl(5, -11, 9, Wt[2]); p.vl(14, -11, 9, DWt[0]);
    mug(p, 8, -8, [PAL.umber2, PAL.gold, PAL.sand]); p.hl(8, -9, 4, PAL.bone); p.px(9, -10, PAL.bone);
  },
  // Vessels as item stacks (o.key item.<kind>; o.n the stack bucket 0-3: more vessels as the stack grows).
  vessels(p, o) {
    const k = (o.key || '').replace(/^item\./, ''), n = 1 + ((o.n | 0) & 3);
    if (POWER_ITEMS.includes(k) || GEAR_ITEMS.includes(k)) { POWER_PARTS.powerware(p, o); return; } // C8.6 Works, C9.5 Gearwork items ride this base (TAVERN_ITEMS below)
    const spots = [[6, 8], [2, 10], [10, 10], [6, 3]];
    if (k === 'goblet') { const r = RAMP.gold || [PAL.umber2, PAL.orange, PAL.gold, PAL.bone]; for (let j = 0; j < n; j++) goblet(p, spots[j][0], spots[j][1] - 2, r); return; }
    const c = MUG_RAMP[k] || MUG_RAMP.woodmug;
    for (let j = 0; j < n; j++) mug(p, spots[j][0], spots[j][1], c, k === 'firedmug' ? PAL.tan : null);
  },
  // Perform poses over a performer standing in a 16 x 16 cell (body centre near x 8): o.v the frame 0 / 1.
  perform(p, o) {
    const k = (o.key || '').replace(/^pose\./, ''), f = (o.v | 0) & 1;
    const note = (x, y) => { p.vl(x + 1, y - 3, 3, PAL.ink); p.rect(x, y, 2, 1, PAL.ink); p.px(x + 2, y - 3, PAL.ink); };
    if (k === 'play') { // a fiddle under the chin, the bow drawn across (frame 1: the bow pushed the other way), a note rising
      p.rect(9, 6, 4, 3, Wt[2]); p.px(12, 7, DWt[0]); p.vl(10, 4, 2, DWt[0]); p.px(10, 7, PAL.ink);
      if (f) p.line(7, 4, 14, 10, PAL.bone); else p.line(6, 9, 14, 5, PAL.bone);
      note(f ? 2 : 13, f ? 3 : 1);
      return;
    }
    if (k === 'recite') { // an open book held out, one hand raised (frame 1: the hand higher), speech marks
      p.rect(9, 8, 5, 3, PAL.bone); p.vl(11, 8, 3, PAL.slate2); p.hl(9, 11, 5, DWt[0]);
      p.vl(4, f ? 1 : 3, 4, PAL.peach); p.px(4, f ? 0 : 2, PAL.peach);
      p.px(13, 2, PAL.ink); p.px(13, 3, PAL.ink); p.px(15, 2, PAL.ink); p.px(15, 3, PAL.ink);
      return;
    }
    // dance: swirling arcs at the feet that turn (frame 1 mirrored), a skirt flare and notes
    const sx = f ? -1 : 1;
    for (let j = 0; j < 4; j++) p.px(8 + sx * (3 + j), 14 - (j >> 1), PAL.gold);
    for (let j = 0; j < 3; j++) p.px(8 - sx * (3 + j), 12 + (j >> 1), PAL.bone);
    note(f ? 12 : 1, 4);
  },
};
Object.assign(PARTS2, TAVERN_PARTS);
Object.assign(TOP2, { tapkeg: 8, cuprack: 12, dancefloor: 0, tavsign: 16, vessels: 0, perform: 0 });
// C5.4 (EMBERCROWN-CITY.md 6.3): the city style parts, 10 peoples x 6 parts (citystyle.js draws them by key)
Object.assign(PARTS2, CITYSTYLE_PARTS);
Object.assign(TOP2, CITYSTYLE_TOP);
export { CITYSTYLE_ARTS };
// C8.6 (EMBERCROWN-CITY.md 8.2, 8.4): the Works era's structures (power.js `powerwork`, `powerhall`; registered through
// CHAIN_ARTS) and items (through TAVERN_ITEMS on the `vessels` base, which hands them to power.js). TURN_KEYS bake 2 frames.
Object.assign(PARTS2, { powerwork: POWER_PARTS.powerwork, powerhall: POWER_PARTS.powerhall });
Object.assign(TOP2, { powerwork: POWER_TOP.powerwork, powerhall: POWER_TOP.powerhall });
Object.assign(HOUSE, { roof, frontWall });
export { POWER_ARTS, POWER_ITEMS, TURN_KEYS, turnFrame };
/** Stage T structure keys, [id, base, tint, w, h] as keys.js registers them (struct.<id>). */
export const TAVERN_ARTS = Object.freeze([['tapkeg', 'tapkeg', 'wood', 1, 1], ['cuprack', 'cuprack', 'wood', 1, 1], ['dancefloor', 'dancefloor', 'wood', 3, 3],
  ['tavsign', 'tavsign', 'wood', 1, 1]]);
/** Stage T item keys (item.<kind>) and the perform poses (pose.<id>, 2 frames each). */
export const TAVERN_ITEMS = Object.freeze(['woodmug', 'mugblank', 'firedmug', 'goblet', ...POWER_ITEMS, ...GEAR_ITEMS]); // + C8.6 Works items, C9.5 Gearwork items
export const PERFORM_POSES = Object.freeze({ play: 2, recite: 2, dance: 2 });
/** The pose a performance of form `form` draws over its performer (perform.js result form). */
export const poseOf = (form) => (form === 'song' ? 'play' : form === 'dance' ? 'dance' : 'recite');

/** W6.2a and W6.2b: the chain workshops' art keys, [id, base, tint, w, h] as keys.js registers them (struct.<id>). */
export const CHAIN_ARTS = Object.freeze([['dyer', 'chainshop', 'wood', 2, 2], ['apiary', 'chainshop', 'wood', 2, 2], ['chandler', 'chainshop', 'wood', 2, 1],
  ['soapworks', 'chainshop', 'stone', 2, 2],
  // W6.2b
  ['papermill', 'chainshop', 'wood', 2, 2], ['saltworks', 'chainshop', 'stone', 2, 2], ['cooper', 'chainshop', 'wood', 2, 1], ['luthier', 'chainshop', 'wood', 2, 1],
  // C4.5: the Crown era's works (crownRows below; the mortared wall on the wall base)
  ...crownRows(),
  // C8.6: the Works era (power.js POWER_ARTS)
  ...POWER_ARTS,
  // C9.5: the Gearwork era (power.js GEAR_ARTS, on the same powerwork / powerhall bases)
  ...GEAR_ARTS]);

/** Live flames on Stage 2 kits: [x, y, r] in world units from the footprint's top-left (kit.FLAME_AT form). */
export const FLAME_AT2 = {
  'struct.hearthfire': (o) => [o.W / 2, 18, 6],
  'struct.beacon': (o) => [o.W / 2, -8, 7],
  'struct.lantern': () => [24, -14, 3],
  'struct.worldforge': (o) => [o.W / 2, 18, 12],   // W7.3: the furnace mouth
  'struct.lenslantern': () => [16, -16, 2],   // C8.6: the flame behind the lens
};

// ---- W7.3 (EMBERCROWN-WORLD.md 7.2 item 11): the Hold-tier monuments, banner sway and chimney anchors ----------------
// The five structures that were staked-plot placeholders get their own art: one base `monument`, drawn by key.
// MONUMENT_ARTS lists [def id, base, tint, w, h] for keys.js to register as struct.<id> (no placeholder flag). Until that
// lands, kit.js `placeholder` draws the same art for these keys (below), so no def ever shows a sign.
export const MONUMENT_ARTS = Object.freeze([['keep', 'monument', 'stone', 5, 5], ['bastion', 'monument', 'stone', 5, 5], ['cathedral', 'monument', 'stone', 5, 5],
  ['worldforge', 'monument', 'stone', 4, 4], ['greatanvil', 'monument', 'stone', 2, 2],
  // the halls of the city kinds and what a pact brings (they drew a bare tan box)
  ['greatstair', 'monument', 'stone', 3, 3], ['deephallnave', 'monument', 'stone', 5, 5], ['markethall', 'monument', 'wood', 5, 4], ['countinghouse', 'monument', 'stone', 3, 3],
  ['hightemple', 'monument', 'stone', 5, 5], ['pilgrimsrest', 'monument', 'wood', 4, 3], ['greatforge', 'monument', 'stone', 4, 4], ['granaryvault', 'monument', 'stone', 4, 4],
  ['greatscriptorium', 'monument', 'stone', 4, 3], ['moothall', 'monument', 'wood', 5, 4], ['hospice', 'monument', 'stone', 4, 4], ['refugegate', 'monument', 'stone', 3, 2],
  ['envoyseat', 'monument', 'wood', 1, 1], ['charterstone', 'monument', 'stone', 1, 1]]);
const GR = RAMP.granite, DW = RAMP.darkwood, ST = RAMP.steel;
/** Stone courses on a face: bed joints every 4 rows, staggered head joints. */
function courses(p, x, y, w, h, r) {
  for (let yy = y + 4; yy < y + h; yy += 4) p.hl(x, yy, w, r[0]);
  for (let i = 0, yy = y; yy < y + h; yy += 4, i++) for (let xx = x + 2 + (i & 1) * 4; xx < x + w - 1; xx += 8) p.vl(xx, yy, Math.min(4, y + h - yy), r[0]);
}
/** An anvil standing on base line y: foot, waist, face and horn (s: the face width). */
function anvil(p, x, y, s) {
  p.rect(x + 2, y - 3, s - 6, 3, ST[0]); p.hl(x + 2, y - 3, s - 6, ST[1]);
  p.rect(x + (s >> 1) - 4, y - 8, 6, 5, ST[1]); p.vl(x + (s >> 1) + 1, y - 8, 5, ST[0]);
  p.rect(x, y - 12, s - 4, 4, ST[2]); p.hl(x, y - 12, s - 4, ST[3]); p.hl(x, y - 9, s - 4, ST[0]);
  p.hl(x + s - 4, y - 11, 3, ST[2]); p.px(x + s - 1, y - 10, ST[1]); p.px(x + 2, y - 11, ST[3]);
}
/** A roofed hall over the whole footprint: roof, front wall of height wh, its shadow. */
function hall(p, W, Hh, wh, fam, door = true, r = fam === 'wood' ? RAMP.wood : GR) {
  p.shadow(W >> 1, Hh - 1, (W >> 1) - 2, 2, 8);
  roof(p, 1, -12, W - 2, Hh - wh + 12, fam); frontWall(p, 1, Hh - wh, W - 2, wh, r, fam, door);
}
/** A chimney of `h` px at x on the roof line y, smoking. */
function stack(p, x, y, h) { block(p, x, y - h, 6, h, GR); p.rect(x + 1, y - h, 4, 2, P.ink); smoke(p, x + 2, y - h - 2); }
/** A pennant on a short pole. */
function pennant(p, x, y, h, c) { p.vl(x, y, h, DW[1]); p.rect(x + 1, y + 1, 6, 5, c); p.px(x + 1, y + 6, c); p.px(x + 6, y + 6, c); p.px(x, y - 1, P.gold); }
const MONUMENTS = {
  greatstair(p, W, Hh) { // a carved kerb with two posts, and a broad stair going down into the dark
    const n = 7, sh = (Hh - 10) / n;
    p.shadow(W >> 1, Hh - 1, (W >> 1) - 2, 2, 8); block(p, 0, -4, W, Hh + 2, GR); courses(p, 1, -3, W - 2, Hh, GR); p.rect(6, 2, W - 12, Hh - 8, P.ink);
    for (let i = 0; i < n; i++) { const y = Math.round(Hh - 6 - (i + 1) * sh), c = i < 2 ? GR[2] : i < 4 ? GR[1] : i < 6 ? GR[0] : P.night, x = 6 + i; p.rect(x, y, W - x * 2, Math.ceil(sh), c); p.hl(x, y, W - x * 2, i < 2 ? GR[3] : i < 4 ? GR[2] : i < 6 ? P.slate1 : P.slate0); }
    for (const x of [1, W - 6]) { block(p, x, -12, 5, 12, GR); p.px(x + 2, -13, P.flame); p.px(x + 2, -14, P.gold); block(p, x, Hh - 14, 5, 10, GR); }
  },
  deephallnave(p, W, Hh) { // the open floor of a pillared hall: a border, an aisle, two rows of pillars and a fire bowl
    block(p, 0, 0, W, Hh, RAMP.cold); courses(p, 2, 2, W - 4, Hh - 4, RAMP.cold); p.ring(W >> 1, Hh >> 1, 14, P.gold); p.rect((W >> 1) - 7, 3, 14, Hh - 6, P.plum1); p.vl((W >> 1) - 7, 3, Hh - 6, P.gold); p.vl((W >> 1) + 6, 3, Hh - 6, P.gold);
    p.ellipse(W >> 1, Hh >> 1, 6, 4, P.slate1); p.ellipse(W >> 1, (Hh >> 1) - 1, 4, 2, P.ember1); p.hl((W >> 1) - 2, (Hh >> 1) - 3, 4, P.orange); p.px(W >> 1, (Hh >> 1) - 5, P.flame);
    for (let y = 14; y < Hh; y += 20) for (const x of [10, W - 18]) { p.dither(x - 1, y + 3, 10, 2, P.ink, 8); block(p, x, y - 24, 8, 28, GR); p.rect(x - 1, y - 26, 10, 3, GR[2]); p.hl(x - 1, y - 26, 10, GR[3]); p.rect(x - 1, y + 2, 10, 2, GR[1]); }
  },
  markethall(p, W, Hh) { // an open hall on posts: a great roof, and three striped stalls with goods in front
    p.shadow(W >> 1, Hh - 1, (W >> 1) - 2, 2, 8); p.rect(2, Hh - 26, W - 4, 24, P.umber0); roof(p, 1, -12, W - 2, Hh - 14, 'wood'); p.rect(W / 2 - 6, -18, 12, 8, DW[1]); roof(p, W / 2 - 7, -22, 14, 6, 'wood');
    for (let k = 0; k * 25 + 26 <= W; k++) { const x = 4 + k * 25, c = [P.danger, P.gold, P.leaf][k]; for (let i = 0; i < 22; i += 4) { p.rect(x + i, Hh - 22, 4, 7, (i >> 2) & 1 ? P.bone : c); p.rect(x + i + 1, Hh - 15, 2, 2, (i >> 2) & 1 ? P.bone : c); } board(p, x, Hh - 7, 22, 6, DW); for (let i = 1; i < 20; i += 4) p.rect(x + i, Hh - 9, 3, 2, [P.danger, P.gold, P.moss3, P.tan, P.shallow][(i + k) % 5]); }
    for (let x = 1; x < W; x = x < W - 26 ? x + 25 : x < W - 4 ? W - 4 : W) { p.rect(x, Hh - 24, 3, 24, DW[2]); p.vl(x, Hh - 24, 24, DW[3]); }
  },
  countinghouse(p, W, Hh) { // a small strong house: barred windows, an iron door and a pair of gold scales
    hall(p, W, Hh, 20, 'stone', false); const cx = W >> 1, y = Hh - 20;
    p.rect(cx - 4, Hh - 12, 8, 12, P.ink); p.rect(cx - 3, Hh - 11, 6, 11, P.slate1); for (let yy = Hh - 9; yy < Hh; yy += 4) p.hl(cx - 3, yy, 6, P.slate3); p.px(cx + 1, Hh - 6, P.gold);
    for (const x of [6, W - 14]) { p.rect(x, Hh - 13, 8, 7, P.night); for (let i = 1; i < 8; i += 2) p.vl(x + i, Hh - 13, 7, P.slate3); }
    p.vl(cx, y - 4, 9, P.gold); p.hl(cx - 6, y - 3, 13, P.gold); for (const x of [cx - 6, cx + 6]) { p.vl(x, y - 3, 4, P.tan); p.hl(x - 2, y + 1, 5, P.gold); }
  },
  hightemple(p, W, Hh) { // a tall nave with a gabled front, a rose of light over the doors, and two bell towers
    const cx = W >> 1; hall(p, W, Hh, 30, 'stone', false); courses(p, 2, Hh - 28, W - 4, 27, GR);
    for (const x of [2, W - 18]) { block(p, x, -26, 16, Hh + 25, GR); courses(p, x + 1, -24, 14, Hh + 22, GR); p.rect(x + 5, -20, 6, 8, P.night); p.rect(x + 7, -18, 2, 4, P.gold); for (let i = 0; i < 9; i++) p.hl(x + 8 - i, -36 + i, i * 2 || 1, i & 1 ? RAMP.slate[1] : RAMP.slate[2]); p.px(x + 8, -37, P.gold); for (let y = 6; y < Hh - 12; y += 16) { p.rect(x + 6, y, 4, 8, P.night); p.rect(x + 7, y + 1, 2, 6, P.shallow); } }
    for (let i = 0; i < 16; i++) p.hl(cx - i, Hh - 46 + i, i * 2 + 1, i < 2 ? P.gold : GR[2]); p.rect(cx - 15, Hh - 30, 31, 28, GR[2]); courses(p, cx - 14, Hh - 30, 29, 28, GR);
    p.disc(cx, Hh - 28, 6, P.ink); p.disc(cx, Hh - 28, 5, P.gold); p.ring(cx, Hh - 28, 3, P.ember1); p.px(cx, Hh - 28, P.flame);
    p.rect(cx - 7, Hh - 17, 14, 16, P.ink); p.rect(cx - 6, Hh - 16, 12, 15, DW[2]); p.vl(cx, Hh - 16, 15, DW[0]); p.px(cx - 2, Hh - 8, P.gold); p.px(cx + 2, Hh - 8, P.gold); p.rect(cx - 12, Hh - 3, 24, 3, GR[3]); p.hl(cx - 12, Hh - 1, 24, GR[0]);
  },
  pilgrimsrest(p, W, Hh) { // a long inn: a chimney, a lantern by the door and a board with a bed on it
    stack(p, W - 14, -10, 8); hall(p, W, Hh, 16, 'wood'); p.rect(6, Hh - 24, 14, 8, DW[1]); p.rect(7, Hh - 23, 12, 6, P.tan); p.rect(8, Hh - 20, 10, 2, P.water); p.rect(8, Hh - 21, 3, 2, P.bone); p.px(18, Hh - 18, DW[0]); p.px(8, Hh - 18, DW[0]);
    p.vl((W >> 1) + 7, Hh - 12, 5, DW[0]); p.rect((W >> 1) + 6, Hh - 11, 3, 4, P.gold); p.px((W >> 1) + 7, Hh - 10, P.flame);
  },
  greatforge(p, W, Hh) { // one roof over three open hearths, each with its stack, and an anvil before them
    for (const x of [6, 28, 50]) stack(p, x, -8, 12); hall(p, W, Hh, 30, 'stone', false); p.rect(4, Hh - 24, W - 8, 22, P.ink);
    for (const x of [7, 25, 43]) { block(p, x, Hh - 25, 14, 14, RAMP.red); p.rect(x + 3, Hh - 20, 8, 8, P.ink); p.rect(x + 4, Hh - 17, 6, 5, P.ember1); p.hl(x + 4, Hh - 14, 6, P.orange); p.px(x + 6, Hh - 16, P.gold); p.px(x + 7, Hh - 17, P.flame); }
    p.rect(12, Hh - 5, 10, 4, DW[1]); anvil(p, 9, Hh - 4, 17); p.rect(42, Hh - 9, 14, 7, GR[1]); p.hl(42, Hh - 9, 14, GR[3]); p.rect(44, Hh - 7, 10, 4, P.water); p.hl(44, Hh - 7, 10, P.shallow);
  },
  granaryvault(p, W, Hh) { // a stone vault on a raised foot: three round-topped bin doors and a gold sheaf
    hall(p, W, Hh, 26, 'stone', false); for (const x of [5, 24, 43]) { p.ellipse(x + 8, Hh - 14, 8, 7, GR[3]); p.ellipse(x + 8, Hh - 13, 7, 6, DW[1]); p.rect(x + 1, Hh - 13, 14, 10, DW[1]); for (let i = 3; i < 14; i += 4) p.vl(x + i, Hh - 17, 14, DW[0]); p.hl(x + 1, Hh - 8, 14, P.slate2); }
    p.rect(1, Hh - 3, W - 2, 3, GR[0]); p.hl(1, Hh - 3, W - 2, GR[3]); const cx = W >> 1; for (let i = -3; i <= 3; i += 2) { p.line(cx, Hh - 23, cx + i, Hh - 32, P.gold); p.px(cx + i, Hh - 33, P.flame); } p.hl(cx - 2, Hh - 26, 5, P.ember1);
  },
  greatscriptorium(p, W, Hh) { // a tall front of lit windows with the scribes behind them, and an open book over the door
    hall(p, W, Hh, 24, 'stone', false); const cx = W >> 1; for (const x of W < 64 ? [4, W - 12] : [4, 15, W - 23, W - 12]) { p.rect(x, Hh - 20, 8, 13, P.night); p.rect(x + 1, Hh - 19, 6, 11, P.gold); p.vl(x + 4, Hh - 19, 11, DW[1]); p.hl(x + 1, Hh - 14, 6, DW[1]); p.rect(x + 1, Hh - 10, 3, 2, P.bone); }
    p.rect(cx - 5, Hh - 13, 10, 13, P.ink); p.rect(cx - 4, Hh - 12, 8, 12, DW[2]); p.vl(cx, Hh - 12, 12, DW[0]); p.px(cx + 2, Hh - 6, P.gold);
    p.rect(cx - 7, Hh - 23, 14, 8, P.umber0); p.rect(cx - 6, Hh - 22, 6, 6, P.bone); p.rect(cx + 1, Hh - 22, 5, 6, P.bone); for (let y = Hh - 21; y < Hh - 16; y += 2) { p.hl(cx - 5, y, 4, P.slate2); p.hl(cx + 2, y, 3, P.slate2); }
  },
  moothall(p, W, Hh) { // a broad timber hall: crossed gable beams, a wide double door and the hold's banners
    hall(p, W, Hh, 24, 'wood', false); const cx = W >> 1; for (const s of [-1, 1]) { p.line(cx - s * 3, -20, cx + s * 10, -6, DW[3]); p.line(cx - s * 3, -19, cx + s * 10, -5, DW[1]); }
    p.rect(cx - 10, Hh - 18, 20, 18, P.ink); p.rect(cx - 9, Hh - 17, 18, 17, DW[2]); for (let x = cx - 7; x < cx + 9; x += 4) p.vl(x, Hh - 17, 17, DW[1]); p.vl(cx, Hh - 17, 17, P.ink); p.hl(cx - 9, Hh - 13, 18, P.slate2); p.hl(cx - 9, Hh - 5, 18, P.slate2); p.px(cx - 2, Hh - 9, P.gold); p.px(cx + 2, Hh - 9, P.gold);
    for (const x of [8, W - 16]) { p.hl(x - 1, Hh - 22, 10, DW[0]); p.rect(x, Hh - 21, 8, 15, P.ember1); p.vl(x, Hh - 21, 15, P.orange); p.px(x + 3, Hh - 15, P.gold); p.rect(x + 2, Hh - 14, 4, 2, P.gold); }
    for (const x of [22, W - 26]) { p.rect(x, Hh - 18, 5, 6, P.night); p.rect(x + 1, Hh - 17, 3, 4, P.gold); }
  },
  hospice(p, W, Hh) { // pale walls and many windows, a green leaf over the door and a bed of herbs in front
    stack(p, W - 14, -10, 7); hall(p, W, Hh, 24, 'stone', false, RAMP.warmgrey); const cx = W >> 1; for (const x of [5, 16, 42, 53]) { p.rect(x, Hh - 18, 6, 8, P.night); p.rect(x + 1, Hh - 17, 4, 6, P.gold); p.hl(x - 1, Hh - 10, 8, P.umber2); }
    p.rect(cx - 5, Hh - 14, 10, 14, P.ink); p.rect(cx - 4, Hh - 13, 8, 13, P.leaf); p.vl(cx, Hh - 13, 13, P.moss0); p.px(cx + 2, Hh - 6, P.gold);
    p.ellipse(cx, Hh - 20, 6, 5, P.bone); p.ellipse(cx, Hh - 20, 3, 4, P.moss2); p.vl(cx, Hh - 23, 7, P.moss1);
    for (const x of [3, W - 25]) { p.rect(x, Hh - 4, 22, 4, P.umber1); for (let i = 1; i < 22; i += 3) { p.px(x + i, Hh - 5, P.moss3); p.px(x + i + 1, Hh - 4, i & 1 ? P.rose : P.moss2); } }
  },
  refugegate(p, W, Hh) { // an open arch with a lantern in it, and a low hall beside it with a loaf on its board
    p.shadow(W >> 1, Hh - 1, (W >> 1) - 2, 2, 8); const gw = Math.min(26, W >> 1); roof(p, gw, -8, W - gw - 1, Hh - 4, 'wood'); frontWall(p, gw, Hh - 13, W - gw - 1, 13, RAMP.wood, 'wood', false);
    p.rect(gw + 5, Hh - 11, 9, 6, DW[0]); p.ellipse(gw + 9.5, Hh - 8, 3.5, 2, P.tan); p.hl(gw + 8, Hh - 9, 3, P.sand);
    block(p, 0, -16, gw, Hh + 15, GR); courses(p, 1, -14, gw - 2, Hh + 12, GR); for (let x = 0; x < gw; x += 6) p.rect(x, -19, 4, 3, GR[2]); p.rect(5, 0, gw - 10, Hh - 1, P.ink); p.ellipse(gw / 2, 1, (gw - 10) / 2, 5, P.ink); p.vl(gw >> 1, -4, 5, P.slate2); p.rect((gw >> 1) - 1, 1, 3, 4, P.gold); p.px(gw >> 1, 2, P.flame); pennant(p, 2, -28, 12, P.water);
  },
  envoyseat(p) { // a high carved chair with a red seat, a guest banner behind it
    p.shadow(8, 14, 6, 1.4, 8); p.vl(13, -14, 27, DW[1]); p.rect(7, -13, 7, 9, P.water); p.hl(7, -13, 7, P.shallow); p.px(10, -9, P.gold); board(p, 3, -7, 9, 14, RAMP.wood); p.rect(5, -5, 5, 8, P.ember1); p.rect(2, 5, 11, 4, RAMP.wood[1]); p.hl(3, 5, 9, P.danger); p.rect(2, 8, 2, 6, DW[1]); p.rect(11, 8, 2, 6, DW[1]); p.px(3, -8, P.gold); p.px(11, -8, P.gold);
  },
  charterstone(p) { // a pale upright slab cut with lines, a seal of gold at its foot
    p.shadow(8, 14, 6, 1.4, 8); block(p, 2, 9, 12, 5, GR); block(p, 3, -14, 10, 24, RAMP.pale); p.hl(4, -15, 8, P.mist); for (let y = -11; y < 4; y += 2) p.hl(5, y, 6 - ((y >> 1) & 1), P.slate2); p.rect(7, 5, 3, 3, P.gold); p.px(8, 6, P.ember1);
  },
  keep(p, W, Hh) { // a square tower-house: a flagged roof walk behind merlons, four corner turrets, a gate and slits
    const x0 = 8, x1 = W - 8, top = -32, fy = Hh - 40, fh = Hh - 2 - fy, cx = W >> 1;
    p.shadow(cx, Hh - 2, cx - 4, 4, 8);
    p.rect(x0, top, x1 - x0, fy - top, GR[2]);
    for (let i = 0, y = top; y < fy; y += 6, i++) { p.hl(x0, y + 5, x1 - x0, GR[1]); for (let x = x0 + 3 + (i & 1) * 5; x < x1; x += 10) p.vl(x, y, 5, GR[1]); }
    p.dither(x1 - 14, top, 14, fy - top, GR[0], 4);
    p.rect(cx - 6, top + 16, 12, 8, P.night); p.hl(cx - 6, top + 16, 12, P.ink); board(p, cx - 6, top + 23, 12, 2, DW);
    for (let x = x0; x < x1 - 2; x += 6) { block(p, x, top - 4, 4, 5, GR); block(p, x, fy - 5, 4, 5, GR); }
    for (let y = top + 2; y < fy - 6; y += 6) { block(p, x0 - 1, y, 3, 4, GR); block(p, x1 - 2, y, 3, 4, GR); }
    for (const [tx, ty] of [[x0 - 4, top - 6], [x1 - 10, top - 6], [x0 - 4, fy - 12], [x1 - 10, fy - 12]]) {
      block(p, tx, ty, 14, 14, GR); p.rect(tx + 3, ty + 3, 8, 8, GR[2]); p.hl(tx + 3, ty + 3, 8, GR[3]); p.px(tx + 6, ty + 6, GR[0]);
    }
    p.vl(cx + 12, top - 9, 26, DW[1]); p.px(cx + 12, top - 10, P.gold);   // the flagpole and the hold's pennant
    for (let y = 0; y < 7; y++) p.hl(cx + 13, top - 8 + y, 9 - Math.abs(3 - y), y === 3 ? P.orange : P.ember1);
    p.rect(x0, fy, x1 - x0, fh, GR[1]); courses(p, x0, fy, x1 - x0, fh, GR);
    p.hl(x0, fy, x1 - x0, GR[3]); p.vl(x0, fy, fh, GR[2]); p.vl(x1 - 1, fy, fh, GR[0]); p.dither(x1 - 10, fy, 10, fh, GR[0], 4);
    p.rect(x0 - 2, Hh - 6, x1 - x0 + 4, 4, GR[0]); p.hl(x0 - 2, Hh - 6, x1 - x0 + 4, GR[2]);
    const gx = cx - 7;
    p.rect(gx, Hh - 22, 14, 16, P.ink); p.hl(gx + 2, Hh - 23, 10, P.ink); p.hl(gx + 4, Hh - 24, 6, P.ink);
    p.rect(gx + 1, Hh - 20, 12, 14, DW[1]); for (let x = gx + 3; x < gx + 13; x += 3) p.vl(x, Hh - 20, 14, DW[0]);
    p.hl(gx + 1, Hh - 16, 12, RAMP.iron[1]); p.hl(gx + 1, Hh - 10, 12, RAMP.iron[1]); p.px(gx + 9, Hh - 13, P.gold);
    for (const [ax, ay] of [[gx - 2, Hh - 21], [gx, Hh - 24], [gx + 3, Hh - 26], [gx + 9, Hh - 26], [gx + 12, Hh - 24], [gx + 14, Hh - 21]]) p.rect(ax, ay, 2, 2, GR[3]);
    for (const sx of [x0 + 8, x0 + 18, x1 - 20, x1 - 10]) { p.rect(sx, fy + 8, 2, 9, P.ink); p.hl(sx - 1, fy + 11, 4, P.ink); }
    p.rect(cx - 3, fy + 5, 6, 8, P.night); p.rect(cx - 2, fy + 7, 4, 6, P.gold); p.vl(cx, fy + 7, 6, P.orange); p.hl(cx - 4, fy + 13, 8, GR[3]);
    for (const bx of [gx - 12, gx + 20]) {
      p.hl(bx - 1, fy + 16, 8, DW[2]); p.rect(bx, fy + 17, 6, 11, P.ember1); p.vl(bx, fy + 17, 11, P.orange);
      p.px(bx + 2, fy + 21, P.gold); p.px(bx + 3, fy + 22, P.gold); p.hl(bx, fy + 28, 2, P.ember1); p.hl(bx + 4, fy + 28, 2, P.ember1);
    }
  },
  bastion(p, W, Hh) { // the Ember Bastion: a chamfered fort round a sunken court with an ember pool, braziers on the points
    const c = 14, top = -10, fy = Hh - 22, fh = Hh - 2 - fy, cx = W >> 1;
    p.shadow(cx, Hh - 2, cx - 2, 4, 8);
    for (let y = top; y < fy; y++) {
      const ins = Math.max(0, c - Math.min(y - top, fy - 1 - y));
      p.hl(2 + ins, y, W - 4 - ins * 2, GR[2]); p.px(2 + ins, y, GR[3]); p.px(W - 3 - ins, y, GR[0]);
    }
    p.hl(2 + c, top, W - 4 - c * 2, GR[3]);
    const ix = 18, iy = top + 12, iw = W - 36, ih = fy - top - 24, cy = iy + (ih >> 1) + 2;
    p.rect(ix, iy, iw, ih, GR[0]); p.dither(ix, iy, iw, ih, P.slate0, 6);
    p.rect(ix, iy, iw, 5, GR[1]); courses(p, ix, iy, iw, 5, GR); p.hl(ix, iy + 5, iw, P.ink); p.vl(ix, iy, ih, P.ink);
    p.ellipse(cx, cy, 15, 8, GR[1]); p.ellipse(cx, cy, 13, 7, P.ember0); p.ellipse(cx, cy, 10, 5, P.ember1);
    p.ellipse(cx, cy, 6, 3, P.orange); p.ellipse(cx - 1, cy - 1, 3, 1.5, P.gold); p.px(cx - 1, cy - 1, P.flame); p.px(cx + 5, cy + 1, P.gold);
    for (let x = 2 + c; x < W - 2 - c - 3; x += 6) block(p, x, top - 4, 4, 5, GR);
    for (const [bx, by] of [[4, top + 2], [W - 14, top + 2], [4, fy - 12], [W - 14, fy - 12]]) {
      block(p, bx, by, 10, 10, GR); p.rect(bx + 2, by + 2, 6, 4, P.ink); p.rect(bx + 3, by + 3, 4, 2, P.ember1); p.px(bx + 4, by + 2, P.gold); p.px(bx + 5, by + 1, P.flame);
    }
    for (let x = 2; x < W - 2; x++) {   // the face: straight in the middle, angled under the two chamfers
      const ins = x < 2 + c ? 2 + c - x : x >= W - 2 - c ? x - (W - 3 - c) : 0, ye = fy - ins;
      p.vl(x, ye, fh, x < 2 + c ? GR[2] : x >= W - 2 - c ? GR[0] : GR[1]);
      if (!ins) for (let yy = ye + 4; yy < ye + fh; yy += 4) p.px(x, yy, GR[0]);
      if (!ins && ((x - 2 - c) & 7) === 0) for (let yy = ye; yy < ye + fh; yy++) if (((yy - ye) >> 2) & 1) p.px(x, yy, GR[0]);
    }
    p.hl(2 + c, fy, W - 4 - c * 2, GR[3]);
    const gx = cx - 8;
    p.rect(gx, Hh - 17, 16, 15, P.ink); p.hl(gx + 2, Hh - 18, 12, P.ink); p.rect(gx + 2, Hh - 14, 12, 12, P.ember0); p.hl(gx + 2, Hh - 6, 12, P.ember1);
    for (let x = gx + 2; x < gx + 14; x += 3) { p.vl(x, Hh - 16, 12, RAMP.iron[1]); p.px(x, Hh - 4, RAMP.iron[2]); }
    for (const sx of [gx - 14, gx + 28]) { p.rect(sx, fy + 5, 2, 7, P.ink); p.px(sx, fy + 9, P.ember1); }
  },
  cathedral(p, W, Hh) { // a long nave under a slate roof, low aisles each side, a gable front with a rose window, a bell tower
    const nx = 22, nw = W - 44, cx = W >> 1, fy = 30, ay = 44, r = RAMP.warmgrey;
    p.shadow(cx, Hh - 2, cx - 2, 4, 8);
    roof(p, 4, -4, nx - 4, ay + 4, 'stone', 0); roof(p, nx + nw, -4, W - 4 - nx - nw, ay + 4, 'stone', 1);
    for (const [x, w] of [[4, nx - 4], [nx + nw, W - 4 - nx - nw]]) {
      p.rect(x, ay, w, Hh - 2 - ay, r[1]); courses(p, x, ay, w, Hh - 2 - ay, r); p.hl(x, ay, w, r[2]); p.vl(x + w - 1, ay, Hh - 2 - ay, r[0]);
      for (const lx of [x + 4, x + w - 7]) { p.rect(lx, ay + 8, 3, 12, P.ink); p.rect(lx + 1, ay + 9, 1, 10, P.violet); p.px(lx + 1, ay + 7, P.ink); }
      block(p, x + (w >> 1) - 2, ay + 2, 4, Hh - 4 - ay, r);   // a buttress
    }
    roof(p, nx, -24, nw, fy + 24, 'stone', 0);
    p.vl(cx, -24, fy + 24, RAMP.slate[3]); p.dither(cx + 1, -24, (nw >> 1) - 1, fy + 24, RAMP.slate[0], 4);
    block(p, cx - 6, -34, 12, 16, r); p.rect(cx - 2, -30, 4, 6, P.ink); p.px(cx, -27, P.gold);   // the bell tower at the crossing
    for (let i = 0; i < 7; i++) p.hl(cx - 6 + i, -35 - i, 12 - i * 2, i < 2 ? r[2] : RAMP.slate[1 + (i & 1)]);
    p.px(cx - 1, -43, P.gold); p.px(cx, -43, P.gold);
    p.rect(nx, fy, nw, Hh - 2 - fy, r[1]); courses(p, nx, fy, nw, Hh - 2 - fy, r);
    p.vl(nx, fy, Hh - 2 - fy, r[2]); p.vl(nx + nw - 1, fy, Hh - 2 - fy, r[0]);
    for (let i = 0; i <= nw >> 1; i++) { const h = Math.min(12, Math.round(i * 24 / nw)); p.vl(nx + i, fy - h, h, r[1]); p.vl(nx + nw - 1 - i, fy - h, h, r[0]); }
    for (let i = 0; i < nw >> 1; i++) { const h = Math.min(12, Math.round(i * 24 / nw)); p.px(nx + i, fy - h - 1, r[2]); p.px(nx + nw - 1 - i, fy - h - 1, P.stone0); }
    p.vl(cx, fy - 15, 4, P.gold); p.hl(cx - 1, fy - 14, 3, P.gold);   // the finial
    p.disc(cx, fy + 9, 7, P.ink); p.disc(cx, fy + 9, 6, P.violet); p.disc(cx, fy + 9, 3, P.rose); p.px(cx, fy + 9, P.gold);
    for (const [dx, dy] of [[-5, 0], [5, 0], [0, -5], [0, 5], [-4, -4], [4, 4], [-4, 4], [4, -4]]) p.px(cx + dx, fy + 9 + dy, P.ink);
    p.rect(cx - 5, Hh - 22, 10, 20, P.ink); p.hl(cx - 4, Hh - 23, 8, P.ink); p.hl(cx - 2, Hh - 25, 4, P.ink); p.hl(cx - 3, Hh - 24, 6, P.ink);
    p.rect(cx - 4, Hh - 21, 8, 19, DW[1]); p.vl(cx, Hh - 21, 19, DW[0]); p.px(cx - 2, Hh - 11, P.gold); p.px(cx + 2, Hh - 11, P.gold);
    p.rect(nx - 2, Hh - 5, nw + 4, 3, r[0]); p.hl(nx - 2, Hh - 5, nw + 4, r[2]);
  },
  worldforge(p, W, Hh) { // the World Forge: a stepped furnace with a glowing mouth, a molten run to a mould, a great anvil, a trough
    const cx = W >> 1;
    p.shadow(cx, Hh - 2, cx - 2, 4, 8);
    block(p, 4, -24, W - 8, 40, GR); courses(p, 5, -20, W - 10, 35, GR); p.dither(W - 16, -23, 11, 38, GR[0], 4);
    block(p, 2, 10, W - 4, 6, GR);
    block(p, 10, -42, 12, 20, GR); p.rect(12, -42, 8, 2, P.ink); p.hl(10, -38, 12, GR[0]); p.hl(10, -32, 12, GR[0]);
    block(p, W - 20, -30, 10, 8, GR); p.rect(W - 18, -29, 6, 2, P.ink);
    p.rect(cx - 12, -6, 24, 17, P.ink); p.hl(cx - 10, -7, 20, P.ink); p.hl(cx - 7, -8, 14, P.ink);
    p.rect(cx - 10, -3, 20, 14, P.ember0); p.rect(cx - 8, 0, 16, 11, P.ember1); p.hl(cx - 7, 5, 14, P.orange); p.hl(cx - 5, 8, 10, P.gold); p.px(cx - 1, 7, P.flame); p.px(cx + 2, 6, P.flame);
    for (const [x, y] of [[cx - 14, -12], [cx - 8, -14], [cx - 2, -15], [cx + 4, -15], [cx + 10, -14]]) p.rect(x, y, 3, 2, GR[3]);
    for (const [x, y] of [[8, -14], [W - 10, -14], [8, 2], [W - 10, 2]]) { p.px(x, y, P.gold); p.px(x + 1, y + 1, P.orange); }   // rune studs
    p.rect(cx - 3, 16, 6, 14, GR[0]); p.rect(cx - 2, 16, 4, 14, P.ember1); p.vl(cx - 1, 16, 14, P.orange); p.px(cx, 21, P.gold);
    p.rect(cx - 9, 29, 18, 9, GR[0]); p.hl(cx - 9, 29, 18, GR[2]); p.rect(cx - 7, 31, 14, 5, P.ember1); p.hl(cx - 6, 32, 12, P.orange); p.hl(cx - 4, 33, 8, P.gold);
    p.rect(W - 21, Hh - 12, 15, 8, GR[1]); p.hl(W - 21, Hh - 12, 15, GR[2]); anvil(p, W - 23, Hh - 12, 19);
    p.px(W - 15, Hh - 27, P.gold); p.px(W - 11, Hh - 29, P.flame); p.px(W - 8, Hh - 26, P.gold);
    block(p, 4, Hh - 16, 16, 12, GR); p.rect(6, Hh - 14, 12, 6, P.water); p.hl(6, Hh - 14, 12, P.shallow); p.px(9, Hh - 15, P.mist); p.px(12, Hh - 17, P.mist);
    p.line(22, Hh - 5, 25, Hh - 16, DW[2]); p.rect(22, Hh - 19, 7, 3, ST[1]); p.hl(22, Hh - 19, 7, ST[3]);
  },
  greatanvil(p, W, Hh) { // the Great Anvil: a steel anvil twice a smith's height on a stepped stone plinth, a sledge leaning on it
    const cx = W >> 1;
    p.shadow(cx, Hh - 2, cx - 2, 3, 8);
    block(p, 2, Hh - 10, W - 4, 8, GR); block(p, 5, Hh - 16, W - 10, 7, GR); p.hl(6, Hh - 13, W - 12, GR[0]);
    const x = 4, y = Hh - 16, s = W - 6;
    p.rect(x + 4, y - 4, s - 10, 4, ST[0]); p.hl(x + 4, y - 4, s - 10, ST[1]);
    p.rect(cx - 5, y - 11, 9, 7, ST[1]); p.vl(cx + 3, y - 11, 7, ST[0]); p.vl(cx - 5, y - 11, 7, ST[2]);
    p.rect(x, y - 17, s - 6, 6, ST[2]); p.hl(x, y - 17, s - 6, ST[3]); p.hl(x, y - 12, s - 6, ST[0]); p.dither(x + s - 14, y - 16, 8, 4, ST[1], 6);
    p.rect(x + s - 6, y - 16, 4, 3, ST[2]); p.hl(x + s - 2, y - 15, 2, ST[1]); p.px(x + s, y - 14, ST[1]);
    p.rect(x + 3, y - 16, 2, 2, P.ink); p.px(x + 7, y - 16, P.ink);
    p.px(cx - 2, y - 18, P.gold); p.px(cx + 3, y - 20, P.flame); p.px(cx + 6, y - 19, P.orange);
    p.line(W - 5, Hh - 3, W - 9, y - 6, DW[2]); p.rect(W - 12, y - 10, 6, 4, ST[1]); p.hl(W - 12, y - 10, 6, ST[3]);
  },
};
PARTS2.monument = (p, o) => { const f = MONUMENTS[k_(o)]; if (f) f(p, o.W, o.H); else signPlot(p, o); };
// kit.js `placeholder` (the staked plot with a sign) draws the monument art for these keys while keys.js still names them
// placeholders; any other key keeps the sign.
const signPlot = PARTS.placeholder;
PARTS.placeholder = (p, o) => (MONUMENTS[k_(o)] ? PARTS2.monument(p, o) : signPlot(p, o));

/** Banner sway (7.2 item 11): the hanging keys bake 3 frames in o.n (0 still, 1 and 2 leaning), played 0 1 2 1. */
export const SWAY_KEYS = Object.freeze(new Set(['struct.banner', 'struct.tapestry', 'struct.loomtapestry']));
const SWAY_SEQ = [0, 1, 2, 1];
/** The sway frame 0-2 at time t (seconds) for the piece at tile (x, y): a slow 4-step cycle, offset per tile. 0 under Reduce motion. */
export function swayFrame(t, x = 0, y = 0, still = false) { return still ? 0 : SWAY_SEQ[((t || 0) * 2.5 + ((x * 5 + y * 3) & 3)) & 3]; }

/** Chimney anchors for the W6 and W7 fire structures, in index.js SMOKE_AT form [fx, fy, dx, dy] (world units). */
export const SMOKE_AT2 = Object.freeze({
  'struct.charkiln': Object.freeze([0.5, 0, 0, -14]),
  'struct.blastfurnace': Object.freeze([0.5, 0, 0, -26]),
  'struct.hearthfire': Object.freeze([0.5, 0, 0, -22]),
  'struct.soapworks': Object.freeze([0, 1, 16, -46]),
  'struct.saltworks': Object.freeze([0, 1, 10, -44]),
  'struct.worldforge': Object.freeze([0, 0, 32, -84]),
  'struct.bastion': Object.freeze([0.5, 0.5, 0, -8]),
});

// ---- C4.5 (EMBERCROWN-CITY.md 8.2, 8.3; step C4.5): the Crown era's works --------------------------------------------
// One base `crownwork` drawn by key for the C4.1 structures (utility.js and civic.js rows whose data art is an icon):
// the crucible furnace, the lime kiln, the water works (aqueduct span, cistern, channel gate, ditch, sluice), sanitation
// (cesspit, sewer channel, bathhouse) and the civic pieces (mint, treasury chest, judge's bench, guild table,
// apprentice bench). The mortared wall is a wall: keys.js registers it on the `wallblock` base (so it joins, caps and
// weathers like a wall) and the wrapper below lays pale lime joints over the stone courses. The rows go out through
// CHAIN_ARTS (keys.js registers struct.<id> from it, stage 2). Every drawer reads o.W and o.H, so a rotated footprint draws too.
const CROWN_STRUCTS = ['cruciblefurnace', 'limekiln', 'aqueduct', 'cistern', 'channelgate', 'ditch', 'sluice', 'cesspit', 'sewer',
  'mint', 'treasury', 'courtbench', 'guildtable', 'apprenticebench', 'bathhouse'];
/** [def id, base, tint, w, h] of the Crown works (CHAIN_ARTS carries them to keys.js; a hoisted function, as CHAIN_ARTS comes first). */
function crownRows() { return [
  ['cruciblefurnace', 'crownwork', 'stone', 2, 2], ['limekiln', 'crownwork', 'stone', 2, 2], ['mortarwall', 'wallblock', 'mat', 1, 1],
  ['aqueduct', 'crownwork', 'stone', 1, 1], ['cistern', 'crownwork', 'stone', 2, 2], ['channelgate', 'crownwork', 'stone', 1, 1],
  ['ditch', 'crownwork', 'stone', 1, 1], ['sluice', 'crownwork', 'wood', 1, 1], ['cesspit', 'crownwork', 'stone', 2, 2],
  ['sewer', 'crownwork', 'stone', 1, 1], ['mint', 'crownwork', 'stone', 2, 2], ['treasury', 'crownwork', 'wood', 1, 1],
  ['courtbench', 'crownwork', 'wood', 3, 1], ['guildtable', 'crownwork', 'wood', 3, 1], ['apprenticebench', 'crownwork', 'wood', 2, 1],
  ['bathhouse', 'crownwork', 'stone', 3, 3]]; }
export const CROWN_ARTS = Object.freeze(crownRows());
/** The ids the Crown base draws (the C4.5 art check reads it). */
export const CROWN_KEYS = Object.freeze(CROWN_STRUCTS.map((id) => 'struct.' + id).concat(['struct.mortarwall']));
TOP2.crownwork = 26;
const BR = RAMP.copper, GRc = RAMP.granite, WD = RAMP.wood, DWc = RAMP.darkwood, STc = RAMP.steel, WA = RAMP.water, IR = RAMP.iron;
/** Brick courses on a face (fired clay). */
function bricks(p, x, y, w, h) {
  const c = KIN.clay;
  p.rect(x, y, w, h, c[1]); p.vl(x, y, h, c[2]); p.vl(x + w - 1, y, h, c[0]);
  for (let yy = y + 3, i = 0; yy < y + h; yy += 4, i++) { p.hl(x, yy, w, c[0]); for (let xx = x + 3 + (i & 1) * 3; xx < x + w - 1; xx += 6) p.vl(xx, yy + 1, Math.min(3, y + h - yy - 1), c[0]); }
  p.hl(x, y, w, c[3]);
}
/** A water surface with a glint or two. */
function waterTop(p, x, y, w, h) {
  p.rect(x, y, w, h, WA[1]); p.hl(x, y, w, WA[0]);
  for (let yy = y + 2; yy < y + h; yy += 3) p.hl(x + 1 + ((yy >> 1) & 3), yy, Math.max(1, Math.min(3, w - 3)), WA[2]);
}
/** A lined channel across the tile (o.rot even: along x). */
function channel(p, W, Hh, wet) {
  const y = (Hh >> 1) - 3;
  p.rect(0, y - 1, W, 8, GRc[0]); p.hl(0, y - 1, W, GRc[2]); p.hl(0, y + 6, W, GRc[0]);
  if (wet) waterTop(p, 0, y + 1, W, 4); else p.rect(0, y + 1, W, 4, P.umber1);
  return y;
}
const CROWN = {
  cruciblefurnace(p, W, Hh) { // a brick furnace with a domed crown, a stack, a glowing mouth and clay crucibles on the apron
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 3, 8);
    bricks(p, 3, -4, W - 6, Hh - 6);
    const c = KIN.clay; p.ellipse(W >> 1, -4, (W >> 1) - 4, 6, c[1]); p.ellipse((W >> 1) - 3, -6, (W >> 1) - 9, 3, c[2]); p.hl(8, -9, W - 18, c[3]);
    bricks(p, W - 11, -22, 6, 16); p.hl(W - 11, -22, 6, P.ink);
    const mx = (W >> 1) - 5, my = Hh - 18;
    p.rect(mx, my, 10, 8, P.ink); p.rect(mx + 1, my + 2, 8, 6, P.ember1); p.rect(mx + 2, my + 4, 6, 4, P.orange); p.hl(mx + 3, my + 6, 4, P.flame);
    p.hl(mx - 1, my - 1, 12, GRc[2]);
    block(p, 1, Hh - 8, W - 2, 6, GRc);
    for (const x of [4, 9, W - 9]) { p.rect(x, Hh - 13, 4, 5, P.tan); p.hl(x, Hh - 13, 4, P.sand); p.vl(x + 3, Hh - 12, 4, P.umber3); }
  },
  limekiln(p, W, Hh) { // a squat stone kiln, tapering to a smoking top, a draw arch below, a heap of white lime beside it
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 3, 8);
    for (let i = 0; i < 6; i++) { const inset = 2 + i, y = Hh - 6 - i * 5; block(p, inset, y - 5, W - inset * 2, 6, GRc); }
    const ty = Hh - 6 - 5 * 5 - 5;
    p.rect(9, ty - 1, W - 18, 2, P.ink); p.hl(10, ty - 1, W - 20, P.ember1);
    const ax = (W >> 1) - 4, ay = Hh - 15;
    p.rect(ax, ay, 8, 10, P.ink); p.rect(ax + 1, ay + 1, 6, 9, P.night); p.rect(ax + 2, ay + 6, 4, 4, P.orange); p.hl(ax + 2, ay + 8, 4, P.flame);
    p.hl(ax - 1, ay - 1, 10, GRc[3]);
    p.ellipse(W - 6, Hh - 4, 5, 3, P.mist); p.hl(W - 9, Hh - 6, 5, P.bone); p.px(W - 4, Hh - 5, P.bone);
  },
  aqueduct(p, W, Hh) { // a stone pier on an arch, a lined channel on top with water running along it
    block(p, 1, -10, 4, Hh + 8, GRc); block(p, W - 5, -10, 4, Hh + 8, GRc);
    p.rect(5, -4, W - 10, Hh + 2, P.ink); p.ellipse(W >> 1, -4, (W >> 1) - 5, 4, GRc[1]);
    block(p, 0, -14, W, 6, GRc); waterTop(p, 1, -13, W - 2, 3);
  },
  cistern(p, W, Hh) { // a lined stone tank, water inside, a lime-white rim and a dipping step
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 1, 3, 8);
    block(p, 1, 0, W - 2, Hh - 2, GRc);
    p.rect(4, 3, W - 8, Hh - 10, P.mist); waterTop(p, 5, 4, W - 10, Hh - 12);
    p.rect(1, Hh - 9, W - 2, 7, GRc[1]); for (let x = 3; x < W - 2; x += 6) p.vl(x, Hh - 9, 7, GRc[0]); p.hl(1, Hh - 9, W - 2, GRc[3]);
    block(p, (W >> 1) - 3, Hh - 12, 6, 4, GRc);
  },
  channelgate(p, W, Hh) { // an iron gate dropped across a channel in a stone frame
    const y = channel(p, W, Hh, true);
    block(p, 1, y - 12, 3, 18, GRc); block(p, W - 4, y - 12, 3, 18, GRc); block(p, 1, y - 14, W - 2, 3, GRc);
    p.rect(4, y - 10, W - 8, 13, IR[1]); for (let x = 5; x < W - 4; x += 3) p.vl(x, y - 10, 13, IR[0]); p.hl(4, y - 6, W - 8, IR[2]); p.hl(4, y - 10, W - 8, IR[3]);
    p.px(W - 5, y - 12, P.gold);
  },
  ditch(p, W, Hh) { // a shallow ditch lined with stone, a thread of water, tufts on the banks
    const y = channel(p, W, Hh, true);
    p.px(2, y - 3, P.moss2); p.px(3, y - 2, P.moss3); p.px(W - 4, y + 8, P.moss2); p.px(W - 3, y + 9, P.moss3);
  },
  sluice(p, W, Hh) { // a plank board in two posts across a ditch, a lifting handle
    const y = channel(p, W, Hh, true);
    p.rect(2, y - 9, 2, 14, WD[0]); p.rect(W - 4, y - 9, 2, 14, WD[0]);
    board(p, 4, y - 6, W - 8, 9, WD); p.vl((W >> 1), y - 10, 4, IR[2]); p.hl((W >> 1) - 2, y - 11, 5, IR[2]);
  },
  cesspit(p, W, Hh) { // a round stone kerb, a heavy plank lid with an iron ring, a little dark seep
    p.shadow(W >> 1, Hh - 3, (W >> 1) - 2, 3, 8);
    p.ellipse(W >> 1, Hh >> 1, (W >> 1) - 2, (Hh >> 1) - 4, GRc[1]); p.ellipse(W >> 1, (Hh >> 1) - 1, (W >> 1) - 5, (Hh >> 1) - 7, GRc[2]);
    p.ellipse(W >> 1, Hh >> 1, (W >> 1) - 7, (Hh >> 1) - 9, DWc[1]);
    for (let x = 9; x < W - 8; x += 4) p.vl(x, 8, Hh - 16, DWc[0]);
    p.ring(W >> 1, Hh >> 1, 2, IR[2]);
    p.dither(4, Hh - 6, 6, 2, P.moss0, 8);
  },
  sewer(p, W, Hh) { // a covered stone channel: capstones with a grate in the middle
    const y = (Hh >> 1) - 4;
    for (let x = 0; x < W; x += 8) block(p, x, y, 8, 9, GRc);
    p.rect((W >> 1) - 3, y + 2, 6, 5, P.ink); for (let x = (W >> 1) - 2; x < (W >> 1) + 3; x += 2) p.vl(x, y + 2, 5, IR[2]);
    p.hl(0, y + 9, W, P.mist);
  },
  mint(p, W, Hh) { // a small hearth and a screw press on a stone floor, struck coins in a tray
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 3, 8);
    block(p, 1, Hh - 8, W - 2, 6, GRc);
    bricks(p, 2, -2, 12, Hh - 10); p.rect(5, Hh - 18, 6, 5, P.ink); p.rect(6, Hh - 16, 4, 3, P.orange); p.hl(6, Hh - 15, 4, P.flame);
    bricks(p, 4, -10, 6, 8);
    const px = W - 14;
    p.rect(px, -6, 2, Hh - 6, IR[1]); p.rect(px + 9, -6, 2, Hh - 6, IR[1]); p.box(px, -8, 11, 3, IR);
    p.vl(px + 5, -14, 12, STc[2]); p.hl(px - 2, -14, 15, STc[1]); p.px(px - 3, -14, P.ink); p.px(px + 13, -14, P.ink);
    p.box(px + 2, Hh - 16, 7, 5, STc);
    p.rect(W - 13, Hh - 7, 10, 3, DWc[1]); for (let x = W - 12; x < W - 4; x += 2) p.px(x, Hh - 7, (x & 2) ? P.gold : P.mist);
  },
  treasury(p, W, Hh) { // an iron-banded strongbox with a heavy lock
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 1, 2, 8);
    p.box(1, 2, W - 2, Hh - 4, DWc); p.box(1, -1, W - 2, 5, DWc);
    for (const x of [3, W - 5]) p.rect(x, -1, 2, Hh - 1, IR[2]);
    p.hl(1, 4, W - 2, IR[1]);
    p.rect((W >> 1) - 2, 5, 4, 5, IR[3]); p.px((W >> 1) - 1, 7, P.ink); p.px((W >> 1) - 1, 8, P.ink);
    p.px((W >> 1) + 3, -1, P.gold);
  },
  courtbench(p, W, Hh) { // a raised judge's bench: a dais, a panelled front, a high carved back with a crown boss
    const L = W >= Hh ? W : Hh;
    if (W < Hh) { block(p, 0, 0, W, Hh, WD); p.rect(2, 2, W - 4, Hh - 4, DWc[1]); p.px(W >> 1, Hh >> 1, P.gold); return; }
    block(p, 0, Hh - 5, L, 4, GRc);
    p.box(2, -16, L - 4, 10, DWc); for (let x = 6; x < L - 4; x += 8) p.rect(x, -14, 4, 6, DWc[0]);
    p.ellipse(L >> 1, -18, 4, 3, DWc[2]); p.px(L >> 1, -19, P.gold); p.px((L >> 1) - 2, -18, P.gold); p.px((L >> 1) + 2, -18, P.gold);
    board(p, 2, -6, L - 4, 3, WD);
    p.box(4, -3, L - 8, Hh - 2, WD); for (let x = 7; x < L - 6; x += 7) p.vl(x, -1, Hh - 6, WD[0]);
    p.rect((L >> 1) - 3, -5, 6, 2, P.plum1);
  },
  guildtable(p, W, Hh) { // a long table with a charter roll, a ledger, a seal and a pair of stools
    const L = W >= Hh ? W : Hh;
    if (W < Hh) { board(p, 1, 0, W - 2, Hh, WD); p.rect(4, 6, 6, 8, P.bone); return; }
    for (const x of [3, L - 5]) p.rect(x, 2, 2, Hh - 4, DWc[1]);
    board(p, 0, -4, L, 6, WD);
    p.rect(6, -6, 10, 3, P.bone); p.vl(6, -7, 5, P.sand); p.vl(15, -7, 5, P.sand); p.hl(8, -5, 6, P.slate2);
    p.box((L >> 1) - 4, -7, 8, 4, RAMP.plum); p.hl((L >> 1) - 3, -6, 6, P.gold);
    p.disc(L - 12, -5, 2, P.danger); p.px(L - 12, -5, P.ember0);
    for (const x of [8, L - 14]) { p.rect(x, Hh - 5, 6, 2, WD[2]); p.vl(x + 1, Hh - 3, 3, WD[0]); p.vl(x + 4, Hh - 3, 3, WD[0]); }
  },
  apprenticebench(p, W, Hh) { // a low workbench with a vice, small tools and a stool for the learner
    const L = W >= Hh ? W : Hh;
    if (W < Hh) { board(p, 1, 0, W - 2, Hh, WD); p.rect(4, 4, 4, 4, IR[2]); return; }
    for (const x of [2, L - 4]) p.rect(x, 2, 2, Hh - 4, DWc[1]);
    board(p, 0, -3, L, 6, WD);
    p.box(3, -9, 6, 6, IR); p.hl(2, -10, 8, IR[3]);
    p.line(14, -5, 19, -7, STc[2]); p.rect(19, -8, 2, 3, WD[0]);
    p.rect(L - 10, -6, 3, 3, STc[1]); p.px(L - 6, -5, P.gold);
    p.rect((L >> 1) - 2, Hh - 4, 5, 2, WD[2]); p.vl((L >> 1) - 1, Hh - 2, 2, WD[0]); p.vl((L >> 1) + 2, Hh - 2, 2, WD[0]);
  },
  bathhouse(p, W, Hh) { // a stone bath hall at the back (slate roof, a stoke hole), an open court in front with a steaming pool
    p.shadow(W >> 1, Hh - 2, (W >> 1) - 2, 4, 8);
    const hy = Hh >> 1;                                  // the hall's front face runs from 12 to hy
    roof(p, 2, -14, W - 4, 26, 'stone', 0);
    block(p, 2, 12, W - 4, hy - 12, GRc); courses(p, 3, 13, W - 6, hy - 14, GRc);
    p.rect((W >> 1) - 6, hy - 14, 12, 14, P.ink); p.rect((W >> 1) - 5, hy - 13, 10, 13, P.night); p.dither((W >> 1) - 5, hy - 13, 10, 13, P.slate0, 4);
    p.rect(8, hy - 8, 5, 4, P.ink); p.rect(9, hy - 7, 3, 3, P.orange); p.px(10, hy - 6, P.flame);
    block(p, 2, hy, W - 4, Hh - hy - 2, GRc);
    const px = 7, py = hy + 5, pw = W - 14, ph = Hh - hy - 13;
    p.rect(px - 2, py - 2, pw + 4, ph + 4, P.mist); p.hl(px - 2, py - 2, pw + 4, P.bone);
    waterTop(p, px, py, pw, ph); p.hl(px, py + 1, pw, WA[2]);
    for (const x of [px + 4, px + (pw >> 1), px + pw - 6]) { p.px(x, py - 4, P.mist); p.px(x + 1, py - 7, P.bone); p.px(x, py - 10, P.mist); }
    block(p, (W >> 1) - 4, Hh - 8, 8, 5, GRc);
  },
};
PARTS2.crownwork = (p, o) => { const f = CROWN[k_(o)]; if (f) f(p, o.W, o.H); else signPlot(p, o); };
/** The mortared wall: the plain wall's stone courses with pale lime joints pointed into them (o.key struct.mortarwall). */
const plainWall = PARTS.wallblock;
PARTS.wallblock = (p, o) => {
  plainWall(p, o);
  if (o.key !== 'struct.mortarwall') return;
  // the lime lies in the wall's own joints (walls.js: the courses of the top, the two courses of the face)
  const m = o.mask | 0, x0 = m & 8 ? 0 : 1, w = (m & 2 ? 16 : 15) - x0, f = (o.r || KIN.stone), lime = mix(f[1], KIN.limestone[3], 0.5), lit = mix(f[1], KIN.limestone[3], 0.72);
  p.hl(x0, -1, w, lime); p.hl(x0, 7, w, lime); p.vl(5, m & 1 ? -8 : -7, m & 1 ? 7 : 6, lime); p.vl(13, 0, 7, lime);
  if (m & 4) return;
  const g = !o.mat || o.mat === 'granite';
  p.hl(x0, 11, w, lit); p.vl(g ? 5 : 3, 9, 2, lit); p.vl(g ? 12 : 11, 9, 2, lit); p.vl(g ? 1 : 7, 12, 3, lit); p.vl(g ? 9 : 15, 12, 3, lit);
};
/** Live flames and smoke on the Crown works (index.js FLAME_AT and SMOKE_AT forms). */
Object.assign(FLAME_AT2, { 'struct.cruciblefurnace': (o) => [o.W / 2, o.H - 22, 5], 'struct.limekiln': (o) => [o.W / 2, o.H - 14, 4] });
