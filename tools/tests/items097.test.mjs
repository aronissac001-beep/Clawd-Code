// v0.9.7 ITM (remove useless items; docs/ITEMS-AUDIT.md). The retired kinds and recipes (js/data/items.js RETIRED_ITEMS,
// js/data/recipes.js RETIRED_RECIPES) and the 'items.retire' migration (js/game/core/migrate-items.js), tried on the trimmed
// registry (migrate-items.js retiredEntries) while flags.js RETIRE_ITEMS is still off:
//   - the maps are consistent (every retired row exists, every target is kept, magma twins included, values match);
//   - the trimmed registry validates and every kept item is obtainable and has a use or a stated trade or decor role;
//   - a hold with retired stacks, carried bundles, bills, filters and caravan lines converts exactly, once;
//   - every save fixture in tools/fixtures loads and converts on the trimmed registry with no error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ENTRIES, CONTENT } from '../../js/data/index.js';
import { buildRegistry, validate } from '../../js/data/schema.js';
import { RETIRED_ITEMS, INSTRUMENT_KINDS } from '../../js/data/items.js';
import { RETIRED_RECIPES } from '../../js/data/recipes.js';
import { RETIRE_ITEMS } from '../../js/game/core/flags.js';
import { retireItems, retiredEntries, convertOf, RETIRED_VALUES } from '../../js/game/core/migrate-items.js';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { newBill, newJob, make } from '../../js/game/core/schema.js';
import { checkState, runSubMigrations, subMigrations } from '../../js/game/core/state.js';
import { spawn, checkItems } from '../../js/game/work/items.js';
import { saveBlobSync, loadBlobSync, loadBlob } from '../../js/game/save/colonysave.js';
import { step } from '../../js/game/core/sim.js';
import { holdCentre } from '../../js/game/colony/centre.js';

const FULL = CONTENT;
const TRIM = buildRegistry(retiredEntries(ENTRIES));
const RI = Object.keys(RETIRED_ITEMS), RR = Object.keys(RETIRED_RECIPES);
const FIX = new URL('../fixtures/', import.meta.url);
// every js/data module (registry files and plain exports alike: realm/ethics.js, childhood.js, tavern.js, guests.js ...)
const DATA_DIR = new URL('../../js/data/', import.meta.url);
const DATA_MODS = {};
for (const f of readdirSync(DATA_DIR, { recursive: true }).filter((p) => p.endsWith('.js')).sort()) DATA_MODS[f] = await import(new URL(f, DATA_DIR).href);

test('the retired rows are in the shipped registry while the flag is off, and gone once it is on (the ship step)', () => {
  for (const k of RI) assert.equal(!!FULL.get('item', k), !RETIRE_ITEMS, `item ${k}`);
  for (const r of RR) if (!RETIRE_ITEMS || !r.startsWith('mg_')) assert.equal(!!FULL.get('recipe', r), !RETIRE_ITEMS, `recipe ${r}`);
  assert.ok(subMigrations().some((m) => m.id === 'items.retire' && m.flag === 'RETIRE_ITEMS'));
});

test('the maps are consistent: targets kept, values frozen, every recipe that only made retired kinds is retired', () => {
  assert.ok(RI.length >= 30, `${RI.length} kinds retired`);
  for (const k of RI) {
    const to = RETIRED_ITEMS[k];
    assert.ok(to === 'coins' || TRIM.get('item', to), `${k} -> ${to} is kept`);
    if (!RETIRE_ITEMS) assert.equal(RETIRED_VALUES[k], FULL.get('item', k).value, `${k} value`);
    assert.ok(RETIRED_VALUES[k] > 0, `${k} has a value`);
    assert.equal(TRIM.get('item', k), null, `${k} gone from the trimmed registry`);
  }
  for (const r of FULL.every('recipe')) {
    const only = r.out.length > 0 && r.out.every((o) => RETIRED_ITEMS[o.k] !== undefined);
    assert.equal(RR.includes(r.id), only, `${r.id}: retired iff it makes only retired kinds`);
    if (!only) for (const i of r.in) if (i.k) assert.equal(RETIRED_ITEMS[i.k], undefined, `${r.id} still needs retired ${i.k}`);
  }
  for (const id of RR) {
    const to = RETIRED_RECIPES[id];
    if (to === null) continue;
    const b = TRIM.get('recipe', to);
    assert.ok(b, `${id} -> ${to} is kept`);
    const a = FULL.get('recipe', id);
    if (a) assert.ok(a.bench.some((x) => b.bench.includes(x)), `${id} -> ${to} shares a bench`);
  }
  if (!RETIRE_ITEMS) {
    assert.equal(FULL.all('item').length - TRIM.all('item').length, RI.length);
    assert.equal(FULL.all('recipe').length - TRIM.all('recipe').length, RR.length);
  } else assert.equal(FULL.all('item').length, TRIM.all('item').length);
});

test('the trimmed registry validates (no reference to a retired row anywhere)', () => {
  const { errors } = validate(TRIM, retiredEntries(ENTRIES));
  assert.deepEqual(errors, []);
  for (const s of TRIM.all('structure')) for (const a of (s.workbench && s.workbench.autoBills) || []) assert.ok(TRIM.get('recipe', a.recipe), `${s.id} auto-bill ${a.recipe}`);
});

// ---- obtainable and used -----------------------------------------------------------------------------------------
// Kinds the sim makes in code (mining, felling, gathering, fishing, death, founding) or that code reads by id.
const CODE_SOURCES = new Set(['wood', 'stone', 'clay', 'sand', 'gem', 'carcass', 'corpse', 'provisions', 'ore']);
const CODE_USES = new Set(['corpse', 'carcass', 'blastcharge', 'bolt', 'fertiliser', 'spyglass', 'siegebolt', 'coins', 'gem', 'stone', 'clay', 'sand', 'provisions']);
/** Every string a non-registry export of a data module names (TOYS, tavern vessels, guests' gear, noble demand lists...). */
function dataRefs() {
  const out = new Set();
  const walk = (v, d) => {
    if (d > 8 || v == null) return;
    if (typeof v === 'string') { out.add(v); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, d + 1); return; }
    if (typeof v === 'object') for (const k of Object.keys(v)) { out.add(k); walk(v[k], d + 1); }
  };
  for (const [path, mod] of Object.entries(DATA_MODS)) {
    if (path.endsWith('/items.js') || path.endsWith('/recipes.js')) continue;
    for (const [name, v] of Object.entries(mod)) if (name !== 'STAGED') walk(v, 0);
  }
  for (const k of INSTRUMENT_KINDS) out.add(k);
  return out;
}

test('every kept item is obtainable and has a use or a stated trade or decor role', () => {
  const R = TRIM, cats = new Map(R.all('itemCat').map((c) => [c.id, c]));
  const under = (cat, top) => { for (let c = cat; c; c = cats.get(c) && cats.get(c).parent) if (c === top) return true; return false; };
  const src = new Set(CODE_SOURCES), use = new Set(CODE_USES), refs = dataRefs();
  for (const r of R.all('recipe')) { for (const o of r.out) src.add(o.k); for (const i of r.in) if (i.k) use.add(i.k); }
  const catIn = new Set(R.all('recipe').flatMap((r) => r.in.filter((i) => i.cat).map((i) => i.cat)));
  for (const p of R.all('plant')) for (const k in p.yield) src.add(k);
  for (const a of R.all('animal')) { for (const p of a.products || []) src.add(p.k); for (const k in a.butcher || {}) src.add(k); }
  for (const d of R.all('deposit')) src.add(d.item);
  for (const s of R.all('structure')) {
    for (const k in s.cost || {}) use.add(k.split(':')[0]);
    for (const l of [...(s.levels || []), ...(s.stages || [])]) for (const k in l.cost) use.add(k.split(':')[0]);
    if (s.item) use.add(s.item);
    if (s.light && s.light.fuel) use.add(s.light.fuel.k);
  }
  const costCats = new Set(R.all('structure').flatMap((s) => (s.costByMat || []).map((c) => c.cat)));
  const sold = new Set(R.all('trader').flatMap((t) => t.sells));
  const bad = [];
  for (const d of R.all('item')) {
    const tags = d.tags || [];
    const got = src.has(d.id) || refs.has(d.id) && d.id.startsWith('catch_') || [...sold].some((c) => under(d.cat, c));
    const role = use.has(d.id) || refs.has(d.id) || !!(d.food || d.slot || d.weapon || d.med || d.fuel || d.mods)
      || tags.some((t) => ['installable', 'art', 'trade', 'tool', 'seed', 'feed', 'fuel', 'medicine'].includes(t))
      || [...catIn, ...costCats].some((c) => under(d.cat, c));
    if (!got) bad.push(`${d.id}: no source`);
    if (!role) bad.push(`${d.id}: no use`);
  }
  assert.deepEqual(bad, []);
});

// ---- the migration -------------------------------------------------------------------------------------------------
const stacks = (s, k) => s.items.filter((it) => it && it.k === k).reduce((n, it) => n + it.n, 0);
const noRetired = (s) => {
  for (const it of s.items) if (it) assert.equal(RETIRED_ITEMS[it.k], undefined, `stack ${it.id} ${it.k}`);
  for (const b of s.bld) if (b && b.bills) for (const bl of b.bills) assert.equal(RETIRED_RECIPES[bl.recipe], undefined, `bill ${bl.recipe}`);
};

test('convertOf: merge one for one, coins by value (at least 1)', () => {
  assert.deepEqual(convertOf('almanac', 1), { k: 'book', n: 1 });
  assert.deepEqual(convertOf('taper', 7), { k: 'candle', n: 7 });
  assert.deepEqual(convertOf('pearlbox', 2), { k: 'coins', n: 128, m: null, q: 0 });
  assert.deepEqual(convertOf('whistle', 1), { k: 'coins', n: 1, m: null, q: 0 });
  assert.equal(convertOf('book', 1), null);
});

test('an old hold converts: stacks, carried bundles, bills, filters and caravan lines, once', () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'ITM-1', name: 'Old goods' });
  const c = s.col[0], [x, y, z] = holdCentre(s);
  spawn(s, 'almanac', null, 3, 1, x + 2, y, { z, name: 'The Long Year' });
  spawn(s, 'taper', null, 0, 12, x + 3, y, { z });
  spawn(s, 'pearlbox', null, 2, 1, x + 4, y, { z, f: true });
  spawn(s, 'scentcandle', null, 0, 5, x + 5, y, { z });
  const coins0 = stacks(s, 'coins'), candles0 = stacks(s, 'candle'), books0 = stacks(s, 'book');
  c.job = newJob('haul', -1, [], { carry: { k: 'bonebeads', m: null, q: 0, n: 10, hp: 100, age: 0, name: null, maker: null } });
  const ch = addBuilding(s, 'chandler', x - 4, y - 4, 0, null, { st: 'done', ...(z ? { z } : {}) });
  ch.bills = [newBill('roll_tapers', { mode: 'until', n: 4 }), newBill('make_handlamp', { n: 2 }), newBill('dip_candles', { n: 3 })];
  s.zones.push(make('zones', { id: 900, type: 'stockpile', filter: { cats: ['goods'], mats: [], q: [0, 6], k: ['almanac', 'atlas', 'glassbeads'], xk: ['bonecomb'] } }));
  s.colony.trade = { next: 0, visits: [{ id: 1, trader: 'pedlar', until: s.tick + 100, coins: 0, stock: [{ k: 'herbal', m: null, q: 1, n: 1 }, { k: 'dice', m: null, q: 0, n: 5 }, { k: 'meal', m: null, q: 0, n: 2 }] }], envoy: null, nextEnvoy: -1, paidGutterkin: -1 };
  // save with the full rows, load and convert on the trimmed registry
  const bytes = saveBlobSync(s);
  installContent({ reg: TRIM });
  try {
    const t = loadBlobSync(bytes);
    assert.equal(retireItems(t), true);
    noRetired(t);
    assert.equal(stacks(t, 'book'), books0 + 1);
    const book = t.items.find((it) => it && it.k === 'book' && it.name === 'The Long Year');
    assert.ok(book && book.q === 3, 'the book keeps its name and quality');
    assert.equal(stacks(t, 'candle'), candles0 + 17);
    assert.equal(stacks(t, 'coins'), coins0 + 64, 'a shell-inlay casket: 640 tenths = 64 coins');
    assert.ok(t.items.some((it) => it && it.k === 'coins' && it.f), 'forbidden stays forbidden');
    assert.deepEqual({ k: t.col[0].job.carry.k, n: t.col[0].job.carry.n }, { k: 'coins', n: 25 });
    assert.deepEqual(t.bld[ch.id].bills.map((b) => [b.recipe, b.mode, b.n]), [['pour_wax_candles', 'until', 4], ['dip_candles', 'until', 3]]);
    const z = t.zones.find((q) => q.id === 900);
    assert.deepEqual(z.filter.k, ['book']); assert.deepEqual(z.filter.xk, []);
    assert.deepEqual(t.colony.trade.visits[0].stock.map((e) => [e.k, e.n]), [['book', 1], ['meal', 2]]);
    assert.equal(checkItems(t), null);
    assert.deepEqual(checkState(t), []);
    assert.equal(retireItems(t), false, 'idempotent');
    step(t, 600);   // an hour on the converted hold
    noRetired(t);
  } finally { installContent(); }
});

test('the loader row runs only with the flag on (overrides), and a clean hold is untouched', () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'ITM-2', name: 'Clean' });
  assert.deepEqual(runSubMigrations(s).filter((id) => id === 'items.retire'), []);
  assert.equal(retireItems(s), false);
});

test('every save fixture loads and converts on the trimmed registry with no error', async () => {
  const names = readdirSync(FIX).filter((f) => f.endsWith('.ecsave')).sort();
  assert.ok(names.length >= 20);
  let converted = 0;
  for (const f of names) {
    installSim({ stage: '2', reset: true });
    installContent({ reg: TRIM });
    try {
      const s = await loadBlob(new Uint8Array(readFileSync(new URL(f, FIX))));
      const ids = runSubMigrations(s, { flags: { RETIRE_ITEMS: true } });
      if (ids.includes('items.retire')) converted++;
      noRetired(s);
      assert.equal(checkItems(s), null, f);
      assert.equal(retireItems(s), false, `${f}: idempotent`);
    } finally { installContent(); }
  }
  assert.ok(converted >= 2, `${converted} fixtures carried retired goods (day120, siege, tavern hold tapers)`);
});
