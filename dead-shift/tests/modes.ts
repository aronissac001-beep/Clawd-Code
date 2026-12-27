// Whole rounds of one kind with nobody watching, one line of JSON each:
//   node tests/modes.ts <threat> [rounds] [first seed] [crew]      runs them
//   node tests/modes.ts report <file>…                             sums them up, a line for each kind
// Says whether it crashed, who got stuck, how long it ran, what killed people, whether the lights
// were still on, and who won. A round is stopped at 75 minutes, which counts as not finishing.
import { readFileSync } from 'node:fs';
import { Room } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';
import type { World } from '../sim/world.ts';

interface Line { threat: string; seed: number; crash?: string; min: number; ended: boolean; head: string; dead: number; home: number; left: number; stuck: number; lit: number; traitors: number; won: number; causes: Record<string, number>; sec: number }
const LIMIT = 75 * 1200, STILL = 8 * 1200;
function play(threat: string, seed: number, crew: number): Line {
  const map = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')) as StationMap, t0 = Date.now(), room = new Room(map, { code: 'X', seed, mode: 'classic', solo: true, threat, crew }) as any, w = room.w as World;
  Object.defineProperty(room, 'connected', { get: () => 1 }); room.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] });
  const at = new Map<number, [number, number, number]>(), stuck = new Set<number>(), gone = new Set<number>(), causes: Record<string, number> = {}; let crash: string | undefined;
  try {
    while (!w.round!.over && w.tick < LIMIT) {
      room.tick(); if (w.tick % 40) continue;
      for (const s of room.crewMinds) {
        const e = w.get(s.id), b = e?.body; if (!e || !b) continue; if (b.life.state === 2) { if (!gone.has(s.id)) { gone.add(s.id); const k = Object.entries(b.life.dmg).sort((p, q) => (q[1] ?? 0) - (p[1] ?? 0))[0]?.[0] ?? 'blood loss'; causes[k] = (causes[k] ?? 0) + 1; } at.delete(s.id); continue; } gone.delete(s.id);
        const l = at.get(s.id); if (!l || Math.hypot(e.x - l[0], e.y - l[1]) > 1.5 || b.life.state || b.cuffs || b.inside || b.eye || b.seat) at.set(s.id, [e.x, e.y, w.tick]); else if (w.tick - l[2] > STILL) stuck.add(s.id);
      }
    }
  } catch (e) { crash = String((e as Error).stack).split('\n').slice(0, 3).join(' '); }
  let on = 0, n = 0; for (const e of w.ents.values()) if (e.def.power && e.powered !== undefined && !e.broken) { n++; if (e.powered) on++; }
  const ended = !!w.round!.over, end = (w.round!.over ?? w.round!.finish()) as any, sly = (end.traitors ?? []).filter((t: any) => !t.k);
  return { threat, seed, ...(crash && { crash }), min: Math.round(w.tick / 120) / 10, ended, head: end.head ?? '', dead: end.dead, home: end.aboard, left: end.left, stuck: stuck.size, lit: n ? Math.round((on / n) * 100) : 0, traitors: sly.length, won: sly.filter((t: any) => t.won).length, causes, sec: Math.round((Date.now() - t0) / 1000) };
}
if (process.argv[2] === 'report') {
  const all = process.argv.slice(3).flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Line)), avg = (l: Line[], f: (q: Line) => number) => (l.reduce((n, q) => n + f(q), 0) / Math.max(1, l.length)).toFixed(1);
  console.log('| Kind | Rounds | Crashed | Finished | Minutes | Dead | Got home | Stuck | Lights on | How it ended | What killed people |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const k of [...new Set(all.map((q) => q.threat))]) {
    const l = all.filter((q) => q.threat === k), heads = new Map<string, number>(), why = new Map<string, number>(); for (const q of l) { const h = q.head || (q.traitors ? `${q.won} of ${q.traitors} traitors finished` : 'an ordinary shift'); heads.set(h, (heads.get(h) ?? 0) + 1); for (const [c, n] of Object.entries(q.causes)) why.set(c, (why.get(c) ?? 0) + n); }
    console.log(`| ${k} | ${l.length} | ${l.filter((q) => q.crash).length} | ${l.filter((q) => q.ended).length} | ${avg(l, (q) => q.min)} | ${avg(l, (q) => q.dead)} | ${avg(l, (q) => q.home)} | ${avg(l, (q) => q.stuck)} | ${avg(l, (q) => q.lit)}% | ${[...heads].sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h}${n > 1 ? ` ×${n}` : ''}`).join('; ')} | ${[...why].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c} ${n}`).join(', ')} |`);
  }
} else { const [, , threat, rounds = '1', first = '1', crew = '24'] = process.argv; for (let i = 0; i < Number(rounds); i++) console.log(JSON.stringify(play(threat, Number(first) + i, Number(crew)))); }
