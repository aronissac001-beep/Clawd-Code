// v0.9 CMB: wound marks on sprites (owner CMB; render only, behind COMBAT2 through js/game/threat/wear.js combat2On).
// A hurt colonist or foe shows what is wrong with them on the map (js/game/people/health.js woundMarks):
//   bleeding   two blood pixels on the body and a drop that falls to the feet (render time only)
//   bandaged   a pale band round the brow (a tended wound on the head) or across the body, a
//              small pale cuff on a tended arm or leg
//   limping    while walking the figure dips a pixel on every other step (a leg under half its hp, or a broken leg)
// Marks are a few whole art pixels drawn straight onto the frame after the sprite (no bake, no cache), at the sprite's
// scale (its height over the 24-row cell), so they stay crisp and cost almost nothing. Original art.

import { PAL } from './palette.js';
import { TICKS_PER_DAY } from '../../game/core/time.js';
import { combat2On } from '../../game/threat/wear.js';
import { woundMarks } from '../../game/people/health.js';

const CELL = 24;   // the colonist cell (art px), feet on row 20 (js/engine/art/people.js)
const BANDAGED = 3 * TICKS_PER_DAY;   // a tended wound is bandaged this long: a lost limb keeps its wound for good
/** The marks of entity e now, or null (COMBAT2 off, or nothing to show). */
export function marksOf(e) {
  const mk = combat2On() ? woundMarks(e) : null;
  if (mk && mk.bandage) for (const w of e.hp.wounds || []) if (w.tended > 0 && w.kind !== 'fracture' && (w.age | 0) < BANDAGED) mk[w.part === 0 ? 'brow' : w.part > 3 ? 'leg' : w.part > 1 ? 'arm' : 'body'] = true;
  return mk;
}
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
  const top = sp.ty || 13, B = sp.body || { x: CELL / 2 - 3, w: 6 };   // where the body starts and how broad it is (folk2.js folkBox)
  const band = (x, y, w) => { g.fillStyle = '#fff6e2'; g.fillRect(dx + x * u, dy + y * u, w * u, u); g.fillStyle = '#d8c8c4'; g.fillRect(dx + (x + w - 1) * u, dy + (y + 1) * u, u, u); };
  if (mk.brow && sp.head) band(sp.head.x, sp.head.y + 1, sp.head.w);
  if (mk.body) band(B.x, top + 1, B.w);
  g.fillStyle = '#fff6e2';
  if (mk.arm) g.fillRect(dx + B.x * u, dy + (top + 2) * u, u, u);
  if (mk.leg) g.fillRect(dx + (B.x + 1) * u, dy + 19 * u, 2 * u, u);
  if (mk.bleed) {
    const red = PAL.danger || PAL.ember1;
    const px = (y) => { g.fillStyle = red; g.fillRect(dx + (B.x + (B.w >> 1)) * u, dy + y * u, u, u); };
    px(top + 1); px(top + 2);
    if (!reduce) px(Math.min(20, top + 3 + ((time * 5 + id * 0.61) | 0) % 6));   // a drop that falls to the ground
  }
}
