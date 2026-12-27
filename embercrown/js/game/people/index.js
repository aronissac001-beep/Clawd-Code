// People (owner F): one entry point that plugs the people systems into the sim.
// Importing has no side effects; installPeople() registers tick systems, command appliers and the
// work hooks (speed, XP) that E's toil runner calls. A (sim setup) and J (determinism, bot) call
// it after resetBus(), like installWork().
//
// Stage 1a: skills, XP, traits and roles only (colonists do not eat, sleep or mope).
// Stage 1b: installPeople({ needs: true, mood: true, breaks: true, health: true }): Food, Rest and
// Light, the need / break / rest jobs through E's think hooks (needjobs.js), condition thoughts,
// the two minor breaks, simple health (clotting, bed rest, healing, starvation) and "A colonist died".
// Stage 2 (social: true) adds Joy and Warmth, every break and inspiration, Ember-touched, the full health
// rules (tending, infection, taint, illness, cold, cave-in and fire damage), death and burial with the
// (no Husks rise since v0.5.3), chats and lovers, room and surroundings thoughts, perks with letters, professions,
// schedules, squads and the 13 roles. It also turns on B's Stage 2 world rules (worldrec.setWorldStage)
// until A's installSim passes the stage to installWorld.
// The people stage (defs.inStage) is opts.stage, else '2' with social, '1b' with needs, else '1a'.

import { BUS, registerSystem, tickSystems } from '../core/bus.js';
import { setWorkHooks } from '../work/jobs.js';
import { workSpeed, awardXp, skillsDaySystem } from './skills.js';
import { needsSystem } from './needs.js';
import { moodSystem, setConditionThoughts, addThoughtAll } from './mood.js';
import { breaksSystem } from './breaks.js';
import { healthSystem, loadHealthBalance, setSimpleHealth } from './health.js';
import { installNeedJobs, fleeFlames } from './needjobs.js';
import { forageSystem, firewoodSystem, bandDefence, bandBind } from './forage.js';
import { setPeopleStage } from './defs.js';
import { socialSystem } from './social.js';
import { emberSystem } from './embertouch.js';
import { installRoleCommands } from './roles.js';
import { installDraftCommands } from './draft.js';
import { installPerkCommands, perkOnLevel } from './perks.js';
import { bindLevelHook, bindTalentHook, bindEffectHook, teachSystem } from './skills.js';
import { workEffectPct, toolSystem } from './effects.js';
import { talentWorkPct } from './talents.js';   // v0.11.2
import { installDeath, deathSystem } from './death.js';
import { caveInDamage, burnDamage } from './health.js';
import { pruneSquads } from './draft.js';
import { onCaveIn, bindRumbleLead } from '../world/support.js';
import { withGrant } from './perkrules.js';
import { TICKS_PER_HOUR } from '../core/time.js';
import { onBurn } from '../world/fire.js';
import { setWorldStage } from '../world/worldrec.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { installFamily, familySystem } from './family.js';
import { installCreeds } from './creed.js';
import { installTalk } from './talk.js';   // ---- v0.8 SOC (talk and thoughts)

export * as colonists from './colonists.js';
export * as skills from './skills.js';
export * as roles from './roles.js';
export * as needs from './needs.js';
export * as mood from './mood.js';
export * as breaks from './breaks.js';
export * as health from './health.js';
export * as social from './social.js';
export * as draft from './draft.js';
export * as perks from './perks.js';
export * as embertouch from './embertouch.js';
export * as joy from './joy.js';
export * as death from './death.js';
export * as surround from './surround.js';
export * as peoplerec from './peoplerec.js';
export * as needjobs from './needjobs.js';
export * as creed from './creed.js';
export { setPeopleContent, peopleStage } from './defs.js';
import { peopleStage } from './defs.js';

/** BUS.kill: everyone else takes "A colonist died" (a colonist victim only). */
function onKill(s, victim) { if (victim && Array.isArray(victim.sk)) addThoughtAll(s, 'colonist_died', victim.id); }

let offCave = null, offBurn = null;
/** Cave Sense (Mining 10): cracks show this many game hours before a cave-in. */
export const CAVE_SENSE_H = 2;
const has = (slot, name) => tickSystems().some((x) => x.slot === slot && x.name === name);
const reg = (slot, name, fn, order = 0) => { if (!has(slot, name)) registerSystem(slot, name, fn, order); };

/**
 * Register F's systems (idempotent).
 * @param {{ needs?: boolean, mood?: boolean, breaks?: boolean, health?: boolean, social?: boolean,
 *           ember?: boolean, commands?: boolean, workHooks?: boolean }} [opts]
 */
export function installPeople({ needs = false, mood = false, breaks = false, health = false, social = false, ember = false, commands = true, workHooks = true, stage = null, family = false } = {}) {
  setPeopleStage(stage || (social ? '2' : needs || mood || breaks || health ? '1b' : '1a'));
  setWorldStage(peopleStage());
  bindLevelHook(perkOnLevel);
  bindTalentHook(talentWorkPct);
  bindEffectHook(workEffectPct);
  if (workHooks) setWorkHooks({ speed: workSpeed, xp: awardXp });
  installNeedJobs(needs);
  setConditionThoughts(needs && mood);
  setSimpleHealth(health);
  if (health) loadHealthBalance();
  if (mood && !BUS.kill.includes(onKill)) BUS.kill.push(onKill);
  reg('needs', 'skills-day', skillsDaySystem, -10);
  if (needs) reg('needs', 'needs', needsSystem);
  if (needs) reg('needs', 'tools', toolSystem, 20);   // v0.11.2: the tools in the stores, lent out once an hour
  if (needs) reg('needs', 'forage', forageSystem, 30);   // STARVE: only on a hold with s.colony.aid (forage.js)
  if (needs) reg('needs', 'firewood', firewoodSystem, 31);   // STARVE: aid holds only (forage.js)
  if (social) reg('social', 'band', bandDefence, 26);   // STARVE: after the military tick; aid holds only
  if (mood) reg('mood', 'mood', moodSystem);
  if (breaks) reg('mood', 'breaks', breaksSystem, 10);
  if (ember) reg('mood', 'embertouch', emberSystem, 20);
  if (health) reg('health', 'health', healthSystem);
  if (health) reg('health', 'band-bind', bandBind, 10);   // STARVE: aid holds only (forage.js)
  if (social) {
    reg('social', 'social', socialSystem);
    reg('social', 'death', deathSystem, 10);
    reg('social', 'squads', (s) => { if (s.tick % TICKS_PER_DAY === 0) pruneSquads(s); }, 20);
    reg('spatial', 'teaching', teachSystem, 50);
    installDeath();
    installCreeds();
    installTalk();   // v0.8 SOC: the talk hook (quiet while TALK2 is off)
    bindRumbleLead((s) => (withGrant(s, 'caveSense').length ? CAVE_SENSE_H * TICKS_PER_HOUR : 0));
    if (!offCave) offCave = onCaveIn(caveInDamage);
    if (!offBurn) offBurn = onBurn((s, i, ids) => { burnDamage(s, i, ids); fleeFlames(s, i, ids); });   // (Z2b) and step out
  }
  if (commands) { installRoleCommands(); installDraftCommands(); installPerkCommands(); }
  // Stage Z2 (3.13): births, children and teens (after the work hooks: installFamily wraps them)
  if (family) { installFamily(); reg('social', 'family', familySystem, 30); }
}
