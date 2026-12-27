// v0.9 SEA: seasons you can see and feel (js/game/world/seasons2.js, hooks in world/weather.js, colony/festivals.js,
// engine/render/terrain.js, ui/seasons2ui.js; data js/data/seasons2.js). SEASONS2 is forced on per test with setSeasons2
// (off in flags.js until the ship step). Small 32 x 32 worlds (as fronts.test.mjs) for the unit cases; one realm hold
// stepped across four season changes for the freeze, determinism and save cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, N, PLANE, W, TER_PASSABLE } from '../../js/game/core/grid.js';
import { step } from '../../js/game/core/sim.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, seasonOf } from '../../js/game/core/time.js';
import { installWorld } from '../../js/game/world/terrain.js';
import { setWorldStage, ensureWorld } from '../../js/game/world/worldrec.js';
import * as WX from '../../js/game/world/weather.js';
import * as S2 from '../../js/game/world/seasons2.js';
import { surgeStep, SURGE, setFluids2 } from '../../js/game/world/fluids.js';
import { SEA2, FAIR } from '../../js/data/seasons2.js';
import { terrainColour, SNOW } from '../../js/engine/art/ground.js';
import { TerrainLayer, coverNow, setPaintLook, tileColour } from '../../js/engine/render/terrain.js';

const HOUR = TICKS_PER_HOUR, DAY = TICKS_PER_DAY, SEASON = DAYS_PER_SEASON * DAY;
const on = (fn) => { WX.setSeasons2(true); try { return fn(); } finally { WX.setSeasons2(null); } };
const onA = async (fn) => { WX.setSeasons2(true); try { return await fn(); } finally { WX.setSeasons2(null); } };

const ZS = 4;
/** 32 x 32 x 6: rock below zS, grass on zS, air above; a river strip on the west edge (y 10, x 0-12); starts at `at`. */
function world(seed = 'SEA', river = false, at = 0) {
  resetBus(); setWorldStage('3'); installWorld(); S2.installSeasons2();
  const s = createColony(seed, { w: 32, d: 6, zS: ZS });
  const L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  if (river) for (let x = 0; x <= 12; x++) L.terrain[idx(x, 10, ZS)] = TER.SHALLOW;
  s.tick = at;
  initRuntime(s);
  const w = ensureWorld(s);
  w.weather = WX.weatherToV2(w.weather);
  w.weather.hourAt = s.tick;
  return s;
}
const wxOf = (s) => s.colony.world.weather;

test('off: no record, and every hook answers as before', () => {
  WX.setSeasons2(false);
  try {
    const s = world('SEA-off', false, 3 * SEASON);
    step(s, 2 * DAY);
    assert.equal(s.colony.world.sea2, undefined, 'no record');
    assert.equal(WX.packOf(s), 0);
    assert.equal(coverNow(s), -1, 'the legacy look');
    assert.ok(WX.growthPct(s) > 0, 'Deepcold growth as before');
    const i = idx(5, 5, ZS);
    wxOf(s).snow = 0; wxOf(s).wet = 0;
    assert.equal(WX.moveSpeedPct(s, i), 100);
    assert.equal(S2.fairToday(s), null);
  } finally { WX.setSeasons2(null); }
});

test('snow builds through Deepcold (drawn as a dusting, then full cover) and melts in Thaw into mud', () => on(() => {
  const s = world('SEA-snow', false, 3 * SEASON);
  step(s, HOUR + 1);
  const r = S2.sea2Rec(s);
  assert.ok(r && r.pack > 0, 'the pack starts');
  assert.equal(coverNow(s), 0, 'bare at first');
  step(s, 12 * HOUR);
  assert.equal(coverNow(s), 1, `a dusting at ${r.pack}`);
  step(s, 3 * DAY);
  assert.ok(r.pack >= SEA2.pack.deep, `deep by day 4 (${r.pack})`);
  assert.equal(coverNow(s), 2);
  assert.equal(WX.growthPct(s), 0, 'outdoor crops rest in Deepcold');
  // walking: the pack slows outdoors (a speed factor, never a path cost); a roof shelters
  const i = idx(5, 5, ZS);
  wxOf(s).snow = 0; wxOf(s).wet = 0;
  assert.ok(WX.moveSpeedPct(s, i) < 100, 'slower in deep snow');
  s.L.terrain[idx(5, 5, ZS + 1)] = TER.ROCK; initRuntime(s);
  assert.equal(WX.moveSpeedPct(s, i), 100, 'indoors: no snow');
  // Thaw: it melts within the season and wets the ground (mud)
  step(s, 4 * SEASON - s.tick + HOUR + 1);
  assert.equal(seasonOf(s.tick), 0);
  const p1 = r.pack, w1 = wxOf(s).wet;
  step(s, 6 * HOUR);
  assert.ok(r.pack < p1 && wxOf(s).wet >= w1, `melting (${p1} -> ${r.pack}), wet ${w1} -> ${wxOf(s).wet}`);
  step(s, 4 * DAY);
  assert.equal(r.pack, 0, 'gone by Thaw day 5');
  assert.equal(coverNow(s), 0);
  assert.ok(WX.growthPct(s) > 0, 'growth again');
}));

test('shallow still water freezes to walkable ice in Deepcold and melts in Thaw', () => on(() => {
  const s = world('SEA-ice', false, 3 * SEASON - HOUR);
  const pond = idx(20, 20, ZS);
  s.L.terrain[pond] = TER.SHALLOW; initRuntime(s);
  step(s, 2 * HOUR);
  assert.equal(s.L.terrain[pond], TER.ICE, 'frozen on the first Deepcold tick');
  assert.equal(TER_PASSABLE[TER.ICE], 1, 'ice is walkable');
  step(s, 4 * SEASON - s.tick + HOUR);
  assert.equal(s.L.terrain[pond], TER.SHALLOW, 'thawed');
}));

// v0.9.7: the band bound is the legacy step's slope on this 32 x 32 test map; FLUIDS2 settles a surge flat (fluids2.test.mjs)
test('Thaw flood: a deep pack raises the river once (bounded hours, a letter), and the river carries it off', () => on(() => { setFluids2(false); try {
  const s = world('SEA-flood', true, 4 * SEASON - HOUR);
  s.realm = { embark: { river: { in: 'w', out: 'e', cls: 1 } } };
  const r = S2.sea2Rec(s) || (s.colony.world.sea2 = { v: 1, pack: 200, fy: -1, hy: -1 });
  r.pack = 200;
  if (s.rt.events) s.rt.events.length = 0;
  step(s, 2 * HOUR + 1);
  const w = wxOf(s);
  assert.ok(w.surge > s.tick, 'the river is up');
  const hrs = (w.surge - s.tick) / HOUR;
  assert.ok(hrs >= SEA2.flood.hours[0] - 2 && hrs <= SEA2.flood.hours[1], `bounded: ${hrs.toFixed(1)} h`);
  assert.equal(r.fy, Math.floor(s.tick / (4 * SEASON)), 'once this year');
  const lets = (s.rt.events || []).filter((e) => e.name === 'letter');
  assert.equal(lets.length, 1, 'one warning letter');
  assert.match(lets[0].data.title, /river/i);
  // the water stays within bounds: at most a band of the map wet at the peak, all of it drained after
  step(s, 6 * HOUR);
  let wet = 0;
  for (let i = ZS * PLANE; i < (ZS + 1) * PLANE; i++) if (s.L.fluid[i] & 7) wet++;
  assert.ok(wet > 0 && wet < PLANE / 2, `the flood spreads but is bounded (${wet} of ${PLANE})`);
  const surge0 = w.surge;
  step(s, w.surge - s.tick + (SURGE.drainH + 1) * HOUR);
  let left = 0;
  for (let i = ZS * PLANE; i < (ZS + 1) * PLANE; i++) if ((s.L.fluid[i] & 7) && (i % 32) < SURGE.band) left++;
  assert.equal(left, 0, 'drained');
  assert.equal(w.surge, surge0, 'no second flood this year');
  assert.equal(surgeStep(s), 0);
  } finally { setFluids2(null); }
}));

test('Highsun: the heat thought on a hot afternoon outdoors, and fire spreads a little faster', () => on(() => {
  const s = world('SEA-heat', false, SEASON + DAY + 13 * HOUR);
  const base = (() => { WX.setSeasons2(false); const v = WX.spreadPct(s); WX.setSeasons2(true); return v; })();
  assert.equal(WX.spreadPct(s), Math.floor((base * (100 + SEA2.fire.highsunPct)) / 100));
  WX.setWeather(s, 'heatwave', 10);
  step(s, HOUR + 1);
  const r = S2.sea2Rec(s);
  assert.equal(r.hy, Math.floor(s.tick / DAY), 'the heat check ran today (no colonists here: the thought itself is covered by the realm hold)');
}));

test('Ashfall: the Leaf-Fall Fair is held on its day when the stores are good, once a year', async () => onA(async () => {
  const { buildRealm } = await import('../../js/game/realm/gen.js');
  const { idx: ridx, isEmbarkable } = await import('../../js/game/realm/query.js');
  const { installSim, foundColony } = await import('../../js/game/core/setup.js');
  const F = await import('../../js/game/colony/festivals.js');
  installSim({ stage: '2', reset: true });
  const realm = buildRealm({ seed: 11 });
  let rx = 3, ry = 3;
  outer: for (let y = 3; y < realm.n - 3; y += 2) for (let x = 3; x < realm.n - 3; x += 2) if (isEmbarkable(realm, ridx(realm, x, y))) { rx = x; ry = y; break outer; }
  const s = foundColony({ seed: 'sea', name: 'Leaf Hold', realm, rx, ry, start: null, d: 20 });
  s.rt.realm = realm;
  assert.ok(F.festivalsOn(s));
  assert.equal(S2.fairToday(s), null, 'not on Thaw day 1');
  s.tick = 2 * SEASON + (SEA2.fair.day - 1) * DAY + 12 * HOUR;
  assert.equal(S2.fairToday(s), FAIR);
  for (const k of Object.keys(s.rt.stock)) if (k === 'feast' || k === 'meal' || k === 'finemeal') s.rt.stock[k] = 0;
  assert.equal(F.seasonFair(s), null, 'bare stores: no fair');
  s.rt.stock.feast = (s.rt.stock.feast | 0) + 3 * s.col.length;
  const res = F.seasonFair(s);
  assert.ok(res && res.id === FAIR.id && res.n === s.col.filter((c) => !c.hp.dead).length, 'held');
  assert.ok(res.scores.food >= SEA2.fair.minFood);
  assert.equal(F.seasonFair(s), null, 'once a year');
  WX.setSeasons2(false);
  s.tick += 365 * DAY;
  assert.equal(F.seasonFair(s), null, 'off: never');
}));

test('four season changes: the systems and the terrain layer step through without a freeze; the pack follows', () => on(() => {
  const s = world('SEA-year', true, 0);
  s.realm = { embark: { river: { in: 'w', out: 'e', cls: 1 } } };
  const L = new TerrainLayer({ bands: [{ tscale: 1 }] });
  L.s = s; L.ph = {}; L.d3 = true; L.lvls = new Map([[ZS, { ph: 1 }]]);
  let builds = 0;
  L.buildPlaceholder = (z) => { builds++; const v = L.lvls.get(z); L.lvls.delete(z); L.lvls.set(z, v); };
  let worst = 0, packMax = 0, flips = 0;
  const seen = [];
  for (let d = 0; d < 4 * DAYS_PER_SEASON + 2; d++) {
    const t0 = performance.now();
    for (let h = 0; h < 24; h++) { step(s, HOUR); if (L.setSeason(seasonOf(s.tick))) flips++; }
    worst = Math.max(worst, performance.now() - t0);
    if (seen[seen.length - 1] !== seasonOf(s.tick)) seen.push(seasonOf(s.tick));
    packMax = Math.max(packMax, WX.packOf(s));
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 0], 'four season changes');
  assert.ok(worst < 5000, `no day took more than 5 s (worst ${worst.toFixed(0)} ms)`);
  assert.ok(packMax >= SEA2.pack.deep && WX.packOf(s) < packMax, `deep in Deepcold (${packMax}), melting in Thaw (${WX.packOf(s)})`);
  assert.ok(flips >= 6 && flips < 20 && builds === flips, `${flips} look changes, one rebuild each`);
  console.log(`  42 days: worst day ${worst.toFixed(0)} ms, deepest pack ${packMax}, ${flips} look changes`);
}));

test('a founded hold: deterministic with SEASONS2 on, and save and reload keep the hash (record included)', async () => onA(async () => {
  const { installSim, foundColony } = await import('../../js/game/core/setup.js');
  const { saveBlobSync, loadBlobSync } = await import('../../js/game/save/colonysave.js');
  const hs = [];
  let s = null;
  for (let k = 0; k < 2; k++) {
    installSim({ stage: '2', reset: true });
    s = foundColony({ seed: 5, d: 20 });
    step(s, DAY);
    assert.ok(S2.sea2Rec(s), 'the record exists once SEASONS2 runs');
    s.colony.world.sea2.pack = 150;
    step(s, DAY / 2);
    hs.push(stateHash(s));
  }
  assert.equal(hs[0], hs[1], 'two runs, one hash');
  const t = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(t.colony.world.sea2, s.colony.world.sea2);
  assert.equal(stateHash(t), stateHash(s));
  step(s, DAY / 2); step(t, DAY / 2);
  assert.equal(stateHash(t), stateHash(s), 'save, reload, half a day: the same hash');
  // Highsun heat: a colonist out under the sky on a heat-wave afternoon takes 'Parched in the heat'; one indoors does not
  t.tick = SEASON + 2 * DAY + SEA2.heat.hour * HOUR;
  WX.setWeather(t, 'heatwave', 5);
  const c = t.col[0], z = c.z | 0;
  let open = -1;
  for (let i = z * PLANE; i < (z + 1) * PLANE && open < 0; i++) if (WX.skyOpen(t, i) && TER_PASSABLE[t.L.terrain[i]]) open = i;
  assert.ok(open >= 0, 'open ground');
  c.x = ((open % PLANE) % W) * 32 + 16; c.y = (((open % PLANE) / W) | 0) * 32 + 16;
  S2.seasons2Hour(t);
  assert.ok(c.thoughts.some((x) => x[0] === 'sea2_heat'), 'parched');
}));

test('render: the terrain layer rebakes on a cover change and a season turn without revisiting levels forever', () => on(() => {
  const s = world('SEA-render', false, 3 * SEASON);
  const L = new TerrainLayer({ bands: [{ tscale: 1 }] });
  L.s = s; L.ph = {}; L.d3 = true;
  L.lvls = new Map([[3, { ph: 1 }], [4, { ph: 1 }], [5, { ph: 1 }]]);
  let builds = 0;
  // buildPlaceholder re-inserts the level (an LRU touch), as the real one does
  L.buildPlaceholder = (z) => { builds++; const v = L.lvls.get(z); L.lvls.delete(z); L.lvls.set(z, v); if (builds > 1000) throw new Error('looping'); };
  const r = s.colony.world.sea2 = { v: 1, pack: 0, fy: -1, hy: -1 };
  let changes = 0;
  for (const [se, pack] of [[3, 0], [3, 40], [3, 200], [0, 200], [0, 0], [1, 0], [2, 0], [3, 30]]) {
    r.pack = pack;
    if (L.setSeason(se)) changes++;
    assert.equal(L.cover, coverNow(s));
  }
  assert.equal(changes, 8, 'each new season or cover stage is one change');
  assert.equal(builds, 3 * changes, 'one placeholder build per level per change');
  assert.equal(L.setSeason(3), false, 'no change, no work');
}));

test('a light snow lies in patches, not on every other tile', () => {
  const s = world('SEA-dust'), v = Object.create(s), W32 = 32;
  v.L = { terrain: new Uint8Array(PLANE).fill(TER.GRASS), roof: new Uint8Array(PLANE), floor: new Uint8Array(PLANE), mat: new Uint8Array(PLANE), known: new Uint8Array(PLANE), fog: new Uint8Array(PLANE).fill(255) };
  setPaintLook(3, 0, 1);
  try {
    const white = (x, y) => tileColour(v, null, y * W32 + x) === terrainColour(SNOW);
    let n = 0, same = 0, pairs = 0;
    for (let y = 0; y < 31; y++) for (let x = 0; x < 31; x++) { const a = white(x, y); n += a; same += (a === white(x + 1, y)) + (a === white(x, y + 1)); pairs += 2; }
    assert.ok(n > 961 * 0.4 && n < 961 * 0.8, `${n} of 961 tiles white`);
    assert.ok(same > pairs * 0.72, `${same} of ${pairs} neighbours alike`);
  } finally { setPaintLook(0, 0); }
});
