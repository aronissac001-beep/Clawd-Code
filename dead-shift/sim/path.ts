// Shortest walk between two tiles, going only through doors this person can open.
import type { Ent, World } from './world.ts';

export function findPath(w: World, who: Ent, gx: number, gy: number, beside = false, avoid?: number, danger?: (k: number) => boolean): [number, number][] | null {
  const W = w.w, start = w.at(Math.floor(who.x), Math.floor(who.y)), goal = w.at(gx, gy);
  const ids = new Map<number, boolean>();
  const pass = (k: number): number => { // cost of entering, 0 = no
    const tx = k % W, ty = Math.floor(k / W);
    if (!w.floorAt(tx, ty) || w.wallAt(tx, ty) || k === avoid || (danger && danger(k))) return 0;
    if (!w.blocked(tx, ty)) return 1;
    const d = w.doorAt(tx, ty);
    if (!d) return 0;
    let ok = ids.get(d.id);
    if (ok === undefined) ids.set(d.id, (ok = !d.welded && (d.def.door?.firelock ? !w.trouble(d) : d.powered !== false && w.allowed(who, d.def.reader))));
    return ok ? 3 : 0;
  };
  const g = new Map<number, number>([[start, 0]]), from = new Map<number, number>();
  const hx = goal % W, hy = Math.floor(goal / W);
  const h = (k: number) => { const dx = Math.abs((k % W) - hx), dy = Math.abs(Math.floor(k / W) - hy); return Math.max(dx, dy) + 0.4 * Math.min(dx, dy); };
  const heap: [number, number][] = [[h(start), start]];
  const push = (n: [number, number]) => { heap.push(n); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
  let steps = 0;
  while (heap.length && steps++ < 6000) {
    const [f, k] = pop(), x = k % W, y = Math.floor(k / W);
    if (k === goal || (beside && Math.max(Math.abs(x - hx), Math.abs(y - hy)) <= 1 && !w.doorAt(x, y) && (x === hx || y === hy))) {
      const out: [number, number][] = [];
      for (let c: number | undefined = k; c !== undefined && c !== start; c = from.get(c)) out.push([(c % W) + 0.5, Math.floor(c / W) + 0.5]);
      return out.reverse();
    }
    const gk = g.get(k)!;
    if (f > gk + h(k) + 1e-6) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const n = k + dy * W + dx, c = pass(n);
      if (!c || (dx && dy && (pass(k + dx) !== 1 || pass(k + dy * W) !== 1 || c !== 1))) continue; // no cutting corners
      const ng = gk + c * (dx && dy ? 1.414 : 1);
      if (ng < (g.get(n) ?? Infinity)) { g.set(n, ng); from.set(n, k); push([ng + h(n), n]); }
    }
  }
  return null;
}
