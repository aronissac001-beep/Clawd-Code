// The shared pixel-art palette (owner D; docs/ART-STYLE.md). Every art function in js/engine/art/*
// and js/engine/render/* takes its colours from here: 33 colours in named ramps (dark to light),
// warm firelight and ember accents, cool greys and blue-greys for rock and the Hollow, muted greens
// and browns for the surface, and a few signal colours (danger red, magic teal, Hollow violet).
// W2.5 (the world map and the biome ground sets) adds three: rose (heather), frost (rime, salt crust)
// and leaf (blue-green conifers, sea glass): 37 of the 38 G19 allows.
// Material tints (js/data/materials.js `tint`) map to a 3-4 shade ramp of these colours (rampOf).
//
// Pure data and small helpers: no DOM, no canvas, nothing allocated per call at runtime.
//   PAL                 name -> '#rrggbb' (the 37 colours)
//   PAL_LIST            the colours in palette order (docs and the contact sheet swatch)
//   RAMP                ramp name -> [dark, ..., light] (3-4 colours each)
//   STONE_RAMP          stone id -> 4-shade ramp + accent (motif and fleck colours)
//   ORE_PX              ore id -> [dark, mid, glint] (1-2 px sparkles on rock)
//   rampOf(mat, fam)    a material id (wood, granite, copper ...) -> its ramp; unknown: by family
//   BAYER4              the 4 x 4 ordered-dither threshold matrix (values 0-15)
//   dith(x, y, level)   true when pixel (x, y) is on at dither level 0-16 (0 none, 16 all)
//   rgbOf(hex)          [r, g, b] (cached)
//   GRADE_LOOKS         the day colour grade (W5.3; EMBERCROWN-WORLD.md 6.5): the open-sky looks of the
//                       darkness texture, mixed from the palette toward ink (render/atmos.js picks one)

export const PAL = Object.freeze({
  // cool neutrals: outlines, night, rock, the Hollow
  ink: '#15131c', night: '#22202e', slate0: '#2e2e40', slate1: '#474960', slate2: '#6b6e86', slate3: '#9599ab', mist: '#c9cbd4', bone: '#f1ead8',
  // warm greys (granite, limestone, mortar)
  stone0: '#594f47', stone1: '#8a7e6f',
  // earth and wood
  umber0: '#2f2019', umber1: '#4d3226', umber2: '#714a32', umber3: '#9a6a42', tan: '#c08f56', sand: '#e0bb80', peach: '#f0c9a4',
  // firelight and ember
  ember0: '#6e2419', ember1: '#b23f26', orange: '#e8762e', gold: '#f4b13c', flame: '#ffe07a',
  // surface greens
  moss0: '#1f2e1f', moss1: '#34492c', moss2: '#557038', moss3: '#86a04c',
  // water
  deep: '#1b2c48', water: '#2d5878', shallow: '#4f8aa6',
  // cloth and duskstone
  plum0: '#3e2a48', plum1: '#74466e',
  // signals
  danger: '#dc3a3a', teal: '#3cc8b4', violet: '#a48cf0',
  // W2.5 biome colours: heather, rime and salt, conifer
  rose: '#a85a78', frost: '#dce8ee', leaf: '#2f5a4e',
});
export const PAL_LIST = Object.freeze(Object.keys(PAL));

const P = PAL;
/** Ramps, dark to light. */
export const RAMP = Object.freeze({
  slate: Object.freeze([P.slate0, P.slate1, P.slate2, P.slate3]),
  cold: Object.freeze([P.night, P.slate0, P.slate1, P.slate2]),
  pale: Object.freeze([P.slate3, P.mist, P.bone, P.bone]),
  warmgrey: Object.freeze([P.stone0, P.stone1, P.mist, P.bone]),
  granite: Object.freeze([P.slate1, P.stone0, P.stone1, P.slate3]),
  wood: Object.freeze([P.umber1, P.umber2, P.umber3, P.tan]),
  darkwood: Object.freeze([P.umber0, P.umber1, P.umber2, P.umber3]),
  earth: Object.freeze([P.umber0, P.umber1, P.umber2, P.umber3]),
  sandy: Object.freeze([P.umber2, P.umber3, P.tan, P.sand]),
  skin: Object.freeze([P.umber2, P.umber3, P.tan, P.peach]),
  fire: Object.freeze([P.ember1, P.orange, P.gold, P.flame]),
  ember: Object.freeze([P.ember0, P.ember1, P.orange, P.gold]),
  grass: Object.freeze([P.moss0, P.moss1, P.moss2, P.moss3]),
  water: Object.freeze([P.deep, P.water, P.shallow, P.mist]),
  plum: Object.freeze([P.night, P.plum0, P.plum1, P.violet]),
  copper: Object.freeze([P.ember0, P.umber3, P.orange, P.sand]),
  tin: Object.freeze([P.slate1, P.slate3, P.mist, P.bone]),
  iron: Object.freeze([P.slate0, P.slate1, P.slate2, P.slate3]),
  steel: Object.freeze([P.slate1, P.slate2, P.mist, P.bone]),
  gold: Object.freeze([P.umber2, P.tan, P.gold, P.flame]),
  hollow: Object.freeze([P.ink, P.slate0, P.slate1, P.slate2]),
  teal: Object.freeze([P.deep, P.water, P.teal, P.mist]),
  red: Object.freeze([P.ember0, P.ember1, P.danger, P.orange]),
  // W2.5 biome ramps (world map and the hold's ground sets)
  heather: Object.freeze([P.plum0, P.plum1, P.rose, P.peach]),
  rime: Object.freeze([P.slate2, P.slate3, P.frost, P.bone]),
  pine: Object.freeze([P.moss0, P.leaf, P.moss2, P.teal]),
  rust: Object.freeze([P.ember0, P.umber2, P.ember1, P.tan]),
  peat: Object.freeze([P.umber0, P.umber1, P.moss1, P.umber2]),
});

/**
 * Stones (L.mat order of worldgen STONES): ramp [r0 dark .. r3 light], fleck (motif accent) and the
 * motif the rock painter draws. unknown: rock not yet seen (dim, no motif).
 */
export const STONE_RAMP = Object.freeze({
  sandstone: { r: RAMP.sandy, fleck: P.sand, motif: 'strata' },
  limestone: { r: RAMP.warmgrey, fleck: P.bone, motif: 'fossil' },
  granite: { r: RAMP.granite, fleck: P.tan, motif: 'speckle' },
  slate: { r: RAMP.slate, fleck: P.slate3, motif: 'cleave' },
  basalt: { r: RAMP.cold, fleck: P.slate2, motif: 'column' },
  marble: { r: RAMP.pale, fleck: P.slate2, motif: 'vein' },
  duskstone: { r: RAMP.plum, fleck: P.violet, motif: 'glint' },
  unknown: { r: Object.freeze([P.ink, P.night, P.slate0, P.slate1]), fleck: P.slate0, motif: 'none' },
});
/** Ore glints: [dark, body, sparkle]. Coal is matt black with a pale sheen. */
export const ORE_PX = Object.freeze({
  coal: [P.ink, P.night, P.slate3], copper: [P.ember0, P.orange, P.flame], tin: [P.slate2, P.mist, P.bone], iron: [P.ember0, P.ember1, P.sand],
  silver: [P.slate2, P.mist, P.bone], gold: [P.umber3, P.gold, P.flame], lumenite: [P.water, P.teal, P.bone], clay: [P.umber2, P.tan, P.sand],
  amber: [P.umber3, P.gold, P.flame], garnet: [P.ember0, P.danger, P.peach], sapphire: [P.deep, P.shallow, P.mist], emerald: [P.moss1, P.teal, P.bone],
  ruby: [P.ember0, P.danger, P.peach], heartstone: [P.ember1, P.orange, P.flame],
});

/** v0.9.8 ore and gem looks (ground.js oreCanvas): x outline, b body, h highlight, t accent. Each deposit also has its own
 *  SHAPE there (lumps, nuggets, crystals, bands, wires, dust, stars, drops ...), so no two read apart by hue alone. The
 *  body colour is the Ores overlay tint and the key card's swatch. */
export const ORE_KEY = Object.freeze({
  coal: Object.freeze({ x: P.ink, b: P.night, h: P.slate3, t: P.bone }),
  copper: Object.freeze({ x: P.ember0, b: P.orange, h: P.flame, t: P.teal }),
  tin: Object.freeze({ x: P.slate0, b: P.mist, h: P.bone, t: P.slate2 }),
  iron: Object.freeze({ x: P.ember0, b: P.ember1, h: P.tan, t: P.umber2 }),
  silver: Object.freeze({ x: P.slate0, b: P.mist, h: P.bone, t: P.frost }),
  gold: Object.freeze({ x: P.umber1, b: P.gold, h: P.flame, t: P.gold }),
  lumenite: Object.freeze({ x: P.deep, b: P.teal, h: P.bone, t: P.teal }),
  clay: Object.freeze({ x: P.umber2, b: P.tan, h: P.sand, t: P.umber3 }),
  amber: Object.freeze({ x: P.umber1, b: P.orange, h: P.gold, t: P.flame }),
  garnet: Object.freeze({ x: P.ink, b: P.ember1, h: P.danger, t: P.peach }),
  sapphire: Object.freeze({ x: P.ink, b: P.shallow, h: P.mist, t: P.deep }),
  emerald: Object.freeze({ x: P.ink, b: P.moss2, h: P.moss3, t: P.leaf }),
  ruby: Object.freeze({ x: P.ink, b: P.danger, h: P.peach, t: P.ember1 }),
  heartstone: Object.freeze({ x: P.plum0, b: P.rose, h: P.flame, t: P.peach }),
});

/** Ramps of the materials in js/data/materials.js (by id); others fall back by family. */
const MAT_RAMP = {
  wood: RAMP.wood, sandstone: RAMP.sandy, limestone: RAMP.warmgrey, granite: RAMP.granite, slate: RAMP.slate,
  basalt: RAMP.cold, marble: RAMP.pale, duskstone: RAMP.plum, copper: RAMP.copper, tin: RAMP.tin, iron: RAMP.iron, steel: RAMP.steel, emberiron: RAMP.ember,
  silver: RAMP.tin, gold: RAMP.gold, bronze: RAMP.copper,
};
/** The ramp of a material id; unknown ids use the family default (wood, stone: granite, metal: iron). */
export function rampOf(mat, fam = 'wood') {
  if (mat && MAT_RAMP[mat]) return MAT_RAMP[mat];
  return fam === 'stone' ? RAMP.granite : fam === 'metal' ? RAMP.iron : RAMP.wood;
}

/** The 4 x 4 Bayer matrix (ordered dither thresholds 0-15). */
export const BAYER4 = Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);
/** Ordered dither: is pixel (x, y) on at level 0-16? (absolute coordinates keep patterns stable across tiles). */
export const dith = (x, y, level) => BAYER4[((y & 3) << 2) | (x & 3)] < level;

const RGB = new Map();
/** [r, g, b] of a '#rrggbb' colour (cached). */
export function rgbOf(hex) {
  let v = RGB.get(hex);
  if (!v) { const n = parseInt(hex.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; RGB.set(hex, v); }
  return v;
}
/** 'rgba(...)' of a palette colour at alpha a (cached by the caller where it matters). */
export function rgba(hex, a) { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${a})`; }

// ---- Kindled (the ground, rock, wall, water and leaf ramps; ground.js, trees.js, terrain.js, light.js) -------------------
// Shade leans violet, light leans yellow. Order of brightness: rock tops darkest, then floors, then the lit faces of walls;
// furniture, goods and people (their own modules) stand above them. Ground ramps run [shade, body, light, mark].
const F4 = (...a) => Object.freeze(a);
export const KIN = Object.freeze({
  // solid rock seen from above: [low, top, high] and the face toward the viewer [joint, shade, body, light], rim = its lit edge
  rock: Object.freeze({
    sandstone: Object.freeze({ top: F4('#4e3431', '#67483e', '#6c4b42'), face: F4('#291c24', '#754a37', '#996644', '#c28d58'), rim: '#cfa371' }),
    limestone: Object.freeze({ top: F4('#40383e', '#5d5458', '#62585d'), face: F4('#26212a', '#625652', '#8b7d71', '#c4bdb8'), rim: '#d3c8b6' }),
    granite: Object.freeze({ top: F4('#35334b', '#423941', '#463d47'), face: F4('#201b2a', '#4d495d', '#615555', '#908179'), rim: '#918c9b' }),
    slate: Object.freeze({ top: F4('#33334c', '#4a4a65', '#4e4d6a'), face: F4('#1d1a2a', '#46455e', '#64647f', '#9091a6'), rim: '#898aa0' }),
    basalt: Object.freeze({ top: F4('#242336', '#35344c', '#393851'), face: F4('#191625', '#312e46', '#474662', '#6b6a87'), rim: '#666684' }),
    marble: Object.freeze({ top: F4('#626277', '#828091', '#868496'), face: F4('#2e2937', '#9190a1', '#bdbbc3', '#e9e0d2'), rim: '#dfd6cb' }),
    duskstone: Object.freeze({ top: F4('#31213f', '#523358', '#56365d'), face: F4('#23182f', '#493057', '#744876', '#a682d4'), rim: '#9e7cd0' }),
    unknown: Object.freeze({ top: F4('#171321', '#201d2e', '#221e31'), face: F4('#16131d', '#221f30', '#2e2c40', '#43425a'), rim: '#333046' }),
  }),
  // floors: planks are [seam, dark board, board, light board, edge light]; slabs [joint, dark slab, slab, light slab, edge light]
  plank: F4('#4a2e29', '#774e37', '#84583e', '#8e6144', '#a3754e'),
  slab: F4('#3f3e56', '#534951', '#695f64', '#766b6f', '#818098'),
  brickfloor: F4('#3d2623', '#76352a', '#873c2b', '#9d4331', '#946245'),
  // mined floor: soft earth [shade, body, light, pebble], tinted by the stone it was cut from (ground.js)
  earth: F4('#46383b', '#574744', '#65544e', '#847065'),
  grass: F4('#446139', '#4f6f3d', '#5a7b42', '#7e9c4d'),
  meadow: F4('#5e7f43', '#73934b', '#81a054', '#a2b866'),
  moss: F4('#273c2c', '#375135', '#436039', '#5b7940'),
  marsh: F4('#283e2c', '#375136', '#425e39', '#839b50'),
  dirt: F4('#52372f', '#6d4a38', '#7e5840', '#ae8458'),
  rich: F4('#372625', '#4d342e', '#5d3f34', '#8b6246'),
  sand: F4('#ba8d5b', '#d3ae78', '#ddb885', '#eac79e'),
  tilled: F4('#352423', '#4f352e', '#6b4938', '#8d6445'),
  ice: F4('#8aa3ba', '#a8c1d1', '#c0d5de', '#edece2'),
  // what lies over the ground: snow, and the leaves under a wood in Ashfall
  snow: F4('#c0c9d6', '#ced6df', '#d7dee5', '#ece9e2'),
  litter: F4('#6a4431', '#7d5137', '#8d5c3c', '#c4863f'),
  shallow: F4('#285b78', '#2d6582', '#397691', '#b2cdd1'),
  deep: F4('#1a3653', '#1e3e5c', '#254a6b', '#4f8ea7'),
  // earth edge dark, light, foam, water shade
  bank: F4('#452e2b', '#98704d', '#bcd1d3', '#193451'),
  // crowns by season: [gap between clumps, shade, body, light]
  leaf: F4('#22382b', '#365534', '#567a3d', '#89a84e'),
  leafSpring: F4('#2c5040', '#467a45', '#6c9e4b', '#a4c45f'),
  leafAutumn: F4('#5a2c2c', '#93452f', '#c26c35', '#e6a24a'),
  leafGold: F4('#66412c', '#a26a32', '#cf9540', '#efc566'),
  conifer: F4('#172128', '#254547', '#33604d', '#597d45'),
  yew: F4('#182f36', '#22453f', '#305c47', '#4d7d50'),
  // the soft shadow at the foot of a wall
  shade: '#140c24',
});

// ---- The colour grade (W5.3; EMBERCROWN-WORLD.md 6.5) ----------------------------------------------------
// The open-sky colour of the darkness texture (render/light.js) through the day. A look is
// { id, rgb, amb, floor }: rgb the darkness colour over open sky (a palette colour mixed toward ink, so
// the tint never lifts the shadows), amb the sky level 0-3 it stands for (alpha from light.js DARK_ALPHA),
// floor the least darkness alpha over open sky (a band value of light.js LIGHT_BANDS, so the tint is flat,
// not dithered). render/atmos.js gradeOf picks the look from the hour, the season and the cloud; the look
// index is the light texture's rebuild key, so the grade costs nothing per frame.
const mixInk = (hex, k) => { const a = rgbOf(hex), b = rgbOf(P.ink); return Object.freeze([0, 1, 2].map((j) => Math.round(a[j] * (1 - k) + b[j] * k))); };
export const GRADE_LOOKS = Object.freeze([
  Object.freeze({ id: 'night', rgb: Object.freeze([10, 12, 34]), amb: 0.85, floor: 0 }),   // night blue (the darkness colour before W5.3)
  Object.freeze({ id: 'predawn', rgb: mixInk(P.plum0, 0.35), amb: 1.25, floor: 0 }),        // pre-dawn violet
  Object.freeze({ id: 'dawn', rgb: mixInk(P.rose, 0.45), amb: 2, floor: 0 }),               // dawn rose
  Object.freeze({ id: 'day', rgb: Object.freeze([10, 12, 34]), amb: 3, floor: 0 }),         // morning and noon: no darkness
  Object.freeze({ id: 'golden', rgb: mixInk(P.orange, 0.2), amb: 3, floor: 50 }),           // golden hour (amber)
  Object.freeze({ id: 'dusk', rgb: mixInk(P.plum1, 0.45), amb: 2, floor: 0 }),              // dusk plum
  Object.freeze({ id: 'overcast', rgb: mixInk(P.slate1, 0.3), amb: 3, floor: 50 }),         // overcast day: slate
  Object.freeze({ id: 'gloom', rgb: mixInk(P.slate1, 0.45), amb: 2, floor: 0 }),            // dawn and dusk under cloud
]);
