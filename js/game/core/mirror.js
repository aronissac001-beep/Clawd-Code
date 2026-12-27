// The sim's mirror (v0.8 WRK, docs/FEATURES-v08.md F10). The sim runs in a module worker (core/simworker.js); the
// main thread renders and handles input from a read-only MIRROR of its state. This file is both halves, pure and
// DOM-free, so Node tests run the whole diff path without a real Worker (tools/tests/mirror.test.mjs):
//
//   MirrorSource(s)   worker side. collect({ full }) -> { patch, transfer } : what changed since the last collect.
//   applyPatch(m, p)  main side. Writes a patch into the mirror state m in place (same objects where it can, so a
//                     sheet that holds a colonist keeps it) and returns { ms, marks } (marks: voxels to redraw).
//
// A patch (posted at most 30 times a second, fewer when it is big: <= 300 KB/s):
//   tick, ev          the tick, the bus events drained since the last post (re-emitted on the main thread)
//   root              root scalars and records whose value changed (tick, rng, next every post; the rest round robin)
//   (after an order was carried out the next post compares every record and slot, so a paused hold shows it at once)
//   colony, st        sub-records of s.colony and s.st whose value changed (every 10 ticks per record, round robin;
//                     the movers' records colony.visitors and colony.carts every post), with their key order
//   rt                runtime records (rooms, stock, queues ...) whose value changed (as the sub-records); the typed
//                     arrays of s.rt travel as layers
//   ent               the movers (col, anim, foes) and raids and zones, by id: changed fields of each, and the id order
//   slots             items and buildings changed since the last post: buildings the BUS hooks placed, built or removed
//                     named, plus a round robin slice of both arrays (a version per slot, kept here only, never saved)
//   lay               changed 16 x 16 chunks of each typed layer (s.L and the typed arrays of s.rt), as one typed
//                     array per layer (transferable): a shadow copy in the worker finds the chunks
//   marks             the voxels the terrain API asked to redraw (world/terrain.js onRenderDirty)
//   acks              [[command id, ok, reason, data?]] of the commands applied since the last post (data: ackData)
// Nothing here writes the source state, draws from a stream or reads the clock in the sim: the hash cannot move.

import { clockNow as now } from '../../engine/loop.js';

export const CHUNK = 16;
export const RECORD_EVERY = 10;          // ticks between two checks of one record (round robin)
export const SLOT_SLICES = 8;            // items and buildings: the whole array is checked over this many posts
const BLOCK = 4096;                      // flat blocks of a layer that is not plane-shaped (bitsets)
// not mirrored: the event queue (posted as events), the renderer's own cache, the transient dirty flags, the realm
// record (an input the main thread already holds) and the region graph (the copy patches its own from the labels when it is
// asked who can reach what: applyPatch marks the clusters, world/regions.js freshen)
const RT_SKIP = new Set(['events', 'render', 'dirty', 'realm', 'regionGraph']);
const RT_WORDS = 600000;                 // the typed arrays of s.rt: at most this many words compared per post (round robin)
const REACH_LAYERS = new Set(['rt.region', 'rt.regionH', 'L.terrain']);   // their chunks are the region clusters (CHUNK = CLUSTER)
const SLOW_MS = 0.3;                     // a record whose check takes longer is checked less often (x ms / SLOW_MS, <= 30x)
const BY_ID = ['col', 'anim', 'foes', 'raids', 'zones'];
// v0.9.2: colonists are compared 4 levels down (col.hp.wounds[k].age), not 2: every wound ages every 20 ticks, so the
// whole wound list of every hurt colonist went in each patch (180 people: 120+ KB a patch, over the 300 KB/s budget)
const COL_DEPTH = 4;
const SLOTS = ['items', 'bld'];
const ROOT_SKIP = new Set(['L', 'rt', 'colony', 'st', ...BY_ID, ...SLOTS]);
const ROOT_EVERY_POST = new Set(['tick', 'rng', 'next', 'speed']);
const COLONY_EVERY_POST = new Set(['visitors', 'carts', 'alchw']);   // alchw: mixtures in the air and on the ground (v0.10.3 THROW)

// ---- fingerprints: a 2 x 32-bit hash of a value's content (key order counts: records are hashed by it) ---------
let A = 0, B = 0;
const f64 = new Float64Array(1), u32of = new Uint32Array(f64.buffer);
const mix = (v) => { A = Math.imul(A ^ v, 0x01000193); B = Math.imul((B + v) ^ (B >>> 15), 0x2c1b3c6d); };
function hstr(t) { mix(t.length | 0x40000000); for (let i = 0; i < t.length; i++) mix(t.charCodeAt(i)); }
function hval(v, depth) {
  if (v === null) { mix(1); return; }
  switch (typeof v) {
    case 'undefined': mix(2); return;
    case 'boolean': mix(v ? 3 : 4); return;
    case 'number': if ((v | 0) === v) { mix(5); mix(v); } else { f64[0] = v; mix(6); mix(u32of[0]); mix(u32of[1]); } return;
    case 'string': mix(7); hstr(v); return;
    case 'object': break;
    default: mix(8); return;
  }
  if (ArrayBuffer.isView(v)) {
    mix(9); mix(v.length); hstr(v.constructor.name);
    const al = (v.byteOffset & 3) === 0 && (v.byteLength & 3) === 0;
    const w = al ? new Uint32Array(v.buffer, v.byteOffset, v.byteLength >> 2) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    for (let i = 0; i < w.length; i++) mix(w[i]);
    return;
  }
  if (depth > 40) { mix(10); return; }
  if (Array.isArray(v)) { mix(11); mix(v.length); for (let i = 0; i < v.length; i++) hval(v[i], depth + 1); return; }
  if (v instanceof Map) { mix(12); mix(v.size); for (const [k, x] of v) { hval(k, depth + 1); hval(x, depth + 1); } return; }
  if (v instanceof Set) { mix(13); mix(v.size); for (const x of v) hval(x, depth + 1); return; }
  mix(14);
  for (const k in v) { if (!Object.prototype.hasOwnProperty.call(v, k)) continue; hstr(k); hval(v[k], depth + 1); }
}
/** A value's fingerprint as a number (53 bits of the two lanes). */
export function fingerprint(v) { A = 0x811c9dc5; B = 0x9e3779b9; hval(v, 0); return (A >>> 0) * 2097152 + ((B >>> 0) & 0x1fffff); }

/** Rough posted size of a value in bytes (the 300 KB/s budget): typed arrays by their bytes, the rest by its JSON length. */
export function approxBytes(v, depth = 0) {
  if (v === null || v === undefined) return 4;
  if (typeof v === 'number') return 8;
  if (typeof v === 'boolean') return 5;
  if (typeof v === 'string') return v.length + 2;
  if (typeof v !== 'object') return 4;
  if (ArrayBuffer.isView(v)) return v.byteLength + 16;
  if (depth > 40) return 4;
  let n = 2;
  if (Array.isArray(v)) { for (const x of v) n += approxBytes(x, depth + 1) + 1; return n; }
  if (v instanceof Map) { for (const [k, x] of v) n += approxBytes(k, depth + 1) + approxBytes(x, depth + 1) + 2; return n; }
  if (v instanceof Set) { for (const x of v) n += approxBytes(x, depth + 1) + 1; return n; }
  for (const k in v) n += k.length + 4 + approxBytes(v[k], depth + 1);
  return n;
}

// ---- layers: the typed arrays of s.L and s.rt, diffed by 16 x 16 chunks against a shadow copy -------------------
/** The chunk geometry of an array of `len` elements on a w x h map: plane-shaped (len a multiple of w * h) or flat. */
export function layerGeom(len, w, h) {
  const plane = w * h;
  if (plane > 0 && len > 0 && len % plane === 0) {
    const cx = Math.ceil(w / CHUNK), cy = Math.ceil(h / CHUNK), z = len / plane;
    return { flat: false, w, h, plane, cx, cy, z, n: cx * cy * z };
  }
  return { flat: true, len, n: Math.ceil(len / BLOCK) };
}
/** Element range [x0, x1) x [y0, y1) of chunk k (plane geometry) or [o0, o1) (flat). */
function chunkBox(g, k) {
  if (g.flat) return { o0: k * BLOCK, o1: Math.min(g.len, (k + 1) * BLOCK) };
  const cx = k % g.cx, r = (k / g.cx) | 0, cy = r % g.cy, z = (r / g.cy) | 0;
  const x0 = cx * CHUNK, y0 = cy * CHUNK;
  return { z, x0, y0, x1: Math.min(g.w, x0 + CHUNK), y1: Math.min(g.h, y0 + CHUNK) };
}
const chunkLen = (g, k) => { const b = chunkBox(g, k); return g.flat ? b.o1 - b.o0 : (b.x1 - b.x0) * (b.y1 - b.y0); };
/** Copy chunk k of `src` into `dst` at `at` (pack) or from `src` at `at` into chunk k of `dst` (unpack). */
function copyChunk(g, k, from, to, at, pack) {
  const b = chunkBox(g, k);
  if (g.flat) {
    if (pack) to.set(from.subarray(b.o0, b.o1), at); else to.set(from.subarray(at, at + b.o1 - b.o0), b.o0);
    return b.o1 - b.o0;
  }
  const rw = b.x1 - b.x0;
  let o = at;
  for (let y = b.y0; y < b.y1; y++) {
    const e = b.z * g.plane + y * g.w + b.x0;
    if (pack) to.set(from.subarray(e, e + rw), o); else to.set(from.subarray(o, o + rw), e);
    o += rw;
  }
  return o - at;
}
/** The chunk of element e. */
function chunkOf(g, e) {
  if (g.flat) return (e / BLOCK) | 0;
  const z = (e / g.plane) | 0, r = e - z * g.plane, y = (r / g.w) | 0, x = r - y * g.w;
  return (z * g.cy + (y >> 4)) * g.cx + (x >> 4);
}
/** Words of a typed array for a fast compare (u32 when aligned), with the elements per word. */
function words(a) {
  const bpe = a.BYTES_PER_ELEMENT;
  if (bpe <= 4 && (a.byteOffset & 3) === 0 && (a.byteLength & 3) === 0) return { w: new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2), per: 4 / bpe };
  return { w: a, per: 1 };
}
/** Changed chunks of `cur` against `shadow` (both the same type and length): sorted chunk keys. */
export function diffChunks(g, cur, shadow) {
  const a = words(cur), b = words(shadow), wa = a.w, wb = b.w, per = a.per, out = [];
  let last = -1;
  const n = wa.length;
  for (let i = 0; i < n; i++) {
    if (wa[i] === wb[i]) continue;
    const e0 = i * per, k0 = chunkOf(g, e0), k1 = chunkOf(g, Math.min(cur.length - 1, e0 + per - 1));
    if (k0 !== last) { out.push(k0); last = k0; }
    if (k1 !== k0 && k1 !== last) { out.push(k1); last = k1; }
  }
  if (out.length < 2) return out;
  out.sort((x, y) => x - y);
  let w = 1;
  for (let i = 1; i < out.length; i++) if (out[i] !== out[w - 1]) out[w++] = out[i];
  out.length = w;
  return out;
}
/** Pack the chunks `keys` of `cur` into one typed array of its type (and copy them into the shadow). */
export function packChunks(g, cur, keys, shadow = null) {
  let n = 0;
  for (const k of keys) n += chunkLen(g, k);
  const data = new cur.constructor(n);
  let at = 0;
  for (const k of keys) { const m = copyChunk(g, k, cur, data, at, true); if (shadow) copyChunk(g, k, data, shadow, at, false); at += m; }
  return data;
}
/** Write packed chunks into `dst`. */
export function unpackChunks(g, dst, keys, data) {
  let at = 0;
  for (const k of keys) at += copyChunk(g, k, data, dst, at, false);
  return at;
}

// ---- nested diffs: a plain object is diffed key by key (depth levels down); anything else is a leaf -------------
// A node caches what the mirror holds: { fp } for a leaf, { kids: Map(key -> node), kfp (key order) } for an object.
// A change is { v: value } (the whole value) or { d: { o?: key order, v?: { k: value }, s?: { k: sub-diff } } }.
const newNode = () => ({ fp: NaN, kids: null, kfp: NaN, arr: false });
const ARR_MAX = 4096;   // longer arrays are leaves
const isPlain = (o) => !!o && typeof o === 'object' && !Array.isArray(o) && !ArrayBuffer.isView(o) && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
const nestable = (v) => isPlain(v) || (Array.isArray(v) && v.length <= ARR_MAX);
function diffObj(node, obj, depth) {
  let out = null, keys;
  if (node.arr) {
    // arrays: by index, with the length when it changed
    if (node.kfp !== obj.length) { node.kfp = obj.length; out = { n: obj.length }; for (const k of [...node.kids.keys()]) if (k >= obj.length) node.kids.delete(k); }
    keys = null;
  } else {
    keys = Object.keys(obj);
    const kfp = fingerprint(keys);
    if (node.kfp !== kfp) {
      node.kfp = kfp; out = { o: keys };
      const keep = new Set(keys);
      for (const k of [...node.kids.keys()]) if (!keep.has(k)) node.kids.delete(k);
    }
  }
  const n = keys ? keys.length : obj.length;
  for (let i = 0; i < n; i++) {
    const k = keys ? keys[i] : i;
    let kid = node.kids.get(k);
    if (!kid) { kid = newNode(); node.kids.set(k, kid); }
    const r = diffVal(kid, obj[k], depth - 1);
    if (r === undefined) continue;
    out = out || {};
    if ('d' in r) (out.s || (out.s = {}))[k] = r.d; else (out.v || (out.v = {}))[k] = r.v;
  }
  return out;
}
function diffVal(node, v, depth) {
  if (depth > 0 && nestable(v)) {
    const arr = Array.isArray(v);
    if (node.kids && node.arr === arr) { const d = diffObj(node, v, depth); return d ? { d } : undefined; }
    // a leaf (or new, or the other shape) becomes an object or array: send it whole, and cache its parts
    node.kids = new Map(); node.kfp = NaN; node.fp = NaN; node.arr = arr;
    diffObj(node, v, depth);
    return { v };
  }
  node.kids = null; node.kfp = NaN; node.arr = false;
  const fp = fingerprint(v);
  if (fp === node.fp) return undefined;
  node.fp = fp;
  return { v };
}
/** Apply a nested diff to obj (an object or an array) in place (keys in the source's order). */
export function applyDiff(obj, d) {
  if (d.n !== undefined && Array.isArray(obj)) obj.length = d.n;
  if (d.o) { const keep = new Set(d.o); for (const k of Object.keys(obj)) if (!keep.has(k)) delete obj[k]; }
  if (d.v) for (const k of Object.keys(d.v)) obj[k] = d.v[k];
  if (d.s) for (const k of Object.keys(d.s)) { const sub = d.s[k]; if (!obj[k] || typeof obj[k] !== 'object') obj[k] = sub.n !== undefined ? [] : {}; applyDiff(obj[k], sub); }
  if (d.o) reorder(obj, d.o);
  return obj;
}
const applyChange = (holder, k, r) => { if ('d' in r) { if (!holder[k] || typeof holder[k] !== 'object') holder[k] = r.d.n !== undefined ? [] : {}; applyDiff(holder[k], r.d); } else holder[k] = r.v; };

/**
 * v0.8.5: the plain fields of a command's result (numbers, strings, booleans and arrays of them: a haggle's `won`, a
 * trade's `refused`, a placement's `ids`), so a sheet that reads them works in the worker too (WorkerHost send's `then`).
 * Anything else (a state object, a function) stays in the worker: it could not be posted.
 */
export function ackData(r) {
  if (!r || typeof r !== 'object') return null;
  let out = null;
  const prim = (v) => v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
  for (const k of Object.keys(r)) {
    if (k === 'ok' || (k === 'reason' && !r.ok)) continue;   // a refusal's reason travels in the ack itself
    const v = r[k];
    if (prim(v)) (out || (out = {}))[k] = v;
    else if (Array.isArray(v) && v.length <= 4096 && v.every(prim)) (out || (out = {}))[k] = v.slice();
  }
  return out;
}

// ---- the worker side ---------------------------------------------------------------------------------------------
/**
 * Tracks what the mirror already holds and collects what changed. `s` is the worker's live state; `opts.bus` (the
 * BUS of core/bus.js) adds hooks that name the buildings placed, built or removed; `opts.onRender` (world/terrain.js
 * onRenderDirty) collects the voxels to redraw. Nothing here writes s.
 */
export class MirrorSource {
  constructor(s, { bus = null, onRender = null } = {}) {
    this.s = s;
    this.rec = new Map();       // record path -> { node (diff cache), next (tick of the next check), slot }
    this.keyFp = new Map();     // 'colony' | 'st' -> fingerprint of the key order
    this.ent = new Map();       // collection -> { ids fp, Map(id -> diff node) }
    this.slot = { items: [], bld: [] };   // index -> fingerprint (undefined: unknown)
    this.ver = { items: [], bld: [] };    // index -> version (bumped on each change; worker only)
    this.slotLen = { items: -1, bld: -1 };
    this.slotAt = 0;            // the round robin slice
    this.dirtyBld = new Set();
    this.shadow = new Map();    // layer path -> { g, shadow }
    this.marks = new Set(); this.marksAll = false;
    this.events = [];
    this.acks = [];
    this.told = false;          // this post follows an order (collect)
    this.posts = 0;
    this.rtAt = 0;              // the round robin over the typed arrays of s.rt
    this.now = now;
    this.unhook = [];
    if (bus) {
      const mark = (_s, b) => { if (b && Number.isInteger(b.id)) this.dirtyBld.add(b.id); };
      for (const k of ['placed', 'built', 'removed']) if (Array.isArray(bus[k])) { bus[k].push(mark); this.unhook.push(() => { const i = bus[k].indexOf(mark); if (i >= 0) bus[k].splice(i, 1); }); }
    }
    if (onRender) this.unhook.push(onRender((i) => { if (this.marks.size < 50000) this.marks.add(i); else this.marksAll = true; }));
  }
  dispose() { for (const f of this.unhook) f(); this.unhook = []; }
  /** Events drained from the sim since the last post (the worker calls this after each tick). */
  addEvents(list) { for (const e of list) this.events.push(e); }
  ack(id, r) { const x = ackData(r); this.acks.push(x ? [id, !!(r && r.ok), r && !r.ok ? String(r.reason || '') : null, x] : [id, !!(r && r.ok), r && !r.ok ? String(r.reason || '') : null]); }

  /**
   * A record due (or full): its change since the last send as { v } (the whole value) or { d } (a nested diff of a
   * plain object, `depth` levels down), else undefined. A record whose check is slow is checked less often.
   */
  _record(path, v, every, full, depth = 0) {
    let r = this.rec.get(path);
    const s = this.s;
    // each record has a slot 0-9 (round robin): it is checked once in every 10 ticks, at tick = slot mod 10
    if (!r) { r = { node: newNode(), next: 0, slot: this.rec.size % RECORD_EVERY }; this.rec.set(path, r); }
    if (!full && !every && !this.told && s.tick < r.next) return undefined;
    const t0 = this.now();
    const d = diffVal(r.node, v, depth);
    const ms = this.now() - t0, k = every ? 1 : Math.max(1, Math.min(30, Math.round(ms / SLOW_MS)));
    r.next = (Math.floor(s.tick / RECORD_EVERY) + k) * RECORD_EVERY + r.slot;
    return d;
  }
  /** Sub-records of an object (s.colony, s.st), each on its own cadence: { o: key order when it changed, x: { k: change } }. */
  _subs(name, obj, full, everyPost) {
    const x = {}; let any = false;
    const keys = Object.keys(obj), kfp = fingerprint(keys);
    let o = null;
    if (this.keyFp.get(name) !== kfp) {
      this.keyFp.set(name, kfp); o = keys; any = true;
      // forget the records of deleted keys
      for (const p of [...this.rec.keys()]) if (p.startsWith(name + '.') && !(p.slice(name.length + 1) in obj)) this.rec.delete(p);
    }
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i], d = this._record(name + '.' + k, obj[k], everyPost && everyPost.has(k), full, 2);
      if (d !== undefined) { x[k] = d; any = true; }
    }
    return any ? (o ? { o, x } : { x }) : null;
  }
  /** A by-id collection: [id, diff, fresh] per changed entity (fields and their sub-fields), and the id order when it changed. */
  _byId(key, list, full) {
    let st = this.ent.get(key);
    if (!st) { st = { idsFp: NaN, rows: new Map() }; this.ent.set(key, st); }
    const ids = list.map((e, i) => (e && e.id !== undefined ? e.id : -1 - i));
    const ifp = fingerprint(ids);
    const out = { up: [] };
    if (ifp !== st.idsFp || full) { st.idsFp = ifp; out.ids = ids; const keep = new Set(ids); for (const id of [...st.rows.keys()]) if (!keep.has(id)) st.rows.delete(id); }
    for (let i = 0; i < list.length; i++) {
      const e = list[i], id = ids[i];
      if (!e) continue;
      let row = st.rows.get(id);
      const fresh = !row;
      if (fresh) { row = newNode(); row.kids = new Map(); st.rows.set(id, row); }
      const d = diffObj(row, e, key === 'col' ? COL_DEPTH : 2);
      if (d || fresh) out.up.push([id, d || {}, fresh ? 1 : 0]);
    }
    return out.ids || out.up.length ? out : null;
  }
  _slots(key, arr, full) {
    const fps = this.slot[key], ver = this.ver[key], out = { up: [] };
    if (arr.length !== this.slotLen[key]) { out.len = arr.length; this.slotLen[key] = arr.length; if (fps.length > arr.length) { fps.length = arr.length; ver.length = arr.length; } }
    const check = (i) => {
      const e = arr[i], fp = e ? fingerprint(e) : 0;
      if (fps[i] === fp && !full) return;
      fps[i] = fp; ver[i] = (ver[i] | 0) + 1;
      out.up.push([i, e || null]);
    };
    if (full || this.told) { for (let i = 0; i < arr.length; i++) check(i); }
    else {
      const per = Math.ceil(arr.length / SLOT_SLICES), a = (this.slotAt % SLOT_SLICES) * per;
      for (let i = a; i < Math.min(arr.length, a + per); i++) check(i);
      if (key === 'bld') for (const i of this.dirtyBld) if (i < arr.length && (i < a || i >= a + per)) check(i);
      // slots past the old end (new stacks) are checked at once
      for (let i = fps.length; i < arr.length; i++) if (fps[i] === undefined) check(i);
    }
    return out.len !== undefined || out.up.length ? out : null;
  }
  _layers(full) {
    const s = this.s, out = [], transfer = [];
    const each = (path, a) => {
      if (!ArrayBuffer.isView(a) || a instanceof DataView) return;
      let sh = this.shadow.get(path);
      if (!sh || sh.shadow.length !== a.length || sh.shadow.constructor !== a.constructor) {
        sh = { g: layerGeom(a.length, s.w, s.h), shadow: new a.constructor(a.length) };
        this.shadow.set(path, sh);
        const keys = Array.from({ length: sh.g.n }, (_, k) => k);
        const data = packChunks(sh.g, a, keys, sh.shadow);
        out.push({ p: path, len: a.length, type: a.constructor.name, keys: Int32Array.from(keys), data }); transfer.push(data.buffer);
        return;
      }
      // the shadow is exactly what the mirror holds, so a full collect needs no more than the diff
      const keys = diffChunks(sh.g, a, sh.shadow);
      if (!keys.length) return;
      const data = packChunks(sh.g, a, keys, sh.shadow);
      const k32 = Int32Array.from(keys);
      out.push({ p: path, len: a.length, type: a.constructor.name, keys: k32, data }); transfer.push(data.buffer, k32.buffer);
    };
    for (const k of Object.keys(s.L)) each('L.' + k, s.L[k]);
    // the runtime arrays (light, rooms, occupancy ...): every one on a full collect, else round robin by a word budget
    const rk = Object.keys(s.rt).filter((k) => !RT_SKIP.has(k) && ArrayBuffer.isView(s.rt[k]));
    let budget = full ? Infinity : RT_WORDS, n = 0;
    const at = this.rtAt;
    for (; n < rk.length && budget > 0; n++) {
      const a = s.rt[rk[(at + n) % rk.length]];
      each('rt.' + rk[(at + n) % rk.length], a);
      budget -= a.byteLength >> 2;
    }
    if (rk.length) this.rtAt = (at + n) % rk.length;
    return { out, transfer };
  }

  /** Everything that changed since the last collect; full: every record, entity and slot is compared (a resync). */
  collect({ full = false } = {}) {
    const s = this.s, p = { tick: s.tick, seq: ++this.posts, full: !!full };
    // An order was carried out since the last post: this post looks at every record and slot. In a paused hold no tick comes to
    // bring the round robins about, so what the order changed (a squad's kit, a bench's bill) stayed unseen until play went on.
    this.told = this.acks.length > 0;
    // root scalars and records
    const root = {}; let anyRoot = false;
    for (const k of Object.keys(s)) {
      if (ROOT_SKIP.has(k)) continue;
      const d = this._record('root.' + k, s[k], ROOT_EVERY_POST.has(k), full, 1);
      if (d !== undefined) { root[k] = d; anyRoot = true; }
    }
    const del = [];
    for (const path of this.rec.keys()) if (path.startsWith('root.') && !(path.slice(5) in s)) del.push(path.slice(5));
    for (const k of del) this.rec.delete('root.' + k);
    if (anyRoot) p.root = root;
    if (del.length) p.rootDel = del;
    const c = this._subs('colony', s.colony, full, COLONY_EVERY_POST); if (c) p.colony = c;
    const t = this._subs('st', s.st, full, null); if (t) p.st = t;
    // runtime records (not the typed arrays: those are layers)
    const rt = {}; let anyRt = false;
    for (const k of Object.keys(s.rt)) {
      if (RT_SKIP.has(k)) continue;
      const v = s.rt[k];
      if (ArrayBuffer.isView(v)) continue;
      const x = this._record('rt.' + k, v, false, full, 1);
      if (x !== undefined) { rt[k] = x; anyRt = true; }
    }
    if (anyRt) p.rt = rt;
    // entities
    const ent = {}; let anyEnt = false;
    for (const k of BY_ID) { const e = this._byId(k, s[k], full); if (e) { ent[k] = e; anyEnt = true; } }
    if (anyEnt) p.ent = ent;
    const slots = {}; let anySlot = false;
    for (const k of SLOTS) { const e = this._slots(k, s[k], full); if (e) { slots[k] = e; anySlot = true; } }
    this.slotAt++; this.dirtyBld.clear();
    if (anySlot) p.slots = slots;
    const { out, transfer } = this._layers(full);
    if (out.length) p.lay = out;
    if (this.events.length) { p.ev = this.events; this.events = []; }
    if (this.marksAll) { p.marks = 'all'; this.marksAll = false; this.marks.clear(); }
    else if (this.marks.size) { const m = Uint32Array.from(this.marks); p.marks = m; transfer.push(m.buffer); this.marks.clear(); }
    if (this.acks.length) { p.acks = this.acks; this.acks = []; }
    return { patch: p, transfer };
  }
}

/** Rough posted bytes of a patch (the 300 KB/s budget). */
export function patchBytes(p) {
  let n = 64;
  for (const k of ['root', 'colony', 'st', 'rt', 'ent', 'slots', 'ev', 'acks', 'rootDel']) if (p[k]) n += approxBytes(p[k]);
  if (p.lay) for (const l of p.lay) n += l.data.byteLength + l.keys.byteLength + 32;
  if (p.marks && typeof p.marks !== 'string') n += p.marks.byteLength;
  return n;
}

// ---- the main side -----------------------------------------------------------------------------------------------
const TYPED = { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Uint8ClampedArray };
/** Replace the fields of `dst` with those of `src` in place (same object; keys in src order). */
function assignInPlace(dst, src) {
  for (const k of Object.keys(dst)) if (!(k in src)) delete dst[k];
  for (const k of Object.keys(src)) dst[k] = src[k];
  return dst;
}
/** Rebuild an object's key order in place (records whose key order is hashed: s.colony, s.st). */
function reorder(obj, order) {
  const keys = Object.keys(obj);
  if (keys.length === order.length && keys.every((k, i) => k === order[i])) return;
  const old = {};
  for (const k of keys) { old[k] = obj[k]; delete obj[k]; }
  for (const k of order) if (k in old) obj[k] = old[k];
}

/**
 * Apply a patch to the mirror state m (in place). `mark(i)` receives each voxel the terrain API asked to redraw
 * (the renderer's chunk caches; 'all' is passed as -1). Returns { ms, marks }.
 */
export function applyPatch(m, p, { mark = null } = {}) {
  const t0 = now();
  if (p.root) for (const k of Object.keys(p.root)) applyChange(m, k, p.root[k]);
  if (p.rootDel) for (const k of p.rootDel) delete m[k];
  for (const name of ['colony', 'st']) {
    const c = p[name];
    if (!c) continue;
    const obj = m[name];
    if (c.o) { const keep = new Set(c.o); for (const k of Object.keys(obj)) if (!keep.has(k)) delete obj[k]; }
    for (const k of Object.keys(c.x)) applyChange(obj, k, c.x[k]);
    if (c.o) reorder(obj, c.o);
  }
  if (p.rt) for (const k of Object.keys(p.rt)) applyChange(m.rt, k, p.rt[k]);
  if (p.ent) for (const key of Object.keys(p.ent)) {
    const e = p.ent[key], list = m[key];
    const byId = new Map();
    list.forEach((x, i) => { if (x) byId.set(x.id !== undefined ? x.id : -1 - i, x); });
    for (const [id, d, fresh] of e.up) {
      let o = byId.get(id);
      if (!o) { o = {}; byId.set(id, o); }
      else if (fresh && !d.o) { /* a fresh row always carries its key order */ }
      applyDiff(o, d);
    }
    if (e.ids) { list.length = 0; for (const id of e.ids) { const o = byId.get(id); list.push(o === undefined ? null : o); } }
  }
  if (p.slots) for (const key of Object.keys(p.slots)) {
    const e = p.slots[key], arr = m[key];
    if (e.len !== undefined) { if (arr.length > e.len) arr.length = e.len; while (arr.length < e.len) arr.push(null); }
    for (const [i, o] of e.up) {
      const cur = arr[i];
      arr[i] = o && cur && cur.id === o.id ? assignInPlace(cur, o) : o;
    }
  }
  if (p.lay) for (const l of p.lay) {
    const [where, name] = l.p.split('.');
    const host = where === 'L' ? m.L : m.rt;
    let a = host[name];
    if (!a || a.length !== l.len || a.constructor.name !== l.type) { const T = TYPED[l.type] || l.data.constructor; a = host[name] = new T(l.len); }
    unpackChunks(layerGeom(l.len, m.w, m.h), a, l.keys, l.data);
    if (REACH_LAYERS.has(l.p) && m.rt.regionGraph) { const g = m.rt.regionGraph; if (!g.stale) g.stale = new Set(); for (const k of l.keys) g.stale.add(k); }
  }
  if (p.ev && m.rt && Array.isArray(m.rt.events)) for (const e of p.ev) m.rt.events.push(e);
  let marks = 0;
  if (mark && p.marks) {
    if (p.marks === 'all') { mark(-1); marks = -1; }
    else { for (let i = 0; i < p.marks.length; i++) mark(p.marks[i]); marks = p.marks.length; }
  }
  return { ms: now() - t0, marks };
}
