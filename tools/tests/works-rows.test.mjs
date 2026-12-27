// Gate test `works-rows` (EMBERCROWN-CITY.md 8.1, 8.2, 8.4, step C8.1; owner G): the Works era's ten techs are appended after
// the 32 + 8 techs of C4.1 (s.colony.techs is a positional bitset), so every saved hold decodes to the same techs; the era
// opens at the Crownhold tier or the Town scale but stays closed while POWER is off (no research, no discovery, no tablet);
// each tech's rows exist, are gated POWER and are paced by it; the three Works signature rows are repointed; the POWER
// table names real rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installSim } from '../../js/game/core/setup.js';
import { all, def, registry } from '../../js/game/core/content.js';
import { loadBlob, forgetPristine } from '../../js/game/save/colonysave.js';
import { hasTech, techIndex, eraOpen, learn } from '../../js/game/colony/research.js';
import { TECH_BYTES } from '../../js/game/core/schema.js';
import { buildRegistry, DATA_FILES } from '../../js/data/schema.js';
import { POWER } from '../../js/data/structures/utility.js';
import { LATER_TECH } from '../../js/data/city/citytypes.js';
import { POWER as POWER_ON } from '../../js/game/core/flags.js';   // C8.8 flips it: the dark-era checks then become open-era checks
installSim({ stage: '2' });
const FIX = new URL('../fixtures/', import.meta.url);
const N_OLD = 40;   // 32 of HEAD 913a723 + the Crown eight (C4.1)
const WORKS = { axles: 400, treadwheel: 200, triphammer: 350, sawmill: 300, lenses: 350, alchemy: 500, blasting: 550, printing: 450, broadsheets: 250, brass: 300 };
const UNLOCKS = {
  axles: ['millrace'], triphammer: ['triphammer', 'poweredbellows', 'triphammermill'],
  sawmill: ['powersaw'], lenses: ['lensgrinder', 'lenslantern'], printing: ['press', 'school', 'printinghouse'],
  broadsheets: ['newsboard'], brass: ['clocktower'],
};
const RECIPES = { grind_flour_drive: 'milling', lap_lens: 'lenses', make_spyglass: 'lenses', brew_acid: 'alchemy', leach_saltpetre: 'alchemy', burn_lime_alch: 'alchemy',
  fix_reddye: 'alchemy', pack_charge: 'blasting', print_book: 'printing', make_brass: 'brass' };

test('append-only: positions 0-39 unchanged, the Works ten follow at 40-49 in 8.2 order (8.2)', () => {
  const ids = all('tech').map((t) => t.id);
  assert.ok(ids.length >= N_OLD + 10);   // C9.1: the Gearwork eight follow (gearwork-rows.test.mjs)
  assert.deepEqual(ids.slice(N_OLD, N_OLD + 10), Object.keys(WORKS));
  assert.ok(ids.length <= TECH_BYTES * 8);
  for (const [id, cost] of Object.entries(WORKS)) {
    const t = def('tech', id);
    assert.equal(t.era, 'works', id); assert.equal(t.cost, cost, id); assert.equal(t.gate, undefined, `${id}: a tech row is never gated (positional)`);
    assert.equal(techIndex(id), N_OLD + Object.keys(WORKS).indexOf(id));
  }
  assert.equal(def('tech', 'blasting').discover.event, 'caveIn');
  assert.deepEqual(def('tech', 'alchemy').discover, { event: 'crafted', k: 'vials', effect: 'half' });
});

test('the Works era: Crownhold tier or Town scale, gated POWER (8.1)', () => {
  const e = def('era', 'works');
  assert.equal(e.tier, 'crownhold'); assert.equal(e.scale, 'town'); assert.equal(e.gate, 'POWER');
  assert.equal(all('era').some((x) => x.id === 'works'), POWER_ON === true, POWER_ON ? 'open since C8.8: all(era) lists it' : 'dark: all(era) leaves it out');
});

test('each Works tech unlocks its rows; every new row is gated POWER and paced by its tech', () => {
  // v0.10.1: wooden shafts and wheels come with Simple machines, the millstone with Milling (mech2.test.mjs)
  for (const [id, tech] of [['axle', 'simplemachines'], ['gearbox', 'simplemachines'], ['treadwheel', 'simplemachines'], ['millstonedrive', 'milling']]) { const d = def('structure', id); assert.equal(d.tech, tech, id); assert.equal(d.gate, 'POWER', id); }
  // v0.10.3: the alchemist's bench comes early, with Mixtures; its chemicals still wait for Alchemy (RECIPES below)
  { const d = def('structure', 'alchemist'); assert.deepEqual([d.tech, d.gate, d.band], ['mixtures', 'POWER', 'hamlet']); }
  for (const [tech, rows] of Object.entries(UNLOCKS)) for (const id of rows) {
    const d = def('structure', id);
    assert.ok(d, `structure ${id}`); assert.equal(d.tech, tech, id); assert.equal(d.gate, 'POWER', id); assert.equal(d.band, 'crownhold', id);
  }
  for (const [r, tech] of Object.entries(RECIPES)) { const d = def('recipe', r); assert.ok(d, r); assert.equal(d.tech, tech, r); assert.equal(d.gate, 'POWER', r); }
  for (const k of ['spyglass', 'acid', 'saltpetre', 'blastcharge', 'brass']) assert.equal(def('item', k).gate, 'POWER', k);
  assert.deepEqual(def('structure', 'newsboard').reach, { svc: 'news', r: 20 });
  assert.deepEqual(Object.keys(LATER_TECH), []);   // C9.1 repointed the Star Bastion
});

test('the POWER table (8.4) names real rows with the 8.4 numbers', () => {
  for (const id of Object.keys(POWER)) assert.ok(def('structure', id), id);
  assert.equal(POWER.waterwheel.make, 10); assert.equal(POWER.windmill.make, 6); assert.equal(POWER.treadwheel.make, 4);
  assert.equal(POWER.triphammer.use, 8); assert.equal(POWER.poweredbellows.use, 4); assert.equal(POWER.millstonedrive.use, 6);
  assert.equal(POWER.powersaw.use, 6); assert.equal(POWER.pump.use, 5);
  for (const p of Object.values(POWER)) for (const b of p.serves || []) assert.ok(def('structure', b), b);
});

test('with POWER open the registry lists the era, its rows, and every recipe input can be had', async () => {
  const entries = [];
  for (const e of DATA_FILES) entries.push({ ...e, mod: e.reuse ? null : await import(new URL(`../../js/data/${e.path}`, import.meta.url).href) });
  const reg = buildRegistry(entries, { flags: { POWER: true, CITYTYPE: true, TAVERN: true, PACTS: true, DISTRICTS: true } });
  assert.deepEqual(reg.errors, []);
  assert.ok(reg.all('era').some((x) => x.id === 'works'));
  for (const r of Object.keys(RECIPES)) assert.ok(reg.all('recipe').some((x) => x.id === r), r);
  for (const r of Object.keys(RECIPES)) for (const x of def('recipe', r).in) if (x.k) assert.ok(reg.has('item', x.k), `${r}: ${x.k}`);
});

test('the Works era: open while POWER is on, at any tier; its technologies wait for their prerequisites', async () => {
  forgetPristine();
  const f = readdirSync(FIX).filter((x) => x.endsWith('.ecsave')).sort()[0];
  const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, FIX))));
  s.colony.tier = 5;
  assert.equal(registry().gated('era', 'works'), POWER_ON !== true);
  assert.equal(eraOpen(s, 'works'), POWER_ON === true);
  s.colony.tier = 0;   // v0.10.0: no tier gates a technology, only its prerequisites do
  assert.equal(eraOpen(s, 'works'), POWER_ON === true);
  assert.equal(learn(s, 'axles'), false);
  assert.equal(hasTech(s, 'axles'), false);
});

// v0.10.2: a hold captured with a boiler and an engine at work knows exactly these Works technologies; v0.10.3: one with a
// stonethrower and an Alchemist's bench knows Siege engines and Mixtures, and no Works technology
const KNOWS = { 'v15-w13-flow.ecsave': ['axles', 'sawmill', 'steam'] }, ALSO = { 'v16-w14-alch.ecsave': ['siegeengines', 'mixtures'] };
for (const f of readdirSync(FIX).filter((x) => x.endsWith('.ecsave')).sort()) {
  test(`${f}: the bitset decodes to the same techs (no bit at 40 or beyond; no Works tech known)`, async () => {
    forgetPristine();
    const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, FIX))));
    const bits = s.colony.techs;
    const knows = f === 'v17-w15-modern.ecsave' ? Object.keys(WORKS) : KNOWS[f] || [], later = knows.concat('simplemachines', f === 'v17-w15-modern.ecsave' ? all('tech').slice(N_OLD).map((q) => q.id) : ALSO[f] || []).map(techIndex);
    for (let i = N_OLD; i < bits.length * 8; i++) if (!later.includes(i)) assert.equal((bits[i >> 3] >> (i & 7)) & 1, 0, `bit ${i}`);
    for (const id of Object.keys(WORKS)) assert.equal(hasTech(s, id), knows.includes(id), `${f}: ${id}`);
  });
}
