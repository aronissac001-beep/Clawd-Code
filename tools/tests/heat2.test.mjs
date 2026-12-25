// v0.9 HEAT: heat and temperature you can manage (flag HEAT2, forced on per test with world/fuel.js setHeat2 and back
// after). The room model explained (roomTempInfo sums to the live temperature), insulation and padded doors cut the
// loss, a vent moves a forge's heat through a wall, the fire modes (Keep lit / Only when cold / Off), cold colonists
// reach a heated room, a save round trip, the flag-off guarantee and the tick cost at 200 colonists. Small 32 x 32 x 5
// holds: rock everywhere, rooms carved on level Z (no sky reaches them: the ground holds them at the band's 12 C).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { step } from '../../js/game/core/sim.js';
import { idx, TER, ctrW } from '../../js/game/core/grid.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { newColonist, WORK_IDS, FIX } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { roomTempInfo, tempRebuild, temperaturePass, outdoorTemp, tempAt, comfortOf } from '../../js/game/world/temperature.js';
import * as F from '../../js/game/world/fuel.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { validate } from '../../js/data/schema.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { HEAT2 as FLAG } from '../../js/game/core/flags.js';
import { HEAT2 } from '../../js/data/heat2.js';
import { NEED } from '../../js/game/people/needs.js';
import { nearestWarmRoom, coldPeople, seekWarmthJob } from '../../js/game/people/needjobs.js';
import { roomTempLine, fireModeLine, coldLine } from '../../js/ui/heat2text.js';

const Z = 2;
const on = (fn) => { F.setHeat2(true); try { return fn(); } finally { F.setHeat2(null); } };
const off = (fn) => { F.setHeat2(false); try { return fn(); } finally { F.setHeat2(null); } };

/**
 * Level Z carved: room A x 2-12, y 2-8 and room B x 2-12, y 10-14 (a rock wall at y 9 between them); a corridor from
 * (13, 5) east to the map edge is outdoors (room 0): A's door to it at (13, 5). opts.ab: a door at (7, 9) joins A and B.
 */
function hold(seed, opts = {}) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 2; y <= 14; y++) for (let x = 2; x <= 12; x++) if (y !== 9) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;
  for (let x = 13; x < 32; x++) s.L.terrain[idx(x, 5, Z)] = TER.ROUGH;
  if (opts.ab) s.L.terrain[idx(7, 9, Z)] = TER.ROUGH;
  s.L.fog.fill(255);
  s.tick = 22 * TICKS_PER_HOUR;   // night
  initRuntime(s);
  setHoldCentre(s, 6, 5, Z);
  done(s, opts.door || 'door', 13, 5);
  if (opts.ab) done(s, 'door', 7, 9);
  return s;
}
const done = (s, def, x, y, init = {}) => addBuilding(s, def, x, y, 0, null, { st: 'done', z: Z, ...init });
const settle = (s) => { initRuntime(s); return s; };
const rid = (s, x, y) => s.rt.room[idx(x, y, Z)];
const sumC = (a) => a.reduce((t, x) => t + x.c, 0);
function person(s, x, y, warmth) {
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(x), y: ctrW(y), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = 0;
  c.sched.fill(1);
  c.custom = true;
  if (warmth !== undefined) c.need[NEED.warmth] = warmth * FIX;
  s.col.push(c);
  return c;
}

test('HEAT data: four rows, validated; the flag ships on (v0.9.7)', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(FLAG, true);   // v0.9.7 ships it on
  for (const id of ['heat_vent', 'padded_door', 'draft_curtain', 'panel_wall']) assert.ok(CONTENT.get('structure', id), id);
  assert.ok(HEAT2.leak.padded_door < HEAT2.leak.door && HEAT2.leak.draft_curtain < HEAT2.leak.door);
});

test('room temperature explained: base + heat - lost is the live temperature, and the rebuild agrees', () => on(() => {
  const s = hold('H2-EXPLAIN');
  done(s, 'hearth', 5, 3, { fuel: TICKS_PER_DAY });
  done(s, 'brazier', 10, 7, { fuel: TICKS_PER_DAY });
  settle(s);
  const id = rid(s, 3, 3), info = roomTempInfo(s, id);
  assert.equal(info.temp, s.rt.roomTemp[id], 'the explanation is the live value');
  assert.equal(info.temp, info.base + sumC(info.sources) - sumC(info.losses), 'one line sums');
  const b = roomTempInfo(s, rid(s, 3, 12));
  assert.equal(info.baseKind, 'ground'); assert.equal(info.base, b.base, 'dug deep: the band\'s steady warmth');
  assert.notEqual(info.base, info.outdoor);
  assert.equal(info.outdoor, outdoorTemp(s.tick, s));
  assert.deepEqual(info.sources.map((x) => [x.def, x.n]), [['hearth', 1], ['brazier', 1]]);
  const n = s.rt.rooms[id].n;
  assert.equal(info.sources[0].c, Math.trunc(Math.trunc(600 * HEAT2.gainPct / 100) / n));
  const door = info.losses.find((x) => x.kind === 'door');
  assert.ok(door && door.n === 1 && door.c > 0, 'heat leaks out through the door');
  assert.ok(!info.losses.some((x) => x.kind === 'wall'), 'rock walls hold heat');
  assert.equal(info.comfort, comfortOf(info.temp)); assert.equal(info.comfortAt, 14);
  assert.ok(info.temp >= 14, `the great fire makes it comfortable (${info.temp})`);
  assert.deepEqual(tempRebuild(s).roomTemp, s.rt.roomTemp, 'C13: a rebuild from saved state is the same');
  assert.equal(tempAt(s, idx(5, 5, Z)), info.temp);
  // room B: no fire, no door: just the ground
  assert.deepEqual([b.temp, b.sources.length, b.losses.length], [b.base, 0, 0]);
  assert.ok(b.temp < 14 && b.comfort !== 'comfortable');
}));

test('insulation: rugs and a padded door cut the loss; a draft curtain closes an open doorway', () => on(() => {
  const mk = (opts, rugs) => {
    const s = hold('H2-INSUL', opts);
    done(s, 'hearth', 5, 3, { fuel: TICKS_PER_DAY });
    for (let k = 0; k < rugs; k++) done(s, 'rug', 3 + k, 7);
    settle(s);
    return roomTempInfo(s, rid(s, 3, 3));
  };
  const bare = mk({}, 0), rugs = mk({}, 3), padded = mk({ door: 'padded_door' }, 0), curtain = mk({ door: 'draft_curtain' }, 0);
  assert.equal(rugs.insulPct, 3 * HEAT2.insul.rug);
  assert.ok(rugs.leakPct < bare.leakPct, `rugs: leak ${rugs.leakPct} < ${bare.leakPct}`);
  assert.ok(sumC(rugs.losses) <= sumC(bare.losses) && rugs.temp >= bare.temp);
  assert.ok(padded.leakPct < bare.leakPct && sumC(padded.losses) < sumC(bare.losses), 'a padded door loses less');
  assert.ok(padded.temp > bare.temp, `padded ${padded.temp} > plain ${bare.temp}`);
  assert.ok(curtain.leakPct < bare.leakPct, 'a curtain closes the doorway and leaks less than a door');
  // with no door at all the hall is open to the corridor: outdoors, no room
  const s = hold('H2-OPEN');
  removeBuilding(s, s.bld.find((b) => b && b.def === 'door'));
  settle(s);
  assert.equal(rid(s, 3, 3), 0, 'an open doorway: no room to hold heat');
}));

test('a heat vent moves a forge\'s heat through the wall into the next room', () => on(() => {
  const build = (vent) => {
    installSim({ stage: '2', reset: true });
    const s = createColony('H2-VENT', { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
    s.L.mat.fill(3);
    for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;     // the small room V
    for (let y = 6; y <= 12; y++) for (let x = 2; x <= 12; x++) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;    // the forge room
    s.L.fog.fill(255); s.tick = 22 * TICKS_PER_HOUR;
    initRuntime(s);
    for (const x of [2, 5, 8]) done(s, 'bloomery', x, 9);
    if (vent) done(s, 'heat_vent', 3, 4);
    return settle(s);
  };
  const a = build(false), b = build(true);
  const va = roomTempInfo(a, rid(a, 3, 3)), vb = roomTempInfo(b, rid(b, 3, 3));
  const fa = roomTempInfo(a, rid(a, 6, 7)), fb = roomTempInfo(b, rid(b, 6, 7));
  const vs = vb.sources.find((x) => x.kind === 'vent');
  assert.ok(vs && vs.heat === Math.min(HEAT2.vent.max, Math.trunc(240 * HEAT2.vent.pct / 100)) && vs.c > 0, 'half the forge heat comes through');
  assert.ok(vb.temp > va.temp, `the vented room warms: ${va.temp} -> ${vb.temp}`);
  assert.ok(fb.temp < fa.temp, `the forge room cools: ${fa.temp} -> ${fb.temp}`);
  assert.ok(fb.losses.some((x) => x.kind === 'vent'));
  assert.equal(vb.temp, b.rt.roomTemp[vb.id]);
  assert.deepEqual(tempRebuild(b).roomTemp, b.rt.roomTemp);
}));

test('fire modes: Keep lit, Only when cold (banks when the room is warm), Off (no burn, no refuel)', () => on(() => {
  const s = hold('H2-MODES');
  const br = done(s, 'brazier', 10, 7, { fuel: TICKS_PER_DAY });
  settle(s);
  assert.equal(F.fireMode(s, br), 'on');
  assert.match(applyCommand(s, { t: 'heat2Mode', bId: s.bld.find((b) => b && b.def === 'door').id, mode: 'off' }).reason, /not a fire/);
  assert.ok(applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'cold' }).ok);
  assert.equal(F.fireMode(s, br), 'cold');
  assert.ok(F.isBurning(s, br), 'the hall is 12 C without it: it burns');
  // a great fire warms the hall: the brazier banks at its next check and burns nothing
  const gf = done(s, 'hearth', 5, 3, { fuel: 3 * TICKS_PER_DAY });
  step(s, 120);
  assert.equal(F.isBurning(s, br), false, 'banked: the hall is warm without it');
  const f0 = br.fuel;
  step(s, 600);
  assert.equal(br.fuel, f0, 'a banked fire burns nothing');
  removeBuilding(s, gf);
  step(s, 120);
  assert.ok(F.isBurning(s, br), 'cold again: it lights');
  assert.ok(applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'off' }).ok);
  br.fuel = 10;
  step(s, 240);
  assert.equal(F.isBurning(s, br), false);
  assert.equal(br.fuel, 10, 'off: no burn');
  assert.ok(!F.refuelTargets(s).includes(br.id), 'off: nobody hauls wood to it');
  assert.ok(applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'on' }).ok);
  assert.ok(F.refuelTargets(s).includes(br.id), 'Keep lit again: refuelled');
  assert.deepEqual(s.colony.heat2.m, [], 'Keep lit is the default: no entry');
  // a gone fire leaves no entry behind
  applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'cold' });
  removeBuilding(s, br);
  assert.deepEqual(s.colony.heat2.m, []);
}));

test('cold colonists reach a heated room (and the warm-room fallback finds it)', () => on(() => {
  const s = hold('H2-SEEK', { ab: true });
  done(s, 'hearth', 5, 3, { fuel: 3 * TICKS_PER_DAY });
  settle(s);
  const a = rid(s, 3, 3);
  assert.ok(s.rt.roomTemp[a] >= 14);
  const c = person(s, 10, 13, 15);
  const t = nearestWarmRoom(s, c);
  assert.ok(t >= 0 && s.rt.room[t] === a, 'the nearest warm room is the hall');
  assert.ok(seekWarmthJob(s, c), 'a seekWarmth job');
  const cp = coldPeople(s);
  assert.equal(cp.length, 1); assert.equal(cp[0].id, c.id); assert.equal(cp[0].reason, 'seeking');
  let inA = false;
  for (let k = 0; k < 40 && !inA; k++) { step(s, 60); inA = s.rt.room[idx(Math.floor(c.x / 32), Math.floor(c.y / 32), Z)] === a; }
  assert.ok(inA, 'walked to the heated hall');
}));

test('save and reload: the modes and the room model play on to the same hash', () => on(() => {
  const s = foundColony({ seed: 'H2-SAVE', name: 'Ember Hold' });
  const ce = s.colony.centre, z = ce.z | 0;
  const br = addBuilding(s, 'brazier', ce.x + 2, ce.y + 2, 0, null, { st: 'done', z, fuel: TICKS_PER_DAY });
  addBuilding(s, 'campfire', ce.x - 2, ce.y + 2, 0, null, { st: 'done', z, fuel: TICKS_PER_DAY });
  assert.ok(applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'cold' }).ok);
  step(s, 300);
  const h = stateHash(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), h);
  assert.deepEqual(s2.colony.heat2, s.colony.heat2);
  step(s, 900); step(s2, 900);
  assert.equal(stateHash(s2), stateHash(s), 'continues the same');
}));

test('HEAT2 off: the legacy model, no record, the command refuses', () => off(() => {
  const run = () => {
    const s = hold('H2-LEGACY', { ab: true });
    const br = done(s, 'brazier', 10, 7, { fuel: TICKS_PER_DAY });
    settle(s);
    const id = rid(s, 3, 3);
    assert.equal(s.rt.roomTemp[id], roomTempInfo(s, rid(s, 3, 12)).base + Math.trunc(60 / s.rt.rooms[id].n), 'legacy: base + heat / tiles');
    assert.match(applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'off' }).reason, /not available/);
    person(s, 4, 12, 20);
    step(s, 900);
    assert.equal(s.colony.heat2, undefined);
    return stateHash(s);
  };
  const h = run();
  assert.equal(run(), h, 'deterministic');
  const g = on(() => { const s = hold('H2-LEGACY', { ab: true }); done(s, 'brazier', 10, 7, { fuel: TICKS_PER_DAY }); settle(s); person(s, 4, 12, 20); step(s, 900); return stateHash(s); });
  assert.notEqual(g, h, 'the flag does change play (the new model runs)');
}));

test('tick cost at 200 colonists: the room model and thermostat stay cheap', () => {
  const mk = () => {
    const s = hold('H2-BENCH', { ab: true });
    for (let k = 0; k < 6; k++) done(s, 'brazier', 3 + k, 3, { fuel: 3 * TICKS_PER_DAY });
    settle(s);
    for (let k = 0; k < 200; k++) person(s, 2 + (k % 11), k % 2 ? 4 + (k % 4) : 10 + (k % 4), 60);
    return s;
  };
  const time = (flag) => {
    const fn = () => { const s = mk(); if (flag) for (const b of s.bld) if (b && b.def === 'brazier') applyCommand(s, { t: 'heat2Mode', bId: b.id, mode: 'cold' }); step(s, 60); const t0 = performance.now(); step(s, 600); const dt = performance.now() - t0; let tp = performance.now(); for (let k = 0; k < 50; k++) temperaturePass(s); tp = (performance.now() - tp) / 50; return [dt, tp]; };
    return flag ? on(fn) : off(fn);
  };
  const [offT] = time(false), [onT, pass] = time(true);
  console.log(`# 600 ticks at 200 colonists: HEAT2 off ${offT.toFixed(0)} ms, on ${onT.toFixed(0)} ms; temperature pass ${pass.toFixed(2)} ms`);
  assert.ok(pass < 5, `the temperature pass stays under 5 ms (${pass.toFixed(2)})`);
  assert.ok(onT < offT * 1.5 + 200, `HEAT2 adds little to a tick (${offT.toFixed(0)} -> ${onT.toFixed(0)} ms)`);
});

test('the one-line explanation and the fire-mode words', () => on(() => {
  const s = hold('H2-LINE');
  done(s, 'hearth', 5, 3, { fuel: TICKS_PER_DAY });
  const br = done(s, 'brazier', 10, 7, { fuel: TICKS_PER_DAY });
  done(s, 'brazier', 11, 7, { fuel: TICKS_PER_DAY });
  settle(s);
  const line = roomTempLine(s, rid(s, 3, 3));
  console.log('# ' + line);
  assert.match(line, /: -?\d+\sC\. Outside -?\d+\sC\. .*Heat from 1 Great fire \+\d+ and 2 Braziers \+\d+, lost through 1 door -\d+\. Comfortable at 14\+\./);
  assert.ok(!/heat2\./.test(line), 'no missing key');
  assert.equal(fireModeLine(s, br), 'Keep lit: burning');
  applyCommand(s, { t: 'heat2Mode', bId: br.id, mode: 'off' });
  assert.equal(fireModeLine(s, br), 'Off: out, and not refuelled');
  assert.match(coldLine(s, { reason: 'noWarmPlace', temp: -4, warmth: 10 }), /nowhere warm/);
}));
