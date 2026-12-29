// The first hour of a new hold (polish after v0.11.1): the faults a newcomer met first, held here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { initRuntime } from '../../js/game/core/state.js';
import { idx, ROOF, TER } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY } from '../../js/game/core/time.js';
import { tempAt } from '../../js/game/world/temperature.js';
import { occRebuild } from '../../js/game/world/pass.js';
import { NEED } from '../../js/game/people/needs.js';
import { threatViews } from '../../js/game/threat/warnings.js';
import { DATA as ADVICE } from '../../js/data/advice.js';
import { SIM_RULES } from '../../js/game/threat/events2.js';
import { FIX } from '../../js/game/core/schema.js';
import { warmBed } from '../../js/ui/guide.js';
import { quickPick, harshC } from '../../js/ui/embark.js';
import { buildRealm, normalizeParams } from '../../js/game/realm/gen.js';
import { holdSeed } from '../../js/game/realm/region.js';
import { PARAM_ROWS2, REALM_GEN } from '../../js/data/realm/params.js';
import { ensureWorld } from '../../js/game/world/worldrec.js';
import { weatherToV2 } from '../../js/game/world/weather.js';
import { biomeOf, riverClass } from '../../js/game/realm/query.js';
import { frameWhy, needName } from '../../js/ui/why.js';
import { freeSpot } from '../../js/ui/kit.js';
import { shortNews } from '../../js/ui/letters.js';
import { DECK } from '../../js/ui/intros.js';
import { newsSets } from '../../js/ui/encyclopedia.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';

const wxSurge = (s) => { const w = ensureWorld(s); if (!w.weather || w.weather.v !== 2) w.weather = weatherToV2(w.weather || { kind: 'clear', since: s.tick, until: s.tick }); w.weather.surge = s.tick + 12 * 600; };
const newHold = (seed) => { installSim({ stage: '2', reset: true }); return foundColony({ seed, name: 'First' }); };
/** Five wooden walls in the open ground north of the camp. */
function fiveWalls(s) {
  const z = s.col[0].z | 0, cx = s.col[0].x >> 5, cy = (s.col[0].y >> 5) - 5, out = [];
  for (let dy = 0; dy < 12 && out.length < 5; dy++) for (let dx = -3; dx <= 3 && out.length < 5; dx++) {
    const had = s.bld.length, r = applyCommand(s, { t: 'place', def: 'wall', x: cx + dx, y: cy - dy, z, rot: 0, mat: 'wood' });
    if (r.ok) { const b = s.bld.slice(had).find((q) => q && q.def === 'wall') || s.bld.filter((q) => q && q.def === 'wall').pop(); out.push(b); }
  }
  return out;
}

test('the wood a band brings builds wooden walls, with no tree felled', () => {
  const s = newHold('FIRST-WOOD');
  const wood = s.items.filter((it) => it && it.k === 'wood');
  assert.ok(wood.length && wood.every((it) => !it.m), 'the start stock carries no material (the case at fault)');
  const walls = fiveWalls(s);
  assert.equal(walls.length, 5);
  assert.equal(frameWhy(s, walls[0]), null, 'and nothing says the hold has no wood');
  for (let k = 0; k < 40 && !walls.every((b) => b.st === 'done'); k++) step(s, 300);
  assert.ok(walls.every((b) => b.st === 'done'), 'every wall stands: ' + walls.map((b) => b.st).join(' '));
});

test('a missing material is named once', () => {
  installSim({ stage: '2', reset: true });
  assert.equal(needName({ k: 'wood', m: 'wood' }, 8), 'wood');
  assert.equal(needName({ k: 'ingot', m: 'iron' }, 2), 'iron ingots');
});

test('a toast lies in a free spot: never on a card, over the top bar only to answer a tap', () => {
  const bar = { x0: 0, y0: 0, x1: 390, y1: 44, bar: true }, foot = { x0: 0, y0: 608, x1: 390, y1: 664 }, card = { x0: 8, y0: 50, x1: 382, y1: 300 };
  const free = freeSpot([bar, foot, card], 300, 60, 390, 664);
  assert.ok(free.y >= card.y1 && free.y + 60 <= foot.y0, JSON.stringify(free));
  const sheet = { x0: 0, y0: 70, x1: 390, y1: 664 };
  assert.equal(freeSpot([bar, sheet], 300, 60, 390, 664), null, 'news waits');
  assert.ok(freeSpot([bar, sheet], 300, 60, 390, 664, true).y < 10, 'an answer lies over the bar, above the sheet');
  const side = freeSpot([{ x0: 0, y0: 0, x1: 844, y1: 44, bar: true }, { x0: 440, y0: 44, x1: 844, y1: 335 }], 280, 44, 844, 335);
  assert.ok(side && side.x + 280 <= 440, 'beside a card when it stands sideways');
});

test('small news: short as a toast, long as its first words and a letter to open', () => {
  assert.deepEqual(shortNews({ title: 'Rain', text: 'It rains.' }), { text: 'Rain: It rains.', cut: false });
  const long = shortNews({ title: 'What the hold had studied', text: 'The 19105 lore this hold had banked became a head start. Learned: ' + 'a, '.repeat(80) + 'and more.' });
  assert.ok(long.cut && long.text.length <= 100, long.text);
  const two = shortNews({ title: 'Rats', text: 'Rats are in the store. ' + 'x'.repeat(120) });
  assert.deepEqual(two, { text: 'Rats: Rats are in the store.', cut: true });
});

test('the news page lists the versions newest first, wherever a card stands in the file', () => {
  const n = newsSets().filter((v) => v.ver).map((v) => { const [a, b, c] = v.ver.split('.').map(Number); return a * 1e4 + b * 100 + c; });
  assert.ok(n.length > 8);
  assert.deepEqual(n, n.slice().sort((a, b) => b - a), newsSets().map((v) => v.ver).join(' '));
});

test('an older hold gets one card of news, and the Guide keeps all of it', () => {
  const sets = newsSets();
  assert.equal(sets.reduce((n, v) => n + v.cards.length, 0), DECK.length);
  assert.ok(sets.every((v) => v.cards.every((c) => c && c.title && c.how)));
  assert.ok(sets[0].ver >= '0.11.2'); assert.equal(sets[sets.length - 1].ver, '');
  assert.ok(WHATSNEW_TEXT.how.length < 100);
});

/** A 5 x 5 wooden bedroom (3 x 3 inside, a bed, roofed) beside the camp; returns its top-left corner. */
function bedroom(s, st = 'done') {
  const z = s.col[0].z | 0, cx = s.col[0].x >> 5, cy = s.col[0].y >> 5;
  const free = (x, y) => { for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) { const i = idx(x + dx, y + dy, z), t = s.L.terrain[i]; if (s.rt.occ[i] >= 0 || (t !== TER.GRASS && t !== TER.SOIL)) return false; } return true; };
  for (let r = 3; r < 30; r++) for (const [x, y] of [[cx - r, cy - 2], [cx + r, cy - 2], [cx - 2, cy - r], [cx - 2, cy + r], [cx - r, cy - r], [cx + r, cy + r]]) {
    if (x < 1 || y < 1 || !free(x, y)) continue;
    for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) {
      const edge = dx === 0 || dy === 0 || dx === 4 || dy === 4;
      if (edge) addBuilding(s, dx === 4 && dy === 2 ? 'door' : 'wall', x + dx, y + dy, 0, 'wood', { st, z });
      else if (st === 'done') s.L.roof[idx(x + dx, y + dy, z)] = ROOF.BUILT;
    }
    addBuilding(s, 'bed', x + 1, y + 1, 0, 'wood', { st, z });
    return { x, y, z };
  }
  throw new Error('no room beside the camp');
}

test('in a frost the freezing go to the one room that stops the cold, though it is not warm yet', () => {
  const s = newHold('FIRST-FROST');
  s.tick = 0;
  const r = bedroom(s);
  addBuilding(s, 'brazier', r.x + 3, r.y + 3, 0, null, { st: 'done', z: r.z, fuel: 2 * TICKS_PER_DAY });
  initRuntime(s);
  const t = tempAt(s, idx(r.x + 2, r.y + 2, r.z)), c = s.col[0], inside = () => { const x = c.x >> 5, y = c.y >> 5; return x > r.x && x < r.x + 4 && y > r.y && y < r.y + 4; };
  assert.ok(t >= 10 && t < 14, `one fire in the first frost: 10 to 13 C (${t})`);
  c.need[NEED.warmth] = 5 * FIX;
  for (let k = 0; k < 60 && !inside(); k++) step(s, 30);
  assert.ok(inside(), 'they went in');
  assert.equal(c.job.type, 'seekWarmth');
});

test('the brazier the coach puts in a wooden bedroom does not burn it down; a campfire in the same place may', () => {
  const s = newHold('FIRST-SPARK');
  const r = bedroom(s), put = (def) => addBuilding(s, def, r.x + 3, r.y + 3, 0, null, { st: 'done', z: r.z, fuel: 2 * TICKS_PER_DAY });
  s.tick = 3 * TICKS_PER_DAY;
  initRuntime(s);
  const b = put('brazier');
  assert.equal(SIM_RULES.fire.when(s), null);
  removeBuilding(s, b);
  put('campfire');
  assert.notEqual(SIM_RULES.fire.when(s), null);
});

test('the coach asks for a fire inside the walls of a bedroom, planned or built, not in the open', () => {
  const s = newHold('FIRST-WARM');
  const r = bedroom(s, 'bp');
  addBuilding(s, 'brazier', r.x + 6, r.y + 2, 0, null, { st: 'bp', z: r.z });
  assert.equal(warmBed(s), false, 'beside the house');
  addBuilding(s, 'brazier', r.x + 3, r.y + 3, 0, null, { st: 'bp', z: r.z });
  assert.equal(warmBed(s), true, 'inside it');
});

test('a brazier can be planned on the planned floor of a bedroom; the floor plan keeps its place', () => {
  const s = newHold('FIRST-FLOOR');
  const r = bedroom(s, 'bp'), x = r.x + 3, y = r.y + 3, i = idx(x, y, r.z);
  const low = addBuilding(s, 'campfire', r.x + 8, r.y, 0, null, { st: 'bp', z: r.z });   // frees an id below the floor plan's
  const f = applyCommand(s, { t: 'place', def: 'f_planks', x, y, z: r.z, rot: 0, mat: null });
  assert.ok(f.ok, f.reason);
  removeBuilding(s, low);
  const b = applyCommand(s, { t: 'place', def: 'brazier', x, y, z: r.z, rot: 0, mat: null });
  assert.ok(b.ok, b.reason);
  assert.equal(applyCommand(s, { t: 'place', def: 'wall', x, y, z: r.z, rot: 0, mat: 'wood' }).ok, false, 'not a wall');
  const br = s.bld.find((q) => q && q.def === 'brazier'), fl = s.bld.find((q) => q && q.def === 'f_planks');
  assert.ok(br.id < fl.id, 'the case where the order of ids could hide the brazier');
  assert.equal(s.rt.occ[i], br.id);
  assert.deepEqual(occRebuild(s), s.rt.occ, 'a reload sees the same');
  removeBuilding(s, br);
  assert.equal(s.rt.occ[i], fl.id, 'the floor plan holds the tile again');
  assert.deepEqual(occRebuild(s), s.rt.occ);
});

test('Quick start keeps its word: a mild valley by a river', () => {
  installSim({ stage: '2', reset: true });
  for (const seed of ['A1', 'B2', 'C3', 'D4', 'E5', 'F6']) {
    const realm = buildRealm({ seed, size: 'small' }), at = quickPick(realm), i = at.ry * realm.n + at.rx, f = realm.fields;
    assert.ok(harshC(f.temp[i], f.amp[i]) <= 2, `${seed}: mean ${f.temp[i]} C, swing ${f.amp[i]}`);
    assert.ok(riverClass(realm, i) > 0 && biomeOf(realm, i).id === 'greenvale', seed);
  }
});

// v0.12.3: the world BEACON-8839, found by the page check: a river surge on day 3 laid water over the camp, no ground
// soaked it up, rain made it deeper, and three people starved on day 9 two tiles from their food.
test('a flood passes: the camp by the river still reaches its food, and nobody starves beside it', async () => {
  const { foundNew } = await import('../../js/ui/app.js');
  const realm = buildRealm(normalizeParams({ seed: 'BEACON-8839', size: 'standard', settle: PARAM_ROWS2.settle.def }, REALM_GEN.latest)), at = quickPick(realm);
  const s = foundNew(String(holdSeed(realm, at.rx, at.ry)), { start: 'hearthwatch', realm, wid: realm.wid, rx: at.rx, ry: at.ry, size: 'standard' });
  assert.equal(s.seed, 4162234573, 'the hold at fault');
  wxSurge(s);                                                            // the river rises now, whatever the weather does
  step(s, 2 * TICKS_PER_DAY);
  let wet = 0;
  for (let i = 0; i < s.L.fluid.length; i++) if ((s.L.fluid[i] & 7) && !(s.L.fluid[i] & 24) && s.L.terrain[i] <= TER.RICH) wet++;
  step(s, 10 * TICKS_PER_DAY);
  assert.equal(s.col.filter((c) => c.hp.dead).length, 0, s.col.map((c) => `${c.name} ${c.hp.dead ? 'dead' : 'alive'} food ${c.need[NEED.FOOD]}`).join(', '));
  assert.ok(wet < 200, `two days on the land is dry again (${wet} wet tiles)`);
});

test('migrants on the road are no threat: no chip, no call to arms', () => {
  const s = newHold('FIRST-GUESTS'), raiders = ADVICE.advice.find((a) => a.id === 'horde_braziers');
  const on = (inc) => { s.st.queue.length = 0; s.st.queue.push({ id: 900, inc, warnTick: s.tick, arriveTick: s.tick + 6000, stage: 'imminent', plan: null, cast: {}, raid: null }); return [threatViews(s).length, !!raiders.when(s)]; };
  assert.deepEqual(on('migrants'), [0, false]);
  assert.deepEqual(on('herd_passing'), [0, false]);
  assert.deepEqual(on('manhunters'), [1, true]);
});
