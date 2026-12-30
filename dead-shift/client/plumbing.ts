// Pipes as they are drawn: right angles only, on the same thirty-two pixels a tile as everything else. Each colour
// keeps to a lane of its own, so five can cross on one tile; at the mouth of a machine it steps over to the middle.
import type { Graphics } from 'pixi.js';
import { AMBER, GREEN, PIPING, PLAIN, SUPPLY, WASTE } from '../sim/map.ts';

/** What stands on a tile with mouths to join: which way they point, and the one colour it keeps to. */
export interface Fit { id: number; m: number; lay: number }
type Seg = [number, number, number, number];
const PX = 1 / 32, EDGE = 0x12181a, HALF = 16;
/** Lane, colour, the lit side of it and the shaded one. */
const LOOK: Record<number, [number, number, number, number]> = { [SUPPLY]: [-6, 0x4b82b6, 0x86b6e0, 0x2f557b], [WASTE]: [6, 0xab564f, 0xdc8c84, 0x733630], [PLAIN]: [0, 0x8b949c, 0xc3cbd1, 0x5a6269], [AMBER]: [-11, 0xd08f2f, 0xf5c36e, 0x8d5d18], [GREEN]: [11, 0x4f9c5a, 0x8acb92, 0x32693b] };
export const SHOWN = Object.keys(LOOK).map(Number);
/** The mouth's bit, the step that way, and the mouth that would face it. */
const WAYS: [number, number, number, number][] = [[1, 0, -1, 2], [2, 0, 1, 1], [4, 1, 0, 8], [8, -1, 0, 4]];

/** One run of pipe: `segs` are the middles of its straight parts, in pixels from the middle of the tile. */
function tube(g: Graphics, x: number, y: number, bit: number, segs: Seg[]) {
  const [, base, lit, dark] = LOOK[bit], flat = (v: number) => Math.abs(v) >= HALF, box = ([x0, y0, x1, y1]: Seg, h: number) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1), l = ax - (flat(ax) && ax !== bx ? 0 : h), r = bx + (flat(bx) && ax !== bx ? 0 : h), t = ay - (flat(ay) && ay !== by ? 0 : h), b = by + (flat(by) && ay !== by ? 0 : h);
    g.rect(x + l * PX, y + t * PX, (r - l) * PX, (b - t) * PX);
  };
  for (const s of segs) box(s, 3); g.fill(EDGE); for (const s of segs) box(s, 2); g.fill(base);
  const strip = (o: number, c: number) => { for (const [x0, y0, x1, y1] of segs) { const ax = Math.min(x0, x1), ay = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); if (w || h) g.rect(x + (w ? ax : ax + o) * PX, y + (w ? ay + o : ay) * PX, (w || 1) * PX, (w ? 1 : h) * PX); } g.fill(c); };
  strip(-2, lit); strip(1, dark);
}
const block = (g: Graphics, x: number, y: number, w: number, h: number, c: number) => g.rect(x - w * PX, y - h * PX, w * 2 * PX, h * 2 * PX).fill(c);

/** Which pipe a mouth takes from a tile. The same choice sim/pipes.ts makes. */
const taken = (u: number, lay: number) => (lay ? u & lay : PIPING.find((b) => u & b) ?? 0);
const joins = (a: Fit, b: Fit | undefined, back: number) => !!b && !!(b.m & back) && !(a.lay && b.lay && a.lay !== b.lay);

/** The pipes under tile `k`, joined to their neighbours and to any machine with its mouth here. */
export function drawPipes(g: Graphics, k: number, W: number, under: ArrayLike<number>, fits: Map<number, Fit>) {
  const u = under[k], tx = k % W, ty = Math.floor(k / W), here = fits.get(k);
  for (const bit of SHOWN) if (u & bit) {
    const [lane, base, lit, dark] = LOOK[bit], x = tx + 0.5, y = ty + 0.5, on = WAYS.filter(([way, dx, dy, back]) => { const n = k + dx + dy * W, f = fits.get(n); return under[n] & bit || (f && f.m & back && !(here && here.m & way && joins(f, here, way)) && taken(u, f.lay) === bit); });
    tube(g, x, y, bit, on.map(([, dx, dy]) => [lane, lane, dx ? dx * HALF : lane, dy ? dy * HALF : lane]));
    for (const [, dx, dy] of on) g.rect(x + (dx ? (dx > 0 ? HALF - 1 : -HALF) : lane - 2) * PX, y + (dy ? (dy > 0 ? HALF - 1 : -HALF) : lane - 2) * PX, (dx ? 1 : 4) * PX, (dy ? 1 : 4) * PX).fill({ color: dark, alpha: 0.55 }); // where one length meets the next
    const cx = x + lane * PX, cy = y + lane * PX, straight = on.length === 2 && on[0][1] === -on[1][1] && on[0][2] === -on[1][2]; if (straight) continue;
    const [w, h] = on.length !== 1 ? [3, 3] : on[0][1] ? [2, 4] : [4, 2]; block(g, cx, cy, w + 1, h + 1, EDGE); block(g, cx, cy, w, h, base); // a collar at a bend or a branch, a cap on an end
    g.rect(cx - w * PX, cy - h * PX, w * 2 * PX, PX).rect(cx - w * PX, cy - h * PX, PX, h * 2 * PX).fill(lit); g.rect(cx - w * PX, cy + (h - 1) * PX, w * 2 * PX, PX).rect(cx + (w - 1) * PX, cy - h * PX, PX, h * 2 * PX).fill(dark);
  }
}
/** The mouths of the machine on tile `k`, each run out to the edge of its own tile. One with nothing to join ends in a cap. */
export function drawMouths(g: Graphics, k: number, W: number, under: ArrayLike<number>, fits: Map<number, Fit>, f: Fit) {
  for (const [way, dx, dy, back] of WAYS) if (f.m & way) {
    const n = k + dx + dy * W, next = fits.get(n), met = joins(f, next, back), bit = met ? f.lay || next!.lay || PLAIN : taken(under[n], f.lay);
    if (!bit) { const c = f.lay || PLAIN; tube(g, 0, 0, c, [[0, 0, dx * 11, dy * 11]]); block(g, dx * 12.5 * PX, dy * 12.5 * PX, dx ? 1.5 : 4, dy ? 1.5 : 4, EDGE); continue; }
    const lane = met ? 0 : LOOK[bit][0]; tube(g, 0, 0, bit, lane ? [[0, 0, dx * 13, dy * 13], [dx ? dx * 13 : 0, dy ? dy * 13 : 0, dx ? dx * 13 : lane, dy ? dy * 13 : lane], [dx ? dx * 13 : lane, dy ? dy * 13 : lane, dx ? dx * HALF : lane, dy ? dy * HALF : lane]] : [[0, 0, dx * HALF, dy * HALF]]);
  }
}
