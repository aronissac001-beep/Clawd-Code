// Gate test `research` (EMBERCROWN-CITY.md 8.1-8.3, step C4.1; owner G): the Crown era's eight techs are appended after the
// 32 techs of HEAD 913a723 (s.colony.techs is a positional bitset), so every saved hold decodes to the same techs; the
// rows each tech unlocks exist; crucible steel is metallurgy tier 4 (+15 % over steel); a mortared wall is +50 %.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { all, def } from '../../js/game/core/content.js';
import { loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { hasTech, techIndex } from '../../js/game/colony/research.js';
import { TECH_BYTES } from '../../js/game/core/schema.js';

installSim({ stage: '2' });
const FIX = new URL('../fixtures/', import.meta.url);

// the tech order before C4.1, frozen: positions 0-31 never move
const OLD = ['masonry', 'carpentry', 'smelting', 'cooking', 'fletching', 'tanning', 'pottery', 'charcoal', 'hunting', 'herbalism', 'roofing',
  'smithing', 'brewing', 'milling', 'weaving', 'tailoring', 'husbandry', 'smokehouse', 'supports', 'watchtowers', 'steel', 'glassblowing',
  'jewellery', 'sculpture', 'medicine2', 'prospecting', 'waterworks', 'masonry2', 'siegecraft', 'lanterns', 'mechanisms', 'bloomery'];
const CROWN = { coinage: 400, lawcodes: 350, guildcharters: 300, aqueducts: 450, irrigation: 300, sanitation: 350, crucible: 600, lime: 250 };
const UNLOCKS = {
  coinage: ['mint', 'treasury'], lawcodes: ['courtbench'], guildcharters: ['guildtable', 'apprenticebench'],
  aqueducts: ['aqueduct', 'cistern', 'channelgate'], irrigation: ['ditch', 'sluice'], sanitation: ['cesspit', 'sewer', 'bathhouse'],
  crucible: ['cruciblefurnace'], lime: ['limekiln', 'mortarwall'],
};

test('the tech list is append-only: the 32 old techs keep their positions, the Crown eight follow (8.2)', () => {
  const ids = all('tech').map((t) => t.id);
  assert.deepEqual(ids.slice(0, OLD.length), OLD);
  assert.deepEqual(ids.slice(OLD.length, OLD.length + 8), Object.keys(CROWN));   // C8.1: the Works ten follow (works-rows.test.mjs)
  assert.ok(ids.length <= TECH_BYTES * 8);
  for (const [id, cost] of Object.entries(CROWN)) {
    const t = def('tech', id);
    assert.equal(t.era, 'crown', id);
    assert.equal(t.cost, cost, id);
    assert.equal(t.discover, undefined, `${id}: no discovery, so research.js never learns it alone`);
  }
  assert.equal(def('era', 'crown').tier, 'hold');
});

test('each Crown tech unlocks its rows, and each row is paced by it', () => {
  for (const [tech, rows] of Object.entries(UNLOCKS)) for (const id of rows) {
    const d = def('structure', id);
    assert.ok(d, `structure ${id}`);
    assert.equal(d.tech, tech, id);
  }
  for (const [r, tech] of [['strike_silver', 'coinage'], ['strike_gold', 'coinage'], ['burn_lime', 'lime'], ['burn_lime_chalk', 'lime'], ['make_cruciblesteel', 'crucible']]) {
    assert.equal(def('recipe', r).tech, tech, r);
  }
  assert.ok(def('item', 'lime'));
  assert.ok(def('room', 'court') && def('room', 'guildhall'));
});

test('crucible steel is +15 % over steel (8.3); a mortared wall is +50 % over a plain wall', () => {
  const st = def('material', 'steel'), cs = def('material', 'cruciblesteel');
  assert.equal(cs.group, 'metal');
  assert.equal(cs.hp, Math.round(st.hp * 1.15));
  assert.equal(def('structure', 'mortarwall').hp, def('structure', 'wall').hp * 1.5);
  // a stamp's wall is the first wall row: still the plain wall (walls.js loads before utility.js)
  assert.equal(all('structure').find((d) => (d.flags || []).includes('wall') && !(d.flags || []).includes('door')).id, 'wall');
});

// a hold saved after the old list closed may know later technologies: exactly these, no others (v0.10.1: learned by harvests, and Simple machines)
const LATER = { 'v14-w12-mech.ecsave': ['irrigation', 'simplemachines'], 'v15-w13-flow.ecsave': ['irrigation', 'axles', 'sawmill', 'steam', 'simplemachines'],
  'v16-w14-alch.ecsave': ['guildcharters', 'siegeengines', 'simplemachines', 'mixtures'] };
const fixtures = readdirSync(FIX).filter((f) => f.endsWith('.ecsave')).sort();
test('every fixture is present', () => assert.ok(fixtures.length >= 10, `${fixtures.length} fixtures`));
for (const f of fixtures) {
  test(`${f}: the tech bitset decodes to the same techs (no bit at 32 or beyond; no Crown tech known)`, async () => {
    forgetPristine();
    const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, FIX))));
    const bits = s.colony.techs;
    const set = [];
    for (let i = 0; i < bits.length * 8; i++) if ((bits[i >> 3] >> (i & 7)) & 1) set.push(i);
    const later = f === 'v17-w15-modern.ecsave' ? all('tech').slice(OLD.length).map((q) => q.id) : LATER[f] || [];   // v0.11.0: the modern hold knows them all
    assert.deepEqual(set.filter((i) => i >= OLD.length).map((i) => (all('tech')[i] || {}).id), later, `bits ${set.join(',')}`);
    // decoding against the new list names the same techs as against the frozen old one
    for (const i of set) if (i < OLD.length) assert.equal(all('tech')[i].id, OLD[i]);
    for (const id of OLD) assert.equal(techIndex(id), OLD.indexOf(id));
    for (const id of Object.keys(CROWN)) assert.equal(hasTech(s, id), later.includes(id), `${f}: ${id}`);
  });
}
