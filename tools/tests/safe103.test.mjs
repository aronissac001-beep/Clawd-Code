// v0.10.3 SAFE: nobody is walled in, nobody starves behind a flood, and what people need is built first.
//   node --test tools/tests/safe103.test.mjs
// Oracle: (1) a torch sconce in a corridor one tile wide leaves it open; a wall at the mouth of a corridor waits while a person, a
// visitor or a tame animal is inside, says so on its card, sends an idle one out, and is finished once they are out, by a builder who
// stays on the hold's side; a wall in the open costs nothing. (2) Someone behind a wall, a barred door or deep water gets out
// long before starving: swims only as far as their breath, opens or takes down the hold's own pieces, digs; a prisoner stays; the
// alert names them and the button orders it. (3) With too little wood for the beds no end table is made, unless its bill was moved
// up; with enough, nothing changes. Saved half way, each goes on to the same hash; a hold with nobody cut off saves nothing new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash, checkState } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { idx, tx, ty, W, PLANE, TER, ctrW } from '../../js/game/core/grid.js';
import { WORK_IDS, newBill } from '../../js/game/core/schema.js';
import { structDef, all } from '../../js/game/core/content.js';
import { grantTech } from '../../js/game/colony/research.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { completeBuilding, buildWork, openNeeds, supplied, canGoOn } from '../../js/game/work/construct.js';
import { passable, mineTile, compOf, setFloor } from '../../js/game/world/terrain.js';
import { ignite, burning, firesNear } from '../../js/game/world/fire.js';
import { setFluid, structPass } from '../../js/game/world/pass.js';
import { setGate } from '../../js/game/world/mechanisms.js';
import { revealAround } from '../../js/game/world/fog.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { colTile, endJob } from '../../js/game/work/reserve.js';
import { shutBy, splitBy } from '../../js/game/work/shutin.js';
import { ESCAPE, plan, wayOut, homeGround, shutInPeople, cutRec } from '../../js/game/work/escape.js';
import { isNeed, isExtra, anyShort, billHeld, pieceHeld, needWaits } from '../../js/game/work/needfirst.js';
import { refreshBuildingIndex } from '../../js/game/work/windex.js';
import { BUILD_GIVER } from '../../js/game/work/givers/build.js';
import { CRAFT_GIVER } from '../../js/game/work/givers/craft.js';
import { buildingStatus } from '../../js/ui/peek.js';
import { ALERT_RULES } from '../../js/ui/alerts.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { canSwim, DROWN } from '../../js/game/systems/pathing.js';

const hold = (seed = 103) => { installSim({ stage: '2', reset: true, checks: true }); const s = foundColony({ seed, name: 'Safe Hold', d: 20 }); for (const id of ['carpentry', 'masonry', 'simplemachines']) grantTech(s, id); tick(s); return s; };
const clone = async (s) => { forgetPristine(); const b = await loadBlob(await saveBlob(s)); assert.equal(stateHash(b), stateHash(s), 'as saved'); return b; };
const run = (s, n, until = null) => { let k = 0; for (; k < n && !(until && until()); k++) { s.rt.events.length = 0; tick(s); } return k; };
const both = (a, b, n) => { for (let k = 0; k < n; k++) { run(a, 1); run(b, 1); if (k % 300 === 0) assert.equal(stateHash(b), stateHash(a), `tick ${a.tick}`); } assert.equal(stateHash(b), stateHash(a)); };
const send = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.reason}`); return r; };
const place = (s, d, x, y, z, rot = 0) => s.bld[send(s, { t: 'place', def: d, x, y, z, rot }).id];
const build = (s, d, x, y, z, rot = 0) => { const b = place(s, d, x, y, z, rot); completeBuilding(s, b); return b; };
const supply = (b) => { for (const k of openNeeds(b)) b.got[k === 'blocks' ? 'block' : k] = b.need[k]; b.st = 'frame'; if (!b.mat) b.mat = 'wood'; assert.ok(supplied(b)); };
const put = (s, c, x, y, z) => { if (c.job) endJob(s, c, 'interrupt'); c.x = ctrW(x); c.y = ctrW(y); c.z = z; c.path = null; };
const at = (c) => { const i = colTile(c); return [tx(i), ty(i), c.z | 0]; };
const feed = (s) => { for (const c of s.col) for (let k = 0; k < c.need.length; k++) if (c.need[k] < 8000) c.need[k] = 8000; };
const only = (s, c, ids) => { for (let w = 0; w < WORK_IDS.length; w++) c.prio[w] = ids.includes(WORK_IDS[w]) ? 1 : 0; c.custom = true; };
const alert = (s) => ALERT_RULES.find((r) => r.id === 'shutin').test(s, { idleSince: new Map() }, null);
/** An open, unbuilt place of w x h tiles by the hold centre. */
function site(s, w, h) {
  const [cx, cy, z] = holdCentre(s), lying = new Set(s.items.filter(Boolean).map((it) => idx(it.x, it.y, it.z | 0)));
  for (let r = 3; r < 46; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || x < 3 || y < 3 || x + w > W - 3 || y + h > W - 3) continue;
    let ok = true;
    for (let v = 0; v < h && ok; v++) for (let u = 0; u < w && ok; u++) { const i = idx(x + u, y + v, z); ok = passable(s, i) && !lying.has(i) && s.rt.occ[i] < 0 && s.L.plant[i] === 0 && !(s.L.fluid[i] & 7) && s.L.terrain[i] !== TER.SHALLOW; }
    if (ok) return [x, y, z];
  }
  assert.fail('no open place');
}
/** A corridor one tile wide, 5 long, open at the west: [the mouth x, y, z, the far end x]. */
function corridor(s) {
  const [x, y, z] = site(s, 9, 5);
  for (let u = 1; u <= 6; u++) { build(s, 'wall', x + u, y + 1, z); build(s, 'wall', x + u, y + 3, z); }
  build(s, 'wall', x + 6, y + 2, z);
  run(s, 2);
  return { x: x + 1, y: y + 2, z, end: x + 5 };
}

test('a torch sconce, a rug and a wall gauge leave their tile open; lamps, posts and walls still close theirs', () => {
  const s = hold();
  const pass = (d) => structPass(s, { id: 1, def: d, st: 'done', x: 0, y: 0, z: 0 }).walk !== 0;
  for (const d of ['sconce', 'loomtapestry', 'feltrug', 'prayermat', 'heat_vent', 'airgauge', 'heatgauge']) { assert.ok(structDef(d), d); assert.ok(pass(d), `${d} is walked past`); }
  for (const d of ['wall', 'brazier', 'lantern', 'well']) assert.ok(!pass(d), `${d} blocks`);
  const c = corridor(s), w = s.col[0];
  put(s, w, c.end, c.y, c.z);
  build(s, 'sconce', c.x + 1, c.y, c.z); run(s, 2);
  assert.equal(compOf(s, colTile(w)), compOf(s, colTile(s.col[1])), 'the corridor stays open past the sconce');
});

test('a wall that would shut someone in waits, says who, and is finished once they are out', () => {
  const s = hold(), c = corridor(s), [wren, bo] = s.col;
  for (const o of s.col) only(s, o, []);
  only(s, bo, ['build']);
  put(s, wren, c.end, c.y, c.z);
  send(s, { t: 'draft', colIds: [wren.id], on: true }); send(s, { t: 'order', colIds: [wren.id], kind: 'hold' });
  const b = place(s, 'wall', c.x, c.y, c.z); supply(b); run(s, 2);
  const cut = shutBy(s, b);
  assert.deepEqual(cut.who.map((x) => x.id), [wren.id]);
  assert.equal(buildingStatus(s, b), `Would shut ${wren.name.split(' ')[0]} in. Waiting`);
  for (let k = 0; k < 4; k++) { run(s, 500); feed(s); }
  assert.notEqual(b.st, 'done', 'it waits');
  assert.deepEqual(at(wren), [c.end, c.y, c.z]);
  send(s, { t: 'draft', colIds: [wren.id], on: false });
  let k = 0; for (; k < 20 && b.st !== 'done'; k++) { run(s, 200); feed(s); }
  assert.equal(b.st, 'done', 'an idle person steps out of the way and the wall is finished');
  for (const o of s.col) assert.ok(!(o.y >= 0 && at(o)[1] === c.y && at(o)[0] > c.x && at(o)[0] <= c.end), `${o.name} is outside`);
  assert.equal(new Set(s.col.map((o) => compOf(s, colTile(o)))).size, 1);
  assert.equal(cutRec(s), null);
});

test('someone who walks in while it is built stops the last blow, and the work is kept', () => {
  const s = hold(), c = corridor(s), [wren, bo] = s.col;
  for (const o of s.col) only(s, o, []);
  only(s, bo, ['build']);
  const b = place(s, 'wall', c.x, c.y, c.z); supply(b);
  run(s, 3000, () => b.work > 0);
  assert.ok(b.work > 0 && b.st !== 'done');
  put(s, wren, c.end, c.y, c.z); send(s, { t: 'draft', colIds: [wren.id], on: true }); send(s, { t: 'order', colIds: [wren.id], kind: 'hold' });
  for (let k = 0; k < 5; k++) { run(s, 300); feed(s); }
  assert.notEqual(b.st, 'done'); assert.equal(b.work, buildWork(b), 'all but the last blow');
});

test('a builder closes a room from the side of the hold, never from inside', () => {
  const s = hold(), c = corridor(s), bo = s.col[1];
  for (const o of s.col) only(s, o, []);
  only(s, bo, ['build']);
  put(s, bo, c.x + 1, c.y, c.z);   // beside the gap, on the inside
  const b = place(s, 'wall', c.x, c.y, c.z); supply(b);
  let k = 0; for (; k < 20 && b.st !== 'done'; k++) { run(s, 200); feed(s); }
  assert.equal(b.st, 'done'); assert.ok(at(bo)[0] < c.x || at(bo)[1] !== c.y, `they stand outside, at ${at(bo)}`);
  assert.equal(new Set(s.col.map((o) => compOf(s, colTile(o)))).size, 1);
});

test('visitors and tame animals count; a fence round a pen, an animal in its pen and a visitor by the map edge do not', () => {
  const s = hold(), c = corridor(s), inside = idx(c.end, c.y, c.z), outside = idx(c.x - 1, c.y, c.z);
  const b = place(s, 'wall', c.x, c.y, c.z); run(s, 2);
  const kinds = () => shutBy(s, b).who.map((x) => x.kind).join();
  assert.equal(kinds(), '');
  const v0 = s.colony.visitors;
  s.colony.visitors = [{ id: 9001, kind: 'merchant', name: 'Osk Reed', at: inside }];
  assert.equal(kinds(), 'visitor'); assert.equal(buildingStatus({ ...s, bld: s.bld }, { ...b, got: { block: b.need.blocks | 0, wood: b.need.wood | 0 } }), 'Would shut Osk in. Waiting');
  s.colony.visitors[0].at = outside; assert.equal(kinds(), ''); s.colony.visitors = v0;
  const kind = all('animal')[0].id, a = { id: 777, kind, name: 'Pip', x: ctrW(c.end), y: ctrW(c.y), z: c.z, hp: null, tame: true, owner: null, pen: null, age: 0, job: null, path: null, st: null };
  s.anim.push(a);
  assert.equal(kinds(), 'anim');
  a.tame = false; assert.equal(kinds(), '', 'a wild one is no concern'); a.tame = true;
  a.pen = 5; s.L.zone[inside] = 5; assert.equal(kinds(), '', 'in its own pen'); s.L.zone[inside] = 0; a.pen = null;
  assert.equal(shutBy(s, { ...b, def: 'fence' }).who.length, 0, 'a fence is there to keep animals in');
  s.anim.pop();
});

test('a wall in the open splits nothing and costs next to nothing', () => {
  const s = hold(), [x, y, z] = site(s, 7, 7), b = place(s, 'wall', x + 3, y + 3, z);
  assert.equal(splitBy(s, b), null);
  const t = process.hrtime.bigint(); for (let k = 0; k < 2000; k++) shutBy(s, b);
  const us = Number(process.hrtime.bigint() - t) / 2000 / 1000;
  assert.ok(us < 250, `${us.toFixed(1)} us a look`);
});

test('someone already walled in takes the wall down after 3 hours and walks home; the alert names them', async () => {
  const s = hold(), c = corridor(s), wren = s.col[0];
  put(s, wren, c.end, c.y, c.z);
  const b = build(s, 'wall', c.x, c.y, c.z);
  run(s, 60);
  assert.equal(cutRec(s).p[0][0], wren.id); assert.equal(alert(s), null, 'no alert in the first hour');
  run(s, TICKS_PER_HOUR + 60);
  const a = alert(s), first = wren.name.split(' ')[0];
  assert.equal(a.text, `${first} is shut in`); assert.deepEqual(a.target, { colonist: wren.id }); assert.match(a.why, /Get them out/);
  assert.equal(shutInPeople(s)[0].hours, 1);
  // saved half way: the same hours go on counting
  const r = await clone(s); assert.deepEqual(checkState(s), []);
  both(s, r, 4 * TICKS_PER_HOUR);
  const home = homeGround(s).home;
  assert.equal(compOf(s, colTile(wren)), home, `out by hour 5, at ${at(wren)}`);
  assert.equal(cutRec(s), null); assert.equal('cut' in s.colony, false, 'nothing is kept');
  assert.equal(s.bld.filter((q) => q && q.def === 'wall' && q.x >= c.x && q.x <= c.end + 1 && q.y >= c.y - 1 && q.y <= c.y + 1).length, 13, 'one piece came down, of 14');
  void b;
});

test('the rescue order: barred doors open, the way is marked, and they come out at once', () => {
  const s = hold(), c = corridor(s), wren = s.col[0];
  put(s, wren, c.end, c.y, c.z);
  const d = build(s, 'door', c.x, c.y, c.z); setGate(s, d, 2); run(s, 60);
  assert.equal(cutRec(s).p.length, 1);
  assert.equal(applyCommand(s, { t: 'rescue', colId: s.col[1].id }).ok, false, 'nobody else needs it');
  const r = send(s, { t: 'rescue', colId: wren.id });
  assert.equal(r.n, 1); run(s, 900, () => !cutRec(s));
  assert.equal(cutRec(s), null); assert.ok(s.bld[d.id], 'the door still stands');
  // a wall instead, and someone who cannot dig: the hold takes it down
  put(s, wren, c.end, c.y, c.z); for (const o of s.col) only(s, o, ['build']);
  setGate(s, d, 0); const w = build(s, 'wall', c.x + 1, c.y, c.z); run(s, 60);
  wren.hp.down = true; send(s, { t: 'rescue', colId: wren.id });
  assert.ok(s.bld.some((b) => b && b.dcon), 'a piece on the way is marked');
  let k = 0; for (; k < 30 && cutRec(s); k++) { run(s, 200); feed(s); }
  assert.equal(cutRec(s), null, 'the builders open it from outside'); void w;
});

/** A tunnel in the rock below: a room at each end behind a door, `len` tiles of deep water between. The hold is in the near room. */
function flooded(s, len) {
  const z = 12;
  let at0 = null;
  for (let y = 10; y < 118 && !at0; y++) for (let x = 6; x + len + 10 < 122 && !at0; x++) { let ok = true; for (let v = -2; v <= 2 && ok; v++) for (let u = -2; u <= len + 8 && ok; u++) { const i = idx(x + u, y + v, z); ok = s.L.terrain[i] === TER.ROCK && s.L.terrain[i + PLANE] === TER.ROCK && s.L.terrain[i - PLANE] === TER.ROCK && !(s.L.fluid[i] & 7); } if (ok) at0 = [x, y]; }
  assert.ok(at0, 'solid rock');
  const [x, y] = at0;
  for (let u = 0; u <= len + 5; u++) { mineTile(s, idx(x + u, y, z)); revealAround(s, idx(x + u, y, z), 1); }
  build(s, 'door', x + 2, y, z); build(s, 'door', x + len + 3, y, z);
  for (let u = 3; u < 3 + len; u++) setFluid(s, idx(x + u, y, z), 7);
  // the hold is on the near side: everyone else and the food
  for (const it of s.items) if (it) it.f = true;
  for (let k = 0; k < 2; k++) spawnItem(s, 'ration', null, 0, 20, x + k, y, { z });
  const wren = s.col.find((c) => !canSwim(c));
  assert.ok(wren, 'someone who cannot swim well');
  for (const c of s.col) put(s, c, c === wren ? x + len + 5 : x, y, z);
  run(s, 2);
  return { x, y, z, wren, far: x + len + 5 };
}
test('deep water: they swim home after an hour, as far as their breath, and nobody drowns', async () => {
  const s = hold(), f = flooded(s, 20), w = f.wren;
  assert.notEqual(compOf(s, colTile(w)), compOf(s, idx(f.x, f.y, f.z)));
  assert.equal(homeGround(s).home, compOf(s, idx(f.x, f.y, f.z)));
  run(s, TICKS_PER_HOUR - 60); assert.equal(at(w)[0], f.far, 'not in the first hour');
  let wet = 0, breath = 0;
  const k = run(s, 1500, () => { if (w.job && w.job.type === 'getout') wet++; breath = Math.max(breath, w.hp.drown | 0); return !cutRec(s) && wet > 0; });
  assert.ok(k < 1500, `home by hour 3, at ${at(w)}`);
  assert.ok(breath > 200 && breath <= ESCAPE.breath && breath < DROWN.grace, `${breath} ticks under water`);
  assert.equal(w.hp.wounds.length, 0); assert.equal(compOf(s, colTile(w)), compOf(s, idx(f.x, f.y, f.z)));
});
test('short of breath in the middle of deep water: they make for the nearest ground to stand on instead of treading water', () => {
  const s = hold(), f = flooded(s, 60), w = f.wren;
  put(s, w, f.x + 34, f.y, f.z); w.hp.drown = 200; run(s, 2);   // 28 tiles to the far shore, 32 to the hold's
  assert.ok(!passable(s, colTile(w))); assert.equal(plan(s, w, 1, homeGround(s).home), null, 'too far for the breath left');
  const way = wayOut(s, w, 1, homeGround(s).home); assert.ok(way && way.length <= 30, 'to the nearer shore');
  const k = run(s, 700, () => passable(s, colTile(w)));
  assert.ok(k < 700 && passable(s, colTile(w)), `on dry ground after ${k} ticks, at ${at(w)}`); assert.equal(w.hp.dead | 0, 0); assert.ok(w.hp.wounds.length <= 2);
});
test('deep water too wide to swim: they do not try it; they dig or cut a stair instead, and get out', async () => {
  const s = hold(), f = flooded(s, 60), w = f.wren, home = homeGround(s).home;
  assert.equal(plan(s, w, 1, home), null, 'too far to swim');
  const way = wayOut(s, w, 3, home);
  assert.ok(way && way.some((i) => s.L.terrain[i] === TER.ROCK), 'later there is a way through the rock');
  run(s, TICKS_PER_HOUR * 2); assert.equal(at(w)[0], f.far); assert.ok(cutRec(s).p[0][3] > s.tick, 'they look again later, not every moment');
  assert.equal(alert(s).text, `${w.name.split(' ')[0]} is shut in`);
  const r = await clone(s);
  both(s, r, 600);
  const o = send(s, { t: 'rescue', colId: w.id }); assert.ok(o.n + o.wet > 0);
  let k = 0; for (; k < 400 && cutRec(s); k++) { run(s, 100); feed(s); }
  assert.equal(cutRec(s), null, `out, after ${k} turns`); assert.equal(w.hp.dead | 0, 0);
});

test('what people need first: no end table while the beds are short of wood, unless it was moved up', () => {
  assert.ok(isNeed(structDef('bed')) && isNeed(structDef('door')) && isNeed(structDef('shelf')) && isNeed(structDef('carpenter')));
  assert.ok(isExtra(structDef('endtable')) && isExtra(structDef('statue')) && isExtra(structDef('chair')) && !isExtra(structDef('table')) && !isExtra(structDef('wall')) && !isExtra(structDef('sconce')));
  const s = hold(), [x, y, z] = site(s, 9, 6);
  for (const it of s.items.slice()) if (it && it.k === 'wood') { it.f = true; }
  const bench = build(s, 'carpenter', x + 1, y + 1, z); run(s, 2);
  bench.bills.push(newBill('make_endtable', { mode: 'forever' }));
  const bed = place(s, 'bed', x + 5, y + 2, z), bed2 = place(s, 'bed', x + 7, y + 2, z);
  assert.ok(bed && bed2 && bench.bills[0].bp && bench.bills[0].recipe === 'make_bed' && bench.bills[0].n === 2, 'the bill for the beds comes first');
  for (const c of s.col) only(s, c, ['craft', 'build', 'haul']);
  spawnItem(s, 'wood', 'wood', 0, 30, x + 1, y + 4, { z }); run(s, 1);
  assert.equal(anyShort(s), true); assert.deepEqual(billHeld(s, bench, 1), { f: { k: 'wood', m: undefined } });
  assert.match(buildingStatus(s, bench), /bed/i);
  const n = (k) => s.items.reduce((t, it) => t + (it && it.k === k ? it.n : 0), 0) + s.bld.filter((b) => b && b.def === k && b.st === 'done').length;
  for (let k = 0; k < 6; k++) { run(s, 300); feed(s); }
  assert.equal(n('endtable'), 0, '30 wood lies there and no end table is made');
  // the player moves it up: made at once
  bench.bills.unshift(bench.bills.pop());
  assert.equal(billHeld(s, bench, 0), null);
  for (let k = 0; k < 12 && !n('endtable'); k++) { run(s, 300); feed(s); }
  assert.equal(n('endtable'), 1); bench.bills.shift();
  // wood for the beds: they are made, and then the tables again
  bench.bills.push(newBill('make_endtable', { mode: 'forever' }));
  spawnItem(s, 'wood', 'wood', 0, 60, x + 1, y + 4, { z }); spawnItem(s, 'wood', 'wood', 0, 60, x + 2, y + 4, { z }); run(s, 1);
  assert.equal(billHeld(s, bench, bench.bills.length - 1), null, '130 wood covers both beds and a table');
  let k = 0; for (; k < 60 && (bed.st !== 'done' || bed2.st !== 'done'); k++) { run(s, 300); feed(s); }
  assert.ok(bed.st === 'done' && bed2.st === 'done', 'both beds stand');
});

test('v0.10.4: planned beds are made before a nearer bench that keeps a stock, while the wood lies ready', () => {
  const s = hold(), [x, y, z] = site(s, 14, 6);
  for (const it of s.items.slice()) if (it && it.k === 'wood') it.f = true;
  const near = build(s, 'carpenter', x + 1, y + 1, z), far = build(s, 'carpenter', x + 11, y + 1, z); run(s, 2);
  near.bills.push(newBill('make_chair', { mode: 'forever' }));
  const bed = newBill('make_bed', { mode: 'count', n: 2 }); bed.bp = true; far.bills.push(bed, newBill('make_chair', { mode: 'forever' })); for (const b of [near, far]) refreshBuildingIndex(s, b);
  const c = s.col[0]; for (const o of s.col) only(s, o, o === c ? ['craft'] : []);
  put(s, c, x + 1, y + 4, z); run(s, 1);
  const first = () => { if (c.job) endJob(s, c, 'interrupt'); c.unreach.length = 0; return CRAFT_GIVER.candidates(s, c)[0].id; };
  assert.equal(needWaits(s, c, far), false, 'no wood: nothing to go there for'); assert.equal(first(), near.id);
  for (let k = 0; k < 4; k++) spawnItem(s, 'wood', 'wood', 0, 50, x + 2 + k, y + 4, { z }); run(s, 1);
  assert.equal(needWaits(s, c, far), true); assert.equal(needWaits(s, c, near), false);
  assert.equal(first(), far.id, 'the beds first, though the other bench is near');
  far.bills.unshift(far.bills.pop());
  assert.equal(needWaits(s, c, far), false, 'the player put the chairs above them');
  far.bills.push(far.bills.shift());
  for (let k = 0; k < 40 && far.bills.some((b) => b.bp); k++) { run(s, 300); feed(s); }
  assert.ok(!far.bills.some((b) => b.bp), 'both beds are made');
});

test('v0.10.4: whoever fled a fire moves on when it reaches the place they wait, and keeps two tiles from the flames', () => {
  const s = hold(), [x, y, z] = site(s, 14, 12), c = s.col[0];
  for (let v = 0; v < 12; v++) for (let u = 0; u < 14; u++) setFloor(s, idx(x + u, y + v, z), 1);   // boards: all of it burns
  put(s, c, x + 6, y + 6, z); run(s, 1);
  ignite(s, colTile(c)); run(s, 200, () => c.job && c.job.type === 'fleeFire' && c.job.toils[c.job.i].t === 'wait');
  assert.equal(c.job && c.job.type, 'fleeFire'); assert.equal(firesNear(s, colTile(c), 1).length, 0, 'clear of the flames');
  const torso = c.hp.parts[1];
  for (let n = 0; n < 3; n++) {   // the fire catches them up, three times over
    const [px, py] = at(c); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) ignite(s, idx(px + dx, py + dy, z));
    run(s, 120);
    assert.ok(!burning(s, colTile(c)), `time ${n + 1}: off the burning tile`);
  }
  assert.ok(!c.hp.dead && c.hp.parts[1] >= torso - 24, `a burn or two each time, not one every step (${torso} to ${c.hp.parts[1]})`);
});

test('v0.10.4: twenty near walls with no stone in the hold do not hide a wooden wall further off that can go up now', () => {
  const s = hold(), [x, y, z] = site(s, 14, 8);
  for (const it of s.items) if (it && it.k !== 'wood') it.f = true;
  for (const it of s.items.slice()) if (it && it.k === 'wood') it.f = true;
  const c = s.col[0], stone = [];
  for (let u = 0; u < 10; u++) for (const v of [1, 3]) stone.push(s.bld[send(s, { t: 'place', def: 'wall', x: x + u, y: y + v, z, rot: 0, mat: 'granite' }).id]);
  const far = s.bld[send(s, { t: 'place', def: 'wall', x: x + 13, y: y + 6, z, rot: 0, mat: 'wood' }).id];
  put(s, c, x + 1, y + 2, z); run(s, 1); if (c.job) endJob(s, c, 'interrupt'); c.unreach.length = 0;
  assert.equal(BUILD_GIVER.candidates(s, c, 12).length, 0, 'nothing in store: nothing to go on with');
  spawnItem(s, 'wood', 'wood', 0, 20, x + 12, y + 6, { z }); run(s, 1); if (c.job) endJob(s, c, 'interrupt'); c.unreach.length = 0;
  const got = BUILD_GIVER.candidates(s, c, 12);
  assert.deepEqual(got.map((t) => t.id), [far.id]); assert.ok(BUILD_GIVER.valid(s, c, got[0]));
  assert.ok(stone.every((b) => !canGoOn(s, b)) && canGoOn(s, far));
});

test('a statue plan waits for the blocks a door still needs; with enough, both go up', () => {
  const s = hold(), [x, y, z] = site(s, 9, 6);
  for (const it of s.items.slice()) if (it && it.k === 'wood') it.f = true;
  const door = place(s, 'door', x + 1, y + 1, z);
  const deco = all('structure').find((d) => d.kind === 'construct' && isExtra(d) && d.cost && d.cost.wood > 0 && Object.keys(d.cost).length === 1 && (!d.tech || (grantTech(s, d.tech), true)) && !(d.needs || []).length);
  if (deco) {
    const p = place(s, deco.id, x + 5, y + 2, z);
    if (Object.keys(door.need).some((k) => k === 'wood')) { assert.ok(pieceHeld(s, p)); assert.match(buildingStatus(s, p), /goes to beds, doors and stores first/); }
    spawnItem(s, 'wood', 'wood', 0, 100, x + 1, y + 4, { z }); spawnItem(s, 'wood', 'wood', 0, 100, x + 2, y + 4, { z }); run(s, 1);
    assert.equal(pieceHeld(s, p), null);
  }
});

test('a hold with nobody cut off saves nothing new', () => {
  const s = hold(7); run(s, 2400);
  assert.equal('cut' in s.colony, false); assert.deepEqual(checkState(s), []);
});

test('a mark on the map under a button moves the shortest way clear of it and stays on the screen', async () => {
  const { clearOf } = await import('../../js/ui/flowui.js');
  const view = { x0: 0, y0: 0, x1: 400, y1: 600, z: 1 }, col = [{ x0: 340, y0: 200, x1: 390, y1: 244 }, { x0: 280, y0: 248, x1: 390, y1: 300 }, { x0: 340, y0: 304, x1: 390, y1: 348 }];
  const clear = (m, r) => !col.some((q) => m.x + r > q.x0 && m.x - r < q.x1 && m.y + r > q.y0 && m.y - r < q.y1);
  const far = { x: 100, y: 100 }; assert.equal(clearOf(far, 24, 24, col, view), far, 'untouched');
  for (let y = 190; y <= 360; y += 5) for (let x = 262; x <= 398; x += 4) { const m = clearOf({ x, y, id: 7 }, 24, 24, col, view); assert.ok(clear(m, 24), `${x},${y} -> ${m.x},${m.y}`); assert.ok(m.x >= 0 && m.x <= 400 && m.y >= 0 && m.y <= 600); if (m.fx !== undefined) assert.deepEqual([m.fx, m.fy, m.id], [x, y, 7]); }
});
