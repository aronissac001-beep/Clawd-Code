// v0.9 WSH: deeper workshops (WORKSHOP2). Owner WSH.
//   node --test tools/tests/workshops2.test.mjs
// Oracle: with the flag off a hold with benches, furniture and worn gear hashes exactly as with no WORKSHOP2 code bound;
// furniture keeps its quality and maker and a room lists it; Fine and better furniture weighs more in room beauty and
// wealth, a broken piece less; a masterwork piece of furniture gets the same name on the same state and a Chronicle line;
// worn gear gains wear by the day, breaks at 100 and falls at the wearer's feet; Repair worn gear sets a worn piece down
// for a workshop with its repair bill on; a tailor repairs it with cloth; worn furniture is mended in place; the record
// survives a save and the game continues identically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { stateHash } from '../../js/game/core/state.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { idx } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { spawn, makeBundle } from '../../js/game/work/items.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { roomInfo, roomFurniture, ROOM_FURN, buildingBeauty } from '../../js/game/world/rooms.js';
import { BUS } from '../../js/game/core/bus.js';
import { offTap } from '../../js/game/colony/ledger.js';
import { WORKSHOP2 } from '../../js/data/workshops2.js';
import * as R from '../../js/game/work/repair.js';
import * as M from '../../js/game/work/masterworks.js';
import * as WR from '../../js/game/work/wear.js';

const REG = buildRegistry(ENTRIES);
function colony(seed = 'WSH-1') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  R.installWorkshop2();
  const s = foundColony({ seed, name: 'Work Hold' });
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
/** A walled room with furniture [[dx, dy, def, q, maker?]] (granite). */
function room(s, furn, dx, dy, size = 7) {
  const hb = centrePlaza(s);
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, 'wall', x, y, 0, 'granite'));
  }
  const b = [];
  for (const [fx, fy, d, q = 1, mk = null] of furn) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = q; o.maker = mk; completeBuilding(s, o); b.push(o); }
  for (let k = 0; k < 3; k++) tick(s);
  return { x0, y0, z: hb.z | 0, rid: s.rt.room[idx(x0 + 3, y0 + 3, hb.z | 0)], b };
}
/** An open-air bench at an offset from the plaza. */
function bench(s, d, dx, dy) {
  const hb = centrePlaza(s);
  const [x, y] = findSite(s, hb.x + dx, hb.y + dy, 3, 3, 1);
  const b = addBuilding(s, d, x, y, 0, 'wood'); completeBuilding(s, b);
  return b;
}
const atHour = (s) => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + WORKSHOP2.hour * TICKS_PER_HOUR; R.wsh2Day(s); };
const run = (s, n) => { for (let k = 0; k < n; k++) tick(s); };
const unbind = () => { ROOM_FURN.fn = null; offTap(R.wsh2Tap); for (const g of R.REPAIR_GIVERS) { const k = BUS.workGivers.indexOf(g); if (k >= 0) BUS.workGivers.splice(k, 1); } };
const dress = (c, slot, k, m, hp = 100) => { c.gear.slots[slot] = makeBundle(k, m, 2, 1, { hp, maker: null }); };

test('WSH flag off: a hold with benches, furniture and worn gear hashes exactly as with no WORKSHOP2 code bound', () => {
  const go = (bound) => {
    R.setWorkshop2(false);
    const s = colony('WSH-off');
    if (!bound) unbind();
    room(s, [[1, 1, 'table', 4, s.col[0].id], [3, 1, 'chair', 2], [5, 1, 'bed', 0]], 6, 6);
    bench(s, 'tailor', -8, 4);
    dress(s.col[0], 'body', 'tunic', 'linen', 30);
    for (let d = 0; d < 4; d++) { atHour(s); run(s, 50); }
    assert.equal(R.wsh2Rec(s), null, 'no record');
    assert.equal(R.wsh2Cmd(s, { t: 'wsh2', op: 'auto', on: true }).ok, false, 'the command refuses');
    return stateHash(s);
  };
  const a = go(true), b = go(false);
  R.installWorkshop2(); R.setWorkshop2(null);
  assert.equal(a, b);
});

test('WSH furniture quality: kept with its maker, listed by the room, weighed more with the flag on', () => {
  R.setWorkshop2(false);
  const s = colony('WSH-room');
  const mk = s.col[0].id;
  const r = room(s, [[1, 1, 'table', 4, mk], [3, 1, 'chair', 3, mk], [5, 1, 'chair', 0]], 6, 6);
  const list = roomFurniture(s, r.rid);
  assert.deepEqual(list.map((f) => [f.def, f.q, f.maker]), [['table', 4, mk], ['chair', 3, mk], ['chair', 0, null]]);
  const off = roomInfo(s, r.rid);
  R.setWorkshop2(true);
  const on = roomInfo(s, r.rid);
  assert.ok(on.stats.beauty > off.stats.beauty, `beauty ${off.stats.beauty} -> ${on.stats.beauty}`);
  assert.ok(on.stats.wealth > off.stats.wealth, `wealth ${off.stats.wealth} -> ${on.stats.wealth}`);
  // a broken masterwork table is an eyesore worth half
  R.ensureRec(s);
  WR.setFurnWear(s, r.b[0], 100);
  const broke = roomInfo(s, r.rid);
  assert.ok(broke.stats.beauty < on.stats.beauty && broke.stats.wealth < on.stats.wealth, `broken ${broke.stats.beauty}/${broke.stats.wealth}`);
  assert.equal(buildingBeauty(r.b[0]) + R.furnRoomDelta(s, r.b[0]).beauty, -2, 'broken: -2 beauty in all');
  R.setWorkshop2(null);
});

test('WSH masterwork naming: deterministic, unique, on the stack, in the record and the Chronicle', () => {
  R.setWorkshop2(true);
  const mk = (seed) => {
    const s = colony(seed);
    const hb = centrePlaza(s);
    const a = spawn(s, 'table', 'granite', 4, 1, hb.x + 2, hb.y + 2, { maker: s.col[0].id });
    const b = spawn(s, 'table', 'granite', 4, 1, hb.x + 3, hb.y + 2, { maker: s.col[0].id });
    const plain = spawn(s, 'table', 'granite', 2, 1, hb.x + 4, hb.y + 2);
    const sword = spawn(s, 'sword', 'iron', 4, 1, hb.x + 5, hb.y + 2);
    for (const id of [a, b, plain, sword]) R.wsh2Tap(s, { name: 'masterwork', data: { itemId: id, colId: s.col[0].id } });
    return { s, a, b, plain, sword };
  };
  const x = mk('WSH-mw'), y = mk('WSH-mw');
  const na = x.s.items[x.a].name, nb = x.s.items[x.b].name;
  assert.ok(/^The \S/.test(na) && / Board$/.test(na), na);
  assert.notEqual(na, nb, 'two pieces, two names');
  assert.equal(y.s.items[y.a].name, na, 'same state, same name');
  assert.equal(x.s.items[x.plain].name, null, 'a Fine table is not named');
  assert.equal(x.s.items[x.sword].name, null, 'only furniture is named here');
  const row = M.masterworkOf(x.s, na);
  assert.equal(row.maker, x.s.col[0].name);
  assert.ok(row.deco && row.deco.length > 3, row.deco);
  assert.ok(x.s.chron.some((e) => e[2] === 'wsh2_chron_named' && e[3].name === na));
  assert.equal(stateHash(x.s), stateHash(y.s));
  R.setWorkshop2(null);
});

test('WSH wear: worn gear wears by the day, breaks at 100 and falls at the feet with a Chronicle line', () => {
  R.setWorkshop2(true);
  const s = colony('WSH-wear');
  const c = s.col[0];
  dress(c, 'body', 'tunic', 'linen', 100);
  dress(c, 'outer', 'cloak', 'linen', 1);
  atHour(s);
  assert.equal(WR.wearOf(c.gear.slots.body), WORKSHOP2.perDay.apparel);
  assert.equal(c.gear.slots.outer, undefined, 'the cloak broke off');
  const lying = s.items.find((it) => it && it.k === 'cloak');
  assert.ok(lying && WR.wearOf(lying) === 100, 'a broken cloak lies at the feet');
  assert.ok(s.chron.some((e) => e[2] === 'wsh2_chron_broke' && e[3].name === c.name));
  assert.equal(WR.workPct(100), 0); assert.equal(WR.workPct(80), 70); assert.equal(WR.workPct(10), 100);
  R.setWorkshop2(null);
});

test('WSH repair: Repair worn gear sets a worn piece down; a tailor repairs it with cloth at the bench', () => {
  R.setWorkshop2(true);
  const s = colony('WSH-rep');
  const c = s.col[0], tl = s.col[1];
  const tb = bench(s, 'tailor', -6, 3);
  assert.equal(applyCommand(s, { t: 'wsh2', op: 'bill', bId: tb.id, on: true }).ok, true);
  assert.ok(R.repairBillOn(s, tb));
  dress(c, 'body', 'tunic', 'linen', 50);   // wear 50 >= repairAt
  atHour(s);
  assert.equal(c.gear.slots.body, undefined, 'set down for repair');
  const worn = s.items.find((it) => it && it.k === 'tunic');
  assert.ok(worn && worn.f, 'forbidden while it waits');
  const hb = centrePlaza(s);
  spawn(s, 'cloth', 'linen', 0, 5, hb.x - 4, hb.y + 1);
  tl.prio[WORK_IDS.indexOf('tailor')] = 1;
  let done = null;
  for (let k = 0; k < 6000 && !done; k++) { tick(s); const t = s.items.find((it) => it && it.k === 'tunic'); if (t && WR.wearOf(t) === 0) done = t; }
  assert.ok(done, 'the tunic was repaired');
  assert.equal(done.f, false, 'and is free to wear again');
  let cloth = 0; for (const it of s.items) if (it && it.k === 'cloth') cloth += it.n;
  assert.equal(cloth, 5 - WORKSHOP2.repairMat, 'cloth used');
  R.setWorkshop2(null);
});

test('WSH furniture wear: beds in use wear and a carpenter mends them in place with wood', () => {
  R.setWorkshop2(true);
  const s = colony('WSH-fix');
  const t = bench(s, 'table', 4, -6), rug = bench(s, 'rug', 8, -6);   // in the open, wood
  for (let d = 0; d < 6; d++) atHour(s);
  assert.equal(WR.furnWear(s, t), 3, 'a table in use: a point every 2 days');
  assert.equal(WR.furnWear(s, rug), 0, 'a rug does not wear');
  WR.setFurnWear(s, t, 60);
  const cb = bench(s, 'carpenter', -6, 3);
  applyCommand(s, { t: 'wsh2', op: 'bill', bId: cb.id, on: true });
  const hb = centrePlaza(s);
  spawn(s, 'wood', 'wood', 0, 10, hb.x - 4, hb.y + 1);
  s.col[1].prio[WORK_IDS.indexOf('craft')] = 1;
  for (let k = 0; k < 6000 && WR.furnWear(s, t) > 0; k++) tick(s);
  assert.equal(WR.furnWear(s, t), 0, 'mended');
  R.setWorkshop2(null);
});

test('WSH save and reload: the record, names and wear survive; the game continues identically', () => {
  R.setWorkshop2(true);
  const s = colony('WSH-save');
  const r = room(s, [[1, 1, 'table', 4, s.col[0].id]], 6, 6);
  R.ensureRec(s); WR.setFurnWear(s, r.b[0], 33);
  dress(s.col[0], 'body', 'tunic', 'linen', 70);
  const hb = centrePlaza(s);
  const id = spawn(s, 'chair', 'granite', 4, 1, hb.x + 2, hb.y + 2, { maker: s.col[0].id });
  R.wsh2Tap(s, { name: 'masterwork', data: { itemId: id, colId: s.col[0].id } });
  atHour(s);
  const s2 = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(s2), stateHash(s));
  assert.equal(WR.furnWear(s2, s2.bld[r.b[0].id]), WR.furnWear(s, r.b[0]));
  assert.equal(s2.items[id].name, s.items[id].name);
  for (let k = 0; k < 400; k++) { tick(s); tick(s2); }
  assert.equal(stateHash(s2), stateHash(s));
  R.setWorkshop2(null);
});
