// What people and the world do over weeks of play: a people's own need is met, herds stand on ground and leave again,
// disasters come one at a time, and every line and job has words.
//   node --test tools/tests/weeks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { FIX, SCHED } from '../../js/game/core/schema.js';
import { W, H, PLANE, N, TER, TER_WATER, ctrW, idx, zS } from '../../js/game/core/grid.js';
import { TICKS_PER_DAY as D1, TICKS_PER_HOUR as H1 } from '../../js/game/core/time.js';
import { setTerrain, setPlant, compOf } from '../../js/game/world/terrain.js';
import { spawn as spawnItem } from '../../js/game/work/items.js';
import { colTile } from '../../js/game/work/reserve.js';
import { all, variants } from '../../js/game/colony/defs.js';
import { chronLine } from '../../js/game/colony/chronicle.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import * as NE from '../../js/game/people/needs.js';
import { seekNeedJob } from '../../js/game/people/needjobs.js';
import { ANIMALS, spawnAnimal, spawnHerd, herdAnimals, animVoxel, groundAt, openGround } from '../../js/game/animals/spawn.js';
import { SIM, SIM_RULES, simDay } from '../../js/game/threat/events2.js';
import { incidentDef } from '../../js/game/threat/incidents.js';
import { jobText } from '../../js/ui/colonistui.js';

installSim({ stage: '2', reset: true, checks: false });
const hold = (seed) => { const s = foundColony({ seed, name: 'Weeks', w: 128, d: 20 }); s.st.v = 2; return s; };
/** One person of a people beside the plaza, awake all day, with their own need at `v`. */
function person(s, anc, v) {
  const hb = centrePlaza(s), c = spawnColonist(s, generateColonist(s, { anc }), hb.x + 3, hb.y + 3);
  c.z = zS; c.sched = c.sched.map(() => SCHED.WORK); c.custom = true;
  NE.ensureXNeeds(c); c.need[NE.XNEED_BASE] = v * FIX;
  return c;
}
/** Tick until fn() or n ticks; true when fn() held. */
const until = (s, n, fn) => { for (let k = 0; k < n; k++) { tick(s); if (fn()) return true; } return false; };

test('a people\'s own need: Tarnfolk go to the water, and come back when they are refreshed', () => {
  const s = hold('WEEKS-damp'), c = person(s, 'tarnfolk', 20);
  assert.equal(NE.sourceOf(s, c, 'damp'), false, 'they stand on dry land');
  assert.equal(seekNeedJob(s, c, 10), null, 'nothing to do above the line');
  const hb = centrePlaza(s);
  setTerrain(s, idx(hb.x + 12, hb.y + 3, zS), TER.SHALLOW);
  assert.ok(until(s, 2 * H1, () => c.job && c.job.type === 'seekNeed'), 'they go before they work');
  assert.ok(until(s, 4 * H1, () => NE.xneedOf(c, 'damp') >= 80 * FIX), `refreshed (${NE.xneedOf(c, 'damp') / FIX})`);
  assert.ok(NE.sourceOf(s, c, 'damp') || c.job.type !== 'seekNeed');
  assert.ok(until(s, H1, () => !c.job || c.job.type !== 'seekNeed'), 'and then they are done');
});

test('people with nothing to do stroll about the hold, and still take work at once', () => {
  const s = hold('WEEKS-idle'); s.rules = 2;
  for (const c of s.col) { c.prio = c.prio.map(() => 0); c.custom = true; c.sched = c.sched.map(() => SCHED.WORK); }
  const at = new Map(s.col.map((c) => [c.id, new Set()]));
  for (let k = 0; k < 10 * H1; k++) { tick(s); for (const c of s.col) if (c.job && c.job.type === 'idle' && c.job.toils[c.job.i].t === 'idlewait') at.get(c.id).add(colTile(c)); }
  for (const [id, set] of at) assert.ok(set.size >= 3, `${id} stood on ${set.size} tiles in ten hours`);
});

test('no two people in the hold go by the same name', () => {
  const s = hold('WEEKS-names');
  for (let k = 0; k < 20; k++) spawnColonist(s, generateColonist(s, { anc: 'greyborn' }), 40, 40);
  const names = s.col.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
});

test('a Chronicle line reads as a sentence whatever the kind is', () => {
  const line = (id, a) => chronLine([0, 'x', id, a]);
  assert.equal(line('chron_born', { kind: 'Goat' }), 'A goat was born in the pens.');
  assert.equal(line('chron_tamed', { tamer: 'Hal', kind: 'ice_hare' }), 'Hal tamed an ice hare.');
  assert.match(line('chron_visitor', { name: 'Tobin', kind: 'pilgrim of the Ostholt League', entry: 'by the vale road' }), /Ostholt League/);
});

test('a herd comes in on open ground, never in deep water or the air, and leaves the land again', () => {
  const s = hold('WEEKS-herd');
  while (s.tick < 10) tick(s);
  // a lake along the west edge with one dry tile
  let at = -1;
  for (let y = 4; y < H - 4 && at < 0; y++) { const i = groundAt(s, 0, y); if (openGround(s, i) && openGround(s, groundAt(s, 1, y)) && compOf(s, i, 0) === compOf(s, groundAt(s, 5, y), 0)) at = i; }
  assert.ok(at >= 0);
  const y0 = ((at % PLANE) / W) | 0;
  for (const [x, y] of [[1, y0 - 1], [0, y0 - 1], [1, y0 + 1], [0, y0 + 1]]) { const i = groundAt(s, x, y); if (openGround(s, i)) setTerrain(s, i, TER.DEEP); }
  const herd = spawnHerd(s, 'deer', 12, at);
  assert.equal(herd.length, 12);
  for (const a of herd) assert.ok(openGround(s, animVoxel(a)), `${a.id} stands on ground`);
  assert.ok(new Set(herd.map(animVoxel)).size === 12, 'each on its own tile');
  // one an older version put in the water steps ashore
  const lost = spawnAnimal(s, 'deer', 1, y0 + 1, { z: (groundAt(s, 1, y0 + 1) / PLANE) | 0 });
  assert.equal(s.rt.walkCost[animVoxel(lost)], 0);
  assert.ok(until(s, 40, () => openGround(s, animVoxel(lost))), 'ashore');
  spawnHerd(s, 'deer', 12, at);
  const n0 = herdAnimals(s).length;
  assert.ok(n0 > ANIMALS.wildMax);
  assert.ok(until(s, 4 * D1, () => herdAnimals(s).length <= ANIMALS.wildMax), `the herd moved on (${n0} to ${herdAnimals(s).length})`);
});

test('one disaster a day, told as it is', () => {
  const s = hold('WEEKS-bad');
  s.tick = 3 * D1 + SIM.hour * H1;
  const hb = centrePlaza(s), crop = all('plant').findIndex((p) => p.kind === 'crop') + 1;
  spawnItem(s, 'berries', null, 0, 75, hb.x + 9, hb.y + 9, { z: zS });
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) setPlant(s, idx(hb.x - 14 + dx, hb.y + dy, zS), crop, 200);
  const due = Object.keys(SIM_RULES).filter((id) => incidentDef(id).cat === 'disaster' && SIM_RULES[id].when(s) !== null);
  const first = simDay(s).filter((id) => incidentDef(id).cat === 'disaster');
  assert.ok(due.length >= 1 && first.length === 1, `${due} due, ${first} came`);
  // a pocket of foul air needs a pick
  assert.equal(SIM_RULES.foul_air_pocket.when(s), null);
  assert.ok(!/\{|\b1 hours\b/.test(variants('inc_flood_now')[0]));
});

const files = (dir) => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : e.name.endsWith('.js') ? [readFileSync(new URL(dir + e.name, import.meta.url), 'utf8')] : []));
const SRC = files('../../js/game/').join('\n');

test('every Chronicle line the sim writes has words', () => {
  const ids = new Set([...SRC.matchAll(/addChron\(s, '\w+', '(\w+)'/g)].map((m) => m[1]));
  assert.ok(ids.size > 30, `${ids.size} ids`);
  for (const id of ids) assert.notEqual(chronLine([0, 'x', id, {}]), id, id);
});

const BREAKS = new Set(['order', 'sulk', 'hide', 'tantrum', 'darkwander', 'insult', 'whispered', 'catatonic', 'firestarter', 'theft']);   // "Having a break", or an order's own words
test('every job a person can have is named in words on their card', () => {
  const made = [...SRC.matchAll(/makeJob\('(\w+)'/g), ...SRC.matchAll(/workplaceGiver\(\{\s*id: '(\w+)'/g)].map((m) => m[1]);
  const c = { hp: {}, job: null };
  for (const type of new Set(made)) {
    if (type === 'idle' || BREAKS.has(type)) continue;
    c.job = { type, k: 'damp', toils: [] };
    assert.notEqual(jobText(c), type.charAt(0).toUpperCase() + type.slice(1), type);
  }
});
