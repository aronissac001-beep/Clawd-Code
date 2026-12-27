// v0.8 SOC: speech bubbles over colonists who are talking (owner SOC; render only, never sim state).
// Reads the talk feed (s.colony.talk.log, js/game/people/talk.js): for each talk younger than TALK2.bubbleTicks both
// talkers show the kind's bubble (js/data/talk.js TALK_KINDS bubble), the newest talk winning when one is in two. Six
// original pixel glyphs (chat, laugh, anger, heart, comfort, teach) in a small cream bubble with a tail; no text, no
// emoji. Drawn after the darkness (render/index.js, one call), on the near bands only, on the viewed level only, at the
// colonists' interpolated positions (EntityLayer.motion). Reduce motion: no bob and no fade, the bubble just shows.
import { TALK2, TALK_KINDS } from '../../data/talk.js';
import { bodyRow } from '../art/people.js';

/** Glyphs, 7 x 5 art pixels ('x' set). */
export const GLYPHS = Object.freeze({
  chat: ['.......', '.......', '.x.x.x.', '.......', '.......'],
  laugh: ['.x...x.', '.......', 'x.....x', '.xxxxx.', '..xxx..'],
  anger: ['.xx.xx.', 'x.....x', '...x...', 'x.....x', '.xx.xx.'],
  heart: ['.xx.xx.', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
  comfort: ['x.....x', 'x..x..x', 'x.xxx.x', '.x.x.x.', '..xxx..'],
  teach: ['.xx.xx.', 'x..x..x', 'x..x..x', 'x..x..x', 'xxx.xxx'],
});
export const GLYPH_COL = Object.freeze({ chat: '#3a3646', laugh: '#b8700c', anger: '#c0302a', heart: '#cc3d66', comfort: '#2f8462', teach: '#3556a8' });
const FILL = '#f4ecd8', EDGE = '#2a2420';
const P = 2;   // world units per art pixel

/** The bubble each colonist shows now: Map colId -> bubble id (newest talk wins). Exported for tests. */
export function bubblesNow(s, ticks = TALK2.bubbleTicks) {
  const out = new Map();
  const t = s && s.colony && s.colony.talk;
  if (!t || !Array.isArray(t.log)) return out;
  for (let i = t.log.length - 1; i >= 0; i--) {
    const e = t.log[i], age = s.tick - e[0];
    if (age >= ticks) break;
    if (age < 0) continue;
    const k = TALK_KINDS[e[1]];
    if (!k) continue;
    for (const id of [e[2], e[3]]) if (!out.has(id)) out.set(id, { b: k.bubble, age });
  }
  return out;
}

/** Fill a glyph's set pixels, one rect per run. */
function glyph(g, rows, x, y) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    let c = 0;
    while (c < row.length) {
      if (row[c] !== 'x') { c++; continue; }
      let e = c;
      while (e < row.length && row[e] === 'x') e++;
      g.fillRect(x + c * P, y + r * P, (e - c) * P, P);
      c = e;
    }
  }
}
/** One bubble whose tail points at (x, y) (world units). */
export function drawBubble(g, id, x, y) {
  const rows = GLYPHS[id];
  if (!rows) return;
  const w = 11 * P, hh = 9 * P, x0 = Math.round((x - w / 2) / P) * P, y0 = Math.round((y - hh - 2 * P) / P) * P;
  g.fillStyle = EDGE;
  g.fillRect(x0 + P, y0, w - 2 * P, hh); g.fillRect(x0, y0 + P, w, hh - 2 * P);
  g.fillRect(x0 + 3 * P, y0 + hh, 3 * P, P); g.fillRect(x0 + 3 * P, y0 + hh + P, P, P);   // the tail
  g.fillStyle = FILL;
  g.fillRect(x0 + 2 * P, y0 + P, w - 4 * P, hh - 2 * P); g.fillRect(x0 + P, y0 + 2 * P, w - 2 * P, hh - 4 * P);
  g.fillRect(x0 + 4 * P, y0 + hh - P, P, P); g.fillRect(x0 + 4 * P, y0 + hh, P, P);
  g.fillStyle = GLYPH_COL[id] || EDGE;
  glyph(g, rows, x0 + 2 * P, y0 + 2 * P);
}

const lerp = (a, b, t) => a + (b - a) * t;
/**
 * Draw the bubbles (g in world transform). ent: the EntityLayer (its motion map gives interpolated positions);
 * ctx: alpha, time, reduceMotion; lvl: the viewed level (the level view's __lvl; undefined: every level). s is the real state
 * (the talk record), not the level view. Returns how many were drawn.
 */
export function drawBubbles(g, s, view, ctx, ent, lvl) {
  const now = bubblesNow(s);
  if (!now.size) return 0;
  const lz = lvl === undefined || lvl === null ? -1 : lvl, still = !!ctx.reduceMotion;
  let n = 0;
  for (const c of s.col) {
    const b = now.get(c.id);
    if (!b || c.hp.dead || (lz >= 0 && (c.z | 0) !== lz)) continue;
    const m = ent && ent.motion ? ent.motion.get('c' + c.id) : null;
    const x = m ? lerp(m.px, m.x, ctx.alpha) : c.x, y = m ? lerp(m.py, m.y, ctx.alpha) : c.y;
    if (x < view.x0 - 32 || x > view.x1 + 32 || y < view.y0 - 32 || y > view.y1 + 64) continue;
    let dy = 0;
    if (!still) {
      dy = Math.round(Math.sin((ctx.time || 0) * 5 + c.id) * 0.6) * P;
      const left = TALK2.bubbleTicks - b.age;
      if (left < 30) g.globalAlpha = Math.max(0.2, left / 30);   // fades out over its last half second
    }
    drawBubble(g, b.b, x, y - 59 + bodyRow(c.anc) * 2 + dy);   // over the hair, tall people or short
    g.globalAlpha = 1;
    n++;
  }
  return n;
}
