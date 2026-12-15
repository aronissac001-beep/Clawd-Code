// One interface over the three ways to play: solo (local host, no network),
// hosting (local host + transport), and joining (remote host).
import type { GameEvent, GameState, Intent } from '../engine/types';
import { ClientCore } from '../net/client';
import { HostCore, type HostSave } from '../net/host';
import type { LobbyState } from '../net/protocol';
import { openTransport } from '../net/transport';

export interface SessionUpdate {
  state: GameState | null;
  events: GameEvent[];
  lobby: LobbyState | null;
  resync: boolean;
}

export interface Session {
  kind: 'solo' | 'host' | 'client';
  readonly seat: number;
  readonly lobby: LobbyState | null;
  readonly state: GameState | null;
  host: HostCore | null;
  client: ClientCore | null;
  send(intent: Intent): void;
  now(): number;
  onUpdate(cb: (u: SessionUpdate) => void): void;
  onError(cb: (e: string) => void): void;
  netStatus(): string;
  dispose(): void;
}

export const SOLO_KEY = 'rentopia:solo';
export const HOST_KEY = 'rentopia:host';
export const CLIENT_KEY = 'rentopia:client';

function hostSession(kind: 'solo' | 'host', host: HostCore): Session {
  const errs: ((e: string) => void)[] = [];
  return {
    kind,
    get seat() { return host.mySeat; },
    get lobby() { return host.lobby; },
    get state() { return host.state; },
    host,
    client: null,
    send(intent) {
      const e = host.submit(host.mySeat, intent);
      if (e) errs.forEach((f) => f(e));
    },
    now: () => Date.now(),
    onUpdate: (cb) => host.onUpdate(cb),
    onError: (cb) => errs.push(cb),
    netStatus: () => (kind === 'solo' ? 'solo' : 'hosting'),
    dispose: () => host.dispose(),
  };
}

export function soloSession(clientId: string, profile: { name: string; token: number }, restore?: HostSave): Session {
  return hostSession('solo', new HostCore(clientId, profile, 'SOLO', SOLO_KEY, null, restore));
}

export async function hostGame(clientId: string, profile: { name: string; token: number }, code: string, restore?: HostSave): Promise<Session> {
  const host = new HostCore(clientId, profile, code, HOST_KEY, null, restore);
  const s = hostSession('host', host);
  try {
    host.attach(await openTransport(code));
  } catch (e) {
    console.warn('transport failed', e);
  }
  return s;
}

export function joinGame(clientId: string, profile: { name: string; token: number }, code: string): Session {
  const c = new ClientCore(code, clientId, profile);
  try {
    localStorage.setItem(CLIENT_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch { /* ignore */ }
  return {
    kind: 'client',
    get seat() { return c.seat; },
    get lobby() { return c.lobby; },
    get state() { return c.state; },
    host: null,
    client: c,
    send: (intent) => c.sendIntent(intent),
    now: () => c.hostNow(),
    onUpdate: (cb) => c.onUpdate(cb),
    onError: (cb) => c.onError(cb),
    netStatus: () => c.status,
    dispose: () => c.dispose(),
  };
}

export function lastJoined(): string | null {
  try {
    const d = JSON.parse(localStorage.getItem(CLIENT_KEY) ?? 'null') as { code: string; at: number } | null;
    if (d && Date.now() - d.at < 6 * 3600_000) return d.code;
  } catch { /* ignore */ }
  return null;
}
