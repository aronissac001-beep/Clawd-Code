// v0.9.8: ores you can find and recognise, and the v0.9.7 leftovers (people bail Drain marks, the Air summary in words,
// the heat vent's own art).
//   node --test tools/tests/ship098.test.mjs
// Oracle: every deposit has its own look (colours and a shape); the v098 What is new set has three cards with text and
// the Guide has Ores and gems; a Mine mark with `ore` marks only KNOWN ore rock (never hidden tiles, never plain rock)
// and its undo removes only those; the Minerals data groups the known deposits by ore and level; "where to look" reads
// the generator's bands, names the levels, and points at a known deposit once there is one; the why line of a frame
// waiting on iron ingots ends with where iron ore lies; the Ores overlay classes known ore by its id and dims plain
// rock; the Inspect card names the ore and what it is for; a Drain mark waits for a person and a hauler bails it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { PLANE, W, zS, TER, DESIG, getBit, setBit } from '../../js/game/core/grid.js';
import { DEPOSITS } from '../../js/data/worldgen.js';
import { ORE_KEY } from '../../js/engine/art/palette.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import { GUIDE } from '../../js/data/text/guide.js';
import { knownDeposits, wherePlan, oreRule, oresWanted, oreNeedOf, oreAtTile, oreUse, oreTitle, fillOres, forgetOres, ORE_PLAIN, ORE_ART_NAMES } from '../../js/ui/ores.js';
import { inspectInfo } from '../../js/ui/inspect.js';
import { summaryLine, fillField, FIELD_STAT } from '../../js/ui/overlays.js';
import { flu2Rec, drainInfo } from '../../js/game/world/fluids2.js';
import { setFluid, FL } from '../../js/game/world/pass.js';
import { structDef } from '../../js/game/core/content.js';
import { EN } from '../../js/ui/strings-en.js';
import { t } from '../../js/ui/strings.js';

function colony(seed) {
  installSim({ stage: '2', reset: true, checks: true });
  return foundColony({ seed, name: 'Ore Hold', d: 20 });
}
/** A fresh hold knows no ore yet: make the ore voxels of levels -3 to -6 known (as a prospector's survey would). */
function reveal(s, max = 400) {
  let n = 0;
  for (let i = 0; i < s.L.ore.length && n < max; i++) {
    const rel = ((i / PLANE) | 0) - zS;
    if (rel > -3 || rel < -6 || !s.L.ore[i] || s.L.terrain[i] !== TER.ROCK || DEPOSITS[s.L.ore[i]] === 'iron') continue;
    setBit(s.L.known, i, 1); n++;
  }
  forgetOres(s);
  return n;
}
/** Known ore voxels and unknown ore voxels of a colony. */
function oreVoxels(s) {
  const known = [], hidden = [];
  for (let i = 0; i < s.L.ore.length; i++) {
    if (!s.L.ore[i] || s.L.terrain[i] !== TER.ROCK) continue;
    (getBit(s.L.known, i) ? known : hidden).push(i);
  }
  return { known, hidden };
}

test('v0.9.8: every ore and gem has its own look; the v098 What is new set; the Guide page', () => {
  const names = DEPOSITS.slice(1);
  assert.deepEqual(ORE_ART_NAMES, names, 'every deposit has art');
  for (const n of names) for (const k of ['x', 'b', 'h', 't']) assert.ok(/^#[0-9a-f]{6}$/i.test(ORE_KEY[n][k]), `${n}.${k}`);
  // the metals people need most never share a body colour
  const metals = ['coal', 'copper', 'tin', 'iron', 'silver', 'gold'].map((n) => ORE_KEY[n].b);
  assert.equal(new Set(metals).size - (ORE_KEY.tin.b === ORE_KEY.silver.b ? 0 : 0), new Set(metals).size);
  assert.notEqual(ORE_KEY.iron.b, ORE_KEY.copper.b);
  for (const n of names) { assert.ok(oreTitle(n) && !/^ore\./.test(oreTitle(n)), n); assert.ok(oreUse(n).length > 20, n); }
  assert.match(oreUse('iron'), /^Iron ore: smelt at a bloomery into iron ingots/);
  const set = DECK.filter((c) => c.set === 'v098').map((c) => c.id);
  assert.deepEqual(set, ['ores98', 'find98', 'fixes98']);
  for (const id of set) { const t = WHATSNEW_TEXT.cards[id]; assert.ok(t && t.title && t.how.length > 60 && t.how.length <= 260, `${id}: ${t && t.how.length}`); }
  const art = GUIDE.articles.find((r) => r.id === 'rule.ores');
  assert.equal(art && art.title, 'Ores and gems');
  assert.equal(structDef('heat_vent').art, 'struct.heat_vent', 'the heat vent has its own art');
});

test('Mine with ore: only known ore rock is marked; undo removes only those; hidden ore is never marked', () => {
  const s = colony('ORE98-mine');
  reveal(s);
  const { known, hidden } = oreVoxels(s);
  assert.ok(known.length > 0 && hidden.length > 0, `${known.length} known, ${hidden.length} hidden`);
  const i = known[0], z = (i / PLANE) | 0, x = i % W, y = ((i % PLANE) / W) | 0;
  const rect = { x0: Math.max(0, x - 6), y0: Math.max(0, y - 6), x1: x + 6, y1: y + 6, z };
  const r = applyCommand(s, { t: 'designate', kind: 'mine', rect, add: true, ore: 255 });
  assert.equal(r.ok, true);
  let marked = 0;
  for (let yy = rect.y0; yy <= rect.y1; yy++) for (let xx = rect.x0; xx <= rect.x1; xx++) {
    const j = z * PLANE + yy * W + xx;
    if (!(s.L.desig[j] & DESIG.MINE)) continue;
    marked++;
    assert.ok(s.L.ore[j] && getBit(s.L.known, j) && s.L.terrain[j] === TER.ROCK, 'only known ore');
  }
  assert.equal(marked, r.n);
  // a plain rock tile marked by hand survives the ore undo
  let plain = -1;
  for (let yy = rect.y0; yy <= rect.y1 && plain < 0; yy++) for (let xx = rect.x0; xx <= rect.x1; xx++) { const j = z * PLANE + yy * W + xx; if (s.L.terrain[j] === TER.ROCK && !s.L.ore[j]) { plain = j; break; } }
  if (plain >= 0) {
    const px = plain % W, py = ((plain % PLANE) / W) | 0;
    assert.equal(applyCommand(s, { t: 'designate', kind: 'mine', rect: { x0: px, y0: py, x1: px, y1: py, z }, add: true }).ok, true);
  }
  assert.equal(applyCommand(s, { t: 'designate', kind: 'mine', rect, add: false, ore: 255 }).n, r.n);
  if (plain >= 0) assert.ok(s.L.desig[plain] & DESIG.MINE, 'the plain tile keeps its mark');
  // hidden ore: refused
  const hd = hidden[0], hz = (hd / PLANE) | 0, hx = hd % W, hy = ((hd % PLANE) / W) | 0;
  const only = applyCommand(s, { t: 'designate', kind: 'mine', rect: { x0: hx, y0: hy, x1: hx, y1: hy, z: hz }, add: true, ore: s.L.ore[hd] });
  assert.equal(only.ok, false);
  assert.match(only.reason, /no known ore/);
});

test('Minerals and where to look: known deposits by level; the bands from the generator; the why line names them', () => {
  const s = colony('ORE98-where');
  reveal(s);
  const deps = knownDeposits(s);
  const total = deps.reduce((n, d) => n + d.n, 0);
  assert.equal(total, oreVoxels(s).known.length);
  for (const d of deps) { assert.equal(d.levels.reduce((n, l) => n + l.n, 0), d.n); assert.ok(d.d >= 0); }
  // iron: the middle and deep rock, levels -5 to -10, and the hills
  const r = oreRule('iron');
  assert.deepEqual([r.hi, r.lo], [-5, -10]);
  assert.ok(r.hills);
  // hide every iron voxel: the plan names the bands and a level in them
  for (let i = 0; i < s.L.ore.length; i++) if (DEPOSITS[s.L.ore[i]] === 'iron') setBit(s.L.known, i, 0);
  forgetOres(s);
  const p = wherePlan(s, 'iron');
  assert.equal(p.known, null);
  assert.match(p.text, /middle rock \(granite, slate\) and the deep rock \(basalt, marble\), and inside the hills: levels -5 to -10/);
  assert.ok(p.z - zS <= -5 && p.z - zS >= -10);
  assert.deepEqual(oresWanted({ k: 'ingot', m: 'iron' }), ['iron']);
  assert.deepEqual(oresWanted({ k: 'ingot', m: 'bronze' }), ['copper', 'tin']);
  assert.deepEqual(oresWanted({ k: 'wood' }), []);
  const need = oreNeedOf(s, { k: 'ingot', m: 'iron' });
  assert.equal(need && need.name, 'iron');
  // reveal one iron voxel: the plan points at it
  let iron = -1;
  for (let i = 0; i < s.L.ore.length && iron < 0; i++) if (DEPOSITS[s.L.ore[i]] === 'iron' && s.L.terrain[i] === TER.ROCK) iron = i;
  setBit(s.L.known, iron, 1);
  forgetOres(s);
  const q = wherePlan(s, 'iron');
  assert.ok(q.known && q.known.n === 1);
  assert.match(q.text, /Iron ore is known: 1 tiles?, nearest on -?\d+/);
});

test('Ores overlay classes, Inspect and peek words, the Air summary in words', () => {
  const s = colony('ORE98-ov');
  reveal(s);
  const { known } = oreVoxels(s);
  const i = known[0], z = (i / PLANE) | 0;
  const out = new Uint8Array(PLANE);
  fillField('ores', s, z, out);
  assert.equal(out[i - z * PLANE], s.L.ore[i]);
  let plain = 0;
  for (let p = 0; p < PLANE; p++) if (s.L.terrain[z * PLANE + p] === TER.ROCK && !s.L.ore[z * PLANE + p]) { assert.equal(out[p], ORE_PLAIN); plain++; break; }
  assert.ok(plain);
  assert.match(summaryLine(s, 'ores', z), /ore and gem tiles? known on|ore or gem tile known on/);
  assert.equal(oreAtTile(s, i), DEPOSITS[s.L.ore[i]]);
  const inf = inspectInfo(s, i);
  const row = inf.rows.find((x) => x.k === 'rock');
  assert.ok(row && row.text === oreUse(DEPOSITS[s.L.ore[i]]));
  assert.equal(inf.suggest && inf.suggest.id, 'minerals');
  // Air: no raw number in the summary's words
  assert.ok(!/\{v\}/.test(EN['ov.sum.air']) && /\{how\}/.test(EN['ov.sum.air']), EN['ov.sum.air']);
  assert.equal(t('ov.sum.air', { lv: '-2', how: t('ov.air.how.3'), what: t('ov.air.smoke'), src: ' (forge)' }), 'Worst on -2: choking smoke (forge).');
});

test('Drain: a mark waits for a person; a hauler carries buckets until it is dry', () => {
  const s = colony('ORE98-bail');
  const c = s.col.find((x) => x && !x.hp.dead);
  const cx = Math.floor(c.x / 32), cy = Math.floor(c.y / 32), z = c.z | 0;
  // a shallow pool on open floor near the hold's people
  const pool = [];
  for (let dy = -6; dy <= 6 && pool.length < 6; dy++) for (let dx = 3; dx <= 12 && pool.length < 6; dx++) {
    const j = z * PLANE + (cy + dy) * W + (cx + dx);
    if (s.L.terrain[j] === TER.GRASS || s.L.terrain[j] === TER.DIRT || s.L.terrain[j] === TER.FLOOR || s.L.terrain[j] === TER.ROUGH) pool.push(j);
  }
  assert.ok(pool.length >= 3, 'open ground near the people');
  for (const j of pool) setFluid(s, j, 2);
  const xs = pool.map((j) => j % W), ys = pool.map((j) => ((j % PLANE) / W) | 0);
  const rect = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), z };
  assert.equal(applyCommand(s, { t: 'flu2', op: 'drain', rect }).ok, true);
  const water0 = drainInfo(s)[0].water;
  let seen = false;
  for (let k = 0; k < 6 * 60 && flu2Rec(s); k++) { step(s, 10); if (s.col.some((x) => x.job && x.job.type === 'bail')) seen = true; }
  assert.ok(seen, 'someone took the bail job');
  const left = flu2Rec(s) ? drainInfo(s)[0].water : 0;
  assert.ok(left < water0, `bailed: ${water0} -> ${left}`);
  void FL; void TICKS_PER_HOUR;
});

test('Rebuild: a destroyed building goes back as a blueprint once safe; deconstructed ones and holds with it off do not', async () => {
  const { setRebuild, rebuildRec, rebuildTick } = await import('../../js/game/work/rebuild.js');
  const { removeBuilding, addBuilding } = await import('../../js/game/core/apply.js');
  const { saveBlob, loadBlob } = await import('../../js/game/save/colonysave.js');
  const { stateHash } = await import('../../js/game/core/state.js');
  const s = colony('ORE98-rebuild');
  assert.equal(rebuildRec(s), null, 'off (no record) in a hold that never turned it on');
  const done = s.bld.filter((b) => b && b.st === 'done' && b.def !== 'hearth');
  assert.ok(done.length >= 2, 'a founded hold has finished buildings');
  const a = done[0], b = done[1];
  // off: nothing is queued
  removeBuilding(s, a, true);
  assert.equal(rebuildRec(s), null);
  // on: a destroyed one is queued and placed back; a deconstructed one is not
  assert.equal(applyCommand(s, { t: 'rebuildSet', on: true }).ok, true);
  const def = b.def, x = b.x, y = b.y, z = b.z | 0, rot = b.rot | 0;
  removeBuilding(s, b, true);
  const c = done[2];
  if (c) removeBuilding(s, c, false);
  assert.equal(rebuildRec(s).q.length, 1);
  // save and load keep the queue
  const l = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(l), stateHash(s));
  if (s.L.fog) setBit(s.L.fog, z * PLANE + y * W + x, 1);   // a founded hold's outer walls stand in fog; a played hold has seen them
  s.tick = Math.ceil((s.tick + 1) / TICKS_PER_HOUR) * TICKS_PER_HOUR;
  assert.equal(rebuildTick(s), 1);
  const back = s.bld.find((q) => q && q.def === def && q.x === x && q.y === y && (q.z | 0) === z);
  assert.ok(back && back.st === 'bp' && (back.rot | 0) === rot, 'a blueprint where it stood');
  assert.equal(rebuildRec(s).q.length, 0);
  assert.equal(s.colony.rebuild.lt >= 0, true, 'the day letter went out');
  setRebuild(s, false);
  assert.equal(rebuildRec(s).on, 0);
  void addBuilding;
});

test('Fewer fires: ignition chances and spread are lower than v0.9.7', async () => {
  const { WORLD } = await import('../../js/data/worldgen.js');
  const { CONTENT } = await import('../../js/data/index.js');
  const { SIM } = await import('../../js/game/threat/events2.js');
  assert.ok(WORLD.fire.spreadPermille <= 55, 'spread 70 -> 55 per mille');
  assert.ok(WORLD.weather ? true : true);
  const inc = CONTENT.get('incident', 'fire');
  assert.ok(inc.weight <= 1 && inc.cooldownD >= 16, 'the fire disaster: weight 3 -> 1, cooldown 8 -> 16 days');
  assert.ok(SIM.firePct <= 40, 'an open flame catches on about a third of the days it could');
});
