// UIART (the v0.7.x UI and art pass; owner I for js/ui, D for the art): headless checks of what the pass added.
//   1. icons: a crest for every people (ancestry id), each on the shared shield frame and unlike every other crest;
//      the Reach overlay has its own icon; the retired 'threatui.omen' string is gone;
//   2. the band sheet: the new founders are exactly the PEOPLES3 rows a band can start with (Quillet, Ostrel, Rillkin);
//   3. the Peoples tab order (peoplesui.js civOrder): grouped by people, each people once, in the order its first civ
//      comes (the liege's people first), every living civ once.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { ICON_NAMES, iconBits } = await import('../../js/ui/icons.js');
const { CONTENT } = await import('../../js/data/index.js');
const { installSim } = await import('../../js/game/core/setup.js');
const ANC = CONTENT.every('ancestry').map((r) => r.id);

test('every people has its own crest on the shield frame; Reach has its own icon', () => {
  assert.ok(ANC.length >= 15, `${ANC.length} peoples`);
  const frame = iconBits('crest.human'), seen = new Map();
  for (const id of ANC) {
    assert.ok(ICON_NAMES.includes('crest.' + id), `crest.${id}`);
    const b = iconBits('crest.' + id);
    for (const y of [0, 1, 11, 12, 13, 14, 15]) assert.equal(b[y], frame[y], `crest.${id} row ${y} is the shield's`);
    assert.equal(b[2] & 0x8001, 0x8001, `crest.${id} has the shield sides`);
    const key = b.join(',');
    assert.ok(!seen.has(key), `crest.${id} differs from crest.${seen.get(key)}`);
    seen.set(key, id);
  }
  assert.ok(ICON_NAMES.includes('ov.reach'));
  assert.notDeepEqual(iconBits('ov.reach'), iconBits('ov.rooms'));
});

test("the retired 'threatui.omen' string is gone", async () => {
  const { EN: STRINGS_EN } = await import('../../js/ui/strings-en.js');
  assert.ok(!('threatui.omen' in STRINGS_EN));
  for (const k of ['uiart.realms', 'uiart.newPeople', 'uiart.drawback', 'uiart.levelBare']) assert.ok(k in STRINGS_EN, k);
});

test('the new founders are the three PEOPLES3 start peoples', async () => {
  installSim({ stage: '2', reset: true });
  const { isNewPeople } = await import('../../js/ui/partyui.js');
  assert.deepEqual(ANC.filter(isNewPeople).sort(), ['ostrel', 'quillet', 'rillkin']);
});

test('the Peoples tab groups the civs by people', async () => {
  const P = await import('../../js/ui/peoplesui.js');
  // a stand-in realm view (civOrder reads realmView of a hold; civOrderOf is its pure part)
  const civs = [0, 1, 2, 3, 4, 5].map((id) => ({ id, people: ['human', 'deepforge', 'human', 'quillet', 'deepforge', 'human'][id], fell: id === 4 ? 120 : null, eth: [] }));
  const R = { n: 1, tables: { civs, sites: [] }, fields: {} };
  const days = { 0: 5, 1: 2, 2: 9, 3: 1, 5: 3 };
  const V = { liege: 2, bind: { hearthwatch: 2 }, sites: civs.filter((c) => c.fell === null).map((c) => ({ civ: c.id, x: c.id, y: 0 })), days: (x) => days[x] };
  const o = P.civOrderOf(V, R);
  const peoples = o.live.map((id) => civs[id].people);
  assert.equal(o.live[0], 2, 'the liege first');
  assert.deepEqual(o.groups.map((g) => g.people), ['human', 'quillet', 'deepforge']);
  assert.deepEqual(peoples, ['human', 'human', 'human', 'quillet', 'deepforge']);
  assert.deepEqual([...o.live].sort(), [0, 1, 2, 3, 5]);
  assert.deepEqual(o.fallen, [4]);
});
