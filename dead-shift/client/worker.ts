// Solo play: the same room, running on this device with nobody else connected.
import { Room } from '../sim/room.ts';
import type { Conn, Session } from '../sim/room.ts';
import type { StationMap } from '../sim/map.ts';
import { finish, readDraft } from '../sim/station.ts';
import map from '../content/maps/overdue.json' with { type: 'json' };

/** Starts a solo shift. Used from the worker, or directly on the page if workers are not allowed. */
export function soloHost(send: (d: string | Uint8Array) => void, plan = '', mode = 'classic') {
  const [length, threat = ''] = mode.split(':'), seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
  const room = new Room(plan ? finish(readDraft(plan)).map : map as unknown as StationMap, { code: 'SOLO', seed, solo: true, maxHumans: 1, plan, mode: length === 'short' ? 'short' : 'classic', threat });
  let s: Session | null = null, paused = false, next = performance.now();
  const conn: Conn = { send, close: () => {}, buffered: () => 0 };
  const loop = () => {
    const now = performance.now();
    if (now - next > 250) next = now;
    while (next <= now) { next += 50; if (!paused) try { room.tick(); } catch (e) { console.error(e); } /* one bad moment must not end the shift */ }
  };
  const timer = setInterval(loop, 10);
  return {
    receive(d: string | Uint8Array) {
      if (typeof d === 'string') {
        if (d === 'pause') { paused = true; return; }
        if (d === 'play') { paused = false; next = performance.now(); return; }
        if (import.meta.env.DEV && d.startsWith('minds:')) { const id = +d.slice(6), all = room.crewMinds; void import('../sim/mind/report.ts').then((r) => send(JSON.stringify({ t: 'minds', list: all.map((m) => [m.id, m.name, m.job, m.mind.goal?.name ?? '']), one: all.filter((m) => m.id === id).map((m) => r.report(m.mind))[0] ?? null }))); return; }
        if (d.startsWith('{"t":"hello"')) { s = room.connect(JSON.parse(d).token, conn); return; }
      }
      if (s) room.receive(s, d);
    },
    stop: () => clearInterval(timer),
  };
}

if (typeof document === 'undefined') {
  let host: ReturnType<typeof soloHost> | null = null;
  onmessage = (e) => { if (host) host.receive(e.data); else host = soloHost((d) => (typeof d === 'string' ? postMessage(d) : postMessage(d, { transfer: [d.buffer as ArrayBuffer] })), e.data.plan, e.data.mode); }; // the first word says which station
  postMessage('ready');
}
