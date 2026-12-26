// Bills (owner I; doc 5.7, 10.8). The building sheet of a workbench: its bills top to bottom
// (recipe, mode and count first; More reveals the skill floor, the fetch radius and reordering),
// Add bill with smart defaults, Pause and Remove. Building a bench already adds its default bills
// (A's addBuilding reads the bench's autoBills). Commands: bill add / edit / remove / move (C3).
import { h, onTap, icon } from './kit.js';
import { def, all, structDef } from '../game/core/content.js';
import { availableIn } from '../data/schema.js';
import { STAGE } from './stage.js';
import { untilTarget, untilStock } from '../game/work/bills.js';
import { addonLines, settable, canSet, cutGemValue } from '../game/work/addons.js';
import { t } from './strings.js';
import { billWhy } from './why.js';
import { alchBench, chemicals, mixBillName, mixBillLine, mixBillHave, mixBillText, mixBillWhy } from './alchui.js';   // v0.10.3 AUI: the Alchemist's bench

const MODES = Object.freeze([['count', t('billsui.count')], ['until', t('billsui.until')], ['forever', t('billsui.forever')]]);
const ITEM = (k) => (def('item', k) || { name: k }).name;
const CAT = (k) => { const c = all('itemCat').find((x) => x.id === k); return c ? c.name : k; };

/** Recipes this bench can work in this build. */
export const benchRecipes = (b) => all('recipe').filter((r) => r.bench && r.bench.includes(b.def) && availableIn(r, STAGE));
/** "Wood 35 > Bed" */
export const recipeLine = (r) => (r.id === SET_GEM ? t('gem.line') : `${r.in.map((x) => `${x.k ? ITEM(x.k) : CAT(x.cat)} ${x.n}`).join(', ')} > ${r.out.map((o) => (o.n > 1 ? `${o.n} ` : '') + ITEM(o.k)).join(', ')}`);
/**
 * Smart default for a new bill (5.7): the bench's own default when it has one for the recipe;
 * materials (blocks, ingots) "until 100"; furniture and everything else "count 1".
 */
export function smartBill(b, r) {
  const d = structDef(b.def);
  const auto = d && d.workbench && d.workbench.autoBills && d.workbench.autoBills.find((a) => a.recipe === r.id);
  if (auto) return { recipe: r.id, mode: auto.mode, n: auto.n };
  if (r.id === SET_GEM) return { recipe: r.id, mode: 'count', n: 1, ingredients: { of: null, gem: null } };   // v0.8 GEM: any kind, the best gem
  const out = r.out[0] ? def('item', r.out[0].k) : null;
  if (out && ['blocks', 'ingots', 'cloth', 'leather'].includes(out.cat)) return { recipe: r.id, mode: 'until', n: 100 };
  if (out && out.cat === 'meals') return { recipe: r.id, mode: 'until', n: 2 };
  return { recipe: r.id, mode: 'count', n: 1 };
}
/** "Until 100 (have 37)", "Make 3 more", "Forever". */
export function billText(s, bl) {
  const mt = mixBillText(bl); if (mt) return mt;   // v0.10.3 AUI: '2 batches, 4 in all'
  if (bl.mode === 'forever') return t('billsui.forever');
  if (bl.mode === 'until') {
    const mh = mixBillHave(s, bl); if (mh) return t('billsui.untilHave', { v1: mh.want, v2: '', have: mh.have });   // v0.10.3 AUI: counted by mixture
    const r = def('recipe', bl.recipe), k = r && r.out[0] ? r.out[0].k : null;
    const have = k ? untilStock(s, bl) : 0;   // v0.11 ARC: the number the bench itself goes by
    return t('billsui.untilHave', { v1: untilTarget(s, bl), v2: bl.perCol ? ` (${bl.n} each)` : '', have });
  }
  return t('billsui.makeMore', { n: bl.n });
}

/** Fill the Bills tab of a workbench's sheet. ctx: shell context; ui: { more: Set(bill index) }. */
export function billsTab(el, ctx, b, ui) {
  const s = ctx.s;
  const send = (op, bill, ok) => { const r = ctx.send({ t: 'bill', op, bId: b.id, bill }, ok); ctx.refreshSheet(); return r; };
  if (b.st !== 'done') el.append(h('p.ec-note', { text: t('billsui.billsStartOnceThe') }));
  const al = alchBench(el, ctx, b, ui); if (al === 'all') return;   // v0.10.3 AUI: it asks what a mixture should do; the bills follow its first screen
  if (!b.bills.length && !al) el.append(h('p.ec-note', { text: t('billsui.noBillsAddOne') }));
  // Z2.4: the bench's add-ons (built beside it, or a master's set) and what each adds
  let ad = [];
  try { ad = addonLines(s, b); } catch (_) { ad = []; }
  if (ad.length) el.append(h('p.ec-note.ec-addons', { text: 'Add-ons: ' + ad.map(([n, verb, on]) => `${n} (${on ? 'built' : t('billsui.notBuilt')}${verb ? ': ' + verb : ''})`).join('; ') + '.' }));
  b.bills.forEach((bl, i) => {
    const r0 = def('recipe', bl.recipe) || { name: bl.recipe, in: [], out: [] }, mn = mixBillName(bl), r = mn ? { ...r0, name: mn } : r0;   // v0.10.3 AUI: 'Flask of healing mist'
    const auto = (structDef(b.def).workbench.autoBills || []).some((a) => a.recipe === bl.recipe);
    const rm = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bill-remove', 'aria-label': t('billsui.remove', { name: r.name }), html: icon('x') });
    onTap(rm, () => send('remove', { i }, t('billsui.removed', { name: r.name })));
    const top = h('div.ec-bill-top', null,
      h('div.ec-bill-name', null, h('b', { text: r.name }), auto ? h('span.ec-tag', { text: t('billsui.default') }) : null, bl.bp ? h('span.ec-tag', { text: t('billsui.forABlueprint') }) : null, bl.paused ? h('span.ec-tag.warn', { text: t('billsui.paused') }) : null),
      rm);
    const mode = h('button.ec-tchip.on', { type: 'button', 'data-act': 'bill-mode', text: (MODES.find((m) => m[0] === bl.mode) || MODES[0])[1] });
    onTap(mode, () => { const k = MODES.findIndex((m) => m[0] === bl.mode); const next = MODES[(k + 1) % MODES.length][0]; send('edit', { i, mode: next, n: next === 'until' && bl.n < 5 ? 10 : bl.n }); });
    const step = bl.mode === 'until' && bl.n >= 20 ? 10 : 1;
    const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bill-minus', 'aria-label': t('billsui.fewer'), html: icon('minus'), disabled: bl.mode === 'forever' || bl.n <= 0 });
    const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bill-plus', 'aria-label': t('billsui.more'), html: icon('plus'), disabled: bl.mode === 'forever' });
    onTap(minus, () => send('edit', { i, n: Math.max(0, bl.n - step) }));
    onTap(plus, () => send('edit', { i, n: Math.min(9999, bl.n + step) }));
    const n = h('b.ec-bill-n', { text: bl.mode === 'forever' ? '-' : String(bl.n) });
    const pause = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bill-pause', 'aria-label': bl.paused ? t('billsui.resume') : t('billsui.pause'), html: icon(bl.paused ? 'play' : 'pause') });
    onTap(pause, () => send('edit', { i, paused: !bl.paused }, bl.paused ? t('billsui.resumed') : t('billsui.paused2')));
    const moreB = h('button.ec-tchip', { type: 'button', 'data-act': 'bill-more', text: ui.more.has(i) ? t('billsui.less') : t('billsui.more') });
    onTap(moreB, () => { if (ui.more.has(i)) ui.more.delete(i); else ui.more.add(i); ctx.refreshSheet(); });
    const row = h('div.ec-bill', { 'data-bill': String(i) }, top,
      h('div.ec-bill-sub', { text: `${billText(s, bl)} · ${mixBillLine(bl) || recipeLine(r)}` }),
      h('div.ec-bill-ctl', null, mode, minus, n, plus, pause, moreB));
    const mw = b.st === 'done' ? mixBillWhy(s, bl) : null, why = mw ? { text: mw } : billWhy(s, b, bl);   // v0.10.3 AUI: a mixture's own ingredients; v0.9.6: a bill that cannot start says what it waits for and where that comes from
    if (why) row.insertBefore(h('p.ec-note.ec-why', { role: 'status', 'data-why': 'bill', text: why.text }), row.lastChild);
    if (bl.recipe === SET_GEM) row.append(setGemPickers(s, bl, (ing) => send('edit', { i, ingredients: ing })));   // v0.8 GEM
    if (ui.more.has(i)) {
      const mk = (label, act, fn, dis) => { const x = h('button.ec-tchip', { type: 'button', 'data-act': act, text: label, disabled: !!dis }); onTap(x, fn); return x; };
      row.append(h('div.ec-bill-more', null,
        h('div.ec-bill-line', null, h('span', { text: t('billsui.skill', { minSkill: bl.minSkill }) }),
          mk('-', 'bill-skill-minus', () => send('edit', { i, minSkill: Math.max(0, bl.minSkill - 1) }), bl.minSkill <= 0),
          mk('+', 'bill-skill-plus', () => send('edit', { i, minSkill: Math.min(bl.maxSkill, bl.minSkill + 1) }), bl.minSkill >= bl.maxSkill)),
        // (999: from anywhere, the default of new bills; the steps go 10 ... 120, then anywhere)
        h('div.ec-bill-line', null, h('span', { text: bl.radius >= 999 ? t('billsui.fetchFromAnywhere') : t('billsui.fetchWithinTiles', { radius: bl.radius }) }),
          mk('-', 'bill-radius-minus', () => send('edit', { i, radius: bl.radius >= 999 ? 120 : Math.max(10, bl.radius - 10) }), bl.radius <= 10),
          mk('+', 'bill-radius-plus', () => send('edit', { i, radius: bl.radius >= 120 ? 999 : bl.radius + 10 }), bl.radius >= 999)),
        h('div.ec-bill-line', null, mk(t('billsui.moveUp'), 'bill-up', () => send('move', { i, to: i - 1 }), i === 0), mk(t('billsui.moveDown'), 'bill-down', () => send('move', { i, to: i + 1 }), i === b.bills.length - 1))));
    }
    el.append(row);
  });
  const recipes = al ? chemicals(s, benchRecipes(b)) : benchRecipes(b);   // v0.10.3 AUI: mixtures are not picked from the grid
  if (b.bills.length < 10 && recipes.length) {
    el.append(h('h3.ec-sub', { text: al ? t('alch.chemicals') : t('billsui.addABill') }));
    const grid = h('div.ec-grid');
    for (const r of recipes) {
      const sm = smartBill(b, r);
      const c = h('button.ec-card', { type: 'button', 'data-act': 'bill-add-' + r.id }, h('span.ec-card-ic', { html: icon('plus') }), h('span.ec-card-n', { text: r.name }),
        h('span.ec-card-sub', { text: sm.mode === 'until' ? t('billsui.until2', { n: sm.n }) : sm.mode === 'count' ? t('billsui.make', { n: sm.n }) : t('billsui.forever') }));
      onTap(c, () => send('add', sm, `${r.name}: ${sm.mode === 'until' ? 'until ' + sm.n : 'make ' + sm.n}.`));
      grid.append(c);
    }
    el.append(grid);
  }
}

// ---- v0.8 GEM (gems and magma; docs/FEATURES-v08.md F3) ----
// The Set a gem bill: "Set a gem: [Iron spear v] with [Best cut gem v]". Two 44 pt pickers (native selects, 16 px text so
// iOS does not zoom): the item kind (the kinds in the hold a gem can still go into, with how many; or Any) and the gem
// (Best cut gem, then each cut gem in the hold, most valuable first, with how many). A change edits the bill's
// ingredients ({ of, gem }), which the jeweller's job reads (js/game/work/givers/craft.js).
const SET_GEM = 'set_gem';
/** Item kinds in the hold a gem can still be set in: [[kind, count]] by name. */
export function setKinds(s) {
  const n = new Map();
  for (const it of s.items) if (it && !it.f && settable(it.k) && canSet(it)) n.set(it.k, (n.get(it.k) || 0) + 1);
  return [...n.entries()].sort((a, b) => ITEM(a[0]).localeCompare(ITEM(b[0])) || (a[0] < b[0] ? -1 : 1));
}
/** Cut gems in the hold by material, best first: [[mat, count, value]]. */
export function cutGems(s) {
  const n = new Map();
  for (const it of s.items) {
    if (!it || it.f || it.k !== 'cutgem' || !it.m) continue;   // (a gem of no stated stone: Best cut gem may take it)
    const e = n.get(it.m) || [it.m, 0, 0];
    e[1] += it.n; e[2] = Math.max(e[2], cutGemValue(it.m, it.q));
    n.set(it.m, e);
  }
  return [...n.values()].sort((a, b) => b[2] - a[2] || String(a[0]).localeCompare(String(b[0])));
}
const MAT = (m) => { const d = m ? def('material', m) : null; return d ? d.name : t('gem.anyGem'); };
function picker(act, label, opts, cur, onPick) {
  const sel = h('select.ec-gem-pick', { 'data-act': act, 'aria-label': label });
  for (const [v, text] of opts) { const o = h('option', { value: v, text }); if (v === cur) o.selected = true; sel.append(o); }
  sel.addEventListener('change', () => onPick(sel.value || null));
  return sel;
}
function setGemPickers(s, bl, edit) {
  const ing = bl.ingredients || {}, of = ing.of || '', gem = ing.gem || '';
  const kinds = setKinds(s), gems = cutGems(s);
  const kOpts = [['', t('gem.anyKind')], ...kinds.map(([k, n]) => [k, t('gem.kindN', { name: ITEM(k), n })])];
  if (of && !kinds.some(([k]) => k === of)) kOpts.push([of, t('gem.kindNone', { name: ITEM(of) })]);
  const gOpts = [['', t('gem.bestGem')], ...gems.map(([m, n]) => [m, t('gem.gemN', { name: MAT(m), n })])];
  if (gem && !gems.some(([m]) => m === gem)) gOpts.push([gem, t('gem.gemNone', { name: MAT(gem) })]);
  const kp = picker('bill-gem-kind', t('gem.kindLabel'), kOpts, of, (v) => edit({ of: v, gem: gem || null }));
  const gp = picker('bill-gem-gem', t('gem.gemLabel'), gOpts, gem, (v) => edit({ of: of || null, gem: v }));
  const box = h('div.ec-gem-set', null, h('span.ec-gem-l', { text: t('gem.setA') }), kp, h('span.ec-gem-l', { text: t('gem.with') }), gp);
  if (!kinds.length || !gems.length) box.append(h('p.ec-note.ec-gem-note', { text: !gems.length ? t('gem.noGems') : t('gem.noGoods') }));
  return box;
}
