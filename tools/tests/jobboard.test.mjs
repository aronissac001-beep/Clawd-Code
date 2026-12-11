// City C2.2 (EMBERCROWN-CITY.md 3.3 #2 and #3; owner E): the job board and the idle backoff.
//   node --test tools/tests/jobboard.test.mjs
// Oracle: at rules 1 the board changes no hash (the skipped givers would have found nothing); at rules 2 thinks per
// tick <= 0.5 at 200 people; no posted job waits more than 600 ticks with an idle able worker in reach; a save and
// reload in the middle of the backoff continues to the same hash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { stateHash, colById } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { applyCommand } from '../../js/game/core/commands.js';
import { BUS } from '../../js/game/core/bus.js';
import * as G from '../../js/game/core/grid.js';
import * as P from '../../js/game/people/colonists.js';
import * as I from '../../js/game/work/items.js';
import { WORK, keyTile, keyItem, claimsOn } from '../../js/game/work/jobs.js';
import { thinkStats, setJobBoard, BACKOFF } from '../../js/game/work/think.js';
import { postedIn } from '../../js/game/work/windex.js';
import { URGENT_HAUL_GIVER } from '../../js/game/work/givers/haul.js';
import { URGENT_RESCUE_GIVER, URGENT_TEND_GIVER } from '../../js/game/work/givers/care.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });
const HOUR = 600;

/** A founded Standard hold grown to `pop` people at the Hearth (the C2.0 'sizes' scene), one hour run. */
function hold(pop, rules, seed = 1) {
  const s = foundColony({ seed: `BENCH-SIZES:128:${seed}`, name: 'Board Hold', w: 128, d: 20 });
  if (rules > 1) s.rules = rules;
  const hb = centrePlaza(s), zs = FORTRESS_ZS, spots = [];
  for (let rr = 2; spots.length < 60 && rr < 16; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
    const i = G.idx(x, y, zs); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y]);
  }
  let k = 0;
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); const p = spots[k++ % spots.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = zs; }
  for (let m = 0; m < Math.ceil(pop * 12 / 50); m++) { const p = spots[m % spots.length]; I.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: zs }); }
  s.L.fog.fill(255);
  return { s, hb, zs, spots };
}
const run = (s, n) => { for (let t = 0; t < n; t++) tick(s); };
const cmd = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok, `${c.t}: ${r.reason}`); return r; };
/** Some posted work: a stockpile, a mine rectangle into the nearest rock and a few chop marks around the Hearth. */
function postWork(h) {
  const { s, hb, zs } = h;
  cmd(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x + 3, y0: hb.y - 2, x1: hb.x + 6, y1: hb.y + 1, z: zs }, preset: 'all' });
  applyCommand(s, { t: 'designate', kind: 'mine', rect: { x0: hb.x - 12, y0: hb.y - 12, x1: hb.x + 12, y1: hb.y + 12, z: zs }, add: true });
  applyCommand(s, { t: 'designate', kind: 'chop', rect: { x0: hb.x - 20, y0: hb.y - 20, x1: hb.x + 20, y1: hb.y + 20, z: zs }, add: true });
}
const allGivers = () => [...BUS.workGivers, URGENT_HAUL_GIVER, URGENT_RESCUE_GIVER, URGENT_TEND_GIVER];

test('the job board is exact: a giver at 0 has no candidate for anyone, and the counts equal the indexes', () => {
  const h = hold(40, 1, 2);
  postWork(h);
  const { s } = h;
  let checked = 0, zero = 0;
  for (let round = 0; round < 8; round++) {
    run(s, 150);
    for (const [name, lists] of [['mine', s.rt.idx.desig.mine], ['chop', s.rt.idx.desig.chop], ['frames', s.rt.idx.frames], ['plants', s.rt.idx.plants]]) {
      const want = lists.reduce((a, l) => a + l.length, 0);
      assert.equal(postedIn(lists), want, `${name} count at tick ${s.tick}`);
    }
    for (const g of allGivers()) {
      if (!g.board || g.board(s)) continue;
      zero++;
      for (const c of s.col) {
        if (c.hp.dead) continue;
        checked++;
        assert.equal((g.candidates(s, c, WORK.candidatesK) || []).length, 0, `${g.id} board 0 but candidates for ${c.id} at tick ${s.tick}`);
      }
    }
  }
  assert.ok(zero > 0 && checked > 100, `${zero} zero boards, ${checked} checks`);
});

test('rules 1: the board changes no hash (on and off, 2,400 ticks with posted work)', () => {
  const hashes = [];
  for (const on of [true, false]) {
    setJobBoard(on);
    try {
      const h = hold(40, 1, 3);
      postWork(h);
      run(h.s, 2400);
      hashes.push(stateHash(h.s));
    } finally { setJobBoard(true); }
  }
  assert.equal(hashes[0], hashes[1]);
});

test('rules 2: thinks per tick <= 0.5 at 200 people', () => {
  const { s } = hold(200, 2, 1);
  run(s, HOUR);
  const t0 = thinkStats.thinks, n = 3 * HOUR;
  run(s, n);
  const per = (thinkStats.thinks - t0) / n;
  const idle = s.col.filter((c) => c.job && c.job.type === 'idle').length;
  console.log(`  thinks per tick at 200 people, rules 2: ${per.toFixed(3)} (${idle} idle)`);
  assert.ok(per <= 0.5, `${per} thinks per tick`);
  assert.ok(s.col.some((c) => c.job && c.job.toils[0].t === 'idlewait' && c.job.toils[0].n === WORK.idleWaitTicks * BACKOFF[BACKOFF.length - 1]), 'someone waits at the cap');
});

test('rules 2: no posted job waits more than 600 ticks with idle able workers in reach', () => {
  const h = hold(60, 2, 4), { s, hb, zs } = h;
  cmd(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x - 6, y0: hb.y + 3, x1: hb.x + 6, y1: hb.y + 12, z: zs }, preset: 'all' });
  run(s, 6 * HOUR);   // everyone idle long enough to wait at the cap
  const capped = s.col.filter((c) => c.job && c.job.toils[0].t === 'idlewait' && (c.job.toils[0].bo | 0) >= BACKOFF.length - 1).length;
  assert.ok(capped >= 10, `${capped} idle at the cap`);
  const waits = [];
  const until = (pred, max = 1200) => { for (let t = 0; t <= max; t++) { if (pred()) return t; tick(s); } return Infinity; };
  // (a) a hooked post: one Mine designation on a rock face next to open ground (the board resets the waits)
  let rock = -1;
  for (let r = 3; r < 40 && rock < 0; r++) for (let dx = -r; dx <= r && rock < 0; dx++) for (const dy of [-r, r]) {
    if (rock >= 0) break;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y) || !G.inB(x, y + 1)) continue;
    const i = G.idx(x, y, zs), nb = G.idx(x, y + (dy < 0 ? 1 : -1), zs);
    if (s.rt.walkCost[i] !== 0 || s.rt.occ[i] >= 0 || !(s.rt.walkCost[nb] > 0)) continue;
    cmd(s, { t: 'designate', kind: 'mine', rect: { x0: x, y0: y, x1: x, y1: y, z: zs }, add: true });
    if (s.L.desig[i] & G.DESIG.MINE) rock = i;
  }
  if (rock >= 0) waits.push(['mine', until(() => !!claimsOn(s, keyTile(rock)) || !(s.L.desig[rock] & G.DESIG.MINE))]);
  run(s, 4 * HOUR);   // back to the cap
  // (b) an unhooked post: a stack dropped on the ground beside the Hearth (only the next think finds it)
  for (let k = 0; k < 3; k++) {
    const p = h.spots[(k * 7) % h.spots.length];
    const it = I.spawn(s, 'wood', 'wood', 0, 5, p[0], p[1], { z: zs });
    const id = typeof it === 'number' ? it : it && it.id;
    if (id === undefined || id === null) continue;
    waits.push(['haul', until(() => !!claimsOn(s, keyItem(id)) || !s.items[id] || s.L.zone[G.idx(s.items[id].x, s.items[id].y, s.items[id].z | 0)] > 0)]);
    run(s, 2 * HOUR);
  }
  console.log(`  ticks until claimed: ${waits.map((w) => w.join(' ')).join(', ')}`);
  assert.ok(waits.length >= 2, 'posted some work');
  for (const [k, w] of waits) assert.ok(w <= 600, `${k} waited ${w} ticks`);
});

test('rules 2: a save and reload in the middle of the backoff continues to the same hash', () => {
  const h = hold(30, 2, 5), { s, hb, zs } = h;
  cmd(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: hb.x - 6, y0: hb.y + 3, x1: hb.x + 6, y1: hb.y + 12, z: zs }, preset: 'all' });
  run(s, 2 * HOUR + 17);
  assert.ok(s.col.some((c) => c.job && c.job.toils[0].t === 'idlewait' && (c.job.toils[0].bo | 0) > 0), 'backoff in play');
  applyCommand(s, { t: 'designate', kind: 'chop', rect: { x0: hb.x - 20, y0: hb.y - 20, x1: hb.x + 20, y1: hb.y + 20, z: zs }, add: true });
  run(s, 31);
  const blob = saveBlobSync(h.s);
  const b = loadBlobSync(blob);
  const B = b && b.s ? b.s : b;
  if ((B.rules | 0) < 2) B.rules = 2;   // s.rules is saved from C2.5 (state v6); until then the test sets it
  assert.equal(stateHash(B), stateHash(h.s), 'reload hash');
  run(h.s, 3 * HOUR); run(B, 3 * HOUR);
  assert.equal(stateHash(B), stateHash(h.s));
});
