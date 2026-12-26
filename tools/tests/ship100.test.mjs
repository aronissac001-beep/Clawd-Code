// v0.10.0 ship test: learning by doing, people, foes and books is the only way to know a technology.
//   node --test tools/tests/ship100.test.mjs
// Oracle: KNOW2 is on; nothing spends or earns lore; a breach from the deep never fields a husk, at the strength it was
// planned for, at every tier; the Guide has one article per source and its numbers are the data's; the What's new set v0100
// has four cards; no player text still speaks of buying research; the owner's save's case (every first-era technology known,
// a great bank of lore, no forge) has something to learn next, each with a way by doing; the wave fixture plays on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash, checkState } from '../../js/game/core/state.js';
import { loadBlob, saveBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import * as FLAGS from '../../js/game/core/flags.js';
import { all, def } from '../../js/game/core/content.js';
import { hasTech } from '../../js/game/colony/research.js';
import * as RS from '../../js/game/colony/research.js';
import * as K from '../../js/game/colony/knowledge.js';
import { planRaid, raiderPool } from '../../js/game/threat/raidplan.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import { KNOW } from '../../js/data/research.js';
import { KSRC } from '../../js/data/knowsources.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { DECK } from '../../js/ui/intros.js';
import { EN } from '../../js/ui/strings-en.js';

const hold = (seed) => { installSim({ stage: '2', reset: true, checks: true }); return foundColony({ seed, name: 'Ship Hold', d: 20 }); };

test('KNOW2 ships on and the lore shop is gone', () => {
  assert.equal(FLAGS.KNOW2, true);
  for (const k of ['addLore', 'startResearch', 'discover', 'costOf', 'scholarHalves', 'addManuscript']) assert.equal(RS[k], undefined, k);
});

test('a breach from the deep never brings husks, at the same strength', () => {
  const s = hold('SHIP100-breach'), inc = incidentDef('deep_breach'), seen = new Set();
  for (let tier = 0; tier <= 5; tier++) {
    s.colony.tier = tier;
    const pool = raiderPool(inc, s).map((r) => r.id);
    assert.ok(pool.length && !pool.some((id) => /husk/.test(id)), `tier ${tier}: ${pool.join()}`);
    for (let k = 0; k < 40; k++) {
      const want = 150 + k * 25, p = planRaid(s, { inc: 'deep_breach' }, want);
      p.members.forEach((id) => seen.add(id));
      assert.ok(p.members.length >= 1);
      assert.ok(p.pts <= want && want - p.pts < 30, `tier ${tier}, ${want} points: ${p.pts}`);   // what is left buys nothing
    }
  }
  assert.deepEqual([...seen].sort(), ['gloom_hound', 'hollow_knight', 'shade']);
  assert.ok(def('raider', 'husk') && def('raider', 'swift_husk'), 'the rows stay: old saves load');
});

test('the Guide: how research works and one article per source, with the numbers of the data', () => {
  const at = (id) => GUIDE.articles.find((a) => a.id === id);
  for (const id of ['rule.research', 'rule.learn_doing', 'rule.learn_settlers', 'rule.learn_foes', 'rule.learn_books']) { assert.ok(at(id), id); for (const x of at(id).see) assert.ok(/^(structure|item)\./.test(x) || at(x), `${id} -> ${x}`); }
  assert.match(at('rule.learn_doing').text, /a quarter more.*another quarter/); assert.deepEqual([KNOW.deskPct, KNOW.scholarPct], [25, 25]);
  const S = KSRC.settler; assert.match(at('rule.learn_settlers').text, /a tenth to a third/); assert.ok(S.base >= 100 && S.max <= 350);
  assert.match(at('rule.learn_foes').text, /At least a third/); assert.equal(KSRC.foe.minPct, 34);
  const D = KSRC.doc; assert.match(at('rule.learn_books').text, /for 3 hours.*a quarter to a third/); assert.equal(D.readMin, 180); assert.deepEqual([D.base + D.perQ, D.base + 3 * D.perQ], [250, 350]);
  assert.match(at('rule.learn_books').text, /first one teaches all of Mechanisms and the second all of Siegecraft; later ones teach half/); assert.equal(D.tablet, KNOW.full / 2);
  assert.deepEqual(all('tech').filter((t) => t.learn.some((w) => w.ev === 'tablet' && (w.give || KNOW.full) === KNOW.full)).length, 2);
});

test('What is new: four cards; no text still sells research', () => {
  const set = DECK.filter((c) => c.set === 'v0100').map((c) => c.id);
  assert.deepEqual(set, ['learn100', 'people100', 'books100', 'older100']);
  for (const id of set) { const x = WHATSNEW_TEXT.cards[id]; assert.ok(x && x.title && x.how.length > 60 && x.how.length <= 260, `${id}: ${x && x.how.length}`); }
  assert.match(WHATSNEW_TEXT.cards.older100.how, /up to three/); assert.equal(KNOW.bankDone, 3);
  for (const t of all('tech')) assert.doesNotMatch(t.text, /half cost|free (after|once|on)/i, t.id);
  for (const [k, v] of Object.entries(EN)) if (typeof v === 'string') assert.doesNotMatch(v, /lore bank|research era|earns? lore/i, k);
});

test('a hold stuck as the owner\'s was: something to learn next, each by doing, whatever its tier', () => {
  const s = hold('SHIP100-stuck');
  for (const t of all('tech')) if (t.era === 'kindling') RS.grantTech(s, t.id);
  s.colony.lore = 19105; s.colony.tier = 0;
  tick(s);
  assert.equal(s.colony.lore, 0);
  const next = K.frontier(s);
  assert.ok(next.length >= 5, next.join());
  for (const id of next) assert.ok(K.know(s, id).ways.some((w) => w.by === 'do' && w.give === KNOW.full), id);
  assert.ok(all('tech').filter((t) => hasTech(s, t.id)).length < 20, 'a head start, not the tree');
});

const FX = new URL('../fixtures/v13-w11-know.json', import.meta.url);
test('W11-SHIP fixture v13-w11-know: a real v0.10.0 hold loads, keeps what it understands and plays on', { skip: !existsSync(FX) && 'no fixture yet' }, async () => {
  const j = JSON.parse(readFileSync(FX, 'utf8'));
  installSim({ stage: '2' });
  forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v13-w11-know.ecsave', import.meta.url))));
  assert.equal(stateHash(s), j.hashAtSave);
  assert.ok(Object.keys(s.colony.know2.u).length > 0 && s.colony.know2.src.length > 0);
  for (let k = 0; k < 600; k++) tick(s);
  assert.deepEqual(checkState(s), []);
  const b = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(b), stateHash(s));
});
