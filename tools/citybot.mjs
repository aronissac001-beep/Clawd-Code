// The city bot (EMBERCROWN-CITY.md 4, 11, 12.8; step C7.9; owner J): a 3-district city soak with a switch every few days.
//
//   node tools/citybot.mjs [--wseed=1] [--days=300] [--every=5] [--write-fixture] [--out=tools/out/c7-city.json]
//   node tools/citybot.mjs --check-fixture            (the v6-c7-city3 fixture: import on a fresh profile, continue 2 days)
//
// The city: a hold founded in world --wseed (the history built) on an open region near the middle, grown to 24 people
// with a stockpile by the Hearth, then two districts founded on 4-adjacent regions (setup.js foundDistrict, 6 people
// and goods each) joined by tracks, with standing flows between them. All saves go through the game's own store
// (save/slots.js on an in-memory IndexedDB with the real v4 schema): each district's slots, pristine and dawn copies,
// the city record in the same transaction as the live district's slot, the realm record once.
// The soak: --days game days on one clock. The live district runs the full sim; at each dawn its meals are topped up to
// 3 days and its living to 4 with generated arrivals (the C2 soak's relief: the bot measures the city, not farming or
// defence), its day goes into the record (switch.js liveDawn) and it is
// committed and saved with the record, as the game's dawn does. Every --every days the bot goes to the next district
// as "Go there" does (beginSwitch, slot + record write, load the target's newest slot, finishSwitch, write), with a cart
// of goods pushed through the outbox first. After every switch: zero drift (the district's counted stock equals its
// record, its living people equal its count, nothing loose, and the city's goods equal start + the record's made-less-
// used balance). Every 30 days a "Continue": the record and the live district are read back from the store and
// resumed (resumeLive), and the city hash must not move. At the end the city grows to 6 districts and the store is
// measured against the 2 MB budget (EMBERCROWN-CITY.md 11: 6 slot blobs + 6 pristines + the city and realm records).
// --write-fixture: at the end of the soak (3 districts) the city is exported as the game exports it (slots.exportBlob:
// the live district, the bundle of the other two, the record, pristines and realm) to tools/fixtures/v6-c7-city3.ecsave
// with a sidecar; the sidecar records what a fresh-profile import continued 2 days gives (--check-fixture compares).
// Deterministic: every draw is the sim's; the only clock read is the switch timing (reported, never fed back).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (f) => process.argv.includes(f);
if (!globalThis.location) globalThis.location = { search: '?peoples=1' };

export const CITY_ROWS = Object.freeze({ days: 300, every: 5, districts: 3, people: 24, party: 6, floor: 4, idbMB: 2, switchMs: 250, continueEvery: 30, mealDays: 3 });
const FIXTURE = 'v6-c7-city3';

// ---- an in-memory IndexedDB (versions, upgrades, transactions) and localStorage, as the store tests use -------------
function fakeIdb() {
  const dbs = new Map();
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
/** Bytes held per store: { store: { key: bytes } } (a value's .bytes, else its JSON). */
function storeBytes(idb) {
  const out = {};
  for (const [, d] of idb._dbs) for (const [n, m] of d.stores) {
    const row = out[n] = {};
    for (const [k, v] of m) row[k] = v && v.bytes instanceof Uint8Array ? v.bytes.length : JSON.stringify(v ?? null).length;
  }
  return out;
}

// ---- the game's modules ----------------------------------------------------------------------------------------------
async function game() {
  const M = (p) => import(new URL(`../js/game/${p}`, import.meta.url));
  const mods = await Promise.all([M('core/setup.js'), M('core/state.js'), M('core/sim.js'), M('core/time.js'), M('save/colonysave.js'), M('save/slots.js'),
    M('save/idb.js'), M('save/citystore.js'), M('save/realmstore.js'), M('save/pristine.js'), M('save/codec.js'), M('city/record.js'), M('city/switch.js'),
    M('city/outbox.js'), M('city/flows.js'), M('work/items.js'), M('people/colonists.js'), M('core/commands.js'), M('realm/gen.js'), M('realm/query.js'),
    M('realm/districts.js'), M('city/index.js'), M('city/citytype.js'), M('colony/trade.js'), M('city/laws.js'), M('people/mood.js'), M('core/flags.js'), M('core/grid.js')]);
  const [SU, ST, SIM, TM, CS, SL, IDB, CY, RS, PR, CO, R, SW, OB, FL, IT, PC, CMD, GEN, Q, DI, CI, CT, TR, LW, MO, FLG, G] = mods;
  return { SU, ST, SIM, TM, CS, SL, IDB, CY, RS, PR, CO, R, SW, OB, FL, IT, PC, CMD, GEN, Q, DI, CI, CT, TR, LW, MO, FLG, G };
}

// s.cityId / s.districtId: the district's runtime tags (switch.js tagDistrict; not saved, not hashed). checkState does not
// know them yet (requested of A: schema.js OPTIONAL_KEYS gains 'cityId', 'districtId'); until then their two messages are
// not counted as errors here.
const RUNTIME_TAGS = new Set(['root.cityId not in schema', 'root.districtId not in schema']);
const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;

/** A fresh device: an empty IndexedDB at the game's version and an empty localStorage. */
async function device(X) {
  await X.IDB.closeDb();
  const idb = fakeIdb();
  X.IDB.setIdbFactory(idb);
  X.SL.setBackends({ localStorage: fakeStorage(), clock: () => 1_700_000_000_000, resetIdb: true });
  X.CS.forgetPristine();
  return idb;
}

/** A new hold as the game makes one (main.js newColony) once the C flags are on. */
function newHold(X, opts) {
  const s = X.SU.foundColony(opts);
  if (X.FLG.ARRIVALS) { s.st.v = 2; if (s.realm) s.realm.tv = 2; }
  if (X.FLG.SCALE2) s.rules = 2;
  if (X.FLG.POLITY) X.CI.ensurePolity(s);
  if (X.FLG.ERAS2) { X.TR.ensureTreasury(s); if (X.FLG.POLITY) X.LW.ensureCodes(s); X.MO.ensureReach(s); }
  if (X.FLG.CITYTYPE) X.CT.ensureCity(s);
  withPristine(X, s);
  return s;
}
function withPristine(X, s) {
  if ((s.d || 1) > 1 && !X.PR.pristineOf(s)) X.PR.attachPristine(s, X.PR.buildPristine(s, { worldKind: X.CO.WORLD_KIND.NATIVE, genVersion: s.genVersion | 0 }));
  return s;
}

/** A stockpile of 6 x 6 by the Hearth (room for what the abstract days make) (the first free ring); its tiles. */
function stockpile(X, s) {
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0;
  for (let r = 4; r < 30; r++) for (const [dx, dy] of [[r, 0], [-r - 5, 0], [0, r], [0, -r - 5]]) {
    const x0 = hb.x + dx, y0 = hb.y + dy;
    const ok = X.CMD.applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0, y0, x1: x0 + 5, y1: y0 + 5, z }, preset: 'all' });
    if (ok.ok) {
      const id = ok.zoneId ?? s.zones[s.zones.length - 1].id, tiles = [];
      for (let y = y0; y <= y0 + 5; y++) for (let x = x0; x <= x0 + 5; x++) if (X.G.inB(x, y) && s.L.zone[X.G.idx(x, y, z)] === id) tiles.push([x, y, z]);
      if (tiles.length) return tiles;
    }
  }
  return [[hb.x, hb.y + 3, z]];
}
/** Free walkable tiles in rings around the Hearth (as tools/lib/populate.mjs sets people down). */
function spotsOf(X, s) {
  const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), z = hb.z | 0, spots = [];
  for (let rr = 2; spots.length < 40 && rr < 18; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!X.G.inB(x, y, z)) continue;
    const i = X.G.idx(x, y, z); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y, z]);
  }
  return spots.length ? spots : [[hb.x, hb.y + 3, z]];
}
/** Generated arrivals set down by the Hearth until `n` are living (the soak's relief, as the C2 soak's). Returns how many. */
function addPeople(X, s, n) {
  const spots = spotsOf(X, s);
  let k = 0;
  while (s.col.filter(alive).length < n) { const p = spots[k % spots.length]; const c = X.PC.generateColonist(s, {}); X.PC.spawnColonist(s, c, p[0], p[1], p[2]); k++; }
  return k;
}
const countOf = (X, s, k) => { let n = 0; X.IT.forEachItem(s, (it) => { if (it.k === k && !it.f) n += it.n | 0; }); return n; };
/** Meals up to `days` days for the living, in stacks of 50 on the district's stockpile. Returns meals laid. */
function topUp(X, s, tiles, days) {
  const want = days * s.col.filter(alive).length - countOf(X, s, 'meal');
  for (let m = 0; m < Math.ceil(Math.max(0, want) / 50); m++) { const p = tiles[m % tiles.length]; X.IT.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: p[2] }); }
  return Math.max(0, want);
}

/** The home region: embarkable, no site, the most open 4-adjacent regions (>= 3), nearest the middle. */
function pickHome(X, realm) {
  const n = realm.n, c = (n >> 1) * n + (n >> 1), sites = realm.fields.site;
  const order = [...Array(n * n).keys()].sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b);
  for (const i of order) {
    const rx = i % n, ry = (i / n) | 0;
    if (!X.Q.isEmbarkable(realm, i) || sites[i]) continue;
    const open = X.DI.ADJ4.filter(([dx, dy]) => X.Q.inside(realm, rx + dx, ry + dy) && X.Q.isEmbarkable(realm, X.Q.idx(realm, rx + dx, ry + dy)) && !sites[X.Q.idx(realm, rx + dx, ry + dy)]);
    if (open.length >= 3) return [rx, ry];
  }
  return null;
}

/** Drift of the live district against its record, and of the city's goods against start + balance: [] when none. */
function driftOf(X, rec, s, start, sum, ledgerOnly = false) {
  const d = X.R.districtOf(rec, rec.live), have = ledgerOnly ? {} : X.IT.rebuildStock(s), bad = [];
  if (!ledgerOnly) {
    for (const k of [...new Set([...Object.keys(have), ...Object.keys(d.stock)])].sort()) if ((have[k] || 0) !== (d.stock[k] || 0)) bad.push(`stock ${k} ${have[k] || 0}/${d.stock[k] || 0}`);
    const pop = s.col.filter(alive).length;
    if (pop !== d.pop) bad.push(`people ${pop}/${d.pop}`);
    if (sum && sum.loose) bad.push(`loose ${sum.loose}`);
  }
  const g = X.R.cityGoods(rec);
  for (const k of [...new Set([...Object.keys(g), ...Object.keys(start), ...Object.keys(rec.bal)])].sort()) if ((g[k] || 0) !== (start[k] || 0) + (rec.bal[k] || 0)) bad.push(`ledger ${k} ${g[k] || 0}/${(start[k] || 0) + (rec.bal[k] || 0)}`);
  return bad;
}

/**
 * The needs clock after a switch: rules 2 steps each colonist's needs from the tick in s.colony.needs2.at (needs.js
 * needsSystem), so a district that comes back days later (reconcile moves s.tick to the city's) must have those ticks
 * caught up, or its first step runs every abstract day's fall at once (food to 0: the district starves in a day).
 * Returns how many living colonists had a needs tick more than a day old; the bot then catches them up itself (as
 * reconcile should: requested of M) so the soak goes on measuring the city.
 */
function staleNeeds(X, s) {
  const at = s.colony && s.colony.needs2 && s.colony.needs2.at;
  if (!at) return 0;
  let n = 0;
  for (const c of s.col) { const m = alive(c) && at[c.id]; if (m && s.tick - Math.min(m[0], m[2]) > X.TM.TICKS_PER_DAY) n++; }
  if (n) s.colony.needs2.at = {};
  return n;
}
/** Write the live district with its record (the game's save: commit, slot + record in one transaction). */
async function saveLive(X, rec, s) {
  X.SW.commitCity(rec, s);
  await X.SL.ensurePristineStored(s);
  return X.SL.writeSlot(s.id, await X.CS.saveBlob(s), X.SL.cardOf(s), { city: rec });
}
/** A district's newest slot, loaded as main.js continueColony loads it. */
async function loadDistrict(X, id, realm) {
  const slots = await X.SL.readSlots(id);
  for (const slot of slots) {
    try { const s = await X.CS.loadBlob(slot.bytes, { pristine: X.SL.pristineResolver(id) }); s.id = id; if (realm) s.rt.realm = realm; return s; } catch (_) { /* the older one */ }
  }
  throw new Error(`district ${id} could not be loaded`);
}

// ---- the soak --------------------------------------------------------------------------------------------------------
export async function citySoak({ wseed = 1, days = CITY_ROWS.days, every = CITY_ROWS.every, writeFixture = false, log = () => {} } = {}) {
  const X = await game();
  X.SU.installSim({ stage: '2' });
  const idb = await device(X);
  const t00 = performance.now();
  const realm = X.GEN.buildRealm({ seed: wseed }, { history: true });
  await X.RS.writeRealm(realm);
  const home = pickHome(X, realm);
  if (!home) return { failed: `world ${wseed}: no open region with 3 open sides` };
  const [hx, hy] = home;
  let s = newHold(X, { seed: `city-${wseed}`, name: 'Emberwick', realm, rx: hx, ry: hy, d: 20, id: 'cityhome' });
  s.rt.realm = realm;
  const tiles = { cityhome: stockpile(X, s) };
  addPeople(X, s, CITY_ROWS.people);
  for (const [x, y, z] of tiles.cityhome.slice(0, 4)) X.IT.spawn(s, 'wood', null, 0, 30, x, y, { z });
  topUp(X, s, tiles.cityhome, CITY_ROWS.mealDays * 2);
  // two districts, 6 people and goods each, on open 4-adjacent regions
  let rec = null;
  for (let k = 0; k < CITY_ROWS.districts - 1; k++) {
    const regions = X.DI.foundableRegions(realm, s.realm, X.DI.cityRegions(rec, s.realm), { max: 6 });
    if (!regions.length) return { failed: `world ${wseed}: no region to found district ${k + 2} on` };
    const ids = s.col.filter(alive).map((c) => c.id).sort((a, b) => b - a).slice(0, CITY_ROWS.party);
    const r = X.SU.foundDistrict(s, { realm, rx: regions[0].rx, ry: regions[0].ry, ids, goods: { meal: 60, wood: 30 }, rec, max: 6, cityId: 0x0c7c17, id: `cityd${k + 2}` });
    rec = r.rec;
    withPristine(X, r.s2);
    r.s2.rt.realm = realm;
    tiles[r.s2.id] = stockpile(X, r.s2);
    topUp(X, r.s2, tiles[r.s2.id], CITY_ROWS.mealDays);
    await X.SL.ensurePristineStored(r.s2);
    // the new district's first save: its slot (abstract; the record rides with the live district's write)
    await X.SL.writeSlot(r.s2.id, await X.CS.saveBlob(r.s2), X.SL.cardOf(r.s2), {});
  }
  X.SW.setLiveCity(rec);
  // standing flows: wood from the home district, meals from district 2 (each by its track)
  X.R.setFlow(rec, 1, 2, 'wood', 3);
  X.R.setFlow(rec, 2, 3, 'meal', 4);
  X.SW.resumeLive(rec, s);
  // the new districts' records come from their own first state (captured by foundDistrict); the record is consistent now
  await saveLive(X, rec, s);
  const start = X.R.cityGoods(rec); for (const k of Object.keys(rec.bal)) start[k] = (start[k] || 0) - rec.bal[k];
  const startDrift = driftOf(X, rec, s, start, null, true);   // the live district's own counts are captured when it leaves
  const out = { wseed, home, districts: rec.districts.map((d) => ({ id: d.id, rx: d.rx, ry: d.ry, pop: d.pop })), switches: 0, times: [], compute: [], drift: [], continues: 0, continueFaults: [], staleNeeds: [], arrived: 0, carts: 0, errors: [], laid: 0, series: [] };
  if (startDrift.length) out.drift.push(`day 0: ${startDrift.slice(0, 4).join(', ')}`);
  const T = X.TM.TICKS_PER_DAY, DAWN = 6 * X.TM.TICKS_PER_HOUR, log0 = [];
  const order = rec.districts.map((d) => d.id);
  for (let day = 1; day <= days; day++) {
    // one day of the live district; at dawn the game's dawn: meals, the day's history, commit and save
    const end = s.tick + T;
    while (s.tick < end) {
      const t0 = s.tick;
      X.SIM.tick(s);
      if (s.tick === t0) break;   // a fallen district's clock stops
      if (s.tick % T === DAWN) {
        out.arrived += addPeople(X, s, CITY_ROWS.floor);
        out.laid += topUp(X, s, tiles[s.id], CITY_ROWS.mealDays);
        X.SW.liveDawn(rec, s);
        await saveLive(X, rec, s);
      }
    }
    if (s.tick < end) { out.errors.push(`day ${day}: district ${rec.live} fell (its clock stopped)`); break; }
    if (process.env.CITYBOT_TRACE) log(`citybot trace: day ${day} live ${rec.live} people ${s.col.filter(alive).length} items ${s.items.filter(Boolean).length} ${((performance.now() - t00) / 1000).toFixed(1)} s deaths ${JSON.stringify((s.chron || []).filter((x) => x[1] === 'death').map((x) => x[3].cause))}`);
    if (day % 30 === 0 || day === days) {
      const e = X.ST.checkState(s).filter((m) => !RUNTIME_TAGS.has(m));
      if (e.length) out.errors.push(`day ${day} district ${rec.live}: ${e.slice(0, 3).join('; ')}`);
      out.series.push({ day, live: rec.live, pops: rec.districts.map((d) => (d.id === rec.live ? s.col.filter(alive).length : d.pop)), carts: rec.carts.length, ledger: rec.ledger.length });
      log(`citybot: day ${day}, live ${rec.live}, people ${out.series[out.series.length - 1].pops.join('/')}, ${out.switches} switches, ${((performance.now() - t00) / 60000).toFixed(1)} min`);
    }
    // "Continue" every 30 days: the record and the live district read back from the store; the city hash holds
    if (day % CITY_ROWS.continueEvery === 0) {
      await saveLive(X, rec, s);
      const before = X.SW.cityHashOf(rec, s);
      const rec2 = await X.CY.resolveCity(rec.cityId, X.SL.listDistricts(rec.cityId).map((c) => c.id), X.SL.readDawn);
      const s2 = await loadDistrict(X, s.id, realm);
      X.SW.resumeLive(rec2, s2, rec.live);
      { const n = staleNeeds(X, s2); if (n) out.staleNeeds.push(`day ${day} Continue: ${n} people`); }
      const after = X.SW.cityHashOf(rec2, s2);
      out.continues++;
      if (after !== before) out.continueFaults.push(`day ${day}: ${before} -> ${after}`);
      rec = rec2; s = s2; X.SW.setLiveCity(rec);
    }
    if (day % every === 0 && day < days) {
      // a cart through the outbox (2 units off a stockpile stack, to the next district), then "Go there"
      const to = order[(order.indexOf(rec.live) + 1) % order.length];
      let it = null; X.IT.forEachItem(s, (x) => { if (!it && x.n >= 2 && !x.f && x.k !== 'meal' && X.IT.inStockpile(s, X.IT.stackTile(x))) it = x; });
      if (it) { const b = X.IT.take(s, it.id, 2); if (b) { X.OB.pushGoods(s, to, b.k, b.n); out.carts++; } }
      const t0 = performance.now();
      const { from } = X.SW.beginSwitch(rec, s, to, log0);
      const c0 = performance.now();
      const bytes = await X.CS.saveBlob(s);
      const c1 = performance.now();
      await X.SL.writeSlot(s.id, bytes, X.SL.cardOf(s), { city: rec });
      const target = X.R.districtOf(rec, to);
      const c2 = performance.now();
      const s2 = await loadDistrict(X, target.slot, realm);
      const c3 = performance.now();
      const sum = X.SW.finishSwitch(rec, s2);
      const stale = staleNeeds(X, s2);
      if (stale) out.staleNeeds.push(`day ${day} to ${to}: ${stale} people`);
      const c4 = performance.now();
      await X.SL.writeSlot(s2.id, await X.CS.saveBlob(s2), X.SL.cardOf(s2), { city: rec });
      out.times.push(performance.now() - t0);
      out.compute.push((c0 - t0) + (c1 - c0) + (c3 - c2) + (c4 - c3));
      out.switches++;
      s = s2;
      const bad = driftOf(X, rec, s, start, sum);
      if (bad.length) out.drift.push(`day ${day} ${from}->${to}: ${bad.slice(0, 4).join(', ')}`);
    }
  }
  await saveLive(X, rec, s);
  const finalDrift = driftOf(X, rec, s, start, null, true);
  if (finalDrift.length) out.drift.push(`end: ${finalDrift.slice(0, 4).join(', ')}`);
  out.cityHash = X.SW.cityHashOf(rec, s);
  out.tick = s.tick;
  out.pops = rec.districts.map((d) => (d.id === rec.live ? s.col.filter(alive).length : d.pop));
  out.ledgerTail = rec.ledger.slice(-6);
  // the 3-district city exported as the game exports it (the fixture, written after the measure below)
  const exported = writeFixture ? (await X.SL.exportBlob(s.id)).bytes : null;
  // six districts: three more founded from the live one, every district saved with the record; the store measured
  addPeople(X, s, 4 * 3 + 2);
  while (rec.districts.length < 6) {
    const regions = X.DI.foundableRegions(realm, s.realm, X.DI.cityRegions(rec, s.realm), { max: 6 });
    if (!regions.length) break;
    const ids = s.col.filter(alive).map((c) => c.id).sort((a, b) => b - a).slice(0, 4);
    const r = X.SU.foundDistrict(s, { realm, rx: regions[0].rx, ry: regions[0].ry, ids, goods: { meal: 20 }, rec, max: 6, id: `cityd${rec.districts.length + 1}` });
    withPristine(X, r.s2);
    await X.SL.ensurePristineStored(r.s2);
    await X.SL.writeSlot(r.s2.id, await X.CS.saveBlob(r.s2), X.SL.cardOf(r.s2), {});
  }
  await saveLive(X, rec, s);
  const sb = storeBytes(idb), sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const newest = {};
  for (const c of X.SL.listDistricts(rec.cityId)) newest[c.id] = (sb.slots || {})[`${c.id}:${c.newest || 'a'}`] || 0;
  out.six = {
    districts: rec.districts.length, slots: Object.keys(newest).length,
    budgetBytes: sum(newest) + sum(sb.pristine) + sum(sb.city) + sum(sb.realm),
    parts: { blobs: sum(newest), pristine: sum(sb.pristine), city: sum(sb.city), realm: sum(sb.realm) },
    storeBytes: Object.values(sb).reduce((a, o) => a + sum(o), 0),
    stores: Object.fromEntries(Object.entries(sb).map(([n, o]) => [n, sum(o)])),
  };
  if (exported) {
    writeFileSync(join(ROOT, 'tools/fixtures', `${FIXTURE}.ecsave`), exported);
    const cont = await continueCityFixture(X, exported);
    let commit = 'unknown', dirty = false;
    try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); dirty = !!spawnSync('git', ['-C', ROOT, 'status', '--porcelain'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
    const side = { file: `${FIXTURE}.ecsave`, what: `The C7.9 city soak's city (EMBERCROWN-CITY.md 10.4): 3 districts (128 x 128 x 20 each) of world ${wseed}, founded with 24 people, ${days} game days with a switch every ${every} days, exported as the game exports a city (the live district, the bundle of the other two, the city record, pristines and the realm record).`,
      made: `node tools/citybot.mjs --wseed=${wseed} --days=${days} --every=${every} --write-fixture`, commit, dirty, bytes: exported.length, stateVersion: 6, tick: out.tick, cityHashAtSave: out.cityHash,
      continue: cont };
    writeFileSync(join(ROOT, 'tools/fixtures', `${FIXTURE}.json`), JSON.stringify(side, null, 1) + '\n');
    out.fixture = { file: `tools/fixtures/${FIXTURE}.ecsave`, bytes: exported.length, continue: cont };
  }
  out.ms = performance.now() - t00;
  return out;
}

/** The fixture on a fresh profile: imported (slots.importBlob), its live district opened as Continue opens it (the record
 *  resolved, resumeLive), continued 2 game days with the game's dawn, saved and read back. */
async function continueCityFixture(X, bytes) {
  X.SU.installSim({ stage: '2' });
  await device(X);
  const liveId = await X.SL.importBlob(bytes);
  const card = X.SL.listCards().find((c) => c.id === liveId);
  const rec = await X.CY.resolveCity(card.city, X.SL.listDistricts(card.city).map((c) => c.id), X.SL.readDawn);
  const s = await loadDistrict(X, liveId, null);
  X.SW.resumeLive(rec, s, card.district | 0);
  const opened = X.SW.cityHashOf(rec, s);
  const T = X.TM.TICKS_PER_DAY, DAWN = 6 * X.TM.TICKS_PER_HOUR, end = s.tick + 2 * T;
  const hashes = {};
  while (s.tick < end) { X.SIM.tick(s); if (s.tick % T === DAWN) { X.SW.liveDawn(rec, s); X.SW.commitCity(rec, s); } }
  X.SW.commitCity(rec, s);
  hashes.day2 = X.SW.cityHashOf(rec, s);
  const back = await X.CS.loadBlob(await X.CS.saveBlob(s), { pristine: X.SL.pristineResolver(liveId) });
  back.id = s.id;
  const reload = X.ST.stateHash(back) === X.ST.stateHash(s);
  const others = [];
  for (const d of rec.districts) if (d.id !== rec.live) { const o = await loadDistrict(X, d.slot, null); others.push({ id: d.id, hash: X.ST.stateHash(o) }); }
  const errs = X.ST.checkState(s).filter((m) => !RUNTIME_TAGS.has(m));
  return { districts: rec.districts.length, live: rec.live, opened, day2: hashes.day2, reload, valid: errs.length === 0, others };
}

export async function checkFixture() {
  const f = join(ROOT, 'tools/fixtures', `${FIXTURE}.ecsave`), sf = join(ROOT, 'tools/fixtures', `${FIXTURE}.json`);
  if (!existsSync(f) || !existsSync(sf)) return { ok: false, detail: `${FIXTURE} missing (node tools/citybot.mjs --write-fixture)` };
  const X = await game();
  const want = JSON.parse(readFileSync(sf, 'utf8')).continue;
  const got = await continueCityFixture(X, new Uint8Array(readFileSync(f)));
  const bad = [];
  if (got.districts !== 3) bad.push(`${got.districts} districts`);
  if (!got.valid) bad.push('state invalid');
  if (got.reload !== true) bad.push('a reload changes the hash');
  if (got.opened !== want.opened) bad.push(`opened ${got.opened} (sidecar ${want.opened})`);
  if (got.day2 !== want.day2) bad.push(`day 2 ${got.day2} (sidecar ${want.day2})`);
  return { ok: !bad.length, detail: bad.length ? bad.join('; ') : `3 districts, live ${got.live}, opened ${got.opened}, day 2 ${got.day2}, reload same`, got };
}

const median = (v) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[(a.length - 1) >> 1] : null; };
const p90 = (v) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.9))] : null; };
export function cityRows(r, { days = CITY_ROWS.days } = {}) {
  if (r.failed) return [{ name: 'runs', ok: false, detail: r.failed }];
  const mb = r.six.budgetBytes / (1024 * 1024);
  return [
    { name: 'runs clean, the state valid every 30 days', ok: !r.errors.length, detail: r.errors.length ? r.errors.slice(0, 3).join(' | ') : `${r.series.length} checks, ${r.pops.join('/')} people at the end` },
    { name: `no drift after any of ${r.switches} switches (stock, people, city goods = start + balance)`, ok: !r.drift.length && r.switches >= Math.floor((days - 1) / CITY_ROWS.every), detail: r.drift.length ? r.drift.slice(0, 3).join(' | ') : `${r.switches} switches, ${r.carts} outbox carts, 0 drift` },
    { name: `Continue every ${CITY_ROWS.continueEvery} days keeps the city hash`, ok: !r.continueFaults.length && r.continues > 0, detail: r.continueFaults.length ? r.continueFaults.slice(0, 3).join(' | ') : `${r.continues} reloads, city ${r.cityHash}` },
    { name: 'a district that comes back has its needs clock caught up (reconcile; else it starves in a day)', ok: !r.staleNeeds.length, detail: r.staleNeeds.length ? `${r.staleNeeds.length} of ${r.switches} switches left needs ticks days old (the bot caught them up): ${r.staleNeeds.slice(0, 3).join(' | ')}` : `${r.switches} switches, 0 stale` },
    // EMBERCROWN-CITY.md 11 (C7.3): the switch is save + load + reconcile; the store's writes (here an in-memory IndexedDB
    // whose every request waits a timer turn) are reported beside it, not gated
    { name: `switch < ${CITY_ROWS.switchMs} ms desktop (warm median of save + load + reconcile)`, ok: median(r.compute) < CITY_ROWS.switchMs, detail: `median ${median(r.compute)?.toFixed(0)} ms, p90 ${p90(r.compute)?.toFixed(0)}, max ${Math.max(...r.compute).toFixed(0)}; with the two store writes: median ${median(r.times)?.toFixed(0)} ms, p90 ${p90(r.times)?.toFixed(0)}` },
    { name: `IndexedDB <= ${CITY_ROWS.idbMB} MB at 6 districts (6 slot blobs + 6 pristines + city + realm)`, ok: r.six.districts === 6 && mb <= CITY_ROWS.idbMB, detail: `${r.six.districts} districts: ${mb.toFixed(2)} MB (blobs ${(r.six.parts.blobs / 1024).toFixed(0)} KB, pristines ${(r.six.parts.pristine / 1024).toFixed(0)} KB, city ${(r.six.parts.city / 1024).toFixed(1)} KB, realm ${(r.six.parts.realm / 1024).toFixed(0)} KB); the whole store ${(r.six.storeBytes / 1048576).toFixed(2)} MB` },
  ];
}

async function main() {
  if (has('--check-fixture')) {
    const r = await checkFixture();
    console.log(`citybot fixture ${FIXTURE}: ${r.ok ? 'PASS' : 'FAIL'} ${r.detail}`);
    if (!r.ok) process.exitCode = 1;
    return;
  }
  const days = +arg('days', String(CITY_ROWS.days)), every = +arg('every', String(CITY_ROWS.every)), wseed = +arg('wseed', '1');
  const r = await citySoak({ wseed, days, every, writeFixture: has('--write-fixture'), log: (l) => console.error(l) });
  const rows = cityRows(r, { days });
  console.log(`City bot: 3 districts of world ${wseed} x ${days} days, a switch every ${every} days`);
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail}`);
  if (r.fixture) console.log(`  fixture ${r.fixture.file}: ${(r.fixture.bytes / 1024).toFixed(0)} KB; import + 2 days ${JSON.stringify(r.fixture.continue)}`);
  const outF = resolve(ROOT, arg('out', 'tools/out/c7-city.json'));
  mkdirSync(dirname(outF), { recursive: true });
  const { times, compute, ...rest } = r;
  writeFileSync(outF, JSON.stringify({ what: 'C7.9: the city bot (EMBERCROWN-CITY.md 12.8)', date: new Date().toISOString().slice(0, 10), rows: CITY_ROWS, days, every, checks: rows, result: { ...rest, switchMs: { median: median(times || []), p90: p90(times || []), compute: median(compute || []) } } }, null, 1) + '\n');
  const pass = rows.every((x) => x.ok);
  console.log(`citybot [${days} days, ${((r.ms || 0) / 60000).toFixed(1)} min]: ${rows.filter((x) => x.ok).length}/${rows.length} rows hold - ${pass ? 'PASS' : 'FAIL'}`);
  if (!pass) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
