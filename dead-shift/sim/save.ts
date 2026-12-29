// A shift put away and taken out again. Everything alive is plain data hanging off the room, so it is written
// down as a graph: each object once, and everywhere else by its number. What cannot be written is what a
// person is in the middle of; they put it down, and think of what to do next when the shift goes on.
import { KITCHEN, PROTOS } from './content.ts';
import { CHARACTERS, QUIRKS } from './mind/nature.ts';
import { ASIDES } from './rng.ts';
import { CHASSIS } from './silicon.ts';
import { HUMAN } from './world.ts';

/** What a kind of object needs: what to leave out, and what to put right once everything is back. */
export interface Kind { is: { prototype: object }; skip?: string[]; back?: (o: any) => void }
type Row = unknown[];

/** Things from the content files are named by where they stand, never copied. */
let known: { of: Map<object, number>; list: object[] } | null = null;
function content() {
  if (known) return known; const of = new Map<object, number>(), list: object[] = [], todo: object[] = [PROTOS, HUMAN, KITCHEN, CHASSIS, CHARACTERS, QUIRKS];
  while (todo.length) { const o = todo.pop()!; if (of.has(o)) continue; of.set(o, list.length); list.push(o); for (const v of Object.values(o)) if (v && typeof v === 'object') todo.push(v); }
  return (known = { of, list });
}
const TYPED = Object.fromEntries([Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array].map((c) => [c.name, c])) as Record<string, any>, NAME = new Map(Object.entries(TYPED).map(([n, c]) => [c.prototype, n]));
const bytes = (a: ArrayBufferView) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unbytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** What a row holds, by its first number. Anything from 0 up is the list of names its values go by. */
const LIST = -1, MAP = -2, SET = -3, RE = -4, RAW = -5, HOLES = -6;

/** `tag` says which build it belongs to: the numbers mean nothing in any other. */
export function freeze(root: object, kinds: Kind[], tag: string): string {
  const at = new Map<object, number>(), queue: object[] = [], shapes = new Map<string, number>(), names: string[][] = [], rows: Row[] = [], aside: [string, number, unknown][] = [], st = content().of, kindOf = new Map(kinds.map((k, i) => [k.is.prototype, i]));
  const ref = (o: object): string => { const s = st.get(o); if (s !== undefined) return `~c${s}`; let i = at.get(o); if (i === undefined) { i = queue.length; at.set(o, i); queue.push(o); } return `~${i}`; };
  // Numbers and words go in as they are. "~" starts whatever is neither.
  const val = (v: unknown): unknown => {
    switch (typeof v) {
      case 'number': return Number.isFinite(v) ? (Object.is(v, -0) ? '~z' : v) : v === Infinity ? '~i' : v === -Infinity ? '~j' : '~n';
      case 'string': return v[0] === '~' ? `~s${v}` : v; case 'boolean': return v; case 'undefined': return '~u';
      case 'object': return v === null ? null : ref(v); default: return null;
    }
  };
  const row = (o: object): Row => {
    if (Array.isArray(o)) { const n = o.length, all: Row = new Array(n + 1); all[0] = LIST; let i = 0; for (; i < n && (o[i] !== undefined || i in o); i++) all[i + 1] = val(o[i]); if (i === n) return all; const l: Row = [HOLES, o.length]; o.forEach((v, i) => l.push(i, val(v))); return l; }
    if (o instanceof Map) { const l: Row = [MAP]; for (const [k, v] of o) l.push(val(k), val(v)); return l; } if (o instanceof Set) { const l: Row = [SET]; for (const v of o) l.push(val(v)); return l; }
    if (o instanceof RegExp) return [RE, o.source, o.flags]; if (ArrayBuffer.isView(o)) return [RAW, NAME.get(Object.getPrototypeOf(o)), bytes(o)];
    const p = Object.getPrototypeOf(o), k = kindOf.get(p) ?? -1, skip = kinds[k]?.skip; if (k < 0 && p !== Object.prototype && p !== null) throw new Error(`cannot put away a ${p?.constructor?.name}`);
    const l: Row = [0, k]; let id = ''; for (const q in o) { const v = (o as any)[q]; if (typeof v === 'function' || skip?.includes(q)) continue; id += `${q}\n`; l.push(val(v)); }
    let s = shapes.get(id); if (s === undefined) { s = names.length; shapes.set(id, s); names.push(id.split('\n').slice(0, -1)); } l[0] = s; return l;
  };
  ref(root); for (let i = 0; i < queue.length; i++) { rows.push(row(queue[i])); for (const [name, m] of ASIDES) if (m.has(queue[i])) aside.push([name, i, val(m.get(queue[i]))]); }
  return JSON.stringify({ tag, names, rows, aside });
}
/** Null if it was put away by another build, or is not one at all. */
export function thaw<T>(text: string, kinds: Kind[], tag: string): T | null {
  let q: { tag: string; names: string[][]; rows: Row[]; aside: [string, number, unknown][] }; try { q = JSON.parse(text); } catch { return null; } if (q?.tag !== tag) return null; const st = content().list;
  const all: any[] = q.rows.map((r) => { const t = r[0] as number; return t === LIST ? [] : t === HOLES ? new Array(r[1] as number) : t === MAP ? new Map() : t === SET ? new Set() : t === RE ? new RegExp(r[1] as string, r[2] as string) : t === RAW ? (() => { const b = unbytes(r[2] as string); return new TYPED[r[1] as string](b.buffer); })() : (r[1] as number) < 0 ? {} : Object.create(kinds[r[1] as number].is.prototype); });
  const val = (v: unknown): unknown => { if (typeof v !== 'string' || v[0] !== '~') return v; switch (v[1]) { case 'c': return st[+v.slice(2)]; case 'z': return -0; case 'i': return Infinity; case 'j': return -Infinity; case 'n': return NaN; case 'u': return undefined; case 's': return v.slice(2); default: return all[+v.slice(1)]; } };
  q.rows.forEach((r, i) => {
    const o = all[i], t = r[0] as number; if (t === LIST) for (let j = 1; j < r.length; j++) o.push(val(r[j])); else if (t === HOLES) for (let j = 2; j < r.length; j += 2) o[r[j] as number] = val(r[j + 1]); else if (t === MAP) for (let j = 1; j < r.length; j += 2) o.set(val(r[j]), val(r[j + 1])); else if (t === SET) for (let j = 1; j < r.length; j++) o.add(val(r[j])); else if (t >= 0) q.names[t].forEach((n, j) => { o[n] = val(r[j + 2]); });
  });
  for (const [name, i, v] of q.aside) ASIDES.get(name)?.set(all[i], val(v)); q.rows.forEach((r, i) => { if ((r[0] as number) >= 0 && (r[1] as number) >= 0) kinds[r[1] as number].back?.(all[i]); }); return all[0] as T;
}
