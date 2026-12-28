// A space dragon and an ordinary crew: do they hide, gather and break the rift, or get eaten one by one?
// node tests/dragon.ts [seed] [minutes] [log]
import { pathToFileURL } from 'node:url';
import { shift } from './soak.ts';
import { spawnBeast } from '../sim/beasts.ts';
import type { World } from '../sim/world.ts';

export interface Hunt { dead: number; eaten: number; broken: number; opened: number; killed: boolean; notes: string[] }
export function dragon(seed: number, minutes = 14, log = false): Hunt {
  const o: Hunt = { dead: 0, eaten: 0, broken: 0, opened: 0, killed: false, notes: [] }; let id = 0, rifts = new Set<number>(); const was = new Map<number, string>(), done = new Set<number>(), gone = new Set<number>();
  const say = (t: number, s: string) => { o.notes.push(`${Math.floor(t / 1200)}:${String(Math.floor(t / 20) % 60).padStart(2, '0')} ${s}`); if (log) console.log(o.notes.at(-1)); };
  shift(minutes, seed, { each: (room, t) => {
    const w = room.w as World; if (t === 1200 * 2) { const at: [number, number] = [3.5, w.h / 2]; const e = spawnBeast(w, 'dragon', ...at); id = e.id; w.happenings.push({ k: 'offer' } as never); w.happenings.pop(); say(t, `${e.body!.name} arrives`); }
    if (!id || t % 20) return; const d = w.get(id), where = (e: { x: number; y: number }) => w.areaAt(e.x, e.y)?.id ?? 'outside';
    for (const r of w.rifts) if (!rifts.has(r)) { rifts.add(r); o.opened++; say(t, `rift in ${where(w.get(r)!)}`); } for (const r of rifts) { const e = w.get(r); if (!e && !done.has(r)) { done.add(r); o.broken++; say(t, 'a rift is gone'); } else if (e?.rift?.done && !done.has(r)) { done.add(r); say(t, 'a rift is complete'); } }
    if (!o.killed && (!d || d.body!.life.state === 2)) { o.killed = !!d; id = d ? id : 0; say(t, 'the dragon is dead'); }
    for (const m of room.crewMinds) { const e = w.get(m.id); if (!e?.body) continue; if (e.body.life.state === 2) { if (!gone.has(m.id)) { gone.add(m.id); o.dead++; say(t, `${m.name} (${m.job}) dies in ${where(e)} by ${e.body.life.by}, was: ${was.get(m.id)}`); } continue; } const g = m.mind.goal?.name ?? ''; if (g !== was.get(m.id)) { if (log && /together|shelter|Fight|rift|Hunt|gun|Hold the/i.test(g)) console.log(`      ${m.name} (${m.job}, ${where(e)}): ${g}`); was.set(m.id, g); } }
    if (log && d && t % 300 === 0) console.log(`   -- ${Math.floor(t / 1200)}:${Math.floor(t / 20) % 60} dragon in ${where(d)}, ${500 - Math.round(Object.values(d.body!.life.dmg).reduce((a, b) => a + b, 0))} left, rift ${[...w.rifts].map((r) => `${300 - Math.round(w.get(r)?.hurt ?? 0)}`).join('+')}; ${room.crewMinds.filter((m) => m.mind.goal?.id === 'rally').map((m) => `${m.name.split(' ')[0]}@${where(w.get(m.id)!)}`).join(' ')}`);
  } }); return o;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const { notes, ...r } = dragon(Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 14), !!process.argv[4]); console.log(JSON.stringify(r)); }
