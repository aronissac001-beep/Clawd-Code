// Step T.2 (docs/TAVERN.md 2.1-2.3, 2.5, 2.6, 2.9): the tavern location, keeper, service, drink and brawls. Owners K, E, F.
//   node --test tools/tests/tavern.test.mjs
// Oracle (scripted here): a broken room closes the location and a rebuilt one reopens it with the same id; serving rate =
// min(cups, keeper rate) in a scene; kegs refill below 25 %; the inebriation bands apply exactly at 25/55/80; a brawl
// only with a Drunk pair at opinion <= -20, at most 1 a day; Disorder escalates to Assault on a downed fighter; tiers
// rise only with their needs met. And: a hold with no location writes no record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, findSite } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { addBuilding, removeBuilding } from '../../js/game/core/apply.js';
import { WORK_IDS } from '../../js/game/core/schema.js';
import { idx } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { completeBuilding } from '../../js/game/work/construct.js';
import { rebuildFromJobs } from '../../js/game/work/reserve.js';
import { spawn } from '../../js/game/work/items.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { SK } from '../../js/game/people/skills.js';
import { addOpinion } from '../../js/game/people/social.js';
import { NEED } from '../../js/game/people/needs.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { TAV, TIERS, INE } from '../../js/data/tavern.js';
import * as J from '../../js/game/colony/justice.js';
import * as TV from '../../js/game/colony/tavern.js';
import * as DR from '../../js/game/people/drink.js';
import { KEG_GIVER, kegJob, TAVERN_GIVERS } from '../../js/game/work/givers/tavern.js';
import { makeJob } from '../../js/game/work/jobs.js';
import { hourOf } from '../../js/game/core/time.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const REG = buildRegistry(ENTRIES);
function colony(seed = 'T2-tavern') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  J.installJustice();                                   // installs the tavern (system, drink hook, givers)
  const s = foundColony({ seed, name: 'Tap Hold' });
  for (const c of s.col) { c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; c.age = 30; }
  s.rt.res = rebuildFromJobs(s);
  return s;
}
const hearth = (s) => centrePlaza(s);
/** A walled room (size x size) with furniture [[fx, fy, def, q]]; returns its tiles and walls. */
function room(s, furn, dx, dy, size = 7) {
  const hb = hearth(s), z = hb.z | 0;
  const [x0, y0] = findSite(s, hb.x + dx, hb.y + dy, size, size, 1);
  const walls = [];
  for (let x = x0; x < x0 + size; x++) for (let y = y0; y < y0 + size; y++) {
    if (x === x0 || y === y0 || x === x0 + size - 1 || y === y0 + size - 1) {
      const door = x === x0 + 3 && y === y0 + size - 1;
      const w = addBuilding(s, door ? 'door' : 'wall', x, y, 0, door ? null : 'granite'); completeBuilding(s, w); if (!door) walls.push(w);
    }
  }
  const b = [];
  for (const [fx, fy, d, q = 4] of furn) { const o = addBuilding(s, d, x0 + fx, y0 + fy, 0, 'granite'); o.q = q; completeBuilding(s, o); b.push(o); }
  for (let k = 0; k < 3; k++) tick(s);
  return { x0, y0, z, i: idx(x0 + 3, y0 + 3, z), b, walls, tile: (fx, fy) => idx(x0 + fx, y0 + fy, z) };
}
const taproom = (s) => room(s, [[1, 1, 'statue'], [5, 1, 'statue'], [3, 4, 'dicetable'], [1, 4, 'table'], [5, 5, 'tapkeg'], [4, 5, 'tapkeg']], 6, 6);
const bedroom = (s, dx = -14, dy = 6) => room(s, [[1, 1, 'statue'], [3, 3, 'bed']], dx, dy, 6);
const place = (c, i, s) => { c.x = (i % s.w) * 32 + 16; c.y = (((i % (s.w * s.h)) / s.w) | 0) * 32 + 16; c.z = (i / (s.w * s.h)) | 0; };
function addCol(s) { const h = hearth(s), c = generateColonist(s); spawnColonist(s, c, h.x, h.y + 2); c.age = 30; c.anc = 'human'; c.custom = true; c.prio = new Uint8Array(WORK_IDS.length); c.job = null; return c; }
const atJoy = (c) => { c.job = { type: 'joy', joy: 'games', need: true, toils: [], ti: 0, work: 0, target: -1 }; c.need[NEED.joy] = 10 * 100; };

test('T.2 inebriation bands apply exactly at 25 / 55 / 80; a drink adds joy x 4; it falls 6 an hour', () => {
  assert.deepEqual(INE.bands.map((b) => b.at), [25, 55, 80]);
  const want = [[0, null], [24, null], [25, 'merry'], [54, 'merry'], [55, 'drunk'], [79, 'drunk'], [80, 'sodden'], [255, 'sodden']];
  for (const [v, b] of want) assert.equal(DR.bandOf(v), b, `ine ${v}`);
  const s = colony('T2-ine');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  assert.ok(loc);
  const c = s.col[0];
  assert.equal(DR.ineOf(s, c), 0);
  const x = DR.drinkAt(s, c, 'ale');
  assert.equal(x.ine, 24, 'ale: joy 6 x 4');
  assert.equal(DR.colBand(s, c), null);
  DR.setIne(s, c, 54); assert.equal(DR.workPct(s, c), 100); assert.equal(DR.joyGainPct(s, c), 120);
  DR.setIne(s, c, 55); assert.equal(DR.workPct(s, c), 75); assert.equal(DR.walkPct(s, c), 90); assert.equal(DR.performMod(s, c), -15); assert.ok(DR.canBrawl(s, c));
  DR.setIne(s, c, 79); assert.equal(DR.isSodden(s, c), false);
  DR.setIne(s, c, 80); assert.equal(DR.isSodden(s, c), true);
  assert.ok(DR.soddenJob(s, c), 'Sodden: sleeps it off');
  DR.decayIne(s); assert.equal(DR.ineOf(s, c), 74);
  DR.setIne(s, c, 5); DR.decayIne(s); assert.equal(DR.ineOf(s, c), 0); assert.ok(!(c.id in s.colony.tav.ine), 'an entry at 0 vanishes');
});

test('a broken room closes the location and a rebuilt one reopens it with the same id', () => {
  const s = colony('T2-room');
  const r = taproom(s);
  assert.equal(TV.defineWhy(s, s.rt.room[r.i]), null);
  const loc = TV.defineLoc(s, r.i);
  assert.ok(loc && loc.id === 1 && loc.name.length > 0 && loc.name.length <= TAV.nameMax, loc && loc.name);
  assert.equal(TV.defineWhy(s, s.rt.room[r.i]), 'taken');
  assert.equal(loc.kegs.length, 2, 'the two tap kegs in the room');
  const toHour = () => { s.tick = (Math.floor(s.tick / TICKS_PER_HOUR) + 1) * TICKS_PER_HOUR; TV.tavernSystem(s); };
  toHour();
  assert.equal(loc.closed, false);
  const w = r.walls[3], wx = w.x, wy = w.y;
  removeBuilding(s, w);
  for (let k = 0; k < 30; k++) tick(s);
  toHour();
  assert.equal(loc.closed, true, 'closed: no room over the anchor');
  assert.equal(TV.isOpen(s, loc, 20), false, 'no service while closed');
  assert.equal(TV.locsOf(s).length, 1, 'never deleted');
  const w2 = addBuilding(s, 'wall', wx, wy, 0, 'granite'); completeBuilding(s, w2);
  for (let k = 0; k < 30; k++) tick(s);
  toHour();
  assert.equal(loc.closed, false, 'reopened');
  assert.equal(TV.locsOf(s)[0].id, 1, 'the same id');
  assert.equal(loc.kegs.length, 2);
});

test('serving rate = min(cups, keeper rate) in a scene; with no keeper drinkers fetch their own at joy x0.7', () => {
  const s = colony('T2-serve');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  while (s.col.length < 14) addCol(s);
  const [keeper, ...rest] = s.col;
  const guests = rest.slice(0, 12);
  for (const c of guests) c.anc = 'human';                           // nobody abstains here (tea pours no keg)
  keeper.sk[SK.social][0] = 4;                                        // 6 + 4 / 2 = 8 an hour
  assert.ok(TV.setPost(s, loc.id, 'keeper', keeper.id));
  assert.equal(TV.postOf(s, keeper.id).post, 'keeper');
  place(keeper, r.tile(2, 2), s);
  const spots = [[1, 2], [2, 3], [3, 2], [4, 2], [5, 2], [1, 3], [3, 3], [4, 3], [5, 3], [2, 5], [3, 5], [1, 5]];
  guests.forEach((c, k) => { place(c, r.tile(...spots[k]), s); atJoy(c); });
  for (let k = 0; k < 20; k++) spawn(s, 'ale', null, 2, 25, hearth(s).x - 3, hearth(s).y - 3 - k);
  // no keg stock: the keeper pours at half rate (4)
  spawn(s, 'woodmug', null, 2, 3, r.x0 + 2, r.y0 + 1);
  assert.equal(TV.vesselsIn(s, s.rt.room[r.i]).n, 3);
  assert.equal(TV.keeperRate(s, loc), 4);
  assert.equal(TV.serveRate(s, loc), 3, 'min(3 cups, 4)');
  assert.equal(TV.serveHour(s, loc), 3);
  spawn(s, 'woodmug', null, 2, 7, r.x0 + 2, r.y0 + 1);              // 10 cups
  for (const c of guests) atJoy(c);
  assert.equal(TV.serveRate(s, loc), 4, 'min(10 cups, 4)');
  assert.equal(TV.serveHour(s, loc), 4);
  // the kegs hold drink: the keeper pours 8
  loc.kegs[0][1] = 'ale'; loc.kegs[0][2] = 25;
  for (const c of guests) atJoy(c);
  assert.equal(TV.keeperRate(s, loc), 8);
  assert.equal(TV.serveRate(s, loc), 8, 'min(10 cups, 8)');
  assert.equal(TV.serveHour(s, loc), 8);
  assert.equal(loc.kegs[0][2], 17, 'poured from the keg');
  // the keeper steps out: drinkers fetch their own, rate = cups, joy x0.7
  place(keeper, hearth(s).x + 1 + (hearth(s).y + 3) * s.w, s);
  assert.equal(TV.keeperHere(s, loc), null);
  for (const c of guests) { atJoy(c); DR.setIne(s, c, 0); }
  assert.equal(TV.serveRate(s, loc), 10);
  const j0 = guests[0].need[NEED.joy];
  assert.equal(TV.serveHour(s, loc), 10);
  assert.equal(guests[0].need[NEED.joy] - j0, Math.floor((24 * 70) / 100) * 100, 'joy x0.7');
  console.log(`served: stat ${s.colony.tav.stat[0]}, renown ${loc.renown}`);
  assert.equal(s.colony.tav.stat[0], 25);
  assert.equal(loc.renown, 2, '+1 per 10 drinks');
});

test('kegs refill below 25 %: the keg giver finds one at 6 of 25 and not at 7, and the job fills it', () => {
  const s = colony('T2-keg');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  const c = s.col[0];
  c.prio[WORK_IDS.indexOf('haul')] = 1;
  for (let k = 0; k < 2; k++) spawn(s, 'ale', null, 2, 25, hearth(s).x - 3, hearth(s).y - 3 - k);
  for (const k of loc.kegs) { k[1] = 'ale'; k[2] = 7; }
  assert.equal(TV.kegLow([0, 'ale', 7]), false);
  assert.equal(TV.kegLow([0, 'ale', 6]), true);
  assert.equal(KEG_GIVER.candidates(s, c, 8).length, 0, 'at 7 of 25: no refill');
  loc.kegs[0][2] = 6;
  const cands = KEG_GIVER.candidates(s, c, 8);
  assert.equal(cands.length, 1, 'at 6 of 25: one keg to refill');
  const plan = kegJob(s, c, cands[0]);
  assert.ok(plan, 'a refill job');
  assert.equal(plan.job.toils[1].n, 19, 'fetches what fits');
  // a keeper refills their own kegs; another colonist does not
  const other = s.col[1];
  assert.ok(TV.setPost(s, loc.id, 'keeper', c.id));
  assert.equal(KEG_GIVER.candidates(s, other, 8).length, 0, 'the keeper refills');
  // run it: the keeper walks, fetches and pours
  for (const o of s.col) o.job = null;
  for (let k = 0; k < 2 * TICKS_PER_HOUR && loc.kegs[0][2] < 25; k++) tick(s);
  console.log(`keg after the refill: ${loc.kegs[0][2]} ${loc.kegs[0][1]}`);
  assert.equal(loc.kegs[0][2], 25, 'filled');
});

test('a brawl only with a Drunk pair at opinion <= -20, at most 1 a day', () => {
  const s = colony('T2-brawl');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  const [a, b, w] = s.col;
  place(a, r.tile(2, 2), s); place(b, r.tile(3, 2), s); place(w, r.tile(4, 3), s);
  addOpinion(s, a.id, b.id, -19);
  DR.setIne(s, a, 60);
  assert.equal(TV.brawlChance(s, a, b, false), 0, 'opinion -19: no');
  addOpinion(s, a.id, b.id, -1);
  assert.equal(TV.brawlChance(s, a, b, false), 40, 'one Drunk at -20');
  DR.setIne(s, a, 54);
  assert.equal(TV.brawlChance(s, a, b, false), 0, 'Merry is not Drunk');
  DR.setIne(s, a, 55); DR.setIne(s, b, 55);
  assert.equal(TV.brawlChance(s, a, b, false), 60, 'both Drunk');
  assert.equal(TV.brawlChance(s, a, b, true), 30, 'halved when watched');
  // other pairs never brawl (opinion 0)
  assert.equal(TV.brawlChance(s, a, w, false), 0);
  // 40 days of hourly checks: some brawls, never two a day, never another pair
  const byDay = new Map();
  for (let d = 0; d < 40; d++) for (let h = 16; h <= 23; h++) {
    s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + (h === 16 ? 1 : 0)) * TICKS_PER_DAY + h * TICKS_PER_HOUR;
    for (const c of [a, b]) { c.hp.wounds.length = 0; c.hp.down = false; c.hp.parts = c.hp.parts.map(() => 40); DR.setIne(s, c, 60); place(c, r.tile(c === a ? 2 : 3, 2), s); }
    const x = TV.brawlCheck(s, loc);
    if (x) { const day = Math.floor(s.tick / TICKS_PER_DAY); byDay.set(day, (byDay.get(day) || 0) + 1); assert.deepEqual(x.map((c) => c.id).sort(), [a.id, b.id].sort()); }
  }
  const n = [...byDay.values()].reduce((p, q) => p + q, 0);
  console.log(`brawls in 40 evenings: ${n} on ${byDay.size} days`);
  assert.ok(n >= 1, 'a brawl happens');
  assert.ok([...byDay.values()].every((v) => v <= 1), 'at most one a day');
  assert.ok(s.colony.cases.some((k) => k.kind === 'disorder'), 'a Disorder case');
  assert.ok(w.thoughts.some((t) => t[0] === 'tav_brawl_seen'), 'the witness saw it');
});

test('Disorder escalates to Assault on a downed fighter', () => {
  const s = colony('T2-assault');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  while (s.col.length < 4) addCol(s);
  const [a, b, c, d] = s.col;
  place(a, r.tile(2, 2), s); place(b, r.tile(3, 2), s);
  TV.brawl(s, loc, a, b);
  let ks = s.colony.cases.filter((k) => k.key === s.tick);
  assert.deepEqual(ks.map((k) => k.kind), ['disorder', 'disorder'], 'nobody downed: Disorder for both');
  assert.ok(ks.every((k) => k.sev === 1));
  // b is near the pain line: the first blow downs them, so a's case is Assault
  s.tick += TICKS_PER_HOUR;
  place(c, r.tile(2, 3), s); place(d, r.tile(3, 3), s);
  d.hp.wounds.push({ part: 2, kind: 'blunt', dmg: 80, bleed: 0, tended: 0, infected: 0, age: 0 });
  TV.brawl(s, loc, c, d);
  assert.equal(d.hp.down, true, 'downed');
  ks = s.colony.cases.filter((k) => k.key === s.tick);
  assert.equal(ks.find((k) => k.off === c.id).kind, 'assault', 'Assault for the one who downed the other');
  assert.equal(ks.find((k) => k.off === d.id).kind, 'disorder');
  // a later worse detail turns an open Disorder case into Assault
  const k0 = J.reportCrime(s, 'disorder', a, { victim: b.id, what: loc.name, key: 7 });
  const k1 = J.reportCrime(s, 'disorder', a, { victim: b.id, what: loc.name, key: 7, worse: true });
  assert.equal(k1, k0); assert.equal(k0.kind, 'assault'); assert.equal(k0.sev, 3);
});

test('tiers rise only with their needs met', () => {
  const s = colony('T2-tiers');
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  const dayStep = () => { s.tick = (Math.floor(s.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + 8 * TICKS_PER_HOUR; TV.tavernSystem(s); };
  loc.renown = 900;
  dayStep();
  assert.equal(loc.tier, 0, 'renown alone does not lift a tier');
  assert.equal(TV.tierNeed(s, loc, 1), 'keeper');
  TV.setPost(s, loc.id, 'keeper', s.col[0].id);
  dayStep();
  assert.equal(loc.tier, 0);
  assert.equal(TV.tierNeed(s, loc, 1), 'rooms');
  const br = bedroom(s);
  assert.ok(TV.setRoom(s, loc.id, br.i), TV.roomWhy(s, loc, s.rt.room[br.i]));
  assert.equal(TV.isGuestRoom(s, s.rt.room[br.i]), true);
  assert.equal(TV.rentedBeds(s, loc), 1);
  assert.equal(TV.guestCap(s, loc), 3, 'min(Taproom 3, 1 bed + 2 benches)');
  loc.renown = 900;
  dayStep();
  assert.equal(loc.tier, 1, 'Wayhouse: a keeper, a rented room, 2 kegs');
  assert.equal(TIERS[loc.tier].name, 'Wayhouse');
  assert.notEqual(TV.tierNeed(s, loc, 2), null, 'Guesthall needs more');
  loc.renown = 100;
  dayStep();
  assert.equal(loc.tier, 0, 'below the Wayhouse floor');
  assert.equal(TV.perfCap(loc), 2);
});

test('a hold with no location writes no tavern record (the legacy hashes hold)', () => {
  const s = colony('T2-none');
  for (let k = 0; k < TICKS_PER_DAY / 4; k++) tick(s);
  assert.equal(s.colony.tav, undefined);
  assert.equal(KEG_GIVER.candidates(s, s.col[0], 8).length, 0);
});

test('rules 2 (C2 job board and idle backoff): the tavern givers post only with a location; an open hour wakes a backed-off keeper and performer', () => {
  const s = colony('T-rules2');
  s.rules = 2;
  for (const g of TAVERN_GIVERS) assert.equal(typeof g.board, 'function', `${g.id} has a board`);
  for (const g of TAVERN_GIVERS) assert.equal(g.board(s), false, `${g.id}: no tavern, nothing posted`);
  const r = taproom(s), loc = TV.defineLoc(s, r.i);
  for (const g of TAVERN_GIVERS) assert.equal(g.board(s), true, `${g.id}: a location posts`);
  const [keeper, perf, other] = s.col;
  assert.ok(TV.setPost(s, loc.id, 'keeper', keeper.id));
  assert.ok(TV.setPost(s, loc.id, 'perf', perf.id));
  // run to the hour before the location opens, then park all three in a long backed-off idle wait
  const open = TAV.hours[TAV.rules.hours[TV.ruleOf(loc, 'hours')]][0];
  while (!(hourOf(s.tick) === (open + 23) % 24 && s.tick % TICKS_PER_HOUR === TICKS_PER_HOUR - 1)) tick(s);
  for (const c of [keeper, perf, other]) c.job = makeJob('idle', -1, [{ t: 'idlewait', n: 600, bo: 4 }]);
  s.rt.res = rebuildFromJobs(s);
  tick(s);                                              // the open hour's first tick: tavernSystem runs
  assert.equal(TV.isOpen(s, loc), true);
  for (const c of [keeper, perf]) assert.ok(c.job.toils[0].n <= 60 + 1 && c.job.toils[0].bo === -1, `col ${c.id} woken (n ${c.job.toils[0].n})`);
  assert.equal(other.job.toils[0].n, 600, 'a colonist with no post keeps waiting');
  // rules 1: no wake (the legacy cadence is untouched)
  s.rules = 1;
  keeper.job = makeJob('idle', -1, [{ t: 'idlewait', n: 600, bo: 4 }]);
  TV.tavernSystem({ ...s, tick: s.tick - (s.tick % TICKS_PER_HOUR) + TICKS_PER_HOUR });
  assert.equal(keeper.job.toils[0].n, 600);
});
