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
