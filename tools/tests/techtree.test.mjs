// Gate test `techtree` (v0.10 TREE, owner TUI): the research tree screen's model (js/ui/techtree.js) and its pictures
// (js/engine/art/techicons.js). Pure: no page. A blank hold with KNOW2 forced on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony } from '../../js/game/core/state.js';
import { all, def } from '../../js/game/core/content.js';
import { grantTech, hasTech } from '../../js/game/colony/research.js';
import * as K from '../../js/game/colony/knowledge.js';
import * as T from '../../js/ui/techtree.js';
import { ALERT_RULES } from '../../js/ui/alerts.js';
import { holdWaits } from '../../js/ui/why.js';
import { TECH_ICONS, BRANCH_ICONS } from '../../js/engine/art/techicons.js';
import { missingKeys } from '../../js/ui/strings.js';

let s;
before(() => { installSim({ stage: '2' }); K.setKnow2(true); });
after(() => K.setKnow2(null));
const fresh = () => { s = createColony(7); s.bld = []; K.ensureKnow2(s); return s; };
const bld = (id, st = 'done') => { const b = { id: s.bld.length, def: id, x: 60, y: 60, z: 0, st, bills: [] }; s.bld.push(b); return b; };

test('every technology is drawn once, in its branch, under a technology it builds on', () => {
  const seen = [];
  for (const br of T.BRANCHES) {
    const rows = T.branchTree(br), at = new Map(rows.map((r, i) => [r.id, i])), cells = new Set();
    for (const r of rows) {
      seen.push(r.id);
      assert.equal(def('tech', r.id).branch, br);
      if (r.parent) { assert.ok(def('tech', r.id).pre.includes(r.parent), `${r.id} under ${r.parent}`); assert.ok(at.get(r.parent) < at.get(r.id)); assert.ok(rows[at.get(r.parent)].depth < r.depth); }
      const cell = r.depth + ',' + r.row;
      assert.ok(!cells.has(cell), `two technologies at ${br} ${cell}`);
      cells.add(cell);
    }
  }
  assert.deepEqual(seen.slice().sort(), all('tech').map((x) => x.id).sort());
});
test('pictures: 9 x 9 for every technology and branch', () => {
  for (const x of all('tech')) assert.ok(TECH_ICONS[x.id], x.id);
  for (const br of T.BRANCHES) assert.ok(BRANCH_ICONS[br], br);
  for (const [k, g] of [...Object.entries(TECH_ICONS), ...Object.entries(BRANCH_ICONS)]) { assert.equal(g.length, 9, k); for (const r of g) assert.equal(r.length, 9, k); }
});
test('the four states', () => {
  fresh();
  assert.equal(T.techState(s, 'steel').st, 'needs');
  grantTech(s, 'masonry');
  assert.equal(T.techState(s, 'masonry').st, 'known');
  assert.equal(T.techState(s, 'supports').st, 'open');
  K.addKnowledge(s, 'supports', 340, { from: 'foe', label: 'Merwick raiders' });
  const v = T.techState(s, 'supports');
  assert.equal(v.st, 'learning'); assert.equal(v.pct, 34);
  assert.equal(v.k.sources[0].label, 'Merwick raiders');
  assert.equal(T.nextUp(s, 3)[0], 'supports', 'the closest first');
  assert.equal(T.nextUp(s, 3).length, 3);
});
test('what to do now: one sentence with what is left', () => {
  const w = { by: 'do', text: 'Smelt 20 loads of iron.', need: 20, done: 12 };
  assert.equal(T.moreText(w), 'Smelt 8 more loads of iron.');
  assert.equal(T.moreText({ ...w, done: 0 }), 'Smelt 20 loads of iron.');
  assert.equal(T.moreText({ ...w, done: 19 }), 'Smelt 20 loads of iron: 1 to go');
  assert.equal(T.leftOf({ ...w, done: 0 }, 600), 8, 'what came another way counts');
  assert.equal(T.leftOf({ ...w, done: 12 }, 0), 8);
});
test('every open technology has a sentence; a missing bench is named and built', () => {
  fresh();
  for (const x of all('tech')) { const n = T.nextStep(s, x.id); assert.ok(n.text && !/undefined|NaN|\{/.test(n.text), x.id + ': ' + n.text); if (n.go) assert.ok(n.go.label && !/undefined/.test(n.go.label), x.id); }
  grantTech(s, 'bloomery');
  let n = T.nextStep(s, 'smithing');
  assert.match(n.text, /^First build a bloomery\. Then smelt/);
  assert.deepEqual(n.go.tool, { kind: 'place', def: 'bloomery' });
  const b = bld('bloomery', 'bp');
  n = T.nextStep(s, 'smithing');
  assert.match(n.text, /^First finish the bloomery/); assert.equal(n.go.building, b.id);
  b.st = 'done';
  n = T.nextStep(s, 'smithing');
  assert.match(n.text, /^Smelt .*no order for it yet/); assert.equal(n.go.building, b.id);
  b.bills = [{ id: 1, recipe: all('recipe').find((r) => r.bench.includes('bloomery') && (r.out[0].m === 'iron' || r.in.some((i) => i.mat === 'iron'))).id, mode: 'forever' }];
  n = T.nextStep(s, 'smithing');
  assert.match(n.text, /The bloomery waits for iron ore/, 'the missing step is said'); assert.equal(n.go.ore, 'iron');
  assert.deepEqual(missingKeys(), []);
});
test('what a technology opens; no old cost rules in its words', () => {
  const un = T.unlocksOf('bloomery');
  assert.ok(un.builds.some((d) => d.id === 'bloomery') && un.leads.includes('smithing'));
  for (const x of all('tech')) assert.doesNotMatch(T.plainText(x), /half cost|\blore\b.*cost/i, x.id);
});
test('the tier alert names the one thing missing, and only then', () => {
  fresh();
  const alert = () => ALERT_RULES.find((r) => r.id === 'tier').test(s, {}, null);
  assert.equal(alert(), null, 'a poor camp: no alert');
  s.col = Array.from({ length: 6 }, (_, i) => ({ id: i, name: 'C' + i, hp: { dead: false }, role: ['miner', null], sk: [], need: [], x: 0, y: 0 }));
  s.items = [{ id: 0, k: 'coins', n: 90000, x: 0, y: 0, z: 0 }, { id: 1, k: 'ingot', m: 'gold', n: 9000, x: 0, y: 0, z: 0 }];
  grantTech(s, 'bloomery');
  const v = T.tierHold(s); 
  assert.ok(v && v.id === 'forge', JSON.stringify(v));
  assert.match(alert().text, /needs only a forge/i);
  assert.deepEqual(alert().target, { tool: { kind: 'place', def: 'forge' } });
  const b = bld('forge', 'bp');
  assert.deepEqual(alert().target, { building: b.id });
  b.st = 'done';
  assert.equal(alert(), null);
  K.setKnow2(false); b.st = 'bp';
  assert.equal(alert(), null, 'silent while KNOW2 is off');
  K.setKnow2(true);
});
test('scholars with nothing to read are named, with how to get documents; nothing asks to choose research', () => {
  fresh();
  s.col = [{ id: 0, name: 'Osric Vane', hp: { dead: false }, role: ['scholar', null], need: [9000], x: 0, y: 0 }];
  bld('study');
  const l = T.scholarLine(s);
  assert.match(l.title, /Osric has nothing to read/); assert.match(l.text, /caravans.*ruins.*enemies/i);
  const w = holdWaits(s).filter((r) => r.kind === 'research');
  assert.equal(w.length, 1); assert.match(w[0].title, /Osric/);
  assert.ok(hasTech(s, 'masonry') !== undefined);
});
