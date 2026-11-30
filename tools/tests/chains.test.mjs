// Stage W6.2a (EMBERCROWN-WORLD.md 12.8; 5 P2 rows 12-13): the world's materials and four workshop chains (the dyer, the
// apiary, the chandler and the soapworks). W6.2b adds the papermill, saltworks, cooper and instrument maker to CHAINS.
// Oracle: every chain is reachable from a biome's raw goods; the bot makes one item of each chain by day 120.
// Plus: the rows exist and validate, no new kind sits in a leaf a trader sells (a hold without the workshops rolls the
// same trader stock: the legacy-hash rule), and in a real colony each chain makes its first goods within days.
// The day-120 bot run takes a few minutes; CHAINS_QUICK=1 skips it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT, validateContent } from '../../js/data/index.js';
import { BIOME_FLORA } from '../../js/data/plants.js';
import { BIOME_FAUNA } from '../../js/data/animals.js';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';

const W62A_MATERIALS = ['chalk', 'gneiss', 'obsidian', 'jade', 'pearl', 'salt', 'birch', 'yew', 'felt', 'wax', 'paper', 'dye'];
/** bench -> the chain's own products (new kinds, or an existing kind in a new material: [k, m]). */
const CHAINS = {
  dyer: [['bluedye'], ['reddye'], ['yellowdye'], ['browndye'], ['cloth', 'dye'], ['cloth', 'felt']],
  apiary: [['hiveframe'], ['honeycomb'], ['waxtablet']],
  chandler: [['rushlight'], ['taper'], ['scentcandle'], ['handlamp'], ['figurine', 'wax']],
  soapworks: [['potash'], ['herbsoap']],
};
const W62A_ITEMS = ['woad', 'madder', 'bluedye', 'reddye', 'yellowdye', 'browndye', 'hiveframe', 'honeycomb', 'honeycake', 'waxtablet',
  'rushlight', 'taper', 'scentcandle', 'handlamp', 'potash', 'herbsoap'];
const C = CONTENT;
const cats = (k) => { const out = []; for (let c = (C.get('item', k) || {}).cat; c; c = (C.get('itemCat', c) || {}).parent) out.push(c); return out; };

test('W6.2a rows: 12 materials, 16 items, the four workshops with their recipes, all valid', () => {
  const v = validateContent();
  const mine = v.errors.filter((e) => /materials\.js|items\.js|recipes\.js|workshops\.js/.test(e));
  assert.deepEqual(mine, [], 'no errors in the W6.2a files');
  for (const m of W62A_MATERIALS) assert.ok(C.get('material', m), `material ${m}`);
  for (const k of W62A_ITEMS) assert.ok(C.get('item', k), `item ${k}`);
  let n = 0;
  for (const b of Object.keys(CHAINS)) {
    const d = C.get('structure', b);
    assert.ok(d && d.workbench && d.cat === 'workshops', `workshop ${b}`);
    const rs = C.all('recipe').filter((r) => r.bench.includes(b));
    assert.ok(rs.length >= 4, `${b} has ${rs.length} recipes`);
    n += rs.length;
    for (const a of d.workbench.autoBills || []) assert.ok(C.get('recipe', a.recipe).bench.includes(b), `${b} auto-bill ${a.recipe} is its own`);
  }
  assert.ok(n >= 26, `${n} recipes on the four benches`);
  // every new kind has a maker or a raw source (woad and madder are field crops)
  for (const k of W62A_ITEMS) {
    const made = C.all('recipe').some((r) => r.out.some((o) => o.k === k));
    assert.ok(made || cats(k).includes('raw'), `${k} is made or raw`);
  }
});

test('W6.2a legacy guard: no new kind sits in a category any trader sells', () => {
  for (const t of C.all('trader')) for (const k of W62A_ITEMS) {
    assert.ok(!cats(k).some((c) => (t.sells || []).includes(c)), `${t.id} would roll ${k} into its stock`);
  }
});

// ---- reachability: a biome's raw goods, then every recipe whose inputs are reachable, to a fixed point ----------
const MINED = ['wood', 'stone', 'ore', 'coal', 'clay', 'sand', 'gem'];     // every region hold has rock, veins and trees
function rawOf(biome) {
  const have = new Set(MINED);
  const plants = new Set(BIOME_FLORA[biome] ? BIOME_FLORA[biome].own : []);
  for (const p of C.all('plant')) if (p.sow && !p.underground && !p.dark) plants.add(p.id);   // sown in fields and gardens
  for (const id of plants) { const p = C.get('plant', id); if (p) for (const k of Object.keys(p.yield || {})) have.add(k); }
  const fauna = BIOME_FAUNA[biome] ? [...BIOME_FAUNA[biome].own, ...BIOME_FAUNA[biome].wild.map((w) => w[0])] : [];
  for (const id of fauna) {
    const a = C.get('animal', id); if (!a) continue;
    have.add('carcass');                                                     // hunted or slaughtered: the butcher's table
    for (const p of a.products || []) have.add(p.k);
    for (const k of Object.keys(a.butcher || {})) have.add(k);
  }
  return have;
}
function reach(biome) {
  const have = rawOf(biome), mats = new Set();
  const ok = (i) => (i.k ? have.has(i.k) && (!i.mat || mats.has(`${i.k}:${i.mat}`)) : [...have].some((k) => cats(k).includes(i.cat)));
  let grew = true, fired = new Set();
  while (grew) {
    grew = false;
    for (const r of C.all('recipe')) {
      if (fired.has(r.id) || !r.in.every(ok)) continue;
      fired.add(r.id); grew = true;
      for (const o of r.out) { have.add(o.k); if (o.mat) mats.add(`${o.k}:${o.mat}`); }
    }
  }
  return { have, mats, fired };
}
const made = (R, [k, m]) => (m ? R.mats.has(`${k}:${m}`) || (k === 'figurine' && R.fired.has('mould_wax_figurine')) : R.have.has(k));

test('W6.2a oracle: every chain is reachable from a biome\'s raw goods (each biome reaches every chain)', () => {
  const ids = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);
  assert.equal(ids.length, 12);
  const missing = [];
  for (const b of ids) {
    const R = reach(b);
    for (const [bench, prods] of Object.entries(CHAINS)) {
      const got = prods.filter((p) => made(R, p));
      if (!got.length) missing.push(`${b}: no ${bench} product`);
    }
  }
  assert.deepEqual(missing, []);
});

test('W6.2a: every recipe of the four benches fires in some biome (woad and madder once their fields yield them)', (t) => {
  const all = new Set();
  for (const b of REALM_BIOMES.filter((x) => x.embark)) for (const id of reach(b.id).fired) all.add(id);
  const woadYields = C.all('plant').some((p) => p.yield && p.yield.woad);
  const dead = C.all('recipe').filter((r) => r.bench.some((b) => CHAINS[b]) && !all.has(r.id)).map((r) => r.id);
  const pending = woadYields ? [] : ['steep_woad', 'steep_madder'];
  assert.deepEqual(dead.filter((id) => !pending.includes(id)), [], 'unreachable recipes');
  if (pending.length) t.diagnostic('woad and madder fields still yield herbs (plants.js request): steep_woad and steep_madder wait for it');
});

// ---- a real colony: the four workshops built, wood and herbs at hand ------------------------------------------------
async function sim() {
  const [{ installSim, foundColony, findSite }, { step }, { applyCommand }, { addBuilding }, { completeBuilding }, I, { research }, { stateHash }] = await Promise.all([
    import('../../js/game/core/setup.js'), import('../../js/game/core/sim.js'), import('../../js/game/core/commands.js'), import('../../js/game/core/apply.js'),
    import('../../js/game/work/construct.js'), import('../../js/game/work/items.js'), import('../../js/game/colony/index.js'), import('../../js/game/core/state.js')]);
  return { installSim, foundColony, findSite, step, applyCommand, addBuilding, completeBuilding, I, research, stateHash };
}
async function chainScene(seed, hours) {
  const X = await sim();
  const { TICKS_PER_HOUR } = await import('../../js/game/core/time.js');
  X.installSim({ stage: '2', reset: true, checks: true });
  const s = X.foundColony({ seed, name: 'Chain Hold' });
  for (const tch of ['weaving', 'husbandry', 'herbalism', 'lanterns']) X.research.learn(s, tch);
  const hb = s.bld[s.colony.hearth.id];
  const benches = {};
  let dx = -10;
  for (const id of Object.keys(CHAINS)) {
    const d = C.get('structure', id), at = X.findSite(s, hb.x + dx, hb.y + 6, d.size[0], d.size[1], 1);
    const b = X.addBuilding(s, id, at[0], at[1], 0, null);
    X.completeBuilding(s, b);
    benches[id] = b; dx += 5;
  }
  const bill = (b, recipe, n) => assert.ok(X.applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe, mode: 'until', n } }).ok, recipe);
  bill(benches.dyer, 'steep_heather', 4); bill(benches.soapworks, 'leach_lye', 6); bill(benches.soapworks, 'boil_soapwort', 4);
  bill(benches.chandler, 'roll_tapers', 4);
  const at = X.findSite(s, hb.x + 2, hb.y - 6, 3, 1, 0);
  X.I.spawn(s, 'wood', 'pine', 0, 75, at[0], at[1]); X.I.spawn(s, 'wood', 'pine', 0, 75, at[0] + 1, at[1]); X.I.spawn(s, 'herbs', null, 0, 40, at[0] + 2, at[1]);
  const first = {};
  for (let h = 0; h < hours; h++) {
    X.step(s, TICKS_PER_HOUR);
    for (const [bench, prods] of Object.entries(CHAINS)) {
      if (first[bench] !== undefined) continue;
      if (s.items.some((it) => it && prods.some(([k, m]) => it.k === k && (!m || it.m === m)))) first[bench] = h + 1;
    }
  }
  return { s, first, hash: X.stateHash(s), wax: s.items.filter((it) => it && it.k === 'beeswax').reduce((a, it) => a + it.n, 0) };
}

test('W6.2a: in a real colony each chain makes its first goods from wood and herbs within 6 days, deterministically', async () => {
  const a = await chainScene('W62A-CHAINS', 6 * 24);
  for (const bench of Object.keys(CHAINS)) assert.ok(a.first[bench] !== undefined, `${bench}: no product in 6 days (${JSON.stringify(a.first)})`);
  assert.ok(a.s.items.some((it) => it && it.k === 'honeycomb') || a.wax > 0, 'the frames came back from the hives');
  const b = await chainScene('W62A-CHAINS', 6 * 24);
  assert.equal(b.hash, a.hash, 'same seed, same hold');
  console.log(`# first products (game hours): ${JSON.stringify(a.first)}; beeswax ${a.wax}`);
});

// ---- the bot oracle: bot v4 builds the four workshops once it has their research (as J's policy does), day 120 -----
test('W6.2a oracle: the bot makes one item of each chain by day 120', { skip: process.env.CHAINS_QUICK ? 'CHAINS_QUICK' : false, timeout: 1800000 }, async () => {
  globalThis.location = globalThis.location || { search: '?peoples=1' };
  const [{ runBot4 }, { applyCommand }, { hasTech }, G] = await Promise.all([import('../lib/bot4.mjs'), import('../../js/game/core/commands.js'),
    import('../../js/game/colony/research.js'), import('../../js/game/core/grid.js')]);
  const placed = {}, first = {}, billed = new Set();
  const free = (s, x0, y0, z, w, h) => {
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) {
      if (!G.inB(x, y)) return false;
      const i = G.idx(x, y, z), t = s.L.terrain[i];
      if (!G.TER_BUILDABLE[t] || G.TER_WATER[t] || s.rt.occ[i] >= 0 || s.L.zone[i] || s.rt.itemAt[i] >= 0) return false;
    }
    return true;
  };
  const NEED = { dyer: 'weaving', apiary: 'husbandry', chandler: 'herbalism', soapworks: 'herbalism' };
  const EXTRA = { dyer: [['steep_heather', 4]], soapworks: [['leach_lye', 6], ['boil_soapwort', 4]], chandler: [['roll_tapers', 4]] };
  const onDay = (s, d) => {
    for (const [bench, prods] of Object.entries(CHAINS)) {
      if (first[bench] === undefined && s.items.some((it) => it && prods.some(([k, m]) => it.k === k && (!m || it.m === m)))) first[bench] = d;
    }
    if (d < 10) return;
    const hb = s.bld[s.colony.hearth.id];
    for (const [id, tch] of Object.entries(NEED)) {
      const b = placed[id] !== undefined ? s.bld[placed[id]] : null;
      if (b && b.st === 'done' && !billed.has(id)) { billed.add(id); for (const [r, n] of EXTRA[id] || []) applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe: r, mode: 'until', n } }); }
      if (placed[id] !== undefined || !hasTech(s, tch)) continue;
      const [w, h] = C.get('structure', id).size;
      search: for (const z of [hb.z | 0]) for (let r = 4; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !free(s, hb.x + dx, hb.y + dy, z, w, h)) continue;
        const n0 = s.bld.length, res = applyCommand(s, { t: 'place', def: id, x: hb.x + dx, y: hb.y + dy, z, rot: 0 });
        if (res.ok) { placed[id] = s.bld.length > n0 ? s.bld[s.bld.length - 1].id : -1; break search; }
      }
    }
  };
  const r = await runBot4({ seed: 1, days: 120, onDay });
  console.log(`# bot v4 seed 1: workshops ${JSON.stringify(placed)}; first chain goods on day ${JSON.stringify(first)}; alive ${r.metrics.colonists.alive}`);
  for (const bench of Object.keys(CHAINS)) assert.ok(first[bench] !== undefined && first[bench] <= 120, `${bench}: no product by day 120`);
});
