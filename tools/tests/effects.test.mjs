// v0.11.2: tools, heavy armour, quick and slow folk, roads, beds, helper buildings, weapons and quirks do what their
// texts say. Found by reading: 40 modifier keys on some 90 rows were read by no rule (every tool, for one).
// Oracle: the rows' own texts and numbers (js/data/items.js, structures, traits, ancestries) and js/data/effects.js; each
// case is done twice, with the thing and without it. tools/validate-data.mjs refuses a row whose key no rule reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { SKILL_IDS, WORK_IDS } from '../../js/game/core/schema.js';
import { W, H, PLANE, TER, ROOF, idx } from '../../js/game/core/grid.js';
import { CONTENT } from '../../js/data/index.js';
import { STONES } from '../../js/data/worldgen.js';
import { keyTile } from '../../js/game/work/jobs.js';
import { workSpeed } from '../../js/game/people/skills.js';
import { tendQuality } from '../../js/game/people/health.js';
import { thresholds } from '../../js/game/people/breaks.js';
import { surroundings } from '../../js/game/people/surround.js';
import { setWeather } from '../../js/game/world/weather.js';
import { coverAt } from '../../js/game/defence/towers.js';
import { rebuildAidIndex } from '../../js/game/work/windex.js';
import { saveBlobSync, restore } from '../../js/game/save/colonysave.js';
import { decodeBlobSync } from '../../js/game/save/codec.js';
import { spawn } from '../../js/game/work/items.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { TOOL_AT } from '../../js/data/effects.js';
import { lendTools, toolSystem, toolsOf, workEffectPct, moveEffectPct, restPct, stepUp, harvestMore, againstPct, parryPct } from '../../js/game/people/effects.js';

function hold(seed = 'effects') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Tool Hold' });
  s.st.queue.length = 0;
  for (const c of s.col) { c.perks = []; c.traits = []; c.anc = 'human'; if (c.gear) c.gear.slots = {}; }
  return s;
}
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m}: ${a} is not ${b}`);
const lvl = (c, sk, n) => { c.sk[SKILL_IDS.indexOf(sk)][0] = n; };
const at = (c) => idx((c.x / 32) | 0, (c.y / 32) | 0, c.z | 0);
/** A finished building beside or under a colonist, straight into the records (its index too). */
function put(s, def, x, y, z) {
  const b = { id: s.bld.length, def, x, y, z, rot: 0, st: 'done', hp: 100, mat: null, q: 1 };
  s.bld.push(b);
  if (!Array.isArray(s.rt.idx.aids)) s.rt.idx.aids = [];
  s.rt.idx.aids = rebuildAidIndex(s);
  s.rt.occ[idx(x, y, z)] = b.id;
  return b;
}

test('a tool in the stores serves one worker: the first in line for that work, then the most skilled', () => {
  const s = hold(), w = WORK_IDS.indexOf('mine');
  for (const c of s.col) { c.prio[w] = 3; lvl(c, 'mining', 2); }
  const best = s.col[1], first = s.col[2];
  lvl(best, 'mining', 9); first.prio[w] = 1;
  const toil = { t: 'work', sk: 'mining' };
  best.job = { type: 'mine' }; first.job = { type: 'mine' };
  const plain = workSpeed(s, first, toil);
  s.rt.stock.pick = 0; lendTools(s);
  assert.ok(s.col.every((c) => !toolsOf(c).length), 'no pick, nobody has one');
  s.rt.stock.pick = 1; lendTools(s);
  assert.deepEqual(s.col.filter((c) => toolsOf(c).length).map((c) => c.id), [first.id], 'one pick, one miner: whoever mines first');
  near(workSpeed(s, first, toil) * 100, plain * 125, 150, 'the miner digs 25% faster');
  s.rt.stock.pick = 2; lendTools(s);
  assert.deepEqual(toolsOf(best), ['pick'], 'the second goes to the best of the rest');
  assert.equal(workEffectPct(s, first, { t: 'work', sk: 'construction' }), 100, 'a pick builds nothing faster');
  for (const c of s.col) c.prio[w] = 0;
  lendTools(s);
  assert.ok(s.col.every((c) => !toolsOf(c).length), 'nobody mines, nobody needs one');
});

test('the lent tools survive a save, and an hour in the hold hands them round by itself', () => {
  const s = hold('lent');
  for (const c of s.col) c.prio[WORK_IDS.indexOf('build')] = 1;
  const it = spawn(s, 'hammer', 'iron', 1, 1, (s.col[0].x / 32) | 0, (s.col[0].y / 32) | 0, { z: s.col[0].z | 0 });
  assert.ok(it >= 0);
  s.rt.stock.hammer = 1;
  toolSystem({ ...s, tick: 7 }); assert.ok(s.col.every((c) => !toolsOf(c).length), 'only once an hour');
  s.tick = TICKS_PER_HOUR + TOOL_AT; toolSystem(s);
  const who = s.col.find((c) => toolsOf(c).length);
  assert.deepEqual(toolsOf(who), ['hammer']);
  const { header, payload } = decodeBlobSync(saveBlobSync(s)), back = restore(header, payload), again = back.col.find((c) => c.id === who.id);
  assert.deepEqual(toolsOf(again), ['hammer']);
});

test('every tool in the game helps some work, and its text gives the number', () => {
  const s = hold(), c = s.col[0];
  for (const w of WORK_IDS.keys()) c.prio[w] = 1;
  s.col.length = 1;
  const tools = CONTENT.all('item').filter((d) => (d.tags || []).includes('tool'));
  assert.ok(tools.length >= 20);
  const soil = at(c); s.L.terrain[soil] = TER.ROCK; s.L.mat[soil] = STONES.indexOf('loam'); s.L.ore[soil] = 0;
  for (const d of tools) {
    for (const k of Object.keys(s.rt.stock)) s.rt.stock[k] = 0;
    s.rt.stock[d.id] = 1; lendTools(s);
    assert.deepEqual(toolsOf(c), [d.id], d.id);
    if (d.id === 'surgeonkit') continue;
    let best = 100;
    for (const type of ['mine', 'chop', 'sow', 'fish2', 'bill']) for (const sk of SKILL_IDS) { c.job = { type }; best = Math.max(best, workEffectPct(s, c, { t: 'work', sk, key: keyTile(soil) })); }
    assert.equal(best, 100 + d.mods[0].value, `${d.id} speeds a kind of work`);
    assert.ok(d.text.includes(`${d.mods[0].value}%`), `${d.id}: "${d.text}"`);
  }
  const doc = s.col[0], hurt = { ...doc, id: 99, anc: 'human', gear: null, hp: { wounds: [] } };
  lvl(doc, 'medicine', 3); delete doc.gear.tools;
  const q = tendQuality(s, doc, hurt); doc.gear.tools = ['surgeonkit'];
  assert.equal(tendQuality(s, doc, hurt), q + 20);
});

test('soil: Murrow dig it twice as fast, Quillets half again; rock is rock to everyone', () => {
  const s = hold(), c = s.col[0], i = at(c);
  c.job = { type: 'mine' };
  s.L.terrain[i] = TER.ROCK; s.L.ore[i] = 0;
  const speed = (anc, mat) => { c.anc = anc; s.L.mat[i] = STONES.indexOf(mat); return workEffectPct(s, c, { t: 'work', sk: 'mining', key: keyTile(i) }); };
  assert.equal(speed('murrow', 'clay'), 200);
  assert.equal(speed('quillet', 'loam'), 150);
  assert.equal(speed('murrow', 'granite'), 100);
  assert.equal(speed('human', 'clay'), 100);
});

test('walking: quick and slow folk, plate and mail, and a road underfoot', () => {
  const s = hold(), c = s.col[0], z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  s.rt.occ[at(c)] = -1;
  const by = (anc) => { c.anc = anc; return moveEffectPct(s, c); };
  assert.deepEqual(['human', 'wendrel', 'ostrel', 'deepforge', 'lithen'].map(by), [100, 110, 115, 92, 88]);
  c.anc = 'human';
  c.gear.slots.outer = { k: 'plateharness', m: 'iron', q: 1 }; c.gear.slots.hands = { k: 'towershield', m: 'iron', q: 1 };
  assert.equal(moveEffectPct(s, c), 80);
  c.gear.slots = {};
  put(s, 'road', x, y, z);
  assert.equal(moveEffectPct(s, c), 125);
});

test('beds: a bedroll rests a little slower than a bed, an end table a little faster', () => {
  const s = hold(), c = s.col[0], z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) s.rt.occ[idx(x + dx, y + dy, z)] = -1;
  const bed = (def) => restPct(s, { id: 9999, def, x, y, z, rot: 0, st: 'done' });
  assert.deepEqual(['bed', 'bedroll', 'cot', 'hammock'].map(bed), [100, 90, 95, 90]);
  put(s, 'endtable', x + 1, y, z);
  assert.deepEqual(['bed', 'bedroll'].map(bed), [105, 95]);
});

test('helper buildings: the woodcutter\'s yard, the bellows, the headframe, and a second one adds nothing', () => {
  const s = hold(), c = s.col[0], z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  s.bld = s.bld.filter(() => false); s.rt.idx.aids = [];
  const pct = (type, sk) => { c.job = { type }; return workEffectPct(s, c, { t: 'work', sk }); };
  put(s, 'woodyard', x + 12, y, z);
  assert.equal(pct('chop', 'growing'), 120); assert.equal(pct('sow', 'growing'), 100, 'sowing is not chopping');
  put(s, 'woodyard', x + 8, y, z);
  assert.equal(pct('chop', 'growing'), 120, 'one yard is enough');
  put(s, 'bellows', x + 2, y, z);
  assert.equal(pct('bill', 'smithing'), 100, 'two tiles off is not beside it');
  put(s, 'bellows', x + 1, y, z);
  assert.equal(pct('bill', 'smithing'), 120);
  put(s, 'headframe', x - 22, y, z);
  assert.equal(pct('mine', 'mining'), 110);
});

test('the harvest: a green thumb, a compost heap by the field, a mushroom bed by the glowcaps', () => {
  const s = hold(), c = s.col[0], i = at(c), z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  s.bld = []; s.rt.idx.aids = [];
  assert.equal(harvestMore(s, c, i, 'glowcap', 50), 50);
  c.traits = ['green_thumb']; assert.equal(harvestMore(s, c, i, 'grain', 50), 60); c.traits = [];
  put(s, 'mushbed', x + 2, y, z);
  assert.equal(harvestMore(s, c, i, 'glowcap', 50), 65); assert.equal(harvestMore(s, c, i, 'grain', 50), 50);
  put(s, 'compost', x, y + 2, z); s.L.zone[i] = 1;
  assert.equal(harvestMore(s, c, i, 'grain', 50), 60);
});

test('fine work: a Craftmaster and a Great Anvil lift one piece in five, never past a masterwork', () => {
  const s = hold(), c = s.col[0], z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  s.bld = []; s.rt.idx.aids = [];
  const lifted = (sk) => { let n = 0; for (let k = 0; k < 2000; k++) n += stepUp(s, c, sk, 2) - 2; return n / 2000; };
  assert.equal(lifted('smithing'), 0);
  c.traits = ['craftmaster']; near(lifted('tailoring'), 0.2, 0.04, 'one in five'); c.traits = [];
  put(s, 'greatanvil', x + 6, y, z);
  near(lifted('smithing'), 0.2, 0.04, 'one in five by the anvil'); assert.equal(lifted('tailoring'), 0, 'only smiths');
  assert.equal(stepUp(s, c, 'smithing', 4), 4);
});

test('the fight: weapons made for plate, the brave, swords that turn a blow, and an arrow slit', () => {
  const s = hold(), c = s.col[0], z = c.z | 0, x = (c.x / 32) | 0, y = (c.y / 32) | 0;
  const plain = { st: { aff: [] } }, plate = { st: { aff: ['armoured'] } };
  c.gear.slots.weapon = { k: 'warhammer', m: 'iron', q: 1 };
  assert.equal(againstPct(c, plain, false), 100); assert.equal(againstPct(c, plate, false), 145);
  c.traits = ['brave']; assert.equal(againstPct(c, plain, false), 110); assert.equal(againstPct(c, plain, true), 100, 'in melee');
  assert.equal(parryPct(c), 0); c.gear.slots.weapon = { k: 'sword', m: 'iron', q: 1 }; assert.equal(parryPct(c), 10);
  s.bld = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s.rt.occ[idx(x + dx, y + dy, z)] = -1;
  assert.equal(coverAt(s, c), 100);
  put(s, 'barricade', x - 1, y, z); assert.equal(coverAt(s, c), 60);
  put(s, 'embrasure', x + 1, y, z); assert.equal(coverAt(s, c), 50, 'the better cover counts');
});

test('the weather on the skin: rain, a cloak, a quirk; one weather thought at a time', () => {
  const s = hold(), c = s.col[0], i = at(c), feel = (kind, traits = [], cloak = false) => {
    c.thoughts = []; c.traits = traits; c.gear.slots = cloak ? { outer: { k: 'cloak', m: 'cloth', q: 1 } } : {};
    setWeather(s, kind, 6);
    surroundings(s, c);
    return c.thoughts.map((t) => t[0]).filter((t) => /soaked|storm_|heat_wilt|wind_bitter|blizzard|cellar|rain_on|sky_sick_open/.test(t)).sort();
  };
  s.L.roof[i] = ROOF.OPEN;
  assert.deepEqual(feel('rain'), ['soaked']);
  assert.deepEqual(feel('rain', [], true), [], 'a cloak keeps the rain off');
  assert.deepEqual(feel('rain', ['water_shy']), ['soaked_shy']);
  assert.deepEqual(feel('storm'), ['storm_outside']);
  assert.deepEqual(feel('storm', ['storm_fearful']), ['storm_fear']);
  assert.deepEqual(feel('clear', ['sky_sick']), ['sky_sick_open']);
});

test('an Emberkin\'s temper is four points shorter', () => {
  const s = hold(), c = s.col[0], a = thresholds(c); c.anc = 'emberkin'; const b = thresholds(c);
  assert.equal(b.minor - a.minor, 4 * ((a.major - a.extreme) / 12)); assert.equal(b.major, a.major);
});
