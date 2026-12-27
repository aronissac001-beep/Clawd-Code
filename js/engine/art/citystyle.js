// City styles (owner D; EMBERCROWN-CITY.md 6.3 and 5.8, step C5.4). The people with the largest share in a hold sets
// its look: art keys `citystyle.{people}.{part}` for the 10 peoples x 6 parts. Style is never a rule (H22): the keys
// change only the drawing, the sim reads nothing here. Which people leads (and the one-year hold on a change) is the
// city module's business (M); this module only answers "which key draws part X for people Y".
//   parts   banner  a standard on a pole           gate   a gateway, 3 x 1 tiles
//           door    a door frame and its lintel     stall  a market stall's roof over a counter, 2 x 1
//           wall    a street facade, 2 x 1          lamp   the street light (lantern, fire bowl, grate ...)
// Every colour is a palette colour (palette.js PAL / RAMP; the palette is unchanged by this step); the bake adds the
// 1 px ink outline. Drawers follow the kit2.js contract: CITYSTYLE_PARTS[base](p, o), footprint-local native px,
// (0, 0) the footprint's top-left, up to CITYSTYLE_TOP[base] px above it; o.key names the people.
// Pure: no DOM at import (keys.js loads it in Node through kit2.js).

import { PAL, RAMP } from './palette.js';

const P = PAL;
/** The 10 peoples in ancestries.js order (ids as the data rows). */
export const STYLE_PEOPLES = Object.freeze(['human', 'sylvari', 'deepforge', 'emberkin', 'murrow', 'tarnfolk', 'wendrel', 'lamplost', 'kilnfolk', 'greyborn']);
/** The 6 style parts, [part, kit base, tint, w, h]. */
export const STYLE_PARTS = Object.freeze([['banner', 'cs.banner', 'wood', 1, 1], ['gate', 'cs.gate', 'stone', 3, 1], ['door', 'cs.door', 'wood', 1, 1],
  ['stall', 'cs.stall', 'wood', 2, 1], ['wall', 'cs.wall', 'stone', 2, 1], ['lamp', 'cs.lamp', 'stone', 1, 1]]);
export const STYLE_PART_IDS = Object.freeze(STYLE_PARTS.map((r) => r[0]));
/** Height (px) each style base draws above its footprint. */
export const CITYSTYLE_TOP = Object.freeze({ 'cs.banner': 24, 'cs.gate': 28, 'cs.door': 14, 'cs.stall': 16, 'cs.wall': 20, 'cs.lamp': 18 });

// The look of each people (5.8 "City style keys"): a body ramp (walls, gates), a trim ramp (frames, poles), the banner
// cloth and sigil colours, a roof kind and a light kind. Original combinations; all ramps come from palette.js.
const R = RAMP;
export const STYLE_SPEC = Object.freeze({
  human: { body: R.warmgrey, trim: R.darkwood, cloth: R.red, sigil: P.gold, roof: 'stripe', light: 'lantern', arch: 'square', wall: 'timber' },
  sylvari: { body: R.wood, trim: R.grass, cloth: R.grass, sigil: P.bone, roof: 'leaf', light: 'glowcap', arch: 'bough', wall: 'living' },
  deepforge: { body: R.granite, trim: R.slate, cloth: R.slate, sigil: P.gold, roof: 'slab', light: 'brazier', arch: 'rune', wall: 'ashlar' },
  emberkin: { body: R.cold, trim: R.gold, cloth: R.ember, sigil: P.flame, roof: 'brass', light: 'firebowl', arch: 'studded', wall: 'column' },
  murrow: { body: R.earth, trim: R.wood, cloth: R.sandy, sigil: P.moss3, roof: 'turf', light: 'potlamp', arch: 'round', wall: 'burrow' },
  tarnfolk: { body: R.sandy, trim: R.pine, cloth: R.teal, sigil: P.mist, roof: 'reed', light: 'floatlamp', arch: 'reed', wall: 'reedclay' },
  wendrel: { body: R.wood, trim: R.darkwood, cloth: R.copper, sigil: P.bone, roof: 'hide', light: 'hornlamp', arch: 'hide', wall: 'hide' },
  lamplost: { body: R.plum, trim: R.hollow, cloth: R.plum, sigil: P.flame, roof: 'lanterns', light: 'cluster', arch: 'lantern', wall: 'niche' },
  kilnfolk: { body: R.rust, trim: R.iron, cloth: R.rust, sigil: P.orange, roof: 'tile', light: 'grate', arch: 'brick', wall: 'brick' },
  greyborn: { body: R.pale, trim: R.slate, cloth: R.tin, sigil: P.slate1, roof: 'slate', light: 'candle', arch: 'cloister', wall: 'arcade' },
});

/** The art key of a part for a people (unknown people: human; unknown part: null). */
export function cityStyleKey(people, part) {
  if (!STYLE_PART_IDS.includes(part)) return null;
  return `citystyle.${STYLE_SPEC[people] ? people : 'human'}.${part}`;
}
/** Every style key: [key, base, tint, w, h, people, part], peoples x parts in order (keys.js registers them). */
export const CITYSTYLE_ARTS = Object.freeze(STYLE_PEOPLES.flatMap((pp) => STYLE_PARTS.map(([part, base, tint, w, h]) => Object.freeze([`citystyle.${pp}.${part}`, base, tint, w, h, pp, part]))));

const specOf = (o) => STYLE_SPEC[((o.key || '').split('.')[1])] || STYLE_SPEC.human;
const peopleOf = (o) => { const k = (o.key || '').split('.')[1]; return STYLE_SPEC[k] ? k : 'human'; };

// ---- shared pieces -------------------------------------------------------------------------------------------------
/** A small sigil (5 x 5) centred at (cx, cy) in colour c, one per people. */
function sigil(p, people, cx, cy, c) {
  switch (people) {
    case 'human': p.rect(cx - 2, cy, 5, 2, c); p.px(cx - 2, cy - 1, c); p.px(cx, cy - 2, c); p.px(cx, cy - 1, c); p.px(cx + 2, cy - 1, c); break; // a three-point crown
    case 'sylvari': p.ellipse(cx + 0.5, cy + 0.5, 2, 3, c); p.vl(cx, cy - 1, 4, P.moss1); break; // a leaf
    case 'deepforge': p.hl(cx - 2, cy - 2, 5, c); p.vl(cx, cy - 2, 5, c); p.hl(cx - 1, cy + 2, 3, c); break; // a hammer rune
    case 'emberkin': p.px(cx, cy - 2, c); p.hl(cx - 1, cy - 1, 3, c); p.hl(cx - 2, cy, 5, c); p.hl(cx - 1, cy + 1, 3, P.orange); p.px(cx, cy + 2, P.orange); break; // a flame
    case 'murrow': p.vl(cx, cy - 2, 5, c); p.px(cx - 1, cy - 1, c); p.px(cx + 1, cy - 1, c); p.px(cx - 1, cy + 1, c); p.px(cx + 1, cy + 1, c); break; // a wheat ear
    case 'tarnfolk': p.hl(cx - 2, cy - 1, 2, c); p.hl(cx, cy, 2, c); p.hl(cx + 2, cy - 1, 1, c); p.hl(cx - 2, cy + 2, 5, c); break; // a wave over still water
    case 'wendrel': p.line(cx - 2, cy + 2, cx - 1, cy - 2, c); p.line(cx + 2, cy + 2, cx + 1, cy - 2, c); p.hl(cx - 1, cy + 2, 3, c); break; // a pair of horns
    case 'lamplost': p.rect(cx - 1, cy - 1, 3, 3, c); p.px(cx, cy - 2, P.slate3); p.hl(cx - 1, cy + 2, 3, P.slate3); break; // a lantern
    case 'kilnfolk': p.rect(cx - 2, cy, 5, 2, c); p.hl(cx - 1, cy - 1, 3, c); p.px(cx, cy - 2, c); p.px(cx, cy + 1, P.flame); break; // a kiln dome
    default: p.ring(cx, cy, 2, c); p.px(cx, cy, c); break; // greyborn: a circle and its centre
  }
}

/** A light of a kind with its glow at (cx, top y). */
function light(p, kind, cx, y) {
  switch (kind) {
    case 'lantern': p.rect(cx - 2, y, 5, 6, P.slate1); p.rect(cx - 1, y + 1, 3, 4, P.gold); p.px(cx, y + 2, P.flame); p.hl(cx - 2, y - 1, 5, P.slate0); break;
    case 'glowcap': p.ellipse(cx + 0.5, y + 2, 3, 2, P.teal); p.hl(cx - 2, y + 1, 5, P.mist); p.vl(cx, y + 4, 3, P.bone); break;
    case 'brazier': p.rect(cx - 3, y + 3, 7, 3, P.slate1); p.hl(cx - 3, y + 3, 7, P.slate3); p.hl(cx - 2, y + 2, 5, P.orange); p.px(cx, y, P.flame); p.hl(cx - 1, y + 1, 3, P.gold); break;
    case 'firebowl': p.ellipse(cx + 0.5, y + 4, 4, 2, R.gold[1]); p.hl(cx - 3, y + 3, 7, R.gold[2]); p.hl(cx - 2, y + 2, 5, P.orange); p.hl(cx - 1, y + 1, 3, P.gold); p.px(cx, y, P.flame); break;
    case 'potlamp': p.ellipse(cx + 0.5, y + 3, 3, 3, P.umber2); p.hl(cx - 2, y + 1, 5, P.umber3); p.px(cx, y, P.gold); p.px(cx, y - 1, P.flame); break;
    case 'floatlamp': p.hl(cx - 3, y + 5, 7, P.shallow); p.rect(cx - 2, y + 2, 5, 3, P.tan); p.px(cx, y + 1, P.gold); p.px(cx, y, P.flame); break;
    case 'hornlamp': p.line(cx - 3, y, cx - 1, y + 4, P.bone); p.rect(cx - 1, y + 2, 4, 4, P.tan); p.rect(cx, y + 3, 2, 2, P.gold); break;
    case 'cluster': for (const [dx, dy] of [[-3, 0], [2, 1], [-1, 4]]) { p.rect(cx + dx, y + dy, 3, 3, P.plum1); p.px(cx + dx + 1, y + dy + 1, P.flame); } break;
    case 'grate': p.rect(cx - 3, y + 1, 7, 5, P.slate0); for (let i = -2; i <= 2; i += 2) p.vl(cx + i, y + 2, 3, P.orange); p.hl(cx - 3, y + 1, 7, P.slate2); p.hl(cx - 2, y + 4, 5, P.ember1); break;
    default: p.rect(cx - 1, y + 2, 3, 4, P.bone); p.px(cx, y + 1, P.gold); p.px(cx, y, P.flame); break; // candle
  }
}

/** A door opening (w x h at x, y) with its leaf, by arch kind. */
function opening(p, arch, x, y, w, h, s) {
  const leaf = arch === 'hide' ? R.copper : arch === 'reed' ? R.sandy : arch === 'lantern' ? R.plum : R.darkwood;
  const rounded = arch === 'round' || arch === 'bough' || arch === 'cloister' || arch === 'brick';
  p.rect(x, y, w, h, P.night);
  if (rounded) { p.ellipse(x + w / 2, y + 1, w / 2, w / 2 - (arch === 'cloister' ? 0 : 1), P.night); }
  p.rect(x + 1, y + 1, w - 2, h - 1, leaf[1]);
  if (rounded) p.ellipse(x + w / 2, y + 2, w / 2 - 1, w / 2 - 2, leaf[1]);
  if (arch === 'hide') { for (let yy = y + 2; yy < y + h; yy += 3) p.hl(x + 1, yy, w - 2, leaf[0]); p.vl(x + (w >> 1), y + 1, h - 1, leaf[2]); return; }
  if (arch === 'reed') { for (let xx = x + 2; xx < x + w - 1; xx += 2) p.vl(xx, y + 1, h - 1, leaf[0]); return; }
  if (arch === 'round') { p.ring(x + (w >> 1), y + (h >> 1) + 1, 1, P.gold); return; }
  p.vl(x + (w >> 1), y + 1, h - 1, leaf[0]); p.px(x + w - 3, y + (h >> 1) + 1, s.sigil === P.slate1 ? P.slate3 : P.gold);
}

/** The frame around an opening, by arch kind (lintel, posts and ornament). */
function frame(p, s, people, x, y, w, h) {
  const t = s.trim, b = s.body;
  switch (s.arch) {
    case 'square': p.box(x - 2, y - 3, 2, h + 3, t); p.box(x + w, y - 3, 2, h + 3, t); p.box(x - 3, y - 4, w + 6, 3, t); break;
    case 'bough': p.vl(x - 1, y - 1, h + 1, t[1]); p.vl(x + w, y - 1, h + 1, t[1]); p.ellipse(x + w / 2, y - 1, w / 2 + 3, 4, t[1]); p.ellipse(x + w / 2, y, w / 2, 3, P.night);
      for (let k = 0; k < 5; k++) p.px(x - 2 + k * ((w + 4) >> 2), y - 4 + (k & 1), t[3]); break;
    case 'rune': p.box(x - 2, y - 2, 2, h + 2, b); p.box(x + w, y - 2, 2, h + 2, b); p.box(x - 3, y - 6, w + 6, 4, b);
      for (let xx = x - 1; xx < x + w + 1; xx += 3) p.vl(xx, y - 5, 2, P.gold); break;
    case 'studded': p.box(x - 3, y - 4, 3, h + 4, b); p.box(x + w, y - 4, 3, h + 4, b); p.rect(x - 3, y - 5, w + 6, 2, t[2]);
      for (let yy = y - 1; yy < y + h; yy += 3) { p.px(x - 2, yy, t[3]); p.px(x + w + 1, yy, t[3]); } break;
    case 'round': p.ring(x + (w >> 1), y + 2, (w >> 1) + 2, t[2]); p.ring(x + (w >> 1), y + 2, (w >> 1) + 1, t[0]); break;
    case 'reed': p.vl(x - 1, y - 3, h + 3, t[1]); p.vl(x + w, y - 3, h + 3, t[1]); p.hl(x - 3, y - 3, w + 6, s.body[2]); p.hl(x - 2, y - 2, w + 4, s.body[1]);
      for (let xx = x - 3; xx < x + w + 3; xx += 2) p.px(xx, y - 4, s.body[3]); break;
    case 'hide': p.vl(x - 1, y - 3, h + 3, t[2]); p.vl(x + w, y - 3, h + 3, t[2]); p.hl(x - 1, y - 3, w + 2, t[1]); p.line(x - 1, y - 3, x - 3, y - 6, P.bone); p.line(x + w, y - 3, x + w + 2, y - 6, P.bone); break;
    case 'lantern': p.box(x - 2, y - 3, 2, h + 3, b); p.box(x + w, y - 3, 2, h + 3, b); p.box(x - 3, y - 4, w + 6, 2, b); light(p, 'cluster', x + (w >> 1), y - 9); break;
    case 'brick': for (let k = 0; k < 7; k++) { const a = Math.PI - (k / 6) * Math.PI; p.rect(Math.round(x + w / 2 + Math.cos(a) * (w / 2 + 1)) - 1, Math.round(y + 1 - Math.sin(a) * (w / 2)), 2, 2, k & 1 ? b[2] : b[1]); }
      p.box(x - 2, y + 1, 2, h - 1, b); p.box(x + w, y + 1, 2, h - 1, b); break;
    default: p.box(x - 2, y - 1, 2, h + 1, b); p.box(x + w, y - 1, 2, h + 1, b); p.ellipse(x + w / 2, y - 1, w / 2 + 2, 3, b[2]); p.ellipse(x + w / 2, y, w / 2, 3, P.night); // cloister
  }
  void people;
}

/** Wall courses of a wall kind over (x, y, w, h). */
function courses(p, s, x, y, w, h) {
  const b = s.body, t = s.trim;
  p.rect(x, y, w, h, b[1]); p.hl(x, y, w, b[2]); p.hl(x, y + h - 1, w, b[0]);
  switch (s.wall) {
    case 'timber': p.rect(x, y, w, 2, t[1]); p.rect(x, y + h - 2, w, 2, t[1]); p.hl(x, y + (h >> 1), w, t[1]); for (let xx = x, k = 0; xx < x + w; xx += 8, k++) { p.vl(xx, y, h, t[1]); if (k & 1) p.line(xx, y + (h >> 1), xx + 7, y + 2, t[1]); } break;
    case 'living': for (let xx = x + 1; xx < x + w; xx += 5) { p.vl(xx, y, h, t === R.grass ? R.wood[2] : t[1]); p.px(xx + 1, y + 2 + (xx & 3), P.moss3); } p.dither(x, y, w, 3, P.moss2, 6); break;
    case 'ashlar': for (let yy = y + 3; yy < y + h; yy += 4) p.hl(x, yy, w, b[0]); for (let yy = y; yy < y + h; yy += 8) for (let xx = x + 3; xx < x + w; xx += 8) { p.vl(xx, yy, 4, b[0]); p.vl(xx + 4, yy + 4, 4, b[0]); } break;
    case 'column': for (let xx = x + 1; xx < x + w; xx += 4) { p.vl(xx, y, h, b[2]); p.vl(xx + 2, y, h, b[0]); } p.hl(x, y + 2, w, t[2]); p.hl(x, y + h - 3, w, t[1]); break;
    case 'burrow': p.dither(x, y, w, h, b[0], 4); p.ellipse(x + w / 2, y + 2, w / 2 + 1, 4, P.moss2); p.hl(x, y, w, P.moss3); break;
    case 'reedclay': p.dither(x, y + (h >> 1), w, h >> 1, b[0], 5); for (let xx = x + 1; xx < x + w; xx += 6) p.vl(xx, y, h, t[1]); break;
    case 'hide': for (let xx = x; xx < x + w; xx += 7) { p.vl(xx, y - 2, h + 2, t[1]); p.px(xx, y - 3, P.bone); } for (let xx = x + 1; xx < x + w - 1; xx += 7) p.rect(xx, y + 2, 5, h - 4, R.copper[1 + ((xx >> 3) & 1)]); break;
    case 'niche': for (let yy = y + 4; yy < y + h; yy += 5) p.hl(x, yy, w, b[0]); for (let xx = x + 4; xx < x + w - 3; xx += 10) { p.rect(xx, y + 3, 3, 4, P.night); p.px(xx + 1, y + 4, P.flame); p.px(xx + 1, y + 5, P.gold); } break;
    case 'brick': for (let yy = y + 2; yy < y + h; yy += 3) { p.hl(x, yy, w, b[0]); for (let xx = x + ((yy >> 1) & 2) + 1; xx < x + w; xx += 4) p.px(xx, yy - 1, b[0]); } break;
    default: for (let xx = x + 2; xx < x + w - 3; xx += 8) { p.rect(xx, y + 4, 5, h - 6, P.night); p.ellipse(xx + 2.5, y + 4, 2.5, 2, P.night); p.vl(xx + 6, y + 2, h - 2, b[2]); } break; // arcade
  }
}

// ---- the 6 parts ---------------------------------------------------------------------------------------------------
export const CITYSTYLE_PARTS = {
  // The banner: a pole, the cloth in the people's colours with its sigil; the Wendrel standard carries horns and hide.
  'cs.banner'(p, o) {
    const s = specOf(o), pp = peopleOf(o), Hh = o.H, c = s.cloth;
    p.vl(3, -22, Hh + 20, s.trim[1]); p.vl(4, -22, Hh + 20, s.trim[0]); p.rect(2, Hh - 3, 4, 2, s.trim[0]);
    if (pp === 'wendrel') { p.line(1, -23, 3, -20, P.bone); p.line(7, -23, 5, -20, P.bone); p.px(0, -24, P.bone); p.px(8, -24, P.bone); }
    else p.rect(2, -24, 4, 2, s.trim[2]);
    const tail = pp === 'human' || pp === 'emberkin' ? 'fork' : pp === 'sylvari' || pp === 'tarnfolk' ? 'point' : 'flat';
    p.rect(5, -19, 10, 13, c[1]); p.hl(5, -19, 10, c[2]); p.vl(14, -19, 13, c[0]); p.dither(5, -12, 10, 6, c[0], 4);
    if (tail === 'fork') { p.rect(5, -6, 4, 3, c[1]); p.rect(11, -6, 4, 3, c[1]); }
    else if (tail === 'point') { for (let k = 0; k < 4; k++) p.hl(5 + k, -6 + k, 10 - k * 2, c[1]); }
    else p.hl(5, -6, 10, c[0]);
    if (pp === 'wendrel') for (let k = 0; k < 3; k++) p.vl(6 + k * 3, -6, 3, P.tan);
    sigil(p, pp, 10, -13, s.sigil);
  },
  // The gate (3 x 1): two towers or posts and an arch over a double leaf, dressed by people.
  'cs.gate'(p, o) {
    const s = specOf(o), pp = peopleOf(o), W = o.W, Hh = o.H, b = s.body, t = s.trim;
    const ow = 18, ox = (W - ow) >> 1, oy = -10, oh = Hh - oy - 1;
    // towers / posts
    if (s.arch === 'hide' || s.arch === 'reed') {
      for (const x of [ox - 5, ox + ow + 2]) { p.rect(x, -26, 3, Hh + 24, t[1]); p.vl(x, -26, Hh + 24, t[2]); }
      p.rect(ox - 6, -20, ow + 12, 3, s.arch === 'hide' ? R.copper[1] : R.sandy[2]); p.hl(ox - 6, -20, ow + 12, s.arch === 'hide' ? R.copper[2] : R.sandy[3]);
      if (s.arch === 'hide') { for (const x of [ox - 5, ox + ow + 2]) { p.line(x - 2, -30, x + 1, -26, P.bone); p.line(x + 4, -30, x + 2, -26, P.bone); } }
      else for (let xx = ox - 6; xx < ox + ow + 6; xx += 2) p.px(xx, -21, R.sandy[3]);
    } else if (s.arch === 'bough') {
      for (const x of [ox - 7, ox + ow + 1]) { p.box(x, -18, 6, Hh + 16, R.wood); p.vl(x + 2, -18, Hh + 16, R.wood[0]); }
      p.ellipse(W / 2, -18, ow / 2 + 10, 10, t[1]); p.ditherIn(W / 2, -18, ow / 2 + 10, 10, -28, 10, t[2], 6); p.ellipse(W / 2, -12, ow / 2 + 1, 6, P.night);
    } else {
      for (const x of [ox - 9, ox + ow + 1]) { p.box(x, -22, 8, Hh + 20, b); for (let yy = -18; yy < Hh - 2; yy += 4) p.hl(x + 1, yy, 6, b[0]); }
      p.box(ox - 2, -20, ow + 4, 10, b); p.hl(ox - 2, -20, ow + 4, b[3] || b[2]);
      if (s.arch === 'rune') for (let xx = ox; xx < ox + ow; xx += 3) { p.vl(xx, -17, 3, P.gold); p.px(xx + 1, -16, P.gold); }
      else if (s.arch === 'studded') for (let xx = ox; xx < ox + ow; xx += 3) p.px(xx, -15, t[3]);
      else if (s.arch === 'brick') for (let yy = -18; yy < -10; yy += 2) p.hl(ox - 2, yy, ow + 4, b[0]);
      else if (s.arch === 'lantern') { light(p, 'cluster', W >> 1, -28); }
      else if (s.arch === 'cloister') { p.ellipse(W / 2, -16, ow / 2 - 2, 3, P.night); p.ring(W >> 1, -16, 2, P.slate1); }
      else if (s.arch === 'round') p.ellipse(W / 2, -15, ow / 2 + 1, 5, P.moss2);
      else { p.rect(ox - 2, -21, ow + 4, 2, t[1]); sigil(p, pp, W >> 1, -15, s.sigil); }
      // crenels or caps on the towers
      for (const x of [ox - 9, ox + ow + 1]) {
        if (s.arch === 'round') p.ellipse(x + 4, -22, 5, 3, P.moss2);
        else if (s.arch === 'cloister') { p.rect(x + 1, -26, 6, 4, b[2]); p.px(x + 4, -28, P.slate1); }
        else for (let xx = x; xx < x + 8; xx += 3) p.rect(xx, -25, 2, 3, b[1]);
      }
    }
    // the opening and its double leaf
    p.rect(ox, oy, ow, oh, P.night);
    const lf = s.arch === 'hide' ? R.copper : s.arch === 'reed' ? R.sandy : s.arch === 'studded' ? R.cold : R.darkwood;
    p.rect(ox + 1, oy + 1, (ow >> 1) - 1, oh - 1, lf[1]); p.rect(ox + (ow >> 1) + 1, oy + 1, (ow >> 1) - 2, oh - 1, lf[1]);
    for (let yy = oy + 3; yy < oy + oh; yy += 4) { p.hl(ox + 1, yy, ow - 2, s.arch === 'studded' ? t[2] : lf[0]); }
    p.vl(ox + (ow >> 1), oy, oh, lf[0]); p.px(ox + (ow >> 1) - 2, oy + (oh >> 1), P.gold); p.px(ox + (ow >> 1) + 2, oy + (oh >> 1), P.gold);
    if (s.light === 'firebowl' || s.light === 'brazier') { light(p, s.light, ox - 5, -32); light(p, s.light, ox + ow + 5, -32); }
  },
  // The door frame (1 x 1): a door opening with the people's frame and lintel.
  'cs.door'(p, o) {
    const s = specOf(o), pp = peopleOf(o), Hh = o.H, w = 8, x = 4, y = Hh - 13;
    if (s.arch !== 'round') { p.rect(0, -12, o.W, Hh + 12, s.body[1]); p.hl(0, -12, o.W, s.body[2]); }
    else { p.ellipse(8, 2, 9, 10, s.body[1]); p.rect(0, 2, 16, Hh - 2, s.body[1]); p.ellipse(8, -6, 8, 3, P.moss2); }
    opening(p, s.arch, x, y, w, 12, s);
    frame(p, s, pp, x, y, w, 12);
    if (s.arch === 'square' || s.arch === 'rune') sigil(p, pp, 8, y - 3, s.sigil);
  },
  // The stall (2 x 1): a counter with goods and a roof by people (stripes, leaves, slabs, brass, turf tunnel, reeds,
  // a hide awning, hanging lanterns, tiles, slates).
  'cs.stall'(p, o) {
    const s = specOf(o), pp = peopleOf(o), W = o.W, Hh = o.H, t = s.trim;
    if (s.roof === 'turf') { // the Murrow tunnel stall: an earth mound with the counter set into its mouth
      p.ellipse(W / 2, 0, W / 2, 14, R.earth[1]); p.ellipse(W / 2, -2, W / 2 - 1, 12, R.earth[2]); p.ditherIn(W / 2, 0, W / 2, 14, -14, 6, P.moss2, 10); p.hl(W / 2 - 4, -13, 8, P.moss3);
      p.ellipse(W / 2, 4, W / 2 - 6, 9, P.night); p.rect(6, 4, W - 12, Hh - 4, P.night);
    } else {
      for (const x of [2, W - 4]) p.rect(x, -10, 2, Hh + 8, t[1]);
      const rt = -16, rh = 8;
      switch (s.roof) {
        case 'stripe': for (let xx = 0; xx < W; xx += 4) p.rect(xx, rt, 4, rh, (xx >> 2) & 1 ? P.bone : s.cloth[1]); for (let xx = 0; xx < W; xx += 4) p.rect(xx + 1, rt + rh, 2, 2, (xx >> 2) & 1 ? P.bone : s.cloth[1]); break;
        case 'leaf': p.ellipse(W / 2, rt + 4, W / 2 + 1, 6, R.grass[1]); p.ditherIn(W / 2, rt + 4, W / 2 + 1, 6, rt - 2, 8, R.grass[3], 6); for (let xx = 2; xx < W; xx += 5) p.px(xx, rt + 9, R.grass[2]); break;
        case 'slab': p.box(-1, rt + 1, W + 2, 6, R.granite); for (let xx = 4; xx < W; xx += 8) p.vl(xx, rt + 2, 4, R.granite[0]); p.hl(1, rt + 3, W - 2, P.gold); break;
        case 'brass': p.box(-1, rt + 1, W + 2, 5, R.gold); for (let xx = 2; xx < W; xx += 4) p.px(xx, rt + 3, P.flame); p.rect(0, rt + 6, W, 2, R.cold[1]); break;
        case 'reed': for (let k = 0; k < rh; k++) p.hl(k - 1, rt + k, W + 2 - k * 0, R.sandy[k < 2 ? 3 : 2]); for (let xx = 0; xx < W; xx += 2) p.vl(xx, rt + 2, rh - 1, R.sandy[1]); p.hl(-1, rt + rh, W + 2, R.sandy[0]); break;
        case 'hide': p.line(0, rt + 2, W - 1, rt + 6, R.copper[2]); p.rect(0, rt + 3, W, 5, R.copper[1]); for (let xx = 0; xx < W; xx += 6) p.vl(xx, rt + 3, 6, R.copper[0]); p.line(-2, rt - 2, 2, rt + 2, P.bone); p.line(W + 1, rt - 2, W - 3, rt + 2, P.bone); break;
        case 'lanterns': p.box(-1, rt + 1, W + 2, 4, R.plum); for (let xx = 3; xx < W - 2; xx += 7) { p.vl(xx + 1, rt + 5, 2, P.slate2); p.rect(xx, rt + 7, 3, 3, P.plum1); p.px(xx + 1, rt + 8, P.flame); } break;
        case 'tile': for (let yy = rt + 1; yy < rt + rh; yy += 2) for (let xx = (yy & 2) ? 0 : 2; xx < W; xx += 4) p.rect(xx, yy, 3, 2, R.rust[1 + ((xx >> 2) & 1)]); p.hl(-1, rt, W + 2, R.rust[3]); p.hl(-1, rt + rh, W + 2, R.rust[0]); break;
        default: p.box(-1, rt + 1, W + 2, 7, R.slate); for (let yy = rt + 3; yy < rt + 8; yy += 2) p.hl(0, yy, W, R.slate[0]); break; // slate
      }
    }
    // the counter and its goods
    const cy = Hh - 7;
    p.box(1, cy, W - 2, 6, s.roof === 'slab' || s.roof === 'slate' ? R.granite : s.roof === 'turf' ? R.wood : R.darkwood);
    const goods = [P.danger, P.gold, P.moss3, P.tan, P.shallow, P.bone];
    for (let xx = 4, k = 0; xx < W - 4; xx += 4, k++) p.rect(xx, cy - 2, 3, 2, goods[(k + STYLE_PEOPLES.indexOf(pp)) % goods.length]);
  },
  // The wall (2 x 1): a street facade in the people's material with a window and a cornice.
  'cs.wall'(p, o) {
    const s = specOf(o), pp = peopleOf(o), W = o.W, Hh = o.H;
    courses(p, s, 0, -18, W, Hh + 18);
    // a window by arch kind
    const wx = (W >> 1) - 3, wy = -10;
    if (s.arch === 'round') { p.disc(W >> 1, wy + 3, 3, P.night); p.px(W >> 1, wy + 3, P.gold); p.ring(W >> 1, wy + 3, 4, R.wood[2]); }
    else if (s.wall !== 'niche' && s.wall !== 'arcade') { p.rect(wx, wy, 6, 6, P.night); p.px(wx + 2, wy + 2, P.gold); p.hl(wx - 1, wy + 6, 8, s.trim[1]); if (s.arch === 'rune') for (let xx = wx; xx < wx + 6; xx += 2) p.px(xx, wy - 2, P.gold); }
    // a cornice
    if (s.roof === 'reed' || s.roof === 'leaf' || s.roof === 'turf') { for (let xx = -1; xx < W + 1; xx += 2) p.vl(xx, -21, 3, s.roof === 'reed' ? R.sandy[2] : P.moss2); }
    else p.rect(-1, -20, W + 2, 2, s.trim[1]);
    if (pp === 'emberkin') light(p, 'firebowl', W - 6, -27);
  },
  // The street light (1 x 1) on its post or stand.
  'cs.lamp'(p, o) {
    const s = specOf(o), Hh = o.H, t = s.trim;
    if (s.light === 'firebowl' || s.light === 'brazier' || s.light === 'grate') { // a stand at chest height
      p.rect(6, -4, 4, Hh + 2, t[1]); p.vl(6, -4, Hh + 2, t[2]); p.rect(4, Hh - 3, 8, 2, t[0]);
      light(p, s.light, 8, -10);
      return;
    }
    if (s.light === 'floatlamp') { p.ellipse(8, Hh - 4, 7, 3, P.water); p.hl(3, Hh - 5, 10, P.shallow); light(p, 'floatlamp', 8, Hh - 12); p.vl(13, -12, Hh + 6, t[1]); return; }
    p.vl(7, -14, Hh + 12, t[1]); p.vl(8, -14, Hh + 12, t[0]); p.rect(5, Hh - 3, 6, 2, t[0]);
    p.hl(7, -14, 5, t[1]); p.px(11, -13, t[0]);
    light(p, s.light, 11, -12);
  },
};
