// Portraits (owner D; EMBERCROWN-WORLD.md 7.2 item 6, 4.3 looks). A 32 x 32 px picture, shown by the UI at a whole number of
// device pixels per art pixel (js/ui/thumbs.js): the figure of the map itself seen close (folk2.js folkPortrait), its head
// whole with whatever stands on it, so a face in the bar is the person on the map. The mouth and brows tell 4 moods
// (distressed, low, content, glad); a child is smaller, an elder grey; scars, a patch over a lost eye and a bandage show;
// an office wears a gold chain, a ruler a crown. The plain ground behind is tinted by role, office or a world figure's calling.
// Painted into a plain grid (Node-safe, testable headless), then put into a canvas once.
//
//   portraitSpec(c, opt?)        the inputs of a colonist's portrait: { anc, look, age, mood, scars, eye, band, bg, role, seed }
//                                opt: { office, mood } (mood 0-100 overrides c.mood / 100)
//   figureSpec(f, opt?)          a realm figure's: its look hashed from (opt.seed, f.id); opt: { seed, year }
//   paintPortrait(spec)          the 32 x 32 grid { w, h, px } (px: hex), pure
//   colonistPortrait(c, opt?)    the cached 32 x 32 canvas of a colonist (one per colonist id, repainted when an
//                                input changes; at most PORTRAIT_CAP.colonists, least recently used out)
//   figurePortrait(f, opt?)      the cached canvas of a world figure (an LRU of PORTRAIT_CAP.figures = 32)
//   portraitStats()              { colonists, figures, bytes } (4 KB per portrait canvas)
//   clearPortraits()             drop both caches
//   peopleArtSamples(doc)        { figures } for the contact sheet: every people x 4 looks (sprites, poses, the
//                                cold layer) and their portraits in 4 moods, plus age steps and injuries
// Determinism: no Math.random; every varied choice is hashed from the colonist id or the figure id.
import { folkPortrait, ROLES } from './folk2.js';
import { PAL, rgbOf } from './palette.js';
import { DATA as ANCESTRIES } from '../../data/ancestries.js';
import { ANC_IDS, FRAME, ageStep, colonistSprite } from './people.js';

export const PORTRAIT_PX = 32;
const N = PORTRAIT_PX;
export const PORTRAIT_CAP = Object.freeze({ colonists: 64, figures: 32 });
const MOOD_FIX = 100; // colonist mood is fixed point x100 (js/game/core/schema.js FIX)
const ROWS = Object.fromEntries(ANCESTRIES.ancestry.map((r) => [r.id, r]));

const mix = (a, b) => { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ (b | 0); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
const roleId = (c) => { const r = c && c.role ? (Array.isArray(c.role) ? c.role[0] : c.role) : 'generalist'; return r || 'generalist'; };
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

// ---- the ground behind, and the picture ------------------------------------------------------------------------
/** Plain grounds [low, lit] behind a portrait, darker than any tunic: by role, for an office, for a world figure's calling. */
const GROUND = { generalist: ['#34354a', '#4a4c66'], miner: ['#552029', '#79303a'], builder: ['#5a3823', '#7d5230'], crafter: ['#1f335c', '#304f80'], hauler: ['#26432c', '#3a6339'], other: ['#3f2a50', '#5c3e70'],
  office: ['#3f2a50', '#6b4a82'], ruler: ['#5a3823', '#946034'], hero: ['#552029', '#8c3a34'], smith: ['#4b322b', '#70493a'], scholar: ['#1f335c', '#33628a'], bard: ['#4b2a4e', '#7a4a72'], outlaw: ['#26382c', '#41583a'],
  priest: ['#4a4c62', '#707690'], envoy: ['#1f3f4c', '#34655f'] };
const groundOf = (spec) => (spec.bg === 'office' || spec.bg === 'ruler' ? GROUND[spec.bg] : GROUND[spec.role] || (spec.bg === 'calling' ? GROUND.generalist : GROUND.other));

/** Paint a portrait: the 32 x 32 grid { w, h, px } of colours. */
export function paintPortrait(spec) {
  const role = spec.bg === 'calling' || spec.bg === 'ruler' ? 'other' : spec.role;
  return { w: N, h: N, px: folkPortrait(spec, '', ROLES.includes(role) ? ROLES.indexOf(role) : 5, groundOf(spec)) };
}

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
      g.fillStyle = PAL.night; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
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
