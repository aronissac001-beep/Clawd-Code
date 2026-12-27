// The colours of the new look, for the render checks (they import it into the page). A pixel of a baked sprite is one of
// the look's colours (kindled.js KPAL and KIN), such a colour as the bake lights its top edge or shades its foot, or a
// soft tint of two of them, which stays near one of the two. A colour of the old palette means a painter missed the swap.
//   lookGap(r, g, b)   how far (RGB distance) the colour lies from the nearest colour of the look
//   offLook(r, g, b)   true for a colour of the old palette, or one further than LOOK_NEAR from the look
import { PAL } from '../../js/engine/art/palette.js';
import { KPAL, KIN, LIT, DIM } from '../../js/engine/art/kindled.js';

export const LOOK_NEAR = 24;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), idOf = (r, g, b) => (r << 16) | (g << 8) | b;
const LOOK = [...new Set([...Object.values(KPAL), ...Object.values(KIN).flat()])].map(rgb), SET = [];
for (const c of LOOK) { SET.push(c); for (const [to, k] of [[LIT, 0.16], [DIM, 0.22]]) SET.push(c.map((v, i) => v + (to[i] - v) * k)); }
const NEW = new Set(LOOK.map((c) => idOf(...c))), OLD = new Set(Object.values(PAL).map((h) => idOf(...rgb(h))).filter((v) => !NEW.has(v)));
const SEEN = new Map();
export function lookGap(r, g, b) {
  const id = idOf(r, g, b); let v = SEEN.get(id);
  if (v === undefined) { v = Infinity; for (const c of SET) v = Math.min(v, Math.hypot(c[0] - r, c[1] - g, c[2] - b)); SEEN.set(id, v); }
  return v;
}
export const offLook = (r, g, b) => OLD.has(idOf(r, g, b)) || lookGap(r, g, b) > LOOK_NEAR;
