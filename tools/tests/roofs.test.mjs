// Roofs you can see and take off (v0.12.1; js/game/world/roofs.js, js/game/work/roofing.js, the Roofs view in js/ui/overlays.js).
// A built roof comes off at once and stays off (the rooms pass used to put it straight back); rock over a room is dug out
// from inside it by a miner, and the opening is not covered again; what cannot be opened says why. The scene: a map with
// levels, the ground on level 1, a walled house on the grass, and a hall dug into a hill two layers thick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, TER, ROOF, PLANE } from '../../js/game/core/grid.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { skyZAt } from '../../js/game/world/terrain.js';
import { vdigList, VD } from '../../js/game/work/vdig.js';
import { roofKind, RK, keptOpen } from '../../js/game/world/roofs.js';
import { fillField, FIELD_STAT, legendOf, overlaysFor } from '../../js/ui/overlays.js';

const Z = 1, w = 40, v = (x, y, z = Z) => idx(x, y, z), R = (x0, y0, x1, y1, z = Z) => ({ x0, y0, x1, y1, z });
const roof = (s, on, rect) => applyCommand(s, { t: 'roof', on, rect });
/** Grass on level 1, a hill over x >= 20 with rock on 1, 2 and 3; a hall 24..28 x 10..14 dug into it, with a way out at x 20..23. */
function scene(seed) {
  installSim({ stage: '2', reset: true, checks: false });
  const s = createColony(seed, { w, d: 6, zS: 1, terrain: TER.AIR });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    s.L.terrain[v(x, y, 0)] = TER.ROCK;
    s.L.terrain[v(x, y)] = x < 20 ? TER.GRASS : TER.ROCK;
    if (x >= 20) { s.L.terrain[v(x, y, 2)] = TER.ROCK; s.L.terrain[v(x, y, 3)] = TER.MOSS; }
  }
  for (let y = 10; y <= 14; y++) for (let x = 24; x <= 28; x++) s.L.terrain[v(x, y)] = TER.ROUGH;
  for (let x = 20; x < 24; x++) s.L.terrain[v(x, 12)] = TER.ROUGH;
  s.L.mat.fill(3); s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s);
  const id = s.next.col++, c = newColonist(id, { name: 'Miner', x: ctrW(15), y: ctrW(12), z: Z });
  c.prio.fill(0); c.prio[WORK_IDS.indexOf('mine')] = 1; s.col.push(c);
  return s;
}
const put = (s, d, x, y) => { const b = addBuilding(s, d, x, y, 0, 'granite', { z: Z }); completeBuilding(s, b); return b; };
/** A house 4..9 x 4..9 with stone walls and a door in the south wall. */
function house(s) {
  const out = [];
  for (let y = 4; y <= 9; y++) for (let x = 4; x <= 9; x++) if (x === 4 || y === 4 || x === 9 || y === 9) out.push(put(s, x === 6 && y === 9 ? 'door' : 'wall', x, y));
  tick(s); tick(s);
  return out;
}
const run = (s, n, until = null) => { for (let k = 0; k < n; k++) { tick(s); if (until && until()) return k; } return -1; };

test('a built roof comes off at once, stays off, and comes back when it is put back', () => {
  const s = scene('ROOF-a'); house(s);
  const i = v(6, 6);
  assert.equal(s.L.roof[i], ROOF.BUILT, 'the house has a roof');
  assert.equal(roofKind(s, i), RK.BUILT);
  const r = roof(s, false, R(5, 5, 7, 7));
  assert.equal(r.ok, true); assert.equal(r.now, 9); assert.equal(r.dig, 0);
  assert.equal(s.L.roof[i], ROOF.OPEN);
  run(s, 30);
  assert.equal(s.L.roof[i], ROOF.OPEN, 'the rooms pass leaves it off');
  assert.equal(s.L.roof[v(8, 8)], ROOF.BUILT, 'the rest of the roof stays');
  assert.equal(skyZAt(s, i) <= Z, true, 'open sky'); assert.equal(roofKind(s, i), RK.OPEN); assert.equal(keptOpen(s, i), true);
  assert.equal(roof(s, true, R(5, 5, 7, 7)).n, 9);
  assert.equal(s.L.roof[i], ROOF.BUILT); assert.equal(keptOpen(s, i), false);
  assert.equal(s.colony.openSky, undefined, 'nothing is kept once nothing is open');
});

test('the opening is saved with the hold; a hold that never used it saves and hashes as before', () => {
  const a = scene('ROOF-b'), b = scene('ROOF-b'); house(a); house(b);
  assert.equal(a.colony.openSky, undefined);
  assert.equal(stateHash(a), stateHash(b));
  roof(a, false, R(5, 5, 8, 8));
  const c = loadBlobSync(saveBlobSync(a));
  tick(c); tick(c);
  assert.equal(keptOpen(c, v(6, 6)), true); assert.equal(c.L.roof[v(6, 6)], ROOF.OPEN);
});

test('rock over a hall in a hill: a miner digs it out from inside, and the opening is not covered again', () => {
  const s = scene('ROOF-c'); put(s, 'door', 22, 12); tick(s);
  const i = v(26, 12);
  assert.equal(roofKind(s, i), RK.ROCK);
  const r = roof(s, false, R(26, 12, 26, 12));
  assert.equal(r.ok, true); assert.equal(r.now, 0); assert.equal(r.dig, 1);
  assert.deepEqual(vdigList(s), [[i, VD.OPENROOF]]);
  assert.ok(run(s, 40000, () => !vdigList(s).length) >= 0, 'the miner did it');
  assert.equal(s.L.terrain[v(26, 12, 2)], TER.AIR); assert.equal(s.L.terrain[v(26, 12, 3)], TER.AIR);
  assert.equal(s.L.terrain[i], TER.ROUGH, 'the floor of the hall is whole');
  run(s, 30);
  assert.equal(s.L.roof[i], ROOF.OPEN, 'the rooms pass does not roof it over'); assert.equal(roofKind(s, i), RK.OPEN);
  assert.equal(s.L.terrain[v(25, 12, 2)], TER.ROCK, 'the rock beside it stands');
  // put back: a built roof closes it
  assert.equal(roof(s, true, R(26, 12, 26, 12)).n, 1); assert.equal(s.L.roof[i], ROOF.BUILT);
});

test('a mark can be taken back before it is dug, by Put back and by Cancel', () => {
  const s = scene('ROOF-d');
  roof(s, false, R(25, 11, 27, 13)); assert.equal(vdigList(s).length, 9);
  assert.equal(roof(s, true, R(25, 11, 27, 11)).n, 3); assert.equal(vdigList(s).length, 6);
  assert.equal(applyCommand(s, { t: 'cancelRect', rect: R(25, 11, 27, 13), kinds: ['openroof'] }).ok, true); assert.equal(vdigList(s).length, 0);
  assert.equal(s.L.roof[v(26, 11)], ROOF.OPEN, 'rock overhead needs no built roof');
});

test('what cannot be opened says why: a level above, a ramp above, a building above, water above; open ground has no roof', () => {
  const s = scene('ROOF-e');
  s.L.terrain[v(25, 11, 2)] = TER.ROUGH;                                   // a dug level with rock... and moss over it
  s.L.terrain[v(28, 14, 3)] = TER.SHALLOW;
  s.L.terrain[v(26, 13, 2)] = TER.RAMP; s.L.terrain[v(26, 13, 3)] = TER.RAMP_TOP;   // the way up the hillside
  initRuntime(s);
  assert.equal(roofKind(s, v(25, 11)), RK.LEVEL);
  assert.equal(roofKind(s, v(26, 13)), RK.WAY); assert.match(roof(s, false, R(26, 13, 26, 13)).reason, /ramp/);
  assert.equal(roofKind(s, v(28, 14)), RK.WATER);
  assert.equal(roofKind(s, v(27, 14)), RK.WATER, 'nor right beside the water');
  assert.equal(roofKind(s, v(10, 20)), RK.OPEN); assert.equal(roofKind(s, v(30, 30)), RK.NONE, 'solid rock is no room');
  completeBuilding(s, addBuilding(s, 'wall', 24, 10, 0, 'granite', { z: 3 })); tick(s);
  assert.equal(roofKind(s, v(24, 10)), RK.BUILDING);
  const r = roof(s, false, R(25, 11, 25, 11));
  assert.equal(r.ok, false); assert.match(r.reason, /level/);
  assert.match(roof(s, false, R(8, 20, 12, 22)).reason, /no roof/);
  assert.match(roof(s, true, R(8, 20, 12, 22)).reason, /nothing/);
  const m = roof(s, false, R(24, 10, 28, 14));
  assert.equal(m.ok, true); assert.ok(m.dig > 10); assert.equal(m.skip.level, 1); assert.equal(m.skip.way, 1); assert.equal(m.skip.building, 1); assert.ok(m.skip.water >= 2);
});

test('a roof left with nothing to hold it is gone with its walls', () => {
  const s = scene('ROOF-f'), walls = house(s);
  assert.equal(applyCommand(s, { t: 'deconstruct', ids: walls.map((b) => b.id) }).ok, true);
  s.col[0].prio.fill(0); s.col[0].prio[WORK_IDS.indexOf('build')] = 1;
  assert.ok(run(s, 60000, () => !s.bld.some((b) => b && b.def === 'wall')) >= 0, 'the walls came down');
  run(s, 3);
  for (let y = 4; y <= 9; y++) for (let x = 4; x <= 9; x++) assert.equal(s.L.roof[v(x, y)], ROOF.OPEN, `${x},${y}`);
});

test('the Roofs view: built roofs, rock that can be dug, what cannot be opened, and openings, with a word for each colour', () => {
  const s = scene('ROOF-g'); house(s); roof(s, false, R(5, 5, 5, 5)); tick(s);
  s.L.terrain[v(25, 11, 2)] = TER.ROUGH; initRuntime(s); tick(s);
  const out = new Uint8Array(PLANE); fillField('roof', s, Z, out);
  const at = (x, y) => out[y * w + x];
  assert.equal(at(8, 8), 1); assert.equal(at(26, 12), 2); assert.equal(at(25, 11), 3); assert.equal(at(5, 5), 4);
  assert.equal(at(12, 20), 0, 'open ground keeps its look'); assert.equal(at(4, 4), 0, 'a wall too');
  assert.equal(FIELD_STAT.kind, 'roof');
  assert.ok(overlaysFor(s).includes('roof')); assert.equal(legendOf('roof').length, 4);
  for (const e of legendOf('roof')) assert.ok(e.word && !/^ov\./.test(e.word), e.word);
});
