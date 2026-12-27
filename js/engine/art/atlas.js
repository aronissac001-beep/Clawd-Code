// World map art (owner D; EMBERCROWN-WORLD.md 7.2 item 3, docs/ART-STYLE.md 12): the colours, glyphs and
// icons the world map atlas is baked from. C's js/engine/render/atlas.js does the baking and drawing.
// Pure data plus small cached canvases built on first use (nothing map-sized at import):
//   ATLAS_BIOME           realm biome id -> { r: [dark, mid, light, top], glyphs: [kind...], dens: 0-16 }
//   GLYPHS / GLYPH_KINDS  8 x 8 biome glyphs (tree clumps, pines, peaks, hills, dunes, reeds, waves, ...)
//   glyphSheet()          one canvas holding every glyph: { canvas, at: { kind: x } } (8 px apart, row 0)
//   SITE_KINDS            site icon kinds by size class; siteIcon(kind, tincture) -> an 18 x 18 canvas
//                         (16 x 16 one-bit bits in the tincture, a 1 px ink outline)
//   TINCTURES             civ border and icon colours (dotted heraldry tinctures), civ id -> TINCTURES[id % n]
//   ATLAS_LAYERS          the 10 map layers of 8.3 (Atlas, Elevation, ... Rock): field, kind, colour stops
//                         (palette names, dark-to-light or categorical) and the value range, for the bake
//                         and for the UI's 14 px legend strip
//   cloudTile(), CLOUD_ALPHA   a 64 x 64 tileable ink blob mask for the drifting cloud shadows, and its alpha
//   CITY_GLYPHS, cityMark(kind), CITY_ROAD_ART, CITY_ART   the city's marks on the World map (C7.8): districts, the
//                         capital, strongholds, seen hosts, cut roads; road kinds; the city edge, live corners, carts
//   atlasArtSamples(doc)  contact-sheet figures: every biome ground set, glyph, site icon and layer ramp
//   ATLAS_WATER           the map's water: [deep, body, shallow, foam]
//   duskOf(hex)           a colour in the shade of a hill (the data layers' relief)
// The land, the water and the glyphs wear the colours the hold's own ground is drawn in (ground.js, kindled.js), so a
// region looks on the map as it will under your feet; the data layers and the marks use palette names.
import { PAL, KIN } from './palette.js';
import { KPAL } from './kindled.js';
import { mix } from './walls.js';
import { REALM_BIOMES } from '../../data/realm/biomes.js';
import { GROUND_SET_IDS, groundSetTerrains, paintSurfaceTile, setBiomePalettes, terrainColour } from './ground.js';
import { TER, W as MW } from '../../game/core/grid.js';

setBiomePalettes(REALM_BIOMES); // a numeric s.realm.embark.biome resolves to its ground set

const P = PAL, K = KPAL;
/** A colour in the shade of a hill. */
export const duskOf = (c) => mix(c, P.ink, 0.22);
/** A ramp round a ground colour: two steps of shade, the ground itself, and a lit slope (hi: the ground that grows there). */
const land = (c, hi = null) => [mix(c, P.ink, 0.38), duskOf(c), c, hi || mix(c, K.bone, 0.16)];
const G = (name, set) => terrainColour(TER[name], set);
/** The map's water: deep, body, shallow and the foam along a coast. */
export const ATLAS_WATER = Object.freeze([mix(G('DEEP'), P.ink, 0.25), G('DEEP'), G('SHALLOW'), mix(G('SHALLOW'), K.bone, 0.62)]);
/** Map colours of each realm biome: r is the 4-step ramp the hillshade walks (dark to light); flat land is r[2]. */
export const ATLAS_BIOME = Object.freeze({
  sea: { r: ATLAS_WATER, glyphs: ['wave'], dens: 1 },
  peak: { r: [K.slate1, K.slate2, KIN.snow[0], KIN.snow[3]], glyphs: ['peak', 'peak2'], dens: 16 },
  greenvale: { r: land(G('GRASS'), G('MEADOW')), glyphs: ['tree', 'hill'], dens: 5 },
  elderwood: { r: land(mix(K.moss1, K.moss0, 0.45), G('GRASS')), glyphs: ['tree', 'tree2'], dens: 13 },
  ruins: { r: land(mix(G('GRASS'), K.slate1, 0.8)), glyphs: ['ruin', 'tree'], dens: 6 },
  ashlands: { r: land(mix(K.slate0, K.umber0, 0.4)), glyphs: ['cinder'], dens: 6 },
  fen: { r: land(G('GRASS', 'fen'), G('MEADOW', 'fen')), glyphs: ['reed'], dens: 8 },
  moor: { r: land(mix(G('GRASS', 'moor'), G('MEADOW', 'moor'), 0.65), G('MEADOW', 'moor')), glyphs: ['heather', 'hill'], dens: 7 },
  taiga: { r: land(G('GRASS', 'taiga'), G('MEADOW', 'taiga')), glyphs: ['pine', 'pine2'], dens: 12 },
  tundra: { r: land(G('MEADOW', 'tundra')), glyphs: ['rime'], dens: 5 },
  saltflat: { r: land(mix(G('GRASS', 'saltflat'), G('SAND', 'saltflat'), 0.6)), glyphs: ['crack', 'dune'], dens: 5 },
  redscar: { r: land(G('DIRT', 'redscar'), G('SAND', 'redscar')), glyphs: ['mesa'], dens: 6 },
  shore: { r: land(G('SAND', 'shore')), glyphs: ['dune'], dens: 3 },
  highcrag: { r: land(mix(G('DIRT', 'highcrag'), K.stone1, 0.4), G('MEADOW', 'highcrag')), glyphs: ['crag', 'peak2'], dens: 8 },
});
/** The colours of a realm biome index (unknown: greenvale). */
export const biomeArt = (b) => ATLAS_BIOME[(REALM_BIOMES[b] || REALM_BIOMES[2]).id] || ATLAS_BIOME.greenvale;

// ---- glyphs: 8 x 8, '.' clear, other characters index the glyph's colour map -------------------------
export const GLYPHS = Object.freeze({
  tree: { c: { o: K.moss0, d: K.moss1, m: K.moss2, l: K.moss3, t: K.umber1 }, rows: ['..oo....', '.olmo...', 'olmmdo..', 'odmddo..', '.oddo...', '..to.oo.', '..t.olmo', '....odto'] },
  tree2: { c: { o: K.moss0, d: K.moss1, m: K.moss2, l: K.moss3, t: K.umber1 }, rows: ['...oo...', '..olmo..', '.olmmdo.', 'olmmmddo', 'odmmdddo', '.oddddo.', '...tt...', '...tt...'] },
  pine: { c: { o: K.moss0, d: K.leaf, m: K.moss1, l: K.moss2, t: K.umber1 }, rows: ['...o....', '..olo...', '.olmdo..', '..omo...', '.olmdo..', 'olmmddo.', '.ooooo..', '...t....'] },
  pine2: { c: { o: K.moss0, d: K.leaf, m: K.moss1, l: K.moss2, t: K.umber1 }, rows: ['.o...o..', 'olo.olo.', 'omo.omo.', 'olmoolmo', 'ommdommd', '.oo..oo.', '..t...t.', '........'] },
  peak: { c: { o: K.slate0, d: K.slate1, m: K.slate2, l: K.bone, s: K.mist }, rows: ['...o....', '..olo...', '..olso..', '.olmmdo.', '.ommmddo', 'olmmmddo', 'ommmdddo', 'oooooooo'] },
  peak2: { c: { o: K.slate0, d: K.slate1, m: K.slate2, l: K.mist }, rows: ['........', '....o...', '...olo..', '..olmdo.', '.olmmddo', 'olmmmddo', 'oooooooo', '........'] },
  hill: { c: { o: K.moss0, d: K.moss1, l: K.moss3 }, rows: ['........', '........', '........', '...ooo..', '..olldo.', '.olllddo', '.oooooo.', '........'] },
  dune: { c: { d: K.umber3, l: K.peach }, rows: ['........', '........', '..lll...', '.l...d..', 'l.....d.', '....lll.', '...l...d', '..l.....'] },
  reed: { c: { s: K.moss3, h: K.umber2, w: K.shallow }, rows: ['.h...h..', '.s.h.s..', '.s.s.s.h', 's..s.s.s', 's..s..ss', '.s.s..s.', 'wwwwwww.', '........'] },
  wave: { c: { l: K.shallow, f: K.mist }, rows: ['........', '........', '.ff.....', 'l..l....', '....ff..', '...l..l.', '........', '........'] },
  ruin: { c: { o: K.ink, d: K.slate1, l: K.slate3, v: K.violet }, rows: ['........', '.o......', 'olo..o..', 'odo.olo.', 'odooodo.', 'odldldo.', 'oooooooo', '..v.....'] },
  cinder: { c: { o: K.ink, d: K.slate0, m: K.stone0, e: K.ember1, f: K.orange }, rows: ['........', '...ef...', '...oo...', '..omdo..', '.ommddo.', 'ommmddo.', 'oooooooo', '........'] },
  heather: { c: { r: K.rose, p: K.plum1, d: K.plum0 }, rows: ['........', '.r...r..', 'rpr.rpr.', '.pd..pd.', '...r....', '..rpr...', '..dpd...', '........'] },
  crack: { c: { c: K.tan, w: K.bone }, rows: ['........', '.c...c..', '..c.c...', '...c..ww', '..c.c...', '.c...c..', 'c.....c.', '........'] },
  rime: { c: { w: K.bone, f: K.frost, s: K.slate2, g: K.moss3 }, rows: ['........', '..ff....', '.fwwf...', '.sffs.g.', '..ss..gg', '....ff..', '...fwwf.', '....ss..'] },
  mesa: { c: { o: K.ember0, b: K.ember1, t: K.tan, d: K.umber1 }, rows: ['........', '..tttt..', '.obbbbo.', '.otttto.', '.obbbbo.', 'odddddo.', 'oooooooo', '........'] },
  crag: { c: { o: K.slate0, d: K.slate1, l: K.slate3, g: K.moss2 }, rows: ['........', '..oo....', '.olldo..', '.oldddo.', 'olddddoo', 'oooooldo', 'g..gooooo'.slice(0, 8), '........'] },
});
export const GLYPH_KINDS = Object.freeze(Object.keys(GLYPHS));

let GSHEET = null;
/** Every glyph baked into one canvas, 8 px apart: { canvas, at: { kind: x } }. */
export function glyphSheet() {
  if (GSHEET) return GSHEET;
  const c = document.createElement('canvas'); c.width = GLYPH_KINDS.length * 8; c.height = 8;
  const g = c.getContext('2d'), at = {};
  GLYPH_KINDS.forEach((k, n) => {
    at[k] = n * 8;
    const G = GLYPHS[k];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const ch = G.rows[y][x], col = ch && G.c[ch]; if (col) { g.fillStyle = col; g.fillRect(n * 8 + x, y, 1, 1); } }
  });
  GSHEET = { canvas: c, at };
  return GSHEET;
}

// ---- site icons: 16 x 16 one-bit, by size class (hex rows, 4 digits a row) ---------------------------
export const SITE_KINDS = Object.freeze(['camp', 'hamlet', 'village', 'town', 'city', 'hold', 'tower', 'ruin', 'lair', 'grove', 'battlefield', 'pin']);
const ICON_BITS = Object.freeze({
  camp: '0000000000000100038007c00ee01c703c787c7cffff00000000000000000000',
  hamlet: '000000000000018003c007e00ff01ff80ff00db00db00f300f30000000000000',
  village: '000000000000180c3c1e7e3fff7f6e3f6e377e37763f763b0000000000000000',
  town: '000000002814381c3bdc3ffc3a5c3ffc3ffc3e7c3c3c3c3c3ffc000000000000',
  city: '000001002ba83bb83ab87ffe5ab47ffe7ffe7e7e7c3e7c3effff000000000000',
  hold: '00000000018003c007e00ff01e783c3c781e73ce67e666666666ffff00000000',
  tower: '0000000002a003e003e001c0014001c001c0014003e003e007f0000000000000',
  ruin: '00000000000010001800190019801588154c155c3ffc64c60000000000000000',
  lair: '000000000000000003c00ff01ff83c3c381c781e718e724effff000000000000',
  grove: '0000018003c037ec7bde7bdefdbf7bde33cc1188118811880000000000000000',
  battlefield: '00004002200410080810042002400180018002402c3418182424400200000000',
  pin: '000003c007e00c300c300c3007e003c003c00180018001800000000000000000',
});
const ICONS = new Map();
/** The icon of a site kind in a tincture: an 18 x 18 canvas (the 16 x 16 bits at +1, a 1 px ink outline). */
export function siteIcon(kind, tint = P.bone) {
  const key = kind + tint;
  let c = ICONS.get(key);
  if (c) return c;
  const hex = ICON_BITS[kind] || ICON_BITS.pin, on = (x, y) => x >= 0 && y >= 0 && x < 16 && y < 16 && ((parseInt(hex.slice(y * 4, y * 4 + 4), 16) >> (15 - x)) & 1) === 1;
  c = document.createElement('canvas'); c.width = 18; c.height = 18;
  const g = c.getContext('2d');
  g.fillStyle = P.ink;
  for (let y = -1; y <= 16; y++) for (let x = -1; x <= 16; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1);
  g.fillStyle = tint;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (on(x, y)) g.fillRect(x + 1, y + 1, 1, 1);
  ICONS.set(key, c);
  return c;
}
/** Civ tinctures (borders and site icons): civ id -> TINCTURES[id % TINCTURES.length]. */
export const TINCTURES = Object.freeze([P.danger, P.gold, P.teal, P.violet, P.bone, P.orange, P.shallow, P.rose, P.moss3, P.frost, P.ember1, P.plum1, P.sand]);

// ---- the 10 layers of 8.3 ------------------------------------------------------------------------------
// kind 'seq': value -> t in 0..1 over range, stops dark/low to high (clean bands, one stop each);
// 'cat': the stop of the value; 'atlas': the biome art. Ramps are colour-blind safe (8.9): temperature
// blue-orange, drainage purple-green, the rest single-hue with a steady lightness change.
export const ATLAS_LAYERS = Object.freeze([
  { id: 'atlas', kind: 'atlas' },
  { id: 'elev', field: 'elev', kind: 'seq', land: true, range: [0, 255], stops: ['moss1', 'moss2', 'moss3', 'tan', 'umber3', 'stone1', 'slate3', 'bone'] },
  { id: 'temp', field: 'temp', kind: 'seq', signed: true, range: [-25, 30], unit: 'C', stops: ['deep', 'water', 'shallow', 'frost', 'sand', 'gold', 'orange', 'ember1'] },
  { id: 'rain', field: 'rain', kind: 'seq', range: [0, 255], stops: ['sand', 'tan', 'moss3', 'moss2', 'leaf', 'water', 'deep'] },
  { id: 'drain', field: 'drain', kind: 'seq', range: [0, 255], stops: ['plum0', 'plum1', 'rose', 'peach', 'moss3', 'moss2', 'moss1'] },
  { id: 'ember', field: 'volc', kind: 'seq', range: [0, 255], stops: ['slate1', 'stone0', 'ember0', 'ember1', 'orange', 'gold', 'flame'] },
  { id: 'hollow', field: 'taint', kind: 'seq', range: [0, 255], stops: ['mist', 'slate3', 'violet', 'plum1', 'plum0', 'ink'] },
  { id: 'wild', field: 'wild', kind: 'seq', range: [0, 255], stops: ['sand', 'moss3', 'moss2', 'moss1', 'moss0'] },
  { id: 'peoples', field: 'owner', kind: 'cat', none: 'stone1', stops: TINCTURES.map((c) => Object.keys(P).find((k) => P[k] === c)) },
  { id: 'rock', field: 'geo', kind: 'cat', stops: ['sand', 'stone1', 'slate1', 'plum1', 'ember1'] },
]);
export const layerDef = (id) => ATLAS_LAYERS.find((l) => l.id === id) || ATLAS_LAYERS[0];

// ---- cloud shadows -----------------------------------------------------------------------------------
let CLOUD = null;
/**
 * A 64 x 64 tileable mask of solid ink blobs (the drifting cloud shadows). C draws it at 2 map px a cloud px
 * with a low alpha, so a shadow darkens the land under it by one even step and keeps the map's pixels crisp.
 */
export function cloudTile() {
  if (CLOUD) return CLOUD;
  const N = 64, c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d'); g.fillStyle = P.ink;
  // integer value noise on a 32 and a 16 px lattice (both wrap at 64)
  const h = (x, y) => { let v = (((x & 63) * 374761393) ^ ((y & 63) * 668265263) ^ 0x2545f491) | 0; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) % 256; };
  const vn = (x, y, s) => {
    const gx = Math.floor(x / s), gy = Math.floor(y / s), fx = (x - gx * s) / s, fy = (y - gy * s) / s;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), w = 64 / s;
    const a = h((gx % w) * s, (gy % w) * s), b = h(((gx + 1) % w) * s, (gy % w) * s), cc = h((gx % w) * s, ((gy + 1) % w) * s), d = h(((gx + 1) % w) * s, ((gy + 1) % w) * s);
    return (a + (b - a) * sx) + ((cc + (d - cc) * sx) - (a + (b - a) * sx)) * sy;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (vn(x, y, 32) * 0.7 + vn(x, y, 16) * 0.3 > 145) g.fillRect(x, y, 1, 1);
  CLOUD = c;
  return c;
}
/** The alpha C draws the cloud tile at (one even shade step; never a gradient). */
export const CLOUD_ALPHA = 0.16;

// ---- the city on the World map (C7.8; EMBERCROWN-CITY.md 4.1, 4.5, 4.8, 4.9) ---------------------------------------
// Our own marks, drawn by C's drawCity over the atlas: a district (a house cluster), the capital (a keep with a crown),
// a stronghold (a squat keep flying a banner, 2 frames), a seen host (a war banner on a pole) and a cut road (a cross).
// 10 x 10 character maps; '.' clear, other characters index CITY_MARK_COL. Every colour is a palette name.
export const CITY_GLYPHS = Object.freeze({
  district: ['..........', '....o.....', '...oro....', '..orrro.o.', '.owwwwooro', '.owdwwowwo', '.owwwwowdo', '.owdwdowwo', '.oooooooo.', '..........'],
  capital: ['..g.g.g...', '..ggggg...', '..ooooo...', '.owwwwwo..', '.owdwdwo..', '.owwwwwoo.', 'oowwdwwwwo', 'owwwdwwwdo', 'owwwdwwwwo', 'oooooooooo'],
  stronghold: ['.p........', '.pbbb.....', '.pbbbb....', '.pbbb.....', '.p........', 'opo.o.o.o.', 'owowowowo.', 'owwwwwwwo.', 'owwdddwwo.', 'ooooooooo.'],
  stronghold2: ['.p........', '.pbb......', '.pbbbb....', '.pbbbb....', '.p........', 'opo.o.o.o.', 'owowowowo.', 'owwwwwwwo.', 'owwdddwwo.', 'ooooooooo.'],
  host: ['.p........', '.phhhhh...', '.phhxhh...', '.phxxxh...', '.phhxhh...', '.phhhhh...', '.p.h.h....', '.p........', '.p........', 'ppp.......'],
  cut: ['xx......xx', 'xxx....xxx', '.xxx..xxx.', '..xxxxxx..', '...xxxx...', '...xxxx...', '..xxxxxx..', '.xxx..xxx.', 'xxx....xxx', 'xx......xx'],
});
export const CITY_MARK_COL = Object.freeze({
  district: { o: P.ink, w: P.sand, d: P.umber1, r: P.ember1 },
  capital: { o: P.ink, w: P.bone, d: P.slate1, g: P.gold },
  stronghold: { o: P.ink, w: P.stone1, d: P.slate0, p: P.umber1, b: P.teal },
  stronghold2: { o: P.ink, w: P.stone1, d: P.slate0, p: P.umber1, b: P.teal },
  host: { p: P.umber2, h: P.danger, x: P.flame },
  cut: { x: P.danger },
});
/** Road kinds on the World map: colour, width in map px, dash (on, off; off 0 is solid). Unknown kinds draw as track. */
export const CITY_ROAD_ART = Object.freeze({
  track: { c: P.umber3, w: 1, on: 2, off: 2 },
  road: { c: P.tan, w: 1, on: 1, off: 0 },
  paved: { c: P.stone1, w: 2, on: 1, off: 0 },
  tunnel: { c: P.slate2, w: 1, on: 3, off: 2 },
  cartway: { c: P.gold, w: 2, on: 1, off: 0 },
});
/** The city's edge (dotted bone around the union of its districts), the live district's corners, carts and alerts. */
export const CITY_ART = Object.freeze({ edge: P.bone, live: P.flame, liveDim: P.ember1, cart: P.bone, cartEdge: P.ink, cutRoad: P.danger, alert: P.danger });

const CMARKS = new Map();
/** A city mark baked at 1 px a cell with a 1 px ink outline where the glyph has none: a 12 x 12 canvas (cached). */
export function cityMark(kind) {
  let c = CMARKS.get(kind);
  if (c) return c;
  const rows = CITY_GLYPHS[kind] || CITY_GLYPHS.district, col = CITY_MARK_COL[kind] || CITY_MARK_COL.district, N = 10;
  const on = (x, y) => x >= 0 && y >= 0 && x < N && y < N && rows[y][x] !== '.';
  c = document.createElement('canvas'); c.width = N + 2; c.height = N + 2;
  const g = c.getContext('2d');
  g.fillStyle = P.ink;
  for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = rows[y][x]; if (k !== '.') { g.fillStyle = col[k] || P.ink; g.fillRect(x + 1, y + 1, 1, 1); } }
  CMARKS.set(kind, c);
  return c;
}
export const CITY_MARK_KINDS = Object.freeze(Object.keys(CITY_GLYPHS));

// ---- contact sheet -----------------------------------------------------------------------------------
const SAMPLE_ROWS = [
  [TER.GRASS, TER.GRASS, TER.MEADOW, TER.MEADOW, TER.DIRT, TER.DIRT, TER.RICH, TER.SAND, TER.SAND, TER.MARSH, TER.SHALLOW, TER.DEEP],
  [TER.GRASS, TER.MEADOW, TER.MEADOW, TER.DIRT, TER.DIRT, TER.RICH, TER.SAND, TER.SAND, TER.MARSH, TER.MARSH, TER.SHALLOW, TER.DEEP],
];
/** A strip of every soft terrain of a ground set (with its fringes), 12 x 2 tiles at native size: a canvas. */
export function groundSetSample(set, doc = document) {
  const c = doc.createElement('canvas'); c.width = 12 * 16; c.height = 2 * 16;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.scale(0.5, 0.5);
  const fake = { L: { terrain: new Uint8Array(MW * 2) }, realm: set === 'default' ? null : { embark: { biome: set } } };
  for (let y = 0; y < 2; y++) for (let x = 0; x < 12; x++) fake.L.terrain[y * MW + x] = SAMPLE_ROWS[y][x];
  for (let y = 0; y < 2; y++) for (let x = 0; x < 12; x++) paintSurfaceTile(g, fake, x, y, true);
  return c;
}
/** Contact-sheet figures: { figures, keys }: every ground set, the glyph sheet, site icons and layer ramps. */
export function atlasArtSamples(doc = document) {
  const figures = [], keys = [];
  const fig = (c, w, html) => { c.style.width = `${w}px`; c.style.imageRendering = 'pixelated'; const f = doc.createElement('figure'), cap = doc.createElement('figcaption'); cap.innerHTML = html; f.append(c, cap); figures.push(f); };
  for (const set of GROUND_SET_IDS) {
    const t = groundSetTerrains(set).length;
    fig(groundSetSample(set, doc), 12 * 16 * 3, `<b>ground.${set}</b> ${set === 'default' ? 'greenvale, elderwood, ruins, ashlands and holds with no world' : `${t} terrains repainted`}`);
    keys.push(`ground.${set}`);
  }
  { const gs = glyphSheet(), c = doc.createElement('canvas'); c.width = gs.canvas.width; c.height = 8; const g = c.getContext('2d'); g.fillStyle = P.sand; g.fillRect(0, 0, c.width, 8); g.drawImage(gs.canvas, 0, 0); fig(c, c.width * 4, `<b>atlas.glyphs</b> ${GLYPH_KINDS.join(', ')}`); keys.push('atlas.glyphs'); }
  { const c = doc.createElement('canvas'); c.width = SITE_KINDS.length * 20; c.height = 20; const g = c.getContext('2d'); g.fillStyle = P.moss2; g.fillRect(0, 0, c.width, 20); SITE_KINDS.forEach((k, n) => g.drawImage(siteIcon(k, TINCTURES[n % TINCTURES.length]), n * 20 + 1, 1)); fig(c, c.width * 3, `<b>atlas.sites</b> ${SITE_KINDS.join(', ')}`); keys.push('atlas.sites'); }
  for (const L of ATLAS_LAYERS) {
    if (!L.stops) continue;
    const c = doc.createElement('canvas'); c.width = L.stops.length * 8; c.height = 6; const g = c.getContext('2d');
    L.stops.forEach((s, n) => { g.fillStyle = P[s]; g.fillRect(n * 8, 0, 8, 6); });
    fig(c, c.width * 3, `<b>atlas.layer.${L.id}</b> ${L.kind}`); keys.push(`atlas.layer.${L.id}`);
  }
  { const c = doc.createElement('canvas'); c.width = CITY_MARK_KINDS.length * 14 + Object.keys(CITY_ROAD_ART).length * 14; c.height = 14; const g = c.getContext('2d'); g.fillStyle = P.moss2; g.fillRect(0, 0, c.width, 14); CITY_MARK_KINDS.forEach((k, n) => g.drawImage(cityMark(k), n * 14 + 1, 1)); Object.values(CITY_ROAD_ART).forEach((r, n) => { const x0 = CITY_MARK_KINDS.length * 14 + n * 14; for (let x = 0; x < 12; x++) if (!r.off || x % (r.on + r.off) < r.on) { g.fillStyle = r.c; g.fillRect(x0 + x, 6, 1, r.w); } }); fig(c, c.width * 3, `<b>atlas.city</b> ${CITY_MARK_KINDS.join(', ')}; roads ${Object.keys(CITY_ROAD_ART).join(', ')}`); keys.push('atlas.city'); }
  { const c = doc.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = P.moss2; g.fillRect(0, 0, 64, 64); g.drawImage(cloudTile(), 0, 0); fig(c, 128, '<b>atlas.clouds</b> 64 x 64 tile'); keys.push('atlas.clouds'); }
  return { figures, keys };
}
