// The worst case for air: plasma flooding the whole station, then a match.
import { readFileSync } from 'node:fs';
import type { StationMap } from '../sim/map.ts';
import { CELL_MOLES, Gas, PLASMA, O2 } from '../sim/gas.ts';
const M = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')) as StationMap;
export function station() {
  const g = new Gas(M.w, M.h); let first = 0, n = 0;
  M.floor.forEach((f, k) => { g.space[k] = f ? 0 : 1; g.open[k] = f && M.wall[k] ? 0 : 1; if (f && !M.wall[k]) { g.fill(k, { Oxygen: CELL_MOLES * 0.21, Nitrogen: CELL_MOLES * 0.79 }); n++; first ||= k; } });
  for (const e of M.entities) if (/^AirlockExternal|GlassShuttle/.test(e.p)) g.open[e.y * M.w + e.x] = 0;
  return { g, first, n };
}
const { g, first, n } = station();
for (let k = 0; k < g.n; k++) if (g.open[k] && !g.space[k]) { g.moles[k * 9 + PLASMA] = 30; g.temp[k] = 600 + (k % 7) * 40; g.wake(k); }
g.ignite(first, 1000);
const t: number[] = [[], [], []] as any; let hot = 0, most = 0;
for (let c = 0; c < 240; c++) {
  if (c < 60) g.ignite(first, 1000); // someone holding a welder there
  ([() => g.equalise(), () => g.share(), () => g.burn()]).forEach((f, i) => { const a = performance.now(); f(); (t[i] as any).push(performance.now() - a); });
  for (let k = 0; k < g.n; k++) if (g.open[k]) hot = Math.max(hot, g.temp[k]);
  most = Math.max(most, g.burning);
  if (c % 30 === 29) console.log(`${(c + 1) / 2}s burning ${g.burning}/${n} hottest so far ${hot.toFixed(0)} K`);
}
['even out', 'share', 'burn'].forEach((name, i) => { const a = (t[i] as any as number[]).slice(20).sort((x, y) => x - y); console.log(`${name}: middle ${a[a.length >> 1].toFixed(2)} ms, worst ${a.at(-1)!.toFixed(2)} ms`); });
const all = t.flatMap((a: any) => a).reduce((a: number, b: number) => a + b, 0); console.log(`average ${(all / 240 / 10).toFixed(3)} ms a tick at two passes a second; most tiles alight ${most}`);
