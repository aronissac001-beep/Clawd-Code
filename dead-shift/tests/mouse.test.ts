import { expect, test } from 'vitest';
import guide from '../content/ours/guide.json' with { type: 'json' };
import { desktop, forMouse } from '../client/mouse.ts';

test('the layout follows the hand and the window', () => {
  expect(desktop('auto', 'mouse', 1280, 720)).toBe(true); expect(desktop('auto', 'touch', 1280, 720)).toBe(false);
  for (const [w, h] of [[390, 844], [844, 390], [360, 640]]) for (const hand of ['mouse', 'touch'] as const) expect(desktop('auto', hand, w, h)).toBe(false);
  expect(desktop('phone', 'mouse', 1920, 1080)).toBe(false); expect(desktop('desktop', 'touch', 1024, 768)).toBe(true); expect(desktop('desktop', 'touch', 390, 844)).toBe(false);
});
test('nothing in the guide tells a mouse to tap or use a thumb', () => {
  const l = guide.flatMap((p) => p.text).map(forMouse); expect(l.filter((t) => /\btap|\bthumb|\bpinch|(your|a) finger (on|down)/i.test(t))).toEqual([]);
  expect(forMouse('Hold your finger on something for every option.')).toBe('Right-click something for every option.');
});
