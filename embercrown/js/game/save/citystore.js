// The city store and the city bundle (owner A; EMBERCROWN-CITY.md 4.2, 10.1, 10.2, H13, H30; step C7.1).
// A city is one hold (H13): one slot in the colony list, one shared clock, and one record in the IndexedDB store
// `city` (version 4, key: city id; ec2.y.<cityId> base64 in the localStorage fallback). A single hold has no record:
// it is created when the second district is founded (M, js/game/city/record.js owns the record's fields; this module
// stores whatever plain-JSON record M hands it, checks only its frame and keys, and never changes a field).
//
// Record bytes ('ECC\0'): MAGIC | u16 format (1) | u8 compression (codec COMP) | u8 0 | u32 cityId | u32 tick
//                         | u32 crc32(payload) | payload = compress(UTF-8 JSON of the record)          (20-byte header)
//   encodeCity(rec) -> bytes (async: deflate where the browser has it, else the sync LZ coder)
//   encodeCitySync(rec) -> bytes (LZ: the pagehide path never awaits)
//   decodeCity(bytes) -> rec      readCityHeader(bytes) -> { format, comp, cityId, tick, crc }      isCityBytes(bytes)
//   checkCity(rec) -> rec         throws CITY_TEXT.damaged when the record lacks v, cityId or 1-6 districts with slots
//
// The store:
//   writeCity(recOrBytes)         -> { cityId, size, bytes }   written, read back and CRC-checked
//   cityPut(bytes)                -> ['city', cityId, value]    one row for idb.idbPutMany: slots.writeSlot puts it in
//                                     the SAME transaction as the live district's slot (4.2 crash safety)
//   readCityBytes(cityId) / readCity(cityId) -> bytes | rec | null
//   deleteCity(cityId)
//   resolveCity(cityId, colonyIds) -> rec | null   the store, then a district's dawn blob (its embedded record)
//
// The bundle ('ECY\0', EC3 flags bit 2; codec.js frames it after the realm block):
//   MAGIC | u16 version (1) | u16 liveDistrict | u16 count | u32 recordLength | record bytes
//         | count x ( u16 districtId | u32 length | EC3 blob of that district, its pristine embedded, no realm )
//   The outer EC3 blob is the district the export was made from (pristine and realm embedded, 10.2: the realm record
//   rides once); a dawn backup of a district carries a bundle with count 0 (the record alone).
//   encodeBundle({ record, live, districts: [[districtId, bytes]] }) -> bytes      decodeBundle(bytes) -> the same
//   freeCityId(taken, seed) -> u32 not in `taken`, deterministic from seed (an import of a city already on the device)
// Real-time stamps (savedAt) are fine here: saving never changes sim state (11.4).
import { idbGet, idbPutMany, idbDelete } from './idb.js';
import { crc32, toBase64, fromBase64, compress, decompress, compressSync, hasDeflate, COMP, CITY_BUNDLE_MAGIC, blobKind, decodeAny, unframePayload3, FLAG_CITY } from './codec.js';
import { storeBackend as B } from './slots.js';
import { CITY_TEXT } from './backups.js';

export { CITY_TEXT };
export const CITY_MAGIC = Object.freeze([0x45, 0x43, 0x43, 0x00]);
export const CITY_FORMAT = 1;
export const CITY_HEADER_BYTES = 20;
export const BUNDLE_VERSION = 1;
export const MAX_DISTRICTS = 6;
export const cityLocalKey = (cityId) => `ec2.y.${cityId >>> 0}`;

const te = new TextEncoder(), td = new TextDecoder();
const isU32 = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

// ---- The record frame -------------------------------------------------------------------------------------------
/** The record's own checks (frame only: M's record.js owns the fields). Returns rec; throws CITY_TEXT.damaged. */
export function checkCity(rec) {
  const ok = rec && typeof rec === 'object' && Number.isInteger(rec.v) && rec.v >= 1 && isU32(rec.cityId)
    && Array.isArray(rec.districts) && rec.districts.length >= 1 && rec.districts.length <= MAX_DISTRICTS
    && rec.districts.every((d) => d && Number.isInteger(d.id) && d.id >= 0 && d.id <= 0xffff && typeof d.slot === 'string' && d.slot.length > 0)
    && new Set(rec.districts.map((d) => d.id)).size === rec.districts.length;
  if (!ok) throw new Error(CITY_TEXT.damaged);
  return rec;
}
export const isCityBytes = (b) => b instanceof Uint8Array && b.length >= CITY_HEADER_BYTES && CITY_MAGIC.every((v, k) => b[k] === v);

function frame(rec, comp, body) {
  const out = new Uint8Array(CITY_HEADER_BYTES + body.length), dv = new DataView(out.buffer);
  out.set(CITY_MAGIC, 0); dv.setUint16(4, CITY_FORMAT, true); out[6] = comp; out[7] = 0;
  dv.setUint32(8, rec.cityId >>> 0, true); dv.setUint32(12, (rec.tick >>> 0) || 0, true); dv.setUint32(16, crc32(body), true);
  out.set(body, CITY_HEADER_BYTES);
  return out;
}
export async function encodeCity(rec) {
  checkCity(rec);
  const comp = hasDeflate() ? COMP.DEFLATE : COMP.LZ;
  return frame(rec, comp, await compress(te.encode(JSON.stringify(rec)), comp));
}
export function encodeCitySync(rec) {
  checkCity(rec);
  return frame(rec, COMP.LZ, compressSync(te.encode(JSON.stringify(rec)), COMP.LZ));
}
export function readCityHeader(bytes) {
  if (!isCityBytes(bytes)) throw new Error(CITY_TEXT.damaged);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const h = { format: dv.getUint16(4, true), comp: bytes[6], cityId: dv.getUint32(8, true), tick: dv.getUint32(12, true), crc: dv.getUint32(16, true) };
  if (h.format > CITY_FORMAT) throw new Error(CITY_TEXT.newer);
  if (crc32(bytes.subarray(CITY_HEADER_BYTES)) !== h.crc) throw new Error(CITY_TEXT.damaged);
  return h;
}
export async function decodeCity(bytes) {
  const h = readCityHeader(bytes);
  let rec;
  try { rec = JSON.parse(td.decode(await decompress(bytes.subarray(CITY_HEADER_BYTES), h.comp))); } catch (_) { throw new Error(CITY_TEXT.damaged); }
  checkCity(rec);
  if ((rec.cityId >>> 0) !== h.cityId) throw new Error(CITY_TEXT.damaged);
  return rec;
}

// ---- The store ---------------------------------------------------------------------------------------------------
/** The `city` store row for idbPutMany (slots.writeSlot commits it with the live district's slot). */
export function cityPut(bytes) {
  const h = readCityHeader(bytes);
  return ['city', h.cityId, { bytes, cityId: h.cityId, tick: h.tick, crc: h.crc, savedAt: B.now() }];
}
export async function readCityBytes(cityId) {
  if (await B.useIdb()) {
    try { const v = await idbGet('city', cityId >>> 0); return v && v.bytes ? (v.bytes instanceof Uint8Array ? v.bytes : new Uint8Array(v.bytes)) : null; } catch (_) { return null; }
  }
  const l = B.ls(); const t = l && l.getItem(cityLocalKey(cityId));
  if (!t) return null;
  try { return fromBase64(t); } catch (_) { return null; }
}
export async function readCity(cityId) {
  const b = await readCityBytes(cityId);
  if (!b) return null;
  try { return await decodeCity(b); } catch (_) { return null; }
}
/** The localStorage fallback's write of a record (slots.putSlot calls it beside the slot text). */
export function putCityLocal(bytes) {
  const l = B.ls(); if (!l) throw new Error('This browser has no storage for saves.');
  const h = readCityHeader(bytes);
  try { l.setItem(cityLocalKey(h.cityId), toBase64(bytes)); } catch (e) { if (B.isQuota(e)) B.alert('quota'); throw e; }
}
/** Store a record (object or bytes) on its own; read it back and check it. */
export async function writeCity(input) {
  const bytes = input instanceof Uint8Array ? input : await encodeCity(input);
  const h = readCityHeader(bytes);
  if (await B.useIdb()) {
    try { await idbPutMany([cityPut(bytes)]); } catch (e) { if (B.isQuota(e)) B.alert('quota'); throw e; }
  } else putCityLocal(bytes);
  const back = await readCityBytes(h.cityId);
  let ok = !!back && back.length === bytes.length;
  if (ok) { try { ok = (await decodeCity(back)).cityId === h.cityId; } catch (_) { ok = false; } }
  if (!ok) throw new Error(CITY_TEXT.unverified);
  return { cityId: h.cityId, size: bytes.length, bytes };
}
export async function deleteCity(cityId) {
  if (await B.useIdb()) { try { await idbDelete('city', cityId >>> 0); } catch (_) { /* already gone */ } }
  const l = B.ls(); if (l) l.removeItem(cityLocalKey(cityId));
}

// ---- The bundle --------------------------------------------------------------------------------------------------
export function encodeBundle({ record, live = 0, districts = [] }) {
  if (!isCityBytes(record)) throw new Error(CITY_TEXT.damaged);
  if (districts.length > MAX_DISTRICTS) throw new Error(CITY_TEXT.damaged);
  let len = 10 + 4 + record.length;
  for (const [, b] of districts) len += 6 + b.length;
  const out = new Uint8Array(len), dv = new DataView(out.buffer);
  out.set(CITY_BUNDLE_MAGIC, 0); dv.setUint16(4, BUNDLE_VERSION, true); dv.setUint16(6, live & 0xffff, true); dv.setUint16(8, districts.length, true);
  dv.setUint32(10, record.length, true); out.set(record, 14);
  let o = 14 + record.length;
  for (const [id, b] of districts) { dv.setUint16(o, id & 0xffff, true); dv.setUint32(o + 2, b.length, true); out.set(b, o + 6); o += 6 + b.length; }
  return out;
}
export function decodeBundle(bytes) {
  const bad = () => { throw new Error(CITY_TEXT.damaged); };
  if (!(bytes instanceof Uint8Array) || bytes.length < 14 || !CITY_BUNDLE_MAGIC.every((v, k) => bytes[k] === v)) bad();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint16(4, true) > BUNDLE_VERSION) throw new Error(CITY_TEXT.newer);
  const live = dv.getUint16(6, true), n = dv.getUint16(8, true), rl = dv.getUint32(10, true);
  if (n > MAX_DISTRICTS || 14 + rl > bytes.length) bad();
  const record = bytes.slice(14, 14 + rl);
  const districts = [];
  let o = 14 + rl;
  for (let k = 0; k < n; k++) {
    if (o + 6 > bytes.length) bad();
    const id = dv.getUint16(o, true), l = dv.getUint32(o + 2, true); o += 6;
    if (o + l > bytes.length) bad();
    districts.push([id, bytes.slice(o, o + l)]); o += l;
  }
  if (o !== bytes.length) bad();
  return { record, live, districts };
}
/** The bundle of an EC3 blob (flags bit 2), or null. */
export async function bundleOf(bytes) {
  if (blobKind(bytes) !== 'EC3') return null;
  const { header, payload } = await decodeAny(bytes);
  if (!(header.flags & FLAG_CITY)) return null;
  const sec = unframePayload3(payload, (header.flags & 1) !== 0, (header.flags & 2) !== 0, true);
  return sec.city ? decodeBundle(sec.city) : null;
}
/** A u32 city id not in `taken` (a Set or array of ids), deterministic from `seed`. */
export function freeCityId(taken, seed = 0) {
  const has = (v) => (taken instanceof Set ? taken.has(v) : taken.includes(v));
  let v = (seed >>> 0) || 1;
  while (has(v) || v === 0) v = (Math.imul(v ^ (v >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
  return v;
}

/** The record from the store, else from a district's dawn blob (its embedded bundle); null when none is whole. */
export async function resolveCity(cityId, colonyIds = [], readDawn = null) {
  const r = await readCity(cityId);
  if (r) return r;
  let best = null;
  for (const id of colonyIds) {
    if (!readDawn) break;
    try {
      const d = await readDawn(id); if (!d) continue;
      const bun = await bundleOf(d.bytes); if (!bun) continue;
      const rec = await decodeCity(bun.record);
      if ((rec.cityId >>> 0) === (cityId >>> 0) && (!best || (rec.tick >>> 0) > (best.tick >>> 0))) best = rec;
    } catch (_) { /* try the next district */ }
  }
  if (best) { try { await writeCity(best); } catch (_) { /* the record still serves this load */ } }
  return best;
}
