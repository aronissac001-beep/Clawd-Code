import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { Room } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';

const map = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')) as StationMap;
test('somebody shut in a room their card does not open asks for the door and gets out', { timeout: 60000 }, () => {
  const r = new Room(map, { code: 'X', seed: 5, solo: true, threat: 'calm', crew: 24 }) as any, w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); w.round.events.next = 1e9;
  for (let i = 0; i < 600; i++) r.tick();
  const s = r.crewMinds.find((q: any) => q.job === 'Bartender'), e = w.get(s.id), t = s.mind.plan.tiles.get('robotics'), k = t[t.length >> 1]; e.x = (k % w.w) + 0.5; e.y = Math.floor(k / w.w) + 0.5; w.touch(e);
  let out = false; for (let i = 0; i < 1200 * 3 && !out; i++) { r.tick(); out = i > 100 && w.areaAt(e.x, e.y)?.id !== 'robotics'; } expect(out).toBe(true);
});
