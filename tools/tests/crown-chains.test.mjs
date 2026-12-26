// Stage C4.5 (EMBERCROWN-CITY.md 12.5, 8.2, 8.3): metallurgy and lime. The crucible furnace and the lime kiln work
// their recipes from raw goods, and a mortared wall stands half again as strong as a plain wall of the same stone.
// Oracle: each chain reachable from raw goods (every embark biome, and in a real colony within days); mortared
// wall hp +50 %; deterministic. Art (0 undrawn keys) is checked by node tools/render-check.mjs --scene=art and below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT as C } from '../../js/data/index.js';
import { REALM_BIOMES } from '../../js/data/realm/biomes.js';
import { GEN3 } from '../../js/data/worldgen.js';
import { skillIndex } from '../../js/game/people/skills.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const cats = (k) => { const out = []; for (let c = (C.get('item', k) || {}).cat; c; c = (C.get('itemCat', c) || {}).parent) out.push(c); return out; };
const CROWN = ['burn_lime', 'burn_lime_chalk', 'make_cruciblesteel'];

test('C4.5 rows: the lime kiln and the crucible furnace are workbenches for their recipes; the mortared wall is a wall', () => {
  for (const [bench, ids] of [['limekiln', ['burn_lime', 'burn_lime_chalk']], ['cruciblefurnace', ['make_cruciblesteel']]]) {
    const d = C.get('structure', bench);
    assert.ok(d && d.workbench, bench);
    for (const id of ids) assert.ok(C.get('recipe', id).bench.includes(bench), id);
  }
  const m = C.get('structure', 'mortarwall'), w = C.get('structure', 'wall');
  assert.ok(m.flags.includes('wall') && m.flags.includes('support'));
  assert.equal(m.hp * 100, w.hp * 150, 'mortared wall hp = 1.5 x plain wall');
  assert.ok(C.get('material', 'cruciblesteel').hp > C.get('material', 'steel').hp, 'crucible steel above steel');
});

// reachability from mined goods, with the stone materials every hold's outer band carries
test('C4.5 oracle: each chain is reachable from raw goods (quicklime from the outer band, crucible steel from ore)', () => {
  const outer = GEN3.stone.outer.stones;
  assert.ok(outer.includes('limestone'), 'every hold has limestone in its outer band');
  const have = new Set(['wood', 'stone', 'ore', 'coal', 'clay', 'sand', 'gem']);
  const mats = new Set(outer.map((m) => `stone:${m}`));
  for (const o of C.all('material').filter((x) => x.group === 'metal')) mats.add(`ore:${o.id}`);
  for (const r of C.all('recipe')) for (const i of r.in) if (i.k === 'ore' && i.mat) mats.add(`ore:${i.mat}`);
  const ok = (i) => (i.k ? have.has(i.k) && (!i.mat || mats.has(`${i.k}:${i.mat}`)) : [...have].some((k) => cats(k).includes(i.cat)));
  const fired = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const r of C.all('recipe')) {
      if (fired.has(r.id) || !r.in.every(ok)) continue;
      fired.add(r.id); grew = true;
      for (const o of r.out) { have.add(o.k); const m = o.mat || (o.matFrom !== undefined && r.in[o.matFrom] ? r.in[o.matFrom].mat : null); if (m) mats.add(`${o.k}:${m}`); }
    }
  }
  assert.ok(fired.has('burn_lime'), 'quicklime');
  assert.ok(fired.has('make_cruciblesteel'), 'crucible steel');
  assert.ok(mats.has('ingot:cruciblesteel'));
  const mw = C.get('structure', 'mortarwall');
  for (const k of Object.keys(mw.cost)) assert.ok(have.has(k.split(':')[0]), `mortared wall cost ${k}`);
  assert.ok(REALM_BIOMES.filter((b) => b.embark).length === 12);
});

async function sim() {
  const [{ installSim, foundColony, findSite }, { step }, { applyCommand }, { addBuilding }, { completeBuilding }, I, { research }, { stateHash }, { TICKS_PER_HOUR }] = await Promise.all([
    import('../../js/game/core/setup.js'), import('../../js/game/core/sim.js'), import('../../js/game/core/commands.js'), import('../../js/game/core/apply.js'),
    import('../../js/game/work/construct.js'), import('../../js/game/work/items.js'), import('../../js/game/colony/index.js'), import('../../js/game/core/state.js'),
    import('../../js/game/core/time.js')]);
  return { installSim, foundColony, findSite, step, applyCommand, addBuilding, completeBuilding, I, research, stateHash, TICKS_PER_HOUR };
}

async function crownScene(seed, hours) {
  const X = await sim();
  X.installSim({ stage: '2', reset: true, checks: true });
  const s = X.foundColony({ seed, name: 'Kiln Hold' });
  for (const t of ['lime', 'crucible']) X.research.grantTech(s, t);
  const hb = centrePlaza(s);
  const benches = {};
  let dx = -8;
  for (const id of ['limekiln', 'cruciblefurnace']) {
    const d = C.get('structure', id), at = X.findSite(s, hb.x + dx, hb.y + 6, d.size[0], d.size[1], 1);
    const b = X.addBuilding(s, id, at[0], at[1], 0, null);
    X.completeBuilding(s, b); benches[id] = b; dx += 6;
  }
  const bill = (b, recipe) => assert.ok(X.applyCommand(s, { t: 'bill', op: 'add', bId: b.id, bill: { recipe, mode: 'count', n: 1 } }).ok, recipe);
  bill(benches.limekiln, 'burn_lime'); bill(benches.cruciblefurnace, 'make_cruciblesteel');
  // the player gives the smiths the skill the furnace asks for (the founders are not masters yet)
  const smith = s.col.find((c) => c && !c.hp.dead);
  for (const c of s.col) if (c && !c.hp.dead) c.sk[skillIndex('smithing')][0] = Math.max(c.sk[skillIndex('smithing')][0], 12);
  const at = X.findSite(s, hb.x + 2, hb.y - 6, 5, 1, 0);
  X.I.spawn(s, 'stone', 'limestone', 0, 6, at[0], at[1]); X.I.spawn(s, 'charcoal', null, 0, 20, at[0] + 1, at[1]);
  X.I.spawn(s, 'ingot', 'steel', 0, 8, at[0] + 2, at[1]); X.I.spawn(s, 'clay', null, 0, 6, at[0] + 3, at[1]);
  X.I.spawn(s, 'wood', 'pine', 0, 30, at[0] + 4, at[1]);
  const first = {};
  for (let h = 0; h < hours; h++) {
    X.step(s, X.TICKS_PER_HOUR);
    if (first.lime === undefined && s.items.some((it) => it && it.k === 'lime')) first.lime = h + 1;
    if (first.crucible === undefined && s.items.some((it) => it && it.k === 'ingot' && it.m === 'cruciblesteel')) first.crucible = h + 1;
  }
  return { s, X, first, hash: X.stateHash(s), smith };
}

test('C4.5 oracle: in a real colony the lime kiln burns quicklime and the crucible furnace makes crucible steel within 4 days, deterministically', async () => {
  const a = await crownScene('C45-CROWN', 4 * 24);
  assert.ok(a.first.lime !== undefined, `no quicklime (${JSON.stringify(a.first)})`);
  assert.ok(a.first.crucible !== undefined, `no crucible steel (${JSON.stringify(a.first)})`);
  const b = await crownScene('C45-CROWN', 4 * 24);
  assert.equal(b.hash, a.hash, 'same seed, same hold');
  console.log(`# first products (game hours): ${JSON.stringify(a.first)}`);
});

test('C4.5 oracle: a mortared wall of a stone has 1.5 x the hp of a plain wall of the same stone', async () => {
  const X = await sim();
  X.installSim({ stage: '2', reset: true, checks: true });
  const s = X.foundColony({ seed: 'C45-WALL', name: 'Wall Hold' });
  const hb = centrePlaza(s);
  const out = [];
  for (const mat of ['granite', 'limestone', 'marble']) {
    const at = X.findSite(s, hb.x - 6 + out.length * 3, hb.y + 8, 2, 1, 1);
    const w = X.addBuilding(s, 'wall', at[0], at[1], 0, mat); X.completeBuilding(s, w);
    // a mortared wall takes the stone of its first delivered blocks (construct.js deliver), so it is that stone's wall
    const m = X.addBuilding(s, 'mortarwall', at[0] + 1, at[1], 0, null); m.mat = mat; X.completeBuilding(s, m);
    out.push([mat, w.hp, m.hp]);
    assert.equal(m.hp, Math.floor(w.hp * 1.5), `${mat}: wall ${w.hp}, mortared ${m.hp}`);
  }
  console.log(`# wall hp vs mortared: ${JSON.stringify(out)}`);
});

test('C4.5 art: 0 undrawn keys - every C4.1 structure draws its own kit key (struct.<id>), every kit part has a drawer', async () => {
  const K = await import('../../js/engine/art/keys.js');
  const I = await import('../../js/engine/art/index.js');
  const K2 = await import('../../js/engine/art/kit2.js');
  assert.deepEqual(I.missingParts(), []);
  const crown = new Set(['crucible', 'lime', 'aqueducts', 'irrigation', 'sanitation', 'coinage', 'lawcodes', 'guildcharters']);
  // (C5.6: the C5.1 signature rows on Crown techs, open once CITYTYPE is on, draw their own art rows, not C4.1 kit keys;
  // C6.1's PACTS rows, the envoy's seat, draw a generic art key)
  const defs = C.all('structure').filter((d) => crown.has(d.tech) && d.kind !== 'zone' && !(d.tags || []).includes('sig') && d.gate !== 'PACTS');
  assert.ok(defs.length >= 16, `${defs.length} Crown structures`);
  const undrawn = defs.filter((d) => { const m = K.artMeta('struct.' + d.id); return !m || m.kind !== 'struct' || !I.ALL_PARTS[m.base]; }).map((d) => d.id);
  assert.deepEqual(undrawn, []);
  for (const [id, base] of K2.CROWN_ARTS) assert.equal(K.artMeta('struct.' + id).base, base, id);
  assert.equal(K.artMeta('struct.mortarwall').tint, 'mat', 'the mortared wall takes its stone colour');
});
