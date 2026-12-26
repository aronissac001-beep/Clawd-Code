// v0.10 TREE (owner TUI): the research tree (js/game/colony/knowledge.js). Nothing is bought here: a
// technology is learned by doing, from newcomers, from beaten enemies and from documents scholars read. Read-only view.
//   treePane(el, ctx)          Hold > Research: "You could learn next" (3 cards), what holds the tier back, what scholars
//                              have to read, then the tree (portrait: one branch at a time as an outline with connecting
//                              lines; landscape: every branch side by side, scrolling sideways)
//   openTech(ctx, id)          one technology: what it opens, what it needs, the ways to learn it, where it came from
//   openLearned(ctx, ids, o)   the letter when something is learned: what is now possible, and a button to build it
//   learnedLetters(ctx, list)  letters.js hook: one unread letter for what was learned together
// Pure, for tests and other screens:
//   branchTree(id)             rows of a branch, parents first: [{ id, depth, parent, last, row }]
//   techState(s, id)           { st: 'known' | 'learning' | 'open' | 'needs', pct, k, missing }
//   nextUp(s, n)               the n open technologies closest to being learned
//   nextStep(s, id)            { text, go: { label, tool | building | open } }: the sentence and the button
//   unlocksOf(id)              { builds, makes, leads }
//   tierHold(s)                the one building or technology the next tier still waits for, or null
//   scholarsIdle(s)            { scholars, docs, study }
// t-keys: tree.*
import { h, onTap, icon } from './kit.js';
import { secHead, irow, empty } from './widgets.js';
import { t, list } from './strings.js';
import { defThumb, itemThumb } from './thumbs.js';
import { techIcon, branchIcon } from '../engine/art/techicons.js';
import { MODERN_TECHS } from './modernui.js';   // v0.11.0 MUI: the last column
import { def, all } from '../game/core/content.js';
import { on } from '../game/core/events.js';
import { hasTech, lockedWhy } from '../game/colony/research.js';
import { tierView } from '../game/colony/tiers.js';
import { PLANE, W, TILE } from '../game/core/grid.js';
import { ORE_ORDER, oreTitle, knownOf, wherePlan, mineAll, prospectAt, oresWanted } from './ores.js';
import { billWhy, needName } from './why.js';
import * as K from '../game/colony/knowledge.js';

export const BRANCHES = Object.freeze(['stone', 'fire', 'water', 'air', 'craft', 'life', 'war']);
// v0.11.0 MUI: the modern age stands in a column of its own at the end, each with how to learn it (its rows keep their real branch)
const MODERN = 'modern';
const branchOf = (x) => (MODERN_TECHS.includes(x.id) ? MODERN : x.branch);
/** The columns shown now: the seven, and the modern age once its technologies are listed. */
export const branchesNow = () => (techs().some((x) => MODERN_TECHS.includes(x.id)) ? [...BRANCHES, MODERN] : BRANCHES);
const brIcon = (br, px) => (br === MODERN ? techIcon('electricity', px, 'known') : branchIcon(br, px));
const mem = { branch: null, x: 0 };   // UI memory, never saved
const techs = () => all('tech');
const name = (id) => (def('tech', id) || { name: id }).name;
const lc = (x) => String(x).charAt(0).toLowerCase() + String(x).slice(1);
const an = (x) => t(/^[aeiou]/i.test(x) ? 'tree.an' : 'tree.a', { x: lc(x) });
const safe = (f, d) => { try { return f(); } catch (_) { return d; } };

// ---- the model -------------------------------------------------------------------------------------------------
/** A branch as a tree, parents first. A technology hangs under its last prerequisite of the same branch. */
export function branchTree(branch) {
  const rows = techs().filter((x) => branchOf(x) === branch), ids = new Set(rows.map((x) => x.id));
  const deep = new Map();
  const depthOf = (id, seen = []) => {
    if (deep.has(id)) return deep.get(id);
    if (seen.includes(id)) return 0;
    const d = def('tech', id), up = (d.pre || []).filter((p) => ids.has(p));
    const v = up.length ? 1 + Math.max(...up.map((p) => depthOf(p, [...seen, id]))) : 0;
    deep.set(id, v);
    return v;
  };
  for (const x of rows) depthOf(x.id);
  const parent = new Map(), kids = new Map();
  for (const x of rows) {
    const up = (x.pre || []).filter((p) => ids.has(p));
    const p = up.length ? up.reduce((a, b) => (deep.get(b) >= deep.get(a) ? b : a)) : null;
    parent.set(x.id, p);
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(x.id);
  }
  const out = [];
  let line = 0;
  const walk = (id, last) => {
    const e = { id, depth: deep.get(id), parent: parent.get(id), last, row: 0 };
    out.push(e);
    const ks = kids.get(id) || [];
    e.row = line;
    ks.forEach((k, i) => { if (i) line++; walk(k, i === ks.length - 1); });
  };
  (kids.get(null) || []).forEach((id, i, a) => { if (i) line++; walk(id, i === a.length - 1); });
  return out;
}
/** What the hold knows of a technology, in the four states the screen shows. */
export function techState(s, id) {
  const k = safe(() => K.know(s, id), null) || { u: 0, open: false, known: hasTech(s, id), missing: [], ways: [], sources: [] };
  const pct = k.known ? 100 : Math.min(100, Math.floor((k.u | 0) / 10));
  const missing = k.known ? [] : k.missing || [];
  return { st: k.known ? 'known' : missing.length || !k.open ? 'needs' : k.u > 0 ? 'learning' : 'open', pct, k, missing };
}
/** The n technologies that can be learned now and are closest to it. */
export function nextUp(s, n = 3) {
  const f = safe(() => K.frontier(s), []) || [];
  return f.map((x, i) => ({ id: typeof x === 'string' ? x : x.id, i })).filter((x) => !hasTech(s, x.id))
    .map((x) => ({ ...x, u: (safe(() => K.know(s, x.id), {}) || {}).u | 0 }))
    .sort((a, b) => b.u - a.u || a.i - b.i).slice(0, n).map((x) => x.id);
}
const learnRow = (id, way) => { const L = (def('tech', id) || {}).learn || []; return L.find((r) => r.text === way.text) || L.find((r) => r.by === way.by) || null; };
/** Things that happen to a hold: a way to learn, but never the advice. */
const LUCK = new Set(['caveRumble', 'caveIn', 'raidEnd', 'discovery', 'masterwork']);
/** The doing to suggest: the one furthest along; then one with a tool or bench at hand; then the shorter one. */
export function bestWay(s, id, k) {
  let best = null, top = -1;
  (k.ways || []).forEach((w, i) => {
    if (w.by !== 'do' || (w.done | 0) >= (w.need | 0)) return;
    const r = learnRow(id, w), go = safe(() => goFor(s, r), null), full = w.give === undefined || w.give >= 1000;
    const v = 200 * ((w.done | 0) / w.need) + (r && LUCK.has(r.ev) ? 0 : 60) + (go ? (go.needs ? 20 : 40) : 0) + (full ? 10 : 0) - Math.min(8, Math.log2(w.need)) - 4 * i;   // a row's first way is the usual one
    if (v > top) { top = v; best = { way: w, go }; }
  });
  return best;
}
/** How many more of a doing finish the technology: what is left of the count, or less when the rest came another way. */
export function leftOf(way, u = 0) {
  const need = way.need | 0, give = way.give === undefined ? 1000 : way.give, left = Math.max(0, need - (way.done | 0));
  return Math.max(left ? 1 : 0, Math.min(left, Math.ceil(((1000 - u) * need) / Math.max(1, give))));
}
/** "Smelt 20 loads of iron" with 8 to go: "Smelt 8 more loads of iron". */
export function moreText(way, left = leftOf(way)) {
  if (!left || left >= way.need) return way.text;
  if (left === 1) return t('tree.leftTail', { text: String(way.text).replace(/\.$/, ''), left });   // never "1 more blocks"
  const re = new RegExp('(^|[^0-9])' + way.need + '(?![0-9])');
  return re.test(way.text) ? way.text.replace(re, (m, a) => a + t('tree.more', { left })) : t('tree.leftTail', { text: String(way.text).replace(/\.$/, ''), left });
}
const PICK = Object.freeze({ butchered: 'hunt', tamed: 'tame' });
const WILD = new Set(['berries', 'herbs']);   // growing wild: the Harvest order; the rest is sown
const ORE_WORD = (n) => lc(oreTitle(n));
const builtOf = (s, ids) => { for (const id of ids) { const b = s.bld.find((x) => x && x.st === 'done' && x.def === id); if (b) return b; } return null; };
const plannedOf = (s, ids) => s.bld.find((b) => b && b.st !== 'done' && ids.includes(b.def)) || null;
/** The recipes a learn row counts: { list, any } (any: it names a material only, "40 iron things"). */
function recipesFor(r) {
  const names = [r.k, ...(r.any || [])].filter(Boolean), kinds = names.filter((x) => def('item', x));
  const mats = [r.mat, ...(r.any || [])].filter((x) => x && def('material', x) && !def('item', x));
  const fits = (q, strict) => (kinds.length ? (q.out || []).some((o) => kinds.includes(o.k) && (!strict || !mats.length || mats.includes(o.m) || (q.in || []).some((i) => mats.includes(i.mat))))
    : (q.in || []).some((i) => mats.includes(i.mat) || (i.k === 'ingot' && !i.mat)));
  const rs = all('recipe').filter((q) => fits(q, true)), list2 = rs.length ? rs : all('recipe').filter((q) => fits(q, false));
  return { list: list2, any: !kinds.length };
}
/** The benches that make what a learn row counts. */
function benchesFor(r) {
  const { list: rs, any } = recipesFor(r);
  // the bench with the most of these recipes first; a count of "iron things" means that bench alone (not the odd kiln recipe)
  const n = new Map();
  for (const q of rs) for (const b of q.bench || []) n.set(b, (n.get(b) || 0) + 1);
  const ids = [...n.keys()].sort((a, b) => n.get(b) - n.get(a));
  return any ? ids.slice(0, 1) : ids;
}
/** A finished bench: open it, or, when its order waits for something, say what and go for the ore it needs. */
function benchGo(s, b, r) {
  const bench = lc(def('structure', b.def).name), ids = new Set(recipesFor(r).list.map((q) => q.id)), go = { label: t('tree.go.open', { x: bench }), building: b.id };
  const bills = (b.bills || []).filter((bl) => ids.has(bl.recipe) && !bl.paused);
  if (!bills.length) return { ...go, note: t('tree.noOrder', { x: bench }) };
  const waits = bills.map((bl) => billWhy(s, b, bl));
  if (waits.some((w) => !w)) return go;
  const f = waits[0].f, note = t('tree.benchWaits', { x: bench, what: needName(f, 2) }), ore = (oresWanted(f) || []).find((x) => wherePlan(s, x));
  return ore ? { label: t(knownOf(s, ore) ? 'tree.go.ore' : 'tree.go.look', { x: ORE_WORD(ore) }), ore, note } : { ...go, note };
}
/** The button for a doing (a learn row): open the bench, build the missing building, or take up the right tool. */
export function goFor(s, r) {
  if (!r) return null;
  if (PICK[r.ev]) return { label: t(r.ev === 'tamed' ? 'tree.go.tame' : 'tree.go.hunt'), tool: { kind: 'pick', id: PICK[r.ev] } };
  if (r.ev === 'harvested') return WILD.has(r.k) ? { label: t('tree.go.wild', { x: lc((def('item', r.k) || { name: r.k }).name) }), tool: { kind: 'rect', id: 'harvest' } } : { label: t('tree.go.field'), tool: { kind: 'zone', op: 'new', type: 'grow' } };
  if (r.ev === 'mined' || r.ev === 'oreFound') {
    const names = [...new Set([r.mat, ...(r.any || []), r.ev === 'oreFound' ? r.k : null])].filter((x) => x && ORE_ORDER.includes(x));
    const hit = names.find((x) => knownOf(s, x));
    if (hit && r.ev === 'mined') return { label: t('tree.go.ore', { x: ORE_WORD(hit) }), ore: hit };
    const look = names.find((x) => wherePlan(s, x));
    if (look) return { label: t('tree.go.look', { x: ORE_WORD(look) }), ore: look };
    return { label: t('tree.go.mine'), tool: { kind: 'rect', id: 'mine' } };
  }
  if (r.ev === 'built' || r.ev === 'crafted') {
    if (!r.k && !r.mat) return { label: t('tree.go.panel'), panel: 'build' };
    const ids = r.ev === 'built' ? [...new Set([r.k, ...(r.any || [])])] : benchesFor(r);
    const b = r.ev === 'built' ? null : builtOf(s, ids);
    if (b) return benchGo(s, b, r);
    const p = r.ev === 'built' ? null : plannedOf(s, ids);
    if (p) return { label: t('tree.go.see', { x: lc(def('structure', p.def).name) }), building: p.id, waits: def('structure', p.def).name };
    const d = ids.map((i) => def('structure', i)).find((x) => x && !lockedWhy(s, x));
    if (d) return { label: t('tree.go.build', { x: an(d.name) }), tool: { kind: 'place', def: d.id }, needs: r.ev === 'built' ? null : d.name };
  }
  return null;
}
/** One plain sentence for what to do now, and its button (null when there is no single place to go). */
export function nextStep(s, id) {
  const { k } = techState(s, id), best = bestWay(s, id, k);
  if (!best) return { text: t('tree.wait'), go: null };
  const go = best.go, text = moreText(best.way, leftOf(best.way, k.u | 0)).replace(/\.?$/, '.');
  if (go && go.needs) return { text: t('tree.buildFirst', { x: an(go.needs), text: lc(text) }), go };
  if (go && go.waits) return { text: t('tree.finishFirst', { x: lc(go.waits), text: lc(text) }), go };
  return { text: go && go.note ? text + ' ' + go.note : text, go };
}
/** The data line without the old rules about cost ("Half cost after the first taming."). */
export const plainText = (d) => String((d && d.text) || '');
/** What a technology opens: structures, goods and the technologies that build on it. */
export function unlocksOf(id) {
  const builds = all('structure').filter((d) => d.tech === id);
  const seen = new Set();
  const makes = all('recipe').filter((r) => r.tech === id).flatMap((r) => r.out || []).map((o) => def('item', o.k)).filter((d) => d && !seen.has(d.id) && seen.add(d.id));
  return { builds, makes, leads: techs().filter((x) => (x.pre || []).includes(id)).map((x) => x.id) };
}
/** The next tier waits for one thing only (its wealth and people are there): { tier, kind, id, name, bp } or null. */
export function tierHold(s) {
  const v = safe(() => tierView(s).next, null);
  if (!v || v.wealth[0] < v.wealth[1] || v.colonists[0] < v.colonists[1]) return null;
  const miss = [...v.bld.filter((x) => !x.done).map((x) => ({ ...x, kind: 'bld' })), ...v.techs.filter((x) => !x.done).map((x) => ({ ...x, kind: 'tech' }))];
  if (miss.length !== 1) return null;
  const m = miss[0], out = { tier: v.name, kind: m.kind, id: m.id, name: m.name, bp: null, tech: null };
  if (m.kind === 'bld') {
    const p = plannedOf(s, [m.id]), d = def('structure', m.id);
    if (p) out.bp = p.id;
    else if (d && d.tech && !hasTech(s, d.tech)) out.tech = d.tech;   // the building itself has to be learned first
  } else out.tech = m.id;
  return out;
}
/** The tier line's words and where its button goes. */
export function tierStep(s) {
  const w = tierHold(s);
  if (!w) return null;
  const x = an(w.name), text = t('tree.tier.only', { tier: w.tier, x: w.kind === 'tech' ? w.name : x });
  if (w.bp !== null) return { text, why: t('tree.tier.finish', { x: lc(w.name) }), label: t('tree.go.see', { x: lc(w.name) }), building: w.bp };
  if (w.tech) return { text, why: t('tree.tier.learn', { x: name(w.tech) }), label: t('tree.go.learn', { x: name(w.tech) }), tech: w.tech };
  return { text, why: t('tree.tier.build', { x }), label: t('tree.go.build', { x }), tool: { kind: 'place', def: w.id } };
}
/** The alert (alerts.js) for a tier held back by one thing: { text, why, target } or null. */
export function tierAlert(s) {
  const w = tierStep(s);
  if (!w) return null;
  return { text: w.text, why: w.why, target: w.tool ? { tool: w.tool } : w.building !== undefined ? { building: w.building } : { open: 'research' } };
}
/** Who the scholars are and how many documents wait for them. */
export function scholarsIdle(s) {
  const scholars = s.col.filter((c) => c && !c.gone && c.hp && !c.hp.dead && (c.role || []).includes('scholar'));
  let docs = 0;
  for (const it of s.items) if (it && !it.f && safe(() => K.readable(s, it), null)) docs += it.n | 0 || 1;
  return { scholars, docs, study: s.bld.some((b) => b && b.st === 'done' && (b.def === 'study' || b.def === 'scriptorium')) };
}
/** The scholars line: { title, text, act } or null when they have what they need. */
export function scholarLine(s) {
  const v = scholarsIdle(s), who = list(v.scholars.map((c) => c.name.split(' ')[0]), 3);
  if (v.docs && !v.study) return { title: t('tree.docs', { n: v.docs }), text: t('tree.noStudy'), tool: { kind: 'place', def: 'study' }, label: t('tree.go.build', { x: an((def('structure', 'study') || { name: 'study' }).name) }) };
  if (v.docs && !v.scholars.length) return { title: t('tree.docs', { n: v.docs }), text: t('tree.noScholar'), people: true, label: t('tree.go.people') };
  if (v.docs) return { title: t('tree.docs', { n: v.docs }), text: t('tree.reading', { who }), ok: true };
  if (v.scholars.length) return { title: t('tree.nothing', { n: v.scholars.length, who }), text: t('tree.getDocs') };
  return null;
}

// ---- shared pieces ---------------------------------------------------------------------------------------------
/** Follow a button: arm the tool, show the building and open its sheet, or open a technology. */
export function runGo(ctx, g) {
  if (!g) return;
  if (g.tool) { ctx.closeSheet(); ctx.startTool(g.tool); return; }
  if (g.tech) { openTech(ctx, g.tech); return; }
  if (g.people) { ctx.closeSheet(); ctx.openPeople(); return; }
  if (g.panel) { ctx.closeSheet(); ctx.openPanel(g.panel); return; }
  if (g.ore) {   // known: mark all of it and go there; else the Prospect tool on the level where it usually lies
    const dep = knownOf(ctx.s, g.ore);
    ctx.closeSheet();
    if (!dep) { const p = wherePlan(ctx.s, g.ore); if (p) prospectAt(ctx, p.z); return; }
    mineAll(ctx, dep);
    const lv = dep.levels.slice().sort((a, b) => a.d - b.d)[0], i = lv.tiles[0] % PLANE;
    if (ctx.setLevel) ctx.setLevel(lv.z);
    ctx.centerOn(((i % W) + 0.5) * TILE, (((i / W) | 0) + 0.5) * TILE);
    return;
  }
  const b = g.building !== undefined ? ctx.s.bld[g.building] : null;
  if (!b) return;
  ctx.closeSheet();
  if (ctx.setLevel) ctx.setLevel(b.z | 0);
  ctx.centerOn((b.x + 1) * TILE, (b.y + 1) * TILE);
  const sel = { kind: 'building', id: b.id, x: b.x, y: b.y };
  ctx.select(sel);
  // the bench's bills open at once (sheet.js is loaded late: it imports half the shell)
  import('./sheet.js').then((m) => m.openSubjectSheet(ctx, sel)).catch(() => null);
}
const goBtn = (ctx, g, act, primary = false) => {
  const b = h('button.ec-act.ec-tt-go' + (primary ? '.primary' : ''), { type: 'button', 'data-act': act, text: g.label });
  onTap(b, () => runGo(ctx, g));
  return b;
};
const barEl = (pct, label) => h('span.ec-tt-bar', { role: 'meter', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('i', { style: { width: pct + '%' } }));
const ST_IC = Object.freeze({ known: 'check', learning: 'book', open: 'plus', needs: 'lock' });
const stateText = (v, short = false) => (v.st === 'needs' ? (v.missing.length ? t('tree.st.needs', { x: short && v.missing.length > 1 ? t('tree.plus', { x: name(v.missing[0]), n: v.missing.length - 1 }) : list(v.missing.map(name)) }) : t('tree.st.closed')) : t('tree.st.' + v.st, { pct: v.pct }));

// ---- the screen ------------------------------------------------------------------------------------------------
/** Which branch opens first: the last one looked at, else the one of the closest technology. */
function pickBranch(next) {
  if (mem.branch) return mem.branch;
  const d = next.length ? def('tech', next[0]) : null;
  return (d && branchOf(d)) || 'stone';
}
export function treePane(el, ctx) {
  const s = ctx.s, next = nextUp(s, 3), land = !!(ctx.isLand && ctx.isLand());
  const box = h('div.ec-tt' + (land ? '.land' : ''));
  el.append(box);
  const ts = safe(() => tierStep(s), null);
  if (ts) box.append(h('div.ec-tt-tier', { 'data-row': 'tree-tier' }, h('span', { html: icon('crown') }), h('div', null, h('b', { text: ts.text })), goBtn(ctx, ts, 'tree-tier-go', true)));
  // 1. what is closest
  box.append(secHead('book', t('tree.next'), { help: t('tree.help'), guide: 'rule.research' }));
  if (!next.length) box.append(empty('check', t('tree.allKnown'), t('tree.allKnownText')));
  const cards = h('div.ec-tt-next');
  for (const id of next) cards.append(nextCard(ctx, id));
  if (next.length) box.append(cards);
  // 2. scholars and documents
  const sl = safe(() => scholarLine(s), null);
  if (sl) box.append(h('div.ec-tt-read' + (sl.ok ? '.ok' : ''), { 'data-row': 'tree-read' }, h('span', { html: icon('book') }), h('div', null, h('b', { text: sl.title }), h('p', { text: sl.text })), sl.label ? goBtn(ctx, sl, 'tree-read-go') : null));
  // 3. the tree
  box.append(secHead('gear', t('tree.tree'), { count: `${techs().filter((x) => hasTech(s, x.id)).length}/${techs().length}` }));
  const cur = pickBranch(next);
  const tabs = h('div.ec-tt-tabs', { role: 'tablist', 'aria-label': t('tree.branches') });
  const body = h('div.ec-tt-body');
  const show = (br) => {
    mem.branch = br;
    for (const b of tabs.children) { const yes = b.dataset.branch === br; b.classList.toggle('on', yes); b.setAttribute('aria-selected', yes ? 'true' : 'false'); }
    if (!land) body.replaceChildren(outline(ctx, br));
  };
  for (const br of branchesNow()) {
    const rows = techs().filter((x) => branchOf(x) === br);
    if (!rows.length) continue;
    const n = rows.filter((x) => hasTech(s, x.id)).length;
    const b = h('button.ec-tt-tab', { type: 'button', role: 'tab', 'data-act': 'tree-branch-' + br, 'data-branch': br, 'aria-label': t('tree.branchAria', { name: t('tree.br.' + br), n, m: rows.length }) },
      brIcon(br, 26), h('span.ec-tt-tab-n', { text: t('tree.br.' + br) }), h('span.ec-tt-tab-c', { text: `${n}/${rows.length}` }));
    onTap(b, () => { show(br); if (land) { const q = body.querySelector(`[data-band="${br}"]`); if (q) body.scrollTo({ left: q.offsetLeft, behavior: 'smooth' }); } });
    tabs.append(b);
  }
  box.append(tabs, body);
  if (land) {
    for (const br of branchesNow()) if (techs().some((x) => branchOf(x) === br)) body.append(br === MODERN ? modernBand(ctx) : band(ctx, br));
    body.addEventListener('scroll', () => { mem.x = body.scrollLeft; }, { passive: true });
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (mem.x) body.scrollLeft = mem.x; else { const q = body.querySelector(`[data-band="${cur}"]`); if (q) body.scrollLeft = q.offsetLeft; } });
  }
  show(cur);
}
function nextCard(ctx, id) {
  const v = techState(ctx.s, id), st = nextStep(ctx.s, id);
  const top = h('button.ec-tt-ctop', { type: 'button', 'data-act': 'tree-open-' + id, 'aria-label': t('tree.cardAria', { name: name(id), pct: v.pct }) },
    techIcon(id, 40, v.st), h('span.ec-tt-ct', null, h('b', { text: name(id) }), h('span.ec-tt-cb', null, barEl(v.pct, name(id)), h('span', { text: t('tree.pct', { pct: v.pct }) }))), h('span.ec-tt-chev', { html: icon('chev'), 'aria-hidden': 'true' }));
  onTap(top, () => openTech(ctx, id));
  return h('div.ec-tt-card', { 'data-row': 'tree-next-' + id }, top, h('p.ec-tt-do', { text: st.text }), st.go ? goBtn(ctx, st.go, 'tree-go-' + id) : null);
}
function node(ctx, id) {
  const v = techState(ctx.s, id), txt = stateText(v), shown = stateText(v, true);
  const b = h('button.ec-tt-node.' + v.st, { type: 'button', 'data-act': 'tree-tech-' + id, 'aria-label': `${name(id)}. ${txt}` },
    techIcon(id, 40, v.st),
    h('span.ec-tt-nt', null, h('b', { text: name(id) }), h('span.ec-tt-ns', null, h('span.ec-tt-si', { html: icon(ST_IC[v.st]) }), h('span', { text: shown })),
      v.st !== 'known' && v.pct > 0 ? barEl(v.pct, name(id)) : null));
  onTap(b, () => openTech(ctx, id));
  return b;
}
/** v0.11.0 MUI: the modern column: every technology with the sentence of how to learn it. */
function modernRows(ctx) {
  const at = (r) => MODERN_TECHS.indexOf(r.id);   // in the order a hold learns them, the arc works last
  return branchTree(MODERN).slice().sort((a, b) => at(a) - at(b)).map((r) => { const st = hasTech(ctx.s, r.id) ? null : nextStep(ctx.s, r.id); return h('div.ec-tt-mod', { 'data-row': 'tree-mod-' + r.id }, node(ctx, r.id), st ? h('p.ec-tt-how', { text: st.text }) : null); });
}
const modernBand = (ctx) => h('section.ec-tt-band', { 'data-band': MODERN, 'aria-label': t('tree.br.modern') }, h('div.ec-tt-bh', null, brIcon(MODERN, 26), h('b', { text: t('tree.br.modern') })), h('div.ec-tt-modc', null, ...modernRows(ctx)));
/** Portrait: the branch as an outline, each technology hanging from its parent by a line. */
function outline(ctx, br) {
  if (br === MODERN) return h('div.ec-tt-out', { role: 'group', 'aria-label': t('tree.br.modern') }, ...modernRows(ctx));
  const rows = branchTree(br), up = new Map(rows.map((r) => [r.id, r]));
  const box = h('div.ec-tt-out', { role: 'group', 'aria-label': t('tree.br.' + br) });
  for (const r of rows) {
    // the guides, root to parent: a line runs on past this row where an ancestor still has a sibling to come
    const g = [];
    for (let a = up.get(r.parent); a && a.parent; a = up.get(a.parent)) g.unshift(a.last ? '' : 'bar');
    if (r.parent) g.push(r.last ? 'elbow' : 'tee');
    const lit = r.parent && hasTech(ctx.s, r.parent) ? ' lit' : '';
    box.append(h('div.ec-tt-row', null, ...g.map((c, i) => h('i', { class: 'ec-tt-g ' + c + (i === g.length - 1 ? lit : ''), 'aria-hidden': 'true' })), node(ctx, r.id)));
  }
  return box;
}
const CW = 240, CH = 66, NW = 212, NH = 58;
/** Landscape: the branch drawn left to right, its lines on one SVG under the technologies. */
function band(ctx, br) {
  const rows = branchTree(br), at = new Map(rows.map((r) => [r.id, r]));
  const k = parseFloat(safe(() => getComputedStyle(document.documentElement).getPropertyValue('--ts'), '1')) || 1;
  const cols = 1 + Math.max(...rows.map((r) => r.depth)), lines = 1 + Math.max(...rows.map((r) => r.row));
  const x = (r) => r.depth * CW * k, y = (r) => r.row * CH * k;
  const w = (cols * CW - CW + NW) * k, hh = lines * CH * k;
  let main = '', side = '', lit = '';
  for (const r of rows) for (const p of (def('tech', r.id).pre || [])) {
    const a = at.get(p);
    if (!a) continue;
    const x0 = x(a) + NW * k, y0 = y(a) + (NH * k) / 2, x1 = x(r), y1 = y(r) + (NH * k) / 2, mx = x1 - ((CW - NW) * k) / 2;
    const d = `M${x0} ${y0}H${mx}V${y1}H${x1}`;
    if (p !== r.parent) side += d; else if (hasTech(ctx.s, p)) lit += d; else main += d;
  }
  const svg = `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" aria-hidden="true" fill="none"><path class="ec-tt-ln side" d="${side || 'M0 0'}"/><path class="ec-tt-ln" d="${main || 'M0 0'}"/><path class="ec-tt-ln lit" d="${lit || 'M0 0'}"/></svg>`;
  const field = h('div.ec-tt-field', { style: { width: w + 'px', height: hh + 'px' }, html: svg });
  for (const r of rows) {
    const n = node(ctx, r.id);
    Object.assign(n.style, { left: x(r) + 'px', top: y(r) + 'px', width: NW * k + 'px', height: NH * k + 'px' });
    field.append(n);
  }
  return h('section.ec-tt-band', { 'data-band': br, 'aria-label': t('tree.br.' + br) }, h('div.ec-tt-bh', null, branchIcon(br, 26), h('b', { text: t('tree.br.' + br) })), field);
}

// ---- one technology --------------------------------------------------------------------------------------------
/** Pictures with names: those with art of their own first, at most `max`, then how many more. */
const CAT_IC = Object.freeze({ weapons: 'sword', armour: 'shield', apparel: 'shield', meals: 'food', food: 'food', medicine: 'heart', tools: 'pick', furniture: 'bed', art: 'relic' });
const catIcon = (d) => { for (let c = d.cat, k = 0; c && k < 4; k++) { if (CAT_IC[c]) return CAT_IC[c]; const q = all('itemCat').find((x) => x.id === c); c = q && q.parent; } return 'crate'; };
function pictures(un, max) {
  const rows = [...un.builds.map((b) => [defThumb(b, 44), b.name, 'build', 0]), ...un.makes.map((d) => [itemThumb(d, 44), d.name, catIcon(d), 1])];
  rows.sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[3] - b[3]);
  const left = rows.length - max;
  return [h('div.ec-tt-pics', { role: 'list' }, ...rows.slice(0, max).map(([pic, n, ic]) => h('div.ec-tt-pic', { role: 'listitem' }, h('span', null, pic || h('span', { html: icon(ic) })), h('span', { text: n })))),
    left > 0 ? h('p.ec-note', { text: t('tree.moreGoods', { n: left }) }) : null].filter(Boolean);
}
const WAY_IC = Object.freeze({ do: 'hammer', settler: 'pop', foe: 'sword', document: 'book', scholar: 'book' });
export function openTech(ctx, id) {
  const d = def('tech', id);
  if (!d) return;
  ctx.openSheet(d.name, (el) => {
    const s = ctx.s, v = techState(s, id), k = v.k, un = unlocksOf(id);
    const box = h('div.ec-tt');
    el.append(box);
    box.append(h('div.ec-tt-hero', null, techIcon(id, 60, v.st), h('div', null, h('span.ec-tt-ns.' + v.st, null, h('span.ec-tt-si', { html: icon(ST_IC[v.st]) }), h('span', { text: stateText(v) })), h('p', { text: plainText(d) }))));
    if (v.st !== 'known') {
      box.append(h('div.ec-tt-cb', null, barEl(v.pct, d.name), h('span', { text: t('tree.pct', { pct: v.pct }) })));
      if (v.pct >= 100 && v.missing.length) box.append(h('p.ec-note', { text: t('tree.full', { x: list(v.missing.map(name)) }) }));
      else {
        const st = nextStep(s, id);
        box.append(h('p.ec-tt-do', { text: st.text }));
        if (st.go) box.append(goBtn(ctx, st.go, 'tree-go-' + id, true));
      }
    }
    if (un.builds.length || un.makes.length) {
      box.append(secHead('hammer', t(v.st === 'known' ? 'tree.opened' : 'tree.opens')), ...pictures(un, 12));
    }
    const link = (x) => { const q = techState(s, x); return irow({ act: 'tree-tech-' + x, art: techIcon(x, 36, q.st), title: name(x), sub: stateText(q), fn: () => openTech(ctx, x) }); };
    if ((d.pre || []).length) box.append(secHead('lock', t('tree.needs')), ...d.pre.map(link));
    if (v.st !== 'known' && (k.ways || []).length) {
      box.append(secHead('book', t('tree.ways')));
      for (const w of k.ways) {
        const cnt = w.by === 'do' && w.need > 0;
        const pct = cnt ? Math.min(100, Math.floor(((w.done | 0) * 100) / w.need)) : 0;
        box.append(h('div.ec-tt-way', { 'data-row': 'tree-way-' + w.by }, h('span', { html: icon(WAY_IC[w.by] || 'book') }), h('div', null, h('b', { text: t('tree.way.' + (WAY_IC[w.by] ? w.by : 'do')) }), h('p', { text: w.text }), cnt ? h('div.ec-tt-cb', null, barEl(pct, w.text), h('span', { text: t('tree.of', { done: Math.min(w.done | 0, w.need), need: w.need }) })) : null)));
      }
      box.append(h('p.ec-note', { text: t('tree.also') }));
    }
    if ((k.sources || []).length) {
      box.append(secHead('map', t('tree.from')));
      for (const r of k.sources.slice().sort((a, b) => (b.day | 0) - (a.day | 0)).slice(0, 12)) box.append(h('div.ec-tt-src', null, h('span', { html: icon(WAY_IC[r.from] || 'book') }), h('span', { text: r.label }), h('b', { text: t('tree.src', { pct: pctOf(r.amount), day: (r.day | 0) + 1 }) })));
    }
    if (un.leads.length) box.append(secHead('chev', t('tree.leads')), ...un.leads.map(link));
  }, { push: true, guide: 'research.' + id });
}
/** 220 of 1000 as "22"; a gain under 1 % keeps one decimal. */
const pctOf = (a) => (a >= 10 ? String(Math.round(a / 10)) : (a / 10).toFixed(1));

// ---- the letter ------------------------------------------------------------------------------------------------
/** What the letter offers to build first: the opened building the hold can place now and does not have yet. */
const firstBuild = (s, ids) => { for (const id of ids) { const l = unlocksOf(id).builds.filter((x) => !lockedWhy(s, x)); const d = l.find((x) => x.workbench && !builtOf(s, [x.id])) || l.find((x) => !builtOf(s, [x.id])) || l[0]; if (d) return d; } return null; };
export function openLearned(ctx, ids, o = {}) {
  ctx.openSheet(t('tree.let.title', { n: ids.length, x: name(ids[0]) }), (el) => {
    el.classList.add('ec-letter');
    const box = h('div.ec-tt');
    el.append(box);
    for (const id of ids) {
      const d = def('tech', id), un = unlocksOf(id);
      box.append(h('div.ec-tt-hero', null, techIcon(id, 48, 'known'), h('div', null, h('b', { text: name(id) }), h('p', { text: plainText(d) }))));
      if (un.builds.length || un.makes.length) box.append(h('p.ec-tt-now', { text: t('tree.let.now') }), ...pictures(un, ids.length > 1 ? 4 : 8));
    }
    const acts = h('div.ec-choices'), b = firstBuild(ctx.s, ids);
    if (b) acts.append(goBtn(ctx, { label: t('tree.go.build', { x: an(b.name) }), tool: { kind: 'place', def: b.id } }, 'tree-let-build', true));
    const see = h('button.ec-act', { type: 'button', 'data-act': 'tree-let-tree', text: t('tree.let.tree') });
    onTap(see, () => { ctx.closeSheet(); ctx.openColony('Research'); });
    acts.append(see);
    box.append(acts);
  }, { back: !!o.back, letter: true });
}
/**
 * letters.js hook: what was learned becomes one unread letter; more learned before it is read joins it. list: the letter
 * tracker's list (newest first). Returns the unsubscribe function.
 */
export function learnedLetters(ctx, letters, cap = 40) {
  let seq = 0, timer = 0;
  const off = on('researched', (e) => {
    const id = e.data && e.data.tech;
    if (!id || !def('tech', id)) return;
    let rec = letters.find((x) => x.kind === 'tech' && !x.read);
    if (rec) { if (!rec.data.ids.includes(id)) rec.data.ids.push(id); letters.splice(letters.indexOf(rec), 1); }
    else rec = { id: 'tech' + (++seq), kind: 'tech', read: false, data: { ids: [id] } };
    rec.tick = e.tick;
    rec.title = t('tree.let.title', { n: rec.data.ids.length, x: name(rec.data.ids[0]) });
    rec.text = list(rec.data.ids.map(name));
    letters.unshift(rec);
    while (letters.length > cap) letters.pop();
    // one toast for everything learned in the same moment
    clearTimeout(timer);
    timer = setTimeout(() => ctx.toast(t('tree.let.toast', { title: rec.title })), 500);
  });
  return () => { off(); clearTimeout(timer); };
}
