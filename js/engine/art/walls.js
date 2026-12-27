// Walls (owner D): the coursed stone face that natural rock and built walls share, and the built wall itself. ground.js
// draws the rock with stoneFace; kit.js takes wallBlock as its part 'wallblock' (kit2.js points the mortar into it).
//   mix(a, b, k)      colour a moved k of the way to b (cached '#rrggbb')
//   FACE              the height of a face toward the viewer (px)
//   stoneFace(p, name, ramp, y0, endW, endE, bright)
//   wallBlock(p, o)   o: { mask N 1 E 2 S 4 W 8, fam, mat, r, fill }
import { RAMP, KIN, rgbOf } from './palette.js';

const MIX = new Map();
/** Colour a moved k of the way to b (cached '#rrggbb'). */
export function mix(a, b, k) {
  const id = a + b + k; let v = MIX.get(id);
  if (!v) { const x = rgbOf(a), y = rgbOf(b); v = '#' + ((1 << 24) | (Math.round(x[0] + (y[0] - x[0]) * k) << 16) | (Math.round(x[1] + (y[1] - x[1]) * k) << 8) | Math.round(x[2] + (y[2] - x[2]) * k)).toString(16).slice(1); MIX.set(id, v); }
  return v;
}
export const FACE = 8;
/** The coursed face of stone at rows y0 .. y0 + 7: a lit cap line, two courses with staggered joints, a dark foot. */
export function stoneFace(p, name, f, y0, endW, endE, bright) {
  const mid = bright ? mix(f[2], f[3], bright) : f[2], low = mix(f[1], mid, 0.45), joint = mix(f[0], f[1], 0.45), hi = mix(mid, f[3], 0.35);
  const thin = name === 'slate' || name === 'basalt', per = name === 'granite' ? 11 : 8;
  p.rect(0, y0, 16, FACE, mid);
  p.hl(0, y0, 16, f[3]); p.hl(0, y0 + 1, 16, hi);
  p.hl(0, y0 + 3, 16, joint);
  p.rect(0, y0 + 4, 16, 3, low); p.hl(0, y0 + 4, 16, mix(low, mid, 0.6));
  if (thin) p.hl(0, y0 + 6, 16, mix(joint, low, 0.4));
  if (per === 8) { p.vl(3, y0 + 1, 2, joint); p.vl(11, y0 + 1, 2, joint); p.vl(7, y0 + 4, thin ? 2 : 3, joint); p.vl(15, y0 + 4, thin ? 2 : 3, joint); }
  else { p.vl(5, y0 + 1, 2, joint); p.vl(12, y0 + 1, 2, joint); p.vl(1, y0 + 4, 3, joint); p.vl(9, y0 + 4, 3, joint); }
  p.hl(0, y0 + 7, 16, f[0]);
  if (endW) p.vl(0, y0, FACE, mix(f[3], mid, 0.3)); if (endE) p.vl(15, y0, FACE, joint);
}

// ---- Built walls -------------------------------------------------------------------------------------------
// Rows -8..7 are the clean top, rows 8..15 the face toward the viewer: coursed stone, brick or timber by material.
const TIMBER = Object.freeze({ top: '#674434', edge: '#aa7a4e', post: '#9b6943', board: '#926241', board2: '#754b36', joint: '#50332b', joint2: '#4c322a', foot: '#33221f', cap: '#bf8c56' });
export function wallBlock(p, o) {
  const m = o.mask | 0, n = m & 1, e = m & 2, s = m & 4, w = m & 8, wood = o.fam === 'wood', cy = -FACE, ch = s && o.fill ? 24 : 16;
  const name = KIN.rock[o.mat] ? o.mat : 'granite', S = KIN.rock[name], r = o.r || RAMP.granite;
  const f = wood ? null : o.fam === 'metal' ? r : S.face, top = wood ? TIMBER.top : mix(S.top[1], f[1], 0.9), rim = wood ? TIMBER.edge : mix(f[2], f[3], 0.35);
  p.rect(0, cy, 16, ch, top);
  if (wood) { // boards laid along the top; the light under the last joint belongs to the next piece's first row
    const hi = mix(top, TIMBER.edge, 0.14); if (n) p.hl(0, cy, 16, hi);
    for (let y = cy + 3; y < cy + ch; y += 4) { p.hl(0, y, 16, TIMBER.joint2); if (y + 1 < cy + ch) p.hl(0, y + 1, 16, hi); }
  }
  // log ends along a timber wall, courses on a stone one
  if (wood) for (let k = 0; k < 4; k++) { const x = 2 + k * 4; p.rect(x - 1, cy + 5, 2, 2, mix(top, TIMBER.cap, 0.62)); p.hl(x - 1, cy + 7, 2, TIMBER.joint2); }
  else { const j = mix(top, f[0], 0.4); for (let y = cy + 7, c = 0; y < cy + ch; y += 8, c++) { p.hl(0, y, 16, j); p.vl(c & 1 ? 13 : 5, y - 7, 7, j); } }
  // the soft bevel, as the rock's
  const b1 = mix(top, rim, 0.3), dim = mix(rim, top, 0.45);
  if (!n) { p.hl(0, cy + 1, 16, b1); } if (!w) p.vl(1, cy, ch, b1); if (!e) p.vl(14, cy, ch, mix(top, rim, 0.14));
  if (!n) p.hl(0, cy, 16, rim); if (!w) p.vl(0, cy, ch, rim); if (!e) p.vl(15, cy, ch, dim);
  if (s) return;
  if (!wood) { stoneFace(p, name, f, 16 - FACE, !w, !e, 0.22); return; }
  const y = 16 - FACE;
  p.hl(0, y, 16, TIMBER.cap); p.hl(0, y + 1, 16, TIMBER.post); p.hl(0, y + 2, 16, TIMBER.joint);
  for (let x = 0; x < 16; x += 4) { p.rect(x, y + 3, 4, 4, (x >> 2) & 1 ? TIMBER.board2 : TIMBER.board); p.vl(x + 3, y + 3, 4, TIMBER.joint); }
  p.hl(0, y + 7, 16, TIMBER.foot);
  if (!w) p.vl(0, y, FACE, TIMBER.post); if (!e) p.vl(15, y, FACE, TIMBER.joint);
}
