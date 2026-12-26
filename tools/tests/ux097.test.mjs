// v0.9.7 UX (UX2): easier to understand and manipulate. The overlay list and legend (Temperature in C with the comfort
// line, Areas, the how-it-works line, the details lines), the Inspect card's facts and its one suggestion, the peek
// card's line, the one-time hints and the Hints switch, long-press labels, and the flag-off guarantee (every view as
// before). UI reads only: the state hash never moves. Small 32 x 32 x 5 holds carved on level Z (heat2.test.mjs's hold).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installSim } from '../../js/game/core/setup.js';
import { createColony, initRuntime, stateHash } from '../../js/game/core/state.js';
import { idx, TER, ctrW } from '../../js/game/core/grid.js';
import { addBuilding } from '../../js/game/core/apply.js';
import { newColonist, WORK_IDS, FIX } from '../../js/game/core/schema.js';
import { TICKS_PER_HOUR } from '../../js/game/core/time.js';
import { NEED } from '../../js/game/people/needs.js';
import { setHoldCentre } from '../../js/game/colony/centre.js';
import { UX2 } from '../../js/game/core/flags.js';
import { FL } from '../../js/game/world/pass.js';
import { OVERLAYS, overlaysFor, legendOf, ux2LegendLines, overlayDetails, ovName, UX2_MAIN } from '../../js/ui/overlays.js';
import { inspectInfo, peekLine, drainRect } from '../../js/ui/inspect.js';
import { setUx2, ux2On, explainLine, dueHint, hintsOn, setHintsOn, hintSeen, markHint, resetHints, HINTS, labelOf, coldNow, billNow } from '../../js/ui/explain.js';
import { t } from '../../js/ui/strings.js';

const Z = 2;
const on = (fn) => { setUx2(true); try { return fn(); } finally { setUx2(null); } };
const off = (fn) => { setUx2(false); try { return fn(); } finally { setUx2(null); } };
function hold(seed = 5) {
  installSim({ stage: '2', reset: true });
  const s = createColony(seed, { w: 32, d: 5, zS: 4, terrain: TER.ROCK });
  s.L.mat.fill(3);
  for (let y = 2; y <= 8; y++) for (let x = 2; x <= 12; x++) s.L.terrain[idx(x, y, Z)] = TER.ROUGH;
  for (let x = 13; x < 32; x++) s.L.terrain[idx(x, 5, Z)] = TER.ROUGH;
  s.L.fog.fill(255);
  s.tick = 22 * TICKS_PER_HOUR;
  initRuntime(s);
  setHoldCentre(s, 6, 5, Z);
  addBuilding(s, 'door', 13, 5, 0, null, { st: 'done', z: Z });
  initRuntime(s);
  return s;
}
function person(s, x, y, warmth) {
  const c = newColonist(s.next.col++, { name: 'Odile Marr', x: ctrW(x), y: ctrW(y), z: Z });
  for (let k = 0; k < WORK_IDS.length; k++) c.prio[k] = 0;
  if (warmth !== undefined) c.need[NEED.warmth] = warmth * FIX;
  s.col.push(c);
  return c;
}

test('the flag ships on (v0.9.7) and the switch follows it', () => {
  assert.equal(UX2, true);
  assert.equal(ux2On(), true);
  assert.equal(on(() => ux2On()), true);
});

test('flag off: the overlay list, names and legends are exactly as before', () => {
  const s = hold();
  off(() => {
    assert.deepEqual(overlaysFor(s), OVERLAYS.filter((k) => !['reach', 'power', 'beauty', 'pipes'].includes(k)));
    assert.ok(!overlaysFor(s).includes('zones'));
    assert.equal(ovName('heat'), t('ov.name.heat'));
    assert.deepEqual(legendOf('heat').map((e) => e.word), [1, 2, 3, 4, 5].map((c) => t('ov.c.heat.' + c)));
  });
});

test('overlays: six everyday modes first, Areas added, Temperature in C with the comfort line', () => {
  const s = hold();
  on(() => {
    const list = overlaysFor(s);
    assert.deepEqual(list.slice(0, UX2_MAIN.length), UX2_MAIN.slice());   // v0.9.8: Ores joins the everyday views
    assert.ok(list.includes('danger')); assert.ok(!list.includes('beauty'), 'v0.10.2: Beauty has moved in with Rooms');
    assert.equal(ovName('heat'), 'Temperature');
    assert.equal(ovName('zones'), 'Areas');
    const words = legendOf('heat').map((e) => e.word);
    assert.equal(words.length, 5);
    assert.ok(words.every((w) => / C/.test(w) || /^\d+-\d+ C$/.test(w)), words.join('|'));
    assert.deepEqual(legendOf('zones'), []);
    const lines = ux2LegendLines(s, 'heat');
    assert.equal(lines[0], explainLine('ov.heat'));
    assert.match(lines[1], /comfortable at 14\sC/);
    for (const k of UX2_MAIN) { const ln = explainLine('ov.' + k); assert.ok(ln && ln.length < 120, 'one short line: ' + k); }
    const det = overlayDetails(s, 'heat', Z);
    assert.ok(det.length >= 2, 'the details name the rooms');
    assert.ok(det.some((x) => /C/.test(x)));
    assert.ok(overlayDetails(s, 'water', Z).includes(t('ux2.ov.water.noFlood')));
  });
});

test('inspect: what is here, temperature and why, air, water, light, room, who, and one suggestion', () => {
  const s = hold();
  const c = person(s, 6, 5, 20);
  const i = idx(6, 5, Z);
  if (!s.L.fluid) s.L.fluid = new Uint8Array(s.L.terrain.length);
  const h0 = stateHash(s);
  on(() => {
    const inf = inspectInfo(s, i);
    const keys = inf.rows.map((r) => r.k);
    for (const k of ['here', 'temp', 'air', 'light', 'room', 'who']) assert.ok(keys.includes(k), 'row ' + k + ' in ' + keys);
    const temp = inf.rows.find((r) => r.k === 'temp');
    assert.match(temp.text, /^-?\d+\sC, /);
    assert.ok(temp.sub && temp.sub.length > 10, 'why it is that warm');
    assert.match(inf.rows.find((r) => r.k === 'who').text, new RegExp(c.name));
    assert.deepEqual(inf.tile, [6, 5, Z]);
    const tv = Number(temp.text.split(' ')[0]);
    if (tv < 14) assert.equal(inf.suggest && inf.suggest.id, 'brazier', 'a cold room suggests a brazier');
    // water: a deep tile suggests the water (Drain once FLUIDS2 ships)
    s.L.fluid[i] = 5;
    const w = inspectInfo(s, i);
    assert.ok(w.rows.some((r) => r.k === 'water'), 'the water row');
    assert.equal(w.suggest.id, 'drain');
    assert.ok(w.suggest.label.length > 2);
    assert.match(peekLine(s, i), /Water 5\/7/);
    s.L.fluid[i] = 0;
    const r = drainRect(s, i);
    assert.equal(r.z, Z); assert.ok(r.x0 <= 6 && r.x1 >= 6 && r.y0 <= 5 && r.y1 >= 5);
    assert.match(peekLine(s, i), /\sC, /);
  });
  assert.equal(stateHash(s), h0, 'inspect reads only');
});

test('hints: due once, never again, and the Hints switch silences them', () => {
  resetHints();
  const s = hold();
  person(s, 6, 5, 0);   // frozen through: cold
  s.tick = 22 * TICKS_PER_HOUR;
  const cold = coldNow(s);
  assert.ok(cold, 'a frozen person in a 12 C room at night is cold');
  assert.deepEqual(HINTS, ['cold', 'smoke', 'flood', 'ore', 'bill']);   // v0.9.8: where to find the ore work waits for
  if (cold) {
    const d = dueHint(s);
    assert.equal(d.id, 'cold');
    markHint('cold');
    assert.ok(hintSeen('cold'));
    const d2 = dueHint(s);
    assert.ok(!d2 || d2.id !== 'cold', 'never repeats');
  } else {
    markHint('cold');
  }
  for (const id of HINTS) { assert.ok(t('ux2.hint.' + id + '.text').length < 220, 'one or two sentences'); assert.ok(t('ux2.hint.' + id + '.fix')); }
  resetHints();
  setHintsOn(false);
  assert.equal(hintsOn(), false);
  assert.equal(dueHint(s), null, 'Hints off: nothing shows');
  setHintsOn(true);
  assert.equal(hintsOn(), true);
  assert.equal(billNow(hold()), null, 'no bench: no stuck bill');
  resetHints();
});

test('long-press labels: icon-only buttons have a name, worded buttons need none', () => {
  const btn = (text, label) => ({ tagName: 'BUTTON', textContent: text, getAttribute: (k) => (k === 'aria-label' ? label : null) });
  assert.equal(labelOf(btn('', 'Overlays')), 'Overlays');
  assert.equal(labelOf(btn('Build', 'Build')), '');
  assert.equal(labelOf(btn('', null)), '');
  assert.equal(labelOf({ tagName: 'DIV', textContent: '', getAttribute: () => 'x' }), '');
});
