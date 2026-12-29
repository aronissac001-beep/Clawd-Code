// The Guide, the in-game encyclopedia (v0.8 ENC; docs/FEATURES-v08.md F1). UI only: it reads the content
// registry and, for the spoiler rule, a little of the hold; it never writes sim state or sends a command.
//   openGuide(ctx, articleId?, query?, o?)  one sheet: the search field, the kind chips and the list; an article
//                                          pushes inside the same sheet (back arrow, breadcrumb). Landscape with
//                                          room (>= 700 px): the list left 40 %, the article right 60 %.
//                                          o.footer(el): extra blocks under the Guide home (Help's hints).
//   mountGuidePage(root, { onClose })      the same Guide as a full-screen page without a hold (the title's Help)
//   holdView(s)                            the spoiler view of a hold for guideindex.js buildGuide
//   guideIndex(s)                          the index for this hold (built at first open, rebuilt only when what
//                                          the hold has seen changes)
// The last article and the search text are per-viewer UI memory (localStorage, every access in try/catch).
// Rows render 30 at a time (a sentinel loads the next 30 as it scrolls into view, or on a tap).
// t-keys: guide.kind.* guide.one.* guide.f.* guide.l.* guide.v.* guide.ak.* guide.pk.* ship.f.*
import { h, clear, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { registry, def } from '../game/core/content.js';
import { buildGuide, search, KINDS } from './guideindex.js';
import { itemThumb, defThumb, plantThumb, animalThumb } from './thumbs.js';
// The sim's world record and beast table are read, never imported statically: a static edge from the UI's help
// chain into js/game/world and js/game/threat changes the order the sim modules evaluate in (tools/check-imports.mjs).
const worldRec = (s) => (s && s.colony && s.colony.world) || { disc: [] };
let beastByKey = null;   // js/game/threat/beasts/gen.js beastByKey, loaded on first use (already loaded in a running hold)
let beastsAsked = false;
/** Load the beast table reader once (holdView marks a met beast only once it is here; the next open rebuilds). */
export function primeGuide() {
  if (beastsAsked) return;
  beastsAsked = true;
  import('../game/threat/beasts/gen.js').then((m) => { beastByKey = m.beastByKey; }).catch(() => { beastByKey = null; });
}
import { GUIDE } from '../data/text/guide.js';
import { oreKeyGrid } from './ores.js';   // v0.9.8 ORE
import { mechGuideArt } from './mechui.js';   // v0.10.1 MUI
import { flowGuideArt } from './flowui.js';   // v0.10.2 FUI
import { alchGuideArt, guideMixRows } from './alchui.js';   // v0.10.3 AUI
import { modernGuideArt } from './modernui.js';   // v0.11.0 MUI
import { agesArt } from './era.js';
import { WHATSNEW_TEXT, CITYNEW_TEXT } from '../data/text/help.js';

const LS_KEY = 'ec2.guide';
const PAGE = 30;
// the chips: 'creature' folds the animals and the great beasts together
const CHIPS = Object.freeze(['all', 'rule', 'ancestry', 'item', 'structure', 'creature', 'plant', 'room', 'office', 'law', 'research', 'level', 'illness']);
const chipKinds = (c) => (c === 'creature' ? ['animal', 'beast'] : c === 'all' ? KINDS : [c]);

// ---- UI memory -----------------------------------------------------------------------------------------------
const st = { q: '', chip: 'all', sel: null, loaded: false };
function loadMem() {
  if (st.loaded) return;
  st.loaded = true;
  try { const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); if (v && typeof v === 'object') { st.q = typeof v.q === 'string' ? v.q.slice(0, 60) : ''; st.sel = typeof v.a === 'string' ? v.a : null; } } catch (_) { /* private mode: this session remembers */ }
}
function saveMem() { try { localStorage.setItem(LS_KEY, JSON.stringify({ q: st.q, a: st.sel })); } catch (_) { /* not stored */ } }

// ---- the index -----------------------------------------------------------------------------------------------
/** What the hold has seen, for the spoiler rule: discovery kinds, great beasts met, animal kinds on the map. */
export function holdView(s) {
  if (!s) return null;
  const disc = [];
  try { for (const k of worldRec(s).disc || []) disc.push(k); } catch (_) { /* no world record */ }
  const beasts = [];
  try {
    const b = (s.st && s.st.gb && s.st.gb.b) || {};
    for (const key of Object.keys(b).sort()) {
      const r = b[key];
      if (!r || !((r.met | 0) > 0 || (r.slain | 0) >= 0)) continue;
      if (!beastByKey) { primeGuide(); continue; }
      const bb = beastByKey(s, key);
      if (bb && bb.legend && !beasts.includes(bb.legend)) beasts.push(bb.legend);
    }
  } catch (_) { /* no beasts */ }
  const animals = [];
  try { for (const a of s.anim || []) if (a && a.kind && !animals.includes(a.kind)) animals.push(a.kind); } catch (_) { /* none */ }
  return { disc: disc.sort(), beasts: beasts.sort(), animals: animals.sort() };
}
let INDEX = null, SIG = null;
export function guideIndex(s) {
  const view = holdView(s);
  const sig = view ? JSON.stringify(view) : 'none';
  if (!INDEX || sig !== SIG) { INDEX = buildGuide(registry(), view); SIG = sig; }
  return INDEX;
}

// ---- small pieces --------------------------------------------------------------------------------------------
const kindOne = (e) => t('guide.one.' + e.kind);
const titleOf = (e) => (e.unseen ? t('guide.notSeen') : e.title);
function thumb(e, size) {
  if (e.unseen) return h('span.ec-gd-ic', { html: icon('mystery') });
  let c = null;
  try {
    if (e.kind === 'animal') c = animalThumb(def('animal', e.rid), size);
    else if (e.art && e.art.kind === 'item') c = itemThumb(def('item', e.art.id), size);
    else if (e.art && e.art.kind === 'struct') c = defThumb(def('structure', e.art.id) || { id: e.art.id, art: e.art.id }, size);
    else if (e.kind === 'plant') c = plantThumb(def('plant', e.rid), size);   // v0.12.3: as it looks on the map
  } catch (_) { c = null; }
  return c || h('span.ec-gd-ic', { html: icon(e.ic || 'info') });
}
const factValue = (f) => (f.vk ? t(f.vk, f.vars || undefined) : String(f.v));

/** One 44 pt list row: thumb, title, kind (when the list mixes kinds), chevron. */
function row(e, nav, showKind) {
  const b = h('button.ec-gd-row' + (e.unseen ? '.unseen' : '') + (nav.current && nav.current() === e.id ? '.on' : ''), { type: 'button', 'data-act': 'guide-row', 'data-id': e.id, 'aria-label': `${titleOf(e)}, ${kindOne(e)}` },
    h('span.ec-gd-art', null, thumb(e, 32)),
    h('span.ec-gd-t', { text: titleOf(e) }),
    showKind ? h('span.ec-gd-k', { text: kindOne(e) }) : null,
    h('span.ec-gd-chev', { html: icon('chev'), 'aria-hidden': 'true' }));
  onTap(b, () => nav.open(e.id));
  return b;
}
/** Rows, PAGE at a time: the sentinel button loads the next page when tapped or scrolled into view. */
function rows(box, list, nav, showKind) {
  let at = 0, io = null;
  const more = h('button.ec-gd-more', { type: 'button', 'data-act': 'guide-more' });
  const step = () => {
    const end = Math.min(list.length, at + PAGE);
    const frag = document.createDocumentFragment();
    for (; at < end; at++) frag.append(row(list[at], nav, showKind));
    more.before(frag);
    if (at >= list.length) { more.remove(); if (io) io.disconnect(); }
    else more.textContent = t('guide.more', { n: list.length - at });
  };
  onTap(more, step);
  box.append(more);
  step();
  if (at < list.length && typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((xs) => { if (xs.some((x) => x.isIntersecting)) step(); }, { rootMargin: '120px' });
    io.observe(more);
  }
}

// ---- the Guide home: search, chips, results -------------------------------------------------------------------
function homeView(el, idx, nav, o = {}) {
  const wrap = h('div.ec-gd');
  const input = h('input.ec-gd-search', { type: 'search', 'data-act': 'guide-search', placeholder: t('guide.search'), 'aria-label': t('guide.search'),
    autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: '60', value: st.q });
  const clr = h('button.ec-ibtn.ec-gd-clear', { type: 'button', 'data-act': 'guide-clear', 'aria-label': t('guide.clear'), html: icon('x') });
  const field = h('div.ec-gd-field', { role: 'search' }, h('span.ec-gd-lens', { html: icon('search'), 'aria-hidden': 'true' }), input, clr);
  const chips = h('div.ec-gd-chips', { role: 'tablist', 'aria-label': t('guide.kinds') });
  const res = h('div.ec-gd-res', { 'aria-live': 'polite' });
  const paintChips = () => {
    clear(chips);
    for (const c of CHIPS) {
      const on = st.chip === c;
      const b = h('button.ec-gd-chip' + (on ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', 'data-act': 'guide-chip', 'data-chip': c, text: t('guide.kind.' + c) });
      onTap(b, () => { st.chip = c; paintChips(); paint(); });
      chips.append(b);
    }
  };
  const paint = () => {
    clear(res);
    clr.hidden = !st.q;
    const kinds = chipKinds(st.chip);
    if (st.q.trim()) {
      const r = search(idx, st.q);
      const groups = r.groups.filter((g) => kinds.includes(g.kind));
      const n = groups.reduce((a, g) => a + g.entries.length, 0);
      const mixes = o.mixes ? o.mixes(st.q) : null;   // v0.10.3 AUI: the mixtures this hold knows, by name
      if (mixes && st.chip === 'all') res.append(mixes);
      if (!n && mixes && st.chip === 'all') return;
      if (!n) { res.append(h('div.ec-empty', { role: 'note' }, h('span.ec-empty-ic', { html: icon('book') }), h('b.ec-empty-t', { text: t('guide.noResults', { q: st.q.trim() }) }), h('p.ec-empty-p', { text: t('guide.noResultsHint') }))); return; }
      res.append(h('p.ec-gd-count', { text: t('guide.results', { n }) }));
      for (const g of groups) {
        res.append(h('h3.ec-gd-gh', { text: `${t('guide.one.' + g.kind)} (${g.entries.length})` }));
        const box = h('div.ec-gd-list', { role: 'list' });
        res.append(box);
        rows(box, g.entries, nav, false);
      }
      return;
    }
    if (st.chip === 'all') {
      res.append(h('h3.ec-gd-gh', { text: t('guide.startHere') }));
      const box = h('div.ec-gd-list', { role: 'list' });
      res.append(box);
      rows(box, ['rule.start', 'rule.new', ...GUIDE.cards].map((id) => idx.byId.get(id)).filter(Boolean), nav, false);
      res.append(h('h3.ec-gd-gh', { text: t('guide.browse') }));
      const kb = h('div.ec-gd-list', { role: 'list' });
      for (const c of CHIPS.slice(1)) {
        const n = chipKinds(c).reduce((a, k) => a + (idx.byKind.get(k) || []).length, 0);
        if (!n) continue;
        const b = h('button.ec-gd-row', { type: 'button', 'data-act': 'guide-kind', 'data-chip': c },
          h('span.ec-gd-art', null, h('span.ec-gd-ic', { html: icon(c === 'creature' ? 'eye' : idx.byKind.get(c) && idx.byKind.get(c)[0] ? (c === 'ancestry' ? 'pop' : idx.byKind.get(c)[0].ic) : 'info') })),
          h('span.ec-gd-t', { text: t('guide.kind.' + c) }), h('span.ec-gd-k', { text: String(n) }), h('span.ec-gd-chev', { html: icon('chev'), 'aria-hidden': 'true' }));
        onTap(b, () => { st.chip = c; paintChips(); paint(); const on = chips.querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' }); });
        kb.append(b);
      }
      res.append(kb);
      if (o.footer) { try { o.footer(res); } catch (_) { /* the hints are a nicety */ } }
      return;
    }
    const list = kinds.flatMap((k) => idx.byKind.get(k) || []);
    res.append(h('p.ec-gd-count', { text: t('guide.results', { n: list.length }) }));
    const box = h('div.ec-gd-list', { role: 'list' });
    res.append(box);
    rows(box, list, nav, kinds.length > 1);
  };
  let timer = 0;
  input.addEventListener('input', () => {
    st.q = input.value.slice(0, 60);
    clearTimeout(timer);
    timer = setTimeout(() => { paint(); saveMem(); }, 60);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  onTap(clr, () => { st.q = ''; input.value = ''; paint(); saveMem(); input.focus(); });
  wrap.append(field, chips, res);
  el.append(wrap);
  paintChips();
  paint();
  requestAnimationFrame(() => { const on = chips.querySelector('.on'); if (on && on.scrollIntoView && st.chip !== 'all') on.scrollIntoView({ block: 'nearest', inline: 'center' }); });
  return wrap;
}

/** Every change by version, the newest first: [{ ver, cards }]. A card's id ends in its version (mix103 is 0.10.3); '' is before 0.7.0. */
export function newsSets() {
  const by = new Map([['', Object.values(CITYNEW_TEXT.cards)]]);
  for (const [id, c] of Object.entries(WHATSNEW_TEXT.cards)) {
    const n = (/\d+$/.exec(id) || [''])[0], ver = !n ? '' : n.length === 1 ? `0.${n}.0` : `0.${n.slice(0, -1)}.${n.slice(-1)}`;
    if (by.has(ver)) by.get(ver).push(c); else by.set(ver, [c]);
  }
  const old = by.get(''); by.delete('');
  const num = (v) => v.split('.').reduce((n, x) => n * 100 + Number(x), 0);
  return [...by].map(([ver, cards]) => ({ ver, cards })).sort((a, b) => num(b.ver) - num(a.ver)).concat({ ver: '', cards: old });
}
/** The Guide's page of them: the last few versions, the older ones on a tap. */
function newsPage() {
  const box = h('div'), sets = newsSets(), first = 3;
  const add = (l) => { for (const v of l) { box.append(h('h3.ec-sub', { text: v.ver ? t('guide.version', { ver: v.ver }) : t('guide.versionOld') })); for (const c of v.cards) box.append(h('p.ec-gd-p', null, h('b', { text: c.title + '. ' }), c.how)); } };
  add(sets.slice(0, first));
  const m = h('button.ec-gd-more', { type: 'button', 'data-act': 'guide-more', text: t('guide.olderNews') });
  onTap(m, () => { m.remove(); add(sets.slice(first)); });
  box.append(m);
  return box;
}

// ---- one article ----------------------------------------------------------------------------------------------
function articleView(el, e, idx, nav) {
  const art = h('article.ec-gd-art-page', { 'data-article': e.id });
  art.append(h('div.ec-hero', null,
    h('span.ec-hero-art', null, thumb(e, 56)),
    h('div.ec-hero-t', null, h('b.ec-hero-n', { text: titleOf(e) }), h('span.ec-hero-chips', null, h('span.ec-pill.brass', null, h('span', { text: kindOne(e) }))))));
  if (e.unseen) { art.append(h('p.ec-gd-p', { text: t('guide.notSeenText') })); el.append(art); return art; }
  for (const p of String(e.text || '').split(/\n\n+/)) if (p.trim()) art.append(h('p.ec-gd-p', { text: p.trim() }));
  if (e.id === 'rule.machines') { try { art.append(mechGuideArt()); } catch (_) { /* no art here */ } }   // v0.10.1 MUI
  { let fa = null; try { fa = flowGuideArt(e.id) || alchGuideArt(e.id) || modernGuideArt(e.id); } catch (_) { fa = null; } if (fa) art.append(fa); }   // v0.10.2 FUI, v0.10.3 AUI
  if (e.id === 'rule.ores') art.append(oreKeyGrid());   // v0.9.8 ORE: the key, in the rock's own art
  if (e.id === 'rule.new') art.append(newsPage());
  if (e.id === 'rule.ages') art.querySelector('.ec-gd-p').after(agesArt());
  if (e.facts.length) {
    art.append(h('h3.ec-sub', { text: t('guide.facts') }));
    const grid = h('dl.ec-gd-facts');
    for (const f of e.facts) grid.append(h('div.ec-gd-fact', null, h('dt', { text: t(f.k) }), h('dd', { text: factValue(f) })));
    art.append(grid);
  }
  for (const l of e.links) {
    art.append(h('h3.ec-sub', { text: t(l.k) }));
    const box = h('div.ec-gd-list', { role: 'list' });
    art.append(box);
    const list = l.ids.map((id) => idx.byId.get(id)).filter(Boolean);
    const first = list.slice(0, 8);
    for (const x of first) box.append(row(x, nav, true));
    if (list.length > first.length) {
      const m = h('button.ec-gd-more', { type: 'button', 'data-act': 'guide-more', text: t('guide.showAll', { n: list.length }) });
      onTap(m, () => { m.remove(); for (const x of list.slice(8)) box.append(row(x, nav, true)); });
      box.append(m);
    }
  }
  el.append(art);
  return art;
}

// ---- in game: the sheet ---------------------------------------------------------------------------------------
const roomy = (land) => typeof window !== 'undefined' && land && window.innerWidth >= 700;

/** Open the Guide (at an article, with a query). Inside an open sheet it pushes; otherwise it opens a sheet. */
export function openGuide(ctx, articleId = null, query = null, o = {}) {
  loadMem();
  const idx = guideIndex(ctx && ctx.s);
  if (query !== null && query !== undefined) st.q = String(query).slice(0, 60);
  const target = articleId && idx.byId.has(articleId) ? articleId : null;
  const split = () => roomy(ctx.isLand ? ctx.isLand() : false);
  const isOpen = () => !!(ctx.sheets && ctx.sheets.isOpen && ctx.sheets.isOpen());
  let paneSel = null;   // the split view's right pane
  if (ctx && ctx.s) o = { ...o, mixes: (q) => guideMixRows(ctx, q) };   // v0.10.3 AUI
  const nav = {
    current: () => (split() ? st.sel : null),
    open: (id) => {
      const e = idx.byId.get(id);
      if (!e) return;
      st.sel = id; saveMem();
      if (split() && paneSel) { paintPane(); for (const r of document.querySelectorAll('.ec-gd-row.on')) r.classList.remove('on'); for (const r of document.querySelectorAll(`.ec-gd-row[data-id="${id}"]`)) r.classList.add('on'); return; }
      ctx.openSheet(titleOf(e), (el) => articleView(el, e, idx, nav), { push: true, crumb: titleOf(e), help: '-', onClose: null });
    },
  };
  function paintPane() {
    if (!paneSel) return;
    clear(paneSel);
    const e = st.sel ? idx.byId.get(st.sel) : null;
    if (e) articleView(paneSel, e, idx, nav);
    else paneSel.append(h('div.ec-empty', { role: 'note' }, h('span.ec-empty-ic', { html: icon('book') }), h('b.ec-empty-t', { text: t('guide.pick') })));
    paneSel.scrollTop = 0;
  }
  const build = (el) => {
    paneSel = null;
    if (split()) {
      const left = h('div.ec-gd-pane.ec-gd-left'), right = h('div.ec-gd-pane.ec-gd-right', { 'aria-live': 'polite' });
      el.append(h('div.ec-gd-split', null, left, right));
      homeView(left, idx, nav, o);
      paneSel = right;
      paintPane();
    } else homeView(el, idx, nav, o);
  };
  if (target) st.sel = target;
  ctx.openSheet(t('guide.title'), build, { push: isOpen(), crumb: t('guide.title'), detent: 'large', help: '-' });
  if (target && !split()) { const e = idx.byId.get(target); ctx.openSheet(titleOf(e), (el) => articleView(el, e, idx, nav), { push: true, crumb: titleOf(e), help: '-' }); }
  saveMem();
}

// ---- without a hold: a full-screen page (the title's Help) ------------------------------------------------------
let page = null;
/** Mount the Guide over root as a page with its own back arrow and close. Returns { close }. */
export function mountGuidePage(root, { onClose = null, articleId = null } = {}) {
  if (page) page.close(false);
  loadMem();
  const idx = guideIndex(null);
  const stack = [];   // article ids pushed over the home
  const node = h('section.ec-gd-page', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('guide.title'), tabindex: '-1' });
  const head = h('div.ec-panel-head.ec-gd-head'), body = h('div.ec-gd-body');
  node.append(head, body);
  const land = () => typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
  let paneSel = null;
  const nav = {
    current: () => (paneSel ? st.sel : null),
    open: (id) => { if (!idx.byId.has(id)) return; st.sel = id; saveMem(); if (paneSel) { render(); return; } stack.push(id); render(); },
  };
  const close = (call = true) => { node.remove(); page = null; document.removeEventListener('keydown', esc); if (call && onClose) onClose(); };
  const back = () => { if (stack.length) { stack.pop(); render(); } else close(); };
  const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); back(); } };
  function render() {
    const sy = body.scrollTop;
    clear(head); clear(body);
    const top = stack.length ? idx.byId.get(stack[stack.length - 1]) : null;
    const bk = h('button.ec-ibtn.ec-close', { type: 'button', 'data-act': 'guide-back', 'aria-label': stack.length ? t('guide.backTo', { title: stack.length > 1 ? titleOf(idx.byId.get(stack[stack.length - 2])) : t('guide.title') }) : t('guide.close'), html: icon('back') });
    onTap(bk, back);
    const x = h('button.ec-ibtn.ec-close', { type: 'button', 'data-act': 'guide-close', 'aria-label': t('guide.close'), html: icon('x') });
    onTap(x, () => close());
    head.append(bk, h('h2', { text: top ? titleOf(top) : t('guide.title') }), h('span.ec-head-r', null, x));
    paneSel = null;
    if (top) { articleView(body, top, idx, nav); body.scrollTop = 0; return; }
    if (roomy(land())) {
      const left = h('div.ec-gd-pane.ec-gd-left'), right = h('div.ec-gd-pane.ec-gd-right', { 'aria-live': 'polite' });
      body.append(h('div.ec-gd-split', null, left, right));
      homeView(left, idx, nav);
      paneSel = right;
      const e = st.sel ? idx.byId.get(st.sel) : null;
      if (e) articleView(right, e, idx, nav);
      else right.append(h('div.ec-empty', { role: 'note' }, h('span.ec-empty-ic', { html: icon('book') }), h('b.ec-empty-t', { text: t('guide.pick') })));
    } else { homeView(body, idx, nav); body.scrollTop = sy; }
  }
  if (articleId && idx.byId.has(articleId)) { st.sel = articleId; if (!roomy(land())) stack.push(articleId); }
  document.addEventListener('keydown', esc);
  root.append(node);
  render();
  try { node.focus({ preventScroll: true }); } catch (_) { /* old engines */ }
  page = { close, node };
  return page;
}
