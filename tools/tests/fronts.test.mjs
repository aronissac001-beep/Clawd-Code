// W5.1 (EMBERCROWN-WORLD.md 6.2, 12.7): weather fronts and climate effects. Oracle:
//   - every front over 200 seeded years is forecast >= 12 hours ahead;
//   - a v1 record migrates (kind kept, calm, no front; the first front the next morning);
//   - each effect row of 6.2 owned by B has a unit case (temperature, growth, daylight, fire, snow, storm, river surge),
//     and the reads the other owners take (fog, sheltering, wet, snow) answer;
//   - pathing caches are untouched by snow (cache-drop: every rt cache equals its rebuild, the walk costs are the same
//     bytes and a path is the same tiles with deep snow as without).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, N, PLANE } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { step } from '../../js/game/core/sim.js';
import { verifyCaches } from '../../js/game/core/rtcontract.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, DAYS_PER_YEAR, seasonOf } from '../../js/game/core/time.js';
import { installWorld, refreshBuilding, setPlant, tempAt } from '../../js/game/world/terrain.js';
import { setWorldStage, ensureWorld } from '../../js/game/world/worldrec.js';
import { setWorldContent, plantCode } from '../../js/game/world/defs.js';
import { CONTENT } from '../../js/data/index.js';
import { weatherToV2 as migrateToV2 } from '../../js/game/core/migrate5.js';
import * as WX from '../../js/game/world/weather.js';
import { outdoorTemp } from '../../js/game/world/temperature.js';
import { ignite, burning, fireSystem } from '../../js/game/world/fire.js';
import { plantsSystem, FROST } from '../../js/game/world/plants.js';
import { findPath, followPath } from '../../js/game/systems/pathing.js';
import { surgeStep, surgeEdge, SURGE, setFluids2 } from '../../js/game/world/fluids.js';

const HOUR = TICKS_PER_HOUR, DAY = TICKS_PER_DAY;
const EXTRA = { lightning_rod: { id: 'lightning_rod', name: 'Lightning rod', kind: 'construct', size: [1, 1], flags: ['rod'] } };
setWorldContent({ get: (k, id) => (k === 'structure' && EXTRA[id]) || CONTENT.get(k, id) });

// ---- 1. Fronts over 200 years (a stub hold: the weather system alone, stepped on whole hours) ----------------------
function stub(seed, climate = null) {
  return { seed, tick: 0, colony: { world: null, hearth: null }, realm: climate ? { embark: { climate } } : null, L: { terrain: new Uint8Array(1), plant: null }, rt: { dirty: {} }, bld: [] };
}
const CLIMATES = {
  legacy: null,
  taiga: { mean: -2, amp: 16, rain: 140, fronts: ['snow', 'snow', 'snow'], wind: 0, winter: -10, season: 0 },
  saltflat: { mean: 16, amp: 12, rain: 30, fronts: ['drought', 'drought', 'drought'], wind: 0, winter: null, season: 0 },
  moor: { mean: 7, amp: 12, rain: 170, fronts: ['fog', 'fog'], wind: 40, winter: null, season: 0 },
};

test('every front over 200 seeded years is forecast >= 12 hours ahead', () => {
  setWorldStage('2'); WX.setClimate2(true);
  const YEARS = 200, hours = YEARS * DAYS_PER_YEAR * 24;
  let total = 0;
  for (const [name, c] of Object.entries(CLIMATES)) for (const seed of [1, 2]) {
    const s = stub(seed, c);
    const seen = new Map(), kinds = {};
    let rainH = 0, prev = null, minLead = Infinity, maxLead = 0;
    for (let h = 0; h < hours; h++) {
      s.tick = h * HOUR;
      WX.weatherSystem(s);
      const w = s.colony.world.weather;
      assert.equal(w.v, 2);
      const f = w.front;
      if (f && f !== prev) {
        // fronts run back to back: the next is made when the last leaves, and arrives 12-36 h later
        if (prev) assert.equal(s.tick, prev.leave, `${name}/${seed}: made at the leave`);
        assert.ok(f.arrive - s.tick >= 12 * HOUR && f.arrive - s.tick <= 36 * HOUR);
        assert.ok(f.leave > f.arrive && f.peak >= f.arrive && f.peak < f.leave && f.from >= 0 && f.from < 8 && f.pow >= 1 && f.pow <= 255);
        kinds[f.k] = (kinds[f.k] || 0) + 1;
        prev = f;
      }
      const fc = WX.forecast(s);
      if (fc && !seen.has(fc.arrive)) { const lead = fc.arrive - s.tick; seen.set(fc.arrive, lead); minLead = Math.min(minLead, lead); maxLead = Math.max(maxLead, lead); }
      if (f && s.tick === f.arrive) assert.ok(seen.has(f.arrive), `${name}/${seed}: a front arrived unforecast at ${s.tick}`);
      if (f && s.tick === f.arrive) assert.equal(WX.weatherKind(s), f.k);
      const k = WX.weatherKind(s);
      if (k === 'rain' || k === 'storm' || k === 'snow' || k === 'blizzard') rainH++;
      for (const v of [w.cloud, w.fog, w.wet, w.snow, w.wind[1]]) assert.ok(Number.isInteger(v) && v >= 0 && v <= 255);
    }
    assert.ok(minLead >= 12 * HOUR, `${name}/${seed}: min lead ${minLead / HOUR} h`);
    assert.ok(maxLead <= 24 * HOUR);
    assert.ok(seen.size > 1500, `${name}/${seed}: ${seen.size} fronts`);
    const share = rainH / hours;
    assert.ok(share > (name === 'saltflat' ? 0.002 : 0.01) && share < 0.2, `${name}/${seed}: wet share ${share.toFixed(3)} ${JSON.stringify(kinds)}`);
    if (name === 'taiga') assert.ok((kinds.snow || 0) > (kinds.rain || 0) / 2, `taiga snows ${JSON.stringify(kinds)}`);
    if (name === 'saltflat') assert.ok((kinds.drought || 0) > 3 * (kinds.storm || 1), `saltflat dry ${JSON.stringify(kinds)}`);
    if (name === 'moor') assert.ok(kinds.fog > 0);
    total += seen.size;
  }
  assert.ok(total > 10000, `${total} fronts`);
  WX.setClimate2(false);
});

test('a v1 record migrates: kind kept, calm, no front; the first front comes the next morning', () => {
  setWorldStage('2');
  const v1 = { kind: 'rain', since: 5 * HOUR, until: 12 * HOUR, day: 0 };
  assert.deepEqual(WX.weatherToV2(v1), migrateToV2(v1), 'same step as core/migrate5.js');
  assert.deepEqual(WX.weatherToV2({}), migrateToV2({}));
  const s = stub(9);
  s.colony.world = { weather: { ...v1 } };
  // CLIMATE2 off: the record stays v1 and the legacy rules run (legacy hashes)
  WX.setClimate2(false);
  s.tick = 7 * HOUR; WX.weatherSystem(s);
  assert.equal(s.colony.world.weather.v, undefined);
  assert.equal(WX.weatherV2(s), null);
  WX.setClimate2(true);
  s.tick = 8 * HOUR; WX.weatherSystem(s);
  const w = s.colony.world.weather;
  assert.equal(w.v, 2); assert.equal(w.kind, 'rain'); assert.equal(w.until, 12 * HOUR);
  assert.equal(w.front, null); assert.equal(w.wet, 20, 'one hour of rain'); assert.equal(w.snow, 0);
  assert.equal(WX.weatherKind(s), 'rain');
  WX.setClimate2(false);   // a v2 record is read whatever the flag says (G31)
  for (let h = 9; h <= 30; h++) { s.tick = h * HOUR; WX.weatherSystem(s); assert.equal(!!w.front, h >= 30, `hour ${h}`); }
  assert.ok(w.front.arrive >= (30 + 12) * HOUR, 'the first front is made at 06:00 the next day');
  assert.equal(WX.weatherKind(s), 'clear', 'the rain spell ran out');
});

// ---- 2. Effects on a small hold -------------------------------------------------------------------------------------
const ZS = 4;
/** 32 x 32 x 6: rock below zS, grass on zS, air above; a river strip on the west edge (y 10, x 0-12). */
function world(seed = 'FR', river = false) {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 6, zS: ZS });
  const L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  if (river) for (let x = 0; x <= 12; x++) L.terrain[idx(x, 10, ZS)] = TER.SHALLOW;
  initRuntime(s);
  const w = ensureWorld(s);
  w.weather = WX.weatherToV2(w.weather);
  w.weather.hourAt = s.tick;
  return s;
}
const wxOf = (s) => s.colony.world.weather;
function place(s, def, x, y, z) {
  const b = newBuilding(s.bld.length, def, x, y, 0, null, { z, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b); return b;
}

test('temperature: cold snap -15, blizzard -10, heat wave +8; wind chill -3 above wind 160', () => {
  const s = world();
  const base = outdoorTemp(s.tick);
  for (const [k, d] of [['coldsnap', -15], ['blizzard', -10], ['heatwave', 8], ['storm', -3]]) {
    WX.setWeather(s, k, 5);
    assert.equal(outdoorTemp(s.tick, s) - base, d, k);
  }
  WX.setWeather(s, 'clear', 1);
  const w = wxOf(s);
  w.wind[1] = 160; assert.equal(outdoorTemp(s.tick, s), base);
  w.wind[1] = 161; assert.equal(outdoorTemp(s.tick, s), base - 3);
  // the hourly step sets the temperature flag when the chill changes, so the caches follow (C13)
  w.wind[1] = 140; WX.setWeather(s, 'storm', 10);
  w.front = { k: 'storm', from: 6, arrive: s.tick, peak: s.tick + 5 * HOUR, leave: s.tick + 10 * HOUR, pow: 255 };
  const h0 = Math.ceil((s.tick + 1) / HOUR) * HOUR;
  step(s, h0 - s.tick + 1);
  assert.ok(w.wind[1] > 160);
  assert.equal(tempAt(s, idx(20, 20, ZS)), outdoorTemp(s.tick, s));
  assert.deepEqual(verifyCaches(s, ['roomTemp', 'heat', 'light']), []);
});

test('growth: rain 125 %, drought 40 %; a frost after Thaw sets back tender crops', () => {
  const s = world();
  WX.setWeather(s, 'rain', 5); assert.equal(WX.growthPct(s), 125);
  WX.setWeather(s, 'drought', 5); assert.equal(WX.growthPct(s), 40);
  WX.setWeather(s, 'storm', 5); assert.equal(WX.growthPct(s), 125);
  // a cold snap in Thaw: hearthroot (minTemp 0) under its minTemp loses growth instead of standing still
  const code = plantCode('hearthroot'), i = idx(8, 8, ZS);
  setPlant(s, i, code, 200);
  // a blizzard with wind chill in Thaw: 0 C by day (not under minTemp), -7 C at night (under it, above the killing frost)
  WX.setWeather(s, 'blizzard', 48);
  wxOf(s).wind[1] = 200;
  step(s, 2);
  assert.equal(seasonOf(s.tick), 0);
  step(s, DAY);
  const g = s.L.growth[i];
  assert.equal(s.L.plant[i], code, 'alive');
  assert.ok(g < 200 && g >= 200 - FROST.perDay, `set back to ${g}`);
  // on a v1 record it only stands still (legacy)
  const t = world('FR1'); t.colony.world.weather = { kind: 'clear', since: 0, until: 0, day: -1 };
  setPlant(t, i, code, 200); WX.setWeather(t, 'blizzard', 48); step(t, DAY);
  assert.ok(t.L.growth[i] >= 200, 'never set back on a v1 record');
});

test('daylight: skyCap follows cloud (overcast 2, storm 1) and the light flag follows the hour', () => {
  const s = world();
  const w = wxOf(s);
  for (const [c, cap] of [[0, 3], [139, 3], [140, 2], [223, 2], [224, 1], [255, 1]]) { w.cloud = c; assert.equal(WX.skyCap(s), cap, `cloud ${c}`); }
  w.cloud = 0; w.fog = 220; assert.equal(WX.skyCap(s), 2, 'thick fog');
  w.fog = 0; w.cloud = 0;
  WX.setWeather(s, 'storm', 20);
  w.front = { k: 'storm', from: 2, arrive: s.tick, peak: s.tick, leave: s.tick + 20 * HOUR, pow: 10 };
  step(s, 10 * HOUR);
  assert.equal(w.cloud, 240); assert.equal(WX.skyCap(s), 1);
  assert.deepEqual(verifyCaches(s, ['light']), []);
});

test('fire: downwind spread is weighted by the wind; wet ground puts outdoor flames out', () => {
  const s = world();
  const w = wxOf(s);
  w.wind = [6, 255];   // from the west: downwind is east (+x)
  assert.equal(WX.windSpreadPct(s, 1, 0), 220);
  assert.equal(WX.windSpreadPct(s, -1, 0), 30);
  assert.equal(WX.windSpreadPct(s, 0, 1), 100);
  assert.equal(WX.windSpreadPct(s, 1, 1), 170);
  w.wind = [6, 0]; assert.equal(WX.windSpreadPct(s, 1, 0), 100, 'calm');
  w.wind = [6, 128]; assert.equal(WX.windSpreadPct(s, 1, 0), 160);
  // statistics: a grass line of trees, flames lit in the middle; more catch downwind than upwind
  const tree = plantCode('oak');
  let east = 0, west = 0;
  for (let k = 0; k < 40; k++) {
    const t = world('FW' + k);
    for (let x = 4; x < 28; x++) setPlant(t, idx(x, 12, ZS), tree, 255);
    wxOf(t).wind = [6, 255];
    ignite(t, idx(16, 12, ZS), 90);
    for (let n = 0; n < 6; n++) { t.tick = Math.ceil((t.tick + 1) / 20) * 20; fireSystem(t); }
    for (let x = 17; x < 28; x++) if (burning(t, idx(x, 12, ZS))) east++;
    for (let x = 4; x < 16; x++) if (burning(t, idx(x, 12, ZS))) west++;
  }
  assert.ok(east > 2 * west, `east ${east} west ${west}`);
  // wet > 128
  const u = world('FX');
  setPlant(u, idx(9, 9, ZS), tree, 255);
  assert.ok(ignite(u, idx(9, 9, ZS), 60));
  wxOf(u).wet = 128; u.tick = 20; fireSystem(u); assert.ok(burning(u, idx(9, 9, ZS)), 'wet 128 still burns');
  wxOf(u).wet = 129; u.tick = 40; fireSystem(u); assert.ok(!burning(u, idx(9, 9, ZS)), 'wet 129 puts it out');
});

test('snow and mud: an outdoor speed factor of followPath, never a path cost; the caches are untouched (cache-drop)', () => {
  const s = world();
  const w = wxOf(s), i = idx(5, 5, ZS);
  for (const [snow, wet, pct] of [[0, 0, 100], [96, 0, 100], [97, 0, 90], [192, 0, 90], [193, 0, 75], [0, 160, 100], [0, 161, 90], [200, 200, 75]]) {
    w.snow = snow; w.wet = wet; assert.equal(WX.moveSpeedPct(s, i), pct, `snow ${snow} wet ${wet}`);
  }
  // indoors (a roof over the voxel) the snow does nothing
  w.snow = 255;
  const t = world('FR-roof');
  t.L.terrain[idx(5, 5, ZS + 1)] = TER.ROCK; initRuntime(t);
  wxOf(t).snow = 255;
  assert.equal(WX.moveSpeedPct(t, idx(5, 5, ZS)), 100);
  // walking 20 tiles: the distance in 200 ticks scales by the factor
  const walk = (snow) => {
    const u = world('FR-walk');
    wxOf(u).snow = snow;
    const r = findPath(u, idx(2, 16, ZS), idx(30, 16, ZS));
    assert.ok(r && r.tiles && r.tiles.length, 'a path');
    const e = { x: 2 * 32 + 16, y: 16 * 32 + 16, z: ZS, path: { tiles: r.tiles.slice(), i: 0 } };
    for (let k = 0; k < 200; k++) followPath(u, e);
    return { dx: e.x - (2 * 32 + 16), tiles: r.tiles.join(), walk: Buffer.from(u.rt.walkCost.buffer).toString('base64'), bad: verifyCaches(u) };
  };
  const a = walk(0), b = walk(150), c = walk(255);
  // followPath moves whole units a tick (MOVE.base 5 x the speed), so the factor lands a little under its percent
  assert.ok(b.dx / a.dx > 0.78 && b.dx / a.dx <= 0.92, `snow 150: ${b.dx} vs ${a.dx}`);
  assert.ok(c.dx / a.dx > 0.6 && c.dx / a.dx <= 0.77 && c.dx < b.dx, `snow 255: ${c.dx} vs ${a.dx}`);
  assert.equal(b.tiles, a.tiles); assert.equal(c.tiles, a.tiles, 'the same path in deep snow');
  assert.equal(c.walk, a.walk, 'walk costs untouched');
  assert.deepEqual(c.bad, [], 'every rt cache equals its rebuild with deep snow');
  // snow builds under a snow front and melts into wet (mud) on a warm day
  const m = world('FR-melt');
  const mw = wxOf(m);
  WX.setWeather(m, 'snow', 6);
  step(m, 4 * HOUR);
  assert.ok(mw.snow >= 3 * 16 && mw.snow <= 4 * 16, `snow ${mw.snow}`);
  step(m, 3 * HOUR);
  const s0 = mw.snow, w0 = mw.wet;
  step(m, 2 * HOUR);
  assert.ok(mw.snow < s0 && mw.wet > w0, 'Thaw melts the snow into wet');
});

test('storm: lightning hits the tallest sky-exposed thing of its cell; a rod within 8 tiles takes it', () => {
  const s = world();
  const tree = plantCode('oak');
  setPlant(s, idx(3, 3, ZS), tree, 255);
  setPlant(s, idx(6, 6, ZS), tree, 100);       // not grown
  const post = place(s, 'wall', 10, 10, ZS + 1);   // a structure standing a level up is taller
  let hit = WX.strikeCell(s, 0, 0);
  assert.deepEqual(hit, { i: idx(10, 10, ZS + 1), rod: -1 });
  s.bld.pop(); s.rt.occ[idx(10, 10, ZS + 1)] = -1; void post;
  hit = WX.strikeCell(s, 0, 0);
  assert.deepEqual(hit, { i: idx(3, 3, ZS), rod: -1 });
  assert.ok(burning(s, idx(3, 3, ZS)), 'an ungrounded strike sets the tree alight');
  const t = world('FR-rod');
  setPlant(t, idx(3, 3, ZS), tree, 255);
  const rod = place(t, 'lightning_rod', 11, 3, ZS);
  hit = WX.strikeCell(t, 0, 0);
  assert.equal(hit.rod, rod.id); assert.ok(!burning(t, idx(3, 3, ZS)), 'grounded');
  assert.equal(WX.strikeCell(t, 1, 1), null, 'an empty cell');
  // a storm in force: strikes come on whole hours by a hashed chance, and E's shelter read answers
  WX.setWeather(t, 'storm', 4); assert.equal(WX.sheltering(t), true);
  WX.setWeather(t, 'rain', 4); assert.equal(WX.sheltering(t), false);
});

test('fog, wet and snow reads for the other owners', () => {
  const s = world();
  const w = wxOf(s);
  w.fog = 128; assert.equal(WX.fogThick(s), false); w.fog = 129; assert.equal(WX.fogThick(s), true);
  w.wet = 77; w.snow = 33; assert.equal(WX.wetLevel(s), 77); assert.equal(WX.snowLevel(s), 33);
  w.wind = [3, 99]; assert.deepEqual(WX.windOf(s), [3, 99]);
  WX.setWeather(s, 'fog', 8);
  step(s, 6 * HOUR);
  assert.ok(w.fog >= 200, `fog ${w.fog}`);
  // a v1 record answers calm
  const t = world('FR-v1'); t.colony.world.weather = { kind: 'rain', since: 0, until: 10 * HOUR, day: -1 };
  assert.equal(WX.fogThick(t), false); assert.equal(WX.windChill(t), 0); assert.equal(WX.moveSpeedPct(t, idx(5, 5, ZS)), 100);
  assert.equal(WX.skyCap(t), 2); assert.deepEqual(WX.windOf(t), [0, 0]); assert.equal(WX.forecast(t), null);
});

// v0.9.7: the legacy step's numbers (an edge held at 7, a 1-per-tile slope); FLUIDS2 settles the surge flat (fluids2.test.mjs)
test('river surge: a storm adds water at the river inflow edge for 6-24 h, then the river carries it off', () => { setFluids2(false); try {
  const s = world('FR-surge', true);
  s.realm = { embark: { river: { in: 'w', out: 'e', cls: 1 } } };
  assert.deepEqual(surgeEdge(s), [idx(0, 10, ZS)]);
  const w = wxOf(s);
  const T = Math.ceil((s.tick + 1) / HOUR) * HOUR;
  w.front = { k: 'storm', from: 6, arrive: T, peak: T + HOUR, leave: T + 4 * HOUR, pow: 255 };
  step(s, T - s.tick + 1);
  assert.equal(WX.weatherKind(s), 'storm');
  assert.equal(w.surge, T + 24 * HOUR, 'pow 255: 24 h');
  assert.ok(WX.surgeOn(s));
  step(s, 2 * HOUR);
  assert.equal(s.L.fluid[idx(0, 10, ZS)] & 7, 7, 'the inflow edge is held full');
  let wet = 0;
  for (let i = ZS * PLANE; i < (ZS + 1) * PLANE; i++) if (s.L.fluid[i] & 7) wet++;
  assert.ok(wet >= 10, `the surge spreads (${wet} wet voxels)`);
  step(s, w.surge - s.tick + (SURGE.drainH + 1) * HOUR);
  let left = 0;
  for (let i = ZS * PLANE; i < (ZS + 1) * PLANE; i++) if ((s.L.fluid[i] & 7) && (i % 32) < SURGE.band) left++;
  assert.equal(left, 0, 'drained');
  // no river: nothing
  const t = world('FR-dry');
  t.realm = { embark: { river: null } };
  wxOf(t).surge = t.tick + 10 * HOUR;
  assert.equal(surgeStep(t), 0);
  // a Thaw melt of deep snow starts one too
  const m = world('FR-melt2', true);
  m.realm = { embark: { river: { in: 'w', out: 'e', cls: 1 } } };
  wxOf(m).snow = 200;
  step(m, 2 * HOUR);
  assert.ok(wxOf(m).surge > m.tick && wxOf(m).surge <= m.tick + 24 * HOUR, 'melt surge');
  } finally { setFluids2(null); }
});

test('determinism: a full hold on v2 weather continues identically after a save and load', async () => {
  const { installSim, foundColony } = await import('../../js/game/core/setup.js');
  const { saveBlobSync, loadBlobSync } = await import('../../js/game/save/colonysave.js');
  const { stateHash } = await import('../../js/game/core/state.js');
  installSim({ stage: '2', reset: true });
  WX.setClimate2(true);
  const s = foundColony({ seed: 5, d: 20 });
  step(s, DAY + 7 * HOUR);
  const w = s.colony.world.weather;
  assert.equal(w.v, 2); assert.ok(w.front, 'a front is on its way');
  w.snow = 200; w.wet = 150; w.wind = [6, 220];   // the effects in play
  const t = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(t), stateHash(s));
  step(s, DAY / 2); step(t, DAY / 2);
  assert.equal(stateHash(t), stateHash(s));
  WX.setClimate2(false);
});
