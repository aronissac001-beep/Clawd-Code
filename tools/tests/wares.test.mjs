// The wares expansion (the ITEMS track): js/data/items.js WARE_ITEMS, js/data/recipes.js WARE_RECIPES, the bone carver, the still
// and the toymaker (structures/workshops.js), six placed decor pieces (structures/civic.js) and their art (js/engine/art/items2.js).
// Oracle: every new item is made from a region's raw goods (the chains test's reach, to a fixed point over every recipe) and has
// a use (worn, wielded, placed, eaten, drunk, traded, a medicine or an input); every row is gated on WARES, so a closed gate
// leaves every registry list as it was; every item has its own art that draws. Plus a real colony: the three new benches make
// their first goods from stock, deterministically.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT, validateContent, ENTRIES as DATA_ENTRIES } from '../../js/data/index.js';
import { buildRegistry } from '../../js/data/schema.js';
import { WARE_ITEMS, INSTRUMENT_KINDS } from '../../js/data/items.js';
import { WARE_RECIPES } from '../../js/data/recipes.js';
import { BIOME_FLORA } from '../../js/data/plants.js';
import { BIOME_FAUNA } from '../../js/data/animals.js';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';
import { ART } from '../../js/engine/art/keys.js';
import { WARE_PARTS, WARE_STRUCTS, WARE_ITEM_KEYS } from '../../js/engine/art/items2.js';
import { RAMP } from '../../js/engine/art/palette.js';

const C = CONTENT;
const NEW_BENCHES = ['bonecarver', 'distillery', 'toymaker'];
const DECOR = ['fountain', 'displaycase', 'rug', 'gamingtable', 'bust', 'obelisk'];
const ids = WARE_ITEMS.map((d) => d.id);
const cats = (k) => { const out = []; for (let c = (C.get('item', k) || {}).cat; c; c = (C.get('itemCat', c) || {}).parent) out.push(c); return out; };

test('wares rows: 120+ items and 80+ recipes, all valid, gated on WARES, valued, with text', () => {
  const v = validateContent();
  assert.deepEqual(v.errors, [], 'validate-data reports no errors');
  assert.ok(WARE_ITEMS.length >= 120, `${WARE_ITEMS.length} items`);
  assert.ok(WARE_RECIPES.length >= 80, `${WARE_RECIPES.length} recipes`);
  for (const d of WARE_ITEMS) {
    assert.equal(d.gate, 'WARES', d.id);
    assert.ok(C.get('item', d.id) === d || C.get('item', d.id).id === d.id, `${d.id} is registered`);
    assert.ok(d.value > 0, `${d.id} has a value`);
    assert.ok(d.text && d.text.length >= 12, `${d.id} has a line of text`);
  }
  for (const r of WARE_RECIPES) assert.equal(r.gate, 'WARES', r.id);
  for (const b of NEW_BENCHES) {
    const d = C.get('structure', b);
    assert.ok(d && d.workbench && d.gate === 'WARES', b);
    assert.ok(C.all('recipe').filter((r) => r.bench.includes(b)).length >= 4, `${b} has its recipes`);
  }
  // the instruments are counted by festivals; the chains test lists them on the luthier
  for (const k of ['lute', 'handbells', 'zither', 'ocarina', 'wardrum', 'glasschimes']) assert.ok(INSTRUMENT_KINDS.includes(k), k);
});

test('wares quality: every one-of-a-kind ware (stack 1) is made by a quality roll; each weapon, armour and tool takes its metal', () => {
  for (const d of WARE_ITEMS) {
    const makers = WARE_RECIPES.filter((r) => r.out.some((o) => o.k === d.id));
    assert.ok(makers.length, `${d.id} has a maker`);
    if (d.stack === 1) assert.ok(makers.some((r) => r.quality), `${d.id}: a quality-bearing maker`);
    if ((d.cat === 'weapons' || d.cat === 'armour' || d.cat === 'tools') && [].concat(d.mat || []).includes('metal')) {
      assert.ok(makers.some((r) => r.out.some((o) => o.k === d.id && o.matFrom !== undefined && r.in[o.matFrom].cat === 'ingots')), `${d.id}: comes in every metal`);
    }
  }
});

// ---- reachability (as tools/tests/chains.test.mjs): a biome's raw goods, then every recipe whose inputs are reachable ----
const MINED = ['wood', 'stone', 'ore', 'coal', 'clay', 'sand', 'gem'];
function rawOf(biome) {
  const have = new Set(MINED);
  const plants = new Set(BIOME_FLORA[biome] ? BIOME_FLORA[biome].own : []);
  // sown in fields and gardens, and (unlike the chains test) the cave crops too: every z-level hold digs its own dark farm plots
  for (const p of C.all('plant')) if (p.sow) plants.add(p.id);
  for (const id of plants) { const p = C.get('plant', id); if (p) for (const k of Object.keys(p.yield || {})) have.add(k); }
  const fauna = BIOME_FAUNA[biome] ? [...BIOME_FAUNA[biome].own, ...BIOME_FAUNA[biome].wild.map((w) => w[0])] : [];
  for (const id of fauna) {
    const a = C.get('animal', id); if (!a) continue;
    have.add('carcass');
    for (const p of a.products || []) have.add(p.k);
    for (const k of Object.keys(a.butcher || {})) have.add(k);
  }
  // raw goods only a caravan brings (apples: no orchard plant yet) are raw goods too: a camp pedlar sells every raw food
  for (const d of C.all('item')) if (!d.gate && cats(d.id).some((c) => c === 'rawfood') && C.all('trader').some((t) => !t.gate && t.tier === 'camp' && (t.sells || []).some((c) => cats(d.id).includes(c)))) have.add(d.id);
  return have;
}
function reach(biome) {
  const have = rawOf(biome), mats = new Set();
  // a raw metal named by material (ingot:copper) comes from that ore, which every hold's veins carry
  const ok = (i) => (i.k ? have.has(i.k) && (!i.mat || mats.has(`${i.k}:${i.mat}`) || (i.k === 'ingot' && have.has('ingot')) || (i.k === 'stone' && C.get('material', i.mat).group === 'stone') || C.get('material', i.mat).group === 'hide' && have.has('pelt'))
    : [...have].some((k) => cats(k).includes(i.cat)));
  let grew = true; const fired = new Set();
  while (grew) {
    grew = false;
    for (const r of C.all('recipe')) {
      if (fired.has(r.id) || !r.in.every(ok)) continue;
      fired.add(r.id); grew = true;
      for (const o of r.out) { have.add(o.k); if (o.mat) mats.add(`${o.k}:${o.mat}`); }
    }
  }
  return { have, fired };
}

test('wares oracle: every new item is reachable from a region\'s raw goods, and most biomes reach almost all of them', () => {
  const biomes = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);
  const all = new Set(), per = {};
  for (const b of biomes) { const R = reach(b); per[b] = ids.filter((k) => R.have.has(k)).length; for (const k of ids) if (R.have.has(k)) all.add(k); }
  assert.deepEqual(ids.filter((k) => !all.has(k)), [], 'unreachable wares');
  const firedAll = new Set(); for (const b of biomes) for (const id of reach(b).fired) firedAll.add(id);
  assert.deepEqual(WARE_RECIPES.filter((r) => !firedAll.has(r.id)).map((r) => r.id), [], 'recipes no biome can run');
  for (const b of biomes) assert.ok(per[b] >= ids.length * 0.85, `${b} reaches ${per[b]} of ${ids.length}`);
});

test('wares uses: every new item is worn, wielded, placed, eaten, drunk, a medicine, traded or an input', () => {
  const inputs = new Set(C.all('recipe').flatMap((r) => r.in.filter((i) => i.k).map((i) => i.k)));
  const inputCats = new Set(C.all('recipe').flatMap((r) => r.in.filter((i) => i.cat).map((i) => i.cat)));
  const placed = new Set(C.all('structure').filter((s) => s.kind === 'furniture').map((s) => s.item || s.id));
  const traders = C.every('trader');
  const traded = (k) => traders.some((t) => [...(t.sells || []), ...(t.buys || [])].some((c) => cats(k).includes(c)));
  const why = {};
  for (const d of WARE_ITEMS) {
    const u = d.weapon ? 'wielded' : d.slot ? 'worn' : (d.tags || []).includes('installable') && placed.has(d.id) ? 'placed'
      : d.food ? (d.food.kind === 'drink' ? 'drunk' : 'eaten') : d.med ? 'medicine' : inputs.has(d.id) || cats(d.id).some((c) => inputCats.has(c)) ? 'input'
        : traded(d.id) ? 'traded' : null;
    assert.ok(u, `${d.id} has a use`);
    why[u] = (why[u] || 0) + 1;
  }
  for (const k of DECOR) assert.ok(placed.has(k) && C.get('structure', k).gate === 'WARES', `${k} installs`);
  // caravans: every finished ware (not a component) is a kind some caravan sells or buys
  for (const d of WARE_ITEMS) if (!['parts', 'blocks', 'furniture'].includes(d.cat) && d.id !== 'ciderwort') assert.ok(traded(d.id), `${d.id} is in some caravan's trade`);
  assert.ok(Object.keys(why).length >= 7, JSON.stringify(why));
});

test('wares gate: with WARES closed every registry list is the list without the wares (old holds roll the same caravans)', () => {
  const shut = buildRegistry(DATA_ENTRIES, { flags: { ...Object.fromEntries(['PEOPLES2', 'PEOPLES3', 'TAVERN', 'CITYTYPE', 'POWER', 'GEARWORK', 'PACTS', 'DISTRICTS'].map((g) => [g, true])), WARES: false } });
  const open = buildRegistry(DATA_ENTRIES, { flags: { ...Object.fromEntries(['PEOPLES2', 'PEOPLES3', 'TAVERN', 'CITYTYPE', 'POWER', 'GEARWORK', 'PACTS', 'DISTRICTS'].map((g) => [g, true])), WARES: true } });
  for (const kind of ['item', 'recipe', 'structure']) {
    const a = shut.all(kind).map((d) => d.id), b = open.all(kind).map((d) => d.id);
    assert.ok(a.every((id) => !(open.get(kind, id).gate === 'WARES')), `${kind}: nothing gated stays in the closed list`);
    assert.deepEqual(b.filter((id) => open.get(kind, id).gate !== 'WARES'), a, `${kind}: the open list only appends wares`);
  }
  assert.equal(shut.all('item').length + WARE_ITEMS.length, open.all('item').length);
  assert.ok(shut.get('item', 'lute') && shut.gated('item', 'lute'), 'a closed gate still indexes the rows (old saves load)');
});

// ---- art: a recording pixel surface (no canvas in Node) ----------------------------------------------------------
function recorder() {
  const hits = new Map(); let n = 0;
  const put = (x, y, c) => { n++; hits.set(`${Math.round(x)},${Math.round(y)}`, c || ''); };
  const area = (x, y, w, h, c) => { for (let j = 0; j < Math.max(1, Math.round(h)); j++) for (let i = 0; i < Math.max(1, Math.round(w)); i++) put(x + i, y + j, c); };
  const p = { px: put, rect: area, hl: (x, y, w, c) => area(x, y, w, 1, c), vl: (x, y, h, c) => area(x, y, 1, h, c),
    line: (a, b, c, d, col) => { const k = Math.max(Math.abs(c - a), Math.abs(d - b), 1); for (let i = 0; i <= k; i++) put(a + ((c - a) * i) / k, b + ((d - b) * i) / k, col); },
    ellipse: (cx, cy, rx, ry, c) => area(cx - rx, cy - ry, rx * 2, ry * 2, c), disc: (cx, cy, r, c) => area(cx - r, cy - r, r * 2, r * 2, c), ring: (cx, cy, r, c) => area(cx - r, cy - r, r * 2, r * 2, c),
    dither: (x, y, w, h, c) => area(x, y, w, h, c), box: (x, y, w, h, r) => area(x, y, w, h, r && r[1]), shadow: () => {} };
  return { p, hits, count: () => n };
}
test('wares art: every item and structure has its own registered key and draws inside its cell; items look different', () => {
  assert.deepEqual([...WARE_ITEM_KEYS].sort(), [...ids].sort());
  const seen = new Map();
  for (const k of ids) {
    const d = C.get('item', k);
    assert.equal(d.art, `item.${k}`, k);
    assert.equal(ART[`item.${k}`].base, 'ware', k);
    for (const mat of [null, 'iron', 'gold']) {
      const R = recorder();
      WARE_PARTS.ware(R.p, { key: `item.${k}`, mat, r: mat === 'gold' ? RAMP.gold : RAMP.iron, n: 0, W: 16, H: 16 });
      assert.ok(R.hits.size >= 12, `${k} draws (${R.hits.size} px)`);
      for (const h of R.hits.keys()) { const [x, y] = h.split(',').map(Number); assert.ok(x >= -1 && x <= 16 && y >= -1 && y <= 16, `${k} stays in its cell (${h})`); }
      if (mat === null) { const sig = [...R.hits].map(([q, c]) => q + c).sort().join(';'); assert.ok(!seen.has(sig), `${k} draws the same as ${seen.get(sig)}`); seen.set(sig, k); }
    }
  }
  for (const [id, base, , w, h] of WARE_STRUCTS) {
    assert.equal(ART[`struct.${id}`].base, base);
    const R = recorder();
    WARE_PARTS[base](R.p, { key: `struct.${id}`, W: w * 16, H: h * 16, r: RAMP.granite, mat: null });
    assert.ok(R.hits.size >= 40, `${id} draws`);
    for (const hh of R.hits.keys()) { const [x, y] = hh.split(',').map(Number); assert.ok(x >= -2 && x <= w * 16 + 1 && y >= -20 && y <= h * 16 + 1, `${id} stays in its footprint and top (${hh})`); }
  }
});

// ---- a real colony: the three new benches make their first goods ------------------------------------------------
async function benchScene(seed, hours) {
  const [{ installSim, foundColony, findSite }, { step }, { applyCommand }, { addBuilding }, { completeBuilding }, I, { research }, { stateHash }, { TICKS_PER_HOUR }, { centrePlaza }] = await Promise.all([
    import('../../js/game/core/setup.js'), import('../../js/game/core/sim.js'), import('../../js/game/core/commands.js'), import('../../js/game/core/apply.js'),
    import('../../js/game/work/construct.js'), import('../../js/game/work/items.js'), import('../../js/game/colony/index.js'), import('../../js/game/core/state.js'),
    import('../../js/game/core/time.js'), import('../../js/game/colony/centre.js')]);
  installSim({ stage: '2', reset: true, checks: true });
  const s = foundColony({ seed, name: 'Wares Hold' });
  for (const t of ['carpentry', 'brewing', 'cooking']) research.grantTech(s, t);
  const hb = centrePlaza(s), benches = {};
  let dx = -8;
  for (const id of NEW_BENCHES) {
    const d = C.get('structure', id), at = findSite(s, hb.x + dx, hb.y + 6, d.size[0], d.size[1], 1);
    const b = addBuilding(s, id, at[0], at[1], 0, null); completeBuilding(s, b); benches[id] = b; dx += 5;
  }
  const bill = (b, recipe, n) => assert.ok(applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe, mode: 'count', n } }).ok, recipe);
  bill(benches.distillery, 'still_grainspirit', 1);
  bill(benches.bonecarver, 'carve_bonering', 1);   // v0.9.7: carve_dice retired (RETIRE_ITEMS); the ring needs bone splinters too
  for (const hand of s.col.filter(Boolean)) for (const w of ['art', 'cook', 'craft']) applyCommand(s, { t: 'prio', colId: hand.id, work: w, p: 1 });
  const at = findSite(s, hb.x + 2, hb.y - 6, 4, 1, 0);
  I.spawn(s, 'wood', 'pine', 0, 40, at[0], at[1]); I.spawn(s, 'bone', null, 0, 20, at[0] + 1, at[1]); I.spawn(s, 'ale', null, 0, 8, at[0] + 2, at[1]); I.spawn(s, 'charcoal', null, 0, 6, at[0] + 3, at[1]);
  const want = { toymaker: 'spintop', bonecarver: 'bonesplinters', distillery: 'grainspirit' }, first = {};
  for (let h = 0; h < hours && Object.keys(first).length < 3; h++) {
    step(s, TICKS_PER_HOUR);
    for (const [b, k] of Object.entries(want)) if (first[b] === undefined && s.items.some((it) => it && it.k === k)) first[b] = h + 1;
  }
  return { first, hash: stateHash(s) };
}
test('wares in a real colony: the toymaker, the bone carver and the still make their first goods within 4 days, deterministically', async () => {
  const a = await benchScene(7, 96);
  assert.deepEqual(Object.keys(a.first).sort(), ['bonecarver', 'distillery', 'toymaker'], JSON.stringify(a.first));
  const b = await benchScene(7, 96);
  assert.deepEqual(b.first, a.first); assert.equal(b.hash, a.hash);
});
