import { shift } from './soak.ts'; 
const s = +process.argv[2]; const since = new Map<string, number>(), out: string[] = []; let trips = 0;
shift(32, s, { each: (r, k) => { if (k % 40) return; for (const q of r.crewMinds) { const m = q.mind as any; if (m.body.kind) continue; if (m.shutIn) { if (!since.has(q.name)) since.set(q.name, k); } else if (since.has(q.name)) { out.push(`${q.name} ${(((k - since.get(q.name)!) / 20) | 0)}s ${m.area}`); since.delete(q.name); } } } });
console.log('==', s, out.join('; '), '| still in:', [...since].map(([n, t]) => `${n} since ${(t / 1200).toFixed(1)}`).join('; '));
