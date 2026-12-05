// W7.6 (EMBERCROWN-WORLD.md 11 item 19): the Small hold, 96 x 96 x 16 (setup.js HOLD_SIZES; mapgen3 at that shape).
// Oracle: the 2.2 guarantees pass at 96 x 96 x 16 for 12 biomes x 10 seeds (real regions of Standard realms 1-8).
// Also: foundColony({ size: 'small' }) founds that shape, deterministically, and it runs and saves; size omitted or
// 'standard' founds exactly what it did before; the preview and the regeneration fallback match the Small world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, stateHash, checkState } from '../../js/game/core/state.js';
import { installSim, foundColony, HOLD_SIZES, sizeOfHold } from '../../js/game/core/setup.js';
import { TER, PLANE, setMapSize } from '../../js/game/core/grid.js';
import { tick } from '../../js/game/core/sim.js';
import { generate3, previewSurface, regenerate3, checkGuarantees } from '../../js/game/world/mapgen3.js';
import { crc32, PRISTINE_LAYERS } from '../../js/game/save/codec.js';
import { pristineOf } from '../../js/game/save/pristine.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';
import { buildRealm } from '../../js/game/realm/gen.js';
import { regionOpts, holdSeed } from '../../js/game/realm/region.js';
import { isEmbarkable } from '../../js/game/realm/query.js';

installSim({ stage: '3' });
const SM = HOLD_SIZES.small;
const small = (seed) => createColony(seed, { w: SM.w, h: SM.w, d: SM.d, zS: SM.zS, terrain: TER.AIR });
const hashL = (L) => PRISTINE_LAYERS.map((k) => crc32(L[k]).toString(16)).join('.');
const BIOMES = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);

// 10 regions of every embarkable biome from Standard realms 1-8, spread over each biome's list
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

test('the shapes: Small is 96 x 96 x 16 at surface 14, Standard 128 x 128 x 20', () => {
  assert.deepEqual({ ...SM }, { w: 96, d: 16, zS: 14 });
  assert.deepEqual({ ...HOLD_SIZES.standard }, { w: 128, d: 20, zS: 14 });
  assert.equal(sizeOfHold({ w: 96, h: 96, d: 16, zS: 14 }), 'small');
  assert.equal(sizeOfHold({ w: 128, h: 128, d: 20, zS: 14 }), 'standard');
  assert.equal(sizeOfHold({ w: 128, h: 128 }), null);
});

test('the guarantees pass at 96 x 96 x 16 for 12 biomes x 10 seeds', () => {
  assert.equal(BIOMES.length, 12);
  let n = 0, rerolls = 0, maxMs = 0;
  const fails = [];
  for (const b of BIOMES) {
    assert.equal(picks[b].length, 10, `${b}: 10 regions`);
    for (const [k, rx, ry] of picks[b]) {
      const region = regionOpts(realms[k], rx, ry), s = small(holdSeed(realms[k], rx, ry));
      const t0 = performance.now(), info = generate3(s, { region });
      maxMs = Math.max(maxMs, performance.now() - t0);
      if (info.fails.length) fails.push(`${b} (${k + 1}: ${rx}, ${ry}): ${info.fails.join('; ')}`);
      assert.deepEqual(checkGuarantees(s.L, info), info.fails);
      let top = 0; for (let c = 0, b0 = (SM.d - 1) * PLANE; c < PLANE; c++) if (s.L.terrain[b0 + c] !== TER.AIR) top++;
      assert.ok(top > 0, `${b}: the massif rises to the level above the surface`);
      rerolls += Object.values(info.rerolls).reduce((a, x) => a + x, 0);
      n++;
    }
  }
  assert.deepEqual(fails, []);
  console.log(`# small hold: ${n} worlds pass, ${rerolls} re-rolls, slowest ${maxMs.toFixed(0)} ms`);
});

test('without a region (GEN3 v1 path) seeds 1-5 pass at the Small shape', () => {
  for (let seed = 1; seed <= 5; seed++) { const info = generate3(small(seed)); assert.deepEqual(info.fails, [], `seed ${seed}`); }
});

const realm = realms[2];
const spots = [];
for (let i = 0; i < realm.n * realm.n && spots.length < 2; i += 131) if (isEmbarkable(realm, i)) spots.push([i % realm.n, (i / realm.n) | 0]);

test('previewSurface at the Small shape equals the generated surface, and regenerate3 equals the pristine world', () => {
  const [rx, ry] = spots[0], region = regionOpts(realm, rx, ry), seed = holdSeed(realm, rx, ry);
  const s = small(seed), info = generate3(s, { region });
  const p = previewSurface(seed, { region });
  assert.deepEqual([p.w, p.h], [96, 96]);
  for (let c = 0; c < PLANE; c++) {
    if (p.terrain[c] === TER.ROCK) continue;   // massif columns: ROCK in the preview, the surface voxel is the column's top
    assert.equal(p.terrain[c], s.L.terrain[SM.zS * PLANE + c], `tile ${c}`);
  }
  const want = hashL(s.L);
  const r = regenerate3({ seed, w: 96, h: 96, d: 16, zS: 14, genVersion: info.genVersion, region });
  assert.equal(hashL(r.L), want);
});

const HOUR = 600;
const run = (s, ticks) => { const t = s.tick + ticks; while (s.tick < t && s.colony.fallen !== true) tick(s); return s; };
const found = (extra) => foundColony({ seed: 'x', name: 'Small', realm, rx: spots[1][0], ry: spots[1][1], ...extra });

test('foundColony size small: the shape, deterministic, runs and saves', () => {
  const a = found({ size: 'small' }), b = found({ size: 'small', d: 20 });
  assert.deepEqual([a.w, a.h, a.d, a.zS], [96, 96, 16, 14]);
  assert.equal(sizeOfHold(a), 'small');
  assert.deepEqual(checkState(a), []);
  assert.equal(pristineOf(a).genVersion, 2);
  assert.ok(a.col.length > 0 && a.colony.hearth.id !== null);
  assert.equal(stateHash(a), stateHash(b), 'size wins over d');
  assert.equal(stateHash(run(a, 4 * HOUR)), stateHash(run(b, 4 * HOUR)));
  const c = loadBlobSync(saveBlobSync(a));
  assert.deepEqual([c.w, c.h, c.d, c.zS], [96, 96, 16, 14]);
  assert.equal(stateHash(run(c, 2 * HOUR)), stateHash(run(a, 2 * HOUR)), 'a save and reload continues identically');
  assert.throws(() => found({ size: 'giant' }), /unknown hold size/);
});

test('size omitted or standard founds exactly the Standard hold (older callers unchanged)', () => {
  const a = found({}), b = found({ size: 'standard' });
  assert.deepEqual([a.w, a.d], [128, 20]);
  assert.equal(stateHash(a), stateHash(b));
  setMapSize(128, 128, 1, 0);
  const l1 = foundColony({ seed: 'legacy', d: 1 }), l2 = foundColony({ seed: 'legacy', d: 1, size: null });
  assert.equal(stateHash(l1), stateHash(l2));
});
