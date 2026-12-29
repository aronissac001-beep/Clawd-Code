import { readFileSync } from 'node:fs';
import { Room } from '../sim/room.ts';
import type { RoomOptions } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';
import { PROTO_IDS } from '../sim/content.ts';
import { HUMAN_INDEX, decodeSnapshot, encodeInputs } from '../sim/wire.ts';

export const MAP = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')) as StationMap;
export const file = (id: string) => readFileSync(new URL(`../content/maps/${id}.station.json`, import.meta.url), 'utf8');
export const room = (o: Partial<RoomOptions> = {}, map = MAP) => new Room(map, { code: 'TEST', seed: 42, crew: map === MAP ? 24 : undefined, ...o });

/** A device with no screen: keeps everything it is sent, exactly as a browser would receive it. */
export class Phone {
  got: any[] = []; raw: string[] = []; bytes = 0; closed = ''; slow = 0;
  ents = new Map<number, any>(); snap: any = null; seq = 0; s: any; r: Room; token: string;
  conn: any;
  constructor(r: Room, token: string) { this.r = r; this.token = token; this.open(); }
  open() {
    this.closed = ''; this.ents.clear(); this.seq = 0;
    const conn = { send: (d: string | Uint8Array) => { if (this.conn === conn) this.take(d); }, close: (why: string) => { if (this.conn === conn) this.closed = why; }, buffered: () => this.slow };
    this.conn = conn;
    this.s = this.r.connect(this.token, conn);
  }
  drop() { this.r.disconnect(this.s, this.conn); this.conn = null; }
  private take(d: string | Uint8Array) {
    if (typeof d === 'string') { this.bytes += d.length; this.raw.push(d); this.got.push(JSON.parse(d)); return; }
    this.bytes += d.length;
    const p = (this.snap = decodeSnapshot(d));
    for (const u of p.updates) {
      const e = this.ents.get(u.id) ?? { id: u.id };
      if (u.proto != null) e.p = u.proto === HUMAN_INDEX ? 'Human' : PROTO_IDS[u.proto];
      if (u.x != null) { e.x = u.x / 256; e.y = u.y! / 256; }
      if (u.state != null) e.state = u.state;
      if (u.extra != null) e.extra = u.extra ? JSON.parse(u.extra) : null;
      this.ents.set(u.id, e);
    }
    for (const id of p.removed) this.ents.delete(id);
  }
  tell(m: object) { this.r.receive(this.s, JSON.stringify(m)); }
  act(i: object) { this.tell({ t: 'act', i }); }
  join(name: string, job = 'Passenger') { this.tell({ t: 'join', name, job, look: {} }); return this; }
  push(dx: number, dy: number, run = false) { this.r.receive(this.s, encodeInputs(this.seq, [{ dx, dy, run }])); this.seq = (this.seq + 1) & 0xffff; }
  last(t: string) { return this.got.filter((m) => m.t === t).at(-1); }
  all(t: string) { return this.got.filter((m) => m.t === t); }
  get id(): number { return this.last('welcome')?.id; }
  get me() { return this.r.w.get(this.id)!; }
}
export const run = (r: Room, ticks: number, each?: (i: number) => void) => { for (let i = 0; i < ticks; i++) { each?.(i); r.tick(); } };
/** Moves people to a clear spot next to one another, for tests about what happens once they meet. */
export function meet(r: Room, a: Phone, b: Phone, x = 0, y = 0) {
  if (!x) [x, y] = clearing(r);
  r.w.moveTo(a.me, x, y); r.w.moveTo(b.me, x + 1, y);
  for (const p of [a, b]) p.me.body!.seat = 0;
}
export function clearing(r: Room): [number, number] {
  const w = r.w, id = w.map.areas.findIndex((a) => a.id === 'arrivals') + 1;
  for (let k = 0; k < w.map.area.length; k++) if (w.map.area[k] === id) {
    const x = k % w.w, y = Math.floor(k / w.w);
    let ok = true; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 2; dx++) if (w.blocked(x + dx, y + dy) || [...w.on(x + dx, y + dy)].some((i) => w.get(i)!.body)) ok = false;
    if (ok) return [x + 0.5, y + 0.5];
  }
  throw new Error('no clearing');
}
