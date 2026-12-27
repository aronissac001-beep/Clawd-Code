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
  // Kindled: no loose studs at the feet. The best pieces carry one small gold star at the top corner; the card says the rest.
  if (tr.q >= 4) { const cx = x1 - 6, cy = y0 + 4; px(g, '#1d1226', cx - 2, cy, 3, 1); px(g, '#1d1226', cx, cy - 2, 1, 3); px(g, tr.q >= 5 ? '#ff9a5c' : metal, cx, cy); }
  if (tr.broken) {
    g.strokeStyle = 'rgba(28,20,16,0.85)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x0 + 6, y0 + 8); g.lineTo(x0 + (x1 - x0) * 0.45, y0 + (y1 - y0) * 0.5); g.lineTo(x0 + (x1 - x0) * 0.35, y1 - 6); g.lineTo(x1 - 8, y1 - 10); g.stroke();
  }
}
