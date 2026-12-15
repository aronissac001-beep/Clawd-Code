// v0.9.6 polish: why work waits (js/ui/why.js). Oracle: a stove frame that needs 10 iron ingots and has 8 waits for 2 more
// (got is kept by kind, so 'ingot:iron' must count the 8 delivered); with no ore it says to mine or buy; a bill whose ingredient
// is missing names it; the v096 What is new set has two cards with text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { setRecipeGate } from '../../js/game/work/bills.js';
import { frameWhy, billWhy, needName, holdWaits } from '../../js/ui/why.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';

installSim({ stage: '2' });
setRecipeGate(null);   // the stub has no techs: the research gate is not what these tests are about
const S = (items = [], bld = []) => ({ items, bld, zones: [], colony: { research: { cur: 'x' } }, col: [], rt: { stock: {} }, tick: 0 });

test('a frame short of iron ingots counts what came and says where ingots come from', () => {
  const b = { id: 1, def: 'stove', st: 'frame', need: { block: 30, 'ingot:iron': 10 }, got: { block: 30, ingot: 8 }, z: 0, x: 0, y: 0 };
  const s = S([], [b]);
  const w = frameWhy(s, b);
  assert.ok(w, 'waits');
  assert.equal(w.n, 2);
  assert.equal(needName(w.f), 'iron ingots');
  assert.match(w.text, /Needs 2 more iron ingots: 0 in the hold\./);
  assert.match(w.text, /bloomery|Bloomery/);
  assert.equal(frameWhy(S([{ id: 0, k: 'ingot', m: 'iron', n: 5, f: false }], [b]), b), null, 'enough ingots lying about: no wait');
});

test('a bill short of its ingredient names it; a paused one says nothing', () => {
  const b = { id: 2, def: 'bloomery', st: 'done', bills: [], z: 0, x: 0, y: 0 };
  const bl = { recipe: 'smelt_iron', mode: 'forever', n: 1, paused: false };
  const s = S([], [b]);
  const w = billWhy(s, b, bl);
  assert.ok(w);
  assert.equal(needName(w.f), 'iron ore');
  assert.match(w.text, /Mine for it/);
  assert.equal(billWhy(s, b, { ...bl, paused: true }), null);
  b.bills.push(bl);
  assert.ok(holdWaits(s).some((r) => r.kind === 'bill'));
});

test('the v096 What is new set', () => {
  const set = DECK.filter((c) => c.set === 'v096').map((c) => c.id);
  assert.deepEqual(set, ['why96', 'fixes96']);
  for (const id of set) assert.ok(WHATSNEW_TEXT.cards[id].title && WHATSNEW_TEXT.cards[id].how);
});
