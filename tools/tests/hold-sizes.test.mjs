// C2.7 (EMBERCROWN-CITY.md 3.1, H9): the Large (160 x 160 x 20) and Huge (192 x 192 x 20) holds, founded in steps.
// Oracle: the 2.2 guarantees pass at 160 and 192 for 12 biomes x 10 seeds (real regions of Standard realms 1-8);
// Standard (and Small) worlds hash exactly as before the chunking (pinned from 7c0557f); the chunked founding gives the
// same colony as foundColony, hash for hash; no generation step (one frame at most) over 50 ms desktop; the whole
// chunked founding over frames within the C2.0 rows (Large <= 1 s, Huge <= 1.5 s).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, stateHash, checkState } from '../../js/game/core/state.js';
import { installSim, foundColony, foundColonyChunked, HOLD_SIZES, sizeOfHold } from '../../js/game/core/setup.js';
import { foundColonyAsync } from '../../js/ui/regioncard.js';
import { TER, PLANE, setMapSize } from '../../js/game/core/grid.js';
import * as GRID from '../../js/game/core/grid.js';
import { tick } from '../../js/game/core/sim.js';
import { generateWorld3, generateWorld3Chunked, checkGuarantees } from '../../js/game/world/mapgen3.js';
import { rtEqual } from '../../js/game/core/rtcontract.js';
import { HOLD_SIZE_ROWS } from '../../js/data/worldgen.js';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { regionOpts, holdSeed } from '../../js/game/realm/region.js';

installSim({ stage: '3' });
const BIOMES = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);
const FRAME_MAX = 50;
const shaped = (seed, w, d = 20) => createColony(seed, { w, h: w, d, zS: 14, terrain: TER.AIR });

const realms = [], picks = {};
{
  const all = Object.fromEntries(BIOMES.map((b) => [b, []]));
  for (let ws = 1; ws <= 8; ws++) {
    const realm = buildRealm({ seed: ws });
    realms.push(realm);
    for (let i = 0; i < realm.n * realm.n; i++) {
      if (!(realm.fields.flow[i] & 0x80)) continue;
      all[REALM_BIOMES[realm.fields.biome[i]].id].push([ws - 1, i % realm.n, (i / realm.n) | 0]);
    }
  }
  for (const b of BIOMES) { const L = all[b]; picks[b] = []; for (let j = 0; j < 10 && L.length; j++) picks[b].push(L[Math.floor((j * L.length) / 10)]); }
}

/** generateWorld3Chunked to the end: { info, maxMs, steps, ms (per step) }. */
function chunked(s, opts) {
  const job = generateWorld3Chunked(s, opts), ms = [];
  let r;
  do { const t0 = performance.now(); r = job.step(); ms.push(performance.now() - t0); } while (!r.done);
  return { info: r.info, maxMs: Math.max(...ms), steps: ms.length, ms };
}

test('the shapes: Large 160 x 160 x 20, Huge 192 x 192 x 20; the rows', () => {
  assert.deepEqual({ ...HOLD_SIZES.large }, { w: 160, d: 20, zS: 14 });
  assert.deepEqual({ ...HOLD_SIZES.huge }, { w: 192, d: 20, zS: 14 });
  assert.deepEqual({ ...HOLD_SIZES.standard }, { w: 128, d: 20, zS: 14 });
  assert.equal(sizeOfHold({ w: 160, h: 160, d: 20, zS: 14 }), 'large');
  assert.equal(sizeOfHold({ w: 192, h: 192, d: 20, zS: 14 }), 'huge');
  assert.deepEqual(HOLD_SIZE_ROWS.map((r) => r.id), ['small', 'standard', 'large', 'huge']);
  for (const r of HOLD_SIZE_ROWS) {
    assert.ok(r.w * r.w * r.d < GRID.INDEX_SPAN, `${r.id} under INDEX_SPAN`);
    assert.ok(Math.abs(r.mb - (r.w * r.w * r.d * 38.4) / 1e6) < 1.2, `${r.id}: ${r.mb} MB is the typed arrays of 3.1`);
  }
  assert.throws(() => foundColony({ seed: 'x', size: 'giant' }), /unknown hold size/);
});

test('Standard and Small worlds hash exactly as before the chunking (pinned from 7c0557f)', () => {
  const realm = realms[2], out = [];
  for (const [w, d] of [[128, 20], [96, 16]]) {
    for (const [rx, ry] of [[39, 10], [41, 13]]) { const s = shaped(holdSeed(realm, rx, ry), w, d); generateWorld3(s, { region: regionOpts(realm, rx, ry) }); out.push(stateHash(s)); }
    for (const seed of [1, 2]) { const s = shaped(seed, w, d); generateWorld3(s); out.push(stateHash(s)); }
  }
  out.push(stateHash(foundColony({ seed: 'x', name: 'Pin', realm, rx: 39, ry: 10 })));
  // re-pinned by v0.6.2 (no Hearth at founding: the hold centre)
  assert.deepEqual(out, ['ae429aef2265481d', '3faeed73fe881285', '8c763582639230dc', 'f3227c69da89a1fb', '3531001ff0eb52e5',
    '0a4abe95ebc125ff', '77f6bb662ac39d14', 'b6f9f02e276fedec', '030bd91f4ebba86d']);
});

test('the chunked world equals generateWorld3, and its runtime equals initRuntime key by key', () => {
  const realm = realms[2];
  for (const w of [128, 192]) {
    const region = regionOpts(realm, 41, 13), seed = holdSeed(realm, 41, 13);
    const a = shaped(seed, w); generateWorld3(a, { region });
    const b = shaped(seed, w); const { steps } = chunked(b, { region });
    assert.ok(steps > 20, `${w}: ${steps} steps`);
    assert.equal(stateHash(b), stateHash(a), `${w}: chunked hash`);
    for (const k of Object.keys(a.rt)) assert.ok(rtEqual(a.rt[k], b.rt[k]), `${w}: rt.${k}`);
  }
});

for (const w of [160, 192]) {
  test(`the guarantees pass at ${w} x ${w} x 20 for 12 biomes x 10 seeds, no step over ${FRAME_MAX} ms`, () => {
    assert.equal(BIOMES.length, 12);
    let n = 0, rerolls = 0, maxMs = 0, slowWorld = 0;
    const fails = [], slow = [];
    for (const b of BIOMES) {
      assert.equal(picks[b].length, 10, `${b}: 10 regions`);
      for (const [k, rx, ry] of picks[b]) {
        const region = regionOpts(realms[k], rx, ry), seed = holdSeed(realms[k], rx, ry), s = shaped(seed, w);
        const t0 = performance.now();
        let r = chunked(s, { region });
        slowWorld = Math.max(slowWorld, performance.now() - t0);
        // a step over the frame on a loaded machine (GC, another process) is measured twice more on fresh states and
        // each step keeps its fastest run (the steps are the same, in the same order: the world is deterministic)
        if (r.maxMs > FRAME_MAX) {
          const more = [chunked(shaped(seed, w), { region }).ms, chunked(shaped(seed, w), { region }).ms];
          r = { ...r, maxMs: Math.max(...r.ms.map((v, j) => Math.min(v, ...more.map((m) => m[j])))) };
        }
        if (r.maxMs > FRAME_MAX) slow.push(`${b} (${k + 1}: ${rx}, ${ry}) ${r.maxMs.toFixed(0)} ms`);
        maxMs = Math.max(maxMs, r.maxMs);
        const info = r.info;
        if (info.fails.length) fails.push(`${b} (${k + 1}: ${rx}, ${ry}): ${info.fails.join('; ')}`);
        assert.deepEqual(checkGuarantees(s.L, info), info.fails);
        let top = 0; for (let c = 0, b0 = 15 * PLANE; c < PLANE; c++) if (s.L.terrain[b0 + c] !== TER.AIR) top++;
        assert.ok(top > 0, `${b}: the massif rises above the surface`);
        rerolls += Object.values(info.rerolls).reduce((a, x) => a + x, 0);
        n++;
      }
    }
    assert.deepEqual(fails, []);
    assert.deepEqual(slow, []);
    console.log(`# ${w}: ${n} worlds pass, ${rerolls} re-rolls, slowest step ${maxMs.toFixed(1)} ms, slowest world ${slowWorld.toFixed(0)} ms`);
  });
}

const HOUR = 600;
const run = (s, ticks) => { const t = s.tick + ticks; while (s.tick < t && s.colony.fallen !== true) tick(s); return s; };

test('foundColonyChunked founds foundColony\'s colony (Standard and Huge), and the shape between steps is the caller\'s', () => {
  const realm = realms[2];
  for (const size of ['standard', 'huge']) {
    const opts = { seed: 'x', name: 'Sizes', realm, rx: 41, ry: 13, size };
    const a = foundColony(opts);
    setMapSize(64, 64, 1, 0);
    const job = foundColonyChunked(opts);
    let r;
    do {
      r = job.step();
      if (!r.done) assert.deepEqual([GRID.W, GRID.D], [64, 1], 'the caller\'s shape between steps');
    } while (!r.done);
    const hs = HOLD_SIZES[size];
    assert.deepEqual([r.s.w, r.s.h, r.s.d, r.s.zS, GRID.W, GRID.D], [hs.w, hs.w, hs.d, hs.zS, hs.w, hs.d], `${size}: the hold's shape after`);
    assert.equal(stateHash(r.s), stateHash(a), `${size}: same colony`);
    for (const k of Object.keys(a.rt)) assert.ok(rtEqual(a.rt[k], r.s.rt[k]), `${size}: rt.${k}`);
    assert.deepEqual(checkState(r.s), []);
    if (size === 'huge') {
      assert.equal(sizeOfHold(r.s), 'huge');
      assert.ok(r.s.col.length > 0 && !!r.s.colony.centre);
      assert.equal(stateHash(run(r.s, 2 * HOUR)), stateHash(run(a, 2 * HOUR)), 'runs identically');
    }
  }
});

test('foundColonyAsync over frames: Large <= 1 s and Huge <= 1.5 s, no frame over 50 ms', async () => {
  const [k, rx, ry] = picks[BIOMES[3]][2], realm = realms[k];
  const rows = Object.fromEntries(HOLD_SIZE_ROWS.map((r) => [r.id, r]));
  let start = 0;
  const raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (fn) => setTimeout(() => { start = performance.now(); fn(); }, 0);
  try {
    const once = async (size) => {
      const frames = [];
      let p0 = 0;
      const t0 = performance.now();
      const s = await foundColonyAsync({ seed: 'y', name: 'Async', realm, rx, ry, size }, {
        onProgress: (p) => { frames.push(performance.now() - start); assert.ok(p >= p0, 'progress only grows'); p0 = p; },
      });
      return { s, frames, p0, total: performance.now() - t0, maxF: Math.max(...frames) };
    };
    for (const size of ['large', 'huge']) {
      let o = await once(size);
      // a frame over on a loaded machine (GC, another process) is measured once more
      if (o.maxF > FRAME_MAX || o.total > rows[size].foundS * 1000) o = await once(size);
      const { s, frames, p0, total, maxF } = o;
      assert.equal(sizeOfHold(s), size);
      assert.equal(p0, 1);
      console.log(`# ${size}: ${frames.length} frames, total ${total.toFixed(0)} ms, longest frame ${maxF.toFixed(1)} ms`);
      assert.ok(total <= rows[size].foundS * 1000, `${size}: ${total.toFixed(0)} ms within ${rows[size].foundS} s`);
      assert.ok(frames.length > 5, 'spread over frames');
      assert.ok(maxF <= FRAME_MAX, `${size}: longest frame ${maxF.toFixed(1)} ms`);
    }
  } finally { if (raf) globalThis.requestAnimationFrame = raf; else delete globalThis.requestAnimationFrame; }
});
