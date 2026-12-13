// v0.9.1: fixes after v0.9.0. Prospect letters come batched (one per order, none when nothing new), deep rock cannot be
// marked and a mark that loses its open side is dropped, fishing is tuned to a supplement (a skilled fisher on good water
// feeds two or three people), wall engravings sit on the visible face, and the engrave tile hook skips the fog's writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { W, H, TER, DESIG, ctrW } from '../../js/game/core/grid.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { mineTile, setTerrain, onTileWrite, setKnown, setFloor } from '../../js/game/world/terrain.js';
import { tryGiver } from '../../js/game/work/think.js';
import { stepJob } from '../../js/game/work/toils.js';
import { setDesig } from '../../js/game/work/windex.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { stateHash } from '../../js/game/core/state.js';
import * as E from '../../js/game/work/engrave.js';
import * as P from '../../js/game/work/prospect.js';
import * as F from '../../js/game/work/fishing.js';
import { FISH2, WATERS } from '../../js/data/fish.js';
import { faceOf, wallMask, drawEngravings } from '../../js/engine/art/engrave.js';

const on = (fn) => { E.setEngrave2(true); F.setFish2(true); try { return fn(); } finally { E.setEngrave2(null); F.setFish2(null); } };
const WI = (w) => WORK_IDS.indexOf(w);
const SI = (k) => SKILL_IDS.indexOf(k);

function rockBlock(s, n) {
  for (let y = 4; y < H - n - 4; y++) for (let x = 4; x < W - n - 4; x++) {
    let ok = true;
    for (let dy = 0; dy < n && ok; dy++) for (let dx = 0; dx < n; dx++) if (s.L.terrain[(y + dy) * W + x + dx] !== TER.ROCK) { ok = false; break; }
    if (ok) return { x, y };
  }
  return null;
}
/** The hold with a long 3 x 15 hall carved in a 21 x 9 block of rock; the first colonist (a miner) inside. */
function scene(seed = 'V091-1') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Tallmark' });
  s.st.queue.length = 0;
  tick(s);
  const b = rockBlock(s, 21) || rockBlock(s, 15);
  assert.ok(b, 'a block of rock');
  for (let y = b.y + 3; y <= b.y + 5; y++) for (let x = b.x + 3; x <= b.x + 13; x++) mineTile(s, y * W + x);
  for (let y = b.y; y < b.y + 9; y++) for (let x = b.x; x < b.x + 17; x++) { const j = y * W + x; s.L.fog[j >> 3] |= 1 << (j & 7); }
  const col = s.col[0];
  col.x = ctrW(b.x + 5); col.y = ctrW(b.y + 4); col.path = null;
  tick(s);
  for (const c of s.col) { c.job = null; c.path = null; }
  col.x = ctrW(b.x + 5); col.y = ctrW(b.y + 4);
  col.prio.fill(0); col.prio[WI('mine')] = 1; col.prio[WI('art')] = 1;
  col.sk[SI('mining')][0] = 6; col.sk[SI('art')][0] = 8;
  return { s, col, b };
}
function runJob(s, col, max = 20000) {
  for (let k = 0; k < max && col.job; k++) {
    const toil = col.job.toils[col.job.i];
    if (toil && toil.t === 'goto') { col.x = ctrW(toil.i % W); col.y = ctrW((toil.i / W) | 0); col.path = null; col.job.i++; col.job.work = 0; continue; }
    stepJob(s, col);
  }
}
const letters = (s, from) => s.rt.events.slice(from).filter((e) => e.name === 'letter');

test('v0.9.1 prospect: a whole order sends one letter that sums up every survey', () => on(() => {
  const { s, col, b } = scene();
  const L = s.L;
  // hide the rock's knowledge and plant ore near both ends of the hall's north wall
  for (let y = b.y; y < b.y + 9; y++) for (let x = b.x; x < b.x + 17; x++) { const j = y * W + x; if (L.terrain[j] === TER.ROCK) L.known[j >> 3] &= ~(1 << (j & 7)); }
  const oreId = [...new Set(Array.from(L.ore).filter((v) => v > 0))][0] || 1;
  for (const x of [b.x + 3, b.x + 13]) L.ore[(b.y + 1) * W + x] = oreId;
  // a drag over the whole north wall: deep rock is skipped, only the face row is marked
  const r = applyCommand(s, { t: 'prospect', rect: { x0: b.x + 3, y0: b.y, x1: b.x + 13, y1: b.y + 2 }, add: true });
  assert.ok(r.ok, r.reason);
  assert.equal(r.n, 11, 'the 11 face tiles of the north wall, not the rock behind them');
  const ev0 = s.rt.events.length;
  let surveys = 0;
  for (let k = 0; k < 12 && P.PROSPECT_GIVER.board(s); k++) { assert.ok(tryGiver(s, col, P.PROSPECT_GIVER)); runJob(s, col); surveys++; }
  assert.ok(surveys >= 2, `${surveys} surveys`);
  assert.equal(P.prospectPosted(s), 0, 'every mark read');
  const ls = letters(s, ev0);
  assert.equal(ls.length, 1, 'one letter for the whole order');
  assert.match(ls[0].data.text, new RegExp(`around ${surveys} marks`));
  assert.equal(s.colony.pros, undefined, 'the batch is closed');
}));

test('v0.9.1 prospect: no letter when nothing new was found; an hour-old batch is sent by the hourly tick', () => on(() => {
  const { s, col, b } = scene('V091-2');
  const L = s.L;
  for (let y = b.y; y < b.y + 9; y++) for (let x = b.x; x < b.x + 17; x++) { const j = y * W + x; if (L.terrain[j] === TER.ROCK) L.ore[j] = 0; }
  assert.ok(applyCommand(s, { t: 'prospect', rect: { x0: b.x + 4, y0: b.y + 2, x1: b.x + 4, y1: b.y + 2 }, add: true }).ok);
  let ev0 = s.rt.events.length;
  assert.ok(tryGiver(s, col, P.PROSPECT_GIVER)); runJob(s, col);
  assert.equal(letters(s, ev0).length, 0, 'plain stone: no letter');
  // a survey with a find while marks remain: the batch waits, then the hourly tick sends it
  const oreId = 1;
  L.ore[(b.y + 7) * W + b.x + 12] = oreId;
  L.known[((b.y + 7) * W + b.x + 12) >> 3] &= ~(1 << (((b.y + 7) * W + b.x + 12) & 7));
  assert.ok(applyCommand(s, { t: 'prospect', rect: { x0: b.x + 3, y0: b.y + 6, x1: b.x + 13, y1: b.y + 6 }, add: true }).ok);
  ev0 = s.rt.events.length;
  const i = (b.y + 6) * W + b.x + 12;
  P.prospectAt(s, col, i);
  assert.ok(P.prospectPosted(s) > 0, 'marks remain');
  assert.ok(s.colony.pros, 'a batch is open');
  assert.equal(letters(s, ev0).length, 0, 'no letter yet');
  const a = loadBlobSync(saveBlobSync(s));
  assert.deepEqual(a.colony.pros, s.colony.pros, 'the batch is saved');
  s.tick = (Math.floor(s.tick / TICKS_PER_HOUR) + 2) * TICKS_PER_HOUR;
  P.prospectTick(s);
  const ls = letters(s, ev0);
  assert.equal(ls.length, 1, 'the hour-old batch is sent');
  assert.equal(s.colony.pros, undefined);
}));

test('v0.9.1 marks: deep rock cannot be marked; a mark that loses its open side is dropped with one note', () => on(() => {
  const { s, b } = scene('V091-3');
  const deep = { x0: b.x, y0: b.y, x1: b.x + 1, y1: b.y + 1 };
  const r = applyCommand(s, { t: 'prospect', rect: deep, add: true });
  assert.equal(r.ok, false);
  assert.match(r.reason, /rock face/);
  // marks on the face, then the hall is walled up (the tiles beside them turn to rock again)
  const fx = b.x + 8, fy = b.y + 2, fi = fy * W + fx;
  assert.ok(applyCommand(s, { t: 'prospect', rect: { x0: fx, y0: fy, x1: fx, y1: fy }, add: true }).ok);
  assert.ok(applyCommand(s, { t: 'engrave', rect: { x0: fx + 1, y0: fy, x1: fx + 1, y1: fy }, add: true }).ok);
  for (let x = fx - 1; x <= fx + 2; x++) setTerrain(s, (fy + 1) * W + x, TER.ROCK);
  tick(s);
  const ev0 = s.rt.events.length;
  assert.equal(P.sweepMarks(s), 2);
  assert.equal(s.L.desig[fi] & DESIG.PROSPECT, 0);
  assert.equal(s.L.desig[fi + 1] & DESIG.ENGRAVE, 0);
  const ls = letters(s, ev0);
  assert.equal(ls.length, 1);
  assert.match(ls[0].data.text, /2 marks lie deep in the rock/);
  assert.equal(P.sweepMarks(s), 0, 'nothing left to drop: no second note');
}));

test('v0.9.1 fishing: a river holds 30 catches and gives 6 back a day; bites are rarer and fall as the water empties', () => {
  assert.equal(F.capFor(600), 30);
  assert.equal(F.capFor(9), FISH2.capMin);
  const b = [1, 0, F.capFor(600), 0, 600, WATERS.indexOf('river')];
  F.refill(b, 1);
  assert.equal(b[1], 6, 'six catches back a day');
  assert.ok(FISH2.chanceBase + FISH2.chancePerSkill * 20 >= FISH2.chanceMax && FISH2.chanceMax <= 60);
  assert.ok(FISH2.tryMin >= 45 && FISH2.fullMin <= 25);
});

test('v0.9.1 fishing: a skilled fisher on a river lands about 5-9 catches a day once its stock settles (2-3 people)', () => on(() => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'V091-F', name: 'Reedholt' });
  s.st.queue.length = 0;
  tick(s);
  // a 3 x 3 pool measured as a full river
  let spot = null;
  for (let y = 12; y < H - 12 && !spot; y += 2) for (let x = 12; x < W - 12 && !spot; x += 2) {
    let ok = true;
    for (let dy = -1; dy < 4 && ok; dy++) for (let dx = -1; dx < 4; dx++) { const t = s.L.terrain[(y + dy) * W + x + dx]; if (t === TER.ROCK || t === TER.SHALLOW || t === TER.DEEP || s.rt.occ[(y + dy) * W + x + dx] >= 0) { ok = false; break; } }
    if (ok) spot = { x, y };
  }
  for (let y = spot.y; y < spot.y + 3; y++) for (let x = spot.x; x < spot.x + 3; x++) setTerrain(s, y * W + x, TER.SHALLOW);
  tick(s);
  assert.ok(applyCommand(s, { t: 'fish2', rect: { x0: spot.x, y0: spot.y, x1: spot.x + 2, y1: spot.y + 2 }, add: true }).ok);
  const body = F.fishRec(s).b[0];
  body[2] = body[1] = F.capFor(600); body[4] = 600; body[5] = WATERS.indexOf('river');
  const col = s.col[0];
  for (const c of s.col) { c.job = null; c.path = null; }
  col.sk[SI('cooking')][0] = 15;
  // a fisher at the water two thirds of every day, for six days
  const i = spot.y * W + spot.x + 1, perDay = [];
  let last = 0;
  for (let d = 0; d < 6; d++) {
    for (let t = 0; t < TICKS_PER_DAY; t++) {
      s.tick++;
      if (t < (TICKS_PER_DAY * 2) / 3 && t % (FISH2.tryMin * 60 * 100 / 135 | 0) === 0) F.tryCatch(s, col, i);   // skill 15 works about 1.35x
    }
    perDay.push(F.catchesOf(s) - last); last = F.catchesOf(s);
  }
  const settled = perDay.slice(2).reduce((a, x) => a + x, 0) / 4;
  assert.ok(settled >= 3 && settled <= 10, `catches a day ${perDay.join(',')}`);
  assert.ok(perDay.reduce((a, x) => a + x, 0) < 70, 'far below the 70 catches in three days of v0.9.0');
}));

test('v0.9.1 wall engravings: drawn on the visible face, a floor over the tile', () => {
  assert.deepEqual(faceOf(4), [1, 11, 14, 4], 'south open: the front face');
  assert.equal(faceOf(8)[2], 3, 'west open: a narrow band');
  assert.equal(faceOf(1)[3], 3, 'north open: the top rim');
  const ter = new Uint8Array(9).fill(TER.ROCK);
  ter[7] = TER.ROUGH;   // the tile south of the centre is open
  assert.equal(wallMask(ter, 4, 3, 3), 4);
  // a recording 2D context: a wall engraving touches only the face rows
  const rects = [];
  const g = { set fillStyle(v) {}, fillRect: (x, y, w, h) => rects.push([x, y, w, h]) };
  const s = { w: 3, h: 3, L: { terrain: ter }, colony: { engr: { v: 1, list: [[4, 3, 'x', 0, 1, 1]], sm: [] } } };
  assert.equal(drawEngravings(g, s, { x0: 0, y0: 0, x1: 96, y1: 96 }, { lvl: -1 }), 1);
  assert.ok(rects.length > 0);
  for (const [, y, , h] of rects) assert.ok(y >= 32 + 10 * 2 - 1 && y + h <= 64 + 1, `rect at y ${y}`);
  rects.length = 0;
  s.colony.engr.list[0][5] = 0;   // a floor: the whole tile
  drawEngravings(g, s, { x0: 0, y0: 0, x1: 96, y1: 96 }, { lvl: -1 });
  assert.ok(rects.some(([, y]) => y < 32 + 10 * 2 - 1), 'a floor carving uses the whole tile');
});

test('v0.9.1 tile hook: a solid hook hears terrain and floor writes, never the fog\'s known writes', () => {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed: 'V091-H', name: 'X' });
  const heard = [];
  const off = onTileWrite((st, i, layer) => heard.push(layer), { solid: true });
  try {
    const j = 40 * W + 40;
    setKnown(s, j, false); setKnown(s, j, true);
    setFloor(s, j, 1);
    setTerrain(s, j + 1, s.L.terrain[j + 1] === TER.ROCK ? TER.ROUGH : TER.ROCK);
  } finally { off(); }
  assert.deepEqual(heard, ['floor', 'terrain']);
});

test('v0.9.1 save and reload with an open prospect batch: the same hash and the same play', () => on(() => {
  const { s, col, b } = scene('V091-S');
  assert.ok(applyCommand(s, { t: 'prospect', rect: { x0: b.x + 3, y0: b.y + 2, x1: b.x + 13, y1: b.y + 2 }, add: true }).ok);
  P.prospectAt(s, col, (b.y + 2) * W + b.x + 3);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  for (let k = 0; k < 2 * TICKS_PER_HOUR; k++) { tick(s); tick(a); }
  assert.equal(stateHash(a), stateHash(s));
}));
