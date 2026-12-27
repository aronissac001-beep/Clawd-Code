// Portrait busts (owner D; EMBERCROWN-WORLD.md 7.2 item 6, 4.3 looks, docs/ART-STYLE.md). A 32 x 32 px bust
// painter, shown by the UI at a whole number of device pixels per art pixel (js/ui/thumbs.js): face shape (the
// rig's head), eyes, brows, nose, mouth, hair, beard, the ancestry's parts (ears, horns, tusks, frills, snout,
// ridge, stripe, mantle, wrap, crown, cracks, core, lantern), scars and a lost eye from head injuries, a
// bandage over an open head wound, an age step (child, adult, elder), 4 mood expressions (distressed, low,
// content, glad) and a background tinted by role, office or (world figures) the figure's calling.
// Palette colours only, 1 px ink outline round the figure, light from the top left; no gradients, arcs or
// filters. Painted into a plain grid (Node-safe, testable headless), then put into a canvas once.
//
//   portraitSpec(c, opt?)        the inputs of a colonist's portrait: { anc, look, age, mood, scars, eye, band, bg, role, seed }
//                                opt: { office, mood } (mood 0-100 overrides c.mood / 100)
//   figureSpec(f, opt?)          a realm figure's: its look hashed from (opt.seed, f.id); opt: { seed, year }
//   paintPortrait(spec)          the 32 x 32 grid { w, h, px } (px: palette hex or null), pure
//   colonistPortrait(c, opt?)    the cached 32 x 32 canvas of a colonist (one per colonist id, repainted when an
//                                input changes; at most PORTRAIT_CAP.colonists, least recently used out)
//   figurePortrait(f, opt?)      the cached canvas of a world figure (an LRU of PORTRAIT_CAP.figures = 32)
//   portraitStats()              { colonists, figures, bytes } (4 KB per portrait canvas)
//   clearPortraits()             drop both caches
//   peopleArtSamples(doc)        { figures } for the contact sheet: 10 peoples x 4 looks (sprites, poses, the
//                                cold layer) and their portraits in 4 moods, plus age steps and injuries
// Determinism: no Math.random; every varied choice is hashed from the colonist id or the figure id.
import { folkPortrait } from './folk2.js';
import { PAL, dith, rgbOf } from './palette.js';
import { DATA as ANCESTRIES } from '../../data/ancestries.js';
import { HAIR_STYLES, BEARDS, CLOTH_PALETTES } from './keys.js';
import { ANC_IDS, rigOf, skinRamps, HAIR_COLOURS, CLOTH, ROLE_TUNIC, FRILL, CREST, QUILL, FRAME, colonistSprite } from './people.js';

const P = PAL;
export const PORTRAIT_PX = 32;
const N = PORTRAIT_PX;
export const PORTRAIT_CAP = Object.freeze({ colonists: 64, figures: 32 });
const MOOD_FIX = 100; // colonist mood is fixed point x100 (js/game/core/schema.js FIX)
const ROWS = Object.fromEntries(ANCESTRIES.ancestry.map((r) => [r.id, r]));
const LIFE0 = [18, 60, 90];
const GREY = [P.slate2, P.slate3];

const mix = (a, b) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ (b | 0); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
const roleId = (c) => { const r = c && c.role ? (Array.isArray(c.role) ? c.role[0] : c.role) : 'generalist'; return r || 'generalist'; };
const ageStep = (anc, age) => { const [adult, old] = (ROWS[anc] && ROWS[anc].lifespan) || LIFE0; return age < adult ? 0 : age >= old ? 2 : 1; };
/** Mood 0-100 to the 4 expressions: 0 distressed (< 20), 1 low (< 40), 2 content (< 65), 3 glad. */
export const moodStep = (m) => (m < 20 ? 0 : m < 40 ? 1 : m < 65 ? 2 : 3);

/** The inputs of a colonist's portrait (what the cache signature covers). */
export function portraitSpec(c, opt = {}) {
  const anc = ANC_IDS.includes(c.anc) ? c.anc : 'human', hp = c.hp || {};
  const scars = (hp.scars || []).filter((p) => p === 0).length;
  const band = (hp.wounds || []).some((w) => w && w.part === 0) ? 1 : 0;
  const m = opt.mood ?? (typeof c.mood === 'number' ? c.mood / MOOD_FIX : 50);
  const role = roleId(c);
  return { anc, look: c.look || {}, age: ageStep(anc, c.age ?? 30), mood: moodStep(m), scars: Math.min(2, scars), eye: scars >= 2 ? 1 : 0, band,
    bg: opt.office ? 'office' : 'role', role, seed: c.id | 0 };
}
/** A realm figure's portrait inputs: a look hashed from the world seed and the figure id (the figure rows hold none). */
export function figureSpec(f, opt = {}) {
  const anc = ANC_IDS.includes(f.people) ? f.people : 'human', row = ROWS[anc] || {}, n = row.look || { skin: 6, hair: 4, hairC: 6, beard: 5, cloth: 6 };
  const h = mix(opt.seed | 0, (f.id | 0) + 1);
  const look = { skin: h % n.skin, hair: (h >>> 5) % n.hair, hairC: (h >>> 9) % n.hairC, beard: f.sex ? 0 : (h >>> 13) % n.beard, cloth: (h >>> 17) % 6 };
  const year = opt.year ?? (f.died ?? f.born + 30);
  const end = f.died === null || f.died === undefined ? year : Math.min(year, f.died);
  return { anc, look, age: ageStep(anc, end - (f.born | 0)), mood: 2, scars: f.role === 'hero' && h % 3 === 0 ? 1 : 0, eye: 0, band: 0,
    bg: f.role === 'ruler' ? 'ruler' : 'calling', role: f.role || '', seed: h };
}
const sigOf = (s) => `${s.anc}|${s.look.skin | 0},${s.look.hair | 0},${s.look.hairC | 0},${s.look.beard | 0},${s.look.cloth | 0}|${s.age}${s.mood}${s.scars}${s.eye}${s.band}|${s.bg}|${s.role}|${s.seed}`;

// ---- the grid painter ----------------------------------------------------------------------------------
class Grid {
  constructor() { this.w = N; this.h = N; this.px = new Array(N * N).fill(null); }
  px1(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < N && y < N) this.px[y * N + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < N && y < N ? this.px[y * N + x] : null; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px1(i, j, c); }
  hl(x, y, w, c) { this.rect(x, y, w, 1, c); }
  vl(x, y, h, c) { this.rect(x, y, 1, h, c); }
  dither(x, y, w, h, c, level, onlySet = false) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (dith(i, j, level) && (!onlySet || this.get(i, j))) this.px1(i, j, c); }
  line(x0, y0, x1, y1, c) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let n = 0; n < 64; n++) { this.px1(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  /** Row span [x0, x1) of an ellipse at row y, or null (the same rasterisation as pixel.js Px.ellipse). */
  static span(cx, cy, rx, ry, y) { const v = (y + 0.5 - cy) / ry; if (v * v > 1) return null; const hw = rx * Math.sqrt(1 - v * v); const x0 = Math.round(cx - hw), x1 = Math.round(cx + hw); return x1 > x0 ? [x0, x1] : null; }
  ellipse(cx, cy, rx, ry, c) { for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) { const s = Grid.span(cx, cy, rx, ry, y); if (s) this.hl(s[0], y, s[1] - s[0], c); } }
  /** The 1 px ink outline round every set pixel (4-neighbours). */
  outline(c) {
    const src = this.px.slice();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (src[y * N + x]) continue;
      if ((x > 0 && src[y * N + x - 1]) || (x < N - 1 && src[y * N + x + 1]) || (y > 0 && src[(y - 1) * N + x]) || (y < N - 1 && src[(y + 1) * N + x])) this.px[y * N + x] = c;
    }
  }
}

const HEADS = { oval: [12, 14], round: [14, 12], long: [11, 16], broad: [14, 13], thin: [10, 14] };
const CALLING = { hero: [P.ember0, P.ember1, P.orange], smith: [P.umber0, P.umber1, P.umber3], scholar: [P.deep, P.water, P.shallow], bard: [P.plum0, P.plum1, P.rose],
  outlaw: [P.moss0, P.moss1, P.leaf], priest: [P.slate1, P.slate2, P.mist], envoy: [P.deep, P.leaf, P.teal] };
function bgRamp(spec) {
  if (spec.bg === 'office') return [P.plum0, P.plum1, P.violet];
  if (spec.bg === 'ruler') return [P.umber0, P.umber2, P.gold];
  if (spec.bg === 'calling') return CALLING[spec.role] || [P.slate0, P.slate1, P.slate2];
  return ROLE_TUNIC[spec.role] || ROLE_TUNIC.other;
}

/** Paint a portrait: the 32 x 32 grid { w, h, px } of palette colours (null = clear). */
export function paintPortrait(spec) {
  const kind = 'a';
  if (kind) { const r = bgRamp(spec), g = new Grid(), beards = ['human', 'emberkin', 'wendrel'], bi = spec.look ? spec.look.beard | 0 : 0; g.px = folkPortrait(kind, { ...spec, beardy: spec.anc === 'deepforge' || (beards.includes(spec.anc) && bi > 1) || ['murrow', 'ostrel', 'corvane', 'rillkin'].includes(spec.anc) }, '', Math.max(0, ['generalist', 'miner', 'builder', 'crafter', 'hauler'].indexOf(spec.role)), [r[0], r[1]]); return g; }
  const a = spec.anc, rig = rigOf(a), parts = LEGACY_PARTS[a] || rig.parts || [], has = (k) => parts.includes(k);
  const L = spec.look || {}, v = L.hair | 0, child = spec.age === 0, elder = spec.age === 2;
  const skins = skinRamps(a), sk = skins[(L.skin | 0) % skins.length];
  const hc0 = HAIR_COLOURS[(L.hairC | 0) % 6], hc = elder ? GREY : hc0;
  const cl = CLOTH[CLOTH_PALETTES[(L.cloth | 0) % 6]];
  const tun = ROLE_TUNIC[spec.bg === 'calling' || spec.bg === 'ruler' ? 'other' : spec.role] || ROLE_TUNIC.other;
  const hairless = !!rig.hairless, style = hairless || has('wrap') ? 'none' : HAIR_STYLES[v % 4];
  const beard = child || hairless || a === 'sylvari' ? 'none' : BEARDS[(L.beard | 0) % 5];
  // ---- background: the tint ramp, a dithered pool of light from the top left, a gold rim for an office or a ruler
  const bg = new Grid(), br = bgRamp(spec);
  bg.rect(0, 0, N, N, br[0]); bg.dither(0, 0, 16, 12, br[1], 5); bg.dither(0, 0, 8, 6, br[1], 10); bg.dither(12, 14, 20, 18, P.night, 6); bg.dither(20, 20, 12, 12, P.night, 10);
  if (spec.bg === 'office' || spec.bg === 'ruler') { bg.hl(0, 0, N, P.gold); bg.hl(0, N - 1, N, P.umber2); bg.vl(0, 0, N, P.gold); bg.vl(N - 1, 0, N, P.umber2); }
  // ---- the figure
  const g = new Grid();
  const [fw0, fh0] = HEADS[rig.head] || HEADS.oval, fw = fw0 - (child ? 2 : 0), fh = fh0 - (child ? 2 : 0);
  const cx = 16, fy = (child ? 9 : 6) - (rig.head === 'long' ? 1 : 0), cy = fy + fh / 2, fb = fy + fh - 1, rx = fw / 2, ry = fh / 2;
  const sw = Math.max(16, Math.min(28, 20 + 2 * (rig.w | 0))) - (child ? 4 : 0), sx = cx - (sw >> 1), st = Math.min(26, fb + 3);
  // shoulders and tunic (the role's colour), the clothes' trim at the collar
  g.rect(sx + 2, st, sw - 4, 2, tun[1]); g.rect(sx, st + 2, sw, N - st - 2, tun[1]);
  g.hl(sx + 2, st, (sw >> 1) - 2, tun[2]); g.vl(sx, st + 2, N - st - 2, tun[2]); g.vl(sx + sw - 1, st + 2, N - st - 2, tun[0]); g.vl(sx + sw - 3, st, 2, tun[0]);
  g.rect(cx - 2, fb - 1, 4, st - fb + 2, sk[0]); g.vl(cx - 2, fb, st - fb, sk[1]);
  g.hl(cx - 4, st, 8, cl[2]); g.px1(cx - 1, st + 1, sk[0]); g.px1(cx, st + 1, sk[0]); g.px1(cx - 2, st + 1, cl[2]); g.px1(cx + 1, st + 1, cl[2]);
  if (has('mantle')) { g.rect(sx - 1, st - 1, sw + 2, 4, hc[0]); for (let x = sx - 1; x < sx + sw + 1; x += 2) g.px1(x, st + 3, hc[0]); g.px1(sx + 1, st, hc[1]); g.px1(sx + 3, st - 1, hc[1]); g.px1(sx + sw - 4, st, hc[1]); }
  if (has('wrap')) { g.rect(sx, st, sw, 3, P.stone0); g.hl(sx + 1, st, (sw >> 1), P.stone1); for (let x = sx; x < sx + sw; x += 3) g.px1(x + 1, st + 3, P.stone0); }
  if (has('core')) { g.rect(cx - 1, st + 3, 2, 2, P.orange); g.px1(cx - 1, st + 3, P.gold); g.px1(cx, st + 4, P.ember1); g.px1(cx - 2, st + 4, P.ember1); }
  if (has('cracks')) { g.px1(cx - 2, fb + 1, P.orange); g.px1(cx + 1, st - 1, P.orange); }
  if (has('lantern')) { g.vl(28, 9, N - 9, P.umber2); g.hl(26, 3, 5, P.umber1); g.rect(26, 4, 5, 5, P.umber1); g.rect(27, 5, 3, 3, P.gold); g.px1(28, 6, P.flame); g.hl(27, 9, 3, P.umber1); }
  // PEOPLES3, behind the face: the Corvane wing-cloak over the shoulders, the Quillet fan of quills, the Ostrel plume
  if (has('wings')) { for (const d of [-1, 1]) { const x0 = d < 0 ? sx - 2 : sx + sw - 3; g.rect(x0, st - 6, 5, N - st + 6, sk[0]); g.vl(x0 + (d < 0 ? 1 : 3), st - 5, N - st + 4, sk[1]);
    for (let y = st - 4; y < N; y += 3) g.px1(x0 + (d < 0 ? 0 : 4), y, sk[2]); g.px1(x0 + 2, st - 7, sk[0]); } }
  if (has('quills')) { const q = QUILL[(L.hairC | 0) % QUILL.length];
    for (let i = -6; i <= 6; i += 2) { const x0 = cx + Math.round(i * 0.8), x1 = cx + Math.round(i * 1.7), y1 = fy - 4 - (Math.abs(i) < 4 ? 2 : 0) + Math.abs(i) * 0.6;
      g.line(x0, fy + 3, x1, Math.round(y1), q[0]); g.px1(x1, Math.round(y1), q[1]); } }
  if (has('crest')) { const c = CREST[(L.hairC | 0) % CREST.length];
    g.line(cx, fy + 1, cx - 3, fy - 6, c[0]); g.line(cx + 1, fy + 1, cx + 1, fy - 7, c[0]); g.line(cx + 2, fy + 1, cx + 5, fy - 5, c[0]);
    g.px1(cx - 3, fy - 6, c[1]); g.px1(cx + 1, fy - 7, c[1]); g.px1(cx + 5, fy - 5, c[1]); if (v & 1) { g.line(cx - 1, fy + 1, cx - 5, fy - 3, c[1]); } }
  // back hair (behind the face): mane and braid fall past the jaw
  if (style === 'mane') { g.rect(cx - rx - 2, fy + 2, 3, fh + 1, hc[0]); g.rect(cx + rx - 1, fy + 2, 3, fh + 1, hc[0]); g.vl(cx - rx - 2, fy + 4, fh - 3, hc[1]); }
  if (style === 'braid') { for (let k = 0; k < fh - 2; k++) g.rect(cx - rx - 2, fy + 4 + k, 2, 1, k & 1 ? hc[1] : hc[0]); g.rect(cx - rx - 2, fy + fh + 2, 2, 1, P.gold); }
  // ears (behind the face edge)
  const ey = fy + Math.round(fh * 0.45) + (child ? 1 : 0);
  if (has('ears')) { for (const d of [-1, 1]) { const x = d < 0 ? cx - rx : cx + rx - 1; g.line(x, ey + 1, x + d * 4, ey - 4, sk[1]); g.line(x, ey + 2, x + d * 3, ey - 2, sk[0]); g.px1(x + d * 4, ey - 4, sk[2]); } }
  else if (has('frills')) { const f = FRILL[(L.hairC | 0) % FRILL.length]; for (const d of [-1, 1]) { const x = d < 0 ? cx - rx : cx + rx - 1; for (let i = 0; i < 4; i++) g.line(x, ey + i, x + d * (3 + (v & 1)), ey - 2 + i * 2, i & 1 ? f[1] : f[0]); } }
  else if (a === 'murrow') { for (const d of [-1, 1]) { const x = cx + d * 5 - (d < 0 ? 1 : 0); g.rect(x - 1, fy - 1, 3, 3, sk[0]); g.px1(x, fy, P.peach); } }
  else if (a === 'rillkin') { for (const d of [-1, 1]) { const x = cx + d * 5 - (d < 0 ? 1 : 0); g.rect(x - 1, fy, 2, 2, sk[0]); g.px1(x, fy + 1, sk[2]); } }
  else if (a === 'quillet') { for (const d of [-1, 1]) { const x = d < 0 ? cx - rx - 1 : cx + rx; g.rect(x, ey - 1, 1, 2, sk[0]); } }
  else if (!has('wrap') && !has('wings') && !has('facets') && !has('crest')) { g.vl(cx - rx - 1, ey, 3, sk[0]); g.vl(cx + rx, ey, 3, sk[0]); g.px1(cx + rx, ey + 1, sk[1]); }
  // the face: shadow ramp first, the lit face one pixel up and left, a forehead and cheek highlight
  g.ellipse(cx, cy, rx, ry, sk[0]); g.ellipse(cx - 0.6, cy - 0.6, rx - 0.8, ry - 0.8, sk[1]);
  if (rig.head === 'broad') { g.rect(cx - rx + 1, Math.round(cy), fw - 2, Math.floor(ry) - 1, sk[1]); g.vl(cx + rx - 2, Math.round(cy), Math.floor(ry) - 1, sk[0]); g.hl(cx - rx + 2, fb, fw - 4, sk[0]); }
  g.px1(cx - 3, fy + 2, sk[2]); g.px1(cx - 4, fy + 3, sk[2]); g.px1(cx - 2, fy + 2, sk[2]); g.px1(cx - 4, ey + 2, sk[2]);
  if (a === 'wendrel') { g.rect(cx - 3, ey + 4, 6, 4, sk[2]); g.hl(cx - 3, ey + 7, 6, sk[1]); } // the pale long muzzle
  if (has('ridge')) { g.vl(cx - 1, fy, 4, sk[0]); g.vl(cx, fy, 3, sk[0]); if (v === 1) g.px1(cx - 3, fy + 1, sk[0]); if (v === 2) g.dither(cx + 2, ey + 2, 3, 3, sk[0], 6, true); }
  if (has('stripe')) { g.vl(cx - 1, fy, 5, sk[0]); g.px1(cx, fy, sk[0]); g.px1(cx - 4, fb - 1, sk[0]); g.px1(cx + 3, fb - 1, sk[0]); }
  if (has('facets')) { // crystal planes on the face, spikes on the crown and shoulders, a gem at the brow
    g.line(cx - 5, fy + 4, cx - 2, fy + 1, sk[2]); g.line(cx + 2, fy + 2, cx + 4, ey + 4, sk[0]); g.px1(cx - 4, ey + 4, P.frost);
    for (const [x, hgt] of [[cx - 4, 3], [cx - 1, 5], [cx + 2, 4], [cx + 5, 2]]) { g.vl(x, fy - hgt + 1, hgt, sk[1]); g.px1(x, fy - hgt + 1, P.frost); g.px1(x + 1, fy - hgt + 2, sk[0]); }
    for (const d of [-1, 1]) { const x = d < 0 ? sx + 1 : sx + sw - 3; g.rect(x, st - 3, 2, 3, sk[1]); g.px1(x + (d < 0 ? 0 : 1), st - 4, P.frost); }
    g.rect(cx - 1, fy + 2, 2, 2, P.teal); g.px1(cx - 1, fy + 2, P.frost); }
  if (has('cracks')) { const k = spec.seed & 1; g.line(cx - 5, fy + 3, cx - 3, fy + 6 + k, P.orange); g.line(cx + 3, ey + 3, cx + 5 - k, ey + 6, P.orange); g.px1(cx + 1, fy + 2, P.ember1); g.px1(cx - 3, fy + 6 + k, P.gold); }
  // eyes (the left patched when lost), then brows by mood
  const ex0 = cx - 4, ex1 = cx + 2, mood = spec.mood | 0;
  const eye = (x, left) => {
    if (a === 'lamplost') { g.rect(x - (left ? 1 : 0), ey - 1, 3, 3, P.frost); g.px1(x + (left ? 1 : 0), ey, P.shallow); g.px1(x + (left ? 1 : 0), ey + 1, P.deep); return; }
    if (a === 'murrow') { g.vl(x + (left ? 1 : 0), ey, 2, P.ink); g.px1(x + (left ? 1 : 0), ey, P.bone); return; }
    if (a === 'tarnfolk') { g.rect(x, ey, 2, 2, P.night); g.px1(x + (left ? 0 : 1), ey, P.teal); return; }
    if (a === 'rillkin' || a === 'quillet') { g.rect(x, ey, 2, 2, P.ink); g.px1(x + (left ? 0 : 1), ey, P.bone); return; }
    if (a === 'corvane') { g.rect(x, ey, 2, 2, P.gold); g.px1(x + (left ? 1 : 0), ey + 1, P.ink); g.px1(x + (left ? 1 : 0), ey, P.ink); return; }
    if (a === 'lithen') { g.rect(x, ey, 2, 1, P.frost); g.px1(x + (left ? 1 : 0), ey, P.teal); return; }
    const white = a === 'emberkin' ? P.gold : a === 'kilnfolk' ? P.orange : P.bone;
    const pupil = a === 'emberkin' ? P.flame : a === 'kilnfolk' ? P.flame : a === 'greyborn' ? P.violet : a === 'wendrel' ? P.umber0 : P.ink;
    g.px1(x + (left ? 0 : 1), ey, white); g.px1(x + (left ? 1 : 0), ey, pupil);
    if (child) { g.px1(x + (left ? 0 : 1), ey + 1, white); g.px1(x + (left ? 1 : 0), ey + 1, pupil); }
  };
  if (spec.eye) { g.rect(ex0 - 1, ey - 1, 4, 3, P.ink); g.line(ex0 - 1, ey - 1, cx - rx, fy + 3, P.ink); g.line(ex0 + 2, ey - 1, cx + rx - 1, fy + 2, P.ink); }
  else eye(ex0, true);
  eye(ex1, false);
  const bc = hairless ? sk[0] : hc[0], heavy = a === 'deepforge';
  const brow = (x, left) => {
    if (spec.eye && left) return;
    const outer = left ? x : x + 1, inner = left ? x + 1 : x, up = a === 'lamplost' ? 1 : 0;
    const [yo, yi] = mood === 3 ? [ey - 3, ey - 3] : mood === 2 ? [ey - 2, ey - 2] : mood === 1 ? [ey - 2, ey - 3] : [ey - 3, ey - 2];
    g.px1(outer, yo - up, bc); g.px1(inner, yi - up, bc); if (heavy) { g.px1(outer, yo - 1, bc); g.px1(inner, yi - 1, bc); g.px1(outer + (left ? -1 : 1), yo, sk[0]); }
  };
  brow(ex0, true); brow(ex1, false);
  if (mood === 0) g.px1(cx - 1, ey - 2, sk[0]); // a crease between the brows
  // nose and snout
  if (has('snout')) { g.ellipse(cx, ey + 4, 4, 3, P.peach); g.hl(cx - 3, ey + 6, 6, P.sand); g.rect(cx - 1, ey + 2, 2, 1, P.rose); g.px1(cx - 1, ey + 3, P.ink); g.px1(cx, ey + 3, P.ink); }
  else if (has('beak')) { g.hl(cx - 2, ey + 2, 4, P.gold); g.hl(cx - 2, ey + 3, 4, P.umber3); g.hl(cx - 1, ey + 4, 2, P.gold); g.px1(cx - 1, ey + 5, P.umber3); g.px1(cx - 2, ey + 2, P.flame); }
  else if (has('whiskers')) { g.rect(cx - 1, ey + 2, 2, 2, P.ink); g.ellipse(cx, ey + 5, 3, 2, sk[2]);
    for (const d of [-1, 1]) { g.line(cx + d * 3, ey + 4, cx + d * 9, ey + 3, P.bone); g.line(cx + d * 3, ey + 5, cx + d * 9, ey + 7, P.mist); } }
  else if (a === 'tarnfolk') { g.px1(cx - 2, ey + 3, sk[0]); g.px1(cx + 1, ey + 3, sk[0]); }
  else if (a === 'wendrel') { g.px1(cx - 2, ey + 5, P.ink); g.px1(cx + 1, ey + 5, P.ink); g.vl(cx - 1, ey + 2, 3, sk[0]); }
  else { g.px1(cx - 1, ey + 2, sk[0]); g.px1(cx - 1, ey + 3, sk[0]); g.px1(cx, ey + 3, sk[0]); if (rig.head === 'broad') g.px1(cx - 2, ey + 3, sk[0]); }
  // the mouth by mood: glad (a smile), content (a line), low (corners down), distressed (open)
  const my = Math.min(fb - 2, ey + (a === 'wendrel' ? 8 : has('snout') ? 7 : child ? 5 : 6)), mc = has('snout') ? P.umber0 : has('beak') ? sk[0] : P.ink;
  if (mood === 3) { g.hl(cx - 2, my, 4, mc); g.px1(cx - 3, my - 1, mc); g.px1(cx + 2, my - 1, mc); }
  else if (mood === 2) { g.hl(cx - 2, my, 4, mc); g.px1(cx + 2, my - 1, mc); }
  else if (mood === 1) { g.hl(cx - 2, my, 4, mc); g.px1(cx - 3, my + 1, mc); g.px1(cx + 2, my + 1, mc); }
  else { g.rect(cx - 2, my, 4, 2, mc); g.hl(cx - 1, my + 1, 2, P.ember1); g.px1(cx + rx - 2, fy + 4, P.frost); }
  if (has('tusks')) { g.vl(cx - 3, my - 2, 2, P.bone); g.vl(cx + 2, my - 2, 2, P.bone); }
  if (elder) { g.px1(ex0 - 1, ey + 1, sk[0]); g.px1(ex1 + 2, ey + 1, sk[0]); g.hl(cx - 2, fy + 3, 4, sk[0]); g.px1(cx - 3, my + 1, sk[0]); }
  // beard (over the jaw), the mouth kept clear for the full ones
  const beardOn = (y0, y1, c, lvl = 16) => { for (let y = y0; y <= y1; y++) { const s = Grid.span(cx, cy, rx, ry, y) || [cx - 2, cx + 2]; for (let x = s[0]; x < s[1]; x++) if (lvl >= 16 || dith(x, y, lvl)) g.px1(x, y, c); } };
  if (beard === 'stubble') beardOn(my - 1, fb, hc[0], 6);
  else if (beard === 'short') { beardOn(my + 1, fb, hc[0]); g.px1(cx - 1, fb, hc[1]); }
  else if (beard === 'full' || beard === 'forked') {
    beardOn(my - 1, fb, hc[0]); g.ellipse(cx, fb + 1, rx - 2, 2.5, hc[0]); g.hl(cx - 3, my - 1, 6, hc[0]); g.hl(cx - 1, my, 2, P.ink); g.px1(cx - 2, my + 2, hc[1]); g.px1(cx - 3, fb, hc[1]);
    if (beard === 'forked') { g.rect(cx - 3, fb + 3, 2, 2, hc[0]); g.rect(cx + 1, fb + 3, 2, 2, hc[0]); if (heavy) { g.px1(cx - 3, fb + 4, P.gold); g.px1(cx + 2, fb + 4, P.gold); } }
    else if (heavy) g.px1(cx - 1, fb + 3, P.gold);
  }
  // hair cap and the front styles
  if (style !== 'none') {
    const capH = style === 'cropped' || style === 'topknot' ? 2 : 3;
    for (let y = fy - 1; y <= fy + capH; y++) { const s = Grid.span(cx, cy, rx + 1, ry + 1, Math.max(y, fy - 1)); if (s) g.hl(s[0], y, s[1] - s[0], hc[0]); }
    g.px1(cx - 3, fy, hc[1]); g.px1(cx - 2, fy - 1, hc[1]); g.px1(cx + 1, fy, hc[1]);
    if (style === 'cropped') { g.vl(cx - rx - 1, fy + 2, 3, hc[0]); g.vl(cx + rx, fy + 2, 2, hc[0]); }
    if (style === 'topknot') { g.ellipse(cx, fy - 2, 3, 2, hc[0]); g.px1(cx - 1, fy - 3, hc[1]); g.hl(cx - 1, fy - 1, 2, P.gold); }
    if (style === 'mane') { g.px1(cx - rx, fy + 4, hc[0]); g.px1(cx + rx - 1, fy + 4, hc[0]); }
  }
  if (a === 'sylvari' && style !== 'none') { g.px1(cx + 3, fy - 2, P.moss3); g.px1(cx + 4, fy - 3, P.moss2); g.px1(cx + 2, fy - 2, P.moss2); g.px1(cx + 4, fy - 2, P.moss3); }
  if (has('wrap')) { // the Greyborn wrap: a ragged hood round the face
    for (let y = fy - 2; y <= fb + 1; y++) { const s = Grid.span(cx, cy, rx + 2, ry + 2, y); if (!s) continue; const f = Grid.span(cx, cy, rx - 1, ry, y); if (!f || y < fy + 2) g.hl(s[0], y, s[1] - s[0], P.stone0); else { g.hl(s[0], y, f[0] - s[0], P.stone0); g.hl(f[1], y, s[1] - f[1], P.stone0); } }
    g.hl(cx - 4, fy - 1, 6, P.stone1); g.px1(cx - rx - 1, fb + 2, P.stone0); g.px1(cx + rx, fb + 2, P.stone0); g.px1(cx - rx + 1, fy + 1, P.stone1);
  }
  if (has('horns')) {
    if (a === 'emberkin') for (const d of [-1, 1]) { const x = d < 0 ? cx - 4 : cx + 3; g.line(x, fy + 1, x + d * 3, fy - 3, P.stone1); g.line(x + d, fy + 1, x + d * 4, fy - 2, P.stone1); g.px1(x + d * 4, fy - 4, P.bone); g.px1(x + d * 4, fy - 3, P.bone); }
    else for (const d of [-1, 1]) { const x = d < 0 ? cx - 4 : cx + 3; g.line(x, fy, x + d * 4, fy - 2, P.stone1); g.line(x + d * 4, fy - 2, x + d * 6, fy + 1, P.stone1); g.line(x + d * 6, fy + 1, x + d * 5, fy + 4, P.bone); g.px1(x + d * 3, fy - 2, P.bone); g.px1(x + d * 5, fy - 1, P.stone0); }
  }
  if (has('crown')) for (let i = -2; i <= 2; i++) { const x = cx + i * 2 - 1, hgt = 2 + (((i + v) & 1) ? 2 : 0); g.vl(x, fy - hgt, hgt + 1, P.slate2); g.px1(x, fy - hgt, P.mist); g.px1(x + 1, fy - hgt + 1, P.slate3); }
  // injuries: a healed scar (place hashed on the colonist), a bandage over an open head wound
  if (spec.scars && !spec.eye) {
    const k = mix(spec.seed, 7) % 3;
    if (k === 0) g.line(cx + 2, ey + 2, cx + 4, ey + 5, P.rose); else if (k === 1) g.line(ex1 - 1, ey - 4, ex1 + 2, ey - 1, P.rose); else g.line(cx - 5, my - 1, cx - 3, my + 1, P.rose);
  }
  if (spec.band) { for (let y = fy + 2; y <= fy + 3; y++) { const s = Grid.span(cx, cy, rx + 1, ry, y); if (s) g.hl(s[0], y, s[1] - s[0], y === fy + 2 ? P.bone : P.mist); } g.px1(cx + 2, fy + 2, P.ember1); }
  g.outline(P.ink);
  // compose
  for (let i = 0; i < N * N; i++) if (g.px[i]) bg.px[i] = g.px[i];
  return bg;
}
/** Parts of the pre-W4 peoples' portraits (their sprites keep hand-drawn accents; the bust reads the same shapes). */
const LEGACY_PARTS = { human: [], sylvari: ['ears'], deepforge: [], emberkin: ['horns', 'tusks'] };

// ---- canvases and the caches -------------------------------------------------------------------------------
const RGB = new Map();
function makeCanvas() {
  if (typeof document !== 'undefined' && document.createElement) { const c = document.createElement('canvas'); c.width = N; c.height = N; return c; }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(N, N);
  return null;
}
/** Put a grid into a 32 x 32 canvas (cv reused when given); null without a canvas (Node). */
export function gridCanvas(grid, cv = null) {
  const c = cv || makeCanvas();
  if (!c) return null;
  const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) {
    const hex = grid.px[i];
    if (!hex) continue;
    let rgb = RGB.get(hex); if (!rgb) RGB.set(hex, (rgb = rgbOf(hex)));
    d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
const COLS = new Map(), FIGS = new Map();
const touch = (m, k, e) => { m.delete(k); m.set(k, e); };
const evict = (m, cap) => { while (m.size > cap) m.delete(m.keys().next().value); };

/** The cached portrait canvas of a colonist (repainted in place when an input changes). */
export function colonistPortrait(c, opt = {}) {
  const spec = portraitSpec(c, opt), sig = sigOf(spec), id = c.id | 0, e = COLS.get(id);
  if (e && e.sig === sig) { touch(COLS, id, e); return e.cv; }
  const cv = gridCanvas(paintPortrait(spec), e ? e.cv : null);
  if (!cv) return null;
  touch(COLS, id, { sig, cv }); evict(COLS, PORTRAIT_CAP.colonists);
  return cv;
}
/** The cached portrait canvas of a realm figure (LRU of 32). opt: { seed (the world seed), year }. */
export function figurePortrait(f, opt = {}) {
  const spec = figureSpec(f, opt), key = `${opt.seed | 0}:${f.id | 0}`, sig = sigOf(spec), e = FIGS.get(key);
  if (e && e.sig === sig) { touch(FIGS, key, e); return e.cv; }
  const cv = gridCanvas(paintPortrait(spec), e ? e.cv : null);
  if (!cv) return null;
  touch(FIGS, key, { sig, cv }); evict(FIGS, PORTRAIT_CAP.figures);
  return cv;
}
/** Held portraits and their bytes (32 x 32 x 4 per canvas). */
export function portraitStats() { return { colonists: COLS.size, figures: FIGS.size, bytes: (COLS.size + FIGS.size) * N * N * 4 }; }
export function clearPortraits() { COLS.clear(); FIGS.clear(); }

// ---- contact sheet samples ---------------------------------------------------------------------------------
/** The 4 sample looks of a people (look counts from the data, so every look index stays in range). */
export function sampleLooks(anc) {
  const n = (ROWS[anc] && ROWS[anc].look) || { skin: 6, hair: 4, hairC: 6, beard: 5, cloth: 6 };
  return [0, 1, 2, 3].map((i) => ({ skin: i % n.skin, hair: (i * 3 + 1) % n.hair, hairC: (i * 2 + 1) % n.hairC, beard: (i + 1) % n.beard, cloth: (i + anc.length) % 6 }));
}
const SAMPLE_ROLES = [['generalist'], ['miner'], ['crafter'], ['hauler']];
/**
 * Contact-sheet figures (sheet.js mounts them; tools/render-check-people.mjs checks them): one figure per people
 * with its 4 looks standing, then the poses (breath, sit, sleep, eat, the cold layer) and the 4 looks' portraits
 * in the 4 moods; a last figure with the age steps and the injuries.
 */
export function peopleArtSamples(doc = document, k = 3) {
  const figures = [], errors = [];
  const fig = (title, w, h, draw) => {
    const f = doc.createElement('figure'); f.style.cssText = 'margin:0 0 8px;display:inline-block;vertical-align:top';
    const c = doc.createElement('canvas'); c.width = w * k; c.height = h * k; c.style.width = `${w * k}px`; c.style.height = `${h * k}px`; c.style.imageRendering = 'pixelated';
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    try { draw(g); } catch (e) { errors.push(`${title}: ${e && e.message}`); }
    const cap = doc.createElement('figcaption'); cap.textContent = title; cap.style.cssText = 'font:14px sans-serif;color:#f1ead8';
    f.append(c, cap); figures.push(f);
  };
  const sprite = (g, sp, x, y) => g.drawImage(sp.c, Math.round((x - sp.ax / 2) * k), Math.round((y - sp.ay / 2) * k), (sp.w / 2) * k, (sp.h / 2) * k);
  const por = (g, grid, x, y) => { const cv = gridCanvas(grid); g.drawImage(cv, x * k, y * k, N * k, N * k); };
  for (const anc of ANC_IDS) {
    const name = (ROWS[anc] && ROWS[anc].name) || anc, looks = sampleLooks(anc);
    fig(`${name}: 4 looks; breath, sit, sleep, eat, cold; portraits in 4 moods`, 9 * 20 + 4, 24 + N * 4 + 6, (g) => {
      g.fillStyle = P.night; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      looks.forEach((look, i) => sprite(g, colonistSprite({ anc, look, role: SAMPLE_ROLES[i] }, 0, false, 2), 12 + i * 20, 22));
      [FRAME.breath, FRAME.sit, FRAME.sleep, FRAME.eat].forEach((f, i) => sprite(g, colonistSprite({ anc, look: looks[0], role: SAMPLE_ROLES[1] }, f, false, 2), 92 + i * 20, 22));
      sprite(g, colonistSprite({ anc, look: looks[1], role: SAMPLE_ROLES[2] }, 1, false, 2, '', '', true), 172, 22);
      looks.forEach((look, i) => { for (let m = 0; m < 4; m++) por(g, paintPortrait({ anc, look, age: 1, mood: m, scars: 0, eye: 0, band: 0, bg: 'role', role: SAMPLE_ROLES[i][0], seed: i }), 4 + m * (N + 2), 26 + i * N); });
    });
  }
  fig('Age steps (child, adult, elder), scar, lost eye, bandage, office and ruler backgrounds', 7 * (N + 2), N + 2, (g) => {
    const L = { skin: 1, hair: 2, hairC: 3, beard: 3, cloth: 1 }, base = { anc: 'human', look: L, age: 1, mood: 2, scars: 0, eye: 0, band: 0, bg: 'role', role: 'builder', seed: 3 };
    [{ age: 0 }, {}, { age: 2 }, { scars: 1 }, { scars: 2, eye: 1 }, { band: 1, mood: 0, bg: 'office' }, { anc: 'deepforge', bg: 'ruler', role: 'ruler' }]
      .forEach((o, i) => por(g, paintPortrait({ ...base, ...o }), 1 + i * (N + 2), 1));
  });
  return { figures, errors };
}
