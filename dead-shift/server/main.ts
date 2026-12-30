// The online host: serves the built client, keeps the list of shifts, and passes socket messages to rooms.
import { THREATS } from '../sim/director.ts';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, createWriteStream } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { Room } from '../sim/room.ts';
import type { Conn, Session } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';
import { build } from '../sim/blueprint.ts';
import { LIMIT, blueprint, readDraft, trim, writeDraft } from '../sim/station.ts';
import { clean } from '../sim/actions.ts';
import { mask } from '../sim/filter.ts';
import { startWit } from './wit.ts';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..');
const PORT = Number(process.env.PORT ?? 8080), MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 12);
const DIST = process.env.DIST ?? join(root, 'dist'), LOGS = process.env.LOG_DIR ?? join(root, 'logs');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const map = JSON.parse(readFileSync(join(root, 'content/maps/overdue.json'), 'utf8')) as StationMap;
mkdirSync(LOGS, { recursive: true });
const wit = await startWit(LOGS);

interface Live { room: Room; log: ReturnType<typeof createWriteStream> }
const rooms = new Map<string, Live>();
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so no accidental words

function openRoom(o: { isPublic: boolean; name: string; crew?: number; mode?: 'classic' | 'short'; threat?: string }, plan = ''): string {
  let code = '';
  do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
  const log = createWriteStream(join(LOGS, `${new Date().toISOString().replace(/[:.]/g, '-')}-${code}.jsonl`), { flags: 'a' });
  const own = plan ? readDraft(plan) : null; if (own) plan = writeDraft(own); // what others are sent is our own reading of it, never the file itself
  const room = new Room(own ? build(blueprint(trim(own))).map : map, { code, seed: randomInt(2 ** 31), ...o, plan, said: wit ? (n, t) => wit.said(n, t) : undefined, log: (e) => log.write(JSON.stringify(e) + '\n') });
  rooms.set(code, { room, log });
  return code;
}

// ---- plain web requests ---------------------------------------------------------
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const zipped = new Map<string, Buffer>();
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' ws: wss: data: blob:; frame-ancestors 'self'; base-uri 'none'";
// Some hosts name the visitor in a header of their own (Render: cf-connecting-ip); set IP_HEADER only where the host always overwrites it.
const IP_HEADER = (process.env.IP_HEADER ?? '').toLowerCase();
const ipOf = (q: IncomingMessage) => (IP_HEADER && String(q.headers[IP_HEADER] ?? '').trim()) || (TRUST_PROXY && String(q.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim()) || q.socket.remoteAddress || '?';
const buckets = new Map<string, { n: number; at: number }>();
function allow(key: string, rate: number, burst: number): boolean { // simple token bucket
  const now = Date.now(), b = buckets.get(key) ?? { n: burst, at: now };
  b.n = Math.min(burst, b.n + ((now - b.at) / 1000) * rate); b.at = now; buckets.set(key, b);
  if (b.n < 1) return false;
  b.n--; return true;
}
setInterval(() => { const old = Date.now() - 600_000; for (const [k, b] of buckets) if (b.at < old) buckets.delete(k); }, 60_000).unref();

const json = (r: ServerResponse, code: number, body: object) => { r.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify(body)); };

const http = createServer((q, r) => {
  const url = new URL(q.url ?? '/', 'http://x');
  if (url.pathname === '/healthz') return json(r, 200, { ok: true, rooms: rooms.size, behindMs: Math.round(dropped) });
  if (url.pathname === '/api/rooms' && q.method === 'GET') return json(r, 200, { rooms: [...rooms.values()].filter(({ room }) => room.opt.isPublic && !room.locked && room.humans < room.opt.maxHumans).map(({ room }) => ({ code: room.opt.code, name: room.opt.name, station: room.w.map.name, humans: room.humans, max: room.opt.maxHumans, crew: room.w.bodies.size, clock: Math.floor(room.w.seconds) })) });
  if (url.pathname === '/api/rooms' && q.method === 'POST') {
    if (!allow(`make:${ipOf(q)}`, 1 / 30, 4)) return json(r, 429, { error: 'Too many new shifts. Wait a minute.' });
    if (rooms.size >= MAX_ROOMS) return json(r, 503, { error: 'This server is running all the shifts it can.' });
    let body = '';
    q.on('data', (d) => { body += d; if (body.length > LIMIT.file * 1.2) q.destroy(); });
    q.on('end', () => {
      let m: any = {}; try { m = JSON.parse(body || '{}') ?? {}; } catch { /* defaults */ }
      const plan = typeof m.station === 'string' ? m.station : '', crew = process.env.EMPTY_STATION === '1' ? 0 : plan ? undefined : Math.max(12, Math.min(40, Math.round(Number(m.crew)) || 24));
      const o = { isPublic: m.public === true, name: mask(clean(m.name, 32)) || 'Unnamed shift', mode: m.mode === 'short' ? 'short' as const : 'classic' as const, threat: [...THREATS, 'calm'].includes(m.threat) ? m.threat as string : '', ...(crew != null && { crew }) };
      let code = ''; try { code = openRoom(o, plan); } catch (e) { return json(r, 400, { error: plan ? (e as Error).message.slice(0, 120) : 'That did not work.' }); }
      if (crew === 0) { const w = rooms.get(code)!.room.w; for (const e of [...w.ents.values()]) if (e.p === 'Puddle') w.remove(e); } // the empty test station: nobody to mop it, so it starts dry
      json(r, 200, { code });
    });
    return;
  }
  if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405).end(); return; }
  let path: string;
  try { path = normalize(decodeURIComponent(url.pathname)); } catch { r.writeHead(400).end(); return; }
  let file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = extname(path) ? '' : join(DIST, 'index.html');
  if (!file || !existsSync(file)) { r.writeHead(404, { 'content-type': 'text/plain' }).end(existsSync(DIST) ? 'Not found' : 'Build the client first: npm run build'); return; }
  const ext = extname(file), head: Record<string, string> = {
    'content-type': TYPES[ext] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': CSP,
    'cache-control': /\/assets\//.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (/js|css|html|json|svg|manifest/.test(ext) && /gzip/.test(String(q.headers['accept-encoding']))) {
    const key = `${file}@${statSync(file).mtimeMs}`;
    if (!zipped.has(key)) zipped.set(key, gzipSync(readFileSync(file)));
    r.writeHead(200, { ...head, 'content-encoding': 'gzip', vary: 'accept-encoding' }); r.end(zipped.get(key)); return;
  }
  r.writeHead(200, { ...head, 'content-length': String(statSync(file).size) });
  if (q.method === 'HEAD') r.end(); else createReadStream(file).pipe(r);
});

// ---- sockets --------------------------------------------------------------------
const wss = new WebSocketServer({ noServer: true, maxPayload: 16_384, perMessageDeflate: false });
http.on('upgrade', (q, sock, head) => {
  const url = new URL(q.url ?? '/', 'http://x'), origin = q.headers.origin;
  let same = !origin;
  try { same ||= new URL(origin!).host === (TRUST_PROXY && q.headers['x-forwarded-host'] || q.headers.host); } catch { /* bad origin */ }
  if (url.pathname !== '/ws' || (!same && process.env.ANY_ORIGIN !== '1') || !allow(`ws:${ipOf(q)}`, 1, 30)) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  wss.handleUpgrade(q, sock, head, (ws) => attach(ws, (url.searchParams.get('room') ?? '').toUpperCase()));
});

function attach(ws: WebSocket, code: string) {
  const live = rooms.get(code);
  const conn: Conn = {
    send: (d) => { if (ws.readyState === ws.OPEN) ws.send(d); },
    close: (why) => ws.close(4000, why.slice(0, 100)),
    buffered: () => ws.bufferedAmount,
  };
  ws.on('error', () => ws.terminate());
  if (!live) { conn.send(JSON.stringify({ t: 'refused', why: 'No shift has that code. It may have ended.' })); return conn.close('no room'); }
  let s: Session | null = null, heard = Date.now(), budget = 120;
  const watch = setInterval(() => { budget = Math.min(240, budget + 60); if (Date.now() - heard > 4000) ws.terminate(); }, 1000); // a live client speaks at least every 1.5 s
  ws.on('message', (data, binary) => {
    heard = Date.now();
    if (--budget < 0) return ws.terminate(); // 60 messages a second is far beyond any real client
    const d = data as Buffer;
    if (!s) {
      if (binary) return;
      let m: any; try { m = JSON.parse(d.toString()); } catch { return; }
      if (m?.t === 'hello' && typeof m.token === 'string' && /^[\w-]{20,64}$/.test(m.token)) { s = live.room.connect(m.token, conn, String(m.have ?? '')); if (s) ws.on('close', () => live.room.disconnect(s!, conn)); }
      return;
    }
    live.room.receive(s, binary ? new Uint8Array(d.buffer, d.byteOffset, d.length) : d.toString());
  });
  ws.on('close', () => clearInterval(watch));
}

// ---- the clock --------------------------------------------------------------------
let next = performance.now(), dropped = 0;
function loop() {
  const now = performance.now();
  if (now - next > 500) { dropped += now - next; next = now; } // fell badly behind: drop the backlog instead of racing
  while (next <= now) {
    for (const [code, { room, log }] of rooms) {
      try { room.tick(); } catch (e) { console.error(`room ${code}`, e); room.opt.log?.({ tick: room.w.tick, text: `ERROR ${String((e as Error).stack)}` }); }
      if (room.emptyFor > 20 * 60 * 15) { rooms.delete(code); log.end(); } // a quarter of an hour with nobody
    }
    next += 50;
  }
  setTimeout(loop, Math.max(0, next - performance.now()));
}
loop();
http.listen(PORT, () => console.log(`Dead Shift on http://localhost:${PORT}`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { for (const { log } of rooms.values()) log.end(); process.exit(0); });
