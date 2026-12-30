// A host for one shift that a test can direct: skip time, call the shuttle, name a traitor, end it. Never part of the game itself.
// PORT=8190 node tests/e2e/stage.ts [seed]
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { act } from '../../sim/actions.ts';
import { spawnBeast } from '../../sim/beasts.ts';
import { Room } from '../../sim/room.ts';
import type { Session } from '../../sim/room.ts';
import type { StationMap } from '../../sim/map.ts';
import { explode } from '../../sim/blast.ts';

import * as limbs from '../../sim/limbs.ts';
const map = JSON.parse(readFileSync('content/maps/overdue.json', 'utf8')) as StationMap;
const room = new Room(map, { code: 'TEST', seed: Number(process.argv[2] ?? 7), crew: 24, mode: 'short', name: 'Test shift' });
const you = () => { for (const s of room.sessions.values()) if (s.body) return room.w.get(s.body)!; throw new Error('nobody has joined'); };
const near = (p: RegExp) => { const e = you(); let best = null as any, bd = 1e9; for (const t of room.w.ents.values()) if (p.test(t.p)) { const d = Math.hypot(t.x - e.x, t.y - e.y); if (d < bd) { bd = d; best = t; } } return best; };
const DO: Record<string, (v: string) => unknown> = {
  js: (v) => { const e = you(), w = room.w, b = e.body!, give = (p: string) => { const o = w.get(b.hands[b.active]); if (o) w.remove(o); const t = w.create(p, e.x, e.y); w.put(t, e, `hand${b.active}`); b.nextUse = 0; return t; }; return new Function('room', 'w', 'e', 'b', 'give', 'act', 'spawnBeast', 'limbs', v)(room, w, e, b, give, (i: any) => { b.nextUse = 0; return act(w, e, i); }, spawnBeast, limbs); },
  skip: (v) => { for (let i = 0; i < Number(v) * 20; i++) room.tick(); },
  traitor: () => { const r = room.round; r.wish.set(you().id, 2); r.certain = true; r.activate(1); return [...r.roles.keys()]; },
  call: () => room.round.call('Reason given: a test.', 'Somebody'),
  boom: (v) => { const [dx, r] = v.split(',').map(Number), e = you(); explode(room.w, e.x + dx, e.y, { type: 'Default', total: r || 40, slope: 5, max: 5, vacuum: false } as any, e); },
  cuff: () => { const e = you(); e.body!.cuffs = 'Handcuffs'; e.body!.lookVer++; e.body!.invVer++; },
  free: () => { const e = you(); e.body!.cuffs = undefined; e.body!.lookVer++; e.body!.invVer++; },
  at: (v) => { const [x, y] = v.split(',').map(Number); room.w.moveTo(you(), x, y); },
  open: (v) => { const t = near(new RegExp(v)), e = you(); if (!t) return 'none'; room.w.moveTo(e, t.x, t.y + 1); e.body!.ui = t.id; return t.p; },
  card: () => { const e = you(), c = room.w.wornId(e); if (c) c.access = ['Command', 'Security', 'Brig', 'Captain', 'HeadOfSecurity', 'HeadOfPersonnel', 'Detective']; return c?.p; },
  kill: () => { const l = you().body!.life; l.dmg.Blunt = 300; },
  time: () => Math.round(room.w.seconds), end: () => { room.round.finish(); },
};
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const http = createServer((q, r) => {
  const u = new URL(q.url!, 'http://x');
  if (u.pathname === '/do') { try { r.end(JSON.stringify(DO[u.searchParams.get('what')!](u.searchParams.get('v') ?? '') ?? null)); } catch (e) { r.statusCode = 500; r.end(String((e as Error).stack)); } return; }
  if (u.pathname.startsWith('/api')) { r.setHeader('content-type', 'application/json'); return r.end('[]'); }
  const f = join(process.env.DIST ?? 'dist', u.pathname === '/' ? 'index.html' : u.pathname); if (!existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(f));
});
new WebSocketServer({ server: http }).on('connection', (ws) => {
  let s: Session | null = null; const conn = { send: (d: string | Uint8Array) => ws.send(d), close: () => ws.close(), buffered: () => ws.bufferedAmount };
  ws.on('message', (d: Buffer, bin) => { if (!s) { s = room.connect(JSON.parse(d.toString()).token, conn, ''); if (s) ws.on('close', () => room.disconnect(s!, conn)); return; } room.receive(s, bin ? new Uint8Array(d.buffer, d.byteOffset, d.length) : d.toString()); });
});
setInterval(() => room.tick(), 50); http.listen(Number(process.env.PORT ?? 8190), () => console.log('ready'));
