// The binary formats. Encoder and decoder sit side by side so they cannot drift apart.
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import type { MoveInput } from './move.ts';

export const HUMAN_INDEX = 65535;
export const F = { new: 1, pos: 2, state: 4, extra: 8 } as const;
/** State byte. Doors use the low two bits for their state and OPEN for the refusal light. */
export const S = { open: 4, locked: 8, on: 16, broken: 32, pulled: 64, fly: 128, down: 4, seat: 8, deny: 4, nopower: 8, welded: 16, alert: 32, fire: 16, dead: 32, crit: 128, panel: 64 } as const;

export function stateOf(w: World, e: Ent): number {
  if (e.door) return e.door.state | (e.door.denyUntil > w.tick + 10 ? S.deny : 0) | (e.powered === false ? S.nopower : 0) | (e.welded ? S.welded : 0) | (e.loom?.open ? S.panel : 0) | (e.alert ? S.alert : 0);
  let s = e.dir & 3;
  if (e.body) return s | (e.body.downUntil > w.tick || e.body.life.state ? S.down : 0) | (e.body.life.burning ? S.fire : 0) | (e.body.life.state === 2 ? S.dead : e.body.life.state ? S.crit : 0) | (e.body.seat ? S.seat : 0) | (e.pulledBy ? S.pulled : 0);
  if (e.locker) s |= (e.locker.open ? S.open : 0) | (e.locker.locked ? S.locked : 0) | (e.welded ? S.welded : 0);
  else if (e.powered === false) s |= S.nopower;
  if (e.alert) s |= S.open;
  return s | (e.on ? S.on : 0) | (e.broken ? S.broken : 0) | (e.pulledBy ? S.pulled : 0) | (e.fly ? S.fly : 0);
}
export const doorOpen = (s: number) => (s & 3) === DOOR.open;

export class Writer {
  buf = new Uint8Array(4096); view = new DataView(this.buf.buffer); n = 0;
  private room(k: number) { if (this.n + k > this.buf.length) { const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k)); b.set(this.buf); this.buf = b; this.view = new DataView(b.buffer); } }
  u8(v: number) { this.room(1); this.buf[this.n++] = v; }
  u16(v: number) { this.room(2); this.view.setUint16(this.n, v, true); this.n += 2; }
  u32(v: number) { this.room(4); this.view.setUint32(this.n, v, true); this.n += 4; }
  f32(v: number) { this.room(4); this.view.setFloat32(this.n, v, true); this.n += 4; }
  vu(v: number) { while (v > 127) { this.u8((v & 127) | 128); v >>>= 7; } this.u8(v); }
  str(s: string) { const b = new TextEncoder().encode(s); this.vu(b.length); this.room(b.length); this.buf.set(b, this.n); this.n += b.length; }
  done() { return this.buf.slice(0, this.n); }
}
export class Reader {
  private v: DataView; private b: Uint8Array; n = 0;
  constructor(b: Uint8Array) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.b[this.n++]; }
  u16() { const v = this.v.getUint16(this.n, true); this.n += 2; return v; }
  u32() { const v = this.v.getUint32(this.n, true); this.n += 4; return v; }
  f32() { const v = this.v.getFloat32(this.n, true); this.n += 4; return v; }
  vu() { let v = 0, s = 0, b; do { b = this.u8(); v |= (b & 127) << s; s += 7; } while (b & 128); return v >>> 0; }
  str() { const l = this.vu(), s = new TextDecoder().decode(this.b.subarray(this.n, this.n + l)); this.n += l; return s; }
}

export interface Delta { id: number; proto?: number; x?: number; y?: number; state?: number; extra?: string }
export interface Snapshot { tick: number; ack: number; x: number; y: number; factor: number; dir: number; updates: Delta[]; removed: number[] }

export function encodeSnapshot(w: Writer, s: Snapshot): Uint8Array {
  w.n = 0;
  w.u8(1); w.u32(s.tick); w.u16(s.ack); w.f32(s.x); w.f32(s.y); w.u8(Math.min(255, Math.round(s.factor * 100))); w.u8(s.dir);
  w.vu(s.updates.length);
  for (const u of s.updates) {
    w.vu(u.id);
    w.u8((u.proto != null ? F.new : 0) | (u.x != null ? F.pos : 0) | (u.state != null ? F.state : 0) | (u.extra != null ? F.extra : 0));
    if (u.proto != null) w.u16(u.proto);
    if (u.x != null) { w.u16(u.x); w.u16(u.y!); }
    if (u.state != null) w.u8(u.state);
    if (u.extra != null) w.str(u.extra);
  }
  w.vu(s.removed.length);
  for (const id of s.removed) w.vu(id);
  return w.done();
}
export function decodeSnapshot(b: Uint8Array): Snapshot {
  const r = new Reader(b); r.u8();
  const s: Snapshot = { tick: r.u32(), ack: r.u16(), x: r.f32(), y: r.f32(), factor: r.u8() / 100, dir: r.u8(), updates: [], removed: [] };
  for (let n = r.vu(); n > 0; n--) {
    const u: Delta = { id: r.vu() }, m = r.u8();
    if (m & F.new) u.proto = r.u16();
    if (m & F.pos) { u.x = r.u16(); u.y = r.u16(); }
    if (m & F.state) u.state = r.u8();
    if (m & F.extra) u.extra = r.str();
    s.updates.push(u);
  }
  for (let n = r.vu(); n > 0; n--) s.removed.push(r.vu());
  return s;
}
export const POS = 256; // position units per tile

/** Client to server: a run of joystick samples, one per simulation tick. */
export function encodeInputs(first: number, list: MoveInput[]): Uint8Array {
  const b = new Uint8Array(4 + list.length * 3), v = new DataView(b.buffer);
  b[0] = 2; v.setUint16(1, first, true); b[3] = list.length;
  list.forEach((i, k) => { v.setInt8(4 + k * 3, i.dx); v.setInt8(5 + k * 3, i.dy); b[6 + k * 3] = i.run ? 1 : 0; });
  return b;
}
export function decodeInputs(b: Uint8Array): { first: number; list: MoveInput[] } | null {
  if (b[0] !== 2 || b.length < 4 || b.length !== 4 + b[3] * 3) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), list: MoveInput[] = [];
  for (let k = 0; k < b[3]; k++) list.push({ dx: v.getInt8(4 + k * 3), dy: v.getInt8(5 + k * 3), run: b[6 + k * 3] === 1 });
  return { first: v.getUint16(1, true), list };
}
