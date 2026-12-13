// v0.9 VIS: the Guests list on Hold > Halls (owner VIS; only while GUESTS2 is on). Each guest staying at the tavern and
// the last ones who left: their kind's prop, name, kind and home, how long they stayed or have left, what became of
// them; a tap opens the row to show their life story and what they did here. Read-only (the stay and join questions are
// letters). Reads js/game/colony/guests.js guestsView; words gst2.* (js/ui/strings-en.js).
// t-keys: gst2.out.*
import { h, onTap } from './kit.js';
import { secHead } from './widgets.js';
import { t as $t } from './strings.js';
import { guests2On, guestsView } from '../game/colony/guests.js';
import { guestIcon } from '../engine/art/guests.js';

function row(r, now) {
  const sub = now
    ? (r.st === 'ask' ? $t('gst2.row.asking', { home: r.home }) : r.st === 'pet' ? $t('gst2.row.petition', { home: r.home }) : $t('gst2.row.staying', { home: r.home, n: r.left }))
    : $t('gst2.out.' + r.out, { home: r.home, n: r.days });
  const body = h('div.ec-gst2-body', { hidden: true },
    h('p.ec-gst2-story', { text: r.story }),
    h('p.ec-gst2-did', { text: $t('gst2.did', { what: r.did }) }));
  const head = h('button.ec-gst2-head', { type: 'button', 'aria-expanded': 'false', 'data-act': 'gst2-' + r.id },
    h('span.ec-gst2-ic', null, guestIcon(r.kindId, 40)),
    h('span.ec-gst2-t', null, h('span.ec-gst2-n', { text: `${r.name}, ${r.kind}` }), h('span.ec-gst2-s', { text: sub })));
  onTap(head, () => { const open = body.hidden; body.hidden = !open; head.setAttribute('aria-expanded', open ? 'true' : 'false'); });
  return h('div.ec-gst2-row', { 'data-row': 'gst2' }, head, body);
}

/** Append the Guests section to the Halls screen (el) while GUESTS2 is on. */
export function guestsSection(el, ctx) {
  if (!guests2On() || !ctx || !ctx.s) return;
  let v;
  try { v = guestsView(ctx.s); } catch (_) { return; }
  const sec = h('section.ec-gst2', null, secHead('merchant', $t('gst2.title'), { count: v.now.length }));
  if (!v.now.length && !v.past.length) sec.append(h('p.ec-note', { text: $t('gst2.none') }));
  for (const r of v.now) sec.append(row(r, true));
  if (v.past.length) {
    sec.append(h('h3.ec-sub', { text: $t('gst2.past') }));
    for (const r of v.past) sec.append(row(r, false));
  }
  el.append(sec);
}
