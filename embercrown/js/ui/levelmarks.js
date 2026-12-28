// The orders between the levels on the map (v0.12.2): stairs, ramps, channels, laid floors, stairs coming out, charges and
// roofs being opened are kept in a list of their own (work/vdig.js), not in the tile marks the overlay draws, so they showed
// only while their tool was open. This draws them always, as signs of the same kind as Mine and Chop (engine/art/marks.js).
//
//   levelMarks(s, getZ)   the draw hook: hook(g, state, view)

import { TILE, W, H, PLANE } from '../game/core/grid.js';
import { vdigList, vdigAt, VD } from '../game/work/vdig.js';
import { removeMarksOn } from '../game/tools/levels.js';
import { markSprite } from '../engine/art/index.js';

const SIGN = Object.freeze({ [VD.STAIR]: 'stairs', [VD.BSTAIR]: 'stairs', [VD.RAMP]: 'ramp', [VD.CHANNEL]: 'channel', [VD.FLOOR]: 'layfloor', [VD.REMOVE]: 'takeout', [VD.BLAST]: 'blast', [VD.OPENROOF]: 'openroof' });
const T = TILE;

export function levelMarks(s, getZ) {
  return (g, st, view) => {
    const list = vdigList(s);
    if (!list.length) return;
    const b = getZ() * PLANE, x0 = Math.floor(view.x0 / T), x1 = Math.floor(view.x1 / T), y0 = Math.floor(view.y0 / T), y1 = Math.floor(view.y1 / T);
    const draw = (i, sign, same) => {
      const x = i % W, y = (i / W) | 0;
      if (x < x0 || x > x1 || y < y0 || y > y1) return;
      const n = y > 0 && same(i - W), q = y < H - 1 && same(i + W), w = x > 0 && same(i - 1), e = x < W - 1 && same(i + 1);
      const sp = markSprite(sign, (n || w ? 0 : 1) | (n || e ? 0 : 2) | (q || w ? 0 : 4) | (q || e ? 0 : 8));
      g.drawImage(sp.c, x * T, y * T, sp.w, sp.h);
    };
    const a = g.globalAlpha, sm = g.imageSmoothingEnabled;
    g.globalAlpha = 0.85; g.imageSmoothingEnabled = false;
    for (const [i, k] of list) if (k !== VD.REMOVE && i >= b && i < b + PLANE && SIGN[k]) draw(i - b, SIGN[k], (j) => vdigAt(s, b + j) === k);
    // a stair or ramp that comes out shows on both its levels: the piece, and the top that opens over it
    if (list.some((q) => q[1] === VD.REMOVE)) { const on = new Set(removeMarksOn(s, getZ()).map((i) => i - b)); for (const i of on) draw(i, SIGN[VD.REMOVE], (j) => on.has(j)); }
    g.globalAlpha = a; g.imageSmoothingEnabled = sm;
  };
}
