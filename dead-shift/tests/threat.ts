// One threat alone against an ordinary crew, or several a minute apart (greytide+meteors): node tests/threat.ts <event> [first seed] [seeds] [minutes after it starts]
import { readFileSync } from 'node:fs';
import { Room } from '../sim/room.ts';
import { startEvent } from '../sim/events.ts';
import { begin } from '../sim/director.ts';
const map = JSON.parse(readFileSync(new URL('../content/maps/overdue.json', import.meta.url), 'utf8')), [id, first = '1', many = '1', mins = '14'] = process.argv.slice(2), start = 5 * 1200;
for (let seed = Number(first); seed < Number(first) + Number(many); seed++) {
  const room = new Room(map, { code: 'X', seed, solo: true, threat: 'calm', crew: 24 }) as any, w = room.w; Object.defineProperty(room, 'connected', { get: () => 1 });
  room.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] }); if (process.env.V) for (const s of room.crewMinds) { const say = s.mind.utter.bind(s.mind); s.mind.utter = (t: string, ch: string, ...r: unknown[]) => { const ok = say(t, ch, ...r); if (w.tick > start && ['beast', 'beast.run', 'guns', 'attack', 'hurt', 'dead'].includes(r[0] as string)) console.log(`      ${((w.tick - start) / 1200).toFixed(1)} ${s.job} [${ch}]${ok ? '' : ' (not said)'} ${t}`); return ok; }; }
  const down = new Set<number>(), dead = new Set<number>(), by: Record<string, number> = {}; let ok: unknown = false, falls = 0, gone = '', seen = false; const doing = new Map<number, string>();
  while (w.tick < start + Number(mins) * 1200 && !w.round.over) {
    w.round.events.next = 1e9; room.tick(); const n = (w.tick - start) / 1200; if (n >= 0 && Number.isInteger(n) && id.split('+')[n]) ok = startEvent(w, w.round, id.split('+')[n]) || begin(w.round, id.split('+')[n]); if (w.tick <= start || w.tick % 20) continue;
    for (const s of room.crewMinds) {
      const e = w.get(s.id), b = e?.body; if (!b) continue; const st = b.life.state, note = () => `${((w.tick - start) / 1200).toFixed(1)} ${s.job} ${st === 2 ? 'dead' : 'down'} by ${b.life.by} in ${w.areaAt(e.x, e.y)?.id} doing "${doing.get(s.id)}" holding ${b.hands.map((h: number) => w.get(h)?.p ?? '-')}`;
      if (!st) { down.delete(s.id); const g = s.mind.goal; if (g && process.env.V && /Security|Warden|Detective/.test(s.job) && doing.get(s.id) !== g.name) console.log(`        ${((w.tick - start) / 1200).toFixed(2)} ${s.job} ${g.name} ${Math.round(g.score ?? 0)} in ${w.areaAt(e.x, e.y)?.id}`); if (g) doing.set(s.id, g.name); } else if (!down.has(s.id)) { down.add(s.id); falls++; if (process.env.V) console.log(note()); } if (st === 2 && !dead.has(s.id)) { dead.add(s.id); by[b.life.by || 'other'] = (by[b.life.by || 'other'] ?? 0) + 1; if (process.env.V) console.log(note()); }
    }
    const wild = [...w.beasts].map((i: number) => w.get(i)).filter((e: any) => e && e.body.life.state !== 2 && e.body.beast && !/mouse|corgi|cat|monkey|parrot|chicken|cow|goat|fox|bee|cockroach|pet|frog|lizard|hamster|possum|raccoon|crab|penguin|butterfly|sloth|rabbit/i.test(e.body.beast)); if (wild.length) seen = true; else if (seen && !gone) gone = ((w.tick - start) / 1200).toFixed(1);
    if (process.env.V && w.tick % 1200 === 0) console.log(`  ${((w.tick - start) / 1200).toFixed(0)}m`, wild.map((e: any) => `${e.body.beast} ${Math.round(Object.values(e.body.life.dmg as Record<string, number>).reduce((a, b) => a + b, 0))} ${w.areaAt(e.x, e.y)?.id}`).slice(0, 6).join(', '), '| guards:', room.crewMinds.filter((s: any) => /Security|Warden|Detective/.test(s.job)).map((s: any) => { const e = w.get(s.id); return e?.body ? `${s.job} ${['', 'down', 'dead'][e.body.life.state]} ${s.mind.goal?.name} in ${w.areaAt(e.x, e.y)?.id} with ${[...e.body.hands, ...Object.values(e.body.slots)].map((h: any) => w.get(h)?.p).filter((q: any) => /Weapon/.test(q ?? ''))}` : ''; }).join('; '));
  }
  console.log(`${id} ${seed}: started ${!!ok}, ${falls} went down, ${dead.size} dead at the end ${JSON.stringify(by)}, threat gone at ${gone || 'never'}`);
}
