// Performances and composing (docs/TAVERN.md 2.4, 2.11, 4.2; step T.3). Owner F. Data: js/data/tavern.js (TAV.perform,
// TAV.compose, FORMS, ANY_INSTRUMENT, INE, DATA.thought). Named works live in K js/game/colony/works.js.
//
// A performance is one game hour at an open tavern location (performSystem: once an hour, one roll per open location):
//   - the room is the one covering the location's anchor (s.rt.room[loc.at]); a closed location or a broken room
//     holds none;
//   - a performer is a colonist in the location's `perf` post who stands in the room (picked by hash when several);
//     listeners are the other colonists in the room (the performer and the playing musician excluded) and the guests
//     bound to the location (v.loc === loc.id, or a legacy hall guest whose v.at is the anchor). Fewer than
//     TAV.perform.minListeners: no performance;
//   - the piece is one of the hold's works (by hash) or an improvisation; a dance needs a second performer in the room
//     playing (the musician) and a dance floor in the room, or it is not chosen;
//   - quality (perfQuality) = skill x 6 (Art; for a dance Art + grace - 3) + instrument (0-20: quality index x 4)
//     + work quality / 4 + room tier x 2 - 15 when Drunk - 30 for a song with no instrument of its kind on a stand
//     (a fiddle or lap harp plays any song), within +-8 by hash32(seed, 'tav', loc, day, hour); 0-100;
//   - effect: each colonist listener takes the form's thought ("A wretched performance" below PERF.wretchedBelow),
//     and "Heard our own song" for a hold work; a guest hears the work (v.heard) and stays +1 day the first time
//     they hear a work at q >= TAV.perform.stayAtQ; the performer takes "Performed well" (q >= PERF.wellAt) or
//     "Botched it" (below wretchedBelow) and Art practice; the composer, if another living colonist, takes "My work
//     was performed"; the work gains fame (works.js onPerformed). A bound hook (bindPerformHook) hears every result:
//     K's tavern.js adds renown from it.
// Instruments: stacks of INSTRUMENT_KINDS lying on the room's tiles, at most one per music stand in the room, best
// quality first. Composing: a colonist with Art >= TAV.compose.minArt works TAV.compose.workH hours at a music stand
// (composeJob, toil 'compose'); the end writes a named work (works.js composeWork).
// Determinism: rolls are hash32(seed, 'tav', ...) only. Nothing runs without a tavern record (s.colony.tav), so holds
// with none keep their hashes.

import { hash32 } from '../core/rand.js';
import { ATTR_IDS } from '../core/schema.js';
import { TICKS_PER_HOUR, hourOf, dayOf } from '../core/time.js';
import { TAV, FORMS, ANY_INSTRUMENT } from '../../data/tavern.js';
import { INSTRUMENT_KINDS } from '../../data/items.js';
import { roomInfo, roomTiles, roomContents } from '../world/rooms.js';
import { stacksOn } from '../work/items.js';
import { colTile, colTileXY } from '../work/reserve.js';
import { standSpot } from '../work/windex.js';
import { footprint } from '../work/construct.js';
import { RUN, NEXT, T, makeJob, registerToil, keyBld } from '../work/jobs.js';
import { level, awardXp } from './skills.js';
import { addThought } from './mood.js';
import { isDrunk } from './drink.js';
import { workById, worksOf, onPerformed, composeWork } from '../colony/works.js';
import { fromPlain } from '../core/schema.js';   // v0.9 VIS: a guest performer's colonist row

const P = TAV.perform;
/** Bands (F's choice; whole quality points). */
export const PERF = Object.freeze({ wretchedBelow: 25, wellAt: 50, heardMax: 8, instPerQ: 4 });
const FORM = Object.fromEntries(FORMS.map((f) => [f.id, f]));
const GRACE = ATTR_IDS.indexOf('grace');
const seedOf = (s) => (s.seed >>> 0);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const alive = (c) => c && !(c.hp && c.hp.dead);

/** The performing skill of a colonist for a form: Art, and for a dance Art + grace - 3 (0-20). */
export function perfSkill(col, form) {
  const art = level(col, 'art');
  const f = FORM[form];
  if (!f || !f.attr || GRACE < 0 || !col.at) return clamp(art, 0, 20);
  return clamp(art + (col.at[GRACE] | 0) - 3, 0, 20);
}
/** An instrument stack's score (0-20) from its quality index (0-5). */
export const instScore = (q) => clamp((q | 0) * PERF.instPerQ, 0, P.instMax);
/** True when an instrument of `kind` can play a song composed for `want` (null: any song). */
export const playsFor = (kind, want) => ANY_INSTRUMENT.includes(kind) || !want || kind === want;

/**
 * Quality 0-100 of a performance (pure). inp: { skill 0-20, instQ 0-20 (the instrument's score), workQ 0-100,
 * roomTier 0-5, drunk, noInst (a song with no instrument of its kind) }; h: the roll's hash.
 */
export function perfQuality(inp, h) {
  let v = (inp.skill | 0) * P.skillMul + clamp(inp.instQ | 0, 0, P.instMax) + Math.floor((inp.workQ | 0) / P.workQDiv)
    + (inp.roomTier | 0) * P.roomTierMul;
  if (inp.drunk) v += P.drunk;
  if (inp.noInst) v += P.noInst;
  v += ((h >>> 0) % (2 * P.jitter + 1)) - P.jitter;
  return clamp(v, 0, 100);
}

// ---- locations ------------------------------------------------------------------------------------------------
const HOURS_KEYS = TAV.rules.hours;
/** The open hours [from, to] of a location (rules[4]: 'evening' | 'allday', or its index). */
export function hoursOf(loc) {
  const r = loc && loc.rules ? loc.rules[4] : null;
  const key = typeof r === 'number' ? HOURS_KEYS[r] : r;
  return TAV.hours[key] || TAV.hours.evening;
}
export function openNow(loc, hour) {
  if (!loc || loc.closed) return false;
  const [a, b] = hoursOf(loc);
  return hour >= a && hour <= b;
}
/** Colonists may come in (rules[0] 'guests' keeps them out). */
export const openToColonists = (loc) => !(loc && loc.rules && (loc.rules[0] === 'guests' || loc.rules[0] === 2));
/** Locations a colonist could go and listen at now: open, with a performer posted. Pure. */
export function listenLocs(s, hour = hourOf(s.tick)) {
  const tav = s.colony && s.colony.tav;
  if (!tav || !tav.locs || !tav.locs.length) return [];
  return tav.locs.filter((l) => openNow(l, hour) && openToColonists(l) && l.perf && l.perf.length && s.rt.room[l.at] > 0);
}

/**
 * What a location's room holds now: { room, tier, present: [col], performers: [col], guests: [v], insts: [{ k, q }],
 * stands, stage, floor }, or null (closed, or no room over the anchor).
 */
export function sceneOf(s, loc) {
  if (!loc || loc.closed) return null;
  const room = s.rt.room[loc.at] | 0;
  if (!room) return null;
  const info = roomInfo(s, room);
  if (!info) return null;
  const present = [];
  for (const c of s.col) if (alive(c) && s.rt.room[colTile(c)] === room) present.push(c);
  const posted = new Set(loc.perf || []);
  const performers = present.filter((c) => posted.has(c.id));
  const guests = ((s.colony && s.colony.visitors) || []).filter((v) => v.loc === loc.id || (v.loc === undefined && v.at === loc.at));
  let stands = 0, stage = false, floor = false;
  for (const b of roomContents(s, room)) { if (b.def === 'musicstand') stands++; else if (b.def === 'stage') stage = true; else if (b.def === 'dancefloor') floor = true; }
  const insts = [];
  const tiles = roomTiles(s, room);
  for (const i of tiles) {
    if (!floor && s.L.zone && s.L.zone[i] && zoneType(s, s.L.zone[i]) === 'dancefloor') floor = true;
    if (!stands) continue;
    for (const id of stacksOn(s, i)) { const it = s.items[id]; if (it && INSTRUMENT_KINDS.includes(it.k)) insts.push({ k: it.k, q: it.q | 0, id }); }
  }
  insts.sort((a, b) => b.q - a.q || a.id - b.id);
  insts.length = Math.min(insts.length, stands);
  return { room, tier: info.tierIdx | 0, present, performers, guests, insts, stands, stage, floor };
}
function zoneType(s, zid) { for (const z of s.zones) if (z && z.id === zid) return z.type; return null; }

/** The best instrument of the scene for a piece of form `form` composed for `want`: { k, q } or null. */
export function instFor(scene, form, want) {
  if (form !== 'song' && form !== 'dance') return null;
  for (const it of scene.insts) if (form === 'dance' || playsFor(it.k, want)) return it;
  return null;
}

/**
 * The piece a performer plays: { form, work } (work null: improvised). A dance is chosen only with a musician and a
 * floor. h: a hash.
 */
export function pickPiece(s, scene, performer, h) {
  const canDance = scene.floor && scene.performers.some((c) => c !== performer);
  const works = worksOf(s).filter((w) => w.form !== 'dance' || canDance);
  if (works.length && (h & 3) !== 0) return { form: works[(h >>> 2) % works.length].form, work: works[(h >>> 2) % works.length] };
  const forms = FORMS.map((f) => f.id).filter((f) => f !== 'dance' || canDance);
  return { form: forms[(h >>> 8) % forms.length], work: null };
}

let performHook = null;
/** K's tavern.js binds fn(s, loc, result) to hear every performance (renown). */
export function bindPerformHook(fn) { performHook = fn; }

/**
 * Hold the hour's performance in a scene (sceneOf, or a test's own). Returns the result
 * { loc, by, musician, form, work, q, listeners, guests } or null (no performer, or too few listeners).
 */
export function performScene(s, loc, scene) {
  if (!scene || !scene.performers.length) return null;
  const day = dayOf(s.tick), hour = hourOf(s.tick);
  const h = hash32(seedOf(s), 'tav', loc.id, day, hour);
  const performer = scene.performers[h % scene.performers.length];
  const piece = pickPiece(s, scene, performer, h >>> 3);
  const musician = piece.form === 'dance' ? scene.performers.find((c) => c !== performer) || null : null;
  const cols = scene.present.filter((c) => c !== performer && c !== musician);
  const listeners = cols.length + scene.guests.length;
  if (listeners < P.minListeners) return null;
  const want = piece.work ? piece.work.inst : null;
  const inst = instFor(scene, piece.form, want);
  const q = perfQuality({
    skill: perfSkill(performer, piece.form), instQ: inst ? instScore(inst.q) : 0, workQ: piece.work ? piece.work.q : 0,
    roomTier: scene.tier, drunk: isDrunk(s, performer), noInst: piece.form === 'song' && !inst,
  }, hash32(seedOf(s), 'tav', 'q', loc.id, day, hour));
  const band = q < PERF.wretchedBelow ? 'tav_wretched' : FORM[piece.form].thought;
  for (const c of cols) {
    addThought(s, c, band);
    if (piece.work && q >= PERF.wretchedBelow) addThought(s, c, 'tav_own_song');
  }
  for (const v of scene.guests) {
    if (!piece.work) continue;
    if (!Array.isArray(v.heard)) v.heard = [];
    if (v.heard.includes(piece.work.id) || v.heard.length >= PERF.heardMax) continue;
    v.heard.push(piece.work.id);
    if (q >= P.stayAtQ && typeof v.leave === 'number') v.leave += 1;
  }
  if (q >= PERF.wellAt) addThought(s, performer, 'tav_performed');
  else if (q < PERF.wretchedBelow) addThought(s, performer, 'tav_botched');
  awardXp(s, performer, 'art', TICKS_PER_HOUR);
  if (piece.work) {
    const by = piece.work.by;
    if (by !== performer.id) { const comp = s.col.find((c) => c && c.id === by); if (alive(comp)) addThought(s, comp, 'tav_work_heard'); }
    onPerformed(s, piece.work.id, q, listeners);
  }
  const res = { loc: loc.id, by: performer.id, musician: musician ? musician.id : null, form: piece.form, work: piece.work ? piece.work.id : null, q, listeners, guests: scene.guests.length };
  if (performHook) performHook(s, loc, res);
  return res;
}
/** The hour's performance at a location (sim). */
export const performHour = (s, loc) => performScene(s, loc, sceneOf(s, loc));

/** The hourly system ('colony' slot): one roll per open location. Returns the results (tests read them). */
export function performSystem(s) {
  if (s.tick % TICKS_PER_HOUR !== 0) return null;
  const tav = s.colony && s.colony.tav;
  if (!tav || !tav.locs || !tav.locs.length) return null;
  const hour = hourOf(s.tick), out = [];
  for (const loc of tav.locs) if (openNow(loc, hour)) {
    const sc = sceneOf(s, loc);
    let r = performScene(s, loc, sc);
    if (!r && guestStage) r = guestStage(s, loc, sc);                    // v0.9 VIS: a guest performs when no colonist does
    if (r) out.push(r);
  }
  return out;
}

// ---- jobs: performing (the Perform work type) and composing (the Compose job) -----------------------------------
function spotIn(s, col, room, salt) {
  const tiles = roomTiles(s, room);
  if (!tiles.length) return -1;
  for (let k = 0; k < 12; k++) {
    const i = tiles[hash32(seedOf(s), 'tav', 'spot', col.id, salt, k) % tiles.length];
    if (s.rt.occ[i] < 0) return i;
  }
  return -1;
}
/** The performer's job for the hour: stand by the stage (or anywhere free in the room) for an hour. Null: no room. */
export function performJob(s, col, loc) {
  const room = loc && !loc.closed ? s.rt.room[loc.at] | 0 : 0;
  if (!room) return null;
  let i = -1;
  const stage = roomContents(s, room).find((b) => b.def === 'stage');
  if (stage) { const st = standSpot(s, col, footprint(s, stage)); i = st.i; }
  if (i < 0) i = spotIn(s, col, room, dayOf(s.tick));
  if (i < 0) return null;
  return makeJob('perform', -1, [T.goto(i), { t: 'perform', n: TICKS_PER_HOUR }], { loc: loc.id });
}
registerToil('perform', (s, col, job, toil) => (++job.work < toil.n ? RUN : NEXT));

export const canCompose = (col) => level(col, 'art') >= TAV.compose.minArt;
/** The compose job at the nearest finished music stand within 60 tiles, or null. */
export function composeJob(s, col) {
  if (!canCompose(col)) return null;
  const [cx, cy] = colTileXY(col);
  let best = null, bd = Infinity;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || b.def !== 'musicstand') continue;
    const d = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy));
    if (d >= bd || d > 60) continue;
    const st = standSpot(s, col, footprint(s, b));
    if (st.i < 0) continue;
    bd = d; best = { b, i: st.i };
  }
  if (!best) return null;
  return makeJob('compose', keyBld(best.b.id), [T.goto(best.i), { t: 'compose', n: TAV.compose.workH * TICKS_PER_HOUR }], {});
}
registerToil('compose', (s, col, job, toil) => {
  const w = ++job.work;
  if (w % 60 === 0) awardXp(s, col, 'art', 60);
  if (w < toil.n) return RUN;
  composeWork(s, col, {});
  return NEXT;
});
export { workById };

// ---- v0.9 VIS (visitors with stories): guest performers (GUESTS2; colony/guests.js binds the stage) ----------------
let guestStage = null;
/** colony/guests.js binds fn(s, loc, scene) -> result | null: the hour's guest performance when no colonist performs. */
export function bindGuestStage(fn) { guestStage = typeof fn === 'function' ? fn : null; }
/**
 * A guest gives the room a performance of `form` (pure but for thoughts and the perform hook). The audience is every
 * colonist in the room and the other guests; quality is perfQuality from the guest's skill, the room's best instrument
 * for the form, and the room's tier. Colonists take the form's thought (or "A wretched performance"), and at q >=
 * movingAt also "A guest's art moved me". Returns { loc, by: guest id, guest: true, form, work: null, q, listeners,
 * guests } or null (too few listeners).
 */
export function performByGuest(s, loc, scene, v, form, movingAt = 101) {
  if (!scene || !v || !v.plain || !FORM[form]) return null;
  const others = scene.guests.filter((g) => g !== v), cols = scene.present;
  const listeners = cols.length + others.length;
  if (listeners < P.minListeners) return null;
  let col;
  try { col = fromPlain('col', v.plain); } catch (_) { return null; }
  const day = dayOf(s.tick), hour = hourOf(s.tick), inst = instFor(scene, form, null);
  const q = perfQuality({ skill: perfSkill(col, form), instQ: inst ? instScore(inst.q) : 0, workQ: 0, roomTier: scene.tier, drunk: false, noInst: form === 'song' && !inst },
    hash32(seedOf(s), 'gst2', 'q', loc.id, v.id, day, hour));
  const band = q < PERF.wretchedBelow ? 'tav_wretched' : FORM[form].thought;
  for (const c of cols) { addThought(s, c, band); if (q >= movingAt) addThought(s, c, 'gst2_moved'); }
  const res = { loc: loc.id, by: v.id, guest: true, musician: null, form, work: null, q, listeners, guests: others.length, inst: inst ? inst.k : null };
  if (performHook) performHook(s, loc, res);
  return res;
}

// ---- v0.9.3 ship glue: where a show is on this hour (children go and watch; people/childhood.js) -------------------
/**
 * The open locations (open to colonists, with a room) where a show is on or due this hour: a colonist performer is
 * posted (listenLocs), or a staying guest performer (GUESTS2: v.g2.st 'stay', a performing kind) has not yet played
 * today. Pure; in tav.locs order.
 */
export function showLocs(s, hour = hourOf(s.tick)) {
  const tav = s.colony && s.colony.tav;
  if (!tav || !tav.locs || !tav.locs.length) return [];
  const day = dayOf(s.tick), vis = (s.colony && s.colony.visitors) || [];
  return tav.locs.filter((l) => openNow(l, hour) && openToColonists(l) && s.rt.room[l.at] > 0 && ((l.perf && l.perf.length)
    || vis.some((v) => v && v.g2 && v.g2.st === 'stay' && GUEST_PERF_KINDS.includes(v.kind) && v.g2.pd !== day && (v.loc === l.id || (v.loc === undefined && v.at === l.at)))));
}
const GUEST_PERF_KINDS = Object.freeze(['bard', 'world_bard', 'facet_singer', 'poet', 'dancer']);   // data/guests.js GUEST_FORMS keys
