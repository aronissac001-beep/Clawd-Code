// PEOPLES3 (track PEOPLES of the v0.7 content pass): the five new peoples, Quillet, Ostrel, Rillkin, Lithen and Corvane.
//   1. data: every row valid (the registry has no errors), each people with its names, city names, backstories, build
//      thought, civ kind, history numbers, ethic vector (the same as the row's), Annals words, caravan and visitor;
//      3 found a hold ('start'), 2 come later ('semi'); every rig distinct;
//   2. a generated colonist of each people: a name from its table, an age within its lifespan, its own backstories,
//      its traits of play (the Rillkin swim, the Ostrel and Corvane need the sky, the Lithen are mended by masons);
//   3. legacy: the anonymous ancestry roll never draws them (rollPeoples is the ten older peoples in their order), a
//      realm-less band sheet never defaults to them but may choose the three founders, and a gv 1 or gv 2 world's
//      history regenerates CRC-identical to v0.6.2 (the CRCs below were taken from HEAD 1499696) while a gv 3 world
//      founds their civs;
//   4. art: every sprite key distinct, the portrait of each people (4 looks x 4 moods x 3 ages) a full 32 x 32 grid of
//      palette colours, unlike every other people's.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { CONTENT, validateContent } = await import('../../js/data/index.js');
const { installSim, foundColony, newPrep, normPrep, cardPeoples, cardDefaultPeople } = await import('../../js/game/core/setup.js');
const { generateColonist, rollPeoples, namedOnly } = await import('../../js/game/people/colonists.js');
const N = await import('../../js/game/people/needs.js');
const { CIVKINDS, HISTORY_PEOPLES, ROSTER3, PLACE_PARTS } = await import('../../js/data/realm/civkinds.js');
const { PEOPLE_ETHIC } = await import('../../js/data/realm/ethics.js');
const { PEOPLE_WORDS } = await import('../../js/data/text/realm.js');
const { CIV_TRADER } = await import('../../js/data/traders.js');
const { CIV_VISITOR_KINDS } = await import('../../js/data/visitors.js');
const { buildRealm } = await import('../../js/game/realm/gen.js');
const { settleHistory, checkHistory } = await import('../../js/game/realm/history.js');
const { recordParts } = await import('../../js/game/realm/record.js');
const { ANC_IDS, colonistKey, rigOf } = await import('../../js/engine/art/people.js');
const { paintPortrait, sampleLooks } = await import('../../js/engine/art/portrait.js');
const { PAL } = await import('../../js/engine/art/palette.js');

const NEW = ['quillet', 'ostrel', 'rillkin', 'lithen', 'corvane'];
const OLD = ['human', 'sylvari', 'deepforge', 'emberkin', 'murrow', 'tarnfolk', 'wendrel', 'lamplost', 'kilnfolk', 'greyborn'];
const KIND = { quillet: 'burrows', ostrel: 'roamers', rillkin: 'weirs', lithen: 'lattice', corvane: 'eyries' };
const def = (k, id) => CONTENT.get(k, id);

test('data: five valid peoples, three founders, each with names, stories, civ, ethic, words, caravan and visitor', () => {
  assert.deepEqual(validateContent().errors, []);
  assert.deepEqual(CONTENT.all('ancestry').map((a) => a.id), [...OLD, ...NEW], 'append-only: the ten older rows keep their order');
  const play = NEW.filter((id) => (def('ancestry', id).playable || 'start') === 'start');
  assert.deepEqual(play, ['quillet', 'ostrel', 'rillkin']);
  for (const id of NEW) {
    const a = def('ancestry', id);
    assert.equal(a.gate, 'PEOPLES3', `${id} gated`);
    assert.ok(a.quirk && a.text && a.rig && a.lifespan && a.values && a.homeBiomes, `${id} has a drawback, body, lifespan, values, home`);
    const nt = def('names', id);
    assert.ok(nt && nt.first.length >= 8 && nt.family.length >= 8 && nt.titles.length >= 2, `${id} name grammar`);
    assert.ok(def('cityName', id), `${id} city names`);
    const bs = CONTENT.every('backstory').filter((b) => b.anc === id);
    assert.ok(bs.some((b) => b.slot === 'child') && bs.some((b) => b.slot === 'adult'), `${id} backstories`);
    assert.ok(def('thought', a.build.thought), `${id} build thought`);
    const k = CIVKINDS.find((c) => c.id === KIND[id]);
    assert.ok(k && k.peoples.includes(id), `${id} civ kind`);
    assert.ok(ROSTER3.some((r) => r[0] === id), `${id} in the gv 3 roster`);
    assert.ok(HISTORY_PEOPLES[id] && PLACE_PARTS[id], `${id} history and place names`);
    assert.deepEqual(HISTORY_PEOPLES[id].lifespan, a.lifespan, `${id} lifespans agree`);
    assert.deepEqual(PEOPLE_ETHIC[id], a.ethic, `${id} civ ethic is the row's`);
    assert.ok(PEOPLE_WORDS[id], `${id} Annals words`);
    const tr = CIV_TRADER[KIND[id]];
    assert.ok(tr && tr.people === id && def('trader', tr.trader) && def('trader', tr.trader).gate, `${id} gated caravan`);
    assert.ok(CIV_VISITOR_KINDS.some((v) => v.civ.includes(KIND[id]) && v.people.includes(id)), `${id} visitor`);
    assert.ok(CONTENT.all('creed').some((c) => (c.peoples || []).includes(id)), `${id} has a creed`);
  }
  const rigs = NEW.map((id) => JSON.stringify(rigOf(id)));
  assert.equal(new Set(rigs).size, 5, 'five distinct rigs');
  assert.equal(def('ancestry', 'quillet').rig.h, 10, 'the Quillet are the smallest');
  assert.ok(def('ancestry', 'ostrel').rig.h > def('ancestry', 'wendrel').rig.h, 'the Ostrel are the tallest');
  assert.equal(def('ancestry', 'rillkin').swim, true, 'the Rillkin swim');
  assert.equal(def('ancestry', 'lithen').under, true, 'the Lithen are a deep people');
  assert.equal(def('ancestry', 'corvane').band, 'heights', 'the Corvane keep to the heights (no flight: a plain walker rig and path)');
});

test('a generated colonist of each people', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'P3-gen', name: 'P3 Hold' });
  for (const id of NEW) {
    const a = def('ancestry', id), nt = def('names', id);
    for (let k = 0; k < 6; k++) {
      const c = generateColonist(s, { anc: id });
      assert.equal(c.anc, id);
      const [first, ...rest] = c.name.split(' ');
      assert.ok(nt.first.includes(first) && nt.family.includes(rest.join(' ')), `${id} name ${c.name}`);
      assert.ok(c.age >= a.lifespan[0] && c.age <= a.lifespan[1] + 10, `${id} age ${c.age}`);
      for (const b of c.bs) { const d = def('backstory', b); assert.ok(!d.anc || d.anc === id, `${id} story ${b}`); }
      assert.ok(namedOnly(id));
    }
  }
  const sw = generateColonist(s, { anc: 'rillkin' }), os = generateColonist(s, { anc: 'ostrel' }), li = generateColonist(s, { anc: 'lithen' });
  assert.equal(N.ancOf(sw, 'swim'), true);
  assert.deepEqual(N.ancOf(os, 'needs'), ['sky']);
  assert.ok(N.xneedIdx(os, 'sky') >= 0, 'the Ostrel are born with the sky need');
  assert.equal(N.ancOf(li, 'heal'), 'mason');
  assert.equal(N.ancOf(li, 'sleepH'), 12);
});

test('legacy: the anonymous roll and a realm-less band never draw them; the band sheet may choose the founders', () => {
  assert.deepEqual(rollPeoples().map((a) => a.id), OLD, 'the anonymous roll is the ten older peoples in their order');
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'P3-legacy', name: 'P3 Hold' });
  for (let k = 0; k < 300; k++) assert.ok(!NEW.includes(generateColonist(s).anc));
  for (let k = 0; k < 100; k++) assert.ok(!NEW.includes(generateColonist(s, { found: true }).anc));
  const prep = newPrep(null, 0, 0, null);
  const st = CONTENT.all('start').find((x) => x.default);
  const P = { liegePeople: null, friends: OLD.filter((id) => (def('ancestry', id).playable || 'start') === 'start'), list: [] };
  for (let seed = 0; seed < 400; seed++) assert.ok(!NEW.includes(cardDefaultPeople({ any: true }, seed * 7919, { ...P, list: P.friends })));
  const choose = cardPeoples(st.band.find((b) => b.any) || st.band[0], { liegePeople: null, friends: P.friends, list: [...P.friends, 'quillet', 'ostrel', 'rillkin'] });
  assert.ok(['quillet', 'ostrel', 'rillkin'].every((id) => choose.includes(id)));
  // a realm-less preparation record accepts a founder of the new peoples on an open card, and never a semi people
  const n = st.band.findIndex((b) => b.any);
  if (n >= 0) {
    const anc = prep.anc.slice(); anc[n] = 'rillkin';
    assert.equal(normPrep({ ...prep, anc }, {}).anc[n], 'rillkin');
    anc[n] = 'lithen';
    assert.equal(normPrep({ ...prep, anc }, {}).anc[n], null);
  }
});

test('legacy: gv 1 and gv 2 worlds regenerate as in v0.6.2; a gv 3 world founds the new civs', () => {
  const hex = (a) => a.map((x) => (x >>> 0).toString(16)).join(',');
  const world = (seed, gv, more = {}) => {
    const R = buildRealm({ seed, size: 'small', ...more }, { history: false });
    if (gv >= 2) { R.gv = gv; R.params = { ...R.params, settle: 'sparse', activity: 'normal' }; }
    settleHistory(R);
    return R;
  };
  // taken from HEAD 1499696 (v0.6.2) with tools/tests' own builder
  assert.equal(hex(recordParts(world(11, 1)).crc), 'fb2ddb1e,1c6d676e,291063e1');
  assert.equal(hex(recordParts(world(11, 2)).crc), '96f5d8e0,b9b54876,de89ffc6');
  assert.equal(hex(recordParts(world('Ashmark', 2)).crc), '60cbffb1,ea6b0e4c,8523dd93');
  const R = world(7, 3, { size: 'standard', peoples: 'many' });
  assert.deepEqual(checkHistory(R), []);
  const got = new Set(R.tables.civs.map((c) => c.people));
  for (const id of NEW) assert.ok(got.has(id), `a Many gv 3 world has a ${id} civ`);
  for (const c of R.tables.civs) if (NEW.includes(c.people)) assert.ok(c.eth.reduce((d, v, i) => d + Math.abs(v - PEOPLE_ETHIC[c.people][i]), 0) <= 2, `${c.name}: its people's ethic plus the jitter`);
  const Rn = world(11, 3);
  assert.ok(Rn.tables.civs.some((c) => c.people === 'rillkin') && Rn.tables.civs.some((c) => c.people === 'ostrel'), 'a Normal gv 3 world has Rillkin and Ostrel');
});

test('art: distinct sprite keys, a full portrait for each people, unlike the others', () => {
  assert.deepEqual(ANC_IDS.slice(0, 10), OLD, 'the older peoples keep their key index');
  assert.deepEqual(ANC_IDS.slice(10), NEW);
  const keys = new Set();
  for (const anc of ANC_IDS) for (const look of sampleLooks(anc)) for (let f = 0; f < 12; f++) for (const flip of [false, true]) keys.add(colonistKey(anc, look, f, flip, '', '', 0, 0, false));
  assert.equal(keys.size, ANC_IDS.length * 4 * 12 * 2, 'every sprite key distinct');
  const sigs = new Map();
  for (const anc of NEW) {
    const looks = sampleLooks(anc);
    for (const look of looks) for (let mood = 0; mood < 4; mood++) for (const age of [0, 1, 2]) {
      const g = paintPortrait({ anc, look, age, mood, scars: 0, eye: 0, band: 0, bg: 'role', role: 'miner', seed: 3 });
      assert.equal(g.px.length, 32 * 32);
      assert.ok(g.px.every((c) => /^#[0-9a-f]{6}$/.test(c || '')), `${anc} portrait: every pixel painted, in a solid colour`);
      assert.ok(new Set(g.px).size <= 28, `${anc} portrait: plain, 28 colours at most (v0.12)`);
    }
    sigs.set(anc, paintPortrait({ anc, look: looks[0], age: 1, mood: 2, scars: 0, eye: 0, band: 0, bg: 'role', role: 'miner', seed: 3 }).px.join(''));
  }
  for (const anc of OLD) sigs.set(anc, paintPortrait({ anc, look: sampleLooks(anc)[0], age: 1, mood: 2, scars: 0, eye: 0, band: 0, bg: 'role', role: 'miner', seed: 3 }).px.join(''));
  assert.equal(new Set(sigs.values()).size, 15, 'fifteen distinct faces');
});

test('art: every weapon of the game is held as a thing, every real piece of armour shows on a fighter (v0.12)', async () => {
  const { DATA: ITEMS } = await import('../../js/data/items.js'), { weaponTool, wearOf } = await import('../../js/engine/art/people.js');
  const blank = [];
  for (const d of ITEMS.item) {
    if (d.weapon && !weaponTool(d.id)) blank.push(d.id);
    const slot = d.wear && d.wear.slot, legs = slot === 'feet' || d.id === 'gauntlets';   // greaves and gauntlets are too small to draw
    if (!slot || legs || (d.wear.armour | 0) < 10) continue;
    const w = wearOf({ gear: { slots: { [slot]: { k: d.id } } } }, true, 0);
    if (!w.helm && !w.armour && !w.shield) blank.push(d.id);
  }
  assert.deepEqual(blank, [], 'nothing is worn or held without being seen');
});
