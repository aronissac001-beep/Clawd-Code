// Trade with visiting caravans (doc 9.8). Owner K.
// A visit (trader type from js/data/traders.js) stays one game day at the trade post or the hold centre.
// Prices: base value x buyPct / sellPct, adjusted by the faction's goodwill and the Envoy's Social.
//
// Stage 2. K's saved record s.colony.trade = { next, visits: [Visit], envoy: Envoy | null, nextEnvoy,
// paidGutterkin } (created by the first Stage 2 colony tick).
//   Visit = { id (s.next.visit), trader, until, stock: [{ k, m, q, n }], coins }
//   Schedule: a pedlar every VISIT.campD days at Camp; from Hamlet a caravan every VISIT.hamletD days
//   (types of the colony's tier or lower; the grain barge only on a map with water). Arrival emits a
//   'letter' (kind 'trader'); the visit leaves at `until`.
//   The trade command { visitId, buy, sell } (C3): the colony pays in coins (item 'coins', 1 coin
//   each) from its stockpiles and receives coins for what it sells; goods move through E's item API
//   (sold goods leave from the stockpiles, bought goods and coins land by the trade post or the hold centre).
//   The trader must deal in a good's category, hold it (buy) and have the coins (sell). Every trade
//   raises the faction's goodwill by 1, is counted (ledger 'traded') and gets a Chronicle line.
//   Envoys (9.8, from Hamlet, one a season): a goodwill faction asks for `n` of an item kind by a
//   deadline; at the deadline the goods are taken from the stockpiles if they are there (+10 goodwill
//   and a coin reward), else the faction is let down (-5). The letter and the Chronicle tell it.
//   Gutterkin (9.8): payGutterkin(s) takes 200 coins and halves their raids for a season
//   (gutterkinRaidPct, for H's storyteller weights).
//
// W3.3a (EMBERCROWN-WORLD.md 2.7 caravans row, G6, G7). In a hold whose realm record with history is loaded
// (factions.js realmRec), the roles are bound once (ensureBound) and caravans come from real towns: caravans.js
// caravanSources (friendly towns and cities within 12 travel days). Each source site keeps a row [site, next tick] in
// rec.sites (only realm holds have the key): its first caravan arrives after max(4, its travel days) days, the next
// one its cadence (travel days x 2 + 5, at least a season) after the last arrival; one arrival an hour, one visit
// per site at a time. The trader type is one of the tier's (a river barge only from a site on a great river) that the site's
// role deals through when it has one; its stock leans to the goods of the site's people and biome, x1.5 by barge.
// The visit records { site, fac, barge }: prices and goodwill go to `fac` (the bound role key, or the civ's 'c<n>').
// A realm-less hold (or a lost record, 9.2) runs the legacy schedule above, draw for draw.
//
// W4.5 (EMBERCROWN-WORLD.md 4.4): in a hold where diplomacy.js is live (a realm record, PEOPLES2 or its saved record),
// checkTrade lists the sold goods the visit's civ refuses (`refused`: [{ k, m, row, name }]); a trade command that sells
// any of them anyway is refused as a whole and is an offence (diplomacy.js offend: the caravan leaves now, then an
// ambush, then a siege cause): it returns { ok: true, refused: true, step, reason }. tradeSystem runs diplomacyHour last.

//
// C4.4 (EMBERCROWN-CITY.md 8.2 coinage, 8.6 treasury and tithe). The treasury: K's saved record s.colony.treasury, a
// coffer kept apart from the coin stacks in the stockpiles. It is created only by ensureTreasury (the 'treasury'
// sub-migration once ERAS2 is on, a new hold under ERAS2 from js/main.js, tests), so a hold without it runs every
// line above exactly as before (the legacy hashes hold):
//   { v: 1, coins,                 the coffer
//     open: [day, coins],          the balance when the record was made (the ledger's opening line)
//     inn: { cause: n }, out: { cause: n },   every coin that ever came in or went out, by cause
//     log: [[day, cause, +-n]],    the last TREASURY.logN movements (newest last)
//     season }                     the last season whose levies were collected
//   Every movement goes through treasuryIn / treasuryOut, so coins === open[1] + sum(inn) - sum(out) always (the C4.4
//   oracle: in = out over any ledger). Causes in: 'tithe' and 'tariffs' (the Coin laws' coinsSeason, collected at the
//   first dawn of each season, 'tariffs' for the trade law: in full with Coinage, at half without, since goods taken in kind are counted at barter
//   value), 'mint' (mintCoins: struck coins, E's bill hook), 'market' (coins a caravan pays for goods sold).
//   Causes out: 'tribute' (payTribute), 'wages' and 'project' (spendTreasury: guild wages, road projects), 'trade'
//   (coins paid to a caravan), 'bribe' (the Gutterkin).
//   With a treasury, the hold's coins are the coffer plus the coin stacks (colonyCoins); paying draws the coffer first
//   (takeCoins). Tribute is paid in coins at full value; what coins cannot cover is paid in goods at TREASURY.kindPct of
//   their value (payTribute).
//
// v0.8 TRD (docs/FEATURES-v08.md F4, flag TRADE2 via haggle.js trade2On): a visit that arrives with the flag on is given a
// depot by work/tradedepot.js startVisit (it walks from the map edge and unloads its stock as lots there; `depot: -1` when no
// depot can be reached). For such a visit (haggle.js depotVisit): prices take buyPctOf / sellPctOf (no depot: worse; prized
// goods: dearer; an agreed haggle), refused categories are not bought, only goods laid out on the depot (sale) are sold, bought
// goods come off its lots and land by the depot, coins it cannot pay are a gift (no longer refused), and goodwill follows
// haggle.js tradeGoodwill instead of the flat +1. A visit without `depot` (old saves, the flag off) runs every line as before.
//
// C5.3a (EMBERCROWN-CITY.md 6.2): the city type's trade bonuses, read through cityMod (M) and neutral with no type:
// 'pricePct' (a Fairstead buys 10 % cheaper and sells 10 % dearer: cityPricePct) and 'caravansYear' (extra caravans a
// year on hash-picked days: extraArrivals, caravans.js extraCaravanDays).
import { noteTradeOut, hasOffice } from './offices.js';
import { RECKONER_PCT } from '../../data/offices.js';
import { registerApplier } from '../core/commands.js';
import { emit } from '../core/events.js';
import { nextU32, hash32 } from '../core/rand.js';
import { nextId, bldById } from '../core/state.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_SEASON, DAYS_PER_YEAR, START_HOUR, dayOf, yearOf } from '../core/time.js';
import { all as allContent } from '../core/content.js';
import { registerSubMigration } from '../core/state.js';
import { TER_WATER, N } from '../core/grid.js';
import { def, all } from './defs.js';
import { hasTech } from './research.js';
import { goodwillPricePct, addGoodwill, GOODWILL_IDS, seedGoodwill, ensureBound, realmRec } from './factions.js';
import { caravanSources, REALM_CARAVAN, extraCaravanDays, EXTRA_CARAVAN } from './caravans.js';
import { atLeast, tierIndex } from './tiers.js';
import { bump } from './ledger.js';
import { addChron } from './chronicle.js';
import { spawn, take, forEachItem, inStockpile, categoryOf } from '../work/items.js';
import { catChain } from '../work/stockpiles.js';
import { BILL_HOOKS } from '../work/bills.js';
import { level } from '../people/skills.js';
import { didDeed } from '../people/coldeeds.js';
import { idx } from '../core/grid.js';
import { refusalOf, offend, diplomacyHour, installDiplomacy } from './diplomacy.js';
import { REFUSE } from '../../data/realm/ethics.js';
import { cityMod } from '../city/citytype.js';
import { lawEffect } from '../city/citymod.js';
import { carrierLeft, carrierKey } from '../threat/know.js';   // City 1.2 (C1.3): the report leaves with its carrier
// ---- v0.8 TRD (trade depot and haggling): every use below is behind haggle.js trade2On / depotVisit ----
import { trade2On, depotVisit, buyPctOf, sellPctOf, refusedBy, tradeGoodwill, hagglePct, installHaggle } from './haggle.js';
import { startVisit, depotTick, visitGone, onRoad, saleHave, saleTake, lotsTake, landing } from '../work/tradedepot.js';
// ---- v0.9 ECO (trade and economy): every use below is behind economy.js econ2On ----
import { econ2On, econPrice, noteTrade, flow as econFlow, econHour, installEconomy } from './economy.js';

export const VISIT = Object.freeze({ campD: 12, hamletD: 8, stayD: 1, firstD: 4, kinds: [5, 8], coins: [300, 900], envoyD: 6, gutterkinCost: 200 });
import { holdCentreBelow } from './centre.js';
import { stockDoc } from './knowsources.js';   // v0.9.9 SRC
import { sendLetter } from '../threat/letters.js';   // v0.9.9 SRC
import { hasGrant } from '../people/perkrules.js';   // v0.11.2: Silver Tongue
import { TALENT } from '../../data/talents.js';

/** C5.3a (EMBERCROWN-CITY.md 6.2): the city type's price bonus your way, percent (cityMod 'pricePct'; 0 with no type). */
export const cityPricePct = (s) => Math.max(0, Math.min(50, cityMod(s, 'pricePct')));
/** The town's price bonus and the Coin laws' (free trade, tariffs), percent your way. */
export const holdPricePct = (s) => Math.max(-50, Math.min(50, cityPricePct(s) + lawEffect(s, 'tradePct')));
// ---- v0.9.4 W9-SHIP glue (ECON2): goods are priced by their quality (js/data/quality.js value: Fine 150 %, Masterwork
// 500 %, Legendary 1000 %), as the hold's wealth counts them; `g` is the goods row ({ k, m, q }); q null/absent: plain
export const qualValPct = (q) => { if (!q) return 100; const l = allContent('quality'); return l && l[q] ? l[q].value | 0 : 100; };
const qPrice = (p, g, up) => (g && g.q ? (up ? Math.ceil((p * qualValPct(g.q)) / 100) : Math.floor((p * qualValPct(g.q)) / 100)) : p);
/** Does a stack or stock row of quality q fit goods row g? (ECON2: a row names its quality; else any quality.) */
export const qFits = (g, q) => !econ2On() || !g || g.q === undefined || g.q === null || (q | 0) === (g.q | 0);
/** v0.10.3 MIX: a flask is worth what is in it (colony/alchemy.js, BILL_HOOKS.mix.value); any other thing its own value. */
const valueOf = (d, k, g) => (g && g.m && BILL_HOOKS.mix ? BILL_HOOKS.mix.value(k, g.m, d.value) : d.value);
/** Price in tenths of a coin the colony pays for `n` of an item from a trader (`fac`: the visit's faction, visitFaction). */
export function buyPrice(s, traderId, k, n, fac = null, v = null, g = null) {
  const t = def('trader', traderId), d = def('item', k);
  if (!t || !d) return 0;
  const p = Math.ceil((valueOf(d, k, g) * n * t.buyPct * goodwillPricePct(s, fac || t.faction) * (100 - envoyPct(s))) / 1000000);
  const w = holdPricePct(s), q = w ? Math.ceil(p * (100 - w) / 100) : p;   // C5.3a: a Fairstead buys 10 % cheaper
  const r = depotVisit(v) ? Math.ceil((q * buyPctOf(v)) / 100) : q;   // v0.8 TRD: no depot, an agreed haggle
  return econ2On() ? econPrice(s, v, fac || t.faction, k, qPrice(r, g, true), 'buy') : r;   // v0.9 ECO: the market's price index (v0.9.4: and quality)
}
/** Price the colony gets for `n` of an item. */
export function sellPrice(s, traderId, k, n, fac = null, v = null, g = null) {
  const t = def('trader', traderId), d = def('item', k);
  if (!t || !d) return 0;
  const p = Math.floor((valueOf(d, k, g) * n * t.sellPct * (200 - goodwillPricePct(s, fac || t.faction)) * (100 + envoyPct(s))) / 1000000);
  const w = holdPricePct(s), q = w ? Math.floor(p * (100 + w) / 100) : p;   // C5.3a: and sells 10 % dearer
  const r = depotVisit(v) ? Math.floor((q * sellPctOf(v, k)) / 100) : q;   // v0.8 TRD: no depot, prized, an agreed haggle
  return econ2On() ? econPrice(s, v, fac || t.faction, k, qPrice(r, g, false), 'sell') : r;   // v0.9 ECO: the market's price index (v0.9.4: and quality)
}
/** The faction a visit trades for: a realm caravan's `fac` (role key or 'c<n>'), else its trader type's faction. */
export function visitFaction(s, v) {
  if (v && typeof v.fac === 'string') return v.fac;
  const t = v ? def('trader', v.trader) : null;
  return t ? t.faction : null;
}
/** Where a realm caravan came from, for its letter and the trade sheet: { site, name, civ, civName, barge } or null. */
export function visitFrom(s, v) {
  const R = v && Number.isInteger(v.site) ? realmRec(s) : null, x = R ? R.tables.sites[v.site] : null;
  if (!x) return null;
  const c = Number.isInteger(x.civ) ? R.tables.civs[x.civ] : null;
  return { site: v.site, name: x.name || '', civ: c ? c.id : null, civName: c ? c.name : '', barge: v.barge === true };
}
/** The Envoy's Social bonus percent (the best Social of the living colonists): -5 at 0, +15 at 20; and the Reckoner's. */
export function envoyPct(s) {
  let best = 0, silver = 0;
  for (const c of s.col) if (!c.hp.dead) { best = Math.max(best, level(c, 'social')); if (hasGrant(c, 'parley')) silver = TALENT.bargainPct; }
  return Math.max(-5, Math.min(15, best - 5)) + silver + (hasOffice(s, 'reckoner') ? RECKONER_PCT : 0);   // v0.11.2: a Silver Tongue in the hold
}
/** Coins that must change hands (paid plus got) for a trade to count as the envoy's bargain. */
export const TRADE_DEED_COINS = 10;
/**
 * The colonist who strikes the bargain: the best Social of those standing (not dead or downed; the first in
 * s.col on a tie), else the best of the living. They are credited with the trade (the `trades` deed: Silver
 * Tongue, EMBERCROWN-FORTRESS.md 3.1). null with no one alive.
 */
export function envoyOf(s) {
  let best = null, bl = -1, up = false;
  for (const c of s.col) {
    if (c.hp.dead) continue;
    const stand = !c.hp.down, lv = level(c, 'social');
    if ((stand && !up) || (stand === up && lv > bl)) { best = c; bl = lv; up = stand; }
  }
  return best;
}

// City 1.2 (C1.3a): coins of goods sold abroad per season, the last 4 seasons (only at st.v >= 2)
const SEASON = (t) => Math.floor(t / (DAYS_PER_SEASON * TICKS_PER_DAY));
function noteExport(s, c) { const r = tradeRec(s); if (!Array.isArray(r.exp)) r.exp = []; const q = SEASON(s.tick); const e = r.exp.find((x) => x[0] === q); if (e) e[1] += c; else r.exp.push([q, c]); r.exp = r.exp.filter((x) => x[0] > q - 4); }
/** Coins of goods sold abroad over the last 4 seasons (know.js reads it for the report). */
export function exportedValue(s) { const r = s.colony.trade; if (!r || !Array.isArray(r.exp)) return 0; const q = SEASON(s.tick); let n = 0; for (const x of r.exp) if (x[0] > q - 4) n += x[1]; return n; }
/** K's trade record (created by the colony tick). */
export function tradeRec(s) {
  if (!s.colony.trade) seedGoodwill(s);
  if (!s.colony.trade) s.colony.trade = { next: s.tick + VISIT.firstD * TICKS_PER_DAY, visits: [], envoy: null, nextEnvoy: -1, paidGutterkin: -1 };
  return s.colony.trade;
}
export const visitById = (s, id) => (s.colony.trade ? s.colony.trade.visits.find((v) => v.id === id) || null : null);
const rint = (s, a, b) => a + (nextU32(s, 'main') % (b - a + 1));
let waterCache = new WeakMap();
const hasWater = (s) => { let v = waterCache.get(s.rt); if (v === undefined) { v = false; for (let i = 0; i < N && !v; i++) if (TER_WATER[s.L.terrain[i]]) v = true; waterCache.set(s.rt, v); } return v; };

const dealsIn = (cats, k) => catChain(categoryOf(k)).some((c) => cats.includes(c));
/** Trader types that may come now. */
export function tradersNow(s) {
  return all('trader').filter((t) => !t.gate && atLeast(s, t.tier) && (!t.river || hasWater(s)) && (tierIndex('hamlet') > s.colony.tier ? t.tier === 'camp' : true));
}
/**
 * A trader's goods: kinds from its `sells` categories, a stack's worth each (fewer of the dear ones). A realm caravan
 * (`src`, caravans.js caravanSources row) also carries its people's and biome's goods: half its kinds (rounded up) come
 * from those when it has them, and a barge brings 1.5x of each.
 */
function stockFor(s, t, src = null) {
  const ok = (d, cats) => d.value > 0 && d.cat !== 'coins' && dealsIn(cats, d.id) && !(d.tags || []).includes('corpse');
  const kinds = all('item').filter((d) => ok(d, t.sells) || (src && ok(d, src.goods)));
  const out = [];
  const n = Math.min(kinds.length, rint(s, VISIT.kinds[0], VISIT.kinds[1]));
  const pool = kinds.slice();
  const fav = src ? pool.filter((d) => ok(d, src.goods)) : [];
  const nFav = Math.min(fav.length, Math.ceil(n / 2));
  // v0.7.0 (WARES): the ~150 wares would crowd out the basics, so at most a third of the lines (and of the open
  // picks) are wares; with no ware in the pool every pick is drawn exactly as before (legacy hashes)
  const isWare = (d) => d.gate === 'WARES', wcap = Math.max(1, Math.floor(n / 3));
  let wn = 0;
  for (let j = 0; j < n; j++) {
    let d;
    if (j < nFav) { d = fav.splice(nextU32(s, 'main') % fav.length, 1)[0]; pool.splice(pool.indexOf(d), 1); }
    else {
      const p = wn >= wcap ? pool.filter((x) => !isWare(x)) : pool;
      if (!p.length) break;
      d = p[nextU32(s, 'main') % p.length]; pool.splice(pool.indexOf(d), 1);
    }
    if (isWare(d)) wn++;
    const lim = Math.max(1, d.stack | 0);
    let cnt = lim === 1 ? rint(s, 1, 2) : Math.max(1, Math.min(lim, Math.floor(3000 / Math.max(1, d.value)) + rint(s, 0, 10)));
    if (src && src.barge) cnt = Math.floor(cnt * REALM_CARAVAN.barge);
    out.push({ k: d.id, m: null, q: lim === 1 ? 1 : 0, n: cnt });
  }
  return out;
}
/** A caravan arrives now (also for tests and incidents). Returns the visit. `src`: a realm source site (caravanSources row). */
export function arrive(s, traderId, src = null) {
  const t = def('trader', traderId);
  if (!t) return null;
  const rec = tradeRec(s);
  const v = { id: nextId(s, 'visit'), trader: t.id, until: s.tick + VISIT.stayD * TICKS_PER_DAY, stock: stockFor(s, t, src), coins: rint(s, VISIT.coins[0], VISIT.coins[1]) };
  if (src) { v.site = src.site; v.fac = src.fac; v.barge = src.barge === true; if (src.barge) v.coins = Math.floor(v.coins * REALM_CARAVAN.barge); }
  const doc = stockDoc(s, v, src, t.name, (title, text) => sendLetter(s, 'minor', { title, text, data: { k: 'ksrcTrade', visitId: v.id } }));   // v0.9.9 SRC: a book about a technology
  if (doc) v.doc = doc;
  if (trade2On()) startVisit(s, v);   // v0.8 TRD: the walk to the trade depot (or depot: -1)
  rec.visits.push(v);
  emit(s, 'letter', src ? { letterId: nextId(s, 'letter'), kind: 'trader', visitId: v.id, trader: t.id, site: src.site, civ: src.civ, barge: v.barge }
    : { letterId: nextId(s, 'letter'), kind: 'trader', visitId: v.id, trader: t.id });
  return v;
}

// ---- Realm caravans (W3.3a) ----------------------------------------------------------------------------------
/** The trader types a realm source may send now: the tier's (a barge only from a great river), its role's when it has any. */
export function tradersFrom(s, src) {
  // a gated row (W4.7: a new civ's own caravan, gate PEOPLES2) is never in these rolls; its civ sends it by name
  const ts = all('trader').filter((t) => !t.gate && atLeast(s, t.tier) && (!t.river || src.barge) && (tierIndex('hamlet') > s.colony.tier ? t.tier === 'camp' : true));
  const own = ts.filter((t) => t.faction === src.fac);
  return own.length ? own : ts;
}
/** Hourly, in a realm hold: schedule each source site and let the earliest due caravan arrive (one an hour). */
function realmArrivals(s, rec, R) {
  if (!Array.isArray(rec.sites)) rec.sites = [];
  const srcs = caravanSources(s, R), D = TICKS_PER_DAY;
  for (const c of srcs) {
    if (rec.sites.some((r) => r[0] === c.site)) continue;
    rec.sites.push([c.site, s.tick + Math.max(REALM_CARAVAN.first, Math.ceil(c.days)) * D]);
    rec.sites.sort((a, b) => a[0] - b[0]);
  }
  let due = null, row = null;
  for (const c of srcs) {
    const r = rec.sites.find((x) => x[0] === c.site);
    if (!r || s.tick < r[1] || rec.visits.some((v) => v.site === c.site)) continue;
    if (!row || r[1] < row[1]) { due = c; row = r; }
  }
  if (!due) return;
  const ts = tradersFrom(s, due);
  if (!ts.length) { row[1] = s.tick + due.cadence * D; return; }
  arrive(s, ts[nextU32(s, 'main') % ts.length].id, due);
  row[1] = s.tick + due.cadence * D; row[2] = s.tick;   // [site, next due, last arrival] (the Peoples card reads [2])
}

// ---- City type caravans (C5.3a) ------------------------------------------------------------------------------
/**
 * EMBERCROWN-CITY.md 6.2 (Fairstead: +1 caravan a year): cityMod 'caravansYear' extra caravans a year, on the days
 * caravans.js extraCaravanDays picks for the year (hash32, never s.rng for the choice), at EXTRA_CARAVAN.hour. The
 * source is a realm caravan site (hash pick, one with no visit here now), else a legacy trader of the tier. Runs only
 * in a hold with a type that has the mod, so the legacy hashes hold. A hold whose type is gained mid-year gets the
 * year's days still ahead.
 */
function extraArrivals(s, rec, R) {
  const D = TICKS_PER_DAY, n = cityMod(s, 'caravansYear');
  if (s.tick % D !== EXTRA_CARAVAN.hour * TICKS_PER_HOUR) return;
  const day = dayOf(s.tick), y = yearOf(s.tick), seed = s.seed >>> 0;
  const days = extraCaravanDays(seed, y, n);
  for (let k = 0; k < days.length; k++) {
    if (days[k] !== day - y * DAYS_PER_YEAR) continue;
    if (R) {
      const srcs = caravanSources(s, R).filter((c) => !rec.visits.some((v) => v.site === c.site));
      if (srcs.length) {
        const src = srcs[hash32(seed, day, k, 'xsrc') % srcs.length], ts = tradersFrom(s, src);
        if (ts.length) { arrive(s, ts[hash32(seed, day, k, 'xtr') % ts.length].id, src); continue; }
      }
    }
    const ts = tradersNow(s);
    if (ts.length) arrive(s, ts[hash32(seed, day, k, 'xtr') % ts.length].id);
  }
}

// ---- Colony goods ------------------------------------------------------------------------------------------
/** Stockpiled, non-forbidden stacks matching { k, m, q } (ids ascending). */
function colonyStacks(s, g) {
  const out = [];
  const a = s.rt.idx.items[g.k];
  if (a) for (const id of a) { const it = s.items[id]; if (!it.f && inStockpile(s, idx(it.x, it.y, it.z | 0)) && (g.m === undefined || g.m === null || it.m === g.m) && (g.q === undefined || g.q === null || (it.q | 0) === (g.q | 0))) out.push(it); }
  return out;
}
const haveN = (s, g) => colonyStacks(s, g).reduce((n, it) => n + it.n, 0);
function takeGoods(s, g, n) {
  let left = n;
  for (const it of colonyStacks(s, g)) { if (left <= 0) break; const b = take(s, it.id, Math.min(left, it.n)); if (b) left -= b.n; }
  return n - left;
}
/** Where traded goods land: the trade post (nearest finished one), else below the hold centre. */
function dropSpot(s) {
  for (const b of s.bld) if (b && b.st === 'done' && b.def === 'tradepost') return [b.x + 1, b.y + 3, b.z | 0];
  return holdCentreBelow(s);
}
/** The hold's coins: the coin stacks in the stockpiles, plus the coffer when the hold keeps a treasury (C4.4). */
export const colonyCoins = (s) => haveN(s, { k: 'coins' }) + treasuryCoins(s);
/** Stockpiled, non-forbidden count of { k, m?, q? } (diplomacy.js demands). */
export const stockCount = (s, g) => haveN(s, g);
/** Take up to n of { k, m?, q? } from the stockpiles; returns how many were taken (diplomacy.js demands). */
export const takeStock = (s, g, n) => (g && g.k === 'coins' && treasuryOf(s) ? takeCoins(s, n, 'tribute') : takeGoods(s, g, n));

/** Check a trade (no change): null or the reason, plus the coin totals. */
export function checkTrade(s, c) {
  const v = visitById(s, c.visitId);
  if (!v || s.tick >= v.until) return { why: 'no trader is visiting' };
  const t = def('trader', v.trader), fac = visitFaction(s, v);
  const dv = depotVisit(v) ? v : null, atDepot = !!dv && dv.depot >= 0;   // v0.8 TRD
  if (atDepot && onRoad(s, dv)) return { why: `the ${t.name} is still on the road to the depot` };
  let pay = 0, get = 0;
  const refused = [];
  for (const g of c.buy || []) {
    const have = v.stock.filter((x) => x.k === g.k && (g.m === undefined || g.m === null || x.m === g.m) && qFits(g, x.q)).reduce((n, x) => n + x.n, 0);
    if (have < g.n) return { why: `the ${t.name} has only ${have} of that` };
    pay += buyPrice(s, t.id, g.k, g.n, fac, dv, g);
  }
  for (const g of c.sell || []) {
    if (dv && refusedBy(t, g.k)) return { why: `the ${t.name} will not take that`, refusedCat: true };   // v0.8 TRD: their people refuse it
    if (!dealsIn(t.buys, g.k)) return { why: `the ${t.name} does not buy that` };
    if (atDepot ? saleHave(s, dv, g) < g.n : haveN(s, g) < g.n) return { why: atDepot ? 'not enough of that on the trade depot' : 'not enough of that in the stockpiles' };
    get += sellPrice(s, t.id, g.k, g.n, fac, dv, g);
    const r = refusalOf(s, fac, g);   // W4.5: -1 unless diplomacy is live
    if (r >= 0) refused.push({ k: g.k, m: g.m ?? null, row: r, name: REFUSE[r].name });
  }
  const payC = Math.ceil(pay / 10), getC = Math.floor(get / 10);
  if (payC > getC && colonyCoins(s) < payC - getC) return { why: 'not enough coins' };
  if (getC > payC && v.coins < getC - payC && !dv) return { why: `the ${t.name} cannot pay that much` };
  // v0.8 TRD: what the caravan cannot pay is a gift
  const gift = dv && getC - payC > v.coins ? getC - payC - Math.max(0, v.coins) : 0;
  return dv ? { why: null, payC, getC, refused, gift } : { why: null, payC, getC, refused };
}
/** The trade command applier. */
export function tradeCmd(s, c, auto = false) {
  const chk = checkTrade(s, c);
  if (chk.why) return { ok: false, reason: chk.why };
  const v = visitById(s, c.visitId), t = def('trader', v.trader);
  if (chk.refused.length) {   // W4.5: refused goods pressed on the caravan: no deal, and an offence
    const o = offend(s, v, visitFaction(s, v), chk.refused[0].row);
    return { ok: true, refused: true, step: o ? o.step : 0, reason: o ? o.why : 'the trader refuses' };
  }
  const eco = econ2On() ? econLists(s, c, v, t) : null;   // v0.9 ECO: the goods' coins at this trade's prices
  if (depotVisit(v)) return depotTradeCmd(s, c, v, t, chk, eco, auto);   // v0.8 TRD
  const [x, y, z] = dropSpot(s);
  for (const g of c.sell || []) { if (((s.st && s.st.v) | 0) >= 2) noteExport(s, Math.floor(sellPrice(s, t.id, g.k, g.n, visitFaction(s, v), null, g) / 10)); takeGoods(s, g, g.n); noteTradeOut(s, g.k, g.m ?? null, g.n); /* Z2: a Keep mandate broken */ const st = v.stock.find((e) => !e.nm && e.k === g.k && e.m === (g.m ?? null) && qFits(g, e.q)); if (st) st.n += g.n; else v.stock.push({ k: g.k, m: g.m ?? null, q: g.q | 0, n: g.n }); }
  for (const g of c.buy || []) {
    let left = g.n;
    for (const e of v.stock) { if (left <= 0) break; if (e.k !== g.k || (g.m !== undefined && g.m !== null && e.m !== g.m) || !qFits(g, e.q)) continue; const n = Math.min(left, e.n); e.n -= n; left -= n; spawn(s, e.k, e.m, e.q | 0, n, x, y, e.nm ? { name: e.nm, z } : { z } /* v0.9.9 SRC: a document keeps its title */); }
    v.stock = v.stock.filter((e) => e.n > 0);
  }
  const net = chk.getC - chk.payC;
  if (net < 0) takeCoins(s, -net, 'trade');
  else if (net > 0) { if (treasuryOf(s) && !eco) treasuryIn(s, 'market', net); else spawn(s, 'coins', null, 0, net, x, y, { z }); }   // v0.9 ECO: coin stacks
  v.coins -= net;
  if (eco) noteTrade(s, visitFaction(s, v), eco[0], eco[1], Math.max(0, net), Math.max(0, -net), auto);
  addGoodwill(s, visitFaction(s, v), 1);
  bump(s, 'traded');
  // a bargain worth the name (TRADE_DEED_COINS or more changed hands) is the envoy's deed; a token swap is not
  const envoy = chk.payC + chk.getC >= TRADE_DEED_COINS ? envoyOf(s) : null;
  if (envoy) didDeed(s, envoy, 'trades');
  addChron(s, 'trade', 'chron_trade', { trader: t.name, coins: net });
  return { ok: true, paid: chk.payC, got: chk.getC };
}

// ---- v0.8 TRD: a trade with a depot visit ----------------------------------------------------------------------
/** The trade applier's TRADE2 branch (chk: checkTrade's answer, no refusal). Goods sold leave the depot (or the stockpiles
 *  with no depot), bought goods come off the caravan's lots and land by the depot, a gift is not paid, goodwill by tradeGoodwill. */
function depotTradeCmd(s, c, v, t, chk, eco = null, auto = false) {
  const fac = visitFaction(s, v), at = v.depot >= 0 ? landing(s, v) : null;
  const [x, y, z] = at || dropSpot(s);
  for (const g of c.sell || []) {
    if (((s.st && s.st.v) | 0) >= 2) noteExport(s, Math.floor(sellPrice(s, t.id, g.k, g.n, fac, v, g) / 10));
    if (v.depot >= 0) saleTake(s, v, g, g.n); else takeGoods(s, g, g.n);
    noteTradeOut(s, g.k, g.m ?? null, g.n);
    const st = v.stock.find((e) => !e.nm && e.k === g.k && e.m === (g.m ?? null) && qFits(g, e.q));
    if (st) st.n += g.n; else v.stock.push({ k: g.k, m: g.m ?? null, q: g.q | 0, n: g.n });
  }
  for (const g of c.buy || []) {
    let left = g.n;
    for (const e of v.stock) {
      if (left <= 0) break;
      if (e.k !== g.k || (g.m !== undefined && g.m !== null && e.m !== g.m) || !qFits(g, e.q)) continue;
      const n = Math.min(left, e.n); e.n -= n; left -= n;
      if (v.depot >= 0) lotsTake(s, v, e.k, e.m, n);
      spawn(s, e.k, e.m, e.q | 0, n, x, y, e.nm ? { z, name: e.nm } : { z });   // v0.9.9 SRC: a document keeps its title
    }
    v.stock = v.stock.filter((e) => e.n > 0);
  }
  const net = chk.getC - chk.payC, paid = net > 0 ? net - (chk.gift | 0) : net;
  if (paid < 0) takeCoins(s, -paid, 'trade');
  else if (paid > 0) { if (treasuryOf(s) && !eco) treasuryIn(s, 'market', paid); else spawn(s, 'coins', null, 0, paid, x, y, { z }); }   // v0.9 ECO: coin stacks
  v.coins -= paid;
  if (eco) noteTrade(s, fac, eco[0], eco[1], Math.max(0, paid), Math.max(0, -paid), auto);
  const gw = tradeGoodwill(hagglePct(v), chk.gift | 0);
  if (gw) addGoodwill(s, fac, gw);
  if (Array.isArray(v.haggle)) v.haggle[2] = 0;   // the agreed ask is spent on this trade
  bump(s, 'traded');
  const envoy = chk.payC + chk.getC >= TRADE_DEED_COINS ? envoyOf(s) : null;
  if (envoy) didDeed(s, envoy, 'trades');
  addChron(s, 'trade', 'chron_trade', { trader: t.name, coins: paid });
  return { ok: true, paid: chk.payC, got: chk.getC, gift: chk.gift | 0, goodwill: gw };
}

// ---- v0.9 ECO: the goods of a trade at its prices, [[k, coins]] sold and bought (before the goods move) ------------------
function econLists(s, c, v, t) {
  const fac = visitFaction(s, v), dv = depotVisit(v) ? v : null;
  return [(c.sell || []).map((g) => [g.k, Math.floor(sellPrice(s, t.id, g.k, g.n, fac, dv, g) / 10)]),
    (c.buy || []).map((g) => [g.k, Math.ceil(buyPrice(s, t.id, g.k, g.n, fac, dv, g) / 10)])];
}

// ---- Envoys and the Gutterkin -------------------------------------------------------------------------------
const ENVOY_ASKS = Object.freeze({ league: ['bread', 'ale', 'finepottery', 'meal'], hearthwatch: ['spear', 'bandage', 'meal', 'ingot'] });
function newEnvoy(s) {
  const fs = GOODWILL_IDS.filter((f) => ENVOY_ASKS[f]);
  const f = fs[nextU32(s, 'main') % fs.length];
  const ks = ENVOY_ASKS[f].filter((k) => def('item', k));
  if (!ks.length) return null;
  const k = ks[nextU32(s, 'main') % ks.length];
  const d = def('item', k);
  const n = (d.stack | 0) <= 1 ? rint(s, 2, 5) : rint(s, 10, 30);
  return { faction: f, k, n, until: s.tick + VISIT.envoyD * TICKS_PER_DAY, reward: Math.max(20, Math.floor((d.value * n * 15) / 100)) };
}
/** Pay the Gutterkin off (200 coins): their raids are halved for a season. null or the reason. */
export function payGutterkin(s) {
  if (colonyCoins(s) < VISIT.gutterkinCost) return 'not enough coins';
  takeCoins(s, VISIT.gutterkinCost, 'bribe');
  tradeRec(s).paidGutterkin = s.tick + DAYS_PER_SEASON * TICKS_PER_DAY;
  addGoodwill(s, 'gutterkin', 10);
  return null;
}
/** Weight percent for Gutterkin raids (H's storyteller): 50 while paid off. */
export const gutterkinRaidPct = (s) => (s.colony.trade && s.colony.trade.paidGutterkin > s.tick ? 50 : 100);

/** Tick system (slot 'colony', every hour): caravans come and go, envoys ask and are answered. */
export function tradeSystem(s) {
  if (s.colony.trade && s.colony.trade.visits.length && trade2On()) depotTick(s);   // v0.8 TRD: caravans reach their depot
  if (s.tick % 600 !== 0) return;
  ensureBound(s);   // W3.3a: a realm hold's roles are bound once (no-op without a realm record)
  const rec = tradeRec(s);
  // departures
  if (rec.visits.length) { const gone = rec.visits.filter((v) => v.until <= s.tick); rec.visits = rec.visits.filter((v) => v.until > s.tick); for (const v of gone) { if (Number.isInteger(v.depot) && v.depot >= 0) visitGone(s, v); /* v0.8 TRD */ carrierLeft(s, carrierKey(s, visitFaction(s, v)), 'caravan', realmRec(s)); } }
  // arrivals: from the realm's towns (W3.3a), else the legacy schedule
  const R = realmRec(s);
  if (R) realmArrivals(s, rec, R);
  else if (s.tick >= rec.next) {
    const ts = tradersNow(s);
    if (ts.length && !rec.visits.length) arrive(s, ts[nextU32(s, 'main') % ts.length].id);
    rec.next = s.tick + (atLeast(s, 'hamlet') ? VISIT.hamletD : VISIT.campD) * TICKS_PER_DAY;
  }
  // envoys (from Hamlet, once a season)
  if (atLeast(s, 'hamlet') && tierIndex('hamlet') >= 0) {
    if (rec.nextEnvoy < 0) rec.nextEnvoy = s.tick + 2 * TICKS_PER_DAY;
    if (!rec.envoy && s.tick >= rec.nextEnvoy) {
      rec.envoy = newEnvoy(s);
      rec.nextEnvoy = s.tick + DAYS_PER_SEASON * TICKS_PER_DAY;
      if (rec.envoy) {
        const fd = def('faction', rec.envoy.faction), id = def('item', rec.envoy.k);
        emit(s, 'letter', { letterId: nextId(s, 'letter'), kind: 'envoy', faction: rec.envoy.faction, k: rec.envoy.k, n: rec.envoy.n });
        addChron(s, 'envoy', 'chron_envoy', { faction: fd ? fd.name : rec.envoy.faction, what: `${rec.envoy.n} x ${(id ? id.name : rec.envoy.k).toLowerCase()}` });
      }
    } else if (rec.envoy && s.tick >= rec.envoy.until) {
      const e = rec.envoy;
      rec.envoy = null;
      if (haveN(s, { k: e.k }) >= e.n) {
        takeGoods(s, { k: e.k }, e.n);
        const [x, y, z] = dropSpot(s);
        if (def('item', 'coins')) spawn(s, 'coins', null, 0, e.reward, x, y, { z });
        addGoodwill(s, e.faction, 10);
        emit(s, 'letter', { letterId: nextId(s, 'letter'), kind: 'envoyMet', faction: e.faction });
      } else {
        addGoodwill(s, e.faction, -5);
        emit(s, 'letter', { letterId: nextId(s, 'letter'), kind: 'envoyFailed', faction: e.faction });
      }
    }
  }
  if (cityMod(s, 'caravansYear') > 0) extraArrivals(s, rec, R);   // C5.3a: a Fairstead's extra caravans
  if (s.colony.treasury) treasuryHour(s);   // C4.4: the season's levies (only a hold that keeps a treasury)
  diplomacyHour(s);   // W4.5: demands, levies and oaths (a no-op unless diplomacy is live)
  if (econ2On()) econHour(s, rec.visits);   // v0.9 ECO: prices drift back, export goods, auto-sell (only with s.colony.econ)
}

// ---- The treasury (C4.4) -----------------------------------------------------------------------------------
export const TREASURY_V = 1;
export const TREASURY = Object.freeze({ logN: 40, kindPct: 50, noCoinagePct: 50, kindCats: Object.freeze(['gems', 'goods', 'art', 'materials']) });
const SEASON_T = DAYS_PER_SEASON * TICKS_PER_DAY, DAWN_T = START_HOUR * TICKS_PER_HOUR;
/** The treasury record, or null (a hold that keeps none). */
export const treasuryOf = (s) => (s.colony && s.colony.treasury && typeof s.colony.treasury === 'object' ? s.colony.treasury : null);
/** Coins in the coffer (0 without a treasury). */
export const treasuryCoins = (s) => { const t = treasuryOf(s); return t ? t.coins | 0 : 0; };
/** Create the treasury if absent (idempotent). The coffer starts empty; the coin stacks stay where they are. */
export function ensureTreasury(s) {
  if (!s.colony) return null;
  let t = treasuryOf(s);
  if (!t) t = s.colony.treasury = { v: TREASURY_V, coins: 0, open: [dayOf(s.tick), 0], inn: {}, out: {}, log: [], season: Math.floor(Math.max(0, s.tick - DAWN_T) / SEASON_T) };
  if (!Number.isInteger(t.coins) || t.coins < 0) t.coins = 0;
  if (!Array.isArray(t.open)) t.open = [dayOf(s.tick), t.coins];
  if (!t.inn || typeof t.inn !== 'object') t.inn = {};
  if (!t.out || typeof t.out !== 'object') t.out = {};
  if (!Array.isArray(t.log)) t.log = [];
  if (!Number.isInteger(t.season)) t.season = Math.floor(Math.max(0, s.tick - DAWN_T) / SEASON_T);
  return t;
}
function note(s, t, cause, d) {
  t.log.push([dayOf(s.tick), cause, d]);
  if (t.log.length > TREASURY.logN) t.log.splice(0, t.log.length - TREASURY.logN);
}
/** Coins into the coffer (n > 0, whole). Returns what came in (0 without a treasury). */
export function treasuryIn(s, cause, n) {
  const t = treasuryOf(s); n = Math.floor(n);
  if (!t || !(n > 0)) return 0;
  t.coins += n; t.inn[cause] = (t.inn[cause] | 0) + n; note(s, t, cause, n);
  return n;
}
/** Coins out of the coffer, never more than it holds. Returns what went out. */
export function treasuryOut(s, cause, n) {
  const t = treasuryOf(s); n = Math.min(Math.floor(n), t ? t.coins | 0 : 0);
  if (!t || !(n > 0)) return 0;
  t.coins -= n; t.out[cause] = (t.out[cause] | 0) + n; note(s, t, cause, -n);
  return n;
}
/** Pay n coins: the coffer first (cause), then the coin stacks. Returns how many were paid. */
export function takeCoins(s, n, cause) {
  n = Math.floor(n);
  if (!(n > 0)) return 0;
  const a = treasuryOut(s, cause, n);
  return a + (a < n ? takeGoods(s, { k: 'coins' }, n - a) : 0);
}
/** The ledger: { open, in, out, coins, balanced } (balanced: the coffer equals open + in - out). */
export function treasuryLedger(s) {
  const t = treasuryOf(s);
  if (!t) return null;
  const sum = (o) => Object.values(o).reduce((a, b) => a + (b | 0), 0);
  const inn = sum(t.inn), out = sum(t.out);
  return { open: t.open[1] | 0, in: inn, out, coins: t.coins | 0, balanced: (t.open[1] | 0) + inn - out === (t.coins | 0), inBy: { ...t.inn }, outBy: { ...t.out } };
}
/** The mint (E's bill hook): struck coins go into the coffer when the hold keeps a treasury. false: spawn them as before. */
export function mintCoins(s, n) {
  if (econ2On()) { econFlow(s, 3, n); return false; }   // v0.9 ECO: struck coins are coin stacks at the mint (the ledger counts them)
  return treasuryIn(s, 'mint', n) > 0;
}
BILL_HOOKS.mint = mintCoins;   // bills.js spawnProducts: struck coins go to the coffer once a treasury exists
/** Guild wages, road projects and the like: n coins out of the coffer only. Returns what was paid. */
export const spendTreasury = (s, cause, n) => treasuryOut(s, cause, n);

/** The Coin laws' levies this season: [[cause, coins]] (cause: the law id; the trade law's tariffs are 'tariffs') (coinsSeason of each option in force; half without Coinage). */
export function leviesOf(s) {
  const p = s.colony && s.colony.polity, b = p && p.book;
  if (!b || !b.cur) return [];
  const full = hasTech(s, 'coinage'), out = [];
  for (const r of allContent('law')) {
    const o = (r.options || []).find((x) => x.id === b.cur[r.id]);
    const n = o && o.effects ? o.effects.coinsSeason | 0 : 0;
    if (n > 0) out.push([r.id === 'trade' ? 'tariffs' : r.id, full ? n : Math.floor((n * TREASURY.noCoinagePct) / 100)]);
  }
  return out;
}
/** Hourly with a treasury: at the first dawn of a season the Coin laws' levies come in (the tithe, tariffs). */
export function treasuryHour(s) {
  if (!treasuryOf(s) || s.tick < DAWN_T) return;
  const t = ensureTreasury(s);
  const q = Math.floor((s.tick - DAWN_T) / SEASON_T);
  if (q <= t.season) return;
  t.season = q;
  for (const [cause, n] of leviesOf(s)) treasuryIn(s, cause, n);
}

/**
 * Pay tribute worth `value` coins: coins at full value (the coffer, then the coin stacks), and what is still owed in
 * goods from the stockpiles at TREASURY.kindPct of their value (valuables first, item value is tenths of a coin).
 * Returns { coins, kind (coins' worth paid in goods), short (coins still owed) }.
 */
export function payTribute(s, value) {
  value = Math.floor(value);
  if (!(value > 0)) return { coins: 0, kind: 0, short: 0 };
  const coins = takeCoins(s, Math.min(value, colonyCoins(s)), 'tribute');
  let owed = (value - coins) * 10 * 100;   // in hundredths of a tenth: the goods' value x kindPct
  let kind = 0;
  if (owed > 0) {
    const ids = [];
    forEachItem(s, (it) => { if (it.k !== 'coins' && !it.f && catChain(categoryOf(it.k)).some((c) => TREASURY.kindCats.includes(c)) && inStockpile(s, idx(it.x, it.y, it.z | 0))) ids.push(it.id); });
    ids.sort((a, b) => a - b);
    for (const id of ids) {
      if (owed <= 0) break;
      const it = s.items[id], d = it && def('item', it.k);
      const per = d ? (d.value | 0) * TREASURY.kindPct : 0;
      if (!(per > 0)) continue;
      const n = Math.min(it.n, Math.ceil(owed / per));
      const b = take(s, id, n);
      if (b) { owed -= b.n * per; kind += b.n * per; }
    }
  }
  const kindCoins = Math.floor(kind / 1000);
  return { coins, kind: kindCoins, short: Math.max(0, value - coins - kindCoins) };
}

// C4.4: an old hold gains its treasury on load once ERAS2 is on (core/state.js runSubMigrations; dark until C4.7)
registerSubMigration('treasury', (s) => { if (!s.colony || s.colony.treasury) return false; ensureTreasury(s); return true; }, { flag: 'ERAS2', order: 70 });

export function installTradeCommands() { registerApplier('trade', tradeCmd); installDiplomacy(); installHaggle({ visitById, envoyOf, facOf: visitFaction }); /* v0.8 TRD */
  installEconomy({ visitFaction, stockCount, checkTrade, tradeCmd, sellPrice, treasuryOut, dropSpot: (s) => dropSpot(s) }); /* v0.9 ECO */ }
void forEachItem;
