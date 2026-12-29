// Colonist inspection (owner I; doc 10.5). The peek card comes first (peek.js); a second tap or a
// drag up opens this sheet: a header (name, profession and rank, role chips, mood bar, current job,
// Draft / Follow / Locate) and tabs:
//   Needs   up to 5 bars (food, rest, joy, warmth, light), mood with the break line, the top 6 thoughts
//   Skills  15 rows (level bar, passion, XP to next; tap: what it does), the perks earned, and the next
//           perks with their progress ("Next: Seam Follower, mined 112 of 150 ore"). Perks are earned by
//           doing (EMBERCROWN-FORTRESS.md 3.1, F10): nothing is ever picked
//   Health  state, blood, the six parts, wounds (tended, bleeding, infected), illness, Grey Taint, scars
//   Gear    the worn slots and the outfit picker (E's outfit command), the soldier duty toggle
//   Social  the 5 strongest relations (F's social.strongest), friends, rivals, lovers, kin
//   Log     the Chronicle lines that name the colonist, newest first
//   Bio     ancestry, backstory, traits with their plain-language effects, attributes, age
// Swipe the header for the next colonist.
import { colonistThumb, BUST, itemThumb } from './thumbs.js';
import { secHead, tiles, pill, irow, empty } from './widgets.js';
import { qualityOf, itemValue, itemUse } from './iteminfo.js';
import { h, onTap, icon } from './kit.js';
import { def } from '../game/core/content.js';
import { SKILL_IDS, ATTR_IDS, FIX } from '../game/core/schema.js';
import { MAX_LVL, XP_FIX, xpFor, rankOf, bestSkill, speedPct } from '../game/people/skills.js';
import { disabledWork } from '../game/people/roles.js';
import { roleChips } from './rolesui.js';
import { NEED_IDS, PART_IDS, PART_HP } from '../game/core/schema.js';
import { toolsOf } from '../game/people/effects.js';
import { activeNeeds, extraNeeds, xneedOf } from '../game/people/needs.js';
import { thoughtValue } from '../game/people/mood.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../game/core/time.js';
import { all } from '../game/core/content.js';
import { nextPerks } from '../game/people/perks.js';
import { strongest } from '../game/people/social.js';
import { chronLine } from '../game/colony/chronicle.js';
import { scheduleName } from '../game/people/roles.js';
import { describe as psyDescribe, prefLines, goalLine } from '../game/people/personality.js';
import { lifeStage, parentsOf, childrenOf } from '../game/people/family.js';
import { t as $t } from './strings.js';
// ---- v0.8 MED (medicine) ----
import { hospitalOn, medLines } from './hospitalui.js';
import { moodBanner } from './moodui.js';   // v0.8 W3-SHIP
import { frozenLimb } from '../game/people/health.js';
import { nobles2On, moodName, seizureKind } from '../game/people/seizures.js';
// ---- v0.8 SOC (talk and thoughts): with TALK2 a Thoughts tab after Needs, and Relations (with Recent talk) in Social's place ----
import { talk2On, thoughtsTab, relationsTab } from './thoughtsui.js';
import { thoughtRows } from '../game/people/talk.js';
import { areaRow } from './zonesui.js';   // v0.8 ZON
import { childSection } from './childui.js';   // v0.9 KID
import { woundsSection } from './battleui.js';   // v0.9 CMB
import { mixJobText, gearMixes } from './alchui.js';   // v0.10.3 AUI
import { handRow } from './arcui.js';   // v0.11 ARC
const TAB_THOUGHTS = $t('talk2.tab.thoughts'), TAB_RELATIONS = $t('talk2.tab.relations');
function talkTabs(tabs) {
  if (!talk2On()) return tabs;
  const out = tabs.map((x) => (x === $t('colonistui.social') ? TAB_RELATIONS : x));
  out.splice(Math.max(0, out.indexOf($t('colonistui.needs'))) + 1, 0, TAB_THOUGHTS);
  return out;
}
/** F's ember record: met is the tick the demand was met, or -1 (null in older records). */
const emberMet = (em) => typeof em.met === 'number' ? em.met >= 0 : !!em.met;

const NEED_HINT = { food: $t('colonistui.eatsMealsOrRaw'), rest: $t('colonistui.sleepsAtNightBest'), light: $t('colonistui.darknessBringsDreadTorches'),
  joy: $t('colonistui.risesInJoyHours'), warmth: $t('colonistui.fallsInTheCold') };
const PART_NAME = { head: $t('colonistui.head'), torso: $t('colonistui.torso'), larm: $t('colonistui.leftArm'), rarm: $t('colonistui.rightArm'), lleg: $t('colonistui.leftLeg'), rleg: $t('colonistui.rightLeg') };
const WOUND_NAME = { cut: $t('colonistui.cut'), stab: $t('colonistui.stabWound'), blunt: $t('colonistui.bruise'), burn: $t('colonistui.burn'), bite: $t('colonistui.bite'), frost: $t('colonistui.frostbite'), taint: $t('colonistui.taint'), drowning: $t('colonistui.nearDrowning') };

const NEED_IC = { food: 'food', rest: 'moon', joy: 'dice', warmth: 'flame', light: 'sun', sky: 'wx.cloud', damp: 'ov.water', heat: 'brazier' };
/** The mood in one word (the circle on the Needs tab). */
const moodWord = (m, brk) => (brk ? $t('mx.moodBreak') : m >= 80 ? $t('mx.moodGlad') : m >= 60 ? $t('mx.moodContent') : m >= 40 ? $t('mx.moodSteady') : m >= 25 ? $t('mx.moodLow') : $t('mx.moodNearBreak'));
/** The colonist's thoughts, strongest first: [{ id, d, val, left, stack }]. */
function thoughtsOf(c, n = 6) {
  return (c.thoughts || []).map(([id, left, stack]) => {
    const d = def('thought', id) || { label: id, value: 0 };
    const val = Math.round(thoughtValue([id, left, stack]) / FIX);
    return { id, d, val, left, stack };
  }).sort((a, b) => Math.abs(b.val) - Math.abs(a.val) || (a.id < b.id ? -1 : 1)).slice(0, n);
}
/** The strongest thoughts as two short lists, what lifts the mood beside what lowers it, each with its sum. */
function plusMinus(th) {
  const side = (good) => {
    const all = th.filter((x) => (good ? x.val > 0 : x.val < 0)), sum = all.reduce((n, x) => n + x.val, 0);
    return h('div.ec-pm.' + (good ? 'good' : 'bad'), { role: 'list' },
      h('div.ec-pm-h', null, h('span', { html: icon(good ? 'up' : 'chevDown') }), h('span', { text: good ? $t('person.lifts') : $t('person.lowers') }), h('b', { text: (sum > 0 ? '+' : '') + sum })),
      ...(all.length ? all.slice(0, 3).map((x) => h('div.ec-pm-r', { role: 'listitem' }, h('b', { text: (x.val > 0 ? '+' : '') + x.val }), h('span', { text: x.d.label || x.d.name || x.id }))) : [h('div.ec-pm-r.none', { text: $t('person.nothing') })]));
  };
  return h('div.ec-pms', null, side(true), side(false));
}
/** The three best skills as plates: the level large, the passion, the way to the next level. A tap opens Skills. */
function topSkills(ctx, c) {
  const best = SKILL_IDS.map((id, k) => ({ id, lvl: c.sk[k][0], xp: c.sk[k][1], pas: c.sk[k][2] })).sort((a, b) => b.lvl - a.lvl || b.pas - a.pas || b.xp - a.xp).slice(0, 3);
  return h('div.ec-tops', { role: 'list' }, ...best.map((k) => {
    const d = def('skill', k.id) || { name: k.id }, next = k.lvl >= MAX_LVL ? 0 : xpFor(k.lvl + 1);
    const pct = k.lvl >= MAX_LVL ? 100 : Math.min(100, Math.round((Math.floor(k.xp / XP_FIX) * 100) / Math.max(1, next)));
    const b = h('button.ec-top3', { type: 'button', role: 'listitem', 'data-act': 'top-' + k.id, 'aria-label': $t('colonistui.level', { name: d.name, lvl: k.lvl }) },
      h('span.ec-top3-l', null, h('b', { text: String(k.lvl) }), flames(k.pas)), h('span.ec-top3-n', { text: d.name }), h('span.ec-skill-bar', { 'aria-hidden': 'true' }, h('i', { style: { width: pct + '%' } })));
    onTap(b, () => ctx.sheets.setTab($t('colonistui.skills')));
    return b;
  }));
}
/** Needs (10.5): one clear bar per need active in this build, two to a row, the three best skills, then the thoughts as plus and minus.
 *  The mood itself stands in the page's head (colonistHeader). */
function needsTab(el, ctx, c) {
  const act = activeNeeds();
  const mood = Math.max(0, Math.min(100, Math.round(c.mood / FIX)));
  // with TALK2 the numbers are the Thoughts tab's own (each thought as this person feels it), and the whole list is there
  const talk = talk2On();
  const th = talk ? thoughtRows(ctx.s, c).rows.filter((r) => r.val).map((r) => ({ id: r.id, d: def('thought', r.id) || { label: r.id }, val: r.val })) : thoughtsOf(c);
  const list = h('div.ec-needs.ec-needs2', { role: 'list' });
  const own = (extraNeeds(c) || []).filter((id) => xneedOf(c, id) !== null);   // a people's own need: sky, damp or heat
  for (const id of [...act, ...own]) {
    const k = NEED_IDS.indexOf(id), x = own.includes(id);
    if (k < 0 && !x) continue;
    const v = Math.max(0, Math.min(100, Math.round((x ? xneedOf(c, id) : c.need[k]) / FIX)));
    const d = def(x ? 'extraNeed' : 'need', id) || { name: id };
    const tone = v < 15 ? 'bad' : v < 35 ? 'warn' : 'good';
    const row = h('button.ec-need.' + tone, { type: 'button', role: 'listitem', 'data-act': 'need-' + id, 'aria-label': `${d.name} ${v}` },
      h('span.ec-need-n', null, h('span.ec-meter-ic', { html: icon(NEED_IC[id] || 'info') }), h('span', { text: d.name })), h('b.ec-skill-l', { text: String(v) }), h('span.ec-skill-bar', null, h('i', { style: { width: v + '%' } })));
    onTap(row, () => ctx.toast(`${d.name}: ${d.text || NEED_HINT[id] || ''}`.trim()));
    list.append(row);
  }
  if (!act.length) list.append(h('p.ec-note', { text: $t('colonistui.needsAreOffIn') }));
  el.append(list, secHead('crown', $t('person.best')), topSkills(ctx, c));
  if (talk) {
    el.append(secHead('book', $t('person.thoughts'), { help: $t('mx.needsHelp') }), plusMinus(th),
      irow({ act: 'needs-thoughts', ic: 'book', title: $t('mx.allThoughts'), right: (c.thoughts || []).length, fn: () => ctx.sheets.setTab(TAB_THOUGHTS) }));
    return;
  }
  el.append(secHead('book', $t('colonistui.mood', { mood, v1: c.breakState ? $t('colonistui.onABreak') : mood < 25 ? $t('colonistui.closeToABreak') : '' }), { count: th.length || null, help: $t('mx.thoughtsHelp') }), plusMinus(th));
  if (!th.length) el.append(empty('sun', $t('mx.noThoughts'), $t('colonistui.noStrongThoughtsRight')));
  for (const t of th) {
    const when = t.left < 0 ? $t('colonistui.whileItLasts') : $t('colonistui.hLeft', { v1: Math.max(1, Math.ceil(t.left / TICKS_PER_HOUR)) });
    el.append(h('div.ec-thought.' + (t.val < 0 ? 'bad' : 'good'), { role: 'listitem' },
      h('span.ec-thought-n', { text: `${t.d.label || t.d.name || t.id}${t.stack > 1 ? ' x' + t.stack : ''}` }),
      h('span.ec-thought-w', { text: when }), h('b', { text: (t.val > 0 ? '+' : '') + t.val })));
  }
}

/** Health (10.5, simple health in 1b): state, blood, the six parts with their HP, the wound list. */
function healthTab(el, ctx, c) {
  const hp = c.hp || {};
  const blood = Math.round((hp.blood || 0) / FIX);
  const gone = (k) => !!hp.parts && (hp.parts[k] | 0) <= 0 && !(hp.wounds && frozenLimb(c, k)), lost = PART_IDS.some((p, k) => gone(k));
  const state = hp.dead ? $t('colonistui.dead') : hp.down ? $t('colonistui.downedAColonistWith') : (hp.wounds || []).some((w) => w.tended === 0) ? $t('colonistui.hurt') : lost ? $t('colonistui.maimed') : $t('colonistui.healthy');
  const facts = h('div.ec-facts');
  facts.append(h('div.ec-fact', null, h('span', { text: $t('colonistui.state') }), h('b', { text: state })), h('div.ec-fact', null, h('span', { text: $t('colonistui.blood') }), h('b', { text: blood + '%' })));
  el.append(facts);
  const body = h('div.ec-needs', { role: 'list' });
  PART_IDS.forEach((p, k) => {
    const cur = Math.max(0, (hp.parts && hp.parts[k]) | 0), max = PART_HP[k];
    const pct = Math.round((cur / max) * 100);
    const tone = pct < 40 ? 'bad' : pct < 100 ? 'warn' : 'good';
    body.append(h('div.ec-need.' + tone, { role: 'listitem', 'aria-label': $t('colonistui.of', { v1: PART_NAME[p], cur, max }) },
      h('span.ec-need-n', { text: PART_NAME[p] }), h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })), h('b.ec-skill-l', { text: gone(k) ? $t('colonistui.lost') : `${cur}/${max}` })));
  });
  el.append(h('h3.ec-sub', { text: $t('colonistui.body') }), body, lost && !hp.dead ? h('p.ec-note', { text: $t('colonistui.lostNote') }) : '');
  const wounds = hp.wounds || [];
  const cmb2 = woundsSection(el, c);   // v0.9 CMB: wounds by body part in plain words (COMBAT2 only)
  if (!cmb2) el.append(wounds.length ? h('h3.ec-sub', { text: $t('colonistui.wounds') }) : h('p.ec-note', { text: $t('colonistui.noWounds') }));
  if (!cmb2) for (const w of wounds) {
    const inf = (w.infected | 0) > 0;
    const tended = inf ? $t('colonistui.infected', { v1: Math.round((w.infected | 0) / FIX) || w.infected }) : w.tended > 0 ? 'tended' : w.bleed > 0 ? 'bleeding' : 'untended';
    el.append(h('div.ec-thought.' + (w.tended > 0 && !inf ? 'good' : 'bad'), null, h('span.ec-thought-n', { text: `${WOUND_NAME[w.kind] || w.kind}, ${(PART_NAME[PART_IDS[w.part]] || '').toLowerCase()}` }),
      h('span.ec-thought-w', { text: tended }), h('b', { text: String(w.dmg) })));
  }
  if (wounds.length) el.append(h('p.ec-note', { text: $t('colonistui.aDoctorCareWork') }));
  // Stage 2: illness, the Grey Taint, scars
  const ill = hp.illness;
  if (hospitalOn()) medLines(el, ctx, c);   // v0.8 MED: broken limbs, surgery, the illness known or not, the doctor
  else if (ill) {
    const d = def('illness', ill.id) || def('incident', ill.id) || { name: ill.id === 'grey_cough' ? $t('colonistui.greyCough') : ill.id };
    el.append(h('h3.ec-sub', { text: $t('colonistui.illness') }), h('div.ec-facts', null,
      h('div.ec-fact', null, h('span', { text: d.name }), h('b', { text: $t('colonistui.severity', { v1: Math.round((ill.sev | 0) / FIX) }) })),
      h('div.ec-fact', null, h('span', { text: $t('colonistui.immunity') }), h('b', { text: `${Math.round((ill.imm | 0) / FIX)}%` }))),
      h('p.ec-note', { text: 'Bed rest slows it; immunity at 100% cures it. It spreads to those who sleep in the same room.' }));
  }
  const taint = Math.round((hp.taint | 0) / FIX);
  if (taint > 0) el.append(h('h3.ec-sub', { text: $t('colonistui.greyTaint') }), h('div.ec-need.bad', { role: 'meter', 'aria-label': $t('colonistui.taint2', { taint }) }, h('span.ec-need-n', { text: $t('colonistui.taint') }), h('span.ec-skill-bar', null, h('i', { style: { width: taint + '%' } })), h('b.ec-skill-l', { text: taint + '%' })),
    h('p.ec-note', { text: 'A Hollow blow left the grey in them. Bed rest draws it out, faster near a lit Great fire; at 100% they turn.' }));
  if (hp.scars && hp.scars.length) el.append(h('p.ec-note', { text: $t('colonistui.scarsEachSlowsWork', { v1: hp.scars.map((p) => (PART_NAME[PART_IDS[p]] || '').toLowerCase()).join(', ') }) }));
}

export const COLONIST_TABS = Object.freeze(talkTabs([$t('colonistui.needs'), $t('colonistui.skills'), $t('colonistui.health'), $t('colonistui.gear'), $t('colonistui.social'), $t('colonistui.log'), $t('colonistui.bio')]));   // v0.8 SOC: talkTabs
const LIVING = new Set([$t('colonistui.needs'), TAB_THOUGHTS, $t('colonistui.skills')]);
/** The tabs of a colonist, and the one to open: the dead have no needs, thoughts or skills to show. */
export function tabsFor(c, tab) {
  const tabs = c.hp && c.hp.dead ? COLONIST_TABS.filter((x) => !LIVING.has(x)) : COLONIST_TABS;
  return { tabs, tab: tabs.includes(tab) ? tab : tabs[0] };
}
const LATER = {};
const JOB_TEXT = { tame: $t('colonistui.taming'), hunt: $t('colonistui.hunting'), milk: $t('colonistui.milking'), shear: $t('colonistui.shearing'), slaughter: $t('colonistui.slaughtering'), clean: $t('colonistui.cleaning'), firefight: $t('colonistui.fightingAFire'), tend: $t('colonistui.tendingTheHurt'),
  research: $t('colonistui.studying'), lore: $t('colonistui.studying'), art: $t('colonistui.makingArt'), tailor: $t('colonistui.tailoring'), brew: $t('colonistui.brewing'), smith: $t('colonistui.smithing'), joy: $t('colonistui.relaxing'), chat: $t('colonistui.chatting'), dress: $t('colonistui.changingClothes'), ember: $t('colonistui.seizedByTheEmber'),
  mine: $t('colonistui.mining'), chop: $t('colonistui.choppingWood'), craft: $t('colonistui.crafting'), deliver: $t('colonistui.haulingToABuild'), construct: $t('colonistui.building'), deconstruct: $t('colonistui.takingDown'), haul: $t('colonistui.hauling'),
  eat: $t('colonistui.eating'), sleep: $t('colonistui.sleeping'), refuel: $t('colonistui.feedingTheFire'), rescue: $t('colonistui.carryingSomeoneToBed'), bedrest: $t('colonistui.restingInBed'), sow: $t('colonistui.sowing'), harvest: $t('colonistui.harvesting'), cook: $t('colonistui.cooking'), sulk: $t('colonistui.sulking'), binge: $t('colonistui.comfortEating'),
  seekLight: $t('job.seekLight'), seekWarmth: $t('job.seekWarmth'), fleeFire: $t('job.fleeFire'), leaveAir: $t('job.leaveAir'), cmb2Flee: $t('job.cmb2Flee'), confine: $t('job.confine'), tavsleep: $t('job.tavsleep'), quarry: $t('job.quarry'), study: $t('job.study'), fish: $t('job.fish'), tread: $t('job.tread'), pump: $t('job.pump'), stoke: $t('job.stoke'), stokefuel: $t('colonistui.feedingTheFire'), repair: $t('job.repair'), rearm: $t('job.rearm'), wallmount: $t('job.wallmount'), smooth: $t('job.smooth'), engrave: $t('job.engrave'), engraveName: $t('job.engraveName'), vdig: $t('job.vdig'), vbuild: $t('job.vbuild'), vblast: $t('job.vblast'), fertilise: $t('job.fertilise'), chemload: $t('job.chemload'), feed: $t('job.feed'), setbone: $t('job.setbone'), surgery: $t('job.surgery'), talkdown: $t('job.talkdown'), givetea: $t('job.givetea'), bury: $t('job.bury'), funeral: $t('job.funeral'), lesson2: $t('job.lesson2'), teach2: $t('job.teach2'), play2: $t('job.play2'), readdoc: $t('job.readdoc'), perform: $t('job.perform'), compose: $t('job.compose'), tavkeep: $t('job.tavkeep'), tavkeg: $t('job.tavkeg'), undress: $t('job.undress') };
const NEED_TEXT = { sky: $t('job.sky'), damp: $t('job.damp'), heat: $t('job.heat') };   // seekNeed: a people's own need
const ORDER_TEXT = { move: $t('colonistui.draftedMoving'), attack: $t('colonistui.draftedAttacking'), hold: $t('colonistui.draftedHolding') };
const ATTR_NAME = { might: $t('colonistui.might'), wits: $t('colonistui.wits'), grace: $t('colonistui.grace') };
const SCHED_WORD = { day: $t('colonistui.dayShift'), early: $t('colonistui.earlyRisers'), night: $t('colonistui.nightWatch'), custom: $t('colonistui.custom') };
const safeSched = (c) => { try { return scheduleName(c.sched); } catch (_) { return 'custom'; } };

/** "Mining" / "Idle" / "Drafted": the colonist's current job in a few words. */
export function jobText(c, s = null) {   // s (v0.8 W3-SHIP): the state, for a strange mood's name
  if (c.hp && c.hp.dead) return $t('colonistui.dead');
  if (c.hp && c.hp.down) return $t('colonistui.downed');
  if (c.drafted) return (c.job && c.job.type === 'order' && ORDER_TEXT[c.job.order]) || $t('colonistui.drafted');
  if (c.breakState) return $t('colonistui.havingABreak');
  // an idle colonist found nothing their roles allow (think fell through to wandering): say so, the
  // usual answer to "why is she standing there?" is a role (Colony > Work)
  if (!c.job || c.job.type === 'idle') { const r = c.role && c.role[0] && !c.custom ? def('role', c.role[0]) : null; return r ? $t('colonistui.idleNoWork', { name: r.name }) : $t('colonistui.idleNoRoleWork'); }
  // ---- v0.8 W3-SHIP: the trade haul, military orders off duty (drill, kit, ammunition) and a strange mood's name
  const j = c.job;
  if (j.type === 'trade') return $t('ship3.job.trade');
  if (j.type === 'order' && (j.mk === 'tr' || j.order === 'train')) return $t('ship3.job.train');   // threat/orders.js mk: tr drill, eq kit, am ammunition
  if (j.type === 'order' && j.mk === 'eq') return $t('ship3.job.equip');
  if (j.type === 'order' && j.mk === 'am') return $t('ship3.job.ammo');
  if (j.type === 'ember' && nobles2On()) return moodName(s ? seizureKind(s) : 'ember');
  // v0.9.0 W7-SHIP: the W7 jobs in words (not "Fish2")
  if (j.type === 'fish2' || j.type === 'engrave2' || j.type === 'prospect' || j.type === 'areaReturn') return $t('ship090.job.' + j.type);   // t-keys: ship090.job.fish2 ship090.job.engrave2 ship090.job.prospect ship090.job.areaReturn
  if (j.type === 'getout' || j.type === 'stepout') return $t('safe.job.' + j.type);   // v0.10.3 SAFE: t-keys: safe.job.getout safe.job.stepout
  const mj = mixJobText(c);
  if (mj) return mj;   // v0.10.3 AUI: bringing a potion, loading an engine, or unable to act
  if (j.type === 'seekNeed') return NEED_TEXT[j.k];
  if ((j.type === 'sleep' || j.type === 'bedrest') && j.toils && j.toils[j.i] && j.toils[j.i].t === 'goto') return $t('colonistui.goingToBed');   // still on their feet
  if (j.type === 'bail') return $t('w10.bail.job');   // v0.9.8: a Drain mark's bucket carrier
  return JOB_TEXT[c.job.type] || c.job.type.charAt(0).toUpperCase() + c.job.type.slice(1);
}
/**
 * "Cook, Apprentice": the colonist's title. v0.8.8: it comes from the primary role, the same source as the role chip
 * (it came from the best skill, so a Cook could read "Miner, Apprentice"), with the rank of their best skill among the
 * role's first-priority work (a Soldier's among melee and archery; a Generalist's among all). With no role: the best
 * skill's calling, as before.
 */
export function profession(c) {
  const r = c.role && c.role[0] ? def('role', c.role[0]) : null;
  if (r) {
    const works = r.all || r.soldier ? null : Object.keys(r.prio || {}).filter((w) => r.prio[w] === 1);
    let lvl = 0;
    SKILL_IDS.forEach((id, k) => {
      const sd = def('skill', id);
      const fits = r.soldier ? id === 'melee' || id === 'archery' : !works || !works.length || (sd && (sd.work || []).some((w) => works.includes(w)));
      if (fits && c.sk[k] && c.sk[k][0] > lvl) lvl = c.sk[k][0];
    });
    const rank = rankOf(lvl);
    return rank ? `${r.name}, ${rank}` : r.name;
  }
  const best = bestSkill(c), d = def('skill', best);
  const lvl = c.sk[SKILL_IDS.indexOf(best)][0];
  const prof = { mining: $t('colonistui.miner'), construction: $t('colonistui.builder'), woodcraft: $t('colonistui.carpenter'), masonry: $t('colonistui.mason'), smithing: $t('colonistui.smith'), tailoring: $t('colonistui.tailor'), cooking: $t('colonistui.cook'),
    growing: $t('colonistui.grower'), animals: $t('colonistui.herder'), medicine: $t('colonistui.healer'), melee: $t('colonistui.fighter'), archery: $t('colonistui.archer'), social: $t('colonistui.speaker'), lore: $t('colonistui.scholar'), art: $t('colonistui.artist') }[best] || (d ? d.name : best);
  const rank = rankOf(lvl);
  return rank ? `${prof}, ${rank}` : prof;
}

/** Header block of the colonist sheet. ctx: shell context; nav(dir) moves to the next colonist. */
export function colonistHeader(ctx, c, nav) {
  const mood = Math.round(c.mood / FIX);
  // the portrait stands large in the age's heavy frame, beside the name in the head row; under the name the trade, the
  // age and people, what they do now, and the mood as a bar with its number and its word
  const fig = colonistThumb(c, 84, { s: ctx.s, inset: 0, crop: BUST });
  const tone = mood < 25 ? 'bad' : mood < 45 ? 'warn' : 'good';
  const head = h('div.ec-chead', { 'aria-label': $t('colonistui.swipeForTheNext', { name: c.name }) },
    h('span.ec-medal' + (c.drafted ? '.drafted' : ''), null, fig || ctx.portrait(c, 48)),
    h('div.ec-chead-t', null,
      h('b.ec-chead-role', { text: profession(c) }),
      h('div.ec-peek-sub', { text: `${c.age}, ${(def('ancestry', c.anc) || { name: '' }).name} · ${jobText(c, ctx.s)}` }),
      h('div.ec-chead-mood.' + tone, null, h('span.ec-meter-ic', { html: icon('heart') }),
        h('div.ec-moodbar.big', { role: 'meter', 'aria-label': $t('colonistui.mood2', { mood }), 'aria-valuenow': String(mood), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: { width: mood + '%' } })),
        h('b', { text: String(mood) }), h('span', { text: moodWord(mood, c.breakState) }))));
  // v0.8.8: the compact header: Draft, Follow and Locate are 44 pt icon buttons on the role chips' row (the header took
  // about half the sheet); each names itself (aria-label, and a toast on a long-press)
  const acts = h('div.ec-chead-acts');
  const ibtn = (label, ic, act, on, fn) => { const b = h('button.ec-ibtn' + (on ? '.on' : ''), { type: 'button', 'data-act': act, 'aria-label': label, 'aria-pressed': on ? 'true' : 'false', title: label, html: icon(ic) }); onTap(b, fn, { longpress: () => ctx.toast && ctx.toast(label) }); return b; };
  const btn = (label, act, fn) => { const b = h('button.ec-act', { type: 'button', 'data-act': act, text: label }); onTap(b, fn); return b; };
  const dead = !!(c.hp && c.hp.dead);   // the dead take no orders and hold no role
  if (!dead) acts.append(
    ibtn(c.drafted ? $t('colonistui.undraft') : $t('colonistui.draft'), 'sword', 'draft', !!c.drafted, () => { ctx.send({ t: 'draft', colIds: [c.id], on: !c.drafted }, c.drafted ? $t('colonistui.backToWork') : $t('colonistui.drafted2')); ctx.refreshSheet(); }),
    ibtn(ctx.following() === c.id ? $t('colonistui.unfollow') : $t('colonistui.follow'), 'eye', 'follow', ctx.following() === c.id, () => { ctx.follow(ctx.following() === c.id ? null : c.id); ctx.refreshSheet(); }),
  );
  acts.append(ibtn($t('colonistui.locate'), 'search', 'locate', false, () => { ctx.closeSheet(); ctx.centerOn(c.x, c.y); ctx.select({ kind: 'colonist', id: c.id }); }));
  // Stage 2: the Ember-touched demand, one tap away from the header
  const extra = [];
  const em = ctx.s.colony.ember;
  const mb = moodBanner(ctx, c.id);   // v0.8 W3-SHIP: with NOBLES2 the strange mood banner (moodui.js) in place of the Ember-touched button
  if (mb) extra.push(mb);
  else if (em && em.colId === c.id && ctx.openDemand) extra.push(btn(emberMet(em) ? $t('colonistui.emberTouchedAtWork') : $t('colonistui.emberTouchedTheDemand'), 'col-demand', () => ctx.openDemand()));
  const wrap = h('div.ec-chead-wrap', null, head, h('div.ec-chead-row', null, dead ? h('b', { text: $t('colonistui.dead') }) : roleChips(ctx, c), acts), extra.length ? h('div.ec-peek-acts', null, ...extra) : null);
  let x0 = null;   // a swipe across the header goes to the next colonist
  wrap.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  wrap.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) nav(e.clientX < x0 ? 1 : -1); x0 = null; });
  return wrap;
}

/** Fill one tab of the colonist sheet. */
export function colonistTab(el, ctx, c, tab) {
  if (tab === TAB_THOUGHTS) return thoughtsTab(el, ctx, c);    // v0.8 SOC
  if (tab === TAB_RELATIONS) return relationsTab(el, ctx, c);   // v0.8 SOC
  if (tab === 'Skills') return skillsTab(el, ctx, c);
  if (tab === 'Bio') return bioTab(el, ctx, c);
  if (tab === 'Needs') return needsTab(el, ctx, c);
  if (tab === 'Health') return healthTab(el, ctx, c);
  if (tab === 'Gear') return gearTab(el, ctx, c);
  if (tab === 'Social') return socialTab(el, ctx, c);
  if (tab === 'Log') return logTab(el, ctx, c);
  el.append(h('p.ec-note', { text: LATER[tab] || $t('colonistui.comesInALater') }));
}

function flames(n) {
  return n ? h('span.ec-flames', { 'aria-label': n === 2 ? $t('colonistui.burningPassion') : 'keen' , html: icon('flame') + (n === 2 ? icon('flame') : '') }) : h('span.ec-flames');
}
function skillsTab(el, ctx, c) {
  const off = new Set(disabledWork(c));
  {
    const best = bestSkill(c), bd = def('skill', best) || { name: best }, bl = c.sk[SKILL_IDS.indexOf(best)][0];
    const keen = c.sk.filter((x) => x[2] > 0).length, total = c.sk.reduce((n, x) => n + x[0], 0);
    el.append(tiles([
      { ic: 'crown', label: $t('mx.bestSkill'), value: bd.name, sub: $t('mx.levelRank', { lvl: bl, rank: rankOf(bl) || $t('mx.novice') }) },
      { ic: 'flame', label: $t('mx.passions'), value: keen, sub: $t('mx.passionsSub') },
      { ic: 'book', label: $t('mx.perksTile'), value: (c.perks || []).length, sub: $t('mx.levelsTotal', { n: total }) },
    ]));
  }
  const list = h('div.ec-skills', { role: 'list' });
  SKILL_IDS.forEach((id, k) => {
    const [lvl, xp, passion] = c.sk[k];
    const d = def('skill', id) || { name: id, work: [] };
    const next = lvl >= MAX_LVL ? 0 : xpFor(lvl + 1);
    const pct = Math.round((lvl / MAX_LVL) * 100);
    const works = (d.work || []).map((w) => (def('worktype', w) || { name: w }).name);
    const dead = works.length && (d.work || []).every((w) => off.has(['care', 'animals', 'cook', 'build', 'grow', 'mine', 'chop', 'smith', 'craft', 'tailor', 'art', 'lore', 'haul'].indexOf(w)));
    const row = h('button.ec-skill' + (dead ? '.off' : ''), { type: 'button', role: 'listitem', 'data-act': 'skill-' + id, 'aria-label': $t('colonistui.level', { name: d.name, lvl }) },
      h('span.ec-skill-n', { text: d.name }),
      flames(passion),
      h('span.ec-skill-bar', null, h('i', { style: { width: pct + '%' } })),
      h('b.ec-skill-l', { text: String(lvl) }),
      h('span.ec-skill-x', { text: lvl >= MAX_LVL ? $t('colonistui.max') : `${Math.floor(xp / XP_FIX)}/${next}` }),
      h('span.ec-skill-pg', { 'aria-hidden': 'true' }, h('i', { style: { width: (lvl >= MAX_LVL ? 100 : Math.min(100, Math.round((Math.floor(xp / XP_FIX) * 100) / Math.max(1, next)))) + '%' } })));
    onTap(row, () => {
      const rank = rankOf(lvl);
      ctx.toast($t('colonistui.worksAtSpeed', { name: d.name, v1: rank ? ' (' + rank + ')' : '', v2: speedPct(lvl), v3: works.length ? ' on ' + works.join(', ') : '', v4: passion === 2 ? $t('colonistui.burningPassionLearnsFastest') : passion === 1 ? $t('colonistui.keenLearnsFaster') : '', v5: dead ? $t('colonistui.theirPastRulesThis') : '' }));
    });
    list.append(row);
  });
  el.append(secHead('hammer', $t('mx.skills'), { count: SKILL_IDS.length, help: $t('colonistui.levelPassionAndXp') }), list);
  perksBlock(el, ctx, c);
}

/**
 * Perks (EMBERCROWN-FORTRESS.md 3.1): the perks earned, in the order they came, then the nearest perks
 * still to come with what is left: "Next: Seam Follower, mined 112 of 150 ore". No choice, no card.
 */
const NEXT_SHOWN = 3;
/** "Seam Follower, mined 112 of 150 ore" (the level first while it is short). */
export function nextPerkText(st) {
  const sk = def('skill', st.skill) || { name: st.skill };
  const deeds = st.deeds.filter((d) => !d.met || st.any).map((d) => d.prog).filter(Boolean);
  const parts = [];
  if (!st.levelOk) parts.push($t('colonistui.now', { name: sk.name, lvl: st.lvl, have: st.have }));
  if (!st.deedsOk && deeds.length) parts.push(deeds.join(st.any ? ' or ' : ' and '));
  return `${st.name}, ${parts.length ? parts.join($t('colonistui.and')) : $t('colonistui.learnedWithinTheHour')}`;
}
/** How near a perk is (0..1): the level and the best deed share, level first. */
const nearness = (st) => {
  const share = Math.max(0, ...st.deeds.map((d) => Math.min(1, d.have / Math.max(1, d.n))));
  return (st.levelOk ? 1 : Math.min(0.99, st.have / Math.max(1, st.lvl))) * 2 + (st.deedsOk ? 1 : share);
};
function perksBlock(el, ctx, c) {
  const known = (c.perks || []).map((id) => def('perk', id)).filter(Boolean);
  el.append(secHead('crown', known.length ? $t('colonistui.perks', { length: known.length }) : $t('colonistui.noPerksYet'), { help: $t('colonistui.perksAreEarnedBy') }));
  for (const p of known) el.append(h('div.ec-bio-item.ec-perk-held', null, h('b', { text: `${p.name} (${(def('skill', p.skill) || { name: p.skill }).name} ${p.lvl})` }), h('p.ec-bio-d', { text: p.text || '' })));
  let next = [];
  try { next = nextPerks(c).sort((a, b) => nearness(b) - nearness(a) || a.lvl - b.lvl).slice(0, NEXT_SHOWN); } catch (_) { next = []; }
  if (next.length) {
    el.append(h('h3.ec-sub', { text: $t('colonistui.next') }));
    for (const st of next) {
      const p = def('perk', st.id) || { text: '' };
      el.append(h('div.ec-perk-next', { role: 'note' }, h('p.ec-perk-next-t', { text: $t('colonistui.next2', { v1: nextPerkText(st) }) }), p.text ? h('p.ec-bio-d', { text: p.text }) : null));
    }
  }
  el.append(h('p.ec-note', { text: $t('colonistui.perksAreEarnedBy') }));
}

const SLOT_IC = { body: 'shield', outer: 'shield', head: 'crown', feet: 'up', hands: 'hammer', trinket: 'gold', weapon: 'sword' };
const SLOT_NAME = { body: $t('colonistui.body'), outer: $t('colonistui.outer'), head: $t('colonistui.head'), feet: $t('colonistui.feet'), hands: $t('colonistui.hands'), trinket: $t('colonistui.trinket'), weapon: $t('colonistui.weapon') };
/** Gear (6.6): the worn slots, the outfit picker (Worker, Soldier, Any) and soldier duty. */
function gearTab(el, ctx, c) {
  areaRow(el, ctx, c);   // v0.8 ZON: the allowed area (a compact row; only with AREAS2)
  const g = c.gear || { slots: {}, outfit: null };
  const slots = g.slots || {};
  let worth = 0, worn = 0;
  const rows = [];
  for (const k of Object.keys(SLOT_NAME)) {
    const v = slots[k];
    const kind = v && typeof v === 'object' ? v.k : v;
    const d = kind ? def('item', kind) : null;
    const m = v && typeof v === 'object' ? v.m : null, q = v && typeof v === 'object' ? v.q : 0;
    const mat = m ? (def('material', m) || { name: m }).name + ' ' : '';
    if (!d) { rows.push(irow({ ic: SLOT_IC[k] || 'info', title: SLOT_NAME[k], sub: $t('colonistui.nothing'), tone: 'dim' })); continue; }
    const ql = qualityOf(q, d), val = itemValue(d, m, q, 1);
    worth += val; worn++;
    rows.push(irow({ art: itemThumb(d, 32, m) || undefined, ic: SLOT_IC[k] || 'info', title: `${mat}${d.name}`.replace(/^./, (x) => x.toUpperCase()), sub: `${SLOT_NAME[k]} · ${itemUse(d)}`,
      chips: ql ? [pill(ql.name, ql.tone)] : null, right: val, rsub: $t('mx.coins') }));
  }
  el.append(tiles([{ ic: 'shield', label: $t('mx.worn'), value: `${worn}/${rows.length}` }, { ic: 'gold', label: $t('mx.gearWorth'), value: worth, sub: $t('mx.coins') }, { ic: 'sword', label: $t('mx.duty'), value: c.soldier ? $t('colonistui.on') : $t('colonistui.off'), sub: $t('colonistui.soldierDuty') }]));
  handRow(el, ctx, c);     // v0.11 ARC: a potion on its way to someone
  gearMixes(el, ctx, c);   // v0.10.3 AUI: the flasks and coated arrows they carry (v0.11 ARC: above the seven slots, which hid them)
  el.append(secHead('shield', $t('mx.worn'), { help: $t('colonistui.colonistsFetchTheBest') }), h('div', { role: 'list' }, ...rows));
  // v0.11.2: the tools of the stores lent to them this hour (people/effects.js)
  const lent = toolsOf(c).map((k) => def('item', k)).filter(Boolean);
  if (lent.length) el.append(secHead('hammer', $t('colonistui.lentTools')), h('div', { role: 'list' }, ...lent.map((d) => irow({ art: itemThumb(d, 32) || undefined, ic: 'hammer', title: d.name, sub: String(d.text || '').split('. ')[0] + '.' }))));
  const outfits = all('outfit');
  const cur = g.outfit || (c.soldier ? 'soldier' : 'worker');
  if (outfits.length) {
    el.append(secHead('banner', $t('colonistui.outfit')));
    const seg = h('div.ec-seg', { role: 'radiogroup', 'aria-label': $t('colonistui.outfit') });
    for (const o of outfits) {
      const b = h('button.ec-seg-b' + (cur === o.id ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': cur === o.id ? 'true' : 'false', 'data-act': 'outfit-' + o.id, text: o.name });
      onTap(b, () => { ctx.send({ t: 'outfit', colId: c.id, outfit: o.id }, $t('colonistui.wearsTheOutfit', { v1: c.name.split(' ')[0], name: o.name })); ctx.refreshSheet(); });
      seg.append(b);
    }
    el.append(seg, h('p.ec-note', { text: $t('colonistui.colonistsFetchTheBest') }));
  }
  const sol = h('button.ec-row.ec-toggle', { type: 'button', role: 'switch', 'aria-checked': c.soldier ? 'true' : 'false', 'data-act': 'soldier' }, h('span.ec-row-n', { text: $t('colonistui.soldierDuty') }), h('span.ec-row-s', { text: c.soldier ? $t('colonistui.on') : $t('colonistui.off') }));
  onTap(sol, () => { ctx.send({ t: 'soldier', colId: c.id, on: !c.soldier }, c.soldier ? $t('colonistui.offSoldierDuty') : $t('colonistui.onSoldierDutyDrafts')); ctx.refreshSheet(); });
  el.append(sol);
}

const REL_WORD = { kin: $t('colonistui.kin'), friend: $t('colonistui.friend'), rival: $t('colonistui.rival'), lover: $t('colonistui.lover'), spouse: $t('colonistui.spouse') };
/** Social (4.7): the 5 strongest relations. */
function socialTab(el, ctx, c) {
  const s = ctx.s;
  let rows = [];
  try { rows = strongest(s, c.id, 5); } catch (_) { rows = []; }
  if (!rows.length) { el.append(empty('pop', $t('mx.noTies'), $t('mx.noTiesText'))); return; }
  const friends = rows.filter((r) => r[1] >= 0).length;
  el.append(tiles([{ ic: 'pop', label: $t('mx.warmTies'), value: friends, tone: friends ? 'good' : '' }, { ic: 'skull', label: $t('mx.coldTies'), value: rows.length - friends, tone: rows.length - friends ? 'bad' : '' }]),
    secHead('pop', $t('mx.relations'), { count: rows.length, help: $t('mx.relationsHelp') }));
  for (const r of rows) {
    const [oid, op, kind] = r;   // F's strongest(): [colId, opinion, kind]
    const other = s.col.find((x) => x.id === oid) || null;
    if (!other) continue;
    el.append(irow({ act: 'rel', art: colonistThumb(other, 40, { s }) || undefined, ic: 'pop', title: other.name, sub: `${kind ? REL_WORD[kind] || kind : op >= 0 ? $t('colonistui.warm') : $t('colonistui.cold')} · ${profession(other)}`,
      right: (op > 0 ? '+' : '') + op, tone: op < 0 ? 'bad' : 'good', fn: () => { ctx.select({ kind: 'colonist', id: other.id }, false, true); ctx.closeSheet(); ctx.centerOn(other.x, other.y); } }));
  }

}

/** Log: the Chronicle lines that name this colonist (newest first), then their own log. */
function logTab(el, ctx, c) {
  const s = ctx.s, first = c.name.split(' ')[0];
  const lines = [];
  for (let k = s.chron.length - 1; k >= 0 && lines.length < 20; k--) {
    const e = s.chron[k], a = e[3] || {};
    const hit = a.colId === c.id || a.col === c.id || Object.values(a).some((v) => v === c.name || v === first);
    if (hit) lines.push(e);
  }
  for (const x of (c.log || []).slice(-20).reverse()) if (lines.length < 20) lines.push([x.tick || x[0] || 0, 'log', null, null, x.text || x[1] || '']);
  if (!lines.length) { el.append(empty('book', $t('mx.noLog'), $t('colonistui.nothingWrittenAboutYet', { first }))); return; }
  el.append(secHead('book', $t('mx.annalsLines'), { count: lines.length, help: $t('mx.annalsLinesHelp') }));
  for (const e of lines) {
    const d = (Math.floor((e[0] | 0) / TICKS_PER_DAY) + 1);
    el.append(h('div.ec-log', null, h('span.ec-log-d', { text: $t('colonistui.day', { d }) }), h('span.ec-log-t', { text: e[4] || chronLine(e) })));
  }
}

const BIO_IC = {};
function bioTab(el, ctx, c) {
  if (!BIO_IC.x) Object.assign(BIO_IC, { x: 1, [$t('colonistui.who')]: 'pop', [$t('colonistui.attributes')]: 'sword', [$t('colonistui.personality')]: 'eye', [$t('colonistui.family')]: 'house', [$t('colonistui.story')]: 'book', [$t('colonistui.traits')]: 'nova' });
  const anc = def('ancestry', c.anc);
  const sec = (title, ...kids) => h('section.ec-bio', null, secHead(BIO_IC[title] || 'book', title), ...kids);
  let stage0 = 'adult';
  try { stage0 = lifeStage(c); } catch (_) { stage0 = 'adult'; }
  el.append(tiles([{ ic: 'pop', label: $t('mx.age'), value: c.age, sub: stage0 === 'child' ? $t('mx.child') : stage0 === 'adult' ? $t('mx.adult') : $t('mx.teen') },
    { ic: 'house', label: $t('mx.people'), value: anc ? anc.name : '?' }, { ic: 'crown', label: $t('mx.calling'), value: profession(c).split(',')[0] }]));
  el.append(sec($t('colonistui.who'), h('p.ec-bio-t', { text: `${c.name}, ${c.age}. ${anc ? anc.name + '.' : ''} ${profession(c)}.` }), anc && anc.text ? h('p.ec-bio-d', { text: anc.text }) : null,
    h('p.ec-bio-d', { text: $t('colonistui.scheduleColonySchedule', { v1: SCHED_WORD[safeSched(c)] || $t('colonistui.custom') }) })));
  const at = h('div.ec-attrs');
  ATTR_IDS.forEach((a, k) => at.append(h('div.ec-attr', null, h('span', { text: ATTR_NAME[a] || a }), h('b', { text: String(c.at[k]) }))));
  el.append(sec($t('colonistui.attributes'), at));
  // Z2 (3.2, 3.13): who they are inside, what they like, their life goal, and their family
  const ctxS = ctx.s;
  let psy = [], pref = null, goal = null;
  try { psy = psyDescribe(ctxS, c); pref = prefLines(ctxS, c); goal = goalLine(ctxS, c); } catch (_) { psy = []; }
  if (psy.length || pref || goal) {
    el.append(sec($t('colonistui.personality'), ...psy.slice(0, 6).map((t) => h('p.ec-bio-d.ec-psy', { text: t })),
      pref && pref.likes.length ? h('p.ec-bio-d', { text: $t('colonistui.likes', { v1: pref.likes.join(', ').toLowerCase(), v2: pref.dislikes ? $t('colonistui.dislikes', { v1: pref.dislikes.toLowerCase() }) : '' }) }) : null,
      goal ? h('p.ec-bio-d', { text: $t('colonistui.lifeGoal', { label: goal.label, v1: goal.met ? ' (done)' : '' }) }) : null));
  }
  const stage = lifeStage(c), nameOfId = (id) => { const o = ctxS.col.find((x) => x.id === id); return o ? o.name.split(' ')[0] : 'someone'; };
  let par = [], kids = [];
  try { par = parentsOf(ctxS, c.id); kids = childrenOf(ctxS, c.id) || []; } catch (_) { par = []; }
  if (stage !== 'adult' || par.length || kids.length) {
    el.append(sec($t('colonistui.family'), stage !== 'adult' ? h('p.ec-bio-d', { text: stage === 'child' ? $t('colonistui.aChildPlaysAnd') : $t('colonistui.aTeenWorksAt') }) : null,
      par.length ? h('p.ec-bio-d', { text: $t('colonistui.childOf', { v1: par.map(nameOfId).join(' and ') }) }) : null,
      kids.length ? h('p.ec-bio-d', { text: $t('colonistui.children', { v1: kids.map((k) => nameOfId(typeof k === 'object' ? k.id : k)).join(', ') }) }) : null));
  }
  childSection(el, ctxS, c);   // v0.9 KID: play, lessons, master; the Grew up line (only with CHILD2)
  const bs = (c.bs || []).map((id) => def('backstory', id)).filter(Boolean);
  el.append(sec($t('colonistui.story'), ...bs.map((b) => h('div.ec-bio-item', null, h('b', { text: `${b.slot === 'child' ? $t('colonistui.childhood') : $t('colonistui.adulthood')}: ${b.name}` }), h('p.ec-bio-d', { text: b.text || '' }),
    b.disables && b.disables.length ? h('p.ec-bio-warn', { text: $t('colonistui.willNot', { v1: b.disables.map((w) => ((def('worktype', w) || { name: w }).name).toLowerCase()).join(' or ') }) }) : null))));
  const tr = (c.traits || []).map((id) => def('trait', id)).filter(Boolean);
  el.append(sec($t('colonistui.traits'), ...(tr.length ? tr.map((t) => h('div.ec-bio-item', null, h('b', { text: t.name }), h('p.ec-bio-d', { text: t.text || '' }))) : [h('p.ec-bio-d', { text: $t('colonistui.noTraits') })])));
}
