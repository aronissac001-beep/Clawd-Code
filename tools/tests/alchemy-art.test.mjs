// v0.10.3 AART: mixtures as they are drawn and heard (js/engine/art/alchemy2.js, js/engine/render/alchfx.js,
// js/engine/audio/alchemy.js). No browser: canvas calls go to a stub that counts them, and the fight is a stand-in with the
// documented reads (effectsOn, liveClouds, shots). What is checked is the bookkeeping: each effect has its own shape and
// colour, a mixture tints every delivery, a cloud lies under the people in it, a flask bursts once where it lands with one
// sound, a changed one is a small animal by its id, the clock stands when the game or motion does, what is off screen costs
// nothing, and drawing writes nothing to the hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const COUNT = { draw: 0, log: null };
function fakeCtx(c) {
  const noop = () => {};
  return new Proxy({ canvas: c, imageSmoothingEnabled: true, globalAlpha: 1 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createImageData' || k === 'getImageData') return (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
      if (k === 'drawImage') return (c, x, y) => { COUNT.draw++; if (COUNT.log) COUNT.log.push(Math.round(x), Math.round(y), +(+t.globalAlpha).toFixed(3)); };
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
globalThis.document = globalThis.document || { createElement: () => { const c = { width: 300, height: 150 }; c.getContext = () => fakeCtx(c); return c; } };

const { installSim } = await import('../../js/game/core/setup.js');
const { createColony, stateHash, initRuntime } = await import('../../js/game/core/state.js');
const GR = await import('../../js/game/core/grid.js');   // live W: a hold sets its own size
const { TER, TILE: T } = GR;
const { addBuilding } = await import('../../js/game/core/apply.js');
const { FX_IDS, SHAPES } = await import('../../js/data/alchfight.js');
const { setAlch2 } = await import('../../js/game/core/flags.js');
const A = await import('../../js/engine/art/alchemy2.js');
const X = await import('../../js/engine/render/alchfx.js');
const { iconBits, ICON_NAMES } = await import('../../js/ui/icons.js');
const { SFX_NAMES } = await import('../../js/engine/audio.js');
const { ALCH_SFX, ALCH_VOL, alchSound } = await import('../../js/engine/audio/alchemy.js');
const { installKit, itemColour } = await import('../../js/engine/art/index.js');
installSim({ stage: '2', reset: true });

const IDS = Object.keys(A.ASPECT_ART);
const fx = new Map(), clouds = [], shots = [];
const mix = { mixInfo: (key) => { const [base, ...i] = key.split('+'); return { key, base, effects: i.map((aspect) => ({ aspect, radius: 1, strength: 3 })) }; }, mixOf: (it) => (it.m && it.m.includes('+') ? it.m : null) };
const fight = { effectsOn: (e) => fx.get(e) || [], liveClouds: () => clouds, shots: () => shots };
const bind = () => A.bindAlch2({ on: true, mix, fight });
const ALL = { x0: 0, y0: 0, x1: 64 * T, y1: 64 * T }, FAR = { x0: 50 * T, y0: 50 * T, x1: 60 * T, y1: 60 * T };
let clock = 10;
/** A small open hold, and a frame drawer whose sim runs (or stands). */
function field() {
  fx.clear(); clouds.length = shots.length = 0; bind();
  const s = createColony(3, { w: 64, terrain: TER.GRASS ?? 1 }); initRuntime(s); s.tick = 1000;
  const kit = { colonistSprite: () => sprite(), foeSprite: () => sprite(), animalSprite: () => sprite(), selectRing: () => sprite() };
  const g = fakeCtx({ width: 100, height: 100 }), layer = { lit: [], bars: [] };
  const frame = (o = {}) => {
    clock += 1 / 30; if (!o.held) s.tick++;
    const ctx = { time: clock, alpha: 0, reduceMotion: !!o.still, lvl: 0, scale: 1, kit, select: null, state: s }, view = o.view || ALL, n0 = COUNT.draw;
    layer.lit.length = layer.bars.length = 0;
    X.drawAlchUnder(g, s, view, ctx); const under = COUNT.draw - n0;
    let changed = 0;
    for (const e of o.people || []) { const m = { face: 1, walk: false, anim: 0 }; if (X.drawChanged(layer, g, s, { e, m }, ctx, e.x, e.y, 'villager')) changed++; else X.drawAlchMarks(layer, g, s, e, m, sprite(), e.x - 16, e.y - 40, ctx, 'villager'); }
    const mid = COUNT.draw;
    X.drawAlchOver(g, s, view, ctx);
    X.drawAlchDark(g, view, ctx, () => 3);
    return { under, over: COUNT.draw - mid, changed, st: { ...X.alchStats() } };
  };
  return { s, frame, layer, at: (x, y) => y * GR.W + x };
}
let ears = 0;
/** An audio engine that only writes down what it is asked to play. */
const earOf = (heard) => ({ ready: true, sfxBus: {}, ctx: { get currentTime() { return ears++; } }, play: (k) => heard.push(k) });
const SP0 = { c: document.createElement('canvas'), w: 32, h: 44, ax: 16, ay: 40, k: 2 };
SP0.c.width = 16; SP0.c.height = 22;
const sprite = () => SP0;
const man = (id, x, y) => ({ id, x: (x + 0.5) * T, y: (y + 0.5) * T, z: 0, hp: {} });

test('twelve effects: the ones the fight knows, each its own outline and its own colour, and the buttons use the same picture', () => {
  assert.deepEqual([...IDS].sort(), [...FX_IDS].sort());
  const shape = new Set(), colour = new Set();
  for (const id of IDS) {
    const v = A.ASPECT_ART[id], bits = A.bitsOf(v.icon);
    assert.equal(v.icon.length, 12); assert.ok(v.icon.every((r) => r.length === 12), id);
    shape.add(bits); colour.add(v.r[1]);
    assert.ok(ICON_NAMES.includes('alch.' + id), id);
    assert.equal(iconBits('alch.' + id).map((n) => n.toString(16).padStart(4, '0')).join(''), bits, `${id}: icons.js and the art agree`);
    assert.ok(ALCH_SFX.includes(v.sound), id);
  }
  assert.equal(shape.size, 12); assert.equal(colour.size, 12);
  // by shape alone: any two differ in a fifth of the pixels of the larger one
  const on = (id) => iconBits('alch.' + id), pop = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
  for (const a of IDS) for (const b of IDS) if (a < b) { const p = on(a), q = on(b); let d = 0, m = 0, k = 0; for (let y = 0; y < 16; y++) { d += pop(p[y] ^ q[y]); m += pop(p[y]); k += pop(q[y]); } assert.ok(d >= 0.2 * Math.max(m, k), `${a} and ${b}: ${d} of ${Math.max(m, k)}`); }
  for (const [id, v] of Object.entries(A.BASE_ART)) assert.equal(iconBits('alch.base.' + id).map((n) => n.toString(16).padStart(4, '0')).join(''), A.bitsOf(v.icon));
  for (const id of A.DELIVERIES) assert.equal(iconBits('alch.' + id).map((n) => n.toString(16).padStart(4, '0')).join(''), A.bitsOf(A.DELIVERY_ART[id]));
  assert.ok(A.aspectArt('something of the second age').r, 'an effect with no row of its own still has a look');
});

test('a mixture tints every delivery; mixtures that look alike share a picture; a stack without one keeps the plain art', () => {
  bind();
  for (const d of A.DELIVERIES) {
    const seen = new Set(IDS.map((id) => A.mixSprite(d, 'water+' + id)));
    assert.equal(seen.size, 12, d);
    assert.notEqual(A.mixSprite(d, 'water+heal'), A.mixSprite(d, 'water+heal+frost'), `${d}: the second effect shows`);
    const g = fakeCtx({}), n = COUNT.draw;
    assert.equal(A.drawMixItem(g, { k: d, m: 'oil+acid', n: 1, x: 1, y: 1 }), true); assert.equal(COUNT.draw, n + 1);
    assert.equal(A.drawMixItem(g, { k: d, m: null, n: 1, x: 1, y: 1 }), false);
  }
  assert.equal(A.drawMixItem(fakeCtx({}), { k: 'wood', m: 'oil+acid', n: 1, x: 1, y: 1 }), false);
  assert.equal(itemColour({ k: 'flask', m: 'water+frost', n: 1 }), A.ASPECT_ART.frost.r[1]);
});

test('the bench: plain while ALCH2 is off; with it on the retort takes the colour of what is made and moves only while someone works', () => {
  const s = createColony(4, { w: 64, terrain: TER.GRASS ?? 1 }), b = addBuilding(s, 'alchemist', 5, 5, 0, null, { st: 'done' }), reg = new Map(); initRuntime(s);
  bind();
  assert.equal(new Set([A.benchSprite(null, false, 0, 0), A.benchSprite('water+heal', false, 0, 0), A.benchSprite('water+heal', true, 1, 0), A.benchSprite('water+acid', true, 1, 0), A.benchSprite('water+acid', true, 2, 0), A.benchSprite('water+acid', true, 2, 1)]).size, 6);
  A.alchClock({ time: clock += 1 }, s);
  assert.deepEqual([A.benchNow(s, b).on, A.benchNow(s, b).key], [false, null]);
  b.bills = [{ id: 1, ingredients: { mix: 'water+heal' } }];
  s.col.push({ ...man(1, 5, 7), job: { i: 0, toils: [{ t: 'craft', b: b.id, bi: 0 }] } });
  A.alchClock({ time: clock += 1 }, s);
  assert.deepEqual([A.benchNow(s, b).on, A.benchNow(s, b).key], [true, 'water+heal']);
  let plain = 0;
  A.installAlchemy2((id, e) => reg.set(id, e), () => ({ draw: () => { plain++; } }), () => s, () => ({ kind: 'struct' }));
  const e = reg.get('alchemist'), g = fakeCtx({}), n = COUNT.draw;
  e.draw(g, b, { time: clock, state: s }, s); assert.deepEqual([plain, COUNT.draw - n], [0, 1]);
  A.bindAlch2({ on: null }); setAlch2(false);
  e.draw(g, b, { time: clock, state: s }, s); assert.equal(plain, 1, 'the old bench while the first age is off');
  setAlch2(null); bind();
});

test('off: nothing is drawn, whatever the fight says', () => {
  const f = field(); clouds.push({ i: f.at(5, 5), r: 1, key: 'water+heal', until: 1e9 });
  A.bindAlch2({ on: false });
  const r = f.frame(); assert.equal(r.under + r.over, 0);
  bind(); assert.ok(f.frame().under > 0);
});

test('a cloud: its body lies under the people, a few motes pass over them, walls stop it, and it thins away at its end', () => {
  const f = field();
  for (const id of IDS) {
    clouds.length = 0; clouds.push({ i: f.at(10, 10), r: 2, key: 'water+' + id, until: f.s.tick + 1e6 });
    let r; for (let k = 0; k < 20; k++) r = f.frame();
    assert.equal(r.under, 1, `${id}: its body is one picture on the ground`);
    assert.ok(r.over <= 9, `${id}: ${r.over} over the people`);
  }
  const open = X.cloudTiles(f.s, f.at(20, 20), 2).length;
  for (let y = 15; y < 26; y++) addBuilding(f.s, 'wall', 21, y, 0, 'granite', { st: 'done' });
  initRuntime(f.s);
  const cut = X.cloudTiles(f.s, f.at(20, 20), 2);
  assert.ok(cut.length < open && cut.every((i) => i % GR.W <= 20), 'nothing of it beyond the wall');
  clouds.length = 0; clouds.push({ i: f.at(10, 10), r: 2, key: 'water+heal', until: f.s.tick - 1 });
  assert.equal(f.frame().over, 0, 'one that is over shows no motes');
});

test('off screen, or on another level: nothing drawn and nothing heard', () => {
  const f = field();
  clouds.push({ i: f.at(5, 5), r: 1, key: 'water+heal', until: 1e9 }, { i: GR.PLANE + f.at(55, 55), r: 1, key: 'water+heal', until: 1e9 });
  shots.push({ id: 1, how: 'throw', key: 'water+blast', x0: 2 * T, y0: 5 * T, x1: 6 * T, y1: 5 * T, z: 0, t0: f.s.tick, t1: f.s.tick + 10 });
  const heard = []; alchSound.tick(earOf(heard), ALL); heard.length = 0;
  for (let k = 0; k < 20; k++) { const r = f.frame({ view: FAR }); assert.equal(r.under + r.over, 0); assert.equal(X.alchInFlight(), false); }
  alchSound.tick(earOf(heard), FAR); assert.deepEqual(heard, []);
});

test('a flask flies an arc, then bursts once where it lands, with the glass and the sound of its effect; a paused game holds it all', () => {
  const f = field(), heard = [], ear = earOf(heard);
  shots.push({ id: 7, how: 'throw', key: 'water+frost', x0: 2 * T, y0: 5 * T, x1: 8 * T, y1: 5 * T, z: 0, t0: f.s.tick, t1: f.s.tick + 12 });
  let r = f.frame(); assert.equal(X.alchInFlight(), true); assert.equal(r.st.bursts, 0);
  for (let k = 0; k < 9; k++) r = f.frame();
  alchSound.tick(ear, ALL); assert.deepEqual(heard, []);
  let most = 0; for (let k = 0; k < 6; k++) { r = f.frame(); most = Math.max(most, r.st.bursts); if (k === 3) shots.length = 0; }
  assert.equal(most, 1); assert.equal(X.alchInFlight(), false);
  alchSound.tick(ear, ALL); assert.deepEqual(heard.sort(), ['frostcrack', 'mixglass']);
  for (let k = 0; k < 60; k++) f.frame({ held: true });
  assert.equal(f.frame({ held: true }).st.bursts, 1, 'the pieces hang in the air while the game is paused');
  for (let k = 0; k < 60; k++) r = f.frame();
  assert.equal(r.st.bursts, 0);
  // one that is gone from the list between two frames came down as well
  shots.push({ id: 8, how: 'siege', key: 'ember+blast', x0: 2 * T, y0: 5 * T, x1: 8 * T, y1: 5 * T, z: 0, t0: f.s.tick, t1: f.s.tick + 4 });
  f.frame(); shots.length = 0; f.s.tick += 3; r = f.frame();
  assert.equal(r.st.bursts, 1); heard.length = 0; alchSound.tick(ear, ALL); assert.ok(heard.includes('blastthump'));
  assert.equal(X.readShot({ how: 'throw' }), null); assert.equal(X.readShot(null), null);
});

test('changed: a hare, hen, frog or piglet by the id, as the fight says; a puff each way, once, and none for old news', () => {
  for (let id = 0; id < 12; id++) assert.equal(A.beastKind(id), SHAPES[id % 4]);
  assert.equal(new Set(SHAPES.map((k) => A.beastSprite(k, '#ff0000', 0, false))).size, 4);
  assert.notEqual(A.beastSprite('hare', '#ff0000', 0, false), A.beastSprite('hare', '#0000ff', 0, false), 'it wears the colour of who it was');
  const f = field(), e = man(5, 6, 6), people = [e], heard = [], ear = earOf(heard);
  fx.set(e, [{ aspect: 'haste', until: 1e9, strength: 1 }]);
  for (let k = 0; k < 40; k++) assert.equal(f.frame({ people }).changed, 0);
  alchSound.tick(ear, ALL); heard.length = 0;
  fx.set(e, [{ aspect: 'change', until: 1e9, strength: 1 }]);
  let r, puffs = 0, was = 0;
  for (let k = 0; k < 12; k++) { r = f.frame({ people }); if (r.st.bursts > was) puffs++; was = r.st.bursts; }
  assert.equal(r.changed, 1); assert.equal(puffs, 1); assert.equal(f.layer.lit.length, 4, 'and it is seen in the dark');
  alchSound.tick(ear, ALL); assert.deepEqual(heard.sort(), ['poof', 'squeak']);
  for (let k = 0; k < 60; k++) f.frame({ people });
  fx.delete(e); was = 0; puffs = 0;
  for (let k = 0; k < 12; k++) { r = f.frame({ people }); if (r.st.bursts > was) puffs++; was = r.st.bursts; }
  assert.deepEqual([r.changed, puffs], [0, 1]);
  const old = man(6, 9, 9); fx.set(old, [{ aspect: 'change', until: 1e9, strength: 1 }]);
  for (let k = 0; k < 60; k++) f.frame();
  assert.equal(f.frame({ people: [old] }).st.bursts, 0, 'someone already changed when they come into view: no puff');
});

test('marks: haste, stoneskin, sleep and frost each show, few of them, and only on who has them', () => {
  const f = field();
  for (const id of ['haste', 'stoneskin', 'sleep', 'frost', 'heal', 'fear', 'acid', 'glow']) {
    const e = man(20 + IDS.indexOf(id), 6, 6); fx.set(e, [{ aspect: id, until: 1e9, strength: 3 }]);
    f.frame({ people: [e] }); const n = COUNT.draw; const r = f.frame({ people: [e] });
    assert.equal(r.st.marks, 1, id); assert.ok(COUNT.draw - n >= 1 && COUNT.draw - n <= 5, `${id}: ${COUNT.draw - n}`);
  }
  assert.equal(f.frame({ people: [man(40, 6, 6)] }).st.marks, 0);
});

test('the clock stands while the game is paused; under Reduce motion clouds and marks stand still', () => {
  const s = { tick: 5 }; let t = clock += 5;
  const step = (held, still) => { t += 1 / 30; if (!held) s.tick++; return A.alchClock({ time: t, reduceMotion: still }, s).now; };
  const a = step(false, false), b = step(false, false); assert.ok(b > a);
  for (let k = 0; k < 15; k++) step(true, false);
  const c = step(true, false), d = step(true, false); assert.equal(c, d, 'paused');
  step(false, true); assert.equal(A.alchClock({ time: t, reduceMotion: true }, s).still, true);
  clock = t + 1;
  const f = field(), people = ['haste', 'sleep', 'frost', 'heal', 'acid', 'fear', 'glow'].map((id, i) => { const e = man(60 + i, 4 + i, 6); fx.set(e, [{ aspect: id, until: 1e9, strength: 3 }]); return e; });
  IDS.forEach((id, i) => clouds.push({ i: f.at(4 + (i % 6) * 5, 12 + (i > 5 ? 6 : 0)), r: 1, key: 'water+' + id, until: 1e9 }));
  const pic = (still) => { COUNT.log = []; f.frame({ people, still }); const l = JSON.stringify(COUNT.log); COUNT.log = null; return l; };
  for (let k = 0; k < 40; k++) f.frame({ people });
  const m = pic(false); for (let k = 0; k < 9; k++) f.frame({ people }); assert.notEqual(pic(false), m, 'they move in play');
  const q = pic(true); for (let k = 0; k < 9; k++) f.frame({ people, still: true }); assert.equal(pic(true), q, 'and not under Reduce motion');
  const z = (k) => { let l; for (let j = 0; j < k; j++) { COUNT.log = []; f.frame({ people, held: true }); l = JSON.stringify(COUNT.log); COUNT.log = null; } return l; };
  assert.equal(z(20), z(20), 'nor while the game is paused');
});

test('drawing writes nothing to the hold, and every voice is known to the engine and quiet', () => {
  const f = field(), e = man(3, 6, 6);
  fx.set(e, [{ aspect: 'change', until: 1e9, strength: 1 }]);
  clouds.push({ i: f.at(6, 6), r: 2, key: 'water+heal+glow', until: 1e9 });
  shots.push({ id: 1, how: 'shot', key: 'water+acid', x0: 2 * T, y0: 5 * T, x1: 6 * T, y1: 5 * T, z: 0, t0: f.s.tick, t1: f.s.tick + 5 });
  const h = stateHash(f.s), saw = JSON.stringify([clouds, shots, e]);
  for (let k = 0; k < 12; k++) f.frame({ held: true, people: [e] });
  assert.equal(stateHash(f.s), h); assert.equal(JSON.stringify([clouds, shots, e]), saw);
  for (const k of ALCH_SFX) { assert.ok(SFX_NAMES.includes(k), k); assert.ok(ALCH_VOL[k] === undefined || ALCH_VOL[k] <= 1, k); }
  assert.equal(typeof installKit, 'function');
});

test('with the hold\'s own rules and fight: a flask thrown is seen in the air, bursts, and leaves its cloud', async () => {
  const F = await import('../../js/game/threat/alchfight.js'), M = await import('../../js/game/colony/alchemy.js');
  const f = field(); A.bindAlch2({ mix: null, fight: null, on: true }); setAlch2(true);
  try {
    const looks = new Set(M.allMixes().map((k) => A.mixLook(k).a)); looks.delete('other');
    assert.deepEqual([...looks].sort(), [...FX_IDS].sort(), 'every effect the rules can make has its look');
    for (const d of A.DELIVERIES) assert.equal(M.itemOfDelivery(d), A.deliveryOf(d));
    const at = f.at(12, 6), key = 'water+salt';
    assert.equal(A.mixLook(key).a, 'frost');
    assert.equal(F.useMix(f.s, key, { how: 'throw', at, from: { x: 4 * T, y: 6 * T, z: 0 } }).ok, true);
    const step = () => { const r = f.frame(); F.mixSystem(f.s); return r; };
    step(); assert.equal(X.alchInFlight(), true);
    let burst = 0, cloud = 0; for (let k = 0; k < 60; k++) { const r = step(); burst = Math.max(burst, r.st.bursts); cloud = Math.max(cloud, r.st.clouds); }
    assert.deepEqual([burst, cloud, X.alchInFlight()], [1, 1, false]);
  } finally { setAlch2(null); bind(); }
});
