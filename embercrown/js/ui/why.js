// Why work waits (v0.9.6 polish). UI only: reads state, never writes it.
// - needReason(s, f, n): a need { k, m? } | { cat } of n units that the hold cannot meet: "Waits for iron ore: 0 of 10 in
//   the hold. Mine for it, or buy it from a caravan." with where it comes from (a bench that makes it and whether that
//   bench has what it needs, a raw source, or a caravan).
// - billWhy(s, b, bl): the reason a bill of a finished bench cannot start (a missing ingredient), or null.
// - frameWhy(s, b): the reason a blueprint or frame waits (a material the hold does not have enough of), or null.
// - holdWaits(s): what the hold waits on, most telling first: blocked bills, waiting frames, benches with no bills, no
//   research chosen. (A field with no crop set grows hearthroot, grow.js DEFAULT_CROP: not a wait.) Used by the idle alert's reason and the Idle sheet.
// - foodCutOff(s): v0.9.9: hungry people with no food in reach while the hold has some (a flooded storeroom): who, how
//   much food, whether it lies under water, and where; the first row of holdWaits and the starving alert's reason.
// - openIdle(ctx): the Idle sheet the idle alert opens: who stands idle and what the hold waits on, each row a tap away.
// Words why.* (js/ui/strings-en.js). t-keys: why.*
import { def, all, structDef } from '../game/core/content.js';
import { categoryOf, matFits } from '../game/work/items.js';
import { needFilter, remaining, openNeeds, footprint } from '../game/work/construct.js';
import { colTile } from '../game/work/reserve.js';
import { compOf, passable } from '../game/world/terrain.js';
import { billWanted } from '../game/work/bills.js';
import { t } from './strings.js';
import { h } from './kit.js';
import { irow, empty, secHead } from './widgets.js';
import { oreWhyTail } from './ores.js';   // v0.9.8 ORE: where the ore a need comes from lies
import { colonistThumb } from './thumbs.js';   // v0.9.9: the idle list shows faces, as the People list does
import { foodFor } from '../game/people/needjobs.js';   // v0.9.9: food out of reach
import { NEED, NEED_MAX, mineralEater } from '../game/people/needs.js';
import { fluidAt, fluidWalk } from '../game/world/pass.js';
import { W, idx, zS } from '../game/core/grid.js';
import { levelText } from '../game/tools/levels.js';
import { scholarsIdle, scholarLine } from './techtree.js';   // v0.10 TREE

const ITEM = (k) => (def('item', k) || { name: k }).name;
const MAT = (m) => (def('material', m) || { name: m }).name;
const CAT = (c) => { const x = all('itemCat').find((q) => q.id === c); return x ? x.name : c; };
const lc = (x) => String(x).charAt(0).toLowerCase() + String(x).slice(1);
/** "iron ore", "iron ingots", "raw food", "wood". */
export function needName(f, count = 1) {
  if (f.cat) return lc(CAT(f.cat));
  const n = (count | 0) > 1 ? plural(f.k, lc(ITEM(f.k))) : lc(ITEM(f.k));
  return f.m && f.m !== f.k ? `${lc(MAT(f.m))} ${n}` : n;
}
/** v0.9.9: "unfired mugs" for more than one of a countable item (stacks of 25 or fewer: mugs, hides, gems, meals,
 *  tools); bulk goods (wood, ore, clay) and names already plural ("Iron ingots", "Berries") stay as they are. */
export function plural(k, name) {
  const d = def('item', k);
  if (!d || (d.stack | 0) > 25 || k === 'stone' || /s$/.test(name)) return name;
  if (/(sh|ch|x|z)$/.test(name)) return name + 'es';
  if (/[^aeiou]y$/.test(name)) return name.slice(0, -1) + 'ies';
  if (/fe$/.test(name)) return name.slice(0, -2) + 'ves';
  if (/lf$/.test(name)) return name.slice(0, -1) + 'ves';
  return name + 's';
}
const fits = (it, f) => (f.k ? it.k === f.k : categoryOf(it.k) === f.cat) && matFits(it, f.m);
/** Units of f anywhere in the hold, not forbidden (stockpiled or lying about: haulers fetch either). */
export function haveOf(s, f) {
  let n = 0;
  for (const it of s.items) if (it && !it.f && fits(it, f)) n += it.n | 0;
  return n;
}
const BENCH = (id) => (structDef(id) || { name: id }).name;
const builtBench = (s, ids) => s.bld.find((b) => b && b.st === 'done' && ids.includes(b.def)) || null;
/** Recipes whose product fits f (for a material: one whose input has that material). */
function makers(f) {
  return all('recipe').filter((r) => r.out && r.bench && r.out.some((o) => (f.k ? o.k === f.k : categoryOf(o.k) === f.cat))
    && (!f.m || r.in.some((x) => x.mat === f.m) || r.out.some((o) => o.m === f.m)));
}
const inFilter = (x) => (x.k ? { k: x.k, m: x.mat || undefined } : { cat: x.cat });
const RAW = Object.freeze({ ore: 'why.srcOre', stone: 'why.srcStone', wood: 'why.srcWood', rawfood: 'why.srcFood', fuel: 'why.srcFuel', gem: 'why.srcOre', roughgem: 'why.srcOre', carcass: 'why.srcHunt', clay: 'why.srcClay' });

/** Where f comes from, as a short sentence, looking one step back through the benches. */
export function sourceOf(s, f, depth = 0) {
  const key = f.cat || f.k;
  const cat = f.k ? categoryOf(f.k) : f.cat;
  if (RAW[key] || RAW[cat]) return t(RAW[key] || RAW[cat]);
  const rs = makers(f);
  if (rs.length) {
    const benches = [...new Set(rs.flatMap((r) => r.bench))];
    const b = builtBench(s, benches);
    if (!b) return t('why.srcBuild', { bench: BENCH(benches[0]) });
    const r = rs.find((x) => x.bench.includes(b.def)) || rs[0];
    if (depth === 0) {
      const miss = r.in.find((x) => haveOf(s, inFilter(x)) < x.n);
      if (miss) {
        const mf = inFilter(miss);
        return t('why.srcFromNone', { bench: BENCH(b.def), made: needName(f, 2), what: needName(mf, 2) }) + ' ' + sourceOf(s, mf, 1);
      }
    }
    const billed = s.bld.some((x) => x && x.st === 'done' && r.bench.includes(x.def) && (x.bills || []).some((bl) => !bl.paused && rs.some((q) => q.id === bl.recipe)));
    return billed ? t('why.srcBilled', { bench: BENCH(b.def) }) : t('why.srcAddBill', { bench: BENCH(b.def) });
  }
  return t('why.srcBuy');
}
/** Is f on its way: a bench for it planned, or one with a bill for it and what it takes (wood is chopped, not made)? */
export const onItsWay = (s, f) => makers(f).some((r) => s.bld.some((b) => b && r.bench.includes(b.def)
  && (b.st !== 'done' || (b.bills || []).some((bl) => !bl.paused && bl.recipe === r.id) && r.in.every((x) => x.k === 'wood' || haveOf(s, inFilter(x)) >= x.n))));
/** "Waits for iron ore: 0 of 10 in the hold. Mine for it, or buy it from a caravan." */
export function needReason(s, f, n, have = haveOf(s, f)) {
  return withOre(s, f, t('why.waits', { what: needName(f, n), have, n }) + ' ' + sourceOf(s, f));
}
/** v0.9.8 ORE: a need that comes from an ore the hold has none of and has not marked ends with where that ore lies. */
// v0.9.9: with that line the "(Mark > Prospect shows where)" hint goes (it read "Prospect" next to "Iron ore is known")
const withOre = (s, f, text) => { const w = oreWhyTail(s, f); return w ? text.replace(t('why.srcOre'), t('why.srcOreBuy')) + ' ' + w : text; };

/** Why a bill of a finished bench cannot start (an ingredient short), or null (it can, it is done, or it is paused). */
export function billWhy(s, b, bl) {
  if (!b || b.st !== 'done' || !bl || bl.paused) return null;
  try { if (!billWanted(s, bl)) return null; } catch (_) { return null; }
  const r = def('recipe', bl.recipe);
  if (!r || !Array.isArray(r.in)) return null;
  for (const x of r.in) {
    const f = inFilter(x), have = haveOf(s, f);
    if (have < x.n) return { f, n: x.n, have, text: needReason(s, f, x.n, have) };
  }
  return null;
}
/** Why a blueprint or frame waits for materials (the first material the hold has too little of), or null. */
export function frameWhy(s, b) {
  if (!b || (b.st !== 'bp' && b.st !== 'frame')) return null;
  for (const key of openNeeds(b)) {
    const f = needFilter(key, b), left = remaining(b, key), have = haveOf(s, f);
    if (have < left) return { f, n: left, have, text: withOre(s, f, t('why.needsMore', { n: left, what: needName(f, left), have }) + ' ' + sourceOf(s, f)) };
  }
  return null;
}
/** Can nobody get to a planned piece (the way in is shut, or there is none yet)? The builders pass it by. A wall light takes no tile: not judged. */
export function cutOff(s, b, comps = peopleComps(s)) {
  const own = footprint(s, b);
  if (!own.length || !comps.size) return false;
  for (const i of own) for (const j of [i, i + 1, i - 1, i + W, i - W]) if (passable(s, j, 0) && comps.has(compOf(s, j, 0))) return false;
  return true;
}
/** The connected parts of the map somebody stands in (counted once for a whole list of plans). */
export const peopleComps = (s) => new Set(s.col.filter((c) => c.hp && !c.hp.dead).map((c) => compOf(s, colTile(c), 0)));
const FOOD_CATS = new Set(['meals', 'rawfood', 'preserved']);
/**
 * v0.9.9: hungry people who cannot reach any food while the hold has some (a flood over the storeroom, a way cut off):
 * { cols, n (food units in the hold), wet (units under water too deep to wade), z (the level of the nearest such
 * stack), tile, text } or null. Mineral eaters are left out (their coal is another matter).
 */
export function foodCutOff(s, lead = null) {
  const lim = Math.floor((NEED_MAX || 10000) * 0.3);
  const cols = s.col.filter((c) => c.hp && !c.hp.dead && !c.hp.down && c.need && c.need[NEED.food] < lim && !mineralEater(c));
  if (!cols.length) return null;
  const stuck = cols.filter((c) => { try { return !foodFor(s, c); } catch (_) { return false; } });
  if (!stuck.length) return null;
  if (lead && stuck.includes(lead)) { stuck.splice(stuck.indexOf(lead), 1); stuck.unshift(lead); }   // the alert's starving one first
  let n = 0, wet = 0, at = null, wetAt = null;
  for (const it of s.items) {
    if (!it || it.f || !FOOD_CATS.has(categoryOf(it.k))) continue;
    const d = def('item', it.k);
    if (!d || !d.food || !(d.food.nutr > 0)) continue;
    n += it.n | 0;
    const i = idx(it.x, it.y, it.z | 0);
    if (fluidAt(s, i) && fluidWalk(fluidAt(s, i), 10) === 0) { wet += it.n | 0; if (!wetAt) wetAt = it; } else if (!at) at = it;
  }
  if (!n) return null;   // no food at all: the food alert says so
  const it = wetAt || at;
  const who = stuck.length === 1 ? stuck[0].name.split(' ')[0] : t('why.foodWho', { name: stuck[0].name.split(' ')[0], n: stuck.length - 1 });
  const text = wet ? t('why.foodWet', { who, n: wet, lvl: levelWord(s, it.z | 0) }) : t('why.foodFar', { who, n });
  return { cols: stuck, n, wet, z: it.z | 0, tile: [it.x, it.y, it.z | 0], text };
}
const levelWord = (s, z) => (z === zS ? t('why.surface') : levelText(z));

/** Benches whose work needs bills (not storage, light or furniture), finished, with none. */
const billBench = (b) => { const d = structDef(b.def); return !!(d && d.workbench && b.st === 'done' && !(b.bills || []).length && all('recipe').some((r) => r.bench && r.bench.includes(b.def))); };

/**
 * What the hold waits on: [{ kind: 'bill' | 'frame' | 'nobills' | 'research', b?, title, text }], blocked work first.
 * One row per building (its first blocked bill), at most `max`.
 */
export function holdWaits(s, max = 12) {
  const out = [];
  const seen = new Set();
  let fc = null;
  try { fc = foodCutOff(s); } catch (_) { fc = null; }
  if (fc) out.push({ kind: 'food', tile: fc.tile, wet: fc.wet > 0, title: t('why.foodTitle'), text: fc.text, short: t('why.shortFood') });
  for (const b of s.bld) {
    const w = b && frameWhy(s, b);
    if (w) out.push({ kind: 'frame', b, title: BENCH(b.def), text: w.text, short: needName(w.f, w.n), f: w.f });
  }
  const later = [];   // 'forever' bills wait for their input as a matter of course: listed after the rest
  for (const b of s.bld) {
    if (!b || !(b.bills || []).length || b.st !== 'done') continue;
    for (const bl of b.bills) {
      const w = billWhy(s, b, bl);
      if (!w) continue;
      const key = b.def + '|' + bl.recipe;
      if (seen.has(key)) break;
      seen.add(key);
      (bl.mode === 'forever' ? later : out).push({ kind: 'bill', b, title: `${BENCH(b.def)}: ${(def('recipe', bl.recipe) || { name: bl.recipe }).name}`, text: w.text, short: needName(w.f, w.n), f: w.f });
      break;
    }
  }
  out.push(...later);
  const idleBenches = s.bld.filter((b) => b && billBench(b));
  const names = [...new Set(idleBenches.map((b) => BENCH(b.def)))];
  if (names.length) out.push({ kind: 'nobills', b: idleBenches[0], title: t('why.noBillsTitle'), text: t('why.noBills', { list: names.join(', ') }), short: t('why.shortNoBills') });
  {   // a scholar with nothing to read is named, with how to get documents
    let sl = null;
    try { const v = scholarsIdle(s); sl = v.scholars.length && !v.docs ? scholarLine(s) : null; } catch (_) { sl = null; }
    if (sl) out.push({ kind: 'research', title: sl.title, text: sl.text, short: t('tree.shortDocs') });
  }
  return out.slice(0, max);
}

const isIdle = (c) => !c.hp.dead && !c.drafted && !c.hp.down && !c.breakState && (!c.job || c.job.type === 'idle');
/** Living colonists standing idle now. */
export const idleNow = (s) => s.col.filter(isIdle);
/** v0.9.9: the food row goes to the food; under water it opens the Water overlay and the Drain order. */
export function goFood(ctx, r) {
  const [x, y, z] = r.tile;
  ctx.closeSheet();
  if (ctx.setLevel) ctx.setLevel(z);
  ctx.centerOn((x + 0.5) * 32, (y + 0.5) * 32);
  if (r.wet) { if (ctx.overlays && ctx.overlays.set) ctx.overlays.set('water'); if (ctx.startTool) ctx.startTool({ kind: 'drain2' }); }
}
const ROW_IC = { food: 'hunger', bill: 'alert', frame: 'crate', nobills: 'hammer', research: 'book' };
/** The Idle sheet (the idle alert's tap). */
export function openIdle(ctx) {
  ctx.openSheet(t('why.idleTitle'), (el) => {
    const s = ctx.s, idle = idleNow(s);
    // what the player can do about it comes first: one tap arms the tool
    const steps = ctx.nextSteps();
    if (steps.length) {
      el.append(secHead('crown', t('ledger.nextSteps')));
      for (const st of steps) el.append(irow({ act: 'idle-step', ic: 'crown', tone: 'step', title: st.text, fn: () => { ctx.closeSheet(); ctx.runStep(st); } }));
    }
    el.append(secHead('pop', idle.length ? t('why.idleNow', { n: idle.length }) : t('why.idleNone')));
    let cut = null;
    try { cut = foodCutOff(s); } catch (_) { cut = null; }
    for (const c of idle) {
      el.append(irow({ act: 'idle-col', art: colonistThumb(c, 40, { s }) || undefined, ic: 'pop', title: c.name, sub: cut && cut.cols.includes(c) ? t('why.subNoFood') : undefined, fn: () => { ctx.closeSheet(); if (ctx.setLevel) ctx.setLevel(c.z | 0); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); } }));
    }
    el.append(secHead('alert', t('why.waitsHead')));
    let rows = [];
    try { rows = holdWaits(s); } catch (_) { rows = []; }
    if (!rows.length) { el.append(h('p.ec-note', { text: t('why.nothingWaits') })); return; }
    for (const r of rows) {
      const b = r.b;
      const fn = b ? () => { ctx.closeSheet(); if (ctx.setLevel) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 1) * 32, (b.y + 1) * 32); ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }); }
        : r.kind === 'research' ? () => ctx.openColony(t('hold.tab.research'))
        : r.kind === 'food' && r.tile ? () => goFood(ctx, r) : null;
      el.append(irow({ act: 'idle-wait-' + r.kind, ic: ROW_IC[r.kind] || 'alert', title: r.title, sub: r.text, fn }));
    }
  }, {});
}
