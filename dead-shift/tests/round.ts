// Whole shifts with nobody watching: node tests/round.ts [shifts] [first seed] [classic|short] [stop minute]
// THREAT picks the kind of shift (traitor unless told otherwise; '' leaves it to the director).
// Prints how traitors got on and why, how the shuttle went, and what the officers did.
import { readFileSync } from 'node:fs';
import { Room } from '../sim/room.ts';
import type { World } from '../sim/world.ts';
import type { StationMap } from '../sim/map.ts';
const map = JSON.parse(readFileSync(new URL(`../content/maps/${process.env.STATION ?? 'overdue'}.json`, import.meta.url), 'utf8')) as StationMap;
const [shifts, first, mode, stop, loud] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 1), process.argv[4] ?? 'short', Number(process.argv[5] ?? 200), !!process.env.LOUD];
let done = 0, all = 0, won = 0, sly = 0; const by: Record<string, [number, number]> = {};
for (let i = 0; i < shifts; i++) {
  const seed = first + i, t0 = Date.now(), room = new Room(map, { code: 'X', seed, mode: mode as 'short', solo: true, threat: process.env.THREAT ?? 'traitor' }) as any, w = room.w as World; Object.defineProperty(room, 'connected', { get: () => 1 }); room.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] }); const speech = room.speech.bind(room), stamp = () => (w.tick / 1200).toFixed(1); room.speech = (h: any, ...x: any[]) => { if (h.k === 'say' && (process.env.LOUD === '2' || /arrest|cell|cuff|search|stole|bod(y|ies)|bag|traitor|where were|detain|shuttle|minutes for|walk,/.test(h.text))) law.push(`${stamp()} [${h.ch}] ${h.name}: ${h.text}`); speech(h, ...x); }; const plots: string[] = []; for (const s of room.crewMinds) { const k = s.mind, fin = k.finish.bind(k); k.finish = (ok: boolean) => { const g = k.goal; if (g && /^(plot|case|callsh|slip|bolt)/.test(g.id)) plots.push(`${stamp()} ${k.body.name}: ${g.id} ${ok ? 'done' : `failed at ${k.fell} [${k.why}]`}`); fin(ok); }; } const law: string[] = [], fates: string[] = [], gone = new Set<number>(), last = new Map<number, string>();
  while (!w.round!.over && w.tick < stop * 1200) {
    room.tick(); if (w.tick % 20) continue; for (const s of room.crewMinds) { const e = w.get(s.id), b = e?.body; if (!b) continue; if (b.life.state === 2) { if (gone.has(s.id)) continue; gone.add(s.id); fates.push(`${stamp()} ${s.name} (${s.job}) by ${b.life.by || Object.entries(b.life.dmg).sort((x: any, y: any) => y[1] - x[1]).slice(0, 2).map((d: any) => `${d[0]} ${d[1] | 0}`).join('+')} in ${w.areaAt(e.x, e.y)?.id}, ${Math.round(w.gas.pressure((e.y | 0) * w.w + (e.x | 0)))} kPa, ${Math.round(w.gas.temp[(e.y | 0) * w.w + (e.x | 0)])} K, doing ${last.get(s.id)}`); } else { gone.delete(s.id); if (!b.life.state && s.mind.goal) last.set(s.id, `${s.mind.goal?.name}/${s.mind.steps.at(-1)} alerts ${s.mind.f?.alerts}`); } }
  }
  const ship = w.round!.ship, r = w.round!, end = r.over ?? r.finish(), min = (w.tick / 1200).toFixed(0);
  console.log(`\nseed ${seed}: ${min} min (${((Date.now() - t0) / 1000).toFixed(0)} s), shuttle ${ship}; ${end.dead} dead, ${end.aboard} home, ${end.left} left behind; ${end.facts.join(' ')}`);
  if (end.head) console.log(`  ${end.threat}: ${end.head}. ${end.text} ${end.sides.map((s) => `${s.name} (${s.k}${s.n ? ` ${s.n}` : ''}, ${s.fate})`).join('; ')}`);
  for (const c of end.traitors) { const real = !(c as any).k && !/^(Reinforcement)$/.test(c.job); if (real) { sly++; if (c.won) won++; } for (const g of real ? c.goals : []) { all++; if (g.done) done++; const k = g.text.split(' ')[0], b = (by[k] ??= [0, 0]); b[0]++; if (g.done) b[1]++; } const m = room.crewMinds.find((m: any) => m.name === c.name); console.log(`  ${c.name} (${c.job}) ${c.fate}; ${c.goals.map((g) => `${g.done ? 'YES' : 'no'} ${g.text}`).join(' | ')}; bought ${c.bought.join(', ')}; "${m?.account() ?? ''}"`); }
  for (const f of fates) console.log('    dead:', f);
  for (const m of end.moments) console.log('   ', JSON.stringify(m)); if (loud) for (const l of [...plots, ...law].sort((a, b) => parseFloat(a) - parseFloat(b))) console.log('     ', l);
}
console.log(`\n${sly} traitors, ${won} finished everything (${Math.round((won / sly) * 100)}%), orders carried out ${Math.round((done / all) * 100)}%`, JSON.stringify(by));
