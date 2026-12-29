// v0.9 FLU (FLUIDS2, js/data/fluids2.js): liquid physics polish. Oracle: a pool settles flat (max - min <= 1) and then
// stops changing; water runs down holes, stairs and ramps (even a film at the lip); a source pushes water up a U-shape
// to (source level - 1) and no higher; magma meeting water turns to obsidian with a steam puff; floodgates and closed
// doors hold; a pump moves water and reports its flow an hour; Drain orders bail; puddles dry in Highsun; activeFloods
// names the river; flag off is the legacy step exactly; the step stays cheap; save and load mid-flood agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { resetBus } from '../../js/game/core/bus.js';
import { idx, TER, ROOF, N, PLANE, TER_MINEABLE } from '../../js/game/core/grid.js';
import { newBuilding } from '../../js/game/core/schema.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_DAY, DAYS_PER_SEASON } from '../../js/game/core/time.js';
import { installWorld, mineTile, refreshBuilding } from '../../js/game/world/terrain.js';
import { setWorldStage } from '../../js/game/world/worldrec.js';
import { setWorldContent, stoneId } from '../../js/game/world/defs.js';
import { CONTENT } from '../../js/data/index.js';
import { link, setLever, GATE } from '../../js/game/world/mechanisms.js';
import { FLOW, activate, activeCount, fluidStep, setFluids2, fluids2On, steamEvents, noteSteam } from '../../js/game/world/fluids.js';
import { waterAt, activeFloods, floodWarning, skySweep, drainInfo, flu2Rec, bailMark } from '../../js/game/world/fluids2.js';
import { pumpInfo, pumpStroke } from '../../js/game/world/pumps.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { saveBlob, loadBlob } from '../../js/game/save/colonysave.js';

const EXTRA = {
  floodgate: { id: 'floodgate', name: 'Floodgate', kind: 'construct', size: [1, 1], flags: ['wall', 'lockable', 'floodgate'] },
};
setWorldContent({ get: (k, id) => (k === 'structure' && EXTRA[id]) || CONTENT.get(k, id) });

const ZS = 4, ZT = ZS - 1;
/** 32 x 32 x 6: rock below zS, grass on zS with a river strip (x 0-12, y 10); `edit(L)` carves before the runtime. */
function world(seed = 'F2', edit = null, river = true) {
  resetBus(); setWorldStage('3'); installWorld();
  const s = createColony(seed, { w: 32, d: 6, zS: ZS });
  const L = s.L;
  L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; L.terrain[i] = z < ZS ? TER.ROCK : z === ZS ? TER.GRASS : TER.AIR; }
  if (river) for (let x = 0; x <= 12; x++) L.terrain[idx(x, 10, ZS)] = TER.SHALLOW;
  if (edit) edit(L);
  initRuntime(s);
  return s;
}
const dep = (s, x, y, z) => s.L.fluid[idx(x, y, z)] & 7;
const vol = (s) => { let n = 0; for (let i = 0; i < N; i++) if (!(s.L.fluid[i] & 8)) n += s.L.fluid[i] & 7; return n; };
function place(s, def, x, y, z, rot = 0) {
  const b = newBuilding(s.bld.length, def, x, y, rot, null, { z, st: 'done' });
  s.bld.push(b); refreshBuilding(s, b); return b;
}
const floor = (L, x, y, z) => { L.terrain[idx(x, y, z)] = TER.ROUGH; };
const pour = (s, x, y, z, d) => { s.L.fluid[idx(x, y, z)] = d; activate(s, idx(x, y, z)); };
const F2 = (fn) => { setFluids2(true); try { return fn(); } finally { setFluids2(null); } };

test('flag off: the legacy step exactly (slope 19 - x; FLUIDS2 ships on from v0.9.7)', () => {
  assert.equal(fluids2On(), true);
  setFluids2(false);
  try {
  const s = world('LEG');
  for (let x = 2; x <= 16; x++) mineTile(s, idx(x, 10, ZT));
  step(s, 400);
  for (let x = 13; x <= 16; x++) assert.equal(dep(s, x, 10, ZT), 19 - x, `legacy slope at x ${x}`);
  } finally { setFluids2(null); }
});

test('a pool settles flat (max - min <= 1), keeps its volume and then stops changing (no flicker)', () => F2(() => {
  const s = world('FLAT', (L) => { for (let x = 4; x <= 20; x++) for (let y = 4; y <= 6; y++) floor(L, x, y, ZT); }, false);
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 6; x++) pour(s, x, y, ZT, 7);
  const v0 = vol(s);
  let settled = -1;
  for (let k = 0; k < 600 && settled < 0; k++) { fluidStep(s, 'water'); if (!activeCount(s)) settled = k; }
  assert.ok(settled >= 0, 'the active set empties (it settles)');
  assert.equal(vol(s), v0, 'volume kept');
  let lo = 9, hi = 0;
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 20; x++) { const d = dep(s, x, y, ZT); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  assert.ok(hi - lo <= 1, `flat: ${lo}..${hi}`);
  // legacy leaves a slope in the same room
  setFluids2(false);
  const t = world('FLAT', (L) => { for (let x = 4; x <= 20; x++) for (let y = 4; y <= 6; y++) floor(L, x, y, ZT); }, false);
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 6; x++) pour(t, x, y, ZT, 7);
  for (let k = 0; k < 600; k++) fluidStep(t, 'water');
  let l2 = 9, h2 = 0;
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 20; x++) { const d = dep(t, x, y, ZT); l2 = Math.min(l2, d); h2 = Math.max(h2, d); }
  assert.ok(h2 - l2 >= 2, `legacy slope ${l2}..${h2}`);
  // a re-woken settled pool does not move (no oscillation)
  setFluids2(true);
  const snap = s.L.fluid.slice();
  for (let x = 4; x <= 20; x++) activate(s, idx(x, 5, ZT));
  for (let k = 0; k < 40; k++) fluidStep(s, 'water');
  assert.deepEqual(s.L.fluid, snap, 'a woken flat pool stays put');
}));

test('water runs down a hole, a down stair and a ramp top into the level below; a film runs over the lip', () => F2(() => {
  const s = world('DOWN', (L) => {
    for (let x = 4; x <= 14; x++) floor(L, x, 5, ZT);
    for (let x = 4; x <= 14; x++) floor(L, x, 5, ZT - 1);
    L.terrain[idx(8, 5, ZT)] = TER.AIR;          // a hole
    L.terrain[idx(11, 5, ZT)] = TER.RAMP_TOP;    // a ramp top over a ramp
    L.terrain[idx(11, 5, ZT - 1)] = TER.RAMP;
    L.terrain[idx(14, 5, ZT)] = TER.STAIR_D; L.terrain[idx(14, 5, ZT - 1)] = TER.STAIR_U;
  }, false);
  pour(s, 4, 5, ZT, 7); pour(s, 5, 5, ZT, 7);
  for (let k = 0; k < 400; k++) fluidStep(s, 'water');
  let up = 0, down = 0;
  for (let x = 4; x <= 14; x++) { up += dep(s, x, 5, ZT); down += dep(s, x, 5, ZT - 1); }
  assert.equal(up + down, 14);
  assert.ok(down >= 11, `most water ran down (${down} below, ${up} above)`);
  for (let x = 9; x <= 14; x++) assert.equal(dep(s, x, 5, ZT), 0, `past the hole nothing stays up (x ${x})`);
  // a lone film beside a hole goes over the lip
  const t = world('LIP', (L) => { floor(L, 6, 6, ZT); L.terrain[idx(7, 6, ZT)] = TER.AIR; floor(L, 7, 6, ZT - 1); }, false);
  pour(t, 6, 6, ZT, 1);
  for (let k = 0; k < 20; k++) fluidStep(t, 'water');
  assert.equal(dep(t, 6, 6, ZT), 0); assert.equal(dep(t, 7, 6, ZT - 1), 1);
}));

test('pressure: a source pushes water up a U-shape to (source level - 1) and never higher', () => F2(() => {
  // source chamber (2, 5, 3); a shaft at x 3 down to z 1; a tunnel at z 1 to x 8; an open shaft at x 8 up past z 4
  const s = world('PRESS', (L) => {
    floor(L, 2, 5, 3); L.terrain[idx(3, 5, 3)] = TER.AIR; L.terrain[idx(3, 5, 2)] = TER.AIR;
    for (let x = 3; x <= 8; x++) floor(L, x, 5, 1);
    for (let z = 2; z <= 4; z++) L.terrain[idx(8, 5, z)] = TER.AIR;
  }, false);
  s.L.fluid[idx(2, 5, 3)] = 16 | 7; activate(s, idx(2, 5, 3));
  for (let k = 0; k < 800; k++) fluidStep(s, 'water');
  assert.equal(dep(s, 8, 5, 1), 7, 'the bottom fills');
  assert.equal(dep(s, 8, 5, 2), 7, 'the far arm rises to source level - 1');
  assert.equal(dep(s, 8, 5, 3), 0, 'and no higher');
  assert.equal(dep(s, 8, 5, 4), 0);
  // legacy: no pressure, the far arm only gets the floor
  setFluids2(false);
  const t = world('PRESS', (L) => {
    floor(L, 2, 5, 3); L.terrain[idx(3, 5, 3)] = TER.AIR; L.terrain[idx(3, 5, 2)] = TER.AIR;
    for (let x = 3; x <= 8; x++) floor(L, x, 5, 1);
    for (let z = 2; z <= 4; z++) L.terrain[idx(8, 5, z)] = TER.AIR;
  }, false);
  t.L.fluid[idx(2, 5, 3)] = 16 | 7; activate(t, idx(2, 5, 3));
  for (let k = 0; k < 800; k++) fluidStep(t, 'water');
  assert.equal(dep(t, 8, 5, 2), 0, 'legacy water never rises');
}));

test('magma spreads slowly and turns to obsidian where water meets it, with a steam puff', () => F2(() => {
  const s = world('MAG', (L) => { for (let x = 4; x <= 16; x++) floor(L, x, 5, ZT); }, false);
  pour(s, 4, 5, ZT, 8 | 7);
  for (let k = 0; k < 6; k++) fluidStep(s, 'all');
  let reach = 0;
  for (let x = 5; x <= 16; x++) if (dep(s, x, 5, ZT)) reach = x;
  assert.ok(reach <= 8, `magma creeps (reached x ${reach})`);
  pour(s, 9, 5, ZT, 7); pour(s, 10, 5, ZT, 7);
  for (let k = 0; k < 200; k++) fluidStep(s, 'all');
  const ob = stoneId('obsidian');
  let rocks = 0;
  for (let x = 5; x <= 16; x++) if (s.L.terrain[idx(x, 5, ZT)] === TER.ROCK) { rocks++; assert.equal(s.L.mat[idx(x, 5, ZT)], ob, 'obsidian'); }
  assert.ok(rocks >= 1, 'obsidian formed');
  assert.ok(steamEvents(s).length >= 1, 'a steam puff');
  // v0.9.7 W10-SHIP: each puff is also a 'steam' event, so the worker's mirror can draw it (noteSteam, once per puff)
  const ev = s.rt.events.filter((e) => e.name === 'steam');
  assert.ok(ev.length >= steamEvents(s).length && ev.length >= 1, 'a steam event for each puff');
  const m = { tick: s.tick };
  for (const e of ev) { noteSteam(m, e.data.i, e.tick); noteSteam(m, e.data.i, e.tick); }
  assert.equal(steamEvents(m).length, steamEvents(s).length, 'the mirror records each puff once');
  assert.equal(waterAt(s, idx(4, 5, ZT)).kind, 'magma');
}));

test('a closed floodgate and a closed door hold water; the lever opens the gate', () => F2(() => {
  const s = world('GATE');
  for (let x = 2; x <= 24; x++) mineTile(s, idx(x, 10, ZT));
  const gate = place(s, 'floodgate', 14, 10, ZT), lever = place(s, 'lever', 14, 12, ZT + 2);
  place(s, 'door', 20, 10, ZT);
  assert.equal(link(s, gate.id, lever.id), null);
  step(s, 400);
  assert.ok(dep(s, 13, 10, ZT) > 0);
  for (let x = 15; x <= 24; x++) assert.equal(dep(s, x, 10, ZT), 0, `gate holds at x ${x}`);
  setLever(s, lever.id, GATE.OPEN);
  step(s, 40);
  const fl = activeFloods(s);
  assert.ok(fl.length >= 1 && fl[0].from === 'river', `flood named (${fl[0] && fl[0].from})`);
  const w = floodWarning(s);
  assert.ok(w && w.key === 'flu2.warn.river' && w.tile.length === 3, JSON.stringify(w));
  step(s, 600);
  assert.ok(dep(s, 19, 10, ZT) > 0, 'released up to the door');
  for (let x = 21; x <= 24; x++) assert.equal(dep(s, x, 10, ZT), 0, `door holds at x ${x}`);
}));

test('a pump moves water and reports its flow an hour; waterAt reads depth and flow', () => F2(() => {
  const ZB = ZS - 2;
  const s = world('PUMP', null, false);
  for (const [x, z] of [[10, ZB], [10, ZT], [11, ZT]]) mineTile(s, idx(x, 10, z));
  s.L.fluid[idx(10, 10, ZB)] = 5;
  const pump = place(s, 'pump', 10, 10, ZT, 1);
  const info = pumpInfo(s, pump);
  assert.equal(info.state, 'ok'); assert.equal(info.powered, false); assert.equal(info.needsWorker, true); assert.equal(info.perHour, 30);
  assert.ok(pumpStroke(s, pump));
  assert.equal(dep(s, 10, 10, ZB), 4); assert.equal(dep(s, 11, 10, ZT), 1);
  const a = waterAt(s, idx(10, 10, ZB));
  assert.equal(a.depth, 4); assert.equal(a.kind, 'water'); assert.equal(a.source, false);
  assert.equal(waterAt(s, idx(5, 5, ZT)).kind, 'none');
}));

test('Drain orders bail a flooded room; puddles dry in Highsun; rain tops them up', () => F2(() => {
  const s = world('DRAIN', (L) => { for (let x = 4; x <= 8; x++) floor(L, x, 5, ZT); }, false);
  for (let x = 4; x <= 8; x++) pour(s, x, 5, ZT, 3);
  s.col.push({ id: 1, x: 0, y: 0, z: ZT });
  assert.equal(applyCommand(s, { t: 'flu2', op: 'drain', rect: { x0: 4, y0: 5, x1: 8, y1: 5, z: ZT } }).ok, true);
  assert.equal(drainInfo(s)[0].water, 15);
  // v0.9.8: nobody bails by magic any more: the mark waits for a bucket carrier (givers/bail.js)
  step(s, 50 * 20);
  assert.equal(vol(s), 15, 'no one carried a bucket');
  assert.equal(drainInfo(s)[0].bailers, 0);
  // a carrier's beats (the bail toil calls bailMark once every FLU2.drain.every ticks) empty it; the beat then drops the mark
  const m = flu2Rec(s).drain[0];
  for (let k = 0; k < 15; k++) assert.ok(bailMark(s, m) >= 0);
  assert.equal(bailMark(s, m), -1);
  step(s, 50 * 2);
  assert.equal(vol(s), 0);
  assert.equal(flu2Rec(s), null, 'the mark clears itself and the record goes');
  // Highsun: an open-sky puddle on the surface dries
  const t = world('SUN', null, false);
  t.tick = DAYS_PER_SEASON * TICKS_PER_DAY;
  for (let x = 2; x <= 30; x++) t.L.fluid[idx(x, 20, ZS)] = 1;
  let n = 0;
  for (let h = 0; h < 6; h++) { n += skySweep(t, ZS, 'evap'); t.tick += 600; }
  assert.ok(n >= 10, `puddles dried (${n})`);
  const r = skySweep(t, ZS, 'rain');
  assert.ok(r >= 0);
  // flag off: the command refuses
  setFluids2(false);
  assert.equal(applyCommand(s, { t: 'flu2', op: 'drain', rect: { x0: 4, y0: 5, x1: 8, y1: 5, z: ZT } }).ok, false);
}));

test('tick cost: the FLUIDS2 step stays within a small bound of the legacy step', () => {
  // a 30 x 30 x 2 cellar soaked from 400 pours: about 1,500 active voxels; the first 12 steps (the busy ones) of 20 runs
  const run = (on) => {
    setFluids2(on);
    let ms = 0, cells = 0;
    for (let r = 0; r < 20; r++) {
      const s = world('COST', (L) => { for (let x = 1; x <= 30; x++) for (let y = 1; y <= 30; y++) { floor(L, x, y, ZT); floor(L, x, y, ZT - 1); } }, false);
      for (let x = 1; x <= 30; x++) for (let y = 1; y <= 30; y++) { if ((x + y) % 3 === 0) pour(s, x, y, ZT, 7); if ((x * y) % 4 === 1) pour(s, x, y, ZT - 1, 6); }
      const t0 = performance.now();
      for (let k = 0; k < 12; k++) cells += fluidStep(s, 'water').done;
      ms += performance.now() - t0;
    }
    setFluids2(null);
    return { ms: ms / 240, cells: Math.round(cells / 240) };
  };
  run(false); run(true);   // warm up
  const off = run(false), on = run(true);
  console.log(`# fluid step: legacy ${off.ms.toFixed(3)} ms (${off.cells} cells), FLUIDS2 ${on.ms.toFixed(3)} ms (${on.cells} cells) per step`);
  assert.ok(on.ms < Math.max(off.ms * 4, 1), `FLUIDS2 ${on.ms.toFixed(3)} ms vs legacy ${off.ms.toFixed(3)} ms`);
});

// v0.12.3: flood water never left open ground (no drought, no drying) and each rain laid one more step on it, up to the
// depth that stops walkers: a camp by a river stood cut off from its own food two tiles away and starved on day 9.
test('open ground soaks a flood up in about a day; rain leaves only puddles on it; dug stone keeps its water', () => F2(() => {
  const s = world('SOAK', (L) => { for (let x = 4; x <= 8; x++) { L.terrain[idx(x, 25, ZS)] = TER.AIR; floor(L, x, 25, ZT); }
    for (let x = 20; x <= 25; x++) for (const y of [23, 26]) { L.terrain[idx(x, y, ZS)] = TER.ROUGH; L.roof[idx(x, y, ZS)] = ROOF.BUILT; } }, false);
  const flood = (d) => { for (let y = 2; y <= 20; y++) for (let x = 2; x <= 28; x++) s.L.fluid[idx(x, y, ZS)] = d; };
  const top = () => { let hi = 0, n = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = dep(s, x, y, ZS); if (d) n++; hi = Math.max(hi, d); } return { hi, n }; };
  // a clear Thaw: no drought and no Highsun is needed
  flood(3);
  for (let h = 0; h < 12; h++) { skySweep(s, ZS, null); s.tick += 600; }
  const half = top();
  assert.ok(half.n > 0 && half.hi <= 3, 'a flood is not gone in a blink: ' + JSON.stringify(half));
  for (let h = 0; h < 18; h++) { skySweep(s, ZS, null); s.tick += 600; }
  assert.ok(top().n < 5, 'after a day and a bit the ground is dry: ' + JSON.stringify(top()));
  // rain on wet ground: puddles, never water that stops a walker
  flood(2);
  for (let h = 0; h < 30; h++) { skySweep(s, ZS, 'rain'); s.tick += 600; }
  assert.ok(top().hi <= 2, 'rain leaves puddles: ' + JSON.stringify(top()));
  // a yard cut into a hill (stone under the open sky, at ground level) dries like the land; on a laid floor only a film dries
  for (let x = 4; x <= 14; x++) { s.L.terrain[idx(x, 28, ZS)] = TER.ROUGH; s.L.fluid[idx(x, 28, ZS)] = 2; s.L.floor[idx(x, 30, ZS)] = 1; s.L.fluid[idx(x, 30, ZS)] = 2; }
  for (let h = 0; h < 30; h++) { skySweep(s, ZS, 'rain'); s.tick += 600; }
  for (let x = 4; x <= 14; x++) for (const y of [28, 30]) assert.ok(dep(s, x, y, ZS) <= 2, `rain on a yard: ${dep(s, x, y, ZS)} at ${x},${y}`);
  for (let h = 0; h < 30; h++) { skySweep(s, ZS, null); s.tick += 600; }
  let yard = 0;
  for (let x = 4; x <= 14; x++) { if (dep(s, x, 28, ZS)) yard++; assert.equal(dep(s, x, 30, ZS), 2, 'a laid floor holds a pool'); s.L.fluid[idx(x, 30, ZS)] = 1; }
  assert.ok(yard <= 1, `the yard is dry (${yard} wet)`);
  // under a roof at ground level a film on stone dries, and a room filled on purpose keeps its water
  for (let x = 20; x <= 25; x++) { s.L.fluid[idx(x, 23, ZS)] = 1; s.L.fluid[idx(x, 26, ZS)] = 5; }
  for (let h = 0; h < 30; h++) { skySweep(s, ZS, null); s.tick += 600; }
  for (let x = 4; x <= 14; x++) assert.equal(dep(s, x, 30, ZS), 0, 'the film on the laid floor is gone');
  for (let x = 20; x <= 25; x++) { assert.equal(dep(s, x, 23, ZS), 0, 'the film is gone'); assert.equal(dep(s, x, 26, ZS), 5, 'the filled room holds'); }
  // a pit cut into stone holds water in dry weather, and rain fills it
  for (let x = 4; x <= 8; x++) s.L.fluid[idx(x, 25, ZT)] = 1;
  for (let h = 0; h < 10; h++) { skySweep(s, ZT, null); s.tick += 600; }
  for (let x = 4; x <= 8; x++) assert.equal(dep(s, x, 25, ZT), 1, 'the pit keeps its water');
  let up = 0;
  for (let h = 0; h < 10; h++) { up += skySweep(s, ZT, 'rain'); s.tick += 600; }
  assert.ok(up > 5, 'rain fills the pit');
}));

test('save and load mid-flood (FLUIDS2, a Drain mark) continue identically', async () => {
  setFluids2(true);
  try {
    installSim({ stage: '2', reset: true, checks: false });
    const s = foundColony({ seed: 'FLU2S', name: 'Wet Hold', d: 20 });
    let hole = -1;
    for (let i = PLANE; i < s.L.fluid.length && hole < 0; i++) if ((s.L.fluid[i] & 7) >= 2 && TER_MINEABLE[s.L.terrain[i - PLANE]]) hole = i - PLANE;
    assert.ok(hole >= 0);
    mineTile(s, hole);
    step(s, 60);
    const z = (hole / PLANE) | 0, x = hole % s.w, y = ((hole % PLANE) / s.w) | 0;
    assert.equal(applyCommand(s, { t: 'flu2', op: 'drain', rect: { x0: Math.max(0, x - 2), y0: Math.max(0, y - 2), x1: x + 2, y1: y + 2, z } }).ok, true);
    assert.ok(activeCount(s) > 0);
    const loaded = await loadBlob(await saveBlob(s));
    assert.equal(stateHash(loaded), stateHash(s));
    for (let k = 0; k < 3; k++) { step(s, 150); step(loaded, 150); assert.equal(stateHash(loaded), stateHash(s), `differs at +${(k + 1) * 150}`); }
  } finally { setFluids2(null); }
});
