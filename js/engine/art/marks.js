// Overlay art (owner D; doc 12.4 overlays and level of detail, 14.6 row D, docs/ART-STYLE.md):
// designation marks, zone tints, blueprints, the strategic pips and the raid blob, as pixel sprites.
// All of it is drawn above the darkness by C's overlay layer, so it always reads. The bake leaves these keys alone
// (kindled.js plainKey), so they take the new look's colours here (LK).
//
//   markSprite(kind)                      a 16 x 16 px tile sprite: a thin wash of the mark's colour, corner brackets and a thick glyph
//                                         (mine | chop | harvest | smooth | engrave | prospect | risky | forbid | cancel, and the
//                                         orders between the levels: stairs | ramp | channel | layfloor | takeout | blast | openroof)
//   drawDesigMark(g, kind, tx, ty, k)     the mark at tile (tx, ty) (g in world units; k is ignored: pixel marks scale with the zoom)
//   zoneSprite(type, edges, i)            a zone tile: an even wash and a pattern of its own (goods plain, crops furrows, dump stripes)
//                                         plus a solid border on its open edges (N 1, E 2, S 4, W 8)
//   drawZoneTile(g, type, tx, ty, edges, k, i) / zoneTint(type, i, a)   (the tint colour as rgba, for flat fills)
//   ghostSprite(w, h)                     a blueprint footprint (w x h tiles): a blue wash and a dashed outline
//   pipSprite(o) / drawPip(g, x, y, z, o) the strategic pip: 10 x 10 px drawn at 20 pt (2 device px per pip px at dpr 1, 4 at dpr 2)
//   drawRaidBlob(g, pts, z, n)            a red hull around a raid's members with its count
//   edgeMarker(side, bright)              the threat edge chevron pointing into the map (9.4 Omen)
//   pixelPath(g, path, w, time, style)    a dashed pixel path (order line; PATH_ROUTE: the raid route preview)
//   DESIG_MARKS                           [[DESIG bit, kind], ...] in priority order (overlays.js)

import { TILE, DESIG } from '../../game/core/grid.js';
import { ART as REG } from './keys.js';
import { PAL, rgba } from './palette.js';
import { bake, NPX, skey, peek } from './pixel.js';
import { KPAL, SWAP } from './kindled.js';

const T = TILE;
const P = KPAL, LK = (c) => SWAP.get(c) || c;
/** An even wash of colour c, strength k, over a rect. */
const wash = (p, x, y, w, h, c, k) => { const g = p.g, a = g.globalAlpha; g.globalAlpha = a * k; p.rect(x, y, w, h, c); g.globalAlpha = a; };
export const PIP_PT = 20, PIP_HIT_PT = 44, PIP_PX = 10;
export const DESIG_MARKS = Object.freeze([[DESIG.MINE, 'mine'], [DESIG.CHOP, 'chop'], [DESIG.HARVEST, 'harvest'], [DESIG.SMOOTH, 'smooth'],
  [DESIG.ENGRAVE, 'engrave'], [DESIG.PROSPECT, 'prospect'], [DESIG.RISKY, 'risky'], [DESIG.FORBID, 'forbid']]);
const markColour = (kind) => (REG[`mark.${kind}`] ? REG[`mark.${kind}`].tint : PAL.bone);

/** Thick glyphs ('X' = on), up to 10 x 10, centred on the tile. */
const GLYPH = {
  mine: ['.XXXXX....', '....XXXX..', '......XXX.', '.....XXXX.', '....XX.XXX', '...XX...XX', '..XX....XX', '.XX......X', 'XX.......X'],
  chop: ['...XX.....', '..XXXX.XX.', '.XXXXXXX..', 'XXXXXXX...', 'XXXXXXXX..', '.XXXXXXX..', '...XX.X...', '..XX......', '.XX.......', 'XX........'],
  harvest: ['..XXXXX...', '.XXXXXXX..', 'XXX...XXX.', 'XX.....XX.', '.......XX.', '......XXX.', '.....XXX..', '...XXX....', '..XXX.....', '..XX......'],
  smooth: ['XXXXXXXXX', 'XXXXXXXXX', 'XX.....XX', 'XX.....XX', 'XX.....XX', 'XX.....XX', 'XX.....XX', 'XXXXXXXXX', 'XXXXXXXXX'],
  engrave: ['....X....', '...XXX...', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '..XXXXX..', '.XXX.XXX.', '.X.....X.'],
  prospect: ['..XXXX....', '.XXXXXX...', 'XX....XX..', 'XX....XX..', 'XX....XX..', '.XXXXXX...', '..XXXXXX..', '......XXX.', '.......XX.'],
  risky: ['....X....', '...XXX...', '...XXX...', '..XX.XX..', '..XX.XX..', '.XXX.XXX.', '.XXXXXXX.', 'XXXX.XXXX', 'XXXXXXXXX'],
  forbid: ['..XXXXX..', '.XXXXXXX.', 'XXX...XXX', 'XX...XXXX', 'XX..XX.XX', 'XXXXX..XX', 'XXX...XXX', '.XXXXXXX.', '..XXXXX..'],
  // v0.12.2: the orders between the levels (ui/levelmarks.js)
  stairs: ['XXX......', 'XXX......', 'XXX......', 'XXXXXX...', 'XXXXXX...', 'XXXXXX...', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXXXXXXX'],
  ramp: ['........XX', '.......XXX', '......XXXX', '.....XXXXX', '....XXXXXX', '...XXXXXXX', '..XXXXXXXX', '.XXXXXXXXX', 'XXXXXXXXXX'],
  channel: ['XX......XX', 'XX..XX..XX', 'XX..XX..XX', 'XX..XX..XX', 'XXXXXXXXXX', 'XX.XXXX.XX', 'XX..XX..XX', 'XX......XX', 'XXXXXXXXXX'],
  layfloor: ['XXXXXXXXXX', 'XXXXXXXXXX', '..........', 'XXXX.XXXXX', 'XXXX.XXXXX', '..........', 'XXXXXXX.XX', 'XXXXXXX.XX'],
  takeout: ['XX....XX', 'XXX..XXX', '.XXXXXX.', '..XXXX..', '..XXXX..', '.XXXXXX.', 'XXX..XXX', 'XX....XX'],
  blast: ['X...XX...X', '.X..XX..X.', '..XXXXXX..', '..XXXXXX..', 'XXXXXXXXXX', 'XXXXXXXXXX', '..XXXXXX..', '..XXXXXX..', '.X..XX..X.', 'X...XX...X'],
  openroof: ['....XX....', '...XXXX...', '..XXXXXX..', '.XXXXXXXX.', '....XX....', '....XX....', '....XX....', 'XXX.XX.XXX', 'XXX....XXX'],
  cancel: ['XX....XX', 'XXX..XXX', '.XXXXXX.', '..XXXX..', '..XXXX..', '.XXXXXX.', 'XXX..XXX', 'XX....XX'],
};
function glyph(p, rows, x, y, c) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) if (rows[j][i] === 'X') p.px(x + i, y + j, c); }

/** The designation mark of a kind (cached 16 x 16 px tile sprite, outlined in ink), with a bracket in each of its `corners` (bits: 1 NW, 2 NE, 4 SW, 8 SE). */
const MARK_KEYS = {};
export function markSprite(kind, corners = 15) {
  const keys = MARK_KEYS[kind] || (MARK_KEYS[kind] = []), key = keys[corners] || (keys[corners] = `mark:${kind}:${corners}`), hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 16, 0, 0, (p) => {
    const c = LK(markColour(kind)), rows = GLYPH[kind] || GLYPH.cancel;
    if (kind !== 'cancel') wash(p, 0, 0, 16, 16, c, 0.2);   // a marked stretch shows as one area; the outline ignores the wash
    for (const [x, y, dx, dy, bit] of [[1, 1, 1, 1, 1], [14, 1, -1, 1, 2], [1, 14, 1, -1, 4], [14, 14, -1, -1, 8]]) {
      if (!(corners & bit)) continue;
      for (let k = 0; k < 4; k++) { p.px(x + dx * k, y, c); p.px(x, y + dy * k, c); }
    }
    glyph(p, rows, (16 - rows[0].length) >> 1, (16 - rows.length) >> 1, c);
  });
}
/** A designation mark at tile (tx, ty), g in world units. */
export function drawDesigMark(g, kind, tx, ty, k = 1) {
  const sp = markSprite(kind);
  g.drawImage(sp.c, tx * T, ty * T, sp.w, sp.h);
}

// ---- Zones -------------------------------------------------------------------------------------------
const ZONE_CACHE = new Map();
const zoneBase = (type) => (REG[`overlay.${type}`] || REG['overlay.stockpile']).tint;
/** Fill colour of a zone tile as rgba (flat fills, legends); neighbouring zones alternate by id. */
export function zoneTint(type, i = 0, a = 0.28) {
  const key = `${type}:${i & 1}:${a}`;
  let c = ZONE_CACHE.get(key);
  if (!c) { c = rgba(LK(zoneBase(type)), i & 1 ? a * 0.75 : a); ZONE_CACHE.set(key, c); }
  return c;
}
/** A zone tile sprite: an even wash (neighbouring zones a shade apart), a pattern of its kind and a solid border on its open edges (border 1: only that). */
const ZONE_N = { stockpile: 0, growzone: 1, dump: 2 };
export function zoneSprite(type, edges = 0, i = 0, border = 0) {
  const key = type in ZONE_N ? skey('zone', (border ? 128 : 0) + ZONE_N[type] * 32 + (edges & 15) * 2 + (i & 1)) : `zone:${type}:${edges & 15}:${i & 1}:${border}`, hit = peek(key);
  if (hit) return hit;
  return bake(key, 16, 16, 0, 0, (p) => {
    const c = LK(zoneBase(type));
    if (!border) wash(p, 0, 0, 16, 16, c, i & 1 ? 0.2 : 0.28);
    if (border) { /* the lines alone */ }
    else if (type === 'dump') { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (((x + y) & 7) < 2) wash(p, x, y, 1, 1, c, 0.5); }
    else if (type === 'growzone') for (let y = 2; y < 16; y += 4) wash(p, 0, y, 16, 1, c, 0.6);
    const line = (x, y, w, h, x1, y1) => { wash(p, x1, y1, w, h, P.ink, 0.45); p.rect(x, y, w, h, c); };
    if (edges & 1) line(0, 0, 16, 1, 0, 1);
    if (edges & 4) line(0, 15, 16, 1, 0, 14);
    if (edges & 8) line(0, 0, 1, 16, 1, 0);
    if (edges & 2) line(15, 0, 1, 16, 14, 0);
  }, { outline: false });
}
/** A zone tile at (tx, ty) (g in world units). */
export function drawZoneTile(g, type, tx, ty, edges = 0, k = 1, i = 0) {
  const sp = zoneSprite(type, edges, i);
  g.drawImage(sp.c, tx * T, ty * T, sp.w, sp.h);
}

/** A blueprint footprint of w x h tiles: a blue wash and a dashed outline (border 1: the outline alone). */
export function ghostSprite(w = 1, h = 1, border = 0) {
  const W = w * 16, Hh = h * 16, key = skey('ghost', (border ? 4096 : 0) + (w & 63) * 64 + (h & 63)), hit = peek(key);
  if (hit) return hit;
  return bake(key, W, Hh, 0, 0, (p) => {
    if (!border) wash(p, 0, 0, W, Hh, P.shallow, 0.3);
    for (const [y, y1] of [[0, 1], [Hh - 1, Hh - 2]]) for (let x = 0; x < W; x++) if ((x & 7) < 3 || (x & 7) > 4) { p.px(x, y, P.frost); wash(p, x, y1, 1, 1, P.ink, 0.4); }
    for (const [x, x1] of [[0, 1], [W - 1, W - 2]]) for (let y = 1; y < Hh - 1; y++) if ((y & 7) < 3 || (y & 7) > 4) { p.px(x, y, P.frost); wash(p, x1, y, 1, 1, P.ink, 0.4); }
  }, { outline: false });
}

/** The support-plan stripe tile: orange diagonal stripes, 2 px wide. */
export function stripeSprite() {
  const hit = peek('stripes');
  if (hit) return hit;
  return bake('stripes', 16, 16, 0, 0, (p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (((x + y) & 7) < 2) p.px(x, y, P.orange); }, { outline: false });
}
/** A preview tile (stamp, carve, place): a green wash in a frame (ok), or a red one with a cross in it (blocked). */
export function previewSprite(ok) {
  const hit = peek(ok ? 'pv:1' : 'pv:0');
  if (hit) return hit;
  return bake(ok ? 'pv:1' : 'pv:0', 16, 16, 0, 0, (p) => {
    const edge = ok ? P.flame : P.peach;
    wash(p, 0, 0, 16, 16, ok ? P.moss3 : P.danger, 0.42);
    p.hl(1, 1, 14, edge); p.hl(1, 14, 14, edge); p.vl(1, 1, 14, edge); p.vl(14, 1, 14, edge);
    if (!ok) for (let k = 4; k < 12; k++) { p.px(k, k, edge); p.px(15 - k, k, edge); }
  }, { outline: false });
}
/** The order line / route preview: 2 x 2 px dashes marching along the tile centres (world units). */
export function pixelPath(g, path, w, time = 0, style = null) {
  const st = style || PATH_ORDER;
  const off = (time * st.speed) % 12, half = st.size / 2, core = st.core / 2;
  let run = 0;
  for (let j = 1; j < path.length; j++) {
    const a = path[j - 1], b = path[j];
    const ax = (a % w + 0.5) * T, ay = (((a / w) | 0) + 0.5) * T, bx = (b % w + 0.5) * T, by = (((b / w) | 0) + 0.5) * T;
    const len = Math.max(Math.abs(bx - ax), Math.abs(by - ay)), n = Math.max(1, Math.round(len / 2));
    for (let k = 0; k < n; k++, run += 2) {
      if ((run + 12 - off) % 12 >= 6) continue;
      const x = Math.round((ax + ((bx - ax) * k) / n) / 2) * 2, y = Math.round((ay + ((by - ay) * k) / n) / 2) * 2;
      g.fillStyle = P.ink; g.fillRect(x - half, y - half, st.size, st.size);
      g.fillStyle = st.c; g.fillRect(x - core, y - core, st.core, st.core);
    }
  }
}
/** Path styles: the order line (flame dashes) and the raid route preview (danger dashes, wider, flowing from the edge). */
const PATH_ORDER = Object.freeze({ c: P.flame, size: 8, core: 4, speed: 16 });
export const PATH_ROUTE = Object.freeze({ c: P.danger, size: 8, core: 4, speed: 10 });

/**
 * The threat edge marker (doc 9.4 Omen): an edge bar and a red arrowhead pointing into the map from the side the
 * threat comes from ('n' points south, and so on), 15 x 15 px, outlined in ink. Drawn at a constant
 * screen size by the renderer (render/threat.js); bright: the pulse frame (orange and gold).
 */
const EDGE_N = { n: 0, e: 1, s: 2, w: 3 };
export function edgeMarker(side = 'n', bright = false) {
  const key = skey('edgemark', (EDGE_N[side] | 0) * 2 + (bright ? 1 : 0)), hit = peek(key);
  if (hit) return hit;
  return bake(key, 15, 15, 7.5, 7.5, (p) => {
    // a bar for the map edge, then a solid arrowhead pointing into the map (side n: down), turned by
    // quarter steps for the other sides (pixel exact)
    const rows = ['XXXXXXXXXXXXX', '.............', 'XXXXXXXXXXXXX', '.XXXXXXXXXXX.', '..XXXXXXXXX..', '...XXXXXXX...', '....XXXXX....', '.....XXX.....', '......X......'];
    const c = bright ? P.orange : P.danger, hi = bright ? P.flame : P.peach;
    const put = (x, y, col) => {
      const t = EDGE_N[side] | 0; let u = x, v = y;
      for (let k = 0; k < t; k++) { const nu = 12 - v; v = u; u = nu; } // quarter turns clockwise about the 13 x 13 box
      p.px(u + 1, v + 1, col);
    };
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < 13; i++) if (rows[j][i] === 'X') put(i, j + 2, j === 0 ? P.ember1 : j === 2 ? hi : (i === 6 && j > 3) || (j === 3 && i > 2 && i < 10) ? (bright ? P.gold : P.ember1) : c);
  });
}

// ---- Strategic pips --------------------------------------------------------------------------------------
/** 4 x 4 role glyphs (ink inside the pip). */
const ROLE_G = {
  miner: ['XXX.', '.X.X', '.X..', 'X...'], builder: ['.XX.', '.XX.', '.X..', 'X...'], crafter: ['XXXX', 'X..X', 'X..X', '....'],
  hauler: ['XXXX', 'X..X', 'XXXX', '....'], generalist: ['.XX.', 'X..X', 'X..X', '.XX.'],
};
const FILL = { colonist: P.gold, drafted: P.orange, foe: P.danger, beast: P.ember1 };
const PIP_KIND = { colonist: 0, foe: 1, beast: 2 }, ROLE_N = { miner: 0, builder: 1, crafter: 2, hauler: 3, generalist: 4 };
/**
 * A cached pip sprite (10 x 10 px). o: { kind 'colonist' | 'foe' | 'beast', role, mood 0-100, drafted, job, alert }.
 * The mood ring shows mood in 8 steps.
 */
export function pipSprite(o = {}) {
  const kind = o.kind || 'colonist', col = kind === 'colonist';
  const ms = col ? Math.max(1, Math.min(8, Math.round(((o.mood ?? 60) / 100) * 8))) : 0;
  const badge = !col ? 0 : o.drafted ? 1 : o.alert ? 2 : o.job ? 3 : 0;
  const role = col ? (ROLE_G[o.role] ? o.role : 'generalist') : '';
  const mood = o.mood ?? 60, mci = !col ? 0 : mood >= 60 ? 0 : mood >= 35 ? 1 : 2;
  const key = skey('pip', (PIP_KIND[kind] ?? 3) * 4096 + (col ? ROLE_N[role] : 0) * 512 + ms * 32 + badge * 4 + mci), hit = peek(key);
  if (hit) return hit;
  return bake(key, PIP_PX + 2, PIP_PX + 2, (PIP_PX + 2) / 2, (PIP_PX + 2) / 2, (p) => {
    const c = col && o.drafted ? FILL.drafted : FILL[kind] || FILL.colonist;
    p.disc(6, 6, 5, P.ink); p.disc(6, 6, 4, c);
    p.px(4, 3, P.flame === c ? P.bone : P.flame); // the lit top-left
    if (col) {
      const mc = (o.mood ?? 60) >= 60 ? P.moss3 : (o.mood ?? 60) >= 35 ? P.gold : P.danger;
      // the mood ring: the outline ring pixels clockwise from the top, as far as the mood goes
      for (let k = 0; k < 28; k++) {
        const a = -Math.PI / 2 + (k / 28) * Math.PI * 2;
        if (k / 28 >= ms / 8) break;
        p.px(Math.round(6 + Math.cos(a) * 5.2 - 0.5), Math.round(6 + Math.sin(a) * 5.2 - 0.5), mc);
      }
      glyph(p, ROLE_G[role], 4, 4, P.umber0);
      if (badge) { const bc = badge === 1 ? P.danger : badge === 2 ? P.orange : P.shallow; p.rect(8, 0, 4, 4, P.ink); p.rect(9, 1, 2, 2, bc); }
    } else {
      p.ring(6, 6, 3, P.bone);
      if (kind === 'foe') { p.px(5, 5, P.ink); p.px(7, 5, P.ink); p.px(6, 7, P.ink); }
      else { p.px(5, 6, P.ink); p.px(7, 6, P.ink); p.px(6, 5, P.ink); }
    }
  }, { outline: false });
}
/** One pip at world (x, y); its size is constant on screen (z = zoom): PIP_PT points. */
export function drawPip(g, x, y, z, o = {}) {
  const sp = pipSprite(o), k = (PIP_PT / PIP_PX) / z / NPX; // world units per sprite px / NPX
  g.drawImage(sp.c, x - sp.ax * k, y - sp.ay * k, sp.w * k, sp.h * k);
}
/** A raid blob: a red disc around the members' world points (flat [x, y, ...]) with the count. */
export function drawRaidBlob(g, pts, z, n) {
  const k = 1 / z;
  if (!pts || pts.length < 2) return;
  let cx = 0, cy = 0;
  const m = pts.length / 2;
  for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cy += pts[i + 1]; }
  cx /= m; cy /= m;
  let r = 0;
  for (let i = 0; i < pts.length; i += 2) r = Math.max(r, Math.hypot(pts[i] - cx, pts[i + 1] - cy));
  r += 16 * k;
  const sp = bake('raidhull', 32, 32, 16, 16, (p) => {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16);
      if (d > 15.5) continue;
      if (d > 14.5) p.px(x, y, P.danger); else wash(p, x, y, 1, 1, P.ember1, 0.3);
    }
  }, { outline: false });
  g.drawImage(sp.c, cx - r, cy - r, r * 2, r * 2);
  drawPip(g, cx, cy, z, { kind: 'foe' });
  const px = 16 * k;
  g.font = `700 ${px}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 3 * k; g.strokeStyle = P.ink; g.strokeText(String(n ?? m), cx, cy + r * 0.62);
  g.fillStyle = P.bone; g.fillText(String(n ?? m), cx, cy + r * 0.62);
}

/** Kit parts drawn in a 16 x 16 px cell (origin at the cell's top-left) for the contact sheet and KIT_PARTS. */
export const MARK_PARTS = {
  desig: () => {}, // the corner brackets: part of markSprite
  ghost: (p) => { const sp = ghostSprite(1, 1); p.g.drawImage(sp.c, p.ox, p.oy); },
  zonetint: (p, o) => { const sp = zoneSprite(o.type || 'stockpile', 15, 0); p.g.drawImage(sp.c, p.ox, p.oy); },
  pip: (p, o) => { const sp = pipSprite(o); p.g.drawImage(sp.c, p.ox + 2, p.oy + 2); },
  moodring: () => {}, roleglyph: () => {}, foeglyph: () => {}, 'badge.draft': () => {}, count: () => {},
  raidblob: () => {},
};
for (const [, kind] of [...DESIG_MARKS, [0, 'cancel']]) MARK_PARTS[`glyph.${kind}`] = (p) => { const sp = markSprite(kind); p.g.drawImage(sp.c, p.ox, p.oy); };
