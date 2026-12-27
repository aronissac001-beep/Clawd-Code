// The revenant: a ghost nobody can see until it does something. It drinks what is left in people
// who are not using it, and spends it on breaking lights, windows and nerves. Being hurt costs it
// the same thing. Numbers are SS14's (revenant.yml); words are ours, in content/ours/visitors.json.
import data from '../content/ours/visitors.json' with { type: 'json' };
import type { Hurt } from './content.ts';
import { hurtThing, hurtTile } from './combat.ts';
import { IS_DEAD, begin, hurtBody, sum } from './life.ts';
import { TICK_RATE } from './move.ts';
import { openDoor, openLocker } from './systems.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';

const D = data.revenant; type Trick = keyof typeof D.tricks;
export const ESSENCE = D.max;
export interface Ghost { max: number; stolen: number; seen: number; ready: Record<string, number>; knows: string[]; fed: number[]; /** All it has ever drunk. */ total: number }
const soul = (e: Ent): Ghost => (e.body!.ghost ??= { max: D.max, stolen: 0, seen: 0, ready: {}, knows: [], fed: [], total: 0 });
/** Not there, as far as anybody can tell. */
export const unseen = (w: World, e: Ent) => e.body!.beast === 'blob' || e.body!.beast === 'revenant' && soul(e).seen <= w.tick && e.body!.life.state !== IS_DEAD;
function appear(w: World, e: Ent, sec: number, still: number) { const g = soul(e); g.seen = Math.max(g.seen, w.ticks(sec)); e.body!.lookVer++; if (still) e.body!.downUntil = Math.max(e.body!.downUntil, w.ticks(still)); }
/** Harm costs it essence. Nothing touches what is not there. */
export function wisp(w: World, e: Ent, d: Hurt): number {
  if (unseen(w, e) || e.body!.life.state === IS_DEAD) return 0; const n = Math.max(0, sum(d)) * D.hurt, s = e.body!.wits!; s.sac -= n; w.happenings.push({ k: 'hit', id: e.id, kind: 'Cold' });
  if (s.sac <= 0) { e.body!.life.state = IS_DEAD; e.body!.life.diedAt = w.tick; e.body!.diedBeast = w.tick; e.body!.inside = -1; e.body!.lookVer++; w.create('Ectoplasm', e.x, e.y); w.sound('ethereal', e.x, e.y, 1, 14); w.log(e.id, 'came apart'); w.round?.moment('The revenant was laid to rest.', true); } return n;
}
/** What its own screen shows. */
export function spirit(w: World, e: Ent): object { const g = soul(e), s = e.body!.wits!; return { ess: Math.floor(s.sac), max: g.max, got: Math.floor(g.stolen), total: Math.floor(g.total), goal: D.goal, vis: g.seen > w.tick ? 1 : 0, tr: (Object.keys(D.tricks) as Trick[]).map((k) => { const t = D.tricks[k]; return [k, t.name, g.knows.includes(k) || !t.learn ? t.cost : -t.learn, g.ready[k] ?? 0]; }) }; }

export function haunt(w: World, a: Ent, what: string): boolean {
  const g = soul(a), s = a.body!.wits!, no = (t: string) => { w.tell(a.id, t, 'warn'); return false; }; if (a.body!.life.state === IS_DEAD || a.body!.downUntil > w.tick) return false; if (what === 'harvest') return harvest(w, a, no);
  if (!Object.hasOwn(D.tricks, what)) return false; const t = D.tricks[what as Trick];
  if (t.learn && !g.knows.includes(what)) { if (g.stolen < t.learn) return no(`You need ${t.learn} stolen essence to learn that.`); g.stolen -= t.learn; g.knows.push(what); w.tell(a.id, `You can ${t.name.toLowerCase()} now.`); return true; }
  if ((g.ready[what] ?? 0) > w.tick) return no('Not yet.'); if (s.sac <= t.cost) return no('You are too thin for that.'); if (w.blocked(Math.floor(a.x), Math.floor(a.y))) return no('Not from inside a wall.');
  s.sac -= t.cost; g.ready[what] = w.ticks(t.cool); appear(w, a, t.seen, t.still); w.sound('ethereal', a.x, a.y, 0.8, 14); const near = [...w.near(a.x, a.y, t.range)].filter((q) => q !== a && !q.holder && Math.hypot(q.x - a.x, q.y - a.y) <= t.range), r = w.rng;
  if (what === 'defile') {
    const x0 = Math.floor(a.x - t.range), y0 = Math.floor(a.y - t.range); let n = 0; for (let i = 0; i < 60 && n < 15; i++) { const x = x0 + r.int(Math.ceil(t.range * 2) + 1), y = y0 + r.int(Math.ceil(t.range * 2) + 1), k = w.inside(x, y) ? w.at(x, y) : 0, f = k && w.floorId(k); if (!f || f === 'Plating' || f === 'Lattice' || w.wall[k]) continue; w.setTile(k, { floor: 'Plating' }); n++; }
    for (let y = y0; y <= y0 + t.range * 2 + 1; y++) for (let x = x0; x <= x0 + t.range * 2 + 1; x++) if (w.wallAt(x, y) === 2) hurtTile(w, w.at(x, y), { Structural: D.glass }, undefined);
    for (const q of near) { if (q.locker && !q.pyre && !q.locker.open && r.chance(0.5)) { q.locker.locked = false; openLocker(w, q); } else if (q.def.item && r.chance(0.5)) { const an = r.range(0, 6.28); q.fly = { vx: Math.cos(an) * 8, vy: Math.sin(an) * 8, left: 6 }; w.moving.add(q.id); } else if (/light/i.test(q.p) && !q.def.item && !q.broken && r.chance(0.5)) hurtThing(w, q, { Blunt: 100 }); }
  } else if (what === 'overload') { for (const q of near) if (/light/i.test(q.p) && !q.def.item && !q.broken && q.powered !== false) { const v = [...w.near(q.x, q.y, 2)].find((p) => p.body && !p.body.beast && !p.body.inside && p.body.life.state === 0); hurtThing(w, q, { Blunt: 100 }); w.sound('sparks', q.x, q.y, 0.9, 10); if (v) { hurtBody(w, v, { Shock: 15 }, { by: a }); w.fall(v, 2); } } }
  else if (what === 'malfunction') { for (const q of near) if ((q.door && !q.def.door!.firelock && !q.bolt) || (q.locker && !q.pyre)) { q.emagged = true; if (q.locker) q.locker.locked = false; if (q.door?.state === DOOR.closed && q.powered !== false && !q.welded) openDoor(w, q); w.sound('sparks', q.x, q.y, 0.6, 8); w.touch(q); } }
  w.log(a.id, `used ${t.name.toLowerCase()}`); return true;
}
const meal = (w: World, a: Ent, g: Ghost) => { let best: Ent | undefined, bd = 1.7; for (const t of w.near(a.x, a.y, 2)) { if (!t.body || t === a || t.body.beast || t.body.chassis || t.body.inside || t.body.bones || g.fed.includes(t.id) || (!t.body.life.state && t.body.life.asleep <= w.tick)) continue; const d = Math.hypot(t.x - a.x, t.y - a.y); if (d < bd) { bd = d; best = t; } } return best; };
function harvest(w: World, a: Ent, no: (s: string) => boolean): boolean {
  const g = soul(a), t = meal(w, a, g); if (!t) return no('There is nobody here who has stopped using theirs.'); if (w.blocked(Math.floor(a.x), Math.floor(a.y))) return no('Not from inside a wall.');
  return begin(w, a, 'Feeling for a soul', D.search, () => { const dead = t.body!.life.state === IS_DEAD, n = (dead ? D.yield[0] : D.yield[1]) * w.rng.range(0.6, 1.3);
    appear(w, a, D.eat + 1, 0); w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'lifts off the floor, shaking.', x: t.x, y: t.y }); w.sound('ethereal', a.x, a.y, 1, 16);
    begin(w, a, 'Drinking', D.eat, () => { if (Math.hypot(t.x - a.x, t.y - a.y) > 2 || g.fed.includes(t.id)) return; g.fed.push(t.id); g.max += D.more; g.stolen += n; a.body!.wits!.sac = Math.min(g.max, a.body!.wits!.sac + n); g.total += n; if (!dead) hurtBody(w, t, { Cold: 200 }, { by: a, armour: false }); w.round?.moment(`Something drank what was left of ${t.body!.name}.`, true); }, t.id); }, t.id);
}
/** Twenty times a second, whoever is in there. An empty one follows its hunger, straight through the walls. */
export function drift(w: World, e: Ent) {
  const g = soul(e), s = e.body!.wits!, b = e.body!; if (g.seen && g.seen <= w.tick) { g.seen = 0; b.lookVer++; } if (w.tick % TICK_RATE === 0) s.sac = Math.min(g.max, s.sac + D.gain);
  if (b.played || b.doing || b.downUntil > w.tick) return;
  if (w.tick >= s.think) {
    s.think = w.tick + 20 + w.rng.int(20); const folk = [...w.near(e.x, e.y, 9)].filter((t) => t.body && t !== e && !t.body.beast && !t.body.life.state && Math.hypot(t.x - e.x, t.y - e.y) < 9), seen = g.seen > w.tick;
    if (seen) { const n = folk[0]; if (n) s.from = [e.x + (e.x - n.x) * 3, e.y + (e.y - n.y) * 3]; }
    else {
      for (const k of Object.keys(D.tricks)) { const t = D.tricks[k as Trick]; if (t.learn && !g.knows.includes(k) && g.stolen >= t.learn) haunt(w, e, k); }
      const food = [...w.bodies].map((i) => w.get(i)!).filter((t) => t.body && t.body.life.state && !t.body.chassis && !t.body.inside && !t.body.bones && !g.fed.includes(t.id)).sort((p, q) => Math.hypot(p.x - e.x, p.y - e.y) - Math.hypot(q.x - e.x, q.y - e.y))[0];
      if (food) { s.from = [food.x, food.y]; if (Math.hypot(food.x - e.x, food.y - e.y) < 1.4 && !folk.length) { haunt(w, e, 'harvest'); return; } }
      else if (Math.hypot(s.from[0] - e.x, s.from[1] - e.y) < 1.5) { const t = w.rng.pick([...w.bodies]); const q = w.get(t)!; s.from = [q.x + w.rng.range(-4, 4), q.y + w.rng.range(-4, 4)]; }
      if (folk.length && s.sac > g.max * 0.75 && w.rng.chance(0.12)) for (const k of w.rng.shuffle(Object.keys(D.tricks))) if (g.knows.includes(k) && haunt(w, e, k)) return;
    }
  }
  const dx = s.from[0] - e.x, dy = s.from[1] - e.y, d = Math.hypot(dx, dy); if (d < 0.6) return; const v = (g.seen > w.tick ? D.speed * 0.8 : D.speed * 0.6) / TICK_RATE; w.moveTo(e, Math.max(1, Math.min(w.w - 1, e.x + (dx / d) * v)), Math.max(1, Math.min(w.h - 1, e.y + (dy / d) * v))); e.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 3) : dy > 0 ? 0 : 1;
}
