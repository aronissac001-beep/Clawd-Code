// The Character tab (owner I; EMBERCROWN-CITY.md 9.7, 6.1-6.4, step C5.5). Hold > Character: the city's scale and the
// next one, the nine city type bars (each with its number against its threshold), what the chosen type grows from, its
// gifts and its two signature structures (built or not), and the last changes. Read-only views over M's
// js/game/city/citytype.js and scale.js; there is nothing to change here (a type is never chosen: H19, H20).
//   charUi(s)                  the Character views are on: the CITYTYPE gate (flag or ?citytype=1), or the hold keeps a
//                              city record already
//   characterPane(el, ctx)     the Hold sheet's Character tab (holdui.js)
//   openCharacter(ctx, type)   the Hold sheet on its Character tab (type: the bar to open, optional)
//   cityLetters(s)             the "becoming" letters (6.1): once a second (shell.js uiSecond), each new entry of the city
//                              record's history ('becoming', 'type', 'second', 'lost', a higher 'scale') becomes a letter
//                              event on s.rt.events (output only: the sim never reads it, so determinism holds). The
//                              history there when a hold is first seen this session sends nothing.
//   characterNote(el, ctx, l)  a city letter's link to Hold > Character (letters.js)
// Taps: the bars and the next scale in 2 from the map (Hold, Character); a type's detail in 3 (its bar).
// UI memory only (never saved): which type's detail is open; the history already turned into letters.
// t-keys: char.*
import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { tiles } from './widgets.js';
import { def } from '../game/core/content.js';
import { emit } from '../game/core/events.js';
import { gateOpen } from '../data/schema.js';
import { DATA as RENOWN_DATA } from '../data/renown.js';
import { cityRec, typeRow, typeRows, typeBars, becomingOf, holdsIn } from '../game/city/citytype.js';
import { nextScale, scaleRow } from '../game/city/scale.js';
import { lawRow, optionOf } from '../game/city/laws.js';
import { noteHold } from './alchui.js';   // v0.10.3 AUI

export const CHAR_KEY = 'character';
const mem = { pick: null };
const row44 = { minHeight: '44px' };

/** The Character views are on: the CITYTYPE gate, or the hold already keeps a city record. */
export const charUi = (s) => gateOpen('CITYTYPE') || !!cityRec(s);

/** The Hold sheet on its Character tab. */
export async function openCharacter(ctx, type = null) {
  if (type && typeRow(type)) mem.pick = type;
  const { openHold } = await import('./holdui.js');
  openHold(ctx, CHAR_KEY);
}

// ---- words -------------------------------------------------------------------------------------------------------
/** "a Fairstead" / "an Anvilseat". */
export const aType = (name) => t(/^[AEIOU]/i.test(name || '') ? 'char.an' : 'char.a', { name });
const top = (m) => Object.keys(m || {}).filter((k) => (m[k] | 0) > 0).sort((a, b) => (m[b] | 0) - (m[a] | 0) || (a < b ? -1 : 1));
/** What a type grows from (6.2), from its data row: the strongest built tag, its people, a law, renown and the place. */
export function growsFrom(row) {
  if (!row) return [];
  const out = [];
  const tag = top(row.built).find((k) => k !== 'sig');
  if (tag) out.push(t('char.w.' + tag));
  for (const id of top(row.people).slice(0, 2)) out.push(id === 'mixed' ? t('char.w.mixed') : (def('ancestry', id) || { name: id }).name);
  const law = top(row.laws)[0];
  if (law) { const [l, o] = law.split(':'), opt = optionOf(l, o), lr = lawRow(l); if (opt && lr) out.push(lr.id === 'rule' && !/rule/i.test(opt.name) ? t('char.w.law', { law: lr.name, opt: opt.name }) : opt.name); }
  const ren = top(row.renown)[0];
  if (ren) { const r = RENOWN_DATA.renown.find((x) => x.id === ren); if (r) out.push(t('char.w.renown', { what: r.name.toLowerCase() })); }
  const pl = top(row.place)[0];
  if (pl) out.push(t('char.w.' + pl));
  return out;
}
const sigName = (id) => (def('structure', id) || { name: id }).name;
/** Signature structures of a type: [{ id, name, built }]. */
function signatures(s, row) {
  const done = new Set();
  for (const b of (s && s.bld) || []) if (b && b.st === 'done') done.add(b.def);
  return (row.signature || []).map((id) => ({ id, name: sigName(id), built: done.has(id) }));
}

// ---- the tab -----------------------------------------------------------------------------------------------------
const main = (s) => h('span.ec-row-n', { text: s, style: { overflowWrap: 'anywhere' } });
const help = (s) => h('span.ec-row-help', { text: s });
const col = (...lines) => h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' } }, ...lines);
const info = (lines, extra = {}) => h('div.ec-row', { ...extra, style: row44 }, col(...lines));
const sub = (text) => h('h3.ec-sub', { text });

/** One type bar: its name, the bar with the threshold mark, and the number "score / threshold" (every bar has it). */
function bar(b, opts) {
  const v = Math.max(0, Math.min(100, b.score | 0)), th = Math.max(0, Math.min(100, b.threshold | 0));
  const tone = opts.held ? 'good' : v >= th ? 'warn' : '';
  const label = opts.held ? t('char.barHeld', { name: b.name }) : opts.second ? t('char.barSecond', { name: b.name }) : opts.becoming ? t('char.barBecoming', { name: b.name }) : b.name;
  const btn = h('button.ec-need' + (tone ? '.' + tone : '') + (opts.on ? '.on' : ''), {
    type: 'button', role: 'meter', 'data-act': 'char-type-' + b.id, 'data-row': 'char-bar',
    'aria-label': t('char.barAria', { name: b.name, n: v, th }), 'aria-valuenow': String(v), 'aria-valuemin': '0', 'aria-valuemax': '100',
    'aria-pressed': opts.on ? 'true' : 'false',
    style: { gridTemplateColumns: 'minmax(96px, 1.2fr) 2fr auto', background: opts.on ? 'rgba(255, 255, 255, 0.06)' : 'transparent', color: 'inherit', border: '0', borderBottom: '1px solid var(--line-faint)', padding: '0 6px' } },
    h('span.ec-need-n', { text: label, style: { overflowWrap: 'anywhere' } }),
    h('span.ec-skill-bar', { style: { position: 'relative', overflow: 'visible' } },
      h('i', { style: { width: v + '%' } }),
      h('b', { 'aria-hidden': 'true', style: { position: 'absolute', left: `calc(${th}% - 1px)`, top: '-4px', width: '2px', height: '14px', background: 'var(--text, #fff)', opacity: '0.7' } })),
    h('b.ec-skill-l', { 'data-row': 'char-num', text: t('char.num', { n: v, th }), style: { fontSize: 'var(--fs-2)', whiteSpace: 'nowrap' } }));
  onTap(btn, opts.tap);
  return btn;
}

function scaleBlock(el, s) {
  let ns = null;
  try { ns = nextScale(s); } catch (_) { ns = null; }
  if (!ns) return;
  el.append(info([main(t('char.scale', { name: ns.row.name, n: ns.adults })), help(ns.next ? t('char.scaleNext', { name: ns.next.name, at: ns.next.minAdults, need: ns.need }) : t('char.scaleTop'))], { 'data-row': 'char-scale' }));
  if (ns.next && ns.next.text) el.append(info([help(t('char.scaleOpens', { name: ns.next.name, text: ns.next.text }))], { 'data-row': 'char-scale-opens' }));
}

/** The Hold sheet's Character tab. */
export function characterPane(el, ctx) {
  const s = ctx.s, rec = cityRec(s);
  {
    let ns = null;
    try { ns = nextScale(s); } catch (_) { ns = null; }
    const held = rec && rec.type ? typeRow(rec.type) : null;
    if (ns) el.append(tiles([
      { ic: 'castle', label: t('mx.chr.scale'), value: ns.row.name },
      { ic: 'pop', label: t('mx.chr.adults'), value: ns.adults, sub: ns.next ? t('mx.chr.toNext', { n: ns.need, name: ns.next.name }) : null },
      { ic: 'crown', label: t('mx.chr.type'), value: held ? held.name : t('mx.chr.none') },
    ]));
  }
  el.append(sub(t('char.scaleHead')));
  scaleBlock(el, s);
  el.append(sub(t('char.typeHead')));
  if (!rec) { el.append(info([main(t('char.noRec'))], { 'data-row': 'char-none' })); return; }
  const held = rec.type ? typeRow(rec.type) : null, beco = becomingOf(s), becoRow = beco ? typeRow(beco) : null;
  let head;
  if (held) head = [main(t('char.isType', { a: aType(held.name), epithet: held.epithet })), help(rec.second ? t('char.second', { name: typeRow(rec.second).name }) : t('char.noSecond'))];
  else if (becoRow) { const n = holdsIn(s); head = [main(t('char.becoming', { a: aType(becoRow.name) })), help(t('char.holdsIn', { n }))]; }
  else head = [main(t('char.noType')), help(t('char.noTypeHelp'))];
  if (held && becoRow) head.push(help(t('char.turning', { a: aType(becoRow.name), n: holdsIn(s) })));
  el.append(info(head, { 'data-row': 'char-type' }));

  // the bars: highest first; every bar carries its number
  const bars = typeBars(s).slice().sort((a, b) => b.score - a.score || typeRows().findIndex((r) => r.id === a.id) - typeRows().findIndex((r) => r.id === b.id));
  if (!mem.pick || !typeRow(mem.pick)) mem.pick = (held && held.id) || beco || (bars[0] && bars[0].id) || null;
  const box = h('div.ec-needs', { 'data-row': 'char-bars', role: 'group', 'aria-label': t('char.barsAria') });
  const detail = h('div', { 'data-row': 'char-detail' });
  const paint = () => {
    box.textContent = '';
    for (const b of bars) {
      box.append(bar(b, { held: rec.type === b.id, second: rec.second === b.id, becoming: beco === b.id, on: mem.pick === b.id,
        tap: () => { mem.pick = b.id; paint(); } }));
    }
    detail.textContent = '';
    typeDetail(detail, s, typeRow(mem.pick), bars.find((x) => x.id === mem.pick));
  };
  paint();
  el.append(help(t('char.barsHelp')), box, detail);

  // the last changes
  const hist = (rec.hist || []).slice(-4).reverse();
  if (hist.length) {
    el.append(sub(t('char.histHead')));
    for (const [day, kind, id] of hist) el.append(info([main(histLine(kind, id)), help(t('char.histDay', { d: (day | 0) + 1 }))], { 'data-row': 'char-hist' }));
  }
}

function typeDetail(el, s, row, b) {
  if (!row) return;
  el.append(sub(t('char.detailHead', { name: row.name, epithet: row.epithet })));
  const gf = growsFrom(row);
  el.append(info([main(t('char.grows', { name: row.name, what: gf.join(', ') || t('char.w.none') }))], { 'data-row': 'char-grows' }));
  if (b) el.append(info([help(t('char.needs', { n: b.score | 0, th: b.threshold | 0 }))], { 'data-row': 'char-needs' }));
  if (row.text) el.append(info([help(row.text)], { 'data-row': 'char-gifts' }));
  for (const g of signatures(s, row)) {
    el.append(h('div.ec-row', { 'data-row': 'char-sig', style: row44 },
      h('span', { html: icon(g.built ? 'check' : 'hammer'), 'aria-hidden': 'true', style: { flex: 'none', width: '22px', display: 'inline-flex' } }),
      col(main(t('char.sig', { name: g.name })), help(g.built ? t('char.sigBuilt') : t('char.sigNot')))));
  }
}

function histLine(kind, id) {
  if (kind === 'scale') { const r = scaleRow(id); return t('char.h.scale', { name: r ? r.name : id }); }
  const r = typeRow(id), name = r ? r.name : id;
  return t('char.h.' + (kind === 'second-lost' ? 'secondLost' : kind), { name, a: aType(name) });
}

// ---- the letters (6.1: "Your hold is becoming a Fairstead") -------------------------------------------------------
const seen = new WeakMap();   // s -> Set of history keys already seen this session
const hkey = (e) => `${e[0]}:${e[1]}:${e[2]}`;
/** Words for one history entry's letter, or null (no letter: a lost secondary, a smaller scale). */
export function cityLetterWords(s, kind, id, prevScale = null) {
  if (kind === 'scale') {
    const r = scaleRow(id), p = prevScale ? scaleRow(prevScale) : null;
    if (!r || (p && (p.order | 0) >= (r.order | 0))) return null;
    return { title: t('char.l.scaleT', { name: r.name }), text: t('char.l.scale', { text: r.text || '' }) };
  }
  const r = typeRow(id);
  if (!r) return null;
  const a = aType(r.name);
  if (kind === 'becoming') return { title: t('char.l.becomingT', { a }), text: t('char.l.becoming', { a, epithet: r.epithet, what: growsFrom(r).join(', ') }) };
  if (kind === 'type') return { title: t('char.l.typeT', { a }), text: t('char.l.type', { text: r.text || '', sigs: (r.signature || []).map(sigName).join(t('char.and')) }) };
  if (kind === 'second') return { title: t('char.l.secondT', { name: r.name }), text: t('char.l.second', { a }) };
  if (kind === 'lost') return { title: t('char.l.lostT', { a }), text: t('char.l.lost') };
  return null;
}
/** Once a second: turn new city history into letters (output events only). Returns how many were sent. */
export function cityLetters(s) {
  noteHold(s);   // v0.10.3 AUI: the health tab says what a mixture has done to someone
  const rec = cityRec(s);
  if (!rec || !Array.isArray(rec.hist)) return 0;
  let set = seen.get(s);
  if (!set) { set = new Set(rec.hist.map(hkey)); seen.set(s, set); return 0; }
  let n = 0, prev = null;
  for (const e of rec.hist) {
    const k = hkey(e);
    if (!set.has(k)) {
      set.add(k);
      const w = cityLetterWords(s, e[1], e[2], e[1] === 'scale' ? prev : null);
      if (w && s.rt && s.rt.events) { emit(s, 'letter', { letterId: 'city:' + k, kind: 'city', title: w.title, text: w.text, k: 'city', type: e[2], ck: e[1] }); n++; }
    }
    if (e[1] === 'scale') prev = e[2];
  }
  if (set.size > 64) { const keep = new Set(rec.hist.map(hkey)); seen.set(s, keep); }
  return n;
}
/** A city letter's line in letters.js: the link to Hold > Character. */
export function characterNote(el, ctx, l) {
  const d = (l && l.data) || {};
  const b = h('button.ec-row', { type: 'button', 'data-act': 'char-open', style: row44 }, col(main(t('char.open'))),
    h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { flex: 'none', width: '20px', display: 'inline-flex' } }));
  onTap(b, () => { if (ctx.closeSheet) ctx.closeSheet(); openCharacter(ctx, d.ck !== 'scale' ? d.type : null); });
  el.append(b);
}
