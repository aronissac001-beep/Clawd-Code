// Contract C14 (owner A; reviewer I; provisional until the 1a fun review): the storage API
// (doc 11.2, 11.4, 11.5).
//
//   listColonies()                 -> [card]            sync, from ec2.index, so the title draws at once
//   refreshColonies()              -> [card]            async: merges the IndexedDB `meta` cards into
//                                                       ec2.index (localStorage cleared) and marks a card
//                                                       { missing: true } when its blob is gone (eviction)
//   readSlot(colonyId, which?)     -> { bytes, tick, day, savedAt, crc, which } | null  (newest when which is omitted)
//   readSlots(colonyId)            -> [slot] newest first (Continue falls back to the older one)
//   writeSlot(colonyId, bytes, card) -> { which }       the older of a/b; meta and ec2.index after commit;
//                                                       the header is read back and its CRC checked
//   quickSave(s)                   -> boolean           sync; ec2.quick; false on a quota error (alert 'quota')
//   promoteQuick()                 -> colonyId | null   on launch: a newer quick-save becomes the older slot
//   exportBlob(colonyId)           -> { bytes, text, filename }
//   peekBlob(bytesOrText)          -> { id, name, tick, day, pop, stateVersion }  async; validates and reads the card
//   importBlob(bytesOrText, card?) -> colonyId          validates magic, version and CRC; the blob's own id
//                                                       unless taken (then a new id); the caller loads it with
//                                                       that id (s.id is set from the slot, not the blob)
//   writeDawn(colonyId, bytes)     -> { which: 'dawn', tick } | null   the daily dawn backup (1b; IndexedDB
//                                                       only: null in the localStorage fallback)
//   readDawn(colonyId)             -> slot | null       the dawn backup ("Load backup" on the colony card)
//   updateCard(colonyId, patch)    -> card | null       lastBackupAt, backupPromptAt, a2hsShown, ...
//   readSettings() / writeSettings(patch)               ec2.settings (not part of any colony; save/settings.js
//                                                       normalises: every key present, bad values reset)
// Stage 2 (14.8 row A):
//   colonyRoom()                   -> null | reason     can one more colony be added? (MAX_COLONIES 8)
//   writeSlot refuses a NEW colony id when 8 colonies are saved (the error says to delete one first)
// Stage 2.9 (EMBERCROWN-FORTRESS.md 1.3, 5.5): there is no Ironhold. Every colony rotates a and b and keeps
// a dawn backup; a Stage 2 Ironhold colony that had only slot a gets b and dawn on its next save, and its
// card loses `iron` (its difficulty reads as 'hard'). The card gains `fallen` and `fallenAt` (the Ruin).
//   readCopies(colonyId)           -> [{ which, tick, day, year, dayOfSeason, date, savedAt, bytes }]   every stored
//                                                       copy (a, b, dawn), newest first: Settings > Storage >
//                                                       Recover from a device problem
//   restoreCopy(colonyId, bytes, card) -> { which, tick, size }   a recovered copy becomes the colony: written
//                                                       into BOTH a and b (so Continue cannot pick a later copy),
//                                                       read back and checked; the dawn slot is left as it is
//   classicSaves()                 -> { keys: [{ key, chars }], chars }   the /classic/ game's localStorage keys
//   exportClassic()                -> { text, filename, keys, token }     a JSON file of them (export first)
//   clearClassic(token)            -> { removed }      removes them, only with the token of an export of the
//                                                       same contents (export, then clear: 11.2)
//   storageBytes()                 -> { index, settings, quick, classic, classicKeys, colonyText }  localStorage use
//   persistState()                 -> 'protected' | 'may be cleared' | 'unknown'
//   deleteColony(colonyId)
//   storageMode()                  -> 'idb' | 'local' | 'none'  (async; 'local' raises the alert 'limited')
//   onStorageAlert(fn)             fn('limited' | 'quota' | 'missing'); STORAGE_ALERTS has the player text
// Stage Z1 step E8 (EMBERCROWN-FORTRESS.md 5.1, 5.5): EC3 blobs (worlds with depth) and the pristine store.
//   writePristine(colonyId, p)      -> { id, size }   the store `pristine` (IndexedDB v2; ec2.p.<id> in the
//                                                       localStorage fallback): written, read back, CRC-checked
//   readPristineBytes(colonyId)     -> bytes | null
//   ensurePristineStored(s)         -> boolean        before a deep colony's first EC3 save (once per page)
//   pristineResolver(colonyId)      -> async ({ header, embedded, seed }) -> pristine   for colonysave.loadBlob:
//                                       the store, then the blob's own embedded copy, then the dawn blob's,
//                                       then (native worlds) regeneration with all 13 CRCs matching; a record
//                                       that is missing or damaged is rewritten from the copy that worked;
//                                       when none works: MISSING_TEXT, and nothing is overwritten
//   exportBlob embeds the pristine record into an EC3 slot that lacks it; importBlob stores an EC3 file's
//   embedded record (and refuses an EC3 file without one when no matching record is stored); deleteColony
//   deletes the record; quickSave embeds it while the store has not confirmed it.
// Stage W2 step W2.2 (EMBERCROWN-WORLD.md 9.2): the realm record (store `realm`, save/realmstore.js) rides in
// every dawn backup and export after the pristine block (EC3 flags bit 1). A card of a hold in a world carries
// `wid`, `rx`, `ry` (cardOf, from s.realm). writeDawn and exportBlob embed the stored record when the blob lacks
// it; importBlob stores a file's embedded record when the store has no copy that fits, and notes the hold in the
// world index (`meta` world:<wid>, never listed as a colony); deleteColony takes the hold out of its world row.
// A missing record never refuses a hold: the blob is written or exported without it.
//   embedRealm(bytes, rec)         -> bytes            an EC3 blob with the record embedded (flags bit 1)
// Stage C7 step C7.1 (EMBERCROWN-CITY.md 4.2, 10.2, H13): a city is one hold. Each district keeps its own slot id
// (a, b, dawn, pristine, like any hold) and a card with `city` (u32 city id) and `district` (u16); the record lives
// in the store `city` (save/citystore.js). MAX_COLONIES counts cities: a single hold and a city of six districts
// each take one place.
//   listColonies()                 -> one card per city (its newest district, the one Continue opens) and per hold
//   listCards()                    -> every card, districts included (the world index, the district switcher)
//   listDistricts(cityId)          -> the city's district cards, newest first
//   writeSlot(colonyId, bytes, card, { city }) the city record (object or citystore bytes) is committed in the SAME
//                                     IndexedDB transaction as the slot (4.2 crash safety; beside it in the fallback)
//   writeDawn(colonyId, bytes, { city })  a district's dawn blob carries the record (a bundle of 0 districts)
//   exportBlob(colonyId)           a district of a city exports the whole city: EC3 flags bit 2, the record and every
//                                     other district's newest blob (pristine embedded); the realm record rides once
//   peekBlob / importBlob          a city file needs one free place and restores every district (new slot ids and,
//                                     when the device already has that city, a new city id: the loader takes
//                                     s.cityId and s.districtId from the card, as it takes s.id from the slot)
//   deleteColony(colonyId)         a district of a city deletes the whole city and its record; { district: true }
//                                     deletes that district's slots only (the record is M's to change)
// Real-time stamps (savedAt, lastPlayed) are fine here: saving never changes sim state (11.4).

import { openDb, idbAvailable, idbGet, idbKeys, idbPutMany, idbDelete } from './idb.js';
import { readAnyHeader as readHeader, headerBytesOf, blobToText, textToBlob, encodeBlobSync, crc32, COMP, toBase64, fromBase64, blobKind, decodeAny, unframePayload3, framePayload3, encodeBlob, FLAG_PRISTINE, FLAG_REALM, FLAG_CITY, LAYERS3, QUICK_COMP } from './codec.js';
import { encodeCity, decodeCity, readCityHeader, isCityBytes, cityPut, putCityLocal, readCityBytes, writeCity, deleteCity, encodeBundle, decodeBundle, freeCityId, CITY_TEXT } from './citystore.js';
import { readRealmBytes, writeRealm, realmStored, embeddedRealmOf, noteHold, dropHold, forgetRealms, isWorldKey } from './realmstore.js';
import { readRecordHeader, decodeRecord, recordFits } from '../realm/record.js';
import { snapshot, peekEntities, isDeep } from './colonysave.js';
import { encodePristine, decodePristine, pristineMatches, pristineOf, regeneratePristine, readPristineHeader, MISSING_TEXT } from './pristine.js';
import { STATE_VERSION, normDifficulty } from '../core/schema.js';
import { dayOf, yearOf, dayOfSeason, dateText, hourOf } from '../core/time.js';
import { eraOf } from '../colony/era.js';
import { normalizeSettings, checkSettingsPatch } from './settings.js';

export const MAX_COLONIES = 8;
export const KEY_INDEX = 'ec2.index';
export const KEY_SETTINGS = 'ec2.settings';
export const KEY_QUICK = 'ec2.quick';
export const fallbackKey = (id, which) => `ec2.c.${id}.${which}`;
export const pristineKey = (id) => `ec2.p.${id}`;
export const STORAGE_ALERTS = Object.freeze({
  limited: 'Storage limited: export to keep your hold',
  quota: 'Storage nearly full: back up or delete a colony',
  missing: 'A saved colony is missing from this browser. Import a backup to bring it back.',
});

// ---- Backends (injectable for tests) ------------------------------------------------------------
let local = null;
let now = () => Date.now();
let idbState = null;   // null untested, true usable, false unusable (open failed: some private modes)
export function setBackends({ localStorage: ls, clock, resetIdb } = {}) {
  if (ls !== undefined) local = ls;
  if (clock) now = clock;
  if (resetIdb || ls !== undefined) { idbState = null; storedPristine.clear(); forgetRealms(); }
}
const ls = () => { if (local) return local; try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; } };
/** The storage backends for save/realmstore.js (one choice of IndexedDB or localStorage for both modules). */
export const storeBackend = Object.freeze({ useIdb: () => useIdb(), ls: () => ls(), now: () => now(), isQuota: (e) => isQuota(e), alert: (k) => alert(k) });

/** Can IndexedDB be used? Opens the database once; a failed open switches to the localStorage fallback. */
async function useIdb() {
  if (idbState !== null) return idbState;
  if (!idbAvailable()) { idbState = false; return false; }
  try { await openDb(); idbState = true; } catch (_) { idbState = false; }
  return idbState;
}
let limitedSaid = false;
/** 'idb' | 'local' | 'none'. The first time the fallback is in use it raises the alert 'limited'. */
export async function storageMode() {
  if (await useIdb()) return 'idb';
  if (!ls()) return 'none';
  if (!limitedSaid) { limitedSaid = true; alert('limited'); }
  return 'local';
}

/** Alerts raised by storage (the UI subscribes). */
const alertFns = [];
export function onStorageAlert(fn) { alertFns.push(fn); return () => { const k = alertFns.indexOf(fn); if (k >= 0) alertFns.splice(k, 1); }; }
const alert = (kind) => { for (const fn of alertFns.slice()) { try { fn(kind, STORAGE_ALERTS[kind]); } catch (_) { /* a UI error never breaks a save */ } } };
const isQuota = (e) => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');

// ---- Index (ec2.index, a mirror of the meta cards) --------------------------------------------
function readIndex() {
  const l = ls(); if (!l) return [];
  try { const v = JSON.parse(l.getItem(KEY_INDEX) || '[]'); return Array.isArray(v) ? v.filter((c) => c && typeof c.id === 'string') : []; } catch (_) { return []; }
}
function writeIndex(cards) {
  const l = ls(); if (!l) return;
  try { l.setItem(KEY_INDEX, JSON.stringify(cards)); } catch (e) { if (isQuota(e)) alert('quota'); }
}
/** The place a card takes in the list: its city (every district of a city shares one, H13), else its own id. */
export const placeOf = (c) => (c && Number.isInteger(c.city) ? `city:${c.city >>> 0}` : `id:${c && c.id}`);
/** Keep cards in order while at most MAX_COLONIES places are used (a city's districts never push a hold out). */
function capCards(cards) {
  const seen = new Set();
  return cards.filter((c) => { const k = placeOf(c); if (seen.has(k)) return true; if (seen.size >= MAX_COLONIES) return false; seen.add(k); return true; });
}
function upsertCard(card) {
  const cards = readIndex().filter((c) => c.id !== card.id);
  cards.unshift(card);
  writeIndex(capCards(cards));
}
const cardById = (id) => readIndex().find((c) => c.id === id) || null;

/** One card per place: a hold's own, or a city's newest district (the index keeps the newest first). */
export function listColonies() {
  const seen = new Set();
  return readIndex().filter((c) => { const k = placeOf(c); if (seen.has(k)) return false; seen.add(k); return true; });
}
export function listCards() { return readIndex(); }
export function listDistricts(cityId) { return readIndex().filter((c) => Number.isInteger(c.city) && (c.city >>> 0) === (cityId >>> 0)); }
const placesUsed = () => new Set(readIndex().map(placeOf)).size;
/** null when one more colony fits, else the player-readable reason (8 colonies, 11.2; a city counts once). */
export function colonyRoom() {
  return placesUsed() >= MAX_COLONIES ? `You already have ${MAX_COLONIES} colonies. Delete one first.` : null;
}
/** Has the colony fallen (its card says so)? A fallen colony is a read-only Ruin (1.3). */
export function isFallenCard(colonyId) { const c = cardById(colonyId); return !!(c && c.fallen); }

/**
 * Reconcile the index with IndexedDB: cards whose meta exists only in IndexedDB come back (the
 * localStorage was cleared), and a card whose blob is gone in both stores gets `missing: true`.
 */
export async function refreshColonies() {
  const cards = readIndex();
  const idb = await useIdb();
  if (idb) {
    try {
      const ids = (await idbKeys('meta')).filter((k) => typeof k === 'string' && !isWorldKey(k)).sort();
      for (const id of ids) if (!cards.some((c) => c.id === id)) { const m = await idbGet('meta', id); if (m) cards.push({ ...m, id }); }
    } catch (_) { /* keep the index as it is */ }
  }
  let anyMissing = false;
  for (const c of cards) {
    // a colony whose a/b slots are gone but whose dawn backup survives can still be loaded (Load backup)
    const has = (await readSlots(c.id)).length > 0 || !!(await readDawn(c.id));
    if (!has) anyMissing = true;
    if (has) delete c.missing; else c.missing = true;
  }
  cards.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  writeIndex(capCards(cards));
  if (anyMissing) alert('missing');
  return readIndex();
}

/** A colony card (11.2 `meta`) from a live state. */
/** The weather kind a card shows (the title scene, art/title.js titleSceneOfCard): 'clear' when none is active. */
const skyOf = (s) => { const w = s.colony && s.colony.world && s.colony.world.weather; return w && typeof w.kind === 'string' && w.kind !== 'clear' && s.tick < w.until ? w.kind : 'clear'; };
export function cardOf(s, extra = {}) {
  return {
    id: s.id, name: s.name, banner: s.colony.banner || null, day: dayOf(s.tick), year: yearOf(s.tick), dayOfSeason: dayOfSeason(s.tick),
    tier: s.colony.tier, pop: s.col.length, storyteller: s.colony.storyteller, difficulty: normDifficulty(s.colony.difficulty, s.colony.iron),
    fallen: s.colony.fallen === true, fallenAt: s.colony.fallen === true && Number.isInteger(s.colony.fallenAt) ? s.colony.fallenAt : null,
    d: s.d || 1, deepest: deepestOf(s),
    hour: hourOf(s.tick), sky: skyOf(s), era: eraOf(s),
    ...(s.realm && Number.isInteger(s.realm.wid) ? { wid: s.realm.wid >>> 0, rx: s.realm.rx | 0, ry: s.realm.ry | 0 } : {}),
    ...(Number.isInteger(s.cityId) ? { city: s.cityId >>> 0, district: (s.districtId | 0) & 0xffff } : {}),
    lastPlayed: now(), ...extra,
  };
}
/**
 * The card's "Deepest" (EMBERCROWN-FORTRESS.md 4.6, 5.5): the lowest level with a voxel whose terrain differs
 * from the pristine world (dug, channelled, built), relative to the surface (0 at the surface, -9 nine levels
 * down). 0 for a world with one plane or no pristine record. A scan from the bottom: under 0.3 ms at D = 20.
 */
export function deepestOf(s) {
  const p = (s.d || 1) > 1 ? pristineOf(s) : null;
  const a = s.L && s.L.terrain, b = p && p.layers && p.layers.terrain;
  if (!a || !b || a.length !== b.length) return 0;
  const plane = s.w * s.h, zs = s.zS | 0;
  for (let z = 0; z < zs; z++) {
    for (let i = z * plane, e = i + plane; i < e; i++) if (a[i] !== b[i]) return z - zs;
  }
  return 0;
}

// ---- Slots ------------------------------------------------------------------------------------
async function pick(colonyId, w) {
  if (await useIdb()) {
    const v = await idbGet('slots', `${colonyId}:${w}`);
    return v && v.bytes ? { ...v, bytes: v.bytes instanceof Uint8Array ? v.bytes : new Uint8Array(v.bytes), which: w } : null;
  }
  const l = ls(); const t = l && l.getItem(fallbackKey(colonyId, w));
  if (!t) return null;
  try {
    const bytes = textToBlob(t); const { header } = readHeader(bytes);
    return { bytes, tick: header.tick, day: dayOf(header.tick), savedAt: 0, crc: header.crc, which: w };
  } catch (_) { return null; }
}
/** Both slots of a colony that exist, newest first (by tick; a tie goes to the later write). */
export async function readSlots(colonyId) {
  const a = await pick(colonyId, 'a'), b = await pick(colonyId, 'b');
  const out = [a, b].filter(Boolean);
  out.sort((x, y) => y.tick - x.tick || (y.savedAt || 0) - (x.savedAt || 0));
  return out;
}
export async function readSlot(colonyId, which) {
  if (which) return pick(colonyId, which);
  return (await readSlots(colonyId))[0] || null;
}

/** Which slot to write next: the older one (from IndexedDB meta when present, else the index). */
async function nextSlot(colonyId) {
  let newest = null;
  if (await useIdb()) { try { const m = await idbGet('meta', colonyId); if (m && m.newest) newest = m.newest; } catch (_) { /* fall back */ } }
  if (!newest) { const c = cardById(colonyId); if (c && c.newest) newest = c.newest; }
  if (!newest) {
    const slots = await readSlots(colonyId);
    if (slots.length) newest = slots[0].which;
  }
  return newest === 'a' ? 'b' : 'a';
}

let chain = Promise.resolve();
/** Serialise slot writes: two saves never pick the same slot (11.4). */
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => null); return p; };

/** The meta card a write stores: the known card, then the new fields; no Ironhold flag (5.5). */
function cardMeta(colonyId, known, card, extra) {
  const meta = { ...(known || {}), ...card, id: colonyId, ...extra };
  if (!meta.createdAt) meta.createdAt = now();   // the backup prompt's clock starts here (11.5)
  delete meta.missing;
  if ('iron' in meta) { if (meta.iron === true) meta.difficulty = 'hard'; delete meta.iron; }
  if (meta.difficulty) meta.difficulty = normDifficulty(meta.difficulty);
  return meta;
}
/**
 * Write one slot record and read it back (IndexedDB) or store its text (the localStorage fallback). `city`: city
 * record bytes committed in the same transaction (4.2), read back and checked with the slot.
 */
async function putSlot(colonyId, which, bytes, header, meta, city = null) {
  const rec = { bytes, tick: header.tick, day: dayOf(header.tick), savedAt: now(), crc: header.crc };
  if (await useIdb()) {
    const puts = [['slots', `${colonyId}:${which}`, rec], ['meta', colonyId, meta]];
    if (city) puts.push(cityPut(city));
    try { await idbPutMany(puts); } catch (e) { if (isQuota(e)) alert('quota'); throw e; }
    const back = await idbGet('slots', `${colonyId}:${which}`);
    if (!back || !back.bytes || back.bytes.length !== bytes.length || crc32(back.bytes.subarray(headerBytesOf(bytes))) !== header.crc) throw new Error('The save could not be verified.');
    if (city) { const cb = await readCityBytes(readCityHeader(city).cityId); if (!cb || cb.length !== city.length || crc32(cb) !== crc32(city)) throw new Error(CITY_TEXT.unverified); }
  } else {
    const l = ls(); if (!l) throw new Error('This browser has no storage for saves.');
    await storageMode();
    try { l.setItem(fallbackKey(colonyId, which), blobToText(bytes)); } catch (e) { if (isQuota(e)) alert('quota'); throw e; }
    if (city) putCityLocal(city);
  }
}
/** City record bytes from a record object or bytes (null stays null). */
const cityBytesOf = async (c) => (!c ? null : c instanceof Uint8Array ? (readCityHeader(c), c) : encodeCity(c));
/** Is a card's city already on the device (its other districts need no new place)? */
const cityKnown = (card) => !!card && Number.isInteger(card.city) && readIndex().some((c) => Number.isInteger(c.city) && (c.city >>> 0) === (card.city >>> 0));

/**
 * Write the older slot of a colony; resolves once committed, verified and the index is updated. opts.city: the city
 * record (object or citystore bytes), written in the same transaction (EMBERCROWN-CITY.md 4.2).
 */
export function writeSlot(colonyId, bytes, card, opts = {}) {
  return serial(async () => {
    const { header } = readHeader(bytes);
    const known = cardById(colonyId);
    if (!known && !cityKnown(card)) { const why = colonyRoom(); if (why) throw new Error(why); }
    const city = await cityBytesOf(opts && opts.city);
    const which = await nextSlot(colonyId);
    const meta = cardMeta(colonyId, known, card, { newest: which, size: bytes.length, bytes: bytes.length });
    await putSlot(colonyId, which, bytes, header, meta, city);
    upsertCard(meta);
    return { which, tick: header.tick, size: bytes.length };
  });
}

/**
 * The daily dawn backup (11.2 `<id>:dawn`, D11): written once per game day at dawn, never rotated with
 * a/b, so a bad hour of play (or a damaged a/b pair) can be rolled back to the morning. IndexedDB
 * only; in the localStorage fallback there is no room for it and this returns null.
 */
export function writeDawn(colonyId, bytes, opts = {}) {
  return serial(async () => {
    if (!(await useIdb())) return null;
    bytes = await withRealm(colonyId, bytes).catch(() => bytes);   // 9.2: the dawn blob carries the world record
    // C7.1: a district's dawn blob carries the city record (a bundle of 0 districts), so a lost store comes back
    const ccard = cardById(colonyId) || (opts && opts.card) || null;
    let cityRec = null;
    try { cityRec = await cityBytesOf(opts && opts.city); } catch (_) { cityRec = null; }
    if (!cityRec && ccard && Number.isInteger(ccard.city)) cityRec = await readCityBytes(ccard.city);
    if (cityRec) bytes = await embedCity(bytes, encodeBundle({ record: cityRec, live: ccard && ccard.district | 0 })).catch(() => bytes);
    const { header } = readHeader(bytes);
    const rec = { bytes, tick: header.tick, day: dayOf(header.tick), savedAt: now(), crc: header.crc };
    const prev = cardById(colonyId);
    const puts = [['slots', `${colonyId}:dawn`, rec]];
    let meta = null;
    if (prev) { meta = { ...prev, id: colonyId, dawnTick: header.tick, dawnDay: dayOf(header.tick), dawnSavedAt: rec.savedAt }; delete meta.missing; puts.push(['meta', colonyId, meta]); }
    if (opts && opts.city && cityRec) puts.push(cityPut(cityRec));
    try { await idbPutMany(puts); } catch (e) { if (isQuota(e)) alert('quota'); throw e; }
    const back = await idbGet('slots', `${colonyId}:dawn`);
    if (!back || !back.bytes || back.bytes.length !== bytes.length || crc32(back.bytes.subarray(headerBytesOf(bytes))) !== header.crc) throw new Error('The dawn backup could not be verified.');
    if (meta) upsertCard(meta);
    return { which: 'dawn', tick: header.tick, size: bytes.length };
  });
}
/** The dawn backup of a colony, or null. */
export async function readDawn(colonyId) {
  if (!(await useIdb())) return null;
  try { return await pick(colonyId, 'dawn'); } catch (_) { return null; }
}

/**
 * Synchronous emergency save on pagehide / hidden (LZ + base64 into ec2.quick). C2.6 (EMBERCROWN-CITY.md 3.3 #7):
 * nothing on this path awaits (Safari may suspend a hidden page before a CompressionStream resolves), so it uses the
 * synchronous LZ coder of save/lz.js; an RLE quick-save of an older build still promotes (codec.js reads both).
 * v0.8 (PERF): written with QUICK_COMP (LZH: the LZ parse with Huffman-coded streams, about a third smaller); LZ and RLE
 * quick-saves of older builds still promote.
 */
export function quickSave(s) {
  const l = ls(); if (!l) return false;
  try {
    // a deep colony whose world record the store has not confirmed yet carries it (founding, then a swipe-kill)
    const embed = isDeep(s) && !pristineStored(s.id, pristineOf(s));
    const { header, payload } = snapshot(s, { embed });
    const text = blobToText(encodeBlobSync(header, payload, QUICK_COMP));
    l.setItem(KEY_QUICK, JSON.stringify({ colonyId: s.id, tick: s.tick, savedAt: now(), text }));
    return true;
  } catch (e) {
    if (isQuota(e)) { try { l.removeItem(KEY_QUICK); } catch (_) { /* nothing to free */ } alert('quota'); return false; }
    throw e;
  }
}
// ---- v0.8 WRK (the sim in a worker): save from bytes ----
/**
 * The quick-save of a hold whose sim runs in a worker (js/game/core/simhost.js): the main thread cannot serialise the
 * worker's state synchronously, so pagehide stores the newest blob the worker posted (the hourly checkpoint or a
 * later save). Same record as quickSave; promoteQuick writes it into the older slot on the next launch when it is
 * newer than the newest slot. Returns false when there is no storage or no bytes.
 */
export function quickSaveBytes(colonyId, tick, bytes) {
  const l = ls(); if (!l || !colonyId || !bytes || !bytes.length) return false;
  try {
    l.setItem(KEY_QUICK, JSON.stringify({ colonyId, tick: tick | 0, savedAt: now(), text: blobToText(bytes) }));
    return true;
  } catch (e) {
    if (isQuota(e)) { try { l.removeItem(KEY_QUICK); } catch (_) { /* nothing to free */ } alert('quota'); return false; }
    throw e;
  }
}
/** The pending quick-save record, or null. */
export function peekQuick() {
  const l = ls(); if (!l) return null;
  try { const q = JSON.parse(l.getItem(KEY_QUICK) || 'null'); return q && q.colonyId && q.text ? q : null; } catch (_) { return null; }
}

/** On launch: a quick-save newer than its colony's newest slot is written into the older slot (11.2). */
export async function promoteQuick() {
  const l = ls(); if (!l) return null;
  const raw = l.getItem(KEY_QUICK); if (!raw) return null;
  let q; try { q = JSON.parse(raw); } catch (_) { l.removeItem(KEY_QUICK); return null; }
  let bytes; try { bytes = textToBlob(q.text); readHeader(bytes); } catch (_) { l.removeItem(KEY_QUICK); return null; }
  const newest = await readSlot(q.colonyId);
  let promoted = false;
  if (!newest || q.tick > newest.tick) {
    // F-sim (H-sys 5): a hold killed before its first slot save has no card yet; build one from the quick-save
    // itself (name, people, rank, difficulty), not a bare "Recovered hold · 0 colonists"
    let card = cardById(q.colonyId), pk = null;
    try { pk = await peekOne(bytes); } catch (_) { pk = null; }
    if (!card) {
      card = { id: q.colonyId, name: (pk && pk.name !== 'Imported hold' && pk.name) || 'Recovered hold' };
      if (pk) {
        Object.assign(card, { tier: pk.tier, difficulty: pk.difficulty, d: pk.d, fallen: pk.fallen, fallenAt: pk.fallenAt, lastPlayed: now() });
        if (pk.realm) Object.assign(card, { wid: pk.realm.wid >>> 0, rx: pk.realm.rx | 0, ry: pk.realm.ry | 0 });
      }
    }
    if (pk) card = { ...card, pop: pk.pop };
    await writeSlot(q.colonyId, bytes, { ...card, day: dayOf(q.tick), year: yearOf(q.tick), dayOfSeason: dayOfSeason(q.tick) });
    promoted = true;
  }
  l.removeItem(KEY_QUICK);
  return promoted ? q.colonyId : null;
}

const safeName = (n) => String(n || 'hold').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'hold';
export async function exportBlob(colonyId, which) {
  const slot = which === 'dawn' ? await readDawn(colonyId) : await readSlot(colonyId, which);
  if (!slot) throw new Error('No save found for this colony.');
  const card = cardById(colonyId) || { name: 'hold' };
  let bytes = await withRealm(colonyId, await withPristine(colonyId, (await stripCity(slot.bytes)).bytes), true);
  if (Number.isInteger(card.city)) bytes = await exportCity(card, bytes);
  return { bytes, text: blobToText(bytes), filename: `${safeName(card.name)}-y${yearOf(slot.tick) + 1}d${dayOfSeason(slot.tick) + 1}.ecsave` };
}

/** Validate a blob (or its text form) and read its card fields without building a state. */
export async function peekBlob(input) {
  const whole = typeof input === 'string' ? textToBlob(input) : input;
  readHeader(whole);   // magic, version and CRC, with their player-readable reasons
  const { bytes, bundle } = await stripCity(whole);
  const p = await peekOne(bytes);
  if (!bundle) return p;
  let rec;
  try { rec = await decodeCity(bundle.record); } catch (e) { throw new Error(e.message || CITY_TEXT.damaged); }
  if (!rec.districts.some((d) => d.id === bundle.live) || bundle.districts.some(([id]) => !rec.districts.some((d) => d.id === id))) throw new Error(CITY_TEXT.bundleDamaged);
  if (bundle.districts.length + 1 !== rec.districts.length) throw new Error(CITY_TEXT.bundleDamaged);
  const parts = [];
  for (const [id, b] of bundle.districts) parts.push({ district: id, ...(await peekOne(b)) });
  const pop = p.pop + parts.reduce((n, q) => n + q.pop, 0);
  return { ...p, pop, city: { cityId: rec.cityId >>> 0, name: rec.name || p.name, live: bundle.live, record: rec, recordBytes: bundle.record, livePop: p.pop, districts: parts, count: rec.districts.length } };
}
async function peekOne(bytes) {
  readHeader(bytes);
  let header, ent, embedded;
  try { ({ header, ent, embedded } = await peekEntities(bytes)); } catch (e) { throw new Error('This save is damaged (its contents could not be read).'); }
  if (header.stateVersion > STATE_VERSION) throw new Error('This colony was saved by a newer version of the game.');
  const m = ent.meta || {}, c = ent.colony || {};
  const fallen = c.fallen === true;
  return { bytes, header, embedded, d: header.d || 1, id: m.id || null, name: m.name || 'Imported hold', tick: header.tick, day: dayOf(header.tick), pop: Array.isArray(ent.col) ? ent.col.length : 0,
    stateVersion: header.stateVersion, difficulty: normDifficulty(c.difficulty, c.iron), tier: c.tier | 0,
    fallen, fallenAt: fallen && Number.isInteger(c.fallenAt) ? c.fallenAt : null,
    realm: ent.realm && Number.isInteger(ent.realm.wid) ? ent.realm : null };
}

/** Import a blob or its text form. Throws a player-readable error on a bad file. */
export async function importBlob(input, card = {}) {
  const p = await peekBlob(input);
  const full = colonyRoom(); if (full) throw new Error(full);
  if (p.city) return importCity(p, card);
  return importOne(p, card);
}
const taken = (id) => readIndex().some((c) => c.id === id);
function freeId(want, bytes) {
  let id = want || 'imp' + crc32(bytes).toString(36);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) id = 'imp' + crc32(bytes).toString(36);
  if (taken(id)) { const base = id.slice(0, 32); let k = 2; while (taken(`${base}-${k}`)) k++; id = `${base}-${k}`; }
  return id;
}
async function importOne(p, card = {}, opts = {}) {
  const id = opts.id || freeId(card.id || p.id, p.bytes);
  if (p.header.format === 3) {
    // an EC3 file carries its world record (5.1): it is stored first, checked against the file's header
    let pr = null;
    if (p.embedded) { try { pr = await decodePristine(p.embedded); } catch (_) { pr = null; } }
    if (!pr || !pristineMatches(pr, p.header)) throw new Error('This save has no usable world record. Export it again from the game to include it.');
    await writePristine(id, pr);
    // the file's world record restores the store when it has no copy that fits (9.5); a bad one never refuses the hold
    try {
      const rec = await embeddedRealmOf(p.bytes);
      if (rec) { const h = readRecordHeader(rec); if (!(await realmStored({ wid: h.wid, crc: h.crc }))) await writeRealm(rec); }
    } catch (_) { /* the hold loads without it */ }
  }
  await writeSlot(id, p.bytes, { name: p.name, pop: p.pop, tier: p.tier, difficulty: p.difficulty, fallen: p.fallen, fallenAt: p.fallenAt, ...card, id, day: p.day, year: yearOf(p.tick), dayOfSeason: dayOfSeason(p.tick), lastPlayed: now(),
    ...(p.realm ? { wid: p.realm.wid >>> 0, rx: p.realm.rx | 0, ry: p.realm.ry | 0 } : {}) }, opts.city ? { city: opts.city } : {});
  if (p.realm) { try { await noteHold(p.realm.wid, id, p.realm.rx, p.realm.ry, p.realm.params && p.realm.params.name ? { name: p.realm.params.name } : {}); } catch (_) { /* rebuilt later */ } }
  return id;
}

// ---- Recover from a device problem (Settings > Storage, EMBERCROWN-FORTRESS.md 1.3, 5.5) ----------------
/** Every stored copy of a colony (slots a, b and the dawn backup), newest first, with its game date. */
export async function readCopies(colonyId) {
  const out = [];
  for (const w of ['a', 'b']) { const c = await pick(colonyId, w).catch(() => null); if (c) out.push(c); }
  const d = await readDawn(colonyId); if (d) out.push({ ...d, which: 'dawn' });
  out.sort((x, y) => y.tick - x.tick || (y.savedAt || 0) - (x.savedAt || 0) || (x.which < y.which ? -1 : 1));
  return out.map((c) => ({ which: c.which, tick: c.tick, day: dayOf(c.tick), year: yearOf(c.tick), dayOfSeason: dayOfSeason(c.tick), date: dateText(c.tick), savedAt: c.savedAt || 0, bytes: c.bytes }));
}
/**
 * A recovered copy becomes the colony (the caller has loaded it and re-saved it with its Chronicle line):
 * the same bytes go into slot a and slot b, so neither a later copy (a fall, a damaged hour) nor the slot
 * rotation can bring the old newest copy back. The dawn backup is not touched. Serialised with writeSlot.
 */
export function restoreCopy(colonyId, bytes, card = {}) {
  return serial(async () => {
    const { header } = readHeader(bytes);
    const known = cardById(colonyId);
    if (!known) throw new Error('There is no such colony on this device.');
    const meta = cardMeta(colonyId, known, card, { newest: 'a', size: bytes.length, bytes: bytes.length, recoveredAt: now() });
    await putSlot(colonyId, 'b', bytes, header, meta);
    await putSlot(colonyId, 'a', bytes, header, meta);
    upsertCard(meta);
    return { which: 'a', tick: header.tick, size: bytes.length };
  });
}

export async function deleteColony(colonyId, opts = {}) {
  const card = cardById(colonyId);
  if (card && Number.isInteger(card.city) && !(opts && opts.district)) {
    for (const c of listDistricts(card.city)) if (c.id !== colonyId) await deleteColony(c.id, { district: true });
    await deleteCity(card.city);
  }
  if (await useIdb()) { for (const w of ['a', 'b', 'dawn']) await idbDelete('slots', `${colonyId}:${w}`); await idbDelete('meta', colonyId); await idbDelete('pristine', colonyId); }
  storedPristine.delete(colonyId);
  const l = ls();
  if (l) {
    l.removeItem(fallbackKey(colonyId, 'a')); l.removeItem(fallbackKey(colonyId, 'b')); l.removeItem(pristineKey(colonyId));
    const q = peekQuick(); if (q && q.colonyId === colonyId) l.removeItem(KEY_QUICK);
  }
  writeIndex(readIndex().filter((c) => c.id !== colonyId));
  try { await dropHold(colonyId); } catch (_) { /* the world index is rebuilt from the slots */ }
}

/** Update fields of a colony card (e.g. lastBackupAt, a2hsShown) in the index and in IndexedDB meta. */
export async function updateCard(colonyId, patch) {
  const c = cardById(colonyId); if (!c) return null;
  const next = { ...c, ...patch, id: colonyId };
  upsertCard(next);
  if (await useIdb()) { try { await idbPutMany([['meta', colonyId, next]]); } catch (_) { /* the index still has it */ } }
  return next;
}

// ---- Settings and storage use (Settings > Storage, 11.1, 11.2) ---------------------------------------
/** The settings: always complete and valid (save/settings.js defaults fill what is missing or bad). */
export function readSettings() {
  const l = ls(); if (!l) return normalizeSettings({});
  try { return normalizeSettings(JSON.parse(l.getItem(KEY_SETTINGS) || '{}')); } catch (_) { return normalizeSettings({}); }
}
/** Merge a patch (invalid keys are ignored: see checkSettingsPatch) and store; returns the settings now. */
export function writeSettings(patch) {
  const { ok } = checkSettingsPatch(patch);
  const next = normalizeSettings({ ...readSettings(), ...ok });
  const l = ls(); if (!l) return next;
  try { l.setItem(KEY_SETTINGS, JSON.stringify(next)); } catch (e) { if (isQuota(e)) alert('quota'); }
  return next;
}
/** localStorage use in characters (about 2 bytes each in Safari): ours, the classic game's, and fallback colonies. */
export function storageBytes() {
  const l = ls(); const out = { index: 0, settings: 0, quick: 0, classic: 0, classicKeys: [], colonyText: 0, other: 0 };
  if (!l) return out;
  const keys = [];
  try {
    if (typeof l.length === 'number' && typeof l.key === 'function') for (let k = 0; k < l.length; k++) keys.push(l.key(k));
  } catch (_) { /* some private modes */ }
  keys.sort();
  for (const k of keys) {
    const n = (l.getItem(k) || '').length + k.length;
    if (k === KEY_INDEX) out.index += n; else if (k === KEY_SETTINGS) out.settings += n; else if (k === KEY_QUICK) out.quick += n;
    else if (k.startsWith('ec2.c.')) out.colonyText += n;
    else if (k.startsWith('embercrown.')) { out.classic += n; out.classicKeys.push(k); } else out.other += n;
  }
  return out;
}

// ---- Classic saves (/classic/ keeps embercrown.* in localStorage; 11.2: export first, then clear) ----
const classicKeyList = () => {
  const l = ls(); if (!l) return [];
  const keys = [];
  try { if (typeof l.length === 'number' && typeof l.key === 'function') for (let k = 0; k < l.length; k++) { const x = l.key(k); if (x && x.startsWith('embercrown.')) keys.push(x); } } catch (_) { /* private modes */ }
  return keys.sort();
};
/** The classic game's keys and their size in characters (Settings > Storage). */
export function classicSaves() {
  const l = ls(); const keys = classicKeyList().map((key) => ({ key, chars: ((l && l.getItem(key)) || '').length + key.length }));
  return { keys, chars: keys.reduce((n, k) => n + k.chars, 0) };
}
const tokenOf = (text) => crc32(new TextEncoder().encode(text)).toString(36);
/** A JSON backup of every classic key (for the share sheet or a download), and the token clearClassic needs. */
export function exportClassic() {
  const l = ls(); const keys = classicKeyList();
  const data = {}; for (const k of keys) data[k] = l.getItem(k);
  const text = JSON.stringify({ kind: 'embercrown-classic', exportedAt: now(), keys: data });
  return { text, filename: 'embercrown-classic-saves.json', keys, token: tokenOf(JSON.stringify(data)) };
}
/** Remove the classic keys, only if `token` is from an export of exactly what is stored now. */
export function clearClassic(token) {
  const l = ls(); if (!l) return { removed: 0 };
  const keys = classicKeyList();
  const data = {}; for (const k of keys) data[k] = l.getItem(k);
  if (!token || token !== tokenOf(JSON.stringify(data))) throw new Error('Export the classic saves first: they changed since the last export.');
  for (const k of keys) l.removeItem(k);
  return { removed: keys.length };
}

let persistAnswer = null;
/** navigator.storage.persist() answer for Settings > Storage. Requested on the first save (11.1). */
export async function persistState() {
  if (persistAnswer === 'protected') return persistAnswer;
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) return (persistAnswer = 'unknown');
    if (await navigator.storage.persisted()) return (persistAnswer = 'protected');
    return (persistAnswer = (await navigator.storage.persist()) ? 'protected' : 'may be cleared');
  } catch (_) { return (persistAnswer = 'unknown'); }
}
export const lastPersistState = () => persistAnswer;

// ---- The pristine store (EMBERCROWN-FORTRESS.md 5.1, 5.5; Stage Z1 step E8) --------------------------------
const storedPristine = new Map();   // colonyId -> pristineId the store holds, confirmed this page (read back)
const pristineStored = (colonyId, p) => !!p && storedPristine.get(colonyId) === p.id;

/** Write a colony's pristine record, read it back and check every CRC. Throws when it cannot be verified. */
export async function writePristine(colonyId, p) {
  const bytes = await encodePristine(p);
  if (await useIdb()) {
    try { await idbPutMany([['pristine', colonyId, { bytes, id: p.id, savedAt: now() }]]); } catch (e) { if (isQuota(e)) alert('quota'); throw e; }
  } else {
    const l = ls(); if (!l) throw new Error('This browser has no storage for saves.');
    try { l.setItem(pristineKey(colonyId), toBase64(bytes)); } catch (e) { if (isQuota(e)) alert('quota'); throw e; }
  }
  const back = await readPristineBytes(colonyId);
  let ok = false;
  try { ok = !!back && (await decodePristine(back)).id === p.id; } catch (_) { ok = false; }
  if (!ok) throw new Error("The hold's world record could not be verified.");
  storedPristine.set(colonyId, p.id);
  return { id: p.id, size: bytes.length };
}
/** The stored record bytes of a colony, or null. */
export async function readPristineBytes(colonyId) {
  if (await useIdb()) {
    try { const v = await idbGet('pristine', colonyId); return v && v.bytes ? (v.bytes instanceof Uint8Array ? v.bytes : new Uint8Array(v.bytes)) : null; } catch (_) { return null; }
  }
  const l = ls(); const t = l && l.getItem(pristineKey(colonyId));
  if (!t) return null;
  try { return fromBase64(t); } catch (_) { return null; }
}
/** Before a deep colony's EC3 save: its pristine world is in the store (written once, then remembered). */
export async function ensurePristineStored(s) {
  if (!isDeep(s)) return false;
  const p = pristineOf(s);
  if (!p) throw new Error('This hold has no world record to save against.');
  if (p.amended) { await writePristine(s.id, p); delete p.amended; return true; }   // amended at load (W5.2): same id, new rows
  if (pristineStored(s.id, p)) return true;
  const have = await readPristineBytes(s.id);
  if (have) { try { if (readPristineHeader(have).id === p.id && (await decodePristine(have)).id === p.id) { storedPristine.set(s.id, p.id); return true; } } catch (_) { /* rewrite below */ } }
  await writePristine(s.id, p);
  return true;
}

/** The embedded record of an EC3 blob (null when it has none). */
async function embeddedOf(bytes) {
  if (blobKind(bytes) !== 'EC3') return null;
  const { header, payload } = await decodeAny(bytes);
  if (!(header.flags & FLAG_PRISTINE)) return null;
  return unframePayload3(payload, true).pristine;
}
/** The fallback order of 5.1, for colonysave.loadBlob(bytes, { pristine: pristineResolver(id) }). */
export function pristineResolver(colonyId) {
  return async ({ header, embedded, seed }) => {
    let storeState = 'missing';
    const stored = await readPristineBytes(colonyId);
    if (stored) {
      try {
        const p = await decodePristine(stored);
        if (pristineMatches(p, header)) { storedPristine.set(colonyId, p.id); return p; }
        storeState = 'other';   // a valid record of another world state: never overwritten from an older copy
      } catch (_) { storeState = 'damaged'; }
    }
    const tryBytes = async (b) => { if (!b) return null; try { const p = await decodePristine(b); return pristineMatches(p, header) ? p : null; } catch (_) { return null; } };
    let p = await tryBytes(embedded);
    if (!p) { const dawn = await readDawn(colonyId).catch(() => null); if (dawn) p = await tryBytes(await embeddedOf(dawn.bytes).catch(() => null)); }
    if (!p) p = regeneratePristine(header, seed);
    if (!p) throw new Error(MISSING_TEXT);
    if (storeState !== 'other') { try { await writePristine(colonyId, p); } catch (_) { /* the colony still loads; the next save retries */ } }
    return p;
  };
}

/** An EC3 blob with its pristine record embedded (exports, 5.1): unchanged when it has one or is EC2. */
async function withPristine(colonyId, bytes) {
  if (blobKind(bytes) !== 'EC3') return bytes;
  const { header, payload } = await decodeAny(bytes);
  if (header.flags & FLAG_PRISTINE) return bytes;
  const rec = await readPristineBytes(colonyId);
  let ok = false;
  try { ok = !!rec && pristineMatches(await decodePristine(rec), header); } catch (_) { ok = false; }
  if (!ok) { const dawn = await readDawn(colonyId).catch(() => null); if (dawn && dawn.tick === header.tick) return dawn.bytes; throw new Error(MISSING_TEXT); }
  const sec = unframePayload3(payload, false, (header.flags & FLAG_REALM) !== 0, (header.flags & FLAG_CITY) !== 0);
  const body = framePayload3(rec, orderedLayers(sec), sec.entities, sec.runtimeBytes, sec.realm, sec.city);
  return encodeBlob({ ...header, flags: header.flags | FLAG_PRISTINE }, body, header.comp);
}
const orderedLayers = (sec) => LAYERS3.map((l) => ({ id: l.id, enc: sec.layers[l.name].enc, bytes: sec.layers[l.name].bytes }));

// ---- The realm record in dawn backups and exports (EMBERCROWN-WORLD.md 9.2; step W2.2) ----------------------
/** An EC3 blob with `rec` (realm record bytes) embedded after the pristine block: flags bit 1. */
export async function embedRealm(bytes, rec) {
  if (blobKind(bytes) !== 'EC3') return bytes;
  const { header, payload } = await decodeAny(bytes);
  if (header.flags & FLAG_REALM) return bytes;
  const sec = unframePayload3(payload, (header.flags & FLAG_PRISTINE) !== 0, false, (header.flags & FLAG_CITY) !== 0);
  const body = framePayload3(sec.pristine, orderedLayers(sec), sec.entities, sec.runtimeBytes, rec, sec.city);
  return encodeBlob({ ...header, flags: header.flags | FLAG_REALM }, body, header.comp);
}
/** The realm reference of a colony's blob: the card's wid, else (exports) the blob's ENTITIES `realm`. */
async function realmRefFor(colonyId, bytes, peek) {
  const c = cardById(colonyId);
  if (c && Number.isInteger(c.wid)) return { wid: c.wid >>> 0 };
  if (!peek) return null;
  try { const { ent } = await peekEntities(bytes); const r = ent && ent.realm; return r && Number.isInteger(r.wid) ? r : null; } catch (_) { return null; }
}
/** A blob of a hold in a world with its world record embedded (the store's, else the dawn blob's copy); unchanged otherwise. */
async function withRealm(colonyId, bytes, peek = false) {
  if (blobKind(bytes) !== 'EC3') return bytes;
  const ref = await realmRefFor(colonyId, bytes, peek);
  if (!ref) return bytes;
  const fits = async (b) => { if (!b) return false; try { return recordFits(readRecordHeader(b), ref) && !!(await decodeRecord(b)); } catch (_) { return false; } };
  let rec = await readRealmBytes(ref.wid);
  if (!(await fits(rec))) { const d = await readDawn(colonyId).catch(() => null); rec = d ? await embeddedRealmOf(d.bytes).catch(() => null) : null; if (!(await fits(rec))) return bytes; }
  return embedRealm(bytes, rec);
}

// ---- The city bundle (EMBERCROWN-CITY.md 4.2, 10.2; step C7.1) ---------------------------------------------------------
/** An EC3 blob with a city bundle embedded (flags bit 2); an old bundle is replaced. */
export async function embedCity(bytes, bundle) {
  if (blobKind(bytes) !== 'EC3') return bytes;
  const { header, payload } = await decodeAny(bytes);
  const sec = unframePayload3(payload, (header.flags & FLAG_PRISTINE) !== 0, (header.flags & FLAG_REALM) !== 0, (header.flags & FLAG_CITY) !== 0);
  const body = framePayload3(sec.pristine, orderedLayers(sec), sec.entities, sec.runtimeBytes, sec.realm, bundle);
  return encodeBlob({ ...header, flags: header.flags | FLAG_CITY }, body, header.comp);
}
/** -> { bytes (the blob without its bundle: a plain district or hold), bundle (decoded) | null }. */
export async function stripCity(bytes) {
  if (blobKind(bytes) !== 'EC3') return { bytes, bundle: null };
  const { header, payload } = await decodeAny(bytes);
  if (!(header.flags & FLAG_CITY)) return { bytes, bundle: null };
  const sec = unframePayload3(payload, (header.flags & FLAG_PRISTINE) !== 0, (header.flags & FLAG_REALM) !== 0, true);
  const body = framePayload3(sec.pristine, orderedLayers(sec), sec.entities, sec.runtimeBytes, sec.realm);
  return { bytes: await encodeBlob({ ...header, flags: header.flags & ~FLAG_CITY }, body, header.comp), bundle: sec.city ? decodeBundle(sec.city) : null };
}
/** The whole city as one file: `outer` (the district exported, pristine and realm embedded) + the bundle. */
async function exportCity(card, outer) {
  const recBytes = await readCityBytes(card.city);
  if (!recBytes) throw new Error(CITY_TEXT.missing);
  const rec = await decodeCity(recBytes);
  const live = card.district | 0, parts = [];
  for (const d of rec.districts) {
    if (d.id === live) continue;
    const slot = await readSlot(d.slot);
    if (!slot) throw new Error(CITY_TEXT.bundleDamaged);
    parts.push([d.id, await withPristine(d.slot, (await stripCity(slot.bytes)).bytes)]);
  }
  return embedCity(outer, encodeBundle({ record: recBytes, live, districts: parts }));
}
/** Restore a city file (peekBlob's `city`): one place, every district, the record; returns the live district's id. */
async function importCity(p, card = {}) {
  const c = p.city, rec = JSON.parse(JSON.stringify(c.record));
  const ids = new Set(readIndex().filter((x) => Number.isInteger(x.city)).map((x) => x.city >>> 0));
  const recBytesStored = await readCityBytes(rec.cityId);
  if (ids.has(rec.cityId >>> 0) || recBytesStored) rec.cityId = freeCityId(new Set([...ids, rec.cityId >>> 0]), crc32(c.recordBytes));
  const used = new Set();
  const slotFor = (want, bytes) => { let id = freeId(want, bytes); while (used.has(id)) id = freeId(`${id}-d`, bytes); used.add(id); return id; };
  const parts = [...c.districts.map((q) => ({ ...q, live: false })), { ...p, pop: c.livePop, district: c.live, live: true }];
  for (const q of parts) { const d = rec.districts.find((x) => x.id === q.district); d.slot = slotFor(d.slot || q.id, q.bytes); q.slot = d.slot; }
  const recBytes = await encodeCity(rec);
  let liveId = null;
  for (const q of parts) {   // the live district last: it tops the index and carries the record in its transaction
    const id = await importOne(q, { ...(q.live ? card : {}), city: rec.cityId >>> 0, district: q.district }, { id: q.slot, city: q.live ? recBytes : null });
    if (q.live) liveId = id;
  }
  return liveId;
}
