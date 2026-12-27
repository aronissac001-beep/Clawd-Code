// The Kindled look, by rule: what every baked sprite gets without a line changed in its painter.
//   KPAL          the palette of the baked sprites, by the names of PAL (a shade warmer and clearer than PAL itself)
//   SWAP          PAL colour -> KPAL colour: painters keep writing PAL, the bake swaps it
//   pic, lump     small pictures from rows of ramp steps
//   KIN, kinRampOf(mat, fam)   the material ramps, dark to light: wood, walnut, stone, iron, steel, brass ...
//   plainKey(key) true for the sprites the rule leaves alone (people, marks and zones, live effects)
//   finish(g, w, h, ink, skip)   the bake's last pass: loose specks out, a lit top edge and a shaded foot, one dark outline
//
// pixel.js bake() marks the canvas context (g.ecKin); every painter over that context (Px) then swaps its colours, lays
// its dither as an even tint and its contact shadow as one soft patch. Pure tables and integer pixel work, once a bake.

import { PAL as P, rgbOf } from './palette.js';

/** The palette's name -> the colour a baked sprite wears. */
export const KPAL = Object.freeze({
  ink: '#181320', night: '#262132', slate0: '#323046', slate1: '#4c4d67', slate2: '#727690', slate3: '#9fa4b7', mist: '#d0d3da', bone: '#f5edda',
  stone0: '#5e545a', stone1: '#908684',
  umber0: '#332021', umber1: '#54342c', umber2: '#7b4d35', umber3: '#a67044', tan: '#cb9758', sand: '#e7c283', peach: '#f3cfa8',
  ember0: '#742222', ember1: '#b93f2a', orange: '#eb7b30', gold: '#f7b740', flame: '#ffe483',
  moss0: '#1f3329', moss1: '#325134', moss2: '#567d3b', moss3: '#92af4f',
  deep: '#1d2e51', water: '#2d6085', shallow: '#5397b3',
  plum0: '#412a50', plum1: '#7d4878',
  danger: '#de3e3c', teal: '#40cbb6', violet: '#a690f2',
  rose: '#b35e7f', frost: '#dfecf1', leaf: '#2e6155',
});
export const SWAP = new Map(Object.keys(KPAL).map((k) => [P[k], KPAL[k]]));

/** Material ramps, dark to light. */
export const KIN = Object.freeze({
  wood: Object.freeze(['#59362c', '#805036', '#a97345', '#d09d5f']),
  walnut: Object.freeze(['#352222', '#56352d', '#7c4e36', '#a67045']),
  stone: Object.freeze(['#494761', '#645b61', '#928888', '#abacba']),
  slate: Object.freeze(['#33354d', '#4d5371', '#727a97', '#a1a8bd']),
  basalt: Object.freeze(['#252335', '#36354c', '#52526e', '#797a95']),
  sandstone: Object.freeze(['#7a4c3a', '#a77449', '#cd9e62', '#eaca8f']),
  limestone: Object.freeze(['#625758', '#92857b', '#c8c4c1', '#ede4cf']),
  marble: Object.freeze(['#8c8ea5', '#bebfcd', '#e6e1da', '#f1ecde']),
  duskstone: Object.freeze(['#302642', '#513765', '#845890', '#b59aef']),
  iron: Object.freeze(['#313046', '#4d506a', '#757a93', '#a6abbc']),
  steel: Object.freeze(['#4d506a', '#787c96', '#c8ccd7', '#f3eedf']),
  copper: Object.freeze(['#722922', '#a6623a', '#e9823b', '#ecc58d']),
  brass: Object.freeze(['#754831', '#bf8747', '#f3b43f', '#ffe385']),
  tin: Object.freeze(['#555772', '#9ba0b4', '#ced1da', '#f5efde']),
  ember: Object.freeze(['#70231d', '#b53f28', '#e9782f', '#f5b33e']),
  clay: Object.freeze(['#732a22', '#9c4b32', '#af6f48', '#d39964']),
  cloth: Object.freeze(['#712226', '#af3930', '#c94f37', '#eb874d']),
  blue: Object.freeze(['#20345e', '#325e8d', '#5590b7', '#c5d3de']),
  green: Object.freeze(['#223e30', '#385f39', '#5f8944', '#a5bc66']),
  violet: Object.freeze(['#332647', '#563768', '#88598f', '#bda1ed']),
  linen: Object.freeze(['#938478', '#c5a174', '#e4c898', '#f6efdc']),
});
/** Paint a little picture from rows of digits (0-3: ramp steps, k: the dark line; anything else: bare). halo: a dark line round it, so heaps part. */
export function pic(p, x, y, rows, r, halo = false) {
  const each = (f) => { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = rows[j].charCodeAt(i) - 48; if (c >= 0 && c < 4) f(i, j, c); } };
  if (halo) each((i, j) => { p.rect(x + i - 1, y + j, 3, 1, P.ink); p.rect(x + i, y + j - 1, 1, 3, P.ink); });
  each((i, j, c) => p.px(x + i, y + j, r[c]));
}
const LUMP = Object.freeze(['.322..', '32221.', '222111', '121110', '.1000.']);
/** One rounded stone, 6 x 5 px. */
export const lump = (p, x, y, r) => pic(p, x, y, LUMP, r, true);
const MAT = { wood: KIN.wood, sandstone: KIN.sandstone, limestone: KIN.limestone, granite: KIN.stone, slate: KIN.slate, basalt: KIN.basalt, marble: KIN.marble,
  duskstone: KIN.duskstone, copper: KIN.copper, bronze: KIN.copper, tin: KIN.tin, silver: KIN.tin, iron: KIN.iron, steel: KIN.steel, gold: KIN.brass, emberiron: KIN.ember };
/** The Kindled ramp of a material; unknown ids by family (as palette.js rampOf). */
export function kinRampOf(mat, fam = 'wood') { return (mat && MAT[mat]) || (fam === 'stone' ? KIN.stone : fam === 'metal' ? KIN.iron : KIN.wood); }

const PLAIN = /^(slp|selring|part|mark|zone|ghost|stripes|pv|edgemark|pip|raidhull|forbid-badge|afx|mfx)\b/;
/** The sprites the rule leaves as they are painted: people (numeric keys), order marks, zones, live effects. */
export const plainKey = (key) => typeof key === 'number' || PLAIN.test(key);

export const LIT = [255, 236, 180], DIM = [44, 16, 58];
const near = (d, i, j) => Math.abs(d[i] - d[j]) < 62 && Math.abs(d[i + 1] - d[j + 1]) < 62 && Math.abs(d[i + 2] - d[j + 2]) < 62;
/** The last pass of a bake (canvas px w x h): specks, edge light, outline. skip(x, y) keeps the outline off chosen pixels. */
export function finish(g, w, h, ink, skip = null) {
  let img;
  try { img = g.getImageData(0, 0, w, h); } catch (_) { return; }
  const d = img.data, n = w * h, a = new Uint8Array(n), s = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const o = i * 4; if (d[o + 3] > 96) { a[i] = 1; s[i] = 0x1000000 | (d[o] << 16) | (d[o + 1] << 8) | d[o + 2]; } }
  // a speck: one pixel unlike all eight around it, and near in tone to what lies most about it
  const cs = new Uint32Array(8), cn = new Uint8Array(8);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!a[i] || !a[i - 1] || !a[i + 1] || !a[i - w] || !a[i + w]) continue;
    let k = 0, best = 0, bi = -1, alone = true;
    for (let dy = -w; dy <= w && alone; dy += w) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dy + dx; if (j === i || !a[j]) continue;
      if (s[j] === s[i]) { alone = false; break; }
      let q = 0; while (q < k && cs[q] !== s[j]) q++;
      if (q === k) { cs[k] = s[j]; cn[k++] = 0; }
      if (++cn[q] > best) { best = cn[q]; bi = j; }
    }
    if (alone && best >= 3 && near(d, i * 4, bi * 4)) { const v = s[bi], o = i * 4; d[o] = (v >> 16) & 255; d[o + 1] = (v >> 8) & 255; d[o + 2] = v & 255; }
  }
  const mix = (o, c, k) => { for (let j = 0; j < 3; j++) d[o + j] = Math.round(d[o + j] + (c[j] - d[o + j]) * k); };
  const [r, gg, b] = rgbOf(ink);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, up = y > 0 && a[i - w], dn = y < h - 1 && a[i + w];
    if (a[i]) { if (!up && dn) mix(i * 4, LIT, 0.16); else if (up && !dn) mix(i * 4, DIM, 0.22); continue; }
    if (!(up || dn || (x > 0 && a[i - 1]) || (x < w - 1 && a[i + 1])) || (skip && skip(x, y))) continue;
    const o = i * 4; d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
