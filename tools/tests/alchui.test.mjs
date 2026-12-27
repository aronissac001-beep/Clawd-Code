// Gate test `alchui` (v0.10.3 AUI): the Alchemist's bench in two questions, the mixer, the recipe book, the squad's flasks,
// an engine's load, Throw and Drink, what a mixture did to someone, and the words of a stack that carries one
// (js/ui/alchui.js). The real rules and the real commands; no page: a small stand-in for the DOM. A blank hold.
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
const G0 = await import('../../js/game/core/grid.js');
const { TER } = G0;
const { grantTech } = await import('../../js/game/colony/research.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const { spawn } = await import('../../js/game/work/items.js');
const { generateColonist, spawnColonist } = await import('../../js/game/people/colonists.js');
const MIX = await import('../../js/game/colony/alchemy.js');
const FIGHT = await import('../../js/game/threat/alchfight.js');
const U = await import('../../js/ui/alchui.js');
const { billsTab, billText } = await import('../../js/ui/billsui.js');
const { itemSheet } = await import('../../js/ui/iteminfo.js');
const { peekContent, peekJob } = await import('../../js/ui/peek.js');
const { missingKeys } = await import('../../js/ui/strings.js');
const { GUIDE } = await import('../../js/data/text/guide.js');
const { ASPECT, DELIVERY } = await import('../../js/data/alchemy.js');

let s, W, PLANE, zS, N, sx = 10;
before(() => { installSim({ stage: '2' }); });
function fresh(techs = ['herbalism', 'mixtures']) {
  s = createColony('ALCHUI', { w: 96, d: 6, zS: 4 }); sx = 10;
  ({ W, PLANE, zS, N } = G0);
  s.L.fluid = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const z = (i / PLANE) | 0; s.L.terrain[i] = z < zS ? TER.ROCK : z === zS ? TER.GRASS : TER.AIR; }
  if (s.L.fog) s.L.fog.fill(-1);
  s.colony.centre = { x: 50, y: 50, z: zS };
  initRuntime(s);
  for (const x of techs) assert.ok(grantTech(s, x), x);
  MIX.alchHour(s);   // whoever learns Mixtures knows the first four
  return s;
}
const put = (id, x, y) => { const r = applyCommand(s, { t: 'place', def: id, x, y, rot: 0, z: zS }); assert.ok(r.ok, `${id}: ${r.reason}`); completeBuilding(s, s.bld[r.id]); return s.bld[r.id]; };
const stock = (k, n, m = null) => spawn(s, k, m, 1, n, sx++, 60, { z: zS });
/** A shell with a sheet that keeps its pages, so a tap that opens one can be followed. */
function shell() {
  const log = [], pages = [], c = { s, deep: true, log, pages, ui: { tool: null, sel: null, sheet: null }, cam: { zoom: 1 }, z: () => zS, toast: (x) => log.push(['toast', x]), refreshBar() {}, hint() {}, redraw() {}, centerOn() {}, closePeek() {}, refreshPeek() {}, select: (x) => { c.ui.sel = x; },
    refreshSheet() {}, closeSheet: () => { pages.length = 0; }, openSheet: (title, build) => { pages.push({ title, build }); }, page: () => { const el = new El('div'); pages.at(-1).build(el); return el; },
    sheets: { isOpen: () => pages.length > 0, back: () => pages.pop(), render() {}, setDetent() {}, depth: () => pages.length - 1 }, endTool() { c.ui.tool = null; }, startTool: (spec) => { c.ui.tool = { ...spec }; return c.ui.tool; },
    send: (cmd, ok) => { const r = applyCommand(s, cmd); log.push([cmd.t, r.ok, r.reason]); if (r.ok && ok) log.push(['toast', ok]); return r; } };
  return c;
}
const press = (el, a) => { const b = el.act(a); assert.ok(b, `no ${a} in ${el.all().map((x) => x.attrs['data-act']).filter(Boolean).join(' ')}`); b.on.click({ detail: 0, preventDefault() {}, stopPropagation() {} }); return b; };
const toasts = (c) => c.log.filter((x) => x[0] === 'toast').map((x) => x[1]);
const bench = (c, b, ui) => { const el = new El('div'); billsTab(el, c, b, ui); return el; };
const newUi = () => ({ more: new Set(), adding: false });
const kit = () => { stock('jar', 20); stock('herbs', 30); stock('honey', 12); stock('salt', 20); stock('dimroot', 12); stock('tallow', 12); stock('ash', 40); stock('gem', 2, 'garnet'); stock('coal', 20); stock('embersalts', 4); stock('glowcap', 12); };
const mixes = (b) => b.bills.map((x) => x.ingredients && x.ingredients.mix).filter(Boolean);

test('Heal, then Make 4: two taps on the bench make a working bill of what the stores can make now', () => {
  fresh(); kit();
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  let el = bench(c, b, ui);
  for (const e of U.EFFECTS) assert.ok(el.act('alch-fx-' + e.id), e.id);
  assert.deepEqual([...U.EFFECTS, ...U.MACHINE_FX].map((e) => e.id).sort(), Object.keys(ASPECT).sort(), 'every effect there is has its tile');   // v0.11.0 MUI: five of them are jobs in machines
  assert.match(el.textContent, /What should it do\?/);
  assert.doesNotMatch(el.textContent, /mix_flask|undefined|\{/);
  press(el, 'alch-fx-heal'); el = bench(c, b, ui);
  assert.match(el.textContent, /How will you use it\?/);
  assert.match(el.act('alch-make').textContent, /^Make 4$/);
  // the cost on the card is the cost of what the button makes: two batches
  const one = MIX.canMake(s, 'flask', el.all().find((x) => x.attrs['data-mix']).attrs['data-mix']).needs[0];
  assert.ok(el.textContent.includes(`${one.name} x${one.want * 2}`), el.textContent);
  press(el, 'alch-make');
  assert.equal(b.bills.length, 1, JSON.stringify(c.log));
  assert.equal(b.bills[0].recipe, 'mix_flask'); assert.equal(b.bills[0].n, 2, 'two batches of two');
  const key = mixes(b)[0];
  assert.ok(MIX.mixInfo(key).effects.some((e) => e.aspect === 'heal')); assert.ok(MIX.canMake(s, 'flask', key).ok);
  el = bench(c, b, ui);
  assert.match(el.textContent, /What should it do\?/, 'back on the first question');
  assert.match(el.textContent, /Flask of [a-z ]*heal/, 'the bill names the mixture');
  assert.match(billText(s, b.bills[0]), /^2 batches, 4 in all$/);
  assert.equal(billText(s, { ...b.bills[0], n: 0 }), 'None left to make', 'an order that is done says so');
  assert.equal(billText(s, { recipe: 'gears', mode: 'count', n: 0 }), 'None left to make');
});

test('With stores for one batch only, the button offers one batch', () => {
  fresh(); stock('jar', 2); stock('herbs', 2);
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-fx-heal');
  const el = bench(c, b, ui); assert.match(el.act('alch-make').textContent, /^Make 2$/);
  press(el, 'alch-more'); assert.match(bench(c, b, ui).act('alch-make').textContent, /^Make 4$/, 'more may be asked for: it waits');
  press(bench(c, b, ui), 'alch-make'); applyCommand(s, { t: 'forbid', ids: s.items.filter((x) => x && x.k === 'herbs').map((x) => x.id), on: true });
  assert.match(bench(c, b, ui).textContent, /Needs 2 more herbs/); assert.match(peekContent(c, { kind: 'building', id: b.id }).head.textContent, /Flask of weak healing water: needs 2 more herbs/);
});

test('Every effect in every use gives a mixture, a sentence and a cost, or says why not', () => {
  fresh(); kit();
  for (const e of U.EFFECTS) for (const w of U.WAYS) {
    const p = U.planFor(s, e.id, w.id);
    if (!p.key) { assert.match(p.why, /[.]$/); continue; }
    assert.ok(p.view.effects.some((x) => x.id === e.id), `${e.id} ${w.id}`);
    assert.ok(p.cost.needs.length, `${e.id} ${w.id}: ${p.cost.why}`);
    assert.equal(p.cost.never, false, `${e.id} ${w.id}: ${p.cost.why}`);
    assert.ok((p.view.known ? p.view.say : p.view.hint).length > 10);
  }
});

test('Something nobody has made is tried as a flask first, whatever it is for', () => {
  fresh(); kit(); stock('saltpetre', 20);
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-fx-blast');
  const el = bench(c, b, ui);
  assert.equal(ui.alch.way, 'siege');
  assert.match(el.textContent, /Untried/); assert.match(el.act('alch-make').textContent, /^Try it$/);
  press(el, 'alch-make');
  assert.equal(b.bills[0].recipe, 'mix_flask', JSON.stringify(c.log)); assert.equal(b.bills[0].n, 1);
});

test('The mixer: swap a slot and the words follow; an untried pairing never tells its effect', () => {
  fresh(); kit();
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-fx-heal'); press(bench(c, b, ui), 'alch-change');
  let el = bench(c, b, ui);
  for (const i of [0, 1, 2]) assert.ok(el.act('alch-slot-' + i));
  press(el, 'alch-slot-2'); el = bench(c, b, ui);
  assert.match(el.act('alch-opt-dimroot').textContent, /Untried/);
  press(el, 'alch-opt-dimroot'); el = bench(c, b, ui);
  const key = MIX.mixKey(ui.alch.base, ui.alch.ings), m = MIX.mixInfo(key);
  assert.ok(!MIX.knows(s, key)); assert.match(el.act('alch-make').textContent, /^Try it$/);
  assert.ok(!el.textContent.includes(m.name) && !el.textContent.includes(m.does), 'the name and the effect stay unknown');
  assert.ok(el.textContent.includes(MIX.hintOf(s, m.base, m.ings)));
  press(el, 'alch-make'); assert.deepEqual(mixes(b), [key]);
  MIX.learnMix(s, key);
  U.togglePin(s, key); assert.equal(U.pinsOf(s)[0], key); U.togglePin(s, key);
  assert.ok(U.mixView(s, key).known); assert.equal(U.mixView(s, key).name, m.name);
});

test('The same ingredient cannot fill both slots, and a spoiled one says why and cannot be made again', () => {
  fresh(); kit();
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-fx-heal'); press(bench(c, b, ui), 'alch-change');
  const other = ui.alch.ings[0];
  press(bench(c, b, ui), 'alch-slot-2');
  assert.equal(bench(c, b, ui).act('alch-opt-' + other), null, 'what the first slot holds is not offered for the second');
  const bad = MIX.mixKey('water', ['coal']); MIX.learnMix(s, bad);
  Object.assign(ui.alch, { base: 'water', ings: ['coal'], slot: -1 });
  const el = bench(c, b, ui);
  assert.ok(el.textContent.includes(MIX.mixInfo(bad).why)); press(el, 'alch-make');
  assert.equal(b.bills.length, 0);
});

test('The recipe book: every known mixture, found by a word or an effect, made again with a tap', () => {
  fresh(); kit(); MIX.learnMix(s, 'spirit+gem.garnet');
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-book');
  const el = c.page(), rows = () => el.all().filter((x) => x.attrs['data-act'] === 'alch-mix');
  assert.equal(rows().length, MIX.bookOf(s).length);
  press(el, 'alch-f-haste'); assert.equal(rows().length, 1); assert.equal(rows()[0].attrs['data-mix'], 'spirit+gem.garnet');
  rows()[0].on.click({ detail: 0 });
  assert.equal(ui.alch.view, 'pick'); assert.equal(ui.alch.key, 'spirit+gem.garnet');
  assert.match(bench(c, b, ui).textContent, new RegExp(MIX.mixName('spirit+gem.garnet')));
});

test('Keep 4 in stock counts that mixture alone', () => {
  fresh(); kit();
  const b = put('alchemist', 40, 40), c = shell(), ui = newUi();
  press(bench(c, b, ui), 'alch-fx-heal'); press(bench(c, b, ui), 'alch-mode-keep');
  const el = bench(c, b, ui); assert.match(el.act('alch-make').textContent, /^Keep 4 in stock$/); press(el, 'alch-make');
  const bl = b.bills[0]; assert.equal(bl.mode, 'until'); assert.equal(bl.n, 4);
  stock('flask', 3, 'water+glowcap'); assert.equal(U.mixBillHave(s, bl).have, 0);
  stock('flask', 2, bl.ingredients.mix); assert.equal(U.mixBillHave(s, bl).have, 2);
  assert.match(billText(s, bl), /4/);
});

test('A squad: Flasks and Arrows are two rows; what is in stock comes first, the book after', () => {
  fresh(); kit(); put('alchemist', 40, 40); stock('flask', 4, 'water+herbs');
  const c = shell(), card = () => { const el = new El('div'); U.squadMixRows(el, c, 1); return el; };
  let el = card(); assert.match(el.textContent, /Flasks:\s+None/); assert.match(el.textContent, /Arrows:\s+Plain/);
  press(el, 'sq1-flask');
  const page = c.page(), keys = page.all().filter((x) => x.attrs['data-act'] === 'alch-pick').map((x) => x.attrs['data-mix']);
  assert.equal(keys[0], 'water+herbs'); assert.equal(new Set(keys).size, keys.length); assert.equal(keys.length, MIX.bookOf(s).length);
  page.all().find((x) => x.attrs['data-mix'] === 'water+herbs').on.click({ detail: 0 });
  assert.equal(FIGHT.kitMix(s, 1).flask, 'water+herbs', JSON.stringify(c.log));
  el = card(); assert.match(el.textContent, /4 in stock/); assert.equal(el.act('sq1-flask-make'), null);
  press(el, 'sq1-coat'); const arrows = c.page().all().map((x) => x.attrs['data-mix']).filter(Boolean);
  assert.ok(arrows.length && !arrows.includes('water+herbs'), 'nobody shoots a healing arrow');
  c.page().all().find((x) => x.attrs['data-mix'] === 'water+dimroot').on.click({ detail: 0 });
  el = card(); assert.match(el.textContent, /None in stock/); press(el, 'sq1-coat-make');
  assert.equal(s.bld.find((x) => x && x.def === 'alchemist').bills[0].recipe, 'mix_coated');
});

test('A harmful flask asks twice where one of ours stands: the tile is red, the first tap says who, the second throws', () => {
  fresh(); kit();
  const col = spawnColonist(s, generateColonist(s), 50, 50, zS), pal = spawnColonist(s, generateColonist(s), 54, 50, zS), c = shell(), at = (x) => ({ x, y: 50, z: zS });
  for (const [q, x] of [[col, 50], [pal, 54]]) { q.x = G0.ctrW(x); q.y = G0.ctrW(50); }
  col.gear.flask = { k: 'flask', m: 'water+dimroot', q: 1, n: 2, hp: 100, age: 0 };
  let tl = U.startThrow(c, col.id, 'water+dimroot'); const red = tl.reds();
  assert.ok(red.has(G0.idx(54, 50, zS)) && red.has(G0.idx(50, 50, zS)) && !red.has(G0.idx(46, 46, zS)) && [...red].every((i) => tl.lit().includes(i)));
  assert.equal(tl.tap(at(54)).ok, false); assert.equal(FIGHT.shots(s).length, 0); assert.equal(col.gear.flask.n, 2);
  assert.match(JSON.stringify(c.log), new RegExp(`would hit ${pal.name.split(' ')[0]}`)); assert.equal(c.ui.tool, tl, 'still choosing');
  assert.equal(tl.tap(at(53)).ok, false, 'another red tile asks again'); assert.ok(tl.tap(at(53)).ok); assert.equal(FIGHT.shots(s).length, 1);
  col.hp.mxT = 0; tl = U.startThrow(c, col.id, 'water+dimroot'); assert.ok(tl.tap({ x: 46, y: 46, z: zS }).ok, 'nobody of ours there: one tap');
  col.gear.flask = { k: 'flask', m: 'water+herbs', q: 1, n: 1, hp: 100, age: 0 }; col.hp.mxT = 0; tl = U.startThrow(c, col.id, 'water+herbs');
  assert.equal(tl.reds().size, 0); assert.ok(tl.tap(at(54)).ok, 'healing goes to a friend with one tap');
});

test("A stonethrower's Load takes a mixture and goes back to plain shot", () => {
  fresh(['herbalism', 'mixtures', 'masonry2', 'mechanisms', 'siegecraft', 'siegeengines']); kit(); stock('vessel', 3, 'water+dimroot');
  const r = applyCommand(s, { t: 'place', def: 'stonethrower', x: 60, y: 40, rot: 0, z: zS }); assert.ok(r.ok, r.reason); completeBuilding(s, s.bld[r.id]);
  const b = s.bld[r.id], c = shell(), a = U.engineAct(c, b);
  assert.equal(a[0], 'Load'); a[1]();
  c.page().all().find((x) => x.attrs['data-mix'] === 'water+dimroot').on.click({ detail: 0 });
  assert.equal(FIGHT.loadOf(s, b), 'water+dimroot', JSON.stringify(c.log));
  assert.match(U.engineBody(c, b).textContent, /^\s*Shoots .*, 3 in stock/); assert.equal(U.engineAct(c, b)[0], 'Load');
  U.engineAct(c, b)[1](); press(c.page(), 'alch-pick-none'); assert.equal(FIGHT.loadOf(s, b), null); assert.equal(U.engineBody(c, b), null);
  assert.equal(U.engineAct(c, put('alchemist', 40, 40)), null);
});

test('Throw and Drink stand on the card of whoever can, and Throw lands where the ground is tapped', () => {
  fresh(); kit();
  const col = spawnColonist(s, generateColonist(s), 50, 50, zS), c = shell();
  assert.ok(col && s.col.includes(col));
  assert.equal(U.carryBody(c, col), null);
  col.gear.flask = { k: 'flask', m: 'water+herbs', q: 1, n: 2, hp: 100, age: 0 };
  let el = U.carryBody(c, col); assert.match(el.act('alch-throw').textContent, /Throw/); assert.match(el.act('alch-throw').textContent, /2 left/);
  press(el, 'alch-throw'); const tl = c.ui.tool; assert.equal(tl.kind, 'throw');
  const tx = G0.tileOfW(col.x), ty = G0.tileOfW(col.y), lit = tl.lit();
  assert.ok(lit.length > 100 && lit.every((i) => FIGHT.canThrow(s, col, 'water+herbs', i).ok), 'only what they can reach is lit');
  assert.equal(tl.tap({ x: tx + 30, y: ty, z: col.z | 0 }).ok, false); assert.equal(c.ui.tool, tl, 'too far: still choosing');
  assert.ok(tl.tap({ x: tx + 3, y: ty, z: col.z | 0 }).ok, JSON.stringify(c.log)); assert.equal(c.ui.tool, null);
  assert.equal(FIGHT.shots(s).length, 1);
  stock('potion', 2, 'water+herbs'); assert.equal(U.carryBody(c, col).act('alch-drink'), null, 'not for someone well and at work');
  col.drafted = true; el = U.carryBody(c, col); assert.ok(el.act('alch-drink'));
  col.hp.mx = [['change', s.tick + 600, 3, 1, 'oil+egg', -1, 0, -1, -1]]; assert.equal(U.carryBody(c, col), null, 'a hen throws nothing and holds no cup'); col.drafted = false; col.job = { type: 'mixHeld' }; assert.equal(peekJob(col), 'Cannot act'); col.job = null; delete col.hp.mx; col.drafted = false;
});

test('Whoever is changed, asleep or hardened says so with the time left', () => {
  const e = { id: 4, hp: { mx: [['change', 1200, 3, 1, 'oil+egg', -1, 0, -1, -1], ['haste', 700, 3, 0, 'x', -1, 0, -1, -1]] } }, st = { tick: 600, col: [e], foes: [], raids: [] };
  const said = (b) => b.children.map((x) => x.textContent.trim());
  assert.deepEqual(said(U.stateBody(st, e)), ['Turned into a hare, 1 h left', 'Hasted, 10 min left']);
  assert.equal(U.stateBody({ ...st, tick: 1300 }, e), null);
  const foe = { id: 9, kind: 'raider', hp: { mx: [['frost', 900, 3, 1, 'x', -1, 0, -1, -1]] } };
  const raid = { ...st, foes: [foe, { id: 10, kind: 'raider', hp: {} }], raids: [{ id: 2, members: [9, 10] }] };
  for (const sel of [{ kind: 'raid', id: 2 }, { kind: 'raid', id: 2, foe: 9 }]) { assert.equal(said(U.foeStates(raid, sel)).length, 1); assert.match(said(U.foeStates(raid, sel))[0], /: frozen, \d+ min left$/); }
  assert.equal(U.foeStates(raid, { kind: 'raid', id: 2, foe: 10 }), null);
});

test('A stack is called by its mixture on its card and its sheet, never by a code', () => {
  fresh(); stock('flask', 3, 'water+herbs'); stock('coated', 10, 'spirit+gem.garnet');
  for (const it of s.items.filter(Boolean)) {
    const c = shell(), card = peekContent(c, { kind: 'item', id: it.id }), sheet = new El('div'); itemSheet(sheet, it);
    for (const w of [card.head.textContent, sheet.textContent]) { assert.ok(w.toLowerCase().includes(MIX.mixName(it.m).toLowerCase()), w); assert.doesNotMatch(w, /water\+|gem\.|spirit\+/); }
  }
  assert.equal(U.mixItemName('flask', 'water+herbs').startsWith('Flask of '), true); assert.equal(U.mixItemName('herbs', null), null);
});

test('The Guide has Alchemy and Using concoctions, short, with pictures, and search finds a known mixture', () => {
  fresh();
  for (const id of ['rule.alchemy', 'rule.concoctions']) { const a = GUIDE.articles.find((x) => x.id === id); assert.ok(a, id); assert.ok(a.text.split(/\s+/).length < 115, `${id}: ${a.text.split(/\s+/).length} words`); assert.ok(U.alchGuideArt(id).children.length); }
  const l = U.guideMixRows(shell(), 'heal'); assert.ok(l, JSON.stringify(MIX.bookOf(s).map(MIX.mixName))); assert.ok(l.act('guide-mix')); assert.equal(U.guideMixRows(shell(), 'zzz'), null);
  assert.deepEqual([...missingKeys()].filter((k) => k.startsWith('alch.')), []);
});
