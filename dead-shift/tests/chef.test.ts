import { expect, test } from 'vitest';
import { shift } from './soak.ts';

test('with bread enough on the bar, the chef cooks something else from the book', () => {
  const said: string[] = []; const s = shift(12, 3, { each: (r: any, t: number) => { if (t % 20) return; const m = r.crewMinds.find((q: any) => /Chef/.test(q.job))?.mind; if (m) for (const d of m.cooked) if (!said.includes(d)) said.push(d); } });
  expect(s.crashes).toEqual([]); expect(said.length).toBeGreaterThan(0); expect(s.did.cook).toBeGreaterThan(1);
}, 60000);
