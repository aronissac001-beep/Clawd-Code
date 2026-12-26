// v0.10.1 BAL. Why holds did worse in v0.10.0: Tailoring (bandages, warm clothes, leather and quilted armour) asked for 20 batches
// of cloth (160 bolts) that nothing uses before a tailor's bench stands, so a hold with an ordinary "until 60" bill stopped at 7 and
// learned it 20 to 70 days late, or never. Oracles: the ordinary bill is enough; the count is what the row says; and a coal
// eater who starves beside a full larder is told apart in the alert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony } from '../../js/game/core/state.js';
import { def } from '../../js/game/colony/defs.js';
import { hasTech, learn } from '../../js/game/colony/research.js';
import { practise, knowSystem, ensureKnow2 } from '../../js/game/colony/knowledge.js';
import { ALERT_RULES } from '../../js/ui/alerts.js';

installSim({ stage: '2' });
const BILL = 60;   // an ordinary "until" bill for cloth or leather (tools/lib/bot2.mjs asks for 60 linen)
const hold = () => createColony({ seed: 1, size: 'standard', name: 'Balance' });

test('Tailoring is learned from the cloth an ordinary bill makes, before anything uses it up', () => {
  const s = hold(), out = def('recipe', 'weave_linen').out[0].n, batches = Math.floor(BILL / out);
  for (const id of ['carpentry', 'weaving']) learn(s, id);
  assert.ok(hasTech(s, 'weaving') && !hasTech(s, 'tailoring'));
  const way = def('tech', 'tailoring').learn.find((w) => w.k === 'cloth');
  assert.ok(way.n <= batches, `${way.n} batches wanted, an "until ${BILL}" bill makes ${batches}`);
  for (let k = 0; k < way.n - 1; k++) practise(s, 'crafted', ['cloth'], ['linen']);
  assert.ok(!hasTech(s, 'tailoring'), 'not before the last batch');
  practise(s, 'crafted', ['cloth'], ['linen']);
  assert.ok(hasTech(s, 'tailoring'), 'known at the last batch');
});

test('a v0.10.0 hold that had woven 7 of the old 20 batches knows Tailoring within the hour; one with 3 goes on counting', () => {
  for (const [n, u, known] of [[700, 350, true], [300, 150, false]]) {
    const s = hold();
    for (const id of ['carpentry', 'weaving']) learn(s, id);
    const r = ensureKnow2(s);
    r.n.tailoring = [n, 0]; r.u.tailoring = u;
    knowSystem(s, true);
    assert.equal(hasTech(s, 'tailoring'), known);
    if (!known) assert.equal(r.u.tailoring, u);
  }
});

test('the rows say batches, with the number they count', () => {
  for (const w of def('tech', 'tailoring').learn) assert.match(w.text, new RegExp(`\\b${w.n} batches\\b`));
});

test('a starving coal eater: the alert says coal, not meals', () => {
  const s = hold(), rule = ALERT_RULES.find((r) => r.id === 'starving');
  s.col.push({ id: 1, name: 'Flint In-Basalt', anc: 'human', need: [8000, 8000, 8000, 8000, 8000], hp: { dead: false, wounds: [], parts: [] }, x: 0, y: 0, z: 0 });
  assert.equal(rule.test(s), null);
  s.col[0].need[0] = 0;
  assert.match(rule.test(s).why, /Cook meals/);
  s.col[0].anc = 'kilnfolk';
  const a = rule.test(s);
  assert.match(a.why, /coal or charcoal/);
  assert.ok(a.why.startsWith(s.col[0].name.split(' ')[0]));
});
