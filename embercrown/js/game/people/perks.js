// Skill perks (EMBERCROWN-FORTRESS.md 3.1, F10): growth by doing. Owner F.
// No perk is ever picked. Once a game hour, every living colonist is checked against every perk they do
// not hold: a perk is EARNED when its skill level is reached AND its deed is done (the counters of
// people/coldeeds.js; the rules in js/data/deeds-col.js PERK_EARN). A grant shows a toast (the
// `perkEarned` event, once A adds it to C8), writes a Chronicle line and a colonist log line, and adds
// the perk. There is no letter and no choice; both perks of an old pair can be earned, and a colonist can
// hold any number. (The Annals entry joins when s.legend lands in Z2.3.)
//
// col.perks (C2) = [perkId], in the order they were earned. A perk's `grants` names a toil, a recipe or a
// rule (data perks.js); systems ask hasGrant(col, name) (perkrules.js) instead of knowing perk ids. Rule
// handlers that need code register with registerPerkRule (validate-data checks every rule id: RULE_IDS).

import { registerApplier, COMMANDS } from '../core/commands.js';
import { colById } from '../core/state.js';
import { emit, EVENTS } from '../core/events.js';
import { registerSystem, tickSystems } from '../core/bus.js';
import { W, H, TER, tx, ty } from '../core/grid.js';
import { all, def, stage2 } from './defs.js';
import { level } from './skills.js';
import { hasGrant } from './perkrules.js';
import { onMined, setKnown } from '../world/terrain.js';
import { addChron } from '../colony/chronicle.js';
import { PERK_EARN, DEED_RULES } from '../../data/deeds-col.js';
import { TEACH } from '../../data/personality.js';
import { SKILL_IDS } from '../core/schema.js';
import { dayOf } from '../core/time.js';
import { ensurePeople, getKey, putKey } from './peoplerec.js';
import { deedCount, deedDef, installColDeeds, colDeedsSystem } from './coldeeds.js';
export { hasGrant, withGrant } from './perkrules.js';
export { PERK_EARN };

/** The levels the six key skills' perks sit at, and the signature perks' level (data perks.js). */
export const KEY_LEVELS = Object.freeze([10, 20]);
export const SIGNATURE_LEVEL = 15;

export const hasPerk = (col, id) => col.perks.includes(id);
/** True when any of the colonist's perks grants the rule. */
export function hasRule(col, rule) {
  for (const p of col.perks) { const d = def('perk', p); if (d && d.grants && d.grants.rule === rule) return true; }
  return false;
}
/** Perks of a skill at a level, in data order. */
export const perksAt = (skill, lvl) => all('perk').filter((p) => p.skill === skill && p.lvl === lvl);

const RULES = new Map();
/** Code behind a rule id: fn(s, col, ...args). Registration order never matters (lookups by id). */
export function registerPerkRule(rule, fn) { RULES.set(rule, fn); }
export const perkRule = (rule) => RULES.get(rule) || null;
export const perkRuleIds = () => [...RULES.keys()].sort();

// ---- Earning (3.1) ----------------------------------------------------------------------------------------------
/** The earn rule of a perk: { lvl, all?: [{ deed, n }], any?: [{ deed, n }] } or null. */
export const earnOf = (perkId) => PERK_EARN[perkId] || null;
const fill = (tpl, o) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (o[k] !== undefined && o[k] !== null ? String(o[k]) : ''));
/**
 * Where a colonist stands on a perk: { id, name, skill, lvl, have (skill level), levelOk, deeds: [{ deed, have,
 * n, met, prog }], any, deedsOk, earned (all of it holds), held }. Pure (the Skills tab reads it).
 */
export function earnState(col, perkId) {
  const p = def('perk', perkId), e = earnOf(perkId);
  if (!p || !e) return null;
  const any = !!e.any, list = e.any || e.all || [];
  const deeds = list.map(({ deed, n }) => {
    const have = Math.min(deedCount(col, deed), n), dd = deedDef(deed);
    return { deed, have: deedCount(col, deed), n, met: have >= n, prog: fill(dd && dd.prog, { have, n }) };
  });
  const lv = level(col, p.skill), levelOk = lv >= e.lvl;
  const deedsOk = any ? deeds.some((d) => d.met) : deeds.every((d) => d.met);
  return { id: p.id, name: p.name, skill: p.skill, lvl: e.lvl, have: lv, levelOk, deeds, any, deedsOk, earned: levelOk && deedsOk, held: col.perks.includes(p.id) };
}
/** The deed line of an earned perk for the toast and the Chronicle: "followed 152 ore seams". */
function whyText(col, perkId) {
  const st = earnState(col, perkId);
  const d = st && (st.deeds.find((x) => x.met) || st.deeds[0]);
  const dd = d && deedDef(d.deed);
  return dd ? fill(dd.past, { n: d.have }) : '';
}
const firstName = (col) => String(col.name || '').split(' ')[0] || col.name;
/** The toast text of a grant: "Bryn has learned Seam Follower: followed 150 ore seams". */
export function grantText(col, perkId) {
  const p = def('perk', perkId), why = whyText(col, perkId);
  return `${firstName(col)} has learned ${p ? p.name : perkId}${why ? ': ' + why : ''}`;
}
/** Add an earned perk: the Chronicle line (the toast and the Annals read it), a colonist log line saying what it does. */
function grant(s, col, perkId) {
  const p = def('perk', perkId);
  col.perks.push(perkId);
  const why = whyText(col, perkId), text = grantText(col, perkId);
  // the log line says what the perk does (the Chronicle line, which the Log tab also shows, says how it was earned)
  const what = p && p.text ? `Learned ${p.name}: ${p.text.replace(/\.$/, '')}.` : text + '.';
  if (Array.isArray(col.log)) { col.log.push({ tick: s.tick, text: what }); if (col.log.length > DEED_RULES.logCap) col.log.splice(0, col.log.length - DEED_RULES.logCap); }
  addChron(s, 'perk', 'chron_perk', { colId: col.id, name: firstName(col), perk: p ? p.name : perkId, why });
  if ('perkEarned' in EVENTS) emit(s, 'perkEarned', { colId: col.id, perk: perkId, text });
}
/** Grant every perk the colonist has earned and does not hold (data order). Returns the ids granted. */
export function checkEarned(s, col) {
  const out = [];
  if (!col || !col.hp || col.hp.dead) return out;
  for (const p of all('perk')) {
    if (col.perks.includes(p.id)) continue;
    const st = earnState(col, p.id);
    if (st && st.earned) { grant(s, col, p.id); out.push(p.id); }
  }
  return out;
}
/** Tick system (slot 'social'): once a game hour, every colonist in s.col order (3.1). */
export function perkEarnSystem(s) {
  if (!stage2()) return;
  const every = DEED_RULES.checkEveryTicks;
  // C2.1 (rules 2): spread over the hour, one id slot per tick
  if ((s.rules | 0) >= 2) { const slot = s.tick % every; for (const c of s.col) if (c.id % every === slot) checkEarned(s, c); return; }
  if (s.tick % every !== 0) return;
  for (const c of s.col) checkEarned(s, c);
}
/**
 * The Skills tab's "next" lines (S9.6): the perks not yet held, key skills first by level, then the
 * signature perks; each with earnState and `text` ("Seam Follower: mined 112 of 150 ore"; "Mining 10" first
 * while the level is short). opts.skill narrows to one skill; opts.limit caps the list.
 */
export function nextPerks(col, { skill = null, limit = 99 } = {}) {
  const out = [];
  for (const p of all('perk')) {
    if (skill && p.skill !== skill) continue;
    const st = earnState(col, p.id);
    if (!st || st.held) continue;
    const sk = def('skill', p.skill);
    const deedTxt = st.deeds.map((d) => d.prog).join(st.any ? ' or ' : ' and ');
    const parts = [];
    if (!st.levelOk) parts.push(`${sk ? sk.name : p.skill} ${st.lvl}`);
    if (!st.deedsOk) parts.push(deedTxt);
    out.push({ ...st, text: `${p.name}: ${parts.length ? parts.join(', ') : 'learned within the hour'}` });
  }
  out.sort((a, b) => (b.levelOk - a.levelOk) || (a.lvl - b.lvl));
  return out.slice(0, limit);
}

// ---- Teaching (3.1, Z2) -------------------------------------------------------------------------------------------
// A colonist working within TEACH.r (3) tiles, on their level, of a Master or Grandmaster (TEACH.lvl 15+) of the same
// skill who is better than them learns x1.25. No UI: a "Learned from Bryn" log line once a game day. skills.js
// awardXp multiplies its learning percent by teachPct (a request to skills.js; until it lands nothing calls it).
// Pure in what it returns (positions and levels in saved state); the day's log line is a saved write of the sim.
/** The teacher a colonist learns skillId from now (the best level, then lowest id), or null. */
export function teacherOf(s, col, skillId) {
  const k = SKILL_IDS.indexOf(skillId);
  if (k < 0) return null;
  const R = TEACH.r * 32, mine = col.sk[k][0] | 0, z = col.z | 0;
  let best = null;
  for (const o of s.col) {
    if (o === col || o.hp.dead || o.hp.down || (o.z | 0) !== z) continue;
    const lv = o.sk[k][0] | 0;
    if (lv < TEACH.lvl || lv <= mine || Math.abs(o.x - col.x) > R || Math.abs(o.y - col.y) > R) continue;
    if (!best || lv > (best.sk[k][0] | 0)) best = o;
  }
  return best;
}
/** XP percent from teaching (100, or TEACH.pct near a master); writes the daily log line. */
export function teachPct(s, col, skillId) {
  if (!stage2()) return 100;
  const t = teacherOf(s, col, skillId);
  if (!t) return 100;
  const rec = ensurePeople(s);
  if (!rec.taught) rec.taught = [];
  const day = dayOf(s.tick), e = getKey(rec.taught, col.id);
  if (!e || e[1] !== day) {
    putKey(rec.taught, [col.id, day]);
    if (Array.isArray(col.log)) { col.log.push({ tick: s.tick, text: `Learned from ${firstName(t)}.` }); if (col.log.length > DEED_RULES.logCap) col.log.splice(0, col.log.length - DEED_RULES.logCap); }
  }
  return TEACH.pct;
}

/** A skill reached `lvl` (skills.js awardXp's level hook): nothing happens at once; the hourly check earns perks. */
export function perkOnLevel() { return null; }

// ---- The Stage 2.9 migration helper (A's migrations[1], 5.3 step 2): people/perklegacy.js ------------------------
export { legacyChoices, settleChoice, settledChronEntry } from './perklegacy.js';

// ---- Hooks F implements (the rest are read by their owners through hasGrant) -----------------------------------
/** Seam Follower (Mining 10): mining a vein tile makes the whole connected vein known. */
function seamFollower(s, i, colId, ore) {
  if (!ore || colId === null || colId === undefined) return;
  const col = colById(s, colId);
  if (!col || !hasGrant(col, 'seamFollower')) return;
  for (const j of veinFrom(s, i, ore)) if (j !== i) setKnown(s, j, true);
}
/** Tile i and the tiles of the same ore joined to it on its level (at most 400), the nearest first. */
export function veinFrom(s, i, ore) {
  const seen = new Set([i]), q = [i];
  for (let h = 0; h < q.length && q.length < 400; h++) {
    const c = q[h], x = tx(c), y = ty(c);   // v0.12.3: the row on its level (above level 0 it never went south)
    for (const j of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) {
      if (j < 0 || seen.has(j) || s.L.ore[j] !== ore || s.L.terrain[j] !== TER.ROCK) continue;
      seen.add(j); q.push(j);
    }
  }
  return q;
}
/** Every rule and toil id the 33 perks name, with where its code lives (validate-data and the perk card). */
export const PERK_HOOKS = Object.freeze({
  caveSense: 'world/support.js rumbleTicks', seamFollower: 'people/perks.js', stonefriend: 'work/givers/mine.js', heartdelver: 'work/givers/mine.js',
  quickShoring: 'people/talents.js talentWorkPct', salvager: 'work/construct.js', master_builder: 'people/talents.js talentWorkPct', siege_engineer: 'work/givers/repair.js',
  reforger: 'people/talents.js talentOut', temper: 'people/talents.js talentQuality', crownsmith: 'people/talents.js talentQuality', ashquencher: 'people/talents.js strikePct',
  fieldSurgeon: 'people/health.js tendQuality', fever_watch: 'people/health.js tend', taintbreaker: 'people/health.js tend', ember_hands: 'people/health.js emberHands',
  shieldwall: 'people/talents.js guardPct', duel: 'people/talents.js strikePct', unbroken: 'people/health.js damage', warcry: 'people/talents.js dreadOf',
  fire_arrows: 'people/talents.js strikePct', overwatch: 'people/talents.js shotEvery', deadeye: 'people/talents.js strikePct', volley: 'people/talents.js volleyHit',
  trapwright: 'people/talents.js talentWorkPct', stoneCarver: 'people/talents.js talentQuality', banner_maker: 'people/draft.js bannerHolds', hearthCook: 'people/talents.js talentOut',
  graft: 'work/givers/grow.js', calm_beast: 'animals/tame.js', deep_reader: 'colony/knowsources.js readDoc', chronicle: 'people/talents.js talentWorkPct, talentQuality', parley: 'colony/trade.js envoyPct, people/breaks.js talkDown',
});
for (const id of Object.keys(PERK_HOOKS)) RULES.set(id, RULES.get(id) || null);

let minedOff = null;
const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
/** Install the perk systems (idempotent): the deed counters, the hourly earn check, Seam Follower's hook. */
export function installPerks() {
  installColDeeds();
  if (!minedOff) minedOff = onMined(seamFollower);
  if (!has('social', 'coldeeds')) registerSystem('social', 'coldeeds', colDeedsSystem, 35);
  if (!has('social', 'perks-earn')) registerSystem('social', 'perks-earn', perkEarnSystem, 40);
}
/** people/index.js calls this from installPeople: the perk systems, and a refusal for the old `perk` command while it exists. */
export function installPerkCommands() {
  installPerks();
  if ('perk' in COMMANDS) registerApplier('perk', () => ({ ok: false, reason: 'perks are earned by deeds, not chosen' }));
}
