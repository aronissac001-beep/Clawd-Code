// The rest of the spellbook: wands and what flies out of them, bodies exchanged, faces that cannot be
// taken off, things that get up and walk, and gifts for the whole station. Costs, charges, cooldowns
// and damage are SS14's (wands.yml, staves.yml, event_spells.yml), in content/ours/visitors.json.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { spawnBeast } from './beasts.ts';
import { PRECIOUS } from './blast.ts';
import { PROTOS } from './content.ts';
import { GIFTS } from './gifts.ts';
import { BLOOD, IS_DEAD, heal, hurtBody, revive } from './life.ts';
import { morph } from './morph.ts';
import { letGo, scatter } from './systems.ts';
import type { Eid, Ent, World } from './world.ts';

interface Wand { n: number; do: string; colour: number; /** Seconds for one charge to come back. */ back?: number }
export const WANDS = data.wands as Record<string, Wand>;
const S = data.spells;

/** Every charge a wand can hold, for whatever fills it up. */
export const wandful = (e: Ent) => WANDS[e.p]?.n;
/** A wand or staff goes off. The charge is already spent. */
export function zap(w: World, a: Ent, g: Ent, ang: number, target: Eid) {
  const d = WANDS[g.p], dx = Math.cos(ang), dy = Math.sin(ang), x = a.x + dx * 0.4, y = a.y + dy * 0.4; w.sound('laser', a.x, a.y, 0.8, 14); w.log(a.id, `used the ${g.def.name}`); if (d.back && !g.busyUntil) g.busyUntil = w.ticks(d.back); if (d.back) w.wands.add(g.id);
  if (d.do === 'fireball') { const v = GIFTS.fireball.speed!; w.flames.push({ x, y, vx: dx * v, vy: dy * v, at: w.tick, left: w.ticks(2.5), by: a.id, ball: true }); w.happenings.push({ k: 'shot', x, y, a: ang, d: v, kind: 5 }); return; }
  w.happenings.push({ k: 'shot', x, y, a: ang, d: S.speed, kind: d.colour }); w.shots.push({ x, y, vx: dx * S.speed, vy: dy * S.speed, left: 40, by: a.id, lag: a.body!.lag, at: target, damage: {}, stamina: 0, hex: d.do });
}
/** Charges come back to the staffs that have it in them. */
export function wandTick(w: World) { for (const id of w.wands) { const g = w.get(id), d = g && WANDS[g.p]; if (!g || !d?.back || (g.rounds ?? 0) >= d.n) { w.wands.delete(id); if (g) g.busyUntil = 0; continue; } if (w.tick >= (g.busyUntil ?? 0)) { g.rounds = (g.rounds ?? 0) + 1; g.busyUntil = w.ticks(d.back); const o = w.owner(g); if (o.body) o.body.invVer++; } } }
/** Things that magic catches on and bullets do not. True if it did. */
export function hexThing(w: World, s: { hex?: string; x: number; y: number; by: Eid; at: Eid }): boolean {
  if (s.hex !== 'animate') return false; for (const t of [...w.near(s.x, s.y, 0.6)]) if (!t.body && !t.holder && t.id !== s.by && Math.hypot(t.x - s.x, t.y - s.y) < 0.5 && (t.id === s.at || !t.def.item) && animate(w, t, w.get(s.by))) return true; return false;
}
/** A wall or a shut door in the way of it. */
export function hexTile(w: World, s: { hex?: string; by: Eid }, k: number, d?: Ent) {
  if (s.hex !== 'door') return; const x = k % w.w, y = Math.floor(k / w.w); if (x < 2 || y < 2 || x > w.w - 3 || y > w.h - 3 || (d && (/External|Shuttle|Blast/.test(d.p) || d.p === 'WoodDoor'))) return;
  if (d) { w.doors.delete(d.id); w.remove(d); w.refreshSolid(d); } else w.setTile(k, { wall: null, grille: 0, floor: w.floor[k] ? undefined : 'Plating' }); const e = w.create('WoodDoor', x + 0.5, y + 0.5); w.refreshSolid(e); w.sound('forcewall', x + 0.5, y + 0.5, 0.9, 12);
}
/** Somebody in the way of it. */
export function hexBody(w: World, s: { hex?: string; by: Eid }, t: Ent) {
  const b = t.body!, by = w.get(s.by), name = w.nameOf(t);
  if (s.hex === 'carp' || s.hex === 'monkey') { if (by) b.life.byId = by.id; hurtBody(w, t, { Poison: S.sting }, { by, quiet: true }); const q = morph(w, t, s.hex === 'carp' ? 'magicarp' : 'monkey', { harm: true }); if (!q) return; w.sound('forcewall', t.x, t.y, 0.8, 12); w.happenings.push({ k: 'emote', who: q.id, name, text: s.hex === 'carp' ? 'is a fish.' : 'is an ape.', x: t.x, y: t.y }); w.round?.moment(`${b.name} was turned into ${s.hex === 'carp' ? 'a carp' : 'a monkey'}.`, true); }
  else if (s.hex === 'cluwne') cluwne(w, t, by);
  else if (s.hex === 'death') { hurtBody(w, t, { Poison: S.death }, { by, armour: false }); w.sound('smite', t.x, t.y, 0.8, 14); }
  else if (s.hex === 'mend') { heal(w, t, Object.fromEntries(Object.keys(b.life.dmg).map((k) => [k, -S.mend]))); b.life.bleed = 0; b.life.blood = BLOOD; if (b.life.state === IS_DEAD) revive(w, t); w.sound('recover', t.x, t.y, 0.8, 10); w.tell(t.id, 'It is as if nothing had ever happened to you.'); }
  else if (s.hex === 'locker') { if (b.beast || b.eye || b.inside) return; if (b.pulling) letGo(w, t); const l = w.create('ClosetToolFilled', t.x, t.y); for (const i of [...(l.items ?? [])]) { const q = w.get(i); if (q) w.remove(q); } l.items = []; l.locker!.open = false; l.welded = true; l.label = 'cursed closet'; b.seat = 0; b.doing = null; b.inside = l.id; b.lookVer++; w.refreshSolid(l); w.touch(l); w.sound('locker_close', t.x, t.y, 0.9, 12); w.tell(t.id, 'It is dark, and it smells of varnish.', 'warn'); }
}

// ---- things that get up ------------------------------------------------------------------------
const STAYS = /^(Gravity|Anomaly|Teg|Xeno|Nuclear|Computer(Comms|Emergency)|Cable|Gas(?!Canister)|APC|SMES|Substation|Spawn|Puddle|WallForce)/;
/** It has legs now, or at least intentions. Whoever woke it is spared. */
export function animate(w: World, t: Ent, by?: Ent): boolean {
  if (t.body || t.holder || t.door || t.nuke || PRECIOUS.test(t.p) || STAYS.test(t.p) || t.crop || t.fixed || !(t.def.item || t.locker || t.def.hp)) return false;
  if (t.locker) for (const set of [w.bodies, w.beasts]) for (const id of set) { const e = w.get(id)!; if (e.body!.inside === t.id) e.body!.inside = 0; } for (const id of [...w.bodies]) { const e = w.get(id)!; if (e.body!.seat === t.id) e.body!.seat = 0; if (e.body!.ui === t.id) e.body!.ui = 0; if (e.body!.pulling === t.id) letGo(w, e); }
  const e = spawnBeast(w, 'animated', t.x, t.y, { name: `living ${t.def.name}`, ...(by && { boss: by.id }) }), s = e.body!.wits!; s.as = t.p; s.pal = true; s.order = 'loose'; w.put(t, e, '_core'); w.refreshSolid(t); w.touch(t); w.sound('laser', e.x, e.y, 0.9, 12); w.happenings.push({ k: 'emote', who: e.id, name: e.body!.name, text: 'gets up.', x: e.x, y: e.y }); return true;
}
/** Beaten back into being a thing. */
export function settleDown(w: World, e: Ent) { const t = w.get(e.body!.slots._core); if (t) { w.toFloor(t, Math.floor(e.x) + 0.5, Math.floor(e.y) + 0.5); w.refreshSolid(t); w.touch(t); } e.body!.inside = -1; w.fleeting.set(e.id, w.tick + 2); w.sound('metal_break', e.x, e.y, 0.8, 12); }

// ---- the face that does not come off ----------------------------------------------------------------
const GARB: Record<string, string> = { mask: 'ClothingMaskCluwne', jumpsuit: 'ClothingUniformJumpsuitCluwne', shoes: 'ClothingShoesCluwne', gloves: 'ClothingHandsGlovesCluwne' };
export function cluwne(w: World, t: Ent, by?: Ent): boolean {
  const b = t.body!; if (b.beast || b.chassis || b.eye || b.cluwne || b.life.state === IS_DEAD) return false; if (by) b.life.byId = by.id;
  for (const [slot, p] of Object.entries(GARB)) { const old = w.get(b.slots[slot]); if (old) { if (old.fixed) w.remove(old); else w.toFloor(old, ...scatter(w, t.x, t.y)); } const it = w.create(p, t.x, t.y); w.put(it, t, slot); it.fixed = t.id; }
  b.cluwne = w.tick; b.lookVer++; b.invVer++; w.sound('horn', t.x, t.y, 1, 16); w.tell(t.id, 'Something wet closes over your face. It is your face now.', 'warn'); w.log(t.id, 'was made a cluwne'); w.round?.moment(`${b.name} was cursed, and could not stop honking.`, true); return true;
}
/** What is left of their speech. */
export const garble = (w: World, text: string) => text.split(' ').map((q) => (w.rng.chance(0.55) ? w.rng.pick(S.honks) : q)).join(' ');
/** Once a second: they honk, they fall over, and it lets them go only when they die. */
export function curseTick(w: World) {
  for (const id of w.bodies) { const e = w.get(id)!, b = e.body!; if (!b.cluwne) continue;
    if (b.life.state === IS_DEAD) { for (const slot of Object.keys(GARB)) { const it = w.get(b.slots[slot]); if (it?.fixed === e.id && it.p === GARB[slot]) w.remove(it); } b.cluwne = 0; b.lookVer++; b.invVer++; heal(w, e, S.mercy); continue; }
    if (b.inside || b.life.state || !w.rng.chance(S.fit)) continue; if (w.rng.chance(S.knock)) { w.sound('horn', e.x, e.y, 1, 16); w.fall(e, 2); w.happenings.push({ k: 'emote', who: id, name: w.nameOf(e), text: 'honks, and falls over their own shoes.', x: e.x, y: e.y }); } else { w.sound('horn', e.x, e.y, 0.6, 10); w.happenings.push({ k: 'emote', who: id, name: w.nameOf(e), text: w.rng.pick(S.giggles), x: e.x, y: e.y }); } }
}

// ---- somebody else's body ----------------------------------------------------------------------------
const FLESH = ['name', 'look', 'hands', 'active', 'slots', 'life', 'cuffs', 'guise', 'bones', 'implants', 'bloody', 'mark', 'eaten', 'cluwne', 'downUntil', 'slowUntil', 'seat', 'inside', 'dent'] as const;
/** Everything that is flesh, or is worn on it, changes places; whoever was thinking in there does not. */
export function exchange(w: World, a: Ent, t: Ent) {
  for (const e of [a, t]) { const b = e.body!; if (b.pulling) letGo(w, e); if (e.pulledBy) { const p = w.get(e.pulledBy); if (p) letGo(w, p); } b.doing = null; b.ui = 0; b.aim = null; b.queued = null; b.trail = []; }
  const p = a.body! as unknown as Record<string, unknown>, q = t.body! as unknown as Record<string, unknown>; for (const k of FLESH) { const v = p[k]; p[k] = q[k]; q[k] = v; }
  for (const e of [a, t]) { const b = e.body!; for (const i of [...b.hands, ...Object.values(b.slots)]) { const it = w.get(i); if (it) { it.holder = e.id; if (it.fixed) it.fixed = e.id; } } }
  const [x, y, d] = [a.x, a.y, a.dir]; w.moveTo(a, t.x, t.y); a.dir = t.dir; w.moveTo(t, x, y); t.dir = d; const v = Math.max(a.body!.lookVer, t.body!.lookVer) + 1; a.body!.lookVer = v; t.body!.lookVer = v + 1; for (const e of [a, t]) { e.body!.invVer += 100; w.happenings.push({ k: 'shape', from: e.id, to: e.id }); }
}
export function mindSwap(w: World, a: Ent, t: Ent, no: (s: string) => boolean): boolean {
  const b = t.body!; if (b.beast || b.chassis || b.eye || b.inside || b.slots._mech || a.body!.slots._mech) return no('There is no mind in there that would fit.'); if (b.life.state === IS_DEAD) return no('Nobody is in there.'); if (/MobMindShield/.test(b.job)) return no('It slides off them.');
  exchange(w, a, t); for (const e of [a, t]) { w.fall(e, S.reel); e.body!.life.stunned = true; e.body!.life.stam = 100; e.body!.life.stamAt = w.tick; w.tell(e.id, 'These are not your hands.', 'warn'); w.sound('laser', e.x, e.y, 0.9, 12); } w.round?.moment(`${a.body!.name} and ${b.name} woke up as one another.`, true); return true;
}

// ---- for everybody ------------------------------------------------------------------------------------------
const crewed = (w: World) => [...w.bodies].map((i) => w.get(i)!).filter((e) => e.body!.life.state !== IS_DEAD && !e.body!.chassis && !e.body!.eye);
/** One at the feet of everybody alive. */
export function largesse(w: World, kind: 'guns' | 'magic'): boolean {
  const pool = (S[kind] as string[]).filter((p) => PROTOS[p]); for (const e of crewed(w)) { const p = w.rng.pick(pool), it = w.create(p, e.x, e.y); w.toFloor(it, ...scatter(w, e.x, e.y, 0.5)); w.sound('blink', e.x, e.y, 0.5, 6); w.tell(e.id, `There is ${/^[aeiou]/i.test(it.def.name) ? 'an' : 'a'} ${it.def.name} on the floor in front of you. It was not there before.`); }
  w.announce('Hazard desk', S.say[kind], 'bad', 'magic', ''); w.round?.moment(kind === 'guns' ? 'Somebody gave everyone aboard a gun.' : 'Somebody gave everyone aboard a little magic.', true); return true;
}
export function thin(w: World): boolean { w.thin = !w.thin; for (const e of crewed(w)) w.tell(e.id, w.thin ? 'The air is full of people who are not there.' : 'It is quiet again.'); return true; }
