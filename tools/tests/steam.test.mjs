// C9.3b (EMBERCROWN-CITY.md 8.2 `steam`, `pumpworks`, 8.4, 12.10): the boiler and the screw pump stack.
// Oracle: a boiler makes power only with fuel and water; a neglected boiler bursts only after its warning letter; a pump
// stack lifts one level per pump, volume conserved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { TER, N, PLANE, W, idx } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { installWorld, refreshBuilding } from '../../js/game/world/terrain.js';
import { setWorldStage } from '../../js/game/world/worldrec.js';
import { FL } from '../../js/game/world/pass.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { hash32 } from '../../js/game/core/rand.js';
import { POWER, BOILER, powerNets, markPowerDirty, sourceMake, boilerHour, boilerFeed, boilerFuelWanted, boilerState, boilerWater, boilerSystem } from '../../js/game/world/power.js';
import { screwStack, stackStroke, stackState, stackPeriod, screwSystem, markScrewDirty, STACK } from '../../js/game/world/fluids.js';
import { setMech2 } from '../../js/game/world/mech2flag.js';

setMech2(false);   // v0.10.1 MEC: these hold the rules from before MECH2 (mech2.test.mjs has the new ones)

const ZS = 5;
function world(seed = 'STEAM') {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 8, zS: ZS });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  initRuntime(s);
  return s;
}
function place(s, def, x, y, z, rot = 0) {
  const b = newBuilding(s.bld.length, def, x, y, rot, null, { z, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b); markPowerDirty(s); markScrewDirty(s); return b;
}
const open = (s, x, y, z) => { s.L.terrain[idx(x, y, z)] = TER.AIR; };
const letters = (s) => s.rt.events.filter((e) => e.name === 'letter').map((e) => e.data);
const stoke = (s, b) => [{ id: 900, hp: {}, job: { i: 0, toils: [{ t: 'shift', b: b.id }] } }];

// ---- the boiler -----------------------------------------------------------------------------------------------------
/** A boiler (2x2 at x..x+1, y..y+1) on a gearbox line to a hoist (use 10). Water beside it when `wet`. */
function boilerScene(wet = true, seed = 'B') {
  const s = world(seed), z = ZS + 1;
  const b = place(s, 'boiler', 4, 4, z);
  place(s, 'gearbox', 6, 4, z);
  const h = place(s, 'hoist', 7, 4, z);
  if (wet) s.L.fluid[idx(3, 4, z)] = 5;
  return { s, b, h, z };
}
test('the boiler row: a source of 40, fed hourly', () => {
  assert.equal(POWER.boiler.make, 40); assert.equal(POWER.boiler.make, 4 * POWER.waterwheel.make, '4 x a wheel');
  assert.equal(BOILER.fuel, 1); assert.equal(BOILER.water, 1);
});
test('a boiler makes power only with fuel and water', () => {
  for (const [fuel, wet] of [[0, false], [10, false], [0, true], [10, true]]) {
    const { s, b, h } = boilerScene(wet, 'B' + fuel + wet);
    if (fuel) assert.equal(boilerFeed(s, b, 'wood', fuel), fuel);
    s.col = [];
    s.tick = TICKS_PER_HOUR; boilerHour(s, b);
    const net = powerNets(s).of.get(h.id);
    assert.ok(net, 'boiler, gearbox and hoist form a network');
    const on = fuel > 0 && wet;
    assert.equal(sourceMake(s, b), on ? 40 : 0, `fuel ${fuel} water ${wet}`);
    assert.equal(net.make, on ? 40 : 0);
    assert.equal(net.share, on ? 100 : 0);
    assert.equal(boilerState(b).fuel, on ? fuel - 1 : fuel, 'one hour of fuel burnt only when it fires');
  }
});
test('it boils off one depth step of plain water an hour and runs cold when the fuel or the water is gone', () => {
  const { s, b, z } = boilerScene(true);
  s.col = stoke(s, b);
  boilerFeed(s, b, 'charcoal', 2);   // 4 hours
  const wi = idx(3, 4, z);
  assert.equal(boilerWater(s, b), wi);
  const lit = [];
  for (let hr = 1; hr <= 6; hr++) { s.tick = hr * TICKS_PER_HOUR; boilerHour(s, b); lit.push(boilerState(b).lit); }
  assert.deepEqual(lit, [1, 1, 1, 1, 0, 0], '4 hours from 2 charcoal');
  assert.equal(s.L.fluid[wi] & FL.DEPTH, 1, '5 - 4 depth steps');
  boilerFeed(s, b, 'wood', 10);
  s.tick = 7 * TICKS_PER_HOUR; boilerHour(s, b); assert.equal(boilerState(b).lit, 1);
  s.tick = 8 * TICKS_PER_HOUR; boilerHour(s, b); assert.equal(boilerState(b).lit, 0, 'dry: no water touches it');
  assert.equal(boilerWater(s, b), -1);
  assert.equal(boilerState(b).fuel, 9, 'no fuel burnt while dry');
  // a source beside it never runs out
  s.L.fluid[wi] = FL.SOURCE | 7;
  for (let hr = 9; hr < 20; hr++) { s.tick = hr * TICKS_PER_HOUR; boilerHour(s, b); }
  assert.equal(s.L.fluid[wi], FL.SOURCE | 7);
  assert.equal(boilerState(b).fuel, 0);
});
test('fuel: the stoker fills it to the cap, never past it', () => {
  const { s, b } = boilerScene(true);
  assert.equal(boilerFuelWanted(s, b, 'wood'), BOILER.cap);
  assert.equal(boilerFeed(s, b, 'wood', 999), BOILER.cap);
  assert.equal(boilerFeed(s, b, 'coal', 5), 0);
  assert.equal(boilerFuelWanted(s, b, 'wood'), 0);
  assert.equal(boilerFeed(s, b, 'stone', 5), 0, 'not a fuel');
});
test('a neglected boiler warns, then bursts (cause neglect); a stoked one never does', () => {
  const { s, b } = boilerScene(true);
  s.L.fluid[idx(3, 4, ZS + 1)] = FL.SOURCE | 7;
  boilerFeed(s, b, 'wood', BOILER.cap); s.col = [];
  let warnHr = -1, burstHr = -1;
  for (let hr = 1; hr <= 30 && burstHr < 0; hr++) {
    s.tick = hr * TICKS_PER_HOUR;
    const n0 = letters(s).length, r = boilerHour(s, b), got = letters(s).slice(n0);
    if (got.some((l) => l.inc === 'boilerwarn')) warnHr = hr;
    if (r === 'burst') { burstHr = hr; assert.ok(got.some((l) => l.inc === 'boilerburst')); }
  }
  assert.equal(warnHr, BOILER.warnAt); assert.equal(burstHr, BOILER.burstAt);
  assert.equal(s.bld.some((o) => o && o.def === 'boiler'), false, 'the boiler is gone');
  // stoked: 200 hours, no letter
  const t = boilerScene(true, 'T');
  t.s.L.fluid[idx(3, 4, ZS + 1)] = FL.SOURCE | 7;
  t.s.col = stoke(t.s, t.b);
  for (let hr = 1; hr <= 200; hr++) { t.s.tick = hr * TICKS_PER_HOUR; if (hr % 40 === 1) boilerFeed(t.s, t.b, 'wood', 99); assert.equal(boilerHour(t.s, t.b), null); }
  assert.equal(letters(t.s).filter((l) => /^boiler/.test(l.inc)).length, 0);
});
test('property: over 300 random runs a boiler never bursts before its warning letter', () => {
  let bursts = 0, warns = 0;
  for (let run = 0; run < 300; run++) {
    const { s, b } = boilerScene(true, 'P' + run);
    s.L.fluid[idx(3, 4, ZS + 1)] = (hash32('w' + run) & 1) ? FL.SOURCE | 7 : 7;
    let warned = false, gone = false;
    for (let hr = 1; hr <= 60 && !gone; hr++) {
      const h = hash32(run + ':' + hr);
      if ((h & 7) === 0) boilerFeed(s, b, 'wood', (h >> 3) & 15);
      s.col = (h >> 8) % 5 === 0 ? stoke(s, b) : [];
      s.tick = hr * TICKS_PER_HOUR;
      const n0 = letters(s).length, r = boilerHour(s, b), got = letters(s).slice(n0);
      if (got.some((l) => l.inc === 'boilerwarn')) { warned = true; warns++; }
      if (r === 'burst') {
        assert.ok(warned, `run ${run}: burst at hour ${hr} with no warning letter first`);
        assert.ok(!got.some((l) => l.inc === 'boilerwarn'), 'the warning comes in an earlier hour');
        gone = true; bursts++;
      }
      if (s.col.length) warned = false;   // stoking clears the warning
    }
  }
  assert.ok(bursts > 0 && warns > 0, `the property is exercised (${bursts} bursts, ${warns} warnings)`);
});
test('boilerSystem runs once a game hour, and a hold with no boiler is untouched', () => {
  const s = world('NONE');
  place(s, 'gearbox', 6, 4, ZS + 1);
  const before = JSON.stringify(s.bld);
  for (let t = 0; t < 3 * TICKS_PER_HOUR; t++) { s.tick = t; boilerSystem(s); }
  assert.equal(JSON.stringify(s.bld), before);
  const { s: s2, b } = boilerScene(true);
  boilerFeed(s2, b, 'wood', 5); s2.col = [];
  for (let t = 1; t < 3 * TICKS_PER_HOUR + 1; t++) { s2.tick = t; boilerSystem(s2); }
  assert.equal(boilerState(b).fuel, 2, 'three hours, three hours of fuel');
});

// ---- the screw pump stack -------------------------------------------------------------------------------------------
/** n screw pumps stacked at (5, 5, z0..z0+n-1) facing east, each beside a gearbox column fed by `wheels` water wheels. */
function stackScene(n, wheels = 1, seed = 'S') {
  const s = world(seed + n), z0 = 1;
  for (let k = 0; k < n; k++) { open(s, 5, 5, z0 + k); open(s, 6, 5, z0 + k); open(s, 4, 5, z0 + k); place(s, 'screwpump', 5, 5, z0 + k, 1); }
  for (let k = 0; k < n; k++) place(s, 'gearbox', 5, 6, z0 + k);
  for (let w = 0; w < wheels; w++) { place(s, 'waterwheel', 6, 7 + w, z0, 0); place(s, 'gearbox', 5, 7 + w, z0); }
  open(s, 5, 5, z0 - 1);
  return { s, z0 };
}
test('a pump stack lifts one level per pump', () => {
  for (let n = 1; n <= 5; n++) {
    const { s, z0 } = stackScene(n, 3);
    for (const b of s.bld.filter((o) => o.def === 'screwpump')) {
      const st = screwStack(s, b);
      assert.equal(st.levels, n); assert.equal(st.pumps.length, n);
      assert.equal(st.intake, idx(5, 5, z0 - 1));
      assert.equal(st.outlet, idx(6, 5, z0 + n - 1), 'beside the top pump in its facing');
      assert.equal(((st.outlet / PLANE) | 0) - ((st.intake / PLANE) | 0), n, `${n} pumps lift ${n} levels`);
    }
  }
});
test('volume conserved; overload slows a stack; an unpowered stack does nothing', () => {
  const { s, z0 } = stackScene(3, 3);
  const bot = s.bld.find((o) => o.def === 'screwpump' && o.z === z0), st = screwStack(s, bot);
  s.L.fluid[st.intake] = 7; s.L.fluid[idx(10, 10, 2)] = 3;
  const total = () => { let t = 0; for (let i = 0; i < N; i++) t += s.L.fluid[i] & FL.DEPTH; return t; };
  const t0 = total();
  assert.equal(stackState(s, st), 'ok');
  const period = stackPeriod(s, st);
  assert.equal(period, STACK.stroke, '3 wheels (30) drive 3 pumps (15) at full share');
  let strokes = 0;
  for (let t = 1; t <= period * 10; t++) { s.tick = t; const d0 = s.L.fluid[st.outlet]; screwSystem(s); if (s.L.fluid[st.outlet] !== d0) strokes++; assert.equal(total(), t0, 'volume conserved at every tick'); }
  assert.equal(strokes, 7, 'seven depth steps up, then the intake is dry');
  assert.equal(s.L.fluid[st.outlet] & FL.DEPTH, 7); assert.equal(s.L.fluid[st.intake], 0);
  assert.equal(stackState(s, st), 'dry');
  // overload slows it: one wheel (10) for 3 pumps (15) -> share 66
  const o = stackScene(3, 1, 'O'); const ost = screwStack(o.s, o.s.bld.find((b) => b.def === 'screwpump'));
  assert.equal(stackPeriod(o.s, ost), Math.ceil((STACK.stroke * 100) / 66));
  // no drive: a stack with no gearbox network never turns
  const u = world('U'); for (let k = 0; k < 2; k++) { open(u, 5, 5, 1 + k); open(u, 6, 5, 1 + k); place(u, 'screwpump', 5, 5, 1 + k, 1); }
  const ust = screwStack(u, u.bld[0]); u.L.fluid[ust.intake] = 7;
  for (let t = 1; t < 200; t++) { u.tick = t; screwSystem(u); }
  assert.equal(stackState(u, ust), 'unpowered'); assert.equal(u.L.fluid[ust.intake], 7);
});
