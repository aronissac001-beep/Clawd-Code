// Being something else for a while. The person is put away inside what they have become, clothes and
// all, and comes out again when it dies, when time is up or when they choose to. Whoever was playing
// them plays that instead; with nobody playing, it follows its own nature. An immovable rod is the
// same thing in a straight line. Numbers are SS14's, in content/ours/beasts.json and visitors.json.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { SAY, kindOf, spawnBeast } from './beasts.ts';
import { hurtThing, hurtTile } from './combat.ts';
import { land } from './gifts.ts';
import { DEAD, IS_DEAD, begin, heal, hurtBody } from './life.ts';
import { DT } from './move.ts';
import { letGo } from './systems.ts';
import type { Eid, Ent, World } from './world.ts';

export interface Shape { id: Eid; /** The tick it ends by itself; 0 for never. */ until: number; /** Knocked out of it by a bad enough beating. */ crit?: boolean; /** Wounds go both ways. */ harm?: boolean }
export interface Rod { vx: number; vy: number; hit: Eid[]; until: number; /** Nothing is left of whoever it meets, nor of the deck. */ gib?: boolean }
const R = data.rod;

/** Put away inside something they have become: nothing reaches them there. */
export const tucked = (w: World, e: Ent) => { const h = e.body!.inside > 0 ? w.get(e.body!.inside) : undefined; return h?.body?.wits?.was?.id === e.id; };
/** Turns somebody into one of these. Null if they are not in a state for it. */
export function morph(w: World, e: Ent, key: string, o: { sec?: number; crit?: boolean; harm?: boolean; dead?: boolean } = {}): Ent | null {
  const b = e.body!; if (b.beast || b.chassis || b.eye || (b.life.state === IS_DEAD) !== !!o.dead || b.inside || b.slots._mech) return null;
  if (b.pulling) letGo(w, e); if (e.pulledBy) { const p = w.get(e.pulledBy); if (p) letGo(w, p); } b.seat = 0; b.doing = null; b.ui = 0; b.aim = null; b.queued = null; b.trail = [];
  const q = spawnBeast(w, key, e.x, e.y, { name: b.name }), s = q.body!; s.wits!.was = { id: e.id, until: o.sec ? w.ticks(o.sec) : 0, ...(o.crit && { crit: true }), ...(o.harm && { harm: true }) }; s.wits!.boss = e.id; q.dir = e.dir;
  if (o.harm) for (const [k, v] of Object.entries(b.life.dmg)) if (v) s.life.dmg[k] = (v * kindOf(q)!.dead) / DEAD;
  b.inside = q.id; b.lookVer++; w.happenings.push({ k: 'shape', from: e.id, to: q.id }); w.log(e.id, `became ${kindOf(q)!.name}`); return q;
}
/** Out again, wherever that is by now. */
export function unmorph(w: World, q: Ent): Ent | null {
  const s = q.body!.wits!, was = s.was; if (!was) return null; delete s.was; const e = w.get(was.id); q.body!.inside = -1; q.body!.lookVer++; w.fleeting.set(q.id, w.tick + 3); if (!e?.body) return null;
  const b = e.body, x = q.x, y = q.y; b.inside = 0; w.moveTo(e, x, y); land(w, e); b.driftX = b.driftY = 0; b.lookVer++; b.invVer++; w.happenings.push({ k: 'shape', from: q.id, to: e.id });
  if (was.harm) { b.life.dmg = Object.fromEntries(Object.entries(q.body!.life.dmg).map(([k, v]) => [k, (v * DEAD) / kindOf(q)!.dead])); b.life.by = q.body!.life.by; b.life.byId = q.body!.life.byId; b.life.hurtAt = q.body!.life.hurtAt; heal(w, e, {}); }
  w.sound('forcewall', x, y, 0.7, 10); w.log(e.id, 'was themselves again'); return e;
}
/** Once a tick for each of them. True if there is nothing more for it to do this tick. */
export function shapeTick(w: World, q: Ent): boolean {
  const s = q.body!.wits!; if (q.body!.inside < 0) return true;
  if (s.rod && roll(w, q, s.rod)) { if (!unmorph(w, q)) { q.body!.inside = -1; w.fleeting.set(q.id, w.tick + 3); } return true; }
  if (s.was && ((s.was.until && w.tick >= s.was.until) || (s.was.crit && q.body!.life.state))) { unmorph(w, q); return true; }
  return !!s.rod;
}

/** A rod under way: walls, doors and people are all the same to it. True once it is done. */
function roll(w: World, q: Ent, r: Rod): boolean {
  const n = 4; for (let i = 0; i < n; i++) {
    const x = q.x + (r.vx * DT) / n, y = q.y + (r.vy * DT) / n, tx = Math.floor(x), ty = Math.floor(y); if (tx < 1 || ty < 1 || tx >= w.w - 1 || ty >= w.h - 1) return true; w.moveTo(q, x, y); const k = w.at(tx, ty);
    if (w.wallId(k)) { hurtTile(w, k, { Structural: 99999 }); if (w.wallId(k)) w.setTile(k, { wall: null, grille: 0 }); if (w.rng.chance(R.noise)) w.sound('metal_hit', x, y, 1, 24); }
    if (r.gib && w.floor[k] && w.floorId(k) !== 'Lattice') w.setTile(k, { floor: 'Lattice' });
    for (const t of [...w.near(x, y, 0.7)]) {
      if (t === q || t.holder || Math.hypot(t.x - x, t.y - y) > 0.65 || r.hit.includes(t.id) || t.id === q.body!.wits!.boss) continue;
      if (t.body) { if (t.body.inside || t.body.eye) continue; r.hit.push(t.id); w.sound('smite', t.x, t.y, 1, 18); hurtBody(w, t, { Blunt: r.gib ? R.gib : R.harm }, { by: q, armour: false }); w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: 'is no longer where they were standing.', x: t.x, y: t.y }); }
      else if (!t.def.item && (t.door || t.def.hp) && !t.nuke) { r.hit.push(t.id); hurtThing(w, t, { Structural: 99999, Blunt: 99999 }); if (w.rng.chance(R.noise * 3)) w.sound('metal_hit', x, y, 1, 24); }
    }
  } return w.tick >= r.until;
}
/** One from nowhere, across the station and out at the other side. */
export function rodAt(w: World, x: number, y: number, a: number, speed: number): Ent {
  let sx = x, sy = y; const dx = Math.cos(a), dy = Math.sin(a); while (sx > 3 && sy > 3 && sx < w.w - 3 && sy < w.h - 3) { sx -= dx; sy -= dy; } const e = spawnBeast(w, 'rod', sx, sy); e.body!.wits!.rod = { vx: dx * speed, vy: dy * speed, hit: [], until: w.ticks(R.last), gib: true }; return e;
}
/** A wizard as one, for a second. */
export function rodForm(w: World, a: Ent, dx: number, dy: number): boolean { const q = morph(w, a, 'rod', { sec: R.form }); if (!q) return false; q.body!.wits!.rod = { vx: dx * R.speed, vy: dy * R.speed, hit: [], until: w.ticks(R.form) }; w.sound('metal_hit', a.x, a.y, 1, 20); return true; }

/** What somebody can do in a shape of their own choosing. */
export function shapePower(w: World, q: Ent, what: string, no: (t: string) => boolean): boolean | null {
  if (what === 'unshape') { if (!q.body!.wits!.was) return no('This is what you are.'); return begin(w, q, 'Changing back', 1, () => { unmorph(w, q); }); } return null;
}
export const shapeBrief = (e: Ent) => SAY.shape.replace('{a}', `${/^[aeiou]/i.test(kindOf(e)!.name) ? 'an' : 'a'} ${kindOf(e)!.name}`);
