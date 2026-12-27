// First week: what a newcomer is told, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { saveBlob, loadBlob, savedBy } from '../../js/game/save/colonysave.js';
import { GAME_VERSION } from '../../js/engine/version.js';
import { newerThan, DECK } from '../../js/ui/intros.js';
import { W, PLANE, DESIG } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { all, structDef } from '../../js/game/core/content.js';
import { lockedWhy } from '../../js/game/colony/research.js';
import { DEPOSITS } from '../../js/data/worldgen.js';
import { foodDays } from '../../js/data/advice.js';
import { nextSteps } from '../../js/ui/ledger.js';
import { alertTracker } from '../../js/ui/alerts.js';
import { coachSteps, nearTrees, nearRock } from '../../js/ui/guide.js';
import { sayKnow } from '../../js/ui/letters.js';
import { cutOff } from '../../js/ui/why.js';
import { ghost, BLOCKS_DOOR } from '../../js/game/tools/place.js';
import { addBuilding, checkPlace, atLevelOf } from '../../js/game/core/apply.js';
import { KSRC_WORDS } from '../../js/data/knowsources.js';

const advice = (id) => all('advice').find((r) => r.id === id);

test('a save says which version wrote it, so "The game has grown" shows only what came after', async () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'WEEK-1', name: 'First Week' });
  assert.equal(savedBy(s), null);
  assert.equal(savedBy(await loadBlob(await saveBlob(s))), GAME_VERSION);
  assert.equal(DECK.filter((c) => newerThan(c.set, GAME_VERSION)).length, 0);
  assert.ok(newerThan('v0110', '0.10.2') && !newerThan('v0110', '0.11.0') && !newerThan('v096', '0.11.2'));
  const old = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v2-s2-day60.ecsave', import.meta.url))));
  assert.equal(savedBy(old), '');
  assert.equal(DECK.filter((c) => newerThan(c.set, savedBy(old))).length, DECK.length);
});

const start = () => { installSim({ stage: '2', reset: true, checks: false }); const s = foundColony({ seed: 'WEEK-2', name: 'First Week', d: 20 }); tick(s); return s; };
const ids = (s) => nextSteps(s, {}, 99).map((x) => x.id);
const wood = (s, n) => { let first = true; for (const it of s.items) if (it && it.k === 'wood') { it.n = first ? n : 0; first = false; } };

test('the next steps say what is short: wood, a field, beds, stairs down', () => {
  const s = start();
  assert.ok(!ids(s).includes('wood_low'), 'the band brings wood');
  assert.ok(ids(s).includes('food_grow') === (foodDays(s) < 12) && ids(s).includes('beds') && !ids(s).includes('dig_down'));
  wood(s, 30);
  assert.ok(ids(s).includes('wood_low'));
  const at = nearTrees(s), x = at % W, y = ((at % PLANE) / W) | 0, z = (at / PLANE) | 0;
  assert.ok(at >= 0 && z === s.zS);
  const r = applyCommand(s, { t: 'designate', kind: 'chop', rect: { x0: Math.max(0, x - 5), y0: Math.max(0, y - 5), x1: x + 5, y1: y + 5, z }, add: true });
  assert.ok(r.ok && r.n >= 8, JSON.stringify(r));
  assert.ok(!ids(s).includes('wood_low'), 'marked trees are wood to come');
  s.tick = 4 * TICKS_PER_DAY;
  assert.ok(ids(s).includes('dig_down'));
});

test('no step asks for what a grown hold has: a campfire beside a kitchen, a stockpile for goods stored below', () => {
  const s = start();
  assert.ok(ids(s).includes('campfire'));
  s.bld.push({ id: s.bld.length, def: 'stove', x: 5, y: 5, z: s.zS, st: 'done', bills: [] });
  assert.ok(!ids(s).includes('campfire'));
  const it = s.items.find((q) => q && q.k !== 'stone'), i = (it.z | 0) * PLANE + it.y * W + it.x, outside = () => advice('stockpile_more').when(s);
  s.items = [it]; s.zones = [{ id: 1, type: 'stockpile' }];
  s.L.zone[i] = 1;
  const n = s.items.length; for (let k = 0; k < 40; k++) s.items.push({ ...it, id: n + k });
  assert.equal(outside(), false);
  s.L.zone[i] = 0;
  assert.equal(outside(), true);
});

test('the crown button shows the first of the same next steps, once the coach has ended', () => {
  const s = start();
  let over = false;
  const tr = alertTracker(s, { letters: null, nextStep: () => (over ? nextSteps(s, {}, 1)[0] : null) });
  for (let k = 0; k < 3; k++) tr.update();
  assert.ok(!tr.list().some((a) => a.id === 'next'));
  over = true;
  for (let k = 0; k < 3; k++) tr.update();
  const a = tr.list().find((q) => q.id === 'next');
  assert.equal(a.target.step.id, nextSteps(s, {}, 1)[0].id);
  assert.ok(a.text.includes(a.target.step.text));
});

test('the coach: enough trees for the first room, a bed for each person, a line for each part', () => {
  const s = start();
  for (const st of coachSteps(true)) assert.equal(st.how.length, st.parts.length, st.id);
  const bed = coachSteps(true).find((x) => x.id === 'bed');
  assert.equal(bed.partOf(s), 0);
  s.bld.push({ id: s.bld.length, def: 'carpenter', x: 5, y: 5, z: s.zS, st: 'bp', bills: [] });
  assert.equal(bed.partOf(s), 1);
  for (let k = 0; k < s.col.length; k++) { assert.equal(bed.done(s), false); s.bld.push({ id: s.bld.length, def: 'bed', x: 7 + k, y: 5, z: s.zS, st: 'bp', bills: [] }); }
  assert.equal(bed.done(s), true);
});

test('the coach: trees felled since count too, so the first step always ends', () => {
  const s = start(), chop = coachSteps(true).find((x) => x.id === 'chop'), b = s.zS * PLANE;
  const mark = (n, from) => { for (let k = 0; k < n; k++) s.L.desig[b + from + k] |= DESIG.CHOP; };
  assert.equal(chop.partOf(s), 0);
  mark(5, 900); assert.equal(chop.partOf(s), 1, 'some are marked: a few more');
  for (let k = 0; k < 5; k++) s.L.desig[b + 900 + k] &= ~DESIG.CHOP;   // felled
  assert.equal(chop.done(s), false);
  mark(3, 1200); assert.equal(chop.done(s), true, 'five felled and three marked');
});

test('a newcomer\'s letter says its numbers are research; the saved words stay as they are', () => {
  start();
  assert.equal(sayKnow('They ask to stay. Ada was a smith in Coldfield: Smithing +170, Brewing +92. One more brings a trade of their own.'),
    'They ask to stay. Ada was a smith in Coldfield and brings research: Smithing 17%, Brewing 9%. One more brings a trade of their own.');
  assert.equal(sayKnow('From the arms of the Ashfang the hold learned: Steel +148'), 'From the arms of the Ashfang the hold learned: Steel 15%');
  assert.equal(sayKnow('Goodwill +5: a fair trade.'), 'Goodwill +5: a fair trade.');
  assert.equal(KSRC_WORDS.settler, '{who} was {job} {where}: {techs}.');
});

test('a brazier may not shut the door of a bedroom, and a plan nobody can get to says so', () => {
  const s = start(), z = s.zS, c = s.colony.centre;
  let ox = -1, oy = -1;
  for (let y = 5; y < 90 && ox < 0; y++) for (let x = 5; x < 90 && ox < 0; x++) if (Math.abs(x - c.x) + Math.abs(y - c.y) < 40 && [...Array(25)].every((_, k) => !checkPlace(s, 'wall', x + (k % 5), y + ((k / 5) | 0), 0, z))) { ox = x; oy = y; }
  assert.ok(ox > 0);
  for (let k = 0; k < 25; k++) { const x = k % 5, y = (k / 5) | 0; if (x === 0 || y === 0 || x === 4 || y === 4) atLevelOf(z, () => addBuilding(s, x === 0 && y === 2 ? 'door' : 'wall', ox + x, oy + y, 0, 'wood', { st: 'done' })); }
  assert.equal(ghost(s, 'brazier', ox + 1, oy + 2, 0, z).why, BLOCKS_DOOR);
  assert.equal(ghost(s, 'brazier', ox - 1, oy + 2, 0, z).why, BLOCKS_DOOR, 'the outer side too');
  assert.ok(ghost(s, 'brazier', ox + 3, oy + 1, 0, z).ok && ghost(s, 'bed', ox + 1, oy + 2, 0, z).ok, 'a bed is stepped over');
  const bed = atLevelOf(z, () => addBuilding(s, 'bed', ox + 2, oy + 1, 0, null));
  tick(s);
  assert.equal(cutOff(s, bed), false);
  atLevelOf(z, () => addBuilding(s, 'brazier', ox + 1, oy + 2, 0, 'wood', { st: 'done' }));
  tick(s);
  assert.ok(cutOff(s, bed));
  assert.equal(cutOff(s, atLevelOf(z, () => addBuilding(s, 'wall_torch', ox + 4, oy + 2, 3, null))), false, 'a wall light takes no tile of its own');
  assert.match(nextSteps(s, {}, 99).find((x) => x.id === 'waits').text, /nobody can get to it/);
});

test('no step arms a tool for what is not learned yet: fuel for the bloomery comes from known coal', () => {
  const s = start(), z = s.zS, it = s.items.find((q) => q && q.k === 'wood'), fuel = () => nextSteps(s, {}, 99).find((x) => x.id === 'smelt_fuel');
  s.bld.push({ id: s.bld.length, def: 'bloomery', x: 5, y: 5, z, st: 'done', bills: [] });
  s.items.push({ ...it, id: s.items.length, k: 'ore', m: 'iron', n: 20 });
  assert.ok(advice('smelt_fuel').when(s) && lockedWhy(s, structDef('charkiln')), 'the rule holds and the kiln is not learned');
  assert.equal(fuel(), undefined);
  const k = nearRock(s);
  assert.ok(k >= 0);
  s.L.ore[k] = DEPOSITS.indexOf('coal'); s.L.known[k >> 3] |= 1 << (k & 7); s.tick += 10;
  assert.deepEqual(fuel().go.tool, { kind: 'rect', id: 'mine' });
  assert.equal(fuel().go.at(s), k);
});
