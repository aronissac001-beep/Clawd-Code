// Solo play: the same room, running on this device with nobody else connected.
import { Room } from '../sim/room.ts';
import type { Conn, Session } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';
import { finish, readDraft } from '../sim/station.ts';
import map from '../content/maps/overdue.json' with { type: 'json' };
import * as vault from './vault.ts';

/** What the title screen says about a shift that is waiting. */
export interface Kept { name: string; job: string; clock: number; station: string; build: string }
export interface Ask { plan: string; mode: string; /** Go on with the one that was put away. */ again?: boolean }
const EVERY = 120_000;

function fresh({ plan, mode }: Ask) {
  const [length, threat = ''] = mode.split(':'), seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  return new Room(plan ? finish(readDraft(plan)).map : map as unknown as StationMap, { code: 'SOLO', seed, solo: true, maxHumans: 1, plan, mode: length === 'short' ? 'short' : 'classic', threat });
}
/** Starts a solo shift. Used from the worker, or directly on the page if workers are not allowed. */
export function soloHost(send: (d: string | Uint8Array) => void, ask: Ask) {
  let room: Room | null = null, s: Session | null = null, paused = false, next = performance.now(), savedAt = next, saving = false, timer = 0; const early: (string | Uint8Array)[] = [];
  const conn: Conn = { send, close: () => {}, buffered: () => 0 };
  /** Writing it all down takes a moment, so it waits until nobody is swinging at anybody, unless they are leaving. */
  const save = async (now: boolean) => {
    const b = room && s?.body ? room.w.get(s.body)?.body : null; if (!room || !b) return; if (room.round.over) { await vault.forget(); send('{"t":"kept"}'); return; } if (saving) return;
    if (!now && (b.combat || b.doing) && performance.now() - savedAt < EVERY * 2) return; saving = true; savedAt = performance.now();
    try { const text = room.put(__BUILD__), one: Kept = { name: b.name, job: b.job, clock: Math.floor(room.w.seconds), station: room.w.map.name, build: __BUILD__ }; if (await vault.store(text)) send(JSON.stringify({ t: 'kept', one })); } catch (e) { console.error(e); } finally { saving = false; }
  };
  const loop = () => {
    const now = performance.now();
    if (now - next > 250) next = now;
    while (next <= now) { next += 50; if (!paused) try { room!.tick(); } catch (e) { console.error(e); } /* one bad moment must not end the shift */ }
    if (!paused && now - savedAt > EVERY) void save(false);
  };
  const receive = (d: string | Uint8Array) => {
    if (!room) { early.push(d); return; }
    if (typeof d === 'string') {
      if (d === 'pause') { if (!paused) void save(true); paused = true; return; }
      if (d === 'play') { paused = false; next = performance.now(); return; }
      if (d === 'keep') { paused = true; void save(true).then(() => send('{"t":"done"}')); return; }
      if (import.meta.env.DEV && d.startsWith('minds:')) { const id = +d.slice(6), all = room.crewMinds; void import('../sim/mind/report.ts').then((r) => send(JSON.stringify({ t: 'minds', list: all.map((m) => [m.id, m.name, m.job, m.mind.goal?.name ?? '']), one: all.filter((m) => m.id === id).map((m) => r.report(m.mind))[0] ?? null }))); return; }
      if (d.startsWith('{"t":"hello"')) { s = room.connect(JSON.parse(d).token, conn); return; }
    }
    if (s) room.receive(s, d);
  };
  const begin = (r: Room) => { room = r; next = savedAt = performance.now(); timer = setInterval(loop, 10) as unknown as number; for (const d of early.splice(0)) receive(d); };
  if (!ask.again) begin(fresh(ask)); else void vault.fetchLast().then((t) => { const r = t && Room.take(t, __BUILD__); if (r) begin(r); else { void vault.forget(); send('{"t":"refused","why":"That shift could not be opened again."}'); } });
  return { receive, stop: () => clearInterval(timer) };
}

if (typeof document === 'undefined') {
  let host: ReturnType<typeof soloHost> | null = null;
  onmessage = (e) => { if (host) host.receive(e.data); else host = soloHost((d) => (typeof d === 'string' ? postMessage(d) : postMessage(d, { transfer: [d.buffer as ArrayBuffer] })), e.data); }; // the first word says which station
  postMessage('ready');
}
