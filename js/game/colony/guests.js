// v0.9 VIS: visitors with stories (owner VIS). Every rule runs only while GUESTS2 is on (js/game/core/flags.js; tests and
// the debug URL ?guests2=1 force it with setGuests2). With it off no hook does anything and no record is made, so every
// hold plays and hashes as before. Data: js/data/guests.js (GUESTS2 balance, GUEST_KINDS, GUEST_ACTS, words).
//
// Guests come exactly as the arrivals design sends them (threat/arrivals.js planGuests: parties down the roads from the
// known, friendly sites while the hold keeps an open tavern; visitors.js arriveGuests takes them in). This module hooks in
// through visitors.js bindGuests2 and perform.js bindGuestStage:
//   - kinds: GUEST_KINDS join the road's kinds at their told tier; a pilgrim only with a shrine or temple (scholars keep
//     the library rule of TIERS[2].library);
//   - arrival: the guest asks in a short letter (k 'gst2stay') to stay the season; Let them stay (also the default after
//     GUESTS2.askHours) sets the stay to GUESTS2.stayDays from that day; Send them on and they go home by the road;
//   - while they stay (the daily step, visitors.js guestsDay) by GUEST_ACTS: performers give the tavern one performance a
//     day (perform.js performByGuest: the audience's thoughts by skill, instrument and room); a scholar writes a book on
//     bookDay that is shelved in the library and gives GUESTS2.bookLore to research; an adventurer asks after the beasts
//     of the country on beastDay and, when a living beast is known within reach, asks to go after it (the tavern's hunt
//     request: visitors.js askRequest / startHunt); a pilgrim prays at the shrine on prayDay; merchants' kin speak for
//     their kin's trade on kinDay (goodwill); rarely (troublePermille a day) a guest makes trouble: a loud night (a sour
//     thought for those in the room) or a theft from the stores, caught by the Warden while the laws are on;
//   - the season's end: with petitionPct (and room under the population cap) they ask to join (k 'gst2pet'; Welcome them:
//     visitors.js guestJoins, with a Chronicle line); else they go home (visitors.js guestLeaves writes the Chronicle line);
//   - story: a short life story set at arrival from the world's history: their home site and civ, the figure's own deeds
//     from the realm's event log (a world figure), else a tale of their civ (visitors.js taleOf), and a line for their kind.
// Saved state (plain JSON, lazily created):
//   v.g2 on a tavern guest (s.colony.visitors): { st: 'ask'|'stay'|'pet', l: letterId, from: day, home, story, did: [Did],
//        pd: last performance day, mv: 1 once a performance moved the room }
//   s.colony.guests2 = { v: 1, n: guests who came, past: [{ id, name, kind, home, story, did, out, from, to }] } (pastCap)
//   Did = [code, day, a?, b?] (codes: GUEST_WORDS.did keys).
// Determinism: hash32(seed, 'gst2', ...) only; no stream draw (the colonist was drawn by arriveGuests).

import { GUESTS2 as GUESTS2_ON } from '../core/flags.js';
import { hash32 } from '../core/rand.js';
import { dayOf, hourOf } from '../core/time.js';
import { W, PLANE, idx } from '../core/grid.js';
import { def } from './defs.js';
import { addChron } from './chronicle.js';
import { sendLetter, onChoice, fillText } from '../threat/letters.js';
import { addThought } from '../people/mood.js';
import { spawn, consume, forEachItem } from '../work/items.js';
import { realmRec, factionOfCiv, addGoodwill } from './factions.js';
import { addLore } from './research.js';
import { lawsOn, wardenOf } from './justice.js';
import { locById } from './tavern.js';
import { performByGuest, bindGuestStage } from '../people/perform.js';
import { bindGuests2, visitorById, hallsOf, taleOf, huntedBeast, askRequest, guestLeaves, guestJoins, roomForOne, guestKindRow, visitorHistory } from './visitors.js';
import { GUESTS2, GUEST_KINDS, GUEST_ACTS, GUEST_FORMS, GUEST_WORDS as GW } from '../../data/guests.js';
import { REQUESTS, TIERS } from '../../data/tavern.js';
import { packOf } from '../world/weather.js';                       // v0.9.3 ship glue: snowed in
import { bindFestGuests } from './festivals.js';                    // v0.9.3 ship glue: the harvest festivals
import { WORDS } from '../../data/visitors.js';
import { civText, yearText, eventsOf, eventText, worldKey, SITE_WORDS } from '../../data/text/realm.js';
import { srcOn, scholarDoc, guestLine } from './knowsources.js';   // v0.9.9 SRC
import { discoveredByScholar } from './verbs/discovery.js';   // v0.9.9 SRC

let FORCE = null;
/** Is GUESTS2 on (the flag, or a test or debug override)? */
export const guests2On = () => (FORCE === null ? GUESTS2_ON : FORCE);
/** Tests and ?guests2=1: force on (true) or off (false); null follows the flag. */
export function setGuests2(on) { FORCE = on === null || on === undefined ? null : !!on; }
if (typeof location !== 'undefined' && location && location.search) {
  try { const q = new URLSearchParams(location.search); if (q.get('guests2') === '1') setGuests2(true); } catch (_) { /* no URL */ }
}

const seedOf = (s) => (s.seed >>> 0) || 1;
const kindName = (v) => (guestKindRow(v.kind) || {}).name || v.kind;
const tileOf = (v) => [v % W, ((v % PLANE) / W) | 0, (v / PLANE) | 0];
const cap1 = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// ---- the record ------------------------------------------------------------------------------------------------
/** The record, or null (never created by a read). */
export const guestsRec = (s) => (s && s.colony && s.colony.guests2) || null;
function ensureRec(s) {
  if (!s.colony.guests2 || typeof s.colony.guests2 !== 'object') s.colony.guests2 = { v: 1, n: 0, past: [] };
  return s.colony.guests2;
}
function did(v, code, day, a, b) {
  const g = v.g2;
  if (!g) return;
  const row = [code, day];
  if (a !== undefined) row.push(a);
  if (b !== undefined) row.push(b);
  g.did.push(row);
  if (g.did.length > GUESTS2.didCap) g.did.splice(0, g.did.length - GUESTS2.didCap);
}

// ---- kinds -----------------------------------------------------------------------------------------------------
/** Is there a shrine or temple in the hold (a temple hall, or any finished faith structure)? */
export function hasShrine(s) {
  if (hallsOf(s).some((h) => h.id === 'temple')) return true;
  for (const b of s.bld) { if (!b || b.st !== 'done') continue; const d = def('structure', b.def); if (d && (d.tags || []).includes('faith')) return true; }
  return false;
}
/** The GUEST_KINDS a party of told tier `tier` may bring (pure). */
export function extraKinds(s, tier) {
  const lib = hallsOf(s).some((h) => h.id === 'library');
  let shrine = null;
  const out = [];
  for (const k of GUEST_KINDS) {
    if ((tier | 0) < k.tier) continue;
    if (k.needs === 'library' && !lib) continue;
    if (k.needs === 'shrine') { if (shrine === null) shrine = hasShrine(s); if (!shrine) continue; }
    out.push(k);
  }
  return out;
}

// ---- the story -------------------------------------------------------------------------------------------------
/** Where a guest comes from (a site name, a faction's name, or the far roads). */
export function homeOf(s, v, R = realmRec(s)) {
  if (R && Number.isInteger(v.site) && R.tables.sites && R.tables.sites[v.site]) return R.tables.sites[v.site].name || GW.noHome;
  if (typeof v.civ === 'string') { const f = def('faction', v.civ); if (f && f.name) return f.name; }
  return GW.noHome;
}
/** The short life story of a guest (pure in s and the realm): 2-4 sentences. */
export function storyOf(s, v, R = realmRec(s)) {
  const parts = [], h = hash32(seedOf(s), 'gst2', 'story', v.id);
  const site = R && Number.isInteger(v.site) && R.tables.sites ? R.tables.sites[v.site] : null;
  if (site) {
    const c = R.tables.civs[Number.isInteger(site.civ) ? site.civ : v.civ];
    parts.push(c ? fillText(GW.born, { home: site.name, site: SITE_WORDS[site.kind] || 'place', civ: civText(c) }) : fillText(GW.bornPlain, { home: site.name }));
  } else parts.push(visitorHistory(s, v));
  let lines = 0;
  if (R && Number.isInteger(v.fig)) {
    try {
      const ev = eventsOf(R, worldKey('fig', v.fig)) || [];
      const seen = new Set();
      for (let k = ev.length - 1; k >= 0 && lines < 2; k--) {
        const e = eventText(R, ev[k]);
        if (!e || !e.text || seen.has(e.type)) continue;          // one deed of each kind
        seen.add(e.type);
        parts.splice(1, 0, `${yearText(e.year)}: ${e.text}`); lines++;
      }
    } catch (_) { lines = 0; }
  }
  if (R && !lines && Number.isInteger(v.civ)) {
    const t = taleOf(s, R, v.civ, h);
    if (t) parts.push(fillText(GW.tale, { tale: t.title, year: yearText(t.year) }));
  }
  parts.push(GW.kinds[GUEST_ACTS[v.kind] || 'none']);
  return parts.join(' ');
}
/** What a guest did, as one plain clause list ('gave 3 performances ..., wrote ...'). */
export function didText(list) {
  const out = [];
  for (const d of list || []) {
    const tpl = GW.did[d[0]];
    if (!tpl) continue;
    const vars = d[0] === 'perf' ? { n: d[2], q: d[3] } : d[0] === 'theft' ? { n: d[2] } : d[0] === 'book' ? { book: d[2] } : d[0] === 'fest' ? { fest: d[2] || 'a festival' } : { beast: d[2] || 'a beast' };
    out.push(fillText(tpl, vars));
  }
  if (!out.length) return GW.did.none;
  return out.length === 1 ? out[0] : out.slice(0, -1).join(', ') + ' and ' + out[out.length - 1];
}

// ---- arrival and the stay letter ----------------------------------------------------------------------------------
/** A guest has come in (visitors.js arriveGuests): their story and the stay letter. */
export function guestArrived(s, v, loc) {
  const R = realmRec(s), rec = ensureRec(s);
  rec.n++;
  v.req = -2;                                            // GUESTS2 guests ask through their own letters
  v.g2 = { st: 'ask', l: -1, from: dayOf(s.tick), home: homeOf(s, v, R), story: storyOf(s, v, R), did: [], pd: -1 };
  if (!s.st) { v.g2.st = 'stay'; v.leave = v.g2.from + GUESTS2.stayDays; return; }
  const l = sendLetter(s, 'choice', { title: GW.askTitle, text: fillText(GW.askText, { name: v.name, kind: kindName(v), home: v.g2.home, tavern: loc ? loc.name : 'the tavern', story: v.g2.story }),
    choices: GW.askChoices.slice(), deflt: GUESTS2.askDefault, hours: GUESTS2.askHours, data: { k: 'gst2stay', visitorId: v.id } });
  v.g2.l = l.id;
}
/** The answer to the stay letter. True when they stay. */
export function answerStay(s, visitorId, yes) {
  const v = visitorById(s, visitorId);
  if (!v || !v.g2 || v.g2.st !== 'ask') return false;
  v.g2.l = -1;
  if (!yes) { addChron(s, 'visitor', 'gst2_chron_refused', { name: v.name, kind: kindName(v), home: v.g2.home }); guestLeaves(s, v); return false; }
  const day = dayOf(s.tick);
  v.g2.st = 'stay'; v.g2.from = day; v.leave = day + GUESTS2.stayDays;
  addChron(s, 'visitor', 'gst2_chron_stay', { name: v.name, kind: kindName(v), home: v.g2.home });
  return true;
}
onChoice('gst2stay', (s, l, choice) => { answerStay(s, l.data.visitorId, choice === 0); });
/** The answer to the petition. True when they joined. */
export function answerPetition2(s, visitorId, yes) {
  const v = visitorById(s, visitorId);
  if (!v || !v.g2 || v.g2.st !== 'pet') return false;
  v.g2.l = -1; v.g2.st = 'stay';
  if (yes) {
    const name = v.name, kind = kindName(v), home = v.g2.home;
    const c = guestJoins(s, v);
    if (c) { addChron(s, 'people', 'gst2_chron_joined', { name, kind, home }); return true; }
  }
  guestLeaves(s, v);
  return false;
}
onChoice('gst2pet', (s, l, choice) => { answerPetition2(s, l.data.visitorId, choice === 0); });

/** A guest is gone from the tavern (visitors.js: left, joined or off on a hunt): remember them in the Guests list. */
export function guestGone(s, v, how, beast = null) {
  if (!v.g2) return;
  const rec = ensureRec(s), day = dayOf(s.tick);
  if (how === 'hunt') did(v, 'hunt', day, beast ? beast.name : '');
  const out = how === 'left' ? (v.g2.st === 'ask' ? 'refused' : 'left') : how;
  rec.past.push({ id: v.id, name: v.name, kind: v.kind, home: v.g2.home, story: v.g2.story, did: v.g2.did.slice(), out, from: v.day, to: day });
  if (rec.past.length > GUESTS2.pastCap) rec.past.splice(0, rec.past.length - GUESTS2.pastCap);
}
/** A hunter's hunt came to its end (visitors.js huntsDay). */
export function huntDone(s, visitorId, slain, beastName) {
  const rec = guestsRec(s);
  if (!rec) return;
  const p = rec.past.find((x) => x.id === visitorId);
  if (!p) return;
  p.did.push([slain ? 'slain' : 'failed', dayOf(s.tick), beastName]);
  if (slain) p.out = 'slain';
}

// ---- what they do ------------------------------------------------------------------------------------------------
function writeGuestBook(s, v, day) {
  const lib = hallsOf(s).find((h) => h.id === 'library');
  if (!lib) return false;
  const R = realmRec(s), t = R && Number.isInteger(v.civ) ? taleOf(s, R, v.civ, hash32(seedOf(s), 'gst2', 'book', v.id)) : null;
  const doc = scholarDoc(s, v);   // v0.9.9 SRC: under KNOW2 a scholar writes of what they know
  const name = doc || (t ? `A History of ${cap1(t.title)}` : fillText(WORDS.bookName, { who: v.name }));
  const [x, y, z] = tileOf(lib.first);
  if (def('item', 'book')) spawn(s, 'book', null, 2, 1, x, y, { z, name });
  if (s.colony.visitRec) s.colony.visitRec.books = (s.colony.visitRec.books | 0) + 1;
  addChron(s, 'visitor', 'chron_book', { name: v.name, book: name });
  if (srcOn()) { if (v.kind === 'scholar') discoveredByScholar(s); }   // v0.9.9 SRC: the scholar's lesson, a way of its own (Medicine II, Waterworks)
  else if (s.colony.research) addLore(s, GUESTS2.bookLore);
  const room = s.rt.room[lib.first] | 0;
  if (room) for (const c of s.col) if (c && !c.hp.dead && s.rt.room[idx(Math.min(W - 1, Math.max(0, Math.floor(c.x / 32))), Math.floor(c.y / 32), c.z | 0)] === room) addThought(s, c, 'gst2_new_book');
  v.g2.book = 1;
  did(v, 'book', day, name);
  return true;
}
function askBeasts(s, v, loc, day) {
  const R = realmRec(s), hb = R ? huntedBeast(s, R) : null;
  const vars = { name: v.name, kind: kindName(v), tavern: loc.name, beast: hb ? hb.beast.name : '', days: hb ? hb.days : 0 };
  sendLetter(s, 'minor', { title: GW.beastTitle, text: fillText(hb ? GW.beastText : GW.beastNone, vars), data: { k: 'visitor', visitorId: v.id } });
  did(v, 'beasts', day, hb ? hb.beast.name : '');
  v.g2.ab = 1;
  if (hb) { const row = REQUESTS.find((r) => r.effect === 'hunt'); if (row) askRequest(s, v, row); }
}
function pray(s, v, day) {
  if (!hasShrine(s)) return;
  did(v, 'pray', day);
  addChron(s, 'visitor', 'gst2_chron_pray', { name: v.name });
}
function speakForKin(s, v, day) {
  did(v, 'kin', day);
  if (Number.isInteger(v.civ) && s.realm) { try { addGoodwill(s, factionOfCiv(s, v.civ), GUESTS2.kinGoodwill); } catch (_) { /* no faction row */ } }
  else if (typeof v.civ === 'string' && def('faction', v.civ)) { try { addGoodwill(s, v.civ, GUESTS2.kinGoodwill); } catch (_) { /* no faction row */ } }
}
function storeCoins(s) { let n = 0; forEachItem(s, (it) => { if (it.k === 'coins' && !it.f) n += it.n; }); return n; }
function takeCoins(s, n) {
  const ids = [];
  forEachItem(s, (it) => { if (it.k === 'coins' && !it.f) ids.push(it.id); });
  ids.sort((a, b) => a - b);
  let left = n;
  for (const id of ids) { if (left <= 0) break; left -= consume(s, id, left); }
}
/** A guest makes trouble (sim; tests call it). Returns true when the guest is gone. */
export function makeTrouble(s, v, loc, day = dayOf(s.tick)) {
  const h = hash32(seedOf(s), 'gst2', 'what', v.id, day), [lo, hi] = GUESTS2.theftCoins;
  const n = lo + ((h >>> 4) % (hi - lo + 1));
  const vars = { name: v.name, kind: kindName(v), tavern: loc ? loc.name : 'the tavern', n };
  if (h % 2 === 0 && storeCoins(s) >= n) {
    const w = wardenOf(s);
    if (lawsOn(s) && w) sendLetter(s, 'minor', { title: GW.troubleTitle, text: fillText(GW.theftCaught, { ...vars, warden: w.name }), data: { k: 'visitor', visitorId: v.id } });
    else { takeCoins(s, n); sendLetter(s, 'minor', { title: GW.troubleTitle, text: fillText(GW.theftGone, vars), data: { k: 'visitor', visitorId: v.id } }); }
    did(v, 'theft', day, n);
    addChron(s, 'visitor', 'gst2_chron_trouble', { name: v.name, kind: kindName(v) });
    guestLeaves(s, v, false);
    return true;
  }
  sendLetter(s, 'minor', { title: GW.troubleTitle, text: fillText(GW.rowdy, vars), data: { k: 'visitor', visitorId: v.id } });
  const room = loc ? s.rt.room[loc.at] | 0 : 0;
  if (room) for (const c of s.col) if (c && !c.hp.dead && s.rt.room[idx(Math.min(W - 1, Math.max(0, Math.floor(c.x / 32))), Math.floor(c.y / 32), c.z | 0)] === room) addThought(s, c, 'gst2_rowdy');
  did(v, 'rowdy', day);
  return false;
}
function askToJoin(s, v, loc) {
  v.g2.st = 'pet';
  if (!s.st) return;
  const l = sendLetter(s, 'choice', { title: GW.petTitle, text: fillText(GW.petText, { name: v.name, kind: kindName(v), tavern: loc ? loc.name : 'the tavern', did: didText(v.g2.did) }) + guestLine(s, v, v.g2.home),   // v0.9.9 SRC: what they would bring
    choices: GW.petChoices.slice(), deflt: 1, hours: GUESTS2.petitionHours, data: { k: 'gst2pet', visitorId: v.id } });
  v.g2.l = l.id;
}
/** Will this guest ask to join at the season's end (from the seed and their id)? */
export const petitionRoll2 = (s, v) => hash32(seedOf(s), 'gst2', 'pet', v.id) % 100 < GUESTS2.petitionPct;
/**
 * The guest's day (visitors.js guestsDay, after pay and tales). True: the tavern's own request and leaving rules are
 * skipped for this guest today (GUESTS2 decides them).
 */
export function guestDay(s, v, loc, day = dayOf(s.tick)) {
  const g = v.g2;
  if (!g) return false;
  if (g.st !== 'stay') return true;                     // a letter is waiting
  const d = day - g.from, act = GUEST_ACTS[v.kind] || null;
  if (act === 'book' && !g.book && d >= GUESTS2.bookDay) writeGuestBook(s, v, day);
  else if (act === 'beasts' && !g.ab && d >= GUESTS2.beastDay && v.req < 0) askBeasts(s, v, loc, day);
  else if (act === 'pray' && !g.pr && d >= GUESTS2.prayDay) { g.pr = 1; pray(s, v, day); }
  else if (act === 'kin' && !g.kn && d >= GUESTS2.kinDay) { g.kn = 1; speakForKin(s, v, day); }
  if (!visitorById(s, v.id)) return true;              // gone on a hunt (the request answered at once)
  if (d > 0 && hash32(seedOf(s), 'gst2', 'trouble', v.id, day) % 1000 < GUESTS2.troublePermille && makeTrouble(s, v, loc, day)) return true;
  // v0.9.3 ship glue: deep snow on the roads (SEASONS2) keeps a guest through the turn of the season, a day at a time
  if (day >= v.leave && v.req < 0 && (g.sn | 0) < GUESTS2.snowMaxDays && packOf(s) >= GUESTS2.snowPack) {
    if (!g.sn) did(v, 'snow', day);
    g.sn = (g.sn | 0) + 1; v.leave = day + 1;
    return true;
  }
  if (day >= v.leave && v.req < 0) {
    if (petitionRoll2(s, v) && roomForOne(s)) askToJoin(s, v, loc);
    else guestLeaves(s, v);
  }
  return true;
}

// ---- the stage: one guest performance an hour when no colonist performs ----------------------------------------------
/** perform.js: the hour's guest performance at a location, or null. */
export function guestStage(s, loc, scene) {
  if (!guests2On() || !scene) return null;
  const day = dayOf(s.tick), hour = hourOf(s.tick);
  const cand = scene.guests.filter((v) => v.g2 && v.g2.st === 'stay' && GUEST_FORMS[v.kind] && v.g2.pd !== day);
  if (!cand.length) return null;
  const v = cand[hash32(seedOf(s), 'gst2', 'stage', loc.id, day, hour) % cand.length];
  const r = performByGuest(s, loc, scene, v, GUEST_FORMS[v.kind], GUESTS2.movingAt);
  if (!r) return null;
  v.g2.pd = day;
  const p = v.g2.did.find((x) => x[0] === 'perf');
  if (p) { p[2]++; p[3] = Math.max(p[3], r.q); } else did(v, 'perf', day, 1, r.q);
  if (r.q >= GUESTS2.movingAt && !v.g2.mv) { v.g2.mv = 1; addChron(s, 'tavern', 'gst2_chron_perf', { name: v.name, kind: kindName(v) }); }
  return r;
}

// ---- the Guests list (pure) --------------------------------------------------------------------------------------
const OUT_KEYS = Object.freeze({ left: 'left', refused: 'refused', joined: 'joined', hunt: 'hunt', slain: 'slain' });
/** What the Guests list shows: { now: [Row], past: [Row] } (newest first). Row: { id, name, kind, prop kind id, home, story, did, days, st, out }. */
export function guestsView(s) {
  const day = dayOf(s.tick), now = [], past = [];
  for (const v of (s.colony && s.colony.visitors) || []) {
    if (!v.g2) continue;
    now.push({ id: v.id, kindId: v.kind, name: v.name, kind: kindName(v), home: v.g2.home, story: v.g2.story, did: didText(v.g2.did), days: day - v.day, st: v.g2.st, left: Math.max(0, v.leave - day) });
  }
  const rec = guestsRec(s);
  if (rec) for (let k = rec.past.length - 1; k >= 0; k--) {
    const p = rec.past[k];
    past.push({ id: p.id, kindId: p.kind, name: p.name, kind: (guestKindRow(p.kind) || {}).name || p.kind, home: p.home, story: p.story, did: didText(p.did), days: p.to - p.from, out: OUT_KEYS[p.out] || 'left' });
  }
  return { now, past, came: rec ? rec.n : 0 };
}

// ---- install -----------------------------------------------------------------------------------------------------
/** Bind the hooks (colony/index.js, beside installTavern). Each hook checks guests2On, so binding changes nothing off. */
export function installGuests2() {
  bindGuests2({
    on: guests2On,
    kinds: (s, R, party) => extraKinds(s, Math.max(0, Math.min(TIERS.length - 1, party.tier | 0))),
    arrived: guestArrived,
    day: guestDay,
    gone: guestGone,
    huntDone,
  });
  bindGuestStage(guestStage);
  bindFestGuests(festGuests);
}

// ---- v0.9.3 ship glue: staying guests join the harvest festivals (festivals.js HARVEST_FESTS) -------------------------
/** festivals.js: the staying guests who join festival `f` now (id order), noting it in what they did. [] when off. */
export function festGuests(s, f, note = false) {
  if (!guests2On()) return [];
  const out = ((s.colony && s.colony.visitors) || []).filter((v) => v && v.g2 && v.g2.st === 'stay').sort((a, b) => a.id - b.id);
  if (note) for (const v of out) { did(v, 'fest', dayOf(s.tick), f.name || f.id); }
  return out;
}
