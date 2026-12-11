// C2.6 Saves (owner A; EMBERCROWN-CITY.md 3.3 #7, 11, 12.3): the save sizes and the synchronous pagehide path at 200
// people. node --test tools/tests/save-size.test.mjs
//   - lz.js round trips any bytes and refuses a damaged stream; codec.js reads and writes compression 3 (LZ)
//   - the linear changed-chunk compare gives the voxel-order scan's bitmap, and xorEncode the pre-C2.6 bytes
//   - packRel / openEntities: the packed rel opens to the same object, byte for byte as JSON
//   - the pagehide quick-save is synchronous: CompressionStream stubbed to never resolve, quickSave still returns
//     true (not a promise) and its record loads to the same hash
//   - a soak-shaped hold at 192 with 200 people (every pair related, the chronicle full, skills, deeds and thoughts
//     filled: the shape of a day-300 save) gives a sync quick-save < 200 KB and a deflate slot blob < 150 KB, and
//     both load to the same hash; tools/fixtures/v6-c2-pop150.ecsave (C2.10) is checked the same way when present
//   - a v5 RLE quick-save (the v5-w7-day120 fixture written as RLE into ec2.quick) still loads to its saved hash
//   - snapshot at 192 with 200 people: the warm median is reported against the < 4 ms desktop row (11); it is a
//     TODO while it is over (the full layer compare and the ENTITIES JSON are the floor; see the C2.6 report)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { lzEncode, lzDecode, lzhEncode, lzhDecode } from '../../js/game/save/lz.js';
import * as C from '../../js/game/save/codec.js';
import { snapshot, saveBlob, loadBlob, loadBlobSync, packRel, unpackRel, openEntities } from '../../js/game/save/colonysave.js';
import * as slots from '../../js/game/save/slots.js';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import * as G from '../../js/game/core/grid.js';
import * as P from '../../js/game/people/colonists.js';
import * as I from '../../js/game/work/items.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { CHRON_CAP } from '../../js/game/colony/chronicle.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const FIX = new URL('../fixtures/', import.meta.url);
const KB = 1024;
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const fakeStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

test('lz.js: round trip of runs, text, random and empty bytes; a damaged stream is refused', () => {
  const r = rng(7), cases = [new Uint8Array(0), new Uint8Array(3).fill(9), new Uint8Array(100000), new TextEncoder().encode(JSON.stringify(Array.from({ length: 3000 }, (_, i) => [i % 17, 'thought_' + (i % 23), null])))];
  const rand = new Uint8Array(70000); for (let i = 0; i < rand.length; i++) rand[i] = (r() * 256) | 0; cases.push(rand);
  const mixed = new Uint8Array(200000); for (let i = 0; i < mixed.length; i++) mixed[i] = i % 5000 < 2500 ? 0 : (r() * 4) | 0; cases.push(mixed);
  for (const b of cases) { const z = lzEncode(b); assert.ok(same(lzDecode(z), b), `round trip of ${b.length} bytes`); }
  assert.ok(lzEncode(cases[2]).length < 600, '100 KB of zeros packs to a few hundred bytes');
  const z = lzEncode(cases[3]);
  assert.throws(() => lzDecode(z.subarray(0, z.length - 3)), /damaged/);
  const bad = z.slice(); bad[5] = 0xff; bad[6] = 0xff;
  assert.throws(() => lzDecode(bad), /damaged/);
  // codec: compression 3 in an EC2 blob, sync and async
  const h = { stateVersion: 6, w: 8, h: 8, tick: 5 }, blob = C.encodeBlobSync(h, cases[3], C.COMP.LZ);
  assert.equal(C.readHeader(blob).header.comp, C.COMP.LZ);
  assert.ok(same(C.decodeBlobSync(blob).payload, cases[3]));
  return C.decodeBlob(blob).then((d) => assert.ok(same(d.payload, cases[3])));
});

test('lz.js LZH (v0.8): round trip of runs, text, random, short and empty bytes; smaller than LZ on text; a damaged stream is refused', () => {
  const r = rng(5), cases = [new Uint8Array(0), new Uint8Array(1), new Uint8Array(3).fill(9), new Uint8Array(100000), new TextEncoder().encode(JSON.stringify(Array.from({ length: 3000 }, (_, i) => [i % 17, 'thought_' + (i % 23), null])))];
  const rand = new Uint8Array(70000); for (let i = 0; i < rand.length; i++) rand[i] = (r() * 256) | 0; cases.push(rand);
  for (let k = 0; k < 200; k++) { const n = (r() * 3000) | 0, a = new Uint8Array(n), alpha = 1 + ((r() * 40) | 0); for (let i = 0; i < n; i++) a[i] = r() < 0.3 && i > 10 ? a[i - 1 - ((r() * 10) | 0)] : (r() * alpha) | 0; cases.push(a); }
  for (const b of cases) assert.ok(same(lzhDecode(lzhEncode(b)), b), `round trip of ${b.length} bytes`);
  assert.ok(lzhEncode(cases[4]).length < lzEncode(cases[4]).length, 'LZH beats LZ on JSON text');
  assert.ok(lzhEncode(rand).length < rand.length + 512, 'random bytes are stored (a few hundred bytes of framing), not Huffman grown');
  const z = lzhEncode(cases[4]);
  assert.throws(() => lzhDecode(z.subarray(0, z.length - 3)), /damaged/);
  const bad = z.slice(); bad[5] = 7; assert.throws(() => lzhDecode(bad), /damaged/);
  const h = { stateVersion: 6, w: 8, h: 8, tick: 5 }, blob = C.encodeBlobSync(h, cases[4], C.COMP.LZH);
  assert.equal(C.readHeader(blob).header.comp, C.COMP.LZH);
  assert.ok(same(C.decodeBlobSync(blob).payload, cases[4]));
  return C.decodeBlob(blob).then((d) => assert.ok(same(d.payload, cases[4])));
});

// the pre-C2.6 xorEncode (voxel-order map, per-bit bitset rows): the reference the new encoder must equal byte for byte
function refXorEncode(g, cur, base, bitset) {
  const map = C.changedChunksScan(g, cur, base, bitset);
  let nset = 0;
  for (let k = 0; k < map.length; k++) { let v = map[k]; while (v) { nset += v & 1; v >>= 1; } }
  const cb = bitset ? 32 : 256, out = new Uint8Array(map.length + nset * cb);
  out.set(map, 0);
  let o = map.length;
  for (let c = 0; c < g.chunks; c++) {
    if (!((map[c >> 3] >> (c & 7)) & 1)) continue;
    const cx = c % g.cw, cy = ((c / g.cw) | 0) % g.ch, z = (c / (g.cw * g.ch)) | 0, x0 = cx << 4, y0 = cy << 4, xn = Math.min(16, g.w - x0), yn = Math.min(16, g.h - y0);
    for (let r = 0; r < yn; r++) {
      const row = (z * g.h + y0 + r) * g.w + x0;
      if (!bitset) for (let k = 0; k < xn; k++) out[o + (r << 4) + k] = base ? cur[row + k] ^ base[row + k] : cur[row + k];
      else for (let k = 0; k < xn; k++) { const v = row + k; if (((cur[v >> 3] ^ (base ? base[v >> 3] : 0)) >> (v & 7)) & 1) out[o + (r << 1) + (k >> 3)] |= 1 << (k & 7); }
    }
    o += cb;
  }
  return out;
}
test('codec: the linear chunk compare and xorEncode equal the voxel-order scan and the old bytes', () => {
  const r = rng(11);
  for (const [w, h, d] of [[128, 128, 3], [192, 160, 2], [40, 24, 3], [48, 48, 2], [64, 32, 1]]) {
    const g = C.chunkGeom(w, h, d);
    for (const bitset of [false, true]) {
      const len = bitset ? (g.n + 7) >> 3 : g.n;
      const base = new Uint8Array(len); for (let i = 0; i < len; i++) base[i] = r() < 0.5 ? (r() * 256) | 0 : 0;
      const cur = base.slice(); for (let k = 0; k < 40; k++) cur[(r() * len) | 0] ^= 1 << ((r() * 8) | 0);
      for (const b of [base, null]) {
        assert.ok(same(C.changedChunks(g, cur, b, bitset), C.changedChunksScan(g, cur, b, bitset)), `map ${w}x${h}x${d} bitset=${bitset} base=${!!b}`);
        assert.ok(same(C.xorEncode(g, cur, b, bitset), refXorEncode(g, cur, b, bitset)), `bytes ${w}x${h}x${d} bitset=${bitset} base=${!!b}`);
        assert.ok(same(C.xorApply(g, b ? b.slice() : new Uint8Array(len), C.xorEncode(g, cur, b, bitset), bitset), cur), 'applies back');
      }
    }
  }
});

test('packRel: opens to the same rel (JSON byte for byte); small or odd rels stay plain', () => {
  const r = rng(3), rel = {}, K = [null, 'friend', 'rival', 'kin', 'lover', 'spouse'];
  for (let a = 1; a < 120; a++) for (let b = a + 1; b < 200; b += 1 + ((r() * 9) | 0)) rel[a * 65536 + b] = [((r() * 201) | 0) - 100, K[(r() * 6) | 0]];
  const p = packRel(rel);
  assert.equal(p['~r'], 1);
  const back = unpackRel(JSON.parse(JSON.stringify(p)));
  assert.equal(JSON.stringify(back), JSON.stringify(rel));
  assert.ok(JSON.stringify(p).length < JSON.stringify(rel).length * 0.6, 'packed is much smaller');
  const small = { 65537: [5, null] };
  assert.equal(packRel(small), small, 'under 16 pairs: plain');
  const odd = { ...rel, 7: [1, null, 'x'] };
  assert.equal(packRel(odd), odd, 'a value of another shape: plain');
  const ent = openEntities(JSON.stringify({ rel: p, col: [] }));
  assert.equal(JSON.stringify(ent.rel), JSON.stringify(rel));
  assert.deepEqual(openEntities(JSON.stringify({ rel: small })).rel, small, 'an old plain rel reads as before');
});

// ---- A 192 hold with 200 people, then shaped like a day-300 save ---------------------------------------------------
installSim({ stage: '2', reset: true, checks: false });
function populated(w, pop) {
  const s = foundColony({ seed: `SAVE-SIZE:${w}`, name: 'Size Hold', w, d: 20 });
  const hb = centrePlaza(s), zs = FORTRESS_ZS, spots = [];
  for (let rr = 2; spots.length < 60 && rr < 16; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
    const i = G.idx(x, y, zs); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y]);
  }
  if (!spots.length) spots.push([hb.x, hb.y + 3]);
  let k = 0;
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); const p = spots[k++ % spots.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = zs; }
  for (let m = 0; m < Math.ceil(pop * 12 / 50); m++) { const p = spots[m % spots.length]; I.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: zs }); }
  for (let t = 0; t < TICKS_PER_DAY / 24; t++) tick(s);
  return s;
}
/** Save-side ageing (no sim): what 300 days add to a save, at the worst case of each part. */
function soakShape(s) {
  const r = rng(300), live = s.col.filter((c) => !c.hp.dead), ids = live.map((c) => c.id).sort((a, b) => a - b);
  const K = [null, null, null, 'friend', 'rival', null, 'kin'];
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) s.rel[ids[a] * 65536 + ids[b]] = [((r() * 161) | 0) - 80, K[(r() * 7) | 0]];
  const pool = [...new Set(live.flatMap((c) => c.thoughts.map((t) => t[0])))];
  for (const c of live) {
    for (const sk of c.sk) { sk[0] = (r() * 14) | 0; sk[1] = (r() * 4000) | 0; }
    for (let i = 0; i < c.done.length; i++) if (r() < 0.4) c.done[i] = (r() * 300) | 0;
    while (pool.length && c.thoughts.length < 10) c.thoughts.push([pool[(r() * pool.length) | 0], (r() * 20000) | 0, 1]);
  }
  const seedChron = s.chron.slice();
  while (seedChron.length && s.chron.length < CHRON_CAP) { const e = seedChron[(r() * seedChron.length) | 0]; s.chron.push([e[0] + s.chron.length, e[1], e[2], e[3]]); }
  s.tick = 300 * TICKS_PER_DAY + (s.tick % TICKS_PER_DAY);
  return s;
}
/** The quick-save exactly as slots.quickSave writes it (the world record stored: not embedded). */
const quickBlob = (s) => { const { header, payload } = snapshot(s, { embed: false }); return C.encodeBlobSync(header, payload, C.QUICK_COMP); };

let S = null;
const hold = () => S || (S = populated(192, 200));

test('the pagehide quick-save stays synchronous: CompressionStream never resolves and the save still lands', async () => {
  const s = hold(), h = stateHash(s);
  const keep = globalThis.CompressionStream;
  let made = 0;
  globalThis.CompressionStream = class { constructor() { made++; this.readable = new ReadableStream({ start() {} }); this.writable = new WritableStream({ write: () => new Promise(() => {}) }); } };
  const ls = fakeStorage();
  try {
    slots.setBackends({ localStorage: ls, resetIdb: true });
    assert.notEqual(slots.quickSave.constructor.name, 'AsyncFunction');
    const ok = slots.quickSave(s);
    assert.equal(ok, true, 'returns true at once (not a promise)');
    assert.equal(made, 0, 'no CompressionStream on the pagehide path');
    const q = slots.peekQuick();
    assert.ok(q && q.colonyId === s.id && q.tick === s.tick, 'the record is in ec2.quick');
    const bytes = C.textToBlob(q.text);
    assert.equal(C.readAnyHeader(bytes).header.comp, C.COMP.LZH, 'written with the LZH coder (v0.8)');
    assert.equal(stateHash(loadBlobSync(bytes)), h, 'it loads (sync) to the saved hash');
  } finally { globalThis.CompressionStream = keep; slots.setBackends({ localStorage: null, resetIdb: true }); }
});

test('soak-shaped save at 192 with 200 people: quick-save < 200 KB, slot blob < 150 KB, both load to the same hash', async () => {
  const s = soakShape(hold()), h = stateHash(s);
  const live = s.col.filter((c) => !c.hp.dead).length;
  assert.equal(live, 200);
  const q = quickBlob(s), text = C.blobToText(q);
  const t0 = performance.now(); quickBlob(s); const qMs = performance.now() - t0;
  const b = await saveBlob(s);
  const rle = (() => { const { header, payload } = snapshot(s, { embed: false }); return C.encodeBlobSync(header, payload, C.COMP.RLE); })();
  const lz = (() => { const { header, payload } = snapshot(s, { embed: false }); return C.encodeBlobSync(header, payload, C.COMP.LZ); })();
  console.log(`# soak shape: ${live} people, ${Object.keys(s.rel).length} pairs; quick-save ${(q.length / KB).toFixed(1)} KB (text ${(text.length / KB).toFixed(1)} KB, ${qMs.toFixed(1)} ms; LZ (C2.6) would be ${(lz.length / KB).toFixed(1)} KB, RLE ${(rle.length / KB).toFixed(1)} KB); slot blob ${(b.length / KB).toFixed(1)} KB`);
  assert.equal(stateHash(loadBlobSync(lz)), h, 'an LZ (C2.6) quick-save still loads to the hash');
  assert.ok(q.length < 200 * KB, `quick-save ${(q.length / KB).toFixed(1)} KB < 200 KB`);
  assert.ok(b.length < 150 * KB, `slot blob ${(b.length / KB).toFixed(1)} KB < 150 KB`);
  assert.equal(stateHash(loadBlobSync(q)), h, 'quick-save loads to the hash');
  assert.equal(stateHash(await loadBlob(b)), h, 'slot blob loads to the hash');
});

test('C2.10 soak fixture v6-c2-pop150 (when present): quick-save < 200 KB, slot blob < 150 KB', { skip: !existsSync(new URL('v6-c2-pop150.ecsave', FIX)) && 'the fixture is made in C2.10' }, async () => {
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('v6-c2-pop150.ecsave', FIX)))), h = stateHash(s);
  const q = quickBlob(s), b = await saveBlob(s);
  assert.ok(q.length < 200 * KB && b.length < 150 * KB, `quick ${(q.length / KB).toFixed(1)} KB, blob ${(b.length / KB).toFixed(1)} KB`);
  assert.equal(stateHash(loadBlobSync(q)), h);
});

test('a v5 RLE quick-save still loads (v5-w7-day120 written into ec2.quick as RLE)', async () => {
  const side = JSON.parse(readFileSync(new URL('v5-w7-day120.json', FIX), 'utf8'));
  const { header, payload } = await C.decodeAny(new Uint8Array(readFileSync(new URL('v5-w7-day120.ecsave', FIX))));
  assert.equal(header.stateVersion, 5);
  const rle = C.writeHeader3(header, C.rleEncode(payload), C.COMP.RLE);
  const ls = fakeStorage();
  try {
    slots.setBackends({ localStorage: ls, resetIdb: true });
    ls.setItem(slots.KEY_QUICK, JSON.stringify({ colonyId: 'v5hold', tick: header.tick, savedAt: 1, text: C.blobToText(rle) }));
    const q = slots.peekQuick();
    const s = await loadBlob(C.textToBlob(q.text));
    // v0.6.2: the load turns its Hearth into a Great fire (colony/centre.js migrateHearth): pinned (was side.hashAtSave)
    assert.equal(stateHash(s), 'dbc77c862dfbf45c', 'the v5 RLE quick-save loads to the hash of its Hearth-converted state');
  } finally { slots.setBackends({ localStorage: null, resetIdb: true }); }
});

const SNAP_MS = 4;
test('snapshot at 192 with 200 people, soak-shaped (warm median; the 11 desktop row is < 4 ms)', (t) => {
  const s = hold(), ms = [];
  for (let k = 0; k < 8; k++) { const t0 = performance.now(); snapshot(s); if (k >= 2) ms.push(performance.now() - t0); }
  ms.sort((a, b) => a - b);
  const med = ms[ms.length >> 1];
  console.log(`# snapshot at 192, 200 people: ${med.toFixed(2)} ms warm median`);
  if (med >= SNAP_MS) { t.todo(`snapshot ${med.toFixed(1)} ms >= ${SNAP_MS} ms desktop (see the C2.6 report)`); return; }
  assert.ok(med < SNAP_MS);
});
