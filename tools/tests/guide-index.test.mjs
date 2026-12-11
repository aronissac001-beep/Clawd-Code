// The Guide's index (v0.8 ENC; docs/FEATURES-v08.md F1): js/ui/guideindex.js over the live content registry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT } from '../../js/data/index.js';
import { buildGuide, search, fold, KINDS, SEARCH_MAX, panelArticle } from '../../js/ui/guideindex.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { LEVELS } from '../../js/data/levels.js';
import { OFFICES } from '../../js/data/offices.js';
import { PEOPLE } from '../../js/data/needs.js';

const IDX = buildGuide(CONTENT, null);

test('every registry row of the Guide kinds has an entry', () => {
  const want = [['ancestry', 'ancestry'], ['item', 'item'], ['structure', 'structure'], ['animal', 'animal'], ['beast', 'beast'], ['plant', 'plant'],
    ['room', 'room'], ['law', 'law'], ['tech', 'research']];
  for (const [kind, gk] of want) {
    const rows = CONTENT.all(kind);
    assert.ok(rows.length > 0, kind);
    for (const r of rows) assert.ok(IDX.byId.has(`${gk}.${r.id}`), `${gk}.${r.id}`);
  }
  for (const o of OFFICES) assert.ok(IDX.byId.has('office.' + o.id), o.id);
  for (const b of LEVELS) assert.ok(IDX.byId.has('level.' + b.id), b.id);
  for (const d of PEOPLE.illness) assert.ok(IDX.byId.has('illness.' + d.id), d.id);
  for (const a of GUIDE.articles) assert.ok(IDX.byId.has(a.id), a.id);
  for (const e of IDX.entries) { assert.ok(KINDS.includes(e.kind), e.id); assert.ok(e.title, e.id); }
  assert.ok(GUIDE.articles.length >= 40, `${GUIDE.articles.length} rule articles`);
});

test('rule articles: ids, original text, no stale lore', () => {
  const ids = new Set();
  for (const a of GUIDE.articles) {
    assert.match(a.id, /^rule\.[a-z][a-z0-9_]*$/);
    assert.ok(!ids.has(a.id), 'duplicate ' + a.id); ids.add(a.id);
    assert.equal(a.kind, 'rule');
    assert.ok(a.title && a.text.length > 40, a.id);
    const all = [a.title, a.text, ...(a.aliases || [])].join(' ');
    assert.doesNotMatch(all, /\bomens?\b|Hollow|Great fire|Taint|husk|horde/i, a.id);
    assert.doesNotMatch(all, /\p{Extended_Pictographic}/u, a.id);
  }
  for (const x of [...Object.values(GUIDE.levels), ...Object.values(GUIDE.illness)]) assert.doesNotMatch(x, /\bomens?\b|Taint|\p{Extended_Pictographic}/u);
});

test('every panel key, card and "see" link resolves', () => {
  for (const [k, id] of Object.entries(GUIDE.panels)) { assert.ok(IDX.byId.has(id), `${k} -> ${id}`); assert.equal(panelArticle(k), id); }
  assert.equal(panelArticle('No such panel'), null);
  assert.equal(GUIDE.cards.length, 19);
  for (const id of GUIDE.cards) assert.ok(IDX.byId.has(id), id);
  for (const a of GUIDE.articles) for (const s of a.see) assert.ok(IDX.byId.has(s), `${a.id} sees ${s}`);
  for (const e of IDX.entries) for (const l of e.links) for (const id of l.ids) assert.ok(IDX.byId.has(id) && id !== e.id, `${e.id} -> ${id}`);
  // the facts and links an item page promises: a bench that makes a sword
  const sword = IDX.byId.get('item.sword');
  assert.ok(sword && sword.links.some((l) => l.k === 'guide.l.madeAt' && l.ids.every((id) => id.startsWith('structure.'))));
});

test("search('iron') ranks the Iron items first; title > alias > text; at most 50, grouped by kind", () => {
  const r = search(IDX, 'iron');
  assert.ok(r.total > 3);
  assert.equal(r.groups[0].kind, 'item');
  const first = r.list.slice(0, 3);
  for (const e of first) { assert.equal(e.kind, 'item'); assert.match(e.title, /^Iron/); }
  const kinds = r.groups.map((g) => g.kind);
  assert.equal(new Set(kinds).size, kinds.length, 'one group per kind');
  assert.equal(search(IDX, 'FIRE').list[0].id, 'rule.fire');
  assert.equal(search(IDX, 'sword').list[0].title, 'Sword');
  assert.ok(search(IDX, 'a').list.length <= SEARCH_MAX);
  assert.equal(search(IDX, '   ').total, 0);
  // an alias finds its article ahead of a text match
  const w = search(IDX, 'cave-in');
  assert.equal(w.list[0].id, 'rule.digging');
  assert.equal(fold('  Ïron  Sword! '), 'iron sword');
});

test('spoiler rule: unseen beasts and cavern creatures stay blank, deep levels stay hidden', () => {
  const none = buildGuide(CONTENT, { disc: [], beasts: [], animals: [] });
  const wyrm = none.byId.get('beast.gloomwyrm');
  assert.ok(wyrm.unseen); assert.equal(wyrm.title, ''); assert.equal(wyrm.text, '');
  assert.equal(search(none, 'gloomwyrm').total, 0);
  assert.equal(search(none, 'winged hoarder').total, 0);
  assert.ok(none.byId.get('animal.great_spider').unseen);
  assert.ok(!none.byId.get('animal.hen').unseen);
  assert.deepEqual(none.byKind.get('level').map((e) => e.rid), ['heights', 'surface']);
  const seen = buildGuide(CONTENT, { disc: ['hollows', 'outer', 'soil'], beasts: ['gloomwyrm'], animals: [] });
  assert.ok(!seen.byId.get('beast.gloomwyrm').unseen);
  assert.ok(seen.byId.get('beast.colossus').unseen);
  assert.equal(search(seen, 'gloomwyrm').list[0].id, 'beast.gloomwyrm');
  assert.ok(!seen.byId.get('animal.great_spider').unseen, 'a cavern band met shows its creatures');
  assert.ok(seen.byId.has('level.hollows') && !seen.byId.has('level.deep') && !seen.byId.has('level.ember'));
  // no hold (the title screen): everything shows
  assert.ok(!IDX.byId.get('beast.colossus').unseen);
});

test('the index of the full registry builds in under 30 ms', () => {
  let best = Infinity;
  for (let i = 0; i < 3; i++) { const t0 = performance.now(); const g = buildGuide(CONTENT, { disc: ['outer'], beasts: [], animals: ['hen'] }); best = Math.min(best, performance.now() - t0); assert.ok(g.entries.length > 800); }
  assert.ok(best < 30, `built in ${best.toFixed(1)} ms`);
});
