// v0.8 TRD: the trade sheet with the trade depot and haggling (docs/FEATURES-v08.md F4; owner TRD). letters.js openTrade
// hands over to openTrade2 while TRADE2 is on (haggle.js trade2On); the debug URL ?trade2=1 turns the rules on for this
// page (never saved). Reads state; changes it only by the commands trade, haggle and depotBring.
// Layout: two columns (Theirs | Yours) when the sheet is 700 px wide or more (a container query), else tabs "Theirs / Yours". Rows show a PRIZED or "refused" chip
// and 44 pt -/+ buttons ("Bring goods to depot" over yours); then the better-price buttons with the tries left. Offer stays at the foot, in view, with what the trade comes to.
// t-keys: trade2.*
import { h, onTap, icon } from './kit.js';
import { lockedWhy } from './architect.js';
import { itemThumb } from './thumbs.js';   // v0.8.7: each good shows its picture
import { t } from './strings.js';
import { def, all } from '../game/core/content.js';
import { TICKS_PER_HOUR } from '../game/core/time.js';
import { idx } from '../game/core/grid.js';
import { inStockpile } from '../game/work/items.js';
import { buyPrice, sellPrice, colonyCoins, visitFaction, checkTrade } from '../game/colony/trade.js';
import { trade2On, setTrade2, prizedBy, refusedBy, haggleOf, haggleTriesLeft, hagglePct } from '../game/colony/haggle.js';
import { saleHave } from '../game/work/tradedepot.js';
import { TRADE2 as TD } from '../data/trade2.js';
// ---- v0.9 ECO (trade and economy): price trends and the market line, only while ECON2 is on ----
import { econ2On, trendOf, marketView } from '../game/colony/economy.js';
/** v0.9 ECO: a good's price trend chip (an up or down arrow, its index), null when flat or off. */
function trendChip(s, v, fac, k) {
  if (!econ2On()) return null;
  let tr; try { tr = trendOf(s, v, fac, k); } catch (_) { return null; }
  if (!tr.dir) return null;
  return h('span.ec-eco2-trend' + (tr.dir > 0 ? '.up' : '.down'), { 'aria-label': t(tr.dir > 0 ? 'eco2.dear' : 'eco2.cheap', { n: tr.idx }), title: t(tr.dir > 0 ? 'eco2.dear' : 'eco2.cheap', { n: tr.idx }) },
    h('span.ec-eco2-ar', { html: icon('up'), 'aria-hidden': 'true' }), h('span', { text: t(tr.dir > 0 ? 'eco2.dearChip' : 'eco2.cheapChip', { n: tr.idx }) }));
}
/** v0.9 ECO: "They want ..." for visit v (null when off); what they have plenty of shows on the goods, as cheap. */
export function marketLine(s, v, fac) {
  if (!econ2On()) return null;
  let mv; try { mv = marketView(s, v, fac); } catch (_) { return null; }
  const nm = (c) => (def('itemCat', c) || { name: c }).name;
  return mv.wants.length ? h('div.ec-eco2-mkt', { 'data-row': 'eco2-market' }, h('p', null, h('b', { text: t('eco2.want') + ' ' }), h('span', { text: mv.wants.map(nm).join(', ') }))) : null;
}
/** v0.8.7: a good's 16 px art in a small well (null when the kind has no art of its own). */
function goodArt(g) {
  const d = g && g.k ? def('item', String(g.k).split(':')[0]) : null;
  const c = d ? itemThumb(d, 28, g.mat || null) : null;
  return h('span.ec-trade-art', { 'aria-hidden': 'true' }, c);   // an empty well keeps the rows aligned
}

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('trade2') === '1') setTrade2(true); } catch (_) { /* no location */ }

/** Does the trade sheet use the depot rules? */
export const tradeUiOn = () => trade2On();
const ITEM = (k) => (def('item', k) || { name: k }).name;
const cap = (x) => x.replace(/^./, (c) => c.toUpperCase());
// v0.9.4 W9-SHIP (ECON2): goods rows name their quality ("Masterwork oak table"), priced by it
const qualName = (g) => { if (!econ2On() || !g.q) return ''; const r = all('quality')[g.q]; return r ? r.name + ' ' : ''; };
const goodName = (g) => g.nm || cap(`${qualName(g)}${g.m ? (def('material', g.m) || { name: g.m }).name.toLowerCase() + ' ' : ''}${ITEM(g.k)}`);
const hoursTo = (s, tick) => Math.max(0, Math.ceil((tick - s.tick) / TICKS_PER_HOUR));
const catsOf = (k) => { const out = []; let c = (def('item', k) || {}).cat; const cats = all('itemCat'); while (c) { out.push(c); const r = cats.find((x) => x.id === c); c = r && r.parent; } return out; };
const deals = (tr, k) => catsOf(k).some((c) => (tr.buys || []).includes(c));
/** Stored stacks (not forbidden, in a stockpile) the trader buys or refuses, summed by kind and material. */
function storeGoods(s, tr) {
  const tot = new Map();
  for (const it of s.items) {
    if (!it || it.f || it.k === 'coins' || !(deals(tr, it.k) || refusedBy(tr, it.k))) continue;
    if (!inStockpile(s, idx(it.x, it.y, it.z | 0))) continue;
    const key = it.k + '|' + (it.m || '') + (econ2On() ? '|' + (it.q | 0) : '');   // v0.9.4 (ECON2): by quality
    tot.set(key, (tot.get(key) || 0) + it.n);
  }
  return [...tot].map(([key, n]) => { const [k, m, q] = key.split('|'); return q === undefined ? { k, m: m || null, n } : { k, m: m || null, q: +q, n }; }).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
}
/** The hold's goods laid out on the depot for visit v, summed by kind and material. */
function depotGoods(s, v) {
  const seen = new Map();
  for (const [id] of v.sale || []) { const it = s.items[id]; if (it && it.f) seen.set(it.k + '|' + (it.m || '') + (econ2On() ? '|' + (it.q | 0) : ''), econ2On() ? { k: it.k, m: it.m || null, q: it.q | 0 } : { k: it.k, m: it.m || null }); }
  return [...seen.values()].map((g) => ({ ...g, n: saleHave(s, v, g) })).filter((g) => g.n > 0).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
}

/** The trade sheet with the depot rules (visit v, already chosen by letters.js visitNow). */
export function openTrade2(ctx, v) {
  const s = ctx.s;
  const tr = def('trader', v.trader) || { name: v.trader, buys: [], sells: [] };
  const basket = { buy: new Map(), sell: new Map() };
  const ui = { tab: 'theirs' };
  const key = (g) => g.k + '|' + (g.m || '') + '|' + (g.q || 0);
  const fac = visitFaction(s, v);
  ctx.openSheet(t('trade2.title', { name: tr.name }), (el) => {
    const live = s.colony.trade && s.colony.trade.visits.includes(v) && s.tick < v.until;
    if (!live) { el.append(h('p.ec-note', { text: t('trade2.none') })); return; }
    const price = (side, g, n) => { try { return side === 'buy' ? buyPrice(s, v.trader, g.k, n, fac, v, g) : sellPrice(s, v.trader, g.k, n, fac, v, g); } catch (_) { return 0; } };
    const cmd = () => ({ t: 'trade', visitId: v.id, buy: [...basket.buy.values()].map((x) => ({ k: x.g.k, m: x.g.m || null, q: x.g.q || 0, n: x.n })), sell: [...basket.sell.values()].map((x) => (x.g.q === undefined ? { k: x.g.k, m: x.g.m || null, n: x.n } : { k: x.g.k, m: x.g.m || null, q: x.g.q | 0, n: x.n })) });
    let cost = 0, gain = 0;
    for (const [, x] of basket.buy) cost += price('buy', x.g, x.n);
    for (const [, x] of basket.sell) gain += price('sell', x.g, x.n);
    const net = Math.floor(gain / 10) - Math.ceil(cost / 10);
    // the coins and the time in one row: at first sight of the sheet the goods are in view
    const fact = (k, x) => h('div', null, h('span', { text: t(k) }), h('b', { text: String(x) }));
    el.append(h('div.ec-trd-facts', null, fact('trade2.yourCoins', colonyCoins(s)), fact('trade2.theirCoins', v.coins | 0), fact('trade2.leaves', t('trade2.hours', { n: hoursTo(s, v.until) }))));
    const road = Number.isInteger(v.arr) && s.tick < v.arr;
    if (road) el.append(h('p.ec-note.ec-trd-road', { text: t('trade2.onRoad', { n: hoursTo(s, v.arr) }) }));
    if (v.depot === -1) {
      const d = def('structure', 'tradepost'), go = d && !lockedWhy(s, d) ? h('button.ec-act', { type: 'button', 'data-act': 'trade-build', text: t('trade2.build') }) : null;
      if (go) onTap(go, () => ctx.startTool({ kind: 'place', def: 'tradepost' }));
      el.append(h('div.ec-trd-nodepot', null, h('p.ec-note.ec-trd-road', { text: t('trade2.noDepot') }), go));
    }
    const mline = marketLine(s, v, fac); if (mline) el.append(mline);   // v0.9 ECO

    const row = (side, g, have, chip) => {
      const k = key(g), cur = basket[side].get(k), n = cur ? cur.n : 0, step = have >= 50 ? 10 : 1;
      const p1 = price(side, g, 1), each = p1 % 10 ? (p1 / 10).toFixed(1) : String(p1 / 10);
      // v0.9.4 polish: the prized and trend chips sit under the name, so a narrow phone keeps room for the name
      const tags = [chip === 'prized' ? h('span.ec-trd-chip', { text: t('trade2.prized') }) : null, chip === 'refused' ? null : trendChip(s, v, fac, g.k)].filter(Boolean);
      const name = h('span.ec-trade-n', null, h('b', { text: goodName(g) }), h('span', { text: t('trade2.each', { have, each }) }), tags.length ? h('span.ec-trd-tags', null, ...tags) : null);
      if (chip === 'refused') return h('div.ec-trade-row.ec-trd-refused', { 'data-k': g.k }, goodArt(g), name, h('span.ec-trd-chip.no', { text: t('trade2.refused') }));
      const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `${side}-minus`, 'aria-label': t('trade2.less'), html: icon('minus'), disabled: n <= 0 || road });
      const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `${side}-plus`, 'data-k': g.k, 'aria-label': t('trade2.more'), html: icon('plus'), disabled: n >= have || road });
      onTap(minus, () => { const m = Math.max(0, n - step); if (m) basket[side].set(k, { g, n: m }); else basket[side].delete(k); ctx.refreshSheet(); });
      onTap(plus, () => { basket[side].set(k, { g, n: Math.min(have, n + step) }); ctx.refreshSheet(); });
      return h('div.ec-trade-row', { 'data-k': g.k }, goodArt(g), name, minus, h('b.ec-bill-n', { text: String(n) }), plus);
    };
    // the two columns (tabs on a narrow screen)
    const tabs = h('div.ec-seg.ec-trd-tabs', { role: 'tablist' });
    for (const id of ['theirs', 'yours']) {
      const b = h('button.ec-seg-b' + (ui.tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'data-act': `tab-${id}`, 'aria-selected': ui.tab === id ? 'true' : 'false', text: t(id === 'theirs' ? 'trade2.theirGoods' : 'trade2.yours') });
      onTap(b, () => { ui.tab = id; ctx.refreshSheet(); });
      tabs.append(b);
    }
    const theirs = h('div.ec-trd-col' + (ui.tab === 'theirs' ? '' : '.off'), { 'data-col': 'theirs' }, h('h3.ec-sub', { text: t('trade2.theirGoods') }));
    const stock = (v.stock || []).filter((g) => g.n > 0);
    if (!stock.length) theirs.append(h('p.ec-note', { text: t('trade2.soldOut') }));
    for (const g of stock) theirs.append(row('buy', g, g.n, null));
    const atDepot = v.depot >= 0;
    const yours = h('div.ec-trd-col' + (ui.tab === 'yours' ? '' : '.off'), { 'data-col': 'yours' }, h('h3.ec-sub', { text: atDepot ? t('trade2.yourGoods') : t('trade2.yourStores') }));
    const mine = atDepot ? depotGoods(s, v) : storeGoods(s, tr).filter((g) => !refusedBy(tr, g.k));
    if (atDepot) {
      const bring = h('button.ec-act.ec-wide', { type: 'button', 'data-act': 'trade-bring', text: t('trade2.bring') });
      onTap(bring, () => openBring(ctx, v));
      yours.append(bring);
    }
    if (!mine.length) yours.append(h('p.ec-note', { text: atDepot ? t('trade2.nothingOnDepot') : t('trade2.nothingToSell') }));
    for (const g of mine) yours.append(row('sell', g, g.n, refusedBy(tr, g.k) ? 'refused' : prizedBy(tr, g.k) ? 'prized' : null));
    for (const g of storeGoods(s, tr).filter((x) => refusedBy(tr, x.k)).slice(0, 6)) yours.append(row('sell', g, g.n, 'refused'));
    el.append(h('div.ec-trd-wrap', null, tabs, h('div.ec-trd-cols', null, theirs, yours)));

    // haggling, the note, and the offer: it stays in view under the goods, and says what it comes to
    let gift = 0;
    try { const chk = checkTrade(s, cmd()); gift = chk && chk.gift ? chk.gift : 0; } catch (_) { gift = 0; }
    const left = haggleTriesLeft(v), pct = hagglePct(v), done = haggleOf(v)[1] >= TD.haggle.maxFails;
    const asks = h('div.ec-trd-asks');
    for (const p of TD.haggle.asks) {
      const b = h('button.ec-act', { type: 'button', 'data-act': `ask-${p}`, text: t('trade2.ask', { n: p }), disabled: !left || road || !Number.isInteger(v.depot) });
      onTap(b, () => {
        // v0.8.5: the ask's outcome is read when the sim has made it (in the worker, a patch later)
        ctx.send({ t: 'haggle', visitId: v.id, pct: p }, null, false, (r) => { if (r && r.ok) { ctx.toast(r.won ? t('trade2.won', { n: r.pct }) : t('trade2.lost')); ctx.refreshSheet(); } });
        ctx.refreshSheet();
      });
      asks.append(b);
    }
    el.append(h('h3.ec-sub', { text: t('trade2.askTitle') }), asks, h('p.ec-note.ec-trd-left', { text: done ? t('trade2.noAsks') : t('trade2.asksLeft', { n: left }) + (pct ? ' - ' + t('trade2.agreed', { n: pct }) : '') }));
    const offer = h('button.ec-act.primary.ec-wide', { type: 'button', 'data-act': 'trade-offer', 'data-net': String(net), text: !basket.buy.size && !basket.sell.size ? t('trade2.offer') : net >= 0 ? t('trade2.offerGet', { n: net }) : t('trade2.offerPay', { n: -net }), disabled: (!basket.buy.size && !basket.sell.size) || road });
    onTap(offer, () => {
      ctx.send(cmd(), null, false, (r) => {
        if (r && r.ok && r.refused) { const why = String(r.reason || ''); ctx.toast(cap(why) + (/[.!?]$/.test(why) ? '' : '.')); ctx.closeSheet(); return; }
        if (r && r.ok) { ctx.toast(t('trade2.done')); basket.buy.clear(); basket.sell.clear(); ctx.refreshSheet(); }
      });
    });
    el.append(h('p.ec-note', { text: `${tr.text || ''} ${t('trade2.note')}`.trim() }),
      h('div.ec-trd-foot', null, gift > 0 ? h('p.ec-note', { text: t('trade2.balanceGift', { n: Math.max(0, v.coins | 0) }) }) : null, offer));
  }, { back: true, detent: 'large', guide: 'rule.trade_depot' });   // v0.8 W2-SHIP (glue): the "?" opens the depot article
}

/** The "Bring goods to depot" sheet: per stored good, -/+ the number wanted on the depot (command depotBring). */
export function openBring(ctx, v) {
  const s = ctx.s;
  const tr = def('trader', v.trader) || { buys: [] };
  ctx.openSheet(t('trade2.bringTitle'), (el) => {
    el.append(h('p.ec-note', { text: t('trade2.bringNote') }));
    const goods = storeGoods(s, tr).filter((g) => !refusedBy(tr, g.k));
    for (const g of (v.bring || [])) if (!goods.some((x) => x.k === g[0] && (x.m || null) === g[1])) goods.push({ k: g[0], m: g[1], n: 0 });
    if (!goods.length) { el.append(h('p.ec-note', { text: t('trade2.bringNone') })); return; }
    for (const g of goods) {
      const row = (v.bring || []).find((r) => r[0] === g.k && r[1] === (g.m || null)), want = row ? row[2] : 0, on = saleHave(s, v, g);
      const step = g.n >= 50 ? 10 : 1;
      const send = (n) => { const r = ctx.send({ t: 'depotBring', visitId: v.id, k: g.k, ...(g.m ? { m: g.m } : {}), n }); if (r && !r.ok && r.reason) ctx.toast(cap(String(r.reason)) + '.'); ctx.refreshSheet(); };
      const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bring-minus', 'aria-label': t('trade2.less'), html: icon('minus'), disabled: want <= 0 });
      const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'bring-plus', 'data-k': g.k, 'aria-label': t('trade2.more'), html: icon('plus'), disabled: want >= g.n + on });
      onTap(minus, () => send(Math.max(0, want - step)));
      onTap(plus, () => send(Math.min(g.n + on, want + step)));
      el.append(h('div.ec-trade-row', { 'data-k': g.k }, goodArt(g), h('span.ec-trade-n', null, h('b', { text: goodName(g) }), h('span', { text: t('trade2.bringRow', { store: g.n, on }) })),
        prizedBy(tr, g.k) ? h('span.ec-trd-chip', { text: t('trade2.prized') }) : null, minus, h('b.ec-bill-n', { text: String(want) }), plus));
    }
  }, { back: true, guide: 'rule.trade_depot' });
}
