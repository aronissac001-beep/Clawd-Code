// v0.9 WSH: furniture quality trims (owner WSH; WORKSHOP2 only). Drawn over a finished piece of furniture by
// js/engine/render/entities.js drawBuilding, in world pixels (TILE per tile), 2-pixel art pixels like the kit:
//   Fine         a brass stud at each lower corner
//   Superior     brass studs and a brass edge along the foot
//   Masterwork   gold corners, a gold edge and a small glint at the top
//   Legendary    as Masterwork, with an ember-red gem set in the middle of the edge
//   broken       a dark crack across the piece (whatever its quality)
// Nothing is drawn for Crude and Plain pieces in good repair, or while WORKSHOP2 is off.

import { PAL } from './palette.js';
import { structDef } from '../../game/core/content.js';
import { wsh2On } from '../../game/work/repair.js';
import { furnWear, wearBand } from '../../game/work/wear.js';

const P = 2;   // one art pixel in world pixels
const px = (g, c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w * P, h * P); };

/** The trim of a quality (0 none .. 4 legendary) and whether broken, or null when nothing shows. */
export function trimOf(s, b) {
  if (!wsh2On() || !b || b.st !== 'done') return null;
  const d = structDef(b.def);
  if (!d || d.kind !== 'furniture') return null;
  const q = b.q | 0, broken = wearBand(furnWear(s, b)) >= 4;
  if (q < 2 && !broken) return null;
  return { q, broken };
}

/** Draw the trim of finished furniture b (w x h tiles) at its tile, T world pixels a tile. */
export function drawFurnTrim(g, s, b, w, h, T) {
  const tr = trimOf(s, b);
  if (!tr) return;
  const x0 = b.x * T, y0 = b.y * T, x1 = (b.x + w) * T, y1 = (b.y + h) * T;
  const metal = tr.q >= 4 ? PAL.gold : PAL.sand || PAL.gold;
  if (tr.q >= 2) { px(g, PAL.ink, x0 + 2, y1 - 6, 2, 2); px(g, metal, x0 + 2, y1 - 6); px(g, PAL.ink, x1 - 6, y1 - 6, 2, 2); px(g, metal, x1 - 4, y1 - 6); }
  if (tr.q >= 3) px(g, metal, x0 + 6, y1 - 4, Math.max(1, ((x1 - x0) - 12) / P), 1);
  if (tr.q >= 4) {
    px(g, PAL.flame, x0 + ((x1 - x0) >> 1) - 1, y0 + 2);   // the glint
    px(g, metal, x0 + 2, y0 + 2, 1, 2); px(g, metal, x1 - 4, y0 + 2, 1, 2);
  }
  if (tr.q >= 5) { const cx = x0 + ((x1 - x0) >> 1) - 2; px(g, PAL.ink, cx - 1, y1 - 6, 2, 2); px(g, PAL.ember1, cx, y1 - 5); }
  if (tr.broken) {
    g.strokeStyle = 'rgba(28,20,16,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x0 + 6, y0 + 8); g.lineTo(x0 + (x1 - x0) * 0.45, y0 + (y1 - y0) * 0.5); g.lineTo(x0 + (x1 - x0) * 0.35, y1 - 6); g.lineTo(x1 - 8, y1 - 10); g.stroke();
  }
}
