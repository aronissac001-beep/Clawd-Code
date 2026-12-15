// v0.9 ECO (trade and economy): the Treasury section at the top of Hold > Stock (owner ECO; only while ECON2 is on).
// Coins (stored stacks plus the coffer), net worth, income and spending by season, the auto-sell limit (-/+), goods marked
// for export with how many to keep at home (-/+, remove, add from the stores), moving coffer coins to the vault, and what
// each visiting caravan wants or has plenty of. Reads js/game/colony/economy.js and trade.js; changes state only through
// the econ command. Words eco2.* (js/ui/strings-en.js). Targets 44 pt, text 14 px and up (css .ec-eco2-*).
// t-keys: eco2.*
import { h, onTap, icon } from './kit.js';
import { secHead, tiles } from './widgets.js';
import { t } from './strings.js';
import { def } from '../game/core/content.js';
import { SEASON_NAMES } from '../game/core/time.js';
import { idx } from '../game/core/grid.js';
import { inStockpile } from '../game/work/items.js';
import { colonyCoins, treasuryCoins, visitFaction } from '../game/colony/trade.js';
import { wealthOf } from '../game/colony/wealth.js';
import { econ2On, treasuryReport, seasonIdx, rootOf } from '../game/colony/economy.js';
import { ECON2 as E } from '../data/economy.js';
import { marketLine } from './tradeui.js';
import { groupDigits } from '../game/threat/causes.js';

const ITEM = (k) => (def('item', k) || { name: k }).name;
const seasonName = (q) => t('eco2.season', { season: SEASON_NAMES[((q % 4) + 4) % 4], year: Math.floor(q / 4) + 1 });
const sgn = (n) => (n > 0 ? '+' + n : String(n));
const send = (ctx, cmd) => { try { ctx.send(cmd); } catch (_) { /* refused */ } ctx.refreshSheet(); };
function stepper(ctx, act, label, value, dec, inc) {
  const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': act + '-minus', 'aria-label': t('eco2.less', { what: label }), html: icon('minus'), disabled: !dec });
  const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': act + '-plus', 'aria-label': t('eco2.more', { what: label }), html: icon('plus'), disabled: !inc });
  if (dec) onTap(minus, dec);
  if (inc) onTap(plus, inc);
  return h('span.ec-eco2-step', null, minus, h('b.ec-bill-n', { text: String(value) }), plus);
}
/** Stored kinds with a market (not coins), most plentiful first: [[k, n]]. */
function storedKinds(s) {
  const tot = new Map();
  for (const it of s.items) {
    if (!it || it.f || it.k === 'coins' || !rootOf(it.k)) continue;
    if (!inStockpile(s, idx(it.x, it.y, it.z | 0))) continue;
    tot.set(it.k, (tot.get(it.k) || 0) + it.n);
  }
  return [...tot].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/** Append the Treasury section (Hold > Stock) while ECON2 is on. */
export function treasurySection(el, ctx) {
  if (!econ2On() || !ctx || !ctx.s || !ctx.s.colony) return;
  const s = ctx.s;
  let rep;
  try { rep = treasuryReport(s); } catch (_) { return; }
  const sec = h('section.ec-eco2', { 'data-row': 'eco2' }, secHead('crown', t('eco2.title'), { help: t('eco2.help'), guide: 'rule.economy' }));
  const coins = colonyCoins(s), coffer = treasuryCoins(s);
  // v0.9.6: coins lying outside the stockpiles (a found chest, a dropped purse) do not count until hauled: say so
  let loose = 0;
  for (const it of s.items) if (it && it.k === 'coins' && !it.f && !inStockpile(s, idx(it.x, it.y, it.z | 0))) loose += it.n | 0;
  const cur = rep.seasons.find((x) => x.q === seasonIdx(s.tick));
  sec.append(tiles([
    { ic: 'crown', label: t('eco2.coins'), value: groupDigits(coins), sub: loose ? t('eco2.loose', { n: groupDigits(loose) }) : coffer ? t('eco2.inCoffer', { n: coffer }) : t('eco2.stacks') },
    { ic: 'banner', label: t('eco2.worth'), value: groupDigits(wealthOf(s)), sub: t('eco2.worthSub') },
    { ic: 'up', label: t('eco2.thisSeason'), value: sgn(cur ? cur.net : 0), tone: cur && cur.net < 0 ? 'warn' : null, sub: cur ? t('eco2.inOut', { a: cur.in + cur.mint, b: cur.out }) : t('eco2.quiet') },
  ], { cls: 'ec-eco2-tiles' }));
  if (coffer > 0) {
    const b = h('button.ec-act.ec-wide', { type: 'button', 'data-act': 'eco2-vault', text: t('eco2.vault', { n: Math.min(coffer, 500) }) });
    onTap(b, () => send(ctx, { t: 'econ', op: 'vault', n: Math.min(coffer, 500) }));
    sec.append(b);
  }

  // income and spending by season
  sec.append(h('h3.ec-sub', { text: t('eco2.ledger') }));
  if (!rep.seasons.length) sec.append(h('p.ec-note', { text: t('eco2.noLedger') }));
  else {
    const tb = h('div.ec-eco2-led', { role: 'table', 'aria-label': t('eco2.ledger') },
      h('div.ec-eco2-lr.hd', { role: 'row' }, ...['eco2.colSeason', 'eco2.colIn', 'eco2.colOut', 'eco2.colMint', 'eco2.colNet'].map((k) => h('span', { role: 'columnheader', text: t(k) }))));
    for (const r of rep.seasons) {
      tb.append(h('div.ec-eco2-lr', { role: 'row', 'data-q': String(r.q) },
        h('span', { role: 'cell', text: seasonName(r.q) }), h('span', { role: 'cell', text: String(r.in) }), h('span', { role: 'cell', text: String(r.out) }),
        h('span', { role: 'cell', text: String(r.mint) }), h('b' + (r.net < 0 ? '.neg' : ''), { role: 'cell', text: sgn(r.net) })));
    }
    sec.append(tb);
    const sold = rep.seasons.reduce((n, r) => n + r.auto, 0);
    if (sold) sec.append(h('p.ec-note', { text: t('eco2.autoSold', { n: sold }) }));
  }

  // auto-sell
  sec.append(h('h3.ec-sub', { text: t('eco2.autoTitle') }));
  const a = rep.auto;
  sec.append(h('div.ec-trade-row.ec-eco2-row', { 'data-row': 'eco2-auto' },
    h('span.ec-trade-n', null, h('b', { text: a ? t('eco2.autoOn', { n: a }) : t('eco2.autoOff') }), h('span', { text: t('eco2.autoNote') })),
    stepper(ctx, 'eco2-auto', t('eco2.autoTitle'), a,
      a > 0 ? () => send(ctx, { t: 'econ', op: 'auto', n: Math.max(0, a - E.autoStep) }) : null,
      a < E.autoMax ? () => send(ctx, { t: 'econ', op: 'auto', n: Math.min(E.autoMax, a + E.autoStep) }) : null)));

  // export goods
  sec.append(h('h3.ec-sub', { text: t('eco2.exportTitle') }));
  sec.append(h('p.ec-note', { text: t('eco2.exportNote') }));
  const stored = storedKinds(s), have = new Map(stored);
  for (const [k, keep] of rep.export) {
    const rm = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': 'eco2-unexport', 'aria-label': t('eco2.unexport', { name: ITEM(k) }), html: icon('x') });
    onTap(rm, () => send(ctx, { t: 'econ', op: 'export', k, keep: -1 }));
    const step = keep >= 50 ? 10 : 5;
    sec.append(h('div.ec-trade-row.ec-eco2-row', { 'data-k': k },
      h('span.ec-trade-n', null, h('b', { text: ITEM(k) }), h('span', { text: t('eco2.exportRow', { have: have.get(k) || 0, keep }) })),
      stepper(ctx, 'eco2-keep', t('eco2.keep', { name: ITEM(k) }), keep,
        keep > 0 ? () => send(ctx, { t: 'econ', op: 'export', k, keep: Math.max(0, keep - step) }) : null,
        keep < 9999 ? () => send(ctx, { t: 'econ', op: 'export', k, keep: Math.min(9999, keep + step) }) : null), rm));
  }
  const add = stored.filter(([k]) => !rep.export.some((x) => x[0] === k)).slice(0, 8);
  if (add.length) {
    const box = h('div.ec-eco2-add', { 'aria-label': t('eco2.addExport') });
    for (const [k, n] of add) {
      const b = h('button.ec-act.ec-eco2-chip', { type: 'button', 'data-act': 'eco2-export', 'data-k': k, text: t('eco2.addRow', { name: ITEM(k), n }) });
      onTap(b, () => send(ctx, { t: 'econ', op: 'export', k, keep: 0 }));
      box.append(b);
    }
    sec.append(h('p.ec-note', { text: t('eco2.addExport') }), box);
  }

  // the markets of the caravans here now
  const visits = (s.colony.trade && s.colony.trade.visits) || [];
  const live = visits.filter((v) => s.tick < v.until);
  if (live.length) {
    sec.append(h('h3.ec-sub', { text: t('eco2.markets') }));
    for (const v of live) {
      const tr = def('trader', v.trader) || { name: v.trader };
      sec.append(h('p.ec-eco2-mn', { text: tr.name }));
      const ln = marketLine(s, v, visitFaction(s, v));
      if (ln) sec.append(ln);
    }
  }
  el.append(sec);
}
