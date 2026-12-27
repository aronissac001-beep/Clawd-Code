// The Guide's index (v0.8 ENC; docs/FEATURES-v08.md F1). Pure and Node-testable: no DOM, no strings table, no sim
// writes. The entries are built from the content registry when the Guide first opens, never stored.
//   buildGuide(reg, hold, opts)  the index { entries, byId, byKind, ms } of every row of the kinds below plus the
//                                rule articles of js/data/text/guide.js. reg: the content registry (all(kind));
//                                hold: null (no hold: everything shows) or the spoiler view of a hold
//                                { disc: [discovery kinds met], beasts: [legend ids seen], animals: [kinds met] }.
//   search(index, q)             { q, total, list, groups: [{ kind, entries }] }: case-folded prefix match on the
//                                title (whole, then any word) and the aliases, then a substring in the text; ranked
//                                title > alias > text, grouped by kind, at most SEARCH_MAX entries.
//   holdView(s)                  is in encyclopedia.js (it reads the live state); this file only takes its result.
// Entry: { id: '<kind>.<row id>', kind, rid, title, aliases, text, facts: [{ k, v, vk, vars }], links: [{ k, ids }],
//   art: { kind: 'item' | 'struct', id } | null, ic, unseen }. Fact and link labels are strings-en.js keys (guide.f.*,
//   guide.l.*) the UI translates; v is a plain value (numbers, data names), vk a key for a worded value.
// Spoiler rule: great beasts show "Not yet seen" until the hold has met them, cavern creatures until a cavern band
// is discovered (or one is on the map), and level bands below the deepest one discovered are left out. An unseen
// entry keeps no title or text, so neither the list nor search can give it away.
import { GUIDE } from '../data/text/guide.js';
import { LEVELS } from '../data/levels.js';
import { OFFICES } from '../data/offices.js';
import { PEOPLE } from '../data/needs.js';
import { CIV_TRADER } from '../data/traders.js';   // v0.8 W2-SHIP: what each people's caravans prize and refuse

export const KINDS = Object.freeze(['rule', 'ancestry', 'item', 'structure', 'animal', 'beast', 'plant', 'room', 'office', 'law', 'research', 'level', 'illness']);
export const KIND_IC = Object.freeze({ rule: 'info', ancestry: 'pop', item: 'crate', structure: 'house', animal: 'eye', beast: 'wyrm', plant: 'farm',
  room: 'rooms', office: 'crown', law: 'book', research: 'nova', level: 'region', illness: 'heart' });
export const SEARCH_MAX = 50;
const CAVERN_DISC = Object.freeze(LEVELS.filter((b) => b.cavern && b.disc).map((b) => b.disc));

/** Case-fold for search: lower case, accents off, runs of space and punctuation to one space. */
export function fold(x) {
  let v = String(x || '');
  if (/[^\x00-\x7f]/.test(v)) v = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const safeAll = (reg, k) => { try { return reg.all(k) || []; } catch (_) { return []; } };
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const uniq = (a) => [...new Set(a.filter(Boolean))];
const fact = (k, v, vk = null, vars = null) => (v === undefined || v === null || v === '' ? null : { k, v, vk, vars });

/** The index of the whole Guide. opts: { now } a clock for the build time (performance.now when present). */
export function buildGuide(reg, hold = null, opts = {}) {
  const clock = opts.now || (typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now());
  const t0 = clock();
  const entries = [];
  const items = safeAll(reg, 'item'), structs = safeAll(reg, 'structure'), recipes = safeAll(reg, 'recipe');
  const itemIds = new Set(items.map((d) => d.id)), structIds = new Set(structs.map((d) => d.id));
  const rooms = safeAll(reg, 'room'), roomIds = new Set(rooms.map((d) => d.id));
  const techs = safeAll(reg, 'tech'), techIds = new Set(techs.map((d) => d.id));
  const plants = safeAll(reg, 'plant'), animals = safeAll(reg, 'animal');
  const nameOf = (kind, id) => { const r = kind && id ? (() => { try { return reg.get(kind, id); } catch (_) { return null; } })() : null; return r ? r.name : null; };
  const I = (k) => (itemIds.has(k) ? 'item.' + k : null), S = (k) => (structIds.has(k) ? 'structure.' + k : null);
  const R = (k) => (roomIds.has(k) ? 'room.' + k : null), T = (k) => (techIds.has(k) ? 'research.' + k : null);

  // reverse maps, built once (an item page lists where it is made and what takes it)
  const outOf = new Map(), inOf = new Map(), inCat = new Map(), atBench = new Map(), byTech = new Map(), structByTech = new Map();
  const push = (m, k, v) => { if (!k) return; const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  for (const r of recipes) {
    for (const o of r.out || []) push(outOf, o.k, r);
    for (const i of r.in || []) { if (i.k) push(inOf, i.k, r); else if (i.cat) push(inCat, i.cat, r); }
    for (const b of r.bench || []) push(atBench, b, r);
    if (r.tech) push(byTech, r.tech, r);
  }
  const costOf = new Map();
  for (const d of structs) {
    for (const k of Object.keys(d.cost || {})) push(costOf, k.split(':')[0], d);
    if (d.tech) push(structByTech, d.tech, d);
  }
  const gives = new Map();   // item -> plants and animals that give it
  for (const p of plants) for (const k of Object.keys(p.yield || {})) push(gives, k, 'plant.' + p.id);
  for (const a of animals) { for (const pr of a.products || []) push(gives, pr.k, 'animal.' + a.id); for (const k of Object.keys(a.butcher || {})) push(gives, k, 'animal.' + a.id); }
  const roomsWith = new Map();
  for (const r of rooms) { const m = r.match || {}; for (const k of [...(m.any || []), ...(m.all || [])]) push(roomsWith, k, r.id); }
  const deposits = new Map();
  for (const d of safeAll(reg, 'deposit')) push(deposits, d.item, d);

  const add = (e) => { e.aliases = e.aliases || []; e.facts = (e.facts || []).filter(Boolean); e.links = (e.links || []).map((l) => ({ k: l.k, ids: uniq(l.ids) })).filter((l) => l.ids.length); entries.push(e); };

  // rules (js/data/text/guide.js)
  for (const a of GUIDE.articles) add({ id: a.id, kind: 'rule', rid: a.id.slice(5), title: a.title, aliases: (a.aliases || []).slice(), text: a.text, ic: (GUIDE.icons || {})[a.id.slice(5)], links: [{ k: 'guide.l.see', ids: a.see || [] }] });

  // peoples
  for (const d of safeAll(reg, 'ancestry')) {
    add({ id: 'ancestry.' + d.id, kind: 'ancestry', rid: d.id, title: d.name, aliases: [d.id], text: [d.text, d.quirk].filter(Boolean).join('\n\n'), ic: 'crest.' + d.id,
      facts: [fact('guide.f.lifespan', typeof d.lifespan === 'number' ? d.lifespan : null), fact('guide.f.playable', d.playable === false || d.playable === 'no' ? 0 : 1, d.playable === false || d.playable === 'no' ? 'guide.v.no' : 'guide.v.yes')],
      links: [{ k: 'guide.l.see', ids: ['rule.peoples'] }] });
  }
  // items
  for (const d of items) {
    const made = outOf.get(d.id) || [];
    const takes = [...(inOf.get(d.id) || []), ...(d.cat ? inCat.get(d.cat) || [] : [])];
    const dep = deposits.get(d.id) || [];
    add({ id: 'item.' + d.id, kind: 'item', rid: d.id, title: d.name, aliases: [d.id.replace(/_/g, ' ')], text: d.text || '', art: { kind: 'item', id: d.id },
      facts: [fact('guide.f.cat', nameOf('itemCat', d.cat) || cap(d.cat)), fact('guide.f.value', d.value ? Math.max(0.1, Math.round(d.value) / 10) : null),
        fact('guide.f.weight', d.mass || null), fact('guide.f.stack', d.stack > 1 ? d.stack : null),
        d.food && d.food.nutr ? fact('guide.f.nutrition', d.food.nutr) : null, d.shelfD ? fact('guide.f.keeps', d.shelfD, 'guide.v.days', { n: d.shelfD }) : null,
        dep.length ? fact('guide.f.found', dep.length, 'guide.v.mined') : null],
      links: [{ k: 'guide.l.madeAt', ids: made.flatMap((r) => (r.bench || []).map(S)) },
        { k: 'guide.l.from', ids: gives.get(d.id) || [] },
        { k: 'guide.l.usedIn', ids: [...takes.flatMap((r) => (r.out || []).map((o) => I(o.k))).filter((x) => x !== 'item.' + d.id), ...(costOf.get(d.id) || []).map((s) => 'structure.' + s.id)].slice(0, 24) },
        { k: 'guide.l.research', ids: made.map((r) => T(r.tech)) }] });
  }
  // buildings
  for (const d of structs) {
    const makes = atBench.get(d.id) || [];
    add({ id: 'structure.' + d.id, kind: 'structure', rid: d.id, title: d.name, aliases: [d.id.replace(/_/g, ' ')], text: d.text || '', art: { kind: 'struct', id: d.id },
      facts: [fact('guide.f.cat', cap(d.cat)), d.size ? fact('guide.f.size', `${d.size[0]} x ${d.size[1]}`) : null, fact('guide.f.work', d.work || null), fact('guide.f.hp', d.hp || null),
        d.beauty ? fact('guide.f.beauty', (d.beauty > 0 ? '+' : '') + d.beauty) : null, fact('guide.f.comfort', d.comfort || null), T(d.tech) ? fact('guide.f.research', nameOf('tech', d.tech)) : null],
      links: [{ k: 'guide.l.builtFrom', ids: Object.keys(d.cost || {}).map((k) => I(k.split(':')[0])) },
        { k: 'guide.l.makes', ids: makes.flatMap((r) => (r.out || []).map((o) => I(o.k))).slice(0, 30) },
        { k: 'guide.l.rooms', ids: [...(roomsWith.get(d.id) || []).map(R), R(d.roomRole)] },
        { k: 'guide.l.research', ids: [T(d.tech)] }] });
  }
  // creatures
  const cavernMet = !hold || (hold.disc || []).some((k) => CAVERN_DISC.includes(k));
  const metAnimals = new Set(hold ? hold.animals || [] : []);
  for (const d of animals) {
    const unseen = d.kind === 'cave' && !cavernMet && !metAnimals.has(d.id);
    add(unseen ? { id: 'animal.' + d.id, kind: 'animal', rid: d.id, title: '', text: '', unseen: true }
      : { id: 'animal.' + d.id, kind: 'animal', rid: d.id, title: d.name, aliases: [d.kind], text: d.text || '', art: d.art ? { kind: 'struct', id: d.art } : null,
        facts: [fact('guide.f.kind', d.kind, 'guide.ak.' + d.kind), fact('guide.f.hp', d.hp || null), fact('guide.f.speed', d.speed || null), d.hostile ? fact('guide.f.danger', 1, 'guide.v.hostile') : null],
        links: [{ k: 'guide.l.gives', ids: [...(d.products || []).map((p) => I(p.k)), ...Object.keys(d.butcher || {}).map(I)] }, { k: 'guide.l.see', ids: [d.kind === 'cave' ? 'rule.caverns' : 'rule.animals'] }] });
  }
  const metBeasts = new Set(hold ? hold.beasts || [] : []);
  for (const d of safeAll(reg, 'beast')) {
    const unseen = !!hold && !metBeasts.has(d.id);
    add(unseen ? { id: 'beast.' + d.id, kind: 'beast', rid: d.id, title: '', text: '', unseen: true }
      : { id: 'beast.' + d.id, kind: 'beast', rid: d.id, title: d.name, aliases: ['great beast'], text: d.text || '', links: [{ k: 'guide.l.see', ids: ['rule.beasts'] }] });
  }
  for (const d of plants) {
    add({ id: 'plant.' + d.id, kind: 'plant', rid: d.id, title: d.name, aliases: [d.kind], text: d.text || '',
      facts: [fact('guide.f.kind', d.kind, 'guide.pk.' + d.kind), fact('guide.f.grows', d.days, 'guide.v.days', { n: d.days }), fact('guide.f.minTemp', d.minTemp, 'guide.v.temp', { n: d.minTemp }),
        fact('guide.f.sown', d.sow ? 1 : 0, d.sow ? 'guide.v.yes' : 'guide.v.no'), d.underground ? fact('guide.f.where', 1, 'guide.v.underground') : null],
      links: [{ k: 'guide.l.gives', ids: Object.keys(d.yield || {}).map(I) }, { k: 'guide.l.see', ids: ['rule.farming'] }] });
  }
  // rooms
  for (const d of rooms) {
    const m = d.match || {};
    add({ id: 'room.' + d.id, kind: 'room', rid: d.id, title: d.name, aliases: [d.id], text: d.text || '',
      links: [{ k: 'guide.l.madeBy', ids: [...(m.any || []), ...(m.all || [])].map(S) }, { k: 'guide.l.see', ids: ['rule.rooms'] }] });
  }
  // offices
  const needLink = (k) => S(k) || R(k) || R(String(k).split('_')[0]);
  for (const d of OFFICES) {
    add({ id: 'office.' + d.id, kind: 'office', rid: d.id, title: d.name, aliases: [d.nameAlt].filter(Boolean), text: [d.verb, d.open].filter(Boolean).join('\n\n'),
      facts: [d.opens && d.opens.pop ? fact('guide.f.opensAt', d.opens.pop, 'guide.v.people', { n: d.opens.pop }) : null],
      links: [{ k: 'guide.l.wants', ids: (d.needs || []).map(needLink) }, { k: 'guide.l.see', ids: ['rule.offices'] }] });
  }
  // laws
  for (const d of safeAll(reg, 'law')) {
    const cat = nameOf('lawCat', d.cat);
    const opts = (d.options || []).map((o) => `${o.name}: ${o.text}`);
    let catText = '';
    try { const c = reg.get('lawCat', d.cat); catText = c && c.text ? c.text : ''; } catch (_) { catText = ''; }
    add({ id: 'law.' + d.id, kind: 'law', rid: d.id, title: d.name, aliases: (d.options || []).map((o) => o.name), text: [catText, ...opts].filter(Boolean).join('\n\n'),
      facts: [fact('guide.f.cat', cat), fact('guide.f.default', (d.options || []).find((o) => o.id === d.default) ? (d.options || []).find((o) => o.id === d.default).name : null)],
      links: [{ k: 'guide.l.see', ids: ['rule.justice'] }] });
  }
  // research
  for (const d of techs) {
    const recs = byTech.get(d.id) || [];
    add({ id: 'research.' + d.id, kind: 'research', rid: d.id, title: d.name, aliases: [], text: d.text || '',
      facts: d.cost ? [] : [fact('guide.f.known', 0, 'guide.v.start')],
      links: [{ k: 'guide.l.unlocks', ids: [...(structByTech.get(d.id) || []).map((s) => 'structure.' + s.id), ...recs.flatMap((r) => (r.out || []).map((o) => I(o.k)))].slice(0, 30) },
        { k: 'guide.l.needs', ids: (d.pre || []).map((q) => 'research.' + q) },
        { k: 'guide.l.see', ids: ['rule.research', 'rule.learn_doing'] }] });
  }
  // levels: below the deepest band met, nothing (spoilers)
  let deepest = LEVELS.length - 1;
  if (hold) {
    const met = new Set(hold.disc || []);
    deepest = 0;
    LEVELS.forEach((b, i) => { if (!b.disc || met.has(b.disc)) deepest = i; });   // the heights and the valley floor have no discovery: always known
  }
  LEVELS.forEach((b, i) => {
    if (i > deepest) return;
    add({ id: 'level.' + b.id, kind: 'level', rid: b.id, title: b.name, aliases: [b.short], text: GUIDE.levels[b.id] || '',
      facts: [fact('guide.f.depth', b.rel[0] === b.rel[1] ? String(b.rel[0]) : `${b.rel[1]} to ${b.rel[0]}`), fact('guide.f.temp', b.temp, 'guide.v.temp', { n: b.temp }),
        b.cavern ? fact('guide.f.kind', 1, 'guide.v.cavern') : null],
      links: [{ k: 'guide.l.see', ids: [b.cavern ? 'rule.caverns' : b.id === 'ember' ? 'rule.ember' : 'rule.levels'] }] });
  });
  // illnesses (js/data/needs.js PEOPLE.illness)
  for (const d of PEOPLE.illness || []) {
    add({ id: 'illness.' + d.id, kind: 'illness', rid: d.id, title: d.name, aliases: [], text: GUIDE.illness[d.id] || '',
      facts: [fact('guide.f.contagious', d.contagionPct ? 1 : 0, d.contagionPct ? 'guide.v.yes' : 'guide.v.no'), fact('guide.f.workAt', d.workPct, 'guide.v.pct', { n: d.workPct })],
      links: [{ k: 'guide.l.see', ids: ['rule.illness', 'rule.health'] }] });
  }

  // ---- v0.8 W2-SHIP (glue, docs/FEATURES-v08.md F4): a people's page lists what its caravans prize and refuse ----
  {
    const word = (x) => nameOf('itemCat', x) || nameOf('item', x) || cap(String(x).replace(/_/g, ' '));
    const traders = new Map(safeAll(reg, 'trader').map((d) => [d.id, d]));
    for (const ct of Object.keys(CIV_TRADER).sort()) {
      const c = CIV_TRADER[ct], d = traders.get(c.trader), e = entries.find((x) => x.id === 'ancestry.' + c.people);
      if (!d || !e) continue;
      if ((d.prizes || []).length) e.facts.push({ k: 'ship.f.prizes', v: d.prizes.map(word).join(', '), vk: null, vars: null });
      if ((d.refuses || []).length) e.facts.push({ k: 'ship.f.refuses', v: d.refuses.map(word).join(', '), vk: null, vars: null });
      const see = e.links.find((l) => l.k === 'guide.l.see');
      if (see) see.ids.push('rule.trade_depot', 'rule.haggling'); else e.links.push({ k: 'guide.l.see', ids: ['rule.trade_depot', 'rule.haggling'] });
    }
  }

  // search keys, the id map, kind lists sorted by title
  const byId = new Map(), byKind = new Map(KINDS.map((k) => [k, []]));
  for (const e of entries) {
    e.ic = e.ic || KIND_IC[e.kind] || 'info';
    e.f = fold(e.title); e.fw = e.f.split(' '); e.fa = e.aliases.map(fold).filter(Boolean); e.ft = fold(e.text);
    byId.set(e.id, e);
    byKind.get(e.kind).push(e);
  }
  for (const [k, list] of byKind) if (k !== 'rule') list.sort((a, b) => (a.unseen ? 1 : 0) - (b.unseen ? 1 : 0) || cmp(a.f, b.f));
  // links only to entries that exist (a gated row, a hidden level)
  for (const e of entries) for (const l of e.links) l.ids = l.ids.filter((id) => byId.has(id) && id !== e.id);
  for (const e of entries) e.links = e.links.filter((l) => l.ids.length);
  return { entries, byId, byKind, ms: clock() - t0 };
}

/** Rank of one entry for a folded query (0 best), or -1. */
function rankOf(e, q) {
  if (e.unseen) return -1;
  if (e.f.startsWith(q)) return 0;
  for (const w of e.fw) if (w.startsWith(q)) return 1;
  if (e.f.includes(' ' + q)) return 1;
  for (const a of e.fa) if (a.startsWith(q) || a.includes(' ' + q)) return 2;
  if (e.ft.includes(q)) return 3;
  return -1;
}

/** Search the index. Empty query: no results (the UI shows the kinds). */
export function search(index, q, max = SEARCH_MAX) {
  const qf = fold(q);
  if (!qf || !index) return { q: qf, total: 0, list: [], groups: [] };
  const hits = [];
  for (const e of index.entries) { const r = rankOf(e, qf); if (r >= 0) hits.push([r, KINDS.indexOf(e.kind), e]); }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].f.length - b[2].f.length || cmp(a[2].f, b[2].f));
  const list = hits.slice(0, max).map((x) => x[2]);
  const groups = [], at = new Map();
  for (const e of list) { let g = at.get(e.kind); if (!g) { g = { kind: e.kind, entries: [] }; at.set(e.kind, g); groups.push(g); } g.entries.push(e); }
  return { q: qf, total: hits.length, list, groups };
}

/** The article a "?" key opens (GUIDE.panels), or null. */
export const panelArticle = (key) => (key && Object.prototype.hasOwnProperty.call(GUIDE.panels, key) ? GUIDE.panels[key] : null);
