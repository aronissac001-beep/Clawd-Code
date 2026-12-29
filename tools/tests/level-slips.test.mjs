// v0.12.3: rules and pages that looked at the lowest level instead of the one the thing is on. A hold with levels has its surface well
// above level 0, so all of these were dead there: a building's Room page, the Haul tap, an order to clean or smooth a tile, a repair that
// waits for the foe to go, the ballista's crew, a burning ember pit, and four of the deeds and perks counted from a tile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime } from '../../js/game/core/state.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { putAt } from '../../js/game/work/items.js';
import { newColonist, WORK_IDS } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR, TPS } from '../../js/game/core/time.js';
import { idx, ctrW, TER, DESIG, setBit } from '../../js/game/core/grid.js';
import { attachPristine, buildPristine } from '../../js/game/save/pristine.js';
import { WORLD_KIND } from '../../js/game/save/codec.js';
import { tick } from '../../js/game/core/sim.js';
import { stampPlan, wallGaps } from '../../js/game/tools/stamp.js';
import { HAUL_GIVER } from '../../js/game/work/givers/haul.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { CLEAN_GIVER } from '../../js/game/work/givers/clean.js';
import { SMOOTH_GIVER } from '../../js/game/work/givers/stone.js';
import { REPAIR_GIVER } from '../../js/game/work/givers/repair.js';
import { addFilth } from '../../js/game/work/filth.js';
import { operatorOf } from '../../js/game/defence/ballista.js';
import { trapsSystem } from '../../js/game/defence/traps.js';
import { isChoke, hallCheck, onCave, deedCount } from '../../js/game/people/coldeeds.js';
import { veinFrom } from '../../js/game/people/perks.js';
import { roomOfBld } from '../../js/ui/sheet.js';
import { roomsPass, roomFurniture } from '../../js/game/world/rooms.js';
import { furnGroups } from '../../js/ui/workshop2ui.js';
import { firstRoomBuilt } from '../../js/ui/cards.js';

const Z = 3, w = 40, v = (x, y, z = Z) => idx(x, y, z);
/** A meadow on level 3 of 6, with rock below it. */
function scene(people = 1) {
  installSim({ stage: '2', reset: true, checks: false });
  const s = createColony('SLIPS', { w, d: 6, zS: Z, terrain: TER.AIR });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { for (let z = 0; z < Z; z++) s.L.terrain[v(x, y, z)] = TER.ROCK; s.L.terrain[v(x, y)] = TER.GRASS; }
  s.L.mat.fill(3); s.L.fog.fill(255);
  attachPristine(s, buildPristine(s, { worldKind: WORLD_KIND.NATIVE }));
  initRuntime(s); s.tick = 8 * TICKS_PER_HOUR;
  for (let k = 0; k < people; k++) {
    const c = newColonist(s.next.col++, { name: 'Hand ' + k, x: ctrW(12 + k), y: ctrW(12), z: Z });
    c.prio.fill(0); for (const j of ['build', 'haul', 'craft']) c.prio[WORK_IDS.indexOf(j)] = 3;
    s.col.push(c);
  }
  return s;
}
const build = (s, id, x, y, z = Z) => { const b = addBuilding(s, id, x, y, 0, null, { z, st: 'done' }); completeBuilding(s, b); return b; };
const foe = (x, y, z = Z) => ({ id: 900 + x, kind: 'raider', x: ctrW(x), y: ctrW(y), z, hp: { hp: 100, max: 100 }, st: {}, raid: null });
/** A walled room, 5 x 5 inside, with its door in the south wall. */
function room(s, x0 = 20, y0 = 20) {
  for (let y = y0 - 1; y <= y0 + 5; y++) for (let x = x0 - 1; x <= x0 + 5; x++) if (x < x0 || y < y0 || x > x0 + 4 || y > y0 + 4) build(s, x === x0 + 2 && y === y0 + 5 ? 'door' : 'wall', x, y);
}

test('a building has a Room page on any level, and a first room is noticed there', () => {
  const s = scene(); room(s);
  const b = build(s, 'table', 21, 21);
  roomsPass(s);
  const id = roomOfBld(s, b);
  assert.ok(id > 0 && id === s.rt.room[v(21, 21)]);
  const r = s.rt.rooms[roomOfBld(s, b)];
  assert.ok(r.z === Z && r.built > 0, JSON.stringify(r));
  r.roofed = true;
  assert.equal(firstRoomBuilt(s), true);
});

test('sent to a tile to clean or smooth it, a worker goes to that level', () => {
  const s = scene(), c = s.col[0], tg = { x: 15, y: 12, z: Z };
  s.L.floor[v(15, 12)] = 1; s.L.roof[v(15, 12)] = 1;
  assert.equal(addFilth(s, v(15, 12), 1), true);
  const t = CLEAN_GIVER.fromTarget(s, c, tg);
  assert.ok(t && t.i === v(15, 12), 'clean');
  const i = v(16, 12);
  s.L.terrain[i] = TER.ROUGH; s.L.desig[i] |= DESIG.SMOOTH;
  const q = SMOOTH_GIVER.fromTarget(s, c, { x: 16, y: 12, z: Z });
  assert.ok(q && q.i === i, 'smooth');
});

test('a builder does not mend a wall while a foe stands by, above level 0 too', () => {
  const s = scene(), c = s.col[0], b = build(s, 'wall', 15, 12);
  b.hp = Math.floor(b.hp / 2);
  assert.ok(REPAIR_GIVER.fromTarget(s, c, { kind: 'bld', id: b.id }), 'nobody near');
  s.foes.push(foe(15, 13));
  assert.equal(REPAIR_GIVER.fromTarget(s, c, { kind: 'bld', id: b.id }), null, 'a foe beside it');
  s.foes[0].z = Z - 1;
  assert.ok(REPAIR_GIVER.fromTarget(s, c, { kind: 'bld', id: b.id }), 'one on the level below is no matter');
});

test('a ballista above level 0 has a crew, and an ember pit burns those on it', () => {
  const s = scene(2), c = s.col[0], b = build(s, 'ballista', 13, 12);
  c.drafted = true;
  assert.equal(operatorOf(s, b), c);
  c.z = Z - 1;
  assert.equal(operatorOf(s, b), null, 'not from the level below');
  const pit = build(s, 'emberpit', 25, 12), f = foe(25, 12), low = foe(26, 12, Z - 1); low.x = ctrW(25);
  s.foes.push(f, low); pit.fuel = 200; s.tick = 9 * TICKS_PER_HOUR;
  for (let k = 0; k < 2 * TPS; k++) { s.tick++; trapsSystem(s); }
  assert.ok(f.hp.hp < 100, 'burned');
  assert.equal(low.hp.hp, 100, 'the one a level below is not');
});

test('deeds and perks counted from a tile work on every level', () => {
  const s = scene(1), c = s.col[0];
  // a carved hall (7 x 7 tiles) on level 1
  const q = { x0: 5, y0: 5, x1: 11, y1: 11 };
  for (let y = 5; y <= 11; y++) for (let x = 5; x <= 11; x++) s.L.terrain[v(x, y, 1)] = TER.AIR;
  s.L.terrain[v(10, 10, 1)] = TER.ROCK;
  s.colony.plans.push({ id: 1, kind: 'carve', rect: q, z: 1, natural: [], pillars: [], built: [], tick: 0 });
  hallCheck(s, c, v(9, 10, 1));
  assert.equal(deedCount(c, 'halls_carved'), 0, 'one tile is left');
  s.L.terrain[v(10, 10, 1)] = TER.AIR;
  hallCheck(s, c, v(10, 10, 2));
  assert.equal(deedCount(c, 'halls_carved'), 0, 'another level');
  hallCheck(s, c, v(10, 10, 1));
  assert.equal(deedCount(c, 'halls_carved'), 1);
  // a cave-in beside somebody
  onCave(s, [v(13, 12, 1)]);
  assert.equal(deedCount(c, 'caveins_near'), 0, 'two levels down');
  onCave(s, [v(13, 12)]);
  assert.equal(deedCount(c, 'caveins_near'), 1);
  // a corridor one tile wide
  build(s, 'wall', 29, 12); build(s, 'wall', 31, 12);
  assert.equal(isChoke(s, v(30, 12)), true);
  assert.equal(isChoke(s, v(20, 12)), false);
  // a seam runs in every direction
  const ore = 5; for (const [x, y] of [[20, 20], [20, 21], [20, 22], [21, 20], [20, 19]]) s.L.ore[v(x, y, 1)] = ore;
  assert.deepEqual(veinFrom(s, v(20, 20, 1), ore).sort((a, b) => a - b), [v(20, 19, 1), v(20, 20, 1), v(21, 20, 1), v(20, 21, 1), v(20, 22, 1)]);
});

test('the Haul, Hunt and Tame taps look at the level on screen', () => {
  const src = readFileSync(new URL('../../js/ui/toolbar.js', import.meta.url), 'utf8'), at = src.indexOf("if (t.kind === 'pick')"), part = src.slice(at, at + 1400);
  assert.match(part, /itemAt\[idx\(tile\.x, tile\.y, zv\(\)\)\]/);
  assert.match(part, /a\.z \| 0\) !== zv\(\)/);
});

test('the Room page lists like pieces once, with their number', () => {
  const s = scene(2); room(s);
  const at = [[20, 20], [21, 20], [22, 20], [23, 20]].map(([x, y]) => build(s, 'stool', x, y));
  at.forEach((b, k) => { b.q = k === 3 ? 4 : 2; b.maker = s.col[k % 2].id; });
  const t = build(s, 'table', 21, 22); t.q = 2; t.name = 'The Long Board';
  roomsPass(s);
  const rows = furnGroups(s, roomFurniture(s, roomOfBld(s, t)));
  assert.deepEqual(rows.map((g) => [g.name || g.def, g.q, g.n]), [['The Long Board', 2, 1], ['stool', 4, 1], ['stool', 2, 3]]);
  assert.equal(new Set(rows[2].makers).size, 2);
});

test('an order nobody can follow says why', () => {
  const s = scene(2), c = s.col[0]; putAt(s, { k: 'wood', n: 5, m: 'oak', q: 0 }, v(18, 12));
  const it = s.items.find((q) => q && q.k === 'wood');
  const go = () => applyCommand(s, { t: 'prioritise', colId: c.id, target: { id: it.id, kind: 'item' }, work: 'haul' });
  assert.equal(go().reason, 'no stockpile in reach takes it, or none has room');
  assert.deepEqual(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: 25, y0: 10, x1: 28, y1: 13, z: Z } }).reason, undefined);
  tick(s);
  assert.equal(go().reason, undefined, 'with a stockpile it is carried');
  putAt(s, { k: 'stone', n: 3, m: 'granite', q: 0 }, v(18, 14)); tick(s);
  const rock = s.items.find((q) => q && q.k === 'stone');
  assert.equal(HAUL_GIVER.candidates(s, c, 9).some((t) => t.id === rock.id), false, 'a stone lies until it is needed');
  assert.equal(applyCommand(s, { t: 'prioritise', colId: c.id, target: { id: rock.id, kind: 'item' }, work: 'haul' }).reason, undefined, 'but one you point at is carried');
  assert.equal(applyCommand(s, { t: 'prioritise', colId: s.col[1].id, target: { id: rock.id, kind: 'item' }, work: 'haul' }).reason, 'somebody is on the way to it already');
  rock.f = true;
  assert.equal(applyCommand(s, { t: 'prioritise', colId: s.col[1].id, target: { id: rock.id, kind: 'item' }, work: 'haul' }).reason, 'it is forbidden: allow it first');
  assert.equal(applyCommand(s, { t: 'prioritise', colId: c.id, target: { x: 5, y: 5, z: Z }, work: 'chop' }).reason, 'no tree to fell there');
});

test('a room plan names the wall tiles it cannot build on', () => {
  const s = scene(1), plan = () => stampPlan(s, { kind: 'bedroom', rect: { x0: 10, y0: 10, x1: 14, y1: 14, z: Z }, furnish: true, doorSide: 'S', layout: 'sym' });
  s.L.fog.fill(255);
  assert.equal(wallGaps(plan()), null, 'open ground: no gap');
  for (const y of [11, 12, 13]) setBit(s.L.fog, v(14, y), 0);
  assert.deepEqual(wallGaps(plan()), { n: 3, why: 'unexplored ground' });
});
