// UI art (owner D; EMBERCROWN-WORLD.md 7.2 item 2, 8.9): the 9-slice pixel panel frames, the rune rule
// for section headers, and the icon sheet. Everything is drawn in code from the palette (palette.js),
// light from the top left, and baked once: frames to PNG data URLs for CSS `border-image`, icons to one
// canvas for canvas painters (the world map, the minimap). No gradient, arc, blur or filter.
//
// Integer scaling only. A frame is baked at m device px per art px, m = max(1, round(k * dpr)) (k = CSS px
// per art px, default 2), and handed to the CSS with `border-image-slice` = S * m image px and
// `border-width` = S * m / dpr CSS px: every art pixel covers exactly m x m device pixels at any device
// pixel ratio (at dpr 2 or 3 that is S * k CSS px). `border-image-repeat: repeat` keeps the edge tiles
// unscaled (never `round` or `stretch`, which scale by fractions).
//
// Pure (no DOM; node tests and tools):
//   FRAME_KINDS          'stone' (menus, sheets), 'wood' (letters, the Annals: iron-banded), 'plate' (title
//                        and menu buttons, filled), 'plate.hot' (the same plate, lit gold: selected / pressed)
//   frameGrid(kind)      { kind, w, h, slice, tile, fill, px: Array<'#rrggbb' | null> } (row-major, w x h;
//                        the edges are uniform along their length, the detail is in the corners)
//   ruleGrid()           the rune rule's line tile { w, h, px }; runeGrid() the 9 x 9 rune { w, h, px }
//   devScale(k, dpr)     m, the whole device px per art px
//   gridRuns(grid)       nearest-neighbour upscale check helper: the grid scaled by m as a flat colour list
// Browser:
//   bakeGrid(grid, m)    a canvas of the grid at m px per art px (cached by grid and m)
//   bakeFrame(kind, { k, dpr })  { url, slice, width, m, k, dpr, fill } (cached)
//   frameVars({ k, dpr })        CSS custom properties { '--px-frame-stone': 'url(...)', ... } for :root
//   iconSheet({ scale, color })  { canvas, cell, cols, rect(name) -> [x, y, w, h] } every icon in one canvas
//   drawIcon(g, name, x, y, { scale, color })   draw one icon from the sheet (smoothing off)
//   uiArtSamples(doc)    contact-sheet figures (each frame at k 2 and 3, the rule, the icon sheet)
import { PAL } from './palette.js';
import { ICON_NAMES, iconBits } from '../../ui/icons.js';

const P = PAL;
export const FRAME_KINDS = Object.freeze(['stone', 'wood', 'plate', 'plate.hot']);

// ---- frames (pure) ---------------------------------------------------------------------------------
const SPEC = {
  stone: { slice: 6, tile: 4, fill: false },
  wood: { slice: 6, tile: 4, fill: false },
  plate: { slice: 4, tile: 4, fill: true },
  'plate.hot': { slice: 4, tile: 4, fill: true },
};
const GRIDS = new Map();

/** The frame's art grid: w = h = 2 * slice + tile; null = transparent. */
export function frameGrid(kind) {
  let g = GRIDS.get(kind);
  if (g) return g;
  const sp = SPEC[kind];
  if (!sp) throw new Error(`frameGrid: unknown kind '${kind}'`);
  const S = sp.slice, T = sp.tile, W = 2 * S + T, H = W, px = new Array(W * H).fill(null);
  const paint = kind === 'stone' ? stonePx : kind === 'wood' ? woodPx : platePx(kind === 'plate.hot');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.min(x, y, W - 1 - x, H - 1 - y);
    const corner = (x < S || x >= W - S) && (y < S || y >= H - S);
    // chipped outer corners
    if ((x === 0 || x === W - 1) && (y === 0 || y === H - 1)) continue;
    if (d >= S) { if (sp.fill) px[y * W + x] = paint.fill; continue; }
    // the nearest edge: 't' 'l' (lit) or 'b' 'r' (shade)
    const side = d === y ? 't' : d === x ? 'l' : d === H - 1 - y ? 'b' : 'r';
    const lx = x < S ? x : x - (W - S), ly = y < S ? y : y - (H - S); // corner-box local, unmirrored
    px[y * W + x] = corner ? paint.corner(x < S ? lx : lx + S, y < S ? ly : ly + S, S) : paint.edge(d, side === 't' || side === 'l');
  }
  g = Object.freeze({ kind, w: W, h: H, slice: S, tile: T, fill: sp.fill, px: Object.freeze(px) });
  GRIDS.set(kind, g);
  return g;
}

// The edges are uniform along their length: `border-image-repeat: repeat` centres the edge tiles, so on
// an edge of odd device length they start half a device pixel off, and any pattern along the edge would
// be resampled into uneven runs. All the detail (joints, rivets, straps, studs) sits in the corner boxes.

// carved stone: ink, a lit (or shaded) outer bevel, the body with a carved groove, the inner bevel facing
// the content, ink. The corners are square bosses with a gold stud.
const stonePx = {
  edge(d, lit) {
    if (d === 0 || d === 5) return P.ink;
    if (d === 1) return lit ? P.stone1 : P.slate0;
    if (d === 2) return lit ? P.stone0 : P.slate1;                                // groove: shaded lip
    if (d === 3) return lit ? P.slate1 : P.stone0;                                //         and lit lip
    return lit ? P.slate0 : P.stone1;                                             // d 4, the inner bevel
  },
  corner(cx, cy, S) {
    // cx, cy in 0..2S-1: the box is (cx mod S, cy mod S); light stays top-left
    const x = cx % S, y = cy % S;
    if (x === 0 || y === 0 || x === S - 1 || y === S - 1) return P.ink;
    if (x >= 2 && x <= 3 && y >= 2 && y <= 3) return x === 2 && y === 2 ? P.flame : x === 3 && y === 3 ? P.orange : P.gold;
    if (x === 1 && y === 1) return P.mist;
    if (x === 1 || y === 1) return P.stone1;
    if (x === S - 2 || y === S - 2) return P.slate0;
    return P.stone0;
  },
};

// iron-banded wood: planks whose grain runs along the edge, iron corner brackets with a rivet
const woodPx = {
  edge(d, lit) {
    if (d === 0 || d === 5) return P.ink;
    if (d === 1) return lit ? P.umber3 : P.umber1;
    if (d === 2) return P.umber2;
    if (d === 3) return P.umber1;                                                  // the grain line
    return lit ? P.umber0 : P.umber3;                                              // d 4
  },
  corner(cx, cy, S) {
    const x = cx % S, y = cy % S;
    if (x === 0 || y === 0 || x === S - 1 || y === S - 1) return P.ink;
    if (x === 2 && y === 2) return P.mist;                                          // rivet head
    if (x === 3 && y === 3) return P.slate0;
    if (x === 1 || y === 1) return P.slate3;
    if (x === S - 2 || y === S - 2) return P.slate0;
    return P.slate2;
  },
};

// the button plate: ink, a lit bevel top-left and a shaded one bottom-right, a filled body (gold rim when hot)
function platePx(hot) {
  const lit = hot ? P.flame : P.stone1, shade = hot ? P.orange : P.slate0, body = P.stone0;
  const edge = (d, isLit) => (d === 0 ? P.ink : d === 1 ? (isLit ? lit : shade) : d === 2 && hot ? (isLit ? P.gold : P.umber3) : body);
  return {
    fill: body,
    edge: (d, isLit) => edge(d, isLit),
    corner(cx, cy, S) {
      // a plate corner: the same rings as the edges, lit on the top-left half of its diagonal
      const x = cx < S ? cx : 2 * S - 1 - cx, y = cy < S ? cy : 2 * S - 1 - cy, d = Math.min(x, y);
      const isLit = cx < S && cy < S ? true : cx >= S && cy >= S ? false : (cx < S ? x : y) === d;
      return edge(d, isLit);
    },
  };
}

/** The rune rule's line tile (repeat-x): a carved groove, 8 x 3 art px. */
export function ruleGrid() {
  const w = 8, h = 3, px = new Array(w * h).fill(null);
  for (let x = 0; x < w; x++) { px[x] = P.ink; px[w + x] = x === 0 ? P.umber3 : P.stone1; px[2 * w + x] = P.slate0; }
  px[w] = P.gold;
  return { w, h, px };
}
const RUNE = [
  '....k....',
  '...kfk...',
  '..kfgkk..',
  '.kfgkgok.',
  'kfgkgkgok',
  '.kgkgkok.',
  '..kkgok..',
  '...kok...',
  '....k....',
];
/** The 9 x 9 rune set at the inner end of each half of the rule. */
export function runeGrid() {
  const C = { k: P.ink, f: P.flame, g: P.gold, o: P.orange };
  const px = [];
  for (const row of RUNE) for (const ch of row) px.push(C[ch] || null);
  return { w: 9, h: 9, px };
}

/** Whole device px per art px for k CSS px per art px at a device pixel ratio. */
export function devScale(k = 2, dpr = 1) { return Math.max(1, Math.round((+k || 2) * (+dpr || 1))); }

/** The grid upscaled by m (nearest): w*m x h*m colours. The oracle the bake and the screen must equal. */
export function gridRuns(grid, m) {
  const W = grid.w * m, out = new Array(W * grid.h * m);
  for (let y = 0; y < grid.h * m; y++) for (let x = 0; x < W; x++) out[y * W + x] = grid.px[((y / m) | 0) * grid.w + ((x / m) | 0)];
  return out;
}

// ---- bakes (browser) ---------------------------------------------------------------------------------
const CANV = new Map();
function canvasOf(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
/** A canvas of the grid at m px per art px (cached by key). */
export function bakeGrid(grid, m, key = grid.kind || null) {
  const ck = key ? `${key}@${m}` : null;
  if (ck && CANV.has(ck)) return CANV.get(ck);
  const c = canvasOf(grid.w * m, grid.h * m), g = c.getContext('2d');
  let fs = null;
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w;) {
    const col = grid.px[y * grid.w + x];
    let n = 1;
    while (x + n < grid.w && grid.px[y * grid.w + x + n] === col) n++;
    if (col) { if (col !== fs) { g.fillStyle = col; fs = col; } g.fillRect(x * m, y * m, n * m, m); }
    x += n;
  }
  if (ck) CANV.set(ck, c);
  return c;
}

const URLS = new Map();
const urlOf = (c) => `url(${c.toDataURL('image/png')})`;
/** A frame baked for CSS border-image: { url, slice (image px), width (CSS px), m, k, dpr, fill }. */
export function bakeFrame(kind, { k = 2, dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1 } = {}) {
  const m = devScale(k, dpr), key = `${kind}@${m}`;
  const grid = frameGrid(kind);
  let url = URLS.get(key);
  if (!url) { url = urlOf(bakeGrid(grid, m)); URLS.set(key, url); }
  return { url, slice: grid.slice * m, width: +(grid.slice * m / dpr).toFixed(4), m, k, dpr, fill: grid.fill };
}

/** CSS custom properties for :root: per frame kind --px-frame-<kind> (url), -slice (number), -w (px);
 *  the rule --px-rule, --px-rule-w, --px-rule-h, --px-rune, --px-rune-w; and --px-m (device px per art px). */
export function frameVars({ k = 2, dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1 } = {}) {
  const v = {}, m = devScale(k, dpr), css = (n) => `${+(n * m / dpr).toFixed(4)}px`;
  for (const kind of FRAME_KINDS) {
    const f = bakeFrame(kind, { k, dpr }), n = kind.replace('.', '-');
    v[`--px-frame-${n}`] = f.url; v[`--px-frame-${n}-slice`] = `${f.slice}${f.fill ? ' fill' : ''}`; v[`--px-frame-${n}-w`] = `${f.width}px`;
  }
  const rule = ruleGrid(), rune = runeGrid();
  if (!URLS.has(`rule@${m}`)) URLS.set(`rule@${m}`, urlOf(bakeGrid(rule, m, 'rule')));
  if (!URLS.has(`rune@${m}`)) URLS.set(`rune@${m}`, urlOf(bakeGrid(rune, m, 'rune')));
  v['--px-rule'] = URLS.get(`rule@${m}`); v['--px-rule-w'] = css(rule.w); v['--px-rule-h'] = css(rule.h);
  v['--px-rune'] = URLS.get(`rune@${m}`); v['--px-rune-w'] = css(rune.w);
  v['--px-m'] = String(m);
  return v;
}

// ---- the icon sheet ------------------------------------------------------------------------------
const SHEETS = new Map();
/** Every icon in one canvas, 16 x 16 art px each at `scale` px per art px, in `color`. */
export function iconSheet({ scale = 1, color = P.bone, names = ICON_NAMES } = {}) {
  scale = Math.max(1, Math.round(scale));
  const key = `${scale}|${color}|${names === ICON_NAMES ? '*' : names.join(',')}`;
  let sh = SHEETS.get(key);
  if (sh) return sh;
  const cell = 16 * scale, cols = 16, rows = Math.ceil(names.length / cols);
  const c = canvasOf(cols * cell, rows * cell), g = c.getContext('2d');
  g.fillStyle = color;
  const at = new Map();
  names.forEach((n, i) => {
    const ox = (i % cols) * cell, oy = ((i / cols) | 0) * cell, bits = iconBits(n);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16;) {
      if (!((bits[y] >> (15 - x)) & 1)) { x++; continue; }
      let w = 1;
      while (x + w < 16 && ((bits[y] >> (15 - x - w)) & 1)) w++;
      g.fillRect(ox + x * scale, oy + y * scale, w * scale, scale);
      x += w;
    }
    at.set(n, [ox, oy, cell, cell]);
  });
  sh = { canvas: c, cell, cols, scale, color, rect: (n) => at.get(n) || at.get('info') || null };
  SHEETS.set(key, sh);
  return sh;
}
/** Draw one icon from the sheet at (x, y) in the context's units, `scale` px per art px. */
export function drawIcon(g, name, x, y, { scale = 1, color = P.bone } = {}) {
  const sh = iconSheet({ scale, color }), r = sh.rect(name);
  if (!r) return;
  const sm = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(sh.canvas, r[0], r[1], r[2], r[3], Math.round(x), Math.round(y), r[2], r[3]);
  g.imageSmoothingEnabled = sm;
}

// ---- the ages (js/ui/era.js; ages 1 Camp, 2 Forge, 3 Crown, 4 Steam, 5 Electric) ---------------------
// Every piece of the screen's own furniture once per age, in the age's stuff: rope and raw timber; black iron with
// rivets and an ember seam; cut stone, gilt and a little blue enamel; brass, copper pipe and cream dials; dark enamelled
// steel, glass and warm lamps. Pure grids at the world's pixel (1 art px = 2 pt), baked once per age into CSS images.
//   ERA_RAMP[age]            { ink, m: 5 steps of the main stuff, a: 4 steps of the second, x: 3 steps of the third }
//   eraGrid(age, piece)      'btn' 'btn.on' 'btn.go' 'btn.warn' 'btn.bad' (9-slice, controls), 'card' (9-slice, dim:
//                            what is only read), 'panel' (9-slice, cards that float and letters), 'beam' 'trim' (tiles along x: a sheet's top, a bar's edge), 'beamV' 'trimV' (along
//                            y), 'wall' (the bars' ground), 'grab' (a sheet's handle), 'rule' 'boss' (a section's line)
//   eraVars(age, { k, dpr }) the same as CSS custom properties, --px-e-<piece>[-slice|-w|-h]
//   drawDial(g, age, hour, u)            a 24-hour dial, noon at the top (17 x 17 art px, u units per art px)
//   drawGauge(g, age, level, u)          food as a five-step gauge (level 0..5; 8 x 13 art px, Steam's dial 13 x 13)
//   gaugeSize(age)           [w, h] of the gauge in art px
export const ERA_RAMP = Object.freeze([null,
  { ink: '#17100d', m: ['#38261b', '#573a26', '#7d5533', '#a97a49', '#d0a26a'], a: ['#5e4329', '#977244', '#cba56a', '#efd6a2'], x: ['#3d2a20', '#33231b', '#2b1d17'] },
  { ink: '#0d0c11', m: ['#1f1e26', '#33323e', '#4c4d5c', '#74768a', '#abaebf'], a: ['#7a2a18', '#c4521f', '#f0862e', '#ffc860'], x: ['#27262e', '#212027', '#1a1920'] },
  { ink: '#14121b', m: ['#2c2b39', '#454558', '#62647b', '#8b8ea4', '#c3c6d3'], a: ['#6b4518', '#ab7a2a', '#e0ab42', '#ffe08a'], x: ['#1d2f68', '#3159b0', '#74a4f0'] },
  { ink: '#160f0b', m: ['#4a2f14', '#7e5321', '#bd8534', '#ecc065', '#ffeab0'], a: ['#4c2315', '#8a4326', '#c96f40', '#f2a272'], x: ['#3a231a', '#301c15', '#271611'] },
  { ink: '#050a0a', m: ['#132624', '#24423f', '#416662', '#749f99', '#c2e0da'], a: ['#6b4214', '#d8923a', '#ffd98a', '#fff6d2'], x: ['#1a3230', '#152a28', '#102120'] },
].map((r) => r && Object.freeze(r)));
const STATE_LINE = Object.freeze({   // the lit, plain and shaded line of a control in each state
  warn: ['#ffd98a', '#e8a63c', '#9a6420'], bad: ['#ff9c84', '#e05a44', '#8a2c20'],
});
const blank = (w, h) => ({ w, h, px: new Array(w * h).fill(null) });
const pen = (g) => (x, y, col, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < g.w && j < g.h) g.px[j * g.w + i] = col; };
/** Turn a tile that runs along x into one that runs along y (its top becomes the left). */
const turned = (g) => { const o = blank(g.h, g.w); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.px[x * o.w + y] = g.px[y * g.w + x]; return o; };

/** A 9-slice from a corner stamp (S rows of S letters, the top left one, mirrored to the others), the edge's rings from
 *  outside in, and an optional pattern along the edge. `light(ch, x, y)` gives a letter's colour. */
function nine(S, T, corner, ring, col, along = null) {
  const W = 2 * S + T, g = blank(W, W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const cx = x < S ? x : x >= S + T ? W - 1 - x : -1, cy = y < S ? y : y >= S + T ? W - 1 - y : -1;
    if (cx >= 0 && cy >= 0) { g.px[y * W + x] = col(corner[cy][cx], y >= S + T, x >= S + T); continue; }
    const d = Math.min(x, y, W - 1 - x, W - 1 - y);
    if (d >= S) continue;
    const side = d === y ? 't' : d === x ? 'l' : d === W - 1 - y ? 'b' : 'r', at = (side === 't' || side === 'b' ? x : y) - S;
    const over = along && along(d, at, side);
    g.px[y * W + x] = over || col(ring[d], side === 'b', side === 'r');
  }
  g.slice = S; g.tile = T; g.fill = false;
  return g;
}
// letters: . nothing, k ink, L lit, M plain, D shaded (these three swap to the shade on the lower side), a b c d the
// second stuff from dark to light, x y z the third
const letter = (R, line) => (ch, low, right) => {
  switch (ch) {
    case 'k': return R.ink;
    case 'L': return line ? line[low ? 2 : right ? 1 : 0] : R.m[low ? 1 : right ? 2 : 3];
    case 'M': return line ? line[low ? 2 : 1] : R.m[low ? 1 : 2];
    case 'D': return line ? line[2] : R.m[low ? 0 : 1];
    case 'H': return line ? line[0] : R.m[low ? 3 : 4];
    case 'a': case 'b': case 'c': case 'd': return R.a['abcd'.indexOf(ch)];
    case 'x': case 'y': case 'z': return R.x['xyz'.indexOf(ch)];
    case 'g': return R.a[2] + '55';
    default: return null;
  }
};
const BTN = [null,
  { ring: 'kL..', at: ['.kkk', 'kcbk', 'kbdc', 'kkc.'] },   // a rope lashed over the corner
  { ring: 'kL..', at: ['.kkk', 'kLLL', 'kLHD', 'kLD.'] },   // a riveted iron strap
  { ring: 'kL..', at: ['..kk', '.kLL', 'kLyz', 'kLz.'] },   // a cut corner with a chip of blue enamel
  { ring: 'kL..', at: ['.kkk', 'kccb', 'kcdk', 'kbk.'] },   // a copper corner plate with its screw
  { ring: 'kL..', at: ['..kk', '.kHL', 'kH..', 'kL..'] },   // a rounded steel edge
];
const PANEL = [null,
  { ring: 'kLMDk.', at: ['.kkkk.', 'kcbckk', 'kbcdbk', 'kcdcbk', 'kkbbck', '.kkkk.'], along: (R) => (d, at) => (d === 2 && (at === 2 || at === 3) ? R.m[1] : d === 1 && at === 6 ? R.m[2] : null) },
  { ring: 'kLMDk.', at: ['kkkkkk', 'kLLLLk', 'kLHMDk', 'kLMDDk', 'kLDDDk', 'kkkkkk'], along: (R) => (d, at) => (d === 2 && at === 3 ? R.m[4] : d === 3 && at === 4 ? R.ink : null) },
  { ring: 'kLMck.', at: ['kkkkkk', 'kLLLLk', 'kLczck', 'kLyyzk', 'kLcycc', 'kkkkck'], along: (R) => (d, at) => ((d === 1 || d === 2) && at === 0 ? R.m[0] : null) },
  { ring: 'kLHMDk', at: ['.kkkkk', 'kbccck', 'kccdcb', 'kcdkcb', 'kccccb', 'kkbbbk'] },
  { ring: 'kHMDk.', at: ['..kkkk', '.kHHHk', 'kHMMDk', 'kHMcbk', 'kHDbDk', 'kkkkk.'] },
];
/** The rows of a tile given as letters. */
function rows(R, list) {
  const col = letter(R), g = blank(list[0].length, list.length);
  list.forEach((row, y) => { for (let x = 0; x < row.length; x++) g.px[y * g.w + x] = row[x] === 'm' ? R.m[0] : col(row[x], false, false); });
  return g;
}
const BEAM = [null,
  ['kkkkkkkkkkkkkkkk', 'LLLLLLkcbdkLLLLL', 'MMMMMMkbdckMMMDD', 'MDDMMMkdcbkMMMMM', 'DDDDDDkcbckDDDDD', 'kkkkkkkkkkkkkkkk'],
  ['kkkkkkkkkkkkkkkk', 'LLLLLLLLLLLLLLLL', 'MMHMMMMMMMMHMMMM', 'MMDkMMMMMMMDkMMM', 'bbbccccccccccbbb', 'kkkkkkkkkkkkkkkk'],
  ['kkkkkkkkkkkkkkkk', 'LLLLLLLLLLLLLLLk', 'MMMMMMMyMMMMMMMk', 'MMMMMMyzyMMMMMMk', 'ccccccdcdccccccc', 'kkkkkkkkkkkkkkkk'],
  ['kkkkkkbbbbkkkkkk', 'LLLLLkcdckLLLLLL', 'HHHHHkddckHHHHHH', 'MMMMMkccbkMMMMMM', 'DDDDDkbcbkDDDDDD', 'kkkkkkaaaakkkkkk'],
  ['kkkkkkkkkkkkkkkk', 'HHHHHHHHHHHHHHHH', 'DDDDDkkkkkkDDDDD', 'DDDDDkcddckDDDDD', 'mmmmmkkkkkkmmmmm', 'kkkkkkkkkkkkkkkk'],
];
const TRIM = [null,
  ['cddbcddbcddbcddb', 'bcbabcbabcbabcba', 'kkkkkkkkkkkkkkkk'],
  ['LLHLLLLLLLHLLLLL', 'bbbccccdccccbbbb', 'kkkkkkkkkkkkkkkk'],
  ['ddddddddddddddkd', 'bbbbbbbbyzybbbkb', 'kkkkkkkkkkkkkkkk'],
  ['HHHHHHHHHkcdckHH', 'MMMMMMMMMkbcbkMM', 'kkkkkkkkkkkkkkkk'],
  ['LLLLLLLLLLLLLLLL', 'kkkkkkkkkkkkcdck', 'kkkkkkkkkkkkkkkk'],
];
const GRAB = [null,
  ['.kkkkkkkkkkkkkkkkk.', 'kcddbcddbcddbcddbck', 'kbcbabcbabcbabcbabk', '.kkkkkkkkkkkkkkkkk.'],
  ['kkkkkkkkkkkkkkkkkkk', 'kHkLLLLLLLLLLLLLkHk', 'kMkccccddddddccckMk', 'kkkkkkkkkkkkkkkkkkk'],
  ['..kkkkkkkkkkkkkkk..', '.kddddddkykdddddddk', '.kbbbbbkyzykbbbbbbk', '..kkkkkkkkkkkkkkk..'],
  ['kkkkkkkkkkkkkkkkkkk', 'kckHHHHHHHHHHHHHkck', 'kbkMMMMMMMMMMMMMkbk', 'kkkkkkkkkkkkkkkkkkk'],
  ['.kkkkkkkkkkkkkkkkk.', 'kHHkccccddddcccckHk', 'kMMkbbbbccccbbbbkMk', '.kkkkkkkkkkkkkkkkk.'],
];
/** The ground of the bars: quiet, dark, and no more than three steps. 24 x 22 art px, so a 44 pt bar holds one course. */
function wallGrid(age, R) {
  const g = blank(24, 22), p = pen(g), [hi, mid, lo] = age === 2 || age === 1 || age >= 4 ? R.x : ['#2f2e3b', '#282733', '#201f29'];
  p(0, 0, mid, 24, 22);
  if (age === 1) {          // rough planks, one knot
    for (const y of [0, 11]) { p(0, y, hi, 24, 1); p(0, y + 10, R.ink, 24, 1); p(3 + y, y + 4, lo, 8, 1); p((14 + y) % 24, y + 7, lo, 6, 1); }
    p(17, 3, lo, 3, 2); p(18, 3, R.ink);
  } else if (age === 2) {   // riveted plates
    p(0, 0, hi, 24, 1); p(23, 0, R.ink, 1, 22); p(0, 0, hi, 1, 22); p(0, 21, R.ink, 24, 1);
    for (const [x, y] of [[2, 2], [20, 2], [2, 18], [20, 18]]) { p(x, y, R.m[2]); p(x + 1, y + 1, R.ink); }
  } else if (age === 3) {   // cut stone in two courses
    for (const y of [0, 11]) { p(0, y, hi, 24, 1); p(0, y + 10, R.ink, 24, 1); }
    p(11, 0, R.ink, 1, 10); p(23, 11, R.ink, 1, 10); p(12, 1, hi, 1, 9); p(0, 12, hi, 1, 9); p(4, 5, lo, 2, 1); p(17, 16, lo, 2, 1);
  } else if (age === 4) {   // polished boards in a frame
    p(0, 0, lo, 24, 22); p(1, 2, mid, 22, 17); p(1, 2, R.ink, 22, 1); p(1, 2, R.ink, 1, 17); p(1, 19, hi, 23, 1); p(23, 2, hi, 1, 18); p(4, 7, hi, 9, 1); p(12, 13, hi, 7, 1); p(6, 16, lo, 6, 1);
  } else {                  // enamelled sheet steel, a soft shine
    p(0, 0, hi, 24, 1); p(0, 1, mid, 24, 9); p(0, 10, lo, 24, 12); p(23, 0, R.ink, 1, 22); p(0, 21, R.ink, 24, 1);
  }
  return g;
}
const ERA_GRIDS = new Map();
/** One piece of an age as a grid { w, h, px[, slice] } (kept). */
export function eraGrid(age, piece) {
  const key = `era${age}.${piece}`;
  let g = ERA_GRIDS.get(key);
  if (g) return g;
  const R = ERA_RAMP[age], [kind, state] = piece.split('.');
  if (kind === 'btn') {
    const B0 = BTN[age], goLine = age === 1 ? ['#ffeab8', R.a[3], R.a[1]] : age === 2 ? [R.a[3], R.a[2], R.a[1]] : age === 5 ? [R.a[3], R.a[2], R.a[1]] : [age === 3 ? '#fff2c0' : R.m[4], age === 3 ? R.a[3] : R.m[4], age === 3 ? R.a[1] : R.m[2]];
    const line = state === 'warn' || state === 'bad' ? STATE_LINE[state] : state ? goLine : age === 3 ? [R.a[2], R.a[1], R.a[0]] : null;
    g = nine(4, 4, B0.at, state === 'on' && (age === 2 || age === 5) ? 'kLg.' : B0.ring, letter(R, line));
  } else if (kind === 'card') {
    g = nine(4, 4, age === 2 ? ['kkkk', 'kDDD', 'kDL.', 'kD..'] : age === 4 ? ['.kkk', 'kbDD', 'kD..', 'kD..'] : ['.kkk', 'kDDD', 'kD..', 'kD..'], 'kD..', letter(R, null));
  } else if (kind === 'panel') {
    const P0 = PANEL[age];
    g = nine(6, 8, P0.at, P0.ring, letter(R, null), P0.along && P0.along(R));
  } else if (kind === 'beam') g = rows(R, BEAM[age]);
  else if (kind === 'trim') g = rows(R, TRIM[age]);
  else if (kind === 'beamV') g = turned(eraGrid(age, 'beam'));
  else if (kind === 'trimV') g = turned(eraGrid(age, 'trim'));
  else if (kind === 'grab') g = rows(R, GRAB[age]);
  else if (kind === 'wall') g = wallGrid(age, R);
  else if (kind === 'rule') {
    g = blank(8, 2);
    const p = pen(g), lit = age === 3 ? R.a[1] : age === 1 ? R.a[1] : R.m[2];
    p(0, 0, lit, 8, 1); p(0, 1, R.ink, 8, 1);
    if (age === 1) for (let x = 0; x < 8; x += 2) p(x, 0, R.a[2]);
    if (age === 2) p(3, 0, R.m[4]);
  } else if (kind === 'boss') {
    const S = [null, ['.kk.', 'kcbk', 'kbdk', '.kk.'], ['.kk.', 'kHck', 'kcbk', '.kk.'], ['.kk.', 'kczk', 'kycd', '.kk.'], ['.kk.', 'kHLk', 'kLMk', '.kk.'], ['.kk.', 'kddk', 'kcck', '.kk.']][age];
    g = rows(R, S);
  } else throw new Error(`eraGrid: unknown piece '${piece}'`);
  g.kind = key;
  ERA_GRIDS.set(key, Object.freeze(g));
  return g;
}
export const ERA_PIECES = Object.freeze(['btn', 'btn.on', 'btn.go', 'btn.warn', 'btn.bad', 'card', 'panel', 'beam', 'beamV', 'trim', 'trimV', 'wall', 'grab', 'rule', 'boss']);

/** The pieces of one age as CSS custom properties: --px-e-<piece> (url), -w and -h (px), -n (a tile's short side in image px, for border-image) and for the frames -slice. */
export function eraVars(age, { k = 2, dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1 } = {}) {
  const v = {}, m = devScale(k, dpr), css = (n) => `${+(n * m / dpr).toFixed(4)}px`;
  for (const piece of ERA_PIECES) {
    const g = eraGrid(age, piece), n = `--px-e-${piece.replace('.', '-')}`, key = `${g.kind}@${m}`;
    if (!URLS.has(key)) URLS.set(key, urlOf(bakeGrid(g, m)));
    v[n] = URLS.get(key);
    if (g.slice) { v[n + '-slice'] = String(g.slice * m); v[n + '-w'] = css(g.slice); } else { v[n + '-w'] = css(g.w); v[n + '-h'] = css(g.h); v[n + '-n'] = String(Math.min(g.w, g.h) * m); }
  }
  return v;
}

// ---- the two instruments: the day's dial and the food gauge ----
/** A dial of 17 x 17 art px at (0, 0): the ring is the age's stuff, the face is day above and night below, the hand or
 *  the light stands at the hour (noon at the top, midnight at the bottom, morning at the left). */
export function drawDial(g, age, hour, u) {
  const R = ERA_RAMP[age], N = 17, C = 8, put = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x * u), Math.round(y * u), Math.round((x + w) * u) - Math.round(x * u), Math.round((y + h) * u) - Math.round(y * u)); };
  g.clearRect(0, 0, N * u, N * u);
  const day = hour >= 7 && hour < 19, dusk = (hour >= 5 && hour < 7) || (hour >= 19 && hour < 21);
  const FACE = [null, ['#c39a62', '#5b4230'], ['#4a4754', '#23222b'], ['#3a63b8', '#1b2450'], ['#f4e6c4', '#8d7a66'], ['#12302e', '#0a1716']][age];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - C, dy = y - C, r = Math.sqrt(dx * dx + dy * dy);
    if (r > 8.4) continue;
    let c;
    if (r > 7.4) c = R.ink;
    else if (r > 5.6) {
      const lit = dx + dy < -2, low = dx + dy > 4;
      c = age === 1 ? (((x + 2 * y) % 4) < 2 ? R.a[lit ? 3 : 2] : R.a[low ? 0 : 1]) : age === 3 ? R.a[lit ? 3 : low ? 1 : 2] : R.m[lit ? 4 : low ? 1 : age === 2 ? 2 : 3];
      if (age === 5) c = R.m[lit ? 4 : low ? 1 : 2];
    } else c = dy > 1 ? FACE[1] : FACE[0];
    put(x, y, c);
  }
  // the horizon and four ticks
  const tick = [null, '#8a6540', '#6f7183', '#f6cf72', '#5a4028', '#3f615d'][age];
  put(3, C + 1, tick, 11, age === 4 ? 0.5 : 0.5);
  for (const [x, y] of [[C, 3], [C, 13], [3, C], [13, C]]) put(x, y, tick);
  // the hand
  const a = (hour / 24) * Math.PI * 2 + Math.PI / 2;                    // 0 h down, 6 h left, 12 h up, 18 h right
  const hx = Math.cos(a), hy = Math.sin(a), at = (d) => [C + 0.5 + hx * d, C + 0.5 + hy * d];
  if (age === 5) {   // an arc of small lamps, lit up to now, and a bright one at the hour
    for (let q = 0; q < 24; q++) {
      const b = (q / 24) * Math.PI * 2 + Math.PI / 2, on = q <= hour;
      put(C + 0.25 + Math.cos(b) * 4.6, C + 0.25 + Math.sin(b) * 4.6, on ? '#e09a3c' : '#24423f', 0.5, 0.5);
    }
    const [lx, ly] = at(4.6); put(lx - 1, ly - 1, '#ffd98a', 2, 2); put(lx - 0.5, ly - 0.5, '#fff6d2');
    put(C - 1.5, C - 1.5, day ? '#ffd98a' : dusk ? '#e09a3c' : '#7fa8c8', 4, 4); put(C - 0.5, C - 0.5, day ? '#fff6d2' : dusk ? '#ffd98a' : '#c2dcea', 2, 2);
    return;
  }
  const hand = [null, '#2a1b13', '#ffb04a', '#ffe9a8', '#2a1a12'][age], edge = [null, '#efd6a2', '#6e2419', '#14121b', '#f4e6c4'][age];
  for (let d = age === 4 ? -1.5 : 0; d <= 5.2; d += 0.25) { const [x, y] = at(d); put(x - 0.75, y - 0.75, edge, 1.5, 1.5); }
  for (let d = age === 4 ? -1.5 : 0; d <= 5; d += 0.25) { const [x, y] = at(d); put(x - 0.5, y - 0.5, hand); }
  if (age === 3) { const [x, y] = at(4.4); put(x - 1, y - 1, '#ffe08a', 2, 2); put(x - 0.5, y - 0.5, day ? '#fff6d2' : '#cfe0ff'); }
  if (age === 2) { const [x, y] = at(4.6); put(x - 1, y - 1, '#ffe08a', 2, 2); }
  put(C - 0.5, C - 0.5, age === 4 ? '#a8402a' : age === 3 ? '#ffe08a' : age === 2 ? '#8a8da3' : '#efd6a2', 2, 2);
}

const LEVEL = Object.freeze(['#e0503c', '#e0503c', '#f0a040', '#b9b84a', '#8fc560', '#8fc560']);
export const gaugeSize = (age) => (age === 4 ? [14, 14] : [8, 13]);
/** Food at a glance: level 0..5 (0 nothing left, 1 under a day, 5 twelve days and more). */
export function drawGauge(g, age, level, u) {
  const R = ERA_RAMP[age], [W, H] = gaugeSize(age), put = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x * u), Math.round(y * u), Math.round((x + w) * u) - Math.round(x * u), Math.round((y + h) * u) - Math.round(y * u)); };
  g.clearRect(0, 0, W * u, H * u);
  level = Math.max(0, Math.min(5, level | 0));
  const col = LEVEL[level], lift = (c) => ({ '#e0503c': '#ff8a6e', '#f0a040': '#ffd070', '#b9b84a': '#e2de7a', '#8fc560': '#c2ec8c' })[c];
  if (age === 4) {         // a cream dial: red at the left, the needle swings to the right as the stores fill
    const C = 6.5;
    for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
      const dx = x - C, dy = y - C, r = Math.sqrt(dx * dx + dy * dy);
      if (r > 7) continue;
      const lit = dx + dy < -2, low = dx + dy > 3;
      put(x, y, r > 6.1 ? R.ink : r > 4.9 ? R.m[lit ? 4 : low ? 1 : 3] : '#f4e6c4');
    }
    for (let q = 0; q <= 20; q++) { const f = q / 20, a = Math.PI * (0.86 + 1.28 * f); put(C + 0.25 + Math.cos(a) * 4, C + 0.25 + Math.sin(a) * 4, f < 0.24 ? '#d0432e' : f < 0.45 ? '#d98a2a' : '#5f8f3c', 1, 1); }
    const a = Math.PI * (0.86 + 1.28 * [0, 0.1, 0.34, 0.56, 0.78, 0.96][level]);
    for (let d = -1; d <= 4; d += 0.25) put(C + 0.25 + Math.cos(a) * d, C + 0.75 + Math.sin(a) * d, '#2a1a12', 0.75, 0.75);
    put(C - 0.25, C + 0.25, R.a[1], 1.5, 1.5);
    return;
  }
  // a small store with five steps, filled from below
  const frame = (o, li, lo) => { put(0, 0, R.ink, W, H); put(1, 0, li, W - 2, 1); put(0, 1, li, 1, H - 2); put(W - 1, 1, lo, 1, H - 2); put(1, H - 1, lo, W - 2, 1); put(1, 1, o, W - 2, H - 2); };
  if (age === 1) {         // tally pegs on a rope between two sticks
    put(0, 0, R.m[3], 1, H); put(1, 0, R.m[1], 1, H); put(W - 2, 0, R.m[3], 1, H); put(W - 1, 0, R.m[1], 1, H);
    put(2, 0, R.ink, W - 4, H);
  } else frame(age === 5 ? '#050a0a' : R.m[0], age === 3 ? R.a[3] : R.m[4], age === 3 ? R.a[1] : R.m[age === 5 ? 2 : 1]);
  for (let q = 0; q < 5; q++) {
    const y = H - 3 - q * 2.4, on = q < level;
    const x0 = age === 1 ? 2 : 1.5, w = W - 2 * x0;
    if (on) { put(x0, y, col, w, 1.8); put(x0, y, lift(col), w, 0.6); }
    else put(x0, y + 0.4, age === 5 ? '#17302d' : age === 3 ? '#3a3a4c' : R.m[1], w, 1);
  }
}

// ---- contact sheet -------------------------------------------------------------------------------
/** Figures for the art contact sheet: each frame as a live border-image panel at k 2 and 3, the rune
 *  rule over a header, the native grids at 4x, and the icon sheet. Returns { figures, keys }. */
export function uiArtSamples(doc = document) {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1, figures = [], keys = [];
  const fig = (html, cap) => { const f = doc.createElement('figure'); f.innerHTML = `${html}<figcaption>${cap}</figcaption>`; figures.push(f); return f; };
  for (const kind of FRAME_KINDS) {
    for (const k of [2, 3]) {
      const b = bakeFrame(kind, { k, dpr });
      const st = `border:${b.width}px solid transparent;border-image:${b.url} ${b.slice}${b.fill ? ' fill' : ''} / ${b.width}px repeat;image-rendering:pixelated;`
        + `width:${kind.startsWith('plate') ? 132 : 168}px;min-height:${kind.startsWith('plate') ? 24 : 72}px;padding:8px;box-sizing:content-box;color:#f1ead8;font:15px system-ui,sans-serif;`
        + `${b.fill ? '' : 'background:#22202e;background-clip:padding-box;'}display:flex;align-items:center;justify-content:center`;
      const f = fig(`<div class="uiframe" data-kind="${kind}" data-k="${k}" data-m="${b.m}" style="${st}">${kind.startsWith('plate') ? 'Found now' : 'A panel'}</div>`, `<b>ui.frame.${kind}</b> k ${k} (${b.m} dev px / art px)`);
      f.style.background = 'transparent';
    }
    const grid = frameGrid(kind), c = bakeGrid(grid, 4 * Math.max(1, Math.round(dpr)), `${kind}#sheet`);
    c.style.width = `${grid.w * 4}px`; c.style.imageRendering = 'pixelated';
    const f = fig('', `<b>${kind}</b> ${grid.w} x ${grid.h}, slice ${grid.slice}, tile ${grid.tile}`); f.insertBefore(c, f.firstChild);
    keys.push(`ui.frame.${kind}`);
  }
  const v = frameVars({ k: 2, dpr });
  const half = (pos) => `<i style="flex:1;height:${v['--px-rune-w']};image-rendering:pixelated;background:${v['--px-rune']} ${pos} center / ${v['--px-rune-w']} ${v['--px-rune-w']} no-repeat, ${v['--px-rule']} 0 center / ${v['--px-rule-w']} ${v['--px-rule-h']} repeat-x"></i>`;
  const rule = `<div style="display:flex;align-items:center;gap:6px;width:280px;font:600 17px system-ui,sans-serif;color:#f1ead8">${half('right')}<span>Stock</span>${half('left')}</div>`;
  fig(rule, '<b>ui.rule</b> the rune rule of a section header');
  keys.push('ui.rule');
  const sh = iconSheet({ scale: 2 });
  const ic = sh.canvas; ic.style.width = `${ic.width / 2}px`; ic.style.imageRendering = 'pixelated';
  const f = fig('', `<b>ui.iconsheet</b> ${ICON_NAMES.length} icons, ${sh.cols} per row, 2x`); f.insertBefore(ic, f.firstChild);
  keys.push('ui.iconsheet');
  return { figures, keys };
}
