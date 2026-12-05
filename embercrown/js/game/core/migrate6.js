// Migration v5 to v6 (owner A; EMBERCROWN-CITY.md 3.3 #6, 10.2; step C2.5). Index widths for 200 people over years,
// and the compact colonist encoding the saves use (C2.6). Every function here is pure: it never sees the layers, the
// runtime or a sim module (state.js imports this file, so it imports only schema.js).
//
//   v5to6(ent)            `migrations[4]` (state.js): the ENTITIES of a stateVersion 5 save -> stateVersion 6, in place:
//                           1. s.rel re-keyed from a x 1024 + b to a x PAIR_SPAN (2^16) + b; ids >= 1024 corrupted
//                              s.rel at v5, ids < 65,536 never collide at v6 (they stay array-index keys, so key order
//                              is still ascending (a, b));
//                           2. every work-target key re-keyed from kind x 1e6 + id to kind x KEY_SPAN (2^24) + id:
//                              job targets, job claims, toil keys (col, anim, foes) and colonist unreach entries (the
//                              places schema.js mapVoxelRefs lists). Tile keys (kind 0) do not change.
//                         Rows are read by the field names the blob was written with (`ent.fl`), else FIELDS order.
//   rekeyPair, rekeyJob   one key from one span to another
//   mapJobKeys(job, fn)   every key of a saved job (target, claims, toil keys)
//   relV5(rel), jobKeyV5  the v5 form of s.rel and of one key while it fits (the hash writes these: a v6 hold hashes
//                         as its v5 self, 12.1); a pair with an id >= 1024 (no v5 form) keeps the whole rel in v6 form
//   packCols / unpackCols the compact colonist encoding (3.3 #7): the colonist rows by column; lossless, JSON in and
//                         JSON out: unpackCols(packCols(rows)) serialises byte for byte as rows (tables for arrays of
//                         objects, flat grids, trimmed zero tails); packCol / unpackCol do one value the same way
// Local state is untouched (no layer, pristine CRC, RNG stream or other field changes), so a migrated hold continues
// exactly as it did (tools/tests/migrate6.test.mjs).

import { FIELDS, PAIR_SPAN, PAIR_SPAN_V5, KEY_SPAN, KEY_SPAN_V5 } from './schema.js';

const isKey = (k) => Number.isInteger(k) && k >= 0;

// ---- Keys ---------------------------------------------------------------------------------------------------------
/** The state v6 pair key of colonists a and b (lower id first), as people/social.js pairKey. */
export const pairKey6 = (a, b) => (a < b ? a * PAIR_SPAN + b : b * PAIR_SPAN + a);
/** A pair key -> [a, b] under a span. */
export function pairOf(k, span = PAIR_SPAN) { const a = Math.floor(k / span); return [a, k - a * span]; }
/** One pair key from span `from` to span `to`. */
export function rekeyPair(k, from = PAIR_SPAN_V5, to = PAIR_SPAN) { const [a, b] = pairOf(k, from); return a * to + b; }
/** One work-target key from span `from` to span `to` (-1, null and non-keys pass through). */
export function rekeyJob(k, from = KEY_SPAN_V5, to = KEY_SPAN) {
  if (!isKey(k)) return k;
  const kind = Math.floor(k / from);
  return kind * to + (k - kind * from);
}
/** The v5 form of a v6 work-target key while its id fits the v5 span (else the key itself). */
export const jobKeyV5 = (k) => (isKey(k) && k % KEY_SPAN < KEY_SPAN_V5 ? rekeyJob(k, KEY_SPAN, KEY_SPAN_V5) : k);

/** Apply fn to every work-target key of a saved job (as schema.js mapJob): target, claims [key, n], toil keys. */
export function mapJobKeys(j, fn) {
  if (!j || typeof j !== 'object') return j;
  if ('target' in j) j.target = fn(j.target);
  if (Array.isArray(j.claims)) for (const c of j.claims) if (Array.isArray(c)) c[0] = fn(c[0]);
  if (Array.isArray(j.toils)) for (const t of j.toils) if (t && typeof t === 'object' && 'key' in t) t.key = fn(t.key);
  return j;
}
/** Colonist unreach entries [key, untilTick]. */
export function mapUnreach(u, fn) { if (Array.isArray(u)) for (const e of u) if (Array.isArray(e)) e[0] = fn(e[0]); return u; }

/** A rel object re-keyed (a new object; integer keys come out ascending, so the order is (a, b) as before). */
export function rekeyRel(rel, from = PAIR_SPAN_V5, to = PAIR_SPAN) {
  const o = {};
  if (!rel || typeof rel !== 'object') return o;
  for (const key of Object.keys(rel)) {
    const k = +key;
    o[Number.isInteger(k) && k >= 0 ? rekeyPair(k, from, to) : key] = rel[key];
  }
  return o;
}
/** The v5 form of a v6 rel while every id fits it (< 1024), else the rel itself (a v5 form would collide). */
export function relV5(rel) {
  if (!rel) return rel;
  for (const key in rel) { const k = +key; if (!(k < PAIR_SPAN_V5 * PAIR_SPAN) || k % PAIR_SPAN >= PAIR_SPAN_V5) return rel; }
  return rekeyRel(rel, PAIR_SPAN, PAIR_SPAN_V5);
}

// ---- migrations[4] ------------------------------------------------------------------------------------------------
const JOB_KINDS = ['col', 'anim', 'foes'];
const COLL_OF = { col: 'col', anim: 'anim', foes: 'foes' };
/** migrations[4]: ENTITIES v5 -> v6 (10.2). */
export function v5to6(ent) {
  if (ent.rel && typeof ent.rel === 'object') ent.rel = rekeyRel(ent.rel);
  const fl = ent.fl || null;
  const fix = (k) => rekeyJob(k);
  for (const kind of JOB_KINDS) {
    const rows = ent[COLL_OF[kind]];
    if (!Array.isArray(rows)) continue;
    const names = fl && Array.isArray(fl[kind]) ? fl[kind] : FIELDS[kind].map((f) => f.name);
    const ji = names.indexOf('job'), ui = kind === 'col' ? names.indexOf('unreach') : -1;
    for (const r of rows) {
      if (!r) continue;
      if (Array.isArray(r)) {
        if (ji >= 0 && ji < r.length) mapJobKeys(r[ji], fix);
        if (ui >= 0 && ui < r.length) mapUnreach(r[ui], fix);
      } else if (typeof r === 'object') {   // a plain entity (tool-made ENTITIES)
        mapJobKeys(r.job, fix);
        if (kind === 'col') mapUnreach(r.unreach, fix);
      }
    }
  }
  if (ent.meta) ent.meta.migratedFrom = ent.meta.migratedFrom || 5;
  return ent;
}

// ---- The compact colonist encoding (3.3 #7; the saves wire it in, C2.6) --------------------------------------------
// Colonists share one shape, so the whole collection is stored by column (packCols): each field's values across all
// colonists form one array, and an array of objects becomes a table whose keys are written once and whose values are
// stored per key, recursively (every colonist's hp, gear slots and wounds collapse into a few columns).
// Markers are objects whose keys start with '~'; a data object with such a key is escaped as { '~o': {...} }.
//   { '~t': [[keys...] x sigs], '~s': [sig per row, -1 null] (absent: all 0), '~c': { key: column } }   an array (>= 2) of
//                                       objects and nulls (at least one object)
//   { '~g': width, '~d': flat }         an array (>= 2) of equal-length arrays (>= 2) of numbers, strings, bools or null
//   { '~a': [lengths], '~v': flat }     any other array (>= 2) of arrays: one flat array (so nested tables merge)
//   { '~u': [value, count, ...] }       an array (>= 4) of primitives with at most (n - 2) / 2 runs
//   { '~z': length, '~d': [...] }       a number array (>= 8) with >= 4 trailing zeros
//   { '~n': [length per row, -1 for null], '~d': [strings], '~c': [column per field] }    packCols: rows by column
const plainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tildeKeys = (o) => { for (const k in o) if (k.charCodeAt(0) === 126) return true; return false; };
const prim = (x) => x === null || typeof x !== 'object';
const numArr = (a) => { for (let i = 0; i < a.length; i++) if (typeof a[i] !== 'number') return false; return true; };

// packCols' string table: a string value used twice or more (3+ characters) is written as '~' + its index (base 36); a
// data string that starts with '~' gets one more '~'. Object keys are never replaced. Without a table nothing changes.
let DICT = null;
function countStrings(v, m) {
  if (typeof v === 'string') { if (v.length >= 3) m.set(v, (m.get(v) || 0) + 1); return; }
  if (v === null || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) countStrings(x, m); return; }
  for (const k of Object.keys(v)) countStrings(v[k], m);
}
const encStr = (v) => { if (!DICT) return v; const k = DICT.get(v); return k !== undefined ? '~' + k.toString(36) : v.charCodeAt(0) === 126 ? '~' + v : v; };
const decStr = (v) => (!DICT || v.charCodeAt(0) !== 126 ? v : v.charCodeAt(1) === 126 || v.length === 1 ? v.slice(1) : DICT[parseInt(v.slice(1), 36)]);

function enc(v) {
  if (typeof v === 'string') return encStr(v);
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const n = v.length;
    if (n >= 2 && v.some(plainObj) && v.every((x) => x === null || (plainObj(x) && !tildeKeys(x)))) {
      const sigs = [], at = new Map(), si = [], cols = {};
      let nul = false;
      for (const o of v) {
        if (o === null) { si.push(-1); nul = true; continue; }
        const keys = Object.keys(o), sk = keys.join('\u0001');
        let k = at.get(sk);
        if (k === undefined) { k = sigs.length; sigs.push(keys); at.set(sk, k); }
        si.push(k);
        for (const key of keys) (cols[key] || (cols[key] = [])).push(o[key]);
      }
      const c = {};
      for (const key of Object.keys(cols)) c[key] = enc(cols[key]);
      return sigs.length === 1 && !nul ? { '~t': sigs, '~c': c, '~n': n } : { '~t': sigs, '~s': si, '~c': c };
    }
    if (n >= 2 && Array.isArray(v[0]) && v[0].length >= 2 && v.every((x) => Array.isArray(x) && x.length === v[0].length && x.every(prim))) {
      const d = [];
      for (const x of v) for (const y of x) d.push(y);
      return { '~g': v[0].length, '~d': enc(d) };
    }
    if (n >= 2 && v.every(Array.isArray)) {
      const lens = [], d = [];
      for (const x of v) { lens.push(x.length); for (const y of x) d.push(y); }
      return { '~a': lens, '~v': enc(d) };
    }
    if (n >= 4 && v.every(prim)) {
      let runs = 1;
      for (let i = 1; i < n; i++) if (v[i] !== v[i - 1]) runs++;
      if (runs * 2 <= n - 2) {
        const u = [];
        for (let i = 0; i < n;) { let j = i + 1; while (j < n && v[j] === v[i]) j++; u.push(enc(v[i]), j - i); i = j; }
        return { '~u': u };
      }
    }
    if (n >= 8 && numArr(v)) {
      let e = n;
      while (e > 0 && v[e - 1] === 0) e--;
      if (n - e >= 4) return { '~z': n, '~d': v.slice(0, e) };
    }
    return v.map(enc);
  }
  const o = {};
  for (const k of Object.keys(v)) o[k] = enc(v[k]);
  return tildeKeys(v) ? { '~o': o } : o;
}

function dec(v) {
  if (typeof v === 'string') return decStr(v);
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  if ('~t' in v) {
    const sigs = v['~t'], si = v['~s'] || new Array(v['~n']).fill(0), cols = {}, at = {}, out = [];
    for (const key of Object.keys(v['~c'])) { cols[key] = dec(v['~c'][key]); at[key] = 0; }
    for (const k of si) {
      if (k < 0) { out.push(null); continue; }
      const o = {};
      for (const key of sigs[k]) o[key] = cols[key][at[key]++];
      out.push(o);
    }
    return out;
  }
  if ('~g' in v) {
    const w = v['~g'], d = dec(v['~d']), out = [];
    for (let i = 0; i < d.length; i += w) out.push(d.slice(i, i + w));
    return out;
  }
  if ('~a' in v) {
    const d = dec(v['~v']), out = [];
    let i = 0;
    for (const n of v['~a']) { out.push(d.slice(i, i + n)); i += n; }
    return out;
  }
  if ('~u' in v) {
    const u = v['~u'], out = [];
    for (let i = 0; i < u.length; i += 2) { const x = dec(u[i]); for (let k = 0; k < u[i + 1]; k++) out.push(x); }
    return out;
  }
  if ('~z' in v) { const out = v['~d'].slice(); while (out.length < v['~z']) out.push(0); return out; }
  const src = '~o' in v ? v['~o'] : v, o = {};
  for (const k of Object.keys(src)) o[k] = dec(src[k]);
  return o;
}

/** One colonist row (or any JSON value) -> its compact form (a new value; the input is not changed). */
export const packCol = (row) => enc(row);
/** The compact form -> the value, serialising byte for byte as the original. */
export const unpackCol = (p) => dec(p);
/** A collection of rows (null allowed, rows of any length) -> its compact form, by column. */
export function packCols(rows) {
  const counts = new Map();
  countStrings(rows, counts);
  const strs = [...counts].filter(([, n]) => n >= 2).map(([v]) => v);
  const lens = rows.map((r) => (Array.isArray(r) ? r.length : -1)), w = Math.max(0, ...lens), cols = [];
  DICT = new Map(strs.map((v, k) => [v, k]));
  try {
    for (let i = 0; i < w; i++) { const c = []; for (const r of rows) if (Array.isArray(r) && i < r.length) c.push(r[i]); cols.push(enc(c)); }
  } finally { DICT = null; }
  return { '~n': lens, '~d': strs, '~c': cols };
}
/** packCols back to the rows, serialising byte for byte as the original. */
export function unpackCols(p) {
  let cols;
  DICT = p['~d'] || null;
  try { cols = p['~c'].map(dec); } finally { DICT = null; }
  const lens = p['~n'], at = cols.map(() => 0);
  return lens.map((n) => {
    if (n < 0) return null;
    const r = new Array(n);
    for (let i = 0; i < n; i++) r[i] = cols[i][at[i]++];
    return r;
  });
}
