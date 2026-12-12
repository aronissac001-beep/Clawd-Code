// v0.8 BRG: the bridge decks (js/data/bridges2.js rows; owner BRG). One base, 'bridgedeck', drawn by key: wood is planks
// on two timber stringers with gaps the water shows through; stone is a paved deck between parapets with the arch
// shadow and open water at the outer edges; metal is a riveted grating on two girders, the water showing through the
// grate holes. The ground layer paints the water under the tile each frame (animated as ever); the deck leaves pixels
// unpainted so it shows. o.rot: 0 (and 2) the crossing runs east-west, 1 (and 3) north-south.
//
// Pure (no DOM at import): keys.js registers the keys from BRIDGE2_STRUCTS; index.js merges BRIDGE2_PARTS into the kit.
// Colours only from palette.js (docs/ART-STYLE.md 2); bake() adds the 1 px ink outline. Native px: 16 per tile.

import { PAL as P, RAMP } from './palette.js';

const kOf = (o) => (o.key || '').replace(/^struct\./, '');

/** [def id, base, tint, w, h] as keys.js registers them (struct.<id>, stage 2). */
export const BRIDGE2_STRUCTS = Object.freeze([['bridge_wood', 'bridgedeck', 'wood', 1, 1], ['bridge_stone', 'bridgedeck', 'stone', 1, 1], ['bridge_metal', 'bridgedeck', 'iron', 1, 1]]);

// The deck runs along v 3-12; v 0-1 and 14-15 stay unpainted (the 1 px ink outline takes v 2 and 13), so a strip of the
// live water shows on both sides of every deck tile; posts, piers and girder ends stand down into it.
export const BRIDGE2_PARTS = Object.freeze({
  bridgedeck(p, o) {
    const k = kOf(o), ns = (o.rot | 0) & 1;
    // (u along the crossing, v across it, 0-15) -> tile px
    const R = (u, v, lu, lv, c) => (ns ? p.rect(v, u, lv, lu, c) : p.rect(u, v, lu, lv, c));
    const X = (u, v, c) => (ns ? p.px(v, u, c) : p.px(u, v, c));
    if (k === 'bridge_stone') {
      const g = RAMP.granite, pale = RAMP.pale;
      R(0, 4, 16, 8, g[1]);                                            // the paving
      for (let u = 0; u < 16; u += 4) R(u, 4, 1, 8, g[0]);             // joints across
      for (const v of [6, 9]) for (let u = 2; u < 16; u += 4) R(u, v, 2, 1, g[0]);
      X(1, 5, g[3]); X(9, 8, g[3]); X(5, 10, P.tan); X(13, 7, g[2]);
      R(0, 3, 16, 1, pale[0]); R(0, 12, 16, 1, g[0]);                  // parapets: lit north edge, shaded south edge
      for (const u of [3, 11]) { X(u, 3, pale[2]); X(u, 12, g[2]); }
      R(5, 13, 6, 2, g[0]); R(6, 14, 4, 1, P.night);                  // the arch ring and its shadow on the water
      R(6, 1, 4, 2, g[2]); X(7, 1, g[3]);
      return;
    }
    if (k === 'bridge_metal') {
      const ir = RAMP.iron;
      R(0, 3, 16, 1, ir[2]); R(0, 12, 16, 1, ir[0]);                  // the two girders
      R(0, 4, 16, 8, ir[1]);                                          // the plates
      for (let v = 5; v < 11; v += 2) for (let u = 1; u < 16; u += 2) X(u, v, ir[0]);   // the tread grating
      for (let u = 0; u < 16; u += 8) R(u, 4, 1, 8, ir[0]);           // plate seams
      for (let u = 2; u < 16; u += 4) { X(u, 4, ir[3]); X(u, 11, ir[3]); }   // rivets
      for (const u of [3, 11]) { R(u, 0, 1, 3, ir[2]); R(u, 13, 1, 3, ir[0]); }   // truss struts into the water
      R(2, 1, 3, 1, ir[1]); R(10, 14, 3, 1, ir[1]);
      return;
    }
    // wood: planks across two stringers (dark seams between them), rope rails, trestle posts standing in the water
    const w = RAMP.wood, dw = RAMP.darkwood;
    R(0, 4, 16, 8, w[2]);
    for (let u = 0; u < 16; u += 3) { R(u, 4, 1, 8, dw[0]); X(u + 1, 4, w[3]); }
    for (let u = 1; u < 16; u += 3) X(u + ((u / 3) | 0) % 2, 6 + (u % 4), w[0]);   // knots and nails
    R(0, 3, 16, 1, dw[2]); R(0, 12, 16, 1, dw[1]);                    // rope rails
    for (const u of [1, 9]) { R(u, 0, 2, 3, dw[1]); X(u, 0, dw[3]); R(u, 13, 2, 3, dw[0]); }   // the trestle posts
  },
});
