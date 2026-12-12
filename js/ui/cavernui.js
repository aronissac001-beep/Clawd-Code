// v0.8 CAV: the cavern card (docs/FEATURES-v08.md F8; owner CAV). Opened from the level list (js/ui/levels.js: the
// "About this cavern" row under a cavern band's first level) while CAVERNS2 is on (world/ruins.js cav2On; the debug URL
// ?caverns2=1 turns it on for the page, as tests do with setCaverns2). Reads only (world/ruins.js cavernCard, pure).
//
//   cavernRowFor(ctx, z)      the 52 pt "About <band>" button for the level list under level z, or null (not a cavern
//                             band, the band not yet discovered, or CAVERNS2 off)
//   openCavernCard(ctx, band) the card: name, depth, Seen here (creatures), Dangers seen, Found (ruins); each row taps
//                             through to its Guide article when the Guide has one
import { h, onTap } from './kit.js';
import { def } from '../game/core/content.js';
import { t } from './strings.js';
import { cav2On, setCaverns2, cavBandOfZ, cavernCard } from '../game/world/ruins.js';
import { HAZARDS } from '../data/caverns2.js';
import { levelText } from '../game/tools/levels.js';
import { worldRec } from '../game/world/worldrec.js';
import { guideIndex, openGuide } from './encyclopedia.js';

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('caverns2') === '1') setCaverns2(true); } catch (_) { /* no location */ }

/** Has the hold discovered the band (a colonist reached or saw it: worldrec disc)? */
function discovered(s, bandId) {
  try { const w = worldRec(s); return !!(w && Array.isArray(w.disc) && w.disc.includes(bandId)); } catch (_) { return false; }
}
/** The Guide article id when the Guide has it, else null. */
function article(ctx, id) {
  try { const idx = guideIndex(ctx.s); return idx && idx.byId && idx.byId.has(id) ? id : null; } catch (_) { return null; }
}
/** The level list's row for the band of level z (the band's first, top level only), or null. */
export function cavernRowFor(ctx, z) {
  if (!cav2On()) return null;
  const band = cavBandOfZ(z);
  if (!band || !discovered(ctx.s, band)) return null;
  const card = cavernCard(ctx.s, band);
  if (!card.levels.length || card.levels[0] !== z) return null;
  const b = h('button.ec-cav-row', { type: 'button', 'data-act': 'cavern-card', 'data-band': band, style: { '--tint': card.band.tint } },
    h('span.ec-cav-row-t', { text: t('cav2.about', { band: card.band.name }) }),
    h('span.ec-cav-row-s', { text: t('cav2.rowSub', { seen: card.seen.creatures.length, found: card.ruins.length }) }));
  onTap(b, () => openCavernCard(ctx, band));
  return b;
}
function row(ctx, title, sub, guideId, act) {
  const id = guideId ? article(ctx, guideId) : null;
  const el = h(id ? 'button.ec-cav-item.link' : 'div.ec-cav-item', { type: id ? 'button' : null, role: 'listitem', 'data-act': act },
    h('span.ec-cav-item-t', { text: title }), sub ? h('span.ec-cav-item-s', { text: sub }) : null, id ? h('span.ec-cav-go', { 'aria-hidden': 'true', text: '›' }) : null);
  if (id) onTap(el, () => openGuide(ctx, id));
  return el;
}
/** The cavern card of band id `band`. */
export function openCavernCard(ctx, band) {
  const s = ctx.s;
  const c0 = cavernCard(s, band);
  if (!c0.band) return;
  ctx.openSheet(c0.band.name, (outer) => {
    const c = cavernCard(s, band), el = h('div.ec-cav-card');
    outer.append(el);
    const lv = c.levels.map((z) => levelText(z)).join(t('cav2.and'));
    el.append(h('div.ec-facts', null,
      h('div.ec-fact', null, h('span', { text: t('cav2.depth') }), h('b', { text: lv || '-' })),
      h('div.ec-fact', null, h('span', { text: t('cav2.temp') }), h('b', { text: t('cav2.deg', { n: c.band.temp }) }))));
    el.append(h('h3.ec-sub', { text: t('cav2.seen') }));
    const seen = h('div.ec-cav-list', { role: 'list' });
    for (const k of c.seen.creatures) { const d = def('animal', k); seen.append(row(ctx, d ? d.name : k, d && d.hostile ? t('cav2.hostile') : null, 'animal.' + k, 'cavern-creature')); }
    if (!c.seen.creatures.length) seen.append(h('p.ec-note', { text: t('cav2.noneSeen') }));
    el.append(seen);
    el.append(h('h3.ec-sub', { text: t('cav2.dangers') }));
    const hz = h('div.ec-cav-list', { role: 'list' });
    for (const k of c.seen.hazards) { const d = HAZARDS[k]; hz.append(row(ctx, d ? d.name : k, d ? d.text : null, k === 'puffball' ? 'plant.puffball' : 'rule.caverns', 'cavern-hazard')); }
    if (!c.seen.hazards.length) hz.append(h('p.ec-note', { text: t('cav2.noDangers') }));
    el.append(hz);
    el.append(h('h3.ec-sub', { text: t('cav2.found') }));
    const fr = h('div.ec-cav-list', { role: 'list' });
    for (const r of c.ruins) fr.append(row(ctx, cap(r.name), (r.looted ? t('cav2.looted', { kind: r.kind }) : t('cav2.foundDay', { kind: r.kind, day: r.day + 1 })), 'rule.ruins', 'cavern-ruin'));
    if (!c.ruins.length) fr.append(h('p.ec-note', { text: t('cav2.noRuins') }));
    el.append(fr);
    el.append(h('p.ec-note', { text: t('cav2.note') }));
  }, { push: !!(ctx.sheets && ctx.sheets.isOpen && ctx.sheets.isOpen()), crumb: c0.band.short, help: '-' });
}
const cap = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x);
