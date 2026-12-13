// v0.9 KID: the colonist sheet's childhood section (owner KID; only while CHILD2 is on). For a child or teen: how they
// spend their days (plays, toys, lessons and who teaches them, their master); for the grown: the "Grew up..." line and
// what it left (a trait, a skill head start). Reads js/game/people/childhood.js; words kid2.* (js/ui/strings-en.js).
import { h } from './kit.js';
import { secHead } from './widgets.js';
import { t as $t } from './strings.js';
import { def } from '../game/core/content.js';
import { SKILL_IDS } from '../game/core/schema.js';
import { child2On, kidEntry, grewUpOf, stageOf, K } from '../game/people/childhood.js';

const nameOf = (s, id) => { const o = id >= 0 ? s.col.find((x) => x && x.id === id) : null; return o ? String(o.name).split(' ')[0] : null; };
const skillName = (i) => { const id = SKILL_IDS[i], d = id ? def('skill', id) : null; return d ? d.name : id || ''; };

/** The childhood lines for colonist c ([] when there is nothing to say or CHILD2 is off). */
export function childLines(s, c) {
  if (!child2On() || !s || !c) return [];
  const out = [], st = stageOf(c);
  if (st !== 'adult') {
    const e = kidEntry(s, c.id);
    out.push(st === 'child' ? $t('kid2.sheet.child') : $t('kid2.sheet.teen'));
    if (e && e[K.PLAY]) out.push(e[K.TOY] ? $t('kid2.sheet.playsToys', { n: e[K.PLAY], toys: e[K.TOY] }) : $t('kid2.sheet.plays', { n: e[K.PLAY] }));
    const tn = e ? nameOf(s, e[K.TID]) : null;
    if (e && e[K.SCHOOL]) out.push(tn ? $t('kid2.sheet.lessonsBy', { n: e[K.SCHOOL], who: tn }) : $t('kid2.sheet.lessons', { n: e[K.SCHOOL] }));
    const mn = e ? nameOf(s, e[K.MID]) : null;
    if (st === 'teen') out.push(mn ? $t('kid2.sheet.apprentice', { who: mn, skill: skillName(e[K.MSK]).toLowerCase(), days: e[K.APPR] }) : $t('kid2.sheet.noMaster'));
    if (e && e[K.LOST]) out.push($t('kid2.sheet.lost'));
    return out;
  }
  const g = grewUpOf(s, c.id);
  if (!g) return out;
  out.push(g[5]);
  const tr = g[2] ? def('trait', g[2]) : null;
  if (tr) out.push($t('kid2.sheet.trait', { trait: tr.name }));
  if (g[3] >= 0 && g[4] > 0) out.push($t('kid2.sheet.skill', { skill: skillName(g[3]), n: g[4] }));
  return out;
}

/** Append the section to the Bio tab (el) when there is something to show. */
export function childSection(el, s, c) {
  const lines = childLines(s, c);
  if (!lines.length) return;
  el.append(h('section.ec-bio.ec-kid2', null, secHead('house', $t('kid2.sheet.title')), ...lines.map((t, k) => h(k === 0 ? 'p.ec-bio-t' : 'p.ec-bio-d', { text: t }))));
}
