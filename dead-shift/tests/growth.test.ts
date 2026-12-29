import { expect, test } from 'vitest';
import data from '../content/ours/growth.json' with { type: 'json' };
import { hurtThing } from '../sim/combat.ts';
import { sprout } from '../sim/growth.ts';
import { hurtBody } from '../sim/life.ts';
import { Phone, room, run } from './helpers.ts';

function start() { const r = room({ seed: 6, crew: 0, threat: 'calm' }), a = new Phone(r, 'a').join('Ada Quill', 'Botanist'), b = new Phone(r, 'b').join('Ben Oduya', 'Chemist'); run(r, 5); expect(sprout(r.round)).toBe(true); return { r, a, b, w: r.w, q: r.round.growth! }; }
const all = (p: Phone) => JSON.stringify(p.raw);
test('it spreads by itself, everybody hears once it is big, and without its heart it dies', () => {
  const { r, a, w, q } = start(); run(r, 20 * 20); expect(q.tiles.size).toBeGreaterThan(4); expect(all(a)).not.toMatch(/Something is growing/); run(r, 20 * 60 * 6); expect(q.told).toBeGreaterThan(0); expect(all(a)).toMatch(/Something is growing/);
  for (const [k, i] of q.tiles) { const e = w.get(i)!; expect(w.at(Math.floor(e.x), Math.floor(e.y))).toBe(k); }
  hurtThing(w, w.get(q.core)!, { Heat: 999 }); run(r, 20 * 60); expect(q.lost).toBe(true); expect(q.tiles.size).toBe(0); expect(r.round.over).toBeFalsy();
});
test('one of the dead steers it, by its rules, and nobody else sees them', () => {
  const { r, a, b, w, q } = start(); hurtBody(w, a.me, { Slash: 500 }); run(r, 40); a.tell({ t: 'take', k: 'blob' } as never); run(r, 5); const m = w.get(q.mind)!; expect(m.body!.played).toBe(true); expect(a.last('me').bt.bl.goal).toBe(q.goal);
  w.moveTo(b.me, m.x + 0.4, m.y); run(r, 10); expect(b.ents.has(m.id)).toBe(false); expect(JSON.stringify(b.last('me'))).not.toMatch(/"bl"/); w.moveTo(b.me, m.x + 25, m.y);
  q.auto = false; q.pts = 100; const cx = Math.floor(m.x), cy = Math.floor(m.y), n = q.tiles.size, was = q.pts, k = [...q.tiles.keys()].flatMap((t) => [1, -1, w.w, -w.w].map((d) => [(t + d) % w.w, Math.floor((t + d) / w.w)])).find(([x, y]) => !q.tiles.has(w.at(x, y)) && w.floorAt(x, y) && !w.blocked(x, y) && ![...w.on(x, y)].some((i) => w.get(i)?.door))!; // a door in the way is smashed first
  a.act({ t: 'tile', x: k[0] + 0.5, y: k[1] + 0.5 }); run(r, 2); expect(q.tiles.size).toBe(n + 1); expect(q.pts).toBeLessThan(was); a.act({ t: 'tile', x: cx + 9, y: cy + 0.5 }); run(r, 2); expect(q.tiles.size).toBe(n + 1);
  w.moveTo(m, k[0] + 0.5, k[1] + 0.5); a.act({ t: 'power', s: 'wall' }); run(r, 2); expect(w.get(q.tiles.get(w.at(k[0], k[1]))!)!.p).toBe('BlobWall'); const pts = q.pts; a.act({ t: 'power', s: 'feeder' }); run(r, 2); expect(q.pts).toBeGreaterThanOrEqual(pts);
  w.moveTo(m, m.x + 20, m.y); run(r, 8); expect(Math.hypot(m.x - cx, m.y - cy)).toBeLessThan(12); hurtThing(w, w.get(q.core)!, { Heat: 999 }); run(r, 40); expect(m.body!.life.state).toBe(2);
});
test('when there is more of it than of the station, that is that', () => { const { r, q, w } = start(); q.goal = 12; q.pts = 200; run(r, 20 * 60); expect(q.won).toBe(true); expect(r.round.over).toBeTruthy(); expect(w.crew().every((e) => e.body!.life.state === 2)).toBe(true); expect(data.end[0][0]).toBe((r.round.over as { head?: string }).head); });
import { spawnBeast } from '../sim/beasts.ts';
import { thought } from '../sim/growth.ts';
test('each strain minds something else, and changing costs', () => {
  const { r, w, q } = start(), m = w.get(q.mind)!, at = (k: string) => { q.kind = k as never; const e = w.get(q.core)!; e.hurt = 0; const n = hurtThing(w, e, { Heat: 10 }); e.hurt = 0; return n; };
  expect(at('tangle')).toBeCloseTo(16); expect(at('cinder')).toBeCloseTo(1.5); q.kind = 'tangle'; q.auto = false; q.pts = 100; m.body!.played = true; expect(thought(w, m, 'strain')).toBe(true); expect(q.kind).toBe('cinder'); expect(q.pts).toBe(60); expect(w.get(q.core)!.color).toBeTruthy(); q.pts = 5; expect(thought(w, m, 'strain')).toBe(false); void r;
});
test('the heart changes places, and a nest grows arms', () => {
  const { r, w, q } = start(), m = w.get(q.mind)!; q.auto = true; run(r, 20 * 40); q.auto = false; m.body!.played = true; const core = w.get(q.core)!, tile = () => [...q.tiles].filter(([, i]) => w.get(i)!.p === 'BlobTile').sort(([a], [b]) => Math.hypot((b % w.w) - core.x, Math.floor(b / w.w) - core.y) - Math.hypot((a % w.w) - core.x, Math.floor(a / w.w) - core.y)), stand = (k: number) => w.moveTo(m, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5);
  const near = tile().reverse()[0][0]; stand(near); q.pts = 200; expect(thought(w, m, 'nest')).toBe(true); expect(thought(w, m, 'hulk')).toBe(true); expect(q.hulks!.length).toBe(1); expect(w.get(q.hulks![0])!.body!.beast).toBe('hulk');
  const far = tile().find(([k]) => { stand(k); q.pts = 200; return thought(w, m, 'node'); }); if (!far) return; core.hurt = 77; q.pts = 200; expect(thought(w, m, 'moveheart')).toBe(true); expect(q.tiles.get(far[0])).toBe(q.core); expect(w.get(q.core)!.hurt).toBe(77); run(r, 60); expect(q.lost).toBe(false);
  hurtThing(w, w.get(q.core)!, { Structural: 9999 }); run(r, 60); expect(w.get(q.hulks![0])?.body?.life.state ?? 2).toBe(2); void spawnBeast;
});
