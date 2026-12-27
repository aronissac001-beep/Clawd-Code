// v0.9 CMB: the battle UI (owner CMB; only while COMBAT2 is on: js/game/threat/wear.js combat2On).
//   battlesSection(el, ctx)       the Battles list at the foot of People > Squads: each fight's report, newest first; a
//                                 tap opens the row to its plain-words lines (who fought, notable blows, wounds, the
//                                 fallen, kills, those who fled, broken armour, the gear left behind)
//   retreatButton(ctx, squadId)   a squad card's Retreat button: the `order` command (squad, kind 'retreat') sends its
//                                 drafted members to the Safe area (or the hold centre)
//   woundsSection(el, c)          the health tab's wounds by body part in plain words (people/health.js woundsByPart);
//                                 true when it drew them (the caller then skips the old flat list)
//   wornNote(el, c)               the health tab's note of worn armour flagged for repair (threat/wear.js)
// Read-only views; the only change is the Retreat command. Words: cmb2.* (js/ui/strings-en.js).
// t-keys: cmb2.result.*
import { h, onTap } from './kit.js';
import { secHead } from './widgets.js';
import { t as $t } from './strings.js';
import { def } from '../game/core/content.js';
import { combat2On, wearOf, needsRepair } from '../game/threat/wear.js';
import { battleReports } from '../game/threat/battlelog.js';
import { woundsByPart } from '../game/people/health.js';
import { stateSection } from './alchui.js';   // v0.10.3 AUI: what a mixture has done to them

function row(r) {
  const body = h('div.ec-cmb2-body', { hidden: true }, ...r.lines.map((x) => h('p.ec-cmb2-line', { text: x })));
  const head = h('button.ec-cmb2-head', { type: 'button', 'aria-expanded': 'false', 'data-act': 'cmb2-rep-' + r.id },
    h('span.ec-cmb2-t', null, h('span.ec-cmb2-n', { text: r.title }), h('span.ec-cmb2-s', { text: $t('cmb2.row', { day: r.day + 1, result: $t('cmb2.result.' + r.result) }) })));
  onTap(head, () => { const open = body.hidden; body.hidden = !open; head.setAttribute('aria-expanded', open ? 'true' : 'false'); });
  return h('div.ec-cmb2-row', { 'data-row': 'cmb2' }, head, body);
}

/** Append the Battles list (COMBAT2 only). */
export function battlesSection(el, ctx) {
  if (!combat2On() || !ctx || !ctx.s) return;
  const list = battleReports(ctx.s);
  const sec = h('section.ec-cmb2', null, secHead('sword', $t('cmb2.battles'), { count: list.length }));
  if (!list.length) sec.append(h('p.ec-note', { text: $t('cmb2.none') }));
  for (const r of list) sec.append(row(r));
  el.append(sec);
}

/** A squad card's Retreat button (COMBAT2 only; null otherwise). */
export function retreatButton(ctx, id) {
  if (!combat2On()) return null;
  const b = h('button.ec-act.ec-cmb2-retreat', { type: 'button', 'data-act': `sq${id}-retreat`, text: $t('cmb2.retreat') });
  onTap(b, () => { ctx.send({ t: 'order', kind: 'retreat', squad: id }, $t('cmb2.retreating')); ctx.refreshSheet(); });
  return b;
}

/** The health tab's wounds by body part (COMBAT2 only). true when drawn. */
export function woundsSection(el, c) {
  if (!combat2On() || !c || !c.hp) return false;
  stateSection(el, c);   // v0.10.3 AUI: 'Turned into a hare, 40 min left'
  const parts = woundsByPart(c);
  el.append(parts.length ? h('h3.ec-sub', { text: $t('cmb2.wounds') }) : h('p.ec-note', { text: $t('cmb2.noWounds') }));
  for (const p of parts) {
    el.append(h('div.ec-cmb2-part', { role: 'group', 'aria-label': p.name },
      h('b.ec-cmb2-pn', { text: p.name.charAt(0).toUpperCase() + p.name.slice(1) }),
      ...p.lines.map((x) => h('p.ec-cmb2-w' + (/bleeding|infected|not set/.test(x) ? '.bad' : ''), { text: x }))));
  }
  wornNote(el, c);
  return true;
}
/** Worn armour flagged for repair. */
export function wornNote(el, c) {
  const sl = c.gear && c.gear.slots;
  if (!sl) return;
  const worn = [];
  for (const k of ['head', 'body', 'outer', 'feet', 'hands']) { const b = sl[k]; if (b && typeof b === 'object' && needsRepair(b)) worn.push(`${((def('item', b.k) || {}).name || b.k)} (${$t('cmb2.wear', { n: wearOf(b) })})`); }
  if (worn.length) el.append(h('p.ec-note.ec-cmb2-worn', { text: $t('cmb2.worn', { list: worn.join(', ') }) }));
}
