// The same outbreak from the vents, over many seeds: how many of the crew it kills, and what they were doing.
// node tests/vents.ts <first seed> <how many> [minutes after it starts] [minute it starts] [log]
import { shift } from './soak.ts';
import { foes } from '../sim/mind/sides.ts';
import { startEvent } from '../sim/events.ts';

const [first, many, after, at, log] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 4), Number(process.argv[4] ?? 7), Number(process.argv[5] ?? 3), !!process.argv[6]], KINDS = ['spiders', 'snakes', 'slimes', 'clowns'];
for (let s = first; s < first + many; s++) {
  let hit = 0; const kind = KINDS[s % KINDS.length], was = new Map<number, string>(), down = new Set<number>();
  const rep = shift(at + after, s, { each: (r, t) => {
    if (t === 1200 * at) startEvent(r.w, r.w.round!, kind); if (t < 1200 * at || t % 10) return;
    for (const m of r.crewMinds) { const e = r.w.get(m.id), l = e?.body?.life; if (!e || !l) continue; if (l.state === 0) { down.delete(m.id); if (m.mind.goal && (m.mind.f?.hp ?? 0) < 2) was.set(m.id, `${m.mind.goal.id.split(':').slice(0, 2).join(':')} in ${r.w.areaAt(e.x, e.y)?.id} with ${r.w.get(e.body!.hands[e.body!.active] ?? 0)?.p ?? 'nothing'}, ${foes(m.mind).length} beasts and ${m.mind.here.filter((q) => !q.dead && !q.down).length} friends in sight, felt ${m.mind.f.hp}, ${Object.entries(l.dmg).filter((d) => d[1] > 9).map((d) => `${d[0]} ${d[1] | 0}`).join(' ')}`); } else if (!down.has(m.id)) { down.add(m.id); if (log) console.log(`  ${(t / 1200).toFixed(1)} ${m.name} (${m.job}) down to ${l.by || 'something'} in ${r.w.areaAt(e.x, e.y)?.id}, was: ${was.get(m.id)}`); } }
    if (t === 1200 * (at + after) - 10) hit = down.size;
  } });
  console.log(`${kind} seed ${s}: ${rep.deaths.length} died, ${hit} down at the end`);
}
