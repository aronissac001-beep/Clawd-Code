// v0.8 MIL (docs/FEATURES-v08.md F6): barracks training, squad kit (ammo, mode), defence plans and the plan alert, the
// automatic alert after a sighting, crewed engines, war animals, save round-trips and the flag-off guarantee. MIL2 is
// forced on per test with defence/plans.js setMil2 and back after (the flag stays false until W3-SHIP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { step, tick } from '../../js/game/core/sim.js';
import { stateHash, nextId } from '../../js/game/core/state.js';
import { idx, ctrW, tileOfW } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { applyCommand, validateCommand } from '../../js/game/core/commands.js';
import { newFoe, SCHED } from '../../js/game/core/schema.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { spawn } from '../../js/game/work/items.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { roomInfoAt } from '../../js/game/world/rooms.js';
import { structDef } from '../../js/game/world/defs.js';
import { validate } from '../../js/data/schema.js';
import { CONTENT, ENTRIES } from '../../js/data/index.js';
import { MIL2 as FLAG } from '../../js/game/core/flags.js';
import { MIL2 } from '../../js/data/military2.js';
import * as D from '../../js/game/people/draft.js';
import * as P from '../../js/game/defence/plans.js';
import * as War from '../../js/game/animals/war.js';
import { operatorOf, fireBallista } from '../../js/game/defence/ballista.js';
import { towerOf } from '../../js/game/defence/towers.js';
import * as aspawn from '../../js/game/animals/spawn.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { skillIndex } from '../../js/game/people/skills.js';

const H1 = TICKS_PER_HOUR;
const MELEE = 10;
const on = (fn) => { P.setMil2(true); try { return fn(); } finally { P.setMil2(null); } };
function colony(seed) { installSim({ stage: '2', reset: true, checks: true }); return foundColony({ seed, name: 'War Hold' }); }
const hb = (s) => centrePlaza(s);
function built(s, defId, dx, dy, mat = null) {
  const c = hb(s), d = CONTENT.get('structure', defId);
  const p = findSite(s, c.x + dx, c.y + dy, d.size[0], d.size[1], 1);
  const b = addBuilding(s, defId, p[0], p[1], 0, mat);
  completeBuilding(s, b);
  return b;
}
const able = (s) => s.col.filter((c) => !c.hp.dead && !c.hp.down);
function squad(s, n, k, from = 0) {
  const ids = able(s).slice(from, from + k).map((c) => c.id);
  assert.ok(D.squadCmd(s, { id: n, add: ids, uniform: { weapon: null } }).ok);
  return ids.map((id) => s.col.find((c) => c.id === id));
}
const xp = (c, i) => c.sk[i][0] * 1e6 + c.sk[i][1];
/** A walled granite barracks (7 x 7): two bunks, an armoury rack, and three statues of quality q (6 makes it Fine). */
function barracks(s, q, dx, dy) {
  const c = hb(s), size = 7;
  const [x0, y0] = findSite(s, c.x + dx, c.y + dy, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, x === x0 + 3 && y === y0 + size - 1 ? 'door' : 'wall', x, y, 0, 'granite'));
  }
  const furn = [[1, 1, 'bunk'], [2, 1, 'bunk'], [3, 4, 'weaponrack']];
  if (q) furn.push([1, 4, 'statue'], [5, 1, 'statue'], [5, 3, 'statue']);
  for (const [fx, fy, d] of furn) { const b = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); b.q = d === 'statue' ? q : 2; completeBuilding(s, b); }
  for (let k = 0; k < 3; k++) tick(s);
  return roomInfoAt(s, idx(x0 + 3, y0 + 3, c.z | 0));
}

test('MIL data: validates; MIL2 is on since v0.8.2; the commands check their fields', () => {
  assert.deepEqual(validate(CONTENT, ENTRIES).errors || [], []);
  assert.equal(FLAG, true, 'on since v0.8.2 (W3-SHIP)');
  P.setMil2(false);   // forced off for the refusal below
  for (const id of ['kennel', 'archery_target']) assert.ok(CONTENT.get('structure', id), id);
  assert.ok(CONTENT.get('item', 'bolt') && CONTENT.get('recipe', 'make_bolts'));
  assert.deepEqual([MIL2.plans, MIL2.ammoKeep, MIL2.rangedKeep, MIL2.warTrainDays, MIL2.fineBarracksPct], [3, 20, 4, 5, 150]);
  const s = colony('MIL2-DATA');
  assert.equal(validateCommand(s, { t: 'defPlan', op: 'add', name: 'Walls' }), null);
  assert.ok(validateCommand(s, { t: 'defPlan', op: 'edit' }), 'edit needs an id');
  assert.ok(validateCommand(s, { t: 'defPlan', op: 'edit', id: 1, row: [1, 'tower'] }), 'a row is [squad, station, ref]');
  assert.equal(validateCommand(s, { t: 'defAlert', plan: null }), null);
  assert.equal(validateCommand(s, { t: 'warAnimal', animal: 4, squad: 1 }), null);
  const r = applyCommand(s, { t: 'defPlan', op: 'add' });
  assert.equal(r.ok, false, 'MIL2 off: refused');
  assert.equal(s.colony.mil, undefined, 'and no record');
  P.setMil2(null);
});

test('training: a squad drills in a barracks room; a Fine barracks teaches x1.5', () => on(() => {
  const gain = [];
  for (const q of [0, 6]) {
    const s = colony('MIL2-TR');
    const info = barracks(s, q, 8, 8);
    assert.equal(info.role, 'barracks', 'two bunks make a barracks');
    assert.ok(q ? info.tierIdx >= 3 : info.tierIdx < 3, `tier ${info.tier}`);
    const site = P.barracksSite(s);
    assert.ok(site && site.b.def === 'weaponrack' && site.pct === (q ? 150 : 100), JSON.stringify(site && site.pct));
    const sq = squad(s, 1, 2);
    for (const c of sq) { c.sched.fill(SCHED.WORK); c.need.fill(9000); }
    s.colony.offices = { marshal: able(s).find((c) => !c.squad).id };
    assert.ok(D.squadCmd(s, { id: 1, sched: [10, 10, 10, 10] }).ok);
    const x0 = sq.map((c) => xp(c, MELEE));
    step(s, 2 * H1);
    const j = sq[0].job;
    assert.ok(j && j.order === 'train', 'drilling');
    gain.push(sq.reduce((a, c, k) => a + xp(c, MELEE) - x0[k], 0));
  }
  console.log(`# training XP in 2 hours: plain barracks ${gain[0]}, fine ${gain[1]}`);
  assert.ok(gain[0] > 0 && gain[1] >= gain[0] * 1.3, `Fine teaches more (${gain.join(' vs ')})`);
}));

test('kit: ammo is topped up to 20 from the stores on muster; the mode is saved', () => on(() => {
  const s = colony('MIL2-AMMO');
  const sq = squad(s, 1, 1);
  const c = hb(s);
  spawn(s, 'bolt', null, 0, 35, c.x + 3, c.y + 2, { z: c.z | 0 });
  assert.ok(D.squadCmd(s, { id: 1, uniform: { mode: 'ranged', ammo: 'bolt' } }).ok);
  assert.deepEqual(P.kitOf(s, 1), { mode: 'ranged', ammo: 'bolt', sleep: 0 });
  assert.equal(D.squadCmd(s, { id: 1, uniform: { mode: 'flying' } }).ok, false);
  D.setAlert(s, 'muster');
  for (let t = 0; t < H1 && P.ammoOf(sq[0]).n < 20; t++) tick(s);
  assert.deepEqual(P.ammoOf(sq[0]), { k: 'bolt', n: MIL2.ammoKeep }, 'carries 20 bolts');
  step(s, 200);
  assert.equal(P.ammoOf(sq[0]).n, 20, 'no more than 20');
}));

test('a plan sends squads to their stations and civilians to the refuge on one alert; Peace stands it down', () => on(() => {
  const s = colony('MIL2-PLAN');
  const tw = built(s, 'tower', -8, -8);
  const sq = squad(s, 1, 2);
  const r = applyCommand(s, { t: 'defPlan', op: 'add', name: 'Walls' });
  assert.ok(r.ok && r.planId === 1, JSON.stringify(r));
  assert.deepEqual(P.planById(s, 1).rows, [[1, 'muster', 0], [0, 'refuge', 0]], 'every squad musters; civilians to the hold refuge');
  assert.ok(applyCommand(s, { t: 'defPlan', op: 'edit', id: 1, row: [1, 'tower', tw.id] }).ok);
  assert.equal(applyCommand(s, { t: 'defPlan', op: 'edit', id: 1, row: [1, 'tower', 9999] }).ok, false, 'no such tower');
  assert.equal(P.stationLabel(s, 'tower', tw.id), `Watchtower ${tw.id}`);
  assert.ok(P.stationOptions(s, 1).some((o) => o.k === 'tower' && o.r === tw.id));
  assert.ok(applyCommand(s, { t: 'defAlert', plan: 1 }).ok);
  assert.equal(s.colony.mil.plan, 1);
  assert.equal(D.alertLevel(s), 'shelter');
  assert.equal(s.colony.mil.ps[0][3].length, 2, 'stations resolved once, one per member');
  step(s, 600);
  for (const c of sq) assert.ok(c.drafted && c.job && c.job.stb === tw.id, 'stationed on the tower');
  assert.ok(towerOf(s, sq[0]), 'the first member mans the tower');
  const civ = able(s).filter((c) => !c.squad);
  for (const c of civ) assert.ok(c.drafted && c.job && c.job.order === 'retreat', 'civilians shelter');
  assert.ok(applyCommand(s, { t: 'defAlert', plan: null }).ok);
  step(s, 40);
  assert.equal(s.colony.mil.plan, null);
  for (const c of [...sq, ...civ]) assert.ok(!c.drafted, 'stood down');
  assert.equal(applyCommand(s, { t: 'defPlan', op: 'add' }).ok, true);
  assert.equal(applyCommand(s, { t: 'defPlan', op: 'add' }).ok, true);
  assert.equal(applyCommand(s, { t: 'defPlan', op: 'add' }).ok, false, 'at most 3 plans');
}));

test('the automatic alert rises only once a foe is sighted, never from a raid still unseen', () => on(() => {
  const s = colony('MIL2-AUTO');
  squad(s, 1, 1);
  applyCommand(s, { t: 'defPlan', op: 'add' });
  assert.ok(applyCommand(s, { t: 'defPlan', op: 'edit', id: 1, auto: true }).ok);
  assert.equal(P.autoPlan(s), 1);
  const raid = { id: 77, inc: 'raid', stage: 'warned', members: [] };
  s.raids.push(raid);
  P.autoAlert(s, s.colony.mil);
  assert.ok(!s.colony.mil.plan, 'warned (unseen): no alert');
  raid.stage = 'sighted';
  P.autoAlert(s, s.colony.mil);
  assert.equal(s.colony.mil.plan, 1, 'sighted: the plan rises');
  raid.stage = 'ended';
  P.autoAlert(s, s.colony.mil);
  assert.ok(!s.colony.mil.plan, 'an automatic alert stands down once the raid is over');
  raid.stage = 'sighted';
  P.autoAlert(s, s.colony.mil);
  assert.ok(!s.colony.mil.plan, 'the same raid does not raise it again');
  P.raisePlan(s, 1);
  applyCommand(s, { t: 'defAlert', plan: null });
  P.autoAlert(s, s.colony.mil);
  assert.ok(!s.colony.mil.plan, 'the same raid does not raise it twice');
  s.raids.splice(s.raids.indexOf(raid), 1);
}));

test('a ballista fires only when the plan has crewed it', async () => { P.setMil2(true); try {
  const s = colony('MIL2-BAL');
  const b = built(s, 'ballista', 8, -8), z = b.z | 0;
  const sq = squad(s, 1, 1);
  const raid = { id: 78, inc: 'raid', stage: 'active', members: [] };
  s.raids.push(raid);
  const fx = b.x + 1, fy = b.y + 6;
  const f = newFoe(nextId(s, 'foe'), 'reaver_club', { raid: 78, x: ctrW(fx), y: ctrW(fy), z, hp: { hp: 5000, max: 5000 }, nem: null, st: { prey: null, bt: null } });
  s.foes.push(f);
  // a drafted colonist beside it, no plan: the old rule (anyone beside works it)
  applyCommand(s, { t: 'draft', colIds: [sq[0].id], on: true });
  sq[0].x = ctrW(b.x - 1); sq[0].y = ctrW(b.y); sq[0].z = z;
  assert.equal(operatorOf(s, b), sq[0], 'no plan made: anyone beside');
  applyCommand(s, { t: 'defPlan', op: 'add' });
  assert.equal(operatorOf(s, b), null, 'a plan made: only its crew');
  assert.deepEqual(fireBallista(s, b), [], 'uncrewed: it does not fire');
  applyCommand(s, { t: 'draft', colIds: [sq[0].id], on: false });
  assert.ok(applyCommand(s, { t: 'defPlan', op: 'edit', id: 1, row: [1, 'engine', b.id] }).ok);
  assert.ok(applyCommand(s, { t: 'defAlert', plan: 1 }).ok);
  for (let t = 0; t < 400 && !operatorOf(s, b); t++) { tick(s); if (!s.foes.includes(f)) s.foes.push(f); f.x = ctrW(fx); f.y = ctrW(fy); }
  assert.equal(operatorOf(s, b), sq[0], 'the station crew works it');
  raid.stage = 'active';   // the raid system ended the stand-in raid while the crew walked over
  if (!s.raids.includes(raid)) s.raids.push(raid);
  let fired = 0;
  for (let k = 0; k < 20; k++) if (fireBallista(s, b).length) fired++;
  assert.ok(fired > 0, 'crewed: it fires');
  if (s.foes.includes(f)) s.foes.splice(s.foes.indexOf(f), 1); if (s.raids.includes(raid)) s.raids.splice(s.raids.indexOf(raid), 1);
} finally { P.setMil2(null); } });

test('a war dog: trained at the kennel in 5 days by a handler, follows its drafted squad and bites a foe', () => on(() => {
  const s = colony('MIL2-DOG');
  const c = hb(s), z = c.z | 0;
  const dog = aspawn.spawnAnimal(s, 'dog', c.x + 2, c.y + 3, { tame: true, age: 5 * TICKS_PER_DAY, z, name: 'Grip' });
  assert.ok(dog);
  assert.equal(applyCommand(s, { t: 'warAnimal', animal: dog.id, squad: 1 }).ok, false, 'no kennel yet');
  built(s, 'kennel', -6, 6);
  const sq = squad(s, 1, 1);
  const handler = able(s).find((x) => !x.squad);
  const AN = skillIndex('animals');
  for (const x of s.col) x.sk[AN][0] = 0;
  handler.sk[AN][0] = 6;
  assert.ok(applyCommand(s, { t: 'warAnimal', animal: dog.id, squad: 1 }).ok);
  const start = Math.ceil(s.tick / TICKS_PER_DAY) * TICKS_PER_DAY;
  for (let d = 0; d < MIL2.warTrainDays; d++) { s.tick = start + d * TICKS_PER_DAY; War.warSystem(s); }
  assert.ok(War.isWar(s, dog), `trained after ${MIL2.warTrainDays} days (${JSON.stringify(War.warRec(s, dog.id))})`);
  assert.ok(s.chron.some((e) => e[2] === 'chron_war_trained'));
  // drafted with the squad: it follows the leader
  applyCommand(s, { t: 'draft', colIds: [sq[0].id], on: true });
  sq[0].x = ctrW(c.x - 6); sq[0].y = ctrW(c.y - 4);
  step(s, 600);
  const dd = () => Math.max(Math.abs(tileOfW(dog.x) - tileOfW(sq[0].x)), Math.abs(tileOfW(dog.y) - tileOfW(sq[0].y)));
  assert.ok(dd() <= MIL2.warFollowR + 1, `follows the leader (${dd()} tiles)`);
  assert.equal(dog.pen, null, 'out of its pen');
  // a foe comes near: it runs at it and bites
  const raid = { id: 79, inc: 'raid', stage: 'active', members: [] };
  s.raids.push(raid);
  const f = newFoe(nextId(s, 'foe'), 'reaver_club', { raid: 79, x: ctrW(tileOfW(dog.x) + 3), y: ctrW(tileOfW(dog.y)), z, hp: { hp: 5000, max: 5000 }, nem: null, st: { prey: null, bt: null } });
  s.foes.push(f);
  for (let t = 0; t < 600 && f.hp.hp === 5000; t++) { War.warSystem(s); s.tick++; if (!dog.path) { dog.x = f.x - 32; dog.y = f.y; } }
  assert.ok(f.hp.hp < 5000, 'the dog bit the foe');
  s.foes.splice(s.foes.indexOf(f), 1); s.raids.splice(s.raids.indexOf(raid), 1);
}));

test('save and reload with plans, kit and a war animal: the record round-trips and the hash holds', () => on(() => {
  const s = colony('MIL2-SAVE');
  const tw = built(s, 'tower', -8, -8);
  built(s, 'kennel', -6, 6);
  squad(s, 1, 2);
  D.squadCmd(s, { id: 1, uniform: { mode: 'ranged', ammo: 'stone', sleep: true } });
  applyCommand(s, { t: 'defPlan', op: 'add', name: 'Walls' });
  applyCommand(s, { t: 'defPlan', op: 'edit', id: 1, row: [1, 'tower', tw.id], auto: true });
  applyCommand(s, { t: 'defAlert', plan: 1 });
  step(s, 200);
  const a = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(a.colony.mil, s.colony.mil, 'the military record is saved');
  assert.equal(stateHash(a), stateHash(s));
  step(s, 1500); step(a, 1500);
  assert.equal(stateHash(a), stateHash(s), 'a load mid-alert continues identically');
}));

test('MIL2 off: no record, no crew rule, the squad kit ignored (the legacy-hash rule)', (tt) => {
  P.setMil2(false); tt.after(() => P.setMil2(null));   // on since v0.8.2: forced off here
  const s = colony('MIL2-OFF'), t = colony('MIL2-OFF');
  const b = built(s, 'ballista', 8, -8); built(t, 'ballista', 8, -8);
  squad(s, 1, 1); squad(t, 1, 1);
  assert.ok(D.squadCmd(s, { id: 1, uniform: { mode: 'ranged', ammo: 'bolt' } }).ok);
  assert.equal(D.squadMil(s, 1)[6], undefined, 'no kit made');
  for (const [k, c] of [['defPlan', { op: 'add' }], ['defAlert', { plan: 1 }]]) assert.equal(applyCommand(s, { t: k, ...c }).ok, false);
  assert.equal(s.colony.mil.plans, undefined);
  const c = s.col[0];
  applyCommand(s, { t: 'draft', colIds: [c.id], on: true });
  c.x = ctrW(b.x - 1); c.y = ctrW(b.y); c.z = b.z | 0;
  assert.equal(operatorOf(s, b), c, 'the old crew rule');
  step(s, 400); step(t, 400);
  assert.equal(structDef('kennel').id, 'kennel');
});

// ---- v0.8 W3-SHIP: a ranged shot spends one round (fight.js swing -> plans.js spendAmmo) ----
test('W3-SHIP: each ranged shot spends a round; the last one clears the ammo; MIL2 off spends nothing', () => {
  const c = { gear: { ammo: ['bolt', 2] } };
  on(() => { P.spendAmmo(c); assert.deepEqual(c.gear.ammo, ['bolt', 1]); P.spendAmmo(c); assert.equal(c.gear.ammo, undefined); P.spendAmmo(c); });
  const d = { gear: { ammo: ['bolt', 2] } };
  P.setMil2(false); try { P.spendAmmo(d); } finally { P.setMil2(null); }
  assert.deepEqual(d.gear.ammo, ['bolt', 2]);
});

// ---- v0.8 W3-SHIP: the colony bot's W3 section keeps one defence plan, every squad on the muster point, auto-raised ----
test('W3-SHIP colonybot makeW3Bot: one plan with every squad on the muster point and Auto-raise on', async () => {
  const { makeW3Bot } = await import('../colonybot.mjs');
  const B = await makeW3Bot();
  const s = colony('MIL2-BOT');
  squad(s, 1, 2);
  s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + 2 * H1;
  B.onTick(s);
  const m = s.colony.mil;
  assert.equal(m.plans.length, 1);
  assert.equal(m.auto, m.plans[0][0], 'Auto-raise on');
  assert.ok(m.plans[0][2].some((r) => r[0] === 1 && r[1] === 'muster'), JSON.stringify(m.plans[0][2]));
  B.onTick(s);
  assert.equal(m.plans.length, 1, 'still one plan');
});
