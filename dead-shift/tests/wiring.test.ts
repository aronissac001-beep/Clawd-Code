// Each room's breaker should switch off that room and nobody else's.
import { expect, test } from 'vitest';
import { MAP } from './helpers.ts';
import { LV } from '../sim/map.ts';
test('no two breaker boxes share a cable', () => {
  const W = MAP.w, seen = new Map<number, number>(); let shared = 0; const boxes = MAP.entities.filter((e) => e.p === 'APCBasic');
  boxes.forEach((e, i) => { const k = e.y * W + e.x; if (seen.has(k)) { shared++; return; } const q = [k]; while (q.length) { const c = q.pop()!; if (seen.has(c) || !(MAP.under[c] & LV)) continue; seen.set(c, i); q.push(c + 1, c - 1, c + W, c - W); } });
  expect(boxes.length).toBeGreaterThan(60); expect(shared).toBe(0);
});
