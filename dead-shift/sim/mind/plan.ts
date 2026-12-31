// What every employee knows about the building: the station plan in their PDA. It says where
// walls, rooms, doors and fixtures should be. It never changes; what a mind sees for itself is
// laid over the top in `Way`.
import { aside } from '../rng.ts';
import { PROTOS, isMaint, isSolid } from '../content.ts';
import type { FillTable } from '../content.ts';
import { wallKindOf } from '../map.ts';
import type { StationMap } from '../map.ts';
import type { SeenTile } from './types.ts';
import rules from '../../content/ours/round.json' with { type: 'json' };

const PUBLIC = [/^hall/, /^(evac|arrivals$|bar|lockers)/, /./];
const STAND_IN: [RegExp, RegExp[]][] = [[/^med/, [/^med/, /^cmo/]], [/^sec/, [/^sec/, /^(warden|hos)/, ...PUBLIC]], [/^cargo/, [/^cargo/, /^qm/]], [/^eng/, [/^eng/, /^(smes|ce)/]], [/^(hall|arrivals|bar|foyer|dorms|lockers|evac)/, PUBLIC]];
export interface Fixture { p: string; x: number; y: number; k: number; area: string }
export class Plan {
  map: StationMap; w: number; h: number;
  base: Uint8Array; // 0 no way through, 1 floor, 3 door
  kind: Uint8Array; readers = new Map<number, string[][]>(); /** Department doors into maintenance. */ maints = new Set<number>(); shutters = new Set<number>(); /** Doors that open without a card from inside. */ latches = new Map<number, number>();
  fixtures: Fixture[] = []; private byP = new Map<string, Fixture[]>(); tiles = new Map<string, number[]>();
  /** Doors held open while the shuttle is in, and how often this has been redrawn. */ gates = new Set<number>(); /** Tiles that are not what they were, and as of which redrawing. */ moved = new Map<number, number>(); ver = 0;
  constructor(m: StationMap) { this.map = m; this.w = m.w; this.h = m.h; this.kind = this.base = new Uint8Array(0); this.redraw(false); }
  /** Works everything out again: the shuttle has come or gone. */
  redraw(docked: boolean, supply = false, raid = false, rock = false, pods = false) {
    const m = this.map, out = ([[m.dock, docked], [m.supply, supply], [m.raid, raid], ...(pods ? m.pods ?? [] : []).map((p) => [p, true] as const)] as const).filter(([o]) => o).map(([o, on]) => ({ o: o!, off: on ? o!.off : 0 })), ship = new Map(out.flatMap(({ o, off }) => o.cells.map((c) => [c, off] as const))); this.ver++; if (this.ver > 1) for (const c of rock ? m.yard?.cells ?? [] : out.flatMap(({ o }) => [...o.cells, ...o.cells.map((c) => c + o.off)])) this.moved.set(c, this.ver); /* a miner keeps their tunnel in mind while shuttles come and go */ this.gates = new Set(out.flatMap(({ o, off }) => (off && !m.pods?.includes(o) ? [o.gate, o.ship + off] : []))); this.readers.clear(); this.maints.clear(); this.shutters.clear(); this.fixtures = []; this.byP.clear(); this.tiles.clear(); this.wants.clear();
    this.w = m.w; this.h = m.h; const n = m.w * m.h;
    this.kind = Uint8Array.from(m.wall, (v) => wallKindOf(m.walls[v - 1]));
    this.base = Uint8Array.from(m.floor, (f, k) => (f && !this.kind[k] ? 1 : 0));
    for (const e of m.entities) {
      const d = PROTOS[e.p], from = e.y * m.w + e.x, k = from + (ship.get(from) ?? 0); if (!d || d.item) continue;
      if (d.door) { if (d.door.firelock) { this.shutters.add(k); continue; } /* they stand open: floor, until one drops */ this.base[k] = 3; if (d.reader?.length) { this.readers.set(k, d.reader); if (isMaint(e.p, d.reader)) this.maints.add(k); const by = [k + 1, k - 1, k + this.w, k - this.w].map((q) => m.areas[m.area[q] - 1]?.id ?? ''); rules.latch.forEach((l, i) => { if (by.some((a) => l.out.includes(a)) && by.some((a) => l.inside.includes(a))) this.latches.set(k, i); }); } continue; }
      if (isSolid(d) && !/Crate/.test(e.p)) this.base[k] = 0;
      const f = { p: e.p, x: (k % m.w) + 0.5, y: Math.floor(k / m.w) + 0.5, k, area: '' }; f.area = this.areaNear(k); this.fixtures.push(f); this.byP.set(e.p, [...(this.byP.get(e.p) ?? []), f]);
    }
    for (let k = 0; k < n; k++) { const a = m.area[k]; if (a && this.base[k] === 1 && !m.areas[a - 1].tank) { const id = m.areas[a - 1].id; const l = this.tiles.get(id); if (l) l.push(k); else this.tiles.set(id, [k]); } }
  }
  private areaNear(k: number) { for (const o of [0, this.w, -this.w, 1, -1]) { const a = this.map.area[k + o]; if (a) return this.map.areas[a - 1].id; } return ''; }
  areaAt(x: number, y: number): string { const a = this.map.area[Math.floor(y) * this.w + Math.floor(x)]; return a ? this.map.areas[a - 1].id : ''; }
  /** Not every station has every room. The nearest thing to the one meant, or nothing. */
  real(id: string): string {
    if (this.tiles.has(id)) return id; const from = STAND_IN.find(([re]) => re.test(id))?.[1] ?? [];
    for (const re of from) for (const a of this.tiles.keys()) if (re.test(a) && !this.maint(a)) return a; return '';
  }
  nameOf(id: string) { return this.map.areas.find((a) => a.id === id)?.name ?? 'outside'; }
  dept(id: string) { return this.map.areas.find((a) => a.id === id)?.dept ?? ''; }
  /** Framework out in the open, which is meant to have no plating. */
  bare(k: number) { return !!this.map.areas[this.map.area[k] - 1]?.open; }
  maint(id: string) { return this.map.areas.find((a) => a.id === id)?.maint ?? false; }
  private beside = new Map<string, string[]>();
  /** Rooms one doorway away. */
  next(area: string): string[] {
    let l = this.beside.get(area); if (l) return l; const W = this.w, out = new Set<string>(), via = new Set<number>(this.tiles.get(area) ?? []);
    for (let i = 0; i < 3; i++) for (const k of [...via]) for (const o of [k + 1, k - 1, k + W, k - W]) { if (via.has(o) || !this.base[o]) continue; const a = this.map.area[o] ? this.map.areas[this.map.area[o] - 1].id : ''; if (!a || a === area) via.add(o); else out.add(a); }
    this.beside.set(area, (l = [...out])); return l;
  }
  middle(id: string): [number, number] { const t = this.tiles.get(id); if (!t?.length) return [this.w / 2, this.h / 2]; let x = 0, y = 0; for (const k of t) { x += k % this.w; y += Math.floor(k / this.w); } return [x / t.length + 0.5, y / t.length + 0.5]; }
  find(re: RegExp): Fixture[] { const out: Fixture[] = []; for (const [p, l] of this.byP) if (re.test(p)) out.push(...l); return out; }
  /** Rooms where a thing of this sort lies about at the start of any shift. */
  usual(re: RegExp): string[] { return [...new Set(this.map.entities.filter((e) => PROTOS[e.p]?.item && re.test(e.p)).map((e) => this.areaAt(e.x + 0.5, e.y + 0.5)))].filter(Boolean); }
  /** Places the makers' catalogue says should hold a thing: shops, lockers, kits. */
  private wants = new Map<string, Fixture[]>();
  sources(re: RegExp): Fixture[] {
    let l = this.wants.get(re.source); if (l) return l;
    l = this.fixtures.filter((f) => holds(f.p).some((p) => re.test(p))); this.wants.set(re.source, l); return l;
  }
}
const contents = new Map<string, string[]>();
/** What usually comes in a container of this kind, inside boxes included. */
export function holds(p: string, deep = 0): string[] {
  const hit = contents.get(p); if (hit) return hit; const d = PROTOS[p], out: string[] = [];
  if (d?.vending) out.push(...Object.keys(d.vending.stock));
  const walk = (t: FillTable) => { if (t.prob != null && t.prob < 0.5) return; if ('children' in t) t.children.forEach(walk); else if (t.type === 'item') { out.push(t.id); if (deep < 2) out.push(...holds(t.id, deep + 1)); } };
  if (d?.fill && !d.soln) walk(d.fill); if (deep === 0) contents.set(p, out); return out;
}
const plans = aside<StationMap, Plan>('plans');
export const planOf = (m: StationMap) => { let p = plans.get(m); if (!p) plans.set(m, (p = new Plan(m))); return p; };

// ---- finding the way -------------------------------------------------------------
let G = new Float32Array(0), FROM = new Int32Array(0), STAMP = new Int32Array(0), run = 0; const HEAP: number[] = [], COST: number[] = [];
/** One person's idea of how to get about. */
export class Way {
  plan: Plan; private access: Set<string>;
  /** Tiles learned to be different: 0 blocked, 1 clear; forgotten after a while unless built that way. */
  private over = new Map<number, { c: number; until: number }>();
  /** Has a way through locked doors, and means to use it. */ burgle = false;
  /** Locks they have broken themselves, which stay broken. */ broken = new Set<number>();
  /** Standing where the way out opens without a card. */ inside = -1;
  thin = new Set<number>(); // rooms with too little air to breathe, but enough to cross in a mask
  hot = new Set<number>(); // rooms known to be burning or airless: go round if there is another way
  /** Running for the shuttle: whatever is behind a door, they are going through it. */ last = false; /** Suited, and there to mend it: a shut firelock is somewhere to use the crowbar. */ mending = false;
  /** Doors that would not open for the air behind them, or for want of power: a crowbar gets through. */ sealed = new Map<number, number>();
  hazard = new Map<number, number>(); // tile -> until when to keep away
  private mine = new Map<number, boolean>();
  constructor(plan: Plan, access: string[]) { this.plan = plan; this.ver = plan.ver; this.access = new Set(access); }
  /** A card was changed, lost or found. */
  /** They have been told that maintenance is open to everybody, or that it no longer is. */
  freed = false; free(on: boolean) { this.freed = on; this.mine.clear(); }
  regrant(access: string[]) { this.access = new Set(access); this.mine.clear(); }
  learn(k: number, c: number, until: number) { this.over.set(k, { c, until }); }
  forget(k: number) { this.over.delete(k); this.sealed.delete(k); }
  tile(t: SeenTile) { const c = !t.floor || (t.floor === 'Lattice' && this.plan.map.floors[this.plan.map.floor[t.k] - 1] !== 'Lattice') /* the yard has nothing else to stand on */ ? 0 : wallKindOf(t.wall || undefined) ? 0 : 1; this.over.set(t.k, { c, until: Infinity }); }
  /** Is there a way into this room their card would open? */
  enters(area: string) { const W = this.plan.w, doors = new Set<number>(); for (const t of this.plan.tiles.get(area) ?? []) for (const k of [t, t + 1, t - 1, t + W, t - W]) if (this.plan.base[k] === 3 && !this.plan.shutters.has(k)) doors.add(k); return !doors.size || [...doors].some((k) => this.opens(k)); }
  private ver: number;
  opens(k: number) { if (this.ver !== this.plan.ver) { for (const [c, v] of this.plan.moved) if (v > this.ver) this.over.delete(c); this.ver = this.plan.ver; this.mine.clear(); } if (this.plan.gates.has(k) || this.broken.has(k) || (this.inside >= 0 && this.plan.latches.get(k) === this.inside)) return true; let ok = this.mine.get(k); if (ok === undefined) { const r = this.plan.readers.get(k); this.mine.set(k, (ok = !r || r.some((s) => s.every((a) => this.access.has(a))) || (this.freed && this.plan.maints.has(k)))); } return ok; }
  cost(k: number, now: number): number {
    const o = this.over.get(k); if (o) { if (now < o.until) return o.c; this.over.delete(k); }
    const b = this.plan.base[k]; return b === 3 && !this.opens(k) ? (this.burgle ? 9 : 0) : b;
  }
  risky(k: number, now: number) { const u = this.hazard.get(k); if (u === undefined) return false; if (now > u) { this.hazard.delete(k); return false; } return true; }
  /** Is there a straight line for an arm or a voice, as far as they know? */
  clear(x0: number, y0: number, x1: number, y1: number) {
    const w = this.plan.w, a = Math.floor(y0) * w + Math.floor(x0), b = Math.floor(y1) * w + Math.floor(x1), n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 5);
    for (let i = 1; i < n; i++) { const k = Math.floor(y0 + ((y1 - y0) * i) / n) * w + Math.floor(x0 + ((x1 - x0) * i) / n); if (k === a || k === b) continue; const v = this.plan.kind[k]; if (v === 1 || v === 2 || this.plan.base[k] === 3) return false; }
    return true;
  }
  /** Shortest walk to within `r` of a spot, or to the first tile that will do; null if there is none. Nobody walks into
   *  a room they believe is airless or on fire unless they mean to, though they may cross one they are already in. */
  path(x: number, y: number, gx: number, gy: number, r: number, now: number, brave = false, goal?: (k: number) => boolean): [number, number][] | null {
    const W = this.plan.w, n = W * this.plan.h; if (G.length < n) { G = new Float32Array(n); FROM = new Int32Array(n); STAMP = new Int32Array(n); }
    const id = ++run, s = Math.floor(y) * W + Math.floor(x), H = goal ? () => 0 : (k: number) => { const dx = Math.abs((k % W) + 0.5 - gx), dy = Math.abs(Math.floor(k / W) + 0.5 - gy); return Math.max(0, Math.max(dx, dy) + 0.41 * Math.min(dx, dy) - r); };
    const inHot = this.hot.has(this.plan.map.area[s]); HEAP.length = COST.length = 0; let left = 16000;
    const push = (k: number, f: number) => { let i = HEAP.length; HEAP.push(k); COST.push(f); while (i) { const p = (i - 1) >> 1; if (COST[p] <= f) break; HEAP[i] = HEAP[p]; COST[i] = COST[p]; i = p; } HEAP[i] = k; COST[i] = f; };
    const pop = () => { const top = HEAP[0], k = HEAP.pop()!, f = COST.pop()!; const m = HEAP.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && COST[c + 1] < COST[c]) c++; if (COST[c] >= f) break; HEAP[i] = HEAP[c]; COST[i] = COST[c]; i = c; } HEAP[i] = k; COST[i] = f; } return top; };
    G[s] = 0; STAMP[s] = id; FROM[s] = -1; push(s, H(s));
    while (HEAP.length && left--) {
      const f = COST[0], k = pop(), kx = k % W, ky = Math.floor(k / W); if (f > G[k] + H(k) + 0.001) continue;
      if (goal ? goal(k) : Math.hypot(kx + 0.5 - gx, ky + 0.5 - gy) <= r && (k === s || this.plan.base[k] !== 3) && (r < 0.8 || this.clear(kx + 0.5, ky + 0.5, gx, gy))) { const out: [number, number][] = []; for (let c = k; c !== s && c >= 0; c = FROM[c]) out.push([(c % W) + 0.5, Math.floor(c / W) + 0.5]); return out.reverse(); }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const m = k + dy * W + dx; if (m < 0 || m >= n) continue; let c = this.cost(m, now); if (!c && (this.last || this.mending) && now < (this.sealed.get(m) ?? 0)) c = 7; if (!c) continue;
        if (dx && dy && (c !== 1 || this.cost(k + dx, now) !== 1 || this.cost(k + dy * W, now) !== 1)) continue;
        if (this.risky(m, now)) { if (!brave) continue; c += 4; } else if (!brave && this.hot.size && this.hot.has(this.plan.map.area[m])) { if (!inHot && !this.hot.has(this.plan.map.area[k])) continue; c += this.plan.map.area[m] === this.plan.map.area[s] ? 8 : 60; } else if (this.thin.size && this.thin.has(this.plan.map.area[m])) c += 2;
        const g = G[k] + c * (dx && dy ? 1.414 : 1); if (STAMP[m] === id && g >= G[m]) continue; G[m] = g; STAMP[m] = id; FROM[m] = k; push(m, g + H(m));
      }
    }
    return null;
  }
}
