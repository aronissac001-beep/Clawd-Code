// Gate test `modernui` (v0.11.0 MUI): the screens of the modern age (js/ui/modernui.js, js/ui/controlui.js and their hooks): the
// Build group and the ready-made setups, wiring by two taps, the Power view, the machine cards, a motor, the canister, the control
// desk's sentences, the bench's machine jobs, the tree's last column, the Guide. The real rules and commands; no page: a small
// stand-in for the DOM. A blank hold with a hall.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

/** Enough of a DOM for kit.js h(): elements that keep their class, text, children and attributes. */
class El {
  constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; this._t = ''; this._c = new Set(); this.on = {}; const c = this._c; this.classList = { add: (...x) => x.forEach((y) => c.add(y)), remove: (...x) => x.forEach((y) => c.delete(y)), toggle: (x, f) => (f ? c.add(x) : c.delete(x)), contains: (x) => c.has(x) }; }
  get className() { return [...this._c].join(' '); } set className(v) { this._c.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => this._c.add(x)); }
  append(...l) { for (const x of l) if (x !== null && x !== undefined) this.children.push(x); } prepend(...l) { this.children.unshift(...l.filter(Boolean)); } insertBefore(x, y) { const i = this.children.indexOf(y); this.children.splice(i < 0 ? this.children.length : i, 0, x); return x; } appendChild(x) { this.children.push(x); return x; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = v; if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { this.on[k] = f; } removeEventListener() {} get firstChild() { return this.children[0] || null; } removeChild(x) { this.children = this.children.filter((y) => y !== x); }
  get textContent() { return this._t + this.children.map((x) => (x instanceof El ? x.textContent : String(x.data ?? x))).join(' '); } set textContent(v) { this._t = String(v); this.children = []; }
  set innerHTML(v) { this.html = v; } get innerHTML() { return this.html || ''; }
  querySelector(q) { return this.all().find((x) => x !== this && x.classList.contains(q.slice(1))) || null; }
  all() { return [this, ...this.children.flatMap((x) => (x instanceof El ? x.all() : []))]; } act(a) { return this.all().find((x) => x.attrs['data-act'] === a || x.dataset.act === a) || null; }
}
globalThis.document = globalThis.document || { createElement: (x) => new El(x), createElementNS: (_, x) => new El(x), createTextNode: (x) => ({ data: x }), body: new El('body'), documentElement: new El('html'), addEventListener() {}, removeEventListener() {} };
globalThis.Node = globalThis.Node || El;



const { installSim } = await import('../../js/game/core/setup.js');
const { createColony, initRuntime } = await import('../../js/game/core/state.js');
const { applyCommand } = await import('../../js/game/core/commands.js');
const { all, structDef } = await import('../../js/game/core/content.js');
const G0 = await import('../../js/game/core/grid.js');
const { TER } = G0;
const { grantTech } = await import('../../js/game/colony/research.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const { endOfTickPass } = await import('../../js/game/core/bus.js');
const { spawn } = await import('../../js/game/work/items.js');
const { newColonist, WORK_IDS } = await import('../../js/game/core/schema.js');
const { partName } = await import('../../js/ui/linkui.js');
const CUR = await import('../../js/game/world/current.js');
const CTRL = await import('../../js/game/world/control.js');
const MIX = await import('../../js/game/colony/alchemy.js');
const U = await import('../../js/ui/modernui.js');
const D = await import('../../js/ui/controlui.js');
const A = await import('../../js/ui/alchui.js');
const O = await import('../../js/ui/overlays.js');
const AR = await import('../../js/ui/architect.js');
const TT = await import('../../js/ui/techtree.js');
const { billsTab } = await import('../../js/ui/billsui.js');
const { mechPeek } = await import('../../js/ui/mechui.js');
const { missingKeys } = await import('../../js/ui/strings.js');
const { GUIDE } = await import('../../js/data/text/guide.js');
const { ASPECT } = await import('../../js/data/alchemy.js');

let s, W, PLANE, zS, N;
const TECHS = ['electricity', 'motors', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry', 'arcworks'];
before(() => { installSim({ stage: '2' }); });
/** A flat hold with a walled hall (x 40 to 60, y 40 to 60) that has a door in the south, and what machines are made of. */
function fresh(techs = TECHS) {
  s = createColony('MODERNUI', { w: 96, d: 6, zS: 4 });
  ({ W, PLANE, zS, N } = G0);
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < zS ? TER.ROCK : z === zS ? TER.GRASS : TER.AIR; }
  if (s.L.fog) s.L.fog.fill(-1);
  s.colony.centre = { x: 50, y: 50, z: zS };
  initRuntime(s);
  for (const x of all('tech')) if (techs === 'all' || !TECHS.includes(x.id) || techs.includes(x.id)) grantTech(s, x.id);
  MIX.alchHour(s);
  let k = 0;
  assert.ok(applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: 20, y0: 70, x1: 32, y1: 74, z: zS }, preset: 'all' }).ok);
  const st = (id, n, m = null) => { spawn(s, id, m, 1, n, 20 + (k % 12), 70 + ((k / 12) | 0), { z: zS }); k++; };
  st('ingot', 400, 'copper'); st('ingot', 200, 'iron'); st('brass', 60); st('glass', 60); st('gears', 30); st('wood', 200); st('stone', 300);
  s.rt.dirty.stock = true;
  return s;
}
const put = (id, x, y, rot = 0) => { const r = applyCommand(s, { t: 'place', def: id, x, y, rot, z: zS }); assert.ok(r.ok, `${id}: ${r.reason}`); completeBuilding(s, s.bld[r.id]); return s.bld[r.id]; };
/** A room x0..x1, y0..y1 of finished walls with a door. */
function room(x0, y0, x1, y1, door) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x === x0 || x === x1 || y === y0 || y === y1) && !(door && door[0] === x && door[1] === y)) put('wall', x, y);
  if (door) put('door', door[0], door[1]);
  rooms();
}
/** A shell with a sheet that keeps its pages, so a tap that opens one can be followed. */
function shell() {
  const log = [], pages = [], cards = [], c = { s, deep: true, log, pages, cards, ui: { tool: null, sel: null, sheet: null, panel: null }, cam: { zoom: 1 }, z: () => zS, toast: (x) => log.push(['toast', x]), refreshBar() {}, hint() {}, redraw() {}, centerOn: (x, y) => log.push(['go', x, y]), closePeek() {}, select: (x) => { c.ui.sel = x; }, setLevel() {},
    refreshSheet() {}, closeSheet: () => { pages.length = 0; }, openSheet: (title, build, o) => { if (!(o && o.push)) pages.length = 0; pages.push({ title, build }); }, page: () => { const el = new El('div'); pages.at(-1).build(el); return el; },
    sheets: { isOpen: () => pages.length > 0, back: () => pages.pop(), render() {}, setDetent() {}, depth: () => pages.length - 1 }, endTool() { c.ui.tool = null; }, startTool: (spec) => { c.ui.tool = { ...spec }; return c.ui.tool; }, overlay: null, overlays: { current: () => c.overlay, set: (k) => { c.overlay = k; } },
    send: (cmd, ok, quiet, then) => { const r = applyCommand(s, cmd); log.push([cmd.t, r.ok, r.reason]); if (r.ok && ok) log.push(['toast', ok]); if (then) then(r); return r; } };
  return c;
}
const tapOn = (b) => b.on.click({ detail: 0, preventDefault() {}, stopPropagation() {} });
const press = (el, a, i = 0) => { const l = el.all().filter((x) => x.attrs['data-act'] === a || x.dataset.act === a), b = l[i]; assert.ok(b, `no ${a}[${i}] in ${el.all().map((x) => x.attrs['data-act']).filter(Boolean).join(' ')}`); tapOn(b); return b; };
const toasts = (c) => c.log.filter((x) => x[0] === 'toast').map((x) => x[1]);
const rooms = () => { for (const p of ['roofs', 'rooms', 'temperature']) if (endOfTickPass(p)) endOfTickPass(p)(s); };
const run = (n) => { for (let i = 0; i < n; i++) { s.tick++; CUR.currentSystem(s); CTRL.controlSystem(s); } };
/** A turning shaft of `n` wheels' worth without water: a boiler's 40 on a gearbox. */
const boiler = (x, y) => { const b = put('boiler', x, y); b.steam = { fuel: 60000, lit: 1, p: 0, warn: 0 }; return b; };

test('the group: hidden until electricity is begun, then nine parts and four setups, each with its sentence', () => {
  fresh([]);
  assert.equal(U.modernShown(s), false);
  for (const tb of AR.BUILD_TABS) for (const d of AR.tabDefs(tb.id)) assert.ok(!U.isModernDef(d), `${d.id} stands in ${tb.id}`);
  assert.equal(AR.tabDefs('utility').some((d) => U.MODERN_DEFS.includes(d.id)), false);
  fresh(['electricity']);
  assert.ok(U.modernShown(s));
  const c = shell(), state = { tab: 'machines', age: 'new' }, el = new El('div');
  AR.buildPanel(el, c, state);
  for (const id of U.MODERN_DEFS) if (structDef(id)) {
    const b = el.act('build-' + id);
    assert.ok(b, id);
    assert.match(b.textContent, /\.\s*$/, id + ' says what it is for');
    if (structDef(id).tech !== 'electricity') assert.match(b.textContent, /Needs/, id + ' says what is missing');
  }
  for (const su of U.MODERN_SETUPS) assert.ok(el.act('setup-' + su.id), su.id);
  press(el, 'build-dynamo'); assert.equal(c.ui.tool.def, 'dynamo');
});

test('two taps wire a machine; a third asks, a fourth takes it away; the refusal says why; Undo', () => {
  fresh(['electricity', 'automatic', 'motors']);
  const d = put('dynamo', 40, 40), a = put('accumulator', 60, 40), c = shell();
  U.startWire(c, { from: d.id });
  const tl = c.ui.tool;
  assert.equal(tl.kind, 'wire');
  tl.tap({ x: 60, y: 40 });
  assert.ok(CUR.wires(s).some((w) => (w.a === d.id && w.b === a.id) || (w.a === a.id && w.b === d.id)), 'wired at once');
  assert.match(toasts(c).at(-1), /Wired to the accumulator: \d+ copper/);
  tl.tap({ x: 60, y: 40 });
  assert.equal(CUR.wires(s).length, 1, 'a tap on a wired one only says so'); assert.match(toasts(c).at(-1), /already.*Tap it again/);
  tl.tap({ x: 60, y: 40 });
  assert.equal(CUR.wires(s).length, 0, 'the second tap takes the wire away');
  tl.doUndo(); assert.equal(CUR.wires(s).length, 1, 'Undo lays it again');
  const far = put('accumulator', 90, 90); tl.tap({ x: far.x, y: far.y });
  assert.match(toasts(c).at(-1), /\.$/); assert.equal(CUR.wires(s).length, 1);
  tl.tap({ x: 10, y: 10 }); assert.match(toasts(c).at(-1), /No machine there/);
  const pump = put('screwpump', 44, 46); tl.tap({ x: pump.x, y: pump.y }); assert.match(toasts(c).at(-1), /Fit a motor/);
});

test('the Power view: one shade and pattern a circuit, what makes, uses and stores, and a list', () => {
  fresh(['electricity', 'automatic']);
  assert.equal(U.powerOffered(s), false); assert.ok(!O.overlaysFor(s).includes('current'));
  const g = put('gearbox', 42, 40); boiler(40, 40);
  const d = put('dynamo', 43, 40), a = put('accumulator', 46, 41), k = put('controldesk', 48, 41);
  put('dynamo', 70, 70); put('accumulator', 73, 70);
  run(610);
  assert.ok(O.overlaysFor(s).includes('current')); assert.equal(O.ovName('current'), 'Power'); assert.notEqual(O.ovName('wires'), O.ovName('current'));
  const cs = U.circuitsOf(s); assert.equal(cs.length, 2);
  assert.notEqual(cs[0].look.c, cs[1].look.c); assert.notDeepEqual(cs[0].look.dash, cs[1].look.dash);
  const lay = U.powerLayout(s, zS), tag = (b) => lay.tags.find((x) => x.id === b.id);
  assert.equal(tag(d).kind, 'make'); assert.equal(tag(a).kind, 'store'); assert.equal(tag(k).kind, 'use'); assert.ok(lay.lines.length >= 2);
  assert.match(O.legendOf('current', s, zS).map((x) => x.word).join(), /Circuit 1.*Circuit 2/);
  assert.match(U.powerSummary(s), /2 circuits/);
  const c = shell(); U.powerDetails(c); assert.ok(c.page().act('modern-row'));
  assert.ok(g);
});

test('an arc tower on a live wire with nothing stored: its card says so and offers the accumulator', () => {
  fresh(['electricity', 'motors', 'arcworks']);
  put('gearbox', 42, 40); boiler(40, 40);
  const d = put('dynamo', 43, 40), b = put('arctower', 48, 41);
  if (!CUR.wires(s).length) assert.ok(applyCommand(s, { t: 'wire', a: d.id, b: b.id }).ok);
  run(610);
  const w = U.whyNow(shell(), b); assert.ok(w && w.fix && w.fix.run, JSON.stringify(w)); assert.equal(w.fix.id, 'accumulator'); assert.match(w.text, /stored/);
});

test('a card: what it does now, its number or its order, and one button for what is wrong', () => {
  fresh(['electricity', 'automatic']);
  const k = put('controldesk', 48, 41), c = shell();
  let p = mechPeek(c, k, []);
  assert.equal(p.sub, 'Not wired yet'); assert.ok(p.body.act('modern-fix'), 'the fix is one button');
  tapOn(p.body.act('modern-fix')); assert.equal(c.ui.tool.kind, 'wire'); c.ui.tool = null;
  put('gearbox', 42, 40); boiler(40, 40); const d = put('dynamo', 43, 40);
  run(610);
  p = mechPeek(c, k, []); assert.equal(p.sub, 'No rules yet');
  for (const o of ['safety', 'food', 'work']) assert.ok(p.body.act('modern-order-' + o));
  tapOn(p.body.act('modern-order-work')); assert.equal(CUR.orderOf(s, k), 'work');
  assert.match(mechPeek(c, d, []).sub, /^(Makes|Turns free)/);
  assert.ok(mechPeek(c, k, []).acts.length <= 3);
});

test('v0.11.1: a canister that nobody brings: the card says why, and one tap helps where it can', () => {
  fresh('all'); const b = put('chiller', 48, 41), c = { ...shell(), openColony: (tab) => c.log.push(['tab', tab]), select: (x) => c.log.push(['select', x.kind, x.id]), centerOn() {}, setLevel() {} }, key = 'water+ingot.copper';
  MIX.learnMix(s, key); const row = () => U.modernPeek(c, b, []).body, can = () => row().act('modern-can').textContent, why = () => row().textContent;
  assert.ok(applyCommand(s, { t: 'load', id: b.id, key }).ok); assert.match(can(), /None in stock/);
  spawn(s, 'canister', key, 0, 1, 22, 72, { z: zS }); const it = s.items.find((x) => x && x.k === 'canister');
  const man = newColonist(s.next.col++, { name: 'Ada Pell', x: 60 * 32 + 16, y: 60 * 32 + 16, z: zS }); man.prio.fill(0); s.col.push(man);
  assert.match(can(), /Nobody does hauling/); assert.doesNotMatch(can(), /On its way/);
  man.prio[WORK_IDS.indexOf('haul')] = 1; assert.match(can(), /On its way/);
  it.f = 1; assert.match(can(), /forbidden/); 
  // the reasons with a button, asked where nothing else is wrong with the machine: a sprayer
  const y = put('sprayer', 52, 41), jar = put('accumulator', 56, 41), heal = 'water+honey', card = () => U.modernPeek(c, y, []); MIX.learnMix(s, heal);
  if (!CUR.circuitOf(s, y)) assert.ok(applyCommand(s, { t: 'wire', a: jar.id, b: y.id }).ok); if (!s.colony.current.s.some((q) => q[0] === jar.id)) s.colony.current.s.push([jar.id, 0, 0]); s.colony.current.s.find((q) => q[0] === jar.id)[1] = 36000; CUR.currentStale(s); run(1);
  assert.ok(applyCommand(s, { t: 'load', id: y.id, key: heal }).ok); spawn(s, 'canister', heal, 0, 1, 23, 72, { z: zS });
  const hi = s.items.find((x) => x && x.k === 'canister' && x.m === heal), fix = () => card().body.act('modern-fix');
  assert.match(card().body.act('modern-can').textContent, /On its way/);
  hi.f = 1; assert.match(card().body.textContent, /is forbidden, so nobody brings it/); tapOn(fix()); assert.ok(!hi.f, 'allowed with one tap'); assert.match(card().body.act('modern-can').textContent, /On its way/);
  man.prio.fill(0); assert.match(card().body.textContent, /Nobody does Haul work/); tapOn(fix()); assert.deepEqual(c.log.at(-1), ['tab', 'Work']); man.prio[WORK_IDS.indexOf('haul')] = 1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) put('wall', 23 + dx, 72 + dy); initRuntime(s);
  assert.match(card().body.textContent, /no hauler can get to it/); assert.match(fix().textContent, /Show the canister/); tapOn(fix()); assert.deepEqual(c.log.at(-1), ['select', 'item', hi.id]);
  hi.x = 26; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) put('wall', 52 + dx, 41 + dy); initRuntime(s);
  assert.match(card().body.act('modern-can').textContent, /Nobody can get to this machine/); assert.match(card().body.textContent, /No hauler can get to it with the canister\. Open a way/);
  assert.match(U.modernPeek({ ...c, isLand: () => true }, y, []).body.textContent, /Nobody can get to this machine/, 'landscape says it too');
});

test('a motor: fitted and taken off with one tap, the shaft forgotten while it is on', () => {
  fresh(['electricity', 'motors']);
  const f = put('bellowsfan', 48, 41), c = shell(), p = mechPeek(c, f, [['Details', () => {}, 'details']]);
  assert.ok(p.body.act('modern-motor'), 'offered on its card');
  tapOn(p.body.act('modern-motor')); assert.ok(CUR.hasMotor(s, f));
  const q = mechPeek(c, f, [['Details', () => {}, 'details']]);
  assert.match(q.body.textContent, /on no wire|no wire/i); assert.match(q.body.act('mech-fix').textContent, /Wire it/, 'a wire, not a wheel');
  assert.ok(q.body.act('modern-order-work')); const off = q.acts.find((x) => x[2] === 'modern-motor-off'); assert.ok(off);
  off[1](); assert.ok(!CUR.hasMotor(s, f));
  fresh(['electricity']); const g = put('bellowsfan', 48, 41); assert.ok(!mechPeek(shell(), g, []).body?.act('modern-motor'), 'not before Electric motors is known');
});

test('a useful rule in four taps: the machine, Rules, a ready-made one; its parts change by taps', () => {
  fresh('all');
  room(40, 40, 50, 48, [45, 48]);
  const k = put('controldesk', 42, 42), h2 = structDef('heater') ? put('heater', 48, 42) : null, c = shell();
  put('gearbox', 30, 40); boiler(28, 40); put('dynamo', 31, 40); applyCommand(s, { t: 'wire', a: s.bld.find((b) => b && b.def === 'dynamo').id, b: k.id }); run(610);
  assert.equal(mechPeek(c, k, []).acts[0][2], 'modern-rules');
  D.openDesk(c, k);
  let el = c.page();
  const rows = el.all().filter((x) => x.attrs['data-act'] === 'rule-preset');
  assert.equal(rows.length, CTRL.PRESETS.length);
  if (h2) {
    tapOn(rows[0]);
    assert.equal(CTRL.rulesOf(s, k).length, 1, JSON.stringify([c.log.slice(-3), rows.map((x) => x.textContent), !!s.rt.room[zS * PLANE + 42 * W + 42]]));
    el = c.page();
    const part = (p) => el.all().find((x) => x.attrs['data-act'] === 'rule-part' && x.attrs['data-part'] === p);
    assert.ok(part('src') && part('op') && part('v') && part('act') && part('dst'));
    tapOn(part('v')); el = c.page(); const v0 = CTRL.rulesOf(s, k)[0].when[0].v;
    press(el, 'rule-plus'); assert.equal(CTRL.rulesOf(s, k)[0].when[0].v, v0 + 1);
    el = c.page(); tapOn(part('op')); assert.equal(CTRL.rulesOf(s, k)[0].when[0].op, 'above');
    el = c.page(); tapOn(part('dst')); assert.ok(c.page().act('rule-dst')); assert.ok(D.deskMark(), 'the thing shows on the map');
    tapOn(c.page().all().filter((x) => x.attrs['data-act'] === 'rule-dst').at(-1)); assert.equal(CTRL.rulesOf(s, k)[0].then.dst, 'me');
    el = c.page(); press(el, 'rule-switch'); assert.equal(CTRL.rulesOf(s, k)[0].on, false);
    el = c.page(); press(el, 'rule-remove'); assert.equal(CTRL.rulesOf(s, k).length, 0);
  }
  assert.match(D.deskLine(s, k), /No rules yet/);
});

test('a rule of one\'s own: a source, a machine, and the comparison people mean', () => {
  fresh('all');
  const src = (kind, ops) => ({ src: kind + ':1', kind, ops, def: 5 });
  assert.equal(D.draftOf(src('temp', ['above', 'below']), { dst: 3, acts: ['run', 'stop', 'set'] }, 'heater').when[0].op, 'below');
  assert.equal(D.draftOf(src('temp', ['above', 'below']), { dst: 3, acts: ['run', 'stop', 'set'] }, 'chiller').when[0].op, 'above');
  assert.equal(D.draftOf(src('tank', ['above', 'below']), { dst: 3, acts: ['run', 'stop'] }).when[0].op, 'below');
  assert.equal(D.draftOf({ src: 'raid', kind: 'raid', ops: ['is'], def: 1 }, { dst: 'gates', acts: ['lock', 'open', 'close'] }).then.act, 'lock');
  const k = put('controldesk', 48, 41), c = shell(); put('bellowsfan', 52, 41); put('gate', 55, 41);
  D.openDesk(c, k);
  press(c.page(), 'rule-own'); press(c.page(), 'rule-g-hold');
  press(c.page(), 'rule-src'); press(c.page(), 'rule-dst');
  const r = CTRL.rulesOf(s, k); assert.equal(r.length, 1); assert.equal(c.pages.length, 1, 'back on the desk');
  const l = D.ruleLines(s, k)[0]; assert.ok(l.words.startsWith('When ')); assert.ok(l.state.text.length > 4);
});

test('the setups: a plan in one tap, everything placed, nobody shut in', () => {
  for (const su of U.MODERN_SETUPS) {
    fresh('all'); room(40, 40, 50, 48, [45, 48]);
    if (!su.needs.every((id) => structDef(id))) continue;
    const c = shell();
    assert.equal(U.modernSetupLocked(s, su), null, su.id);
    const tl = U.startModernSetup(c, su.id);
    assert.ok(tl.pending, `${su.id}: ${tl.why}`);
    assert.match(tl.hintText(), /^(Everything is in stock|Still to make: |With a boiler|Your shaft).*Tap to move it\.$/);
    const before = s.bld.filter(Boolean).length; tl.done();
    const got = s.bld.filter(Boolean).slice(before).map((b) => b.def);
    for (const id of su.needs) assert.ok(got.includes(id), `${su.id} places ${id}: ${got}`);
    assert.ok(c.log.filter((x) => x[1] === false).length === 0, su.id + ': ' + JSON.stringify(c.log.filter((x) => x[1] === false)));
    if (su.id === 'cold') { const ch = s.bld.find((b) => b && b.def === 'chiller'); assert.ok(got.includes('door') && got.filter((x) => x === 'wall').length >= 14); assert.ok(ch); }
  }
});

test('v0.11.1: the gas trap goes into a hall or corridor, never by itself into a store or a bedroom', () => {
  const at = (tl) => { const p = tl.pending.parts[0]; return s.rt.room[zS * PLANE + p.y * W + p.x]; }, plan = () => U.startModernSetup(shell(), 'trap'), roomOf = (x, y) => s.rt.room[zS * PLANE + y * W + x];
  // the store is the nearest to the middle, the hall behind it, a bedroom between
  fresh('all'); room(46, 46, 52, 52, [49, 52]); put('shelf', 47, 47); room(56, 46, 62, 52, [59, 52]); put('bed', 57, 47); room(66, 46, 72, 52, [69, 52]); rooms(); initRuntime(s);
  let tl = plan(); assert.ok(tl.pending, tl.why); assert.equal(at(tl), roomOf(69, 50)); assert.notEqual(roomOf(69, 50), roomOf(49, 50));
  // a hall that leads on into the hold comes before one that does not, though it is further off
  room(76, 46, 82, 52, [79, 52]); for (let y = 53; y <= 58; y++) for (let x = 76; x <= 82; x++) if (x === 76 || x === 82 || y === 58) put(x === 79 && y === 58 ? 'door' : 'wall', x, y); initRuntime(s);
  tl = plan(); assert.equal(at(tl), roomOf(79, 55), 'the room with a way out and a way on');
  // only stores and bedrooms: it says so, and a tap still puts it there
  fresh('all'); room(46, 46, 52, 52, [49, 52]); put('shelf', 47, 47); initRuntime(s);
  tl = plan(); assert.equal(tl.pending, null); assert.match(tl.hintText(), /No hall or corridor opens to the outside\. Tap where you want it\./);
  tl.tap({ x: 50, y: 48 }); assert.ok(tl.pending, 'the player may'); assert.equal(at(tl), roomOf(50, 48));
});

test('v0.11.1: two of a kind on one side are told apart, on the card and in the rules alike', () => {
  fresh('all'); const k = put('controldesk', 48, 60), a = put('heater', 48, 30), b = put('heater', 52, 30), e = put('heater', 70, 50);
  assert.deepEqual([a, b, e].map((x) => partName(s, x)), ['North electric heater 1', 'North electric heater 2', 'East electric heater']);
  assert.deepEqual(CTRL.targetsFor(s, k).filter((x) => [a.id, b.id, e.id].includes(x.dst)).sort((p, q) => p.dst - q.dst).map((x) => x.name || x.words), ['The north electric heater 1', 'The north electric heater 2', 'The east electric heater']);
});

test('the bench: five jobs in machines under the twelve effects, once Chemistry is known', () => {
  assert.deepEqual([...A.EFFECTS, ...A.MACHINE_FX].map((e) => e.id).sort(), Object.keys(ASPECT).sort());
  fresh(TECHS.filter((x) => x !== 'chemistry'));
  const b = put('alchemist', 50, 60), ui = () => ({ more: new Set(), adding: false }), page = (c, u) => { const el = new El('div'); billsTab(el, c, b, u); return el; };
  assert.equal(page(shell(), ui()).act('alch-fx-cool'), null); assert.equal(A.chemOn(s), false);
  grantTech(s, 'chemistry'); MIX.alchHour(s);
  const c = shell(), u = ui(); assert.ok(A.chemOn(s));
  press(page(c, u), 'alch-fx-cool');
  const el = page(c, u); assert.ok(el.act('alch-make'), 'one button'); assert.equal(el.act('alch-way-throw'), null); assert.match(el.textContent, /chillers/);
  press(el, 'alch-make'); assert.equal(b.bills.at(-1).recipe, 'mix_canister');
  assert.match(A.mixBillName(b.bills.at(-1)), /^Canister of /);
});

test('the tree: a last column with all eight and how to learn each', () => {
  fresh([]);
  assert.deepEqual(TT.branchesNow().at(-1), 'modern');
  const rows = TT.branchTree('modern'); assert.deepEqual(rows.map((r) => r.id).sort(), [...U.MODERN_TECHS].sort());
  for (const br of TT.BRANCHES) for (const r of TT.branchTree(br)) assert.ok(!U.MODERN_TECHS.includes(r.id));
  const ctx2 = () => new Proxy({}, { get: (o, k) => o[k] ?? (() => ({ data: [], width: 1 })), set: (o, k, v) => { o[k] = v; return true; } }); El.prototype.getContext = ctx2; El.prototype.replaceChildren = function (...l) { this.children = l; };
  const c = { ...shell(), isLand: () => false }, el = new El('div'); TT.treePane(el, c); press(el, 'tree-branch-modern'); delete El.prototype.getContext;
  for (const id of U.MODERN_TECHS) { const x = el.all().find((q) => q.attrs['data-row'] === 'tree-mod-' + id); assert.ok(x, id); assert.ok(x.textContent.length > 40, id + ': ' + x.textContent); }
});

test('the Guide: four pages with pictures; every word is there', () => {
  const e = GUIDE.entries || GUIDE.rules || Object.values(GUIDE).flat();
  for (const id of ['rule.current', 'rule.climate', 'rule.desk', 'rule.chemistry']) { const x = [...e].flat().find((q) => q && q.id === id); assert.ok(x, id); assert.ok(x.text.length < 1100, id + ' is short: ' + x.text.length); assert.ok(U.modernGuideArt(id), id + ' has pictures'); }
  assert.deepEqual([...missingKeys()].filter((k) => /^(modern|alch|tree)\./.test(k)), []);
});
