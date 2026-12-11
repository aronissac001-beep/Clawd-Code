// City C2.1 (EMBERCROWN-CITY.md 3.3 #1 and #1b; owner F): the social loops at scale and the daily stagger.
//   node --test tools/tests/social-scale.test.mjs
// Oracle: lovers chosen equal the brute-force loop on 500 random states (and weddings, couples and clashes equal theirs);
// at rules 1 the hold's hash is the brute-force run's; socialSystem < 3 ms and the whole midnight tick < 8 ms at 200
// people desktop at rules 2 (the midnight row also needs the requests of C2.1's report: it is printed, and only the
// social row is enforced here; tools/bench.mjs pop200 (C2.10) holds the whole tick).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony, FORTRESS_ZS } from '../../js/game/core/setup.js';
import { stateHash } from '../../js/game/core/state.js';
import { tick } from '../../js/game/core/sim.js';
import { tickSystems } from '../../js/game/core/bus.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../../js/game/core/time.js';
import * as G from '../../js/game/core/grid.js';
import * as P from '../../js/game/people/colonists.js';
import * as I from '../../js/game/work/items.js';
import * as S from '../../js/game/people/social.js';
import { couples, couplesBrute } from '../../js/game/people/family.js';
import { setPeoples2 } from '../../js/game/people/needs.js';
import { hash3 } from '../../js/game/people/peoplerec.js';
import { addThought } from '../../js/game/people/mood.js';
import { all } from '../../js/game/people/defs.js';
import { ETHIC_AXES } from '../../js/data/realm/ethics.js';

installSim({ stage: '2', reset: true, checks: false });

/** A founded Standard hold grown to `pop` people at the Hearth (the C2.0 'sizes' scene), one hour run. */
function hold(pop, rules = 1, seed = 2) {
  const s = foundColony({ seed: `BENCH-SIZES:128:${seed}`, name: 'Social Hold', w: 128, d: 20 });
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
  for (let t = 0; t < TICKS_PER_HOUR; t++) tick(s);
  return s;
}

// one base hold; each random state replaces its people's relations, deaths, thoughts, order and the tick
const base = hold(48);
const COL0 = structuredClone(base.col);
const KINDS = [null, null, null, null, 'kin', 'friend', 'friend', 'rival'];
const ANCS = all('ancestry').map((a) => a.id);
const OFFEND = ETHIC_AXES.map((x) => 'offend_' + x);
/** Random state n (deterministic): returns a function that makes a fresh copy of it on `base`. */
function randomState(n) {
  let q = 0;
  const r = (m) => hash3(n, q++, 0x5ca1e) % m;
  const cols = structuredClone(COL0).slice(0, 8 + r(COL0.length - 7));
  for (const c of cols) {
    c.hp.dead = r(10) === 0;
    c.thoughts = c.thoughts.filter((t) => !String(t[0]).startsWith('offend_'));
    if (r(4) === 0) c.thoughts.push([OFFEND[r(OFFEND.length)], 600, 1]);
    if (n % 3 === 0 && ANCS.length) c.anc = ANCS[r(ANCS.length)];
  }
  if (n % 5 === 0) for (let i = cols.length - 1; i > 0; i--) { const j = r(i + 1); [cols[i], cols[j]] = [cols[j], cols[i]]; }   // s.col out of id order
  const rel = {};
  for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
    if (r(3)) continue;
    const kind = r(30) === 0 ? 'lover' : r(50) === 0 ? 'spouse' : KINDS[r(KINDS.length)], op = 50 + r(51) - (kind === 'rival' ? 140 : 0);
    rel[S.pairKey(cols[i].id, cols[j].id)] = [Math.max(-100, Math.min(100, op)), kind === 'friend' && op < S.FRIEND_OP ? null : kind];
  }
  const t = TICKS_PER_DAY * (3 + r(50));
  return () => { base.col = structuredClone(cols); base.rel = structuredClone(rel); base.tick = t; return base; };
}
const view = (s) => JSON.stringify([s.rel, s.col.map((c) => [c.id, c.thoughts.map((t) => [t[0], t[2]])])]);

test('lovers, weddings, couples and clashes equal the brute-force loops on 500 random states', () => {
  const keep = { col: base.col, rel: base.rel, tick: base.tick };
  let made = 0, wed = 0, clash = 0;
  try {
    for (let n = 0; n < 500; n++) {
      setPeoples2(n % 3 === 0);
      const fresh = randomState(n);
      let s = fresh(); S.loversBrute(s); const want = view(s), lovers0 = Object.values(s.rel).filter((x) => x[1] === 'lover').length;
      s = fresh(); const before = Object.values(s.rel).filter((x) => x[1] === 'lover').length; S.lovers(s);
      assert.equal(view(s), want, `lovers differ in state ${n}`);
      made += lovers0 - before;
      S.__setDayLoops({ venue: () => (n % 4 ? 7 : 0) });   // a venue in 3 states of 4
      s = fresh(); S.weddingsBrute(s); const w1 = view(s);
      s = fresh(); S.weddings(s); S.__setDayLoops(null); assert.equal(view(s), w1, `weddings differ in state ${n}`);
      if (w1 !== view(fresh())) wed++;
      s = fresh();
      assert.deepEqual(couples(s).map(([a, b]) => [a.id, b.id]), couplesBrute(s).map(([a, b]) => [a.id, b.id]), `couples differ in state ${n}`);
      s = fresh(); const nb = clashesBrute(s); const c1 = view(s);
      s = fresh(); const nf = S.clashes(s); assert.equal(nf, nb, `clash count differs in state ${n}`); assert.equal(view(s), c1, `clashes differ in state ${n}`);
      clash += nf;
    }
  } finally { setPeoples2(null); S.__setDayLoops(null); Object.assign(base, keep); }
  console.log(`  500 states: ${made} lovers chosen, ${wed} weddings, ${clash} clashes (all equal to the brute force)`);
  assert.ok(made > 50, `the states exercise the lover roll (${made} chosen)`);
  assert.ok(clash > 0, 'the states exercise the clash roll');
  assert.ok(wed > 20, `the states exercise the wedding roll (${wed})`);
});

/** The pre-C2.1 clashes loop (the reference). */
function clashesBrute(s) {
  let n = 0;
  for (const a of s.col) {
    if (a.hp.dead || !pOf(a)) continue;
    for (const b of s.col) {
      if (b.id <= a.id || b.hp.dead) continue;
      const k = S.clashAxis(a, b);
      if (k < 0 || hash3(a.id, b.id, s.tick ^ 0xc1a5) % 100 >= S.CLASH_PCT) continue;
      S.addOpinion(s, a.id, b.id, S.CLASH_OP);
      addThought(s, a, 'clash_of_custom'); addThought(s, b, 'clash_of_custom');
      n++;
    }
  }
  return n;
}
import { p2Of as pOf } from '../../js/game/people/needs.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

test('rules 1: a 60-person hold over 3 days hashes the same as with the brute-force day loops', () => {
  const run = (brute) => {
    const s = hold(60, 1, 3);
    if (brute) S.__setDayLoops({ lovers: S.loversBrute, weddings: S.weddingsBrute, clashes: clashesBrute });
    try { for (let d = 0; d < 3 * TICKS_PER_DAY; d++) tick(s); } finally { S.__setDayLoops(null); }
    return stateHash(s);
  };
  assert.equal(run(false), run(true));
});

test('rules 2 at 200 people: socialSystem < 3 ms at midnight; the midnight tick is printed', () => {
  const s = hold(200, 2, 2);
  const sys = tickSystems(), keep = sys.map((x) => x.fn);
  const soc = [], tot = [], rows = new Map();
  try {
    for (let m = 0; m < 3; m++) {
      while ((s.tick + 1) % TICKS_PER_DAY !== 0) tick(s);
      const cur = sys.map(() => 0);
      sys.forEach((x, k) => { const f = keep[k]; x.fn = (st) => { const a = performance.now(); f(st); cur[k] += performance.now() - a; }; });
      const t0 = performance.now(); tick(s); tot.push(performance.now() - t0);
      sys.forEach((x, k) => { x.fn = keep[k]; rows.set(`${x.slot}/${x.name}`, (rows.get(`${x.slot}/${x.name}`) || []).concat(cur[k])); });
      soc.push(cur[sys.findIndex((x) => x.slot === 'social' && x.name === 'social')]);
    }
  } finally { sys.forEach((x, k) => { x.fn = keep[k]; }); }
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const top = [...rows].map(([k, v]) => [k, med(v)]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
  console.log(`  midnight at 200 (rules 2): tick median ${med(tot).toFixed(2)} ms; socialSystem ${med(soc).toFixed(2)} ms; top: ${top}`);
  assert.ok(med(soc) < 3, `socialSystem ${med(soc).toFixed(2)} ms >= 3 ms`);
});
