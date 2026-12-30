// Making things by hand from whatever is within reach, after SS14's crafting menu. The recipes are
// data (content/generated/crafts.json); this file finds the makings, spends them and sets the result down.
import { CRAFTS, MATERIALS, PROTOS, TOOL, some } from './content.ts';
import type { Craft } from './content.ts';
import { begin } from './life.ts';
import { clearLine } from './actions.ts';
import { scatter } from './systems.ts';
import { toolsOf } from './handy.ts';
import { isStump } from './limbs.ts';
import type { Ent, World } from './world.ts';

const REACHES = 1.5, WALL = /^(Powered.*Light.*|Poweredlight.*|NoticeBoard)$/i;
const HOLDS = ['pocket1', 'pocket2', 'belt', 'back', 'suitstorage'];
/** Everything somebody could put to use from where they stand: hands, pockets, bags, and the floor around them. */
export function makings(w: World, a: Ent): Ent[] {
  const b = a.body!, out: Ent[] = [], add = (e: Ent | undefined, deep: boolean) => { if (!e || e.fixed || isStump(e) || e.fuse || out.includes(e)) return; out.push(e); if (deep && e.def.storage) for (const i of e.items ?? []) add(w.get(i), false); };
  for (const h of b.hands) add(w.get(h), true); if (b.inside || b.cuffs) return out;
  for (const e of [...w.near(a.x, a.y, REACHES)].sort((p, q) => p.id - q.id)) if (e.def.item && !e.holder && !e.still && Math.hypot(e.x - a.x, e.y - a.y) <= REACHES && clearLine(w, a.x, a.y, e.x, e.y)) add(e, false);
  for (const s of HOLDS) add(w.get(b.slots[s]), true); return out;
}
const lit = (e: Ent, tool: string) => toolsOf(e).includes(tool) && (tool !== 'Welding' || !!e.on);
/** What each step would use up, or the first thing missing. */
function plan(r: Craft, all: Ent[]): { use: [Ent, number][] } | { lack: string } {
  const left = new Map<Ent, number>(), use: [Ent, number][] = [], have = (e: Ent) => left.get(e) ?? e.count ?? 1, spend = (e: Ent, n: number) => { left.set(e, have(e) - n); use.push([e, n]); };
  for (const s of r.steps) {
    if (s.tool) { if (!all.some((e) => lit(e, s.tool!))) return { lack: TOOL[s.tool] ?? s.tool }; continue; }
    let n = s.n ?? 1; const fit = s.mat ? all.filter((e) => e.def.stack?.type === s.mat && have(e) > 0) : all.filter((e) => e.p !== r.made && e.def.tags?.includes(s.tag!) && have(e) > 0).sort((p, q) => (p.items?.length ?? 0) - (q.items?.length ?? 0));
    for (const e of fit) { const k = Math.min(n, s.mat ? have(e) : 1); spend(e, k); n -= k; if (n <= 0) break; } if (n > 0) return { lack: s.mat ? some(n, MATERIALS[s.mat].name).replace(' ', ' more ') : some(1, s.name!, true) };
  } return { use };
}
/** Which recipes could be made this minute. */
export function craftable(w: World, a: Ent): string[] { const all = makings(w, a), kinds = new Set(all.map((e) => e.def.stack?.type)), tags = new Set(all.flatMap((e) => e.def.tags ?? [])); return CRAFTS.filter((r) => r.steps.every((s) => s.tool || (s.mat ? kinds.has(s.mat) : tags.has(s.tag!))) && 'use' in plan(r, all)).map((r) => r.id); }
export const secondsFor = (r: Craft) => r.steps.reduce((n, s) => n + s.time, 0);

/** Null when it is not one of these recipes. Structures go on the tile pointed at; the rest into your hands. */
export function craft(w: World, a: Ent, id: string, x: number, y: number): boolean | null {
  const r = CRAFTS.find((q) => q.id === id); if (!r) return null; const no = (t: string) => { w.tell(a.id, t, 'warn'); return false; }, b = a.body!; if (b.cuffs || b.inside || b.chassis) return no('Not like this.');
  const tx = Math.floor(x), ty = Math.floor(y), def = PROTOS[r.made], wall = WALL.test(r.made); if (r.tile && (!Number.isFinite(x) || !Number.isFinite(y) || !w.inside(tx, ty) || tx < 2 || ty < 2 || tx > w.w - 3 || ty > w.h - 3)) return false;
  const k = r.tile ? w.at(tx, ty) : 0, why = () => (r.tile ? spot(w, a, tx, ty, wall, !!def.seat) : null), first = plan(r, makings(w, a)); { const bad = why(); if (bad) return no(bad); } if ('lack' in first) return no(`You still need ${first.lack}.`);
  return begin(w, a, `Making ${def.name}`, secondsFor(r), () => {
    const bad = why(); if (bad) return void no(bad); const p = plan(r, makings(w, a)); if ('lack' in p) return void no(`You still need ${p.lack}.`);
    for (const [e, n] of p.use) { if (e.def.stack && (e.count ?? 1) > n) { e.count = (e.count ?? 1) - n; w.touch(e); continue; } for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.toFloor(q, ...scatter(w, a.x, a.y)); } w.remove(e); } b.invVer++; b.lookVer++;
    if (r.tile) {
      const open = (d: number) => k + [w.w, -w.w, 1, -1][d], mine = w.at(Math.floor(a.x), Math.floor(a.y)), dirs = [0, 1, 2, 3].filter((d) => !w.wallId(open(d)) && w.floor[open(d)]).sort((p, q) => Math.abs(open(p) - mine) % w.w - Math.abs(open(q) - mine) % w.w), e = w.create(r.made, tx + 0.5, ty + 0.5, wall ? dirs.find((d) => open(d) === mine) ?? dirs[0] ?? 0 : def.seat ? a.dir : 0);
      if (!e.locker || e.def.locker!.tray) e.still = true; if (e.locker) e.locker.locked = false; if (/Empty$/.test(e.p) && def.light) { e.broken = true; e.on = false; } w.refreshSolid(e); w.rewire = true; w.sound('deconstruct', e.x, e.y, 0.7, 10);
    } else { const n = r.count ?? 1, e = w.create(r.made, a.x, a.y); if (def.stack) e.count = n; if (e.locker) e.locker.locked = false; const h = b.hands.findIndex((i) => !i); if (h >= 0) w.put(e, a, h ? 'hand1' : 'hand0'); else w.toFloor(e, ...scatter(w, a.x, a.y)); w.sound('drop', a.x, a.y, 0.4); }
    w.tell(a.id, `You make ${/^[aeiou]/i.test(def.name) ? 'an' : 'a'} ${def.name}.`.replace(/ an? (\S*(armou?r|cloth|gauze|tobacco|cannabis|durathread))\b/, ' $1')); w.round?.count('made', a.id); w.log(a.id, `made a ${def.name}`);
  }, 0, 'build', true);
}
/** Why something cannot stand there, if it cannot. */
function spot(w: World, a: Ent, tx: number, ty: number, wall: boolean, seat: boolean): string | null {
  const k = w.at(tx, ty), id = w.wallId(k); if (Math.hypot(Math.max(Math.abs(a.x - tx - 0.5) - 0.5, 0), Math.max(Math.abs(a.y - ty - 0.5) - 0.5, 0)) > 1.5) return 'Too far away.';
  if (wall) return !id || /Window|Grille/.test(id) ? 'It goes on a wall.' : [...w.on(tx, ty)].some((i) => WALL.test(w.get(i)?.p ?? '')) ? 'There is something on that wall already.' : null;
  if (!w.floor[k] || w.floorId(k) === 'Lattice') return 'It needs a floor to stand on.'; if (id || w.blocked(tx, ty)) return 'Something is in the way.';
  for (const o of w.near(tx + 0.5, ty + 0.5, 0.9)) { if (o.holder) continue; if (o.body) { if (!seat && !o.body.inside && Math.abs(o.x - tx - 0.5) < 0.78 && Math.abs(o.y - ty - 0.5) < 0.78) return o === a ? 'You are standing in the way.' : 'Somebody is in the way.'; continue; } if (!o.def.item && Math.floor(o.x) === tx && Math.floor(o.y) === ty && (o.door || o.locker || o.def.seat || o.def.layers?.some((l) => /Machine|Table|Wall|Airlock/.test(l)))) return 'Something is in the way.'; } return null;
}
