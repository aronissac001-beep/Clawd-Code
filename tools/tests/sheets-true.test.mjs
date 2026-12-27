// Sheets and cards say what is so (menus track): every chronicle entry has words, the wealth parts add up to the total,
// a stack in store above level 0 reads as in store, the Needs tab gives the same numbers as the Thoughts tab, the
// liege's goodwill is one number on every World tab, and a finished building's card can take it down and keep it.
//   node --test tools/tests/sheets-true.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

// ---- a minimal DOM: enough for kit.js h(), onTap and the sheet and peek builders (text is what we read) ----
class Node { constructor() { this.childNodes = []; this.parentNode = null; } get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  append(...ks) { for (const k of ks) { const n = k instanceof Node ? k : new Text(String(k)); n.parentNode = this; this.childNodes.push(n); } }
  appendChild(n) { this.append(n); return n; } prepend(...ks) { const old = this.childNodes; this.childNodes = []; this.append(...ks); this.childNodes.push(...old); }
  removeChild(n) { this.childNodes = this.childNodes.filter((x) => x !== n); return n; } remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '' && v !== null && v !== undefined) this.append(String(v)); } }
class Text extends Node { constructor(t) { super(); this.t = t; } get textContent() { return this.t; } set textContent(v) { this.t = String(v); } }
class El extends Node {
  constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.attrs = {}; this.dataset = {}; this.className = ''; this.hidden = false;
    this.style = { setProperty() {}, removeProperty() {} };
    const cl = new Set(); this.classList = { add: (...c) => c.forEach((x) => cl.add(x)), remove: (...c) => c.forEach((x) => cl.delete(x)), toggle: (c, on) => { if (on === undefined ? !cl.has(c) : on) cl.add(c); else cl.delete(c); }, contains: (c) => cl.has(c) }; }
  set innerHTML(v) { this.childNodes = []; } get innerHTML() { return ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} removeEventListener() {} querySelector() { return null; } querySelectorAll() { return []; } focus() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 44, height: 44, right: 44, bottom: 44 }; }
}
globalThis.Node = Node;
globalThis.document = globalThis.document || { createElement: (t) => new El(t), createTextNode: (t) => new Text(t), body: new El('body'), documentElement: new El('html') };

const { installSim, foundColony, realmField } = await import('../../js/game/core/setup.js');
const { loadBlob } = await import('../../js/game/save/colonysave.js');
const { applyCommand } = await import('../../js/game/core/commands.js');
const G = await import('../../js/game/core/grid.js');   // zS is a live binding: read G.zS after founding
const { idx, W, H } = G;
const { tileCandidates } = await import('../../js/game/tools/pick.js');
const { addBuilding, atLevelOf } = await import('../../js/game/core/apply.js');
const { def, all: rowsOf } = await import('../../js/game/core/content.js');
const { zoneById } = await import('../../js/game/core/state.js');
const { spawn } = await import('../../js/game/work/items.js');
const { computeWealth } = await import('../../js/game/colony/wealth.js');
const { chronLine } = await import('../../js/game/colony/chronicle.js');
const { thoughtRows, talk2On } = await import('../../js/game/people/talk.js');
const { goodwill, factionOfCiv, ensureBound } = await import('../../js/game/colony/factions.js');
const { buildRealm } = await import('../../js/game/realm/gen.js');
const { isEmbarkable } = await import('../../js/game/realm/query.js');
const { peekContent } = await import('../../js/ui/peek.js');
const { colonistTab, colonistHeader, tabsFor } = await import('../../js/ui/colonistui.js');
const { roadsPane } = await import('../../js/ui/threatsheet.js');
const { hospitalPane } = await import('../../js/ui/hospitalui.js');
const { openHold } = await import('../../js/ui/holdui.js');
const { openSubjectSheet } = await import('../../js/ui/sheet.js');
const { pactRowsView } = await import('../../js/ui/pactsui.js');

const ROOT = new URL('../../', import.meta.url);
const files = (dir) => readdirSync(new URL(dir, ROOT)).flatMap((f) => (statSync(new URL(dir + f, ROOT)).isDirectory() ? files(dir + f + '/') : f.endsWith('.js') ? [dir + f] : []));
const all = (n, cls, out = []) => { if (n.className && n.className.split(' ').includes(cls)) out.push(n); for (const k of n.childNodes || []) all(k, cls, out); return out; };
const city = async () => { installSim({ stage: '2', reset: true, checks: false }); return loadBlob(new Uint8Array(readFileSync(new URL('tools/fixtures/v6-c7-city3.ecsave', ROOT)))); };
const fresh = () => { installSim({ stage: '2', reset: true, checks: false }); return foundColony({ seed: 'SHEETS', name: 'True Hold', d: 20 }); };
/** A shell context over a state: openSheet draws at once into .sheet. */
const ctxOf = (s) => { const c = { s, deep: true, sheet: null, said: [], portrait: () => new El('span'), openSheet: (title, fill) => { c.sheet = new El('div'); fill(c.sheet, 'Overview'); }, sheets: { setTab() {} }, isLand: () => false,
  closeSheet() {}, closePeek() {}, send: (cmd, msg) => { const r = applyCommand(s, cmd); c.said.push(r.ok ? msg : r.reason); return r; }, toast() {}, select() {}, centerOn() {}, setLevel() {}, refreshSheet() {}, settings: () => ({}), z: () => 0, nextSteps: () => [] }; return c; };

test('every chronicle entry the sim writes has words, and "a" becomes "an" before a vowel', () => {
  installSim({ stage: '2', reset: true, checks: false });
  const ids = new Set();
  for (const f of files('js/game/')) for (const m of readFileSync(new URL(f, ROOT), 'utf8').matchAll(/addChron\([^)]*?'(chron_\w+)'/g)) ids.add(m[1]);
  assert.ok(ids.size > 30, `${ids.size} ids found`);
  const bare = [...ids].filter((id) => chronLine([0, 'x', id, { name: 'Wren' }]).includes('chron_'));
  assert.deepEqual(bare, []);
  assert.equal(chronLine([0, 'visitor', 'chron_visitor', { kind: 'Adventurer', name: 'Pell', entry: 'by the vale road', hall: 'tavern' }]), 'Pell the adventurer came by the vale road to the tavern.');
  assert.equal(chronLine([0, 'animal', 'chron_tamed', { tamer: 'Rudd', kind: 'emberhound' }]), 'Rudd tamed an emberhound.');
});

test('Hold > Overview: goods, buildings and people add up to the wealth on its tile', async () => {
  const s = await city(), c = ctxOf(s), w = computeWealth(s);
  openHold(c, 'Overview');
  const num = (e) => Number(e.childNodes[1].textContent.replace(/\D/g, '')), facts = Object.fromEntries(all(c.sheet, 'ec-fact').map((e) => [e.childNodes[0].textContent, e]));
  assert.ok(w.total > 1000);
  assert.ok(Math.abs(num(facts.Goods) + num(facts.Buildings) + num(facts.People) - w.total) <= 2, `${num(facts.Goods)} + ${num(facts.Buildings)} + ${num(facts.People)} is not ${w.total}`);
});

test('the item card: a stack in a stockpile above level 0 is in store, one beside it is not', () => {
  const s = fresh(), z = G.zS, sub = (id) => all(peekContent(ctxOf(s), { kind: 'item', id }).head, 'ec-peek-sub')[0].textContent;
  const bare = (i) => s.rt.occ[i] < 0 && !s.L.zone[i];
  let at = null;
  for (let y = 5; y < H - 5 && !at; y++) for (let x = 5; x < W - 5 && !at; x++) if (bare(idx(x, y, z)) && applyCommand(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x, y0: y, x1: x, y1: y, z } }).ok) at = [x, y];
  assert.ok(at && zoneById(s, s.L.zone[idx(at[0], at[1], z)]).type === 'stockpile', 'a stockpile of one tile');
  assert.ok(z > 0);
  const a = spawn(s, 'wood', null, 0, 3, at[0], at[1], { z }), it = s.items[a];
  assert.equal(it.z | 0, z);
  assert.equal(sub(a), 'In store');
  s.L.zone[idx(at[0], at[1], z)] = 0;
  assert.equal(sub(a), 'Not in store');
});

test('the Needs tab gives each thought the number the Thoughts tab gives it', async () => {
  const s = await city(); let seen = 0;
  assert.ok(talk2On());
  const set = rowsOf('thought').filter((d) => (d.tags || []).includes('room') && Math.abs(d.value) >= 3);
  for (const c of s.col.filter((x) => !x.hp.dead)) {
    c.thoughts = set.slice(0, 6).map((d) => [d.id, 9999, 1]);   // rooms: what a person makes of one is their own (mood.js thoughtValueFor)
    const el = new El('div'), rows = thoughtRows(s, c).rows;
    colonistTab(el, ctxOf(s), c, 'Needs');
    // the look of the ages: the strongest thoughts stand as rows, the number first ("+10" "A wedding in the hold")
    for (const p of all(el, 'ec-pm-r')) { const m = /^([+-]\d+)(.*)$/.exec(p.textContent); if (!m) continue; seen++; assert.ok(rows.some((r) => r.val === +m[1] && def('thought', r.id).label === m[2]), `${c.name}: ${p.textContent}`); }
  }
  assert.ok(seen > 0);
});

test('the liege has the same goodwill on Pacts as on Peoples and the Map', () => {
  const s = fresh(), R = buildRealm({ seed: 2 }, { history: true }), all = [];
  for (let i = 0; i < R.n * R.n; i++) if (isEmbarkable(R, i)) all.push(i);
  const i = all[all.length >> 1];
  s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; ensureBound(s);
  s.colony.factions.hearthwatch = 13;
  const rows = pactRowsView(s);
  assert.ok(rows.length, 'a liege');
  for (const r of rows) assert.equal(r.goodwill, goodwill(s, factionOfCiv(s, r.civ)), r.name);
});

test('a finished building: Take down marks it, Keep clears the mark, and Upgrade stands only where there is one', () => {
  const s = fresh(), b = s.bld.find((x) => x && x.st === 'done'), c = ctxOf(s), card = () => peekContent(c, { kind: 'building', id: b.id }), act = (id) => card().acts.find((a) => a[2] === id);
  assert.ok(b);
  assert.equal(act('upgrade'), undefined);
  act('takedown')[1]();
  assert.equal(b.dcon, true); assert.equal(act('takedown')[0], 'Keep');
  act('takedown')[1]();
  assert.equal(b.dcon, false, c.said.join(' ')); assert.equal(act('takedown')[0], 'Take down');
});

test('a tap on a wall with a torch picks the torch, and on a plan with a stack lying on it the plan', () => {
  const s = fresh(), z = G.zS;
  const it = s.items[spawn(s, 'wood', null, 0, 3, W >> 1, H >> 1, { z })], x = it.x, y = it.y, t = { x, y, z: it.z | 0, i: idx(x, y, it.z | 0) };
  const kinds = () => tileCandidates(s, t).map((c) => c.kind + (c.kind === 'building' ? ' ' + s.bld[c.id].def : ''));
  assert.deepEqual(kinds(), ['item', 'tile']);
  const b = atLevelOf(t.z, () => addBuilding(s, 'stool', x, y, 0, 'wood', { st: 'bp' }));
  assert.deepEqual(kinds(), ['building stool', 'item', 'tile']);
  b.st = 'done';
  assert.deepEqual(kinds(), ['item', 'building stool', 'tile']);
  s.bld.push({ ...b, id: s.bld.length, def: 'wall_torch' });
  assert.deepEqual(kinds(), ['building wall_torch', 'item', 'building stool', 'tile']);
});

test('the dead take no orders: no Draft, no role, and their sheet opens on Health', async () => {
  const s = await city(), c = ctxOf(s); Object.assign(c, { following: () => null });
  const dead = s.col.find((x) => x.hp.dead), live = s.col.find((x) => !x.hp.dead), acts = (x) => all(colonistHeader(c, x, () => {}), 'ec-ibtn').map((b) => b.dataset.act || b.attrs['data-act']);
  assert.deepEqual(acts(live), ['draft', 'follow', 'locate']);
  assert.deepEqual(acts(dead), ['locate']);
  assert.equal(tabsFor(live, 'Needs').tab, 'Needs');
  assert.equal(tabsFor(dead, 'Needs').tab, 'Health');
  assert.ok(!tabsFor(dead, null).tabs.includes('Thoughts'));
});

test('On the roads never says that no settlers come and that a smaller group will', async () => {
  const s = await city(), read = () => { const el = new El('div'); roadsPane(el, ctxOf(s), () => {}); return el.textContent; };
  const live = s.col.find((x) => !x.hp.dead);
  s.st.queue = []; while (s.col.length < 400) s.col.push({ ...live, id: s.col.length });   // over any cap, and no food for them
  const said = read();
  assert.match(said, /No settlers for now/);
  assert.doesNotMatch(said, /half/);
});

test('the Hospital sheet draws for a hold with no doctor and no hospital', async () => {
  const s = await city(), el = new El('div');
  hospitalPane(el, ctxOf(s));
  assert.match(el.textContent, /Doctors/);
});

test('the sheet of a building of strong stone: its condition is 100% at most, and its material is not its status', () => {
  const s = fresh(), it = s.items[spawn(s, 'wood', null, 0, 1, W >> 1, H >> 1, { z: G.zS })], c = ctxOf(s);
  const b = atLevelOf(it.z | 0, () => addBuilding(s, 'well', it.x, it.y, 0, 'granite', { st: 'done' }));
  b.hp = 510; assert.ok(b.hp > def('structure', 'well').hp, 'built stronger than the plan');   // what a granite well has in play
  openSubjectSheet(c, { kind: 'building', id: b.id }, 'Info');
  const text = c.sheet.textContent;
  assert.match(text, /Condition100%/);
  assert.doesNotMatch(text, /Status/);
});
