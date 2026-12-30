import { expect, test } from 'vitest';
import { room, run } from './helpers.ts';

/** The evacuation hall holed in fifteen places, half a minute before the shuttle is called. */
function airless(seed: number) {
  const r = room({ solo: true, seed, threat: 'none' } as any) as any, w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); r.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] }); run(r, 2400);
  let n = 0; for (let k = 0; k < w.w * w.h; k++) { const x = k % w.w, y = Math.floor(k / w.w); if (w.areaAt(x, y)?.id === 'evac' && w.floorAt(x, y) && !w.wall[k] && !w.doorAt(x, y) && ++n % 9 === 0) w.setTile(k, { floor: null }); }
  run(r, 900); w.round.ship = 'called'; w.round.due = w.round.now + 5; for (let i = 0; i < 20 * 260 && w.round.ship !== 'flight'; i++) r.tick(); expect(w.round.ship).toBe('flight'); run(r, 1000);
  const crew = r.crewMinds.map((s: any) => w.get(s.id)).filter((e: any) => e.body.job !== 'StationAi'), home = crew.filter((e: any) => /^(evacShuttle|pod[EW])$/.test(w.areaAt(e.x, e.y)?.id ?? '') && e.body.life.state < 2), on = home.filter((e: any) => w.areaAt(e.x, e.y).id === 'evacShuttle');
  return { crew: crew.length, home: home.length, dead: crew.filter((q: any) => q.body.life.state === 2).length, choking: home.filter((e: any) => e.body.life.choking).length, on: on.length, kPa: Math.min(...on.map((e: any) => w.gas.pressure(w.at(Math.floor(e.x), Math.floor(e.y))))) };
}
test('with the evacuation hall open to space, most people still get home alive, and the shuttle has air for them', () => {
  const l = [airless(6), airless(8)]; for (const q of l) { expect(q.dead).toBeLessThan(5); expect(q.on).toBeGreaterThan(0); expect(q.kPa).toBeGreaterThan(70); expect(q.choking).toBe(0); } // before: eleven dead on each, seven home between them
  expect((l[0].home + l[1].home) / (l[0].crew + l[1].crew)).toBeGreaterThan(0.6);
}, 120000);
