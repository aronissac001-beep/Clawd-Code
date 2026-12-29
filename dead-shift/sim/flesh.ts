// The rest of what a changeling can do with a body, its own or somebody else's: a shape nobody would
// mistake for a person, an arm grown on a stranger, a cocoon, and one way out when there is nothing
// left to save. Costs, times and damage are SS14's (Catalog/Changeling, ChangelingHorrorComponent and
// friends), in content/ours/visitors.json.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { clearLine } from './actions.ts';

import type { Form, GiftDef, Gifts } from './gifts.ts';
import { settle } from './implants.ts';
import { BLOOD, IS_DEAD, begin, die, heal } from './life.ts';
import { morph } from './morph.ts';
import { TICK_RATE } from './move.ts';
import { exchange } from './spells.ts';
import { letGo, scatter } from './systems.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';
import { undead } from './zombie.ts';

const F = data.flesh;
type No = (s: string) => boolean;
const WORN = ['jumpsuit', 'shoes', 'gloves', 'outer', 'belt', 'back', 'neck', 'ears', 'eyes', 'mask', 'head'];
/** What somebody looked like, down to their shoes. */
export const formOf = (w: World, e: Ent): Form => ({ name: e.body!.name, look: { ...e.body!.look }, worn: Object.fromEntries(WORN.map((s) => [s, w.get(e.body!.slots[s])?.p ?? '']).filter((q) => q[1])) });
/** The clothes a changeling has grown where they wear none. */
export const grown = (e: Ent): Record<string, string> | undefined => (e.body!.gifts?.on.flesh ? (e.body!.guise ?? e.body!.gifts.forms[0])?.worn : undefined);

export function flesh(w: World, a: Ent, g: Gifts, id: string, no: No): boolean {
  const b = a.body!, role = w.round?.roles.get(a.id);
  if (id === 'flesh' || id === 'fakeshield' || id === 'night' || id === 'sense') { g.on[id] = !g.on[id]; b.lookVer++; return true; }
  if (id === 'mimic') { if (!b.slots._mask) settle(w, a, 'VoiceMaskImplant'); const t = w.get(b.slots._mask); if (!t) return false; b.ui = t.id; return true; }
  if (id === 'horror') {
    const dna = role?.tc ?? 0; if ((role?.tally.eat ?? 0) < F.horror.eaten) return no(`You have not eaten enough of them for that. ${F.horror.eaten} would do.`); if (dna < F.horror.least) return no(`It burns DNA to stay like that, and you have ${dna}. You need ${F.horror.least}.`); if (b.cuffs) b.cuffs = undefined;
    heal(w, a, F.horror.heal); b.life.bleed = 0; b.life.blood = Math.min(BLOOD, b.life.blood + 150); b.life.stunned = false; b.life.stam = 0; const q = morph(w, a, 'horror', { sec: F.horror.grace + dna * F.horror.per }); if (!q) return no('Not here.'); role!.tc = 0; w.sound('roar', a.x, a.y, 1, 24); w.sound('devour', a.x, a.y, 1, 16);
    w.happenings.push({ k: 'emote', who: q.id, name: w.nameOf(a), text: 'comes open from the collar down, and what steps out is much too big to have been in there.', x: a.x, y: a.y }); w.round?.moment('A thing tore its way out of somebody.', true); return true;
  }
  if (id === 'lastresort') {
    if (!(role?.tally.eat ?? 0)) return no('You have to have eaten somebody first.'); if ((g.ready.sure ?? 0) < w.tick) { g.ready.sure = w.ticks(5); return no('This is the end of this body. You will need a dead one to move into. Tap again if you mean it.'); }
    for (const s of [...HANDS.map((_, i) => b.hands[i]), ...Object.values(b.slots)]) { const it = w.get(s); if (it && !it.fixed && !it.slot.startsWith('_')) w.toFloor(it, ...scatter(w, a.x, a.y, 0.7)); } b.guise = undefined; const at = [a.x, a.y]; w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: 'bursts. Something the size of a cat runs out of what is left.', x: a.x, y: a.y });
    const q = morph(w, a, 'headslug'); if (!q) return no('Not here.'); q.body!.name = 'headslug'; q.body!.lookVer++; b.cluwne = 0; w.sound('splat', at[0], at[1], 1, 16); w.round?.moment(`${b.name} burst.`, true); return true;
  }
  return false;
}
/** With somebody at the end of it. */
export function fleshOn(w: World, a: Ent, id: string, d: GiftDef, t: Ent, no: No): boolean {
  const b = t.body!;
  if (id === 'bladesting') { if (b.beast || b.chassis || undead(t)) return no('Nothing would grow on that.'); const now = b.life.state > 0; b.sprout = { at: now ? w.tick : w.ticks(F.sprout.wait), last: now ? F.sprout.down : F.sprout.up }; w.tell(t.id, now ? 'Your arm is not listening to you.' : 'Something pricks you.', 'warn'); b.life.byId = a.id; void d; return true; }
  if (id === 'tomb') {
    if (b.life.state !== IS_DEAD) return no('They are still moving.'); if (b.beast || b.chassis || b.inside || b.ash) return no('That would not keep.'); return begin(w, a, 'Wrapping them up', F.tomb.sec, () => { if (b.inside || b.life.state !== IS_DEAD || Math.hypot(t.x - a.x, t.y - a.y) > 2) return; if (t.pulledBy) { const p = w.get(t.pulledBy); if (p) letGo(w, p); }
      const c = w.create('ChangelingFleshCocoon', Math.floor(t.x) + 0.5, Math.floor(t.y) + 0.5); c.rounds = b.eaten ? 0 : F.tomb.first; c.busyUntil = w.ticks(F.tomb.every); b.inside = c.id; b.eaten = true; b.lookVer++; w.cocoons.add(c.id); w.sound('devour', c.x, c.y, 0.8, 9); w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: `draws a skin over ${w.nameOf(t)}.`, x: a.x, y: a.y }); w.log(a.id, `wrapped ${b.name} in a cocoon`); w.touch(c); }, t.id);
  } return false;
}
/** A changeling's own hand on a cocoon takes what has gathered; anybody else only finds out that it is warm. */
export function milk(w: World, a: Ent, t: Ent): boolean { const r = w.round?.roles.get(a.id); if (a.body!.gifts?.kind !== 'ling' || !r) { w.tell(a.id, 'It is warm, and it gives a little. There is somebody in it.', 'warn'); return false; } const n = Math.floor(t.rounds ?? 0); if (!n) { w.tell(a.id, 'Nothing has gathered yet.'); return false; } t.rounds = 0; r.tc += n; w.sound('splat', t.x, t.y, 0.4, 6); w.tell(a.id, `${n} DNA.`); w.happenings.push({ k: 'role', to: a.id }); return true; }

/** Once a second: cocoons fill, arms come and go. */
export function fleshTick(w: World) {
  for (const id of w.cocoons) { const c = w.get(id); if (!c) { w.cocoons.delete(id); continue; } if (w.tick >= (c.busyUntil ?? 0)) { c.busyUntil = w.ticks(F.tomb.every); c.rounds = Math.min(F.tomb.most, (c.rounds ?? 0) + 1); } }
  for (const id of w.bodies) {
    const e = w.get(id)!, b = e.body!, s = b.sprout; if (!s || w.tick < s.at) continue;
    if (!s.item) { const h = w.get(b.hands[b.active]); if (h?.fixed) { b.sprout = undefined; continue; } if (h) w.toFloor(h, ...scatter(w, e.x, e.y)); const it = w.create('ArmbladeDull', e.x, e.y); w.put(it, e, HANDS[b.active]); it.fixed = id; s.item = it.id; s.at = w.ticks(s.last); b.invVer++; b.lookVer++; w.sound('armblade', e.x, e.y, 0.7, 9); w.happenings.push({ k: 'emote', who: id, name: w.nameOf(e), text: 'has a blade where an arm was, and looks as surprised as anybody.', x: e.x, y: e.y }); }
    else { const it = w.get(s.item); if (it) w.remove(it); b.sprout = undefined; b.invVer++; b.lookVer++; w.sound('armblade', e.x, e.y, 0.5, 7); w.tell(id, 'It folds away. It is an arm again.'); }
  }
}

// ---- out of a slug, and into somebody ------------------------------------------------------------------------
/** The nearest of the dead within reach that would do. */
export const vessel = (w: World, q: Ent, r = 1.5) => [...w.near(q.x, q.y, r)].filter((t) => t.body && !t.body.beast && !t.body.chassis && !t.body.inside && !t.body.ash && !t.body.bones && t.body.life.state === IS_DEAD && Math.hypot(t.x - q.x, t.y - q.y) < r && clearLine(w, q.x, q.y, t.x, t.y)).sort((s, t) => Math.hypot(s.x - q.x, s.y - q.y) - Math.hypot(t.x - q.x, t.y - q.y))[0];
export function burrowIn(w: World, q: Ent, no: No): boolean {
  const t = vessel(w, q), a = w.get(q.body!.wits!.was?.id ?? 0); if (!a?.body?.gifts) return no('There is nobody in you to move.'); if (!t) return no('You need a body nobody is using.'); w.sound('devour', q.x, q.y, 0.6, 8);
  return begin(w, q, 'Climbing in', F.slug.sec, () => { if (t.body!.life.state !== IS_DEAD || t.body!.inside || Math.hypot(t.x - q.x, t.y - q.y) > 2 || q.body!.inside) return; const g = a.body!.gifts!, was = q.body!.wits!.was!, name = t.body!.name;
    // What it was is used up; whoever lay here is somewhere else now, and that body is the changeling's.
    a.body!.inside = 0; delete q.body!.wits!.was; q.body!.inside = -1; w.fleeting.set(q.id, w.tick + 3); w.happenings.push({ k: 'shape', from: q.id, to: was.id }); exchange(w, a, t); const old = t.body!; if (old.life.state !== IS_DEAD) die(w, t); old.ash = true; old.inside = -1; old.lookVer++;
    if (!g.forms.some((f) => f.name === name)) g.forms.push(formOf(w, a)); { const i = g.forms.findIndex((f) => f.name === name); const [f] = g.forms.splice(i, 1); g.forms.unshift(f); } a.body!.life.immune = true; g.stasis = w.ticks(Math.min(data.ling.stasis[2], data.ling.stasis[0])); w.log(a.id, `moved into ${name}`); w.tell(a.id, `You are ${name} now, when they get up.`); }, t.id);
}
/** On its own a slug wants one thing. True if it is busy with it. */
export const slugWants = (w: World, q: Ent): Ent | undefined => vessel(w, q, 9);
/** The sound of it takes things out of people's hands. */
export function screech(w: World, q: Ent, no: No): boolean {
  const s = q.body!.wits!; if (w.tick < s.hot) return no(`Not yet. ${Math.ceil((s.hot - w.tick) / TICK_RATE)} seconds.`); s.hot = w.ticks(F.screech.cool); w.sound('roar', q.x, q.y, 1, 30); w.happenings.push({ k: 'boom', x: q.x, y: q.y, r: -F.screech.range });
  for (const t of [...w.near(q.x, q.y, F.screech.range)]) { const b = t.body; if (!b || t === q || b.inside || b.eye || b.life.state || Math.hypot(t.x - q.x, t.y - q.y) > F.screech.range) continue; b.slowUntil = w.ticks(F.screech.slow); if (b.chassis || b.beast) continue; const it = w.get(b.hands[b.active]); if (it && !it.fixed) { w.toFloor(it, ...scatter(w, t.x, t.y)); b.invVer++; b.lookVer++; } if (w.rng.chance(F.screech.fall)) w.fall(t, 2); } return true;
}

