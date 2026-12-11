// The fall and the Ruin, the screens (owner I; EMBERCROWN-FORTRESS.md 1.3, F8). The state, the slots and
// the fall test are A's (js/game/colony/fall.js, js/main.js); this module only reads them.
//
// A hold falls when no colonist is free and able for 24 game hours. The fall is final: there is no
// Reclaim, and the Fallen card offers no backup (Recover from a device problem lives in Settings >
// Storage). What the player gets is the record:
//   hearthColdView(el, summary, acts)   the final screen, "The hold has fallen" (v0.6.2: once titled "The Hearth goes cold"): years lived, deeds, the
//                                       dead with causes, the deepest distance into rock (levels in the
//                                       fortress), named artifacts, great beasts slain, the last page
//   annalsView(el, s)                   the Annals, read-only (Stage 2.9: the Chronicle, by year)
//   annalsText(s)                       the same as plain text (the Export's .txt)
//   fallenCard(card, on)                the title's Fallen card: a greyed banner, "Fell in Year 3,
//                                       Ashfall day 4", Annals, View the ruin, Export, Delete. No Continue.
//   loadRuinState(id)                   a colony's newest readable copy as a state (no app.s side effects)
//   prepareRuinExport(id, s?)           the two export files, built ahead of the tap (iOS needs the share
//                                       sheet inside the tap); shareRuinExport(prep) shares or downloads
//   playDefeat()                        the defeat stinger (D's audio)
// The read-only ruin viewer is the in-game shell in ruin mode (shell.js: no commands, no speed, nothing
// ticks; camera, inspection and sheets stay).
import { h, onTap, icon } from './kit.js';
import { dateText, yearOf, DAYS_PER_YEAR } from '../game/core/time.js';
import { chronLine } from '../game/colony/chronicle.js';
import { def } from '../game/core/content.js';
import { fallSummary, isFallen } from '../game/colony/fall.js';
import { installSim } from '../game/core/setup.js';
import { readSlots, exportBlob } from '../game/save/slots.js';
import { loadBlob } from '../game/save/colonysave.js';
import { audio } from '../engine/audio.js';
import { STAGE } from './stage.js';
import { t } from './strings.js';

export const RUIN_TEXT = Object.freeze({
  title: t('ruin.theHearthGoesCold'),
  banner: t('ruin.fallen'),
  view: t('ruin.viewTheRuin'), viewSub: t('ruin.theMapAsIt'),
  annals: t('ruin.annals'), annalsSub: t('ruin.theHoldSStory'),
  export: t('ruin.export'), exportSub: t('ruin.theSaveAndThe'),
  del: 'Delete', delSure: t('ruin.deleteForGood'), delSub: t('ruin.thisCannotBeUndone'),
  leave: t('ruin.backToTheTitle'),
  readOnly: t('ruin.thisHoldHasFallen'),
  never: t('ruin.aFallenHoldStays'),
});

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** "Fell in Year 3, Ashfall day 4" (the card and the final screen). */
export const fellLine = (fellAt) => (Number.isInteger(fellAt) ? t('ruin.fellIn', { v1: dateText(fellAt) }) : t('ruin.fallen'));
/** "3 years and 12 days" or "40 days". */
export function livedText(days) {
  const y = Math.floor(days / DAYS_PER_YEAR), d = days % DAYS_PER_YEAR;
  if (!y && !d) return t('ruin.lessThanADay');
  if (!y) return plural(d, 'day');
  return d ? t('ruin.and', { v1: plural(y, 'year'), v2: plural(d, 'day') }) : plural(y, 'year');
}

/** The defeat stinger (1.3): plays once when a hold falls. Silent where audio is locked or missing. */
export function playDefeat() { try { audio.play('defeat', { vol: 0.9 }); } catch (_) { /* no audio */ } }

// ---- The final screen ------------------------------------------------------------------------------
/**
 * Fill `el` with "The hold has fallen". summary: colony/fall.js fallSummary(s). acts: [{ label, sub?, act,
 * fn, primary? }] (View the ruin, Annals, Export, Back to the title), shown as full-width buttons.
 */
export function hearthColdView(el, summary, acts = []) {
  const sm = summary || {};
  el.classList.add('ec-cold');
  el.append(h('div.ec-cold-head', null, h('span.ec-cold-ic', { html: icon('flame') }),
    h('div', null, h('p.ec-cold-name', { text: sm.name || t('ruin.theHold') }), h('p.ec-cold-when', { text: t('ruin.after', { v1: fellLine(sm.fellAt), v2: livedText(sm.daysLived | 0) }) }))));
  el.append(h('p.ec-note', { text: t('ruin.noOneWasLeft') }));
  const sec = (title, rows, empty) => {
    el.append(h('h3.ec-sub', { text: title }));
    if (!rows.length) { el.append(h('p.ec-bio-d', { text: empty })); return; }
    const list = h('ul.ec-cold-list');
    for (const r of rows) list.append(h('li', { text: r }));
    el.append(list);
  };
  const dead = (sm.dead || []).slice().sort((a, b) => (a.tick || 0) - (b.tick || 0));
  sec(dead.length ? t('ruin.theDead', { length: dead.length }) : t('ruin.theDead2'), dead.map((d) => `${d.name}: ${d.cause}${Number.isInteger(d.tick) ? `, ${dateText(d.tick)}` : ''}`), t('ruin.noOneDiedBefore'));
  sec(t('ruin.deeds'), (sm.deeds || []).map((d) => deedName(d)), t('ruin.noDeedsWereDone'));
  el.append(h('h3.ec-sub', { text: t('ruin.theDeep') }), h('p.ec-bio-d', { text: sm.deepest > 0 ? t('ruin.deepestUnderTheRock', { v1: plural(sm.deepest, 'tile') }) : t('ruin.theHoldNeverWent') }));
  sec(t('ruin.namedWorks'), (sm.artifacts || []).map((a) => (a.maker ? t('ruin.madeBy', { name: a.name, maker: a.maker }) : a.name)), t('ruin.noNamedWorkWas'));
  sec(t('ruin.greatBeastsSlain'), sm.beasts || [], t('ruin.none'));
  const page = (sm.lastPage || []).filter((e) => e && e[1] !== 'year');
  sec(t('ruin.theLastPage'), page.map((e) => `${dateText(e[0])}: ${chronLine(e)}`), t('ruin.theChronicleIsEmpty'));
  if (acts.length) {
    const box = h('div.ec-cold-acts');
    for (const a of acts) {
      const b = h('button.ec-btn' + (a.primary ? '.primary' : ''), { type: 'button', 'data-act': a.act }, h('span.ec-btn-label', { text: a.label }), a.sub ? h('span.ec-btn-sub', { text: a.sub }) : null);
      onTap(b, a.fn);
      box.append(b);
    }
    el.append(box);
  }
  return el;
}
/** A deed id (colony.deeds) as words: the data row's name when the registry has it. */
function deedName(id) {
  if (id && typeof id === 'object') return id.name || id.id || '';
  let d = null;
  try { d = def('deed', id); } catch (_) { d = null; }
  if (d && d.name) return d.name;
  return String(id).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

// ---- The Annals (Stage 2.9: the Chronicle) -----------------------------------------------------------
/** Every Chronicle entry, oldest first: [{ tick, year, date, kind, text }] (yearly summaries keep their place). */
export function annalsEntries(s) {
  return (s.chron || []).map((e) => ({ tick: e[0], year: yearOf(e[0]) + 1, date: dateText(e[0]), kind: e[1], text: chronLine(e) }));
}
/** The Annals as plain text, for the Export (a .txt beside the save). */
export function annalsText(s) {
  const out = [t('ruin.theAnnals', { name: s.name }), ''];
  const sm = fallSummary(s);
  if (sm.fallen) out.push(t('ruin.after', { v1: fellLine(sm.fellAt), v2: livedText(sm.daysLived) }), '');
  let year = null;
  for (const e of annalsEntries(s)) {
    if (e.year !== year) { year = e.year; out.push('', t('ruin.year', { year })); }
    out.push(e.kind === 'year' ? `  ${e.text}` : `  ${e.date}: ${e.text}`);
  }
  if (sm.dead.length) { out.push('', t('ruin.theDead2')); for (const d of sm.dead) out.push(`  ${d.name}: ${d.cause}`); }
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
/** The Annals, read-only: year headings, then each line with its date. */
export function annalsView(el, s) {
  el.classList.add('ec-annals');
  const sm = fallSummary(s);
  el.append(h('p.ec-note', { text: sm.fallen ? t('ruin.after2', { name: s.name, v1: fellLine(sm.fellAt), v2: livedText(sm.daysLived) }) : t('ruin.theStorySoFar', { name: s.name }) }));
  const all = annalsEntries(s);
  if (!all.length) { el.append(h('p.ec-bio-d', { text: t('ruin.theAnnalsAreEmpty') })); return el; }
  let year = null, list = null;
  for (const e of all) {
    if (e.year !== year) { year = e.year; el.append(h('h3.ec-sub', { text: t('ruin.year', { year }) })); list = h('ul.ec-cold-list'); el.append(list); }
    list.append(h('li', null, e.kind === 'year' ? null : h('span.ec-annals-d', { text: e.date.replace(/^Year \d+, /, '') + ': ' }), e.text));
  }
  return el;
}

// ---- The title's Fallen card --------------------------------------------------------------------------
/**
 * The Fallen card (1.3) for a colony card (slots.cardOf: { id, name, fallen, fallenAt, pop, ... }).
 * on: { annals(card), view(card), export(card), del(card) }. Delete asks once more on the card itself.
 */
export function fallenCard(card, on = {}) {
  const el = h('section.ec-fallen', { 'aria-label': t('ruin.fallen2', { name: card.name }), 'data-colony': card.id },
    h('div.ec-fallen-banner', null, h('span.ec-fallen-ic', { html: icon('ruin') }), h('span.ec-fallen-tag', { text: RUIN_TEXT.banner })),
    h('p.ec-fallen-name', { text: card.name }),
    h('p.ec-fallen-when', { text: fellLine(card.fallenAt) }));
  const row = h('div.ec-fallen-acts');
  const btn = (label, act, ic, fn) => {
    const b = h('button.ec-fallen-b', { type: 'button', 'data-act': act, 'data-colony': card.id }, h('span', { html: icon(ic) }), h('span.ec-fallen-bl', { text: label }));
    onTap(b, fn);
    return b;
  };
  row.append(
    btn(RUIN_TEXT.annals, 'ruin-annals', 'book', () => on.annals && on.annals(card)),
    btn(RUIN_TEXT.view, 'ruin-view', 'eye', () => on.view && on.view(card)),
    btn(RUIN_TEXT.export, 'ruin-export', 'export', () => on.export && on.export(card)),
  );
  const del = btn(RUIN_TEXT.del, 'ruin-delete', 'trash', () => {
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.classList.add('bad'); del.querySelector('.ec-fallen-bl').textContent = RUIN_TEXT.delSure; return; }
    if (on.del) on.del(card);
  });
  row.append(del);
  el.append(row);
  return el;
}

// ---- Loading and exporting a ruin ---------------------------------------------------------------------
/** The colony's newest readable copy as a state (the sim installed at the UI's stage); null when none is stored. */
export async function loadRuinState(id) {
  installSim({ stage: STAGE });
  let err = null;
  for (const slot of await readSlots(id)) {
    try { const s = await loadBlob(slot.bytes); s.id = id; return s; } catch (e) { err = e; }
  }
  if (err) throw err;
  return null;
}
/**
 * The two export files of a colony: its newest save (.ecsave) and its Annals (.txt). `s` (the loaded
 * state) saves a second read. Resolves to { id, files: [{ name, bytes, type }], at }.
 */
export async function prepareRuinExport(id, s = null) {
  const ex = await exportBlob(id);
  const st = s || await loadRuinState(id);
  const text = st ? annalsText(st) : '';
  const base = ex.filename.replace(/\.ecsave$/, '');
  const files = [{ name: ex.filename, bytes: ex.bytes, type: 'application/octet-stream' }];
  if (text) files.push({ name: `${base}-annals.txt`, bytes: new TextEncoder().encode(text), type: 'text/plain' });
  return { id, files, at: Date.now(), fallen: !!(st && isFallen(st)) };
}
/** Share both files (the share sheet), else download them. Call it from the tap. -> { ok, via, names } */
export async function shareRuinExport(prep) {
  const names = prep.files.map((f) => f.name);
  const asFiles = typeof File === 'function' ? prep.files.map((f) => new File([f.bytes], f.name, { type: f.type })) : null;
  try {
    if (asFiles && navigator.canShare && navigator.share && navigator.canShare({ files: asFiles })) {
      await navigator.share({ files: asFiles, title: names[0] });
      return { ok: true, via: 'share', names };
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return { ok: false, via: 'share', reason: 'cancelled', names };
  }
  for (const f of prep.files) download(f.bytes, f.name, f.type);
  return { ok: true, via: 'download', names };
}
function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
/** The toast after an export. */
export const exportedText = (r) => (!r || !r.ok ? (r && r.reason === 'cancelled' ? '' : t('ruin.theExportFailed')) : r.via === 'share' ? t('ruin.exportedTheSaveAnd') : t('ruin.savedToYourDownloads', { v1: r.names.join(' and ') }));
