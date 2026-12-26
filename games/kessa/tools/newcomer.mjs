// The newcomer: a headless player who does exactly what the built-in guide (src/ui/tips.js) and the advisor say, and nothing else.
// It loads the real guide steps and the real placement code with a tiny stand-in for the page, then "taps" whatever the guide
// makes pulse, and afterwards works through the advisor's list with the same shortcuts its buttons use. Unlike tools/bot.js it
// knows no strategy, so it shows what happens to a new player.
// usage: node tools/newcomer.mjs [easy,normal] [seeds=12] [sols=45] [attentive|casual] [verbose]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine } from './load-engine.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const src = f => fs.readFileSync(path.join(here, '../src/ui', f), 'utf8');

// the page, reduced to what the guide's own code looks at: which sheet and tab are open, and whether a control exists
const PAGE = `
var document = { querySelector: s => Page.q(s), querySelectorAll: () => [], body: { classList: { add() {}, remove() {} } } }, innerHeight = 844, performance = { now: () => 0 };
var Sound = { play() {}, unlock() {} }, Modal = { open: false }, Place = { render() {}, hide() {} }, HUD = { toast(m, k) { if (UI.G) UI.G._toast = m; }, update() {} };
var Settings = { data: { tips: true, tipsDone: [], intros: false }, get(k) { return this.data[k]; }, set(k, v) { this.data[k] = v; } };
var Sheet = { cur: null, show(o) { this.cur = o; }, close() { this.cur = null; }, render() {} };
var Panels = {}, R = { w: 390, h: 844, cam: { x: 0, y: 0 }, sel: null, overlay: 'none', ghost: null, screenToTile() { return { x: Math.round(this.cam.x), y: Math.round(this.cam.y) }; }, centerOn(x, y) { this.cam = { x, y }; } };
var h = () => null, ic = () => null;
var Page = {
  q(s) {
    const c = Sheet.cur;
    if (s === '#sheet') return { hidden: !c };
    if (s === '[data-mod]') return c && c.kind === 'module' ? {} : null;
    if (s === '[data-layer=drones]') return c && c.tab === 'layers' ? {} : null;
    if (s === '#sheet button.pri.grow') return c && c.kind === 'building' ? {} : null;
    if (s === '[data-pick]') return c && c.tab === 'rockets' && c.tabK === 'ark' ? {} : null;
    const nk = /button:not\\(\\.on\\)\\[data-k=(\\w+)\\]/.exec(s); if (nk) return c && c.tab === 'rockets' && c.tabK !== nk[1] ? {} : null;
    return null;
  },
};`;
const STUBS = `
Object.assign(Panels, {
  build(cat) { this._buildCat = cat || this._buildCat || 'power'; Sheet.show({ tab: 'build', tabK: this._buildCat }); },
  building(b) { Sheet.show({ kind: 'building', b }); }, addModule(d) { Sheet.show({ kind: 'module', dome: d }); },
  layers() { Sheet.show({ tab: 'layers' }); }, research() { Sheet.show({ tab: 'research' }); }, people() { Sheet.show({ tab: 'people' }); }, goals() { Sheet.show({ tab: 'goals' }); }, world() { Sheet.show({ tab: 'world' }); },
  rockets(tab) { UI.order = UI.order || { cargo: {}, ark: new Set() }; this._rt = tab || this._rt || 'fleet'; Sheet.show({ tab: 'rockets', tabK: this._rt }); },
});
Tips.check = () => {};`;

export function loadNewcomer() {
  const { KC, ctx } = loadEngine(false), run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run(PAGE, 'page.js');
  run(src('app.js').replace(/^const h\b|^function h\(/m, 'function _h('), 'app.js');
  run('function touchesGrid' + src('hud.js').split('function touchesGrid')[1].split('\nfunction ')[0], 'hud.js');
  run('function bestApplicants' + src('panels2.js').split('function bestApplicants')[1].split('\nfunction ')[0], 'panels2.js');
  run(src('tips.js'), 'tips.js'); run(STUBS, 'stubs.js');
  const g = run('({ UI, R, Sheet, Panels, TIPS, Settings, bestApplicants, BUILDINGS, MODULES, CARGO, DIFFICULTY })');
  return Object.assign({ KC, run }, g);
}

export function newcomer(cfg, sols, style = 'attentive', onSol) {
  const P = loadNewcomer(), { KC, UI, R, Sheet, Panels, TIPS, MODULES, CARGO } = P;
  const G = KC.newGame(Object.assign({ sponsor: 'orrin', commander: 'engineer', difficulty: 'normal', tutorial: true }, cfg));
  UI.G = G; UI.order = null;
  const L = G.buildings.find(b => b.t === 'lander'); R.cam = { x: L.x + 1, y: L.y + 1 };
  const done = new Set(), did = new Map(), log = [], every = style === 'casual' ? 24 : 4;
  const note = m => log.push(KC.fmtTime(G.tick) + '  ' + m);
  const tabs = { build: () => Panels.build(), layers: () => Panels.layers(), people: () => Panels.people(), research: () => Panels.research(), rockets: () => Panels.rockets(), world: () => Panels.world(), goals: () => Panels.goals(), log: () => Sheet.show({ tab: 'log' }) };
  // Launch, and the ark warning's own buttons: Add food packs crates, anything else means waiting for a fix
  const launch = () => {
    const o = UI.order, food = () => (o.cargo.food || 0) * 20, foodBad = () => KC.arkCheck(G, o.ark.size, food()).some(p => p.startsWith('Food'));
    if (o.ark.size) {
      const cap = KC.orderSummary(G, o.cargo, [...o.ark]).cap;
      while (foodBad() && KC.orderSummary(G, Object.assign({}, o.cargo, { food: (o.cargo.food || 0) + 1 }), [...o.ark]).w <= cap) o.cargo.food = (o.cargo.food || 0) + 1;
      const probs = KC.arkCheck(G, o.ark.size, food());
      if (probs.length && !(style === 'casual' && probs.every(p => p.startsWith('Food')))) { note('ark waits: ' + probs.join(' ')); return { wait: probs }; }
    }
    const n = o.ark.size, r = KC.orderRocket(G, o.cargo, [...o.ark]);
    if (r.err) { note('launch refused: ' + r.err); return r; }
    note('launched: ' + (n ? n + ' colonists ' : '') + JSON.stringify(o.cargo)); o.cargo = {}; o.ark.clear(); Panels._rt = 'fleet'; return r;
  };
  // tap one highlighted control
  const tap = sel => {
    let m;
    if ((m = /^\[data-tab=(\w+)\]$/.exec(sel))) { if (UI.mode) UI.cancelMode(); tabs[m[1]](); return true; }
    if ((m = /tabs button\[data-k=(\w+)\]$/.exec(sel))) { const c = Sheet.cur; if (!c) return false; c.tabK = m[1]; if (c.tab === 'build') Panels._buildCat = m[1]; if (c.tab === 'rockets') Panels._rt = m[1]; return true; }
    if ((m = /^\[data-build=(\w+)\]$/.exec(sel))) { UI.beginBuild(m[1]); return true; }
    if (sel === '#placeBar button.pri') { if (!R.ghost || !R.ghost.ok) { note('no spot for ' + UI.mode.type); UI.cancelMode(); return false; } const t = UI.mode.type; UI.confirmPlace(); note('built ' + t); return true; }
    if (sel === '#placeBar button') { UI.cancelMode(); return true; }
    if ((m = /^\[data-mod=(\w+)\]$/.exec(sel))) { const r = KC.addModule(G, Sheet.cur.dome.id, m[1]); note('module ' + m[1] + (r.err ? ': ' + r.err : '')); Panels.building(Sheet.cur.dome); return !r.err; }
    if ((m = /^\[data-layer=(\w+)\]$/.exec(sel))) { R.overlay = m[1]; Sheet.close(); return true; }
    if (/aria-label=Close/.test(sel)) { Sheet.close(); return true; }
    if (sel === '#sheet button.pri.grow') { Panels.addModule(Sheet.cur.b); return true; }
    if (/^\[data-tech\]/.test(sel)) { const id = Object.keys(KC.TECHS).find(x => KC.techAvailable(G, x) && KC.TECHS[x].field === 'eng'); return KC.setResearch(G, id); }
    if (sel === '[data-pick]') { UI.order.ark = new Set(P.bestApplicants(G).map(a => a.aid)); return UI.order.ark.size > 0; }
    if ((m = /^\[data-add=(\w+)\]$/.exec(sel))) { UI.order.cargo[m[1]] = (UI.order.cargo[m[1]] || 0) + 1; return true; }
    if (sel === '[data-launch]') { const r = launch(); return !!r.ok; }
    throw new Error('the guide points at something this player cannot tap: ' + sel);
  };
  const finish = () => { if (UI.mode) UI.cancelMode(); Sheet.close(); };
  // one sitting with the guide: Show me, then follow the pulses until the step is done or nothing pulses
  const guide = () => {
    let next; while ((next = TIPS.find(t => !done.has(t.id)))) { if (next.done(G)) { done.add(next.id); note('guide: ' + next.id + ' done'); continue; } if (next.manual) { done.add(next.id); note('guide: ' + next.id + ' read'); continue; } break; }
    if (!next) return false;
    const before = log.length;
    if (next.id === 'modules' || next.id === 'drones') next.show(G);
    for (let k = 0; k < 60 && !next.done(G); k++) {
      let sel = next.hl(G); if (UI.mode && (!sel || !/placeBar/.test(sel))) sel = '#placeBar button';
      if (!sel || !tap(sel)) break;
    }
    finish(); return log.length > before;
  };
  // the advisor's shortcuts, as its panel wires them
  const act = a => {
    const x = a.act; if (!x) return false;
    if (x.k === 'build') { if (!KC.unlocked(G, x.type)) return false; UI.buildAt(x); const ok = R.ghost && R.ghost.ok; if (ok) UI.confirmPlace(); finish(); if (ok) note('advisor "' + a.id + '": build ' + x.type); return ok; }
    if (x.k === 'module') { const r = KC.addModule(G, x.dome, x.type); if (!r.err) note('advisor "' + a.id + '": add ' + x.type); return !r.err; }
    if (x.k === 'connect') return !KC.autoConnect(G, x.id).err;
    if (x.k === 'crawler') return !KC.sendCrawler(G, x.id, x.to).err;
    if (x.k === 'prio') { note('advisor "' + a.id + '": ' + (x.label || 'High priority')); for (const id of x.ids) KC.setPrio(G, id, 2); return true; }
    if (x.k === 'crisis') { note('advisor "' + a.id + '": ' + x.what); return !(x.what === 'candles' ? KC.burnCandles(G) : x.what === 'shelter' ? KC.takeShelter(G) : x.what === 'drop' ? KC.emergencyDrop(G) : KC.setRation(G, x.what === 'ration')).err; }
    if (x.k === 'order') { Panels.rockets('cargo'); const o = UI.order; o.ark.clear(); o.cargo = {}; for (const k in x.cargo) while ((o.cargo[k] || 0) < x.cargo[k] && KC.orderSummary(G, Object.assign({}, o.cargo, { [k]: (o.cargo[k] || 0) + 1 }), []).w <= KC.rocketCap(G)) o.cargo[k] = (o.cargo[k] || 0) + 1; const r = launch(); o.cargo = {}; Sheet.close(); return !!r.ok; }
    if (x.k === 'food') { Panels.rockets('cargo'); const o = UI.order; o.ark.clear(); const need = x.crates || Math.max(2, Math.ceil(G.colonists.length * 5 / 20)); let n = 0; while (n < need && KC.orderSummary(G, { food: n + 1 }, []).w <= KC.rocketCap(G)) n++; o.cargo = { food: n }; const r = launch(); Sheet.close(); return !!r.ok; }
    if (x.k === 'tab') {
      if (x.tab === 'research') { const id = Object.keys(KC.TECHS).find(t => KC.techAvailable(G, t)); return id ? KC.setResearch(G, id) : false; }
      if (x.tab === 'people' && x.filter === 'idle') { const is = KC.peopleIssues(G).find(i => i.kind === 'idle'), b = is && is.acts[0]; if (!b) return false; note('people: ' + b.label); if (b.k === 'move') KC.moveGroup(G, b.ids, b.dome); else if (b.k === 'nightshift') KC.openNightShifts(G, b.dome); else if (b.k === 'module') KC.addModule(G, b.dome, b.type); return true; }
      if (x.tab === 'sponsor') return !KC.takeAdvance(G).err;
      if (x.tab === 'rockets') {
        if (a.id === 'offer') { KC.acceptContract(G); return true; }
        const mat = /^mat-(\w+)/.exec(a.id), wear = /^wearing/.test(a.id) ? 'parts' : null;
        Panels.rockets(); const o = UI.order;
        if (mat || wear) { o.ark.clear(); o.cargo = { [mat ? mat[1] : wear]: 2 }; const r = launch(); Sheet.close(); return !!r.ok; }
        if (a.id === 'jobs' || a.id === 'patience' || a.id === 'arkok') { if (KC.arkBlock(G)) return false; o.cargo = {}; o.ark = new Set(P.bestApplicants(G).map(q => q.aid)); const r = launch(); o.ark.clear(); o.cargo = {}; Sheet.close(); return !!r.ok; }
      }
    }
    return false;
  };
  const rows = [], hung = { hours: 0, ration: 0, minFood: 1e9 };
  for (let hr = 0; hr < sols * 24; hr++) {
    if (G.event) { const c = KC.eventChoices(G).find(q => q.ok); if (c) KC.resolveEvent(G, c.i); }
    let busy = false;
    if (hr % 2 === 0) busy = guide();
    // the advisor's list, worst first; the same shortcut is not used again within a sol unless it is a danger
    if (!busy && hr % every === 2 % every && done.size >= TIPS.findIndex(t => t.id === 'modules')) {
      const items = KC.advice(G), serious = items.filter(a => a.sev !== 'info'), list = serious.length ? serious : items; let n = 0;
      for (const a of list) { if (G.tick - (did.has(a.id) ? did.get(a.id) : -1e9) < (a.sev === 'bad' ? 8 : 24)) continue; if (act(a)) { did.set(a.id, G.tick); if (++n >= 2) break; } }
    }
    KC.step(G);
    if (G.colonists.length) { if (G.ration) hung.ration++; if (G.res.food < 0.01) hung.hours++; hung.minFood = Math.min(hung.minFood, G.res.food / G.colonists.length); }
    if (G.over) break;
    if (G.tick % 24 === 0 && onSol) onSol(G, KC.solOf(G.tick) - 1);
    if (G.tick % 24 === 0 && [10, 20, 30, 45].includes(KC.solOf(G.tick) - 1)) { const by = G.st.deathsBy || {}; rows.push({ sol: KC.solOf(G.tick) - 1, pop: G.colonists.length, deaths: G.st.deaths, starved: by.starvation || 0, ration: G.ration ? G.colonists.length : 0, food: Math.round(G.res.food), hours: hung.hours, funds: Math.round(G.funds), farms: G.buildings.filter(b => b.built && KC.def(b).prod && KC.def(b).prod.out.food).length }); }
  }
  return { G, rows, log, hung, done: [...done], steps: TIPS.length, first: G.hist.find(q => q.pop) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const diffs = (process.argv[2] || 'easy,normal').split(','), n = +(process.argv[3] || 12), SOLS = +(process.argv[4] || 45), style = process.argv[5] || 'attentive', verbose = process.argv[6];
  const sps = ['orrin', 'union', 'meridian', 'tessaline'], cms = ['engineer', 'financier', 'roboticist', 'agronomist', 'physician', 'geoscientist'];
  for (const difficulty of diffs) {
    let bad = 0; const sum = {};
    for (let i = 0; i < n; i++) {
      const r = newcomer({ seed: 'new-' + i, sponsor: sps[i % 4], commander: cms[i % 6], difficulty }, SOLS, style), G = r.G;
      const starved = (G.st.deathsBy || {}).starvation || 0; if (r.hung.hours) bad++;
      console.log(('new-' + i).padEnd(7), sps[i % 4].padEnd(9), cms[i % 6].padEnd(12), r.rows.map(q => 'sol ' + q.sol + ': ' + q.pop + 'p ' + q.food + 'f' + (q.ration ? ' RATION' : '') + (q.deaths ? ' ' + q.deaths + 'd' : '')).join(' | '), '| hungry h', r.hung.hours, 'ration h', r.hung.ration, 'starved', starved, 'guide', r.done.length + '/' + r.steps, G.over ? 'OVER' : '');
      for (const q of r.rows) { const s = sum[q.sol] = sum[q.sol] || { pop: 0, deaths: 0, food: 0, ration: 0, hungry: 0 }; s.pop += q.pop; s.deaths += q.deaths; s.food += q.food; s.ration += q.ration ? 1 : 0; s.hungry += q.hours ? 1 : 0; }
      if (verbose && (verbose === 'all' || verbose === 'new-' + i)) console.log(r.log.join('\n'));
    }
    console.log(difficulty + ' (' + style + '): ' + bad + ' of ' + n + ' colonies went hungry. ' + Object.entries(sum).map(([k, s]) => 'sol ' + k + ': pop ' + (s.pop / n).toFixed(1) + ', food ' + (s.food / n).toFixed(0) + ', deaths ' + s.deaths + ', on rations ' + s.ration + ', been hungry ' + s.hungry).join(' | '));
  }
}
