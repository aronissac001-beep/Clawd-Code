// What this device knows about the shift: entities it has been told about, its own
// predicted position, and smooth positions for everyone else.
import { PROTOS, PROTO_IDS, isSolid } from '../sim/content.ts';
import type { Proto } from '../sim/content.ts';
import { slide, wish } from '../sim/move.ts';
import type { MoveInput } from '../sim/move.ts';
import type { StationMap } from '../sim/map.ts';
import { WINDOW_WALLS, dirOf, wallKindOf } from '../sim/map.ts';
import { HUMAN_INDEX, POS, S, decodeSnapshot, doorOpen, encodeInputs } from '../sim/wire.ts';
import { moored } from '../sim/ship.ts';
import mapJson from '../content/maps/overdue.json' with { type: 'json' };

const HOME = moored(mapJson as unknown as StationMap);
/** The station being drawn: ours, or one a player built. */
export let MAP = HOME;
export const HUMAN = { id: 'Human', name: 'person', desc: '', sprite: [] } as Proto;

export interface Person { /** What it was before it got up and walked. */ as?: string; /** Inside an exosuit: whose pictures to use. */ sx?: string; /** A machine out of a wreck. */ wn?: 1; /** Hard to make out, and nothing but bones. */ ck?: 1; bn?: 1; /** Begun to rot. */ rt?: 1; /** What anybody can see is wrong with them. */ mk?: string; /** Which parts are gone, and which are metal. */ ls?: string[]; ir?: string[]; /** Not a person: which creature. */ bt?: string; /** The colour it came in. */ tc?: string; n: string; l: { body: 'm' | 'f'; skin: string; hair: string; hairColor: string; beard: string; eyes: string }; w: Record<string, string>; cuf?: 1; bl?: 1; h: ([string, number] | 0)[]; lit?: string; /** A machine: which chassis, and whether it is dead or flat. */ c?: string; d?: number }
export interface Thing {
  id: number; p: string; def: Proto; human: boolean; x: number; y: number; state: number; stateAt: number;
  extra: any; extraVer: number; path: { t: number; x: number; y: number }[]; solidAt: number; born: number;
}
export interface ItemView { id: number; p: string; n: string; c?: number; on?: number; s?: number; v?: number; eat?: number; /** A pipe dispenser: what it would lay, in which colour, and which way round. */ rpd?: [string | number, number, number]; x?: number; y?: number; r?: number }

const kindOf = (v: number) => wallKindOf(MAP.walls[v - 1]);
/** This device's copy of the station's fabric: the plans, plus every change it has been shown. */
export const fabric = { floor: new Uint8Array(0), wall: new Uint8Array(0), under: new Uint8Array(0), grille: new Uint8Array(0), cracks: new Uint8Array(0) };
let wallKind = new Uint8Array(0);
function plans() { const n = MAP.wall.length; if (wallKind.length !== n) { wallKind = new Uint8Array(n); for (const k of Object.keys(fabric) as (keyof typeof fabric)[]) fabric[k] = new Uint8Array(n); } fabric.floor.set(MAP.floor); fabric.wall.set(MAP.wall); fabric.under.set(MAP.under); fabric.cracks.fill(0); MAP.wall.forEach((v, k) => { wallKind[k] = kindOf(v); fabric.grille[k] = v && WINDOW_WALLS.has(MAP.walls[v - 1]) ? 1 : 0; }); }
let areas = MAP.area.slice();
/** The shuttle is here, or gone. Its floor arrives like any other change; this is only what the place is called. */
export function haul(out: boolean, freight = false, raid = false, pods = false) { areas = MAP.area.slice(); for (const [d, on] of [[MAP.dock, out], [MAP.supply, freight], [MAP.raid, raid], ...(MAP.pods ?? []).map((p) => [p, pods] as const)] as const) if (on && d) for (const c of d.cells) { areas[c + d.off] = areas[c]; areas[c] = 0; } }
plans();
/** Switches to another station; nothing given means ours. Whoever draws it must start again if this says so. */
export function useMap(m: StationMap = HOME): boolean { if (m === MAP) return false; MAP = m; plans(); haul(false); return true; }
export const inside = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < MAP.w && ty < MAP.h;
export const wallAt = (tx: number, ty: number) => (inside(tx, ty) ? wallKind[ty * MAP.w + tx] : 0);
export const floorAt = (tx: number, ty: number) => (inside(tx, ty) ? fabric.floor[ty * MAP.w + tx] : 0);
export const areaAt = (x: number, y: number) => { const a = inside(Math.floor(x), Math.floor(y)) ? areas[Math.floor(y) * MAP.w + Math.floor(x)] : 0; return a ? MAP.areas[a - 1] : null; };

export class State {
  things = new Map<number, Thing>();
  me = 0;
  tick = 0;
  /** Goes up when a door starts or stops blocking sight. */
  sightVer = 0;
  changed = new Set<number>(); gone: number[] = [];
  /** Tiles to redraw; -1 for all of them. */
  redraw: number[] = [];
  /** Flames and coloured gas in view: fire level * 32 + kind * 4 + thickness. */
  air = new Map<number, number>();
  me2: any = { hp: 0, st: 0, dead: 0, al: [], pale: 0, air: 0, combat: 0 };
  private solid = new Uint8Array(MAP.w * MAP.h);
  private dark = Uint8Array.from(wallKind, (v) => (v === 1 ? 1 : 0));
  // Own movement, ahead of the server.
  x = 0; y = 0; px = 0; py = 0; ex = 0; ey = 0; dir = 0; factor = 1; moving = false; running = false;
  private seq = 0; private waiting: { q: number; i: MoveInput }[] = []; private synced = false;
  // Clock: which server tick should be on screen now.
  private offset = 0; private jitter = 1; private haveClock = false;

  reset(me: number) { this.gone.push(...this.things.keys()); this.things.clear(); this.changed.clear(); this.me = me; plans(); this.redraw = [-1]; this.air.clear(); this.solid = new Uint8Array(MAP.w * MAP.h); this.dark = Uint8Array.from(wallKind, (v) => (v === 1 ? 1 : 0)); this.sightVer++; this.waiting = []; this.seq = 0; this.synced = false; this.haveClock = false; }

  blocked = (tx: number, ty: number) => tx < 1 || ty < 1 || tx >= MAP.w - 1 || ty >= MAP.h - 1 || wallKind[ty * MAP.w + tx] > 0 || this.solid[ty * MAP.w + tx] > 0;
  opaque = (tx: number, ty: number) => inside(tx, ty) && this.dark[ty * MAP.w + tx] > 0;

  tiles(l: number[][]) {
    for (const [k, f, w, g, u, c] of l) {
      fabric.floor[k] = f; fabric.wall[k] = w; fabric.grille[k] = g; fabric.under[k] = u; fabric.cracks[k] = c; this.redraw.push(k);
      const kind = kindOf(w), d = kind === 1 ? 1 : 0; wallKind[k] = kind; if (this.dark[k] !== d) { this.dark[k] = d; this.sightVer++; }
    }
  }
  private mark(t: Thing, gone = false) {
    const k = Math.floor(t.y) * MAP.w + Math.floor(t.x); if (t.p === 'Smoke') { if (wallKind[k] !== 1) { const v = gone ? 0 : 1; if (this.dark[k] !== v) { this.dark[k] = v; this.sightVer++; } } return; }
    if (t.def.door) {
      const st = t.state & 3, v = !gone && t.def.occluder !== false && (st === 0 || st === 3) ? 1 : 0;
      if (this.dark[k] !== v && wallKind[k] !== 1) { this.dark[k] = v; this.sightVer++; }
    }
    const solid = !gone && (t.def.door ? !doorOpen(t.state) : !(t.state & S.pulled) && !(t.def.locker && !t.def.locker.tray && t.state & S.open) && isSolid(t.def));
    const now = solid ? k : -1;
    if (t.solidAt === now) return;
    if (t.solidAt >= 0) this.solid[t.solidAt]--;
    if (now >= 0) this.solid[now]++;
    t.solidAt = now;
  }

  snapshot(b: Uint8Array) {
    const s = decodeSnapshot(b), now = performance.now();
    this.tick = s.tick;
    const lead = s.tick * 50 - now;
    if (!this.haveClock || Math.abs(lead - this.offset) > 1500) { this.offset = lead; this.haveClock = true; this.jitter = 1; }
    else {
      const late = (this.offset - lead) / 50; // ticks later than the smoothest arrival seen lately
      this.jitter += (Math.min(6, Math.abs(late)) - this.jitter) * (Math.abs(late) > this.jitter ? 0.2 : 0.01);
      this.offset += (lead - this.offset) * (lead > this.offset ? 0.15 : 0.02);
    }
    for (const u of s.updates) {
      let t = this.things.get(u.id);
      if (u.proto != null || !t) {
        if (u.proto == null) continue;
        const human = u.proto === HUMAN_INDEX, p = human ? 'Human' : PROTO_IDS[u.proto];
        t = { id: u.id, p, def: human ? HUMAN : PROTOS[p], human, x: 0, y: 0, state: 0, stateAt: -1e9, extra: null, extraVer: 0, path: [], solidAt: -1, born: s.tick };
        this.things.set(u.id, t);
      }
      if (u.x != null) {
        const x = u.x / POS, y = u.y! / POS, last = t.path.at(-1);
        if (last && last.t < s.tick - 1) t.path.push({ t: s.tick - 1, x: last.x, y: last.y }); // it stood still until now
        if (last && Math.hypot(last.x - x, last.y - y) > 2.5) t.path = [];
        t.path.push({ t: s.tick, x, y }); if (t.path.length > 12) t.path.shift();
        t.x = x; t.y = y;
      }
      if (u.state != null) { if (t.state !== u.state || u.proto != null) { t.state = u.state; if (u.proto == null) t.stateAt = now; } }
      if (u.extra != null) { t.extra = u.extra ? JSON.parse(u.extra) : null; t.extraVer++; }
      this.mark(t); this.changed.add(t.id);
    }
    for (const id of s.removed) { const t = this.things.get(id); if (t) { this.mark(t, true); this.things.delete(id); this.gone.push(id); this.changed.delete(id); } }
    this.reconcile(s);
  }

  private reconcile(s: { x: number; y: number; ack: number; factor: number; dir: number }) {
    const ox = this.x, oy = this.y, opx = this.px, opy = this.py;
    this.factor = s.factor;
    const behind = (q: number) => ((q - s.ack) & 0xffff) < 0x8000 && q !== s.ack;
    this.waiting = this.synced ? this.waiting.filter((w) => behind(w.q)) : [];
    const m = { x: s.x, y: s.y }, p = { x: s.x, y: s.y };
    for (const w of this.waiting) { p.x = m.x; p.y = m.y; this.glide(m, ...wish(w.i, s.factor)); }
    this.x = m.x; this.y = m.y; this.px = this.waiting.length ? p.x : m.x; this.py = this.waiting.length ? p.y : m.y;
    if (!this.waiting.length) this.dir = s.dir;
    if (!this.synced) { this.synced = true; this.ex = this.ey = 0; return; }
    // Keep the picture where it was and let the difference drain away.
    this.ex += ox - this.x; this.ey += oy - this.y;
    this.px += (opx - ox) - (this.px - this.x); this.py += (opy - oy) - (this.py - this.y);
    if (Math.hypot(this.ex, this.ey) > 4) { this.ex = this.ey = 0; this.px = this.x; this.py = this.y; }
  }

  /** The AI looks from place to place and nothing gets in its way. */
  floating = false;
  private glide(m: { x: number; y: number }, x: number, y: number) { if (!this.floating) { slide(m, x, y, this.blocked); return; } m.x = Math.max(1, Math.min(MAP.w - 1, m.x + x)); m.y = Math.max(1, Math.min(MAP.h - 1, m.y + y)); }
  /** One local tick: move at once, and return the bytes to send. */
  step(i: MoveInput): Uint8Array | null {
    if (!this.synced) return null;
    this.px = this.x; this.py = this.y;
    const v = wish(i, this.factor);
    this.moving = !!(v[0] || v[1]); this.running = this.moving && i.run;
    if (this.moving) { this.glide(this, v[0], v[1]); this.dir = dirOf(i.dx, i.dy, this.dir); }
    const q = this.seq; this.seq = (this.seq + 1) & 0xffff;
    if (this.waiting.length < 60) this.waiting.push({ q, i });
    return encodeInputs(q, [i]);
  }
  /** Where to draw this player, `f` of the way through the current local tick. */
  self(f: number, dt: number): [number, number] {
    const far = Math.hypot(this.ex, this.ey), k = far > 1e-4 ? Math.max(0, 1 - Math.min(1 - Math.exp(-dt * 10), (7 * dt) / far)) : 0; // small slips vanish, big ones glide
    this.ex *= k; this.ey *= k;
    return [this.px + (this.x - this.px) * f + this.ex, this.py + (this.y - this.py) * f + this.ey];
  }
  /** The server tick now on screen for everyone but you. */
  shown() { return Math.round((performance.now() + this.offset) / 50 - this.delay); }
  get delay() { return Math.min(5, 1.6 + this.jitter); }
  /** Where to draw anyone or anything else: slightly in the past, between two known points. */
  at(t: Thing, now: number): [number, number] {
    const p = t.path; if (p.length < 2) return [t.x, t.y];
    const k = (now + this.offset) / 50 - this.delay;
    for (let i = p.length - 1; i > 0; i--) if (p[i - 1].t <= k) {
      const a = p[i - 1], b = p[i], f = Math.min(1, (k - a.t) / Math.max(1, b.t - a.t));
      return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
    }
    return [p[0].x, p[0].y];
  }
}
