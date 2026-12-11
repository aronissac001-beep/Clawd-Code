// A small synchronous LZ coder for the pagehide quick-save (owner A; EMBERCROWN-CITY.md 3.3 #7, step C2.6).
// CompressionStream is async and Safari may suspend a hidden page before it resolves, so the quick-save cannot use
// deflate; RLE alone leaves a 200-person hold near 400 KB. This coder is plain JS, needs no stream and no await.
//
//   lzEncode(bytes) -> Uint8Array      lzDecode(bytes) -> Uint8Array (throws on a damaged stream)
//
// Stream: u32 rawLength (little-endian), then sequences until the end of the stream. A sequence is
//   token (u8: literal count in the high 4 bits, match length - 4 in the low 4 bits; 15 = more bytes follow, each
//   added until one is < 255), the literal count's extra bytes, the literals, then (unless the stream ends here)
//   u16 offset (1..65535, little-endian) and the match length's extra bytes. A match may overlap its own output
//   (offset 1 repeats a byte), so runs cost a few bytes, as with RLE.
// The encoder is greedy with one 4-byte hash probe per position (a 64 Ki-entry table); it never reads past the end.

const MIN = 4, HB = 16, WIN = 65535;

/** Compress bytes (Uint8Array) into an LZ stream. */
export function lzEncode(src) {
  const n = src.length;
  const out = new Uint8Array(4 + n + ((n / 255) | 0) + 16);
  out[0] = n & 255; out[1] = (n >>> 8) & 255; out[2] = (n >>> 16) & 255; out[3] = (n >>> 24) & 255;
  let o = 4, anchor = 0, i = 0;
  const end = n - MIN;   // the last position a 4-byte read can start at
  const tab = new Int32Array(1 << HB).fill(-1);
  const len = (v) => { while (v >= 255) { out[o++] = 255; v -= 255; } out[o++] = v; };
  while (i <= end) {
    const v = src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) | (src[i + 3] << 24);
    const h = Math.imul(v, 2654435761) >>> (32 - HB);
    const r = tab[h];
    tab[h] = i;
    if (r < 0 || i - r > WIN || src[r] !== src[i] || src[r + 1] !== src[i + 1] || src[r + 2] !== src[i + 2] || src[r + 3] !== src[i + 3]) { i++; continue; }
    let m = MIN;
    while (i + m < n && src[r + m] === src[i + m]) m++;
    const lit = i - anchor, ml = m - MIN;
    out[o++] = ((lit >= 15 ? 15 : lit) << 4) | (ml >= 15 ? 15 : ml);
    if (lit >= 15) len(lit - 15);
    for (let k = anchor; k < i; k++) out[o++] = src[k];
    const off = i - r;
    out[o++] = off & 255; out[o++] = off >>> 8;
    if (ml >= 15) len(ml - 15);
    // index two positions inside the match (cheap, finds the next repeat of a long run or a record)
    if (i + m - 2 <= end) { const p = i + m - 2; tab[Math.imul(src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24), 2654435761) >>> (32 - HB)] = p; }
    i += m; anchor = i;
  }
  const lit = n - anchor;
  out[o++] = (lit >= 15 ? 15 : lit) << 4;
  if (lit >= 15) len(lit - 15);
  for (let k = anchor; k < n; k++) out[o++] = src[k];
  return out.slice(0, o);
}

/** Decompress an LZ stream (lzEncode) back to its bytes. */
export function lzDecode(src) {
  const bad = () => { throw new Error('This save is damaged (its contents could not be unpacked).'); };
  if (!(src instanceof Uint8Array) || src.length < 5) bad();
  const n = (src[0] | (src[1] << 8) | (src[2] << 16) | (src[3] << 24)) >>> 0;
  const out = new Uint8Array(n);
  let i = 4, o = 0;
  const S = src.length;
  while (i < S) {
    const t = src[i++];
    let lit = t >>> 4;
    if (lit === 15) { let b; do { if (i >= S) bad(); b = src[i++]; lit += b; } while (b === 255); }
    if (i + lit > S || o + lit > n) bad();
    out.set(src.subarray(i, i + lit), o); i += lit; o += lit;
    if (i >= S) break;
    if (i + 2 > S) bad();
    const off = src[i] | (src[i + 1] << 8); i += 2;
    let m = (t & 15) + MIN;
    if ((t & 15) === 15) { let b; do { if (i >= S) bad(); b = src[i++]; m += b; } while (b === 255); }
    if (off === 0 || off > o || o + m > n) bad();
    let p = o - off;
    if (off >= m) { out.copyWithin(o, p, p + m); o += m; } else for (const e = o + m; o < e;) out[o++] = out[p++];
  }
  if (o !== n) bad();
  return out;
}

// ---- LZH (compression 4; PERF track, v0.8): the LZ parse above with each of its streams Huffman coded --------------
// The plain LZ stream stores literals and offsets as raw bytes, so the JSON digits of ENTITIES (opinions, skills,
// thoughts) cost a full byte each. LZH keeps the synchronous, allocation-light shape of lzEncode and adds an order-0
// canonical Huffman code per stream (as deflate does, in one pass of plain JS): the 200-person quick-save shrinks by
// about a third. Same parse rules as lzEncode (4-byte minimum match, 64 Ki window, overlapping matches allowed), plus a
// one-step lazy match and a 2-way bucket.
//
//   lzhEncode(bytes) -> Uint8Array      lzhDecode(bytes) -> Uint8Array (throws on a damaged stream)
//
// Stream: u32 rawLength, then 4 sections in order T (tokens and length extras, as LZ), L (literals), O1 (offset low
// bytes), O2 (offset high bytes). A section: u8 mode, u32 byteCount, then mode 0: the bytes; mode 1: 128 bytes of
// code lengths (two 4-bit lengths per byte, symbol 2k in the low nibble, 0 = unused, 1..15), u32 bitByteCount, then
// the MSB-first bit stream. The sequences replay as in lzDecode: token, literal extras, literals; the last sequence
// ends the T section (it has no match); any other reads its offset (O1, O2) and its match extras.
const HMAX = 15;
/** Code lengths (Uint8Array(256), <= HMAX) for byte frequencies; at least one symbol has a length when any is used. */
function huffLengths(freq) {
  const len = new Uint8Array(256);
  for (let pass = 0; ; pass++) {
    const syms = [];
    for (let k = 0; k < 256; k++) if (freq[k]) syms.push(k);
    if (!syms.length) return len;
    if (syms.length === 1) { len[syms[0]] = 1; return len; }
    syms.sort((a, b) => freq[a] - freq[b] || a - b);
    // two-queue Huffman: leaves (sorted) and internal nodes (made in ascending weight order)
    const n = syms.length, W = new Float64Array(2 * n), P = new Int32Array(2 * n).fill(-1);
    for (let i = 0; i < n; i++) W[i] = freq[syms[i]];
    let li = 0, ni = n, nn = n;
    const take = () => (li < n && (ni >= nn || W[li] <= W[ni]) ? li++ : ni++);
    while (nn < 2 * n - 1) { const a = take(), b = take(); W[nn] = W[a] + W[b]; P[a] = nn; P[b] = nn; nn++; }
    const depth = new Int32Array(2 * n);
    for (let i = nn - 2; i >= 0; i--) depth[i] = depth[P[i]] + 1;
    let max = 0;
    for (let i = 0; i < n; i++) { len[syms[i]] = depth[i]; if (depth[i] > max) max = depth[i]; }
    if (max <= HMAX) return len;
    const f2 = new Int32Array(256);   // flatten the weights and build again (always ends: all equal is 8 bits)
    for (let k = 0; k < 256; k++) f2[k] = freq[k] ? (freq[k] >>> (pass + 1)) | 1 : 0;
    freq = f2; len.fill(0);
  }
}
/** Canonical codes for code lengths (shortest first, then by symbol). */
function huffCodes(len) {
  const count = new Int32Array(HMAX + 1), next = new Int32Array(HMAX + 2), code = new Int32Array(256);
  for (let k = 0; k < 256; k++) count[len[k]]++;
  count[0] = 0;
  for (let b = 1, c = 0; b <= HMAX; b++) { c = (c + count[b - 1]) << 1; next[b] = c; }
  for (let k = 0; k < 256; k++) if (len[k]) code[k] = next[len[k]]++;
  return code;
}
class Out {
  constructor(n) { this.b = new Uint8Array(n); this.o = 0; }
  need(n) { if (this.o + n > this.b.length) { const x = new Uint8Array(Math.max(this.b.length * 2, this.o + n)); x.set(this.b.subarray(0, this.o)); this.b = x; } }
  u8(v) { this.need(1); this.b[this.o++] = v; }
  u32(v) { this.need(4); const b = this.b, o = this.o; b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; this.o += 4; }
}
function putSection(out, src, n) {
  const freq = new Int32Array(256);
  for (let i = 0; i < n; i++) freq[src[i]]++;
  const len = huffLengths(freq);
  let bits = 0;
  for (let k = 0; k < 256; k++) bits += len[k] * freq[k];
  const hb = (bits + 7) >>> 3;
  if (n < 64 || 128 + 4 + hb >= n) { out.u8(0); out.u32(n); out.need(n); out.b.set(src.subarray(0, n), out.o); out.o += n; return; }
  out.u8(1); out.u32(n); out.need(132 + hb);
  const b = out.b;
  for (let k = 0; k < 128; k++) b[out.o + k] = len[2 * k] | (len[2 * k + 1] << 4);
  out.o += 128;
  out.u32(hb);
  const code = huffCodes(len);
  let o = out.o, acc = 0, nb = 0;
  for (let i = 0; i < n; i++) {
    const v = src[i];
    acc = (acc << len[v]) | code[v]; nb += len[v];
    while (nb >= 8) { nb -= 8; b[o++] = (acc >>> nb) & 255; }
    acc &= (1 << nb) - 1;
  }
  if (nb) b[o++] = (acc << (8 - nb)) & 255;
  out.o = o;
}
const LZH_MAXM = 65535;
/** The longest match for position p among its 2-way bucket in tab (p is then inserted): length * 65536 + offset, 0 if none. */
function lzhFind(src, n, tab, p) {
  const h = (Math.imul(src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24), 2654435761) >>> (32 - HB)) << 1;
  const a = tab[h], b = tab[h | 1];
  tab[h | 1] = a; tab[h] = p;
  let best = 0, off = 0;
  const lim = Math.min(n, p + LZH_MAXM);
  if (a >= 0 && p - a <= WIN && src[a] === src[p] && src[a + 1] === src[p + 1] && src[a + 2] === src[p + 2] && src[a + 3] === src[p + 3]) {
    let m = p + MIN; while (m < lim && src[m - p + a] === src[m]) m++;
    best = m - p; off = p - a;
  }
  if (b >= 0 && p - b <= WIN && src[b + best] === src[p + best] && src[b] === src[p] && src[b + 1] === src[p + 1] && src[b + 2] === src[p + 2] && src[b + 3] === src[p + 3]) {
    let m = p + MIN; while (m < lim && src[m - p + b] === src[m]) m++;
    if (m - p > best) { best = m - p; off = p - b; }
  }
  return best ? best * 65536 + off : 0;
}
/** Compress bytes (Uint8Array) into an LZH stream. */
export function lzhEncode(src) {
  const n = src.length, end = n - MIN;
  const T = new Uint8Array(16 + ((n / 4) | 0) * 2 + ((n / 255) | 0)), L = new Uint8Array(n + 1), O1 = new Uint8Array((n >> 2) + 1), O2 = new Uint8Array((n >> 2) + 1);
  let t = 0, l = 0, no = 0, anchor = 0, i = 0;
  const tab = new Int32Array(2 << HB).fill(-1);   // 2-way buckets: [newest, older]
  while (i <= end) {
    let f = lzhFind(src, n, tab, i);
    if (!f) { i++; continue; }
    // one-step lazy: a longer match at the next byte wins (that byte becomes a literal)
    if (i + 1 <= end && f < 64 * 65536) { const f2 = lzhFind(src, n, tab, i + 1); if (f2 >= f + 2 * 65536) { i++; f = f2; } }
    const m = Math.floor(f / 65536), off = f & 65535;
    const lit = i - anchor, ml = m - MIN;
    T[t++] = ((lit >= 15 ? 15 : lit) << 4) | (ml >= 15 ? 15 : ml);
    if (lit >= 15) { let v = lit - 15; while (v >= 255) { T[t++] = 255; v -= 255; } T[t++] = v; }
    for (let k = anchor; k < i; k++) L[l++] = src[k];
    O1[no] = off & 255; O2[no++] = off >>> 8;
    if (ml >= 15) { let v = ml - 15; while (v >= 255) { T[t++] = 255; v -= 255; } T[t++] = v; }
    if (i + m - 2 <= end) { const p = i + m - 2, h = (Math.imul(src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24), 2654435761) >>> (32 - HB)) << 1; tab[h | 1] = tab[h]; tab[h] = p; }
    i += m; anchor = i;
  }
  const lit = n - anchor;
  T[t++] = (lit >= 15 ? 15 : lit) << 4;
  if (lit >= 15) { let v = lit - 15; while (v >= 255) { T[t++] = 255; v -= 255; } T[t++] = v; }
  for (let k = anchor; k < n; k++) L[l++] = src[k];
  const out = new Out(((n * 0.6) | 0) + 1024);
  out.u32(n);
  putSection(out, T, t); putSection(out, L, l); putSection(out, O1, no); putSection(out, O2, no);
  return out.b.slice(0, out.o);
}

function getSection(src, at, bad) {
  const S = src.length;
  if (at.i + 5 > S) bad();
  const mode = src[at.i], n = (src[at.i + 1] | (src[at.i + 2] << 8) | (src[at.i + 3] << 16) | (src[at.i + 4] << 24)) >>> 0;
  at.i += 5;
  if (mode === 0) { if (at.i + n > S) bad(); const r = src.subarray(at.i, at.i + n); at.i += n; return r; }
  if (mode !== 1 || at.i + 132 > S) bad();
  const len = new Uint8Array(256);
  let max = 0;
  for (let k = 0; k < 128; k++) { const v = src[at.i + k]; len[2 * k] = v & 15; len[2 * k + 1] = v >>> 4; }
  for (let k = 0; k < 256; k++) if (len[k] > max) max = len[k];
  at.i += 128;
  const hb = (src[at.i] | (src[at.i + 1] << 8) | (src[at.i + 2] << 16) | (src[at.i + 3] << 24)) >>> 0;
  at.i += 4;
  if (!max || at.i + hb > S) bad();
  // a full lookup table of 2^max entries: (symbol << 4) | length; an over-full or empty code is damage
  const code = huffCodes(len), tbl = new Uint16Array(1 << max);
  let filled = 0;
  for (let k = 0; k < 256; k++) {
    const b = len[k]; if (!b) continue;
    const span = 1 << (max - b), base = code[k] << (max - b);
    if (base + span > tbl.length) bad();
    tbl.fill((k << 4) | b, base, base + span); filled += span;
  }
  if (filled > tbl.length) bad();
  const out = new Uint8Array(n), mask = (1 << max) - 1, e = at.i + hb;
  let p = at.i, acc = 0, nb = 0;
  for (let o = 0; o < n; o++) {
    while (nb < max) { acc = ((acc << 8) | (p < e ? src[p] : 0)) & 0xffffff; p++; nb += 8; }
    const x = tbl[(acc >>> (nb - max)) & mask];
    if (!x) bad();
    out[o] = x >>> 4; nb -= x & 15;
  }
  if (p - (nb >> 3) > e) bad();
  at.i = e;
  return out;
}
/** Decompress an LZH stream (lzhEncode) back to its bytes. */
export function lzhDecode(src) {
  const bad = () => { throw new Error('This save is damaged (its contents could not be unpacked).'); };
  if (!(src instanceof Uint8Array) || src.length < 4 + 20) bad();
  const n = (src[0] | (src[1] << 8) | (src[2] << 16) | (src[3] << 24)) >>> 0;
  const at = { i: 4 };
  const T = getSection(src, at, bad), L = getSection(src, at, bad), O1 = getSection(src, at, bad), O2 = getSection(src, at, bad);
  if (at.i !== src.length || O1.length !== O2.length) bad();
  const out = new Uint8Array(n);
  let t = 0, l = 0, q = 0, o = 0;
  const TN = T.length;
  while (t < TN) {
    const tok = T[t++];
    let lit = tok >>> 4;
    if (lit === 15) { let b; do { if (t >= TN) bad(); b = T[t++]; lit += b; } while (b === 255); }
    if (l + lit > L.length || o + lit > n) bad();
    out.set(L.subarray(l, l + lit), o); l += lit; o += lit;
    if (t >= TN) break;
    if (q >= O1.length) bad();
    const off = O1[q] | (O2[q] << 8); q++;
    let m = (tok & 15) + MIN;
    if ((tok & 15) === 15) { let b; do { if (t >= TN) bad(); b = T[t++]; m += b; } while (b === 255); }
    if (off === 0 || off > o || o + m > n) bad();
    let p = o - off;
    if (off >= m) { out.copyWithin(o, p, p + m); o += m; } else for (const e = o + m; o < e;) out[o++] = out[p++];
  }
  if (o !== n || l !== L.length || q !== O1.length) bad();
  return out;
}
