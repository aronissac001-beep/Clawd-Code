// Runs a full shift with no screen and reports how long the ticks took and how busy the crew was.
import { Phone, room } from '../tests/helpers.ts';
const minutes = Number(process.argv[2] ?? 30), humans = Number(process.argv[3] ?? 4), seed = Number(process.argv[4] ?? 7);
const chat: string[] = [];
const r = room({ seed, log: (e) => { if (/^\[/.test(String(e.text))) chat.push(`${e.who} ${e.text}`); } });
const phones = Array.from({ length: humans }, (_, i) => new Phone(r, `soak${i}`).join(`Tester ${'ABCDEFGHIJKLMNOPQRSTUVWX'[i]}`));
const times: number[] = [], areas = new Set<string>(), dist = new Map<number, number>(), at = new Map<number, [number, number]>();
for (let i = 0; i < minutes * 1200; i++) {
  phones.forEach((p, k) => p.push(Math.round(127 * Math.cos(i / 90 + k)), Math.round(127 * Math.sin(i / 70 + k)), i % 400 > 200));
  const t = performance.now(); r.tick(); times.push(performance.now() - t);
  if (i % 20 === 0) for (const id of r.w.bodies) { const e = r.w.get(id)!, p = at.get(id); if (p) dist.set(id, (dist.get(id) ?? 0) + Math.hypot(e.x - p[0], e.y - p[1])); at.set(id, [e.x, e.y]); const a = r.w.areaAt(e.x, e.y); if (a) areas.add(a.name); }
}
times.sort((a, b) => a - b);
const secs = r.w.tick / 20, d = [...dist.values()].sort((a, b) => a - b);
console.log(`shift ${(secs / 60).toFixed(1)} min, ${r.w.bodies.size} crew, ${r.w.ents.size} things`);
console.log(`tick ms: median ${times[times.length >> 1].toFixed(2)}, 99% ${times[Math.floor(times.length * 0.99)].toFixed(2)}, worst ${times.at(-1)!.toFixed(1)}`);
console.log(`down: ${phones.map((p) => (p.bytes / secs / 1024).toFixed(2)).join(', ')} KB/s`);
console.log(`areas visited ${areas.size}/${r.w.map.areas.length}; walked m: least ${d[0]?.toFixed(0)}, median ${d[d.length >> 1]?.toFixed(0)}; lines said ${chat.length}`);
console.log(chat.slice(0, 40).join('\n'));
