// The same outbreak from the vents, over many seeds, and how many of the crew it kills.
// node tests/vents.ts <first seed> <how many> [minutes after it starts]
import { shift } from './soak.ts';
import { startEvent } from '../sim/events.ts';

const [first, many, after] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 4), Number(process.argv[4] ?? 7)], KINDS = ['spiders', 'snakes', 'slimes', 'clowns'];
for (let s = first; s < first + many; s++) {
  let hit = 0; const kind = KINDS[s % KINDS.length], rep = shift(3 + after, s, { each: (r, t) => { if (t === 1200 * 3) startEvent(r.w, r.w.round!, kind); if (t === 1200 * (3 + after) - 1) for (const m of r.crewMinds) if ((r.w.get(m.id)?.body?.life.state ?? 0) > 0) hit++; } });
  console.log(`${kind} seed ${s}: ${rep.deaths.length} died, ${hit} down at the end`);
}
