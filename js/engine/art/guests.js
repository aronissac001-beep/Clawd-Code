// v0.9 VIS: guest sprites (owner VIS; render only, behind GUESTS2 through js/game/colony/guests.js guests2On).
// A tavern guest is drawn from their colonist sprite (the saved look) with the prop of their kind in hand: a lute for a
// bard, a scroll for a poet, a ribbon for a dancer, a book for a scholar, a spear for an adventurer, a staff for a
// pilgrim, a purse for merchants' kin (js/data/guests.js GUEST_PROPS). Props are tiny palette grids (original art) drawn
// whole-pixel at the cell's hand (no smoothing), cached per sprite record and kind (a WeakMap), so the cost is one bake
// per pose. guestPose(e, s, t): a bard plays, a poet reads and a dancer dances while the tavern is open. guestIcon(kind, px) bakes the same prop large for the Guests list.

import { PAL } from './palette.js';
import { hourOf } from '../../game/core/time.js';
import { openNow } from '../../game/people/perform.js';
import { FRAME } from './people.js';
import { GUEST_PROPS } from '../../data/guests.js';
import { guests2On } from '../../game/colony/guests.js';

const CELL = 24;   // the colonist cell (art px), feet on row 20 (js/engine/art/people.js)
const C = Object.freeze({ b: '#8f5d3e', w: '#c68f58', t: '#d8b272', h: '#3d2830', p: '#f5edda', r: '#d0473e', s: '#b4bcc6', y: '#f8c54e' });   // the colours of folk2.js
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
/** Where a prop sits in the cell (art px, its top-left) for a figure whose body starts on row 13: the near hand. */
const AT = Object.freeze({ lute: [15, 11], scroll: [15, 13], ribbon: [15, 13], book: [15, 14], spear: [15, 4], staff: [14, 5], purse: [15, 16] });
/** Props that stand on the ground: [the column of the shaft]. */
const POLE = Object.freeze({ spear: 1, staff: 2 });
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

const PLAYS = Object.freeze({ lute: FRAME.play, scroll: FRAME.read, ribbon: FRAME.dance });
/** The pose of a guest who gives the room a song, a poem or a dance while the tavern is open (0: none). t: seconds. */
export function guestPose(e, s, t = 0) {
  if (!e || !e.__visitor || !guests2On() || !s || !s.colony || !Array.isArray(s.colony.visitors)) return 0;
  const v = s.colony.visitors.find((x) => x.id === e.id), pose = v && v.g2 && v.g2.st === 'stay' ? PLAYS[propOf(v.kind)] : 0, locs = s.colony.tav && s.colony.tav.locs;
  if (!pose || !locs || !locs.some((l) => (l.id === v.loc || (v.loc === undefined && l.at === v.at)) && openNow(l, hourOf(s.tick)))) return 0;
  return pose + (((t * 1.7 + e.id * 0.37) | 0) & 1);
}

/**
 * The sprite of entity e with its guest prop, when e is a tavern guest of a kind with a prop and GUESTS2 is on; else
 * sp unchanged. s: the state (to find the visitor by id).
 */
export function guestSprite(sp, e, s) {
  if (!sp || !e || !e.__visitor || !guests2On() || !s || !s.colony || !Array.isArray(s.colony.visitors)) return sp;
  const v = s.colony.visitors.find((x) => x.id === e.id);
  const prop = v && v.g2 ? propOf(v.kind) : null;
  if (!prop || !sp.c || (PLAYS[prop] && guestPose(e, s))) return sp;   // while they perform, the pose holds it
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
  const [ax, ay] = AT[prop], low = POLE[prop] ? 0 : Math.min(3, Math.max(0, (sp.ty || 13) - 13));   // short people hold it lower
  paintProp(g, prop, ax, ay + low, k);
  if (POLE[prop]) { const x = ax + POLE[prop], y = ay + PROPS[prop].length; g.fillStyle = PAL.ink; g.fillRect((x - 1) * k, y * k, 3 * k, (21 - y) * k); g.fillStyle = C.b; g.fillRect(x * k, y * k, k, (20 - y) * k); }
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
