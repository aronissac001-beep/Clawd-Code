// Research by era (owner I; EMBERCROWN-CITY.md 8.1, step C4.6; moved from holdui.js researchTab). The Hold sheet's
// Research tab: the current research and its bar, an era strip (one segment per era, with "known of total" or
// "Locked"), and the selected era's tech cards. A locked era says what opens it (8.1: its tier, or its scale where
// the row has one) instead of a grid of dead cards, so any tech is at most 2 taps from the tab: its era, then its
// card. Read-only view of state; starting research is the 'research' command (C3).
//   researchPane(el, ctx)  render the tab into el
//   eraView(s)             [{ id, name, open, rule, known, total }]: the strip's rows (pure; tests)
// The Crown era shows once ERAS2 is on (flags.js, C4.7; ?eras2=1 before it), or once the hold knows or studies a
// Crown tech, so a v0.5.3 hold sees no change while the era is dark.
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { groupDigits } from '../game/threat/causes.js';
import { def, all } from '../game/core/content.js';
import { hasTech, costOf, eraOpen } from '../game/colony/research.js';
import { tierView } from '../game/colony/tiers.js';
import { whenOf } from '../game/colony/verbs/discovery.js';
import { STAGE } from './stage.js';
import * as FLAGS from '../game/core/flags.js';
import { know2, treePane } from './techtree.js';   // v0.10 TREE: the research tree while KNOW2 is on

const S2 = STAGE !== '1a' && STAGE !== '1b';
/** UI memory (never saved): the era on show; null picks the era of the current research or the first unfinished. */
const mem = { era: null };
// The era strip's words (strings-en.js research.* rows).
const WORDS = {
  get locked() { return t('research.locked'); },
  known: (k, n) => t('research.known', { k, n }),
  rule: (era, tier, scale) => (scale ? t('research.ruleScale', { era, tier, scale }) : t('research.rule', { era, tier })),
  now: (tier) => t('research.now', { tier }),
  get strip() { return t('research.strip'); },
};
const cap = (x) => String(x || '').replace(/^./, (c) => c.toUpperCase());
const tierName = (id) => { const d = def('tier', id); return (d && d.name) || cap(id); };
const scaleName = (id) => { if (!id) return null; let d = null; try { d = def('scale', id); } catch (_) { d = null; } return (d && d.name) || cap(id); };

/** Whether the Crown era (and later dark eras) is on show: the flag, its debug URL, or a hold already in it. */
function eraShown(s, era) {
  if (era.id !== 'crown') return true;
  if (FLAGS.ERAS2 === true) return true;
  try { if (globalThis.location && new URLSearchParams(globalThis.location.search).get('eras2') === '1') return true; } catch (_) { /* no location */ }
  const r = (s.colony && s.colony.research) || {};
  return all('tech').some((x) => x.era === era.id && (hasTech(s, x.id) || r.cur === x.id));
}

/** The era strip's rows: id, name, open, the opening rule's text, known and total techs. */
export function eraView(s) {
  return all('era').filter((e) => eraShown(s, e)).map((e) => {
    const techs = all('tech').filter((x) => x.era === e.id);
    const name = e.name || cap(e.id);
    return { id: e.id, name, open: eraOpen(s, e.id), rule: WORDS.rule(name, tierName(e.tier), scaleName(e.scale)), known: techs.filter((x) => hasTech(s, x.id)).length, total: techs.length };
  });
}

/** The era shown when none is picked: the current research's, else the first open era with a tech left, else the last open. */
function pickEra(s, eras) {
  const r = (s.colony && s.colony.research) || {};
  const cur = r.cur ? def('tech', r.cur) : null;
  if (mem.era && eras.some((e) => e.id === mem.era)) return mem.era;
  if (cur && eras.some((e) => e.id === cur.era)) return cur.era;
  const left = eras.find((e) => e.open && e.known < e.total);
  if (left) return left.id;
  const open = eras.filter((e) => e.open);
  return (open.length ? open[open.length - 1] : eras[0] || { id: null }).id;
}

/** The Research tab (7.12, C4.6): the current research, the era strip and the era's cards. */
export function researchPane(el, ctx) {
  const s = ctx.s;
  if (!S2) { el.append(h('p.ec-note', { text: t('holdui.researchComesWithThe') })); return; }
  if (know2()) { treePane(el, ctx); return; }   // v0.10 TREE
  const r = s.colony.research || { cur: null, pts: 0 };
  const cur = r.cur ? def('tech', r.cur) : null;
  const study = s.bld.some((b) => b && b.st === 'done' && (b.def === 'study' || b.def === 'scriptorium'));
  if (cur) {
    const cost = Math.max(1, costOf(s, cur)), pct = Math.min(100, Math.round((r.pts * 100) / cost));
    el.append(h('div.ec-research-cur', null, h('b', { text: t('holdui.researching', { name: cur.name }) }), h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })), h('span', { text: t('holdui.ofLore', { pts: r.pts, cost }) })));
  } else el.append(h('div.ec-cover.warn', { role: 'status' }, h('span', { html: icon('book') }), h('span', { text: study ? t('hold.research.none', { lore: groupDigits(s.colony.lore | 0) }) : t('hold.research.noStudy') })));
  if (cur && !study) el.append(h('p.ec-note', { text: t('hold.research.noStudy') }));

  const eras = eraView(s);
  if (!eras.length) return;
  const pick = pickEra(s, eras);
  const strip = h('div.ec-seg.ec-era-strip', { role: 'radiogroup', 'aria-label': WORDS.strip, 'data-row': 'era-strip' });
  for (const e of eras) {
    const on = e.id === pick;
    const b = h('button.ec-seg-b.ec-era' + (on ? '.on' : '') + (e.open ? '' : '.locked'), { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'era-' + e.id, 'data-open': e.open ? '1' : '0', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: '1.15', padding: '4px 2px' } },
      h('span', { text: e.name }), h('span', { style: { fontWeight: '400' }, text: e.open ? WORDS.known(e.known, e.total) : WORDS.locked }));
    onTap(b, () => { mem.era = e.id; ctx.refreshSheet(); });
    strip.append(b);
  }
  el.append(strip);

  const era = eras.find((e) => e.id === pick);
  const row = def('era', era.id);
  if (!era.open) {
    let now = '';
    try { const tv = tierView(s); now = tv && tv.name ? WORDS.now(tv.name) : ''; } catch (_) { now = ''; }
    el.append(h('div.ec-cover.warn', { role: 'status', 'data-row': 'era-rule' }, h('span', { html: icon('lock') }), h('span', { text: era.rule + now })));
  }
  const grid = h('div.ec-grid', { 'data-era': era.id });
  for (const tc of all('tech').filter((x) => x.era === era.id)) {
    const known = hasTech(s, tc.id), cost = costOf(s, tc), isCur = r.cur === tc.id;
    const locked = known ? null : !era.open ? t('holdui.eraNotOpen') : null;
    const b = h('button.ec-card.ec-tech' + (known ? '.on' : '') + (isCur ? '.cur' : '') + (locked ? '.locked' : ''), { type: 'button', 'data-act': 'tech-' + tc.id, 'aria-disabled': locked ? 'true' : null, 'aria-pressed': isCur ? 'true' : 'false' },
      h('span.ec-card-ic', { html: icon(known ? 'check' : locked ? 'lock' : 'book') }), h('span.ec-card-n', { text: tc.name }),
      h('span.ec-card-sub', { text: known ? t('holdui.known') : isCur ? t('holdui.researching2', { pts: r.pts, cost }) : locked || t('holdui.lore', { cost, v1: cost < tc.cost ? ' (discovered)' : '' }) }));
    onTap(b, () => {
      if (known) { ctx.toast(`${tc.name}: ${tc.text || 'known'}.`); return; }
      if (locked) { ctx.toast(t('holdui.theEraOpensAt', { name: tc.name, v1: era.name, v2: tierName(row && row.tier) })); return; }
      const res = ctx.send({ t: 'research', tech: tc.id }, t('holdui.researching3', { name: tc.name, v1: tc.text || '' }).trim());
      if (res && res.ok) ctx.refreshSheet();
    }, { longpress: () => { const wn = whenOf(tc.id); ctx.toast(`${tc.name}: ${tc.text || ''}${wn && !known ? t('holdui.orByDoing', { text: wn.text }) : ''}`); } });
    grid.append(b);
  }
  el.append(grid);
}
