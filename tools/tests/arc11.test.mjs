// v0.11 ARC (docs/SYSTEMS-V10.md, the modern age): the arc tower, and the loose ends of the last releases.
import './modernurl.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { ctrW, idx, W, H, TER } from '../../js/game/core/grid.js';
import { stateHash } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { setTerrain } from '../../js/game/world/terrain.js';
import { fireCount } from '../../js/game/world/fire.js';
import { setWeather } from '../../js/game/world/weather.js';
import { endJob } from '../../js/game/work/reserve.js';
import { END } from '../../js/game/work/jobs.js';
import { spawn } from '../../js/game/work/items.js';
import { newZone, WORK_IDS } from '../../js/game/core/schema.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { storyteller, raidplan } from '../../js/game/threat/index.js';
import { grantTech } from '../../js/game/colony/research.js';
import { all, def } from '../../js/game/core/content.js';
import { setModern, MODERN } from '../../js/game/core/flags.js';
import { spawnAnimal } from '../../js/game/animals/spawn.js';
import { heldMix } from '../../js/game/threat/mixstate.js';
import { ELECTRIC } from '../../js/data/modern.js';
import * as C from '../../js/game/world/current.js';
import * as A from '../../js/game/defence/arctower.js';
import * as X from '../../js/game/threat/mixuse.js';
import * as BL from '../../js/game/work/bills.js';
import * as UI from '../../js/ui/arcui.js';
import * as GUIDE_TEXT from '../../js/data/text/guide.js';
import { makeJob } from '../../js/game/work/jobs.js';
import { asleep } from '../../js/game/people/needs.js';
import { START_TICK } from '../../js/game/core/time.js';
import { ALERT_RULES, letterName } from '../../js/ui/alerts.js';
import { endText } from '../../js/ui/threatui.js';
import { EntityLayer } from '../../js/engine/render/entities.js';
import { TABLET_ORDER } from '../../js/data/knowsources.js';

const H1 = 600;
function hold(seed) { installSim({ stage: '2', reset: true, checks: true }); const s = foundColony({ seed, name: 'Arc Hold' }); for (const t of all('tech')) grantTech(s, t.id); return s; }
function field(s, R = 14) {
  const cx = (W >> 1) + 20, cy = (H >> 1) + 20;
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
    const i = idx(x, y, 0), b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null;
    if (b) removeBuilding(s, b, false);
    s.L.plant[i] = 0; if (s.L.growth) s.L.growth[i] = 0;
    s.L.floor[i] = 0; s.L.roof[i] = 0;
    setTerrain(s, i, TER.DIRT);
  }
  s.anim.length = 0;
  return [cx, cy];
}
const put = (e, x, y) => { e.x = ctrW(x); e.y = ctrW(y); e.z = 0; e.path = null; return e; };
const build = (s, id, x, y) => { const b = addBuilding(s, id, x, y, 0, null, { z: 0 }); completeBuilding(s, b); return b; };
/** n units into every accumulator, by the record itself. */
const charge = (s, n) => { C.circuits(s); for (const b of s.bld) if (b && b.def === 'accumulator') { const e = s.colony.current.s.find((q) => q[0] === b.id); if (e) e[1] = n * H1; else s.colony.current.s.push([b.id, n * H1]); } };
/** A raid whose foes stand where the test puts them, an arc tower at the middle and a full accumulator on its wire. */
function arena(seed, kinds, o = {}) {
  const s = hold(seed), at = field(s);
  s.st.queue.length = 0;
  step(s, 5 * H1 - s.tick % H1);
  setWeather(s, 'clear', 200);
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + 60);
  let sd = 'w', i = raidplan.edgeTile(s, sd);
  for (const x of ['s', 'e', 'n']) if (i === null) { sd = x; i = raidplan.edgeTile(s, x); }
  e.plan = { pts: 100, edge: { side: sd, i }, goal: 'core', members: kinds, nem: null };
  step(s, e.arriveTick + 1 - s.tick);
  assert.equal(s.foes.length, kinds.length, 'the raid came');
  s.foes.forEach((f, k) => { put(f, at[0] + 5, at[1] - 3 + 2 * k); if (o.hp !== 0) f.hp = { hp: o.hp || 150, max: o.hp || 150 }; });
  s.col.forEach((c, k) => { put(c, at[0] - 13, at[1] - 13 + 2 * k); if (c.job) endJob(s, c, END.CANCEL); });
  const b = build(s, 'arctower', at[0], at[1]);
  let acc = null;
  if (o.acc !== false) {
    const z = newZone(1 + s.zones.reduce((m, q) => Math.max(m, q.id), 0), 'stockpile'), i = idx(at[0] + 13, at[1] + 13, 0); s.zones.push(z); s.L.zone[i] = z.id; spawn(s, 'ingot', 'copper', 0, 20, at[0] + 13, at[1] + 13, { z: 0 });
    acc = build(s, 'accumulator', at[0], at[1] + 3);
    if (!C.circuitOf(s, b)) { const r = applyCommand(s, { t: 'wire', a: b.id, b: acc.id }); assert.ok(r.ok, r.reason); }
    charge(s, o.store === undefined ? 600 : o.store);
  }
  return { s, at, b, acc, foes: s.foes.slice(), col: s.col.slice() };
}
const hurt = (f) => f.hp.max - f.hp.hp;

test('the row: after Arc works, dearer than a ballista, on current; dark while the flag is off', () => {
  const d = def('structure', 'arctower'), q = def('structure', 'ballista');
  assert.deepEqual([d.tech, d.gate, d.size.join()], ['arcworks', 'MODERN', '1,1']);
  assert.ok(d.work > 2 * q.work);
  assert.ok(ELECTRIC.arctower.shot > 0);
  assert.ok(!(d.flags || []).includes('flammable') && !d.light && !d.heat, 'nothing in it burns');
});

test('it strikes the nearest in sight, jumps to two more, stuns for a moment and spends one shot', () => {
  const { s, at, b, foes, acc } = arena('ARC1', ['reaver_club', 'reaver_club', 'reaver_club', 'reaver_club', 'reaver_club']);
  put(foes[0], at[0] + 6, at[1]); put(foes[1], at[0] + 7, at[1] + 1); put(foes[2], at[0] + 8, at[1] + 2); put(foes[3], at[0] + 9, at[1] + 3); put(foes[4], at[0] + 12, at[1]);
  assert.equal(A.shotsLeft(s, b), 30);
  assert.equal(A.arcWhy(s, b), null);
  const hit = A.strikeNow(s, b);
  assert.deepEqual(hit, [foes[0].id, foes[1].id, foes[2].id]);
  assert.deepEqual(foes.map(hurt), [...A.ARC.dmg, 0, 0]);
  assert.equal(C.storedIn(s, acc).stored, 600 - ELECTRIC.arctower.shot);
  assert.ok(foes.slice(0, 3).every(heldMix) && !heldMix(foes[3]));
  const x = foes[0].x; step(s, 10); assert.equal(foes[0].x, x, 'it stands still');
  let n = 10; while (heldMix(foes[0]) && n < 100) { step(s, 1); n++; }
  assert.ok(Math.abs(n - A.ARC.stun) <= 1, `for a moment: ${n}`);
  assert.equal(s.rt.events.filter((e) => e.name === 'arc').length >= 1, true, 'the renderer is told');
});

test('by itself in a fight, and still without current: it says why and what helps', () => {
  const { s, at, b, foes } = arena('ARC2', ['reaver_club'], { store: 45 });
  put(foes[0], at[0] + 4, at[1]);
  step(s, A.ARC.every); const h1 = hurt(foes[0]);
  assert.ok(h1 >= A.ARC.dmg[0], 'nobody works it');
  step(s, 4 * A.ARC.every);
  assert.equal(A.shotsLeft(s, b), 0);
  const w = A.arcWhy(s, b); assert.ok(w && w.text && w.fix, JSON.stringify(w));
  put(foes[0], at[0] + 4, at[1]); const h2 = hurt(foes[0]); assert.deepEqual(A.strikeNow(s, b), []); assert.equal(hurt(foes[0]), h2);
  const lone = arena('ARC2b', ['reaver_club'], { acc: false });
  put(lone.foes[0], lone.at[0] + 3, lone.at[1]);
  assert.deepEqual(A.strikeNow(lone.s, lone.b), []);
  assert.equal(A.arcWhy(lone.s, lone.b).fix, 'wire');
});

test('never ours: people, guests, animals and buildings beside the foe are untouched, and nothing burns', () => {
  const { s, at, b, foes, col } = arena('ARC3', ['reaver_club']);
  put(foes[0], at[0] + 4, at[1]);
  put(col[0], at[0] + 5, at[1]); put(col[1], at[0] + 4, at[1] + 1);
  const a = spawnAnimal(s, 'wolf', at[0] + 3, at[1], { tame: true }) || null, w = build(s, 'wall', at[0] + 4, at[1] - 1), hp = w.hp;
  const an = s.anim.map((q) => JSON.stringify(q.hp)), c0 = [col[0], col[1]].map((c) => JSON.stringify(c.hp));
  for (let k = 0; k < 6; k++) assert.deepEqual(A.strikeNow(s, b), [foes[0].id]);
  assert.deepEqual([col[0], col[1]].map((c) => JSON.stringify(c.hp)), c0);
  assert.deepEqual(s.anim.map((q) => JSON.stringify(q.hp)), an);
  assert.ok(a !== undefined && w.hp === hp && fireCount(s) === 0);
});

test('more in water and rain, less on a spider, least on a body of stone', () => {
  const { s, at, b, foes } = arena('ARC4', ['reaver_club']);
  const f = foes[0]; put(f, at[0] + 4, at[1]);
  assert.equal(A.arcPct(s, f).pct, 100);
  setWeather(s, 'rain', 10); assert.equal(A.arcPct(s, f).pct, A.ARC.rainPct);
  s.L.roof[idx(at[0] + 4, at[1], 0)] = 2; assert.equal(A.arcPct(s, f).pct, 100, 'dry under a roof');
  setTerrain(s, idx(at[0] + 4, at[1], 0), TER.SHALLOW); assert.equal(A.arcPct(s, f).pct, A.ARC.wetPct);
  setTerrain(s, idx(at[0] + 4, at[1], 0), TER.DIRT); setWeather(s, 'clear', 10);
  f.kind = 'great_spider'; assert.deepEqual(A.arcPct(s, f), { pct: A.ARC.deepPct, stun: A.ARC.greatStun });
  assert.ok(b);
});

test('a wall between stops it, and so does distance; a held foe comes after one that can act', () => {
  const { s, at, b, foes } = arena('ARC5', ['reaver_club', 'reaver_club']);
  put(foes[0], at[0] + 4, at[1]); put(foes[1], at[0] + 12, at[1]);
  for (let y = -3; y <= 3; y++) build(s, 'wall', at[0] + 2, at[1] + y);
  assert.deepEqual(A.strikeNow(s, b), [], 'nothing in sight');
  put(foes[0], at[0] - 6, at[1]); put(foes[1], at[0] - 8, at[1] + 7);
  assert.deepEqual(A.strikeNow(s, b), [foes[0].id]);
  put(foes[1], at[0] - 1, at[1] - 8);
  assert.deepEqual(A.strikeNow(s, b), [foes[1].id], 'the first stands stunned');
});

test('a lever holds it still: no strike and nothing spent, until the lever goes back', () => {
  const { s, at, b, acc } = arena('ARC1', ['reaver_club']), lv = build(s, 'lever', at[0], at[1] + 5), full = C.storedIn(s, acc).stored;
  assert.ok(applyCommand(s, { t: 'link', bId: b.id, to: lv.id }).ok);
  assert.ok(applyCommand(s, { t: 'lever', bId: lv.id, mode: 2 }).ok);
  assert.deepEqual(A.strikeNow(s, b), []); assert.equal(C.storedIn(s, acc).stored, full);
  assert.ok(applyCommand(s, { t: 'lever', bId: lv.id, mode: 0 }).ok);
  assert.equal(A.strikeNow(s, b).length, 1);
});

test('a save in the middle goes on the same way', () => {
  const { s, at, foes } = arena('ARC6', ['reaver_club', 'reaver_spear', 'reaver_bow'], { hp: 90 });
  foes.forEach((f, k) => put(f, at[0] + 5 + k, at[1] + k));
  step(s, 70);
  const q = loadBlobSync(saveBlobSync(s)), r = q.s || q;
  assert.equal(stateHash(r), stateHash(s));
  step(s, 400); step(r, 400);
  assert.equal(stateHash(r), stateHash(s));
});

test('cost: 12 arc towers with 60 foes about', () => {
  const { s, at, foes } = arena('ARC7', Array.from({ length: 60 }, () => 'reaver_club'), { hp: 100000 });
  for (let k = 0; k < 11; k++) build(s, 'arctower', at[0] - 6 + k, at[1] - 5);
  foes.forEach((f, k) => put(f, at[0] - 6 + (k % 12), at[1] + 2 + ((k / 12) | 0)));
  let ms = 0, top = 0;
  for (let k = 0; k < 300; k++) { const t0 = performance.now(); A.arcSystem(s); const d = performance.now() - t0; ms += d; top = Math.max(top, d); s.tick++; }
  assert.ok(ms / 300 < 0.2, `mean ${(ms / 300).toFixed(3)} ms`);
  // wall time: a busy machine may take the CPU away for some ms in a strike of 0.2-0.7 ms, hence 8 and not the 4 of the budget
  assert.ok(top < 8, `worst ${top.toFixed(2)} ms`);
});

test('with the flag off an arc tower does nothing', () => {
  const was = MODERN;
  const { s, at, b, foes } = arena('ARC8', ['reaver_club']);
  put(foes[0], at[0] + 4, at[1]);
  try { setModern(false); s.tick = Math.ceil(s.tick / 60) * 60 + (60 - (7 * b.id) % 60); A.arcSystem(s); assert.equal(hurt(foes[0]), 0); } finally { setModern(was); }
});

// ---- loose ends of the last releases ----------------------------------------------------------------------------------
const FLASK = (n = 3) => ({ k: 'flask', m: 'spirit+gem.emerald', q: 0, n, hp: 100, age: 0, name: null, maker: null });

test('nobody throws a flask in their sleep', () => {
  const s = hold('ARC20'), at = field(s), c = s.col[0], key = FLASK().m, spot = idx(at[0] + 3, at[1], 0);
  put(c, at[0], at[1]); c.gear.flask = FLASK(); endJob(s, c, END.CANCEL);
  assert.equal(X.canThrow(s, c, key, spot).ok, true, 'awake: yes');
  c.job = makeJob('sleep', 'n:' + c.id, [{ t: 'sleep' }]);
  assert.equal(asleep(c), true);
  const no = X.canThrow(s, c, key, spot);
  assert.equal(no.ok, false); assert.equal(no.why, 'Draft them first');
  assert.equal(applyCommand(s, { t: 'mixUse', how: 'throw', colId: c.id, key, at: { x: at[0] + 3, y: at[1], z: 0 } }).ok, false);
  assert.equal(c.gear.flask.n, 3, 'and keeps it');
});

test('a bill to keep 2 counts every piece at hand, with a stockpile for them or without', () => {
  for (const zone of [false, true]) {
    const s = hold('ARC21'), at = field(s);
    s.st.queue.length = 0;
    for (const z of s.zones) if (z.type === 'stockpile') applyCommand(s, { t: 'zoneFilter', id: z.id, allow: [] });
    const b = build(s, 'carpenter', at[0], at[1]); b.bills.length = 0;
    assert.equal(applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe: 'make_endtable', mode: 'until', n: 2 } }).ok, true);
    if (zone) { const zn = newZone(s.zones.reduce((n, q) => Math.max(n, q.id), 0) + 1, 'stockpile'); s.zones.push(zn); for (let i = 0; i < 4; i++) s.L.zone[idx(at[0] + i, at[1] - 2, 0)] = zn.id; }
    const made = () => s.items.reduce((n, i) => n + (i && i.k === 'endtable' ? i.n : 0), 0);
    const piece = (n) => { for (let k = 0; k < n; k++) spawn(s, 'endtable', 'oak', 2, 1, at[0] + 1 + k, at[1] + 4, { z: 0 }); };
    assert.equal(BL.untilStock(s, b.bills[0]), made()); assert.equal(BL.billWanted(s, b.bills[0]), true);
    piece(1); assert.equal(BL.untilStock(s, b.bills[0]), 1, 'one that lies on the floor counts');
    piece(1); assert.equal(BL.billWanted(s, b.bills[0]), false, 'two: enough');
    const it = s.items.find((i) => i && i.k === 'endtable'); it.f = 1;
    assert.equal(BL.untilStock(s, b.bills[0]), 1, 'a forbidden one is not at hand'); it.f = 0;
  }
});

test('and crafters with timber to spare stop at 2', () => {
  const s = hold('ARC24'), at = field(s);
  s.st.queue.length = 0; s.zones.length = 0; s.L.zone.fill(0);          // no room for a table in any stockpile: 21 in five days before
  const b = build(s, 'carpenter', at[0], at[1]); b.bills.length = 0;
  applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe: 'make_endtable', mode: 'until', n: 2 } });
  for (let k = 0; k < 6; k++) spawn(s, 'wood', 'oak', 0, 50, at[0] + k, at[1] + 4, { z: 0 });
  s.col.forEach((c, k) => { put(c, at[0] + k, at[1] + 2); c.custom = true; c.prio.fill(0); c.prio[WORK_IDS.indexOf('craft')] = 1; });
  const made = () => s.items.reduce((n, i) => n + (i && i.k === 'endtable' ? i.n : 0), 0);
  let first = 0;
  for (let k = 0; k < 288; k++) { step(s, 100); if (!first && made() === 2) first = k; }
  assert.ok(first > 0 && first < 200, `two stood ready after ${first * 100} ticks, well before the end`);
  assert.equal(made(), 2);
});

test('no idle alert on the first morning, and one later', () => {
  const s = hold('ARC22'), rule = ALERT_RULES.find((r) => r.id === 'idle');
  for (const c of s.col) endJob(s, c, END.CANCEL);
  const view = { idleSince: new Map(s.col.map((c) => [c.id, 0])) }, at = (t) => { s.tick = t; return rule.test(s, view); };
  assert.equal(at(START_TICK + H1 + 10), null, 'an hour in');
  assert.equal(at(START_TICK + 6 * H1 - 1), null);
  assert.ok(at(START_TICK + 6 * H1 + H1), 'by the afternoon it speaks');
});

test('the first tablet teaches Mechanisms, the second Siegecraft, as the Guide says', () => {
  assert.deepEqual([...TABLET_ORDER], ['mechanisms', 'siegecraft']);
  assert.match(JSON.stringify(GUIDE_TEXT), /first one teaches all of Mechanisms and the second all of Siegecraft/);
});

test('what somebody carries is one short line: a flask, coated arrows, a potion in the hand', () => {
  const s = hold('ARC23'), c = s.col[0];
  c.gear.flask = null; c.gear.coat = null; c.job = null;
  assert.equal(UI.carriesText(s, c), '');
  c.gear.flask = FLASK(3);
  assert.match(UI.carriesText(s, c), /^Carries flask of .+ \(3\)$/);
  c.job = makeJob('mixgive', 'c:1', [{ t: 'mixGive', k: 'c', id: 1 }]); c.job.carry = { ...FLASK(1), k: 'potion' };
  assert.equal(UI.inHand(c).k, 'potion');
  assert.match(UI.carriesText(s, c), /^Carries .+, flask of .+ \(3\)$/);
});

test('small words a player reads: the raid is over, a letter without a title', () => {
  const s = hold('ARC25'), v = { id: 1, inc: 'reaver_raid', name: 'Reaver raid' };
  for (const c of s.col) c.drafted = false;
  assert.equal(endText(v, s), 'The raid is over.', 'nobody is drafted: nothing to undo');
  s.col[0].drafted = true;
  assert.match(endText(v, s), /Undraft/);
  assert.equal(letterName({ title: 'Petition', text: 'x' }), 'Petition');
  assert.equal(letterName({ title: '', text: 'A group of 4 travellers ask for a place in the hold. Ysolt was a prospector.' }), 'A group of 4 travellers ask for a place in the hold');
});

test('a sleeper is drawn after their bed, on it: only in a bed, only asleep', () => {
  const s = hold('ARC26'), at = field(s), c = s.col[0], L = Object.create(EntityLayer.prototype);
  const b = build(s, 'bed', at[0], at[1]);
  put(c, at[0], at[1]); c.job = makeJob('sleep', 'n:' + c.id, [{ t: 'sleep' }]);
  assert.equal(L.bedUnder(s, c), b);
  c.job = makeJob('sleep', 'n:' + c.id, [{ t: 'goto', i: 5 }]); assert.equal(L.bedUnder(s, c), null, 'still on the way');
  c.job = makeJob('craft', 'n:' + c.id, [{ t: 'work' }]); assert.equal(L.bedUnder(s, c), null);
  c.job = makeJob('sleep', 'n:' + c.id, [{ t: 'sleep' }]); put(c, at[0] + 4, at[1]); assert.equal(L.bedUnder(s, c), null, 'on the ground');
});
