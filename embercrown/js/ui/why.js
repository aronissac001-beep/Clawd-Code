// Why work waits (v0.9.6 polish). UI only: reads state, never writes it.
// - needReason(s, f, n): a need { k, m? } | { cat } of n units that the hold cannot meet: "Waits for iron ore: 0 of 10 in
//   the hold. Mine for it, or buy it from a caravan." with where it comes from (a bench that makes it and whether that
//   bench has what it needs, a raw source, or a caravan).
// - billWhy(s, b, bl): the reason a bill of a finished bench cannot start (a missing ingredient), or null.
// - frameWhy(s, b): the reason a blueprint or frame waits (a material the hold does not have enough of), or null.
// - holdWaits(s): what the hold waits on, most telling first: blocked bills, waiting frames, benches with no bills, no
//   research chosen. (A field with no crop set grows hearthroot, grow.js DEFAULT_CROP: not a wait.) Used by the idle alert's reason and the Idle sheet.
// - openIdle(ctx): the Idle sheet the idle alert opens: who stands idle and what the hold waits on, each row a tap away.
// Words why.* (js/ui/strings-en.js). t-keys: why.*
import { def, all, structDef } from '../game/core/content.js';
import { categoryOf } from '../game/work/items.js';
import { needFilter, remaining, openNeeds } from '../game/work/construct.js';
import { billWanted } from '../game/work/bills.js';
import { t } from './strings.js';
import { h } from './kit.js';
import { irow, empty, secHead } from './widgets.js';
import { oreWhyTail } from './ores.js';   // v0.9.8 ORE: where the ore a need comes from lies

const ITEM = (k) => (def('item', k) || { name: k }).name;
const MAT = (m) => (def('material', m) || { name: m }).name;
const CAT = (c) => { const x = all('itemCat').find((q) => q.id === c); return x ? x.name : c; };
const lc = (x) => String(x).charAt(0).toLowerCase() + String(x).slice(1);
/** "iron ore", "iron ingots", "raw food", "wood". */
export function needName(f) {
  if (f.cat) return lc(CAT(f.cat));
  const n = lc(ITEM(f.k));
  return f.m ? `${lc(MAT(f.m))} ${n}` : n;
}
const fits = (it, f) => (f.k ? it.k === f.k : categoryOf(it.k) === f.cat) && (f.m === undefined || f.m === null || it.m === f.m);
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
        return t('why.srcFromNone', { bench: BENCH(b.def), made: needName(f), what: needName(mf) }) + ' ' + sourceOf(s, mf, 1);
      }
    }
    const billed = s.bld.some((x) => x && x.st === 'done' && r.bench.includes(x.def) && (x.bills || []).some((bl) => !bl.paused && rs.some((q) => q.id === bl.recipe)));
    return billed ? t('why.srcBilled', { bench: BENCH(b.def) }) : t('why.srcAddBill', { bench: BENCH(b.def) });
  }
  return t('why.srcBuy');
}
/** "Waits for iron ore: 0 of 10 in the hold. Mine for it, or buy it from a caravan." */
export function needReason(s, f, n, have = haveOf(s, f)) {
  return withOre(s, f, t('why.waits', { what: needName(f), have, n }) + ' ' + sourceOf(s, f));
}
/** v0.9.8 ORE: a need that comes from an ore the hold has none of and has not marked ends with where that ore lies. */
const withOre = (s, f, text) => { const w = oreWhyTail(s, f); return w ? text + ' ' + w : text; };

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
    if (have < left) return { f, n: left, have, text: withOre(s, f, t('why.needsMore', { n: left, what: needName(f), have }) + ' ' + sourceOf(s, f)) };
  }
  return null;
}
/** Benches whose work needs bills (not storage, light or furniture), finished, with none. */
const billBench = (b) => { const d = structDef(b.def); return !!(d && d.workbench && b.st === 'done' && !(b.bills || []).length && all('recipe').some((r) => r.bench && r.bench.includes(b.def))); };

/**
 * What the hold waits on: [{ kind: 'bill' | 'frame' | 'nobills' | 'research', b?, title, text }], blocked work first.
 * One row per building (its first blocked bill), at most `max`.
 */
export function holdWaits(s, max = 12) {
  const out = [];
  const seen = new Set();
  for (const b of s.bld) {
    const w = b && frameWhy(s, b);
    if (w) out.push({ kind: 'frame', b, title: BENCH(b.def), text: w.text, short: needName(w.f), f: w.f });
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
      (bl.mode === 'forever' ? later : out).push({ kind: 'bill', b, title: `${BENCH(b.def)}: ${(def('recipe', bl.recipe) || { name: bl.recipe }).name}`, text: w.text, short: needName(w.f), f: w.f });
      break;
    }
  }
  out.push(...later);
  const idleBenches = s.bld.filter((b) => b && billBench(b));
  const names = [...new Set(idleBenches.map((b) => BENCH(b.def)))];
  if (names.length) out.push({ kind: 'nobills', b: idleBenches[0], title: t('why.noBillsTitle'), text: t('why.noBills', { list: names.join(', ') }), short: t('why.shortNoBills') });
  const R = s.colony && s.colony.research;
  if (R && !R.cur && s.bld.some((b) => b && b.st === 'done' && b.def === 'study')) out.push({ kind: 'research', title: t('why.researchTitle'), text: t('why.research'), short: t('why.shortResearch') });
  return out.slice(0, max);
}

const isIdle = (c) => !c.hp.dead && !c.drafted && !c.hp.down && !c.breakState && (!c.job || c.job.type === 'idle');
/** Living colonists standing idle now. */
export const idleNow = (s) => s.col.filter(isIdle);
const ROW_IC = { bill: 'alert', frame: 'crate', nobills: 'hammer', research: 'book' };
/** The Idle sheet (the idle alert's tap). */
export function openIdle(ctx) {
  ctx.openSheet(t('why.idleTitle'), (el) => {
    const s = ctx.s, idle = idleNow(s);
    el.append(h('p.ec-note', { text: t('why.idleHelp') }));
    el.append(secHead('pop', idle.length ? t('why.idleNow', { n: idle.length }) : t('why.idleNone')));
    for (const c of idle) {
      el.append(irow({ act: 'idle-col', ic: 'pop', title: c.name, fn: () => { ctx.closeSheet(); if (ctx.setLevel) ctx.setLevel(c.z | 0); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); } }));
    }
    el.append(secHead('alert', t('why.waitsHead')));
    let rows = [];
    try { rows = holdWaits(s); } catch (_) { rows = []; }
    if (!rows.length) { el.append(empty('check', t('why.idleNone'), t('why.nothingWaits'))); return; }
    for (const r of rows) {
      const b = r.b;
      const fn = b ? () => { ctx.closeSheet(); if (ctx.setLevel) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 1) * 32, (b.y + 1) * 32); ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }); }
        : r.kind === 'research' ? () => ctx.openColony(t('hold.tab.research')) : null;
      el.append(irow({ act: 'idle-wait-' + r.kind, ic: ROW_IC[r.kind] || 'alert', title: r.title, sub: r.text, fn }));
    }
  }, {});
}
