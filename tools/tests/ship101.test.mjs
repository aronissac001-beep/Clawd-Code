// v0.10.1 ship test: mechanisms from the first days, end to end, in real holds, by the commands the screen sends.
//   node --test tools/tests/ship101.test.mjs
// Oracle: (a) a fresh hold learns Simple machines by building doors, sets up a timber gate and its lever from the Build menu's
// ready-made setup and works it, with no iron spent; (b) water let into a cellar shuts the floodgate it comes through and rings
// the bell; (c) a listening horn bars the gate while raiders are near and unbars it after; (d) a hauler walks a treadwheel that
// turns a pump through axles; each saved half way and loaded goes on to the same hash. Links in the old fixtures hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash, checkState, runSubMigrations } from '../../js/game/core/state.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { saveBlob, loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as FLAGS from '../../js/game/core/flags.js';
import { def, all } from '../../js/game/core/content.js';
import { idx, TER, W, PLANE } from '../../js/game/core/grid.js';
import { hasTech, grantTech } from '../../js/game/colony/research.js';
import { holdCentre } from '../../js/game/colony/centre.js';
import { ghost } from '../../js/game/tools/place.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { mineTile, passable } from '../../js/game/world/terrain.js';
import { revealAround } from '../../js/game/world/fog.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import * as M from '../../js/game/world/mechanisms.js';
import { activate } from '../../js/game/world/fluids.js';
import { powerShare, netOf } from '../../js/game/world/power.js';
import { pumpState } from '../../js/game/world/pumps.js';
import { storyteller, raidplan } from '../../js/game/threat/index.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { SENSOR, MECH2_BAL, POWER } from '../../js/data/structures/utility.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { DECK } from '../../js/ui/intros.js';
import { createTool } from '../../js/ui/toolbar.js';
import * as MU from '../../js/ui/mechui.js';

const hold = (seed) => { installSim({ stage: '2', reset: true, checks: true }); const s = foundColony({ seed, name: 'Ship Hold', d: 20 }); tick(s); return s; };
const clone = async (s) => { forgetPristine(); const b = await loadBlob(await saveBlob(s)); assert.equal(stateHash(b), stateHash(s), 'as saved'); return b; };
/** The same ticks (and the same commands) for both, checked as they go. */
const post = [];   // every letter of the first of the two
const both = (a, b, n, until = null) => { let k = 0; for (; k < n && !(until && until()); k++) { for (const x of [a, b]) x.rt.events.length = 0; tick(a); for (const e of a.rt.events) if (e.name === 'letter') post.push(e.data); tick(b); if (k % 100 === 0) assert.equal(stateHash(b), stateHash(a), `after ${k} ticks`); } assert.equal(stateHash(b), stateHash(a)); return k; };
const send = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.reason}`); return r; };
/** Plan a part by its command, and finish it as a builder does. */
const build = (s, d, x, y, z, rot = 0) => { const r = send(s, { t: 'place', def: d, x, y, z, rot }), b = s.bld[r.id]; completeBuilding(s, b); return b; };
/** The nearest w x h of open floor round the hold's centre, or of rock on level z. */
function site(s, w, h, z, ok) { const [cx, cy] = holdCentre(s); for (let r = 2; r < 40; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { if (x < 3 || y < 3 || x + w > W - 3 || y + h > W - 3) continue; let good = true; for (let v = 0; v < h && good; v++) for (let u = 0; u < w && good; u++) if (!ok(x + u, y + v, z)) good = false; if (good) return [x, y]; } return null; }
const openFloor = (s) => (x, y, z) => passable(s, idx(x, y, z)) && s.rt.occ[idx(x, y, z)] < 0 && s.rt.region[idx(x, y, z)] !== 0;
/** The shell's context, as far as a tool session needs it. */
function shell(s) {
  const c = { s, deep: true, ui: { tool: null, sel: null }, sent: [], z: () => holdCentre(s)[2], setLevel() {}, toast() {}, refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, endTool() { c.ui.tool = null; }, select() {}, closeSheet() {},
    startTool: (q) => (c.ui.tool = { ...q }), send: (cmd, ok, quiet, then) => { const r = applyCommand(s, cmd); c.sent.push(cmd); assert.ok(r.ok, `${JSON.stringify(cmd)}: ${r.reason}`); if (then) then(r); return r; } };
  return c;
}


test('(a) a fresh hold learns Simple machines by building doors, then a wooden lever works a timber gate, with no iron', async () => {
  const s = hold('SHIP101-a'), [cx, cy, z] = holdCentre(s), iron = () => s.items.reduce((n, it) => n + (it && it.k === 'ingot' ? it.n : 0), 0), iron0 = iron();
  assert.equal(hasTech(s, 'simplemachines'), false); assert.ok(MU.setupLocked(s, MU.SETUPS[0]), 'the setup says what it waits for');
  send(s, { t: 'designate', kind: 'chop', rect: { x0: cx - 20, y0: cy - 20, x1: cx + 20, y1: cy + 20, z }, add: true });
  let n = 0;
  for (let r = 3; r < 14 && n < 14; r += 2) for (let x = cx - r; x <= cx + r && n < 14; x += 3) if (ghost(s, 'door', x, cy - r, 0, z).ok) { send(s, { t: 'place', def: 'door', x, y: cy - r, z, rot: 0, mat: 'wood' }); n++; }
  assert.ok(n >= 10);
  for (let k = 0; k < 14400 && !hasTech(s, 'simplemachines'); k++) tick(s);
  assert.ok(hasTech(s, 'simplemachines'), 'learned on the first day');
  assert.deepEqual(s.colony.know2.src.filter((x) => x[0] === 'simplemachines').map((x) => x[1]), ['do'], 'by doing alone');
  const c = shell(s), t = MU.startSetup(c, 'gate'), at = site(s, 7, 6, z, openFloor(s));
  t.tap({ x: at[0] + 2, y: at[1] + 3, z }); t.chips().find((x) => x.id === 'auto').act();
  assert.deepEqual(c.sent.map((q) => q.t + ':' + (q.def || '')), ['place:woodgate', 'place:lever', 'link:']);
  const gt = s.bld.find((b) => b && b.def === 'woodgate'), lv = s.bld.find((b) => b && b.def === 'lever');
  for (let k = 0; k < 40; k++) tick(s);
  const b = await clone(s);
  both(s, b, 14400, () => gt.st === 'done' && lv.st === 'done');
  assert.equal(gt.st, 'done'); assert.equal(lv.st, 'done'); assert.equal(gt.link, lv.id);
  for (const m of [1, 2, 0]) { for (const x of [s, b]) send(x, { t: 'lever', bId: lv.id, mode: m }); both(s, b, 30); assert.equal(M.gateMode(s, gt), m); }
  assert.equal(iron(), iron0, 'not one ingot'); assert.equal(hasTech(s, 'smithing'), false); assert.deepEqual(checkState(s), []);
});

test('(b) a cellar floods: the water gauge shuts the floodgate and the bell rings', async () => {
  const s = hold('SHIP101-b'), z = holdCentre(s)[2] - 1;
  for (const id of ['mechanisms', 'watchtowers']) grantTech(s, id);
  const rock = (x, y) => s.L.terrain[idx(x, y, z)] === TER.ROCK && s.L.terrain[idx(x, y, z - 1)] === TER.ROCK, at = site(s, 12, 5, z, rock);
  assert.ok(at, 'rock for a cellar');
  const [x0, y0] = at, y = y0 + 2;
  for (let x = x0 + 1; x <= x0 + 4; x++) mineTile(s, idx(x, y, z));                              // the channel; the sluice stands at x0 + 4
  for (let v = -1; v <= 1; v++) for (let x = x0 + 5; x <= x0 + 10; x++) mineTile(s, idx(x, y + v, z));   // the cellar
  revealAround(s, idx(x0 + 7, y, z), 12); revealAround(s, idx(x0 + 2, y, z), 6);
  tick(s);
  const fl = build(s, 'floodgate', x0 + 4, y, z), g = build(s, 'watergauge', x0 + 9, y - 1, z), bell = build(s, 'alarmbell', x0 + 10, y + 1, z);
  send(s, { t: 'link', bId: fl.id, to: g.id }); if (bell.link !== g.id) send(s, { t: 'link', bId: bell.id, to: g.id });
  send(s, { t: 'setSensor', bId: g.id, at: 2, dir: 'above', act: 'close' });
  assert.equal(M.gateMode(s, fl), 1, 'open while the cellar is dry'); assert.equal(M.bellRinging(s, bell), false);
  assert.match(MU.sentence(s, g).text, /^When water is deeper than 2, close: /);
  setFluid(s, idx(x0 + 1, y, z), FL.SOURCE | 7); activate(s, idx(x0 + 1, y, z));                                              // the spring breaks in
  for (let k = 0; k < 60; k++) tick(s);
  const b = await clone(s);
  both(s, b, 6000, () => M.sensorState(s, g).on);
  assert.ok(M.sensorState(s, g).on, 'the gauge feels it'); assert.equal(M.gateMode(s, fl), 0, 'the sluice is shut'); assert.equal(M.bellRinging(s, bell), true);
  both(s, b, 20);
  const rang = post.filter((l) => l.inc === 'mechring'); assert.equal(rang.length, 1, 'one letter'); assert.equal(rang[0].title, 'Water is rising');
  const vol = () => { let n = 0; for (let v = -1; v <= 1; v++) for (let x = x0 + 5; x <= x0 + 10; x++) n += s.L.fluid[idx(x, y + v, z)] & 7; return n; };
  const v0 = vol(); assert.ok(v0 > 0 && v0 < 18 * 5, `the cellar is not full: ${v0}`);
  both(s, b, 1200); assert.ok(vol() <= v0 + 1, `no more comes in: ${v0} -> ${vol()}`);
  assert.deepEqual(checkState(s), []);
});

test('(c) the listening horn bars the gate while raiders are near and unbars it after', async () => {
  const s = hold('SHIP101-c'), z = holdCentre(s)[2], [x, y] = site(s, 8, 5, z, openFloor(s));
  for (const id of ['simplemachines', 'mechanisms']) grantTech(s, id);
  const g = build(s, 'woodgate', x + 2, y + 2, z), h = build(s, 'foehorn', x + 6, y + 2, z);
  send(s, { t: 'link', bId: g.id, to: h.id });
  assert.equal(M.sensorState(s, h).act, 'lock'); assert.equal(M.gateMode(s, g), 0);
  while (s.tick < 8 * TICKS_PER_HOUR) tick(s);
  s.st.queue.length = 0;
  const e = storyteller.scheduleIncident(s, 'reaver_raid', s.tick, s.tick + TICKS_PER_HOUR);
  let side = 'w', i = raidplan.edgeTile(s, side); for (const q of ['s', 'e', 'n']) if (i === null) { side = q; i = raidplan.edgeTile(s, q); }
  e.plan = { pts: 60, edge: { side, i }, goal: 'core', members: ['reaver_club', 'reaver_club'], nem: null };
  while (!s.foes.length && s.tick < e.arriveTick + 20) tick(s);
  assert.ok(s.foes.length, 'the raid is here'); assert.equal(M.gateMode(s, g), 0, 'far off: the gate stays free');
  const b = await clone(s);
  both(s, b, 9000, () => M.gateMode(s, g) === 2);
  assert.equal(M.gateMode(s, g), 2, 'barred'); assert.ok(M.sensorState(s, h).on); assert.ok(!passable(s, idx(g.x, g.y, z)), 'a wall to everyone');
  for (const q of [s, b]) for (const f of q.foes) if (f) f.hp.hp = 0;   // the hold's fighters win
  both(s, b, 1200, () => M.gateMode(s, g) === 0);
  assert.equal(M.gateMode(s, g), 0, 'free again'); assert.ok(passable(s, idx(g.x, g.y, z)));
  assert.deepEqual(checkState(s), []);
});

test('(d) a hauler walks the treadwheel and axles carry its turn to the pump', async () => {
  const s = hold('SHIP101-d'), z = holdCentre(s)[2], [x, y] = site(s, 10, 5, z, openFloor(s));
  for (const id of ['simplemachines', 'waterworks']) grantTech(s, id);
  const tw = build(s, 'treadwheel', x + 1, y + 1, z), ax = build(s, 'axle', x + 3, y + 1, z, 1), ax2 = build(s, 'axle', x + 4, y + 1, z, 1), p = build(s, 'pump', x + 5, y + 1, z, 1);
  mineTile(s, idx(x + 5, y + 1, z - 1)); setFluid(s, idx(x + 5, y + 1, z - 1), FL.SOURCE | 7);
  assert.ok(ax && ax2); assert.equal(pumpState(s, p), 'ok');
  const out = idx(x + 6, y + 1, z); let wet = false, walked = false;
  for (let k = 0; k < 9000 && !walked; k++) { tick(s); walked = M.mechState(s, tw.id) === 1; }
  assert.ok(walked, 'a hauler went to it unasked'); assert.equal(powerShare(s, p), 60, 'a first wheel gives 3 of the 5 it wants');
  const b = await clone(s);
  both(s, b, 3000, () => { wet = wet || (s.L.fluid[out] & 7) > 0; return wet; });
  assert.ok(wet, 'water comes up'); assert.deepEqual(checkState(s), []);
});

test('MECH2 ships on; the first machines cost no iron; the Guide\'s numbers are the data\'s', () => {
  assert.equal(FLAGS.MECH2, true); assert.equal(M.setMech2, undefined, 'its switch is gone');
  const at = (id) => GUIDE.articles.find((a) => a.id === id);
  for (const id of ['rule.machines', 'rule.sensors', 'rule.power']) { assert.ok(at(id), id); for (const k of at(id).see) assert.ok(k.startsWith('structure.') ? def('structure', k.slice(10)) : at(k), `${id} -> ${k}`); }
  assert.match(at('rule.machines').text, /two parts at first, four with Mechanisms and eight with Linkage/); assert.equal(MECH2_BAL.leverLinks, 2);
  assert.match(at('rule.power').text, /12 power/); assert.equal(MECH2_BAL.woodCap, 12);
  assert.match(at('rule.power').text, /Water wheel 10, windmill 6, treadwheel 3/); assert.equal(MECH2_BAL.treadEarly, 3);
  assert.deepEqual([POWER.waterwheel.make, POWER.windmill.make, POWER.treadwheel.make, POWER.pump.use, POWER.bellowsfan.use, POWER.millstonedrive.use], [10, 6, 4, 5, 3, 6]); assert.match(at('rule.power').text, /4 with Treadwheels.*pump wants 5, a bellows fan 3, a millstone drive 6/);
  for (const d of ['lever', 'woodgate', 'axle', 'gearbox', 'treadwheel']) { const x = def('structure', d); assert.equal(x.tech, 'simplemachines', d); assert.ok(!Object.keys(x.cost).some((k) => k.startsWith('ingot')), `${d} needs no iron`); }
  for (const r of Object.values(SENSOR)) assert.ok(at('rule.sensors').text.includes(def('structure', r.id).name.toLowerCase()) || at('rule.sensors').text.includes(def('structure', r.id).name), r.id);
});

test('What is new: four cards of v0.10.1', () => {
  const set = DECK.filter((c) => c.set === 'v0101').map((c) => c.id);
  assert.deepEqual(set, ['machines101', 'link101', 'sensors101', 'older101']);
  for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
});

test('old links: a v0.10.0 hold\'s levers, plate, repeater and rod line hold their 13 parts hour by hour as v0.10.0 did', async () => {
  const DIR = new URL('../fixtures/links/', import.meta.url), j = JSON.parse(readFileSync(new URL('v0100-links.json', DIR), 'utf8'));
  installSim({ stage: '2', reset: true }); forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('v0100-links.ecsave', DIR)))), levers = s.bld.filter((b) => b && b.def === 'lever').map((b) => b.id);
  assert.equal(hasTech(s, 'simplemachines'), false); assert.ok(runSubMigrations(s).includes('mech2'), 'as the game loads it: it knows Mechanisms, so it knows Simple machines');
  const now = () => s.bld.filter((b) => b && ((b.link !== null && b.link !== undefined) || M.isLever(b) || M.isTimer(b))).map((b) => [b.id, b.def, b.link, M.mechState(s, b.id)]);
  assert.deepEqual(now(), j.rows[0][1]);
  for (let h = 1; h < j.rows.length; h++) {
    if (h === 5) send(s, { t: 'lever', bId: levers[0] }); if (h === 9) send(s, { t: 'lever', bId: levers[0], mode: 0 }); if (h === 12) send(s, { t: 'lever', bId: levers[1] });
    for (let k = 0; k < TICKS_PER_HOUR; k++) tick(s);
    assert.deepEqual(now(), j.rows[h][1], `hour ${h}`);
  }
  assert.ok(hasTech(s, 'simplemachines')); assert.deepEqual(checkState(s), []);
});

const FX = new URL('../fixtures/v14-w12-mech.json', import.meta.url);
test('W12-SHIP fixture v14-w12-mech: a real v0.10.1 hold with machines at work loads and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const j = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2' }); forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v14-w12-mech.ecsave', import.meta.url))));
  assert.equal(stateHash(s), j.hashAtSave);
  assert.ok(M.mechGraph(s).wires.length >= 3, 'wires'); assert.ok(s.bld.some((b) => M.isSensor(b)));
  for (let k = 0; k < 600; k++) tick(s);
  assert.deepEqual(checkState(s), []);
  const b = await clone(s); assert.equal(stateHash(b), stateHash(s)); void PLANE; void all;
});

test('shafts and pumps can be turned: a shaft joins what stands beside it by itself, a drag lays a run along it, a pump shows where it pours', () => {
  const s = hold('SHIP101-turn'), z = holdCentre(s)[2], [x, y] = site(s, 12, 9, z, openFloor(s));
  for (const id of ['simplemachines', 'waterworks']) grantTech(s, id);
  const c = shell(s), tool = (d) => (c.ui.tool = createTool({ kind: 'place', def: d }, c));
  build(s, 'treadwheel', x + 1, y + 1, z);
  let t = tool('axle');
  t.tap({ x: x + 3, y: y + 1 }); const a1 = s.bld[s.rt.occ[idx(x + 3, y + 1, z)]]; assert.equal(a1.rot, 1, 'beside the wheel: it runs across');
  t.tap({ x: x + 4, y: y + 1 }); assert.equal(s.bld[s.rt.occ[idx(x + 4, y + 1, z)]].rot, 1, 'and so does the next');
  t = tool('axle'); t.strokeStart({ x: x + 8, y: y + 3 }); t.strokeMove({ x: x + 8, y: y + 7 }); t.strokeEnd(false);
  const run = [3, 4, 5, 6, 7].map((v) => s.bld[s.rt.occ[idx(x + 8, y + v, z)]]); assert.ok(run.every((b) => b && b.def === 'axle' && b.rot === 0), 'a drag down runs up and down');
  t = tool('axle'); t.strokeStart({ x: x + 1, y: y + 5 }); t.strokeMove({ x: x + 5, y: y + 5 }); t.strokeEnd(false);
  assert.ok([1, 2, 3, 4, 5].every((u) => s.bld[s.rt.occ[idx(x + u, y + 5, z)]].rot === 1), 'a drag across runs across');
  t.chips().find((q) => q.id === 'rotate').act(); assert.match(t.chips().find((q) => q.id === 'rotate').label, /Runs down/);
  t.tap({ x: x + 3, y: y + 7 }); assert.equal(s.bld[s.rt.occ[idx(x + 3, y + 7, z)]].rot, 0, 'the player\'s turn wins');
  t = tool('pump'); assert.match(t.chips()[0].label, /north/); t.chips()[0].act(); assert.match(t.chips()[0].label, /east/);
  t.tap({ x: x + 5, y: y + 1 }); const p = s.bld[s.rt.occ[idx(x + 5, y + 1, z)]]; assert.equal(p.def, 'pump'); assert.equal(p.rot, 1);
  for (const b of s.bld) if (b && b.st !== 'done') completeBuilding(s, b);
  const net = netOf(s, p); assert.ok(net && net.sources.length === 1 && net.consumers.includes(p.id), 'wheel, two shafts and the pump are one line');
});

test('a hold from before v0.10.0 that knows Mechanisms is given Simple machines before its old lore is spent, never sold it', async () => {
  installSim({ stage: '2', reset: true, checks: true });
  for (const f of ['v5-w7-day120', 'v5-w7-siege']) {
    forgetPristine();
    const s = await loadBlob(new Uint8Array(readFileSync(new URL(`../fixtures/${f}.ecsave`, import.meta.url))));
    assert.ok(hasTech(s, 'mechanisms') && s.colony.lore > 0 && !s.colony.know2, `${f}: an old hold with lore`);
    runSubMigrations(s);
    assert.ok(hasTech(s, 'simplemachines'), f);
    const bank = s.colony.know2.bank;
    assert.ok(bank && ![...bank.done, ...bank.part].includes('simplemachines'), `${f}: no lore spent on it ${JSON.stringify(bank)}`);
    assert.equal(s.colony.know2.u.simplemachines | 0, 0, `${f}: not "begun" either`);
  }
});
test('a room drawn where it cannot stand says why and stays drawn, so Build throws nothing away', () => {
  const s = hold('SHIP101-room'), z = holdCentre(s)[2], [x, y] = site(s, 9, 9, z, openFloor(s)), c = shell(s);
  const t = createTool({ kind: 'stamp', stamp: 'plain' }, c);
  assert.equal(t.refused(), null, 'nothing drawn');
  t.strokeStart({ x: x + 1, y: y + 1 }); t.strokeMove({ x: x + 2, y: y + 1 }); t.strokeEnd(false);
  assert.ok(t.refused(), 'too small'); assert.ok(t.pending);
  t.strokeStart({ x: x + 1, y: y + 1 }); t.strokeMove({ x: x + 6, y: y + 6 }); t.strokeEnd(false);
  assert.equal(t.refused(), null);
});
