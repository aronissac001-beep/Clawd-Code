// The thermoelectric generator: a hot loop through one circulator, a cold loop through the other, and
// power out of the difference. The gas has to be going somewhere: each circulator only passes on what
// the pressure across it pushes through. Arithmetic is SS14's figures (TegGeneratorComponent).
import data from '../content/ours/pipes.json' with { type: 'json' };
import { heatCap, mix, pour, pressureOf } from './gas.ts';
import type { Mix } from './gas.ts';
import { ends, even, pipeAt } from './pipes.ts';
import type { Grid } from './power.ts';
import type { Ent, World } from './world.ts';

const T = data.teg;
export interface Teg { /** Joules waiting to go out, and how it last looked at each side: kelvin in, kPa across. */ store: number; hot: number; cold: number; push: [number, number] }
/** The two circulators on either side of it, if it is whole. */
export function sides(w: World, e: Ent): [Ent, Ent] | null {
  const x = Math.floor(e.x), y = Math.floor(e.y), find = (dx: number, dy: number) => [...w.on(x + dx, y + dy)].map((i) => w.get(i)!).find((q) => q.p === 'TegCirculator' && !q.broken); for (const [dx, dy] of [[1, 0], [0, 1]]) { const a = find(-dx, -dy), b = find(dx, dy); if (a && b) return [a, b]; } return null;
}
/** One second of it. Says how many watts it gives. */
export function tegRun(w: World, g: Grid, e: Ent): number {
  const t = (e.teg ??= { store: 0, hot: 0, cold: 0, push: [0, 0] }); t.hot = t.cold = 0; t.push = [0, 0]; const l = sides(w, e); if (l && e.powered !== false) {
    const io = l.map((c) => { const [i, o] = ends(w, c); return [pipeAt(w, g, i), pipeAt(w, g, o)]; }), [[ai, ao], [bi, bo]] = io;
    if (ai && ao && bi && bo && ai !== ao && bi !== bo) {
      const take = (i: Mix, o: Mix, n: number) => { const m = mix(200); t.push[n] = Math.max(0, pressureOf(i) - pressureOf(o)); m.t = i.t; pour(i, m, even(i, o)); return m; }, a = take(ai, ao, 0), b = take(bi, bo, 1), ca = heatCap(a.m), cb = heatCap(b.m);
      if (ca > 0.001 && cb > 0.001) { const mid = (a.t * ca + b.t * cb) / (ca + cb), most = Math.abs(a.t - mid) * ca, [h, c, ch, cc] = a.t > b.t ? [a, b, ca, cb] : [b, a, cb, ca]; t.hot = h.t; t.cold = c.t; const f = (1 - Math.sqrt(c.t / h.t)) * T.efficiency * Math.tanh((h.t - c.t) / 700); h.t -= most / ch; c.t += (most * (1 - f)) / cc; t.store += most * f; }
      pour(a, ao, Infinity); pour(b, bo, Infinity);
    }
    for (let i = 0; i < 2; i++) { const on = t.push[i] > 1, c = l[i]; if (!!c.on !== on) { c.on = on; w.touch(c); } }
  }
  const out = Math.min(t.store, t.store * (1 - Math.exp(-1 / T.spread)) + 0.5); t.store -= out; const on = out > 100; if (!!e.on !== on) { e.on = on; w.touch(e); } return out;
}
export const tegSays = (w: World, e: Ent): string => { const t = e.teg; if (!sides(w, e)) return 'It needs a circulator on either side of it, in a line.'; if (!t || (!t.hot && !t.cold)) return `Nothing is moving through ${t?.push.some((p) => p > 1) ? 'one of the sides' : 'it'}. Each circulator wants a pipe behind it with more pressure than the pipe in front.`; return `${Math.round(t.hot)} K on one side, ${Math.round(t.cold)} K on the other. It is making ${((e.work ?? 0) / 1000).toFixed(1)} kW.`; };
