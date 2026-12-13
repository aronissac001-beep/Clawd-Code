// v0.9 VIS: guest sprites (owner VIS; render only, behind GUESTS2 through js/game/colony/guests.js guests2On).
// A tavern guest is drawn from their colonist sprite (the saved look) with the prop of their kind in hand: a lute for a
// bard, a scroll for a poet, a ribbon for a dancer, a book for a scholar, a spear for an adventurer, a staff for a
// pilgrim, a purse for merchants' kin (js/data/guests.js GUEST_PROPS). Props are tiny palette grids (original art) drawn
// whole-pixel at the cell's hand (no smoothing), cached per sprite record and kind (a WeakMap), so the cost is one bake
// per pose. guestIcon(kind, px) bakes the same prop large for the Guests list.

import { PAL } from './palette.js';
import { GUEST_PROPS } from '../../data/guests.js';
import { guests2On } from '../../game/colony/guests.js';

const CELL = 24;   // the colonist cell (art px), feet on row 20 (js/engine/art/people.js)
const C = Object.freeze({ o: PAL.ink, b: PAL.umber1, w: PAL.umber3, t: PAL.tan, h: PAL.umber0, p: PAL.bone, r: PAL.ember1, s: PAL.slate3, y: PAL.gold, v: PAL.plum1, g: PAL.moss3 });
/** Props, top row first; '.' is clear. At most 7 x 10 art px. */
export const PROPS = Object.freeze({
  lute: ['...b', '...b', '..bb', '.ww.', 'wwhw', 'wwww', '.ww.'],
  scroll: ['tppt', '.pp.', '.pp.', '.pp.', 'tppt'],
  ribbon: ['rr..', '.rr.', '..rr', '.rr.', 'rr..', '.rr.'],
  book: ['rrrr', 'rppr', 'rppr', 'rrrr'],
  spear: ['.s.', 'sss', '.b.', '.b.', '.b.', '.b.', '.b.', '.b.', '.b.', '.b.'],
  staff: ['bb.', 'b.b', '..b', '..b', '..b', '..b', '..b', '..b', '..b', '..b'],
  purse: ['.y.', 'yty', 'tyt', 'ttt'],
});
/** Where a prop sits in the cell (art px, its top-left): the right hand. */
const AT = Object.freeze({ lute: [16, 10], scroll: [16, 11], ribbon: [16, 9], book: [16, 12], spear: [17, 4], staff: [17, 5], purse: [16, 13] });
const CACHE = new WeakMap();

function canvasOf(w, hgt) {
  if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
  const c = typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined' ? new OffscreenCanvas(w, hgt) : document.createElement('canvas');
  c.width = w; c.height = hgt;
  return c;
}
/** Paint prop `id` into context g at art px (x, y), k device px per art px. */
export function paintProp(g, id, x, y, k, outline = true) {
  const rows = PROPS[id];
  if (!rows) return;
  const on = (r, q) => r >= 0 && r < rows.length && q >= 0 && q < rows[r].length && rows[r][q] !== '.';
  if (outline) {                                    // a one-pixel ink outline, so the prop reads against the body
    g.fillStyle = PAL.ink;
    for (let r = -1; r <= rows.length; r++) for (let q = -1; q <= 8; q++) {
      if (on(r, q) || !(on(r - 1, q) || on(r + 1, q) || on(r, q - 1) || on(r, q + 1))) continue;
      g.fillRect((x + q) * k, (y + r) * k, k, k);
    }
  }
  for (let r = 0; r < rows.length; r++) for (let q = 0; q < rows[r].length; q++) {
    const ch = rows[r][q];
    if (ch === '.' || !C[ch]) continue;
    g.fillStyle = C[ch];
    g.fillRect((x + q) * k, (y + r) * k, k, k);
  }
}
/** The prop id of a guest kind (null: none). */
export const propOf = (kindId) => GUEST_PROPS[kindId] || null;

/**
 * The sprite of entity e with its guest prop, when e is a tavern guest of a kind with a prop and GUESTS2 is on; else
 * sp unchanged. s: the state (to find the visitor by id).
 */
export function guestSprite(sp, e, s) {
  if (!sp || !e || !e.__visitor || !guests2On() || !s || !s.colony || !Array.isArray(s.colony.visitors)) return sp;
  const v = s.colony.visitors.find((x) => x.id === e.id);
  const prop = v && v.g2 ? propOf(v.kind) : null;
  if (!prop || !sp.c) return sp;
  let m = CACHE.get(sp);
  if (!m) CACHE.set(sp, (m = new Map()));
  const hit = m.get(prop);
  if (hit) return hit;
  const src = sp.c, w = src.width, hgt = src.height, k = Math.max(1, Math.round(hgt / CELL));
  const c = canvasOf(w, hgt);
  if (!c) return sp;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0);
  const [ax, ay] = AT[prop];
  paintProp(g, prop, Math.min(ax, Math.floor(w / k) - 4), ay, k);
  const out = { ...sp, c, flash: null, rim: null, k: sp.k ? `${sp.k}:g${prop}` : undefined };
  m.set(prop, out);
  return out;
}

/** A Guests list icon: kind's prop on a plain round, `px` CSS px square (a canvas element, or null outside a page). */
export function guestIcon(kindId, px = 40) {
  if (typeof document === 'undefined') return null;
  const prop = propOf(kindId) || 'purse', rows = PROPS[prop];
  const n = 11, k = Math.max(1, Math.floor((px * 2) / n));
  const c = document.createElement('canvas');
  c.width = n * k; c.height = n * k;
  c.style.width = px + 'px'; c.style.height = px + 'px';
  c.style.imageRendering = 'pixelated';
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = PAL.slate1;
  g.beginPath(); g.arc(c.width / 2, c.height / 2, c.width / 2, 0, Math.PI * 2); g.fill();
  const w = Math.max(...rows.map((r) => r.length)), hh = rows.length;
  paintProp(g, prop, Math.floor((n - w) / 2), Math.floor((n - hh) / 2), k, false);
  c.setAttribute('aria-hidden', 'true');
  return c;
}
