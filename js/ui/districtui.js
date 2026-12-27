// World > Districts, Found a district and the travel card (owner I; EMBERCROWN-CITY.md 9.9, 4.10, 4.4; step C7.5).
//
//   districtsUi(s)              true where districts are live (the DISTRICTS gate, or ?districts=1) for a hold in a world
//   districtsPane(el, ctx)      the Districts list: each district (here first), its people, alerts, net goods a day and
//                               Go there; then "+ Found a district..." (or why not yet: the scale, 6.4)
//   openDistricts(ctx)          the pane in its own sheet (until worldui.js gives it a tab: a request in the C7.5 report)
//   openFoundDistrict(ctx)      the sheet, like Ready the band (R4 3.5): the region (4-adjacent, open land or a ruin; a
//                               stronghold where the region holds a pass, ford, bridge or crossing), the party (4-12),
//                               goods from this district, the hold size; "Found the district" founds it (setup.js
//                               foundDistrict), saves both districts with the city record, and offers Go there
//   showTravelCard(card)        the full-screen travel card (0.3-0.6 s) a switch shows (switch.onTravel)
// The UI never changes sim state itself: the party leaves through foundDistrict's command; switching is app.goDistrict.
// Text >= 14 px, targets >= 44 pt, no colour-only signal.
import { h, onTap, icon } from './kit.js';
import { def } from '../game/core/content.js';
import { gateOpen } from '../data/schema.js';
import { hash32 } from '../game/core/rand.js';
import * as GRID from '../game/core/grid.js';
import { realmRec } from '../game/colony/factions.js';
import { regionFacts } from '../game/realm/region.js';
import { foundableRegions, cityRegions, MAX_CITY_DISTRICTS } from '../game/realm/districts.js';
import { foundDistrict, districtPartyRefusal, PARTY_MIN, PARTY_MAX } from '../game/core/setup.js';
import { liveCity, setLiveCity, onTravel } from '../game/city/switch.js';
import { districtsAllowed, cityAdults, scaleRows } from '../game/city/scale.js';
import { rebuildStock } from '../game/work/items.js';
import { t as $t } from './strings.js';

const F = Object.freeze;
// Every word comes from strings-en.js ('district.*'); getters read the table when the UI draws, not at import (C10.3).
const gets = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { get: v, enumerable: true }]));
const g = (o, base = {}) => F(Object.defineProperties(base, gets(o)));
export const DISTRICTS_TEXT = g({
  title: () => $t('district.title'), tab: () => $t('district.tab'), found: () => $t('district.found'), foundMore: () => $t('district.foundMore'),
  intro: () => $t('district.intro'), here: () => $t('district.here'), goThere: () => $t('district.goThere'), stronghold: () => $t('district.stronghold'),
  full: () => $t('district.full'), region: () => $t('district.region'), party: () => $t('district.party'), goods: () => $t('district.goods'),
  size: () => $t('district.size'), role: () => $t('district.role'), roleDistrict: () => $t('district.roleDistrict'),
  roleStronghold: () => $t('district.roleStronghold'), noRegion: () => $t('district.noRegion'), go: () => $t('district.go'),
  founding: () => $t('district.founding'), ward: () => $t('district.ward'), keep: () => $t('district.keep'), ruin: () => $t('district.ruin'),
  since: () => $t('district.since'), nothing: () => $t('district.nothing'),
}, {
  people: (n) => $t('district.people', { n }), alerts: (n) => $t('district.alerts', { n }),
  notYet: (need, have) => $t('district.notYet', { need, have }),
  partyCount: (n) => $t('district.partyCount', { n, min: PARTY_MIN, max: PARTY_MAX }),
  founded: (name) => $t('district.founded', { name }),
  of: (dir, name) => $t('district.of', { dir, name }),
  travelTo: (name, days) => $t('district.travelTo', { name, n: days }),
  netDay: (item, n) => $t('district.netDay', { item, n: (n > 0 ? '+' : '') + n }),
  goodOf: (item, n, max) => $t('district.goodOf', { item, n, max }),
  less10: (item) => $t('district.less10', { item }), more10: (item) => $t('district.more10', { item }),
  sizes: g({ standard: () => $t('district.sizes.standard'), large: () => $t('district.sizes.large'), huge: () => $t('district.sizes.huge') }),
  dirs: g({ e: () => $t('district.dirs.e'), w: () => $t('district.dirs.w'), n: () => $t('district.dirs.n'), s: () => $t('district.dirs.s') }),
  kinds: g({ pass: () => $t('district.kinds.pass'), ford: () => $t('district.kinds.ford'), bridge: () => $t('district.kinds.bridge'), crossing: () => $t('district.kinds.crossing') }),
  ledger: g({ founded: () => $t('district.ledger.founded'), sent: () => $t('district.ledger.sent'), moved: () => $t('district.ledger.moved'), live: () => $t('district.ledger.live'), left: () => $t('district.ledger.left') }),
});
const T = DISTRICTS_TEXT;
const IN_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined';

export const districtsUi = (s) => { try { return !!(s && s.realm && realmRec(s) && gateOpen('DISTRICTS')); } catch (_) { return false; } };

const btn = (label, act, fn, { primary = false, off = false, data = {} } = {}) => {
  const b = h('button.ec-act' + (primary ? '.primary' : ''), { type: 'button', 'data-act': act, ...data, text: label,
    style: { minHeight: '44px', height: 'auto', padding: '8px 12px', whiteSpace: 'normal', flex: '1 1 auto' } });
  if (off) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); } else onTap(b, fn);
  return b;
};
const line = (text, extra = {}) => h('p.ec-bio-d', { text, style: { margin: '2px 0', fontSize: 'var(--fs-2)', overflowWrap: 'anywhere' }, ...extra });
const sub = (text) => h('h3.ec-sub', { text, style: { fontSize: 'var(--fs-3)', margin: '12px 0 4px' } });
const again = (ctx) => { try { if (ctx.sheets && ctx.sheets.isOpen()) ctx.sheets.render(true); } catch (_) { /* closed */ } };
const itemName = (k) => { const d = def('item', k); return (d && d.name) || k; };
const alive = (c) => !!c && !(c.hp && (c.hp.dead || c.hp.downed)) && !c.gone;

/** The rows of the Districts list: the live district first, then by id. */
export function districtRows(s) {
  const rec = liveCity();
  if (!rec) return [{ id: 1, name: s.name, here: true, pop: s.col.filter(alive).length, role: 'district', alerts: 0, net: [] }];
  return rec.districts.map((d) => {
    const here = d.id === rec.live, net = [];
    if (!here) for (const k of [...new Set([...Object.keys(d.prod || {}), ...Object.keys(d.cons || {})])].sort()) { const n = (d.prod[k] | 0) - (d.cons[k] | 0); if (n) net.push([k, n]); }
    net.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]) || (a[0] < b[0] ? -1 : 1));
    return { id: d.id, name: d.name, here, pop: here ? s.col.filter(alive).length : d.pop | 0, role: d.role, alerts: d.inbound.length, net: net.slice(0, 2),
      defence: d.defence | 0 };
  }).sort((a, b) => (b.here ? 1 : 0) - (a.here ? 1 : 0) || a.id - b.id);
}

/** Why the city cannot found a district now (the scale or the count), or null. */
export function foundBlock(s) {
  const rec = liveCity(), n = rec ? rec.districts.length : 1, allowed = Math.min(MAX_CITY_DISTRICTS, districtsAllowed(s));
  if (n < allowed) return null;
  if (n >= MAX_CITY_DISTRICTS || allowed > 1 || n > 1) return T.full;
  const town = scaleRows().find((r) => (r.districts | 0) > 1);
  return T.notYet(town ? town.minAdults : 40, cityAdults(s));
}

export function districtsPane(el, ctx) {
  const s = ctx.s, box = h('div.ec-districts', { 'data-pane': 'districts' });
  el.append(box);
  for (const r of districtRows(s)) {
    const item = h('section.ec-district', { 'data-row': 'district', 'data-district': String(r.id),
      style: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 0', borderBottom: '1px solid var(--line-faint, rgba(201,151,62,0.2))' } });
    item.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' } },
      h('b', { text: r.name + (r.here ? ' ' + T.here : ''), style: { flex: '1 1 auto', minWidth: '0', overflowWrap: 'anywhere', fontSize: 'var(--fs-3)' } }),
      ...(r.role === 'stronghold' ? [h('span', { text: T.stronghold, style: { flex: 'none', fontSize: 'var(--fs-1)', fontWeight: '700', color: 'var(--brass, #c9973e)' } })] : []),
      h('span.ec-row-s', { text: T.people(r.pop), style: { flex: 'none', fontSize: 'var(--fs-2)' } })));
    if (r.net.length) item.append(line(r.net.map(([k, n]) => T.netDay(itemName(k), n)).join('   '), { 'data-row': 'district-net' }));
    if (r.alerts) item.append(line(T.alerts(r.alerts), { 'data-row': 'district-alert', style: { margin: '2px 0', fontSize: 'var(--fs-2)', fontWeight: '700' } }));
    if (!r.here) item.append(h('div', { style: { display: 'flex', gap: '8px' } }, btn(T.goThere, 'district-go', () => goThere(ctx, r.id), { data: { 'data-district': String(r.id) } })));
    box.append(item);
  }
  const why = foundBlock(s);
  if (why) box.append(line(why, { 'data-row': 'district-why' }));
  else box.append(h('div', { style: { display: 'flex', marginTop: '10px' } }, btn(T.foundMore, 'district-found', () => openFoundDistrict(ctx), { primary: true })));
}

export function openDistricts(ctx, opts = {}) {
  ctx.openSheet(T.title, (el) => districtsPane(el, ctx), { crumb: T.title, intro: { key: 'districts', text: T.intro }, ...opts });
}

async function goThere(ctx, id) {
  try {
    const App = await import('./app.js');
    await App.goDistrict(id);
  } catch (e) { ctx.toast(String((e && e.message) || e), 'bad'); }
}

// ---- Found a district (4.10) -------------------------------------------------------------------------
const mem = { pick: null, ids: [], goods: {}, size: 'standard', role: 'district', busy: false };
const dirOf = (rx, ry, d) => (rx > d.rx ? 'e' : rx < d.rx ? 'w' : ry > d.ry ? 's' : 'n');

/** The regions the sheet offers: [{ rx, ry, label, kind, stronghold }]. */
export function regionChoices(s) {
  const realm = realmRec(s), rec = liveCity();
  if (!realm) return [];
  const regions = cityRegions(rec, s.realm), names = rec ? Object.fromEntries(rec.districts.map((d) => [d.id, d.name])) : { 1: s.name };
  return foundableRegions(realm, s.realm, regions, { max: MAX_CITY_DISTRICTS }).map((r) => {
    const by = regions.find((d) => Math.abs(d.rx - r.rx) + Math.abs(d.ry - r.ry) === 1);
    const f = regionFacts(realm, r.rx, r.ry);
    const bits = [f ? f.name : '', ...(r.kind ? [T.kinds[r.kind]] : []), ...(r.ruin ? [T.ruin] : [])].filter(Boolean);
    const dir = T.dirs[dirOf(r.rx, r.ry, by)];
    return { ...r, dir, label: `${T.of(dir, names[by.id] || s.name)}: ${bits.join(', ')}` };
  });
}

export function openFoundDistrict(ctx) {
  const s = ctx.s;
  const regs = regionChoices(s);
  if (!mem.pick || !regs.some((r) => r.rx === mem.pick.rx && r.ry === mem.pick.ry)) mem.pick = regs.length ? { rx: regs[0].rx, ry: regs[0].ry } : null;
  mem.ids = mem.ids.filter((id) => s.col.some((c) => c.id === id && alive(c)));
  ctx.openSheet(T.found, (el) => foundView(el, ctx), { push: true, crumb: T.found, detent: 'large' });
}

function choice(label, act, on, fn, data = {}) {
  const b = btn(label, act, fn, { data: { ...data, 'aria-pressed': on ? 'true' : 'false' } });
  b.style.flex = '0 1 auto';
  if (on) { b.classList.add('primary'); b.style.fontWeight = '700'; }
  return b;
}

function foundView(el, ctx) {
  const s = ctx.s, rec = liveCity(), regs = regionChoices(s);
  const box = h('div.ec-found', { 'data-pane': 'found-district' });
  el.append(box);
  // where
  box.append(sub(T.region));
  if (!regs.length) box.append(line(T.noRegion, { 'data-row': 'found-none' }));
  for (const r of regs) {
    const on = mem.pick && mem.pick.rx === r.rx && mem.pick.ry === r.ry;
    const b = choice(r.label, 'found-region', on, () => { mem.pick = { rx: r.rx, ry: r.ry }; if (!r.stronghold) mem.role = 'district'; again(ctx); }, { 'data-rx': String(r.rx), 'data-ry': String(r.ry) });
    b.style.width = '100%'; b.style.textAlign = 'left'; b.style.margin = '2px 0';
    box.append(b);
  }
  const pick = regs.find((r) => mem.pick && r.rx === mem.pick.rx && r.ry === mem.pick.ry) || null;
  if (pick && pick.stronghold) {
    box.append(sub(T.role));
    box.append(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
      choice(T.roleDistrict, 'found-role-district', mem.role === 'district', () => { mem.role = 'district'; again(ctx); }),
      choice(T.roleStronghold, 'found-role-stronghold', mem.role === 'stronghold', () => { mem.role = 'stronghold'; again(ctx); })));
  }
  // who goes
  box.append(sub(T.party));
  box.append(line(T.partyCount(mem.ids.length), { 'data-row': 'found-count' }));
  const people = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } });
  for (const c of s.col.filter(alive)) {
    const on = mem.ids.includes(c.id);
    people.append(choice(c.name, 'found-col', on, () => {
      mem.ids = on ? mem.ids.filter((x) => x !== c.id) : mem.ids.length < PARTY_MAX ? [...mem.ids, c.id] : mem.ids;
      again(ctx);
    }, { 'data-col': String(c.id) }));
  }
  box.append(people);
  // what they take
  const stock = rebuildStock(s), kinds = Object.keys(stock).filter((k) => stock[k] > 0).sort((a, b) => stock[b] - stock[a] || (a < b ? -1 : 1)).slice(0, 8);
  if (kinds.length) {
    box.append(sub(T.goods));
    for (const k of kinds) {
      const n = Math.min(mem.goods[k] | 0, stock[k]);
      const step = (d) => { mem.goods[k] = Math.max(0, Math.min(stock[k], n + d)); again(ctx); };
      box.append(h('div.ec-row', { 'data-row': 'found-good', 'data-kind': k, style: { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '48px' } },
        h('span', { text: T.goodOf(itemName(k), n, stock[k]), style: { flex: '1 1 auto', minWidth: '0', fontSize: 'var(--fs-2)', overflowWrap: 'anywhere' } }),
        btn('-10', 'found-less', () => step(-10), { data: { 'data-kind': k, 'aria-label': T.less10(itemName(k)) } }),
        btn('+10', 'found-more', () => step(10), { data: { 'data-kind': k, 'aria-label': T.more10(itemName(k)) } })));
    }
  }
  // the hold size
  const sizes = ['standard', ...((s.rules | 0) >= 2 ? ['large', 'huge'] : [])];
  if (!sizes.includes(mem.size)) mem.size = 'standard';
  if (sizes.length > 1) {
    box.append(sub(T.size));
    box.append(h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, ...sizes.map((z) => choice(T.sizes[z], 'found-size-' + z, mem.size === z, () => { mem.size = z; again(ctx); }))));
  }
  // found
  const opts = foundOpts(s, rec);
  const why = pick ? districtPartyRefusal(s, opts) : T.noRegion;
  if (why && mem.ids.length >= PARTY_MIN) box.append(line(why, { 'data-row': 'found-why' }));
  box.append(h('div', { style: { display: 'flex', marginTop: '12px' } },
    btn(mem.busy ? T.founding : T.go, 'found-go', () => foundNow(ctx), { primary: true, off: !!why || mem.busy })));
}

/** The new district's name: "<side> Ward" ("<side> Keep" for a stronghold), unique in the city. */
function nameFor(s, rec, pick) {
  const r = pick && regionChoices(s).find((x) => x.rx === pick.rx && x.ry === pick.ry);
  const taken = new Set(rec ? rec.districts.map((d) => d.name) : [s.name]);
  const base = `${r ? r.dir : T.dirs.n} ${mem.role === 'stronghold' ? T.keep : T.ward}`;
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base} ${k}`;
  return name;
}

function foundOpts(s, rec) {
  const goods = {};
  for (const k of Object.keys(mem.goods)) if (mem.goods[k] > 0) goods[k] = mem.goods[k] | 0;
  return { realm: realmRec(s), rx: mem.pick ? mem.pick.rx : -1, ry: mem.pick ? mem.pick.ry : -1, ids: mem.ids.slice(), goods, rec,
    role: mem.role, size: mem.size === 'standard' ? null : mem.size, name: nameFor(s, rec, mem.pick) };
}

/** A slot id no card uses yet. */
function freeSlotId(base, cards) {
  const ids = new Set(cards.map((c) => c.id));
  let id = base, k = 0;
  while (ids.has(id)) id = `${base}${String.fromCharCode(97 + (k++ % 26))}${k > 26 ? k : ''}`;
  return id;
}

/**
 * Found the district: the party leaves (foundDistrict, logged), the new district is saved first with the record, then
 * the live one with the record (one transaction each). The sheet then shows the Districts list with its Go there.
 * Returns { dist, id } (tests).
 */
export async function foundNow(ctx) {
  if (mem.busy) return null;
  const s = ctx.s;
  mem.busy = true; again(ctx);
  await new Promise((r) => setTimeout(r, 30));   // let "Founding..." paint
  try {
    const [Main, App, Slots, CS, Store] = await Promise.all([import('../main.js'), import('./app.js'), import('../game/save/slots.js'), import('../game/save/colonysave.js'), import('../game/save/citystore.js')]);
    const cards = Slots.listCards();
    const rec0 = liveCity();
    const cityId = rec0 ? rec0.cityId : Store.freeCityId(new Set(cards.filter((c) => Number.isInteger(c.city)).map((c) => c.city >>> 0)), hash32(s.seed >>> 0, 'city'));
    const dist = rec0 ? rec0.districts.reduce((m, d) => Math.max(m, d.id), 0) + 1 : 2;
    const id = freeSlotId(`${s.id}-${dist}`, cards);
    const out = foundDistrict(s, { ...foundOpts(s, rec0), cityId, id, log: Main.app.log });
    setLiveCity(out.rec);
    // the new district is encoded at its own map shape, then the live one's shape comes back
    const shape = [s.w, s.h || s.w, s.d || 1, s.zS || 0], s2 = out.s2;
    let bytes2;
    GRID.setMapSize(s2.w, s2.h || s2.w, s2.d || 1, s2.zS || 0);
    try { bytes2 = await CS.saveBlob(s2); } finally { GRID.setMapSize(...shape); }
    await Slots.ensurePristineStored(s2);
    await App.saveCity();   // the live district and the record, one transaction (its card joins the city)
    await Slots.writeSlot(s2.id, bytes2, Slots.cardOf(s2), { city: out.rec });
    mem.ids = []; mem.goods = {}; mem.pick = null; mem.role = 'district';
    ctx.toast(T.founded(s2.name));
    mem.busy = false;
    try { ctx.closeSheet(); } catch (_) { /* closed */ }
    openDistricts(ctx);
    return { dist: out.dist, id: s2.id };
  } catch (e) {
    mem.busy = false;
    ctx.toast(String((e && e.message) || e), 'bad');
    again(ctx);
    return null;
  }
}

// ---- The travel card (9.9) ---------------------------------------------------------------------------
let cardEl = null, cardTimer = null;
/** Show the travel card for a switch: the road, the days, the district and what happened there since. */
export function showTravelCard(card, { ms = 600 } = {}) {
  if (!IN_BROWSER || !card) return null;
  if (cardEl) { cardEl.remove(); cardEl = null; }
  clearTimeout(cardTimer);
  const lines = (card.lines || []).filter((l) => l.what !== 'live' && l.what !== 'left').slice(-4)
    .map((l) => `${T.ledger[l.what] || l.what}${l.kind ? ': ' + itemName(l.kind) : ''}${l.n ? ' ' + l.n : ''}`);
  cardEl = h('div.ec-travel', { role: 'status', 'aria-live': 'polite', 'data-travel': String(card.to),
    style: { position: 'fixed', inset: '0', zIndex: '60', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
      background: 'var(--sheet-bg, #1c140e)', color: 'var(--ink, #f3e6c8)' } },
  h('div', { style: { maxWidth: '420px', width: '100%', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '8px' } },
    h('div', { html: icon('banner'), style: { width: '48px', height: '48px', margin: '0 auto' }, 'aria-hidden': 'true' }),
    h('div', { 'aria-hidden': 'true', style: { height: '6px', margin: '4px 24px', borderTop: '3px dashed var(--brass, #c9973e)' } }),
    h('b', { text: T.travelTo(card.name, card.days | 0 || 1), style: { fontSize: 'var(--fs-4)' } }),
    h('p', { text: T.since, style: { margin: '0', fontSize: 'var(--fs-2)' } }),
    ...(lines.length ? lines : [T.nothing]).map((x) => h('p', { text: x, style: { margin: '0', fontSize: 'var(--fs-2)' } }))));
  document.body.append(cardEl);
  const el = cardEl;
  cardTimer = setTimeout(() => { el.remove(); if (cardEl === el) cardEl = null; }, Math.max(300, Math.min(600, ms)));
  return el;
}
if (IN_BROWSER) onTravel((card) => showTravelCard(card));

/** The sheet's memory (tests). */
export const foundMem = () => mem;
