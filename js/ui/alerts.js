// Alerts (owner I; doc 10.6): conditions shown while they hold, as the right-edge icon stack (4
// visible, "+N"). Tap: jump to the subject. Long-press: explain, with "Snooze 1 day".
// Rules (most urgent first): the hold is falling (no one free and able: the fall clock, 1.3), raid, fire, shut in (v0.10.3), starving, bleeding, downed, infection, taint rising, cold,
// mood break risk, demand unmet (Ember-touched), letter waiting, manhunter, idle colonists, no doctor,
// food < 3 days (v0.6.2: no Hearth fuel alert; the advice rule 'hearth_fuel' covers fires), unburied corpses, stockpile full, bed missing, trader here,
// cave-in rumbling. (Stage 2.9: no "perk to choose": perks are earned, EMBERCROWN-FORTRESS.md 3.1.)
// UI only: alerts read state and never write it. Idle is timed on the UI side (a colonist idle for
// a game hour or more), snoozes are per colony in localStorage ('ec2.snooze.<id>'), in game ticks.
// A target: { colonist } | { building } | { tile: [x, y] (with levels [x, y, z]) } | { threat } | { animal } | { zone } |
// { open: 'letters' | 'demand' | 'trade' | 'skills' (with colonist) | 'work' }.
import { TICKS_PER_HOUR, TICKS_PER_DAY, START_TICK } from '../game/core/time.js';
import { FIX, NEED_IDS, WORK_IDS } from '../game/core/schema.js';
import { W, D, PLANE } from '../game/core/grid.js';
import { graveReady } from '../game/people/death.js';
/** A tile target from a voxel index: [x, y] on a D = 1 map, [x, y, z] with levels (the shell jumps to z, 4.3). */
const tileTarget = (i) => { const p = i % PLANE; return D > 1 ? [p % W, (p / W) | 0, (i / PLANE) | 0] : [i % W, (i / W) | 0]; };
import { threatChip, threatViews } from '../game/threat/warnings.js';
import { zS } from '../game/core/grid.js';
import { fluidRec, FLOW } from '../game/world/fluids.js';
import { levelName } from './levels.js';
import { whenText } from './threatui.js';
import { announce } from './a11y.js';
import { holdWaits, foodCutOff } from './why.js';
import { holdFloodVoxel } from './fluids2text.js';
import { shutInPeople } from '../game/work/escape.js';   // v0.10.3 SAFE

// Z3.5: a threat that enters below the surface (a breach up a seep, a cavern pack, the Lamplost) is the
// 'breach' alert with its level; the 'raid' alert keeps the surface threats. Flood and ember: the moving
// fluid (the fluids.js active set) at alert depth, with the level. Targets are [x, y, z] tiles, so one
// tap takes the view to that level (shell alertGo).
const deepView = (s) => { if (D <= 1) return null; for (const v of threatViews(s)) { const z = v.edge ? (v.edge.z !== undefined ? v.edge.z : 0) : zS; if (v.stage !== 'retreat' && z < zS) return v; } return null; };
function movingFluid(s, ember) {
  const r = fluidRec(s), fl = s.L && s.L.fluid;
  if (!r || !fl || !r.act.length) return null;
  let first = -1, n = 0;
  for (const i of r.act) {
    const v = fl[i];
    if (v & 16) continue;   // a source (the river itself)
    if (ember ? !(v & 8) || !(v & 7) : (v & 8) || (v & 7) < FLOW.alertDepth) continue;
    if (first < 0) first = i;
    n++;
  }
  return first < 0 ? null : { i: first, n };
}
import { foodDaysShown as foodDays } from '../data/advice.js';
/** A grow zone the player painted (the starter field of people/forage.js, s.colony.aid.field, does not count). */
const ownField = (s) => { const a = s.colony && s.colony.aid, sf = a ? a.field | 0 : 0; return (s.zones || []).some((z) => z && z.type === 'grow' && z.id !== sf); };
import { fallClockHours, FALL_HOURS, isFallen } from '../game/colony/fall.js';
import { t as $t } from './strings.js';
import { mineralEater } from '../game/people/needs.js';
import { lawsOn, wardenOpen, wardenOf } from '../game/colony/justice.js';
/** F's ember record: met is the tick the demand was met, or -1 (null in older records). */
const emberMet = (em) => typeof em.met === 'number' ? em.met >= 0 : !!em.met;

const IDLE_TICKS = TICKS_PER_HOUR;   // idle for a game hour before the alert shows (jobs change often)
/** v0.11 ARC: what to call a letter in one line: its title, or its first sentence (a group that asks to join has none). */
export const letterName = (l) => { if (l.title) return l.title; const m = /^[^.!?\n]{3,80}/.exec(l.text || ''); return m ? m[0] : $t('alerts.aChoice'); };
const IDLE_FROM = START_TICK + 6 * TICKS_PER_HOUR;   // v0.11 ARC: not on the first morning, while the player still looks round and nobody has been given anything to do
const first = (c) => (c.name || '?').split(' ')[0];
const alive = (s) => s.col.filter((c) => !c.hp.dead);
const isIdle = (c) => !c.drafted && !c.hp.down && !c.breakState && (!c.job || c.job.type === 'idle');
const NEED = Object.fromEntries(NEED_IDS.map((n, i) => [n, i]));
const stage2 = (s) => !!(s.colony && s.colony.world);   // B's world record exists from the first Stage 2 tick
const safe = (f, d = null) => { try { return f(); } catch (_) { return d; } };
const tileOf = (x, y) => [Math.floor(x / 32), Math.floor(y / 32)];

const bleeding = (c) => (c.hp.wounds || []).some((w) => w.tended === 0 && (w.bleed | 0) > 0);
const infected = (c) => (c.hp.wounds || []).some((w) => (w.infected | 0) > 0);

/**
 * The alert rules. Each: id, icon, tone, test(s, view, extra) -> null | { text, why, target, tone? }.
 * extra: { letters (UI letter tracker), demand } from the shell.
 */
export const ALERT_RULES = Object.freeze([
  {
    // the fall clock (1.3): no colonist free and able; at FALL_HOURS the hold falls for good
    id: 'falling', icon: 'skull', tone: 'bad',
    test(s) {
      if (isFallen(s)) return null;
      const hrs = fallClockHours(s);
      if (!hrs) return null;
      const c = s.col.find((x) => x.hp && !x.hp.dead && x.hp.down) || s.col.find((x) => x.hp && !x.hp.dead) || null;
      const left = Math.max(0, FALL_HOURS - hrs);
      return { text: $t('alerts.noOneStandsThe', { left }), why: $t('alerts.noColonistIsFree', { FALL_HOURS }), target: c ? { colonist: c.id } : { open: 'colony' } };
    },
  },
  {
    id: 'raid', icon: 'horde', tone: 'bad',
    test(s) {
      const v = threatChip(s);
      if (!v || !(v.stage === 'imminent' || v.stage === 'active')) return null;
      { const dv = deepView(s); if (dv && dv.id === v.id) return null; }   // the 'breach' alert carries it, with its level
      const n = v.onMap !== null && v.onMap !== undefined ? v.onMap : v.size ? v.size.n : 0;
      const text = v.stage === 'active' ? $t('alerts.onTheMap', { name: v.name, n }) : $t('alerts.inHFromThe', { name: v.name, when: whenText(s, v) });
      return { text, why: $t('alerts.draftYourColonistsTap'), target: { threat: true } };
    },
  },
  {
    id: 'breach', icon: 'horde', tone: 'bad',
    test(s) {
      const v = deepView(s);
      if (!v || !v.edge) return null;
      const z = v.edge.z !== undefined ? v.edge.z : 0, lvl = levelName(z);
      const text = v.stage === 'active' ? $t('alerts.on', { name: v.name, lvl }) : $t('alerts.inH', { name: v.name, lvl, hours: v.hours });
      return { text, tone: v.stage === 'omen' ? 'warn' : 'bad', why: $t('alerts.itComesUpFrom', { lvl }), target: { tile: [v.edge.x, v.edge.y, z] } };
    },
  },
  {
    id: 'flood', icon: 'alert', tone: 'bad',
    test(s) {
      const i = D > 1 ? holdFloodVoxel(s, false) : -1;   // v0.9.9: only water in or by the hold (not a river settling at the edge)
      if (i < 0) return null;
      const t = tileTarget(i);
      return { text: $t('alerts.floodingAt', { v1: levelName(t[2]) }), why: $t('alerts.waterIsRunningInto'), target: { tile: t } };
    },
  },
  {
    id: 'ember', icon: 'flame', tone: 'bad',
    test(s) {
      const f = D > 1 ? movingFluid(s, true) : null;
      if (!f) return null;
      const t = tileTarget(f.i);
      return { text: $t('alerts.emberFlowingAt', { v1: levelName(t[2]) }), why: 'Molten ember is spreading. It burns what it touches; water meeting it makes cinderstone. Close a floodgate in its way or let water onto it.', target: { tile: t } };
    },
  },
  {
    id: 'fire', icon: 'flame', tone: 'bad',
    test(s) {
      const f = s.colony.world && s.colony.world.fire;
      if (!f || !f.length) return null;
      const i = f[0][0];
      return { text: f.length === 1 ? $t('alerts.aFireIsBurning') : $t('alerts.tilesOnFire', { length: f.length }), why: 'Colonists put out fires in the home area by themselves; rain helps. Wood, plants and wooden floors burn; stone does not.', target: { tile: tileTarget(i) } };
    },
  },
  {
    // v0.10.3 SAFE: cut off from the hold by water, rock, a barred door or a wall (work/escape.js): the tap goes there and
    // opens their card, whose first button gets them out
    id: 'shutin', icon: 'alert', tone: 'bad',
    test(s) {
      const l = safe(() => shutInPeople(s), []);
      if (!l.length) return null;
      const w = l.find((x) => !x.out && !x.ordered) || l[0], name = w.name.split(' ')[0];
      return { text: l.length === 1 ? $t('safe.alert', { name }) : $t('safe.alertMany', { name, n: l.length - 1 }),
        why: $t(w.out ? 'safe.whyOut' : w.ordered ? 'safe.whyHelp' : w.wet ? 'safe.whyWet' : 'safe.why', { name }), target: { colonist: w.id } };   // t-keys: safe.why safe.whyOut safe.whyHelp safe.whyWet
    },
  },
  {
    id: 'starving', icon: 'hunger', tone: 'bad',
    test(s) {
      const c = alive(s).find((x) => x.need && x.need[0] <= 0);
      if (!c) return null;
      // v0.9.9: food the hold has but cannot reach (a flooded storeroom) says so, and the tap goes to it
      const cut = safe(() => foodCutOff(s, c), null);
      if (cut && cut.cols.includes(c)) return { text: $t('alerts.isStarving', { v1: first(c) }), why: cut.text, target: { tile: cut.tile } };
      // v0.10.1 BAL: a coal eater (Kilnfolk) starves beside a full larder: say what they eat
      return { text: $t('alerts.isStarving', { v1: first(c) }), why: mineralEater(c) ? $t('alerts.noCoalToEat', { v1: first(c) }) : $t('alerts.noFoodHealthDrains'), target: { colonist: c.id } };
    },
  },
  {
    id: 'bleeding', icon: 'heart', tone: 'bad',
    test(s) {
      const c = alive(s).find(bleeding);
      if (!c) return null;
      return { text: $t('alerts.isBleeding', { v1: first(c) }), why: $t('alerts.aDoctorCareWork'), target: { colonist: c.id } };
    },
  },
  {
    id: 'downed', icon: 'heart', tone: 'bad',
    test(s) {
      const c = alive(s).find((x) => x.hp.down);
      if (!c) return null;
      return { text: $t('alerts.isDown', { v1: first(c) }), why: $t('alerts.someoneWithCareCarries'), target: { colonist: c.id } };
    },
  },
  {
    id: 'infection', icon: 'heart', tone: 'warn',
    test(s) {
      const c = alive(s).find(infected);
      if (!c) return null;
      return { text: $t('alerts.hasAnInfection', { v1: first(c) }), why: 'Tend it at least once a day (Care work); an infirmary and medicine help. At 100% it kills.', target: { open: 'health', colonist: c.id } };
    },
  },
  {
    // Z4: the sick resting on the ground (Z3b ground rest: no bed was free); heals slower, taint drains at half
    id: 'nobed', icon: 'bed', tone: 'warn',
    test(s) {
      const sick = alive(s).filter((x) => x.job && x.job.ground && x.job.type === 'bedrest' && ((x.hp.taint | 0) > 0 || infected(x)));
      if (!sick.length) return null;
      const c = sick[0];
      return { text: sick.length === 1 ? $t('alerts.noBedForThe', { v1: first(c) }) : $t('alerts.noBedForThe2', { length: sick.length }), why: $t('alerts.restsOnTheBare', { v1: first(c) }), target: { colonist: c.id } };
    },
  },
  {
    id: 'taint', icon: 'skull', tone: 'bad',
    test(s) {
      const c = alive(s).find((x) => (x.hp.taint | 0) > 0);
      if (!c) return null;
      return { text: $t('alerts.greyTaintIn', { v1: first(c), v2: Math.round((c.hp.taint | 0) / FIX) }), why: $t('alerts.bedRestNearA'), target: { open: 'health', colonist: c.id } };
    },
  },
  {
    id: 'cold', icon: 'deepcold', tone: 'warn',
    test(s) {
      if (!stage2(s)) return null;
      const cold = alive(s).filter((x) => x.need && x.need[NEED.warmth] !== undefined && x.need[NEED.warmth] < 15 * FIX);
      if (!cold.length) return null;
      // v0.9.6: seekWarmth is urgent below 25 warmth, so a freezing colonist standing idle has no warm tile in reach
      const stuck = cold.find((x) => !x.drafted && (!x.job || x.job.type === 'idle'));   // idle while freezing: seekWarmth found nothing
      const c = stuck || cold[0];
      return { text: cold.length === 1 ? $t('alerts.isFreezing', { v1: first(c) }) : $t('why.freezingMany', { n: cold.length }),
        why: stuck ? $t('why.coldNoWarm') : $t('alerts.coldHurtsBuildWalls'), target: { colonist: c.id } };
    },
  },
  {
    id: 'mood', icon: 'alert', tone: 'warn',
    test(s) {
      const c = alive(s).find((x) => !x.breakState && x.mood < 20 * FIX);
      const b = alive(s).find((x) => x.breakState);
      if (b) return { text: $t('alerts.isHavingABreak', { v1: first(b) }), tone: 'bad', why: $t('alerts.theyWillSnapOut'), target: { colonist: b.id } };
      if (!c) return null;
      return { text: $t('alerts.isCloseToA', { v1: first(c) }), why: $t('alerts.lowMoodCheckTheir'), target: { open: 'needs', colonist: c.id } };
    },
  },
  {
    id: 'demand', icon: 'flame', tone: 'warn',
    test(s) {
      const em = s.colony.ember;
      if (!em || emberMet(em)) return null;
      const c = s.col.find((x) => x.id === em.colId);
      const days = em.deadline !== undefined ? Math.max(0, Math.ceil((em.deadline - s.tick) / TICKS_PER_DAY)) : null;
      return { text: $t('alerts.sDemand', { v1: c ? first(c) : $t('alerts.someone'), v2: days !== null ? $t('alerts.daysLeft', { days }) : '' }), why: $t('alerts.anEmberTouchedCrafter'), target: { open: 'demand' } };
    },
  },
  {
    id: 'letter', icon: 'book', tone: 'warn',
    test(s, view, x) {
      const wait = x && x.letters ? x.letters.waiting() : [];
      if (wait.length) return { text: wait.length === 1 ? $t('alerts.aLetterWaits', { v1: letterName(wait[0]) }) : $t('alerts.lettersWaitForAn', { length: wait.length }), why: $t('alerts.lettersWithChoicesTake'), target: { open: 'letters' } };
      const un = x && x.letters ? x.letters.unread() : [];
      if (un.length) return { text: un.length === 1 ? $t('alerts.newLetter', { v1: un[0].title || 'news' }) : $t('alerts.newLetters', { length: un.length }), tone: '', why: $t('alerts.newsOfTheHold'), target: { open: 'letter' } };
      return null;
    },
  },
  {
    id: 'manhunter', icon: 'sword', tone: 'bad',
    test(s) {
      const a = s.anim.find((x) => x.st && x.st.mode === 'manhunt');
      if (!a) return null;
      return { text: $t('alerts.aBeastIsHunting'), why: $t('alerts.draftYourFightersAnd'), target: { animal: a.id } };
    },
  },
  {
    id: 'idle', icon: 'alert', tone: 'warn',
    test(s, view) {
      if (s.tick < IDLE_FROM) return null;
      const idle = alive(s).filter((c) => isIdle(c) && view.idleSince.has(c.id) && s.tick - view.idleSince.get(c.id) >= IDLE_TICKS);
      if (!idle.length) return null;
      // v0.9.6: the reason names what the hold waits on (why.js), and the tap opens the Idle sheet
      const waits = [...new Set((safe(() => holdWaits(s, 9), []) || []).map((w) => w.short))].slice(0, 3);   // three pieces that lack wood are one 'wood'
      return { text: idle.length === 1 ? $t('alerts.isIdle', { v1: first(idle[0]) }) : $t('alerts.colonistsAreIdle', { length: idle.length }),
        why: waits.length ? $t('why.idleWhy', { list: waits.join(', ') }) : $t('alerts.nothingTheirRolesAllow'), target: { open: 'idle' } };
    },
  },
  {
    id: 'nodoctor', icon: 'heart', tone: 'warn',
    test(s) {
      if (!stage2(s)) return null;
      const hurt = alive(s).some((c) => bleeding(c) || infected(c) || c.hp.down);
      const k = WORK_IDS.indexOf('care');
      if (!hurt || alive(s).some((c) => !c.hp.down && c.prio[k] >= 1 && c.prio[k] <= 2)) return null;
      return { text: $t('alerts.noDoctorForThe'), why: $t('alerts.nobodyHasCareAt'), target: { open: 'work' } };
    },
  },
  {
    // the laws are on, the hold is big enough for a Warden of Law and has none: every case waits, and the hold feels it
    id: 'warden', icon: 'book', tone: 'warn',
    test(s) {
      const n = lawsOn(s) && wardenOpen(s) && !wardenOf(s) ? (s.colony.cases || []).filter((k) => k.st === 'open').length : 0;
      return n ? { text: $t('alerts.casesWait', { n }), why: $t('alerts.casesWaitWhy'), target: { open: 'justice' } } : null;
    },
  },
  {
    id: 'food', icon: 'food', tone: 'warn',
    test(s) {
      if (s.tick < TICKS_PER_DAY) return null;
      const d = safe(() => foodDays(s), 99);
      // STARVE: with no field of the player's own (a new hold starts with none: only the watch's provisions) the warning
      // comes earlier (5 days) and taps to the Grow zone tool
      const own = ownField(s);
      if (d >= (own ? 3 : 5)) return null;
      if (!own) { const n = Math.max(0, Math.floor(d)); return { text: n < 1 ? $t('alerts.foodRunsOutToday') : n === 1 ? $t('alerts.foodRunsOutOne') : $t('alerts.foodRunsOutField', { v1: n }), why: s.colony && s.colony.aid ? $t('alerts.foodFieldWhy') : $t('alerts.growCropsZonesGrow'), target: { tool: { kind: 'zone', op: 'new', type: 'grow' } } }; }
      return { text: $t('alerts.foodForDays', { v1: Math.max(0, Math.floor(d)) }), why: $t('alerts.growCropsZonesGrow'), target: { open: 'stock' } };
    },
  },
  {
    id: 'corpse', icon: 'skull', tone: 'warn',
    test(s) {
      if (!stage2(s)) return null;
      const it = s.items.find((x) => x && x.k === 'corpse');
      if (!it) return null;
      return { text: $t('alerts.theDeadLieUnburied'), why: $t('alerts.bury.' + graveReady(s)), target: { item: it.id, tile: D > 1 ? [it.x, it.y, it.z | 0] : [it.x, it.y] } };   // t-keys: alerts.bury.0 alerts.bury.1 alerts.bury.2
    },
  },
  {
    id: 'stockfull', icon: 'crate', tone: 'warn',
    test(s) {
      if (!stage2(s) || !s.rt.zoneFree || !s.rt.zoneFree.lists) return null;
      const stores = s.zones.filter((z) => z.type === 'stockpile');
      if (!stores.length) return null;
      const lists = s.rt.zoneFree.lists;
      const full = stores.every((z) => { const l = lists.find((x) => x.id === z.id); return l && l.cells.length === 0; });
      if (!full) return null;
      return { text: $t('alerts.stockpilesAreFull'), why: $t('alerts.haulersHaveNowhereTo'), target: { zone: stores[0].id } };
    },
  },
  {
    id: 'bed', icon: 'bed', tone: 'warn',
    test(s) {
      if (!stage2(s) || s.tick < TICKS_PER_DAY) return null;
      const all = s.bld.filter((b) => b && /bed|cot|bunk|bedroll|infirmary/.test(b.def)), beds = all.filter((b) => b.st === 'done').length;
      const n = alive(s).length;
      if (beds >= n) return null;
      const plan = all.length >= n ? all.find((b) => b.st !== 'done') : null;   // enough are planned: go to one, it says what it waits for
      if (plan) return { text: $t('alerts.withoutABed', { v1: n - beds }), why: $t('alerts.bedsPlanned'), target: { building: plan.id } };
      return { text: $t('alerts.withoutABed', { v1: n - beds }), why: $t('alerts.sleepingOnTheFloor'), target: { open: 'build' } };
    },
  },
  {
    id: 'trader', icon: 'merchant', tone: '',
    test(s) {
      const v = s.colony.trade && s.colony.trade.visits ? s.colony.trade.visits.find((x) => x.until > s.tick) : null;
      if (!v) return null;
      return { text: $t('alerts.aTraderIsHere'), why: $t('alerts.theyStayOneDay'), target: { open: 'trade' } };
    },
  },
  {
    // what to do next: the first of the next steps (ledger.js), once the coach has ended. The tap arms its tool.
    id: 'next', icon: 'crown', tone: '',
    test(s, view, x) {
      if (!x || !x.nextStep) return null;
      if (!view.stepIn) { view.step = x.nextStep(); view.stepIn = 2; }   // looked up every other second
      view.stepIn--;
      return view.step ? { text: $t('alerts.next', { what: view.step.text }), why: '', target: { step: view.step } } : null;
    },
  },
  {
    id: 'rumble', icon: 'alert', tone: 'bad',
    test(s) {
      const q = s.colony.world && s.colony.world.caveQ;
      if (!q || !q.length) return null;
      const i = q[0][0];
      return { text: $t('alerts.theRockIsRumbling'), why: $t('alerts.aRoofLostIts'), target: { tile: tileTarget(i) } };
    },
  },
]);

const KEY = (s) => 'ec2.snooze.' + (s.id || 'colony');
function loadSnooze(s) { try { const v = JSON.parse(localStorage.getItem(KEY(s)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } }
function saveSnooze(s, v) { try { localStorage.setItem(KEY(s), JSON.stringify(v)); } catch (_) { /* private mode: snoozes last this session */ } }

/** The alert tracker for one colony: update() once a second, list() for the stack. extra: see ALERT_RULES. */
export function alertTracker(s, extra = null) {
  const view = { idleSince: new Map() };
  let snooze = loadSnooze(s);
  let cur = [];
  let said = null;   // alert ids already announced (UI memory)
  return {
    view,
    update() {
      for (const c of s.col) {
        if (isIdle(c)) { if (!view.idleSince.has(c.id)) view.idleSince.set(c.id, s.tick); }
        else view.idleSince.delete(c.id);
      }
      const out = [];
      for (const r of ALERT_RULES) {
        if ((snooze[r.id] | 0) > s.tick) continue;
        const a = safe(() => r.test(s, view, extra));
        if (a) out.push({ id: r.id, icon: r.icon, tone: a.tone !== undefined ? a.tone : r.tone, text: a.text, why: a.why, target: a.target });
      }
      // 8.10: a new alert is said through the live region (the first update is the baseline, not news)
      if (said) { const fresh = out.filter((a) => !said.has(a.id)); if (fresh.length) announce(fresh.map((a) => a.text).join('. ')); }
      said = new Set(out.map((a) => a.id));
      cur = out;
      return out;
    },
    list: () => cur,
    snooze(id, ticks = TICKS_PER_DAY) { snooze[id] = s.tick + ticks; saveSnooze(s, snooze); cur = cur.filter((a) => a.id !== id); },
    key: () => cur.map((a) => `${a.id}:${a.tone}:${a.text}`).join('|'),
  };
}

/** Mood ring colour band for a colonist (portraits). */
export const moodPct = (c) => Math.max(0, Math.min(100, (c.mood || 0) / FIX));
void tileOf;
