// Send a squad (owner I; EMBERCROWN-CITY.md 7.6, 9.1, 9.8; step C6.7).
// wait for their move into strings-en.js as exped.* (a request in the C6.7 report); no t() here until then.
// From a war row in World > Pacts, or a site on World > Map: one push screen, "Send a squad". The target (a site of the
// civ, the nearest in reach when only the civ is named) with its travel days and how long the squad is gone; the five
// missions (Raid, Rescue, Escort, Hunt, Demand tribute), each with what it is for and, when the target cannot be named
// for it, why not; once a mission is picked, the squads of the hold (People > Squads), each with its soldiers and why it
// cannot go; a squad's tap sends it (the `expedition` command, K's expeditions.js applier). Send a squad, the mission,
// the squad: 3 taps from the war row. The return letter (letters.js) shows the band and who came home (expeditionNote).
//   openSendSquad(ctx, target, hooks)  target { civ } or { site } (a sitesNow id); hooks.showSite(rx, ry)
//   reachSites(s, civ)                 the civ's living sites a squad can reach, nearest first: [{ site, days }]
//   expeditionPlace(s, e)              the name of an expedition's target (a site, or a beast)
//   expeditionNote(el, ctx, rec)       the return letter's lines: the mission, the place, the band, who came home
//   EXPED_TEXT                         the words
// UI memory only (never saved): the mission picked on the open screen.
import { h, onTap, icon } from './kit.js';
import { dayOf } from '../game/core/time.js';
import { DATA as PDATA } from '../data/realm/pacts.js';
import { realmRec, sitesNow } from '../game/colony/factions.js';
import { travelDays } from '../game/realm/query.js';
import { planExpedition, expRec, EXPED } from '../game/colony/expeditions.js';
import { squadList } from '../game/people/draft.js';
import { civName } from '../data/text/realm.js';
import { t as $t } from './strings.js';

const F = Object.freeze;
// Every word comes from strings-en.js ('exped.*'); getters read the table when the UI draws, not at import (C10.3).
const gets = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { get: v, enumerable: true }]));
const g = (o, base = {}) => F(Object.defineProperties(base, gets(o)));
export const EXPED_TEXT = g({
  title: () => $t('exped.title'), noTarget: () => $t('exped.noTarget'), mission: () => $t('exped.mission'), squads: () => $t('exped.squads'),
  pickFirst: () => $t('exped.pickFirst'), noSquads: () => $t('exped.noSquads'), send: () => $t('exped.send'),
  supplies: () => $t('exped.supplies'), away: () => $t('exped.away'), aBeast: () => $t('exped.aBeast'), somewhere: () => $t('exped.somewhere'),
}, {
  target: (place, civ, days, gone) => (civ ? $t('exped.targetCiv', { place, civ, n: days, gone }) : $t('exped.target', { place, n: days, gone })),
  squadRow: (name, n) => $t('exped.squadRow', { name, n }),
  sent: (name, place) => $t('exped.sent', { name, place }),
  band: g({ rout: () => $t('exped.band.rout'), loss: () => $t('exped.band.loss'), win: () => $t('exped.band.win'), triumph: () => $t('exped.band.triumph') }),
  note: (kind, place, band) => $t('exped.note', { kind, place, band }),
  home: (n) => $t('exped.home', { n }),
});
const X = EXPED_TEXT;
const mem = { kind: null, key: null };

/** The civ's living sites a squad can reach (not the hold's own region), nearest first: [{ site, days }]. */
export function reachSites(s, civ) {
  const R = realmRec(s);
  if (!R || !s.realm) return [];
  const out = [];
  for (const x of sitesNow(s, R)) {
    if (x.civ !== civ || (x.x === s.realm.rx && x.y === s.realm.ry)) continue;
    const d = travelDays(R, s.realm.rx, s.realm.ry, x.x, x.y, EXPED.reach + 1);
    if (d <= EXPED.reach) out.push({ site: x, days: d });
  }
  return out.sort((a, b) => a.days - b.days || a.site.id - b.site.id);
}
/** A site's name (the record's row; sitesNow rows carry none). */
const siteName = (R, id) => { const st = R && (R.tables.sites || [])[id]; return st && st.name ? st.name : null; };
/** The name of an expedition's target: its site, or its beast. */
export function expeditionPlace(s, e) {
  const R = realmRec(s);
  if (!R) return X.somewhere;
  if (e.site >= 0) { const nm = siteName(R, e.site); if (nm) return nm; }
  if (e.beast >= 0) { const b = (R.tables.beasts || [])[e.beast]; return b && b.name ? b.name : X.aBeast; }
  return X.somewhere;
}

const btn = (label, act, fn, { primary = false, off = false, pressed = null } = {}) => {
  const b = h('button.ec-act' + (primary ? '.primary' : ''), { type: 'button', 'data-act': act, text: label,
    style: { minHeight: '44px', height: 'auto', padding: '8px 12px', whiteSpace: 'normal', textAlign: 'left', width: '100%', flex: 'none' } });
  if (pressed !== null) b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  if (off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); } else onTap(b, fn);
  return b;
};
const line = (text, extra = {}) => h('p.ec-bio-d', { text, style: { margin: '2px 0 6px', fontSize: 'var(--fs-2)' }, ...extra });
const isSquadWhy = (why) => /mission needs|squad|is not here|already leaving|too young|:/.test(why || '');

/** The Send a squad screen (a push inside the World sheet). */
export function openSendSquad(ctx, target, hooks = {}) {
  const s = ctx.s, R = realmRec(s);
  let site = null, days = null;
  if (R && Number.isInteger(target.site)) {
    site = sitesNow(s, R)[target.site] || null;
    if (site && s.realm) days = travelDays(R, s.realm.rx, s.realm.ry, site.x, site.y, EXPED.reach + 1);
  } else if (Number.isInteger(target.civ)) { const t0 = reachSites(s, target.civ)[0]; if (t0) { site = t0.site; days = t0.days; } }
  const key = site ? 's' + site.id : 'none';
  if (mem.key !== key) { mem.key = key; mem.kind = null; }
  ctx.openSheet(X.title, (el) => {
    const box = h('div.ec-exped', { 'data-pane': 'exped', 'data-site': site ? String(site.id) : '' });
    el.append(box);
    if (!site || !(days <= EXPED.reach)) { box.append(h('p.ec-note', { 'data-row': 'exp-none', text: X.noTarget })); return; }
    const place = siteName(R, site.id) || X.somewhere;
    const civ = site.civ !== null && R.tables.civs[site.civ] ? civName(R.tables.civs[site.civ]) : null;
    box.append(line(X.target(place, civ, days, Math.ceil(days) * 2), { 'data-row': 'exp-target' }));
    if (hooks.showSite) {
      const b = h('button.ec-btn', { type: 'button', 'data-act': 'exp-map', style: { minHeight: '44px' } }, h('span', { html: icon('map') }), h('span.ec-btn-label', { text: place }));
      onTap(b, () => hooks.showSite(site.x, site.y));
      box.append(b);
    }
    box.append(h('h3.ec-sub', { text: X.mission }));
    PDATA.expedition.forEach((row) => {
      const p = planExpedition(s, { kind: row.id, site: site.id, ids: [] });
      const why = p.why && !isSquadWhy(p.why) ? p.why : null;
      box.append(btn(row.name, 'exp-kind-' + row.id, () => { mem.kind = row.id; rerender(ctx); }, { off: !!why, pressed: mem.kind === row.id, primary: mem.kind === row.id }));
      box.append(line(why ? `${row.text} (${why})` : row.text, { 'data-row': 'exp-kind-text' }));
    });
    box.append(h('h3.ec-sub', { text: X.squads }));
    if (!mem.kind) { box.append(h('p.ec-note', { 'data-row': 'exp-pick', text: X.pickFirst })); return; }
    const squads = squadList(s).filter((q) => q.members.length);
    if (!squads.length) { box.append(h('p.ec-note', { 'data-row': 'exp-nosquad', text: X.noSquads })); return; }
    for (const q of squads) {
      const p = planExpedition(s, { kind: mem.kind, site: site.id, squad: q.id });
      box.append(btn(`${X.send}: ${X.squadRow(q.name, q.members.length)}`, 'exp-send-' + q.id, () => {
        const res = ctx.send({ t: 'expedition', kind: mem.kind, site: site.id, squad: q.id }, X.sent(q.name, place));
        if (res && res.ok) { mem.kind = null; back(ctx); }
      }, { off: !!p.why, primary: !p.why }));
      if (p.why) box.append(line(p.why, { 'data-row': 'exp-why' }));
    }
    box.append(h('p.ec-note', { text: X.supplies + ' ' + X.away }));
  }, { push: true, crumb: X.title });
}
const rerender = (ctx) => { try { ctx.sheets.render(true); } catch (_) { /* closed */ } };
const back = (ctx) => { try { if (ctx.sheets && ctx.sheets.depth && ctx.sheets.depth() > 0) { ctx.sheets.back(); return; } } catch (_) { /* fall through */ } try { ctx.closeSheet(); } catch (_) { /* gone */ } };

/** The return letter (letters.js openLetter, title "The squad returns"): the mission, the place, the band, who came home. */
export function expeditionNote(el, ctx, rec) {
  const s = ctx.s, E = expRec(s);
  if (!E || !E.hist.length) return;
  const day = dayOf(rec.tick | 0);
  const hist = (rec.data && Number.isInteger(rec.data.id) ? E.hist.filter((x) => x[0] === rec.data.id) : E.hist.filter((x) => x[4] === day)).slice(-1)[0];
  if (!hist) return;
  const [, kind, civ, band] = hist;
  const R = realmRec(s), row = PDATA.expedition[kind] || { name: '' };
  const place = Number.isInteger(civ) && R && R.tables.civs[civ] ? civName(R.tables.civs[civ]) : X.somewhere;
  el.append(h('p.ec-note', { 'data-row': 'exp-note', text: X.note(row.name, place, X.band[EXPED.bands[band]] || '') + (rec.data && Array.isArray(rec.data.colIds) ? ' ' + X.home(rec.data.colIds.length) : '') }));
}
