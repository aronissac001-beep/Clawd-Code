// City C2.4 (EMBERCROWN-CITY.md 3.3 #5; owner F, K): amortised needs, mood and joy, and the wealth stride.
//   node --test tools/tests/amortise.test.mjs
// Oracle: at rules 1 the needs cadence and the hold's run are the legacy ones (the legacy-hash rule holds the rest);
// at rules 2 each colonist's needs are within 1 point (1 x FIX) of a per-tick run at every dawn for 30 days.
// The 30-day scene runs the needs system alone on a founded hold with a scripted day: people walk between lit and dark
// tiles, between the surface and the deep, sleep at night (the sleep toil's restore, waking at full rest or after
// dawn), lie in bed rest, eat and take joy. The script's choices are read from the per-tick (reference) run and
// applied to both runs, so the two holds differ only in how their needs are stepped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { tick } from '../../js/game/core/sim.js';
import { stateHash } from '../../js/game/core/state.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { FIX } from '../../js/game/core/schema.js';
import * as G from '../../js/game/core/grid.js';
import * as P from '../../js/game/people/colonists.js';
import * as N from '../../js/game/people/needs.js';
import { hash3 } from '../../js/game/people/peoplerec.js';
import { def } from '../../js/game/people/defs.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

installSim({ stage: '2', reset: true, checks: false });

const DAYS = 30, POP = 24, DAWN_H = N.DAWN_SYNC / TICKS_PER_HOUR;

/** A founded Standard hold with `pop` people (the social-scale scene), no ticks run. */
function hold(pop, seed = 3) {
  const s = foundColony({ seed: `BENCH-SIZES:128:${seed}`, name: 'Amortise Hold', w: 128, d: 20 });
  const hb = centrePlaza(s), z = FORTRESS_ZS, spots = [];
  for (let rr = 3; spots.length < 90 && rr < 40; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr || spots.length >= 90) continue;
    const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
    const i = G.idx(x, y, z); if (G.TER_PASSABLE[s.L.terrain[i]] === 1 && !G.TER_WATER[s.L.terrain[i]]) spots.push([x, y, z]);
  }
  // the scene's light (the needs read rt.light only): a third lit, a third dim, a third dark
  const lit = spots.slice(0, 30), dim = spots.slice(30, 60), dark = spots.slice(60, 90);
  for (const [L, v] of [[lit, 3], [dim, 1], [dark, 0]]) for (const p of L) s.rt.light[G.idx(p[0], p[1], p[2])] = v;
  dark.push(...dim);
  while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); const p = lit[s.col.length % lit.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = p[2]; }
  // a few colonists of the peoples who need the sky (their extra need runs too)
  const sky = ['sylvari'].filter((a) => def('ancestry', a));
  for (const c of s.col) if (c.id % 6 === 1 && sky.length) { c.anc = sky[0]; }
  return { s, lit, dark };
}

const SLEEP = { perHour: 13, wakeAt: 90 };
/** The scripted day for one colonist at tick t; `ref` is the per-tick colonist the choices read. */
function script(s, col, ref, t, lit, dark) {
  const off = (col.id * 37) % TICKS_PER_HOUR, h = Math.floor(((t + TICKS_PER_DAY - off) % TICKS_PER_DAY) / TICKS_PER_HOUR), d = Math.floor((t - off) / TICKS_PER_DAY);
  const atHour = (t - off) % TICKS_PER_HOUR === 0;
  // sleeping: from hour 21 + id % 3 until full rest, or 90 after dawn (read from the reference run)
  if (col.job && col.job.type === 'sleep') {
    const w = col.job.work++, rate = SLEEP.perHour * FIX;
    N.satisfy(col, 'rest', Math.floor((rate * (w + 1)) / TICKS_PER_HOUR) - Math.floor((rate * w) / TICKS_PER_HOUR));
    const r = ref.need[N.NEED.rest];
    if (r >= N.NEED_MAX || (r >= SLEEP.wakeAt * FIX && h >= DAWN_H && h < 21)) col.job = null;
    return;
  }
  if (col.job && col.job.type === 'bedrest' && atHour && h === 16) col.job = null;
  if (!atHour) return;
  if (h === 21 + (col.id % 3)) { col.job = { type: 'sleep', toils: [{ t: 'sleep' }], i: 0, work: 0 }; return; }
  if (col.id % 5 === 0 && h === 13 && d % 3 === 0) col.job = { type: 'bedrest', toils: [{ t: 'bedrest' }], i: 0, work: 0 };
  if (h === 7 || h === 12 || h === 19) N.satisfy(col, 'food', 30 * FIX);
  if (h === 18) N.satisfy(col, 'joy', 15 * FIX);
  // where they stand this hour: lit near the Hearth, or a dark tile (often deep under the surface)
  const r = hash3(col.id, d, h);
  const p = r % 3 === 0 ? dark[(r >>> 4) % dark.length] : lit[(r >>> 4) % lit.length];
  col.x = p[0] * G.TILE + (G.TILE >> 1); col.y = p[1] * G.TILE + (G.TILE >> 1); col.z = p[2];
}

test('rules 1: the needs cadence is NEEDS.every (20); rules 2: x4 (80), a quarter of the colonists a tick', () => {
  const { s } = hold(8);
  assert.equal(N.needsEvery(s), 20);
  s.rules = 2;
  assert.equal(N.needsEvery(s), 80);
  assert.equal(N.AMORTISE, 4);
});

test('rules 2: each colonist\'s needs stay within 1 point of a per-tick run at every dawn for 30 days', () => {
  const A = hold(POP), B = { s: structuredClone(A.s) };
  // structuredClone drops nothing the needs read but the runtime; share it (rt.light, rt.heat, rooms are static here)
  B.s.rt = A.s.rt;
  A.s.rules = 2;
  const { lit, dark } = A;
  const a = A.s, b = B.s, act = N.activeNeeds();
  assert.ok(lit.length && dark.length, 'the scene has lit and dark tiles');
  assert.ok(act.includes('light') && act.includes('joy'), 'stage 2 needs are active');
  N.setPeoples2(true);
  // both runs start from the same needs at t0 (no rules 1 span before the scene)
  const at = N.needsRec(a).at;
  for (const c of a.col) at[c.id] = [a.tick, N.rateKey(a, c), a.tick];
  let worst = 0, worstAt = '', dawns = 0, compared = 0;
  const t0 = a.tick, end = t0 + DAYS * TICKS_PER_DAY;
  for (let t = t0 + 1; t <= end; t++) {
    a.tick = t; b.tick = t;
    for (let k = 0; k < a.col.length; k++) { script(b, b.col[k], b.col[k], t, lit, dark); script(a, a.col[k], b.col[k], t, lit, dark); }
    N.needsSystem(a);
    for (const c of b.col) if (!c.hp.dead) N.needsStepCol(b, c, act, t - 1, t);
    if (t % TICKS_PER_DAY === DAWN_H * TICKS_PER_HOUR) {
      dawns++;
      for (let k = 0; k < a.col.length; k++) {
        const na = a.col[k].need, nb = b.col[k].need;
        assert.equal(na.length, nb.length);
        for (let j = 0; j < na.length; j++) {
          compared++;
          const dd = Math.abs(na[j] - nb[j]);
          if (process.env.AMORT_DEBUG && dd > FIX) console.log(`# gap d${Math.floor(t / TICKS_PER_DAY)} c${a.col[k].id} n${j} a${na[j]} b${nb[j]} job ${a.col[k].job && a.col[k].job.type}/${b.col[k].job && b.col[k].job.type}`);
          if (dd > worst) { worst = dd; worstAt = `day ${Math.floor(t / TICKS_PER_DAY)} col ${a.col[k].id} need ${j}`; }
        }
      }
    }
  }
  N.setPeoples2(null);
  console.log(`# amortised needs: ${dawns} dawns, ${compared} values, worst gap ${(worst / FIX).toFixed(2)} points (${worstAt || '-'})`);
  assert.equal(dawns, DAYS);
  assert.ok(worst <= FIX, `worst gap ${worst / FIX} points at ${worstAt}`);
});

test('rules 1 runs are untouched by the rules 2 paths; rules 2 changes the run (behind s.rules)', () => {
  const h1 = run(hold(12, 4).s, 1), h1b = run(hold(12, 4).s, 1), h2 = run(hold(12, 4).s, 2);
  assert.equal(h1, h1b, 'rules 1 is deterministic');
  assert.notEqual(h1, h2, 'rules 2 steps needs and mood on its own cadence');
});
function run(s, rules) { if (rules > 1) s.rules = rules; for (let t = 0; t < 2 * TICKS_PER_HOUR; t++) tick(s); return stateHash(s); }
