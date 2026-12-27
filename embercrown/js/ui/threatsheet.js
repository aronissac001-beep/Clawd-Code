// Threats as the world sees them (owner I; EMBERCROWN-CITY.md 1.7, 9.2, 9.3; step C1.7). Read-only views over H's
// know.js (the reports), ladder.js (the ladder, nextThreshold) and arrivals.js (roadsView); every change is a command.
//
// OWNER DECISION (newer than the design doc): there are no Hollow night hordes, no Rift and no omens. Nothing here
// foretells a host: On the roads lists only hosts someone has SEEN (roadsView: stage past 'queued'), and the Threats
// tab shows what each civ has heard of the hold and the rule it climbs by, never a host that nobody has seen.
//   arrivalsUi(s)            the C1 views are on: the ARRIVALS flag (C1.9), the debug URL ?arrivals=1, or a hold already
//                            on the arrivals rules (s.st.v >= 2)
//   threatsModel(s)          { civs: [{ key, name, liege, stage, word, heard, next, raids }], standing } (pure)
//   threatsPane(el, ctx)     Hold > Threats: WHAT THE WORLD KNOWS OF US (a row per civ; a tap opens its card),
//                            OUR STANDING, and Threat settings (pushes threatSettings)
//   roadsModel(s)            [{ id, key, title, home, days, daysText, why, side, rx, ry, path }] seen hosts, soonest first
//   roadsPane(el, ctx, show) World > On the roads: one 64 pt row per seen host (home, days, why) with Show on map
//   roadMarks(s)             the World map's host tokens and their roads: { pins: [{ rx, ry, kind: 'host' }], routes }
//   threatSettings(el, ctx)  the switches (one 44 pt row each, one tap toggles), the caps and Show thresholds
//   openThreats(ctx)         the Threats pane as its own sheet (until the Hold sheet carries the tab)
//   SWITCHES, switchOn(s, k), capOf(s, k), showThresholds(ctx)
// The switches and caps are sim state: s.st.sw = { off: [switch ids], pop, strict } (lazy; absent = all on, the
// default caps), changed only by the command { t: 'arrivalSet', key, on } / { t: 'arrivalSet', key: 'pop' | 'strict', n }
// (requests to A: commands.js; H: the applier and the planner reading s.st.sw). Show thresholds is a viewer setting.
// t-keys: threats.stage.* threats.sw.* threats.host.* threats.side.* threats.fame.* threats.noise.* threats.anger.* threats.cap.* threats.act.* threats.swHelp.* threats.capHelp.* mig.outlook.* mig.host.*
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { tiles, empty } from './widgets.js';
import * as FLAGS from '../game/core/flags.js';
import { ARRIVAL_SWITCHES } from '../game/core/commands.js';
import { TICKS_PER_DAY } from '../game/core/time.js';
import { knowLive, reportOf, knowers, measure, deepNoise, wildAnger, REPORT } from '../game/threat/know.js';
import { civRow, nextThreshold, STAGES, CIV } from '../game/threat/ladder.js';
import { roadsView, civSources, migrantOutlook } from '../game/threat/arrivals.js';
import { DIFFICULTY } from '../data/arrivals.js';
import { realmRecord, figureName } from '../game/threat/nemesis.js';
import { liegeOf, realmSites, groupDigits } from '../game/threat/causes.js';
import { civName } from '../data/text/realm.js';
import { def } from '../game/core/content.js';
import { holdRealm } from './annals.js';
import { CAPS as BAL_CAPS } from '../data/balance.js';

// ---- switches -----------------------------------------------------------------------------------------------------
/** The arrival classes a player may switch off (1.6; Hollow incursions are gone with the hordes). */
export const SWITCHES = ARRIVAL_SWITCHES;
export const CAPS = Object.freeze({ pop: { min: 20, max: 200, def: 150, step: 10 }, strict: { min: 20, max: 200, def: 200, step: 10 } });
const swRec = (s) => (s && s.st && s.st.sw && typeof s.st.sw === 'object' ? s.st.sw : null);
export const switchOn = (s, k) => { const r = swRec(s); return !(r && Array.isArray(r.off) && r.off.includes(k)); };
export function capOf(s, k) { const r = swRec(s), c = CAPS[k]; const v = r ? r[k] | 0 : 0; return v >= c.min && v <= c.max ? v : c.def; }

const urlFlag = (k) => { try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get(k) === '1'; } catch (_) { return false; } };
/** The C1 views are on (dark until C1.9 flips ARRIVALS). */
export const arrivalsUi = (s) => FLAGS.ARRIVALS === true || urlFlag('arrivals') || knowLive(s);

/** Show thresholds (1.7): A's setting when it exists, else this viewer's choice (default on). */
const THR_KEY = 'ec2.showThresholds';
export function showThresholds(ctx) {
  let st = null;
  try { st = ctx && ctx.settings ? ctx.settings() : null; } catch (_) { st = null; }
  if (st && typeof st.showThresholds === 'boolean') return st.showThresholds;
  try { return localStorage.getItem(THR_KEY) !== '0'; } catch (_) { return true; }
}
function setShowThresholds(ctx, on) {
  try { if (ctx.api && ctx.api.writeSettings) ctx.api.writeSettings({ showThresholds: on }); } catch (_) { /* not a setting yet */ }
  try { localStorage.setItem(THR_KEY, on ? '1' : '0'); } catch (_) { /* private mode */ }
}

/** The hold's realm record: the one the sim holds (s.rt.realm), else the UI's loaded copy (annals.js holdRealm, which
 *  calls onReady once a load finishes), else null. */
export function realmOf(s, onReady = null) {
  const R = realmRecord(s);
  if (R) return R;
  try { const L = holdRealm(s, onReady); return L.status === 'ready' && L.realm && L.realm.tables && Array.isArray(L.realm.tables.civs) ? L.realm : null; } catch (_) { return null; }
}
const again = (ctx) => () => { try { if (ctx.sheets && ctx.sheets.isOpen()) ctx.sheets.render(true); } catch (_) { /* closed */ } };

// ---- names --------------------------------------------------------------------------------------------------------
const cap1 = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : '');
function civTitle(s, R, key) {
  if (/^\d+$/.test(key)) {
    const c = R && R.tables.civs[+key];
    return c ? civName(c) : t('threats.civN', { n: +key + 1 });
  }
  const f = def('faction', key);
  return cap1((f && f.name) || key);
}
const siteOf = (R, id) => (R && id !== null && id !== undefined ? (R.tables.sites || []).find((x) => x && x.id === id) || null : null);

// ---- Hold > Threats ---------------------------------------------------------------------------------------------
/** The Threats tab's model (pure). */
export function threatsModel(s, R = realmOf(s)) {
  let liege = null;
  try { liege = R ? liegeOf(s, R, realmSites(s, R)) : null; } catch (_) { liege = null; }
  const keys = [...new Set([...Object.keys((s.st && s.st.civ) || {}), ...knowers(s)])];
  // who could send anyone now (arrivals.js civSources: hostile, or bands that wish the hold ill); a civ outside it stays
  // Watching (ladder.js ladderStep), so its next step is not shown as a promise (H-play 5)
  let foes = null;
  try { foes = new Set(civSources(s).map((x) => String(x.key))); } catch (_) { foes = null; }
  const civs = keys.map((key) => {
    const row = civRow(s, key), rep = reportOf(s, key), stage = row[CIV.stage] | 0;
    const isLiege = liege !== null && key === String(liege);
    return { key, name: civTitle(s, R, key), liege: isLiege, stage, word: STAGES[stage] || 'watching', raids: row[CIV.raids] | 0,
      heard: rep ? { people: rep[REPORT.people] | 0, wealth: rep[REPORT.wealth] | 0, exported: rep[REPORT.exported] | 0, day: rep[REPORT.day] | 0 } : null,
      peaceful: !isLiege && !!foes && !foes.has(key) && stage === 0,
      next: isLiege || (foes && !foes.has(key) && stage === 0) ? null : nextThreshold(s, key, DIFFICULTY) };
  }).sort((a, b) => b.stage - a.stage || (a.liege === b.liege ? a.name.localeCompare(b.name) : a.liege ? 1 : -1));
  let m = null;
  try { m = measure(s); } catch (_) { m = [0, 0, 0, 0, 0]; }
  return { civs, standing: { wealth: m[REPORT.wealth] | 0, exported: m[REPORT.exported] | 0, people: m[REPORT.people] | 0, fame: m[REPORT.fame] | 0, noise: deepNoise(s), anger: wildAnger(s) } };
}
const fameWord = (n) => (n >= 60 ? 'famed' : n >= 40 ? 'renowned' : n >= 20 ? 'known' : 'unknown');
const noiseWord = (n) => (n >= 128 ? 'loud' : n >= 32 ? 'stirring' : 'low');
const angerWord = (n) => (n >= 160 ? 'angry' : n >= 64 ? 'uneasy' : 'calm');
function nextLine(c) {
  const n = c.next;
  if (!n) return c.liege ? null : c.peaceful ? t('threats.peaceful') : t('threats.top');
  const what = t('threats.act.' + STAGES[n.stage]);
  const parts = [t('threats.nPeople', { n: n.heads }), t('threats.nWealth', { v: groupDigits(n.wealth) })];
  if (n.exported) parts.push(t('threats.nExported', { v: groupDigits(n.exported) }));
  const raids = n.raidsBefore !== undefined ? t('threats.raidsDone', { n: c.raids, m: n.raidsBefore }) : '';
  return t('threats.next', { what, when: parts.join(t('threats.or')) }) + raids;
}

const row44 = { minHeight: '44px' };
/** Has this civ any word of the hold (a report, or a step already taken)? */
const aware = (c) => !!c.heard || c.stage > 0;
/** Hold > Threats (9.2). */
export function threatsPane(el, ctx) {
  const s = ctx.s, box = h('div.ec-threats', { 'data-pane': 'threats' });
  el.append(box);
  if (!arrivalsUi(s)) { box.append(h('p.ec-note', { text: t('threats.legacy') })); settingsLink(box, ctx); return; }
  const R = realmOf(s, again(ctx)), M = threatsModel(s, R), thr = showThresholds(ctx);
  {
    const hot = M.civs.filter((c) => c.stage >= 2).length, S0 = M.standing;
    box.append(tiles([
      { ic: 'eye', label: t('mx.thr.watching'), value: M.civs.filter(aware).length, sub: hot ? t('mx.thr.hot', { n: hot }) : t('mx.thr.calm'), tone: hot ? 'warn' : 'good' },
      { ic: 'gold', label: t('threats.wealth'), value: groupDigits(S0.wealth) },
      { ic: 'pop', label: t('threats.people'), value: S0.people },
      { ic: 'crown', label: t('threats.fame'), value: t('threats.fame.' + fameWord(S0.fame)), sub: S0.fame || null },
    ], { cls: 'ec-tiles-4' }));
  }
  box.append(h('h3.ec-sub', { text: t('threats.knows') }));
  if (!M.civs.length) box.append(empty('eye', t('mx.thr.noneTitle'), t('threats.nobody')));
  for (const c of M.civs) {
    const lines = [h('span.ec-row-n', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: '0' } },
      h('span', { text: c.name + (c.liege ? t('threats.liegeMark') : ''), style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere' } }),
      h('b.ec-threat-stage', { 'data-stage': c.word, text: t('threats.stage.' + (aware(c) ? c.word : 'unaware')), style: { flex: 'none' } }))];
    lines.push(h('span.ec-row-help', { text: c.heard ? t('threats.heard', { n: c.heard.people, v: groupDigits(c.heard.wealth), day: c.heard.day + 1 }) : t('threats.heardNothing') }));
    if (thr) { const nx = nextLine(c); if (nx) lines.push(h('span.ec-row-help', { text: nx })); }
    const civId = /^\d+$/.test(c.key) ? +c.key : null;
    const b = h(civId !== null && R ? 'button.ec-row' : 'div.ec-row', { type: civId !== null && R ? 'button' : null, 'data-act': 'threat-civ', 'data-civ': c.key, 'data-stage': c.word, style: { ...row44, alignItems: 'flex-start' } },
      h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, ...lines),
      civId !== null && R ? h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', width: '20px', display: 'inline-flex' } }) : null);
    if (civId !== null && R) onTap(b, () => openCiv(ctx, R, civId));
    box.append(b);
  }
  const S = M.standing;
  box.append(h('h3.ec-sub', { text: t('threats.standing') }));
  const facts = h('div.ec-facts', { 'data-standing': '1' });
  const fact = (k, v) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: v })));
  fact(t('threats.exported'), groupDigits(S.exported));
  fact(t('threats.noise'), t('threats.noise.' + noiseWord(S.noise)));
  fact(t('threats.anger'), t('threats.anger.' + angerWord(S.anger)));
  box.append(facts);
  settingsLink(box, ctx);
}
function settingsLink(box, ctx) {
  const b = h('button.ec-row', { type: 'button', 'data-act': 'threat-settings', style: row44 }, h('span.ec-row-n', { text: t('threats.settings') }), h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', width: '20px', display: 'inline-flex' } }));
  onTap(b, () => ctx.openSheet(t('threats.settings'), (el) => threatSettings(el, ctx), { push: true }));
  box.append(b);
}
async function openCiv(ctx, R, civ) {
  try { const P = await import('./peoplesui.js'); P.openCivPage(ctx, R, civ, {}); } catch (_) { /* the card is optional */ }
}
/** Hold > Threats as its own sheet (until holdui.js carries the tab; request to I/holdui). */
export function openThreats(ctx) { ctx.openSheet(t('threats.title'), (el) => threatsPane(el, ctx), { crumb: () => t('threats.title') }); }

// ---- World > On the roads ---------------------------------------------------------------------------------------
const HOST_WORD = { thieves: 'thieves', raid: 'raid', siege: 'siege', great_siege: 'great' };
/** The seen hosts on the road, soonest first (pure). */
export function roadsModel(s, R = realmOf(s)) {
  const n = R ? R.n : 0, out = [];
  for (const v of roadsView(s)) {
    const src = Array.isArray(v.src) ? v.src : [null, null, -1, -1], key = src[0] === null ? '' : String(src[0]);
    const who = civTitle(s, R, key), site = siteOf(R, src[1]);
    const e = (s.st.queue || []).find((q) => q.id === v.id) || {};
    const fig = R && Number.isInteger(e.fig) ? (R.tables.figures || []).find((f) => f && f.id === e.fig) : null;
    const leader = fig ? figureName(fig) : null;
    const home = site ? t('threats.fromSite', { site: site.name }) : t('threats.fromSide', { side: t('threats.side.' + (v.side || 'n')) });
    const path = Array.isArray(e.path) && Number.isInteger(e.path[0]) ? e.path.slice() : null;
    const at = v.pos !== null && v.pos !== undefined && n ? { rx: v.pos % n, ry: (v.pos / n) | 0 } : site ? { rx: site.x, ry: site.y } : null;
    const peaceful = v.host === 'migrants' || v.host === 'refugees';   // v0.9.3 MIG: settlers are not a raiding party
    out.push({ id: v.id, key, host: v.host, peaceful, title: peaceful ? t('mig.host.' + v.host, { n: e.n | 0 }) : t('threats.host.' + (HOST_WORD[v.host] || 'raid'), { who }), home: home + (leader ? t('threats.ledBy', { name: leader }) : ''),
      days: v.days, daysText: v.days < 1 ? t('threats.underDay') : t('threats.days', { n: v.days }), why: v.why || '', side: v.side, rx: at ? at.rx : null, ry: at ? at.ry : null, path });
  }
  return out.sort((a, b) => a.days - b.days || a.id - b.id);
}
/** The hosts' tokens and roads for the World map (worldmap.js setMarks): the road still ahead of each token. */
export function roadMarks(s) {
  const pins = [], routes = [];
  if (!arrivalsUi(s)) return { pins, routes };
  const R = realmOf(s), n = R ? R.n : 0;
  for (const r of roadsModel(s, R)) {
    if (r.rx === null) continue;
    pins.push({ rx: r.rx, ry: r.ry, kind: 'host' });
    if (r.path && n) { const k = r.path.indexOf(r.ry * n + r.rx); const rest = r.path.slice(Math.max(0, k)); if (rest.length > 1) routes.push(rest); }
  }
  return { pins, routes };
}
const MIG_COMING = new Set(['founders', 'season', 'word']);   // the outlooks of settlers not yet set out (their number is set when they do)
/** World > On the roads (9.3). show(rx, ry): open the Map tab with that region selected. */
export function roadsPane(el, ctx, show) {
  const s = ctx.s, box = h('div.ec-roads', { 'data-pane': 'roads' });
  el.append(box);
  const rows = arrivalsUi(s) ? roadsModel(s, realmOf(s, again(ctx))) : [];
  // v0.9.3 MIG: one plain line on settlers: on the way, or why no one comes
  const mo = arrivalsUi(s) ? migrantOutlook(s) : null;
  if (mo) box.append(h('p.ec-bio-d.ec-mig-outlook', { 'data-mig': mo.key, text: t('mig.outlook.' + mo.key, mo.vars) + (mo.crisis && MIG_COMING.has(mo.key) ? ' ' + t('mig.outlook.crisis') : ''), style: { margin: '0 0 8px' } }));
  if (!rows.length) { box.append(h('div', { 'data-roads': 'empty' }, empty('map', t('mx.roads.noneTitle'), t('threats.roadsEmpty')))); return; }
  const soon = rows.reduce((m, r) => Math.min(m, r.days | 0), 99);
  box.append(tiles([{ ic: 'alert', label: t('mx.roads.bands'), value: rows.length, tone: 'warn' }, { ic: 'moon', label: t('mx.roads.soonest'), value: soon, sub: t('mx.days', { n: soon }) }]));
  for (const r of rows) {
    const item = h('div.ec-road', { 'data-act': null, 'data-host': String(r.id), 'data-days': String(r.days), style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '8px 0', borderBottom: '1px solid var(--line-soft, rgba(201,151,62,0.32))', minHeight: '64px' } });
    item.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
      h(r.peaceful ? 'span' : 'span.bad', { html: icon(r.peaceful ? 'pop' : 'alert'), 'aria-hidden': 'true', style: { flex: 'none', width: '24px', display: 'inline-flex' } }),
      h('b.ec-road-t', { text: r.title, style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere', fontSize: 'var(--fs-3, 16px)' } }),
      h('b.ec-road-d', { text: r.daysText, style: { flex: 'none' } })),
      h('p.ec-road-home.ec-bio-d', { text: r.home, style: { margin: '0' } }));
    if (r.why) item.append(h('p.ec-road-why.ec-bio-d', { text: t('threats.why', { why: r.why }), style: { margin: '0' } }));
    if (r.rx !== null && show) {
      const b = h('button.ec-btn', { type: 'button', 'data-act': 'road-map', 'data-rx': String(r.rx), 'data-ry': String(r.ry), style: { minHeight: '44px', alignSelf: 'flex-start' } }, h('span.ec-btn-label', { text: t('threats.showOnMap') }));
      onTap(b, () => show(r.rx, r.ry));
      item.append(b);
    }
    box.append(item);
  }
}

// ---- Settings > Threats -----------------------------------------------------------------------------------------
function swRow(act, label, help, on, tap) {
  const b = h('button.ec-row.ec-toggle.ec-swrow', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-act': act },
    h('span.ec-row-n', null, label, h('span.ec-row-help', { text: help })), h('span.ec-switch', { 'aria-hidden': 'true' }, h('i')));
  onTap(b, () => { const now = b.getAttribute('aria-checked') !== 'true'; if (tap(now) !== false) b.setAttribute('aria-checked', now ? 'true' : 'false'); });
  return b;
}
/** The switches, the population caps and Show thresholds (1.6, 1.7). */
export function threatSettings(el, ctx) {
  const s = ctx.s;
  const send = (cmd) => { const r = ctx.send ? ctx.send(cmd, null, true) : { ok: false }; return !!(r && r.ok); };
  if (s) {
    for (const k of SWITCHES) el.append(swRow('thr-sw-' + k, t('threats.sw.' + k), t('threats.swHelp.' + k), switchOn(s, k), (on) => send({ t: 'arrivalSet', key: k, on })));
    for (const k of Object.keys(CAPS)) {
      // the effective cap (C2.8): rules 1 holds stay at 30 / 40 whatever the setting, so the row tops out there
      const c = (s.rules | 0) >= 2 ? CAPS[k] : { ...CAPS[k], max: k === 'pop' ? BAL_CAPS.colonistsSoft : BAL_CAPS.colonistsHard };
      let v = Math.min(capOf(s, k), c.max);
      const n = h('b.ec-bill-n', { text: String(v) });
      const minus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `thr-${k}-minus`, 'aria-label': t('threats.down', { name: t('threats.cap.' + k) }), html: icon('minus') });
      const plus = h('button.ec-ibtn.ec-mini', { type: 'button', 'data-act': `thr-${k}-plus`, 'aria-label': t('threats.up', { name: t('threats.cap.' + k) }), html: icon('plus') });
      const paint = () => { n.textContent = String(v); minus.disabled = v <= c.min; plus.disabled = v >= c.max; };
      const set = (x) => { const want = Math.max(c.min, Math.min(c.max, x)); if (want !== v && send({ t: 'arrivalSet', key: k, n: want })) { v = want; paint(); } };
      onTap(minus, () => set(v - c.step));
      onTap(plus, () => set(v + c.step));
      paint();
      el.append(h('div.ec-row.ec-setint', { 'data-cap': k }, h('span.ec-row-n', null, t('threats.cap.' + k), h('span.ec-row-help', { text: t('threats.capHelp.' + k) })), minus, n, plus));
    }
  }
  el.append(swRow('thr-show', t('threats.showThr'), t('threats.showThrHelp'), showThresholds(ctx), (on) => { setShowThresholds(ctx, on); }));
}

/** Ticks to whole days (tests). */
export const daysOf = (ticks) => Math.max(0, Math.ceil(ticks / TICKS_PER_DAY));
