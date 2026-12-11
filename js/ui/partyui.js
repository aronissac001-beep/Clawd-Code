// The band sheet, "Ready the band" (owner I; EMBERCROWN-WORLD.md 3.5, 3.8, G11; step W4.6). Four segments, each one
// screen at most, drawn into the embark panel after Settle here:
//   Liege     the civs within 12 travel days: crest, people, ethic summary, relations with the other neighbours
//   Start     the starts.js presets with a fit word; a new people's preset with no civ of that people in the world is
//             listed as unavailable with its reason (a world made before W4)
//   Party     one card per colonist: portrait, people, two top skills, a trait, a backstory line; Reroll, the people
//             picker (the liege's and friendly peoples only), the name
//   Supplies  a budget of crowns over rows grouped Food, Materials, Tools, Animals, Seeds; 44 pt - and + steppers;
//             the preset's list pre-filled; Reset restores it; leftover crowns become coins
// The footer always shows Found now (the preset as it comes, no record) and Found the hold (with the record).
//   openBand(panel, opt)   opt: { realm, rx, ry, starts (embark.js startRows), start, difficulty, onBack(),
//                          onFoundNow(start), onFound(prep, start) }; returns { state(), destroy() }
//   bandText               the strings below until the 'band.*' rows land in strings-en.js (G25; W4.6 report)
// Render-side only: the cards come from setup.js prepParty, the same rolls foundColony makes from the record
// (3.5 item 3: card n, reroll k on its own seeded streams, never s.rng). Nothing here touches a hold's state.
import { h, clear, onTap, icon } from './kit.js';
import { ICON_NAMES } from './icons.js';
import { def } from '../game/core/content.js';
import { SKILL_IDS } from '../game/core/schema.js';
import { prepParty, normPrep, newPrep, liegeChoices, supplyRows, supplyCost, suppliesCost, defaultSupplies, SUPPLY_GROUPS } from '../game/core/setup.js';
import { relStatic } from '../game/colony/factions.js';
import { CIVKINDS } from '../data/realm/civkinds.js';
import { civName, peopleWord, CIVKIND_WORDS } from '../data/text/realm.js';
import { crestCanvas, ethicLines } from './peoplesui.js';
import { portraitSpec, paintPortrait, gridCanvas } from '../engine/art/portrait.js';
import { t as $t } from './strings.js';

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** Tenths of a crown as words: whole crowns with commas, else one decimal. */
const crowns = (tenths) => (tenths % 10 === 0 ? num(tenths / 10) : (tenths / 10).toFixed(1));
export const bandText = Object.freeze({
  title: $t('partyui.readyTheBand'), back: $t('partyui.back'),
  seg: { liege: $t('partyui.liege'), start: $t('partyui.start'), party: $t('partyui.party'), supplies: $t('partyui.supplies') },
  liegeIntro: $t('partyui.whoBacksTheHold'),
  noCivs: $t('partyui.noPeopleLiveIn'),
  noLiege: $t('partyui.noPeopleWithin12'),
  days: (d) => $t('partyui.away', { d, v1: d === 1 ? 'day' : 'days' }),
  civSub: (people, kind, days) => `${people} ${kind} · ${days}`.trim(),
  friends: (list) => $t('partyui.friends', { list }), foes: (list) => $t('partyui.waryOf', { list }),
  noEthic: $t('partyui.holdsNoStrongBeliefs'),
  partyIntro: $t('partyui.rerollACardChoose'),
  reroll: $t('partyui.reroll'), rerollAria: (name) => $t('partyui.reroll2', { name }), people: $t('partyui.people'), name: $t('partyui.name'), nameAria: (k) => $t('partyui.nameOfColonist', { k }),
  ageOf: (people, age) => `${people}, ${age}`,
  skills: (a, b) => (b ? `${a} · ${b}` : a), skill: (name, lvl) => `${name} ${lvl}`,
  trait: (t) => $t('partyui.trait', { t }), story: (b) => $t('partyui.was', { b }),
  onlyPeople: (p) => $t('partyui.onlyCanBeChosen', { p }),
  budget: (b, spent, left) => $t('partyui.ofCrownsSpentLeft', { v1: num(spent), v2: num(b), v3: num(left) }),
  reset: $t('partyui.reset'), resetAria: $t('partyui.resetToThePreset'),
  group: { food: $t('partyui.food'), materials: $t('partyui.materials'), tools: $t('partyui.tools'), animals: $t('partyui.animals'), seeds: $t('partyui.seeds') },
  each: (p) => $t('partyui.each', { p }), price: (tenths) => $t('partyui.cr', { v1: crowns(tenths) }),
  less: (name) => $t('partyui.fewer', { name }), more: (name) => $t('partyui.more', { name }),
  foundNow: $t('partyui.foundNow'), foundNowSub: $t('partyui.thePresetAsIt'),
  found: $t('partyui.foundTheHold'), foundSub: $t('partyui.withThisBandAnd'),
  unavailable: (people) => $t('partyui.noLiveInThis', { people }),
  far: (people) => $t('partyui.noLiveWithin12', { people }),
  kind: (kind) => $t('partyui.noWithin12Days', { kind }),
});
const T = bandText;
const kindOf = (c) => (typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id : c.kind);
const joinW = (xs) => (xs.length <= 1 ? xs.join('') : $t('partyui.and', { v1: xs.slice(0, -1).join(', '), v2: xs[xs.length - 1] }));
const para = (text, extra = {}) => h('p', { text, style: { margin: '0', fontSize: 'var(--fs-2, 15px)', color: 'var(--dim, #d3c3a3)', lineHeight: '1.35', ...extra } });
const btn = (spec, act, label, sub, fn, attrs = {}) => {
  const b = h('button.ec-btn' + spec, { type: 'button', 'data-act': act, ...attrs }, h('span.ec-btn-label', { text: label }), sub ? h('span.ec-btn-sub', { text: sub }) : null);
  if (fn) onTap(b, fn);
  return b;
};
const ibtn = (act, text, label, fn, style = {}) => onTap(h('button.ec-ibtn', { type: 'button', 'data-act': act, 'aria-label': label, style: { minWidth: '44px', minHeight: '44px', fontSize: 'var(--fs-3, 16px)', fontWeight: '650', flex: 'none', ...style } }, text), fn);

/** A colonist's two best skills, as words ("Mining 6 · Construction 4"). */
export function topSkills(c) {
  const order = SKILL_IDS.map((id, i) => [id, c.sk[i][0] | 0]).sort((a, b) => b[1] - a[1] || SKILL_IDS.indexOf(a[0]) - SKILL_IDS.indexOf(b[0]));
  const w = order.slice(0, 2).map(([id, lvl]) => T.skill((def('skill', id) || { name: id }).name, lvl));
  return T.skills(w[0], w[1]);
}
/** The card's lines: people and age, skills, a trait and a backstory. */
export function cardLines(c) {
  const tr = c.traits && c.traits.length ? def('trait', c.traits[0]) : null;
  const bs = def('backstory', (c.bs && (c.bs[1] || c.bs[0])) || '') || null;
  return { who: T.ageOf(peopleWord(c.anc), c.age), skills: topSkills(c), trait: tr ? T.trait(tr.name) : null, story: bs ? T.story(bs.name) : null };
}
/** Why a start row is off in this world (embark.js startRows gives the fit word; this adds the people of 3.8). */
export const peopleWhy = (b) => (!b ? null : b.why === 'kind' ? T.kind(String(CIVKIND_WORDS[b.kind] || b.kind).toLowerCase()) : b.why === 'none' ? T.unavailable(peopleWord(b.people)) : T.far(peopleWord(b.people)));

/** UIART: a people that has newly come to the founders' list (the PEOPLES3 rows a band can start with). */
export const isNewPeople = (id) => { const d = def('ancestry', id); return !!(d && d.gate === 'PEOPLES3' && d.playable === 'start'); };
/** The card's people block: the crest, the people's name (marked New for a new founder), what they are and their drawback. */
const newTag = () => h('span.ec-new-tag', { text: $t('uiart.newPeople'), style: { display: 'inline-block', marginLeft: '6px', fontSize: 'var(--fs-1, 14px)', fontWeight: '700', padding: '0 8px', borderRadius: '10px', color: 'var(--on-primary, #2a1a10)', background: 'var(--brass-hi, #f0c86a)', verticalAlign: 'middle' } });
export function peopleBox(id) {
  const d = def('ancestry', id);
  if (!d) return null;
  const crest = ICON_NAMES.includes('crest.' + id) ? 'crest.' + id : 'banner';
  const head = h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
    h('span.ec-crest-ic', { html: icon(crest), style: { width: '16px', height: '16px', color: 'var(--brass-hi, #f0c86a)' } }),
    h('b', { text: peopleWord(id), style: { fontSize: 'var(--fs-2, 15px)', color: 'var(--text, #f6ead2)' } }),
    isNewPeople(id) ? newTag() : null);
  return h('div.ec-band-people', { 'data-people': id, style: { display: 'flex', flexDirection: 'column', gap: '2px', paddingTop: '6px', borderTop: '1px solid var(--line-faint, rgba(201,151,62,0.18))' } },
    head, d.text ? para(d.text) : null, d.quirk ? para($t('uiart.drawback', { q: d.quirk }), { color: 'var(--warn, #e8b04a)' }) : null);
}

/** Open the band sheet in `panel`. */
export function openBand(panel, opt) {
  const { realm, rx, ry, starts = [], difficulty = null } = opt;
  const first = (starts.find((x) => x.id === opt.start && x.fits) || starts.find((x) => x.def && x.fits) || starts.find((x) => x.fits) || starts[0] || {}).id;
  const st = { seg: 'start', prep: newPrep(realm, rx, ry, first, difficulty), party: null, busy: false };
  const choices = liegeChoices(realm, rx, ry);
  const reparty = () => { st.party = prepParty(realm, rx, ry, st.prep, { difficulty }); st.prep = st.party.prep; };
  reparty();
  clear(panel);
  const tabs = h('div.ec-seg.ec-band-tabs', { role: 'tablist', 'aria-label': T.title, style: { margin: '0', flex: '1 1 auto', minWidth: '0', display: 'flex' } });
  for (const k of ['liege', 'start', 'party', 'supplies']) {
    const b = h('button.ec-seg-b', { type: 'button', role: 'tab', 'data-act': 'seg-' + k, dataset: { seg: k }, text: T.seg[k], style: { flex: '1 1 auto', minWidth: '0', padding: '0 4px', whiteSpace: 'nowrap', fontSize: 'var(--fs-2, 15px)' } });
    onTap(b, () => { st.seg = k; paint(); });
    tabs.append(b);
  }
  const head = h('div.ec-band-head', { style: { display: 'flex', alignItems: 'center', gap: '8px', flex: 'none' } }, ibtn('band-back', h('span', { html: icon('back'), 'aria-hidden': 'true', style: { display: 'inline-flex', width: '20px', height: '20px' } }), T.back, () => opt.onBack && opt.onBack()), tabs);
  const sc = h('div.ec-embark-scroll.ec-band-body', { style: { flex: '1 1 auto', minHeight: '0', overflowY: 'auto', touchAction: 'pan-y', display: 'flex', flexDirection: 'column', gap: '8px' } });
  const now = btn('.ec-found-now', 'found-now', T.foundNow, null, () => { if (st.busy) return; st.busy = true; now.disabled = true; go.disabled = true; opt.onFoundNow && opt.onFoundNow(st.prep.start); });
  const go = btn('.primary.ec-found-band', 'found-band', T.found, null, () => { if (st.busy) return; st.busy = true; now.disabled = true; go.disabled = true; opt.onFound && opt.onFound(normPrep(st.prep, { realm, rx, ry, difficulty }), st.prep.start); });
  // 52 pt: room for the segment on a 335 pt screen; landscape keeps 44 pt and one line, so the rows above get the height
  const wide = typeof innerWidth === 'number' && innerWidth > innerHeight;
  for (const b of [now, go]) Object.assign(b.style, { flex: '1 1 0', minWidth: '0', minHeight: wide ? '44px' : '52px', padding: wide ? '2px 8px' : '' });
  if (wide) for (const b of [now, go]) Object.assign(b.firstChild.style, { fontSize: 'var(--fs-3, 16px)', lineHeight: '1.15' });
  const foot = h('div.ec-band-foot', { style: { display: 'flex', gap: '8px', flex: 'none' } }, now, go);
  panel.append(head, sc, foot);

  function paint() {
    for (const b of tabs.children) { const on = b.dataset.seg === st.seg; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    const top = sc.scrollTop;
    clear(sc);
    sc.dataset.seg = st.seg;
    if (st.seg === 'liege') liegeSeg();
    else if (st.seg === 'start') startSeg();
    else if (st.seg === 'party') partySeg();
    else supplySeg();
    sc.scrollTop = top;
  }
  const keep = (fn) => { const top = sc.scrollTop; fn(); reparty(); paint(); sc.scrollTop = top; };

  // ---- Liege ----------------------------------------------------------------------------------------------------
  function liegeSeg() {
    if (!choices.length) { sc.append(para(realm && realm.tables && (realm.tables.civs || []).length ? T.noLiege : T.noCivs)); return; }
    sc.append(para(T.liegeIntro));
    const list = h('div', { role: 'radiogroup', 'aria-label': T.seg.liege, style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    for (const r of choices) {
      const c = r.civ, on = st.prep.liege === r.id, E = ethicLines(c.eth);
      const others = choices.filter((o) => o.id !== r.id), rel = others.map((o) => [o, relStatic(realm, r.id, o.id)]);
      const fr = rel.filter((x) => x[1] >= 30).map((x) => civName(x[0].civ)).slice(0, 2), fo = rel.filter((x) => x[1] < 0).map((x) => civName(x[0].civ)).slice(0, 2);
      const b = h('button.ec-btn.ec-liege-row', { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'liege-' + r.id, dataset: { civ: String(r.id) },
        style: { display: 'flex', flexDirection: 'row', alignItems: 'flex-start', gap: '10px', textAlign: 'left', borderColor: on ? 'var(--brass-hi, #f0c86a)' : '' } });
      b.classList.toggle('on', on);
      const words = h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '0', flex: '1 1 auto' } },
        h('span.ec-btn-label', { text: civName(c) }, isNewPeople(c.people) ? newTag() : null),
        h('span.ec-btn-sub', { text: T.civSub(peopleWord(c.people), String(CIVKIND_WORDS[kindOf(c)] || '').toLowerCase(), T.days(Math.ceil(r.days))) }),
        h('span.ec-btn-sub', { text: [E.strong, E.leans].filter(Boolean).join(' ') || T.noEthic }));
      if (fr.length || fo.length) words.append(h('span.ec-btn-sub', { text: [fr.length ? T.friends(joinW(fr)) : '', fo.length ? T.foes(joinW(fo)) : ''].filter(Boolean).join(' ') }));
      b.append(crestCanvas(c, 2), words);
      onTap(b, () => keep(() => { st.prep = { ...st.prep, liege: r.id, anc: [] }; }));
      list.append(b);
    }
    sc.append(list);
  }

  // ---- Start ----------------------------------------------------------------------------------------------------
  function startSeg() {
    const list = h('div', { role: 'radiogroup', 'aria-label': T.seg.start, style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    for (const r of starts) {
      const on = r.id === st.prep.start;
      const b = h('button.ec-btn.ec-start-row', { type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-act': 'start-' + r.id, dataset: { id: r.id }, style: { textAlign: 'left', borderColor: on ? 'var(--brass-hi, #f0c86a)' : '' } },
        h('span.ec-btn-label', { text: r.name + (r.hard ? ' · ' + (r.hardWord || $t('partyui.hard')) : '') }),
        h('span.ec-btn-sub', { text: r.word, style: { color: r.fits ? 'var(--dim, #d3c3a3)' : 'var(--faint, #b1a48e)' } }));
      b.classList.toggle('on', on);
      if (!r.fits) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      onTap(b, () => { if (r.fits && r.id !== st.prep.start) keep(() => { const lg = st.prep.liege; st.prep = { ...newPrep(realm, rx, ry, r.id, difficulty), liege: lg }; }); });
      list.append(b);
    }
    sc.append(list);
  }

  // ---- Party ----------------------------------------------------------------------------------------------------
  function partySeg() {
    sc.append(para(T.partyIntro));
    const { band, peoples } = st.party;
    band.forEach((c, n) => {
      const L = cardLines(c);
      const cv = gridCanvas(paintPortrait(portraitSpec(c, { mood: 60 })));
      if (cv) { cv.setAttribute('aria-hidden', 'true'); Object.assign(cv.style, { width: '64px', height: '64px', imageRendering: 'pixelated', flex: 'none', borderRadius: '4px', boxShadow: '0 0 0 1px var(--line-soft, rgba(201,151,62,0.32))' }); }
      const name = h('input.ec-copybox.ec-band-name', { type: 'text', maxlength: '24', value: c.name, 'data-act': 'band-name-' + n, 'aria-label': T.nameAria(n + 1), autocomplete: 'off', spellcheck: 'false',
        style: { margin: '0', minHeight: '44px', fontSize: 'var(--fs-3, 16px)', fontFamily: 'inherit', minWidth: '0', width: '100%', boxSizing: 'border-box' } });
      name.addEventListener('change', () => {
        const nm = st.prep.nm.slice(); nm[n] = name.value.trim() || null;
        st.prep = { ...st.prep, nm }; reparty();
      });
      const sel = h('select.ec-band-anc', { 'data-act': 'band-anc-' + n, 'aria-label': T.people, style: { minHeight: '44px', fontSize: 'var(--fs-3, 16px)', flex: '1 1 auto', width: 'auto', minWidth: '120px', fontFamily: 'inherit', background: 'var(--surface-2, #261f23)', color: 'var(--text, #f6ead2)', border: '1px solid var(--line-soft, rgba(201,151,62,0.32))', borderRadius: '6px', padding: '0 8px' } });
      for (const p of peoples[n]) { const o = h('option', { value: p, text: isNewPeople(p) ? $t('uiart.newPeopleOpt', { p: peopleWord(p) }) : peopleWord(p) }); if (p === c.anc) o.selected = true; sel.append(o); }
      if (peoples[n].length < 2) { sel.disabled = true; sel.title = T.onlyPeople(peopleWord(c.anc)); }
      sel.addEventListener('change', () => keep(() => { const anc = st.prep.anc.slice(); anc[n] = sel.value; st.prep = { ...st.prep, anc }; }));
      const re = btn('.ec-band-reroll', 'band-reroll-' + n, T.reroll, null, () => keep(() => { const rr = st.prep.rr.slice(); rr[n] = (rr[n] | 0) + 1; const nm = st.prep.nm.slice(); nm[n] = null; st.prep = { ...st.prep, rr, nm }; }), { 'aria-label': T.rerollAria(c.name) });
      Object.assign(re.style, { flex: 'none', width: 'auto', minWidth: '88px', minHeight: '44px', margin: '0' });
      const card = h('section.ec-band-card', { 'data-card': String(n), style: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px 10px', border: '1px solid var(--line-soft, rgba(201,151,62,0.32))', borderRadius: '6px', background: 'var(--surface-1, #2b2327)' } },
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'flex-start' } }, cv || h('span'),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '0', flex: '1 1 auto' } }, name,
            para(L.who, { color: 'var(--text, #f6ead2)' }), para(L.skills), L.trait ? para(L.trait) : null, L.story ? para(L.story) : null)),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, sel, re), peopleBox(c.anc));
      sc.append(card);
    });
  }

  // ---- Supplies -------------------------------------------------------------------------------------------------
  function supplySeg() {
    const { budget, rows } = supplyRows(st.prep.start, difficulty), sup = st.prep.sup, spent = suppliesCost(sup) / 10;
    // the budget line stays in view while the rows scroll under it
    const head = h('div.ec-band-budget-bar', { style: { display: 'flex', alignItems: 'center', gap: '8px', position: 'sticky', top: '0', zIndex: '1', background: 'var(--panel, rgba(30,25,29,0.98))', paddingBottom: '4px' } },
      h('p.ec-band-budget', { role: 'status', text: T.budget(budget, Math.ceil(spent), Math.floor(budget - spent)), style: { margin: '0', flex: '1 1 auto', fontSize: 'var(--fs-2, 15px)', color: 'var(--text, #f6ead2)' } }),
      btn('.ec-band-reset', 'band-reset', T.reset, null, () => keep(() => { st.prep = { ...st.prep, sup: defaultSupplies(st.prep.start, difficulty) }; }), { 'aria-label': T.resetAria }));
    Object.assign(head.lastChild.style, { flex: 'none', width: 'auto', minWidth: '88px', minHeight: '44px', margin: '0' });
    sc.append(head);
    for (const g of SUPPLY_GROUPS) {
      const gr = rows.filter((r) => r.group === g);
      if (!gr.length) continue;
      sc.append(h('h3.ec-band-group', { text: T.group[g], style: { margin: '4px 0 0', fontSize: 'var(--fs-2, 15px)', color: 'var(--brass-hi, #f0c86a)' } }));
      for (const r of gr) {
        const n = sup[r.key] | 0, left = budget * 10 - suppliesCost(sup);
        const less = ibtn('sup-less-' + r.key, '−', T.less(r.name), () => keep(() => { const s2 = { ...st.prep.sup }; s2[r.key] = Math.max(0, n - r.step); if (!s2[r.key]) delete s2[r.key]; st.prep = { ...st.prep, sup: s2 }; }));
        const more = ibtn('sup-more-' + r.key, '+', T.more(r.name), () => keep(() => { const s2 = { ...st.prep.sup }; s2[r.key] = n + r.step; st.prep = { ...st.prep, sup: s2 }; }));
        less.disabled = n <= 0;
        // the budget never goes negative: + is off when one more step would pass it
        const dearer = supplyCost(r.key, n + r.step) - supplyCost(r.key, n);
        more.disabled = dearer > left;
        sc.append(h('div.ec-sup-row', { 'data-key': r.key, style: { display: 'flex', alignItems: 'center', gap: '6px', minHeight: '44px' } },
          h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: '0', flex: '1 1 auto' } },
            h('span', { text: r.name, style: { fontSize: 'var(--fs-2, 15px)', color: 'var(--text, #f6ead2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }),
            h('span', { text: T.each(T.price(r.unit)), style: { fontSize: 'var(--fs-1, 14px)', color: 'var(--dim, #d3c3a3)' } })),
          less, h('span.ec-sup-n', { text: String(n), 'aria-live': 'polite', style: { minWidth: '40px', textAlign: 'center', fontSize: 'var(--fs-3, 16px)', fontWeight: '650' } }), more));
      }
    }
    // a stepper scrolled into view (focus, a search) lands below the sticky budget line, not under it
    const m = (head.offsetHeight || 48) + 6 + 'px';
    for (const e of sc.querySelectorAll('.ec-sup-row, .ec-sup-row button, .ec-band-group')) e.style.scrollMarginTop = m;
  }
  paint();
  return { state: () => ({ seg: st.seg, prep: JSON.parse(JSON.stringify(st.prep)), band: st.party.band.map((c) => ({ id: c.id, name: c.name, anc: c.anc, age: c.age })), peoples: st.party.peoples }), destroy: () => clear(panel), seg: (k) => { st.seg = k; paint(); } };
}
