// Pixel-art thumbnails for the UI (owner I; UI pass 2): a build card's structure or furniture, a stamp's
// main piece and the colonist sheet's medallion figure, drawn with the world's own painters
// (js/engine/art) into a small canvas at the device's pixel ratio, nearest-neighbour. Every helper
// returns null when a key has no art, so a caller falls back to its SVG icon.
// W4.4 (EMBERCROWN-WORLD.md 7.2 item 6): colonists and world figures show a 32 x 32 portrait bust
// (js/engine/art/portrait.js, cached per colonist; figures in an LRU of 32) at a whole number of device pixels
// per art pixel, cropped round, in place of the scaled 16 px figure (medallions, party, letters, Annals).
import { h } from './kit.js';
import { kitSprite, drawArt, colonistSprite } from '../engine/art/index.js';
import { artMeta } from '../engine/art/keys.js';
import { colonistPortrait, figurePortrait, PORTRAIT_PX } from '../engine/art/portrait.js';
import { officeOf } from '../game/colony/offices.js';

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

const keyOf = (d) => (d && d.art && artMeta(d.art) ? d.art : d && artMeta(d.id) ? d.id : null);

/** A size x size canvas of a structure def's art (one tile of a floor or ground), or null. */
export function defThumb(d, size = 44) {
  try {
    const key = keyOf(d);
    if (!key) return null;
    const meta = artMeta(key);
    if (meta.kind === 'struct' || meta.kind === 'item') return fitSprite(kitSprite(key, 2, {}), size);
    if (meta.kind === 'floor' || meta.kind === 'ground') {
      const out = surface(size);
      if (!out) return null;
      const inset = 6, k = (size - inset * 2) / TILE;
      out.g.save(); out.g.translate(inset, inset); out.g.scale(k, k);
      drawArt(out.g, key, 0, 0, { tx: 0, ty: 0 });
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
