// W6.3 furniture, rooms and air structures (EMBERCROWN-WORLD.md 5 rows 14-15, 6.3; step W6.3; owners G data, B rooms.js,
// D kit.js). Oracle: a chimney removes its forge's smoke source; a bathing pool refills `damp`. Also: the new rows and
// the `bath` and `music` roles are registered, older rooms keep their roles, a vent shaft draws 12 a step, a damp lamp
// is no flame for firedamp, and every new key has kit art.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { idx, W } from '../../js/game/core/grid.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { CONTENT } from '../../js/data/index.js';
import { roomRoles } from '../../js/game/world/defs.js';
import { roomInfoAt, bathAt, roomsWithRole } from '../../js/game/world/rooms.js';
import * as A from '../../js/game/world/air.js';
import { W6_ARTS, PARTS } from '../../js/engine/art/kit.js';
import { xneedRate } from '../../js/game/people/needs.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const FURN = ['bathpool', 'hammock', 'nookbed', 'hearthniche', 'feltrug', 'reedscreen', 'shellbasin', 'lanternshrine', 'loomtapestry', 'musicstand', 'candlerack',
  'prayermat', 'totem', 'standingstone', 'altar_hearth', 'altar_delving', 'altar_green', 'altar_tide', 'altar_stones', 'altar_grey', 'altar_road'];
const AIRS = { chimney: 'chimney', ventshaft: 'vent', bellowsfan: 'fan', damplamp: 'damplamp', lightningrod: 'rod' };

function colony(seed = 'W63') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Bath Hold' });
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
const hearth = (s) => centrePlaza(s);
const put = (s, d, x, y) => { const b = addBuilding(s, d, x, y, 0, 'granite'); completeBuilding(s, b); return b; };
/** A walled 7 x 7 room (door-less: a closed room) with furniture [[dx, dy, def]] inside; ticks so the passes run. */
function room(s, furn, dx, dy, size = 7) {
  const hb = hearth(s);
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) put(s, 'wall', x, y);
  }
  const b = furn.map(([fx, fy, d]) => put(s, d, x0 + fx, y0 + fy));
  for (let k = 0; k < 3; k++) tick(s);
  return { x0, y0, i: idx(x0 + 3, y0 + 3), b };
}

test('rows: 21 furniture rows, 5 air structures with their air flags, and the bath and music roles in order', () => {
  for (const id of FURN) assert.ok(CONTENT.get('structure', id), id);
  for (const [id, f] of Object.entries(AIRS)) assert.ok((CONTENT.get('structure', id).flags || []).includes(f), `${id} has '${f}'`);
  assert.ok(CONTENT.get('structure', 'bathpool').flags.includes('bath'));
  const roles = roomRoles().map((r) => r.id);
  for (const r of ['bath', 'music']) assert.ok(roles.includes(r), r);
  assert.ok(roles.indexOf('dining') < roles.indexOf('bath') && roles.indexOf('bath') < roles.indexOf('kitchen'));
  assert.ok(roles.indexOf('temple') < roles.indexOf('music') && roles.indexOf('music') < roles.indexOf('tavern'));
  const lamp = CONTENT.get('structure', 'damplamp');
  assert.ok(!lamp.heat && !(lamp.light && lamp.light.fuel), 'a damp lamp has no heat and no open fuel');
});

test('every W6.3 row has kit art drawn by key (W6_ARTS), on the bases kit.js implements', () => {
  const ids = new Set(W6_ARTS.map((r) => r[0]));
  for (const id of [...FURN, ...Object.keys(AIRS)]) {
    assert.ok(ids.has(id), `${id} in W6_ARTS`);
    const d = CONTENT.get('structure', id), row = W6_ARTS.find((r) => r[0] === id);
    assert.deepEqual([row[3], row[4]], d.size, `${id} size`);
    assert.equal(typeof PARTS[row[1]], 'function', `${id} base ${row[1]}`);
  }
});

test('roles: a bathing pool makes a Bathhouse, a music stand a Music hall; older rooms keep their roles', () => {
  const s = colony();
  const bath = room(s, [[2, 2, 'bathpool']], 10, 8);
  assert.equal(roomInfoAt(s, bath.i).role, 'bath');
  const music = room(s, [[1, 1, 'musicstand'], [4, 4, 'stool']], -16, 8);
  assert.equal(roomInfoAt(s, music.i).role, 'music');
  const bed = room(s, [[1, 1, 'bed'], [3, 3, 'bathpool']], 10, -16);
  assert.equal(roomInfoAt(s, bed.i).role, 'bedroom', 'a bed still makes a bedroom');
  const dine = room(s, [[1, 1, 'table'], [4, 3, 'musicstand']], -16, -16);
  assert.equal(roomInfoAt(s, dine.i).role, 'dining', 'a table still makes a dining hall');
  assert.deepEqual(roomsWithRole(s, 'bath'), [s.rt.room[bath.i]]);
  assert.deepEqual(roomsWithRole(s, 'music'), [s.rt.room[music.i]]);
});

test('bathAt: on or beside a finished bathing pool, on its level; not two tiles off, not a blueprint', () => {
  const s = colony();
  const hb = hearth(s);
  const [x0, y0] = findSite(s, hb.x + 12, hb.y, 6, 6, 1);
  const pool = put(s, 'bathpool', x0 + 2, y0 + 2);
  assert.equal(bathAt(s, idx(x0 + 1, y0 + 1)), true, 'diagonal');
  assert.equal(bathAt(s, idx(x0 + 4, y0 + 3)), true, 'beside');
  assert.equal(bathAt(s, idx(x0 + 2, y0 + 2)), true, 'in it');
  assert.equal(bathAt(s, idx(x0, y0 + 2)), false, 'two tiles off');
  pool.st = 'bp';
  assert.equal(bathAt(s, idx(x0 + 1, y0 + 1)), false, 'a blueprint is dry');
});

// F's damp source reads bathAt (request: js/game/people/needs.js sourceOf 'damp'); until it lands this is a todo.
const NEEDS_BATH = /bathAt/.test(readFileSync(new URL('../../js/game/people/needs.js', import.meta.url), 'utf8'));
test('a bathing pool refills damp (Oracle; through F needs.js sourceOf)', { todo: NEEDS_BATH ? false : 'F request: needs.js sourceOf damp || bathAt' }, () => {
  const s = colony();
  const hb = hearth(s);
  const [x0, y0] = findSite(s, hb.x + 12, hb.y, 6, 6, 1);
  put(s, 'bathpool', x0 + 2, y0 + 2);
  const col = s.col[0];
  col.anc = 'tarnfolk';
  col.x = (x0 + 1) * 32 + 16; col.y = (y0 + 1) * 32 + 16;
  assert.ok(xneedRate(s, col, 'damp') > 0, 'beside the pool damp refills');
  col.x = (x0 - 3) * 32 + 16;
  assert.ok(xneedRate(s, col, 'damp') <= 0, 'away from it damp falls (dry weather)');
});

/** A spot far from the Hearth with tiles (x0 + 1, y0 + 1) .. (x0 + 4, y0 + 2) in one 16 x 16 air cell, away from the Hearth's cell. */
function airSpot(s) {
  const hb = hearth(s), hc = A.cellOf(idx(hb.x + 1, hb.y + 1));
  for (let dx = 18; dx < 80; dx += 3) {
    const [x0, y0] = findSite(s, Math.min(W - 10, hb.x + dx), hb.y, 6, 4, 1);
    const c = A.cellOf(idx(x0 + 1, y0 + 1));
    if (c !== hc && A.cellOf(idx(x0 + 4, y0 + 2)) === c && A.cellOf(idx(x0 + 2, y0 + 2)) === c) return { x0, y0, c };
  }
  throw new Error('no air spot');
}
const NO_DECAY = { decay: false };

test('a chimney removes its forge\'s smoke source (Oracle)', () => {
  const s = colony(), { x0, y0, c } = airSpot(s), none = new Uint8Array(A.airCells());
  put(s, 'forge', x0 + 1, y0 + 1);
  const a = A.newAir();
  A.stepAir(s, a, { ...NO_DECAY, vent: none });
  assert.ok(a.smoke[c] >= A.AIR.src.bench, `the forge smokes: ${a.smoke[c]}`);
  put(s, 'chimney', x0 + 4, y0 + 1);
  const b = A.newAir();
  for (let k = 0; k < 5; k++) A.stepAir(s, b, { ...NO_DECAY, vent: none });
  assert.equal(b.smoke[c], 0, 'with a chimney in its cell the forge adds no smoke');
});

test('a vent shaft draws 12 a step from its cell; a damp lamp is no flame for firedamp', () => {
  const s = colony(), { x0, y0, c } = airSpot(s), none = new Uint8Array(A.airCells());
  const run = () => { const a = A.newAir(); a.smoke[c] = 100; a.foul[c] = 50; A.stepAir(s, a, { ...NO_DECAY, vent: none }); return a; };
  const a0 = run();
  put(s, 'ventshaft', x0 + 2, y0 + 2);
  const a1 = run();
  assert.equal(a0.smoke[c] - a1.smoke[c], A.AIR.vent.shaft);
  assert.equal(a0.foul[c] - a1.foul[c], A.AIR.vent.shaft);
  // the damp lamp: gas over the blast line, the lamp in the cell, no blast
  const s2 = colony(), sp = airSpot(s2);
  put(s2, 'damplamp', sp.x0 + 2, sp.y0 + 2);
  const heard = [], off = A.onBlast((st, ev) => heard.push(ev));
  const g = A.newAir();
  g.gas[sp.c] = 220;
  A.stepAir(s2, g, { vent: none });
  assert.equal(heard.length, 0, 'no blast from a damp lamp');
  assert.ok(g.gas[sp.c] > A.AIR.levels.blast);
  off();
});
