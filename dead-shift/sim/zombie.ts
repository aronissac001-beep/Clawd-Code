// The walking dead. A bite, a wait, a death, and somebody gets up again who is not quite the
// same. All numbers are SS14's (PendingZombieComponent, ZombieComponent, ZombieRuleComponent).
import data from '../content/ours/threats.json' with { type: 'json' };
import type { Hurt } from './content.ts';
import { TICK_RATE } from './move.ts';
import { BLOOD, IS_DEAD, armourOf, begin, heal, hurtBody, wounds } from './life.ts';
import { DOOR, HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { loose } from './crime.ts';
import { letGo, scatter } from './systems.ts';
import type { Round } from './round.ts';

export const Z = data.zombie;
export const undead = (e: Ent) => !!e.body?.life.zombie;
const mortal = (e: Ent) => !!e.body && !e.body.chassis && !e.body.life.zombie;

/** Something gets into them. Nothing happens for a while. */
export function infect(w: World, e: Ent, grace = Z.bitten, first = false): boolean {
  const l = e.body?.life; if (!l || !mortal(e) || l.immune || (l.rot && !first)) return false; l.rot = { at: w.ticks(grace), first }; w.log(e.id, first ? 'carries the infection' : 'was infected'); return true;
}
/** How likely a bite is to take: armour turns teeth as it turns knives. */
export function odds(w: World, e: Ent): number { let p = Z.chance; for (const a of armourOf(w, e)) for (const k in Z.armour) p *= 1 - (1 - (a[k] ?? 1)) * (Z.armour as Hurt)[k]; return Math.max(Z.least, Math.min(Z.chance, p)); }
/** After a claw has landed. */
export function bitten(w: World, a: Ent, t: Ent) {
  const l = t.body!.life; if (!mortal(t)) return;
  if (l.state) { if (!l.immune) { w.round?.count('turned', a.id); zombify(w, t); } return; }
  if (w.rng.chance(odds(w, t)) && infect(w, t)) w.round?.count('bitten', a.id);
  heal(w, a, { Blunt: -Z.heal, Slash: -Z.heal, Piercing: -Z.heal });
}
/** Once a second for anybody carrying it. */
export function sicken(w: World, e: Ent) {
  const l = e.body!.life, r = l.rot!; if (l.lost?.includes('head')) { l.rot = undefined; return; } if (l.state === IS_DEAD) return zombify(w, e); if (w.tick < r.at) return;
  if (!r.told && r.first) { r.told = true; w.tell(e.id, 'It is ready. You could let it happen now, from the Job page of your PDA.', 'warn'); }
  hurtBody(w, e, { Poison: Z.poison * (l.state ? Z.crit : 1) }, { armour: false, quiet: true }); if (!l.state && w.rng.chance(Z.warn)) w.tell(e.id, w.rng.pick(data.say.sick), 'warn');
}
/** Whether the first ones to carry it may let go of being alive. */
export const mayTurn = (w: World, e: Ent) => { const r = e.body?.life.rot; return !!r?.first && w.tick >= r.at && e.body!.life.state !== IS_DEAD; };
export function turnSelf(w: World, e: Ent): boolean { if (!mayTurn(w, e)) return false; w.log(e.id, 'let the infection have them'); zombify(w, e); return true; }
/** `strong` also protects from the next bite. Nothing helps the ones it began with. */
export function cure(w: World, e: Ent, strong: boolean) {
  const l = e.body!.life; if (l.zombie || l.rot?.first) return; if (l.rot) { l.rot = undefined; w.tell(e.id, 'The itch under your skin goes away.'); w.log(e.id, 'was cured of the infection'); w.round?.count('cured', e.id); } if (strong && !l.immune) { l.immune = true; w.tell(e.id, 'You feel oddly safe.'); }
}
export function zombify(w: World, e: Ent) {
  const b = e.body!, l = b.life; if (!mortal(e)) return; const first = !!l.rot?.first;
  l.rot = undefined; l.zombie = true; l.dmg = {}; l.state = 0; l.stam = 0; l.stunned = false; l.bleed = 0; l.blood = BLOOD; l.breath = 5; l.choking = false; l.alerts = []; l.asleep = 0; l.chem = {}; l.gut = {}; l.burning = false; l.fire = 0; l.internals = false; l.drowsy = l.trip = l.dazed = l.mute = 0; l.quick = 1;
  if (b.cuffs) loose(w, e); if (b.pulling) letGo(w, e); b.seat = 0; b.doing = null; b.ui = 0; b.downUntil = w.ticks(1); b.combat = true;
  for (const s of [...HANDS, 'gloves', 'ears']) { const it = w.get(HANDS.includes(s as any) ? b.hands[HANDS.indexOf(s as any)] : b.slots[s] ?? 0); if (it) w.toFloor(it, ...scatter(w, e.x, e.y)); }
  b.lookVer++; b.invVer++; w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'jerks, and gets up. Something else is looking out of their eyes.', x: e.x, y: e.y }); w.sound('groan', e.x, e.y, 1, 14); w.log(e.id, 'rose as a zombie');
  w.happenings.push({ k: 'rose', who: e.id }); const r = w.round; if (r) { r.plague = true; r.moment(`${b.name} got up again.`, true); r.join(e, 'zombie', first || !!r.teams.get(e.id)?.first); }
}
/** The dead need nothing: no air, no food, no warmth. They only mend. */
export function shamble(w: World, e: Ent) { const l = e.body!.life, f = l.state ? Z.mendCrit : 1; if (wounds(e) > 0) heal(w, e, Object.fromEntries(Object.entries(Z.mend).map(([k, v]) => [k, -v * f]))); if (!l.state && w.rng.chance(0.03)) w.sound('groan', e.x, e.y, 0.6, 10); }
/** Fingers in the gap. Bolts and welds hold; nothing else does. */
export function pry(w: World, a: Ent, d: Ent): boolean {
  if (!d.door || d.door.state !== DOOR.closed || a.body!.doing) return false; if (d.welded || d.bolt === 'shut') { w.tell(a.id, 'It will not move.', 'warn'); return false; }
  return begin(w, a, 'Clawing it open', Z.pry, () => { if (!d.door || d.welded || d.bolt === 'shut' || d.door.state !== DOOR.closed) return; d.door.state = DOOR.opening; d.door.until = w.ticks(0.4); d.busyUntil = w.ticks(5); w.refreshSolid(d); w.sound('metal_hit', d.x, d.y, 0.8, 12); }, d.id, 'crowbar');
}

/** The state of the station, looked at twice a minute. */
export function outbreak(r: Round) {
  if (!r.plague || r.w.tick % (Z.check * TICK_RATE) !== 7) return; const w = r.w, all = [...w.bodies].map((i) => w.get(i)!).filter((e) => !e.body!.chassis && e.body!.life.state !== IS_DEAD), dead = all.filter(undead), well = all.filter((e) => !undead(e)), healthy = well.filter((e) => !e.body!.life.rot || !r.teams.get(e.id)?.first);
  if (!dead.length) return; const f = dead.length / (dead.length + well.length); if (healthy.length === 1 && !r.warned) { r.warned = true; w.tell(healthy[0].id, data.say.alone, 'warn'); }
  if (!well.length) { r.moment('Nobody was left alive.', true); r.finish(); return; }
  if (f > Z.callAt && r.ship === 'idle') r.call('', '', { trip: Z.trip, say: data.say.plague, note: 'Head Office sent a shuttle for whoever was left.' });
}
export function verdict(r: Round): { head: string; text: string } {
  const w = r.w, all = [...w.bodies].map((i) => w.get(i)!).filter((e) => !e.body!.chassis), dead = all.filter((e) => undead(e) && e.body!.life.state !== IS_DEAD).length, well = all.filter((e) => !undead(e) && e.body!.life.state !== IS_DEAD), f = dead / Math.max(1, dead + well.length), E = data.end.zombies;
  const head = !dead ? E.none : f <= 0.25 ? E.few : f <= 0.5 ? E.half : f < 1 ? E.most : E.all; const n = well.length, last = n && n <= 2 * [...r.teams.values()].filter((t) => t.first && /infected|zombie/.test(t.k)).length ? ` Still alive: ${well.map((e) => e.body!.name).join(', ')}.` : '';
  return { head, text: `${dead ? `${Math.round(f * 100)}% of everybody on their feet was dead.` : 'There were no dead walking at the end.'}${last}` };
}
