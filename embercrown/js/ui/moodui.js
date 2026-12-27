// v0.8 NOB: the strange mood banner and checklist card (docs/FEATURES-v08.md F7; owner NOB). Logic:
// js/game/people/seizures.js moodView (pure). Shown while NOBLES2 is on (seizures.js nobles2On; the debug URL
// ?nobles2=1 turns it on for the page, as tests do with setNobles2).
//
//   moodBanner(ctx, colId)   a 44 pt banner for the colonist's sheet ("Inspired: Ama claims the mason's workshop - 2 of
//                            4 materials"), or null when that colonist is not in a mood
//   moodPeek(ctx, colId)     the peek card's mood line (in place of the job line) and its action ("Inspired 2/4")
//   openMoodCard(ctx)        the checklist card: each material with what was fetched, Wanted when none is in stock,
//                            "Find in stock" (centres on the nearest stack and selects it) and "Buy" (the trade sheet)
import { h, onTap } from './kit.js';
import { def } from '../game/core/content.js';
import { t } from './strings.js';
import { moodView, nobles2On, setNobles2 } from '../game/people/seizures.js';
import { openTrade } from './letters.js';

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('nobles2') === '1') setNobles2(true); } catch (_) { /* no location */ }

const matName = (k, m) => {
  if (k === 'token') return t('nob2.token');
  const it = def('item', k) || { name: k }, md = m ? def('material', m) : null;
  return `${md ? md.name + ' ' : ''}${md ? it.name.toLowerCase() : it.name}`;
};
/** The banner line for a mood view. */
export function moodLine(v) {
  const where = v.bench ? v.bench.toLowerCase() : t('nob2.noWorkshop');
  return v.phase === 'make'
    ? t('nob2.bannerMake', { mood: v.name, who: v.who, where, pct: v.workPct })
    : t('nob2.bannerGather', { mood: v.name, who: v.who, where, done: v.done, total: v.total });
}
/** The banner for colonist colId, or null (no mood, another colonist, or NOBLES2 off). */
export function moodBanner(ctx, colId) {
  if (!nobles2On()) return null;
  const v = moodView(ctx.s);
  if (!v || v.colId !== colId) return null;
  const b = h('button.ec-mood-banner', { type: 'button', 'data-act': 'mood-card', 'data-mood': v.kind }, h('span.ec-mood-banner-t', { text: moodLine(v) }));
  onTap(b, () => openMoodCard(ctx));
  return b;
}
/** For the colonist's peek card: { line, act: [label, fn, 'mood-card'] }, or null (no mood, another colonist, NOBLES2 off). */
export function moodPeek(ctx, colId) {
  if (!nobles2On()) return null;
  const v = moodView(ctx.s);
  if (!v || v.colId !== colId) return null;
  const label = v.phase === 'make' ? t('nob2.actMake', { mood: v.name, pct: v.workPct }) : t('nob2.actGather', { mood: v.name, done: v.done, total: v.total });
  return { line: moodLine(v), act: [label, () => openMoodCard(ctx), 'mood-card'] };
}
/** The nearest stack of (k, m) to the colonist, or null. */
function nearestOf(s, v, k, m) {
  const c = s.col.find((x) => x.id === v.colId);
  let best = null, bd = Infinity;
  for (const it of s.items) {
    if (!it || it.f || it.k !== k || (m && it.m !== m)) continue;
    const d = c ? Math.abs(it.x - Math.floor(c.x / 32)) + Math.abs(it.y - Math.floor(c.y / 32)) + 4 * Math.abs((it.z | 0) - (c.z | 0)) : it.id;
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
/** The checklist card. */
export function openMoodCard(ctx) {
  const s = ctx.s;
  if (!moodView(s)) { ctx.toast(t('nob2.noMood')); return; }
  const v0 = moodView(s);
  ctx.openSheet(t('nob2.cardTitle', { mood: v0.name, who: v0.who }), (outer) => {
    const v = moodView(s);
    const el = h('div.ec-strange-card');
    outer.append(el);
    if (!v) { el.append(h('p.ec-note', { text: t('nob2.noMood') })); return; }
    el.append(h('p.ec-mood-lead', { text: moodLine(v) }));
    if (v.dead) el.append(h('p.ec-note', { text: t('nob2.grief', { dead: v.dead }) }));
    el.append(h('h3.ec-sub', { text: v.phase === 'make' ? t('nob2.making') : t('nob2.gathering') }));
    const list = h('div.ec-mood-list', { role: 'list' });
    for (const r of v.rows) {
      const ok = r.got >= r.n, pct = Math.min(100, Math.round((r.got * 100) / Math.max(1, r.n)));
      const state = ok ? t('nob2.fetched') : r.wanted ? t('nob2.wanted') : t('nob2.inStock', { have: r.have });
      const row = h('div.ec-mood-row.' + (ok ? 'good' : r.wanted ? 'bad' : 'wait'), { role: 'listitem', 'data-row': r.k },
        h('div.ec-mood-row-h', null, h('span.ec-mood-n', { text: matName(r.k, r.m) }), h('b.ec-mood-c', { text: `${r.got}/${r.n}` })),
        h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })),
        h('span.ec-mood-s', { text: state }));
      if (!ok && r.k !== 'token') {
        const acts = h('div.ec-rchips', { style: { justifyContent: 'flex-start' } });
        const it = nearestOf(s, v, r.k, r.m);
        if (it) {
          const b = h('button.ec-rchip.second', { type: 'button', 'data-act': 'mood-find', text: t('nob2.findInStock') });
          onTap(b, () => { ctx.closeSheet(); ctx.centerOn(it.x * 32 + 16, it.y * 32 + 16); ctx.select({ kind: 'item', id: it.id }); });
          acts.append(b);
        }
        const buy = h('button.ec-rchip.second', { type: 'button', 'data-act': 'mood-buy', text: t('nob2.buy') });
        onTap(buy, () => openTrade(ctx));
        acts.append(buy);
        row.append(acts);
      }
      list.append(row);
    }
    el.append(list);
    el.append(h('div.ec-facts', null,
      h('div.ec-fact', null, h('span', { text: t('nob2.workshop') }), h('b', { text: v.bench || t('nob2.noWorkshop') })),
      h('div.ec-fact', null, h('span', { text: t('nob2.timeLeft') }), h('b', { text: v.phase === 'make' ? t('nob2.workingPct', { pct: v.workPct }) : t('nob2.days', { days: v.daysLeft }) }))));
    el.append(h('p.ec-note', { text: t('nob2.cardNote') }));
    const acts = h('div.ec-peek-acts');
    const c = s.col.find((x) => x.id === v.colId);
    if (c) {
      const b = h('button.ec-act', { type: 'button', 'data-act': 'mood-locate', text: t('nob2.showThem') });
      onTap(b, () => { ctx.closeSheet(); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); });
      acts.append(b);
    }
    el.append(acts);
  }, { push: true });
}
