// Step C2.8 (EMBERCROWN-CITY.md 3.2, 1.6): population caps, migrant waves, births, joiners and the busy throttle.
//   node --test tools/tests/caps.test.mjs
// Oracle: rules 1 keeps 30 / 40; rules 2 waves stop at the population cap (and come at half size from the soft cap);
// births stop at the strict cap; the busy throttle is frame-only (the hash is equal at 3x, 2x and a throttled mix).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim, foundColony } from '../../js/game/core/setup.js';
import { step, tick, BusyThrottle, livingCount } from '../../js/game/core/sim.js';
import { installContent } from '../../js/game/core/content.js';
import { stateHash } from '../../js/game/core/state.js';
import { TPS } from '../../js/game/core/time.js';
import { generateColonist, spawnColonist } from '../../js/game/people/colonists.js';
import { buildRegistry } from '../../js/data/schema.js';
import { ENTRIES } from '../../js/data/index.js';
import { CAPS, CAPS2 } from '../../js/data/balance.js';
import * as DV from '../../js/data/visitors.js';
import * as FM from '../../js/game/people/family.js';
import * as A from '../../js/game/threat/arrivals.js';
import { centrePlaza } from '../../js/game/colony/centre.js';

const REG = buildRegistry([...ENTRIES, { path: 'visitors.js', owner: 'G', mod: DV }]);
function colony(seed = 'C28') {
  installSim({ stage: '2', reset: true });
  installContent({ reg: REG });
  FM.installFamily();
  return foundColony({ seed, name: 'Cap Hold' });
}
const hb = (s) => centrePlaza(s);
const fill = (s, n) => { const h = hb(s); while (FM.headCount(s) < n) spawnColonist(s, generateColonist(s), h.x, h.y + 2); };
const sw = (s, o) => { s.st = s.st || {}; s.st.sw = { ...(s.st.sw || {}), ...o }; };
const wave = (s, heads, extra = {}) => A.waveSize({ wave: 5, season: 9, rep: [1e6, 0, 0, 1000, 0], heads, cap: A.popCapOf(s),
  soft: (s.rules | 0) >= 2 ? FM.softCapOf(s) : 0, adults: 120, crisis: false, fixedRoll: 0, thrPct: 100, ...extra });

test('C2.8 data: CAPS keeps 30/40; CAPS2 is 150/200 with the settings range', () => {
  assert.equal(CAPS.colonistsSoft, 30); assert.equal(CAPS.colonistsHard, 40);
  assert.equal(CAPS2.soft, 150); assert.equal(CAPS2.hard, 200);
  assert.ok(CAPS2.popMin === 20 && CAPS2.popMax === 200 && CAPS2.strictMax === 200);
});

test('C2.8 rules 1 keeps 30 / 40 (the player may only lower them)', () => {
  const s = colony(); s.rules = 1;
  assert.equal(FM.popCapOf(s), 30); assert.equal(A.popCapOf(s), 30);
  assert.equal(FM.strictCapOf(s), 40); assert.equal(FM.joinCapOf(s), 40); assert.equal(FM.softCapOf(s), 30);
  sw(s, { pop: 150, strict: 200 });
  assert.equal(FM.popCapOf(s), 30, 'a pop setting above 30 does not lift a rules 1 hold');
  assert.equal(FM.strictCapOf(s), 40);
  sw(s, { pop: 20, strict: 30 });
  assert.equal(FM.popCapOf(s), 20); assert.equal(FM.strictCapOf(s), 30);
  delete s.st.sw;
  fill(s, CAPS.colonistsHard);
  assert.equal(FM.birthPermille(s), 0, 'no birth at the R2 hard cap');
  assert.equal(wave(s, 30), 0, 'no wave at 30');
});

test('C2.8 rules 2: waves stop at the population cap and halve from the soft cap', () => {
  const s = colony(); s.rules = 2;
  assert.equal(FM.popCapOf(s), 150); assert.equal(FM.strictCapOf(s), 200); assert.equal(FM.joinCapOf(s), 150);
  const full = wave(s, 100);
  assert.ok(full > 1, `a wave below the soft cap (${full})`);
  for (let h = 100; h <= 210; h++) { const n = wave(s, h); assert.ok(h + n <= Math.max(150, h), `heads ${h} + wave ${n} <= 150`); if (h >= 150) assert.equal(n, 0); }
  sw(s, { pop: 180 });
  assert.equal(FM.popCapOf(s), 180, 'the player may raise the cap to the hard cap');
  assert.equal(FM.joinCapOf(s), 180);
  const atSoft = wave(s, 150), below = wave(s, 140);
  assert.ok(atSoft > 0 && atSoft <= Math.max(1, Math.floor(below / 2)), `half size from the soft cap (${atSoft} vs ${below})`);
  for (let h = 150; h <= 200; h++) { const n = wave(s, h); assert.ok(h + n <= Math.max(180, h)); if (h >= 180) assert.equal(n, 0); }
  sw(s, { pop: 60 });
  assert.equal(FM.popCapOf(s), 60);
  for (let h = 40; h <= 80; h++) { const n = wave(s, h); assert.ok(h + n <= Math.max(60, h)); if (h >= 60) assert.equal(n, 0); }
  sw(s, { pop: 999 });
  assert.equal(FM.popCapOf(s), 150, 'an out-of-range setting is the default');
});

test('C2.8 rules 2: births stop at the strict cap', () => {
  const s = colony(); s.rules = 2;
  sw(s, { strict: 60 });
  fill(s, 59);
  assert.ok(FM.birthPermille(s) > 0, 'room under the strict cap');
  fill(s, 60);
  assert.equal(FM.birthPermille(s), 0, 'at the player strict cap');
  sw(s, { strict: 200 });
  assert.ok(FM.birthPermille(s) > 0, '60 is under 200');
  fill(s, 200);
  assert.equal(FM.headCount(s), 200);
  assert.equal(FM.birthPermille(s), 0, 'at the hard cap');
  const n = livingCount(s);
  assert.ok(n >= 200);
});

test('C2.8 rules 2: births slow only above the soft cap (not above 40)', () => {
  const s = colony(); s.rules = 2;
  fill(s, 60);
  const p60 = FM.birthPermille(s);
  assert.equal(p60 > 0 && p60 >= Math.floor((DV.FAMILY.birthPermille * DV.FAMILY.lowFoodPct) / 100), true, 'not slowed at 60 living (rules 1 slows above 40)');
  fill(s, 151);
  const p151 = FM.birthPermille(s);
  assert.ok(p151 > 0 && p151 < p60, `slower above 150 (${p151} < ${p60})`);
});

test('C2.8 busy throttle: hysteresis, population gate, 3x only', () => {
  const b = new BusyThrottle();
  const dt = 1 / 60;
  for (let i = 0; i < 200; i++) b.observe(8, dt, 200, 3);
  assert.equal(b.busy, true); assert.equal(b.mult(3), 2); assert.equal(b.mult(2), 2); assert.equal(b.mult(1), 1); assert.equal(b.mult(5), 5);
  // at 2x the measured time is 2/3 of the 3x load: 3 ms measured is 4.5 at 3x, so it stays busy
  for (let i = 0; i < 200; i++) b.observe(3, dt, 200, 3);
  assert.equal(b.busy, true, 'hysteresis: a 4.5 ms load stays busy');
  for (let i = 0; i < 200; i++) b.observe(1, dt, 200, 3);
  assert.equal(b.busy, false); assert.equal(b.mult(3), 3);
  for (let i = 0; i < 200; i++) b.observe(8, dt, 149, 3);
  assert.equal(b.busy, false, 'never busy under busyPop');
  for (let i = 0; i < 200; i++) b.observe(8, dt, 200, 2);
  assert.equal(b.busy, false, 'never busy at 2x');
  for (let i = 0; i < 200; i++) b.observe(16, 2 / 60, 200, 3);
  assert.equal(b.busy, true, '30 fps frames are scaled to 60 Hz frames');
});

test('C2.8 busy throttle is frame-only: equal hashes at 3x, 2x and a throttled mix', () => {
  const T = 1500;
  const run = (scaleOf) => {
    const s = colony('C28-hash'); s.rules = 2;
    const b = new BusyThrottle({ ...CAPS2, busyPop: 1 });
    let acc = 0, f = 0;
    const t0 = s.tick;
    while (s.tick - t0 < T) {
      const want = 3, ms = ((f * 7919) % 13);     // a fake sim time per frame, 0-12 ms
      b.observe(ms, 1 / 60, livingCount(s), want);
      acc += (TPS / 60) * scaleOf(b, want);
      let n = Math.floor(acc); acc -= n;
      while (n-- > 0 && s.tick - t0 < T) tick(s);
      f++;
    }
    return stateHash(s);
  };
  const plain = (() => { const s = colony('C28-hash'); s.rules = 2; step(s, T); return stateHash(s); })();
  const h3 = run(() => 3), h2 = run(() => 2), hb2 = run((b, w) => b.mult(w));
  assert.equal(h3, plain); assert.equal(h2, plain); assert.equal(hb2, plain);
});
