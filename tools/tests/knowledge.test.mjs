// The branching tree and learning by doing (v0.10.0; js/game/colony/knowledge.js, js/data/research.js TREE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { emit } from '../../js/game/core/events.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { all, def, registry } from '../../js/game/core/content.js';
import { CONTENT } from '../../js/data/index.js';
import { STONES, DEPOSITS } from '../../js/data/worldgen.js';
import { KNOW, TECH_BRANCHES } from '../../js/data/research.js';
import { loadBlob, saveBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { tapEvents } from '../../js/game/colony/ledger.js';
import * as RS from '../../js/game/colony/research.js';
import * as K from '../../js/game/colony/knowledge.js';
import { techReach, cycleIn } from '../lib/techreach.mjs';

installSim({ stage: '2' });
const RAW = { mats: new Set([...STONES, ...DEPOSITS].filter(Boolean)) };
/** The "discovered when" rows of before v0.10.0, in the order old saves counted them (s.colony.byDoing.n). */
const WHEN = [['glassblowing', 'mine', null, 'sand'], ['sculpture', 'mine', null, 'marble'], ['smithing', 'craft', 'ingot', 'iron'], ['steel', 'craft', null, 'iron'],
  ['masonry2', 'craft', 'block'], ['lanterns', 'craft', 'glass'], ['tailoring', 'craft', 'cloth'], ['mechanisms', 'tablet'], ['siegecraft', 'tablet'],
  ['medicine2', 'scholar'], ['waterworks', 'scholar']].map(([tech, by, k, mat]) => ({ tech, by, k: k || undefined, mat }));
const hold = (seed = 7) => foundColony({ seed });
/** One deed through the real events tap. */
const deed = (s, name, data, n = 1) => { for (let k = 0; k < n; k++) { s.rt.events.length = 0; emit(s, name, data); tapEvents(s); } s.rt.events.length = 0; };
const FULL = KNOW.full;

test('the tree: 58 technologies (59 with MECH2), a branch each, no circle, and doing alone learns every one', () => {
  assert.equal(all('tech').length, def('tech', 'simplemachines') && !registry().gated('tech', 'simplemachines') ? 59 : 58);
  for (const t of all('tech')) {
    assert.ok(TECH_BRANCHES.includes(t.branch), t.id);
    assert.ok(t.learn.some((w) => w.by === 'do' && w.give === undefined), t.id);
  }
  for (const b of TECH_BRANCHES) assert.ok(all('tech').some((t) => t.branch === b), b);
  assert.equal(cycleIn(CONTENT), null);
  const r = techReach(CONTENT, RAW);
  assert.deepEqual(r.stuck, []);
  assert.deepEqual(r.alone, []);
  assert.equal(r.order.length, all('tech').length - all('tech').filter((t) => t.cost === 0).length);
});

test('the reachability check sees a dead end and a circle', () => {
  const swap = (id, over) => ({ ...CONTENT, all: (k) => (k === 'tech' ? CONTENT.all('tech').map((t) => (t.id === id ? { ...t, ...over } : t)) : CONTENT.all(k)), get: (k, i) => (k === 'tech' && i === id ? { ...CONTENT.get(k, i), ...over } : CONTENT.get(k, i)) });
  // steel things need steel: the technology itself
  const r = techReach(swap('steel', { learn: [{ by: 'do', ev: 'crafted', mat: 'steel', n: 5, text: 'Make 5 steel things.' }] }), RAW);
  assert.ok(r.stuck.includes('steel') && r.stuck.includes('crucible'));
  assert.ok(cycleIn(swap('bloomery', { pre: ['steel'] })));
});

test('no old way is lost: each discovery and "discovered when" row is a learn row', () => {
  for (const t of all('tech')) if (t.discover && t.discover.event !== 'gemFound') assert.ok(t.learn.some((w) => w.ev === t.discover.event), t.id);
  for (const w of WHEN) {
    const L = def('tech', w.tech).learn;
    if (w.by === 'mine' || w.by === 'craft') assert.ok(L.some((x) => x.by === 'do' && x.k === w.k && x.mat === w.mat), w.tech);
    else assert.ok(L.some((x) => x.by === (w.by === 'tablet' ? 'document' : 'scholar')), w.tech);
  }
});

test('doing: deeds count from the first day, a full way learns, a missing prerequisite waits', () => {
  const s = hold();
  tick(s);
  assert.equal(RS.hasTech(s, 'masonry'), true);
  assert.equal(K.know(s, 'smithing').open, false);
  assert.deepEqual(K.know(s, 'smithing').missing, ['bloomery']);
  deed(s, 'crafted', { itemId: null, k: 'pick', q: 1, colId: null }, 5);
  const need = def('tech', 'smithing').learn[1].n;
  let v = K.know(s, 'smithing');
  assert.equal(v.u, Math.floor(5000 / need));
  assert.deepEqual([v.ways[1].done, v.ways[1].need], [5, need]);
  assert.equal(v.sources[0].from, 'do'); assert.equal(v.sources[0].amount, v.u);
  deed(s, 'crafted', { itemId: null, k: 'pick', q: 1, colId: null }, need);
  v = K.know(s, 'smithing');
  assert.equal(v.u, FULL); assert.equal(v.known, false);   // understood, waiting for Bloomery smelting
  deed(s, 'oreFound', { i: 0, ore: DEPOSITS.indexOf('coal') });
  assert.equal(RS.hasTech(s, 'bloomery'), true);
  assert.equal(RS.hasTech(s, 'smithing'), true);           // learned the moment its prerequisite was
  assert.equal(s.colony.tier, 0);                          // whatever the tier
  assert.equal(K.know(s, 'smithing').u, FULL);
  assert.ok(K.frontier(s).includes('masonry2') && !K.frontier(s).includes('steel') && !K.frontier(s).includes('smithing'));
});

test('a kind, a material and "any" narrow what counts', () => {
  const w = (id, k) => def('tech', id).learn[k];
  assert.equal(K.wayMatches(w('smithing', 0), ['ingot'], ['iron']), true);
  assert.equal(K.wayMatches(w('smithing', 0), ['ingot'], ['tin']), false);
  assert.equal(K.wayMatches(w('coinage', 0), ['ingot'], ['gold']), true);
  assert.equal(K.wayMatches(w('coinage', 0), ['ring'], ['gold']), false);
  assert.equal(K.wayMatches(w('prospecting', 0), [], ['granite', 'silver']), true);
  assert.equal(K.wayMatches(w('prospecting', 0), ['coal'], ['granite', 'coal']), false);
});

test('a Study desk and a scholar make practice count more; neither is needed', () => {
  const s = hold();
  tick(s);
  for (const c of s.col) c.role = (c.role || []).filter((r) => r !== 'scholar');
  s.tick++;
  assert.equal(K.practice(s).pct, 100);
  s.col[0].role = [...s.col[0].role, 'scholar']; s.tick++;
  assert.equal(K.practice(s).pct, 100 + KNOW.scholarPct);
  s.bld.push({ def: 'study', st: 'done' });
  assert.equal(K.practice(s).pct, 100 + KNOW.scholarPct + KNOW.deskPct);
  deed(s, 'crafted', { itemId: null, k: 'spear', q: 1, colId: null }, 2);
  assert.equal(K.know(s, 'smithing').u, Math.floor(3000 / def('tech', 'smithing').learn[1].n));   // 2 deeds at 150 %
  s.bld.pop();
});

test('addKnowledge: capped at 1000, remembered with its source, and nothing for a known technology', () => {
  const s = hold();
  tick(s);
  assert.equal(K.addKnowledge(s, 'steel', 300, { from: 'settler', label: 'Bekka' }), 300);
  assert.equal(K.addKnowledge(s, 'steel', 900, { from: 'foe', label: 'Beaten: the Ashfang' }), 700);
  assert.equal(K.addKnowledge(s, 'steel', 50, { from: 'document', label: 'x' }), 0);
  assert.equal(RS.hasTech(s, 'steel'), false);
  assert.deepEqual(K.know(s, 'steel').sources.map((x) => [x.from, x.label, x.amount]), [['settler', 'Bekka', 300], ['foe', 'Beaten: the Ashfang', 700]]);
  assert.equal(K.addKnowledge(s, 'masonry', 100, {}), 0);
  assert.equal(K.addKnowledge(s, 'nope', 100, {}), 0);
  for (const id of ['smelting', 'smithing', 'charcoal', 'pottery', 'bloomery']) K.addKnowledge(s, id, 1000, { from: 'document', label: id });
  assert.equal(RS.hasTech(s, 'steel'), true);
  for (let k = 0; k < 300; k++) K.addKnowledge(s, 'emberforge', 1, { from: 'foe', label: 'raid ' + k });
  assert.ok(s.colony.know2.src.length <= KNOW.srcCap);
});

test('tablets and visiting scholars keep their lessons; there is no lore to spend', () => {
  const s = hold();
  tick(s);
  assert.equal(K.lesson(s, 'document'), 'siegecraft');   // row order; the second tablet is Mechanisms
  assert.equal(K.lesson(s, 'document'), 'mechanisms');
  assert.equal(K.lesson(s, 'document'), null);
  assert.equal(K.lesson(s, 'scholar'), 'medicine2');
  assert.equal(K.know(s, 'medicine2').u, FULL);
  assert.equal(s.colony.lore, 0);
  assert.equal(applyCommand(s, { t: 'research', tech: 'pottery' }).ok, false);
});

/** An old hold as the owner's was: the first era known, later ones shut behind the tier, a great bank of lore. */
function oldHold(lore) {
  const s = hold(11);
  s.tick += 14400;
  for (const t of all('tech')) if (t.era === 'kindling') RS.grantTech(s, t.id);
  s.colony.lore = lore;
  s.colony.research.disc = ['smelting', 'supports', 'husbandry'];
  s.colony.byDoing = { v: 1, n: WHEN.map((w) => (w.tech === 'masonry2' ? 20 : 0)), found: ['sculpture'] };
  return s;
}
test('an old hold: known stays known, 19,105 lore is a head start and never the tree', () => {
  const s = oldHold(19105), before = all('tech').filter((t) => RS.legacyKnown(s, t)).map((t) => t.id);
  tick(s);
  const known = all('tech').filter((t) => RS.hasTech(s, t.id)).map((t) => t.id);
  for (const id of before) assert.ok(known.includes(id), id);
  assert.equal(known.length - before.length, 3);
  assert.equal(s.colony.lore, 0);
  assert.equal(s.colony.know2.bank.lore, 19105);
  assert.equal(s.colony.know2.bank.done.length, 3);
  assert.ok(s.colony.know2.bank.part.length >= 3);
  for (const id of s.colony.know2.bank.part) if (!RS.hasTech(s, id)) assert.equal(K.know(s, id).u, KNOW.bankPart);
  assert.ok(K.know(s, 'masonry2').known || K.know(s, 'masonry2').u >= Math.floor(20000 / def('tech', 'masonry2').learn[0].n));
  const again = JSON.stringify(s.colony.know2.bank);
  for (let k = 0; k < 700; k++) tick(s);
  assert.equal(JSON.stringify(s.colony.know2.bank), again);   // once
  // a small bank only starts a few
  const p = oldHold(50); p.colony.research.disc = []; p.colony.byDoing = null; tick(p);
  assert.ok(p.colony.know2.bank.done.length <= 1);
});

test('a real old save loads, converts and saves again', async () => {
  forgetPristine();
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v6-c2-pop150.ecsave', import.meta.url))));
  const before = all('tech').filter((t) => RS.legacyKnown(s, t)).map((t) => t.id);
  for (let k = 0; k < 3; k++) tick(s);
  for (const id of before) assert.ok(RS.hasTech(s, id), id);
  assert.equal(s.colony.lore, 0);
  const t = await loadBlob(await saveBlob(s));
  assert.deepEqual(t.colony.know2, s.colony.know2);
  assert.equal(stateHash(t), stateHash(s));
});

test('the same hold hashes the same twice', () => {
  const run = () => { const s = hold(5); for (let k = 0; k < 1500; k++) { s.rt.events.length = 0; tick(s); } return s; };
  const a = run(), b = run();
  assert.ok(a.colony.know2);
  assert.equal(stateHash(a), stateHash(b));
});
