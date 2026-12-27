// The shared pieces of every menu (owner I; v0.7.0 menus pass). One visual system on the CSS tokens of style.css:
//   secHead(ic, title, { help, guide, count, right })  a section header: a pixel icon, the title, an optional count
//                                                and a "?" that opens a short explanation under the header
//                                                (guide: the Guide article its "More in the Guide" link opens)
//   tip(text, label, guideId)                     { btn, pop }: a 44 pt "?" and the explanation it toggles; with
//                                                guideId the explanation ends in a "More in the Guide" link
//   setGuideOpener(fn), openGuideAt(id, q)        v0.8 ENC: the shared way into the Guide (help.js points it at the
//                                                shell's ctx; DOM builders here and in sheet.js call it)
//   tiles(rows)                                   key numbers as stat tiles: [{ ic, label, value, sub, tone, act, fn }]
//   meter(label, pct, { value, tone, ic, mark })  a labelled bar (needs, mood, progress)
//   pill(text, tone, ic)                          a small chip (quality, status words)
//   irow({ ic, art, title, sub, right, rsub, tone, act, fn, aria })   a list row with an icon or pixel art
//   empty(ic, title, text, action)                an empty state that says what to do
//   heroCard({ art, ic, title, sub, chips, text })   the top card of a building, item or person sheet
// Pure DOM builders; nothing reads or writes sim state. Every tap target is >= 44 pt and text >= 14 px (style.css).
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';

// ---- v0.8 ENC (the Guide): one opener for every "?" that leads to the Guide (help.js sets it) ----
let guideOpener = null;
/** Set the function that opens the Guide: fn(articleId | null, query | null). */
export function setGuideOpener(fn) { guideOpener = typeof fn === 'function' ? fn : null; }
/** True when the Guide can be opened from here (a hold is on screen). */
export const canOpenGuide = () => !!guideOpener;
/** Open the Guide at an article (or its home); false when no opener is set. */
export function openGuideAt(id = null, q = null) { if (!guideOpener) return false; guideOpener(id, q); return true; }
/** The "More in the Guide" link: a 44 pt text button that opens the Guide at `id`. */
export function guideLink(id, label = null) {
  const b = h('button.ec-gd-link', { type: 'button', 'data-act': 'guide-link', 'data-guide': id }, h('span', { html: icon('book'), 'aria-hidden': 'true' }), h('span', { text: label || t('guide.moreIn') }));
  onTap(b, () => openGuideAt(id));
  return b;
}

/** A sideways strip with tabs past an edge fades on that edge (data-more, style.css), so the hidden ones read as more to swipe to. */
export function stripEdges(st) {
  const more = () => { const over = st.scrollWidth > st.clientWidth + 2; st.dataset.more = !over ? 'none' : (st.scrollLeft > 2 ? 'l' : '') + (st.scrollLeft + st.clientWidth < st.scrollWidth - 2 ? 'r' : '') || 'none'; };
  st.addEventListener('scroll', more, { passive: true });
  more(); requestAnimationFrame(more);
}

/** A first name for a list, with the family name's initial when two of the living share it ("Ninth S."). */
export function shortName(s, c) {
  const [a, ...rest] = c.name.split(' '), last = rest[rest.length - 1];
  return last && s && s.col.some((o) => o !== c && !(o.hp && o.hp.dead) && o.name.split(' ')[0] === a) ? `${a} ${last[0]}.` : a;
}

let tipSeq = 0;
/** A "?" button (44 pt) and the short explanation it shows and hides; guideId adds a "More in the Guide" link. */
export function tip(text, label = null, guideId = null) {
  const id = 'ec-tip-' + (++tipSeq);
  const pop = guideId ? h('div.ec-tip-pop', { id, hidden: true, role: 'note' }, h('span', { text }), guideLink(guideId)) : h('p.ec-tip-pop', { id, hidden: true, role: 'note', text });
  const btn = h('button.ec-tip', { type: 'button', 'data-act': 'tip', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': label || t('mx.whatIsThis') }, h('span.ec-tip-q', { text: '?' }));
  onTap(btn, () => { const open = pop.hidden; pop.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.classList.toggle('on', open); });
  return { btn, pop };
}

/** A section header: icon, title, an optional count chip and "?" help. Returns one block (header + its pop). */
export function secHead(ic, title, o = {}) {
  const tp = o.help ? tip(o.help, null, o.guide || null) : null;
  const head = h('div.ec-sh', { role: 'heading', 'aria-level': '3' },
    ic ? h('span.ec-sh-ic', { html: icon(ic) }) : null,
    h('span.ec-sh-t', { text: title }),
    o.count !== undefined && o.count !== null ? h('span.ec-sh-n', { text: String(o.count) }) : null,
    h('span.ec-sh-rule'),
    o.right || null,
    tp ? tp.btn : null);
  return tp ? h('div.ec-sh-wrap', null, head, tp.pop) : head;
}

/** Key numbers as a row of stat tiles. rows: [{ ic, label, value, sub, tone ('good'|'warn'|'bad'), act, fn }]. */
export function tiles(rows, o = {}) {
  const box = h('div.ec-tiles' + (o.cls ? '.' + o.cls : ''), { role: 'list' });
  for (const r of rows) {
    if (!r) continue;
    const kids = [
      h('span.ec-tile-top', null, r.ic ? h('span.ec-tile-ic', { html: icon(r.ic) }) : null, h('span.ec-tile-l', { text: r.label })),
      h('b.ec-tile-v' + (typeof r.value === 'string' && !/^[-+]?[\d,./% x]+$/.test(r.value) && r.value.length > 5 ? '.txt' : ''), { text: String(r.value) }),
      r.sub ? h('span.ec-tile-s', { text: r.sub }) : null,
    ];
    const cls = 'ec-tile' + (r.tone ? '.' + r.tone : '');
    if (r.fn) {
      const b = h('button.' + cls, { type: 'button', role: 'listitem', 'data-act': r.act || null, 'aria-label': `${r.label}: ${r.value}${r.sub ? ', ' + r.sub : ''}` }, ...kids);
      onTap(b, r.fn);
      box.append(b);
    } else box.append(h('div.' + cls, { role: 'listitem', 'aria-label': `${r.label}: ${r.value}${r.sub ? ', ' + r.sub : ''}` }, ...kids));
  }
  return box;
}

/** A labelled bar. pct 0..100; o.mark: a line at that percent (the break line); o.value: the number on the right. */
export function meter(label, pct, o = {}) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  const tone = o.tone || (p < 15 ? 'bad' : p < 35 ? 'warn' : 'good');
  return h('div.ec-meter.' + tone, { role: 'meter', 'aria-label': `${label} ${o.value !== undefined ? o.value : p}`, 'aria-valuenow': String(p), 'aria-valuemin': '0', 'aria-valuemax': '100' },
    o.ic ? h('span.ec-meter-ic', { html: icon(o.ic) }) : null,
    h('span.ec-meter-n', { text: label }),
    h('span.ec-meter-bar', null, h('i', { style: { width: p + '%' } }), o.mark !== undefined ? h('em', { style: { left: o.mark + '%' } }) : null),
    h('b.ec-meter-v', { text: String(o.value !== undefined ? o.value : p) }));
}

/** A small chip: quality, status, a reason. */
export const pill = (text, tone = '', ic = null) => h('span.ec-pill' + (tone ? '.' + tone : ''), null, ic ? h('span', { html: icon(ic) }) : null, h('span', { text }));

/** A list row with an icon (or a pixel-art node), a title and sub line, and a value on the right. With fn it is a button. */
export function irow(o) {
  const art = o.art || (o.ic ? h('span.ec-irow-ic', { html: icon(o.ic) }) : null);
  const kids = [
    art ? h('span.ec-irow-art', null, art) : null,
    h('span.ec-irow-t', null, h('span.ec-irow-n', { text: o.title }), o.sub ? h('span.ec-irow-s', { text: o.sub }) : null, o.chips && o.chips.length ? h('span.ec-irow-chips', null, ...o.chips) : null),
    o.right !== undefined && o.right !== null ? h('span.ec-irow-r', null, h('b', { text: String(o.right) }), o.rsub ? h('span', { text: o.rsub }) : null) : null,
    o.fn ? h('span.ec-irow-chev', { html: icon('chev'), 'aria-hidden': 'true' }) : null,
  ];
  const cls = 'ec-irow' + (o.tone ? '.' + o.tone : '');
  if (!o.fn) return h('div.' + cls, { role: 'listitem', 'data-row': o.act || null }, ...kids);
  const b = h('button.' + cls, { type: 'button', 'data-act': o.act || null, 'aria-label': o.aria || null }, ...kids);
  onTap(b, o.fn);
  return b;
}

/** An empty state: an icon, a line in bold, what to do. action: an optional button node. */
export const empty = (ic, title, text, action = null) => h('div.ec-empty', { role: 'note' },
  h('span.ec-empty-ic', { html: icon(ic || 'info') }), h('b.ec-empty-t', { text: title }), text ? h('p.ec-empty-p', { text }) : null, action);

/** The top card of a sheet: art (a canvas) or an icon, a title, a sub line, chips and a line of text. */
export function heroCard(o) {
  return h('div.ec-hero', null,
    h('span.ec-hero-art', null, o.art || h('span.ec-hero-ic', { html: icon(o.ic || 'info') })),
    h('div.ec-hero-t', null,
      o.title ? h('b.ec-hero-n', { text: o.title }) : null,
      o.sub ? h('span.ec-hero-s', { text: o.sub }) : null,
      o.chips && o.chips.length ? h('span.ec-hero-chips', null, ...o.chips) : null),
    o.text ? h('p.ec-hero-p', { text: o.text }) : null);
}
