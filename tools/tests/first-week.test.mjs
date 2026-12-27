// First week: what a newcomer is told, and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { saveBlob, loadBlob, savedBy } from '../../js/game/save/colonysave.js';
import { GAME_VERSION } from '../../js/engine/version.js';
import { newerThan, DECK } from '../../js/ui/intros.js';
import { W, PLANE } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { all } from '../../js/game/core/content.js';
import { foodDays } from '../../js/data/advice.js';
import { nextSteps } from '../../js/ui/ledger.js';
import { alertTracker } from '../../js/ui/alerts.js';
import { coachSteps, nearTrees } from '../../js/ui/guide.js';
import { sayKnow } from '../../js/ui/letters.js';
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

test('a newcomer\'s letter says its numbers are research; the saved words stay as they are', () => {
  start();
  assert.equal(sayKnow('They ask to stay. Ada was a smith in Coldfield: Smithing +170, Brewing +92. One more brings a trade of their own.'),
    'They ask to stay. Ada was a smith in Coldfield and brings research: Smithing 17%, Brewing 9%. One more brings a trade of their own.');
  assert.equal(sayKnow('From the arms of the Ashfang the hold learned: Steel +148'), 'From the arms of the Ashfang the hold learned: Steel 15%');
  assert.equal(sayKnow('Goodwill +5: a fair trade.'), 'Goodwill +5: a fair trade.');
  assert.equal(KSRC_WORDS.settler, '{who} was {job} {where}: {techs}.');
});
