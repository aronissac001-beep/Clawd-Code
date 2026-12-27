// Gate test `gearwork-rows` (EMBERCROWN-CITY.md 8.1-8.5, step C9.1; owner G): the Gearwork era's eight techs are appended after
// the Works ten (positional bitset), so every saved hold decodes to the same techs; the era opens at the City scale and stays
// closed while GEARWORK is off; each tech's rows exist, are gated GEARWORK and paced by it; the Star Bastion is repointed;
// ember-iron is metallurgy tier 5 after crucible steel; the POWER, LINK and SIEGE tables name real rows with the 8.x numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { all, def, registry } from '../../js/game/core/content.js';
import { loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { techIndex, eraOpen, learn } from '../../js/game/colony/research.js';
import { TECH_BYTES } from '../../js/game/core/schema.js';
import { buildRegistry, DATA_FILES } from '../../js/data/schema.js';
import { POWER, LINK } from '../../js/data/structures/utility.js';
import { SIEGE } from '../../js/data/structures/defence.js';
import { LATER_TECH } from '../../js/data/city/citytypes.js';
import * as FLAGS from '../../js/game/core/flags.js';

installSim({ stage: '2' });
const ON = FLAGS.GEARWORK === true;   // C9.7 flips it
const FIX = new URL('../fixtures/', import.meta.url);
const N_OLD = 50;   // 32 + Crown 8 (C4.1) + Works 10 (C8.1)
const GEAR = { linkage: 450, hoists: 400, cartways: 350, steam: 800, pumpworks: 400, siegeengines: 600, fieldworks: 350, emberforge: 900 };
const UNLOCKS = {
  linkage: ['rodline', 'repeater', 'counter', 'waterclock'], hoists: ['hoist'], cartways: ['cartwinch'], steam: ['boiler'], pumpworks: ['screwpump'],
  siegeengines: ['stonethrower', 'boltbattery', 'siegeworkshop'], fieldworks: ['earthwork', 'sallyport', 'murderhole', 'starbastion'], emberforge: ['emberfurnace'],
};
const RECIPES = { cut_gears: 'linkage', make_siegebolts: 'siegeengines', make_emberiron: 'emberforge' };

test('append-only: positions 0-49 unchanged, the Gearwork eight follow at 50-57 in 8.2 order', () => {
  // v0.10.1 MECH2's row, v0.10.3 ALCH2's row and v0.11 MODERN's eight follow them, in that order
  assert.deepEqual(all('tech').map((t) => t.id).slice(N_OLD + 8), ['simplemachines', 'mixtures', 'electricity', 'motors', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry', 'arcworks']);
  const ids = all('tech').map((t) => t.id).slice(0, N_OLD + 8);
  assert.equal(ids.length, N_OLD + 8);
  assert.deepEqual(ids.slice(N_OLD), Object.keys(GEAR));
  assert.equal(ids[N_OLD - 1], 'brass');
  assert.ok(ids.length <= TECH_BYTES * 8);
  for (const [id, cost] of Object.entries(GEAR)) {
    const t = def('tech', id);
    assert.equal(t.era, 'gearwork', id); assert.equal(t.cost, cost, id); assert.equal(t.gate, undefined, id);
    assert.equal(techIndex(id), N_OLD + Object.keys(GEAR).indexOf(id));
  }
});

test('the Gearwork era: City scale, gated GEARWORK (8.1)', () => {
  const e = def('era', 'gearwork');
  assert.equal(e.scale, 'city'); assert.equal(e.gate, 'GEARWORK');
  assert.equal(all('era').some((x) => x.id === 'gearwork'), ON);
});

test('each Gearwork tech unlocks its rows, all gated GEARWORK at band crownhold; recipes and items gated too', () => {
  for (const [tech, rows] of Object.entries(UNLOCKS)) for (const id of rows) {
    const d = def('structure', id);
    assert.ok(d, id); assert.equal(d.tech, tech, id); assert.equal(d.gate, 'GEARWORK', id); assert.equal(d.band, 'crownhold', id);
  }
  for (const [r, tech] of Object.entries(RECIPES)) { const d = def('recipe', r); assert.ok(d, r); assert.equal(d.tech, tech, r); assert.equal(d.gate, 'GEARWORK', r); }
  for (const k of ['gears', 'siegebolt']) assert.equal(def('item', k).gate, 'GEARWORK', k);
  assert.deepEqual(Object.keys(LATER_TECH), []);
});

test('metallurgy (8.3): ember-iron is tier 5, after crucible steel, gated GEARWORK; the furnace makes it', () => {
  const m = def('material', 'emberiron'), c = def('material', 'cruciblesteel');
  assert.ok(m && c); assert.equal(m.group, 'metal'); assert.equal(m.gate, 'GEARWORK');
  assert.ok(m.hp > c.hp); assert.ok(m.tags.includes('glows')); assert.ok(m.insul > 0);
  const every = registry().every('material').map((x) => x.id);
  assert.deepEqual(every.slice(-2), ['cruciblesteel', 'emberiron']);
  assert.deepEqual(def('recipe', 'make_emberiron').out, [{ k: 'ingot', n: 2, mat: 'emberiron' }]);
  assert.equal(def('structure', 'emberfurnace').workbench.autoBills[0].recipe, 'make_emberiron');
});

test('POWER (8.4), LINK (8.5) and SIEGE tables name real rows with the doc numbers', () => {
  for (const t of [POWER, LINK, SIEGE]) for (const id of Object.keys(t)) assert.ok(def('structure', id), id);
  assert.equal(POWER.boiler.make, 40); assert.equal(POWER.hoist.use, 10); assert.equal(POWER.cartwinch.use, 8); assert.equal(POWER.screwpump.use, 5);
  assert.equal(POWER.boiler.make, 4 * POWER.waterwheel.make);
  assert.equal(LINK.lever.out, 8); assert.equal(LINK.lever.base, 4); assert.equal(LINK.rodline.carry, 'signal'); assert.equal(LINK.waterclock.water, true);
  for (const k of ['stonethrower', 'boltbattery']) { assert.ok(SIEGE[k].crew > 0, k); assert.ok(def('item', SIEGE[k].ammo.k), k); }
});

test('with GEARWORK open the registry is clean and lists the era, its rows, and every recipe input exists', async () => {
  const entries = [];
  for (const e of DATA_FILES) entries.push({ ...e, mod: e.reuse ? null : await import(new URL(`../../js/data/${e.path}`, import.meta.url).href) });
  const reg = buildRegistry(entries, { flags: { POWER: true, GEARWORK: true, CITYTYPE: true, TAVERN: true, PACTS: true, DISTRICTS: true } });
  assert.deepEqual(reg.errors, []);
  assert.ok(reg.all('era').some((x) => x.id === 'gearwork'));
  assert.ok(reg.all('material').some((x) => x.id === 'emberiron'));
  for (const r of Object.keys(RECIPES)) for (const x of def('recipe', r).in) if (x.k) assert.ok(reg.has('item', x.k), `${r}: ${x.k}`);
});

test('dark era: closed at the top tier; nothing learned (legacy-hash rule)', async () => {
  forgetPristine();
  const f = readdirSync(FIX).filter((x) => x.endsWith('.ecsave')).sort()[0];
  const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, FIX))));
  s.colony.tier = 5;
  if (ON) { assert.equal(registry().gated('era', 'gearwork'), false); return; }
  assert.equal(eraOpen(s, 'gearwork'), false);
  assert.equal(learn(s, 'linkage'), false);
  assert.ok(registry().gated('era', 'gearwork'));
});
