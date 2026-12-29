// The line to a shift: a socket to a server, or a worker on this device. Both look the same to the game.
import type { Kept } from './worker.ts';
export interface Link { send(d: string | Uint8Array): void; close(): void }
export type LineState = 'open' | 'lost' | 'refused';
export interface Events { data(d: string | Uint8Array): void; state(s: LineState, why?: string): void }

export function store<T>(k: string, fallback: T): T { try { const v = localStorage.getItem(`deadshift.${k}`); return v == null ? fallback : (JSON.parse(v) as T); } catch { return fallback; } }
export function keep(k: string, v: unknown) { try { localStorage.setItem(`deadshift.${k}`, JSON.stringify(v)); } catch { /* private mode: nothing is remembered */ } }

/** This device's guest pass. It is what lets you back into your body, so it never leaves this line. */
let memoryToken = '';
export function token(): string {
  let t = store('token', memoryToken);
  if (!/^[\w-]{20,64}$/.test(t)) { t = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join(''); keep('token', t); memoryToken = t; }
  return t;
}

/** Address of the online host: the site itself, unless ?host= or a saved setting names another. */
export const hasServer = location.protocol.startsWith('http') && !import.meta.env.VITE_SOLO_ONLY;

export function online(code: string, ev: Events, have: () => string): Link {
  let ws: WebSocket | null = null, dead = false, tries = 0, heard = 0, timer = 0, wasOpen = false;
  const open = () => {
    if (dead) return;
    clearTimeout(timer);
    const w = (ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(code)}`));
    w.binaryType = 'arraybuffer';
    w.onopen = () => { heard = Date.now(); w.send(JSON.stringify({ t: 'hello', token: token(), have: have() })); };
    w.onmessage = (e) => {
      if (w !== ws) return;
      heard = Date.now();
      if (!wasOpen) { wasOpen = true; tries = 0; ev.state('open'); }
      if (typeof e.data === 'string') { if (e.data.startsWith('{"t":"refused"')) { dead = true; ev.state('refused', JSON.parse(e.data).why); return; } ev.data(e.data); }
      else ev.data(new Uint8Array(e.data));
    };
    w.onclose = (e) => {
      if (w !== ws || dead) return;
      if (e.code === 4000) { dead = true; ev.state('refused', e.reason); return; }
      wasOpen = false; ev.state('lost');
      timer = window.setTimeout(open, Math.min(4000, 300 * 1.7 ** tries++) * (0.8 + Math.random() * 0.4));
    };
  };
  open();
  // A dead mobile connection often never says so. If nothing has arrived for a while, start again.
  const beat = setInterval(() => {
    if (ws?.readyState === 1 && Date.now() - heard > 4500) { const w = ws; ws = null; w.close(); wasOpen = false; ev.state('lost'); open(); }
    else if (ws?.readyState === 1) ws.send('{"t":"ping","n":' + Math.round(performance.now()) + '}');
  }, 1500);
  const wake = () => { if (!document.hidden && !dead && (!ws || ws.readyState > 1 || Date.now() - heard > 2500)) { const w = ws; ws = null; w?.close(); if (wasOpen) { wasOpen = false; ev.state('lost'); } tries = 0; open(); } };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake);
  const drop = () => { ws?.close(); };
  if (import.meta.env.DEV || location.hash.includes('test')) (window as any).dropLine = drop;
  return {
    send: (d) => { if (ws?.readyState === 1 && wasOpen && ws.bufferedAmount < 20_000) ws.send(d as string); },
    close: () => { dead = true; clearInterval(beat); clearTimeout(timer); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); ws?.close(); },
  };
}

export const waiting = (): Kept | null => { const k = store<Kept | null>('shift', null); return k?.build === __BUILD__ ? k : null; };
export function solo(ev: Events, plan = '', mode = 'classic', again = false): Link {
  let push: (d: string | Uint8Array) => void = () => {}, stop = () => {}, up = false, minds: ((d: string) => void) | null = null, ended = false; const ask = { plan, mode, again };
  const data = (d: string | Uint8Array) => { if (import.meta.env.DEV && minds && typeof d === 'string' && d.startsWith('{"t":"minds"')) minds(d);
    else if (typeof d === 'string' && d.startsWith('{"t":"kept"')) { keep('shift', JSON.parse(d).one ?? null); dispatchEvent(new Event('kept')); } else if (d === '{"t":"done"}') stop();
    else if (ended) return; else if (typeof d === 'string' && d.startsWith('{"t":"refused"')) { keep('shift', null); ev.state('refused', JSON.parse(d).why); } else ev.data(d); };
  const hello = JSON.stringify({ t: 'hello', token: token() });
  const start = (p: typeof push, s: () => void) => { if (up) return; up = true; push = p; stop = s; ev.state('open'); push(hello); if (import.meta.env.DEV) void import('./dev.ts').then((d) => (minds = d.mindView((x) => push(x)))); };
  const onPage = async () => { const { soloHost } = await import('./worker.ts'); const h = soloHost((d) => queueMicrotask(() => data(d)), ask); start((d) => h.receive(d), h.stop); };
  try {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { if (e.data === 'ready') { w.postMessage(ask); start((d) => w.postMessage(d), () => w.terminate()); } else data(e.data); };
    w.onerror = () => { if (!up) { w.terminate(); void onPage(); } };
  } catch { void onPage(); }
  const hide = () => push(document.hidden ? 'pause' : 'play');
  document.addEventListener('visibilitychange', hide);
  return { send: (d) => push(d), close: () => { document.removeEventListener('visibilitychange', hide); if (ended) return; ended = true; push('keep'); setTimeout(stop, 6000); } }; // the shift is put away first
}
