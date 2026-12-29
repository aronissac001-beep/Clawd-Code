// Stage C4.2 (EMBERCROWN-CITY.md 8.2, 12.5): aqueducts and irrigation. Oracle: water crosses a 6-tile gap on a span
// and nowhere else; volume conserved; irrigated yield +20 % within 3 tiles only. Also: a channel gate and a sluice hold
// water closed and pass it open; a cistern holds the water it is given; irrigated crops keep full growth in a drought.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, N, PLANE, W } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { step } from '../../js/game/core/sim.js';
import { installWorld, refreshBuilding } from '../../js/game/world/terrain.js';
import { setWorldStage } from '../../js/game/world/worldrec.js';
import { plantCode } from '../../js/game/world/defs.js';
import { link, setLever, GATE } from '../../js/game/world/mechanisms.js';
import { activate, fluidStep, fluidBlocked, storedWater, activeCount, fluids2On } from '../../js/game/world/fluids.js';
import { plantYield, irrigated, wetDitch, IRRIGATE, setFarm2 } from '../../js/game/world/plants.js';

const ZS = 6, ZT = ZS - 1;
const dep = (s, x, y, z) => s.L.fluid[idx(x, y, z)] & 7;
function place(s, def, x, y, z) {
  const b = newBuilding(s.bld.length, def, x, y, 0, null, { z, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b); return b;
}
/**
 * 32 x 32 x 8: rock below zS, grass on zS, river (shallow) on the surface at y 10, x 0-10, so the tunnel at z ZT under it
 * is fed by breach sources. The tunnel (y 10) runs x 2-11 (near ledge), a pit x 12-17 open from ZT down to z 1, then the
 * far ledge x 18-26. With `span`, aqueduct spans cover the pit at ZT.
 */
function gapScene(span, seed = 'AQ') {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 8, zS: ZS });
  const L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  for (let x = 0; x <= 10; x++) L.terrain[idx(x, 10, ZS)] = TER.SHALLOW;
  for (let x = 2; x <= 26; x++) L.terrain[idx(x, 10, ZT)] = TER.ROUGH;
  for (let x = 12; x <= 17; x++) for (let z = 1; z <= ZT; z++) L.terrain[idx(x, 10, z)] = TER.AIR;
  initRuntime(s);
  if (span) for (let x = 12; x <= 17; x++) place(s, 'aqueduct', x, 10, ZT);
  for (let x = 2; x <= 11; x++) activate(s, idx(x, 10, ZT));
  return s;
}

test('water crosses a 6-tile gap on a span and nowhere else', () => {
  const on = gapScene(true), off = gapScene(false);
  step(on, 1600); step(off, 1600);
  for (let x = 12; x <= 17; x++) assert.ok(dep(on, x, 10, ZT) > 0, `span x ${x} carries water`);
  for (let x = 18; x <= 22; x++) assert.ok(dep(on, x, 10, ZT) > 0, `far ledge x ${x} wet across the span`);
  for (let z = 1; z < ZT; z++) for (let x = 12; x <= 17; x++) assert.equal(dep(on, x, 10, z), 0, 'nothing falls through a span');
  // v0.9.7 (FLUIDS2 on): a river breach presses on, so with no span the pit fills to the river's level - 1 and then
  // overflows onto the far ledge; the water never jumps the gap: the far ledge is wet only once the pit below is full
  let pitFull = true;
  for (let z = 1; z < ZT; z++) for (let x = 12; x <= 17; x++) if (dep(off, x, 10, z) < 7) pitFull = false;
  if (!fluids2On() || !pitFull) for (let x = 18; x <= 26; x++) assert.equal(dep(off, x, 10, ZT), 0, `no span: far ledge x ${x} stays dry`);
  let pit = 0;
  for (let z = 1; z <= ZT; z++) for (let x = 12; x <= 17; x++) pit += dep(off, x, 10, z);
  assert.ok(pit > 0, 'no span: the water falls into the gap');
  // the run levels the far end with the near one (within 1), past the 6-tile slope of plain spreading
  assert.ok(dep(on, 18, 10, ZT) >= dep(on, 11, 10, ZT) - 1, `far end ${dep(on, 18, 10, ZT)} near ${dep(on, 11, 10, ZT)}`);
});

test('volume is conserved on spans, channels and in falls (no sources)', () => {
  const s = gapScene(true, 'AQV');
  for (let x = 0; x <= 10; x++) s.L.terrain[idx(x, 10, ZS)] = TER.GRASS;   // no river: no breach sources
  for (let x = 6; x <= 11; x++) { s.L.fluid[idx(x, 10, ZT)] = 7; activate(s, idx(x, 10, ZT)); }
  place(s, 'ditch', 20, 10, ZT); place(s, 'ditch', 21, 10, ZT);
  const total = () => { let n = 0; for (let i = 0; i < N; i++) n += s.L.fluid[i] & 7; return n; };
  const v0 = total();
  assert.equal(v0, 42);
  for (let k = 0; k < 600; k++) { fluidStep(s, 'water'); assert.equal(total(), v0, `step ${k}`); }
  assert.ok(dep(s, 18, 10, ZT) + dep(s, 19, 10, ZT) > 0, 'finite water crossed the span');
  assert.equal(activeCount(s), 0, 'the finite body settles (no endless running)');
  // the same body with no span falls into the pit: still conserved
  const t = gapScene(false, 'AQV2');
  for (let x = 0; x <= 10; x++) t.L.terrain[idx(x, 10, ZS)] = TER.GRASS;
  for (let x = 6; x <= 11; x++) { t.L.fluid[idx(x, 10, ZT)] = 7; activate(t, idx(x, 10, ZT)); }
  for (let k = 0; k < 400; k++) fluidStep(t, 'water');
  let n = 0; for (let i = 0; i < N; i++) n += t.L.fluid[i] & 7;
  assert.equal(n, 42);
});

test('a channel gate and a sluice hold water closed and pass it open; a cistern stores it', () => {
  for (const def of ['channelgate', 'sluice']) {
    const s = gapScene(true, 'AQG' + def);
    const g = place(s, def, 20, 10, ZT), lever = place(s, 'lever', 20, 12, ZS + 1);
    assert.equal(link(s, g.id, lever.id), null);
    assert.ok(fluidBlocked(s, idx(20, 10, ZT)), `${def} closed is solid for fluid`);
    step(s, 1600);
    assert.ok(dep(s, 19, 10, ZT) > 0, `${def}: water reaches it`);
    for (let x = 21; x <= 26; x++) assert.equal(dep(s, x, 10, ZT), 0, `${def}: held at x ${x}`);
    setLever(s, lever.id, GATE.OPEN);
    step(s, 1600);
    assert.ok(dep(s, 22, 10, ZT) > 0, `${def}: released`);
  }
  const s = gapScene(true, 'AQC');
  for (let x = 19; x <= 20; x++) s.L.terrain[idx(x, 11, ZT)] = TER.ROUGH;
  const c = place(s, 'cistern', 19, 10, ZT);
  assert.equal(storedWater(s, c), 0);
  step(s, 2400);
  assert.ok(storedWater(s, c) > 0, 'the cistern fills from the aqueduct');
});

// v0.12.3: open ground soaks water up now, and a ditch lost all it was given to the field beside it: half of a 12-tile ditch
// stayed dry however long the pump ran.
test('a ditch keeps its water between its banks: two hours at a pump wet all of it, and it stays wet', () => {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony('BANKS', { w: 32, d: 8, zS: ZS }), L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  initRuntime(s);
  for (let x = 4; x <= 15; x++) place(s, 'ditch', x, 16, ZS);
  for (let y = 17; y <= 20; y++) place(s, 'ditch', 15, y, ZS);                    // and round a corner
  const at = idx(4, 16, ZS), ditch = () => { let n = 0; for (let x = 4; x <= 15; x++) if (dep(s, x, 16, ZS)) n++; for (let y = 17; y <= 20; y++) if (dep(s, 15, y, ZS)) n++; return n; };
  const land = () => { let n = 0; for (let i = ZS * PLANE; i < (ZS + 1) * PLANE; i++) if (L.fluid[i] & 7) n++; return n - ditch(); };
  const pump = (strokes) => { for (let k = 0; k < strokes; k++) { const v = L.fluid[at] & 7; if (v < 7) { L.fluid[at] = v + 1; activate(s, at); } step(s, 20); } };
  pump(60);
  assert.equal(ditch(), 16, 'wet from end to end'); assert.equal(land(), 0, 'and the field beside it is not under water');
  step(s, 24 * 600);
  assert.equal(ditch(), 16, 'a day later it is still wet');
  pump(200);
  assert.ok(land() > 0, 'brim full, it spills over');
});

/** A flat field: 32 x 32 x 3, grass on z 1, all grain at full growth; a ditch at (10, 10) and one at (25, 25) kept dry. */
function field(wetDitchOn = true) {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony('IRR', { w: 32, d: 3, zS: 1 });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < 1 ? TER.ROCK : z === 1 ? TER.GRASS : TER.AIR; }
  initRuntime(s);
  const grain = plantCode('grain');
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const i = idx(x, y, 1); s.L.plant[i] = grain; s.L.growth[i] = 255; }
  place(s, 'ditch', 10, 10, 1); place(s, 'ditch', 25, 25, 1);
  if (wetDitchOn) s.L.fluid[idx(10, 10, 1)] = 1;
  return s;
}

test('irrigated yield +20 % within 3 tiles of a wet ditch only', (t) => {
  // the C4.2 ditch bonus (plantYield); with FARM2 on (since v0.8.1) a grow zone's irrigation replaces it (farm2.test.mjs)
  setFarm2(false); t.after(() => setFarm2(null));
  const s = field(true), dry = field(false);
  assert.ok(wetDitch(s, idx(10, 10, 1)) && !wetDitch(s, idx(25, 25, 1)) && !wetDitch(dry, idx(10, 10, 1)));
  let inSum = 0, baseIn = 0, cells = 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const i = idx(x, y, 1), near = Math.max(Math.abs(x - 10), Math.abs(y - 10)) <= IRRIGATE.reach;
    assert.equal(irrigated(s, i), near, `reach at ${x},${y}`);
    const a = plantYield(s, i).n, b = plantYield(dry, i).n;
    assert.equal(b, 12, 'dry: the plain yield');
    if (near) { assert.ok(a === 14 || a === 15, `irrigated tile yields 14.4 rounded by a hash, got ${a}`); inSum += a; baseIn += b; cells++; } else assert.equal(a, b, `outside reach unchanged at ${x},${y}`);
  }
  assert.equal(cells, 49);
  const pct = (inSum * 100) / baseIn;
  console.log(`irrigated yield ${pct.toFixed(1)} % of dry over ${cells} tiles`);
  assert.ok(Math.abs(pct - IRRIGATE.pct) <= 2, `a fifth more on average: ${pct}`);
});

test('an irrigated crop keeps full growth in a drought; a dry one loses it', async () => {
  const { plantsSystem } = await import('../../js/game/world/plants.js');
  const { setWorldStage: sws } = await import('../../js/game/world/worldrec.js');
  const s = field(true);
  sws('2');
  const w = s.colony.world || (s.colony.world = {});
  w.weather = Object.assign(w.weather || {}, { kind: 'drought', until: 1e9 });
  const { weatherKind } = await import('../../js/game/world/weather.js');
  assert.equal(weatherKind(s), 'drought', 'the scene is in a drought');
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) s.L.growth[idx(x, y, 1)] = 0;
  for (let t = 0; t < 64 * 60; t++) { s.tick = t; plantsSystem(s); }
  const g = (x, y) => s.L.growth[idx(x, y, 1)];
  let near = 0, far = 0;
  for (let y = 7; y <= 13; y++) for (let x = 7; x <= 13; x++) near += g(x, y);
  for (let y = 20; y <= 26; y++) for (let x = 20; x <= 26; x++) far += g(x, y);
  console.log(`drought growth: irrigated ${near}, dry ${far}`);
  assert.ok(near > far * 2, `irrigated ${near} vs dry ${far}`);
  sws('3');
});
void W;
