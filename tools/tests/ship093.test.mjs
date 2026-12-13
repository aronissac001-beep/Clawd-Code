// v0.9.3 W8-SHIP: the three W8 flags on, the What is new set, and the glue between the W8 steps.
//   node --test tools/tests/ship093.test.mjs
// Oracle: CHILD2, SEASONS2 and GUESTS2 are on and the Lesson bench is buildable; the v093 What is new set has four cards
// with text; children play in the snow under the open sky and go to watch a show in the tavern; a guest whose stay ends
// in deep snow is snowed in (a day at a time, capped) and goes once the snow is gone; staying guests join Harvest Home
// (eaters and music) and not the other festivals; the wave fixture v10-w8-snow loads, keeps its hash and plays on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { installContent, def } from '../../js/game/core/content.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { stateHash } from '../../js/game/core/state.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { idx, ctrW, tx, ty } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY, dayOf } from '../../js/game/core/time.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { stepJob } from '../../js/game/work/toils.js';
import { spawn } from '../../js/game/work/items.js';
import { pendingLetters, answer } from '../../js/game/threat/letters.js';
import { skyOpen } from '../../js/game/world/weather.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { VISITS } from '../../js/data/visitors.js';
import { GUESTS2 } from '../../js/data/guests.js';
import { TAV } from '../../js/data/tavern.js';
import { DECK } from '../../js/ui/intros.js';
import { WHATSNEW_TEXT } from '../../js/data/text/help.js';
import * as VS from '../../js/game/colony/visitors.js';
import * as TV from '../../js/game/colony/tavern.js';
import * as G from '../../js/game/colony/guests.js';
import * as F from '../../js/game/colony/festivals.js';
import * as FM from '../../js/game/people/family.js';
import * as CH from '../../js/game/people/childhood.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const REG = buildRegistry(ENTRIES);
function colony(seed) {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  G.installGuests2();
  const s = foundColony({ seed, name: 'Ship Hold' });
  s.st.queue.length = 0;
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; c.path = null; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
function hold(seed) {
  const s = colony(seed), hb = centrePlaza(s), size = 7;
  const [x0, y0] = findSite(s, hb.x + 6, hb.y + 6, size, size, 1);
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) completeBuilding(s, addBuilding(s, x === x0 + 3 && y === y0 + size - 1 ? 'door' : 'wall', x, y, 0, 'granite'));
  }
  for (const [fx, fy, d] of [[1, 1, 'statue'], [5, 1, 'statue'], [3, 4, 'dicetable'], [1, 4, 'table']]) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = 4; completeBuilding(s, o); }
  for (let k = 0; k < 3; k++) tick(s);
  // drink, or the guests leave a dry tavern
  const [ax, ay] = findSite(s, hb.x - 12, hb.y - 10, 8, 1, 1);
  for (let k = 0, n = 200; k < 8 && n > 0; k++) {
    const b = addBuilding(s, 'shelf', ax + k, ay, 0, 'granite'); completeBuilding(s, b);
    for (let j = 0; j < 3 && n > 0; j++) { const m = Math.min(25, n); spawn(s, 'ale', null, 2, m, b.x, b.y); n -= m; }
  }
  for (let k = 0; k < 2; k++) tick(s);
  const at = idx(x0 + 3, y0 + 3, hb.z | 0);
  let loc = TV.defineLoc(s, at);
  if (!loc) { loc = { id: 1, kind: 'tav', name: 'The Patient Ox', at, closed: false, rules: TV.defaultRules(), keeper: null, perf: [], rooms: [], renown: 0, tier: 3, night: -1, kegs: [], sv: 0, bd: -1, dry: -1 }; s.colony.tav = { v: 1, seq: 2, locs: [loc], works: [], stat: [0, 0, 0, 0] }; }
  loc.tier = 3;
  return { s, loc };
}
const party = (n = 1, id = -1) => ({ id, k: 'guest', civ: 'league', site: null, src: ['league', null, -1, -1], path: [0], why: 'Why: your tavern.', n, tier: 3, people: null });
const atDay = (s, d = 1) => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + d) * TICKS_PER_DAY + VISITS.hour * TICKS_PER_HOUR; VS.visitorsDay(s); };
const stayer = (s, kind = 'bard') => {
  const [v] = VS.arriveGuests(s, party(1));
  for (const l of pendingLetters(s).filter((x) => x.data && x.data.k === 'gst2stay')) answer(s, l, 0);
  v.kind = kind;
  return v;
};
const snow = (s, pack) => { s.colony.world.sea2 = { v: 1, pack, fy: -1, hy: -1 }; };
function makeChild(s, age = 7) {
  const [a, b, ch] = s.col;
  a.age = 34; b.age = 36; ch.age = age;
  FM.ensureFamily(s).kids.push([ch.id, 0, a.id, b.id, 0]);
  return ch;
}
function runJob(s, col, max = 20000) {
  for (let k = 0; k < max && col.job; k++) {
    const toil = col.job.toils[col.job.i];
    if (toil && toil.t === 'goto') { col.x = ctrW(tx(toil.i)); col.y = ctrW(ty(toil.i)); col.path = null; col.job.i++; col.job.work = 0; continue; }
    stepJob(s, col);
    if (k % 50 === 0) s.tick++;
  }
}
const hasThought = (c, id) => JSON.stringify(c.thoughts || []).includes(id);

test('W8-SHIP: CHILD2, SEASONS2 and GUESTS2 are on; the Lesson bench is buildable; the v093 What is new set', () => {
  const flags = readFileSync(new URL('../../js/game/core/flags.js', import.meta.url), 'utf8');
  for (const f of ['CHILD2', 'SEASONS2', 'GUESTS2']) assert.match(flags, new RegExp(`^export const ${f} = true;`, 'm'), f);
  installSim({ stage: '2', reset: true });
  assert.equal(def('structure', 'school_bench').stage, '2');
  const set = DECK.filter((c) => c.set === 'v093').map((c) => c.id);
  assert.deepEqual(set, ['kids93', 'seasons93', 'guests93', 'settlers93']);
  for (const id of set) { const t = WHATSNEW_TEXT.cards[id]; assert.ok(t && t.title && t.how.length > 60 && t.how.length <= 220, `${id}: ${t && t.how.length}`); }
  assert.ok(/turn them away/.test(WHATSNEW_TEXT.cards.settlers93.how), 'the migrant fix in plain words');
});

test('W8 glue: children play in the snow under the open sky (SEASONS2 snowpack), not on bare ground', () => {
  const s = colony('SHIP-snow');
  const ch = makeChild(s);
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  const kinds = (n) => { const out = []; for (let h = 0; h < n; h++) { s.tick += TICKS_PER_HOUR; const j = CH.childJob(s, ch); if (j) out.push(j); } return out; };
  snow(s, 0);
  assert.ok(!kinds(24).some((j) => j.play === 'snow'), 'no snow, no snow play');
  snow(s, 150);
  const js = kinds(48), sj = js.filter((j) => j.play === 'snow');
  assert.ok(sj.length >= 6, `snow play on many hours: ${sj.length} of ${js.length}`);
  assert.ok(js.some((j) => j.play !== 'snow'), 'other play still happens');
  for (const j of sj) assert.ok(skyOpen(s, j.toils[0].i), 'under the open sky');
  ch.job = sj[0];
  runJob(s, ch);
  assert.ok(hasThought(ch, 'kid2_snow'), 'Played in the snow');
});

test('W8 glue: children go to watch a show at the tavern (a staying guest performer); the guest performs for them', async () => {
  const { s, loc } = hold('SHIP-watch');
  const v = stayer(s, 'bard');
  const ch = makeChild(s);
  const [from] = TAV.hours[TV.defaultRules()[4]] || TAV.hours.evening;
  s.tick = (dayOf(s.tick) + 1) * TICKS_PER_DAY + (from + 1) * TICKS_PER_HOUR;
  s.colony.world.sea2 = undefined;
  const PF = await import('../../js/game/people/perform.js');
  const j = CH.childJob(s, ch);
  assert.ok(j && j.play === 'watch', `locs ${PF.showLocs(s).length}, hour ${(s.tick / TICKS_PER_HOUR) % 24}, rules ${JSON.stringify(loc.rules)}, v ${JSON.stringify({ k: v.kind, st: v.g2.st, loc: v.loc, at: v.at })}`);
  assert.ok(j && j.play === 'watch', `a watch job: ${j && j.play}`);
  assert.equal(s.rt.room[j.toils[0].i], s.rt.room[loc.at], 'in the tavern room');
  v.g2.pd = dayOf(s.tick);
  const j2 = CH.childJob(s, ch);
  assert.ok(!j2 || j2.play !== 'watch', 'the guest has played today: no show to watch');
});

test('W8 glue: a guest whose stay ends in deep snow is snowed in, then goes when the snow is gone', () => {
  const { s } = hold('SHIP-snowin');
  const v = stayer(s, 'scholar');
  v.leave = dayOf(s.tick) + 1;
  snow(s, 200);
  atDay(s);
  assert.ok(VS.visitorById(s, v.id), 'snowed in');
  assert.ok(v.g2.did.some((d) => d[0] === 'snow'));
  assert.match(G.didText(v.g2.did), /snowed in/);
  for (let d = 0; d < GUESTS2.snowMaxDays + 3 && VS.visitorById(s, v.id); d++) atDay(s);
  assert.ok(!VS.visitorById(s, v.id) || VS.visitorById(s, v.id).g2.st !== 'stay', `goes after at most ${GUESTS2.snowMaxDays} snow days`);
  assert.equal(v.g2.sn, GUESTS2.snowMaxDays);
  const { s: s2 } = hold('SHIP-snowin');
  const v2 = stayer(s2, 'scholar');
  v2.leave = dayOf(s2.tick) + 1;
  snow(s2, 0);
  atDay(s2);
  assert.ok(!VS.visitorById(s2, v2.id) || VS.visitorById(s2, v2.id).g2.st !== 'stay', 'no snow: the stay ends on its day');
});

test('W8 glue: staying guests join Harvest Home (eaters and music), and only the harvest festivals', () => {
  const { s } = hold('SHIP-fest');
  const v = stayer(s, 'bard');
  const hh = def('festival', 'harvest_home'), ft = def('festival', 'first_thaw');
  assert.ok(F.HARVEST_FESTS.includes('harvest_home') && F.HARVEST_FESTS.includes('leaf_fall_fair'));
  const r = F.holdFestival(s, hh);
  assert.ok(r && r.guests === 1, `one guest at Harvest Home: ${r && r.guests}`);
  assert.ok(v.g2.did.some((d) => d[0] === 'fest' && d[2] === hh.name), 'noted in what they did');
  assert.match(G.didText(v.g2.did), /joined Harvest Home/);
  const r2 = F.holdFestival(s, ft);
  assert.equal(r2.guests, undefined, 'First Thaw is not a harvest festival');
  G.setGuests2(false);
  try { const r3 = F.holdFestival(s, hh); assert.equal(r3.guests, undefined, 'GUESTS2 off: no guests'); } finally { G.setGuests2(null); }
});

test('W8-SHIP: a settler wave that joins brings its own stores (20 days a head)', async () => {
  const A = await import('../../js/game/threat/arrivals.js');
  const s = colony('SHIP-wave');
  const stores = () => s.items.reduce((n, it) => n + (it && it.k === 'provisions' ? it.n : 0), 0);
  const n0 = s.col.length, p0 = stores();
  A.waveArrive(s, { src: ['road', null, -1, -1], n: 3, wave: 1 });
  const l = pendingLetters(s).find((x) => x.data && x.data.k === 'joinw');
  assert.ok(l && l.deflt === 0, 'the letter defaults to Accept');
  answer(s, l, 0);
  assert.equal(s.col.length, n0 + 3);
  assert.equal(stores() - p0, Math.ceil((A.WAVE_STORE_DAYS * 33 * 3) / 33), `${stores() - p0} founding stores`);
  const s2 = colony('SHIP-wave');
  A.waveArrive(s2, { src: ['road', null, -1, -1], n: 3, wave: 1 });
  answer(s2, pendingLetters(s2).find((x) => x.data && x.data.k === 'joinw'), 1);
  assert.equal(s2.col.length, n0, 'refused: nobody, no stores');
});

test('W8-SHIP fixture v10-w8-snow: a real v0.9.3 winter hold loads, keeps its hash, has its snowpack and plays on', async () => {
  const { loadBlob, saveBlob } = await import('../../js/game/save/colonysave.js');
  const side = JSON.parse(readFileSync(new URL('../fixtures/v10-w8-snow.json', import.meta.url), 'utf8'));
  installSim({ stage: '2', reset: true });
  const s = await loadBlob(new Uint8Array(readFileSync(new URL('../fixtures/v10-w8-snow.ecsave', import.meta.url))));
  assert.equal(stateHash(s), side.hashAtSave);
  assert.ok(s.colony.world.sea2 && s.colony.world.sea2.pack > 0, `a snowpack: ${JSON.stringify(s.colony.world.sea2)}`);
  for (let t = 0; t < 600; t++) tick(s);
  const r = await loadBlob(await saveBlob(s));
  assert.equal(stateHash(r), stateHash(s), 'save and reload keep the hash');
});
