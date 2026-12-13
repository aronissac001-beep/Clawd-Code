// v0.8 ENG: Engrave and Prospect (js/game/work/engrave.js, js/game/work/prospect.js, js/data/engrave.js). ENGRAVE2 is
// forced on per test with setEngrave2 (off in flags.js until the ship step). The scene: a founded Stage 2 hold (D = 1)
// with a 5 x 5 room carved into a solid block of rock, the first colonist moved into it with Art and Masonry on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { WORK_IDS, SKILL_IDS } from '../../js/game/core/schema.js';
import { W, H, TER, DESIG, ctrW, getBit } from '../../js/game/core/grid.js';
import { mineTile } from '../../js/game/world/terrain.js';
import { roomsPass, roomInfo } from '../../js/game/world/rooms.js';
import { tryGiver } from '../../js/game/work/think.js';
import { stepJob } from '../../js/game/work/toils.js';
import { smoothId } from '../../js/game/work/givers/stone.js';
import { setDesig } from '../../js/game/work/windex.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import * as E from '../../js/game/work/engrave.js';
import * as P from '../../js/game/work/prospect.js';
import { ENG2, PATTERNS } from '../../js/data/engrave.js';

const on = (fn) => { E.setEngrave2(true); try { return fn(); } finally { E.setEngrave2(null); } };
const WI = (w) => WORK_IDS.indexOf(w);
const SI = (k) => SKILL_IDS.indexOf(k);

/** A solid 9 x 9 block of rock (top-left x, y), or null. */
function rockBlock(s, n = 9) {
  for (let y = 4; y < H - n - 4; y++) for (let x = 4; x < W - n - 4; x++) {
    let ok = true;
    for (let dy = 0; dy < n && ok; dy++) for (let dx = 0; dx < n; dx++) if (s.L.terrain[(y + dy) * W + x + dx] !== TER.ROCK) { ok = false; break; }
    if (ok) return { x, y };
  }
  return null;
}
/** The hold, a 5 x 5 room carved inside rock at (x+2..x+6, y+2..y+6), and the first colonist inside it. */
function scene(seed = 'ENG-1') {
  installSim({ stage: '2', reset: true });
  const s = foundColony({ seed, name: 'Ashholt' });
  s.st.queue.length = 0;
  tick(s);   // the founding line
  const b = rockBlock(s);
  assert.ok(b, 'a solid block of rock');
  for (let y = b.y + 2; y <= b.y + 6; y++) for (let x = b.x + 2; x <= b.x + 6; x++) mineTile(s, y * W + x);
  for (let y = b.y; y < b.y + 9; y++) for (let x = b.x; x < b.x + 9; x++) { const j = y * W + x; s.L.fog[j >> 3] |= 1 << (j & 7); }   // seen by the hold
  const col = s.col[0];
  col.x = ctrW(b.x + 4); col.y = ctrW(b.y + 4); col.path = null;
  tick(s);   // the end-of-tick passes: walk costs, components, rooms
  for (const c of s.col) { c.job = null; c.path = null; }
  col.x = ctrW(b.x + 4); col.y = ctrW(b.y + 4);
  col.prio.fill(0); col.prio[WI('art')] = 1; col.prio[WI('mine')] = 1;
  col.sk[SI('art')][0] = 8; col.sk[SI('masonry')][0] = 4; col.sk[SI('mining')][0] = 6;
  return { s, col, b, room: { x0: b.x + 2, y0: b.y + 2, x1: b.x + 6, y1: b.y + 6 } };
}
function runJob(s, col, max = 20000) {
  for (let k = 0; k < max && col.job; k++) {
    const toil = col.job.toils[col.job.i];
    if (toil && toil.t === 'goto') { col.x = ctrW(toil.i % W); col.y = ctrW((toil.i / W) | 0); col.path = null; col.job.i++; col.job.work = 0; continue; }
    stepJob(s, col);
  }
}
const one = (x, y) => ({ x0: x, y0: y, x1: x, y1: y });
/** Mark and carve one tile; returns the engraving. */
function engraveOne(s, col, x, y) {
  assert.ok(applyCommand(s, { t: 'engrave', rect: one(x, y), add: true }).ok, `mark ${x},${y}`);
  assert.ok(tryGiver(s, col, E.ENGRAVE2_GIVER), 'the artist takes the engraving');
  runJob(s, col);
  return E.engravingAt(s, y * W + x);
}

test('ENG off: the commands refuse, the giver has nothing, no record is made', () => { E.setEngrave2(false); try {
  const { s, col, room } = scene();
  assert.equal(applyCommand(s, { t: 'engrave', rect: room, add: true }).ok, false);
  assert.equal(applyCommand(s, { t: 'prospect', rect: room, add: true }).ok, false);
  assert.equal(E.ENGRAVE2_GIVER.board(s), false);
  assert.deepEqual(E.ENGRAVE2_GIVER.candidates(s, col, 4), []);
  assert.equal(P.PROSPECT_GIVER.board(s), false);
  assert.equal(s.colony.engr, undefined);
} finally { E.setEngrave2(null); } });

test('ENG off is legacy-identical: a run with the flag off hashes as a run with it on and no order given', () => {
  const run = (flag) => { E.setEngrave2(flag); try { const { s } = scene('ENG-legacy'); for (let k = 0; k < 1500; k++) tick(s); return [stateHash(s), s.colony.engr]; } finally { E.setEngrave2(null); } };
  const [a, ra] = run(false), [b, rb] = run(true);
  assert.equal(a, b);
  assert.equal(ra, undefined); assert.equal(rb, undefined);
});

test('ENG engrave: a rough floor is smoothed then engraved; a rock wall face too; quality and words; the marks clear', () => on(() => {
  const { s, col, b, room } = scene();
  const fx = room.x0 + 1, fy = room.y0 + 1, fi = fy * W + fx;
  assert.equal(s.L.terrain[fi], TER.ROUGH);
  const e = engraveOne(s, col, fx, fy);
  assert.ok(e, 'engraved');
  assert.equal(e.kind, E.KIND.FLOOR);
  assert.equal(s.L.floor[fi], smoothId(), 'smoothed first');
  assert.equal(s.L.desig[fi] & DESIG.ENGRAVE, 0, 'the mark is cleared');
  assert.ok(e.q >= 0 && e.q <= 5);
  assert.match(e.text, /^An engraving of .+\. It (is|is a) .+\.$/);
  assert.equal(e.by, col.id);
  // a wall face (the rock just west of the room)
  const wx = room.x0 - 1, wy = room.y0 + 2, wi = wy * W + wx;
  assert.equal(s.L.terrain[wi], TER.ROCK);
  assert.equal(E.wallSmoothed(s, wi), false);
  const w = engraveOne(s, col, wx, wy);
  assert.ok(w && w.kind === E.KIND.WALL);
  assert.equal(E.wallSmoothed(s, wi), true);
  assert.deepEqual(s.colony.engr.sm, [], 'the smoothed face became the engraving');
  // the inside of the massif cannot be marked usefully: the giver ignores a face with no open side
  assert.equal(applyCommand(s, { t: 'engrave', rect: one(b.x + 1, b.y + 1), add: true }).ok, false, 'no open side: not marked');
  setDesig(s, (b.y + 1) * W + b.x + 1, s.L.desig[(b.y + 1) * W + b.x + 1] | DESIG.ENGRAVE);   // an old mark there (the legacy designate): the giver ignores it
  assert.equal(E.ENGRAVE2_GIVER.candidates(s, col, 8).some((t) => t.i === (b.y + 1) * W + b.x + 1), false, 'no open side, no job');
  // already engraved: not marked again
  assert.equal(applyCommand(s, { t: 'engrave', rect: one(fx, fy), add: true }).ok, false);
  // mining the engraved wall drops its record
  mineTile(s, wi);
  assert.equal(E.engravingAt(s, wi), null);
}));

test('ENG determinism: the same hold, tile and day give the same quality and subject; subjects come from the hold\'s story', () => on(() => {
  const a = scene('ENG-det'), b = scene('ENG-det');
  const x = a.room.x0 + 2, y = a.room.y0 + 2;
  const ea = engraveOne(a.s, a.col, x, y), eb = engraveOne(b.s, b.col, x, y);
  assert.deepEqual(ea, eb);
  assert.equal(stateHash(a.s), stateHash(b.s));
  // subjects: the founding is in the hold's story; a spread of voxels gives patterns, hold lines and legends
  const hold = E.holdSubjects(a.s);
  assert.ok(hold.some(([k, t]) => k === 'founded' && /Ashholt/.test(t)), 'the founding of Ashholt');
  const seen = new Set();
  for (let i = 0; i < 400; i++) { const [k] = E.subjectFor(a.s, i, 3); seen.add(k === 'pattern' ? 'pattern' : k === 'figure' || k === 'tale' ? 'legend' : 'hold'); }
  assert.deepEqual([...seen].sort(), ['hold', 'legend', 'pattern']);
  assert.deepEqual(E.subjectFor(a.s, 77, 5), E.subjectFor(b.s, 77, 5));
  const [k, phrase] = E.subjectFor(a.s, 12345, 9);
  assert.ok(typeof phrase === 'string' && phrase.length > 4 && (k !== 'pattern' || PATTERNS.includes(phrase)));
  assert.equal(E.engravingText('a spiral', 2), 'An engraving of a spiral. It is finely made.');
}));

test('ENG rooms: engraved floors and walls raise the room\'s beauty and wealth; a Fine engraving gives passers-by a thought', () => on(() => {
  const { s, col, room } = scene();
  const rid = s.rt.room[(room.y0 + 2) * W + room.x0 + 2];
  assert.ok(rid > 0, 'a room');
  const before = roomInfo(s, rid);
  engraveOne(s, col, room.x0, room.y0);
  engraveOne(s, col, room.x0 - 1, room.y0 + 1);   // a wall touching the room
  roomsPass(s);
  const rid2 = s.rt.room[(room.y0 + 2) * W + room.x0 + 2], after = roomInfo(s, rid2);
  assert.ok(after.stats.beauty > before.stats.beauty, `beauty ${before.stats.beauty} -> ${after.stats.beauty}`);
  assert.ok(after.stats.wealth > before.stats.wealth, `wealth ${before.stats.wealth} -> ${after.stats.wealth}`);
  assert.ok(after.imp >= before.imp);
  // the thought: a Fine engraving beside the colonist
  const list = s.colony.engr.list;
  for (const e of list) e[1] = 2;
  const other = s.col[1];
  other.thoughts = other.thoughts.filter((t) => !String(t[0]).startsWith('admired_engraving'));
  other.x = ctrW(room.x0); other.y = ctrW(room.y0 + 1);   // beside the floor engraving at (x0, y0)
  s.tick = Math.ceil((s.tick + 1) / ENG2.admireEvery) * ENG2.admireEvery;
  E.engraveTick(s);
  assert.ok(other.thoughts.some((t) => t[0] === 'admired_engraving'), 'Admired a fine engraving');
  for (const e of list) e[1] = 4;
  E.engraveTick(s);
  assert.ok(other.thoughts.some((t) => t[0] === 'admired_engraving_great'));
  // a Plain one gives nothing
  for (const e of list) e[1] = 1;
  const far = s.col[2];
  far.thoughts = far.thoughts.filter((t) => !String(t[0]).startsWith('admired_engraving'));
  far.x = ctrW(room.x0 + 1); far.y = ctrW(room.y0);
  E.engraveTick(s);
  assert.equal(far.thoughts.some((t) => String(t[0]).startsWith('admired_engraving')), false);
}));

test('ENG prospect: a miner surveys from the face; only rock within the radius becomes known; ore, water and a letter', () => on(() => {
  const { s, col, room } = scene('ENG-pros');
  const fx = room.x0 - 1, fy = room.y0 + 2, fi = fy * W + fx, r = P.prospectRadius(col);
  // hide every rock voxel's knowledge in a wide box, plant an ore inside the circle and one just outside
  const L = s.L;
  for (let y = Math.max(0, fy - 12); y <= Math.min(H - 1, fy + 12); y++) for (let x = Math.max(0, fx - 12); x <= Math.min(W - 1, fx + 12); x++) {
    const j = y * W + x;
    if (L.terrain[j] === TER.ROCK) L.known[j >> 3] &= ~(1 << (j & 7));
  }
  const inside = fi - 3, outside = fi - (r + 2);
  const oreId = [...new Set(Array.from(L.ore).filter((v) => v > 0))][0] || 1;
  for (const j of [inside, outside]) { L.terrain[j] = TER.ROCK; L.ore[j] = oreId; }
  const before = new Uint8Array(L.known);
  assert.ok(applyCommand(s, { t: 'prospect', rect: { x0: fx, y0: fy, x1: fx, y1: fy + 1 }, add: true }).ok);
  assert.ok(P.PROSPECT_GIVER.board(s));
  const ev0 = s.rt.events.length;
  assert.ok(tryGiver(s, col, P.PROSPECT_GIVER), 'the miner takes the survey');
  runJob(s, col);
  const ox = fx, oy = fy;
  let newly = 0;
  for (let j = 0; j < W * H; j++) {
    if (getBit(L.known, j) && !getBit(before, j)) {
      newly++;
      const dx = (j % W) - ox, dy = ((j / W) | 0) - oy;
      assert.ok(dx * dx + dy * dy <= r * r, `voxel ${j} known outside the radius`);
    }
  }
  assert.ok(newly > 5, `${newly} voxels read`);
  assert.equal(getBit(L.known, inside), 1, 'the ore inside is found');
  assert.equal(getBit(L.known, outside), 0, 'the ore outside is not');
  assert.equal(L.desig[fi] & DESIG.PROSPECT, 0); assert.equal(L.desig[fi + W] & DESIG.PROSPECT, 0, 'the marks inside the circle are cleared');
  const letters = s.rt.events.slice(ev0).filter((e) => e.name === 'letter');
  assert.equal(letters.length, 1, 'one letter');
  assert.match(letters[0].data.text, /surveyed the rock around the mark/);
  assert.equal(P.PROSPECT_GIVER.board(s), false, 'nothing left to survey');
}));

test('ENG save and reload: the record and the hash survive, and play on the same', () => on(() => {
  const { s, col, room } = scene('ENG-save');
  engraveOne(s, col, room.x0 + 1, room.y0 + 1);
  engraveOne(s, col, room.x0 - 1, room.y0 + 3);
  assert.ok(applyCommand(s, { t: 'engrave', rect: one(room.x0 + 3, room.y0 + 3), add: true }).ok);
  const a = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(a), stateHash(s));
  assert.deepEqual(a.colony.engr, s.colony.engr);
  for (let k = 0; k < 600; k++) { tick(s); tick(a); }
  assert.equal(stateHash(a), stateHash(s), 'the same after 600 more ticks');
}));
