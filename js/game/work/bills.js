// Bills and crafting (doc 5.7, D8; owner E).
//
// A workbench holds up to 10 bills (schema newBill): { recipe, mode: 'count' | 'until' | 'forever',
// n, paused, ingredients ({ mats } subset or null), minSkill, maxSkill, radius, store, quality,
// perCol? (until n per colonist), bp? (made for a furniture blueprint, D8) }. Bills run top to
// bottom: the first bill the colonist may work, whose ingredients are in reach, is worked.
//   'count' n: make n more (n counts down; a bp bill is removed at 0).
//   'until' n: while colony stock (5.5: non-forbidden, in stockpiles) of the product is below n
//              (n x colonists for perCol bills). A thing made one at a time counts wherever it stands unused (piecesOf).
//   'forever': always.
// Smart defaults (autoBills on the bench def) are added by A's addBuilding when the bench is planned:
// Stage 1b's Campfire "Simple meal, until 2 per living colonist" and Bloomery "Smelt iron while ore is
// stocked (the bill waits for ingredients), until 60 iron ingots" (untilProduct counts the material).
// Auto-bills for furniture (D8): a furniture blueprint whose item is not in stock gets a 'count'
// bill at the nearest capable finished bench, ahead of its standing bills; the bills follow demand (blueprints placed, removed,
// benches finished) and are trimmed when the stock covers it.
//
// The craft job: claim the bench and the ingredient units, fetch each ingredient stack (the crafter
// carries a bill's ingredients regardless of mass; bundles of another kind are stowed in job.held),
// walk to the bench, work, then the products appear at the crafter's tile (quality rolled when the
// recipe has quality; the material copied from ingredient matFrom).

import { addonOpen, needsNoFuel, extraQualityRolls, benchHasRule } from './addons.js';
import { talentOut, talentQuality } from '../people/talents.js';
import { idx, tx, ty } from '../core/grid.js';
import { BUS } from '../core/bus.js';
import { emit } from '../core/events.js';
import { bldById } from '../core/state.js';
import { newBill } from '../core/schema.js';
import { def, all, structDef } from '../core/content.js';
import { TICKS_PER_MIN, TICKS_PER_HOUR } from '../core/time.js';
import { RUN, NEXT, END, T, makeJob, registerToil, keyBld, keyItem, myClaim, workHooks } from './jobs.js';
import { categoryOf, stackLimit, freeCount, spawn, totalsMat, forEachItem } from './items.js';
import { colTile } from './reserve.js';
import { footprint } from '../world/pass.js';
import { standSpot, reachableFrom } from './windex.js';
import { rollQuality, skillLevel } from './quality.js';
import { stepUp } from '../people/effects.js';   // v0.11.2
import { benchMess, FILTH } from './filth.js';
import { didDeed } from '../people/coldeeds.js';
/** C4.4: trade.js sets mint(s, n) -> bool (struck coins into the coffer); a hook, since importing trade.js here makes an import cycle. */
export const BILL_HOOKS = { mint: null, speed: null, mix: null };   // mix: colony/alchemy.js, a bill that names a mixture; speed: toils.js cityWorkSpeed (no import: toils -> citytype -> trade -> bills cycle)
/** The city type's work bonus on a bench or quarry toil; sp unchanged until toils.js registers it. */
export const cityWorkSpeed = (s, toil, sp) => (BILL_HOOKS.speed ? BILL_HOOKS.speed(s, toil, sp) : sp);

export const MAX_BILLS = 10;

/** The recipe def of a bill, or null. */
export const recipeOf = (bill) => def('recipe', bill.recipe);
// v0.10.3 MIX: a bill of a mixture is its delivery's recipe with ingredients = { mix: key }. What goes in, what counts as
// stock and what comes out follow the mixture (BILL_HOOKS.mix); every other bill reads its recipe's own rows.
/** The mixture a bill makes, or null. */
export const billMix = (bill) => (bill && bill.ingredients && typeof bill.ingredients.mix === 'string' ? bill.ingredients.mix : null);
const rowsOf = (r, mix) => (mix && BILL_HOOKS.mix ? BILL_HOOKS.mix.inputs(r, mix) : r.in || []);
/** What one run of a bill takes: rows { k | cat, n, mat?, or?: [rows that do as well] }. */
export const billInputs = (bill, r = recipeOf(bill)) => (r ? rowsOf(r, billMix(bill)) : []);
const living = (s) => { let n = 0; for (const c of s.col) if (!c.hp.dead) n++; return n; };
/** Target count of an 'until' bill (perCol: n per living colonist). */
export const untilTarget = (s, bill) => (bill.perCol ? bill.n * Math.max(1, living(s)) : bill.n);
/**
 * The product an 'until' bill counts: { k, m }. m is the product's material when the recipe fixes it
 * (an ingredient with a set material copied by matFrom: "Smelt iron until 60" counts iron ingots only).
 */
export function untilProduct(r) {
  const o = r && r.out && r.out[0];
  if (!o || r.mix) return null;   // v0.10.3 MIX: what it makes is the bill's to say
  const src = o.matFrom !== undefined && r.in ? r.in[o.matFrom] : null;
  return { k: o.k, m: (src && src.mat) || o.mat || null };
}
/** Colony stock an 'until' bill compares with its target. */
export function untilStock(s, bill) {
  const p = billProduct(bill);
  return !p ? 0 : (def('item', p.k) || {}).stack === 1 ? piecesOf(s, p.k, p.m) : totalsMat(s, p.k, p.m);
}
/**
 * v0.11 ARC: things made one at a time (furniture, art, arms) count wherever they stand unused, or are being carried to a store
 * or a plan. Only what lay in a stockpile counted before, so a hold with no room left for them made 'keep 2 end tables' for ever.
 */
function piecesOf(s, k, m) {
  const a = s.rt.idx.items[k], own = (x) => !!x && x.k === k && !x.f && (m === null || m === undefined || x.m === m);
  let n = 0;
  if (a) for (let j = 0; j < a.length; j++) { const it = s.items[a[j]]; if (own(it)) n += it.n; }
  for (const c of s.col) if (c.job && own(c.job.carry)) n += c.job.carry.n;
  return n;
}
/** untilProduct of a bill: a mixture's counts only stacks of that mixture. */
export function billProduct(bill) { const r = recipeOf(bill), mix = r && r.mix ? billMix(bill) : null; return mix ? { k: r.out[0].k, m: mix } : untilProduct(r); }

let recipeGate = null;
/** K plugs in the research gate (Stage 2): fn(s, recipe) -> true when the recipe may be worked; null clears it. */
export function setRecipeGate(fn) { recipeGate = fn || null; }
/** Is the bill wanted now (mode and pause), ignoring who works it and ingredients? */
export function billWanted(s, bill) {
  const r = recipeOf(bill);
  if (!r || bill.paused || bill.batch) return false;
  if (recipeGate && !recipeGate(s, r)) return false;
  if (r.mix && !(BILL_HOOKS.mix && BILL_HOOKS.mix.ok(s, r, billMix(bill)))) return false;   // v0.10.3 MIX
  if (bill.mode === 'count') return bill.n > 0;
  if (bill.mode === 'until') return !!billProduct(bill) && untilStock(s, bill) < untilTarget(s, bill);
  return true;
}
/** May colonist col work this bill (skill range)? */
export function billSkillOk(col, bill) {
  const r = recipeOf(bill);
  if (!r) return false;
  const lvl = r.skill ? skillLevel(col, r.skill) : 0;
  return lvl >= Math.max(bill.minSkill | 0, r.minSkill | 0) && lvl <= (bill.maxSkill ?? 20);
}

/**
 * Ingredient stacks for one run of a recipe, nearest to the bench first, within the bill radius,
 * free for col and in col's component: [[stackId, n] per stack] per ingredient, or null.
 */
export function gatherIngredients(s, col, bench, bill) {
  const r = recipeOf(bill);
  if (!r) return null;
  // (new bills fetch from anywhere, radius 999; X 2.7: at the old default of 30 the ore mined 32 tiles
  // from the bloomery was never smelted and a hold went 100 days without an ingot)
  const R = bill.radius | 0 || 999;
  const bx = bench.x, by = bench.y;
  const mats = bill.ingredients && bill.ingredients.mats && bill.ingredients.mats.length ? bill.ingredients.mats : null;
  const used = new Map();
  const out = [];
  const noFuel = needsNoFuel(s, bench);   // Z2: a bench beside an ember forge burns no fuel
  const pick = (ing) => {
    const bucket = ing.k ? s.rt.idx.items[ing.k] : s.rt.idx.items['@' + ing.cat];
    if (!bucket) return null;
    const cands = [];
    for (const id of bucket) {
      const it = s.items[id];
      if (it.f) continue;
      if (ing.mat && it.m !== ing.mat) continue;
      if (mats && !mats.includes(it.m)) continue;
      const dx = it.x - bx, dy = it.y - by, d = dx * dx + dy * dy;
      if (d > R * R) continue;
      const free = freeCount(s, id, col.id) - (used.get(id) || 0);
      if (free <= 0 || !reachableFrom(s, col, idx(it.x, it.y, it.z | 0))) continue;
      cands.push([d, id, free]);
    }
    cands.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    let need = ing.n | 0;
    const picks = [];
    for (const [, id, free] of cands) {
      if (need <= 0) break;
      const n = Math.min(need, free);
      picks.push([id, n]); need -= n;
    }
    if (need > 0) return null;
    for (const [id, n] of picks) used.set(id, (used.get(id) || 0) + n);
    return picks;
  };
  for (const ing of billInputs(bill, r)) {
    if (noFuel && ing.cat === 'fuel') { out.push([]); continue; }
    let picks = pick(ing);
    for (const o of (!picks && ing.or) || []) if ((picks = pick(o))) break;   // v0.10.3 MIX: a glass vial does as well as a jar
    if (!picks) return null;
    out.push(picks);
  }
  return out;
}

/** Could colonist col work some bill of bench b now, ingredients aside? (workableBill's first tests; false: it is null) */
export function billMaybe(s, col, b) {
  for (const bill of b.bills) if (billWanted(s, bill) && billSkillOk(col, bill) && addonOpen(s, b, recipeOf(bill))) return true;
  return false;
}
/** The first bill of bench b colonist col can work now, with its ingredients: { bi, picks } or null. */
export function workableBill(s, col, b) {
  for (let bi = 0; bi < b.bills.length; bi++) {
    const bill = b.bills[bi];
    if (!billWanted(s, bill) || !billSkillOk(col, bill) || !addonOpen(s, b, recipeOf(bill))) continue;   // Z2: add-on recipes
    if (BILL_HOOKS.held && BILL_HOOKS.held(s, b, bi)) continue;   // v0.10.3 SAFE: beds before end tables when the wood is short (needfirst.js)
    const picks = gatherIngredients(s, col, b, bill);
    if (picks) return { bi, picks };
  }
  return null;
}

/** v0.12.3: beside a cutting yard rough stone within CUT_R tiles of the bench is cut where it lies, and its blocks stay there. */
export const CUT_R = 6;
function cutsInPlace(s, b, picks) {
  const list = picks.flat();
  if (!list.length || !benchHasRule(s, b, 'cutInPlace')) return false;
  return list.every(([id]) => { const it = s.items[id]; return it.k === 'stone' && (it.z | 0) === (b.z | 0) && Math.max(Math.abs(it.x - b.x), Math.abs(it.y - b.y)) <= CUT_R; });
}
/** The craft job for bench b, bill bi, with ingredient picks. */
export function craftJob(s, col, b, bi, picks) {
  const bill = b.bills[bi], r = recipeOf(bill);
  const st = standSpot(s, col, footprint(s, b));
  if (st.i < 0) return null;
  const toils = [], claims = [[keyBld(b.id), 0]];
  let first = true;
  for (const list of picks) {
    for (const [id, n] of list) {
      const it = s.items[id];
      if (!first) toils.push({ t: 'stow' });
      first = false;
      toils.push(T.goto(idx(it.x, it.y, it.z | 0)), T.pickup(id, n));
      claims.push([keyItem(id), n]);
    }
  }
  const work = Math.max(1, (r.work | 0)) * TICKS_PER_MIN;
  const mix = r.mix ? billMix(bill) : null;
  if (!cutsInPlace(s, b, picks)) toils.push(T.goto(st.i));
  toils.push({ t: 'craft', b: b.id, n: work, sk: r.skill || null, rec: r.id, bi, ...(mix ? { mix } : {}) });
  // merge claims on the same stack (beginJob needs distinct keys)
  const merged = [];
  for (const c of claims) { const m = merged.find((x) => x[0] === c[0]); if (m) m[1] += c[1]; else merged.push(c.slice()); }
  return { job: makeJob('craft', keyBld(b.id), toils), claims: merged };
}

// ---- Toils ---------------------------------------------------------------------------------------------
registerToil('stow', (s, col, job) => {
  if (job.carry) { (job.held || (job.held = [])).push(job.carry); job.carry = null; }
  return NEXT;
});

/** Bundles a craft job holds, matched to recipe ingredients: per ingredient, the material of the first bundle. */
function ingredientMats(r, bundles) {
  return (r.in || []).map((ing) => {
    const b = bundles.find((x) => (ing.k ? x.k === ing.k : categoryOf(x.k) === ing.cat));
    return b ? b.m : null;
  });
}

registerToil('craft', (s, col, job, toil) => {
  const b = bldById(s, toil.b);
  if (!b || b.st !== 'done') return END.TARGET_GONE;
  if (myClaim(s, keyBld(b.id), col.id) < 0) return 'lostClaim';
  const h = workHooks();
  const sp = cityWorkSpeed(s, toil, h.speed(s, col, toil) | 0);
  if (sp > 0) job.work += sp;
  if (toil.sk && h.xp) h.xp(s, col, toil.sk, 1);
  if (job.work < toil.n * 100) return RUN;
  const r = def('recipe', toil.rec);
  if (!r) return 'noRecipe';
  const bundles = [...(job.held || []), ...(job.carry ? [job.carry] : [])];
  // check the ingredients are all here
  const mix = toil.mix || null;   // v0.10.3 MIX
  const here = (ing) => { let have = 0; for (const x of bundles) if ((ing.k ? x.k === ing.k : categoryOf(x.k) === ing.cat) && (!mix || !ing.mat || x.m === ing.mat)) have += x.n; return have >= (ing.n | 0); };
  for (const ing of rowsOf(r, mix)) if (!here(ing) && !(ing.or || []).some(here)) return 'missingIngredients';
  const mats = ingredientMats(r, bundles);
  job.carry = null; job.held = null;   // consumed
  const ci = colTile(col), x = tx(ci), y = ty(ci);
  if (r.waitH) {
    // an unattended batch (cask, smokehouse, tannery, charcoal kiln): it sits on its bill until ready
    let bill = b.bills[toil.bi];
    if (!bill || bill.recipe !== r.id) bill = b.bills.find((x) => x.recipe === r.id) || null;
    if (!bill) return 'billGone';
    bill.batch = { until: s.tick + r.waitH * TICKS_PER_HOUR, mats, maker: col.id };
    if (bill.mode === 'count') bill.n = Math.max(0, (bill.n | 0) - 1);
    for (const fn of BUS.billsChanged) fn(s, b);
    return NEXT;
  }
  const drop = mix ? !!BILL_HOOKS.mix && BILL_HOOKS.mix.done(s, r, mix, col, b, x, y, bundles) : (spawnProducts(s, r, mats, col, b, x, y), false);
  // a piece of masonwork or of art (3.1 Stone Carver, Chronicler): one per finished bill, whatever it made
  if (col && r.skill === 'masonry') didDeed(s, col, 'masonwork');
  else if (col && r.skill === 'art') didDeed(s, col, 'artworks');
  // bill bookkeeping: the bill at its index if it is still that recipe, else the first bill of it
  let bill = b.bills[toil.bi];
  const same = (x) => !!x && x.recipe === r.id && (!mix || billMix(x) === mix);
  if (!same(bill)) bill = b.bills.find(same) || null;
  if (bill && drop) {   // v0.10.3 MIX: it came to nothing, and the bench does not try it twice
    b.bills.splice(b.bills.indexOf(bill), 1);
    for (const fn of BUS.billsChanged) fn(s, b);
  } else if (bill && bill.mode === 'count') {
    bill.n = Math.max(0, (bill.n | 0) - 1);
    if (bill.n === 0 && bill.bp) b.bills.splice(b.bills.indexOf(bill), 1);
    for (const fn of BUS.billsChanged) fn(s, b);
  }
  return NEXT;
});

/** A recipe's products at (x, y): unique items one by one with a quality roll, the rest as one stack each. */
function spawnProducts(s, r, mats, col, b, x, y) {
  // cooks spill and butchers bleed (filth.js; Stage 2 only)
  const wt = ((structDef(b.def) || {}).workbench || {}).workType;
  if (r.id === 'butcher') benchMess(s, b, 2, 100, 11); else if (wt === 'cook') benchMess(s, b, 1, FILTH.cookPct, 7);
  const set = r.addon === 'matched_sets' ? [] : null;   // v0.12.3: a matched set, every piece as good as the best of them
  for (const o of r.out || []) {
    const m = o.matFrom !== undefined ? mats[o.matFrom] ?? null : o.mat || null;
    const unique = stackLimit(o.k) === 1;
    if (unique) {
      for (let k = 0; k < (o.n | 0); k++) {
        let q = r.quality && col ? rollQuality(s, r.skill ? skillLevel(col, r.skill) : 0, b.lvl | 0 || 1) : 1;
        if (r.quality && col) for (let e = extraQualityRolls(s, b); e > 0; e--) q = Math.max(q, rollQuality(s, r.skill ? skillLevel(col, r.skill) : 0, b.lvl | 0 || 1));   // Z2: the ember forge
        if (r.quality && col && categoryOf(o.k) === 'weapons' && benchHasRule(s, b, 'temper')) q = Math.max(q, rollQuality(s, r.skill ? skillLevel(col, r.skill) : 0, b.lvl | 0 || 1));   // v0.12.3: a quench trough
        if (r.quality && r.skill && col) q = talentQuality(s, col, r.skill, q, () => rollQuality(s, skillLevel(col, r.skill), b.lvl | 0 || 1));   // v0.11.2
        if (r.quality && r.skill && col) q = stepUp(s, col, r.skill, q);   // v0.11.2: a Craftmaster, a Great Anvil
        if (set) { set.push([o.k, m, q]); continue; }
        const id = spawn(s, o.k, m, q, 1, x, y, { maker: col ? col.id : null, z: b.z | 0 });
        emit(s, 'crafted', { itemId: id, k: o.k, q, colId: col ? col.id : null });
        if (q >= 4 && col) emit(s, 'masterwork', { itemId: id, colId: col.id });
      }
    } else {
      if (o.k === 'coins' && BILL_HOOKS.mint && BILL_HOOKS.mint(s, o.n | 0)) { emit(s, 'crafted', { itemId: null, k: o.k, q: 0, colId: col ? col.id : null }); continue; } // C4.4: struck coins go to the coffer (only once a treasury exists)
      const more = r.waitH && categoryOf(o.k) === 'drink' && benchHasRule(s, b, 'cellarAgeing') ? Math.floor((o.n | 0) / 3) : 0;   // v0.12.3: a cask cellar
      const id = spawn(s, o.k, m, 0, talentOut(s, col, r, o.k, (o.n | 0) + more), x, y, { z: b.z | 0 });   // v0.11.2: talents
      emit(s, 'crafted', { itemId: id, k: o.k, q: 0, colId: col ? col.id : null });
      if (r.id === 'butcher' && col) emit(s, 'butchered', { colId: col.id, k: o.k });
    }
  }
  if (!set || !set.length) return;
  const q = Math.max(...set.map((p) => p[2])), who = col ? col.id : null;
  set.forEach(([k, m], j) => {
    const id = spawn(s, k, m, q, 1, x, y, { maker: who, z: b.z | 0 });
    emit(s, 'crafted', { itemId: id, k, q, colId: who });
    if (j === 0 && q >= 4 && col) emit(s, 'masterwork', { itemId: id, colId: who });   // the bed or the table takes the name
  });
}

// ---- Unattended batches (recipe waitH; Stage 2) -------------------------------------------------------
/** Does a bench hold a loaded batch (it cannot be worked until the batch comes out)? */
export const batchLoaded = (b) => !!b.bills && b.bills.some((bl) => !!bl.batch);
/** The 'batches' system (slot 'jobs', every 60 ticks): ready batches come out beside their bench. */
export function batchSystem(s) {
  if (s.tick % 60 !== 0) return;
  for (const id of s.rt.idx.bills) {
    const b = bldById(s, id);
    if (!b || !b.bills) continue;
    for (const bl of b.bills) {
      if (!bl.batch || s.tick < bl.batch.until) continue;
      const r = recipeOf(bl), mats = bl.batch.mats || [];
      const maker = bl.batch.maker;
      bl.batch = null;
      if (!r) continue;
      let c = null;
      for (const x of s.col) if (x.id === maker) { c = x; break; }
      spawnProducts(s, r, mats, c, b, b.x, b.y);
    }
  }
}

// ---- Auto-bills for furniture blueprints (D8) ---------------------------------------------------------
// (v0.12.3: a set of furniture never answers a plan for one piece)
const recipesFor = (k) => all('recipe').filter((r) => r.out && r.out.length === 1 && r.out[0].k === k);
/** Furniture item kind a building def needs (its `item`, or its id when an item of that id exists). */
const furnitureItem = (d) => (d && d.kind === 'furniture' ? (def('item', d.item || d.id) ? d.item || d.id : null) : null);

/**
 * Make the 'bp' bills match the furniture blueprints that have no item in stock: per item kind,
 * open blueprints minus non-forbidden units on the map = what the bp bills should still make.
 */
export function syncFurnitureBills(s) {
  const demand = new Map(), first = new Map();
  for (const b of s.bld) {
    if (!b || b.st === 'done') continue;
    const k = furnitureItem(structDef(b.def));
    if (!k || (b.got && b.got[k] > 0)) continue;
    demand.set(k, (demand.get(k) || 0) + 1);
    if (!first.has(k)) first.set(k, b);
  }
  const stock = new Map();
  forEachItem(s, (it) => { if (!it.f && demand.has(it.k)) stock.set(it.k, (stock.get(it.k) || 0) + it.n); });
  // every kind that has bp bills or demand, in sorted order
  const kinds = new Set(demand.keys());
  for (const b of s.bld) if (b && b.bills) for (const bl of b.bills) if (bl.bp) { const r = recipeOf(bl); if (r && r.out[0]) kinds.add(r.out[0].k); }
  for (const k of [...kinds].sort()) {
    const want = Math.max(0, (demand.get(k) || 0) - (stock.get(k) || 0));
    const rs = recipesFor(k);
    const bills = [];
    for (const b of s.bld) if (b && b.st === 'done' && b.bills) for (const bl of b.bills) if (bl.bp && rs.some((r) => r.id === bl.recipe)) bills.push([b, bl]);
    let have = bills.reduce((a, [, bl]) => a + (bl.n | 0), 0);
    // too many: trim from the last
    for (let j = bills.length - 1; j >= 0 && have > want; j--) {
      const [b, bl] = bills[j];
      const cut = Math.min(bl.n | 0, have - want);
      bl.n -= cut; have -= cut;
      if (bl.n <= 0) b.bills.splice(b.bills.indexOf(bl), 1);
      for (const fn of BUS.billsChanged) fn(s, b);
    }
    if (have >= want) continue;
    // too few: the nearest finished bench that makes it (to the first blueprint), ties by id
    const ref = first.get(k);
    let best = null, bd = Infinity, brec = null;
    for (const b of s.bld) {
      if (!b || b.st !== 'done') continue;
      const d = structDef(b.def);
      if (!d || !d.workbench) continue;
      const r = rs.find((x) => !x.bench || x.bench.includes(b.def));
      if (!r) continue;
      const dd = ref ? (b.x - ref.x) * (b.x - ref.x) + (b.y - ref.y) * (b.y - ref.y) : b.id;
      if (dd < bd) { bd = dd; best = b; brec = r; }
    }
    if (!best) continue;
    const ex = best.bills.find((bl) => bl.bp && bl.recipe === brec.id);
    if (ex) ex.n += want - have;
    else if (best.bills.length < MAX_BILLS) {
      // a blueprint waits on it: ahead of the bench's standing bills (after earlier blueprint bills),
      // so a stamped bedroom's bed is not stuck behind 'Cut blocks until 100'
      let at = 0;
      while (at < best.bills.length && best.bills[at].bp) at++;
      best.bills.splice(at, 0, newBill(brec.id, { mode: 'count', n: want - have, bp: true }));
    }
    else continue;
    for (const fn of BUS.billsChanged) fn(s, best);
  }
}
function onPlaced(s, b) { if (b.st !== 'done' && furnitureItem(structDef(b.def))) syncFurnitureBills(s); }
function onRemoved(s, b) { if (b.st !== 'done' && furnitureItem(structDef(b.def))) syncFurnitureBills(s); }
function onBuilt(s, b) { const d = structDef(b.def); if (d && (d.workbench || furnitureItem(d))) syncFurnitureBills(s); }

/** Register the D8 hooks (idempotent; after resetBus). */
export function installBills() {
  const add = (list, fn) => { if (!list.includes(fn)) list.push(fn); };
  add(BUS.placed, onPlaced);
  add(BUS.removed, onRemoved);
  add(BUS.built, onBuilt);
}
