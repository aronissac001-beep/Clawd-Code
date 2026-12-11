// Water art (track WATER of the v0.7 content pass): the kit art of the two mist fountains (keys struct.spraybasin and
// struct.tieredfountain on base 'fountainwork'). The live water (jets, spray, the drifting mist, waterfalls, foam and
// ripples) is drawn each frame by js/engine/render/waterfx.js; the baked sprite is the stonework and a still pool.
//
// Pure (no DOM at import): keys.js registers the keys from WATER_STRUCTS; index.js merges WATER_PARTS into the kit and
// WATER_TOP into the tops. Colours only from palette.js (docs/ART-STYLE.md 2); bake() adds the 1 px ink outline.
// Native px: 16 per tile, (0, 0) the footprint's top-left; o.W, o.H the footprint in native px.

import { PAL as P, RAMP } from './palette.js';

const kOf = (o) => (o.key || '').replace(/^struct\./, '');

/** [def id, base, tint, w, h] as keys.js registers them (struct.<id>, stage 2). */
export const WATER_STRUCTS = Object.freeze([['spraybasin', 'fountainwork', 'stone', 1, 1], ['tieredfountain', 'fountainwork', 'stone', 2, 2]]);
/** Height (px) the base draws above its footprint. */
export const WATER_TOP = Object.freeze({ fountainwork: 16 });

/** A round basin: a lit stone rim round a pool with a highlight crescent. */
function basin(p, cx, cy, rx, ry, r) {
  p.shadow(cx, cy + ry + 1, rx, 1, 6);
  p.ellipse(cx, cy + 1, rx, ry, r[0]);
  p.ellipse(cx, cy, rx, ry, r[2]);
  p.ellipse(cx, cy, rx - 1, ry - 1, r[1]);
  p.ellipse(cx, cy + 0.5, rx - 2, ry - 1.5, P.deep);
  p.ellipse(cx, cy + 0.5, rx - 3, ry - 2, P.water);
  p.hl(Math.round(cx - rx + 3), Math.round(cy - ry + 2), Math.max(2, Math.round(rx * 0.6)), P.shallow);
  p.px(Math.round(cx + rx - 4), Math.round(cy + 1), P.mist);
}

export const WATER_PARTS = Object.freeze({
  fountainwork(p, o) {
    const g = RAMP.granite, pale = RAMP.pale, k = kOf(o);
    if (k === 'tieredfountain') {
      // a wide lower basin, a carved column, a shell bowl and a finial that the jets rise from
      basin(p, 16, 22, 15, 8, g);
      for (const x of [4, 10, 22, 28]) p.px(x, 27, g[3]);          // carved rim notches
      p.rect(14, 6, 4, 14, g[1]); p.vl(14, 6, 14, g[2]); p.vl(17, 6, 14, g[0]);
      p.hl(13, 19, 6, g[0]);
      basin(p, 16, 7, 7, 3, pale);
      p.rect(15, -4, 2, 8, pale[1]); p.vl(15, -4, 8, pale[2]);
      p.ellipse(16, -6, 2, 2, pale[2]); p.px(15, -7, P.bone);
      // water sheeting from the bowl lip into the lower pool
      for (const x of [10, 13, 19, 22]) { p.vl(x, 9, 6, P.shallow); p.px(x, 15, P.mist); }
      return;
    }
    // spray basin: one carved bowl on a short stem over a stone footing, a spout in the middle
    p.rect(2, 12, 12, 3, g[0]); p.hl(2, 12, 12, g[2]);
    p.rect(6, 6, 4, 7, g[1]); p.vl(6, 6, 7, g[2]); p.vl(9, 6, 7, g[0]);
    basin(p, 8, 5, 7, 4, g);
    p.rect(7, -4, 2, 8, pale[1]); p.vl(7, -4, 8, pale[2]); p.px(7, -5, P.bone);
    p.px(5, 1, P.mist); p.px(11, 2, P.mist);
  },
});
