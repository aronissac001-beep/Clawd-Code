// Mixtures (v0.10.3 MIX) with ALCH2 off: the bench, the tree and the goods are as they were, and nothing of a mixture is saved.
globalThis.location = { search: '?alch2=0' };   // off whatever flags.js says
const { test } = await import('node:test');
const { default: assert } = await import('node:assert/strict');
const { ALCH2, alch2On } = await import('../../js/game/core/flags.js');
const { installSim, foundColony } = await import('../../js/game/core/setup.js');
const { all, def } = await import('../../js/game/core/content.js');
const { addBuilding } = await import('../../js/game/core/apply.js');
const { validateCommand } = await import('../../js/game/core/commands.js');
const { tick } = await import('../../js/game/core/sim.js');
const { grantTech, hasTech } = await import('../../js/game/colony/research.js');
const A = await import('../../js/game/colony/alchemy.js');
const KS = await import('../../js/game/colony/knowsources.js');

test('flag off: no technology, item or recipe of it is listed, the bench is as before', { skip: ALCH2 ? 'ALCH2 ships on: the registry lists its rows' : false }, () => {
  assert.equal(alch2On(), false);
  assert.equal(all('tech').length, 59); assert.equal(all('tech')[58].id, 'simplemachines');
  for (const k of ['potion', 'flask', 'coated', 'vessel']) assert.ok(!all('item').some((d) => d.id === k), k);
  assert.ok(!all('recipe').some((r) => r.mix || r.id === 'roast_embersalts'));
  const b = def('structure', 'alchemist'); assert.equal(b.tech, 'alchemy'); assert.deepEqual(b.cost, { wood: 30, block: 10, glass: 6 });
});

test('flag off: no book, no recipe from anyone, nothing saved', () => {
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed: 'MIXOFF', name: 'Test Hold' });
  grantTech(s, 'alchemy');
  for (let i = 0; i < 1300; i++) tick(s);
  A.alchHour(s);
  assert.equal(A.mixesOn(s), false); assert.equal(s.colony.alch, undefined); assert.equal(hasTech(s, 'mixtures'), false);
  assert.equal(A.bringRecipe(s, 7), null); assert.equal(A.canMake(s, 'flask', 'water+herbs').ok, false); assert.equal(A.bestFor(s, 'heal', 'flask'), null);
  for (let h = 1; h < 300; h++) { const t = KS.newDoc(s, [], Math.imul(h, 0x9e3779b1) >>> 0); assert.ok(!t || !t.includes(', from '), t); }
  assert.equal(s.colony.alch, undefined);
  const b = addBuilding(s, 'alchemist', s.col[0].x >> 5, s.col[0].y >> 5, 0, null);
  assert.ok(!validateCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe: 'mix_mortar' } }), 'mortar is made as ever');
});
