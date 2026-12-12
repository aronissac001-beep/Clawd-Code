// v0.8 SOC: colonists talk and their thoughts are visible (js/game/people/talk.js, js/data/talk.js; flag TALK2).
//   node --test tools/tests/talk.test.mjs
// With TALK2 forced on: talks are deterministic, opinions move, friendships and grudges form, the thoughts list adds up to
// the mood, causes are kept, save and reload keep the hash; with it off nothing is recorded and the hold hashes as
// before; the talk tick stays cheap at 200 colonists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../../js/game/core/time.js';
import { FIX } from '../../js/game/core/schema.js';
import * as G from '../../js/game/core/grid.js';
import * as P from '../../js/game/people/colonists.js';
import * as I from '../../js/game/work/items.js';
import { centrePlaza } from '../../js/game/colony/centre.js';
import { saveBlobSync, loadBlobSync } from '../../js/game/save/colonysave.js';
import { moodTarget, addThought } from '../../js/game/people/mood.js';
import { opinion, kindOf, addOpinion, setKind } from '../../js/game/people/social.js';
import { setPsy } from '../../js/game/people/personality.js';
import * as TK from '../../js/game/people/talk.js';
import { TALK_KINDS, TALK2 as TB, GRUDGE_THOUGHTS } from '../../js/data/talk.js';
import { CONTENT } from '../../js/data/index.js';
import { bubblesNow, GLYPHS, drawBubbles } from '../../js/engine/render/bubbles.js';

installSim({ stage: '2', reset: true, checks: false });

/** A founded hold with `pop` people around the plaza and meals to eat (social-scale.test.mjs's scene). */
function hold(pop, seed = 3) {
  const s = foundColony({ seed: `TALK:128:${seed}`, name: 'Talk Hold', w: 128, d: 20 });
  const hb = centrePlaza(s), zs = FORTRESS_ZS, spots = [];
  for (let rr = 2; spots.length < 60 && rr < 16; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
    const i = G.idx(x, y, zs); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y]);
  }
  let k = 0;
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); const p = spots[k++ % spots.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = zs; }
  for (let m = 0; m < Math.ceil((pop * 12) / 50); m++) { const p = spots[m % spots.length]; I.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: zs }); }
  return s;
}
const run = (s, n) => { for (let t = 0; t < n; t++) tick(s); };
const withTalk = (on, fn) => { TK.setTalk2(on); try { return fn(); } finally { TK.setTalk2(null); } };

test('data: kinds, thoughts and bubbles are registered', () => {
  for (const k of TALK_KINDS) for (const id of [k.a, k.b]) if (id) assert.ok(CONTENT.get('thought', id), id);
  assert.equal(TALK_KINDS.length, 12);
});

test('flag off: the old chat runs, no record, no causes, same hash as the flag forced off', () => {
  // TALK2 is on since v0.8.6: the flag-off rows hold with the flag forced off (setTalk2(false) and the flags.js value off
  // play identically: both read talk2On / causesOn)
  const a = hold(12), b = hold(12);
  withTalk(false, () => run(a, TICKS_PER_DAY / 2));
  withTalk(false, () => run(b, TICKS_PER_DAY / 2));
  assert.equal(a.colony.talk, undefined);
  assert.ok(a.col.every((c) => c.thoughts.every((t) => t.length === 3)));
  assert.equal(stateHash(a), stateHash(b));
});

test('talks are deterministic, move opinions and leave thoughts with causes', () => withTalk(true, () => {
  const a = hold(16), b = hold(16);
  run(a, TICKS_PER_DAY / 3); run(b, TICKS_PER_DAY / 3);
  assert.equal(stateHash(a), stateHash(b));
  const t = a.colony.talk;
  assert.ok(t && t.log.length > 5, `talks: ${t ? t.log.length : 0}`);
  assert.deepEqual(t.log, b.colony.talk.log);
  const kinds = new Set(t.log.map((e) => TALK_KINDS[e[1]].id));
  assert.ok(kinds.size >= 2, [...kinds].join());
  assert.ok(Object.keys(a.rel).length > 0, 'opinions moved');
  const caused = a.col.flatMap((c) => c.thoughts.filter((x) => Array.isArray(x[3])));
  assert.ok(caused.length > 0, 'thoughts carry their cause');
  for (const x of caused) assert.ok(x[3][0] >= 0 && x[3][0] < TALK_KINDS.length && a.col.some((c) => c.id === x[3][1]));
  // last words are kept per pair
  const e = t.log[t.log.length - 1];
  const said = TK.lastSaid(a, e[2], e[3]);
  assert.ok(said && said[2] === e[1]);
  assert.ok(TK.recentTalk(a, e[2], 5).length >= 1);
}));

test('friendships form over good talks, grudges over bad ones', () => withTalk(true, () => {
  const s = hold(6);
  const [a, b, c, d] = s.col;
  for (const x of [a, b]) setPsy(s, x, { f: [3, -3, 0, 0, 0, 0] });   // sociable and calm
  for (const x of [c, d]) setPsy(s, x, { f: [-3, 3, 0, 0, 0, 0] });   // withdrawn and hot-tempered
  addOpinion(s, c.id, d.id, -25);
  for (const x of [a, b, c, d]) x.mood = 70 * FIX;
  let warm = 0, cold = 0;
  for (let k = 0; k < 60; k++) {
    s.tick += 997;
    // v0.8.8: the talk thoughts run out as the hours pass (no tick runs here): a grievance lasts about 5 talks
    if (k % 5 === 4) for (const x of [c, d]) x.thoughts = x.thoughts.filter((t) => !GRUDGE_THOUGHTS.includes(t[0]));
    const r1 = TK.talk(s, a, b); if (r1.d > 0) warm++;
    const r2 = TK.talk(s, c, d); if (r2.d < 0) cold++;
  }
  // v0.8.8: hard words are milder and a fresh grievance cools the next quarrel, so fewer of a cold pair's talks go bad
  assert.ok(warm > 30 && cold > 6, `warm ${warm} cold ${cold}`);
  assert.ok(['friend', 'lover'].includes(kindOf(s, a.id, b.id)), `${opinion(s, a.id, b.id)} ${kindOf(s, a.id, b.id)}`);
  assert.ok(opinion(s, c.id, d.id) < 0, `the cold pair stays cold: ${opinion(s, c.id, d.id)}`);
}));

test('comfort goes to the grieving; flirting respects lovers and kin', () => withTalk(true, () => {
  const s = hold(6);
  const [a, b, c] = s.col;
  addOpinion(s, a.id, b.id, 30);
  addThought(s, b, 'friend_died');
  const w = TK.weights(s, a, b);
  assert.ok(w[TK.K.comfort] >= 50);
  setKind(s, a.id, b.id, 'kin');
  assert.equal(TK.weights(s, a, b)[TK.K.flirt], 0, 'no flirting with kin');
  // a with a lover never flirts with someone else
  setKind(s, a.id, b.id, null);
  addOpinion(s, a.id, c.id, 70); setKind(s, a.id, c.id, 'lover');
  for (let k = 0; k < 40; k++) { s.tick += 131; const r = TK.talk(s, a, b); assert.notEqual(r.kind, TK.K.flirt); assert.notEqual(r.kind, TK.K.rebuff); }
}));

test('the thoughts list adds up to the mood target', () => withTalk(true, () => {
  const s = hold(10);
  run(s, TICKS_PER_DAY / 2);
  for (const c of s.col) {
    const v = TK.thoughtRows(s, c);
    const sum = v.rows.reduce((n, r) => n + r.raw, 0);
    const want = Math.max(0, Math.min(100 * FIX, v.base + (v.scale === 100 ? sum : Math.trunc((sum * v.scale) / 100))));
    assert.equal(want, moodTarget(s, c), c.name);
    for (let i = 1; i < v.rows.length; i++) assert.ok(Math.abs(v.rows[i - 1].raw) >= Math.abs(v.rows[i].raw));
  }
}));

test('save and reload keep the hash and play on identically', () => withTalk(true, () => {
  const s = hold(14);
  run(s, TICKS_PER_DAY / 2);
  assert.ok(s.colony.talk);
  const t = loadBlobSync(saveBlobSync(s));
  assert.equal(stateHash(t), stateHash(s));
  for (let k = 0; k < TICKS_PER_HOUR * 3; k++) { tick(s); tick(t); }
  assert.equal(stateHash(t), stateHash(s));
}));

test('tick cost is bounded at 200 colonists', () => withTalk(true, () => {
  const s = hold(200);
  run(s, 20);
  let maxChecks = 0, maxStarters = 0, ms = 0;
  const N = TB.everyTicks * 2;
  for (let k = 0; k < N; k++) {
    const t0 = performance.now();
    TK.talkTick(s);
    ms += performance.now() - t0;
    s.tick++;
    maxChecks = Math.max(maxChecks, TK.talkStats.checks); maxStarters = Math.max(maxStarters, TK.talkStats.starters);
  }
  assert.ok(maxStarters <= Math.ceil(200 / TB.everyTicks) + 2, `starters ${maxStarters}`);
  assert.ok(maxChecks <= maxStarters * 199, `checks ${maxChecks}`);
  assert.ok(ms / N < 0.25, `avg ${(ms / N).toFixed(3)} ms a tick`);
}));

test('speech bubbles: both talkers show the kind\'s icon for a couple of seconds, then none', () => withTalk(true, () => {
  for (const [id, rows] of Object.entries(GLYPHS)) { assert.equal(rows.length, 5, id); assert.ok(rows.every((r) => r.length === 7), id); }
  const s = hold(4);
  const [a, b] = s.col;
  s.tick += 5000;
  const r = TK.talk(s, a, b);
  const now = bubblesNow(s);
  assert.equal(now.get(a.id).b, TALK_KINDS[r.kind].bubble);
  assert.equal(now.get(b.id).b, TALK_KINDS[r.kind].bubble);
  let rects = 0;
  const g = { fillStyle: '', globalAlpha: 1, fillRect: () => { rects++; } };
  const n = drawBubbles(g, s, { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 }, { alpha: 0, time: 0, reduceMotion: true }, null);
  assert.equal(n, 2); assert.ok(rects > 10);
  s.tick += TB.bubbleTicks;
  assert.equal(bubblesNow(s).size, 0);
}));
