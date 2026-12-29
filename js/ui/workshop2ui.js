// v0.9 WSH: the workshop and furniture lines of the building card, the room card's furniture list and the peek line
// (owner WSH; behind WORKSHOP2: every function returns at once while it is off). Words: strings-en.js wsh2.*.
//   wsh2PeekSub(s, b, d)              "Superior, by Aldra · worn" or a masterwork's name for the peek's sub line, or null
//   wsh2BuildingSection(el, ctx, b, d) furniture: quality, maker, wear and a masterwork's story; a workshop: its worker,
//                                     current job, quality odds, recent products, its repair bill and Repair worn gear
//   wsh2RoomSection(el, ctx, rid)     the room's furniture by quality

import { h } from './kit.js';
import { t as $t } from './strings.js';
import { def, structDef } from '../game/core/content.js';
import { SKILL_IDS } from '../game/core/schema.js';
import { keyBld } from '../game/work/jobs.js';
import { bldById } from '../game/core/state.js';
import { qualityOdds } from '../game/work/quality.js';
import { roomFurniture } from '../game/world/rooms.js';
import { wsh2On, wsh2Rec, repairBillOn, canRepairAt } from '../game/work/repair.js';
import { furnWear, wearBand } from '../game/work/wear.js';
import { masterworkOf } from '../game/work/masterworks.js';
import { secHead, irow, pill, meter } from './widgets.js';
import { itemThumb, colonistThumb, defThumb } from './thumbs.js';
import { recipeOf } from '../game/work/bills.js';

// t-keys: wsh2.q.* wsh2.wear.*
const qWord = (q) => $t('wsh2.q.' + Math.max(0, Math.min(5, q | 0)));
const wearWord = (w) => $t('wsh2.wear.' + wearBand(w));
const colBy = (s, id) => (id === null || id === undefined ? null : s.col.find((c) => c.id === id) || null);
const isFurn = (d) => !!d && d.kind === 'furniture';
const lc = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '');

/** The peek's extra words for a finished building, or null. */
export function wsh2PeekSub(s, b, d) {
  if (!wsh2On() || !b || b.st !== 'done' || !isFurn(d)) return null;
  const mk = colBy(s, b.maker);
  const parts = [b.name || (mk ? $t('wsh2.peek.by', { q: qWord(b.q), name: mk.name.split(' ')[0] }) : qWord(b.q))];
  const w = furnWear(s, b);
  if (wearBand(w) >= 2) parts.push(wearWord(w));
  return parts.join(' · ');
}

/** A furniture's card lines. */
function furnitureSection(el, ctx, b, d) {
  const s = ctx.s, mk = colBy(s, b.maker), w = furnWear(s, b);
  el.append(secHead('nova', $t('wsh2.furn.title'), { help: $t('wsh2.furn.help') }));
  el.append(irow({ ic: 'nova', title: qWord(b.q), sub: mk ? $t('wsh2.furn.maker', { name: mk.name }) : b.maker !== null && b.maker !== undefined ? $t('wsh2.furn.makerGone') : $t('wsh2.furn.noMaker'),
    chips: [pill(wearWord(w), wearBand(w) >= 3 ? 'bad' : wearBand(w) >= 2 ? 'warn' : 'good')] }));
  el.append(meter($t('wsh2.wear.label'), 100 - w, { ic: 'shield', value: `${100 - w}%`, tone: wearBand(w) >= 3 ? 'bad' : wearBand(w) >= 2 ? 'warn' : 'good' }));
  const mw = b.name ? masterworkOf(s, b.name) : null;
  if (mw) {
    const mat = mw.m ? (def('material', mw.m) || { name: mw.m }).name : '';
    el.append(h('div.ec-wsh2-mw', { role: 'note' }, h('b', { text: mw.name }),
      h('p', { text: $t('wsh2.mw.desc', { what: lc(`${mat ? mat + ' ' : ''}${(def('item', mw.k) || d).name.toLowerCase()}`), maker: mw.maker || $t('wsh2.mw.someone'), day: mw.day + 1, deco: mw.deco }) })));
  }
}

/** The skill of a workshop's first quality recipe (its bills first, then any it makes), or null. */
function benchSkill(b) {
  for (const bl of b.bills || []) { const r = recipeOf(bl); if (r && r.quality && r.skill) return r.skill; }
  return null;
}
/** A workshop's card lines. */
function workshopSection(el, ctx, b, d) {
  const s = ctx.s;
  const workers = s.col.filter((c) => c && c.job && c.job.target === keyBld(b.id) && !(c.hp && c.hp.dead));
  const c = workers[0] || null;
  el.append(secHead('hammer', $t('wsh2.bench.title'), { help: $t('wsh2.bench.help') }));
  if (c) {
    const r = c.job && c.job.toils ? c.job.toils.map((x) => (x.rec ? def('recipe', x.rec) : null)).find(Boolean) : null;
    const what = c.job.type === 'repair' ? $t('wsh2.bench.repairing') : r ? r.name : $t('wsh2.bench.working');
    el.append(irow({ art: colonistThumb(c, 36, { s }) || undefined, ic: 'pop', title: c.name, sub: $t('wsh2.bench.now', { what }) }));
  } else el.append(irow({ ic: 'pop', title: $t('wsh2.bench.idle'), sub: $t('wsh2.bench.idleSub'), tone: 'dim' }));
  // the quality odds of the worker here, else the best maker of the hold
  const sk = benchSkill(b);
  if (sk) {
    const k = SKILL_IDS.indexOf(sk);
    let who = c;
    if (!who) for (const x of s.col) if (!(x.hp && x.hp.dead) && (!who || (x.sk[k][0] | 0) > (who.sk[k][0] | 0))) who = x;
    if (who) {
      const lvl = who.sk[k][0] | 0, odds = qualityOdds(lvl, b.lvl | 0 || 1);
      const chips = [];
      for (let q = 0; q < 6; q++) if (odds[q] > 0) chips.push(pill(`${qWord(q)} ${odds[q]}%`, q >= 4 ? 'good' : q <= 0 ? 'bad' : ''));
      el.append(irow({ ic: 'nova', title: $t('wsh2.bench.odds'), sub: $t('wsh2.bench.oddsSub', { name: who.name.split(' ')[0], skill: (def('skill', sk) || { name: sk }).name, lvl }), chips }));
    }
  }
  const rp = (wsh2Rec(s) && wsh2Rec(s).rp[b.id]) || [];
  el.append(secHead('crate', $t('wsh2.bench.recent'), { count: rp.length }));
  if (!rp.length) el.append(irow({ ic: 'crate', title: $t('wsh2.bench.noneYet'), tone: 'dim' }));
  for (const [k, q, mkId, day] of rp.slice().reverse()) {
    const it = def('item', k) || { name: k }, mk = colBy(s, mkId);
    el.append(irow({ art: itemThumb(def('item', k), 28) || undefined, ic: 'crate', title: it.name, sub: mk ? $t('wsh2.bench.madeBy', { name: mk.name.split(' ')[0], day: day + 1 }) : $t('wsh2.bench.madeOn', { day: day + 1 }),
      chips: q ? [pill(qWord(q), q >= 4 ? 'good' : '')] : [] }));
  }
  if (!canRepairAt(b)) return;
  el.append(secHead('gear', $t('wsh2.rep.title'), { help: $t('wsh2.rep.help') }));
  const toggle = (title, sub, on, cmd, act) => {
    let state = on;
    const row = irow({ ic: 'gear', title, sub, act, chips: [pill(state ? $t('wsh2.on') : $t('wsh2.off'), state ? 'good' : '')], fn: () => {
      state = !state;
      ctx.send({ ...cmd, on: state }, state ? $t('wsh2.rep.onToast') : $t('wsh2.rep.offToast'));
      const chip = row.querySelector('.ec-pill span:last-child');
      if (chip) chip.textContent = state ? $t('wsh2.on') : $t('wsh2.off');
      const p = row.querySelector('.ec-pill'); if (p) p.classList.toggle('good', state);
    } });
    return row;
  };
  const rec = wsh2Rec(s);
  el.append(toggle($t('wsh2.rep.bill'), $t('wsh2.rep.billSub'), repairBillOn(s, b), { t: 'wsh2', op: 'bill', bId: b.id }, 'wsh2-bill'));
  el.append(toggle($t('wsh2.rep.auto'), $t('wsh2.rep.autoSub'), !rec || !!rec.auto, { t: 'wsh2', op: 'auto' }, 'wsh2-auto'));
}

/** The building card's WORKSHOP2 lines (nothing while the flag is off). */
export function wsh2BuildingSection(el, ctx, b, d) {
  if (!wsh2On() || !b || b.st !== 'done' || !d) return;
  if (isFurn(d)) furnitureSection(el, ctx, b, d);
  else if (d.workbench && !d.workbench.workplace) workshopSection(el, ctx, b, d);
}

/** The room's furniture in rows: pieces alike in kind, quality and wear are one row with a count (v0.12.3); a named piece has its own. */
export function furnGroups(s, list) {
  const rows = new Map();
  for (const f of list) {
    const wear = furnWear(s, bldById(s, f.id)), band = wearBand(wear), key = f.name ? 'n' + f.id : [f.def, f.q, band >= 2 ? band : 0].join('|');
    let g = rows.get(key);
    if (!g) rows.set(key, g = { def: f.def, q: f.q, name: f.name, band, wear, n: 0, id: f.id, makers: [] });
    g.n++; if (f.maker !== null && f.maker !== undefined) g.makers.push(f.maker);
  }
  return [...rows.values()].sort((p, q) => (q.name ? 1 : 0) - (p.name ? 1 : 0) || q.q - p.q || p.id - q.id);
}
/** The room card's furniture list by quality (nothing while the flag is off). */
export function wsh2RoomSection(el, ctx, rid) {
  if (!wsh2On()) return;
  const s = ctx.s;
  let list = [];
  try { list = roomFurniture(s, rid); } catch (_) { list = []; }
  el.append(secHead('house', $t('wsh2.room.title'), { count: list.length, help: $t('wsh2.room.help') }));
  if (!list.length) { el.append(irow({ ic: 'house', title: $t('wsh2.room.none'), tone: 'dim' })); return; }
  for (const g of furnGroups(s, list)) {
    const d = structDef(g.def) || { name: g.def }, by = [...new Set(g.makers)].map((id) => colBy(s, id)).filter(Boolean);
    const chips = [pill(qWord(g.q), g.q >= 4 ? 'good' : g.q <= 0 ? 'bad' : '')];
    if (g.band >= 2) chips.push(pill(wearWord(g.wear), g.band >= 3 ? 'bad' : 'warn'));
    const made = by.length === 1 ? $t('wsh2.furn.maker', { name: by[0].name }) : by.length === 2 ? $t('wsh2.furn.maker2', { a: by[0].name.split(' ')[0], b: by[1].name.split(' ')[0] }) : by.length ? $t('wsh2.furn.makers', { n: by.length }) : null;
    const name = g.name || d.name;
    el.append(irow({ art: defThumb(d, 28) || undefined, ic: 'house', title: g.n > 1 ? $t('wsh2.furn.times', { name, n: g.n }) : name, sub: g.name ? d.name : made, chips }));
  }
}
