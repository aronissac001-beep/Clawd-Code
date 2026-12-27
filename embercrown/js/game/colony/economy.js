// v0.9 ECO (trade and economy; owner ECO). Every rule runs only while flags.js ECON2 is on (tests and the debug URL
// ?econ2=1 use setEcon2); with it off nothing here is called, no record is made and every hold plays and hashes as before.
//
// 1. Prices that move. Each market (a visit's faction key: a realm role, 'c<n>' or a legacy faction) keeps a price index
//    per goods category (js/data/economy.js ECON2.cats: top-level item categories; a good's index is its root's). The index
//    is target + dev, clamped to idxMin..idxMax:
//      target = 100 + the season's swing + plenty / want from the visit's trader row (sells: plenty; buys but does not
//               make: want) and, for a realm caravan (caravans.js marketOf), its people's and biome's goods (plenty), what
//               its biome lacks (+lackPct) and war (+warPct on weapons, armour, medicine)
//      dev    = what trade did: every floodCoins coins of a category the hold sells to the market lowers it 1 (flooding),
//               every floodCoins bought from it raises it 1 (scarcity); clamped +-devMax; each dawn it drifts driftPct of
//               the way back to 0 (at least 1 point).
//    trade.js buyPrice / sellPrice multiply by the index (percent). The trade sheet shows the trend and "They want ...",
//    "They have plenty of ...".
// 2. Export goods. The Treasury marks item kinds "for export" (keep: units kept at home). When a caravan with a trade depot
//    is due (its visit starts its walk), each export kind it buys (and does not refuse) gets a bring row (have - keep), so
//    haulers carry it to the depot (work/tradedepot.js giver). Once per visit (visit.exb = 1), so the player can edit it.
// 3. Coin as items. Coins a caravan pays and coins the mint strikes are coin stacks on the ground (haulers take them to a
//    Treasury chest or a stockpile that takes coins) instead of the C4.4 coffer; paying still draws the coffer first, then
//    the stacks. The Treasury's "Move to the vault" turns coffer coins into stacks by a Treasury chest (econ op 'vault').
// 4. Auto-sell. With a limit (coins a visit, 0 off), each hour the hold sells crafted goods (ECON2.craftCats) to a visiting
//    trader that buys them, one kind an hour, up to the limit (visit.aus: coins sold so far); with a depot it first asks
//    haulers to bring them (visit.aub = 1) and sells what lies there. Never goods the trader's people refuse.
// 5. The treasury report: income and spending by season (trade in, trade out, struck, auto-sold) and the hold's net worth.
//
// Saved (plain JSON, lazily on first use): s.colony.econ = { v: 1, dev: [[fac, cat, dev]] (sorted, only non-zero),
//   exp: [[k, keep]] (sorted), auto: coins a visit, led: [[season, in, out, mint, auto]] (newest last, ECON2.seasonsKept) }.
// On a visit: exb, aub (1 once its export / auto-sell bring rows were set), aus (coins auto-sold). Determinism: no stream
// draws; markets, categories, kinds and stacks are scanned in sorted or id order.

import { ECON2 as FLAG } from '../core/flags.js';
import { ECON2 as E } from '../../data/economy.js';
import { registerApplier } from '../core/commands.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, START_HOUR, seasonOf } from '../core/time.js';
import { def } from './defs.js';
import { categoryOf, inStockpile, spawn } from '../work/items.js';
import { catChain } from '../work/stockpiles.js';
import { idx } from '../core/grid.js';
import { marketOf, PEOPLE_GOODS, BIOME_GOODS } from './caravans.js';
import { refusedBy } from './haggle.js';

let FORCE = null;
/** Tests and the debug URL: true / false force the rules on or off; null follows flags.js ECON2. */
export function setEcon2(on) { FORCE = on === null || on === undefined ? null : !!on; }
export const econ2On = () => (FORCE === null ? FLAG === true : FORCE);
try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('econ2') === '1') setEcon2(true); } catch (_) { /* no location */ }

const SEASON_T = DAYS_PER_SEASON * TICKS_PER_DAY, DAWN_T = START_HOUR * TICKS_PER_HOUR;
export const seasonIdx = (tick) => Math.floor(tick / SEASON_T);

/** The economy record, or null (never used). */
export const econOf = (s) => (s.colony && s.colony.econ && typeof s.colony.econ === 'object' ? s.colony.econ : null);
/** The economy record, made on first use. */
export function econRec(s) {
  let r = econOf(s);
  if (!r) r = s.colony.econ = { v: 1, dev: [], exp: [], auto: 0, led: [] };
  if (!Array.isArray(r.dev)) r.dev = [];
  if (!Array.isArray(r.exp)) r.exp = [];
  if (!Array.isArray(r.led)) r.led = [];
  if (!Number.isInteger(r.auto) || r.auto < 0) r.auto = 0;
  return r;
}

// ---- categories ----------------------------------------------------------------------------------------------------
const chainOf = (cat) => { try { return catChain(cat); } catch (_) { return []; } };
/** The market category of an item category (its root, when it is one of ECON2.cats), else null. */
export function rootCat(cat) { const ch = chainOf(cat); const r = ch.length ? ch[ch.length - 1] : null; return r && E.cats.includes(r) ? r : null; }
/** The market category of item kind k, else null (coins, corpses, chunks). */
export function rootOf(k) { let c; try { c = categoryOf(k); } catch (_) { return null; } return c ? rootCat(c) : null; }
const rootsOf = (cats) => { const out = new Set(); for (const c of cats || []) { const r = rootCat(c); if (r) out.add(r); } return out; };

// ---- prices ----------------------------------------------------------------------------------------------------------
const mkCache = new WeakMap();   // s.rt -> Map(visit id -> [day, market]) (a code cache: marketOf is a pure read)
function marketCached(s, v) {
  if (!v || !Number.isInteger(v.site) || !s.rt) return null;
  let m = mkCache.get(s.rt);
  if (!m) { m = new Map(); mkCache.set(s.rt, m); }
  const day = Math.floor(s.tick / TICKS_PER_DAY), e = m.get(v.id);
  if (e && e[0] === day) return e[1];
  let mk = null;
  try { mk = marketOf(s, v); } catch (_) { mk = null; }
  m.set(v.id, [day, mk]);
  return mk;
}
/** The target index (percent) of category `cat` for visit v (null: no visit, only the season counts). */
export function targetIdx(s, v, cat) {
  let p = 100;
  for (const [c, d] of E.season[seasonOf(s.tick)] || []) if (c === cat) p += d;
  const t = v ? def('trader', v.trader) : null;
  if (t) {
    const sells = rootsOf(t.sells);
    if (sells.has(cat)) p -= E.plentyPct;
    else if (rootsOf(t.buys).has(cat)) p += E.wantPct;
  }
  const mk = v ? marketCached(s, v) : null;
  if (mk) {
    const made = rootsOf([...(PEOPLE_GOODS[mk.people] || []), ...(BIOME_GOODS[mk.biome] || [])]);
    if (made.has(cat) && !(t && rootsOf(t.sells).has(cat))) p -= E.plentyPct;
    if ((E.biomeLack[mk.biome] || []).includes(cat)) p += E.lackPct;
    if (mk.war && E.warCats.includes(cat)) p += E.warPct;
  }
  return p;
}
const devRow = (r, fac, cat) => (r ? r.dev.find((x) => x[0] === fac && x[1] === cat) || null : null);
/** What trade has done to market fac's index of cat (0 when untouched). */
export const devOf = (s, fac, cat) => { const x = devRow(econOf(s), String(fac), cat); return x ? x[2] | 0 : 0; };
/** The price index (percent of the list price) of category cat at market fac for visit v. */
export function catIdx(s, v, fac, cat) {
  return Math.max(E.idxMin, Math.min(E.idxMax, targetIdx(s, v, cat) + devOf(s, fac, cat)));
}
/** The price index of item kind k (100 for goods outside the markets). */
export function priceIdx(s, v, fac, k) { const c = rootOf(k); return c ? catIdx(s, v, fac, c) : 100; }
/** trade.js: tenths of a coin `p` the hold pays (side 'buy', rounded up) or gets (side 'sell', down) at the index. */
export function econPrice(s, v, fac, k, p, side) {
  const i = priceIdx(s, v, fac, k);
  return side === 'buy' ? Math.ceil((p * i) / 100) : Math.floor((p * i) / 100);
}
/** The trend of k at the market: { idx, dir } (dir 1 dear, -1 cheap, 0 about the list price). */
export function trendOf(s, v, fac, k) {
  const i = priceIdx(s, v, fac, k);
  return { idx: i, dir: i >= 100 + E.showPct / 2 ? 1 : i <= 100 - E.showPct / 2 ? -1 : 0 };
}
/** What the market wants and has plenty of now: { wants: [cat], plenty: [cat], idx: [[cat, index]] } (ECON2.cats order). */
export function marketView(s, v, fac) {
  const wants = [], plenty = [], ix = [];
  for (const c of E.cats) {
    const i = catIdx(s, v, fac, c);
    ix.push([c, i]);
    if (i >= 100 + E.showPct) wants.push(c); else if (i <= 100 - E.showPct) plenty.push(c);
  }
  return { wants, plenty, idx: ix };
}
/** Move market fac's index of cat by d (clamped +-devMax; a zero row is dropped). */
function pushDev(r, fac, cat, d) {
  if (!d) return;
  let x = devRow(r, fac, cat);
  if (!x) { x = [fac, cat, 0]; r.dev.push(x); r.dev.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)); }
  x[2] = Math.max(-E.devMax, Math.min(E.devMax, (x[2] | 0) + d));
  if (!x[2]) r.dev.splice(r.dev.indexOf(x), 1);
}
/**
 * A trade went through (trade.js): sold / bought are [[k, coins]] at the prices paid. Selling floods the market (its
 * index falls), buying makes the good scarce there (it rises); paid / got go to the season's ledger.
 */
export function noteTrade(s, fac, sold, bought, got, paid, auto = false) {
  const r = econRec(s), f = String(fac), by = new Map();
  for (const [k, c] of sold || []) { const cat = rootOf(k); if (cat) by.set(cat, (by.get(cat) || 0) - c); }
  for (const [k, c] of bought || []) { const cat = rootOf(k); if (cat) by.set(cat, (by.get(cat) || 0) + c); }
  for (const cat of [...by.keys()].sort()) { const c = by.get(cat); pushDev(r, f, cat, Math.sign(c) * Math.floor(Math.abs(c) / E.floodCoins)); }
  if (got > 0) flow(s, auto ? 4 : 1, got);
  if (paid > 0) flow(s, 2, paid);
}
/** Add n to the season's ledger column col (1 in, 2 out, 3 struck, 4 auto-sold; auto-sold also counts as in). */
export function flow(s, col, n) {
  n = Math.floor(n);
  if (!(n > 0)) return;
  const r = econRec(s), q = seasonIdx(s.tick);
  let row = r.led.length ? r.led[r.led.length - 1] : null;
  if (!row || row[0] !== q) { row = [q, 0, 0, 0, 0]; r.led.push(row); if (r.led.length > E.seasonsKept) r.led.splice(0, r.led.length - E.seasonsKept); }
  row[col] += n;
  if (col === 4) row[1] += n;
}
/** Each dawn: every index drifts back toward its target. */
export function driftDay(s) {
  const r = econOf(s);
  if (!r || !r.dev.length) return;
  for (const x of r.dev) { const a = Math.abs(x[2]); x[2] -= Math.sign(x[2]) * Math.min(a, Math.max(1, Math.floor((a * E.driftPct) / 100))); }
  r.dev = r.dev.filter((x) => x[2] !== 0);
}

// ---- the hour: exports and auto-sell -------------------------------------------------------------------------------
let hooks = { visitFaction: null, stockCount: null, checkTrade: null, tradeCmd: null, sellPrice: null, treasuryOut: null, dropSpot: null };
const dealsIn = (t, k) => { let c; try { c = categoryOf(k); } catch (_) { return false; } return chainOf(c).some((x) => (t.buys || []).includes(x)); };
const live = (s, v) => s.tick < v.until && !(Number.isInteger(v.arr) && s.tick < v.arr);
/** The export rows of a visit with a depot (once): [k, null, have - keep] for each export kind it buys. */
function exportRows(s, r, v) {
  if (v.exb || !(v.depot >= 0) || s.tick >= v.until) return;
  v.exb = 1;
  const t = def('trader', v.trader);
  if (!t || !r.exp.length) return;
  const rows = Array.isArray(v.bring) ? v.bring : [];
  for (const [k, keep] of r.exp) {
    if (!dealsIn(t, k) || refusedBy(t, k) || rows.some((x) => x[0] === k)) continue;
    const n = Math.min(9999, (hooks.stockCount ? hooks.stockCount(s, { k }) : 0) - (keep | 0));
    if (n > 0) rows.push([k, null, n]);
  }
  if (rows.length) v.bring = rows;
}
/** Crafted kinds in the stockpiles a trader buys and does not refuse: [{ k, m, n }] (kind, material order). */
function craftedStock(s, t) {
  const tot = new Map();
  for (const it of s.items) {
    if (!it || it.f || it.k === 'coins' || it.name) continue;   // v0.9.4: a named piece is never sold off unasked
    const cat = rootOf(it.k);
    if (!cat || !E.craftCats.includes(cat) || !dealsIn(t, it.k) || refusedBy(t, it.k)) continue;
    if (!inStockpile(s, idx(it.x, it.y, it.z | 0))) continue;
    const key = it.k + '|' + (it.m || '') + '|' + (it.q | 0);   // v0.9.4: by quality, priced as such
    tot.set(key, (tot.get(key) || 0) + it.n);
  }
  return [...tot.keys()].sort().map((key) => { const [k, m, q] = key.split('|'); return { k, m: m || null, q: +q, n: tot.get(key) }; });
}
/** Crafted goods the hold has laid out on visit v's depot: [{ k, m, n }]. */
function craftedOnDepot(s, v, t) {
  const tot = new Map();
  for (const [id, n] of v.sale || []) {
    const it = s.items[id];
    if (!it || !it.f || it.name) continue;
    const cat = rootOf(it.k);
    if (!cat || !E.craftCats.includes(cat) || refusedBy(t, it.k)) continue;
    const key = it.k + '|' + (it.m || '') + '|' + (it.q | 0);   // v0.9.4: by quality, priced as such
    tot.set(key, (tot.get(key) || 0) + Math.min(n, it.n));
  }
  return [...tot.keys()].sort().map((key) => { const [k, m, q] = key.split('|'); return { k, m: m || null, q: +q, n: tot.get(key) }; });
}
/** One auto-sale to visit v (at most one kind an hour). */
function autoSell(s, r, v) {
  if (!(r.auto > 0) || !live(s, v) || !hooks.tradeCmd) return;
  const room = r.auto - (v.aus | 0);
  if (room <= 0) return;
  const t = def('trader', v.trader);
  if (!t) return;
  const fac = hooks.visitFaction(s, v), depot = v.depot >= 0;
  if (depot && !v.aub) {   // ask the haulers once: crafted goods worth up to the limit
    v.aub = 1;
    const rows = Array.isArray(v.bring) ? v.bring : [];
    let worth = 0;
    for (const g of craftedStock(s, t)) {
      if (worth >= room) break;
      if (rows.some((x) => x[0] === g.k && x[1] === g.m)) continue;
      const each = Math.max(1, Math.floor(hooks.sellPrice(s, t.id, g.k, 1, fac, v, g) / 10));
      const n = Math.max(1, Math.min(g.n, Math.ceil((room - worth) / each)));
      rows.push([g.k, g.m, n]); worth += n * each;
    }
    if (rows.length) v.bring = rows;
  }
  const goods = depot ? craftedOnDepot(s, v, t) : craftedStock(s, t);
  for (const g of goods) {
    const each = hooks.sellPrice(s, t.id, g.k, 1, fac, v, g);
    if (!(each >= 10)) continue;
    const n = Math.min(g.n, Math.floor((room * 10) / each), Math.floor((Math.max(0, v.coins | 0) * 10) / each));
    if (n <= 0) continue;
    const c = { t: 'trade', visitId: v.id, sell: [{ k: g.k, m: g.m, q: g.q, n }] };
    const chk = hooks.checkTrade(s, c);
    if (!chk || chk.why || (chk.refused && chk.refused.length) || chk.gift) continue;
    const res = hooks.tradeCmd(s, c, true);
    if (res && res.ok && !res.refused) { v.aus = (v.aus | 0) + (res.got | 0); return; }
  }
}
/** trade.js tradeSystem, hourly while ECON2 is on (only a hold with an economy record does anything). */
export function econHour(s, visits) {
  const r = econOf(s);
  if (!r) return;
  if (s.tick % TICKS_PER_DAY === DAWN_T) driftDay(s);
  for (const v of visits || []) { exportRows(s, r, v); autoSell(s, r, v); }
}

// ---- the treasury report -------------------------------------------------------------------------------------------
/** { seasons: [{ q, in, out, mint, auto, net }] (newest first), export: [[k, keep]], auto } (null-safe on no record). */
export function treasuryReport(s) {
  const r = econOf(s);
  const seasons = r ? r.led.slice().reverse().map((x) => ({ q: x[0], in: x[1], out: x[2], mint: x[3], auto: x[4], net: x[1] + x[3] - x[2] })) : [];
  return { seasons, export: r ? r.exp.map((x) => x.slice()) : [], auto: r ? r.auto : 0 };
}

// ---- the command ---------------------------------------------------------------------------------------------------
/** The econ command: { op: 'export', k, keep } (keep -1 drops the kind), { op: 'auto', n }, { op: 'vault', n }. */
export function econCmd(s, c) {
  if (!econ2On()) return { ok: false, reason: 'the treasury comes in a later version' };
  if (c.op === 'export') {
    if (!c.k || !def('item', c.k) || c.k === 'coins') return { ok: false, reason: 'unknown goods' };
    const r = econRec(s);
    r.exp = r.exp.filter((x) => x[0] !== c.k);
    if ((c.keep | 0) >= 0 && c.keep !== undefined) { r.exp.push([c.k, c.keep | 0]); r.exp.sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
    return { ok: true, n: r.exp.length };
  }
  if (c.op === 'auto') {
    const n = Math.max(0, Math.min(E.autoMax, c.n | 0));
    econRec(s).auto = n;
    return { ok: true, n };
  }
  if (c.op === 'vault') {
    const n = hooks.treasuryOut ? hooks.treasuryOut(s, 'vault', c.n | 0) : 0;
    if (!(n > 0)) return { ok: false, reason: 'the coffer is empty' };
    econRec(s);
    const [x, y, z] = vaultSpot(s);
    spawn(s, 'coins', null, 0, n, x, y, { z });
    return { ok: true, n };
  }
  return { ok: false, reason: 'unknown order' };
}
/** Where coins land: below the first finished Treasury chest, else trade.js dropSpot. */
export function vaultSpot(s) {
  for (const b of s.bld) if (b && b.st === 'done' && b.def === 'treasury') return [b.x, Math.min(s.h - 1, b.y + 1), b.z | 0];
  const d = hooks.dropSpot ? hooks.dropSpot(s) : [0, 0, 0];
  return [d[0], d[1], d[2] | 0];   // on the level of the trade post or the hold's centre: with level 0 the coins fell into the rock at the bottom
}
/** trade.js installTradeCommands: the command and the lookups (idempotent). */
export function installEconomy(h) {
  hooks = { ...hooks, ...h };
  registerApplier('econ', econCmd);
}
