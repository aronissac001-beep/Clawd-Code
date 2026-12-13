// v0.9 KID: child and teen sprites (owner KID; render only, behind CHILD2 through js/game/people/childhood.js child2On).
// A child or teen is drawn from their adult sprite with art-pixel rows taken out of the body (torso and legs), so the
// feet stay on the ground row, the head keeps its size and the figure stands shorter: a child loses CHILD_ROWS rows, a
// teen TEEN_ROWS. Rows are copied whole (no smoothing), so the pixel art stays crisp. Each small sprite is cached on the
// adult sprite record (a WeakMap), so the cost is one bake per pose, as for the adult.

import { FAMILY } from '../../data/visitors.js';
import { child2On } from '../../game/people/childhood.js';

const CELL = 24;   // the colonist cell (art px), feet on row 20 (js/engine/art/people.js)
/** Art rows dropped (cell rows, top 0): torso and legs, never the head or the feet. */
const CHILD_ROWS = Object.freeze([11, 13, 14, 16, 18]);
const TEEN_ROWS = Object.freeze([13, 17]);
const CACHE = new WeakMap();

/** 0 adult, 1 teen, 2 child (by age; adults and anything without an age: 0). */
export function youthOf(c) {
  if (!c || c.age === undefined || c.age === null) return 0;
  const a = c.age | 0;
  return a < FAMILY.childTo ? 2 : a < FAMILY.teenTo ? 1 : 0;
}

function shrink(sp, drop) {
  const src = sp.c, w = src.width, h = src.height, k = Math.max(1, Math.round(h / CELL));
  if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return sp;
  const c = typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  // copy from the bottom up, skipping the dropped rows, so everything above them moves down
  const rows = Math.floor(h / k);
  let dy = rows - 1;
  for (let sy = rows - 1; sy >= 0; sy--) {
    if (drop.includes(sy)) continue;
    g.drawImage(src, 0, sy * k, w, k, 0, dy * k, w, k);
    dy--;
  }
  return { ...sp, c, flash: null, rim: null, k: sp.k ? `${sp.k}:y${drop.length}` : undefined };
}

/** The sprite to draw for colonist e: their adult sprite sp, or a shorter child or teen one (CHILD2 only). */
export function youthSprite(sp, e) {
  if (!sp || !sp.c || !child2On()) return sp;
  const y = youthOf(e);
  if (!y) return sp;
  let m = CACHE.get(sp);
  if (!m) CACHE.set(sp, (m = [null, null, null]));
  return m[y] || (m[y] = shrink(sp, y === 2 ? CHILD_ROWS : TEEN_ROWS));
}
