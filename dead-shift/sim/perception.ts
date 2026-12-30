// What one person can see and hear. Nothing outside this file decides what a client is told about the world.
import medicine from '../content/ours/medicine.json' with { type: 'json' };
import { shellOf, vanished } from './contraband.ts';
import { hides } from './gifts.ts';
import { unseen } from './revenant.ts';
import { covered } from './silicon.ts';
import { HALF } from './move.ts';
import type { Ent, World } from './world.ts';

export const SIGHT = 12;
const SPAN = SIGHT * 2 + 3, RAYS = 420;
const COS = Float64Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2 + 1e-4));
const SIN = Float64Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2 + 1e-4));

const ORGANS = medicine.organs;
/** How far somebody's eyes still carry. The same for players and crew: what is past it is never sent. */
export const reach = (e: Ent) => { const n = e.body!.life?.organ?.eyes ?? 0; return n >= ORGANS.dead ? ORGANS.sees.dead : n >= ORGANS.weak ? ORGANS.sees.weak : SIGHT; };
export class View {
  seen = new Uint8Array(SPAN * SPAN);
  ox = 0; oy = 0; private w!: World;
  tiles: number[] = []; // world tile indexes in view
  private key = ''; private place = ''; private from = { x: 0, y: 0 };

  /** Recomputes the visible tiles if the viewer or any door has moved. */
  update(w: World, e: Ent) {
    this.w = w; this.from.x = e.body!.eye?.x ?? e.x; this.from.y = e.body!.eye?.y ?? e.y;
    if (e.body!.eye) return this.watch(w, e, e.body!.eye);
    const far = reach(e), key = `${e.x.toFixed(2)},${e.y.toFixed(2)},${w.sightVer},${e.body!.inside},${far}`;
    if (key === this.key) return;
    const place = `${Math.floor(e.x)},${Math.floor(e.y)},${w.sightVer},${e.body!.inside},${far}`;
    if (place === this.place && w.tick % 2) return; // a step within one tile: every other tick will do
    this.key = key; this.place = place;
    this.seen.fill(0); this.tiles.length = 0;
    const cx = Math.floor(e.x), cy = Math.floor(e.y);
    this.ox = cx - SIGHT - 1; this.oy = cy - SIGHT - 1;
    this.mark(w, cx, cy);
    if (e.body!.inside && !shellOf(w.get(e.body!.inside)) && e.body!.inside !== e.body!.wits?.host) return; // shut in a locker: nothing but the inside of a door
    for (let r = 0; r < RAYS; r++) this.ray(w, e.x, e.y, COS[r], SIN[r], far);
  }
  /** Through the cameras: whatever any of them covers around the point the AI is looking at. */
  private watch(w: World, e: Ent, eye: { x: number; y: number }) {
    const cx = Math.floor(eye.x), cy = Math.floor(eye.y), place = `ai${cx},${cy}`; if (place === this.place && w.tick % 5) return; this.place = place; this.key = ''; this.seen.fill(0); this.tiles.length = 0; this.ox = cx - SIGHT - 1; this.oy = cy - SIGHT - 1;
    covered(w, e, eye.x, eye.y, SIGHT, (k) => { const tx = k % w.w, ty = Math.floor(k / w.w), x = tx - this.ox, y = ty - this.oy; if (x >= 0 && y >= 0 && x < SPAN && y < SPAN) this.mark(w, tx, ty); });
  }
  /** Which squares around the view are covered, for the screen to grey out the rest. */
  mask(): string { let s = ''; for (let i = 0; i < this.seen.length; i += 6) { let n = 0; for (let j = 0; j < 6; j++) n |= (this.seen[i + j] ? 1 : 0) << j; s += String.fromCharCode(48 + n); } return s; }
  private mark(w: World, tx: number, ty: number) {
    const k = (ty - this.oy) * SPAN + tx - this.ox;
    if (this.seen[k]) return;
    this.seen[k] = 1;
    if (w.inside(tx, ty)) this.tiles.push(w.at(tx, ty));
  }
  private ray(w: World, x: number, y: number, dx: number, dy: number, far: number) {
    let tx = Math.floor(x), ty = Math.floor(y);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ix = Math.abs(1 / dx), iy = Math.abs(1 / dy);
    let nx = (dx > 0 ? tx + 1 - x : x - tx) * ix, ny = (dy > 0 ? ty + 1 - y : y - ty) * iy;
    for (;;) {
      const t = Math.min(nx, ny);
      if (t > far) return;
      if (nx < ny) { tx += sx; nx += ix; } else { ty += sy; ny += iy; }
      this.mark(w, tx, ty);
      if (w.opaque(tx, ty)) return;
    }
  }
  tile(tx: number, ty: number): boolean {
    const x = tx - this.ox, y = ty - this.oy;
    return x >= 0 && y >= 0 && x < SPAN && y < SPAN && this.seen[y * SPAN + x] > 0;
  }
  /** People can lean out past a corner, so any tile they touch counts. */
  sees(t: Ent): boolean {
    if (!t.body) return this.tile(Math.floor(t.x), Math.floor(t.y)) && !vanished(this.w, t);
    if (t.body.inside || ((t.body.cloak || t.body.phase) && hides(this.w, this.from, t)) || unseen(this.w, t)) return false;
    for (const ax of [-HALF, HALF]) for (const ay of [-HALF, HALF]) if (this.tile(Math.floor(t.x + ax), Math.floor(t.y + ay))) return true;
    return false;
  }
}

export const HEAR = { local: [10, 13], whisper: [2, 5] } as const; // clear, garbled (SS14 voice and whisper ranges)

/** How far sound has to travel to reach each tile. Shut doors and walls muffle it. */
export class Sound {
  private cost = new Map<number, number>();
  private w: World;
  constructor(w: World, x: number, y: number, max: number) {
    this.w = w;
    const start = w.at(Math.floor(x), Math.floor(y));
    const open: [number, number][] = [[0, start]];
    this.cost.set(start, 0);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [c, k] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (c > this.cost.get(k)!) continue;
      const x0 = k % w.w, y0 = Math.floor(k / w.w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const tx = x0 + dx, ty = y0 + dy;
        if ((!dx && !dy) || !w.floorAt(tx, ty)) continue; // no air out there to carry it
        const n = c + (dx && dy ? 1.414 : 1) + (w.wallAt(tx, ty) ? 5 : w.opaque(tx, ty) ? 4 : 0);
        const q = w.at(tx, ty);
        if (n <= max && n < (this.cost.get(q) ?? Infinity)) { this.cost.set(q, n); open.push([n, q]); }
      }
    }
  }
  to(x: number, y: number): number { return this.cost.get(this.w.at(Math.floor(x), Math.floor(y))) ?? Infinity; }
}

/** Half-heard speech: some of the letters go missing. Stable for a given text so repeats give nothing away. */
export function garble(text: string, amount: number): string {
  let h = 7;
  return [...text].map((c) => { h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0; return /\s/.test(c) || (h >>> 7) % 100 >= amount * 100 ? c : '~'; }).join('');
}
