// v0.9.9: polish.
//   node --test tools/tests/ship099.test.mjs
// Oracle: waiting lines count countable goods in the plural ("4 unfired mugs") and leave bulk goods and plural names as
// they are; hungry people with no food in reach while the hold has food (here: their food under deep water) get the
// Idle sheet's first row and the starving alert's reason, naming the level and Drain; the flood alert speaks only of
// deep water in or by the hold (not of a river settling far from it); a new hold has SIM.quietDays with no sim
// disaster; an incident's letter is titled by the incident; the Orders list keeps Chop and Harvest in the first four on a
// map with levels; the v099 What is new set has two cards with text; the Halls line routes through strings-en.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { PLANE, W, zS } from '../../js/game/core/grid.js';
import { setFluid } from '../../js/game/world/pass.js';
import { NEED } from '../../js/game/people/needs.js';
import { needName, plural, foodCutOff, holdWaits } from '../../js/ui/why.js';
import { holdFloodVoxel } from '../../js/ui/fluids2text.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { SIM, simDay } from '../../js/game/threat/events2.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import { ordersFor } from '../../js/ui/architect.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { EN } from '../../js/ui/strings-en.js';

function colony(seed) {
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Polish Hold', d: 20 });
}

test('waiting lines: countable goods in the plural, bulk goods and plural names unchanged', () => {
  installSim({ stage: '2', reset: true });
  assert.equal(needName({ k: 'mugblank' }, 4), 'unfired mugs');
  assert.equal(needName({ k: 'mugblank' }, 1), 'unfired mug');
  assert.equal(needName({ k: 'ore', m: 'iron' }, 10), 'iron ore');
  assert.equal(needName({ k: 'ingot', m: 'iron' }, 2), 'iron ingots');
  assert.equal(needName({ k: 'wood' }, 30), 'wood');
  assert.equal(needName({ k: 'stone' }, 5), 'rough stone');
  assert.equal(plural('meal', 'simple meal'), 'simple meals');
  assert.equal(plural('berries', 'berries'), 'berries');
});

test('food out of reach: the Idle sheet and the starving alert say where it lies and to Drain', () => {
  const s = colony('POL99-food');
  assert.equal(foodCutOff(s), null, 'nobody hungry: nothing to say');
  for (const c of s.col) c.need[NEED.food] = 500;
  assert.equal(foodCutOff(s), null, 'hungry with food in reach: nothing to say');
  // every stack under deep water (7 of 7: nobody wades it)
  for (const it of s.items) if (it) setFluid(s, (it.z | 0) * PLANE + it.y * W + it.x, 7);
  step(s, 1);   // the regions follow at the end of a tick
  for (const c of s.col) c.need[NEED.food] = 500;
  const fc = foodCutOff(s);
  assert.ok(fc, 'cut off');
  assert.equal(fc.cols.length, s.col.filter((c) => !c.hp.dead).length);
  assert.ok(fc.wet > 0 && fc.wet === fc.n, `${fc.wet} of ${fc.n} under water`);
  assert.match(fc.text, /cannot reach any food: \d+ lie under deep water on (the surface|[+-]\d+)\. Mark the water to Drain/);
  const lead = s.col[s.col.length - 1];
  assert.ok(foodCutOff(s, lead).text.startsWith(lead.name.split(' ')[0]), 'the alert names its starving one first');
  const rows = holdWaits(s);
  assert.equal(rows[0].kind, 'food');
  assert.equal(rows[0].wet, true);
  assert.deepEqual(rows[0].tile.length, 3);
});

test('flood alert: deep water far from the hold is not a flood; in a room or by a building it is', () => {
  const s = colony('POL99-flood');
  const w = ensureWorld(s);
  const far = zS * PLANE + 2 * W + 2;
  setFluid(s, far, 6);
  w.fluid = { act: [far], idle: [0], q: [], cur: 0 };
  assert.equal(holdFloodVoxel(s), -1, 'a river corner at the edge of the map');
  const b = s.bld.find((x) => x && (x.z | 0) === zS);
  const near = zS * PLANE + (b.y + 1) * W + (b.x + 1);
  setFluid(s, near, 6);
  w.fluid = { act: [far, near].sort((p, q) => p - q), idle: [0, 0], q: [], cur: 0 };
  assert.equal(holdFloodVoxel(s), near);
});

test('a quiet start: no sim disaster on the first SIM.quietDays days', () => {
  const s = colony('POL99-quiet');
  s.st.v = 2;
  // plenty of food lying open (the vermin condition) on day 0
  for (const it of s.items) if (it) it.n = Math.max(it.n | 0, 1);
  const rows = (day) => { s.tick = day * 14400 + SIM.hour * 600; s.st.cooldowns = {}; return simDay(s); };
  for (let d = 0; d < SIM.quietDays; d++) for (const id of rows(d)) assert.notEqual(incidentDef(id).cat, 'disaster', `day ${d}: ${id}`);
  assert.equal(SIM.quietDays, 2);
});

test('letters, orders, What is new, Halls', () => {
  for (const id of ['vermin', 'locust_year', 'mere_surge', 'flood', 'fire']) assert.ok(EN['letters.inc.' + id], id);
  const deep = ordersFor(true).map((o) => o.id);
  assert.ok(deep.indexOf('chop') < 4 && deep.indexOf('harvest') < 4, deep.join(','));
  assert.deepEqual(deep.slice(0, 2), ['mine', 'stairs']);
  const icon = (id) => ordersFor(true, true).find((o) => o.id === id).icon;
  assert.notEqual(icon('channel'), icon('mine'), 'Channel has its own icon');
  assert.notEqual(icon('blast'), icon('removestairs'), 'Blast has its own icon');
  const set = DECK.filter((c) => c.set === 'v099').map((c) => c.id);
  assert.deepEqual(set, ['food99', 'fixes99']);
  for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
  const halls = readFileSync(new URL('../../js/ui/holdui.js', import.meta.url), 'utf8');
  assert.ok(!/Not yet known for anything; closest/.test(halls), 'the Halls line is in strings-en');
  assert.ok(EN['holdui.notYetKnownClosest']);
});
