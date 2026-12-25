// Taverns, temples and libraries, and the visitors they draw (EMBERCROWN-FORTRESS.md 3.13; step Z2.8). Owner K.
// Data: js/data/rooms.js HALLS (what makes a hall), js/data/visitors.js (VISITOR_KINDS, VISITS, POWERS, words).
//
// Saved state (plain JSON on the colony record; created lazily by ensureVisits on the first daily step, the same
// tick in an uninterrupted run and in a loaded one, so old saves load with none and continue):
//   s.colony.visitors   [Visitor] by id (C2 v3 `visitors`). Visitor = { id, kind, hall, at, name, plain, day, leave,
//                       entry: 'edge'|'passage', asked: letterId | -1 | -2 (refused), book, paid }
//                       id is a colonist id reserved at arrival (generateColonist), so a petitioner keeps it and
//                       the Annals' visitor record 'v<id>' never names another colonist; plain is the colonist in
//                       toPlain form; at is the hall room's first voxel.
//   s.colony.visitRec   { v: 1, halls: [[hallId, firstVoxel]] (the day's halls, room order), came, accepted, left,
//                       books }
//   (A: please add `visitors: []`, `visitRec: null` to schema.newColonyRecord().)
//
// Rules (3.13):
//   - halls (hallsOf, daily): see rooms.js HALLS. A temple's altar is raised to one of the vale's POWERS
//     (altarPower, from the seed and the altar's id).
//   - arrivals (daily at VISITS.hour): each hall draws a visitor with arrivePermille (hash3 of the seed, the day
//     and the hall's place in the list) while fewer than maxVisitors stay and fewer than maxPerHall at that hall.
//     The kind is weighted by VISITOR_KINDS weight, x knownWeight when the hold is known for its domain (renown);
//     the deep-trader comes only once Cavern II is open. They come by the vale road, or (passagePct, once Cavern
//     II is open) up the Lamplost passage. They stay stayDays, pay coins each day at the hall, and leave a
//     Chronicle line coming and going. A tavern visitor drinks drinkPerDay from the hold's stock (none left: they
//     go). A scholar writes a book (an item named for a legend record) on scholarBookDay and teaches the first
//     "discovered when a visiting scholar teaches it" tech the hold lacks (Z2.4 discovery).
//   - colonists in a hall take its joy each hour: "Revelry in the tavern", "Prayed at the altar", "Read in the
//     library".
//   - petitions: a visitor on day petitionDays of their stay (with petitionPct, hash3 of the seed and their id) whose
//     skills match the hold's renown (their kind's or
//     their best skill's domain is one the hold is known for; before the hold is known for anything, its leading
//     domain) asks to stay: a choice letter (k 'petition', default "Not now" after petitionHours). Yes (the letter
//     or the `petition { visitorId, accept }` command): they become a colonist at the hall with their history, an
//     Annals colonist record linked to their visitor record, and a 'petition' event. Never past the hard cap
//     (family.headCount, children at one half).
//
// Determinism: rolls are hash3 of the seed, the day and ids; generateColonist (streams 'main', 'names') draws only
// when a visitor arrives. No rt key is added.
//
// W3.3b (EMBERCROWN-WORLD.md 2.7 visitors row): in a hold with its realm record (factions.js realmRec) a visitor of a
// kind with REALM_VISIT.roles is a living world figure when one fits (worldVisitors: that role, grown and alive in the
// realm, of a living civ not at war with the liege, whose home lies within REALM_VISIT.reach travel days, not already
// in the hold; picked by hash3 of the seed, the day and the count of comers). The colonist reserved for them takes the
// figure's name and people; the visitor carries fig and civ, its legend record links 'wf<id>'. Their errands:
//   - a bard sings a world tale (taleOf: a war, a fall or a slaying of the bard's civ, else of the world) on day
//     REALM_VISIT.taleDay of the stay: a letter, and the 'world_tale' thought for those in the hall that day;
//   - a hero (a mercenary) who comes while a world beast with a history entry is alive within reach is a monster
//     hunter on its trail (v.hunt, a letter);
//   - a scholar charts a lost artifact (the nearest not yet charted) on the World map on the day they write
//     (visitRec.marks, created on the first chart; worldMarks(s) for the map);
//   - one who stays links their colonist record to the figure (visitRec.joined, created on the first).
// The envoys of the liege ride with its Lord and tribute (offices.js envoyOf); a neighbour's demands are W4.5. With no
// record the legacy visitor comes, draw for draw.
//
// Hooks into other owners' code (requests in the Z2.8 report):
//   colony/index.js (K)  reg('colony', 'visitors', visitorsSystem, 137) and installVisitors() under `verbs`
//   commands.js (A)      `petition { visitorId: int, accept: bool }`; installVisitors registers the applier
//   render (C/D)         visitorsOf(s): draw each at tile `at` with the colonist sprite from `plain.look`
//   ui (I)               the hall list (hallsView) on the Colony > Hold screen; petition letters render as any
//                        choice letter

import { TICKS_PER_HOUR, TICKS_PER_DAY, dayOf } from '../core/time.js';
import { W, PLANE, idx } from '../core/grid.js';
import { toPlain, fromPlain } from '../core/schema.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { def } from './defs.js';
import { roomInfo, roomById } from '../world/rooms.js';
import { cavernLevels } from '../world/plants.js';
import { spawn, consume, forEachItem } from '../work/items.js';
import { addChron } from './chronicle.js';
import { addLegend, legendEvent, legendOf, prehistoryOf } from './legends.js';
import { knownFor, renownLines } from './renown.js';
import { discoveredByScholar } from './verbs/discovery.js';
import { generateColonist, spawnColonist } from '../people/colonists.js';
import { addThought } from '../people/mood.js';
import { hash3 } from '../people/peoplerec.js';
import { bestSkill } from '../people/skills.js';
import { headCount, joinCapOf } from '../people/family.js';
import { sendLetter, onChoice, answer, fillText } from '../threat/letters.js';
import { HALLS } from '../../data/rooms.js';
import { VISITOR_KINDS, VISITS, POWERS, SKILL_DOMAIN, WORDS } from '../../data/visitors.js';
import { realmRec } from './factions.js';
import { travelField, atWarWithLiege } from './caravans.js';
import { figGrown, figsInHold } from './offices.js';
import { figureName, civText, artifactName, artifactDesc, yearText } from '../../data/text/realm.js';
import { hash32 } from '../core/rand.js';
import { DAYS_PER_SEASON, DAYS_PER_YEAR } from '../core/time.js';
import { colById } from '../core/state.js';
import { endJob } from '../work/reserve.js';
import { END } from '../work/jobs.js';
import { forget } from '../people/social.js';
import { leaveSquad } from '../people/draft.js';
import { level } from '../people/skills.js';
import { CIV_VISITOR_KINDS } from '../../data/visitors.js';
import { CIVKINDS } from '../../data/realm/civkinds.js';
import { TAV, TIERS, REQUESTS, REQUEST_BUTTONS, RESIDENT, RUMOURS } from '../../data/tavern.js';
import { locsOf, locById, guestCap, rentedRooms, addRenown, setPost, perfCap, tavRec } from './tavern.js';
import { onGuestLeft, worksOf } from './works.js';
import { dueParties, takeParty, popCapOf, tavernLive } from '../threat/arrivals.js';
import { carrierLeft, knowLive } from '../threat/know.js';
import { EV_FLAG } from '../realm/tick.js';
import { pactRows, pactOf } from './pacts.js';
import { ancKnows } from '../../data/ancestries.js';
import { EMBASSY } from '../../data/realm/pacts.js';
import { factionOfCiv, addGoodwill, goodwill as fgw } from './factions.js';
import { ensureLore, LORE, scholarHalves, addManuscript, loreCandidates, setKinLore } from './research.js';
import { foundingPeople } from '../city/circles.js';
import { colonyCoins, takeStock } from './trade.js';
import { civTitle } from './diplomacy.js';
import { GUEST_KINDS } from '../../data/guests.js';   // v0.9 VIS (visitors with stories)
import { srcOn, scholarDoc, guestLine, settlerJoins, pactScholar, pactScholarText, pactBookText, newDoc, layDoc } from './knowsources.js';   // v0.9.9 SRC
import { KSRC } from '../../data/knowsources.js';   // v0.9.9 SRC
import { holdCentre } from './centre.js';   // v0.9.9 SRC

export { HALLS, VISITOR_KINDS };
const V = VISITS;
const TIER_ORDER = ['squalid', 'plain', 'decent', 'fine', 'grand', 'majestic'];
const kindDef = (id) => VISITOR_KINDS.find((k) => k.id === id) || null;
const hallDef = (id) => HALLS.find((h) => h.id === id) || null;
const b36 = (n) => (n >>> 0).toString(36);
const seedOf = (s) => (s.seed >>> 0) || 1;
const JOY = Object.freeze({ tavern: 'revelry', temple: 'prayed', library: 'read_quietly' });

// ---- the record ------------------------------------------------------------------------------------------------
const newRec = () => ({ v: 1, halls: [], came: 0, accepted: 0, left: 0, books: 0 });
const EMPTY = Object.freeze(newRec());
export const visitRec = (s) => (s && s.colony && s.colony.visitRec) || EMPTY;
export const visitorsOf = (s) => (s && s.colony && Array.isArray(s.colony.visitors) ? s.colony.visitors : []);
export const visitorById = (s, id) => visitorsOf(s).find((v) => v.id === id) || null;
export function ensureVisits(s) {
  const c = s.colony;
  if (!Array.isArray(c.visitors)) c.visitors = [];
  if (!c.visitRec || typeof c.visitRec !== 'object') c.visitRec = newRec();
  const r = c.visitRec, e = newRec();
  for (const k of Object.keys(e)) if (!(k in r)) r[k] = e[k];
  return r;
}

// ---- halls -----------------------------------------------------------------------------------------------------
const known = (ids) => ids.filter((id) => def('structure', id));
function drinkStock(s) {
  let n = 0;
  const st = (s.rt && s.rt.stock) || {};
  for (const k of Object.keys(st)) { const d = def('item', k); if (d && d.food && d.food.kind === 'drink') n += st[k]; }
  return n;
}
/** Books on shelf tiles in room `id` (rooms.js HALLS library rule). */
export function shelvedBooks(s, id, h = hallDef('library')) {
  const rec = roomById(s, id);
  if (!rec) return 0;
  const shelves = new Set(known(h.shelves || [])), kinds = new Set(h.bookKinds || []);
  let n = 0;
  forEachItem(s, (it) => {
    if (!kinds.has(it.k)) return;
    const i = idx(it.x, it.y, it.z | 0);
    if (s.rt.room[i] !== id) return;
    const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null;
    if (b && b.st === 'done' && shelves.has(b.def)) n += it.n;
  });
  return n;
}
/** Does room info `info` make hall `h`? Returns null when it does, else the first unmet need (a word). */
export function hallNeed(s, h, info, drink = drinkStock(s)) {
  if (h.roles && !h.roles.includes(info.role)) return 'role';
  if (h.notRoles && h.notRoles.includes(info.role)) return 'role';
  if (info.tierIdx < TIER_ORDER.indexOf(h.minTier || 'squalid')) return 'tier';
  const defs = new Set(info.contents.map((bid) => { const b = s.bld[bid]; return b ? b.def : null; }));
  for (const g of h.has || []) if (!known(g).some((d) => defs.has(d))) return g[0];
  if (h.drink && drink < h.drink) return 'drink';
  if (h.books && shelvedBooks(s, info.id, h) < h.books) return 'books';
  return null;
}
/** The hold's halls today: [{ id, name, room, first, tier }] in room order (one hall per room, HALLS order). */
export function hallsOf(s) {
  const out = [];
  if (!s.rt || !s.rt.rooms) return out;
  const drink = drinkStock(s);
  for (const rec of s.rt.rooms) {
    if (!rec) continue;
    const info = roomInfo(s, rec.id);
    if (!info) continue;
    for (const h of HALLS) if (!hallNeed(s, h, info, drink)) { out.push({ id: h.id, name: h.name, room: rec.id, first: rec.first, tier: info.tier }); break; }
  }
  return out;
}
/** The power an altar (shrine, temple or altar building) is raised to: from the seed and its id. */
export const altarPower = (s, bldId) => POWERS[hash3(seedOf(s), bldId | 0, 0xa17a) % POWERS.length];
/** What the Hold screen shows (pure): every hall kind, whether the hold has one, and the visitors there. */
export function hallsView(s) {
  const halls = hallsOf(s), vs = visitorsOf(s);
  return HALLS.map((h) => {
    const mine = halls.filter((x) => x.id === h.id);
    return { id: h.id, name: h.name, count: mine.length, visitors: vs.filter((v) => v.hall === h.id).map((v) => ({ id: v.id, name: v.name, kind: (kindDef(v.kind) || {}).name || v.kind, days: dayOf(s.tick) - v.day })) };
  });
}

// ---- renown and the deep --------------------------------------------------------------------------------------
/** Domains a petitioner must match: the known ones, else the leading domain with points. */
export function petitionDomains(s) {
  const k = knownFor(s);
  if (k.length) return k;
  let best = null;
  for (const [id, , pts] of renownLines(s)) if (pts > 0 && (!best || pts > best[1])) best = [id, pts];
  return best ? [best[0]] : [];
}
export function cavern2Open(s) {
  const zs = cavernLevels().mere || [];
  return zs.some((z) => !!legendOf(s, 'l' + b36(z)));
}
function pickKind(s, hall, u32) {
  const known = knownFor(s), deep = cavern2Open(s);
  const list = VISITOR_KINDS.filter((k) => k.hall === hall && (!k.passage || deep));
  if (!list.length) return null;
  const w = list.map((k) => k.weight * (known.includes(k.domain) ? V.knownWeight : 1));
  let x = u32 % w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { if (x < w[i]) return list[i]; x -= w[i]; }
  return list[0];
}
const tileOf = (v) => [v % W, ((v % PLANE) / W) | 0, (v / PLANE) | 0];

// ---- world figures (W3.3b) -------------------------------------------------------------------------------------
/** Realm visitors: reach (travel days); roles: the figure roles a visitor kind is drawn from; taleDay: the day of the
 *  stay a bard sings; thought: the hearers' thought (a data row; none: no thought). */
export const REALM_VISIT = Object.freeze({
  reach: 12, taleDay: 1, thought: 'world_tale',
  roles: Object.freeze({ traveller: ['envoy', 'hero', 'bard', 'smith', 'scholar', 'priest'], bard: ['bard'], mercenary: ['hero'], pilgrim: ['priest'], priest: ['priest'], scholar: ['scholar'], smith: ['smith'] }),
});
/** The realm words of the visitors (original wording; a request moves them into js/data/visitors.js WORDS). */
export const REALM_WORDS = Object.freeze({
  of: '{kind} of {civ}',
  taleTitle: 'A song of the world',
  taleText: '{name} sang the song of {tale} in the {hall}.',
  huntTitle: 'A monster hunter',
  huntText: '{name}, a hero of {civ}, has come to the {hall} on the trail of {beast}, whose lair lies {days} days from the hold.',
  markTitle: 'A lost thing charted',
  markText: '{name}, a scholar of {civ}, has marked on your World map where {art}, {desc}, was last known, in {year}.',
});
const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
/** Where a figure lives: its home site, else its civ's capital (a site row), or null. */
function homeOf(R, f) {
  const S = R.tables.sites || [], c = R.tables.civs[f.civ];
  return S[f.home] || (c ? S[c.cap] : null) || null;
}
/**
 * The world figures who may come as a visitor of `kindId` now (pure, id order): REALM_VISIT.roles[kind], grown and
 * alive in the realm, of a living civ not at war with the liege, home within REALM_VISIT.reach travel days, not in
 * the hold. [] with no record or for a kind with no roles.
 */
export function worldVisitors(s, kindId, R = realmRec(s)) {
  const roles = REALM_VISIT.roles[kindId];
  if (!R || !roles || !s.realm) return [];
  const tf = travelField(R, s.realm.rx, s.realm.ry, REALM_VISIT.reach), busy = figsInHold(s), war = new Map(), out = [];
  for (const f of R.tables.figures || []) {
    if (!f || !roles.includes(f.role) || busy.has(f.id) || !figGrown(s, f)) continue;
    const c = R.tables.civs[f.civ];
    if (!c || c.fell !== null) continue;
    if (!war.has(f.civ)) war.set(f.civ, atWarWithLiege(s, R, f.civ));
    if (war.get(f.civ)) continue;
    const h = homeOf(R, f);
    if (!h || !(tf[h.y * R.n + h.x] <= REALM_VISIT.reach)) continue;
    out.push(f);
  }
  return out;
}
/** The world figure of a visitor (or a visitor id), or null. */
export function visitorFigure(s, v, R = realmRec(s)) {
  const x = typeof v === 'number' ? visitorById(s, v) : v;
  return R && x && Number.isInteger(x.fig) ? R.tables.figures[x.fig] || null : null;
}
/** The tale a bard of civ `civ` sings (pure): a war, a fall or a slaying of that civ, else of the world; { title, year } or null. */
export function taleOf(s, R, civ, h) {
  const C = R.tables.civs, tales = [], all = [];
  const put = (mine, t) => { all.push(t); if (mine) tales.push(t); };
  for (const w of R.tables.wars || []) if (C[w.a] && C[w.b]) put(w.a === civ || w.b === civ, { title: `the war between ${civText(C[w.a])} and ${civText(C[w.b])}`, year: w.began });
  for (const x of R.tables.sites || []) if (x && x.razed !== null && x.razed !== undefined && x.name) put(x.by === civ, { title: `the fall of ${x.name}`, year: x.razed });
  for (const b of R.tables.beasts || []) if (b && b.slain !== null && b.slain !== undefined && b.name) { const k = R.tables.figures[b.by]; put(!!k && k.civ === civ, { title: `the slaying of ${b.name}`, year: b.slain }); }
  const list = tales.length ? tales : all;
  return list.length ? list[(h >>> 0) % list.length] : null;
}
/** The nearest living world beast within reach of the hold (travel days, then id): { beast, days } or null. */
export function huntedBeast(s, R = realmRec(s)) {
  if (!R || !s.realm) return null;
  const tf = travelField(R, s.realm.rx, s.realm.ry, REALM_VISIT.reach);
  let best = null;
  for (const b of R.tables.beasts || []) {
    if (!b || !b.alive) continue;
    const d = tf[b.y * R.n + b.x];
    if (!(d <= REALM_VISIT.reach)) continue;
    if (!best || d < best.days || (d === best.days && b.id < best.beast.id)) best = { beast: b, days: d };
  }
  return best;
}
/** The lost artifacts charted on the World map (2.7 cartographer): [{ art, key, x, y, name, year }] in chart order. */
// T.4: marks are typed keys ('wa12' a lost thing, 'ws40' a place, 'wb3' a beast); an old bare id is 'wa'. A 'wa' row
// keeps its shape; a place or beast mark has { t, ref, key, x, y, name } (t: 'ws' | 'wb').
export function worldMarks(s, R = realmRec(s)) {
  const ids = (s.colony && s.colony.visitRec && s.colony.visitRec.marks) || [];
  if (!R) return [];
  const out = [];
  for (const m of ids) {
    const key = typeof m === 'number' ? 'wa' + m : String(m), t = key.slice(0, 2), id = +key.slice(2);
    if (t === 'wa') { const a = R.tables.artifacts[id]; if (a) out.push({ art: a.id, key, x: a.x, y: a.y, name: artifactName(a), year: a.lost ? a.lost[0] : null }); }
    else if (t === 'ws') { const x = (R.tables.sites || [])[id]; if (x) out.push({ t, ref: id, key, x: x.x, y: x.y, name: x.name }); }
    else if (t === 'wb') { const b = (R.tables.beasts || [])[id]; if (b) out.push({ t, ref: id, key, x: b.x, y: b.y, name: b.name }); }
  }
  return out;
}
const civOfV = (R, v) => civText(R.tables.civs[v.civ]) || 'the far roads';
function vLetter(s, title, text, vars, v) {
  if (!s.st) return;
  sendLetter(s, 'minor', { title: fillText(title, vars), text: fillText(text, vars), data: { k: 'visitor', visitorId: v.id, fig: v.fig } });
}
/** A scholar charts the nearest lost artifact not yet charted (sim). True when one was. */
function chartLost(s, R, v) {
  const rec = s.colony.visitRec, have = new Set((rec.marks || []).map((m) => (typeof m === 'string' && m.startsWith('wa') ? +m.slice(2) : m)));
  let best = null, bd = 0;
  for (const a of R.tables.artifacts || []) {
    if (!a || !a.lost || have.has(a.id) || !Number.isInteger(a.x)) continue;
    const d = cheb(a.x, a.y, s.realm.rx, s.realm.ry);
    if (!best || d < bd || (d === bd && a.id < best.id)) { best = a; bd = d; }
  }
  if (!best) return false;
  rec.marks = [...(rec.marks || []), best.id];
  vLetter(s, REALM_WORDS.markTitle, REALM_WORDS.markText, { name: v.name, civ: civOfV(R, v), art: artifactName(best), desc: artifactDesc(best), year: yearText(best.lost[0]) }, v);
  return true;
}
/** A bard sings the tale (sim: the daily step on taleDay; tests call it): the letter; the hearers take the thought in hallJoy. */
export function singTale(s, R, v) {
  const t = taleOf(s, R, v.civ, hash3(seedOf(s), v.id, 0x7a1e));
  v.tale = dayOf(s.tick);
  if (t) vLetter(s, REALM_WORDS.taleTitle, REALM_WORDS.taleText, { name: v.name, tale: `${t.title}, in ${yearText(t.year)}`, hall: WORDS.halls[v.hall] || v.hall }, v);
}

// ---- arrivals and stays ----------------------------------------------------------------------------------------
/** A visitor of `kindId` comes to the hall (sim; tests call it). Returns the visitor. */
export function arrive(s, hallId, first, kindId) {
  ensureVisits(s);
  const kd = kindDef(kindId), day = dayOf(s.tick);
  const R = realmRec(s), pool = R ? worldVisitors(s, kd.id, R) : [];
  const fig = pool.length ? pool[hash3(seedOf(s), day, 0x5f1 + (s.colony.visitRec.came | 0)) % pool.length] : null;
  const gopt = { req: { skill: kd.skill, min: V.minSkill } };
  if (fig) { gopt.name = figureName(fig); if (def('ancestry', fig.people)) gopt.anc = fig.people; }
  const c = generateColonist(s, gopt);
  const h = hash3(seedOf(s), c.id, 0x71517);
  const deep = cavern2Open(s);
  const entry = kd.passage || (deep && h % 100 < V.passagePct) ? 'passage' : 'edge';
  const stay = V.stayDays[0] + ((h >>> 8) % (V.stayDays[1] - V.stayDays[0] + 1));
  const v = { id: c.id, kind: kd.id, hall: hallId, at: first, name: c.name, plain: toPlain('col', c), day, leave: day + stay, entry, asked: -1, book: false, paid: 0 };
  if (fig) { v.fig = fig.id; v.civ = fig.civ; }
  s.colony.visitors.push(v);
  s.colony.visitors.sort((a, b) => a.id - b.id);
  s.colony.visitRec.came++;
  const key = addLegend(s, 'v', c.id, fig ? { text: c.name, links: ['wf' + fig.id] } : { text: c.name });
  legendEvent(s, 'arrived', [key]);
  const kindName = fig ? fillText(REALM_WORDS.of, { kind: kd.name, civ: civOfV(R, v) }) : kd.name;
  addChron(s, 'visitor', 'chron_visitor', { kind: kindName, name: c.name, entry: WORDS.entry[entry], hall: WORDS.halls[hallId] || hallId });
  if (fig && kd.id === 'mercenary') {
    const hb = huntedBeast(s, R);
    if (hb) { v.hunt = hb.beast.id; vLetter(s, REALM_WORDS.huntTitle, REALM_WORDS.huntText, { name: c.name, civ: civOfV(R, v), hall: WORDS.halls[hallId] || hallId, beast: hb.beast.name, days: hb.days }, v); }
  }
  return v;
}
function leave(s, v) {
  const list = s.colony.visitors, k = list.indexOf(v);
  if (k >= 0) list.splice(k, 1);
  s.colony.visitRec.left++;
  addChron(s, 'visitor', 'chron_visitor_left', { name: v.name, kind: (kindDef(v.kind) || {}).name || v.kind });
}
function drinkOne(s, n) {
  let left = n;
  const ids = [];
  forEachItem(s, (it) => { const d = def('item', it.k); if (!it.f && d && d.food && d.food.kind === 'drink') ids.push(it.id); });
  ids.sort((a, b) => a - b);
  for (const id of ids) { if (left <= 0) break; left -= consume(s, id, left); }
  return left <= 0;
}
function bookTitle(s, v) {
  let figs = [];
  try { figs = prehistoryOf(s).figures || []; } catch { figs = []; }
  const h = hash3(seedOf(s), v.id, 0xb00c);
  const who = figs.length ? figs[h % figs.length].name : v.name;
  return { name: fillText(WORDS.bookName, { who }), fig: figs.length ? figs[h % figs.length].key : null };
}
/** A scholar writes their book (sim; the daily step on scholarBookDay; tests call it): a world scholar charts a lost thing. */
export function writeBook(s, v) {
  const [x, y, z] = tileOf(v.at), t = bookTitle(s, v);
  t.name = scholarDoc(s, v) || t.name;   // v0.9.9 SRC: under KNOW2 a scholar writes of what they know
  if (def('item', 'book')) spawn(s, 'book', null, 2, 1, x, y, { z, name: t.name });
  s.colony.visitRec.books++;
  addChron(s, 'visitor', 'chron_book', { name: v.name, book: t.name });
  discoveredByScholar(s);
  v.book = true;
  const R = Number.isInteger(v.fig) ? realmRec(s) : null;
  if (R) chartLost(s, R, v);
}
function historyOf(s, v) {
  let places = [];
  try { places = prehistoryOf(s).places || []; } catch { places = []; }
  const h = hash3(seedOf(s), v.id, 0x415);
  const place = places.length ? places[h % places.length].name : WORDS.noPlace;
  const tpl = WORDS.history[(h >>> 4) % WORDS.history.length];
  return fillText(tpl, { place, name: v.name, years: 2 + ((h >>> 8) % 30) });
}
/** Will this visitor ask, once their day comes (petitionPct, from the seed and their id)? */
export const petitionRoll = (s, v) => hash3(seedOf(s), v.id, 0x9e7) % 100 < V.petitionPct;
/** May this visitor petition now? */
export function canPetition(s, v) {
  if (v.asked !== -1 || dayOf(s.tick) - v.day !== V.petitionDays) return false;
  if (!petitionRoll(s, v)) return false;
  if (headCount(s) + 1 > joinCapOf(s)) return false;
  const doms = petitionDomains(s), kd = kindDef(v.kind);
  const best = bestSkill(fromPlain('col', v.plain));
  return doms.includes(kd.domain) || (best && doms.includes(SKILL_DOMAIN[best]));
}
function askToStay(s, v) {
  const kd = kindDef(v.kind);
  const text = fillText(WORDS.petitionText, { name: v.name, kind: kd.name, days: dayOf(s.tick) - v.day, hall: WORDS.halls[v.hall] || v.hall, history: historyOf(s, v) }) + guestLine(s, v);   // v0.9.9 SRC
  const l = sendLetter(s, 'choice', { title: WORDS.petitionTitle, text, choices: WORDS.petitionChoices.slice(), deflt: 1, hours: V.petitionHours, data: { k: 'petition', visitorId: v.id } });
  v.asked = l.id;
  return l;
}
/** The answer to a petition (the letter's choice handler and the command). True when they stayed. */
export function answerPetition(s, visitorId, yes) {
  const v = visitorById(s, visitorId);
  if (!v) return false;
  if (!yes || headCount(s) + 1 > joinCapOf(s)) { v.asked = -2; return false; }
  const c = fromPlain('col', v.plain);
  const [x, y, z] = tileOf(v.at);
  spawnColonist(s, c, x, y, z);
  addThought(s, c, 'new_arrival');
  settlerJoins(s, c, v.ks);   // v0.9.9 SRC
  const key = addLegend(s, 'c', c.id, { links: Number.isInteger(v.fig) ? ['v' + b36(v.id), 'wf' + v.fig] : ['v' + b36(v.id)], text: historyOf(s, v) });
  if (Number.isInteger(v.fig)) { const r = s.colony.visitRec; r.joined = [...(Array.isArray(r.joined) ? r.joined : []), v.fig]; }
  legendEvent(s, 'petition', [key]);
  addChron(s, 'people', 'chron_petition', { name: v.name, kind: (kindDef(v.kind) || {}).name || v.kind, colId: c.id });
  const list = s.colony.visitors;
  list.splice(list.indexOf(v), 1);
  s.colony.visitRec.accepted++;
  return true;
}
onChoice('petition', (s, l, choice) => { answerPetition(s, l.data.visitorId, choice === 0); });

/** The daily step (sim): halls, stays, petitions, arrivals. */
export function visitorsDay(s) {
  const rec = ensureVisits(s), day = dayOf(s.tick);
  if (pactRows(s)) loreDay(s);                                          // C6.6: only where the pact record exists
  const halls = hallsOf(s);
  rec.halls = halls.map((h) => [h.id, h.first]);
  const open = new Set(halls.map((h) => h.first));
  const tavOn = tavernLive(s);
  for (const p of dueParties(s, 'pilgrim')) { takeParty(s, p.id); const h = halls.find((x) => x.id === 'temple'); if (!h) continue; for (let k = 0; k < p.n; k++) arrive(s, 'temple', h.first, 'pilgrim'); }
  if (tavOn || tavRec(s)) guestsDay(s);
  for (const v of s.colony.visitors.slice()) {
    if (v.loc !== undefined) continue;                                   // a tavern guest (guestsDay)
    if (!open.has(v.at) && v.asked < 0) { leave(s, v); continue; }
    if (v.hall === 'tavern' && !drinkOne(s, V.drinkPerDay) && v.asked < 0) { leave(s, v); continue; }
    const kd = kindDef(v.kind), [x, y, z] = tileOf(v.at);
    const n = kd.pay[0] + (hash3(seedOf(s), v.id, day) % (kd.pay[1] - kd.pay[0] + 1));
    if (n > 0 && def('item', 'coins')) { spawn(s, 'coins', null, 0, n, x, y, { z }); v.paid += n; }
    if (v.kind === 'scholar' && !v.book && day - v.day >= V.scholarBookDay) writeBook(s, v);
    if (v.kind === 'bard' && Number.isInteger(v.fig) && v.tale === undefined && day - v.day >= REALM_VISIT.taleDay) { const R = realmRec(s); if (R) singTale(s, R, v); }
    if (canPetition(s, v)) { askToStay(s, v); continue; }
    if (day >= v.leave && v.asked < 0) leave(s, v);
  }
  const at = new Map();
  for (const v of s.colony.visitors) if (v.loc === undefined) at.set(v.at, (at.get(v.at) || 0) + 1);
  const legacyN = s.colony.visitors.reduce((n, v) => n + (v.loc === undefined ? 1 : 0), 0);
  for (let k = 0, n = legacyN; k < halls.length; k++) {
    if (n >= V.maxVisitors) break;
    const h = halls[k];
    if (tavOn && h.id === 'tavern') continue;                           // T.4: the tavern never rolls a visitor; guests come by road
    if ((at.get(h.first) || 0) >= V.maxPerHall) continue;
    const u = hash3(seedOf(s), day, 0x7150 + k);
    if (u % 1000 >= V.arrivePermille) continue;
    const kd = pickKind(s, h.id, u >>> 10);
    if (!kd) continue;
    arrive(s, h.id, h.first, kd.id);
    at.set(h.first, (at.get(h.first) || 0) + 1);
    n++;
  }
}
/** Hourly: colonists in a hall take its joy. */
export function hallJoy(s) {
  const hs = visitRec(s).halls;
  if (!hs.length) return;
  const byRoom = new Map(), tales = new Set(), day = dayOf(s.tick);
  for (const [id, first] of hs) { const r = s.rt.room[first]; if (r) byRoom.set(r, id); }
  for (const v of visitorsOf(s)) if (v.tale === day) { const r = s.rt.room[v.at]; if (r) tales.add(r); }
  for (const c of s.col) {
    if (!c || c.hp.dead) continue;
    const i = idx(Math.min(W - 1, Math.max(0, Math.floor(c.x / 32))), Math.floor(c.y / 32), c.z | 0);
    const room = s.rt.room[i], h = byRoom.get(room);
    if (h && JOY[h]) addThought(s, c, JOY[h]);
    if (tales.size && room && tales.has(room)) addThought(s, c, REALM_VISIT.thought);
  }
}
/** The 'colony' slot system. */
export function visitorsSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return;
  if (s.tick % TICKS_PER_DAY === V.hour * TICKS_PER_HOUR) visitorsDay(s);
  hallJoy(s);
}
function petitionCmd(s, c) {
  const v = visitorById(s, c.visitorId);
  if (!v || v.asked < 0) return { ok: false, reason: 'no such petition' };
  const l = (s.st.letters || []).find((x) => x.id === v.asked);
  if (!l) return { ok: false, reason: 'no such petition' };
  const r = answer(s, l, c.accept ? 0 : 1);
  return r ? { ok: false, reason: r } : { ok: true };
}
/** `request { visitorId: int, button: 'yes' | 'resident' | 'hire' | 'join' | 'notnow' }` (A's spec generalising petition):
 *  answers a guest's request letter, or a legacy petition (button yes / notnow). */
export function requestCmd(s, c) {
  const v = visitorById(s, c.visitorId);
  if (!v) return { ok: false, reason: 'no such request' };
  const lid = v.loc !== undefined ? v.req : v.asked;
  const l = (s.st.letters || []).find((x) => x.id === lid);
  if (!l || !Number.isInteger(lid) || lid < 0) return { ok: false, reason: 'no such request' };
  const k = v.loc !== undefined ? (l.data.buttons || []).indexOf(c.button) : c.button === 'yes' ? 0 : 1;
  if (k < 0) return { ok: false, reason: 'no such choice' };
  const r = answer(s, l, k);
  return r ? { ok: false, reason: r } : { ok: true };
}
export function installVisitors() {
  if ('petition' in COMMANDS) registerApplier('petition', petitionCmd);
  if ('request' in COMMANDS) registerApplier('request', requestCmd);
}

// ==== T.4: guests from the roads, requests, residents and tales (docs/TAVERN.md 2.6 reporting, 2.7, 2.8) ==========
// Only in a hold with a tavern record (s.colony.tav, T.2); a hold with none runs the legacy rules above, draw for draw.
//   - arrival: H's planner (arrivals.js planGuests) sends parties k 'guest' down the roads; the daily step takes each
//     due party (dueParties / takeParty) and each of its n guests comes to the open location with room (highest tier,
//     then id; guestCap), into a free rented bed or onto a bench. A guest finding every location full turns back.
//     Kinds: the kinds the party's TOLD tier opens (TIERS[0..tier].opens; '*' every kind), those of other civs only
//     when their CIV_VISITOR_KINDS civ list names the source's civ kind; scholars and cartographers only with a library
//     hall; the deep-trader once Cavern II is open; the monster hunter only with a beast in reach. A world figure of
//     the source civ in a fitting role comes as themself (v.fig).
//   - guest record (s.colony.visitors, beside the legacy visitors): loc, src, path, why, site, civ, tier, room (rented
//     room's first voxel | -1: a bench), req (-1 not asked | letter id | -2 done), told (a rumour key, 'news' or ''),
//     heard ([workId]), gp (1: a guest performer this stay).
//   - stay: VISITS.stayDays; each day one drink (a keg first, then the stores; none: they leave), their kind's pay plus
//     the room's rent. Leaving: works heard gain fame (works.js onGuestLeft), +5 renown after a Fine+ rented room, and
//     the guest's civ's report is written WITH THE TAVERN TIER (know.js carrierLeft tav): only then does it draw at the
//     new tier's reach (2.6). A turned-back guest reports without the tier.
//   - requests (2.7): one a stay, on a day dayFrom..dayTo by hash (VISITS.petitionPct), only once the LOCATION'S tier
//     reaches the request's tier (and its needs); a choice letter (k 'tavreq') whose default after waitH is Not now.
//     Joining or staying as a resident never takes the hold past min(popCapOf, joinCapOf) (rules 1: 40; rules 2: the population cap).
//   - residents: colonists with res = { k, until, loc, civ }; renewed by letter each RESIDENT.renewD days (a hired
//     sword: at season's end); refused, they leave the map by the road and report home.
//   - tales (2.8): a world-figure guest's first evening: pickRumour over R.tables only (sites razed or lairs within
//     20 travel days, living beasts within 20, lost artifacts; else the realm's undelivered news, which news.js brings
//     with them as a traveller). Marks are typed keys in visitRec.marks ('ws40', 'wb3', 'wa12'; old bare ids are 'wa'),
//     at most TAV.marksCap. No tale writes a realm table; a slain beast goes through the slayBeast hook (L).
// Determinism: hash32(seed, 'tav', ...) and hash3 only; generateColonist draws only when a guest arrives.

const GW = Object.freeze({
  turned: '{name} the {kind} found {tavern} full and turned back.',
  huntOff: '{name} has set out after {beast}.',
  hunt: 'A monster hunter',
  renewTitle: 'A resident',
  renew: ['Yes', 'Not now'],
  serveNoCoins: 'There are not {coins} coins in the stores to hire {name}.',
  residentLeft: '{name} the resident {post} has gone home along the road.',
  rumour: 'A tale in the tavern',
});
const textRow = (id) => { const d = def('text', id); return d ? d.text : ''; };
const kindAny = (id) => kindDef(id) || CIV_VISITOR_KINDS.find((k) => k.id === id) || GUEST_KINDS.find((k) => k.id === id) || null;
const FIG_ROLES = Object.freeze({ world_bard: ['bard'], monster_hunter: ['hero'], cartographer: ['scholar'], herd_guard: ['hero'], tax_clerk: ['envoy'] });
const civKindOf = (c) => (!c ? null : typeof c.kind === 'number' ? (CIVKINDS[c.kind] || {}).id || null : c.kind || null);
export const guestsOf = (s) => visitorsOf(s).filter((v) => v.loc !== undefined);
const guestsAt = (s, loc) => visitorsOf(s).filter((v) => v.loc === loc.id).length;
/** The hold's best tavern tier now (a TIERS index), or -1 with no open location (M reads it: tavernTier). */
export function tavernTier(s) {
  let t = -1;
  for (const l of locsOf(s)) if (!l.closed && (l.tier | 0) > t) t = l.tier | 0;
  return t;
}
/** Residents (colonists with res), id order (M). */
export const residentsOf = (s) => s.col.filter((c) => c && !c.hp.dead && c.res && typeof c.res === 'object');
/** Peoples of the guests who joined the hold (M's Kin circle): [ancestry id] in first-joined order. */
export function guestPeoples(s) {
  const out = [];
  for (const c of s.col) if (c && !c.hp.dead && (c.res || c.guest) && c.anc && !out.includes(c.anc)) out.push(c.anc);
  return out;
}
/** Population room for one more (2.7: never past the population cap). */
export const roomForOne = (s) => headCount(s) + 1 <= Math.min(popCapOf(s), joinCapOf(s));

/** The kinds a guest of a party may be (pure in s and R): [kind row] in data order. */
export function guestKinds(s, R, party) {
  const tier = Math.max(0, Math.min(TIERS.length - 1, party.tier | 0)), open = new Set();
  let any = false;
  for (let k = 0; k <= tier; k++) for (const id of TIERS[k].opens) { if (id === '*') any = true; else open.add(id); }
  const lib = hallsOf(s).some((h) => h.id === 'library'), libKinds = TIERS[2].library || [];
  const ck = R && Number.isInteger(party.civ) ? civKindOf(R.tables.civs[party.civ]) : typeof party.civ === 'string' ? party.civ : null;
  const deep = cavern2Open(s), beast = R ? !!huntedBeast(s, R) : false;
  const out = [];
  for (const k of [...VISITOR_KINDS, ...CIV_VISITOR_KINDS]) {
    if (!any && !open.has(k.id)) continue;
    if (k.civ && !k.civ.includes('*') && !(ck && k.civ.includes(ck))) continue;
    if (libKinds.includes(k.id) && !lib) continue;
    if (k.passage && !deep) continue;
    if (k.id === 'monster_hunter' && !beast) continue;
    if (any && !open.has(k.id) && k.hall !== 'tavern' && !libKinds.includes(k.id)) continue;   // '*': the civ's kinds who would take a tavern
    out.push(k);
  }
  if (g2On()) out.push(...G2.kinds(s, R, party));                         // v0.9 VIS: GUESTS2 kinds at their told tier
  return out;
}
function figFor(s, R, kindId, civ, h) {
  const roles = FIG_ROLES[kindId] || REALM_VISIT.roles[kindId];
  if (!R || !roles || !Number.isInteger(civ)) return null;
  const busy = figsInHold(s);
  const pool = (R.tables.figures || []).filter((f) => f && f.civ === civ && roles.includes(f.role) && !busy.has(f.id) && figGrown(s, f));
  return pool.length ? pool[(h >>> 0) % pool.length] : null;
}
/** The open location a guest takes (highest tier, then id) with room, or null. */
export function guestLoc(s) {
  let best = null;
  for (const l of locsOf(s)) {
    if (l.closed || guestsAt(s, l) >= guestCap(s, l)) continue;
    if (!best || (l.tier | 0) > (best.tier | 0)) best = l;
  }
  return best;
}
function freeRoom(s, loc) {
  const used = new Map();
  for (const v of visitorsOf(s)) if (v.loc === loc.id && v.room >= 0) used.set(v.room, (used.get(v.room) || 0) + 1);
  for (const r of rentedRooms(s, loc)) if ((used.get(r.at) || 0) < r.beds) return r.at;
  return -1;
}
/** The guests of a due party come (sim; tests call it). Returns the guests who stayed. */
export function arriveGuests(s, party) {
  ensureVisits(s);
  const R = realmRec(s), day = dayOf(s.tick), out = [];
  const kinds = guestKinds(s, R, party);
  for (let k = 0; k < (party.n | 0); k++) {
    const loc = guestLoc(s);
    const hk = hash32(seedOf(s), 'tav', 'gkind', party.id, k);
    if (!loc || !kinds.length) {
      const rec = s.colony.visitRec;
      rec.turned = (rec.turned | 0) + 1;
      if (knowLive(s)) carrierLeft(s, party.civ, 'visitor', R);
      continue;
    }
    const w = kinds.map((x) => x.weight | 0 || 1);
    let x = hk % w.reduce((a, b) => a + b, 0), kd = kinds[0];
    for (let i = 0; i < kinds.length; i++) { if (x < w[i]) { kd = kinds[i]; break; } x -= w[i]; }
    const fig = figFor(s, R, kd.id, party.civ, hash32(seedOf(s), 'tav', 'gfig', party.id, k));
    const gopt = { req: { skill: kd.skill, min: V.minSkill } };
    if (fig) { gopt.name = figureName(fig); if (def('ancestry', fig.people)) gopt.anc = fig.people; }
    else if (party.people && def('ancestry', party.people)) gopt.anc = party.people;
    const c = generateColonist(s, gopt);
    const h = hash3(seedOf(s), c.id, 0x71517), stay = V.stayDays[0] + ((h >>> 8) % (V.stayDays[1] - V.stayDays[0] + 1));
    const v = { id: c.id, kind: kd.id, hall: 'tavern', at: loc.at, name: c.name, plain: toPlain('col', c), day, leave: day + stay, entry: 'edge', asked: -1, book: false, paid: 0,
      loc: loc.id, src: party.src.slice(), path: party.path.slice(), why: party.why, site: party.site, civ: party.civ, tier: party.tier | 0, room: freeRoom(s, loc), req: -1, told: null, heard: [] };
    if (fig) v.fig = fig.id;
    s.colony.visitors.push(v);
    s.colony.visitors.sort((a, b) => a.id - b.id);
    s.colony.visitRec.came++;
    const key = addLegend(s, 'v', c.id, fig ? { text: c.name, links: ['wf' + fig.id] } : { text: c.name });
    legendEvent(s, 'arrived', [key]);
    if (v.room >= 0) addChron(s, 'tavern', 'tav_chron_rented', { name: c.name, kind: kd.name, tavern: loc.name });
    else addChron(s, 'visitor', 'chron_visitor', { kind: kd.name, name: c.name, entry: WORDS.entry.edge, hall: loc.name });
    out.push(v);
    if (g2On()) G2.arrived(s, v, loc);                                  // v0.9 VIS: the stay letter and the story
  }
  return out;
}
/** A guest leaves for home (sim): works heard gain fame, renown for a Fine+ room, and the report with the tier. */
export function guestLeaves(s, v, tell = true) {
  const loc = locById(s, v.loc), R = realmRec(s), list = s.colony.visitors, k = list.indexOf(v);
  if (v.g2 && G2) G2.gone(s, v, 'left');                                // v0.9 VIS: the Guests list remembers them
  if (k >= 0) list.splice(k, 1);
  s.colony.visitRec.left++;
  if (loc) {
    const heard = worksOf(s).filter((w) => (w.ld | 0) >= v.day).map((w) => w.id).slice(0, 4);
    v.heard = [...new Set([...(v.heard || []), ...heard])];
    onGuestLeft(s, v.heard, Number.isInteger(v.site) ? v.site : null);
    if (v.room >= 0) { const r = s.rt.room[v.room] | 0, info = r ? roomInfo(s, r) : null; if (info && info.tierIdx >= TIER_ORDER.indexOf('fine')) addRenown(loc, TAV.rent.fineGuestRenown); }
  }
  if (knowLive(s) && v.civ !== undefined && v.civ !== null) carrierLeft(s, v.civ, 'visitor', R, tell && loc ? tavernTier(s) < 0 ? null : Math.max(0, tavernTier(s)) : null);
  addChron(s, 'visitor', 'chron_visitor_left', { name: v.name, kind: (kindAny(v.kind) || {}).name || v.kind });
}
function kegDrink(s, loc) {
  for (const k of loc.kegs) { const b = s.bld[k[0]]; if (b && b.st === 'done' && (k[2] | 0) > 0) { k[2]--; return true; } }
  return drinkOne(s, 1);
}
const reqRow = (kind) => REQUESTS.find((r) => r.kinds.includes(kind)) || null;
/** The request a guest may make now at its location (null: none): the row, its tier and its needs met. */
export function requestFor(s, v, loc = locById(s, v.loc)) {
  const r = reqRow(v.kind);
  if (!r || !loc || (loc.tier | 0) < r.tier) return null;
  if (r.needs === 'library' && !hallsOf(s).some((h) => h.id === 'library')) return null;
  if (r.effect === 'hunt' && !huntedBeast(s)) return null;
  if (r.effect !== 'perform' && r.effect !== 'hunt' && !roomForOne(s)) return null;
  return r;
}
export const requestDay = (s, v) => TAV.request.dayFrom + (hash32(seedOf(s), 'tav', 'reqday', v.id) % (TAV.request.dayTo - TAV.request.dayFrom + 1));
const willAsk = (s, v) => hash32(seedOf(s), 'tav', 'ask', v.id) % 100 < V.petitionPct;
/** Send a guest's request letter (sim; tests call it). Returns the letter or null. */
export function askRequest(s, v, r = requestFor(s, v)) {
  const loc = locById(s, v.loc);
  if (!r || !loc) return null;
  const R = realmRec(s), kd = kindAny(v.kind) || { name: v.kind, skill: 'social' };
  const site = R && Number.isInteger(v.site) && R.tables.sites[v.site] ? R.tables.sites[v.site].name : 'the far roads';
  const hb = r.effect === 'hunt' ? huntedBeast(s, R) : null;
  const vars = { name: v.name, kind: kd.name, site, civ: R && Number.isInteger(v.civ) ? civOfV(R, v) : String(v.civ || 'the roads'), days: dayOf(s.tick) - v.day,
    tavern: loc.name, history: historyOf(s, v), skill: kd.skill, coins: r.coins || 0, beast: hb ? hb.beast.name : '', away: hb ? hb.days : 0 };
  const choices = r.buttons.map((b) => REQUEST_BUTTONS[b]);
  const l = sendLetter(s, 'choice', { title: r.name, text: fillText(textRow(r.text), vars) + (r.buttons.some((b) => b === 'join' || b === 'resident') || r.effect === 'join' ? guestLine(s, v) : ''), choices, deflt: r.buttons.indexOf('notnow'), hours: TAV.request.waitH,
    data: { k: 'tavreq', visitorId: v.id, req: r.id, buttons: r.buttons.slice(), beast: hb ? hb.beast.id : -1 } });
  v.req = l.id;
  return l;
}
function coinsInStore(s) { let n = 0; forEachItem(s, (it) => { if (it.k === 'coins' && !it.f) n += it.n; }); return n; }
function payCoins(s, n) {
  if (coinsInStore(s) < n) return false;
  const ids = [];
  forEachItem(s, (it) => { if (it.k === 'coins' && !it.f) ids.push(it.id); });
  ids.sort((a, b) => a - b);
  let left = n;
  for (const id of ids) { if (left <= 0) break; left -= consume(s, id, left); }
  return true;
}
/** The guest stays as a colonist (res: a resident row or null). Returns the colonist or null (no room under the cap). */
export function guestJoins(s, v, res = null) {
  if (!roomForOne(s)) return null;
  const c = fromPlain('col', v.plain), [x, y, z] = tileOf(v.at);
  spawnColonist(s, c, x, y, z);
  addThought(s, c, 'new_arrival');
  settlerJoins(s, c, v.ks);   // v0.9.9 SRC
  c.guest = 1;
  if (res) c.res = res;
  const key = addLegend(s, 'c', c.id, { links: Number.isInteger(v.fig) ? ['v' + b36(v.id), 'wf' + v.fig] : ['v' + b36(v.id)], text: historyOf(s, v) });
  if (Number.isInteger(v.fig)) { const r = s.colony.visitRec; r.joined = [...(Array.isArray(r.joined) ? r.joined : []), v.fig]; }
  legendEvent(s, 'petition', [key]);
  const kd = kindAny(v.kind) || { name: v.kind };
  if (res) addChron(s, 'tavern', 'tav_chron_resident', { name: v.name, kind: kd.name, post: res.k });
  else addChron(s, 'people', 'chron_petition', { name: v.name, kind: kd.name, colId: c.id });
  if (v.g2 && G2) G2.gone(s, v, 'joined');                              // v0.9 VIS
  const list = s.colony.visitors;
  list.splice(list.indexOf(v), 1);
  s.colony.visitRec.accepted++;
  return c;
}
/** The answer to a request (button id: yes | resident | hire | join | notnow). True when it did something. */
export function answerRequest(s, visitorId, button) {
  const v = visitorById(s, visitorId);
  if (!v || v.loc === undefined) return false;
  const r = reqRow(v.kind), loc = locById(s, v.loc), day = dayOf(s.tick);
  v.req = -2;
  if (!r || !loc || button === 'notnow' || !r.buttons.includes(button)) return false;
  const res = (k, until) => ({ k, until, loc: loc.id, civ: v.civ === undefined ? null : v.civ });
  if (r.effect === 'join' || (r.effect === 'serve' && button === 'join')) return !!guestJoins(s, v);
  if (r.effect === 'perform' && button === 'yes') { v.gp = 1; return true; }
  if (button === 'resident') {
    const c = guestJoins(s, v, res(RESIDENT.kinds[r.effect === 'resident' ? 'study' : r.effect] || 'resident', day + RESIDENT.renewD));
    if (c && r.effect === 'perform' && loc.perf.length < perfCap(loc)) setPost(s, loc.id, 'perf', c.id);
    return !!c;
  }
  if (r.effect === 'serve' && button === 'hire') {
    if (!roomForOne(s) || !payCoins(s, r.coins | 0)) {
      sendLetter(s, 'minor', { title: r.name, text: fillText(GW.serveNoCoins, { coins: r.coins | 0, name: v.name }), data: { k: 'visitor', visitorId: v.id } });
      return false;
    }
    return !!guestJoins(s, v, res(RESIDENT.kinds.serve, (Math.floor(day / DAYS_PER_SEASON) + 1) * DAYS_PER_SEASON));
  }
  if (r.effect === 'hunt' && button === 'yes') return startHunt(s, v, loc);
  return false;
}
onChoice('tavreq', (s, l, choice) => { answerRequest(s, l.data.visitorId, (l.data.buttons || [])[choice] || 'notnow'); });

// ---- the monster hunt -------------------------------------------------------------------------------------------
let slayHook = null;
/** L binds its realm slayBeast(s, beastId, by) here (request); until then a slain beast is only told and recorded. */
export function bindSlayBeast(fn) { slayHook = typeof fn === 'function' ? fn : null; }
/** The hunt's odds (pure): percent, from the hunter's Melee against the beast's kills and wounds. */
export const huntOdds = (melee, beast) => Math.max(10, Math.min(90, 40 + (melee | 0) * 4 - ((beast.kills | 0) * 2 + (beast.wounds | 0) * 3)));
function startHunt(s, v, loc) {
  const R = realmRec(s), hb = huntedBeast(s, R);
  if (!hb) return false;
  const rec = s.colony.visitRec, back = dayOf(s.tick) + Math.max(1, Math.ceil(hb.days * (REQUESTS.find((r) => r.effect === 'hunt').returnMul | 0)));
  const melee = level(fromPlain('col', v.plain), 'melee');
  const slain = hash32(seedOf(s), 'tav', 'hunt', v.id, hb.beast.id) % 100 < huntOdds(melee, hb.beast) ? 1 : 0;
  if (!Array.isArray(rec.hunts)) rec.hunts = [];
  rec.hunts.push([v.id, hb.beast.id, back, v.name, slain, loc.id, Number.isInteger(v.fig) ? v.fig : -1]);
  if (v.g2 && G2) G2.gone(s, v, 'hunt', hb.beast);                      // v0.9 VIS
  const list = s.colony.visitors;
  list.splice(list.indexOf(v), 1);
  vLetter(s, GW.hunt, GW.huntOff, { name: v.name, beast: hb.beast.name }, v);
  return true;
}
function huntsDay(s) {
  const rec = s.colony.visitRec, day = dayOf(s.tick), R = realmRec(s);
  if (!Array.isArray(rec.hunts) || !rec.hunts.length) return;
  const keep = [];
  for (const h of rec.hunts) {
    if (h[2] > day) { keep.push(h); continue; }
    const b = R && R.tables.beasts ? R.tables.beasts[h[1]] : null, beast = b ? b.name : 'the beast';
    const loc = locById(s, h[5]);
    if (h[4]) {
      sendLetter(s, 'minor', { title: GW.hunt, text: fillText(textRow('tav_hunt_slain'), { name: h[3], beast }), data: { k: 'visitor', visitorId: h[0] } });
      addChron(s, 'tavern', 'tav_annals_hunt', { name: h[3], tavern: loc ? loc.name : '', beast });
      if (slayHook && b) slayHook(s, h[1], h[6]);
    } else sendLetter(s, 'minor', { title: GW.hunt, text: fillText(textRow('tav_hunt_failed'), { name: h[3], beast }), data: { k: 'visitor', visitorId: h[0] } });
    if (G2) G2.huntDone(s, h[0], h[4], beast);                           // v0.9 VIS (a no-op without the record)
  }
  rec.hunts = keep;
}

// ---- residents --------------------------------------------------------------------------------------------------
/** A resident leaves the map by the road (dropping posts, bed, squad and relations) and reports home. */
export function residentLeaves(s, c) {
  if (c.job) endJob(s, c, END.INTERRUPT);
  for (const b of s.bld) if (b && b.owner === c.id) b.owner = null;
  c.bed = null;
  if (c.squad !== null && c.squad !== undefined) leaveSquad(s, c);
  for (const l of locsOf(s)) { if (l.keeper === c.id) l.keeper = null; const k = l.perf.indexOf(c.id); if (k >= 0) l.perf.splice(k, 1); }
  forget(s, c.id);
  const civ = c.res ? c.res.civ : null;
  addChron(s, 'visitor', 'chron_visitor_left', { name: c.name, kind: (c.res && c.res.k) || 'resident' });
  s.col.splice(s.col.indexOf(c), 1);
  if (knowLive(s) && civ !== null && civ !== undefined) carrierLeft(s, civ, 'visitor', realmRec(s), Math.max(0, tavernTier(s)));
}
/** The answer to a renewal letter. True when they stay. */
export function answerRenew(s, colId, yes) {
  const c = colById(s, colId);
  if (!c || !c.res || c.hp.dead) return false;
  c.res.ask = -1;
  if (yes) { c.res.until = dayOf(s.tick) + (c.res.k === RESIDENT.kinds.serve ? DAYS_PER_SEASON : RESIDENT.renewD); return true; }
  residentLeaves(s, c);
  return false;
}
onChoice('tavres', (s, l, choice) => { answerRenew(s, l.data.colId, choice === 0); });
function residentsDay(s) {
  const day = dayOf(s.tick);
  for (const c of residentsOf(s)) {
    const r = c.res;
    if (r.k === RESIDENT.kinds.study && day % DAYS_PER_SEASON === 0 && day > 0) {
      const loc = locById(s, r.loc), at = loc ? loc.at : null;
      if (at !== null && def('item', 'book')) { const [x, y, z] = tileOf(at); spawn(s, 'book', null, 2, 1, x, y, { z, name: scholarDoc(s, { id: c.id, name: c.name }) || bookTitle(s, { id: c.id, name: c.name }).name }); s.colony.visitRec.books++; }
      if (day % DAYS_PER_YEAR === 0) { const R = realmRec(s); if (R && s.realm) tellTale(s, R, { id: c.id, name: c.name, civ: r.civ, fig: 0, day }); }
    }
    if (day < r.until || (Number.isInteger(r.ask) && r.ask >= 0)) continue;
    const l = sendLetter(s, 'choice', { title: GW.renewTitle, text: fillText(textRow('tav_resident_renew'), { name: c.name, post: r.k }), choices: GW.renew.slice(), deflt: 1,
      hours: TAV.request.waitH, data: { k: 'tavres', colId: c.id } });
    r.ask = l.id;
  }
}

// ---- tales and rumours (2.8) ------------------------------------------------------------------------------------
/** The mark keys charted (old bare artifact ids read as 'wa'). */
export const markKeys = (s) => ((s.colony && s.colony.visitRec && s.colony.visitRec.marks) || []).map((m) => (typeof m === 'number' ? 'wa' + m : String(m)));
/**
 * The rumour a teller tells (pure over R.tables): { id, key, ref, days } or null. o: { tf (travel field of the hold),
 * have (Set of mark keys), h (hash), news (undelivered rumour rows present) }. Kinds are tried in a hash-rotated order;
 * a kind with no source row is skipped, so nothing is invented.
 */
export function pickRumour(R, o) {
  const T = R.tables, n = R.n, tf = o.tf, have = o.have || new Set(), h = o.h >>> 0;
  const near = (x, y, reach) => { const d = tf[y * n + x]; return d <= reach ? d : null; };
  const cands = {
    place: () => (T.sites || []).filter((x) => x && (x.razed !== null && x.razed !== undefined || x.kind === 'lair') && !have.has('ws' + x.id) && near(x.x, x.y, 20) !== null)
      .map((x) => ({ key: 'ws' + x.id, ref: x.id, days: near(x.x, x.y, 20) })),
    beast: () => (T.beasts || []).filter((b) => b && b.alive && !have.has('wb' + b.id) && near(b.x, b.y, 20) !== null).map((b) => ({ key: 'wb' + b.id, ref: b.id, days: near(b.x, b.y, 20) })),
    thing: () => (T.artifacts || []).filter((a) => a && a.lost && Number.isInteger(a.x) && !have.has('wa' + a.id)).map((a) => ({ key: 'wa' + a.id, ref: a.id, days: null })),
    news: () => (o.news ? [{ key: null, ref: -1, days: null }] : []),
  };
  for (let k = 0; k < RUMOURS.length; k++) {
    const row = RUMOURS[(h + k) % RUMOURS.length], list = cands[row.id] ? cands[row.id]() : [];
    if (!list.length) continue;
    const c = list[(h >>> 8) % list.length];
    return { id: row.id, key: c.key, ref: c.ref, days: c.days, text: row.text };
  }
  return null;
}
function placeFact(R, x) {
  if (x.kind === 'lair') { const b = (R.tables.beasts || []).find((y) => y && y.site === x.id); return b ? `the lair of ${b.name}.` : 'a beast\'s lair.'; }
  const by = Number.isInteger(x.by) && R.tables.civs[x.by] ? ` by ${civText(R.tables.civs[x.by])}` : '';
  return `razed${by} in ${yearText(x.razed)}.`;
}
/** A teller tells one tale (sim: a world-figure guest's first evening). Returns the rumour told or null. */
export function tellTale(s, R, v) {
  const rec = ensureVisits(s), have = new Set(markKeys(s));
  const tf = travelField(R, s.realm.rx, s.realm.ry, 20);
  const news = !!((s.realm && s.realm.ev) || []).some((row) => Array.isArray(row) && row[1] >= 0 && (row[6] & EV_FLAG.rumour) && !(row[6] & EV_FLAG.delivered));
  const r = pickRumour(R, { tf, have, h: hash32(seedOf(s), 'tav', 'tale', v.id), news });
  v.told = r ? r.key || 'news' : '';
  if (!r) return null;
  const T = R.tables;
  let vars = { name: v.name };
  if (r.id === 'place') { const x = T.sites[r.ref]; vars = { ...vars, place: x.name, away: r.days, fact: placeFact(R, x) }; }
  else if (r.id === 'beast') { const b = T.beasts[r.ref], site = T.sites[b.site]; vars = { ...vars, beast: b.name, place: site ? site.name : 'its lair', away: r.days, kills: b.kills | 0 }; }
  else if (r.id === 'thing') { const a = T.artifacts[r.ref], site = Number.isInteger(a.lost && a.lost[1]) && T.sites[a.lost[1]] ? T.sites[a.lost[1]].name : 'a far place'; vars = { ...vars, thing: artifactName(a), place: site }; }
  else return r;   // news: news.js delivers the rows with this traveller
  if (r.key && have.size < TAV.marksCap) rec.marks = [...(rec.marks || []), r.key];
  sendLetter(s, 'minor', { title: GW.rumour, text: fillText(textRow(r.text), vars), data: { k: 'visitor', visitorId: v.id, mark: r.key } });
  return r;
}

/** The guests' daily step (inside visitorsDay): parties arrive, stays, tales, requests, leaving; hunts; residents. */
export function guestsDay(s) {
  ensureVisits(s);
  const day = dayOf(s.tick);
  for (const p of dueParties(s, 'guest')) { takeParty(s, p.id); arriveGuests(s, p); }
  const R = realmRec(s);
  for (const v of s.colony.visitors.slice()) {
    if (v.loc === undefined) continue;
    const loc = locById(s, v.loc);
    if (!loc || loc.closed) { if (v.req < 0) guestLeaves(s, v); continue; }
    if (day > v.day && !kegDrink(s, loc) && v.req < 0) { guestLeaves(s, v); continue; }   // a dry tavern sends them on
    const kd = kindAny(v.kind) || { pay: [0, 0] }, [x, y, z] = tileOf(v.at);
    let n = kd.pay[0] + (hash3(seedOf(s), v.id, day) % (kd.pay[1] - kd.pay[0] + 1));
    if (v.room >= 0) { const r = s.rt.room[v.room] | 0, info = r ? roomInfo(s, r) : null; n += TAV.rent.base + (info ? info.tierIdx : 0); }
    if (n > 0 && def('item', 'coins')) { spawn(s, 'coins', null, 0, n, x, y, { z }); v.paid += n; }
    if (v.gp) addRenown(loc, Math.floor((level(fromPlain('col', v.plain), 'art') * TAV.perform.skillMul) / TAV.renown.perfQDiv));
    if (R && s.realm && Number.isInteger(v.fig) && v.told === null && day - v.day >= 1) tellTale(s, R, v);
    if (v.g2 && G2 && G2.day(s, v, loc, day)) continue;                 // v0.9 VIS: GUESTS2 runs the stay, the acts and the end
    if (v.req === -1 && day - v.day === requestDay(s, v)) { if (willAsk(s, v) && requestFor(s, v, loc)) askRequest(s, v); else v.req = -2; }
    if (day >= v.leave && v.req < 0) guestLeaves(s, v);
  }
  huntsDay(s);
  residentsDay(s);
}

// ---- C6.6 embassies and lore trade (EMBERCROWN-CITY.md 7.3) -------------------------------------------------------
// Live only where the pact record exists (pacts.js pactRows; PACTS makes it): a hold without it runs none of this.
// Saved: visitRec.emb = [civ] the civs keeping an envoy in an Embassy room (room role EMBASSY.room), one per room, in
// the order they came; research.lore (research.js) for the discounts.
//   - each season's first day: civs at war or fallen recall their envoys; each Embassy room without one takes the envoy
//     of the living civ not at war, not the liege, with the best goodwill (then the lowest id); an envoy kept costs
//     nothing and lifts goodwill by EMBASSY.gwPerSeason each season (diplomacy.js reads embassyCivs for earlier, softer
//     demands: request to K/C6.2's owner);
//   - lore trade on the same day, civ order: an allied civ sends a scholar once a year who halves exactly one tech its
//     people knows (ancestries.js ancKnows); a trade or defence pact civ offers a manuscript (LORE.msPct % off one such
//     tech for LORE.msCoins coins; a choice letter, default Not now);
//   - daily: the sheltered peoples (living colonists of a people other than the founding one) bring what their people
//     knows at half cost (research.lore.kin; Kilnfolk: glassblowing).
// Determinism: hash32(seed, 'lore', ...) only; no stream draw.
const LW = Object.freeze({
  title: 'Envoys and lore',
  envoy: 'An envoy of {civ} has taken up the Embassy.',
  recall: 'The envoy of {civ} has gone home.',
  scholar: 'A scholar of {civ} came by the road and taught what {civ} knows of {tech}: it now costs half.',
  msText: '{civ} offers a manuscript on {tech} for {n} coins. Research of it would cost a quarter less.',
  msChoices: Object.freeze(['Buy it', 'Not now']),
  msBought: 'The manuscript on {tech} is shelved; its research costs a quarter less.',
  msPoor: 'There were not {n} coins for the manuscript on {tech}.',
});
const LORE_PACTS = Object.freeze(['trade', 'defence', 'alliance']);
const loreLetter = (s, key, vars, data) => sendLetter(s, 'minor', { title: LW.title, text: fillText(LW[key], vars), data: { k: 'lore', ...data } });
const techName2 = (id) => { const t = def('tech', id); return t ? t.name : id; };
const civCap = (R, civ) => { const t = civTitle(R, civ); return t.charAt(0).toUpperCase() + t.slice(1); };
/** The Embassy rooms of the hold now (count). */
export function embassyRooms(s) {
  let n = 0;
  const rooms = (s.rt && s.rt.rooms) || [];
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    let info = null;
    try { info = roomInfo(s, id); } catch { info = null; }
    if (info && info.role === EMBASSY.room) n++;
  }
  return n;
}
/** The civs keeping an envoy in the hold ([civ]); diplomacy.js and the UI read it. */
export const embassyCivs = (s) => (s && s.colony && s.colony.visitRec && Array.isArray(s.colony.visitRec.emb) ? s.colony.visitRec.emb : []);
/** The season's embassy turn: recall, seat, drift. Returns the envoys kept. */
export function embassySeason(s, R = realmRec(s), n = embassyRooms(s)) {
  const rec = ensureVisits(s);
  if (!R || (!n && !rec.emb)) return [];
  const live = (c) => !!R.tables.civs[c] && R.tables.civs[c].fell === null && pactOf(s, c) !== 'war';
  let emb = (rec.emb || []).filter((c) => { if (live(c)) return true; loreLetter(s, 'recall', { civ: civCap(R, c) }, { civ: c }); return false; });
  while (emb.length > n) { const c = emb.pop(); loreLetter(s, 'recall', { civ: civCap(R, c) }, { civ: c }); }
  const envoyOk = (id) => { const f = factionOfCiv(s, id); return f === 'league' || /^c\d+$/.test(f); };   // no envoys from raiders, beasts or pilgrims
  const pool = R.tables.civs.filter((c) => c.fell === null && !emb.includes(c.id) && envoyOk(c.id) && pactOf(s, c.id) !== 'war' && pactOf(s, c.id) !== 'liege')
    .map((c) => [c.id, fgw(s, factionOfCiv(s, c.id))]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  while (emb.length < n && pool.length) { const [c] = pool.shift(); emb.push(c); loreLetter(s, 'envoy', { civ: civCap(R, c) }, { civ: c }); }
  rec.emb = emb;
  for (const c of emb) addGoodwill(s, factionOfCiv(s, c), EMBASSY.gwPerSeason);
  return emb;
}
/** The sheltered peoples' techs (pure): what each non-founding people among the living knows. */
export function kinKnows(s) {
  const found = foundingPeople(s), seen = new Set(), out = [];
  for (const c of s.col) if (c && !c.hp.dead && !c.gone && c.anc !== found && !seen.has(c.anc)) { seen.add(c.anc); out.push(...ancKnows(c.anc)); }
  return out;
}
/** The season's lore trade (civ order). Returns [[civ, 'scholar' | 'ms', techId]]. */
export function loreSeason(s, R = realmRec(s)) {
  const out = [];
  if (!R) return out;
  const L = ensureLore(s), year = (s.realm && s.realm.year) | 0, q = Math.floor(dayOf(s.tick) / DAYS_PER_SEASON);
  for (const c of R.tables.civs) {
    if (c.fell !== null) continue;
    const pact = pactOf(s, c.id);
    if (!LORE_PACTS.includes(pact)) continue;
    const knows = ancKnows(c.people);
    // v0.9.9 SRC (KNOW2): no discounts; an ally's scholar teaches once a year, a pact people offers a book
    if (srcOn()) {
      const h = hash32(seedOf(s), 'lore', 'src', c.id, pact === 'alliance' ? year : q);
      if (pact === 'alliance') {
        const last = L.last.find((r) => r[0] === c.id);
        if (last && last[1] >= year) continue;
        const rows = pactScholar(s, knows, civCap(R, c.id), h);
        if (!rows.length) continue;
        if (last) last[1] = year; else L.last.push([c.id, year]);
        sendLetter(s, 'minor', { title: LW.title, text: pactScholarText(civCap(R, c.id), rows), data: { k: 'lore', civ: c.id, tech: rows[0][0] } });
        out.push([c.id, 'scholar', rows[0][0]]);
      } else {
        const book = newDoc(s, knows, h);
        if (!book) continue;
        sendLetter(s, 'choice', { title: LW.title, text: pactBookText('msText', civCap(R, c.id), book, LORE.msCoins),
          choices: LW.msChoices.slice(), deflt: 1, hours: 48, data: { k: 'lorems', civ: c.id, tech: null, book, n: LORE.msCoins } });
        out.push([c.id, 'ms', book]);
      }
      continue;
    }
    if (pact === 'alliance') {
      const last = L.last.find((r) => r[0] === c.id);
      if (last && last[1] >= year) continue;
      const id = scholarHalves(s, knows, hash32(seedOf(s), 'lore', 'scholar', c.id, year));
      if (!id) continue;
      if (last) last[1] = year; else L.last.push([c.id, year]);
      loreLetter(s, 'scholar', { civ: civCap(R, c.id), tech: techName2(id) }, { civ: c.id, tech: id });
      out.push([c.id, 'scholar', id]);
    } else {
      const cand = loreCandidates(s, knows);
      if (!cand.length) continue;
      const id = cand[hash32(seedOf(s), 'lore', 'ms', c.id, q) % cand.length];
      sendLetter(s, 'choice', { title: LW.title, text: fillText(LW.msText, { civ: civCap(R, c.id), tech: techName2(id), n: LORE.msCoins }),
        choices: LW.msChoices.slice(), deflt: 1, hours: 48, data: { k: 'lorems', civ: c.id, tech: id, n: LORE.msCoins } });
      out.push([c.id, 'ms', id]);
    }
  }
  return out;
}
/** Buy an offered manuscript (the letter's Buy). True when bought. */
export function buyManuscript(s, civ, tech, n = LORE.msCoins) {
  if (colonyCoins(s) < n) { loreLetter(s, 'msPoor', { n, tech: techName2(tech) }, { civ, tech }); return false; }
  if (!addManuscript(s, tech)) return false;
  takeStock(s, { k: 'coins' }, n);
  loreLetter(s, 'msBought', { tech: techName2(tech) }, { civ, tech });
  return true;
}
/** v0.9.9 SRC: buy the book a pact people offers. True when bought (it lies by the hold centre). */
export function buyPactBook(s, civ, book, n = LORE.msCoins) {
  if (colonyCoins(s) < n) { loreLetter(s, 'msPoor', { n, tech: book }, { civ }); return false; }
  const [x, y, z] = holdCentre(s);
  if (!layDoc(s, book, KSRC.doc.q.pact, x, y + 2, z | 0)) return false;
  takeStock(s, { k: 'coins' }, n);
  sendLetter(s, 'minor', { title: LW.title, text: pactBookText('msBought', '', book, n), data: { k: 'lore', civ } });
  return true;
}
onChoice('lorems', (s, l, choice) => { if (choice === 0 && l.data.book) buyPactBook(s, l.data.civ, l.data.book, l.data.n); else if (choice === 0) buyManuscript(s, l.data.civ, l.data.tech, l.data.n); });
/** The daily lore step (visitorsDay, where the pact record exists): kin lore daily; embassies and trade each season. */
export function loreDay(s) {
  setKinLore(s, kinKnows(s));
  if (dayOf(s.tick) % DAYS_PER_SEASON !== 0) return;
  const R = realmRec(s);
  embassySeason(s, R);
  loreSeason(s, R);
}
/** A world figure moves into the hold for good (C6.6 marriage, circles.js): figsInHold then counts them. */
export function figureJoined(s, figId) {
  const r = ensureVisits(s);
  r.joined = [...(Array.isArray(r.joined) ? r.joined : []), figId];
}

// ---- v0.9 VIS (visitors with stories): GUESTS2 hooks, bound by colony/guests.js installGuests2 ----------------------
// Each hook runs only while G2.on() (the flag) or on a guest carrying v.g2 (made only while it was on), so with the flag
// off nothing here changes play or the hash.
let G2 = null;
/** colony/guests.js binds { on, kinds, arrived, day, gone, huntDone } here. */
export function bindGuests2(h) { G2 = h && typeof h === 'object' ? h : null; }
const g2On = () => !!G2 && G2.on();
/** A guest kind row by id (visitor kinds, civ kinds and GUESTS2 kinds). */
export const guestKindRow = (id) => kindAny(id);
export { historyOf as visitorHistory };
