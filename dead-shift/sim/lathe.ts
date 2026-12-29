// Fabricators and research: what each machine can make, what it is made of, and the technologies
// that add to the list. All of it is SS14's data, in content/generated/science.json.
import { PROTOS } from './content.ts';
import { drop } from './combat.ts';
import { MATS, RECIPES, TECHS, blocked, canMake, costOf } from './recipes.ts';
import { HANDS } from './world.ts';
import type { Eid, Ent, World } from './world.ts';
import { TICK_RATE } from './move.ts';

/** What a fabricator holds and what it is working through. */
export interface Shop { mats: Record<string, number>; q: [string, number][]; at: number }
/** What the station knows. */
export interface Science { pts: number; done: string[]; rate: number; from: Map<Eid, number> }
export const newScience = (): Science => ({ pts: 0, done: [], rate: 0, from: new Map() });
const LIMIT = 200_000;

/** Does this machine take that as raw material? */
export const feeds = (t: Ent, it: Ent): boolean => { const k = t.def.takes; return !!it.def.mats && !!k && Object.keys(it.def.mats).every((m) => m in MATS) && (!k.tags.length || k.tags.some((x) => it.def.tags?.includes(x))); };
const shopOf = (e: Ent): Shop => (e.shop ??= { mats: {}, q: [], at: 0 });
/** Puts one thing, or everything suitable in a bag, into the machine. */
export function feed(w: World, a: Ent, t: Ent, it: Ent): boolean | null {
  if (it.def.points && /ResearchAndDevelopment/.test(t.p)) { w.sci.pts += it.def.points * (it.count ?? 1); w.remove(it); a.body!.invVer++; a.body!.lookVer++; w.sound('mag_in', t.x, t.y, 0.6, 7); w.log(a.id, `added ${it.def.points} research points`); return true; }
  if (!t.def.lathe) return null; if (t.powered === false) { w.tell(a.id, 'It has no power.', 'warn'); return false; } const s = shopOf(t); let n = 0;
  const put = (q: Ent) => { const c = q.count ?? 1; if (Object.values(s.mats).reduce((x, y) => x + y, 0) > LIMIT) return; for (const [k, v] of Object.entries(q.def.mats!)) s.mats[k] = (s.mats[k] ?? 0) + v * c; n += c; w.remove(q); };
  if (feeds(t, it)) put(it); else if (it.items) for (const id of [...it.items]) { const q = w.get(id); if (q && feeds(t, q)) put(q); }
  if (!n) return it.def.storage || !it.def.mats ? null : (w.tell(a.id, `The ${t.def.name} does not take that.`), false);
  a.body!.invVer++; a.body!.lookVer++; w.touch(t); w.sound('mag_in', t.x, t.y, 0.6, 7); w.tell(a.id, `Loaded ${n}.`); return true;
}
export function lathePanel(w: World, e: Ent): object | null {
  if (e.def.lathe) { const s = shopOf(e); return { kind: 'lathe', power: e.powered !== false, mats: Object.entries(s.mats).filter(([, n]) => n > 0), q: s.q, done: w.sci.done, left: s.q.length ? Math.max(0, Math.ceil((s.at - w.tick) / TICK_RATE)) : 0 }; }
  if (/^ComputerResearchAndDevelopment|^ResearchAndDevelopmentServer/.test(e.p)) return { kind: 'research', power: e.powered !== false, pts: Math.floor(w.sci.pts), rate: Math.round(w.sci.rate * 10) / 10, done: w.sci.done };
  return null;
}
export function latheRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  const no = (s: string) => { w.sound('deny', t.x, t.y, 0.4); w.tell(a.id, s, 'warn'); return false; }, [verb, id] = what.split(':');
  if (/^ComputerResearchAndDevelopment/.test(t.p)) {
    if (verb !== 'learn') return false; const q = TECHS.get(id); if (!q) return false; if (!w.opens(a, t, [['Research']])) return no('Only science can do that.'); const why = blocked(w.sci, q); if (why) return no(`${why}.`);
    w.sci.pts -= q.cost; w.sci.done.push(q.id); w.sound('ding', t.x, t.y, 0.7, 8); w.log(a.id, `researched ${q.name}`); w.round?.count('research', a.id); w.radio('Science', `Research finished: ${q.name}.`); return true;
  }
  if (!t.def.lathe) return null; if (t.powered === false) return false; const s = shopOf(t);
  if (verb === 'make') {
    if (!Object.hasOwn(RECIPES, id) || !canMake(t.p, w.sci.done).includes(id)) return false; if (s.q.length >= 12) return no('It has enough to be getting on with.'); const n = Math.max(1, Math.min(10, Math.round(v) || 1)), c = costOf(t.p, id);
    for (const [k, m] of Object.entries(c)) if ((s.mats[k] ?? 0) < m * n) return no(`Not enough ${MATS[k]?.name ?? k}.`); for (const [k, m] of Object.entries(c)) s.mats[k] -= m * n;
    if (!s.q.length) s.at = w.tick + time(t, id); s.q.push([id, n]); w.shops.add(t.id); w.log(a.id, `started making ${n} ${RECIPES[id].n}`); w.sound('click', t.x, t.y, 0.5, 6); return true;
  }
  if (verb === 'cancel') { const q = s.q.pop(); if (!q) return false; for (const [k, m] of Object.entries(costOf(t.p, q[0]))) s.mats[k] = (s.mats[k] ?? 0) + m * q[1]; return true; }
  if (verb === 'eject') { const m = Object.hasOwn(MATS, id) ? MATS[id] : undefined, sheet = m?.sheet && PROTOS[m.sheet]; if (!sheet) return false; const each = sheet.mats?.[id] ?? 100, n = Math.min(30, Math.floor((s.mats[id] ?? 0) / each)); if (n < 1) return no('Less than a sheet left.'); s.mats[id] -= n * each; const e = w.create(m!.sheet!, a.x, a.y); if (e.def.stack) e.count = n; const h = !a.body!.hands[a.body!.active] ? a.body!.active : !a.body!.hands[1 - a.body!.active] ? 1 - a.body!.active : -1; if (h >= 0) w.put(e, a, HANDS[h]); w.sound('mag_out', t.x, t.y, 0.5, 6); return true; }
  return false;
}
const time = (t: Ent, id: string) => Math.max(2, Math.round(RECIPES[id].s * t.def.lathe!.time * TICK_RATE));
export function latheTick(w: World) {
  if (w.tick % 5 === 2) for (const id of w.shops) {
    const e = w.get(id), s = e?.shop; if (!e || !s?.q.length) { w.shops.delete(id); if (e?.on) { e.on = false; w.touch(e); } continue; }
    if (e.powered === false || e.broken) { s.at += 5; if (e.on) { e.on = false; w.touch(e); } continue; } if (!e.on) { e.on = true; w.touch(e); } let n = 0;
    while (s.q.length && w.tick >= s.at && n++ < 10) { const q = s.q[0]; drop(w, RECIPES[q[0]].p, 1, ...w.clear(e.x, e.y + 0.75, e.x, e.y)); if (--q[1] <= 0) s.q.shift(); if (s.q.length) s.at = Math.max(s.at, w.tick - 5) + time(e, s.q[0][0]); else w.sound('ding', e.x, e.y, 0.5, 8); w.touch(e); }
  }
  if (w.tick % TICK_RATE === 4) { let r = 0; for (const n of w.sci.from.values()) r += n; const server = [...w.machines].some((id) => { const e = w.get(id); return e && /^ResearchAndDevelopmentServer/.test(e.p) && e.powered !== false && !e.broken; }); w.sci.rate = server ? r : 0; w.sci.pts += w.sci.rate; }
}
