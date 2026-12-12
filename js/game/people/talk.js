// v0.8 SOC: colonists talk to each other (owner SOC; data js/data/talk.js; flag TALK2 in js/game/core/flags.js).
//
// While TALK2 is on, social.js socialSystem calls talkTick every tick in place of the old hourly chat (the daily lovers,
// clashes and weddings run as before). Each tick takes the colonists whose (id x 37 + 7) % everyTicks is the tick's slot
// (so each colonist looks once in everyTicks ticks), and each of them who is free to talk and has not talked for coolTicks
// looks over the others in s.col order (a level and distance test each: at 200 colonists under one starter a tick on
// average, about 200 cheap tests) for the first one free to talk on the same level within restR tiles
// (both at rest: no job, idle, eating, at joy or in the tavern) or workR tiles (both at work side by side). A hash of the
// pair and the tick, against startPermille x the starter's Sociability and drink percents (half while working), says
// whether they talk; another hash picks the kind from weights the situation sets (talk.js weights):
//   chat, joke, story     small talk; jokes for the sociable, stories from scholars and artists
//   shop                  both are 4+ in the starter's best skill
//   comfort               the listener grieves or is under upsetMood, and the starter does not dislike them
//   argue                 a cold pair, a hot temper, a low mood, a different creed (then about faith)
//   insult                a pair at -20 or worse, an Abrasive tongue, a hot temper
//   flirt                 two adults at flirtOp+, not kin, neither with another lover or spouse; may be turned down
//   reconcile             a cold pair and a kind or sociable starter
//   teach                 the starter is teachGap+ levels above the listener in a skill (teachMin+): XP for the listener
//   gossip                about a third colonist the starter feels strongly about: the listener's opinion follows
// Every talk moves the pair's opinion (social.js addOpinion: friends at +40, rivals at -40; lovers still come only from
// social.js lovers), leaves thoughts with their cause ([kind, other, topic], mood.js), satisfies joy and stamps both chat
// ticks (Lonely, disease.js touch) as the old chat did, and is written to the record:
//   s.colony.talk = { v: 1, log: [[tick, kind, aId, bId, topic, cId]] (the last logMax, oldest first),
//                     said: [[pairKey, tick, kind, speakerId, topic, cId]] sorted by pairKey (at most saidMax) }
// created on the first talk. Everything is hashes of ids and the tick and scans in s.col order: deterministic.

import { TALK2 } from '../core/flags.js';
import { FIX, SKILL_IDS } from '../core/schema.js';
import { PEOPLE, traitFlag, stage2 } from './defs.js';
import { hash3, ensurePeople, putKey, getKey, dropKey } from './peoplerec.js';
import { addThought, setThoughtCauses, thoughtValueFor, causeOf } from './mood.js';
import { psyOf } from './personality.js';
import { bal, traitPct } from './defs.js';
import { satisfy } from './needs.js';
import { awardXp, bestSkill } from './skills.js';
import { facetOf, chatPct as psyChatPct } from './personality.js';
import { chatPct as drinkChatPct } from './drink.js';
import { lifeStage } from './family.js';
import { creedIdOf } from './creed.js';
import { pairKey, relation, opinion, kindOf, addOpinion, relOffset, FRIEND_OP, setTalkHook } from './social.js';
import { curToil } from '../work/jobs.js';
import { TALK2 as TB, TALK_KINDS, TALK_KIND_IDS, TOPICS, SKILL_TOPIC, IDLE_TOPICS, GRIEF_THOUGHTS, GRUDGE_THOUGHTS } from '../../data/talk.js';
import { roomInfo } from '../world/rooms.js';   // v0.8 W6-SHIP: tavern and dining talk
import { idx as tileIdx, W as GW, H as GH } from '../core/grid.js';

let FORCE = null;
/** Is TALK2 on (the flag, or a test or debug override)? */
export const talk2On = () => (FORCE === null ? TALK2 : FORCE);
/** Tests and ?talk2=1: force TALK2 on or off (null: back to the flag). Thought causes follow it. */
export function setTalk2(on) { FORCE = on === null || on === undefined ? null : !!on; setThoughtCauses(FORCE); }

/** people/index.js installPeople: hand social.js the talk hook (it calls talkTick while TALK2 is on). */
export function installTalk() { setTalkHook({ on: talk2On, tick: talkTick, forget: forgetTalk }); }

export const TALK_V = 1;
export const K = Object.freeze(Object.fromEntries(TALK_KIND_IDS.map((id, i) => [id, i])));
const TOPIC = Object.freeze(Object.fromEntries(TOPICS.map((id, i) => [id, i])));
export const talkRec = (s) => (s && s.colony && s.colony.talk) || null;
export function ensureTalk(s) {
  if (!s.colony.talk || typeof s.colony.talk !== 'object') s.colony.talk = { v: TALK_V, log: [], said: [] };
  return s.colony.talk;
}

/** Probe for tests and the bench: colonists looked at by the last talkTick, and talks started. */
export const talkStats = { checks: 0, starters: 0, talks: 0 };

const REST_JOBS = new Set(['idle', 'joy', 'eat', 'seekWarmth', 'funeral']);
// v0.8.8: the toils of work at a bench, a seam or a field (the craft and study toils were missing, so crafters at
// their benches never talked)
const WORK_TOILS = new Set(['work', 'useBench', 'craft', 'shift', 'emberWork', 'repair']);
const alive = (c) => !c.hp.dead && !c.hp.down && !c.drafted && !c.breakState;
/** 1 at rest, 2 at work (a work or bench toil), 0 not free to talk. */
export function talkState(c) {
  if (!alive(c)) return 0;
  const j = c.job;
  if (!j || REST_JOBS.has(j.type)) return 1;
  const t = curToil(j);
  return t && WORK_TOILS.has(t.t) ? 2 : 0;
}
const sinceTalk = (s, c) => { const e = getKey(ensurePeople(s).chat, c.id); return e ? s.tick - e[1] : Infinity; };
const skillLvl = (c, k) => (c.sk[k] ? c.sk[k][0] | 0 : 0);
const grieving = (c) => c.thoughts.some((t) => GRIEF_THOUGHTS.includes(t[0]));
const aggrieved = (c) => c.thoughts.some((t) => GRUDGE_THOUGHTS.includes(t[0]));
const upset = (c) => grieving(c) || c.mood < TB.upsetMood * FIX;
const adult = (c) => lifeStage(c) === 'adult';
/** Does the colonist have a living lover or spouse other than `other`? */
function takenBy(s, c, other) {
  for (const o of s.col) {
    if (o === c || o === other || o.hp.dead) continue;
    const k = kindOf(s, c.id, o.id);
    if (k === 'lover' || k === 'spouse') return true;
  }
  return false;
}
/** The skill index the teacher can teach the learner (the widest gap, lowest index), or -1. */
function teachSkill(a, b) {
  let best = -1, gap = 0;
  for (let k = 0; k < a.sk.length; k++) {
    const la = skillLvl(a, k), g = la - skillLvl(b, k);
    if (la >= TB.teachMin && g >= TB.teachGap && g > gap) { gap = g; best = k; }
  }
  return best;
}
/** The third colonist the starter feels most strongly about (|op| >= gossipOp, alive, not the listener), or null. */
function gossipAbout(s, a, b) {
  let best = null, bv = 0;
  for (const c of s.col) {
    if (c === a || c === b || c.hp.dead) continue;
    const r = relation(s, a.id, c.id);
    if (!r || r[1] === 'kin') continue;
    const v = Math.abs(r[0]);
    if (v >= TB.gossipOp && v > bv) { bv = v; best = c; }
  }
  return best;
}

/** The weight of each kind for starter a and listener b (an array in TALK_KINDS order). Pure. */
export function weights(s, a, b, working = false) {
  const w = TALK_KINDS.map((k) => k.w);
  const op = opinion(s, a.id, b.id), soc = facetOf(s, a, 'sociability'), tem = facetOf(s, a, 'temper');
  const kindA = traitFlag(a, 'mood.kind'), abr = traitFlag(a, 'mood.abrasive');
  w[K.joke] = Math.max(2, w[K.joke] + 4 * soc);
  const bs = SKILL_IDS.indexOf(bestSkill(a));
  if (SKILL_IDS[bs] === 'lore' || SKILL_IDS[bs] === 'art') w[K.story] += 8;
  if (bs >= 0 && skillLvl(a, bs) >= 4 && skillLvl(b, bs) >= 4) w[K.shop] = working ? 30 : 18;
  if (upset(b) && op > -20) w[K.comfort] = 50 + (kindA ? 20 : 0) + (op >= FRIEND_OP ? 20 : 0);
  // v0.8.8: a little milder than v0.8.6 (a low mood weighs less toward a quarrel)
  w[K.argue] += (op < 0 ? 6 : 0) + Math.max(0, tem) * 4 + (a.mood < TB.upsetMood * FIX ? 3 : 0) + (creedIdOf(s, a.id) !== creedIdOf(s, b.id) ? 3 : 0) - (kindA ? 2 : 0);
  w[K.insult] = (op <= -20 ? 5 : 0) + (abr ? 6 : 0) + (tem >= 2 ? 3 : 0);
  if (!working && op >= TB.flirtOp && adult(a) && adult(b) && kindOf(s, a.id, b.id) !== 'kin') w[K.flirt] = 5 + (op >= FRIEND_OP ? 6 : 0);
  if (op < -5) w[K.reconcile] = 3 + (kindA ? 8 : 0) + Math.max(0, soc) * 3;
  if (skillLvl(a, Math.max(0, bs)) >= TB.teachMin) w[K.teach] = working ? 16 : 8;
  w[K.gossip] = 6 + Math.max(0, soc) * 2;
  // v0.8.8: a fresh grievance (an argument, an insult, an insult spree's cruel words) cools quarrels, warms peace-making
  if (aggrieved(a) || aggrieved(b)) {
    w[K.argue] = Math.floor((w[K.argue] * TB.calmPct) / 100); w[K.insult] = Math.floor((w[K.insult] * TB.calmPct) / 100);
    if (op < -5) w[K.reconcile] += TB.calmReconcile;
  }
  // a cold pair has little small talk: chat, joke, story and gossip fall to nothing at -50
  if (op < 0) { const f = Math.max(0, 100 + 2 * op); for (const k of [K.chat, K.joke, K.story, K.gossip, K.shop]) w[k] = Math.floor((w[k] * f) / 100); w[K.argue] += (-op) >> 2; }
  for (let k = 0; k < w.length; k++) if (w[k] < 0) w[k] = 0;
  return w;
}
const pickW = (w, h) => {
  let tot = 0;
  for (const x of w) tot += x;
  let r = h % Math.max(1, tot);
  for (let k = 0; k < w.length; k++) { if (r < w[k]) return k; r -= w[k]; }
  return 0;
};
const topicOfSkill = (id) => TOPIC[SKILL_TOPIC[id] || 'work'];

// ---- v0.8 W6-SHIP glue: tavern and dining talk ----
// Two at rest in a Tavern room start talks more often (TB.venuePct), talk of drink there and of food in a Dining hall,
// and a warm talk there counts a little more (TB.venueOp). The room is looked up only when a talk could start, so the
// cost per tick is unchanged.
/** 'tavern', 'dining' or null: the room role under the colonist, for a talk venue. */
export function venueOf(s, c) {
  const room = s.rt && s.rt.room;
  if (!room) return null;
  const x = Math.min(GW - 1, Math.max(0, Math.floor(c.x / 32))), y = Math.min(GH - 1, Math.max(0, Math.floor(c.y / 32)));
  const id = room[tileIdx(x, y, c.z | 0)] | 0;
  if (!id) return null;
  const r = roomInfo(s, id);
  return r && (r.role === 'tavern' || r.role === 'dining') ? r.role : null;
}

/**
 * One talk started by a with b (both free to talk). Returns { kind, d, topic, c } (c: the third colonist's id or -1).
 * Deterministic: hashes of the pair and the tick only.
 */
export function talk(s, a, b, working = false, venue = null) {
  const lo = Math.min(a.id, b.id), hi = Math.max(a.id, b.id);
  const h1 = hash3(lo, hi, s.tick ^ 0x7a1c), h2 = hash3(a.id, b.id, s.tick ^ 0x51d3), h3 = hash3(hi, lo, s.tick ^ 0x0b1e);
  let kind = pickW(weights(s, a, b, working), h1);
  let topic = TOPIC[IDLE_TOPICS[h2 % IDLE_TOPICS.length]], third = null, skill = -1;
  if (venue && (h2 & 4)) topic = venue === 'tavern' ? TOPIC.drink : TOPIC.food;   // W6-SHIP: talk of the room they sit in
  // the expensive checks only for the kind picked; a kind that does not hold falls back to a chat
  if (kind === K.flirt && (takenBy(s, a, b) || takenBy(s, b, a))) kind = K.chat;
  if (kind === K.teach) { skill = teachSkill(a, b); if (skill < 0) kind = K.chat; }
  if (kind === K.gossip) { third = gossipAbout(s, a, b); if (!third) kind = K.chat; }
  if (kind === K.flirt) {
    const op = opinion(s, a.id, b.id), pct = 30 + (op >> 1) + 5 * facetOf(s, b, 'sociability');
    if (h3 % 100 >= pct) kind = K.rebuff;
  }
  const bs = bestSkill(a);
  if (kind === K.shop) topic = topicOfSkill(bs);
  else if (kind === K.teach) topic = topicOfSkill(SKILL_IDS[skill]);
  else if (kind === K.story) topic = (h2 & 1) ? TOPIC.old_days : topicOfSkill(bs);
  else if (kind === K.comfort) topic = grieving(b) ? TOPIC.family : topic;
  else if (kind === K.argue) topic = creedIdOf(s, a.id) !== creedIdOf(s, b.id) && (h2 & 1) ? TOPIC.faith : topicOfSkill(h2 & 2 ? bestSkill(b) : bs);
  else if (kind === K.insult) topic = topicOfSkill(bestSkill(b));
  else if (kind === K.gossip) topic = TOPIC.people;
  else if (kind === K.flirt || kind === K.rebuff || kind === K.reconcile) topic = -1;
  const row = TALK_KINDS[kind];
  // the opinion change: the kind's range, then (for warm talk) the old chat's modifiers
  let d = row.op[0] + (h3 % (row.op[1] - row.op[0] + 1));
  if (d > 0) {
    if (traitFlag(a, 'mood.kind') || traitFlag(b, 'mood.kind')) d = Math.floor((d * PEOPLE.social.kindPct) / 100);
    if (a.anc === b.anc) d += PEOPLE.social.sameAnc;
    d += relOffset(a, b);
    const abr = (traitFlag(a, 'mood.abrasive') ? 1 : 0) + (traitFlag(b, 'mood.abrasive') ? 1 : 0);
    if (abr) d = (d >> 1) - 2 * abr;
    if (venue && d > 0) d += TB.venueOp;   // W6-SHIP: a good evening in the tavern or at table
  } else if (d < 0 && opinion(s, a.id, b.id) <= TB.coldOp) d = -((-d + 1) >> 1);   // v0.8.8: a cold pair cools no faster
  const op = addOpinion(s, a.id, b.id, d);
  // gossip: the listener's opinion of the third follows the starter's
  if (third) addOpinion(s, b.id, third.id, opinion(s, a.id, third.id) > 0 ? TB.gossipShift : -TB.gossipShift);
  if (kind === K.teach) awardXp(s, b, SKILL_IDS[skill], TB.teachXp);
  // thoughts with their cause, joy and the chat stamps
  const cid = third ? third.id : -1;
  if (row.a) addThought(s, a, row.a, [kind, b.id, topic, cid]);
  if (row.b) addThought(s, b, row.b, [kind, a.id, topic, cid]);
  const joy = PEOPLE.joy.chat * FIX * (op >= FRIEND_OP ? 2 : 1);
  const rec = ensurePeople(s);
  for (const c of [a, b]) {
    if (row.joy && !traitFlag(c, 'mood.loner')) satisfy(c, 'joy', joy);
    putKey(rec.chat, [c.id, s.tick]);
  }
  remember(s, kind, a, b, topic, cid);
  return { kind, d, topic, c: cid };
}

/** Write a talk to the record (the feed, and the pair's last words). */
function remember(s, kind, a, b, topic, cid) {
  const t = ensureTalk(s);
  t.log.push([s.tick, kind, a.id, b.id, topic, cid]);
  if (t.log.length > TB.logMax) t.log.splice(0, t.log.length - TB.logMax);
  putKey(t.said, [pairKey(a.id, b.id), s.tick, kind, a.id, topic, cid]);
  if (t.said.length > TB.saidMax) {
    let m = 0;
    for (let i = 1; i < t.said.length; i++) if (t.said[i][1] < t.said[m][1]) m = i;
    t.said.splice(m, 1);
  }
}
/** The last words between a pair: [pairKey, tick, kind, speakerId, topic, cId], or null. */
export const lastSaid = (s, a, b) => { const t = talkRec(s); return t ? getKey(t.said, pairKey(a, b)) : null; };
/** The feed lines that involve the colonist (newest first, at most n). */
export function recentTalk(s, colId = -1, n = 5) {
  const t = talkRec(s), out = [];
  if (!t) return out;
  for (let i = t.log.length - 1; i >= 0 && out.length < n; i--) { const e = t.log[i]; if (colId < 0 || e[2] === colId || e[3] === colId) out.push(e); }
  return out;
}
/** Forget a colonist who left for good (their pairs' last words; the feed keeps its lines). */
export function forgetTalk(s, colId) {
  const t = talkRec(s);
  if (!t) return;
  for (const c of s.col) if (c.id !== colId) dropKey(t.said, pairKey(colId, c.id));
}

/** One tick of talk (social.js socialSystem, while TALK2 is on). */
export function talkTick(s) {
  talkStats.checks = 0; talkStats.starters = 0;
  if (!stage2()) return;
  const every = TB.everyTicks, slot = s.tick % every;
  const n = s.col.length;
  let started = 0;
  for (let i = 0; i < n && started < TB.tickMax; i++) {
    const a = s.col[i];
    if ((a.id * 37 + 7) % every !== slot) continue;
    const sa = talkState(a);
    if (!sa || sinceTalk(s, a) < TB.coolTicks) continue;
    talkStats.starters++;
    const za = a.z | 0;
    for (let j = 0; j < n; j++) {
      const b = s.col[j];
      if (b === a) continue;
      talkStats.checks++;
      if ((b.z | 0) !== za) continue;
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      if (dx > TB.restR * 32 || dy > TB.restR * 32) continue;
      const sb = talkState(b);
      if (!sb || sinceTalk(s, b) < TB.coolTicks) continue;
      // both at rest: restR; at work (either one, v0.8.8: one at rest may talk to one at work beside them): workR
      const working = sa === 2 || sb === 2;
      if (working && (dx > TB.workR * 32 || dy > TB.workR * 32)) continue;
      let pm = Math.floor((TB.startPermille * psyChatPct(s, a)) / 100);
      pm = Math.floor((pm * drinkChatPct(s, a)) / 100);
      if (working) pm = Math.floor((pm * TB.workPct) / 100);
      if (traitFlag(a, 'mood.loner')) pm >>= 1;
      const roll = hash3(a.id, b.id, s.tick) % 1000;
      // W6-SHIP: at rest, the room is looked up only when a talk could start (or could start in a tavern or dining hall)
      const venue = !working && roll < Math.floor((pm * TB.venuePct) / 100) ? venueOf(s, a) : null;
      if (roll < pm || venue) { talk(s, a, b, working, venue); talkStats.talks++; started++; }
      break;   // one partner looked at per turn, as the old chat
    }
  }
}

// ---- The thoughts list (the Thoughts tab) ----------------------------------------------------------------------
/**
 * The colonist's thoughts as the mood sees them: { base, scale, rows: [{ id, val, left, stack, cause }] } with val the
 * thought's mood points as moodTarget counts them (whole points; x FIX in raw), strongest first (then by id). base + the
 * rows' raw sum x scale / 100 is mood.js moodTarget before its 0-100 clamp.
 */
export function thoughtRows(s, col) {
  const psy = stage2() ? psyOf(s, col) : null;
  const rows = col.thoughts.map((t) => {
    const raw = thoughtValueFor(s, col, t, psy);
    return { id: t[0], raw, val: Math.round(raw / FIX), left: t[1], stack: t[2] | 0, cause: causeOf(t) };
  });
  rows.sort((x, y) => Math.abs(y.raw) - Math.abs(x.raw) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const base = (bal('needs').moodBase || 50) * FIX + (traitPct(col, 'mood.base') - 100) * FIX;
  return { base, scale: traitPct(col, 'mood.scale'), rows };
}
