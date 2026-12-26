import { describe, expect, it } from 'vitest';
import { CELL_MOLES, G, Gas, O2, PLASMA, T20, heatCap, mix, pour, pressureOf, react, total } from '../sim/gas.ts';

/** A sealed box of w by h open tiles in a field of walls. */
function box(w: number, h: number, pad = 2) {
  const W = w + pad * 2, g = new Gas(W, h + pad * 2), tiles: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y + pad) * W + x + pad; g.open[k] = 1; g.fill(k, { Oxygen: CELL_MOLES * 0.21, Nitrogen: CELL_MOLES * 0.79 }); tiles.push(k); }
  return { g, tiles, W };
}
const sums = (g: Gas) => { const m = new Array(G).fill(0); let e = 0; for (let k = 0; k < g.n; k++) { for (let i = 0; i < G; i++) m[i] += g.moles[k * G + i]; e += heatCap(g.moles, k * G) * g.temp[k]; } return { m, e, n: m.reduce((a, b) => a + b, 0) }; };
const pass = (g: Gas, n = 1) => { for (let i = 0; i < n; i++) { g.equalise(); g.share(); g.burn(); } };

describe('air', () => {
  it('starts at one atmosphere', () => { const { g, tiles } = box(3, 3); expect(g.pressure(tiles[0])).toBeCloseTo(101.325, 3); });

  it('keeps every mole and every joule in a closed room', () => {
    const { g, tiles } = box(9, 7);
    g.fill(tiles[0], { Oxygen: 900, CarbonDioxide: 40 }, 700); g.fill(tiles[40], { Nitrogen: 5, NitrousOxide: 300 }, 120); tiles.forEach((k) => g.wake(k));
    const a = sums(g); pass(g, 200); const b = sums(g);
    for (let i = 0; i < G; i++) expect(b.m[i]).toBeCloseTo(a.m[i], 6);
    expect(Math.abs(b.e - a.e) / a.e).toBeLessThan(1e-9);
    const p = tiles.map((k) => g.pressure(k)); expect(Math.max(...p) - Math.min(...p)).toBeLessThan(4);
    expect(g.active).toBe(0); // and then it goes to sleep
  });

  it('a hole empties a room within a minute, and a patch holds what is left', () => {
    const { g, tiles, W } = box(8, 7, 1); const hole = tiles[3] - W;
    g.open[hole] = 1; const out = hole - 0; g.setSpace(out, true); g.wake(tiles[3]);
    let t = 0; while (g.pressure(tiles.at(-1)!) > 20 && t < 200) { pass(g); t++; }
    expect(t / 2).toBeGreaterThan(5); expect(t / 2).toBeLessThan(60);
    g.space[hole] = 0; g.setOpen(hole, false, true); const left = sums(g).n; pass(g, 60);
    expect(sums(g).n).toBeCloseTo(left, 6);
  });

  it('two doors apart, one room does not feel the other', () => {
    const { g, tiles, W } = box(7, 3); const wall = [3, 10, 17].map((i) => tiles[i]);
    for (const k of wall) g.setOpen(k, false, true);
    g.fill(tiles[0], { Plasma: 500 }); g.wake(tiles[0]); pass(g, 80);
    expect(g.moles[tiles[6] * G + PLASMA]).toBe(0);
    g.setOpen(wall[1], true); pass(g, 80); expect(g.moles[tiles[6] * G + PLASMA]).toBeGreaterThan(5); void W;
  });

  it('plasma burns only above 373 K with oxygen, and gets very hot', () => {
    const { g, tiles } = box(6, 6); for (const k of tiles) g.fill(k, { Oxygen: 80, Plasma: 20 }, 380);
    for (const k of tiles) g.temp[k] = 300; tiles.forEach((k) => g.wake(k)); pass(g, 20); expect(g.burning).toBe(0);
    expect(g.ignite(tiles[0], 330)).toBe(false); expect(g.ignite(tiles[0], 900)).toBe(true);
    let hot = 0, most = 0; for (let i = 0; i < 300; i++) { if (i < 60) g.ignite(tiles[0], 1500); pass(g); hot = Math.max(hot, ...tiles.map((k) => g.temp[k])); most = Math.max(most, g.burning); }
    expect(most).toBeGreaterThan(30); expect(hot).toBeGreaterThan(1300); expect(hot).toBeLessThan(6000);
    const dead = box(3, 3); dead.g.fill(dead.tiles[0], { Plasma: 100, Nitrogen: 100 }, 900); expect(dead.g.ignite(dead.tiles[0], 900)).toBe(false);
  });

  it('plasma and oxygen leave as many moles of carbon as plasma went in', () => {
    const T = Float64Array.of(1700), x = mix(CELL_MOLES, { Oxygen: 80, Plasma: 20 }); const r = react(x.m, 0, T, 0);
    expect(r).toBeGreaterThan(0); expect(x.m[PLASMA] + x.m[2] + x.m[4]).toBeCloseTo(20, 9); expect(T[0]).toBeGreaterThan(1700); expect(x.m[O2]).toBeLessThan(80);
  });

  it('pours between containers without making or losing any', () => {
    const a = mix(5, { Oxygen: 2.05 }, 400), b = mix(1500, { Nitrogen: 60 }, T20), e = heatCap(a.m) * a.t + heatCap(b.m) * b.t;
    pour(a, b, 1); expect(total(a.m) + total(b.m)).toBeCloseTo(62.05, 9); expect(heatCap(a.m) * a.t + heatCap(b.m) * b.t).toBeCloseTo(e, 6); expect(pressureOf(a)).toBeGreaterThan(0);
  });
});
