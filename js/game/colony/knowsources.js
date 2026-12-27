// SRC (owner SRC; v0.10.0): knowledge that comes from people, foes and books.
//
// colony/knowledge.js (TREE) keeps the understanding (0-1000 a technology) and learns a technology at 1000; learning by
// doing alone reaches every one. This module only brings understanding from outside:
//   settlers   settlerRows / newcomers* / settlerJoins: a newcomer teaches 1-2 technologies from their old work, their best
//              skill and their people (more when their people are known for it); children teach none.
//   foes       noteRaidSrc (raiders.js spawnRaid) keeps who sent the raid; foeLesson (aftermath.js, the end of every raid)
//              teaches from its arms when it was BEATEN (fell, taken or routed: KSRC.foe.minPct), never when it only left;
//              battlelog.js prints foeReportLine. A leader who fell may leave a book. Beasts teach hunting or medicine at most.
//   documents  the existing item kind 'book', named "On <technology>[, by <who>]" (docName, docOf): the name is the whole
//              record, so it survives hauling, trading and saving with no new item field. A scholar reads it at a Study desk
//              (work/givers/lore.js); readDoc teaches once and adds " (read)": an ordinary book from then on. A lore tablet
//              ("... tablet") goes the same way and teaches the best technology of the frontier when it is read.
// Which technology: pickTechs. Never one already known or fully understood while another fits; the fewest missing
// prerequisites first (on the frontier or one step from it counts the same), then the source's own order, then a hash of the source.
//
// Saved (plain JSON, made on first use):
//   s.colony.ksrc = { v: 1, n: settlers taught from, foe: [[raid id, line]] lessons waiting for their battle report }
//   s.st.live[raid].kp = { p: people id | null, n: name, k: [foe kinds], t?: [tech ids] } while a raid is on the map
//   an accepted letter's people carry `know: [[tech, amount]]`; a guest carries v.ks (the same rows)
// Determinism: hash32 of the seed and ids; no stream is drawn, so nothing else in the sim shifts.

import { hash32 } from '../core/rand.js';
import { W, PLANE } from '../core/grid.js';
import { SKILL_IDS, fromPlain } from '../core/schema.js';
import { def, all, registry } from './defs.js';
import * as K from './knowledge.js';
import { hasTech } from './research.js';
import { lifeStage } from '../people/family.js';
import { hasGrant } from '../people/perkrules.js';
import { spawn, getItem } from '../work/items.js';
import { ancKnows } from '../../data/ancestries.js';
import { CIVKINDS } from '../../data/realm/civkinds.js';
// ---- v0.10.3 MIX: recipes for mixtures come the same ways (once the hold knows Mixtures) ----
import { bringRecipe, learnMix, recipeIn, recipeTitle, mixesOn, mixName } from './alchemy.js';
import { ALCH, ALCH_WORDS } from '../../data/alchemy.js';
import { KSRC, KSRC_WORDS as WD, SKILL_TECHS, GEAR_TECHS, SIEGE_TECHS, BEAST_TECHS, HOST_TECHS, ROLE_PEOPLES, FOE_ROLE, TABLET_ORDER } from '../../data/knowsources.js';

const FULL = 1000;
const seedOf = (s) => (s.seed >>> 0) || 1;
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined || v[k] === null ? m : String(v[k])));
const r10 = (n) => Math.max(10, Math.round(n / 10) * 10);
const nameOf = (id) => (def('tech', id) || { name: id }).name;

const rec = (s) => s.colony.ksrc || (s.colony.ksrc = { v: KSRC.v, n: 0, foe: [] });

// ---- choosing what a source teaches ------------------------------------------------------------------------------------
const dark = (t) => { const r = registry(); return !!(r && r.gated && (r.gated('era', t.era) || (t.gate && r.gated('tech', t.id)))); };   // v0.10.3: a gated row is not there
/** Understanding of a technology now (0-1000; 1000 when it is known). */
const under = (s, id) => (hasTech(s, id) ? FULL : (K.know(s, id) || {}).u | 0);
/** Can the hold still learn anything of it? */
export const teachable = (s, id) => { const t = def('tech', id); return !!t && !dark(t) && under(s, id) < FULL; };
/** How many technologies must be learned before this one (0: on the frontier). */
export function stepsTo(s, id, memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  memo.set(id, 0);
  const need = new Set(), walk = (x) => { for (const p of (def('tech', x) || {}).pre || []) if (!hasTech(s, p) && !need.has(p)) { need.add(p); walk(p); } };
  walk(id);
  memo.set(id, need.size);
  return need.size;
}
/** Technologies an unread document in the hold already covers. */
function covered(s) {
  const out = new Set(), ids = (s.rt && s.rt.idx && s.rt.idx.items && s.rt.idx.items.book) || [];
  for (const id of ids) { const d = docOf(getItem(s, id)); if (d) out.add(d); }
  return out;
}
/**
 * Up to n technologies of `list` (the source's own order) the hold can still learn, nearest to the frontier first (0 or 1 step away alike).
 * o.any: when none of the list fits, the frontier itself. o.skip: ids to leave for later (still taken when nothing else fits).
 */
export function pickTechs(s, list, n = 1, o = {}) {
  const memo = new Map(), h = o.h >>> 0, skip = o.skip || new Set();
  const rank = (ids) => [...new Set(ids)].filter((id) => teachable(s, id))
    .map((id, k) => ({ id, sk: skip.has(id) ? 1 : 0, d: Math.max(0, stepsTo(s, id, memo) - 1), k }))   // open now or one step away counts the same
    .sort((a, b) => a.sk - b.sk || a.d - b.d || a.k - b.k).map((x) => x.id);
  const out = rank(list).slice(0, n);
  if (!out.length && o.any) {
    const f = rank(all('tech').map((t) => t.id)), front = f.filter((id) => stepsTo(s, id, memo) === 0 && !skip.has(id)), pool = front.length ? front : f;
    if (pool.length) out.push(pool[h % pool.length]);
  }
  return out;
}
const techList = (rows) => rows.map(([id, n]) => fill(WD.tech, { tech: nameOf(id), n })).join(', ');
/** Teach rows [[tech, amount]] from a source; returns the rows that taught something. */
export function teach(s, rows, source) {
  const out = [];
  for (const [id, n] of rows) if (teachable(s, id) && n > 0) { K.addKnowledge(s, id, n, source); out.push([id, n]); }
  return out;
}

// ---- settlers ------------------------------------------------------------------------------------------------------------
/** The branches a people is known for (from the technologies it knows). */
function homeBranches(anc) { const o = new Set(); for (const id of ancKnows(anc)) { const t = def('tech', id); if (t && t.branch) o.add(t.branch); } return o; }
const topOf = (skills) => { let b = null; for (const k of SKILL_IDS) if (skills && skills[k] > 0 && (!b || skills[k] > skills[b])) b = k; return b; };
const lvl = (c, sk) => { const e = c.sk && c.sk[SKILL_IDS.indexOf(sk)]; return e ? e[0] | 0 : 0; };
/** What a newcomer (a colonist record) brings: [[tech, amount]], 0-2 rows. ahead: newcomers before them in the same group. */
export function settlerRows(s, c, ahead = 0) {
  if (!c || lifeStage(c) === 'child') return [];
  const S = KSRC.settler, bs = def('backstory', (c.bs || [])[1]) || def('backstory', (c.bs || [])[0]);
  const trade = topOf(bs && bs.skills), knows = ancKnows(c.anc), br = homeBranches(c.anc);
  let best = null;
  for (const k of SKILL_IDS) if (!best || lvl(c, k) > lvl(c, best)) best = k;
  const fade = Math.max(S.fadeMin, 100 - S.fadePer * (((s.colony.ksrc && s.colony.ksrc.n) | 0) + ahead));
  const homeOf = (id) => knows.includes(id) || br.has((def('tech', id) || {}).branch);
  const amount = (id, sk, pct) => r10((Math.min(S.max, S.base + S.perLevel * lvl(c, sk) + (homeOf(id) ? S.home : 0)) * pct * fade) / 10000);
  // their trade first (their people's own craft leads it), then their best skill
  const own = SKILL_TECHS[trade] || [], ofBest = SKILL_TECHS[best] || [];
  const first = pickTechs(s, [...own.filter((id) => knows.includes(id)), ...own, ...ofBest, ...knows], 1)[0];
  if (!first) return [];
  const rows = [[first, amount(first, own.includes(first) ? trade : best, 100)]];
  const more = pickTechs(s, [...knows, ...(lvl(c, best) >= S.secondLvl ? ofBest : [])].filter((id) => id !== first), 1)[0];
  if (more) rows.push([more, amount(more, best, S.secondPct)]);
  return rows;
}
const jobOf = (c) => { const b = def('backstory', (c.bs || [])[1]) || def('backstory', (c.bs || [])[0]), t = ((b && b.title) || 'traveller').toLowerCase(); return `${/^([aeiou]|heir|hour)/.test(t) ? 'an' : 'a'} ${t}`; };
/** "Bekka was a smith in Merwick: Smelting +300." ('' when they bring nothing). home: a place name, else their people. */
export function settlerLine(s, c, rows, home = null) {
  if (!rows.length) return '';
  const where = home ? fill(WD.where, { home }) : c.anc === 'human' ? WD.human : fill(WD.among, { people: (def('ancestry', c.anc) || { name: 'travellers' }).name });
  return fill(WD.settler, { who: String(c.name).split(' ')[0], job: jobOf(c), where, techs: techList(rows) });
}
/** The place a raid, wave or guest set out from (src = [civ, site id, ...]), or null. */
export function placeOf(s, src) {
  const R = s.rt && s.rt.realm, x = R && R.tables && Array.isArray(src) ? (R.tables.sites || [])[src[1]] : null;
  return (x && x.name) || null;
}
/** A joining letter's people ([{ plain, ... }]): writes what each brings on them (`know`) and returns the letter's lines. */
export function newcomersLine(s, people, home = null) {
  const lines = [];
  people.forEach((p, k) => {
    const c = fromPlain('col', p.plain), rows = settlerRows(s, c, k);
    if (!rows.length) return;
    p.know = rows;
    lines.push(settlerLine(s, c, rows, home));
  });
  const cap = KSRC.settler.lines, rest = lines.length - cap;
  const tail = rest > 0 ? [rest === 1 ? WD.more.one : fill(WD.more.other, { n: rest })] : [];
  return lines.length ? ' ' + [...lines.slice(0, cap), ...tail].join(' ') : '';
}
/** They joined: teach what the letter said (a row learned meanwhile is chosen again). Returns the rows taught. */
export function settlerJoins(s, c, know = null) {
  if (!c) return [];
  let rows = Array.isArray(know) ? know.filter(([id]) => teachable(s, id)) : [];
  if (!rows.length) rows = settlerRows(s, c);
  const got = teach(s, rows, { from: 'settler', label: String(c.name) });
  if (got.length) rec(s).n++;
  if (mixesOn(s) && lifeStage(c) !== 'child' && Math.max(lvl(c, 'medicine'), lvl(c, 'lore')) >= ALCH.settlerLvl) {   // v0.10.3 MIX: someone who knows herbs or lore
    const h = hash32(seedOf(s), 'mix', 'settler', c.id), mx = h % 100 < ALCH.settlerPct ? bringRecipe(s, h >>> 7) : null;
    if (mx) learnMix(s, mx, 'settler', String(c.name).split(' ')[0]);
  }
  return got;
}
/** A tavern or hall guest who asks to stay: the line for their letter (kept on the guest as v.ks). */
export function guestLine(s, v, home = null) {
  if (!v || !v.plain) return '';
  const c = fromPlain('col', v.plain), rows = settlerRows(s, c);
  if (!rows.length) return '';
  v.ks = rows;
  return ' ' + settlerLine(s, c, rows, home || placeOf(s, [v.civ, v.site]));
}

// ---- defeated enemies ------------------------------------------------------------------------------------------------------
/** A people's fixed profile: the technologies it knows, then those of the crafts it learns fastest. Pure over the data. */
export function peopleProfile(people) {
  const a = def('ancestry', people), out = [...ancKnows(people)];
  const learn = (a && a.learn) || {};
  const sk = SKILL_IDS.filter((k) => (learn[k] | 0) > 100).sort((x, y) => learn[y] - learn[x] || SKILL_IDS.indexOf(x) - SKILL_IDS.indexOf(y));
  for (const k of sk) out.push(...(SKILL_TECHS[k] || []));
  return [...new Set(out)];
}
/** Remember who sent a raid (raiders.js spawnRaid, on the raid's live record). civ: { id, civ } of raidplan.raidCivOf, or null. */
export function noteRaidSrc(s, raid, entry, live, civ = null) {
  if (!live) return;
  const kinds = [...new Set((entry && entry.plan && entry.plan.members) || [])].sort();
  const R = s.rt && s.rt.realm, key = entry && Array.isArray(entry.src) ? String(entry.src[0]) : null;
  let row = civ ? civ.civ : key !== null && /^\d+$/.test(key) && R && R.tables ? R.tables.civs[+key] : null;
  let p = null, n = null, techs = null;
  if (row) { p = row.people || null; n = row.name.startsWith('the ') ? row.name : `the ${row.name}`; }
  else {
    const role = ROLE_PEOPLES[key] || ROLE_PEOPLES[kinds.map((k) => FOE_ROLE[(def('raider', k) || {}).kind]).find((x) => x)] || null;
    if (role) { p = role.people; n = role.name; techs = role.techs || null; }
  }
  live.kp = { p, n, k: kinds, ...(techs ? { t: techs.slice() } : {}) };
}
/** Percent of a raid that was beaten: fell or was taken, and half of those who broke and ran. Pure. */
export const beatenPct = (n0, lost, fled = 0) => (n0 > 0 ? Math.min(100, Math.floor((100 * lost + 50 * Math.min(fled, Math.max(0, n0 - lost))) / n0)) : 0);
/** The amount for a raid beaten so far. Pure. */
export function foeAmount({ pct, captain = false, captives = 0, siege = false }) {
  const F = KSRC.foe;
  if (pct < F.minPct) return 0;
  return r10(Math.min(F.max, F.base + F.perPct * pct + (captain ? F.captain : 0) + Math.min(F.captiveMax, F.captive * captives) + (siege ? F.siege : 0)));
}
/**
 * A raid ended (aftermath.js rollAftermath): the hold learns from what it left. gear(kind) -> the arms item a foe kind
 * carries; fled: how many broke and ran; report: a battle report will be written (it prints foeReportLine), else tell(line).
 * Returns { rows, line } or null.
 */
export function foeLesson(s, raid, live, { gear = () => null, fled = 0, report = false, tell = null } = {}) {
  if (!live || !live.kp) return null;
  const F = KSRC.foe, kp = live.kp, siege = /siege/.test(raid.inc);
  const kinds = kp.k.map((k) => def('raider', k)).filter(Boolean), men = kinds.filter((d) => d.kind === 'reaver' || d.kind === 'gutterkin');
  const pct = beatenPct(live.n0 | 0, live.lost | 0, fled), h = hash32(seedOf(s), 'ksrc', 'foe', raid.id);
  if (pct < F.minPct) return null;
  let rows = [], text = WD.foe, label = WD.labelFoe;
  if (men.length && kp.n) {
    const captain = !!(live.leadDown || live.captainDown), n = foeAmount({ pct, captain, captives: (live.captives || []).length, siege });
    const arms = []; for (const d of men) arms.push(...(GEAR_TECHS[gear(d.id)] || []));
    const ids = siege ? pickTechs(s, SIEGE_TECHS, 1) : [];
    for (const id of pickTechs(s, hostTechs(kp, arms), 2, { any: true, h })) if (ids.length < (siege || pct >= F.secondAt ? 2 : 1) && !ids.includes(id)) ids.push(id);
    rows = ids.map((id, k) => [id, k ? r10((n * F.secondPct) / 100) : n]);
    if (siege) text = WD.siege;
    if (captain && h % 100 < F.officerBookPct) officerBook(s, kp, live, h);
  } else if (kinds.length && kinds.every((d) => d.kind === 'beast')) {
    const ids = pickTechs(s, BEAST_TECHS, 1);
    rows = ids.map((id) => [id, r10(Math.min(F.beastMax, F.beast + F.beastPer * pct))]);
    text = WD.beast; label = WD.labelBeast;
  } else return null;   // the Hollow and the like teach nothing
  const got = teach(s, rows, { from: 'foe', label: fill(label, { people: kp.n }) });
  const lines = got.length ? [fill(text, { people: kp.n, techs: techList(got) })] : [];
  if (live.kb) lines.push(fill(WD.book, { book: live.kb }));
  if (men.length && kp.n && mixesOn(s) && (h >>> 9) % 100 < ALCH.foePct) {   // v0.10.3 MIX: a recipe among their things
    const mx = bringRecipe(s, h >>> 3);
    if (mx && learnMix(s, mx)) lines.push(fill(ALCH_WORDS.foeLine, { name: mixName(mx).toLowerCase() }));
  }
  if (!lines.length) return null;
  const line = lines.join('. ');
  if (report) { const r = rec(s); r.foe.push([raid.id, line]); if (r.foe.length > 8) r.foe.shift(); }
  else if (tell) tell(WD.foeTitle, line + '.');
  return { rows: got, line };
}
/** Everything a host can teach, its own crafts first, then the common kit. */
function hostTechs(kp, arms) { const own = [...peopleProfile(kp.p), ...(kp.t || []), ...arms]; return [...own, ...HOST_TECHS]; }
function officerBook(s, kp, live, h) {
  const at = (live.fell || [])[live.fell ? live.fell.length - 1 : 0];
  if (!Number.isInteger(at)) return;
  const name = newDoc(s, hostTechs(kp, GEAR_TECHS.sword), h >>> 7);
  if (name && layDoc(s, name, KSRC.doc.q.officer, at % W, ((at % PLANE) / W) | 0, (at / PLANE) | 0)) live.kb = name;
}
/** The lesson line of a raid's battle report (battlelog.js), once, or null. */
export function foeReportLine(s, raidId) {
  const r = s.colony.ksrc;
  if (!r) return null;
  const k = r.foe.findIndex((x) => x[0] === raidId);
  return k < 0 ? null : r.foe.splice(k, 1)[0][1];
}

// ---- documents -------------------------------------------------------------------------------------------------------------
export const TABLET_SUFFIX = 'tablet';
/** The title of a document about a technology. */
export const docName = (tech, who = null) => fill(who ? WD.docBy : WD.docTitle, { tech: nameOf(tech), who });
let byName = null, byReg = null;
function techByName(n) {
  if (byReg !== registry()) { byReg = registry(); byName = new Map(all('tech').map((t) => [t.name, t.id])); }
  return byName.get(n) || null;
}
/** The technology an UNREAD document is about, or null (an ordinary or read book, any other item). Tablets: see readable. */
export function docOf(it) {
  if (!it || it.k !== 'book' || typeof it.name !== 'string' || !it.name.startsWith('On ') || it.name.endsWith(WD.read)) return null;
  const t = it.name.slice(3);
  return techByName(t) || techByName(t.replace(/, by .*$/, ''));
}
export const isDocTablet = (it) => !!it && it.k === 'book' && typeof it.name === 'string' && it.name.endsWith(TABLET_SUFFIX);
/** The technology whose own way is reading a tablet (js/data/research.js learn rows, ev 'tablet'), next in line, or null. */
function tabletWay(s) {
  for (const id of [...TABLET_ORDER, ...all('tech').map((t) => t.id).filter((x) => !TABLET_ORDER.includes(x))]) {   // v0.11 ARC: Mechanisms, then Siegecraft
    const w = ((def('tech', id) || {}).learn || []).find((x) => x.ev === 'tablet');
    if (w && teachable(s, id)) return { tech: id, amount: w.give || FULL, why: WD.whyTablet, way: true };
  }
  return null;
}
/** What reading this item would teach now: { tech, amount, why } or null (TREE's knowledge.js readable may call it). */
export function docReadable(s, it) {
  if (isDocTablet(it)) {
    const w = tabletWay(s);
    if (w) return w;
    const id = pickTechs(s, [], 1, { any: true, h: hash32(seedOf(s), 'ksrc', 'tablet', it.name) })[0]; return id ? { tech: id, amount: KSRC.doc.tablet, why: WD.whyTablet } : null;
  }
  const id = docOf(it);
  return id && teachable(s, id) ? { tech: id, amount: KSRC.doc.base + KSRC.doc.perQ * (it.q | 0), why: WD.whyDoc } : null;
}
/** Would reading this item teach anything now? (the cheap test the work giver asks of every book, every tick) */
export function docTeaches(s, it) {
  if (recipeIn(s, it)) return true;   // v0.10.3 MIX
  if (isDocTablet(it)) { for (const x of all('tech')) if (teachable(s, x.id)) return true; return false; }
  const id = docOf(it);
  return !!id && teachable(s, id);
}
/** A new document's title: about the best of `list` (else the frontier), not one already on a shelf unread or, if any other is left, in `seen` (titles). null: all known. */
export function newDoc(s, list, h, who = null, seen = []) {
  const mx = mixesOn(s) && (h >>> 11) % 100 < ALCH.docPct ? bringRecipe(s, h >>> 2) : null;   // v0.10.3 MIX: some are recipes
  if (mx) return recipeTitle(mx);
  const skip = covered(s);
  for (const name of seen) { const id = docOf({ k: 'book', name }); if (id) skip.add(id); }
  const id = pickTechs(s, list, 1, { any: true, h, skip })[0];
  return id ? docName(id, who) : null;
}
/** Put a document down (a 'book' named so). True when it lies there. */
export function layDoc(s, name, q, x, y, z = 0) { return !!def('item', 'book') && spawn(s, 'book', null, q, 1, x, y, { z, name }) >= 0; }
/** The title of the book a scholar guest or a studying resident writes, or null (nothing left to write of). */
export function scholarDoc(s, v) {
  const c = v.plain ? v.plain : s.col.find((x) => x.id === v.id) || {};
  return newDoc(s, [...ancKnows(c.anc), ...SKILL_TECHS.lore], hash32(seedOf(s), 'ksrc', 'book', v.id, (s.tick / 14400) | 0), v.name);
}
/** A ruin's book: its title and quality, or null (everything is known). */
export function ruinDoc(s, seed) { const name = newDoc(s, [], hash32(seed >>> 0, 'ksrc', 'ruin')); return name ? { name, q: KSRC.doc.q.ruin } : null; }
/** Read a document (a stack or the bundle in a reader's hands): teach once, mark it read. Returns the rows taught. */
export function readDoc(s, col, it) {
  const mx = recipeIn(s, it);
  if (mx) { it.name += WD.read; learnMix(s, mx, 'document', col ? String(col.name).split(' ')[0] : null); return []; }   // v0.10.3 MIX: its letter says the rest
  const r = docReadable(s, it);
  if (!r) return [];
  const book = it.name, deep = hasGrant(col, 'deep_reader'), src = { from: 'document', label: fill(WD.labelDoc, { book }) };
  it.name = book + WD.read;
  if (r.way) {   // a tablet's own lesson counts on its way (knowledge.js lesson); a Deep Reader makes out more of it
    const id = K.lesson(s, 'document'), more = deep ? pickTechs(s, [], 1, { any: true, h: hash32(book, s.tick) }) : [];
    return [...(id ? [[id, r.amount]] : []), ...teach(s, more.map((x) => [x, KSRC.doc.tablet / 2]), src)];
  }
  return teach(s, [[r.tech, deep ? r10((r.amount * (100 + KSRC.doc.deepPct)) / 100) : r.amount]], src);
}
export const readLine = (book, rows) => fill(WD.readLog, { book, techs: techList(rows) || '-' });

// ---- caravans and pacts -----------------------------------------------------------------------------------------------------
/** A caravan came (trade.js arrive): KSRC.doc.tradePct of them carry a document, for the price of a book. Returns its title. */
export function stockDoc(s, v, src = null, traderName = '', tell = null) {
  if (!def('item', 'book')) return null;
  const h = hash32(seedOf(s), 'ksrc', 'trade', v.id);
  if (h % 100 >= KSRC.doc.tradePct) return null;
  const R = s.rt && s.rt.realm, civ = src && R && R.tables ? R.tables.civs[src.civ] : null;
  const name = newDoc(s, civ ? peopleProfile(civ.people) : [], h >>> 8);
  if (!name) return null;
  v.stock = v.stock.filter((e) => e.k !== 'book');   // one book line, so the sheet's row is this one
  v.stock.push({ k: 'book', m: null, q: KSRC.doc.q.trade, n: 1, nm: name });
  if (tell) tell(WD.tradeTitle, fill(WD.tradeText, { trader: traderName, book: name }));
  return name;
}
/** An allied people's scholar teaches (visitors.js loreSeason): the rows taught. */
export function pactScholar(s, knows, civName, h) {
  const id = pickTechs(s, knows, 1, { any: true, h })[0];
  return id ? teach(s, [[id, KSRC.pact]], { from: 'scholar', label: civName }) : [];
}
export const pactScholarText = (civ, rows) => fill(WD.pactScholar, { civ, techs: techList(rows) });
export const pactBookText = (key, civ, book, n) => fill(WD[key], { civ, book, n });

/** Every civ kind's people profile (tests, tools). */
export const civPeoples = () => [...new Set(CIVKINDS.flatMap((k) => k.peoples))].filter((p) => p !== '*');
