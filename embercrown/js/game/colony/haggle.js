// v0.8 TRD: prizes, refusals, depot prices, haggling and goodwill of a trade (docs/FEATURES-v08.md F4; owner TRD).
// Every rule here runs only while TRADE2 is on (flags.js; tests and the debug URL ?trade2=1 use setTrade2), and only for a
// visit that carries `depot` (made by tradedepot.js startVisit under the flag), so a hold with it off, and an old visit,
// trades and hashes exactly as before.
//
// Saved on the visit (s.colony.trade.visits[], plain JSON):
//   depot   the trade depot's building id, or -1 (no reachable depot: prices TRADE2.noDepotPct)
//   haggle  [tries, fails, pct]: asks made, asks failed, the percent agreed for the next trade (0: none). Absent until the
//           first ask. `maxFails` failures end haggling for the visit; a won ask sets pct, a trade spends it.
// Haggling: an ask of pct (5, 10 or 20) is try number `tries`; it wins when hash3(visit.id, try, s.tick) % 100 < base +
// perSocial x Social of the broker - perPct x pct. The broker is the Envoy office holder (when an office of that id exists),
// else the best Social colonist standing within TRADE2.brokerR tiles of the depot, else trade.js envoyOf (the hold's best).
// A failed ask costs 1 goodwill with the visit's faction.
// Goodwill of a trade (instead of the flat +1): +1 when the trade is fair (the agreed haggle is within fairPct of the list
// prices); a gift (coins the caravan could not pay) +1 per giftPer coins (at least 1), at most giftMax; 0 for a hard bargain.

import { TRADE2 as FLAG } from '../core/flags.js';
import { TRADE2 as TD } from '../../data/trade2.js';
import { registerApplier } from '../core/commands.js';
import { hash3 } from '../people/peoplerec.js';
import { def } from './defs.js';
import { level } from '../people/skills.js';
import { holders } from './offices.js';
import { addGoodwill } from './factions.js';
import { categoryOf } from '../work/items.js';
import { catChain } from '../work/stockpiles.js';
import { tileOfW } from '../core/grid.js';

let FORCE = null;
/** Tests and the debug URL: true / false force the rules on or off; null follows flags.js TRADE2. */
export function setTrade2(on) { FORCE = on === null || on === undefined ? null : !!on; }
export const trade2On = () => (FORCE === null ? FLAG === true : FORCE);
/** A visit that trades by the TRADE2 rules (made under the flag). */
export const depotVisit = (v) => !!v && Number.isInteger(v.depot) && trade2On();

const traderOf = (v) => (v ? def('trader', v.trader) : null);
const chainOf = (k) => { try { return catChain(categoryOf(k)); } catch (_) { return []; } };
/** Does the trader row prize item kind k (its id or one of its categories)? */
export function prizedBy(t, k) {
  const p = t && Array.isArray(t.prizes) ? t.prizes : null;
  return !!p && (p.includes(k) || chainOf(k).some((c) => p.includes(c)));
}
/** Does the trader row refuse item kind k (one of its categories)? */
export function refusedBy(t, k) {
  const r = t && Array.isArray(t.refuses) ? t.refuses : null;
  return !!r && chainOf(k).some((c) => r.includes(c));
}
/** The haggle record [tries, fails, pct] (a copy of the default when absent). */
export const haggleOf = (v) => (v && Array.isArray(v.haggle) ? v.haggle : [0, 0, 0]);
export const haggleTriesLeft = (v) => { const h = haggleOf(v); return h[1] >= TD.haggle.maxFails ? 0 : Math.max(0, TD.haggle.tries - h[0]); };
export const hagglePct = (v) => haggleOf(v)[2] | 0;

/** Percent applied to what the hold pays a depot visit for `k` (100: as listed). */
export function buyPctOf(v) {
  if (!depotVisit(v)) return 100;
  const noDepot = v.depot < 0 ? 200 - TD.noDepotPct : 100;
  return Math.floor((noDepot * (100 - hagglePct(v))) / 100);
}
/** Percent applied to what a depot visit pays the hold for `k`. */
export function sellPctOf(v, k) {
  if (!depotVisit(v)) return 100;
  const t = traderOf(v);
  let p = v.depot < 0 ? TD.noDepotPct : 100;
  if (prizedBy(t, k)) p = Math.floor((p * TD.prizePct) / 100);
  return Math.floor((p * (100 + hagglePct(v))) / 100);
}

/** The colonist who haggles for visit v: the Envoy office holder, else the best Social at the depot, else `fallback`. */
export function brokerOf(s, v, fallback = null) {
  const hid = holders(s).envoy;
  if (hid !== undefined && hid !== null) { const c = s.col.find((x) => x.id === hid); if (c && !c.hp.dead) return c; }
  const b = v && v.depot >= 0 ? s.bld[v.depot] : null;
  if (b) {
    let best = null, bl = -1;
    for (const c of s.col) {
      if (c.hp.dead || c.hp.down || (c.z | 0) !== (b.z | 0)) continue;
      const x = tileOfW(c.x), y = tileOfW(c.y);
      if (Math.max(Math.abs(x - (b.x + 1)), Math.abs(y - (b.y + 1))) > TD.brokerR) continue;
      const lv = level(c, 'social');
      if (lv > bl) { best = c; bl = lv; }
    }
    if (best) return best;
  }
  return fallback;
}
/** Percent chance an ask of pct wins with a broker of Social `soc` (clamped 0..100). */
export const haggleChance = (soc, pct) => Math.max(0, Math.min(100, TD.haggle.base + TD.haggle.perSocial * (soc | 0) - TD.haggle.perPct * pct));

/**
 * The haggle command { visitId, pct }: one ask. Returns { ok, won, pct, left, ended, chance } or { ok: false, reason }.
 * `envoyOf` and `facOf` come from trade.js (passed in by installHaggle, so this file does not import trade.js).
 */
let hooks = { visitById: null, envoyOf: null, facOf: null };
export function haggleCmd(s, c) {
  if (!trade2On()) return { ok: false, reason: 'haggling comes in a later version' };
  const v = hooks.visitById ? hooks.visitById(s, c.visitId) : null;
  if (!v || s.tick >= v.until) return { ok: false, reason: 'no trader is visiting' };
  if (!depotVisit(v)) return { ok: false, reason: 'this caravan does not haggle' };
  if (Number.isInteger(v.arr) && s.tick < v.arr) return { ok: false, reason: 'the caravan is still on the road' };
  if (!TD.haggle.asks.includes(c.pct)) return { ok: false, reason: 'ask for 5, 10 or 20 percent' };
  const h = haggleOf(v).slice();
  if (h[1] >= TD.haggle.maxFails) return { ok: false, reason: 'they will not haggle again this visit' };
  if (h[0] >= TD.haggle.tries) return { ok: false, reason: 'no asks are left this visit' };
  const broker = brokerOf(s, v, hooks.envoyOf ? hooks.envoyOf(s) : null);
  const soc = broker ? level(broker, 'social') : 0;
  const chance = haggleChance(soc, c.pct);
  const tr = h[0];
  const won = hash3(v.id, tr, s.tick) % 100 < chance;
  h[0]++;
  if (won) h[2] = c.pct;
  else { h[1]++; addGoodwill(s, hooks.facOf ? hooks.facOf(s, v) : null, -1); }
  v.haggle = h;
  return { ok: true, won, pct: h[2], left: haggleTriesLeft(v), ended: h[1] >= TD.haggle.maxFails, chance, broker: broker ? broker.id : -1 };
}
/** Goodwill a depot trade earns: pct = the agreed haggle percent of the trade, gift = coins the caravan could not pay. */
export function tradeGoodwill(pct, gift) {
  if (gift > 0) return Math.max(1, Math.min(TD.giftMax, Math.floor(gift / TD.giftPer)));
  return (pct | 0) <= TD.fairPct ? 1 : 0;
}
/** trade.js installs the command with its lookups (idempotent). */
export function installHaggle(h) {
  hooks = { ...hooks, ...h };
  registerApplier('haggle', haggleCmd);
}
