// v0.9 CMB: wound marks on sprites (owner CMB; render only, behind COMBAT2 through js/game/threat/wear.js combat2On).
// A hurt colonist or foe shows what is wrong with them on the map (js/game/people/health.js woundMarks):
//   bleeding   two blood pixels on the body and a drop that falls to the feet (render time only)
//   bandaged   a pale strip with an ink edge across the chest (a tended wound)
//   limping    while walking the figure dips a pixel on every other step (a leg under half its hp, or a broken leg)
// Marks are a few whole art pixels drawn straight onto the frame after the sprite (no bake, no cache), at the sprite's
// scale (its height over the 24-row cell), so they stay crisp and cost almost nothing. Original art.

import { PAL } from './palette.js';
import { combat2On } from '../../game/threat/wear.js';
import { woundMarks } from '../../game/people/health.js';

const CELL = 24;   // the colonist cell (art px), feet on row 20 (js/engine/art/people.js)
/** The marks of entity e now, or null (COMBAT2 off, or nothing to show). */
export const marksOf = (e) => (combat2On() ? woundMarks(e) : null);
/** The limp: device px the figure dips now (0 or one art px). */
export function limpDip(mk, walking, time, id, sp) {
  if (!mk || !mk.limp || !walking || !sp) return 0;
  const u = Math.max(1, Math.round(sp.h / CELL));
  return (((time * 4 + id * 0.37) | 0) & 1) ? u : 0;
}
/** Draw the marks over a sprite drawn at (dx, dy). */
export function drawMarks(g, mk, dx, dy, sp, time, id, reduce = false) {
  if (!mk || !sp) return;
  const u = Math.max(1, Math.round(sp.h / CELL));
  const cx = dx + Math.floor(sp.w / 2);   // the body's centre column
  const dy0 = dy; dy += ((sp.ty || 12) - 12) * u;   // drawn for a body that starts on row 12: short people and the seated carry it lower
  const px = (ax, ay, col) => { g.fillStyle = col; g.fillRect(cx + ax * u, dy + ay * u, u, u); };
  if (mk.bandage && sp.head) { const h = sp.head; g.fillStyle = '#fff6e2'; g.fillRect(dx + h.x * u, dy0 + (h.y + 1) * u, h.w * u, u); g.fillStyle = '#d8c8c4'; g.fillRect(dx + (h.x - 1) * u, dy0 + (h.y + 1) * u, u, 2 * u); }
  else if (mk.bandage) {
    g.fillStyle = PAL.ink; g.fillRect(cx - 3 * u, dy + 11 * u, 6 * u, 3 * u);
    g.fillStyle = PAL.bone; g.fillRect(cx - 2 * u, dy + 12 * u, 4 * u, u);
  }
  if (mk.bleed) {
    const red = PAL.danger || PAL.ember1;
    px(1, 13, red); px(0, 14, red);
    if (!reduce) { const ph = Math.min(((time * 5 + id * 0.61) | 0) % 6, 18 - (sp.ty || 12)); px(1, 15 + ph, red); }
  }
}
