// Pixel-art thumbnails for the UI (owner I; UI pass 2): a build card's structure or furniture, a stamp's
// main piece and the colonist sheet's medallion figure, drawn with the world's own painters
// (js/engine/art) into a small canvas at the device's pixel ratio, nearest-neighbour. Every helper
// returns null when a key has no art, so a caller falls back to its SVG icon.
// W4.4 (EMBERCROWN-WORLD.md 7.2 item 6): colonists and world figures show a 32 x 32 portrait bust
// (js/engine/art/portrait.js, cached per colonist; figures in an LRU of 32) at a whole number of device pixels
// per art pixel, cropped round, in place of the scaled 16 px figure (medallions, party, letters, Annals).
import { h } from './kit.js';
import { kitSprite, drawArt, colonistSprite, itemKeyOf } from '../engine/art/index.js';
import { artMeta } from '../engine/art/keys.js';
import { artFor } from '../engine/render/index.js';
import { readPixels } from '../engine/sprites.js';
import { colonistPortrait, figurePortrait, PORTRAIT_PX } from '../engine/art/portrait.js';
import { officeOf } from '../game/colony/offices.js';
import { paintWallLightThumb } from '../engine/art/lights2.js';   // v0.8.7: the wall lights' build card pictures

const TILE = 16;   // world units per tile (grid.js TILE)

function surface(size) {
  const dpr = Math.min(3, Math.max(1, Math.round((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1)));
  const c = h('canvas.ec-thumb', { width: String(size * dpr), height: String(size * dpr), 'aria-hidden': 'true' });
  c.style.width = c.style.height = size + 'px';
  const g = c.getContext('2d');
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.scale(dpr, dpr);
  return { c, g };
}

/** Fit a baked sprite record { c, w, h } (world units) into a size x size canvas, centred, feet low. */
function fitSprite(sp, size, pad = 2) {
  const out = surface(size);
  if (!out || !sp || !sp.c) return null;
  const k = Math.min((size - pad * 2) / sp.w, (size - pad * 2) / sp.h);
  const w = sp.w * k, hh = sp.h * k;
  out.g.drawImage(sp.c, Math.round((size - w) / 2), Math.round(size - pad - hh), w, hh);
  return out.c;
}

// v0.8.7: the key the world draws a def with (index.js installKit): its data art when that is a kit key; a def whose
// art is an icon standing in draws struct.<id>; the wall lights draw their own (lights2.js); else the icon stands in
const DRAWN = new Set(['struct', 'item', 'floor', 'ground', 'ext']);
const keyOf = (d) => {
  if (!d) return null;
  const m = d.art ? artMeta(d.art) : null;
  if (m && DRAWN.has(m.kind)) return d.art;
  if (artMeta(`struct.${d.id}`)) return `struct.${d.id}`;
  return d.art && m ? d.art : artMeta(d.id) ? d.id : null;
};

/** What a def is made of when its cost says so: a plank floor is wood, a reinforced wall is stone. */
export const madeOf = (d) => { const c = (d && d.cost) || {}; return c.wood ? 'wood' : c.brick ? 'brick' : c.block ? 'granite' : null; };

const BLANK = Object.freeze({ bld: [], col: [], tick: 0, L: {}, rt: {} });
const MAPPED = new Map();   // def id -> its picture as the map draws it
/** A machine that has a drawer of its own on the map (a lever, a gauge, the alchemist's glass), standing still, as a sprite; else null. */
function mapSprite(d, key) {
  if (MAPPED.has(d.id)) return MAPPED.get(d.id);
  const b = { id: -1, def: d.id, x: 0, y: 0, z: -1, rot: 0, st: 'done', mat: null, link: null, bills: [] }, e = artFor(b);
  if (!e || !e.own) return null;
  const k = kitSprite(key, 2, {}), M = 48, c = h('canvas', { width: String(k.w + M * 2), height: String(k.h + M * 2) }), g = c.getContext('2d');
  g.imageSmoothingEnabled = false; g.translate(M + k.ax, M + k.ay);
  try { e.draw(g, b, { time: 0, scale: 2, reduceMotion: true, state: BLANK }, BLANK); } catch (_) { return null; }
  let x0 = M, y0 = M, x1 = M + k.w - 1, y1 = M + k.h - 1;   // the kit's box, and what stands out of it
  const px = readPixels(c, c.width, c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px[(y * c.width + x) * 4 + 3] > 120) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const o = h('canvas', { width: String(x1 - x0 + 1), height: String(y1 - y0 + 1) });
  o.getContext('2d').drawImage(c, -x0, -y0);
  const sp = { c: o, w: o.width, h: o.height };
  MAPPED.set(d.id, sp);
  return sp;
}

/** A size x size canvas of a structure def's art (one tile of a floor or ground), or null. mat: the material of the one built. */
export function defThumb(d, size = 44, mat = null) {
  try {
    const key = keyOf(d);
    if (!key) return null;
    const meta = artMeta(key), m = mat || (meta.tint === 'mat' || meta.kind === 'floor' ? madeOf(d) : null);
    if (meta.kind === 'ext') { const out = surface(size); return out && paintWallLightThumb(out.g, key, size) ? out.c : null; }
    if (meta.kind === 'struct' || meta.kind === 'item') return fitSprite((meta.kind === 'struct' && mapSprite(d, key)) || kitSprite(key, 2, { mat: m }), size);
    if (meta.kind === 'floor' || meta.kind === 'ground') {
      const out = surface(size);
      if (!out) return null;
      const inset = 6, k = (size - inset * 2) / TILE;
      out.g.save(); out.g.translate(inset, inset); out.g.scale(k, k);
      drawArt(out.g, key, 0, 0, { tx: 0, ty: 0, mat: m || undefined });
      out.g.restore();
      return out.c;
    }
  } catch (_) { /* no art for this key: the icon stands in */ }
  return null;
}

/**
 * Show a 32 x 32 portrait canvas at size css px: the largest whole number of device px per art px that fits
 * (inset px for a ring), centred, cropped round. A small canvas of its own (4 KB), scaled by CSS, pixelated.
 */
function showPortrait(src, size, inset = 0) {
  const dpr = Math.max(1, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  const m = Math.max(1, Math.floor(((size - inset * 2) * dpr) / PORTRAIT_PX));
  const c = h('canvas.ec-thumb.ec-portrait-cv', { width: String(PORTRAIT_PX), height: String(PORTRAIT_PX), 'aria-hidden': 'true' });
  const css = (m * PORTRAIT_PX) / dpr + 'px';
  Object.assign(c.style, { width: css, height: css, imageRendering: 'pixelated', borderRadius: '50%', display: 'block' });
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(src, 0, 0);
  return c;
}

/** The colonist's portrait for a medallion (opt: { s } for the office tint, { inset } for a ring), else the pixel figure, or null. */
export function colonistThumb(c, size = 56, opt = {}) {
  try {
    const office = opt.office ?? (opt.s ? officeOf(opt.s, c.id) : null);
    const cv = colonistPortrait(c, { office });
    if (cv) return showPortrait(cv, size, opt.inset ?? 3);
  } catch (_) { /* fall back to the figure */ }
  try { return fitSprite(colonistSprite(c, 0, false, 2), size, 0); } catch (_) { return null; }
}

/** A realm figure's portrait (Annals, letters, envoys): f a figure row; opt: { seed (the world seed), year, inset }. */
export function figureThumb(f, size = 44, opt = {}) {
  try { const cv = figurePortrait(f, opt); return cv ? showPortrait(cv, size, opt.inset ?? 0) : null; } catch (_) { return null; }
}

const CROP = new Map();   // item art key -> its painted box in the baked sprite

/** An item kind's 16 px art (items.js `art`, else `item.<id>`) in a size x size canvas, or null (the icon stands in). */
export function itemThumb(d, size = 36, mat = null) {
  if (!d) return null;
  try {
    const key = itemKeyOf(d.id, d);
    if (!key || (key === 'item.stone' && d.id !== 'stone')) return null;   // no art of its own: the icon stands in
    const sp = kitSprite(key, 2, { mat: mat || null, n: 3 }), out = surface(size);
    if (!out || !sp || !sp.c) return null;
    // an item's art sits small in the middle of its tile: crop to the painted pixels and fill the box
    const W = sp.c.width, H = sp.c.height;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    const hit = CROP.get(key);
    if (hit) [x0, y0, x1, y1] = hit;
    else try {
      const px = readPixels(sp.c, W, H);   // v0.8.8: through the willReadFrequently canvas
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 120) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    } catch (_) { x1 = -1; }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
    CROP.set(key, [x0, y0, x1, y1]);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, pad = 3, k = Math.min((size - pad * 2) / cw, (size - pad * 2) / ch);
    const w = cw * k, hh = ch * k;
    out.g.drawImage(sp.c, x0, y0, cw, ch, Math.round((size - w) / 2), Math.round((size - hh) / 2), w, hh);
    return out.c;
  } catch (_) { return null; }
}
