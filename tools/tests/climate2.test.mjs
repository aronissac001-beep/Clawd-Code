// v0.11 COLD (docs/SYSTEMS-V10.md "How the modern age works"): the electric heater, the chiller, the grow lamp and the compressor,
// measured in rooms. (climate.test.mjs is the W2.4 test of a region's climate.) Unless a test says otherwise the current and the
// coolant are stand-ins (bindClimate); the last tests run the real dynamo wire and the real canister.
import './modernurl.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash, checkState } from '../../js/game/core/state.js';
import { step as stepSim } from '../../js/game/core/sim.js';
import { idx, TER, N, PLANE, ROOF, ctrW } from '../../js/game/core/grid.js';
import { newColonist, newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { TICKS_PER_HOUR as H, TICKS_PER_DAY as DAY } from '../../js/game/core/time.js';
import { all, def } from '../../js/game/core/content.js';
import { setModern } from '../../js/game/core/flags.js';
import { grantTech } from '../../js/game/colony/research.js';
import { spawn } from '../../js/game/work/items.js';
import { rotPct } from '../../js/game/work/rot.js';
import { workHooks } from '../../js/game/work/jobs.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { roomTempInfo, tempRebuild, tempFresh, outdoorTemp } from '../../js/game/world/temperature.js';
import { plantCode, stoneId } from '../../js/game/world/defs.js';
import { AIR3 } from '../../js/data/flow3.js';
import * as P from '../../js/game/world/plants.js';
import * as G from '../../js/game/world/gas.js';
import * as PI from '../../js/game/world/pipes.js';
import * as C from '../../js/game/world/climate.js';
import { AIR_HOOK as AIRQ } from '../../js/game/world/pipes.js';
import { chemPct, stow } from '../../js/game/colony/chemistry.js';
import * as EL from '../../js/game/world/current.js';
import { CLIMATE, CLIMATE_WORDS } from '../../js/data/climate.js';
import { ELECTRIC } from '../../js/data/modern.js';

const Z = 3, SEASON = 10 * DAY, G_EVERY = AIR3.every;
/** 48 x 48 x 6: grass on level Z under the open sky, rock below. Every technology known. */
function world(seed = 'COLD', { cur = 100, cool = 100, w = 48 } = {}) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w, d: 6, zS: Z });
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.L.mat.fill(3); s.L.fog.fill(255);
  s.colony.centre = { x: 24, y: 24, z: Z };
  for (const t of all('tech')) grantTech(s, t.id);
  initRuntime(s);
  bind(cur, cool);
  return s;
}
const bind = (cur, cool) => C.bindClimate({ current: cur === null ? null : typeof cur === 'function' ? cur : () => cur, coolant: cool === null ? null : () => cool });
const put = (s, d, x, y, rot = 0, z = Z) => addBuilding(s, d, x, y, rot, null, { st: 'done', z });
/** A walled, roofed room of the inner tiles x0-x1, y0-y1; at: { 'x,y': [def, rot] } instead of a wall there. */
function house(s, x0, y0, x1, y1, at = {}) {
  const out = {};
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
    if (x < x0 || x > x1 || y < y0 || y > y1) { if (s.rt.occ[idx(x, y, Z)] < 0) { const k = at[`${x},${y}`] || ['wall']; const b = put(s, k[0], x, y, k[1] || 0); if (at[`${x},${y}`]) out[k[0]] = b; } } else s.L.roof[idx(x, y, Z)] = ROOF.BUILT;
  }
  initRuntime(s);
  return out;
}
const rid = (s, x, y, z = Z) => s.rt.room[idx(x, y, z)];
const temp = (s, x, y, z = Z) => s.rt.roomTemp[rid(s, x, y, z)];
const cmd = (s, c) => applyCommand(s, c);
/** n ticks, and proof that they passed: a hold with nobody in it falls after some days and its clock stops, so its fall is put off. */
function step(s, n = 1) {
  const t = s.tick;
  for (let k = 0; k < n; k += H) { delete s.colony.fallSince; stepSim(s, Math.min(H, n - k)); }
  assert.equal(s.tick, t + n, 'the clock ran');
}
/** The caches say what a rebuild from the saved record says (C13). */
function sound(s) { const q = tempRebuild(s); assert.deepEqual(Array.from(s.rt.roomTemp), Array.from(q.roomTemp), 'room temperatures'); assert.deepEqual(Buffer.from(s.rt.heat.buffer).equals(Buffer.from(q.heat.buffer)), true, 'the open air'); }
function person(s, x, y, z = Z) {
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(x), y: ctrW(y), z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = 0;
  c.sched.fill(1); c.custom = true;
  s.col.push(c);
  return c;
}

test('data: four rows behind MODERN, their numbers, their words', () => {
  for (const id of ['heater', 'chiller', 'growlamp', 'compressor']) {
    const d = def('structure', id);
    assert.ok(d, id); assert.equal(d.gate, 'MODERN'); assert.ok(def('tech', d.tech), id); assert.ok(ELECTRIC[id].use > 0);
    assert.ok(!d.heat && !d.light && !d.fire && !d.fuel, `${id}: no flame, no fuel, no light`);
  }
  assert.deepEqual([def('structure', 'heater').tech, def('structure', 'chiller').tech, def('structure', 'growlamp').tech, def('structure', 'compressor').tech], ['refrigeration', 'refrigeration', 'growlamps', 'compressedair']);
  assert.deepEqual(def('structure', 'compressor').size, [2, 1]);
  for (const t of Object.values(CLIMATE_WORDS.why)) assert.ok(t.length <= 90 && t.endsWith('.'), t);
});

test('a 6 x 6 store keeps 2 C through all of high summer with one chiller, and food does not turn', () => {
  const s = world('COLD-STORE');
  s.tick = SEASON;   // the first day of the warmest season
  const { chiller: b } = house(s, 5, 5, 10, 10, { '4,7': ['door'], '7,11': ['chiller'] });
  step(s, 4 * H);
  const seen = [], out = [], pct = [];
  for (let h = 4; h < 240; h += 4) { step(s, 4 * H); seen.push(temp(s, 7, 7)); out.push(outdoorTemp(s.tick, s)); pct.push(C.climateState(s, b).pct); }
  assert.ok(Math.max(...out) >= 18, `a warm season: ${Math.max(...out)}`);
  assert.deepEqual([Math.min(...seen), Math.max(...seen)], [2, 2], `the store: ${seen}`);
  assert.ok(pct.every((p) => p === CLIMATE.quiet), `it only holds on: ${pct}`);
  assert.equal(C.climateState(s, b).words, 'Keeps the room at 2 C.'); assert.equal(C.climateWhy(s, b), null);
  assert.equal(rotPct(s, idx(7, 7, Z)), CLIMATE.rot.pct); sound(s);
  const r = roomTempInfo(s, rid(s, 7, 7));
  assert.equal(r.temp, 2); assert.ok(r.sources.some((x) => x.kind === 'machine' && x.def === 'chiller' && x.c < 0));
  // below freezing nothing turns at all, and it goes down to -10 and no further
  assert.ok(cmd(s, { t: 'aim', id: b.id, to: -5 }).ok); step(s, 2 * H);
  assert.equal(temp(s, 7, 7), -5); assert.equal(rotPct(s, idx(7, 7, Z)), 0);
  cmd(s, { t: 'aim', id: b.id, to: -40 }); step(s, 3 * H);
  assert.equal(C.aimOf(s, b), -10); assert.equal(temp(s, 7, 7), -10); sound(s);
});
test('a 6 x 6 bedroom keeps 18 C in the coldest week with one heater', () => {
  const s = world('COLD-BED');
  s.tick = 3 * SEASON;
  house(s, 5, 5, 10, 10, { '4,7': ['door'] });
  const b = put(s, 'heater', 5, 5); put(s, 'bed', 8, 5);
  initRuntime(s);
  assert.ok(temp(s, 7, 7) < 8, `cold before: ${temp(s, 7, 7)}`);
  step(s, 4 * H);
  const seen = [], out = [];
  for (let h = 0; h < 7 * 24; h += 2) { step(s, 2 * H); seen.push(temp(s, 7, 7)); out.push(outdoorTemp(s.tick, s)); }
  assert.ok(Math.min(...out) <= -5, `a hard week: ${Math.min(...out)}`);
  assert.deepEqual([Math.min(...seen), Math.max(...seen)], [18, 18], `${seen}`);
  assert.equal(s.rt.fires ? [...s.rt.fires].length : 0, 0, 'no flame');
  const a = G.gasAt(s, idx(7, 7, Z)); assert.equal(a.smoke, 0); sound(s);
  assert.equal(C.climateState(s, b).words, 'Holds the room at 18 C.');
  // turned down, the room follows; at 0 it does nothing
  cmd(s, { t: 'aim', id: b.id, to: 10 }); step(s, H); assert.equal(temp(s, 7, 7), 10);
});
test('what it cannot do, it says: no coolant, one room on both sides, no way for the heat, the wrong way round, too big, no current', () => {
  const s = world('COLD-WHY');
  const { chiller: b } = house(s, 5, 5, 10, 10, { '4,7': ['door'], '7,11': ['chiller'] });
  // in the middle of its room: the same air on both sides
  const mid = put(s, 'chiller', 8, 8);
  bind(100, 100); step(s, 4 * H);
  assert.equal(C.climateWhy(s, mid).key, 'climate.why.sameRoom'); assert.equal(C.climateState(s, mid).pct, 0); assert.equal(C.needPct(s, mid), 0, 'and takes no current');
  assert.equal(roomTempInfo(s, rid(s, 7, 7)).sources.length, 1, 'only the one in the wall works');
  assert.equal(temp(s, 7, 7), 2);
  removeBuilding(s, mid);
  // turned round it cools the open air: it says so, and the command turns it back
  assert.ok(cmd(s, { t: 'aim', id: b.id, turn: true }).ok); step(s, H);
  assert.deepEqual([C.climateWhy(s, b).key, C.climateWhy(s, b).fix], ['climate.why.turned', 'turn']);
  assert.ok(temp(s, 7, 7) > 5); assert.ok(cmd(s, { t: 'aim', id: b.id, turn: true }).ok); step(s, 4 * H);
  assert.equal(C.climateWhy(s, b), null); assert.equal(temp(s, 7, 7), 2);
  // no coolant: nothing at all; then no current: the cold lasts some hours
  bind(100, 0); step(s, 6 * H);
  assert.deepEqual([C.climateWhy(s, b).key, C.climateWhy(s, b).fix], ['climate.why.coolant', 'coolant']); assert.equal(C.needPct(s, b), 0);
  assert.ok(temp(s, 7, 7) > 5, `warm again: ${temp(s, 7, 7)}`);
  bind(100, 100); step(s, 5 * H); bind(0, 100); step(s, 2 * H);
  assert.equal(C.climateWhy(s, b).key, 'climate.why.noCurrent'); assert.equal(temp(s, 7, 7), 2, 'two hours later it is still cold');
  step(s, 5 * H); assert.ok(temp(s, 7, 7) > 5, 'seven hours later it is not'); sound(s);
  // a wall behind it
  bind(100, 100);
  for (const x of [6, 7, 8]) if (s.rt.occ[idx(x, 12, Z)] < 0) put(s, 'wall', x, 12);
  step(s, H); assert.equal(C.climateWhy(s, b).key, 'climate.why.behind');
  // a hall is too much for one
  const big = world('COLD-BIG'); big.tick = SEASON;
  const { chiller: c } = house(big, 5, 5, 24, 20, { '4,7': ['door'], '7,21': ['chiller'] });
  cmd(big, { t: 'aim', id: c.id, to: -10 }); step(big, 5 * H);
  assert.equal(C.climateWhy(big, c).key, 'climate.why.weak'); assert.ok(temp(big, 7, 7) > -10); sound(big);
  assert.equal(cmd(s, { t: 'aim', id: 0, to: 5 }).ok, false); assert.equal(C.aimOf(s, s.bld[0]), null);
});

test('its heat goes somewhere: the next room warms, never past 30 C, and half the current does half', () => {
  const s = world('COLD-HOT'); s.tick = 3 * SEASON;
  house(s, 5, 5, 10, 10, { '4,7': ['door'], '11,7': ['chiller'] });
  house(s, 12, 5, 17, 10, { '18,7': ['door'] });
  const b = s.bld.find((q) => q && q.def === 'chiller'), t0 = temp(s, 14, 7);
  put(s, 'heater', 5, 5); cmd(s, { t: 'aim', id: s.bld.find((q) => q && q.def === 'heater').id, to: 20 });
  initRuntime(s);
  step(s, 5 * H);
  const f = C.sidesOf(s, b);
  assert.ok(rid(s, 7, 7) !== rid(s, 14, 7) && s.rt.room[f.front] && s.rt.room[f.back]);
  assert.ok(Math.max(temp(s, 14, 7), temp(s, 7, 7)) > t0, `the far room is warmer: ${t0} -> ${temp(s, 14, 7)}, ${temp(s, 7, 7)}`);
  for (const r of s.rt.roomTemp) assert.ok(r === null || r <= 30); sound(s);
  // half the current
  const q = world('COLD-HALF', { cur: 50 }); q.tick = SEASON;
  const { chiller: c } = house(q, 5, 5, 16, 16, { '4,7': ['door'], '7,17': ['chiller'] });
  cmd(q, { t: 'aim', id: c.id, to: -10 }); step(q, 5 * H);
  const got = -roomTempInfo(q, rid(q, 7, 7)).sources.find((x) => x.def === 'chiller').c;
  bind(100, 100); step(q, 5 * H);
  const full = -roomTempInfo(q, rid(q, 7, 7)).sources.find((x) => x.def === 'chiller').c;
  assert.ok(full > 2 && Math.abs(full - 2 * got) <= 2, `half ${got}, full ${full}`);
});

const KEYS = { cool: 'water+ingot.copper' };
const LZ = 1;
/** A cellar 7 x 7 of earth two levels down (x, y 10-16), its grow zone made as a player makes it, a lamp in the middle and a heater in the corner. */
function cellar(seed, season, { lamp = true, heat = true, cur = 100 } = {}) {
  const s = world(seed, { cur }); s.tick = season * SEASON;
  for (let y = 10; y <= 16; y++) for (let x = 10; x <= 16; x++) { const i = idx(x, y, LZ); s.L.terrain[i] = TER.ROUGH; s.L.mat[i] = stoneId('loam'); }
  initRuntime(s);
  const at = (d, x, y) => put(s, d, x, y, 0, LZ), l = lamp ? at('growlamp', 13, 13) : null, h = heat ? at('heater', 10, 10) : null;
  initRuntime(s);
  return { s, l, h };
}
const zoneOn = (s, z, crop = 'hearthroot', r = { x0: 10, y0: 10, x1: 16, y1: 16 }) => { const q = cmd(s, { t: 'zone', op: 'new', type: 'grow', rect: { ...r, z } }); if (q.ok) s.zones.find((o) => o && o.id === q.zoneId).crop = crop; return q; };
/** A grower without legs: every hour what is ripe is cut and what is bare and allowed is sown. Units cut in `days`. */
function farm(s, z, crop, days) {
  const code = plantCode(crop);
  let n = 0;
  for (let h = 0; h < days * 24; h++) {
    for (let y = 10; y <= 16; y++) for (let x = 10; x <= 16; x++) {
      const i = idx(x, y, z);
      if (!s.L.zone[i]) continue;
      if (s.L.plant[i] && P.isRipe(s, i)) { const g = P.harvestPlant(s, i); n += g ? g.n : 0; }
      if (!s.L.plant[i] && P.canSow(s, i, code) === null) P.sowPlant(s, i, code);
    }
    step(s, H);
  }
  return n;
}

test('a lamp field underground in midwinter yields like a summer field; without the lamp, or in the cold, nothing', () => {
  // an ordinary dry summer (a heat wave or a storm costs an open field more; a cellar has no weather); the cellar's heater takes 1 of its 49 tiles
  const crop = 'hearthroot', open = world('A'); open.tick = SEASON;
  assert.ok(zoneOn(open, Z, crop).ok);
  const summer = farm(open, Z, crop, 10);
  const { s, l } = cellar('A', 3); step(s, 3 * H);
  assert.ok(zoneOn(s, LZ, crop).ok, 'a grow zone on a mined floor of earth, now that the hold has a lamp');
  step(s, H); assert.equal(C.lampTiles(s, l).length, 48); assert.equal(C.lampAt(s, idx(16, 16, LZ)), 100);
  const winter = farm(s, LZ, crop, 10);
  assert.ok(summer > 300, `the summer field: ${summer}`);
  assert.ok(winter > summer * 0.9 && winter < summer * 1.1, `summer ${summer}, under the lamp in midwinter ${winter}`);
  assert.equal(C.climateWhy(s, l), null); assert.match(C.climateState(s, l).words, /^Lights 48 field tiles/);
  // no light, no crop
  const d = cellar('LAMP-NONE', 1, { lamp: false }); step(d.s, 3 * H);
  assert.equal(zoneOn(d.s, LZ, crop).ok, false, 'and no zone there without a lamp in the hold');
  // the lamp goes dark: what stands there waits, it does not die at once
  const f = cellar('LAMP-DARK', 1); step(f.s, 3 * H); zoneOn(f.s, LZ, crop); farm(f.s, LZ, crop, 1);
  const g0 = f.s.L.growth[idx(12, 12, LZ)]; assert.ok(g0 > 0);
  bind(0, 100); step(f.s, DAY);
  assert.ok(f.s.L.growth[idx(12, 12, LZ)] <= g0 + 1, 'it waits in the dark'); assert.equal(f.s.L.plant[idx(12, 12, LZ)], plantCode(crop));
  // lit but too cold: it says so
  const c = cellar('LAMP-COLD', 3, { heat: false });
  const ch = put(c.s, 'chiller', 13, 9, 2, LZ); c.s.L.terrain[idx(13, 8, LZ)] = TER.ROUGH; for (let y = 2; y < 9; y++) c.s.L.terrain[idx(13, y, LZ)] = TER.ROUGH;
  c.s.L.terrain[idx(13, 9, LZ)] = TER.ROUGH; initRuntime(c.s); cmd(c.s, { t: 'aim', id: ch.id, to: -5 }); zoneOn(c.s, LZ, crop); step(c.s, 4 * H);
  assert.deepEqual([C.climateWhy(c.s, c.l).key, C.climateWhy(c.s, c.l).fix], ['climate.why.cold', 'heater'], `at ${temp(c.s, 12, 12, LZ)}`);
});

test('planter boxes grow under a lamp in a stone room; no other field changes; the lamp is no light', () => {
  const s = world('LAMP-BOX'); s.tick = 3 * SEASON;
  house(s, 5, 5, 10, 10, { '4,7': ['door'] });
  for (let y = 5; y <= 10; y++) for (let x = 5; x <= 10; x++) { s.L.floor[idx(x, y, Z)] = 1; }
  put(s, 'heater', 5, 5); const l = put(s, 'growlamp', 8, 8);
  const boxes = [[7, 7], [8, 7], [9, 7]].map(([x, y]) => put(s, 'planter', x, y));
  assert.ok(boxes.every(Boolean)); initRuntime(s); step(s, 3 * H);
  const q = zoneOn(s, Z, 'hearthroot', { x0: 7, y0: 7, x1: 9, y1: 7 }); assert.ok(q.ok, q.reason);
  const code = plantCode('hearthroot');
  assert.equal(P.canSow(s, idx(7, 7, Z), code), null); P.sowPlant(s, idx(7, 7, Z), code);
  // a field in the snow outside, beyond the wall, stays as it is
  assert.notEqual(P.canSow(s, idx(13, 8, Z), code), null, 'no sowing in the snow');
  const g0 = s.L.growth[idx(7, 7, Z)]; step(s, 2 * DAY);
  assert.ok(s.L.growth[idx(7, 7, Z)] > g0 + 50, `grown: ${s.L.growth[idx(7, 7, Z)]}`);
  assert.equal(C.lampAt(s, idx(11, 8, Z)), -1, 'not through the wall');
  assert.ok(!def('structure', 'growlamp').light); assert.ok(C.climateState(s, l).pct > 0);
});

test('a sealed deep room with six sleepers stays fresh, and miners in reach dig a third faster', () => {
  const room = (seed, comp) => {
    const s = world(seed);
    for (let y = 10; y <= 15; y++) for (let x = 10; x <= 15; x++) s.L.terrain[idx(x, y, LZ)] = TER.ROUGH;
    initRuntime(s);
    const b = comp ? put(s, 'compressor', 10, 10, 0, LZ) : null;
    for (let k = 0; k < 6; k++) person(s, 11 + (k % 3), 12 + ((k / 3) | 0), LZ);
    initRuntime(s);
    let worst = 0;
    for (let h = 0; h < 60; h++) { for (let k = 0; k < H / 10; k++) { s.tick += 10; if (comp) { for (let j = 9; j >= 0; j--) { s.tick -= j; C.climateSystem(s); s.tick += j; } } if (s.tick % G_EVERY === 0) G.gasStep(s); } worst = Math.max(worst, G.gasAt(s, idx(12, 12, LZ)).foul); }
    return { s, b, worst, end: G.gasAt(s, idx(12, 12, LZ)) };
  };
  const none = room('AIR-NONE', false), one = room('AIR-ONE', true);
  assert.ok(none.end.foul >= 10 && none.end.level !== 'fresh', `without: ${JSON.stringify(none.end)}`);
  assert.ok(one.worst <= 2 && one.end.level === 'fresh', `with: ${one.worst}, ${JSON.stringify(one.end)}`);
  for (const [k, v] of Object.entries(G.gasBalance(one.s))) assert.equal(v.sum, v.want, `the books of ${k}`);
  assert.equal(C.climateWhy(one.s, one.b), null); assert.ok(C.compressorReach(one.s, one.b).on);
  // digging: the same digger in the same place, with the compressor and without it
  const s = one.s, c = person(s, 13, 13, LZ), v = (sk) => workHooks().speed(s, c, { t: 'work', sk, n: 100 });
  bind(100, 100); stepSim(s, 1);
  const dig = v('mining'), saw = v('crafting');
  assert.ok(C.compressorReach(s, one.b).on); removeBuilding(s, one.b); stepSim(s, 1);
  assert.equal(dig, Math.floor((v('mining') * 133) / 100), `${v('mining')} -> ${dig}`); assert.equal(v('crafting'), saw, 'only the drill');
  for (let k = 0; k < 5; k++) { stepSim(s, 1); assert.equal(v('mining') <= dig, true); }
  assert.equal(s.colony.climate, undefined, 'nothing is left in the save when the last of them goes');
});

test('a flooded-off section and a grille stay breathable; bad air goes only where there is a way out', () => {
  const s = world('AIR-PIPE');
  const cut = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.L.terrain[idx(x, y, LZ)] = TER.ROUGH; };
  cut(4, 10, 9, 15); cut(20, 10, 25, 15);   // two sealed rooms, rock between them
  initRuntime(s);
  const b = put(s, 'compressor', 4, 12, 0, LZ), g = put(s, 'grille', 20, 12, 3, LZ);
  for (let x = 6; x <= 19; x++) PI.setPiece(s, idx(x, 12, LZ), 'copper', 0);
  for (let k = 0; k < 4; k++) person(s, 22, 11 + k, LZ);
  initRuntime(s); step(s, 2 * H);
  assert.deepEqual(C.compressorReach(s, b).grilles, [g.id], 'the pipe joins it');
  G.addGas(s, idx(22, 12, LZ), 'foul', 60000);
  const bad0 = G.gasAt(s, idx(22, 12, LZ)).foul; assert.ok(bad0 > 10, String(bad0));
  step(s, 12 * H);
  assert.ok(G.gasAt(s, idx(22, 12, LZ)).foul <= 2, `the far room: ${bad0} -> ${G.gasAt(s, idx(22, 12, LZ)).foul}`);
  // firedamp in a sealed room stays, and it says why; a stair to the sky lets it out
  G.addGas(s, idx(8, 11, LZ), 'firedamp', 60000); step(s, 4 * H);
  const d0 = G.gasUnits(s, idx(8, 11, LZ), 'firedamp');
  assert.ok(d0 > 30000, `kept in: ${d0}`); assert.equal(C.climateWhy(s, b).key, 'climate.why.noWay');
  s.L.terrain[idx(9, 10, LZ)] = TER.STAIR_U; s.L.terrain[idx(9, 10, 2)] = TER.STAIR_UD; s.L.terrain[idx(9, 10, 3)] = TER.STAIR_D; initRuntime(s);
  step(s, 8 * H);
  assert.ok(G.gasUnits(s, idx(8, 11, LZ), 'firedamp') < 2000, `blown out: ${G.gasUnits(s, idx(8, 11, LZ), 'firedamp')}`);
  assert.equal(C.climateWhy(s, b), null);
  for (const [k, v] of Object.entries(G.gasBalance(s))) assert.equal(v.sum, v.want, `the books of ${k}`);
});

test('water pipes in a chilled room follow the frost rules', () => {
  const s = world('COLD-PIPE'); s.tick = SEASON;
  const { chiller: b } = house(s, 5, 5, 10, 10, { '4,7': ['door'], '7,11': ['chiller'] });
  for (let x = 6; x <= 9; x++) PI.setPiece(s, idx(x, 8, Z), 'copper', 0);
  put(s, 'tank', 6, 9); initRuntime(s);
  const net = PI.netAt(s, idx(7, 8, Z)); assert.ok(net);
  cmd(s, { t: 'aim', id: b.id, to: -10 }); step(s, 4 * H);
  assert.equal(temp(s, 7, 7), -10); assert.equal(AIRQ.chilled(s, idx(7, 8, Z)), -10); assert.equal(AIRQ.chilled(s, idx(7, 13, Z)), null, 'the open keeps the old rule');
});

test('the same hold twice, saved and loaded: the same hash; every cache is what a rebuild gives', () => {
  const make = () => {   // a founded hold: a 6 x 6 store cut into the rock under it, with all four machines
    installSim({ stage: '2', reset: true });
    const s = foundColony({ seed: 'COLD-SAVE', name: 'Coldhold', d: 20 }); bind(100, 100);
    const z = s.zS - 4, c = s.colony.centre, x0 = Math.max(4, c.x - 3), y0 = Math.max(4, c.y - 3);
    for (let y = y0; y < y0 + 14; y++) for (let x = x0; x < x0 + 6; x++) if (y !== y0 + 6) s.L.terrain[idx(x, y, z)] = TER.ROUGH;
    s.L.terrain[idx(x0 + 2, y0 + 6, z)] = TER.ROUGH;
    initRuntime(s);
    put(s, 'chiller', x0 + 2, y0 + 6, 0, z); put(s, 'heater', x0, y0 + 13, 0, z); put(s, 'growlamp', x0 + 3, y0 + 10, 0, z); put(s, 'compressor', x0, y0 + 5, 0, z);
    initRuntime(s); return s;
  };
  const a = make(), b = make();
  stepSim(a, 5 * H + 37); stepSim(b, 5 * H + 37);
  assert.equal(stateHash(a), stateHash(b)); sound(a); assert.deepEqual(checkState(a) || [], []);
  const c = loadBlobSync(saveBlobSync(a));
  assert.equal(a.colony.climate.m.length, 4); assert.deepEqual(c.colony.climate, a.colony.climate); assert.ok(Array.from(a.rt.roomTemp).includes(2), 'the store is cold'); assert.equal(stateHash(c), stateHash(a));
  assert.deepEqual(Array.from(c.rt.roomTemp), Array.from(a.rt.roomTemp));
  stepSim(a, 3 * H + 11); stepSim(c, 3 * H + 11);
  assert.equal(stateHash(c), stateHash(a), 'and it goes on the same');
});

test('a hold with none of it has no record and no work; the flag off leaves every rule as it was', () => {
  const run = (on) => {
    setModern(on);
    try {
      const s = world('COLD-OFF'); s.tick = 3 * SEASON;
      house(s, 5, 5, 10, 10, { '4,7': ['door'] }); put(s, 'hearth', 7, 6, 0); s.bld.find((b) => b && b.def === 'hearth').fuel = 5 * DAY;
      initRuntime(s); person(s, 8, 8); stepSim(s, 2 * DAY);
      return s;
    } finally { setModern(true); }
  };
  const a = run(true), b = run(false);
  assert.equal(a.colony.climate, undefined); assert.equal(stateHash(a), stateHash(b));
  assert.deepEqual(Array.from(a.rt.roomTemp), Array.from(b.rt.roomTemp));
});

test('for real: a dynamo wire and a canister of coolant run a chiller', () => {
  const s = world('COLD-REAL', { cur: null, cool: null }); s.tick = SEASON + 1;
  const { chiller: b } = house(s, 5, 5, 10, 10, { '4,7': ['door'], '7,11': ['chiller'] });
  const acc = put(s, 'accumulator', 9, 14); initRuntime(s);
  spawn(s, 'ingot', 'copper', 0, 50, 20, 20, { z: Z }); s.zones.push(newZone(1, 'stockpile')); s.L.zone[idx(20, 20, Z)] = 1; initRuntime(s);
  stepSim(s, H);
  assert.equal(C.climateWhy(s, b).fix, 'coolant', 'first of all it wants a canister');
  const w = EL.currentWhy(s, b); if (w) assert.ok(cmd(s, { t: 'wire', a: acc.id, b: b.id }).ok);
  stow(s, b, KEYS.cool); assert.equal(chemPct(s, b, 'coolant'), 100);
  const st = s.colony.current.s.find((e) => e[0] === acc.id) || (s.colony.current.s.push([acc.id, 0, 0]), s.colony.current.s.at(-1)); st[1] = 600 * 600;
  stepSim(s, 5 * H);
  assert.equal(temp(s, 7, 7), 2, `${JSON.stringify(C.climateState(s, b))} ${JSON.stringify(C.climateWhy(s, b))}`);
  assert.equal(EL.currentOf(s, b), 100); assert.equal(C.climateState(s, b).pct, CLIMATE.quiet);
  const used0 = st[1]; stepSim(s, 10 * H); const used = (used0 - st[1]) / 600;
  assert.ok(used > 0 && used < 15, `ten hours at its number took ${used} units (at work: 60)`);
});

test('sixty of them cost next to nothing: mean and worst tick (the best of three equal runs, so another program\'s turn on the CPU is not counted)', () => {
  const best = [], build = [1e9, 1e9];
  for (let rep = 0; rep < 3; rep++) {
    const s = world('COLD-COST', { w: 96 }); s.tick = SEASON; s.zones.push(newZone(1, 'grow', { crop: 'hearthroot' }));
    const rooms = []; for (let r = 0; r < 20; r++) rooms.push([3 + (r % 10) * 9, 5 + ((r / 10) | 0) * 20]);
    for (const [x0, y0] of rooms) for (let y = y0; y < y0 + 13; y++) for (let x = x0; x < x0 + 6; x++) if (y !== y0 + 6 || x === x0 + 2) { const i = idx(x, y, LZ); s.L.terrain[i] = TER.ROUGH; s.L.mat[i] = stoneId('loam'); if (y > y0 && y < y0 + 6) s.L.zone[i] = 1; }
    initRuntime(s);
    rooms.forEach(([x0, y0], r) => { if (r < 16) put(s, 'chiller', x0 + 2, y0 + 6, 0, LZ); put(s, 'growlamp', x0 + 3, y0 + 3, 0, LZ); put(s, 'heater', x0, y0 + 12, 0, LZ); if (r < 4) put(s, 'compressor', x0 + 3, y0 + 8, 0, LZ); });
    initRuntime(s); assert.equal(s.colony.climate.m.length, 60);
    for (let k = 0; k < 2400; k++) { s.tick++; const t = performance.now(); C.climateSystem(s); const d = performance.now() - t; best[k] = Math.min(best[k] ?? 1e9, d); }
    // what they add to a working out of every room's temperature, against the same hold without them
    const one = () => { const t = performance.now(); tempFresh(s); return performance.now() - t; }, rec = s.colony.climate;
    for (let k = 0; k < 40; k++) { s.colony.climate = rec; build[0] = Math.min(build[0], one()); delete s.colony.climate; build[1] = Math.min(build[1], one()); }
    s.colony.climate = rec;
  }
  const mean = best.reduce((a, b) => a + b, 0) / best.length, max = Math.max(...best);
  assert.ok(mean <= 0.1, `mean ${mean.toFixed(4)} ms a tick`); assert.ok(max <= 4, `worst ${max.toFixed(2)} ms`); assert.ok(build[0] - build[1] <= 1, `a temperature build ${build[1].toFixed(2)} -> ${build[0].toFixed(2)} ms`);
});
