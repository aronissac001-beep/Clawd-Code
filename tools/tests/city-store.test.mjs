// The city store and bundle (EMBERCROWN-CITY.md 4.2, 10.2, H13; step C7.1; owner A). IndexedDB v3 -> v4 adds only
// the `city` store; the record round-trips; a district's slot write carries the record in the same transaction; a
// city is one place in the list; a 3-district export (EC3 flags bit 2) imports on a fresh profile with every district
// loading to its hash; a second import gets a new city id and new slot ids; a v5 file imports as one hold; the dawn
// blob carries the record; deleting a district card deletes the city.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { stubFortress, digFortress } from './fortress-stub.mjs';
import { stateHash } from '../../js/game/core/state.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as C from '../../js/game/save/codec.js';
import * as slots from '../../js/game/save/slots.js';
import * as CS from '../../js/game/save/citystore.js';
import * as RS from '../../js/game/save/realmstore.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { setIdbFactory, closeDb, DB_VERSION, STORES, idbGet } from '../../js/game/save/idb.js';
// ---- an IDBFactory with versions: open(name, v) upgrades (onupgradeneeded) only when v is above the stored one --
function fakeIdb() {
  const dbs = new Map();   // name -> { version, stores: Map }
  const later = (fn) => setTimeout(fn, 0);
  const req = (fn) => { const r = { onsuccess: null, onerror: null, result: undefined }; later(() => { try { r.result = fn(); r.onsuccess && r.onsuccess(); } catch (e) { r.error = e; r.onerror && r.onerror(); } }); return r; };
  const clone = (v) => (v && v.bytes instanceof Uint8Array ? { ...v, bytes: v.bytes.slice() } : structuredClone(v));
  const makeDb = (d) => ({
    objectStoreNames: { contains: (n) => d.stores.has(n) },
    createObjectStore: (n) => { d.stores.set(n, new Map()); },
    close() {},
    transaction(names) {
      for (const n of [].concat(names)) if (!d.stores.has(n)) throw new Error(`NotFoundError: no store ${n}`);
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
      let pending = 0;
      const done = () => later(() => { if (--pending === 0) tx.oncomplete && tx.oncomplete(); });
      tx.objectStore = (n) => {
        const m = d.stores.get(n);
        const op = (fn) => { pending++; const r = req(fn); setTimeout(done, 0); return r; };
        return { get: (k) => op(() => (m.has(k) ? clone(m.get(k)) : undefined)), put: (v, k) => op(() => { m.set(k, clone(v)); }), delete: (k) => op(() => { m.delete(k); }), getAllKeys: () => op(() => [...m.keys()].sort()) };
      };
      return tx;
    },
  });
  return {
    open(name, version = 1) {
      const r = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: null };
      later(() => {
        let d = dbs.get(name);
        if (d && version < d.version) { r.error = new Error('VersionError'); r.onerror && r.onerror(); return; }
        const up = !d || version > d.version;
        if (!d) { d = { version, stores: new Map() }; dbs.set(name, d); }
        r.result = makeDb(d);
        if (up) { d.version = version; r.onupgradeneeded && r.onupgradeneeded(); }
        r.onsuccess && r.onsuccess();
      });
      return r;
    },
    deleteDatabase(name) { const r = { onsuccess: null }; later(() => { dbs.delete(name); r.onsuccess && r.onsuccess(); }); return r; },
    _dbs: dbs,
  };
}
function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear() };
}

let idb, ls;
const device = async () => {
  await closeDb(); idb = fakeIdb(); ls = fakeStorage(); setIdbFactory(idb);
  slots.setBackends({ localStorage: ls, clock: () => 1_700_000_000_000, resetIdb: true });
  forgetPristine();
};
beforeEach(device);

let REALM = null;
const realm = () => (REALM || (REALM = buildRealm({ seed: 3, size: 'small' })));
const CITY = 0x5eed01;
const recordOf = (cityId, slotIds, tick = 0) => ({
  v: 1, cityId, wid: realm().wid, name: 'Emberwick', type: null, second: null, capital: 0, tick, next: { col: 900 },
  districts: slotIds.map((slot, id) => ({ id, rx: 10 + id, ry: 12, slot, mapW: 128, role: id === 2 ? 'stronghold' : 'district', name: `Ward ${id + 1}`,
    pop: 5 + id, adults: 4, housing: 8, jobs: { haul: 1 }, stock: { bread: 10 * id }, prod: {}, cons: {}, wealth: 100, defence: 2, morale: 50, reeve: null, lastLive: tick, inbound: [] })),
  roads: [{ a: 0, b: 1, kind: 'track', cap: 20, days: 1, cut: false }], flows: [], people: [[901, 1, { name: 'Tamsel' }]],
  threat: { know: {}, civ: {} }, polity: {}, ledger: new Array(32).fill(0),
});
/** A 3-district city on this device: each district a deep stub hold with its own pristine and slot. */
async function city3(cityId = CITY, ids = ['ewa', 'ewb', 'ewc']) {
  const { crc } = await RS.writeRealm(realm());
  const hashes = {};
  for (let k = 0; k < ids.length; k++) {
    const s = stubFortress(7 + k); s.id = ids[k];
    s.realm = { v: 1, wid: realm().wid, rx: 10 + k, ry: 12, crc, params: realm().params };
    await slots.ensurePristineStored(s);
    digFortress(s, 50 + 5 * k, 60);
    const live = k === ids.length - 1;
    await slots.writeSlot(s.id, await saveBlob(s), slots.cardOf(s, { city: cityId, district: k }), live ? { city: recordOf(cityId, ids, s.tick) } : {});
    hashes[k] = stateHash(s);
  }
  return hashes;
}

test('IndexedDB v3 -> v4 adds only the city store; every older store keeps its rows', async () => {
  idb._dbs.set('ec2', { version: 3, stores: new Map([['slots', new Map([['old:a', { bytes: new Uint8Array([1, 2]), tick: 5 }]])], ['meta', new Map([['old', { id: 'old', name: 'Old' }]])], ['pristine', new Map([['old', { bytes: new Uint8Array([7]) }]])], ['realm', new Map([[9, { bytes: new Uint8Array([3]) }]])]]) });
  assert.equal(DB_VERSION, 4); assert.deepEqual([...STORES], ['slots', 'meta', 'pristine', 'realm', 'city']);
  assert.deepEqual((await idbGet('slots', 'old:a')).bytes, new Uint8Array([1, 2]));
  assert.deepEqual((await idbGet('realm', 9)).bytes, new Uint8Array([3]));
  assert.equal(idb._dbs.get('ec2').version, 4); assert.ok(idb._dbs.get('ec2').stores.has('city'));
});

test('the record round-trips (deflate and LZ); a damaged byte or a bad frame is refused', async () => {
  const rec = recordOf(CITY, ['a1', 'b1', 'c1'], 4321);
  const b = await CS.encodeCity(rec);
  assert.deepEqual(await CS.decodeCity(b), rec);
  assert.deepEqual(await CS.decodeCity(CS.encodeCitySync(rec)), rec);
  const h = CS.readCityHeader(b); assert.equal(h.cityId, CITY); assert.equal(h.tick, 4321);
  const bad = b.slice(); bad[bad.length - 3] ^= 0x20;
  await assert.rejects(CS.decodeCity(bad), /damaged/);
  assert.throws(() => CS.checkCity({ ...rec, districts: [] }), /damaged/);
  assert.throws(() => CS.checkCity({ ...rec, districts: new Array(7).fill(0).map((_, id) => ({ id, slot: 'x' + id })) }), /damaged/);
  const w = await CS.writeCity(rec); assert.deepEqual(await CS.readCityBytes(CITY), w.bytes);
  console.log(`# city record (3 districts): ${b.length} B stored, ${JSON.stringify(rec).length} B JSON`);
});

test('a district slot write carries the record in the same transaction; a city takes one place', async () => {
  // count the stores each readwrite transaction writes
  const writes = [], open0 = idb.open.bind(idb);
  idb.open = (n, v) => { const r = open0(n, v); const done = r; const wrap = () => { const db = done.result; if (!db || db._w) return; db._w = 1; const tx0 = db.transaction.bind(db); db.transaction = (names, mode) => { const tx = tx0(names, mode); const os0 = tx.objectStore; const seen = new Set(); if (mode === 'readwrite') writes.push(seen); tx.objectStore = (st) => { const o = os0(st); const put0 = o.put; o.put = (val, k) => { seen.add(st); return put0(val, k); }; return o; }; return tx; }; }; const s0 = () => r._s && r._s(); Object.defineProperty(r, 'onsuccess', { set(f) { r._s = f; }, get() { return () => { wrap(); s0(); }; } }); return r; };
  await closeDb(); slots.setBackends({ resetIdb: true });
  await city3();
  assert.ok(writes.length >= 3, 'writes seen');
  assert.ok(writes.filter((w) => w.has('city')).length === 1, 'only the live write carries it');
  assert.ok(writes.some((w) => w.has('slots') && w.has('city') && w.has('meta')), 'the live district slot and the record commit together');
  assert.equal(slots.listCards().length, 3);
  assert.equal(slots.listColonies().length, 1, 'one place for the city');
  assert.equal(slots.listColonies()[0].id, 'ewc', 'the newest district is the one the list shows');
  assert.deepEqual(slots.listDistricts(CITY).map((c) => c.district).sort(), [0, 1, 2]);
  const rec = await CS.readCity(CITY); assert.equal(rec.districts.length, 3);
  // the record and slot share one transaction: idbPutMany puts both rows
  const db = idb._dbs.get('ec2');
  const before = db.stores.get('city').get(CITY).tick;
  const t = (await slots.readSlot('ewc')).tick;
  assert.equal(before, t);
  // 7 more holds fit beside the city (8 places), the 9th is refused, another district of the city is not
  for (let k = 0; k < 7; k++) { const s = stubFortress(20 + k, { d: 1, zS: 0, w: 64 }); s.id = 'h' + k; await slots.writeSlot(s.id, await saveBlob(s), slots.cardOf(s)); }
  assert.equal(slots.listColonies().length, 8); assert.ok(slots.colonyRoom());
  const s9 = stubFortress(40, { d: 1, zS: 0, w: 64 }); s9.id = 'h9';
  await assert.rejects(slots.writeSlot(s9.id, await saveBlob(s9), slots.cardOf(s9)), /8 colonies/);
  const s4 = stubFortress(41, { d: 1, zS: 0, w: 64 }); s4.id = 'ewd';
  await slots.writeSlot(s4.id, await saveBlob(s4), slots.cardOf(s4, { city: CITY, district: 3 }));
  assert.equal(slots.listColonies().length, 8); assert.equal(slots.listDistricts(CITY).length, 4, 'a new district needs no new place');
});

test('a 3-district export imports on a fresh profile: one place, every district loads to its hash, the realm rides once', async () => {
  const hashes = await city3();
  const ex = await slots.exportBlob('ewb');   // exported from any district: the whole city
  const h = C.readHeader3(ex.bytes).header;
  assert.ok(h.flags & C.FLAG_CITY, 'flags bit 2'); assert.ok(h.flags & C.FLAG_REALM); assert.ok(h.flags & C.FLAG_PRISTINE);
  const bun = await CS.bundleOf(ex.bytes);
  assert.equal(bun.live, 1); assert.deepEqual(bun.districts.map(([id]) => id), [0, 2]);
  for (const [, b] of bun.districts) { const f = C.readHeader3(b).header.flags; assert.ok(f & C.FLAG_PRISTINE); assert.ok(!(f & C.FLAG_REALM), 'the realm record rides once'); }
  console.log(`# 3-district city file: ${ex.bytes.length} B (${ex.text.length} chars as text)`);
  // a fresh profile
  await device();
  const peek = await slots.peekBlob(ex.text);
  assert.equal(peek.city.count, 3); assert.equal(peek.city.cityId, CITY);
  const id = await slots.importBlob(ex.text);
  assert.equal(id, 'ewb', 'the district it was exported from opens');
  assert.equal(slots.listColonies().length, 1); assert.equal(slots.listCards().length, 3);
  const rec = await CS.readCity(CITY);
  assert.deepEqual(rec.districts.map((d) => d.slot), ['ewa', 'ewb', 'ewc']);
  assert.ok(await RS.readRealmBytes(realm().wid), 'the realm record is stored');
  for (const d of rec.districts) {
    const slot = await slots.readSlot(d.slot);
    assert.ok(!(C.readHeader3(slot.bytes).header.flags & C.FLAG_CITY), 'a stored district has no bundle');
    const s = await loadBlob(slot.bytes, { pristine: slots.pristineResolver(d.slot) });
    assert.equal(stateHash(s), hashes[d.id], `district ${d.id} loads to its hash`);
    const card = slots.listCards().find((c) => c.id === d.slot);
    assert.equal(card.city, CITY); assert.equal(card.district, d.id);
  }
  // the same file again on this device: a new city id and new slot ids, a second place
  const id2 = await slots.importBlob(ex.bytes);
  assert.notEqual(id2, 'ewb');
  assert.equal(slots.listColonies().length, 2); assert.equal(slots.listCards().length, 6);
  const c2 = slots.listCards().find((c) => c.id === id2).city;
  assert.notEqual(c2, CITY);
  const rec2 = await CS.readCity(c2);
  assert.equal(new Set([...rec.districts, ...rec2.districts].map((d) => d.slot)).size, 6, 'no slot shared');
  for (const d of rec2.districts) assert.ok(await slots.readSlot(d.slot), d.slot);
  // a damaged bundle is refused with a reason
  const bad = await slots.embedCity(ex.bytes, CS.encodeBundle({ record: bun.record, live: 1, districts: bun.districts.slice(0, 1) }));
  await assert.rejects(slots.peekBlob(bad), /district is missing/);
});

test('a v5 file imports as one hold (no city record, no bundle)', async (t) => {
  const f = new URL('../fixtures/v5-w7-day120.ecsave', import.meta.url);
  if (!existsSync(f)) { t.skip('fixture missing'); return; }
  const bytes = new Uint8Array(readFileSync(f));
  const id = await slots.importBlob(bytes);
  const cards = slots.listCards();
  assert.equal(cards.length, 1); assert.equal(cards[0].id, id); assert.ok(!('city' in cards[0]));
  assert.equal((await idbGet('slots', `${id}:a`)).bytes.length, bytes.length, 'stored as it came');
  const ex = await slots.exportBlob(id);
  assert.ok(!(C.readHeader3(ex.bytes).header.flags & C.FLAG_CITY));
});

test('the dawn blob carries the record; a lost store record comes back from it; deleting a district card deletes the city', async () => {
  await city3();
  const slot = await slots.readSlot('ewa');
  await slots.writeDawn('ewa', slot.bytes);
  const dawn = await slots.readDawn('ewa');
  assert.ok(C.readHeader3(dawn.bytes).header.flags & C.FLAG_CITY);
  const s = await loadBlob(dawn.bytes, { pristine: slots.pristineResolver('ewa') });
  assert.equal(s.tick, slot.tick, 'a loader that ignores the bundle reads the district');
  await closeDb(); idb._dbs.get('ec2').stores.get('city').clear(); slots.setBackends({ resetIdb: true });
  assert.equal(await CS.readCity(CITY), null);
  const got = await CS.resolveCity(CITY, ['ewa', 'ewb'], slots.readDawn);
  assert.equal(got.cityId, CITY); assert.ok(await CS.readCity(CITY), 'rewritten');
  await slots.deleteColony('ewc');
  assert.equal(slots.listCards().length, 0); assert.equal(await CS.readCity(CITY), null);
  assert.equal(await slots.readSlot('ewa'), null);
});

test('the localStorage fallback stores the record beside the slot', async () => {
  await closeDb(); setIdbFactory(null); slots.setBackends({ localStorage: ls, resetIdb: true });
  const s = stubFortress(9, { d: 1, zS: 0, w: 64 }); s.id = 'lf';
  const rec = recordOf(77, ['lf', 'lf2']);
  await slots.writeSlot(s.id, await saveBlob(s), slots.cardOf(s, { city: 77, district: 0 }), { city: rec });
  assert.ok(ls.getItem(CS.cityLocalKey(77)));
  assert.deepEqual(await CS.readCity(77), rec);
});
