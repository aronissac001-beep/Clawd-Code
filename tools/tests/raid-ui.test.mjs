// v0.11.3: what a first raid says (the battle report, the raid card, Draft all, All inside). Owner H + I.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TILE } from '../../js/game/core/grid.js';
import { newEntry } from '../../js/game/threat/incidents.js';
import { spawnRaid, damageFoe, raidsSystem, escapeFoe, liveRecord } from '../../js/game/threat/raiders.js';
import { battleReports, battleStep, noteBlow } from '../../js/game/threat/battlelog.js';
import { insideOn, areaCount, SAFE_ID } from '../../js/game/world/areas.js';
import { undraftAll, draftVeto } from '../../js/game/people/draft.js';
import { roomsPass } from '../../js/game/world/rooms.js';
import { threatZ, jumpToEdge, draftAll, chipView } from '../../js/ui/threatui.js';
import { threatViews } from '../../js/game/threat/warnings.js';
import { EntityLayer } from '../../js/engine/render/entities.js';
import { kill } from '../../js/game/people/health.js';
import { corpseOf, graveNames } from '../../js/game/people/death.js';
import { vaultSpot } from '../../js/game/colony/economy.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { step } from '../../js/game/core/sim.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { sendLetter } from '../../js/game/threat/letters.js';
import { surroundings } from '../../js/game/people/surround.js';
import { spawn, storeBldAt } from '../../js/game/work/items.js';
import { SIM_RULES } from '../../js/game/threat/events2.js';
import { ALERT_RULES } from '../../js/ui/alerts.js';
import { reportCrime } from '../../js/game/colony/justice.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { freeSquad } from '../../js/ui/military.js';
import { squadList, squadMembers } from '../../js/game/people/draft.js';

function hold() { installSim({ stage: '2', reset: true, checks: false }); return foundColony({ seed: 'RAID-UI', name: 'Gatehold', d: 20 }); }
function raid(s, members = ['reaver_captain']) {
  const z = s.colony.centre.z | 0, i = z * 16384 + (s.colony.centre.y + 12) * 128 + s.colony.centre.x;
  return spawnRaid(s, newEntry(901, 'reaver_raid', s.tick, s.tick, { stage: 'imminent', plan: { pts: 60, edge: { side: 'n', i }, goal: 'people', members } }));
}

test('a raid whose last member fell or was taken is won, though the captain\'s fall had broken it; one who got away makes it a flight', () => {
  for (const away of [false, true]) {
    const s = hold(), r = raid(s, ['reaver_captain', 'reaver']), c = s.col[0];
    const [a, b] = s.foes.slice();
    noteBlow(s, c, a, null, 5, 0);
    r.stage = 'retreat';
    damageFoe(s, a, 999, 'cut', c);
    if (away) escapeFoe(s, b); else damageFoe(s, b, 999, 'cut', c);
    battleStep(s);   // still on the books: the count of the taken is kept
    raidsSystem(s); battleStep(s);
    assert.equal(s.st.history[s.st.history.length - 1].result, away ? 'fled' : 'repelled');
    assert.equal(battleReports(s)[0].result, away ? 'fled' : 'repelled');
  }
});

test('two people of one first name are told apart in the report, and the fallen stand above the blows', () => {
  const s = hold(), r = raid(s), [a, b] = s.col, f = s.foes[0];
  a.name = 'Ninth Stillness'; b.name = 'Ninth Ashes';
  noteBlow(s, f, a, 1, 10, 1); noteBlow(s, b, f, null, 9, 0);
  liveRecord(s, r.id); r.stage = 'active';
  damageFoe(s, f, 999, 'cut', b); battleStep(s); raidsSystem(s); battleStep(s);
  const { lines } = battleReports(s)[0];
  assert.match(lines[0], /Ninth Stillness and Ninth Ashes fought/);
  assert.ok(lines.some((l) => /struck Ninth Stillness/.test(l)), lines.join(' / '));
  assert.ok(lines.findIndex((l) => /^(Kills|Taken alive)/.test(l)) < lines.findIndex((l) => /struck/.test(l)), lines.join(' / '));
});

test('the level a raid is on follows its people, not the edge they came over; "Show them" goes there', () => {
  const s = hold(); raid(s);
  const f = s.foes[0], went = [];
  f.z = (s.colony.centre.z | 0) + 2;
  const v = threatViews(s)[0];
  assert.equal(threatZ(v), f.z);
  assert.equal(chipView(s).text, 'here', 'no level behind the word on a hill');
  jumpToEdge({ s, setLevel: (z) => went.push(z), centerOn: (x, y) => went.push((x / TILE) | 0, (y / TILE) | 0) }, v);
  assert.deepEqual(went, [f.z, (f.x / TILE) | 0, (f.y / TILE) | 0]);
});

test('Draft all leaves out who cannot fight (a child refused the whole draft)', () => {
  const s = hold(), kid = s.col[0], sent = [];
  kid.stage = 'child'; kid.age = 6;
  assert.ok(draftVeto(s, kid), 'a child cannot be drafted');
  draftAll({ s, select() {}, toast() {}, send: (c) => { sent.push(c); return applyCommand(s, c); } });
  assert.ok(sent.length === 1 && !sent[0].colIds.includes(kid.id));
  assert.equal(s.col.filter((c) => c.drafted).length, s.col.length - 1);
});

test('All inside works before a Safe area is painted (the rooms with a door), and ends with the raid', () => {
  const s = hold();
  roomsPass(s);
  s.rt.rooms.push({ id: s.rt.rooms.length, z: s.colony.centre.z | 0, n: 4, roofed: true, doors: 1 });
  const id = s.rt.rooms.length - 1, i = (s.colony.centre.z | 0) * 16384 + 20 * 128 + 20;
  for (let k = 0; k < 4; k++) s.rt.room[i + k] = id;
  assert.equal(areaCount(s, SAFE_ID), 0);
  assert.equal(applyCommand(s, { t: 'area2', op: 'inside', on: true }).ok, true);
  assert.ok(insideOn(s) && areaCount(s, SAFE_ID) >= 4);
  undraftAll(s);
  assert.equal(insideOn(s), false);
  assert.ok(s.col.every((c) => !c.area));
});

test('a second squad can be made: the next free number, its members taken from the first and given soldier duty', () => {
  const s = hold(), [a, b] = s.col;
  assert.equal(freeSquad(s), 1);
  applyCommand(s, { t: 'squad', id: 1, add: [a.id, b.id] });
  assert.equal(freeSquad(s), 2);
  assert.equal(applyCommand(s, { t: 'squad', id: 2, add: [b.id] }).ok, true);
  assert.equal(applyCommand(s, { t: 'soldier', colId: b.id, on: true }).ok, true);
  assert.deepEqual(squadMembers(s, 1), [a.id]);
  assert.deepEqual(squadMembers(s, 2), [b.id], 'soldier duty does not put them back into the first');
  assert.deepEqual(squadList(s).map((q) => q.name), ['First Watch', 'Second Watch']);
});

test('crimes with nobody to hear them raise an alert that opens Justice; a Warden of Law ends it', () => {
  const s = hold(), row = ALERT_RULES.find((r) => r.id === 'warden');
  while (s.col.filter((c) => !c.hp.dead).length < 12) spawnColonist(s, generateColonist(s, {}), s.colony.centre.x, s.colony.centre.y);
  assert.equal(row.test(s), null, 'no crime, no alert');
  assert.ok(reportCrime(s, 'theft', s.col[1], { what: 'a loaf' }));
  const a = row.test(s);
  assert.ok(a && a.target.open === 'justice', JSON.stringify(a));
  assert.equal(applyCommand(s, { t: 'warden', colId: s.col[0].id }).ok, true);
  assert.equal(row.test(s), null);
});

test('someone who comes back into view is drawn where they stand, not gliding in from where they were last seen', () => {
  const mv = EntityLayer.prototype.moved, self = { motion: new Map() };
  mv.call(self, 'c1', 100, 100, 10);
  let m = mv.call(self, 'c1', 104, 100, 11);
  assert.deepEqual([m.px, m.x], [100, 104], 'a step is drawn as a step');
  m = mv.call(self, 'c1', 420, 300, 12);
  assert.deepEqual([m.px, m.py, m.x, m.y], [420, 300, 420, 300], 'far off');
  m = mv.call(self, 'c1', 440, 300, 200);
  assert.equal(m.px, 440, 'not drawn for a while');
});

test('in a deep hold the dead lie where they fell and are buried; ransom coins and a trader\'s goods land on the hold\'s level', () => {
  const s = hold(), c = s.col[2], cz = s.colony.centre.z | 0;
  assert.ok(cz > 0, 'the hold is not at the bottom');
  const [x, y, z] = [Math.floor(c.x / TILE), Math.floor(c.y / TILE), c.z | 0];
  kill(s, c, 'wounds');
  const body = corpseOf(s, c.id);
  assert.ok(body && body.z === z && Math.abs(body.x - x) <= 1 && Math.abs(body.y - y) <= 1, JSON.stringify(body));
  // a grave near the centre: someone carries them there
  const open = (gx, gy) => [gy, gy + 1, gy + 2].every((yy) => { const i = cz * 16384 + yy * 128 + gx; return s.rt.walkCost[i] > 0 && s.rt.occ[i] < 0 && s.rt.itemAt[i] < 0; });
  let at = null;
  for (let r = 3; r < 12 && !at; r++) for (let d = -r; d <= r && !at; d++) if (open(s.colony.centre.x + d, s.colony.centre.y + r)) at = [s.colony.centre.x + d, s.colony.centre.y + r];
  assert.ok(at, 'room for a grave');
  const g = addBuilding(s, 'grave', at[0], at[1], 0, null, { z: cz }); completeBuilding(s, g);
  for (const o of s.col) { o.custom = true; o.prio[WORK_IDS.indexOf('haul')] = 1; }
  for (let i = 0; i < 14400 && !graveNames(s, g.id).length; i++) { if (s.tick % 600 === 0) s.st.queue.length = 0; step(s); }
  assert.deepEqual(graveNames(s, g.id), [c.name]);
  const [, , vz] = vaultSpot(s);
  assert.equal(vz, cz, 'coins land on the hold\'s level');
  const coins = () => s.items.reduce((n, it) => n + (it && it.k === 'coins' && it.z === cz ? it.n : 0), 0), had = coins();
  const l = sendLetter(s, 'choice', { title: 'A captive', text: '', choices: ['Recruit', 'Ransom', 'Release'], deflt: 2, data: { k: 'captive', story: 'deserter', kind: 'reaver', seed: 1 } });
  assert.equal(applyCommand(s, { t: 'letter', id: l.id, choice: 1 }).ok, true);
  assert.ok(coins() - had >= 30, 'the ransom lies in the hold');
});

test('what is near a person is asked on their own level: a body upstairs grieves nobody below, vermin leave a granary alone', () => {
  const s = hold(), c = s.col[0], cz = s.colony.centre.z | 0;
  kill(s, s.col[2], 'wounds');
  const body = corpseOf(s, s.col[2].id);
  c.x = (body.x + 1.5) * TILE; c.y = (body.y + 0.5) * TILE; c.z = cz;
  const felt = () => { c.thoughts = c.thoughts.filter((t) => t[0] !== 'saw_corpse'); surroundings(s, c); return c.thoughts.some((t) => t[0] === 'saw_corpse'); };
  assert.equal(felt(), true);
  body.z = cz - 1;
  assert.equal(felt(), false, 'a floor below');
  // a granary on the hold's level
  const i0 = [...Array(16384).keys()].find((k) => { const x = k % 128, y = (k / 128) | 0; if (x < 60 || x > 100 || y < 40 || y > 90) return false; return [0, 1, 2].every((a) => [0, 1, 2].every((b) => { const i = cz * 16384 + (y + b) * 128 + x + a; return s.rt.walkCost[i] > 0 && s.rt.occ[i] < 0 && s.rt.itemAt[i] < 0; })); });
  const g = addBuilding(s, 'granary', i0 % 128, (i0 / 128) | 0, 0, null, { z: cz }); completeBuilding(s, g);
  const inside = s.items[spawn(s, 'berries', null, 0, 50, g.x, g.y, { z: cz })];
  assert.equal(storeBldAt(s, cz * 16384 + inside.y * 128 + inside.x), g);
  SIM_RULES.vermin.fire(s);
  assert.equal(inside.n, 50, 'the granary keeps it');
});
