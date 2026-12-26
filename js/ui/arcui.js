// v0.11 ARC: small pieces of screen for the arc tower and for mixtures people carry (owner ARC). Read-only views; a change is a command.
//   carriesText(c)        'Carries flask of emberfire (3)': the flask and coated arrows someone has, and a potion in their hand; ''
//   handRow(el, ctx, c)   the potion in their hand as a row of the Gear tab (colonistui.js), above what they wear
//   carerSwitch(ctx, act) carers bring a healing potion unasked: the switch on People > Squads, null before Mixtures
//   arcRows(ctx)          the arc towers of the Defence plan: a line each, and the button that helps a still one
import { h, onTap } from './kit.js';
import { t } from './strings.js';
import { mixItemName, mixThumb } from './alchui.js';
import { secHead, irow } from './widgets.js';
import { modernFix } from './modernui.js';
import { carried, rulesOf } from '../game/threat/mixuse.js';
import { mixOf, mixesOn } from '../game/colony/alchemy.js';
import { DELIVERY } from '../data/alchemy.js';
import { arcTowers, arcWhy, shotsLeft } from '../game/defence/arctower.js';

const KINDS = Object.freeze(Object.fromEntries(Object.values(DELIVERY).map((d) => [d.item, d.id])));
const low = (x) => String(x).charAt(0).toLowerCase() + String(x).slice(1);
const name = (k, key) => mixItemName(k, key) || k;
/** The mixture someone has in their hands for somebody (or to drink), or null: { k, key, n }. */
export function inHand(c) {
  const b = c && c.job && c.job.carry, key = b && KINDS[b.k] ? mixOf(b) : null;
  return key ? { k: b.k, key, n: b.n | 0 } : null;
}
export function carriesText(s, c) {
  const l = [], x = inHand(c);
  if (x) l.push(name(x.k, x.key));
  for (const q of carried(s, c)) { const n = low(name(q.way === 'throw' ? 'flask' : 'coated', q.key)); l.push(q.n > 1 ? t('arc.many', { what: n, n: q.n }) : n); }
  return l.length ? t('arc.carries', { what: l.map(low).join(', ') }) : '';
}
export function handRow(el, ctx, c) {
  const x = inHand(c);
  if (x) el.append(secHead('up', t('arc.inHand')), h('div', { role: 'list' }, irow({ art: mixThumb(x.k, x.key, 32) || undefined, title: name(x.k, x.key), sub: t('arc.inHandSub'), right: String(x.n) })));
}
export function carerSwitch(ctx, act) {
  if (!mixesOn(ctx.s)) return null;
  const on = rulesOf(ctx.s).heal;
  const b = h('button.ec-row.ec-toggle.ec-swrow' + (on ? '.on' : ''), { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': act },
    h('span.ec-row-n', null, t('arc.carers'), h('span.ec-row-help', { text: on ? t('arc.carers.on') : t('arc.carers.off') })), h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => { ctx.send({ t: 'mixRule', on: !on }); ctx.refreshSheet(); });
  return b;
}
export function arcRows(ctx) {
  const s = ctx.s, out = [];
  for (const b of arcTowers(s)) {
    const w = arcWhy(s, b), fix = w && w.fix ? modernFix(ctx, b, w.fix, w.args) : null, n = shotsLeft(s, b);
    out.push(h('p.ec-note', { 'data-arc': String(b.id), text: w ? t('arc.still', { id: b.id, why: w.text }) : t('arc.ready', { id: b.id, n }) }));
    if (fix) { const x = h('button.ec-act', { type: 'button', 'data-act': 'arc-fix-' + b.id, text: fix.label }); onTap(x, () => { if (ctx.closeSheet) ctx.closeSheet(); fix.run(); }); out.push(h('div.ec-row', null, x)); }
  }
  return out;
}
