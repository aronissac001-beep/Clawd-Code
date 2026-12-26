// Gate test `flowui` (v0.10.2 FUI): pipes in two taps, the gauge, a room's air in words, the ready-made setups
// (js/ui/flowui.js, js/engine/render/flow3.js). No page: a small stand-in for the DOM. A blank hold, FLOW3 on.
import './flow3url.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

/** Enough of a DOM for kit.js h(): elements that keep their class, text, children and attributes. */
class El {
  constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; this._t = ''; this._c = new Set(); this.on = {}; const c = this._c; this.classList = { add: (...x) => x.forEach((y) => c.add(y)), remove: (...x) => x.forEach((y) => c.delete(y)), toggle: (x, f) => (f ? c.add(x) : c.delete(x)), contains: (x) => c.has(x) }; }
  get className() { return [...this._c].join(' '); } set className(v) { this._c.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => this._c.add(x)); }
  append(...l) { for (const x of l) if (x !== null && x !== undefined) this.children.push(x); } prepend(...l) { this.children.unshift(...l.filter(Boolean)); } appendChild(x) { this.children.push(x); return x; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = v; if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { this.on[k] = f; } removeEventListener() {} get firstChild() { return this.children[0] || null; } removeChild(x) { this.children = this.children.filter((y) => y !== x); }
  get textContent() { return this._t + this.children.map((x) => (x instanceof El ? x.textContent : String(x.data ?? x))).join(' '); } set textContent(v) { this._t = String(v); this.children = []; }
  set innerHTML(v) { this.html = v; } get innerHTML() { return this.html || ''; }
  all() { return [this, ...this.children.flatMap((x) => (x instanceof El ? x.all() : []))]; } act(a) { return this.all().find((x) => x.attrs['data-act'] === a || x.dataset.act === a) || null; }
}
globalThis.document = globalThis.document || { createElement: (x) => new El(x), createElementNS: (_, x) => new El(x), createTextNode: (x) => ({ data: x }), body: new El('body'), documentElement: new El('html'), addEventListener() {}, removeEventListener() {} };
globalThis.Node = globalThis.Node || El;

const { setFlow3 } = await import('../../js/game/core/flags.js');
setFlow3(true);   // before the data: rows of the first pump and of research read it once
const { installSim } = await import('../../js/game/core/setup.js');
const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const { structDef } = await import('../../js/game/core/content.js');
const { applyCommand } = await import('../../js/game/core/commands.js');
const G0 = await import('../../js/game/core/grid.js');
const { TILE, TER } = await import('../../js/game/core/grid.js');
const { grantTech } = await import('../../js/game/colony/research.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const PIPES = await import('../../js/game/world/pipes.js');
const F = await import('../../js/ui/flowui.js');
const { layoutPipes, drawPipes, layoutAir, drawAir, airRank } = await import('../../js/engine/render/flow3.js');
const { overlaysFor, summaryLine, legendOf, fillField } = await import('../../js/ui/overlays.js');
const MU = await import('../../js/ui/mechui.js'), { mechPeek } = MU;
const GASJS = await import('../../js/game/world/gas.js');
const { peekFor } = await import('../../js/ui/peek.js').then((m) => ({ peekFor: m.peekBody || m.peekFor || null }));
const { tabDefs } = await import('../../js/ui/architect.js');
const { missingKeys, has } = await import('../../js/ui/strings.js');
const { FLOW_ARTICLES } = await import('../../js/data/text/guide.js');

let s, W, PLANE, zS, N;
const TECHS = ['carpentry', 'simplemachines', 'smithing', 'mechanisms', 'masonry2', 'axles', 'waterworks', 'steam'];
before(() => { installSim({ stage: '2' }); setFlow3(true); });
after(() => setFlow3(null));
function fresh() {
  s = createColony('FLOWUI', { w: 96, d: 6, zS: 4 });
  ({ W, PLANE, zS, N } = G0);
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < zS ? TER.ROCK : z === zS ? TER.GRASS : TER.AIR; }
  if (s.L.fog) s.L.fog.fill(-1);
  s.colony.centre = { x: 50, y: 50, z: zS };
  initRuntime(s);
  for (const x of TECHS) grantTech(s, x);
  return s;
}
const I = (x, y, z = zS) => z * PLANE + y * W + x;
const put = (id, x, y, z = zS) => { const r = applyCommand(s, { t: 'place', def: id, x, y, rot: 0, z }); assert.ok(r.ok, `${id}: ${r.reason}`); completeBuilding(s, s.bld[r.id]); return s.bld[r.id]; };
const finish = () => { for (const b of s.bld.slice()) if (b && b.def === 'pipe' && b.st !== 'done') completeBuilding(s, b); };
function shell() {
  const log = [], c = { s, deep: true, ui: { tool: null, sel: null, sheet: null, panel: null }, cam: { zoom: 1 }, log, ov: null, z: () => zS, setLevel() {}, toast: (x) => log.push(['toast', x]), refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, closePeek() {}, select: (q) => { c.ui.sel = q; },
    overlays: { current: () => c.ov, set: (k) => { c.ov = k; } }, endTool() { c.ui.tool = null; }, startTool: (spec) => { c.ui.tool = { ...spec }; return c.ui.tool; },
    send: (cmd, ok, quiet, then) => { const r = applyCommand(s, cmd); log.push([cmd.t + (cmd.op ? ':' + cmd.op : ''), r.ok, r.reason]); if (r.ok && ok) log.push(['toast', ok]); if (then) then(r); return r; } };
  return c;
}
const toasts = (c) => c.log.filter((x) => x[0] === 'toast').map((x) => x[1]);
const at = (b) => ({ x: b.x, y: b.y, z: b.z });
function fakeG() { const n = {}, words = []; return new Proxy({ n, words, measureText: (x) => ({ width: x.length * 7 }), fillText: (x) => words.push(x) }, { get: (o, k) => (k in o ? o[k] : (...a) => { n[k] = (n[k] || 0) + 1; void a; }), set: (o, k, v) => { o[k] = v; return true; } }); }

test('Connect: two taps show the way, its cost and what it carries; Place lays it; Undo takes it back', () => {
  fresh();
  const pump = put('pump', 40, 40), tank = put('tank', 48, 40), c = shell();
  const tl = F.startPipe(c, { from: pump.id });
  assert.equal(tl.kind, 'pipe'); assert.equal(tl.doneLabel(), null);
  tl.tap(at(tank));
  assert.ok(tl.pending, toasts(c).join()); assert.equal(tl.doneLabel(), 'Place');
  assert.match(tl.hintText(), /^Water: \d+ pipes, .*\d/);
  const n = tl.pending.path.length;
  tl.done();
  const plans = () => s.bld.filter((b) => b && b.def === 'pipe' && b.st !== 'done').length;
  assert.equal(plans(), n);
  tl.doUndo(); assert.equal(plans(), 0, 'Undo');
  tl.tap(at(tank)); tl.doUndo(); assert.equal(tl.pending, null, 'Undo clears the way on show first');
});
test('a tap that cannot join says why, and only what fits is outlined', () => {
  fresh();
  const pump = put('pump', 40, 40), eng = put('steamengine', 48, 40), boil = put('boiler', 48, 50), tank = put('tank', 60, 40), c = shell();
  assert.equal(F.fits(s, pump, boil), true); assert.equal(F.fits(s, pump, eng), false); assert.equal(F.fits(s, boil, eng), true); assert.equal(F.fits(s, tank, eng), true);
  const tl = F.startPipe(c, { from: pump.id });
  tl.tap({ x: 30, y: 30 }); tl.tap(at(eng)); tl.tap(at(pump));
  const w = toasts(c); assert.equal(w.length, 3); assert.match(w[1], /nothing to send/); assert.equal(tl.pending, null);
});
test('a drag draws the pipe by hand: it follows the finger, going back shortens it, a long press rubs out', () => {
  assert.deepEqual(F.trailTo([[5, 5]], 8, 6).length, 5); assert.deepEqual(F.trailTo([[5, 5], [6, 5], [7, 5]], 6, 5), [[5, 5], [6, 5]]);
  fresh();
  const pump = put('pump', 40, 40), tank = put('tank', 46, 40), c = shell(), tl = F.startPipe(c, {});
  tl.strokeStart(at(pump)); tl.strokeMove({ x: 43, y: 40 }); tl.strokeMove(at(tank)); tl.strokeEnd(false);
  const plan = s.bld.filter((b) => b && b.def === 'pipe'); assert.deepEqual(plan.map((b) => b.x).sort(), [41, 42, 43, 44, 45], 'from machine to machine');
  tl.strokeStart({ x: 43, y: 40 }, true); tl.strokeMove({ x: 44, y: 40 }); tl.strokeEnd(false);
  assert.equal(s.bld.filter((b) => b && b.def === 'pipe').length, 3);
});
test('one card: the gauge in words, what fills it, what uses it, one line and one button when something is wrong', () => {
  fresh();
  const pump = put('pump', 40, 40), tank = put('tank', 46, 40), c = shell();
  applyCommand(s, { t: 'pipe', op: 'route', from: pump.id, to: tank.id }); finish();
  const v = F.netView(s, tank); assert.ok(v); assert.deepEqual(v.fills.map((b) => b.id), [pump.id]);
  const m = mechPeek(c, tank, []); assert.ok(m.body.act('flow-go'), 'the pump is a button'); assert.match(m.body.textContent, /Filled by/); assert.equal(m.acts[0][2], 'flow-connect');
  for (const [pct, word] of [[20, 'Safe'], [85, 'High'], [104, 'Danger']]) { const d = F.dial({ zone: pct < 80 ? 'safe' : pct < 100 ? 'high' : 'danger', pct }); assert.match(d.textContent, new RegExp(word)); assert.equal(d.attrs['aria-valuetext'], word); assert.ok(d.all().some((x) => /stroke-dasharray/.test(x.html || '')), 'shape, not colour only'); }
  const cut = I(43, 40); s.colony.pipes.p.find((e) => e[0] === cut)[2] = 30; s.colony.pipes.c++;
  const p = F.pipePeek(c, I(42, 40)); assert.match(p.body.textContent, /leaks/); const fix = p.body.act('flow-fix'); assert.ok(fix); assert.match(fix.textContent, /Mend/);
  assert.deepEqual(F.runOf(s, I(42, 40)).length, 5, 'Take out takes the run');
});
test('a valve and a grille have their one control', () => {
  fresh();
  const pump = put('pump', 40, 40), tank = put('tank', 48, 40), c = shell();
  applyCommand(s, { t: 'pipe', op: 'route', from: pump.id, to: tank.id }); finish();
  const vv = put('valve', 43, 40), m = mechPeek(c, vv, []);
  assert.ok(m.body.act('flow-valve-over')); assert.equal(applyCommand(s, { t: 'pipe', op: 'valve', bId: vv.id, set: 'over', at: 80 }).ok, true);
  const m2 = mechPeek(c, vv, []); assert.ok(m2.body.act('flow-plus'), 'and the pressure it opens at'); assert.match(m2.sub, /ready/);
  const lv = put('lever', 43, 44), ln = applyCommand(s, { t: 'link', bId: vv.id, to: lv.id }); assert.ok(ln.ok, ln.reason);
  assert.deepEqual(MU.leverModes(s, lv).map((x) => x[1]), ['open', 'shut']); assert.equal(MU.stateWord(s, vv), 'open');
  const gr = put('grille', 60, 60); applyCommand(s, { t: 'pipe', op: 'route', from: tank.id, to: gr.id }); finish(); assert.ok(mechPeek(c, gr, []).body.act('flow-plus'));
});
test('the Pipes overlay: shown by itself while pipe is laid or a part is picked, and pieces under a floor', () => {
  fresh();
  const pump = put('pump', 40, 40), tank = put('tank', 46, 40), c = shell();
  assert.ok(overlaysFor(s).includes('pipes'));
  applyCommand(s, { t: 'pipe', op: 'route', from: pump.id, to: tank.id }); finish();
  assert.equal(F.pipesWanted(c).on, false);
  c.ui.sel = { kind: 'building', id: tank.id }; const w = F.pipesWanted(c); assert.equal(w.on, true); assert.ok(w.focus);
  c.ui.sel = null; c.ui.tool = { kind: 'place', def: 'valve' }; assert.equal(F.pipesWanted(c).on, true); c.ui.tool = null;
  const lay = layoutPipes(PIPES.pipePieces(s, zS)); assert.ok(lay.runs.length >= 1); assert.equal(lay.n, 5);
  const g = fakeG(); drawPipes(g, lay, { x0: 0, y0: 0, x1: W * TILE, y1: W * TILE, z: 1 }, { time: 1 }); assert.ok(g.n.stroke > 0);
  s.L.floor[I(43, 40)] = 1; assert.equal(F.pipePeek(c, I(43, 40)), null, 'a floor hides it'); assert.equal(F.pipeAct(c, I(43, 40))[0], 'Pipe'); c.ov = 'pipes'; assert.ok(F.pipePeek(c, I(43, 40)));
});
test('the picker is shorter: Beauty and Power have moved in with Rooms and Wires', () => {
  fresh(); put('axle', 30, 30); put('lever', 31, 31); put('tank', 46, 40);
  const on = overlaysFor(s); setFlow3(false); const off = overlaysFor(s); setFlow3(true);
  assert.ok(on.length < off.length, `${on.length} < ${off.length}`); assert.ok(off.includes('beauty') && off.includes('power') && !off.includes('pipes'));
  assert.ok(!on.includes('beauty') && !on.includes('power') && on.includes('wires') && on.includes('pipes'));
  assert.equal(legendOf('air').length, 4); assert.ok(summaryLine(s, 'pipes', zS).length > 4);
});

/** A stand-in for gas.js with the contract's shape: room 1 is smoky, the rest is fresh. */
const NODE = { smoky: { pressure: 118, air: 60, steam: 0, smoke: 41, foul: 3, firedamp: 0, temp: 24, level: 'smoky', made: [['forge', 2]], openings: [], fix: 'chimney', why: null, volume: 9 }, fresh: { pressure: 100, air: 100, steam: 0, smoke: 0, foul: 0, firedamp: 0, temp: 9, level: 'fresh', made: [], openings: [{ to: 'sky', by: 'sky', rate: 4 }], fix: null } };
const inRoom = (i) => { const x = i % W, y = ((i % PLANE) / W) | 0; return x > 30 && x < 34 && y > 30 && y < 34; };
const GAS = { gasAt: (_, i) => ({ node: inRoom(i) ? 1 : 2, ...(inRoom(i) ? NODE.smoky : NODE.fresh) }), gasNode: (_, n) => (n === 1 ? NODE.smoky : NODE.fresh) };
test('a room says what is wrong with its air, why, and has the button', () => {
  fresh(); F.bindFlow(GAS, null);
  for (let y = 31; y < 34; y++) for (let x = 31; x < 34; x++) s.rt.room[I(x, y)] = 1;
  const v = F.airView(s, I(32, 32));
  assert.equal(v.text, 'Smoky: two forges and no way out.'); assert.equal(v.fix.label, 'Build a chimney'); assert.equal(v.fix.def, 'chimney');
  assert.equal(F.airView(s, I(60, 60)).fix, null);
  const c = shell(); assert.equal(F.airPeek(c, I(32, 32)), null, 'only while the Air overlay is on');
  c.ov = 'air'; const p = F.airPeek(c, I(32, 32)); assert.match(p.body.textContent, /two forges/); assert.ok(p.body.act('flow-fix'));
  const m = F.mountFlow(c); assert.equal(m.tap({ x: 32.5 * TILE, y: 32.5 * TILE }), true); assert.equal(c.ui.sel.tile, I(32, 32)); c.ui.tool = { kind: 'pipe' }; assert.equal(m.tap({ x: 32.5 * TILE, y: 32.5 * TILE }), false, 'never over a tool'); m.destroy();
});
test('the Air overlay: one word a room, worst first, and a tint', () => {
  const lay = F.airLayout(s, zS); assert.deepEqual(lay.words.map((x) => x.word), ['Smoky']);
  const out = new Uint8Array(PLANE), st = fillField('air', s, zS, out); assert.equal(out[32 * W + 32], 2); assert.equal(out[60 * W + 60], 1);
  assert.match(summaryLine(s, 'air', zS), /smoky/); assert.ok(st);
  assert.ok(airRank('explosive') > airRank('smoky') && airRank('smoky') > airRank('fresh'));
  const two = layoutAir([{ id: 1, word: 'Smoky', level: 'smoky', x: 100, y: 100, n: 9 }, { id: 2, word: 'Firedamp', level: 'explosive', x: 104, y: 100, n: 4 }], []), g = fakeG();
  drawAir(g, two, { x0: 0, y0: 0, x1: 400, y1: 400, z: 1 }, { time: 0 }); assert.deepEqual(g.words, ['Firedamp'], 'the worse one where two would cover each other');
});

test('with the real air: smoke in a closed room reads smoky and asks for a chimney; under the sky it is fresh', () => {
  fresh(); F.bindFlow(GASJS, null);
  for (let x = 61; x <= 64; x++) for (let y = 61; y <= 64; y++) s.L.terrain[I(x, y, zS - 1)] = TER.ROUGH;
  initRuntime(s); const i = I(62, 62, zS - 1), n = GASJS.gasNode(s, GASJS.gasAt(s, i).node); assert.ok(n && n.node > 0, 'a room');
  GASJS.addGas(s, i, 'smoke', n.volume * 10000 * 0.12); const v = F.airView(s, i);
  assert.equal(v.level, 'smoky'); assert.match(v.text, /^Smoky: smoke and no way out\.$/); assert.equal(v.fix.def, 'chimney');
  assert.equal(F.airView(s, I(30, 30)).level, 'fresh'); assert.deepEqual(F.airLayout(s, zS - 1).words.map((x) => x.word), ['Smoky']);
});
test('ready-made setups: running water places a pump, a tank and the pipe; a locked one names the research', () => {
  fresh();
  const c = shell(), wt = F.startFlowSetup(c, 'water'); assert.ok(wt, toasts(c).join());
  wt.tap({ x: 60, y: 40 }); assert.equal(s.bld.some((b) => b && b.def === 'pump'), false); assert.match(toasts(c).pop(), /No water there/);
  s.L.fluid[I(39, 40)] = 7; wt.tap({ x: 40, y: 40 }); wt.tap({ x: 50, y: 40 }); assert.match(wt.hintText(), /^Water/); wt.done();
  assert.deepEqual(['pump', 'tank', 'pipe'].map((d) => s.bld.some((b) => b && b.def === d)), [true, true, true]);
  const tl = F.startFlowSetup(c, 'smoke'); assert.ok(tl, toasts(c).join());
  tl.tap({ x: 40, y: 50 }); tl.tap({ x: 50, y: 50 }); assert.ok(tl.pending, c.log.join(' / ')); assert.equal(tl.doneLabel(), 'Place'); tl.done();
  assert.ok(s.bld.some((b) => b && b.def === 'pipe')); assert.ok(s.bld.some((b) => b && b.def === 'bellowsfan'));
  const st = F.startFlowSetup(c, 'steam'); assert.ok(st, toasts(c).join()); st.tap({ x: 30, y: 60 }); st.tap({ x: 40, y: 60 }); assert.ok(st.pending, c.log.join(' / ')); st.done();
  const vv = s.bld.find((b) => b && b.def === 'valve'); assert.ok(vv, 'with its relief valve'); assert.equal(PIPES.valveState(s, vv).over, true);
  s = createColony(9); initRuntime(s); for (const su of F.FLOW_SETUPS) assert.match(F.flowSetupLocked(s, su), /Needs|research/i);
});
test('off: nothing shows', () => {
  setFlow3(false); fresh();
  assert.equal(F.pipesOffered(s), false); assert.deepEqual(F.flowSetupCards({ s }, () => null), []); assert.equal(F.startPipe({ s }, {}), null); assert.equal(F.airView(s, I(30, 30)), null); assert.equal(F.flowGuideArt('rule.air2'), null);
  assert.ok(!tabDefs('machines').concat(tabDefs('utility')).some((d) => ['pipe', 'valve', 'tank', 'grille', 'radiator', 'steamengine'].includes(d.id)));
  setFlow3(true); assert.ok(tabDefs('machines').some((d) => d.id === 'valve'));
});
test('words: every reason of pipes.js has a row, the guide is short, and nothing is missing', () => {
  for (const k of ['burst', 'leak', 'frozen', 'hot', 'frost', 'noFill', 'noPipe', 'mix', 'noSteam', 'lowSteam', 'noLoad', 'noWater', 'noFuel', 'shut', 'dry', 'high', 'empty']) assert.ok(has('flow3.why.' + k), k);
  for (const a of FLOW_ARTICLES) assert.ok(a.text.split(/\s+/).length < 170, `${a.id}: ${a.text.split(/\s+/).length} words`);
  assert.deepEqual(missingKeys ? [...missingKeys()].filter((k) => /flow3|pressure/.test(k)) : [], []); assert.ok(structDef('pump')); void peekFor;
});
