// v0.10.2 FART: the pipes, gauges, steam and moving air as they are drawn and heard (js/engine/art/pipes3.js and its section of
// js/engine/audio/machines.js). No browser: canvas calls go to a stub that counts them. What is checked is the bookkeeping:
// every shape and state has its own picture, joins meet at the tile edge, the state comes from the hold, the clock stands when
// the game or motion does, what is off screen costs nothing, the tint of bad air stays thin, and drawing writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const COUNT = { draw: 0, fill: 0 };
function fakeCtx(c) {
  const noop = () => {};
  return new Proxy({ canvas: c, imageSmoothingEnabled: true, globalAlpha: 1 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createImageData' || k === 'getImageData') return (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
      if (k === 'drawImage') return () => { COUNT.draw++; };
      if (k === 'fillRect') return () => { COUNT.fill++; };
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
globalThis.document = globalThis.document || { createElement: () => { const c = { width: 300, height: 150 }; c.getContext = () => fakeCtx(c); return c; } };

globalThis.location = globalThis.location || { search: '?flow3=1' };   // the rows of the parts wait for the flag (schema.js gateOpen)
const { installSim } = await import('../../js/game/core/setup.js');
const { createColony, stateHash, initRuntime } = await import('../../js/game/core/state.js');
const GR = await import('../../js/game/core/grid.js');   // live W: a hold sets its own size
const { TER, TILE: T } = GR;
const { addBuilding } = await import('../../js/game/core/apply.js');
const { setFlow3 } = await import('../../js/game/core/flags.js');
const F = await import('../../js/engine/art/pipes3.js');
const { ART } = await import('../../js/engine/art/keys.js');
const { ALL_PARTS, installKit } = await import('../../js/engine/art/index.js');
const { ICON_NAMES, iconBits } = await import('../../js/ui/icons.js');
const { SFX_NAMES } = await import('../../js/engine/audio.js');
const { FV, MV, FLOW_SFX, HISS_MAX, CHUG_MAX, hissTarget, chugTarget, chugRate, flowSound, machineSound } = await import('../../js/engine/audio/machines.js');
const { Particles, setAirPush } = await import('../../js/engine/particles.js');

/** The pixels a drawer paints on a grid of w x h with its origin at (ox, oy). */
function paint(fn, o, w = 16, h = 20, ox = 0, oy = 0) {
  const px = new Array(w * h).fill('');
  const put = (x, y, c) => { x = (x | 0) + ox; y = (y | 0) + oy; if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
  const p = {
    ox: 0, oy: 0, px: put, rect(x, y, a, b, c) { for (let j = 0; j < (b | 0); j++) for (let i = 0; i < (a | 0); i++) put((x | 0) + i, (y | 0) + j, c); },
    hl(x, y, n, c) { this.rect(x, y, n, 1, c); }, vl(x, y, n, c) { this.rect(x, y, 1, n, c); }, shadow() {},
    dither(x, y, a, b, c, l) { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) if ((i * 7 + j * 5) % 16 < l) put(x + i, y + j, c); },
    line(x0, y0, x1, y1, c) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let k = 0; k <= n; k++) put(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), c); },
    ellipse(cx, cy, rx, ry, c) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) put(x, y, c); },
    disc(cx, cy, r, c) { this.ellipse(cx, cy, r, r, c); }, ring(cx, cy, r, c) { for (let a = 0; a < 64; a++) put(Math.round(cx + Math.cos(a / 10) * r), Math.round(cy + Math.sin(a / 10) * r), c); },
  };
  fn(p, { W: 16, H: 16, v: 0, n: 0, mask: 0, mach: 0, st: 0, ...o });
  return px;
}
const MATS = ['wood', 'copper', 'iron'];

test('a pipe: 16 shapes in every metal, each its own picture, and each arm reaches its edge where the next one starts', () => {
  for (const mat of MATS) {
    const seen = new Set();
    for (let mask = 0; mask < 16; mask++) {
      const px = paint(F.FLOW3_ART.pipe, { mat, mask });
      seen.add(px.join());
      const edge = [[7, 0], [15, 7], [7, 15], [0, 7]].map(([x, y]) => px[y * 16 + x] !== '');
      for (let d = 0; d < 4; d++) assert.equal(edge[d], !!(mask & (1 << d)), `${mat} ${mask} side ${d}`);
    }
    assert.equal(seen.size, 16, mat);
  }
  assert.equal(new Set(MATS.map((mat) => paint(F.FLOW3_ART.pipe, { mat, mask: 10 }).map((c) => (c ? 1 : 0)).join(''))).size >= 2, true, 'the metals differ by shape too');
  const base = { mat: 'copper', mask: 10 };
  const all = [base, { ...base, st: 1 }, { ...base, st: 2 }, { ...base, st: 3 }, { ...base, up: true }, { ...base, dn: true }, { ...base, lag: true }, { ...base, mask: 8, mach: 2 }].map((o) => paint(F.FLOW3_ART.pipe, o).join());
  assert.equal(new Set(all).size, all.length, 'sound, frozen, broken, leaking, up, down, lagged and joined to a machine all differ');
  // a broken piece shows a gap in the middle
  assert.equal(paint(F.FLOW3_ART.pipe, { ...base, st: 2 })[8 * 16 + 8], '');
});

test('the parts: every state its own picture, and a valve open or shut differs by outline as well as by colour', () => {
  const sig = (look, o) => paint(F.FLOW3_ART[look], o, 60, 60, 6, 26).join();
  const line = (look, o) => paint(F.FLOW3_ART[look], o, 60, 60, 6, 26).map((c) => (c ? 1 : 0)).join('');
  for (const ns of [false, true]) { assert.equal(new Set([0, 1, 2, 3].map((v) => sig('valve', { v, ns }))).size, 4); assert.notEqual(line('valve', { v: 0, ns }), line('valve', { v: 1, ns })); }
  for (const [w, h] of [[16, 16], [32, 32]]) assert.equal(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8].map((v) => sig('tank', { W: w, H: h, v, kind: 'water' }))).size, 9, 'nine levels');
  assert.notEqual(sig('tank', { v: 4, kind: 'water' }), sig('tank', { v: 4, kind: 'steam' }));
  assert.equal(new Set([0, 1, 2, 3].map((v) => sig('grille', { v }))).size, 4);
  assert.equal(new Set([0, 1, 2, 3].map((v) => sig('radiator', { v }))).size, 4);
  assert.equal(new Set([0, 1, 2, 3, 4, 5, 6, 7].map((n) => sig('engine', { W: 32, H: 32, n }))).size, 8);
  assert.equal(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8].map((v) => sig('gauge', { v }))).size, 9);
  assert.equal(F.needle(0, 100), 0); assert.equal(F.needle(1, 100), 1); assert.ok(F.needle(80, 100) >= 6, 'the warning at 80 percent stands in the red'); assert.ok(F.needle(75, 100) < 6); assert.equal(F.needle(500, 100), 8);
});

test('every part of the data has a look, a key and a drawer; the icons and voices are there', () => {
  assert.deepEqual(['pipe', 'tank', 'grille', 'valve', 'radiator', 'steamengine'].filter((id) => !F.FLOW3_STRUCTS.some((r) => r[0] === id)), []);
  for (const [id] of F.FLOW3_STRUCTS) { assert.ok(F.flowLook(id), id); assert.ok(ART['struct.' + id], id); }
  assert.ok(ALL_PARTS.flow3part);
  for (const id of ['wall', 'boiler', 'pump', 'well', 'bellowsfan', 'cistern']) assert.equal(F.flowLook(id), null, id);
  for (const n of ['pipe', 'valve', 'tank', 'grille', 'radiator', 'engine', 'gauge', 'leak', 'steam', 'air']) { assert.ok(ICON_NAMES.includes('mach.' + n), n); assert.ok(iconBits('mach.' + n).some((r) => r)); }
  for (const n of FLOW_SFX) assert.ok(SFX_NAMES.includes(n), n);
});

// ---- a small hold with fakes of the two sim modules (their documented shapes) ----
setFlow3(true);
installSim({ stage: '2', reset: true });
const G = document.createElement('canvas').getContext('2d');
const entries = new Map();
let S = null;
installKit((k, e) => entries.set(k, e), () => {}, { state: () => S });
setFlow3(null);
const vox = (x, y) => y * GR.W + x;
function hold() {
  const s = createColony(7, { w: 64, terrain: TER.GRASS ?? 1 });
  s.L.fog.fill(255); S = s;
  return s;
}
const put = (s, d, x, y, mat = null, o = {}) => addBuilding(s, d, x, y, 0, mat, { st: 'done', ...o });
/** pipes: { 'x,y': { mat, br, ice, leak } }; net: what netAt says of all of them; ports: tiles where a machine joins. */
function fakePipes(pipes, net, more = {}) {
  const at = new Map(Object.entries(pipes).map(([k, p]) => { const [x, y] = k.split(',').map(Number); return [vox(x, y), { mat: 'copper', ...p }]; })), ports = new Set((more.ports || []).map(([x, y]) => vox(x, y)));
  let reads = 0;
  return {
    reads: () => reads,
    pipeAt: (s, i) => at.get(i) || null, netAt: () => { reads++; return net; },
    pipePieces: () => [...at].map(([i]) => { let m = 0; for (const [b, d] of [[1, -GR.W], [2, 1], [4, GR.W], [8, -1]]) if (at.has(i + d) || ports.has(i + d)) m |= b; return { i, x: i % GR.W, y: (i / GR.W) | 0, m }; }),
    engineState: (s, b) => ({ pct: b.fakePct ?? 100, load: 100 }), valveState: (s, b) => b.fakeValve || { shut: false, over: false, at: 0, blow: false }, grilleState: (s, b) => b.fakeWay || { depth: 0, way: null },
  };
}
const STEAMNET = { id: 1, holds: 'steam', amount: 800, capacity: 400, pressure: 200, limit: 400, sources: [], uses: [], leaks: [] };
const VIEW = { x0: 0, y0: 0, x1: 640, y1: 640 };
let clock = 100;
/** One frame, k seconds later; the tick moves unless held. */
function frame(s, o = {}) { clock += o.dt ?? 1 / 60; if (!o.held) s.tick++; const ctx = { time: clock, reduceMotion: !!o.reduce, lvl: -1, state: s }; const n = F.drawPipes3(G, s, o.view || VIEW, ctx); F.flowClock(ctx, s); return { n, ctx }; }

test('off, nothing is drawn or asked; on, only what is in view is', () => {
  const s = hold(), P = fakePipes({ '5,5': {}, '6,5': {}, '7,5': {} }, STEAMNET);
  F.bindFlow3(null, P);
  setFlow3(false); COUNT.draw = 0;
  assert.equal(frame(s).n, 0); assert.equal(COUNT.draw, 0); assert.equal(P.reads(), 0);
  assert.equal(F.drawAir3(G, s, VIEW, { time: clock, lvl: -1 }), false, 'the haze of before stays');
  setFlow3(true);
  assert.equal(frame(s, { dt: 1 }).n, 3); assert.equal(COUNT.draw, 3);
  assert.equal(frame(s, { view: { x0: 40 * T, y0: 40 * T, x1: 50 * T, y1: 50 * T } }).n, 0, 'off screen');
  F.bindFlow3(null, null); assert.equal(frame(s, { dt: 1 }).n, 0, 'a sim part that is not there draws nothing');
  setFlow3(null);
});

test('a run goes on through a torn piece and a shut valve, and a pipe beside it stays apart', () => {
  setFlow3(true);
  const s = hold(), P = fakePipes({ '5,5': {}, '6,5': { br: true }, '7,5': {}, '8,5': {}, '9,5': {}, '8,4': {} }, STEAMNET);
  // the sim's masks: a torn piece and one under a shut valve join nothing, nor does the line above
  const m = { '5,5': 0, '6,5': 0, '7,5': 0, '8,5': 0, '9,5': 0, '8,4': 0 }, bare = P.pipePieces;
  P.pipePieces = () => bare().map((q) => ({ ...q, m: m[`${q.x},${q.y}`] }));
  put(s, 'valve', 8, 5); initRuntime(s);
  F.bindFlow3(null, P); frame(s, { dt: 1 });
  const at = (x, y) => F.pieceAt(x, y).mask;
  assert.equal(at(6, 5), 10, 'torn, and still in line'); assert.equal(at(5, 5), 2); assert.equal(at(7, 5), 10); assert.equal(at(8, 5), 10); assert.equal(at(9, 5), 8);
  assert.equal(at(8, 4), 0, 'the other line does not join the valve');
  setFlow3(null);
});

test('a long straight run is few pictures, drawn as long as any of it is in view', () => {
  setFlow3(true);
  const s = hold(), pipes = {}; for (let x = 4; x < 24; x++) pipes[`${x},5`] = {}; for (let y = 8; y < 14; y++) pipes[`4,${y}`] = { mat: 'iron' }; pipes['12,5'] = { leak: 1 };
  F.bindFlow3(null, fakePipes(pipes, STEAMNET));
  COUNT.draw = 0; assert.equal(frame(s, { dt: 1, view: { x0: 0, y0: 0, x1: 900, y1: 900 } }).n, 26, 'every piece is there'); assert.ok(COUNT.draw <= 11, `${COUNT.draw} pictures`);
  assert.equal(F.pieceAt(12, 5).len, 1, 'a piece with a leak stays its own');
  COUNT.draw = 0; frame(s, { view: { x0: 10 * T, y0: 5 * T, x1: 10.5 * T, y1: 6 * T } }); assert.ok(COUNT.draw >= 1, 'its first tile is off screen, the rest is not');
  setFlow3(null);
});

test('an arm that meets a machine ends in a plate, one that meets a pipe does not, whatever the width of the map', () => {
  setFlow3(true);
  const s = hold();
  F.bindFlow3(null, fakePipes({ '5,5': {}, '5,6': {}, '5,7': {}, '6,6': {}, '5,20': { br: true }, '5,19': {}, '5,21': {}, '5,18': {} }, STEAMNET, { ports: [[7, 6], [5, 4]] }));
  frame(s, { dt: 1 });
  const at = (x, y) => { const r = F.pieceAt(x, y); return [r.mask, r.mach]; };
  assert.deepEqual(at(5, 6), [7, 0]); assert.deepEqual(at(5, 5), [4, 1]); assert.deepEqual(at(5, 7), [1, 0]); assert.deepEqual(at(6, 6), [8, 2]);
  assert.deepEqual(at(5, 20), [5, 0], 'torn, in a run from north to south'); assert.deepEqual(at(5, 18), [4, 0]);
  setFlow3(null);
});

test('the clock stands when the game is paused and under Reduce motion, and the marks still show', () => {
  setFlow3(true);
  const s = hold(); F.bindFlow3(null, fakePipes({ '5,5': { br: 1 } }, STEAMNET));
  for (let k = 0; k < 30; k++) frame(s);
  const a = F.engineFrame(1, 0); for (let k = 0; k < 9; k++) frame(s); assert.notEqual(F.engineFrame(1, 0), a, 'it turns');
  const paused = () => { for (let k = 0; k < 40; k++) frame(s, { held: true }); return F.engineFrame(1, 0); };
  const p0 = paused(); for (let k = 0; k < 25; k++) { frame(s, { held: true }); assert.equal(F.engineFrame(1, 0), p0, 'paused'); }
  for (let k = 0; k < 25; k++) { frame(s, { reduce: true }); assert.equal(F.engineFrame(1, 0), 0, 'Reduce motion'); }
  COUNT.draw = COUNT.fill = 0; F.drawFlowFx(G); assert.ok(COUNT.draw + COUNT.fill > 0, 'the burst is still marked');
  setFlow3(null);
});

test('what a part shows comes from the hold: level, valve, warmth, way of the air; an engine runs by its pressure', () => {
  setFlow3(true);
  const s = hold(); F.bindFlow3(null, fakePipes({}, null));
  const b = (def, o = {}) => ({ id: 9, def, st: 'done', x: 5, y: 5, z: 0, ...o }), wet = (amount) => ({ holds: 'water', amount, capacity: 800, pressure: 50, limit: 150 });
  assert.equal(F.flowState(s, b('tank'), null).v, 0); assert.equal(F.flowState(s, b('tank'), wet(1)).v, 1, 'a drop shows'); assert.equal(F.flowState(s, b('tank'), wet(400)).v, 4); assert.equal(F.flowState(s, b('tank'), wet(900)).v, 8);
  const valve = (o) => F.flowState(s, b('valve', { fakeValve: o }), STEAMNET).v;
  assert.equal(valve({}), 0); assert.equal(valve({ shut: true }), 1); assert.equal(valve({ over: true, at: 75 }), 2); assert.equal(valve({ over: true, blow: true }), 3);
  assert.equal(F.flowState(s, b('radiator'), STEAMNET).v > F.flowState(s, b('radiator'), { ...STEAMNET, pressure: 20 }).v, true); assert.equal(F.flowState(s, b('radiator'), wet(400)).v, 0, 'water does not warm it');
  assert.equal(F.flowState(s, b('grille', { fakeWay: { depth: 0, way: 'out' } }), STEAMNET).v, 1); assert.equal(F.flowState(s, b('grille', { fakeWay: { depth: 0, way: 'in' } }), null).v, 2); assert.equal(F.flowState(s, b('grille'), null).v, 0);
  assert.equal(F.flowState(s, b('tank', { st: 'bp' }), wet(400)).v, 0, 'a plan is empty');
  const e = b('steamengine'); assert.equal(F.engineSpeed(s, e, null), 0); assert.equal(F.engineSpeed(s, { ...e, st: 'bp' }, STEAMNET), 0); assert.equal(F.engineSpeed(s, e, { ...STEAMNET, amount: 0 }), 0); assert.equal(F.engineSpeed(s, e, { ...STEAMNET, holds: 'water' }), 0);
  const at = (pressure) => F.engineSpeed(s, e, { ...STEAMNET, pressure });
  assert.ok(at(80) < at(200) && at(200) < at(400), 'more pressure, faster'); assert.equal(at(900), 1); assert.equal(F.engineSpeed(s, { ...e, fakePct: 0 }, STEAMNET), 0, 'full pressure and nothing to turn');
  setFlow3(null);
});

test('air: the tint is thin at its worst, clean air has none, and the drift goes to the openings by their rate', () => {
  assert.ok(F.TINT_MAX <= 0.3);
  assert.equal(F.airLook(null).a, 0); assert.equal(F.airLook({ level: 'fresh', air: 100 }).a, 0);
  const l = (level, o) => F.airLook({ level, air: 50, ...o });
  assert.equal(l('smoky', { smoke: 20 }).k, 1); assert.equal(l('choking', { foul: 50 }).k, 2); assert.equal(l('explosive', { firedamp: 9 }).k, 3); assert.equal(l('scalding', { steam: 60 }).k, 0);
  assert.ok(l('smoky', { smoke: 20 }).a < l('choking', { smoke: 90 }).a);
  for (const level of ['stale', 'damp', 'thin', 'smoky', 'choking', 'explosive', 'scalding', 'new']) { const a = l(level, { smoke: 9999, foul: 9999, steam: 9999, firedamp: 9999 }).a; assert.ok(a >= 0 && a <= 1, level); }
  const s = hold(), from = (openings, x = 10.5, y = 10.5) => { F.bindFlow3({ gasNode: () => ({ openings }) }, null); return { ...F.driftAt(F.waysOf(s, 1), x, y) }; };
  const door = (x, y, rate) => ({ to: 2, by: 'doorshut', rate, at: vox(x, y), dir: [1, 0] });
  let d = from([door(20, 10, 50)]); assert.ok(d.dx > 0.99 && Math.abs(d.dy) < 0.01);
  d = from([door(20, 10, -50)]); assert.ok(d.dx < -0.99, 'air that comes in pushes away from there');
  d = from([door(20, 10, 50), door(0, 10, 150)]); assert.ok(d.dx < -0.99, 'the greater flow wins');
  const flue = { to: 'sky', by: 'chimney', rate: 60, at: vox(12, 10), dir: [0, -1] };
  assert.ok(from([flue]).dx > 0.9, 'to the chimney'); d = from([flue], 12.5, 10.5); assert.ok(d.dy < -0.99, 'and up it');
  assert.ok(from([door(20, 10, 10)]).sp < from([door(20, 10, 150)]).sp);
  assert.ok(from([]).sp < 0.1, 'shut in: it hangs'); assert.ok(from([door(20, 10, 0)]).sp < 0.1, 'even: it hangs');
});

test('bad air shows on a level below ground, where the renderer hands over a view of the level and not the hold', async () => {
  setFlow3(true);
  const { LevelViews } = await import('../../js/engine/render/levelview.js'), { drawHaze } = await import('../../js/engine/render/atmos2fx.js');
  const s = createColony(3, { w: 64, h: 64, d: 6, terrain: TER.ROCK }); s.L.fog.fill(255);
  const z = 2, at = (x, y) => (z * GR.H + y) * GR.W + x;
  for (let y = 10; y < 14; y++) for (let x = 10; x < 16; x++) s.L.terrain[at(x, y)] = TER.STONE;
  initRuntime(s);
  let level = 'choking'; const asked = new Set();
  F.bindFlow3({ gasAt: (q, i) => { asked.add(q); return { node: 7, air: 40, smoke: 90, level }; }, gasNode: () => ({ openings: [] }) }, null);
  const views = new LevelViews(); views.setState(s); const v = views.get(z); assert.equal(v.__lvl, z);
  const tint = () => { COUNT.fill = 0; clock += 1; s.tick++; drawHaze(G, v, VIEW, { time: clock, lvl: z, state: s }); return COUNT.fill; };
  assert.ok(tint() >= 4, 'a run of tint a row'); assert.deepEqual([...asked], [s], 'the hold is asked, not its view');
  level = 'fresh'; F.bindFlow3({ gasAt: () => ({ node: 7, air: 100, level }) }, null); assert.equal(tint(), 0);
  setFlow3(null); createColony(7, { w: 64, terrain: TER.GRASS ?? 1 });   // one level again for the tests below
});

test('drawing writes nothing into the hold: every part, a wall and a boiler, plans and works in progress', () => {
  setFlow3(true);
  const s = hold();
  const parts = F.FLOW3_STRUCTS.filter(([id]) => F.flowLook(id) !== 'pipe').map(([id], k) => put(s, id, 4 + (k % 5) * 3, 4 + ((k / 5) | 0) * 3));
  const wall = put(s, 'wall', 8, 12, 'granite'); put(s, 'boiler', 12, 12); put(s, 'pipe', 16, 12, 'copper', { st: 'bp' }); put(s, 'pipe', 17, 12, 'iron', { st: 'frame', work: 6 }); put(s, 'tank', 20, 12, null, { st: 'bp' });
  initRuntime(s);
  F.bindFlow3({ gasAt: () => ({ node: 1, air: 40, smoke: 90, level: 'choking' }), gasNode: () => ({ openings: [{ to: 2, by: 'doorshut', rate: 80, at: vox(3, 3), dir: [1, 0] }] }) }, fakePipes({ '7,12': { leak: 1 }, '8,12': {}, '9,12': { br: 1 }, '10,12': { ice: 1 } }, STEAMNET));
  const h = stateHash(s), json = JSON.stringify(s.bld);
  for (let k = 0; k < 20; k++) {
    const { ctx } = frame(s, { held: true, dt: 0.2 });
    for (const b of s.bld) if (b) { const e = entries.get(`struct.${b.def}`) || entries.get(b.def); assert.ok(e, b.def); e.draw(G, b, ctx, s); }
    F.drawFlowFx(G); assert.equal(F.drawAir3(G, s, VIEW, ctx), true);
  }
  assert.equal(stateHash(s), h); assert.equal(JSON.stringify(s.bld), json); assert.ok(wall && parts);
  setFlow3(null);
});

test('dust and smoke go with the air of their room, and stand without it; sparks do not', () => {
  const run = (kind, push) => { setAirPush(push); const p = new Particles(), q = p.spawn(kind, 100, 100, { life: 9 }); for (let k = 0; k < 30; k++) p.update(1 / 60); return q.x - 100; };
  const east = () => ({ dx: 1, dy: 0, sp: 1 });
  for (const kind of ['puff', 'mote']) { assert.equal(run(kind, null), 0); assert.ok(run(kind, east) > 5, kind); }
  assert.equal(run('spark', east), 0);
  setAirPush(F.airPush);
});

test('the voices: hiss and chug quiet and capped, released when nothing sounds, the cues once', () => {
  assert.equal(hissTarget(0), 0); assert.ok(hissTarget(1) < hissTarget(4)); assert.ok(hissTarget(99) <= HISS_MAX && HISS_MAX <= 0.1);
  assert.equal(chugTarget(0), 0); assert.ok(chugTarget(99) <= CHUG_MAX && CHUG_MAX <= 0.1); assert.ok(chugRate(0.2) < chugRate(1), 'a faster engine chugs faster');
  FV.hiss = FV.hx = FV.chug = FV.cx = FV.top = 0; MV.cue.length = 0;   // what the drawing above left
  let made = 0; const played = [];
  const param = () => ({ value: 0, setTargetAtTime() {} }), node = () => ({ gain: param(), pan: param(), playbackRate: param(), frequency: param(), Q: param(), connect() {}, disconnect() {}, start() {}, stop() {} });
  const c = { currentTime: 1, sampleRate: 8000, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: () => { made++; return node(); }, createGain: node, createStereoPanner: node, createBiquadFilter: node };
  const eng = { ctx: c, ready: true, muted: false, sfxBus: {}, play: (k) => played.push(k) }, view = { x0: 0, x1: 640 };
  const tick = (hiss) => { FV.hiss = hiss; FV.hx = hiss * 100; c.currentTime += 0.3; flowSound.tick(eng, view, false); };
  tick(0); assert.equal(made, 0, 'nothing sounding, nothing made');
  tick(1); tick(1); assert.equal(made, 1, 'one source for all of them'); assert.equal(FV.hiss, 0, 'the tally is taken each frame');
  for (let k = 0; k < 40; k++) tick(0); tick(1); assert.equal(made, 2, 'it was let go, and made again');
  FV.hiss = 9; c.currentTime += 0.3; flowSound.tick(eng, view, true); assert.equal(flowSound.st.hiss, 0, 'Battery saver');
  MV.cue.push({ k: 'pipeburst', x: 10 }); machineSound.tick(eng, view, false); assert.deepEqual(played, ['pipeburst']);
});
